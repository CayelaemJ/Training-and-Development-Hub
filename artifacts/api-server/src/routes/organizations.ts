import { examAssignableBy } from "../lib/schoolWrittenExams";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, desc, count, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, usersTable, organizationsTable, organizationMembersTable, organizationInvitationsTable, learnerGroupsTable, learnerGroupMembersTable, examAssignmentsTable, assignmentSubmissionsTable, writtenExamsTable, writtenExamAttemptsTable, assessorOverridesTable } from "@workspace/db";
import { isPlatformSuperadmin } from "../lib/portalAccess";
import { auditSuperadmin } from "../lib/platformAudit";
import { normalizeInvitationEmail, isInvitableRole, mayInvite, uniformInvitationResponse, mayRespondToInvitation, isInvitationDecision, verifiedInviteeEmail } from "../lib/organizationInvitationPolicy";
import { getSession, getSessionId } from "../lib/auth";
import { effectiveMarks, averageEffectivePercentage } from "../lib/assessorOverridePolicy";
const router: IRouter=Router();
const num=z.coerce.number().int().positive();
function me(req:Request,res:Response):string|null {if (!req.isAuthenticated()){res.status(401).json({error:"Sign in required"});return null;} return req.user!.id;}
async function member(orgId:number,userId:string) {
 const [m]=await db.select().from(organizationMembersTable).where(and(eq(organizationMembersTable.organizationId,orgId),eq(organizationMembersTable.userId,userId))).limit(1);return m;
}
async function guard(req:Request,res:Response,orgId:number,roles?:string[]) {
 const user=me(req,res);if(!user)return null;
 const elevated=isPlatformSuperadmin(user);
 if(elevated){await auditSuperadmin(user,"organization_access",orgId);return {role:"owner",organizationId:orgId,userId:user};}
 const m=await member(orgId,user);if(!m||roles&&!roles.includes(m.role)){res.status(403).json({error:"Not authorised in this organization"});return null;}return m;
}
const staff=["owner","admin","teacher","assessor"];
const managers=["owner","admin"];
router.get("/organizations",async(req,res)=>{
 const id=me(req,res);if(!id)return;
 if(isPlatformSuperadmin(id)){
  const all=await db.select({id:organizationsTable.id,name:organizationsTable.name}).from(organizationsTable);
  const own=await db.select({id:organizationMembersTable.organizationId,role:organizationMembersTable.role}).from(organizationMembersTable).where(eq(organizationMembersTable.userId,id));
  const mine=new Map(own.map(m=>[m.id,m.role]));
  await auditSuperadmin(id,"organizations_list");
  // member:false marks schools listed only through the audited platform view.
  // School-scoped features (learner support, class chat) still require membership.
  res.setHeader("Cache-Control","no-store");res.json(all.map(o=>({...o,role:mine.get(o.id)??"owner",member:mine.has(o.id)})));return;
 }
 const rows=await db.select({id:organizationsTable.id,name:organizationsTable.name,role:organizationMembersTable.role}).from(organizationMembersTable).innerJoin(organizationsTable,eq(organizationsTable.id,organizationMembersTable.organizationId)).where(eq(organizationMembersTable.userId,id));
 res.json(rows);
});
router.post("/organizations",async(req,res)=>{
 const id=me(req,res);if(!id)return;
 const body=z.object({name:z.string().trim().min(2).max(200)}).safeParse(req.body);
 if(!body.success){res.status(400).json({error:"Invalid organization name"});return;}
 const org=await db.transaction(async tx=>{
  const [created]=await tx.insert(organizationsTable).values({name:body.data.name,ownerId:id}).returning();
  await tx.insert(organizationMembersTable).values({organizationId:created.id,userId:id,role:"owner"});return created;
 });
 res.status(201).json(org);
});
router.get("/organizations/:orgId/members",async(req,res)=>{
 const id=num.safeParse(req.params.orgId);if(!id.success){res.sendStatus(400);return;}
 if(!await guard(req,res,id.data,managers))return;
 res.json(await db.select({userId:organizationMembersTable.userId,role:organizationMembersTable.role,email:usersTable.email,firstName:usersTable.firstName,lastName:usersTable.lastName}).from(organizationMembersTable).innerJoin(usersTable,eq(usersTable.id,organizationMembersTable.userId)).where(eq(organizationMembersTable.organizationId,id.data)));
});
// Consent-based membership. A manager invites an email; nobody becomes a member
// until the account holder for that email accepts. The response is identical
// whether or not the email belongs to an account (no account-existence oracle,
// no name/email disclosure through the members list). See
// lib/organizationInvitationPolicy.ts and docs/engineering/SECURITY_REVIEW.md.
const MAX_PENDING_INVITATIONS_PER_ORG=500;
router.post("/organizations/:orgId/members",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId);
 const email=normalizeInvitationEmail(req.body?.email);
 const role=req.body?.role;
 if(!oid.success||!email||!isInvitableRole(role)){res.status(400).json({error:"Invalid member details"});return;}
 const actor=await guard(req,res,oid.data,managers);if(!actor)return;
 if(!mayInvite(actor.role,role,isPlatformSuperadmin(req.user!.id))){res.sendStatus(403);return;}
 // Only an existing membership is reported, and managers can already see member emails.
 const [existingMember]=await db.select({userId:organizationMembersTable.userId}).from(organizationMembersTable)
  .innerJoin(usersTable,eq(usersTable.id,organizationMembersTable.userId))
  .where(and(eq(organizationMembersTable.organizationId,oid.data),sql`lower(${usersTable.email}) = ${email}`)).limit(1);
 if(existingMember){res.status(409).json({error:"Already a member"});return;}
 const [pending]=await db.select({value:count()}).from(organizationInvitationsTable)
  .where(and(eq(organizationInvitationsTable.organizationId,oid.data),eq(organizationInvitationsTable.status,"pending")));
 if((pending?.value??0)>=MAX_PENDING_INVITATIONS_PER_ORG){res.status(429).json({error:"Too many open invitations. Revoke unused invitations first."});return;}
 // One open slot per organization and email. An unexpired invitation is left
 // unchanged (idempotent); an expired one is refreshed atomically so the new
 // request really reaches the invitee instead of silently doing nothing.
 await db.insert(organizationInvitationsTable).values({organizationId:oid.data,email,role,invitedBy:req.user!.id})
  .onConflictDoUpdate({
   target:[organizationInvitationsTable.organizationId,organizationInvitationsTable.email],
   targetWhere:sql`status = 'pending'`,
   set:{role,invitedBy:req.user!.id,createdAt:sql`now()`,expiresAt:sql`now() + interval '14 days'`},
   setWhere:sql`${organizationInvitationsTable.expiresAt} <= now()`
  });
 res.setHeader("Cache-Control","no-store");
 res.status(202).json(uniformInvitationResponse());
});
router.get("/organizations/:orgId/invitations",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId);if(!oid.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 res.setHeader("Cache-Control","no-store");
 // Lists only what managers typed; never joins to users, so it reveals nothing about accounts.
 res.json(await db.select({id:organizationInvitationsTable.id,email:organizationInvitationsTable.email,role:organizationInvitationsTable.role,createdAt:organizationInvitationsTable.createdAt,expiresAt:organizationInvitationsTable.expiresAt,expired:sql<boolean>`${organizationInvitationsTable.expiresAt} <= now()`})
  .from(organizationInvitationsTable)
  .where(and(eq(organizationInvitationsTable.organizationId,oid.data),eq(organizationInvitationsTable.status,"pending")))
  .orderBy(desc(organizationInvitationsTable.createdAt)).limit(MAX_PENDING_INVITATIONS_PER_ORG));
});
router.delete("/organizations/:orgId/invitations/:invitationId",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId),iid=num.safeParse(req.params.invitationId);
 if(!oid.success||!iid.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 const [revoked]=await db.update(organizationInvitationsTable).set({status:"revoked",respondedAt:new Date(),respondedBy:req.user!.id})
  .where(and(eq(organizationInvitationsTable.id,iid.data),eq(organizationInvitationsTable.organizationId,oid.data),eq(organizationInvitationsTable.status,"pending")))
  .returning({id:organizationInvitationsTable.id});
 if(!revoked){res.sendStatus(404);return;}
 res.sendStatus(204);
});
// The stored account email is copied from identity claims without requiring
// verification; only trust it when this session also holds the same
// provider-verified email (same rule as notification consent).
async function inviteeEmail(req:Request,userId:string):Promise<string|null>{
 const sid=getSessionId(req),session=sid?await getSession(sid):null;
 if(!session||session.user?.id!==userId)return null;
 const [row]=await db.select({email:usersTable.email}).from(usersTable).where(eq(usersTable.id,userId)).limit(1);
 return verifiedInviteeEmail(row?.email,session.verified_email);
}
// Invitee inbox: only invitations addressed to the signed-in account's own verified email.
router.get("/organization-invitations",async(req,res)=>{
 const id=me(req,res);if(!id)return;
 res.setHeader("Cache-Control","no-store");
 const email=await inviteeEmail(req,id);if(!email){res.json([]);return;}
 res.json(await db.select({id:organizationInvitationsTable.id,organizationId:organizationInvitationsTable.organizationId,organization:organizationsTable.name,role:organizationInvitationsTable.role,expiresAt:organizationInvitationsTable.expiresAt})
  .from(organizationInvitationsTable).innerJoin(organizationsTable,eq(organizationsTable.id,organizationInvitationsTable.organizationId))
  .where(and(eq(organizationInvitationsTable.email,email),eq(organizationInvitationsTable.status,"pending"),gt(organizationInvitationsTable.expiresAt,new Date())))
  .orderBy(desc(organizationInvitationsTable.createdAt)).limit(100));
});
router.post("/organization-invitations/:invitationId/decision",async(req,res)=>{
 const id=me(req,res);if(!id)return;
 const iid=num.safeParse(req.params.invitationId),decision=req.body?.decision;
 if(!iid.success||!isInvitationDecision(decision)){res.sendStatus(400);return;}
 const email=await inviteeEmail(req,id);
 const result=await db.transaction(async tx=>{
  const [invitation]=await tx.select().from(organizationInvitationsTable).where(eq(organizationInvitationsTable.id,iid.data)).limit(1).for("update");
  // Same 404 for missing, answered, expired or someone else's invitation.
  if(!invitation||!mayRespondToInvitation(invitation,email,new Date()))return null;
  if(decision==="accepted")await tx.insert(organizationMembersTable).values({organizationId:invitation.organizationId,userId:id,role:invitation.role}).onConflictDoNothing();
  await tx.update(organizationInvitationsTable).set({status:decision,respondedAt:new Date(),respondedBy:id}).where(eq(organizationInvitationsTable.id,invitation.id));
  return {organizationId:invitation.organizationId,status:decision};
 });
 if(!result){res.status(404).json({error:"Pending invitation not found"});return;}
 res.json(result);
});
router.get("/organizations/:orgId/groups",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId);if(!oid.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 res.json(await db.select().from(learnerGroupsTable).where(eq(learnerGroupsTable.organizationId,oid.data)));
});
router.post("/organizations/:orgId/groups",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId),body=z.object({name:z.string().trim().min(2).max(200)}).safeParse(req.body);
 if(!oid.success||!body.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 const [row]=await db.insert(learnerGroupsTable).values({organizationId:oid.data,name:body.data.name}).returning();res.status(201).json(row);
});
router.post("/organizations/:orgId/groups/:groupId/learners",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId),gid=num.safeParse(req.params.groupId),body=z.object({userId:z.string().min(1)}).safeParse(req.body);
 if(!oid.success||!gid.success||!body.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 const [group]=await db.select().from(learnerGroupsTable).where(and(eq(learnerGroupsTable.id,gid.data),eq(learnerGroupsTable.organizationId,oid.data))).limit(1);
 const learner=await member(oid.data,body.data.userId);
 if(!group||!learner||learner.role!=="learner"){res.status(400).json({error:"Group or learner not eligible"});return;}
 await db.insert(learnerGroupMembersTable).values({groupId:gid.data,userId:body.data.userId}).onConflictDoNothing();
 res.status(201).json({ok:true});
});
router.get("/organizations/:orgId/groups/:groupId/learners",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId),gid=num.safeParse(req.params.groupId);
 if(!oid.success||!gid.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 const [group]=await db.select().from(learnerGroupsTable).where(and(eq(learnerGroupsTable.id,gid.data),eq(learnerGroupsTable.organizationId,oid.data))).limit(1);
 if(!group){res.sendStatus(404);return;}
 res.json(await db.select({userId:usersTable.id,email:usersTable.email}).from(learnerGroupMembersTable).innerJoin(usersTable,eq(usersTable.id,learnerGroupMembersTable.userId)).where(eq(learnerGroupMembersTable.groupId,gid.data)));
});
router.post("/organizations/:orgId/assignments",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId),body=z.object({groupId:z.number().int().positive(),examId:z.number().int().positive(),dueAt:z.iso.datetime().optional()}).safeParse(req.body);
 if(!oid.success||!body.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 const actor = req.user!.id;
 const org = oid.data;
 const due = body.data.dueAt ? new Date(body.data.dueAt) : null;
 const result = await db.transaction(async tx => {
  const [group] = await tx.select({id: learnerGroupsTable.id}).from(learnerGroupsTable)
    .where(and(eq(learnerGroupsTable.id, body.data.groupId), eq(learnerGroupsTable.organizationId, org))).limit(1).for("share");
  const [exam] = await tx.select({id: writtenExamsTable.id, school: writtenExamsTable.organizationId})
    .from(writtenExamsTable).where(and(eq(writtenExamsTable.id, body.data.examId), examAssignableBy(org, actor))).limit(1).for("share");
  if (!group || !exam) return {status: 400, body: {error: "Group or exam not available"}};
  // School-authored content requires current management membership even for an audited platform account.
  if (exam.school !== null || !isPlatformSuperadmin(actor)) {
   const [membership] = await tx.select({role: organizationMembersTable.role}).from(organizationMembersTable)
    .where(and(eq(organizationMembersTable.organizationId, org), eq(organizationMembersTable.userId, actor),
      inArray(organizationMembersTable.role, managers))).limit(1).for("share");
   if (!membership) return {status: 403, body: {error: "School management permission is required."}};
  }
  const values = {organizationId: org, groupId: group.id, examId: exam.id};
  const [assignment] = await tx.insert(examAssignmentsTable).values({...values, createdBy: actor, dueAt: due})
    .onConflictDoNothing({target: [examAssignmentsTable.groupId, examAssignmentsTable.examId]}).returning();
  if (assignment) return {status: 201, body: assignment};
  const [existing] = await tx.select().from(examAssignmentsTable).where(and(
    eq(examAssignmentsTable.organizationId, org), eq(examAssignmentsTable.groupId, group.id), eq(examAssignmentsTable.examId, exam.id),
  )).limit(1);
  if (existing && (existing.dueAt?.getTime() ?? null) === (due?.getTime() ?? null)) return {status: 200, body: existing};
  return {status: 409, body: {error: "This exam is already assigned to the group."}};
 });
 res.status(result.status).json(result.body);
});
router.get("/organizations/:orgId/assignments",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId);if(!oid.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 res.json(await db.select().from(examAssignmentsTable).where(eq(examAssignmentsTable.organizationId,oid.data)).orderBy(desc(examAssignmentsTable.createdAt)));
});
router.get("/my-assignments",async(req,res)=>{
 const id=me(req,res);if(!id)return;
 const rows=await db.select({id:examAssignmentsTable.id,examId:examAssignmentsTable.examId,title:writtenExamsTable.title,organizationId:organizationsTable.id,organization:organizationsTable.name,dueAt:examAssignmentsTable.dueAt}).from(learnerGroupMembersTable)
 .innerJoin(learnerGroupsTable,eq(learnerGroupsTable.id,learnerGroupMembersTable.groupId))
 .innerJoin(organizationMembersTable,and(eq(organizationMembersTable.organizationId,learnerGroupsTable.organizationId),eq(organizationMembersTable.userId,learnerGroupMembersTable.userId)))
 .innerJoin(examAssignmentsTable,eq(examAssignmentsTable.groupId,learnerGroupsTable.id))
 .innerJoin(organizationsTable,eq(organizationsTable.id,examAssignmentsTable.organizationId))
 .innerJoin(writtenExamsTable,and(eq(writtenExamsTable.id,examAssignmentsTable.examId),isNull(writtenExamsTable.organizationId)))
 .where(eq(learnerGroupMembersTable.userId,id));
 res.json(rows);
});
// Effective marks = latest assessor override per question, else the AI mark.
// AI marks on the attempt are never modified; overrides stay an audit trail.
async function organizationSubmissions(orgId:number){
 const rows=await db.select({id:assignmentSubmissionsTable.id,assignmentId:assignmentSubmissionsTable.assignmentId,userId:assignmentSubmissionsTable.userId,attemptId:assignmentSubmissionsTable.attemptId,percentage:writtenExamAttemptsTable.percentage,awardedMarks:writtenExamAttemptsTable.awardedMarks,maxMarks:writtenExamAttemptsTable.maxMarks,feedback:writtenExamAttemptsTable.feedback,answers:writtenExamAttemptsTable.answers}).from(assignmentSubmissionsTable).innerJoin(examAssignmentsTable,eq(examAssignmentsTable.id,assignmentSubmissionsTable.assignmentId)).innerJoin(writtenExamAttemptsTable,eq(writtenExamAttemptsTable.id,assignmentSubmissionsTable.attemptId)).where(eq(examAssignmentsTable.organizationId,orgId));
 // One tenant-scoped query for every override in this organization.
 const overrides=rows.length?await db.select({id:assessorOverridesTable.id,submissionId:assessorOverridesTable.submissionId,questionIndex:assessorOverridesTable.questionIndex,awardedMarks:assessorOverridesTable.awardedMarks,assessorId:assessorOverridesTable.assessorId,reason:assessorOverridesTable.reason,createdAt:assessorOverridesTable.createdAt}).from(assessorOverridesTable)
  .innerJoin(assignmentSubmissionsTable,eq(assignmentSubmissionsTable.id,assessorOverridesTable.submissionId))
  .innerJoin(examAssignmentsTable,eq(examAssignmentsTable.id,assignmentSubmissionsTable.assignmentId))
  .where(eq(examAssignmentsTable.organizationId,orgId)):[];
 const bySubmission=new Map<number,typeof overrides>();
 for(const o of overrides){const list=bySubmission.get(o.submissionId)??[];list.push(o);bySubmission.set(o.submissionId,list);}
 return rows.map(row=>{
  const result=effectiveMarks(row.feedback,bySubmission.get(row.id)??[]);
  return {...row,effectiveAwardedMarks:result.effectiveAwardedMarks,effectivePercentage:result.effectivePercentage,overriddenQuestions:result.overriddenQuestions,
   reviewStatus:result.overriddenQuestions>0?"assessor_adjusted" as const:"ai_provisional" as const,
   effectiveQuestions:result.questions.map(q=>({questionIndex:q.questionIndex,effectiveMarks:q.effectiveMarks,overridden:q.overridden}))};
 });
}
// Learner view of their own assigned-exam results, including assessor review.
// Only rows where the submission belongs to the signed-in user; the assessor's
// identity is not disclosed, the review reason is (it is feedback on their work).
router.get("/my-assignment-results",async(req,res)=>{
 const id=me(req,res);if(!id)return;
 res.setHeader("Cache-Control","private, no-store");
 const rows=await db.select({submissionId:assignmentSubmissionsTable.id,assignmentId:assignmentSubmissionsTable.assignmentId,submittedAt:assignmentSubmissionsTable.submittedAt,title:writtenExamsTable.title,organization:organizationsTable.name,feedback:writtenExamAttemptsTable.feedback})
  .from(assignmentSubmissionsTable)
  .innerJoin(examAssignmentsTable,eq(examAssignmentsTable.id,assignmentSubmissionsTable.assignmentId))
  .innerJoin(organizationsTable,eq(organizationsTable.id,examAssignmentsTable.organizationId))
  .innerJoin(writtenExamsTable,eq(writtenExamsTable.id,examAssignmentsTable.examId))
  .innerJoin(writtenExamAttemptsTable,eq(writtenExamAttemptsTable.id,assignmentSubmissionsTable.attemptId))
  .where(and(eq(assignmentSubmissionsTable.userId,id),eq(writtenExamAttemptsTable.userId,id)))
  .orderBy(desc(assignmentSubmissionsTable.submittedAt)).limit(100);
 const overrides=rows.length?await db.select({id:assessorOverridesTable.id,submissionId:assessorOverridesTable.submissionId,questionIndex:assessorOverridesTable.questionIndex,awardedMarks:assessorOverridesTable.awardedMarks,assessorId:assessorOverridesTable.assessorId,reason:assessorOverridesTable.reason,createdAt:assessorOverridesTable.createdAt})
  .from(assessorOverridesTable).where(inArray(assessorOverridesTable.submissionId,rows.map(r=>r.submissionId))):[];
 res.json(rows.map(row=>{
  const result=effectiveMarks(row.feedback,overrides.filter(o=>o.submissionId===row.submissionId));
  return {submissionId:row.submissionId,assignmentId:row.assignmentId,title:row.title,organization:row.organization,submittedAt:row.submittedAt,
   aiPercentage:result.aiPercentage,effectivePercentage:result.effectivePercentage,effectiveAwardedMarks:result.effectiveAwardedMarks,maxMarks:result.maxMarks,
   reviewStatus:result.overriddenQuestions>0?"assessor_adjusted":"ai_provisional",
   questions:result.questions.map(q=>({questionIndex:q.questionIndex,maxMarks:q.maxMarks,aiMarks:q.aiMarks,effectiveMarks:q.effectiveMarks,overridden:q.overridden,reviewReason:q.override?.reason??null}))};
 }));
});
router.get("/organizations/:orgId/dashboard",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId);if(!oid.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 const [members]=await db.select({value:count()}).from(organizationMembersTable).where(eq(organizationMembersTable.organizationId,oid.data));
 const [groups]=await db.select({value:count()}).from(learnerGroupsTable).where(eq(learnerGroupsTable.organizationId,oid.data));
 const [assignments]=await db.select({value:count()}).from(examAssignmentsTable).where(eq(examAssignmentsTable.organizationId,oid.data));
 const submissions=await organizationSubmissions(oid.data);
 const ai=submissions.length?Math.round(submissions.reduce((n,x)=>n+x.percentage,0)/submissions.length*10)/10:null;
 res.setHeader("Cache-Control","private, no-store");
 res.json({members:members.value,groups:groups.value,assignments:assignments.value,submissions:submissions.length,averageAiScore:ai,
  averageEffectiveScore:averageEffectivePercentage(submissions),assessorAdjustedSubmissions:submissions.filter(x=>x.reviewStatus==="assessor_adjusted").length});
});
router.get("/organizations/:orgId/submissions",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId);if(!oid.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 res.setHeader("Cache-Control","private, no-store");
 res.json(await organizationSubmissions(oid.data));
});
router.post("/organizations/:orgId/submissions/:submissionId/overrides",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId),sid=num.safeParse(req.params.submissionId);
 const body=z.object({questionIndex:z.number().int().min(0),awardedMarks:z.number().min(0),reason:z.string().trim().min(5).max(2000)}).safeParse(req.body);
 if(!oid.success||!sid.success||!body.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 const [submission]=await db.select({attempt:writtenExamAttemptsTable,exam:writtenExamsTable}).from(assignmentSubmissionsTable)
 .innerJoin(examAssignmentsTable,eq(examAssignmentsTable.id,assignmentSubmissionsTable.assignmentId))
 .innerJoin(writtenExamAttemptsTable,eq(writtenExamAttemptsTable.id,assignmentSubmissionsTable.attemptId))
 .innerJoin(writtenExamsTable,eq(writtenExamsTable.id,examAssignmentsTable.examId))
 .where(and(eq(assignmentSubmissionsTable.id,sid.data),eq(examAssignmentsTable.organizationId,oid.data))).limit(1);
 if(!submission||body.data.questionIndex>=submission.exam.questions.length||body.data.awardedMarks>submission.exam.questions[body.data.questionIndex].maxMarks){res.status(400).json({error:"Invalid question or marks"});return;}
 const [row]=await db.insert(assessorOverridesTable).values({submissionId:sid.data,assessorId:req.user!.id,...body.data}).returning();
 res.status(201).json(row);
});
router.get("/organizations/:orgId/submissions/:submissionId/overrides",async(req,res)=>{
 const oid=num.safeParse(req.params.orgId),sid=num.safeParse(req.params.submissionId);
 if(!oid.success||!sid.success){res.sendStatus(400);return;}
 if(!await guard(req,res,oid.data,managers))return;
 const [s]=await db.select({id:assignmentSubmissionsTable.id}).from(assignmentSubmissionsTable).innerJoin(examAssignmentsTable,eq(examAssignmentsTable.id,assignmentSubmissionsTable.assignmentId)).where(and(eq(assignmentSubmissionsTable.id,sid.data),eq(examAssignmentsTable.organizationId,oid.data))).limit(1);
 if(!s){res.sendStatus(404);return;}
 res.json(await db.select().from(assessorOverridesTable).where(eq(assessorOverridesTable.submissionId,sid.data)).orderBy(desc(assessorOverridesTable.createdAt)));
});
export default router;
import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, varchar, real } from "drizzle-orm/pg-core";
import { usersTable } from "./auth";
import { writtenExamsTable, writtenExamAttemptsTable } from "./writtenExams";

export const organizationsTable = pgTable("organizations", {
 id: serial("id").primaryKey(),
 name: varchar("name",{length:200}).notNull(),
 ownerId: varchar("owner_id").notNull().references(()=>usersTable.id),
 createdAt: timestamp("created_at",{withTimezone:true}).notNull().defaultNow()
});
export const organizationMembersTable = pgTable("organization_members",{
 organizationId: integer("organization_id").notNull().references(()=>organizationsTable.id,{onDelete:"cascade"}),
 userId: varchar("user_id").notNull().references(()=>usersTable.id,{onDelete:"cascade"}),
 role: varchar("role",{length:24}).notNull(),
 joinedAt: timestamp("joined_at",{withTimezone:true}).notNull().defaultNow()
},t=>[primaryKey({columns:[t.organizationId,t.userId]}),index("org_members_user_idx").on(t.userId)]);
// Consent-based membership: a manager invites an email; a membership row is
// only created when that account holder accepts. Reviewed SQL migration:
// lib/db/migrations/20261122_organization_invitations.sql (also adds CHECKs).
export const organizationInvitationsTable = pgTable("organization_invitations",{
 id: serial("id").primaryKey(),
 organizationId: integer("organization_id").notNull().references(()=>organizationsTable.id,{onDelete:"cascade"}),
 email: varchar("email",{length:320}).notNull(),
 role: varchar("role",{length:24}).notNull(),
 invitedBy: varchar("invited_by").notNull().references(()=>usersTable.id,{onDelete:"cascade"}),
 status: varchar("status",{length:16}).notNull().default("pending"),
 createdAt: timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
 expiresAt: timestamp("expires_at",{withTimezone:true}).notNull().default(sql`now() + interval '14 days'`),
 respondedAt: timestamp("responded_at",{withTimezone:true}),
 respondedBy: varchar("responded_by").references(()=>usersTable.id,{onDelete:"set null"})
},t=>[
 uniqueIndex("organization_invitations_open_idx").on(t.organizationId,t.email).where(sql.raw("status = 'pending'")),
 index("organization_invitations_email_idx").on(t.email).where(sql.raw("status = 'pending'"))
]);
export const learnerGroupsTable = pgTable("learner_groups",{
 id: serial("id").primaryKey(),
 organizationId: integer("organization_id").notNull().references(()=>organizationsTable.id,{onDelete:"cascade"}),
 name: varchar("name",{length:200}).notNull(),
 createdAt: timestamp("created_at",{withTimezone:true}).notNull().defaultNow()
},t=>[index("learner_groups_org_idx").on(t.organizationId)]);
export const learnerGroupMembersTable = pgTable("learner_group_members",{
 groupId: integer("group_id").notNull().references(()=>learnerGroupsTable.id,{onDelete:"cascade"}),
 userId: varchar("user_id").notNull().references(()=>usersTable.id,{onDelete:"cascade"})
},t=>[primaryKey({columns:[t.groupId,t.userId]})]);
export const examAssignmentsTable = pgTable("exam_assignments",{
 id:serial("id").primaryKey(),
 organizationId:integer("organization_id").notNull().references(()=>organizationsTable.id,{onDelete:"cascade"}),
 groupId:integer("group_id").notNull().references(()=>learnerGroupsTable.id,{onDelete:"cascade"}),
 examId:integer("exam_id").notNull().references(()=>writtenExamsTable.id,{onDelete:"cascade"}),
 createdBy:varchar("created_by").notNull().references(()=>usersTable.id),
 dueAt:timestamp("due_at",{withTimezone:true}),
 createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow()
},t=>[index("exam_assignments_org_idx").on(t.organizationId),uniqueIndex("exam_assignments_group_exam_idx").on(t.groupId,t.examId)]);
export const assignmentSubmissionsTable = pgTable("assignment_submissions",{
 id:serial("id").primaryKey(),
 assignmentId:integer("assignment_id").notNull().references(()=>examAssignmentsTable.id,{onDelete:"cascade"}),
 userId:varchar("user_id").notNull().references(()=>usersTable.id,{onDelete:"cascade"}),
 attemptId:integer("attempt_id").notNull().references(()=>writtenExamAttemptsTable.id,{onDelete:"cascade"}),
 submittedAt:timestamp("submitted_at",{withTimezone:true}).notNull().defaultNow()
},t=>[uniqueIndex("assignment_submissions_attempt_unique").on(t.attemptId),index("assignment_submissions_assignment_idx").on(t.assignmentId)]);
export type EducatorWrittenResult = {
 marks: { awardedMarks: number; maxMarks: number; feedback: string }[];
 awardedMarks: number;
 maxMarks: number;
 percentage: number;
};
export const educatorWrittenSubmissionsTable = pgTable("educator_written_submissions", {
 id: serial("id").primaryKey(),
 assignmentId: integer("assignment_id").notNull().references(() => examAssignmentsTable.id, {onDelete:"cascade"}),
 learnerId: varchar("learner_id").notNull().references(() => usersTable.id, {onDelete:"cascade"}),
 answers: jsonb("answers").$type<string[]>().notNull(),
 submittedAt: timestamp("submitted_at", {withTimezone:true}).notNull().defaultNow(),
 result: jsonb("result").$type<EducatorWrittenResult>(),
 reviewedAt: timestamp("reviewed_at", {withTimezone:true}),
 reviewedBy: varchar("reviewed_by").references(() => usersTable.id),
}, t => [
  uniqueIndex("educator_written_one_submission").on(t.assignmentId, t.learnerId),
  check("educator_written_submissions_answers_check", sql`jsonb_typeof(${t.answers}) = 'array'`),
  check("educator_written_submissions_result_check", sql`${t.result} IS NULL OR jsonb_typeof(${t.result}) = 'object'`),
  check("educator_written_submissions_check", sql`
    (${t.result} IS NULL AND ${t.reviewedAt} IS NULL AND ${t.reviewedBy} IS NULL)
    OR (${t.result} IS NOT NULL AND ${t.reviewedAt} IS NOT NULL AND ${t.reviewedBy} IS NOT NULL)
  `),
]);
export const assessorOverridesTable=pgTable("assessor_overrides",{
 id:serial("id").primaryKey(),
 submissionId:integer("submission_id").notNull().references(()=>assignmentSubmissionsTable.id,{onDelete:"cascade"}),
 assessorId:varchar("assessor_id").notNull().references(()=>usersTable.id),
 questionIndex:integer("question_index").notNull(),
 awardedMarks:real("awarded_marks").notNull(),
 reason:text("reason").notNull(),
 createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow()
},t=>[index("assessor_overrides_submission_idx").on(t.submissionId)]);

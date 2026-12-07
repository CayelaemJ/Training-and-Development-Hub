import { integer, pgTable, serial, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";
import { academicAssessmentsTable, academicGradesTable } from "./academic";
import { educatorWrittenSubmissionsTable, examAssignmentsTable } from "./organizations";
import { usersTable } from "./auth";
import { writtenExamAttemptsTable } from "./writtenExams";
export const academicExamLinksTable=pgTable("academic_exam_links",{
 id:serial("id").primaryKey(),
 assessmentId:integer("assessment_id").notNull().references(()=>academicAssessmentsTable.id,{onDelete:"cascade"}),
 assignmentId:integer("assignment_id").notNull().references(()=>examAssignmentsTable.id,{onDelete:"cascade"}),
 createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[uniqueIndex("academic_exam_link_assessment_unique").on(t.assessmentId),uniqueIndex("academic_exam_link_assignment_unique").on(t.assignmentId)]);
export const academicExamReviewsTable=pgTable("academic_exam_reviews",{
 id:serial("id").primaryKey(),
 linkId:integer("link_id").notNull().references(()=>academicExamLinksTable.id,{onDelete:"cascade"}),
 attemptId:integer("attempt_id").notNull().references(()=>writtenExamAttemptsTable.id,{onDelete:"cascade"}),
 reviewerId:varchar("reviewer_id").notNull(),
 reviewedAt:timestamp("reviewed_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[uniqueIndex("academic_exam_review_attempt_unique").on(t.attemptId)]);


export const academicWrittenGradeReviewsTable = pgTable("academic_written_grade_reviews", {
  submissionId: integer("submission_id").primaryKey().references(() => educatorWrittenSubmissionsTable.id, { onDelete: "restrict" }),
  linkId: integer("link_id").notNull().references(() => academicExamLinksTable.id, { onDelete: "restrict" }),
  gradeId: integer("grade_id").notNull().unique("academic_written_grade_reviews_grade_id_key").references(() => academicGradesTable.id, { onDelete: "restrict" }),
  reviewerId: varchar("reviewer_id").notNull().references(() => usersTable.id, { onDelete: "restrict" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
});

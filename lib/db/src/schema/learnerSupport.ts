import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organizationsTable } from "./organizations";
import { usersTable } from "./auth";
import { academicCoursesTable, academicGradesTable } from "./academic";
import { educationFrameworkVersionsTable } from "./educationFrameworks";
export const learnerSupportTicketsTable = pgTable(
  "learner_support_tickets",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizationsTable.id),
    frameworkVersionId: integer("framework_version_id").references(
      () => educationFrameworkVersionsTable.id,
    ),
    courseId: integer("course_id")
      .notNull()
      .references(() => academicCoursesTable.id),
    learnerId: varchar("learner_id")
      .notNull()
      .references(() => usersTable.id),
    concept: varchar("concept", { length: 160 }).notNull(),
    question: text("question").notNull(),
    attempted: text("attempted").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("open"),
    assignedTo: varchar("assigned_to").references(() => usersTable.id),
    version: integer("version").notNull().default(1),
    requestKey: varchar("request_key", { length: 80 }).notNull(),
    baselineGradeId: integer("baseline_grade_id").references(
      () => academicGradesTable.id,
    ),
    followupGradeId: integer("followup_grade_id").references(
      () => academicGradesTable.id,
    ),
    outcome: jsonb("outcome").$type<{
      baseline: number;
      followup: number;
      improvementPp: number;
      comparisonReason: string;
      reviewedBy: string;
    }>(),
    feedback: varchar("feedback", { length: 24 }),
    reviewAt: timestamp("review_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("support_request_idempotency").on(t.learnerId, t.requestKey),
    index("support_org_queue").on(t.organizationId, t.status, t.id),
    index("support_learner_timeline").on(t.learnerId, t.organizationId, t.id),
    index("support_assignee_queue").on(t.assignedTo, t.status, t.id),
  ],
);
export const learnerSupportEventsTable = pgTable(
  "learner_support_events",
  {
    id: serial("id").primaryKey(),
    ticketId: integer("ticket_id")
      .notNull()
      .references(() => learnerSupportTicketsTable.id),
    actorId: varchar("actor_id")
      .notNull()
      .references(() => usersTable.id),
    kind: varchar("kind", { length: 32 }).notNull(),
    body: text("body").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("support_event_timeline").on(t.ticketId, t.id)],
);

export type SupportEvidence = {
  reasons: ("repeated_low_results" | "declining_results")[];
  certainty: "limited" | "moderate";
  declinePoints: number | null;
  rules: { lowMarkPercent: number; declinePoints: number };
  results: {
    gradeId: number;
    title: string;
    assessedAt: string;
    percentage: number;
  }[];
};

export const supportRecommendationsTable = pgTable(
  "support_recommendations",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizationsTable.id),
    courseId: integer("course_id")
      .notNull()
      .references(() => academicCoursesTable.id),
    learnerId: varchar("learner_id")
      .notNull()
      .references(() => usersTable.id),
    academicYear: integer("academic_year").notNull(),
    frameworkVersionId: integer("framework_version_id").references(
      () => educationFrameworkVersionsTable.id,
    ),
    category: varchar("category", { length: 32 }).notNull(),
    fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
    evidence: jsonb("evidence").$type<SupportEvidence>().notNull(),
    ticketId: integer("ticket_id").references(
      () => learnerSupportTicketsTable.id,
    ),
    reviewerId: varchar("reviewer_id").references(() => usersTable.id),
    reviewReason: text("review_reason"),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("support_recommendation_evidence_unique").on(
      t.organizationId,
      t.courseId,
      t.learnerId,
      t.academicYear,
      t.category,
      t.fingerprint,
    ),
    uniqueIndex("support_recommendation_ticket_unique").on(t.ticketId),
    index("support_recommendation_queue").on(
      t.organizationId,
      t.courseId,
      t.academicYear,
      t.status,
      t.id,
    ),
  ],
);

export const supportScanSchedulesTable = pgTable(
  "support_scan_schedules",
  {
    organizationId: integer("organization_id").notNull(),
    courseId: integer("course_id").notNull(),
    academicYear: integer("academic_year").notNull(),
    enabled: boolean("enabled").notNull(),
    learnerCursor: text("learner_cursor").notNull().default(""),
    nextRunAt: timestamp("next_run_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastCompletedAt: timestamp("last_completed_at", { withTimezone: true }),
    lastFailureAt: timestamp("last_failure_at", { withTimezone: true }),
    updatedBy: varchar("updated_by").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "support_scan_schedules_pkey",
      columns: [table.organizationId, table.courseId, table.academicYear],
    }),
    foreignKey({
      name: "support_scan_course_tenant_fk",
      columns: [table.organizationId, table.courseId],
      foreignColumns: [
        academicCoursesTable.organizationId,
        academicCoursesTable.id,
      ],
    }).onDelete("cascade"),
    check(
      "support_scan_year_check",
      sql`${table.academicYear} BETWEEN 2000 AND 2200`,
    ),
    index("support_scan_schedules_due_idx")
      .on(
        table.nextRunAt,
        table.organizationId,
        table.courseId,
        table.academicYear,
      )
      .where(sql`${table.enabled}`),
  ],
);

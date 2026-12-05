import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, serial, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";
import { usersTable } from "./auth";
import { organizationsTable } from "./organizations";

export const privacyRequestsTable = pgTable("privacy_requests", {
  id: serial("id").primaryKey(),
  organizationId: integer("organization_id").notNull().references(() => organizationsTable.id),
  requesterId: varchar("requester_id").notNull().references(() => usersTable.id),
  kind: varchar("kind", { length: 16 }).notNull(),
  countryCode: varchar("country_code", { length: 5 }).notNull(),
  status: varchar("status", { length: 16 }).notNull().default("submitted"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: varchar("reviewed_by").references(() => usersTable.id),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  closedBy: varchar("closed_by").references(() => usersTable.id),
}, table => [
  check("privacy_requests_kind_check", sql`${table.kind} IN ('access', 'correction', 'export', 'deletion', 'restriction', 'objection')`),
  check("privacy_requests_country_code_check", sql`${table.countryCode} IN ('ZA', 'BW', 'UNSET')`),
  check("privacy_requests_status_check", sql`${table.status} IN ('submitted', 'reviewing', 'completed', 'declined')`),
  check("privacy_requests_review_check", sql`
    (${table.status} = 'submitted' AND ${table.reviewedAt} IS NULL AND ${table.reviewedBy} IS NULL AND ${table.closedAt} IS NULL AND ${table.closedBy} IS NULL)
    OR (${table.status} = 'reviewing' AND ${table.reviewedAt} IS NOT NULL AND ${table.reviewedBy} IS NOT NULL AND ${table.closedAt} IS NULL AND ${table.closedBy} IS NULL)
    OR (${table.status} IN ('completed', 'declined') AND ${table.reviewedAt} IS NOT NULL AND ${table.reviewedBy} IS NOT NULL AND ${table.closedAt} IS NOT NULL AND ${table.closedBy} IS NOT NULL)
  `),
  uniqueIndex("privacy_requests_open_idx")
    .on(table.organizationId, table.requesterId, table.kind)
    .where(sql`status IN ('submitted', 'reviewing')`),
  index("privacy_requests_self_idx").on(table.requesterId, table.organizationId, table.id.desc()),
  index("privacy_requests_school_idx").on(table.organizationId, table.id.desc()),
]);

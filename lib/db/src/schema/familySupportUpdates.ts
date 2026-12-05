import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth";
import { guardianVerificationEventsTable } from "./guardianVerification";
import { guardianRelationshipsTable } from "./institutionRecords";
import { learnerSupportTicketsTable } from "./learnerSupport";
import { organizationsTable } from "./organizations";

export const familySupportUpdatesTable = pgTable(
  "family_support_updates",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizationsTable.id),
    ticketId: integer("ticket_id")
      .notNull()
      .references(() => learnerSupportTicketsTable.id),
    academicYear: integer("academic_year").notNull(),
    message: text("message").notNull(),
    requestKey: uuid("request_key").notNull(),
    publishedBy: varchar("published_by")
      .notNull()
      .references(() => usersTable.id),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    withdrawnBy: varchar("withdrawn_by").references(() => usersTable.id),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "family_support_update_message_check",
      sql`char_length(trim(${t.message})) BETWEEN 10 AND 500`,
    ),
    check(
      "family_support_update_withdrawal_check",
      sql`(${t.withdrawnAt} IS NULL) = (${t.withdrawnBy} IS NULL)`,
    ),
    uniqueIndex("family_support_update_request_unique").on(
      t.ticketId,
      t.requestKey,
    ),
    uniqueIndex("family_support_update_active_unique")
      .on(t.ticketId)
      .where(sql`${t.withdrawnAt} IS NULL`),
  ],
);

export const familySupportRecipientsTable = pgTable(
  "family_support_recipients",
  {
    updateId: integer("update_id")
      .notNull()
      .references(() => familySupportUpdatesTable.id),
    relationshipId: integer("relationship_id")
      .notNull()
      .references(() => guardianRelationshipsTable.id),
    verificationId: integer("verification_id")
      .notNull()
      .references(() => guardianVerificationEventsTable.id),
  },
  (t) => [
    primaryKey({
      name: "family_support_recipients_pkey",
      columns: [t.updateId, t.relationshipId],
    }),
    index("family_support_recipients_relationship_idx").on(
      t.relationshipId,
      t.updateId,
    ),
  ],
);

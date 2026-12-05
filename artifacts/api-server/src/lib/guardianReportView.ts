import { z } from "zod/v4";
import { contentDigest } from "./reportCryptography";

// An issued snapshot can predate the academic-only policy. The family view
// explicitly selects its fields and leaves the stored report intact.
const academicSnapshot = z.object({
  year: z.number().int().optional(),
  grade: z.string(),
  enrolmentStatus: z.string().optional(),
  average: z.number().nullable().default(null),
  official: z.boolean().optional(),
  subjects: z.array(z.object({
    name: z.string(),
    percentage: z.number(),
    assessmentCount: z.number().int().optional(),
  })).default([]),
  attendance: z.object({
    recordedDays: z.number().int(),
    presentDays: z.number().int(),
    rate: z.number().nullable(),
  }).optional(),
});

export function guardianReportView(snapshot: unknown) {
  const parsed = academicSnapshot.safeParse(snapshot);
  if (!parsed.success) return null;
  return {
    snapshot: parsed.data,
    // The integrity API independently verifies the original stored report.
    contentHash: contentDigest(parsed.data),
    snapshotView: "guardian_academic" as const,
  };
}

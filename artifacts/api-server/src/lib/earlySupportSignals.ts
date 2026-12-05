import { createHash } from "node:crypto";
import type { SupportEvidence } from "@workspace/db";

export const comparableCategories = [
  "assignment",
  "test",
  "exam",
  "practical",
  "oral",
  "project",
];
export const evidenceWindow = 4;
export const defaultSupportRules = { lowMarkPercent: 50, declinePoints: 15 };
export type SupportRules = typeof defaultSupportRules;

export type AssessmentResult = {
  learnerId: string;
  gradeId: number;
  category: string;
  title: string;
  marks: number;
  maxMarks: number;
  assessedAt: Date;
};

const round = (value: number) => Math.round(value * 10) / 10;
const evidenceFingerprint = (evidence: SupportEvidence) =>
  createHash("sha256").update(JSON.stringify(evidence)).digest("hex");

export function matchesEvidence(
  signal: { evidence: SupportEvidence; fingerprint: string },
  savedFingerprint: string,
) {
  if (signal.fingerprint === savedFingerprint) return true;
  // PostgreSQL JSONB reorders object properties. Historical fingerprints
  // include the rule order found at scan time, so accept either ordering of
  // the same two values while holding every mark and evidence field fixed.
  const { lowMarkPercent, declinePoints } = signal.evidence.rules;
  return [
    { lowMarkPercent, declinePoints },
    { declinePoints, lowMarkPercent },
  ].some(
    (rules) =>
      evidenceFingerprint({ ...signal.evidence, rules }) === savedFingerprint,
  );
}

export function assessmentSignals(
  rows: AssessmentResult[],
  rules: SupportRules,
) {
  const groups = new Map<string, AssessmentResult[]>();
  for (const row of rows) {
    if (
      !Number.isFinite(row.marks) ||
      !Number.isFinite(row.maxMarks) ||
      row.maxMarks <= 0 ||
      row.marks < 0 ||
      row.marks > row.maxMarks
    )
      continue;
    const key = JSON.stringify([row.learnerId, row.category]);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }

  return Array.from(groups.values()).flatMap((group) => {
    const recent = group
      .sort(
        (a, b) =>
          b.assessedAt.getTime() - a.assessedAt.getTime() ||
          b.gradeId - a.gradeId,
      )
      .slice(0, evidenceWindow);
    if (recent.length < 3) return [];
    const percentages = recent.map(
      ({ marks, maxMarks }) => (marks / maxMarks) * 100,
    );
    const reasons: SupportEvidence["reasons"] = [];
    if (
      percentages.slice(0, 3).every((value) => value < rules.lowMarkPercent)
    ) {
      reasons.push("repeated_low_results");
    }
    const [latest, previous, older, oldest] = percentages;
    const decline =
      oldest === undefined ? null : (older + oldest - latest - previous) / 2;
    if (decline !== null && decline >= rules.declinePoints)
      reasons.push("declining_results");
    if (!reasons.length) return [];

    const evidence: SupportEvidence = {
      reasons,
      certainty: reasons.length === 2 ? "moderate" : "limited",
      declinePoints: decline === null ? null : round(decline),
      rules,
      results: recent.map(({ gradeId, title, assessedAt }, index) => ({
        gradeId,
        title,
        assessedAt: assessedAt.toISOString(),
        percentage: round(percentages[index]),
      })),
    };
    return [
      {
        learnerId: recent[0].learnerId,
        category: recent[0].category,
        evidence,
        fingerprint: evidenceFingerprint(evidence),
      },
    ];
  });
}

import { z } from "zod";

export const privacyRequestKinds = ["access", "correction", "export", "deletion", "restriction", "objection"] as const;
export const privacyRequestInput = z.strictObject({ kind: z.enum(privacyRequestKinds) });
export const privacyReviewInput = z.strictObject({ action: z.enum(["reviewing", "completed", "declined"]) });

export type PrivacyReviewAction = z.infer<typeof privacyReviewInput>["action"];

export function priorPrivacyStatus(action: PrivacyReviewAction) {
  return action === "reviewing" ? "submitted" : "reviewing";
}

export function privacyId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= 2147483647 ? id : null;
}

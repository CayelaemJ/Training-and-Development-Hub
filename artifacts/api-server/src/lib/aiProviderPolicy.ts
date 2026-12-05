export type AiProviderConfiguration = {
  configured: boolean;
  preferredProvider: "groq" | "none";
  developmentModel: string;
};

/**
 * Operators record an independently verified, expiring deployment approval.
 * The reference points to evidence held outside Git. A key alone never
 * enables provider traffic, and approval does not authorize learner data.
 */
export function groqPrivacyApproved(
  environment: NodeJS.ProcessEnv = process.env,
  now: number = Date.now(),
): boolean {
  const raw = environment.CABO_GROQ_PRIVACY_APPROVAL;
  if (!raw || raw.length > 2048) return false;
  try {
    const approval = JSON.parse(raw);
    if (
      typeof approval?.reference !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{2,119}$/.test(approval.reference) ||
      typeof approval.expiresAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(approval.expiresAt)
    ) return false;
    const expiresAt = Date.parse(approval.expiresAt);
    const canonicalExpiry = approval.expiresAt.includes(".")
      ? approval.expiresAt
      : approval.expiresAt.replace(/Z$/, ".000Z");
    return expiresAt > now &&
      new Date(expiresAt).toISOString() === canonicalExpiry &&
      approval.dataProcessingAgreement === true &&
      approval.subprocessorsReviewed === true &&
      approval.crossBorderTransfersApproved === true &&
      approval.noTraining === true &&
      approval.zeroDataRetentionVerified === true;
  } catch {
    return false;
  }
}

/** Routes bearing private or unclassified inputs may use local workflows only. */
export function groqOperationAllowed(operation: string): boolean {
  return operation === "provider_smoke_test";
}

export function aiProviderConfiguration(environment: NodeJS.ProcessEnv = process.env): AiProviderConfiguration {
  const configured = groqApiKey(environment) !== null;
  return {
    configured,
    preferredProvider: configured ? "groq" : "none",
    developmentModel: environment.GROQ_EXAM_MODEL?.trim() || "openai/gpt-oss-120b",
  };
}

export function groqApiKey(environment: NodeJS.ProcessEnv = process.env): string | null {
  return groqPrivacyApproved(environment) ? environment.GROQ_API_KEY?.trim() || null : null;
}

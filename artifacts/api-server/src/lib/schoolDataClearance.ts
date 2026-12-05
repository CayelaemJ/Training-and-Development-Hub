import { eq } from "drizzle-orm";
import {
  db,
  institutionSetupTable as setup,
  institutionDataClearancesTable as clearance,
} from "@workspace/db";
import { assessSchoolDataRelease } from "./schoolDataReleasePolicy";

export async function schoolDataClearance(
  database: Pick<typeof db, "select">,
  organizationId: number,
  now = new Date(),
  lock = false,
) {
  const query = database
    .select({
      countryCode: setup.countryCode,
      setupStatus: setup.status,
      approvalCountry: clearance.countryCode,
      approvalState: clearance.state,
      evidenceReference: clearance.evidenceReference,
      transferState: clearance.transferState,
      transferAssessmentReference: clearance.transferAssessmentReference,
      botswanaLocalCopyReference: clearance.botswanaLocalCopyReference,
      botswanaLocalCopyVerifiedAt: clearance.botswanaLocalCopyVerifiedAt,
      approvedAt: clearance.approvedAt,
      expiresAt: clearance.expiresAt,
    })
    .from(setup)
    .innerJoin(clearance, eq(clearance.organizationId, setup.organizationId))
    .where(eq(setup.organizationId, organizationId))
    .limit(1);
  const [record] = await (lock ? query.for("share") : query);
  return assessSchoolDataRelease(record ?? null, now);
}

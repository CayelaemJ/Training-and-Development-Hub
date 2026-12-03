export const AGGREGATE_MIN_COHORT = 10;
export const OVERSIGHT_ROLES = ["district_director", "provincial_director", "national_director", "group_executive"] as const;

export function configuredMinimumCohort(value: string | undefined): number | null {
  if (value === undefined) return AGGREGATE_MIN_COHORT;
  const threshold = Number(value);
  return Number.isSafeInteger(threshold) && threshold >= AGGREGATE_MIN_COHORT ? threshold : null;
}

export function safeAggregate(count: number, threshold = AGGREGATE_MIN_COHORT): number | null {
  return Number.isInteger(count) && count >= threshold ? count : null;
}

export function canSeeSchoolRollup(membership: string | null, delegatedRoles: readonly string[], superadmin: boolean): boolean {
  return superadmin || membership === "owner" || membership === "admin" ||
    ((membership === "teacher" || membership === "assessor") &&
      OVERSIGHT_ROLES.some(role => delegatedRoles.includes(role)));
}

type AttendanceTotals = {
  recordedEntries: number;
  presentEntries: number;
  attendanceLearners: number;
  presentLearners: number;
  otherLearners: number;
};

/** Repeated learner-days never satisfy a cohort threshold. Suppress both sides of the rate. */
export function recordedAttendanceRate(
  enrolledLearners: number,
  attendance: AttendanceTotals | undefined,
  threshold = AGGREGATE_MIN_COHORT,
): number | null {
  if (
    !attendance || attendance.recordedEntries <= 0 ||
    [enrolledLearners, attendance.attendanceLearners, attendance.presentLearners, attendance.otherLearners]
      .some(count => safeAggregate(count, threshold) === null)
  ) return null;
  return Math.round(attendance.presentEntries / attendance.recordedEntries * 100);
}

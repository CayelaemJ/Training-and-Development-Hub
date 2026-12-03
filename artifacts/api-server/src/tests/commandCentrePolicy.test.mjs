import test from "node:test";
import assert from "node:assert/strict";
import { safeAggregate, canSeeSchoolRollup, configuredMinimumCohort, recordedAttendanceRate } from "../lib/commandCentrePolicy.ts";

test("small school populations remain suppressed", () => {
  assert.equal(safeAggregate(1), null);
  assert.equal(safeAggregate(9), null);
  assert.equal(safeAggregate(10), 10);
});

test("district staff need current membership and an explicit school-specific grant", () => {
  assert.equal(canSeeSchoolRollup(null, [], false), false);
  assert.equal(canSeeSchoolRollup("learner", ["district_director"], false), false);
  assert.equal(canSeeSchoolRollup(null, ["district_director"], false), false);
  assert.equal(canSeeSchoolRollup("teacher", ["district_director"], false), true);
  assert.equal(canSeeSchoolRollup("teacher", [], false), false);
  assert.equal(canSeeSchoolRollup("owner", [], false), true);
});

test("configuration can increase the default privacy threshold", () => {
  assert.equal(configuredMinimumCohort(undefined), 10);
  assert.equal(configuredMinimumCohort("20"), 20);
  for (const value of ["9", "", "true", "10.5", "-10"]) assert.equal(configuredMinimumCohort(value), null);
});

test("attendance cells are suppressed independently of repeated days or total enrolment", () => {
  const totals = {
    recordedEntries: 100, presentEntries: 90, attendanceLearners: 15, presentLearners: 13, otherLearners: 10,
  };
  assert.equal(recordedAttendanceRate(20, totals), 90);
  assert.equal(recordedAttendanceRate(20, { ...totals, attendanceLearners: 1 }), null);
  assert.equal(recordedAttendanceRate(20, { ...totals, otherLearners: 9 }), null);
  assert.equal(recordedAttendanceRate(20, { ...totals, presentLearners: 9 }), null);
  assert.equal(recordedAttendanceRate(20, totals, 20), null);
  assert.equal(recordedAttendanceRate(9, totals), null);
  assert.equal(recordedAttendanceRate(20, undefined), null);
});

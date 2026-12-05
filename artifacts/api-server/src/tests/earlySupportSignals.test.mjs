import test from "node:test";
import assert from "node:assert/strict";
import {
  assessmentSignals,
  defaultSupportRules,
  matchesEvidence,
} from "../lib/earlySupportSignals.ts";

const dates = [1, 2, 3, 4].map((day) => new Date(Date.UTC(2026, 0, day)));
const results = (marks) =>
  marks.map((value, index) => ({
    learnerId: "synthetic-learner",
    gradeId: index + 1,
    category: "test",
    title: "Arithmetic check " + (index + 1),
    marks: value,
    maxMarks: 100,
    assessedAt: dates[index],
  }));
const cases = [
  ["no results", [], []],
  ["one result is insufficient", [0], []],
  ["two results are insufficient", [0, 0], []],
  [
    "three results establish a low-results signal",
    [24, 49, 44],
    ["repeated_low_results"],
  ],
  ["three results are insufficient for a decline", [98, 78, 56], []],
  [
    "an exact threshold does not count as below the support threshold",
    [49, 50, 49],
    [],
  ],
  ["a 15-point decline qualifies", [80, 80, 65, 65], ["declining_results"]],
  [
    "a 14-point decline stays below the decline threshold",
    [79, 81, 85, 47],
    [],
  ],
  ["recovering marks clear the signal", [20, 30, 45, 80], []],
  [
    "both indicators are captured in one recommendation",
    [80, 40, 33, 25],
    ["repeated_low_results", "declining_results"],
  ],
  [
    "feasible zero marks count as measured evidence",
    [0, 0, 0],
    ["repeated_low_results"],
  ],
  ["marks above assessment maximum cannot establish evidence", [0, 0, 101], []],
  ["negative marks cannot establish evidence", [0, -1, 0], []],
  ["nonfinite marks cannot establish evidence", [0, Infinity, 0], []],
];

for (const [name, marks, expected] of cases) {
  test(name, () => {
    const [signal] = assessmentSignals(results(marks), defaultSupportRules);
    assert.deepEqual(signal?.evidence.reasons ?? [], expected);
  });
}

test("different assessment categories do not combine into a decline", () => {
  const records = results([95, 90, 37, 19]);
  records[1].category = "oral";
  assert.deepEqual(assessmentSignals(records, defaultSupportRules), []);
});

test("separate learner records cannot fill missing evidence", () => {
  const records = results([45, 35, 21]);
  records[0].learnerId = "other-synthetic-learner";
  assert.deepEqual(assessmentSignals(records, defaultSupportRules), []);
});

test("result percentages are normalized before evaluating a decline", () => {
  const records = results([8, 24, 60, 20]);
  [records[0].maxMarks, records[1].maxMarks, records[3].maxMarks] = [
    10, 30, 40,
  ];
  const [signal] = assessmentSignals(records, defaultSupportRules);
  assert.equal(signal.evidence.declinePoints, 25);
  assert.deepEqual(
    signal.evidence.results.map(({ percentage }) => percentage),
    [50, 60, 80, 80],
  );
});

test("a zero scale is excluded from the evidence window", () => {
  const records = results([0, 15, 46]);
  records[0].maxMarks = 0;
  assert.deepEqual(assessmentSignals(records, defaultSupportRules), []);
});

test("the same evidence yields a stable fingerprint despite input ordering", () => {
  const records = results([28, 31, 35]);
  const [direct] = assessmentSignals(records, defaultSupportRules);
  const [reversed] = assessmentSignals(
    [...records].reverse(),
    defaultSupportRules,
  );
  assert.equal(direct.fingerprint, reversed.fingerprint);
});

test("correcting a published mark changes the fingerprint", () => {
  const records = results([28, 31, 35]);
  const [before] = assessmentSignals(records, defaultSupportRules);
  records[0].marks = 32;
  const [after] = assessmentSignals(records, defaultSupportRules);
  assert.notEqual(before.fingerprint, after.fingerprint);
});

test("JSONB rule order does not invalidate unchanged evidence during review", () => {
  const records = results([28, 31, 35]);
  const storedRules = { declinePoints: 15, lowMarkPercent: 50 };
  const [original] = assessmentSignals(records, defaultSupportRules);
  const [reordered] = assessmentSignals(records, storedRules);
  assert.notEqual(original.fingerprint, reordered.fingerprint);
  assert.equal(matchesEvidence(reordered, original.fingerprint), true);
  assert.equal(matchesEvidence(original, reordered.fingerprint), true);
  const [adjustedRules] = assessmentSignals(records, { ...storedRules, declinePoints: 16 });
  assert.equal(matchesEvidence(adjustedRules, original.fingerprint), false);
  records[0].marks += 1;
  const [corrected] = assessmentSignals(records, storedRules);
  assert.equal(matchesEvidence(corrected, original.fingerprint), false);
});

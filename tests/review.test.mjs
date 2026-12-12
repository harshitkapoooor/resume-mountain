import test from "node:test";
import assert from "node:assert/strict";
import { update, report, request } from "../agent/lib/review.ts";

test("confirmed edits invalidate rankings and retain original profiles", () => {
  let state = { revision: 0, profiles: [], assessments: [] };
  function run(action, data = {}) {
    state = update(state, request.parse({ action, revision: state.revision, ...data }));
    return report(state);
  }
  const checklist = {
    role: "Backend", unresolved: [], logistics: [], responsibilities: [],
    criteria: [
      { id: "years", kind: "experience", minimumYears: 3, requirement: "3+ years", priority: "mandatory" },
      { id: "db", kind: "skill", requirement: "SQL", priority: "preferred" },
    ],
  };
  run("draft", { checklist });
  run("add", { profiles: [
    { id: "A", evidence: "4 years" }, { id: "B", evidence: "Only 2 years, SQL" },
    { id: "C", evidence: "4 years" },
  ] });
  const a = { candidateId: "A", findings: [
    { criterionId: "years", status: "met", quote: "4 years", reason: "Above minimum" },
    { criterionId: "db", status: "unknown", reason: "No database evidence" },
  ] };
  const b = { candidateId: "B", findings: [
    { criterionId: "years", status: "unmet", quote: "Only 2 years", reason: "Below minimum" },
    { criterionId: "db", status: "met", quote: "SQL", reason: "Lists SQL" },
  ] };
  const c = { ...a, candidateId: "C" };
  const evaluate = (...assessments) => run("evaluate", { assessments });
  assert.throws(() => evaluate(a), /Confirm/);
  run("confirm");
  assert.throws(() => evaluate({ ...a, findings: [] }), /every confirmed/);
  assert.throws(() => evaluate({ ...b, candidateId: "A" }), /quotes/);
  assert.deepEqual(evaluate(a).ranking, []);
  const first = evaluate(b, c).ranking;
  assert.deepEqual(first.map(r => [r.rank, r.score]), [[1,75],[1,75],[3,25]]);
  assert.equal(first[2].mandatoryGaps[0].status, "unmet");
  checklist.criteria[0].priority = "preferred";
  checklist.criteria[1].priority = "mandatory";
  run("draft", { checklist });
  assert.deepEqual(run("confirm").pending, ["A","B","C"]);
  const second = evaluate(a,b,c).ranking;
  assert.equal(second[0].candidateId, "B");
  assert.equal(second[1].mandatoryGaps[0].status, "unknown");
});

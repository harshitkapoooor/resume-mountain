import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  getBatchSummary, getCandidate, getDuplicateApplications,
  getFailedApplications, listCandidates,
} from "../agent/lib/candidates.ts";

test("Python intake to Eve candidate library", t => {
  const dir = mkdtempSync(join(tmpdir(), "resume-test-"));
  const previous = process.env.RESUME_RECORDS;
  const records = join(dir, "records.json");
  process.env.RESUME_RECORDS = records;
  t.after(() => {
    if (previous === undefined) delete process.env.RESUME_RECORDS;
    else process.env.RESUME_RECORDS = previous;
    rmSync(dir, { recursive: true, force: true });
  });
  function intake(...files: string[]) {
    execFileSync("python3", ["pipeline/intake.py", "--out", dir, ...files], { stdio: "inherit" });
  }
  intake();
  assert.deepEqual(listCandidates().map(c => c.id),
    ["C001", "C002", "C003", "C004", "C005", "C006", "C007"]);
  assert.equal(getCandidate("unknown"), null);
  assert.deepEqual(getCandidate("C001")?.skills, ["Go", "Postgres"]);
  assert.equal(getCandidate("C001")?.statedBackendExperienceMonths, null);
  const [fixture] = JSON.parse(readFileSync("agent/data/candidates.json", "utf8"));
  assert.partialDeepStrictEqual(getCandidate("C002"), fixture);
  const salary = getCandidate("C003")!.versions[0];
  assert.equal(salary.expectedLpa, 45);
  assert.equal(salary.salaryBand, "above");
  const broken = getCandidate("C004")!;
  assert.ok(broken.flags.includes("check_pdf"));
  assert.deepEqual(broken.versions[0].evidence.map(e => e.source), ["cover"]);
  assert.doesNotMatch(broken.evidenceExcerpt, /Kafk a/);
  const duplicate = getCandidate("C005")!;
  assert.deepEqual(getCandidate("C005b"), duplicate);
  assert.deepEqual(getDuplicateApplications(), [duplicate]);
  assert.ok(duplicate.flags.includes("conflicting_experience"));
  assert.deepEqual(duplicate.versions.map(v => v.experienceClaimYears), [5, 7]);
  assert.ok(getCandidate("C006")!.flags.includes("missing_cv"));
  assert.equal(getCandidate("C006")!.versions[0].evidence[0].source, "application");
  assert.equal(getCandidate("C007")!.versions[0].preference, "remote only");
  assert.deepEqual(getBatchSummary(), {
    submissions: 8, candidates: 7, duplicates: 1, missingCVs: 1,
    conflictingExperience: 1, checkPDF: 1, salaryMismatches: 1, failures: 0,
  });

  execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
  const pdf = join(dir, "private@example.org.pdf");
  const json = join(dir, "input.json");
  writeFileSync(pdf, "broken PDF");
  writeFileSync(json, JSON.stringify([
    { id: "X", resume: "Java private@example.org", phone: "1111111111",
      cover: "Call +91 98765 43210", preference: "private@example.org" },
    { id: "Y", expectedLpa: "invalid" },
  ]));
  intake(pdf, json);
  assert.deepEqual(getFailedApplications(), [
    { failure: 1, row: 1, reason: "PDF extraction failed" },
    { failure: 2, row: 2, reason: "invalid expectedLpa" },
  ]);
  assert.equal(getBatchSummary().failures, 2);
  const raw = JSON.parse(readFileSync(records, "utf8"));
  raw[0].email = "private@example.org";
  raw[0].versions[0].phone = "1111111111";
  writeFileSync(records, JSON.stringify(raw));
  assert.doesNotMatch(JSON.stringify(listCandidates()), /@|1111111111|98765|43210|0000000000/);
  assert.deepEqual(getCandidate("X")?.skills, ["Java"]);
});

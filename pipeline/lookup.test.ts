import { demoDirectory } from "./test-data.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  getBatchSummary, getCandidate, getDuplicateApplications,
  getFailedApplications, listCandidates,
  getKeywordBaseline, getMissingInformation, getProcessingStatistics,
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
  const [fixture] = JSON.parse(readFileSync("pipeline/fixtures/candidates.json", "utf8"));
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

test("demo replay, review groups, pagination and resume-only baseline", t => {
  const dir = mkdtempSync(join(tmpdir(), "mountain612-"));
  const previous = process.env.RESUME_RECORDS;
  process.env.RESUME_RECORDS = join(dir, "records.json");
  t.after(() => {
    if (previous === undefined) delete process.env.RESUME_RECORDS;
    else process.env.RESUME_RECORDS = previous;
    rmSync(dir, { recursive: true, force: true });
  });
  const demo = demoDirectory(dir);
  const source = join(demo, "applications.json");
  const run = () => execFileSync("python3", ["pipeline/intake.py", "--out", dir, source],
    { stdio: "inherit" });
  run();
  const original = listCandidates();
  run();
  assert.deepEqual(listCandidates(), original);
  assert.partialDeepStrictEqual(getProcessingStatistics(), {
    submissions: 612, reviewGroups: 588, additionalGroupedSubmissions: 24,
    keywordMatches: 41, copiedKeywordStrings: 21, failures: 0,
  });
  assert.equal(getDuplicateApplications().length, 24);
  assert.deepEqual(getCandidate("C008"), getCandidate("C005"));
  assert.deepEqual(getFailedApplications(), []);
  assert.deepEqual(listCandidates({ offset: 580, limit: 20 }), original.slice(580));
  assert.deepEqual(listCandidates({ offset: 588 }), []);
  assert.throws(() => listCandidates({ limit: -1 }), RangeError);
  assert.deepEqual(getDuplicateApplications({ offset: 1, limit: 2 }),
    getDuplicateApplications().slice(1, 3));
  const gaps = getMissingInformation();
  assert.ok(gaps.find(g => g.id === "C006")?.missing.includes("cv"));
  assert.ok(gaps.find(g => g.id === "C004")?.missing.includes("readable_pdf"));
  assert.deepEqual(getMissingInformation({ limit: 3 }), gaps.slice(0, 3));

  const rows: { id: string; resume: string }[] = JSON.parse(readFileSync(source, "utf8"));
  const { keywords } = JSON.parse(readFileSync(join(demo, "job.json"), "utf8"));
  const expected = rows.filter(r => /\bjava\b/i.test(r.resume) && /\bspring\b/i.test(r.resume));
  const hits = getKeywordBaseline();
  assert.deepEqual(hits.results.map(h => h.id).sort(), expected.map(r => r.id).sort());
  assert.deepEqual(hits.results.filter(h => h.copied).map(h => h.id).sort(),
    expected.filter(r => r.resume.includes(keywords)).map(r => r.id).sort());
  assert.deepEqual(getKeywordBaseline({ offset: 40, limit: 10 }),
    { matches: 41, copiedKeywordStrings: 21, results: hits.results.slice(40) });
});

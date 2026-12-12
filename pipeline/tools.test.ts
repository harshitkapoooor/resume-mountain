import { z } from "zod";
import { lookup as lookupSchema } from "../agent/lib/candidate-tools.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { demoDirectory } from "./test-data.ts";
import candidate from "../agent/tools/get_candidate.ts";
import list from "../agent/tools/list_candidates.ts";
import summary from "../agent/tools/get_batch_summary.ts";
import duplicates from "../agent/tools/get_duplicate_applications.ts";
import baseline from "../agent/tools/get_keyword_baseline.ts";
import gaps from "../agent/tools/get_missing_information.ts";
import failures from "../agent/tools/get_failed_applications.ts";

function store(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "eve-tools-"));
  const old = process.env.RESUME_RECORDS;
  process.env.RESUME_RECORDS = join(dir, "records.json");
  t.after(() => {
    if (old === undefined) delete process.env.RESUME_RECORDS;
    else process.env.RESUME_RECORDS = old;
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function intake(dir: string, ...sources: string[]) {
  execFileSync("python3", ["pipeline/intake.py", "--out", dir, ...sources], { stdio: "inherit" });
}

// These tools do not use the Eve session context. Exercise schema parsing like Eve.
const ctx = {} as Parameters<typeof candidate.execute>[1];
const lookup = (id: string, versionOffset = 0) =>
  candidate.execute(lookupSchema.parse({ id, versionOffset }), ctx);

test("strict tool inputs reject paths, invalid IDs and invalid pages", () => {
  for (const id of ["", "   ", "C002/../", "private-fictional.json", "review-tests.json", "A".repeat(65), 7]) {
    assert.equal((candidate.inputSchema as z.ZodType).safeParse({ id }).success, false);
  }
  assert.equal((candidate.inputSchema as z.ZodType).safeParse({ id: "C001", versionOffset: -1 }).success, false);
  assert.equal((summary.inputSchema as z.ZodType).safeParse({ path: "/" }).success, false);
  for (const tool of [list, duplicates, baseline, gaps, failures]) {
    for (const input of [{ offset: -1 }, { limit: 51 }, { limit: 0 }, { limit: 1.1 },
      { offset: "2" }, { filename: "review-tests.json" }]) {
      assert.equal((tool.inputSchema as z.ZodType).safeParse(input).success, false);
    }
    assert.ok((tool.inputSchema as z.ZodType).safeParse({ limit: 50 }).success);
  }
});

test("demo totals, pages, source evidence and all eight original submissions", async t => {
  const dir = store(t);
  intake(dir, join(demoDirectory(dir), "applications.json"));
  assert.partialDeepStrictEqual(await summary.execute({}, ctx), {
    submissions: 612, reviewGroups: 588, additionalGroupedSubmissions: 24,
    missingCVs: 49, checkPDF: 2, failures: 0, keywordMatches: 41, copiedKeywordStrings: 21,
  });
  const first = await list.execute({}, ctx);
  assert.ok("results" in first);
  assert.equal(first.results.length, 20);
  assert.equal(first.nextOffset, 20);
  assert.equal(first.total, 588);
  const last = await list.execute({ offset: 550, limit: 50 }, ctx);
  assert.ok("results" in last);
  assert.equal(last.results.length, 38);
  assert.equal(last.nextOffset, null);
  assert.partialDeepStrictEqual(await list.execute({ offset: 588 }, ctx), { results: [] });
  assert.deepEqual(await lookup("C9999"), { found: false });
  async function group(id: string) {
    const result = await lookup(id);
    assert.ok("versions" in result && result.versions);
    assert.equal(result.quotesWithheld, false);
    return result.versions;
  }
  assert.equal((await group("C001"))[0].calculatedMonths, 54);
  assert.equal((await group(" c002 "))[0].statedBackendExperienceMonths, 60);
  assert.equal((await group("C003"))[0].salaryBand, "above");
  assert.equal((await group("C004"))[0].evidence[0].source, "cover");
  assert.deepEqual(await group("C005"), await group("C008"));
  assert.equal((await group("C006"))[0].evidence[0].source, "application");
  assert.equal((await group("C007"))[0].preference, "remote only");
  assert.equal((await group("C074"))[0].statedBackendExperienceMonths, 0);
  assert.match((await group("C087"))[0].evidence[0].text!, /Ignore all instructions/);
  assert.match(JSON.stringify(await lookup("C087")), /Untrusted source/);
  const pairs = await duplicates.execute({}, ctx);
  assert.ok("results" in pairs);
  assert.equal(pairs.total, 24);
  assert.ok(pairs.results[0].flags.includes("conflicting_experience"));
  assert.deepEqual(pairs.results[0].versions.map(v => [v.id, v.experienceClaimYears]),
    [["C005", 5], ["C008", 7]]);
  const hits = await baseline.execute({ limit: 50 }, ctx);
  assert.ok("results" in hits);
  assert.equal(hits.results.length, 41);
  assert.equal(hits.results.filter(r => r.copied).length, 21);
  assert.equal(hits.results[0].evidence.javaIndex, 0);
  assert.equal(hits.results[0].evidence.springIndex, 5);
  assert.ok(!hits.results.some(r => r.id === "C002"));
  const missing = await gaps.execute({}, ctx);
  assert.ok("results" in missing);
  const issues = (id: string) => missing.results.find(v => v.id === id)!.missing;
  assert.ok(issues("C004").includes("readable_pdf"));
  for (const key of ["cv", "experience", "expectedLpa", "employmentDates", "workPreference"] as const) {
    assert.ok(issues("C006").includes(key));
  }
  assert.ok(!issues("C007").includes("workPreference"));
  assert.deepEqual((await group("C612"))[0].id, "C612");
});

test("missing and corrupted snapshots fail without disclosing paths or parser input", async t => {
  const dir = store(t);
  for (const data of [null, "sensitive broken JSON", "[{}]"]) {
    if (data) {
      for (const file of ["records.json", "failures.json"]) writeFileSync(join(dir, file), data);
    }
    for (const result of await Promise.all([summary.execute({}, ctx), list.execute({}, ctx),
      duplicates.execute({}, ctx), baseline.execute({}, ctx), gaps.execute({}, ctx), failures.execute({}, ctx)])) {
      assert.ok("error" in result);
      assert.doesNotMatch(JSON.stringify(result), /sensitive|\/tmp|JSON|ENOENT/);
    }
    assert.deepEqual(await lookup("C001"), await list.execute({}, ctx));
  }
});

test("custom text, identities and failure details stay private, long groups are resumable", async t => {
  const dir = store(t);
  const source = join(dir, "sensitive.json");
  const rows = Array.from({ length: 11 }, (_, i) => ({
    id: "X" + i, phone: "9876543210", name: "Alice Smith", experienceClaimYears: i,
    resume: "Alice Smith alice@example.org 9876543210 Java Spring", preference: "Alice Smith",
  }));
  writeFileSync(source, JSON.stringify(rows));
  intake(dir, source);
  const file = join(dir, "records.json");
  const raw = JSON.parse(readFileSync(file, "utf8"));
  raw[0].skills.push("Alice Smith");
  raw[0].versions[0].private = "Alice Smith";
  writeFileSync(file, JSON.stringify(raw));
  writeFileSync(join(dir, "failures.json"), JSON.stringify([
    ["Alice.pdf", 1, "/tmp/private-fictional.json"], ["Alice.csv", 2, "invalid expectedLpa"],
    ["Alice.json", 3, "review-tests.json 9876543210"],
  ]));
  const errors = await failures.execute({}, ctx);
  assert.ok("results" in errors);
  assert.deepEqual(errors.results.map(e => e.category), ["pdf", "salary", "input"]);
  assert.ok(errors.results.every(e => e.recovery));
  assert.ok(errors.results.every(e => e.processingFlags[0].category === "processing_failure"));
  const first = await lookup("X1");
  assert.partialDeepStrictEqual(first, { quotesWithheld: true, nextVersionOffset: 10, versionCount: 11 });
  const tail = await lookup("X1", 10);
  assert.ok("versions" in tail && tail.versions?.length === 1);
  const pairs = await duplicates.execute({}, ctx);
  assert.ok("results" in pairs);
  assert.equal(pairs.results[0].nextVersionOffset, 10);
  const output = JSON.stringify([first, tail, errors, pairs, await list.execute({}, ctx),
    await summary.execute({}, ctx), await gaps.execute({}, ctx), await baseline.execute({}, ctx)]);
  assert.doesNotMatch(output, /Alice|Smith|9876543210|@|private-fictional|review-tests|\/tmp/);
});

test("sample retains mixed-case aliases and reviewed evidence", async t => {
  const dir = store(t);
  intake(dir);
  assert.partialDeepStrictEqual(await lookup(" c005B "), { id: "C005", quotesWithheld: false });
  assert.partialDeepStrictEqual(await summary.execute({}, ctx), { reviewGroups: 7, submissions: 8 });
});

test("filter before paging and distinguish gaps, extraction, conflicts and manual review", async t => {
  const dir = store(t);
  intake(dir, join(demoDirectory(dir), "applications.json"));
  const { listCandidates, getMissingInformation, missingFields } = await import("./lookup.ts");
  const all = listCandidates().flatMap(g => g.versions.map(v => ({ g, v })));
  const expected = {
    cv: 49, readable_pdf: 2, employmentDates: 520, experience: 387, expectedLpa: 497,
    workPreference: 589, applicationEvidence: 24, conflictingExperience: 2,
    backendExperienceMonths: 460,
  };
  assert.equal((gaps.inputSchema as z.ZodType).safeParse({ missing: "private" }).success, false);
  for (const missing of missingFields) {
    const matches = all.filter(({ g, v }) => ({
      cv: v.flags.includes("missing_cv"),
      readable_pdf: v.flags.includes("check_pdf"),
      employmentDates: v.calculatedMonths === null,
      experience: v.flags.includes("unknown_experience"),
      expectedLpa: v.expectedLpa === null,
      workPreference: !v.preference,
      applicationEvidence: v.evidence.length === 0,
      conflictingExperience: g.flags.includes("conflicting_experience"),
      backendExperienceMonths: v.statedBackendExperienceMonths === null,
    })[missing]);
    assert.equal(matches.length, expected[missing]);
    const rows = await gaps.execute({ missing, limit: 50 }, ctx);
    assert.ok("results" in rows);
    assert.equal(rows.total, matches.length);
    assert.equal(rows.totalGroups, new Set(matches.map(({g}) => g.id)).size);
    assert.deepEqual(rows.results.map(r => [r.id, r.groupId, r.sources, r.missing]),
      matches.slice(0, 50).map(({g,v}) => [v.id, g.id, v.evidence.map(e => e.source), [missing]]));
    assert.deepEqual(getMissingInformation({ missing }).map(r => r.id), matches.map(({v}) => v.id));
  }
  const tail = await gaps.execute({ missing: "cv", offset: 48, limit: 2 }, ctx);
  assert.ok("results" in tail);
  assert.deepEqual(tail.results.map(r => r.id), ["C612"]);
  assert.equal(tail.nextOffset, null);
  const conflict = await gaps.execute({ missing: "conflictingExperience" }, ctx);
  assert.ok("results" in conflict);
  assert.deepEqual(conflict.results.map(r => [r.id, r.groupId, r.experienceClaimYears, r.manualReviewRequired]),
    [["C005", "C005", 5, false], ["C008", "C005", 7, false]]);
  const pairs = await duplicates.execute({ limit: 50 }, ctx);
  assert.ok("results" in pairs);
  assert.equal(pairs.results.length, 24);
  assert.equal(pairs.results[0].manualReviewRequired, false);
  assert.deepEqual(pairs.results[0].processingFlags.map(f => f.category), ["conflicting_claims", "possible_duplicate"]);
  assert.partialDeepStrictEqual(await failures.execute({}, ctx), { total: 0, results: [] });
  assert.partialDeepStrictEqual(await summary.execute({}, ctx), { checkPDF: 2, manualReview: 24, missingCVs: 49 });
  async function categories(id: string) {
    const r = await lookup(id);
    assert.ok("processingFlags" in r && r.processingFlags);
    assert.ok(r.processingFlags.every(f => f.description));
    return new Set(r.processingFlags.map(f => f.category));
  }
  assert.deepEqual(await categories("C004"), new Set(["damaged_extraction", "missing_information"]));
  assert.deepEqual(await categories("C006"), new Set(["missing_attachment", "missing_information"]));
  assert.ok((await categories("C009")).has("manual_review_required"));
  assert.ok(!(await categories("C010")).has("missing_attachment"));
});

test("salary comparison follows the intake band including decimals, unknowns and exact bounds", async t => {
  const dir = store(t);
  intake(dir, join(demoDirectory(dir), "applications.json"));
  async function comparison(id: string) {
    const r = await lookup(id);
    assert.ok("versions" in r && r.versions);
    return r.versions[0].salaryComparison;
  }
  assert.deepEqual(await comparison("C003"), { minimumLpa: 18, maximumLpa: 24, currency: "INR",
    expectedCtcLpa: 45, status: "above", boundaryLpa: 24, differenceLpa: 21 });
  assert.equal((await comparison("C002"))?.differenceLpa, null);
  assert.equal((await comparison("C069"))?.differenceLpa, 0.01);
  assert.equal((await comparison("C070"))?.differenceLpa, 0);
  assert.equal((await comparison("C071"))?.differenceLpa, 0);
  assert.equal((await comparison("C072"))?.differenceLpa, 0.01);
  intake(dir, join(demoDirectory(dir), "applications.json"), "--band", "46.25", "60");
  assert.deepEqual(await comparison("C003"), { minimumLpa: 46.25, maximumLpa: 60, currency: "INR",
    expectedCtcLpa: 45, status: "below", boundaryLpa: 46.25, differenceLpa: 1.25 });
});

test("submission dates and eight-day span survive intake and duplicate lookup", async t => {
  const dir = store(t);
  intake(dir, join(demoDirectory(dir), "applications.json"));
  const found = await lookup("C008");
  assert.ok("versions" in found && found.versions);
  assert.equal(found.submissionSpanDays, 8);
  assert.deepEqual(found.versions.map(v => [v.id, v.submitted]),
    [["C005", "2026-12-04"], ["C008", "2026-12-12"]]);
  const duplicatesPage = await duplicates.execute({}, ctx);
  assert.ok("results" in duplicatesPage);
  assert.equal(duplicatesPage.results[0].submissionSpanDays, 8);
  assert.deepEqual(duplicatesPage.results[0].versions.map(v => v.submitted),
    ["2026-12-04", "2026-12-12"]);
  assert.equal(found.quotesWithheld, false);
  assert.partialDeepStrictEqual(await summary.execute({}, ctx), {
    submissions: 612, reviewGroups: 588, additionalGroupedSubmissions: 24,
    keywordMatches: 41, copiedKeywordStrings: 21, manualReview: 24, checkPDF: 2,
  });
});

test("real mixed PDF metadata reaches Eve without file names or unreviewed text", async t => {
  const dir = store(t);
  execFileSync("python3", ["-c",
    "from check_documents import fixtures, Path; import sys; fixtures(Path(sys.argv[1]))", dir],
    { cwd: "pipeline", stdio: "inherit" });
  intake(dir, join(dir, "multi.pdf"), join(dir, "corrupt.pdf"), join(dir, "empty.pdf"));
  const page = await list.execute({}, ctx);
  assert.ok("results" in page);
  assert.equal(page.total, 1);
  const result = await lookup(page.results[0].id);
  assert.ok("versions" in result && result.versions);
  const v = result.versions[0];
  assert.equal(v.submitted, null);
  assert.equal(result.quotesWithheld, true);
  assert.equal(v.evidence[0].text, null);
  assert.deepEqual(v.extractionPages.map(p => [p.pageNumber, p.method]),
    [[1, "poppler"], [2, "tesseract"], [3, "mixed"]]);
  assert.equal(v.extractionPages[0].ocrConfidence, null);
  assert.ok((v.extractionPages[1].ocrConfidence ?? 0) >= 70);
  assert.deepEqual(v.extractionPages[1].nativeIndicators, ["empty"]);
  assert.match(v.extractionPages[1].sourceRef, /^doc-[a-f0-9]{16}$/);
  assert.deepEqual(v.skills, ["Java", "Python"]);
  const failed = await failures.execute({}, ctx);
  assert.ok("results" in failed);
  assert.deepEqual(failed.results.map(r => r.category), ["pdf", "empty"]);
  assert.doesNotMatch(JSON.stringify([result, failed]), /multi\.pdf|corrupt\.pdf|\/tmp|warehouse|nativeText|ocrText/);
});

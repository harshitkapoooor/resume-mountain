import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";

function redact(value: string) {
  return value
    .replace(/[^\s<>@]+@[^\s<>@]+/gu, "[email]")
    .replace(/(?:\+?\d[ ().-]*){9,}\d/g, "[phone]");
}

// Only explicitly declared fields cross the agent boundary.
const text = z.string().transform(redact);
const duration = z.number().nonnegative().nullable();
const shared = z.object({
  id: text,
  skills: z.array(text),
  statedBackendExperienceMonths: duration,
  evidenceExcerpt: text,
  flags: z.array(text),
});
const version = shared.extend({
  evidence: z.array(z.object({
    source: z.enum(["resume", "cover", "application"]),
    text,
  })),
  calculatedMonths: duration,
  experienceClaimYears: duration,
  expectedLpa: z.number().nullable(),
  salaryBand: z.enum(["unknown", "below", "within", "above"]),
  preference: text.nullable(),
});
const candidate = shared.extend({ versions: z.array(version).min(1) });
export type Candidate = z.infer<typeof candidate>;

function recordsPath() {
  if (process.env.RESUME_RECORDS) return resolve(process.env.RESUME_RECORDS);
  const dataset = process.env.RESUME_DATASET || "sample";
  if (dataset === "demo") return resolve("pipeline/local/demo/records.json");
  if (dataset === "sample") return resolve("pipeline/local/records.json");
  throw new Error("RESUME_DATASET must be sample or demo");
}

function read<T>(path: string, schema: z.ZodType<T>): T {
  const raw = readFileSync(path, "utf8");
  try {
    return schema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Invalid pipeline output. Re-run intake for this batch.");
  }
}

export type PageOptions = { offset?: number; limit?: number };

function paginate<T>(items: T[], { offset = 0, limit = items.length }: PageOptions = {}) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 0) {
    throw new RangeError("offset and limit must be non-negative integers");
  }
  return items.slice(offset, offset + limit);
}

export function listCandidates(page?: PageOptions): Candidate[] {
  return paginate(read(recordsPath(), z.array(candidate)), page);
}

export function getCandidate(id: string): Candidate | null {
  return listCandidates().find(c => c.id === id || c.versions.some(v => v.id === id)) ?? null;
}

function isDuplicate(c: Candidate) {
  return c.versions.length > 1 || c.flags.includes("possible_duplicate");
}

export function getDuplicateApplications(page?: PageOptions) {
  return paginate(listCandidates().filter(isDuplicate), page);
}

const failures = z.array(z.tuple([z.string(), z.number(), z.string()]));

export function getFailedApplications(page?: PageOptions) {
  const path = resolve(dirname(recordsPath()), "failures.json");
  // Filenames and subprocess errors may contain names, contact details or local paths.
  const results = read(path, failures).map(([file, row, error], index) => ({
    failure: index + 1,
    row,
    reason: file.toLowerCase().endsWith(".pdf") ? "PDF extraction failed"
      : error === "invalid expectedLpa" ? error : "Input processing failed",
  }));
  return paginate(results, page);
}

function summarize(groups: Candidate[]) {
  return {
    submissions: groups.reduce((total, c) => total + c.versions.length, 0),
    candidates: groups.length,
    duplicates: groups.filter(isDuplicate).length,
    missingCVs: groups.filter(c => c.flags.includes("missing_cv")).length,
    conflictingExperience: groups.filter(c => c.flags.includes("conflicting_experience")).length,
    checkPDF: groups.filter(c => c.flags.includes("check_pdf")).length,
    salaryMismatches: groups.filter(c => c.versions.some(v =>
      v.salaryBand === "above" || v.salaryBand === "below")).length,
    failures: getFailedApplications().length,
  };
}

export function getBatchSummary() {
  return summarize(listCandidates());
}

// The single-role demo compares literal resume wording, never cover letters or skills.
const jobPhrase = "Java Spring Boot PostgreSQL Kafka microservices REST APIs order tracking production ownership";

function baseline(groups: Candidate[], page?: PageOptions) {
  const hits = groups.flatMap(group => group.versions.flatMap(version => {
    const resume = version.evidence.find(e => e.source === "resume")?.text ?? "";
    if (!/\bjava\b/i.test(resume) || !/\bspring\b/i.test(resume)) return [];
    return [{ id: version.id, groupId: group.id, copied: resume.includes(jobPhrase) }];
  }));
  return {
    matches: hits.length,
    copiedKeywordStrings: hits.filter(hit => hit.copied).length,
    results: paginate(hits, page),
  };
}

export function getKeywordBaseline(page?: PageOptions) {
  return baseline(listCandidates(), page);
}

export function getMissingInformation(page?: PageOptions) {
  const gaps = listCandidates().flatMap(group => group.versions.flatMap(v => {
    const missing: string[] = [];
    if (v.flags.includes("missing_cv")) missing.push("cv");
    if (v.flags.includes("check_pdf")) missing.push("readable_pdf");
    if (v.statedBackendExperienceMonths === null) missing.push("backendExperienceMonths");
    if (v.flags.includes("unknown_experience")) missing.push("experience");
    if (v.expectedLpa === null) missing.push("expectedLpa");
    return missing.length ? [{ id: v.id, groupId: group.id, missing }] : [];
  }));
  return paginate(gaps, page);
}

export function getProcessingStatistics() {
  const groups = listCandidates();
  const summary = summarize(groups);
  const keywords = baseline(groups, { limit: 0 });
  return {
    ...summary,
    reviewGroups: groups.length,
    additionalGroupedSubmissions: summary.submissions - groups.length,
    keywordMatches: keywords.matches,
    copiedKeywordStrings: keywords.copiedKeywordStrings,
    manualReview: groups.filter(c => c.flags.includes("manual_review")).length,
  };
}

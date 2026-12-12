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
const band = z.enum(["unknown", "below", "within", "above"]);
const indicator = z.enum([
  "empty", "short_text", "invalid_unicode", "abnormal_distribution", "fragmented_words",
  "unreadable", "low_confidence", "document_timeout", "ocr_timeout", "ocr_unavailable",
  "ocr_failed", "invalid_pdf", "invalid_image", "poppler_unavailable",
]);
const extractionPage = z.object({
  sourceRef: z.string().regex(/^doc-[a-f0-9]{16}$/),
  pageNumber: z.number().int().min(1).max(25),
  method: z.enum(["poppler", "tesseract", "mixed"]),
  nativeIndicators: z.array(indicator).max(10),
  qualityIndicators: z.array(indicator).max(10),
  ocrConfidence: z.number().min(0).max(100).nullable(),
  processingFlags: z.array(z.literal("uncertain_extraction")).max(1),
  manualReviewRequired: z.boolean(),
});
const version = shared.extend({
  submitted: z.iso.date().nullable().default(null),
  extractionPages: z.array(extractionPage).max(25).default([]),
  attachmentReferenced: z.boolean().optional(),
  salaryComparison: z.object({
    minimumLpa: z.number().nonnegative(), maximumLpa: z.number().nonnegative(),
    currency: z.literal("INR"), expectedCtcLpa: duration, status: band,
    boundaryLpa: duration, differenceLpa: duration,
  }).optional(),
  evidence: z.array(z.object({
    source: z.enum(["resume", "cover", "application"]),
    text,
  })).max(3),
  calculatedMonths: duration,
  experienceClaimYears: duration,
  expectedLpa: z.number().nullable(),
  salaryBand: band,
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

export function getCandidate(id: string, groups = listCandidates()): Candidate | null {
  const key = id.trim();
  const exact = groups.find(c => c.id === key || c.versions.some(v => v.id === key));
  if (exact) return exact;
  const matches = groups.filter(c => c.versions.some(v => v.id.toLowerCase() === key.toLowerCase()));
  return matches.length === 1 ? matches[0] : null;
}

function isDuplicate(c: Candidate) {
  return c.versions.length > 1 || c.flags.includes("possible_duplicate");
}

export function getDuplicateApplications(page?: PageOptions) {
  return paginate(listCandidates().filter(isDuplicate), page);
}

const failures = z.array(z.tuple([z.string(), z.number(), z.string()]));

const documentErrors = new Set(["password_protected", "invalid_image", "ocr_timeout",
  "ocr_unavailable", "ocr_failed", "poppler_unavailable", "document_timeout",
  "oversized_document", "empty_document", "unsupported file format"]);

export function getFailedApplications(page?: PageOptions) {
  const path = resolve(dirname(recordsPath()), "failures.json");
  // Filenames and subprocess errors may contain names, contact details or local paths.
  const results = read(path, failures).map(([file, row, error], index) => ({
    failure: index + 1,
    row,
    reason: documentErrors.has(error) ? error : file.toLowerCase().endsWith(".pdf") ? "PDF extraction failed"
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
    const javaIndex = resume.search(/\bjava\b/i);
    const springIndex = resume.search(/\bspring\b/i);
    if (javaIndex < 0 || springIndex < 0) return [];
    const phraseIndex = resume.indexOf(jobPhrase);
    return [{ id: version.id, groupId: group.id, copied: phraseIndex >= 0,
      evidence: { source: "resume", javaIndex, springIndex, phraseIndex } }];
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

export function workPreference(value: string | null) {
  return value && /^(remote only|remote|hybrid|on[ -]?site|in[ -]?office)$/i.test(value) ? value : null;
}

export const missingFields = [
  "cv", "readable_pdf", "employmentDates", "experience", "expectedLpa",
  "workPreference", "applicationEvidence", "conflictingExperience", "backendExperienceMonths",
] as const;
type MissingField = typeof missingFields[number];

export function getMissingInformation(page: PageOptions & { missing?: MissingField } = {}) {
  const gaps = listCandidates().flatMap(group => group.versions.flatMap(v => {
    const missing: MissingField[] = [];
    if (v.flags.includes("missing_cv")) missing.push("cv");
    if (v.flags.includes("check_pdf")) missing.push("readable_pdf");
    if (v.statedBackendExperienceMonths === null) missing.push("backendExperienceMonths");
    if (v.flags.includes("unknown_experience")) missing.push("experience");
    if (v.calculatedMonths === null) missing.push("employmentDates");
    if (!workPreference(v.preference)) {
      missing.push("workPreference");
    }
    if (v.expectedLpa === null) missing.push("expectedLpa");
    if (!v.evidence.some(e => e.text.trim())) missing.push("applicationEvidence");
    if (group.flags.includes("conflicting_experience")) missing.push("conflictingExperience");
    if (!missing.length || (page.missing && !missing.includes(page.missing))) return [];
    return [{
      id: v.id, groupId: group.id, missing,
      sources: v.evidence.map(e => e.source),
      attachmentReferenced: v.attachmentReferenced ?? null,
      experienceClaimYears: v.experienceClaimYears,
      statedBackendExperienceMonths: v.statedBackendExperienceMonths,
      manualReviewRequired: v.flags.includes("manual_review"),
    }];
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

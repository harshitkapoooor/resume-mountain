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
  return resolve(process.env.RESUME_RECORDS || "pipeline/local/records.json");
}

function read<T>(path: string, schema: z.ZodType<T>): T {
  const raw = readFileSync(path, "utf8");
  try {
    return schema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Invalid pipeline output. Re-run intake for this batch.");
  }
}

export function listCandidates(): Candidate[] {
  return read(recordsPath(), z.array(candidate));
}

export function getCandidate(id: string): Candidate | null {
  return listCandidates().find(c => c.id === id || c.versions.some(v => v.id === id)) ?? null;
}

function isDuplicate(c: Candidate) {
  return c.versions.length > 1 || c.flags.includes("possible_duplicate");
}

export function getDuplicateApplications() {
  return listCandidates().filter(isDuplicate);
}

const failures = z.array(z.tuple([z.string(), z.number(), z.string()]));

export function getFailedApplications() {
  const path = resolve(dirname(recordsPath()), "failures.json");
  // Filenames and subprocess errors may contain names, contact details or local paths.
  return read(path, failures).map(([file, row, error], index) => ({
    failure: index + 1,
    row,
    reason: file.toLowerCase().endsWith(".pdf") ? "PDF extraction failed"
      : error === "invalid expectedLpa" ? error : "Input processing failed",
  }));
}

export function getBatchSummary() {
  const groups = listCandidates();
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

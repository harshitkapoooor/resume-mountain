import { createHash } from "node:crypto";
import { z } from "zod";
import { workPreference, type Candidate } from "./candidates.ts";

export const paging = z.strictObject({
  offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export const lookup = z.strictObject({
  id: z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/),
  versionOffset: z.number().int().nonnegative().optional(),
});

export function page<T>(rows: T[], { offset = 0, limit = 20 }: z.infer<typeof paging>) {
  const results = rows.slice(offset, offset + limit);
  const end = offset + results.length;
  return { total: rows.length, offset, limit, nextOffset: end < rows.length ? end : null, results };
}

export function safely<T>(run: () => T) {
  try {
    return run();
  } catch {
    return { error: "Candidate data unavailable. Check the selected dataset and rerun intake." };
  }
}

// Fail closed if an input uses a personal identifier instead of an opaque submission ID.
export function publicId(id: string) {
  if (!/^(?:[A-Za-z]{1,4}[-_]?\d{1,8}[a-zA-Z]?|A-[a-f0-9]{16})$/.test(id)) {
    throw new Error("Invalid submission ID");
  }
  return id;
}

const skills = new Set(["Spring Boot", "Java", "Kotlin", "Go", "Postgres", "PostgreSQL",
  "Kafka", "Python", "SQL", "Redis", "Node.js", "Docker"]);
const flagInfo = {
  missing_attachment: ["missing_attachment", "No CV text or attachment reference supplied."],
  missing_cv: ["missing_information", "No CV text was supplied. An attachment may still be referenced."],
  check_pdf: ["damaged_extraction", "Resume extraction is suspect. Verify the original document."],
  unknown_experience: ["missing_information", "Duration of experience is unknown."],
  manual_review: ["manual_review_required", "Evidence is missing or uncertain. Manual review is recorded."],
  uncertain_extraction: ["damaged_extraction", "Verify flagged pages against the original document."],
  possible_duplicate: ["possible_duplicate", "Linked submissions may belong to one person."],
  conflicting_experience: ["conflicting_claims", "Reported durations disagree. Clarification is suggested."],
} as const;

export const processingFailure = {
  code: "processing_failure", category: "processing_failure",
  description: "Intake failed for this input. See recovery guidance.",
};

function metadata(c: Pick<Candidate, "id" | "skills" | "flags">, missingAttachment: boolean) {
  const flags = [...new Set(c.flags.filter((f): f is keyof typeof flagInfo => Object.hasOwn(flagInfo, f)))];
  const codes = missingAttachment ? [...flags, "missing_attachment" as const] : flags;
  return {
    id: publicId(c.id),
    skills: [...new Set(c.skills.filter(s => skills.has(s)))],
    flags,
    manualReviewRequired: flags.includes("manual_review"),
    processingFlags: codes.map(code => ({
      code, category: flagInfo[code][0], description: flagInfo[code][1],
    })),
  };
}

export function summary(c: Candidate) {
  const dates = c.versions.flatMap(v => v.submitted ? [Date.parse(v.submitted)] : []);
  const submissionSpanDays = dates.length < 2 ? null
    : (Math.max(...dates) - Math.min(...dates)) / 86_400_000;
  return { ...metadata(c, c.versions.some(noAttachment)), versionCount: c.versions.length, submissionSpanDays };
}

function noAttachment(v: Version) {
  return v.flags.includes("missing_cv") && v.attachmentReferenced === false;
}

// Only reviewed fictional text can be quoted. Contact regexes alone cannot remove names.
// Fingerprint the actual parsed evidence, independent of file paths and supplied metadata.
const reviewed = new Set([
  "55fe531da23788e8c1bad59f6a5a50ab7685ca00904025655846f71fed1b1fca", // sample
  "3937a3e9112152e47de6a6cf0399d6c05b33cb816d27010ae464297c50155163", // demo
]);

export function canQuote(groups: Candidate[]) {
  const rows = groups.flatMap(c => c.versions.map(v => [v.id, v.evidence]));
  return reviewed.has(createHash("sha256").update(JSON.stringify(rows)).digest("hex"));
}

type Version = Candidate["versions"][number];

export function claim(v: Version) {
  return { id: publicId(v.id), submitted: v.submitted, experienceClaimYears: v.experienceClaimYears,
    statedBackendExperienceMonths: v.statedBackendExperienceMonths,
    calculatedMonths: v.calculatedMonths };
}

export function details(v: Version, quote: boolean) {
  return {
    ...metadata(v, noAttachment(v)),
    extractionPages: v.extractionPages,
    salaryComparison: v.salaryComparison ?? null,
    ...claim(v),
    expectedLpa: v.expectedLpa, salaryBand: v.salaryBand,
    preference: workPreference(v.preference),
    evidence: v.evidence.map(e => ({
      source: e.source,
      text: quote ? e.text : null,
    })),
  };
}

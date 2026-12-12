import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { parse } from "./engine.mjs";

// Only names published in the brief are displayed. No private test controls.
const names = [
  "Ananya Rao",
  "Priya Menon",
  "Vikram Joshi",
  "Deepika Nair",
  "Suresh Kumar",
  "Farhan Ali",
  "Meghna Das",
  "Suresh Kumar",
];
export async function batch() {
  const dir = await mkdtemp(join(tmpdir(), "mountain-"));
  let data;
  try {
    const path = join(dir, "batch.json");
    await promisify(execFile)("python3", ["-m", "pipeline.dashboard", path]);
    data = JSON.parse(await readFile(path, "utf8"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const job = {
    id: "mountain612",
    title: "Backend Engineer • Pune (612)",
    description:
      data.role.goal + " Pune hybrid. ₹18–24 LPA. " + data.role.keywords,
    mandatory: ["Java", "Spring Boot", "3+ years"],
    preferred: ["PostgreSQL", "Kafka", "REST APIs"],
  };
  const records = [];
  for (const v of data.applications) {
    const name =
      (names[Number(v.id.slice(1)) - 1] || "Applicant") + " · " + v.id;
    const text = [
      name,
      v.evidence,
      v.employment,
      v.claimed != null
        ? "Stated backend experience: " + v.claimed + " months"
        : "",
      v.years != null ? "Experience claim: " + v.years + " years" : "",
    ]
      .filter(Boolean)
      .join("\n");
    const flags = v.flags
      .filter((f) => f !== "unknown_experience")
      .map((f) => f.replaceAll("_", " "));
    if (v.copied) flags.unshift("Job keywords copied • verify contribution");
    if (v.salary === "above" || v.salary === "below")
      flags.push(
        "Expected CTC " + v.salary + " ₹18–24 LPA • discuss separately",
      );
    if (v.preference === "remote only" && !/remote only/i.test(text))
      flags.push("Check work arrangement");
    const profile = await parse(text, false);
    const claimed = v.claimed ?? (v.years == null ? null : v.years * 12);
    const months = v.calculated ?? claimed;
    if (months != null) {
      profile.years = Number((months / 12).toFixed(2));
      profile.durationQuote = v.employment || text.split("\n").at(-1);
      profile.durationReason =
        v.calculated != null
          ? months + " distinct employment months"
          : months + " claimed months";
      if (claimed != null && claimed !== months)
        flags.push(
          "Conflicting experience • " +
            claimed +
            " claimed vs " +
            months +
            " dated months",
        );
    }
    const file = Buffer.from(v.original, "base64");
    records.push([
      {
        ...profile,
        name,
        profile,
        flags,
        job: job.id,
        id: v.id,
        contact: "batch-" + v.group,
        text,
        digest: createHash("sha256").update(file).digest("hex"),
        ext: v.ext,
        status: "Pending",
        notes: "",
        updated: Date.parse(v.submitted),
      },
      file,
    ]);
  }
  return { job, records };
}

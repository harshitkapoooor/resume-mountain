import express from "express";
import multer from "multer";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { extname, resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { draft, parse, evaluate, live } from "./engine.mjs";
const root = resolve(process.env.RM_DATA || "private");
mkdirSync(root, { recursive: true, mode: 0o700 });
if (existsSync(root + "/ocr/usr/bin/tesseract")) {
  process.env.PATH = root + "/ocr/usr/bin:" + process.env.PATH;
  process.env.LD_LIBRARY_PATH = root + "/ocr/usr/lib/x86_64-linux-gnu";
  process.env.TESSDATA_PREFIX =
    root + "/ocr/usr/share/tesseract-ocr/5/tessdata";
}
const db = new DatabaseSync(root + "/workspace.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,kind TEXT,data TEXT,original BLOB)",
);
const all = (kind) =>
  db
    .prepare("SELECT data FROM records WHERE kind=? ORDER BY rowid DESC")
    .all(kind)
    .map((r) => JSON.parse(r.data));
function get(id, kind) {
  const row = db
    .prepare("SELECT data FROM records WHERE id=? AND kind=?")
    .get(id, kind);
  if (!row) throw Error("Record unavailable");
  return JSON.parse(row.data);
}
function save(kind, obj, file = null) {
  db.prepare(
    "INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
  ).run(obj.id, kind, JSON.stringify(obj), file);
  return obj;
}
function state() {
  const jobs = all("job"),
    people = all("candidate");
  const candidates = jobs.flatMap((j) => {
    const group = people.filter((p) => p.job === j.id);
    let rank = 0,
      prior;
    return group
      .map((p) => {
        const match = evaluate(j, p);
        const duplicate =
          p.contact &&
          group.find((q) => p.id !== q.id && q.contact === p.contact);
        if (duplicate)
          match.flags.push(
            duplicate.years !== p.years
              ? "Duplicate contact • conflicting durations"
              : "Duplicate contact • compare versions",
          );
        const { profile, digest, ...display } = p;
        return { ...display, ...match };
      })
      .sort((a, b) => b.score - a.score)
      .map((p, i) => {
        if (prior !== p.score) rank = i + 1;
        prior = p.score;
        return { ...p, rank };
      });
  });
  return { live, jobs, candidates, size: all("settings")[0]?.size || 10 };
}
const clean = z.string().trim().min(1).max(120);
const schema = z.object({
  id: z.string().optional(),
  title: clean,
  description: z.string().trim().min(1).max(20000),
  mandatory: z.array(clean),
  preferred: z.array(clean),
  answers: z.string().optional(),
});
function job(data) {
  const j = schema.parse(data),
    keys = [...j.mandatory, ...j.preferred].map((s) => s.toLowerCase());
  if (
    !keys.length ||
    new Set(keys).size !== keys.length ||
    keys.length > 60 ||
    keys.some(
      (s) =>
        !/[a-z0-9]/i.test(s) ||
        /\b(age|sex|gender|birth|hometown|address|zipcode|school|name|surname|ethnic|religious|parent|married|single|asian|black|white|indian|citizenship|race|religion|marital|male|female|caste|nationality|photo|disability|gaps?|women|men|college|pregnancy|ethnicity|muslim|hindu|christian)\b/i.test(
          s,
        ),
    )
  )
    throw Error("Use unique job-related skills or experience criteria only.");
  if (j.id) {
    const old = get(j.id, "job");
    db.exec("BEGIN");
    try {
      for (const c of state().candidates.filter((c) => c.job === j.id)) {
        const p = get(c.id, "candidate");
        save("candidate", {
          ...p,
          previous: {
            score: c.score,
            rank: c.rank,
            changes: c.findings
              .filter((f) => !j[f.priority].includes(f.key))
              .map(
                (f) =>
                  "Removed " +
                  f.priority +
                  " " +
                  f.key +
                  " (" +
                  f.earned +
                  "/" +
                  f.weight +
                  ")",
              )
              .concat(
                evaluate(j, p)
                  .findings.filter((f) => !old[f.priority].includes(f.key))
                  .map(
                    (f) =>
                      "Added " +
                      f.priority +
                      " " +
                      f.key +
                      " (" +
                      f.earned +
                      "/" +
                      f.weight +
                      ")",
                  ),
              ),
            criteria: [
              ...old.mandatory,
              ...old.preferred.map((k) => k + " (preferred)"),
            ],
          },
        });
      }
      save("job", j);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return j;
  }
  return save("job", { ...j, id: randomUUID() });
}
async function add(jobId, file, ext, sample = false, status = "Pending") {
  get(jobId, "job");
  const digest = createHash("sha256").update(file).digest("hex");
  const cached = all("candidate").find((c) => c.digest === digest);
  if (
    cached?.job === jobId ||
    all("candidate").some((c) => c.digest === digest && c.job === jobId)
  )
    throw Error("Duplicate resume for this job");
  let text = cached?.text,
    flags = cached?.flags || [];
  if (!cached) {
    if (ext === ".txt") text = file.toString();
    else if (ext === ".docx")
      text = (await (await import("mammoth")).extractRawText({ buffer: file }))
        .value;
    else if (ext === ".pdf") {
      const path = root + "/" + randomUUID() + ext;
      writeFileSync(path, file);
      try {
        const { stdout } = await promisify(execFile)(
          "python3",
          [
            "-c",
            "import sys,json,pathlib; from pipeline.documents import document; print(json.dumps(document(pathlib.Path(sys.argv[1]))))",
            path,
          ],
          { timeout: 65000, maxBuffer: 8000000 },
        );
        const result = JSON.parse(stdout);
        text = result.resume;
        if (result._pages.some((p) => p.metadata.manualReviewRequired))
          flags.push("Inspect original • uncertain extraction");
      } finally {
        unlinkSync(path);
      }
    } else throw Error("Use PDF, DOCX or TXT");
  }
  if (!text.trim() || text.length > 100000)
    throw Error("Unreadable or over 100,000 characters. Try a text copy.");
  const profile = cached?.profile || (await parse(text, !sample && live));
  if (all("candidate").some((c) => c.digest === digest && c.job === jobId))
    throw Error("Duplicate resume for this job");
  return save(
    "candidate",
    {
      ...profile,
      profile,
      job: jobId,
      id: randomUUID(),
      text,
      digest,
      ext,
      status,
      flags,
      notes: "",
      updated: Date.now(),
    },
    file,
  );
}
if (process.argv.includes("--mountain")) {
  const { batch } = await import("./batch.mjs");
  const { job: opening, records } = await batch();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = new Set(
      db
        .prepare("SELECT id FROM records")
        .all()
        .map((r) => r.id),
    );
    if (!existing.has(opening.id)) save("job", opening);
    for (const [record, file] of records)
      if (!existing.has(record.id)) save("candidate", record, file);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  console.log(
    "612 submissions •",
    new Set(records.map(([r]) => r.contact)).size,
    "candidate groups • Backend Engineer, Pune",
  );
} else if (process.argv.includes("--seed")) {
  const names =
    "Priya Menon,Ananya Rao,Vikram Joshi,Suresh Kumar,Suresh Kumar,Farhan Ali,Meghna Das,Dev Patel,Nisha Shah,Arjun Roy,Lea Park,Asha Jain,Ravi Rao,Sam Lee,Noor Khan,Eli Adams,Eva Chen,Jay Shah,Amir Ali,Kim Diaz,Ira Banerjee,Neel Kumar,Jo Wells,Riya Singh".split(
      ",",
    );
  const roles = [
    ["Backend Engineer", "Java,Spring,3+ years", "Postgres,Kafka"],
    ["Frontend Developer", "React,TypeScript,2+ years", "CSS,Figma"],
    ["Data Analyst", "SQL,Python,2+ years", "Excel,Tableau"],
  ];
  for (const [r, [title, m, p]] of roles.entries()) {
    const j =
      all("job").find((x) => x.title === title) ||
      job({
        title,
        mandatory: m.split(","),
        preferred: p.split(","),
        description:
          "Own our " +
          ["order tracking service", "customer portal", "delivery reporting"][
            r
          ] +
          ". Pune hybrid. Required: " +
          m +
          ". Preferred: " +
          p,
      });
    for (let i = 0; i < 8; i++) {
      const name = names[8 * r + i];
      const stack = [
        [
          "Kotlin and Spring Boot with Postgres",
          "Go with Postgres",
          "Java Spring Kafka Postgres",
          "Java and Spring",
          "Java and Spring with Kafka",
          "Python",
          "Java and Spring with Postgres",
          "Java Spring Postgres Kafka",
        ],
        [
          "React TypeScript CSS Figma",
          "Vue JavaScript",
          "CSS",
          "Angular TypeScript",
          "React CSS",
          "JavaScript",
          "React TypeScript",
          "React TypeScript Figma",
        ],
        [
          "SQL Python Excel Tableau",
          "Postgres Python",
          "Excel",
          "SQL Tableau",
          "Python Pandas",
          "Power BI",
          "SQL Python Excel",
          "SQL Python",
        ],
      ][r][i];
      const resume = [
        name,
        name.replace(" ", ".") + "@example.test",
        i === 5
          ? ""
          : [5, 4, 1, 5, 7, 0, 3, 6][i] +
            " years experience • " +
            title +
            " at Cedar Labs",
        i === 2
          ? "Skills: " + stack
          : "Built " +
            [
              "payment reconciliation",
              "shipment tracking",
              "reporting",
              "inventory alerts",
              "delivery metrics",
              "billing tools",
              "dispatch workflows",
              "order search",
            ][i] +
            " using " +
            stack +
            ".",
        i === 6
          ? "Remote only"
          : i === 2
            ? "Expected CTC 45 LPA"
            : i === 1
              ? "Career break 2022–24"
              : "",
        i === 5 ? "" : "B.Tech • Computing",
      ].join("\n");
      const file = Buffer.from(resume);
      if (
        !all("candidate").some(
          (c) =>
            c.job === j.id &&
            c.digest === createHash("sha256").update(file).digest("hex"),
        )
      )
        await add(
          j.id,
          file,
          ".txt",
          true,
          [
            "Shortlisted",
            "Pending",
            "Reviewed",
            "Pending",
            "Pending",
            "Pending",
            "Reviewed",
            "Shortlisted",
          ][i],
        );
      if (!r && !i) writeFileSync(root + "/duplicate.txt", file);
    }
  }
  console.log("Workspace contains", all("candidate").length, "applications");
} else {
  const app = express();
  const drafts = new Map();
  app.use(
    "/api",
    (req, res, next) => {
      if (
        !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host) ||
        (req.headers.origin &&
          new URL(req.headers.origin).host !== req.headers.host)
      )
        return res.sendStatus(403);
      res.set("Cache-Control", "no-store");
      next();
    },
    express.json(),
  );
  app.get("/api/state", (req, res) => res.json(state()));
  app.post("/api/draft", async (req, res) => {
    const { description, answers } = z
      .object({
        description: z.string().min(1).max(20000),
        answers: z.string().max(10000).optional(),
      })
      .parse(req.body);
    const key = JSON.stringify([description, answers]);
    if (!drafts.has(key)) {
      if (drafts.size >= 50) drafts.delete(drafts.keys().next().value);
      drafts.set(key, await draft(description, answers));
    }
    res.json(drafts.get(key));
  });
  app.post("/api/job", (req, res) => res.json(job(req.body)));
  app.post(
    "/api/upload",
    multer({ limits: { fileSize: 10000000, files: 1 } }).single("file"),
    async (req, res) => {
      if (!req.file) throw Error("Choose a document");
      const c = await add(
        req.body.job,
        req.file.buffer,
        extname(req.file.originalname).toLowerCase(),
      );
      res.json({
        message:
          c.contact &&
          all("candidate").some(
            (p) => p.job === c.job && p.contact === c.contact && c.id !== p.id,
          )
            ? "Duplicate contact • retained"
            : "Processed",
      });
    },
  );
  app.get("/api/file/:id", (req, res) => {
    const c = get(req.params.id, "candidate");
    res
      .type(c.ext)
      .set(
        "Content-Disposition",
        (c.ext === ".pdf" ? "inline" : "attachment") +
          '; filename="resume' +
          c.ext +
          '"',
      )
      .send(
        Buffer.from(
          db.prepare("SELECT original FROM records WHERE id=?").get(c.id)
            .original,
        ),
      );
  });
  app.post("/api/review", (req, res) => {
    const { ids, ...patch } = z
      .object({
        ids: z.array(z.string()),
        status: z.enum(["Pending", "Reviewed", "Shortlisted"]).optional(),
        notes: z.string().max(10000).optional(),
      })
      .parse(req.body);
    ids
      .map((id) => get(id, "candidate"))
      .forEach((c) =>
        save("candidate", { ...c, ...patch, updated: Date.now() }),
      );
    res.json({});
  });
  app.post("/api/settings", (req, res) =>
    res.json(
      save("settings", {
        id: "settings",
        size: z
          .union([z.literal(10), z.literal(25), z.literal(50)])
          .parse(req.body.size),
      }),
    ),
  );
  app.use("/api", (err, req, res, next) => {
    const msg = err.message || "";
    res.status(400).json({
      message:
        /^(Use |Duplicate |Choose |Unreadable |No readable|File too large)/.test(
          msg,
        )
          ? msg
          : err instanceof z.ZodError
            ? "Complete all required fields."
            : live
              ? "Check document or AI service limits and retry."
              : "Cannot read document. Try exporting as text.",
    });
  });
  app.use(express.static("dist"));
  app.listen(Number(process.env.PORT || 4173), "127.0.0.1", () =>
    console.log("Resume Mountain ready"),
  );
}

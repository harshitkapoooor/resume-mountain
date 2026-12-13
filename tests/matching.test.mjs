import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, parse, draft, live } from "../server/engine.mjs";
const jd =
  "Full Stack and Machine Learning internship. OOP, DSA, REST API development, React, Node.js, Express, Scikit-learn, ML. 0–1 years of experience. Internships accepted.";
const cv =
  "Fictional Candidate\nSkills: React, ML, Python\nExperience\nSoftware Intern Jan 2024 – Feb 2024\nDeveloped ReactJS dashboards using Node and Express.js.\nImplemented RESTful\nAPIs for billing.\nProjects\nTrained Machine Learning models using sklearn.\nApplied Object-Oriented Programming and Data Structures & Algorithms.";

async function check(text, mandatory, description = "", preferred = []) {
  return evaluate(
    { description, mandatory, preferred },
    { ...(await parse(text, false)), text },
  );
}
test("full stack internship has verbatim evidence for nine independent requirements", async () => {
  const keys = [
    "OOP",
    "DSA",
    "REST API development",
    "React",
    "Node.js",
    "Express",
    "Scikit-learn",
    "ML",
    "0–1 years",
  ];
  const result = await check(cv, keys, jd);
  assert.equal(result.findings.length, 9);
  for (const f of result.findings) {
    assert.equal(f.status, "Met", f.key);
    assert.ok(cv.includes(f.quote));
  }
  assert.equal(
    result.findings[2].quote,
    "Implemented RESTful\nAPIs for billing.",
  );
  assert.equal(result.findings[3].source, "work");
  assert.equal(result.findings[7].source, "project");
  assert.match(result.findings[8].reason, /0\.17 years/);
  if (!live) {
    const d = await draft(jd);
    assert.equal(d.mandatory.length, 9);
    assert.ok(d.mandatory.includes("0–1 years"));
    assert.equal((await check(cv, d.mandatory, jd)).score, 100);
  }
});
test("equivalents are symmetric, deduplicated and boundary safe", async () => {
  for (const family of [
    ["OOP", "OOPS", "Object-Oriented Programming"],
    ["DSA", "Data Structures and Algorithms", "Data Structures & Algorithms"],
    ["REST API", "REST APIs", "RESTful APIs", "REST API development"],
    ["React", "React.js", "ReactJS"],
    ["Node", "Node.js", "NodeJS"],
    ["Express", "Express.js"],
    ["Scikit-learn", "sklearn"],
    ["Machine Learning", "ML"],
  ]) {
    for (const [i, name] of family.entries()) {
      const r = await check(
        "Alex\nUsed " + name,
        [family[(i + 1) % family.length]],
        "",
        family,
      );
      assert.equal(r.findings.length, 1);
      assert.equal(r.score, 100, name);
      assert.equal(
        (await check("Alex\nNo experience with " + name, [family[0]])).score,
        0,
      );
    }
  }
  const r = await check(
    "Alex\nBuilt NodeRED Expressive HTML React Native JavaScript loops",
    ["Node", "Express", "ML", "React", "Java", "OOP"],
  );
  assert.ok(r.findings.every((f) => f.status === "Unknown"));
  assert.deepEqual(
    (
      await check(
        "Alex\nNo experience with React.js but built NodeJS services",
        ["React", "Node", "JavaScript"],
      )
    ).findings.map((f) => f.status),
    ["Unmet", "Met", "Unknown"],
  );
});
test("inclusive bounds, eligibility, explicit internship exclusions and unknown tenure", async () => {
  for (const [claim, target, status] of [
    ["Fresher", "Freshers eligible", "Met"],
    ["Fresher", "0-2 years", "Met"],
    ["1 year", "0–1 years", "Met"],
    ["2 years", "0–1 years", "Above target"],
    ["3 years", "3+ years", "Met"],
    ["2 years", "Minimum experience: 3 years", "Below target"],
    ["3 years", "Maximum experience: 2 years", "Above target"],
    ["2 years", "Up to 2 years", "Met"],
    ["Software Intern", "Internship experience", "Met"],
    ["Worked on APIs", "0-1 years", "Unknown"],
  ]) {
    assert.equal(
      (await check("Alex\n" + claim, [target])).findings[0].status,
      status,
      claim,
    );
  }
  assert.equal(
    (await check(cv, ["0–1 years"], "Internships are not accepted")).score,
    0,
  );
  assert.equal(
    (
      await check(
        "Alex\n2 months internship",
        ["0-1 years"],
        "Internships accepted",
      )
    ).score,
    100,
  );
});
test("strongest evidence wins regardless of order and keeps line wraps", async () => {
  const blocks = [
    "Skills: React",
    "Proficient in ReactJS",
    "Projects\nBuilt React pages",
    "Work Experience\nImplemented\nReact.js forms",
  ];
  for (const order of [blocks, [...blocks].reverse()]) {
    const f = (await check("Alex\n" + order.join("\n"), ["React"])).findings[0];
    assert.equal(f.quote, "Implemented\nReact.js forms");
    assert.equal(f.source, "work");
  }
  const wrapped = "Alex\nUsed Scikit-\nlearn for Machine\nLearning";
  assert.equal((await check(wrapped, ["sklearn", "ML"])).score, 100);
});
test("separate unverified inference, transferable evidence, lists and unknowns", async () => {
  const result = await check(
    "Alex\nSkills: Express\nBuilt Vue forms\nTrained a classifier",
    ["ML", "React", "Express", "OOP"],
  );
  assert.deepEqual(
    result.findings.map((f) => f.evidenceType),
    ["inferred", "transferable", "partial", "unknown"],
  );
  assert.deepEqual(
    result.findings.map((f) => f.earned),
    [0, 1.5, 1.5, 0],
  );
});
test("conflicting evidence retains both statements for verification", async () => {
  const r = await check(
    "Alex\nNo experience with ReactJS\nBuilt React.js dashboards",
    ["React"],
  );
  assert.equal(r.score, 0);
  assert.equal(r.findings[0].status, "Verify");
  assert.equal(r.findings[0].counterQuote, "No experience with ReactJS");
  assert.equal(r.findings[0].quote, "Built React.js dashboards");
});
test(
  "draft retains bounds and overrides without adding duplicate aliases",
  { skip: live },
  async () => {
    const d = await draft(
      "ML and Machine Learning. Freshers eligible. 0-2 years. Internships accepted.",
      "ML optional\nMaximum experience: 1 year",
    );
    assert.deepEqual(d.mandatory, ["Up to 1 year"]);
    assert.deepEqual(d.preferred, ["Machine Learning"]);
  },
);

test("two-sided ranges and internship eligibility respect the job policy", async () => {
  for (const [years, status] of [
    [1, "Below target"],
    [2, "Met"],
    [5, "Met"],
    [6, "Above target"],
  ]) {
    for (const requirement of [
      "2 to 5 years",
      "Minimum 2 years, maximum 5 years",
    ]) {
      const r = await check("Alex\n" + years + " years experience", [
        requirement,
      ]);
      assert.equal(r.findings[0].status, status);
    }
  }
  const text = "Alex\nSoftware Intern Jan 2024 – Feb 2024";
  for (const description of [
    "Internship opening",
    "Internships excluded",
    "Full-time experience only",
    "",
  ]) {
    assert.equal(
      (await check(text, ["0–1 years"], description)).findings[0].status,
      "Unknown",
    );
  }
  for (const description of [
    "Internships count",
    "Internship experience is accepted",
    "Including internships",
  ]) {
    assert.equal(
      (await check(text, ["0–1 years"], description)).findings[0].status,
      "Met",
    );
  }
});

test("identity, gaps, salary and location cannot supply technical matches or change credit", async () => {
  const technical =
    "\nWork Experience\nBuilt React dashboards\nEngineer Jan 2020 - Dec 2021";
  const keys = ["React", "Java", "Go", "3+ years"];
  const a = await check("Sam Lee" + technical, keys, "Hybrid");
  const b = await check(
    "Java Smith\nGender: female\nAge: 29\nLocation: Java\nExpected salary: Go market rate\nRemote only\nCareer gap 4 years\nGo University" +
      technical,
    keys,
    "Hybrid",
  );
  assert.deepEqual(b.findings, a.findings);
  assert.equal(b.score, a.score);
  assert.ok(b.flags.includes("Check work arrangement"));
  assert.ok(b.flags.includes("Verify compensation separately"));
  const c = await check(
    "Sam Lee" + technical,
    [...keys, "Expected salary", "Work location", "Hybrid"],
    "Hybrid",
  );
  assert.deepEqual(c.findings, a.findings);
});
test("fragmented skill names preserve source text and negation", async () => {
  const quote = "Implemented Object-\nOriented Programming using Node.\njs";
  const r = await check(
    "Alex\n" + quote + "\nNo experience\nwith RESTful\nAPIs",
    ["OOPS", "NodeJS", "REST APIs"],
  );
  assert.equal(r.findings[0].quote, quote);
  assert.equal(r.findings[1].quote, quote);
  assert.equal(r.findings[2].status, "Unmet");
});
test("ordinary verbs and data structures do not imply web frameworks", async () => {
  const r = await check(
    "Alex\nBuilt a tree node and a way to express choices and react to changes",
    ["Node.js", "Express.js", "React"],
  );
  assert.ok(r.findings.every((f) => f.status === "Unknown"));
});

test("alias suffix negation and word fragments preserve original evidence", async () => {
  const quote = "Applied Object-Oriented Pro-\ngramming";
  const result = await check("Alex\nReact.js not used\n" + quote, [
    "React",
    "OOP",
  ]);
  assert.equal(result.findings[0].status, "Unmet");
  assert.equal(result.findings[1].quote, quote);
  assert.equal(result.findings[1].status, "Met");
  const logistics = await check("Alex\nRemote only", [
    "Location",
    "Hybrid",
    "Expected salary",
  ]);
  assert.deepEqual(logistics.findings, []);
});

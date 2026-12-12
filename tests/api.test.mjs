import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
test("SQLite, uploads, duplicate handling, decisions, edits and restart", async (t) => {
  const env = {
    ...process.env,
    AI_GATEWAY_API_KEY: "",
    RM_EVE_PORT: "",
    RM_DATA: mkdtempSync("/tmp/rm-"),
    PORT: "4765",
  };
  for (let i = 0; i < 2; i++)
    execFileSync("node", ["server/app.mjs", "--seed"], { env });
  async function start() {
    const child = spawn("node", ["server/app.mjs"], { env });
    t.after(() => child.kill());
    await once(child.stdout, "data");
    return child;
  }
  const server = await start();
  const url = "http://127.0.0.1:4765/api/";
  async function api(path, data) {
    const response = await fetch(
      url + path,
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    assert.equal(response.status, 200);
    return response.json();
  }
  const { jobs, candidates } = await api("state");
  const tool = (await import("../agent/tools/dashboard_review.ts")).default;
  const port = process.env.RM_DASHBOARD_PORT;
  process.env.RM_DASHBOARD_PORT = env.PORT;
  try {
    assert.equal((await tool.execute({ offset: 0 })).length, 3);
    const evidence = await tool.execute({ job: jobs[0].id, offset: 0 });
    assert.equal(evidence.length, 8);
    assert.equal(evidence[0].contact, undefined);
  } finally {
    if (port) process.env.RM_DASHBOARD_PORT = port;
    else delete process.env.RM_DASHBOARD_PORT;
  }
  assert.equal(jobs.length, 3);
  assert.equal(candidates.length, 24);
  const p = candidates.find((c) => c.name === "Priya Menon");
  const j = jobs.find((j) => j.id === p.job);
  const raw = readFileSync(env.RM_DATA + "/duplicate.txt");
  assert.equal(
    await (await fetch(url + "file/" + p.id)).text(),
    raw.toString(),
  );
  async function upload(file, name) {
    const body = new FormData();
    body.append("file", new Blob([file]), name);
    body.append("job", j.id);
    return fetch(url + "upload", { method: "POST", body });
  }
  assert.match(
    (await (await upload(raw, "new.txt")).json()).message,
    /Duplicate/,
  );
  assert.equal((await upload("broken", "bad.pdf")).status, 400);
  assert.equal(
    (await upload("Sample Person\nBuilt Java services", "ok.txt")).status,
    200,
  );
  assert.equal(
    (
      await fetch(url + "job", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...j, mandatory: ["age"] }),
      })
    ).status,
    400,
  );
  await api("review", { ids: [p.id], status: "Reviewed", notes: "verify" });
  await api("job", { ...j, mandatory: ["Kotlin"] });
  await api("settings", { size: 25 });
  server.kill();
  await once(server, "exit");
  await start();
  const s = await api("state");
  assert.equal(s.size, 25);
  const updated = s.candidates.find((c) => c.id === p.id);
  assert.equal(updated.notes, "verify");
  assert.equal(updated.previous.score, p.score);
  assert.notEqual(updated.score, p.score);
});

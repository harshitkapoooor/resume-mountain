import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import assert from "node:assert/strict";
const env = {
  ...process.env,
  RM_DATA: mkdtempSync("/tmp/mountain-"),
  PORT: "4719",
  AI_GATEWAY_API_KEY: "",
  RM_EVE_PORT: "",
};
execFileSync("node", ["server/app.mjs", "--seed"], { env });
execFileSync("node", ["server/app.mjs", "--mountain"], { env });
const server = spawn("node", ["server/app.mjs"], { env });
let browser;
server.stderr.pipe(process.stderr);
await new Promise((resolve) => server.stdout.once("data", resolve));
try {
  browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  p.on("pageerror", (e) => console.log(e.message));
  p.setDefaultTimeout(5000);
  const click = (text) => p.getByText(text, { exact: true }).last().click();
  await p.goto("http://127.0.0.1:4719");
  await p.waitForSelector(".stats");
  await p.waitForTimeout(1200);
  await p.screenshot({ path: "/tmp/dashboard.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "/tmp/mobile.png" });
  console.log(
    "Mobile width",
    await p.evaluate(() => document.body.scrollWidth),
  );
  await p.setViewportSize({ width: 1440, height: 960 });
  await click("Candidates");
  await p.getByLabel("Job opening").selectOption("mountain612");
  await p.getByText(/612 submissions · 588 candidate groups/).waitFor();
  await click("Java + Spring · 41");
  await p.getByText(/41 results/).waitFor();
  await click("Copied keywords · 21");
  await click("All applications · 612");
  await p.getByPlaceholder("Search candidates").fill("C002");
  await p.locator("table .name").first().click();
  await p
    .getByText(/Related technology: Kotlin/)
    .first()
    .waitFor();
  await click("Dashboard");
  await click("Create new job");
  await p.locator(".editor input").fill("Platform developer");
  await p.locator("textarea").fill("Java and Kafka. 3+ years");
  await click("Extract requirements");
  await p.locator(".editor input").first().fill("Kafka optional");
  await click("Review requirements");
  await p.locator('[aria-label="mandatory"]').first().fill("Java / Kotlin");
  await click("Continue");
  await click("Confirm & save");
  await p.waitForSelector("table");
  await click("Upload Resumes");
  await p
    .locator("input[type=file]")
    .setInputFiles([
      "job-descriptions/backend.docx",
      "job-descriptions/jd_example.pdf",
      env.RM_DATA + "/duplicate.txt",
    ]);
  await click("Start screening");
  await p.waitForFunction(
    () => document.querySelectorAll(".Met").length === 3,
    null,
    { timeout: 30000 },
  );
  await click("View results");
  await p.locator("input[type=checkbox]").first().check();
  await p.locator("input[type=checkbox]").nth(1).check();
  await click("Compare 2–4");
  await p.waitForSelector(".compare blockquote");
  await click("← Back to results");
  await p.locator(".name").filter({ hasText: "Priya Menon" }).click();
  await p.waitForSelector("article blockquote");
  await p.locator("textarea").fill("Ask about Kotlin");
  await click("Save notes");
  await p.waitForTimeout(300);
  await click("Shortlist");
  await p.waitForSelector(".Shortlisted");
  await p.reload();
  await p.waitForSelector(".Shortlisted");
  assert.equal(await p.locator("textarea").inputValue(), "Ask about Kotlin");
  await click("Candidates");
  await click("Edit requirements");
  await p.locator('[aria-label="mandatory"]').first().fill("Rust");
  await click("Continue");
  await click("Save & re-evaluate");
  await p.getByText(/Was #/).first().waitFor();
  const dl = p.waitForEvent("download");
  await click("Export CSV");
  console.log("Downloaded", (await dl).suggestedFilename());
  await click("Settings");
  await p.getByLabel("Page size").selectOption("25");
  await p.waitForTimeout(300);
  await click("Job Openings");
  await p.waitForSelector("main section");
  console.log("Browser errors", errors);
  assert.deepEqual(errors, []);
} finally {
  server.kill();
  await browser?.close();
}

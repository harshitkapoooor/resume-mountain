# Resume Mountain

Problem 30 • A local hiring workspace for Rohan's 612-application problem. Review evidence, spot uncertain cases and change requirements without sending messages or automatically rejecting anyone.

## Run on Ubuntu or WSL

Use Node 26 (the project's target), npm and Python 3.10+. Also exercised with Node 24.12. Run in the repository root.

```bash
sudo apt install poppler-utils tesseract-ocr tesseract-ocr-eng python3-pypdf
npm ci
npm run seed:612
npm run dashboard
```

Open http://localhost:4173 or http://127.0.0.1:4173. The last command type-checks and builds React, then starts Express with both static files and the API on loopback. For backend-only startup after a build, run `node --env-file-if-exists=.env server/app.mjs`. No separate database or frontend process is needed.

SQLite creates private/workspace.sqlite on first use. It stores job checklists, application records, original file bytes and preferences. The main seed runs the original generator and Python intake in a temporary directory, then imports 612 submissions in 588 review groups under Backend Engineer • Pune (612). It keeps duplicate versions, attachment failures and application text. It never imports private controls or test answers. Repeat imports preserve notes, decisions and rubric edits. An optional `npm run seed` adds 24 more applications across three jobs and private/duplicate.txt. Running both gives 636 applications overall. Use a separate empty RM_DATA directory for a clean workspace.

## Three-minute demo

1. Switch Top matches to Backend Engineer • Pune (612) and open View all. Compare the Java + Spring view (41) with Copied keywords (21). Return to All applications and search C002 and C003 in turn, selecting both for comparison. Look at Kotlin evidence, keyword lists and reported years. Inspect Suresh's conflicting versions.
2. Edit the mandatory Java criterion to `Java / Kotlin`. Confirm and inspect Priya's previous score, current breakdown and rank. Save a review note and shortlist. Export the filtered table.
3. Create a role using “Java and Kafka. 3+ years. Preferred: Postgres”. Answer “Kafka optional”. Review the criteria and confirm. If you ran the optional small seed, upload private/duplicate.txt to this new role and try it again to show duplicate detection.
4. Ask Eve for the dashboard evidence if signed in. The offline dashboard works without credentials.

## Eve

To use the agent for dashboard extraction, stop any running dashboard, then start two terminals in this project. Use `npm run dev` and `/login` first if Eve needs ChatGPT sign-in. Exit the interactive session before starting the headless server.

```bash
# Terminal one
npm run eve:local
# Terminal two, after Eve is ready on 127.0.0.1:2026
npm run dashboard:ai
```

Eve's structured output schema extracts requirements and profile evidence. The server checks source spans and normalizes approved alternatives such as Java / Kotlin. For offline use leave both AI settings empty and run `npm run dashboard` instead. Only new extractions invoke the configured model.

With both servers running and the Pune seed loaded, use a third terminal for real model verification. These tests send fictional data to the signed-in model.

```bash
RM_EVE_PORT=2026 npm run test:live
npm run test:conversation
```

For interactive chat, stop the headless Eve process and use `npm run dev -- --port 2026` in its place.

The typed dashboard_review tool reads the running local API in pages of ten. It omits contact fields. recruiter_review maintains an independent revisioned in-session checklist for conversational review. Its original binary rubric and exact-quote checks remain available. The batch tools read the separate intake snapshots. See [pipeline instructions](pipeline/README.md) for generating and inspecting all 612 fictional submissions, OCR quality, salary checks, failure reports and the keyword baseline. The dashboard seed uses the same intake functions in isolation and keeps its own SQLite copy.

Example conversations

- Manager asks “List dashboard openings, then explain the largest uncertainties for the Backend Engineer matches.” Eve can fetch the role and walk through IDs, quotes, partial evidence and flags.
- Manager asks “Read backend.txt and draft a checklist. Ask me what is negotiable.” After review, say “Make Kafka preferred and show the amended checklist before I confirm.”

## Configuration and privacy

Copy .env.example to .env for overrides. PORT defaults to 4173. If changed, export RM_DASHBOARD_PORT with the new value in Eve's shell. RM_EVE_PORT connects the dashboard to the local Eve server and takes priority over Gateway. RM_DATA defaults to private. RESUME_DATASET and RESUME_RECORDS select the legacy pipeline snapshot. Optionally set AI_GATEWAY_API_KEY for the Vercel AI Gateway via the existing AI SDK. AI_MODEL selects the model. This is separate from Eve sign-in.

Live extraction sends job and resume text to the configured provider. Only use authorized inputs. The SDK requests structured output, retries transient errors and validates with Zod. The server checks extracted profile spans against source text and caches identical documents by SHA-256. Existing profiles stay cached when switching modes. Use a separate workspace to compare extraction modes.

This is a single-user local demo. Keep it off public networks. There is no login, encrypted database, document isolation or production retention policy. Use synthetic files. Do not put candidate data under web, public or job-descriptions. The private directory is ignored by Git and deployment.

## Evidence and scoring

Mandatory criteria weigh 3 points and preferred criteria weigh 1. The dashboard divides supported points by total possible points and rounds to a percentage. Ties share rank. Work examples and direct mentions can earn full credit. Related technologies with work context and dense skill lists without work examples earn half. Missing evidence, possible negation and below-target duration earn zero with separate explanations. Check quotes before acting. The manager can explicitly accept alternatives separated by / and set a target such as 3+ years. Edits recalculate from saved text and keep the last comparison.

Explicit aliases such as K8s and Kubernetes are interchangeable. Related stacks such as RabbitMQ and Kafka require work evidence for partial credit. The comparison remains rule-based and recruiters can extend it with role-specific alternatives. It does not infer competence, guarantee fairness or validate claims. The first line is used as the display name. For new uploads the engine counts inclusive, unique months across dated ranges such as Jan 2020 – Dec 2024, 2020-01 to present or 01/2020 to 12/2024. It skips common non-work sections and falls back to stated years. The batch uses pipeline month counts. Inspect relevance and conflicts manually. Year-only ranges are ambiguous. Verify dates, education, conflicting submissions, OCR and possible instruction injection manually. Some personal lines are excluded and common protected criteria blocked, but free text can contain proxies. Use job-related criteria only. Compensation, gaps, logistics and duplicate flags have no scoring weight. Counts group candidates by detected contact when available. Charts count applications.

## Code and API

- agent/ contains the Eve model, instructions and typed tools.
- pipeline/ holds Python intake and Poppler/Tesseract extraction plus TypeScript snapshot lookup.
- server/app.mjs serves Express, SQLite, Mammoth DOCX extraction, uploads and seeding. server/engine.mjs handles extraction and evidence.
- web/ contains React, TypeScript, HashRouter, TanStack Query, Recharts, Lucide, Tailwind and shadcn styles. Vite emits dist/.
- tests/ contains review, API, engine and Chromium checks.

All routes use /api. GET state returns jobs, candidates with ranked findings, mode and page size. GET file/:id returns original bytes. POST accepts JSON except upload.

| POST route | Input |
|---|---|
| draft | description and optional answers string |
| job | title, description, mandatory and preferred string arrays, optional answers and existing id |
| upload | multipart job ID in job and one file in file, PDF/DOCX/TXT up to 10 MB |
| review | ids array and notes or status (Pending, Reviewed, Shortlisted) |
| settings | size of 10, 25 or 50 |

CSV is generated locally from filtered rows. Bulk upload sends documents sequentially. Keep the tab open until processing finishes. Review failures individually. Retry on provider limits or use demo mode with a fresh workspace. For scan failures check `tesseract --list-langs` and `pdfinfo -v`. If a port is busy change PORT. Rebuild after editing the UI.

## Verification

```bash
npm run typecheck
npm run build
npm test
npm run test:dashboard
python3 pipeline/check.py
python3 pipeline/check_documents.py
npx playwright install chromium
npm run test:browser
```

API and browser checks create independent temporary databases. The browser check uses local port 4719 and writes desktop and mobile screenshots to /tmp. The API suite uses port 4765.

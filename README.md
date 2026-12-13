# Resume Mountain

**IndiaMART Eve Hackathon · Problem 30 · The Resume Mountain**

Rohan has 612 applications for a backend role in Pune. In the fictional dataset, a whole-word search for Java AND Spring in resume text finds 41 submissions, including 21 that repeat the job description’s keyword string. It misses related experience and cannot explain conflicting applications, damaged attachments or missing evidence.

Resume Mountain gives the hiring manager a reviewable checklist and the source quotes behind each assessment. Eve helps clarify the job description and answer questions. The dashboard lets Rohan compare submissions, edit criteria, inspect changes and record his decisions. The system never contacts applicants or automatically rejects them.

## Features

- **612 submissions, 588 review groups and 24 additional versions.** Keep every submission and compare conflicting claims.
- **Document evidence.** Python intake uses Poppler and Tesseract for text, scanned and mixed PDFs and image files. It records extraction quality and flags uncertain pages.
- **Technical coverage.** Distinguish aliases, related technologies, keyword lists, contradictions and missing evidence. Keep pay and location concerns separate.
- **Human review.** Compare candidates, revisit a changed checklist, add notes, shortlist and export the filtered table as CSV.

## Architecture

```mermaid
flowchart TD
  G[Local fictional generator] --> P[Python intake and document extraction]
  P -->|seed:612| D[(Dashboard SQLite)]
  P -->|explicit demo import| S[Batch snapshots]
  S --> T[Typed candidate tools]
  T --> E[Eve chat]
  E -->|dashboard_review| A[Express API and evidence engine]
  A <--> D
  A <--> U[React dashboard]
  A -->|optional structured extraction| E
  E --> R[Session checklist and job description tools]
```

The dashboard and batch tools use separate copies of the fictional inputs. SQLite keeps dashboard notes, decisions and checklist edits. Eve’s conversational checklist lives in the session.

| Layer | Technology |
|---|---|
| Agent | Eve, TypeScript, Zod and the local Eve channel |
| Dashboard | React, Vite, Tailwind CSS, TanStack Query and Recharts |
| API and storage | Node.js 26, Express, built-in SQLite and Mammoth for DOCX |
| Intake | Python 3.10+, Poppler, Tesseract and TypeScript snapshot lookup |
| Tests | Node test runner, Python checks, Playwright and Eve evaluations |

## Install and run the dashboard

Use Ubuntu or WSL with **Node.js 26.x** and Python 3.10+. Open the cloned repository or extracted folder containing `package.json`. Install Node 26 from the [Node.js downloads page](https://nodejs.org/en/download) or, with an existing nvm installation, run `nvm install 26` followed by `nvm use 26`.

```bash
sudo apt update
sudo apt install python3 poppler-utils tesseract-ocr tesseract-ocr-eng
node --version
npm --version
python3 --version
command -v pdfinfo pdfimages pdftotext pdftoppm tesseract
tesseract --list-langs
npm ci
```

Check for Node 26 and the `eng` OCR language. Python intake uses the standard library. Install `python3-pypdf` with apt for the optional encrypted PDF test. The first dependency installation needs network access. The local dashboard needs no model credentials or separate database server.

### Generate the 612-application dashboard

```bash
npm run seed:612
npm run dashboard
```

Open [the dashboard](http://127.0.0.1:4173) and select **Backend Engineer • Pune (612)**. The seed runs `mountain612.py` and Python intake in temporary storage, then imports 612 submissions in 588 groups into `private/workspace.sqlite`. Repeating the seed preserves decisions, notes and rubric edits. For a clean workspace, point `RM_DATA` at an empty directory before both commands.

The dashboard command builds React and starts Express on loopback. After a build, `node --env-file-if-exists=.env server/app.mjs` starts the server alone. The optional `npm run seed` adds 24 applications across three other jobs and creates `private/duplicate.txt`. Running both seeds gives 636 applications overall.

## Three-minute demo

1. Switch Top matches to Backend Engineer • Pune (612) and open View all. Compare the Java + Spring view (41) with Copied keywords (21). Return to All applications and search C002 and C003 in turn, selecting both for comparison. Look at Kotlin evidence, keyword lists and reported years. Inspect Suresh's conflicting versions.
2. Edit the mandatory Java criterion to `Java / Kotlin`. Confirm and inspect Priya's previous score, current breakdown and rank. Save a review note and shortlist. Export the filtered table.
3. Create a role using “Java and Kafka. 3+ years. Preferred: Postgres”. Answer “Kafka optional”. Review the criteria and confirm. If you ran the optional small seed, upload private/duplicate.txt to this new role and try it again to show duplicate detection.
4. Ask Eve for the dashboard evidence if signed in. The offline dashboard works without credentials.

## Eve features and design choices

| Feature | Why it is used |
|---|---|
| Eve’s local channel and authored instructions | Keep job criteria, uncertainty and human approval explicit throughout a conversation. Default tools are disabled. |
| `read_job_description` and `recruiter_review` | Read bundled job descriptions and maintain a revisioned session checklist with quote checks. Confirm criteria before ranking. Only met criteria earn session credit. |
| `dashboard_review` | Read the running dashboard in pages of ten, including evidence and flags, without granting write access or returning contact fields. |
| `list_candidates`, `get_candidate`, `get_batch_summary` | Retrieve bounded evidence and counts from the selected intake snapshot. |
| `get_duplicate_applications`, `get_failed_applications`, `get_missing_information`, `get_keyword_baseline` | Inspect conflicting versions, extraction failures, gaps and literal keyword results using reproducible data. |
| Eve client, structured output and Zod | Restrict model extraction to expected fields. The server checks quotes against the source and computes coverage locally. |
| Eve evaluations | Exercise multi-turn review and dashboard tool use against a running agent. |

## Live Eve walkthrough

### Prepare the full batch tools

In a second terminal, generate the fictional files and create the persistent snapshot used by Eve’s batch tools. Skip this step for dashboard-only review.

```bash
python3 mountain612.py --check
python3 pipeline/intake.py --out pipeline/local/demo mountain612/applications.json
unset RESUME_RECORDS
export RESUME_DATASET=demo
```

The generator recreates `mountain612/`. Keep its private controls and reviewer answers local. See the [pipeline guide](pipeline/README.md) for the seven-group sample, OCR diagnostics and dataset switching.

### Chat with the dashboard

Leave the dashboard running. In the same shell as the batch selection, run `npm run dev -- --port 2026`. Use `/login` if prompted. Restart Eve after changing datasets. Live requests send text to the configured model. Use fictional inputs.

## Example conversations

**Example 1 · Inspect the baseline** (illustrative, with the demo snapshot selected)

> **Rohan** — How many applications and distinct review groups are in the batch?
>
> **Eve** — There are 612 submissions across 588 groups. The other 24 are additional submissions.
>
> **Rohan** — How many match Java and Spring?
>
> **Eve** — 41 match literally, including 21 with the copied keyword string. Check implementation evidence before drawing conclusions.

**Example 2 · Review an alternative** (illustrative, with the dashboard running)

> **Rohan** — Show dashboard candidate C002. Does Kotlin count as Java?
>
> **Eve** — The Kotlin work is transferable evidence. The current Java requirement still needs direct support.
>
> **Rohan** — I accept either technology. How do I compare the change?
>
> **Eve** — Edit the mandatory criterion to Java / Kotlin, confirm it and compare the previous and current breakdowns. I can read the updated evidence after you save.

## Enable model-assisted dashboard extraction

Stop the interactive Eve session and dashboard first. After signing in, start the following in separate terminals.

```bash
# Terminal 1
npm run eve:local
# Terminal 2, once Eve is listening on port 2026
npm run dashboard:ai
```

Only new extractions invoke the model. With both servers running and the Pune seed loaded, use a third terminal for `npm run test:conversation`. For `npm run test:live`, first configure `RM_EVE_PORT` in that terminal to match the local Eve port. These checks require live model access.

## Optional environment variables

No environment file is required for the local demo. Keep overrides and secrets outside the submission.

| Names | Purpose |
|---|---|
| `PORT`, `RM_DASHBOARD_PORT` | Dashboard listener and the matching port used by Eve |
| `RM_DATA` | Isolated dashboard workspace |
| `RESUME_DATASET`, `RESUME_RECORDS` | Batch selection and optional snapshot path override |
| `RM_EVE_PORT` | Local Eve extraction endpoint, preferred over Gateway |
| `AI_GATEWAY_API_KEY`, `AI_MODEL` | Optional alternative Gateway authentication and model selection |

## Resume processing and matching

1. **Extract.** The dashboard accepts PDF, DOCX or TXT up to 10 MB per file and 100,000 extracted characters. It rejects identical files for the same job using SHA-256. Python intake also handles PNG and JPEG. Poppler reads PDF text. Tesseract handles scans and poor extraction. Uncertain pages are flagged for review.
2. **Confirm.** Clarify mandatory criteria, preferences and acceptable alternatives before ranking. A reviewer can approve `Java / Kotlin`. Changing the dashboard checklist recalculates coverage from saved evidence and retains the previous comparison.
3. **Match.** Search across passages, including wrapped PDF text. Prefer demonstrated employment and projects over lists. ReactJS and React are aliases. JavaScript does not satisfy Java. Related work, such as RabbitMQ for Kafka, can earn partial credit. Inspect quotes, negation and conflicting claims.
4. **Count experience.** For uploads, count distinct calendar months across overlapping roles, then fall back to stated duration if dates are unavailable. Include internships when explicitly accepted. Bounds are inclusive, so two accepted months satisfy 0–1 years. Unknown duration stays unknown. Batch records use intake month counts.
5. **Explain coverage.** Mandatory criteria weigh 3 and preferred criteria weigh 1. The dashboard awards full credit for met criteria and half for partial evidence, including skills lists and supported transfers. Unverified skill inferences, contradictions, unknowns and unmet criteria earn zero. Divide earned points by possible points and round to a percentage. Ties share rank. Pay, location, career gaps and duplicate flags carry no technical weight.

## Privacy and known limitations

- Keep this single-user demo on loopback. The dashboard has no login, database encryption or retention policy. SQLite stores original uploads. The API can return those files. Use fictional data and keep workspaces, generated reports and credentials outside the submission.
- Batch tools expose selected fields and redact contact details. Dashboard review omits dedicated contact fields. Free-text quotes can still contain sensitive information. Live extraction sends job and resume text to the selected provider. Cached profiles persist across mode changes.
- Coverage measures documented evidence. Rule-based matching can miss unfamiliar phrasing, OCR can fail and year-only dates are ambiguous. The first line supplies the upload display name. Check originals, possible copies, conflicting versions and proxy criteria manually. Equal-treatment tests cover specific fixtures and cannot guarantee fairness.
- Charts count applications. Grouping relies on detected contact information where available. The hiring manager retains all decisions.

<details>
<summary>Local API and troubleshooting</summary>

All routes use `/api`. `GET /state` returns jobs, ranked findings, mode and page size. `GET /file/:id` returns original bytes. POST routes accept JSON except for uploads.

| POST route | Input |
|---|---|
| draft | description and optional answers string |
| job | title, description, mandatory and preferred string arrays, optional answers and existing id |
| upload | multipart job ID in job and one file in file, PDF/DOCX/TXT up to 10 MB |
| review | ids array and notes or status (Pending, Reviewed, Shortlisted) |
| settings | size of 10, 25 or 50 |

CSV is generated locally from filtered rows. Bulk upload sends documents sequentially. Keep the tab open until processing finishes. Review failures individually. Retry on provider limits or use demo mode with a fresh workspace. For scan failures check `tesseract --list-langs` and `pdfinfo -v`. If a port is busy change PORT. Rebuild after editing the UI.

</details>

## Verified results and reproduction

The clean submission extraction was tested on Node 26.15.0. The [Problem 30 checklist](CHECKLIST.md) covers the review workflow, evidence, equal treatment and packaging.

| Check | Result |
|---|---|
| Clean install, TypeScript and dashboard production build | Passed |
| Pipeline integration | 11/11 passed |
| Dashboard, API, review and matching | 20/20 passed, including 12 matching tests |
| Python intake and document processing | Intake passed, 5/5 document tests passed |
| Chromium workflow | Passed, including comparison and CSV download |
| Generated demo | 612 submissions, 588 groups, 41 literal matches, 21 copied strings |
| Live Eve conversation | 11/11 gates passed in the team’s separate live run |

The matching tests check that changing personal details, career gaps, salary or location leaves the tested technical findings unchanged.

Run these checks in a fresh extraction before starting the servers. The generator recreates local demo files.

```bash
npm run typecheck
npm test
npm run test:dashboard
npm run web:build
python3 pipeline/check.py
python3 pipeline/check_documents.py
python3 mountain612.py --check
```

For the browser flow, install Chromium and its system dependencies, then run the browser suite.

```bash
npx playwright install --with-deps chromium
npm run test:browser
```

API and browser checks create independent temporary databases. The browser check uses local port 4719 and writes desktop and mobile screenshots to /tmp. The API suite uses port 4765.

## Team contributions

- **Aditya Verma** — Python intake, document quality and OCR, the 612-application generator, SQLite and TypeScript candidate retrieval, batch tools, experience and matching fixes, and regression verification.
- **Harshit** — Eve agent and job description workflow, conversational review, dashboard and API, persistent screening workflow, comparison, export and live evaluation integration.

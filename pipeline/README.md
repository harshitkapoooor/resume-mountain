# Resume Mountain intake

Extract pipeline/ into the project root. From that root run in Ubuntu with Python 3.10+ and Node 26

    sudo apt install poppler-utils
    python3 pipeline/check.py
    python3 pipeline/intake.py
    node --input-type=module -e "import {getCandidate} from './pipeline/lookup.ts'; console.log(getCandidate('C002'))"

## Local Eve integration

Run intake before starting Eve. Import the synchronous functions from `agent/lib/candidates.ts`.
They read `pipeline/local/records.json` from the project root on each call.
Set `RESUME_RECORDS` to an absolute records.json path to select another batch.
Keep failures.json beside it. Missing or invalid files raise errors.

- `getCandidate(id)` matches any version ID and returns the entire group or null.
- `listCandidates()` returns all review groups.
- `getDuplicateApplications()` returns groups with multiple versions or a possible duplicate flag.
- `getBatchSummary()` counts stored submissions, review groups and groups with each issue. Issue counts can overlap. Failures cover only the latest run.
- `getFailedApplications()` returns a one-based failure number, input row and safe reason. Use the number to locate the entry privately in failures.json.

Run `npm test` for the Python-to-TypeScript integration test. It uses temporary output and requires Poppler.
Use opaque candidate IDs. The library strips extra fields and masks common email and phone formats in text.
This cannot guarantee anonymization. Pre-redact real input, restrict local file access and keep raw SQLite data and error logs private.
The library requires local filesystem access. Deployed environments need separate storage or packaged fictional data.

## Import files

    python3 pipeline/intake.py --out pipeline/local/demo --band 18 24 applications.csv cv.pdf notes.txt batch.json

Use a separate output directory per job. Set RESUME_RECORDS accordingly. No arguments imports sample.json. SQLite retains input rows. Identical rows replay once. Changed rows are retained as versions when linked by ID, email or structured phone. Verify possible duplicates manually. Use a unique id or submission field for distinct records with identical text. Re-run a corrected file to retry. failures.json describes the latest run. A malformed whole JSON file requires correction before its rows can load. report.csv summarizes all stored groups.

JSON accepts an object or array. CSV uses the same keys as headers. Example

    id,resume,expectedLpa,employment,phone
    A01,"Built Java, Redis services",20,2020-01 to 2022-12,0000000001

Optional fields include cover, application, email, preference, statedBackendExperienceMonths and experienceClaimYears. Use numeric LPA. Employment ranges include both endpoint months. Separate multiple YYYY-MM to YYYY-MM ranges with commas. Present uses the current month. Supply employment explicitly to avoid counting unrelated ranges in free text. Calculated months and stated experience are separate. Unknown backend duration can coexist with known general experience.

The extractor recognizes a small skill vocabulary and explicit formatted claims. Verify mentions against original evidence. Check scans and broken layouts manually. The demo cover letter is invented. The technical record omits structured phone and email but free text can contain personal information. Use fictional or pre-redacted data. Keep generated files local. Human reviewers resolve conflicts and make decisions.

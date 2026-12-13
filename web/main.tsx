import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Link, useLocation, useNavigate } from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  MountainSnow,
  LayoutDashboard,
  BriefcaseBusiness,
  Users,
  CloudUpload,
  Bookmark,
  Settings,
  PanelLeft,
  Plus,
  ArrowRight,
  Download,
  Files,
  Clock3,
  ChevronRight,
  Trash2,
  Check,
  Scale,
  FileText,
  Search,
  Sparkles,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  PieChart,
  Pie,
} from "recharts";
import "@fontsource-variable/inter";
import "./style.css";

type Job = {
  id: string;
  title: string;
  description: string;
  mandatory: string[];
  preferred: string[];
  answers?: string;
};
type Person = {
  id: string;
  job: string;
  contact?: string;
  name: string;
  skills: string[];
  years: number | null;
  text: string;
  score: number;
  rank: number;
  status: string;
  notes: string;
  updated: number;
  ext: string;
  flags: string[];
  projects: string[];
  history: string[];
  education: string[];
  certifications: string[];
  interview: string[];
  strengths: string[];
  previous?: {
    score: number;
    rank: number;
    criteria: string[];
    changes?: string[];
  };
  findings: {
    key: string;
    priority: string;
    status: string;
    evidenceType?: string;
    source?: string;
    reason: string;
    counterQuote?: string;
    quote?: string;
    earned: number;
    weight: number;
  }[];
};
type Data = { jobs: Job[]; candidates: Person[]; size: number; live: boolean };
const qc = new QueryClient();
async function api(path: string, data?: unknown) {
  const form = data instanceof FormData;
  const res = await fetch("/api/" + path, {
    signal: AbortSignal.timeout(130000),
    ...(data
      ? {
          method: "POST",
          headers: form ? {} : { "Content-Type": "application/json" },
          body: form ? data : JSON.stringify(data),
        }
      : {}),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.message || "Request failed • try again");
  return result;
}
const nav = [
  ["", "Dashboard", LayoutDashboard],
  ["jobs", "Job Openings", BriefcaseBusiness],
  ["results", "Candidates", Users],
  ["upload", "Upload Resumes", CloudUpload],
  ["short", "Shortlisted", Bookmark],
  ["settings", "Settings", Settings],
] as const;
const statuses = ["Pending", "Reviewed", "Shortlisted"];
const colors = ["#f5b549", "#8297ed", "#18b88a"];
function Score({ p }: { p: Person }) {
  return (
    <div className="score">
      <strong>{p.score}%</strong>
      <progress max="100" value={p.score} />
    </div>
  );
}
function Name({ p }: { p: Person }) {
  return (
    <Link className="name" to={"/person/" + p.id}>
      <i
        aria-hidden="true"
        style={{
          background: ["#e2f6f1", "#e6eaff", "#ffeddc", "#f1e7ff"][
            p.name.length % 4
          ],
        }}
      >
        {p.name
          .split(" ")
          .slice(0, 2)
          .map((s) => s[0])}
      </i>
      {p.name}
    </Link>
  );
}
function Status({ p }: { p: Person }) {
  return <span className={"tag " + p.status}>● &nbsp;{p.status}</span>;
}
function App() {
  const [page, id] = useLocation().pathname.slice(1).split("/");
  const go = useNavigate();
  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, id]);
  const [small, toggle] = useState(false),
    [info, notify] = useState(""),
    [busy, lock] = useState(false),
    [choice, choose] = useState(localStorage.getItem("opening") || "");
  const query = useQuery<Data>({
    queryKey: ["state"],
    queryFn: () => api("state"),
    retry: 1,
  });
  if (!query.data)
    return query.error ? (
      <button onClick={() => query.refetch()}>
        Workspace unavailable • Retry
      </button>
    ) : (
      <main className="animate-pulse">
        Loading workspace…
        <section />
        <section />
      </main>
    );
  const data = query.data,
    { jobs, candidates: c } = data;
  const job = jobs.find((j) => j.id === choice) || jobs[0];

  function selectJob(id: string) {
    localStorage.setItem("opening", id);
    choose(id);
  }
  const people = c.filter((p) => p.job === job?.id);
  const selected = c.find((p) => p.id === id);
  async function run(fn: () => Promise<void>, message = "Saved") {
    lock(true);
    notify("");
    try {
      await fn();
      await query.refetch();
      notify(message);
    } catch (e) {
      notify(String(e));
    } finally {
      lock(false);
      setTimeout(() => notify(""), 4500);
    }
  }
  const review = (ids: string[], patch: object) =>
    run(() => api("review", { ids, ...patch }), "Review updated");
  const picker = (
    <select
      aria-label="Job opening"
      value={job?.id}
      onChange={(e) => selectJob(e.target.value)}
    >
      {jobs.map((j) => (
        <option key={j.id} value={j.id}>
          {j.title}
        </option>
      ))}
    </select>
  );
  const counts = statuses.map((name, i) => ({
    name,
    value: c.filter((p) => p.status === name).length,
    fill: colors[i],
  }));
  const stats = [
    [
      "Candidates",
      new Set(c.map((p) => p.contact || p.id)).size,
      Users,
      "results",
    ],
    ["Active jobs", jobs.length, BriefcaseBusiness, "jobs"],
    ["Processed", c.length, Files, "upload"],
    ["Shortlisted", counts[2].value, Bookmark, "short"],
    ["Awaiting review", counts[0].value, Clock3, "results/pending"],
  ] as const;
  const newJob = (
    <Link className="btn primary" to="/new">
      <Plus />
      Create new job
    </Link>
  );
  const jobsList = (
    <section>
      <h2>
        Job openings
        <Link to="/new">
          <Plus /> New job
        </Link>
      </h2>
      {jobs.map((j) => (
        <div className="row" key={j.id}>
          <Link to="/results" onClick={() => selectJob(j.id)}>
            <BriefcaseBusiness />
            {j.title}
          </Link>
          <small>{c.filter((p) => p.job === j.id).length} applications</small>
          <Link to={"/edit/" + j.id}>
            Edit <ChevronRight />
          </Link>
        </div>
      ))}
      {!jobs.length && "Create your first opening to start screening."}
    </section>
  );
  function content() {
    if (page === "new" || page === "edit")
      return (
        <Editor
          key={id || "new"}
          initial={jobs.find((j) => j.id === id)}
          run={run}
          done={(j) => {
            selectJob(j.id);
            go("/results");
          }}
        />
      );
    if (page === "jobs") return jobsList;
    if (page === "settings")
      return (
        <section>
          <h2>Screening preferences</h2>Results per page &nbsp;{" "}
          <select
            aria-label="Page size"
            value={data.size}
            onChange={(e) =>
              run(() => api("settings", { size: Number(e.target.value) }))
            }
          >
            {[10, 25, 50].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </section>
      );
    if (page === "person" && selected)
      return <Detail key={id} p={selected} review={review} />;
    if (!job && page) return jobsList;
    if (page === "upload")
      return (
        <Upload picker={picker} job={job} refresh={() => query.refetch()} />
      );
    if (page === "results" || page === "short")
      return (
        <Results
          key={job.id + page + id}
          initialStatus={id === "pending" ? "Pending" : ""}
          size={data.size}
          picker={picker}
          job={job}
          people={
            page === "short"
              ? people.filter((p) => p.status === "Shortlisted")
              : people
          }
          review={review}
        />
      );
    return (
      <>
        <div className="row hero">
          <div>
            <h1>Welcome back, Rohan</h1>
            <p>Here’s what’s happening across your hiring pipeline.</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Link className="btn" to="/upload">
              <CloudUpload />
              Upload resumes
            </Link>
            {newJob}
          </div>
        </div>
        <div className="stats">
          {stats.map(([title, n, Icon, url], i) => (
            <Link key={title} to={"/" + url}>
              <div>
                <Icon />
                {title}
              </div>
              <b>{n}</b>
            </Link>
          ))}
        </div>
        <div className="charts">
          <section>
            <h2>
              Match score distribution<small>All openings</small>
            </h2>
            <ResponsiveContainer width="100%" height={203}>
              <BarChart
                data={["0–19", "20–39", "40–59", "60–79", "80–100"].map(
                  (name, i) => ({
                    name,
                    Applications: c.filter(
                      (p) => Math.min(4, Math.floor(p.score / 20)) === i,
                    ).length,
                  }),
                )}
              >
                <CartesianGrid vertical={false} strokeDasharray="4 4" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  dy={6}
                />
                <YAxis
                  width={26}
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip />
                <Bar
                  isAnimationActive={false}
                  dataKey="Applications"
                  fill="#6261e8"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          </section>
          <section>
            <h2>Screening status</h2>
            <div className="donut">
              <div>
                <PieChart width={174} height={190}>
                  <Pie
                    isAnimationActive={false}
                    data={counts}
                    dataKey="value"
                    innerRadius={57}
                    outerRadius={76}
                    paddingAngle={3}
                    cornerRadius={4}
                  />
                </PieChart>
                <center>
                  <b>{c.length}</b>Total
                </center>
              </div>
              <div>
                {counts.map((s) => (
                  <div className="row" key={s.name}>
                    <span style={{ color: s.fill }}>●</span>
                    {s.name}
                    <strong>{s.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
        {job && (
          <section>
            <h2>
              Top matches {picker}
              <Link to="/results">
                View all <ArrowRight />
              </Link>
            </h2>
            {people.slice(0, 4).map((p) => (
              <div key={p.id} className="row top">
                <Name p={p} />
                <small>{p.skills.slice(0, 3).join(" · ")}</small>
                <Score p={p} />
                <Status p={p} />
                <Link aria-label="View candidate" to={"/person/" + p.id}>
                  <ChevronRight />
                </Link>
              </div>
            ))}
            {!people.length && (
              <Link to="/upload">Upload resumes to see matches</Link>
            )}
          </section>
        )}
        <div className="split">
          {jobsList}
          <section>
            <h2>Recent activity</h2>
            {[...c]
              .sort((a, b) => b.updated - a.updated)
              .slice(0, 5)
              .map((p) => (
                <div className="row" key={p.id}>
                  <Name p={p} />
                  <Status p={p} />
                </div>
              ))}
            {!c.length && "No applications yet."}
          </section>
        </div>
      </>
    );
  }
  return (
    <div className={small ? "compact" : ""}>
      <aside>
        <strong>
          <MountainSnow />
          Resume Mountain
        </strong>
        <label>Workspace</label>
        {nav.map(([url, label, Icon]) => (
          <Link
            onClick={() => {
              if (innerWidth <= 900) toggle(false);
            }}
            title={label}
            key={url}
            className={page === url ? "active" : ""}
            to={"/" + url}
          >
            <Icon />
            {label}
          </Link>
        ))}
        <footer>
          <i>RI</i>
          <div>
            Rohan Iyer<p>Hiring manager</p>
          </div>
        </footer>
      </aside>
      <header>
        <button aria-label="Toggle navigation" onClick={() => toggle(!small)}>
          <PanelLeft />
        </button>
        {nav.find((x) => x[0] === page)?.[1] ||
          (
            {
              edit: "Edit requirements",
              new: "Create new job",
              person: "Candidate review",
            } as Record<string, string>
          )[page]}
        <span
          className="tag"
          title="Scores measure documented evidence. Every decision stays with you."
        >
          <Sparkles />
          {data.live ? "AI extraction" : "Demo mode"}
        </span>
      </header>
      <main>
        {page && (
          <h1>
            {nav.find((x) => x[0] === page)?.[1] ||
              selected?.name ||
              (id ? "Edit requirements" : "Create new job")}
          </h1>
        )}
        <fieldset disabled={busy}>{content()}</fieldset>
      </main>
      {(info || busy) && <output>{busy ? "Working…" : info}</output>}
    </div>
  );
}
type Run = (fn: () => Promise<void>, msg?: string) => Promise<void>;
function Editor({
  initial,
  run,
  done,
}: {
  initial?: Job;
  run: Run;
  done: (j: Job) => void;
}) {
  const [j, set] = useState(
      initial ||
        ({
          id: "",
          description: "",
          title: "",
          mandatory: [],
          preferred: [],
        } as Job),
    ),
    [stage, next] = useState(initial ? 2 : 0),
    [qs, ask] = useState<string[]>([]),
    [answers, answer] = useState<string[]>([]);
  return (
    <section className="editor">
      <h2>
        {
          [
            "Describe the role",
            "Clarify priorities",
            "Review requirements",
            "Confirm opening",
          ][stage]
        }
        <small>Step {stage + 1} of 4</small>
      </h2>
      {stage === 0 ? (
        <>
          <label>
            Job title
            <input
              value={j.title}
              onChange={(e) => set({ ...j, title: e.target.value })}
            />
          </label>
          <label>
            Job description
            <textarea
              rows={9}
              value={j.description}
              onChange={(e) => set({ ...j, description: e.target.value })}
              placeholder="Describe the skills, experience and qualifications needed…"
            />
          </label>
        </>
      ) : stage === 1 ? (
        <>
          {qs.map((q, i) => (
            <label key={i}>
              <p>
                <Sparkles /> {q}
              </p>
              <input
                placeholder="Your answer"
                value={answers[i] || ""}
                onChange={(e) => {
                  const a = [...answers];
                  a[i] = e.target.value;
                  answer(a);
                }}
              />
            </label>
          ))}
        </>
      ) : (
        <>
          <h3>{j.title}</h3>
          <p>{j.description}</p>
          {j.answers && <p>Clarifications • {j.answers}</p>}
          {stage === 2 && (
            <p>
              Use one skill per line. Separate alternatives with / or enter a
              minimum like 3+ years. Verify your answers are reflected here.
            </p>
          )}
          {(["mandatory", "preferred"] as const).map((k) => (
            <div key={k}>
              <h3>
                {k} • {k === "mandatory" ? 3 : 1} pt each
              </h3>
              {j[k].map((s, i) => (
                <div className="row" key={i}>
                  {stage === 2 ? (
                    <>
                      <input
                        aria-label={k}
                        value={s}
                        onChange={(e) =>
                          set({
                            ...j,
                            [k]: j[k].map((x, n) =>
                              n === i ? e.target.value : x,
                            ),
                          })
                        }
                      />
                      <button
                        aria-label="Remove criterion"
                        onClick={() =>
                          set({ ...j, [k]: j[k].filter((_, n) => n !== i) })
                        }
                      >
                        <Trash2 />
                      </button>
                    </>
                  ) : (
                    s
                  )}
                </div>
              ))}
              {stage === 2 && (
                <button onClick={() => set({ ...j, [k]: [...j[k], ""] })}>
                  <Plus />
                  Add {k}
                </button>
              )}
            </div>
          ))}
        </>
      )}
      <hr />
      <div className="row">
        {stage > 0 && (!initial || stage === 3) && (
          <button onClick={() => next(stage - 1)}>Back</button>
        )}
        <button
          className="primary"
          disabled={!j.title.trim() || !j.description.trim()}
          onClick={() =>
            run(
              async () => {
                if (stage === 3)
                  return done(
                    await api("job", { ...j, id: j.id || undefined }),
                  );
                if (stage < 2) {
                  const a = answers.join("\n"),
                    d =
                      stage === 1 && !a
                        ? j
                        : await api("draft", {
                            description: j.description,
                            answers: a,
                          });
                  set({
                    ...j,
                    ...d,
                    answers: answers
                      .map((a, i) => (a ? qs[i] + " " + a : ""))
                      .filter(Boolean)
                      .join(" • "),
                  });
                  if (!stage) {
                    ask(d.questions);
                    if (!d.questions.length) return next(2);
                  }
                }
                next(stage + 1);
              },
              stage === 3
                ? "Opening saved • scores updated"
                : "Ready for review",
            )
          }
        >
          {
            [
              "Extract requirements",
              "Review requirements",
              "Continue",
              initial ? "Save & re-evaluate" : "Confirm & save",
            ][stage]
          }
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}
function Upload({
  job,
  picker,
  refresh,
}: {
  job: Job;
  picker: React.ReactNode;
  refresh: () => void;
}) {
  const [files, set] = useState<
      { file: File; status: string; done?: boolean }[]
    >([]),
    [working, start] = useState(false);
  function add(list: FileList | null) {
    if (!working)
      set([
        ...files,
        ...Array.from(list || [], (file) => ({
          file,
          status:
            /\.(pdf|docx|txt)$/i.test(file.name) && file.size <= 10000000
              ? "Ready"
              : "Invalid format or size",
        })),
      ]);
  }
  return (
    <section>
      <h2>
        Screen against{" "}
        <fieldset disabled={working || files.length > 0}>{picker}</fieldset>
      </h2>
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          add(e.dataTransfer.files);
        }}
      >
        <CloudUpload />
        Drop resumes here or browse files
        <p>PDF, DOCX or TXT • up to 10 MB each</p>
        <input
          disabled={working}
          type="file"
          multiple
          accept=".pdf,.docx,.txt"
          onChange={(e) => add(e.target.files)}
        />
      </label>
      {files.length > 0 && (
        <>
          <progress
            max={files.length}
            value={
              files.filter((f) => f.done || f.status.startsWith("Error")).length
            }
          />
          {files.map((f, i) => (
            <div className="row" key={i}>
              {f.file.name}
              <span className={f.done ? "Met" : "warn"}>{f.status}</span>
            </div>
          ))}
        </>
      )}
      <div className="row">
        <button
          disabled={
            working ||
            !files.some((f) => !f.done && !f.status.startsWith("Invalid"))
          }
          className="primary"
          onClick={async () => {
            start(true);
            for (const item of files.filter(
              (f) => !f.done && !f.status.startsWith("Invalid"),
            )) {
              const body = new FormData();
              body.append("job", job.id);
              body.append("file", item.file);
              item.status = "Processing…";
              set([...files]);
              try {
                item.status = (await api("upload", body)).message;
                item.done = true;
              } catch (e) {
                item.status = String(e);
              }
              set([...files]);
            }
            start(false);
            refresh();
          }}
        >
          {files.some((f) => f.status.startsWith("Error"))
            ? "Retry failed"
            : "Start screening"}
        </button>
        <button disabled={working} onClick={() => set([])}>
          Clear queue
        </button>
        <Link to="/results">
          View results <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
type Review = (ids: string[], patch: object) => void;
function tally(p: Person, k: string) {
  const items = p.findings.filter((f) => f.priority === k);
  return items.filter((f) => f.status === "Met").length + "/" + items.length;
}
function download(rows: Person[]) {
  const csv = [
    [
      "Rank",
      "Name",
      "Score",
      "Years",
      "Skills",
      "Mandatory",
      "Preferred",
      "Status",
      "Notes",
      "Findings",
    ],
    ...rows.map((p) => [
      p.rank,
      p.name,
      p.score,
      p.years,
      p.skills.join(", "),
      tally(p, "mandatory"),
      tally(p, "preferred"),
      p.status,
      p.notes,
      p.findings.map((f) => f.key + " — " + f.status).join("; "),
    ]),
  ]
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v ?? "")
              .replace(/^\s*[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "screening.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Results({
  people,
  job,
  picker,
  size,
  review,
  initialStatus,
}: {
  initialStatus: string;
  people: Person[];
  job: Job;
  picker: React.ReactNode;
  size: number;
  review: Review;
}) {
  const [ids, set] = useState<string[]>([]),
    [compare, show] = useState(false),
    [page, num] = useState(0),
    [term, search] = useState(""),
    [skill, filter] = useState(""),
    [status, change] = useState(initialStatus),
    [min, low] = useState(""),
    [max, high] = useState(""),
    [yrs, years] = useState(""),
    [focus, setFocus] = useState("All applications"),
    [sort, order] = useState("Score");
  const checks: Record<string, (p: Person) => boolean> = {
    "All applications": () => true,
    "Java + Spring": (p) =>
      /\bJava\b/i.test(p.text) && /\bSpring\b/i.test(p.text),
    "Copied keywords": (p) =>
      p.flags.some((f) => f.includes("keywords copied")),
    "Possible duplicates": (p) =>
      p.flags.some((f) => f.includes("Duplicate contact")),
    "Missing CV": (p) => p.flags.includes("missing cv"),
    "Related experience": (p) =>
      p.findings.some((f) => f.reason.startsWith("Related technology")),
  };
  const rows = people
    .filter(
      (p) =>
        checks[focus](p) &&
        p.name.toLowerCase().includes(term.toLowerCase()) &&
        p.skills.join(" ").toLowerCase().includes(skill.toLowerCase()) &&
        (!status || p.status === status) &&
        p.score >= +min &&
        p.score <= +(max || 100) &&
        (!yrs || (p.years ?? -1) >= +yrs),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Experience"
          ? (b.years ?? -1) - (a.years ?? -1)
          : sort === "Lowest score"
            ? a.score - b.score
            : a.rank - b.rank,
    );
  const n = Math.min(page, Math.max(0, Math.ceil(rows.length / size) - 1));
  const chosen = people.filter((p) => ids.includes(p.id));
  if (compare)
    return (
      <>
        <button onClick={() => show(false)}>← Back to results</button>
        <div className="compare">
          {chosen.map((p) => (
            <section key={p.id}>
              <Name p={p} />
              <Evidence p={p} />
            </section>
          ))}
        </div>
      </>
    );
  return (
    <section>
      <h2>
        {picker}
        <Link to={"/edit/" + job.id}>Edit requirements</Link>
        <button onClick={() => download(rows)}>
          <Download /> Export CSV
        </button>
      </h2>
      {job.id === "mountain612" && (
        <div className="batch">
          <p>
            {people.length} submissions ·{" "}
            {new Set(people.map((p) => p.contact || p.id)).size} candidate
            groups · Select a view to inspect the evidence
          </p>
          <div className="filters">
            {Object.entries(checks).map(([label, fn]) => (
              <button
                key={label}
                aria-pressed={focus === label}
                className={focus === label ? "active" : ""}
                onClick={() => {
                  setFocus(label);
                  num(0);
                }}
              >
                {label} · {people.filter(fn).length}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="filters" onChange={() => num(0)}>
        <Search />
        <input
          placeholder="Search candidates"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <input
          placeholder="Skill"
          value={skill}
          onChange={(e) => filter(e.target.value)}
        />
        <input
          type="number"
          placeholder="Min %"
          value={min}
          onChange={(e) => low(e.target.value)}
        />
        <input
          type="number"
          placeholder="Max %"
          value={max}
          onChange={(e) => high(e.target.value)}
        />
        <input
          type="number"
          placeholder="Min yrs"
          value={yrs}
          onChange={(e) => years(e.target.value)}
        />
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">All statuses</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          {["Score", "Lowest score", "Experience", "Name"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="row">
        <small>
          {rows.length} results • {ids.length} selected
        </small>
        <button
          disabled={ids.length < 2 || ids.length > 4}
          onClick={() => show(true)}
        >
          <Scale /> Compare 2–4
        </button>
        {ids.length > 0 && (
          <>
            <button
              onClick={() => {
                review(ids, { status: "Shortlisted" });
                set([]);
              }}
            >
              Shortlist
            </button>
            <button
              onClick={() => {
                review(ids, { status: "Reviewed" });
                set([]);
              }}
            >
              Mark reviewed
            </button>
            <button onClick={() => set([])}>Clear</button>
          </>
        )}
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Select",
                "#",
                "Candidate",
                "Years",
                "Key skills",
                "Match",
                "Required",
                "Preferred",
                "Review",
                "",
              ].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(n * size, n * size + size).map((p) => (
              <tr key={p.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={p.name}
                    checked={ids.includes(p.id)}
                    onChange={(e) =>
                      set(
                        e.target.checked
                          ? [...ids, p.id]
                          : ids.filter((i) => i !== p.id),
                      )
                    }
                  />
                </td>
                <td>{p.rank}</td>
                <td>
                  <Name p={p} />
                  {p.flags.length > 0 && (
                    <small className="warn" title={p.flags.join(", ")}>
                      {p.flags[0]}
                    </small>
                  )}
                </td>
                <td>{p.years ?? "—"}</td>
                <td>{p.skills.slice(0, 3).join(" · ") || "—"}</td>
                <td>
                  <Score p={p} />
                  {p.previous && (
                    <small>
                      Was #{p.previous.rank} · {p.previous.score}%
                    </small>
                  )}
                </td>
                <td>{tally(p, "mandatory")}</td>
                <td>{tally(p, "preferred")}</td>
                <td>
                  <Status p={p} />
                </td>
                <td>
                  <Link to={"/person/" + p.id}>
                    View <ChevronRight />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p>
          No matches. Adjust filters or <Link to="/upload">upload resumes</Link>
          .
        </p>
      )}
      <div className="row">
        <button disabled={!n} onClick={() => num(n - 1)}>
          Previous
        </button>
        Page {n + 1}
        <button
          disabled={(n + 1) * size >= rows.length}
          onClick={() => num(n + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}
function Evidence({ p }: { p: Person }) {
  return (
    <>
      <h3>Evidence coverage • #{p.rank}</h3>
      <Score p={p} />
      <p>
        {p.years ?? "Unknown"} years • {p.skills.join(", ")}
      </p>
      {p.previous && (
        <p>
          Previously #{p.previous.rank} at {p.previous.score}% based on{" "}
          {p.previous.criteria.join(", ")}. {p.previous.changes?.join(" • ")}.
          Rankings use the updated weighted totals for everyone.
        </p>
      )}
      {p.flags.map((f) => (
        <p key={f} className="warn">
          {f}
        </p>
      ))}
      {p.findings.map((f) => (
        <article key={f.key}>
          <small>
            {f.priority} • {f.earned}/{f.weight} pts
          </small>
          <div className="row">
            <strong>{f.key}</strong>
            <strong className={"warn " + f.status}>{f.status}</strong>
          </div>
          {f.evidenceType && (
            <small>
              {[f.evidenceType, f.source].filter(Boolean).join(" • ")}
            </small>
          )}
          <p>{f.reason}</p>
          {f.quote && (
            <blockquote style={{ whiteSpace: "pre-wrap" }}>
              {f.quote}
            </blockquote>
          )}
          {f.counterQuote && (
            <blockquote style={{ whiteSpace: "pre-wrap" }}>
              {f.counterQuote}
            </blockquote>
          )}
        </article>
      ))}
      {(
        [
          "strengths",
          "projects",
          "history",
          "education",
          "certifications",
        ] as const
      ).map((k) => (
        <div key={k}>
          <h3>{k === "history" ? "Employment history" : k}</h3>
          {p[k].length ? (
            p[k].map((v, i) => (
              <blockquote className={k === "history" ? "timeline" : ""} key={i}>
                {v}
              </blockquote>
            ))
          ) : (
            <p>No evidence extracted</p>
          )}
        </div>
      ))}
      <h3>Interview questions</h3>
      {[
        ...p.interview,
        ...p.findings
          .filter((f) => f.status !== "Met")
          .map(
            (f) => "What experience can you share related to " + f.key + "?",
          ),
        p.findings.length
          ? "Which project best demonstrates your work with " +
            p.findings[0].key +
            "?"
          : "Which project best demonstrates your relevant work?",
      ].map((q, i) => (
        <p key={i}>{q}</p>
      ))}
    </>
  );
}
function Detail({ p, review }: { p: Person; review: Review }) {
  const [notes, set] = useState(p.notes);
  return (
    <>
      <div className="row">
        <Status p={p} />
        <button onClick={() => review([p.id], { status: "Reviewed" })}>
          <Check />
          Mark reviewed
        </button>
        <button
          className="primary"
          onClick={() =>
            review([p.id], {
              status: p.status === "Shortlisted" ? "Pending" : "Shortlisted",
            })
          }
        >
          <Bookmark />
          {p.status === "Shortlisted" ? "Remove from shortlist" : "Shortlist"}
        </button>
      </div>
      <div className="split">
        <section>
          <Evidence p={p} />
        </section>
        <div>
          <section>
            <h2>Recruiter notes</h2>
            <textarea
              aria-label="Recruiter notes"
              value={notes}
              onChange={(e) => set(e.target.value)}
            />
            <button onClick={() => review([p.id], { notes })}>
              Save notes
            </button>
          </section>
          <section>
            <h2>
              <FileText /> Resume
              <a target="_blank" rel="noreferrer" href={"/api/file/" + p.id}>
                Open original
              </a>
            </h2>
            {p.ext === ".pdf" && (
              <iframe title="Original resume" src={"/api/file/" + p.id} />
            )}
            <pre>{p.text}</pre>
          </section>
        </div>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={qc}>
    <HashRouter>
      <App />
    </HashRouter>
  </QueryClientProvider>,
);

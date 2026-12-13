const skills =
  "Java|Spring Boot|Spring|Kotlin|Go|Postgres|PostgreSQL|SQL|Kafka|Python|Redis|Docker|AWS|Azure|GCP|React|JavaScript|TypeScript|Node.js|Node|Vue|Angular|Figma|CSS|HTML|Excel|Tableau|Power BI|Pandas|Salesforce|CRM|Rust|Django|FastAPI|MongoDB|Kubernetes|RabbitMQ|Pulsar|Podman|Flask|Terraform|Jenkins|K8s|Git|Linux|B.Tech|Bachelor|Master|PhD|REST|GraphQL|C++|C#|Spark|dbt|Airflow|MySQL".split(
    "|",
  );
const aliases = [
  ["Postgres", "PostgreSQL"],
  ["Go", "Golang"],
  ["Kubernetes", "K8s"],
  ["JavaScript", "JS"],
  ["TypeScript", "TS"],
  ["AWS", "Amazon Web Services"],
  ["GCP", "Google Cloud Platform", "Google Cloud"],
  ["Node.js", "NodeJS", "Node"],
  ["React", "ReactJS", "React.js"],
  [
    "REST APIs",
    "REST API",
    "RESTful APIs",
    "RESTful API",
    "REST API development",
    "RESTful API development",
  ],
  ["OOP", "OOPS", "Object-Oriented Programming", "Object Oriented Programming"],
  ["DSA", "Data Structures and Algorithms", "Data Structures & Algorithms"],
  ["Express", "Express.js", "ExpressJS"],
  ["Scikit-learn", "scikit learn", "sklearn"],
  ["CI/CD", "continuous integration and delivery"],
  ["Machine Learning", "ML"],
  ["Natural language processing", "NLP"],
];
const groups = [
  ["Kafka", "RabbitMQ", "Pulsar", "SQS", "Pub/Sub"],
  ["Docker", "Podman", "containerd"],
  ["Kubernetes", "OpenShift", "ECS"],
  ["Django", "FastAPI", "Flask"],
  ["Spring Boot", "Quarkus", "Micronaut"],
  ["Jenkins", "GitHub Actions", "GitLab CI", "CircleCI"],
  ["REST APIs", "GraphQL", "gRPC"],
  ["Terraform", "Pulumi", "CloudFormation"],
  ["MongoDB", "DynamoDB", "Cassandra"],
  ["Pandas", "Polars", "Spark"],
  ["C#", "Java", "Go", "Rust"],
  ["Salesforce", "HubSpot", "Zoho CRM"],
  ["Java", "Kotlin", "Scala"],
  ["Postgres", "PostgreSQL", "SQL", "MySQL"],
  ["React", "Vue", "Angular"],
  ["JavaScript", "TypeScript"],
  ["AWS", "Azure", "GCP"],
  ["Tableau", "Power BI"],
  ["Spring", "Spring Boot"],
];

const families = new Map();
for (const family of aliases)
  for (const name of family) families.set(name.toLowerCase(), family);

function synonyms(key) {
  return families.get(key.toLowerCase()) ?? [key];
}
export function canonical(key) {
  return synonyms(key.trim())[0];
}

const vocabulary = [
  ...new Set([...skills, ...aliases.map((a) => a[0])].map(canonical)),
];
const escape = (s) => s.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
function pattern(key) {
  const value = escape(key)
    .replace(/ +/g, "\\s+")
    .replace(/[-‐‑–]/g, "[-‐‑–]\\s*");
  return new RegExp(
    (/^js$/i.test(key) ? "(?<!\\.)" : "") +
      "(?<![\\p{L}\\p{N}_])" +
      value +
      "(?![\\p{L}\\p{N}_])",
    "iu",
  );
}
const known = new Map(
  [...new Set([...skills, ...aliases.flat(), ...groups.flat()])].map((k) => [
    k,
    pattern(k),
  ]),
);
export const has = (text, key) => (known.get(key) ?? pattern(key)).test(text);

const action =
  /\b(owned|used|built|scaled|delivered|designed|maintained|implemented|developed|deployed|managed|created|led|migrated|optimized|shipped|using|worked|building|trained|applied|integrated|programmed|wrote|tested|refactored|automated|developing|implementing)\b/i;
const listLabel =
  /^(?:(?:technical|core|key|programming)\s+)?(?:skills?|technologies|languages|frameworks|tools|tech stack|stack)\b/i;
const projectLabel = /^(?:(?:personal|academic|selected)\s+)?projects?\b/i;
const workLabel =
  /^(?:(?:professional|work|relevant|industry)\s+)?(?:experience|employment|work history|internships?)\b/i;
const negation =
  /\b(?:no|never|without|lack(?:s|ing)?(?: of)?|not(?! only\b)|haven't|hasn't|didn't|cannot|can't|unfamiliar with)\b/i;

// Score the clause containing the mention, not a different skill's negation.
function negative(text, index, length) {
  const prefix = text
    .slice(0, index)
    .split(/[;!?]|\.(?=\s)|\b(?:but|however|yet|instead)\b/i)
    .at(-1);
  const tail = text.slice(index + length);
  if (
    /^\s*(?:[-:–]\s*)?(?:(?:is|was)\s+)?(?:not (?:used|known|supported)|no experience|never used)\b/i.test(
      tail,
    )
  )
    return true;
  const before = prefix
    .split(
      /,\s*(?=(?:i\s+)?(?:built|used|developed|implemented|worked|trained|applied)\b)/i,
    )
    .at(-1);
  return negation.test(before);
}

function mention(text, choices, excludeNegative = false) {
  for (const name of choices) {
    const re = known.get(name) ?? pattern(name);
    if (!re.test(text)) continue;
    for (const match of text.matchAll(new RegExp(re, "giu"))) {
      if (
        /^js$/i.test(name) &&
        /(?:node|react|express)\.\s*$/i.test(text.slice(0, match.index))
      )
        continue;
      if (
        /^React$/i.test(name) &&
        /^\s+native\b/i.test(text.slice(match.index + match[0].length))
      )
        continue;
      // Let the full alias carry any trailing negation, e.g. "React.js not used".
      if (
        /^(?:react|node|express)$/i.test(name) &&
        /^\.js\b/i.test(text.slice(match.index + match[0].length))
      )
        continue;
      // Common English uses must not become framework evidence.
      const before = text.slice(0, match.index);
      const after = text.slice(match.index + match[0].length);
      if (
        /^node$/i.test(name) &&
        (/\b(tree|graph|cluster|linked list|leaf|root|child|parent|worker)\s+$/i.test(
          before,
        ) ||
          /^\s+(?:in (?:a|the) (?:tree|graph)|of (?:a|the) tree)\b/i.test(
            after,
          ))
      )
        continue;
      if (/^react$/i.test(name) && /^\s+to\b/i.test(after)) continue;
      if (
        /^express$/i.test(name) &&
        (/\bto\s+$/i.test(before) ||
          /^\s+(?:delivery|shipping|interest|checkout)\b/i.test(after))
      )
        continue;
      const negated = negative(text, match.index, match[0].length);
      if (!negated || !excludeNegative) return { name, negated };
    }
  }
}

export function scan(text) {
  return vocabulary.filter((k) => {
    if (k === "Spring" && has(text, "Spring Boot")) return false;
    if (k === "REST" && mention(text, synonyms("REST APIs"))) return false;
    return !!mention(text, synonyms(k), true);
  });
}

// Match normalized content, retaining the exact original text for display.
export function passages(lines) {
  let section = "";
  return lines.map((quote) => {
    const text = quote
      .trim()
      .replace(
        /(\p{L})-\s*\n\s*(?=\p{Ll})/gu,
        (fragment, letter, offset, original) =>
          /(?:scikit|object)$/i.test(original.slice(0, offset + 1))
            ? letter + "-"
            : letter,
      )
      .replace(/([.-])\s*\n\s*/g, "$1")
      .replace(/\s+/g, " ");
    if (listLabel.test(text)) section = "list";
    else if (projectLabel.test(text)) section = "project";
    else if (workLabel.test(text)) section = "work";
    else if (/^(education|certifications?|summary)\b/i.test(text)) section = "";
    const work = action.test(text) && !listLabel.test(text);
    const list =
      !work &&
      !/\b(?:proficient|experience|familiar|knowledge|certified|expertise|specialize|skilled)\b/i.test(
        text,
      ) &&
      (section === "list" ||
        (/[,|•]/.test(text) && scan(text).length >= 2) ||
        scan(text).length >= 3);
    const project = section === "project" || /\bproject\b/i.test(text);
    const kind = work
      ? project
        ? "project"
        : section === "work"
          ? "work"
          : "implementation"
      : list
        ? "list"
        : "statement";
    return { quote, text, kind, work };
  });
}

const inferred = new Map([
  ["REST APIs", /\b(?:GET|POST|PUT|DELETE|PATCH)\s+\/[\w-]+/i],
  [
    "Machine Learning",
    /\b(?:trained|fitted)\s+(?:an?\s+)?(?:classifier|regression model|neural network)\b/i,
  ],
  ["OOP", /\b(?:inheritance|polymorphism|encapsulation)\b/i],
]);

function options(key) {
  if (families.has(key.toLowerCase()) || key === "Pub/Sub") return [key];
  return key.split(/\s*\/\s*/).filter(Boolean);
}

export function skillFinding(key, sources) {
  const names = options(key).flatMap(synonyms);
  const related = groups
    .filter((group) =>
      group.some((k) =>
        names.some(
          (n) => canonical(n).toLowerCase() === canonical(k).toLowerCase(),
        ),
      ),
    )
    .flat()
    .flatMap(synonyms)
    .filter((k) => !names.includes(k));
  let best = {
    strength: 0,
    status: "Unknown",
    evidenceType: "unknown",
    reason: "No supporting statement",
  };
  let denial;
  for (const { text, quote, work, kind } of sources) {
    function select(strength, status, evidenceType, reason) {
      if (strength > best.strength)
        best = { strength, status, evidenceType, reason, quote, source: kind };
    }
    const direct = mention(text, names, true);
    if (direct) {
      if (kind === "list")
        select(3, "Partial", "partial", "List only • verify practical use");
      else
        select(
          kind === "work"
            ? 6
            : kind === "project" || kind === "implementation"
              ? 5
              : 4,
          "Met",
          "direct",
          kind === "work"
            ? "Demonstrated work"
            : kind === "project"
              ? "Project implementation"
              : kind === "implementation"
                ? "Implementation described"
                : "Explicit technical statement",
        );
    } else if (mention(text, names)) {
      denial ??= quote;
      select(3.5, "Unmet", "negative", "Explicit negative statement");
    } else if (work) {
      const transfer = mention(text, related, true);
      if (transfer)
        select(
          kind === "work" ? 2.5 : 2,
          "Partial",
          "transferable",
          "Related technology: " + transfer.name + " • verify transfer",
        );
      if (
        !negation.test(text) &&
        names.some((n) => inferred.get(canonical(n))?.test(text))
      )
        select(
          1,
          "Verify",
          "inferred",
          "Indirect indication only • confirm the named skill",
        );
    }
  }
  if (denial && best.evidenceType === "direct")
    return {
      status: "Verify",
      evidenceType: "conflicting",
      quote: best.quote,
      counterQuote: denial,
      reason: "Conflicting statements • verify practical use",
    };
  const { strength, ...finding } = best;
  return finding;
}

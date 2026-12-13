// Inclusive calendar months, matching pipeline.intake.experience.
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const stamp = String.raw`(?:(?:19|20)\d\d[-/](?:0?[1-9]|1[0-2])|(?:0?[1-9]|1[0-2])/(?:19|20)\d\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[ ,]+(?:19|20)\d\d)`;
const period = new RegExp(
  String.raw`\b(${stamp})\s*(?:to|through|[-–—])\s*(${stamp}|present|current|now)\b`,
  "gi",
);
function index(s, now) {
  if (/^(present|current|now)$/i.test(s)) return now;
  const year = Number(s.match(/(?:19|20)\d{2}/)[0]);
  const month = /^[a-z]/i.test(s)
    ? months.indexOf(s.slice(0, 3).toLowerCase()) + 1
    : Number(s.replace(String(year), "").replace(/\D/g, ""));
  return year * 12 + month - 1;
}
export function experience(lines, today = new Date(), mode = "include") {
  const now = today.getUTCFullYear() * 12 + today.getUTCMonth();
  const worked = new Set(),
    quotes = [],
    warnings = [];
  let outside = false,
    claimed = null,
    claim;
  let intern = false,
    internshipQuote;
  for (const line of lines) {
    const internship = /\bintern(?:ship)?s?\b/i.test(line);
    if (
      internship &&
      /\b(?:no|seeking|looking for|wanted|applying for|without|never)\b/i.test(
        line,
      )
    )
      continue;
    if (internship) {
      intern = true;
      outside = false;
    } else if (
      /\b(?:engineer|analyst|developer|full[- ]time|manager|employment|work experience|professional experience)\b/i.test(
        line,
      )
    ) {
      intern = false;
    }
    if (
      /^\s*(education|certifications?|personal projects|projects|training)\b/i.test(
        line,
      )
    )
      outside = true;
    if (
      /^\s*((professional|work|employment|career|relevant) )?(experience|history|employment)\b/i.test(
        line,
      )
    )
      outside = false;
    if (
      outside ||
      /\b(bachelor|degree|master's|b\.tech|school|sabbatical|break|gap|unemployed|notice period|parental leave)\b/i.test(
        line,
      )
    )
      continue;
    if (internship && !/^internships?:?$/i.test(line.trim()))
      internshipQuote ??= line;
    if ((mode === "exclude" && intern) || (mode === "only" && !intern))
      continue;
    const stated = line.match(
      /\b(\d{1,2}(?:\.\d+)?)\+?\s*(years?|yrs?|months?|mos?)\b/i,
    );
    if (
      stated &&
      !/\b(?:degree|course|warranty|contract term|notice|target|requires?|minimum|maximum|old)\b/i.test(
        line,
      ) &&
      !range.test(line) &&
      !/\b(?:no|never|without)\b/i.test(line)
    ) {
      const value = +stated[1] / (/^m/i.test(stated[2]) ? 12 : 1);
      if (claimed === null) {
        claimed = Number(value.toFixed(2));
        claim = line;
      }
    } else if (
      /^\s*(?:i am (?:a )?)?fresher\b|\bno (?:prior |professional |work )*experience[.!]?\s*$/i.test(
        line,
      ) &&
      claimed === null
    ) {
      claimed = 0;
      claim = line;
    }
    for (const m of line.matchAll(period)) {
      const a = index(m[1], now),
        b = index(m[2], now);
      if (b < a || b > now) {
        warnings.push("Verify reversed or future employment dates");
        continue;
      }
      for (let i = a; i <= b; i++) worked.add(i);
      quotes.push(line);
    }
  }
  if (
    worked.size &&
    claimed !== null &&
    Math.abs(worked.size - claimed * 12) > 6
  )
    warnings.push(
      "Verify " +
        claimed +
        " reported years against " +
        worked.size +
        " dated months",
    );
  return {
    internshipQuote,
    years: worked.size ? Number((worked.size / 12).toFixed(2)) : claimed,
    durationQuote: worked.size ? [...new Set(quotes)].join("\n") : claim,
    durationReason: worked.size
      ? worked.size + " distinct employment months • verify relevance"
      : "Reported years • verify relevance",
    warnings,
  };
}

// Keep both endpoints. A lower bound of zero is different from missing evidence.
const yearsUnit = String.raw`\s*(?:years?|yrs?)\b`;
const amount = String.raw`(\d{1,2}(?:\.\d+)?)`;
const range = new RegExp(
  String.raw`\b` +
    amount +
    String.raw`\s*(?:[-–—−]|to)\s*` +
    amount +
    yearsUnit,
  "i",
);
const bound = new RegExp(
  String.raw`\b` + amount + String.raw`\s*\+?` + yearsUnit,
  "i",
);
const upper =
  /\b(max(?:imum)?|up to|at most|no more than|not more than|within)\b|<=|≤/i;
const freshers =
  /\b(?:freshers?\s+(?:are\s+)?(?:eligible|welcome|allowed|can apply|accepted)|no (?:prior )?experience (?:is )?(?:needed|required))\b/i;

export function experienceRequirement(text) {
  const pair = range.exec(text);
  if (pair) {
    const min = Number(pair[1]),
      max = Number(pair[2]);
    return { min, max, label: min + "–" + max + " years" };
  }
  const match = bound.exec(text);
  if (match) {
    const value = Number(match[1]);
    const before = text
      .slice(0, match.index)
      .split(/[,;\n]/)
      .at(-1);
    const after = text.slice(match.index + match[0].length);
    if (
      upper.test(before) ||
      /^\s*(?:of experience\s*)?(?:max(?:imum)?|or less)\b/i.test(after)
    )
      return {
        min: 0,
        max: value,
        label: "Up to " + value + (value === 1 ? " year" : " years"),
      };
    const maximum = bound.exec(after);
    if (maximum && upper.test(after.slice(0, maximum.index)))
      return {
        min: value,
        max: +maximum[1],
        label: value + "–" + Number(maximum[1]) + " years",
      };
    return { min: value, max: Infinity, label: value + "+ years" };
  }
  if (freshers.test(text))
    return { min: 0, max: Infinity, label: "Freshers eligible" };
  if (
    /^(?:(?:prior|required) )?internship experience(?: required)?$/i.test(
      text.trim().replace(/[.!]$/, ""),
    )
  )
    return { internship: true, label: "Internship experience" };
}

export function internshipPolicy(...texts) {
  for (const text of texts) {
    if (!text) continue;
    if (
      /\b(?:exclude|excluding|without|do not count|no)\s+internships?\b|\binternships?(?: experience)?\s+(?:(?:is|are|do|will)\s+)?(?:not|excluded|does not|doesn't|don't)\b|\bfull[- ]time (?:work |professional )?experience only\b/i.test(
        text,
      )
    )
      return "exclude";
    if (/\b(?:only internships?|internship experience only)\b/i.test(text))
      return "only";
    if (
      /\b(?:include|including|count|accept|allow) internships?\b|\binternships?(?: experience)? (?:is |are |will be |can be |also )*(?:accepted|allowed|included|counts?|counted|eligible|valid|considered|welcome|required)\b/i.test(
        text,
      )
    )
      return "include";
  }
  return "exclude";
}

export function durationFinding(target, tenure) {
  const unknown = {
    status: "Unknown",
    evidenceType: "unknown",
    reason: "No supported duration",
  };
  if (target.internship)
    return tenure.internshipQuote
      ? {
          status: "Met",
          evidenceType: "direct",
          quote: tenure.internshipQuote,
          reason: "Internship reported • verify responsibilities",
        }
      : { ...unknown, reason: "No documented internship" };
  const { years, durationQuote: quote, durationReason } = tenure;
  if (!quote || years == null) return unknown;
  return {
    status:
      years < target.min
        ? "Below target"
        : years > target.max
          ? "Above target"
          : "Met",
    evidenceType: /distinct|dated|calculated/i.test(durationReason)
      ? "inferred"
      : "direct",
    reason:
      years +
      " years against " +
      target.label +
      " • " +
      (durationReason || "Reported duration"),
    quote,
  };
}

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
export function experience(lines, today = new Date()) {
  const now = today.getUTCFullYear() * 12 + today.getUTCMonth();
  const worked = new Set(),
    quotes = [],
    warnings = [];
  let outside = false,
    claimed = null,
    claim;
  for (const line of lines) {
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
    const stated = line.match(/\b(\d{1,2}(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/i);
    if (stated && claimed === null) {
      claimed = +stated[1];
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
    years: worked.size ? Number((worked.size / 12).toFixed(2)) : claimed,
    durationQuote: worked.size ? [...new Set(quotes)].join("\n") : claim,
    durationReason: worked.size
      ? worked.size + " distinct employment months • verify relevance"
      : "Reported years • verify relevance",
    warnings,
  };
}

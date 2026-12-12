import { z } from "zod";

const text = z.string().trim().min(1);
const profile = z.object({ id: text, evidence: text });
const checklist = z.object({
  role: text,
  criteria: z.array(z.object({
    id: text,
    requirement: text,
    kind: z.enum(["skill", "experience", "qualification"]),
    minimumYears: z.number().nonnegative().optional(),
    priority: z.enum(["mandatory", "preferred"]),
  })),
  unresolved: z.array(text),
  responsibilities: z.array(text),
  logistics: z.array(text),
});
const assessment = z.object({
  candidateId: text,
  findings: z.array(z.object({
    criterionId: text,
    status: z.enum(["met", "unmet", "unknown"]),
    quote: text.optional(),
    reason: text,
  })),
});

export const request = z.object({
  action: z.enum(["view", "draft", "confirm", "discard", "add", "evaluate"]),
  revision: z.number().int().nonnegative().optional(),
  checklist: checklist.optional(),
  profiles: z.array(profile).min(1).optional(),
  assessments: z.array(assessment).min(1).optional(),
});

type Checklist = z.infer<typeof checklist>;
type Assessment = z.infer<typeof assessment>;
export type Review = {
  revision: number;
  draft?: Checklist;
  active?: Checklist;
  profiles: z.infer<typeof profile>[];
  assessments: Assessment[];
};

function unique(ids: string[]) {
  const keys = ids.map(id => id.trim().toLowerCase());
  if (new Set(keys).size !== keys.length) throw Error("Duplicate ID or requirement");
}

export function update(state: Review, input: z.infer<typeof request>): Review {
  if (input.action === "view") return state;
  if (input.revision !== state.revision) throw Error("Use view to get the latest revision");
  const next = { ...state, revision: state.revision + 1 };
  switch (input.action) {
    case "draft": {
      if (!input.checklist) throw Error("Supply the complete checklist");
      unique(input.checklist.criteria.map(c => c.id));
      unique(input.checklist.criteria.map(c => c.requirement));
      return { ...next, draft: input.checklist };
    }
    case "discard":
      delete next.draft;
      return next;
    case "confirm":
      if (!state.draft) throw Error("No draft to confirm");
      delete next.draft;
      return { ...next, active: state.draft, assessments: [] };
    case "add": {
      if (!input.profiles) throw Error("Supply profiles");
      const profiles = [...state.profiles, ...input.profiles];
      unique(profiles.map(p => p.id));
      return { ...next, profiles };
    }
    case "evaluate": {
      if (!state.active?.criteria.length || state.draft) throw Error("Confirm a nonempty checklist first");
      if (!input.assessments) throw Error("Supply assessments");
      const results = new Map(state.assessments.map(a => [a.candidateId, a]));
      unique(input.assessments.map(a => a.candidateId));
      for (const a of input.assessments) {
        const p = state.profiles.find(p => p.id === a.candidateId);
        if (!p) throw Error("Add the profile first");
        const ids = new Set(a.findings.map(f => f.criterionId));
        if (a.findings.length !== state.active.criteria.length ||
            state.active.criteria.some(c => !ids.has(c.id))) {
          throw Error("Assess every confirmed criterion exactly once");
        }
        for (const f of a.findings) {
          if (f.quote ? !p.evidence.includes(f.quote) : f.status !== "unknown") {
            throw Error("Supply exact profile quotes for supported findings or mark unknown");
          }
        }
        results.set(p.id, a);
      }
      return { ...next, assessments: [...results.values()] };
    }
  }
}

export function report(state: Review) {
  const criteria = state.active?.criteria ?? [];
  const pending = state.profiles.filter(p => !state.assessments.some(a => a.candidateId === p.id));
  const rows = state.assessments.map(a => {
    const breakdown = criteria.map(c => {
      const f = a.findings.find(f => f.criterionId === c.id)!;
      const weight = c.priority === "mandatory" ? 3 : 1;
      return { ...c, ...f, weight, earned: f.status === "met" ? weight : 0 };
    });
    const total = breakdown.reduce((sum, b) => sum + b.weight, 0);
    const earned = breakdown.reduce((sum, b) => sum + b.earned, 0);
    const mandatoryGaps = breakdown.filter(b => b.priority === "mandatory" && b.status !== "met")
      .map(b => ({ id: b.id, status: b.status }));
    return { candidateId: a.candidateId, earned, total, score: Math.round(100 * earned / total),
      mandatoryGaps, breakdown };
  }).sort((a, b) => b.earned - a.earned);
  let rank = 0;
  const ranking = pending.length || state.draft ? [] : rows.map((row, index) => {
    if (rows[index - 1]?.earned !== row.earned) rank = index + 1;
    return { rank, ...row };
  });
  return { revision: state.revision, active: state.active, draft: state.draft,
    profiles: state.profiles, pending: pending.map(p => p.id), ranking };
}

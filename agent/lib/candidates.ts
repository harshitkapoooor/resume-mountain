import candidates from "../data/candidates.json" with { type: "json" };

export function getCandidate(id: string) {
  return candidates.find(candidate => candidate.id === id) ?? null;
}

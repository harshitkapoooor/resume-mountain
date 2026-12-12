import { defineTool } from "eve/tools";
import { listCandidates } from "../lib/candidates.ts";
import { page, paging, safely, summary } from "../lib/candidate-tools.ts";

export default defineTool({
  description: "List review groups in dataset order. Zero-based offset, default 20, maximum 50. Use get_candidate for evidence.",
  inputSchema: paging,
  execute(input) {
    return safely(() => {
      const batch = page(listCandidates(), input);
      return { ...batch, results: batch.results.map(summary) };
    });
  },
});

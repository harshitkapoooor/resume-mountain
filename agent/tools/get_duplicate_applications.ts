import { defineTool } from "eve/tools";
import { getDuplicateApplications } from "../lib/candidates.ts";
import { claim, page, paging, safely, summary } from "../lib/candidate-tools.ts";

export default defineTool({
  description: "List possible duplicate groups and separate claims. Never resolve conflicts automatically. Continue long groups with get_candidate and nextVersionOffset.",
  inputSchema: paging,
  execute(input) {
    return safely(() => {
      const batch = page(getDuplicateApplications(), input);
      return { ...batch, results: batch.results.map(group => {
        const versions = page(group.versions, { limit: 10 });
        return { ...summary(group), versions: versions.results.map(claim),
          nextVersionOffset: versions.nextOffset };
      }) };
    });
  },
});

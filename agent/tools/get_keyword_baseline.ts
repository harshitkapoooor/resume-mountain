import { defineTool } from "eve/tools";
import { getKeywordBaseline } from "../lib/candidates.ts";
import { page, paging, publicId, safely } from "../lib/candidate-tools.ts";

export default defineTool({
  description: "Compare literal Java AND Spring mentions and exact demo job phrase copies. This is a text baseline only.",
  inputSchema: paging,
  execute(input) {
    return safely(() => {
      const { results, ...totals } = getKeywordBaseline();
      const batch = page(results, input);
      return { ...batch, ...totals,
        rule: { terms: ["Java", "Spring"], operator: "AND", wholeWords: true,
          caseSensitive: false, source: "resume", offsets: "Zero-based UTF-16 indices. -1 means absent." },
        limitations: ["Mentions may be negated or copied.", "Comparable languages may be missed.",
          "An exact phrase match does not establish intent or experience."],
        results: batch.results.map(row => ({
          ...row, id: publicId(row.id), groupId: publicId(row.groupId),
        })) };
    });
  },
});

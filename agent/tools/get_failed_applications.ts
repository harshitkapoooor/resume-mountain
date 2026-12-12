import { defineTool } from "eve/tools";
import { getFailedApplications } from "../lib/candidates.ts";
import { page, paging, processingFailure, safely } from "../lib/candidate-tools.ts";

export default defineTool({
  description: "List latest intake failures with safe row references and recovery suggestions. PDF review flags on imported rows are separate.",
  inputSchema: paging,
  execute(input) {
    return safely(() => {
      const batch = page(getFailedApplications(), input);
      return { ...batch, results: batch.results.map(({ failure, row, reason }) => ({
        failure, row, processingFlags: [processingFailure],
        ...(reason === "PDF extraction failed"
          ? { category: "pdf", recovery: "Check Poppler and request a readable PDF or text. Retry intake." }
          : reason === "invalid expectedLpa"
            ? { category: "salary", recovery: "Provide numeric LPA or leave it blank. Retry intake." }
            : { category: "input", recovery: "Review the input format and row privately. Correct and retry." }),
      })) };
    });
  },
});

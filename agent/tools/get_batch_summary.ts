import { defineTool } from "eve/tools";
import { z } from "zod";
import { getProcessingStatistics } from "../lib/candidates.ts";
import { safely } from "../lib/candidate-tools.ts";

export default defineTool({
  description: "Count submissions, review groups, additional submissions, missing CVs, PDF review flags, literal matches and latest intake failures. Issue counts are by group and can overlap.",
  inputSchema: z.strictObject({}),
  execute() {
    return safely(() => ({
      dataset: process.env.RESUME_RECORDS ? "custom" : process.env.RESUME_DATASET || "sample",
      ...getProcessingStatistics(),
    }));
  },
});

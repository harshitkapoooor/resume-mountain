import { defineTool } from "eve/tools";
import { z } from "zod";
import { getMissingInformation, missingFields } from "../lib/candidates.ts";
import { page, paging, publicId, safely } from "../lib/candidate-tools.ts";

export default defineTool({
  description: "List applications needing additional information. For a general request call once with {} and show the returned IDs, gaps, submission total and nextOffset. Do not enumerate filters. Only when a specific issue is requested set missing (cv for missing CVs, readable_pdf for damaged PDFs, applicationEvidence for no usable text), use limit 50 and show all matching IDs. Filtering precedes pagination. Unknown is never zero.",
  inputSchema: paging.extend({ missing: z.enum(missingFields).optional() }),
  execute(input) {
    return safely(() => {
      const rows = getMissingInformation({ missing: input.missing });
      const batch = page(rows, input);
      return { ...batch, filter: input.missing ?? null,
        totalGroups: new Set(rows.map(r => r.groupId)).size,
        results: batch.results.map(row => ({
          id: publicId(row.id), groupId: publicId(row.groupId),
          missing: input.missing ? [input.missing] : row.missing,
          sources: row.sources,
          manualReviewRequired: row.manualReviewRequired,
          ...(["cv", "readable_pdf"].includes(input.missing ?? "") &&
            { attachmentReferenced: row.attachmentReferenced }),
          ...(input.missing === "conflictingExperience" && {
            experienceClaimYears: row.experienceClaimYears,
            statedBackendExperienceMonths: row.statedBackendExperienceMonths,
          }),
        })) };
    });
  },
});

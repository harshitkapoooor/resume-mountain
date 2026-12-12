import { defineState } from "eve/context";
import { defineTool } from "eve/tools";
import { report, request, update, type Review } from "../lib/review";

const review = defineState("resume-mountain.review", (): Review => ({
  revision: 0, profiles: [], assessments: [],
}));

export default defineTool({
  description: "Manage one role per session. View first. Pass latest revision for each write. Draft the full extracted checklist, confirm only after recruiter approval, add original profiles, then evaluate pending IDs against all active criteria.",
  inputSchema: request,
  execute(input) {
    const parsed = request.parse(input);
    if (parsed.action !== "view") review.update(current => update(current, parsed));
    return report(review.get());
  },
});

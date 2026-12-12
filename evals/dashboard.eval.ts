import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description: "Recruiter checks the dashboard and challenges a skill match",
  async test(t) {
    const first = await t.send(
      "Use dashboard_review to list dashboard job titles. Include the exact Backend Engineer title.",
    );
    t.succeeded();
    t.calledTool("dashboard_review");
    t.check(first.reply, includes("Backend Engineer"));
    const next = await t.send(
      "Use dashboard_review again to show one actual Backend Engineer score with a supporting quote, then explain why Kotlin alone cannot confirm Java experience. Leave decisions to me.",
    );
    t.succeeded();
    t.calledTool("dashboard_review");
    t.check(next.reply, includes("Kotlin"));
    t.check(next.reply, includes("%"));
    const match = await t.send(
      "Check dashboard submission C002 using dashboard_review with candidate C002. Name the exact language and framework from the evidence and explain the transfer risk.",
    );
    t.succeeded();
    t.calledTool("dashboard_review");
    t.check(match.reply, includes("Kotlin"));
    t.check(match.reply, includes("Spring Boot"));
  },
});

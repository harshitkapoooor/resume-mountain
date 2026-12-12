import { chatgpt } from "eve/models/openai";

import { defineAgent } from "eve";

export default defineAgent({
  model: chatgpt("gpt-6-luna-fast"),
  reasoning: "low",
  // Restrict access to the authored candidate and job description tools.
  defaultTools: false,
});

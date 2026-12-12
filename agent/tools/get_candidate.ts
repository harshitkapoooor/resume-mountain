import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "Find a fictional application by candidate ID.",
  inputSchema: z.object({ id: z.string() }),

  async execute({ id }) {
    if (id.trim().toUpperCase() !== "P01") {
      return { found: false };
    }

    return {
      found: true,
      id: "P01",
      name: "Priya Menon",
      evidence: "Five years building backend services with Kotlin and Spring Boot.",
      serviceOwnership: "Unknown",
    };
  },
});
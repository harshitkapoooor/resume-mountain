import { execFile } from "node:child_process";
import { lstat, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { extractRawText } from "mammoth";

const run = promisify(execFile);

export default defineTool({
  description:
    "Read a .txt, .pdf, or .docx job description from the job-descriptions folder.",
  inputSchema: z.object({
    filename: z.string().trim().min(1),
  }),

  async execute({ filename }) {
    const extension = extname(filename).toLowerCase();

    if (
      /[\\/]/.test(filename) ||
      ![".txt", ".pdf", ".docx"].includes(extension)
    ) {
      return { error: "Give me a .txt, .pdf, or .docx filename." };
    }

    const path = join(process.cwd(), "job-descriptions", filename);
    const file = await lstat(path).catch(() => null);

    if (!file?.isFile()) {
      return { error: `I couldn't find ${filename} in job-descriptions.` };
    }

    if (file.size > 5 * 1024 * 1024) {
      return { error: "The file is over 5 MB. Use a smaller file or paste the JD." };
    }

    try {
      let content: string;

      if (extension === ".txt") {
        content = await readFile(path, "utf8");
      } else if (extension === ".docx") {
        const result = await extractRawText({ path });
        content = result.value;
      } else {
        const result = await run("pdftotext", [path, "-"], {
          timeout: 10_000,
        });
        content = result.stdout;
      }

      const text = content.trim();

      if (!text) {
        return {
          error: "No readable text was found. Paste the job description or try another file.",
        };
      }

      if (text.length > 30_000) {
        return { error: "The job description exceeds 30,000 characters. Paste the relevant sections." };
      }

      return { filename, text };
    } catch {
      return {
         error:
          extension === ".pdf"
            ? "Couldn't read the PDF. Check that pdftotext is installed, try another PDF, or paste the job description."
            : `Couldn't read "${filename}". Try opening it and saving a new copy, or paste the job description.`,
      };
    }
  },
});
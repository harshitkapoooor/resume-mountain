import { defineTool } from "eve/tools";
import { getFailedApplications } from "../lib/candidates.ts";
import { page, paging, processingFailure, safely } from "../lib/candidate-tools.ts";

const recovery = new Map([
  ["PDF extraction failed", ["pdf", "Check the PDF or request a fresh readable copy."]],
  ["invalid expectedLpa", ["salary", "Provide numeric LPA or leave it blank."]],
  ["password_protected", ["protected", "Request an authorized unlocked PDF."]],
  ["invalid_image", ["image", "Request a valid PNG or JPEG file."]],
  ["ocr_unavailable", ["ocr", "Install Tesseract and English language data."]],
  ["poppler_unavailable", ["pdf", "Install Poppler utilities."]],
  ["ocr_failed", ["ocr", "Request a clearer scan or a text document."]],
  ["ocr_timeout", ["timeout", "Retry OCR with smaller images or fewer pages."]],
  ["document_timeout", ["timeout", "Split the document and retry."]],
  ["oversized_document", ["size", "Reduce the file size, image resolution or page count."]],
  ["empty_document", ["empty", "Request a nonempty document."]],
  ["unsupported file format", ["format", "Provide PDF, PNG, JPEG, text, JSON or CSV."]],
]);

export default defineTool({
  description: "List latest intake failures with safe row references and recovery suggestions. Page review flags on imported rows are separate.",
  inputSchema: paging,
  execute(input) {
    return safely(() => {
      const batch = page(getFailedApplications(), input);
      return { ...batch, results: batch.results.map(({ failure, row, reason }) => {
        const [category, suggestion] = recovery.get(reason) ??
          ["input", "Review the input format and row privately. Correct and retry."];
        return { failure, row, processingFlags: [processingFailure], category, recovery: suggestion };
      }) };
    });
  },
});

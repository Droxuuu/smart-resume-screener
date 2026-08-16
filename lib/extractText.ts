import mammoth from "mammoth";

/**
 * Extracts plain text from an uploaded resume file (PDF, DOCX, or TXT).
 * Runs server-side only (uses Node buffers).
 */
export async function extractText(file: File): Promise<string> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const name = file.name.toLowerCase();

  if (name.endsWith(".pdf")) {
    // pdf-parse@2.x wraps pdfjs-dist, which touches DOMMatrix at module
    // *evaluation* time (not just when rendering) — so in a bare Node
    // serverless runtime (Vercel) that throws "DOMMatrix is not defined"
    // before we even get to parsing. Importing "pdf-parse/worker" first
    // sets up the polyfills pdfjs-dist expects; it must run before the
    // "pdf-parse" import below (import order matters here).
    await import("pdf-parse/worker");
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return result.text;
    } finally {
      await parser.destroy();
    }
  }

  if (name.endsWith(".docx")) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  if (name.endsWith(".txt") || name.endsWith(".md")) {
    return buffer.toString("utf-8");
  }

  // Fall back to treating unknown types as plain text.
  return buffer.toString("utf-8");
}

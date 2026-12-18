import type { PDFDocumentProxy } from "pdfjs-dist";

export interface PageContextWindowResult {
  startPage: number;
  endPage: number;
  text: string;
}

/**
 * Extract plain text for the current page +/- 1 page (never the whole book).
 */
export async function extractPageContextWindow(
  pdfDoc: PDFDocumentProxy,
  centerPage: number
): Promise<PageContextWindowResult> {
  const startPage = Math.max(1, centerPage - 1);
  const endPage = Math.min(pdfDoc.numPages, centerPage + 1);
  const sections: string[] = [];

  for (let p = startPage; p <= endPage; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    const parts: string[] = [];
    for (const item of content.items) {
      if ("str" in item && typeof item.str === "string") {
        parts.push(item.str);
        if ("hasEOL" in item && item.hasEOL) {
          parts.push("\n");
        } else {
          parts.push(" ");
        }
      }
    }
    const pageText = parts.join("").replace(/[ \t]+\n/g, "\n").trim();
    sections.push(`[Page ${p}]\n${pageText}`);
  }

  return {
    startPage,
    endPage,
    text: sections.join("\n\n"),
  };
}

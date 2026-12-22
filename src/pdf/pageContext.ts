import type { PDFDocumentProxy } from "pdfjs-dist";

export interface PageContextWindowResult {
  startPage: number;
  endPage: number;
  text: string;
}

const cache = new WeakMap<PDFDocumentProxy, Map<number, string>>();

/** Plain text of one page, remembered while the book is open. */
export async function pageText(pdfDoc: PDFDocumentProxy, pageNumber: number): Promise<string> {
  let pages = cache.get(pdfDoc);
  if (!pages) cache.set(pdfDoc, (pages = new Map()));
  const known = pages.get(pageNumber);
  if (known !== undefined) return known;

  const page = await pdfDoc.getPage(pageNumber);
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
  const text = parts.join("").replace(/[ \t]+\n/g, "\n").trim();
  pages.set(pageNumber, text);
  return text;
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
    sections.push(`[Page ${p}]\n${await pageText(pdfDoc, p)}`);
  }

  return {
    startPage,
    endPage,
    text: sections.join("\n\n"),
  };
}

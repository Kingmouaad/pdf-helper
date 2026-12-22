import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { resolveDest } from "./viewerUtils";

/** A clickable area of a page. Position and size are fractions of the page, so zoom is irrelevant. */
export interface PageLink {
  left: number;
  top: number;
  width: number;
  height: number;
  url?: string; // web or mail link (pdf.js only fills this for safe protocols)
  dest?: string | unknown[]; // a place in this book
  action?: string; // "NextPage", "PrevPage", "FirstPage", "LastPage"
}

export async function readLinks(page: PDFPageProxy): Promise<PageLink[]> {
  const viewport = page.getViewport({ scale: 1 });
  const annotations = await page.getAnnotations();
  return annotations
    .filter((a) => a.subtype === "Link" && (a.url || a.dest || a.action))
    .map((a) => {
      const [x1, y1] = viewport.convertToViewportPoint(a.rect[0], a.rect[1]);
      const [x2, y2] = viewport.convertToViewportPoint(a.rect[2], a.rect[3]);
      return {
        left: Math.min(x1, x2) / viewport.width,
        top: Math.min(y1, y2) / viewport.height,
        width: Math.abs(x2 - x1) / viewport.width,
        height: Math.abs(y2 - y1) / viewport.height,
        url: a.url,
        dest: a.dest ?? undefined,
        action: a.action,
      };
    });
}

export function linkAt(links: PageLink[], x: number, y: number): PageLink | undefined {
  return links.find(
    (l) => x >= l.left && x <= l.left + l.width && y >= l.top && y <= l.top + l.height
  );
}

/** Where an in-book link leads: page number, and how far down that page (0 to 1). */
export async function linkTarget(
  pdfDoc: PDFDocumentProxy,
  link: PageLink,
  fromPage: number
): Promise<{ page: number; offset: number } | null> {
  if (link.action) {
    const pages: Record<string, number> = {
      NextPage: fromPage + 1,
      PrevPage: fromPage - 1,
      FirstPage: 1,
      LastPage: pdfDoc.numPages,
    };
    return pages[link.action] ? { page: pages[link.action], offset: 0 } : null;
  }
  const dest = await resolveDest(pdfDoc, link.dest);
  if (!dest) return null;
  if (dest.top === null) return { page: dest.page, offset: 0 };
  const viewport = (await pdfDoc.getPage(dest.page)).getViewport({ scale: 1 });
  const [, y] = viewport.convertToViewportPoint(0, dest.top);
  return { page: dest.page, offset: Math.max(0, Math.min(y / viewport.height, 1)) };
}

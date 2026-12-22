import type { PDFDocumentProxy } from "pdfjs-dist";
import { CSS_UNITS } from "./pdfWorker";

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3.0;
export const ZOOM_STEP = 0.15;

export function clampPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || totalPages < 1) {
    return 1;
  }
  return Math.max(1, Math.min(Math.floor(page), totalPages));
}

export function clampZoom(scale: number): number {
  if (!Number.isFinite(scale)) {
    return 1.0;
  }
  return Math.round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, scale)) * 100) / 100;
}

export function computeFitWidthScale(
  containerWidth: number,
  pagePointWidth: number,
  horizontalPadding = 64
): number {
  if (containerWidth <= horizontalPadding || pagePointWidth <= 0) {
    return 1.0;
  }
  const availableCssWidth = containerWidth - horizontalPadding;
  const rawScale = availableCssWidth / (pagePointWidth * CSS_UNITS);
  return clampZoom(rawScale);
}

export interface PageRectSummary {
  pageNumber: number;
  top: number;
  height: number;
}

/**
 * Determine which page is currently most prominent in the scroll viewport.
 * Uses a reading line at 30% from the top of the viewport so advancing feels natural.
 */
export function findActivePageFromRects(
  pages: PageRectSummary[],
  viewportTop: number,
  viewportHeight: number
): number {
  if (pages.length === 0) {
    return 1;
  }

  const anchorY = viewportTop + viewportHeight * 0.3;
  let bestPage = pages[0].pageNumber;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const page of pages) {
    const bottom = page.top + page.height;
    if (anchorY >= page.top && anchorY <= bottom) {
      return page.pageNumber;
    }
    const distance =
      anchorY < page.top ? page.top - anchorY : anchorY - bottom;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestPage = page.pageNumber;
    }
  }

  return bestPage;
}

/**
 * Same result as findActivePageFromRects over every page, but binary-searches
 * the page under the reading line first, so it needs O(log n) layout reads
 * instead of one per page. Pages must be stacked in document order.
 */
export function findActivePage(
  totalPages: number,
  rectOf: (pageNumber: number) => PageRectSummary | null,
  viewportTop: number,
  viewportHeight: number
): number {
  const anchorY = viewportTop + viewportHeight * 0.3;
  let lo = 1;
  let hi = Math.max(1, totalPages);
  // Last page whose top edge is at or above the reading line.
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const rect = rectOf(mid);
    if (rect && rect.top <= anchorY) lo = mid;
    else hi = mid - 1;
  }
  const nearby = [rectOf(lo), lo < totalPages ? rectOf(lo + 1) : null].filter(
    (r): r is PageRectSummary => r !== null
  );
  return findActivePageFromRects(nearby, viewportTop, viewportHeight);
}

export interface OutlineNode {
  title: string;
  pageNumber: number | null;
  items: OutlineNode[];
}

type RawOutlineItem = {
  title: string;
  dest: string | unknown[] | null;
  items: RawOutlineItem[];
};

/** Where a PDF destination points: the page, and the height on it (PDF units) when it names one. */
export async function resolveDest(
  pdfDoc: PDFDocumentProxy,
  dest: string | unknown[] | null | undefined
): Promise<{ page: number; top: number | null } | null> {
  try {
    const d = typeof dest === "string" ? await pdfDoc.getDestination(dest) : dest;
    if (!Array.isArray(d) || d[0] == null) return null;
    const index =
      typeof d[0] === "number"
        ? d[0]
        : await pdfDoc.getPageIndex(d[0] as Parameters<PDFDocumentProxy["getPageIndex"]>[0]);
    const kind = (d[1] as { name?: string } | undefined)?.name;
    const top =
      kind === "XYZ" ? d[3] : kind === "FitH" || kind === "FitBH" ? d[2] : kind === "FitR" ? d[5] : null;
    return { page: index + 1, top: typeof top === "number" ? top : null };
  } catch {
    return null;
  }
}

export async function resolveOutline(
  pdfDoc: PDFDocumentProxy
): Promise<OutlineNode[]> {
  const rawOutline = (await pdfDoc.getOutline()) as RawOutlineItem[] | null;
  if (!rawOutline || rawOutline.length === 0) {
    return [];
  }

  const mapItems = async (items: RawOutlineItem[]): Promise<OutlineNode[]> => {
    return Promise.all(
      items.map(async (item) => ({
        title: item.title || "Untitled section",
        pageNumber: (await resolveDest(pdfDoc, item.dest))?.page ?? null,
        items: item.items?.length ? await mapItems(item.items) : [],
      }))
    );
  };

  return mapItems(rawOutline);
}

export interface ChapterSpan {
  /** Empty for front matter, or for the whole book when there is no usable outline. */
  title: string;
  start: number;
  end: number;
  node: OutlineNode | null;
}

/** Split pages 1..totalPages into chapters taken from the outline's top level. */
export function chapterSpans(outline: OutlineNode[], totalPages: number): ChapterSpan[] {
  let nodes = outline;
  // A single root (usually the book title) says nothing: use its children.
  while (nodes.length === 1 && nodes[0].items.length > 0) nodes = nodes[0].items;

  const spans: ChapterSpan[] = [];
  const sorted = nodes
    .filter((n) => n.pageNumber !== null && n.pageNumber >= 1 && n.pageNumber <= totalPages)
    .sort((a, b) => a.pageNumber! - b.pageNumber!);
  for (const node of sorted) {
    const start = node.pageNumber!;
    const prev = spans[spans.length - 1];
    if (prev?.start === start) continue;
    if (prev) prev.end = start - 1;
    spans.push({ title: node.title, start, end: totalPages, node });
  }

  const firstStart = spans[0]?.start ?? totalPages + 1;
  if (firstStart > 1) spans.unshift({ title: "", start: 1, end: firstStart - 1, node: null });
  return spans;
}

/** Up to `max` different pages, spread evenly over a chapter. */
export function checkPages({ start, end }: { start: number; end: number }, max: number): number[] {
  const length = end - start + 1;
  const n = Math.min(max, length);
  return Array.from({ length: n }, (_, i) => start + Math.floor(((i + 0.5) * length) / n));
}

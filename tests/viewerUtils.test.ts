import { describe, expect, it } from "vitest";
import {
  chapterSpans,
  clampPage,
  clampZoom,
  computeFitWidthScale,
  findActivePage,
  findActivePageFromRects,
} from "../src/pdf/viewerUtils";

describe("viewerUtils", () => {
  it("clamps pages and zoom levels", () => {
    expect(clampPage(0, 50)).toBe(1);
    expect(clampPage(99, 50)).toBe(50);
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampZoom(5)).toBe(3.0);
    expect(clampZoom(1.234)).toBe(1.23);
  });

  it("computes fit-width scale from container width", () => {
    // 612pt US Letter width at 96/72 CSS units = 816px at 1.0x
    const scale = computeFitWidthScale(816 + 64, 612, 64);
    expect(scale).toBe(1);
  });

  it("finds active page based on viewport reading anchor", () => {
    const pages = [
      { pageNumber: 1, top: 0, height: 1000 },
      { pageNumber: 2, top: 1018, height: 1000 },
      { pageNumber: 3, top: 2036, height: 1000 },
    ];
    expect(findActivePageFromRects(pages, 0, 800)).toBe(1);
    expect(findActivePageFromRects(pages, 900, 800)).toBe(2);
    expect(findActivePageFromRects(pages, 1900, 800)).toBe(3);
  });

  it("binary search matches the full scan with only O(log n) layout reads", () => {
    const total = 1000;
    const rects = Array.from({ length: total }, (_, i) => ({
      pageNumber: i + 1,
      top: i * 1016, // 1000px page + 16px gap
      height: 1000,
    }));
    let reads = 0;
    const rectOf = (n: number) => {
      reads++;
      return rects[n - 1] ?? null;
    };

    // Includes positions inside pages, inside gaps, and past both ends.
    for (const top of [-500, 0, 1, 1005, 1010, 123_456, 507_000, 1_015_999, 5_000_000]) {
      expect(findActivePage(total, rectOf, top, 800)).toBe(
        findActivePageFromRects(rects, top, 800)
      );
    }

    reads = 0;
    findActivePage(total, rectOf, 400_000, 800);
    expect(reads).toBeLessThanOrEqual(14); // ~log2(1000) + neighbours, not 1000
  });

  it("splits a book into chapters from the outline, with or without one", () => {
    const node = (title: string, pageNumber: number | null) => ({
      title,
      pageNumber,
      items: [],
    });
    const ranges = (spans: ReturnType<typeof chapterSpans>) =>
      spans.map((s) => [s.title, s.start, s.end]);

    expect(ranges(chapterSpans([], 40))).toEqual([["", 1, 40]]);
    expect(
      ranges(chapterSpans([node("B", 20), node("A", 5), node("dup", 20), node("x", null)], 40))
    ).toEqual([["", 1, 4], ["A", 5, 19], ["B", 20, 40]]);
    // A lone root node is unwrapped to its chapters.
    const root = { title: "Book", pageNumber: 1, items: [node("A", 1), node("B", 9)] };
    expect(ranges(chapterSpans([root], 12))).toEqual([["A", 1, 8], ["B", 9, 12]]);
  });
});

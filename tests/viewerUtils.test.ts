import { describe, expect, it } from "vitest";
import {
  clampPage,
  clampZoom,
  computeFitWidthScale,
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
});

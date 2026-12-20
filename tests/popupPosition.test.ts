import { describe, expect, it } from "vitest";
import { popupPosition } from "../src/components/SelectionPopup";

const size = { width: 380, height: 400 };
const viewport = { width: 1200, height: 800 };
const at = (top: number, left = 100) =>
  popupPosition({ left, top, bottom: top + 20 }, size, viewport);

describe("popupPosition", () => {
  it("goes below the anchor when it fits, otherwise above", () => {
    expect(at(100)).toEqual({ left: 100, top: 128 });
    expect(at(700)).toEqual({ left: 100, top: 292 });
  });

  it("stays fully on screen when neither side fits or the anchor is near an edge", () => {
    expect(at(390)).toEqual({ left: 100, top: 388 });
    expect(at(100, 1190).left).toBe(808);
    expect(at(100, -50).left).toBe(12);
    expect(
      popupPosition({ left: 0, top: 50, bottom: 70 }, size, { width: 300, height: 300 })
    ).toEqual({ left: 12, top: 12 });
  });
});

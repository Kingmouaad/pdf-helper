import { describe, expect, it, vi } from "vitest";

vi.mock("../src/pdf/pdfWorker", () => ({ CSS_UNITS: 96 / 72, pdfjsLib: {} }));

const { linkAt, linkTarget, readLinks } = await import("../src/pdf/links");

// A 600 x 800 page whose PDF y axis points up, as real pages do.
const page: any = {
  getViewport: () => ({
    width: 600,
    height: 800,
    convertToViewportPoint: (x: number, y: number) => [x, 800 - y],
  }),
  getAnnotations: async () => [
    { subtype: "Link", rect: [60, 640, 180, 680], url: "https://example.com/" },
    { subtype: "Link", rect: [0, 0, 10, 10], dest: "note-1" },
    { subtype: "Highlight", rect: [0, 0, 10, 10] },
  ],
};

const doc: any = {
  numPages: 9,
  getDestination: async (name: string) =>
    name === "note-1" ? [{ num: 7, gen: 0 }, { name: "XYZ" }, 0, 600, null] : null,
  getPageIndex: async () => 4,
  getPage: async () => page,
};

describe("PDF links", () => {
  it("finds the link under a point", async () => {
    const links = await readLinks(page);
    expect(links).toHaveLength(2);
    expect(linkAt(links, 0.2, 0.175)?.url).toBe("https://example.com/");
    expect(linkAt(links, 0.5, 0.5)).toBeUndefined();
  });

  it("resolves an in-book link to a page and a height on it", async () => {
    const [, note] = await readLinks(page);
    expect(await linkTarget(doc, note, 1)).toEqual({ page: 5, offset: 0.25 });
    expect(await linkTarget(doc, { ...note, dest: "missing" }, 1)).toBeNull();
    expect(await linkTarget(doc, { ...note, action: "NextPage" }, 3)).toEqual({ page: 4, offset: 0 });
  });
});

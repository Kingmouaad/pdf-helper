import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ReadingStateStore,
  normalizePageNumber,
} from "../electron/stateStore";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pdf-vocab-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
  );
});

describe("normalizePageNumber", () => {
  it("clamps out-of-range and invalid page numbers", () => {
    expect(normalizePageNumber(0, 10)).toBe(1);
    expect(normalizePageNumber(-5, 10)).toBe(1);
    expect(normalizePageNumber(15, 10)).toBe(10);
    expect(normalizePageNumber(4.8, 10)).toBe(4);
    expect(normalizePageNumber(Number.NaN, 10)).toBe(1);
  });
});

describe("ReadingStateStore", () => {
  it("returns empty state when no file exists", async () => {
    const dir = await makeTempDir();
    const store = new ReadingStateStore(dir);
    const state = await store.load();
    expect(state).toEqual({ lastOpenedFilePath: null, documents: {} });
  });

  it("persists and restores last page per document across reloads", async () => {
    const dir = await makeTempDir();
    const store = new ReadingStateStore(dir);

    await store.saveDocument({
      filePath: "C:\\books\\ddia.pdf",
      fileName: "ddia.pdf",
      lastPage: 142,
      totalPages: 612,
      zoomMode: "custom",
      zoomScale: 1.25,
      lastOpenedAt: "2026-12-08T10:00:00.000Z",
    });

    await store.saveDocument({
      filePath: "C:\\books\\compilers.pdf",
      fileName: "compilers.pdf",
      lastPage: 37,
      totalPages: 900,
      zoomMode: "fit-width",
      zoomScale: 1.4,
      lastOpenedAt: "2026-12-08T10:05:00.000Z",
    });

    const reloaded = new ReadingStateStore(dir);
    const state = await reloaded.load();

    expect(state.lastOpenedFilePath).toBe("C:\\books\\compilers.pdf");
    expect(state.documents["C:\\books\\ddia.pdf"]?.lastPage).toBe(142);
    expect(state.documents["C:\\books\\compilers.pdf"]?.lastPage).toBe(37);
    expect(state.documents["C:\\books\\compilers.pdf"]?.zoomMode).toBe("fit-width");
  });

  it("serializes concurrent saves without losing updates", async () => {
    const dir = await makeTempDir();
    const store = new ReadingStateStore(dir);

    await Promise.all([
      store.saveDocument({
        filePath: "C:\\books\\a.pdf",
        fileName: "a.pdf",
        lastPage: 5,
        totalPages: 20,
        zoomMode: "custom",
        zoomScale: 1.0,
        lastOpenedAt: "2026-12-08T10:00:00.000Z",
      }),
      store.saveDocument({
        filePath: "C:\\books\\b.pdf",
        fileName: "b.pdf",
        lastPage: 12,
        totalPages: 40,
        zoomMode: "custom",
        zoomScale: 1.5,
        lastOpenedAt: "2026-12-08T10:01:00.000Z",
      }),
    ]);

    const state = await store.load();
    expect(Object.keys(state.documents)).toHaveLength(2);
    expect(state.documents["C:\\books\\a.pdf"]?.lastPage).toBe(5);
    expect(state.documents["C:\\books\\b.pdf"]?.lastPage).toBe(12);
  });

  it("returns the updated state and keeps saving after a failed write", async () => {
    const dir = await makeTempDir();
    const store = new ReadingStateStore(dir);
    const doc = (name: string, lastPage: number) => ({
      filePath: `C:\\books\\${name}.pdf`,
      fileName: `${name}.pdf`,
      lastPage,
      totalPages: 100,
      zoomMode: "custom" as const,
      zoomScale: 1,
      lastOpenedAt: "2026-12-08T10:00:00.000Z",
    });

    // A directory squatting on the temp-file path makes the write fail.
    const blocker = path.join(dir, "reading-state.json.tmp");
    await fs.mkdir(blocker);
    await expect(store.saveDocument(doc("a", 3))).rejects.toThrow();
    await fs.rmdir(blocker);

    const saved = await store.saveDocument(doc("b", 9));
    expect(Object.keys(saved.documents)).toEqual(["C:\\books\\b.pdf"]);
    expect(await store.load()).toEqual(saved);
    expect(await new ReadingStateStore(dir).load()).toEqual(saved); // really on disk
  });
});

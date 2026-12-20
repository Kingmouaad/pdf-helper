import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { SqliteWordRepository } from "../electron/vocab/sqliteWordRepository";
import type { SavedWord } from "../src/shared/types";

const tempDirs: string[] = [];
async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pdf-vocab-db-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true }))
  );
});

describe("SqliteWordRepository", () => {
  const sampleWord = (overrides: Partial<SavedWord> = {}): SavedWord => ({
    id: "w-1",
    word: "propagate",
    selectedText: "propagating",
    partOfSpeech: "verb",
    ipa: "/ˈpɹɒpəˌɡeɪt/",
    definition: "To transmit or spread through a medium.",
    meaningInContext: "Send state updates to replica nodes.",
    translation: "ينشر",
    translationLang: "ar",
    translatedBy: "Gemini",
    contextSentence: "Changes are propagating across replicas.",
    documentTitle: "ddia.pdf",
    documentPath: "C:\\books\\ddia.pdf",
    pageNumber: 42,
    savedAt: "2026-12-08T10:00:00.000Z",
    ...overrides,
  });

  it("saves, lists, searches, updates, and deletes words", async () => {
    const dir = await makeTempDir();
    const repo = new SqliteWordRepository(dir);

    await repo.save(sampleWord());
    await repo.save(
      sampleWord({
        id: "w-2",
        word: "quorum",
        selectedText: "quorum",
        partOfSpeech: "noun",
        translation: undefined,
        contextSentence: "A quorum of nodes must vote.",
        documentTitle: "raft.pdf",
        pageNumber: 8,
        savedAt: "2026-12-08T11:00:00.000Z",
      })
    );

    const all = await repo.list();
    expect(all).toHaveLength(2);
    expect(all[0]?.word).toBe("quorum"); // newest first

    const filteredByDoc = await repo.list({ documentTitle: "ddia.pdf" });
    expect(filteredByDoc).toHaveLength(1);
    expect(filteredByDoc[0]?.word).toBe("propagate");

    const searched = await repo.list({ query: "ينشر" });
    expect(searched).toHaveLength(1);
    expect(searched[0]?.id).toBe("w-1");

    await repo.update("w-2", { translation: "نصاب قانوني" });
    const afterUpdate = await repo.list({ query: "quorum" });
    expect(afterUpdate[0]?.translation).toBe("نصاب قانوني");

    await repo.delete("w-1");
    expect(await repo.list()).toHaveLength(1);

    repo.close();
  });

  it("persists seenCount through save, update and list", async () => {
    const repo = new SqliteWordRepository(await makeTempDir());

    await repo.save(sampleWord());
    expect((await repo.list())[0]?.seenCount).toBe(0);

    await repo.update("w-1", { seenCount: 4 });
    expect((await repo.list())[0]?.seenCount).toBe(4);

    await repo.update("w-1", { seenCount: undefined, translation: "x" });
    expect((await repo.list())[0]).toMatchObject({ seenCount: 4, translation: "x" });

    await repo.save(sampleWord({ seenCount: 7 }));
    expect((await repo.list())[0]?.seenCount).toBe(7);

    repo.close();
  });

  it("adds seen_count to an existing database without losing rows", async () => {
    const dir = await makeTempDir();
    const old = new DatabaseSync(path.join(dir, "vocabulary.db"));
    old.exec(`
      CREATE TABLE saved_words (
        id TEXT PRIMARY KEY, word TEXT NOT NULL, selected_text TEXT NOT NULL,
        part_of_speech TEXT, ipa TEXT, definition TEXT, meaning_in_context TEXT,
        translation TEXT, translation_lang TEXT NOT NULL, translated_by TEXT,
        context_sentence TEXT NOT NULL, document_title TEXT NOT NULL,
        document_path TEXT, page_number INTEGER NOT NULL, saved_at TEXT NOT NULL
      );
      INSERT INTO saved_words (id, word, selected_text, translation, translation_lang,
        context_sentence, document_title, page_number, saved_at)
      VALUES ('old-1', 'quorum', 'quorum', 'نصاب', 'ar', 'A quorum.', 'raft.pdf', 8,
        '2026-01-01T00:00:00.000Z');
    `);
    old.close();

    new SqliteWordRepository(dir).close();
    const repo = new SqliteWordRepository(dir); // a second open must not re-add the column
    expect(await repo.list()).toEqual([
      expect.objectContaining({
        id: "old-1",
        word: "quorum",
        translation: "نصاب",
        contextSentence: "A quorum.",
        pageNumber: 8,
        seenCount: 0,
      }),
    ]);
    repo.close();
  });
});

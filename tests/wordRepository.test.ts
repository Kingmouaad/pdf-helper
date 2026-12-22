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
    expect(repo.listReviews()).toEqual([]); // the new tables were added too
    repo.close();
  });

  it("keeps reviews and known words, and refuses bad input", async () => {
    const repo = new SqliteWordRepository(await makeTempDir());
    const review = { wordKey: "quorum", grade: "good" as const, reviewedAt: "2026-12-22T10:00:00.000Z", seconds: 12 };
    repo.addReview(review);
    repo.addReview({ ...review, grade: "again", seconds: 900 });
    expect(repo.listReviews()).toEqual([review, { ...review, grade: "again", seconds: 60 }]);
    expect(() => repo.addReview({ ...review, grade: "easy" as "good" })).toThrow();
    expect(() => repo.addReview({ ...review, wordKey: " " })).toThrow();
    expect(() => repo.addReview({ ...review, reviewedAt: "soon" })).toThrow();

    repo.addKnownWord("Shard");
    repo.addKnownWord("shard");
    expect(repo.listKnownWords()).toEqual(["shard"]);
    repo.close();
  });

  it("returns a missed question until its latest answer is right", async () => {
    const dir = await makeTempDir();
    const repo = new SqliteWordRepository(dir);
    const quiz = { tool: "quiz" as const, question: "Why?", options: ["a", "b", "c"], correctIndex: 1, explanation: "e" };
    const missed = { documentPath: "C:\\b.pdf", pageNumber: 4, quiz, correct: false };
    repo.saveQuizAnswer(missed);
    expect(repo.listMissedQuestions("C:\\b.pdf")).toEqual([missed]);
    expect(repo.listMissedQuestions("other.pdf")).toEqual([]);
    repo.saveQuizAnswer({ ...missed, correct: true });
    expect(repo.listMissedQuestions("C:\\b.pdf")).toEqual([]);
    expect(() => repo.saveQuizAnswer({ ...missed, quiz: { ...quiz, correctIndex: 9 } })).toThrow();

    // Newer questions carry feedback and a quote; both come back as they were saved.
    const newer = { ...quiz, question: "Which?", options: ["a", "b", "c", "d"], feedback: ["x", "", "y", "z"], quote: "As the book says." };
    repo.saveQuizAnswer({ ...missed, quiz: newer });
    expect(repo.listMissedQuestions("C:\\b.pdf").map((m) => m.quiz)).toEqual([newer]);
    repo.saveQuizAnswer({ ...missed, quiz: newer, correct: true });
    expect(repo.listMissedQuestions("C:\\b.pdf")).toEqual([]);

    const raw = new DatabaseSync(path.join(dir, "vocabulary.db"));
    raw.exec("INSERT INTO quiz_answers (document_path, page_number, question, correct, answered_at) VALUES ('x', 1, '{bad', 0, '')");
    raw.close();
    expect(repo.listMissedQuestions("x")).toEqual([]);
    repo.close();
  });

  it("backs up, restores and leaves a safety copy", async () => {
    const dir = await makeTempDir();
    const backup = path.join(await makeTempDir(), "my backup.db");
    const repo = new SqliteWordRepository(dir);
    await repo.save(sampleWord());
    await fs.writeFile(backup, "an older file");
    repo.backupTo(backup);

    await repo.update("w-1", { translation: "changed" });
    await repo.save(sampleWord({ id: "w-2" }));
    repo.restoreFrom(backup);
    expect((await repo.list()).map((w) => [w.id, w.translation])).toEqual([["w-1", "ينشر"]]);
    await repo.save(sampleWord({ id: "w-3" })); // still works after the swap

    const safety = (await fs.readdir(dir)).filter((f) => f.includes("before-restore"));
    expect(safety).toHaveLength(1);
    repo.restoreFrom(path.join(dir, safety[0]!));
    expect(await repo.list()).toHaveLength(2);
    repo.close();
    repo.close(); // the app may close it twice
    expect((await fs.readdir(dir)).filter((f) => /restore$|tmp$|-wal$/.test(f))).toEqual([]);
  });

  it("refuses a file that is not a backup and changes nothing", async () => {
    const dir = await makeTempDir();
    const repo = new SqliteWordRepository(dir);
    await repo.save(sampleWord());
    const text = path.join(dir, "notes.db");
    await fs.writeFile(text, "hello ".repeat(500));
    const other = path.join(dir, "other.db");
    const db = new DatabaseSync(other);
    db.exec("CREATE TABLE cats (name TEXT)");
    db.close();
    for (const file of [text, other, path.join(dir, "missing.db"), path.join(dir, "vocabulary.db")]) {
      expect(() => repo.restoreFrom(file)).toThrow();
    }
    expect(await repo.list()).toHaveLength(1);
    repo.close();
  });
});

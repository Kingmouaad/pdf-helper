import * as fs from "node:fs";
import * as path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SavedWord, WordFilter, WordRepository } from "../../src/shared/types";

interface SavedWordRow {
  id: string;
  word: string;
  selected_text: string;
  part_of_speech: string | null;
  ipa: string | null;
  definition: string | null;
  meaning_in_context: string | null;
  translation: string | null;
  translation_lang: string;
  translated_by: string | null;
  context_sentence: string;
  document_title: string;
  document_path: string | null;
  page_number: number;
  saved_at: string;
  seen_count: number;
}

function rowToSavedWord(row: SavedWordRow): SavedWord {
  return {
    id: row.id,
    word: row.word,
    selectedText: row.selected_text,
    partOfSpeech: row.part_of_speech ?? undefined,
    ipa: row.ipa ?? undefined,
    definition: row.definition ?? undefined,
    meaningInContext: row.meaning_in_context ?? undefined,
    translation: row.translation ?? undefined,
    translationLang: row.translation_lang,
    translatedBy: row.translated_by ?? undefined,
    contextSentence: row.context_sentence,
    documentTitle: row.document_title,
    documentPath: row.document_path ?? undefined,
    pageNumber: row.page_number,
    savedAt: row.saved_at,
    seenCount: row.seen_count,
  };
}

export class SqliteWordRepository implements WordRepository {
  private readonly db: DatabaseSync;

  constructor(userDataDir: string, dbFileName = "vocabulary.db") {
    fs.mkdirSync(userDataDir, { recursive: true });
    const dbPath = path.join(userDataDir, dbFileName);
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS saved_words (
        id TEXT PRIMARY KEY,
        word TEXT NOT NULL,
        selected_text TEXT NOT NULL,
        part_of_speech TEXT,
        ipa TEXT,
        definition TEXT,
        meaning_in_context TEXT,
        translation TEXT,
        translation_lang TEXT NOT NULL,
        translated_by TEXT,
        context_sentence TEXT NOT NULL,
        document_title TEXT NOT NULL,
        document_path TEXT,
        page_number INTEGER NOT NULL,
        saved_at TEXT NOT NULL,
        seen_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_saved_words_doc ON saved_words(document_title);
      CREATE INDEX IF NOT EXISTS idx_saved_words_saved_at ON saved_words(saved_at);
    `);

    // Databases created before margin notes lack the column; adding it keeps every row.
    const columns = this.db.prepare("PRAGMA table_info(saved_words)").all();
    if (!columns.some((c) => c.name === "seen_count")) {
      this.db.exec(
        "ALTER TABLE saved_words ADD COLUMN seen_count INTEGER NOT NULL DEFAULT 0"
      );
    }
  }

  async save(w: SavedWord): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO saved_words (
        id, word, selected_text, part_of_speech, ipa, definition,
        meaning_in_context, translation, translation_lang, translated_by,
        context_sentence, document_title, document_path, page_number, saved_at,
        seen_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      w.id,
      w.word,
      w.selectedText,
      w.partOfSpeech ?? null,
      w.ipa ?? null,
      w.definition ?? null,
      w.meaningInContext ?? null,
      w.translation ?? null,
      w.translationLang,
      w.translatedBy ?? null,
      w.contextSentence,
      w.documentTitle,
      w.documentPath ?? null,
      w.pageNumber,
      w.savedAt,
      w.seenCount ?? 0
    );
  }

  async update(id: string, patch: Partial<SavedWord>): Promise<void> {
    const columnMap: Array<[keyof SavedWord, string]> = [
      ["word", "word"],
      ["selectedText", "selected_text"],
      ["partOfSpeech", "part_of_speech"],
      ["ipa", "ipa"],
      ["definition", "definition"],
      ["meaningInContext", "meaning_in_context"],
      ["translation", "translation"],
      ["translationLang", "translation_lang"],
      ["translatedBy", "translated_by"],
      ["contextSentence", "context_sentence"],
      ["documentTitle", "document_title"],
      ["documentPath", "document_path"],
      ["pageNumber", "page_number"],
      ["savedAt", "saved_at"],
      ["seenCount", "seen_count"],
    ];

    const assignments: string[] = [];
    const values: Array<string | number | null> = [];

    for (const [key, col] of columnMap) {
      // seen_count is NOT NULL: an explicit undefined leaves it unchanged.
      if (key in patch && !(key === "seenCount" && patch[key] === undefined)) {
        const val = patch[key];
        assignments.push(`${col} = ?`);
        if (val === undefined) {
          values.push(null);
        } else if (typeof val === "number" || typeof val === "string") {
          values.push(val);
        } else {
          values.push(null);
        }
      }
    }

    if (assignments.length === 0) return;
    values.push(id);
    const stmt = this.db.prepare(
      `UPDATE saved_words SET ${assignments.join(", ")} WHERE id = ?`
    );
    stmt.run(...values);
  }

  async list(filter?: WordFilter): Promise<SavedWord[]> {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filter?.documentTitle) {
      clauses.push("document_title = ?");
      params.push(filter.documentTitle);
    }

    if (filter?.from) {
      clauses.push("saved_at >= ?");
      params.push(filter.from);
    }

    if (filter?.to) {
      const toEnd =
        filter.to.length === 10 ? `${filter.to}T23:59:59.999Z` : filter.to;
      clauses.push("saved_at <= ?");
      params.push(toEnd);
    }

    if (filter?.query && filter.query.trim()) {
      const pattern = `%${filter.query.trim()}%`;
      clauses.push(
        "(word LIKE ? OR selected_text LIKE ? OR COALESCE(translation, '') LIKE ? OR context_sentence LIKE ? OR COALESCE(definition, '') LIKE ? OR document_title LIKE ?)"
      );
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const stmt = this.db.prepare(
      `SELECT * FROM saved_words ${whereSql} ORDER BY saved_at DESC`
    );
    const rows = stmt.all(...params) as unknown as SavedWordRow[];
    return rows.map(rowToSavedWord);
  }

  async delete(id: string): Promise<void> {
    const stmt = this.db.prepare("DELETE FROM saved_words WHERE id = ?");
    stmt.run(id);
  }

  close(): void {
    this.db.close();
  }
}

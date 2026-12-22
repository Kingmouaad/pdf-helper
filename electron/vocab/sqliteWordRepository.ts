import * as fs from "node:fs";
import * as path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  QuizAnswer,
  QuizResult,
  ReviewEvent,
  SavedWord,
  WordFilter,
  WordRepository,
} from "../../src/shared/types";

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

/** Input comes over IPC, so nothing in it is trusted. */
function requireText(value: unknown, field: string, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max) throw new Error(`Invalid ${field}.`);
  return text;
}

function parseQuiz(input: unknown): QuizResult {
  const q = (input ?? {}) as Partial<Record<keyof QuizResult, unknown>>;
  const options = Array.isArray(q.options) ? q.options : [];
  const correctIndex = q.correctIndex as number;
  if (options.length < 2 || !Number.isInteger(correctIndex) || !options[correctIndex]) {
    throw new Error("Invalid quiz.");
  }
  const feedback = Array.isArray(q.feedback) && q.feedback.length === options.length ? q.feedback : null;
  return {
    tool: "quiz",
    question: requireText(q.question, "question", 2000),
    options: options.map((o) => requireText(o, "option", 400)),
    correctIndex,
    explanation: requireText(q.explanation, "explanation", 2000),
    // Left out when missing: answers are grouped by this JSON text, so an older question
    // must be written again exactly as it was.
    ...(feedback ? { feedback: feedback.map((f) => (typeof f === "string" ? f.trim().slice(0, 2000) : "")) } : {}),
    ...(typeof q.quote === "string" && q.quote.trim() ? { quote: q.quote.trim().slice(0, 400) } : {}),
  };
}

/** Throws unless the file is a healthy vocabulary database. */
function checkBackup(filePath: string): void {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(filePath);
    const health = db.prepare("PRAGMA integrity_check").get();
    if (health?.integrity_check !== "ok") throw new Error("damaged");
    db.prepare(
      "SELECT id, word, selected_text, context_sentence, document_title, page_number, saved_at FROM saved_words LIMIT 1"
    ).get();
  } catch {
    throw new Error("That file is not a vocabulary backup, or it is damaged. Nothing was changed.");
  } finally {
    db?.close();
  }
}

export class SqliteWordRepository implements WordRepository {
  private db: DatabaseSync;
  private readonly dbPath: string;

  constructor(userDataDir: string, dbFileName = "vocabulary.db") {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.dbPath = path.join(userDataDir, dbFileName);
    this.db = new DatabaseSync(this.dbPath);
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
      CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY,
        word_key TEXT NOT NULL,
        grade TEXT NOT NULL CHECK (grade IN ('again', 'good')),
        reviewed_at TEXT NOT NULL,
        seconds INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS known_words (
        word_key TEXT PRIMARY KEY,
        marked_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS quiz_answers (
        id INTEGER PRIMARY KEY,
        document_path TEXT NOT NULL,
        page_number INTEGER NOT NULL,
        question TEXT NOT NULL,
        correct INTEGER NOT NULL,
        answered_at TEXT NOT NULL
      );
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

  addReview(input: ReviewEvent): void {
    const { wordKey, grade, reviewedAt, seconds } = input ?? {};
    if (grade !== "again" && grade !== "good") throw new Error("Invalid grade.");
    const at = new Date(reviewedAt);
    if (Number.isNaN(at.getTime())) throw new Error("Invalid review date.");
    this.db
      .prepare("INSERT INTO reviews (word_key, grade, reviewed_at, seconds) VALUES (?, ?, ?, ?)")
      .run(
        requireText(wordKey, "word", 500),
        grade,
        at.toISOString(),
        Math.max(0, Math.min(60, Math.round(Number(seconds) || 0)))
      );
  }

  listReviews(): ReviewEvent[] {
    return this.db
      .prepare(
        "SELECT word_key AS wordKey, grade, reviewed_at AS reviewedAt, seconds FROM reviews ORDER BY id"
      )
      .all() as unknown as ReviewEvent[];
  }

  addKnownWord(wordKey: string): void {
    this.db
      .prepare("INSERT OR IGNORE INTO known_words (word_key, marked_at) VALUES (?, ?)")
      .run(requireText(wordKey, "word", 500).toLowerCase(), new Date().toISOString());
  }

  listKnownWords(): string[] {
    return this.db
      .prepare("SELECT word_key FROM known_words")
      .all()
      .map((row) => String(row.word_key));
  }

  saveQuizAnswer(input: QuizAnswer): void {
    const { documentPath, pageNumber, quiz, correct } = input ?? {};
    if (!Number.isInteger(pageNumber) || pageNumber < 1) throw new Error("Invalid page.");
    this.db
      .prepare(
        "INSERT INTO quiz_answers (document_path, page_number, question, correct, answered_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(
        requireText(documentPath, "book", 4000),
        pageNumber,
        JSON.stringify(parseQuiz(quiz)),
        correct === true ? 1 : 0,
        new Date().toISOString()
      );
  }

  listMissedQuestions(documentPath: string): QuizAnswer[] {
    const rows = this.db
      .prepare(
        `SELECT page_number, question FROM quiz_answers
         WHERE correct = 0 AND id IN (
           SELECT MAX(id) FROM quiz_answers WHERE document_path = ? GROUP BY question
         ) ORDER BY id`
      )
      .all(documentPath);
    return rows.flatMap((row) => {
      try {
        const quiz = parseQuiz(JSON.parse(String(row.question)));
        return [{ documentPath, pageNumber: Number(row.page_number), quiz, correct: false }];
      } catch {
        return []; // an unreadable row is skipped
      }
    });
  }

  /** Writes a clean copy. Replaces `target` only when the copy is complete. */
  backupTo(target: string): void {
    if (path.resolve(target) === path.resolve(this.dbPath)) {
      throw new Error("Choose another file: this one is your current vocabulary.");
    }
    const temp = `${target}.${Date.now()}.tmp`; // VACUUM INTO refuses an existing file
    try {
      this.db.prepare("VACUUM INTO ?").run(temp);
      fs.renameSync(temp, target);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }

  /** Replaces everything with a backup, after saving a safety copy next to the database. */
  restoreFrom(source: string): void {
    if (path.resolve(source) === path.resolve(this.dbPath)) {
      throw new Error("That file is already your current vocabulary.");
    }
    // Work on a copy, so the chosen file is never touched.
    const temp = `${this.dbPath}.restore`;
    const cleanUp = () => {
      for (const end of ["", "-wal", "-shm"]) fs.rmSync(temp + end, { force: true });
    };
    try {
      cleanUp();
      fs.copyFileSync(source, temp);
      // A raw copy of a live database keeps its newest rows in this second file.
      if (fs.existsSync(`${source}-wal`)) fs.copyFileSync(`${source}-wal`, `${temp}-wal`);
      checkBackup(temp);

      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      this.backupTo(path.join(path.dirname(this.dbPath), `vocabulary-before-restore-${stamp}.db`));

      this.close(); // also empties and removes our own -wal file
      try {
        fs.renameSync(temp, this.dbPath);
        for (const end of ["-wal", "-shm"]) fs.rmSync(this.dbPath + end, { force: true });
      } finally {
        this.db = new DatabaseSync(this.dbPath); // the old file, if the swap failed
        this.initSchema();
      }
    } finally {
      cleanUp();
    }
  }

  close(): void {
    if (this.db.isOpen) this.db.close();
  }
}

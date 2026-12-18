import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { DocumentReadingState, ReadingState } from "../src/shared/types";

const MAX_RECENT_DOCUMENTS = 20;

export function createEmptyState(): ReadingState {
  return {
    lastOpenedFilePath: null,
    documents: {},
  };
}

export function normalizePageNumber(page: number, totalPages?: number): number {
  const floored = Number.isFinite(page) ? Math.floor(page) : 1;
  const atLeastOne = Math.max(1, floored);
  if (totalPages && Number.isFinite(totalPages) && totalPages >= 1) {
    return Math.min(atLeastOne, Math.floor(totalPages));
  }
  return atLeastOne;
}

export function upsertDocumentInState(
  current: ReadingState,
  docState: DocumentReadingState
): ReadingState {
  const clampedPage = normalizePageNumber(docState.lastPage, docState.totalPages);
  const normalized: DocumentReadingState = {
    ...docState,
    lastPage: clampedPage,
    zoomScale:
      Number.isFinite(docState.zoomScale) && docState.zoomScale > 0
        ? docState.zoomScale
        : 1.25,
  };

  const nextDocs: Record<string, DocumentReadingState> = {
    ...current.documents,
    [normalized.filePath]: normalized,
  };

  // Prune oldest entries beyond MAX_RECENT_DOCUMENTS
  const entries = Object.values(nextDocs).sort((a, b) =>
    b.lastOpenedAt.localeCompare(a.lastOpenedAt)
  );
  const prunedDocs: Record<string, DocumentReadingState> = {};
  for (const entry of entries.slice(0, MAX_RECENT_DOCUMENTS)) {
    prunedDocs[entry.filePath] = entry;
  }

  return {
    lastOpenedFilePath: normalized.filePath,
    documents: prunedDocs,
  };
}

export function removeDocumentFromState(
  current: ReadingState,
  filePath: string
): ReadingState {
  const nextDocs = { ...current.documents };
  delete nextDocs[filePath];

  const nextLastOpened =
    current.lastOpenedFilePath === filePath ? null : current.lastOpenedFilePath;

  return {
    lastOpenedFilePath: nextLastOpened,
    documents: nextDocs,
  };
}

export class ReadingStateStore {
  private readonly filePath: string;
  private writeQueue: Promise<unknown> = Promise.resolve();
  // This class is the only writer, so memory stays in sync with disk after the first read.
  private cache: ReadingState | null = null;

  constructor(userDataDir: string, fileName = "reading-state.json") {
    this.filePath = path.join(userDataDir, fileName);
  }

  async load(): Promise<ReadingState> {
    if (this.cache) return this.cache;

    let state = createEmptyState();
    let cacheable = true;
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<ReadingState>;
      if (parsed && typeof parsed === "object" && parsed.documents) {
        state = {
          lastOpenedFilePath:
            typeof parsed.lastOpenedFilePath === "string"
              ? parsed.lastOpenedFilePath
              : null,
          documents: parsed.documents,
        };
      }
    } catch (err) {
      // Only a missing file is a trustworthy "empty"; don't pin a transient read error.
      cacheable = (err as NodeJS.ErrnoException).code === "ENOENT";
    }
    if (cacheable) this.cache = state;
    return state;
  }

  saveDocument(docState: DocumentReadingState): Promise<ReadingState> {
    return this.enqueue((current) => upsertDocumentInState(current, docState));
  }

  removeDocument(filePath: string): Promise<ReadingState> {
    return this.enqueue((current) => removeDocumentFromState(current, filePath));
  }

  /** Serialize read-modify-write cycles; a failed write rejects its caller but not the queue. */
  private enqueue(
    update: (current: ReadingState) => ReadingState
  ): Promise<ReadingState> {
    const run = this.writeQueue.then(async () => {
      const next = update(await this.load());
      await this.writeAtomic(next);
      this.cache = next;
      return next;
    });
    this.writeQueue = run.catch(() => undefined);
    return run;
  }

  private async writeAtomic(state: ReadingState): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(state), "utf8");
    await fs.rename(tmpPath, this.filePath);
  }
}

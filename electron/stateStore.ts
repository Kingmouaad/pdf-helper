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
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(userDataDir: string, fileName = "reading-state.json") {
    this.filePath = path.join(userDataDir, fileName);
  }

  async load(): Promise<ReadingState> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<ReadingState>;
      if (!parsed || typeof parsed !== "object" || !parsed.documents) {
        return createEmptyState();
      }
      return {
        lastOpenedFilePath:
          typeof parsed.lastOpenedFilePath === "string"
            ? parsed.lastOpenedFilePath
            : null,
        documents: parsed.documents,
      };
    } catch {
      return createEmptyState();
    }
  }

  async saveDocument(docState: DocumentReadingState): Promise<ReadingState> {
    let updated = createEmptyState();
    this.writeQueue = this.writeQueue.then(async () => {
      const current = await this.load();
      updated = upsertDocumentInState(current, docState);
      await this.writeAtomic(updated);
    });
    await this.writeQueue;
    return updated;
  }

  async removeDocument(filePath: string): Promise<ReadingState> {
    let updated = createEmptyState();
    this.writeQueue = this.writeQueue.then(async () => {
      const current = await this.load();
      updated = removeDocumentFromState(current, filePath);
      await this.writeAtomic(updated);
    });
    await this.writeQueue;
    return updated;
  }

  private async writeAtomic(state: ReadingState): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(state, null, 2), "utf8");
    await fs.rename(tmpPath, this.filePath);
  }
}

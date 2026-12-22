import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { SavedWord } from "../shared/types";
import { playPronunciation } from "../audio/pronunciation";
import { filterWords } from "../pdf/hashiya";
import { Icon } from "./Icon";
import {
  btn,
  INPUT,
  LINK_BTN,
  MUTED,
  MUTED_TINY,
  PANEL,
  PANEL_ACTIONS,
  PANEL_HEADER,
  PANEL_TITLE,
  POS_BADGE,
} from "./ui";

const UNDO_MS = 8000;
/** Rows drawn at first, and added each time the end of the list comes near. */
const ROWS = 100;

interface VocabularyDrawerProps {
  currentDocumentTitle: string | null;
  refreshNonce: number;
  onJumpToWord: (word: SavedWord) => void;
  onOpenExport: (selectedIds: string[], allBooks: string[]) => void;
  onClose: () => void;
  /** Called after a word is deleted, restored or edited. */
  onWordsChanged?: () => void;
}

export const VocabularyDrawer: React.FC<VocabularyDrawerProps> = ({
  currentDocumentTitle,
  refreshNonce,
  onJumpToWord,
  onOpenExport,
  onClose,
  onWordsChanged,
}) => {
  const [saved, setSaved] = useState<SavedWord[]>([]);
  const [rows, setRows] = useState(ROWS);
  const [query, setQuery] = useState("");
  const [docFilter, setDocFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTranslation, setEditingTranslation] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // ponytail: only the latest delete can be undone; keep a stack if that bites.
  const [deleted, setDeleted] = useState<SavedWord | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  const loadWords = useCallback(async () => {
    setLoading(true);
    try {
      setSaved(await window.pdfReaderAPI.listWords());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWords();
  }, [loadWords, refreshNonce]);

  useEffect(() => {
    if (!deleted) return;
    const timer = setTimeout(() => setDeleted(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [deleted]);

  const wordsChanged = () => {
    onWordsChanged?.();
    // The library screen may be open next to this drawer.
    window.dispatchEvent(new Event("words-changed"));
  };

  const runBackup = async (job: () => Promise<string | null | boolean>) => {
    setBackupStatus(null);
    try {
      const done = await job();
      if (typeof done === "string") {
        setBackupStatus(
          `Saved to ${done}. Not inside: PDF files, reading positions, AI settings and API keys.`
        );
      }
    } catch (err) {
      setBackupStatus(
        err instanceof Error
          ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")
          : "That did not work."
      );
    }
  };

  const words = useMemo(() => filterWords(saved, query, docFilter), [saved, query, docFilter]);

  const allBooks = useMemo(() => {
    const set = new Set<string>();
    if (currentDocumentTitle) set.add(currentDocumentTitle);
    for (const w of saved) {
      set.add(w.documentTitle);
    }
    return Array.from(set).sort();
  }, [saved, currentDocumentTitle]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === words.length && words.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(words.map((w) => w.id)));
    }
  };

  const handleSaveTranslation = async (id: string) => {
    const trimmed = editingTranslation.trim();
    await window.pdfReaderAPI.updateWord(id, {
      translation: trimmed || undefined,
    });
    setEditingId(null);
    await loadWords();
    wordsChanged();
  };

  const handleDelete = async (word: SavedWord) => {
    await window.pdfReaderAPI.deleteWord(word.id);
    setDeleted(word);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(word.id);
      return next;
    });
    await loadWords();
    wordsChanged();
  };

  const handleUndo = async () => {
    if (!deleted) return;
    await window.pdfReaderAPI.saveWord(deleted);
    setDeleted(null);
    await loadWords();
    wordsChanged();
  };

  return (
    <aside className={`relative w-[420px] ${PANEL}`} data-ui="panel" aria-label="Saved Vocabulary">
      <div className={PANEL_HEADER}>
        <div>
          <div className={PANEL_TITLE}>Vocabulary ({words.length})</div>
          <div className={MUTED_TINY}>Stored locally in SQLite</div>
        </div>
        <div className={PANEL_ACTIONS}>
          <button
            type="button"
            className={btn("primary", "xs")}
            onClick={() => onOpenExport(Array.from(selectedIds), allBooks)}
          >
            Export PDF / CSV
          </button>
          <button
            type="button"
            className={btn("ghost", "icon")}
            onClick={onClose}
            aria-label="Close Vocabulary"
          >
            <Icon name="close" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-b border-line px-3.5 py-2.5">
        <input
          type="search"
          className={INPUT}
          placeholder="Search words, translations, sentences…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setRows(ROWS);
          }}
        />
        <div className="flex items-center gap-2">
          <select
            className={INPUT}
            value={docFilter}
            onChange={(e) => {
              setDocFilter(e.target.value);
              setRows(ROWS);
            }}
          >
            <option value="">All books</option>
            {allBooks.map((book) => (
              <option key={book} value={book}>
                {book}
              </option>
            ))}
          </select>
          {words.length > 0 && (
            <button
              type="button"
              className={btn("ghost", "xs")}
              onClick={toggleSelectAll}
            >
              {selectedIds.size === words.length ? "Unselect all" : "Select all"}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={btn("ghost", "xs")}
            onClick={() => void runBackup(window.pdfReaderAPI.backupVocabulary)}
          >
            Back up
          </button>
          <button
            type="button"
            className={btn("ghost", "xs")}
            onClick={() => void runBackup(window.pdfReaderAPI.restoreVocabulary)}
          >
            Restore
          </button>
          <span className={MUTED_TINY}>Words and review history</span>
        </div>
        {backupStatus && (
          <div className={`wrap-anywhere ${MUTED_TINY}`} role="status">
            {backupStatus}
          </div>
        )}
      </div>

      <div
        className="flex flex-auto flex-col overflow-y-auto px-3.5 pt-2.5 pb-[72px]"
        onScroll={({ currentTarget: list }) => {
          if (rows < words.length && list.scrollHeight - list.scrollTop < 2 * list.clientHeight) {
            setRows(rows + ROWS);
          }
        }}
      >
        {loading && words.length === 0 ? (
          <div className={MUTED} style={{ padding: "16px" }}>
            Loading saved words…
          </div>
        ) : words.length === 0 ? (
          <div className={MUTED} style={{ padding: "16px" }}>
            {saved.length > 0
              ? "No saved word matches."
              : "No saved words yet. Select any word or phrase in a PDF and click “Save Word”."}
          </div>
        ) : (
          words.slice(0, rows).map((w) => {
            const isEditing = editingId === w.id;
            const isExpanded = expandedId === w.id;
            const dir = w.translationLang === "ar" ? "rtl" : "auto";
            return (
              <div key={w.id} className="border-b border-line">
                <div className="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(w.id)}
                    onChange={() => toggleSelect(w.id)}
                    aria-label={`Select ${w.word}`}
                  />
                  <button
                    type="button"
                    className="flex min-w-0 flex-auto cursor-pointer items-center justify-between gap-3 rounded-md px-1 py-1.5 text-left hover:bg-surface-hover"
                    aria-expanded={isExpanded}
                    onClick={() => {
                      setExpandedId(isExpanded ? null : w.id);
                      setEditingId(null);
                    }}
                  >
                    <span className="min-w-0 truncate font-serif text-lg">{w.word}</span>
                    <span className="min-w-0 truncate font-arabic text-[15px] text-accent" dir={dir}>
                      {w.translation}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={btn("ghost", "icon")}
                    onClick={() => void playPronunciation(w.selectedText)}
                    title="Listen with local Kokoro voice"
                    aria-label={`Listen to ${w.selectedText}`}
                  >
                    <Icon name="speaker" />
                  </button>
                </div>

                {isExpanded && (
                  <div className="flex flex-col gap-2 pt-0.5 pr-1 pb-3 pl-[30px]">
                    {(w.partOfSpeech || w.ipa) && (
                      <div className="flex flex-wrap items-center gap-1">
                        {w.partOfSpeech && (
                          <span className={POS_BADGE}>{w.partOfSpeech}</span>
                        )}
                        {w.ipa && <span className="[font-family:'Segoe_UI','DejaVu_Sans',sans-serif] text-xs text-info">{w.ipa}</span>}
                      </div>
                    )}

                    {w.selectedText.toLowerCase() !== w.word.toLowerCase() && (
                      <div className={MUTED_TINY}>
                        Selected: “{w.selectedText}”
                      </div>
                    )}

                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          className={INPUT}
                          dir={dir}
                          aria-label={`Translation of ${w.word}`}
                          value={editingTranslation}
                          onChange={(e) => setEditingTranslation(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              void handleSaveTranslation(w.id);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          className={btn("primary", "xs")}
                          onClick={() => void handleSaveTranslation(w.id)}
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div>
                        <button
                          type="button"
                          className={LINK_BTN}
                          onClick={() => {
                            setEditingId(w.id);
                            setEditingTranslation(w.translation || "");
                          }}
                        >
                          Edit translation
                        </button>
                      </div>
                    )}

                    {(w.meaningInContext || w.definition) && (
                      <div className="text-[12.5px] leading-[1.4]">
                        {w.meaningInContext || w.definition}
                      </div>
                    )}

                    <div className="text-xs leading-[1.4] text-muted">“{w.contextSentence}”</div>

                    <div className="mt-0.5 flex items-center justify-between gap-2 border-t border-white/6 pt-1.5">
                      <span className={MUTED_TINY} title={w.documentTitle}>
                        {w.documentTitle} · p. {w.pageNumber}
                      </span>
                      <div className="flex shrink-0 flex-wrap items-center gap-1">
                        <button
                          type="button"
                          className={btn("ghost", "xs")}
                          onClick={() => onJumpToWord(w)}
                        >
                          Jump to p. {w.pageNumber}
                        </button>
                        <button
                          type="button"
                          className={btn("danger", "xs")}
                          onClick={() => void handleDelete(w)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {deleted && (
        <div className="absolute inset-x-3.5 bottom-3.5 flex items-center justify-between gap-3 rounded-xl border border-line-strong bg-surface-hover px-3 py-2.5 shadow-pop" role="status">
          <span className="min-w-0 truncate">Deleted “{deleted.word}”</span>
          <button
            type="button"
            className={btn("ghost", "xs")}
            onClick={() => void handleUndo()}
            autoFocus
          >
            Undo
          </button>
        </div>
      )}
    </aside>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { SavedWord } from "../shared/types";
import { playPronunciation } from "../audio/pronunciation";
import { Icon } from "./Icon";
import "../styles/library.css";

const UNDO_MS = 8000;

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
  const [words, setWords] = useState<SavedWord[]>([]);
  const [query, setQuery] = useState("");
  const [docFilter, setDocFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTranslation, setEditingTranslation] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // ponytail: only the latest delete can be undone; keep a stack if that bites.
  const [deleted, setDeleted] = useState<SavedWord | null>(null);

  const loadWords = useCallback(async () => {
    setLoading(true);
    try {
      const list = await window.pdfReaderAPI.listWords({
        query: query.trim() || undefined,
        documentTitle: docFilter || undefined,
      });
      setWords(list);
    } finally {
      setLoading(false);
    }
  }, [query, docFilter]);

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

  const allBooks = useMemo(() => {
    const set = new Set<string>();
    if (currentDocumentTitle) set.add(currentDocumentTitle);
    for (const w of words) {
      set.add(w.documentTitle);
    }
    return Array.from(set).sort();
  }, [words, currentDocumentTitle]);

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
    <aside className="side-panel side-panel-wide vocab-panel" aria-label="Saved Vocabulary">
      <div className="side-panel-header">
        <div>
          <div className="side-panel-title">Vocabulary ({words.length})</div>
          <div className="muted-tiny">Stored locally in SQLite</div>
        </div>
        <div className="side-panel-actions">
          <button
            type="button"
            className="btn btn-primary btn-xs"
            onClick={() => onOpenExport(Array.from(selectedIds), allBooks)}
          >
            Export PDF / CSV
          </button>
          <button
            type="button"
            className="btn btn-icon"
            onClick={onClose}
            aria-label="Close Vocabulary"
          >
            <Icon name="close" />
          </button>
        </div>
      </div>

      <div className="vocab-filters">
        <input
          type="search"
          className="input-control"
          placeholder="Search words, translations, sentences…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="vocab-filter-row">
          <select
            className="input-control"
            value={docFilter}
            onChange={(e) => setDocFilter(e.target.value)}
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
              className="btn btn-ghost btn-xs"
              onClick={toggleSelectAll}
            >
              {selectedIds.size === words.length ? "Unselect all" : "Select all"}
            </button>
          )}
        </div>
      </div>

      <div className="vocab-list vocab-list-compact">
        {loading && words.length === 0 ? (
          <div className="muted-text" style={{ padding: "16px" }}>
            Loading saved words…
          </div>
        ) : words.length === 0 ? (
          <div className="muted-text" style={{ padding: "16px" }}>
            No saved words yet. Select any word or phrase in a PDF and click
            “Save Word”.
          </div>
        ) : (
          words.map((w) => {
            const isEditing = editingId === w.id;
            const isExpanded = expandedId === w.id;
            const dir = w.translationLang === "ar" ? "rtl" : "auto";
            return (
              <div key={w.id} className="vocab-row">
                <div className="vocab-row-line">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(w.id)}
                    onChange={() => toggleSelect(w.id)}
                    aria-label={`Select ${w.word}`}
                  />
                  <button
                    type="button"
                    className="vocab-row-toggle"
                    aria-expanded={isExpanded}
                    onClick={() => {
                      setExpandedId(isExpanded ? null : w.id);
                      setEditingId(null);
                    }}
                  >
                    <span className="vocab-row-word">{w.word}</span>
                    <span className="vocab-row-translation" dir={dir}>
                      {w.translation}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon"
                    onClick={() => void playPronunciation(w.selectedText)}
                    title="Listen with local Kokoro voice"
                    aria-label={`Listen to ${w.selectedText}`}
                  >
                    <Icon name="speaker" />
                  </button>
                </div>

                {isExpanded && (
                  <div className="vocab-row-details">
                    {(w.partOfSpeech || w.ipa) && (
                      <div className="vocab-badges">
                        {w.partOfSpeech && (
                          <span className="pos-badge">{w.partOfSpeech}</span>
                        )}
                        {w.ipa && <span className="ipa-badge">{w.ipa}</span>}
                      </div>
                    )}

                    {w.selectedText.toLowerCase() !== w.word.toLowerCase() && (
                      <div className="muted-tiny">
                        Selected: “{w.selectedText}”
                      </div>
                    )}

                    {isEditing ? (
                      <div className="inline-row">
                        <input
                          className="input-control"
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
                          className="btn btn-primary btn-xs"
                          onClick={() => void handleSaveTranslation(w.id)}
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div>
                        <button
                          type="button"
                          className="link-btn"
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
                      <div className="vocab-meaning">
                        {w.meaningInContext || w.definition}
                      </div>
                    )}

                    <div className="vocab-sentence">“{w.contextSentence}”</div>

                    <div className="vocab-footer">
                      <span className="muted-tiny" title={w.documentTitle}>
                        {w.documentTitle} · p. {w.pageNumber}
                      </span>
                      <div className="vocab-footer-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => onJumpToWord(w)}
                        >
                          Jump to p. {w.pageNumber}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs btn-danger-text"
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
        <div className="vocab-toast" role="status">
          <span>Deleted “{deleted.word}”</span>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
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

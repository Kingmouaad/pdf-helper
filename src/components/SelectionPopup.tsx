import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AIStateSnapshot,
  DictionaryEntry,
  ExplainResult,
  SavedWord,
  SelectionContext,
  WikipediaTranslateResult,
} from "../shared/types";
import { playPronunciation, stopPronunciation } from "../audio/pronunciation";
import { VoicePicker } from "./VoicePicker";

const AUTO_TRANSLATE_KEY = "pdf-vocab-reader:auto-translate";
const AUTO_SOUND_KEY = "pdf-vocab-reader:auto-sound";

function readBoolPref(key: string, defaultValue: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // ignore
  }
  return defaultValue;
}

interface SelectionPopupProps {
  selection: SelectionContext;
  aiState: AIStateSnapshot;
  onClose: () => void;
  onOpenSettings: () => void;
  onAskAIAboutSelection: (selection: SelectionContext) => void;
  onWordSaved: (word: SavedWord) => void;
}

export const SelectionPopup: React.FC<SelectionPopupProps> = ({
  selection,
  aiState,
  onClose,
  onOpenSettings,
  onAskAIAboutSelection,
  onWordSaved,
}) => {
  const popupRef = useRef<HTMLDivElement | null>(null);

  const [autoTranslate, setAutoTranslate] = useState<boolean>(() =>
    readBoolPref(AUTO_TRANSLATE_KEY, true)
  );
  const [autoSound, setAutoSound] = useState<boolean>(() =>
    readBoolPref(AUTO_SOUND_KEY, true)
  );

  const [wikiLoading, setWikiLoading] = useState(false);
  const [wikiResult, setWikiResult] = useState<WikipediaTranslateResult | null>(
    null
  );
  const [wikiChecked, setWikiChecked] = useState(false);

  const [dictLoading, setDictLoading] = useState(false);
  const [dictEntry, setDictEntry] = useState<DictionaryEntry | null>(null);
  const [dictChecked, setDictChecked] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<ExplainResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const activeProvider = useMemo(() => {
    const id = aiState.settings.activeProviderId;
    return (
      aiState.providers.find((p) => p.id === id) ?? aiState.providers[0] ?? null
    );
  }, [aiState]);

  const toggleAutoTranslate = () => {
    setAutoTranslate((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_TRANSLATE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleAutoSound = () => {
    setAutoSound((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_SOUND_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const runPronounce = useCallback(async (text: string, audioUrl?: string) => {
    setIsSpeaking(true);
    try {
      await playPronunciation(text, audioUrl);
    } finally {
      setTimeout(() => setIsSpeaking(false), 600);
    }
  }, []);

  const runExplainInContext = useCallback(
    async (sel: SelectionContext, targetLang: string) => {
      const requestId = `explain-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      if (activeRequestIdRef.current) {
        void window.pdfReaderAPI.cancelAIRequest(activeRequestIdRef.current);
      }
      activeRequestIdRef.current = requestId;
      setAiLoading(true);
      setAiError(null);

      try {
        const result = await window.pdfReaderAPI.explainInContext(
          requestId,
          {
            selection: sel.selectedText,
            sentence: sel.sentence,
            paragraph: sel.paragraph,
            pageNumber: sel.pageNumber,
            documentTitle: sel.documentTitle,
            targetLanguage: targetLang || "ar",
          },
          sel.lemma
        );
        if (activeRequestIdRef.current === requestId) {
          setAiResult(result);
        }
      } catch (err) {
        if (activeRequestIdRef.current === requestId) {
          const msg =
            err instanceof Error ? err.message : "Failed to explain in context.";
          if (!msg.toLowerCase().includes("abort")) {
            setAiError(msg);
          }
        }
      } finally {
        if (activeRequestIdRef.current === requestId) {
          activeRequestIdRef.current = null;
          setAiLoading(false);
        }
      }
    },
    []
  );

  // On every new selection: run Wikipedia Translator, dictionary lookup (words), auto-sound, and auto-translate
  useEffect(() => {
    let cancelled = false;
    const targetLang = aiState.settings.targetLanguage || "ar";

    setWikiResult(null);
    setWikiChecked(false);
    setWikiLoading(true);
    setDictEntry(null);
    setDictChecked(false);
    setAiResult(null);
    setAiError(null);
    setAiLoading(false);
    setSavedFlag(false);

    if (activeRequestIdRef.current) {
      void window.pdfReaderAPI.cancelAIRequest(activeRequestIdRef.current);
      activeRequestIdRef.current = null;
    }

    // 1. Instant Wikipedia / Wikimedia translation
    window.pdfReaderAPI
      .lookupWikipediaAndTranslate(selection.selectedText, targetLang)
      .then((res) => {
        if (!cancelled) {
          setWikiResult(res);
          setWikiChecked(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWikiResult(null);
          setWikiChecked(true);
        }
      })
      .finally(() => {
        if (!cancelled) setWikiLoading(false);
      });

    if (autoTranslate && activeProvider) {
      void runExplainInContext(selection, targetLang);
    }

    if (selection.kind === "word") {
      setDictLoading(true);
      const lookupWord = async () => {
        let foundEntry: DictionaryEntry | null = null;
        try {
          foundEntry = await window.pdfReaderAPI.lookupDictionary(
            selection.lemma
          );
          if (
            !foundEntry &&
            selection.normalizedText.toLowerCase() !== selection.lemma
          ) {
            foundEntry = await window.pdfReaderAPI.lookupDictionary(
              selection.normalizedText.toLowerCase()
            );
          }
          if (!cancelled) {
            setDictEntry(foundEntry);
            setDictChecked(true);
          }
        } catch {
          if (!cancelled) {
            setDictEntry(null);
            setDictChecked(true);
          }
        } finally {
          if (!cancelled) {
            setDictLoading(false);
            if (autoSound) {
              void runPronounce(selection.selectedText, foundEntry?.audioUrl);
            }
          }
        }
      };
      void lookupWord();
    } else {
      setDictLoading(false);
      setDictChecked(true);
      if (autoSound) {
        void runPronounce(selection.selectedText, undefined);
      }
    }

    return () => {
      cancelled = true;
      stopPronunciation();
    };
  }, [selection]); // intentionally run once per new selection

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Compute clamped viewport coordinates
  const positionStyle = useMemo<React.CSSProperties>(() => {
    const popupWidth = 410;
    const estimatedHeight = 380;
    const margin = 12;

    const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;

    let left = selection.anchorRect.left;
    if (left + popupWidth + margin > vw) {
      left = vw - popupWidth - margin;
    }
    left = Math.max(margin, left);

    let top = selection.anchorRect.bottom + 8;
    if (
      top + estimatedHeight > vh - margin &&
      selection.anchorRect.top > estimatedHeight + 16
    ) {
      top = Math.max(margin, selection.anchorRect.top - estimatedHeight - 8);
    }

    return {
      left: `${left}px`,
      top: `${top}px`,
      width: `${popupWidth}px`,
    };
  }, [selection.anchorRect]);

  const handlePronounceClick = () => {
    const audioUrl = selection.kind === "word" ? dictEntry?.audioUrl : undefined;
    void runPronounce(selection.selectedText, audioUrl);
  };

  const handleExplainClick = () => {
    if (aiLoading) return;
    void runExplainInContext(selection, aiState.settings.targetLanguage || "ar");
  };

  const handleCancelExplain = () => {
    if (activeRequestIdRef.current) {
      void window.pdfReaderAPI.cancelAIRequest(activeRequestIdRef.current);
      activeRequestIdRef.current = null;
      setAiLoading(false);
    }
  };

  const handleSaveWord = async () => {
    const firstDictMeaning = dictEntry?.meanings?.[0];
    const firstDictDef = firstDictMeaning?.definitions?.[0]?.definition;
    const exp = aiResult?.explanation;

    const record: SavedWord = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      word: exp?.lemma || selection.lemma,
      selectedText: selection.selectedText,
      partOfSpeech:
        firstDictMeaning?.partOfSpeech || exp?.partOfSpeech || undefined,
      ipa: dictEntry?.ipa, // IPA comes strictly from dictionary, never AI
      definition: firstDictDef || wikiResult?.wikiExtract,
      meaningInContext: exp?.meaningInContext,
      translation: exp?.translation || wikiResult?.translation,
      translationLang: aiState.settings.targetLanguage || "ar",
      translatedBy:
        aiResult?.providerLabel || (wikiResult?.translation ? "Wikimedia" : undefined),
      contextSentence: selection.sentence,
      documentTitle: selection.documentTitle,
      documentPath: selection.documentPath,
      pageNumber: selection.pageNumber,
      savedAt: new Date().toISOString(),
    };

    await window.pdfReaderAPI.saveWord(record);
    setSavedFlag(true);
    onWordSaved(record);
  };

  const isRtlTarget = aiState.settings.targetLanguage === "ar";

  return (
    <div
      ref={popupRef}
      className="selection-popup"
      style={positionStyle}
      role="dialog"
      aria-label="Vocabulary Lookup"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="popup-header">
        <div className="popup-title-row">
          <strong className="popup-word">{selection.selectedText}</strong>
          {selection.kind === "word" &&
            selection.lemma !== selection.normalizedText.toLowerCase() && (
              <span className="pill pill-muted" title="Lemmatized base form">
                → {selection.lemma}
              </span>
            )}
          <span className="pill pill-outline">{selection.kind}</span>
        </div>

        <div className="popup-header-actions">
          <button
            type="button"
            className="btn btn-icon"
            onClick={handlePronounceClick}
            title="Pronounce with local Kokoro voice"
            aria-label="Pronounce"
          >
            {isSpeaking ? "🔊" : "🔈"}
          </button>
          <button
            type="button"
            className="btn btn-icon"
            onClick={onClose}
            aria-label="Close popup"
            title="Close (Esc)"
          >
            ×
          </button>
        </div>
      </div>

      <div className="popup-auto-bar">
        <button
          type="button"
          className={`btn btn-xs ${autoTranslate ? "btn-primary" : "btn-ghost"}`}
          onClick={toggleAutoTranslate}
          title="Automatically translate when text is selected"
        >
          Auto-translate: {autoTranslate ? "ON" : "OFF"}
        </button>
        <button
          type="button"
          className={`btn btn-xs ${autoSound ? "btn-primary" : "btn-ghost"}`}
          onClick={toggleAutoSound}
          title="Automatically play pronunciation when text is selected"
        >
          Auto-sound: {autoSound ? "ON" : "OFF"}
        </button>
        <VoicePicker compact />
        {dictEntry?.ipa && <span className="ipa-badge">{dictEntry.ipa}</span>}
      </div>

      <div className="popup-body">
        {/* Wikipedia / Wikimedia Translator (first section below auto-toggle buttons) */}
        <section className="popup-section">
          <div className="section-label-row">
            <span className="section-label">Wikipedia Translator</span>
            <span className="pill pill-muted">Wikimedia</span>
          </div>

          {wikiLoading ? (
            <div className="muted-text">Translating…</div>
          ) : wikiResult ? (
            <div className="wiki-card">
              {wikiResult.translation && (
                <div
                  className="wiki-translation"
                  dir={isRtlTarget ? "rtl" : "auto"}
                >
                  {wikiResult.translation}
                </div>
              )}
              {wikiResult.wikiExtract && (
                <div className="wiki-extract">
                  {wikiResult.wikiTitle && (
                    <strong className="wiki-title">
                      {wikiResult.wikiTitle}
                      {wikiResult.wikiTranslatedTitle &&
                      wikiResult.wikiTranslatedTitle !== wikiResult.translation
                        ? ` (${wikiResult.wikiTranslatedTitle})`
                        : ""}
                      :{" "}
                    </strong>
                  )}
                  <span>{wikiResult.wikiExtract}</span>
                </div>
              )}
            </div>
          ) : wikiChecked ? (
            <div className="muted-text">No Wikimedia translation available.</div>
          ) : null}
        </section>

        {/* Dictionary Section */}
        {selection.kind === "word" ? (
          <section className="popup-section">
            <div className="section-label">Dictionary</div>
            {dictLoading ? (
              <div className="muted-text">Looking up "{selection.lemma}"…</div>
            ) : dictEntry && dictEntry.meanings.length > 0 ? (
              <div className="dict-meanings">
                {dictEntry.meanings.slice(0, 2).map((m, idx) => (
                  <div key={`${m.partOfSpeech}-${idx}`} className="dict-meaning">
                    <span className="pos-badge">{m.partOfSpeech}</span>
                    <span>{m.definitions[0]?.definition}</span>
                  </div>
                ))}
              </div>
            ) : dictChecked ? (
              <div className="muted-text">
                No dictionary entry found for "{selection.lemma}".
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Context Sentence Preview */}
        <section className="popup-section">
          <div className="section-label">
            Context (Page {selection.pageNumber})
          </div>
          <div className="context-quote">“{selection.sentence}”</div>
        </section>

        {/* AI Context Explanation & Translation Section */}
        <section className="popup-section">
          <div className="section-label-row">
            <span className="section-label">Translation & Context (AI)</span>
            {activeProvider ? (
              <span
                className={`provider-badge ${activeProvider.kind === "local" ? "badge-local" : "badge-cloud"}`}
              >
                {activeProvider.kind === "local" ? "Local" : "Cloud"}:{" "}
                {activeProvider.label}
              </span>
            ) : (
              <button
                type="button"
                className="link-btn"
                onClick={onOpenSettings}
              >
                Configure AI provider…
              </button>
            )}
          </div>

          {!aiResult && !aiLoading && !aiError && (
            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={activeProvider ? handleExplainClick : onOpenSettings}
            >
              {activeProvider
                ? "Explain in Context & Translate"
                : "Set up AI Translator (Ollama / Gemini)"}
            </button>
          )}

          {aiLoading && (
            <div className="ai-streaming-box">
              <div className="ai-streaming-top">
                <span className="ai-loading-label">
                  Translating & analyzing context…
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={handleCancelExplain}
                >
                  Cancel
                </button>
              </div>
              <div className="ai-loading-bar" aria-hidden />
            </div>
          )}

          {aiError && (
            <div className="error-banner">
              <div>{aiError}</div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                style={{ marginTop: "6px" }}
                onClick={handleExplainClick}
              >
                Retry
              </button>
            </div>
          )}

          {aiResult && (
            <div className="ai-result-card">
              <div className="ai-translation-row">
                <span
                  className="ai-translation"
                  dir={isRtlTarget ? "rtl" : "auto"}
                >
                  {aiResult.explanation.translation}
                </span>
                <div className="ai-tags">
                  {aiResult.fromCache && (
                    <span className="pill pill-muted">cached</span>
                  )}
                  {aiResult.fallbackUsed && (
                    <span className="pill pill-warn">
                      fallback: {aiResult.providerLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="ai-field">
                <div className="ai-field-label">In this context</div>
                <div className="ai-field-body">
                  {aiResult.explanation.meaningInContext}
                </div>
              </div>

              <div className="ai-field">
                <div className="ai-field-label">Simple explanation</div>
                <div className="ai-field-body">
                  {aiResult.explanation.simpleExplanation}
                </div>
              </div>

              {aiResult.explanation.example && (
                <div className="ai-field">
                  <div className="ai-field-label">Example</div>
                  <div className="ai-field-body ai-example">
                    {aiResult.explanation.example}
                  </div>
                </div>
              )}

              {aiResult.explanation.otherCommonMeanings.length > 0 && (
                <div className="ai-field">
                  <div className="ai-field-label">Other senses</div>
                  <ul className="ai-sense-list">
                    {aiResult.explanation.otherCommonMeanings.map((sense) => (
                      <li key={sense}>{sense}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="popup-footer">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => onAskAIAboutSelection(selection)}
        >
          Ask AI
        </button>
        <button
          type="button"
          className={`btn ${savedFlag ? "btn-success" : "btn-primary"}`}
          disabled={savedFlag}
          onClick={() => {
            void handleSaveWord();
          }}
        >
          {savedFlag ? "Saved ✓" : "Save Word"}
        </button>
      </div>
    </div>
  );
};

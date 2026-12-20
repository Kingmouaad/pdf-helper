import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  AIStateSnapshot,
  DictionaryEntry,
  ExplainResult,
  SavedWord,
  SelectionContext,
  WikipediaTranslateResult,
} from "../shared/types";
import { playPronunciation, stopPronunciation } from "../audio/pronunciation";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { Icon } from "./Icon";
import { VoicePicker } from "./VoicePicker";
import "../styles/popup.css";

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

/**
 * Where to put a popup of the measured size: below the anchor, else above it,
 * else pinned to the bottom edge so its buttons stay on screen.
 */
export function popupPosition(
  anchor: { left: number; top: number; bottom: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 12,
  gap = 8
): { left: number; top: number } {
  const left = Math.max(
    margin,
    Math.min(anchor.left, viewport.width - size.width - margin)
  );
  const below = anchor.bottom + gap;
  const above = anchor.top - gap - size.height;
  const lowest = viewport.height - margin - size.height;
  const top =
    below <= lowest ? below : above >= margin ? above : Math.max(margin, lowest);
  return { left, top };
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
  const savingRef = useRef(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });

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

  useEscapeKey(onClose);

  // Place from the measured size, again whenever content or the window resizes.
  useLayoutEffect(() => {
    const el = popupRef.current;
    if (!el) return;
    const place = () =>
      setPosition(
        popupPosition(
          selection.anchorRect,
          // offset sizes ignore the pop-in scale animation
          { width: el.offsetWidth, height: el.offsetHeight },
          { width: window.innerWidth, height: window.innerHeight }
        )
      );
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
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
    if (savedFlag || savingRef.current) return; // a repeated S must not save twice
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

    savingRef.current = true;
    try {
      await window.pdfReaderAPI.saveWord(record);
    } finally {
      savingRef.current = false;
    }
    setSavedFlag(true);
    onWordSaved(record);
  };

  // S save, P pronounce, A ask AI. Re-subscribed each render so the handlers are current.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement;
      if (target.isContentEditable || target.closest?.("input, textarea, select")) return;
      if (document.querySelector(".modal-backdrop")) return;
      const action = {
        s: () => void handleSaveWord(),
        p: handlePronounceClick,
        a: () => onAskAIAboutSelection(selection),
      }[e.key.toLowerCase()];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const targetLang = aiState.settings.targetLanguage || "ar";
  const dir = targetLang === "ar" ? "rtl" : "auto";
  const exp = aiResult?.explanation;
  const translation = exp?.translation || wikiResult?.translation;
  const partOfSpeech =
    dictEntry?.meanings?.[0]?.partOfSpeech || exp?.partOfSpeech || selection.kind;

  return (
    <div
      ref={popupRef}
      className="selection-popup"
      style={position}
      role="dialog"
      aria-label="Word lookup"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="vp-header">
        <div className="vp-title">
          <strong className="vp-word">{selection.selectedText}</strong>
          <span className="vp-muted">
            {dictEntry?.ipa ? `${dictEntry.ipa} · ` : ""}
            {partOfSpeech}
          </span>
          {selection.kind === "word" &&
            selection.lemma !== selection.normalizedText.toLowerCase() && (
              <span className="pill pill-muted" title="Lemmatized base form">
                → {selection.lemma}
              </span>
            )}
        </div>
        <button
          type="button"
          className={`vp-icon-btn ${isSpeaking ? "is-speaking" : ""}`}
          onClick={handlePronounceClick}
          title="Pronounce with local Kokoro voice (P)"
          aria-label="Pronounce"
          aria-keyshortcuts="P"
        >
          <Icon name="speaker" size={18} />
        </button>
        <button
          type="button"
          className="vp-icon-btn"
          onClick={onClose}
          aria-label="Close popup"
          title="Close (Esc)"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="vp-body">
        <div className="vp-translation-row">
          {wikiResult?.imageDataUrl && (
            <img
              className="vp-picture"
              src={wikiResult.imageDataUrl}
              alt={wikiResult.wikiTitle ?? selection.selectedText}
            />
          )}
          {translation ? (
            <div
              className={`vp-translation ${translation.length > 40 ? "is-long" : ""}`}
              dir={dir}
              lang={targetLang}
              title={exp?.translation ? "AI translation" : "Wikimedia translation"}
            >
              {translation}
            </div>
          ) : (
            <div className="vp-muted vp-translation-empty">
              {wikiLoading || aiLoading ? "Translating…" : "No translation available."}
            </div>
          )}
        </div>

        <section className="vp-block" aria-live="polite">
          <div className="vp-label-row">
            <span className="vp-muted">In this sentence</span>
            {activeProvider ? (
              <span
                className={`provider-badge ${activeProvider.kind === "local" ? "badge-local" : "badge-cloud"}`}
              >
                {activeProvider.kind === "local" ? "Local" : "Cloud"}:{" "}
                {activeProvider.label}
              </span>
            ) : (
              <button type="button" className="link-btn" onClick={onOpenSettings}>
                Configure AI provider…
              </button>
            )}
          </div>

          {exp && <div>{exp.meaningInContext}</div>}

          {aiResult && (aiResult.fromCache || aiResult.fallbackUsed) && (
            <div className="vp-label-row">
              {aiResult.fromCache && <span className="pill pill-muted">cached</span>}
              {aiResult.fallbackUsed && (
                <span className="pill pill-warn">
                  fallback: {aiResult.providerLabel}
                </span>
              )}
            </div>
          )}

          {!aiResult && !aiLoading && !aiError && (
            <button
              type="button"
              className="btn btn-ghost vp-btn"
              onClick={activeProvider ? handleExplainClick : onOpenSettings}
            >
              {activeProvider
                ? "Explain in context & translate"
                : "Set up AI translator (Ollama / Gemini)"}
            </button>
          )}

          {aiLoading && (
            <>
              <div className="vp-label-row">
                <span className="vp-muted">Translating & analyzing context…</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={handleCancelExplain}
                >
                  Cancel
                </button>
              </div>
              <div className="vp-loading-bar" aria-hidden />
            </>
          )}

          {aiError && (
            <div className="vp-error">
              <span>{aiError}</span>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={handleExplainClick}
              >
                Retry
              </button>
            </div>
          )}
        </section>

        <div className="vp-folds">
          {exp && (
            <details>
              <summary>Explanation</summary>
              <div className="vp-fold-body">
                <div>
                  <div className="vp-muted">Simple explanation</div>
                  {exp.simpleExplanation}
                </div>
                {exp.example && (
                  <div>
                    <div className="vp-muted">Example</div>
                    <em>{exp.example}</em>
                  </div>
                )}
                {exp.otherCommonMeanings.length > 0 && (
                  <div>
                    <div className="vp-muted">Other senses</div>
                    <ul>
                      {exp.otherCommonMeanings.map((sense) => (
                        <li key={sense}>{sense}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>
          )}

          {selection.kind === "word" && (
            <details>
              <summary>Dictionary</summary>
              <div className="vp-fold-body">
                {dictLoading ? (
                  <div className="vp-muted">Looking up "{selection.lemma}"…</div>
                ) : dictEntry && dictEntry.meanings.length > 0 ? (
                  dictEntry.meanings.slice(0, 2).map((m, idx) => (
                    <div key={`${m.partOfSpeech}-${idx}`}>
                      <span className="pos-badge">{m.partOfSpeech}</span>
                      {m.definitions[0]?.definition}
                    </div>
                  ))
                ) : dictChecked ? (
                  <div className="vp-muted">
                    No dictionary entry found for "{selection.lemma}".
                  </div>
                ) : null}
              </div>
            </details>
          )}

          <details>
            <summary>Wikipedia</summary>
            <div className="vp-fold-body">
              {wikiLoading ? (
                <div className="vp-muted">Translating…</div>
              ) : wikiResult ? (
                <>
                  {wikiResult.translation && (
                    <div className="vp-wiki-translation" dir={dir} lang={targetLang}>
                      {wikiResult.translation}
                    </div>
                  )}
                  {wikiResult.wikiExtract && (
                    <div>
                      {wikiResult.wikiTitle && (
                        <strong>
                          {wikiResult.wikiTitle}
                          {wikiResult.wikiTranslatedTitle &&
                          wikiResult.wikiTranslatedTitle !== wikiResult.translation
                            ? ` (${wikiResult.wikiTranslatedTitle})`
                            : ""}
                          :{" "}
                        </strong>
                      )}
                      {wikiResult.wikiExtract}
                    </div>
                  )}
                </>
              ) : wikiChecked ? (
                <div className="vp-muted">No Wikimedia translation available.</div>
              ) : null}
            </div>
          </details>

          <details>
            <summary>Sentence</summary>
            <div className="vp-fold-body">
              <div className="vp-muted">Page {selection.pageNumber}</div>
              <div className="vp-quote">“{selection.sentence}”</div>
            </div>
          </details>

          <details>
            <summary>Settings</summary>
            <div className="vp-fold-body">
              <label className="vp-check">
                <input
                  type="checkbox"
                  checked={autoTranslate}
                  onChange={toggleAutoTranslate}
                />
                Auto-translate on selection
              </label>
              <label className="vp-check">
                <input type="checkbox" checked={autoSound} onChange={toggleAutoSound} />
                Auto-play pronunciation
              </label>
              <VoicePicker />
            </div>
          </details>
        </div>
      </div>

      <div className="vp-footer">
        <button
          type="button"
          className={`btn vp-btn vp-save ${savedFlag ? "btn-success" : "btn-primary"}`}
          disabled={savedFlag}
          aria-keyshortcuts="S"
          onClick={() => {
            void handleSaveWord();
          }}
        >
          {savedFlag ? "Saved" : "Save word · S"}
        </button>
        <button
          type="button"
          className="btn btn-ghost vp-btn"
          aria-keyshortcuts="A"
          onClick={() => onAskAIAboutSelection(selection)}
        >
          Ask AI · A
        </button>
      </div>
    </div>
  );
};

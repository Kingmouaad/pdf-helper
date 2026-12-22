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
import { getTtsStatus, prefetchKokoroModel } from "../audio/kokoroTts";
import { playPronunciation, stopPronunciation } from "../audio/pronunciation";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { Icon } from "./Icon";
import { VoicePicker } from "./VoicePicker";
import { btn, LINK_BTN, PILL, PILL_MUTED, POS_BADGE, providerBadge } from "./ui";

const ICON_BTN =
  "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border hover:bg-surface-hover";
const FOLD = "group open:basis-full";
const FOLD_SUMMARY =
  "inline-block cursor-pointer list-none rounded-xl border border-line px-3 py-[7px] text-muted select-none group-open:text-ink after:content-['_▾'] group-open:after:content-['_▴'] hover:bg-surface-hover";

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

export const autoSoundOn = () => readBoolPref(AUTO_SOUND_KEY, true);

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
    autoSoundOn()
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

  // With automatic sound off, the voice model is loaded here, not before.
  useEffect(() => {
    if (getTtsStatus().status === "idle") prefetchKokoroModel();
  }, []);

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
      if (document.querySelector("[data-modal]")) return;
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
      className="fixed z-80 flex max-h-[75vh] w-[min(380px,calc(100vw-24px))] animate-[pop-in_0.16s_var(--ease-out)] flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface text-sm leading-[1.5] shadow-pop"
      data-ui="popup"
      style={position}
      role="dialog"
      aria-label="Word lookup"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1.5 pt-3 pr-3 pl-[18px]">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <strong className="text-[17px] font-semibold wrap-anywhere">{selection.selectedText}</strong>
          <span className="text-muted">
            {dictEntry?.ipa ? `${dictEntry.ipa} · ` : ""}
            {partOfSpeech}
          </span>
          {selection.kind === "word" &&
            selection.lemma !== selection.normalizedText.toLowerCase() && (
              <span className={PILL_MUTED} title="Lemmatized base form">
                → {selection.lemma}
              </span>
            )}
        </div>
        <button
          type="button"
          className={`${ICON_BTN} ${isSpeaking ? "border-accent text-accent" : "border-line-strong text-ink"}`}
          onClick={handlePronounceClick}
          title="Pronounce with local Kokoro voice (P)"
          aria-label="Pronounce"
          aria-keyshortcuts="P"
        >
          <Icon name="speaker" size={18} />
        </button>
        <button
          type="button"
          className={`${ICON_BTN} border-line-strong text-ink`}
          onClick={onClose}
          aria-label="Close popup"
          title="Close (Esc)"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-[18px] py-3 *:shrink-0">
        <div className="flex min-h-16 items-center gap-3">
          {wikiResult?.imageDataUrl && (
            <img
              className="h-16 w-24 shrink-0 rounded-xl bg-white object-contain"
              src={wikiResult.imageDataUrl}
              alt={wikiResult.wikiTitle ?? selection.selectedText}
            />
          )}
          {translation ? (
            <div
              className={`min-w-0 flex-1 font-arabic leading-[1.6] font-bold wrap-anywhere text-accent-hover ${
                translation.length > 40 ? "text-[19px]" : "text-[28px]"
              }`}
              dir={dir}
              lang={targetLang}
              title={exp?.translation ? "AI translation" : "Wikimedia translation"}
            >
              {translation}
            </div>
          ) : (
            <div className="flex-1 text-muted">
              {wikiLoading || aiLoading ? "Translating…" : "No translation available."}
            </div>
          )}
        </div>

        <section className="flex flex-col gap-1.5" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted">In this sentence</span>
            {activeProvider ? (
              <span
                className={providerBadge(activeProvider.kind)}
              >
                {activeProvider.kind === "local" ? "Local" : "Cloud"}:{" "}
                {activeProvider.label}
              </span>
            ) : (
              <button type="button" className={LINK_BTN} onClick={onOpenSettings}>
                Configure AI provider…
              </button>
            )}
          </div>

          {exp && <div>{exp.meaningInContext}</div>}

          {aiResult && (aiResult.fromCache || aiResult.fallbackUsed) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {aiResult.fromCache && <span className={PILL_MUTED}>cached</span>}
              {aiResult.fallbackUsed && (
                <span className={`${PILL} bg-[rgba(245,158,11,0.2)] text-[#fcd34d]`}>
                  fallback: {aiResult.providerLabel}
                </span>
              )}
            </div>
          )}

          {!aiResult && !aiLoading && !aiError && (
            <button
              type="button"
              className={btn("ghost", "popup")}
              onClick={activeProvider ? handleExplainClick : onOpenSettings}
            >
              {activeProvider
                ? "Explain in context & translate"
                : "Set up AI translator (Ollama / Gemini)"}
            </button>
          )}

          {aiLoading && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted">Translating & analyzing context…</span>
                <button
                  type="button"
                  className={btn("ghost", "xs")}
                  onClick={handleCancelExplain}
                >
                  Cancel
                </button>
              </div>
              <div className="h-[3px] animate-shimmer rounded-full bg-[linear-gradient(90deg,transparent,var(--color-accent),transparent)] bg-size-[200%_100%]" aria-hidden />
            </>
          )}

          {aiError && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-danger px-2.5 py-2">
              <span>{aiError}</span>
              <button
                type="button"
                className={btn("ghost", "xs")}
                onClick={handleExplainClick}
              >
                Retry
              </button>
            </div>
          )}
        </section>

        <div className="flex flex-wrap gap-2">
          {exp && (
            <details className={FOLD}>
              <summary className={FOLD_SUMMARY}>Explanation</summary>
              <div className="flex flex-col gap-2 px-0.5 pt-2">
                <div>
                  <div className="text-muted">Simple explanation</div>
                  {exp.simpleExplanation}
                </div>
                {exp.example && (
                  <div>
                    <div className="text-muted">Example</div>
                    <em>{exp.example}</em>
                  </div>
                )}
                {exp.otherCommonMeanings.length > 0 && (
                  <div>
                    <div className="text-muted">Other senses</div>
                    <ul className="mt-0.5 list-disc pl-[18px]">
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
            <details className={FOLD}>
              <summary className={FOLD_SUMMARY}>Dictionary</summary>
              <div className="flex flex-col gap-2 px-0.5 pt-2">
                {dictLoading ? (
                  <div className="text-muted">Looking up "{selection.lemma}"…</div>
                ) : dictEntry && dictEntry.meanings.length > 0 ? (
                  dictEntry.meanings.slice(0, 2).map((m, idx) => (
                    <div key={`${m.partOfSpeech}-${idx}`}>
                      <span className={POS_BADGE}>{m.partOfSpeech}</span>
                      {m.definitions[0]?.definition}
                    </div>
                  ))
                ) : dictChecked ? (
                  <div className="text-muted">
                    No dictionary entry found for "{selection.lemma}".
                  </div>
                ) : null}
              </div>
            </details>
          )}

          <details className={FOLD}>
            <summary className={FOLD_SUMMARY}>Wikipedia</summary>
            <div className="flex flex-col gap-2 px-0.5 pt-2">
              {wikiLoading ? (
                <div className="text-muted">Translating…</div>
              ) : wikiResult ? (
                <>
                  {wikiResult.translation && (
                    <div className="font-arabic text-lg font-bold" dir={dir} lang={targetLang}>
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
                <div className="text-muted">No Wikimedia translation available.</div>
              ) : null}
            </div>
          </details>

          <details className={FOLD}>
            <summary className={FOLD_SUMMARY}>Sentence</summary>
            <div className="flex flex-col gap-2 px-0.5 pt-2">
              <div className="text-muted">Page {selection.pageNumber}</div>
              <div className="border-l-2 border-accent pl-2.5">“{selection.sentence}”</div>
            </div>
          </details>

          <details className={FOLD}>
            <summary className={FOLD_SUMMARY}>Settings</summary>
            <div className="flex flex-col gap-2 px-0.5 pt-2">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={autoTranslate}
                  onChange={toggleAutoTranslate}
                />
                Auto-translate on selection
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={autoSound}
                  onChange={toggleAutoSound}
                />
                Auto-play pronunciation
              </label>
              <VoicePicker />
            </div>
          </details>
        </div>
      </div>

      <div className="flex gap-2 border-t border-line px-[18px] pt-3 pb-4">
        <button
          type="button"
          className={`flex-1 ${btn(savedFlag ? "success" : "primary", "popup")}`}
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
          className={btn("ghost", "popup")}
          aria-keyshortcuts="A"
          onClick={() => onAskAIAboutSelection(selection)}
        >
          Ask AI · A
        </button>
      </div>
    </div>
  );
};

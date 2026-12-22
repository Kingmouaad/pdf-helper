import React, { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type {
  AIStateSnapshot,
  AITerm,
  AIToolResult,
  ChatMessage,
  ProviderSummary,
  QuizAnswer,
} from "../shared/types";
import { extractPageContextWindow } from "../pdf/pageContext";
import { lemmatizeWord } from "../pdf/lemmatizer";
import { checkPages, type ChapterSpan } from "../pdf/viewerUtils";
import { speakSentences, splitSentences, stopPronunciation } from "../audio/pronunciation";
import {
  resultToText,
  stripMarkdown,
  TOOL_LABELS,
  TOOL_QUESTIONS,
  type PanelTool,
} from "./ai/text";
import { ToolCard } from "./ai/ToolCard";
import { Icon } from "./Icon";
import { MarkdownContent } from "./MarkdownContent";
import { VoicePicker } from "./VoicePicker";
import {
  aiBtn,
  AI_NOTE,
  ERROR_BANNER,
  MUTED,
  PANEL,
  PANEL_ACTIONS,
  PANEL_HEADER,
  PANEL_TITLE,
} from "./ui";

interface AskAIPanelProps {
  pdfDoc: PDFDocumentProxy;
  currentPage: number;
  aiState: AIStateSnapshot;
  attachedSelection: string | null;
  onClearAttachedSelection: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
  attachedImage: string | null;
  onClearAttachedImage: () => void;
  onRequestFigureSelect: () => void;
  /** Set when the reader asks to check a chapter. */
  chapterCheck: ChapterSpan | null;
  onClearChapterCheck: () => void;
  documentTitle: string;
  documentPath: string;
  onWordSaved: () => void;
  onGoToPage: (page: number) => void;
}

interface Question {
  page: number;
  question: string;
  tool?: PanelTool;
  image?: string;
  hint?: boolean; // hint before the answer
  check?: boolean; // part of a chapter check
  harder?: boolean; // quiz
}

/** A chapter check: missed questions first, then one new question for each page. */
interface ChapterCheck {
  steps: Array<{ page: number; missed?: QuizAnswer }>;
  index: number;
  right: number; // on the first try
}

const CHECK_QUESTIONS = 5;

interface Turn extends Question {
  id: string;
  answer: string; // streamed chat text
  result?: AIToolResult; // tool card
  context?: string; // page text a card was made from
  picked?: number; // quiz choice
  provider?: { label: string; kind: "local" | "cloud"; fallbackUsed?: boolean };
  pending: boolean;
  error?: string;
}

const READ_ALOUD_KEY = "pdf-vocab-reader:read-aloud";
const HINT_FIRST_KEY = "pdf-vocab-reader:hint-first";

function loadFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

function saveFlag(key: string, on: boolean): void {
  try {
    window.localStorage.setItem(key, String(on));
  } catch {
    // private mode: the switch still works for this session
  }
}

const Switch: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({
  on,
  onClick,
  children,
}) => (
  <button type="button" role="switch" aria-checked={on} className={aiBtn.switch} onClick={onClick}>
    <span className="relative h-[18px] w-[30px] rounded-full bg-line-strong group-aria-checked/switch:bg-accent after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-ink after:transition-transform after:duration-150 after:ease-out after:content-[''] group-aria-checked/switch:after:[transform:translateX(12px)]" aria-hidden="true" />
    {children}
  </button>
);

function toMessages(turns: Turn[]): ChatMessage[] {
  return turns.flatMap((t) => {
    const reply = t.result ? resultToText(t.result, t.picked) : t.answer;
    // Skipping failed turns entirely keeps user/assistant roles alternating.
    return reply
      ? [
          { role: "user" as const, content: t.question },
          { role: "assistant" as const, content: reply },
        ]
      : [];
  });
}

/** Never promises "this computer" when a cloud provider could take over as fallback. */
export function privacyNotice(
  active: ProviderSummary,
  all: ProviderSummary[]
): { text: string; local: boolean } {
  if (active.kind === "cloud") {
    return { text: `Cloud: your text or picture is sent to ${active.label}`, local: false };
  }
  if (all.some((p) => p.kind === "cloud")) {
    return { text: "Local, may fall back to cloud", local: false };
  }
  // A "local" provider can still point at another machine.
  const here = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i.test(active.baseUrl);
  return here
    ? { text: "Local: stays on this computer", local: true }
    : { text: `Local: sent over your network to ${active.label}`, local: false };
}

const Panel: React.FC<AskAIPanelProps> = ({
  pdfDoc,
  currentPage,
  aiState,
  attachedSelection,
  onClearAttachedSelection,
  onOpenSettings,
  onClose,
  attachedImage,
  onClearAttachedImage,
  onRequestFigureSelect,
  chapterCheck,
  onClearChapterCheck,
  documentTitle,
  documentPath,
  onWordSaved,
  onGoToPage,
}) => {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [readAloud, setReadAloud] = useState(() => loadFlag(READ_ALOUD_KEY));
  const [hintFirst, setHintFirst] = useState(() => loadFlag(HINT_FIRST_KEY));
  const [check, setCheck] = useState<ChapterCheck | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const activeRequestIdRef = useRef<string | null>(null);
  const answerRef = useRef("");
  const speakRunRef = useRef(0);
  const lastTurnRef = useRef<HTMLElement | null>(null);

  const activeProvider =
    aiState.providers.find((p) => p.id === aiState.settings.activeProviderId) ??
    aiState.providers[0] ??
    null;
  const privacy = activeProvider && privacyNotice(activeProvider, aiState.providers);
  const targetLanguage = aiState.settings.targetLanguage || "ar";
  const busy = turns.some((t) => t.pending);
  const lastTool = turns[turns.length - 1]?.tool;

  const patch = (id: string, changes: Partial<Turn>) =>
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...changes } : t)));

  const stopSpeech = () => {
    speakRunRef.current += 1;
    stopPronunciation();
    setSpeakingId(null);
    setPreparing(null);
  };

  const speak = async (id: string, text: string) => {
    const run = ++speakRunRef.current;
    setSpeakingId(id);
    setVoiceError(null);
    const spoken = await speakSentences(text, (ready, total) => {
      if (run === speakRunRef.current) setPreparing(ready < total ? `${ready + 1}/${total}` : null);
    }).catch(() => false);
    if (run !== speakRunRef.current) return;
    setSpeakingId(null);
    setPreparing(null);
    if (!spoken) setVoiceError("Nothing could be read aloud. The voice reads English only.");
  };

  // Reads storage, not state: the stream listener below is bound once.
  const autoSpeak = (id: string, text: string) => {
    if (loadFlag(READ_ALOUD_KEY)) void speak(id, text);
  };

  const toggleReadAloud = () => {
    const next = !readAloud;
    setReadAloud(next);
    saveFlag(READ_ALOUD_KEY, next);
    if (!next) stopSpeech();
  };

  const cancelRequest = () => {
    const id = activeRequestIdRef.current;
    if (!id) return;
    activeRequestIdRef.current = null;
    void window.pdfReaderAPI.cancelAIRequest(id);
    setTurns((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, pending: false, error: t.answer ? undefined : "Stopped." }
          : t
      )
    );
  };

  const ask = async (q: Question, history: Turn[] = turns) => {
    cancelRequest();
    stopSpeech();
    const id = crypto.randomUUID();
    const { page, question, tool, image, hint, check, harder } = q;
    setTurns((prev) => [
      ...prev,
      {
        id,
        page,
        question,
        tool,
        image,
        hint,
        check,
        harder,
        answer: "",
        pending: Boolean(activeProvider),
        error: activeProvider ? undefined : "No AI provider is configured.",
      },
    ]);
    if (!activeProvider) return;
    activeRequestIdRef.current = id;
    answerRef.current = "";

    try {
      const context = (await extractPageContextWindow(pdfDoc, page)).text;
      if (activeRequestIdRef.current !== id) return;
      // A chapter check is about the page, not about the text selected before it.
      const selection = check ? undefined : (attachedSelection ?? undefined);

      if (!tool) {
        await window.pdfReaderAPI.startChat(id, {
          messages: [...toMessages(history), { role: "user", content: question }],
          pageContext: context,
          selection,
          hintFirst: hint,
        });
        return;
      }

      const response = await window.pdfReaderAPI.runAITool(id, {
        tool,
        pageContext: context,
        pageNumber: page,
        selection,
        imageDataUrl: image,
        harder,
        asked: turns.flatMap((t) =>
          t.page === page && t.result?.tool === "quiz" ? [t.result.question] : []
        ),
        targetLanguage,
      });
      if (activeRequestIdRef.current !== id) return;
      activeRequestIdRef.current = null;
      patch(id, {
        pending: false,
        result: response.result,
        context,
        provider: {
          label: response.providerLabel,
          kind: response.providerKind,
          fallbackUsed: response.fallbackUsed,
        },
      });
      autoSpeak(id, resultToText(response.result));
    } catch (err) {
      if (activeRequestIdRef.current !== id) return;
      activeRequestIdRef.current = null;
      patch(id, {
        pending: false,
        error:
          err instanceof Error
            ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")
            : "The request failed.",
      });
    }
  };

  useEffect(
    () =>
      window.pdfReaderAPI.onChatStream((ev) => {
        const id = activeRequestIdRef.current;
        if (!id || ev.requestId !== id) return;

        answerRef.current += ev.chunk ?? "";
        const answer = answerRef.current;
        const changes: Partial<Turn> = { answer, pending: !ev.done };
        if (ev.providerLabel && ev.providerKind) {
          changes.provider = {
            label: ev.providerLabel,
            kind: ev.providerKind,
            fallbackUsed: ev.fallbackUsed,
          };
        }
        if (ev.error) changes.error = ev.error;
        else if (ev.done && !answer) changes.error = "No answer was received.";
        patch(id, changes);

        if (ev.done) {
          activeRequestIdRef.current = null;
          if (!ev.error) autoSpeak(id, stripMarkdown(answer));
        }
      }),
    []
  );

  useEffect(
    () => () => {
      if (activeRequestIdRef.current) {
        void window.pdfReaderAPI.cancelAIRequest(activeRequestIdRef.current);
        activeRequestIdRef.current = null;
      }
      stopPronunciation();
    },
    []
  );

  useEffect(() => {
    if (!attachedImage) return;
    // Deferred so StrictMode's mount/unmount/mount sends the picture only once.
    const timer = window.setTimeout(() => {
      void ask({
        page: currentPage,
        question: TOOL_QUESTIONS["explain-figure"],
        tool: "explain-figure",
        image: attachedImage,
      });
      onClearAttachedImage();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [attachedImage]);

  // Again when a tool card arrives: the empty turn was too short to scroll to the top.
  const lastHasCard = Boolean(turns[turns.length - 1]?.result);
  useEffect(() => {
    lastTurnRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [turns.length, lastHasCard]);

  const askStep = (step: ChapterCheck["steps"][number]) => {
    if (!step.missed) {
      void ask({ page: step.page, question: TOOL_QUESTIONS.quiz, tool: "quiz", check: true });
      return;
    }
    cancelRequest();
    stopSpeech();
    const turn: Turn = {
      id: crypto.randomUUID(),
      page: step.page,
      question: "A question you missed before",
      tool: "quiz",
      check: true,
      answer: "",
      result: step.missed.quiz,
      pending: false,
    };
    setTurns((prev) => [...prev, turn]);
  };

  const startCheck = async (span: ChapterSpan) => {
    setCheckError(null);
    const missed = await window.pdfReaderAPI.listMissedQuestions(documentPath).catch((err) => {
      console.warn("Loading missed questions failed:", err);
      return [];
    });
    const again = missed
      .filter((m) => m.pageNumber >= span.start && m.pageNumber <= span.end)
      .slice(0, CHECK_QUESTIONS)
      .map((m) => ({ page: m.pageNumber, missed: m }));
    const steps: ChapterCheck["steps"] = [
      ...again,
      ...checkPages(span, CHECK_QUESTIONS - again.length).map((page) => ({ page })),
    ];
    setCheck({ steps, index: 0, right: 0 });
    askStep(steps[0]);
  };

  useEffect(() => {
    if (!chapterCheck) return;
    // Deferred for the same reason as the picture above.
    const timer = window.setTimeout(() => {
      void startCheck(chapterCheck);
      onClearChapterCheck();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [chapterCheck]);

  const checkTurn = check && turns.filter((t) => t.check).at(-1);
  const checkDone = check !== null && check.index >= check.steps.length;

  /** The next question starts only when asked for: each one is an AI call. */
  const nextStep = () => {
    if (!check) return;
    if (checkTurn?.pending) cancelRequest();
    const index = check.index + 1;
    setCheck({ ...check, index });
    if (index < check.steps.length) askStep(check.steps[index]);
  };

  const stopCheck = () => {
    if (checkTurn?.pending) cancelRequest();
    setCheck(null);
  };

  const pick = (turn: Turn, picked: number) => {
    patch(turn.id, { picked });
    // Only the first choice counts: after it, the card says what is right.
    if (!turn.check || turn.picked !== undefined || turn.result?.tool !== "quiz") return;
    const correct = picked === turn.result.correctIndex;
    if (correct) setCheck((prev) => prev && { ...prev, right: prev.right + 1 });
    window.pdfReaderAPI
      .saveQuizAnswer({ documentPath, pageNumber: turn.page, quiz: turn.result, correct })
      .catch((err) => {
        console.warn("Saving the quiz answer failed:", err);
        setCheckError("Your answer was not saved, so this question may not come back.");
      });
  };

  const runTool = (tool: PanelTool) => {
    if (tool === "explain-figure") onRequestFigureSelect();
    else void ask({ page: currentPage, question: TOOL_QUESTIONS[tool], tool });
  };

  const send = () => {
    const question = input.trim();
    if (!question || busy || !activeProvider) return;
    setInput("");
    void ask({ page: currentPage, question, hint: hintFirst });
  };

  const saveTerm = async (turn: Turn, term: AITerm) => {
    const pageText = (turn.context ?? "")
      .replace(/\[Page \d+\]/g, "\n\n")
      .replace(/([^\n])\n(?!\n)/g, "$1 ");
    const needle = term.term.toLowerCase();
    await window.pdfReaderAPI.saveWord({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      word: await lemmatizeWord(term.term),
      selectedText: term.term,
      translation: term.translation,
      translationLang: targetLanguage,
      translatedBy: turn.provider?.label,
      contextSentence:
        splitSentences(pageText, 600).find((s) => s.toLowerCase().includes(needle)) ?? "",
      documentTitle,
      documentPath,
      pageNumber: turn.page,
      savedAt: new Date().toISOString(),
    });
    onWordSaved();
  };

  return (
    <aside className={`w-[440px] max-w-[50vw] ${PANEL}`} data-ui="panel" aria-label="Ask AI Panel">
      <div className={PANEL_HEADER}>
        <div className={PANEL_TITLE}>Ask AI</div>
        <div className={PANEL_ACTIONS}>
          {turns.length > 0 && (
            <button
              type="button"
              className={aiBtn.plain}
              onClick={() => {
                cancelRequest();
                stopSpeech();
                setTurns([]);
                setCheck(null);
              }}
            >
              Clear
            </button>
          )}
          <button type="button" className={aiBtn.plain} onClick={onClose} aria-label="Close Ask AI">
            <Icon name="close" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 border-b border-line bg-black/12 px-3.5 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {privacy ? (
            <>
              <span className={`flex-[1_1_200px] text-muted before:mr-2 before:inline-block before:size-2 before:rounded-full before:content-[''] ${
                  privacy.local ? "before:bg-[#5bc08a]" : "before:bg-info"
                }`}>
                {privacy.text}
              </span>
              <button type="button" className={aiBtn.plain} onClick={onOpenSettings}>
                Settings
              </button>
            </>
          ) : (
            <>
              <span className={AI_NOTE}>No AI provider configured</span>
              <button type="button" className={aiBtn.primary} onClick={onOpenSettings}>
                Add provider
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Switch on={readAloud} onClick={toggleReadAloud}>
            Read answers aloud
          </Switch>
          <Switch
            on={hintFirst}
            onClick={() => {
              setHintFirst(!hintFirst);
              saveFlag(HINT_FIRST_KEY, !hintFirst);
            }}
          >
            Hint first
          </Switch>
          {speakingId ? (
            <button type="button" className={aiBtn.accent} onClick={stopSpeech}>
              <Icon name="stop" /> Stop voice
            </button>
          ) : (
            <VoicePicker compact />
          )}
        </div>
        {voiceError && (
          <div className={AI_NOTE} role="status">
            {voiceError}
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5">
          {(Object.keys(TOOL_LABELS) as PanelTool[]).map((tool) => (
            <button
              key={tool}
              type="button"
              className={`${aiBtn.tool} ${
                lastTool === tool ? "border-accent bg-accent-soft" : "border-line-strong"
              }`}
              disabled={!activeProvider || busy}
              onClick={() => runTool(tool)}
            >
              {TOOL_LABELS[tool]}
            </button>
          ))}
        </div>

        {attachedSelection && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-accent/35 bg-accent/15 px-2 py-1 text-xs">
            <span>Selected: “{attachedSelection}”</span>
            <button
              type="button"
              className={aiBtn.plain}
              onClick={onClearAttachedSelection}
              aria-label="Detach selection"
            >
              <Icon name="close" />
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-auto flex-col gap-2.5 overflow-y-auto px-3.5 py-3">
        {turns.length === 0 && (
          <div className="flex flex-col gap-2.5">
            <p className={`my-[1em] ${MUTED}`}>
              Ask about the current page (± 1 page), or pick a tool above. Only those pages
              {" "}and pictures you box are given to the AI.
            </p>
            <div className="flex flex-col gap-1.5">
              {[
                "Summarize the key idea on this page",
                "Explain the technical terms used here",
                "Give a simple real-world example of this concept",
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className={`${aiBtn.option} border-line-strong`}
                  disabled={!activeProvider}
                  onClick={() =>
                    void ask({ page: currentPage, question: prompt, hint: hintFirst })
                  }
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((t, index) => {
          const speakText = t.result
            ? resultToText(t.result, t.picked)
            : stripMarkdown(t.answer);
          const followUp = (question: string) =>
            void ask({ page: t.page, question }, turns.slice(0, index + 1));

          return (
            <section
              key={t.id}
              className="flex flex-col gap-3"
              ref={index === turns.length - 1 ? lastTurnRef : undefined}
            >
              <div className="flex max-w-[90%] items-center gap-3 self-end rounded-[14px_14px_4px_14px] bg-surface-hover px-3.5 py-2.5 wrap-anywhere whitespace-pre-wrap">
                {t.image && (
                  <img
                    className="max-h-16 max-w-24 rounded-md bg-white object-contain"
                    src={t.image}
                    alt="Selected figure"
                  />
                )}
                <div dir="auto">{t.question}</div>
              </div>

              {t.result ? (
                <ToolCard
                  result={t.result}
                  targetLanguage={targetLanguage}
                  picked={t.picked}
                  onPick={(picked) => pick(t, picked)}
                  onAskAnother={
                    t.check
                      ? undefined
                      : (harder) =>
                          void ask({
                            page: t.page,
                            question: harder ? "Ask me a harder question" : "Ask me another question",
                            tool: "quiz",
                            harder,
                          })
                  }
                  onExplainPart={(part) => followUp(`Explain this part of the diagram: ${part}`)}
                  busy={busy || !activeProvider}
                  pageNumber={t.page}
                  onSaveTerm={(term) => saveTerm(t, term)}
                />
              ) : (
                <div className="wrap-anywhere">
                  <MarkdownContent text={t.answer} />
                </div>
              )}

              {t.pending && !t.answer && (
                <div className="animate-pulse text-muted" role="status">
                  Thinking…
                </div>
              )}

              {t.error && (
                <div className={`flex items-center justify-between gap-2 ${ERROR_BANNER}`} role="alert">
                  <span>{t.error}</span>
                  <button
                    type="button"
                    className={aiBtn.plain}
                    disabled={busy}
                    onClick={() => void ask(t, turns.slice(0, index))}
                  >
                    Try again
                  </button>
                </div>
              )}

              {!t.pending && speakText && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {t.hint && (
                      <button
                        type="button"
                        className={aiBtn.accent}
                        disabled={busy || !activeProvider}
                        onClick={() => followUp("Show me the full answer now.")}
                      >
                        Show the answer
                      </button>
                    )}
                    <button type="button" className={aiBtn.plain} onClick={() => onGoToPage(t.page)}>
                      From page {t.page}
                    </button>
                    <button
                      type="button"
                      className={aiBtn.plain}
                      onClick={() =>
                        speakingId === t.id ? stopSpeech() : void speak(t.id, speakText)
                      }
                    >
                      <Icon name={speakingId === t.id ? "stop" : "speaker"} />
                      {speakingId !== t.id
                        ? "Listen"
                        : preparing
                          ? `Preparing voice ${preparing} · Stop`
                          : "Stop"}
                    </button>
                    <button
                      type="button"
                      className={aiBtn.plain}
                      disabled={busy || !activeProvider}
                      onClick={() => followUp("Explain that more simply.")}
                    >
                      Simpler
                    </button>
                    <button
                      type="button"
                      className={aiBtn.plain}
                      disabled={busy || !activeProvider}
                      onClick={() => followUp("Go deeper: explain that in more detail.")}
                    >
                      Go deeper
                    </button>
                  </div>
                  {t.provider && (
                    <div className={AI_NOTE}>
                      Answered by {t.provider.label}
                      {t.provider.kind === "cloud" ? " (cloud: sent to that provider)" : " (local)"}
                      {t.provider.fallbackUsed ? ", used as fallback" : ""}
                    </div>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>

      {check && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2"
          role="group"
          aria-label="Chapter check"
        >
          <span role="status">
            {checkDone
              ? `Chapter check done: ${check.right} of ${check.steps.length} right on the first try.`
              : `Chapter check: ${check.index + 1} of ${check.steps.length}`}
          </span>
          <div className="flex gap-1.5">
            {!checkDone && (
              <button type="button" className={aiBtn.accent} onClick={nextStep}>
                {checkTurn?.picked === undefined
                  ? "Skip this question"
                  : check.index + 1 < check.steps.length
                    ? "Next question"
                    : "Finish"}
              </button>
            )}
            <button type="button" className={aiBtn.plain} onClick={stopCheck}>
              {checkDone ? "Close" : "Stop"}
            </button>
          </div>
          {checkError && (
            <div className={AI_NOTE} role="alert">
              {checkError}
            </div>
          )}
        </div>
      )}

      <form
        className="flex items-end gap-2 border-t border-line px-3 py-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          className="flex-auto resize-none rounded-md border border-line bg-app px-[9px] py-[7px] text-sm leading-[normal] text-ink focus:border-accent focus:outline-none"
          rows={2}
          dir="auto"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          aria-label="Ask about this page"
          placeholder={
            activeProvider
              ? "Ask about this page, in English or Arabic"
              : "Configure an AI provider first"
          }
          disabled={!activeProvider}
        />
        {busy ? (
          // Keyed so Stop never reuses the submit button's DOM node mid-click.
          <button key="stop" type="button" className={aiBtn.plain} onClick={cancelRequest}>
            Stop
          </button>
        ) : (
          <button
            key="send"
            type="submit"
            className={aiBtn.primary}
            disabled={!activeProvider || !input.trim()}
          >
            Send
          </button>
        )}
      </form>
    </aside>
  );
};

/** A new book starts a fresh conversation: unmounting cancels the request and the voice. */
export const AskAIPanel: React.FC<AskAIPanelProps> = (props) => (
  <Panel key={props.documentPath} {...props} />
);

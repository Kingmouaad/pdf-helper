import React, { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type {
  AIStateSnapshot,
  AITerm,
  AIToolName,
  AIToolResult,
  ChatMessage,
  ProviderSummary,
} from "../shared/types";
import { extractPageContextWindow } from "../pdf/pageContext";
import { lemmatizeWord } from "../pdf/lemmatizer";
import { speakSentences, splitSentences, stopPronunciation } from "../audio/pronunciation";
import { resultToText, stripMarkdown, TOOL_LABELS, TOOL_QUESTIONS } from "./ai/text";
import { ToolCard } from "./ai/ToolCard";
import { Icon } from "./Icon";
import { MarkdownContent } from "./MarkdownContent";
import { VoicePicker } from "./VoicePicker";
import "../styles/ai.css";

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
  documentTitle: string;
  documentPath: string;
  onWordSaved: () => void;
  onGoToPage: (page: number) => void;
}

interface Question {
  page: number;
  question: string;
  tool?: AIToolName;
  image?: string;
}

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

function loadReadAloud(): boolean {
  try {
    return window.localStorage.getItem(READ_ALOUD_KEY) === "true";
  } catch {
    return false;
  }
}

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
function privacyNotice(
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
  documentTitle,
  documentPath,
  onWordSaved,
  onGoToPage,
}) => {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [readAloud, setReadAloud] = useState(loadReadAloud);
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
    if (loadReadAloud()) void speak(id, text);
  };

  const toggleReadAloud = () => {
    const next = !readAloud;
    setReadAloud(next);
    try {
      window.localStorage.setItem(READ_ALOUD_KEY, String(next));
    } catch {
      // private mode: the toggle still works for this session
    }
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
    const { page, question, tool, image } = q;
    setTurns((prev) => [
      ...prev,
      {
        id,
        page,
        question,
        tool,
        image,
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
      const selection = attachedSelection ?? undefined;

      if (!tool) {
        await window.pdfReaderAPI.startChat(id, {
          messages: [...toMessages(history), { role: "user", content: question }],
          pageContext: context,
          selection,
        });
        return;
      }

      const response = await window.pdfReaderAPI.runAITool(id, {
        tool,
        pageContext: context,
        pageNumber: page,
        selection,
        imageDataUrl: image,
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

  const runTool = (tool: AIToolName) => {
    if (tool === "explain-figure") onRequestFigureSelect();
    else void ask({ page: currentPage, question: TOOL_QUESTIONS[tool], tool });
  };

  const send = () => {
    const question = input.trim();
    if (!question || busy || !activeProvider) return;
    setInput("");
    void ask({ page: currentPage, question });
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
    <aside className="side-panel side-panel-wide ai-panel" aria-label="Ask AI Panel">
      <div className="side-panel-header">
        <div className="side-panel-title">Ask AI</div>
        <div className="side-panel-actions">
          {turns.length > 0 && (
            <button
              type="button"
              className="ai-btn"
              onClick={() => {
                cancelRequest();
                stopSpeech();
                setTurns([]);
              }}
            >
              Clear
            </button>
          )}
          <button type="button" className="ai-btn" onClick={onClose} aria-label="Close Ask AI">
            <Icon name="close" />
          </button>
        </div>
      </div>

      <div className="side-panel-banner">
        <div className="ai-row">
          {privacy ? (
            <>
              <span className={`ai-privacy ${privacy.local ? "is-local" : ""}`}>
                {privacy.text}
              </span>
              <button type="button" className="ai-btn" onClick={onOpenSettings}>
                Settings
              </button>
            </>
          ) : (
            <>
              <span className="ai-muted">No AI provider configured</span>
              <button type="button" className="ai-btn ai-btn-primary" onClick={onOpenSettings}>
                Add provider
              </button>
            </>
          )}
        </div>

        <div className="ai-row">
          <button
            type="button"
            role="switch"
            aria-checked={readAloud}
            className="ai-btn ai-switch"
            onClick={toggleReadAloud}
          >
            <span className="ai-switch-track" aria-hidden="true" />
            Read answers aloud
          </button>
          {speakingId ? (
            <button type="button" className="ai-btn ai-btn-accent" onClick={stopSpeech}>
              <Icon name="stop" /> Stop voice
            </button>
          ) : (
            <VoicePicker compact />
          )}
        </div>
        {voiceError && (
          <div className="ai-muted" role="status">
            {voiceError}
          </div>
        )}

        <div className="ai-tools">
          {(Object.keys(TOOL_LABELS) as AIToolName[]).map((tool) => (
            <button
              key={tool}
              type="button"
              className={`ai-btn ai-tool ${lastTool === tool ? "is-active" : ""}`}
              disabled={!activeProvider || busy}
              onClick={() => runTool(tool)}
            >
              {TOOL_LABELS[tool]}
            </button>
          ))}
        </div>

        {attachedSelection && (
          <div className="attached-chip">
            <span>Selected: “{attachedSelection}”</span>
            <button
              type="button"
              className="ai-btn"
              onClick={onClearAttachedSelection}
              aria-label="Detach selection"
            >
              <Icon name="close" />
            </button>
          </div>
        )}
      </div>

      <div className="chat-messages">
        {turns.length === 0 && (
          <div className="chat-empty">
            <p className="muted-text">
              Ask about the current page (± 1 page), or pick a tool above. Only those pages
              {" "}and pictures you box are given to the AI.
            </p>
            <div className="quick-prompts">
              {[
                "Summarize the key idea on this page",
                "Explain the technical terms used here",
                "Give a simple real-world example of this concept",
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="ai-btn ai-option"
                  disabled={!activeProvider}
                  onClick={() => void ask({ page: currentPage, question: prompt })}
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
              className="ai-turn"
              ref={index === turns.length - 1 ? lastTurnRef : undefined}
            >
              <div className="ai-question">
                {t.image && <img src={t.image} alt="Selected figure" />}
                <div dir="auto">{t.question}</div>
              </div>

              {t.result ? (
                <ToolCard
                  result={t.result}
                  targetLanguage={targetLanguage}
                  picked={t.picked}
                  onPick={(picked) => patch(t.id, { picked })}
                  onSaveTerm={(term) => saveTerm(t, term)}
                />
              ) : (
                <div className="ai-answer">
                  <MarkdownContent text={t.answer} />
                </div>
              )}

              {t.pending && !t.answer && (
                <div className="ai-loading" role="status">
                  Thinking…
                </div>
              )}

              {t.error && (
                <div className="error-banner ai-error" role="alert">
                  <span>{t.error}</span>
                  <button
                    type="button"
                    className="ai-btn"
                    disabled={busy}
                    onClick={() => void ask(t, turns.slice(0, index))}
                  >
                    Try again
                  </button>
                </div>
              )}

              {!t.pending && speakText && (
                <>
                  <div className="ai-actions">
                    <button type="button" className="ai-btn" onClick={() => onGoToPage(t.page)}>
                      From page {t.page}
                    </button>
                    <button
                      type="button"
                      className="ai-btn"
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
                      className="ai-btn"
                      disabled={busy || !activeProvider}
                      onClick={() => followUp("Explain that more simply.")}
                    >
                      Simpler
                    </button>
                    <button
                      type="button"
                      className="ai-btn"
                      disabled={busy || !activeProvider}
                      onClick={() => followUp("Go deeper: explain that in more detail.")}
                    >
                      Go deeper
                    </button>
                  </div>
                  {t.provider && (
                    <div className="ai-muted">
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

      <form
        className="chat-input-bar"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          className="chat-textarea"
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
          <button key="stop" type="button" className="ai-btn" onClick={cancelRequest}>
            Stop
          </button>
        ) : (
          <button
            key="send"
            type="submit"
            className="ai-btn ai-btn-primary"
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

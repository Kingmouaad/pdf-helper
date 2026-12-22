import React, { useEffect, useRef, useState } from "react";
import type { AIStateSnapshot, DocumentReadingState } from "../shared/types";
import { bookName, libraryContext, recentMessages, useBookInfos } from "../pdf/library";
import { privacyNotice } from "./AskAIPanel";
import { Icon } from "./Icon";
import { MarkdownContent } from "./MarkdownContent";
import { cleanError } from "./TodaysReview";
import { aiBtn, AI_NOTE, ERROR_BANNER, MODAL_HEADER, MODAL_TITLE, PANEL_ACTIONS } from "./ui";

interface LibraryChatProps {
  documents: DocumentReadingState[];
  aiState: AIStateSnapshot;
  onOpenBook: (filePath: string) => void;
  onOpenSettings: () => void;
}

interface Turn {
  id: string;
  question: string;
  answer: string;
  pending: boolean;
  error?: string;
  /** Set when a fallback answered, not the provider in the privacy line. */
  answeredBy?: string;
}

const QUESTIONS = [
  "What will I learn from each book?",
  "How do my books connect to each other?",
  "Which book should I read first, and which next? Why?",
  "Where do two of my books cover the same topic?",
];

/** The button in the library header, and the chat about all books it opens. */
export const LibraryChat: React.FC<LibraryChatProps> = ({
  documents,
  aiState,
  onOpenBook,
  onOpenSettings,
}) => {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastTurnRef = useRef<HTMLElement>(null);
  const requestRef = useRef<string | null>(null);

  const infos = useBookInfos(documents.map((d) => d.filePath));
  const read = documents.filter((d) => infos[d.filePath] !== undefined).length;
  const unreadable = documents.filter((d) => infos[d.filePath] === null).length;
  const reading = read < documents.length;

  const { providers, settings } = aiState;
  const provider = providers.find((p) => p.id === settings.activeProviderId) ?? providers[0];
  const busy = turns.some((t) => t.pending);
  const canAsk = Boolean(provider) && !reading && !busy;

  const patch = (id: string, change: (turn: Turn) => Partial<Turn>) =>
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...change(t) } : t)));

  const cancel = () => {
    const id = requestRef.current;
    if (!id) return;
    requestRef.current = null;
    void window.pdfReaderAPI.cancelAIRequest(id);
    patch(id, (t) => ({ pending: false, error: t.answer ? undefined : "Stopped." }));
  };

  useEffect(() => {
    const unsubscribe = window.pdfReaderAPI.onChatStream((ev) => {
      if (!requestRef.current || ev.requestId !== requestRef.current) return;
      if (ev.done) requestRef.current = null;
      patch(ev.requestId, (t) => {
        const answer = t.answer + (ev.chunk ?? "");
        return {
          answer,
          pending: !ev.done,
          error: ev.error ?? (ev.done && !answer ? "No answer was received." : undefined),
          answeredBy: ev.fallbackUsed ? ev.providerLabel : t.answeredBy,
        };
      });
    });
    return () => {
      unsubscribe();
      if (requestRef.current) void window.pdfReaderAPI.cancelAIRequest(requestRef.current);
      requestRef.current = null;
    };
  }, []);

  useEffect(() => {
    lastTurnRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [turns.length]);

  const ask = async (question: string, history: Turn[]) => {
    const id = crypto.randomUUID();
    requestRef.current = id;
    inputRef.current?.focus(); // the clicked question or "Try again" disappears
    setTurns([...history, { id, question, answer: "", pending: true }]);
    try {
      await window.pdfReaderAPI.startChat(id, {
        library: true,
        messages: [...recentMessages(history), { role: "user", content: question }],
        pageContext: libraryContext(documents.map((d) => ({ ...d, info: infos[d.filePath] }))),
      });
    } catch (err) {
      if (requestRef.current !== id) return;
      requestRef.current = null;
      patch(id, () => ({ pending: false, error: cleanError(err) }));
    }
  };

  const send = () => {
    const question = input.trim();
    if (!question || !canAsk) return;
    setInput("");
    void ask(question, turns);
  };

  const show = () => {
    dialogRef.current?.showModal();
    inputRef.current?.focus();
    setOpen(true);
  };

  /** The dialog is above everything, so it closes before anything else is shown. */
  const leaveTo = (action: () => void) => {
    dialogRef.current?.close();
    action();
  };

  return (
    <>
      <button
        type="button"
        className="grid size-12 cursor-pointer place-items-center rounded-full border border-accent bg-accent-soft text-accent hover:bg-accent hover:text-on-accent"
        onClick={show}
        title="Ask AI about your library"
        aria-label="Ask AI about your library"
        aria-haspopup="dialog"
      >
        <Icon name="sparkles" size={22} />
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto h-[min(760px,88vh)] w-[min(720px,calc(100%-32px))] flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface text-ink shadow-pop backdrop:bg-[rgba(8,10,14,0.7)] open:flex"
        // Only while open: it keeps the app's shortcuts away, like the other dialogs.
        data-modal={open ? "" : undefined}
        aria-label="Ask AI about your library"
        onClose={() => {
          setOpen(false);
          cancel();
        }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) dialogRef.current?.close(); // backdrop
        }}
      >
        <div className={MODAL_HEADER}>
          <h2 className={MODAL_TITLE}>Ask about your library</h2>
          <div className={PANEL_ACTIONS}>
            {turns.length > 0 && (
              <button
                type="button"
                className={aiBtn.plain}
                onClick={() => {
                  cancel();
                  setTurns([]);
                  inputRef.current?.focus();
                }}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              className={aiBtn.plain}
              onClick={() => dialogRef.current?.close()}
              aria-label="Close"
            >
              <Icon name="close" />
            </button>
          </div>
        </div>

        <details className="border-b border-line px-[18px] py-2.5" open={turns.length === 0}>
          <summary className="cursor-pointer text-muted">
            <span role="status">
              {reading
                ? `Reading your books: ${read + 1} of ${documents.length}…`
                : `${documents.length} ${documents.length === 1 ? "book" : "books"}${
                    unreadable > 0 ? `, ${unreadable} known only by name` : ""
                  }`}
            </span>
          </summary>
          <ul className="mt-2 flex max-h-[168px] flex-wrap gap-1.5 overflow-y-auto">
            {documents.map((d) => (
              <li key={d.filePath} className="max-w-full">
                <button
                  type="button"
                  className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-sm hover:bg-surface-hover"
                  title={`Open ${d.fileName}`}
                  onClick={() => leaveTo(() => onOpenBook(d.filePath))}
                >
                  <span className="truncate">{bookName(d.fileName)}</span>
                  {infos[d.filePath] === null && (
                    <span className="shrink-0 text-danger">could not be read</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </details>

        <div className="flex min-h-0 flex-auto flex-col gap-5 overflow-y-auto px-[18px] py-4">
          {turns.length === 0 && (
            <>
              <p className="leading-[1.6] text-muted">
                The AI knows the names, chapter titles and first pages of your books, not the whole
                text. It can compare them and help you choose what to read.
              </p>
              <div className="flex flex-col gap-1.5">
                {(documents.length > 1 ? QUESTIONS : QUESTIONS.slice(0, 1)).map((question) => (
                  <button
                    key={question}
                    type="button"
                    className={`${aiBtn.option} border-line-strong`}
                    disabled={!canAsk}
                    onClick={() => void ask(question, [])}
                  >
                    {question}
                  </button>
                ))}
              </div>
            </>
          )}
          {turns.map((t, i) => (
            <section
              key={t.id}
              // As tall as the view, so a new question moves to the top and its answer is seen.
              className="flex shrink-0 flex-col gap-3 last:min-h-full"
              ref={i === turns.length - 1 ? lastTurnRef : undefined}
            >
              <div
                className="max-w-[85%] self-end rounded-[14px_14px_4px_14px] bg-surface-hover px-3.5 py-2.5 wrap-anywhere whitespace-pre-wrap"
                dir="auto"
              >
                {t.question}
              </div>
              {t.answer && (
                <div className="wrap-anywhere">
                  <MarkdownContent text={t.answer} />
                </div>
              )}
              {t.pending && !t.answer && (
                <div className="animate-pulse text-muted" role="status">
                  Thinking…
                </div>
              )}
              {t.answeredBy && <div className={AI_NOTE}>Answered by {t.answeredBy}, used as fallback</div>}
              {t.error && (
                <div className={`flex items-center justify-between gap-2 ${ERROR_BANNER}`} role="alert">
                  <span className="min-w-0 wrap-anywhere">{t.error}</span>
                  <button
                    type="button"
                    className={aiBtn.plain}
                    disabled={!canAsk}
                    onClick={() => void ask(t.question, turns.filter((other) => other !== t))}
                  >
                    Try again
                  </button>
                </div>
              )}
            </section>
          ))}
        </div>

        <form
          className="flex flex-col gap-2 border-t border-line px-[18px] py-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {provider ? (
            <div className={AI_NOTE}>
              {privacyNotice(provider, providers).text}. Each question includes the start of your books.
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">No AI provider is configured.</span>
              <button type="button" className={aiBtn.primary} onClick={() => leaveTo(onOpenSettings)}>
                Open AI settings
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              className="flex-auto resize-none rounded-md border border-line bg-app px-[9px] py-[7px] text-sm leading-[normal] text-ink focus:border-accent focus:outline-none"
              rows={2}
              dir="auto"
              maxLength={1000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              aria-label="Ask about your books"
              placeholder="Ask about your books, in English or Arabic"
              disabled={!provider}
            />
            {busy ? (
              // Keyed so Stop never reuses the submit button's DOM node mid-click.
              <button key="stop" type="button" className={aiBtn.plain} onClick={cancel}>
                Stop
              </button>
            ) : (
              <button key="send" type="submit" className={aiBtn.primary} disabled={!canAsk || !input.trim()}>
                Send
              </button>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
};

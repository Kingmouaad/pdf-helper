import React, { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { AIStateSnapshot, ChatMessage } from "../shared/types";
import { extractPageContextWindow } from "../pdf/pageContext";
import { playPronunciation, stopPronunciation } from "../audio/pronunciation";
import { MarkdownContent } from "./MarkdownContent";
import { VoicePicker } from "./VoicePicker";

interface AskAIPanelProps {
  pdfDoc: PDFDocumentProxy;
  currentPage: number;
  aiState: AIStateSnapshot;
  attachedSelection: string | null;
  onClearAttachedSelection: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^[-*•]\s+/gm, "")
    .replace(/^\d+[.)]\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export const AskAIPanel: React.FC<AskAIPanelProps> = ({
  pdfDoc,
  currentPage,
  aiState,
  attachedSelection,
  onClearAttachedSelection,
  onOpenSettings,
  onClose,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const [usedProviderMeta, setUsedProviderMeta] = useState<{
    label: string;
    kind: "local" | "cloud";
    fallbackUsed?: boolean;
  } | null>(null);

  const activeRequestIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const activeProvider = useMemo(() => {
    const id = aiState.settings.activeProviderId;
    return (
      aiState.providers.find((p) => p.id === id) ?? aiState.providers[0] ?? null
    );
  }, [aiState]);

  const startPage = Math.max(1, currentPage - 1);
  const endPage = Math.min(pdfDoc.numPages, currentPage + 1);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      stopPronunciation();
    };
  }, []);

  useEffect(() => {
    return window.pdfReaderAPI.onChatStream((ev) => {
      if (ev.requestId !== activeRequestIdRef.current) return;

      if (ev.providerLabel && ev.providerKind) {
        setUsedProviderMeta({
          label: ev.providerLabel,
          kind: ev.providerKind,
          fallbackUsed: ev.fallbackUsed,
        });
      }

      if (ev.chunk) {
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          if (last && last.role === "assistant") {
            next[next.length - 1] = {
              role: "assistant",
              content: last.content + ev.chunk,
            };
          }
          return next;
        });
      }

      if (ev.error) {
        setStreamError(ev.error);
      }

      if (ev.done) {
        activeRequestIdRef.current = null;
        setIsStreaming(false);
      }
    });
  }, []);

  const sendMessage = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isStreaming || !activeProvider) return;

    const userMessage: ChatMessage = { role: "user", content: trimmed };
    const nextHistory = [...messages, userMessage];

    setMessages([...nextHistory, { role: "assistant", content: "" }]);
    setInput("");
    setStreamError(null);
    setUsedProviderMeta(null);
    setIsStreaming(true);

    const requestId = `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    activeRequestIdRef.current = requestId;

    try {
      const ctx = await extractPageContextWindow(pdfDoc, currentPage);
      await window.pdfReaderAPI.startChat(requestId, {
        messages: nextHistory,
        pageContext: ctx.text,
        selection: attachedSelection ?? undefined,
      });
    } catch (err) {
      activeRequestIdRef.current = null;
      setIsStreaming(false);
      setStreamError(
        err instanceof Error ? err.message : "Failed to start chat."
      );
    }
  };

  const handleStop = () => {
    if (activeRequestIdRef.current) {
      void window.pdfReaderAPI.cancelAIRequest(activeRequestIdRef.current);
      activeRequestIdRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleSpeak = async (index: number, content: string) => {
    const plain = stripMarkdownForSpeech(content);
    if (!plain) return;
    setSpeakingIndex(index);
    try {
      await playPronunciation(plain);
    } finally {
      setSpeakingIndex(null);
    }
  };

  return (
    <aside className="side-panel side-panel-wide" aria-label="Ask AI Panel">
      <div className="side-panel-header">
        <div>
          <div className="side-panel-title">Ask AI</div>
          <div className="muted-tiny">
            Context: Pages {startPage}–{endPage}
          </div>
        </div>
        <div className="side-panel-actions">
          {messages.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => {
                stopPronunciation();
                setMessages([]);
                setStreamError(null);
              }}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            className="btn btn-icon"
            onClick={onClose}
            aria-label="Close Ask AI"
          >
            ×
          </button>
        </div>
      </div>

      <div className="side-panel-banner">
        {activeProvider ? (
          <div className="inline-between">
            <span
              className={`provider-badge ${activeProvider.kind === "local" ? "badge-local" : "badge-cloud"}`}
            >
              {activeProvider.kind === "local" ? "Local" : "Cloud"}:{" "}
              {activeProvider.label}
            </span>
            <button type="button" className="link-btn" onClick={onOpenSettings}>
              Settings
            </button>
          </div>
        ) : (
          <div className="inline-between">
            <span className="muted-text">No AI provider configured</span>
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={onOpenSettings}
            >
              Add Provider
            </button>
          </div>
        )}

        <VoicePicker compact />

        {attachedSelection && (
          <div className="attached-chip">
            <span>Selected: “{attachedSelection}”</span>
            <button
              type="button"
              className="link-btn"
              onClick={onClearAttachedSelection}
              aria-label="Detach selection"
            >
              ×
            </button>
          </div>
        )}
      </div>

      <div className="chat-messages">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <p className="muted-text">
              Ask questions about the current page (± 1 page). Only those pages
              are sent to your active provider.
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
                  className="btn btn-ghost btn-xs quick-prompt-btn"
                  disabled={!activeProvider}
                  onClick={() => void sendMessage(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => {
            const isLastAssistant =
              m.role === "assistant" && idx === messages.length - 1;
            const showTyping = isStreaming && isLastAssistant && !m.content;

            return (
              <div
                key={idx}
                className={`chat-bubble ${m.role === "user" ? "chat-user" : "chat-assistant"}`}
              >
                <div className="chat-role-row">
                  <div className="chat-role">
                    {m.role === "user" ? "You" : usedProviderMeta?.label || "AI"}
                  </div>
                  {m.role === "assistant" && m.content && !isStreaming && (
                    <button
                      type="button"
                      className="btn btn-icon btn-xs"
                      title="Read aloud with local voice"
                      aria-label="Read aloud"
                      onClick={() => void handleSpeak(idx, m.content)}
                    >
                      {speakingIndex === idx ? "🔊" : "🔈"}
                    </button>
                  )}
                </div>
                <div className="chat-content">
                  {showTyping ? (
                    <span className="chat-typing">Thinking…</span>
                  ) : m.role === "assistant" ? (
                    <MarkdownContent text={m.content} />
                  ) : (
                    m.content
                  )}
                </div>
              </div>
            );
          })
        )}

        {streamError && <div className="error-banner">{streamError}</div>}
        <div ref={messagesEndRef} />
      </div>

      <form
        className="chat-input-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
      >
        <textarea
          className="chat-textarea"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void sendMessage(input);
            }
          }}
          placeholder={
            activeProvider
              ? "Ask about this page… (Enter to send)"
              : "Configure an AI provider first"
          }
          disabled={!activeProvider || isStreaming}
        />
        {isStreaming ? (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleStop}
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!activeProvider || !input.trim()}
          >
            Send
          </button>
        )}
      </form>
    </aside>
  );
};

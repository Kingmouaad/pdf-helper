import React from "react";
import type { ProviderSummary } from "../shared/types";
import type { ChapterSpan } from "../pdf/viewerUtils";
import { Icon } from "./Icon";

interface ToolbarProps {
  fileName: string | null;
  currentPage: number;
  totalPages: number;
  chapters: ChapterSpan[];
  chapter: ChapterSpan | undefined;
  hasOutline: boolean;
  outlineOpen: boolean;
  rightPanel: "none" | "ask-ai" | "vocab";
  activeProvider: ProviderSummary | null;
  wordCount: number;
  onOpenPdf: () => void;
  onCloseBook: () => void;
  onOpenPalette: () => void;
  onToggleOutline: () => void;
  onToggleRightPanel: (panel: "ask-ai" | "vocab") => void;
  onOpenAISettings: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  fileName,
  currentPage,
  totalPages,
  chapters,
  chapter,
  hasOutline,
  outlineOpen,
  rightPanel,
  activeProvider,
  wordCount,
  onOpenPdf,
  onCloseBook,
  onOpenPalette,
  onToggleOutline,
  onToggleRightPanel,
  onOpenAISettings,
}) => (
  <>
    <header className="toolbar">
      <div className="toolbar-group toolbar-left">
        {fileName && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onCloseBook}
            title="Back to library"
            aria-label="Library"
          >
            <Icon name="library" />
            <span className="btn-label">Library</span>
          </button>
        )}
        <button
          type="button"
          className={`btn ${fileName ? "btn-ghost" : "btn-primary"}`}
          onClick={onOpenPdf}
          title="Open a local PDF file (Ctrl+O)"
          aria-label="Open PDF"
        >
          <Icon name="open" />
          {!fileName && <span className="btn-label">Open PDF</span>}
        </button>
        {hasOutline && (
          <button
            type="button"
            className={`btn btn-ghost ${outlineOpen ? "is-active" : ""}`}
            onClick={onToggleOutline}
            title="Toggle table of contents"
            aria-label="Contents"
            aria-pressed={outlineOpen}
          >
            <Icon name="list" />
          </button>
        )}
        {fileName && (
          <span className="doc-title" title={fileName}>
            {fileName}
            {chapter?.title && <span className="doc-chapter"> · {chapter.title}</span>}
          </span>
        )}
      </div>

      <div className="toolbar-group toolbar-right">
        <button
          type="button"
          className="btn search-trigger"
          onClick={onOpenPalette}
          aria-label="Search words, pages, chapters (Ctrl+K)"
        >
          <span className="search-trigger-text">Search words, pages, chapters</span>
          <kbd>Ctrl K</kbd>
        </button>

        {fileName && (
          <button
            type="button"
            className={`btn btn-ghost ${rightPanel === "ask-ai" ? "is-active" : ""}`}
            onClick={() => onToggleRightPanel("ask-ai")}
            title="Ask AI about this book"
            aria-label="Ask AI"
            aria-pressed={rightPanel === "ask-ai"}
          >
            <Icon name="sparkles" />
            <span className="btn-label">Ask AI</span>
          </button>
        )}

        <button
          type="button"
          className="btn btn-ghost"
          onClick={onOpenAISettings}
          title="Configure AI providers & target language"
          aria-label="AI settings"
        >
          {activeProvider ? (
            <>
              <span
                className={`dot-indicator ${activeProvider.kind === "local" ? "dot-local" : "dot-cloud"}`}
              />
              <span className="btn-label">
                {activeProvider.kind === "local" ? "Local" : "Cloud"} AI
              </span>
            </>
          ) : (
            <span>AI Settings</span>
          )}
        </button>

        <button
          type="button"
          className={`btn btn-ghost ${rightPanel === "vocab" ? "is-active" : ""}`}
          onClick={() => onToggleRightPanel("vocab")}
          title="Saved vocabulary"
          aria-label={`Vocabulary, ${wordCount} saved words`}
          aria-pressed={rightPanel === "vocab"}
        >
          <Icon name="bookmark" />
          <span className="btn-label">Vocabulary</span>
          <span className="word-count">{wordCount}</span>
        </button>
      </div>
    </header>

    {fileName && totalPages > 0 && (
      <div
        className="chapter-progress"
        role="progressbar"
        aria-label="Reading progress"
        aria-valuemin={1}
        aria-valuemax={totalPages}
        aria-valuenow={currentPage}
        aria-valuetext={`Page ${currentPage} of ${totalPages}${chapter?.title ? `, ${chapter.title}` : ""}`}
      >
        {chapters.map((span) => {
          const length = span.end - span.start + 1;
          const read = Math.max(0, Math.min(1, (currentPage - span.start + 1) / length));
          return (
            <div
              key={span.start}
              className="chapter-segment"
              style={{ flexGrow: length }}
              title={span.title || undefined}
            >
              <div style={{ width: `${read * 100}%` }} />
            </div>
          );
        })}
      </div>
    )}
  </>
);

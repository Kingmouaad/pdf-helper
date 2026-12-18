import React, { useEffect, useState } from "react";
import type { ProviderSummary, ZoomMode } from "../shared/types";
import { clampPage, MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../pdf/viewerUtils";
import { Icon } from "./Icon";

interface ToolbarProps {
  fileName: string | null;
  currentPage: number;
  totalPages: number;
  zoomMode: ZoomMode;
  zoomScale: number;
  hasOutline: boolean;
  outlineOpen: boolean;
  rightPanel: "none" | "ask-ai" | "vocab";
  activeProvider: ProviderSummary | null;
  onOpenPdf: () => void;
  onCloseBook: () => void;
  onGoToPage: (page: number) => void;
  onSetCustomZoom: (scale: number) => void;
  onSetFitWidth: () => void;
  onToggleOutline: () => void;
  onToggleRightPanel: (panel: "ask-ai" | "vocab") => void;
  onOpenAISettings: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  fileName,
  currentPage,
  totalPages,
  zoomMode,
  zoomScale,
  hasOutline,
  outlineOpen,
  rightPanel,
  activeProvider,
  onOpenPdf,
  onCloseBook,
  onGoToPage,
  onSetCustomZoom,
  onSetFitWidth,
  onToggleOutline,
  onToggleRightPanel,
  onOpenAISettings,
}) => {
  const [pageInput, setPageInput] = useState(String(currentPage));

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  const commitPageInput = () => {
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isNaN(parsed)) {
      setPageInput(String(currentPage));
      return;
    }
    const target = clampPage(parsed, totalPages);
    setPageInput(String(target));
    onGoToPage(target);
  };

  const handlePageKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.currentTarget.blur();
      commitPageInput();
    } else if (e.key === "Escape") {
      setPageInput(String(currentPage));
      e.currentTarget.blur();
    }
  };

  const zoomPercent = Math.round(zoomScale * 100);

  return (
    <header className="toolbar">
      <div className="toolbar-group toolbar-left">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onOpenPdf}
          title="Open a local PDF file (Ctrl+O)"
          aria-label="Open PDF"
        >
          <Icon name="open" />
          <span className="btn-label">Open PDF</span>
        </button>

        {fileName && (
          <>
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
                <span className="btn-label">Contents</span>
              </button>
            )}
            <span className="doc-title" title={fileName}>
              {fileName}
            </span>
          </>
        )}
      </div>

      {fileName && totalPages > 0 && (
        <div className="toolbar-group toolbar-center">
          <button
            type="button"
            className="btn btn-icon"
            disabled={currentPage <= 1}
            onClick={() => onGoToPage(currentPage - 1)}
            title="Previous page"
            aria-label="Previous page"
          >
            <Icon name="prev" />
          </button>

          <div className="page-jump">
            <input
              type="text"
              inputMode="numeric"
              className="page-input"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={commitPageInput}
              onKeyDown={handlePageKeyDown}
              aria-label="Current page"
            />
            <span className="page-total">/ {totalPages}</span>
          </div>

          <button
            type="button"
            className="btn btn-icon"
            disabled={currentPage >= totalPages}
            onClick={() => onGoToPage(currentPage + 1)}
            title="Next page"
            aria-label="Next page"
          >
            <Icon name="next" />
          </button>

          <div className="toolbar-divider" />

          <button
            type="button"
            className="btn btn-icon"
            disabled={zoomScale <= MIN_ZOOM}
            onClick={() => onSetCustomZoom(zoomScale - ZOOM_STEP)}
            title="Zoom out (Ctrl+−)"
            aria-label="Zoom out"
          >
            <Icon name="minus" />
          </button>
          <span className="zoom-readout">{zoomPercent}%</span>
          <button
            type="button"
            className="btn btn-icon"
            disabled={zoomScale >= MAX_ZOOM}
            onClick={() => onSetCustomZoom(zoomScale + ZOOM_STEP)}
            title="Zoom in (Ctrl+=)"
            aria-label="Zoom in"
          >
            <Icon name="plus" />
          </button>
          <button
            type="button"
            className={`btn btn-ghost ${zoomMode === "fit-width" ? "is-active" : ""}`}
            onClick={
              zoomMode === "fit-width"
                ? () => onSetCustomZoom(1.0)
                : onSetFitWidth
            }
            title="Fit page width (Ctrl+0)"
            aria-pressed={zoomMode === "fit-width"}
          >
            <Icon name="fit" />
            <span className="btn-label">Fit</span>
          </button>
        </div>
      )}

      <div className="toolbar-group toolbar-right">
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
          className={`btn btn-ghost ${rightPanel === "vocab" ? "is-active" : ""}`}
          onClick={() => onToggleRightPanel("vocab")}
          title="Saved vocabulary"
          aria-label="Vocabulary"
          aria-pressed={rightPanel === "vocab"}
        >
          <Icon name="bookmark" />
          <span className="btn-label">Vocabulary</span>
        </button>
      </div>

      {fileName && totalPages > 0 && (
        <div
          className="reading-progress"
          role="progressbar"
          aria-label="Reading progress"
          aria-valuemin={1}
          aria-valuemax={totalPages}
          aria-valuenow={currentPage}
        >
          <div
            className="reading-progress-fill"
            style={{ transform: `scaleX(${currentPage / totalPages})` }}
          />
        </div>
      )}
    </header>
  );
};

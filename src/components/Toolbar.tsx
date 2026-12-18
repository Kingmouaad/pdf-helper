import React, { useEffect, useState } from "react";
import type { ProviderSummary, ZoomMode } from "../shared/types";
import { clampPage, MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../pdf/viewerUtils";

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
        >
          Open PDF
        </button>

        {fileName && (
          <>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onCloseBook}
              title="Back to library"
            >
              Library
            </button>
            {hasOutline && (
              <button
                type="button"
                className={`btn btn-ghost ${outlineOpen ? "is-active" : ""}`}
                onClick={onToggleOutline}
                title="Toggle table of contents"
              >
                Contents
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
            ‹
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
            ›
          </button>

          <div className="toolbar-divider" />

          <button
            type="button"
            className="btn btn-icon"
            disabled={zoomScale <= MIN_ZOOM}
            onClick={() => onSetCustomZoom(zoomScale - ZOOM_STEP)}
            title="Zoom out"
            aria-label="Zoom out"
          >
            −
          </button>
          <span className="zoom-readout">{zoomPercent}%</span>
          <button
            type="button"
            className="btn btn-icon"
            disabled={zoomScale >= MAX_ZOOM}
            onClick={() => onSetCustomZoom(zoomScale + ZOOM_STEP)}
            title="Zoom in"
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            className={`btn btn-ghost ${zoomMode === "fit-width" ? "is-active" : ""}`}
            onClick={
              zoomMode === "fit-width"
                ? () => onSetCustomZoom(1.0)
                : onSetFitWidth
            }
            title="Fit page width"
          >
            Fit
          </button>
        </div>
      )}

      <div className="toolbar-group toolbar-right">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onOpenAISettings}
          title="Configure AI providers & target language"
        >
          {activeProvider ? (
            <span className="inline-row" style={{ gap: "6px" }}>
              <span
                className={`dot-indicator ${activeProvider.kind === "local" ? "dot-local" : "dot-cloud"}`}
              />
              <span>{activeProvider.kind === "local" ? "Local" : "Cloud"} AI</span>
            </span>
          ) : (
            "AI Settings"
          )}
        </button>

        {fileName && (
          <button
            type="button"
            className={`btn btn-ghost ${rightPanel === "ask-ai" ? "is-active" : ""}`}
            onClick={() => onToggleRightPanel("ask-ai")}
          >
            Ask AI
          </button>
        )}

        <button
          type="button"
          className={`btn btn-ghost ${rightPanel === "vocab" ? "is-active" : ""}`}
          onClick={() => onToggleRightPanel("vocab")}
        >
          Vocabulary
        </button>
      </div>
    </header>
  );
};

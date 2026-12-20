import React, { useEffect, useState } from "react";
import type { ZoomMode } from "../shared/types";
import { clampPage, MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../pdf/viewerUtils";
import { Icon } from "./Icon";

export const PAGE_THEMES = ["white", "sepia", "night"] as const;
export type PageTheme = (typeof PAGE_THEMES)[number];

interface ReaderDockProps {
  currentPage: number;
  totalPages: number;
  zoomMode: ZoomMode;
  zoomScale: number;
  theme: PageTheme;
  focusMode: boolean;
  onGoToPage: (page: number) => void;
  onSetCustomZoom: (scale: number) => void;
  onSetFitWidth: () => void;
  onSetTheme: (theme: PageTheme) => void;
  onToggleFocus: () => void;
}

export const ReaderDock: React.FC<ReaderDockProps> = ({
  currentPage,
  totalPages,
  zoomMode,
  zoomScale,
  theme,
  focusMode,
  onGoToPage,
  onSetCustomZoom,
  onSetFitWidth,
  onSetTheme,
  onToggleFocus,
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

  return (
    <div
      className="reader-dock"
      role="toolbar"
      aria-label="Page controls"
      // Keeps the viewer's window-level mouseup from re-opening the selection popup.
      onMouseUp={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="btn"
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
        className="btn"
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
        className="btn"
        disabled={zoomScale <= MIN_ZOOM}
        onClick={() => onSetCustomZoom(zoomScale - ZOOM_STEP)}
        title="Zoom out (Ctrl+−)"
        aria-label="Zoom out"
      >
        <Icon name="minus" />
      </button>
      <span className="zoom-readout">{Math.round(zoomScale * 100)}%</span>
      <button
        type="button"
        className="btn"
        disabled={zoomScale >= MAX_ZOOM}
        onClick={() => onSetCustomZoom(zoomScale + ZOOM_STEP)}
        title="Zoom in (Ctrl+=)"
        aria-label="Zoom in"
      >
        <Icon name="plus" />
      </button>
      <button
        type="button"
        className={`btn ${zoomMode === "fit-width" ? "is-active" : ""}`}
        onClick={zoomMode === "fit-width" ? () => onSetCustomZoom(1.0) : onSetFitWidth}
        title="Fit page width (Ctrl+0)"
        aria-pressed={zoomMode === "fit-width"}
      >
        <Icon name="fit" />
        Fit
      </button>

      <div className="toolbar-divider" />

      {PAGE_THEMES.map((t) => (
        <button
          key={t}
          type="button"
          className={`btn ${theme === t ? "is-active" : ""}`}
          onClick={() => onSetTheme(t)}
          title={`${t} page`}
          aria-label={`${t} page`}
          aria-pressed={theme === t}
        >
          <span className={`theme-swatch theme-swatch-${t}`} />
        </button>
      ))}

      <div className="toolbar-divider" />

      <button
        type="button"
        className={`btn ${focusMode ? "is-active" : ""}`}
        onClick={onToggleFocus}
        title={focusMode ? "Leave focus mode (Esc)" : "Focus mode (F)"}
        aria-pressed={focusMode}
      >
        Focus <kbd>F</kbd>
      </button>
    </div>
  );
};

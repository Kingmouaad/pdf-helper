import React, { useEffect, useState } from "react";
import type { ZoomMode } from "../shared/types";
import { clampPage, MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../pdf/viewerUtils";
import { Icon } from "./Icon";
import { btn, KBD } from "./ui";

export const PAGE_THEMES = ["white", "sepia", "night"] as const;
export type PageTheme = (typeof PAGE_THEMES)[number];

const SWATCHES: Record<PageTheme, string> = {
  white: "bg-white",
  sepia: "bg-[#e9d9b8]",
  night: "border border-muted bg-[#1c1e23]",
};

/** Hidden when the reading area is narrow. Page themes and focus mode are also in Ctrl+K. */
const ROOMY = "@max-[700px]:hidden";

const READOUT = "min-w-11 text-center text-sm text-muted";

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
      className="absolute inset-x-0 bottom-5 z-40 mx-auto flex w-max max-w-[calc(100%-16px)] flex-wrap items-center justify-center gap-1 rounded-2xl border border-line-strong bg-surface p-1.5 shadow-pop select-none"
      data-ui="dock"
      role="toolbar"
      aria-label="Page controls"
      // Keeps the viewer's window-level mouseup from re-opening the selection popup.
      onMouseUp={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={btn("dock", "bar")}
        disabled={currentPage <= 1}
        onClick={() => onGoToPage(currentPage - 1)}
        title="Previous page"
        aria-label="Previous page"
      >
        <Icon name="prev" />
      </button>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          inputMode="numeric"
          className="h-11 w-[52px] rounded-md border border-line bg-app px-1.5 text-center [font-family:revert] text-sm leading-[normal] text-ink focus:border-accent focus:outline-none"
          value={pageInput}
          onChange={(e) => setPageInput(e.target.value)}
          onBlur={commitPageInput}
          onKeyDown={handlePageKeyDown}
          aria-label="Current page"
        />
        <span className={READOUT}>/ {totalPages}</span>
      </div>
      <button
        type="button"
        className={btn("dock", "bar")}
        disabled={currentPage >= totalPages}
        onClick={() => onGoToPage(currentPage + 1)}
        title="Next page"
        aria-label="Next page"
      >
        <Icon name="next" />
      </button>

      <div className={`mx-1 h-5 w-px bg-line ${ROOMY}`} />

      <button
        type="button"
        className={btn("dock", "bar")}
        disabled={zoomScale <= MIN_ZOOM}
        onClick={() => onSetCustomZoom(zoomScale - ZOOM_STEP)}
        title="Zoom out (Ctrl+−)"
        aria-label="Zoom out"
      >
        <Icon name="minus" />
      </button>
      <span className={`${READOUT} @max-[440px]:hidden`}>{Math.round(zoomScale * 100)}%</span>
      <button
        type="button"
        className={btn("dock", "bar")}
        disabled={zoomScale >= MAX_ZOOM}
        onClick={() => onSetCustomZoom(zoomScale + ZOOM_STEP)}
        title="Zoom in (Ctrl+=)"
        aria-label="Zoom in"
      >
        <Icon name="plus" />
      </button>
      <button
        type="button"
        className={btn("dock", "bar")}
        onClick={zoomMode === "fit-width" ? () => onSetCustomZoom(1.0) : onSetFitWidth}
        title="Fit page width (Ctrl+0)"
        aria-label="Fit page width"
        aria-pressed={zoomMode === "fit-width"}
      >
        <Icon name="fit" />
        <span className={ROOMY}>Fit</span>
      </button>

      <div className={`mx-1 h-5 w-px bg-line ${ROOMY}`} />

      {PAGE_THEMES.map((t) => (
        <button
          key={t}
          type="button"
          className={`${btn("dock", "bar")} ${ROOMY}`}
          onClick={() => onSetTheme(t)}
          title={`${t} page`}
          aria-label={`${t} page`}
          aria-pressed={theme === t}
        >
          <span className={`size-5 rounded-full ${SWATCHES[t]}`} />
        </button>
      ))}

      <div className={`mx-1 h-5 w-px bg-line ${ROOMY}`} />

      <button
        type="button"
        className={`${btn("dock", "bar")} ${ROOMY}`}
        onClick={onToggleFocus}
        title={focusMode ? "Leave focus mode (Esc)" : "Focus mode (F)"}
        aria-pressed={focusMode}
      >
        Focus <kbd className={KBD}>F</kbd>
      </button>
    </div>
  );
};

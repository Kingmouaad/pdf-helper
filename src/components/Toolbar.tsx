import React from "react";
import type { ProviderSummary, Theme } from "../shared/types";
import type { ChapterSpan } from "../pdf/viewerUtils";
import brand from "../assets/brand.svg";
import { Icon } from "./Icon";
import { btn, KBD } from "./ui";

// Icon-only buttons on narrow windows (aria-labels keep them accessible).
const WIDE_ONLY = "[@media(max-width:1180px)]:hidden";

// The toolbar is also the title bar: it leaves room for the window buttons, wherever the system puts them.
const TITLE_BAR =
  "shrink-0 select-none [-webkit-app-region:drag] pl-[calc(env(titlebar-area-x,0px)+14px)] pr-[calc(100vw-env(titlebar-area-x,0px)-env(titlebar-area-width,100vw)+14px)]";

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
  theme: Theme;
  onOpenPdf: () => void;
  onCloseBook: () => void;
  onOpenPalette: () => void;
  onToggleOutline: () => void;
  onToggleRightPanel: (panel: "ask-ai" | "vocab") => void;
  onOpenAISettings: () => void;
  onToggleTheme: () => void;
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
  theme,
  onOpenPdf,
  onCloseBook,
  onOpenPalette,
  onToggleOutline,
  onToggleRightPanel,
  onOpenAISettings,
  onToggleTheme,
}) => (
  <>
    <header className={`relative flex h-[52px] items-center justify-between gap-3 bg-surface bg-[radial-gradient(340px_90px_at_0_0,var(--color-accent-soft),transparent)] in-data-focus:hidden ${TITLE_BAR}`} data-ui="toolbar">
      <div className="flex min-w-0 flex-1 items-center gap-2 [&>button]:shrink-0">
        {!fileName && (
          <>
            <img src={brand} alt="" className="mr-1 size-7 shrink-0" />
            <span className="truncate font-serif text-lg text-ink">Vocabulary Reader</span>
          </>
        )}
        {fileName && (
          <button
            type="button"
            className={btn("ghost", "bar")}
            onClick={onCloseBook}
            title="Back to library"
            aria-label="Library"
          >
            <img src={brand} alt="" className="-my-1 size-6" />
            <span className={WIDE_ONLY}>Library</span>
          </button>
        )}
        {fileName && (
          <button
            type="button"
            className={btn("ghost", "bar")}
            onClick={onOpenPdf}
            title="Open a local PDF file (Ctrl+O)"
            aria-label="Open PDF"
          >
            <Icon name="open" />
          </button>
        )}
        {hasOutline && (
          <button
            type="button"
            className={btn("ghost", "bar")}
            onClick={onToggleOutline}
            title="Toggle table of contents"
            aria-label="Contents"
            aria-pressed={outlineOpen}
          >
            <Icon name="list" />
          </button>
        )}
        {fileName && (
          <span className="ml-1 truncate text-sm text-ink" title={fileName}>
            {fileName}
            {chapter?.title && <span className="text-muted"> · {chapter.title}</span>}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2">
        <button
          type="button"
          className="inline-flex min-h-11 w-[clamp(80px,24vw,300px)] min-w-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-line bg-app px-[11px] py-1.5 text-sm leading-[normal] font-medium text-muted [transition:translate_0.08s_ease] active:translate-y-px [@media(max-width:1000px)]:w-auto"
          onClick={onOpenPalette}
          aria-label="Search words, pages, chapters (Ctrl+K)"
        >
          <span className="truncate [@media(max-width:1000px)]:hidden">Search words, pages, chapters</span>
          <kbd className={KBD}>Ctrl K</kbd>
        </button>

        {fileName && (
          <button
            type="button"
            className={btn("ghost", "bar")}
            onClick={() => onToggleRightPanel("ask-ai")}
            title="Ask AI about this book"
            aria-label="Ask AI"
            aria-pressed={rightPanel === "ask-ai"}
          >
            <Icon name="sparkles" />
            <span className={WIDE_ONLY}>Ask AI</span>
          </button>
        )}

        <button
          type="button"
          className={btn("ghost", "bar")}
          onClick={onOpenAISettings}
          title="Configure AI providers & target language"
          aria-label="AI settings"
        >
          {activeProvider ? (
            <>
              <span
                className={`size-2 rounded-full ${activeProvider.kind === "local" ? "bg-[#34d399]" : "bg-[#60a5fa]"}`}
              />
              <span className={WIDE_ONLY}>
                {activeProvider.kind === "local" ? "Local" : "Cloud"} AI
              </span>
            </>
          ) : (
            <span>AI Settings</span>
          )}
        </button>

        <button
          type="button"
          className={btn("ghost", "bar")}
          onClick={() => onToggleRightPanel("vocab")}
          title="Saved vocabulary"
          aria-label={`Vocabulary, ${wordCount} saved words`}
          aria-pressed={rightPanel === "vocab"}
        >
          <Icon name="bookmark" />
          <span className={WIDE_ONLY}>Vocabulary</span>
          <span className="text-accent">{wordCount}</span>
        </button>

        <button
          type="button"
          className={btn("ghost", "bar")}
          onClick={onToggleTheme}
          title={theme === "light" ? "Dark mode" : "Light mode"}
          aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
        >
          {/* The key makes the new icon turn in when the theme changes. */}
          <span key={theme} className="animate-turn-in">
            <Icon name={theme === "light" ? "moon" : "sun"} />
          </span>
        </button>
      </div>
    </header>

    {fileName && (
      <div
        className={`hidden h-[30px] items-center bg-viewer text-xs text-muted in-data-focus:flex ${TITLE_BAR}`}
        data-ui="toolbar"
      >
        <span className="truncate">{chapter?.title || fileName}</span>
      </div>
    )}

    {fileName && totalPages > 0 && (
      <div
        className="flex shrink-0 gap-0.5 bg-surface px-3.5 in-data-focus:hidden"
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
              className="h-[3px] basis-0 bg-line"
              style={{ flexGrow: length }}
              title={span.title || undefined}
            >
              <div className="h-full bg-accent" style={{ width: `${read * 100}%` }} />
            </div>
          );
        })}
      </div>
    )}
  </>
);

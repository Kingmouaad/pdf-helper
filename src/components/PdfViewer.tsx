import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { SavedWord, SelectionContext, ZoomMode } from "../shared/types";
import { extractSelectionFromWindow } from "../pdf/selectionContext";
import {
  clampPage,
  computeFitWidthScale,
  findActivePage,
  type PageRectSummary,
} from "../pdf/viewerUtils";
import { linkTarget, type PageLink } from "../pdf/links";
import { buildEntries, claimSeen, type SeenLedger, type WordEntry } from "../pdf/hashiya";
import { PdfPage } from "./PdfPage";

const SEEN_STORAGE_KEY = "hashiya.seen";
const NO_ENTRIES: WordEntry[] = [];

/** Mark keys as counted today (persisted, so restarts don't recount) and return the new ones. */
function claimToday(keys: string[]): string[] {
  let stored: SeenLedger | null = null;
  try {
    stored = JSON.parse(localStorage.getItem(SEEN_STORAGE_KEY) ?? "null") as SeenLedger | null;
  } catch {
    // unreadable ledger: start a new one
  }
  const { ledger, fresh } = claimSeen(stored, new Date().toDateString(), keys);
  localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(ledger));
  return fresh;
}

interface PdfViewerProps {
  docKey: string;
  fileName: string;
  filePath: string;
  pdfDoc: PDFDocumentProxy;
  defaultPageSize: { widthPoints: number; heightPoints: number };
  initialPage: number;
  currentPage: number;
  zoomMode: ZoomMode;
  zoomScale: number;
  scrollRequest: { page: number; nonce: number } | null;
  onPageChange: (page: number) => void;
  onComputedFitScale: (scale: number) => void;
  onTextSelected: (ctx: SelectionContext | null) => void;
  /** Bumped by the app when the vocabulary changes. */
  vocabNonce: number;
  figureSelectActive: boolean;
  onFigureCaptured: (imageDataUrl: string, pageNumber: number) => void;
  onFigureCancel: () => void;
  findQuery: string;
}

// Memoized: App re-renders for unrelated state (popup, panels, recents) and every
// re-render would otherwise rebuild one element per page of the book.
export const PdfViewer: React.FC<PdfViewerProps> = React.memo(({
  docKey,
  fileName,
  filePath,
  pdfDoc,
  defaultPageSize,
  initialPage,
  currentPage,
  zoomMode,
  zoomScale,
  scrollRequest,
  onPageChange,
  onComputedFitScale,
  onTextSelected,
  vocabNonce,
  figureSelectActive,
  onFigureCaptured,
  onFigureCancel,
  findQuery,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const programmaticScrollUntilRef = useRef<number>(0);
  /** The page being read and how far down it the window starts, in page heights. */
  const anchorRef = useRef<{ page: number; offset: number } | null>(null);
  const initialScrollDoneRef = useRef<string | null>(null);

  const [visibleSet, setVisibleSet] = useState<Set<number>>(() => new Set([initialPage]));

  const totalPages = pdfDoc.numPages;

  // Fit-width resize observer
  useEffect(() => {
    if (zoomMode !== "fit-width") return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const updateFitScale = () => {
      const nextScale = computeFitWidthScale(
        container.clientWidth,
        defaultPageSize.widthPoints
      );
      onComputedFitScale(nextScale);
    };

    updateFitScale();
    const ro = new ResizeObserver(updateFitScale);
    ro.observe(container);
    return () => ro.disconnect();
  }, [zoomMode, defaultPageSize.widthPoints, onComputedFitScale]);

  const registerPageRef = useCallback(
    (pageNumber: number, el: HTMLDivElement | null) => {
      if (el) {
        pageElementsRef.current.set(pageNumber, el);
      } else {
        pageElementsRef.current.delete(pageNumber);
      }
    },
    []
  );

  const scrollToPageImmediate = useCallback(
    (targetPage: number, behavior: ScrollBehavior = "auto", offset = 0) => {
      const container = scrollContainerRef.current;
      const clamped = clampPage(targetPage, totalPages);
      const pageEl = pageElementsRef.current.get(clamped);
      if (!container || !pageEl) return;

      programmaticScrollUntilRef.current = performance.now() + 350;
      anchorRef.current = { page: clamped, offset };
      const topOffset = Math.max(0, pageEl.offsetTop + offset * pageEl.offsetHeight - 20);
      container.scrollTo({ top: topOffset, behavior });
    },
    [totalPages]
  );

  // Zooming, or a side panel that narrows the page, changes every page's height: stay on the
  // same line instead of the same number of pixels from the start of the book.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (anchor) scrollToPageImmediate(anchor.page, "auto", anchor.offset);
  }, [zoomScale, scrollToPageImmediate]);

  const followLink = useCallback(
    async (link: PageLink, fromPage: number) => {
      if (link.url) {
        window.open(link.url); // main.ts hands it to the system browser
        return;
      }
      const target = await linkTarget(pdfDoc, link, fromPage);
      if (!target) return;
      onTextSelected(null);
      onPageChange(clampPage(target.page, totalPages));
      scrollToPageImmediate(target.page, "auto", target.offset);
    },
    [pdfDoc, totalPages, onTextSelected, onPageChange, scrollToPageImmediate]
  );

  // Restore lastPage once per opened document
  useEffect(() => {
    if (initialScrollDoneRef.current === docKey) {
      return;
    }
    initialScrollDoneRef.current = docKey;

    const target = clampPage(initialPage, totalPages);
    // Wait one animation frame so page placeholders have their initial layout heights
    const rafId = requestAnimationFrame(() => {
      scrollToPageImmediate(target, "auto");
    });
    return () => cancelAnimationFrame(rafId);
  }, [docKey, initialPage, totalPages, scrollToPageImmediate]);

  // Handle explicit page jumps (toolbar buttons, page input, outline clicks)
  useEffect(() => {
    if (!scrollRequest) return;
    scrollToPageImmediate(scrollRequest.page, "auto");
  }, [scrollRequest, scrollToPageImmediate]);

  // IntersectionObserver to track pages near the viewport
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        setVisibleSet((prev) => {
          const next = new Set(prev);
          let changed = false;
          for (const entry of entries) {
            const raw = entry.target.getAttribute("data-page-number");
            const pageNum = raw ? Number.parseInt(raw, 10) : NaN;
            if (Number.isNaN(pageNum)) continue;
            if (entry.isIntersecting) {
              if (!next.has(pageNum)) {
                next.add(pageNum);
                changed = true;
              }
            } else if (next.has(pageNum)) {
              next.delete(pageNum);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      {
        root: container,
        rootMargin: "900px 0px",
        threshold: 0,
      }
    );

    for (const el of pageElementsRef.current.values()) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [docKey, totalPages, zoomScale]);

  // Scroll listener to keep currentPage synced as the user reads.
  // Reads the latest page/callback through refs so it binds once, not on every page turn.
  const currentPageRef = useRef(currentPage);
  const onPageChangeRef = useRef(onPageChange);
  currentPageRef.current = currentPage;
  onPageChangeRef.current = onPageChange;

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const rectOf = (pageNumber: number): PageRectSummary | null => {
      const el = pageElementsRef.current.get(pageNumber);
      return el
        ? { pageNumber, top: el.offsetTop, height: el.offsetHeight }
        : null;
    };

    let rafPending = false;
    const handleScroll = () => {
      if (rafPending) return;
      rafPending = true;

      requestAnimationFrame(() => {
        rafPending = false;
        const active = findActivePage(
          totalPages,
          rectOf,
          container.scrollTop,
          container.clientHeight
        );
        const rect = rectOf(active);
        if (rect) {
          // 20: the gap scrollToPageImmediate leaves above a page
          const offset = (container.scrollTop + 20 - rect.top) / rect.height;
          anchorRef.current = { page: active, offset };
        }
        if (performance.now() < programmaticScrollUntilRef.current) {
          return;
        }
        if (active !== currentPageRef.current) {
          onPageChangeRef.current(active);
        }
      });
    };

    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, [totalPages]);

  const activePages = useMemo(() => {
    const set = new Set(visibleSet);
    for (let offset = -2; offset <= 2; offset++) {
      const p = currentPage + offset;
      if (p >= 1 && p <= totalPages) {
        set.add(p);
      }
    }
    return set;
  }, [visibleSet, currentPage, totalPages]);

  const pageNumbers = useMemo(
    () => Array.from({ length: totalPages }, (_, index) => index + 1),
    [totalPages]
  );

  // Saved words shown as margin notes.
  const [words, setWords] = useState<SavedWord[]>([]);
  useEffect(() => {
    let cancelled = false;
    window.pdfReaderAPI
      .listWords()
      .then((list) => {
        if (!cancelled) setWords(list);
      })
      .catch((err) => console.error("Failed to load saved words", err));
    return () => {
      cancelled = true;
    };
  }, [vocabNonce]);

  const entries = useMemo(() => buildEntries(words), [words]);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const applySeen = useCallback((entry: WordEntry, seenCount: number) => {
    if (entry.seen === seenCount) return;
    setWords((prev) =>
      prev.map((w) => (entry.ids.includes(w.id) ? { ...w, seenCount } : w))
    );
    for (const id of entry.ids) {
      window.pdfReaderAPI
        .updateWord(id, { seenCount })
        .catch((err) => console.error("Failed to update seen count", err));
    }
  }, []);

  /** "I know this", "Still learning" or a fresh lookup: also settles today's count. */
  const setSeen = useCallback(
    (key: string, seenCount: number) => {
      const entry = entriesRef.current.find((e) => e.key === key);
      if (!entry) return;
      claimToday([key]);
      applySeen(entry, seenCount);
    },
    [applySeen]
  );

  const handleSeen = useCallback(
    (keys: string[]) => {
      for (const key of claimToday(keys)) {
        const entry = entriesRef.current.find((e) => e.key === key);
        if (entry) applySeen(entry, entry.seen + 1);
      }
    },
    [applySeen]
  );

  useEffect(() => {
    if (!figureSelectActive) return;
    window.getSelection()?.removeAllRanges();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFigureCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [figureSelectActive, onFigureCancel]);

  const selectionSeqRef = useRef(0);
  const handleSelectionCapture = useCallback(() => {
    // Wait a tick so browser selection finalizes on mouseup/dblclick
    requestAnimationFrame(() => {
      const seq = ++selectionSeqRef.current;
      void extractSelectionFromWindow(
        window.getSelection(),
        fileName,
        filePath
      ).then((ctx) => {
        // Extraction is async (lazy lemmatizer): drop results superseded by a newer
        // selection or a deselect, so a stale popup can't appear.
        if (seq !== selectionSeqRef.current) return;
        onTextSelected(ctx);
        if (!ctx) return;
        // Looking a saved word up again means it isn't learned yet.
        const forms = [ctx.lemma, ctx.normalizedText.toLowerCase()];
        const entry = entriesRef.current.find((e) =>
          e.forms.some((f) => forms.includes(f))
        );
        if (entry) setSeen(entry.key, 0);
      });
    });
  }, [fileName, filePath, onTextSelected, setSeen]);

  // Capture mouseup anywhere on window (so dragging past page edge still triggers popup)
  useEffect(() => {
    const onWindowMouseUp = (e: MouseEvent) => {
      const targetEl =
        e.target instanceof Element
          ? e.target
          : e.target instanceof Node
            ? e.target.parentElement
            : null;
      if (
        targetEl?.closest("[data-ui]") // popup, panels, dialogs, toolbar, outline, dock, margin notes
      ) {
        return;
      }
      handleSelectionCapture();
    };
    window.addEventListener("mouseup", onWindowMouseUp);
    return () => window.removeEventListener("mouseup", onWindowMouseUp);
  }, [handleSelectionCapture]);

  return (
    <div
      ref={scrollContainerRef}
      className="flex-auto overflow-auto bg-viewer px-6 pt-5 pb-24 outline-none"
      tabIndex={0}
      onDoubleClick={handleSelectionCapture}
      onKeyUp={(e) => {
        if (e.shiftKey) {
          handleSelectionCapture();
        }
      }}
    >
      <div className="flex flex-col items-center gap-4">
        {pageNumbers.map((pageNumber) => (
          <PdfPage
            key={`${docKey}-${pageNumber}`}
            pdfDoc={pdfDoc}
            pageNumber={pageNumber}
            scale={zoomScale}
            defaultSize={defaultPageSize}
            isActiveRegion={activePages.has(pageNumber)}
            registerPageRef={registerPageRef}
            entries={activePages.has(pageNumber) ? entries : NO_ENTRIES}
            onSeen={handleSeen}
            onSetSeen={setSeen}
            onFollowLink={followLink}
            findQuery={findQuery}
            onFigureCaptured={
              figureSelectActive && activePages.has(pageNumber) ? onFigureCaptured : undefined
            }
          />
        ))}
      </div>
    </div>
  );
});

PdfViewer.displayName = "PdfViewer";

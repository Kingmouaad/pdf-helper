import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { SelectionContext, ZoomMode } from "../shared/types";
import { extractSelectionFromWindow } from "../pdf/selectionContext";
import {
  clampPage,
  computeFitWidthScale,
  findActivePage,
  type PageRectSummary,
} from "../pdf/viewerUtils";
import { PdfPage } from "./PdfPage";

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
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const programmaticScrollUntilRef = useRef<number>(0);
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
    (targetPage: number, behavior: ScrollBehavior = "auto") => {
      const container = scrollContainerRef.current;
      const clamped = clampPage(targetPage, totalPages);
      const pageEl = pageElementsRef.current.get(clamped);
      if (!container || !pageEl) return;

      programmaticScrollUntilRef.current = performance.now() + 350;
      const topOffset = Math.max(0, pageEl.offsetTop - 20);
      container.scrollTo({ top: topOffset, behavior });
    },
    [totalPages]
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
      if (performance.now() < programmaticScrollUntilRef.current) {
        return;
      }
      if (rafPending) return;
      rafPending = true;

      requestAnimationFrame(() => {
        rafPending = false;
        if (performance.now() < programmaticScrollUntilRef.current) {
          return;
        }
        const active = findActivePage(
          totalPages,
          rectOf,
          container.scrollTop,
          container.clientHeight
        );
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
        if (seq === selectionSeqRef.current) onTextSelected(ctx);
      });
    });
  }, [fileName, filePath, onTextSelected]);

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
        targetEl?.closest(".selection-popup, .side-panel, .modal-card, .toolbar, .outline-sidebar")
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
      className="pdf-scroll-container"
      tabIndex={0}
      onDoubleClick={handleSelectionCapture}
      onKeyUp={(e) => {
        if (e.shiftKey) {
          handleSelectionCapture();
        }
      }}
    >
      <div className="pdf-pages-column">
        {pageNumbers.map((pageNumber) => (
          <PdfPage
            key={`${docKey}-${pageNumber}`}
            pdfDoc={pdfDoc}
            pageNumber={pageNumber}
            scale={zoomScale}
            defaultSize={defaultPageSize}
            isActiveRegion={activePages.has(pageNumber)}
            registerPageRef={registerPageRef}
          />
        ))}
      </div>
    </div>
  );
});

PdfViewer.displayName = "PdfViewer";

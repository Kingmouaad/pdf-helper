import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type {
  AIStateSnapshot,
  DocumentReadingState,
  OpenedPdf,
  ReadingState,
  SavedWord,
  SelectionContext,
  Theme,
  ZoomMode,
} from "./shared/types";
import { loadPdf } from "./pdf/pdfWorker";
import {
  chapterSpans,
  clampPage,
  clampZoom,
  resolveOutline,
  ZOOM_STEP,
  type ChapterSpan,
  type OutlineNode,
} from "./pdf/viewerUtils";
import { AISettingsModal } from "./components/AISettingsModal";
import { AskAIPanel } from "./components/AskAIPanel";
import { ChapterTools } from "./components/ChapterTools";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { ExportModal } from "./components/ExportModal";
import { OutlineSidebar } from "./components/OutlineSidebar";
import { PdfViewer } from "./components/PdfViewer";
import { PAGE_THEMES, ReaderDock, type PageTheme } from "./components/ReaderDock";
import { autoSoundOn, SelectionPopup } from "./components/SelectionPopup";
import { Toolbar } from "./components/Toolbar";
import { UpdateCard } from "./components/UpdateCard";
import { VocabularyDrawer } from "./components/VocabularyDrawer";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { getTtsStatus, initPreferredVoice, prefetchKokoroModel } from "./audio/kokoroTts";
import { loadLemmatizer } from "./pdf/lemmatizer";
import { useMediaQuery } from "./hooks/useMediaQuery";

interface ActiveDocument {
  docKey: string;
  filePath: string;
  fileName: string;
  pdfDoc: PDFDocumentProxy;
  defaultPageSize: { widthPoints: number; heightPoints: number };
  initialPage: number;
  outline: OutlineNode[];
}

function sortRecentDocuments(state: ReadingState): DocumentReadingState[] {
  return Object.values(state.documents).sort((a, b) =>
    b.lastOpenedAt.localeCompare(a.lastOpenedAt)
  );
}

const DEFAULT_AI_STATE: AIStateSnapshot = {
  settings: {
    targetLanguage: "ar",
    activeProviderId: null,
    fallbackOrder: [],
  },
  providers: [],
};

export const App: React.FC = () => {
  const [activeDoc, setActiveDoc] = useState<ActiveDocument | null>(null);
  const [recentDocuments, setRecentDocuments] = useState<DocumentReadingState[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit-width");
  const [zoomScale, setZoomScale] = useState(1.0);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [scrollRequest, setScrollRequest] = useState<{
    page: number;
    nonce: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Milestones 2-7 state
  const [selection, setSelection] = useState<SelectionContext | null>(null);
  const [aiState, setAiState] = useState<AIStateSnapshot>(DEFAULT_AI_STATE);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rightPanel, setRightPanel] = useState<"none" | "ask-ai" | "vocab">("none");
  const [attachedChatSelection, setAttachedChatSelection] = useState<string | null>(null);
  const [vocabRefreshNonce, setVocabRefreshNonce] = useState(0);
  const [exportModalState, setExportModalState] = useState<{
    open: boolean;
    selectedIds: string[];
    availableBooks: string[];
  }>({ open: false, selectedIds: [], availableBooks: [] });
  const [wordCount, setWordCount] = useState(0);
  const [figureSelectActive, setFigureSelectActive] = useState(false);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [palette, setPalette] = useState<"closed" | "all" | "find">("closed");
  const [findQuery, setFindQuery] = useState("");
  const [chapterCheck, setChapterCheck] = useState<ChapterSpan | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [pageTheme, setPageTheme] = useState<PageTheme>(() => {
    const stored = localStorage.getItem("pageTheme");
    return PAGE_THEMES.find((t) => t === stored) ?? "white";
  });

  const activeDocRef = useRef<ActiveDocument | null>(null);
  const currentPageRef = useRef(1);
  const zoomModeRef = useRef<ZoomMode>("fit-width");
  const zoomScaleRef = useRef(1.0);
  const saveTimerRef = useRef<number | null>(null);

  activeDocRef.current = activeDoc;
  currentPageRef.current = currentPage;
  zoomModeRef.current = zoomMode;
  zoomScaleRef.current = zoomScale;

  // In a narrow window a side panel takes the place of the contents list, which comes back after it.
  const narrow = useMediaQuery("(max-width: 1200px)");
  const theme: Theme = useMediaQuery("(prefers-color-scheme: light)") ? "light" : "dark";
  const toggleTheme = () =>
    void window.pdfReaderAPI.setTheme(theme === "light" ? "dark" : "light");
  const outlineShown = outlineOpen && !(narrow && rightPanel !== "none");
  const toggleOutline = () => {
    setOutlineOpen(!outlineShown);
    if (narrow) setRightPanel("none");
  };

  const activeProvider = useMemo(() => {
    const id = aiState.settings.activeProviderId;
    return (
      aiState.providers.find((p) => p.id === id) ?? aiState.providers[0] ?? null
    );
  }, [aiState]);

  const chapters = useMemo(
    () => (activeDoc ? chapterSpans(activeDoc.outline, activeDoc.pdfDoc.numPages) : []),
    [activeDoc]
  );
  const chapter = chapters.find((c) => currentPage >= c.start && currentPage <= c.end);

  const bumpVocab = useCallback(() => setVocabRefreshNonce((n) => n + 1), []);

  useEffect(() => {
    window.pdfReaderAPI.listWords().then(
      (words) => setWordCount(words.length),
      () => {}
    );
  }, [vocabRefreshNonce]);

  useEffect(() => {
    localStorage.setItem("pageTheme", pageTheme);
  }, [pageTheme]);

  useEffect(() => {
    if (rightPanel !== "ask-ai") setFigureSelectActive(false);
  }, [rightPanel]);

  const persistCurrentState = useCallback(async () => {
    const doc = activeDocRef.current;
    if (!doc) return;

    const payload: DocumentReadingState = {
      filePath: doc.filePath,
      fileName: doc.fileName,
      lastPage: clampPage(currentPageRef.current, doc.pdfDoc.numPages),
      totalPages: doc.pdfDoc.numPages,
      zoomMode: zoomModeRef.current,
      zoomScale: zoomScaleRef.current,
      lastOpenedAt: new Date().toISOString(),
    };

    const updated = await window.pdfReaderAPI.saveDocumentState(payload);
    setRecentDocuments(sortRecentDocuments(updated));
  }, []);

  const schedulePersistState = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistCurrentState();
    }, 250);
  }, [persistCurrentState]);

  const loadOpenedPdf = useCallback(
    async (opened: OpenedPdf, overrideStartPage?: number) => {
      setIsLoading(true);
      setErrorMessage(null);
      setSelection(null);

      try {
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        await persistCurrentState();

        const previousPdf = activeDocRef.current?.pdfDoc;
        const loadingTask = loadPdf(opened.data);
        const pdfDoc = await loadingTask.promise;

        const firstPage = await pdfDoc.getPage(1);
        const firstViewport = firstPage.getViewport({ scale: 1 });

        const saved = opened.savedState;
        const restoredPage = overrideStartPage
          ? clampPage(overrideStartPage, pdfDoc.numPages)
          : saved
            ? clampPage(saved.lastPage, pdfDoc.numPages)
            : 1;
        const restoredZoomMode: ZoomMode = saved?.zoomMode ?? "fit-width";
        const restoredZoomScale = saved ? clampZoom(saved.zoomScale) : 1.0;

        if (previousPdf) {
          void previousPdf.loadingTask.destroy();
        }

        setZoomMode(restoredZoomMode);
        setZoomScale(restoredZoomScale);
        setCurrentPage(restoredPage);
        setOutlineOpen(false);
        setScrollRequest(null);
        setFocusMode(false);
        setFigureSelectActive(false);
        setAttachedImage(null);
        setFindQuery("");
        setChapterCheck(null);

        const nextDoc: ActiveDocument = {
          docKey: `${opened.filePath}::${Date.now()}`,
          filePath: opened.filePath,
          fileName: opened.fileName,
          pdfDoc,
          defaultPageSize: {
            widthPoints: firstViewport.width,
            heightPoints: firstViewport.height,
          },
          initialPage: restoredPage,
          outline: [],
        };

        activeDocRef.current = nextDoc;
        currentPageRef.current = restoredPage;
        zoomModeRef.current = restoredZoomMode;
        zoomScaleRef.current = restoredZoomScale;

        setActiveDoc(nextDoc);
        // The contents list of a long book takes a while: it joins the page when it is ready.
        resolveOutline(pdfDoc).then(
          (outline) =>
            setActiveDoc((doc) => (doc?.docKey === nextDoc.docKey ? { ...doc, outline } : doc)),
          (err) => console.warn("Could not read the table of contents:", err)
        );
        await persistCurrentState();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to load the selected PDF.";
        setErrorMessage(message);
      } finally {
        setIsLoading(false);
      }
    },
    [persistCurrentState]
  );

  // Startup: restore reading state, AI state, and auto-open last book
  useEffect(() => {
    let cancelled = false;
    initPreferredVoice();
    // Warm the lemmatizer lexicon (own chunk) when the UI is idle, not while the first book loads.
    const idleHandle = window.requestIdleCallback(() => void loadLemmatizer(), { timeout: 5000 });

    const init = async () => {
      try {
        const [state, loadedAi] = await Promise.all([
          window.pdfReaderAPI.getReadingState(),
          window.pdfReaderAPI.getAIState(),
        ]);
        if (cancelled) return;
        setRecentDocuments(sortRecentDocuments(state));
        setAiState(loadedAi);

        if (state.lastOpenedFilePath) {
          const opened = await window.pdfReaderAPI.openPdfPath(
            state.lastOpenedFilePath
          );
          if (!cancelled && opened) {
            await loadOpenedPdf(opened);
            return;
          }
        }
      } catch {
        // Fallback to welcome screen
      }
      if (!cancelled) {
        setIsLoading(false);
      }
    };
    void init();

    return () => {
      cancelled = true;
      window.cancelIdleCallback(idleHandle);
    };
  }, [loadOpenedPdf]);

  // The voice model takes ~300 MB: warm it only for a reader who hears every word, once a book is open.
  useEffect(() => {
    if (!activeDoc || !autoSoundOn() || getTtsStatus().status !== "idle") return;
    // Not in the first seconds, when the pages are being drawn. A word clicked earlier loads it at once.
    const handle = window.setTimeout(prefetchKokoroModel, 4000);
    return () => window.clearTimeout(handle);
  }, [activeDoc]);

  // The start screen from index.html leaves once the library or the last book is ready, and its
  // opening movement (0.6 s, over the loading) is complete. With reduced motion there is none to wait for.
  useEffect(() => {
    const splash = document.getElementById("splash");
    if (isLoading || !splash) return;
    const opening = splash.querySelector(".mark")?.getAnimations() ?? [];
    void Promise.allSettled(opening.map((a) => a.finished)).then(() => {
      splash.classList.add("done");
      window.setTimeout(() => splash.remove(), 300); // after its fade
    });
  }, [isLoading]);

  const slimTitleBar = focusMode && activeDoc !== null;
  useEffect(() => {
    void window.pdfReaderAPI.setSlimTitleBar(slimTitleBar);
  }, [slimTitleBar]);

  // Persist on page or zoom changes
  useEffect(() => {
    if (!activeDoc) return;
    schedulePersistState();
  }, [activeDoc, currentPage, zoomMode, zoomScale, schedulePersistState]);

  // Flush state before window closes
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      void persistCurrentState();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [persistCurrentState]);

  const handleOpenDialog = useCallback(async () => {
    const opened = await window.pdfReaderAPI.openPdfDialog();
    if (opened) {
      await loadOpenedPdf(opened);
    }
  }, [loadOpenedPdf]);

  const handleOpenRecent = useCallback(
    async (filePath: string) => {
      const opened = await window.pdfReaderAPI.openPdfPath(filePath);
      if (!opened) {
        setErrorMessage(`Could not open "${filePath}". The file may have moved.`);
        return;
      }
      await loadOpenedPdf(opened);
    },
    [loadOpenedPdf]
  );

  const handleRemoveRecent = useCallback(async (filePath: string) => {
    const next = await window.pdfReaderAPI.removeRecentDocument(filePath);
    setRecentDocuments(sortRecentDocuments(next));
  }, []);

  const handleCloseBook = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    await persistCurrentState();
    const prev = activeDocRef.current?.pdfDoc;
    setActiveDoc(null);
    setOutlineOpen(false);
    setSelection(null);
    setFocusMode(false);
    setFigureSelectActive(false);
    setAttachedImage(null);
    setFindQuery("");
    setChapterCheck(null);
    if (rightPanel === "ask-ai") {
      setRightPanel("none");
    }
    if (prev) {
      void prev.loadingTask.destroy();
    }
  }, [persistCurrentState, rightPanel]);

  useEffect(() => {
    return window.pdfReaderAPI.onMenuOpenPdf(() => {
      void handleOpenDialog();
    });
  }, [handleOpenDialog]);

  const handleGoToPage = useCallback((page: number) => {
    const doc = activeDocRef.current;
    if (!doc) return;
    const target = clampPage(page, doc.pdfDoc.numPages);
    setSelection(null);
    setCurrentPage(target);
    setScrollRequest({ page: target, nonce: Date.now() });
  }, []);

  const handleSetCustomZoom = useCallback((scale: number) => {
    setSelection(null);
    setZoomMode("custom");
    setZoomScale(clampZoom(scale));
  }, []);

  const handleSetFitWidth = useCallback(() => {
    setSelection(null);
    setZoomMode("fit-width");
  }, []);

  const handleComputedFitScale = useCallback((scale: number) => {
    setZoomScale(scale);
  }, []);

  // Ctrl/Cmd + "=" / "-" / "0" zoom shortcuts (the app menu defines none).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !activeDocRef.current) return;
      if (e.key === "=" || e.key === "+") {
        handleSetCustomZoom(zoomScaleRef.current + ZOOM_STEP);
      } else if (e.key === "-") {
        handleSetCustomZoom(zoomScaleRef.current - ZOOM_STEP);
      } else if (e.key === "0") {
        handleSetFitWidth();
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSetCustomZoom, handleSetFitWidth]);

  const toggleFocus = useCallback(() => {
    setSelection(null);
    setFigureSelectActive(false);
    setFocusMode((v) => !v);
  }, []);

  // Ctrl/Cmd+K palette, Ctrl/Cmd+F search in the book, F focus mode, Esc to leave it. Capture phase, so an open
  // popup or dialog is still in the DOM when Esc is checked.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === "k" || (key === "f" && activeDocRef.current))) {
        e.preventDefault();
        if (document.querySelector("[data-modal]")) return;
        const mode = key === "k" ? "all" : "find";
        setSelection(null);
        setPalette((prev) => (prev === mode ? "closed" : mode));
        return;
      }
      if (!activeDocRef.current || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (
        document.querySelector("dialog[open], [data-modal]") ||
        (e.target as Element).closest?.("input, textarea, select, [contenteditable]")
      ) {
        return;
      }
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFocus();
      } else if (e.key === "Escape" && !figureSelectActive && !document.querySelector('[data-ui="popup"]')) {
        setFindQuery("");
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [toggleFocus, figureSelectActive]);

  const handleFigureCaptured = useCallback((imageDataUrl: string) => {
    setAttachedImage(imageDataUrl);
    setFigureSelectActive(false);
    setRightPanel("ask-ai");
  }, []);

  const handleFigureCancel = useCallback(() => setFigureSelectActive(false), []);

  const handleToggleRightPanel = useCallback((panel: "ask-ai" | "vocab") => {
    setFocusMode(false);
    setRightPanel((prev) => (prev === panel ? "none" : panel));
  }, []);

  const handleCheckChapter = useCallback((span: ChapterSpan) => {
    setSelection(null);
    setFocusMode(false);
    setChapterCheck(span);
    setRightPanel("ask-ai");
  }, []);

  const handleAskAIAboutSelection = useCallback((ctx: SelectionContext) => {
    setAttachedChatSelection(ctx.selectedText);
    setRightPanel("ask-ai");
    setFocusMode(false);
    setSelection(null);
  }, []);

  const handleJumpToWord = useCallback(
    async (word: SavedWord) => {
      const current = activeDocRef.current;
      if (
        current &&
        (current.filePath === word.documentPath ||
          current.fileName === word.documentTitle)
      ) {
        handleGoToPage(word.pageNumber);
        return;
      }

      if (word.documentPath) {
        const opened = await window.pdfReaderAPI.openPdfPath(word.documentPath);
        if (opened) {
          await loadOpenedPdf(opened, word.pageNumber);
          return;
        }
      }

      setErrorMessage(
        `Could not reopen "${word.documentTitle}" directly. Open the PDF manually to jump to page ${word.pageNumber}.`
      );
    },
    [handleGoToPage, loadOpenedPdf]
  );

  // Drag & drop .pdf anywhere
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDraggingFile) {
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);

    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const filePath = window.pdfReaderAPI.getPathForFile(file);
    if (!filePath || !filePath.toLowerCase().endsWith(".pdf")) {
      setErrorMessage("Please drop a valid .pdf file.");
      return;
    }
    const opened = await window.pdfReaderAPI.openPdfPath(filePath);
    if (opened) {
      await loadOpenedPdf(opened);
    } else {
      setErrorMessage("Failed to read the dropped PDF file.");
    }
  };

  const paletteCommands: PaletteCommand[] = [
    ...(activeDoc
      ? [
          ...(activeDoc.outline.length > 0
            ? [
                {
                  label: "Toggle contents",
                  run: () => {
                    setFocusMode(false);
                    toggleOutline();
                  },
                },
              ]
            : []),
          { label: "Search in this book", hint: "Ctrl+F", run: () => setPalette("find") },
          ...(chapter?.node
            ? [{ label: "Check this chapter", run: () => handleCheckChapter(chapter) }]
            : []),
          { label: "Toggle Ask AI", run: () => handleToggleRightPanel("ask-ai") },
          { label: "Toggle focus mode", hint: "F", run: toggleFocus },
          { label: "Back to library", run: () => void handleCloseBook() },
        ]
      : []),
    { label: "Toggle vocabulary", run: () => handleToggleRightPanel("vocab") },
    ...PAGE_THEMES.map((t) => ({ label: `Page theme: ${t}`, run: () => setPageTheme(t) })),
    { label: theme === "light" ? "Dark mode" : "Light mode", run: toggleTheme },
    { label: "AI settings", run: () => setSettingsOpen(true) },
    { label: "Open PDF", hint: "Ctrl+O", run: () => void handleOpenDialog() },
  ];

  return (
    <div
      className="relative flex size-full flex-col"
      data-focus={(focusMode && activeDoc) ? true : undefined}
      data-page-theme={pageTheme}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={(e) => {
        void handleDrop(e);
      }}
    >
      <Toolbar
        fileName={activeDoc?.fileName ?? null}
        currentPage={currentPage}
        totalPages={activeDoc?.pdfDoc.numPages ?? 0}
        chapters={chapters}
        chapter={chapter}
        hasOutline={(activeDoc?.outline.length ?? 0) > 0}
        outlineOpen={outlineShown}
        rightPanel={rightPanel}
        activeProvider={activeProvider}
        wordCount={wordCount}
        onOpenPdf={() => {
          void handleOpenDialog();
        }}
        onCloseBook={() => {
          void handleCloseBook();
        }}
        onOpenPalette={() => {
          setSelection(null);
          setPalette("all");
        }}
        onToggleOutline={toggleOutline}
        onToggleRightPanel={handleToggleRightPanel}
        onOpenAISettings={() => setSettingsOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <UpdateCard />

      {isLoading ? (
        <div className="flex min-h-0 flex-auto flex-col items-center gap-6 overflow-hidden bg-viewer pt-8 text-[15px] text-muted" role="status">
          Opening your book…
          <div className="flex w-[min(720px,80%)] flex-auto animate-pop-in flex-col gap-5 rounded-t-md bg-(--paper) p-14 shadow-pop" aria-hidden="true">
            {["45%", "100%", "94%", "97%", "88%", "100%", "62%"].map((width, i) => (
              <div
                key={i}
                className="h-3.5 animate-shimmer rounded-full bg-[linear-gradient(90deg,rgba(128,118,100,0.18),rgba(128,118,100,0.38),rgba(128,118,100,0.18))] bg-size-[200%_100%] first:mb-4 first:h-6"
                style={{ width }}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-auto overflow-hidden">
          {activeDoc ? (
            <>
              {outlineShown && activeDoc.outline.length > 0 && (
                <OutlineSidebar
                  outline={activeDoc.outline}
                  currentPage={currentPage}
                  chapter={chapter}
                  onSelectPage={handleGoToPage}
                  chapterTools={
                    chapter && (
                      <ChapterTools
                        key={`${activeDoc.docKey}-${chapter.start}`}
                        pdfDoc={activeDoc.pdfDoc}
                        chapter={chapter}
                        documentTitle={activeDoc.fileName}
                        documentPath={activeDoc.filePath}
                        vocabNonce={vocabRefreshNonce}
                        onPickWord={setSelection}
                        onCheckChapter={() => handleCheckChapter(chapter)}
                      />
                    )
                  }
                />
              )}
              <div className="@container relative flex min-w-0 flex-auto">
                <PdfViewer
                  docKey={activeDoc.docKey}
                  fileName={activeDoc.fileName}
                  filePath={activeDoc.filePath}
                  pdfDoc={activeDoc.pdfDoc}
                  defaultPageSize={activeDoc.defaultPageSize}
                  initialPage={activeDoc.initialPage}
                  currentPage={currentPage}
                  zoomMode={zoomMode}
                  zoomScale={zoomScale}
                  scrollRequest={scrollRequest}
                  onPageChange={setCurrentPage}
                  onComputedFitScale={handleComputedFitScale}
                  onTextSelected={setSelection}
                  vocabNonce={vocabRefreshNonce}
                  figureSelectActive={figureSelectActive}
                  onFigureCaptured={handleFigureCaptured}
                  onFigureCancel={handleFigureCancel}
                  findQuery={findQuery}
                />
                <ReaderDock
                  currentPage={currentPage}
                  totalPages={activeDoc.pdfDoc.numPages}
                  zoomMode={zoomMode}
                  zoomScale={zoomScale}
                  theme={pageTheme}
                  focusMode={focusMode}
                  onGoToPage={handleGoToPage}
                  onSetCustomZoom={handleSetCustomZoom}
                  onSetFitWidth={handleSetFitWidth}
                  onSetTheme={setPageTheme}
                  onToggleFocus={toggleFocus}
                />
              </div>
            </>
          ) : (
            <WelcomeScreen
              recentDocuments={recentDocuments}
              aiState={aiState}
              errorMessage={errorMessage}
              onOpenDialog={() => {
                void handleOpenDialog();
              }}
              onOpenRecent={(filePath) => {
                void handleOpenRecent(filePath);
              }}
              onRemoveRecent={(filePath) => {
                void handleRemoveRecent(filePath);
              }}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          <div className="contents in-data-focus:hidden">
            {rightPanel === "ask-ai" && activeDoc && (
              <AskAIPanel
                pdfDoc={activeDoc.pdfDoc}
                currentPage={currentPage}
                aiState={aiState}
                attachedSelection={attachedChatSelection}
                onClearAttachedSelection={() => setAttachedChatSelection(null)}
                onOpenSettings={() => setSettingsOpen(true)}
                onClose={() => setRightPanel("none")}
                attachedImage={attachedImage}
                onClearAttachedImage={() => setAttachedImage(null)}
                onRequestFigureSelect={() => {
                  setSelection(null);
                  setFigureSelectActive(true);
                }}
                chapterCheck={chapterCheck}
                onClearChapterCheck={() => setChapterCheck(null)}
                documentTitle={activeDoc.fileName}
                documentPath={activeDoc.filePath}
                onWordSaved={bumpVocab}
                onGoToPage={handleGoToPage}
              />
            )}

            {rightPanel === "vocab" && (
              <VocabularyDrawer
                currentDocumentTitle={activeDoc?.fileName ?? null}
                refreshNonce={vocabRefreshNonce}
                onJumpToWord={(word) => {
                  void handleJumpToWord(word);
                }}
                onOpenExport={(selectedIds, availableBooks) =>
                  setExportModalState({
                    open: true,
                    selectedIds,
                    availableBooks,
                  })
                }
                onClose={() => setRightPanel("none")}
                onWordsChanged={bumpVocab}
              />
            )}
          </div>
        </div>
      )}

      {selection && (
        <SelectionPopup
          selection={selection}
          aiState={aiState}
          onClose={() => setSelection(null)}
          onOpenSettings={() => setSettingsOpen(true)}
          onAskAIAboutSelection={handleAskAIAboutSelection}
          onWordSaved={bumpVocab}
        />
      )}

      {palette !== "closed" && (
        <CommandPalette
          key={palette}
          commands={paletteCommands}
          outline={activeDoc?.outline ?? []}
          totalPages={activeDoc?.pdfDoc.numPages ?? 0}
          findIn={palette === "find" ? (activeDoc?.pdfDoc ?? null) : null}
          onGoToPage={handleGoToPage}
          onFind={(page, query) => {
            setFindQuery(query);
            handleGoToPage(page);
          }}
          onJumpToWord={(word) => {
            void handleJumpToWord(word);
          }}
          onClose={() => setPalette("closed")}
        />
      )}

      {settingsOpen && (
        <AISettingsModal
          aiState={aiState}
          onUpdateState={setAiState}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {exportModalState.open && (
        <ExportModal
          currentDocumentTitle={activeDoc?.fileName ?? null}
          availableBooks={exportModalState.availableBooks}
          selectedIds={exportModalState.selectedIds}
          onClose={() =>
            setExportModalState((prev) => ({ ...prev, open: false }))
          }
        />
      )}

      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-0 z-100 flex items-center justify-center bg-app/80">
          <div className="rounded-[12px] border-2 border-dashed border-accent bg-surface px-11 py-7 text-[18px] font-semibold">Drop PDF to open</div>
        </div>
      )}
    </div>
  );
};

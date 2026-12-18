import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type {
  AIStateSnapshot,
  DocumentReadingState,
  OpenedPdf,
  ReadingState,
  SavedWord,
  SelectionContext,
  ZoomMode,
} from "./shared/types";
import { pdfjsLib } from "./pdf/pdfWorker";
import {
  clampPage,
  clampZoom,
  resolveOutline,
  ZOOM_STEP,
  type OutlineNode,
} from "./pdf/viewerUtils";
import { AISettingsModal } from "./components/AISettingsModal";
import { AskAIPanel } from "./components/AskAIPanel";
import { ExportModal } from "./components/ExportModal";
import { OutlineSidebar } from "./components/OutlineSidebar";
import { PdfViewer } from "./components/PdfViewer";
import { SelectionPopup } from "./components/SelectionPopup";
import { Toolbar } from "./components/Toolbar";
import { VocabularyDrawer } from "./components/VocabularyDrawer";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { initPreferredVoice, prefetchKokoroModel } from "./audio/kokoroTts";
import { loadLemmatizer } from "./pdf/lemmatizer";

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

  const activeDocRef = useRef<ActiveDocument | null>(null);
  const currentPageRef = useRef(1);
  const zoomModeRef = useRef<ZoomMode>("fit-width");
  const zoomScaleRef = useRef(1.0);
  const saveTimerRef = useRef<number | null>(null);

  activeDocRef.current = activeDoc;
  currentPageRef.current = currentPage;
  zoomModeRef.current = zoomMode;
  zoomScaleRef.current = zoomScale;

  const activeProvider = useMemo(() => {
    const id = aiState.settings.activeProviderId;
    return (
      aiState.providers.find((p) => p.id === id) ?? aiState.providers[0] ?? null
    );
  }, [aiState]);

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
        const loadingTask = pdfjsLib.getDocument({
          data: opened.data,
          cMapUrl: "./pdfjs/cmaps/",
          cMapPacked: true,
          standardFontDataUrl: "./pdfjs/standard_fonts/",
          iccUrl: "./pdfjs/iccs/",
          wasmUrl: "./pdfjs/wasm/",
          useSystemFonts: true,
        });
        const pdfDoc = await loadingTask.promise;

        const firstPage = await pdfDoc.getPage(1);
        const firstViewport = firstPage.getViewport({ scale: 1 });
        const outline = await resolveOutline(pdfDoc);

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
          outline,
        };

        activeDocRef.current = nextDoc;
        currentPageRef.current = restoredPage;
        zoomModeRef.current = restoredZoomMode;
        zoomScaleRef.current = restoredZoomScale;

        setActiveDoc(nextDoc);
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
    // Warm heavy, rarely-needed-at-launch assets when the UI is idle, not while the first
    // book is loading: the lemmatizer lexicon (own chunk) and the TTS model.
    const idleHandle = window.requestIdleCallback(
      () => {
        void loadLemmatizer();
        prefetchKokoroModel();
      },
      { timeout: 5000 }
    );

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

  const handleToggleRightPanel = useCallback((panel: "ask-ai" | "vocab") => {
    setRightPanel((prev) => (prev === panel ? "none" : panel));
  }, []);

  const handleAskAIAboutSelection = useCallback((ctx: SelectionContext) => {
    setAttachedChatSelection(ctx.selectedText);
    setRightPanel("ask-ai");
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

  return (
    <div
      className="app-shell"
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
        zoomMode={zoomMode}
        zoomScale={zoomScale}
        hasOutline={(activeDoc?.outline.length ?? 0) > 0}
        outlineOpen={outlineOpen}
        rightPanel={rightPanel}
        activeProvider={activeProvider}
        onOpenPdf={() => {
          void handleOpenDialog();
        }}
        onCloseBook={() => {
          void handleCloseBook();
        }}
        onGoToPage={handleGoToPage}
        onSetCustomZoom={handleSetCustomZoom}
        onSetFitWidth={handleSetFitWidth}
        onToggleOutline={() => setOutlineOpen((v) => !v)}
        onToggleRightPanel={handleToggleRightPanel}
        onOpenAISettings={() => setSettingsOpen(true)}
      />

      {isLoading ? (
        <div className="loading-state" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading PDF…
        </div>
      ) : (
        <div className="reader-workspace">
          {activeDoc ? (
            <>
              {outlineOpen && activeDoc.outline.length > 0 && (
                <OutlineSidebar
                  outline={activeDoc.outline}
                  currentPage={currentPage}
                  onSelectPage={handleGoToPage}
                />
              )}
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
              />
            </>
          ) : (
            <WelcomeScreen
              recentDocuments={recentDocuments}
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
            />
          )}

          {rightPanel === "ask-ai" && activeDoc && (
            <AskAIPanel
              pdfDoc={activeDoc.pdfDoc}
              currentPage={currentPage}
              aiState={aiState}
              attachedSelection={attachedChatSelection}
              onClearAttachedSelection={() => setAttachedChatSelection(null)}
              onOpenSettings={() => setSettingsOpen(true)}
              onClose={() => setRightPanel("none")}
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
            />
          )}
        </div>
      )}

      {selection && (
        <SelectionPopup
          selection={selection}
          aiState={aiState}
          onClose={() => setSelection(null)}
          onOpenSettings={() => setSettingsOpen(true)}
          onAskAIAboutSelection={handleAskAIAboutSelection}
          onWordSaved={() => setVocabRefreshNonce((n) => n + 1)}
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
        <div className="drop-overlay">
          <div className="drop-overlay-box">Drop PDF to open</div>
        </div>
      )}
    </div>
  );
};

import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
  AIToolRequest,
  ChatRequest,
  ChatStreamEvent,
  DocumentReadingState,
  ExplainRequest,
  ExplainStreamEvent,
  ExportOptions,
  PdfReaderAPI,
  QuizAnswer,
  ReviewEvent,
  SaveProviderInput,
  SavedWord,
  Theme,
  UpdateState,
  WordFilter,
} from "../src/shared/types";

const api: PdfReaderAPI = {
  setSlimTitleBar: (slim: boolean) => ipcRenderer.invoke("window:slim-title-bar", slim),
  setTheme: (theme: Theme) => ipcRenderer.invoke("window:set-theme", theme),
  onUpdateState: (callback: (state: UpdateState | null) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, state: UpdateState | null) => callback(state);
    ipcRenderer.on("update:state", listener);
    return () => {
      ipcRenderer.removeListener("update:state", listener);
    };
  },
  installUpdate: () => ipcRenderer.invoke("update:install"),
  openPdfDialog: () => ipcRenderer.invoke("pdf:open-dialog"),
  openPdfPath: (filePath: string) => ipcRenderer.invoke("pdf:open-path", filePath),
  getReadingState: () => ipcRenderer.invoke("state:get"),
  saveDocumentState: (docState: DocumentReadingState) =>
    ipcRenderer.invoke("state:save-document", docState),
  removeRecentDocument: (filePath: string) =>
    ipcRenderer.invoke("state:remove-document", filePath),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  onMenuOpenPdf: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("menu:open-pdf", listener);
    return () => {
      ipcRenderer.removeListener("menu:open-pdf", listener);
    };
  },

  lookupDictionary: (word: string) => ipcRenderer.invoke("dict:lookup", word),
  lookupWikipediaAndTranslate: (text: string, targetLang: string) =>
    ipcRenderer.invoke("wiki:translate", text, targetLang),

  getAIState: () => ipcRenderer.invoke("ai:get-state"),
  saveProvider: (input: SaveProviderInput) =>
    ipcRenderer.invoke("ai:save-provider", input),
  deleteProvider: (id: string) => ipcRenderer.invoke("ai:delete-provider", id),
  setActiveProvider: (id: string | null) =>
    ipcRenderer.invoke("ai:set-active-provider", id),
  setFallbackOrder: (order: string[]) =>
    ipcRenderer.invoke("ai:set-fallback-order", order),
  setTargetLanguage: (lang: string) =>
    ipcRenderer.invoke("ai:set-target-language", lang),
  testProvider: (id: string) => ipcRenderer.invoke("ai:test-provider", id),
  listLocalModels: (baseUrl: string) =>
    ipcRenderer.invoke("ai:list-local-models", baseUrl),
  explainInContext: (requestId: string, req: ExplainRequest, lemmaHint?: string) =>
    ipcRenderer.invoke("ai:explain", requestId, req, lemmaHint),
  cancelAIRequest: (requestId: string) => ipcRenderer.invoke("ai:cancel", requestId),
  onExplainStream: (callback: (event: ExplainStreamEvent) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: ExplainStreamEvent) =>
      callback(data);
    ipcRenderer.on("ai:explain-stream", listener);
    return () => {
      ipcRenderer.removeListener("ai:explain-stream", listener);
    };
  },

  runAITool: (requestId: string, req: AIToolRequest) =>
    ipcRenderer.invoke("ai:run-tool", requestId, req),

  startChat: (requestId: string, req: ChatRequest) =>
    ipcRenderer.invoke("ai:chat-start", requestId, req),
  onChatStream: (callback: (event: ChatStreamEvent) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: ChatStreamEvent) =>
      callback(data);
    ipcRenderer.on("ai:chat-stream", listener);
    return () => {
      ipcRenderer.removeListener("ai:chat-stream", listener);
    };
  },

  saveWord: (word: SavedWord) => ipcRenderer.invoke("vocab:save", word),
  updateWord: (id: string, patch: Partial<SavedWord>) =>
    ipcRenderer.invoke("vocab:update", id, patch),
  listWords: (filter?: WordFilter) => ipcRenderer.invoke("vocab:list", filter),
  deleteWord: (id: string) => ipcRenderer.invoke("vocab:delete", id),

  addReview: (event: ReviewEvent) => ipcRenderer.invoke("review:add", event),
  listReviews: () => ipcRenderer.invoke("review:list"),
  addKnownWord: (wordKey: string) => ipcRenderer.invoke("known:add", wordKey),
  listKnownWords: () => ipcRenderer.invoke("known:list"),
  saveQuizAnswer: (answer: QuizAnswer) => ipcRenderer.invoke("quiz:save", answer),
  listMissedQuestions: (documentPath: string) =>
    ipcRenderer.invoke("quiz:missed", documentPath),
  backupVocabulary: () => ipcRenderer.invoke("vocab:backup"),
  restoreVocabulary: () => ipcRenderer.invoke("vocab:restore"),

  exportWords: (options: ExportOptions) =>
    ipcRenderer.invoke("vocab:export", options),

  getTtsStatus: () => ipcRenderer.invoke("tts:status"),
  setTtsVoice: (voice) => ipcRenderer.invoke("tts:set-voice", voice),
  prefetchTts: () => ipcRenderer.invoke("tts:prefetch"),
  synthesizeSpeech: (text, voice) =>
    ipcRenderer.invoke("tts:synthesize", text, voice),
};

contextBridge.exposeInMainWorld("pdfReaderAPI", api);

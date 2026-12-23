import type { KokoroVoiceId, TtsStatusSnapshot } from "./voices";

export type {
  KokoroVoiceId,
  TtsStatusSnapshot,
  VoiceOption,
} from "./voices";

export type ZoomMode = "custom" | "fit-width";

export interface DocumentReadingState {
  filePath: string;
  fileName: string;
  lastPage: number;
  totalPages?: number;
  zoomMode: ZoomMode;
  zoomScale: number;
  lastOpenedAt: string; // ISO timestamp
}

export interface ReadingState {
  lastOpenedFilePath: string | null;
  documents: Record<string, DocumentReadingState>;
}

export interface OpenedPdf {
  filePath: string;
  fileName: string;
  data: Uint8Array;
  savedState: DocumentReadingState | null;
}

/* ---------- Milestone 2: Selection & Lemmatization ---------- */

export type SelectionKind = "word" | "phrase";

export interface SelectionContext {
  selectedText: string;
  normalizedText: string;
  lemma: string;
  kind: SelectionKind;
  sentence: string;
  paragraph: string;
  pageNumber: number;
  documentTitle: string;
  documentPath: string;
  anchorRect: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
}

/* ---------- Milestone 3: Dictionary ---------- */

export interface DictionaryDefinition {
  definition: string;
  example?: string;
}

export interface DictionaryMeaning {
  partOfSpeech: string;
  definitions: DictionaryDefinition[];
}

export interface DictionaryEntry {
  word: string;
  ipa?: string;
  audioUrl?: string;
  meanings: DictionaryMeaning[];
}

export interface DictionaryProvider {
  lookup(word: string): Promise<DictionaryEntry | null>;
}

export interface WikipediaTranslateResult {
  translation?: string;
  wikiTitle?: string;
  wikiTranslatedTitle?: string;
  wikiExtract?: string;
  wikiUrl?: string;
  /** Wikipedia thumbnail as a data: URL (the CSP blocks remote images). */
  imageDataUrl?: string;
}

/* ---------- Milestone 4 & 5: AI Providers & Chat ---------- */

export interface ProviderConfig {
  id: string;
  label: string;
  type: "openai-compatible" | "lm-studio-v1";
  kind: "local" | "cloud";
  baseUrl: string;
  model: string;
  apiKeyRef?: string; // key lives in OS-encrypted storage, never in this config
}

export interface ProviderSummary extends ProviderConfig {
  hasApiKey: boolean;
}

export interface ProviderPreset {
  presetId: string;
  label: string;
  type: "openai-compatible" | "lm-studio-v1";
  kind: "local" | "cloud";
  baseUrl: string;
  defaultModel: string;
  requiresKey: boolean;
  note: string;
}

export interface LocalModelInfo {
  key: string;
  displayName: string;
  loaded: boolean;
  paramsString?: string;
}

export interface ExplainRequest {
  selection: string;
  sentence: string;
  paragraph: string;
  pageNumber: number;
  documentTitle: string;
  targetLanguage: string; // e.g. "ar"
}

export interface ContextExplanation {
  lemma: string;
  partOfSpeech: string;
  meaningInContext: string;
  simpleExplanation: string;
  otherCommonMeanings: string[];
  example: string;
  translation: string; // in targetLanguage, the sense that fits this context
}

export interface ExplainResult {
  explanation: ContextExplanation;
  providerId: string;
  providerLabel: string;
  providerKind: "local" | "cloud";
  fromCache: boolean;
  fallbackUsed: boolean;
}

export interface ExplainStreamEvent {
  requestId: string;
  chunk: string;
  accumulated: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  pageContext: string;
  selection?: string;
  /** Ask or hint before giving the answer. */
  hintFirst?: boolean;
  /** pageContext describes all the reader's books, not pages of one. */
  library?: boolean;
}

export interface ChatStreamEvent {
  requestId: string;
  chunk?: string;
  done?: boolean;
  error?: string;
  providerLabel?: string;
  providerKind?: "local" | "cloud";
  fallbackUsed?: boolean;
}

export interface AIProvider {
  readonly id: string;
  readonly label: string;
  readonly kind: "local" | "cloud";
  explainInContext(req: ExplainRequest, signal?: AbortSignal): Promise<ContextExplanation>;
  chat(req: ChatRequest, signal?: AbortSignal): AsyncIterable<string>;
  testConnection(): Promise<{ ok: boolean; error?: string }>;
}

export interface AppSettings {
  targetLanguage: string; // ISO or readable language code, default "ar"
  activeProviderId: string | null;
  fallbackOrder: string[];
}

export interface AIStateSnapshot {
  settings: AppSettings;
  providers: ProviderSummary[];
}

/* ---------- AI tools (structured answers rendered as cards) ---------- */

export type AIToolName = "explain-figure" | "simplify" | "quiz" | "draw" | "sentence";

export interface AIToolRequest {
  tool: AIToolName;
  pageContext: string;
  pageNumber: number;
  selection?: string;
  /** PNG data URL of the boxed page region; required for "explain-figure". */
  imageDataUrl?: string;
  /** The saved word to use; required for "sentence", where `selection` is the learner's sentence. */
  word?: string;
  /** For "quiz": questions already asked about this page, so the next one is different. */
  asked?: string[];
  /** For "quiz": ask something more demanding than before. */
  harder?: boolean;
  targetLanguage: string;
}

export interface AITerm {
  term: string;
  translation: string;
}

export interface DiagramItem {
  label: string;
  note?: string;
}

export interface FlowNode extends DiagramItem {
  id: string;
  ok?: boolean; // only where the flow ends in a success or a failure
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
}

export type Diagram =
  | { shape: "flow"; nodes: FlowNode[]; edges: FlowEdge[] }
  | { shape: "compare"; columns: string[]; rows: Array<{ label: string; cells: string[] }> }
  | { shape: "tree"; branches: Array<DiagramItem & { children: DiagramItem[] }> }
  | { shape: "cycle" | "list"; items: DiagramItem[] };

export type AIToolResult =
  | { tool: "explain-figure"; summary: string; points: string[]; translation: string; terms: AITerm[] }
  | { tool: "simplify"; original: string; plain: string; translation: string }
  | {
      tool: "quiz";
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      /** Why each option is wrong, in the order of `options`; "" for the right one. Older saved questions have none. */
      feedback?: string[];
      /** Copied from the page, checked by code. */
      quote?: string;
    }
  | { tool: "sentence"; correct: boolean; corrected: string; explanation: string }
  | ({ tool: "draw"; title: string } & Diagram);

export interface AIToolResponse {
  result: AIToolResult;
  providerLabel: string;
  providerKind: "local" | "cloud";
  fallbackUsed: boolean;
}

/* ---------- Milestone 6: Vocabulary Repository ---------- */

export interface SavedWord {
  id: string;
  word: string; // lemma
  selectedText: string; // exactly what was selected
  partOfSpeech?: string;
  ipa?: string;
  definition?: string; // from the dictionary
  meaningInContext?: string;
  translation?: string; // editable by the user
  translationLang: string; // e.g. "ar"
  translatedBy?: string; // provider label
  contextSentence: string;
  documentTitle: string;
  documentPath?: string;
  pageNumber: number;
  savedAt: string; // ISO date
  seenCount?: number; // times read past without looking it up (margin-note fading)
}

export interface WordFilter {
  documentTitle?: string;
  from?: string;
  to?: string;
  query?: string;
}

export interface WordRepository {
  save(w: SavedWord): Promise<void>;
  update(id: string, patch: Partial<SavedWord>): Promise<void>;
  list(filter?: WordFilter): Promise<SavedWord[]>;
  delete(id: string): Promise<void>;
}

/* ---------- Learning: review, known words, chapter check ---------- */

export type ReviewGrade = "again" | "good";

export interface ReviewEvent {
  wordKey: string; // same key as buildEntries: trimmed, lower case
  grade: ReviewGrade;
  reviewedAt: string; // ISO date
  seconds: number; // time on the card, at most 60
}

export type QuizResult = Extract<AIToolResult, { tool: "quiz" }>;

export interface QuizAnswer {
  documentPath: string;
  pageNumber: number;
  quiz: QuizResult;
  correct: boolean; // the first choice only
}

/* ---------- Milestone 7: Export ---------- */

export interface ExportOptions {
  format: "pdf" | "csv";
  scope: "all" | "document" | "dateRange" | "selected";
  sortBy: "alphabetical" | "dateSaved" | "pageNumber";
  layout?: "table" | "cards";
  documentTitle?: string;
  from?: string;
  to?: string;
  selectedIds?: string[];
  include: {
    ipa: boolean;
    definition: boolean;
    contextSentence: boolean;
    pageNumber: boolean;
  };
}

export interface ExportResult {
  filePath: string | null;
  exportedCount: number;
}

/* ---------- Preload IPC Bridge ---------- */

export interface SaveProviderInput {
  id?: string;
  label: string;
  type?: "openai-compatible" | "lm-studio-v1";
  kind: "local" | "cloud";
  baseUrl: string;
  model: string;
  apiKey?: string; // empty string clears; undefined keeps existing when editing
}

export type Theme = "dark" | "light";

/** A newer version, on its way or waiting to be installed. */
export interface UpdateState {
  version: string;
  /** How much is downloaded, 0 to 100. */
  percent: number;
  ready: boolean;
}

export interface PdfReaderAPI {
  /** Smaller window buttons, for focus mode. */
  setSlimTitleBar: (slim: boolean) => Promise<void>;
  setTheme: (theme: Theme) => Promise<void>;
  /** null: the download failed, there is nothing to show. */
  onUpdateState: (callback: (state: UpdateState | null) => void) => () => void;
  /** Closes the app, installs the update and opens the app again. */
  installUpdate: () => Promise<void>;
  // Milestone 1: PDF & reading state
  openPdfDialog: () => Promise<OpenedPdf | null>;
  openPdfPath: (filePath: string) => Promise<OpenedPdf | null>;
  getReadingState: () => Promise<ReadingState>;
  /** Persists one book's position and returns the full updated state. */
  saveDocumentState: (state: DocumentReadingState) => Promise<ReadingState>;
  removeRecentDocument: (filePath: string) => Promise<ReadingState>;
  getPathForFile: (file: File) => string;
  onMenuOpenPdf: (callback: () => void) => () => void;

  // Milestone 3: Dictionary & Wikipedia Translator
  lookupDictionary: (word: string) => Promise<DictionaryEntry | null>;
  lookupWikipediaAndTranslate: (
    text: string,
    targetLang: string
  ) => Promise<WikipediaTranslateResult | null>;

  // Milestone 4: AI Providers & Explain
  getAIState: () => Promise<AIStateSnapshot>;
  saveProvider: (input: SaveProviderInput) => Promise<AIStateSnapshot>;
  deleteProvider: (id: string) => Promise<AIStateSnapshot>;
  setActiveProvider: (id: string | null) => Promise<AIStateSnapshot>;
  setFallbackOrder: (order: string[]) => Promise<AIStateSnapshot>;
  setTargetLanguage: (lang: string) => Promise<AIStateSnapshot>;
  testProvider: (id: string) => Promise<{ ok: boolean; error?: string }>;
  listLocalModels: (baseUrl: string) => Promise<LocalModelInfo[]>;
  explainInContext: (
    requestId: string,
    req: ExplainRequest,
    lemmaHint?: string
  ) => Promise<ExplainResult>;
  cancelAIRequest: (requestId: string) => Promise<void>;
  onExplainStream: (callback: (event: ExplainStreamEvent) => void) => () => void;

  // AI tools. Cancel with cancelAIRequest(requestId).
  runAITool: (requestId: string, req: AIToolRequest) => Promise<AIToolResponse>;

  // Milestone 5: Ask AI Chat
  startChat: (requestId: string, req: ChatRequest) => Promise<void>;
  onChatStream: (callback: (event: ChatStreamEvent) => void) => () => void;

  // Milestone 6: Vocabulary SQLite Repository
  saveWord: (word: SavedWord) => Promise<void>;
  updateWord: (id: string, patch: Partial<SavedWord>) => Promise<void>;
  listWords: (filter?: WordFilter) => Promise<SavedWord[]>;
  deleteWord: (id: string) => Promise<void>;

  // Learning
  addReview: (event: ReviewEvent) => Promise<void>;
  /** Every answer, oldest first. */
  listReviews: () => Promise<ReviewEvent[]>;
  addKnownWord: (wordKey: string) => Promise<void>;
  listKnownWords: () => Promise<string[]>;
  saveQuizAnswer: (answer: QuizAnswer) => Promise<void>;
  /** Questions of this book whose latest first choice was wrong. */
  listMissedQuestions: (documentPath: string) => Promise<QuizAnswer[]>;
  /** Asks where, then writes a copy of the vocabulary. Null when cancelled. */
  backupVocabulary: () => Promise<string | null>;
  /** Asks for a file, confirms, replaces the vocabulary and reloads the window. */
  restoreVocabulary: () => Promise<boolean>;

  // Milestone 7: Export
  exportWords: (options: ExportOptions) => Promise<ExportResult>;

  // Local Kokoro TTS (main-process model)
  getTtsStatus: () => Promise<TtsStatusSnapshot>;
  setTtsVoice: (voice: KokoroVoiceId) => Promise<TtsStatusSnapshot>;
  prefetchTts: () => Promise<TtsStatusSnapshot>;
  synthesizeSpeech: (
    text: string,
    voice?: KokoroVoiceId
  ) => Promise<{ wav: Uint8Array; voice: KokoroVoiceId }>;
}

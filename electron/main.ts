import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session, shell } from "electron";
import { readFileSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type {
  AIToolRequest,
  ChatRequest,
  DocumentReadingState,
  ExplainRequest,
  ExportOptions,
  OpenedPdf,
  QuizAnswer,
  ReviewEvent,
  SaveProviderInput,
  SavedWord,
  Theme,
  WordFilter,
} from "../src/shared/types";
import { ProviderRegistry } from "./ai/providerRegistry";
import { ElectronSafeSecretStore } from "./ai/secretStore";
import { FreeDictionaryProvider } from "./dictionary/freeDictionaryProvider";
import { WikipediaTranslatorProvider } from "./dictionary/wikipediaProvider";
import { PdfExporter } from "./export/exporter";
import { ReadingStateStore } from "./stateStore";
import { TtsClient } from "./tts/ttsClient";
import { SqliteWordRepository } from "./vocab/sqliteWordRepository";

/** Colours Windows draws for us: behind the page before it is painted, and on the window buttons. */
const THEMES = {
  dark: { background: "#0e0f11", symbol: "#ece9e2", slimSymbol: "#a9a79f" },
  light: { background: "#f7f3ea", symbol: "#2a241b", slimSymbol: "#6b6354" },
};
let theme: Theme = "dark";
let slimTitleBar = false;

/** The window buttons sit inside the app's own toolbar (52px), or a slim bar in focus mode. */
function titleBar() {
  const { symbol, slimSymbol } = THEMES[theme];
  return slimTitleBar
    ? { color: "#00000000", symbolColor: slimSymbol, height: 30 }
    : { color: "#00000000", symbolColor: symbol, height: 52 };
}

const themeFile = () => path.join(app.getPath("userData"), "theme.txt");

/** Read before the window opens, so the app never flashes in the wrong colours. */
function loadTheme(): void {
  try {
    if (readFileSync(themeFile(), "utf8") === "light") theme = "light";
  } catch {
    // No choice saved yet: dark.
  }
  nativeTheme.themeSource = theme; // the page and the system dialogs follow it
}

let mainWindow: BrowserWindow | null = null;
let stateStore: ReadingStateStore;
let dictionaryProvider: FreeDictionaryProvider;
let wikipediaProvider: WikipediaTranslatorProvider;
let providerRegistry: ProviderRegistry;
let wordRepository: SqliteWordRepository;
let pdfExporter: PdfExporter;
let ttsClient: TtsClient;

const activeAbortControllers = new Map<string, AbortController>();

async function readPdfFile(filePath: string): Promise<OpenedPdf | null> {
  if (!filePath || path.extname(filePath).toLowerCase() !== ".pdf") {
    return null;
  }

  try {
    const buffer = await fs.readFile(filePath);
    const state = await stateStore.load();
    return {
      filePath,
      fileName: path.basename(filePath),
      data: new Uint8Array(buffer),
      savedState: state.documents[filePath] ?? null,
    };
  } catch {
    return null;
  }
}

function buildAppMenu(): void {
  const isMac = process.platform === "darwin";
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "File",
      submenu: [
        {
          label: "Open PDF...",
          accelerator: "CmdOrCtrl+O",
          click: () => {
            mainWindow?.webContents.send("menu:open-pdf");
          },
        },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [{ role: "copy" }, { role: "paste" }, { role: "selectAll" }],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" } as const]),
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 860,
    minHeight: 620,
    title: "PDF Vocabulary Reader",
    show: false,
    backgroundColor: THEMES[theme].background,
    titleBarStyle: "hidden",
    titleBarOverlay: titleBar(),
    // The .exe keeps Electron's own icon (see "signAndEditExecutable" in docs/DESKTOP_APPS.md).
    icon: app.isPackaged
      ? path.join(process.resourcesPath, "icon.ico")
      : path.join(__dirname, "../../build/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });
  // Shown with the start screen already painted, not as an empty frame.
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  // Hidden, not removed: the menu still provides Ctrl+O and the other shortcuts.
  mainWindow.setMenuBarVisibility(false);

  const isDev = !app.isPackaged && process.argv.includes("--dev");
  if (isDev) {
    void mainWindow.loadURL("http://localhost:5173");
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../../dist/index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle("window:slim-title-bar", (_event, slim: boolean) => {
    slimTitleBar = slim === true;
    if (process.platform === "darwin") return; // its buttons don't change size
    mainWindow?.setTitleBarOverlay(titleBar());
  });

  ipcMain.handle("window:set-theme", async (_event, next: Theme) => {
    theme = next === "light" ? "light" : "dark";
    nativeTheme.themeSource = theme;
    mainWindow?.setBackgroundColor(THEMES[theme].background);
    if (process.platform !== "darwin") mainWindow?.setTitleBarOverlay(titleBar());
    await fs.writeFile(themeFile(), theme, "utf8");
  });

  /* ---- Milestone 1: PDF & Reading State ---- */
  ipcMain.handle("pdf:open-dialog", async () => {
    const options: Electron.OpenDialogOptions = {
      title: "Open PDF Book",
      properties: ["openFile"],
      filters: [{ name: "PDF Documents", extensions: ["pdf"] }],
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return readPdfFile(result.filePaths[0]);
  });

  ipcMain.handle("pdf:open-path", async (_event, filePath: string) => {
    if (typeof filePath !== "string") return null;
    return readPdfFile(filePath);
  });

  ipcMain.handle("state:get", async () => stateStore.load());

  ipcMain.handle(
    "state:save-document",
    async (_event, docState: DocumentReadingState) => {
      if (!docState || typeof docState.filePath !== "string") {
        return stateStore.load();
      }
      return stateStore.saveDocument(docState);
    }
  );

  ipcMain.handle(
    "state:remove-document",
    async (_event, filePath: string) => {
      if (typeof filePath !== "string") return stateStore.load();
      return stateStore.removeDocument(filePath);
    }
  );

  /* ---- Milestone 3: Dictionary & Wikipedia Translator ---- */
  ipcMain.handle("dict:lookup", async (_event, word: string) => {
    if (typeof word !== "string") return null;
    return dictionaryProvider.lookup(word);
  });

  ipcMain.handle(
    "wiki:translate",
    async (_event, text: string, targetLang: string) => {
      if (typeof text !== "string") return null;
      return wikipediaProvider.lookup(
        text,
        typeof targetLang === "string" ? targetLang : "ar"
      );
    }
  );

  /* ---- Milestone 4 & 5: AI Providers, Explain & Chat ---- */
  ipcMain.handle("ai:get-state", async () => providerRegistry.getSnapshot());

  ipcMain.handle("ai:save-provider", async (_event, input: SaveProviderInput) =>
    providerRegistry.saveProvider(input)
  );

  ipcMain.handle("ai:delete-provider", async (_event, id: string) =>
    providerRegistry.deleteProvider(id)
  );

  ipcMain.handle("ai:set-active-provider", async (_event, id: string | null) =>
    providerRegistry.setActiveProvider(id)
  );

  ipcMain.handle("ai:set-fallback-order", async (_event, order: string[]) =>
    providerRegistry.setFallbackOrder(order)
  );

  ipcMain.handle("ai:set-target-language", async (_event, lang: string) =>
    providerRegistry.setTargetLanguage(lang)
  );

  ipcMain.handle("ai:test-provider", async (_event, id: string) =>
    providerRegistry.testProvider(id)
  );

  ipcMain.handle("ai:list-local-models", async (_event, baseUrl: string) =>
    providerRegistry.listLocalModels(baseUrl)
  );

  ipcMain.handle(
    "ai:explain",
    async (
      event,
      requestId: string,
      req: ExplainRequest,
      lemmaHint?: string
    ) => {
      const controller = new AbortController();
      activeAbortControllers.set(requestId, controller);
      try {
        return await providerRegistry.explainInContext(
          req,
          lemmaHint || req.selection,
          controller.signal,
          (chunk, accumulated) => {
            if (!event.sender.isDestroyed()) {
              event.sender.send("ai:explain-stream", {
                requestId,
                chunk,
                accumulated,
              });
            }
          }
        );
      } finally {
        activeAbortControllers.delete(requestId);
      }
    }
  );

  ipcMain.handle(
    "ai:run-tool",
    async (_event, requestId: string, req: AIToolRequest) => {
      const controller = new AbortController();
      activeAbortControllers.set(requestId, controller);
      try {
        return await providerRegistry.runTool(req, controller.signal);
      } finally {
        activeAbortControllers.delete(requestId);
      }
    }
  );

  ipcMain.handle("ai:cancel", async (_event, requestId: string) => {
    const controller = activeAbortControllers.get(requestId);
    if (controller) {
      controller.abort();
      activeAbortControllers.delete(requestId);
    }
  });

  ipcMain.handle(
    "ai:chat-start",
    async (event, requestId: string, req: ChatRequest) => {
      const controller = new AbortController();
      activeAbortControllers.set(requestId, controller);

      void (async () => {
        try {
          for await (const part of providerRegistry.streamChat(
            req,
            controller.signal
          )) {
            if (event.sender.isDestroyed()) break;
            event.sender.send("ai:chat-stream", {
              requestId,
              chunk: part.chunk,
              providerLabel: part.providerLabel,
              providerKind: part.providerKind,
              fallbackUsed: part.fallbackUsed,
            });
          }
          if (!event.sender.isDestroyed()) {
            event.sender.send("ai:chat-stream", {
              requestId,
              done: true,
            });
          }
        } catch (err) {
          if (!event.sender.isDestroyed()) {
            const isAbort =
              err instanceof DOMException && err.name === "AbortError";
            event.sender.send("ai:chat-stream", {
              requestId,
              done: true,
              error: isAbort
                ? undefined
                : err instanceof Error
                  ? err.message
                  : "Chat request failed",
            });
          }
        } finally {
          activeAbortControllers.delete(requestId);
        }
      })();
    }
  );

  /* ---- Milestone 6: Vocabulary SQLite Repository ---- */
  ipcMain.handle("vocab:save", async (_event, word: SavedWord) => {
    await wordRepository.save(word);
  });

  ipcMain.handle(
    "vocab:update",
    async (_event, id: string, patch: Partial<SavedWord>) => {
      await wordRepository.update(id, patch);
    }
  );

  ipcMain.handle("vocab:list", async (_event, filter?: WordFilter) =>
    wordRepository.list(filter)
  );

  ipcMain.handle("vocab:delete", async (_event, id: string) => {
    await wordRepository.delete(id);
  });

  /* ---- Learning. The repository checks the input. ---- */
  ipcMain.handle("review:add", async (_event, review: ReviewEvent) =>
    wordRepository.addReview(review)
  );
  ipcMain.handle("review:list", async () => wordRepository.listReviews());
  ipcMain.handle("known:add", async (_event, wordKey: string) =>
    wordRepository.addKnownWord(wordKey)
  );
  ipcMain.handle("known:list", async () => wordRepository.listKnownWords());
  ipcMain.handle("quiz:save", async (_event, answer: QuizAnswer) =>
    wordRepository.saveQuizAnswer(answer)
  );
  ipcMain.handle("quiz:missed", async (_event, documentPath: string) =>
    typeof documentPath === "string" ? wordRepository.listMissedQuestions(documentPath) : []
  );

  ipcMain.handle("vocab:backup", async () => {
    if (!mainWindow) return null;
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: "Back up vocabulary",
      defaultPath: `vocabulary-${new Date().toISOString().slice(0, 10)}.db`,
      filters: [{ name: "Vocabulary backup", extensions: ["db"] }],
    });
    if (canceled || !filePath) return null;
    wordRepository.backupTo(filePath);
    return filePath;
  });

  ipcMain.handle("vocab:restore", async () => {
    if (!mainWindow) return false;
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: "Restore vocabulary",
      properties: ["openFile"],
      filters: [{ name: "Vocabulary backup", extensions: ["db"] }],
    });
    if (canceled || !filePaths[0]) return false;
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      message: `Replace all your saved words and review history with "${path.basename(filePaths[0])}"?`,
      detail:
        "A safety copy of today's data is saved first. PDF files, reading positions, AI settings and API keys do not change.",
      buttons: ["Cancel", "Restore"],
      defaultId: 0,
      cancelId: 0,
    });
    if (response !== 1) return false;
    wordRepository.restoreFrom(filePaths[0]);
    mainWindow?.webContents.reload(); // every screen reads the new data
    return true;
  });

  /* ---- Milestone 7: Export ---- */
  ipcMain.handle("vocab:export", async (_event, options: ExportOptions) =>
    pdfExporter.export(options, mainWindow)
  );

  /* ---- Local Kokoro TTS (its own process) ---- */
  ipcMain.handle("tts:status", async () => ttsClient.getSnapshot());

  ipcMain.handle("tts:set-voice", async (_event, voice: string) =>
    ttsClient.setVoice(typeof voice === "string" ? voice : "")
  );

  ipcMain.handle("tts:prefetch", async () => ttsClient.prefetch());

  ipcMain.handle(
    "tts:synthesize",
    async (_event, text: string, voice?: string) => {
      if (typeof text !== "string" || !text.trim()) {
        throw new Error("Nothing to speak.");
      }
      return ttsClient.synthesize(
        text,
        typeof voice === "string" ? voice : undefined
      );
    }
  );
}

// The rules for every window. A page that isn't ours must never load inside the app: it would get the same access
// to your files and words as our own page.
app.on("web-contents-created", (_event, contents) => {
  // Links from a PDF or an AI answer open in the system browser.
  contents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  contents.on("will-frame-navigate", (event) => {
    if (event.url !== contents.getURL()) event.preventDefault(); // the same address is a reload
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
});

// Windows groups the window with the installed shortcut, and shows that shortcut's name and icon.
app.setAppUserModelId("com.pdfvocabreader.app");

// A second start (an impatient double click) brings the open window to the front.
const isFirst = app.requestSingleInstanceLock();
if (!isFirst) app.quit();
app.on("second-instance", () => {
  if (mainWindow?.isMinimized()) mainWindow.restore();
  mainWindow?.focus();
});

void app.whenReady().then(() => {
  if (!isFirst) return;
  // Camera, microphone, location, USB...: the app needs none of them.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setDevicePermissionHandler(() => false);
  loadTheme();
  const userDataDir = app.getPath("userData");
  stateStore = new ReadingStateStore(userDataDir);
  dictionaryProvider = new FreeDictionaryProvider();
  wikipediaProvider = new WikipediaTranslatorProvider();
  providerRegistry = new ProviderRegistry(
    userDataDir,
    new ElectronSafeSecretStore(userDataDir)
  );
  wordRepository = new SqliteWordRepository(userDataDir);
  pdfExporter = new PdfExporter(wordRepository);
  ttsClient = new TtsClient(
    app.isPackaged ? path.join(userDataDir, "tts-models") : undefined
  ); // model loads lazily; the renderer warms it when idle

  registerIpcHandlers();
  buildAppMenu();
  createWindow();
  // Loading the updater takes ~250 ms, so it waits until the reader is at work.
  setTimeout(() => {
    void import("./updater").then(({ startAutoUpdate }) => startAutoUpdate(() => mainWindow));
  }, 15_000);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("before-quit", () => {
  for (const controller of activeAbortControllers.values()) {
    controller.abort();
  }
  activeAbortControllers.clear();
  wordRepository?.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

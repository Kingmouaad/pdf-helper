# PDF Vocabulary Reader

A desktop PDF reader for **technical English books** that turns reading into vocabulary building.
Select any word or phrase and instantly get its definition, pronunciation and a translation, explained
in the context of the sentence you are reading, then save it to a personal vocabulary you can search and export.

Built with **Electron + React 19 + TypeScript + Vite**, rendering with **pdf.js**. Everything works offline
except the lookups that are online by nature (see [Privacy & network use](#privacy--network-use)).

<p align="center">
  <img src="docs/screenshots/welcome.png" alt="Library with book covers, continue reading and today's review" width="49%" />
  <img src="docs/screenshots/reader.png" alt="Reader with a word popup, underlined saved words and Arabic margin notes" width="49%" />
</p>
<p align="center"><sub>Screenshots use demo data.</sub></p>

## Download

**[Download for Windows](https://github.com/Kingmouaad/pdf-helper/releases/latest/download/PDF-Vocabulary-Reader-Setup.exe)** (always the latest version)

The installer is not signed, so Windows SmartScreen may warn: choose *More info*, then *Run anyway*.
The app updates itself: it downloads new versions in the background and offers to restart.

## Features

| Area | What it does |
| --- | --- |
| **Reader** | Smooth continuous scrolling, fit-width or custom zoom (50-300%), table of contents, page jump, clickable links, drag & drop, page themes (white, sepia, night), focus mode and a progress bar split by chapter. The app itself has a dark and a light mode. |
| **Library** | Your recent books with their first page as the cover, *Continue reading*, a short review of your saved words, and an AI chat that knows the names, chapters and first pages of all your books. |
| **Memory** | Remembers the last page, zoom mode and zoom level of every book (20 most recent) and reopens your last book on launch. |
| **Select to learn** | Select a word or phrase to open a popup with the lemma (`propagating` -> `propagate`), IPA, dictionary meanings, the containing sentence, and a Wikipedia-based translation. |
| **AI in context** | An LLM explains the word *as used in your sentence* (meaning in context, simple explanation, other senses, example, translation), with provider fallback and caching. |
| **Ask AI** | A chat panel that can use the current page, or a passage you attach, as context. Answers stream live and render Markdown. Four tools: explain a figure, simplify, quiz (with feedback and a quote from the page) and draw (flows, cycles, comparisons, trees). |
| **Pronunciation** | Local text-to-speech with [Kokoro](https://github.com/hexgrad/kokoro) (no cloud, no API key) and a choice of voices. |
| **Vocabulary** | Words are saved to a local SQLite database with their sentence, page and source book. Search, filter by book or date, back up and restore, edit translations, jump back to the exact page. Saved words are underlined when you meet them again, with their translation in the margin. |
| **Learn** | A daily review with a schedule, key words before a chapter, a five-question chapter check, *hint first* answers, and writing your own sentence with a word. |
| **Export** | Export your vocabulary to **PDF** (table or flash-card layout, with correct right-to-left Arabic shaping) or **CSV**. |

Translation targets: Arabic, French, Spanish, German, Turkish, Chinese, Japanese.

## Quick start

**Requirements:** Node.js 22 or newer (developed on 24). The tests use the built-in `node:sqlite`.

```bash
git clone https://github.com/Kingmouaad/pdf-helper.git
cd pdf-helper
npm install
npm run dev      # Vite dev server + Electron with hot reload
```

| Script | Purpose |
| --- | --- |
| `npm run dev` | Starts Vite on `:5173`, compiles the Electron main process, then launches Electron in dev mode. |
| `npm run build` | Typechecks the renderer, builds it with Vite, and compiles the Electron main process. |
| `npm start` | `build` and then launches the production build in Electron. |
| `npm run pack` | `build`, then packages an unpacked Windows app into `release/win-unpacked/` (run `PDF Vocabulary Reader.exe`). Quick way to test the real desktop build. |
| `npm run dist` | `build`, then creates the Windows installer (NSIS) in `release/`. |
| `npm run try` | `build`, then starts the app on a **copy** of your data, so testing cannot change your real words. |
| `npm run release` | Raises the version (0.1.0 -> 0.1.1), commits it and pushes. GitHub then publishes it to all users. |
| `npm test` | Runs the Vitest suite (`tests/`). |

The installer is unsigned and is not known to Microsoft, so Windows SmartScreen will warn on first run.

### Publishing an update

1. Commit your changes.
2. Run `npm run release`.

[`release.yml`](.github/workflows/release.yml) runs the tests on every push to `main`. When the version in
`package.json` has no release yet, it also builds the installer and publishes it. Pushing without raising the version
does not reach users.

New to desktop apps? [docs/DESKTOP_APPS.md](docs/DESKTOP_APPS.md) explains how they work, with this app as the example.

Planned work is in [docs/README.md](docs/README.md) (learning features) and [docs/ROADMAP.md](docs/ROADMAP.md) (everything else).

## Using the app

1. **Open a PDF** with the *Open PDF* button, `Ctrl+O`, or by dragging a file into the window.
2. **Select text.** Double-click a word or drag across a phrase. The popup appears next to it.
3. **Save it** from the popup. Open the **Vocabulary** panel to review, search and export.
4. **Ask AI** (toolbar) to chat about the page you are on.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl` + `O` | Open a PDF |
| `Ctrl` + `=` / `Ctrl` + `-` | Zoom in / out |
| `Ctrl` + `0` | Fit page width |
| `Ctrl` + `K` | Search commands, chapters, pages and saved words |
| `Ctrl` + `F` | Search the text of the book |
| `F` | Focus mode |
| `S` / `P` / `A` in the word popup | Save / pronounce / ask AI |
| `Space` on the home screen | Next step of the review |
| `Esc` | Close the popup or the open dialog, or leave focus mode |
| `Enter` / `Esc` in the page box | Jump to page / cancel |

(`Cmd` replaces `Ctrl` on macOS.)

### Setting up AI

Open **AI Settings** in the toolbar and add a provider from a preset:

| Preset | Kind | Default endpoint |
| --- | --- | --- |
| LM Studio | Local | `http://127.0.0.1:1234` (uses `/api/v1`) |
| Ollama | Local | `http://localhost:11434/v1` |
| Google Gemini | Cloud | `https://generativelanguage.googleapis.com/v1beta/openai` |
| Custom OpenAI-compatible | Cloud | Any `/chat/completions` endpoint |

You can add several providers and set a **fallback order**: if one fails (for example HTTP 429), the next is tried.
The AI features are optional; dictionary lookups, pronunciation, saving and export work without any provider.

API keys are encrypted with the operating system's secure storage (Electron `safeStorage`) and are **never**
written to the JSON config.

## Privacy & network use

| Feature | Network? | Notes |
| --- | --- | --- |
| Reading, saving, exporting, pronunciation | No | The Kokoro voice model (~80 MB) is downloaded once on first use, then cached. |
| Dictionary | Yes | `api.dictionaryapi.dev` receives the looked-up word. |
| Wikipedia translation | Yes | Wikipedia / `translate.wmcloud.org` receive the selected text. |
| Update check | Yes | At startup the installed app asks GitHub for a newer version and downloads it. |
| AI explain / chat | Local or cloud | With a **cloud** provider, the selection and page snippets are sent to that provider. The library chat sends book names, chapter titles and the start of each book. Use a local provider to keep text on your machine. |

Your PDFs are read locally and never uploaded by the app.

## Architecture

Standard Electron split. The renderer is sandboxed (`contextIsolation: true`, `nodeIntegration: false`,
`sandbox: true`) and can only reach the system through a small typed IPC surface.

```
┌──────────────────────── Renderer (React + pdf.js) ────────────────────────┐
│  App.tsx ── Toolbar · PdfViewer/PdfPage · SelectionPopup · panels · modals │
└───────────────▲───────────────────────────────────────────────────────────┘
                │  window.pdfReaderAPI  (contextBridge, typed by PdfReaderAPI)
┌───────────────┴──────────────── Preload ──────────────────────────────────┐
│  electron/preload.ts  ->  ipcRenderer.invoke / on                          │
└───────────────▲───────────────────────────────────────────────────────────┘
                │  ipcMain.handle(...)
┌───────────────┴──────────────── Main process (Node) ──────────────────────┐
│  stateStore · sqliteWordRepository · dictionary · AI providerRegistry ·    │
│  exporter · ttsClient                                                      │
└───────────────┬────────────────────────────────────────────────────────────┘
                │  messages
┌───────────────┴──────────────── Voice process ─────────────────────────────┐
│  ttsWorker · kokoroService (separate so speech never freezes the app)      │
└────────────────────────────────────────────────────────────────────────────┘
```

```
electron/             Main process
  main.ts             Window, menu, all IPC handlers
  updater.ts          Installs new GitHub releases
  preload.ts          Typed bridge exposed as window.pdfReaderAPI
  stateStore.ts       Per-book reading position (JSON, atomic writes, in-memory cache)
  vocab/              SQLite word repository (node:sqlite)
  dictionary/         Free Dictionary + Wikipedia translator
  ai/                 Provider registry, OpenAI-compatible + LM Studio providers, secret store
  export/             PDF / CSV exporter
  tts/                Kokoro text-to-speech, run in its own process
src/                  Renderer
  App.tsx             State orchestration (document, panels, persistence)
  index.css           Tailwind design tokens, page themes and the few rules classes can't express
  components/         UI components, styled with Tailwind classes (shared ones in ui.ts)
  pdf/                pdf.js helpers: viewer math, lemmatizer, selection context, links, covers, library chat context
  audio/              Pronunciation + voice preference
  hooks/              Shared React hooks
  shared/             Types and constants shared by main and renderer (the IPC contract)
tests/                Vitest unit tests
```

The single source of truth for the IPC contract is `src/shared/types.ts` (`PdfReaderAPI`). Adding a feature
means: add a method to that interface, implement it in `preload.ts`, and handle it in `main.ts`.

### Where your data lives

Everything is stored in Electron's per-user data folder (`%APPDATA%/pdf-vocab-reader` on Windows):

| File | Contents |
| --- | --- |
| `reading-state.json` | Last page / zoom per book, last opened book |
| `vocabulary.db` | Saved words (SQLite, WAL mode) |
| `ai-providers.json` | Provider configuration (no secrets) |
| `ai-secrets.json` | API keys, encrypted with the OS keychain |
| `explain-cache.json` | Cached AI explanations, keyed by lemma + sentence |
| `Local Storage/` | Book covers, the start of each book for the library chat, and small display preferences |
| `tts-models/` | Kokoro voice model (~80 MB), downloaded on first use. Packaged app only; in dev it lives in `node_modules`. |

## Performance notes

Measured on this repository; reproduce with `npm run build` and compare chunk sizes.

| Change | Effect |
| --- | --- |
| Electron's `.exe` shipped unchanged | On a PC with Avast, first start after an install **~48 s -> ~1 s**, later starts **~4.1 s -> ~0.6 s** until the interface is there. Why: [docs/DESKTOP_APPS.md](docs/DESKTOP_APPS.md#9-from-code-to-an-installer). |
| Unused files left out of the package | Installed size **527 -> 384 MB**: Windows-on-ARM libraries, browser builds of the voice engine, voices for other languages. |
| Update check, voice model and table of contents load after the first page | They no longer compete with opening the book. |
| Lemmatizer lexicon moved to a lazy chunk | Entry bundle **2,401 KB -> 722 KB**. Removes ~145 ms of main-thread time and ~20 MB heap from startup; loaded when idle or on first selection. |
| Active page found by binary search | Scroll tracking needs ~log2(n) layout reads per frame instead of one per page plus a sort; covered by a test against the full scan. |
| Canvas re-render debounced (140 ms) and capped at 4096x4096 | Window resize or rapid zoom no longer re-rasterizes every visible page on every tick; high zoom on HiDPI screens can't exhaust GPU memory. |
| Reading state cached and returned from the save IPC | A page-turn save is one write instead of read + write + second IPC read. |
| `PdfViewer` memoized | Opening the popup or toggling panels no longer rebuilds one element per page of the book. |
| Kokoro model loaded only when needed | Loads once a book is open (or with the first word popup if automatic sound is off), so the home page does not use its ~300 MB. |
| Text layer hidden while the size changes, off-screen pages skipped | In a 673-page book, main-thread time blocked by five quick zoom steps **727 -> 290 ms**, by resizing the window **958 -> 126 ms**. |
| New page size drawn on a second canvas | The old picture stays until the new one is complete, so the page no longer turns grey after a zoom. |
| Vocabulary panel draws 100 rows at a time | With 2,000 saved words, blocked time on opening **1,518 -> 138 ms**; searching no longer blocks. |

pdf.js is used in its `legacy` build: the normal one needs `Math.sumPrecise`, which Electron 41 does not have, and
without it most fonts inside PDFs fail to load.

Pages are virtualized: only pages near the viewport hold a canvas and text layer.

## Testing

```bash
npm test
```

Unit tests cover the reading-state store (including recovery after a failed write), the SQLite repository,
dictionary and Wikipedia parsing, AI provider handling (fallback, caching, key storage), the exporter,
quizzes, diagram layout and the library chat, selection and sentence extraction, PDF links, lemmatization and viewer math.

## Tech stack

Electron 41 · React 19 · TypeScript 6 · Tailwind CSS 4 · Vite 8 · Vitest 4 · pdf.js (`pdfjs-dist`) · `kokoro-js` ·
`wink-lemmatizer` · `node:sqlite` · Noto Naskh Arabic (bundled for Arabic export and UI).

## Next steps

- Add code signing.
- Add a `LICENSE` file (`package.json` declares ISC).

## License

ISC (as declared in `package.json`).

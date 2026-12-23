# How desktop apps work: learn it from this app

This page explains desktop apps from zero, with this app as the example. You only need to know a little
JavaScript. Every idea points to a real file, so read with the code open.

[PROJECT_GUIDE.md](PROJECT_GUIDE.md) explains this app's own design, its AI and its PDF viewer. This page explains the
**desktop** part.

Contents

1. [What a desktop app is](#1-what-a-desktop-app-is)
2. [What Electron gives you](#2-what-electron-gives-you)
3. [The processes](#3-the-processes)
4. [What happens when you start the app](#4-what-happens-when-you-start-the-app)
5. [How the parts talk: IPC](#5-how-the-parts-talk-ipc)
6. [Security](#6-security)
7. [Where the data lives](#7-where-the-data-lives)
8. [Working on the app every day](#8-working-on-the-app-every-day)
9. [From code to an installer](#9-from-code-to-an-installer)
10. [Releases and automatic updates](#10-releases-and-automatic-updates)
11. [Exercises](#11-exercises)
12. [Words used here](#12-words-used-here)

---

## 1. What a desktop app is

A desktop app is a program that is installed on the computer and runs there. Compare it with a website:

| | Website | Desktop app |
| --- | --- | --- |
| Where it runs | In a browser tab | In its own window and its own processes |
| Files on the computer | Only files the user picks | Can read and write what the user can |
| Works offline | Usually not | Yes, if you design it that way |
| How users get a new version | They reload the page | They must **install** it, so you need an updater |
| Old versions | Everybody has the newest | Some users stay on old versions for a long time |
| A mistake in security | Mostly stays in the tab | Can reach the user's files |

The last three rows are the reason for sections 6, 9 and 10.

## 2. What Electron gives you

There are several ways to build a desktop app:

| Way | Language | Good | Less good |
| --- | --- | --- | --- |
| Native (WinUI, WPF, SwiftUI) | C#, Swift | Small, fast, looks like the system | Different code for each system |
| **Electron** (this app, VS Code) | JavaScript, HTML, CSS | One codebase, all web tools work | Large: every app brings its own browser |
| Tauri | Rust + web UI | Much smaller | Uses the system's browser engine, so pages can differ |

Electron is two programs in one package:

- **Chromium**, the browser engine: draws the window with HTML and CSS.
- **Node.js**: reads files, opens databases, starts processes.

That is why our installer is about 170 MB although our own code is small. We chose Electron because pdf.js,
React and the voice model all run in JavaScript.

## 3. The processes

A **process** is a running program with its own memory. If one crashes, the others can continue. This app has
these important ones:

```
 Main process (Node.js)            electron/main.ts
   │  one per app: windows, menu, files, database, network
   │
   ├── Renderer (Chromium page)    src/
   │     draws the interface with React. Has NO direct access to files.
   │     electron/preload.ts runs here first and builds the bridge.
   │
   └── Voice process               electron/tts/ttsWorker.ts
         makes speech. Heavy work, so it has its own process.
```

You can see them: open the app, then look for it in Task Manager. There are also some that Chromium starts
itself, for example for the graphics card.

**The most important rule: never block the main process.** While it is busy, no window can react. Two examples
in this code:

- Files are read with `await fs.readFile(...)`, which lets other work continue.
- Speech takes a lot of processor time, so `electron/tts/ttsClient.ts` starts a second process with
  `utilityProcess.fork(...)` and sends it messages. If that process dies, it starts again at the next request.

## 4. What happens when you start the app

Follow it in `electron/main.ts`, starting near the end of the file:

1. Windows starts the `.exe`. Electron reads `"main"` in `package.json` and runs `dist-electron/electron/main.js`.
2. `app.whenReady()` waits until Electron can open windows.
3. The services are created: reading state, dictionary, AI, word database, exporter, voice.
4. `registerIpcHandlers()` says which requests the page may make (section 5).
5. `buildAppMenu()` creates the menu and shortcuts such as `Ctrl+O`.
6. `createWindow()` opens a `BrowserWindow`. The preload script runs, then the page loads:
   - in development from `http://localhost:5173` (Vite),
   - in the real app from the file `dist/index.html`.
7. The window stays hidden until the page has painted its first picture (`ready-to-show`), so you never see an empty frame.
   That first picture is the **start screen**: plain HTML and CSS inside `index.html`, ready before React is.
   `src/App.tsx` fades it out when your library or last book is ready.
8. 15 seconds later, `startAutoUpdate(...)` looks for a new version (section 10). Work that can wait should not slow the start.

If you start the app twice, the second one only brings the first window to the front (`requestSingleInstanceLock`).

And the end of its life:

- `window-all-closed`: on Windows we quit. On macOS apps normally stay open without a window, so we do not.
- `before-quit`: we stop running AI requests and close the database.

## 5. How the parts talk: IPC

The page cannot read a file. It must **ask** the main process. This is called **IPC** (inter-process communication).
It is like calling a server, but the server is inside your app.

Here is what happens when you choose a PDF:

```
src/App.tsx            window.pdfReaderAPI.openPdfDialog()
      │
electron/preload.ts    ipcRenderer.invoke("pdf:open-dialog")
      │                          ── message to the other process ──
electron/main.ts       ipcMain.handle("pdf:open-dialog", ...)
                         shows the Windows dialog, reads the file,
                         returns the bytes
```

There are two directions:

| Direction | Tool | Example |
| --- | --- | --- |
| Page asks, main answers once | `invoke` / `handle` | Open a PDF, save a word |
| Main sends when it wants | `webContents.send` / `ipcRenderer.on` | An AI answer arriving piece by piece, the `Ctrl+O` menu |

The data is **copied** between processes. You can send text, numbers, objects and bytes, but not functions or
page elements.

**To add a feature that needs the system, change four places:**

1. `src/shared/types.ts`: add the method to `PdfReaderAPI`. TypeScript now shows you what is missing.
2. `electron/preload.ts`: send the message.
3. `electron/main.ts`: handle it, and check the input.
4. `src/`: call it from the interface.

## 6. Security

This app shows PDFs and AI answers. Both come from outside, so we act as if they could be hostile. If bad code ever
runs in the page, it must not get the whole computer. Most of the settings are in `electron/main.ts`:

| Protection | What it does |
| --- | --- |
| `nodeIntegration: false` | The page has no Node.js, so no `require("fs")`. |
| `contextIsolation: true` | The page cannot change the preload script's code. |
| `sandbox: true` | The operating system also limits the page's process. |
| `contextBridge` in `preload.ts` | The page gets our list of functions, not all of IPC. |
| Input checks in `main.ts` | For example, `readPdfFile` only opens files that end in `.pdf`. |
| Content-Security-Policy in `index.html` | Says which scripts, pictures and connections the page may use. A script written inside the page never runs. |
| `setWindowOpenHandler` | Links open in the normal browser, and only `http`, `https` and `mailto`. |
| `will-frame-navigate` | The window can never leave our page for a website. |
| Permission handlers | Camera, microphone, location and USB are always refused. |
| No developer tools in the installed app | Nobody can be tricked into pasting code there. |
| SHA-256 of the voice model in `kokoroService.ts` | A changed or damaged download is refused. |
| `escapeCsvCell` in `exporter.ts` | A word from a PDF cannot run as a formula in Excel. |
| `safeStorage` in `electron/ai/secretStore.ts` | API keys are encrypted by the operating system. |

A simple rule: **treat the page as a stranger**. Never add a general function such as `readAnyFile(path)` or
`runCommand(text)` to the bridge.

**Old packages are the biggest risk.** Electron contains a whole browser, and only its newest versions get security
fixes. Dependabot (`.github/dependabot.yml`) opens a pull request when something is out of date. Run
`npm audit --omit=dev` before a release: it lists known holes in the packages that users receive.

**No app can be made impossible to attack.** Another program that already runs on the computer with the user's rights
can change our files too. What we can do is close every door we know, and update quickly.

## 7. Where the data lives

The program and the user's data are in **different places**. An update replaces the program and must never touch the
data.

| | Place on Windows | Can the app write there? |
| --- | --- | --- |
| Program | The folder chosen in the installer | No, treat it as read-only |
| User data | `%APPDATA%/pdf-vocab-reader` | Yes |

Never write that path yourself. Ask Electron: `app.getPath("userData")`. The files are listed in the
[main README](../README.md#where-your-data-lives).

Which kind of storage to choose:

- **JSON file** for small things you read all at once (`reading-state.json`).
- **SQLite** for many items you search and change (`vocabulary.db`). It is a real database in one file.

**A computer can lose power while you save.** Look at `writeAtomic` in `electron/stateStore.ts`: it writes a
temporary file first, then renames it over the old one. If the app stops in the middle of writing, the old file is
still complete.

**Old data meets new code.** A user can update from any old version. If you change the shape of the data, the new
code must still read the old shape.

## 8. Working on the app every day

| Command | Use it when | Your real words? |
| --- | --- | --- |
| `npm run dev` | You are writing code. Changes to the page appear at once. | **Yes, it uses them** |
| `npm run try` | You want to test safely, on a copy. | No |
| `npm test` | Before every commit. | No |
| `npm run pack` | You want to test the real `.exe` without installing. | **Yes, it uses them** |
| `npm run dist` | You want the installer. | Only builds, does not start the app |

Changes in `src/` appear immediately in `npm run dev`. Changes in `electron/` need a restart: stop it with
`Ctrl+C` and start again.

**Where is my error?** Each process has its own console:

- Error in the **page**: press `Ctrl+Shift+I` in the app. This opens the same developer tools as in Chrome.
- Error in the **main process**: look in the terminal where you started the app.

**"It works in development but not in the installed app"** is the classic desktop problem. Usual reasons:

- The code writes into its own folder. Use `userData`.
- A file path is right in the project but wrong in the package. Build paths from `__dirname`.
- A file is missing from the package. Check `build.files` in `package.json`.

`app.isPackaged` tells you which of the two is running. Always test with `npm run pack` before a big release.

## 9. From code to an installer

`npm run dist` does this:

```
TypeScript + React ──(tsc, vite)──► dist/  and  dist-electron/
                                        │
                     (electron-builder) │  + Electron + the needed node_modules
                                        ▼
                             release/win-unpacked/     the finished app as a folder
                                        │
                                (NSIS)  │  pack it into one file
                                        ▼
                             release/PDF-Vocabulary-Reader-Setup.exe
```

- **electron-builder** puts everything together. Its settings are under `"build"` in `package.json`.
- **asar** is one file, `resources/app.asar`, that holds our code. It works like a zip and is read-only.
- **Native modules** contain compiled code (`.node` and `.dll` files). Windows cannot load a DLL from inside an asar,
  so the voice engine is listed in `asarUnpack` and stays outside.
- **NSIS** makes the installer: it copies the files, creates the shortcuts and adds an uninstaller. Its pages are in
  `build/installer.nsh`: Welcome (with Options), Installing, Ready. NSIS can only draw plain Windows controls, so the
  buttons are pictures and the book is a small silent movie that Windows plays by itself, even while files are copied.
  `python build/installer/art.py` draws both again. The uninstaller has the same look, from the same file. It removes only
  the app's folder: saved words and reading positions are in `userData`, so they stay. Automatic updates run both with
  `/S` (silent), without any page.

**Why the `.exe` is not changed.** Normally electron-builder writes the app's name and icon into Electron's `.exe`. That makes
a file no antivirus has ever seen, in every release. On a PC with Avast, the first start then waited about **45 seconds**
before any of our code ran, and every later start took about 4 seconds instead of 0.6. Electron's own `.exe` is known, so
it is not held back. This is why `package.json` has `"signAndEditExecutable": false` and `"disableAsarIntegrity": true`,
and why `release.yml` checks that the file is still the original. The price: Task Manager shows the name "Electron". Our
icon is the file `resources/icon.ico`; the window and the shortcuts use it (`electron/main.ts`, `build/installer.nsh`).
With a code signing certificate this can be changed back.

**No hidden commands.** To see if the app is open, the standard installer starts hidden PowerShell commands and then kills
the app. Viruses do that too, so antivirus programs distrust it. Ours (`customCheckAppRunning` in `build/installer.nsh`)
asks Windows if the program file is in use, and asks the app to close normally.

**Code signing.** A certificate proves who made a program. Our installer has none, so Windows SmartScreen may warn. A
certificate costs money, so this is a later step.

## 10. Releases and automatic updates

**CI/CD** means a server does the boring and risky steps the same way every time. Ours is GitHub Actions, in
[`release.yml`](../.github/workflows/release.yml):

```
git push to main
   │
   ▼
GitHub starts a clean Windows computer:  npm ci → build → tests
   │
   ├── a step fails ──────────────► stop. Users get nothing.
   ├── version already released ──► stop. Only a check.
   └── new version ───────────────► build the installer → publish a GitHub release
```

A release has three files:

| File | Purpose |
| --- | --- |
| `PDF-Vocabulary-Reader-Setup.exe` | The installer. |
| `latest.yml` | The newest version number and the checksum of the installer. |
| `....exe.blockmap` | A list of the installer's parts, so an update can download only the changed ones. |

Then the installed app updates itself (`electron/updater.ts`):

1. Soon after startup it reads `latest.yml` from GitHub.
2. If that version is higher than its own, it downloads the installer in the background.
3. It compares the checksum, to be sure the file is complete and correct.
4. A card above the page (`src/components/UpdateCard.tsx`) shows the download, and then asks: **Restart now** or **Later**.
   With "Later", it installs when you close the app. The card stays hidden in focus mode.

To send an update to all users: commit your changes, then run `npm run release`.

**Version numbers** have three parts, for example `0.1.4`: big change, new feature, small fix. `npm run release` raises
the last one. For a new feature you can run `npm version minor` and then `git push`.

**You cannot take a release back from people who already installed it.** If a release is bad, fix it and publish a
higher version.

## 11. Exercises

Do them on a branch (`git switch -c practice`). A push to `main` runs the release workflow. Use `npm run try` to look at
the result without touching your real words.

| # | Exercise | You learn |
| --- | --- | --- |
| 1 | Change `width` and `height` in `createWindow()` | The main process controls the window |
| 2 | Open the developer tools and type `window.pdfReaderAPI`. Then type `require("fs")` and explain the error | The bridge and the sandbox |
| 3 | Add a "Help" menu with an item that opens the GitHub page (`shell.openExternal`) | Menus |
| 4 | Show the app's version in the interface (solution below) | IPC from start to end |
| 5 | Remember the window's size and position for the next start | `userData`, window events |
| 6 | Run `npm run pack` and find `app.asar`, `app.asar.unpacked` and `app-update.yml` | Packaging |

<details>
<summary>Solution for exercise 4</summary>

```ts
// 1. src/shared/types.ts, inside PdfReaderAPI
getAppVersion(): Promise<string>;

// 2. electron/preload.ts, inside api
getAppVersion: () => ipcRenderer.invoke("app:version"),

// 3. electron/main.ts, inside registerIpcHandlers()
ipcMain.handle("app:version", () => app.getVersion());

// 4. In a React component
const [version, setVersion] = useState("");
useEffect(() => {
  void window.pdfReaderAPI.getAppVersion().then(setVersion);
}, []);
// ... then show {version}
```

</details>

To read next: the [Electron tutorial](https://www.electronjs.org/docs/latest/tutorial/tutorial-prerequisites), its
[process model](https://www.electronjs.org/docs/latest/tutorial/process-model) and its
[security list](https://www.electronjs.org/docs/latest/tutorial/security).

## 12. Words used here

| Word | Meaning |
| --- | --- |
| **Process** | A running program with its own memory. |
| **Main process** | The Node.js part that controls the app. |
| **Renderer** | The process that draws a page. |
| **Preload** | A small script that runs before the page and builds the bridge. |
| **IPC** | Messages between processes. |
| **Sandbox** | Limits on what a process may do. |
| **Package** | Our code and Electron together, ready to run. |
| **Installer** | A program that puts the app on a computer. |
| **Checksum** | A short code calculated from a file. If the file changes, the code changes. |
| **CI/CD** | Automatic tests and automatic publishing. |

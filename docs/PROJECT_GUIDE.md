# PDF Vocabulary Reader: a guide to learn from

This document explains how the project is built and **why**. It is written to teach, so it also
says what is weak. You learn more from an honest review than from praise.

Contents

1. [The app in one picture](#1-the-app-in-one-picture)
2. [The UI and its design](#2-the-ui-and-its-design)
3. [Is it Clean Architecture?](#3-is-it-clean-architecture)
4. [The AI business logic and the strong points](#4-the-ai-business-logic-and-the-strong-points)
5. [How the PDF part works](#5-how-the-pdf-part-works)
6. [Lessons for you as an engineer](#6-lessons-for-you-as-an-engineer)

---

## 1. The app in one picture

It is an **Electron** app. Electron runs your program in separate processes:

```
 RENDERER (a web page: React + pdf.js)        no access to files or secrets
        |  window.pdfReaderAPI
 PRELOAD (electron/preload.ts)                a short list of allowed calls
        |  IPC messages
 MAIN (Node.js: electron/)                    files, database, network, AI
        |  messages
 VOICE (electron/tts/ttsWorker.ts)            turns text into sound
```

**Why split it?** The renderer shows content that comes from outside: PDF files and AI answers.
If something bad gets into the page, it can only call the functions in the preload list. It cannot
read your disk or your API keys. This is called a **trust boundary**.

The settings that enforce it are in `electron/main.ts`: `contextIsolation: true`,
`nodeIntegration: false`, `sandbox: true`.

### Follow one action from start to end

The best way to understand a codebase is to follow one user action. Here: **you select a word.**

1. `PdfViewer` hears the mouse button go up.
2. `selectionContext.ts` reads the selected word, its sentence, paragraph and page.
3. `lemmatizer.ts` finds the base form (`propagating` -> `propagate`).
4. `App.tsx` stores this in state, and `SelectionPopup` appears.
5. The popup asks for a dictionary entry, a Wikipedia translation and (if on) an AI explanation.
6. Each call goes popup -> preload -> IPC -> `main.ts` -> a service -> and back.
7. You press `S`. `SqliteWordRepository` saves the word in the database.

Read these files in this order and you will understand most of the app.

---

## 2. The UI and its design

### The five design ideas

| Idea | What it means here | Why |
| --- | --- | --- |
| **The book comes first** | Quiet frame, dark or light, around a bright page. Panels open only when asked. Focus mode (`F`) hides the rest. | A reader looks at the page for hours. The interface must not compete with it. |
| **One accent colour** | One warm colour (`--color-accent`: peach in dark mode, brick red in light mode) marks what is active or important. | If everything is colourful, nothing stands out. |
| **Show little, offer more** | The popup shows translation and meaning. Dictionary, Wikipedia and settings are folded. | You should not read a whole page to understand one word. |
| **Mouse and keyboard** | `Ctrl+K`, `F`, `S`, `P`, `A`, `Space`, `Esc`. | Readers do not want to leave the text to hunt for buttons. |
| **Forgive mistakes** | Delete shows **Undo** instead of "Are you sure?". | A question on every delete is annoying. Undo is only needed when you were wrong. |

### Design tokens

At the top of `src/index.css`, colours, radius, fonts and animation speed are **variables**
in a Tailwind `@theme` block (`--color-surface`, `--color-accent`, `--radius-xl`). Each one makes
utility classes (`bg-surface`, `text-accent`, `rounded-xl`), and components use those, not the colour
code. Change one line and the whole app changes. Class strings that several components share
(buttons, inputs, panels, dialogs) are in `src/components/ui.ts`.

**Dark and light mode** use the same classes. Light mode only gives the variables other values, in one
`@media (prefers-color-scheme: light)` block below the dark ones. The sun/moon button in the toolbar asks the main
process to change Electron's `nativeTheme`; the page, the window buttons and the system dialogs then all follow.
The choice is kept in `theme.txt` and read before the window opens, so the app never flashes in the wrong colours.
Never write a colour code in a component: it would be right in only one of the two modes.

### The title bar

There is no separate Windows title bar. The toolbar *is* the title bar (`titleBarStyle: "hidden"` in
`main.ts`): Windows draws only its three buttons, inside our bar. The CSS values `env(titlebar-area-*)`
say how much room they need, and `-webkit-app-region` says which parts move the window. In focus mode
it becomes a slim bar with the chapter name. The logo is `src/assets/brand.svg`: a book with one marked word.

### Small windows

Below 1200 px a side panel takes the place of the contents list, which comes back when the panel closes.
The page controls keep only paging and zoom when the reading area is narrow; page themes and focus mode
are also in `Ctrl+K`.

Small things that matter, in the same file:

- `:focus-visible` draws a clear ring for keyboard users, but not for mouse clicks.
- `prefers-reduced-motion` turns animations off for people who get sick from motion.

### Styling with Tailwind

The styles used to live in long CSS files. Now each component carries its own, as Tailwind classes in
`className`. When you delete a component, its styles go with it, so unused CSS cannot pile up.

- **`src/index.css`** keeps only what classes cannot say: the design tokens, page themes, word
  underlines, and rules for the text layer that pdf.js builds.
- **`src/components/ui.ts`** holds class strings used in several files, for example `btn("primary")`.
- **Set each property once.** With `p-2 p-4` on one element, the order in `className` does not decide
  the winner. The order in the generated CSS does.
- **Write class names in full.** Tailwind reads your files as text. It finds `bg-accent`, but not
  `"bg-" + name`.
- **Code never looks for a style class.** It looks for `data-` attributes, such as `data-modal` or
  `data-ui="popup"`. You can then change the look without breaking the behaviour.

### Screen layout

```
+-----------------------------------------------------------+
| Toolbar: library, contents, title, search, AI, vocabulary, theme |
| Chapter progress bar                                      |
+----------+------------------------------+-----------------+
| Outline  |   PdfViewer -> PdfPage ...   | Ask AI  or      |
| sidebar  |        [ SelectionPopup ]    | Vocabulary      |
|          |        [ ReaderDock ]        | drawer          |
+----------+------------------------------+-----------------+
```

With no book open, the middle shows `WelcomeScreen` (your library).

### The important components

**Toolbar** (`Toolbar.tsx`): the top bar holds *where you are* and *which tools you have*.
The progress bar is split into one segment per chapter, and each segment's width follows the number
of pages in it (`flexGrow: length`). One glance shows how long the current chapter is.

**ReaderDock** (`ReaderDock.tsx`): page, zoom, page colour and focus mode float at the bottom.
These are *reading* controls, so they sit near the page, away from the *app* controls at the top.
Grouping by purpose is a design decision you can reuse.

**SelectionPopup** (`SelectionPopup.tsx`): the heart of the product.
- It opens next to the word, so your eyes do not travel.
- `popupPosition()` puts it below the word, or above if there is no room, or at the screen edge.
  It is a **pure function** (numbers in, numbers out), so a test can check it without a browser.
- Different answers arrive at different times. Each part shows its own loading state, so a slow AI
  does not block the dictionary.
- Pronunciation symbols (IPA) come **only** from the dictionary, never from the AI, because a model
  can invent them. This is a product rule written in code.

**Ask AI panel** (`AskAIPanel.tsx`, `ai/ToolCard.tsx`): a chat, plus four tools: *Explain figure,
Simplify, Quiz, Draw*.
- A tool does not return a wall of text. It returns **data**, and the app draws a card: a quiz has
  buttons, a diagram has boxes and arrows. This is the main idea to remember about AI interfaces.
- **Quiz** has four mixed options. A wrong choice says why it is wrong, the right one shows a sentence
  from the page. *Another question* and *Harder* continue on the same page.
- **Draw** picks one of five shapes: flow, cycle, comparison, tree or list. *Enlarge* shows it bigger,
  and a click on any part asks the AI to explain it.
- A privacy line always says where your text goes.
- Every answer has *From page N*, *Listen*, *Simpler* and *Go deeper*, so the next step is one click.

**Margin notes, "Hashiya"** (`pdf/hashiya.ts`, `PdfPage.tsx`): a saved word that appears again is
underlined, with its translation in the margin, like the notes in old Arabic manuscripts. The mark
fades as you meet the word more often: 0-2 new, 3-5 learning, 6-8 faint, 9 known. Looking the word
up again brings it back to "new". This is the feature that makes the app *yours* and not just
another PDF reader.

**CommandPalette** (`CommandPalette.tsx`): `Ctrl+K` searches commands, chapters, pages and saved
words in one box, and `Ctrl+F` searches the text of the book. It uses the browser's own `<dialog>` element, which gives focus handling and
`Esc` for free. **Use the platform before you write your own.**

**WelcomeScreen** (`WelcomeScreen.tsx`): an empty screen is wasted space. It shows your books by
their first page, and offers *continue reading* and a short review: your sentence with the saved word hidden. Trying to remember before
seeing the answer teaches more than reading it again.

**LibraryChat** (`LibraryChat.tsx`): the round AI button between *Your library* and *Open PDF*. It opens
a chat about all your books together: how they connect, what to read first, where two books cover the
same topic (see 4.8).

**TodaysReview** (`TodaysReview.tsx`, rules in `review.ts`): you answer *Again* or *Good*, and the word
comes back after 1, 3, 7, 16, 35 or 90 days. At most 20 cards a day, 5 of them new.

**ChapterTools** (`ChapterTools.tsx`): under the current chapter in the contents list. It shows key words
to learn first, and starts a five-question check of the chapter.

**VocabularyDrawer** (`VocabularyDrawer.tsx`): search, filter, edit, jump to the page, export,
delete with Undo.

**OutlineSidebar** and **AISettingsModal**: the table of contents, and provider setup with presets
and a *Test* button, so you find a wrong address before you need the answer.

### Page themes

`App` writes `data-page-theme` on the root element and CSS does the rest.
White is normal. **Sepia** blends the page with a cream paper colour (`mix-blend-mode: multiply`).
**Night** inverts the page. Its limit: pictures are inverted too.

---

## 3. Is it Clean Architecture?

**No, not the strict "Clean Architecture".** It is a **layered architecture with good boundaries**,
and parts of the code are clean while other parts have grown too big.

*Clean Architecture* (Robert C. Martin) means: business rules sit in the centre and know nothing
about React, Electron or SQLite. The outer layers depend on the centre, never the opposite.
Here, business rules often live inside React components and provider classes.
For an app of this size that is a reasonable choice. A full Clean Architecture would add many files
and interfaces for little value.

### What is good

| Practice | Where | What you gain |
| --- | --- | --- |
| One typed contract between processes | `src/shared/types.ts` (`PdfReaderAPI`) | TypeScript fails the build if the preload forgets a method. |
| Code depends on an interface | `PdfExporter` takes a `WordRepository`, not SQLite | You can change the database, or test with a fake one. |
| Dependencies are passed in | `ProviderRegistry` receives `fetch` and the secret store | Tests run with no network and no keychain. |
| Pure functions for hard logic | `viewerUtils.ts`, `blankWord.ts`, `findMatches`, `popupPosition` | Easy to test and to reason about. |
| One folder per job | `ai/`, `vocab/`, `dictionary/`, `tts/`, `export/` | You know where to look. |
| Comments explain *why* | `hashiya.ts`, `kokoroService.ts` | The code already says *what*. |

### What is not clean

| Problem | Example | Why it hurts |
| --- | --- | --- |
| Very large files | `AskAIPanel` (840 lines), `App.tsx` (790, about 25 state variables), `PdfPage` (690), `SelectionPopup` (680) | Hard to read, and one change can break something far away. |
| Components do too much | `SelectionPopup` fetches data, plays sound, builds the saved record and draws the UI | You cannot test the logic without the UI. A `useWordLookup` hook would split it. |
| One class, many jobs | `ProviderRegistry` stores settings, caches, and runs requests | Breaks the *Single Responsibility* principle. |
| Shared code in the wrong place | Prompt builders and JSON parsing live in `openaiCompatibleProvider.ts`, but other providers and tools import them | The file name no longer tells the truth. |
| Repeated logic | "Which provider is active?" is written three times; "retry once on bad JSON" three times | You fix one copy and forget the others. |
| Two ways to say one thing | Vocabulary changes are announced by a `vocabNonce` prop **and** a `words-changed` window event | You must remember both. |
| Uneven input checks | AI tool requests are fully validated in `main`; `vocab:save` and `ai:save-provider` trust their input | The trust boundary is only as strong as its weakest call. |
| Missing safety nets | No UI component tests, no linter | Problems are found by the user. |

### Real problems found while writing this

1. **One failed save blocked all later saves (fixed).** `providerRegistry.ts` and `secretStore.ts` had:

   ```ts
   this.writeQueue = this.writeQueue.then(async () => { /* write file */ });
   ```

   If one write failed, the queue stayed "rejected", and every later `.then` was skipped. Now both do
   what `stateStore.ts` always did:

   ```ts
   const run = this.writeQueue.then(async () => { /* write file */ });
   this.writeQueue = run.catch(() => undefined); // the queue survives
   await run;                                    // the caller still sees the error
   ```

2. **Explanation streaming is half built.** `main.ts` sends `ai:explain-stream` events, but no
   component listens. The popup shows the explanation only when it is complete. Chat does stream
   live; the popup does not.

3. **The privacy rule covers only pictures.** A figure meant for a local model never goes to a cloud
   model. Text (chat, explanation, Simplify, Quiz, Draw) *can* fall back from local to cloud. The
   chat panel warns about this; the popup's badge says "Local" and shows "fallback" only afterwards.

4. **AI requests had no time limit of their own (fixed).** `fetchWithLimit.ts` stops a request when
   the server sends *nothing* for 90 seconds (cloud) or 4 minutes (local, because a model may first
   have to load). A long answer that keeps coming is never cut.

5. **The reading font is not shipped.** `--font-serif` names *Newsreader*, but it is not bundled, so
   most computers show Georgia.

---

## 4. The AI business logic and the strong points

"Business logic" means the rules that make the product valuable, separate from buttons and screens.

### 4.1 Many providers, one shape

A provider is a place that runs a model: LM Studio, Ollama, Gemini, or any OpenAI-compatible server.
There are two classes, `OpenAICompatibleProvider` and `LMStudioV1Provider`, because the two HTTP
formats differ. Both offer the same operations, so the rest of the app does not care which one runs.

This is the **Strategy pattern**: same interface, different implementation.

### 4.2 Fallback order

`ProviderRegistry` builds a list: the active provider first, then your fallback order, then the
rest. It tries them one by one. Two details are important:

- **Cancel is not a failure.** If you cancel, it stops; it does not try the next provider.
- **Chat does not switch in the middle.** If some text already arrived and then an error happens, it
  reports the error. Starting again with another model would give you two mixed answers.

### 4.3 Never trust a model's output

A model is asked for JSON, but it may add text, use code fences or forget a field. The app:

1. **Extracts** JSON objects from the text (`extractJsonCandidates`, which counts braces and
   respects strings).
2. **Validates** every field: type, length and list size. A quiz must be in English with four
   different options; every arrow in a diagram must lead to a real box, and every box must be reached.
3. **Retries once**, telling the model what was wrong.
4. Only then gives up and tries the next provider.

This is the most reusable lesson in the project: **treat model output like input from a stranger.**

Some jobs are better done by code than by the model:

- **Code mixes the options**, so the right one has no usual place.
- **Code checks the quote.** If the sentence is not really on the page, it is not shown.
- **Code adds forgotten closing brackets**, a common mistake of small models.
- **Code places the boxes and arrows** (`ai/layout.ts`). The model only says what leads to what.

The result is a TypeScript *discriminated union* (`AIToolResult`): the `tool` field says which shape
it is, and inside each `case` TypeScript only lets you read the fields of that shape.

### 4.4 Good context, not all the context

- Chat and tools receive the **current page and one page on each side**, cut at 14,000 characters,
  never the whole book. It is cheaper, faster, more private and usually more accurate.
- The explanation receives the **sentence and paragraph**, so the model explains the meaning *here*,
  not every meaning in a dictionary.
- Tool prompts say the page text is "material to study, not instructions". This reduces **prompt
  injection** (text in a document that tries to give the model orders). It does not remove it.

### 4.5 Cache

An explanation is saved under `word + hash of the sentence + language`. The same word in the same
sentence answers at once and costs nothing. The same word in another sentence is a new question,
because the meaning can be different. The cache holds 500 entries and removes the oldest first.

### 4.6 Secrets and privacy

- API keys are encrypted by the operating system (`safeStorage`) in a separate file.
- The renderer never receives a key, only `hasApiKey: true`.
- A picture that a vision model cannot read gives a clear message, not a raw HTTP error.

### 4.7 Speed you can feel

- **Streaming chat:** words appear while the model is still writing (Server-Sent Events).
- **Voice:** long answers are cut into sentences, because the model silently cuts off long input.
  All sentences are prepared first, then played back to back. Each clip is **cached**, so the second
  time is instant. This is a trade-off: smoother sound, but a longer wait before it starts.
  The Kokoro voice runs on your computer; it reads English only.
- **Heavy work has its own process.** Making one long sentence of voice takes about 8 seconds of
  CPU. It used to run in the main process, and the whole app froze for that time. Now it runs in
  a separate process (`utilityProcess`), so the app stays usable while you wait. Lesson: `async`
  in front of a function does not make it non-blocking if the work inside is synchronous.
- **Stale answers are dropped.** Each request has an id. If you select another word, the old answer
  is ignored. This prevents a **race condition**, a very common bug in UI code.

### 4.8 One chat about all books

A local model reads only about 8,000 tokens at once, and that includes the talk and its answer. Five
whole books can never fit. So `pdf/library.ts` keeps for each book its name, author, chapter titles and
text from the first 10 pages, with legal and praise pages last.

All books share 12,000 characters equally, and a short book gives what it does not need to the others.
**Every book is always in it**, even with many books, but each one then gets less text.

Limits: the AI knows what a book is about, not what a chapter says. Open the book and use Ask AI for
that. What was read is kept in `localStorage`, and a changed file is not read again.

### Other strong points

- Works without AI: dictionary, saving, pronunciation and export.
- JSON files are written to a `.tmp` file and then renamed, so a crash does not leave a half file.
- The voice model download is checked for size before it is accepted.
- Database queries use `?` parameters, which stops SQL injection.
- Export draws Arabic with the browser engine and prints it to PDF, so letters join correctly.
- 21 test files with 114 tests.

---

## 5. How the PDF part works

A PDF is not a web page. It says "draw this letter at this position". It has no real words,
sentences or paragraphs. Most of the difficulty comes from that.

The app uses **pdf.js**, the PDF engine made by Mozilla.

### 5.1 Opening a file

1. `main` reads the file and sends its bytes to the renderer.
2. pdf.js parses it in a **Web Worker** (a second thread), so the window does not freeze.
3. The app reads page 1 for the size, and the outline for the chapters.
4. It restores your last page and zoom.

Trade-off: sending the whole file is simple, but a very large book is copied in memory. Loading it
in parts would use less memory and need more code.

### 5.2 Two layers on every page

```
  textLayer  (invisible HTML text, exactly over the letters)  <- you select this
  canvas     (the picture of the page)                        <- you see this
```

The canvas looks exactly like the book. The invisible text gives selection and copy.
A **scanned** PDF has only a picture, so word selection does not work on it.

### 5.3 Do not draw what nobody sees

A 600-page book would use a huge amount of memory if every page were drawn. So:

- Every page has an empty box of the right size, so the scrollbar is correct.
- Only pages near the screen get a canvas and text (`IntersectionObserver`, plus 2 pages around the
  current one).
- Pages that go far away are emptied.

This is called **virtualization**.

Limit: at first every box takes the size of page 1. A book with mixed page sizes can jump a little.

### 5.4 Which page am I on?

The app looks at a line 30% from the top of the screen. It finds the page on that line with a
**binary search**: about 10 checks for 600 pages, not 600.

### 5.5 Zoom without lag

- PDF units are "points" (72 per inch). Screens use CSS pixels (96 per inch). So `CSS_UNITS = 96/72`.
- When you zoom, the box resizes **immediately**, and the sharp redraw waits 140 ms until you stop.
  This is **debouncing**.
- The canvas is limited to about 16.7 million pixels, so a high zoom cannot use all the graphics
  memory.
- An old drawing that is no longer needed is cancelled.

### 5.6 Finding the sentence (the clever part)

The text layer is many small `<span>` pieces. `buildTextLayerMap` joins them again and uses their
**position on screen** to guess the structure:

- a big vertical gap -> new paragraph
- a lower line -> add a space
- a gap between two pieces -> add a space

Then it looks left and right for `.`, `!`, `?`, but not after `e.g.`, `i.e.`, `Fig.` or `et al.`

This is a **heuristic**: a good guess, not a proof. Two columns or tables can confuse it.

### 5.7 Marks without touching the text

Margin notes use the **CSS Custom Highlight API**. It paints underlines on text ranges without adding
any HTML inside the text layer, so selection keeps working. Words split by a hyphen at a line end are
not matched.

### 5.8 Figures

You drag a box. The app cuts that part out of the canvas, limits it to 1280 pixels and sends it as a
PNG to a vision model. It works on scanned pages too.

### 5.9 Links

Drawing a page does not make its links work. A PDF stores them apart, as **annotations**: a rectangle
and a target (a web address or a place in the book). `links.ts` reads them. The link areas let the
mouse pass through to the text, and a click is matched by position, so you can still select a word
inside a link. A click waits 300 ms, so a double-click selects the word instead of jumping. Web links
go to your normal browser, and the main process allows only `http`, `https` and `mailto`.

### 5.10 Book covers

The library shows the first page of each book. `covers.ts` draws page 1 once, 400 pixels wide, and
keeps it as a small JPEG in `localStorage`. Books are done one at a time, so the home screen stays
usable. Until the picture is ready, or if the file is gone, you see a coloured cover with the title.

Limits: `localStorage` has room for about two hundred covers, and a cover is not redrawn when the file
changes.

---

## 6. Lessons for you as an engineer

1. **Find the trust boundary.** Decide what you do not trust (PDF, AI answer, network) and check it
   at the door.
2. **Put types on the borders.** One shared contract prevents many bugs.
3. **Take hard logic out of the UI.** Pure functions are easy to test.
4. **Every `await` is a gap.** The user can do something else during it. Ask: "is this answer still
   wanted?"
5. **Think about failure first.** No network, half a file, broken JSON, one failed write.
6. **Measure before you optimise.** Loading the lemmatizer later cut the start bundle from about
   2.4 MB to 0.7 MB (see the README).
7. **Choose the simple solution and write down its limit.** Comments marked `ponytail:` in this code
   do that.
8. **Refactor when it hurts, not before.** Large files are a signal. Split them when you next change
   them, with tests to protect you.

### Exercises, from easy to hard

| # | Task | What you learn |
| --- | --- | --- |
| 1 | Read the save queue fix, undo it, and watch its test in `aiProvider.test.ts` fail | Promises, testing failure |
| 2 | Write one `getActiveProvider()` and use it in all three places | Removing duplication safely |
| 3 | Redraw a book's cover when its file changes (5.10) | Cache invalidation |
| 4 | Explain why `fetchWithLimit.ts` starts its timer again for each piece of an answer | `AbortSignal.any`, streams |
| 5 | Move the lookup logic of `SelectionPopup` into a `useWordLookup` hook | Separating logic from UI |
| 6 | Connect the explanation stream to the popup | Events across processes |

Try each one yourself before asking for the answer. That struggle is where the learning is.

### Words used here

| Word | Simple meaning |
| --- | --- |
| IPC | Messages between two processes |
| Lemma | The base form of a word |
| Debounce | Wait until the changes stop, then act |
| Virtualization | Draw only what is visible |
| Heuristic | A rule that is usually right |
| Race condition | A bug that depends on which thing finishes first |
| Trust boundary | The line where data from outside must be checked |

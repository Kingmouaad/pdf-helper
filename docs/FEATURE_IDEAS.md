# Feature ideas: from a reading tool to a learning companion

This document lists what we could add so the app helps with the **whole journey** of a learner who
reads technical books in English and thinks in Arabic. It is research plus
judgement, written in December 2026.

> **Update:** a first version of the whole shortlist (section 7) is now in the app. See
> [What is built](README.md#what-is-built). Sections 1, 3 and 8 describe the app **before** that, and are
> kept to show why we chose these features.

Contents

1. [The short answer](#1-the-short-answer)
2. [How to read the evidence](#2-how-to-read-the-evidence)
3. [What the app already does](#3-what-the-app-already-does)
4. [What the research says about learning](#4-what-the-research-says-about-learning)
5. [What users of other apps complain about](#5-what-users-of-other-apps-complain-about)
6. [All the suggestions, by stage](#6-all-the-suggestions-by-stage)
7. [The shortlist, in order](#7-the-shortlist-in-order)
8. [The recommended first build](#8-the-recommended-first-build)
9. [What to skip, and why](#9-what-to-skip-and-why)
10. [Sources and gaps](#10-sources-and-gaps)

---

## 1. The short answer

The app is strong at one moment: **you meet a word and you understand it.** It is weak at what comes
after: **you still know the word next month, you understood the chapter, and you can use both.**

```
 before          while           after a          weeks             real
 reading   ->    reading   ->    chapter   ->     later     ->      use
 (nothing)       (strong)        (one quiz)       (weak)            (nothing)
```

**Build first: a review with a real schedule.** Today's review shows the newest 10 words and forgets
what you answered. Most of the products we looked at have a schedule, the research supports it, and
the app already has most of the parts.

---

## 2. How to read the evidence

Each source has a mark, so you know how much to trust it.

| Mark | Meaning |
| --- | --- |
| **[read]** | The page was opened. For some pages we read the full text, for others a machine-made summary of the page. Section 10 says which. |
| **[snippet]** | Only seen in search results. The page was not opened. |
| **[judgement]** | General knowledge or our own opinion. No source. |

Two warnings:

- **Product pages are advertising.** They prove that a feature exists. They do not prove that it works.
- **"How it fits" and the sizes are estimates**, made by reading our code. Nothing was prototyped.

Sizes: **S** = one or two files. **M** = several files, or a database change. **L** = a new subsystem.

---

## 3. What the app already does

This was checked in the code, so we do not suggest things that exist.

| Stage | Exists today | Missing today |
| --- | --- | --- |
| Before | Library with covers, progress, "Continue reading" | Any preparation for a chapter |
| While | Dictionary, translation, AI meaning in the sentence, pronunciation, Arabic margin notes, Ask AI, figure explanation | Your own highlights and notes; search inside the book |
| After a page | One AI quiz question with 3 choices | Stored results; a check on a whole chapter |
| Weeks later | `TodaysReview`: hide the word in its sentence, then show it | Schedule, rating, memory of your answers |
| Real use | Nothing | Writing or saying the word yourself |
| Progress | Percent read, words per book, words saved this week | Words you now *know*, reviews done |
| Your data | PDF export, CSV for Anki | Backup and restore; notes export |

Two details matter later:

- **The margin notes already guess how well you know a word.** `src/pdf/hashiya.ts` counts how often
  you read past it (`seenCount`). At 9 it is treated as known. This is a guess from *seeing*, not a
  proof from *remembering*.
- **Ask AI answers are lost when the book closes.** They only live in the state of `AskAIPanel.tsx`.

---

## 4. What the research says about learning

| Finding | Source | What it means for us |
| --- | --- | --- |
| Testing yourself and spreading study over time are the two most useful techniques. Highlighting and rereading are weak. | [Dunlosky](https://www.aft.org/ae/fall2013/dunlosky) [read] | Build review before highlights. |
| Spacing has a medium-to-large effect on learning a second language (48 experiments, 3,411 people). Longer gaps do better on later tests. Equal gaps and growing gaps were **statistically equivalent**. | [Kim and Webb 2022](https://eld.bl.uk/catalog/100152978253_0x000001) [read, abstract] | A schedule matters. The *exact* algorithm matters less. |
| Recalling a word beat copying it, for remembering its form (179 learners of English). | [Candry et al. 2020](https://eld.bl.uk/catalog/100104264719_0x000001) [read, abstract] | Ask the learner to produce the word. |
| Reading with glosses teaches more words than reading without. Glosses in the first language beat glosses in the second (42 studies). | [Glossing meta-analysis](https://www.cambridge.org/core/product/38124150D59DF3039EE1FF5AE88FE922) [read, summary] | Our Arabic margin notes are a good idea. Keep them. |
| Reading alone teaches only about 13-17% of the new words (24 studies). | [Webb et al.](https://www.cambridge.org/core/product/E38E3468FD2090B1FA3051051DE8E70C) [snippet] | Reading is not enough. Review must follow. |
| Comfortable reading needs about 98% known words. | [Nation 2006](https://www.wgtn.ac.nz/__data/assets/pdf_file/0018/1626120/2006-How-large-a-vocab.pdf) [snippet] | Learn a chapter's key words *before* the chapter. |
| School students with a plain AI chat scored 48% better in practice, then **17% worse** when it was taken away. A tutor with safeguards mostly removed the harm. | [Bastani et al. 2025](https://ideas.repec.org/a/nas/journl/v122y2025pe2422633122.html) [read, abstract] | Ask AI should sometimes give a hint, not the answer. (That study was about mathematics, not language.) |
| Listening while reading gives little or no extra comprehension when you control your own pace. | [Clinton-Lisell 2023](https://commons.und.edu/ehb-fac/75) [snippet] | Read-aloud is good for comfort and pronunciation. Do not sell it as a learning method. |

---

## 5. What users of other apps complain about

These are mistakes we can avoid. The samples are **small**, so read them as warnings, not statistics.

| Complaint | Where | Lesson |
| --- | --- | --- |
| A busy interface and a steep learning curve (RemNote) | [Product Hunt reviews](https://www.producthunt.com/products/remnote/reviews) [read] | Two buttons in review, not a settings page. |
| Anki needs too much time and patience. Daily reviews can start to feel like a "pointless chore". | [Hacker News thread](https://news.ycombinator.com/item?id=44022225) [read] | Cards make themselves. Keep a small daily limit. |
| An AI feature added "nothing but distraction"; an AI summary contradicted the text (RemNote) | same thread [read] | Show the source page next to every AI answer. |
| Interface problems and bugs (LingQ). Users like a clean reader and clear explanations (Readlang). | [Readlang forum](https://forum.readlang.com/t/anyone-here-use-used-lingq-or-any-other-alternatives/123) [read; it is Readlang's own forum, so it is biased] | Protect the quiet reading page. |
| 400+ days of streaks and still unable to read a news article (Duolingo, said by the maker of a competitor) | [LelaAI](https://www.producthunt.com/products/lelaai-learn-languages-naturally) [read] | Measure learning, not attendance. |

---

## 6. All the suggestions, by stage

### Stage 1: before reading

| # | Idea | Seen in | Why it helps | How it fits our files | Size |
| --- | --- | --- | --- | --- | --- |
| 1 | **Words to know before this chapter.** The 10-15 most repeated words in the next chapter that you have not saved and that are not common English. Tick "I know it" or save it. | [Lingofable](https://www.producthunt.com/products/lingofable) [read] tracks your vocabulary to pick text you can read. We cannot change the book, so we prepare the reader. | Closer to the 98% known words that reading needs. | Chapter page ranges from the outline; text as in `src/pdf/pageContext.ts`; base forms from `lemmatizer.ts`. Needs a small list of common English words and a new "known words" table. | M |
| 2 | **Questions before you read.** Two or three questions the chapter will answer. | [judgement]; close to the guiding questions of [NotebookLM](https://blog.google/technology/google-labs/notebooklm-student-features/) [read] | Gives a purpose. | One more tool in `electron/ai/aiTools.ts` and a card in `ToolCard.tsx`. `MAX_PAGE_CHARS` is 14,000, so send the start of the chapter only. | S |
| 3 | **How hard is this book for you?** Percent of its words you know. | [Migaku](https://migaku.com) [read] finds content that matches your level | Helps choose the next book. | Needs idea 1 first, then the text of the whole book. The number is wrong until the app knows your vocabulary. | L |

### Stage 2: while reading

| # | Idea | Seen in | Why it helps | How it fits our files | Size |
| --- | --- | --- | --- | --- | --- |
| 4 | **Highlights and short notes** on the page, with a list per book. | [Readwise Reader](https://readwise.io/read), [RemNote](https://www.remnote.com) [read] | Highlighting alone is a weak technique. It helps when it feeds review (idea 14). | New table and IPC calls; draw them in `PdfPage.tsx`, which already paints saved words. Button in `SelectionPopup.tsx`. Hard part: anchoring to the exact text at every zoom. | L |
| 5 | **Search inside the book** (`Ctrl+F`). | [Readwise Reader](https://readwise.io/read) [read]; every PDF reader [judgement] | "Where was this term defined?" is a daily question in technical books. | pdf.js includes a find controller, but we use our own viewer, so more likely our own search over page text, with results in `CommandPalette.tsx`. | M |
| 6 | **Hint first.** A switch in Ask AI: it asks what you think, gives a hint, then the answer. | [NotebookLM](https://blog.google/technology/google-labs/notebooklm-student-features/) Learning Guide [read] | The study by Bastani et al. in section 4. | A second instruction text in the AI prompt and a toggle in `AskAIPanel.tsx`. | S |
| 7 | **One Arabic word per term.** A glossary for each book, so "thread" is always translated the same way. | [judgement] | Technical Arabic has several translations for one term. Mixed ones confuse. | Saved words already hold a translation and a book. Add the book's saved terms to the AI prompt. No new table. | S |
| 8 | **Save phrases as well as words** ("race condition", "carry out"). | [Language Reactor](https://www.languagereactor.com) PhrasePump [read] | Technical English is full of fixed phrases. | Check first how a two-word selection behaves in `selectionContext.ts`, `blankWord.ts` and `findMatches`. Matching a phrase on the page is the work. | M |
| 9 | **Keep the Ask AI conversation**, or save one answer as a note. | [Recall](https://www.producthunt.com/products/recall-6/reviews) [read] keeps what you save | You already paid for that answer. Today it disappears. | One table keyed by book and page; load it in `AskAIPanel.tsx`. | S-M |

### Stage 3: after a page or a chapter

| # | Idea | Seen in | Why it helps | How it fits our files | Size |
| --- | --- | --- | --- | --- | --- |
| 10 | **Chapter check-up.** Five questions at the end of a chapter. Each links to its page. Wrong ones come back later. | [NotebookLM](https://blog.google/technology/google-labs/notebooklm-student-features/), [RemNote](https://www.remnote.com) [read]; [Dimensional](https://www.producthunt.com/products/dimensional-a-pdf-reader-with-abilities) [read] does page quizzes | Self-testing is the best supported technique. | Extend the quiz tool in `aiTools.ts` from one question to a list. Store the results. `OutlineSidebar.tsx` already knows where chapters end. | M |
| 11 | **Explain it in your own words.** You write 2-3 sentences, in English or Arabic. The AI says what is right, missing or wrong. | [RemNote](https://www.remnote.com) grades answers with AI [read] | Explaining to yourself shows what you did not understand. Dunlosky calls it promising. | A new tool in `aiTools.ts` with the page text and your answer. | M |

### Stage 4: remembering

| # | Idea | Seen in | Why it helps | How it fits our files | Size |
| --- | --- | --- | --- | --- | --- |
| 12 | **Review with a schedule.** After you see the word, press *Again* or *Good*. The app decides the next date. | [Anki](https://docs.ankiweb.net/background.html), [Migaku](https://migaku.com), [Vocabuo](https://www.producthunt.com/products/vocabuo-the-vocabulary-app), [Wordy](https://www.producthunt.com/products/wordy-81fc3d1c-40c1-42d1-9a07-6c2a80ffb302) [read] | Section 4, rows 1 and 2. | See section 8. | M |
| 13 | **Arabic to English, and typing.** Show the Arabic meaning, you produce the English word. Typing stays optional. | [judgement]. The maker of [Vocabuo](https://www.producthunt.com/products/vocabuo-the-vocabulary-app) removed typing because it is slow [read]. | Producing a word is harder than recognising it. We found no study that shows *typing* itself is better. | Another card face in `TodaysReview`; accept any form with `lemmatizer.ts`. | S |
| 14 | **Turn a sentence into a card.** Choose a sentence, hide the key term. | [Readwise Mastery](https://docs.readwise.io/readwise/guides/mastery) [read] | Remembers *ideas* from the book, not only words. | Same blanking as `blankWord.ts`. Best after 4 and 12. | M |
| 15 | **Listening card.** Hear the sentence, then recognise the word. | [Vocabuo](https://www.producthunt.com/products/vocabuo-the-vocabulary-app) puts audio on cards [read] | A reader often knows a word by eye only. | The local Kokoro voice exists and its audio is cached. | S |
| 16 | **A small daily limit and a kind return.** At most 20 a day. After a week away, show the most urgent 20, never "312 due". | [judgement], from the complaints in section 5 | People stop when the pile grows. | A `LIMIT` in the due-words query. | S |
| 17 | **Connect review and margin notes.** *Good* several times makes the margin note fade. *Again* brings it back. | Our own idea [judgement] | One honest answer to "do I know this word?" instead of two. | `hashiya.ts` reads the review state as well as `seenCount`. | S |
| 18 | **Better Anki export.** A column with the blank sentence, and tags for the book. | [Readwise](https://readwise.io/read) lets you take all your data out [read] | Some learners will stay with Anki. | `electron/export/exporter.ts` plus `src/blankWord.ts`. | S |

### Stage 5: using the language

| # | Idea | Seen in | Why it helps | How it fits our files | Size |
| --- | --- | --- | --- | --- | --- |
| 19 | **Write one sentence with the word.** The AI corrects it and explains in one line. | [judgement] | The step from "I understand it" to "I can use it". Useful for documents and messages at work. | A new tool in `aiTools.ts`; a button after a *Good* answer. | M |
| 20 | **Summarise a chapter in English**, with corrections to the language *and* the content. | Joins 11 and 19 [judgement] | Practises understanding and writing together. | Reuse tool 11 with one more field. | S after 11 |
| 21 | **Say it and compare.** Record yourself, then play your voice after the model voice. | [judgement] | You notice the difference yourself. | Browser recording, plus a microphone permission in `main.ts`. | M |
| 22 | **Automatic pronunciation score.** | [judgement] | Exact feedback. | Needs a speech model. A wrong score teaches wrong things. | L |

### Stage 6: progress, motivation and trust

| # | Idea | Seen in | Why it helps | How it fits our files | Size |
| --- | --- | --- | --- | --- | --- |
| 23 | **A weekly progress view.** Words you now know, reviews done, pages read. | [LingQ](https://www.lingq.com/en/) [read] tracks vocabulary growth | Shows learning, not minutes. | Needs the review history from 12. A small block on `WelcomeScreen.tsx`. | S-M |
| 24 | **A gentle goal.** "3 days this week", with no broken streak. | [LelaAI](https://www.producthunt.com/products/lelaai-learn-languages-naturally) and [Vocabuo](https://www.producthunt.com/products/vocabuo-the-vocabulary-app) advertise having *no* streaks or XP [read] | Habit without guilt. | A count over the review history. | S |
| 25 | **Backup and restore.** One button to copy the database, one to bring it back. | [Readwise](https://readwise.io/read) full export [read] | Months of review history become valuable. Losing them would hurt most. | SQLite can write a clean copy (`VACUUM INTO`); a file dialog in `main.ts`. | S |
| 26 | **Export notes as Markdown**, per book. | [Readwise](https://readwise.io/read) [read] | Your notes should outlive the app. | A third format in `exporter.ts`. | S after 4 or 9 |

---

## 7. The shortlist, in order

All eight have a first version now.

The order comes from: value for the learner, then size, then what depends on what.

| Order | Build | Ideas | Size | Why now |
| --- | --- | --- | --- | --- |
| **1** | Review with a schedule and a daily limit | 12, 16 | M | Biggest gap, best evidence, most parts exist. |
| **2** | Backup and restore | 25 | S | Protects the history that step 1 creates. |
| **3** | Hint first in Ask AI | 6 | S | Small change. Lowers the risk that AI does the thinking for you. |
| **4** | Chapter check-up, with stored results | 10 | M | Moves from words to *understanding the book*. |
| **5** | Words to know before this chapter | 1 | M | The most original idea here for technical books. |
| **6** | Search inside the book | 5 | M | A basic need for a technical reader. |
| **7** | Write one sentence with the word | 19 | M | The first step into real use. |
| **8** | Weekly progress view | 23, 24 | S-M | Honest only after step 1 has data. |

Small extras that fit well right after step 1: Arabic to English (13), listening card (15), margin
notes that follow the review (17).

Highlights (4) are popular, but they are **not** on the shortlist. They are large, and the research
says they do little alone. Build them when you miss them while reading.

---

## 8. The recommended first build

**Review with a schedule.** Here is a small version.

**What you see**

1. The home page says "12 words to review", not the newest 10.
2. A sentence from your book appears with a blank. You try to remember.
3. You press Space to see the word and its Arabic meaning.
4. You press `1` for *Again* or `2` for *Good*. The next word comes.
5. At the end: "Done. 8 words tomorrow." Then the app leaves you alone.

**What changes in the code**

| File | Change |
| --- | --- |
| `src/shared/types.ts` | Add the review fields to `SavedWord`, for example `dueAt` and `intervalDays`. |
| `electron/vocab/sqliteWordRepository.ts` | Add the columns the way `seen_count` was added (check `PRAGMA table_info`, then `ALTER TABLE`). |
| a small new file with one function | `(state, answer, now) -> new state`. No database, no React, so it is easy to test. |
| `TodaysReview` in `src/components/WelcomeScreen.tsx` | Choose the words that are due. Add the two buttons. Save with the existing `updateWord` call. |
| `sqliteWordRepository.ts` again, plus one new IPC call | A small `reviews` table: word, date, answer. It is cheap now and impossible to rebuild later. |
| `tests/` | One test for the schedule function. |

**Three traps**

- **Undo can erase progress.** `save` is an `INSERT OR REPLACE` that names every column. If the new
  columns are missing there, deleting a word and pressing Undo loses its schedule. `update` also has
  its own list of columns.
- **The same word can be saved many times.** Review it once. `buildEntries` in `hashiya.ts` already
  merges repeated saves; use the same rule.
- **Some words cannot be blanked.** `blankWord.ts` returns null when the word is not in its sentence.
  Show the word and ask for its meaning. Otherwise those words are never reviewed.

**Which algorithm?** Two honest choices:

| Choice | For | Against |
| --- | --- | --- |
| **A simple rule:** *Good* waits 1, 3, 7, 16, 35, then 90 days. *Again* goes back to 1. | About ten lines, no new package, easy to explain. | Treats easy and hard words the same. |
| **FSRS**, with the [`ts-fsrs`](https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.1/README.md) package [read] | Learns how hard each word is. Used by Anki; [needs fewer reviews than the older method](https://domenic.me/fsrs/) for the same memory [read]. | A new package and more fields to store. |

**Start with the simple rule.** With a few hundred words the difference is small [judgement], and the
meta-analysis in section 4 found equal and growing gaps equivalent. Because you store each answer with
its date, you can change to FSRS later without losing anything. That history also feeds ideas 23 and 24.

**How to know it works:** after a month, look at the share of *Good* answers on words that waited more
than 7 days. If it is far below 80-90%, the gaps are too long.

---

## 9. What to skip, and why

| Skip | Why |
| --- | --- |
| Points, levels, leaderboards, strict streaks | They reward opening the app, not learning. Two makers of similar apps advertise *not* having them. |
| A built-in library of articles or stories | You already have your books. LingQ and Lingofable do this full time. |
| AI podcasts from a chapter | NotebookLM does it well. Listening passively is not the gap here. |
| Automatic cards for every new word | Hundreds of cards you did not choose become the "pointless chore" of section 5. |
| A full note system with linked pages | RemNote's reviews show the price: complexity. Export to Markdown instead. |
| Accounts, cloud sync, a phone app | A second product to maintain, and your books leave your computer. Backup covers the real risk. Think again if you want to review on a phone; until then, Anki export does that. |
| Automatic pronunciation score (22) | Large, and a wrong score does harm. Idea 21 gives most of the value. |
| Book difficulty (3), for now | Wrong until the app knows your vocabulary. |

---

## 10. Sources and gaps

**Opened, full text:** [Lingofable](https://www.producthunt.com/products/lingofable),
[Vocabuo](https://www.producthunt.com/products/vocabuo-the-vocabulary-app),
[LelaAI](https://www.producthunt.com/products/lelaai-learn-languages-naturally),
[ts-fsrs README](https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.1/README.md). Part of the
[Hacker News thread](https://news.ycombinator.com/item?id=44022225) was read, not all 43 comments.

**Opened, abstract only:** [Kim and Webb](https://eld.bl.uk/catalog/100152978253_0x000001),
[Candry et al.](https://eld.bl.uk/catalog/100104264719_0x000001),
[Bastani et al.](https://ideas.repec.org/a/nas/journl/v122y2025pe2422633122.html).

**Opened, read as a machine-made summary:** [Readwise Reader](https://readwise.io/read),
[Readwise Mastery](https://docs.readwise.io/readwise/guides/mastery), [Migaku](https://migaku.com),
[LingQ](https://www.lingq.com/en/), [RemNote](https://www.remnote.com) and its
[reviews](https://www.producthunt.com/products/remnote/reviews),
[Recall reviews](https://www.producthunt.com/products/recall-6/reviews),
[Dimensional](https://www.producthunt.com/products/dimensional-a-pdf-reader-with-abilities),
[Wordy](https://www.producthunt.com/products/wordy-81fc3d1c-40c1-42d1-9a07-6c2a80ffb302),
[NotebookLM](https://blog.google/technology/google-labs/notebooklm-student-features/),
[Language Reactor](https://www.languagereactor.com), [Readlang](https://readlang.com) and its
[forum](https://forum.readlang.com/t/anyone-here-use-used-lingq-or-any-other-alternatives/123),
[AlternativeTo on LingQ](https://alternativeto.net/software/lingqcom/),
[Anki manual](https://docs.ankiweb.net/background.html), [FSRS explained](https://domenic.me/fsrs/),
[Dunlosky](https://www.aft.org/ae/fall2013/dunlosky),
[glossing meta-analysis](https://www.cambridge.org/core/product/38124150D59DF3039EE1FF5AE88FE922).

**Could not be read:**

| Page | Reason |
| --- | --- |
| [A Reddit thread by former LingQ users](https://www.reddit.com/r/languagelearning/comments/1jmltj2/exlingq_users_built_a_better_app) | The reading tool does not support Reddit. |
| `help.readlang.com` | The address does not exist (our guess, not a link we found). |

**What is weak in this research**

- **No Reddit discussion was read.** The complaints come from one Hacker News thread, one product
  forum and a few review pages.
- **G2 gave almost nothing:** one review of RemNote, seen in search results only.
- **No product was installed or used.** Everything comes from pages about the products.
- **No study here is about Arabic speakers reading technical English.** We apply general findings.
- **We found no complaints about Migaku.** That is a gap in the search, not proof of quality.

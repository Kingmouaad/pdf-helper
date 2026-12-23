# Docs: start here, and the learning plan

This page does two jobs. It tells you what each document is for. Then it gives the plan for making the
app better at **learning**, in the order we should build it. **A first version of
every step is now in the app** (branch `main`): see [What is built](#what-is-built). The plan below was
written before that, so its "Problem" parts describe the older app. Written in December 2026.

Contents

1. [The documents in this folder](#1-the-documents-in-this-folder)
2. [The short answer](#2-the-short-answer)
3. [What the new research found](#3-what-the-new-research-found)
4. [What changes in our ideas](#4-what-changes-in-our-ideas)
5. [The implementation plan](#5-the-implementation-plan)
6. [What to skip](#6-what-to-skip)
7. [Gaps: what we could not read or check](#7-gaps-what-we-could-not-read-or-check)

---

## 1. The documents in this folder

| Document | What it is for |
| --- | --- |
| **README.md** (this page) | The index, the newest research and the step-by-step learning plan. |
| [FEATURE_IDEAS.md](FEATURE_IDEAS.md) | 26 feature ideas with evidence, a first shortlist and what to avoid. |
| [ROADMAP.md](ROADMAP.md) | Everything that is not about learning: speed, tabs, library page, packaging. |
| [PROJECT_GUIDE.md](PROJECT_GUIDE.md) | How the code is organised and why. Read it before you change code. |
| [DESKTOP_APPS.md](DESKTOP_APPS.md) | How desktop apps work, explained from zero with this app: processes, security, installer, updates. |
| `screenshots/` | Pictures used by the main README. |

---

## What is built

To try it without touching your real words:

```bash
npm run try
```

`npm run try` works on a **copy** of your words, in `%APPDATA%/pdf-vocab-reader-experiment`. Your real words
do not change. `npm start` and `npm run dev` still use the real ones. Delete the copy to start again.
API keys are not copied.

| Feature | Where | Differences from the plan below |
| --- | --- | --- |
| Daily review | Home page | None. |
| Backup and restore | Vocabulary drawer | After a restore the window reloads. The app does not restart. |
| Better cards | Home page | None. |
| Hint first | Switch in Ask AI | Only for questions you type and the three ready questions. |
| Key words | Contents list, under the current chapter | The common-word list is our own (about 1,000 words), not the NGSL. So some easy words appear. |
| Check this chapter | Contents list, or `Ctrl+K` | You can start it on any page of the chapter, not only the last one. |
| Search in the book | `Ctrl+F` (`Esc` removes the marks) | From the shortlist in FEATURE_IDEAS.md. |
| Write your own sentence | Review card, after you see the word | From the same shortlist. Needs an AI provider. |
| Weekly line | Home page, after your first answer | Also says on how many days you reviewed. |
| Better quizzes | *Quiz me* in Ask AI, and the chapter check | Not in the plan. Four options, feedback for a wrong choice, a checked quote from the page, *Another question* and *Harder*. |
| Real diagrams | *Draw it* in Ask AI | Not in the plan. Flow, cycle, comparison, tree or list; click a part to have it explained. |
| Ask about your library | The round AI button on the home page | Not in the plan. Knows the names, chapter titles and first pages of all your books. |

Use it for two weeks before you change the limits (20 cards, 5 new words, the waiting days). They are at
the top of `src/review.ts`.

---

## 2. The short answer

**Build a small daily review that remembers your answers.** Keep it to a few minutes. Then use the same
memory to improve the margin notes, prepare you for the next chapter and show real progress.

Three ideas guide the plan:

1. **Time is the limit, not the number of words.** With 20 reviews a day, you can learn only about 1 to 3
   new words a day in the long run ([our calculation](#our-own-calculation)). So the app must help you choose.
2. **One good try per word per day is enough.** Repeating a word five times in one sitting costs time.
3. **Ordinary English matters as much as technical terms**, at least for one group of Arab students.

```
 Phase 1        2           3              4            5               6             7
 review  ->  backup  ->  better cards -> hint first -> chapter words -> chapter check -> progress
   M           S            S              S            M               M             S
```

Sizes: **S** = one or two files. **M** = several files, or a database change. **L** = a new subsystem.

---

## 3. What the new research found

| Mark | Meaning |
| --- | --- |
| **[read]** | The page was opened. For most web pages we got a machine-made summary, not every word. |
| **[thread]** | A Reddit post and its first comments, read as text through a data service (Firecrawl). |
| **[snippet]** | Only seen in search results. The page was not opened. |
| **[judgement]** | Our own opinion or calculation. |

Product pages are advertising, and Reddit comments are opinions. Use both as hints, not as proof.

### Studies

| Finding | Source | What it means for us |
| --- | --- | --- |
| 98 Japanese learners recalled words 1, 3, 5 or 7 times in one session. More tries gave better scores. But when study time was counted, **one try gave the largest gain**. | [Nakata, repeated practice](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/does-repeated-practice-make-perfect-the-effects-of-withinsession-repeated-retrieval-on-second-language-vocabulary-learning/F14BA8A576CD2563D14CEA46E35D842E) [read, abstract] | Ask each word once a day, not five times. |
| Medical students in Oman marked the words they did not know in English science questions. Those from Arabic-language schools had **about equal difficulty with general and scientific words**. Some gaps remained after three years. | [Heming and Nandagopal 2012](https://manuscript.isc.ac/Inventory/10/2592376.htm) [read, abstract] | Do not help only with technical terms. |
| In 1.3 million words of Saudi engineering dissertations, 930 technical words covered about 20% of the text. **61% of them were very common English words** with a technical use. 856 fixed phrases were also found. | [Alanazi, PhD thesis](https://repository.nottingham.ac.uk/lucky-search?index=eprints-id&value=82676) [read, abstract] | A filter that hides common words also hides many technical ones. Phrases matter. |
| 106 Arab students: a general and a computer science word test together explained 16.1% of the difference in their course grades. | [CercleS 2022](https://www.degruyterbrill.com/document/doi/10.1515/cercles-2022-2038/html) [snippet] | Vocabulary helps with the subject too. It is not the only thing. |
| Three English textbooks for engineers: about 83% everyday words, 8% academic, 8% engineering. The author recommends teaching key terms first. (Thai university.) | [AWEJ 2026](https://awej.org/analyzing-vocabulary-in-an-esp-engineering-textbook-a-corpus-based-linguistic-approach/) [read, abstract] | Supports "words before the chapter". |
| Questions before reading help with **the questioned parts** (effect 0.54), and almost not with the rest. | [St. Hilaire et al. 2024](https://doi.org/10.3758/s13423-023-02353-8) [snippet] | Not useful for a whole chapter. Lower priority. |
| Arabic readers may give less attention to English vowels. Later eye-tracking work did **not** confirm it. | [Alhazmi et al.](https://cronfa.swansea.ac.uk/Record/cronfa50403/Details) [snippet] | The evidence is mixed. Do not build a feature on it. |

### What learners say

| Topic | What we saw | Lesson |
| --- | --- | --- |
| Big piles | Someone with 10 minutes a day needed months to clear most of 1,600 late cards, and was sick of it. Others advised pausing the hardest words and adding no new ones. [thread](https://www.reddit.com/r/ChineseLanguage/comments/1ynyi7v/) | A daily limit. Late words come before new ones. |
| How many new words? | Answers go from 2 to 50 a day. The most useful advice: fix the **total** cards per day, and let new words fill what is left. [thread](https://www.reddit.com/r/languagelearning/comments/1rnwpnr/) | This is our rule in phase 1. |
| Knowing the card, not the word | A learner feels they recognise the look of the card. A top answer: practise in the way you want to perform. [thread](https://www.reddit.com/r/Anki/comments/1xpx7yh/) | Change the sentence and the direction (phase 3). |
| Preparing a book | A reader made a script to list a novel's unknown words: 4,000. About half appeared once. Commenters said this kills the joy, and that words need their context. [thread](https://www.reddit.com/r/languagelearning/comments/1vkg7qv/) | At most 10 words, one chapter at a time, always with a sentence. |
| The same wish | Under a post by former LingQ users, one person asks for exactly this: unknown words, per chapter, before reading. [thread](https://www.reddit.com/r/languagelearning/comments/1jmltj2/exlingq_users_built_a_better_app) | A real need, but only a few votes. |
| Caps can hide a problem | On the Anki forum, people warn that a cap below the real need only hides the late cards. [snippet](https://forums.ankiweb.net/t/many-more-reviews-than-expected-with-new-card-settings/62292) | New words must slow down when reviews are late. |

### Migaku: the missing complaints

FEATURE_IDEAS.md found none. They exist:

- **Trust in automatic answers.** Users report wrong readings and wrong translations
  ([Reddit](https://www.reddit.com/r/ImmerseWithMigaku/comments/1qlr41q/) [thread],
  [WaniKani forum](https://community.wanikani.com/t/is-migaku-misleading-users/69129) [read]). Other
  users answer that every such tool makes these mistakes.
- **Only recognition, no recall.** A trial user wanted cards that ask for the foreign word. The team
  answered that they are generally against such cards
  ([Reddit](https://www.reddit.com/r/ImmerseWithMigaku/comments/1qz135b/) [thread]).
- **Support, bugs and price.** 3.3 out of 5 on [Trustpilot](https://ca.trustpilot.com/review/migaku.com)
  [read], but from only 7 reviews.

### New products (not in FEATURE_IDEAS.md)

All were opened on Product Hunt [read]. None had written reviews, so we know what they *offer*, not
whether it works.

| Product | What it does | What we learn |
| --- | --- | --- |
| [Capecho](https://www.producthunt.com/products/capecho?launch=capecho) (2026) | Saves a word with its sentence from any screen, then schedules review. | Very close to our idea. The review always shows your own sentence. We have that already. |
| [Verduni](https://www.producthunt.com/products/verduni) (2026) | Tap a word in a PDF or e-book to translate it. No Arabic in its list. | "Tap to translate" is now normal. Remembering and Arabic notes are our difference. |
| [BrainLoom](https://www.producthunt.com/products/brainloom) (2026) | PDF highlights become cards linked to the page. Runs on your computer, with local AI. | "Local first" is a selling point. We already have it. |
| [LexiForge](https://www.producthunt.com/products/lexiforge) (2025) | Makes cards from words you look up, also from Kindle. | The maker built it because making cards by hand was tiring. |

**G2:** its pages refused our reader. In search results, Quizlet users complain most about paid features,
and [RemNote](https://www.g2.com/products/remnote/reviews) has one review, about a slow phone app
[snippet].

### Our own calculation

We simulated one year: 20 cards a day, late words first, at most 5 new words a day, and the waiting times
of phase 1 (1, 3, 7, 16, 35, 90 days). [judgement: a simple model, not real users]

| Answers that are wrong | New words per day, on average over the year | Words started in the year |
| --- | --- | --- |
| 0% | 2.6 | 950 |
| 10% | 1.8 | 672 |
| 20% | 1.2 | 440 |

If you save 10 words a day, most will wait for a long time. That is why **choosing** matters.

---

## 4. What changes in our ideas

The numbers are the idea numbers in [FEATURE_IDEAS.md](FEATURE_IDEAS.md#6-all-the-suggestions-by-stage).

**We agree** on review first (12, 16), backup second (25), hint first early (6), and starting with the
simple rule instead of FSRS (a smarter algorithm that learns how hard each word is).

**We disagree, or the code says something different:**

| FEATURE_IDEAS.md says | We now say | Why |
| --- | --- | --- |
| Add `dueAt` and `intervalDays` to `saved_words`, plus a `reviews` table. | **Only the `reviews` table.** Calculate the next date from the answers. | One word can have many rows in `saved_words`. A date on each row can disagree. With no new columns, old data does not change, and Undo cannot erase a schedule. |
| After a break, show the most urgent 20. | Show the words that are **least late for their waiting time** first. | A word 3 days late after a 90-day wait is probably still in your head: a quick win. Learners disagree on the best order [judgement], so keep it in one line of code. |
| At most 20 a day. | Also: **new words only fill what is left**, at most 5. | Without this rule the pile still grows. |
| Phrases (8) are a medium job: "matching a phrase on the page is the work". | **Mostly built.** `findMatches` and `blankWord` already handle phrases, and both have tests. | Only check it in the real app. |
| Words before a chapter (1): hide common English. | Do it, but **say clearly what it misses**. | 61% of the technical words in the thesis are common words. |
| Chapter words come after the chapter check. | **Before it.** | More evidence for our reader, and it needs no AI. |
| Questions before reading (2): a small, possible extra. | **Not now.** | They help mostly with the questions themselves. |
| Arabic to English (13) is a separate card. | **Add the Arabic meaning to the blank card** in phase 1. | Today many words could fit the blank. The meaning makes the question fair. |
| `OutlineSidebar.tsx` knows where chapters end. | It receives this. `chapterSpans` in `src/pdf/viewerUtils.ts` calculates it. | Use that function. |

**New small ideas:** show a different sentence when a word was saved twice, and give a rest to a word you
keep missing. Both are in phase 3.

---

## 5. The implementation plan

Rules for every phase: finish and use one phase before the next. No new npm package is needed. Run
`npm test` and `npm run build` after each step. Style new parts with Tailwind classes, and reuse the
shared ones in `src/components/ui.ts` (see [PROJECT_GUIDE.md](PROJECT_GUIDE.md#styling-with-tailwind)).

### Phase 1. A daily review that remembers (M)

**Problem.** `TodaysReview` shows the 10 newest words and forgets every answer. **Why first:** phases 2, 3
and 7 depend on this history, and lost history cannot be rebuilt.

**What you see**
1. The home page says "12 words today".
2. Your sentence appears with a blank and the Arabic meaning. You try to say the word.
3. `Space` shows the word. Then `1` = *Again*, `2` = *Good*.
4. At the end: "Done for today. 8 words tomorrow." It does not start again from the first card.

**The rules**
- *Good* waits 1, 3, 7, 16, 35, then 90 days. *Again* means tomorrow, and starts the row again.
- At most 20 words a day. Late words first. New words fill the rest, at most 5.
- A new word starts the day **after** you save it.
- A word with no answers yet and `seenCount` 9 or more is not added. You marked it as known, or read
  past it many times.

**Data: one new table**

```sql
CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY,
  word_key    TEXT NOT NULL,     -- same key as buildEntries: trimmed, lower case
  grade       TEXT NOT NULL CHECK (grade IN ('again', 'good')),
  reviewed_at TEXT NOT NULL,     -- ISO time
  seconds     INTEGER            -- time on the card, at most 60
);
```

**Files**

| File | Change |
| --- | --- |
| `src/review.ts` (new) | Pure functions, no React and no database: `wordState(answers)` gives the row of *Good* answers and the next date; `pickToday(entries, reviews, today)` gives today's list. |
| `src/shared/types.ts` | `ReviewEvent`; `addReview` and `listReviews` in `PdfReaderAPI`. |
| `electron/vocab/sqliteWordRepository.ts` | The table in `initSchema`; methods `addReview` and `listReviews`. The `WordRepository` interface stays the same, because the exporter does not need them. |
| `electron/main.ts`, `electron/preload.ts` | IPC calls `review:add` and `review:list`. Check the input in `main`: known grade, text key of normal length. |
| `src/components/WelcomeScreen.tsx` | `TodaysReview` uses `buildEntries`, `pickToday` and two buttons. |

**Steps**
1. Write `src/review.ts` and `tests/review.test.ts`.
2. Add the table and the two methods. Extend `tests/wordRepository.test.ts`.
3. Add the types and the two IPC calls.
4. Change `TodaysReview`: load reviews, choose the list **once** when the review starts, save each answer.
5. Add the end message, and the Arabic meaning under the blank.
6. If `blankWord` returns null, show the word and ask for its meaning.

**Tests.** The row 1-3-7-16-35-90; *Again* goes back to tomorrow; the limit counts answers already given
today; new words do not push out late ones; two saves of one word give one card; a change of clock (summer
time) does not move a date; an old database opens and keeps its rows.

**Risks**
- **Existing users have many saved words.** All look "new". The limit of 5 protects them. Show the
  number for today, never "312 waiting".
- **`Space` on a focused button.** After a click on *Good*, the button has focus, and the key handler
  ignores `Space` there. Move the focus to the new card.
- **The list changes while you review.** `words-changed` reloads the words. The chosen list must not move.
- **Two meanings of one word** share one key, as in the margin notes today. Accept this for now.
- **A failed save.** Show it and keep the card. Do not go to the next word.

**It worked if**, after a month, 80-90% of answers after a wait of 7 days or more are *Good*, and a normal
day takes under five minutes. If *Good* is far lower, shorten the waits. [judgement]

### Phase 2. Backup and restore (S)

**Problem.** The review history now has value, and it lives in one file on one computer.

**What you see.** In the vocabulary drawer: *Back up* and *Restore*. Restore says which file will replace
your words, and asks first.

**Files.** `sqliteWordRepository.ts` (`backupTo(path)`), `main.ts` (file dialogs, `vocab:backup` and
`vocab:restore`), `preload.ts`, `types.ts`, `VocabularyDrawer.tsx`.

**Steps**
1. Backup: `VACUUM INTO ?` writes a clean copy. We tried this statement in our Electron (41.10.7) and it
   works. It refuses to write over an existing file, so write to a temporary name first, then rename.
2. Restore, in this order:
   - Open the chosen file as read-only. Run `PRAGMA integrity_check`. Check that `saved_words` exists.
   - Save a safety copy of today's database next to it.
   - Close the database, replace the file, and delete the old `-wal` and `-shm` files.
   - Restart the app.
3. Say what is **not** inside: PDF files, reading positions, AI settings and API keys.

**Tests.** Back up, change a word, restore, and the old word is back; a random file is refused and nothing
changes; a backup from before phase 1 (no `reviews` table) opens.

**Risk.** Restore is the most dangerous action in this plan. The safety copy is not optional.

**It worked if** you can restore on a second computer and see the same words due.

### Phase 3. Better cards, and one answer about each word (S)

**Problem.** You can learn the look of a card and not the word. Also, the margin notes and the review can
disagree: one says "known", the other says "forgotten".

**What you see**
- Cards change direction. One time you find the English word. The next time you see the word in its
  sentence and remember the meaning. The second one is what reading needs.
- *Again* brings the margin note back. Four *Good* answers in a row make it disappear.
- After four *Again* in a row: "This word is hard. Try a better note." It rests for 35 days, not 1.

**Files.** `src/review.ts`, `WelcomeScreen.tsx`, `tests/review.test.ts`. No database change.

**Steps**
1. Even number of past answers: blank card. Odd: meaning card.
2. Choose the sentence by the same count, from the rows in `entry.ids`.
3. Margin notes: after an answer, call the existing `updateWord` for every id in `entry.ids`. Use
   `seenCount: 0` for *Again*, and `KNOWN_SEEN` for the fourth *Good* in a row. `hashiya.ts` does not change.
4. In `wordState`, four *Again* in a row wait 35 days. Test it.

**Risk.** Step 3 writes over `seenCount`. That is right, because a real answer is better than a guess from
reading. Do not also change `entry.seen` in memory: `PdfViewer.tsx` adds 1 to it and saves it.

**It worked if** the two directions have similar results. If the meaning card is much weaker, show it more.

### Phase 4. Hint first in Ask AI (S)

**Problem.** An AI that always gives the answer can do the thinking for you. See the Bastani study in
[FEATURE_IDEAS.md](FEATURE_IDEAS.md#4-what-the-research-says-about-learning). **Why here:** it is small and
independent, so you can move it.

**What you see.** A switch, *Hint first*. The AI asks what you think, or gives one hint. *Show the answer*
is always one click away.

**Files.** `ChatRequest` in `types.ts` (`hintFirst?: boolean`), `buildChatMessages` in
`electron/ai/openaiCompatibleProvider.ts` (both provider classes use it), `AskAIPanel.tsx`,
`tests/aiProvider.test.ts`. No new IPC call.

**Steps**
1. In `buildChatMessages`, when the flag is on, **replace** the rule that says "start with a one-line
   summary". Two opposite rules confuse a small model.
2. Add the switch. Remember it in `localStorage`, like *read aloud*.
3. *Show the answer* sends a normal message with the flag off.

**Test.** The prompt has the hint rule when the flag is on, and is unchanged when it is off.

**Risk.** Small local models may ignore the rule. Try it with the model you really use. Keep the switch
off by default: a reader with a quick question should not have to fight the app.

**It worked if** you leave the switch on after two weeks.

### Phase 5. Ten words before the chapter (M)

**Problem.** You stop too often on the same unknown words. **Why here:** the review can now take care of
the words you choose, and the daily limit protects you.

**What you see.** In the contents list, the current chapter has a button *Key words*. It shows at most 10
words, each with its count and one sentence. For each: *I know it*, or tap to open the normal word popup
and save.

**Data.** One new table, `known_words`: `word_key TEXT PRIMARY KEY`, `marked_at TEXT NOT NULL`.

**A word list, not a package.** We need a list of common English. The
[New General Service List](https://www.newgeneralservicelist.com/new-general-service-list) [read] has 2,809
words, covers about 92% of general English, and is free under CC BY-SA 4.0. Keep the author's name and the
licence next to the file. Check the licence terms before you ship it.

**Files**

| File | Change |
| --- | --- |
| `src/pdf/pageContext.ts` | Move the code that reads one page into `pageText(pdfDoc, page)`, so both features use it. |
| `src/chapterWords.ts` (new) | `rankWords(...)`: count base forms, remove common, saved and known words, return 10. Uses `lemmaMap` from `hashiya.ts`. |
| `src/commonWords.ts` (new) | The word list, loaded only when needed, like the lemmatizer. |
| `sqliteWordRepository.ts`, `main.ts`, `preload.ts`, `types.ts` | The table, and `known:add` and `known:list`. |
| `OutlineSidebar.tsx`, `App.tsx` | The button and the list. A tap builds a `SelectionContext` and calls the existing `setSelection`, so `SelectionPopup` does the rest. |

**Steps**
1. Write `rankWords` with tests, on plain text.
2. Read the chapter's pages one after another. Stop if the book closes. Measure a 60-page chapter.
3. Add the table and the IPC calls.
4. Build the list and the two actions.

**Tests.** "nodes" and "node" count once; saved and known words are missing; a word seen once is not shown;
never more than 10; an empty chapter gives an empty list.

**Risks**
- **Common words with a special meaning** ("thread", "race", "commit") are hidden by the list. Say so in
  the panel. The AI meaning in the popup still helps when you meet them.
- **Names and code** look like words. Skip words that always start with a capital letter, and words with
  digits or `_`. Some noise will stay.
- **Books without an outline, or scanned books.** Hide the button.

**It worked if** you look up fewer words in a prepared chapter than in one of the same length without
preparation. Also watch how many of the 10 you mark as known. If it is most of them, the list is too easy.

### Phase 6. Chapter check (M)

**Problem.** Reviewing words does not show that you understood the chapter.

**What you see.** On the last page of a chapter: *Check this chapter*. Five questions come, one at a time,
each with its page. Next time you check this chapter, the ones you missed come first.

**How, in the smallest way.** Do not write a new AI tool. The `quiz` tool already makes one checked
question from a page and its neighbours. Run it for five pages spread over the chapter. No long prompt, and
the source page is always known.

**Data.** One new table, `quiz_answers`: `id`, `document_path`, `page_number`, `question` (the quiz result
as JSON), `correct` (your first try, 1 or 0) and `answered_at`.

**Files.** `viewerUtils.ts` (`checkPages(span)`), `AskAIPanel.tsx` (its `ask` already accepts a page),
`OutlineSidebar.tsx`, and the usual four for `quiz:save` and `quiz:missed`. `aiTools.ts` does not change.

**Steps**
1. `checkPages`: up to 5 different pages, evenly spread, with tests.
2. Start each question when the reader presses *Next*. Do not start two: `ask` cancels the one before.
   Send no selected text, or every question will be about that selection.
3. Save only the **first** choice. The card lets you try again, and that must not count.
4. Show missed questions first, from the database, with no AI call.

**Tests.** A 2-page chapter gives 2 pages; a missed question returns until its latest answer is right;
broken JSON in a row is skipped, not a crash.

**Risks.** Five AI calls can be slow on a local model, and cost money on a cloud one: show "2 of 5" and
allow *Stop*. The AI can write a bad question: add *Skip this question*, and always link the page.

**It worked if** you go back to a page because of a missed question. That is the learning moment.

### Phase 7. One honest progress line (S)

**Problem.** "Words saved" is not "words learned". **Why last:** it needs weeks of answers.

**What you see.** On the home page: "This week: 41 answers, 9 minutes. 63 words remembered after a week or
more."

**Files.** `src/review.ts` (`weekStats(reviews, today)`), `WelcomeScreen.tsx`, `tests/review.test.ts`.

**Rules.** Count a word only if its latest answer is *Good* **and** came after a wait of 7 days or more. No
streaks and no points. A week with no reading shows nothing, not a zero in red.

**It worked if** the number of remembered words grows while the minutes stay the same.

### After phase 7

| Idea | When |
| --- | --- |
| FSRS (`ts-fsrs`) instead of the fixed waits | When there are about 1,000 answers and easy words clearly come too often. All old answers can be replayed. |
| Search inside the book (5) | Any time. It is a reader need, not a learning need, so it can go in the [ROADMAP](ROADMAP.md) order. |
| Write one sentence with the word (19) | After phase 3, if your goal becomes writing as well as reading. |
| Keep Ask AI answers (9) | When you miss a lost answer more than once a week. |

---

## 6. What to skip

This adds to [section 9 of FEATURE_IDEAS.md](FEATURE_IDEAS.md#9-what-to-skip-and-why).

| Skip | Why |
| --- | --- |
| A word list for the whole book | See the 4,000-word novel. One chapter and 10 words is enough. |
| "Vowel training" for Arabic readers | The research does not agree that the problem exists. |
| Asking a missed word again and again on the same day | Little gain for the time. It comes back tomorrow. |
| Rewriting the text at an easier level, like [VocAdapt](https://www.producthunt.com/products/vocadapt) [read] | A technical book must stay exact. *Simplify* already helps with one passage. |

---

## 7. Gaps: what we could not read or check

- **The Claude browser was not used.** Two Chrome browsers were connected, and only the owner may choose
  one. We used web search, a page reader and Firecrawl instead.
- **Reddit:** 7 threads were opened, some only in part. For many others we saw only the title and the
  first lines. The thread on
  [choosing words to learn](https://www.reddit.com/r/LearnJapanese/comments/1wxokr1/) came back empty.
- **G2 and Springer refused the page reader**, and so did the publisher of the CercleS study. Those rows
  are [snippet].
- **Studies:** we read abstracts, not full papers. The Oman abstract gives no number of students.
- **Still no study** that tests *an app* with Arabic speakers reading technical English. We joined findings
  from students in Oman, Saudi Arabia, Japan and Thailand.
- **No Arabic speaker's own opinion was found** in our Reddit searches. The best source is you: note for
  one week which words stop you, and whether they are technical or ordinary.
- **No product was installed.** Sizes are estimates.
- Limits such as 20 cards, 5 new words, 4 answers and 10 words are our judgement. Phases 1 and 7 give you
  the data to correct them.

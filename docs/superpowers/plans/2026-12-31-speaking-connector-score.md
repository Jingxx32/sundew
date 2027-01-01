# Speaking Score Through the Connector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Speaking practice with Claude ends with an estimated TCF level, a mark out of 20 and a summary, for one Tâche or a full mock exam, saved on Sundew with an optional pronunciation check.

**Architecture:** Claude plays the examiner, then fetches a rating grid from the connector, rates, and saves. Sundew checks the rating and works out the exam mark and NCLC in one pure file. A practice stays one `speaking_sessions` row; a mock exam is a new `tcf_speaking_exams` row with one session per Tâche. The pronunciation check is a separate upload to the existing Azure function.

**Tech Stack:** Next.js 16 App Router, `@modelcontextprotocol/sdk` 1.x, Drizzle on Postgres, zod, Azure Speech (free tier), `node:test` through `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-31-speaking-connector-score-design.md`

## Global Constraints

- No paid call: no Nebius or OpenAI. Azure is on its free tier, 5 audio hours a month; this plan uses about 3 minutes of it.
- `DATABASE_URL` is production. Three steps wait for the user's OK: the migration (Task 2), the test rows (Task 5), the push (Task 5). Run live checks one at a time.
- While test rows exist, the live Speaking page fails for this user: the deployed code knows no Tâche 1. Create, check and delete them in one sitting.
- Exam text never goes into tracked files. Grid lines are in our own words; nothing is copied from FEI.
- Bands, verbatim: 0 below A1, 1 A1, 2–5 A2, 6–9 B1, 10–13 B2, 14–17 C1, 18–20 C2.
- Never export a function that takes a `userId` from a `"use server"` file.
- Read the guide in `node_modules/next/dist/docs/` before writing a route or page. Semantic colour tokens and existing parts only.
- Tests for pure rules only, none for UI or navigation.
- Commit on `main` after each task: plain conventional message, no Claude trailer, staged diff read first. Do not push before Task 5.

## Review Focus

1. **Claude saves an exam twice** (a retry, or a corrected mark): one exam with its Tâches once, latest content. Real run, Task 5.
2. **The user stops after Tâche 2, or says too little in one Tâche:** what was rated is saved; no overall mark, and the pages say so instead of showing 0. Test in Task 1, real run in Task 5.
3. **A very low result** (mark 0, or below NCLC 4): shown as a real result, never as missing or "NCLC null". Test in Task 1.
4. **Level and mark disagree, a Tâche comes twice, or a prompt id belongs to the other Tâche:** refused in words Claude can act on, nothing saved. Real run, Task 2.
5. **A silent recording, one that hits the limit, or Azure failing:** a plain message; the mark stays. Test in Task 4, real run in Task 5.

## Files

| File | Responsibility |
|---|---|
| Create `src/lib/tcf-speaking/rating.ts`, `rating.test.ts` | Pure: levels, bands, exam mark, labels, criteria, grid, rules |
| Modify `src/lib/tcf-speaking/constants.ts`, `practice.ts` | `SpeakingTache`, interview themes, report version 2, input check |
| Modify `src/lib/db/schema.ts`, new `drizzle/0065_*.sql` | `tcf_speaking_exams`, `speaking_sessions.exam_id` |
| Modify `src/lib/tcf-speaking/practice-service.ts`, `connector.ts` | Tâche 1, exams, the four tools |
| Modify `src/lib/vocabulary/connector/server.ts` | One sentence of the server instructions |
| Modify `src/lib/actions/tcf-speaking.ts` | Read a practice, an exam, and the merged recent list |
| Create `src/app/(main)/speaking/_components/practice-result.tsx` | The result page's content, shared by both pages |
| Modify `speaking/practice/[sessionId]/page.tsx`; create `speaking/exams/[examId]/page.tsx` | Load, redirect or 404, render |
| Modify `claude-practice-strip.tsx`, `speaking-recent-card.tsx` | Four buttons; marks in the list |
| Modify `src/lib/speaking/audio.ts`, `audio.test.ts`, `use-wav-recorder.ts` | A limit other than 30 seconds |
| Create `src/app/api/speaking/pronunciation/[sessionId]/route.ts`, `speaking/_components/pronunciation-check.tsx` | Score one recording and show it |
| Modify `src/lib/access/guard-coverage.test.ts` | The new route is members-only |
| Modify `docs/operations/vocabulary-connector.md`, `CLAUDE.md` | How it works now |

---

### Task 1: Rating rules and grid

**Files:** create `rating.ts`, `rating.test.ts`.

**Interfaces, produces:**

```ts
export const SPEAKING_LEVELS = ["below_A1", "A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type SpeakingLevel = (typeof SPEAKING_LEVELS)[number];
export const LEVEL_BANDS: Record<SpeakingLevel, readonly [lowest: number, highest: number]>;
export function levelForMark(mark: number): SpeakingLevel;
export function levelLabel(level: SpeakingLevel): string;          // "Below A1", "B2"
export function examMark(ratings: readonly ({ mark: number } | null)[]): number | null; // rounded average; null unless exactly three are rated
export function nclcLabel(mark: number): string;                   // "NCLC 7", "below NCLC 4"; uses nclcForScore
export function markLabel(mark: number): string;                   // "B2 · 12/20"

export const CRITERIA: readonly { code: CriterionCode; label: string }[]; // Vocabulary, Grammar, Interaction, Structure, Situation
export type CriterionCode = "vocabulary" | "grammar" | "interaction" | "structure" | "situation";
export type CriteriaReview = Record<CriterionCode, { level: SpeakingLevel; comment: string; quote: string }>;
export const SPEAKING_GRID: {
  criteria: Record<CriterionCode, Record<Exclude<SpeakingLevel, "below_A1">, string>>;
  rules: readonly string[];
  marks: Record<SpeakingLevel, string>;                            // from LEVEL_BANDS: "10 to 13"
};
```

- [ ] **Step 1: Write four invented candidates** in `scripts/.tcf-cache/speaking-rating/` (gitignored), before the grid exists, so they do not echo its wording. One invented Tâche 3 question; per candidate a conversation of 200 to 400 words with the same two examiner questions; written for A2, B1, B2 and C1 from general knowledge of the levels. Names `k.md`, `m.md`, `r.md`, `v.md` in shuffled order; the targets go in `targets.json`, which no rater sees.
- [ ] **Step 2: Write the failing tests**

```ts
test("every mark has one level, and the bands leave no gap", () => {
  const levels = Array.from({ length: 21 }, (_, mark) => levelForMark(mark));
  assert.deepEqual(levels, [
    "below_A1", "A1", ...Array(4).fill("A2"), ...Array(4).fill("B1"), ...Array(4).fill("B2"), ...Array(4).fill("C1"), ...Array(3).fill("C2"),
  ]);
});

test("an exam mark is the rounded average, and needs all three Tâches", () => {
  assert.equal(examMark([{ mark: 12 }, { mark: 9 }, { mark: 12 }]), 11);
  assert.equal(examMark([{ mark: 0 }, { mark: 0 }, { mark: 0 }]), 0);
  assert.equal(examMark([{ mark: 12 }, null, { mark: 12 }]), null);
  assert.equal(examMark([{ mark: 12 }, { mark: 9 }]), null);
});

test("low marks read as results", () => {
  assert.equal(nclcLabel(11), "NCLC 7");
  assert.equal(nclcLabel(3), "below NCLC 4");
  assert.equal(markLabel(12), "B2 · 12/20");
  assert.equal(markLabel(0), "Below A1 · 0/20");
});
```

- [ ] **Step 3: Run them:** `npx tsx --test src/lib/tcf-speaking/rating.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement `rating.ts`** with this first wording of the grid:

| | Vocabulary | Grammar | Interaction | Structure | Situation |
|---|---|---|---|---|---|
| A1 | Single words and set phrases about themselves | A few memorised patterns; most sentences are incomplete | Answers simple questions when they are repeated or made easier | Words or phrases side by side | Greets and thanks |
| A2 | Basic everyday words; simple needs get across, with many gaps | Short simple sentences; the same basic errors return, but the meaning is usually clear | Asks and answers simple questions; the examiner keeps the talk going | A list of points joined by et, mais, parce que | Simple politeness; tu and vous sometimes mixed |
| B1 | Enough for familiar topics, with detours; goes wrong when the idea gets complex | Common structures and past, present, future mostly right; errors appear as sentences grow | Starts, keeps up and ends a simple exchange; questions follow a list more than the answers | One clear line with simple links; points are stated more than developed | The right tu or vous and a neutral tone; opens and closes politely |
| B2 | Varied enough to argue without much repetition; a few wrong choices that do not confuse | Good control of complex sentences; errors are occasional and often self-corrected | Leads: builds on answers, reacts, clarifies, deals with an objection | Arguments developed with reasons and examples, varied links, a conclusion | The tone suits the person and purpose throughout; tactful when asking or disagreeing |
| C1 | Wide and precise, with idioms; no visible search for words | Complex structures used freely and almost always right | Reacts at once and to the point; rephrases and steers with ease | Detailed and well built; side points fit in; links hardly show | Adjusts the tone at will: softens, insists, jokes |
| C2 | Exact shades of meaning and natural idiom throughout | Full control, even in long spontaneous sentences | Picks up what is implied and plays on it | Effortless, shaped for the listener from start to finish | Every shade of register, always natural |

Rules, one string each:

```text
Rate the whole conversation by the five criteria first, then each Tâche: the level most criteria show in it, not its best moment. One weak criterion lowers the mark, not the level.
Count only what the user said unaided. Leave out anything said after a hint or a correction, text that sounds recited, and repeats.
Every level needs a quote of the user's own words that shows it. Without one, take the level below.
The text may come from speech recognition. Ignore spelling, punctuation, endings that cannot be heard (mange / mangent) and odd words that sound like the right one ("secours" for "ce cours").
Do not judge pronunciation or fluency. Do not raise a mark to encourage.
The mark lies inside the band of its level: the lowest mark when the level is only just reached, the highest when the next level shows at times.
Interaction in Tâche 1 and 3 is how the user handles your questions; in Tâche 2, how they lead. Without any question to handle, judge how they address the listener.
Too little to rate: fewer than three questions in Tâche 2, or under about 60 words in Tâche 1 or 3. Save that Tâche without a rating. If no Tâche is rated, leave out the criteria.
Tell the user no level or mark before record_speaking_practice has returned it.
```

- [ ] **Step 5: Run the tests again.** Expected: 3 pass.
- [ ] **Step 6: Rating check.** Each of the four conversations goes to three fresh `general-purpose` agents (12 in all, on the user's plan; approved with the spec). The prompt holds `SPEAKING_GRID` as JSON, one conversation and its question, asks for JSON `{ criteria, level, mark, reason }`, and says to use no tools. It names neither target nor file. Pass: every candidate's middle mark is in the target level, no rating is more than one level off, and the three marks of one candidate are at most 2 apart. If it fails, change the grid or rules, not the candidates, and run all 12 again. After two failed rounds, stop and show the user the numbers.
- [ ] **Step 7:** Show the user the 4 × 3 table. `npm run typecheck` passes. Commit: `feat(speaking): add the rating grid for practice with Claude`.

### Task 2: Storage and the four tools

**Files:** modify `constants.ts`, `practice.ts`, `practice-service.ts`, `connector.ts`, `schema.ts`, `vocabulary/connector/server.ts`; generate the migration.

**Interfaces, consumes:** everything Task 1 produces.

**Interfaces, produces:**

```ts
// constants.ts
export type SpeakingTache = 1 | SpeakingBankTache;

// practice.ts: PRACTICE_GOALS gains `1: []` and is keyed by SpeakingTache, as is checkGoals
export type PracticeReview = { criteria: CriteriaReview | null; corrections: PracticeCorrection[]; summary: string };
export type ChatPracticeReport = {
  version: 2; tache: SpeakingTache; met: PracticeGoalCode[]; nextFocus: string;
  rating: { mark: number; reason: string } | null;
  review: PracticeReview | null;                                   // null in an exam, where the exam holds it
};
export type PracticeInput = {
  practiceId: string; kind: "practice" | "exam";
  taches: { tache: SpeakingTache; taskId?: string; met?: PracticeGoalCode[]; nextFocus: string;
            rating?: { level: SpeakingLevel; mark: number; reason: string } }[];
  criteria?: CriteriaReview; corrections: PracticeCorrection[]; summary: string;
};
export const MAX_CORRECTIONS: Record<PracticeInput["kind"], number>; // { practice: 3, exam: 5 }
export function practiceProblem(input: PracticeInput): string | null; // the first refusal that needs no database
export function drawThemes(random?: () => number): string[];          // three different ones of the eight

// practice-service.ts (server-only)
export function loadInterview(userId: string): Promise<{ practiceId: string; themes: string[]; lastFocus: string[] }>;
export function loadExam(userId: string): Promise<{ practiceId: string; themes: string[]; tache2: PracticeTask; tache3: PracticeTask } | null>;
export function savePractice(userId: string, input: PracticeInput): Promise<
  | { saved: true; taches: { tache: SpeakingTache; mark: number | null; missing: PracticeGoalCode[] }[]; examMark: number | null }
  | { saved: false; problem: string }>;

// schema.ts
export const tcfSpeakingExams; // id uuid, user_id, mark integer null, review jsonb not null, created_at timestamptz
// speaking_sessions.exam_id uuid null → tcf_speaking_exams.id, on delete cascade, indexed
```

- [ ] **Step 1: `practice.ts` and `constants.ts`.** Themes, in English (Claude asks in French): family and friends; work or studies; daily routine; tastes and free time; a past event; home and neighbourhood; plans; travel. `practiceProblem` returns, in this order:
  - practice with other than one Tâche: "A practice has exactly one Tâche. Use kind exam for more."
  - repeated Tâche: "Tâche <n> is there twice. Send each Tâche once."
  - Tâche 2 or 3 without `taskId`: "Tâche <n> needs its taskId from get_speaking_task or get_speaking_exam."
  - goals of another Tâche: "These goals do not belong to Tâche <n>: <codes>."
  - mark outside the band: "Tâche <n>: <level> goes from <low> to <high>, not <mark>. Change the level or the mark."
  - ratings without criteria: "Send the five criteria with a rating."
  - too many corrections: "Send at most <max> corrections, the most important ones."
- [ ] **Step 2: Schema.** Add the table and column, type `report`, correct its comment. `npm run db:generate`. Expected: one new file that only creates a table, adds a column, two foreign keys and an index.
- [ ] **Step 3: Service.**
  - `loadInterview`: fresh id, `drawThemes()`, last three `nextFocus` of Tâche 1 (share the query with `loadPracticeTask`).
  - `loadExam`: `loadPracticeTask` for 2 and 3, one fresh id; null if either finds nothing.
  - `savePractice`: `practiceProblem`, then the tasks. Unknown id: "No speaking prompt has this id. Use the taskId you were given." Id of another Tâche: "This taskId belongs to Tâche <n>." Criteria are dropped when nothing is rated.
  - Practice: the upsert as today. Tâche 1 has `promptId` null, so the "same prompt" condition becomes `is not distinct from`; keep it, because it stops a reused id from replacing another prompt's practice.
  - Exam, one transaction: upsert the exam by id (only this user's), delete its sessions, insert one per Tâche with a new id, `examId`, `startedAt` = the exam's `created_at`, `completedAt` = now, `review: null`.
  - No row back in either case: "This practiceId cannot be used. Ask for a new task or exam and save with its practiceId."
- [ ] **Step 4: Tools.** Inputs as in the spec's tables. Texts at most 300 characters, `summary` 600, `mark` an integer 0 to 20, `taches` 1 to 3, `corrections` at most 5. The description of `met` says what each goal takes, because the exam does not mention goals: "Tâche 2: five_questions (on different points), follow_ups (two that build on an answer), open_close. Tâche 3: position, two_arguments (each with a concrete example), objection (one answered, yours or one they raise themselves), closing." Answers:
  - `get_speaking_task` with `tache: 1`: `{ practiceId, themes, lastFocus }`; 2 and 3 as today.
  - `get_speaking_exam` ("Get a speaking mock exam"): `{ practiceId, themes, tache2: { taskId, promptFr }, tache3: { taskId, promptFr } }`. No translation: an exam gives no help.
  - `get_speaking_grid` ("Get the speaking rating grid"): `SPEAKING_GRID`.
  - `record_speaking_practice`: `{ saved, taches: [{ tache, level, mark, goalsMissing }], exam?: { mark, nclc }, link }` with labels, `nclc` from `nclcLabel`; for an exam without a mark, `exam: { mark: null, note: "No overall mark: all three Tâches must be rated." }`. Link `/speaking/practice/<id>` or `/speaking/exams/<id>`.
- [ ] **Step 5: Descriptions.** `get_speaking_task`: keep the paragraphs on Tâche 2, Tâche 3 and help word for word; change these:

```text
[first paragraph] Returns one TCF Canada speaking task from Sundew to practise with you as the examiner: three themes for Tâche 1, or one prompt from the user's bank for Tâche 2 or 3. There is no time limit. If the user did not say which Tâche, ask: 1 (you interview them about themselves), 2 (they question you to get information) or 3 (they defend an opinion). For the whole exam use get_speaking_exam.

[new, before Tâche 2] Tâche 1: ask open questions on the three themes, one at a time, and follow up on the answers. Do not show the themes. Stop after five or six answers. It has no goals.

[last paragraph] Afterwards leave the role. Call get_speaking_grid, rate what they said unaided, and save with record_speaking_practice before you give any feedback. Then write in the user's language, with French examples: the level and mark Sundew returned and what decided them, which goals were met, the corrections, and the one thing to work on next time, with the link. Say that it is an estimate. Last, have them say the weakest part again. Do not judge pronunciation or fluency, because you only see text.
```

`get_speaking_exam`:

```text
Returns a TCF Canada speaking mock exam to run with you as the examiner: three themes for Tâche 1 and one prompt each for Tâche 2 and 3. Use it when the user wants the whole exam; for one Tâche use get_speaking_task. Every new exam needs a new call.

First say in one line how it goes: three parts in a row, no help, the mark at the end. If they speak by voice, suggest push-to-talk, so that a pause does not end their turn. Then speak only French, as vous, and stay the examiner until the end.

Tâche 1: ask open questions on the three themes, one at a time, and follow up on the answers. Do not show the themes. Move on after five or six answers.

Tâche 2: show the prompt and let them prepare until they say they are ready. You are the person the prompt's "je" describes. They open and lead. Answer only what was asked, in one or two sentences, with invented but consistent details; do at most a third of the talking. Use tu or vous as the situation requires. Move on when they close the conversation, or after about ten questions.

Tâche 3: give the question; there is no preparation. Mostly listen, and ask for precision two or three times. It ends when they conclude, or after about 450 words.

Throughout: no hints, no corrections, no remark on how it is going. Interrupt for one reason only, an answer that sounds learned by heart: politely ask for something personal. If they are stuck, ask one easier question, then move on. If an answer is clearly unfinished, say only "Oui, continuez."

When Tâche 3 ends, or the user stops early, leave the role. Call get_speaking_grid, rate each finished Tâche, and save once with record_speaking_practice and kind exam, before you give any feedback. Then write in the user's language: the mark and NCLC Sundew returned, the level of each Tâche and what decided it, the corrections, and one thing to work on, with the link. Say that it is an estimate. Do not judge pronunciation or fluency, because you only see text.
```

`get_speaking_grid`:

```text
Returns the grid for rating a TCF Canada speaking practice or mock exam: five criteria by level, the rules, and the marks of each level. Call it every time, when the role-play is over and before you rate. Do not rate from memory.
```

`record_speaking_practice`:

```text
Saves one finished speaking practice or mock exam to Sundew and returns its marks. Call it as soon as the role-play ends or the user stops early, after get_speaking_grid and before any feedback. Do not call it if they never answered. Saving again with the same practiceId replaces the first save, so practising the same prompt again needs a new practiceId: call get_speaking_task with repeat and words from its title. Report what they showed, not what they meant to do. Corrections: those that block understanding first. Write reasons, comments, summary, why and nextFocus in English; keep quote, said and better in French.
```

  Server instructions, second paragraph: "When the user wants to practise speaking, call get_speaking_task for one Tâche or get_speaking_exam for a full mock exam, and follow its description."
- [ ] **Step 6:** Keep the practice page and `getSpeakingHome` compiling with the smallest change; Task 3 rebuilds them. `npm run typecheck`, `npx eslint src`, `npm test` pass.
- [ ] **Step 7: Gate. Ask the user before the migration.** It adds one empty table and one empty column, changes no row, and the deployed code ignores both. After the yes: `npm run db:init`, then `npm run sample:check`. Until then, the local dev server may fail on pages that read `speaking_sessions`.
- [ ] **Step 8: Run what writes nothing**, with a throwaway `connector-check.tmp.mjs` (gitignored) using the SDK's client and the key from `.env`, never printed, against the dev server on :3000. Show the counts:

| Call | Expected |
|---|---|
| No key; list tools | 401; 8 tools |
| `get_words` | Same shape as before |
| Task for Tâche 1, 10 times | Three different themes each time |
| Exam, 10 times | Tâche 2 and 3 prompts of the right Tâche, no reworded copy |
| Grid | Five criteria of six levels, nine rules, seven bands |
| One call per line of `practiceProblem`, an invented `taskId`, a Tâche 3 `taskId` under Tâche 2, the id of the user's read-aloud session | Each refused with its own text, no SQL |
| Count of `chat_practice` and exam rows before and after | Unchanged |

- [ ] **Step 9:** Commit: `feat(speaking): rate practice with Claude and add a mock exam`.

### Task 3: Result pages and the Speaking page

**Files:** modify `actions/tcf-speaking.ts`, the practice page, the strip, the recent card; create `practice-result.tsx` and the exam page.

**Interfaces, consumes:** Task 1 labels, `ChatPracticeReport`, `PracticeReview`, `tcfSpeakingExams`, `SegmentAssessment` from `@/lib/speech/merge-segments`.

**Interfaces, produces:**

```ts
export type TacheResult = { report: ChatPracticeReport; promptFr: string | null; translationEn: string | null };
export async function getChatPractice(sessionId: string): Promise<
  (TacheResult & { examId: string | null; practisedAt: Date; pronunciation: SegmentAssessment | null }) | null>;
export async function getSpeakingExam(examId: string): Promise<{
  takenAt: Date; mark: number | null; review: PracticeReview; taches: TacheResult[];   // by Tâche number
  recordingSessionId: string; pronunciation: SegmentAssessment | null;                // the session of the last Tâche
} | null>;
// SpeakingRecentItem: mode gains "mock_exam", and every item gains mark: number | null

// practice-result.tsx
export function PracticeResult(props: {
  title: string; subtitle: string; headline: string | null; taches: TacheResult[]; review: PracticeReview;
  sessionId: string; pronunciation: SegmentAssessment | null;
}): React.ReactElement;
```

- [ ] **Step 1: Reads.** Both gated with `requireFeature("speaking")`, null for a value that is not a uuid or another user's row. `pronunciation` is the newest `speaking_turns` row of the session.
- [ ] **Step 2: `PracticeResult`**, in the order of the spec's sketch and the style of today's practice page:
  - Headline: practice "B2 · 12/20", exam "11/20 · B2 · NCLC 7". Under it: "Estimate from the text of the conversation. Pronunciation and fluency are not part of it."
  - No headline: practice "Not rated: too little was said." Exam "No overall mark: all three Tâches must be rated."
  - Each Tâche: label and mark, the reason, "Next time", its goals (none for Tâche 1), and its prompt with translation inside `<details>`. An unrated Tâche in an exam says "Not rated: too little was said."
  - Criteria: label, level, comment, the quote in « » with `lang="fr"`. Left out when null. Corrections as today.
  - Task 4 adds the pronunciation section at the end.
- [ ] **Step 3: Pages.** Practice: title "Practice with Claude", subtitle "Tâche 3 · December 31"; a row with an `examId` redirects to `/speaking/exams/<examId>`. Exam: `pageGate("speaking")`, title "Mock exam with Claude", subtitle the date. Null gives `notFound()`.
- [ ] **Step 4: Recent practice.** `getSpeakingHome` leaves out sessions with an `exam_id`, reads the four newest exams, merges both by date and keeps four. Status: exam "11/20 · NCLC 7", or "No overall mark"; rated practice `markLabel`; otherwise the goals as today, and "Open" for an unrated Tâche 1. Titles: exam "Mock exam"; Tâche 1 "Interview about yourself".
- [ ] **Step 5: Strip.** Buttons Mock exam, Tâche 1, Tâche 2, Tâche 3; the exam button's chat starts with "Let's take a full TCF Canada speaking mock exam with Sundew." Text: "Open a chat and ask to practise TCF speaking with Sundew. No timer; you get an estimated mark, saved here with your corrections."
- [ ] **Step 6:** `npm run typecheck`, `npx eslint src`, `npm test` pass. The Speaking page opens with the user's real sessions; `/speaking/exams/<random uuid>` gives the 404 page. Commit: `feat(speaking): show marks and mock exams with Claude`.

### Task 4: Pronunciation check

**Files:** modify `audio.ts`, `audio.test.ts`, `use-wav-recorder.ts`, `guard-coverage.test.ts`, `practice-result.tsx`; create the route and `pronunciation-check.tsx`.

**Interfaces, consumes:** `assessPronunciation(wav, null)`, `WordScores`, `sessionId` and `pronunciation` of `PracticeResult`.

**Interfaces, produces:**

```ts
export function wavDurationSeconds(buffer: Buffer, maxSeconds?: number): number | null; // default 30, plus 0.5 as today
export function useWavRecorder(maxSeconds?: number): { isRecording; start; stop; error }; // default 30
export const PRONUNCIATION_SECONDS = 60;                                                // audio.ts
export function PronunciationCheck(props: { sessionId: string; initial: SegmentAssessment | null }): React.ReactElement;
```

- [ ] **Step 1: Failing test** in `audio.test.ts`, then the optional limit:

```ts
test("a longer limit accepts a minute, not more", () => {
  assert.equal(wavDurationSeconds(pcmWav(60), 60), 60);
  assert.equal(wavDurationSeconds(pcmWav(61), 60), null);
});
```

  Add `["src/app/api/speaking/pronunciation/[sessionId]/route.ts", 'requireFeature("ai")']` to `GATED_FILES`. Run `npm test`. Expected: both fail. The recorder's message becomes "<n>-second recording limit reached. Stop to send it."
- [ ] **Step 2: Route**, `POST` with the file in `audio`, `maxDuration = 90`. `requireFeature("ai")`; the session must be this user's, `chat_practice` and completed, else 404; over `MAX_TURN_BYTES` 413; bad WAV 400; then Azure. No speech: 422. Azure error: 502 through `routeErrorResponse`. Otherwise insert one `speaking_turns` row (`orderIndex` 0, role `user`, no `audioPath`) and return the assessment. Nothing goes to storage.
- [ ] **Step 3: `PronunciationCheck`**, error handling as in `sentence-row.tsx`. Text: "Answer once more, out loud, for up to a minute." While scoring: "Scoring your recording. This takes about half a minute." Result: "Accuracy 78 · Fluency 71", then `WordScores`, and the recording itself to play until the page is left. On failure: "Couldn't score this recording. Your mark is not affected." On silence: "No speech detected. Try again, a bit louder."
- [ ] **Step 4:** `npm run typecheck`, `npx eslint src`, `npm test` pass. Commit: `feat(speaking): score a one-minute recording next to the mark`.

### Task 5: Real run, docs and release

- [ ] **Step 1: Gate. Ask the user for the test rows**, and say that the live Speaking page fails for them until the rows are gone; localhost works. Note the counts of the user's sessions, exams and turns.
- [ ] **Step 2: Save through the connector** with invented content, and show the counts:

| Call | Expected |
|---|---|
| Practice Tâche 1, rated | Saved, mark returned, no goals |
| Practice Tâche 3, rated; saved again with another mark | One row, second mark |
| Practice Tâche 2, too little said | Saved without a mark |
| Exam with marks 12, 9, 12; saved again with 12, 9, 15 | One exam, three sessions; 11 and NCLC 7, then 12 and NCLC 8 |
| Exam with Tâches 1 and 2 only | Saved, no overall mark |
| Exam with marks 3, 3, 4 | 3, "below NCLC 4" |
| Next task for Tâche 3 | `lastFocus` starts with the newest line |

- [ ] **Step 3: Look at the pages** on :3000, desktop and 375 px, light and dark: a rated and an unrated practice, the three exams, Recent practice, a session of an exam (redirects), the bank card ("Practiced"). No console errors. Send the user a screenshot.
- [ ] **Step 4: Recording.** Replace `getUserMedia` in the page with a stream that plays a WAV made with the Mac's French voice. A full 60 seconds: it stops growing at the limit, and scores show and survive a reload. Note the seconds Azure took; if over 40, raise the 45-second limit of `recognizeContinuously` to 55. Then 5 seconds of silence: the message, and the mark still there. Save that exam again: the score is gone.
- [ ] **Step 5: Delete the test rows** by id: first list them and have the user confirm. The counts of Step 1 are back.
- [ ] **Step 6: Docs.** Operations page: the tools, practice and mock exam, how the mark comes about and that it is an estimate, the recording and the shared five hours, what a leaked key allows, where grid and rules live. `CLAUDE.md`: the connector line (`rating.ts`, exams), 68 tables, `tcf_speaking_exams`, `exam_id`, what `chat_practice` stores.
- [ ] **Step 7: Final checks:** `npm run typecheck`, `npx eslint . --ignore-pattern 'scripts/.tcf-cache/**'`, `npm test`, `npm run build`. Read the whole diff since `f49bff6`: no exam text, key or personal data. Commit: `docs(speaking): describe marks and mock exams with Claude`.
- [ ] **Step 8: Gate. Recount `chat_practice` rows, then ask the user before the push,** which deploys. If the user practised meanwhile, those rows are version 1: show them and ask before rewriting them to version 2 (`rating: null`, their corrections in `review`, empty criteria and summary; the page hides an empty summary).
- [ ] **Step 9: After the deploy, with the user.** Reconnect the connector in Claude, check that all eight tools are listed, set the speaking ones to "Always allow". The user takes one mock exam by voice on the phone. Write in the operations page whether voice mode reached Sundew. If the user has an official speaking result, compare it with the mark.

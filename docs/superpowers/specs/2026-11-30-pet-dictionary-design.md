# Sundew pet and unified dictionary — design

Date: 2026-11-30 · Status: draft for approval · Project 2 of the 2026-11-28 series

This is "Project 2 (one dictionary: look-up + gap marking + conjugation table)" from
`2026-11-28-top-navigation-design.md`, merged with a new idea from the author: a small
animated companion that lives on the page and is the single way into the dictionary and
the AI tutor.

## Intent

The author drills TCF listening and reading daily. Today, looking things up and asking the
AI are split across three places that behave differently:

- the library reader's `WordLookupPopover` (select → AI definition; only on `/documents/[id]`),
- the TCF drill's `MarkGapFloater` (select → mark "Inconnu / Mal entendu"; no definition),
- the TCF `TutorDock` (bottom-right chat, bound to one question).

Her words: the pain is "having to switch and jump between pages" and "no way to type a
word in". BonTCF's bubble dictionary is the reference she likes (see "Reference" below).
The pet makes this one consistent entry point and adds a bit of delight, with room for
more playful interactions later. Recruiters entering as guests are the secondary audience.

## Goals

- One dictionary, reachable from every page that shows French text, by selecting a word or
  by typing one.
- Rich, trustworthy entries: lemma, IPA, real pronunciation, senses, form analysis
  ("dégustait = imperfect, 3rd person singular"), conjugation table, examples, phrases,
  synonyms, and a TCF tag ("first seen at B1 · in 14 questions").
- Ask the AI tutor from the same companion, on question and review pages only.
- A companion character built from the Sundew logo (option B below).
- Desktop web first.

## Non-goals

- Mobile layout and touch dragging (later).
- AI on pages without learning context (dashboard, settings, account, progress): the
  companion there offers the dictionary only.
- Other "fun interactions" beyond the ones listed here (later projects).
- Chinese glosses. The UI and glosses stay English (top-navigation anti-goal).
- Unfreezing review state (`review_*` / `practice_*` stay untouched).

## Anti-goals (a failure even if it works)

- The pet moving or animating over text while the learner reads, listens or answers.
- Any dictionary or tutor access during a timed mock exam.
- Facts (IPA, forms, conjugations) that an AI invented and nobody can trace.
- Exam text copied into dictionary entries or into git.
- Copying BonTCF's look; only its structure and interactions are borrowed.

## Reference: BonTCF's bubble dictionary (observed 2026-11-30)

- Two entry points. A dictionary panel docked bottom-right with one input ("bonjour / 你好",
  ⌘K to focus); and, in question text, selecting a word shows a small toolbar
  (look up · add to word list · play audio · highlight note) whose "look up" opens a bubble
  near the selection.
- Entry: lemma, IPA, audio, TCF level, POS and gender, a short gloss then expandable
  numbered senses with examples and translations, common phrases, clickable synonyms,
  homographs listed separately, plural / form analysis.
- Conjugation opens as a second floating panel: mood tabs, the looked-up form highlighted,
  "only common tenses" and "highlight endings" toggles.
- Adding to the word list is an explicit `+`; looking up records nothing.

## Constraints

- **Approved visual spec (2026-09-05) says no new mascot and an "almost silent" study
  surface.** The author chose to add the pet anyway; the pet is built from the logo
  geometry and stays still during tasks. Update that spec's "must not introduce … a new
  mascot" line as part of this project.
- Top navigation (Project 1): `feat/top-navigation` currently points at `main`, so the app
  shells the companion mounts in already exist. If Project 1 lands first, the companion
  mounts in its new shells instead; the two touch different files apart from the layouts.
- Vercel Hobby: 4.5 MB request bodies, 300 s functions. All bulk data work runs as local
  scripts against `DATABASE_URL`, like `npm run tcf:explain`.
- AI calls go through `getChatAI(bucket)` and count against `AI_DAILY_LIMITS`; actions that
  spend AI call `assertAiBudget` first. Guests never trigger AI (roadmap requirement).
- TCF exam content is copyrighted. The bank is read to choose words and count occurrences
  only; generated examples must be new sentences. Dictionary data lives only in the
  database, never in git (same rule as TCF explanations).
- Wiktionary data is CC BY-SA 4.0: show "Source: Wiktionary (CC BY-SA)" on entries that use
  it. FLELex is not used (non-commercial licence, and the bank gives a better TCF tag).
- Gated server entry points follow the existing pattern (`requireFeature`, `pageGate`,
  `guard-coverage.test.ts`).
- UI conventions in CLAUDE.md apply (semantic tokens, pill actions, rectangular content).

## Approaches considered

### Dictionary data

1. **AI only** (extend today's `lookupWord`). Least work, any word. Rejected: the fields the
   author cares about most (IPA, phrases, synonyms, rare senses) are where an AI invents,
   and 9,400 entries can't be checked by hand; no real audio; guests locked out.
2. **Open dictionary only** (Wiktionary via kaikki.org + deterministic verb data). Sourced,
   instant, free, works for guests. Weak spots seen in real entries: sparse or unsuitable
   examples (`déguster`'s only example is vulgar), synonyms often missing.
3. **Bank word list + Wiktionary base + AI fills the soft parts (chosen).** The TCF bank
   decides which words get entries; Wiktionary and `french-verbs` / LEFFF supply facts;
   AI writes learner examples, collocations and synonyms, grounded on the Wiktionary
   senses. Built in two steps: Wiktionary import first, AI fill after the author has
   looked at real entries.

### Pet look (mockups shown in the visual companion)

- A. The 3D logo image animated (breathes, hops; no face). Most on-brand, least pet-like.
- **B. Logo creature (chosen):** the logo redrawn flat in SVG with two eyes; the dew drop is
  its arm and reaches toward the word being looked up; the flower turns slowly; it blinks
  and sleeps in exam mode.
- C. 16×16 pixel sprite with a two-frame walk. Most game-like; clashes with the smooth UI.

## Design

### 1. Dictionary data

Measured on production (2026-11-30, read-only): 2,028 TCF questions (1,521 reading, 507
listening; 39 listening questions have no transcript) → about 14,700 distinct word forms →
**about 9,400 lemmas** (rough: includes names and OCR noise). By first level seen:
A1 1,335 · A2 856 · B1 2,328 · B2 2,627 · C1 1,335 · C2 898.

Sources, per field:

| Field | Source |
|---|---|
| Which lemmas get pre-built entries | Scan of `tcf_questions` (question text, options, passage, transcript) |
| TCF tag: first level seen, number of questions | Same scan |
| IPA, audio URL, senses (English, with tags such as colloquial / Québec), Wiktionary examples, derived terms | Wiktionary English edition, French section (kaikki.org wiktextract JSONL) |
| Form → lemma + grammatical description ("third-person singular imperfect indicative") | Wiktionary `forms`, with LEFFF (`french-verbs-lefff`) for verbs |
| Conjugation table | `french-verbs` (`src/lib/conjugation/source.ts`), the same answer key the drills use |
| Learner examples (FR + EN), collocations / phrases, synonyms, sense order | AI, one call per lemma, prompted with the Wiktionary senses; marked as AI-written in the data |

Words the scan finds that Wiktionary doesn't know (names, OCR errors) are not given entries;
the pipeline writes them to a local review list.

Storage (new shared tables, no `user_id`; new-table conventions: `uuid` PK
`defaultRandom()`, `timestamptz`):

- `dictionary_entries`: one row per lemma + POS (homographs are separate rows): lemma, pos,
  gender, ipa, audio url, senses (jsonb), wiktionary examples, derived terms, tcf first
  level, tcf question count, AI extras (jsonb, nullable until filled), source/licence,
  timestamps.
- `dictionary_forms`: surface form → entry, with the grammatical description.

The builder may adjust columns; the split (shared entries, shared form index) is the
decision. Expected size: on the order of 100 MB if every Wiktionary lemma is kept; much
less if only bank lemmas and their forms are kept (builder's call).

Pipeline (local scripts under `scripts/dictionary/`, inputs outside git):

1. Import Wiktionary. *Author's decision:* her disk is nearly full, so nothing large is
   kept locally. The importer streams the kaikki.org French JSONL over HTTPS and writes
   straight to the database without saving the file. If streaming proves impractical, it
   downloads to a temporary file and deletes it as soon as the import finishes, success
   or failure. Only a few sample lines are saved (in the scratch area, not the repo) for
   reading the format before the parser is written.
2. Scan the bank, link forms to lemmas, write TCF stats.
3. AI fill: a 50-lemma pilot across levels and parts of speech (done 2026-12-01: 50/50,
   $0.019, reviewed by the author). *Author's decision (2026-12-01):* no full run. An
   entry's AI extras are generated the first time a member looks the word up, saved to
   the shared entry, and reused by everyone after that. Nebius batch inference returned
   403 for this account; the projected full run was about $4 real-time.
4. Every run prints processed / succeeded / failed counts.

Cost (Nebius DeepSeek V4.1 Flash, $0.30 / $1.20 per 1M input / output per third-party
trackers; measured in the pilot: ~650 prompt + ~160 completion tokens per entry): about
$0.0004 per entry, paid once, on the first member look-up. While a word's extras are being
generated (2–3 s) the bubble already shows the Wiktionary part. Guests never trigger the
generation; they see whatever exists.

### 2. Looking a word up

Resolution: normalise the surface → `dictionary_forms` → entries. Shown instantly, no AI,
for every user including guests.

On a miss (a word outside the bank and Wiktionary-derived set): nobody spends AI
automatically. Members see "Not in the dictionary yet · Create entry"; only that click
calls AI (after `assertAiBudget`). *Designer's call:* an AI-only entry holds only lemma,
POS, gloss, examples and phrases, never IPA, forms or conjugation (verbs still get the
deterministic table when `french-verbs` knows the infinitive). It is flagged AI-only in the
data and in the UI ("AI-written entry"), and once created it is shared with everyone,
guests included, like the AI-filled parts of bank entries. English or junk input that
matches no form and no gloss never offers "Create entry" unless it looks French (builder
defines the check). Guests see "Not in the dictionary yet".

"In this sentence": the explanation of why the word takes this form here (today's
`in_context`) stays, on demand, members only, cached per sentence as today.

Looking up records nothing. **Marking is explicit**: the entry's Mark control offers
"Inconnu / Mal entendu / À réemployer" (TCF pages, the existing `vocabulary_gaps` types and
`markTcfVocabGap`) or "Save" (reader page, today's save path). This changes the reader:
today every reader look-up creates a recognition gap; after this project it doesn't.

*Designer's call (from the builder check):* Mark and Save no longer depend on a prior
look-up or on AI. Marking or saving creates the learner's `user_vocabulary` row from the
dictionary entry (gloss = first sense), records a `vocabulary_occurrences` row with the
sentence and source, and upserts only the gap type the learner chose (no extra
"recognition" gap). No AI call, so guests can mark on the free sets. Existing gap foreign
keys (`vocabulary_lookups.lemma`, `user_vocabulary`) are satisfied by writing those rows
from the entry; matching old AI-derived lemmas to dictionary lemmas is a one-off migration
the builder plans. The vocabulary page's "all looked-up" view becomes "all marked or
saved"; its "seen in" history keeps working from the occurrences that marking records.

The existing AI "enrich" on save (`enrichVocab`, `rich_entry`) overlaps with the new
entries; the vocabulary page should read the dictionary entry where one exists. The
builder decides whether enrich is retired or kept for entries without one.

### 3. Dictionary UI

```
Selecting French text → small toolbar:  Look up · Mark ▾ · Pronounce
                                  ↓
┌ déguster  [de.gys.te]  ▶              TCF · B1 · 14 ┐
│ dégustait = imperfect · 3rd person singular         │
│ verb · transitive                                   │
│ 1. to taste, to savour                      [Mark]  │
│ ▸ 3 more senses                                     │
│ In this sentence …            (members, on demand)  │
│ Phrases …    Synonyms: goûter · savourer (clickable)│
│ [Conjugation ▸]               Source: Wiktionary    │
└─────────────────────────────────────────────────────┘
```

- The toolbar replaces `MarkGapFloater` and `WordLookupPopover`; it appears on TCF question
  text, explanations, the reader, and review cards.
- The bubble opens next to the selection; the pet turns toward it and reaches with its arm.
- Conjugation opens as a side panel: mood tabs, the looked-up form highlighted, a "common
  tenses" toggle and an "endings" toggle.
- Synonyms and derived terms are clickable look-ups.
- Pronounce plays the Wiktionary recording when one exists; otherwise the browser's speech
  synthesis (no new paid TTS). *Author's decision:* recordings play directly from
  Wikimedia (`upload.wikimedia.org`), not copied to R2. The entry shows the recording's
  speaker and licence next to the play button (the pipeline stores them with the audio
  URL). Accepted trade-off: the listener's IP reaches Wikimedia when they press play.

### 4. The pet

> Look, motion and reactions are now defined in `2026-12-22-tutor-duck-animation-design.md`.

- Look: option B, an SVG creature drawn from the logo shapes, using the brand tokens.
- Place: bottom-right by default (where `TutorDock` is today), draggable anywhere on the
  page; position remembered per browser.
- Quiet by default: small idle loop (breathing, blinking, flower turning). It strolls along
  the bottom edge only when the page has been idle for a while and never during audio
  playback or while an answer is being chosen. `prefers-reduced-motion` turns all
  animation off.
- Reacts: looks toward a selection, reaches when a word is looked up, a small hop when a
  word is marked.
- Exam mode (`exam-runner` before submission): asleep, greyed, not clickable; the toolbar
  and tutor are unavailable. It wakes when the exam is finished.

### 5. The companion panel

Clicking the pet opens a panel anchored to it:

```
┌──────────────────────────────┐
│ [Dictionary]   [Ask]         │   Ask only on question and review pages
│ Type a word…           ⌘K    │
│ (entry, same layout as above)│
└──────────────────────────────┘
```

- Dictionary tab: one input, French or English. English input returns French entries
  that gloss to it (search over sense glosses); no AI translation.
- Ask tab, on TCF question pages: the existing tutor (`api/tcf/tutor`, `TutorPanel`,
  same answer-key rule before answering). `TutorDock` is retired.
- *Author's decision:* the Ask tab appears on TCF question pages (drill), the finished-exam
  review (`exam-runner` after submission, which mounts the tutor today), and review pages.
  Nowhere else: not the reader, notebook browse pages, writing feedback, dashboard,
  settings or other pages.
- Ask tab, on review pages: the TCF retry queue uses the question tutor as-is. Notebook
  cards and vocabulary cards need a new, smaller tutor context (the card, its sentence and
  its source question when there is one); the builder designs it on the
  `buildTutorMessages` pattern.
- Guests: Dictionary works fully (database only); Ask shows the existing member-only reason.

### 6. Delivery order

1. Data pipeline and tables; 50-lemma pilot reviewed by the author.
2. Dictionary UI (toolbar, bubble, conjugation panel, typed search) in a plain docked
   panel, replacing the two old floaters.
3. The pet, the Ask tab (tutor dock retired), exam-mode sleep; update the 2026-09-05 spec.
4. Full AI fill run after step 1's pilot is accepted (can run any time after step 1).

## Left to the builder

- Exact table columns, indexes and the normalisation function (reuse `norm` from
  `src/lib/vocabulary/helpers.ts` if it fits).
- How many Wiktionary senses to show before "more", and how to rank them.
- Filtering of unsuitable Wiktionary examples (vulgar / archaic tags).
- Idle threshold for strolling; panel size; animation timing.
- The notebook/vocabulary-card tutor context.

## Verification

- Pipeline: real runs with processed / succeeded / failed counts; spot-check 20 entries
  across levels, including verbs with irregular forms and homographs.
- UI: `npm run typecheck && npm run lint && npm test`, then exercise as admin, member and
  guest on a TCF drill, an exam (pet asleep), the reader, the review page and settings
  (no Ask tab).

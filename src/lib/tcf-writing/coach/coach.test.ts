import assert from "node:assert/strict";
import test from "node:test";
import { countWords } from "@/lib/cefr";
import { UserFacingError } from "@/lib/user-error";
import {
  ARTICLE_MAX_ENTRIES,
  addArticleEntry,
  articleParagraphs,
  articleWords,
  editArticleEntry,
  isSuggestionAdded,
  moveArticleEntry,
  partsMissingFromArticle,
  removeArticleEntry,
  stripLegacyDrafts,
  type CoachArticleEntry,
} from "./article";
import { buildCoachMessages, staleFocusTurns } from "./prompt";
import { encodeCoachEvent, parseCoachEvents, type IdeaMap } from "./schemas";

const SAMPLE_MAP: IdeaMap = {
  taskCheck: {
    asks: "Tell a friend about a weekend in the countryside.",
    audience: "friend",
    pronoun: "tu",
    mustCover: ["describe activities", "friendly closing"],
    wordTarget: [80, 110],
  },
  parts: [
    {
      id: "opening",
      role: "opening",
      ideas: ["spent weekend with uncle"],
      tenses: [{ name: "passé composé", why: "finished weekend" }],
      keyPhrases: [{ fr: "chez mon oncle", meaning: "at my uncle's" }],
      wordBudget: 20,
      status: "done",
    },
    {
      id: "main-1",
      role: "main",
      ideas: ["went fishing"],
      tenses: [],
      keyPhrases: [{ fr: "aller à la pêche", meaning: "to go fishing" }],
      connector: "Ensuite,",
      wordBudget: 30,
      status: "coaching",
    },
  ],
  focusPartId: "main-1",
};

test("countWords ignores standalone French punctuation tokens", () => {
  assert.equal(countWords("Salut Léa !"), 2);
  assert.equal(countWords("Et toi ? Qu'est-ce que tu as fait : rien ?"), 8);
  assert.equal(countWords("   ! ? : ;  "), 0);
});

// Invented entries shaped like the 2026-12-18 bug: one part got two accepted sentences on two turns.
const SAVED_TEXTS = [
  "Salut Léa ! J’ai passé le week-end chez mon oncle, à la campagne.",
  "Samedi, on est allés à la pêche. Ensuite, on a fait un pique-nique au bord du lac.",
  "Donc, est-ce que tu veux venir avec moi le mois prochain ?",
];
const LOST_TEXT = "Dimanche, il a plu toute la journée.";

function entry(id: string, partId: string | null, text: string, suggestionId: string | null = null): CoachArticleEntry {
  return { id, partId, text, suggestionId };
}

test("articleWords counts the whole article with countWords", () => {
  assert.equal(articleWords([]), 0);
  const saved = [entry("a", "opening", SAVED_TEXTS[0]), entry("b", "main", SAVED_TEXTS[1]), entry("c", "ending", SAVED_TEXTS[2])];
  // 12 + 17 + 11: "J’ai", "pique-nique" and "est-ce" count once; a lone "!" or "?" does not count.
  assert.equal(articleWords(saved), 40);
  assert.equal(articleWords([...saved.slice(0, 2), entry("d", "ending", LOST_TEXT), saved[2]]), 47);
});

test("adding to a part keeps earlier entries of that part", () => {
  let article = addArticleEntry([], { partId: "ending", text: LOST_TEXT, suggestionId: "s1" }, "e1");
  article = addArticleEntry(article, { partId: "ending", text: SAVED_TEXTS[2], suggestionId: "s2" }, "e2");
  assert.deepEqual(article.map((e) => e.text), [LOST_TEXT, SAVED_TEXTS[2]]);
});

test("an added entry goes after its own part, before later parts", () => {
  const partOrder = ["opening", "main", "ending"];
  const article = [entry("o", "opening", "O."), entry("e", "ending", "Donc, pouvez-vous… ?")];
  const withMain = addArticleEntry(article, { partId: "main", text: "M.", suggestionId: null }, "m", partOrder);
  assert.deepEqual(withMain.map((e) => e.id), ["o", "m", "e"]);
  const withOpening = addArticleEntry(withMain, { partId: "opening", text: "O2.", suggestionId: null }, "o2", partOrder);
  assert.deepEqual(withOpening.map((e) => e.id), ["o", "o2", "m", "e"]);
  const unknownPart = addArticleEntry(withOpening, { partId: null, text: "X.", suggestionId: null }, "x", partOrder);
  assert.equal(unknownPart.at(-1)?.id, "x");
});

test("moveArticleEntry swaps with a neighbour and stops at the ends", () => {
  const article = [entry("a", "ending", "Donc…"), entry("b", "ending", "Dimanche, il a plu…")];
  assert.deepEqual(moveArticleEntry(article, "b", -1).map((e) => e.id), ["b", "a"]);
  assert.deepEqual(moveArticleEntry(article, "a", -1).map((e) => e.id), ["a", "b"]);
  assert.deepEqual(moveArticleEntry(article, "b", 1).map((e) => e.id), ["a", "b"]);
});

test("adding the same suggestion twice is a no-op", () => {
  const once = addArticleEntry([], { partId: "ending", text: LOST_TEXT, suggestionId: "s1" }, "e1");
  const twice = addArticleEntry(once, { partId: "ending", text: LOST_TEXT, suggestionId: "s1" }, "e2");
  assert.equal(twice.length, 1);
});

test("article limits are enforced with user-facing errors", () => {
  assert.throws(() => addArticleEntry([], { partId: null, text: "   ", suggestionId: null }, "x"), UserFacingError);
  assert.throws(() => addArticleEntry([], { partId: null, text: "a".repeat(601), suggestionId: null }, "x"), UserFacingError);
  const full = Array.from({ length: ARTICLE_MAX_ENTRIES }, (_, i) => entry(`e${i}`, null, "Bonjour."));
  assert.throws(() => addArticleEntry(full, { partId: null, text: "Salut.", suggestionId: null }, "x"), UserFacingError);
  assert.throws(() => editArticleEntry(full, "e0", " "), UserFacingError);
});

test("editing and removing entries; a removed suggestion can be added again", () => {
  const article = [entry("e1", "ending", "Dimanche, il a plu.", "s1"), entry("e2", "ending", SAVED_TEXTS[2])];
  assert.equal(editArticleEntry(article, "e1", "  Dimanche, il a plu toute la journée.  ")[0].text, "Dimanche, il a plu toute la journée.");
  assert.equal(isSuggestionAdded(article, "s1"), true);
  const removed = removeArticleEntry(article, "e1");
  assert.equal(removed.length, 1);
  assert.equal(isSuggestionAdded(removed, "s1"), false);
});

test("articleParagraphs groups consecutive entries of one part", () => {
  const paragraphs = articleParagraphs([entry("1", "opening", "A."), entry("2", "opening", "B."), entry("3", "main", "C.")]);
  assert.deepEqual(
    paragraphs.map((p) => ({ partId: p.partId, texts: p.entries.map((e) => e.text) })),
    [
      { partId: "opening", texts: ["A.", "B."] },
      { partId: "main", texts: ["C."] },
    ],
  );
});

test("legacy drafts are stripped from the IdeaMap", () => {
  const legacy = {
    ...SAMPLE_MAP,
    parts: [{ ...SAMPLE_MAP.parts[0], draft: "Salut Léa ! J'ai passé le week-end chez mon oncle." }, SAMPLE_MAP.parts[1]],
  };
  const stripped = stripLegacyDrafts(legacy);
  assert.ok(stripped && !("draft" in stripped.parts[0]));
  assert.equal(stripLegacyDrafts(null), null);
});

test("partsMissingFromArticle names parts with no entry", () => {
  assert.deepEqual(partsMissingFromArticle(SAMPLE_MAP, [entry("1", "opening", "Salut.")]), ["main-1"]);
  assert.deepEqual(partsMissingFromArticle(SAMPLE_MAP, []), ["opening", "main-1"]);
});

test("staleFocusTurns counts consecutive user turns on active part", () => {
  const thread = [
    { role: "user" as const, content: "try 1", partId: "main-1" },
    { role: "assistant" as const, content: "fix 1", partId: "main-1" },
    { role: "user" as const, content: "try 2", partId: "main-1" },
    { role: "assistant" as const, content: "fix 2", partId: "main-1" },
    { role: "user" as const, content: "try 3", partId: "main-1" },
  ];
  assert.equal(staleFocusTurns(SAMPLE_MAP, thread), 3);

  const messages = buildCoachMessages({
    promptFr: "Racontez votre week-end.",
    scenario: { category: "NARR", tag: "leisure", register: "friend", format: "free", title: "Weekend" },
    rawIdeas: "went fishing with uncle",
    ideaMap: SAMPLE_MAP,
    article: [entry("1", "opening", "Salut Léa ! J'ai passé le week-end chez mon oncle.")],
    thread,
    userMessage: "try 4",
    mode: "chat",
  });
  const snapshot = String(messages[1].content);
  assert.ok(snapshot.includes("suggest_sentence now"));
  assert.ok(snapshot.includes("9 words, counted by code"));
  assert.ok(snapshot.includes("register=friend"));
});

test("parseCoachEvents handles chunked NDJSON and skips malformed lines", () => {
  const chunk1 = `${encodeCoachEvent({ type: "tool_status", label: "Updating…" })}bad json\n{"type":"del`;
  const first = parseCoachEvents(chunk1);
  assert.equal(first.events.length, 1);
  assert.equal(first.events[0].type, "tool_status");

  const chunk2 = `${first.rest}ta","text":"Salut !"}\n`;
  const second = parseCoachEvents(chunk2);
  assert.equal(second.events.length, 1);
  assert.deepEqual(second.events[0], { type: "delta", text: "Salut !" });
  assert.equal(second.rest, "");
});

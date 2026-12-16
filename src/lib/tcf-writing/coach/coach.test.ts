import assert from "node:assert/strict";
import test from "node:test";
import { countWords } from "@/lib/cefr";
import { buildCoachMessages, staleFocusTurns, totalDraftWords } from "./prompt";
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
      draft: "Salut Léa ! J'ai passé le week-end chez mon oncle.",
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

test("totalDraftWords counts locked drafts accurately", () => {
  assert.equal(totalDraftWords(null), 0);
  // "Salut Léa ! J'ai passé le week-end chez mon oncle." -> 9 word tokens (! ignored)
  assert.equal(totalDraftWords(SAMPLE_MAP), 9);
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
    thread,
    userMessage: "try 4",
    mode: "chat",
  });
  const snapshot = String(messages[1].content);
  assert.ok(snapshot.includes("lock_sentence now"));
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

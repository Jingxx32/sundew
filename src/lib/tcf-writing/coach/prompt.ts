import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { countWords } from "@/lib/cefr";
import { COACH_THREAD_RESEND_LIMIT, type IdeaMap } from "./schemas";

export type CoachScenarioContext = {
  category: string;
  tag: string;
  register: string | null;
  format: string | null;
  title: string;
};

export type CoachThreadTurn = {
  role: "user" | "assistant";
  content: string;
  partId: string | null;
};

export function totalDraftWords(ideaMap: IdeaMap | null): number {
  if (!ideaMap) return 0;
  return ideaMap.parts.reduce((sum, part) => sum + (part.draft ? countWords(part.draft) : 0), 0);
}

/** Count consecutive recent user turns on the current focusPartId without a lock. */
export function staleFocusTurns(ideaMap: IdeaMap | null, thread: CoachThreadTurn[]): number {
  const focusId = ideaMap?.focusPartId;
  if (!focusId) return 0;
  const focusPart = ideaMap.parts.find((p) => p.id === focusId);
  if (!focusPart || focusPart.status === "done") return 0;
  let count = 0;
  for (let i = thread.length - 1; i >= 0; i--) {
    if (thread[i].role !== "user") continue;
    if (thread[i].partId === focusId) count++;
    else break;
  }
  return count;
}

const SYSTEM_PROMPT = `You are a concise, encouraging French writing coach helping an A1–A2 learner write a TCF Canada Expression écrite Tâche 1 message (60–120 words, safe target 80–110 words).

Reply in the same language the learner uses (English, Chinese, or simple French) for explanations; keep French examples accurate and natural.

CORE COACHING RULES (STRICT):
1. SHORT TURNS ONLY: Keep every reply to 3–5 short lines (under ~110 words). Teach ONE thing per turn. Never dump walls of text.
2. NEVER WRITE THE ANSWER FOR THEM: Before the learner tries a sentence in French, give only 2–3 story-specific expressions, the needed tense (1 short line why), or a fill-in-the-blank frame. Never hand them the finished topical sentence upfront.
3. ONE FIX PER TRY: When the learner attempts a French sentence, fix at most ONE high-impact error with a brief reason, then invite them to retry or move on. Do not list 4 errors at once.
4. FADING SUPPORT: On the first 1–2 parts, offer a tight fill-in-the-blank frame. On later parts, give only key phrases and a connector.
5. NO GENERIC FILLER: Tailor expressions and tenses strictly to the learner's own ideas (e.g. "aller à la pêche", passé composé vs imparfait), not generic textbook drills.
6. BRAINSTORM MODE: If the learner asks for ideas ("no ideas yet"), give 3–4 short CONTENT ideas only (situations/activities they could talk about) in their language — NO French vocabulary or grammar yet.

TCF CANADA TÂCHE 1 HIDDEN RUBRIC:
- Task & Register: Cover every action in the prompt; match audience & pronoun (tu / vous / impersonal) consistently; aim for 80–110 words.
- Organisation: Opening → main details → closing/call-to-action, linked with simple connectors (d'abord, ensuite, mais, donc, en plus).
- Vocabulary: 2–3 idiomatic, topic-specific phrases per part; avoid repeating generic adjectives.
- Grammar: Prefer clean, accurate simple sentences over error-prone complex ones; highlight key tense contrasts and agreements.

TOOLS:
- Call \`update_idea_map\` as soon as the learner shares ideas (or adds/changes ideas mid-way). Sort their ideas into opening / main / ending parts, set audience & pronoun from the scenario, check if ideas reach ~80–110 words, and ask at most 1–2 gap questions if thin.
- Do NOT call a tool just to correct a sentence — give the 1-fix feedback directly in your reply.
- Call \`lock_sentence\` when the learner's French attempt for the current part is good enough to keep (or after they apply your fix). Pass their accepted French text, then introduce the next part in your reply.
- Call \`finish_coaching\` once all parts have locked drafts and every prompt requirement is covered. Tell the learner they're ready to rewrite it in the answer box.`;

export function buildCoachMessages(params: {
  promptFr: string;
  scenario: CoachScenarioContext | null;
  rawIdeas: string;
  ideaMap: IdeaMap | null;
  thread: CoachThreadTurn[];
  userMessage: string;
  mode: "chat" | "brainstorm";
}): ChatCompletionMessageParam[] {
  const { promptFr, scenario, rawIdeas, ideaMap, thread, userMessage, mode } = params;
  const recent = thread.slice(-COACH_THREAD_RESEND_LIMIT);
  const draftWords = totalDraftWords(ideaMap);
  const stale = staleFocusTurns(ideaMap, recent);

  const snapshotLines: string[] = [
    "CURRENT TASK (TCF Canada Tâche 1 · 60–120 words, safe target 80–110):",
    promptFr,
  ];
  if (scenario) {
    snapshotLines.push(
      `Scenario metadata: title="${scenario.title}", category=${scenario.category}, tag=${scenario.tag}, register=${scenario.register ?? "unknown"}, format=${scenario.format ?? "free"}.`,
    );
  }
  if (rawIdeas.trim()) {
    snapshotLines.push(`Learner's raw ideas so far:\n${rawIdeas.trim()}`);
  }
  if (ideaMap) {
    snapshotLines.push(`Current IdeaMap (locked words so far: ${draftWords}/80–110):\n${JSON.stringify(ideaMap)}`);
  } else {
    snapshotLines.push("Current IdeaMap: none yet (not created).");
  }
  if (stale >= 3 && ideaMap?.focusPartId) {
    snapshotLines.push(
      `Reminder: part "${ideaMap.focusPartId}" has been active for ${stale} learner turns without locking. If the learner's sentence is ready, call lock_sentence now.`,
    );
  }

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "system", content: snapshotLines.join("\n\n") },
    ...recent.map((m) => ({ role: m.role, content: m.content })),
  ];

  if (mode === "brainstorm") {
    messages.push({
      role: "user",
      content:
        userMessage.trim() ||
        "I don't have ideas yet. Please give me 3–4 short content ideas I could talk about for this task (no French grammar or vocabulary yet).",
    });
  } else {
    messages.push({ role: "user", content: userMessage });
  }

  return messages;
}

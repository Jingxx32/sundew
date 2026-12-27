import { z } from "zod";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { zodResponseFormat } from "openai/helpers/zod";
import { getChatAI, MODELS, TUTOR_REASONING } from "./client";
import type { NoteLine } from "@/lib/tcf/notebook/rules";
import { COMPREHENSION_TAGS } from "@/lib/tcf/tags";
import { NOTE_TOPICS, type NoteTopic } from "@/lib/tcf/notebook/topics";
import type { TutorTurn } from "@/lib/tcf/tutor/context";
import { ProposalSchema, ReviewBatchSchema, type Proposal } from "@/lib/tcf/tutor/schemas";
import type { TcfNoteKind } from "@/lib/db/schema";

/**
 * Card proposal and review generation run on the tutor model with thinking on, which takes longer
 * than the fast model; both still fail well before the SDK's 10-minute timeout and 2 retries.
 */
const PROPOSAL_REQUEST = { timeout: 90_000, maxRetries: 1 };
/** Up to 15 cards in one call; no retry, so it ends inside the review route's maxDuration. */
const REVIEW_REQUEST = { timeout: 90_000, maxRetries: 0 };

/**
 * Streams the tutor's answer. Budget (`UserFacingError`) and OpenAI request errors throw here, before any text is sent.
 * Aborting `signal` ends the upstream request and the iteration quietly.
 */
export async function streamTutorAnswer(messages: ChatCompletionMessageParam[], signal?: AbortSignal): Promise<AsyncIterable<string>> {
  const stream = await (await getChatAI("tutor")).chat.completions.create({
    model: MODELS.tutor,
    ...TUTOR_REASONING,
    messages,
    stream: true,
    // Reasoning tokens count against this cap: an answer is ~300 tokens and thinking ~200.
    max_tokens: 1000,
    temperature: 0.3,
  }, { signal });
  return (async function* () {
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) yield delta;
    }
  })();
}

const tagList = Object.entries(COMPREHENSION_TAGS)
  .map(([id, t]) => `- ${id}: ${t.label}. ${t.prompt}`)
  .join("\n");

const topicList = Object.entries(NOTE_TOPICS)
  .map(([id, t]) => `- ${id} (${t.kind}): ${t.label}. ${t.hint}`)
  .join("\n");

export const PROPOSAL_SYSTEM_PROMPT = `You decide which knowledge points from a tutoring exchange about a French TCF question should become notebook records for the learner (returned in \`cards\` and \`duplicate_indices\`). The learner pressed "Add to notebook" under the tutor's last answer. A record is a short note the learner rereads, not a flashcard with a front and a back.

Save what the learner's LAST question asked about. Earlier turns are only context for understanding it: never return an item for a point that only earlier turns covered. When the last message only asks to repeat, translate or clarify ("in English", "why?", "explain again"), the point is the one it refers back to.
Return one entry in \`cards\` (or its 0-based index in \`duplicate_indices\` if already saved) for each point, ordered from most important to least:
- Usually this is 1 item: one word, rule or trap. Never split one point into sub-cards, and never add an item for something the tutor explained only in passing.
- Return several items (up to 6) only when the last question itself asked about several things, for example all four options, a list of words, or two short sentences pasted together.
- When the learner pasted or quoted a French word or phrase (with no question, or asking what it means), that item is kind vocabulary, with the whole expression as lemma (for example "fermer les yeux", not "fermer"), even if the tutor explained grammar along the way.
- When they pasted a whole sentence or passage, the item is the one reusable expression or construction in it that a learner most needs, not the sentence: for "Ton nouveau manteau te va à merveille", the point and lemma are "aller à quelqu'un"; for "Rentrons, il fait déjà nuit dehors", "faire nuit". Only a set phrase people say as it is ("Ce n'est rien", "À table !") is kept whole.
- When they pasted two or three short sentences together (often one answer option, such as "D'accord. On se retrouve là-bas."), each sentence is its own item: "D'accord", then "On se retrouve là-bas". Never join two sentences in one point, lemma or body, and never leave one out. Here a sentence of up to five or six words is kept whole: kind vocabulary, with the sentence itself as lemma and at the start of the point, not a grammar item about its construction. A longer one follows the rule above. Clauses joined by a comma are one sentence.
- When the learner asked about all the options, include each concrete, testable point the learner needs; a label the tutor gives them in passing (such as "they are all imperatives") is not by itself a point.

When the learner asks for a kind or a focus (the "Learner's choice" line), follow it and return at most 1 item: that single item has that kind and is about that focus, as it was explained or used in the exchange. Return empty arrays only if the exchange says nothing at all about the focus.

If the question context says the learner has not answered yet, no card may give the answer away:
- Never say, hint at, rank or rule out any option.
- Never say what the text means for the people, places or facts the question asks about, or what a sentence does or does not show for the question. A card may quote the source sentence, but must not explain what it reveals (no "so here Marc is the one who is tired", no "this shows where he lives, not where he works").
- Teach each point on its own terms instead: the meaning or rule, plus a new example with other people.
It still teaches: when the tutor withheld the answer but explained the words, expressions or constructions the learner asked about, include those.

Return empty arrays (\`cards: []\`, \`duplicate_indices: []\`) only when the exchange taught nothing testable (for example "thanks", a request to translate a whole text). A tutor declining to give the answer is not by itself a reason to return empty arrays.
Check each point independently against the numbered list of existing cards:
- If a point is already in the existing cards, put its 0-based index in \`duplicate_indices\`.
- Otherwise add a full card object to \`cards\`.

Card kinds:
- vocabulary: the meaning of one word or fixed expression the learner did not know, did not recognise or did not hear — including its meaning in this context. Always use vocabulary, with that word's lemma, when the exchange is about what a word or expression means.
- grammar: a grammar rule or construction
- hearing: something the learner failed to catch by ear that is not a single word (a phrase, a number, a name, a contraction), or a listening strategy
- comprehension: a reasoning strategy that would help on other questions of the same type. Never use comprehension for the meaning of a word.

The point must name the concrete word, rule or trap and its evidence in this question (for example "the right option paraphrases il a raté son train as il est en retard", or "C reuses voyage from the text but applies it to the parents, who never travel"). Never write a generic slogan such as "read the text carefully": when the exchange explains why an option is right or wrong, the card is that specific reason.

comprehension_tag says what the question tested, or null:
${tagList}

topic says which topic of the card's kind the point belongs to, or null if none fits. It must be one of the ids listed for the card's kind:
${topicList}

Card fields:
- point: a short title of the point, at most 160 characters
- body: the note itself, in Markdown: what a good student would write in their own notebook, short enough to reread in ten seconds. 30 to 70 words, never more than 90. The learner is a beginner to lower intermediate (A1 to B1). No headings. In this order:
  1. One or two sentences: the meaning or the rule, with the pattern to reuse in bold (for example **avoir envie de + noun / infinitive**).
  2. One or two examples as a Markdown list, each "- French — English": first the sentence from the question, then a new everyday sentence. Give a list of forms only when the learner asked about the forms.
  3. Optional last paragraph starting "Careful:": the one mix-up that matters. Write it only when the learner showed that confusion, or learners often make that mistake in French with this very point; that the tutor mentioned it is not enough. Otherwise leave it out. Never invent a wrong sentence just to correct it, and never contrast with a word that is only similar in English.
  A hearing note says in 1 what was hard to catch, quoted in French, and what it can be mistaken for, with no claims about exact sounds or liaisons. A comprehension note gives the strategy in 1, and in 2, instead of examples, the decisive sentence with the trap the wrong option used (after the answer is revealed only), then which kind of question calls for the strategy. Quote only sentences that appear in the exchange or the options.
  Leave out: anything that is not the point (the other words of the sentence, other tenses, general grammar such as aller + infinitive), word-by-word breakdowns, remarks about the picture, the scene or (except in a comprehension note) the options, and any repetition of the title. Leave out a claim about French you are not sure of, even if the tutor made it.
- For vocabulary: lemma is the dictionary form, sentence is the sentence the word appeared in, and by_ear is true only if the learner missed it by ear. For other kinds set lemma and sentence to null and by_ear to false.
Language: write point and body in English, whatever language the learner or the tutor used (French, Chinese or English). Explain in English; keep only the French words, examples and quoted sentences in French (for example: "bien que is followed by the subjunctive: bien qu'il soit tard").`;

export async function proposeCard(input: {
  /** The exchange up to and including the answer the learner pressed Make card under. */
  thread: TutorTurn[];
  questionSummary: string;
  existing: NoteLine[];
  /** Set when the learner pressed Redo with a kind and/or a focus. */
  choice?: { kind: TcfNoteKind | null; focus: string | null };
}): Promise<Proposal> {
  const list = input.existing.length
    ? input.existing.map((n, i) => `${i}. [${n.kind}] ${n.point}${n.lemma ? ` (${n.lemma})` : ""}`).join("\n")
    : "(none)";
  const exchange = input.thread.map((t) => `${t.role === "user" ? "Learner" : "Tutor"}: ${t.content}`).join("\n\n");
  const choice = [
    input.choice?.kind ? `kind ${input.choice.kind}` : null,
    input.choice?.focus ? `focus "${input.choice.focus}"` : null,
  ].filter(Boolean);
  const choiceLine = choice.length ? `\n\nLearner's choice: ${choice.join(", ")}.` : "";
  // The tutor model, not the fast one: picking the point worth keeping needs the same understanding as the answer.
  const completion = await (await getChatAI("tutor")).chat.completions.parse({
    model: MODELS.tutor,
    ...TUTOR_REASONING,
    messages: [
      { role: "system", content: PROPOSAL_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Question context:\n${input.questionSummary}\n\nExchange:\n${exchange}\n\nExisting cards:\n${list}${choiceLine}\n\nWrite point and body in English, even if the exchange is in French or Chinese.`,
      },
    ],
    response_format: zodResponseFormat(ProposalSchema, "tutor_card"),
    temperature: 0.2,
  }, PROPOSAL_REQUEST);
  const result = completion.choices[0].message.parsed;
  if (!result) throw new Error("No result from OpenAI card proposal");
  return result;
}

export const REVIEW_SYSTEM_PROMPT = `You write review items from a French learner's notebook records. Each record (called a card below) has a title, the point, and a Record: the explanation and examples the learner kept. Test the point; use the record to understand it.

Write exactly one item per card, and set index to the card's position in the input (starting at 0).
- The item makes the learner APPLY the card's point to new French material. Never ask about the rule or strategy itself (not "Which mood follows bien que?", not "Why is the option that repeats a word often wrong?").
- Use NEW French material: new sentences, a new situation and new names. Never reuse the source question's situation, people, sentences or options, even if the card mentions them.
- When a card has a topic, the item must exercise that topic (see its hint).

Two formats. Fields a format does not use are null.

format "cloze" for cards of kind vocabulary, grammar and hearing: the learner TYPES the missing part.
- sentence: one new, natural French sentence with exactly one blank written ___ (three underscores).
- The blank is the point itself: the form, ending, preposition, pronoun, article or agreement the card is about, or the word or expression for a vocabulary card (in the form the sentence needs). Never blank a neighbouring word.
- answers: 1 to 3 fillings, best first, each fully correct in that sentence, each at most 40 characters. Choose a sentence where only these fit: the meaning, tense and person must be fixed by the sentence and its English. Never list an answer that is only acceptable.
- en: a natural English translation of the whole sentence (with the blank filled in). It must make the intended French unambiguous without spelling it out: translate the blanked part closely, so that a near-synonym would not fit (for "Ce n'est rien", write "It's nothing", not "No problem", which also fits "Ce n'est pas grave").
- Never list two answers that differ only in capitals or accents: they are graded the same.
- instruction: one short English line, e.g. "Complete with the right form of the verb.", "Complete with the right preposition.". Never write an answer in it.
- hearing: spoken is the complete French sentence with the first answer in place of ___, which will be read aloud; the learner types what fills the blank. For other kinds spoken is null.

format "choice" for cards of kind comprehension:
- stem: a new French text of one to three sentences, then a TCF-style question about it whose right answer needs the card's strategy. Instructions and the question are in English; the text is in French.
- options: exactly 4 new French sentences, all different, exactly one correct, as in the TCF, never English translations. answer is the 0-based index of the correct option.
- Distractors must be plausible for a learner but clearly wrong to someone who knows the point. When the record lists what the point is confused with or the trap a wrong option used, build the distractors from those.
- spoken is null.`;

export async function generateReviewItems(
  cards: Array<{ kind: TcfNoteKind; topic: NoteTopic | null; point: string; body: string }>,
): Promise<z.infer<typeof ReviewBatchSchema>> {
  const list = cards
    .map((c, i) => {
      const topic = c.topic ? `\nTopic: ${NOTE_TOPICS[c.topic].label}. ${NOTE_TOPICS[c.topic].hint}` : "";
      return `${i}. [${c.kind}] ${c.point}${topic}\nRecord: ${c.body}`;
    })
    .join("\n\n");
  // The tutor model: the fast one wrote weak distractors and reused the source sentence.
  const completion = await (await getChatAI("tutor")).chat.completions.parse({
    model: MODELS.tutor,
    ...TUTOR_REASONING,
    messages: [
      { role: "system", content: REVIEW_SYSTEM_PROMPT },
      { role: "user", content: `Cards:\n\n${list}\n\nUse format "cloze" for vocabulary, grammar and hearing cards and format "choice" for comprehension cards. Instructions and questions are in English; the French material stays in French.` },
    ],
    response_format: zodResponseFormat(ReviewBatchSchema, "notebook_review"),
    temperature: 0.4,
  }, REVIEW_REQUEST);
  const result = completion.choices[0].message.parsed;
  if (!result) throw new Error("No result from OpenAI review generation");
  return result;
}

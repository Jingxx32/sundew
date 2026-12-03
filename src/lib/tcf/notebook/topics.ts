import type { TcfNoteKind } from "@/lib/db/schema";

/**
 * Notebook card topics (2026-12-03 notebook-cards spec §6.1): a fixed second level under the
 * card kind. The card writer picks one, the notebook page groups by it, and the review writer
 * reads its hint. Ids are unique across kinds, so a topic always names one kind. Keep the
 * list short: more topics mean more wrong labels.
 */
export const NOTE_TOPICS = {
  word_meaning: { kind: "vocabulary", label: "Word meaning", hint: "What a word means, in general or in this context." },
  fixed_expression: { kind: "vocabulary", label: "Fixed expression", hint: "An idiom or set phrase whose meaning is not the sum of its words." },
  multiple_meanings: { kind: "vocabulary", label: "Same word, different meaning", hint: "A word whose meaning here differs from its usual or English-looking one." },
  tense_mood: { kind: "grammar", label: "Tense & mood", hint: "Which tense or mood a context needs (passé composé vs imparfait, subjunctive, conditional); quiz with a new sentence that needs that choice." },
  verb_forms: { kind: "grammar", label: "Verb forms", hint: "How a verb is conjugated or built (irregular stems, reflexive verbs, participles); quiz by choosing the right form." },
  gender_agreement: { kind: "grammar", label: "Gender & agreement", hint: "Noun gender and agreement of articles, adjectives and past participles; quiz by choosing the agreeing form." },
  pronouns: { kind: "grammar", label: "Pronouns (y, en, qui/que…)", hint: "Object, adverbial and relative pronouns and their place; quiz by choosing the pronoun." },
  articles_prepositions: { kind: "grammar", label: "Articles & prepositions", hint: "Which article or preposition a context needs (de/du/des, à/en/dans); quiz by filling the gap." },
  sentence_structure: { kind: "grammar", label: "Sentence structure (negation, inversion, passive)", hint: "How a sentence is built: negation, questions, inversion, passive, subordinate clauses; quiz with a new sentence of that shape." },
  numbers_time: { kind: "hearing", label: "Numbers / time / dates", hint: "Catching numbers, times, dates and prices by ear; the spoken sentence contains one." },
  sound_alike: { kind: "hearing", label: "Sounds-alike words", hint: "Words that sound like other words; options are candidate words that sound close." },
  run_together: { kind: "hearing", label: "Run-together speech", hint: "Phrases that run together in speech (contractions, elision); options are candidate transcriptions." },
  names: { kind: "hearing", label: "Names", hint: "Catching names of people, places and brands by ear." },
  inference: { kind: "comprehension", label: "Inference / implied meaning", hint: "The answer is implied, not stated; quiz with a short new text whose answer must be inferred." },
  detail: { kind: "comprehension", label: "Detail lookup", hint: "Locating an explicitly stated detail quickly; quiz with a short new text and a detail question." },
  connectors: { kind: "comprehension", label: "Logical connectors", hint: "The logic of connectors such as pourtant, donc, bien que; quiz with a text whose answer depends on one." },
  register_intent: { kind: "comprehension", label: "Register / speaker intent", hint: "Who is speaking, to whom and why (function of a notice, message or advert)." },
} as const satisfies Record<string, { kind: TcfNoteKind; label: string; hint: string }>;

export type NoteTopic = keyof typeof NOTE_TOPICS;

const TOPIC_IDS = Object.keys(NOTE_TOPICS) as NoteTopic[];

export function topicsForKind(kind: TcfNoteKind): NoteTopic[] {
  return TOPIC_IDS.filter((id) => NOTE_TOPICS[id].kind === kind);
}

export function isTopicForKind(topic: unknown, kind: TcfNoteKind): topic is NoteTopic {
  return typeof topic === "string" && Object.hasOwn(NOTE_TOPICS, topic) && NOTE_TOPICS[topic as NoteTopic].kind === kind;
}

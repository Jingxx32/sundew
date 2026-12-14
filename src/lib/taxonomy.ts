/**
 * Error Taxonomy for French learner feedback (A2-B1 optimized)
 *
 * This is the single source of truth for how AI feedback classifies errors.
 * It is also the schema the AI must conform to when emitting structured
 * feedback (`src/lib/ai/feedback.ts` builds its Zod enum from it).
 *
 * Design principles:
 *  - Mutually exclusive leaves, held by a use-when rule per leaf
 *    (`SUBCATEGORY_RULES`) and tie-break rules (`CLASSIFICATION_RULES`)
 *  - 9 categories, 38 leaves
 *  - Re-weighted for A2-B1: heavy on tense/gender/articles; light on style
 *  - No `severity` field — keeps AI output stable and treats all errors equally
 *
 * The 2026-12 revision and its reasons:
 * docs/superpowers/specs/2026-12-13-error-taxonomy-revision-design.md
 */

export const ERROR_TAXONOMY = {
  Grammar: {
    label: "Grammar",
    description: "Verb forms, tenses, moods, and core syntactic rules",
    subcategories: {
      verb_form: "Verb form in the intended tense or mood",
      er_e_ez_confusion: "-er / -é / -ez confusion",
      auxiliary_choice: "Auxiliary choice (être / avoir)",
      past_participle_agreement: "Past participle agreement",
      pc_vs_imparfait: "Passé composé vs imparfait",
      futur_vs_conditionnel: "Futur vs conditionnel",
      subjonctif_basic: "Subjunctive vs indicative choice",
      tense_choice: "Other tense or mood choice",
    },
  },
  GenderAgreement: {
    label: "Gender & Agreement",
    description: "Noun gender and plural, and agreement of determiners and adjectives",
    subcategories: {
      noun_gender: "Wrong noun gender (le/la confusion)",
      noun_plural: "Noun plural form",
      adjective_agreement: "Adjective gender/number agreement",
      determiner_form: "Possessive, demonstrative or article form",
    },
  },
  Articles: {
    label: "Articles",
    description: "Definite, indefinite, partitive, omission, contraction",
    subcategories: {
      definite_vs_indefinite: "le/la vs un/une choice",
      partitive: "Partitive du/de la/des, and de after quantities",
      article_omission: "Missing or extra article",
      negation_de_rule: "un/une/des → de in negation",
      contraction: "à+le=au, de+le=du contraction",
    },
  },
  Prepositions: {
    label: "Prepositions",
    description: "Verb-preposition links, place, time, and general prepositions",
    subcategories: {
      verb_preposition: "Verb-preposition pairing (penser à/de)",
      place_preposition: "Place prepositions (en/à/au/aux + place)",
      time_preposition: "Time prepositions (à/en/dans/depuis/pendant/pour)",
      general_preposition: "Other preposition errors",
    },
  },
  Pronouns: {
    label: "Pronouns",
    description: "Subject, object, y/en, and stressed pronouns",
    subcategories: {
      subject_pronoun: "Subject pronoun choice (tu/vous, on, il est / c'est)",
      object_pronoun: "COD/COI choice or placement",
      y_en: "y / en pronoun usage",
      relative_pronoun: "Relative pronouns (qui, que, dont, où, lequel)",
      pronoun_form: "Stressed, demonstrative and possessive pronouns",
    },
  },
  NegationQuestion: {
    label: "Negation & Question",
    description: "Negation structure and question formation",
    subcategories: {
      negation_structure: "ne...pas / ne...plus / ne...jamais structure",
      question_formation: "Question formation (est-ce que / inversion)",
    },
  },
  Vocabulary: {
    label: "Vocabulary",
    description: "Word choice, interference from other languages, word form",
    subcategories: {
      wrong_word: "Wrong word or collocation",
      translation_interference: "False friend or word-for-word translation",
      word_form: "Wrong word form (noun/verb/adj confusion)",
    },
  },
  Orthography: {
    label: "Orthography",
    description: "Spelling, accents, homophones, elision",
    subcategories: {
      accent: "Accents and cedilla (é/è/ê/à/ç)",
      homophone: "Homophone confusion (a/à, ou/où, ces/ses)",
      elision: "Elision (l', d', qu', j')",
      spelling: "Other spelling and capitalisation",
    },
  },
  Syntax: {
    label: "Syntax",
    description: "Word order, comparison and sentence structure",
    subcategories: {
      word_order: "Word order (incl. adjective and adverb position)",
      comparison: "Comparative and superlative",
      awkward_structure: "Awkward / overly literal structure",
    },
  },
} as const;

export type ErrorCategory = keyof typeof ERROR_TAXONOMY;

export type ErrorSubcategory = {
  [K in ErrorCategory]: keyof (typeof ERROR_TAXONOMY)[K]["subcategories"];
}[ErrorCategory];

/** Flat list of every (category, subcategory) pair, useful for selects. */
export const ALL_SUBCATEGORIES: Array<{
  category: ErrorCategory;
  subcategory: string;
  label: string;
}> = Object.entries(ERROR_TAXONOMY).flatMap(([cat, def]) =>
  Object.entries(def.subcategories).map(([sub, label]) => ({
    category: cat as ErrorCategory,
    subcategory: sub,
    label: label as string,
  })),
);

/**
 * The category a leaf belongs to, or null for a key that is not a leaf. Feedback
 * stores this instead of the model's category, which can drift from the leaf.
 */
export function categoryOfSubcategory(subcategory: string): ErrorCategory | null {
  return ALL_SUBCATEGORIES.find((s) => s.subcategory === subcategory)?.category ?? null;
}

/**
 * When to use each leaf, as the feedback prompt shows it. Copied from the
 * 2026-12 revision spec; change the spec and this together.
 */
export const SUBCATEGORY_RULES: Record<ErrorSubcategory, string> = {
  verb_form:
    "The tense or mood is right, but the form is not a valid form for that person. This covers every tense and mood, irregular stems, participle forms, the imperative, subjunctive formation, and endings that do not match the subject. Not: a valid form of another tense or mood (use a choice leaf); -er/-é/-ez (`er_e_ez_confusion`); être/avoir (`auxiliary_choice`). Example: ils prend → ils prennent; j'ai prendu → j'ai pris; qu'il alle → qu'il aille",
  er_e_ez_confusion:
    "The infinitive, past participle and vous form were swapped. They sound the same. This leaf always wins over `verb_form` and `homophone`. Example: j'ai manger → j'ai mangé; je vais mangé → je vais manger; vous mangé → vous mangez",
  auxiliary_choice:
    "être vs avoir in compound tenses, pronominal verbs included. Example: j'ai allé → je suis allé; je suis pris → j'ai pris",
  past_participle_agreement:
    "The auxiliary is right, but the participle does not agree with the être subject or with a preceding direct object. Example: elle est allé → elle est allée; les photos que j'ai pris → prises",
  pc_vs_imparfait:
    "Passé composé vs imparfait in past narration. Example: Quand je suis arrivé, il a plu → il pleuvait",
  futur_vs_conditionnel:
    "Futur vs conditionnel, including the tense sequence in si-clauses and polite requests. Example: Je voudrai un café → Je voudrais; Si j'avais le temps, je viendrai → viendrais",
  subjonctif_basic:
    "Subjunctive vs indicative. The subjunctive is missing after a trigger, or is used where the indicative is required. A subjunctive that was chosen but formed wrongly is `verb_form`. Example: Il faut que tu viens → viennes; Je pense qu'il soit là → qu'il est là",
  tense_choice:
    "Any other tense or mood choice: present in a past context, a missing plus-que-parfait, depuis + tense, agreement of tenses in reported speech. Use it only when no choice leaf above fits. Example: Je dois rester → J'ai dû rester",
  noun_gender:
    "The noun's own gender is wrong, wherever it shows. This wins over the two leaves below when the root cause is the noun. Example: la problème → le problème; un photo → une photo",
  noun_plural:
    "The plural form of the noun itself is wrong: a missing -s/-x, or an irregular plural. Chinese has no plural marking, so this is a frequent cause. Example: mes ami → mes amis; les chevals → les chevaux",
  adjective_agreement:
    "The noun's gender is right, but an adjective does not agree in gender or number. Indefinite adjectives (tout/toute, quelques) count here. Example: des pommes rouge → rouges; la semaine prochain → prochaine",
  determiner_form:
    "The noun's gender is right, but a possessive, demonstrative or article form is wrong for it, including son/sa before a vowel and son/leur. Not: elision (le arbre). Example: sa amie → son amie; ce hôtel → cet hôtel; leur enfants → leurs enfants",
  definite_vs_indefinite:
    "le/la/les vs un/une/des: first mention, or a general statement. Example: J'aime des chats → les chats",
  partitive:
    "Partitive articles, and de/d' after quantities or before a plural adjective. Example: beaucoup des amis → beaucoup d'amis; des bons amis → de bons amis",
  article_omission:
    "A missing or extra article (professions, fixed expressions). Example: Il est un médecin → Il est médecin; J'aime chocolat → le chocolat",
  negation_de_rule:
    "un/une/des/du → de after a negation. This wins over `partitive` when negation is the trigger. Example: Je n'ai pas une voiture → pas de voiture",
  contraction: "à/de + le/les. Not: elision. Example: à le → au; de les → des",
  verb_preposition:
    "The preposition a verb takes, including à, de or none before an infinitive. Example: je pense de toi → je pense à toi; j'ai décidé à partir → j'ai décidé de partir",
  place_preposition:
    "Prepositions with places: à/en/au/aux with cities and countries, and dans/sur/chez. Example: au France → en France",
  time_preposition:
    "Prepositions of time: à/en/dans/depuis/pendant/pour. Example: J'habite ici pendant trois ans → depuis trois ans",
  general_preposition:
    "Any other preposition error, including the preposition after an adjective. Use it only when no other Prepositions leaf fits. Example: bon dans les maths → bon en maths",
  subject_pronoun:
    "Choice of subject pronoun: tu/vous, on, il/elle for things, il est vs c'est. Example: Il est un bon film → C'est un bon film",
  object_pronoun:
    "Choice of direct or indirect object pronoun, its placement, and the order of two pronouns. Pronoun placement goes here, not in `word_order`. Example: je le parle → je lui parle",
  y_en: "y / en. Example: J'en pense → J'y pense",
  relative_pronoun:
    "qui / que / dont / où / lequel. Example: la fille que parle → qui parle; le livre que j'ai besoin → dont j'ai besoin",
  pronoun_form:
    "Stressed, demonstrative and possessive pronouns. Example: avec il → avec lui; ma voiture et celui de Paul → celle de Paul; ta maison est plus grande que le mien → la mienne",
  negation_structure:
    "The structure of a negation: a missing ne, a misplaced pas, ne… plus / jamais / rien / personne, negation in compound tenses. Not: un/une/des → de after a negation (`negation_de_rule`). Example: Je mange pas → Je ne mange pas",
  question_formation:
    "How a question is built: est-ce que, inversion, question words. Example: Où est-ce que habites-tu ? → Où est-ce que tu habites ?",
  wrong_word:
    "A real French word with the wrong meaning in context, including collocations and connectors with the wrong logic. Not: interference from another language. Example: faire une décision → prendre; donc → mais",
  translation_interference:
    "A false friend, or a word or fixed phrase translated word for word from English or Chinese. A whole clause translated this way is `awkward_structure`. Example: actuellement (meant \"actually\") → en fait; Je suis 20 ans → J'ai 20 ans",
  word_form:
    "The right word family, but the wrong part of speech. Example: une décide → une décision; il chante bon → il chante bien",
  accent:
    "An accent or cedilla is missing or wrong, and the result is not another real word. Example: tres → très; francais → français",
  homophone:
    "The wrong spelling is itself another real word that sounds the same. This wins over `accent` and `spelling`. -er/-é/-ez goes to `er_e_ez_confusion`. Example: a → à; ou → où; ces → ses; s'est → c'est",
  elision: "A missing or wrong elision. Example: que il → qu'il; le arbre → l'arbre; je ai → j'ai",
  spelling:
    "Any other spelling error, including capitalisation (days, months and nationality adjectives are lowercase). Example: Lundi → lundi; apartement → appartement",
  word_order:
    "Word order, including adjective position and adverb placement. Not: pronoun placement (`object_pronoun`). Example: une rouge pomme → une pomme rouge; j'ai mangé bien → j'ai bien mangé",
  comparison:
    "Comparative and superlative structures. Example: plus bon → meilleur; plus grand de moi → que moi",
  awkward_structure:
    "A clause that is grammatical but unnatural, often translated as a whole. A single word or fixed phrase goes to a Vocabulary leaf. A purely stylistic preference goes to `improvements[]`, not `errors[]`.",
};

/** Tie-break rules for when more than one leaf seems to fit. */
export const CLASSIFICATION_RULES: readonly string[] = [
  "One error, one leaf: pick the most specific cause.",
  "If the written verb is a valid form of another tense or mood, use the choice leaf (`pc_vs_imparfait`, `futur_vs_conditionnel`, `subjonctif_basic`, `tense_choice`). If it is not a valid form, use `verb_form`.",
  "-er / -é / -ez swaps are always `er_e_ez_confusion`.",
  "If the wrong spelling is another real word with the same sound, use `homophone`.",
  "If the noun's gender is wrong everywhere, use `noun_gender`. If a correctly gendered noun has a disagreeing determiner or adjective, use `determiner_form` or `adjective_agreement`.",
  "A word or fixed phrase is a Vocabulary error. A whole clause is `awkward_structure`. Style only belongs in `improvements[]`.",
  "Pronoun placement is `object_pronoun`, not `word_order`.",
];

/** Leaves retired in the 2026-12 revision, and where their stored rows moved. */
export const RETIRED_SUBCATEGORIES: Record<string, { category: ErrorCategory; subcategory: ErrorSubcategory }> = {
  conjugation_present: { category: "Grammar", subcategory: "verb_form" },
  conjugation_passe_compose: { category: "Grammar", subcategory: "verb_form" },
  article_noun_mismatch: { category: "GenderAgreement", subcategory: "determiner_form" },
  adjective_position: { category: "Syntax", subcategory: "word_order" },
  stressed_pronoun: { category: "Pronouns", subcategory: "pronoun_form" },
  anglicism: { category: "Vocabulary", subcategory: "translation_interference" },
  cedilla: { category: "Orthography", subcategory: "accent" },
  liaison_elision: { category: "Orthography", subcategory: "elision" },
};

/** Color hint per category, used in feedback highlights & dashboards. */
export const CATEGORY_COLORS: Record<ErrorCategory, string> = {
  Grammar: "amber",
  GenderAgreement: "rose",
  Articles: "violet",
  Prepositions: "red",
  Pronouns: "emerald",
  NegationQuestion: "cyan",
  Vocabulary: "blue",
  Orthography: "stone",
  Syntax: "fuchsia",
};

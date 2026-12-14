/**
 * Seed the rules knowledge base with one row per taxonomy subcategory.
 * Upserts: existing rows are rewritten from SEEDS, so the table follows the
 * taxonomy. Refuses to run when SEEDS and the taxonomy's leaves differ.
 *
 *   npm run db:seed-rules
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../src/lib/db/schema";
import { rules } from "../src/lib/db/schema";
import { inArray } from "drizzle-orm";
import { ALL_SUBCATEGORIES } from "../src/lib/taxonomy";

type RuleSeed = typeof rules.$inferInsert;
type RuleText = { id: string; descriptionEn: string; examples: string[] };

// Text per leaf. category, subcategory and name come from the taxonomy.
const RULE_TEXTS: RuleText[] = [
  // ─── Grammar ─────────────────────────────────────────────────────────────
  {
    id: "verb_form",
    descriptionEn:
      "The verb is in the intended tense or mood, but its form is wrong for the subject: a wrong ending, an irregular stem, a wrong past participle, or a wrong imperative or subjunctive form. Learn the forms of each tense, especially for the common irregular verbs (être, avoir, aller, faire, prendre, venir).",
    examples: [
      "Ils prennent le bus. (not: *ils prend)",
      "J'ai pris le train. (not: *j'ai prendu)",
      "Il faut qu'il aille chez le médecin. (not: *qu'il alle)",
    ],
  },
  {
    id: "er_e_ez_confusion",
    descriptionEn:
      "The infinitive (-er), the past participle (-é) and the vous form (-ez) sound the same, so they are easy to swap in writing. After avoir or être, use the participle; after another verb or a preposition, use the infinitive; with vous, use -ez. To check, swap in prendre: pris, prendre and prenez sound different.",
    examples: [
      "J'ai mangé. (compare: j'ai pris)",
      "Je vais manger. (compare: je vais prendre)",
      "Vous mangez. (compare: vous prenez)",
    ],
  },
  {
    id: "auxiliary_choice",
    descriptionEn:
      "Use être with the DR MRS VANDERTRAMP verbs (aller, venir, partir, arriver, naître, mourir, etc.) and all reflexive verbs. Use avoir with all other verbs. This choice affects past-participle agreement.",
    examples: ["Il est allé au marché. (être)", "Elle s'est levée tôt. (reflexive — être)"],
  },
  {
    id: "past_participle_agreement",
    descriptionEn:
      "With être, the past participle always agrees with the subject. With avoir, the past participle agrees with a direct object (COD) that precedes the verb — this includes relative clauses and object pronouns placed before the verb.",
    examples: ["Les fleurs qu'il a cueillies. (COD 'fleurs' precedes avoir)", "Elles se sont levées tôt. (être — agreement with subject)"],
  },
  {
    id: "pc_vs_imparfait",
    descriptionEn:
      "Use passé composé for completed, punctual or bounded actions in the past. Use imparfait for ongoing states, background description, repeated/habitual actions, or interrupted actions. The two often appear together: imparfait sets the scene, passé composé advances the narrative.",
    examples: [
      "Quand j'étais petit, j'allais à l'école à pied. (imparfait — habitual)",
      "Il faisait beau quand nous sommes arrivés. (imparfait background + passé composé event)",
      "Hier soir, j'ai regardé un film. (passé composé — single completed event)",
    ],
  },
  {
    id: "futur_vs_conditionnel",
    descriptionEn:
      "Use futur simple for events that will certainly happen. Use conditionnel for hypotheticals, polite requests, reported future speech, and the result clause in si-conditionals.",
    examples: ["Demain, j'irai au marché. (futur — certain future)", "Je voudrais un café, s'il vous plaît. (conditionnel — polite)"],
  },
  {
    id: "subjonctif_basic",
    descriptionEn:
      "Choose between the subjunctive and the indicative. The subjunctive is required after expressions of obligation (il faut que), desire (vouloir que), emotion (être content que), doubt (douter que), and after conjunctions such as bien que, pour que, avant que. After affirmative penser que, croire que and espérer que, use the indicative. A subjunctive that is chosen correctly but formed wrongly is a verb-form error.",
    examples: [
      "Il faut que tu viennes. (not: *tu viens)",
      "Je pense qu'il est là. (not: *qu'il soit là)",
      "Bien qu'il fasse froid, elle sort sans manteau.",
    ],
  },
  {
    id: "tense_choice",
    descriptionEn:
      "The tense shows whether an action is happening now, was completed, came before another past action, or is still going on. Common slips: the present in a past context, a missing plus-que-parfait for an earlier past, the passé composé with depuis for something still true, and tenses that do not shift in reported speech. Passé composé vs imparfait and futur vs conditionnel have their own rules.",
    examples: [
      "Hier, j'ai dû rester à la maison. (not: *je dois rester)",
      "J'habite ici depuis deux ans. (present — still true)",
      "Il m'a dit qu'il était fatigué. (reported speech)",
    ],
  },

  // ─── GenderAgreement ─────────────────────────────────────────────────────
  {
    id: "noun_gender",
    descriptionEn:
      "Every French noun has a fixed grammatical gender — masculine or feminine. The article, adjective, and pronoun must all agree with the noun's gender. There is no reliable rule; memorise gender with every new noun.",
    examples: [
      "un problème (masc.) / une solution (fem.)",
      "le soleil (masc.) / la lune (fem.)",
      "C'est un bon livre. / C'est une bonne idée.",
    ],
  },
  {
    id: "noun_plural",
    descriptionEn:
      "Most nouns add -s in the plural, which is usually silent. Nouns in -eau, -au and -eu add -x, most nouns in -al become -aux, and nouns already ending in -s, -x or -z do not change. The determiner (les, des, mes) marks the plural aloud, but the noun must still carry it in writing.",
    examples: ["mes amis (not: *mes ami)", "des chevaux (not: *des chevals)", "les bateaux, les jeux"],
  },
  {
    id: "adjective_agreement",
    descriptionEn:
      "Adjectives agree in both gender and number with the noun they describe. Typically add -e for feminine, -s for masculine plural, -es for feminine plural. Some adjectives have irregular feminine forms (beau → belle, vieux → vieille, etc.).",
    examples: [
      "un grand garçon / une grande fille",
      "des livres intéressants / des histoires intéressantes",
      "Elle est fatiguée. / Ils sont fatigués.",
    ],
  },
  {
    id: "determiner_form",
    descriptionEn:
      "Possessive, demonstrative and article forms must fit the noun. Before a feminine noun starting with a vowel or mute h, use mon/ton/son, not ma/ta/sa. Before a masculine noun starting with a vowel or mute h, use cet, not ce. son/sa/ses refer to one owner; leur/leurs refer to several.",
    examples: [
      "son amie (not: *sa amie)",
      "cet hôtel (not: *ce hôtel)",
      "leurs enfants (several parents, several children)",
    ],
  },

  // ─── Articles ─────────────────────────────────────────────────────────────
  {
    id: "definite_vs_indefinite",
    descriptionEn:
      "Use the definite article (le/la/les) for specific, known, or previously introduced referents, and for general concepts. Use the indefinite (un/une/des) for non-specific or newly introduced nouns.",
    examples: ["J'ai acheté un livre. Plus tard, le livre m'a déçu.", "Je préfère le café. / J'ai pris un café ce matin."],
  },
  {
    id: "partitive",
    descriptionEn:
      "Use the partitive article to express an unspecified quantity of a mass noun or uncountable substance. du = de + le (masculine), de la (feminine), de l' (before vowel/h). After negation, partitives become de/d'.",
    examples: [
      "Je bois du café. (some coffee)",
      "Elle mange de la salade. (some salad)",
      "Nous avons de l'eau. (some water)",
    ],
  },
  {
    id: "article_omission",
    descriptionEn:
      "French generally requires an article before a noun in most contexts, unlike English. Omitting the article is a common anglicism. Conversely, some fixed expressions (être médecin, parler français) omit the article where English would include one.",
    examples: ["J'aime la musique. (not: *J'aime musique)", "Il est médecin. (no article after être + profession)"],
  },
  {
    id: "negation_de_rule",
    descriptionEn:
      "After ne...pas, ne...plus, ne...jamais, the indefinite articles un, une, des and the partitives du, de la, de l' all change to de (d' before a vowel). Definite articles le, la, les do NOT change after negation.",
    examples: [
      "J'ai une voiture. → Je n'ai pas de voiture.",
      "Il mange des pommes. → Il ne mange pas de pommes.",
      "J'aime le café. → Je n'aime pas le café. (definite — stays le)",
    ],
  },
  {
    id: "contraction",
    descriptionEn:
      "The prepositions à and de contract with the definite articles le and les. à + le = au, à + les = aux, de + le = du, de + les = des. They never contract with la or l'.",
    examples: ["Je vais au cinéma. (à + le)", "Il revient du marché. (de + le)"],
  },

  // ─── Prepositions ─────────────────────────────────────────────────────────
  {
    id: "verb_preposition",
    descriptionEn:
      "Many French verbs require a specific preposition before an infinitive or noun. These pairings must be memorised: penser à, rêver de, avoir besoin de, réussir à, apprendre à, essayer de, se souvenir de, profiter de, s'intéresser à.",
    examples: [
      "Je pense à mes amis. (penser à)",
      "Elle a besoin d'aide. (avoir besoin de)",
      "Il essaie de comprendre. (essayer de)",
    ],
  },
  {
    id: "place_preposition",
    descriptionEn:
      "Use en for feminine countries and most regions; au for masculine countries; aux for plural countries; à for cities. Feminine country = most countries ending in -e (France, Espagne, Italie), except le Mexique.",
    examples: ["Je vis en France, au Japon, aux États-Unis.", "Elle habite à Paris."],
  },
  {
    id: "time_preposition",
    descriptionEn:
      "Key time prepositions: depuis (ongoing duration from a past point), pendant (completed duration), pour (intended/planned duration), dans (future point from now), en (duration to complete something).",
    examples: ["Je travaille ici depuis deux ans. (depuis — ongoing)", "Dans une heure, je pars. (dans — future point)"],
  },
  {
    id: "general_preposition",
    descriptionEn:
      "A preposition error not covered by a more specific subcategory. This includes choosing the wrong preposition in contexts like topic (parler de vs sur), manner, or other non-verbal/non-place/non-time uses.",
    examples: ["Je suis intéressé par ce sujet. (not: *à)", "Dépendre de ses parents. (not: *sur)"],
  },

  // ─── Pronouns ─────────────────────────────────────────────────────────────
  {
    id: "subject_pronoun",
    descriptionEn:
      "Choose the correct subject pronoun for the person, number, and register. Key choices: tu (familiar singular) vs vous (formal or plural); on (informal 'we' or impersonal) can replace nous in spoken French.",
    examples: ["On peut utiliser 'on' pour 'nous' en français familier.", "Tu parles à un ami; vous parlez à quelqu'un que vous respectez."],
  },
  {
    id: "object_pronoun",
    descriptionEn:
      "Direct object (COD) pronouns: me, te, le, la, nous, vous, les. Indirect object (COI) pronouns: me, te, lui, nous, vous, leur. Object pronouns are placed before the conjugated verb (or before the infinitive when it governs the object).",
    examples: ["Je le vois. (COD — le replaces a masc. noun)", "Je lui parle. (COI — lui replaces à + person)"],
  },
  {
    id: "y_en",
    descriptionEn:
      "y replaces à + a non-person noun or a location previously mentioned. en replaces de + a non-person noun, or a quantity expression. Both are placed before the conjugated verb.",
    examples: ["J'y vais demain. (y = au marché)", "J'en veux deux. (en replaces 'des pommes' + quantity)"],
  },
  {
    id: "relative_pronoun",
    descriptionEn:
      "qui is the subject of the relative clause and que is its direct object. dont replaces de + noun (avoir besoin de, parler de), où refers to a place or a time, and lequel/laquelle follow a preposition for things.",
    examples: [
      "La fille qui parle est ma sœur. (qui = subject)",
      "Le livre dont j'ai besoin. (avoir besoin de)",
      "Le jour où je suis arrivé.",
    ],
  },
  {
    id: "pronoun_form",
    descriptionEn:
      "Stressed pronouns (moi, toi, lui, elle, nous, vous, eux, elles) follow prepositions, stand alone, or add emphasis. Demonstrative pronouns (celui, celle, ceux, celles) and possessive pronouns (le mien, la tienne, les leurs) agree in gender and number with the noun they replace, not with the owner.",
    examples: [
      "Il travaille avec lui. (not: *avec il)",
      "Ma voiture et celle de Paul. (celle = la voiture)",
      "Ta maison est plus grande que la mienne. (la mienne = ma maison)",
    ],
  },

  // ─── NegationQuestion ─────────────────────────────────────────────────────
  {
    id: "negation_structure",
    descriptionEn:
      "French negation wraps the conjugated verb: ne before, pas/plus/jamais/rien/personne after. In compound tenses, ne...pas surrounds the auxiliary. In informal speech, ne is often dropped — but in writing it must appear.",
    examples: ["Je ne sais pas. / Il ne mange plus de viande.", "Elle n'aime jamais les lundis."],
  },
  {
    id: "question_formation",
    descriptionEn:
      "Three main question strategies: (1) rising intonation — Tu viens ? (informal); (2) est-ce que — Est-ce que tu viens ? (neutral); (3) subject-verb inversion — Viens-tu ? (formal). Use a hyphen with inversion.",
    examples: ["Est-ce que tu viens avec nous ?", "Où habitez-vous ? (inversion)"],
  },

  // ─── Vocabulary ───────────────────────────────────────────────────────────
  {
    id: "wrong_word",
    descriptionEn:
      "A real French word used with the wrong meaning in context: the wrong verb in a collocation, a near-synonym that does not fit, or a connector whose logic does not match the sentence. Interference from English or Chinese (false friends, word-for-word phrases) is a separate leaf.",
    examples: [
      "prendre une décision (not: *faire une décision)",
      "Il pleuvait, mais nous sommes sortis. (contrast — not: *donc)",
    ],
  },
  {
    id: "translation_interference",
    descriptionEn:
      "A false friend, or a word or fixed phrase translated word for word from English or Chinese. French expresses age, hunger and many states with avoir, and some look-alike words mean something else. A whole clause translated this way is an awkward structure instead.",
    examples: [
      "J'ai 20 ans. (not: *je suis 20 ans)",
      "En fait, … ('actuellement' means 'currently', not 'actually')",
      "la bibliothèque = library; la librairie = bookshop",
    ],
  },
  {
    id: "word_form",
    descriptionEn:
      "Using the wrong grammatical form of a word — a noun where a verb is needed, an adjective where an adverb is needed, etc. Make sure the part of speech matches the syntactic slot.",
    examples: ["parler rapidement (adverb) — not: *parler rapide (adjective)", "la décision (noun) / décider (verb) — match the required part of speech"],
  },

  // ─── Orthography ──────────────────────────────────────────────────────────
  {
    id: "accent",
    descriptionEn:
      "French accents are part of the spelling. A missing or wrong accent, or a missing cedilla (ç softens c to [s] before a, o, u), is an accent error when the result is not another real word; if it is another word (a/à, ou/où), it is a homophone error. Common accents: acute (é), grave (è/à/ù), circumflex (ê/î/â/ô/û), diaeresis (ë/ï).",
    examples: ["très (not: *tres)", "français, nous commençons (ç before a/o)", "été (not: *ete)"],
  },
  {
    id: "homophone",
    descriptionEn:
      "French has many homophones: words that sound identical but are spelled differently and mean different things. When the misspelling is itself another real word, context decides which one is right. Confusing the -er/-é/-ez verb endings is a separate verb leaf.",
    examples: [
      "a (avoir) vs à (preposition)",
      "ou (or) vs où (where)",
      "ces (these) vs ses (his/her)",
      "c'est (it is) vs s'est (reflexive)",
    ],
  },
  {
    id: "elision",
    descriptionEn:
      "Elision is mandatory: drop the final vowel of le, la, je, me, te, se, de, ne, que before a word starting with a vowel sound or mute h, and replace it with an apostrophe. si becomes s' only before il and ils.",
    examples: ["l'ami (not: *le ami)", "qu'il (not: *que il)", "d'accord, j'ai, s'il vous plaît"],
  },
  {
    id: "spelling",
    descriptionEn:
      "A spelling error not covered by the more specific orthography subcategories (accents, cedilla, homophones, elision). This includes transposed letters, doubled consonants, and other misspellings.",
    examples: ["difficile (not: *difficille)", "appartement (not: *apartemant)"],
  },

  // ─── Syntax ───────────────────────────────────────────────────────────────
  {
    id: "word_order",
    descriptionEn:
      "Standard French word order is Subject–Verb–Object. Most adjectives follow the noun; a small set (beau, joli, vieux, jeune, bon, mauvais, grand, petit, gros) precede it. Short adverbs follow the conjugated verb and, in compound tenses, sit between the auxiliary and the participle. Pronoun placement is an object-pronoun error instead.",
    examples: [
      "une pomme rouge (not: *une rouge pomme) / un grand homme",
      "J'ai bien mangé. (not: *j'ai mangé bien)",
      "Je mange souvent au restaurant. (not: *je souvent mange)",
    ],
  },
  {
    id: "comparison",
    descriptionEn:
      "Comparatives use plus/moins/aussi + adjective or adverb + que; superlatives use le/la/les plus + adjective. bon becomes meilleur and bien becomes mieux, never *plus bon. The second term of a comparison follows que, not de.",
    examples: [
      "Ce restaurant est meilleur que l'autre. (not: *plus bon)",
      "Il est plus grand que moi. (not: *de moi)",
      "C'est la plus belle ville du pays.",
    ],
  },
  {
    id: "awkward_structure",
    descriptionEn:
      "A sentence that is grammatically possible in French but reads as a direct translation from English, sounding unnatural to a native speaker. Prefer idiomatic French constructions.",
    examples: ["J'ai décidé de partir. (not: *J'ai fait la décision de partir)", "Il est difficile de comprendre. (not: *C'est difficile à comprendre — register-sensitive)"],
  },
];

const LEAVES = new Map(ALL_SUBCATEGORIES.map((s) => [s.subcategory, s]));

const SEEDS: RuleSeed[] = RULE_TEXTS.map(({ id, descriptionEn, examples }) => {
  const leaf = LEAVES.get(id);
  return {
    id,
    category: leaf?.category ?? "",
    subcategory: id,
    name: leaf?.label ?? id,
    descriptionEn,
    examples,
  };
});

/** Throws unless SEEDS has exactly one row per taxonomy leaf. */
function assertSeedsMatchTaxonomy() {
  const leaves = new Set(ALL_SUBCATEGORIES.map((s) => s.subcategory as string));
  const seeded = new Set(SEEDS.map((s) => s.id));
  const missing = [...leaves].filter((id) => !seeded.has(id));
  const extra = [...seeded].filter((id) => !leaves.has(id));
  if (missing.length > 0 || extra.length > 0 || seeded.size !== SEEDS.length) {
    throw new Error(
      `SEEDS do not match the taxonomy. Missing ids: ${missing.join(", ") || "none"}. Extra ids: ${extra.join(", ") || "none"}. Duplicates: ${SEEDS.length - seeded.size}.`,
    );
  }
}

async function main() {
  assertSeedsMatchTaxonomy();

  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client, { schema });

  const existing = new Set(
    (
      await db
        .select({ id: rules.id })
        .from(rules)
        .where(
          inArray(
            rules.id,
            SEEDS.map((s) => s.id),
          ),
        )
    ).map((r) => r.id),
  );

  for (const seed of SEEDS) {
    const { category, subcategory, name, descriptionEn, examples } = seed;
    await db
      .insert(rules)
      .values(seed)
      .onConflictDoUpdate({ target: rules.id, set: { category, subcategory, name, descriptionEn, examples } });
  }

  const updated = SEEDS.filter((s) => existing.has(s.id)).length;
  console.log(`✓ Rules seed complete — inserted ${SEEDS.length - updated} · updated ${updated}.`);
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

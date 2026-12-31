/**
 * Build the synthetic golden evaluation dataset (`scripts/evals/datasets/golden_v1.jsonl`)
 * by injecting known, unambiguous French errors into verified clean sentences and
 * computing exact character offsets deterministically.
 *
 * Usage:
 *   npx tsx scripts/evals/build-golden.ts
 */
import { mkdirSync, writeFileSync } from "fs";
import path from "path";
import {
  categoryOfSubcategory,
  type ErrorCategory,
  type ErrorSubcategory,
} from "../../src/lib/taxonomy";

export type ErrorInjection = {
  /** Exact substring in `cleanFr` to replace. If it occurs more than once, set `occurrence`. */
  find: string;
  /** Which match of `find` to replace, counting from 1. */
  occurrence?: number;
  /** Erroneous replacement injected into `contentFr`. */
  replace: string;
  /** Target taxonomy leaf (`rule_id` matches `subcategory`). */
  subcategory: ErrorSubcategory;
  /** Optional short note for human reviewers. */
  note?: string;
};

/** `dev` is for finding problems and tuning the prompt; `test` is only for scoring. */
export type EvalSplit = "dev" | "test";

export type GoldenSeedCase = {
  id: string;
  split: EvalSplit;
  level: "A2" | "B1" | "B2";
  taskPrompt: string;
  cleanFr: string;
  injections: ErrorInjection[];
};

export type ExpectedError = {
  start: number;
  end: number;
  original: string;
  correction: string;
  category: ErrorCategory;
  subcategory: ErrorSubcategory;
  rule_id: ErrorSubcategory;
  note?: string;
};

export type GoldenEvalCase = {
  id: string;
  split: EvalSplit;
  level: "A2" | "B1" | "B2";
  taskPrompt: string;
  contentFr: string;
  cleanFr: string;
  isCleanControl: boolean;
  expectedErrors: ExpectedError[];
};

/**
 * Injected errors must not repeat the examples in `SUBCATEGORY_RULES`: the feedback
 * prompt shows those to the model, so a repeated example tests copying, not grading.
 */
const SEED_CASES: GoldenSeedCase[] = [
  {
    id: "eval-001",
    split: "dev",
    level: "B1",
    taskPrompt: "Say how you spent last Sunday, in one sentence.",
    cleanFr: "Dimanche, nous sommes restés à la maison toute la journée.",
    injections: [
      {
        find: "sommes restés",
        replace: "avons restés",
        subcategory: "auxiliary_choice",
        note: "rester takes être, not avoir",
      },
    ],
  },
  {
    id: "eval-002",
    split: "dev",
    level: "B1",
    taskPrompt: "Describe someone's arrival at the train station in the past.",
    cleanFr: "Elle est arrivée à la gare avant le départ du train.",
    injections: [
      {
        find: "arrivée",
        replace: "arrivé",
        subcategory: "past_participle_agreement",
        note: "feminine subject Elle with être requires -ée",
      },
    ],
  },
  {
    id: "eval-003",
    split: "dev",
    level: "A2",
    taskPrompt: "Tell guests where they can leave their coats.",
    cleanFr: "Vous pouvez laisser vos manteaux à l'entrée.",
    injections: [
      {
        find: "laisser",
        replace: "laissez",
        subcategory: "er_e_ez_confusion",
        note: "infinitive -er after pouvoir, not the vous form -ez",
      },
    ],
  },
  {
    id: "eval-004",
    split: "dev",
    level: "B1",
    taskPrompt: "Describe something that interrupted your dinner.",
    cleanFr: "Nous dînions quand, soudain, le téléphone a sonné.",
    injections: [
      {
        find: "a sonné",
        replace: "sonnait",
        subcategory: "pc_vs_imparfait",
        note: "soudain marks a sudden single event: passé composé, not imparfait",
      },
    ],
  },
  {
    id: "eval-005",
    split: "dev",
    level: "B1",
    taskPrompt: "Say what your mother wants you to do before dinner.",
    cleanFr: "Ma mère veut que je fasse mes devoirs avant le dîner.",
    injections: [
      {
        find: "fasse",
        replace: "fais",
        subcategory: "subjonctif_basic",
        note: "vouloir que triggers the subjunctive",
      },
    ],
  },
  {
    id: "eval-006",
    split: "dev",
    level: "A2",
    taskPrompt: "Say that you found an answer to a travel problem.",
    cleanFr: "Nous avons trouvé une solution simple pour le voyage.",
    injections: [
      {
        find: "une solution",
        replace: "un solution",
        subcategory: "noun_gender",
        note: "solution is feminine, like other nouns in -tion",
      },
    ],
  },
  {
    id: "eval-007",
    split: "dev",
    level: "A2",
    taskPrompt: "Describe your new neighbour.",
    cleanFr: "Ma nouvelle voisine est très gentille avec les enfants.",
    injections: [
      {
        find: "gentille",
        replace: "gentil",
        subcategory: "adjective_agreement",
        note: "feminine noun voisine requires gentille",
      },
    ],
  },
  {
    id: "eval-008",
    split: "dev",
    level: "B1",
    taskPrompt: "Describe your morning commute on the metro.",
    cleanFr: "Dans le métro, je n'ai pas trouvé de place libre.",
    injections: [
      {
        find: "de place",
        replace: "une place",
        subcategory: "negation_de_rule",
        note: "indefinite article une becomes de after negation",
      },
    ],
  },
  {
    id: "eval-009",
    split: "dev",
    level: "B1",
    taskPrompt: "Describe the crowd outside the library this morning.",
    cleanFr: "Il y avait beaucoup de gens devant la bibliothèque ce matin.",
    injections: [
      {
        find: "de gens",
        replace: "des gens",
        subcategory: "partitive",
        note: "beaucoup takes de, not des",
      },
    ],
  },
  {
    id: "eval-010",
    split: "dev",
    level: "A2",
    taskPrompt: "Say where the restaurant is.",
    cleanFr: "Le restaurant se trouve à côté du cinéma.",
    injections: [
      {
        find: "du cinéma",
        replace: "de le cinéma",
        subcategory: "contraction",
        note: "de + le must contract to du",
      },
    ],
  },
  {
    id: "eval-011",
    split: "dev",
    level: "B1",
    taskPrompt: "Say what you and your friends do to improve your French.",
    cleanFr: "Nous essayons de parler français tous les jours.",
    injections: [
      {
        find: "de parler",
        replace: "à parler",
        subcategory: "verb_preposition",
        note: "essayer de + infinitive, not à",
      },
    ],
  },
  {
    id: "eval-012",
    split: "dev",
    level: "A2",
    taskPrompt: "Say what you will do tomorrow if the weather is bad.",
    cleanFr: "Nous resterons à la maison s'il pleut demain.",
    injections: [
      {
        find: "s'il",
        replace: "si il",
        subcategory: "elision",
        note: "si + il must elide to s'il",
      },
    ],
  },
  {
    id: "eval-013",
    split: "dev",
    level: "B2",
    taskPrompt: "Introduce a colleague you often have lunch with.",
    cleanFr: "C'est la collègue avec qui je déjeune souvent.",
    injections: [
      {
        find: "avec qui",
        replace: "avec que",
        subcategory: "relative_pronoun",
        note: "after a preposition, a person takes qui, not que",
      },
    ],
  },
  // Clean negative controls: 0 errors, used to catch hallucinated / no-op false positives.
  // B2 paragraphs, because the 2026-12-21 audit saw those false positives on full B2 essays.
  {
    id: "eval-014",
    split: "dev",
    level: "B2",
    taskPrompt: "Reply to a friend to confirm meeting on Saturday afternoon, in a short paragraph.",
    cleanFr:
      "Bonjour Julie, j'ai bien reçu ton message et je te remercie de ton invitation. Je serai ravi de te retrouver samedi après-midi au parc, même si la météo annonce un peu de pluie. Si le temps se gâte, nous pourrons toujours nous réfugier dans le café qui se trouve juste en face. J'apporterai de quoi grignoter et quelques photos de mon voyage. Dis-moi simplement à quelle heure tu comptes arriver.",
    injections: [],
  },
  {
    id: "eval-015",
    split: "dev",
    level: "B2",
    taskPrompt: "Give your opinion on remote work in a short paragraph.",
    cleanFr:
      "À mon avis, le télétravail offre plus de flexibilité aux employés, à condition de garder un lien régulier avec l'équipe. Il permet notamment de réduire le temps passé dans les transports et de mieux concilier vie professionnelle et vie privée. Cependant, certaines personnes finissent par se sentir isolées lorsqu'elles travaillent seules toute la semaine. C'est pourquoi je pense qu'une formule mixte, avec deux ou trois jours au bureau, reste la solution la plus équilibrée.",
    injections: [],
  },
  // --- Batch 2 (eval-016..030): expand to 30 cases across all 9 categories ---
  {
    id: "eval-016",
    split: "dev",
    level: "A2",
    taskPrompt: "Say what your parents want to do next spring.",
    cleanFr: "Mes parents veulent visiter Québec au printemps.",
    injections: [
      {
        find: "veulent",
        replace: "voulent",
        subcategory: "verb_form",
        note: "irregular stem: ils veulent",
      },
    ],
  },
  {
    id: "eval-017",
    split: "dev",
    level: "B1",
    taskPrompt: "Say what you would do this summer if you had more time.",
    cleanFr: "Si j'avais plus de temps, je voyagerais en Europe cet été.",
    injections: [
      {
        find: "voyagerais",
        replace: "voyagerai",
        subcategory: "futur_vs_conditionnel",
        note: "si + imparfait requires conditionnel présent, not futur simple",
      },
    ],
  },
  {
    id: "eval-018",
    split: "dev",
    level: "B1",
    taskPrompt: "Explain how you missed your train.",
    cleanFr: "Quand nous sommes arrivés à la gare, le train était déjà parti.",
    injections: [
      {
        find: "était déjà parti",
        replace: "est déjà parti",
        subcategory: "tense_choice",
        note: "the train left before the arrival: plus-que-parfait needed",
      },
    ],
  },
  {
    id: "eval-019",
    split: "dev",
    level: "A2",
    taskPrompt: "Say what you bought for a friend's birthday.",
    cleanFr: "J'ai acheté trois gâteaux pour son anniversaire.",
    injections: [
      {
        find: "gâteaux",
        replace: "gâteau",
        subcategory: "noun_plural",
        note: "nouns in -eau take -x in the plural",
      },
    ],
  },
  {
    id: "eval-020",
    split: "dev",
    level: "A2",
    taskPrompt: "Say where your parents live.",
    cleanFr: "Nos parents habitent encore à la campagne.",
    injections: [
      {
        find: "Nos parents",
        replace: "Notre parents",
        subcategory: "determiner_form",
        note: "plural noun parents requires nos, not notre",
      },
    ],
  },
  {
    id: "eval-021",
    split: "dev",
    level: "A2",
    taskPrompt: "Say what your brother wants to buy.",
    cleanFr: "Mon frère veut acheter une voiture d'occasion.",
    injections: [
      {
        find: "une voiture",
        replace: "voiture",
        subcategory: "article_omission",
        note: "a singular countable noun needs an article",
      },
    ],
  },
  {
    id: "eval-022",
    split: "dev",
    level: "A2",
    taskPrompt: "Say where your friend works and since when.",
    cleanFr: "Elle travaille à Paris depuis janvier.",
    injections: [
      {
        find: "à Paris",
        replace: "en Paris",
        subcategory: "place_preposition",
        note: "cities take à, not en",
      },
    ],
  },
  {
    id: "eval-023",
    split: "dev",
    level: "B1",
    taskPrompt: "Tell a friend to hurry because the train is about to leave.",
    cleanFr: "Le train part dans dix minutes, dépêche-toi !",
    injections: [
      {
        find: "dans dix minutes",
        replace: "en dix minutes",
        subcategory: "time_preposition",
        note: "time until a future event uses dans; en gives a duration",
      },
    ],
  },
  {
    id: "eval-024",
    split: "dev",
    level: "B1",
    taskPrompt: "Say that you called a friend and invited him to dinner.",
    cleanFr: "J'ai appelé Paul et je l'ai invité à dîner.",
    injections: [
      {
        find: "je l'ai invité",
        replace: "je lui ai invité",
        subcategory: "object_pronoun",
        note: "inviter takes a direct object: l', not lui",
      },
    ],
  },
  {
    id: "eval-025",
    split: "dev",
    level: "A2",
    taskPrompt: "Say that you got no answer to your message.",
    cleanFr: "Personne n'a répondu à mon message.",
    injections: [
      {
        find: "Personne n'a répondu",
        replace: "Personne a répondu",
        subcategory: "negation_structure",
        note: "personne as subject still requires ne",
      },
    ],
  },
  {
    id: "eval-026",
    split: "dev",
    level: "A2",
    taskPrompt: "Say where your friends are now.",
    cleanFr: "Mes amis sont déjà au restaurant.",
    injections: [
      {
        find: "sont",
        replace: "son",
        subcategory: "homophone",
        note: "verb sont vs possessive son",
      },
    ],
  },
  {
    id: "eval-027",
    split: "dev",
    level: "B1",
    taskPrompt: "Describe your usual morning commute.",
    cleanFr: "Le matin, je prends toujours le bus de sept heures.",
    injections: [
      {
        find: "je prends toujours",
        replace: "je toujours prends",
        subcategory: "word_order",
        note: "the adverb follows the conjugated verb",
      },
    ],
  },
  // Multi-error cases (2 errors in one sentence)
  {
    id: "eval-028",
    split: "dev",
    level: "B1",
    taskPrompt: "Say where your mother got the novel you are reading.",
    cleanFr: "Ma mère a emprunté ce roman à la bibliothèque.",
    injections: [
      {
        find: "mère",
        replace: "mere",
        subcategory: "accent",
        note: "missing grave accent on mère",
      },
      {
        find: "bibliothèque",
        replace: "librairie",
        subcategory: "translation_interference",
        note: "false friend: library is bibliothèque; librairie is a bookshop",
      },
    ],
  },
  {
    id: "eval-029",
    split: "dev",
    level: "B1",
    taskPrompt: "Compare two exercises you did in class.",
    cleanFr: "Cet exercice est aussi long que le premier, mais moins difficile.",
    injections: [
      {
        find: "que",
        replace: "comme",
        subcategory: "comparison",
        note: "aussi ... que, not aussi ... comme",
      },
      {
        find: "difficile",
        replace: "dificile",
        subcategory: "spelling",
        note: "double f in difficile",
      },
    ],
  },
  // Clean negative control (B2 paragraph)
  {
    id: "eval-030",
    split: "dev",
    level: "B2",
    taskPrompt: "Describe your usual Sunday morning and how it has changed, in a short paragraph.",
    cleanFr:
      "Le dimanche matin, j'aime prendre mon temps avant que le quartier ne se réveille. Je prépare un café, je lis les nouvelles, puis je fais une promenade le long du canal. Autrefois, je consacrais cette matinée au ménage, mais je me suis rendu compte que j'avais surtout besoin de repos. Désormais, je garde les corvées pour le samedi, ce qui me permet de commencer la semaine l'esprit tranquille.",
    injections: [],
  },
  // --- Test split (eval-031..050): only for scoring. Do not tune the prompt on these, read
  // their results one by one, or use them as few-shot examples. ---
  // 031..043 come from the "held-" cases in scripts/eval-error-taxonomy.cases.json. 035, 041
  // and 043 are new: the held sentences repeated a pattern the prompt shows as an example.
  // 031 and 034 are new too: the held sentences were accepted in everyday French (excité de
  // partir) or unnatural rather than wrong (ça prend deux heures pour moi).
  {
    id: "eval-031",
    split: "test",
    level: "B1",
    taskPrompt: "Reassure a friend about an accident in your street.",
    cleanFr: "Heureusement, l'accident n'a causé que des blessures légères.",
    injections: [
      {
        find: "blessures",
        replace: "injures",
        subcategory: "translation_interference",
        note: "false friend: injuries is blessures; injures means insults",
      },
    ],
  },
  {
    id: "eval-032",
    split: "test",
    level: "B1",
    taskPrompt: "Describe a friend who always thinks before acting.",
    cleanFr: "Elle est très sensée : elle prend toujours des décisions raisonnables et réfléchies.",
    injections: [
      {
        find: "sensée",
        replace: "sensible",
        subcategory: "translation_interference",
        note: "false friend: English sensible is sensé; French sensible means sensitive",
      },
    ],
  },
  {
    id: "eval-033",
    split: "test",
    level: "B1",
    taskPrompt: "Say when you will give Marie her present.",
    cleanFr: "C'est le cadeau de Marie, je vais le lui donner demain.",
    injections: [
      {
        find: "le lui",
        replace: "lui le",
        subcategory: "object_pronoun",
        note: "with lui, the direct pronoun le comes first",
      },
    ],
  },
  {
    id: "eval-034",
    split: "test",
    level: "B1",
    taskPrompt: "Invite a friend to come to the market with you.",
    cleanFr: "Je veux que tu viennes avec moi au marché.",
    injections: [
      {
        find: "que tu viennes",
        replace: "toi venir",
        subcategory: "awkward_structure",
        note: "whole clause translated from: I want you to come",
      },
    ],
  },
  {
    id: "eval-035",
    split: "test",
    level: "B1",
    taskPrompt: "Tell a colleague what they left behind.",
    cleanFr: "Vous avez oublié vos clés sur la table.",
    injections: [
      {
        find: "oublié",
        replace: "oubliez",
        subcategory: "er_e_ez_confusion",
        note: "participle -é after avez, not the vous form -ez",
      },
    ],
  },
  {
    id: "eval-036",
    split: "test",
    level: "A2",
    taskPrompt: "Say what you will do tomorrow with your neighbours.",
    cleanFr: "Demain, nous irons au cinéma avec nos voisins.",
    injections: [
      {
        find: "irons",
        replace: "allerons",
        subcategory: "verb_form",
        note: "irregular future stem of aller: ir-",
      },
    ],
  },
  {
    id: "eval-037",
    split: "test",
    level: "A2",
    taskPrompt: "Describe your father's morning routine.",
    cleanFr: "Mon père se lève très tôt pour aller au travail.",
    injections: [
      {
        find: "se lève",
        replace: "ce lève",
        subcategory: "homophone",
        note: "reflexive se vs demonstrative ce",
      },
    ],
  },
  {
    id: "eval-038",
    split: "test",
    level: "A2",
    taskPrompt: "Reassure a friend about their application.",
    cleanFr: "Ne t'inquiète pas, il n'y a pas de problèmes avec ton dossier.",
    injections: [
      {
        find: "pas de problèmes",
        replace: "pas des problèmes",
        subcategory: "negation_de_rule",
        note: "des becomes de after a negation",
      },
    ],
  },
  {
    id: "eval-039",
    split: "test",
    level: "A2",
    taskPrompt: "Say where you were born.",
    cleanFr: "Lyon est la ville où je suis né.",
    injections: [
      {
        find: "où je suis né",
        replace: "que je suis né",
        subcategory: "relative_pronoun",
        note: "a place where something happens takes où, not que",
      },
    ],
  },
  {
    id: "eval-040",
    split: "test",
    level: "B1",
    taskPrompt: "Recommend a restaurant near your home.",
    cleanFr: "C'est le meilleur restaurant du quartier.",
    injections: [
      {
        find: "le meilleur",
        replace: "le plus meilleur",
        subcategory: "comparison",
        note: "meilleur is already the superlative: no plus",
      },
    ],
  },
  {
    id: "eval-041",
    split: "test",
    level: "A2",
    taskPrompt: "Tell a doctor where it hurts.",
    cleanFr: "J'ai mal aux genoux depuis ma chute.",
    injections: [
      {
        find: "genoux",
        replace: "genous",
        subcategory: "noun_plural",
        note: "genou takes -x in the plural",
      },
    ],
  },
  {
    id: "eval-042",
    split: "test",
    level: "B1",
    taskPrompt: "Say where you lived as a child.",
    cleanFr: "Quand j'étais petit, j'habitais à la campagne.",
    injections: [
      {
        find: "j'étais petit",
        replace: "j'ai été petit",
        subcategory: "pc_vs_imparfait",
        note: "a past state is imparfait, not passé composé",
      },
    ],
  },
  {
    id: "eval-043",
    split: "test",
    level: "A2",
    taskPrompt: "Say what you bought in the sales.",
    cleanFr: "J'ai acheté ces chaussures en solde.",
    injections: [
      {
        find: "ces",
        replace: "cettes",
        subcategory: "determiner_form",
        note: "the plural of cette is ces",
      },
    ],
  },
  // The wrong word also appears elsewhere in the sentence, used correctly: tests the highlight.
  {
    id: "eval-044",
    split: "test",
    level: "B1",
    taskPrompt: "Describe your travel plans for May.",
    cleanFr: "En mai, nous irons à Montréal en train, puis en Espagne pour voir ma tante.",
    injections: [
      {
        find: "en",
        occurrence: 2,
        replace: "à",
        subcategory: "place_preposition",
        note: "feminine countries take en; the other à, before Montréal, is correct",
      },
    ],
  },
  {
    id: "eval-045",
    split: "test",
    level: "B1",
    taskPrompt: "Say where your cousin went to study, and for how long.",
    cleanFr: "Elle est partie pour le Québec, où elle a étudié pendant deux ans.",
    injections: [
      {
        find: "pendant",
        replace: "pour",
        subcategory: "time_preposition",
        note: "a finished duration takes pendant; the other pour, after partie, is correct",
      },
    ],
  },
  // Clean negative controls (B2 paragraphs)
  {
    id: "eval-046",
    split: "test",
    level: "B2",
    taskPrompt: "Write to your landlord about a heating problem, in a short paragraph.",
    cleanFr:
      "Madame, je me permets de vous écrire au sujet du chauffage, qui ne fonctionne plus depuis lundi soir. Malgré mes deux appels, personne n'est encore passé vérifier la chaudière. Comme les températures doivent baisser dès demain, je vous saurais gré de bien vouloir envoyer un technicien au plus vite. Je suis disponible tous les matins avant dix heures. Je vous remercie d'avance de votre aide.",
    injections: [],
  },
  {
    id: "eval-047",
    split: "test",
    level: "B2",
    taskPrompt: "Give your opinion on cars in the city centre, in a short paragraph.",
    cleanFr:
      "Selon moi, limiter la place de la voiture en centre-ville est une bonne décision, pourvu que les transports en commun soient fiables. Les habitants y gagnent un air plus sain et des rues plus calmes, tandis que les commerçants profitent d'une clientèle qui se déplace davantage à pied. Il faudrait néanmoins que la mairie prévoie des solutions pour les personnes âgées, qui ne peuvent pas toujours marcher longtemps.",
    injections: [],
  },
  {
    id: "eval-048",
    split: "test",
    level: "B2",
    taskPrompt: "Tell a friend about an outing that did not go as planned, in a short paragraph.",
    cleanFr:
      "Samedi dernier, nous devions partir en randonnée, mais la voiture est tombée en panne à la sortie de la ville. Pendant que Marc appelait un dépanneur, j'ai proposé aux autres de pique-niquer au bord du lac. Finalement, nous avons passé l'après-midi à discuter et à jouer aux cartes. La tarte que Léa avait préparée n'a pas survécu au trajet, mais tout le monde a bien ri.",
    injections: [],
  },
  {
    id: "eval-049",
    split: "test",
    level: "B2",
    taskPrompt: "Describe how your neighbourhood has changed, in a short paragraph.",
    cleanFr:
      "Lorsque nous avons emménagé dans ce quartier, il y a huit ans, il n'y avait qu'une boulangerie et un petit parc. Depuis, de nouveaux commerces ont ouvert et une piste cyclable relie désormais la place au marché. Les loyers ont malheureusement augmenté, si bien que certaines familles ont dû partir. J'espère que la ville trouvera un équilibre entre le développement du quartier et les besoins de ses habitants.",
    injections: [],
  },
  {
    id: "eval-050",
    split: "test",
    level: "B2",
    taskPrompt: "Write to a community centre to sign up for an evening class, in a short paragraph.",
    cleanFr:
      "Je souhaite m'inscrire à votre atelier de photographie du jeudi soir. Je pratique cette activité en amateur depuis quelques années, mais j'aimerais apprendre à mieux travailler la lumière et à réussir mes portraits. Votre programme m'a été recommandé par une collègue qui en garde un excellent souvenir. Pourriez-vous me dire s'il reste des places et si le matériel est fourni ? Je peux, au besoin, apporter mon propre appareil.",
    injections: [],
  },
];

export function buildGoldenCase(seed: GoldenSeedCase): GoldenEvalCase {
  // Locate every injection in cleanFr first and verify the target is unambiguous + non-overlap.
  const located = seed.injections.map((inj) => {
    const matches: number[] = [];
    for (let i = seed.cleanFr.indexOf(inj.find); i !== -1; i = seed.cleanFr.indexOf(inj.find, i + 1)) {
      matches.push(i);
    }
    if (matches.length === 0) {
      throw new Error(`[${seed.id}] Substring not found in cleanFr: "${inj.find}"`);
    }
    if (matches.length > 1 && inj.occurrence === undefined) {
      throw new Error(
        `[${seed.id}] Substring appears multiple times in cleanFr, so set occurrence: "${inj.find}"`,
      );
    }
    const cleanStart = matches[(inj.occurrence ?? 1) - 1];
    if (cleanStart === undefined) {
      throw new Error(`[${seed.id}] No occurrence ${inj.occurrence} of "${inj.find}" in cleanFr`);
    }
    const category = categoryOfSubcategory(inj.subcategory);
    if (!category) {
      throw new Error(`[${seed.id}] Unknown subcategory: "${inj.subcategory}"`);
    }
    return {
      ...inj,
      category,
      cleanStart,
      cleanEnd: cleanStart + inj.find.length,
    };
  });

  located.sort((a, b) => a.cleanStart - b.cleanStart);
  for (let i = 1; i < located.length; i++) {
    if (located[i].cleanStart < located[i - 1].cleanEnd) {
      throw new Error(`[${seed.id}] Overlapping injections: "${located[i - 1].find}" and "${located[i].find}"`);
    }
  }

  let contentFr = "";
  let cursor = 0;
  const expectedErrors: ExpectedError[] = [];

  for (const item of located) {
    contentFr += seed.cleanFr.slice(cursor, item.cleanStart);
    const start = contentFr.length;
    contentFr += item.replace;
    const end = contentFr.length;

    expectedErrors.push({
      start,
      end,
      original: item.replace,
      correction: item.find,
      category: item.category,
      subcategory: item.subcategory,
      rule_id: item.subcategory,
      ...(item.note ? { note: item.note } : {}),
    });

    cursor = item.cleanEnd;
  }
  contentFr += seed.cleanFr.slice(cursor);

  // Self-verify every computed span slices back to expected original.
  for (const err of expectedErrors) {
    const actual = contentFr.slice(err.start, err.end);
    if (actual !== err.original) {
      throw new Error(
        `[${seed.id}] Span verification failed: expected "${err.original}", got "${actual}" at [${err.start}, ${err.end}]`,
      );
    }
  }

  return {
    id: seed.id,
    split: seed.split,
    level: seed.level,
    taskPrompt: seed.taskPrompt,
    contentFr,
    cleanFr: seed.cleanFr,
    isCleanControl: expectedErrors.length === 0,
    expectedErrors,
  };
}

function main() {
  const cases = SEED_CASES.map(buildGoldenCase);
  const outDir = path.resolve(process.cwd(), "scripts", "evals", "datasets");
  mkdirSync(outDir, { recursive: true });

  const outPath = path.join(outDir, "golden_v1.jsonl");
  const jsonl = cases.map((c) => JSON.stringify(c)).join("\n") + "\n";
  writeFileSync(outPath, jsonl, "utf8");

  const errorCases = cases.filter((c) => !c.isCleanControl);
  const cleanCases = cases.filter((c) => c.isCleanControl);
  const testCount = cases.filter((c) => c.split === "test").length;
  const uniqueSubcategories = new Set(
    cases.flatMap((c) => c.expectedErrors.map((e) => e.subcategory)),
  );

  console.log(`✅ Wrote ${cases.length} cases to ${outPath} (dev ${cases.length - testCount}, test ${testCount})`);
  console.log(
    `   - Error cases: ${errorCases.length} (${uniqueSubcategories.size} distinct subcategories)`,
  );
  console.log(`   - Clean controls (0 errors): ${cleanCases.length}\n`);

  for (const c of cases) {
    if (c.isCleanControl) {
      console.log(`${c.id} [${c.level}] (CLEAN CONTROL) ${c.contentFr}`);
    } else {
      const summary = c.expectedErrors
        .map(
          (e) =>
            `"${e.original}" -> "${e.correction}" [${e.start},${e.end}] (${e.category}/${e.subcategory})`,
        )
        .join("; ");
      console.log(`${c.id} [${c.level}] ${summary}`);
      console.log(`   text: ${c.contentFr}`);
    }
  }
}

// Tests import buildGoldenCase; only a direct run may rewrite the dataset.
if (require.main === module) main();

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
  /** Exact substring in `cleanFr` to replace (must occur exactly once). */
  find: string;
  /** Erroneous replacement injected into `contentFr`. */
  replace: string;
  /** Target taxonomy leaf (`rule_id` matches `subcategory`). */
  subcategory: ErrorSubcategory;
  /** Optional short note for human reviewers. */
  note?: string;
};

export type GoldenSeedCase = {
  id: string;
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
  level: "A2" | "B1" | "B2";
  taskPrompt: string;
  contentFr: string;
  cleanFr: string;
  isCleanControl: boolean;
  expectedErrors: ExpectedError[];
};

const SEED_CASES: GoldenSeedCase[] = [
  {
    id: "eval-001",
    level: "B1",
    taskPrompt: "Describe a recent weekend outing in 1–2 sentences using past tenses.",
    cleanFr: "Samedi dernier, je suis allé au marché avec ma sœur.",
    injections: [
      {
        find: "je suis allé",
        replace: "j'ai allé",
        subcategory: "auxiliary_choice",
        note: "aller takes être, not avoir",
      },
    ],
  },
  {
    id: "eval-002",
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
    level: "A2",
    taskPrompt: "Write a sentence about where you ate dinner yesterday.",
    cleanFr: "Hier soir, nous avons mangé dans un petit restaurant du quartier.",
    injections: [
      {
        find: "mangé",
        replace: "manger",
        subcategory: "er_e_ez_confusion",
        note: "infinitive -er instead of past participle -é",
      },
    ],
  },
  {
    id: "eval-004",
    level: "B1",
    taskPrompt: "Describe the weather when you arrived at a friend's house.",
    cleanFr: "Quand je suis arrivé chez lui, il pleuvait très fort.",
    injections: [
      {
        find: "pleuvait",
        replace: "a plu",
        subcategory: "pc_vs_imparfait",
        note: "ongoing background weather requires imparfait, not passé composé",
      },
    ],
  },
  {
    id: "eval-005",
    level: "B1",
    taskPrompt: "Remind a colleague that they must attend tomorrow's meeting.",
    cleanFr: "Il faut que tu viennes à la réunion demain matin.",
    injections: [
      {
        find: "viennes",
        replace: "viens",
        subcategory: "subjonctif_basic",
        note: "il faut que triggers subjunctive",
      },
    ],
  },
  {
    id: "eval-006",
    level: "A2",
    taskPrompt: "Mention a problem your team solved this morning.",
    cleanFr: "Ce matin, nous avons résolu le problème très rapidement.",
    injections: [
      {
        find: "le problème",
        replace: "la problème",
        subcategory: "noun_gender",
        note: "problème is masculine despite -e ending",
      },
    ],
  },
  {
    id: "eval-007",
    level: "A2",
    taskPrompt: "Describe something you bought at the local market.",
    cleanFr: "Nous avons acheté des pommes rouges au marché local.",
    injections: [
      {
        find: "rouges",
        replace: "rouge",
        subcategory: "adjective_agreement",
        note: "plural noun pommes requires plural adjective rouges",
      },
    ],
  },
  {
    id: "eval-008",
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
    level: "A2",
    taskPrompt: "Explain why you are going to the office tomorrow.",
    cleanFr: "Demain, je vais retourner au bureau pour signer le contrat.",
    injections: [
      {
        find: "au bureau",
        replace: "à le bureau",
        subcategory: "contraction",
        note: "à + le must contract to au",
      },
    ],
  },
  {
    id: "eval-011",
    level: "B1",
    taskPrompt: "Share a friend's upcoming vacation plans.",
    cleanFr: "Elle a décidé de partir en vacances dès la semaine prochaine.",
    injections: [
      {
        find: "de partir",
        replace: "à partir",
        subcategory: "verb_preposition",
        note: "décider de + infinitive, not à",
      },
    ],
  },
  {
    id: "eval-012",
    level: "A2",
    taskPrompt: "Mention a café where your friend likes to work.",
    cleanFr: "Je sais qu'il aime beaucoup travailler dans ce café calme.",
    injections: [
      {
        find: "qu'il",
        replace: "que il",
        subcategory: "elision",
        note: "que + il must elide to qu'il",
      },
    ],
  },
  {
    id: "eval-013",
    level: "B2",
    taskPrompt: "Point out a book you need for your exam preparation.",
    cleanFr: "Voici le livre dont j'ai besoin pour préparer mon examen.",
    injections: [
      {
        find: "dont",
        replace: "que",
        subcategory: "relative_pronoun",
        note: "avoir besoin de requires relative pronoun dont",
      },
    ],
  },
  // Clean negative controls: 0 errors, used to catch hallucinated / no-op false positives.
  {
    id: "eval-014",
    level: "B1",
    taskPrompt: "Reply briefly to a friend to confirm meeting on Saturday afternoon.",
    cleanFr:
      "Bonjour Julie, j'ai bien reçu ton message et je serai ravi de te retrouver samedi après-midi au parc.",
    injections: [],
  },
  {
    id: "eval-015",
    level: "B2",
    taskPrompt: "Give a brief opinion on remote work in one sentence.",
    cleanFr:
      "À mon avis, le télétravail offre plus de flexibilité aux employés, à condition de garder un lien régulier avec l'équipe.",
    injections: [],
  },
  // --- Batch 2 (eval-016..030): expand to 30 cases across all 9 categories ---
  {
    id: "eval-016",
    level: "A2",
    taskPrompt: "Describe how students commute to university every morning.",
    cleanFr: "Les étudiants prennent le bus tous les matins pour aller à l'université.",
    injections: [
      {
        find: "prennent",
        replace: "prend",
        subcategory: "verb_form",
        note: "plural subject Les étudiants requires prennent, not singular prend",
      },
    ],
  },
  {
    id: "eval-017",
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
    level: "B1",
    taskPrompt: "Describe a crowded metro ride you took yesterday morning.",
    cleanFr: "Hier matin, j'ai dû rester debout pendant trente minutes dans le métro.",
    injections: [
      {
        find: "j'ai dû",
        replace: "je dois",
        subcategory: "tense_choice",
        note: "yesterday morning requires past tense, not present",
      },
    ],
  },
  {
    id: "eval-019",
    level: "A2",
    taskPrompt: "Mention animals you saw during a walk in the park.",
    cleanFr: "J'ai vu de beaux chevaux dans le parc près de la rivière.",
    injections: [
      {
        find: "chevaux",
        replace: "chevals",
        subcategory: "noun_plural",
        note: "irregular plural of cheval is chevaux",
      },
    ],
  },
  {
    id: "eval-020",
    level: "A2",
    taskPrompt: "Say where you booked a room for your trip.",
    cleanFr: "Nous avons réservé une chambre dans cet hôtel près de la gare.",
    injections: [
      {
        find: "cet hôtel",
        replace: "ce hôtel",
        subcategory: "determiner_form",
        note: "masculine singular noun starting with mute h takes cet, not ce",
      },
    ],
  },
  {
    id: "eval-021",
    level: "A2",
    taskPrompt: "Introduce your brother's profession in one sentence.",
    cleanFr: "Mon frère est médecin dans un grand hôpital à Montréal.",
    injections: [
      {
        find: "est médecin",
        replace: "est un médecin",
        subcategory: "article_omission",
        note: "no indefinite article before an unmodified profession after être",
      },
    ],
  },
  {
    id: "eval-022",
    level: "A2",
    taskPrompt: "Share a plan to relocate abroad next year.",
    cleanFr: "L'année prochaine, nous allons déménager en France pour le travail.",
    injections: [
      {
        find: "en France",
        replace: "au France",
        subcategory: "place_preposition",
        note: "feminine country France takes en, not au",
      },
    ],
  },
  {
    id: "eval-023",
    level: "B1",
    taskPrompt: "Say how long you have been living in your current city.",
    cleanFr: "J'habite à Ottawa depuis trois ans et j'aime beaucoup cette ville.",
    injections: [
      {
        find: "depuis trois ans",
        replace: "pendant trois ans",
        subcategory: "time_preposition",
        note: "ongoing action up to now uses depuis with present tense, not pendant",
      },
    ],
  },
  {
    id: "eval-024",
    level: "B1",
    taskPrompt: "Describe how often you call and talk to your mother.",
    cleanFr: "Je téléphone souvent à ma mère et je lui parle de mes études.",
    injections: [
      {
        find: "je lui parle",
        replace: "je le parle",
        subcategory: "object_pronoun",
        note: "parler à takes indirect object pronoun lui, not direct le",
      },
    ],
  },
  {
    id: "eval-025",
    level: "A2",
    taskPrompt: "Explain your evening eating habits in one sentence.",
    cleanFr: "Je ne mange pas de viande le soir parce que je préfère un repas léger.",
    injections: [
      {
        find: "Je ne mange pas",
        replace: "Je mange pas",
        subcategory: "negation_structure",
        note: "written French negation requires ne before the verb",
      },
    ],
  },
  {
    id: "eval-026",
    level: "A2",
    taskPrompt: "Say where you are going this evening to finish your project.",
    cleanFr: "Ce soir, nous allons à la bibliothèque pour terminer notre projet.",
    injections: [
      {
        find: "à la",
        replace: "a la",
        subcategory: "homophone",
        note: "preposition à vs verb a (homophone wins over accent)",
      },
    ],
  },
  {
    id: "eval-027",
    level: "B1",
    taskPrompt: "Describe a dinner you enjoyed yesterday evening.",
    cleanFr: "Hier soir, nous avons bien mangé dans un nouveau restaurant italien.",
    injections: [
      {
        find: "bien mangé",
        replace: "mangé bien",
        subcategory: "word_order",
        note: "short adverb bien goes between auxiliary and past participle",
      },
    ],
  },
  // Multi-error cases (2 errors in one sentence)
  {
    id: "eval-028",
    level: "B1",
    taskPrompt: "Introduce your age and your impression of the city where you study.",
    cleanFr: "J'ai vingt ans et je trouve cette ville très agréable pour étudier.",
    injections: [
      {
        find: "J'ai vingt ans",
        replace: "Je suis vingt ans",
        subcategory: "translation_interference",
        note: "English interference: age uses avoir, not être",
      },
      {
        find: "très",
        replace: "tres",
        subcategory: "accent",
        note: "missing grave accent on très",
      },
    ],
  },
  {
    id: "eval-029",
    level: "B1",
    taskPrompt: "Compare a new café to an old one and mention when you go there.",
    cleanFr: "Ce nouveau café est meilleur que l'ancien et nous y allons chaque lundi.",
    injections: [
      {
        find: "meilleur",
        replace: "plus bon",
        subcategory: "comparison",
        note: "irregular comparative of bon is meilleur, not plus bon",
      },
      {
        find: "lundi",
        replace: "Lundi",
        subcategory: "spelling",
        note: "days of the week are lowercase in French",
      },
    ],
  },
  // Clean negative control (A2)
  {
    id: "eval-030",
    level: "A2",
    taskPrompt: "Describe your usual Sunday morning routine in one sentence.",
    cleanFr:
      "Le dimanche matin, je prépare un café, je lis les nouvelles et je fais une promenade dans le quartier.",
    injections: [],
  },
];

export function buildGoldenCase(seed: GoldenSeedCase): GoldenEvalCase {
  // Locate every injection in cleanFr first and verify uniqueness + non-overlap.
  const located = seed.injections.map((inj) => {
    const firstIdx = seed.cleanFr.indexOf(inj.find);
    if (firstIdx === -1) {
      throw new Error(`[${seed.id}] Substring not found in cleanFr: "${inj.find}"`);
    }
    const secondIdx = seed.cleanFr.indexOf(inj.find, firstIdx + 1);
    if (secondIdx !== -1) {
      throw new Error(`[${seed.id}] Substring appears multiple times in cleanFr: "${inj.find}"`);
    }
    const category = categoryOfSubcategory(inj.subcategory);
    if (!category) {
      throw new Error(`[${seed.id}] Unknown subcategory: "${inj.subcategory}"`);
    }
    return {
      ...inj,
      category,
      cleanStart: firstIdx,
      cleanEnd: firstIdx + inj.find.length,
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
  const uniqueSubcategories = new Set(
    cases.flatMap((c) => c.expectedErrors.map((e) => e.subcategory)),
  );

  console.log(`✅ Wrote ${cases.length} cases to ${outPath}`);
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

main();

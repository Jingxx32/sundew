/** TCF Canada Expression écrite: the three tasks, their word ranges and the exam's fixed copy. */
export type Tache = 1 | 2 | 3;

export const TACHES: readonly Tache[] = [1, 2, 3];

export const TACHE_RULES: Record<
  Tache,
  { kind: "Message" | "Article" | "Opinion"; minWords: number; maxWords: number; hint: string }
> = {
  1: { kind: "Message", minWords: 60, maxWords: 120, hint: "An email or note to someone" },
  2: { kind: "Article", minWords: 120, maxWords: 150, hint: "Tell an experience on a blog or forum" },
  3: { kind: "Opinion", minWords: 120, maxWords: 180, hint: "Sum up two documents, then argue" },
};

export const WRITING_EXAM_SECONDS = 3600;

export const TACHE3_INSTRUCTION =
  "Sum up the two viewpoints (40–60 words), then give your own opinion (80–120 words).";

export const SCORE_LABEL = "Estimated by AI — not an official score";

export function isTache(value: unknown): value is Tache {
  return value === 1 || value === 2 || value === 3;
}

/** "2026-12" → "December 2026". */
export function formatMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/* ------------------------------------------------------------------ */
/*  Practice scenarios (tcf_writing_scenarios)                          */
/* ------------------------------------------------------------------ */

export type ScenarioCategory = { code: string; label: string; hint: string };
export type ScenarioTag = { code: string; label: string };

/**
 * Each Tâche's categories, in display order, grouped by what practice can reuse: Tâche 1 by
 * what the message does (its required details), Tâche 2 by the kind of experience told (one
 * prepared story serves the category), Tâche 3 by the family of arguments the topic draws on.
 */
export const SCENARIO_CATEGORIES: Record<Tache, readonly ScenarioCategory[]> = {
  1: [
    { code: "INV", label: "Invite & propose", hint: "Invite, suggest a plan or ask for help" },
    { code: "DESC", label: "Describe & recommend", hint: "Present a place, a job or a thing" },
    { code: "AD", label: "Ads & public posts", hint: "Write or answer an ad, post to a paper or forum" },
    { code: "INSTR", label: "Instructions", hint: "Explain what to do, how to get there" },
    { code: "NARR", label: "Tell what happened", hint: "Narrate a past experience" },
    { code: "FORMAL", label: "Formal requests", hint: "Write to an agency, a company or a service" },
  ],
  2: [
    { code: "EVENT", label: "Events you attended", hint: "Festivals, shows, parties, fairs" },
    { code: "STUDYWORK", label: "Study, work & learning", hint: "Studying abroad, a new job, learning a language" },
    { code: "TRAVEL", label: "Trips, places & culture", hint: "A trip, a town, a country's habits" },
    { code: "CHANGE", label: "Life changes & new habits", hint: "A new hobby, a new diet, moving to the country" },
    { code: "ENGAGE", label: "Volunteering & testimonies", hint: "Volunteering, flat-sharing, hosting" },
    { code: "PEOPLE", label: "People you admire", hint: "An artist or a person who inspires you" },
    { code: "OPINION", label: "Opinion questions", hint: "Answer a question with your own experience" },
    { code: "LETTER", label: "Letters & messages", hint: "Complaints, proposals and other letters" },
  ],
  3: [
    { code: "KIDS", label: "Children & school", hint: "Development, autonomy, screens, parents' role" },
    { code: "WORK", label: "Work & studies", hint: "Productivity, well-being, equality, balance" },
    { code: "FOOD", label: "Food & consumption", hint: "Health, cost, local economy, environment" },
    { code: "CITY", label: "City, transport & environment", hint: "Pollution, quality of life, cost, getting around" },
    { code: "SOCIETY", label: "Society & ways of living", hint: "Social ties, loneliness, freedom, cost" },
  ],
};

/** Each Tâche's secondary filter: Tâche 1 a theme, Tâche 2 what the comment does, Tâche 3 the debate's shape. */
export const SCENARIO_TAGS: Record<Tache, readonly ScenarioTag[]> = {
  1: ["housing", "travel", "leisure", "sport", "work", "party", "study", "shopping"].map((code) => ({
    code,
    label: code[0].toUpperCase() + code.slice(1),
  })),
  2: [
    { code: "liked", label: "Why you liked it" },
    { code: "mixed", label: "Good and bad" },
    { code: "negative", label: "Disappointment" },
    { code: "convince", label: "Convince others" },
    { code: "opinion", label: "Take a stand" },
    { code: "inform", label: "Give information" },
  ],
  3: [
    { code: "measure", label: "For or against" },
    { code: "choice", label: "One or the other" },
    { code: "impact", label: "Effects" },
  ],
};

export const SCENARIO_REGISTERS = ["friend", "colleagues", "public", "formal"] as const;
export const REGISTER_LABELS: Record<(typeof SCENARIO_REGISTERS)[number], string> = {
  friend: "To a friend",
  colleagues: "To colleagues",
  public: "Public",
  formal: "Formal",
};
export const SCENARIO_FORMATS = ["reply", "free"] as const;

export function scenarioCategory(tache: Tache, code: string | undefined): ScenarioCategory | undefined {
  return SCENARIO_CATEGORIES[tache].find((category) => category.code === code);
}

export function scenarioTag(tache: Tache, code: string | undefined): ScenarioTag | undefined {
  return SCENARIO_TAGS[tache].find((tag) => tag.code === code);
}

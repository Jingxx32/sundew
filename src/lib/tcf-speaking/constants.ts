/** TCF Canada Expression orale bank: practice categories and secondary filters per Tâche. */
export type SpeakingBankTache = 2 | 3;
/** Tâche 1, the interview about oneself, has no prompts in the bank. */
export type SpeakingTache = 1 | SpeakingBankTache;

export type SpeakingCategory = { code: string; label: string; hint: string };
export type SpeakingTag = { code: string; label: string };

/**
 * Tâche 2 by the situation you ask about (one set of prepared questions serves a category),
 * Tâche 3 by the family of arguments the topic draws on.
 */
export const SPEAKING_CATEGORIES: Record<SpeakingBankTache, readonly SpeakingCategory[]> = {
  2: [
    { code: "HOUSING", label: "Housing & neighbours", hint: "Renting, flat-sharing, moving, the neighbourhood" },
    { code: "COURSES", label: "Courses & training", hint: "Language, cooking, art or driving lessons, workshops" },
    { code: "LEISURE", label: "Sport, leisure & culture", hint: "Clubs, gyms, cultural centres, libraries, outings" },
    { code: "TRAVEL", label: "Travel & holidays", hint: "Agencies, trips, cruises, stays abroad" },
    { code: "SETTLE", label: "Settling in Canada", hint: "Arriving, schools, local services, daily life" },
    { code: "WORK", label: "Work & colleagues", hint: "A job, a colleague's role, company life" },
    { code: "SERVICES", label: "Shopping & services", hint: "Buying, renting, restaurants, repairs" },
    { code: "HELP", label: "Family, care & favours", hint: "Babysitting, pet-sitting, celebrations, helping out" },
    { code: "ENGAGE", label: "Volunteering & associations", hint: "Associations, charities, community projects" },
  ],
  3: [
    { code: "WORK", label: "Work & careers", hint: "Jobs, salary, retirement, remote work" },
    { code: "EDU", label: "Education & learning", hint: "School, university, languages, diplomas" },
    { code: "TECH", label: "Technology & media", hint: "Internet, phones, social media, TV, video games" },
    { code: "MIGR", label: "Living abroad & integration", hint: "Moving abroad, immigrants, culture, languages" },
    { code: "HEALTH", label: "Health & lifestyle", hint: "Food, sport, stress, happiness, beauty" },
    { code: "ENV", label: "Environment, city & transport", hint: "Ecology, cars, public transport, city life" },
    { code: "FAMILY", label: "Family & relationships", hint: "Parents, children, friendship, living alone" },
    { code: "SOCIETY", label: "Society & policy", hint: "Laws, solidarity, tourism, celebrities, money" },
  ],
};

/** Tâche 2: who you are talking to. Tâche 3: the question's shape. */
export const SPEAKING_TAGS: Record<SpeakingBankTache, readonly SpeakingTag[]> = {
  2: [
    { code: "staff", label: "A professional" },
    { code: "friend", label: "A friend" },
    { code: "neighbour", label: "A neighbour" },
    { code: "colleague", label: "A colleague" },
    { code: "other", label: "Someone else" },
  ],
  3: [
    { code: "agree", label: "Agree or disagree" },
    { code: "opinion", label: "Give your view" },
    { code: "open", label: "Open question" },
  ],
};

function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Tâche 2: who "je" is, from the prompt's opening. */
export function speakingRoleTag(prompt: string): string {
  const s = fold(prompt).slice(0, 90);
  if (/\bvoisin/.test(s)) return "neighbour";
  if (/\bcollegue/.test(s)) return "colleague";
  if (/\bami\b|\bami\(e\)|\bamie\b/.test(s)) return "friend";
  if (/je travaille|employe|bibliothecaire|agent|responsable|conseiller|receptionniste|directeur|professeur|vendeu|gerant|proprietaire/.test(s))
    return "staff";
  return "other";
}

/** Tâche 3: how the question is asked. */
export function speakingShapeTag(prompt: string): string {
  const s = fold(prompt);
  if (/d ?accord|d’accord|affirmation/.test(s.replace(/'/g, " "))) return "agree";
  if (/qu.en pensez|que pensez-vous de|qu.en dites|donnez votre avis/.test(s)) return "opinion";
  return "open";
}

export function speakingCategory(tache: SpeakingBankTache, code: string | null | undefined): SpeakingCategory | undefined {
  return SPEAKING_CATEGORIES[tache].find((c) => c.code === code);
}

export function speakingTag(tache: SpeakingBankTache, code: string | null | undefined): SpeakingTag | undefined {
  return SPEAKING_TAGS[tache].find((t) => t.code === code);
}

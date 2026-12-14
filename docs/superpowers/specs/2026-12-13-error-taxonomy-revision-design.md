# Error taxonomy revision: draft for review

Status: **draft, not approved.** Nothing in the code has changed.

## Why

`src/lib/taxonomy.ts` says its leaves are mutually exclusive, but several of them overlap,
and some common A2–B1 writing errors have no leaf at all. When an error has no leaf, the AI
puts it in the nearest one, so the learner profile, the micro-drills and the grammar
library's "your errors on this point" become less accurate.

The taxonomy is also the vocabulary of error *causes*. A later "smart review" that groups
errors by cause would build on it, so the leaves should name causes a teacher would
recognise.

## Evidence

- **Usage data cannot settle this yet.** On 2026-12-13 the `errors` table held 30 rows:
  15 distinct errors from the sample-workspace essays, stored twice (the sample author and
  one copy). 28 of the 37 leaves have never been used. The judgments below come from French
  grammar, not from labelling statistics.
- **The grammar library already shows the gaps.** These entries in `src/lib/grammar-outline.ts`
  map to no leaf: plural of nouns, comparative and superlative, relative pronouns (two entries),
  demonstrative pronouns, possessive pronouns, the imperative, the gérondif, connectors (two
  entries) and the passive voice.
- **One leaf is already used differently from its label.** The outline maps possessive and
  demonstrative adjectives to `article_noun_mismatch`, which makes it a de facto
  determiner-form leaf.
- **All four `liaison_elision` rows are elisions** (`que il → qu'il`, `que à → qu'à`).
  Liaison is a feature of speech and cannot appear as a written error.

## Goals, non-goals, anti-goals

- **Goals:** leaves that do not overlap, a home for every common A2–B1 writing error, and a
  one-line rule per leaf telling the AI when to use it.
- **Non-goals:** a taxonomy for listening or speaking errors (liaison, numbers that are not
  recognised by ear). Those causes belong to a separate vocabulary, if smart review ever needs one.
- **Anti-goals:** more categories on the Progress page, a severity field, or a taxonomy so
  fine that the AI cannot label it consistently.

## Approaches considered

1. **Change the labels only.** Cheapest, but it fixes neither the overlaps nor the gaps.
2. **Rebalance the leaves and add definitions (recommended).** Keep the nine categories, so the
   Progress page and `CATEGORY_COLORS` stay unchanged. Merge or repurpose the overlapping leaves,
   add the missing causes, and give every leaf a "use when" rule plus a few global tie-break rules.
3. **Redesign around causes across all skills.** This belongs to the smart-review idea, which
   is not decided. Doing it now would mean redesigning before that idea is clear.

## The revised taxonomy (38 leaves, 9 categories unchanged)

Notation: *wrong → right*. "Not:" names the leaf to use instead.

### Grammar (verbs): 8

| Leaf | Use when | Example |
|---|---|---|
| `verb_form` **new, replaces `conjugation_present` + `conjugation_passe_compose`** | The tense or mood is right, but the form is not a valid form for that person. This covers every tense and mood, irregular stems, participle forms, the imperative, subjunctive formation, and endings that do not match the subject. Not: a valid form of another tense or mood (use a choice leaf); -er/-é/-ez (`er_e_ez_confusion`); être/avoir (`auxiliary_choice`). | *ils prend → ils prennent*, *j'ai prendu → j'ai pris*, *qu'il alle → qu'il aille* |
| `er_e_ez_confusion` **new** | The infinitive, past participle and vous form were swapped. They sound the same. This leaf always wins over `verb_form` and `homophone`. | *j'ai manger → j'ai mangé*, *je vais mangé → je vais manger*, *vous mangé → vous mangez* |
| `auxiliary_choice` | être vs avoir in compound tenses, pronominal verbs included. | *j'ai allé → je suis allé*, *je suis pris → j'ai pris* |
| `past_participle_agreement` | The auxiliary is right, but the participle does not agree with the être subject or with a preceding direct object. | *elle est allé → elle est allée*, *les photos que j'ai pris → prises* |
| `pc_vs_imparfait` | Passé composé vs imparfait in past narration. | *Quand je suis arrivé, il a plu → il pleuvait* |
| `futur_vs_conditionnel` | Futur vs conditionnel, including the tense sequence in si-clauses and polite requests. | *Je voudrai un café → Je voudrais*, *Si j'avais le temps, je viendrai → viendrais* |
| `subjonctif_basic` (key kept, definition narrowed) | Subjunctive vs indicative. The subjunctive is missing after a trigger, or is used where the indicative is required. A subjunctive that was chosen but formed wrongly is `verb_form`. | *Il faut que tu viens → viennes*, *Je pense qu'il soit là → qu'il est là* |
| `tense_choice` | Any other tense or mood choice: present in a past context, a missing plus-que-parfait, depuis + tense, agreement of tenses in reported speech. Use it only when no choice leaf above fits. | *Je dois rester → J'ai dû rester* |

### GenderAgreement: 4

| Leaf | Use when | Example |
|---|---|---|
| `noun_gender` | The noun's own gender is wrong, wherever it shows. This wins over the two leaves below when the root cause is the noun. | *la problème → le problème*, *un photo → une photo* |
| `noun_plural` **new** | The plural form of the noun itself is wrong: a missing -s/-x, or an irregular plural. Chinese has no plural marking, so this is a frequent cause. | *mes ami → mes amis*, *les chevals → les chevaux* |
| `adjective_agreement` | The noun's gender is right, but an adjective does not agree in gender or number. Indefinite adjectives (*tout/toute*, *quelques*) count here. | *des pommes rouge → rouges*, *la semaine prochain → prochaine* |
| `determiner_form` **replaces `article_noun_mismatch`** | The noun's gender is right, but a possessive, demonstrative or article form is wrong for it, including *son/sa* before a vowel and *son/leur*. Not: elision (*le arbre*). | *sa amie → son amie*, *ce hôtel → cet hôtel*, *leur enfants → leurs enfants* |

### Articles: 5 (unchanged keys)

| Leaf | Use when | Example |
|---|---|---|
| `definite_vs_indefinite` | le/la/les vs un/une/des: first mention, or a general statement. | *J'aime des chats → les chats* |
| `partitive` | Partitive articles, and *de/d'* after quantities or before a plural adjective. | *beaucoup des amis → beaucoup d'amis*, *des bons amis → de bons amis* |
| `article_omission` | A missing or extra article (professions, fixed expressions). | *Il est un médecin → Il est médecin*, *J'aime chocolat → le chocolat* |
| `negation_de_rule` | un/une/des/du → de after a negation. This wins over `partitive` when negation is the trigger. | *Je n'ai pas une voiture → pas de voiture* |
| `contraction` | à/de + le/les. Not: elision. | *à le → au*, *de les → des* |

### Prepositions: 4 (unchanged)

`verb_preposition` (a verb's preposition, including à/de or none before an infinitive:
*de reste → rester*), `place_preposition`, `time_preposition`, `general_preposition`
(for any other preposition error).

### Pronouns: 5

| Leaf | Use when | Example |
|---|---|---|
| `subject_pronoun` | Choice of subject pronoun: tu/vous, on, il/elle for things, *il est* vs *c'est*. | *Il est un bon film → C'est un bon film* |
| `object_pronoun` | Choice of direct or indirect object pronoun, its placement, and the order of two pronouns. Pronoun placement goes here, not in `word_order`. | *je le parle → je lui parle* |
| `y_en` | y / en. | *J'en pense → J'y pense* |
| `relative_pronoun` **new** | qui / que / dont / où / lequel. | *la fille que parle → qui parle*, *le livre que j'ai besoin → dont j'ai besoin* |
| `pronoun_form` **replaces `stressed_pronoun`, broader** | Stressed, demonstrative and possessive pronouns. | *avec il → avec lui*, *ma voiture et celui de Paul → celle de Paul*, *ta maison est plus grande que le mien → la mienne* |

### NegationQuestion: 2 (unchanged)

`negation_structure`, `question_formation`.

### Vocabulary: 3

| Leaf | Use when | Example |
|---|---|---|
| `wrong_word` | A real French word with the wrong meaning in context, including collocations and connectors with the wrong logic. Not: interference from another language. | *faire une décision → prendre*, *donc → mais* |
| `translation_interference` **replaces `anglicism`, broader** | A false friend, or a word or fixed phrase translated word for word from English or Chinese. A whole clause translated this way is `awkward_structure`. | *actuellement (meant "actually") → en fait*, *Je suis 20 ans → J'ai 20 ans* |
| `word_form` | The right word family, but the wrong part of speech. | *une décide → une décision*, *il chante bon → il chante bien* |

### Orthography: 4

| Leaf | Use when | Example |
|---|---|---|
| `accent` **absorbs `cedilla`** | An accent or cedilla is missing or wrong, and the result is not another real word. | *tres → très*, *francais → français* |
| `homophone` | The wrong spelling is itself another real word that sounds the same. This wins over `accent` and `spelling`. -er/-é/-ez goes to `er_e_ez_confusion`. | *a → à*, *ou → où*, *ces → ses*, *s'est → c'est* |
| `elision` **replaces `liaison_elision`** | A missing or wrong elision. | *que il → qu'il*, *le arbre → l'arbre*, *je ai → j'ai* |
| `spelling` | Any other spelling error, including capitalisation (days, months and nationality adjectives are lowercase). | *Lundi → lundi*, *apartement → appartement* |

### Syntax: 3

| Leaf | Use when | Example |
|---|---|---|
| `word_order` **absorbs `adjective_position`** | Word order, including adjective position and adverb placement. Not: pronoun placement (`object_pronoun`). | *une rouge pomme → une pomme rouge*, *j'ai mangé bien → j'ai bien mangé* |
| `comparison` **new** | Comparative and superlative structures. | *plus bon → meilleur*, *plus grand de moi → que moi* |
| `awkward_structure` | A clause that is grammatical but unnatural, often translated as a whole. A single word or fixed phrase goes to a Vocabulary leaf. A purely stylistic preference goes to `improvements[]`, not `errors[]`. | — |

## Change map

| Old leaf | New leaf | Reason |
|---|---|---|
| `conjugation_present`, `conjugation_passe_compose` | `verb_form` | Forms in other tenses had no home. |
| `article_noun_mismatch` | `determiner_form` | It overlapped `noun_gender`. The grammar outline already uses it for possessive and demonstrative forms. |
| `adjective_position` | `word_order` | Word order, not agreement. |
| `stressed_pronoun` | `pronoun_form` | Demonstrative and possessive pronouns had no home. |
| `anglicism` | `translation_interference` | It covers Chinese as well as English, and false friends move here from `wrong_word`. |
| `cedilla` | `accent` | Too narrow to stand alone. |
| `liaison_elision` | `elision` | Liaison cannot be a written error. |
| — | `er_e_ez_confusion`, `noun_plural`, `relative_pronoun`, `comparison` | Common causes with no leaf. |

All the other keys stay as they are. `subjonctif_basic` and `wrong_word` keep their keys
with narrower definitions.

Unlike the earlier chat summary, this draft **repurposes** `article_noun_mismatch` and `anglicism`
instead of merging them away. The outline's use of the first, and the value of "interference" as
a cause for smart review, made keeping them more useful.

## Global rules for the feedback prompt

The prompt currently lists only `id (Category: label)`. Add each leaf's "use when" line, and these rules:

1. One error, one leaf: pick the most specific cause.
2. If the written verb is a valid form of another tense or mood, use the choice leaf
   (`pc_vs_imparfait`, `futur_vs_conditionnel`, `subjonctif_basic`, `tense_choice`). If it is
   not a valid form, use `verb_form`.
3. -er / -é / -ez swaps are always `er_e_ez_confusion`.
4. If the wrong spelling is another real word with the same sound, use `homophone`.
5. If the noun's gender is wrong everywhere, use `noun_gender`. If a correctly gendered noun
   has a disagreeing determiner or adjective, use `determiner_form` or `adjective_agreement`.
6. A word or fixed phrase is a Vocabulary error. A whole clause is `awkward_structure`. Style
   only belongs in `improvements[]`.
7. Pronoun placement is `object_pronoun`, not `word_order`.

## What changes in the code

- `src/lib/taxonomy.ts`: new leaves, plus a definition per leaf (for example `{ label, useWhen }`
  instead of a plain label string). Update the header comment, which counts 37.
- `src/lib/ai/feedback.ts`: put the definitions and the global rules in the system prompt.
  The Zod enum follows the taxonomy automatically.
- `src/lib/actions/conjugation.ts` `ERROR_SUBCATEGORY_TENSES`: map `verb_form` to the present
  and passé composé, as the two old leaves did, and `er_e_ez_confusion` to the passé composé.
- `src/lib/grammar-outline.ts`: remap the entries. Possessive and demonstrative adjectives go to
  `determiner_form`; relative pronouns to `relative_pronoun`; comparative to `comparison`; plural
  of nouns to `noun_plural`; demonstrative and possessive pronouns to `pronoun_form`; present
  tense, subjunctive formation and the imperative to `verb_form`; adjective position to
  `word_order`. The stored `grammar_points.taxonomy_subcategories` follow when the points are
  regenerated or updated.
- `scripts/seed-rules.ts` and the `rules` table: one rule per new leaf, and remove or rename the
  retired ones.
- Data migration (SQL, idempotent) for `errors.subcategory` / `errors.rule_id`,
  `writing_tasks.target_grammar` and `rules`, using the change map. Today this touches only the
  sample-workspace rows.
- `src/lib/sample-workspace/fixtures/workspace.json`: `liaison_elision → elision`,
  `conjugation_passe_compose → verb_form`. Then run `npm run sample:check`.
- The Progress page, `category-styles.ts` and the learner profile need no change, because the
  categories are unchanged.

## Validation

There are no real errors to measure against, so write a labelled set of about 40 French
sentences: at least one per leaf, plus a pair for each tie-break rule. Run feedback on it with the
old and the new taxonomy, and compare how often the AI picks the intended leaf. Also re-run the two
sample essays. This uses only Nebius.

## Left to the builder

- The exact shape of the per-leaf definition in `taxonomy.ts`.
- The wording of the new rule texts in `seed-rules.ts`.
- Whether the data migration is a Drizzle migration in `drizzle/` or a one-off script.

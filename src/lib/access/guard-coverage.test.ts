import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

/** Bodies of exported async functions, keyed by name (each runs to the next export). */
function exportedBodies(file: string): Map<string, string> {
  const source = readFileSync(file, "utf8");
  const starts = [...source.matchAll(/^export async function (\w+)/gm)];
  return new Map(starts.map((m, i) => [m[1], source.slice(m.index, starts[i + 1]?.index ?? source.length)]));
}

const WHOLE_FILES: Array<{ file: string; feature: string; summaryReads?: string[] }> = [
  { file: "src/lib/actions/speaking-simulation.ts", feature: "ai" },
  { file: "src/lib/actions/tcf-speaking.ts", feature: "speaking" },
  { file: "src/lib/actions/quiz.ts", feature: "quiz" },
  { file: "src/lib/actions/cloze.ts", feature: "quiz" },
];

for (const { file, feature, summaryReads = [] } of WHOLE_FILES) {
  test(`${file}: every export is gated on ${feature}`, () => {
    const bodies = exportedBodies(file);
    assert.ok(bodies.size > 0, "no exports found");
    for (const [name, body] of bodies) {
      const pattern = summaryReads.includes(name) ? `canUse(user.access, "${feature}")` : `requireFeature("${feature}")`;
      assert.ok(body.includes(pattern), `${name} must call ${pattern}`);
    }
  });
}

const NOTEBOOK_AI_EXPORTS = ["getTutorThread", "proposeTutorCard", "addTutorCard", "generateNotebookReview"];

test("src/lib/actions/tcf-notebook.ts: AI paths are members-only, card reads and reviews use the practice scope", () => {
  const bodies = exportedBodies("src/lib/actions/tcf-notebook.ts");
  assert.ok(bodies.size > 0, "no exports found");
  for (const name of NOTEBOOK_AI_EXPORTS) assert.ok(bodies.has(name), `missing export ${name}`);
  for (const [name, body] of bodies) {
    const pattern = NOTEBOOK_AI_EXPORTS.includes(name) ? `requireFeature("tcf")` : "requireTcfPractice()";
    assert.ok(body.includes(pattern), `${name} must call ${pattern}`);
  }
});

const TCF_SUMMARY_READS = ["getTcfReviewCount", "listRecentTcfAttempts"];

test("src/lib/actions/tcf.ts: every export goes through the TCF practice scope", () => {
  const bodies = exportedBodies("src/lib/actions/tcf.ts");
  assert.ok(bodies.size > 0, "no exports found");
  for (const [name, body] of bodies) {
    // Summary reads return 0 / [] for a locked caller instead of throwing.
    const pattern = TCF_SUMMARY_READS.includes(name) ? "tcfAccessFor(" : "requireTcfPractice()";
    assert.ok(body.includes(pattern), `${name} must call ${pattern}`);
    assert.ok(!body.includes('requireFeature("tcf")'), `${name} must not bypass the scope`);
  }
});

test("src/lib/actions/tcf-writing.ts: every export goes through the TCF practice scope", () => {
  const bodies = exportedBodies("src/lib/actions/tcf-writing.ts");
  assert.ok(bodies.size > 0, "no exports found");
  for (const [name, body] of bodies) assert.ok(body.includes("requireTcfPractice()"), `${name} must call requireTcfPractice()`);
});

test("handInWritingExam saves the claim and the texts in one transaction", () => {
  const body = exportedBodies("src/lib/actions/tcf-writing.ts").get("handInWritingExam");
  assert.ok(body?.includes("db.transaction("), "a failed save must roll the claim back, so no text is lost");
});

test("retryWritingExamGrading checks the budget for every call it will start", () => {
  const body = exportedBodies("src/lib/actions/tcf-writing.ts").get("retryWritingExamGrading");
  assert.ok(body?.includes('hasAiBudget("generate", failed.length + 1)'), "retry must check feedback calls plus the score");
});

test("handInWritingExam checks the budget for a whole exam before grading", () => {
  const body = exportedBodies("src/lib/actions/tcf-writing.ts").get("handInWritingExam");
  assert.ok(body, "src/lib/actions/tcf-writing.ts has no export handInWritingExam");
  assert.ok(body.includes("hasAiBudget("), "handInWritingExam must call hasAiBudget");
});

test("markDictionaryWord checks the look-up source scope; Add to notebook is members-only", () => {
  const body = exportedBodies("src/lib/actions/dictionary.ts").get("markDictionaryWord");
  assert.ok(body, "src/lib/actions/dictionary.ts has no export markDictionaryWord");
  assert.ok(body.includes("assertLookupSource("), "markDictionaryWord must call assertLookupSource");
  assert.ok(body.includes('requireFeature("notebook")'), "markDictionaryWord must gate save on the notebook feature");
});

test("resolveLookup scopes TCF look-up sources", () => {
  const body = exportedBodies("src/lib/actions/vocabulary.ts").get("resolveLookup");
  assert.ok(body, "src/lib/actions/vocabulary.ts has no export resolveLookup");
  assert.ok(body.includes("tcfAccessFor("), "resolveLookup must pass the caller's TCF scope to its source check");
});

test("tcf pages gate through the practice scope", () => {
  for (const file of [
    "src/app/tcf/drill/page.tsx",
    "src/app/tcf/exam/page.tsx",
    "src/app/tcf/review/page.tsx",
    "src/app/tcf/writing/bank/page.tsx",
    "src/app/(main)/practice/exams/page.tsx",
    "src/app/(main)/practice/exams/[attemptId]/page.tsx",
    "src/app/tcf/writing/exam/page.tsx",
    "src/app/(main)/listening/page.tsx",
    "src/app/(main)/reading/page.tsx",
    "src/app/(main)/notebook/page.tsx",
  ])
    assert.ok(readFileSync(file, "utf8").includes("tcfPracticePageGate()"), `${file} must call tcfPracticePageGate()`);
});

test("media-url scopes shared exam assets", () => {
  assert.ok(readFileSync("src/app/api/media-url/route.ts", "utf8").includes("sampleSetCondition("));
});

/** [file, exported function, feature] — single gated exports inside otherwise open files. */
export const SINGLE_EXPORTS: Array<[string, string, string]> = [
  ["src/lib/actions/tasks.ts", "writeFromTcfPassage", "tcf"],
  ["src/lib/actions/tasks.ts", "generateWritingTask", "ai"],
  ["src/lib/actions/tasks.ts", "practiceFromPattern", "ai"],
  ["src/lib/actions/tasks.ts", "quickWrite", "ai"],
  ["src/lib/actions/tasks.ts", "createSubmission", "writing"],
  ["src/lib/actions/tasks.ts", "regenerateFeedback", "ai"],
  ["src/lib/actions/errors.ts", "createMicroDrill", "microDrill"],
  ["src/lib/actions/errors.ts", "retryMicroDrillFeedback", "microDrill"],
  ["src/lib/actions/documents.ts", "createDocument", "upload"],
  ["src/lib/actions/vocabulary.ts", "enrichEntry", "enrich"],
  ["src/lib/actions/vocabulary.ts", "reexplainInContext", "lookup"],
];

test("single gated exports", () => {
  for (const [file, name, feature] of SINGLE_EXPORTS) {
    const body = exportedBodies(file).get(name);
    assert.ok(body, `${file} has no export ${name}`);
    assert.ok(body.includes(`requireFeature("${feature}")`), `${name} must call requireFeature("${feature}")`);
  }
});

const GATED_FILES: Array<[string, string]> = [
  ["src/app/api/speaking/assess/route.ts", `requireFeature("ai")`],
  ["src/app/api/speaking/follow-ups/[followUpId]/route.ts", `requireFeature("ai")`],
  ["src/app/api/speaking/pronunciation/[practiceId]/route.ts", `requireFeature("ai")`],
  ["src/app/api/speaking/recordings/[assetId]/route.ts", `requireFeature("ai")`],
  ["src/app/api/speaking/sessions/[sessionId]/turns/route.ts", `requireFeature("ai")`],
  ["src/app/api/tcf/tutor/route.ts", `requireFeature("tcf")`],
  ["src/app/api/tcf/writing/coach/route.ts", `requireFeature("tcf")`],
  ["src/app/api/tcf/notebook-review/route.ts", `requireFeature("tcf")`],
  ["src/app/(main)/quiz/page.tsx", `pageGate("quiz")`],
  ["src/app/(main)/quiz/[setId]/page.tsx", `pageGate("quiz")`],
  ["src/app/(main)/speaking/page.tsx", `pageGate("speaking")`],
  ["src/app/(main)/speaking/bank/page.tsx", `pageGate("speaking")`],
  ["src/app/(main)/speaking/task-2/page.tsx", `pageGate("ai")`],
  ["src/app/(main)/speaking/sessions/[sessionId]/page.tsx", `pageGate("ai")`],
  ["src/app/(main)/speaking/sessions/[sessionId]/feedback/page.tsx", `pageGate("ai")`],
  ["src/app/(main)/speaking/[promptId]/script/page.tsx", `pageGate("speaking")`],
];

test("gated routes and pages call their guard", () => {
  for (const [file, call] of GATED_FILES) assert.ok(readFileSync(file, "utf8").includes(call), `${file} must call ${call}`);
});

/** [file, exported function] — AI actions that check the member's daily budget before writing anything. */
const AI_BUDGET_EXPORTS: Array<[string, string]> = [
  ["src/lib/actions/tasks.ts", "generateWritingTask"],
  ["src/lib/actions/tasks.ts", "practiceFromPattern"],
  ["src/lib/actions/tasks.ts", "quickWrite"],
  ["src/lib/actions/tasks.ts", "writeFromTcfPassage"],
  ["src/lib/actions/tasks.ts", "createSubmission"],
  ["src/lib/actions/tasks.ts", "regenerateFeedback"],
  ["src/lib/actions/errors.ts", "createMicroDrill"],
  ["src/lib/actions/errors.ts", "retryMicroDrillFeedback"],
  ["src/lib/actions/quiz.ts", "importQuizFromPdf"],
  ["src/lib/actions/quiz.ts", "parseQuizFromPastedText"],
  ["src/lib/actions/cloze.ts", "preparePodcastCloze"],
  ["src/lib/actions/speaking.ts", "generateScript"],
  ["src/lib/actions/tcf-notebook.ts", "proposeTutorCard"],
  ["src/lib/actions/tcf-notebook.ts", "addTutorCard"],
  ["src/lib/actions/tcf-notebook.ts", "generateNotebookReview"],
  ["src/lib/actions/vocabulary.ts", "enrichEntry"],
  ["src/lib/actions/vocabulary.ts", "reexplainInContext"],
  ["src/lib/actions/dictionary.ts", "generateEntryExtras"],
  ["src/lib/actions/dictionary.ts", "explainInSentence"],
  ["src/lib/actions/dictionary.ts", "createAiEntry"],
  ["src/lib/actions/tcf-writing.ts", "submitWritingBankTask"],
  ["src/lib/actions/tcf-writing.ts", "retryWritingExamGrading"],
  ["src/lib/actions/tcf-writing-coach.ts", "startWritingCoachSession"],
];

test("AI actions check the daily budget", () => {
  for (const [file, name] of AI_BUDGET_EXPORTS) {
    const body = exportedBodies(file).get(name);
    assert.ok(body, `${file} has no export ${name}`);
    assert.ok(body.includes("assertAiBudget("), `${name} must call assertAiBudget`);
  }
});

test("every AI call names its budget bucket", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"))
    .map((f) => `src/${f}`);
  const bare = files.filter((f) => /\b(getOpenAI|getChatAI)\(\)/.test(readFileSync(f, "utf8")));
  assert.deepEqual(bare, [], "getChatAI() and getOpenAI() need a bucket");
});

test("src/lib/actions/dictionary.ts: every export checks the user, AI exports are members-only", () => {
  const bodies = exportedBodies("src/lib/actions/dictionary.ts");
  assert.ok(bodies.size > 0, "no exports found");
  for (const [name, body] of bodies) {
    const ok =
      body.includes("requireUser()") ||
      body.includes('requireFeature("lookup")') ||
      body.includes('requireFeature("notebook")') ||
      body.includes("requireTcfPractice()");
    assert.ok(ok, `${name} must check the user`);
  }
});

/** Asserts each named export calls `aiPattern`, and every other export calls `otherPattern`. */
function assertSplit(file: string, aiExports: string[], aiPattern: string, otherPattern: string) {
  const bodies = exportedBodies(file);
  for (const name of aiExports) assert.ok(bodies.has(name), `${file} has no export ${name}`);
  for (const [name, body] of bodies) {
    if (aiExports.includes(name)) assert.ok(body.includes(aiPattern), `${name} must call ${aiPattern}`);
    else assert.ok(body.includes(otherPattern), `${name} must call ${otherPattern}`);
  }
}

test("speaking.ts: AI exports need ai, the rest need speaking", () => {
  assertSplit(
    "src/lib/actions/speaking.ts",
    ["generateScript", "startScriptSession", "finishScriptSession"],
    'requireFeature("ai")',
    'requireFeature("speaking")',
  );
});

test("createSubmission schedules AI feedback only for callers who may use ai", () => {
  const body = exportedBodies("src/lib/actions/tasks.ts").get("createSubmission");
  assert.ok(body, "src/lib/actions/tasks.ts has no export createSubmission");
  assert.ok(body.includes('canUse(user.access, "ai")'), 'createSubmission must check canUse(user.access, "ai")');
});

test("createScript writes a script without AI, for speaking users", () => {
  const body = exportedBodies("src/lib/actions/speaking.ts").get("createScript");
  assert.ok(body, "src/lib/actions/speaking.ts has no export createScript");
  assert.ok(!body.includes("assertAiBudget") && !body.includes("generateSpeakingScript"), "createScript must not call AI");
});

test("TCF AI endpoints and actions enforce sample scope for guests", () => {
  assert.ok(readFileSync("src/app/api/tcf/tutor/route.ts", "utf8").includes("assertTcfQuestionsInScope("));
  assert.ok(readFileSync("src/app/api/tcf/writing/coach/route.ts", "utf8").includes("assertTcfWritingTaskInScope("));
  assert.ok(exportedBodies("src/lib/actions/tcf-notebook.ts").get("getTutorThread")?.includes("assertTcfQuestionsInScope("));
  assert.ok(exportedBodies("src/lib/actions/tasks.ts").get("writeFromTcfPassage")?.includes("assertTcfQuestionsInScope("));
  assert.ok(exportedBodies("src/lib/actions/tcf-writing-coach.ts").get("getWritingCoachSession")?.includes("assertTcfWritingTaskInScope("));
  assert.ok(exportedBodies("src/lib/actions/tcf-writing-coach.ts").get("startWritingCoachSession")?.includes("assertTcfWritingTaskInScope("));
  for (const name of ["addCoachArticleEntry", "editCoachArticleEntry", "moveCoachArticleEntry", "removeCoachArticleEntry"]) {
    assert.ok(exportedBodies("src/lib/actions/tcf-writing-coach.ts").get(name)?.includes("assertTcfWritingTaskInScope("), name);
  }
});

test("podcast cloze validates public HTTP URLs on both prepare and confirm", () => {
  const bodies = exportedBodies("src/lib/actions/cloze.ts");
  assert.ok(bodies.get("preparePodcastCloze")?.includes("assertPublicHttpUrl("));
  assert.ok(bodies.get("confirmPodcastCloze")?.includes("assertPublicHttpUrl("));
});

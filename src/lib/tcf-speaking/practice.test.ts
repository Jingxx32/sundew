import assert from "node:assert/strict";
import test from "node:test";
import { checkGoals, choosePrompt, matchesTopic, skipTask } from "./practice";

test("goals are checked against their Tâche", () => {
  assert.deepEqual(checkGoals(3, ["closing", "position", "position"]), {
    ok: true,
    met: ["position", "closing"],
    missing: ["two_arguments", "objection"],
  });
  assert.deepEqual(checkGoals(2, ["five_questions", "objection"]), { ok: false, wrong: ["objection"] });
});

test("a topic matches without accents, in either language", () => {
  const fields = ["Le vélo est-il utile à l’école ?", "Is cycling useful at school?", null, "Education & learning"];
  for (const topic of ["velo", "École, vélo", "cycling school", "education", "  "]) assert.ok(matchesTopic(topic, fields), topic);
  assert.ok(!matchesTopic("vélo montagne", fields));
});

test("a short or unreadable topic does not match every prompt", () => {
  const fields = ["Que pensez-vous de la TV et du cœur des villes ?"];
  assert.ok(matchesTopic("TV", fields));
  assert.ok(matchesTopic("coeur", fields));
  assert.ok(!matchesTopic("IA", ["Les réseaux sociaux"]));
  assert.ok(!matchesTopic("电视", fields));
  assert.ok(!matchesTopic("AI", ["J’ai un nouvel appartement."]));
});

test("a topic matches words, not letters inside other words, and plurals count", () => {
  assert.ok(!matchesTopic("sport", ["Les transports et les passeports"]));
  assert.ok(!matchesTopic("art", ["Un appartement dans mon quartier, un article"]));
  assert.ok(matchesTopic("sport", ["Une équipe sportive"]));
  assert.ok(matchesTopic("pets", ["Looking after a pet"]));
  assert.ok(matchesTopic("voyage", ["Les voyages"]));
});

test("the least practised prompt comes first, and there is always one", () => {
  const prompts = [
    { id: "a", practised: 2 },
    { id: "b", practised: 1 },
    { id: "c", practised: 1 },
  ];
  assert.equal(choosePrompt(prompts, () => 0)?.id, "b");
  assert.equal(choosePrompt(prompts, () => 0.99)?.id, "c");
  assert.equal(choosePrompt([prompts[0]])?.id, "a");
  assert.equal(choosePrompt([]), null);
});

test("another prompt is never the one just turned down, unless it is the only one", () => {
  const [a, b] = [{ task: { id: "a" } }, { task: { id: "b" } }];
  assert.deepEqual(skipTask([a, b], "a"), [b]);
  assert.deepEqual(skipTask([a], "a"), [a]);
  assert.deepEqual(skipTask([a, b], undefined), [a, b]);
});

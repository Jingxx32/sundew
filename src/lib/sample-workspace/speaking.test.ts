import assert from "node:assert/strict";
import test from "node:test";
import { planSampleScripts } from "./speaking";

test("planSampleScripts keeps the newest script per prompt for the guest", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  let n = 0;
  const rows = planSampleScripts(
    [
      { promptId: "p1", content: "old", createdAt: new Date("2026-12-01") },
      { promptId: "p1", content: "new", createdAt: new Date("2026-12-02") },
      { promptId: "p2", content: "  ", createdAt: new Date("2026-12-03") },
      { promptId: "p3", content: "trois", createdAt: new Date("2026-12-01") },
    ],
    "guest",
    now,
    () => `id${++n}`,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows.find((r) => r.promptId === "p1")?.content, "new");
  assert.ok(rows.some((r) => r.promptId === "p3"));
  for (const row of rows) {
    assert.equal(row.userId, "guest");
    assert.equal(row.createdAt, now);
    assert.equal(row.profileSnapshot, null);
    assert.match(String(row.id), /^id\d$/);
  }
});

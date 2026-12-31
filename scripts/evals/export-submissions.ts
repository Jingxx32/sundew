/**
 * Export the 20 most recent graded submissions (content_fr + feedback_json)
 * to data/evals/ (gitignored) for manual error analysis.
 *
 * Usage:
 *   npx tsx scripts/evals/export-submissions.ts
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { mkdirSync, writeFileSync } from "fs";
import path from "path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, desc, eq, isNotNull } from "drizzle-orm";

import { submissions, writingTasks } from "../../src/lib/db/schema";
import { locateErrorSpan } from "../../src/lib/feedback/error-span";

const LIMIT = Number(process.argv[2] ?? 20);
const OUT_DIR = path.resolve(process.cwd(), "data", "evals");

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set in .env.local or .env");
  }

  const client = postgres(process.env.DATABASE_URL, { max: 1 });
  const db = drizzle(client);

  const rows = await db
    .select({
      id: submissions.id,
      submittedAt: submissions.submittedAt,
      wordCount: submissions.wordCount,
      estimatedLevel: submissions.estimatedLevel,
      contentFr: submissions.contentFr,
      feedbackJson: submissions.feedbackJson,
      taskPrompt: writingTasks.promptEn,
      difficulty: writingTasks.difficulty,
    })
    .from(submissions)
    .leftJoin(writingTasks, eq(submissions.taskId, writingTasks.id))
    .where(and(eq(submissions.feedbackStatus, "ready"), isNotNull(submissions.feedbackJson)))
    .orderBy(desc(submissions.submittedAt))
    .limit(LIMIT);

  await client.end();

  if (rows.length === 0) {
    console.log("No graded submissions found.");
    return;
  }

  mkdirSync(OUT_DIR, { recursive: true });

  const jsonPath = path.join(OUT_DIR, `submissions_${rows.length}.json`);
  writeFileSync(jsonPath, JSON.stringify(rows, null, 2), "utf8");

  let totalErrors = 0;
  let rawSpanMatches = 0;
  let recoveredSpanMatches = 0;

  const mdLines: string[] = [
    `# 过去 ${rows.length} 篇作文与批改结果人工阅读清单`,
    "",
    `> 导出时间：${new Date().toISOString()} ｜ 共 ${rows.length} 篇`,
    "> 阅读方式：逐篇读原文和 AI 报错，看到漏报、误报、分类不对、解释有问题、位置不对，直接记在每篇底部的「人工阅读笔记」里，先不分类。",
    "",
    "---",
    "",
  ];

  rows.forEach((row, index) => {
    const fb = row.feedbackJson!;
    const errors = fb.errors ?? [];
    const improvements = fb.improvements ?? [];
    const dateStr = row.submittedAt ? new Date(row.submittedAt).toISOString().slice(0, 10) : "unknown";

    mdLines.push(`## #${index + 1} (${dateStr} | Level: ${row.estimatedLevel ?? fb.overall_level_estimate} | ${row.wordCount} words)`);
    mdLines.push("");
    mdLines.push(`- **Submission ID:** \`${row.id}\``);
    if (row.taskPrompt) {
      mdLines.push(`- **Task Prompt:** ${row.taskPrompt.replace(/\s+/g, " ").trim()}`);
    }
    mdLines.push(`- **Summary:** ${fb.summary_en}`);
    mdLines.push("");
    mdLines.push("### 原文 (`content_fr`)");
    mdLines.push("");
    mdLines.push(row.contentFr);
    mdLines.push("");
    mdLines.push(`### AI 报错 (${errors.length} 条)`);
    mdLines.push("");

    if (errors.length === 0) {
      mdLines.push("_无报错_");
      mdLines.push("");
    } else {
      errors.forEach((err, ei) => {
        totalErrors += 1;
        const rawSlice = row.contentFr.slice(err.span.start, err.span.end);
        const rawOk = rawSlice === err.original;
        if (rawOk) rawSpanMatches += 1;

        const located = locateErrorSpan(
          row.contentFr,
          err.original,
          err.span.start,
          err.span.end,
          err.trigger_context,
        );
        const locatedSlice = located ? row.contentFr.slice(located.start, located.end) : null;
        const locOk = located !== null && locatedSlice === err.original;
        if (locOk) recoveredSpanMatches += 1;

        const spanStatus = rawOk
          ? `raw ✅ [${err.span.start}, ${err.span.end}]`
          : locOk
            ? `raw ❌ (got \`${rawSlice}\`) → fallback ✅ [${located!.start}, ${located!.end}]`
            : `raw ❌ (got \`${rawSlice}\`) → fallback ❌ (null)`;

        mdLines.push(
          `${ei + 1}. \`${err.original}\` → \`${err.correction}\`  —  **${err.category} / \`${err.subcategory}\`** (\`rule_id\`: \`${err.rule_id}\`)`,
        );
        mdLines.push(`   - **Span:** ${spanStatus}`);
        if (err.trigger_context) {
          mdLines.push(`   - **Context:** ${err.trigger_context}`);
        }
        mdLines.push(`   - **Explanation:** ${err.explanation_en}`);
      });
      mdLines.push("");
    }

    if (improvements.length > 0) {
      mdLines.push(`### 文笔建议 (` + `${improvements.length} 条)`);
      mdLines.push("");
      improvements.forEach((imp, ii) => {
        mdLines.push(`${ii + 1}. \`${imp.original}\` → \`${imp.suggestion}\` — ${imp.explanation_en}`);
      });
      mdLines.push("");
    }

    mdLines.push("> 📝 **人工阅读笔记：** ");
    mdLines.push("");
    mdLines.push("---");
    mdLines.push("");
  });

  const summaryHeader = [
    `## 导出快览（自动统计）`,
    `- 作文篇数：${rows.length}`,
    `- 总报错数：${totalErrors}`,
    `- LLM 原始 span 精确匹配：${rawSpanMatches}/${totalErrors} (${totalErrors ? ((rawSpanMatches / totalErrors) * 100).toFixed(1) : "0.0"}%)`,
    `- 经 \`locateErrorSpan\` 兜底后匹配：${recoveredSpanMatches}/${totalErrors} (${totalErrors ? ((recoveredSpanMatches / totalErrors) * 100).toFixed(1) : "0.0"}%)`,
    "",
    "---",
    "",
  ];

  mdLines.splice(6, 0, ...summaryHeader);

  const mdPath = path.join(OUT_DIR, `submissions_${rows.length}_review.md`);
  writeFileSync(mdPath, mdLines.join("\n"), "utf8");

  console.log(`Exported ${rows.length} submissions (${totalErrors} total errors).`);
  console.log(`Raw span exact match:      ${rawSpanMatches}/${totalErrors} (${totalErrors ? ((rawSpanMatches / totalErrors) * 100).toFixed(1) : "0.0"}%)`);
  console.log(`After locateErrorSpan:     ${recoveredSpanMatches}/${totalErrors} (${totalErrors ? ((recoveredSpanMatches / totalErrors) * 100).toFixed(1) : "0.0"}%)`);
  console.log(`JSON: ${jsonPath}`);
  console.log(`MD:   ${mdPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

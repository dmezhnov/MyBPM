#!/usr/bin/env bun
/**
 * The script lint (tools/lint-script.js: the rules of §0S of `MYBPM-IMPORTS.md`) as the grader of scripts a model produced:
 * the same findings as skills/mybpm-imports/scripts/lint-script.js, plus --json with counts for tools/grade-script-eval.bun.ts.
 *
 *   bun tools/validate-script.bun.ts <script.json> [--spec <spec.json>] [--json]
 *
 * The optional spec says what the task supplied, so the external ids can be checked:
 *   { "kind": "method" | "hook" | "process",
 *     "params":  { "<param id>": "Text" | "Number" | "Bool" | "Bo" },   // the method's parameters
 *     "fields":  { "<field code>": "Text" | "Number" | "Bool" | "Date" | "SingleSelect" | "Bo" | "TextLang" | "Any" },
 *     "arrows":  ["<targetArrowId>", …],
 *     "callees": { "<methodName>": ["<param id>", …] } }
 * Without a spec the external ids are not checked and the kind is guessed from the root block.
 */
import { docText } from "./docs.ts";
import { lintScript } from "./lint-script.js";

const args = Bun.argv.slice(2);
const at = args.indexOf("--spec"), specPath = at < 0 ? undefined : args.splice(at, 2)[1];
const file = args.find((a) => !a.startsWith("--"));
if (!file) { console.error("usage: bun tools/validate-script.bun.ts <script.json> [--spec spec.json] [--json]"); process.exit(2); }
const { findings, stats } = lintScript(await Bun.file(file).text(), await docText("MYBPM-IMPORTS.md"), specPath ? await Bun.file(specPath).json() : {});
const counts: Record<string, number> = { FATAL: 0, ERROR: 0, WARN: 0 };
for (const f of findings) counts[f.sev]++;
if (args.includes("--json")) console.log(JSON.stringify({ file, counts, stats, findings }, null, 1));
else {
  for (const f of findings) console.log(`${f.sev.padEnd(5)} [${f.rule}] ${f.msg}`);
  console.log(`${file}: ${counts.FATAL} FATAL / ${counts.ERROR} ERROR / ${counts.WARN} WARN — ${JSON.stringify(stats)}`);
}
process.exit(counts.FATAL || counts.ERROR ? 1 : 0);

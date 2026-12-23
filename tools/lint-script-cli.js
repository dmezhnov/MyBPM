/**
 * Template of skills/mybpm-imports/scripts/lint-script.js — `mise run skills-gen` replaces the marker lines below with
 * tools/lint-script.js (the rules) and the docText function of tools/lint-archive-cli.js, and writes the result into the skill.
 * Edit the rules there, the command line here; never edit the generated file. It runs under Node >= 18 and Bun, as CommonJS
 * and as an ES module — see tools/lint-archive-cli.js for why: no require, no top-level await.
 */
//@@HEADER@@
"use strict";
let fs, path;

//@@LINT_SCRIPT@@

//@@DOC_TEXT@@

(async () => {
  [fs, path] = await Promise.all([import("node:fs"), import("node:path")]);
  // --spec <file>: what the task supplied (parameters, fields, arrows, methods), so the ids from outside are checked too
  const args = process.argv.slice(2), at = args.indexOf("--spec"), spec = at < 0 ? undefined : args.splice(at, 2)[1];
  const [file, doc] = args;
  if (!file || (at >= 0 && !spec)) {
    console.error("usage: node lint-script.js <script.json> [MYBPM-IMPORTS.md | references/] [--spec <spec.json>]");
    process.exit(2);
  }
  const { findings } = lintScript(fs.readFileSync(file, "utf8"), docText(doc), spec ? JSON.parse(fs.readFileSync(spec, "utf8")) : {});
  console.log(findings.map((f) => `${f.sev} [${f.rule}] ${f.msg}`).join("\n") || "script lint: OK");
  // Exit 1 while a FATAL or ERROR line is left; a WARN is fixed or answered in the report.
  process.exit(findings.some((f) => f.sev !== "WARN") ? 1 : 0);
})().catch((e) => { console.error(e && e.message || e); process.exit(2); });

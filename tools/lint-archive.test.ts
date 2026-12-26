// The rights and the report rules of the form lint (MYBPM-IMPORTS.md 0.10, 0.10b): each fires on its bad shape and stays silent on the stand's own export.
import { expect, test } from "bun:test";
import { docText, lintBlocks, lintOf } from "./docs.ts";
import { fixture } from "./lint-case-set.ts";
import { FIXTURES, lintCases } from "./lint-cases.ts";

const doc = await docText("MYBPM-IMPORTS.md");
const lintArchive = lintOf(doc);
const lint = (jsonl: string, source?: string) => lintArchive(jsonl, doc, undefined, source).split("\n").filter((l) => l !== "form lint: OK");

const base = new Map<string, string[]>(), asSource = new Map<string, string[]>();
for (const f of FIXTURES) { const t = await fixture(f); base.set(f, lint(t)); asSource.set(f, lint(t, t)); }

test("the stand's own exports of rights have no defect about rights", () => {
  for (const f of FIXTURES.filter((f) => f.startsWith("rights-"))) expect(base.get(f)!.filter((l) => !l.startsWith("REMINDER ") && !/^probe_tabs(\.buttons\.btn_go)?: /.test(l))).toEqual([]);
});

test("rights without a BO line are an archive of their own", async () => {
  const l = (await fixture("rights-bo")).trimEnd().split("\n").filter((x) => /"@class":"[\w.]+\.(AccessStructDto|ExportStructInstanceDto)"/.test(x));
  expect(l).toHaveLength(2);
  expect(lint(l.join("\n") + "\n").filter((x) => !x.startsWith("REMINDER "))).toEqual([]);
});

test("the stand's own exports of reports have no line about a report but the BOs left out of the file", () => {
  const about = (f: string) => base.get(f)!.filter((l) => /^(REMINDER )?reports?[ :]/.test(l));
  expect(about("report-bo")).toEqual([]);
  expect(about("report-alone")).toEqual(['REMINDER reports: no BO line of probe_order, probe_client, probe_folder here, field codes and types not checked - check them on the stand, a wrong one gives a report that never opens (§1 "Reports")']);
});

test("no key of the stand's own exports is called invented or misplaced", () => {
  for (const f of FIXTURES) expect(base.get(f)!.filter((l) => /: key "/.test(l))).toEqual([]);
});

test("lintArchive copied without lintReports says that the reports are not checked", async () => {
  const alone = new Function(`${lintBlocks(doc).find((b) => b.text.startsWith("function lintArchive("))!.text}\nreturn lintArchive;`)() as typeof lintArchive;
  expect(alone(await fixture("report-alone"), doc)).toContain("report lines not checked - put the function lintReports of 0.10b beside this one (0.10b)");
  expect(alone(await fixture("rights-bo"), doc)).not.toContain("report lines");
});

for (const c of await lintCases()) test(`${c.base}: ${c.name}`, () => {
  const was = (c.source ? asSource : base).get(c.base)!, now = lint(c.jsonl, c.source);
  if (c.never) { for (const l of c.add) expect(now).toContain(l); for (const l of c.never) expect(now).not.toContain(l); return; }
  // the count of what the export carries unchanged moves with every change of an amendment: not what is tested here
  const own = (a: string[], b: string[]) => a.filter((l) => !b.includes(l) && !/left as exported; fix one only/.test(l)).sort();
  expect(own(now, was)).toEqual([...c.add].sort());
  expect(own(was, now)).toEqual([...c.gone].sort());
});

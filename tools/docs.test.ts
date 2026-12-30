/** Tests of the links between reference files and of the form lint cut out of the document (tools/docs.ts). Run: bun test ./tools/docs.test.ts (part of mise test). */
import { expect, test } from "bun:test";
import { SCRIPT_OVERRIDES, defaultsNote, overridesTable, withOverrides } from "./script-overrides.ts";
import { LINKS_BEGIN, docText, lintBlocks, lintCrashLine, lintOf, sectionRefs, withLinks, withoutLinks, type SectionIndex } from "./docs.ts";

const IMP = "MYBPM-IMPORTS.md", UI = "MYBPM-UI-API.md";
const index: SectionIndex = {
  [IMP]: new Map([["0.10", "03.md"], ["3", "07.md"], ["5b", "11.md"], ["8", "17.md"], ["0S.2a", "18.md"]]),
  [UI]: new Map([["R3", "01.md"], ["0U.5", "01.md"], ["3", "05.md"], ["5b", "08.md"], ["8", "16.md"], ["5g", "10.md"]]),
};
const refs = (text: string, doc: typeof IMP | typeof UI = IMP) => sectionRefs(text, doc, index).map((r) => `${r.doc === IMP ? "I" : "U"} ${r.id}`).sort();

test("a number both documents have is this document's own unless the other one is named", () => {
  expect(refs("see §8 and §5b")).toEqual(["I 5b", "I 8"]);
  expect(refs("see §8", UI)).toEqual(["U 8"]);
  expect(refs("(`MYBPM-UI-API.md` §8)")).toEqual(["U 8"]);
  expect(refs("`MYBPM-UI-API.md`\n§8")).toEqual(["U 8"]);
  expect(refs("IMPORTS §3", UI)).toEqual(["I 3"]);
});
test("a document's name covers the chain after it and nothing past the chain", () => {
  expect(refs("`MYBPM-UI-API.md` §8 «Check 1», §5b); then §3")).toEqual(["I 3", "U 5b", "U 8"]);
  expect(refs("`MYBPM-UI-API.md` has it, but §8 is here")).toEqual(["I 8"]);
});
test("a range after the name and a name after the section", () => {
  expect(refs("`MYBPM-IMPORTS.md` §3–§8", UI)).toEqual(["I 3", "I 8"]);
  expect(refs("floats into the hole (§3 of\n  `MYBPM-IMPORTS.md`)", UI)).toEqual(["I 3"]);
});
test("a section only the other document has needs no name", () => {
  expect(refs("R3, 0U.5 and §5g")).toEqual(["U 0U.5", "U 5g", "U R3"]);
});
test("code and unknown numbers are not references", () => {
  expect(refs("`§8`\n\n```js\n// §3\n```\nwait 0.10 s, 0.10 px, 0.10%, 0.7 px, v1.0.10, 10.10, §99")).toEqual([]);
  expect(refs("by 0.10.")).toEqual(["I 0.10"]);
});
test("the block links other files only, is stable when regenerated and is stripped exactly", () => {
  const body = "## 8. Import\n\nsee §8, 0.10, `MYBPM-UI-API.md` §8\n";
  const out = withLinks(body, "17.md", IMP, index);
  expect(out).toStartWith(LINKS_BEGIN);
  expect(out).toContain("[0.10](03.md)");
  expect(out).toContain("[8](../../mybpm-stand/references/16.md)");
  expect(out).not.toContain("](17.md)");
  expect(withLinks(out, "17.md", IMP, index)).toBe(out);
  expect(withoutLinks(out)).toBe(body);
  expect(withLinks("no references\n", "17.md", IMP, index)).toBe("no references\n");
});

const LINT = [
  "### 0.10 Check", "", "```js", "function lintArchive(jsonl) {", "return lintMore(jsonl);", "}", "```", "",
  "```js", "const example = 1;", "```", "",
  "### 0.10b More", "", "```js", "function lintMore(jsonl) {", "const o = JSON.parse(jsonl);", "return o.a.b;", "}", "```", ""].join("\n");
test("the form lint is every js block that opens with a lint function, and no other", () => {
  expect(lintBlocks(LINT).map((b) => [b.text.split("(")[0], b.line])).toEqual([["function lintArchive", 4], ["function lintMore", 16]]);
  expect(lintOf(LINT)('{"a":{"b":"ok"}}', LINT)).toBe("ok");
  expect(() => lintBlocks("```js\nfunction lintMore() {\n}\n```\n")).toThrow("no lintArchive block");
});
test("a crash of the lint names its line of the document, in whichever block it is", () => {
  const crash = (doc: string, jsonl: string) => { try { lintOf(doc)(jsonl, doc); } catch (e) { return lintCrashLine(doc, String((e as Error).stack)); } };
  expect(crash(LINT, "{}")).toBe(18);
  const first = LINT.replace("return lintMore(jsonl);", "return null.x;");
  expect(crash(first, "{}")).toBe(5);
  expect(lintCrashLine(LINT, "Error: x\n    at other (a.ts:9:1)")).toBeUndefined();
});
test("the document's own lint has both functions", async () => {
  expect(lintBlocks(await docText(IMP)).map((b) => b.text.split("(")[0])).toEqual(["function lintArchive", "function lintReports", "function lintKinds"]);
});

test("both documents and the tool descriptions name every setting a script may override", async () => {
  for (const doc of [IMP, UI] as const) expect((await docText(doc)).split(overridesTable()).length).toBe(2);
  const server = await Bun.file(`${import.meta.dir}/../mcp/mybpm-stand.ts`).text();
  for (const [tool, kind] of [["rights_read", "right"], ["rights_save", "right"], ["bo_read", "flag"], ["bo_fields_save", "flag"]] as const) {
    const line = server.split("\n").find((l) => l.includes(`{ name: "${tool}",`));
    expect(line).toContain(`defaultsNote("${kind}")`);
    for (const o of SCRIPT_OVERRIDES) if (o[kind]) expect(defaultsNote(kind)).toContain(o.by.replaceAll("`", ""));
  }
});
test("a stale table is made anew, a text without one is left alone", () => {
  const table = overridesTable(), stale = table.replace("| VIEW right of a tab |", "| old |");
  expect(withOverrides(`a\n${stale}\nb`)).toBe(`a\n${table}\nb`);
  expect(withOverrides("a")).toBe("a");
  expect(() => withOverrides(table.slice(0, 200))).toThrow("lacks");
});

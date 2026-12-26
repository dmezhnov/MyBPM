/**
 * The value kinds of the form lint (MYBPM-IMPORTS.md 0.10c by the marks of 0.4b): one set of tools/lint-cases.ts. Each value here
 * was imported on a stand: the wrong ones lost their whole archive line, the forgiven ones came in.
 */
import { caseSet, cls, fixture, wrongKind, type Line, type LintCase } from "./lint-case-set.ts";

export async function kindCases(): Promise<LintCase[]> {
  const { out, add } = caseSet<"rights-bo" | "rights-menu" | "keys-export">();
  const bad = async (base: "rights-bo" | "rights-menu" | "keys-export", c: string, path: string, v: unknown, want: string, lost: string, at = path, set?: (l: Line) => void) => {
    const change = (l: Line[]) => { const o = l.find((x) => cls(x) === c)!; if (set) set(o); else { const ks = path.split("."), k = ks.pop()!; ks.reduce((x, y) => x[y], o)[k] = v; } };
    const ls = (await fixture(base)).trimEnd().split("\n").map((x) => JSON.parse(x) as Line), n = ls.findIndex((x) => cls(x) === c), o = ls[n];
    const shown = at.endsWith("@class") ? String(v).split(".").pop() : v, name = o.code ?? o.menuItemCode ?? o.boCode ?? o.compositeId;
    const line = wrongKind(n + 1, `${c} ${name}`, at, shown, want, lost);
    await add(base, `wrong kind: ${c} ${at} ${JSON.stringify(v)}`, change, [line], [], false, []);
    await add(base, `wrong kind, in the source too: ${c} ${at} ${JSON.stringify(v)}`, change, [], [], change, [line]);
  };
  const BO = "the BO", RIGHTS = "the rights, a new BO comes in open to EVERYONE", S = "dynamicFields.Summa.", CASE = "one of UPPER, LOWER, NONE", CAT = "one of BO, BO_DICTIONARY, BO_COMPOSITE, BO_PANEL, BO_PROCESS";
  const OBJ = "an object {}", LIST = "a list []", NUM = "a number", INT = "a whole number", YES = "true or false", TEXT = "a text";
  for (const [p, v, w] of [["category", "NOPE", CAT], ["sortFieldOrder", "NOPE", "one of ASC, DESC, UNSET"], ["boTabs", [], OBJ], ["orderIndex", "abc", NUM], ["isTouchEnabled", "yes", YES], ["description", { rus: "x" }, TEXT], ["description", ["x"], TEXT], ["name", "x", OBJ],
    [S + "type", "NOPE", "a value of FIELD_TYPE (0.4b)"], [S + "isRequired", "yes", YES], [S + "gridPosition", [], OBJ], [S + "gridPosition.x", "abc", NUM], [S + "gridPosition.x", true, NUM], [S + "textCase", "NOPE", CASE], [S + "textCase", "none", CASE], [S + "textCase", "", CASE], [S + "textCase", 0, CASE],
    [S + "boFieldCodes", {}, LIST], [S + "boFieldCodes", "", LIST], [S + "fieldTabs", "", OBJ], [S + "groupingInfo", "", OBJ], [S + "tableColOrderIndex", 1e12, INT], ["dynamicFields.extra", "abc", OBJ]] as [string, unknown, string][]) await bad("rights-bo", "BoStructDto", p, v, w, BO);
  await bad("rights-bo", "BoStructDto", "", "abc", INT, BO, "boTabs.tab1", (o) => { o.boTabs = { tab1: "abc" }; });
  await bad("rights-bo", "BoStructDto", "", "code", "one of CODE, LABEL", BO, "dictionaryFields.0", (o) => { o.dictionaryFields = ["code"]; });
  for (const [p, v, w] of [["fieldAccessStructMap", [], OBJ], ["boAccessStruct.edit.denyAll", "yes", YES], ["boAccessStruct.edit.orgUnitIds", "x", LIST], ["boAccessStruct.edit.orgUnitIds", {}, LIST], ["boAccessStruct.edit", [], OBJ], ["boCategory", "NOPE", CAT]] as [string, unknown, string][]) await bad("rights-bo", "AccessStructDto", p, v, w, RIGHTS);
  for (const [p, v, w] of [["boPages", [], OBJ], ["boPages.isListEnabled", "yes", YES], ["menuItemName", { rus: "x" }, TEXT], ["orderIndex", "abc", NUM], ["accessGroup", [], OBJ]] as [string, unknown, string][]) await bad("rights-menu", "MenuItemStructDto", p, v, w, "the menu item");
  for (const [p, v, w] of [["fieldMap", [], OBJ], ["kind", "NOPE", "one of GENERAL, COMPANY, PERSON, DEPARTMENT, PERSON_GROUP"], ["sources", {}, LIST], ["fieldMap.name.storedValue", { a: 1 }, TEXT], ["fieldMap.name.isUnique", "yes", YES]] as [string, unknown, string][]) await bad("rights-menu", "ExportStructInstanceDto", p, v, w, "the record");
  const EXIT = "blocks.IzUvMyhftMuUy0OA.", BODY = "the script's body, it runs empty";
  for (const [p, v, w] of [["expressions", [], OBJ], ["blocks", [], OBJ], ["blocks.tI0CaIZHpHZeANp1.x", "abc", NUM], [EXIT + "exitType", "NOPE", "one of FROM_CIRCLE, FROM_CIRCLE_ITER, FROM_METHOD, FROM_METHOD_BY_ARROW"], [EXIT + "@class", "kz.greetgo.mybpm.reg.structure.model.bo.process.block.BlockNopeStruct", "a value of BLOCK_CLASS (0.4b)"]] as [string, unknown, string][]) await bad("keys-export", "ScriptDefStructDto", p, v, w, BODY);

  const never = (name: string, change: (f: Line, o: Line) => void) => add("rights-bo", `forgiven: ${name}`, (l) => { const o = l.find((x) => cls(x) === "BoStructDto")!; change(o.dynamicFields.Summa, o); }, [], [], false, undefined);
  for (const v of ["true", "True", 1, "", null]) await never(`isRequired ${JSON.stringify(v)}`, (f) => { f.isKindAddForSelect = v; });
  for (const k of ["params", "boFieldCodes", "groupingInfo", "textCase"]) await never(`${k} null`, (f) => { f[k] = null; });
  for (const v of [5, true]) await never(`description ${v}`, (_, o) => { o.description = v; });
  // an expression left empty in the IDE is exported with the bare class
  await add("keys-export", "forgiven: an empty expression", (l) => { l.find((x) => cls(x) === "ScriptDefStructDto")!.expressions.eMpTyExPr0000001 = { "@class": "kz.greetgo.mybpm.reg.structure.model.bo.process.expr.ExprStruct" }; }, [], [], false, ['line 4 (ScriptDefStructDto 5lFxIla0ygrtPfhs-METuX3jR6CxH46Gw): expressions.eMpTyExPr0000001.@class "ExprStruct", must be a value of EXPR_CLASS (0.4b) - the import drops the WHOLE line without a word: the script\'s body, it runs empty (§8 "One value of the wrong kind")']);
  await add("rights-bo", "null as a member of a list", (l) => { l.find((x) => cls(x) === "AccessStructDto")!.boAccessStruct.edit.orgUnitIds = [null]; }, ['FATAL line 4 (AccessStructDto probe_tabs): null as a member - boAccessStruct.edit.orgUnitIds.0: the analysis of the whole archive fails (§8 "One value of the wrong kind")'], [], false, []);
  return out;
}

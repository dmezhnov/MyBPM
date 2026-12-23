// The house-style rules of tools/lint-script.js (MYBPM-IMPORTS.md 0S.2a): each fires on its bad shape and stays silent on the good one.
import { expect, test } from "bun:test";
import { lintScript } from "./lint-script.js";
import { ascii, Script } from "./script-builder.ts";


/** The findings of a hook script: the 0S.2a and 0S.5 lines and every ERROR / FATAL. */
function check(s: Script, ...body: string[]): string[] {
  return lintScript(s.file(...body), undefined, { kind: "hook" }).findings
    .filter((f) => f.sev !== "WARN" || f.rule === "0S.2a" || f.rule === "0S.5").map((f) => `${f.sev} ${f.msg}`);
}
const one = (found: string[], part: string) => { expect(found).toHaveLength(1); expect(found[0]).toContain(part); };

test("the good example of 0S.2a: declarations in the loop, a reference written through, continue", () => {
  const s = new Script();
  const list = s.let("~Запросы~", s.field(s.self(), "requests"));
  expect(check(s, list, s.loop("#запрос#", s.value(s.ref(list)), (loop) => {
    const no = s.let("~Регистрационный №~", s.field(s.ref(loop), "reg_no"));
    const has = s.let("#есть номер?#", s.expr({ type: "ExprOp", opType: "Not", leftExprId: s.act(s.value(s.ref(no)), "F-isEmpty-K-FIX-T-String") }));
    return [no, has, s.if(s.ref(has), s.next(loop)), s.set(s.value(s.ref(no)), s.text("1"))];
  }))).toEqual([]);
});

test("a path written twice", () => {
  const s = new Script();
  one(check(s, s.set(s.value(s.field(s.self(), "a")), s.text("1")), s.set(s.value(s.field(s.self(), "a")), s.text("2"))), "ЭТА ИНСТАНЦИЯ.a written 2 times");
});

test("a path from a reassigned variable may be another record: silent", () => {
  const s = new Script();
  const row = s.let("#строка#", s.value(s.field(s.self(), "first")));
  expect(check(s, row, s.set(s.value(s.field(s.ref(row), "a")), s.text("1")), s.set(s.ref(row), s.value(s.field(s.self(), "second"))),
    s.set(s.value(s.field(s.ref(row), "a")), s.text("1")))).toEqual([]);
});

test("a constant after logic belongs to the header, a value computed after an assignment does not", () => {
  const s = new Script();
  const a = s.let("~А~", s.field(s.self(), "a"));
  one(check(s, a, s.set(s.value(s.ref(a)), s.text("1")), s.let("#новое#", s.value(s.ref(a))), s.let("#итог#", s.text(""))), '"#итог#" declared after logic');
});

test("a random suffix, a real code", () => {
  const s = new Script();
  one(check(s, s.let("#рук x1y2#", s.text("")), s.let("#форма a7#", s.text(""))), 'random suffix "x1y2"');
});

test("a condition of four parts, a magic number", () => {
  const s = new Script();
  const x = s.let("#сумма#", s.num("1"));
  const more = () => s.op("More", s.ref(x), s.num("0"));
  one(check(s, x, s.if(s.op("And", more(), more(), more(), more()), s.set(s.ref(x), s.num("2")))), "a condition of 4 parts");
  const m = new Script();
  const y = m.let("#сумма#", m.num("1.5"));
  one(check(m, y, m.if(m.op("More", m.ref(y), m.num("0.5")), m.set(m.ref(y), m.num("2")))), "magic number 0.5");
});

test("a body copied into two branches; two uses of a module are not a copy", () => {
  const build = (s: Script, name: string) => {
    const on = s.let(name, s.expr({ type: "ExprValue", exprValueType: "CONST", constType: "Boolean", value: "yes" }));
    const x = s.let("#сумма#", s.num("1"));
    const use = () => s.if(s.ref(on), s.set(s.ref(x), s.num("2")), s.set(s.ref(x), s.num("3")));
    return [on, x, use(), use()];
  };
  const copy = new Script(), module = new Script();
  one(check(copy, ...build(copy, "#включено?#")), "the same body 2 times");
  expect(check(module, ...build(module, "|Пересчёт|"))).toEqual([]);
});

test("values of a wrong shape are lines, not a crash; a cycle does not hang", () => {
  const file = (blocks: unknown, expressions: unknown) => lintScript(ascii({ copiedType: "SCRIPT_BLOCKS", mouseX: 1, mouseY: 1, startBlockIds: ["a"], blocks, expressions }), undefined).findings.map((f) => f.msg);
  expect(file({ a: null }, 5)).toContain("blocks.a is not an object");
  expect(file({ a: { type: 7, branches: [] } }, {})).toContain("block a.type is not a string");
  expect(file({ a: { type: "BlockIf", ifExprId: "x", thenBlockId: "a" } }, { x: { type: "ExprOp", opType: "And", leftExprId: "x", rightExprId: "x" } })).toContain("block a reached more than once");
  expect(lintScript("[1", undefined).findings).toEqual([{ sev: "FATAL", rule: "0S.3", msg: "not JSON" }]);
});

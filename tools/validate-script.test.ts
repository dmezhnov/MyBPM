// The house-style rules of tools/validate-script.bun.ts (MYBPM-IMPORTS.md 0S.2a): each fires on its bad shape and stays silent on the good one.
import { afterAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises"; // Bun has no recursive directory removal
import { tmpdir } from "node:os"; // no Bun API for the temp folder

const dir = `${tmpdir()}/validate-script-test-${process.pid}`;
afterAll(() => rm(dir, { recursive: true, force: true }));

type Dto = Record<string, unknown>;
/** A hook script built from statements; `run` returns the 0S.2a warnings and every ERROR / FATAL. */
class Script {
  n = 0; blocks: Record<string, Dto> = {}; expressions: Record<string, Dto> = {};
  id() { return `t${String(++this.n).padStart(4, "0")}`.padEnd(16, "0"); }
  block(d: Dto) { const i = this.id(); this.blocks[i] = d; return i; }
  expr(d: Dto) { const i = this.id(); this.expressions[i] = d; return i; }
  text(value: string) { return this.expr({ type: "ExprValue", exprValueType: "CONST", constType: "String", value }); }
  num(value: string) { return this.expr({ type: "ExprValue", exprValueType: "CONST", constType: "BigDecimal", value }); }
  ref(varBlockId: string) { return this.expr({ type: "ExprValue", exprValueType: "VAR_REF", varBlockId }); }
  self() { return this.expr({ type: "ExprValue", exprValueType: "THIS_PROCESS", constType: "BoiRefCode" }); }
  act(leftExprId: string, actId: string) { return this.expr({ type: "ExprAct", leftExprId, actId }); }
  field(of: string, code: string) { return this.act(of, `F-${code}-K-DYN-S-boi_fields`); }
  value(of: string) { return this.act(of, "F-VALUE-K-DYN-R-D-S-boi_fields"); }
  op(opType: string, leftExprId: string, rightExprId: string, ...more: string[]) {
    return this.expr({ type: "ExprOp", opType, leftExprId, rightExprId, more: Object.fromEntries(more.map((exprId, i) => [this.id(), { opType, order: 10 * (i + 1), exprId }])) });
  }
  let(varName: string, valueExprId: string) { return this.block({ type: "BlockNewVar", varName, valueExprId }); }
  set(leftExprId: string, rightExprId: string) { return this.block({ type: "BlockAssign", leftExprId, rightExprId }); }
  if(ifExprId: string, ...then: string[]) { return this.block({ type: "BlockIf", ifExprId, thenBlockId: this.chain(then) }); }
  chain(ids: string[]) { ids.forEach((x, i) => { if (ids[i + 1]) this.blocks[x].downBlockId = ids[i + 1]; }); return ids[0]; }
  loop(elementVarName: string, srcExprId: string, body: (loop: string) => string[]) {
    const i = this.block({ type: "BlockForeach", elementVarName, srcExprId });
    this.blocks[i].bodyBlockId = this.chain(body(i));
    return i;
  }
  next(circleBlockId: string) { return this.block({ type: "BlockExit", exitType: "FROM_CIRCLE_ITER", circleBlockId }); }
  async run(...body: string[]): Promise<string[]> {
    const start = this.chain([this.block({ type: "BlockFixEntryPoint" }), ...body, this.block({ type: "BlockExit", exitType: "FROM_METHOD" })]);
    const json = JSON.stringify({ copiedType: "SCRIPT_BLOCKS", mouseX: 1, mouseY: 1, startBlockIds: [start], blocks: this.blocks, expressions: this.expressions })
      .replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    const at = `${dir}/${crypto.randomUUID()}`;
    await Bun.write(`${at}.json`, json);
    await Bun.write(`${at}.spec.json`, JSON.stringify({ kind: "hook" }));
    const p = Bun.spawnSync(["bun", `${import.meta.dir}/validate-script.bun.ts`, `${at}.json`, "--spec", `${at}.spec.json`, "--json"]);
    if (!p.stdout.length) throw new Error(`the validator printed nothing (exit ${p.exitCode}): ${p.stderr}`);
    const { findings } = JSON.parse(p.stdout.toString()) as { findings: { sev: string; rule: string; msg: string }[] };
    return findings.filter((f) => f.sev !== "WARN" || f.rule === "0S.2a" || f.rule === "0S.5").map((f) => `${f.sev} ${f.msg}`);
  }
}
const one = (found: string[], part: string) => { expect(found).toHaveLength(1); expect(found[0]).toContain(part); };

test("the good example of 0S.2a: declarations in the loop, a reference written through, continue", async () => {
  const s = new Script();
  const list = s.let("~Запросы~", s.field(s.self(), "requests"));
  expect(await s.run(list, s.loop("#запрос#", s.value(s.ref(list)), (loop) => {
    const no = s.let("~Регистрационный №~", s.field(s.ref(loop), "reg_no"));
    const has = s.let("#есть номер?#", s.expr({ type: "ExprOp", opType: "Not", leftExprId: s.act(s.value(s.ref(no)), "F-isEmpty-K-FIX-T-String") }));
    return [no, has, s.if(s.ref(has), s.next(loop)), s.set(s.value(s.ref(no)), s.text("1"))];
  }))).toEqual([]);
});

test("a path written twice", async () => {
  const s = new Script();
  one(await s.run(s.set(s.value(s.field(s.self(), "a")), s.text("1")), s.set(s.value(s.field(s.self(), "a")), s.text("2"))), "ЭТА ИНСТАНЦИЯ.a written 2 times");
});

test("a path from a reassigned variable may be another record: silent", async () => {
  const s = new Script();
  const row = s.let("#строка#", s.value(s.field(s.self(), "first")));
  expect(await s.run(row, s.set(s.value(s.field(s.ref(row), "a")), s.text("1")), s.set(s.ref(row), s.value(s.field(s.self(), "second"))),
    s.set(s.value(s.field(s.ref(row), "a")), s.text("1")))).toEqual([]);
});

test("a constant after logic belongs to the header, a value computed after an assignment does not", async () => {
  const s = new Script();
  const a = s.let("~А~", s.field(s.self(), "a"));
  one(await s.run(a, s.set(s.value(s.ref(a)), s.text("1")), s.let("#новое#", s.value(s.ref(a))), s.let("#итог#", s.text(""))), '"#итог#" declared after logic');
});

test("a random suffix, a real code", async () => {
  const s = new Script();
  one(await s.run(s.let("#рук x1y2#", s.text("")), s.let("#форма a7#", s.text(""))), 'random suffix "x1y2"');
});

test("a condition of four parts, a magic number", async () => {
  const s = new Script();
  const x = s.let("#сумма#", s.num("1"));
  const more = () => s.op("More", s.ref(x), s.num("0"));
  one(await s.run(x, s.if(s.op("And", more(), more(), more(), more()), s.set(s.ref(x), s.num("2")))), "a condition of 4 parts");
  const m = new Script();
  const y = m.let("#сумма#", m.num("1.5"));
  one(await m.run(y, m.if(m.op("More", m.ref(y), m.num("0.5")), m.set(m.ref(y), m.num("2")))), "magic number 0.5");
});

test("a body copied into two branches; two uses of a module are not a copy", async () => {
  const build = (s: Script, name: string) => {
    const on = s.let(name, s.expr({ type: "ExprValue", exprValueType: "CONST", constType: "Boolean", value: "yes" }));
    const x = s.let("#сумма#", s.num("1"));
    const use = () => s.if(s.ref(on), s.set(s.ref(x), s.num("2")), s.set(s.ref(x), s.num("3")));
    return [on, x, use(), use()];
  };
  const copy = new Script(), module = new Script();
  one(await copy.run(...build(copy, "#включено?#")), "the same body 2 times");
  expect(await module.run(...build(module, "|Пересчёт|"))).toEqual([]);
});

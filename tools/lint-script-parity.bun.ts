#!/usr/bin/env bun
/**
 * Parity of the two script lints: tools/lint-script.js and its hand port skills/mybpm-imports/scripts/lint_script.py must
 * print the same text for the same script, and neither may crash. Bases: the worked example of MYBPM-IMPORTS.md 0S.10 and
 * scripts built here (loops, modules, branches, a process, a method with parameters); each case is a base with 0–3 seeded
 * mutations (a key deleted or set to a value of another shape, a value taken from elsewhere, an id pointed at another
 * block or expression, a name or an enum swapped, broken JSON). Every `add(…)` of the lint must fire at least once over
 * the run: a rule no case reaches is not compared, so it fails like a difference.
 *
 *   bun tools/lint-script-parity.bun.ts [--cases N] [--seed S] [--python python3]
 *
 * Exit 0 — all equal, every rule reached; 1 — a difference, a crash or a rule not reached (the first failures are saved to
 * dist/lint-script-parity/fail-<n>.json); 2 — no python.
 */
import { $ } from "bun";
import { docText } from "./docs.ts";
import { ascii, Script } from "./script-builder.ts";

const ROOT = `${import.meta.dir}/..`, OUT = `${ROOT}/dist/lint-script-parity`;
const arg = (n: string) => { const i = Bun.argv.indexOf(n); return i > 0 ? Bun.argv[i + 1] : undefined; };
const total = Number(arg("--cases") ?? 4000), seed = Number(arg("--seed") ?? 1), python = arg("--python") ?? "python3";
if (!Bun.which(python)) { console.error(`lint-script-parity: no ${python} on PATH`); process.exit(2); }
await $`rm -rf ${OUT} && mkdir -p ${OUT}`.quiet();
const doc = await docText("MYBPM-IMPORTS.md");
// the lint reads only the actIds of the document: the lines that hold one, so thousands of cases take seconds
const acts = doc.split("\n").filter((l) => l.includes("F-")).join("\n");
await Bun.write(`${OUT}/MYBPM-IMPORTS.md`, acts);

// the lint with a counter before every add(…): which rules the cases reach
const source = await Bun.file(`${ROOT}/tools/lint-script.js`).text();
const sites: string[] = [], fired = new Set<number>();
const counted = source.replace("export function", "function").replace(/\badd\("(FATAL|ERROR|WARN)", ("[^"]+", .*)/g, (_, sev, rest) => { sites.push(`${sev} ${rest.slice(0, 90)}`); return `reach$(${sites.length - 1}), add("${sev}", ${rest}`; });
const lint = new Function("reach$", `${counted}\nreturn lintScript;`)((n: number) => fired.add(n)) as typeof import("./lint-script.js").lintScript;

// --- bases
type Base = { name: string; file: any; spec: any };
const bases: Base[] = [];
const example = doc.slice(doc.indexOf("### 0S.10 ")).match(/```json\n([\s\S]*?)\n```/)?.[1];
if (!example) { console.error("MYBPM-IMPORTS.md 0S.10: no worked example"); process.exit(2); }
const PARAMS = { "KJC71su~DqnMxD7z": "Bo", "0du0wJobopgISW6H": "Text" };
bases.push({ name: "example", file: JSON.parse(example), spec: {} });
const bare = JSON.parse(example), hatId = bare.startBlockIds[0];
bare.startBlockIds = [bare.blocks[hatId].downBlockId]; delete bare.blocks[hatId];
bases.push({ name: "body", file: bare, spec: { kind: "method", params: PARAMS, fields: { code: "Text" } } });
const build = (name: string, spec: any, make: (s: Script) => string[]) => { const s = new Script(); bases.push({ name, spec, file: JSON.parse(s.file(...make(s))) }); };
const yes = (s: Script) => s.expr({ type: "ExprValue", exprValueType: "CONST", constType: "Boolean", value: "yes" });
build("loop", { kind: "hook", fields: { items: "Bo", a: "Text", n: "Number", ok: "Bool" } }, (s) => {
  const list = s.let("~Список~", s.field(s.self(), "items"));
  return [list, s.loop("#запись#", s.value(s.ref(list)), (l) => [s.let("~А~", s.field(s.ref(l), "a")),
    s.if(s.op("And", s.op("More", s.value(s.field(s.ref(l), "n")), s.num("0.5")), s.value(s.field(s.ref(l), "ok")), s.value(s.field(s.ref(l), "ok")), s.value(s.field(s.ref(l), "ok"))), s.next(l)),
    s.set(s.value(s.field(s.ref(l), "a")), s.text("1"))]), s.let("#рук x1y2#", s.text("")), s.let("~Б~", s.field(s.self(), "a"))];
});
build("copies", { kind: "hook" }, (s) => {
  const on = s.let("|Пересчёт|", yes(s)), flag = s.let("#включено#", yes(s)), sum = s.let("#Сумма#", s.num("1")), t = s.let("text", s.text(""));
  const body = () => [s.set(s.ref(sum), s.num("2")), s.set(s.value(s.field(s.self(), "a")), s.text("x")), s.let("#итог#", s.text(""))];
  return [on, flag, sum, t, s.if(s.ref(on), ...body()), s.if(s.ref(on), ...body()), s.if(s.ref(flag), ...body()), s.if(s.ref(flag), ...body())];
});
build("process", { kind: "process", arrows: ["arrow00000000001", "arrow00000000002"] }, (s) => {
  const cut = s.expr({ type: "ExprAct", leftExprId: s.text("abc"), actId: "F-substring-K-FIX-T-String", argExprIds: { startIndex: s.num("0"), endIndex: s.num("1") } });
  const exit = (targetArrowId: string) => s.block({ type: "BlockExit", exitType: "FROM_METHOD_BY_ARROW", targetArrowId });
  const branch = s.block({ type: "BlockIf", ifExprId: s.op("Eq", s.num("1"), s.num("1")), thenBlockId: exit("arrow00000000001"),
    branches: { [s.id()]: { order: 10, hasExpr: true, exprId: s.op("Less", s.op("Less", s.num("1"), s.num("2")), s.num("3")), blockId: exit("arrow00000000002") }, [s.id()]: { order: 20, blockId: exit("arrow00000000003") } } });
  return [s.let("#часть#", cut), branch];
});
build("one-arrow", { kind: "process", arrows: ["arrow00000000001"] }, (s) => [s.block({ type: "BlockExit", exitType: "FROM_METHOD_BY_ARROW", targetArrowId: "arrow00000000001" })]);
build("calls", { kind: "hook", callees: { sum: ["p000000000000001"] }, fields: { a: "Text" } }, (s) => {
  const call = (funcName: string, ...keys: string[]) => s.expr({ type: "ExprCall", funcName, args: Object.fromEntries(keys.map((k, i) => [k, { name: "x", order: i, exprId: s.num("1") }])) });
  const type = () => s.expr({ type: "ExprValue", exprValueType: "CONST", constType: "BoRefCode", boCode: "X" });
  return [s.let("#a#", call("sum", "p000000000000001")), s.let("#б#", call("sum", "wrong", "wrong2")), s.let("#в#", call("other")),
    s.let("#г#", s.act(s.act(type(), "F-b-K-DYN-S-bo_fields"), "F-createNopeFilter-K-FIX-T-BoFieldRefCode")), s.let("#д#", s.act(s.self(), "F-nope-K-FIX-T-String")),
    s.set(s.field(s.self(), "zz"), s.op("Concat", s.field(s.self(), "a"), s.text(""))), s.let("#е#", s.field(type(), "a")),
    s.let("#ж#", s.act(s.self(), "CO_CODE-x-F-y-K-DYN-S-boi_fields"))];
});
build("odd", { kind: "hook", params: { p000000000000001: "Text" } }, (s) => {
  const not = s.op("Not", yes(s), yes(s)), bad = s.act(s.text("a"), "F-isEmpty-K-FIX-T-String");
  s.expressions[bad].argExprIds = { x: 1 };
  return [s.let("#а#", s.ref("p000000000000001")), s.let("#а#", not), s.let("#б?#", bad), s.let("#или?#", s.op("OrEq", s.text("a"), s.text("b"))), s.loop("#а#", s.num("2"), () => []),
    s.block({ type: "BlockIf", ifExprId: yes(s), branches: { [s.id()]: { order: 10, hasExpr: true } } })];
});

// --- seeded mutations
let st = seed >>> 0 || 1;
const rnd = () => { st = (st + 0x6d2b79f5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const ODD = [null, "", 0, 1.5, 1e21, true, false, {}, [], "x", "0", "7", "constructor", "__proto__", { type: 1 }, ["a"]];
const WORDS = ["BlockFunc", "BlockIf", "BlockExit", "BlockNewVar", "ExprOp", "ExprAct", "ExprValue", "FROM_METHOD", "FROM_CIRCLE", "FROM_CIRCLE_ITER", "FROM_METHOD_BY_ARROW", "VAR_REF", "CONST", "THIS_PROCESS",
  "Not", "OrEq", "Eq", "Less", "And", "Plus", "Concat", "Boolean", "Date", "BigDecimal", "maybe", "yes", "0,5", "2.0", "#имя", "~Поле~", "#Имя#", "#ок?#", "#İ#", "#name#", "|М|", "i", "#a7#", "#ф 7f3#", "#д\n1#",
  "F-isEmpty-K-FIX-T-String", "F-VALUE-K-DYN-R-D-S-boi_fields", "F-x.y-K-DYN-S-boi_fields", "F-a\nb-K-DYN-S-boi_fields", "F-DELETE-K-DYN-R-D-S-boi_fields", "F-createContainsAnyFilter-K-FIX-T-BoFieldRefCode", "\ud83d\ude00"];
type Slot = { parent: any; key: string | number };
const slots = (v: any, out: Slot[] = []): Slot[] => { if (v && typeof v === "object") for (const k of Object.keys(v)) { out.push({ parent: v, key: k }); slots(v[k], out); } return out; };
function mutate(b: Base): { text: string; spec: any } {
  const f = structuredClone(b.file);
  let n = Math.floor(rnd() * 4), text: string | undefined;
  for (; n > 0; n--) {
    const all = slots(f); if (!all.length) break;
    const r = rnd(), ids = [...Object.keys(f.blocks ?? {}), ...Object.keys(f.expressions ?? {})];
    const links = all.filter(({ key }) => /ExprId$|BlockId$|exprId|blockId/.test(String(key)));
    const { parent, key } = r < 0.35 && links.length ? pick(links) : pick(all);
    if (r < 0.35) parent[key] = pick(ids.length ? ids : ["x"]);
    else if (r < 0.5) delete parent[key];
    else if (r < 0.62) parent[key] = structuredClone(pick(ODD));
    else if (r < 0.85) parent[key] = pick(WORDS);
    else if (r < 0.9) { const o = pick(all); if (typeof o.parent[o.key] !== "object") parent[key] = o.parent[o.key]; }
    else if (r < 0.94 && !Array.isArray(parent)) parent[pick(["7", "0", "extra", "downBlockId", "rightExprId", "4294967295"])] = parent[key] && typeof parent[key] === "object" ? structuredClone(parent[key]) : parent[key];
    else if (r < 0.97 && [f.blocks, f.expressions].every((m) => m && typeof m === "object")) { const [from, to] = rnd() < 0.5 ? [f.blocks, f.expressions] : [f.expressions, f.blocks]; const k = pick(Object.keys(from).length ? Object.keys(from) : ["x"]); to[k] = structuredClone(from[k] ?? null); }
    else text = pick(["", "[]", "null", "{", "7", '{"a":NaN}', `${ascii(f)} x`, JSON.stringify(f), `\n${ascii(f)}\n`, "{}"]);
  }
  return { text: text ?? ascii(f), spec: rnd() < 0.8 ? b.spec : pick([{}, { kind: "method" }, { kind: "hook" }, { kind: "process" }, { kind: "method", params: PARAMS }]) };
}
const cases = [...bases.map((b) => ({ name: b.name, text: ascii(b.file), spec: b.spec })), ...Array.from({ length: total }, () => { const b = pick(bases); return { name: b.name, ...mutate(b) }; })];

// --- run both
const proc = Bun.spawn([python, `${ROOT}/tools/lint-script-parity-runner.py`, `${OUT}/MYBPM-IMPORTS.md`], { stdin: new Blob([cases.map((c) => JSON.stringify({ text: c.text, spec: c.spec })).join("\n") + "\n"]), stdout: "pipe", stderr: "inherit" });
const answers = (await new Response(proc.stdout).text()).trim().split("\n").map((l) => JSON.parse(l) as { out?: string; err?: string });
if ((await proc.exited) || answers.length !== cases.length) { console.error(`lint-script-parity: python exit ${proc.exitCode}, answered ${answers.length} of ${cases.length}`); process.exit(2); }
let bad = 0;
for (const [n, c] of cases.entries()) {
  let js: string;
  try { js = lint(c.text, acts, c.spec).findings.map((f) => `${f.sev} [${f.rule}] ${f.msg}`).join("\n") || "script lint: OK"; } catch (e) { js = `CRASH ${(e as Error).stack}`; }
  const py = answers[n].out ?? `CRASH ${answers[n].err}`;
  if (js === py && !js.startsWith("CRASH")) continue;
  if (++bad > 5) continue;
  await Bun.write(`${OUT}/fail-${n}.json`, JSON.stringify({ ...c, js, python: py }, null, 1));
  const a = js.split("\n"), b = py.split("\n");
  console.error(`case ${n} (${c.name}) → ${OUT}/fail-${n}.json`);
  for (const l of a.filter((l) => !b.includes(l)).slice(0, 3)) console.error(`  js:     ${l}`);
  for (const l of b.filter((l) => !a.includes(l)).slice(0, 3)) console.error(`  python: ${l}`);
}
const silent = sites.filter((_, i) => !fired.has(i));
for (const l of silent) console.error(`no case reaches: ${l}`);
console.log(`lint-script-parity: ${bases.length} bases, ${cases.length} cases, seed ${seed} — ${cases.length - bad} equal, ${bad} different or crashed; ${sites.length - silent.length} of ${sites.length} rules reached`);
process.exit(bad || silent.length ? 1 : 0);

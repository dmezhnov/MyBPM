/**
 * The script lint: a Block IDE script (the clipboard JSON of Part II of MYBPM-IMPORTS.md) against the rules of §0S that a
 * program can see — the 0S.11 self-check, 0S.9, the enum values, the actId catalogue, the 0S.2a house style.
 *
 * The ONE source of these rules in JavaScript: `mise run skills-gen` puts it inside the command line of
 * tools/lint-script-cli.js as skills/mybpm-imports/scripts/lint-script.js, tools/validate-script.bun.ts and the MCP server
 * (script_write) import it. skills/mybpm-imports/scripts/lint_script.py is its hand port: after a change here port it,
 * run `mise run lint-script-parity`, set the port's marker to the hash `mise test` prints.
 *
 * No Node, no Bun: plain ES2022, so it runs anywhere. It never throws on odd input: the first step turns every value of a
 * wrong shape into an ERROR line and drops it, the rules below see only well-shaped blocks and expressions.
 */
export function lintScript(text, doc, spec = {}) {
  // Severity: FATAL — the IDE / server is expected to reject the file or be damaged by it; ERROR — it pastes but is wrong;
  // WARN — house style and suspicious-but-legal shapes. `rule` names the section that explains it.
  const findings = [], add = (sev, rule, msg) => { findings.push({ sev, rule, msg }); };
  const done = (blocks, expressions) => ({ findings, stats: { blocks, expressions } });
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const q = (v) => (v === undefined ? "(missing)" : `"${v}"`);

  // ---- 0S.3: pure ASCII, JSON, the envelope
  const nonAscii = text.match(/[^\x00-\x7f]/gu);
  if (nonAscii) add("ERROR", "0S.3", `${nonAscii.length} non-ASCII characters (first «${nonAscii[0]}») — write them as \\uXXXX escapes`);
  let s;
  try { s = JSON.parse(text); } catch { add("FATAL", "0S.3", "not JSON"); return done(0, 0); }
  if (!isObj(s)) { add("FATAL", "0S.3", "the file is not a JSON object"); return done(0, 0); }
  const ENVELOPE = ["copiedType", "mouseX", "mouseY", "startBlockIds", "blocks", "expressions"];
  for (const k of ENVELOPE) if (!(k in s)) add("FATAL", "0S.3", `envelope lacks "${k}"`);
  for (const k of Object.keys(s)) if (!ENVELOPE.includes(k)) add("WARN", "0S.3", `extra envelope key "${k}"`);
  if ("copiedType" in s && s.copiedType !== "SCRIPT_BLOCKS") add("FATAL", "0S.3", "copiedType is not SCRIPT_BLOCKS");

  // ---- shapes: a value of another shape is reported and dropped
  const strings = (where, o, keys, to) => { for (const k of keys) {
    if (!(k in o) || o[k] === null) continue;
    if (typeof o[k] === "string") to[k] = o[k]; else add("ERROR", "0S.5", `${where}.${k} is not a string`);
  } };
  const entries = (where, m) => {
    if (m === undefined || m === null) return [];
    if (!isObj(m)) { add("ERROR", "0S.5", `${where} is not an object keyed by id`); return []; }
    return Object.entries(m);
  };
  const objects = (where, m) => entries(where, m).filter(([k, v]) => {
    if (!isObj(v)) add("ERROR", "0S.5", `${where}.${k} is not an object`);
    return isObj(v);
  });
  const order = (o) => (typeof o.order === "number" ? o.order : 0);
  const B = new Map(), E = new Map();
  for (const [id, b] of objects("blocks", s.blocks)) {
    const w = `block ${id}`, n = { branches: [], params: [] };
    strings(w, b, ["type", "exitType", "varName", "elementVarName", "circleBlockId", "targetArrowId", "downBlockId", "thenBlockId",
      "bodyBlockId", "valueExprId", "leftExprId", "rightExprId", "ifExprId", "srcExprId", "returnExprId"], n);
    for (const [k, v] of objects(`${w}.branches`, b.branches)) {
      const br = { key: k, order: order(v), hasExpr: v.hasExpr === true };
      strings(`${w}.branches.${k}`, v, ["blockId", "exprId"], br); n.branches.push(br);
    }
    for (const [k, v] of objects(`${w}.params`, b.params)) n.params.push([k, isObj(v.type) && typeof v.type.type === "string" ? v.type.type : "Any"]);
    B.set(id, n);
  }
  for (const [id, e] of objects("expressions", s.expressions)) {
    const w = `expression ${id}`, n = { more: [], argIds: [], args: [], hasValue: "value" in e };
    strings(w, e, ["type", "exprValueType", "constType", "opType", "leftExprId", "rightExprId", "actId", "varBlockId", "funcName",
      "boCode", "boiId", "fieldCode", "optionId"], n);
    if (typeof e.value === "string") n.value = e.value;
    for (const [k, v] of objects(`${w}.more`, e.more)) {
      const m = { key: k, order: order(v) }; strings(`${w}.more.${k}`, v, ["opType", "exprId"], m); n.more.push(m);
    }
    for (const [k, v] of entries(`${w}.argExprIds`, e.argExprIds)) {
      if (typeof v === "string") n.argIds.push([k, v]); else add("ERROR", "0S.5", `${w}.argExprIds.${k} is not an expression id`);
    }
    for (const [k, v] of objects(`${w}.args`, e.args)) { const a = { key: k }; strings(`${w}.args.${k}`, v, ["exprId"], a); n.args.push(a); }
    E.set(id, n);
  }
  const starts = Array.isArray(s.startBlockIds) ? s.startBlockIds : [];
  if (starts.length !== 1) add("ERROR", "0S.3", `startBlockIds must hold ONE id, has ${starts.length}`);
  const root = typeof starts[0] === "string" ? starts[0] : "";
  if (starts.length && !B.has(root)) add("ERROR", "0S.3", "startBlockIds names no block of the file");

  // ---- 0S.4 ids: format, one namespace
  const seen = new Map();
  const claim = (id, where) => {
    if (!/^[A-Za-z0-9@~]{16}$/.test(id)) add("ERROR", "0S.4", `${where} id "${id}" is not 16 chars of [A-Za-z0-9@~]`);
    if (seen.has(id)) add("ERROR", "0S.4", `id "${id}" used twice (${seen.get(id)} and ${where})`);
    seen.set(id, where);
  };
  for (const id of B.keys()) claim(id, "block");
  for (const id of E.keys()) claim(id, "expression");
  for (const [id, b] of B) for (const br of b.branches) claim(br.key, `branch of ${id}`);
  for (const [id, e] of E) for (const m of e.more) claim(m.key, `more of ${id}`);

  // ---- enum values (0S.9 rule 13; §12a)
  const BLOCKS = ["BlockFixMethod", "BlockFixEntryPoint", "BlockNewVar", "BlockAssign", "BlockIf", "BlockForeach", "BlockExit", "BlockFunc"];
  const EXITS = ["FROM_METHOD", "FROM_CIRCLE", "FROM_CIRCLE_ITER", "FROM_METHOD_BY_ARROW"];
  const CONSTS = ["String", "BigDecimal", "Boolean", "Date", "GeoPoint", "BoRefCode", "BoiRefCode", "SingleSelectRefCode", "Enum",
    "JavaObjectFactories", "ScriptMethodRef", "PrintFormRef", "ReportRefCode"];
  const MATH = ["Plus", "Minus", "Mul", "Div"], LOGIC = ["And", "Or", "Xor"], ORDER = ["Less", "LessEq", "More", "MoreEq"];
  const OPS = ["Concat", ...MATH, ...LOGIC, "Not", ...ORDER, "Eq", "NotEq", "OrEq", "AndNotEq"];
  const moreOk = (op) => (op === "Concat" ? ["Concat"] : op === "Eq" ? ["OrEq"] : op === "NotEq" ? ["AndNotEq"]
    : [MATH, LOGIC, ORDER].find((g) => g.includes(op)) ?? []);
  for (const [id, b] of B) {
    if (!BLOCKS.includes(b.type)) add("FATAL", "0S.9/13", `block ${id} type ${q(b.type)}`);
    if (b.type === "BlockExit" && !EXITS.includes(b.exitType)) add("FATAL", "0S.9/13", `block ${id} exitType ${q(b.exitType)}`);
    if (b.type === "BlockFunc") add("WARN", "§12a", `block ${id} BlockFunc — old panel only`);
  }
  for (const [id, e] of E) {
    if (!["ExprValue", "ExprOp", "ExprAct", "ExprCall", "ExprFunc"].includes(e.type)) add("FATAL", "0S.9/13", `expression ${id} type ${q(e.type)}`);
    if (e.type === "ExprValue") {
      if (!["CONST", "VAR_REF", "THIS_PROCESS"].includes(e.exprValueType)) add("FATAL", "0S.9/13", `expression ${id} exprValueType ${q(e.exprValueType)}`);
      if (e.exprValueType === "CONST" && !CONSTS.includes(e.constType)) add("FATAL", "0S.9/13", `expression ${id} constType ${q(e.constType)}`);
      if (e.exprValueType === "CONST" && e.hasValue && e.value === undefined) add("ERROR", "0S.6", `expression ${id} value is not a string`);
      if (e.constType === "Boolean" && e.value !== undefined && e.value !== "yes" && e.value !== "no") add("ERROR", "0S.6", `expression ${id} Boolean value "${e.value}" (yes/no)`);
    }
    if (e.type === "ExprOp") {
      if (!OPS.includes(e.opType)) add("FATAL", "0S.9/13", `expression ${id} opType ${q(e.opType)}`);
      for (const m of e.more) {
        if (!OPS.includes(m.opType)) add("FATAL", "0S.9/13", `more of ${id} opType ${q(m.opType)}`);
        else if (!moreOk(e.opType).includes(m.opType)) add("ERROR", "§12a", `more of ${id}: ${q(e.opType)} cannot continue with ${m.opType}`);
      }
      if (e.opType === "Not" && e.rightExprId) add("ERROR", "0S.6", `expression ${id} Not is unary (leftExprId only)`);
      if (e.opType === "OrEq" || e.opType === "AndNotEq") add("ERROR", "0S.6", `expression ${id} ${e.opType} only inside more`);
    }
  }

  // ---- 0S.11/2–3: dangling ids, every expression referenced exactly once
  const refs = new Map(), parentOf = new Map();
  let tree = true; // the graph is a tree: the rules that walk whole subtrees run only then
  const refExpr = (eid, from, kind, slot) => {
    if (eid === undefined) return;
    if (!E.has(eid)) { add("ERROR", "0S.11/2", `${from}.${slot} → "${eid}" is not an expression`); return; }
    refs.set(eid, (refs.get(eid) ?? 0) + 1);
    parentOf.set(eid, { kind, id: from, slot });
  };
  for (const [id, b] of B) {
    for (const k of ["valueExprId", "leftExprId", "rightExprId", "ifExprId", "srcExprId", "returnExprId"]) refExpr(b[k], id, "block", k);
    for (const br of b.branches) refExpr(br.exprId, id, "block", "branch");
  }
  for (const [id, e] of E) {
    refExpr(e.leftExprId, id, "expr", "leftExprId"); refExpr(e.rightExprId, id, "expr", "rightExprId");
    for (const m of e.more) refExpr(m.exprId, id, "expr", "more");
    for (const [k, v] of e.argIds) refExpr(v, id, "expr", `arg:${k}`);
    for (const a of e.args) refExpr(a.exprId, id, "expr", "call-arg");
  }
  for (const id of E.keys()) {
    const n = refs.get(id) ?? 0;
    if (n === 0) add("ERROR", "0S.11/3", `expression ${id} is never referenced (orphan)`);
    if (n > 1) { add("ERROR", "0S.6", `expression ${id} referenced ${n} times (must be a tree)`); tree = false; }
  }
  const kids = (e) => [e.leftExprId, e.rightExprId, ...e.more.map((m) => m.exprId), ...e.argIds.map((a) => a[1]), ...e.args.map((a) => a.exprId)]
    .filter((x) => x !== undefined && E.has(x));
  const own = (b) => [b.valueExprId, b.leftExprId, b.rightExprId, b.ifExprId, b.srcExprId, b.returnExprId, ...b.branches.map((x) => x.exprId)]
    .filter((x) => x !== undefined && E.has(x));

  // ---- kind of the script, its parameters
  const FIELD = "-K-DYN-S-boi_fields", VALUE = "F-VALUE-K-DYN-R-D-S-boi_fields";
  const isRef = (e) => e.type === "ExprAct" && (e.actId ?? "").endsWith(FIELD);
  const rootType = B.get(root)?.type;
  const kind = spec.kind ?? (rootType === "BlockFixEntryPoint" ? "process" : "method");
  const hat = rootType === "BlockFixMethod";
  const params = new Map(Object.entries(spec.params ?? {}));
  if (hat) for (const [k, t] of B.get(root).params) if (!params.has(k)) params.set(k, t);
  if (kind === "process" && rootType !== "BlockFixEntryPoint") add("ERROR", "0S.5", `a process script starts with BlockFixEntryPoint, root is ${q(rootType)}`);
  if (kind === "hook" && rootType !== "BlockFixEntryPoint") add("WARN", "0S.12/7", `a hook body normally starts with its BlockFixEntryPoint, root is ${q(rootType)}`);
  if (kind === "method" && rootType === "BlockFixEntryPoint") add("ERROR", "0S.5", "a method body has no BlockFixEntryPoint");
  // a hat stays only on the 7b / archive route, which is the route for a body reading a Bo parameter (0S.9 rule 4)
  const boParamRead = (e) => { const l = E.get(e.leftExprId); return isRef(e) && l !== undefined && l.exprValueType === "VAR_REF" && params.get(l.varBlockId) === "Bo"; };
  if (hat && ![...E.values()].some(boParamRead)) add("WARN", "0S.12/1", "the method hat is still in the file — a body paste strips it (a hat never pastes)");

  // ---- 0S.11/1 reachability, 4–5 scope and names: walk the chains
  const NUMBER_ACTS = ["F-length-K-FIX-T-String", "F-convertToBigDecimal-K-FIX-T-String", "F-intPart-K-FIX-T-BigDecimal", "F-fractionPart-K-FIX-T-BigDecimal",
    "F-abs-K-FIX-T-BigDecimal", "F-round-K-FIX-T-BigDecimal", "F-roundFractionPart-K-FIX-T-BigDecimal", "F-COUNT-K-DYN-R-D-S-boi_fields"];
  const BOOL_ACTS = ["F-isEmpty-K-FIX-T-String", "F-doesItMatchARegularExpression-K-FIX-T-String", "F-isOdd-K-FIX-T-BigDecimal", "F-isEven-K-FIX-T-BigDecimal", "F-contains-K-FIX-T-String"];
  const TYPES = { String: "Text", BigDecimal: "Number", Boolean: "Bool", BoiRefCode: "Bo", BoRefCode: "BoType", SingleSelectRefCode: "SingleSelect", Date: "Date" };
  const reached = new Map(), decl = new Map(), rootChain = []; // decl: declaring block id → { name, type }
  let exitsFromMethod = 0;
  const fieldOf = (actId) => /^F-([\s\S]+)-K-DYN-S-boi_fields$/.exec(actId ?? "")?.[1];
  const typeOf = (eid) => {
    const e = eid === undefined ? undefined : E.get(eid);
    if (!e) return "Any";
    if (e.type === "ExprValue") {
      if (e.exprValueType === "CONST") return Object.hasOwn(TYPES, e.constType ?? "") ? TYPES[e.constType] : "Any";
      if (e.exprValueType === "THIS_PROCESS") return "Bo";
      if (e.exprValueType === "VAR_REF") return params.get(e.varBlockId) ?? decl.get(e.varBlockId)?.type ?? "Any";
    }
    if (e.type === "ExprOp") return MATH.includes(e.opType) ? "Number" : e.opType === "Concat" ? "Text" : "Bool";
    if (e.type === "ExprAct") {
      if (NUMBER_ACTS.includes(e.actId)) return "Number";
      if (BOOL_ACTS.includes(e.actId)) return "Bool";
      if (e.actId === VALUE) { const f = fieldOf(E.get(e.leftExprId)?.actId); return f && spec.fields && Object.hasOwn(spec.fields, f) ? spec.fields[f] : "Any"; }
      if (/^F-(?:substring|toLower|toUpper|trim|replaceByTemplate)[\s\S]*-K-FIX-T-String$/.test(e.actId ?? "")) return "Text";
    }
    return "Any";
  };
  const checkScope = (bid, b, scope) => {
    const visible = new Set(scope.values()), stack = own(b), met = new Set();
    while (stack.length) {
      const eid = stack.pop();
      if (met.has(eid)) continue;
      met.add(eid);
      const e = E.get(eid);
      if (e.type === "ExprValue" && e.exprValueType === "VAR_REF" && !params.has(e.varBlockId) && !visible.has(e.varBlockId)) {
        if (!hat && !spec.params) add("WARN", "0S.11/4", `VAR_REF ${eid} → ${q(e.varBlockId)} out of scope (a parameter?)`);
        else add("ERROR", "0S.11/4", `VAR_REF ${eid} → ${q(e.varBlockId)} is neither a parameter nor a visible variable (block ${bid})`);
      }
      stack.push(...kids(e));
    }
  };
  const walk = (first, outer, loops, isRoot) => {
    const local = new Map(outer);
    for (let cur = first; cur !== undefined; cur = B.get(cur).downBlockId) {
      const b = B.get(cur);
      if (!b) { add("ERROR", "0S.11/2", `chain → "${cur}" is not a block`); return; }
      if (reached.has(cur)) { add("ERROR", "0S.11/1", `block ${cur} reached more than once`); tree = false; return; }
      reached.set(cur, true);
      if (isRoot) rootChain.push(cur);
      checkScope(cur, b, local);
      if (b.type === "BlockNewVar") {
        if (local.has(b.varName)) add("ERROR", "0S.9/7", `${q(b.varName)} declared again while visible (block ${cur})`);
        local.set(b.varName, cur);
        decl.set(cur, { name: b.varName ?? "", type: typeOf(b.valueExprId) });
      }
      if (b.type === "BlockIf") {
        walk(b.thenBlockId, local, loops, false);
        const brs = [...b.branches].sort((x, y) => x.order - y.order);
        brs.forEach((br, i) => {
          if (br.hasExpr && !br.exprId) add("ERROR", "0S.5", `branch of ${cur}: hasExpr without exprId`);
          if (!br.exprId && i !== brs.length - 1) add("ERROR", "0S.5", `branch of ${cur}: plain ИНАЧЕ is not the last branch`);
          walk(br.blockId, local, loops, false);
        });
      }
      if (b.type === "BlockForeach") {
        const inner = new Map(local);
        if (inner.has(b.elementVarName)) add("ERROR", "0S.9/7", `loop element ${q(b.elementVarName)} shadows a visible name (block ${cur})`);
        inner.set(b.elementVarName, cur);
        decl.set(cur, { name: b.elementVarName ?? "", type: typeOf(b.srcExprId) === "Number" ? "Number" : "Any" });
        walk(b.bodyBlockId, inner, [...loops, cur], false);
      }
      if (b.type === "BlockExit") {
        if (b.downBlockId) add("ERROR", "0S.5", `exit block ${cur} has a downBlockId`);
        if (b.exitType === "FROM_METHOD") exitsFromMethod++;
        if ((b.exitType === "FROM_CIRCLE" || b.exitType === "FROM_CIRCLE_ITER") && !loops.includes(b.circleBlockId))
          add("ERROR", "0S.5", `exit ${cur} names loop ${q(b.circleBlockId)} it is not inside`);
        if (b.exitType === "FROM_METHOD_BY_ARROW") {
          if (kind !== "process") add("ERROR", "0S.5", `exit ${cur} by arrow outside a process script`);
          if (spec.arrows && !spec.arrows.includes(b.targetArrowId)) add("ERROR", "0S.4", `exit ${cur} targetArrowId ${q(b.targetArrowId)} is not one the user supplied`);
        }
      }
    }
  };
  if (B.has(root)) walk(root, new Map(), [], true);
  for (const [id, b] of B) if (!reached.has(id)) add("ERROR", "0S.11/1", `block ${id} (${b.type ?? "no type"}) is unreachable`);

  // ---- 0S.9 rule 3, 0S.5: how the script ends
  const last = rootChain.length ? B.get(rootChain[rootChain.length - 1]) : undefined;
  const endsWell = last !== undefined && last.type === "BlockExit" && last.exitType === "FROM_METHOD";
  if (kind === "method") {
    if (exitsFromMethod !== 1) add("ERROR", "0S.9/3", `${exitsFromMethod} FROM_METHOD exits (exactly one)`);
    if (exitsFromMethod && !endsWell) add("ERROR", "0S.9/3", "the FROM_METHOD is not the last block of the top-level chain");
  }
  if (kind === "hook" && !endsWell) add("WARN", "0S.12/7", "a hook body closes with BlockExit FROM_METHOD");
  if (kind === "process") {
    // a Script figure ends in a plain FROM_METHOD, a Switch ends every path by one of its arrows — never both
    const exits = [...B.values()].filter((b) => b.type === "BlockExit").map((b) => b.exitType);
    const byArrow = exits.includes("FROM_METHOD_BY_ARROW"), plain = exits.includes("FROM_METHOD");
    if (byArrow && plain) add("ERROR", "0S.5", "a process script mixes FROM_METHOD and exits by arrow (Script vs Switch)");
    if (!byArrow && !plain) add("ERROR", "0S.5", "a process script with no exit");
    if (spec.arrows && spec.arrows.length > 1 && !byArrow) add("ERROR", "0S.5", "several outgoing arrows = a Switch, but the script never exits by an arrow");
    if (spec.arrows && spec.arrows.length === 1 && byArrow) add("ERROR", "0S.5", "one outgoing arrow = a Script figure, it ends in a plain FROM_METHOD");
  }

  // ---- actIds, hops, calls, operators (0S.6–0S.9); without the document the actIds are not checked
  const known = new Set((doc ?? "").match(/F-[A-Za-z0-9_]+-K-(?:FIX-T-[A-Za-z]+|DYN-[A-Za-z_-]+?(?:boi_fields|bo_fields|TextLang))/g) ?? []);
  // §12a field-type rows list the collection acts short (`F-DELETE`, …, all `-K-DYN-R-D-S-boi_fields`)
  for (const line of (doc ?? "").split("\n")) if (line.includes("all `-K-DYN-R-D-S-boi_fields`"))
    for (const m of line.matchAll(/`(F-[A-Z_]+)(?=[` (])/g)) known.add(`${m[1]}-K-DYN-R-D-S-boi_fields`);
  const FILTERS = ["ExactEquality", "ExactInequality", "ContainsText", "ContainsPhraseText", "StartsWithText", "EndsWithText", "GreaterThan",
    "LessThan", "GreaterThanOrEqual", "LessThanOrEqual", "GreaterThanButLessThan", "GreaterThanOrEqualButLessThan", "GreaterThanButLessThanOrEqual",
    "GreaterThanOrEqualButLessThanOrEqual", "ContainsAny", "ExactEmpty"];
  const fields = spec.fields, callees = spec.callees;
  const given = (f) => !fields || Object.keys(fields).includes(f);
  for (const [id, e] of E) {
    if (e.type === "ExprAct") {
      const a = e.actId ?? "", field = fieldOf(a);
      const boField = /^F-([\s\S]+)-K-DYN-S-bo_fields$/.exec(a)?.[1]; // a field of a BO TYPE (§12a filters)
      const filter = /^F-create([A-Za-z0-9_]+)Filter-K-FIX-T-BoFieldRefCode$/.exec(a)?.[1];
      if (/^CO_CODE-[\s\S]+-F-[\s\S]+-K-DYN-S-boi_fields$/.test(a)) { /* a composite attribute — codes not checked */ }
      else if (boField) { if (!given(boField)) add("ERROR", "0S.7", `expression ${id} filters on field "${boField}" the task did not give`); }
      else if (filter) { if (!FILTERS.includes(filter)) add("ERROR", "§12a", `expression ${id} filter constructor "${filter}" is not in the §12a table`); }
      else if (field) {
        if (!given(field)) add("ERROR", "0S.7", `expression ${id} reads field "${field}" the task did not give`);
        const p = parentOf.get(id), pe = p && p.kind === "expr" ? E.get(p.id) : undefined;
        if (pe && pe.type === "ExprOp" && pe.opType !== "Eq" && pe.opType !== "NotEq")
          add("ERROR", "0S.7", `expression ${id} field "${field}" used as an operand without hop 2 (VALUE)`);
        if (p && p.kind === "block" && B.get(p.id).type === "BlockAssign" && p.slot === "leftExprId")
          add("ERROR", "0S.7", `expression ${id} assigns to the field reference — write through its VALUE act`);
        const l = E.get(e.leftExprId);
        if (l && l.type === "ExprValue" && l.exprValueType === "CONST") add("ERROR", "0S.7", `expression ${id} reads a field of a constant`);
      } else if (doc && !known.has(a)) add("ERROR", "0S.8", `expression ${id} actId "${a}" is in neither 0S.8 nor §12a`);
    }
    if (e.type === "ExprCall" && callees) {
      const want = Object.keys(callees).includes(e.funcName) ? callees[e.funcName] : undefined;
      if (!want) add("ERROR", "0S.6", `call ${id} to ${q(e.funcName)} — not a method the task gave`);
      else {
        for (const x of e.args) if (!want.includes(x.key)) add("ERROR", "0S.6", `call ${id} args key "${x.key}" is not a parameter id of ${e.funcName}`);
        if (e.args.length !== want.length) add("ERROR", "0S.6", `call ${id} passes ${e.args.length} of ${want.length} arguments`);
      }
    }
    if (e.type === "ExprOp" && (e.opType === "Eq" || e.opType === "NotEq")) {
      const t = [e.leftExprId, e.rightExprId, ...e.more.map((m) => m.exprId)].map(typeOf);
      if (t.includes("Number")) add("ERROR", "0S.9/1", `expression ${id} ${e.opType} on numbers (scale-sensitive)`);
      if (t.includes("Bool")) add("ERROR", "0S.9/2", `expression ${id} ${e.opType} on a boolean`);
    }
    if (e.type === "ExprOp" && ORDER.includes(e.opType)) {
      const l = E.get(e.leftExprId);
      if (l && l.type === "ExprOp" && ORDER.includes(l.opType)) add("ERROR", "0S.9/5", `expression ${id} chained comparison`);
    }
  }
  // 0S.9 rule 4: a text parameter must not be taken bare into a variable; a body reading a Bo parameter's fields does not
  // go through the clipboard (0S.12 item 7b)
  for (const [id, b] of B) for (const x of [b.valueExprId, b.rightExprId]) {
    const e = x === undefined ? undefined : E.get(x);
    if (e && e.exprValueType === "VAR_REF" && params.get(e.varBlockId) === "Text") add("ERROR", "0S.9/4", `block ${id} takes text parameter ${e.varBlockId} bare — write '' ⊕ параметр`);
  }
  if (!hat && kind === "method") {
    const hit = [...E].find(([, e]) => boParamRead(e));
    if (hit) add("ERROR", "0S.9/4", `expression ${hit[0]} reads a field of a Bo parameter in a clipboard body — deliver by 7b (with the hat) or an archive`);
  }
  for (const [id, e] of E) if (e.exprValueType === "CONST" && ["Date", "BigDecimal", "SingleSelectRefCode"].includes(e.constType) && !e.hasValue && !e.optionId)
    add("ERROR", "0S.7", `expression ${id} an empty ${e.constType} constant — clearing a field has no confirmed form`);
  const subs = [...E.values()].filter((e) => e.actId === "F-substring-K-FIX-T-String").length;
  if (subs && ![...B.values()].some((b) => b.type === "BlockIf")) add("WARN", "0S.9/8", `${subs} #Подстрока without any ЕСЛИ — start >= end returns the whole string`);

  // ---- 0S.2a house style: names
  const CLOSE = { "#": "#", "~": "~", "%": "%", "[": "]", "<": ">", "|": "|" };
  const nameFault = (n, type) => {
    if (n === "i" || n === "j" || n === "k") return "";
    const a = n.slice(0, 1), z = n.slice(-1), inner = n.slice(1, -1);
    if (n.length < 2 || !"#~%[<|".includes(a) || !"#~%]>|".includes(z)) return "no decoration";
    if (CLOSE[a] !== z) return "unbalanced decoration";
    if (a !== "#") return "";
    if (inner !== inner.toLowerCase()) return "#…# must be all lower case";
    if (!/[а-яё]/.test(inner)) return "names are in Russian";
    return type === "Bool" && !inner.endsWith("?") ? "a boolean ends in ?" : "";
  };
  for (const [id, d] of decl) {
    const why = nameFault(d.name, d.type);
    if (why) add("WARN", "0S.2a", `"${d.name}" (block ${id}): ${why}`);
    // letters and digits mixed twice over (x1y2, 7f3): a random suffix; a real code like a7 or ст95 passes
    const junk = (d.name.match(/[A-Za-z0-9]+/g) ?? []).find((t) => /[A-Za-z][0-9]+[A-Za-z]+[0-9]|[0-9][A-Za-z]+[0-9]/.test(t));
    if (junk) add("WARN", "0S.2a", `"${d.name}" (block ${id}): random suffix "${junk}"`);
  }
  if (!tree) return done(B.size, E.size);

  // ---- 0S.2a «Layout» and «Readability»: what a program can see of them, on a sound graph only
  const under = (eid) => [eid, ...kids(E.get(eid)).flatMap(under)];
  const varsOf = (eid) => under(eid).map((x) => E.get(x)).filter((e) => e.exprValueType === "VAR_REF").map((e) => e.varBlockId);
  const bodies = (b) => [b.thenBlockId, b.bodyBlockId, ...b.branches.map((x) => x.blockId)].filter((x) => x !== undefined && B.has(x));
  const chain = (h) => { const out = []; for (let c = h; c !== undefined && B.has(c); c = B.get(c).downBlockId) out.push(c); return out; };
  const nameOf = (id) => decl.get(id)?.name;
  const isModule = (b) => { const e = b.ifExprId === undefined ? undefined : E.get(b.ifExprId);
    return b.type === "BlockIf" && e !== undefined && e.exprValueType === "VAR_REF" && /^\|[\s\S]*\|$/.test(nameOf(e.varBlockId) ?? ""); };
  const assigned = new Set([...B.values()].filter((b) => b.type === "BlockAssign").map((b) => E.get(b.leftExprId))
    .filter((e) => e !== undefined && e.exprValueType === "VAR_REF").map((e) => e.varBlockId));

  // header first: on the top-level chain and in a module, a constant or a field reference declared after logic could stand in
  // the header; a computed value may need the assignments above it, a loop body and a branch declare what they need
  const checkHeader = (h) => {
    const late = new Set();
    let logic = false;
    for (const id of chain(h)) {
      const b = B.get(id);
      if (b.type === "BlockFixMethod" || b.type === "BlockFixEntryPoint") continue;
      if (b.type !== "BlockNewVar") { logic = true; continue; }
      const e = b.valueExprId === undefined ? undefined : E.get(b.valueExprId);
      if (!logic || !e) continue;
      const parts = under(b.valueExprId).map((x) => E.get(x));
      const ready = e.exprValueType === "CONST" || (isRef(e) && !parts.some((x) => x.actId === VALUE || x.type === "ExprCall"));
      if (ready && !varsOf(b.valueExprId).some((x) => assigned.has(x) || late.has(x))) add("WARN", "0S.2a", `"${nameOf(id)}" declared after logic (block ${id}) — header first`);
      else late.add(id);
    }
  };
  // one field path written out more than once in the same script or module body; a path from a variable that is reassigned
  // may mean another record each time, and so may an action with arguments
  const SELF = kind === "process" ? "ЭТОТ ПРОЦЕСС" : "ЭТА ИНСТАНЦИЯ";
  const path = (eid) => { const e = E.get(eid);
    if (e.type === "ExprAct" && !e.argIds.length && e.leftExprId !== undefined && E.has(e.leftExprId)) {
      const l = path(e.leftExprId);
      return { key: `${l.key}\n${e.actId}`, name: `${l.name}.${e.actId === VALUE ? "#Значение" : fieldOf(e.actId) ?? e.actId}` };
    }
    if (e.exprValueType === "THIS_PROCESS") return { key: SELF, name: SELF };
    if (e.exprValueType === "VAR_REF") return { key: `${e.varBlockId}`, name: nameOf(e.varBlockId) ?? `${e.varBlockId}` };
    return { key: eid, name: eid }; };
  const checkPaths = (h) => {
    const uses = new Map();
    const visit = (head) => { for (const id of chain(head)) {
      const b = B.get(id);
      for (const x of own(b).flatMap(under)) if (isRef(E.get(x)) && !varsOf(x).some((v) => assigned.has(v))) {
        const p = path(x), u = uses.get(p.key) ?? { n: 0, name: p.name };
        u.n++; uses.set(p.key, u);
      }
      if (!isModule(b)) for (const body of bodies(b)) visit(body);
    } };
    visit(h);
    // a longer path repeated as often already says it
    for (const [k, u] of uses) if (u.n > 1 && ![...uses].some(([o, x]) => o !== k && x.n >= u.n && o.startsWith(`${k}\n`)))
      add("WARN", "0S.2a", `path ${u.name} written ${u.n} times — declare a variable`);
  };
  // the same body twice (two statements or more), a module's copies excepted: they must be identical
  const shapeE = (x) => { const e = E.get(x); return [e.type, e.exprValueType, e.constType, e.opType, e.actId, e.funcName, e.value, e.boCode, e.boiId, e.fieldCode, e.optionId,
    e.varBlockId === undefined ? null : nameOf(e.varBlockId) ?? e.varBlockId, e.argIds.map((a) => a[0]), e.more.map((m) => m.opType), kids(e).map(shapeE)]; };
  const shapeB = (id) => { const b = B.get(id); return [b.type, b.varName, b.elementVarName, b.exitType, b.targetArrowId, own(b).map(shapeE), bodies(b).map((x) => chain(x).map(shapeB))]; };
  const checkCopies = (h) => {
    const met = new Map();
    const visit = (head) => { for (const id of chain(head)) if (!isModule(B.get(id))) for (const body of bodies(B.get(id))) {
      const ids = chain(body);
      if (ids.length > 1) {
        const key = JSON.stringify(ids.map(shapeB)), at = met.get(key) ?? [];
        at.push(body); met.set(key, at);
        if (at.length > 1) continue;
      }
      visit(body);
    } };
    visit(h);
    for (const at of met.values()) if (at.length > 1) add("WARN", "0S.2a", `the same body ${at.length} times (blocks ${at.join(", ")}) — one loop or one module`);
  };
  const heads = B.has(root) ? [root] : [];
  for (const [id, b] of B) if (reached.has(id) && isModule(b) && b.thenBlockId !== undefined && B.has(b.thenBlockId)) heads.push(b.thenBlockId);
  for (const h of heads) { checkHeader(h); checkPaths(h); checkCopies(h); }

  const terms = (eid) => { const e = E.get(eid);
    return e.type === "ExprOp" && (e.opType === "Not" || LOGIC.includes(e.opType)) ? kids(e).reduce((n, x) => n + terms(x), 0) : 1; };
  for (const [id, b] of B) if (reached.has(id)) for (const x of [b.ifExprId, ...b.branches.map((r) => r.exprId)])
    if (x !== undefined && E.has(x) && terms(x) > 3) add("WARN", "0S.2a", `block ${id}: a condition of ${terms(x)} parts — name it with a boolean variable`);
  for (const [id, e] of E) if (e.type === "ExprOp" && (ORDER.includes(e.opType) || e.opType === "Eq" || e.opType === "NotEq")) for (const x of kids(e)) {
    const v = E.get(x);
    if (v.constType === "BigDecimal" && /[.,][0-9]*[1-9]/.test(v.value ?? "")) add("WARN", "0S.2a", `expression ${id} compares with the magic number ${v.value} — a named variable`);
  }
  return done(B.size, E.size);
}

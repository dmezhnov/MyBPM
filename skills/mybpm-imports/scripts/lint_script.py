#!/usr/bin/env python3
# Python port of the script lint lint-script.js — for a chat that runs Python but no JavaScript. Same input, same output
# lines, same exit code. It checks a Block IDE script (the clipboard JSON of Part II) against §0S of MYBPM-IMPORTS.md.
# Run: python3 lint_script.py <script.json> [MYBPM-IMPORTS.md | references/] [--spec <spec.json>]
#      (Python >= 3.8, standard library only, lint_archive.py beside it; exit 1 while a FATAL or ERROR line is left)
#
# Hand-written, NOT generated: after a change of tools/lint-script.js (the repository's source of both) port it here, run
# `mise run lint-script-parity` (both lints on the same fuzzed scripts, outputs must be equal) and then set the marker
# below to the hash `mise test` prints. None stands for JavaScript undefined; an object's keys keep JavaScript's order.
# lintScript sha256: 6d1580089951
import json
import os
import re
import sys

sys.dont_write_bytecode = True  # no __pycache__ inside the skill folder
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lint_archive import doc_text  # noqa: E402

FIELD = "-K-DYN-S-boi_fields"
VALUE = "F-VALUE-K-DYN-R-D-S-boi_fields"
BLOCKS = ["BlockFixMethod", "BlockFixEntryPoint", "BlockNewVar", "BlockAssign", "BlockIf", "BlockForeach", "BlockExit", "BlockFunc"]
EXITS = ["FROM_METHOD", "FROM_CIRCLE", "FROM_CIRCLE_ITER", "FROM_METHOD_BY_ARROW"]
CONSTS = ["String", "BigDecimal", "Boolean", "Date", "GeoPoint", "BoRefCode", "BoiRefCode", "SingleSelectRefCode", "Enum",
          "JavaObjectFactories", "ScriptMethodRef", "PrintFormRef", "ReportRefCode"]
MATH, LOGIC, ORDER = ["Plus", "Minus", "Mul", "Div"], ["And", "Or", "Xor"], ["Less", "LessEq", "More", "MoreEq"]
OPS = ["Concat", *MATH, *LOGIC, "Not", *ORDER, "Eq", "NotEq", "OrEq", "AndNotEq"]
NUMBER_ACTS = ["F-length-K-FIX-T-String", "F-convertToBigDecimal-K-FIX-T-String", "F-intPart-K-FIX-T-BigDecimal", "F-fractionPart-K-FIX-T-BigDecimal",
               "F-abs-K-FIX-T-BigDecimal", "F-round-K-FIX-T-BigDecimal", "F-roundFractionPart-K-FIX-T-BigDecimal", "F-COUNT-K-DYN-R-D-S-boi_fields"]
BOOL_ACTS = ["F-isEmpty-K-FIX-T-String", "F-doesItMatchARegularExpression-K-FIX-T-String", "F-isOdd-K-FIX-T-BigDecimal", "F-isEven-K-FIX-T-BigDecimal", "F-contains-K-FIX-T-String"]
TYPES = {"String": "Text", "BigDecimal": "Number", "Boolean": "Bool", "BoiRefCode": "Bo", "BoRefCode": "BoType", "SingleSelectRefCode": "SingleSelect", "Date": "Date"}
FILTERS = ["ExactEquality", "ExactInequality", "ContainsText", "ContainsPhraseText", "StartsWithText", "EndsWithText", "GreaterThan",
           "LessThan", "GreaterThanOrEqual", "LessThanOrEqual", "GreaterThanButLessThan", "GreaterThanOrEqualButLessThan", "GreaterThanButLessThanOrEqual",
           "GreaterThanOrEqualButLessThanOrEqual", "ContainsAny", "ExactEmpty"]
CLOSE = {"#": "#", "~": "~", "%": "%", "[": "]", "<": ">", "|": "|"}


def js_object(pairs):  # the key order of a JavaScript object: array indexes first, ascending
    d = dict(pairs)
    idx = [k for k in d if re.fullmatch(r"0|[1-9][0-9]{0,9}", k) and int(k) < 4294967295]
    return {**{k: d[k] for k in sorted(idx, key=int)}, **{k: v for k, v in d.items() if k not in idx}} if idx else d


def no_const(name):  # NaN and Infinity are not JSON
    raise ValueError(name)


def parse(text):
    return json.loads(text, object_pairs_hook=js_object, parse_constant=no_const, parse_int=float)


def q(v):
    return "(missing)" if v is None else f'"{v}"'


def more_ok(op):
    if op == "Concat":
        return ["Concat"]
    if op == "Eq":
        return ["OrEq"]
    if op == "NotEq":
        return ["AndNotEq"]
    return next((g for g in (MATH, LOGIC, ORDER) if op in g), [])


def field_of(act):
    m = re.fullmatch(r"F-([\s\S]+)-K-DYN-S-boi_fields", act or "")
    return m.group(1) if m else None


def name_fault(n, typ):
    if n in ("i", "j", "k"):
        return ""
    if len(n) < 2 or n[0] not in "#~%[<|" or n[-1] not in "#~%]>|":
        return "no decoration"
    if CLOSE[n[0]] != n[-1]:
        return "unbalanced decoration"
    if n[0] != "#":
        return ""
    inner = n[1:-1]
    if inner != inner.lower():
        return "#…# must be all lower case"
    if not re.search("[а-яё]", inner):
        return "names are in Russian"
    return "a boolean ends in ?" if typ == "Bool" and not inner.endswith("?") else ""


class Block:
    KEYS = ["type", "exitType", "varName", "elementVarName", "circleBlockId", "targetArrowId", "downBlockId", "thenBlockId",
            "bodyBlockId", "valueExprId", "leftExprId", "rightExprId", "ifExprId", "srcExprId", "returnExprId"]


class Expr:
    KEYS = ["type", "exprValueType", "constType", "opType", "leftExprId", "rightExprId", "actId", "varBlockId", "funcName",
            "boCode", "boiId", "fieldCode", "optionId"]


class Part:
    pass


def lint_script(text, doc, spec):
    findings = []

    def add(sev, rule, msg):
        findings.append((sev, rule, msg))

    # ---- 0S.3: pure ASCII, JSON, the envelope
    non_ascii = [c for c in text if ord(c) > 127]
    if non_ascii:
        add("ERROR", "0S.3", f"{len(non_ascii)} non-ASCII characters (first «{non_ascii[0]}») — write them as \\uXXXX escapes")
    try:
        s = parse(text)
    except ValueError:
        add("FATAL", "0S.3", "not JSON")
        return findings
    if not isinstance(s, dict):
        add("FATAL", "0S.3", "the file is not a JSON object")
        return findings
    envelope = ["copiedType", "mouseX", "mouseY", "startBlockIds", "blocks", "expressions"]
    for k in envelope:
        if k not in s:
            add("FATAL", "0S.3", f'envelope lacks "{k}"')
    for k in s:
        if k not in envelope:
            add("WARN", "0S.3", f'extra envelope key "{k}"')
    if "copiedType" in s and s["copiedType"] != "SCRIPT_BLOCKS":
        add("FATAL", "0S.3", "copiedType is not SCRIPT_BLOCKS")

    # ---- shapes: a value of another shape is reported and dropped
    def strings(where, o, keys, to):
        for k in keys:
            v = o.get(k)
            setattr(to, k, v if isinstance(v, str) else None)
            if v is not None and not isinstance(v, str):
                add("ERROR", "0S.5", f"{where}.{k} is not a string")

    def entries(where, m):
        if m is None:
            return []
        if not isinstance(m, dict):
            add("ERROR", "0S.5", f"{where} is not an object keyed by id")
            return []
        return list(m.items())

    def objects(where, m):
        out = []
        for k, v in entries(where, m):
            if isinstance(v, dict):
                out.append((k, v))
            else:
                add("ERROR", "0S.5", f"{where}.{k} is not an object")
        return out

    def order(o):
        v = o.get("order")
        return v if isinstance(v, (int, float)) and not isinstance(v, bool) else 0

    B, E = {}, {}
    for bid, b in objects("blocks", s.get("blocks")):
        w, n = f"block {bid}", Block()
        n.branches, n.params = [], []
        strings(w, b, Block.KEYS, n)
        for k, v in objects(f"{w}.branches", b.get("branches")):
            br = Part()
            br.key, br.order, br.has_expr = k, order(v), v.get("hasExpr") is True
            strings(f"{w}.branches.{k}", v, ["blockId", "exprId"], br)
            n.branches.append(br)
        for k, v in objects(f"{w}.params", b.get("params")):
            t = v.get("type")
            n.params.append((k, t["type"] if isinstance(t, dict) and isinstance(t.get("type"), str) else "Any"))
        B[bid] = n
    for eid, e in objects("expressions", s.get("expressions")):
        w, n = f"expression {eid}", Expr()
        n.more, n.arg_ids, n.args, n.has_value = [], [], [], "value" in e
        strings(w, e, Expr.KEYS, n)
        n.value = e["value"] if isinstance(e.get("value"), str) else None
        for k, v in objects(f"{w}.more", e.get("more")):
            m = Part()
            m.key, m.order = k, order(v)
            strings(f"{w}.more.{k}", v, ["opType", "exprId"], m)
            n.more.append(m)
        for k, v in entries(f"{w}.argExprIds", e.get("argExprIds")):
            if isinstance(v, str):
                n.arg_ids.append((k, v))
            else:
                add("ERROR", "0S.5", f"{w}.argExprIds.{k} is not an expression id")
        for k, v in objects(f"{w}.args", e.get("args")):
            a = Part()
            a.key = k
            strings(f"{w}.args.{k}", v, ["exprId"], a)
            n.args.append(a)
        E[eid] = n
    starts = s.get("startBlockIds")
    starts = starts if isinstance(starts, list) else []
    if len(starts) != 1:
        add("ERROR", "0S.3", f"startBlockIds must hold ONE id, has {len(starts)}")
    root = starts[0] if starts and isinstance(starts[0], str) else ""
    if starts and root not in B:
        add("ERROR", "0S.3", "startBlockIds names no block of the file")

    # ---- 0S.4 ids: format, one namespace
    seen = {}

    def claim(cid, where):
        if not re.fullmatch(r"[A-Za-z0-9@~]{16}", cid):
            add("ERROR", "0S.4", f'{where} id "{cid}" is not 16 chars of [A-Za-z0-9@~]')
        if cid in seen:
            add("ERROR", "0S.4", f'id "{cid}" used twice ({seen[cid]} and {where})')
        seen[cid] = where

    for i in B:
        claim(i, "block")
    for i in E:
        claim(i, "expression")
    for i, b in B.items():
        for br in b.branches:
            claim(br.key, f"branch of {i}")
    for i, e in E.items():
        for m in e.more:
            claim(m.key, f"more of {i}")

    # ---- enum values (0S.9 rule 13; §12a)
    for i, b in B.items():
        if b.type not in BLOCKS:
            add("FATAL", "0S.9/13", f"block {i} type {q(b.type)}")
        if b.type == "BlockExit" and b.exitType not in EXITS:
            add("FATAL", "0S.9/13", f"block {i} exitType {q(b.exitType)}")
        if b.type == "BlockFunc":
            add("WARN", "§12a", f"block {i} BlockFunc — old panel only")
    for i, e in E.items():
        if e.type not in ("ExprValue", "ExprOp", "ExprAct", "ExprCall", "ExprFunc"):
            add("FATAL", "0S.9/13", f"expression {i} type {q(e.type)}")
        if e.type == "ExprValue":
            if e.exprValueType not in ("CONST", "VAR_REF", "THIS_PROCESS"):
                add("FATAL", "0S.9/13", f"expression {i} exprValueType {q(e.exprValueType)}")
            if e.exprValueType == "CONST" and e.constType not in CONSTS:
                add("FATAL", "0S.9/13", f"expression {i} constType {q(e.constType)}")
            if e.exprValueType == "CONST" and e.has_value and e.value is None:
                add("ERROR", "0S.6", f"expression {i} value is not a string")
            if e.constType == "Boolean" and e.value is not None and e.value not in ("yes", "no"):
                add("ERROR", "0S.6", f'expression {i} Boolean value "{e.value}" (yes/no)')
        if e.type == "ExprOp":
            if e.opType not in OPS:
                add("FATAL", "0S.9/13", f"expression {i} opType {q(e.opType)}")
            for m in e.more:
                if m.opType not in OPS:
                    add("FATAL", "0S.9/13", f"more of {i} opType {q(m.opType)}")
                elif m.opType not in more_ok(e.opType):
                    add("ERROR", "§12a", f"more of {i}: {q(e.opType)} cannot continue with {m.opType}")
            if e.opType == "Not" and e.rightExprId:
                add("ERROR", "0S.6", f"expression {i} Not is unary (leftExprId only)")
            if e.opType in ("OrEq", "AndNotEq"):
                add("ERROR", "0S.6", f"expression {i} {e.opType} only inside more")

    # ---- 0S.11/2–3: dangling ids, every expression referenced exactly once
    refs, parent_of = {}, {}
    tree = True  # the graph is a tree: the rules that walk whole subtrees run only then

    def ref_expr(eid, frm, kind_, slot):
        if eid is None:
            return
        if eid not in E:
            add("ERROR", "0S.11/2", f'{frm}.{slot} → "{eid}" is not an expression')
            return
        refs[eid] = refs.get(eid, 0) + 1
        parent_of[eid] = (kind_, frm, slot)

    for i, b in B.items():
        for k in ("valueExprId", "leftExprId", "rightExprId", "ifExprId", "srcExprId", "returnExprId"):
            ref_expr(getattr(b, k), i, "block", k)
        for br in b.branches:
            ref_expr(br.exprId, i, "block", "branch")
    for i, e in E.items():
        ref_expr(e.leftExprId, i, "expr", "leftExprId")
        ref_expr(e.rightExprId, i, "expr", "rightExprId")
        for m in e.more:
            ref_expr(m.exprId, i, "expr", "more")
        for k, v in e.arg_ids:
            ref_expr(v, i, "expr", f"arg:{k}")
        for a in e.args:
            ref_expr(a.exprId, i, "expr", "call-arg")
    for i in E:
        n = refs.get(i, 0)
        if n == 0:
            add("ERROR", "0S.11/3", f"expression {i} is never referenced (orphan)")
        if n > 1:
            add("ERROR", "0S.6", f"expression {i} referenced {n} times (must be a tree)")
            tree = False

    def kids(e):
        return [x for x in (e.leftExprId, e.rightExprId, *(m.exprId for m in e.more), *(v for _, v in e.arg_ids), *(a.exprId for a in e.args)) if x in E]

    def own(b):
        return [x for x in (b.valueExprId, b.leftExprId, b.rightExprId, b.ifExprId, b.srcExprId, b.returnExprId, *(r.exprId for r in b.branches)) if x in E]

    # ---- kind of the script, its parameters
    def is_ref(e):
        return e.type == "ExprAct" and (e.actId or "").endswith(FIELD)

    root_type = B[root].type if root in B else None
    kind = spec.get("kind") or ("process" if root_type == "BlockFixEntryPoint" else "method")
    hat = root_type == "BlockFixMethod"
    params = dict(spec.get("params") or {})
    if hat:
        for k, t in B[root].params:
            params.setdefault(k, t)
    if kind == "process" and root_type != "BlockFixEntryPoint":
        add("ERROR", "0S.5", f"a process script starts with BlockFixEntryPoint, root is {q(root_type)}")
    if kind == "hook" and root_type != "BlockFixEntryPoint":
        add("WARN", "0S.12/7", f"a hook body normally starts with its BlockFixEntryPoint, root is {q(root_type)}")
    if kind == "method" and root_type == "BlockFixEntryPoint":
        add("ERROR", "0S.5", "a method body has no BlockFixEntryPoint")

    # a hat stays only on the 7b / archive route, which is the route for a body reading a Bo parameter (0S.9 rule 4)
    def bo_param_read(e):
        left = E.get(e.leftExprId)
        return is_ref(e) and left is not None and left.exprValueType == "VAR_REF" and params.get(left.varBlockId) == "Bo"

    if hat and not any(bo_param_read(e) for e in E.values()):
        add("WARN", "0S.12/1", "the method hat is still in the file — a body paste strips it (a hat never pastes)")

    # ---- 0S.11/1 reachability, 4–5 scope and names: walk the chains
    reached, decl, root_chain = {}, {}, []  # decl: declaring block id → (name, type)
    exits_from_method = 0
    fields, callees, arrows = spec.get("fields"), spec.get("callees"), spec.get("arrows")

    def type_of(eid):
        e = E.get(eid)
        if e is None:
            return "Any"
        if e.type == "ExprValue":
            if e.exprValueType == "CONST":
                return TYPES.get(e.constType, "Any")
            if e.exprValueType == "THIS_PROCESS":
                return "Bo"
            if e.exprValueType == "VAR_REF":
                return params[e.varBlockId] if e.varBlockId in params else decl[e.varBlockId][1] if e.varBlockId in decl else "Any"
        if e.type == "ExprOp":
            return "Number" if e.opType in MATH else "Text" if e.opType == "Concat" else "Bool"
        if e.type == "ExprAct":
            if e.actId in NUMBER_ACTS:
                return "Number"
            if e.actId in BOOL_ACTS:
                return "Bool"
            if e.actId == VALUE:
                left = E.get(e.leftExprId)
                f = field_of(left.actId) if left else None
                return fields[f] if f and fields and f in fields else "Any"
            if re.fullmatch(r"F-(?:substring|toLower|toUpper|trim|replaceByTemplate)[\s\S]*-K-FIX-T-String", e.actId or ""):
                return "Text"
        return "Any"

    def check_scope(bid, b, scope):
        visible, stack, met = set(scope.values()), own(b), set()
        while stack:
            eid = stack.pop()
            if eid in met:
                continue
            met.add(eid)
            e = E[eid]
            if e.type == "ExprValue" and e.exprValueType == "VAR_REF" and e.varBlockId not in params and e.varBlockId not in visible:
                if not hat and not spec.get("params"):
                    add("WARN", "0S.11/4", f"VAR_REF {eid} → {q(e.varBlockId)} out of scope (a parameter?)")
                else:
                    add("ERROR", "0S.11/4", f"VAR_REF {eid} → {q(e.varBlockId)} is neither a parameter nor a visible variable (block {bid})")
            stack.extend(kids(e))

    def walk(first, outer, loops, is_root):
        nonlocal tree, exits_from_method
        local, cur = dict(outer), first
        while cur is not None:
            b = B.get(cur)
            if b is None:
                add("ERROR", "0S.11/2", f'chain → "{cur}" is not a block')
                return
            if cur in reached:
                add("ERROR", "0S.11/1", f"block {cur} reached more than once")
                tree = False
                return
            reached[cur] = True
            if is_root:
                root_chain.append(cur)
            check_scope(cur, b, local)
            if b.type == "BlockNewVar":
                if b.varName in local:
                    add("ERROR", "0S.9/7", f"{q(b.varName)} declared again while visible (block {cur})")
                local[b.varName] = cur
                decl[cur] = (b.varName or "", type_of(b.valueExprId))
            if b.type == "BlockIf":
                walk(b.thenBlockId, local, loops, False)
                brs = sorted(b.branches, key=lambda r: r.order)
                for n, br in enumerate(brs):
                    if br.has_expr and not br.exprId:
                        add("ERROR", "0S.5", f"branch of {cur}: hasExpr without exprId")
                    if not br.exprId and n != len(brs) - 1:
                        add("ERROR", "0S.5", f"branch of {cur}: plain ИНАЧЕ is not the last branch")
                    walk(br.blockId, local, loops, False)
            if b.type == "BlockForeach":
                inner = dict(local)
                if b.elementVarName in inner:
                    add("ERROR", "0S.9/7", f"loop element {q(b.elementVarName)} shadows a visible name (block {cur})")
                inner[b.elementVarName] = cur
                decl[cur] = (b.elementVarName or "", "Number" if type_of(b.srcExprId) == "Number" else "Any")
                walk(b.bodyBlockId, inner, [*loops, cur], False)
            if b.type == "BlockExit":
                if b.downBlockId:
                    add("ERROR", "0S.5", f"exit block {cur} has a downBlockId")
                if b.exitType == "FROM_METHOD":
                    exits_from_method += 1
                if b.exitType in ("FROM_CIRCLE", "FROM_CIRCLE_ITER") and b.circleBlockId not in loops:
                    add("ERROR", "0S.5", f"exit {cur} names loop {q(b.circleBlockId)} it is not inside")
                if b.exitType == "FROM_METHOD_BY_ARROW":
                    if kind != "process":
                        add("ERROR", "0S.5", f"exit {cur} by arrow outside a process script")
                    if arrows is not None and b.targetArrowId not in arrows:
                        add("ERROR", "0S.4", f"exit {cur} targetArrowId {q(b.targetArrowId)} is not one the user supplied")
            cur = b.downBlockId

    if root in B:
        walk(root, {}, [], True)
    for i, b in B.items():
        if i not in reached:
            add("ERROR", "0S.11/1", f"block {i} ({'no type' if b.type is None else b.type}) is unreachable")

    # ---- 0S.9 rule 3, 0S.5: how the script ends
    last = B[root_chain[-1]] if root_chain else None
    ends_well = last is not None and last.type == "BlockExit" and last.exitType == "FROM_METHOD"
    if kind == "method":
        if exits_from_method != 1:
            add("ERROR", "0S.9/3", f"{exits_from_method} FROM_METHOD exits (exactly one)")
        if exits_from_method and not ends_well:
            add("ERROR", "0S.9/3", "the FROM_METHOD is not the last block of the top-level chain")
    if kind == "hook" and not ends_well:
        add("WARN", "0S.12/7", "a hook body closes with BlockExit FROM_METHOD")
    if kind == "process":
        # a Script figure ends in a plain FROM_METHOD, a Switch ends every path by one of its arrows — never both
        exits = [b.exitType for b in B.values() if b.type == "BlockExit"]
        by_arrow, plain = "FROM_METHOD_BY_ARROW" in exits, "FROM_METHOD" in exits
        if by_arrow and plain:
            add("ERROR", "0S.5", "a process script mixes FROM_METHOD and exits by arrow (Script vs Switch)")
        if not by_arrow and not plain:
            add("ERROR", "0S.5", "a process script with no exit")
        if arrows and len(arrows) > 1 and not by_arrow:
            add("ERROR", "0S.5", "several outgoing arrows = a Switch, but the script never exits by an arrow")
        if arrows and len(arrows) == 1 and by_arrow:
            add("ERROR", "0S.5", "one outgoing arrow = a Script figure, it ends in a plain FROM_METHOD")

    # ---- actIds, hops, calls, operators (0S.6–0S.9); without the document the actIds are not checked
    known = set(re.findall(r"F-[A-Za-z0-9_]+-K-(?:FIX-T-[A-Za-z]+|DYN-[A-Za-z_-]+?(?:boi_fields|bo_fields|TextLang))", doc or ""))
    # §12a field-type rows list the collection acts short (`F-DELETE`, …, all `-K-DYN-R-D-S-boi_fields`)
    for line in (doc or "").split("\n"):
        if "all `-K-DYN-R-D-S-boi_fields`" in line:
            known.update(f"{a}-K-DYN-R-D-S-boi_fields" for a in re.findall(r"`(F-[A-Z_]+)(?=[` (])", line))

    def given(f):
        return fields is None or f in fields

    for i, e in E.items():
        if e.type == "ExprAct":
            a = e.actId or ""
            field = field_of(a)
            bo_field = re.fullmatch(r"F-([\s\S]+)-K-DYN-S-bo_fields", a)  # a field of a BO TYPE (§12a filters)
            flt = re.fullmatch(r"F-create([A-Za-z0-9_]+)Filter-K-FIX-T-BoFieldRefCode", a)
            if re.fullmatch(r"CO_CODE-[\s\S]+-F-[\s\S]+-K-DYN-S-boi_fields", a):
                pass  # a composite attribute — codes not checked
            elif bo_field:
                if not given(bo_field.group(1)):
                    add("ERROR", "0S.7", f'expression {i} filters on field "{bo_field.group(1)}" the task did not give')
            elif flt:
                if flt.group(1) not in FILTERS:
                    add("ERROR", "§12a", f'expression {i} filter constructor "{flt.group(1)}" is not in the §12a table')
            elif field:
                if not given(field):
                    add("ERROR", "0S.7", f'expression {i} reads field "{field}" the task did not give')
                p = parent_of.get(i)
                pe = E[p[1]] if p and p[0] == "expr" else None
                if pe and pe.type == "ExprOp" and pe.opType not in ("Eq", "NotEq"):
                    add("ERROR", "0S.7", f'expression {i} field "{field}" used as an operand without hop 2 (VALUE)')
                if p and p[0] == "block" and B[p[1]].type == "BlockAssign" and p[2] == "leftExprId":
                    add("ERROR", "0S.7", f"expression {i} assigns to the field reference — write through its VALUE act")
                left = E.get(e.leftExprId)
                if left and left.type == "ExprValue" and left.exprValueType == "CONST":
                    add("ERROR", "0S.7", f"expression {i} reads a field of a constant")
            elif doc and a not in known:
                add("ERROR", "0S.8", f'expression {i} actId "{a}" is in neither 0S.8 nor §12a')
        if e.type == "ExprCall" and callees is not None:
            want = callees.get(e.funcName)
            if want is None:
                add("ERROR", "0S.6", f"call {i} to {q(e.funcName)} — not a method the task gave")
            else:
                for x in e.args:
                    if x.key not in want:
                        add("ERROR", "0S.6", f'call {i} args key "{x.key}" is not a parameter id of {e.funcName}')
                if len(e.args) != len(want):
                    add("ERROR", "0S.6", f"call {i} passes {len(e.args)} of {len(want)} arguments")
        if e.type == "ExprOp" and e.opType in ("Eq", "NotEq"):
            t = [type_of(x) for x in (e.leftExprId, e.rightExprId, *(m.exprId for m in e.more))]
            if "Number" in t:
                add("ERROR", "0S.9/1", f"expression {i} {e.opType} on numbers (scale-sensitive)")
            if "Bool" in t:
                add("ERROR", "0S.9/2", f"expression {i} {e.opType} on a boolean")
        if e.type == "ExprOp" and e.opType in ORDER:
            left = E.get(e.leftExprId)
            if left and left.type == "ExprOp" and left.opType in ORDER:
                add("ERROR", "0S.9/5", f"expression {i} chained comparison")
    # 0S.9 rule 4: a text parameter must not be taken bare into a variable; a body reading a Bo parameter's fields does not
    # go through the clipboard (0S.12 item 7b)
    for i, b in B.items():
        for x in (b.valueExprId, b.rightExprId):
            e = E.get(x)
            if e and e.exprValueType == "VAR_REF" and params.get(e.varBlockId) == "Text":
                add("ERROR", "0S.9/4", f"block {i} takes text parameter {e.varBlockId} bare — write '' ⊕ параметр")
    if not hat and kind == "method":
        hit = next((i for i, e in E.items() if bo_param_read(e)), None)
        if hit is not None:
            add("ERROR", "0S.9/4", f"expression {hit} reads a field of a Bo parameter in a clipboard body — deliver by 7b (with the hat) or an archive")
    for i, e in E.items():
        if e.exprValueType == "CONST" and e.constType in ("Date", "BigDecimal", "SingleSelectRefCode") and not e.has_value and not e.optionId:
            add("ERROR", "0S.7", f"expression {i} an empty {e.constType} constant — clearing a field has no confirmed form")
    subs = sum(e.actId == "F-substring-K-FIX-T-String" for e in E.values())
    if subs and not any(b.type == "BlockIf" for b in B.values()):
        add("WARN", "0S.9/8", f"{subs} #Подстрока without any ЕСЛИ — start >= end returns the whole string")

    # ---- 0S.2a house style: names
    for i, (name, typ) in decl.items():
        why = name_fault(name, typ)
        if why:
            add("WARN", "0S.2a", f'"{name}" (block {i}): {why}')
        # letters and digits mixed twice over (x1y2, 7f3): a random suffix; a real code like a7 or ст95 passes
        junk = next((t for t in re.findall(r"[A-Za-z0-9]+", name) if re.search(r"[A-Za-z][0-9]+[A-Za-z]+[0-9]|[0-9][A-Za-z]+[0-9]", t)), None)
        if junk:
            add("WARN", "0S.2a", f'"{name}" (block {i}): random suffix "{junk}"')
    if not tree:
        return findings

    # ---- 0S.2a «Layout» and «Readability»: what a program can see of them, on a sound graph only
    def under(eid):
        out = [eid]
        for x in kids(E[eid]):
            out += under(x)
        return out

    def vars_of(eid):
        return [E[x].varBlockId for x in under(eid) if E[x].exprValueType == "VAR_REF"]

    def bodies(b):
        return [x for x in (b.thenBlockId, b.bodyBlockId, *(r.blockId for r in b.branches)) if x in B]

    def chain(h):
        out = []
        while h in B:
            out.append(h)
            h = B[h].downBlockId
        return out

    def name_of(i):
        return decl[i][0] if i in decl else None

    def is_module(b):
        e = E.get(b.ifExprId)
        return b.type == "BlockIf" and e is not None and e.exprValueType == "VAR_REF" and re.fullmatch(r"\|[\s\S]*\|", name_of(e.varBlockId) or "") is not None

    targets = [E.get(b.leftExprId) for b in B.values() if b.type == "BlockAssign"]
    assigned = {e.varBlockId for e in targets if e and e.exprValueType == "VAR_REF"}

    # header first: on the top-level chain and in a module, a constant or a field reference declared after logic could stand in
    # the header; a computed value may need the assignments above it, a loop body and a branch declare what they need
    def check_header(h):
        late, logic = set(), False
        for i in chain(h):
            b = B[i]
            if b.type in ("BlockFixMethod", "BlockFixEntryPoint"):
                continue
            if b.type != "BlockNewVar":
                logic = True
                continue
            e = E.get(b.valueExprId)
            if not logic or e is None:
                continue
            parts = [E[x] for x in under(b.valueExprId)]
            ready = e.exprValueType == "CONST" or (is_ref(e) and not any(x.actId == VALUE or x.type == "ExprCall" for x in parts))
            if ready and not any(x in assigned or x in late for x in vars_of(b.valueExprId)):
                add("WARN", "0S.2a", f'"{name_of(i)}" declared after logic (block {i}) — header first')
            else:
                late.add(i)

    # one field path written out more than once in the same script or module body; a path from a variable that is reassigned
    # may mean another record each time, and so may an action with arguments
    self_name = "ЭТОТ ПРОЦЕСС" if kind == "process" else "ЭТА ИНСТАНЦИЯ"

    def path(eid):
        e = E[eid]
        if e.type == "ExprAct" and not e.arg_ids and e.leftExprId in E:
            key, name = path(e.leftExprId)
            tail = "#Значение" if e.actId == VALUE else field_of(e.actId)
            shown = tail if tail is not None else "undefined" if e.actId is None else e.actId
            return f"{key}\n{'undefined' if e.actId is None else e.actId}", f"{name}.{shown}"
        if e.exprValueType == "THIS_PROCESS":
            return self_name, self_name
        if e.exprValueType == "VAR_REF":
            key = "undefined" if e.varBlockId is None else e.varBlockId
            name = name_of(e.varBlockId)
            return key, key if name is None else name
        return eid, eid

    def check_paths(h):
        uses = {}

        def visit(head):
            for i in chain(head):
                b = B[i]
                for o in own(b):
                    for x in under(o):
                        if is_ref(E[x]) and not any(v in assigned for v in vars_of(x)):
                            key, name = path(x)
                            uses.setdefault(key, [0, name])[0] += 1
                if not is_module(b):
                    for body in bodies(b):
                        visit(body)

        visit(h)
        # a longer path repeated as often already says it
        for k, (n, name) in uses.items():
            if n > 1 and not any(o != k and m[0] >= n and o.startswith(f"{k}\n") for o, m in uses.items()):
                add("WARN", "0S.2a", f"path {name} written {n} times — declare a variable")

    # the same body twice (two statements or more), a module's copies excepted: they must be identical
    def shape_e(x):
        e = E[x]
        v = None if e.varBlockId is None else name_of(e.varBlockId)
        return (e.type, e.exprValueType, e.constType, e.opType, e.actId, e.funcName, e.value, e.boCode, e.boiId, e.fieldCode, e.optionId,
                e.varBlockId if v is None else v, tuple(k for k, _ in e.arg_ids), tuple(m.opType for m in e.more), tuple(map(shape_e, kids(e))))

    def shape_b(i):
        b = B[i]
        return (b.type, b.varName, b.elementVarName, b.exitType, b.targetArrowId, tuple(map(shape_e, own(b))),
                tuple(tuple(map(shape_b, chain(x))) for x in bodies(b)))

    def check_copies(h):
        met = {}

        def visit(head):
            for i in chain(head):
                if is_module(B[i]):
                    continue
                for body in bodies(B[i]):
                    ids = chain(body)
                    if len(ids) > 1:
                        at = met.setdefault(tuple(map(shape_b, ids)), [])
                        at.append(body)
                        if len(at) > 1:
                            continue
                    visit(body)

        visit(h)
        for at in met.values():
            if len(at) > 1:
                add("WARN", "0S.2a", f"the same body {len(at)} times (blocks {', '.join(at)}) — one loop or one module")

    heads = [root] if root in B else []
    heads += [b.thenBlockId for i, b in B.items() if i in reached and is_module(b) and b.thenBlockId in B]
    for h in heads:
        check_header(h)
        check_paths(h)
        check_copies(h)

    def terms(eid):
        e = E[eid]
        return sum(map(terms, kids(e))) if e.type == "ExprOp" and (e.opType == "Not" or e.opType in LOGIC) else 1

    for i, b in B.items():
        if i in reached:
            for x in (b.ifExprId, *(r.exprId for r in b.branches)):
                if x in E and terms(x) > 3:
                    add("WARN", "0S.2a", f"block {i}: a condition of {terms(x)} parts — name it with a boolean variable")
    for i, e in E.items():
        if e.type == "ExprOp" and (e.opType in ORDER or e.opType in ("Eq", "NotEq")):
            for x in kids(e):
                v = E[x]
                if v.constType == "BigDecimal" and re.search(r"[.,][0-9]*[1-9]", v.value or ""):
                    add("WARN", "0S.2a", f"expression {i} compares with the magic number {v.value} — a named variable")
    return findings


def report(findings):
    return "\n".join(f"{sev} [{rule}] {msg}" for sev, rule, msg in findings) or "script lint: OK"


def main(argv):
    for st in (sys.stdout, sys.stderr):
        if hasattr(st, "reconfigure"):
            st.reconfigure(encoding="utf-8", errors="replace")
    sys.setrecursionlimit(20000)
    # --spec <file>: what the task supplied (parameters, fields, arrows, methods), so the ids from outside are checked too
    args, spec = list(argv), None
    if "--spec" in args:
        at = args.index("--spec")
        spec = args[at + 1] if at + 1 < len(args) else ""
        del args[at:at + 2]
    if not args or spec == "":
        print("usage: python3 lint_script.py <script.json> [MYBPM-IMPORTS.md | references/] [--spec <spec.json>]", file=sys.stderr)
        return 2
    try:
        with open(args[0], encoding="utf-8", newline="") as h:
            text = h.read()
        given = {}
        if spec:
            with open(spec, encoding="utf-8") as h:
                given = json.load(h)
        findings = lint_script(text, doc_text(args[1] if len(args) > 1 else None), given)
    except Exception as e:  # noqa: BLE001 — one line, like the JS wrapper
        print(e, file=sys.stderr)
        return 2
    print(report(findings))
    # Exit 1 while a FATAL or ERROR line is left; a WARN is fixed or answered in the report.
    return 1 if any(f[0] != "WARN" for f in findings) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

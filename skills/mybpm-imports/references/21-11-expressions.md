## 11. Expressions

### Constants and variable references (`ExprValue`)

Exact encodings:

- Text: `{"type":"ExprValue","exprValueType":"CONST","constType":"String","valueType":{"type":"Text","baseType":"String","isArray":false,"isNative":false,"isPersonBo":false,"long":false},"value":"…"}`.
  An **empty-string CONST comes back without the `value` key** — readers must treat missing as `''`.
- Number: `"constType":"BigDecimal","valueType":{"type":"Number"}` — the IDE writes this short form; the
  full form is accepted too. `[C]`
- Boolean: `"constType":"Boolean"`, `value` `"yes"` / `"no"`. Both work `[C]`. Without `value` it is the
  IDE's `<пусто>` (§0S.6); likewise a `BoiRefCode` without `boiId` is `БО/<name>.<пусто>` `[C]` (IDE copy;
  runtime `[U]`).
- Record of a BO / dictionary row: `"constType":"BoiRefCode"` with `boCode` + `boiId`, assigned as
  `~Код ошибки~.#Значение = <BoiRefCode>`. A BO **type** (left side of create-instance and of
  `findByFilter`): `"constType":"BoRefCode"`.
- SingleSelect option: `SingleSelectRefCode` (§13).
- `VAR_REF` carries `varBlockId` → the declaring `BlockNewVar` / `BlockForeach`. Resolve
  VAR_REF → `varBlockId` → `varName` to analyse a script independently of ids; cloning a subtree must
  remap `varBlockId` together with the block ids.

### Operators (`ExprOp`)

- `{opType, leftExprId, rightExprId, more?}`. Extra operands live in
  `"more":{"<id>":{"opType":"Concat","order":10,"exprId":"…"}}`, evaluated after left/right by `order`.
  **Every validator must walk `more`.**
- **Never write chained comparisons**: `a > b > c` parses as `(a > b) > c` (a Bool compared with a number).
  Use `И` or nested `Если`.
- opTypes: `Eq`, `NotEq`, `More`, `Less`, `Plus`, `Minus`,
  `Mul`, `Div` (**not** `Multiply`/`Divide`), `And`, `Concat`.
- The whole enum has 17 members (§12a): also `Or`, `Xor`, `Not` (unary), `LessEq` (⩽), `MoreEq` (⩾),
  `OrEq`, `AndNotEq` `[C]` compile AND run correctly on a record `[C]` (§12a).
- `Concat` accepts a BigDecimal on either side (`"" Concat число` = number→text; concat with `""` is a
  no-op on strings).
- Arithmetic is `ExprOp`, not calls into a directory.

### Actions (`ExprAct`)

`{leftExprId, actId, argExprIds}` — `argExprIds` is keyed by argument name; field access has none. The IDE
omits `canWriteValue`; `"canWriteValue": false` is accepted. Acts nest at least three deep.

actId suffix meaning `[I]`: `-K-FIX-T-<Type>` = a built-in method of that type; `-K-DYN-S-boi_fields` = a
dynamic field access — the access KIND for every field including system ones, **not** a tab id (so moving
a field between form tabs needs no script patch).

### Method calls (`ExprCall`)

```
"type":"ExprCall","funcName":"is_formula","useArgNames":false,
"args":{"<callee param id>":{"name":"#текст#","order":1,"exprId":"<expr>"}}
```

`name`/`order` are cosmetic (the IDE may write only `exprId`); `useArgNames` may be absent.
**`args` is keyed by the callee's PARAMETER ID** — see §14.


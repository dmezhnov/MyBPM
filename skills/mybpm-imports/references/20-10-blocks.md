## 10. Blocks

Sequencing: blocks chain through `downBlockId` (the tail has none); appending = set the old tail's
`downBlockId`. A branch or loop body is a chain started by `thenBlockId` / `bodyBlockId` / a branch's
`blockId`; its last block has no `downBlockId` and execution continues at the parent's `downBlockId`. `[C]`

- `BlockFixMethod {x, y, methodName, params, downBlockId}` — the method **hat**. A method copied out of the
  IDE includes it (block count = body + 1). **Hats never paste** → §14.
- `BlockFixEntryPoint {x, y, downBlockId}` — the «ТОЧКА ВХОДА» hat of a **process** script (§16).
- `BlockNewVar {varName, valueExprId, downBlockId}` — «Пусть»; also what the IDE's parameter carriers
  `Переменная №N := …` are. `varName` is a free string: the naming convention (`~Ссылка~`, `#значение#`,
  `%Имя БО%`, `[…]` / `<…>`, `|модуль|` — §0S.2a) is literally part of the name, not an encoding.
  `valueExprId` may point to an empty CONST (a `Bool` without `value`, a `BoiRefCode` without `boiId`)
  — that is how a header declares a variable without a value (§0S.6).
- `BlockAssign {leftExprId, rightExprId, downBlockId}`. A writable field is assigned **through its value
  reference**: in `~Код следа~.#Значение = …` the `leftExprId` is the `.#Значение` ExprAct, not a VAR_REF.
- `BlockIf {ifExprId, thenBlockId?, downBlockId, branches}`:
  - `branches: {"<id>": {blockId, order, exprId?, hasExpr?}}`, evaluated by `order` (seen 5/10/20 with 20
    = else; a lone else at 10). A branch with `exprId` + `hasExpr:true` is «иначе если»; without a
    condition (`exprId:null, hasExpr:false`, or the keys absent — the IDE drops them) it is plain «Иначе».
  - **Plain «Иначе» exists, the IDE writes it itself, it pastes and runs.** `[C]`
  - **`thenBlockId` may be absent** (empty «То» slot) — the IDE emits it and it runs. `[C]`
  - Only ONE branch of an if/elif chain executes (§15).
- `BlockForeach {elementVarName, srcExprId, bodyBlockId, downBlockId}` — two uses: a **counted loop** over
  a number (`Цикл i : текст.#Длина`, or over a numeric CONST `2` / `"200"` — runs on the stand) and a
  **foreach over a collection** (`Цикл #параметр# : ~Параметры~.#Значение`). The counter runs `1, 2, …, n`, and
  `n` is evaluated once on entry: changing the bound variable inside the body does not change the number
  of passes `[C]`.
  - **Over an ARRAY PARAMETER of a method** (`params.<id>.type = {"baseType":"String","type":"Text","isArray":true}`)
    the loop compiles, but the Java translation declares the element as `Object` `[C]`: using it where a
    `String` is expected — assigned to a Text variable, as the left side of `#Длина` — fails phase 4 with
    `compile:compiler.err.prob.found.req` «java.lang.Object cannot be converted to java.lang.String». Wrap it
    once: `Пусть #t# = '' ⊕ #el#` (a `Concat` with an empty text) compiles, and `#t#` is a Text from then on.
    A `Bo[]` parameter (`{"baseType":"BoiRefCode","boCode":"<BO code>","type":"Bo","isArray":true}`) needs no
    wrap for field reads: `VAR_REF(<foreach>)` → `F-<field>-K-DYN-S-boi_fields` → `F-VALUE-K-DYN-R-D-S-boi_fields`
    on its element translates and runs `[C]`; assigning the element to a typed variable was not tried.
- `BlockExit {exitType, circleBlockId?, targetArrowId?}`:
  - `FROM_METHOD` — «Выйти из метода: <значение>», **carries the return value**; a body without it returns
    nothing. An early `FROM_METHOD` inside an IF branch works — the blocks after the IF did not run `[C]` (§15).
  - `FROM_CIRCLE` = break, works from inside a branch of the loop it targets `[C]`;
    `FROM_CIRCLE_ITER` = continue (targeting a non-innermost loop was never used `[U]`).
  - `FROM_METHOD_BY_ARROW` + `targetArrowId` — leaves a **process** script by a named arrow (§16).
- `F-CI` (create instance) creates the instance immediately; one never `ADD`ed to a list may stay an
  orphan `[I]`.


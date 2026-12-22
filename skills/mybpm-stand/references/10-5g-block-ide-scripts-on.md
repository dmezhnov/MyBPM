### 5g. Block IDE scripts on a running stand — the API (reading and writing `[C]`, the rest read off the bundle)

What a write needs of the script language is in this section — «The script language», «House style», «What
the built-in operations do at run time» — and the UI paste route is «Pasting a script in the UI» (the same
rules at full length, the IDE palette included: `MYBPM-IMPORTS.md` Part II, §0S cookbook). This section is also: **where that
screen is and whether a script can be touched without it.** It can — the client drives scripts through
two ordinary controllers, so everything §0S says about «the clipboard is the whole delivery channel» is
true of the IDE, not of the platform.

**Most of this section is still `[I]`.**
**These calls are `[C]`** — `v2/script-browser/load-tree` + `load-children`,
`v2/bo-scripts-editor/load-bo-script-versions` + `load-bo-scripts`, `v2/script/load-script-def` and
`v2/script/translate-script` (the reading half; see «Reading a BO's scripts headlessly» below). The
WRITING half: **`apply-update-cmd` and `paste` are `[C]`** (below, «Writing a script
headlessly»), and so are `load-new-ids` + `save-bo-scripts` + `in-work-bo-script-version` (the hook
wiring, «Wiring scripts onto a BO headlessly»), and so are `create-local-method` / `list-local-methods` /
`delete-local-method` («Local methods without the IDE» below). An archive also creates scripts on import
(`MYBPM-IMPORTS.md` §5d) `[C]`.

| controller | scope | methods |
|---|---|---|
| `v2/bo-scripts-editor` | a BO's script MODULE and its versions | `load-bo-scripts {boId, boScriptsId}`, `load-bo-script-versions {boId}`, `save-bo-scripts` (body), `in-work-bo-script-version` / `in-test-bo-script-version` / `copy-bo-script-version` / `remove-bo-script-version` / `change-bo-script-version-comment {boId, boScriptsId[, comment]}`, `unset-in-work-version {boId, boScriptId}`, `list-local-methods {boScriptsId}`, **`create-local-method {boScriptsId, methodName}`**, `delete-local-method {boScriptsId, scriptId}` |
| `v2/script` | ONE script (a method body or a process script) | **`load-script-def {scriptModuleId, scriptId}`**, `load-script-meta-state`, `load-module-methods {scriptModuleId}`, **`apply-update-cmd`** (params `{scriptModuleId, scriptId}`, body = the command), `undo` / `redo`, `load-new-ids {count}`, **`paste`** (body `{copied: <the clipboard JSON>}`), `translate-script`, `load-bo-def-list`, `load-const-field-list`, `load-func-groups-definition`, `load-objects-definition`, `load-enums-definition`, `load-act-record-list` / `load-act-details`, `load-bo-field-options {boId, fieldId, filterText}`, `load-script-env-params-by-bo-process-id {boProcessId}`, `load-expr-value-display-str`, `load-value-ext-type-for-expr`, `load-predefined-expr-value-params-for-ext-type` |

- **Company-global methods** («Глобальные методы» in `/settings`, route
  `/settings?settingsOpenPageUrl=global-script-methods`) are the same controller, all `[C]`:
  `ensure-company-global-script-module {}` → `{scriptModuleId, scriptId:null}` (one module per company),
  `list-company-global-methods {}` → `[{scriptId, methodName}]`, `create-company-global-method
  {methodName}` → `{scriptModuleId, scriptId}`, `delete-company-global-method {scriptId}` → empty.
  So **a method IS created without the IDE** — §0S.1's «you cannot create a method» is about the
  clipboard, not the platform. The screen's «Добавить» sends exactly `create-company-global-method
  {methodName:"Новый метод"}`; the new def is a bare hat `{BlockFixMethod, methodName, params:{}}`.
  Fill it with ONE `apply-update-cmd` P `{scriptModuleId, scriptId}`: `Set blocks.<hat>` to the whole hat
  with `params {<param id>: {name, order, type}}`, `returnType` and `downBlockId`, plus the body blocks /
  expressions (ids from `load-new-ids`) — then `translate-script` → `success:true`.
- **A local method with the same name overrides the global one** `[C]` (the screen says so); adding
  it to the work version or removing it with `delete-local-method` takes effect on the next record at once,
  no version switch.
- **Local methods without the IDE** `[C]`: `v2/bo-scripts-editor/create-local-method` P `{boScriptsId,
  methodName}` (`boScriptsId` = the version's `boScriptModId`) → `{scriptId, methodName}`; the method
  is added IN PLACE to that version's `methodScriptIds` (no new version, `methodsScriptId` stays null)
  and its def is a bare hat `{BlockFixMethod, methodName, params:{}}`. Fill it exactly like a global one
  (one `apply-update-cmd` P `{scriptModuleId: boScriptsId, scriptId}`, `Set blocks.<hat>` with
  `params`/`returnType`/`downBlockId` + the body). `list-local-methods {boScriptsId}` →
  `[{scriptId, methodName}]`; `delete-local-method {boScriptsId, scriptId}` → empty body, the id leaves
  `methodScriptIds`. **A local method belongs to EVERY script version of the BO** `[C]` (trap 68a): one created on
  the test version is listed by the work version too, and `delete-local-method` on one version is undone within
  seconds while another version still lists it — delete it from every version (`list-local-methods` of each) to
  remove it. A call site's `args` are keyed by the callee's param id — reuse the param id of the
  method you shadow and the same call works against either.
- **Calling a global method** `[C]`: a BO script calls it like a local one — `ExprCall {funcName:
  "<name>", useArgNames:false, args: {<the global method's param id>: {name, order, exprId}}}`; nothing
  names the global module. `load-module-methods {scriptModuleId: <the caller's module>}` lists the globals
  beside the local methods `[C]`: `{name, companyGlobal:true, scriptId, scriptModuleId: <the company module>,
  methodBlockId, returnType, params}`, and `params` starts with an IMPLICIT one — `{id:"__gsm_self__", name:"эта
  инстанция", order:-2147483648, type Bo/BoiRefCode, implicitCallerSelf:true}`, the calling record (the IDE's
  method panel shows it as a fixed first row «эта инстанция — из вызывающего скрипта»). A call site leaves it out
  of `args` — the IDE builds `args` from the other params only `[I]`. **A process Script figure calls it the same way** `[C]`: the figure's
  def has `scriptModuleId` = the process version, e.g. `Итог.#Значение = glob_greet("БП")` (`BlockAssign`,
  left = `F-VALUE-K-DYN-R-D-S-boi_fields` over `F-Itog-K-DYN-S-boi_fields` over `THIS_PROCESS`). The archive form and its import semantics (REPLACES the whole list,
  ids kept verbatim) are `MYBPM-IMPORTS.md` §5d «Company-global methods».
- **The stand runs a compiled copy of the global module** `[C]`: an `apply-update-cmd` on ANY global
  method refreshes it at once (the next record runs the new body), a structure import does NOT — records
  kept running the pre-import body, even of a method the import had deleted. After importing global
  methods, send any `apply-update-cmd` to one of them (a `Set` of an unchanged value works).
- **`apply-update-cmd` is the same patch language as the process diagram** (§5f): a `Group` of
  `Set`/`Unset` over `dotPath`s — here `blocks.<id>` and `expressions.<id>` instead of
  `figures.<id>`/`arrows.<id>`, and the same `forward`/`backward` pair. `undo`/`redo` are server-side.
- **`/paste` is the server side of Ctrl+V**: the client sends `{copied: <the exact JSON of §0S.3>}`, gets
  back `{copied: …}` with every id regenerated, and then writes the returned `blocks`/`expressions` into
  the script with one `apply-update-cmd` (`Set` per `blocks.<id>` / `expressions.<id>`). **That is a
  headless delivery path for a script** `[C]`: `paste` alone writes nothing; the
  `apply-update-cmd` that follows (a `Group` of `Set`s, the `backward` a `Group` of `Unset`s) does, then
  `translate-script` checks and `undo` removes the whole step in one call. Into an empty hook the fragment
  goes with its `BlockFixEntryPoint` hat and a closing `BlockExit FROM_METHOD` (`MYBPM-IMPORTS.md` §14 «Validator phases»).
- **`/paste` breaks parameter references** `[C]`: it gets no target (the client posts only `{copied}`), and
  every VAR_REF to a METHOD PARAMETER comes back rewired to a detached carrier `BlockFixEmpty →
  BlockNewVar «Переменная №N» = 0` (a Number CONST), the body under its own `BlockFixEmpty`, not hung under
  the hat — body alone or the whole method with its hat. The IDE writes that answer verbatim.
  **A method body that reads its parameters is written WITHOUT `paste`** `[C]`: one `apply-update-cmd`
  P `{scriptModuleId, scriptId}` with `Set blocks.<id>` / `Set expressions.<id>` under YOUR ids (any
  16 characters of the id alphabet are taken as they are; `load-new-ids` is optional) plus a `Set` of the
  whole hat with `downBlockId` = the first body block → `translate-script` `success:true`.
- **`undo` can wipe an imported def** `[C]`: on a method whose def came from an import and was never edited,
  one `undo` after the first `apply-update-cmd` left the def EMPTY, hat included. Keep the hat from
  `load-script-def` before writing, so a `Set` can put it back.
- The paste the IDE refuses is reproduced server-side too: a fragment whose blocks include
  `BlockFixMethod` or `BlockFixEntryPoint` is rejected for a global method.
- A process version carries its scripts as a `scriptsDefs {defs: {<figureId>: {blocks, expressions}}}`
  bundle — `v2/bo-process-editor/load-script-def-list` / `save-script-def-list` (§5f). Pasting figures
  rewrites `BlockSwitchExit.targetArrowId` through the arrow-id map, which is why §0S.4 calls arrow ids
  «not yours to generate».
#### Reading a BO's scripts headlessly — the four calls, in order `[C]`

1. `v2/script-browser/load-tree {}` → `roots[]`, one **`id: "bo-<boId>"`** per BO THAT HAS SCRIPTS plus the
   folder `global-methods` (the built-in BOs and a BO never given a script are not listed). For a BO with
   scripts this is also the cheapest BO-id lookup by name: `label` is the BO's name.
2. `v2/script-browser/load-children {folderId: "bo-<boId>"}` → «Скрипты формы» with a `SCRIPT` child per
   hook (labels Открытие / Сохранение / Создание / Закрытие) and the folder «Изменение полей» whose
   children are labelled **«<метка> [<код>]»**. Every `SCRIPT` node carries the pair you need:
   `{scriptModuleId, scriptId}` (its `id` is `"<scriptModuleId>:<scriptId>"`).
3. `v2/bo-scripts-editor/load-bo-script-versions {boId}` → `[{boScriptModId, isWork, isTest, version,
   comment}]`. **`load-tree` shows the WORK version** — take `isWork:true` here and you have the same
   module id; a BO with no work version shows its TEST one instead (every node `testMode:true`) `[C]`. `load-bo-scripts {boId, boScriptsId}` then gives the wiring:
   `{onOpenFormScriptId, afterSaveScriptId, onCloseScriptId, onInstanceCreationId, methodScriptIds,
   methodsScriptId, fieldScripts: {<fieldId>: {afterChangeScriptId}}}` — **keyed by field ID**, while the
   archive's `fieldScripts` is keyed by field CODE (`MYBPM-IMPORTS.md` §5d).
4. `v2/script/load-script-def {scriptModuleId, scriptId}` → `{blocks, expressions}` — **exactly the Part II
   maps of `MYBPM-IMPORTS.md`**, `type` instead of the archive's `@class` and no clipboard envelope. The
   only other difference from `ScriptDefStructDto`: the key is `valueType` (not `valueTypeStruct`) and the
   server fills its whole keyset with nulls.

**`v2/script/translate-script {scriptModuleId, scriptId}` is the validator** `[C]` →
`{success, diagnosticMessageList: [{type, place, messageCode, message, blockId, exprId, messageArgs}]}`.
Use it after every script write — an import NEVER reports a broken body (`MYBPM-IMPORTS.md` §5d):
`{"success":true}` for a clean script, «Не определён скрипт» for a hook id with no body,
`exprAct__noDefinitionForActId` for a `K-DYN` act pointing at a field code the BO does not have,
`exprCall_funcName__notFound` for a call to a local method that was not carried over.

- **Every import makes a NEW script version** and leaves the previous ones behind (§5d), so re-read
  `load-bo-script-versions` after an import — a stale `boScriptModId` translates the OLD body.
  Even an archive whose `compositeId` prefix is the current work `boScriptModId` adds a new version `[C]`;
  the test version keeps its old body.
- **`remove-bo-script-version {boId, boScriptsId}` removes ANY version, the work one included** `[C]` —
  200, no warning, and the BO is left with no work version (ordinary records run nothing). It only drops
  the version from the list: `load-script-def` on the removed module still returns its body. Remove only
  rows with `isWork:false, isTest:false`.

- **Where the screen is**: there is no route of its own. The script IDE is a dialog inside the BO
  constructor (`…/object-editing`) and inside the process editor (`…/process-editing`); the company-wide
  screens are `/settings?settingsOpenPageUrl=…` → «Глобальные методы» and «Браузер скриптов»
  (controller `v2/script-browser`: `load-tree`, `load-children {folderId}`, `search {query}`,
  `load-exit-variants {scriptModuleId, scriptId}`). «Глобальные методы» is a list on the left
  («Добавить», search) and the method's IDE canvas on the right; «Браузер скриптов» is a read-only tree of
  every script of the company with a search — both screens in «The script IDE in the UI» below.
- **A freshly imported BO may fail `translate-script` falsely** `[I]`: right after the import, every
  field act of a script on it may answer `exprAct__noDefinitionForActId` for `F-VALUE-K-DYN-R-D-S-boi_fields`
  (hop 1 typed with no `boCode`; `load-bo-def-list` → 0 BOs), while `load-act-record-list` already knows
  the fields. It clears after a few minutes and/or once the BO's script dialog is opened in the
  constructor — wait, open the dialog, re-run `translate-script`. `in-work-bo-script-version` refuses while the error stands (it
  answers `[{text:"script_on_change_field_cause", …}]` and changes nothing).

#### Writing a script headlessly — `apply-update-cmd` `[C]`

The IDE's own request (§10 shows how to capture it), usable alone:

```
POST /web/v2/script/apply-update-cmd
params {scriptModuleId, scriptId}
body   {"name":"<any label>",
        "forward": {"type":"Group","list":[{"type":"Set","dotPath":"blocks.<id>","value":{…whole block…}},
                                           {"type":"Set","dotPath":"expressions.<id>.opType","value":"Or"},
                                           {"type":"Unset","dotPath":"blocks.<id>"}, …]},
        "backward":{"type":"Group","list":[…the inverse, for the server-side undo…]}}
```

- `dotPath` goes as deep as you like: a whole block, one key of it (`blocks.<id>.downBlockId`), a map
  entry (`blocks.<id>.branches.<branchId>`). The IDE sends one small command per gesture
  (`CREATE_BLOCK_AND_CONNECT_DOWN`, `Bond_newExprValue`, `ExprValue_ChangeConstType` …); one big `Group`
  works as well. The answer echoes the applied update.
- Ids are yours: any 16 characters of `A-Za-z0-9@~`, kept verbatim (`load-new-ids {count}` hands out
  server-made ones if you prefer).
- To replace a body: `Unset` every old block and expression except the hat / entry point, `Set` the new
  ones, `Set` the hat's `downBlockId`. The hook's exit block may be kept and re-linked.
- **Some properties are write-only or read-only**, and the catalogue does not say which — only
  `translate-script` does (`exprAct__readWayIsAbsent` / `exprAct__writeWayIsAbsent`, one per run) `[C]`
 . `RestRequest`: write-only `sendingText/XmlTag/MultipartForm/JsonDeck/JsonArr`, `address`,
  `method`; read-only `showHeaders`; both `*Timeout`, `checkSslCertificate`. `ElectronicTableBoTab.cellType`
  is write-only.
- **`translate-script` checks in four phases and reports ONLY the first that fails** `[C]` — an error list is
  never the whole story; fix and re-run until `{"success":true}`:
  1. **Structure**: `noEntryPoint` «Нет точки входа» (a hook body needs its `BlockFixEntryPoint` hat),
     `blockIf__allBranchMustReturn__orContinueDownWithReturn` (a hook must END with
     `{"type":"BlockExit","exitType":"FROM_METHOD"}` as `downBlockId` of the last top-level block),
     `exprOp_operandIdIsNull` «Не задан операнд номер 2 в операции Plus» (a binary `ExprOp` without
     `rightExprId`; the variable it initialises also gets «Не указан расширенный тип (valueExtType == null)»),
     a variable whose type has no ext type (`getPrintForms` of a record).
  2. **Types**, all at once: a scalar added to / searched in a typed array (`illegalElementTypeForList`),
     `Readonly/Required/Shown -K-DYN-R-M-` need a user/department/group ref as argument, `SHOWN_BO_IN_CO_FIELD`
     needs a BO chosen as a CO attribute, `addFile_v2` wants a `File`, `inapplicableFilter`, `sendToUsers`
     wants Person/PersonGroup/Department, the four `associateSingle*Ref*` of a spreadsheet tab need a reference
     main field.
  3. **Read / write access**, ONE error per run — the `RestRequest` / `ElectronicTableBoTab` list above.
  4. **Java compilation** (`compile:compiler.err.*`, `sourceMessage` = the Java line, `exprId` at the TOP level
     of the diagnostic). **Defect** `[C]`: the catalogue offers `saveBoiChanges` / `updateOpenedBoi` /
     `closeOpenedBoi` (`-K-FIX-T-BoiRefCode`) also on a BO type, a field and a progress step; phases 1–3 pass
     them, the compiler rejects them («BoRefCode cannot be converted to BoiRefCode») — use them on a record
     only. Two `INFO compile:compiler.note.unchecked.*` beside a success mean nothing.
  Every other catalogue act (454 of 476) translates clean; compiling is not running.
- **Then `translate-script`** — the only check. It reports wrong `actId`s, argument names, dangling ids
  and types; `success:true` with a `WARN used_deprecated_blocks` means an old-panel element is present.
- **A wrong SHAPE bricks a module the same way** `[I]` (do not reproduce it): `ExprCall.args` sent as `{"<paramId>":"<exprId>"}` instead of `{"<paramId>":{"exprId":…}}`
  in a company-global method made the global module undecodable («Failed to decode 'ScriptModuleDto'») — the
  «Глобальные методы» list, every process `validate-def` and the figure script IDE all failed with it.
  Copy object-valued keys (`args`, `argExprIds`, `branches`, `more`, `params`, `valueType`) exactly
  from «The script language» below (same as `MYBPM-IMPORTS.md` §10–§11).
- **A `WARN` is not a clean result**: `Eq` between an act's `boolean` and a «Да/Нет» constant answers
  `success:true` with `WARN exprOp__equalsDifferentTypes` («…одинаковыми быть не могут никогда») — the
  condition is always false `[C]`. Use the boolean itself, or `Not`.
- **Never write an enum value that is not in the table of «The script language» below** (`opType`, `exitType`,
  `exprValueType`, `constType`, `type`). The server stores it, then cannot decode the BO's script module
  any more: every read and write of every version of that BO's scripts — including `apply-update-cmd`,
  `undo`, `delete-local-method`, `remove-bo-script-version` — answers `IllegalArgumentException: No enum
  constant …`, so nothing can repair it through the API or a structure import (trap 49) `[C]` (other BOs
  are unaffected). A wrong STRING value (`actId`, argument key, `enumValue`) is harmless — the
  validator reports it.
- Work on a **test version** (`in-test-bo-script-version` / the «Версия: N (Тест)» switch in the dialog) —
  it does not protect against the trap above (all versions are decoded together) but keeps a working
  hook out of an experiment's way.

#### The script language — what a `Set blocks.<id>` / `Set expressions.<id>` may hold `[C]` unless marked

The defs `load-script-def` returns and `apply-update-cmd` writes are two FLAT maps, `blocks` and
`expressions`, keyed by id; every entry carries its own `"type"`. Nothing nests inline: a block names its
expressions by id, an expression names its operands by id. (The clipboard / `paste` form wraps the same two
maps in `{"copiedType":"SCRIPT_BLOCKS","mouseX":202,"mouseY":62,"startBlockIds":["<root>"],"blocks":{…},
"expressions":{…}}` — `startBlockIds` holds ONE id: the method hat, the first body block of a body, or the
`BlockFixEntryPoint` of a hook / process script.) Same as `MYBPM-IMPORTS.md` §0S.3–§0S.11.

**Plan first.** Write the algorithm as pseudocode in the six forms of the language only — `Пусть <имя> =
<выражение>`, `<переменная> = <выражение>`, `ЕСЛИ … ИНАЧЕ ЕСЛИ … ИНАЧЕ`, `ЦИКЛ <элемент> : <число или
коллекция>`, `ВЫЙТИ ИЗ ЦИКЛА`, `ВЕРНУТЬ <выражение>` — named by the house style below. If a step does not fit,
the plan is wrong. **Never invent** a field code, a `boiId`, an arrow id or a parameter id: read them off the
stand (`load-bo-def-list`, `load-script-def` of the method's hat, `load-exit-variants`) or ask.

**Ids.** Exactly 16 characters of `A-Za-z0-9@~`, unique across the def — block ids, expression ids and the
keys of `branches` and `more` share one namespace. Three kinds are external and reproduced byte for byte:
method **parameter ids** (keys of the hat's `params` and every `varBlockId` that reads a parameter), process
**arrow ids** (`targetArrowId`), dictionary **row ids** (`boiId`).

**Blocks.** A statement points at the next one with `downBlockId`; the last of a chain has none. A nested
chain (`thenBlockId`, a branch's `blockId`, `bodyBlockId`) is a chain of its own; execution continues at the
parent's `downBlockId`.

```json
{"varName":"#текст#","valueExprId":"<expr>","downBlockId":"<next>","type":"BlockNewVar"}
{"leftExprId":"<expr>","rightExprId":"<expr>","downBlockId":"<next>","type":"BlockAssign"}
{"ifExprId":"<expr>","thenBlockId":"<first block of То>",
 "branches":{"<id>":{"blockId":"<first block>","order":10,"exprId":"<expr>","hasExpr":true},
             "<id>":{"blockId":"<first block>","order":20}},
 "downBlockId":"<next>","type":"BlockIf"}
{"elementVarName":"#шаг#","srcExprId":"<expr>","bodyBlockId":"<first block>","downBlockId":"<next>","type":"BlockForeach"}
{"exitType":"FROM_METHOD","returnExprId":"<expr>","type":"BlockExit"}
{"exitType":"FROM_CIRCLE","circleBlockId":"<BlockForeach id>","type":"BlockExit"}
{"exitType":"FROM_CIRCLE_ITER","circleBlockId":"<BlockForeach id>","type":"BlockExit"}
{"exitType":"FROM_METHOD_BY_ARROW","targetArrowId":"<arrow id>","type":"BlockExit"}
{"x":55,"y":44,"methodName":"describe",
 "params":{"<param id>":{"name":"step","order":1,"type":{"baseType":"BoiRefCode","boCode":"Model_step","isArray":false,"type":"Bo"}}},
 "returnType":{"baseType":"String","isArray":false,"type":"Text"},"downBlockId":"<first body block>","type":"BlockFixMethod"}
{"x":56,"y":65,"downBlockId":"<first block>","type":"BlockFixEntryPoint"}
```

- `BlockNewVar` = «Пусть»; `varName` is a free string, its decoration is the house style (next subsection), but
  it must be **unique within its scope**, loop element names included.
- `BlockAssign`: `leftExprId` is a `VAR_REF` for a variable, or the hop-2 `#Значение` act for a field (below).
  **A void action as a statement** (`#Добавить ошибку`, `#Сохранить`, `JsonDeck.put`, `.Добавить` of a
  multilingual text, a method call used as a statement) = `BlockAssign` with that `ExprAct` / `ExprCall` as
  `leftExprId` and **no `rightExprId`**.
- `BlockIf`: `branches` run in `order` (10, 20, …); a branch with `exprId` + `hasExpr:true` is «ИНАЧЕ ЕСЛИ»,
  one without them is plain «ИНАЧЕ». `branches` may be `{}`/absent, `thenBlockId` may be absent. **Exactly one
  branch of the chain runs** — for «try every candidate» write independent `ЕСЛИ`s one after another.
- `BlockForeach`: `srcExprId` a **number** → a counted loop (counter 1…n, n evaluated ONCE on entry); a
  **collection** (a link-many field through `#Значение`) → a foreach. The element of a foreach over a `Текст[]`
  PARAMETER is untyped `Object` — wrap it once, `Пусть #t# = '' ⊕ #el#`; a `Bo[]` element reads fields as is.
- `BlockExit`: `FROM_METHOD` = «Выйти из метода» and **carries the return value**; `FROM_CIRCLE` = break,
  `FROM_CIRCLE_ITER` = continue; `FROM_METHOD_BY_ARROW` leaves a process Switch by one of ITS arrows. An exit
  never has `downBlockId`. **A hook (Открытие / Сохранение / Создание / Закрытие / Изменение поля) and a
  process Script figure = `BlockFixEntryPoint` → body → `{"exitType":"FROM_METHOD","type":"BlockExit"}`**; a
  process Switch ends EVERY path in `FROM_METHOD_BY_ARROW` and has no plain exit (§5f). Keep ONE `FROM_METHOD`
  per method, at the end.
- `BlockFixMethod` (the method hat): never compose it — take it from `load-script-def` (after
  `create-local-method` / `create-company-global-method` it is a bare hat, which you complete). Type literals:
  Текст `{"baseType":"String","isArray":false,"type":"Text"}`, Число `{"baseType":"BigDecimal","isArray":false,
  "type":"Number"}`, Логическое `{"baseType":"Boolean","isArray":false,"type":"Bool"}`, экземпляр БО
  `{"baseType":"BoiRefCode","boCode":"<BO code>","isArray":false,"type":"Bo"}`; an array parameter adds
  `"isArray":true`.

**Expressions.** **Each expression id is referenced EXACTLY ONCE** — the graph is a strict tree; a value needed
twice is two copies of the subtree. **`value` is always a string** (`"0"`, `"yes"`).

```json
{"exprValueType":"CONST","valueType":{"baseType":"String","type":"Text"},"constType":"String","value":"текст","type":"ExprValue"}
{"exprValueType":"CONST","valueType":{"baseType":"BigDecimal","type":"Number"},"constType":"BigDecimal","value":"42","type":"ExprValue"}
{"exprValueType":"CONST","valueType":{"type":"Bool"},"constType":"Boolean","value":"yes","type":"ExprValue"}
{"exprValueType":"CONST","valueType":{"type":"Bool"},"constType":"Boolean","type":"ExprValue"}
{"exprValueType":"CONST","valueType":{"baseType":"BoRefCode","type":"Bo","isArray":false},"constType":"BoiRefCode","boCode":"<BO code>","type":"ExprValue"}
{"exprValueType":"CONST","valueType":{"baseType":"BoRefCode","type":"Bo","boCode":"Operator"},"constType":"BoRefCode","boCode":"Operator","type":"ExprValue"}
{"exprValueType":"CONST","valueType":{"baseType":"BoiRefCode","type":"Bo","boCode":"MODEL_ERROR_CODE"},"constType":"BoiRefCode","boCode":"MODEL_ERROR_CODE","boiId":"<row id>","type":"ExprValue"}
{"exprValueType":"CONST","valueType":{"baseType":"SingleSelectRefCode","type":"SingleSelect","boCode":"Operator","fieldCode":"operator_type"},"constType":"SingleSelectRefCode","boCode":"Operator","fieldCode":"operator_type","optionId":"<option CODE>","type":"ExprValue"}
{"exprValueType":"CONST","constType":"Enum","valueType":{"type":"EnumRef","baseType":"DateDeltaUnit","enumNativeName":"DateDeltaUnit"},"enumBaseType":"DateDeltaUnit","enumValue":"DAYS","type":"ExprValue"}
{"exprValueType":"CONST","constType":"JavaObjectFactories","objectDescriptor":"BEAN_METHOD-DateExtensions-now","valueType":{"type":"Object","baseType":"Date"},"type":"ExprValue"}
{"exprValueType":"VAR_REF","varBlockId":"<BlockNewVar | BlockForeach | parameter id>","type":"ExprValue"}
{"exprValueType":"THIS_PROCESS","constType":"BoiRefCode","type":"ExprValue"}
{"opType":"Concat","leftExprId":"<expr>","rightExprId":"<expr>","more":{"<id>":{"opType":"Concat","order":10,"exprId":"<expr>"}},"type":"ExprOp"}
{"leftExprId":"<expr>","actId":"F-substring-K-FIX-T-String","argExprIds":{"startIndex":"<expr>","endIndex":"<expr>"},"type":"ExprAct"}
{"funcName":"is_formula","args":{"<callee parameter id>":{"name":"#текст#","order":1,"exprId":"<expr>"}},"type":"ExprCall"}
```

In order: text, number, boolean (`"yes"`/`"no"`); the two EMPTY header constants — a boolean without `value`
(IDE `<пусто>`) and a record of a BO without `boiId` (IDE `БО/<name>.<пусто>`; `valueType.baseType`
`BoRefCode` with `constType` `BoiRefCode`, as the IDE writes it; runtime of `<пусто>` in `ЕСЛИ` `[U]`); a BO
**type** (left operand of create-instance and `findByFilter`); a concrete **record / dictionary row**; a
**SingleSelect option** (`optionId` = the option CODE; an option cannot be stored in a variable); an **enum**
constant; a **built-in object** («Встроенные объекты», `objectDescriptor` from `load-const-field-list`
`JAVA_OBJECT_FACTORY_LIST`); a variable / parameter reference; **`THIS_PROCESS`** = the record the script runs
on (IDE «ЭТА ИНСТАНЦИЯ» in a BO script, «ЭТОТ ПРОЦЕСС» in a process); an operator (third and further operands
in `more`, by `order`); an action (`argExprIds` keyed by the ARGUMENT NAME of `load-act-details`; none → no
`argExprIds` key); a method call (**`args` keyed by the CALLEE's parameter id**, each value an OBJECT
`{name, order, exprId}` — `name`/`order` cosmetic; the callee must exist first). An empty text constant read
back has no `value` key. A string compare of unknown operand types: `('' ⊕ #код#) Eq #токен#`.

**The enum-typed keys — write ONLY these values** (anything else bricks the BO's scripts for good, trap 49):

| key | values |
|---|---|
| `type` (block) | `BlockNewVar` `BlockAssign` `BlockIf` `BlockForeach` `BlockExit` `BlockFixMethod` `BlockFixEntryPoint` (old-panel `BlockSetVar` `BlockSetField` `BlockObject` `BlockReturn` `BlockSwitchExit` `BlockFunc` exist — do not generate them, they cost `WARN used_deprecated_blocks` and an unoptimised run) |
| `type` (expression) | `ExprValue` `ExprOp` `ExprAct` `ExprCall` (old-panel `ExprConst` `ExprVar` `ExprField` `ExprObject` `ExprNewBoi` `ExprBoiFind` `ExprCreateObject` `ExprFunc` — do not generate) |
| `exitType` | `FROM_METHOD` `FROM_CIRCLE` `FROM_CIRCLE_ITER` `FROM_METHOD_BY_ARROW` |
| `exprValueType` | `CONST` `VAR_REF` `THIS_PROCESS` |
| `constType` | `String` `BigDecimal` `Boolean` `Date` (value format `[U]`) `GeoPoint` (`latitude`, `longitude`, `geoPointShowType` `DEGREES_PARTS`/`DEGREES_MIN_SEC`) `BoRefCode` `BoiRefCode` `SingleSelectRefCode` `Enum` `JavaObjectFactories` `ScriptMethodRef` (`value`) `PrintFormRef` (`boCode`, `printFormCode`) `ReportRefCode` (`reportCode`) |
| `opType` (17) | `Concat` (◊, more: Concat); `Plus` `Minus` `Mul` `Div` (more: the same four); `And` `Or` `Xor` (more: the same three); `Not` (unary — `leftExprId` only); `Less` `LessEq` `More` `MoreEq` (more: the same four); `Eq` (more: `OrEq` «или =»); `NotEq` (more: `AndNotEq` «и ≠»). Not `Multiply`/`Divide`/`GreaterEq` |

`enumBaseType`/`enumValue`, `actId`, argument names and `varName` are plain strings — a wrong one is reported
by `translate-script`, not stored as poison. The 16 enums and their values: `load-const-field-list`
`ENUM_LIST` / `ENUM_VALUE_LIST`.

**Reading and writing data — two hops, each one `ExprAct`:**

    hop 1  field      {"leftExprId":<the object>, "actId":"F-<field code>-K-DYN-S-boi_fields"}
    hop 2  its value  {"leftExprId":<hop 1>,      "actId":"F-VALUE-K-DYN-R-D-S-boi_fields"}

- `<the object>` is a `VAR_REF` to a BO-typed variable / parameter / foreach element, or `THIS_PROCESS`. The
  field actId is built from the field CODE alone, case-sensitive. **Without hop 2 you get a reference, not a
  value** — it compares as if dereferenced but concatenates as garbage; every read ends with hop 2.
- **Writing a field** = `BlockAssign` whose `leftExprId` is the hop-2 act.
- `INPUT_TEXT_LANG` (and the system `label` of every dictionary row) reads with a third hop
  `F-RUS-K-DYN-S-TextLang`; write ONE language with `F-VALUE_IN_LANG-K-DYN-R-D-S-boi_fields` on hop 1, arg
  `language` = Enum `MybpmLang` `RUS`. Assigning to the hop-3 getter compiles and does nothing.
- **Clearing a field has no confirmed form** `[U]` — do not invent an empty date/number/option constant; leave
  it out and say so.
- **A link-many field** (`BO` TABLE / MULTIPLE, `CO`): hop 2 is `Bo/BoiRefCode[]` — foreach over it; on hop 1:
  add `F-ADD-K-DYN-R-D-S-boi_fields` (arg `adding`), count `F-COUNT-K-DYN-R-D-S-boi_fields` (also a counted
  loop's bound), `F-DELETE` / `F-FIRST` / `F-LAST`; `F-VALUE_FROM_LIST-K-DYN-R-D-S-boi_fields` («Значения как в
  реестре») = the same records in the target registry's sort order, without drafts (`#Значение` has no order
  and may hold drafts). **Row order is not a contract.** Create a record with `F-CI-K-DYN-R-C-S-bo_fields` on a
  `BoRefCode` constant. A **`SINGLE`** `BO` field is ONE record, not an array: no `F-ADD`/`F-DELETE`
  (`exprAct__noDefinitionForActId`), set it by assignment `….<single>.#Значение = #запись#`.
- **A `CO` element's fields are the composite's attributes**: `CO_CODE-<composite code>-F-<attribute
  code>-K-DYN-S-boi_fields`, then hop 2; the plain `F-<code>-…` does not exist on a CO element. A `BO` reference
  and a `CO` assign both ways `[C]`; `<bo> = <co>` with an element of another source than that BO fails at run
  time («…setFieldAsBoiRefCode») and the record is not saved (`MYBPM-IMPORTS.md` 0S.7).
- **A child's field written by a script** reaches the child only when the PARENT form is saved (lost on
  cancel) — unless `#Сохранить` (`F-saveBoiChanges-K-FIX-T-BoiRefCode`, void, on a RECORD only) stores it at
  once. A process Script / Switch figure's writes are saved when the figure is left; no `#Сохранить` needed.
  An open card does not show them until reopened — the client never refreshes a record by itself `[C]`; a
  process can push a refresh of one record to one user with a dedicated method `[C]` (its name `[U]`).
- **A DEV record's script sees only DEV records in its `BO`/`CO` fields** (collections read empty otherwise).
- **A date filter compares by the field's unit in the stand's time zone** `[C]`: `DATE` by day, `YEAR_AND_MONTH` by month,
  `YEAR` by year — `ExactEquality (20.10.2026)` on a month field finds every October record; `PERIOD*` has no filter.
- A dictionary at run time: `F-findByFilter-K-FIX-T-BoRefCode` on a `BoRefCode` constant → rows (no drafts;
  it searches the stand's search index `[C]`, whose lag behind a save a person in the UI never notices `[C]`);
  `code` matching is case-sensitive.

**Core actIds** (the rest of the 476: walk `load-act-record-list` / `load-act-details` by `valueExtType`, the
catalogue calls below — an actId found in neither does not exist): `#Длина` `F-length-K-FIX-T-String`;
`#Пусто?` `F-isEmpty-K-FIX-T-String`; `#Подстрока` `F-substring-K-FIX-T-String` (`startIndex`, `endIndex`;
0-based, end exclusive); `#Заменить` `F-replaceByTemplate-K-FIX-T-String` (`target`, `replacement`,
`needReplaceAll`; LITERAL); `#Регулярка?` `F-doesItMatchARegularExpression-K-FIX-T-String` (`regExp`);
`#Содержит` `F-contains-K-FIX-T-String` (`fragment`); `#В число` `F-convertToBigDecimal-K-FIX-T-String`;
`#Взять целую часть` `F-intPart-K-FIX-T-BigDecimal`; `#Взять дробную часть` `F-fractionPart-K-FIX-T-BigDecimal`;
`#Модуль` `F-abs-K-FIX-T-BigDecimal`; `#Округлить до целого` `F-round-K-FIX-T-BigDecimal`; `#Округлять дробную
часть` `F-roundFractionPart-K-FIX-T-BigDecimal` (`value`); `#не чётное ли?` `F-isOdd-K-FIX-T-BigDecimal`. No
`indexOf` (only `F-returnLastIndex-K-FIX-T-String`), no `ceil`, no «strip trailing zeros».

**Language limits.** No `while` (a bounded loop = `ЦИКЛ i : 200` + `FROM_CIRCLE` on the exit condition), no
array literals (an array is only a parameter type or what an act returns), no dynamic dispatch (no call by a
name from data, no field chosen at run time — one `ЕСЛИ` per field).

**The rules — each has silently broken a real script:**
1. Never compare numbers with `Eq`/`NotEq` — `BigDecimal.equals`, scale-sensitive (`4/2 = 2` is false);
   equality = «not less and not more», a zero guard likewise. `Less`/`More` are safe.
2. Test a boolean as the bare `ifExprId`, its complement as plain «ИНАЧЕ» or `Not`; `Eq` between an act's
   `boolean` and a «Да/Нет» constant is the always-false `WARN exprOp__equalsDifferentTypes` (above).
3. Exactly one `FROM_METHOD` per method, at the end.
4. (Clipboard / `paste` route only) a body pasted without its hat types every parameter as a NUMBER: a text
   parameter needs `Пусть #x# = '' ⊕ <параметр>` as the first block, or string assignments vanish. A body that
   reads parameters goes by `apply-update-cmd` with the hat, never by `paste` (above).
5. No chained comparison — `a > b > c` is `(a > b) > c`; use `And` or nested `ЕСЛИ`.
6. Every expression referenced exactly once.
7. Variable names unique within a scope, loop elements included.
8. `#Подстрока` with `start >= end` returns the WHOLE string — guard `ЕСЛИ конец > начало … ИНАЧЕ x = ''`.
9. `#Заменить` is literal; a broken regex in `#Регулярка?` returns `Нет` silently; anchor `^…$`; inside `[…]`
   escape punctuation (a bare `-` is a range) but never backslash a letter (`\o` breaks, `\d` is a digit
   class) — words go into `^(?:or|and)$`.
10. Number → text is `BigDecimal.toString()`: the scale survives (`3.000000000000`) and `0/100` prints `0E-30`.
11. No `while` (above); bind a loop bound to a value that cannot change inside it.
12. Write callees before callers.
13. Enum-typed keys take only the values of the table above.

**Self-check before every `apply-update-cmd`** (the server stores any shape; `translate-script` catches only
part of it): (1) walking from the hat / entry point by `downBlockId` / `thenBlockId` / `bodyBlockId` /
`branches[*].blockId` reaches every block exactly once; (2) no dangling id (`*ExprId`, `exprId`, `argExprIds`
values, `blockId`, `circleBlockId`) — `actId`, `targetArrowId`, `boiId`, parameter ids are external; (3) every
expression referenced exactly once, none zero times; (4) every `VAR_REF.varBlockId` is a parameter id of the
hat or a `BlockNewVar` / `BlockForeach` earlier on the path; (5) no name re-declared while in scope; (6) every
id and every `branches`/`more` key is 16 characters; (7) the house style below; (8) every object-valued key
(`args`, `argExprIds`, `branches`, `more`, `params`, `valueType`) has exactly the shape of the templates above.

#### House style — naming and layout of a script (same rule as `MYBPM-IMPORTS.md` §0S.2a)

The platform enforces none of this (`varName` is a free string); it is the convention every script for this
user follows — apply it when writing, and do NOT flag it as a defect when reading a script back.

**Language.** Variable and module names are **Russian**. Exceptions: method **parameters** are English
`snake_case` with no decoration (`step`, `formula`, `model_step`); loop **counters** are bare `i`, `j`, `k`.

**Decoration — what the variable holds decides the wrapper:**

| holds | wrapper | case | example |
|---|---|---|---|
| a field reference — anything that has `.#Значение` (hop 1, no VALUE) | `~…~` | first letter capital | `~Статус~`, `~Шаги~` |
| a BO type (the `BoRefCode` constant) | `%…%` | the BO's **display name**, not its code | `%Шаг модели%` |
| a collection of ONE element by design | `[…]` around the element's own name | element style | `[#ответственный#]`, `[~Ссылка~]` |
| a collection that may hold MORE than one | `<…>` around the element's own name | element style | `<#шаг#>`, `<~Ссылка~>` |
| everything else — text, number, date, a **record (instance)** | `#…#` | **all** lower case | `#сумма ндс#`, `#заявка#` |
| a module | `\|…\|` | free | `\|Проверка ИНН\|` |
| a loop counter | none | — | `i`, `j` |

- A **record is `#…#`**, the **field holding records is `~…~`**: `~Шаги~` is the field, its `.#Значение` is
  `<#шаг#>`, one element is `#шаг#`. A field with a plain value is `~…~` too (`~Статус~` = `#заявка#.Статус`).
- `[…]` vs `<…>` is decided by design, not by the run-time count; the element inside is singular, in its own
  style.
- **A boolean ends in `?` inside the wrapper**: `#найдено?#`, `~Активен?~` (modules excepted).
- **A trailing `*` marks the inner twin of an outer variable**: a nested scope that needs its own variable for
  the same thing keeps the outer plain and names the inner with `*` before the closing wrapper — `~Человек~`
  in the parent loop, `~Человек*~` in the child; `~Объем~` of a row, `~Объем*~` of the record made from it.
  **It is the convention, not a defect — never flag it.**
- **Templates**: a name may embed another's — `#пароход ${#имя парохода#}#` («the пароход whose name is in
  `#имя парохода#`»); the `${…}` stays in `varName` literally, nothing substitutes it.

**Layout — declarations first.** A script (and every module) opens with a header of `Пусть` blocks; below it
only assignment and logic (loop elements are declared by their loop). A header line declares empty or
initialises at once:

| kind | empty declaration | IDE shows |
|---|---|---|
| text | `Пусть #текст# = ''` | `''` |
| number | `Пусть #сумма# = 0` | `0` |
| boolean | `Пусть #найдено?# = <пусто>` — a `Bool` CONST without `value` | `<пусто>` |
| record | `Пусть #шаг# = %Шаг модели%.<пусто>` — a `BoiRefCode` CONST with `boCode`, without `boiId` | `БО/<name>.<пусто>` |
| field reference | none — initialise: `Пусть ~Статус~ = #заявка#.Статус` | |

**Modules.** A module is a **boolean variable** `|Имя|`, unique within the Company, used **only** as the sole
condition of an `ЕСЛИ` with **no `ИНАЧЕ ЕСЛИ` and no `ИНАЧЕ`**: header `Пусть |Проверка ИНН| = Да` (Да / Нет /
`<пусто>`), any assignment on the way switches it, `ЕСЛИ |Проверка ИНН|` holds the module's own header and logic.
- The body of a module is **byte-identical everywhere** in the Company — change one, change all.
- **No `ЭТА ИНСТАНЦИЯ` / `ЭТОТ ПРОЦЕСС` inside a module**; the record comes in as an outer variable.
- A module uses its own variables and outer ones; every place it is used must have, in scope, outer variables
  of exactly those names and types.
- Modules nest, and one module may be used more than once — two copies in two `ЕСЛИ` bodies do not clash
  (names are unique per scope). **Compose anything but a trivial script out of modules.**

Self-check: every name decorated, `#…#` all lower case, inner twin ends in `*`, booleans end in `?`, counters
bare, header before logic, a module's `ЕСЛИ` holds only `|…|` with no other branch, no `ЭТА ИНСТАНЦИЯ` inside a
module, every copy of a module byte-identical.

#### What the built-in operations do at run time (same as `MYBPM-IMPORTS.md` §15)

- **Numbers are Java `BigDecimal`** `[C]`: `Eq` = `equals` (scale-sensitive: `2.0 = 2`, `4/2 = 2`, `1+1.0 = 2`
  all false; `Eq 0` misses `0.0`), `Less`/`More` = `compareTo`. Division has **scale 30** and never throws on a
  non-terminating quotient (`1/3` → `0.333…` 30 digits); a number FIELD shows its own display format.
  `#Округлять дробную часть: N` = `setScale(N)`; `#Взять целую часть` truncates toward zero (negative input
  `[U]`). Division by zero `[U]` — guard divisors with `Less`/`More`.
- **Number → text** (`'' ⊕ число`) = `BigDecimal.toString()` `[C]`: the scale stays, and `0/100` gives `0E-30` —
  parse with `^[-+]?[0-9]+(?:\.[0-9]+)?(?:[Ee][-+]?[0-9]+)?$`. `#В число` needs a DOT separator `[U]`. `Less`/`More`
  on TEXT compare lexically (`"10" < "9"`) `[I]` — wrap both sides in `#В число`.
- **Strings**: `Eq` is case-sensitive and nothing folds case `[C]`; `#Заменить` is literal `[C]`; `#Подстрока`
  0-based, `start >= end` → the whole string `[C]`.
- **Regex = `java.util.regex`**: a `PatternSyntaxException` is swallowed (returns `Нет`) `[C]`; `regExp` may be a
  variable `[C]`; anchor `^…$` (find vs matches `[U]`).
- **Booleans**: a checkbox's value act is a valid bare `ЕСЛИ` condition `[C]`; concatenated into text it gives
  `true` / `false` (not `Да`/`yes`/`1`) `[C]`. `Or` `Xor` `Not` `LessEq` `MoreEq` `OrEq` `AndNotEq` run correctly `[C]`.
- **Control flow**: an `ИНАЧЕ ЕСЛИ` chain runs ONE branch; an early `FROM_METHOD` inside a branch works (the
  blocks after the `ЕСЛИ` do not run) `[C]`; `FROM_CIRCLE` works from inside a branch of its loop `[C]`; no
  iteration over a record's fields or over BO codes.
- `F-CI` creates the record immediately; one never `F-ADD`ed to a list may stay an orphan `[I]`.

#### Wiring scripts onto a BO headlessly — `save-bo-scripts` `[C]`

The IDE's own sequence; it works alone, also on a BO that has NO scripts:

1. `v2/bo-scripts-editor/load-bo-script-versions` P `{boId}` → a BO that never had scripts still has one
   version, `isTest:true`, `isWork:false` — take its `boScriptModId`. (A BO without scripts is absent from
   `script-browser/load-tree`; find its id with `load-bo-id-by-code` P `{boCode}`, §R4.)
   **Right after the BO is created that first version is blind** `[C]` (trap 68): its `load-bo-def-list
   {scriptModuleId, scriptId:null}` is `list: []` for a few seconds, and meanwhile every field act fails
   `translate-script` with `exprAct__noDefinitionForActId`. Poll it until the list is non-empty, then wire and
   write into that version — it translates and `in-work-bo-script-version` accepts it. If it stays empty,
   `copy-bo-script-version` P `{boId, boScriptsId}` and work in the copy `[I]`.
2. `v2/script/load-new-ids` P `{count: N}` → N fresh script ids (one per hook / field script).
3. `v2/bo-scripts-editor/save-bo-scripts`, **everything in the BODY half**:
   `{id: <boScriptModId>, boId, onOpenFormScriptId, afterSaveScriptId, onCloseScriptId,
   onInstanceCreationId, fieldScripts: {<fieldID>: {afterChangeScriptId}}, methodScriptIds: []}` → empty
   200. Keyed by field ID here (the archive keys by CODE). Send the whole record — it replaces the wiring.
   **A field script is unwired by leaving its field out of `fieldScripts`** `[C]`. **A hook cannot be unwired**
   `[C]`: a hook sent as `null` or `""` is ignored and keeps its id (the IDE itself fills all four). To make a
   hook do nothing, write it the body «entry → `BlockExit FROM_METHOD`» (trap 68b).
4. Each script is now empty (`load-script-def` → `{blocks:{}, expressions:{}}`): write its body with
   `paste` + `apply-update-cmd` (above), hat and exit included, then `translate-script`.
   **A hook whose body was written and then emptied fails every form save** `[C]` (trap 68b): `translate-script`
   says `noEntryPoint`, and the save answers `SHOW_NOTIFICATION` with `notificationBody.notificationText.text`
   `script_after_save_error` (details `script_after_save_cause`) and no `CLOSE_DIALOG_SAVE` — nothing is stored. A
   wired hook never written («Не определён скрипт») blocks nothing. A hat with no block below fails translate
   (`block_noDownBlock`), so the neutral body is the hat + `BlockExit FROM_METHOD`. Per-version: a body written in
   one script version leaves the other versions' bodies as they were `[C]`.
5. **A TEST version runs only on test records** (`boiState: DEV`, the registry tab «Тестовые»); ordinary
   records keep running the work version (none → nothing runs). **And on a DEV record the script sees only
   DEV records in its `BO`/`CO` fields** `[C]` — links to ordinary records read as an empty collection, so test
   link logic with DEV children, or promote the version and test on an ordinary record (`MYBPM-IMPORTS.md` 0S.7). `in-work-bo-script-version`
   P `{boId, boScriptsId}` makes it the work version and the stand immediately creates a new test
   version (a copy, next number, comment NOT copied). It answers `[]` when it published; a refusal is a list
   `[{text:"script_<hook>_cause", interpolateParams}]` (`script_after_save_cause` — a hook that does not
   translate) and the version stays TEST `[C]`. Wired hooks with no body («Не определён скрипт») do not block it.
   In the UI it is the version selector's ⋮ «Опубликовать» («The script IDE in the UI» below).

- The UI lists every field in «Изменение поля» **except `TAB_GROUP` and `PROGRESS_BAR`**; the wiring
  itself accepts them, and scripts on both fire `[C]`.
- When each hook fires, and which record calls trigger it: §6b and `MYBPM-IMPORTS.md` §15 «When each hook
  runs».

#### The catalogue calls — the IDE's whole palette, headlessly `[C]`

All `POST /web/v2/script/<method>`; `P` = the params half, `B` = the body half. They are what the IDE
itself calls to fill its dialogs; `MYBPM-IMPORTS.md` §12a is the complete result.

| method | send | returns |
|---|---|---|
| `load-func-groups-definition` | P `{scriptModuleId, scriptId}` | `{groups:{<groupId>:{name, functions:{<funcId>:{args:{a0…}, returnDefinition}}}}}` — the old-panel functions |
| `load-objects-definition` | same | `{objects:{MybpmUrl, MybpmFile, SignedField, MybpmSignature, ProcessServiceCaller}}` with `members` |
| `load-enums-definition` | same | 5 enums only — the full 16 come from `load-const-field-list` below |
| `load-bo-def-list` | same | `{selfBoId, list:[{id, name, code, fields:{<fieldId>:{label, code, valueExtType}}}]}` — every BO the script may see |
| `load-const-value-type-list` | P `{filter:null}` | the 15 value kinds of «выберите значение» |
| `load-const-form` | P `{baseType}` (`String`, `Enum`, `JavaObjectFactories` …) | the form of a constant: which keys it writes (`updateDotPathMap`) and which list feeds it (`fieldCode`) |
| `load-const-field-list` | B `{fieldCode, inputDataValues:{…}, isProcessTest:false, scriptModuleId, ownerBoIsProcess:false, filter:"", offset:0, limit:1000}` | a list for a constant: `ENUM_LIST`, `ENUM_VALUE_LIST` (`inputDataValues:{enumBaseType}`), `JAVA_OBJECT_FACTORY_LIST`, `SCRIPT_METHOD_LIST`, `REPORT_LIST`, `PRINT_FORM_LIST`, `BOOLEAN_LIST` … **`inputDataValues` is an object — an array answers 400 «Failed to read request»** |
| `load-act-record-list` | B `{filter:"", offset:0, limit:500, leftType:<valueExtType>, companyId, testMode:false, contextOwnerBoId}` | the actions on a value of that type (`[{id, displayStr}]`); **`companyId` is required** (missing → `NullPointerException: strId …`); it is `companyId` of `GET /web/v2/auth/load-auth-info` |
| `load-act-details` | B `{leftType, actId, companyId, testMode:false}` | `{name, description, arguments:[{argId, type, canBeEmpty}], ret:{type}}` |
| `load-value-ext-type-for-expr` | B = an expression (e.g. a `JavaObjectFactories` constant) | its `valueExtType` |
| `load-predefined-expr-value-params-for-ext-type` | B = a `valueExtType` | the default keys of a new value in a slot of that type |

A `valueExtType` is `{type, baseType, isArray, boCode?, boId?, enumNativeName?}` — e.g.
`{type:"Text",baseType:"String"}`, `{type:"Bo",baseType:"BoiRefCode",boCode,boId}` (a record),
`{type:"Bo",baseType:"BoRefCode",boCode,boId}` (the BO type). Walk: `load-act-record-list` →
`load-act-details(ret.type)` → `load-act-record-list(ret.type)` …

#### The script IDE in the UI — dialog, versions, lists, canvas `[C]`

Every edit in the IDE is saved the moment it is made — there is no СОХРАНИТЬ anywhere in it; each control below
names the call it sends. Controller prefixes: `v2/bo-scripts-editor/…` for versions, wiring and local methods,
`v2/script/…` for everything on the canvas.

**Opening.** BO constructor `…/business-objects/editing/<boId>/object-editing` → the «scripts» icon at the top
right (grey on a BO without scripts, orange with them) → dialog **«Настройка скрипта»**, on the TEST version.
Opening it sends `load-bo-script-versions {boId}` → `load-bo-scripts` → and, for every hook not yet wired,
**`load-new-ids` + `save-bo-scripts` with all four hook ids** — merely opening the dialog wires the four hooks
(empty, «Не определён скрипт»; they block nothing). Header: «Настройка скрипта», the version selector «Версия: N
(Тест)», the diagnostics badge. **Escape closes the whole dialog** (trap 88); so does a click outside it.

**The version selector** (click «Версия: N (…)»; no call — the versions came on open) lists one row per version
`{icon} Версия: N <comment> ⋮`: wrench = the test version, gauge = the work one, gear = any other; order work,
test, then the rest by number descending. A row's ⋮ opens that version in the dialog AND its menu, which differs
by state:

| version | ⋮ menu | calls (P `{boId, boScriptsId}` unless noted) |
|---|---|---|
| test | Опубликовать · Изменить комментарий · Дублировать | «Опубликовать» → confirm «Вы устанавливаете версию в работу» Да / Нет → `in-work-bo-script-version` → toast «Скрипты были успешно опубликованы», or «При публикации найдены ошибки:» on a refusal (step 5 above) |
| work | Убрать из опубликованных · Изменить комментарий · Дублировать | «Убрать из опубликованных» → confirm «Вы убираете из опубликованных» → `unset-in-work-version` P `{boId, boScriptId}` (singular); the version becomes an ordinary one, no new version |
| other | Сделать тестовой · Изменить комментарий · Дублировать · Удалить | «Сделать тестовой» → no confirm → `in-test-bo-script-version` (the old test version becomes ordinary); «Удалить» → confirm «Вы удаляете версию» → `remove-bo-script-version`, the dialog returns to the test version |

«Изменить комментарий» → popover input + «Сохранить» → `change-bo-script-version-comment` P `{boId, boScriptsId,
comment}`. «Дублировать» → no confirm → `copy-bo-script-version` → the copy takes the next number, ordinary, with
the SAME comment (publishing does not copy the comment). The test version has no «Удалить», the work one no
«Сделать тестовой»; publishing is only from the test version. Wait ~0.5 s after opening ⋮ — a click while the
menu still animates is lost.

**The diagnostics badge** (red, with a number) is the count of the last `translate-script` answer; a click toggles
an inline list `err <message>` under it, no call. A block with an error carries a small «err» mark on the canvas.

**Left column, tab «Скрипты»**: the four hooks Открытие / Сохранение / Добавление новой записи / Закрытие, then
the field scripts. The green ⊕ «На изменение Поля» → popover with a search and a CHECKBOX per field not yet wired
(BUTTONs included — their «На нажатие» is the same slot; not `TAB_GROUP` / `PROGRESS_BAR`); ticking one closes
it and wires at once: `load-new-ids {count:1}` → `save-bo-scripts` with `fieldScripts.<fieldId>.afterChangeScriptId`
added → the new, empty row opens. Rows are sorted by label. A row's hover trash → «Удаление элемента» Да / Нет →
`save-bo-scripts` without that key (the def stays orphaned).

**Tab «Локальные методы»**: «⊕ Добавить» → no dialog: `create-local-method {boScriptsId, methodName:"Новый
метод"}` → `list-local-methods` → the method opens with its bare hat «МЕТОД / Новый метод». Row hover trash →
«Удаление элемента» Да / Нет → `delete-local-method {boScriptsId, scriptId}`. **Nothing checks for callers**
(trap 90): a caller then fails `translate-script` with `exprCall_funcName__notFound`, and publishing refuses.

**Method signature** (local and global alike): click the method NAME on the hat → an inline panel: name input
(typing sends `apply-update-cmd` `BlockFixMethod__change_methodName` = `Set blocks.<hat>.methodName`), «Параметры
метода» «+ Добавить» (`load-new-ids {count:1}` → `BlockFixMethod__addParam` `Set blocks.<hat>.params.<id> =
{name:"арг1", order:N, type Text}`), per parameter a name input (`BlockFixMethod__paramName`, sent on blur), a
type select Текст / Число / Логический / Дата / Поле / Инстанция (`BlockFixMethod__paramType`; «Инстанция» adds a
BO select → `{type:"Bo", baseType:"BoiRefCode", boCode}`, «Поле» a BO and a field select → `{type:"Bo",
baseType:"BoiFieldRefCode", boCode, fieldCode}`) and ×, and «Возвращает» — «Нет (void)» or the same six
(`BlockFixMethod__returnType`; void = `Unset`). A global method's panel starts with the fixed row «эта
инстанция — из вызывающего скрипта» (the implicit `__gsm_self__` parameter above).

**The canvas.** The `»` button at its top left unfolds the toolbox: ТОЧКА ВХОДА (hooks and process scripts only,
not in a method), «Пусть переменная =», «⬭ = ‹значение›», «Выход», «.‹действие›», «‹Вызов метода›», «Если … то»,
«Цикл элемент :», and `+ ∙ И =`. «.‹действие›», «‹Вызов метода›» and `+ ∙ И =` are EXPRESSIONS, the rest
statement blocks. Every gesture is one `apply-update-cmd` (§5g «Writing a script headlessly» — the command `name`
in brackets):

- a block dragged from the toolbox lands FREE (`CREATE_BLOCK`, wrapped in a `BlockFixEmpty` with x/y; ТОЧКА
  ВХОДА lands bare), onto a block's bottom connector it is attached (`CREATE_BLOCK_AND_CONNECT_DOWN`; «Выход» in
  a hook or method comes with `exitType FROM_METHOD`); a free block dropped with its top on a connector →
  `RECONNECT_BLOCK_TO_DOWN`; moved free → `MOVE_BLOCK`. **Dragging a connected block by its frame detaches it**
  (`MOVE_BLOCK` unsets the parent's `downBlockId`) — trap 89. Grab a block by its body, not by a «‹…›» text
  (that opens a picker);
- an expression from the toolbox dropped off any socket → `CREATE_EXPRESSION_WITH_FIX` (free, its x/y = its
  left-middle point), into an EMPTY socket → `CREATE_EXPRESSION_AND_DROP_INTO_BOND`; pulled out of a socket →
  `MOVE_EXPRESSION_AND_CREATE_FIX`; socket → socket (or free → socket) = one `DROP_EXPRESSION_INTO_BOND`; an
  occupied socket accepts nothing. The drop point is about half the dragged expression's height plus 15 px BELOW
  the pointer (grabbing a 36-px expression at its middle, hold the pointer ~33 px above the target socket). A type
  mismatch is accepted on drop — `translate-script` reports it;
- **there is no «wrap» command**: to put `.‹действие›` around an expression, pull the expression out, drop
  «.‹действие›» into the empty socket, drop the expression into its left socket, pick the act. A field write is
  two acts — `ЭТА ИНСТАНЦИЯ.<поле>.#Значение = …`; an assign whose left is the bare field act shows no «=»;
- a click on an empty socket creates the empty value at once (`Bond_newExprValue`) and opens «выберите
  значение»: a type filter and 15 kinds (Переменная, ЭТА ИНСТАНЦИЯ, Аналитика, Бизнес-объект (тип / экземпляр),
  Встроенные объекты, Гео-координаты, Да/Нет, Дата/время, Метод скрипта, Одиночный выбор, Перечисление, Печатная
  форма, Текст, Число); clicking a kind sets it at once (`ExprValue_ChangeConstType`; «ЭТА ИНСТАНЦИЯ» =
  `THIS_PROCESS` in a BO script too), the right column then lists its items — a variable or a method parameter
  → `ExprValue_changed_varBlockId` (a parameter is referenced by its PARAM id). A second-level list such as
  «Встроенные объекты» may open EMPTY («Данных нет») until «Загрузить ещё»;
- «‹выберите действие…›» → `load-act-record-list` (20 at a time, «Загрузить ещё») + `load-act-details`: a filter,
  the acts of the value on the left, and on the right the chosen act's description, argument table (Имя / Тип /
  ОДЗ / Описание) and «Возвращаемое значение». **A row click only shows the details; «(Выбрать)» or a
  double-click on the row picks it** → `ExprAct__changeAct`;
- «‹выберите метод…›» on a «‹Вызов метода›» → `load-module-methods` → a filter and one row per method
  `name(params)`, a global one marked «· глобальный» → `ExprCall__changeFuncName` (`funcName` + `args` keyed by
  param id, `exprId` empty); each argument socket is then filled like any socket
  (`Set expressions.<call>.args.<paramId>.exprId`);
- a click on an operator glyph lists the 17 operators (◊ Конкатенация строк, =, ≠, +, -, ∙, /, И, ИЛИ, ИЛИ-ИЛИ, НЕ,
  <, ⩽, >, ⩾, «или =», «и ≠») → `ExprOp__change_opType`; the toolbox `+` is `Plus` — text is joined with ◊ (`Concat`);
- «‹выберите выход…›» on «Выход» → a filter and the exits of the context (in a method only «Выйти из метода») →
  `BlockExit__change`.

**Undo / redo** are keyboard-only, on the canvas: **Ctrl+Z** = `v2/script/undo`, **Ctrl+Shift+Z** =
`v2/script/redo` (P `{scriptModuleId, scriptId}`, body `{}`); Ctrl+Y does nothing. The stack is server-side per
script and survives a page reload.

**Pickers near the dialog edge are clipped** (trap 91): the act picker's «(Выбрать)» and the lower value kinds
(Текст, Число) can fall outside the dialog, and a click there lands on the backdrop and closes the dialog. Use the
double-click on the act row, or scroll the canvas so the socket sits away from the right and bottom edges.

**«Глобальные методы»** (`/settings?settingsOpenPageUrl=global-script-methods`): a list «Глобальные методы» with
«⊕ Добавить» and a search, empty «Нет глобальных методов»; the right side is the same canvas (no version selector —
the company module has none). «Добавить» → `create-company-global-method {methodName:"Новый метод"}` →
`ensure-company-global-script-module` → `list-company-global-methods` → the new row is open. A rename on the hat
shows in the list at once. Row trash → «Удаление элемента» / «Удаление элемента <name>» ДА / НЕТ →
`delete-company-global-method {scriptId}`.

**«Браузер скриптов»** (`/settings?settingsOpenPageUrl=script-browser`) is READ-ONLY («Просмотр всех скриптов
компании (только чтение)»): `load-tree` → the folder «Глобальные методы» (its ⊕ creates a global method and jumps to
the screen above) and one folder per BO with scripts; ▸ → `load-children` → «Скрипты формы» (the four hooks,
each tagged «test» when it is the test version's) and «Изменение полей». A script click opens its canvas — no
toolbox, drags do nothing — with «← Назад» and the diagnostics badge. The search («Поиск: текст, число, плашка, поле,
метод…») sends `search {query}` on typing → hits `{scriptModuleId, scriptId, scriptType, baseType, testMode,
pathLabels, matchReason, focusExprId, focusBlockId}` shown as «<BO> (бизнес-объект) / Скрипты формы / <hook>»
over the reason («Вызов метода «<имя>»», «Название: <скрипт>»); a hit opens the script with that expression
highlighted; nothing → «Ничего не найдено». It finds method names in calls and script names; a field's label or
code and a BO's name gave no hit. A click on a «Вызов метода» opens the method's own script `[I]`.

#### Pasting a script in the UI — the canvas context menu «Вставить»

The UI route for a script body (same protocol as `MYBPM-IMPORTS.md` §0S.12 / §14); the JSON is the clipboard
form of §5g «The script language» (`copiedType: "SCRIPT_BLOCKS"`, `startBlockIds` = ONE id).

1. **The path that works is the canvas CONTEXT MENU** `[C]`: open the hook / method in «Настройка скрипта»,
   clear the old body, right-click the empty canvas, pick **«Вставить»**. Ctrl+V pressed by a human user
   is `[U]`. Under browser automation the menu reads `navigator.clipboard.readText()` and fails — override it
   first and click with a REAL mouse click (§10 «Pasting into the Block IDE from automation»).
2. **Put the JSON on the clipboard as text** `[C]`: on Linux/Wayland `wl-copy --type text/plain < file.json`;
   a bare `wl-copy` advertises `application/json` and the paste is silently ignored. Check with
   `wl-paste -n | md5sum` against the file. `wl-copy` daemonises — never end a piped script with it.
   The file is **pure ASCII**, every non-ASCII character a JSON `\uXXXX` escape (`MYBPM-IMPORTS.md` §0S.3) `[C]`:
   raw Cyrillic read in another code page on the way (Mac Roman, Windows-1251 …) pastes as broken names
   (`#–ø–æ–¥‚Ä¶#`) without a warning; the escapes paste as Cyrillic.
3. **Hats** `[C]`: a fragment whose `startBlockIds` point at a `BlockFixMethod` is silently NOT pasted, even
   onto an empty canvas — strip the hat (drop it, point `startBlockIds` at its `downBlockId`, copy its
   `x`/`y` onto that block). A hook / process script WITH its `BlockFixEntryPoint` pastes. A pasted body
   types every method parameter as a Number (rule 4 of «The script language») — a body that reads its
   parameters goes by `apply-update-cmd` instead (§5g «Writing a script headlessly»).
4. **A new method is created first, empty** `[C]`: «Локальные методы» → add (name, parameters, return type)
   — or `create-local-method` / `create-company-global-method` (above) — then copy it out to learn the real
   parameter ids before building the body.
5. **Order** `[C]`: callees before callers (a method pasted before its callee keeps a synthetic param id and
   must be re-pasted); every method before the process script — **an entry point in the clipboard blocks
   method pastes**; copy nothing after it.
6. **Read back**: copy the result out in the IDE (or `load-script-def`) and compare by SHAPE — every id is
   regenerated on paste. Patch the live copy, never re-paste a whole script «just in case»: it reverts every
   IDE edit made since. The menu's paste is `v2/script/paste` + one `apply-update-cmd`, so the API route of
   «Writing a script headlessly» does the same with no UI.
7. **After a structure import of global methods**, touch one in the IDE (any edit saved) or by the API
   `apply-update-cmd` (above): the running copy of the global module is refreshed only then `[C]`.


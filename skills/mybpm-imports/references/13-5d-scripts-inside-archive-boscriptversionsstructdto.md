## 5d. Scripts inside the archive (`BoScriptVersionsStructDto` + `ScriptDefStructDto`) `[C]`

Ticking the per-BO checkbox **«Скрипты»** in the export basket (§2 «Taking a fresh export — the minimum») adds two
kinds of line per BO — this is the ONLY place where a Block IDE script exists outside the IDE:

- **one `BoScriptVersionsStructDto`** — the wiring: which script id sits on which hook;
- **N `ScriptDefStructDto`** — the bodies, one per non-empty script.

```json
{"@class":"…dto.BoScriptVersionsStructDto",
 "ownerBoInfo":{"code":"Model_step","name":"Шаг скоринга","boCategory":"BO"},
 "workScripts":{"onOpenFormScriptId":"cds5Bf2evKhr2aFP","afterSaveScriptId":"vU41J7OAjJwZYI2E",
                "onCloseScriptId":"s1BJw7CmFKAU2Cty","onInstanceCreationId":"BBisvpwrxnArOqD6",
                "methodScriptIds":[],
                "fieldScripts":{"condition":"gAipOTVO0617f7nT","code":"DlQXUgrNRYPh@IQv",
                                "condition_predicat":"6ZE4M2S9bV5dXQ5y","calc":"CkGbRqW3T549boSv"},
                "scriptDefIds":["@VuHX@peh8MAMcjj-s1BJw7CmFKAU2Cty","@VuHX@peh8MAMcjj-cds5Bf2evKhr2aFP",
                                "@VuHX@peh8MAMcjj-gAipOTVO0617f7nT","@VuHX@peh8MAMcjj-6ZE4M2S9bV5dXQ5y",
                                "@VuHX@peh8MAMcjj-DlQXUgrNRYPh@IQv","@VuHX@peh8MAMcjj-CkGbRqW3T549boSv"]},
 "testScripts":{"…same shape…"}}
```

- **The owner is named BY CODE** (`ownerBoInfo`, the `{code,name,boCategory}` triple used everywhere —
  §5's dictionary reference, §6's `boInfo`), never by `oldId`. `boCategory` is the owner's own category:
  scripts are wired onto a `BO_DICTIONARY` exactly like onto a plain `BO`.
- **`workScripts` = the published version, `testScripts` = the draft.** `testScripts` is OPTIONAL;
  a BO never edited in test mode carries `workScripts` alone. (Same split as a
  process: an imported version arrives as `isWork` — §5c.)
- The four hooks are the UI dialog «Настройка скрипта» → «Запуск скрипта на: Открытие / Сохранение /
  Добавление новой записи / Закрытие» = `onOpenFormScriptId` / `afterSaveScriptId` /
  `onInstanceCreationId` / `onCloseScriptId` `[C]` (when each
  one runs: §15 «When each hook runs»).
- **`fieldScripts` is keyed by FIELD CODE** `[C]` — «На изменение <поля>» of the same dialog.
- **A hook id is always written, a body is not.** All four hook ids appear even when the script is empty;
  `scriptDefIds` lists only the scripts that actually have a `ScriptDefStructDto` line. An id absent from
  `scriptDefIds` means «hook wired, script empty».
- **Two id shapes, do not mix them**: `workScripts.*ScriptId` and `fieldScripts.*` hold the **bare** 16-char
  script id; `scriptDefIds` and `ScriptDefStructDto.compositeId` hold `<versions id>-<script id>`. The
  prefix is the version's own id and DIFFERS between the two versions — the same body `KDppzVnPAm0m1FIj`
  appears as `soNeVGRXpXjR~D6A-KDppzVnPAm0m1FIj` under `workScripts` and `iRBrFcK7TvONKo~3-…` under
  `testScripts`. Match a def to a hook by the part AFTER the last `-`.
- `methodScriptIds` lists the BO's own (local) methods (`[]` when the BO has none). **Local methods DO travel** `[C]` (below «Local methods travel»).
  Whether a re-import that omits / nulls a hook UNWIRES it, or that drops a method from `methodScriptIds` removes
  it, is not known yet `[U]` — §18. On the stand a field script is unwired by `save-bo-scripts` without it, a hook
  cannot be unwired at all (make it «entry → `BlockExit FROM_METHOD`»: an EMPTIED hook body fails every form save),
  and a local method belongs to every script version — delete it from each (`MYBPM-UI-API.md` §5g, traps 68a/68b) `[C]`.

### `ScriptDefStructDto` = a Part II script minus the clipboard envelope

```json
{"@class":"…dto.ScriptDefStructDto","compositeId":"iRBrFcK7TvONKo~3-KDppzVnPAm0m1FIj",
 "blocks":{"65c4iuRVsnzusAmN":{"@class":"…bo.process.block.BlockExitStruct","exitType":"FROM_METHOD"},
           "3CXZxkG0ieO1pZV5":{"@class":"…bo.process.block.BlockFixEntryPointStruct",
                               "x":30.0,"y":40.0,"downBlockId":"65c4iuRVsnzusAmN"}},
 "expressions":{}}
```

The `blocks` / `expressions` maps are **the very maps Part II documents** (§§9–13), with exactly two
differences `[C]`:

1. the clipboard's `"type":"BlockNewVar"` becomes a fully qualified
   `"@class":"kz.greetgo.mybpm.reg.structure.model.bo.process.block.BlockNewVarStruct"` — append `Struct`,
   prepend `…bo.process.block.` for a block and `…bo.process.expr.` for an expression (`ExprValue` →
   `ExprValueStruct`);
2. there is **no envelope**: no `copiedType`, no `mouseX`/`mouseY`, no `startBlockIds`. The root is found
   by class — a hook/field script starts at its `BlockFixEntryPointStruct` (the only block with `x`/`y`).

   Inside an `ExprValue`, the clipboard key `valueType` is written `valueTypeStruct` (same object).

Every other key matches byte for byte: `downBlockId`, `varName`+`valueExprId`, `leftExprId`+`rightExprId`,
`ifExprId`+`thenBlockId`+`branches{blockId,order,hasExpr}`, `exitType`, `actId`+`argExprIds`+
`canWriteValue`, `funcName`+`args{name,order,exprId}`+`useArgNames`, `opType`+`more`, and the
`ExprValueStruct` keyset `exprValueType varBlockId boCode fieldCode constType value enumBaseType enumValue
optionCode optionInstanceId optionSource objectDescriptor valueTypeStruct isTextMultiline latitude
longitude methodArgs`. Classes include: `BlockFixEntryPoint / BlockNewVar / BlockAssign /
BlockIf / BlockExit`, `ExprValue / ExprOp / ExprAct / ExprCall`. Numbers are doubles (`"x":30.0`), as in
`gridPosition`.

**Therefore an export is a way to READ a live script off a stand without touching the IDE** `[C]`: unzip,
take the def whose `compositeId` ends with the wanted script id, swap `@class` back to `type`, wrap it in
the envelope of §0S.3 with `startBlockIds` = the entry point — and it is a normal Part II fragment.

### The reverse works too: an archive CREATES scripts on import `[C]`

Such an archive — `CompanyMetadataStructDto` + `BoGroupStructDto` + `BoStructDto` +
`BoScriptVersionsStructDto` + N × `ScriptDefStructDto` — is built by hand from the two shapes above (a body is
a Part II script converted by the rules of «`ScriptDefStructDto` = a Part II script minus the clipboard
envelope») and imported like any archive; bodies may be lifted verbatim out of an export. Optional accelerators:
`tools/make-probe-archive.bun.ts` + `tools/add-bo-scripts.bun.ts` (below). **The clipboard is not the only write channel** (§14 is
about the IDE, not about the platform).

- **The analyser announces them before you apply**: `load-import-bo-infos[].structTypes` is
  `["SCRIPTS","STRUCTURE"]` instead of `["STRUCTURE"]`. Check it on the dry run — it is the cheapest proof
  that the script lines were parsed at all.
- **Every script id you write is kept verbatim** `[C]` — all four `workScripts.*ScriptId`, every
  `fieldScripts` value, and every block / expression id inside the defs. **Only the version id is
  regenerated**: the `compositeId` prefix is replaced by the stand's own
  `boScriptModId`. So the prefix is a tie-line inside one archive, like `boGroupOldId`
  (§1) — pick any id-shaped string, just use the same one in `scriptDefIds` and in every `compositeId`.
- **`fieldScripts` is keyed by field CODE in the archive and by field ID on the stand** `[C]`: the archive's
  `{"Kod": "DAZ2eokWJRIqYGuf"}` reads back from `v2/bo-scripts-editor/load-bo-scripts` as
  `{"5wzp8xIek35QC@EU": {"afterChangeScriptId": "DAZ2eokWJRIqYGuf"}}`. The importer resolves the code.
- **A re-import does not overwrite a script version — it ADDS one** `[C]`. Every import adds a new
  `isWork` version with a new `boScriptModId`, and the previous work version stays with `isWork:false`.
  **Read back the module id AFTER every import** — translating the
  old module shows the old body and looks like the import failed. An import NEVER reports a broken body: `translate-script` on the
  NEW work version (script ids from your archive are kept verbatim) is the only validator — the calls are
  `MYBPM-UI-API.md` §5g «Reading a BO's scripts headlessly».
  The first import also produces a version with `isTest:true` carrying the same script ids, even when
  the archive has **no `testScripts`** — a test version is created for you.
- **No archive updates an existing version** `[C]`: with the `compositeId` prefix set to the CURRENT work
  version's `boScriptModId` the import still added a new work version with its own id; the old one kept
  its body and dropped to `isWork:false, isTest:false`, and the test version kept its OLD body. After a
  re-import, refresh the test version yourself if you test there. Dead versions are removed with
  `v2/bo-scripts-editor/remove-bo-script-version` `P {boId, boScriptsId}` (`MYBPM-UI-API.md` §5g) — **it
  removes the WORK version too, without a warning**, after which ordinary records run nothing; take the
  id from a row with `isWork:false, isTest:false`.
- **An empty hook stays empty**: a hook id with no `ScriptDefStructDto` translates to «Не определён
  скрипт». The imported ТОЧКА ВХОДА → ВЫЙТИ def translates `{"success":true}`.

#### A body is NOT portable between BOs — `DYN` act ids embed the FIELD CODE `[C]`

A body moved byte for byte onto a BO whose field codes differ imports with **no error**
(`load-import-errors` empty, status APPLIED), but `v2/script/translate-script` answers errors such as

```
exprAct__noDefinitionForActId: Для акта с ИД=`F-code-K-DYN-S-boi_fields` не найдено определение
```

**`F-<fieldCode>-K-DYN-…-boi_fields` is «the field `<fieldCode>` of this BO»** — the `K-DYN` half of an
`actId` is a per-BO binding by CODE, unlike `K-FIX` acts (`F-isEmpty-K-FIX-T-String`,
`F-addError-K-FIX-T-BoiFieldRefCode`), which are platform-wide and travel unchanged. **Retarget every
`K-DYN` actId when you move a script between BOs**, and translate afterwards: nothing else tells you.

#### Local methods travel — when the archive carries them `[C]`

A body that calls a local method the archive does not carry fails `translate-script`
(`ExprCall{funcName:"is_var"}` → `exprCall_funcName__notFound`, «Не найдена плашка МЕТОД с именем is_var»).
Ship the method in the same archive. A local method is one
more script of the version: its id goes into `methodScriptIds`, its body into a `ScriptDefStructDto` like
any hook, and its def starts with a `BlockFixMethodStruct` instead of the entry point:

```json
{"@class":"…dto.ScriptDefStructDto","compositeId":"<ver>-<methodId>","blocks":{
  "<hat>":{"@class":"…process.block.BlockFixMethodStruct","x":20.0,"y":20.0,"methodName":"perenos_metod","downBlockId":"<exit>","params":{}},
  "<exit>":{"@class":"…process.block.BlockExitStruct","exitType":"FROM_METHOD"}},"expressions":{}}
{"@class":"…dto.BoScriptVersionsStructDto","ownerBoInfo":{"code":"…","name":"…","boCategory":"BO"},
 "testScripts":{"onOpenFormScriptId":"<hookId>","methodScriptIds":["<methodId>"],"fieldScripts":{},
                "scriptDefIds":["<ver>-<hookId>","<ver>-<methodId>"]}}
```

A method with parameters carries them in `params` of the hat; argument keys at the call site are the
parameter ids (§13), so keep both sides in the same archive.

**Trap — scripts onto an EXISTING BO whose script module is empty** `[C]`: `apply-import` answers
`IllegalStateException` «V7iuUY20Kn :: Нет скриптов для экспорта у БО с кодом: "<code>"» (the import's
rollback snapshot tries to export the BO's current scripts and finds none), the import stays `ANALYZED`
and the `processId` you passed never runs — a poll loop on it spins until its timeout. It happens e.g. after the
BO's only local method has been deleted. Import scripts into a NEW BO (or one that already has a script)
and check the `apply-import` answer for `errorType` before polling.

#### Generated bodies on every trigger — the trigger probe `[C]`

The bodies need not be lifted from an export: **GENERATED scripts** on the four hooks and on a field
of each of the 27 field types import cleanly (`structTypes: ["SCRIPTS","STRUCTURE"]`, no errors) and
translate `{"success":true}`. The runtime result is §15 «When each hook runs».

- **By hand**: write each body in the CLIPBOARD form of Part II, convert it by the rules of
  «`ScriptDefStructDto` = a Part II script minus the clipboard envelope», give it a `ScriptDefStructDto` line
  and wire its id into `BoScriptVersionsStructDto` (hook id / `fieldScripts.<code>` / `methodScriptIds` +
  `scriptDefIds`). **Optional accelerator**: `tools/add-bo-scripts.bun.ts … --bodies <file.json>` takes
  `{"onOpen"|"afterSave"|"onCreate"|"onClose"|"field:<code>"|"method:<name>": {entry, blocks, expressions}}` in the
  CLIPBOARD form of Part II and rewrites each body into the archive form (`type` → `@class` …`Struct`,
  `valueType` → `valueTypeStruct`) — the same conversion, automated. A body is a whole hook script: its `BlockFixEntryPoint` (`x`/`y`), the
  statements, a closing `BlockExit FROM_METHOD`. `canWriteValue`, `isTextMultiline`, `latitude/longitude`
  may be omitted. A `method:<name>` body is a local method: its hat is the `BlockFixMethod` (with `params`,
  `returnType`), its id joins `methodScriptIds`, and the param ids you minted stay as written, so the hooks of
  the same file may call it `[C]`.
- **`fieldScripts` accepts every field type**, `TAB_GROUP`, `PROGRESS_BAR` and `STATIC_TEXT` included —
  although the IDE's «Изменение поля» list hides `TAB_GROUP` and `PROGRESS_BAR`. All three fire.
- `'' ◊ <an empty field>` gives `""`, not `"null"`; a `TEXTAREA` drops the trailing space of an appended `"; "`.
- The same bodies written WITHOUT an archive (`save-bo-scripts` + `paste` +
  `apply-update-cmd`, `MYBPM-UI-API.md` §5g) run identically.

#### A ready sum hook — a header total over its lines `[C]`

The `afterSave` hook of a header `Work_order` whose `TABLE` `works` points at the line BO `Order_work`
(`hours`, `hour_price`, `line_total` — all `INPUT_NUMBER`) and whose `works_total` is the total:

```text
Пусть #сумма# = 0
ЦИКЛ #строка# : ЭТА ИНСТАНЦИЯ.works.#Значение
    #строка#.line_total.#Значение = #строка#.hours.#Значение ∙ #строка#.hour_price.#Значение
    #сумма# = #сумма# + #строка#.line_total.#Значение
ЭТА ИНСТАНЦИЯ.works_total.#Значение = #сумма#
```

Saving a header with two lines (2 h × 6000, 1 h × 10000) writes 12000 and 10000 into the lines and 22000 into
the header — the lines' writes land without `#Сохранить`; an empty number reads as 0. Literally, with
`<H>` = the scripts-version id you mint and `<A>` = the bare `afterSaveScriptId` (§5d «Two id shapes»):

```text
{"@class":"kz.greetgo.mybpm.reg.structure.model.dto.ScriptDefStructDto","compositeId":"<H>-<A>",
 "blocks":{
  "<b1>":{"@class":"…block.BlockExitStruct","exitType":"FROM_METHOD"},
  "<b2>":{"@class":"…block.BlockAssignStruct","leftExprId":"<e23>","rightExprId":"<e24>","downBlockId":"<b1>"},
  "<b3>":{"@class":"…block.BlockForeachStruct","elementVarName":"#строка#","srcExprId":"<e3>","downBlockId":"<b2>","bodyBlockId":"<b6>"},
  "<b4>":{"@class":"…block.BlockNewVarStruct","varName":"#сумма#","valueExprId":"<e4>","downBlockId":"<b3>"},
  "<b5>":{"@class":"…block.BlockAssignStruct","leftExprId":"<e5>","rightExprId":"<e10>"},
  "<b6>":{"@class":"…block.BlockAssignStruct","leftExprId":"<e13>","rightExprId":"<e20>","downBlockId":"<b5>"},
  "<b7>":{"@class":"…block.BlockFixEntryPointStruct","x":30,"y":40,"downBlockId":"<b4>"}},
 "expressions":{
  "<e1>":{"@class":"…expr.ExprValueStruct","exprValueType":"THIS_PROCESS","constType":"BoiRefCode"},
  "<e2>":{"@class":"…expr.ExprActStruct","leftExprId":"<e1>","actId":"F-works-K-DYN-S-boi_fields"},
  "<e3>":{"@class":"…expr.ExprActStruct","actId":"F-VALUE-K-DYN-R-D-S-boi_fields","leftExprId":"<e2>"},
  "<e4>":{"@class":"…expr.ExprValueStruct","exprValueType":"CONST","constType":"BigDecimal","value":"0","valueTypeStruct":{"isArray":false,"type":"Number","baseType":"BigDecimal"}},
  "<e5>":{"@class":"…expr.ExprValueStruct","exprValueType":"VAR_REF","varBlockId":"<b4>"},
  "<e6>":{"@class":"…expr.ExprValueStruct","exprValueType":"VAR_REF","varBlockId":"<b4>"},
  "<e7>":{"@class":"…expr.ExprValueStruct","exprValueType":"VAR_REF","varBlockId":"<b3>"},
  "<e8>":{"@class":"…expr.ExprActStruct","leftExprId":"<e7>","actId":"F-line_total-K-DYN-S-boi_fields"},
  "<e9>":{"@class":"…expr.ExprActStruct","actId":"F-VALUE-K-DYN-R-D-S-boi_fields","leftExprId":"<e8>"},
  "<e10>":{"@class":"…expr.ExprOpStruct","opType":"Plus","leftExprId":"<e6>","rightExprId":"<e9>"},
  "<e11>":{"@class":"…expr.ExprValueStruct","exprValueType":"VAR_REF","varBlockId":"<b3>"},
  "<e12>":{"@class":"…expr.ExprActStruct","leftExprId":"<e11>","actId":"F-line_total-K-DYN-S-boi_fields"},
  "<e13>":{"@class":"…expr.ExprActStruct","actId":"F-VALUE-K-DYN-R-D-S-boi_fields","leftExprId":"<e12>"},
  "<e14>":{"@class":"…expr.ExprValueStruct","exprValueType":"VAR_REF","varBlockId":"<b3>"},
  "<e15>":{"@class":"…expr.ExprActStruct","leftExprId":"<e14>","actId":"F-hours-K-DYN-S-boi_fields"},
  "<e16>":{"@class":"…expr.ExprActStruct","actId":"F-VALUE-K-DYN-R-D-S-boi_fields","leftExprId":"<e15>"},
  "<e17>":{"@class":"…expr.ExprValueStruct","exprValueType":"VAR_REF","varBlockId":"<b3>"},
  "<e18>":{"@class":"…expr.ExprActStruct","leftExprId":"<e17>","actId":"F-hour_price-K-DYN-S-boi_fields"},
  "<e19>":{"@class":"…expr.ExprActStruct","actId":"F-VALUE-K-DYN-R-D-S-boi_fields","leftExprId":"<e18>"},
  "<e20>":{"@class":"…expr.ExprOpStruct","opType":"Mul","leftExprId":"<e16>","rightExprId":"<e19>"},
  "<e21>":{"@class":"…expr.ExprValueStruct","exprValueType":"THIS_PROCESS","constType":"BoiRefCode"},
  "<e22>":{"@class":"…expr.ExprActStruct","leftExprId":"<e21>","actId":"F-works_total-K-DYN-S-boi_fields"},
  "<e23>":{"@class":"…expr.ExprActStruct","actId":"F-VALUE-K-DYN-R-D-S-boi_fields","leftExprId":"<e22>"},
  "<e24>":{"@class":"…expr.ExprValueStruct","exprValueType":"VAR_REF","varBlockId":"<b4>"}}}
```

Write `…` out in full (`kz.greetgo.mybpm.reg.structure.model.bo.process.`). Wire it: the header's
`BoScriptVersionsStructDto` gets `"afterSaveScriptId":"<A>"` and `"scriptDefIds":["<H>-<A>"]` (the other
three hook ids minted, bodiless). Rename the five codes inside the `actId`s together with the fields — a
`DYN` act embeds the FIELD CODE (below «A body is NOT portable»). A total of several tables: one loop per
table into the same variable. `ЭТА ИНСТАНЦИЯ` is `THIS_PROCESS` — on a hook it means the saved record.

#### Company-global methods — `CompanyGlobalMethodsStructDto` `[C]`

«Глобальные методы» (`/settings` → «Глобальные методы») is one script module per company whose methods
every BO and process script of that company can call — a BO field script and a process Script figure
both call it as a plain `ExprCall` by name `[C]`. **A local method with the same name overrides the
global one** `[C]`; after `delete-local-method` the same call runs the global body again. So a BO that ships a
local method named like a global one silently shadows it — pick distinct names.

**In an archive** — the export basket switch «Глобальные методы» (`struct/change-export-is-global-methods`,
§2 «Taking a fresh export — the minimum») adds one `ScriptDefStructDto` per method plus ONE list line:

```json
{"@class":"…dto.ScriptDefStructDto","compositeId":"<global module id>-<scriptId>","blocks":{
  "<hat>":{"@class":"…process.block.BlockFixMethodStruct","x":20.0,"y":20.0,"methodName":"glob_greet","downBlockId":"<exit>",
           "params":{"<param id>":{"name":"imya","order":1,"type":{"baseType":"String","type":"Text","isArray":false}}},
           "returnType":{"baseType":"String","type":"Text","isArray":false}},
  "<exit>":{"@class":"…process.block.BlockExitStruct","exitType":"FROM_METHOD","returnExprId":"<expr>"}},"expressions":{…}}
{"@class":"kz.greetgo.mybpm.reg.structure.model.dto.CompanyGlobalMethodsStructDto","scriptDefIds":["<global module id>-<scriptId>", …]}
```

The body is the same Part II def as a local method (§«Local methods travel»): a `BlockFixMethodStruct` hat
with `params` and `returnType`, one `FROM_METHOD` exit carrying the return value. An archive may hold ONLY
these lines (plus `CompanyMetadataStructDto`) — no group, no BO; the analysis shows one row «Глобальные
методы», `structTypes: ["GLOBAL_METHODS"]`. Import semantics, all `[C]`:

- **The import REPLACES the company's whole list.** A method on the stand that the archive does not
  carry is DELETED (its def comes back empty); an archive with one method leaves exactly one.
- **The module part of `compositeId` is free** — a foreign module id lands in the stand's own module.
  **`scriptId` and every block / expression / parameter id are kept verbatim**, so a method re-imported
  with new ids is a NEW script, and a BO call written against the old one breaks (next bullet).
- A call site is an ordinary `ExprCall` by `funcName` (§13) — nothing in it names the global module — and
  its **`args` are keyed by the callee's parameter id** (§13). After a global method's param ids change,
  `translate-script` of the caller says «Не передан аргумент `imya` в вызов метода `glob_greet`»; after
  the method disappears, «У выражения справа не определён тип». Repair = re-key the args (or re-import
  the archive with the old ids). Ship global methods with their stand ids unchanged. A global method also has an
  IMPLICIT first parameter «эта инстанция» — the calling record, id `__gsm_self__`, `implicitCallerSelf:true` — that
  is NOT in the hat's `params` `[C]`; a call site leaves it out of `args` `[I]`. Whether a RENAMED method
  (same `scriptId`, new `methodName`) keeps its callers translating is not known yet `[U]` — §18.
- Re-importing a stand's own export changes nothing (same `scriptId`, no duplicate).
- **An import does NOT reach the running scripts.** The stand runs a compiled copy of the global module,
  and the import does not refresh it: after an import, records kept running the OLD body — even of a
  method the import had DELETED — until any `apply-update-cmd` on any global method (a `Set` of an
  unchanged value is enough, `MYBPM-UI-API.md` §5g). Only then did the new bodies run (and the call to
  the deleted method failed with a field error). So **after importing global methods, touch one of them
  through the API or the IDE**, then test on a record.
  The API touch: `MYBPM-UI-API.md` §5g. The IDE route: «Настройки → Глобальные методы»
  (`/settings?settingsOpenPageUrl=global-script-methods`).
- Without an archive: `MYBPM-UI-API.md` §5g.


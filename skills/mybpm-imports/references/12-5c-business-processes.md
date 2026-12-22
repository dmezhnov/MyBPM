## 5c. Business processes (бизнес-процессы) `[C]`

A business process is **two lines in the archive**: an ordinary `BoStructDto` with
`category: "BO_PROCESS"`, plus a **`BoProcessVersionsStructDto` whose `oldId` is the BO's own `oldId`** —
that field is the only link between them. An export of one process carries 7 objects:
`CompanyMetadataStructDto`, `BoGroupStructDto`, `ScriptDefStructDto`, `BoProcessVersionsStructDto`,
`BoStructDto`, and two `ExportStructInstanceDto` (records, see below).

```json
{"@class":"…dto.BoProcessVersionsStructDto","oldId":"<= BoStructDto.oldId>",
 "workProcess":{"figureStructs":{"<figId>":{"@class":"…bo.process.figure.FigureEnterStruct","x":100,"y":100},
                                 "<figId>":{"@class":"…bo.process.figure.FigureExitStruct","x":328,"y":110}},
                "scriptsDefIds":["<ScriptDefStructDto.compositeId>"],
                "arrows":{"<arrId>":{"startFigureId":"…","startSlotName":"right",
                                     "finishFigureId":"…","finishSlotName":"main"}},
                "runWayMap":{}},
 "processVersions":{}}
```

- `workProcess` is a diagram in the same shape `bo-process-editor/load-bo-process-def` returns
  (`MYBPM-UI-API.md` §5f) — except that each figure is a **typed struct**
  `kz.greetgo.mybpm.reg.structure.model.bo.process.figure.Figure<Type>Struct` (`FigureEnterStruct`,
  `FigureExitStruct`, `FigureFormStruct`, `FigureScriptStruct`, `FigureSwitchStruct`, …) instead of a
  `"type"` string, and it also carries `methodScriptIds: []` (whether a process's local methods travel in it is
  not known yet `[U]` — §18). **Write your diagram into `workProcess`.**
  An EXPORT of a process that only has a test version (built in the constructor, never put «в работу»)
  has NO `workProcess` key: the diagram sits under `processVersions.<version id>` in the same shape `[C]`.
  **Importing that form works, but gives a TEST-ONLY version** `[C]`: `isWork: false, isTest: true` — the process runs on DEV
  (test) records only; an ordinary record gets no process at all (`load-process-steps` stays `[]`).
  A `workProcess` line imports as `isWork+isTest` instead (below). To ship a process that runs on
  ordinary records, move the diagram from `processVersions.<id>` to `workProcess`. Re-importing the
  `processVersions` form again adds version 2 as `isTest` and demotes version 1 to neither.
- **A process with BOTH a work and a separate test version exports both, and the import rebuilds both**
  `[C]`: the work version goes into `workProcess`, the test version into
  `processVersions.<its version id>` — each with its own `ScriptDefStructDto` lines, whose `compositeId`
  is `<that version's id>-<figure id>` (`scriptsDefIds` of each diagram lists its own). A version that
  is neither work nor test (an old one, or a fresh «Копировать») is NOT exported. On import the
  `workProcess` diagram becomes version 1 `isWork` and the `processVersions` one version 2 `isTest`, each
  with its own scripts. So `workProcess` = the work version and `processVersions.<id>` = the test version. **A single version
  that is BOTH work and test is exported TWICE** `[C]` — the same diagram under `workProcess`
  and under `processVersions.<its id>` — and that export imports as TWO identical versions, v1 `isWork` +
  v2 `isTest` (not one `isWork+isTest` as a hand-written `workProcess`-only line gives). Harmless; drop
  `processVersions` from a re-used export if one version is wanted.
- `runWayMap` (in `workProcess` and in each `processVersions` entry) holds the process's **run ways** —
  WHEN it starts `[C]`. Empty = the default: the process runs on a record of ITS OWN BO when
  that record is created. **A run way starts the
  process from ANOTHER BO**: the process BO has a single BO-reference field (`type: "BO"`,
  `viewType: "SINGLE"` or `"FIELDS"` — the only fields the dialog offers) pointing at the target BO, and
  an event on a TARGET record **creates a new record of the process BO** whose reference field points at
  that target record, and runs the process on it. Adding run ways does NOT switch the default off — a
  process record created directly still runs `[C]`. In the ARCHIVE a run way names everything BY CODE (the
  API's ids are re-mapped on import):
  ```json
  "runWayMap": {
    "<any id>": {"runWay": "ON_INSTANCE_CREATE", "orderIndex": 1,
                 "refBoInfo": {"code": "<target BO code>", "name": "<target BO name>", "boCategory": "BO"},
                 "processFieldCode": "<code of the process BO's reference field>",
                 "fieldCodes": [], "useFieldValues": [], "fieldValues": {},
                 "changeVariantSet": {"ON_MANUAL_SAVE": 1}},
    "<any id>": {"runWay": "ON_FIELD_CHANGE", "orderIndex": 2,
                 "refBoInfo": {"code": "<target BO code>", "name": "<target BO name>", "boCategory": "BO"},
                 "processFieldCode": "<code of the process BO's reference field>",
                 "fieldCodes": ["<target field code>"],
                 "useFieldValues": ["<target field code>"],
                 "fieldValues": {"<target field code>": "<value>"},
                 "changeVariantSet": {"ON_MANUAL_SAVE": 1}}}
  ```
  - `ON_INSTANCE_CREATE` — a new target record → a new process record `[C]`.
  - `ON_FIELD_CHANGE` — a saved change of one of `fieldCodes` (target fields) on a target record → a new
    process record each time `[C]`; saving with no change, or with the SAME value again, starts nothing
    `[C]` (unlike the script hook «Изменение поля», which fires on every `save-field-value`). A code listed
    in `useFieldValues` must also be changed TO its `fieldValues` value (`"три"`: «четыре» → nothing,
    «три» → a run) `[C]`; the value of an `INPUT_TEXT` is the plain string, other types `[U]`.
  - `changeVariantSet` — WHICH kind of save counts. `ON_MANUAL_SAVE` (what the dialog sets by default)
    covers both a save through the record form AND a record created by the formless API cycle
    (`MYBPM-UI-API.md` §6a — which runs no Block IDE script, yet starts the run way) `[C]`.
    `ON_UPLOAD_XLSX` — a record created by an xlsx records import (Part III) starts the `ON_INSTANCE_CREATE`
    run way `[C]`, though the import runs no Block IDE script; a run way that must also catch records loaded
    from a file lists it beside `ON_MANUAL_SAVE`. The other members are unverified `[U]`:
    `ON_IN_MIGRATION | ON_CALL_API | ON_MASS_CHANGE` (field change only)
    `| ON_PROCESS_CHANGE | ON_PLUGIN_SAVE | ON_KAFKA_IN_MIGRATION`.
  - `SCHEDULED` — no process field; `schedule = {repeatType (EVERYDAY | EVERY_WEEK | EVERY_MONTH | EVERY_WORKING_DAY | EVERY_LAST_DAY_OF_MONTH | EVERY_LAST_WORKING_DAY_OF_MONTH), repeatUntilType (NO_END_DATE | REPEAT_COUNT | EXPIRATION_DATE), startTime, startRepeatTime, endRepeatTime, repeatCount, interval, daysOfWeek, dayOfMonth}` — **`startTime` is a real UTC instant, `startRepeatTime` is a date** `[C]` (the picked local time is shifted to UTC and then printed with the pattern `yyyy-MM-dd'T'HH:mm:ss'Z'`, so the `Z` is literal but the value IS UTC; the date is the local midnight printed the same way, `…T00:00:00Z`; reading back, the dialog uses only the `HH:mm` of `startTime`). The stand ACCEPTS a scheduled run way and stores it as sent, but **it has not been seen to fire** `[U]`. The client has no call that shows a next run, so there is nothing to read back; whether the build or a switched-off scheduler is the cause is open — **do not rely on `SCHEDULED`; start such a process from a script or by hand**. Its archive form is unverified `[U]`.
  - `ON_MIGRATION_END` — no process field and no options in the dialog; not exercised `[U]`.
  The target BO must already be on the stand or travel in the same archive (`refBoInfo.code`). Building a
  run way on a stand: `MYBPM-UI-API.md` §5f «Run ways».
- **Figure and arrow ids survive the import unchanged** `[C]` — the stand's def carries the archive's own
  ids, the same determinism as `oldId` → `boId`. The
  **version id does not**: the stand mints its own and re-keys the scripts to it.
- **An imported version comes in as `isWork: true`** («Версия: 1 (Опубликованный)»), and it
  reads `isWork: true, isTest: true` — it runs on test (DEV) AND ordinary records `[C]`.
- **Re-importing the same process code adds a NEW version** `[C]`: version 2 came in as
  `isWork+isTest`, version 1 dropped to `isWork:false, isTest:false`. The BO itself is updated in place.
  Records started on version 1 STAY on it — they keep running the old scripts; only new records take the new version.
- **Scripts of Script / Switch figures** — one `ScriptDefStructDto` per figure, `compositeId =
  "<version id>-<figure id>"`, the same string repeated in `workProcess.scriptsDefIds`. For `workProcess`
  the version id is any id you mint — it only ties the lines together (the stand re-keys it, see above).
  Blocks and expressions are the IDE JSON (§16) with `@class` instead of `type`:
  `…bo.process.block.Block<Name>Struct` / `…bo.process.expr.Expr<Name>Struct`; an export also writes
  `canWriteValue:false` on every `ExprAct`, `isTextMultiline:false, latitude:0, longitude:0,
  methodArgs:{}` on every `ExprValue`, `hasExpr:false` on an ИНАЧЕ branch. Acts are named by their CODE
  (`F-Zayavka-K-DYN-S-boi_fields`), so the body is portable; `targetArrowId` is an `arrows` key of the
  same line. Ticking «Скрипты» in the export basket is NOT needed — the process's script defs come out
  with the structure `[C]`.
- **Explaining what an existing process does — walk the arrows, not the scripts** `[C]`: a run starts at
  the `FigureEnterStruct` and moves ONLY along `arrows` (`startFigureId` → `finishFigureId`). Build the
  graph from `arrows`, list the figures reachable from the Enter, and describe only those, in arrow order.
  **A figure no arrow leads to never runs** — its `ScriptDefStructDto` (`compositeId` `<version>-<figure
  id>`) still travels in the archive and may look like the core logic, but it is dead: leave it out of
  the logic and name it separately as «не подключена к схеме, не выполняется». Figures have no captions,
  and a person sees neither figure ids nor coordinates, so **point to a step by its ordinal on the path
  from the Enter plus the labels of BOTH its arrows**: «3-й шаг от «Входа» — скрипт; входящая стрелка без
  подписи, исходящая «Оповещение пользователя»» (a Switch: every outgoing label). Several arrows may carry
  the same `name`, and many carry none — then the ordinal is what tells the steps apart; never refer to a
  step by figure id or x/y. Every such pointer starts with the process itself — its `name` and `code`
  («процесс «<name>» (`<code>`), 3-й шаг…») — so a person looking at another process notices the mismatch.
- **Check what the person says against the archive before agreeing** `[C]`: when the person describes a
  figure by its arrows («входящая «X», исходящая без подписи»), find the figures whose `arrows`
  (`finishFigureId` = it / `startFigureId` = it) carry exactly those labels. If that is a different step
  from the one discussed, say which step it is; if no figure matches, or the person quotes captions or
  shows a diagram that the archive does not contain, they are looking at another process or a newer
  version than the export — say so and ask for the export of what they see. **Never retract a fact the
  archive proves** because a pasted fragment or screenshot does not fit it: compare first (a copy-buffer
  fragment, §9, is matched to an archive script by its act codes and variable names, never by block ids).
- **A Script / Switch figure WITHOUT its `ScriptDefStructDto` is a silent trap** `[C]`:
  the analysis reports nothing, the import applies, `validate-def` answers `[]` — and on the first record the
  figure turns `FAILED` with «Скрипт не определен» (`script.not.found`, `NoScriptWithId ScriptId=<figure id>`),
  the process stops there and never reaches its Exit. It does NOT run empty. Every Script / Switch figure
  needs its def line, even a one-exit figure with no acts (the 0.10 form lint flags it).
- **A Form step names its record field by CODE**: `FigureFormStruct {x, y, fieldCode: "<code of a
  BO-reference field of this process>"}` — the stand resolves it to the field's id (`fieldId` in the
  editor) `[C]`. Such a field is exported as a single picker: `type: "BO"`, `viewType: "SINGLE"`,
  `isKindAddForSelect: false`, `tableColToShow: false`, no `tableColOrderIndex`, `oldRefBoId` = the
  target BO's stand id, `boRefStruct.boInfo = {code, name, boCategory}` of the target, `fieldRefs: {}`.
  **That is the EXPORT's shape — never copy its `tableColToShow: false` and empty `fieldRefs` into an archive
  you write** (0.9 rule 15). An archive gives the field `tableColToShow: true` + a `tableColOrderIndex` and `fieldRefs` with at least one field of the
  target, `toShow: true`. A process built without `PROCESS_STATUS` (itself forbidden by 0.9 rule 18; its `label`
  is the default registry column of a process) and with its one reference field in the export's shape comes out
  with NO registry column and a selector showing nothing `[C]`.
- **A whole configured process travels in one archive and runs** `[C]` both branches on DEV and ordinary
  records — the archive of 0.18. Optional accelerator: `tools/make-probe-archive.bun.ts --process-spec
  <spec.json>` (a field entry needs `refBoCode` AND `show: [<target field codes>]`, 0.9 rule 15).
- **`PROCESS_STATUS` is not created by the importer** `[C]`. The constructor gives every process the
  system field `PROCESS_STATUS` («Статус процесса», `type: "BO"`, `isSystem`, `isCodeReadonly`,
  `isRequired`, `viewType: "SINGLE"`, `boRefStruct.boInfo = {code: "PROCESS_STATUS", name: "Статус
  процесса", boCategory: "BO_DICTIONARY"}`, `fieldRefs.label.toShow`, `oldRefBoId` = the stand's
  «Статус процесса» dictionary) — an archive must ship that field itself.
  The importer resolves that reference by `boInfo.code`, not by `oldRefBoId` (below).
- **…but the PROCESS runs without it** `[C]` (ordinary and DEV records): the field is what the record SHOWS
  and the registry column a constructor-built process has, not what drives the run. A fact about the
  importer, not an option — shipping without it is forbidden (0.9 rule 18).
- **…and it must carry its DEFAULT VALUE, or no record of the process can be saved** `[C]`.
  The field is required; the constructor defaults it to the dictionary row `CREATED`
  («Только что создан»). Shipped without a default, every `validate-apply-remove-draft` of a process
  record answers 200 with the form command `ALERT_SAVE_BUTTON_NOTIFICATION` «validate_required_title»,
  the record is never created and the process never starts. **The default needs TWO things in the
  archive** `[C]`: (1) the key on the field itself,
  `"defaultValue": "[\"<CREATED row id>\"]", "defaultValueMap": {"RUS": "[\"<CREATED row id>\"]"}`,
  AND (2) the export's separate `ExportStructInstanceDto` line for the `CREATED` row with
  `sources:[{sourceType:"DEFAULT_VALUE", defaultValueInstanceSource:{boCode:<this BO>, fieldCode:"PROCESS_STATUS"}}]`
  (its full shape: 0.18 «Line 6, the `CREATED` row»). Either one alone leaves
  `defaultValue "[]"`.
  **Both ids are resolved BY CODE on import** `[C]`: the dictionary is built in with the fixed code
  `PROCESS_STATUS`, its id and its `CREATED` row id differ between stands, and an archive carrying another
  stand's ids or made-up ones (the same made-up ids in the field and in the line's `compositeId`) comes in
  pointing at the importing stand's own dictionary. The line names the row by
  `boCode: "PROCESS_STATUS"` + its unique `code` field `CREATED`, which is what the importer matches. So no
  stand id is needed for a process — mint the two ids (0.2a). Whether `defaultValue` is rewritten to the
  stand's own `CREATED` row id varies — it may keep the minted id — and the process records save and run
  either way: the engine sets the status itself `[C]`.
  **The dictionary exists in a company only after its FIRST process was created in the constructor** `[C]`:
  the importer resolves it by code but never creates it, so on a company that has never had a process the
  analysis reports the process's `PROCESS_STATUS` field: «В системе не найден бизнес объект, на который
  ссылается поле» (required BO code `PROCESS_STATUS`). The fix: create any process in the constructor and
  delete it — the dictionary stays — then import again (`MYBPM-UI-API.md` §5f) `[C]`. Shipping the dictionary
  itself in the archive (its `BoStructDto` copied from an export + all five rows `CREATED` / `EXECUTING` /
  `WAITING` / `FINISHED` / `FINISHED_WITH_ERROR`) is harmless on a company that has it — it merges by code
  into the stand's dictionary, ids, rows and old processes unchanged `[C]` — but whether such a copy works as
  the system dictionary on a company that has none is `[U]`. **So an EXPORTED
  process never imports runnable as is** `[C]`: the export writes
  `PROCESS_STATUS` with no `defaultValue` key (only the line), so the imported copy
  refuses every record with «validate_required_title»; adding the key to the field — and nothing
  else — makes it run. Patch every exported process before re-importing it.
- The two `ExportStructInstanceDto` of a process export are RECORDS, not structure: one row of the
  `PROCESS_STATUS` dictionary (`CREATED` / «Только что создан»), and a record instance whose
  `sources: [{sourceType: "PROCESS", processInstanceSource: {boCode, isWork}}]` ties it to the process.
  Neither was needed to import a working process.
- **Generator**: `tools/make-probe-archive.bun.ts --category BO_PROCESS` emits both lines; it always puts
  an `Enter` at (100,100) and chains `--process-figure "<Type>[@x,y]"` (repeatable, default a single
  `Exit@440,104`) after it with `main → main` arrows, and always adds the `PROCESS_STATUS` field in the
  export's own shape plus its `defaultValue` and `DEFAULT_VALUE` line, with minted ids (`--process-status
  <refBoId>:<CREATED row id>` overrides them). A CONFIGURED process
  comes from `--process-spec` instead (above). Both import routes work `[C]`
  (`MYBPM-UI-API.md` §5f); the import dialog labels the node **«Бизнес-процесс/<имя>»** and
  `load-import-bo-infos` returns `boCategory: "BO_PROCESS"`.

- **Figure settings as the editor stores them** `[C]` (as
  `load-bo-process-def` returns them; the archive's typed structs are assumed to carry the same keys `[I]`, and
  whether a Form timer fires is not known yet `[U]` — §18):
  Form = `{fieldId, createTimer, openFormTimer, touchDraftTimer}` — `fieldId` is one of the process's own
  BO-reference fields (the record whose form the step shows), each timer is
  `{useTimer, timeInMinute, unitType:"MINUTES"|"HOURS"|…, workingTime}` and adds no slot; Script =
  `{script:null}` until its IDE is opened, the script itself lives under `scriptModuleId = <version id>`,
  `scriptId = <figure id>`; **every arrow leaving a Switch needs a `name`** or validation fails, while a
  **Script figure takes exactly ONE outgoing arrow** — a second one fails `validate-def` on BOTH arrows with
  «Из фигуры выходить может только одна стрелка» (`t9KI1UvhI2`) `[C]`; branch in a Switch, not in a
  Script, and an arrow that is the only exit of its figure needs no name `[C]`; Timer =
  `{fieldId}` of a date field of the process (a Timer with no field still validates clean). **In the
  archive** a Timer is `FigureTimerStruct {x, y, archetype:"DYNAMIC", fieldCode:"<the date field's code>"}`
  (as a Form is `FigureFormStruct {fieldCode}`) — `[C]`: the importer resolves the code to the
  field's `fieldId`, and the Timer fires. Full write-up: `MYBPM-UI-API.md` §5f
  «Configuring the figures». **Parallel figures and the Terminator in the archive** `[C]`:
  `FigureSingleToParallelStruct {x, y, outSlotsCount: N}`,
  `FigureParallelToSingleStruct {x, y, inSlotsCount: N}`, `FigureTerminatorStruct {x, y}` (nothing else —
  the editor's `fieldId:""` does not travel); arrows keep the slot names `in` / `out1…outN` and
  `in1…inN` / `out`. Runs: §16 «Parallel branches» and «A Terminator ends the WHOLE process».
  **A Point** (a bend on an arrow) is `FigurePointStruct {x, y}` `[C]`; its arrows use the slots `angle_0`, `angle_45` … `angle_315` (degrees, 0 =
  right, 180 = left). §16 «A Point».


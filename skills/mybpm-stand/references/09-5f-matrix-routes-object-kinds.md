### 5f. The matrix «4 routes × 5 object kinds» — column «Бизнес-процесс» `[C]`

A business process (`boCategory: "BO_PROCESS"`) is the second kind with machinery of its own: its own
editor route, TWO controllers and a versioned diagram.

- **Creation is the same as every other kind**: group kebab ⋮ → «Добавить бизнес-процесс» =
  `create-bo {boGroupId, boCategory: "BO_PROCESS"}`, created immediately as «Бизнес-процесс №N».
- **The editor is `/business-objects/editing/<boId>/process-editing`**, NOT `…/object-editing`: a name
  input, a version selector «Версия: 1 (Тест)», a «Блок-схема» dropdown, a «Локальные методы» panel and
  the diagram canvas. There is **no field palette and no form canvas in this editor** — the process's
  fields are still edited through the ordinary BO constructor. Every control of the editor with its call:
  «The process editor in the UI» at the end of this section.
- **The platform pre-builds two things at creation** `[C]`: the field `PROCESS_STATUS` («Статус процесса»,
  `type: "BO"`, `isSystem`, `isRequired`, pointing at the built-in dictionary «Статус процесса» — code
  `PROCESS_STATUS`, its id differs per stand), and **version 1 with a single `Enter` figure**.
- **The BO code FOLLOWS the rename** here, like a plain BO and unlike a
  composite — the name input of the process editor writes through the ordinary BO writer. A code set
  explicitly (`bo_code_set`, §5j) stays `[C]`.
- A fresh process does not validate: `validate-def` answers «Нет точка окончания» +
  «Из фигуры должен быть выход» until an Exit is wired in.

#### The two controllers

| controller | scope | methods |
|---|---|---|
| `v2/bo-process-editor2` | the BO's **versions** | `load-bo-process-versions {boId}`, `load-dev-bo-process-id {boId}`, `in-work-bo-process-version` / `in-test-bo-process-version` / `copy-bo-process-version` / `remove-bo-process-version` / `change-bo-process-version-comment` `{boId, boProcessId}`, `create-draft {boProcessId}` → `load-draft-data` / `update-draft` / `apply-draft` / `remove-draft {draftId}`, `load-on-boi-create-field-ids` / `save-on-boi-create-field-ids {boProcessId}` |
| `v2/bo-process-editor` | ONE version's **diagram** | `load-bo-process-def`, `load-editor-state`, `save-editor-scroll-state`, `save-editing-script-figure-id`, `load-new-ids {count}`, `apply-update-cmd`, `undo`, `redo`, `validate-def {boProcessId, boiId, testMode}`, `load-fields-ref-bo`, `load-bo-with-instance-id`, `load-on-boi-create-fields`, `load-script-def-list` / `save-script-def-list`, `ensure-methods-script-id`, `list-local-methods` / `create-local-method` / `delete-local-method` |

- `load-bo-process-versions {boId}` → `[{boProcessId, isWork, isTest, version, comment}]`;
  `load-dev-bo-process-id {boId}` returns the **editable** version's id as a bare string.
- `load-bo-process-def {boProcessId}` → `{figures: {<id>: {x, y, type}}, arrows: {<id>: {startFigureId,
  startSlotName, finishFigureId, finishSlotName, name, labelDeltaX, labelDeltaY}}}`.
- Figure `type` ∈ **`Enter` | `Exit` | `Switch` | `SingleToParallel` | `ParallelToSingle` | `Form` |
  `Script` | `Timer` | `Point` | `Terminator`**; slot names `main` / `left` / `right` (the four dots
  around a figure).
- **The diagram editor has NO draft and NO СОХРАНИТЬ** `[C]` — unlike the composite's `v2/co`.
  `apply-update-cmd` writes into the version at once; undo/redo are server-side
  (`bo-process-editor/undo`). The `create-draft` family of `bo-process-editor2` is the RUN WAYS dialog,
  not the diagram (below).
- **Versions** `[C]`: `copy-bo-process-version {boId, boProcessId}` (answers `""`) adds a new
  version, a copy of that one with the SAME figure ids, `isWork:false, isTest:false`;
  `in-test-bo-process-version` makes it THE test version — the old `isWork+isTest` one keeps only
  `isWork` — and `load-dev-bo-process-id` now returns it (the editable, DEV-record version).
  `in-work-bo-process-version` is the same for «в работу»; on a version that is the test one it keeps only
  `isWork` and the stand at once creates a new test version (a copy, the next free number) `[C]` — as with scripts.
  A copy carries the run ways too `[C]`. What each exports and imports
  as: `MYBPM-IMPORTS.md` §5c (work → `workProcess`, test → `processVersions.<id>`, the rest not exported).
  **A process made in the constructor has only a TEST version, and a test version runs — by hand and by its
  run ways — only for test (DEV) records** `[C]`: publish it with `in-work-bo-process-version` (UI «в работу»)
  before ordinary records start it. An imported `workProcess` is already the work version.
- **Run ways — WHEN the process starts** (`process_run_way_settings`, the process editor's gear →
  «Параметры запуска процесса») — the `bo-process-editor2` draft family, all `[C]`:
  `create-draft {boProcessId}` → a draftId; `load-draft-data {draftId}` → `{runWayMap: {…}}`
  (`{}` on a fresh process = the default «run on a record of this BO when it is created»);
  `update-draft` `P {draftId}` `B` = an ARRAY of `{dotPath, value}` → `[{type:"SET_SAVE_BUTTON_VISIBILITY"…}]`;
  `apply-draft {draftId}` → `""` commits; `remove-draft {draftId}` → `""` drops it. One run way:
  ```js
  const [id] = await __c('v2/bo-process-editor/load-new-ids', {count: 1});   // any fresh id
  await __c('v2/bo-process-editor2/update-draft', {draftId}, [
    {dotPath: `runWayMap.${id}.runWay`,           value: 'ON_FIELD_CHANGE'},  // | ON_INSTANCE_CREATE | SCHEDULED | ON_MIGRATION_END
    {dotPath: `runWayMap.${id}.orderIndex`,       value: 2},
    {dotPath: `runWayMap.${id}.changeVariantSet`, value: {ON_MANUAL_SAVE: 1}},
    {dotPath: `runWayMap.${id}.processFieldId`,   value: '<the process BO's SINGLE BO-reference field>'},
    {dotPath: `runWayMap.${id}.fieldIdsSet`,      value: {'<target field id>': 1}},   // ON_FIELD_CHANGE only
    {dotPath: `runWayMap.${id}.useFieldValuesSet`,value: {'<target field id>': 1}},   // optional: …
    {dotPath: `runWayMap.${id}.fieldValues`,      value: {'<target field id>': 'три'}}, // …only when changed TO this
  ]);
  ```
  A `SCHEDULED` run way has no process field; its settings go one key per update, as the client sends
  them — `runWayMap.<id>.schedule.repeatType` (`EVERYDAY`…), `.repeatUntilType` (`NO_END_DATE |
  REPEAT_COUNT | EXPIRATION_DATE`), `.startTime` (a real UTC instant, `"YYYY-MM-DDThh:mm:00Z"`),
  `.startRepeatTime` (a date, `"…T00:00:00Z"`), `.endRepeatTime`, `.repeatCount`, `.interval`,
  `.daysOfWeek`, `.dayOfMonth` `[C]` (stored and read back as sent). **It has not been seen
  to fire** `[U]` — no process record even 16 hours after `startTime` (`MYBPM-IMPORTS.md` §5c `runWayMap`).
  A `dotPath` with `value: undefined` (i.e. the key left out of the JSON) deletes, e.g.
  `runWayMap.<id>` removes a run way. The process field must be a `type:"BO"` field of the process BO with
  `viewType` `SINGLE` or `FIELDS` (the dialog lists no other); `fieldIdsSet` holds ids of the TARGET BO's
  fields (the dialog offers that reference's `boFieldRefs` — an archive-built reference already lists
  every target field there, `toShow:false`). **The run-ways dialog refuses every edit on a WORK version**
  («Вы не можете изменить опубликованную версию бизнес-процесса»), **the server does not**: the draft cycle
  above applies on an `isWork+isTest` version and the run ways work at once on ordinary records. The
  diagram of a WORK version is not refused anywhere — its canvas edits the published process live (trap 93).
  What they do `[C]`: a target record's creation (`ON_INSTANCE_CREATE`) or a saved change of one of the
  `fieldIdsSet` fields (`ON_FIELD_CHANGE`; saving with no change or the same value starts nothing) creates a NEW
  record of the process BO pointing at that target record and runs the process on it; adding run ways does
  not switch off the default (a process record created directly still runs). `changeVariantSet`
  `ON_MANUAL_SAVE` (the dialog's default) covers a form save AND a record made by the §6a cycle;
  `ON_UPLOAD_XLSX` makes a record created by an xlsx records import (§6) start the `ON_INSTANCE_CREATE` run
  way `[C]` — the import itself runs no Block IDE script; the other members are `[U]`. **UI** `[C]`: the
  dialog «Параметры запуска процесса» — «The process editor in the UI» below; its process-field list = the
  process BO's `BO`/`CO` fields with `viewType` `SINGLE`/`FIELDS`, its target-field list = that reference's
  `boFieldRefs`; on a WORK version switch to the test version first (or use the API above). The archive
  form (by CODE: `refBoInfo`, `processFieldCode`, `fieldCodes`) — `MYBPM-IMPORTS.md` §5c `runWayMap`.

#### `apply-update-cmd` — a JSON-patch language over the def

Params `{boProcessId}`, body:

```json
{"name": "<undo label>",
 "forward":  {"type":"Group","list":[{"type":"Set","dotPath":"figures.<figId>","value":{"x":440,"y":104,"type":"Exit"}},
                                     {"type":"Set","dotPath":"arrows.<arrId>","value":{"startFigureId":"<enterId>","startSlotName":"main","finishFigureId":"<figId>","finishSlotName":"main"}}]},
 "backward": {"type":"Group","list":[{"type":"Unset","dotPath":"arrows.<arrId>"},{"type":"Unset","dotPath":"figures.<figId>"}]}}
```

`type` ∈ `Set` | `Unset` | `Group`; `dotPath` is a dotted path INTO the def object and `value` whatever
belongs there, so the same command shape moves a figure (`figures.<id>.x`), renames an arrow or deletes
anything. `backward` is what `undo` replays — the client always sends both halves.
**Mint ids with `load-new-ids {count}`**, never invent them.

#### Adding a figure in the UI — DRAG OUT OF A SLOT

A figure is not dragged from a palette (there is none) and the canvas's right-click menu only offers
Вырезать / Скопировать / Вставить / Удалить одну фигуру. Instead: **drag from one of the four green slot
dots of an existing figure onto empty canvas** — a picker «Выберите фигуру» opens with 8 tiles (top-left
tile = **Exit**), and choosing one fires `load-new-ids` → `apply-update-cmd` → `validate-def`, creating the
figure AND the arrow in a single command. A coordinate drag drives this fine (the one place in
this app where a coordinate drag is needed — trap 30 does not apply to the slot handles) `[C]`; no
synthetic mouse events are needed. Take the dot from a SCREENSHOT, not from `getBoundingClientRect` of
`circle.fillOuter`: the two frames differ by the page zoom (§10). The picker (3×3 grid, 8 tiles: Exit,
Switch, Form, Script, the two waits, Timer, Terminator) opens below-right of the drop point, about 390×400
px — drop in the upper left of the canvas so it is not cut off by the window edge.
- **Ctrl+Z on the canvas = `v2/bo-process-editor/undo`** `[C]` — it removes a figure just created together
  with its arrow, followed by `validate-def`; a mis-picked tile is undone that way.
- **A Script figure has exactly ONE outgoing arrow** `[C]`: a second one marks both arrows ⚠ and
  `validate-def` answers «Из фигуры выходить может только одна стрелка» (`t9KI1UvhI2`, `place: ARROW`)
  for each. Branching belongs to a Switch, whose arrows must all be named (below); an arrow that is the
  only exit of its figure validates with `name: null` `[C]`.

#### The same thing headlessly — `tools/create-process-constructor.bun.ts` `[C]`

`create-bo {boGroupId, boCategory:"BO_PROCESS"}` → rename via `save-business-object-portion` →
`load-dev-bo-process-id` → `load-bo-process-def` (to find the Enter) → `load-new-ids {count: 2·N}` →
one `apply-update-cmd` chaining N figures after the Enter → `validate-def`. `--show <boId>` prints versions, figures,
arrows and validation of any existing process — the cheapest read-back there is.

#### Both archive routes `[C]`

`tools/make-probe-archive.bun.ts --category BO_PROCESS [--process-figure "<Type>@x,y"]…` builds the archive,
always with the required `PROCESS_STATUS` (`MYBPM-IMPORTS.md` 0.9 rule 18; `--process-status <refBoId>:<CREATED row id>`
only overrides its minted ids) (shape in `MYBPM-IMPORTS.md` §5c); the UI route and
`tools/api-import-structure.bun.ts` both apply it with zero analysis errors, and the diagram comes back
identical (`validate-def` clean).

- **The import needs the «Статус процесса» dictionary to exist in the company** `[C]`: it appears with the
  company's FIRST process created in the constructor, never by import. On a company that has never had a
  process the analysis reports the process's `PROCESS_STATUS` field: «В системе не найден бизнес объект, на
  который ссылается поле» (required BO code `PROCESS_STATUS`; `v2/business-objects/load-bo-id-by-code
  {code:"PROCESS_STATUS"}` answers «No bo with code»). Cancel that import, create any process
  (`create-bo {boGroupId, boCategory:"BO_PROCESS"}`, R1, or `tools/create-process-constructor.bun.ts`), delete it
  with `delete-business-object` — the dictionary stays, five rows `CREATED` / `EXECUTING` / `WAITING` /
  `FINISHED` / `FINISHED_WITH_ERROR` — and import again: zero errors `[C]`. The process's `defaultValue` may
  keep the archive's minted row id instead of the stand's `CREATED` id; its records still save and the engine
  sets the status `[C]` (`MYBPM-IMPORTS.md` §5c).

- **An imported version is `isWork: true` — «Версия: 1 (Опубликованный)»**, while a version created in
  the constructor is `isTest: true` / «Версия: 1 (Тест)» `[C]`. The import publishes the process.
- **Figure and arrow ids survive the import** `[C]` — the stand's def carries the archive's own ids,
  exactly like `oldId` → `boId`.
- **The importer does NOT create `PROCESS_STATUS`** `[C]`: the process imported without it has only the
  archive's own fields, while every constructor-made process has it. Ship it in `dynamicFields`
  **together with its `defaultValue`** — see the next
  block. **A process without that field still RUNS** `[C]` on ordinary and DEV records — the field gives
  the record its status, it does not drive the process (`MYBPM-IMPORTS.md` §5c). Skipping it is not
  an option: every process ships `PROCESS_STATUS` (`MYBPM-IMPORTS.md` 0.9 rule 18).

#### The same configured process through an ARCHIVE — export, generate, import, run `[C]`

A configured process (Enter → Form «Заявка» → Script → Switch on «Заявка».«Одобрить»
→ Exit «Да» / Exit «Нет», §«Running a process on a record» point 6) goes through an archive in four steps:

1. **Export** through the `struct` basket (§0U R4a) from inside the page — read the basket, put the
   process BO (+ its Заявка BO) in, `pre-create-process` → `struct/export-company-structure`, POST the
   bytes to the local bridge (`mise run bridge`, `tools/bridge.bun.ts`, §10), put the basket back. The
   process's `ScriptDefStructDto` lines come out WITHOUT ticking «Скрипты»; the basket even reset
   `isScriptsExport` / `hasScript` to `false` for a process BO. Shapes: `MYBPM-IMPORTS.md` §5c — Form =
   `FigureFormStruct {fieldCode}` (a CODE, portable), a test-only process sits under
   `processVersions.<version id>` with no `workProcess`.
2. **Generate** the archive by `MYBPM-IMPORTS.md` §0.18 / §5c (by hand), or, if `tools/` is available:
   `bun tools/make-probe-archive.bun.ts --group-code <код группы> --group-name "<имя группы>" --group-order <orderIndex группы> --process-spec tools/process-probe.spec.json --code
   <Code> --name "<Имя>"` → group, 2 script
   defs, BO, versions line; the form lint (`MYBPM-IMPORTS.md` 0.10) checks the process part (Form `fieldCode`
   is a BO field, Switch arrows named, every `scriptsDefIds` entry has its def, every `targetArrowId` is
   an arrow of the diagram, `PROCESS_STATUS` has a `defaultValue`).
3. **Import** through the §5 API cycle from the page (bridge `GET` → `FormData` → `import-file` → insert →
   analyze → apply); expect a clean analysis, `validate-def []` and `translate-script success` for every script. Figure
   and arrow ids are the archive's; the VERSION id is the stand's own, scripts re-keyed to it.
4. **Run** it by «Running a process on a record» (optional accelerator: `window.mybpmProcess.run(…)` from
   `create-process-constructor.bun.ts --page-script`): it
   runs on DEV records AND on ordinary records (`"state":"ALL"` in the run spec) — the
   imported version is `isWork: true, isTest: true`.

- **A Script / Switch figure shipped without its `ScriptDefStructDto` passes every check and then FAILS**
  `[C]`: analysis clean, apply fine, `validate-def []`; on the first record `load-process-steps`
  shows that figure `FAILED` with «Скрипт не определен» (`script.not.found`, `NoScriptWithId`) and the process
  stops — it does not «run empty». Every Script / Switch needs its def line, even with no acts
  (the form lint of `MYBPM-IMPORTS.md` 0.10 reports it; format in §5c there).
- **`PROCESS_STATUS` without a default blocks every record** `[C]`. The
  field is `isRequired`; the constructor defaults it to the «Статус процесса» row `CREATED`. Imported
  without a default, `validate-apply-remove-draft` on a new process record answers **200** with the form
  command `ALERT_SAVE_BUTTON_NOTIFICATION` «validate_required_title» — no record, no process, and nothing
  throws. **The default takes only when the archive carries BOTH** the key on the field,
  `"defaultValue": "[\"<CREATED row id>\"]"` (+ `defaultValueMap`), AND the export's `ExportStructInstanceDto`
  line for the `CREATED` row with a `DEFAULT_VALUE` source `[C]` (the line alone and the key
  alone each leave `"[]"` on a new BO; both together take — `make-probe-archive.bun.ts` writes both;
  the line is NOT ignored). **Both ids are resolved BY CODE on import, so none has to be read off the stand**
  `[C]`: the dictionary is built in with the fixed code `PROCESS_STATUS`, yet its id differs between stands,
  and so does the `CREATED` row id. Any ids (another stand's or made-up ones, used consistently in the
  field and in the line's `compositeId`) come in as this stand's own `refBoId` and `CREATED` row id in
  `defaultValue`. The importer matches the line by `boCode: "PROCESS_STATUS"` + the row's unique `code` field `CREATED`, and
  the field by `boRefStruct.boInfo.code`. The generator mints both ids; mismatched ids between the field and
  the line are not checked `[U]`. (To read the stand's own ids anyway: `load-bo-dictionary-list`, or
  `formFields[code=PROCESS_STATUS]` → `refBoId` / `defaultValue` of any process.)
  `runOnTestRecord` throws on that form command instead of reporting an empty run.
- **Re-importing the same code adds a version** `[C]`: version 2 `isWork+isTest`, version 1 demoted to
  `isWork:false, isTest:false`; the field default was NOT repaired by that re-import (it carried the line
  but not the key).
- **The EXPORT itself, re-imported as is (only code and name changed)** `[C]`: analysis
  clean, `validate-def []`, figure/arrow/field ids = the export's, but (a) the `processVersions` form comes
  in as a **test-only** version (`isWork:false, isTest:true`) — it runs on DEV records, an ordinary record
  gets no process (`load-process-steps` = `[]`); (b) every record is refused — the export carries no
  `defaultValue` on `PROCESS_STATUS`; adding `defaultValue` + `defaultValueMap` to that one field
  fixes it. So: **export → patch the default (and move
  `processVersions.<id>` to `workProcess` if ordinary records must run it) → import.** The BO the Form
  points at, shipped in the same export, merged into the existing one by CODE (its export `oldId` differs
  from its stand id).
- **A run is over only when no step is `STAND`, `GO` or `WAITING` and no Timer is `STOPPED`** `[C]` (a stopped Timer still fires, trap 107): right after the Form is released the
  Switch reads `GO` for a moment; a poll that stops at «no `STAND`» reports an unfinished run.
  `runOnTestRecord` waits for both.
- **«Статус процесса» of a run that is over is «Завершён» (`FINISHED`) only if the run passed an Exit**
  `[C]`. A run over without any Exit `PASSED` keeps «В исполнении» (`EXECUTING`) for good: a path ending in
  a Terminator, a figure with no outgoing arrow (a dead end; `validate-def` does not object), a Terminator
  that cut another branch before its Exit. A Terminator in one branch while the other branch passes its
  Exit in the same run reads «Завершён». A `FAILED` step gives «Завершён с ошибкой», a `STAND` / `WAITING`
  step or a `STOPPED` Timer «В ожидании». A loop with no wait in it (Script → Script → back) stops at the 1000th step of one run: that step turns `FAILED` with the diagnostic `step.limit.reached.cycle` «Достигнут максимальное кол-во пройденных шагов в процессе. Возможно в процессе присутствует цикл», so «Завершён с ошибкой» `[C]`; the count is per run, so a Timer whose date is still ahead ends the run and a loop through it is never stopped by that limit — it runs on forever «В ожидании» `[C]` (the same through a Form `[I]`), while a Timer whose date has already come passes at once in the same run and counts like a Script `[C]`. **«#Терминируй процесс» (`F-terminateProcess-K-FIX-T-BoiRefCode`)
  never gives «Завершён»** `[C]`: in the process's own Script, that Script passes, the figure after it (an
  Exit too) turns `STOPPED` and the status is «В ожидании» for good; from another process's Script on a
  record standing on a Timer, that Timer turns `PASSED` with no next step, does not fire at its due
  time, and the record keeps «В ожидании» for good. So every path of a process ends in an Exit.

#### Configuring the figures — what each settings dialog writes `[C]`

Every setting is ONE `apply-update-cmd` (named as below)
followed by `validate-def {boProcessId, testMode:true}`; nothing else is written.

- **Form** — born as `{x, y, type:"Form", fieldId:null, createTimer:null, openFormTimer:null,
  touchDraftTimer:null}`. Double-click opens `mybpm-process-figure-form-dialog`:
  - «Выберите бизнес-объект» lists the process's own **BO-reference fields** (a fresh process has only
    `PROCESS_STATUS`) → `CHANGE_FIGURE_FIELD_ID`, `Set figures.<id>.fieldId = "<fieldId>"`. So a Form step
    shows the form of the record held in that field; the figure's label becomes the field's name.
    Choosing it closes the dialog.
  - «Задать таймер» — three timers «Время от создания» / «от открытия формы» / «от первого изменения» →
    `CHANGE_FIGURE_CREATE_TIMER` / `…_OPEN_FORM_TIMER` / `…_TOUCH_DRAFT_TIMER`, each
    `Set figures.<id>.<createTimer|openFormTimer|touchDraftTimer> = {useTimer, timeInMinute, unitType:
    "MINUTES"|"HOURS"|…, workingTime}` («Календарное / Рабочее» = `workingTime`). They are written when the
    dialog CLOSES (all three at once after choosing a field). An armed timer draws a clock on the figure
    and does **not** add a slot: validation asks for no second exit. What happens when it fires is `[U]`.
  - Trap: the dialog's checkboxes and unit buttons ignore `el.click()` from JS; the number input does
    take the native-setter trick. Writing the command directly is simpler.
- **Timer** `[C]` — born as
  `{x, y, type:"Timer"}` (drawn with «выберите поле»). Double-click → a popup **«Выберите поле с датой:»**
  listing the process's date fields; one click writes `Set figures.<id>.fieldId = "<fieldId>"` and closes
  it. Nothing else to set — the due time IS that field's value when the process enters the Timer.
  A Timer without a field validates clean. Run-time behaviour (empty / past / future date, a field
  changed while it stands, `#Обновить таймер для процесса` — actId in «Running a process on a record» step 5):
  same as `MYBPM-IMPORTS.md` §16 «A Timer». In short:
  the Timer reads its field once, on entry; a later change of the field (form save OR script) does not move
  it, and only `#Обновить таймер для процесса` on that field right after the change does `[C]`.
- **SingleToParallel / ParallelToSingle** `[C]` — the palette writes `{x, y, type:"SingleToParallel", outSlotsCount:2}` /
  `{x, y, type:"ParallelToSingle", inSlotsCount:2}` (slot-drag: 3; the palette also adds `orientation`,
  not needed); arrows use `out1…outN` / `in` and `in1…inN` / `out` (table «Slots» below). One
  `apply-update-cmd` with these shapes builds them, `validate-def` → `[]`, and the run behaves as a fork + a real
  join (`MYBPM-IMPORTS.md` §16 «Parallel branches»). In an archive: `FigureSingleToParallelStruct
  {outSlotsCount}` / `FigureParallelToSingleStruct {inSlotsCount}` `[C]`.
- **Terminator** `[C]` (API and archive) — born `{x, y, type:"Terminator",
  fieldId:""}` (one `apply-update-cmd` with that shape, `validate-def` → `[]`), slots
  `left`/`right`/`top`/`bottom`, nothing to configure. In the archive it is `FigureTerminatorStruct {x, y}`.
  Run: **it ends the whole process** — a Timer standing in the other parallel branch turns `PASSED` with
  no next step the moment the Terminator is passed, and that branch's later figures never run
  (`MYBPM-IMPORTS.md` §16 «A Terminator ends the WHOLE process»). **A run ended by a Terminator with no
  Exit passed keeps «Статус процесса» «В исполнении»** `[C]` (the point «„Статус процесса“ of a run that is
  over» under «The same configured process through an ARCHIVE»).
  **An Exit ends only its own branch**
  `[C]`: a process may hold
  several Exits (`validate-def` → `[]`), and after one branch passes its Exit the other still stands on
  its Timer and later reaches its own Exit (`MYBPM-IMPORTS.md` §16 «An Exit inside one branch»).
- **Point** `[C]` — not in
  the palette: right-click an arrow → **«Вставить точку»** One command
  `CUT_ARROW_WITHIN_POINT` `[C]` (can be sent by hand through `apply-update-cmd`, `validate-def` → `[]`):

  ```
  Set figures.<pt> = {type:"Point", x, y}
  Set arrows.<old>.finishFigureId = <pt>, .finishSlotName = "angle_<a+180>"
  Unset arrows.<old>.labelDeltaX, arrows.<old>.labelDeltaY
  Set arrows.<new> = {name: <old name>, startFigureId: <pt>, startSlotName: "angle_<a>",
                      finishFigureId: <old target>, finishSlotName: <old target slot>}
  ```

  The new arrow takes the OLD name, so a named arrow then shows its label twice — rename one of them.

  (`a` = the arrow's direction at that spot, snapped to 45°; eight slots `angle_0` … `angle_315`: a
  left-to-right arrow comes in at `angle_180` and leaves at `angle_0`). Dragging from a Point that
  has no outgoing arrow starts a new arrow. At run time it passes instantly as its own step
  (`MYBPM-IMPORTS.md` §16 «A Point»); in an archive it is `FigurePointStruct {x, y}`.
- **Arrow name** — double-click the arrow (or its right-click «Изменить имя стрелки») → an inline input; Enter →
  `CHANGE_ARROW_NAME`, `Set arrows.<id>.name = "<text>"`. **Every arrow leaving a Switch must be named**
  («У стрелки должно быть название» until then); the name is what the Switch's script exits by.
  **A Form shows its reference field's label inside the figure, a Timer its date field's label; no other
  figure has a caption — the rest of the text is arrow names** `[C]`: name the arrow entering each Form /
  Script / Switch / Timer with what the step does; that label is how a person finds the step. An arrow label
  is 14 px text (≈ 7.5 px per character) whose top-left corner sits at the midpoint of the straight line
  between the two slots; it never wraps, except that a label crossing the visible editor's right edge folds
  into one word per line. A diagram that reads: one left-to-right row, straight arrows, names ≤ 12 characters,
  ≥ 15 px per character + 20 between facing slots, ≤ 1200 px wide (`MYBPM-IMPORTS.md` 0.18) `[C]`. When explaining an existing process, walk `arrows` from the Enter and describe only the
  figures reachable from it: **a figure no arrow leads to never runs**, even though its script is stored
  and exported — mention it only as «не подключена, не выполняется». A person sees neither figure ids nor
  x/y, and arrow names repeat or are empty, so point to a step by the process (`name` + `code`), its
  ordinal on the path from the Enter and the labels of BOTH its arrows («процесс «<name>», 3-й шаг от
  «Входа»: входящая без подписи, исходящая «Оповещение пользователя»»). When the person describes a
  figure by its arrows, match the description against `arrows` before agreeing — it may be another step;
  captions, a screenshot or a copied script fragment that the export does not contain mean another
  process or a newer version: say so and ask for that export, never retract what the export proves. A
  copied fragment has fresh block ids — match it to a script by act codes and variable names
  (`MYBPM-IMPORTS.md` §5c «Explaining what an existing process does», «Check what the person says»).
- **Script / Switch** — born as `{x, y, type:"Script", script:null}` / `{x, y, type:"Switch"}`.
  Double-click → `save-editing-script-figure-id {boProcessId, scriptFigureId}` and the ordinary Block IDE
  opens with **`scriptModuleId = boProcessId` (the version id) and `scriptId = the figure id`**
  (`v2/script/load-script-def` → `{blocks:{}, expressions:{}}` when empty). So §5g's headless
  `paste` / `apply-update-cmd` apply to process scripts with those two ids. An EMPTY Script or Switch
  validates clean — `validate-def` checked nothing inside them (while `translate-script` on an empty
  one answers «Не определён модуль»: nothing is stored for that figure yet).
- **Writing a Script and a Switch headlessly** `[C]` — one `apply-update-cmd`
  each, ids of your own, then `translate-script` → `success:true` and `validate-def` → `[]`:

  ```
  Script: {"<hat>": {"x":40,"y":40,"downBlockId":"<exit>","type":"BlockFixEntryPoint"},
           "<exit>":{"exitType":"FROM_METHOD","type":"BlockExit"}}
  Switch: {"<hat>": {"x":40,"y":40,"downBlockId":"<exit>","type":"BlockFixEntryPoint"},
           "<exit>":{"exitType":"FROM_METHOD_BY_ARROW","targetArrowId":"<arrow «Да» id>","type":"BlockExit"}}
  ```

  - The IDE draws them as «Выйти из скрипта» and **«Выйти из скрипта по стрелке: Да»**; a click on the
    exit block lists the choices — on a Script only «Выйти из скрипта», on a Switch ONLY «… по стрелке:
    <name>» for each of ITS OWN outgoing arrows (no plain exit). The arrow ids + names come from
    `v2/script-browser/load-exit-variants {scriptModuleId: boProcessId, scriptId: figureId}` →
    `[{id, displayName}]` (a nameless arrow shows its id's first six characters) — use it to pick
    `targetArrowId` instead of reading the def.
  - **The validators do NOT enforce that choice** `[C]`: a Switch with a plain `FROM_METHOD`, a Switch
    exiting by ANOTHER figure's arrow, and a Script exiting `FROM_METHOD_BY_ARROW` all pass both
    `translate-script` and `validate-def`. Only a missing `targetArrowId` is caught
    (`blockExit__targetArrowId_isNull` «Не указан targetArrowId»; `validate-def` then reports it on the
    figure as «В скрипте присутствуют ошибки»). What such a script does at RUN time is `[U]` — keep to
    what the IDE offers.
- **Slots — the real names, per figure** `[C]` (`slotByName` falls back as shown):

  | figure | slot names | wrong or missing name → |
  |---|---|---|
  | Enter, Exit | `main`, `top`, `bottom` | a wrong name → nothing; a MISSING one → Enter `left` (absent!), Exit `main` |
  | Switch | `up`, `right`, `down`, `left` | `up` |
  | Script | `left`, `right`, `top`, `bottom`, `topLeft`, `topRight`, `bottomLeft`, `bottomRight` | `top` |
  | Form | as Script minus `bottom`, plus `timerCreate`, `timerOpenForm`, `timerTouchDraft` | `up` (absent!) |
  | Timer | as Script | `up` (absent!) |
  | Terminator | `left`, `right`, `top`, `bottom` | `top` |
  | Point | `angle_0`, `angle_45` … `angle_315` | `top` (absent!) |
  | SingleToParallel | `in`, `out1`…`outN` (`outSlotsCount`) | missing → `in`; wrong → not read further |
  | ParallelToSingle | `out`, `in1`…`inN` (`inSlotsCount`) | missing → `in` (absent!); wrong → not read further |

  So `main` on a Switch silently means `up` (the top vertex), and a
  wrong name on a Form or Timer resolves to nothing. **A Form has three timer slots of its own** — an
  armed timer's exit is presumably an arrow out of `timerCreate` / `timerOpenForm` / `timerTouchDraft`
  `[I]`. A real project's generated archives use Switch `left`/`right`/`down` out and `up` in, Exit `main`/`top`.
- Dragging out of a slot works from any free slot of any figure, the Form's right slot included `[C]` —
  with a real pointer drag; a synthetic drag (dispatched mouse events) starts nothing.
- **The editor remembers the open script** — `load-editor-state` → `{scrollTop, scrollLeft,
  scriptFigureId}`; with `scriptFigureId` set, reopening `…/process-editing` can come up straight in that
  figure's IDE: an empty grey canvas with only `»` at the top left, which looks like a diagram that failed
  to render. `save-editing-script-figure-id {boProcessId, scriptFigureId: null}` (or the IDE's × at the
  top right) brings the diagram back `[C]`; it does not reopen every time, when exactly is `[I]`.
- The IDE of a process record offers three process-only actions — `goForProcess`, `continueProcess`,
  `terminateProcess` — and a process field offers `#Обновить таймер для процесса`; actIds and use: «Running a
  process on a record» step 5 below.

#### Running a process on a record `[C]`

A TEST version is run only by **test records** (`boiState: DEV`, registry tab «Тестовые»,
§5g). In the points below the process field «Заявка» is a `BO` reference to a request BO (a CHECKBOX
«Одобрить» + an INPUT_TEXT «Текст заявки»), and the Form points at it. Drive it with the §6b form
cycle from inside the page and read the result back with `load-process-steps`.

1. **The process starts when the record is SAVED, not when it is opened.** `create-draft-with-boi
   {boId:<process BO>, boiState:"DEV"}` → `load-process-steps` = `[]`; `validate-apply-remove-draft` →
   Enter `PASSED`, Form `STAND` at once. «Статус процесса» shows «В ожидании» (`WAITING`) while a step
   stands.
2. **A Form step is released by saving THE record that was in its field when the step was entered.**
   Filling «Заявка» in the same draft as the process record's first save, then
   `create-draft` + `save-field-value` + `validate-apply-remove-draft` on that Заявка, makes Form →
   Script → Switch → Exit pass in one go and sets the
   status to «Завершён» (`FINISHED`). Nothing but the record save is needed: no task, no button on the
   process card. **The save must CHANGE a value of that record** `[C]`: a `create-draft` →
   `validate-apply-remove-draft` with no edit, and one that re-sends the value already stored, both leave
   the Form `STAND` (still minutes later), while a save with a changed value releases it at once.
   **The start is asynchronous**: right after the process record's first save `load-process-steps` can
   still be `[]` — poll until a step is `STAND` before saving the Form's record, or the release may land
   before the step exists.
3. **Filling the field AFTER the Form was entered leaves the step stuck for good** — even when the
   Заявка is then saved with a changed value. A retry does not help
   (`push-step-retry` → «Нет активных шагов для повторного запуска»; it retries only a `FAILED` step).
   So whatever feeds a Form must fill its field BEFORE the process reaches it: at the
   record's first save, or in a Script placed before the Form.
4. **Unsticking a step by hand: «Продолжить принудительно»** — the context menu of a STAND step's
   OUTGOING arrow in the diagram → `v2/boi-process/push-step-forcibly P {boProcessId, boiId, arrowId}`
   → empty 200, and the process runs on from that arrow's target. Given the arrow INTO the standing
   step (Enter → Form) it does nothing. When the target Script fails, the call answers **500** «Ошибка
   при исполнении скрипта» — yet the step HAS moved: the Form is `PASSED`, the Script `FAILED` `[C]`; read
   `load-process-steps` instead of trusting the error (the canvas keeps the old colours until a reload,
   trap 98). Other ways out of a step: the runtime menus in «The process editor in the UI» below.
5. **A conditional Switch branches on the data** `[C]`: the Switch's script rewritten with
   `apply-update-cmd` to `ЕСЛИ ЭТОТ_ПРОЦЕСС.Заявка.Одобрить.#Значение → по стрелке «Да», ИНАЧЕ → по
   стрелке «Нет»` (the JSON below; same as `MYBPM-IMPORTS.md` §16 «A Switch with a condition»; `translate-script`
   `success:true`, `validate-def` `[]`): «Одобрить» `"true"` ends in `…, Switch PASSED, Exit «Да» PASSED`,
   `"false"` in `…, Switch PASSED, Exit «Нет» PASSED`. The whole run is one in-page script; no UI.
   The Switch body (`v2/script/apply-update-cmd`, `scriptModuleId` = the version, `scriptId` = the figure;
   process field «Заявка» code `Zayavka`, its CHECKBOX «Одобрить» code `Odobrit`) `[C]`:

   ```json
   "blocks": {
    "<hat>":  {"x":40,"y":40,"downBlockId":"<if>","type":"BlockFixEntryPoint"},
    "<if>":   {"ifExprId":"<e4>","thenBlockId":"<exitYes>",
               "branches":{"<br>":{"blockId":"<exitNo>","order":10}},"type":"BlockIf"},
    "<exitYes>":{"exitType":"FROM_METHOD_BY_ARROW","targetArrowId":"<arrow «Да»>","type":"BlockExit"},
    "<exitNo>": {"exitType":"FROM_METHOD_BY_ARROW","targetArrowId":"<arrow «Нет»>","type":"BlockExit"}},
   "expressions": {
    "<e1>":{"exprValueType":"THIS_PROCESS","constType":"BoiRefCode","type":"ExprValue"},
    "<e2>":{"leftExprId":"<e1>","actId":"F-Zayavka-K-DYN-S-boi_fields","type":"ExprAct"},
    "<e3>":{"leftExprId":"<e2>","actId":"F-Odobrit-K-DYN-S-boi_fields","type":"ExprAct"},
    "<e4>":{"leftExprId":"<e3>","actId":"F-VALUE-K-DYN-R-D-S-boi_fields","type":"ExprAct"}}
   ```

   The process record's own fields are reached through `THIS_PROCESS` (IDE `ЭТОТ_ПРОЦЕСС`); a field of the
   REFERENCED record is its `F-<code>-K-DYN-S-boi_fields` applied straight to the reference field (no
   `#Значение` hop); the boolean is tested bare; the `ЕСЛИ` has no `downBlockId` because both branches are
   exits. The value read is the one saved when the Switch runs. What a Script / Switch writes is saved when
   the figure is left — no `#Сохранить` `[C]`.

   **Process-only actions** `[C]` — offered only on a record (`BoiRefCode`) of a `BO_PROCESS` BO; no arguments,
   no result, so each is a `BlockAssign` with only `leftExprId`:
   `F-goForProcess-K-FIX-T-BoiRefCode` «#Запустить процесс»; `F-continueProcess-K-FIX-T-BoiRefCode`
   «#Продолжить процесс» (a Form or a Timer it waits on passes at once); `F-terminateProcess-K-FIX-T-BoiRefCode`
   «#Терминируй процесс» (stops the whole process; the status stays «В ожидании», point «„Статус процесса“ of a
  run that is over» under «The same configured process through an ARCHIVE»). On a process FIELD (`ЭТОТ_ПРОЦЕСС.<field>`, no `#Значение`
   hop): `F-updateTrapDate-K-FIX-T-BoiFieldRefCode` «#Обновить таймер для процесса» — call it right after changing
   a Timer's date field, or the Timer keeps the date it read on entry.

6. **The whole thing headlessly — `tools/process-builder.ts`** `[C]`: a spec (process
   fields, figures with slots, named arrows, Script/Switch bodies incl. a condition over a path of field
   codes) becomes a process in ONE pass — `create-bo` → rename → the BO-reference field with
   `viewType:"SINGLE"` + `toShow` in `editedFields` (trap 53) → one diagram `apply-update-cmd` (the born
   Enter is reused, a Form gets `fieldId`, Switch arrows get `name`) → one script `apply-update-cmd` per
   figure (`scriptModuleId` = version, `scriptId` = figure) → `translate-script` → `validate-def`.
   `runOnTestRecord` then runs it: DEV Заявка → DEV process record → poll for `STAND` → Заявка saved with
   a CHANGED value → steps read back. Example spec: `tools/process-probe.spec.json`. Two drivers: `create-process-constructor.bun.ts --spec <f>
   [--run '<json>']…` from the shell (token file), or `--page-script`, which prints a snippet defining
   `window.mybpmProcess = {api, build(spec), run(built, spec, run)}` in the stand's page — the token never
   leaves it (§10).

The run-time controller, all `P`: `v2/boi-process/…`

| call | params | what it does |
|---|---|---|
| `load-process-steps` | `{boProcessId, boiId}` | `[{id, figureId, state PASSED\|STAND\|GO\|WAITING\|FAILED\|STOPPED, prevProcessSteps, nextProcessSteps, diagnosticMessages, scriptModuleSuccess, scriptRunSuccess, execDelayMs, flushDelayMs}]` `[C]` — `GO` = a figure running, `WAITING` = a Timer past due but not yet fired, `STOPPED` = stopped by `stop-step`; a run is over when none is `STAND`/`GO`/`WAITING` and no Timer is `STOPPED` (it still fires, trap 107); on a `REMOVED` record `WAITING` is final. A diagnostic is `{type, place, messageCode, message, figureId, arrowId, exceptionStackTrace}` — the trace is the whole Java stack, kilobytes long |
| `load-test-run-poi-id` | `{boProcessId}` | the editor's current test record `[C]` |
| `push-step-forcibly` | `{boProcessId, boiId, arrowId}` | «Продолжить принудительно»: on from a STAND step along its outgoing arrow `[C]` (500 when the target Script fails, the step moved anyway — point 4) |
| `push-step-retry` | `{boProcessId, boiId, figureId}` | runs a `FAILED` Script / Switch / Form again (state `GO`, diagnostics cleared); any other state → «Нет активных шагов для повторного запуска» `[C]`. The UI item «Попробовать еще раз» is offered only on a STAND step, so it never succeeds (trap 97) |
| `stop-step` | `{boProcessId, boiId, figureId}` | stops a `STAND` step → `STOPPED` `[C]`; any other state → 500 «Нет активных шагов для остановки». The UI item «Остановить текущий» is offered only on a FAILED step, so it never succeeds (trap 97) — API only. **A stopped Timer is not ended**: it stays due, and at the due time it goes `STOPPED` → `PASSED` and the run on (trap 107) |
| `push-step-terminate-all` | `{boProcessId, boiId, arrowId}` | «Терминировать все и продолжить здесь»: ends what runs and goes on from that arrow's target, from any state of its source (a FAILED or STOPPED one stays so) `[C]`; the arrow INTO a failed figure = the UI's retry. 500 when the target Script fails, the step moved anyway. Along an arrow into an Exit it is the only call that ends a run for good: a due Timer is dropped at once (trap 107). Along the arrow INTO a Timer it re-arms it: the date field is read again, a past date fires at once |
| `start-dev-process` / `stop-dev-process` | `{boProcessId}` | the editor's test run: start = a new DEV record running the version, stop = the run and its colours gone `[C]` |
| `go` | `{boProcessId, boiId}` | no UI calls it `[C]`; what it does `[U]` |

Plus `v2/boi-process2/load-boi-process-id {boId, boiId, draftId}` → the version a record runs, and in
`v2/bo-process-editor/`: `load-bo-with-instance-id {boProcessId, poiId, fieldId}` → `{boId, boiId}` of the
record held in a field (what a Form step opens) `[C]`; `load-on-boi-create-fields {boProcessId}` → the
fields whose referenced BO can START the process by creating a record there (when there are any, the editor
opens that BO's new-record form instead of `start-dev-process`) `[I]`. That set is written by
`v2/bo-process-editor2/save-on-boi-create-field-ids {boProcessId, fieldIds}` `[I]` — **API only**: the
editor's chooser for it exists in the client but no control opens it `[I]`, and the settings
popover's «Список полей» is a different list `[C]` (below).

- **In the process EDITOR, a double-click on a standing Form opens the form of its record** (test mode
  only — the diagram on a record's own card does nothing). It is the same `create-draft` as anywhere
  else, with no process context, so saving it from the API is equivalent `[C]`.
- **A DEV process record lists only DEV records in its reference fields** `[I]` (the picker says «Данные отсутствуют» when the BO holds only ordinary records). Make the
  referenced records with `create-draft-with-boi {…, boiState:"DEV"}` for a test run.
- `load-boi-values` returns `""` for a `BO` reference field on a process record; read the link with
  `load-bo-with-instance-id` instead `[C]`.

#### The process editor in the UI — header, canvas, versions, run ways, test run `[C]`

Like the script IDE (§5g), the editor has no СОХРАНИТЬ: every gesture below is saved the moment it is made, and
every diagram gesture is ONE `v2/bo-process-editor/apply-update-cmd` (its `name` in brackets) followed by
`validate-def {boProcessId, testMode:true}`. Open it at `/business-objects/editing/<boId>/process-editing`; it
opens on the test version.

**Header.** Left: «Наименование:» — typing saves as you type (debounced): `save-business-object-portion` with
`businessObject {id, nameMap, recordNameMap}` → `load-dev-bo-process-id`; no blur needed. Right: the version
selector «Версия: N (Тест)» / «(Опубликованный)» / bare «Версия: N» for any other, the eye «Блок-схема» ▾ (the
BO's view chooser, with its arrow icon), the lock (the BO's access rights, §3) and the gear (the BO settings
popover, below). Under them the zoom − / + and the **validation indicator**: a green ✓ when `validate-def` is
`[]`, otherwise a red dot ▾ with the count; a click lists the messages (⚠ + text), a click on a message selects
its figure and closes the list — no call. There is no «validate» button: the check runs after every gesture.

**The figure picker.** Drag from a free slot dot of any figure onto empty canvas (a real pointer drag) → «Выберите
фигуру», 3×3 tiles: row 1 Exit, Switch, Form; row 2 Script, SingleToParallel, ParallelToSingle; row 3 Timer,
Terminator. A tile → `load-new-ids {count:50}` → one command (`CREATE_SWITCH`, the client's name for every
creation) that Sets the figure key by key (`figures.<id>.type`, `.x`, `.y`, …) plus the arrow from the slot.
Escape does NOT close the picker; a click elsewhere does. **The fork / join tiles always make 3 slots**
(`outSlotsCount` / `inSlotsCount` 3, whatever the tile picture shows), and no control changes a slot count — a
different count is API or archive only (`MYBPM-IMPORTS.md` §5c).

**Figures on the canvas.**

| gesture | command |
|---|---|
| drag a figure | `MOVE_FIGURE` — Set `.x` / `.y` (diagram units = CSS px at zoom 1); arrows follow |
| click | selects (yellow dashed frame) — no call; **Shift+click** adds, **Ctrl+click** toggles; a band on empty canvas dragged left → right selects every figure it touches, right → left only those fully inside; **Ctrl+A** all (the Enter is framed but never copied or deleted) |
| drag one of several selected | `MOVE_FIGURES` — x / y of each |
| **Delete** key, or right-click «Удалить одну фигуру» / «Удалить все выделенные фигуры» | `DELETE_ONE_FIGURE` / `DELETE_SEVERAL_FIGURES` — Unset each figure and every arrow at it |
| right-click «Скопировать» | `load-script-def-list {boProcessId, scriptFigureIds}`, then the clipboard gets `{copiedType:"FIGURES", mouseX, mouseY, figures, arrows (only those with BOTH ends copied), scriptsDefs}` — no write |
| «Вырезать» | the same copy + `DELETE_ONE_FIGURE` / `DELETE_SEVERAL_FIGURES` |
| «Вставить» (right-click on empty canvas or a figure; greyed while the clipboard holds no figures) | `load-new-ids {count:50}` → `PASTE_FIGURES` (new ids for figures and arrows, positions shifted by the paste point) → `save-script-def-list {boProcessId}` with the copied script bodies under the new figure ids → the pasted figures are selected |

Opening a Script's context menu already sends `load-script-def-list` for it. Clipboard use needs a real click on
the page first (a synthetic one leaves the clipboard untouched and «Вставить» greyed). A Point cannot be
selected by a click (a press on it starts an arrow, its right-click shows the empty-canvas menu): take it with a
band or Ctrl+A.

**Undo / redo** — keyboard only, with the canvas focused (click EMPTY canvas; a click on a figure does not move
focus): **Ctrl+Z** = `bo-process-editor/undo`, **Ctrl+Shift+Z** = `bo-process-editor/redo {boProcessId}`, both
then `validate-def`. Focus in the name input makes them the browser's own text undo — and Ctrl+Z on the canvas
after typing a name undoes the name too (trap 92).

**Arrows.**

- From any free slot (a Script has eight) dropped on a slot of an existing figure → `CREATE_ARROW` (Set
  `.startFigureId`, `.startSlotName`, `.finishFigureId`, `.finishSlotName`). A second outgoing arrow is drawn
  and then flagged by validation («Из фигуры выходить может только одна стрелка»).
- Drag an arrow's line: grabbed nearer its end it moves the TIP → `RECONNECT_ARROW_TIP` (Set `.finishFigureId`
  / `.finishSlotName`; refused silently onto a slot that already has an incoming arrow `[I]`), nearer its start
  the TAIL → `RECONNECT_ARROW_BACK`; dropped on a figure body it takes that figure's slot closest to the old one
  `[I]`; dropped on empty canvas → `DELETE_ARROW` (Unset the arrow).
- Drag its label → `MOVE_ARROW_LABEL` (Set `.labelDeltaX` / `.labelDeltaY`, floats).
- Right-click → «Изменить имя стрелки» (inline input; typing sends nothing, Enter → `CHANGE_ARROW_NAME`),
  «Вставить точку» (`CUT_ARROW_WITHIN_POINT`, the Point bullet above), and the runtime items below.

**Versions** — the selector opens a popover, one row per version `{icon, «Версия: N», comment, ⋮}`: gauge = work,
wrench = test, gear = any other; the work row first, then the test row. A row's TEXT opens that version in the
editor (`load-editor-state`, `load-bo-process-def`, `load-test-run-poi-id`, …). ⋮ by state (P `{boId,
boProcessId}` for each call):

| version | ⋮ menu | calls |
|---|---|---|
| test | Опубликовать · Изменить комментарий · Дублировать | «Опубликовать» → confirm «Вы устанавливаете версию в работу» Да / Нет → `in-work-bo-process-version`; the stand makes a new test version (comment not copied), the editor stays on the published one. **A Script figure with no body makes it refuse** — 500 «В скрипте есть ошибки, их нужно исправить», although `validate-def` is `[]` (trap 95) |
| work | Изменить комментарий · Дублировать | there is no «Убрать из опубликованных» for a process and no call for it |
| other | Сделать тестовой · Изменить комментарий · Дублировать · Удалить | «Сделать тестовой» → no confirm → `in-test-bo-process-version` (the old test one becomes ordinary), the editor switches to it; «Удалить» → confirm «Вы удаляете версию» Да / Нет → `remove-bo-process-version` (trap 94 when it is the open one) |

«Изменить комментарий» → popover «Изменение комментария» + СОХРАНИТЬ → `change-bo-process-version-comment {boId,
boProcessId, comment}`. «Дублировать» → no confirm → `copy-bo-process-version` → the next number, ordinary, and
**the comment IS copied** (a script version's copy is not). The ⋮ menu stays open after an action and ignores
Escape; wait ~1 s after opening it — its items slide into place. Every version is editable on the canvas, the
work one included (trap 93).

**The gear — BO settings popover** (no call on opening): id, «Код бизнес-объекта» (§5j), «Помечать новые
(непросмотренные) записи», «Скрыть кнопку добавить», «Список полей» — the FORM-FIELD navigator (a label click
scrolls the form and closes the popover; no call; NOT the «on record create» fields, which have no UI),
«Сгенерировать встраиваемый URL на создание» (§5m), «Параметры запуска процесса», СОХРАНИТЬ / ОТМЕНИТЬ.

**«Параметры запуска процесса»** — the run-ways dialog on the version open in the editor. Opening = `create-draft
{boProcessId}` → `load-draft-data`; every control is one `update-draft` (the «Run ways» bullet above for the
keys). Left: one row per run way («Запуск бизнес процесса при <way>: <process field>», «По расписанию:
<summary>») and ⊕; right: the selected row's settings.

- ⊕ → a new row (`runWay ON_INSTANCE_CREATE`, `changeVariantSet {ON_MANUAL_SAVE:1}`, id made by the client).
  **When a row was already selected, the selection stays on it** — click the new row before touching the right
  pane, or the radios rewrite the old run way (trap 96). Row trash (on hover) → `update-draft` without a value
  = delete, no confirm.
- «Запуск бизнес процесса при»: Создании инстанции БО / Изменение поля / По расписанию / Завершении миграции.
  The process-field radios (with a search) → `.processFieldId` + `load-form-fields-by-ids`. «Изменение поля» adds
  «Список полей» + green ⊕ → a picker of the target BO's fields with checkboxes; ticking sends nothing, closing
  the picker sends ONE `.fieldIdsSet`. A field chip's ▾ → «Использовать сравнение» (`.useFieldValuesSet`) and a
  value input (`.fieldValues`, the whole map); × removes the field.
- Variants — only the small square is clickable, not its label; each tick sends the whole `.changeVariantSet`:
  При ручном сохранении (`ON_MANUAL_SAVE`, ticked by default), При входящей миграции, При загрузке xlsx файла
  (`ON_UPLOAD_XLSX`), При вызове API, При изменении из процессов, При вызове из плагина, При массовом изменении
  (`ON_MASS_CHANGE`, «Изменение поля» only), При входящей миграции через кафку; «Создании инстанции БО» lists
  «При создании из процесса» and «При создании из плагина» instead of mass change.
- «По расписанию» → `.runWay SCHEDULED` + the default schedule in one update; «Повторять процесс» (каждый день,
  каждую неделю, раз в месяц, каждый рабочий день, каждый последний день месяца, каждый последний рабочий день
  месяца), «Время запуска процесса» in LOCAL time (stored as UTC), «Повторять с интервалом», weekly «Дни
  повторение» Пн…Вс, «Начало повторений», «Повторять до» (нет конечной даты / число повторений / дата
  окончания), «Сводка».
- СОХРАНИТЬ → `apply-draft` → a new `create-draft`, the dialog STAYS open; ОТМЕНИТЬ → `remove-draft` → a new
  draft (changes dropped, dialog stays); × → `remove-draft`. A click while a dropdown is open only closes the
  dropdown. On a WORK version ⊕ and every edit → blue toast «Вы не можете изменить опубликованную версию
  бизнес-процесса», no call.

**Test run** — **double-click the Enter**: `load-on-boi-create-fields {boProcessId}` → with none,
`start-dev-process {boProcessId}` → `load-test-run-poi-id` (a new DEV record) → `load-process-steps`; with one
such field the editor opens that BO's new-record form instead, with several a list to choose from `[I]`.
Double-click the Enter again (while a test record exists, finished or not) → `stop-dev-process` and the colours
go. Step colours on the figure: green = `PASSED`, orange = `STAND`, red = `FAILED`, grey = `STOPPED`. A
**double-click** on a standing Form (or on its field label) → `load-bo-with-instance-id {boProcessId, poiId,
fieldId}` → that record's form opens; with the field empty nothing shows. A single click does nothing.

**Runtime menus** (on the version that runs the test record):

- arrow whose source step is `STAND` → + **«Продолжить принудительно»** = `push-step-forcibly` (point 4 above);
- any arrow, always (even with no run) → **«Терминировать все и продолжить здесь»** = `push-step-terminate-all
  {boProcessId, boiId, arrowId}`. **The UI's way to retry a failed figure is this item on the arrow INTO it;**
- figure menu of a `FAILED` Script / Switch / Form → + «Остановить текущий» = `stop-step` — it always fails
  (trap 97);
- a `STAND` Script / Switch / Form with diagnostics → + «Попробовать еще раз» `[I]` = `push-step-retry` — it
  always fails too (trap 97). A standing Form's menu has no runtime item.

After a 500 from either push the canvas keeps the old colours — reload (trap 98).

**«Локальные методы»** — the panel left of the canvas, COLLAPSED at first; ▶ expands it, and its ⊕ does nothing
until then. ⊕ → `create-local-method {boProcessId, methodName:"Новый метод"}` → `list-local-methods` → the method
opens in the Block IDE (`save-editing-script-figure-id {boProcessId, scriptFigureId: <scriptId>}`, then the §5g
loads; signature and canvas as in §5g «The script IDE in the UI»). **The IDE covers the whole editor, the list
included** — close it with the × at its top right (`save-editing-script-figure-id {boProcessId}` →
`validate-def`); Escape does not close it. A row click opens a method `[I]`; the row trash → «Удаление элемента»
Да / Нет → `delete-local-method {boProcessId, scriptId}`, with no check for callers `[I]`. **A process's local methods
belong to ONE version** (trap 99) — a BO's script methods belong to every version (trap 68a).

**No UI:** `go` (no control calls it), the «on record create» fields (`save-on-boi-create-field-ids`), slot
counts ≠ 3, `stop-step` and `push-step-retry` in practice (trap 97).

### Export through the API — no browser download `[C]`

The browser's own «Выгрузить» fires, but **under browser automation the download may never reach a folder the
program can read** (§10).
Drive it from the shell or `fetch` instead, it is two calls:

1. `POST /web/v2/process-indicator/pre-create-process {}` → `processId`;
2. `POST /web/struct/export-company-structure?processId=<id>` with body `{}` → the zip bytes
   (`content-disposition` carries the generated file name).

It exports **whatever the company's export basket currently holds** — the basket is server-side state.
It can be filled **from the shell too** `[C]`, no UI needed — controller `struct`, which
lives at `/web/struct/...`, NOT under `/web/v2`:

```
POST /web/struct/clear-export-records        {}                        ← empties EVERY basket (R4a)
POST /web/struct/save-bo-export-records      BODY [ {boId, boName, boCategory, hasScript:false,
                                                    isStructureExport:true,
                                                    isAccessRightsExport:false,
                                                    isScriptsExport:false} ]
POST /web/struct/count-bo-export-records     {}                        → how many are in it
POST /web/struct/remove-bo-export-records     BODY [ "<boId>", … ]       ← ids, NOT records (§0U R4a)
```

then the two calls above. a small script doing exactly that is enough; picking the BOs
in the UI first (⊕ right of «Бизнес-объекты (N)») remains the manual alternative.
The «Зависимости:» pane lists what the selection needs («Структура у "Главная" имеет зависимость от:
"Встречи", "Инициативы", "Задачи"» with a «Добавить в экспорт» link each and «Подтвердить все
зависимости»); **unconfirmed dependencies do not block the export** — the archive then holds only the
selected BOs. The file name's company slug (`MyBPM-export-<COMPANY>-…`) is not the tenant you
are working in `[U]`.


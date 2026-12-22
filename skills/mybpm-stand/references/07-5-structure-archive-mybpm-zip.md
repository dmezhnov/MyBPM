## 5. Structure archive (`.mybpm.zip`) — import (UI and API) and export

What the archive CONTAINS and what import DOES → `MYBPM-IMPORTS.md` §1-8. This section is only the UI
route to upload/download one. `[C]`

**One domain hosts several companies (tenants).** The sidebar content differs completely per company — do not assume a
screen exists just because another company on the same host has it.

### Route

Sidebar item **«Настройки»** (top level by default, or inside the company's own menu group — see below) →
`/settings`, then the left sub-menu → **«Импорт/Экспорт»**.

- Direct URLs (work, no clicking needed): `/settings?settingsOpenPageUrl=import_export&formType=import`
  and `…&formType=export`. **Clicking the Импорт/Экспорт tab labels did nothing — navigate by URL.** `[C]`
- **«Бизнес», «Компания», «Настройки», «Аналитика» sit at the TOP LEVEL of the sidebar by default** —
  outside any group. A company may collect them into a menu group (e.g. «Системные»).
  **The group is a per-company menu arrangement, not a platform
  constant** — in another company look for these items at the sidebar's top level, or inside whatever
  group that company made. Never navigate by the path «Системные → …»; navigate by the item name, or by
  URL (`/settings…`, `/business-objects/viewing-list`).
- «Настройки» is NOT in the avatar menu (that has only профиль / пароль / язык / QR / О платформе /
  Выйти) and NOT under the top-left hamburger (that only collapses the sidebar).
- `/settings` sub-menu, full list in order: Поддержка языков, Мобильное приложение, Физическое удаление,
  Телефония, Оффлайн режим, IN Миграция, OUT Миграция, **Импорт/Экспорт**, Messenger, OTP-аутентификация,
  Навигатор, Аудиторский след, Мониторинг миграции, Выставление сервисов, Браузер скриптов, Глобальные
  методы, Внешний вид. (What IN/OUT Миграция + Мониторинг миграции do vs Импорт/Экспорт is `[U]`.)
- The sidebar is not in the accessibility tree: read it with `document.querySelector('.menu-list').innerText`
  — an automation tool's element search and page-text extraction miss it or flatten it.

### Import tab

- Button **«Импортировать файл»** plus a search box and a log table: Импортированный файл / Описание
  импорта / Автор импорта / Дата импорта / Статус импорта. The log is per company and
  keeps years of history — read it to see what was ever imported and by whom. `[C]` The table is
  `load-import-file-records` B `{searchValue, paging:{offset:0, limit:20}}` (the search box fills `searchValue`,
  scrolling to the end loads the next page). Status labels: «Импорт проанализирован» `ANALYZED`, «Импорт выполнен»
  `APPLIED`, «Откат выполнен» `ROLLED_BACK`, «Импорт отменен» `CANCELED`, «Возникла ошибка, при анализе импорта»
  `INTERNAL_ERROR`.
- **A row's icons show only while the mouse is over the row** `[C]` (opacity 0, slid off to the right until a
  hover — a real mouse move, §10): **↺ «Откатить импорт»** on the import with `canRollback:true` (an `APPLIED` one)
  and **−** on a failed one (`INTERNAL_ERROR`, `DESCRIPTION_ERROR`). Other rows have none.
  - ↺ → confirm «Откатить импорт» + the file name, Да / Нет → Да runs the rollback (`pre-create-process` →
    `rollback-import` → polling), a toast, and the page reloads. No preview is shown on this route.
  - − → confirm «Удаление элемента "<file>"», ДА / НЕТ (`div.btn.ok-btn` / `.no-btn`, not buttons) → `remove-import
    {importId}`; the row leaves the list at once, nothing reloads. The import record stays readable by
    `load-import-data` (a soft removal).
- **The hidden file input is `input[type=file]` with `accept=".mybpm.zip, .mybpm"`, `multiple: false`.**
  Do NOT click the button (it opens the operating system's file picker, which automation cannot fill) —
  set the input's files with the tool's file-upload call (CDP `DOM.setFileInputFiles`, Playwright
  `setInputFiles`). `[C]`
- **The accessibility tree does NOT see that input** — it carries the `hidden` attribute. A tool that picks
  the target from the tree needs it unhidden first, then it shows up as `button type="file"`: `[C]`
  ```js
  const i = document.querySelector('input[type=file]'); i.hidden = false;
  i.style.cssText = 'display:block;width:400px;height:40px;position:relative;z-index:9999';
  ```

### Import is TWO-PHASE — upload analyses, a second step applies `[C]`

1. Setting the files of that input is enough to submit — no button click, no dialog. The page shows
   «Анализ структуры… N/N», then a toast «Анализ импорта завершен» and a **new log row with the status
   «Импорт проанализирован»**. *Nothing has been written to the stand yet.* The import dialog does NOT open by
   itself, the conflict dialog neither — both wait for a click on the row `[C]`. Several analysed imports may
   wait side by side, each applies on its own `[C]`. An analysis that crashes gives a row «Возникла ошибка, при
   анализе импорта» and no message at all (trap 86).
2. **Click that log row** → a full-screen dialog opens:
   - left tree: **«Информация»**, **«Ошибки»**, then one node per BO in the archive, labelled
     **`<вид объекта>/<имя БО>`** — the first half is the object's CATEGORY (a `BO_DICTIONARY` is
     «Справочник/…» whatever its `boGroupOldId`), not its BO group `[C]`;
     `load-import-bo-infos` returns that same `boCategory` per row;
   - «Информация» = Дата импорта / Автор импорта / Импортированный файл (read-only) + **«Описание
     импорта»**, a required free-text area — this is where the log's description column comes from;
   - «Ошибки» = a table Бизнес объект / Тип ошибки with a detail pane («Выберите ошибку из списка» when
     empty). An archive that parses cleanly leaves it empty;
   - a BO node = the **pre-apply diff**: «Добавленные поля» (метка / код / тип), «Изменённые поля»,
     «Добавленные вкладки», «Добавленные виджеты», «Изменённые виджеты», each «Не найдено» when empty.
   - buttons **ПРИМЕНИТЬ** (green, left) / **ПРЕКРАТИТЬ** (right).
   - a settings item of the archive (§5n) is a node «Настройки/<kind name>» — e.g. «Настройки/Выставление
     сервисов»: «Статус импорта» «Будет обновлён», «Изменения» «Содержимое настроек», «Параметры настройки»
     (`load-import-bo-record` → `settingsInfo {kind, displayName, settingsState:"UPDATE", changedAspects}`, shown
     as an update even when the archive equals the stand) `[C]`.
3. Only ПРИМЕНИТЬ writes; the row then flips to «Импорт выполнен». So an archive can be inspected
   against the stand before it touches anything — use it as a dry run. `[C]`:
   - **«Описание импорта»** is saved while you type (one `save-import-description` after a pause; leaving the
     field sends nothing) and once more by ПРИМЕНИТЬ before the apply.
   - ПРИМЕНИТЬ → `save-import-description` → `pre-create-process` → `apply-import` → polling («Применение
     структуры») → **the page reloads** — in-page helpers and the request log are gone.
   - **ПРИМЕНИТЬ with an empty description hangs the screen** (trap 82): `apply-import` answers
     `DESCRIPTION_ERROR`, a «Загрузка 0%» window polls forever, no message; its ОТМЕНИТЬ closes it, the import
     stays `ANALYZED` — type the description and apply again.
   - **ПРЕКРАТИТЬ** and the × top right of an analysed import: «Вы уверены, что хотите отменить импорт?» Да →
     `cancel-import`, row «Импорт отменен», no reload. On any other import the dialog has no buttons, the
     description is read-only, and × closes it — sending `cancel-import` with no confirm, which the stand ignores.
   - **An applied import's dialog offers the rollback**: an orange panel «Откатить импорт — Это необратимая
     операция…» with «Откатить импорт» and «Посмотреть, что будет откачено», and a tree node «Откат». The second
     button (or the node) is the one place the UI calls `load-import-rollback-preview`: «Что изменится при
     откате», one tab per category «<title> (N)» («Бизнес-объекты», «Справочники», «Настройки», «Прочее»),
     sections «Будет удалено (создано этим импортом)» and «Будет восстановлено к состоянию до применения».
     «Откатить импорт» → the same confirm as the list's ↺ → rollback, the dialog closes, the page reloads.
   - A failed analysis opens with Информация (description disabled, no buttons) and an empty «Ошибки» — the
     analyzer's message is only in `load-import-data` → `error` (trap 86).
- API behind the screen: the same endpoints the API route drives — the full list, the upload call and the
  order are in «Import through the API» below. The upload is `postFileJson("/import-file", file, {})`.
- **The outer file name is free** — Cyrillic and spaces included. `[C]`
- **Cross-tenant import works**: an archive exported from one company imports into another. `[C]`

### Import through the API — the whole cycle without a browser `[C]`

Optional accelerator, if `tools/` is available: `tools/api-import-structure.bun.ts` (`--apply` / `--cancel` /
`--import-id` / `--description`, token from `$MYBPM_TOKEN` or `--token-file`) makes the calls below.

Controller prefix is **`import-structure`**, NOT `v2/…` → `POST https://<stand>/web/import-structure/<m>`,
standard JSON envelope (§1), except the upload which is multipart. Order, exactly as the Angular client:

| # | call | params | returns |
|---|------|--------|---------|
| 0 | `/import-structure/load-import-state` | `{}` | `{importExists,importId,fileName}` — says `false` while an analysed import waits (trap 35); several `ANALYZED` imports may coexist, each applies `[C]` |
| 1 | `/import-structure/import-file` | multipart, field **`file`** (filename = the outer name) | `importId` (a bare JSON string) |
| 2 | `/import-structure/insert-file-data` | `{importId}` | `processId` → poll |
| 3 | `/import-structure/analyze-file-data` | `{importId}` | `processId` → poll |
| 4 | `/import-structure/load-import-data` | `{importId}` | the log record: `status`, `error`, `conflicts` |
|   | `/import-structure/load-import-errors` | `{importId,pageId}` — first page: OMIT `pageId` (`pageId: 0` answers `IllegalId` «strId = `0`») `[C]`, then the `nextPageId` it returns | `{errorRecords:[]}` when clean |
|   | `/import-structure/load-import-bo-infos` | body `{importId}` (**body, not params**) | `[{importRecordId,name,boCategory,structTypes}]` |
|   | `/import-structure/load-import-bo-record` | `{importId,recordId}` | the per-BO pre-apply diff |
| 5 | `/import-structure/save-import-description` | `{importId,value}` | `null`; set it before applying — without it `apply-import` answers `{type:"DESCRIPTION_ERROR"}` and starts nothing `[C]` |
| 6 | `/v2/process-indicator/pre-create-process` | `{}` | `processId` for the apply |
| 7 | `/import-structure/apply-import` | `{importId,processId}` | `{"type":"APPLIED"}` → poll the process |

- **Polling**: `POST /web/v2/process-indicator/load-state-short {processId}` → `{label,percentage,isFinished}`
  every ~1 s (the client uses 2 s); `…/load-state`, `…/delete`, `…/cancel` also exist. Steps 2/3 each
  return their own processId.
- **Everything up to step 4 writes nothing to the stand** — status stays `ANALYZED`. So the API route is a
  real dry run: upload, read `load-import-errors` + `load-import-bo-infos`, and only then decide.
  `/import-structure/cancel-import {importId}` drops it (`CANCELED`; on any other status it does nothing) `[C]`.
- **`/remove-import {importId}` hides the log row** `[C]` — on any status, the record itself stays readable by
  `load-import-data`. The UI offers it only on a failed import. **On an `APPLIED` import it strands that import
  for good**: the log is recomputed without it, the previous applied import becomes «latest», and
  `rollback-import` on the removed one answers «Rollback is allowed only for the latest applied import» (trap 81).
- **Rollback exists** `[C]`: after apply the record carries `rollbackAvailable:true,canRollback:true`, and
  `/import-structure/load-import-rollback-preview {importId}` + `/rollback-import {importId,processId}`
  undo the import (the UI: the row's ↺ and the applied import's dialog, «Import tab» and «Import is TWO-PHASE»
  above). **Only the import the stand considers the latest can be rolled back** `[C]`: the others
  carry `canRollback:false` + `newerAppliedImportsCount:N`, and `rollback-import` on them answers the body
  `{"message":"RwFGhT3idZ :: Rollback is allowed only for the latest applied import", …}` — and the
  `processId` you passed is then never finished, so a poll loop on it spins until your timeout.
  The preview answers `[C]`
  `{rollbackAvailable, canRollback, newerAppliedImportsCount, restoreItems:[…], deleteItems:[…]}`, each item
  `{action:"DELETE"|"RESTORE", category, entityKind, code, name, parentId, count, accessRightsBoChanged,
  accessRightsFieldCount, structTypes}`. `deleteItems` = exactly what the import created: `category`
  `BUSINESS_OBJECT` / `DICTIONARY` (code `<code>#BUSINESS_OBJECT` / `<code>#DICTIONARY`), `MENU` (`<code>#MENU`),
  `OTHER` with `entityKind:"BO_GROUP"` (code = the group id) — **a BO group the import created is deleted
  too**. `restoreItems` = what it changed: a BO it updated (`accessRightsBoChanged:true` when only its rights
  changed), a settings kind (`category:"SETTINGS"`, code `__SETTINGS__<KIND>#SETTINGS`). After `rollback-import`
  the BO answers `NoBoWithId` and the menu items are gone. The process ends `isFinished: true` at whatever
  percentage (0, 25 and 75 are seen, for the apply too) — do not wait for 100.
- **An import never deletes** `[C]` (`MYBPM-IMPORTS.md` §8): fields, TAB_GROUPs and single tabs that a
  re-imported archive no longer carries stay on the BO with the same ids, and the fields on a dropped tab
  keep their `tabId`. Delete them with `deletedFieldIds` of `save-business-object-portion` (R1).
- **An import checks no string of a BO line** `[C]` — neither the request reject check nor the HTML cleaner
  of §8 runs, so HTML, labels and codes are stored verbatim. A string the reject check would refuse (CSS
  `transform` / `text-transform`, a DOM event name such as `onstart` inside any word, «Platform: X» inside
  markup) imports cleanly and then makes every constructor save of that BO fail with HTTP 500 (trap 106).
- **Rollback trap: «latest» is not the order you applied in, and a rollback restores a SNAPSHOT** `[C]`.
  An import that UPDATES something stores the state it
  found and puts it back on rollback (`restoreItems`, `action:"RESTORE"`), without looking at what came
  after: a later import's change to the same object is **silently lost**, and rolling back the next import
  may restore a state from an import that was already rolled back; the rollback of the import that
  CREATED the objects (`deleteItems`) removes them. **The ranking rule** `[C]`: imports are ordered by the
  MINUTE of `imported_at` (the upload time, minute precision), and **inside one minute the order is
  REVERSED — the import applied FIRST counts as the newest** (`canRollback` on it); an import applied the
  next minute ranks above all of them. The server sorts by that minute alone, with no second key, so the order
  inside a minute is whatever the database returns — reversed is what it gives, not a rule `[I]`. Rules: when you may need to undo, **leave at least a minute between
  applies**; undoing a same-minute batch goes FIRST-applied first. Before undoing ONE import, check that it is the one
  with `canRollback:true`; undoing a CHAIN is safe only all the way back to the import that CREATED the
  objects, whose rollback deletes them. A rollback works as a re-import of that snapshot and inherits the import's
  defects `[I]`: undoing a re-import of an existing BO did NOT bring back a SIGNATURE phone or a radio's
  dictionary, and it ADDED one more copy of every print form instead of removing the copies `[C]`. Check
  those by hand after an undo.
- **A group line with `kind: "DEFAULT"` is permanent** `[C]`: a group CREATED by import with the kind copied
  from an export's «Общее» becomes the company's general group — `delete-business-object-group` and the
  rollback of that import both fail «Can not delete general group» (the rollback deletes the BOs, then stops,
  and the import stays `APPLIED`), `save-business-object-group` with `kind: MANUAL` is ignored, and the group
  now lists every BO that is in no group. An archive's group line carries `kind: "MANUAL"`
  (`MYBPM-IMPORTS.md` 0.3).
- **…except a line for the general group itself** `[C]`: a matched group takes the line's `kind`, so a line
  with code `General` and `kind: "MANUAL"` demotes the company's «Общее» (`DEFAULT` → `MANUAL`, `isGeneral:
  false`). The company then has no general group: the built-in «Пользователи», «Департамент», «Рабочая
  группа», «Аккаунт» (they sit in no group) vanish from the BO list and from `load-bo-groups`, and the
  caption-level ⊕ of the constructor creates nothing (§5b). Rolling back that import restores `DEFAULT` and the
  built-in BOs `[C]`; other repairs `[U]`. A line for «Общее» repeats `"kind": "DEFAULT"` as
  `load-business-object-groups` gives it.
- **A reference to the built-in `Person` in an archive resolves by `boInfo.code`** `[C]`: `oldRefBoId` may be
  `""` or another company's `personBoId`, with or without the `CompanyMetadataStructDto` line — the imported
  field points at THIS company's `Person` and picks its users. No `personBoId` needs to be read off the stand
  for an archive; `boInfo` itself is mandatory (without it the analysis ends `INTERNAL_ERROR` «fieldStruct with
  type BO don't have boRef»). In the constructor (R1) the field still takes the company's `personBoId` as
  `fieldBoId`.
- **`load-business-object-name` is not an existence check** `[C]`: after a rollback it still answers
  the deleted BO's name, while `load-bo-id-by-code` gives `No bo with code` and
  `load-business-object-by-id` «бизнес-объект не существует». Verify a removal with those two.
- **A deleted BO comes back — with ALL its old fields** `[C]`. A rollback and `delete-business-object` both
  delete a BO SOFTLY: gone by code (`load-bo-id-by-code` → «No bo with code», out of the sidebar, an emptied
  group created by the import vanishes), while its id still holds the BO with every field
  (`load-business-object-name`, `load-bo-fields-for-drag` by id answer). An archive that carries the same
  `oldId` again brings it back with all its OLD fields beside the new ones; the old fields keep their
  `gridPosition` and overlap the new layout, and the analysis diff lists only the new fields as «added», with
  no warning `[C]`. Only the BO itself comes back: the menu items, other BOs' `BO` fields and composite links that
  `delete-business-object` removed with it stay gone (§5b «Delete a BO») `[C]`. A revived `BO` field whose dictionary was removed by a ROLLBACK keeps the dead id:
  `v2/script/load-bo-field-options` (opening the dropdown on a record) answers «Cgf5V16VU4 :: … данный
  бизнес-объект не существует» `[C]`; a dictionary removed by `delete-business-object` stays resolvable
  and the options are empty `[C]` (why the two differ — `[I]`: the rollback deletes a dictionary hard).
  Deleting instead of rolling back does not help. **A new attempt of a rolled-back or deleted system needs
  NEW ids** — a new build salt (`MYBPM-IMPORTS.md` 0.7 «Which ids», case 4); to keep a revived BO, delete its
  stale fields with `deletedFieldIds` (R1). Ids seeded from the code alone repeat across attempts — every
  build of a «Client» mints the same `oldId`.
- Enums in chunk `5675`: import status `IN_PROGRESS|ANALYZED|APPLIED|ROLLED_BACK|DESCRIPTION_ERROR|
  INTERNAL_ERROR|CANCELED`; apply result `APPLIED|ROLLED_BACK|DESCRIPTION_ERROR|HANDLING_ERROR`; struct
  types `STRUCTURE|ACCESS_RIGHTS|SCRIPTS|GLOBAL_METHODS|MENU|REPORTS|SETTINGS` (our archive → `STRUCTURE`).
- **Conflicts** (`/v2/struct/conflict/*`): a clean archive returns `conflicts:{}` `[C]`. The one kind is
  `SELECT_INSTANCE` — an org unit of the archive (`ExportStructInstanceDto` of a group named in its rights) whose
  id the stand does not know: `{selectInstance:{boId, exportedOrgUnitType, exportedOrgUnitName,
  exportedOrgUnitId, selectFromIds}, isResolved, sourceMap}` `[C]`. `apply-import` refuses while one is open
  («Conflicts have to be resolved before applying») `[C]`.
  **Conflict or error** `[C]`: when the stand has no unit with the archive's id, the analyzer looks for units of
  that KIND in the company — **at least one** (any group, for a group) → a `SELECT_INSTANCE` conflict with them as
  candidates; **none at all** → no conflict but an analysis error `ACCESS_RIGHTS_ORG_UNIT_NOT_MAPPED` («В правах
  доступа указан пользователь, группа или департамент без сопоставления в целевой системе», Элемент = the BO
  code), which does NOT block the apply: the unit is dropped from the right, and a right left with no one
  becomes «nobody».
  **The conflict dialog in the UI** `[C]` opens over the import dialog when the row is clicked: «Во время импорта,
  в системе появились конфликты…», «Тип конфликта : Выбор инстанции», the source («Права доступа», «Права на :
  Просмотр», «В бизнес-объекте : <BO>»), «В целевой компании не найден группы: <archive name>», a search box
  (`load-select-instance-table` with `searchValue`; «Не найдено»), a table «Имя» with a radio per row, a pager
  «1 / N» over the conflicts, **РАЗРЕШИТЬ КОНФЛИКТЫ** (enabled once a radio is picked → `resolve-conflicts`, the
  conflict dialog closes and the import dialog stays for the description and ПРИМЕНИТЬ) and **ОТМЕНИТЬ ИМПОРТ** —
  which closes both dialogs and sends nothing: the import stays `ANALYZED` (trap 83). Candidates: `load-select-instance-table` B `{importId,
  conflictId, searchValue:"", paging:{limit:20, offset:0}}` → the unit BO's registry rows `{businessObjectId, heads, records:[{instanceId,
  values:[{fieldId, value, displayValue}], state}], totalHits}` — the shown name is `values[].displayValue`, and DELETED
  units are listed too, with `state:"REMOVED"` (do not map onto one; the UI shows such a row exactly like a live
  one, trap 83) `[C]`. The candidates are fixed at the analysis: a unit created later is not offered — analyse
  again. Resolve: `resolve-conflicts` P `{importId}` B `[{conflictId, selectInstance:{selectedBoiId}}]` →
  `isResolved:true` `[C]`. There is NO «create» choice — the import never creates a group; the chosen unit
  is left as it is while its record line is «Только создание» (the default); a line set to «Обновить поля» writes
  the source record onto it — a group's name, head and members, a user's name, phone and e-mail, which is the
  login (`MYBPM-IMPORTS.md` §8, R3 step 4) `[C]` — and a rollback does not give the old values back `[I]`: its
  preview lists only the BO (trap 84).
- The BO-side `/web/v2/business-objects/import-structure` (`postFileJson`, param `startTestProcess:false`)
  is a DIFFERENT, single-call endpoint of the BO controller — not used here, untried `[U]`.
- **The import log** (the «Импорт» tab's table): `/import-structure/load-import-file-records` with `B {paging:
  {offset, limit}}` (without `paging` → NullPointerException) → newest first `[{id, fileName, description,
  imported_at, status, canRollback, newerAppliedImportsCount, …}]` `[C]`. The one reliable way to tell
  whether an import whose call was cut off (an in-page call cut by the tool's time limit, §10) got applied.

### The dry run as a VALIDATOR

The upload→insert→analyze→`load-import-errors`→`cancel-import` cycle above is the only validator
that is the platform itself `[C]`. A clean archive analyses as `status:"ANALYZED"`, `error:null`,
`conflicts:{}`, `errorRecords:[]`; a composite whose source BOs are missing fails as §0.2a predicts (below).

- **`load-import-bo-infos` is also an INTENT check, not just a format one** `[C]`. It answers
  `[{importRecordId,name,boCategory,structTypes}]` BEFORE anything is written, so it says in one call
  whether the archive builds a `BO` / `BO_DICTIONARY` / `BO_PANEL` / `BO_COMPOSITE` / `BO_PROCESS` —
  the one thing the form lint (`MYBPM-IMPORTS.md` 0.10) structurally cannot check («the grader checks FORMAT,
  not INTENT»).
- **An `errorRecord` looks like this** `[C]` — `load-import-errors {importId,pageId:null}` returns
  `{id,importId,nextPageId,errorRecords:[…]}`, each record:
  ```json
  {"id":"t07WUvHTuAme69gh",
   "ownerBoInfo":{"code":"Vse_kontakty","name":"Все контакты","boCategory":"BO_COMPOSITE"},
   "oldBoInfo":null,
   "requiredBoInfo":{"code":"Klienty","name":"Клиенты","boCategory":"BO"},
   "newFieldInfo":null,"errorType":"CO_UNSATISFIED_DEPENDENCY",
   "fieldMismatchData":null,"processData":null}
  ```
  `ownerBoInfo` = who is broken, `requiredBoInfo` = what it needs and BY WHICH CODE. A composite whose `bos[]`
  names a code the stand does not have **fails loudly at ANALYZE time**, nothing is silently merged.
- **«Не найден бизнес-объект для пункта меню» on a BO the archive itself carries** `[C]` = the stand dropped
  that BO line silently, its menu item has nothing to open. Cause: a BO map key written as `[]` instead of `{}`
  (`boTabs`, `nativeFields`, `kanbanCardTemplates` …; only `bos`, `printForms`, `dictionaryFields` are lists —
  `MYBPM-IMPORTS.md` 0.9 rule 5). Cancel the import, fix the archive, re-upload.
- **The intra-archive reference survives the analyzer and the apply** `[C]`: the importer resolves a
  reference (by `oldId`, or a `BO_PANEL` plus the BOs it shows) to a line of the SAME archive. APPLY `[C]` too: a TABLE field
  pointing at a BO on an earlier line of its archive applied clean, the target kept its `oldId` as its id and
  the field's `refBoId` read back as that id (`MYBPM-IMPORTS.md` §0.2a).
- `REMINDER` lines of the form lint (`MYBPM-IMPORTS.md` 0.10; `WARN` in `tools/validate-archive.bun.ts`) are
  not import errors `[I]`: an archive with no other line analyses clean whatever their count.

**A composite's sources may travel in the same archive** `[C]`, and it is the
right way to ship a composite: a `BO_COMPOSITE` plus the plain BOs with the codes it names
in ONE archive analyses `ANALYZED`, 0 errors — `load-import-bo-infos` lists
all of them. Line order is irrelevant (the composite placed BEFORE its sources analyses the same).

**A missing FIELD code crashes the analyzer** `[C]`: when the sources are in the archive but their
field codes do not cover what the composite's `boFieldCodes` asks for, the import comes back
**`status:"INTERNAL_ERROR"`** with a Java
stack trace in `load-import-data.error` — `Optional.orElseThrow` in
`StructureImportAnalyzer.fieldCodeToId` ← `analyzeFieldStructs` ← `analyzeCoStruct` — while a missing BO
code is reported politely as `CO_UNSATISFIED_DEPENDENCY`.
Read `INTERNAL_ERROR` from an import as «a reference inside the archive does not
resolve», not «the stand is broken». Details in `MYBPM-IMPORTS.md`, the `bos[]` bullet.

**Driving the cycle from the page, without handing a token to the shell.** The extension refuses to return
`localStorage.LOCAL_PRIVATE_SwebToken` (§10), but a `fetch` INSIDE the page may read it. Serve the archives
to the page over plain HTTP from the machine —
`Bun.serve({port:8787,hostname:"127.0.0.1"})` with `Access-Control-Allow-Origin:*` and
`Access-Control-Allow-Private-Network:true` —
**an https page may fetch `http://127.0.0.1`** `[C]` (localhost is a trustworthy origin, no mixed-content
block). The page then does
`fetch(zip) → blob → FormData → /web/import-structure/import-file`, i.e. the whole §5 cycle per archive.

### Verifying an import through the API (no screenshots)

`POST /web/v2/business-objects/…` with the §1 envelope:

- `load-bo-id-by-code {boCode}` → the BO id. It returns exactly the archive's
  `oldId` — **the archive's `oldId` becomes the stand's BO id** `[C]`.
- `load-business-object-name {boId}` → the BO's name; `load-business-object-groups {forEdit: true}` (PARAMS) → every
  group with `{id,name,code,orderIndex,kind,records}`, the empty ones included — **`load-bo-groups` silently leaves out
  a group that holds no BO** `[C]`, so a before/after snapshot takes `load-business-object-groups`
  (the way to prove an import renamed nothing — **groups are matched by
  `code`; a group line without `code` renames one fixed group, and a line WITH an existing code still
  overwrites that group's `name` and `orderIndex` with its own** `[C]`, `MYBPM-IMPORTS.md` §0.3/§8). Undo a rename
  with `save-business-object-group`, body = that group object with the old `name` / `orderIndex` (answers
  `""`); a rollback does NOT restore it `[C]`;
- **The group lifecycle** (all `v2/business-objects/…`, PARAMS unless said) `[C]`:
  `create-business-object-group {orderIndex, kind: "MANUAL"}` → the group object, named «Группа №N» and
  **already carrying a code `Gruppa__N`** — a new group always has a code, only old groups have `null`;
  `save-business-object-group` BODY = the whole group object → `""` — renames, moves (`orderIndex`) and
  **changes the code**; a code already taken or `null` is refused with `IllegalArgumentException` «Bo group
  code is not valid or already exists» (re-saving a group whose code IS `null` with `code: null` passes —
  that is the rename repair above), so **giving a code-less group a code is one-way**: it can never go back
  to `null`. `verify-business-object-group-code {boGroupId, boGroupCode}` → `true` when the code is free —
  it checks only uniqueness (`"плохой код"` with a space answered `true`). `delete-business-object-group
  {boGroupId}` → `""` deletes the group — **and every BO the company built in it** (plain, dictionary, panel,
  composite, process: soft-deleted like `delete-business-object`); only the built-in BOs (kind `COMPANY`, `PERSON`,
  `DEPARTMENT`, `PERSON_GROUP`) and the «Статус процесса» dictionary (`PROCESS_STATUS`) move to «Общее». The general
  group is refused («Can not delete general group») `[C]`. Empty a group first (`move-business-object-to-group
  {boId, boGroupId}`) when only the group should go (trap 74). A code given by `save-business-object-group` is matched by
  the next archive like any other: the BO landed in that group, no group changed;
- `import-structure/load-import-file-records` — body `{paging:{offset,limit}}` (without `paging`: NPE) → the
  import log, newest first, `{id,fileName,description,imported_at,status,canRollback,…}`;
- **`apply-import` can answer an ERROR** instead of `{type:"APPLIED"}` — then the import stays `ANALYZED`
  and the `processId` never runs; test the answer for `errorType` before polling (e.g. «Нет скриптов для
  экспорта у БО с кодом …» — scripts onto an existing BO with an empty script module, `MYBPM-IMPORTS.md`
  §5d). `cancel-import {importId}` then closes it (`CANCELED`);
- `load-bo-fields-for-drag {boId}` → the BO's fields as `{label,type,…}`; **`code` comes back `null`** here,
  so it identifies fields by label only `[C]`.
- `load-bo-id-by-kind`, `load-bo-fields-by-ids`, `load-bo-dictionary-list`, `verify-business-object-code`,
  `verify-business-field-code` exist alongside `[U]`.

### Export tab

- Layout `[C]`: **four baskets** — «Бизнес-объекты», «Элементы меню» and «Аналитика» each with a grey ⊕ right of
  the caption, «Настройки» with a chevron instead; a right pane **«Зависимости:»** («Зависимости не найдены» when
  none); button **«Выгрузить»**. A filled basket's caption carries its count — «Бизнес-объекты (N)» — and a link
  **«Очистить все»** at its right; an empty basket shows the caption alone. Each basket has an API (§0U R4a); the
  page loads with `struct/load-report-export-records {paging}`, `v2/business-objects/load-business-object-groups
  {forEdit:false}` and `v2/business-objects/load-un-exported-bo-records {}`.
- The baskets are PERSISTED state — they keep a selection from an earlier session. Check/clear them
  before exporting so you do not ship someone else's selection.
- **The ⊕ pickers** (БО, меню, Аналитика) `[C]` open a popover «Какой элемент хотите найти?» — a search box,
  «Выбрать все» and a checkbox per item **NOT yet in that basket**: an item already in the basket is not listed, so
  the picker only adds. **Ticking saves nothing; ONE save of every ticked row goes when the popover closes** — click
  elsewhere on the page (Escape does not close it). The sidebar's drop hint «перетащите бизнес объекты сюда»
  belongs to the MENU editor, not here.
  - БО: source `v2/business-objects/load-un-exported-bo-records {}` → `[{id, name, boCategory, kind, hasScript,
    isSelected, boFieldRecords}]` + the groups; on close `struct/save-bo-export-records` BODY `[{boId, boName,
    boCategory, hasScript, isStructureExport: true, isAccessRightsExport: true, isScriptsExport: false}]`.
  - Элементы меню: source `struct/load-unexported-menu-records {}`; the labels are localized (code `analytic` →
    «Аналитика», `business_objects` → «Бизнес», `company` → «Компания», `settings` → «Настройки»); on close
    `struct/save-menu-export-records` BODY = the picked rows + `isMenuExport: true`.
  - Аналитика: source `struct/load-unexported-report-records {}` → report groups, each row «Группа отчётов/<имя>»;
    on close `struct/save-report-export-records` BODY = the picked rows + `isReportExport: true`.
  - Each save is followed by `load-*-export-records`, `count-*-export-records` and `struct/load-bo-dependencies {}`.
- **A BO row** reads **`<группа БО>/<имя БО>`** (e.g. «Бизнес-объект/БО с текстом») with three checkboxes
  **Структура / Права доступа / Скрипты** — they decide which DTO lines the archive gets: `BoStructDto` /
  `AccessStructDto` / `BoScriptVersionsStructDto` + `ScriptDefStructDto`, `MYBPM-IMPORTS.md` §5d. A click saves at
  once: «Права доступа» → `struct/change-export-is-access-rights` P `{boId, value}` `[C]`. «Скрипты» is disabled
  on a BO without a script, and **the last ticked box of a row is disabled** — a row exports at least one part. The
  row also has a collapse chevron and a trash icon.
- **The trash icon takes ONE item out of its basket** `[C]` — confirm «Удаление элемента — Удаление элемента
  `<имя>`» (for a menu item the confirm names its CODE, e.g. «company», not the label) with ДА / НЕТ; ДА →
  `struct/remove-{bo,menu,report}-export-records` BODY `["<id>"]` — **the item itself is untouched**.
- **«Настройки»** `[C]`: the chevron expands an inline list of 15 checkboxes (no popover, no call): the 14
  settings kinds — Поддержка языков, Мобильное приложение, Физическое удаление, Телефония, Оффлайн режим,
  IN Миграция, OUT Миграция, Мессенджеры, OTP-аутентификация, Навигатор, Аудиторский след, Мониторинг миграции,
  Выставление сервисов, Внешний вид — and, last, **«Глобальные методы» — this is the global-methods switch**
  (there is no separate one on this tab). A tick saves at once: a kind → `struct/change-settings-export-kind`
  P `{kind, value}`, «Глобальные методы» → `struct/change-export-is-global-methods` P `{value}`. The list scrolls
  inside the left pane — the last rows are clipped until scrolled. **The caption «Настройки (N)» counts the ticked
  kinds PLUS one for «Глобальные методы»**, while `count-settings-export-kinds` counts the kinds only.
- **«Очистить все» is per basket, but the BO one clears them all** `[C]` — every one confirms «Удаление —
  Удаление списка» ДА / НЕТ, then:
  - Бизнес-объекты → `struct/clear-export-records` — on the server it empties EVERY basket (BOs, menu items,
    settings kinds, report groups; «Глобальные методы» stays as it was), **while the screen keeps showing the
    other baskets until a reload** (trap 87);
  - Элементы меню → `struct/clear-menu-export-records`; Аналитика → `struct/clear-report-export-records`;
  - Настройки → `struct/clear-settings-export-kinds` + `struct/change-export-is-global-methods {value: false}`.
- **The whole screen has an API** — baskets + download, see §0U R4a; the basket writes included (`remove-*` takes id strings).

### Checking the result of a structure import

- **BO constructor: the sidebar item «Бизнес»** → `/business-objects/viewing-list` `[C]`. By default it is a top-level sidebar item; a company may move it into a menu group (e.g.
  «Системные») — see the Route note above, the grouping is per-company. Left panel = the
  list of BO GROUPS; the chevron on a group expands it
  into its BOs (grey rows underneath). This is the place to verify that an import did not rename a group.
- **This list is invisible to text extraction** `[C]`: page-text extraction, the accessibility tree and even
  `document.body.textContent` return only the outer chrome (the sidebar, not the list). Read it from **screenshots**, not from the DOM.
- Clicking a BO opens its registry: `/business-objects/viewing-list/bo/<boId>/list-view?…`.
- **The stand keeps the archive's `oldId` as the BO id** `[C]` — it is exactly the id in the registry URL. So deterministic generator ids are
  also the stand's ids, and a re-import of the same archive addresses the same BO.
- **Fields are matched by `newId`, not by code** `[C]`. A second archive with the same BO
  `oldId` but fresh field `newId`s passes the analysis with no error and no conflict. It then ADDS a second
  copy of every field to that BO, with the same codes, and rewrites the BO's code and name. To copy a BO,
  change its `oldId` and the field `newId`s, not only its `code` (`MYBPM-IMPORTS.md` §0.7).
- What an imported BO looks like straight away `[C]`: registry columns = the fields with
  `tableColToShow:true`, in `tableColOrderIndex` order; «Добавить» opens the form with the archive's
  `gridPosition` widths honoured (15 cols = full width, 5 cols ≈ a third); the platform appends a colon to
  every field label («Наименование:»); INPUT_NUMBER shows a default `0`; the record tabs
  В работе / Архивные / Удаленные / Тестовые and the empty state «Данные отсутствуют» come for free.
- Cancelling that «Добавить» form asks «Несохраненные данные — У вас есть несохраненные данные. Закрыть
  без сохранения?» (ДА / НЕТ) — a draft is created as soon as the form opens.


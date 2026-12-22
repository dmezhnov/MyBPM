## 6. Records: Excel import and export

Records (instances) are imported as **Excel files into a BO registry** (the registry's ⋮ at the bottom right →
«Импорт из .xlsx» / «Экспорт в .xlsx»), never through the structure archive.

### Import and export through the API — controller `v2/bo-transfer` `[C]`

The registry ⋮'s «Импорт из .xlsx» / «Экспорт в .xlsx» is an ordinary controller, and it is **two-phase like the
structure import**: the upload builds an "act" you can read, and a second call applies it. The exact bodies are §0U R7.

| # | call | params | note |
|---|---|---|---|
| 0 | `load-bo-import-details` | `{businessObjectId}` | what the importer expects of this BO |
| 1 | `download-template` | `{businessObjectId, selectedFieldIds}` | a plain **GET** with query params, no envelope → the xlsx; `selectedFieldIds` either ONE param holding a JSON array (`selectedFieldIds=["<id>",…]` — what the UI sends) or one `selectedFieldIds=` per field, same file; a comma list → `NullPointerException … colHeader is null` `[C]` |
| 2 | `import-from-file` | multipart: file under **`file`**, plus the form field `businessObjectId` | → a bare `"<actId>"` |
| 3 | `is-import-file-finished` | `{actId}` | poll |
| 4 | `load-import-file` | `{actId}` | the act `{importId, total, newRecords, updatedRecords, errorRecords, fileError}` — **nothing written yet**; a blank cell shows up only as «updated» |
|   | `load-bo-import-table` | **B** `{importId, paging:{offset:0,limit:10}}` (params → NPE «strId is marked non-null») | the act's rows `{heads, records:[{hasError, errorText, values}]}` — the per-row error text, before apply `[C]` |
| 5 | `apply-imported` | `{importId}` | **writes** |
|   | `cancel-imported` / `imported-ok` | `{importId}` | drop / close |
|   | `watch-import-finished` | `{importId}` | poll the apply; it also answers `true` after a `cancel-imported` — `true` does not mean written `[C]` |
| 6 | `download-errors` | GET `?importId=` with the `token` header (POST → 405) | the «Ошибки при загрузке …» xlsx — after an apply it comes back with the header only, no rows, even when the act had an error row `[C]`; read `load-bo-import-table` instead |

Export: `export-bo` (raw body, params `boInstanceIds`, `boFieldIds`; `[U]`) and `export-bracket-bo`
(`{…filter…, boInstanceIds, boFieldIds, needBoiId}` in the BODY, `[C]`) → an `exportId`; then `is-bo-export-file-ready
{exportId}` and `load-bo-export-file {exportId}` → the bytes. `needBoiId: true` adds the column
«Внутренний айди» (each record's id), which a re-import IGNORES — only the unique field makes it idempotent (R7 step 6) `[C]`. `boFieldIds` picks the columns in its order; an empty list exports every field but `TAB_GROUP`, `STATIC_TEXT` and `tableColToShow:false` fields included `[C]` — **but with every nested block's cells blank** (no child codes, no repeated TABLE rows) `[C]`, so list the field ids whenever the file must carry links.

**What an update file does to the fields it carries** `[C]`: **A blank cell CLEARS the field** on an existing record (text, number, checkbox, dropdown, textarea —
`DATE` excepted — no cell value clears a date: blank or spaces keep it, `-`/`null`/`0` fail the row, so empty a date with §6a `value: null`), whether the cell is empty or absent from the row, and the act still says «обновлено»
with 0 errors; **a column missing from the file KEEPS the field**. To update a few fields, ship only
those columns plus the key. A date cell is parsed leniently — `31.02.2026` → 03.03.2026, `00.00.0000` →
30.11.0002, `1.1.26` → year 0026, no error `[C]`. After removing columns re-letter the cells contiguously — a header with
skipped letters misread the next column `[C]` (`MYBPM-IMPORTS.md` §19.6).

### The import and export dialogs in the UI `[C]`

- **Where**: the registry's ⋮ at the bottom right → «Импорт из .xlsx» / «Экспорт в .xlsx». The toolbar's download
  icon (rows ticked, §6c) opens the same export dialog for the ticked rows only.
- **«Импорт данных»** (opening it asks `has-rights` `{type:"CREATE", boiPageType:"LIST"}`): «Скачать шаблон» link at
  the top right · «Файл» · «Выберите файл» · ЗАГРУЗИТЬ · ОТМЕНИТЬ. Choosing a file only shows its name; ЗАГРУЗИТЬ
  runs rows 2–4 of the table above.
- **«Скачать шаблон»** → a field chooser: search, every field of the BO except the system ones (`STATIC_TEXT`,
  `CO`, nested tables included), each ticked row numbered; a new tick takes the next number, and the template's
  columns follow those numbers. СКАЧАТЬ = `download-template` with the JSON-array form; the chooser stays open
  after it. **The ticks are remembered per person per (BO, menu item)** — every close of the chooser posts
  `v2/transfer-filter/save-person-filter` B `{id, companyId, boId, actual, fieldIds}`, the next opening reads
  `v2/transfer-filter/load-from-person-filter` P `{boId, menuItemId}` — **and the export chooser shares that
  list**. So the pre-ticks are what this person ticked last, not the registry columns, and the remembered order
  can come back different from the ticking order: check the numbers before СКАЧАТЬ. The file is
  `Шаблон+<BO name>+<yyyy-MM-dd>+<HH:mm>+(<TZ>).xlsx`: header row only, bold, row 1 frozen, no data validation.
- **The act** replaces the dialog's body: the file's header and rows, an error row starting with ⚠ — HOVER it to
  read «Ошибка» + the error text; footer «Количество записей · Новые · Ошибок · Обновлений», «Скачать файл с
  ошибками», ПРИМЕНИТЬ, ОТМЕНИТЬ; no ×. **Only the first 10 rows ever show** — the table pages on scroll, but ten
  rows fit its box, so nothing scrolls: read the rest from `load-bo-import-table` with a larger `offset`, or from
  the error file.
- **ПРИМЕНИТЬ** → `apply-imported`, `watch-import-finished` every 3.5 s until `true`, a «data was imported
  successfully» popup, `imported-ok`, the dialog closes — and **the registry page reloads itself two seconds later**.
  The error rows are skipped, the valid ones written. **ОТМЕНИТЬ** on the act → `cancel-imported`, the dialog closes,
  nothing written; before ЗАГРУЗИТЬ it only closes.
- **«Скачать файл с ошибками»** = `download-errors` → `Ошибки+при+загрузке+бизнес-объекта+<BO name>+….xlsx`: columns
  «Строка в файле | Код ошибки | Класс ошибки | Сообщение об ошибке» (the Excel row number, e.g. `NotFoundOptionLabel`
  with its message), then «Кем загружен» / «Когда загружен». It is filled only BEFORE ПРИМЕНИТЬ (row 6 above).
- **«Экспорт в .xlsx»**: search · «Учитывать настроенный фильтр» (ticked by default = the registry's current search,
  conditions and column ordering go into `export-bracket-bo`; unticked = the whole BO) · «Внутренний айди» (off,
  `needBoiId`) · the field list (the shared remembered ticks) · ЭКСПОРТ / ОТМЕНИТЬ → `export-bracket-bo`, then
  `is-bo-export-file-ready` polled and `load-bo-export-file` (R7 step 6).

### 6a. Creating a record WITHOUT the UI — the draft cycle `[C]`

Controller **`v2/business-object-instance`** (the client's
own `v1/...` prefix is a 404 on the live stand — the same trap as `ensure-index`), four calls:

| # | call | params | body |
|---|---|---|---|
| 1 | `create-draft` | `{}` | `{}` → a bare `"<draftId>"` string |
| 2 | `v2/create-boi` | `{draftId, boId}` | `{}` → a bare `"<boiId>"` string |
| 3 | `v2/save-boi-value` | `{}` | the DTO below → `[]` |
| 4 | `apply-and-remove-draft` | `{draftId, boProcessId:null, isAutoSave:false}` | `{}` → empty 200 |

The value DTO (the client's class `M`, built by `M.of(draftId, boId, boiId, isDev)` +
`addValue(fieldId, value, saveType)`):

```json
{"draftId":…, "boId":…, "boInstanceId":…, "newIsDev":false, "setNewIsDev":false,
 "values":[{"fieldId":…, "value":"…", "saveType":null}]}
```

- **Editing an EXISTING record** the same way `[C]`: `create-draft` → `v2/save-boi-value` with the record's own id as
  `boInstanceId` (no `create-boi`) → `apply-and-remove-draft`. A `BO` value is `["<boiId>", …]`, a `CO` value
  `["<source BO id>-<boiId>", …]` (§6b table); both stored this way, and no script runs. **Not for
  removing from an M:N field** (two `TABLE` fields linked to each other): the removed record's whole back
  field is emptied, its other links included (§5h «Reference fields») `[C]`.
- **Reading an existing record** without a hook `[C]`: a bare `create-draft` (step 1), then
  `v2/instance-field-form/load-field-data` P `{boId, boiId, draftId}` → the `storedValue` of every field OUTSIDE the tabs,
  `BO` and `CO` ids included (`"[\"<boiId>\", …]"`), which `v2/load-boi-values` answers `""`; the fields of a
  `TAB_GROUP` tab come only from `v2/instance-field-form/load-field-data-tab` P `{boId, boiId, draftId, tabId}`, one
  call per tab, same shape `[C]`;
  `remove-draft` P `{draftId}` → `null` drops it (a later read of it: `NoBoInstanceDraftWithId`). No script runs
  — unlike the form cycle's «open EXISTING», which fires «Открытие». A `DATE` read this way may differ by hours
  from the same record's `load-boi-values` value `[I]` — compare dates by `load-boi-values`.
- **A `DATE` value** is the ISO instant as a JSON string (`value: "\"2026-09-30T22:00:00.000Z\""`), and
  **`value: null` or `""` clears it** `[C]` — the only way to empty a date without the card, since no xlsx cell does
  (`MYBPM-IMPORTS.md` §19.6).
- `addValueId(fieldId, valueId)` is the client's reference/dropdown variant: `value:""` plus `valueId`.
  **It does NOT store a `DROPDOWN_SINGLE`**: the call answers `[]` and the record's dropdown stays empty
  `[C]`. Set a dropdown through the form cycle instead (§6b `save-field-value` with the bare option id as
  `value`) `[C]`; whether `save-boi-value` takes the bare option id in `value` is `[U]`.
- Related in the same controller, all in the PARAMS half `[C]`: `copy-bo-instance {boId, boiId}` → the bare id of
  a copy that is STORED at once (same state and values, the same file ids), `delete-bo-instance` and
  `archive-bo-instance` `{businessObjectId, boInstanceIds:[…]}` → `true`, `restore-bo-instance {businessObjectId,
  boInstanceId:[…]}` — an ARRAY under the singular name, from ARCHIVED or REMOVED back to its state before
  (`load-restore-conflict-fields` with the same params is what the UI asks first), `unzip-bo-instance
  {businessObjectId, boInstanceId}` (the kanban views' un-archive `[I]`); the UI of each is §6c. Also there:
  `is-field-value-unique {boId,boiId,fieldId,value}`, `load-boi-id-by-unique-field
  {boId,fieldCode,fieldValue}` (body, not params; both
  `v2/business-object-instance/load-boi-id-by-unique-field` and `…/v2/load-boi-id-by-unique-field` answer 404 —
  find a record by its code with `load-bo-instance-bracket-table` instead, whose `records[].values[]` carry
  `fieldCode`, `value` and `displayValue` `[C]`), `v2/load-boi-values`.
- The *form* controllers are a different family:
  `v2/instance-form-create-draft/create-draft` demands a `boiId` (it is the EDIT draft),
  `…/create-draft-with-boi` wants a real minted `draftId` and a `BoiState`
  (`ALL|ARCHIVED|REMOVED|OFFLINE|DEV`), and `v2/instance-form/validate-apply-remove-draft` is its apply.
  Use the four calls above instead **when you want NO scripts to run** — see §6b.
  **Neither cycle can save a BO that has a CAPTCHA widget**: both answer `CaptchaNotVerified` (§5i «The
  CAPTCHA widget») `[C]`.
  They also skip the field RULES the form cycle enforces — `textCase`, `maxLength` (§5h «Поведение») — and
  hand out no counter number `[C]`.

### 6b. The FORM cycle — the one that runs the BO's scripts `[C]`

**The §6a cycle runs no Block IDE script at all, and neither does an xlsx import (R7) of a new record** `[C]`. The hooks run inside
the FORM controllers, which is what the UI's own dialog calls. Every hook runs server-side; the answers carry the script's field writes back as
`fieldFormCommands[{commandType:"UPDATE_STORED_VALUE_FIELD", fieldId, storedValue}]`.

| step | call | params / body | hooks that run |
|---|---|---|---|
| open NEW | `v2/instance-form-create-draft/create-draft-with-boi` | P `{boId, boiState:"ALL", isReadMode:false}` B `{}` → `{draftId, boiId}` | «Открытие» |
| open EXISTING | `v2/instance-form-create-draft/create-draft` | P `{boId, boiId, draftId:null}` B `{}` → bare `"<draftId>"` | «Открытие» |
| change a field | `v2/instance-field-form/save-field-value` | B `{draftId, boId, boInstanceId, values:[{fieldId, value}]}` | «Изменение поля» of that field |
| save | `v2/instance-form/validate-apply-remove-draft` | P `{draftId}` → `formCommands:[CLOSE_DIALOG_SAVE]`; **no `CLOSE_DIALOG_SAVE` = NOT saved** — e.g. an empty required field answered only `[CAN_ENABLE_CANCEL_BUTTON]`, no error command, record unchanged `[C]` | NEW: «Добавление новой записи» then «Сохранение»; EXISTING: «Сохранение» only |
| close without saving | `v2/instance-form/remove-draft` | P `{draftId}` → `formCommands:[CLOSE_DIALOG_CANCEL]` | EXISTING: «Закрытие»; NEW: nothing is created. **A NEW record is cancelled with `v2/business-object-instance/v2/delete-boi` P `{draftId, boiId}` FIRST, then `remove-draft`** — what the UI sends `[C]`; a bare `remove-draft` of a new draft on a BO with a «Закрытие» script answers `RuntimeException … No boi with id` and the draft stays readable (the pair afterwards removes it). A «Закрытие» hook wired by an archive but with no body adds `SHOW_NOTIFICATION` ERROR «Скрипт на закрытие не отработал.» even on a NEW record `[C]` — harmless, the draft is gone |
| read the draft | `v2/instance-field-form/load-field-data` | P `{boId, boiId, draftId}` → `[{fieldId, storedValue, …}]` of the fields OUTSIDE tabs; a tab's fields: `load-field-data-tab` P `{boId, boiId, draftId, tabId}` `[C]` | — |
| read the record | `v2/business-object-instance/v2/load-boi-values` | **B** `{businessObjectId, boInstanceId, draftId:null, tabId:null}` (in P it answers `NoBoWithId … boId = <NULL>`). **`tabId:null` returns only the fields OUTSIDE tabs**; the fields of a `TAB_GROUP` tab come back only with that tab's id in `tabId` `[C]` | — |

Order on a new record: открытие → поле … → создание → сохранение. Field ids and codes:
`v2/instance-form/load-field-structure` P `{boId, boiId, draftId}`. The full semantics (what is kept, what is
discarded) is `MYBPM-IMPORTS.md` §15 «When each hook runs»; the facts that bite:

- **«Закрытие» does not run after a save** — only on `remove-draft` of an existing record — and what it
  writes is **stored in the record**, while every edit of the discarded draft (the «Открытие» write of
  that same session included) is thrown away.
- **«Изменение поля» runs on EVERY `save-field-value` call** — the same value again, and a value the
  server then refuses to store, both fired it.
- `boiState:"DEV"` opens a TEST record: those run the BO's TEST script version, ordinary ones the WORK
  version (§5g «Wiring scripts onto a BO headlessly»).
- **A script vetoes a save with a field error** `[C]`: `поле.#Добавить ошибку(<мультиязычный текст>)` in a hook
  makes the answer carry `fieldFormCommands` `SHOW_FIELD_ERROR` (`fieldId`, `errorMessage`), `formCommands`
  `ALERT_SAVE_BUTTON_NOTIFICATION` and `notValid:true`; `validate-apply-remove-draft` then answers no
  `CLOSE_DIALOG_SAVE` until a script runs `#Удалить ошибку`. Meta assigns from a script (`#Только для чтения`,
  `#Обязателен`, `#Видимость`) arrive as `fieldFormCommandsSometimes` `READONLY` / `REQUIRED` / `HIDE_FIELD` with
  `commandB` — client-side only: `save-field-value` into a script-read-only field is still stored
  (`MYBPM-IMPORTS.md` §12a «Meta assign and field errors at run time»). The acts, all on the FIELD reference
  (hop 1): `F-Readonly-K-DYN-R-M-S-boi_fields` / `F-Required-K-DYN-R-M-S-boi_fields` /
  `F-Shown-K-DYN-R-M-S-boi_fields` (assignable Bool), `F-addError-K-FIX-T-BoiFieldRefCode` (arg
  `scriptMultiLangText`) and `F-removeError-K-FIX-T-BoiFieldRefCode`. The error text is a built-in object:
  `Пусть #текст ошибки# = Создать мультиязычный текст` (`JavaObjectFactories`
  `BEAN_METHOD-ScriptMultiLangTextFactory-newMultiLangText`), then `#текст ошибки#.Добавить(text, RUS)`
  (`F-addText-K-FIX-T-ScriptMultiLangText`, args `text`, `lang` = Enum `MybpmLang` `RUS`); both statements and
  `#Добавить ошибку` itself are `BlockAssign`s with no `rightExprId` (§5g «The script language»).
- `OPEN_COUNT` stayed `0` on a record opened only through these calls (the UI's records counted up) `[I]`.

**The `value` of `save-field-value`, per type** — what the client's field classes send; `[C]` = stored and read back:

| type | `value` | |
|---|---|---|
| `INPUT_TEXT` `INPUT_PHONE` `INPUT_EMAIL` `TEXTAREA` `LINK` | the plain string (`TEXTAREA` = its HTML — any HTML fragment may be sent instead of plain text, §8) | `[C]` |
| `INPUT_NUMBER` | `"42"` | `[C]` |
| `CHECKBOX` | `"true"` / `"false"` | `[C]` |
| `DATE` `FULL_DATE` `TIME` `YEAR` `YEAR_AND_MONTH` | `JSON.stringify(<Date>)` = an ISO instant INSIDE quotes: `"\"2026-09-24T10:30:00.000Z\""`, stored as sent. A pick on the card sends the picked unit with the rest taken from now: a `DATE` the day at the current time, a `YEAR_AND_MONTH` the month at today's day (cut to the month's last day) and time, a `YEAR` the year at today's month, day and time; a new pick in a filled field changes only that unit of the old value | `[C]` |
| `PERIOD` `PERIOD_TIME` | `{"startDate":"<ISO>","endDate":"<ISO>"}`; `PERIOD_TIME` reads back with both ends as epoch milliseconds; `"{}"` clears it | `[C]` |
| `DROPDOWN_SINGLE` `RADIO_BUTTON_GROUP` | the option id, bare. A dictionary dropdown (`optionSource:"FROM_BO"`): send the dictionary record's CODE — it is stored as that record's id and the card shows it; the bare record id is stored too, but the card shows the field empty | `[C]` |
| `BO` | a JSON array of record ids `["<boiId>"]` | `[C]` |
| `CO` | a JSON array of `"<source BO id>-<boiId>"` — rows of DIFFERENT sources in one array, the whole set in one call, no `saveType` needed (bare ids → `IllegalStoredValue … Value_CO`); the UI sends all rows ticked in its picker in one call with `saveType:"ADD"`, a removed row with `saveType:"REMOVE"`. **`load-boi-values` answers `value:""` for a `CO` field even when it holds rows** — read it back from `load-field-data` of an existing-record draft, then `remove-draft` | `[C]` fires the script |
| `QUESTIONNAIRE` | `[{"rowId":"…","columnId":"…"}]` | `[C]` |
| `GEO_POINT` | `{"lat":43.238,"lon":76.945}` | `[C]` |
| `INPUT_TEXT_LANG` `TEXTAREA_LANG` `STATIC_TEXT` | `{"RUS":"…"}` (stored with all four languages; for `TEXTAREA_LANG` / `STATIC_TEXT` each language may be HTML, §8) | `[C]` |
| `TAB_GROUP` | `""` | `[C]` fires the script |
| `FILE_UPLOAD` | a JSON array of file ids `["<fileId>"]`; the UI first uploads with `POST /web/v2/file/upload?param=draftId:<draftId>-boId:<boId>-boiId:<boiId>-fieldId:<fieldId>` — ONE query parameter `param`, the parts joined by `-` (multipart `file`, `token` header → the 24-hex fileId as a JSON string), then `file-meta-info-list` `B {fileIds}` → `[{fileId, fileName, mimeType, createdAt}]`, then the WHOLE id list; an upload without the query parameter works the same | `[C]` fires the script |
| `CHECKLIST` | the whole item list as JSON text: `[{"label":"Пункт 1","checked":true},…]` (also on a field whose constructor list is empty) | `[C]` fires the script |
| `PROGRESS_BAR` | a MAP `{"<step code>":"GREEN"}` (`RED GREEN YELLOW BLUE ORANGE PURPLE`); it reads back as `[{stepCode, color}]`, and THAT array, `["<stepId>"]` or `"[]"` sent as a value break the draft (trap 50) — §5h «Per-type settings»; the registry column shows a stored bar empty | `[C]` |

**The server does not validate the value** — a wrong shape (`"10:30"` for `TIME`, an array for `PERIOD`)
is stored as is; most shapes still read back, but see trap 50.

### 6c. The registry and the record card in the UI `[C]`

The registry: sidebar «Бизнес» → the group → the BO (`/business-objects/viewing-list/bo/<boId>/list-view?…`), or a
menu item. It reads with `load-bo-instance-bracket-table` + `load-bo-instance-count` (§7 «How the registry and the
kanban sort»).

**Header row**: «<BO name>» · ⊕ «Добавить» · tabs В работе / Архивные / Удаленные / Тестовые (`state` `ALL` /
`ARCHIVED` / `REMOVED` / `DEV`) · the counter · «Фильтр ▲/▼» · the view chooser («Список», «Канбан по полю: …», §7,
§5l). **Second row**: «Поиск» (× clears it) · a funnel-plus that adds a condition · the conditions · at the far right a
red funnel-x that removes every condition. «Фильтр ▲/▼» only collapses and expands the second row.

- **Search**: every pause in typing re-reads the registry with `search:"<text>"` in the body.
- **Conditions**: the funnel-plus → «Какой элемент хотите найти?» = a search box and EVERY field of the BO, registry
  column or not, system fields included. A pick adds a chip «<label>: Выберите»; «Выберите» (or the chip's ⋮) opens
  the value chooser of that type (a dropdown = a radio list with a search, a number = «От» / «До»). **A change applies
  AT ONCE** — no apply button: the body gets one bracket per condition, `{id, parentId:"", parentTreeIds:[],
  connectionType:"AND", notType:"DEFAULT", dynamicFilters:[{fieldId, label, type, value:"<optionId>", numberFrom,
  numberTo, boiIds, isCurrentUser, isEmptyValue, …}], nativeFilters:[], brackets:[]}` (the shape of §4 «Record
  filters»). The broken-link icon left of a condition toggles «не» (`notType:"NOT"`); the «И» between two conditions
  toggles «ИЛИ» = `connectionType:"OR"` on the EARLIER bracket — the server reads the connector from the earlier
  bracket, an `OR` on the later one acts as AND.
- **Any NOT bracket turns every ИЛИ into И on the server** while the UI still shows «ИЛИ» (`NOT A ИЛИ B` returns
  `NOT A AND B`). Trap 78.
- **A number range needs both ends**: an untouched «До» is `0` and IS a bound — «От 200» alone finds nothing.
- **A column header** cycles ASC → DESC → off (`ordering {archetype, fieldId, state}`).
- **Search, conditions and column ordering are remembered per person per (BO, menu item)**:
  `v2/bracket-filter/save-person-search` P `{search, boId, menuItemId}`, `save-person-filter` P `{menuItemId}` B
  `{boId, type:"PERSON", brackets}`, `save-person-ordering` P `{boId, menuItemId}` B = the ordering; the next opening
  (navigation or F5) arrives searched, filtered and sorted so. Before reading a registry as «everything», clear the
  search and press the red funnel-x.
- **Counter** = «<ticked> / <rows loaded> из <filteredCount>» («3 из 3» with nothing ticked) — the count after the
  filter; the BO's total is not shown.

**Row actions.** Ticking rows shows icons right of «Добавить»; hovering a row shows its own icons at its right end. No
tooltips. Every action asks `has-rights` P `{businessObjectId, boInstanceId, type:"EDIT"|"ARCHIVE"|"DELETE",
boiPageType:"LIST"}` first.

| tab | toolbar, rows ticked | row hover |
|---|---|---|
| В работе | duplicate (one row ticked only) · ⇄ mass change · archive · delete · download | duplicate · archive · delete |
| Архивные (no «Добавить») | restore · delete | — |
| Удаленные | restore · archive — **no permanent delete in the UI** | — |
| Тестовые | delete | duplicate · delete |

- **Duplicate** → `copy-bo-instance` P `{boId, boiId}` → **the copy is stored at once** (same values; a `FILE_UPLOAD`
  points at the SAME files), then its card opens in EDIT — closing it with × keeps the copy. No confirm.
- **Archive** → «Архивирование экземпляра … Продолжить?» ДА / НЕТ → `archive-bo-instance` P `{businessObjectId,
  boInstanceIds:[…]}`. From «Удаленные» it moves a deleted record to ARCHIVED.
- **Delete** → «Удаление экземпляра …» ДА / НЕТ → `delete-bo-instance` (same params, trap 46). A process record's
  run goes no further: a standing Timer fires and its step stays `WAITING` for good (trap 107).
- **Restore** → `load-restore-conflict-fields` → «Восстановление экземпляра … Продолжить?» → `restore-bo-instance` P
  `{businessObjectId, boInstanceId:[id]}` (§6a).
- **A deleted TEST record is listed nowhere** — its state is REMOVED, yet neither «Удаленные» nor «Тестовые» shows
  it; only `restore-bo-instance` brings it back (as a test record). Trap 79.
- **Download** = «Экспорт в .xlsx» for the ticked rows (§6 «The import and export dialogs in the UI»).
- **The card's own ⋮** (bottom bar of an open record) → Дублировать / Архивировать / Удалить — the same calls;
  Дублировать opens the copy's card on top.

**Mass change (⇄)** → dialog «<BO name>. Изменение параметров» · «Параметры для изменения: Выберите» → a checkbox per
OWN field of the BO, no system fields (`TAB_GROUP` and unique fields are left out `[I]`) → every ticked field gets a
value editor below → «Сохранить» → `POST v2/boi-update-list/mass-change-instances` B `{boId, boiIds:[…],
values:[{fieldId, storedValue}]}` (`storedValue` in the §6b `value` shapes: a dropdown's option id, a number `"777"`)
→ a `processId`; poll `v2/process-indicator/load-state` P `{processId}` → `{startedAt, finishedAt, percentage,
currentCount, totalCount, phases:{main:{errors}}, error}` until `percentage` is 100. Whether it runs the BO's scripts
is `[U]`.

**A test record**: «Тестовые» → «Добавить» → `create-draft-with-boi` P `{boId, boiState:"DEV", isReadMode:false}`; the
card is titled «<BO name> (Запись тестовая)»; it runs the TEST script version (§6b).

**The record card** — what holds for every field:
- A **«Поиск поля»** box at the top right finds a field on the card (`load-search-form-data` per keystroke).
- A text field is sent on BLUR, not per keystroke; `INPUT_TEXT_LANG` and a checklist item's label are sent after a
  pause in typing.
- An unchanged card shows no СОХРАНИТЬ. × with unsaved changes → «Несохранённые данные … Закрыть» Да / Нет (Да =
  `remove-draft`; a NEW card is dropped with `delete-boi` first, §6b). An empty required field → СОХРАНИТЬ answers
  «Внимание / Карточка не соответствует требованиям: 1. Обязательные поля не заполнены».

Per type (the `value` shapes are the §6b table):

| type | on the card | what it sends |
|---|---|---|
| `DATE` | a date picker: year · month · day grid · «Сегодня» — no clear button | **clear = the × that shows at the input's right end only while the mouse is over the field** → `value:""`; erasing the text and leaving brings the old date back |
| `PERIOD` | «Начальная дата» / «Конечная дата», a two-month panel | the first day click stores `{"startDate":…}` ALONE at once, the second adds `endDate`; each ISO = the picked day at the current local time of day, in UTC — its UTC date can be the day before. × on hover → `"{}"` |
| `TIME` | «HH:mm», hour and minute columns, «Сейчас» · «ОК» | only «ОК» sends: today's date at that local time, in UTC |
| `INPUT_TEXT_LANG` | one input | `{"<current interface language>":"<text>"}`; a globe with a value per language shows only while the input is focused and only when the company has more than one language `[I]` |
| dictionary `DROPDOWN_SINGLE` | «Выберите» → search + radio list | the dictionary record's CODE; the chip's ⋮ reopens the chooser; its × → `values:[{fieldId}]` with no `value` key = cleared |
| `RADIO_BUTTON_GROUP` | a radio per option | the option id; never cleared from the card |
| `BO` SINGLE | «Выберите» → picker «<referenced BO>»: «Добавить» · search · filter · a radio table of the referenced BO's registry columns (hover → an eye = view the record) · ВЫБРАТЬ / ОТМЕНИТЬ | a tick picks AND closes: `saveType:"REMOVE"` of the old one, then `"ADD"` of the new; chip × → REMOVE. **The chip's ⋮ opens the picker with nothing ticked, and ВЫБРАТЬ then CLEARS the field** (`"[]"` ADD). Trap 80 |
| `BO` TABLE | «⊕ Добавить» → the same picker with checkboxes | ВЫБРАТЬ → one ADD of the ticked ids; a row's minus (on hover) → «Удаление элемента» ДА / НЕТ → REMOVE — the link only, the record stays; a row click opens the linked record on top (`v2/instance-form-create-draft/create-draft-from-field` P `{boId:<referenced BO>, boiId, parentDraftId, parentFieldId}` → a draftId) |
| `CO` | «⊕ Добавить» → one picker over the rows of ALL sources (a column per CO attribute; rows already in the field are not listed; «Загрузить еще») | Выбрать → ONE ADD of every ticked `"<source BO id>-<boiId>"`; minus → REMOVE; the picker's «Добавить» first asks WHICH source |
| «Добавить» in a picker | — | `has-rights` CREATE on the referenced BO → `check-boi-draft-exists {parentDraftId}` → `create-draft-with-boi-from-field` P `{boId:<referenced BO>, parentDraftId, parentFieldId}` → `{draftId, boiId}`: a new card of that BO opens on top, and its СОХРАНИТЬ creates the record AND adds it to the field |
| `CHECKLIST` | «⊕ Добавить» | a new empty item at once; label typing, Enter (= the next item), tick and trash (no confirm) each send the whole list. Items set in the constructor are the default of NEW records only (§5h «Per-type settings») |
| `QUESTIONNAIRE` | row and column labels read-only, a radio per cell | one cell per row; no untick |
| `PROGRESS_BAR` | the steps, display-only | nothing — a script or the API writes it |
| `GEO_POINT` | lat and lon number inputs + a map icon | each input on blur (lat alone first); the map icon → a Leaflet map whose tiles come from `tile.openstreetmap.org` (the browser must reach that host); a click moves the marker, ВЫБРАТЬ sends both |
| `FILE_UPLOAD` | «Прикрепите файл» over a hidden `input[type=file] multiple`; a row = icon · name · date · trash | the upload of §6b, then the whole id list. A click on the name, by mime type: image → viewer; docx/doc/xlsx/xls/pptx/ppt/pdf → document viewer (it may store a new file id into the field); audio → player; anything else → download = `GET /web/v2/file/download/<fileId>` with the `token` header. Trash → the rest of the list, no confirm; the file stays on the server. Tile mode (§5i): a download icon per tile and a «+» tile that also takes a paste |
| `TEXTAREA` | the summernote editor | §8 «Typing HTML into the card» |

CHAT and PEOPLE tabs of the card: §5k. Kanban drag: §7, R9 step 4.

### Files and templates

- A registry export is named `<BO name>+YYYY-MM-DD+HH_MM+(ALMT).xlsx` (spaces become `+`) and doubles as
  the import template; an empty template is `Шаблон+<BO name>+….xlsx`.
- **Template columns follow the BO at export time** — after adding a field take a FRESH template. **The
  column layout moves between exports**: never index by fixed columns, always resolve by the
  (row-1 block, row-2 field) pair. `[C]`
- A simple dictionary's template has only «Код» / «Значение». `[C]`
- An empty template's data row may already carry platform defaults («Нет» in checkboxes, `0` in a number,
  a default reference split over its sub-columns).

### The file format itself → `MYBPM-IMPORTS.md` Part III

Everything about the CONTENTS of the xlsx — the sheet format, how a cell resolves to a record, the
SINGLE↔TABLE defect, merge/idempotency, the destructive unknowns and the importer's internals — moved to
`MYBPM-IMPORTS.md` **Part III** (§0X is a self-contained cookbook «build me a file for this BO», §19 the
evidence). This document keeps the transport: the routes above, the registry's ⋮ dialogs and the templates.


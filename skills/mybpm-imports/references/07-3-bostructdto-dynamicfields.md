## 3. `BoStructDto` and `dynamicFields`

- **`dynamicFields` is an OBJECT keyed by field code, not an array.** Iterating it as an array throws
  `{} is not iterable` — use `Object.entries` / `.items()`. `[C]`
- Per field: `code`, `label.rus`, `type`, `isRequired`, `isUnique`, `removeType`, `tabCodePath`, plus
  per-type keys (`staticValue` for STATIC_TEXT, `fieldOptionsStruct` for DROPDOWN_SINGLE,
  `tableColOrderIndex`, …). **Labels can carry leading spaces — always strip.** `[C]`
- **Field-code collision suffix:** a code may carry a random **14-char** tail, e.g.
  `issuance_dateAew5UkKutBKvPg`. That is the real code and generated constants must reproduce it.
  Origin `[I]`: the constructor appends it when a typed code collides. Renaming the code afterwards works
  `[C]`; code generated from an older export keeps the stale code.
- `removeType: STRIKETHROUGH` sits on **all** fields — it is **not** a
  "deleted" flag. `[C]`
- `isRequired` is false on every UI-built field except the ones the user ticked. `[C]`

### Field types — the whole enum `[C]`

`fieldType` has exactly these values; the ones marked ✗ are client-side only and
`generate-business-form-field` answers `400 Failed to convert 'fieldType'` for them:

`INPUT_TEXT` `INPUT_PHONE` `INPUT_EMAIL` `INPUT_NUMBER` `TEXTAREA` `TIME` `FULL_DATE` `YEAR_AND_MONTH`
`YEAR` `DATE` `PERIOD` `PERIOD_TIME` `CHECKBOX` `DROPDOWN_SINGLE` `FILE_UPLOAD` `CHECKLIST`
`RADIO_BUTTON_GROUP` `QUESTIONNAIRE` `BO` `CO` `TAB_GROUP` `GEO_POINT` `PROGRESS_BAR` `INPUT_TEXT_LANG`
`TEXTAREA_LANG` `LINK` `STATIC_TEXT` — plus ✗`BUTTON` ✗`RANGE` ✗`MULTIPLE` ✗`SINGLE` ✗`INPUT`.

| UI name | export `type` | note |
|---|---|---|
| Текстовое поле | `INPUT_TEXT` | |
| Текстовый блок | `TEXTAREA` | the value may be HTML (§0.5 «HTML instead of plain text») |
| **Текст** | `STATIC_TEXT` | static HTML in `staticValue.rus`, a section heading — *not* a text input; a script may still write a per-record HTML value (§0.5) |
| Число | `INPUT_NUMBER` | |
| Чекбокс | `CHECKBOX` | not «Логический» |
| Дата | `DATE` | |
| Дата и время | `FULL_DATE` | no `defaultValue` `[C]`; the client's palette constant is `FULL_DATE`, never `DATE_TIME` |
| Время | `TIME` | |
| Период / Период со временем | `PERIOD` / `PERIOD_TIME` | **«Период» is a field type, not a dictionary** |
| Год / Год и месяц | `YEAR` / `YEAR_AND_MONTH` | |
| Выпадающий список | `DROPDOWN_SINGLE` | `optionSource` FROM_BO (dictionary) or FROM_FIELD (local list) |
| Единичный выбор | `RADIO_BUTTON_GROUP` | a LOCAL `fieldOptionsStruct` only (no dictionary); renders as radio buttons, read in scripts through `.#Значение` (§12) |
| Чек лист | `CHECKLIST` | items = the field's `defaultValue` (a JSON string `[{label,checked}]`), exported and imported `[C]` (§0.5) |
| Опросник | `QUESTIONNAIRE` | `questionnaires` = columns + rows in one map |
| Прогресс-бар | `PROGRESS_BAR` | `progressSteps`; sits in the «Виджеты» palette section but is a normal field |
| Вкладки | `TAB_GROUP` | `fieldTabs`; also from the «Виджеты» section |
| Карта | `GEO_POINT` | excluded from filters and from a BO-reference's column list by the client; the platform's own map (Google, platform team), so a Yandex Maps key is not used — `MYBPM-UI-API.md` §5i |
| Ссылка | `LINK` | URLs — not a text field |
| Загрузка файла | `FILE_UPLOAD` | `params.viewType` SINGLE / MULTIPLE / TILE, `params.contentType` ALL / FOR_CAMERA / IMAGE / DOCUMENT (mobile app only, §0.5) |
| Мультиязычное текстовое поле | `INPUT_TEXT_LANG` | scripts read it through `.RUS` |
| Мультиязычный текстовый блок | `TEXTAREA_LANG` | the value may be HTML, per language |
| Вложенный объект, Пользователь | `BO` | **not** `BUSINESS_OBJECT` |
| Составной объект | `CO` | points at a `BO_COMPOSITE` |
| Email / Телефон | `INPUT_EMAIL` / `INPUT_PHONE` | |

`USER_DROPDOWN_MULTI`, `CHECKBOX_GROUP` and `BUSINESS_OBJECT` are NOT members of the enum. They are only
i18n keys left over in the translation dictionary (`form_field_type_user_dropdown_multi` = «Пользователь/сотрудник»,
`form_field_type_checkbox_group` = «Чек лист», `form_field_type_business_object` = «Бизнес объект»).

### The three archetypes `[C]`

`boFieldArchetype` (constructor DTO) / `archetype` (archive) tells the three families apart, and each one
has its own generator and its own place in the archive:

| archetype | what it is | constructor endpoint | in the archive |
|---|---|---|---|
| `DYNAMIC` | an ordinary field | `generate-business-form-field {boId, fieldType, fieldBoId?}` | `dynamicFields`, keyed by code |
| `NATIVE` | a system field | `generate-business-form-field-by-native {nativeType}` | `nativeFields`, keyed by the native type (§0.12) |
| `WIDGET` | a widget | `generate-business-form-widget {widgetType}` | one of six widget maps, keyed by code (§0.13) |

A widget DTO carries `widgetType` and a **null** `type`; a native one carries `nativeFieldType` plus the
`type` the platform fixed for it. The client resolves a form element as
`nativeFieldType ?? widgetType ?? fieldType`.

### Field flags

`isUnique`, `isRequired`, `isReadonly` (**never required + readonly together** — the record cannot be
saved), `isSystem`, `tableColToShow` (shown as a registry column), `tableColOrderIndex` (**not** an
export switch), `removeType`, `hideLabel`, `chosenAccessRight` (individual rights set),
`isKindAddForSelect`, `isHeightDynamic` (tables), `tableWidth` (registry column width in px). **Inside a nested
table `boRefStruct.fieldRefs.<code>.tableWidth` is a PERCENT of the table's width** `[C]`: the shown columns
without one share what is left, (100 − sum) / their number; at a sum ≥ 100 they get no width and squeeze to their
content — keep the sum under 100 or set none; a hidden column (`toShow: false`) counts nowhere. **`tableWidth` travels** `[C]`: an export carries it only
on a field that has a width, an import writes the line's value onto a new BO and over the stand's width of an
existing one, and a field line WITHOUT the key clears the stand's width to `null` — keep the key from the export
when an amendment should not reset the column widths. A SCALAR field's default value (`defaultValue` / `defaultValueMap` on a text, number, date or
checkbox field) is not known to travel yet `[U]` — §18; the list default and the `CHECKLIST` items are `[C]` (below, 0.5).

**Dates: `dateOnlyPast` / `dateOnlyFuture`** `[C]` — plain booleans on a `DATE`,
`FULL_DATE`, `PERIOD`, `PERIOD_TIME`, `YEAR` or `YEAR_AND_MONTH` field (not `TIME`). The key names what
is ALLOWED: `dateOnlyPast: true` = the constructor's «Будущие даты недоступны для выбора» (the picker offers
today and earlier), `dateOnlyFuture: true` = «Прошедшие даты недоступны для выбора» (today and later). Never
both `true` — the UI cannot produce it. Imported, exported and honoured by the record picker exactly like a
constructor-built field; today and the current month/year stay selectable. **Only the picker enforces it** —
the record API stores any date `[C]`; scripts and an xlsx import presumably too `[I]`. No xlsx cell can clear
a date (19.6 `[C]`). Generator: `--field "Срок:DATE!dateOnlyFuture=true"`.

**Six more gear flags** `[C]` — plain booleans on the field, imported, re-imported
(an existing BO code is updated in place) and exported exactly like the constructor's:

| key | the constructor's checkbox | on the record |
|---|---|---|
| `unacceptableValue: true` | «Не сохранять значение» | the value is never stored — the SERVER drops it too, so the field stays empty whatever writes it through the form cycle |
| `hideLabel: true` | «Убрать заголовок» | the input without its label |
| `needFreezeWhenScroll: true` | «Фиксировать при скроллинге» | the field sticks to the top of the card while it scrolls |
| `isClickable: false` (`BO`/`CO` only; the template's default is `true`) | «Не открывать запись» | clicking a linked record warns «Вы не можете открыть запись» instead of opening it |
| `needShowToCalendar` (date types; the template's default is `true`) | «Показывать в календаре» | `false` keeps that date field off the BO's calendar view |
| `needTrackStatus: true` | «Отслеживать статус» | ONLY together with the two companion fields below |

- **The calendar view itself is a BO-level switch**: `isCalendarEnabled: true` on the `BoStructDto`. The
  archive template has `false` (a BO made by the constructor or `create-bo` gets `true`), so an archive
  BO has no «Календарь» view until you set it. Generator: `--calendar`.
- **«Отслеживать статус» = three fields**, written BY CODE the way a stand export writes them:
  ```jsonc
  "Srok": { "type": "DATE", "needTrackStatus": true,
            "tabCodePath": {"tabGroupCode": "Srok_status", "tabCode": "Status_obekta"},
            "gridPosition": {"x": 0, "y": 0, "cols": 9, "rows": 3}, … },
  "Srok_status": { "type": "TAB_GROUP", "label": {}, "trackedFieldCode": "Srok", "tableColToShow": false,
            "fieldTabs": {"Status_obekta": {"label": {"rus": "Статус объекта"}, "orderIndex": 0, "code": "Status_obekta",
                          "chosenAccessRight": false, "isRight": false, "isDefault": false, "newId": "<16 chars>"}},
            "gridPosition": {"x": 0, "y": <where the date was>, "cols": 15, "rows": 4}, … },
  "Status_Srok": { "type": "DROPDOWN_SINGLE", "label": {"rus": "Статус"}, "trackedFieldCode": "Srok",
            "tabCodePath": {"tabGroupCode": "Srok_status", "tabCode": "Status_obekta"},
            "gridPosition": {"x": 9, "y": 0, "cols": 6, "rows": 3},
            "fieldOptionsStruct": {"optionSource": "FROM_FIELD", "dictionaryOptionSetting": {}, "options": {
              "PLANNED":  {"fieldOption": {"label": "Запланировано", "code": "Zaplanirovano", "orderIndex": 0, "color": "#0048ff", "hiddenInKanban": false}, "newOptionId": "PLANNED"},
              "OVERDUE":  {"fieldOption": {"label": "Просрочено",    "code": "Prosrocheno",   …}, "newOptionId": "OVERDUE"},
              "DONE":     {"fieldOption": {"label": "Выполнено",     "code": "Vypolneno",     …}, "newOptionId": "DONE"},
              "CANCELED": {"fieldOption": {"label": "Отменено",      "code": "Otmeneno",      …}, "newOptionId": "CANCELED"}}}, … }
  ```
  **The option ids must be exactly `PLANNED` / `OVERDUE` / `DONE` / `CANCELED`** — the record card sets the
  status by those ids and the calendar colours by them. **The id is the options map KEY**: a new BO takes the
  keys as its option ids even when `newOptionId` holds other values `[C]`, which is why a stand export — keys
  `PLANNED`…, random `newOptionId` — round-trips intact. The key differs from `fieldOption.code` here, the
  only place it does. A stand export shows the wrapper with its
  stand id as `code` (the constructor leaves the wrapper's code empty); any code works. Generator:
  `--field "Срок:DATE!track"` builds all three.
- **A nested `BO` field's table columns** are `boRefStruct.fieldRefs` keyed by the TARGET BO's field codes:
  `{"Strana": {"toShow": true, "orderIndex": 0}, "Gorod": {"toShow": true, "orderIndex": 1}}` (a stand export
  adds each column's `gridPosition`). With `fieldRefs: {}` the importer lists the target's fields with
  `toShow: false` and the table has no columns at all. Generator: `!show=Strana|Gorod`.

**«Поведение» and «Интеграция» of a field** `[C]` — plain keys on the field,
imported and exported exactly as the constructor writes them:

| key | types | the constructor's control | on the record |
|---|---|---|---|
| `textCase: "UPPER"` / `"LOWER"` (template `"NONE"`) | `INPUT_TEXT` | «Поведение» → «Только заглавные / строчные буквы» | a wrong-case value is NOT converted — the field shows «Недопустимый текстовый регистр» and the card will not save. Digits, spaces, punctuation pass; Cyrillic is checked too |
| `maxLength: <n>` (absent / `0` = no limit) | `INPUT_TEXT`, `INPUT_TEXT_LANG`, `INPUT_NUMBER` (≤ 21), `TEXTAREA`, `TEXTAREA_LANG` | «Поведение» → «Включить ограничение длины» + the number | the input stops at n characters; a longer value (a paste into a `TEXTAREA`, whose editor does not cut) shows «Достигнута максимальная длина символов» and the card will not save. For `INPUT_TEXT_LANG` the limit applies per language |
| `isSeparated: true` | `INPUT_NUMBER` | «Отображение» → «Делить на разряды» | `1234567` shows as `1 234 567` (the stored value stays `"1234567"`) |
| `params: {"enableSequence": "true"}` | `INPUT_NUMBER` | «Поведение» → «Счётчик» | a new record's field is pre-filled with the next number of a per-field counter (1, 2, …). **Every opened draft takes a number, saved or not**, so the numbers have gaps. The value stays editable |
| `params: {"url": "call/plugin/<name>"}` | `LINK` | «Поведение» → «URL» | only a value starting with `call/plugin/` does anything: clicking the link then calls the server plugin (`link/call-plugin`) instead of opening the field's value. Any other `url` is ignored — the link opens its own value `[C]` (the plugin call itself `[U]`) |
| `needLoadFromInTables: true` | every type with the gear | «Интеграция» (puzzle icon) → «Загружать из IN_таблиц» | database integration; no effect visible on a card `[U]` (needs the stand's IN tables) |
| `needUploadToOutTable: true` | same | «Выгружать в OUT_таблицу» | same `[U]` |
| `useAsKeyInMigration: true` | `INPUT_TEXT`, `INPUT_EMAIL`, `INPUT_PHONE` | «Ключевое поле в IN-миграции» | **at most ONE field per BO** — the constructor refuses a second one («Ключевое поле миграции уже преднастроено в поле …») `[C]`; the importer does not check it `[I]` |
| `inMigrationTimezoneMinutes: <n>` (template `0`) | `DATE`, `FULL_DATE`, `TIME`, `YEAR`, `YEAR_AND_MONTH` | «Временная зона IN миграции в минутах» | used by the IN migration `[U]` |

- **All `params` values are STRINGS on the stand** — `"enableSequence": "true"`, not `true`. The server
  turns a JSON `true` sent through the API into `"true"`, and an export writes the string; write the string.
- The case and length rules are checked by the **server's form cycle** (the one the card uses), so a
  script-free API write through `v2/business-object-instance` (`MYBPM-UI-API.md` §6a) stores a wrong-case or
  too-long value without a word `[C]`; an xlsx import presumably does too `[I]`.
- The constructor turns on the registry column when it sets `textCase`, `maxLength`, `isSeparated`,
  `needUploadToOutTable` or `useAsKeyInMigration` (`tableColToShow: true`); set it yourself if the
  registry should match.
- Generator: every key above goes through `!key=value` —
  `--field 'Код:INPUT_TEXT!textCase=UPPER,maxLength=5'`, `--field 'Номер:INPUT_NUMBER!params.enableSequence="true"'`.
  `FILE_UPLOAD`'s «Отображение» (`params.viewType`) and «Поведение для MP» (`params.contentType`) are in §0.5.

**Reference fields (`BO` / `CO`) — their settings in an archive** `[C]`. Every key sits on the
field in `dynamicFields`; the field links are by CODE:

| key in the archive | constructor control | import | on the record `[C]` |
|---|---|---|---|
| `viewType` `"TABLE"` / `"MULTIPLE"` / `"SINGLE"` / `"FIELDS"` | «Вид отображения» | `[C]` | table / chips / one chip / the record's fields as a form. A `SINGLE` field keeps only the FIRST id of a value it is given |
| `isKindAddForSelect: true` | «Только добавление» | `[C]` | «Добавить» creates a referenced record instead of picking one |
| `boRefStruct.linkedFieldCode: "<code>"` (NOT a top-level key) — the code of a field of the REFERENCED BO that points back | «Связь объектов» → «Заполнить поле» | `[C]`, also when the two BOs reference each other inside the same archive (any line order) | adding a record fills its back field with the owner record; removing it clears it. Two `TABLE` fields naming each other make an M:N link (§6 «M:N») — there adding appends to the back field, but removing is not mirrored cleanly. The export writes it on BOTH ends of the pair; one back field serves only ONE field (the constructor greys the others out: «Невозможно - уже существует связь с полем …») |
| `copyFromFieldCode: "<code>"` — another `BO` field of the same BO | «Логика отображения значения» → «Из другого поля» | `[C]` | the field gets a stored copy of that field's value on every save |
| `removeType` `"STRIKETHROUGH"` (template) / `"HIDE"` / `"DISCONNECT"` | «При удалении объектов» | `[C]` | a deleted referenced record is struck through in a table / hidden / on this build struck through too — the id is never removed from the value |
| `needChangeParentBoByLinkedBo` (template `true`, and on EVERY field of an export) | «Изменить / Не изменять бизнес объект» | **`false` is LOST on a field the import CREATES** (stored `true`); a second import of the same archive, which UPDATES the field, stores `false` `[C]` | `true`: adding a record is a change of the owner card (saved with it); `false`: written into the record at once, even if the card is then closed without saving |
| `needMarkNew: true` | «Помечать новые» | `[C]` (kept on a created field, unlike the API) | new rows in bold and on top `[I]` |
| `needAddToParticipants: true` (only for a field referencing a `PERSON` BO) | «Добавлять в участники и уведомлять» | `[C]` | the person put into the field becomes a PARTICIPANT of the record (bell event «Вас добавили») `[C]`, so `participants:true` in the BO's rights (§7) opens the record to them |
| `isHeightDynamic: true` (exported only when true) | «Динамическая высота» | `[C]` | see «Tables» below |
| `linkedCoSettings` — on a `CO` field only, see below | «Связь объектов» → «Объект из Составного объекта» | `[C]` | as `linkedFieldCode` / `removeType`, per source BO of the composite |

- **Need `needChangeParentBoByLinkedBo: false`? Import the archive TWICE** — the first import creates the field
  with `true`, the second one (same file, nothing changed) updates it to `false`. Or set it afterwards in the
  constructor / through the API (`MYBPM-UI-API.md` §5h «Reference fields»).
- **A field referencing a composite (`type: "CO"`)** carries `linkedCoSettings` as a MAP keyed by the CODE of a
  source BO of that composite, one entry per source you link:
  ```json
  "linkedCoSettings": {"<source BO code>": {"linkedFieldCode": "<back field of that source BO>", "removeType": "HIDE"}}
  ```
  The back field (a `BO` field of the source BO pointing at THIS BO) carries `boRefStruct.linkedFieldCode` = the
  code of the `CO` field. A plain `BO` field has `linkedCoSettings: {}`. Adding a composite record to the field
  fills the back field of the SOURCE record; `HIDE` hid a deleted source record `[C]`. The three lines —
  source BO, composite, owner BO — can travel in one archive (source first, then composite, then owner).
- A `CO` field's `fieldRefs` entries carry only `toShow` (no `gridPosition`).
- Details, the API/constructor traps (`needMarkNew` reset by a patch that omits it — the constructor itself does
  this — keys dropped on an added field, `remove-all-for-single-view-type`) and the «Data too large» toast:
  `MYBPM-UI-API.md` §5h «Reference fields».

**Reference fields — «С фильтром» and «Зависимость полей» in an archive**:

- **A record filter on the field TRAVELS** `[C]`. Key `bracketFilter` on the field (absent when there is none):
  ```json
  "bracketFilter": {"boCode": "<code of the REFERENCED BO>", "fieldCode": "<this field's code>",
    "brackets": {"vjFiE0eJ": {"parentTreeIds": {}, "order": 0, "connectionType": "AND", "notType": "DEFAULT",
      "dynamicFilters": {"ajW7xfc8": {"fieldCode": "Aktiven", "type": "CHECKBOX", "value": "true",
        "numberFrom": 0, "numberTo": 0, "isCurrentUser": false, "isEmptyValue": false, "boiIds": {}, "fromFieldCodes": {}}},
      "nativeFilters": {}}}}
  ```
  Maps keyed by 8-character ids (the same shape as a menu item's `bracketFilter`, §5e); a filter's `fieldCode` is
  a field of the REFERENCED BO. The import creates a new filter record with the codes resolved to the new BO's
  field ids, and the picker of the imported field shows only the matching records `[C]`. A filter with
  `boiIds` (a filter on a BO field by concrete records) is unverified `[U]` — record ids do not travel.
- **«Из поля "X"» travels** `[C]` — a condition on a `BO` field of the REFERENCED BO whose records come from a field
  of THIS BO: the picker offers only the referenced records whose condition field holds a record this record's
  source field holds (a MULTIPLE / TABLE source: any of its records; a SINGLE: that one).
  ```json
  "dynamicFilters": {"ajW7xfc8": {"fieldCode": "<condition field of the REFERENCED BO>", "type": "BO", "value": "",
    "businessObjectCode": "<BO the condition field references; Person for a user field>", "numberFrom": 0,
    "numberTo": 0, "isCurrentUser": false, "isEmptyValue": false, "boiIds": {},
    "fromFieldCodes": {"<source field code of THIS BO>": 1}}}
  ```
  The source is a `BO` field of this BO, or a `Person` field for a condition on a `Person` field. The value is read
  from the record's open DRAFT, so a form hook «Открытие» that fills a hidden source field by role and status
  narrows the choice for that user without saving the record (§5d «Generated bodies on every trigger» for the
  hook). An empty source or a record not yet open → nothing to choose. Two source fields in one condition are a
  union; their archive form is `[U]`. The filter is not enforced on save — a script acting on the
  choice checks role and status itself.
- **The field relation does NOT travel whole** `[C]`. The export writes only
  `boRefStruct.relMainInnerFieldCode` («Поле зависимого» — a `BO` field of the REFERENCED BO), and that one
  imports. «Зависимость от» (`relFieldId`, a field of THIS BO) and «Внутреннее поле» (`relInnerFieldId`) are not
  exported at all. Hand-written keys: `boRefStruct.relFieldCode` IS read but resolved in the REFERENCED BO, so it
  stores a wrong field (or nothing); `boRefStruct.relInnerFieldCode` and top-level `relFieldCode` /
  `relInnerFieldCode` / `relMainInnerFieldCode` are ignored. **Never write `relFieldCode`; after the import set
  `relFieldId` / `relInnerFieldId` through the API or the constructor** (§8 «After the import — the stand-side calls»; more: `MYBPM-UI-API.md` §5h ««С фильтром» and
  «Зависимость полей» of a `BO` field») — and know that on this build the relation does not filter the picker in the UI anyway.

**Per-type settings — checklist, questionnaire, progress bar, tabs, text editor, option colours** `[C]`. Every key travels as written:

| type | key in the field | meaning on a record |
|---|---|---|
| `CHECKLIST` | `defaultValue` (items, 0.5) + `isAppendable` | `true` = «Добавить» on the record; `false` = only the shipped items |
| `CHECKLIST` | `isSelectOnly: true` | the item texts cannot be edited, only ticked. Do not combine with `isAppendable: true` (the constructor allows one or the other) |
| `CHECKLIST` | `isRequired: true` | «Обязателен один пункт» — the server refuses a record with nothing ticked |
| `CHECKLIST` | `isRequiredAll: true` | «Обязательны все пункты» — imported, but **nothing enforces it on this build**; do not rely on it |
| `QUESTIONNAIRE` | `questionnaireIsMultiple` | `false` = one radio mark per row, `true` = checkboxes, several per row |
| `PROGRESS_BAR` | `isProgressBarSticky: true` | the bar stays at the top of the card while the form scrolls. Leave `params` `{}` (`params.isSticky` is not it) |
| `TAB_GROUP` | `params.needDisableTabs: "true"` | the tab strip is hidden — use it with ONE tab (the constructor offers it only then) |
| `TAB_GROUP` | `params.showAsStepper: "true"` | travels, but **changes nothing on a card on this build** |
| `TAB_GROUP` | `fieldTabs.<code>.isRight: true` | the tab sits at the right end of the strip |
| `TEXTAREA`, `TEXTAREA_LANG` | `params.buttonTypes` = JSON TEXT of an array, `"[\"bold\",\"italic\",\"table\",\"codeview\"]"` | the editor toolbar shows exactly those buttons, from `style bold underline italic fontsize color ul ol paragraph table link picture video hr codeview height`; no key = the default ten `bold underline italic fontsize color ul ol table link picture` |
| `DROPDOWN_SINGLE` | `fieldOptionsStruct.options.<code>.fieldOption.color` = any CSS colour string — a colour name in any case (`RED`, `green`, `PURPLE`, `PINK`…) or hex (`#0048ff`, `#0f0`); `null` = no colour | the kanban column colour: the column title text and the bar under it take the colour, `null` leaves a black title over the default blue bar (the record card shows the option uncoloured). A light colour (`YELLOW`, `PINK`) makes the title hard to read on white — prefer a darker hex such as `#c99a00`. On a `RADIO_BUTTON_GROUP` the colour travels too but shows nowhere: a kanban is built only on a `DROPDOWN_SINGLE` |

- `params` values are strings, as everywhere (`"true"`, not `true`).
- The option, questionnaire, step and tab codes in the archive are kept as written by the import (an API ADD,
  by contrast, regenerates option codes from the labels — `MYBPM-UI-API.md` §5h «Per-type settings»).
- A record's progress bar is coloured by step CODE: the value is a map `{"Novyi":"GREEN"}` (`RED GREEN YELLOW
  BLUE ORANGE PURPLE`), set by a script or the record API — the card has no control for it. Give the steps
  stable codes for that reason.
- The generator writes all of these: `--field "Чек:CHECKLIST#Пункт 1|+Пункт 2!isSelectOnly=true,isAppendable=false"`
  (`+` = ticked), `"Вкладки:TAB_GROUP#Шаг 1|>Справа"` (`>` = right), `"Поле:INPUT_TEXT!tab=<код вкладок>/<код
  вкладки>"`, `"Статус:DROPDOWN_SINGLE#Красный=RED|Синий=BLUE"`, `'Текст:TEXTAREA!params.buttonTypes=["bold","table"]'`.

**«Единичный выбор» — `RADIO_BUTTON_GROUP`, and the default option of any list** `[C]`

- **A radio group is a LOCAL list only.** Its `fieldOptionsStruct` takes the `FROM_FIELD` shape of 0.5. A
  dictionary (`FROM_BO` + `dictionaryBoInfo`) is useless on it everywhere: the import drops it (the new
  field has `refBoId: null`), the record card shows the label and NO buttons, and the constructor shows an empty local list.
  Worse, the stand then exports that field WITHOUT `fieldOptionsStruct`, and **such a line crashes the
  analysis** — `status: "INTERNAL_ERROR"`, «Cannot read field "options" because "fieldStruct.fieldOptionsStruct"
  is null» in `analyzeRadioButtonGroupField`. Need a dictionary as the source? Use `DROPDOWN_SINGLE`.
- **The default option** is the field's `defaultValue` = an option ID, i.e. the option's `newOptionId` in an
  archive. The import copies `defaultValue` as it is — it never translates a code or an old id. On a new
  record's draft the field then holds exactly that string: the right `newOptionId` → the option is ticked;
  the code (`"Net"`) or a foreign id → a value that matches no option. The default fills only NEW records;
  existing ones stay empty.
- **A stand export breaks every list default.** It writes `defaultValue` as the option's id ON THE SOURCE
  STAND, but gives the options fresh random `newOptionId`s — so importing an export as a new BO leaves the
  default pointing at nothing. Applies to both `RADIO_BUTTON_GROUP` and `DROPDOWN_SINGLE`. Before importing an
  export, replace each such `defaultValue` with the `newOptionId` of the option it meant (look the option up
  on the source stand by id → its code → the archive option with that key). **Re-importing onto the SAME BO
  is safe** `[C]`: the options are matched by code and keep their ids, so the exported `defaultValue` still
  points at the right option.
- **Required** (`isRequired: true`): the server refuses a record with no option ticked
  (`validate_required_title`); the card shows the red star. «Уникальное» does not exist for this type.
- **No kanban, no colour.** A kanban column can only be a `DROPDOWN_SINGLE` (`kanbanCardTemplates` export only for dropdowns); `fieldOption.color` on a
  radio is stored and travels, and is seen nowhere.
- On the card a radio cannot be cleared once an option is ticked (the client control only sets).
  The server itself checks nothing: a record API value that is no option id is stored and shown raw.
- `isRequiredAll` is written `false` by the constructor the moment an empty radio group appears on the
  canvas (it auto-adds one empty option) — harmless, ignore it.

**«История» — `isHistoryTracking` + the BO's `boTabs.HISTORY`** `[C]` — the record
card's «История» tab logs a change of a field ONLY when BOTH are set: the field's `isHistoryTracking: true`
(constructor: BO tab bar → «История» → gear → «Отслеживать изменение полей», one checkbox per field, every type
except `TAB_GROUP`) AND the BO-level tab switched on — in the archive `"boTabs": {"HISTORY": 1}` on the
`BoStructDto` (a MAP tab type → order index; the other types are `CHAT`, `PEOPLE`, `FILES`, `PRINT_FORM`;
`{}` = no tabs). A flagged field on a BO without the tab logs NOTHING — the change is not stored hidden, it is
never written (turning the tab on later shows no event for it). The tab without flags logs no field changes,
only `CREATE_BOI` and `ADD_PARTICIPANT` of new records. Both keys export and import;
only a flagged field's change is logged as `UPDATE_FIELD` (old → new display value). Generator:
`--field "Поле:INPUT_TEXT!isHistoryTracking=true"` plus `--history` (writes `boTabs`); the validator warns about a
flagged field on a BO without `boTabs.HISTORY`.

**«Название записи» — `titleToShow` + `titleOrderIndex`** `[C]` — the record's NAME
(the title of its card, `load-bo-components` → `name`) is the DISPLAY values of the fields with
`titleToShow: true`, joined by single spaces in `titleOrderIndex` order (0, 1, …); an empty field is skipped;
each value is formatted as on the card (a phone as «+7 (701) 123-45-67», a `FULL_DATE` as «01.10.2026 14:31»). No field flagged → the name is the BO's `name` — NOT its `recordName` `[C]` (§2 «BO header settings»). Any field
except `TAB_GROUP` and widgets can be a part, a system field (`CREATED_AT`) included. Constructor: the
record-name field chooser in the form header. In the archive both keys sit on the field in `dynamicFields`
(the exporter omits `titleOrderIndex` on fields that are not flagged); a copy import restores the flags and the
order. **A system field is the exception**: the import APPLIES
`nativeFields.<TYPE>.titleToShow: true` (+ `titleOrderIndex`), but the EXPORT writes `titleToShow: false` and no
order for it even when it is on — a re-exported archive loses it, so set it in the archive by hand. Changing the
flags renames the EXISTING records asynchronously (~3 s); editing a record renames it at once. Generator:
`--field "Номер:INPUT_TEXT!titleToShow=true,titleOrderIndex=0"`; the validator warns about a flag without an
order, a shared order, and a flag on a `TAB_GROUP`.

### Platform concepts an archive encodes

- **BO = class, instance (инстанция / запись) = object.** A link/collection field holds instances of
  another BO.
- **Справочник** = a BO with `category: BO_DICTIONARY`; it always has `code` + `label` and may carry
  extra fields; usable as a «Выпадающий список» source. Dictionary row codes are **case-sensitive**
  (`MRP` ≠ `mrp`) `[C]`.
- **No list-valued field exists** — a "comma-separated list" cannot be modelled; a list of structured
  values needs a separate BO linked from the owner.
- **Change history / audit is a standard platform mechanism** — never model it as fields or an
  «История изменений» BO. Reason/comment fields are data and stay.
- **Пользователь (Person)** is built in; its unique field is **Email**; it has no built-in patronymic field
  (ФИО = `surname` + `name`) — a company may add one to it, as any other field. «Подразделения» (Department) and «Рабочая группа» (PersonGroup) are built
  in too. All three are ordinary BOs with ordinary records `[C]` — users, groups (members = the group's table
  «Пользователи») and departments are records (an xlsx of records, Part III). **A new «Пользователи» record e-mails an invitation** to its Email `[C]` (created in the UI or over
  the API with scripts; an xlsx `[U]`): the person sets a password from the link and can log in — never put a real person's address
  into test users. Their built-in fields `[C]`: Person `surname` `name` `phone` `email` `department` (→ Department)
  `position` `status` (option ids `ACTIVE` / `INACTIVE` / `FIRED`) `accessLevel` (the role: `ACCESS_ALLOWED`
  «Пользователь», `ACCESS_ALLOWED_CONTROL_BO` «Администратор объектов», `ACCESS_ALLOWED_CONTROL_PERSON` «Администратор
  пользователей», `ADMIN` «Суперадмин») `personGroup` (→ PersonGroup, TABLE) `is_lang` (`RUS` `ENG` `KAZ` `QAZ`);
  PersonGroup `name` `header` (→ Person) `users` (→ Person, TABLE); Department `name` `header` `parent` (→ Department)
  `person` (→ Person, TABLE). Tell them by code, not by name — the name is the company's own («Подразделения» /
  «Департамент»). A fourth built-in BO, «Аккаунт» (code `Company`), lists the companies (tenants) of the domain — a
  record's id is the company's `companyId`; fields `code` `name` `company_email` (the admin's mail)
  `company_user_role` (`ADMIN` / `ACCESS_ALLOWED`) `company_enabled` (`true` / `false`) `link`. Only the special
  login `root` sees and edits it; for any other account it does not exist, even by code `[C]`. A new record of it
  creates a company and e-mails its admin (`company_email`) an invitation link where they enter a surname, a name and a password `[C]`. Details:
  `MYBPM-UI-API.md` §3.


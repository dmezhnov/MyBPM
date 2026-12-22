### 5h. Field settings — «Обязательное», «Уникальное», «Выпадающий список» `[C]`

What the constructor's gear popover on a field writes, and how to write the same thing through the API
and through an archive.

#### Where the controls are, and what each one writes

The **first icon of the four that appear on a field row on hover is the gear** — it opens the settings
popover. Its checkboxes map one-to-one onto keys of the field DTO:

| checkbox in «Отображение» | field key |
|---|---|
| Необходимо заполнить | `isRequired` |
| Только для чтения | `isReadonly` |
| Уникальное поле | `isUnique` (a dropdown has no such checkbox) |
| Не сохранять значение | `unacceptableValue` (the i18n key is `unacceptable_value`) |
| Убрать заголовок | `hideLabel` |
| Фиксировать при скроллинге | `needFreezeWhenScroll` |
| Будущие даты недоступны для выбора (date types only) | `dateOnlyPast` |
| Прошедшие даты недоступны для выбора (date types only) | `dateOnlyFuture` |
| Не открывать запись (`BO` / `CO` only) | `isClickable` — **inverted**: ticked = `isClickable: false` |
| Показывать в календаре (`DATE`, `FULL_DATE`, `PERIOD`, `PERIOD_TIME`) | `needShowToCalendar` |
| Отслеживать статус (same types) | `needTrackStatus` — plus two NEW fields, see «Six more gear flags» below |

- **Ticking «Необходимо заполнить» GREYS OUT «Только для чтения»** and the other way round — the UI
  enforces what `MYBPM-IMPORTS.md` §0.5 states as a rule: required + readonly cannot both be true.
- The tab «Поведение» holds the per-type extras; for a text field they are «Ограничения вводимых
  символов» (Только заглавные / Только строчные → `textCase`) and «Ограничение длины символов»
  (`maxLength`) — the full per-type table and what each does on a record: ««Поведение» and «Интеграция» —
  per-type settings» below.
- A **DROPDOWN_SINGLE** popover has one extra block, «Отобразить значения», with a toggle
  «Задать вручную ⟷ Справочник» (`optionSource` `FROM_FIELD` ⟷ `FROM_BO`) and, in the `FROM_BO` state,
  the chip «Справочник: [Должность]» (`refBoId`).
- **The gear is painted ORANGE when the field has any setting at all** (the client's own predicate:
  `optionSource === FROM_BO || isRequired || isReadonly || maxLength || textCase !== NONE || filterId ||
  linkedFieldId || viewType !== TABLE || params.enableSequence || params.showAsStepper …`). A local option
  list (`FROM_FIELD`) is NOT in that predicate, so a «Задать вручную» dropdown keeps a grey gear.
- Checking the box changes nothing on the stand until the bottom **СОХРАНИТЬ** bar is pressed (§5b).
- **Trap 36 — the last icon of the popover's icon strip is DELETE** (`mat-icon.delete-icon`), and it opens
  «Удаление поля: использование в скриптах» with a green «УДАЛИТЬ ВСЁ РАВНО». Never walk that strip with a
  click loop to find out what the icons do. The 4th icon opens «Настройка скрипта» (the field's Block IDE
  hooks: «Запуск скрипта на: Открытие / Сохранение / Добавление новой записи / Закрытие», «На изменение
  Поля»), which is the dialog of §5g.

#### Through the API — the same six calls of R1, with more keys set on the field DTO

There is **no separate endpoint for a field setting**. The client keeps the change in the page and writes
it with the constructor's only writer, `save-business-object-portion` (§5b): every `saveIsRequired` /
`saveIsUnique` / `saveIsReadonly` / `saveOptionSource` / `saveRefBoId` / `saveFormBoOptions` does
`upsertFieldToEdit({fieldId, <the one key>})`, and the save sends the full BO plus that `editedFields`
list. So on the DTO that `generate-business-form-field` returned, set:

- `isRequired: true` / `isUnique: true` / `isReadonly: true` — and mirror each key into the field's
  `editedFields` entry;
- a dictionary dropdown: `optionSource: "FROM_BO"`, `refBoId: "<the dictionary's boId ON THE STAND>"`,
  `options: []` — **the rows are never stored on the field**, the form reads them live
  (`load-dictionary-bo-field-options {boId}` — a **params** parameter, in the body it answers HTTP 400);
- a local list: `optionSource: "FROM_FIELD"`, `refBoId: null`, `options: [{instanceId: null, id, label,
  color, code, orderIndex, hiddenInKanban, labelMap}]`, the ids coming from
  **`POST /web/v2/id-loader/load-portion {} {}`** → a batch of fresh stand ids (the client's id pump,
  useful anywhere an id must be minted client-side).

**«Обязательное» and «Уникальное» also switch the registry column on**: the client calls
`assignTableColToShow` whenever one of them (or `chosenAccessRight`) is turned ON, i.e. `tableColToShow`
becomes `true`. Reproduce it, or the BO's registry will differ from a UI-built one.

Where the dictionaries come from: **`load-bo-dictionary-list`** (params and body empty) → every
`BO_DICTIONARY` of the company, and `load-dictionary-bo-field-options {boId}` → its rows
as ready option DTOs (e.g. `Должность` = `kNfvHppcNSR6Wz@B`, code `Dolzh`). **Binding to an EMPTY
dictionary is legal** and gives an empty dropdown on the form.

Accelerator — `tools/create-bo-constructor.bun.ts`, one call for the whole BO:

```
bun tools/create-bo-constructor.bun.ts --token-file <f> --group "Бизнес-объект" \
  --name "Проба настройки полей" \
  --field "Наименование:INPUT_TEXT!req" --field "Табельный номер:INPUT_TEXT!uniq" \
  --field "Должность:DROPDOWN_SINGLE@kNfvHppcNSR6Wz@B" \
  --field "Статус:DROPDOWN_SINGLE#Новый|В работе|Готово"
```

(`!req,uniq,readonly,nocol`; `@<boId>` = dictionary; `#a|b|c` = local list; `--list-dicts` prints the
dictionaries with their row counts. The spec is parsed from the right because a stand id may itself
contain `@`.)

#### In an archive

`MYBPM-IMPORTS.md` §0.5 / §5 — `isRequired` / `isUnique` are plain booleans on the field, and a dropdown
carries `fieldOptionsStruct`. **An archive names the dictionary by CODE, never by id**, and the importer
resolves it `[C]`: `dictionaryBoInfo.code = "Dolzh"` is stored as `refBoId` = that dictionary's id on
the stand. `tools/make-probe-archive.bun.ts` takes the same `--field` grammar with the
dictionary spelled as a code: `--field "Должность:DROPDOWN_SINGLE@Dolzh@Должность"`.

#### Dates — «Будущие / Прошедшие даты недоступны для выбора» `[C]`

Two checkboxes in the gear popover of `DATE`, `FULL_DATE`, `PERIOD`, `PERIOD_TIME`, `YEAR`,
`YEAR_AND_MONTH` (`TIME` has none). **The key names state what is ALLOWED, the labels what is
FORBIDDEN** — they are not crossed:

| checkbox | key | the picker allows |
|---|---|---|
| «Будущие даты недоступны для выбора» | `dateOnlyPast: true` | today and earlier |
| «Прошедшие даты недоступны для выбора» | `dateOnlyFuture: true` | today and later |

- Ticking one greys out the other; the UI never sends both `true`. The constructor save is a two-key patch
  `editedFields: [{fieldId, dateOnlyFuture: false, dateOnlyPast: true}]`. The date
  checkboxes do NOT add a registry column.
- **Works on all three routes, and on the record card for all six types**: API (`generate-business-form-field`
  + the key on the DTO and in `editedFields`), archive (plain booleans on the field, round-trip through
  the export) and the constructor. On a record the nz picker disables whole cells: a day for
  `DATE`/`FULL_DATE`/`PERIOD`/`PERIOD_TIME` (both ends of a range), a month for `YEAR_AND_MONTH`, a
  year for `YEAR`. **Today — and the current month / year — stays selectable in both modes.**
- **It is a CLIENT-side restriction only.** The server stores a forbidden date without a word through both
  record cycles — §6a (`save-boi-value`) and §6b (`save-field-value` + `validate-apply-remove-draft`,
  `notValid:false`) — and the card then shows it as is. So an API
  client writes any date, and a script or an Excel import almost certainly does too `[I]`; enforce
  the rule in a «Сохранение» script if it must hold.
- Accelerators: both `tools/create-bo-constructor.bun.ts` and `tools/make-probe-archive.bun.ts` take
  `--field "Дата:DATE!dateOnlyPast=true"` — the generic `!key=value` flag sets ANY key of the field
  (dotted for a nested one, `!params.url=…`; the value is parsed as JSON, else kept as a string).

#### Six more gear flags — what each does on a record `[C]`

They work on all three routes (API, archive, constructor). The constructor saves each tick as a one-key
patch — `editedFields: [{fieldId,
unacceptableValue: true, hideLabel: true, needFreezeWhenScroll: true}]`, `[{fieldId, isClickable: false}]`,
`[{fieldId, needShowToCalendar: false}]`.

| flag | effect on the record | enforced by |
|---|---|---|
| `unacceptableValue` «Не сохранять значение» | the field can be typed into, but its value is NEVER stored: after a save it is empty. **The server drops it as well** — a `save-field-value` of the §6b form cycle leaves it `null` even in the draft (`load-field-data`), and in the saved record | client AND server |
| `hideLabel` «Убрать заголовок» | the card shows the input without its label (in the constructor the label row appears only on hover) | client |
| `needFreezeWhenScroll` «Фиксировать при скроллинге» | the field sticks to the top of the card while the rest scrolls under it (a `position: sticky` wrapper `div.isSticky`). The constructor writes the flag to EVERY field whose rows overlap this field's row band, and any move of the field (`savePosition`) resets it to `false` | client |
| `isClickable: false` «Не открывать запись» | clicking a linked record in a `BO`/`CO` table shows the warning **«Вы не можете открыть запись»** instead of opening it; with `true` (the default) the record opens | client |
| `needShowToCalendar` «Показывать в календаре» | which date fields the BO's «Календарь» view places a record on (one event per field, on that field's date). A field with `false` puts nothing there | client |
| `needTrackStatus` «Отслеживать статус» | see below | client |

- **`needShowToCalendar` is `true` on EVERY freshly generated field** — `generate-business-form-field`
  sets it on a text field too, and a BO created by `create-bo` has `isCalendarEnabled: true`. The calendar
  shows: if at least one date field has the flag, only the flagged ones reach the calendar;
  otherwise all date fields do `[I]`. The calendar's event title
  shows «Имя :» / «Статус :» — a field label with an empty value — when no card template
  (`calendarCardTemplates`) is set up; what a template changes is `[U]`.
- **«Отслеживать статус» is three fields, not a flag.** Ticking it in the constructor calls
  `generate-business-form-field` twice more and saves (one «Сохранить»):
  1. a `TAB_GROUP` wrapper with `trackedFieldId = <the date field>`, label `null`, one tab «Статус
     объекта», placed where the date field was (15×4);
  2. a `DROPDOWN_SINGLE` «Статус» (a second one is «Статус2», …) with `trackedFieldId = <the date field>`,
     inside that tab at x=9 (6×3), `optionSource: FROM_FIELD` and **four options whose ids are fixed
     strings** — `PLANNED` «Запланировано», `OVERDUE` «Просрочено», `DONE` «Выполнено», `CANCELED`
     «Отменено» (the save sends them in `editedFields[].options` of the dropdown);
  3. the date field itself: `{needTrackStatus: true, tabId: <the new tab>, gridPosition: {x:0,y:0,cols:9,rows:3}}`.
  Unticking deletes the wrapper and moves the date field back out. **A bare `needTrackStatus: true`
  (API, no wrapper, no dropdown) is stored and does nothing** — the server builds none of it.
- **What it does on a record**: when the tracked date is entered on the card, the CLIENT sets «Статус» by
  option id — a date after now → `PLANNED`, before now → `OVERDUE` (a `DATE` is compared at 23:00 of that
  day; a period by its END). The value is stored like any dropdown value (`"PLANNED"`, displayValue
  «Запланировано»), shows as a registry column, and **colours the calendar event**: PLANNED `#2F80ED`,
  OVERDUE `#ee5252`, DONE `#27ae60`, CANCELED `#BEBEBE`. `DONE` / `CANCELED` are set by hand. Nothing on the
  server moves a PLANNED record to OVERDUE when the day passes `[U]` (the logic is in the
  client's date component only). A tracked wrapper/dropdown has no settings, hint, integration or delete
  icons in the constructor.
- **A nested `BO` field built through the API needs what the constructor adds on drop**
  (`createFormFieldByBoId`): `viewType: "TABLE"` and `boFieldRefs` built from the target BO's fields
  (`{fieldId, label, toShow: <target's tableColToShow>, type, checked: false, orderIndex:
  <tableColOrderIndex>, gridPosition}`; if the target has no registry column, its first field gets
  `toShow`; at most 5 shown, `TAB_GROUP`/`PROGRESS_BAR` never). With `viewType: null` the card renders the
  field as an empty box — no table, no «Добавить». `tools/create-bo-constructor.bun.ts` builds both, and
  `--field "Срок:DATE!track"` there replays the «Отслеживать статус» sequence `[U]`; the archive
  generator's `!track` is `[C]`.
- The record picker of a nested field shows «Нет записей» until something is typed into its search
  box, then lists the target's records `[C]` — type a letter before concluding the
  target is empty.

#### «Поведение» and «Интеграция» — per-type settings `[C]`

They work on all three routes (API, archive, constructor). In the gear popover the
per-type settings sit under the **«Отображение» / «Поведение»** switch below the common checkboxes; the
database settings are the popover's 4th icon (puzzle), «Интеграция через БД». The constructor saves them
as one patch per field: `editedFields: [{fieldId, textCase: "UPPER", maxLength: 7,
needLoadFromInTables: true, useAsKeyInMigration: false}]`.

| key | types | where | on the record |
|---|---|---|---|
| `textCase` `UPPER` / `LOWER` / `NONE` | `INPUT_TEXT` | «Поведение» → «Ограничения вводимых символов» → «Только заглавные / строчные буквы» (ticking one unticks the other; unticking = `NONE`) | the input is NOT converted: a wrong-case value gets a warning triangle «Недопустимый текстовый регистр» and blocks the save |
| `maxLength` | `INPUT_TEXT`, `INPUT_TEXT_LANG`, `INPUT_NUMBER` (≤ 21), `TEXTAREA`, `TEXTAREA_LANG` | «Поведение» → «Ограничение длины символов» → «Включить ограничение длины» + a number (unticking = `0`) | typing stops at the limit (a `TEXTAREA`'s editor does not cut), a longer value shows «Достигнута максимальная длина символов» and blocks the save |
| `isSeparated` | `INPUT_NUMBER` | «Отображение» → «Делить на разряды» | `1234567` shows as `1 234 567` |
| `params.enableSequence` (`"true"`) | `INPUT_NUMBER` | «Поведение» → «Счётчик» | a new record opens with the next counter value |
| `params.url` | `LINK` | «Поведение» → «URL» | only `call/plugin/<name>` means anything (see below) |
| `needLoadFromInTables` | every field with the gear | puzzle → «Загружать из IN_таблиц» | database integration `[U]` |
| `needUploadToOutTable` | same | puzzle → «Выгружать в OUT_таблицу» | `[U]` |
| `useAsKeyInMigration` | `INPUT_TEXT`, `INPUT_EMAIL`, `INPUT_PHONE` | puzzle → «Ключевое поле в IN-миграции» | one per BO (below) |
| `inMigrationTimezoneMinutes` | date types and `TIME` | puzzle → «Временная зона IN миграции в минутах» | `[U]` |

- **The case and length rules are enforced by the SERVER, in the form cycle** (§6b): every
  `save-field-value` answers `notValid: true` with `fieldFormCommands: [{commandType: "SHOW_FIELD_ERROR",
  fieldId, errorMessage: "invalid_text_case" | "max_symbols_reached"}]` for EVERY field of the draft that
  breaks a rule (not only the one just saved), and `validate-apply-remove-draft` then refuses — `formCommands:
  [ALERT_SAVE_BUTTON_NOTIFICATION]` and the dialog «Карточка не соответствует требованиям: 1. Достигнута
  максимальная длина символов 2. Недопустимый текстовый регистр». **The §6a cycle checks nothing**: a record
  written through `v2/business-object-instance` stores a wrong-case or over-long value `[C]`. The form data (`load-field-data`) carries `maxLength` but not `textCase` — the check
  lives on the server. The case check lets digits, spaces and punctuation through and applies to Cyrillic.
  The card may keep the case warning on a value already fixed by retyping and refuse to save while a server
  read of the same draft is clean — a stale UI state `[I]`, retype or reopen.
- **The counter** (`enableSequence`) is filled when a NEW draft is created (`create-draft-with-boi`, i.e.
  opening «Добавить») — every draft takes a number, a discarded one too, and `business-objects/sequence-next {boId, fieldId}` hands out (and uses up) the next
  one. A §6a record gets NO number. The value stays editable on the card. The server stores `params` values
  as strings: an API write of `{enableSequence: true}` comes back `"true"`.
- **`params.url` on a LINK** (client code, `openLink`): if it starts with `call/plugin/`, a click on the link
  calls `link/call-plugin {boId, boiId, fieldId, fieldValueMap}` and downloads the files the plugin answers
  with (`download-file…`); otherwise the click opens the field's own value (with `www.` turned into
  `http://`). A plain URL in `params.url` does nothing `[C]` (the link opens its value); the plugin call itself
  is `[U]`.
- **One migration key per BO**: ticking «Ключевое поле в IN-миграции» on a second field shows «Ключевое поле
  миграции уже преднастроено в поле "<label>"» and unticks it again `[C]` (the client checks the unsaved edits
  and the saved BO).
- **Through the API, `useAsKeyInMigration` is DROPPED on a field that is being ADDED** — the same save kept
  `needLoadFromInTables` / `needUploadToOutTable` and every other key, and a second, one-key `editedFields`
  patch on the now existing field stored it `[C]`. So set it in a follow-up save (the constructor does too:
  the checkbox only exists on a saved field). The archive route has no such problem.
- The constructor turns the registry column on together with `textCase`, `maxLength`, `isSeparated`,
  `needUploadToOutTable`, `useAsKeyInMigration` (`assignTableColToShow`).
- `FILE_UPLOAD`'s «Отображение» / «Поведение для MP» (`params.viewType` / `params.contentType`) are in
  §5i «FILE_UPLOAD display mode».

#### Reference fields (`BO` / `CO`) — «Отображение» and «Поведение» `[C]`

The archive side is `MYBPM-IMPORTS.md` §3 «Reference fields». The controls are the gear → «Отображение» / «Поведение» of a `BO`/`CO` field (`app-bo-settings-behavior`; «Связь объектов» only
appears when the referenced BO has a field pointing back).

| key | control | on the record |
|---|---|---|
| `viewType` `TABLE` / `MULTIPLE` / `SINGLE` / `FIELDS` | «Отображение» → «Вид отображения» «Табличный / Множественный / Одиночный / Карточкой» | a table with the `boFieldRefs` columns / chips / one chip / the referenced record's fields as a form |
| `isKindAddForSelect` | «Поведение» → «Выбор/Добавление» (`false`) vs «Только добавление» (`true`) | «Добавить» opens the CREATE dialog of the referenced BO instead of the picker |
| `linkedFieldId` = a field of the REFERENCED BO that points back | «Поведение» → «Связь объектов» → «Заполнить поле "<label>"» (vs «Ничего не заполнять») | adding a record into this field writes the owner record into that back field; removing it from the field clears the back field `[C]` |
| `removeType` `STRIKETHROUGH` / `HIDE` / `DISCONNECT` | «Поведение» → «При удалении объектов <BO>» «Зачеркнуть / Скрывать из списка / Разорвать связь…» | see below |
| `needChangeParentBoByLinkedBo` (default `true` on EVERY field) | «Поведение» → «При добавлении/изменении объекта(ов)» «Изменить бизнес объект "<BO>"» (`true`) / «Не изменять…» (`false`) | see below |
| `copyFromFieldId` = another `BO` field of the same BO | «Отображение» → «Логика отображения значения» → «Из другого поля» | the field is filled with a COPY of that field's value on every save of the record (stored, not just shown); emptied when the source is emptied `[C]` |
| `needMarkNew` | «Поведение» → «Помечать новые» | client code: rows with `isNew` (or state NEW) render in bold and new ones are put on TOP instead of the sort order `[I]` |
| `needAddToParticipants` | «Добавлять в участники и уведомлять об добавлении» — in the TOP checkbox list of the gear (with «Необходимо заполнить»…), only when the referenced BO is kind `PERSON`; its constructor save also sends `tableColToShow:true` — the field becomes a registry column `[C]` | the person put into the field becomes a participant of the record and gets the bell event «Вас добавили» `[C]` (also through the script-less §6a cycle); adding yourself raises no notification. What a participant gains: §3 «What each subject opens» |
| `isHeightDynamic` | «Отображение» → «Динамическая высота» (`BO` only) | see «Tables» in `MYBPM-IMPORTS.md` §3 |
| `linkedCoSettings` (a `CO` field) | «Поведение» → «Связь объектов <BO>/<field>» → «Объект из Составного объекта» → pick a source BO → the same «Заполнить поле» / «При удалении» radios | per source BO of the composite: see below |

- **`removeType` is applied by the SERVER when it reads the field's records**
  (`business-object-instance/load-bo-instance-selector-records-by-ids {boInstanceIds, businessObjectId,
  fieldIds, ownerBoId, ownerBoInstanceId, ownerFieldId, draftId}`) — a record deleted with
  `delete-bo-instance` (state `REMOVED`) is: **`HIDE`** — left out of the answer, the field looks empty;
  **`STRIKETHROUGH`** — returned with `state: "REMOVED"`, and a TABLE view strikes the row through;
  **`DISCONNECT`** — on this build exactly like `STRIKETHROUGH` (the row is struck, the id stays in the
  stored value, even with `linkedFieldId` set) `[C]`. A `SINGLE` chip
  shows a deleted record plainly, with no mark. The stored value is never cleaned by a delete.
- **M:N = two `TABLE` fields whose `linkedFieldId` point at each other** `[C]` (archive form:
  `MYBPM-IMPORTS.md` §6; the server offers a `TABLE` back field in `linkedBo.fieldsForLink`).
  **Adding is mirrored and APPENDS** — the back field keeps its other records — in the form
  cycle and in §6a alike. **Removing is not symmetric**: through the form cycle / UI (⊖ = `saveType:"REMOVE"`,
  or a replace without the id) the removed record KEEPS the owner in its back field, so the sides drift
  apart — remove on both sides yourself; through §6a `save-boi-value` (`REMOVE` or replace) the removed
  record's WHOLE back field is emptied, its other links included. Never remove from an M:N
  field with §6a.
- **`needChangeParentBoByLinkedBo` decides whether a change of the field is a change of the OWNER record**
  `[C]` (UI and API): with `true` (default) choosing a record puts it into the card's draft only — the card
  shows «Сохранить / Отменить» and closing asks «Несохранённые данные … Закрыть без сохранения?»; «ДА» =
  `remove-draft`, nothing kept. With `false` the same `save-field-value` (`saveType: "ADD"`) is **written
  straight into the record** — the card stays clean, closing sends `remove-draft` and the choice is kept.
  Headlessly the same: `create-draft` → `save-field-value` on a `false` field → `remove-draft` leaves the
  value in the record; on a `true` field the value is gone. Without `saveType` the value replaces, with
  `"ADD"` it is appended, with `"REMOVE"` the listed ids are taken out — what the row's ⊖ in a card's
  table sends `[C]`; `"DELETE"` changes nothing. Editing a referenced record elsewhere does NOT touch the owner's
  `LAST_MODIFIED_AT` either way. Client side the flag also decides whether editing a nested record from the
  card marks the owner card as changed (`boiChanged`).
- **`needMarkNew` is RESET to `false` by any `editedFields` patch of the same field that does not carry
  it** `[C]` — set `removeType` on a field after `needMarkNew` and the flag is gone; a patch of ANOTHER
  field leaves it. Send it in every patch of that field. `needAddToParticipants` and the other keys survive
  such patches. **The constructor UI hits this itself** `[C]`: with «Помечать новые» ticked, choosing
  «Скрывать из списка» and «Сохранить» sent `editedFields: [{fieldId, removeType: "HIDE"}]` and the stored
  `needMarkNew` became `false` — the checkbox is silently lost. After any constructor change of a `BO`/`CO`
  field that has it, tick «Помечать новые» again and save (or re-import the archive).
- **After every constructor save the UI calls `v2/business-object-instance/remove-all-for-single-view-type
  {boId, fieldId}` for each `SINGLE` reference field, and that call TRIMS the stored value of every record to
  its first id** `[C]`. So switching a field to «Одиночный» in the constructor drops the other
  links of every record, irreversibly; an API or archive switch leaves them until the next constructor save
  of that BO. The form cycle also keeps only the first id when a `SINGLE` field is given several.
- **`needMarkNew` and `needAddToParticipants` are DROPPED on a field that is being ADDED** (like
  `useAsKeyInMigration`) — set them in a follow-up patch. `viewType`, `removeType`, `isKindAddForSelect`,
  `isHeightDynamic`, `linkedFieldId`, `copyFromFieldId` are kept on add. The archive import is the mirror
  image: it keeps `needMarkNew` / `needAddToParticipants` on a created field but LOSES
  `needChangeParentBoByLinkedBo: false` there (`MYBPM-IMPORTS.md` §3 «Reference fields»).
- **A field referencing a composite (`CO`)** — add it like a `BO` field (`generate-business-form-field
  {boId, fieldType: "CO", fieldBoId: <composite id>}`, then `refBoId`, `viewType`, `boFieldRefs` from the
  composite) `[C]`. The server fills `linkedCoSettings` itself — an ARRAY, one entry per source BO of the
  composite: `{boId: <source BO>, removeType: "STRIKETHROUGH", linkedFieldId: null, unlinkedFieldId: null,
  linkedBo: {refBoName, fieldsForLink: [{fieldId, label}]}}`, where `fieldsForLink` = the `BO` fields of that
  source pointing back at this BO. The constructor patch that links one sends the whole array:
  `editedFields: [{fieldId, linkedCoSettings: [{boId, removeType: "HIDE", linkedFieldId: <back field>,
  linkedBo: {…}}]}]`. A back field already used by a plain `BO` field (`linkedFieldId`) is greyed out here too.
- **A `CO` value is a JSON array of `"<source BO id>-<record id>"`**, not of bare record ids —
  `save-field-value` with bare ids answers `IllegalStoredValue … Value_CO` `[C]`. Adding records that way
  (`saveType: "ADD"`) filled the back field of each SOURCE record with the owner; with `removeType: "HIDE"` a
  deleted source record was left out of `load-bo-instance-selector-records-by-ids` (called with the composite
  as `businessObjectId` and the same prefixed ids) `[C]`.
- **Reading a reference value**: `v2/load-boi-values` answers `""` for every `BO` field; read it with
  `instance-field-form/load-field-data` (a draft of the record) — `storedValue` = `"[\"<boiId>\", …]"` `[C]`; a field on a
  tab with `load-field-data-tab` and that tab's `tabId` (§6a) `[C]`.
- **«Data too large» (`EsDataTooLargeException`) comes and goes** `[C]`: `validate-apply-remove-draft` and even
  `create-draft` may fail with it and go through a minute later, and a record whose save «failed» may
  already BE saved (with its back link) — a NEW record whose form save failed this way was stored, so
  `delete-boi` after such a failure deletes a kept record. A repeated apply answering `NoBoInstanceDraft`
  after such a failure = the first apply went through. It is a transient memory limit of the stand,
  not the payload — retry, then check what was stored before retrying a create or cancelling.
- In the export (`MYBPM-IMPORTS.md` §3 «Reference fields») `linkedFieldId` becomes
  `boRefStruct.linkedFieldCode` and `copyFromFieldId` becomes `copyFromFieldCode` — both by CODE — and
  `linkedCoSettings` becomes a map `{"<source BO code>": {linkedFieldCode, removeType}}`. All three import
  back `[C]`.

#### «С фильтром» and «Зависимость полей» of a `BO` field `[C]`

**How the picker gets its records.** Every view (table, chips, single) asks
`v2/business-object-instance/load-bracket-ref-boi-table` body `{boId, boiId, draftId, fieldId, refBoId, search,
paging, ordering, boiIds, brackets, state:"ALL"}` (`boId`/`boiId`/`fieldId` = the OWNER record and field). The
server itself (`brackets: []`) applies the field's own filter and **leaves out the records already chosen in
this field** (saved value); anything else comes only from `brackets` the client sends.

**«С фильтром» (`bracketFilterId`)** — gear → «Отображение» → «С фильтром: Заполните» → a filter builder over
the referenced BO's fields. Works in the UI, through the API and after an import `[C]`: the picker lists only the
records that pass the filter.
- The constructor (one save of the BO): the portion carries `editedFields: [{fieldId, bracketFilterId}]`, then
  `v2/bracket-filter/save` body `{id, boId: <REFERENCED BO>, brackets: [{id, parentId:"", parentTreeIds:[],
  connectionType:"AND", notType:"DEFAULT", dynamicFilters:[{id, fieldId, label, type:"CHECKBOX", value:"true",
  options:[], businessFields:[], businessObjectId:null, chipsMode:false, numberTo:0, numberFrom:0,
  selectedBois:[], boiIds:[], isCurrentUser:false, isEmptyValue:false, fromFields:[]}], nativeFilters:[],
  brackets:[]}]}`. Ids of brackets/filters are client-made 8-character strings.
- **API route**: `v2/bracket-filter/load-from-field` params `{boId, fieldId}` CREATES the field's filter record
  (type `BUSINESS_FIELD`) and returns its `id` → `v2/bracket-filter/save` with that `id` → patch the field
  `{fieldId, bracketFilterId: id}`. **Trap**: `v2/business-objects/load-bo-filter {boId, fieldId}` (what the
  constructor's builder reads) also returns an `id`, but persists nothing — saving under it answers
  `NoBracketFilterWithId`, and a patch with that id is stored as `null`.
- The server does NOT enforce the filter on save: a §6a record cycle stores a record the filter excludes `[C]`.
- Export/import: `MYBPM-IMPORTS.md` §3 «Reference fields — «С фильтром» and «Зависимость полей» in an archive».

**«Из поля "X"» — the choice narrowed by a field of the record being edited** `[C]`. A condition on a `BO`
field of the referenced BO takes its records not from a fixed list but «Из поля» — from a field of the OWNER
record: the picker offers only the referenced records whose condition field holds a record the owner's source
field holds. Only a `BO` condition offers it `[I]`.
- Condition in `v2/bracket-filter/save` (body `boId` = the REFERENCED BO — with the owner's id the conditions are
  saved empty; root bracket `parentId:""`): `{id, fieldId:<condition field>, label, type:"BO", value:"",
  businessObjectId:<BO of the condition field>, boiIds:[], selectedBois:[], options:[], businessFields:[],
  isCurrentUser:false, isEmptyValue:false, numberFrom:0, numberTo:0, chipsMode:false,
  fromFields:[{fieldId:<owner's source field>, label}]}` → answer `null`.
- Sources `[C]`: a `BO` field of the owner, MULTIPLE / TABLE (any of its records) or SINGLE; a `Person` field of the
  owner for a condition on a `Person` field. Two entries in `fromFields` = the union. An empty source, or no owner
  record (neither `boiId` nor `draftId`) → the picker lists nothing. A source on a tab hidden from the user works.
- **The source is read from the owner's DRAFT** when the request carries `draftId` — the record card sends it:

  | owner record | the picker offers |
  |---|---|
  | saved source = A, C; no `draftId` or an untouched draft | A, C |
  | the draft's source changed to B, not saved; with `draftId` | B |
  | the same, without `draftId` | A, C (the saved value) |
  | the draft's source empty | nothing |
  | a NEW record, the draft's source = A | A |
  | saved A, C; the «Открытие» hook writes B into the draft | B; the record keeps A, C |

- **Choices allowed per role or status** — the pattern: a hidden `BO` MULTIPLE source field on the owner, filled
  by the form hook «Открытие» by the user's role and the record's status; the reference field filters «Из поля»
  it. The hook writes the draft only, so the choice narrows for this user without saving the record. The filter is
  not enforced on save — a button script that acts on the choice checks role and status again.
- «Добавить» in the picker of a user without CREATE on the referenced BO does nothing.
- `v2/business-object-instance/v2/load-boi-values` returns a TABLE-view `BO` field as `value: ""` even while the
  draft holds records — do not read the source field this way.
- Read back: `load-from-field {boId: <OWNER>, fieldId}` → the condition with `fromFields:[{parentBoId:<owner BO>,
  parentBoiId:null, parentDraftId:null, fieldId, label}]`; the root bracket's `parentId` comes back `null`.
  **Trap**: for a few seconds after the patch `{fieldId, bracketFilterId}` `load-from-field` does not see it yet —
  it CREATES another empty filter (a new id) and the picker lists everything; with the REFERENCED BO's id it
  creates an empty one too. Re-read with the owner's id until it returns the id you patched in.
- Archive form (`fromFieldCodes`): `MYBPM-IMPORTS.md` §3 «Reference fields — «С фильтром» and «Зависимость
  полей» in an archive».

**«Зависимость полей»** — gear → «Поведение» → «Поле зависимого» (`relMainInnerFieldId`, a `BO` field of the
REFERENCED BO) / «Зависимость от» (`relFieldId`, a `BO` field of THIS BO) / «Внутреннее поле зависимости»
(`relInnerFieldId`, a field of the `relFieldId` field's BO). Meaning: offer only the records whose main-inner field
equals the value of «Зависимость от» (or of that value's inner field).
- Set through the API as a one-field patch `{fieldId, relMainInnerFieldId, relFieldId, relInnerFieldId}` — the
  constructor then shows it `[C]`. Clearing goes with `needDeleteRel…FieldId: true`: × on the «Поле зависимого» chip
  removes all three levels and the save sends `needDeleteRelMainInnerFieldId`, `needDeleteRelFieldId`,
  `needDeleteRelInnerFieldId` all `true` `[C]`.
- **Constructor defect — set ONE level per СОХРАНИТЬ** `[C]`: choosing a level sets `needDelete…: true` for every
  level below it and does not undo it when you then choose that lower level, so «Поле зависимого» + «Зависимость от»
  chosen before one save send `relFieldId` together with `needDeleteRelFieldId: true` — the server keeps only
  `relMainInnerFieldId`. Choose «Поле зависимого» → СОХРАНИТЬ → «Зависимость от» → СОХРАНИТЬ → the inner field →
  СОХРАНИТЬ, then re-read; the API patch above has no such problem.
- The server builds the filter correctly: `v2/business-object-instance/load-field-relation-bracket-filter` params
  `{boId, boiId, fieldId, draftId}` returns `{brackets:[{dynamicFilters:[{fieldId:<main inner>, type:"BO",
  boiIds:[<value of «Зависимость от» in the DRAFT>]}]}]}`; with an inner field the `boiIds` are that value's inner
  field `[C]`. Passed as `brackets` to
  `load-bracket-ref-boi-table` it filters `[C]`.
- **In the UI it does NOT filter on this build** `[C]` (TABLE and MULTIPLE views, «Зависимость от» set and saved):
  the picker lists every record — the client sends `brackets: []`. The client only blocks the picker («relation_field_is_empty»)
  for the card-style view when «Зависимость от» is empty. Treat the relation as a client defect: if the
  restriction matters, use a script or a «С фильтром» filter instead.
- The server does not enforce it on save either: a mismatching combination is saved `[C]`.
- An archive carries only `relMainInnerFieldCode` — set `relFieldId` / `relInnerFieldId` after the import with
  the patch above (`MYBPM-IMPORTS.md` §3).
- Side effect of the constructor save: the UI also called `save-business-form-field` and made Имя / Регион /
  Город registry columns (`tableColToShow`).

#### «Читать из реестра» (`readFromRegistry`) of a panel's `BO` field `[C]`

- **What it does.** Gear → «Поведение» → checkbox «Читать из реестра», shown **only in a panel**
  (`showSettingsReadFromRegistry = ownerBoIsPanel`). ON (the default) — the widget is the WHOLE registry
  of the referenced BO (every record, through the field's own `bracketFilter` if it has one); a record
  added anywhere shows up there after a reload. OFF — an ordinary reference table: it holds only the
  records put into THIS field, «Добавить» picks / creates them (`isKindAddForSelect`, whose switch
  «Выбор/Добавление» appears only while the checkbox is OFF), and they are saved in the panel's record
  with the panel's own «СОХРАНИТЬ». ON also limits «Вид отображения» to «Табличный» / «Множественный».
- **`null` means ON** `[C]`. The constructor reads `readFromRegistry ?? true`, and a field with `null`
  showed the registry. The server stores `null` for a field added with `readFromRegistry:true` (the key
  is dropped when a field is ADDED — by the drag of the UI and by `addedFieldIds` + `editedFields` of the
  API alike), so only `false` and a later explicit `true` are ever stored.
- **API** — `save-business-object-portion` with `editedFields: [{fieldId, readFromRegistry: false|true}]`
  on an EXISTING field; both directions stored `[C]`.
- **Defect: the constructor cannot switch it back ON** `[C]`. Ticking the box sends
  `{fieldId, readFromRegistry: true, defaultValue: "", deleteDefaultValue: true}`, and with that exact
  triple the server leaves `false` (from the UI and from the API alike). `readFromRegistry:true`
  alone, or with only one of the two other keys, IS stored. So turn it on through the API with the bare
  key; the UI shows the box ticked until the next reload.
- **A panel's record is per user** `[C]` (client: `checkBoiExists(boId, personId)` then
  `createBoiById(boId, personId)`): its `boiId` IS the viewer's `personId`, created on the first visit.
  So what an OFF field holds is each user's own list `[I]`. Open a panel by
  `/business-objects/viewing-single/panel?businessObjectId=<panel boId>` — the page adds the rest;
  `/viewing-list/panel/<boId>` falls through to «Главная». The first visit of a fresh panel may answer
  «Data too large» and hang on skeletons; a reload renders it.
- **A `BO` field added through the API needs `boFieldRefs`** `[C]`: with `[]` (what
  `generate-business-form-field` returns) the registry widget is EMPTY and the page toasts «target is
  marked non-null but is null». The UI's drag fills one entry per field of the target BO —
  `{fieldId, label, toShow, type, checked:false, orderIndex, gridPosition}`, `toShow` from the target's
  `tableColToShow` (the first field if none, at most 5, never TAB_GROUP / PROGRESS_BAR); send the same in
  `editedFields`. The drag also sets `viewType:"TABLE"` and `isKindAddForSelect:true`, which the API
  route must set itself.
- **Archive** — the export writes `"readFromRegistry": false` and OMITS the key when it is `null`; an
  import stores exactly what it gets — no key → `null` (registry), `false`, `true` — and the imported
  panel behaves like a constructor-built one `[C]` (`MYBPM-IMPORTS.md` §5a).
- Outside a panel the gear has no such checkbox; a form field's runtime still reads
  `readFromRegistry ?? isPanel`, so `true` on an ordinary BO's field would probably render it as a
  registry too `[U]`.

#### Per-type settings — checklist, questionnaire, progress bar, tabs, text editor, option colours `[C]`

The archive side is `MYBPM-IMPORTS.md` §3 «Per-type settings»; record behaviour holds for the form
cycle (§6b) and the card.

| type | gear → where | key (constructor patch) | what it does on a record |
|---|---|---|---|
| `CHECKLIST` | settings block | `isAppendable` «Добавляемый» | «Добавить» under the items — new items on the record |
| `CHECKLIST` | settings block | `isSelectOnly` «Выбор без редактирования» (`{fieldId, isSelectOnly:true}`) | the item texts are not editable, only ticked (without it a text stays editable even when the field is not appendable) |
| `CHECKLIST` | settings block | `isRequired` «Обязателен один пункт» | the SERVER refuses a record with no item ticked (`ALERT_SAVE_BUTTON_NOTIFICATION validate_required_title`) |
| `CHECKLIST` | settings block | `isRequiredAll` «Обязательны все пункты» | **nothing on this build**: stored, exported, imported, but the card (the client maps it to `false`) and the server both saved records with unticked items — through the UI and the form cycle |
| `QUESTIONNAIRE` | «Отображение» | `questionnaireIsMultiple` «Одиночный / Множественный» (`{fieldId, questionnaireIsMultiple:true}`) | single = radio buttons, one mark per row; multiple = checkboxes, several per row. Only the client keeps a row single — the form cycle stores two marks in one row of a single field. «Поведение» of a questionnaire is empty |
| `PROGRESS_BAR` | «Поведение» | `isProgressBarSticky` «Фиксация при скроллинге» (`{fieldId, isProgressBarSticky:false}`) | ON: the bar stays at the top of the card while the form scrolls (its grid row gets `div.isSticky`, `position: sticky`); OFF: it scrolls away. `params.isSticky` is only a create-time default, ignore it |
| `TAB_GROUP` | settings | `params.showAsStepper` «Показать как степпер» | **nothing on this build** — stored and exported, but no runtime component reads it; the card shows ordinary tabs |
| `TAB_GROUP` | settings (offered only with ≤ 1 tab) | `params.needDisableTabs` «Отключить вкладки» | the tab strip is hidden; the fields of the tab show as plain form fields |
| `TAB_GROUP` | tab strip in the body | `tabs[].isRight` | the tab sits at the right end of the strip |
| `TEXTAREA`, `TEXTAREA_LANG` | settings, 16 checkboxes «Включить настройку '…'» | `params.buttonTypes` = JSON TEXT of an array (`{fieldId, params:{buttonTypes:"[\"bold\",\"table\",\"codeview\",\"height\",\"italic\"]"}}`) | the editor toolbar shows exactly those buttons. Members: `style bold underline italic fontsize color ul ol paragraph table link picture video hr codeview height`; absent = the default ten `bold underline italic fontsize color ul ol table link picture` |
| `DROPDOWN_SINGLE` | option chip in the body / kanban editor | `options[].color` = any CSS colour string — a colour name in any case (`RED`, `green`, `PURPLE`, `PINK`…) or hex (`#0048ff`, `#0f0`); `null` = no colour | the kanban column colour: the column title text and the bar under it, `null` = black title over the default blue bar; a light colour (`YELLOW`, `PINK`) is hard to read — prefer a darker hex; the record card shows the option uncoloured. A `RADIO_BUTTON_GROUP` stores a colour too, and it shows nowhere — no kanban is built on a radio |

- **The gear differs per type.** A checklist's block: «Обязателен один пункт», «Обязательны все пункты»,
  «Добавляемый», «Только для чтения», «Выбор без редактирования», «Не сохранять значение», «Убрать
  заголовок», «Фиксировать при скроллинге» — «Обязательны все пункты» greys out «Обязателен один пункт»,
  «Выбор без редактирования» greys out «Добавляемый» and back. A progress bar's gear has NO common block,
  only «Отображение» (the steps) and «Поведение» (the one checkbox). A `TAB_GROUP`'s gear has only the two
  `params` checkboxes.
- **The constructor sends `params` of a `TAB_GROUP` as booleans** (`{showAsStepper:false, needDisableTabs:false}`),
  the server stores them as strings (`"false"`) — the client reads both.
- **API: `isRequiredAll` and `isSelectOnly` are DROPPED when the field is ADDED** (`addedFieldIds` +
  `editedFields`), like `needMarkNew` and `useAsKeyInMigration`; a second one-key patch stores them.
  `isAppendable`, `isRequired`, `questionnaireIsMultiple`, `isProgressBarSticky`, `params`, `tabs[].isRight`,
  `options[].color` are kept on ADD.
- **Option codes: the server REGENERATES them on ADD** — a dropdown added with `options[].code = "Krasnyi"`
  came back `Krasnyyi`, the transliteration of the label (and «Зелёный» → `Zel_nyyi`: `ё` becomes `_`,
  `MYBPM-IMPORTS.md` §0.20). A patch of an EXISTING field keeps the code sent. Questionnaire, step and tab
  codes are kept on ADD.
- **Record values** (form cycle or §6a): a checklist = JSON text `[{"label":"Пункт 1","checked":true},…]` —
  the whole item list, so a record can carry items of its own; a questionnaire = `[{"rowId","columnId"}]`
  (ids); **a progress bar = a MAP `{"<step code>":"<COLOR>"}`** — `RED GREEN YELLOW BLUE ORANGE PURPLE`,
  a step without an entry stays grey. It reads back as `[{"stepCode","color"}]`, but that array, a
  `{stepId,…}` array or a hex colour sent as the value make `load-field-data` fail for the whole draft
  (trap 50) and validate answers `incorrect_value`. The card has no control for it — a script or this
  API colours the steps.

#### «Единичный выбор» — `RADIO_BUTTON_GROUP` `[C]`

`MYBPM-IMPORTS.md` §3 «Единичный выбор» has the archive side.

- **Over the API** it is the dropdown recipe of R1 with a local list: on the DTO of
  `generate-business-form-field {boId, fieldType:"RADIO_BUTTON_GROUP"}` set `optionSource:"FROM_FIELD"`,
  `refBoId:null`, `options:[{instanceId:null, id, label, labelMap, color, code:null, orderIndex, hiddenInKanban:false}]`
  (ids from `v2/id-loader/load-portion`) and, for an option chosen in advance, `defaultValue: "<option id>"` —
  all stored on ADD; option codes come back generated from the labels (`Da`, `Net`, `Mozhet_byt`) `[C]`. **Set
  the codes by a later EDIT of `options`** (the same option ids, `code` changed; `editedFields: [{fieldId, options}]`)
  and read them back: the stand regenerates the codes a moment after the add, so an EDIT in the very next
  portion save may be overwritten — repeat it after a second until the read-back holds `[C]`. The constructor
  UI sets an option code the same way — a normal portion EDIT of `options`, no setter of its own `[C]`.
- **The gear** of a radio group has only the common block: «Необходимо заполнить», «Только для чтения», «Не
  сохранять значение», «Убрать заголовок», «Фиксировать при скроллинге» — no source switch (dictionary) and no
  «Уникальное». The options are edited in the field body (add / rename / delete / code / tick = default).
- **Default**: a new record's draft carries the `defaultValue` option (`load-field-data` → `storedValue` =
  the option id) and the card shows it ticked; existing records are not filled.
- **Required**: `validate-apply-remove-draft` answers `ALERT_SAVE_BUTTON_NOTIFICATION validate_required_title`
  while nothing is ticked; the card shows the red star.
- **A dictionary does not work on a radio.** `optionSource:"FROM_BO"` + `refBoId` IS stored, but
  `load-field-data` returns `options: []`, the card shows the label and no buttons, and the constructor
  renders it as a local list and silently adds one empty option to it (not saved unless you press СОХРАНИТЬ).
  A value written over the record API (`"0.0"`, the dictionary row's option id) is stored and the registry
  even shows its label — only the card cannot. Use `DROPDOWN_SINGLE` for a dictionary.
- **No kanban on a radio**: `v2/kanban/load-kanban-fields` (PARAMS `{boId}`) lists only the BO's
  `DROPDOWN_SINGLE` fields — empty for a BO whose only lists are radio groups — and the constructor enables
  the «Канбан» tab only when the BO has a dropdown. So `options[].color` of a radio shows nowhere.
- The server validates nothing about the value: `save-field-value` with a string that is no option id is
  stored, and the registry shows the raw string. On the card a ticked radio cannot be unticked (the client
  control only sets).
- The registry column shows the option's label.

#### «История» — `isHistoryTracking` and the BO tab `HISTORY` `[C]`

- **Two switches, both needed.** Per field `isHistoryTracking: true` (a one-key `editedFields` patch through
  `save-business-object-portion`, mirrored into `formFields`; constructor: tab bar on the right of the form →
  «История» → its gear → «Отслеживать изменение полей», a checkbox per field, `changeFieldHistoryTracking` →
  `upsertFieldToEdit`) AND per BO the tab itself: `businessObject.boTabs: [{type: "HISTORY", orderIndex: 1}]` in
  the same portion (switch off = `boTabs` without it + `delBoTabs: ["HISTORY"]`). Tab types `CHAT PEOPLE FILES
  HISTORY PRINT_FORM` (+ `TELEGRAM`/`WHATSAPP`), all of them §5k. In an archive the same is
  `boTabs: {"HISTORY": 1}` (a map) — see `MYBPM-IMPORTS.md` «Field flags».
- **What gets logged**: no tab, no flag → journal empty; tab only → field edits not logged; tab + flag on
  «Текст» → only «Текст» logged, the unflagged «Ответ» edited in the same save is not; flag but tab removed →
  the edit is NOT written at all (turning the tab back on does not reveal it). With the tab on, a NEW record
  also logs `CREATE_BOI` and `ADD_PARTICIPANT` without any flag.
- **Reading the journal**: `v2/boi-event/load-event-page` with `P {boId, boiId, pageId: null}` — PARAMS half
  (a body answers 400 «Required parameter 'boId' is not present»). Answer `{nextPageId, events: [{id, type,
  happenedAt, happenedAtStr, happenedBy: {id, name, …}, oldAndNewValues: {fieldId, label, type,
  oldDisplayValue, newDisplayValue, oldStoredValue, newStoredValue}, …}]}`, oldest first; an empty old value
  reads «Без значения». Event types: `CREATE_BOI ADD_PARTICIPANT DEL_PARTICIPANT UPDATE_FIELD RESTORE_BOI
  ARCHIVE_BOI UNZIP_BOI REMOVE_BOI`.

#### «Название записи» — `titleToShow` / `titleOrderIndex` `[C]`

- **What it is**: the record's name = the title of its card = `v2/business-objects/v2/load-bo-components`
  `P {boId, boiId, boiDialogType: "EDIT"}` → `name` (beside `recordName` = the BO's «название записи»). It is
  the DISPLAY values of the fields with `titleToShow: true`, joined by single spaces in `titleOrderIndex` order;
  empty fields are skipped; no flagged field → `name` = the BO's `name`, NOT its `recordName` (§5j). Phone formatted («+7 (701) 123-45-67»),
  `FULL_DATE` as «01.10.2026 14:31». Every field except `TAB_GROUP` and widgets qualifies, natives included.
- **Setting it**: `v2/business-objects/save-bo-fields-for-bo-name` — `P {boId}`, BODY = an ARRAY of the field DTOs
  (from `load-business-object-by-id` → `formFields`) with `titleToShow` / `titleOrderIndex` changed; answers
  empty. The constructor (record-name chooser in the form header, `boNameSelectField`) sends ALL selected fields
  with the new one at `titleOrderIndex = count`; unselecting sends just that field with `titleToShow: false` (its
  old `titleOrderIndex` stays stored). The flags read back in `formFields` (`null` = never set).
- **When the name changes**: existing records are renamed ASYNCHRONOUSLY ~3 s after the flags change (order swap
  and unflagging alike); a record save renames that record at once.
- **Archive**: the keys travel on `dynamicFields` (export, copy import → same flags and order, new record named
  from them). For a NATIVE the import applies `nativeFields.<TYPE>.titleToShow` but the export writes `false`
  (see `MYBPM-IMPORTS.md` «Field flags» «Название записи»).

#### What the settings actually DO on a record

- A required field is marked with a red `*` on the record card; saving with it empty is refused with the
  dialog **«Внимание — Карточка не соответствует требованиям: 1. Обязательные поля не заполнены»** and the
  field outlined red.
- A duplicate in a unique field is refused with the field-level tooltip **«Ошибка — Продублировано
  уникальное поле»**; the card stays open and nothing is written.
- A read-only field renders as a grey `disabled` input, **and a script still writes it** `[C]`
  (e.g. a button's «На изменение поля» script fills a read-only INPUT_TEXT on the open card). So «Только для чтения» is the right flag for the fields a script fills — the user cannot type
  into them, the script can. Set on an existing BO as a one-key `editedFields` patch
  `{fieldId, isReadonly: true}` (mirrored into `formFields`).
- A `FROM_BO` dropdown lists the dictionary's rows, a
  `FROM_FIELD` one lists its own options — both with a «Поиск» box.


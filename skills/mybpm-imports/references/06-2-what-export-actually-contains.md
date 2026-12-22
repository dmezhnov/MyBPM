## 2. What an export actually contains

**Read this section only when** you start from the user's export, or the spec asks for a BO-level setting (card
tabs, calendar / map / grouping views, sidebar place, company settings, exposed services) — jump to its
subheading. A build from a spec skips it.

- **Only the objects selected at export time.** A one-BO export holds that BO alone. A tool scanning a folder
  of exports must pick the newest archive that actually contains the wanted BO. `[C]`
- **Structure as of export time only.** After renaming/adding/deleting fields take a fresh export: an
  older export lacks the tabs and headings added since and still holds removed fields. `[C]`

#### Taking a fresh export — the minimum `[C]`

Taking an export is a stand operation (`MYBPM-UI-API.md` §5 «Export tab», R4a). For the file it means: the
export page has four baskets — «Бизнес-объекты», «Элементы меню» (`MenuItemStructDto`), «Аналитика» (report
groups, `ReportGroupStructDto`), «Настройки» (one `CompanySettingsStructDto` per ticked kind; its last box,
«Глобальные методы», adds the company-global methods, §5d) — and each BO row three checkboxes **Структура /
Права доступа / Скрипты** = the `BoStructDto` / `AccessStructDto` / `BoScriptVersionsStructDto` +
`ScriptDefStructDto` lines. An export pulls in no BO line for menu items'
BOs, and unconfirmed dependencies do not block it — the archive holds only what the baskets hold.

### What an export carries per BO — the map list `[C]`

A `BoStructDto` has these keys: `oldId code category kind boGroupOldId instanceViewType
bos boTabs printForms name recordName staticValue description orderIndex dynamicFields nativeFields
dictionaryFields actual isCalendarEnabled isMapEnabled isGroupingEnabled isCodeReadonly
chosenAccessRight isTouchEnabled hideAddButtonFromRegistry kanbanCardTemplates timelineTemplates calendarCardTemplates signatures buttons
iframes currentDates captcha currentUser`. The last six are the widget maps (§0.13), `nativeFields`
holds the system fields (§0.12). A key whose value is `null` on the stand is left out: a panel built in
the constructor has no `instanceViewType` at all `[C]`, while one that came in by import carries the `FORM` it was given. The export also writes, after `instanceViewType`, the registry's
default sort **`sortFieldCode`** (a field CODE) + **`sortFieldOrder`** (`ASC`|`DESC`) — absent while the
sort is unset. They travel both ways `[C]`: the export writes the stand's sort, and an archive's pair sets the
stand's `load-bo-table-sort` to that field and order. The same
setting orders a nested table of this BO on another card (`MYBPM-UI-API.md` §5i).

### BO header settings in the archive `[C]`

Six BO-level keys of the header and its gear popover:

| key | values | what it does |
|---|---|---|
| `name` | `{rus: …}` | the BO's name (sidebar, registry title, the record name when no field has `titleToShow`) |
| `recordName` | `{rus: …}` | stored and exported, shown NOWHERE — not even as the fallback record name; the constructor's name input overwrites it with the name |
| `description` | string | the header text under the name |
| `instanceViewType` | `FORM` \| `TAB` | a record opens as a dialog / as a page tab |
| `isTouchEnabled` | boolean, new BO `true` | «Помечать новые (непросмотренные) записи»; gates the unread-counter option of a menu item `[I]` |
| `hideAddButtonFromRegistry` | boolean, new BO `false` | the registry has no create button (Excel import and the API still create) |

- All six round-trip: the export writes them, an import sets them, a re-import of the same `oldId` with
  other values UPDATES all of them.
- **A re-import WITHOUT a key resets it** — `isTouchEnabled` → `true`, `hideAddButtonFromRegistry` →
  `false`, `instanceViewType` → `FORM`, `description` → `null`, whatever the stand had set. Ship every key of §0.4 on every re-import.
- `code`: a re-import of the same `oldId` under another code renames the BO's code (`MYBPM-UI-API.md` «Checking the result of a
  structure import», «Fields are matched by newId») — without the stand's usage analysis, so scripts naming the old code break.
- Stand-side setting of each key: `MYBPM-UI-API.md` §5j.

### BO card tabs in the archive — `boTabs`, `messengerFieldCode`, `whatsAppFieldCode` `[C]`

The record card's right-hand rail (constructor: card editor → `+` on the rail).

| key | values | what it does |
|---|---|---|
| `boTabs` | a MAP `{"<TYPE>": <orderIndex>}`, types `CHAT` «Чат», `PEOPLE` «Люди», `FILES` «Файлы», `HISTORY` «История», `PRINT_FORM` «Печатные формы», `TELEGRAM`, `WHATSAPP` | one icon per tab on the record card, top to bottom by the number. CHAT = the record's chat with its participants, PEOPLE = its participants, FILES = files attached to the record («Загрузить файл»), HISTORY = the change journal (§3 «Field flags»), PRINT_FORM = the print forms (`printForms`, §0.13) |
| `messengerFieldCode` | a field code of this BO; absent when unset | the **Telegram** link field — the field whose value (a login for `INPUT_TEXT`, a phone for `INPUT_PHONE`) ties a record to a messenger chat |
| `whatsAppFieldCode` | the same | the **WhatsApp** link field |

- **Export writes, a copy import sets, all three keys**.
- **A re-import only ADDS tabs and renumbers the listed ones** — it never removes one. An unlisted tab keeps its old
  number, so two tabs may end up sharing one. There is no `delBoTabs` key in the archive: **a tab is removed only on the stand** (constructor trash
  icon or the API, §8 «After the import — the stand-side calls»). So a generated archive should list the FULL set with distinct
  numbers, and a removal is a separate stand-side step.
- **The two link keys, one per messenger** — an export of a BO with only the Telegram link writes only
  `messengerFieldCode`, with only the WhatsApp link only `whatsAppFieldCode`, with neither none of them; an import
  sets `tgLinkFieldId` / `waLinkFieldId` from them. **A re-import WITHOUT them, or with `null`, leaves the stand's
  links alone** (unlike the header keys above, which reset) — so an archive cannot clear a link; do that on the
  stand (§8 «After the import — the stand-side calls»).
- **An export taken seconds after a link change may still carry the OLD link** `[C]` — the stand serves the
  links from a cache that lags a few seconds. Wait ~10 s between changing a link and exporting.
- **`TELEGRAM` / `WHATSAPP` tabs import without any check** — even with no messenger connected and the
  BO not in the company messenger list, the tabs land and show on the card. Without a link field the
  Telegram tab answers «no filed with id =null» on click; with one it is shown disabled. The constructor cannot
  untick such a tab (its checkbox is disabled until the BO is in the company messenger list), so do not ship
  them unless the company uses that messenger.
- Stand side of these keys: `MYBPM-UI-API.md` §5k.

### BO views in the archive — `isCalendarEnabled`, `isMapEnabled`, `isGroupingEnabled`, `groupingInfo` `[C]`

The registry views «Календарь», «Карта», «Группировка» of the BO itself.

| key | where | what it does |
|---|---|---|
| `isCalendarEnabled` | BO | «Календарь» in the registry's view chooser; events on the date fields (`needShowToCalendar`, §3). **Unasked on a BO of visits / appointments / bookings** (запись, визит, встреча, приём, бронь) with a `FULL_DATE`: `true`, plus a calendar menu item beside its list (0.15 «One BO, several items»); the lint of 0.10 reminds of it |
| `isMapEnabled` | BO | «Карта» — one marker per record at its `GEO_POINT` value; the marker popup shows the KANBAN card fields |
| `isGroupingEnabled` | BO | «Группировка» — see the warning below |
| `groupingInfo` | each field | `{"nodeTreeActive": true, "nodeTreeLevel": 0}` = a tree level (a `BO`/`CO` field with `viewType` `SINGLE`/`MULTIPLE`), `{"colToShow": true, "colOrderIndex": 0, "nodeTreeActive": false}` = a column; `{}` = not used |

- All four round-trip: the export writes them, a copy import sets them, **a re-import with `false` / `{}` resets
  them** (and with `true` / the map sets them again). Ship the stand's values on every re-import.
- **A map needs a kanban card template for EVERY `DROPDOWN_SINGLE` of the BO** — not only for a kanban. An archive BO
  with a dropdown and an empty `kanbanCardTemplates` loses its map, its kanban view and the constructor's kanban
  editor to «cardTemplate is null» as soon as it holds a record (0.14). Give each dropdown a template
  (`"<dropdown code>": {"kanbanFields": {"<name field code>": {"cardOrderIndex": 0, "locationType": "HEADER",
  "archetype": "DYNAMIC"}}}`); its fields are what the map popup shows.
- **Grouping renders nothing on this build** — the registry «Группировка» calls server methods that answer 404
  (`MYBPM-UI-API.md` §5l, trap 62). The flag and `groupingInfo` store and travel; do not promise a user a grouping view.
- **The calendar's event-title fields do NOT travel** — no key in the export; a re-import leaves the stand's titles,
  a new BO gets a default. Set them on the stand (`v2/calendar/save-calendar-view-titles`, §8 «After the import — the stand-side calls»). The
  calendar hover card is `calendarCardTemplates`, the Gantt columns `timelineTemplates` (what each does on screen:
  `MYBPM-UI-API.md` §5l). Both travel `[C]`: `calendarCardTemplates {header, content, footer, headerDelFieldCodes,
  contentFieldCodes, footerDelFieldCodes}` — each zone keyed by FIELD CODE, `{"<code>": {"label": "…", "orderIndex": 0,
  "kind": "DYNAMIC"}}`, the header holding one field; the three `*FieldCodes` keys are bookkeeping, write them `{}`
  (the middle one really is spelled `contentFieldCodes`). `timelineTemplates {"<PERIOD field code>": {"columns":
  {"<field code>": {"order": 0, "archetype": "DYNAMIC"}}}}`, and each column field carries `gantTableLocations
  {"<PERIOD field code>": {"colToShow": true, "colOrderIndex": 0}}` (other fields `{}`). A new BO gets both as shipped;
  **a re-import MERGES per field and never removes** — a listed field is added or updated, an unlisted one stays with
  its old order, empty zones and `timelineTemplates: {}` change nothing `[C]`. A card field or a Gantt column is removed
  only on the stand (`MYBPM-UI-API.md` §5l).
- Nothing checks that a map has a `GEO_POINT` or a grouping a reference field — the flag is accepted either way.
- Generator: `tools/make-probe-archive.bun.ts --calendar --map --grouping`, a level by
  `--field "Связь:BO@<boId>@Code!viewType=SINGLE,groupingInfo.nodeTreeActive=true,groupingInfo.nodeTreeLevel=0"`.
  Stand side: `MYBPM-UI-API.md` §5l.

### BO place in the sidebar — `boGroupOldId`, `orderIndex`; clones and the iframe URL do not travel `[C]`

Where the BO sits in the constructor's left list.

| key | what it does |
|---|---|
| `boGroupOldId` | the group line this BO belongs to (§0.3); the group is matched by its `code` |
| `orderIndex` | the BO's place inside its group, ascending |

- **A re-import MOVES an existing BO** into the archive's group and to the archive's `orderIndex` — the BO left the
  group it was in on the stand.
- **A re-import WITHOUT `orderIndex` writes `null`** — the BO jumps to the top of its group. Always ship a number.
- **The §0.4 template value 47480000 is shared by every archive BO.** BOs with equal values cannot be reordered
  between each other in the sidebar (the drag sends the neighbours' midpoint — the same number — and the row falls back
  on reload; `MYBPM-UI-API.md` trap 64). Give each BO its own value: one above the last BO of the target group
  (`load-business-object-groups {forEdit: true}` lists them with their `orderIndex`), e.g. +1000 per BO.
  Generator: `tools/make-probe-archive.bun.ts --bo-order <n>`; the validator warns on 47480000 and fails on `null`.
- **A stand export of a BO from a group WITHOUT a code writes a group line WITHOUT `code`** (e.g. «Другое»
  `code: null`). Re-importing that export as is would rename one fixed stand group (§0.3, §8) — the validator stops it
  (FATAL). Point the line at a group that has a code before re-importing.
- **Not in the archive** (stand-only, `MYBPM-UI-API.md` §5m): the create-record iframe token (no key; a copy has
  none), and «Дублировать» — the stand's clone is a separate call; an archive copy is the archive route to the same
  result (copy the export, new `code` and `name`, fresh `oldId`/`newId`s).

### Company settings that name a BO — none travel WITH THE BO `[C]`

Some company-wide «Настройки» pages keep lists of BOs. They are stored per company, keyed by the BO's STAND id, and
**the BO's own archive carries none of them**: a stand export of a BO that is on every list below (with structure, rights and scripts) has no key for any of them, and a re-import of that BO leaves all of them in place.
**But they may travel as a company-settings line** — see «Exposed services» below: the export screen has a
settings basket whose ticked kinds export as `CompanySettingsStructDto` lines, and that line's payload has keys for
physical removal (`boiDeleteSettings`), messengers and offline (`offlineViewBoAllowCodes`, by BO code). Run for every
kind — physical removal and offline travel by BO code, the messenger lists do NOT: see «The other
company-settings kinds» below.

| setting | what it does to the BO |
|---|---|
| «Физическое удаление» | a rule that deletes the BO's live records for good, N days after creation and/or when a dropdown field changes to a value |
| «Оффлайн режим» — view / edit lists | the BO is available in the mobile offline mode |
| «Мессенджеры» → «Выбор бизнес-объекта» (Telegram / WhatsApp) | adds the messenger's tab to the record card (`boTabs`) |
| «Мессенджеры» → chat registry | the BO becomes the chat registry and **is renamed «Реестр чатов» by the server** |

So after importing BOs that need any of these, set them on the target stand — `MYBPM-UI-API.md` §5n has the calls;
the BO ids come from the stand after the import (§0.2a). Two side effects cross back into the archive's world:
- a BO allowed for a messenger gets its TELEGRAM / WHATSAPP tab on the stand, and the next export of that BO carries
  it in `boTabs` (§2 «BO card tabs») — so a re-import of that export re-adds the tab even where the messenger list
  does not name the BO;
- the chat registry rename lands in the next export's `name` / `recordName` / `description`; conversely a re-import
  of the BO's own archive puts the archive's name back while the BO stays the registry.

«Мобильное приложение» looks like it has a BO list (`importBoAllow`) but all its lists are org units, not BOs. They travel as the `MOBILE` kind (below).

### Exposed services («Выставление сервисов») — a `CompanySettingsStructDto` line `[C]`

«Настройки → Выставление сервисов» turns a BO into a public HTTP endpoint: a call to
`https://<stand>/api/v1/script/service/<COMPANY CODE>/<entry point>` (or `…/service_test/…` for the TEST script
version) creates one record of the service BO, copies the request into mapped fields, runs the BO's
«Создание» hook, and answers with the record's result fields. It needs NO token unless the row is «Защищённый»
(`isProtected: true`): then only a call with the header `API_TOKEN: <a user's API token>` of a user of the same
company gets through, any other answers 401 and creates no record `[C]`. Runtime, slots, headers, the API and the
traps: `MYBPM-UI-API.md` §5o. The essentials for building one:
- the service BO needs text fields for the request (body, content type, method, mode, two error fields) and for the
  answer (text, content type), an `INPUT_NUMBER` for the status code, and a «Создание» script that sets at least the
  status code (≥ 100; empty → 501) and the answer text / content type (plain `BlockAssign`s, §0S.7);
- do NOT map the file slot unless the script always produces a file (mapped and empty → 500);
- a FILE answer `[C]`: map RESULT_FILE to a single-mode FILE_UPLOAD and assign to its `#Значение`
  `F-writeToFile-K-FIX-T-String` (text) or `F-textToFile-K-FIX-T-String` (Base64 → binary), both with
  `argExprIds:{fileName}`; the body is then the file (RESULT_TXT ignored), sent as an attachment whose Content-Type
  comes from the file NAME's extension (RESULT_CONTENT_TYPE ignored) — a name without a known extension (`x.xyz`,
  `x`) fails with `NoFileMimeType` → 500 (trap 36);
- the request body must be empty or a JSON object (anything else → 500 before a record exists); query parameters
  fill fields by field CODE; a FULL_DATE header takes only the RFC 1123 HTTP date; header values must be ASCII.

**In an archive** the rows are NOT part of the BO line. They come from the export screen's company-settings basket
(kind `SCRIPT_SETTINGS`) as one line holding **every row of the company**:

```json
{"@class":"kz.greetgo.mybpm.reg.structure.model.dto.CompanySettingsStructDto","kind":"SCRIPT_SETTINGS",
 "payloadJson":"{\"boiDeleteSettings\":[],\"telephonyIsActive\":false,\"telephonyCompanySettings\":[],\"messengerTypes\":{},\"messengerCompanySettings\":[],\"otpAuthSettings\":[],\"geoMapTypes\":{},\"geoMapCompanySettings\":[],\"scriptControllerSettings\":[{\"serviceBoCode\":\"Proba_servisa_2026_10_01\",\"orderIndex\":20000.0,\"entryPointTemplate\":\"proba-servisa\",\"baseFields\":{\"INPUT_TXT\":\"Vhodyaschiyi_tekst\",\"INPUT_CONTENT_TYPE\":\"Tip_vhodyaschego\",\"METHOD\":\"Metod\",\"MODE\":\"Rezhim\",\"REQUEST_ERRORS\":\"Oshibki_zaprosa\",\"SCRIPT_ERRORS\":\"Oshibki_skripta\",\"RESULT_TXT\":\"Tekst_rezultata\",\"RESULT_CONTENT_TYPE\":\"Tip_rezultata\",\"RESULT_CODE\":\"Kod_rezultata\"},\"headerFields\":{\"X-Proba-Text\":\"Zagolovok_tekst\"}}],\"inMigrationAllowBoExports\":[],\"outMigrationAllowBoExports\":[],\"offlineViewBoAllowCodes\":{},\"offlineEditBoAllowCodes\":{}}"}
```

- `payloadJson` is a JSON **string**. Everything is by CODE: `serviceBoCode` = the BO code, `baseFields` = slot →
  field code (slots: `INPUT_TXT, INPUT_CONTENT_TYPE, METHOD, MODE, REQUEST_ERRORS, SCRIPT_ERRORS, RESULT_TXT,
  RESULT_FILE, RESULT_CONTENT_TYPE, RESULT_CODE`; an unmapped slot is left out), `headerFields` = header name →
  field code, `isProtected` = «Защищённый» (above). The other keys of the payload export empty, and the import of a
  `SCRIPT_SETTINGS` line leaves the stand's other settings alone.
- A settings-only archive (this one line + `metadata.mybpm` `objectCount-1`) imports: the analyzer shows one item
  «Выставление сервисов», `structTypes ["SETTINGS"]`, `settingsState "UPDATE"`; the BO may come in the same archive
  or already be on the stand.
- **Apply REPLACES the stand's whole list** — a row the archive does not list is DELETED, and every row is recreated
  under a new id. So start from a fresh stand export of this kind and add/edit rows in it; never ship only your own row
  to a stand that already exposes services.
- **Do not count on rollback**: it brings the old rows back, but with field codes where field ids belong — every
  restored service then answers 200 with an empty body until its slots and headers are re-saved through the API
  (`MYBPM-UI-API.md` §5o, trap 67).

### The other company-settings kinds — what each line carries and what its import does `[C]`

A settings line is always
`CompanySettingsStructDto {kind, payloadJson}` (`payloadJson` a JSON STRING); next to it the export puts a
`CompanyMetadataStructDto` line, and for every ORG UNIT a kind names, an `ExportStructInstanceDto` record line of that
unit (`boCode` `Department` / `PersonGroup`, `fieldMap` with `name` and the unique `ID`, `sources [{sourceType:
"SETTINGS", settingsInstanceSource:{settingsKind}}]`). The import of a unit's line finds the existing unit — no
duplicate is created. Each kind shows in the analyzer as one item named after its settings page, `structTypes
["SETTINGS"]`. **How an import treats what the stand already has differs per kind** — read the row before shipping:

| kind | payload key(s) (only what the kind fills) | import does |
|---|---|---|
| `PHYSICAL_REMOVAL` | `boiDeleteSettings: [{boCode, liveTimeEnabled, liveTimeDays, settings: {<condition id>: {fieldId: <FIELD CODE>, onFieldStoredValue: <option id>, fieldType: "DROPDOWN_SINGLE"}}}]` | **upsert by BO code**: updates the days / flag / conditions of a listed BO, adds a new one, **never removes** — a rule on a BO the archive lacks survives, an empty list changes nothing |
| `OFFLINE` | `offlineModSettings {isActive, dayNumbersUntilReset, maxCountOfflineInstances, nestedLevel: "NONE"\|"FIRST", offlineModAllow: {"D-<dept id>": {displayName}}, viewBoAllow / editBoAllow: {<BO id>: 1}}`, `offlineViewBoAllowCodes` / `offlineEditBoAllowCodes: {<BO code>: 1}` | **replaces**: both BO lists, the org-unit list and the numbers become the archive's. BOs are resolved by the `*Codes` maps — the id maps are ignored, an unknown code is silently dropped |
| `MOBILE` | `mobileSettings {screenshotAllow: {"D-<id>": {displayName}}, …}` — only the non-empty lists of the seven (all org units); an all-empty kind exports `{}` | **replaces** the lists (a unit on another list of the stand was removed) |
| `OTP` | `otpAuthSettings: [{isActive, actual, canChange, createInCurrentCompany, personGroupIds: {<group id>: <name>}}]` — **the department is NOT exported** | recreates the OTP row (new id), restores the groups; an empty list does NOT switch OTP off |
| `LANGUAGES` | `languageMap {<LANG>: {code, displayName, shortName, orderIndex, isActive, isDefault}}` | **replaces**: names, order, active flags and the default language become the archive's; **a language the map lacks is switched OFF** — never ship a partial map. The import also writes a `languageTag` (`en-US`, `ru-KZ`, `kk-KZ`) into every language, and later exports carry it |
| `AUDIT_TRAIL` | `audBoiSettings {audBoCode, actual, audFieldIds: {<slot>: <FIELD CODE of the journal BO>}, loggingBoCodes: [<BO code>…], retentionDays}` — ONE object | **overwrites the FIRST row** of «Аудиторский след» whatever its journal is; the stand may hold several rows (the export carries only the first, the others neither travel nor are touched). A slot the archive lacks keeps its old field id — so an archive for another journal BO leaves the first row half-pointing at the old journal |
| `MIGRATION_MONITORING` | `pgMigrationSettings {actual, monitorBoCode, fieldMap: {<slot>: <FIELD CODE>}}` | sets the monitor BO and the slots by code (switches the BO); an archive without `monitorBoCode` leaves the stand's monitor in place |
| `NAVIGATOR` | `geoMapTypes {GOOGLE_MAP: 1}`, `geoMapCompanySettings [{id: "GOOGLE_MAP-<company id>", fieldValues: {}}]` — **the API key is NOT exported** | applies `fieldValues` when they are there (a key typed into the archive by hand was applied), leaves the stand's key alone when they are empty |
| `MESSENGER` | `messengerTypes {TELEGRAM: 1}` = which messengers are switched on; `boAllow` / `userAllow` and the chat registry are NOT exported | **nothing** on a stand without a connected messenger (`messengerCompanySettings` empty): it neither switched Telegram on nor an empty map switched WhatsApp off |
| `SCRIPT_SETTINGS` | `scriptControllerSettings` | replaces the whole list — «Exposed services» above |
| `TELEPHONY`, `IN_MIGRATION`, `OUT_MIGRATION`, `APPEARANCE` | `telephony*` / `in/outMigrationAllowBoExports` / nothing | unverified `[U]` (needs a telephony provider / Kafka); APPEARANCE belongs to one company per stand |

Rules that follow:
- **Ship a settings kind only from a fresh export of the TARGET stand's own state, edited** (the «Настройки» basket,
  §2 «Taking a fresh export — the minimum») — the replacing kinds
  (OFFLINE, MOBILE, LANGUAGES, SCRIPT_SETTINGS) delete what the archive lacks, and AUDIT_TRAIL hits the first row.
- What never travels and must be set on the target stand by API (`MYBPM-UI-API.md` §5n): the OTP department, the
  Google Maps key, messenger BO / user lists and the chat registry, every audit row but the first.
- Org-unit ids (`D-<id>`, group ids) are stand ids; the record line next to them lets the import find the unit by
  its unique `ID` field — across stands this is `[U]`.
- **No import removes** a physical-removal rule, an OTP row, a navigator row or a migration monitor; and the API
  cannot unset the migration monitor either (`monitorBoId` null / `""` → error). Before importing a kind onto a
  stand that should stay clean, export that kind first so you can put it back.

**Export ids are regenerated on every export** `[C]` — exporting the same BO twice gives different
`oldId` / `newId` / widget ids, and none of them is the stand's real id. Deterministic ids are
worth deriving in a GENERATED archive (§0.7, so that a re-import updates instead of forking), but never
expect a downloaded export to carry them.

Besides the BO lines an export may carry, per BO, a `BoScriptVersionsStructDto` plus one
`ScriptDefStructDto` per non-empty script (the «Скрипты» checkbox of the export basket, §5d), an
`AccessStructDto` (§7) and `ExportStructInstanceDto` record lines (§5, §5c). Menu items are NOT per BO:
they come from a basket of their own on the export screen and arrive as `MenuItemStructDto` lines (§5e).

An export also starts with a `CompanyMetadataStructDto` line — `{personBoId, departmentBoId,
personGroupBoId}` — stand ids that differ per stand and over time
`[C]`, so read them off a fresh export.


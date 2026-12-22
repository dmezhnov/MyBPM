### 5n. Company settings that name a BO — physical removal, offline, messengers `[C]`

«Настройки» (`/settings?settingsOpenPageUrl=<page>`) holds a few company-wide pages whose lists name BOs. None of
them is part of the BO: they are stored per company, keyed by the BO's stand id, **no archive carries them** (an
export of the BO with structure + rights + scripts has no trace of any of them, and a re-import of the BO leaves them
in place — `MYBPM-IMPORTS.md` §2 «Company settings that name a BO»). Set them on the target stand after the import,
by API or UI. Every save is a BODY, every answer `""`; a loader reflects the save at once.

| page (`settingsOpenPageUrl`) | load | save | per-BO content |
|---|---|---|---|
| «Физическое удаление» (`physical-remove`) | `v2/company/load-physical-remove-settings` | `v2/company/save-physical-remove-settings` B `{boSettings:[…]}` — the WHOLE list, what is left out is dropped | one rule per BO, below |
| «Оффлайн режим» (`offline`) | `offline/settings/all-offline-mod-settings` | `offline/settings/save-offline-mod-settings` B `{offlineModActive, dayNumbersUntilReset, nestedLevel, maxCountOfflineInstances, addOfflineAllow, deleteOfflineAllow, addViewBoAllow, deleteViewBoAllow, addEditBoAllow, deleteEditBoAllow}` — add/delete deltas | `viewBoAllow` «Список бизнес объектов для просмотра», `editBoAllow` «… на создание/редактирование»; items `{boRecord:{id,name}, displayName}` |
| «Мессенджеры» → «Использование» (`messenger`) | `messenger/settings/load-messenger-bo-settings` P `{messengerType}` | `messenger/settings/save-messenger-bo-settings` P `{messengerType}` B `{isActive, boAllow, delBoAllow, userAllow, delUserAllow}` — deltas | `boAllow` «Выбор бизнес-объекта», items `{id, name}` |
| «Мессенджеры» → chat registry | `messenger/settings/load-messenger-chat-registry-settings` P `{messengerType}` | `messenger/settings/save-messenger-chat-registry-settings` P `{messengerType}` B `{chatRegistryBoRecord:{id,name}\|null, isCreateUnique}` | one BO per messenger, below |

`messengerType` is `TELEGRAM` or `WHATSAPP`. The record `name` you send is cosmetic — the loaders always return the
BO's current name. **While a messenger is not connected** (`load-messenger-bo-settings` → `isConnected: false`; the
«Подключение» tab asks for the phone, App id and App Hash id) its «Использование» tab is disabled `[C]` — the checkbox
and «Выбор бизнес-объекта» do not react; only the API above writes `boAllow` and `isActive` then.

**Switching a messenger on creates its chat registry** `[C]`: the first `save-messenger-bo-settings` with
`isActive:true` (connected or not) creates a GENERAL BO «Реестр чатов - <Messenger>» (code
`Chat_Registry_<TYPE>`, group «Общее», the messenger's tab on its card; fields phone, «Дата отправки последнего
сообщения», last message text, ФИО (required), messenger type, login), adds a TOP-LEVEL menu item for it (the
messenger's logo icon, selective rights) and makes it that messenger's registry. `isActive:false` removes the menu
item; the BO and the registry pointer stay, and the next `isActive:true` brings the same menu item back (moved to
the end) on the same BO. **The third sub-tab «Реестр чатов»** shows on messenger X only while ANOTHER messenger is
active (`load-messenger-data` → `settingsTabs` gains `CHAT_REGISTRY`) `[C]`.

**Physical removal** — one entry per BO: `{record:{id,name}, daysAfterCreation, daysAfterCreationEnabled,
afterChangeFields:[{id, fieldId, fieldLabel, newValue, newDisplayValue}]}`. The page warns «Внимание, актуальные
записи будут удалены безвозвратно!»: live records are deleted for good «Спустя N дней с момента создания» (when
enabled) and/or «При изменении значения поля <F> на <V>». Only `DROPDOWN_SINGLE` fields are offered
(`v2/business-objects/load-bo-field-records P {boId}` filtered by type; options from `load-bo-field-options P {boId,
fieldId}`); `newValue` is the option id, the condition `id` is any 10-char client id. The UI lists only `GENERAL` BOs
that are not panels. A rule saved by API shows in the UI unchanged. **The removal is NOT immediate** `[C]`: records matching a rule (even «Спустя 0 дней») stay live for at least ~25 minutes after the save; the purge runs on a server schedule whose period is unknown `[U]` — do not test a rule on records you need, and expect no visible effect right after saving.

**Offline** — the two BO lists are shown only while «Включить использование оффлайн режима» is ticked (the page
reads the stored lists even when the mode is off, and the API stores them with `offlineModActive:false`). «ОТМЕНИТЬ»
on that page reloads the whole page. The two delete deltas take the BO as `{id, name}` — sending the shape the loader returns (`{boRecord:{id,name}, displayName}`) fails with a `NullPointerException` («offlineModSettings_viewBoAllow__del(... String boId==null ...)») `[C]`. `addOfflineAllow` («Разрешено использовать оффлайн режим») is a list of ORG
UNITS, not BOs.

**Messenger «Выбор бизнес-объекта» (`boAllow`) ADDS the messenger's tab to the BO's card** — `boTabs` gets
`{type:"TELEGRAM"|"WHATSAPP", orderIndex:5}` at once, and `delBoAllow` removes that tab again. That is the
server-side link between this page and §5k; it works with the messenger switched off (`isActive:false`).

**The chat registry BO is RENAMED by the server** `[C]` — `save-messenger-chat-registry-settings` with a BO rewrites
that BO's `name`, `recordName` (all four languages: «Реестр чатов» / «Chat registry» / «Чат тізімі» / «Chat tızımı»)
and `description` («Реестр чатов»); fields, code and tabs stay. And **it cannot be unset**: the UI's «unselect» sends
`chatRegistryBoRecord:null`, the server answers `""` and keeps the old BO. `isCreateUnique:true` together with a BO is
refused («You can not register exists ChatRegistryBo and create unique ChatRegistryBo at the same time»); alone it
makes the server create a new registry BO `[I]`. The UI's picker lists only
`messenger/settings/load-chat-registry-business-objects` — the registry BOs of the OTHER active messengers `[C]` —
so an ordinary BO can be made the registry only through the API. A re-import of the registry BO puts the archive's name back; the registry pointer
stays. Trap 66.

**Not per BO, despite the inventory names** `[C]`: «Мобильное приложение»
(`v2/company/all-mobile-settings` / `save-mobile-settings`) — all seven lists, `importBoAllow` included, are ORG-UNIT
lists (who may take screenshots, copy, import, download…), not BO lists.

**Unverified** `[U]`: «Телефония» (`v2/telephony/settings/load-telephony-bo-settings P {type}` — `callOpenBoRecord`, the BO
a call opens, plus field lists) and «IN/OUT Миграция» (`kafka_migration/settings/load-{in,out}-migration-settings`,
allowed BOs) need a configured telephony provider / Kafka; without a provider `all-telephony-settings`
answers NPE «Провайдер телефонии отсутствует».

**«No archive carries them» holds for the BO's OWN export only.** The export screen has a
third basket, company settings (`struct/load-settings-export-kinds` → 14 kinds: `LANGUAGES, MOBILE,
PHYSICAL_REMOVAL, TELEPHONY, OFFLINE, IN_MIGRATION, OUT_MIGRATION, MESSENGER, OTP, NAVIGATOR, AUDIT_TRAIL,
MIGRATION_MONITORING, SCRIPT_SETTINGS, APPEARANCE`), and a ticked kind exports as a `CompanySettingsStructDto` line
(`SCRIPT_SETTINGS`: §5o). The line's payload has the keys `boiDeleteSettings`, `messengerTypes`,
`messengerCompanySettings`, `offlineViewBoAllowCodes`, `offlineEditBoAllowCodes` (BOs by CODE); what each kind
does on import is the next paragraph — **the messenger lists do NOT travel.**

**Every kind of the settings basket, imported back** `[C]`: per kind, what the line carries
and whether an import replaces, merges or ignores — the table in `MYBPM-IMPORTS.md` §2 «The other company-settings
kinds». In short: OFFLINE, MOBILE, LANGUAGES and SCRIPT_SETTINGS **replace**; PHYSICAL_REMOVAL **upserts by BO code and
never removes**; OTP recreates its row but loses the department; AUDIT_TRAIL overwrites the **first** audit row only;
MIGRATION_MONITORING sets the monitor by code; NAVIGATOR does not export the Google key; MESSENGER exports only the on/off
map and its import did nothing. The import of an archive is the §5 cycle; a settings-only archive with one kind takes
~10–20 s, so drive it fire-and-forget from the page (§10, the in-page call time limit).

The pages behind the other kinds (saves answer `""`):

| page | load | save |
|---|---|---|
| «Поддержка языков» | `v2/company/all-languages` → `[{language, code, orderIndex, isDefault, isActive, displayName, shortName}]`; `default-language` → `"ENG"`; `system-languages` = the active ones | `v2/company/language-add` B = the WHOLE list in that shape (the UI sends every language, `isActive` per row); `language-remove P {language}` |
| «Мобильное приложение» | `v2/company/all-mobile-settings` → seven org-unit lists | `v2/company/save-mobile-settings` B deltas `add<List>` / `del<List>` for `ScreenshotAllow, CopyAllow, ImportBoAllow, DownloadFileAllow, DownloadPrintFormAllow, DownloadReportAllow, MobileAllow`; add items `{orgUnitId:{id,type}, displayName}`, del items `{id, type}` |
| «OTP-аутентификация» | `v2/company/get-otp-settings` → `{id, department, personGroups, isActive, createInCurrentCompany, …}` (`id` null = no active row); `v2/auth/has-otp-settings` → `true` while a row is active (the login page then shows an OTP tab) | `v2/company/save-otp-settings` B `{id, isActive, createInCurrentCompany, departmentId, personGroupsToAdd:[{id,name}], personGroupsToDel:[…]}`; `id:null` CREATES a row; **`isActive:false` with the row's `id` switches it off** — the row stays in the database (`actual:false`) and `get-otp-settings` answers `id:null` again; no call deletes a row. Trap 102 |
| «Навигатор» (`geo-map`) | `geo-map/settings/load-geo-map-company-fields P {geoMapType:"GOOGLE_MAP"}` (field `api_key`), `load-geo-map-company-field-values P {geoMapType}` → `[{code, value}]`; `google-map/connect-to-google-map` B `{code:"api_key", value}` → `true`/`false` = a real Google geocoding call with that key | `save-geo-map-company-field-values P {geoMapType} B [{code:"api_key", value}]` (`value:null` clears; on the favicon page the save answers a websocket «No session» error AFTER storing) |
| «Аудиторский след» | `aud-boi-settings/load-table-records` → rows `{id, historyBoRecord, audBoList, latestHistoryPeriodDays}`; `load-fields` (11 slots); `load-field-values P {recordId}` → `[{code, value:<field id>}]` | `save-aud-settings` B `{id, historyBoId, audBoIdList, latestHistoryPeriodDays}` (the row's own shape → NPE «audBoIdList is null»); `save-field-values P {recordId} B [{code, value}]`; `create-table-record`, `remove-table-record P {recordId}`. The BO list behaves as a set (order not kept) |
| «Мониторинг миграции» | `pg-migration-settings/load-settings` → `{monitorBoRecord}`; `load-fields` (9 slots); `load-field-values` | `save-settings` B `{monitorBoId}` — **cannot be unset** (`null` ignored, `""` → `IllegalId`, no key → NPE); `save-field-values` B `[{code, value:<field id or "">}]` |

Offline shapes: `nestedLevel` is the enum `NONE` / `FIRST` (a number → 400 «Failed to read request»); the add
deltas take `{boRecord:{id,name}, displayName}` for BOs and `{orgUnitId:{id,type}, displayName}` for org units, the
delete deltas `{id, name}` / `{id, type}`. Messenger `userAllow` / `delUserAllow` take org-unit records
`{id, type, name}`. Org units for any of these: `v2/business-objects/load-org-unit-record-list P {filter:{searchText,
types:["DEPARTMENT"|"GROUP"|"PERSON"]}, skipFirstCount:0}`.

**The settings pages in the UI** `[C]`. The left menu of «Настройки» and its slugs
(`/settings?settingsOpenPageUrl=<slug>`; the shell appends `&formType=import`): `language`, `mobile`,
`physical-remove`, `telephony`, `offline`, `in_migration`, `out_migration`, `import_export` (§5), `messenger`,
`otp-auth`, `geo-map` («Навигатор»), `aud-boi` («Аудиторский след»), `pg-migration` («Мониторинг миграции»),
`script` (§5o), `script-browser`, `global-script-methods` (§5g), `appearance`. A wrong slug shows the empty
settings shell; when a right one stays blank, click its menu item. What the pages share: an edit sends nothing,
the СОХРАНИТЬ / ОТМЕНИТЬ bar appears on the first change, and ОТМЕНИТЬ writes nothing (a reload or a local
reset). A «Никому» link is an org-unit picker — search «Какой элемент хотите найти?», «Выбрать все», a checkbox
per unit (icon, name, e-mail), `v2/org-unit/load-filtered-org-units P {filter?, chosenOrgUnitIds} B {limit:20,
offset:0}` on open and on each search; ticked units become chips with ×, and the link turns into a ⊕ right of
the label. Pickers close on a click outside; Escape closes some and not others — do not rely on it.

| page | controls → calls |
|---|---|
| «Физическое удаление» | «Бизнес-объекты:» ⊕ → search + a checkbox list of GENERAL non-panel BOs (`v2/business-objects/load-bo-records-for-drag`); a tick adds a row with a trash, no call. A row click → `load-bo-field-records P {boId}` and the pane «Настройка удаления:»: «Спустя [N] дней с момента создания [checkbox]» (unticked = the input disabled, its value still sent), «⊕ Добавить условие на изменение поля» → «При изменении значения поля <Выберите> на <Выберите> ⓧ» (field: a radio list of `DROPDOWN_SINGLE` fields; value: `load-bo-field-options`). The trash → «Удаление элемента» ДА / НЕТ, local only. «Сохранить» → `save-physical-remove-settings` with the whole list (each BO as the picker's full record), then the page reloads and the selection resets. A condition left without a field or a value is sent as `{id}` and dropped by the server. «Отменить» = reload |
| «Оффлайн режим» | the checkbox «Включить использование оффлайн режима:» (no call) shows «Активность записи в оффлайн режиме: [N] день», «Разрешено использовать оффлайн режим:» (org-unit picker), the two BO lists «Выберите» (a checkbox list WITHOUT search of every BO, system kinds included: `v2/business-objects/load-bo-records-for-offline P {onOpenOrClose:true} B {limit:20, offset:0}`), «Уровень вложенности:» Нет / Первая (= `NONE` / `FIRST`; the UI cannot write `null`), «Максимальное кол-во доступных инстанций:» [N]. СОХРАНИТЬ → `save-offline-mod-settings` with the chips' add / delete deltas; unticking the mode sends `offlineModActive:false` and keeps the lists |
| «Мессенджеры» | `load-messenger-data` → per messenger its sub-tabs (`CONNECTION`, `USAGE`, `CHAT_REGISTRY` as above); tabs TELEGRAM / WHATSAPP. «Подключение»: Телефон *, App id * (8 digits), App Hash id * (≤ 32), «Подключить Телеграмм» (disabled while empty). «Использование»: disabled until connected (above). «Реестр чатов»: «Существующие чаты реестра:» ⊕ / «Выберите:» → a single-choice list of `load-chat-registry-business-objects`, the chosen BO = a chip with ×; the checkbox «Автоматически генерировать новый реестр чатов:» drops the chosen BO; СОХРАНИТЬ is disabled unless a BO is chosen or the box is ticked (the UI cannot send «no registry») → `save-messenger-chat-registry-settings` `[I]` — it renames the BO (above) |
| «Мобильное приложение» | seven rows «label:» + «Никому» (org-unit picker): «Разрешено пользоваться приложением» (`mobileAllow`), «Снимок экрана (только для Android)», «Копирование в буфер обмена», «Загрузка файлов в систему» (`importBoAllow`), «Выгрузка файлов из системы», «Выгрузка печатных форм», «Выгрузка отчетов в файл». СОХРАНИТЬ → `save-mobile-settings` with the deltas of all seven |
| «Поддержка языков» | «Все языки» (pencil, name, drag handle; the active ones greyed) and «Языки системы» (radio = default, name; a trash on hover). A double-click (or a drag) on a row of «Все языки» → `language-add` with the WHOLE list at once; the trash → `language-remove P {language}` at once, no confirm. The default language cannot be removed (a client message, no call) `[I]`; the radio, a drag inside «Языки системы» and the pencil popover («Изменение названия», «Изменение обозначения», «Изменение кода языка», СОХРАНИТЬ) all send `language-add` `[I]`. With more than one active language the header gets a language switcher (globe) |
| «OTP-аутентификация» | «Включить использование OTP» and «Создать нового пользователя в текущей компании» (disabled until the first is ticked); the second shows «Выберите департамент:» (single) and «Выберите рабочую группу:» (multi) — lists from `v2/org-unit/load-departments-by-company-id` / `load-person-groups-by-company-id`, loaded once with the page, empty when the company has none. СОХРАНИТЬ → `save-otp-settings`; **the page does not re-read after the save** — trap 102. OTP is a sign-in by phone + SMS code that creates a NEW external user in the chosen department / groups; it is not a second factor of the password login `[I]` |
| «Навигатор» | the tab «Google Maps», «Ключ API *», «Подключить Google Map» + a status icon; a stored key is checked on load (`connect-to-google-map`, a refused key = a warning icon). **СОХРАНИТЬ stays disabled until «Подключить Google Map» succeeded** with the typed key (> 8 characters) — the UI saves only a key Google accepts. Emptying the input hides the bar: the key cannot be cleared in the UI, only by the API (`value:null`) |
| «Аудиторский след» | «Добавить» (⊕) → `create-table-record` AT ONCE (an empty row) and opens its editor (a row click opens it too): left «Аудиторские объекты» ⊕ (a checkbox list of every BO → chips) and «Период хранения истории» [N]; right «Объект хранения истории» (a radio list of every BO, system kinds included → `load-bo-field-records`) and the 11 slots (a radio list of that BO's fields of the slot's type → a chip). «Сохранить» → `save-field-values P {recordId}` (filled slots only), then `save-aud-settings`; the row reads «<history BO> \| <audited BOs> \| <days>». «Отменить» closes the editor and stores nothing (the empty row from «Добавить» stays). The row's «−» (shown on hover, §10) → «Удаление элемента» Да / Нет → `remove-table-record` |
| «Мониторинг миграции» | «Объект мониторинга миграции» «Выберите» → a radio list of GENERAL BOs only → `load-bo-field-records` and 9 slots (Идентификатор, Статус, Задача, Количество уже смигрированных, Общее количество, Идентификатор миграции, Ошибка при исполнении задачи, Начало задачи, Окончание задачи) + Сохранить / Отменить. Сохранить → `save-field-values` (no `recordId`), then `save-settings {monitorBoId}` `[I]`; picking another BO resets the slots. Once saved, the monitor cannot be unset — neither in the UI nor by the API. «Отменить» = reload |

### 5o. «Выставление сервисов» — a BO as a public HTTP endpoint `[C]`

`/settings?settingsOpenPageUrl=script` («Выставление сервисов», header «Список выставления сервисов»). Each row
binds an **entry point** to a **service BO**: every HTTP call to
`https://<stand>/api/v1/script/service/<COMPANY CODE>/<entry point>` (work scripts) or
`…/api/v1/script/service_test/<COMPANY CODE>/<entry point>` (TEST script version) **creates one record of that BO**,
copies the request into it, runs the BO's «Создание» hook (`onInstanceCreationId`), and answers with fields of
that record. **An ordinary row needs no token and no login** — anyone who knows the URL creates records; treat
its entry point as public. **A «Защищённый» row (`isProtected: true`)** `[C]` lets a call through only with the
header `API_TOKEN: <a user's API token>` (§1) of a user of the service's company; anything else — no header, a
made-up value, a session token in `API_TOKEN`, the API token in the `token` header — answers 401 «Для защищённого
сервиса требуется действительный API-токен компании» and creates NO record (the check runs first). A session
token in the `token` header does get through. The company code is the tenant's code (the dialog prints both URL
paths).

**The row** (dialog: «Точка входа» input, «Защищённый», «Бизнес-объект» picker of every BO, the system kinds
Аккаунт / Департамент / Пользователи / Рабочая группа included, then two columns):
- entry point: no leading/trailing `/`, no spaces (client checks only); it is the LAST path segment —
  `…/<ep>/extra` or an unknown ep answers 500 «Not found entry point [<ep>]. Company with code [<C>] found».
- **ten fixed slots**, each a field of the service BO (`load-fields` gives code, Russian label and the allowed
  kind: `TXT` = INPUT_TEXT/INPUT_TEXT_LANG/TEXTAREA/TEXTAREA_LANG, `TXT_ML` = the same list, `NUM` = INPUT_NUMBER,
  `FILE` = FILE_UPLOAD):

| slot | kind | filled by / read by the server |
|---|---|---|
| `INPUT_TXT` | TXT | ← the request body |
| `INPUT_CONTENT_TYPE` | TXT | ← the request `Content-Type` |
| `METHOD` | TXT | ← `GET`/`POST`/`PUT`/`PATCH`/`DELETE` (all five accepted) |
| `REQUEST_ERRORS` | TXT_ML | ← what went wrong preparing the record (header not parseable, query parameter with no such field …), joined by `; <br>` |
| `SCRIPT_ERRORS` | TXT_ML | ← script errors («В бизнес-объекте нет скриптов вообще», bad result code …) |
| `MODE` | TXT | ← `PROD` or `TEST` (which URL was called) |
| `RESULT_TXT` | TXT | → the response body |
| `RESULT_CONTENT_TYPE` | TXT | → the response `Content-Type` (the script must set it) |
| `RESULT_CODE` | NUM | → the HTTP status; empty or < 100 → **501, empty body** (+ «Указан не верный диапазон…» in SCRIPT_ERRORS) |
| `RESULT_FILE` | FILE | → a file to download; **if mapped, the script MUST put a file there, else 500** «Field RESULT_FILE … has no any file after creation instance script execution» (the record is still created). Leave it unmapped when the service returns text. A filled file REPLACES the answer — see «File answer» below `[C]` |

- **«Входящие заголовки, копируемые в поля»**: any number of `header name → field` pairs; allowed fields
  INPUT_TEXT / INPUT_NUMBER / FULL_DATE. A missing header writes «Заголовок `X` в запросе отсутствует» into
  REQUEST_ERRORS (the call still runs). A FULL_DATE header takes **only the RFC 1123 HTTP date**
  (`Thu, 01 Oct 2026 10:00:00 GMT` → stored `2026-10-01T10:00:00.000Z`); ISO with/without
  zone, epoch millis, `2026-10-01`, `01.10.2026`, `01.10.2026 10:00` are all refused. **Non-ASCII header values arrive as mojibake**
  (UTF-8 bytes read as Latin-1) — keep headers ASCII. Two headers may target one field.
- **Query parameters fill fields BY FIELD CODE** (`?Zagolovok_tekst=abc` → that field); a parameter with no
  such code goes to REQUEST_ERRORS («Пришёл параметр, но у бизнес-объекта нету поля с таким кодом»). A slot
  beats a parameter. JSON body keys are NOT spread into fields.
- **The body must be empty or a JSON OBJECT** — the platform's request filter (`RequestWrapper`) parses every body
  as a JSON map before the service sees it: `text/plain`, form-urlencoded, XML, a JSON string or a JSON array all
  answer 500 `JsonParseException` / «Cannot deserialize … LinkedHashMap», and NO record is created. A JSON object
  arrives verbatim (UTF-8 intact) in INPUT_TXT.
- **TEST mode runs the BO's TEST script version** (no TEST version → none runs); its records are ORDINARY records
  (`state` ALL, the «Тестовые»/DEV registry stays empty) with MODE = `TEST`.
- Scripts: only «Создание» runs (no form is opened); it reads the request fields and writes the result fields
  with ordinary `BlockAssign`s (`MYBPM-IMPORTS.md` §0S.7). Without any script the answer depends on RESULT_CODE
  `[C]`: unmapped → 200 with an empty body; mapped (and so left empty) → 501 with an empty body.
- **File answer** `[C]` (`RESULT_FILE` mapped to a single-mode FILE_UPLOAD): the «Создание» script makes a file and assigns it to the field's
  `#Значение` — `<text>.#Записать в файл(fileName)` (`F-writeToFile-K-FIX-T-String`, the text as UTF-8) or
  `<base64>.#Base64 преобразовать в файл(fileName)` (`F-textToFile-K-FIX-T-String`, binary, byte-exact). The answer is then the file: status = RESULT_CODE, **body = the file bytes (RESULT_TXT is
  ignored)**, `Content-Disposition: attachment; filename="<name>"` (a non-ASCII name is percent-encoded UTF-8
  inside plain `filename=`, no `filename*=`), and **Content-Type comes from the file name's extension, NOT from
  RESULT_CONTENT_TYPE** (`.txt` → `text/plain;charset=UTF-8`, `.png` → `image/png;charset=UTF-8`, `.json` →
  `application/json;charset=UTF-8` whatever the slot holds). **The name must carry an extension the file
  storage knows**: `dannye.xyz` and a bare `otchet` both fail inside the script with
  `kz.greetgo.file_storage.errors.NoFileMimeType: No MIME type` (written to SCRIPT_ERRORS; the assignments before
  it, RESULT_CODE included, are kept), the field stays empty and the call answers 500 «has no any file». The file
  also stays in the record. Trap 69.
- Every call that reaches the BO creates a record, failures included — a busy service fills its BO; plan a
  physical-removal rule (§5n) if needed.

**API** — controller **`/web/script-settings/<m>` (NOT `v2`)**, standard envelope; P = params, B = body:

| call | send | returns |
|---|---|---|
| `load-table-records` | — | `[{id, entryPointTemplate, serviceBoRecord:{id,name,…}, orderIndex, isProtected}]` |
| `create-table-record` | P `{orderIndex}` (UI: last + 10000) | a new empty row `{id, …null, isProtected:false}` — exists at once |
| `save-script-settings` | B `{id, serviceBoId, entryPointTemplate, isProtected}` | `""` |
| `load-fields` | — | the ten slots `[{code, label, type}]` |
| `load-field-values` / `save-field-values` | P `{recordId}` / P `{recordId}` B `[{code, value:<fieldId>}]` (`""` unmaps) | `[{code, value}]` |
| `load-header-values` / `save-header-values` | P `{recordId}` / P `{recordId}` B `[{code:<header>, value:<fieldId>}]` — the WHOLE list | `[{code, value}]` |
| `change-table-record-index` | P `{recordId, index}` (`index` = the new 0-based position) | drag order; the stored `orderIndex` becomes that position |
| `remove-table-record` | P `{recordId}` | delete the row |

Saves answer `""`; **loaders lag a few seconds** — right after the save a read still returns the old value; wait ~2 s before reading it back.

**The table and the row dialog in the UI** `[C]`: the table «Точка входа | Бизнес-объект | Защищённый» (Да / Нет)
under «Добавить» (⊕). «Добавить» → `create-table-record` AT ONCE and the row's dialog opens by itself; a row click
reopens it. The dialog's two URL lines update while the entry point is typed — their HOST is the web client's
configured address, not necessarily the stand's: take the host from the stand, the path from the dialog. Ticking
«Защищённый» shows the hint «Если включено, вызов сервиса возможен только с заголовком API_TOKEN». The «Бизнес-объект»
popover stays open after a pick (a click outside closes it). A slot or header is a chip with the field's label and
an ×; × empties it on the page only, «Выберите» opens a popover of the BO's fields of the allowed kind (by label).
«Входящие заголовки копируются в поля» → «Добавить» adds a row at once — a name input prefilled `TEXT<n>`, a field
«Выберите», a trash at the row's LEFT. **Nothing is sent until СОХРАНИТЬ**, and the bar appears only while something
has changed; Escape does NOT close the dialog, a click outside closes it and drops the edits without a word (an
empty row made by «Добавить» stays). СОХРАНИТЬ → `save-script-settings` (the whole row, `isProtected` included) +
`save-field-values` with ONLY the changed slots + `save-header-values` with the WHOLE header list (only when the
headers changed), then the dialog closes by itself. Deleting the LAST header is not saved — trap 103. **Reorder**: a
real mouse drag of the row's left handle → one `change-table-record-index` per row whose position changed.
**Delete**: the row's «−» at its right end, shown only while the mouse is over the
row (§10) → «Удаление элемента» Да / Нет → `remove-table-record`, the table updates without a reload. **A dead slot or header** (a field CODE where the
id belongs — after a rollback, trap 67) shows as an EMPTY chip, only the × on it; the list itself looks normal.
Repair it in the UI: × on the empty chip → «Выберите» → the field → СОХРАНИТЬ — every dead chip of the row, then the
next row.

**Archive** — the rows travel in the company-settings basket, NOT with the BO:
`struct/change-settings-export-kind` **P** `{kind:"SCRIPT_SETTINGS", value:true}` (in B it silently does nothing;
`count-settings-export-kinds` must say 1), then the usual export (R4a). The line is
`CompanySettingsStructDto {kind:"SCRIPT_SETTINGS", payloadJson:"<json string>"}` whose
`scriptControllerSettings` lists **every row of the company** as `{serviceBoCode, orderIndex, entryPointTemplate,
baseFields:{<slot>:<field CODE>}, headerFields:{<header>:<field CODE>}, isProtected}` (an unmapped slot is absent). Import
(`MYBPM-IMPORTS.md` §2 «Exposed services»): the analyzer shows it as one item «Выставление сервисов», `structTypes
["SETTINGS"]`, `settingsState:"UPDATE"`; **apply REPLACES the whole list** — rows not in the archive are deleted,
every row is recreated with a new id, codes are resolved to field ids. Rollback (`restoreItems` category
`SETTINGS`) brings the old rows back (new ids again) **but with field CODES where ids belong** — the slots and
headers are then dead (the service runs and answers 200 with an EMPTY body). Repair after a rollback: re-send
`save-field-values` + `save-header-values` with ids for every row, or re-pick each empty chip in the row dialog
(«The row dialog in the UI» above). In the analysis the item is the node «Настройки/Выставление сервисов», in the
rollback preview the tab «Настройки (1)» with «Выставление сервисов» under «Будет восстановлено…». Trap 67.

**Script versions trap — right after a BO is created its first, implicit script version cannot see any BO**
`[C]`: on a constructor-made BO, `load-bo-script-versions` returns one version (`isTest:true`);
wire and fill a hook there in the first seconds and `translate-script` reports `exprAct__noDefinitionForActId` for every
`F-VALUE-K-DYN-R-D-S-boi_fields` hop (the field hop's type is NULL), and the TEST service URL fails with
«Ошибка компиляции скрипта на создание инстанции для режима ТЕСТ». `v2/script/load-bo-def-list
{scriptModuleId}` is the tell: `list: []` for that module, every BO of the company for any other; while it is
empty `in-work-bo-script-version` refuses it (`script_on_instance_creation_cause`). **Fix: wait** — within seconds
the list fills and the same version translates and publishes `[C]`; re-run `translate-script` on what was
written meanwhile. If it stays empty: `copy-bo-script-version P {boId, boScriptsId}` and work in the copy `[I]`. Trap 68.

**Trap 68a — a local method is BO-wide, not per version** `[C]`: every script version lists it, and
`delete-local-method` on one version comes back within seconds while another version still has it; delete it
from each version (§5g «Local methods without the IDE»).

**Trap 68b — an emptied hook body blocks the save** `[C]`: a hook written once and then cleared to
`{blocks:{}}` fails every form save (`script_after_save_error`, nothing stored); a hook cannot be unwired, so
neutralise it with the body «entry → `BlockExit FROM_METHOD`» (§5g «Wiring scripts onto a BO headlessly», step 4).

**A whole-stand outage can follow a TEST call** `[I]`: the first GET to `service_test` right after a new TEST
version is published may create its record (no result written) and then leave every URL of the stand, the API
included, answering nginx 502 for about a minute. Space TEST-mode experiments out and watch `load-auth-info`
between calls.

### 5p. Working time — working days, days off and holidays `[I]`

The company's calendar of working days, days off and holidays is a schedule kept per **org unit**: the company,
a department, a group, a user. There is no separate holiday dictionary and no calendar import; a structure archive
carries no schedule.

- **Where**: page «Компания» (`/company`) → pick the unit in the org tree → the header «Рабочее время» above its
  profile (a click on the unit's name goes back to the profile). The screen has two lists:
  - «Рабочие дни» — the seven weekdays, each with its working hours ticked hour by hour, plus date periods
    made working (a transferred working Saturday);
  - «Выходные и праздничные дни» — date periods (a calendar range picker), each with a free-text description
    («Новый год»).
- **Inheritance**: the company has its own schedule; a department, group or user inherits its parent's
  («Расписание наследовано от "…"»), the screen greyed out, until «Создание собственного расписания» copies the
  parent's into an own one.
- **API** — controller `v2/working-time`, all `POST` with query parameters:

| Call | Parameters | Does |
|---|---|---|
| `load-working-time-details` | `orgNodeId, type` (`COMPANY` / `DEPARTMENT` / `GROUP` / `PERSON`) | the unit's schedule: `workingTimeId`, `workingDays[]`, `daysOff[]`, `parentInfo` (set while inherited) |
| `clone-and-load-working-time-details` | `orgNodeId, type` | creates the unit's own schedule from the parent's |
| `add-period-to-days-off` / `add-period-to-working-days` | `workingTimeId, startDate, endDate` | adds a period; answers the new row |
| `remove-from-days-off` / `remove-from-working-days` | `workingTimeRecId` | removes a row (a weekday row becomes free) |
| `add-hour-to-day` / `remove-hour-from-day` | `workingTimeRecId, hour` | ticks / unticks one hour of a weekday |
| `update-description` | `workingTimeRecId, description` | the row's description |

- **Who may change it**:
  - The page needs `VIEW_PAGE_company`: «Суперадмин» (`ADMIN`), «Администратор пользователей»
    (`ACCESS_ALLOWED_CONTROL_PERSON`), and any role whose access group shows a menu item of type «Компания»
    (`COMPANY_MANAGER`, §4 «Menu-item rights»).
  - On the page the edit controls are hidden only from «Пользователь» (`ACCESS_ALLOWED`), who sees the schedule
    read-only.
  - **The API checks no role**: every logged-in user of the company can call the write routes above. Restrict who
    changes holidays by who reaches the page, not by the API.
- **What reads it**:
  - the Block IDE date functions «праздничный или выходной день» (`isDayOff`, the company's schedule),
    «увеличить (рабочие)» (`incWorkingDate`, its `irgUnit` picks the unit whose schedule counts) and
    «разница (рабочие)» (`MYBPM-IMPORTS.md` §12a «Дата»);
  - Form-step timers set to «Рабочее» (`workingTime`, §5f «Configuring the figures»);
  - the process schedule «каждый рабочий день» / «каждый последний рабочий день месяца» (§5f «The process editor
    in the UI»).


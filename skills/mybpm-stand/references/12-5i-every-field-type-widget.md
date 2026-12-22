### 5i. Every field type, widget and system field — constructor UI and API `[C]`

Three families, three palette sections, three generator endpoints. The archive half is in `MYBPM-IMPORTS.md` §0.5 / §0.12 / §0.13.

#### The palette — what the constructor really offers `[C]`

| section | contents |
|---|---|
| **Элементы страницы** | the 23 field types, in this order: Email, Телефон, Число, Текст, Текстовое поле, Текстовый блок, Чекбокс, Время, Дата, Дата и время, Период, Период со временем, Год, Год и месяц, Выпадающий список, Единичный выбор, Опросник, Чек лист, Загрузка файла, Карта, Ссылка, Мультиязычное текстовое поле, Мультиязычный текстовый блок |
| **Виджеты** | ЭЦП/SMS, Кнопка, Блок IFrame, Блок captcha — **plus Вкладки (`TAB_GROUP`) and Прогресс-бар (`PROGRESS_BAR`), which are ordinary fields despite sitting here** |
| **Системные поля** | Дата создания, Автор, Дата последнего изменения, Автор последнего изменения, Счетчик открытий, Дата обновления IN миграции — and the widgets Текущая дата / день / месяц / день и месяц / год / пользователь are appended to the same list |
| **Вложенные объекты** | every BO of the company; dragging one creates a `type: "BO"` field pointing at it (a composite gives `CO`) |

- **A system field, a CURRENT_* widget and ЭЦП/SMS can be placed only ONCE per BO** — the client removes
  what is already on the form from the palette, and the whole section disappears when all of it is used.
  `BUTTON`, `IFRAME`, `CAPTCHA` and every ordinary field may repeat.
- On a PANEL the widget section shrinks to ЭЦП/SMS, Блок IFrame, Кнопка.
- Dropping into a `TAB_GROUP` sets the new field's `tabId`; a field dragged from «Элементы страницы»
  arrives labelled with the type's own name («Текстовое поле»), which is then renamed in place — and the
  code is generated from the label AT THE FIRST SAVE and never again (trap 22).

#### Field types — label → `fieldType` `[C]` (same table: `MYBPM-IMPORTS.md` §3)

The 27 values `generate-business-form-field` accepts, by palette label:

| label | `fieldType` | label | `fieldType` |
|---|---|---|---|
| Текстовое поле | `INPUT_TEXT` | Выпадающий список | `DROPDOWN_SINGLE` |
| Текстовый блок | `TEXTAREA` | Единичный выбор | `RADIO_BUTTON_GROUP` |
| **Текст** (static HTML, a section heading — not an input) | `STATIC_TEXT` | Чек лист | `CHECKLIST` |
| Число | `INPUT_NUMBER` | Опросник | `QUESTIONNAIRE` |
| Чекбокс | `CHECKBOX` | Прогресс-бар | `PROGRESS_BAR` |
| Дата | `DATE` | Вкладки | `TAB_GROUP` |
| Дата и время | `FULL_DATE` (never `DATE_TIME`) | Карта | `GEO_POINT` |
| Время | `TIME` | Ссылка | `LINK` |
| Период / Период со временем | `PERIOD` / `PERIOD_TIME` | Загрузка файла | `FILE_UPLOAD` |
| Год / Год и месяц | `YEAR` / `YEAR_AND_MONTH` | Мультиязычное текстовое поле / блок | `INPUT_TEXT_LANG` / `TEXTAREA_LANG` |
| Email / Телефон | `INPUT_EMAIL` / `INPUT_PHONE` | Вложенный объект, Пользователь | `BO` (never `BUSINESS_OBJECT`) |
| | | Составной объект | `CO` |

`BUTTON`, `RANGE`, `MULTIPLE`, `SINGLE`, `INPUT` are client-only members and answer
`400 Failed to convert 'fieldType'` (a button is a WIDGET, below). `USER_DROPDOWN_MULTI`,
`CHECKBOX_GROUP`, `BUSINESS_OBJECT` do not exist — they are leftover i18n keys.

#### The API — one generator per archetype

```
POST v2/business-objects/generate-business-form-field           P {boId, fieldType, fieldBoId?}
POST v2/business-objects/generate-business-form-widget          P {widgetType}
POST v2/business-objects/generate-business-form-field-by-native P {nativeType}
```

Each returns a ready ~100-key field DTO with a fresh `fieldId`; the BO is then saved exactly as in §5b
(`save-business-object-portion` with the full DTO + `editedFields` / `addedFieldIds`). The DTO says which
family it belongs to: `boFieldArchetype` = `DYNAMIC` | `WIDGET` | `NATIVE`, and the client resolves an
element as `nativeFieldType ?? widgetType ?? fieldType`.

- A **widget** DTO comes back with `type: null`, `widgetType: <TYPE>` and a Russian label already set
  («Кнопка», «Блок iframe», «Блок captcha», «ЭЦП/SMS», «Текущая дата»…). `CURRENT_USER` is the exception:
  it is a `type: "BO"` field onto «Пользователи» with `viewType: "TABLE"`, `isReadonly: true`.
- A **native** DTO comes back with `nativeFieldType`, a fixed `type` and `labelMap` filled in all four
  languages. `PARTICIPANTS` answers with an **empty body** — that system field cannot be created `[C]`.
- `fieldType: "BUTTON"` (and `RANGE` / `MULTIPLE` / `SINGLE` / `INPUT`) is rejected with
  `400 Failed to convert 'fieldType'` — BUTTON is a widget, the rest are client-side enum members.

#### Per-type keys to set on the generated DTO

| type | keys |
|---|---|
| `DROPDOWN_SINGLE` | `optionSource` `FROM_BO` + `refBoId` (dictionary) or `FROM_FIELD` + `options[]` (§5h) |
| `RADIO_BUTTON_GROUP` | `optionSource: "FROM_FIELD"` + `options[]` only — a dictionary is stored but never shown (§5h «Единичный выбор») |
| `CHECKLIST` | **`defaultValue`** = the items as a JSON STRING `[{"label":"Пункт","checked":false},…]` + `isAppendable: true`, both mirrored into `editedFields` — that is what the constructor sends when an item is typed under the field; `options` are not read |
| `QUESTIONNAIRE` | `questionnaires[]` — the generator already returns two rows, one `isColumn: true`, one `false`; set their `label`/`labelMap` |
| `PROGRESS_BAR` | `progressSteps[]` = `{id (v2/id-loader), orderIndex, label, code, labelMap}`; a step without `id` fails the whole save with `NullPointerException … "progressStepId" is null` `[C]` |
| `TAB_GROUP` | `tabs[]` = `{id, label, isActive, chosenAccessRight, orderIndex, isInvalid, isRight, isDefault, labelMap}` |
| `FILE_UPLOAD` | `params` `{viewType: SINGLE/MULTIPLE/TILE, contentType: ALL/FOR_CAMERA/IMAGE/DOCUMENT}` (both keys inside `params`, §5i) |
| `STATIC_TEXT` | `staticValueMap.RUS` = the HTML |
| `BO` / `CO` | `fieldBoId` on the generator call (BO) or `refBoId` on the DTO (CO), `viewType` TABLE/SINGLE |

#### Tabs (`TAB_GROUP`) over the API `[C]`

- **Create**: `generate-business-form-field {boId, fieldType:"TAB_GROUP"}`, then set `tabs[]` to
  `{id, label, labelMap, isActive, chosenAccessRight:false, orderIndex, isInvalid:false, isRight:false,
  isDefault}`. The ids come from `v2/id-loader/load-portion`, and the first tab is `isDefault` /
  `isActive`. Add it like any field (`addedFieldIds` + `editedFields` with its `gridPosition`).
- **`isDefault` is set only when the group is created**: an edit of `tabs[]` never changes it — neither off an
  old tab nor onto another one, and a tab added to an existing group gets `false` whatever it sends. A record
  opens on the tab named in `tabGroupContexts` of its URL, else on the `isDefault` one, else on the `isActive`
  one, else on the first `[C]`. To move the default on an existing group, import an archive whose `fieldTabs`
  carry the new `isDefault` (IMPORTS 0.5 `TAB_GROUP`) — the import does change it; without that, keep the old
  default tab as the tab the record should open on and rename it.
- **A field on a tab carries `tabId`**, and its `gridPosition` is **relative to the tab** (y starts at 0
  on each tab). A NEW field takes `tabId` straight from its DTO in `formFields`.
- **Moving an EXISTING field onto a tab needs `tabId` in BOTH places**: in the field's copy inside
  `businessObject.formFields` AND in its `editedFields` entry. With `editedFields` alone, the same call
  applied `gridPosition` / `tableColToShow` / `label` but silently kept `tabId: null`.
- Fields outside the group stay on the form above and below it. The group's own `rows` is its height on
  the form.
- A widget on a tab (button, iframe, signature, captcha, current date/user) comes back from
  `load-business-object-by-id` with the same `tabId` as a field `[C]`. In an archive it names the tab in
  `tabCode: {tabGroupCode, tabCode}`, NOT `tabCodePath`: the import ignores `tabCodePath` on a widget and
  leaves it outside the tabs, overlapping the form at its `y` `[C]`.
- **Give the group a code** `[C]`: with `label: null` the server leaves `code: ""`, and a
  `save-business-object-portion` carrying `code` does not change it. Set it with
  `save-business-field-code` — **PARAMS** `{businessObjectId, businessFieldId, businessFieldCode}`
  (answers `""`; the same call for any field). Without a code the export drops the group and its tab
  rules and writes the group's id into the fields' `tabCodePath.tabGroupCode`. Tab codes are derived
  from the tab labels («Секрет» → `Sekret`).
- **Tab code, rename, order** `[C]`: a tab's code changes only through `v2/business-objects/update-tab-code`
  **PARAMS** `{boId, fieldId:<group>, tabId, newTabCode}`; a new `label` in `tabs[]` never recodes the tab.
  `orderIndex` is ignored on a save — the server renumbers the tabs from their position in `tabs[]`.
- **Deleting a tab** `[C]`: `editedFields [{fieldId:<group>, deletedFieldTabIds:[tabId], tabs:[the remaining
  tabs]}]` and the tab's fields in `deletedFieldIds` (the UI lists them itself; `analyze-tab` first, see §5b
  «Delete a tab»). To keep a field, take it off the tab first (`gridPosition` outside the group, no `tabId`); a field left out of
  `deletedFieldIds` is orphaned instead (§5b «Delete a tab»).

#### FILE_UPLOAD display mode — `params.viewType` `[C]`

The gear → «Отображение» radio (Одиночный / Множественный / Плиточный) is written by the constructor as
`editedFields: [{fieldId, params: {viewType: "MULTIPLE", contentType: "ALL"}}]`. **The key is
`params.viewType`, not the top-level `viewType`.** Setting only the top-level key over the API left
the radio on «Одиночный». Two rules follow:
- **For a photo to show in the field without downloading it, choose «Плиточный»** (not «Множественный»:
  there a PNG written by a script still renders as a file row with a preview on click). **«Плиточный» writes `params: {viewType: "TILE",
  contentType: "ALL"}`** `[C]` (the top-level `viewType` is ignored). In «Плиточный» the PNG shows as a
  thumbnail tile on the card. Known values: `MULTIPLE`, `TILE`; the «Одиночный» one is `[U]`.
- **In MULTIPLE and TILE mode the field's `#Значение` is `File[]`** (TILE `[C]`): a script that assigned one file stops
  compiling with `blockAssign_arrayAssignNoArray` (`MYBPM-IMPORTS.md` §12a, RestResponse notes).
- **«Поведение для MP» = `params.contentType`, mobile app only** `[C]`. Enum `ALL` /
  `IMAGE` / `DOCUMENT` / `FOR_CAMERA`; the gear checkbox «Только камера» writes only `FOR_CAMERA` ↔ `ALL`
  (`saveParams` → the same `editedFields` patch with the whole `params`), so it overwrites an `IMAGE` /
  `DOCUMENT` set over the API or an archive. All four can be set over the API (`params` on an added field)
  and survive an export and an import. **On the web nothing changes**: all four render
  `<input type=file accept="*">` without `capture`, and the server does not check the file kind — any file
  (a `.txt` too) is stored in a `FOR_CAMERA`, `IMAGE` or `DOCUMENT` field. The mobile behaviour itself is `[U]`.

#### GEO_POINT («Карта») is the platform's own map, not Yandex `[C]`

- **The «Карта» field works with Google.** The company settings screen «Навигатор» goes through the
  controller `/geo-map/settings` (`load-geo-map-company-fields`, `load-geo-map-company-field-values`,
  `save-geo-map-company-field-values`, all with P `{geoMapType}`). The only `geoMapType` is `GOOGLE_MAP`,
  and the screen takes a Google API key («Google API ключ действителен»). The coordinate picker dialog
  itself draws Leaflet on `tile.openstreetmap.org` tiles `[I]`.
- The consequence: **a GEO_POINT neither uses nor demonstrates a customer's Yandex Maps key.** Its value
  is `{"lat":…,"lon":…}` (§6b). An interactive Yandex map on a card needs an IFRAME widget pointing at your
  own page that loads `api-maps.yandex.ru`, as described in the next section.

#### A widget's code and url are NOT keys of the field DTO

Each widget family has its own controller, and everything goes into the **params** half of the envelope —
a call that puts them into the body answers 200 and writes nothing:

| widget | controller | set | read |
|---|---|---|---|
| SIGNATURE | `v2/signature` | `save-signature-code {boId, signatureId, code}` (asynchronous, ~2 s), `save-signature-settings` (BODY, below), `save-access-group {boId, signatureId}` + the group as body (asynchronous) | `load-signature-code` / `load-signature-settings` / `load-access-group` |
| BUTTON | `v2/button` | `save-button-code {boId, buttonId, code}`, `save-button-url {…, url}`, `save-button-field-ids {…, fieldIds}`, `save-access-group {boId, buttonId}` + the group as body | `load-button-code` / `load-button-url` / `load-button-field-ids` (→ an array of field ids) / `load-access-group` |
| IFRAME | `v2/iframe` | `save-iframe-code {boId, iframeId, code}`, `save-iframe-url {…, url}` | `load-iframe-code` / `load-iframe-url` |
| CAPTCHA | `v2/captcha` | `save-captcha-code {boId, captchaId, code}` (asynchronous, ~2 s; the code is NOT validated, a Cyrillic one is stored), `save-access-group {boId, captchaId}` + the group as body | `load-captcha-code` / `load-access-group`; on the card `generate` / `validate` (see «The CAPTCHA widget» below) |
| CURRENT_* (date family) | `v2/current-date` for the code of ALL five; the lock per type: `v2/current-date` / `current-day` / `current-month` / `current-day-and-month` / `current-year` | `save-current-date-code {boId, currentDateId, code}` (asynchronous, ~3 s), `save-access-group {boId, currentDateId \| currentDayId \| currentMonthId \| currentDayAndMonthId \| currentYearId}` + the group as body | `load-current-date-code` / `load-access-group` (see «The CURRENT_* date widgets» below) |
| CURRENT_USER | `v2/widget-current-user` | `save-current-user-code {boId, currentUserId, code}` (asynchronous, ~3 s), `save-access-group {boId, currentUserFieldId}` + the group as body | `load-current-user-code` / `load-access-group` / `load-bo-id` (→ the «Пользователи» BO id) |

**An IFRAME shows one fixed url per BO, and the record is NOT passed to it** `[C]`. The card calls `load-iframe-url {boId, iframeId}` and puts the answer
into `<iframe src>` unchanged, with no placeholders and no record or draft ids. A page inside learns which
record it sits on only when it is served from the stand's own origin: then it can read the parent
document. A cross-origin page gets only the stand's origin as its referrer. The settings dialog refuses
an `http:` url on an `https:` stand (protocol error), **and so does the server** `[C]`:
`save-iframe-url` with an `http://…` url answers `""` and keeps the old value, so an API client gets no
error either — read the url back. **`save-iframe-url` is asynchronous**: a `load-iframe-url` right after
it still returns the OLD url, the new one shows ~1.5 s later; `save-button-url` is immediate. A cell smaller than 1366×768 renders the page scaled
from 1920×1080, and a click opens it full screen (90vw × 90vh).

The `<widget>Id` is the widget field's `fieldId`. **`load-business-object-by-id` returns `code: null` for
every widget except BUTTON** — that is not a missing code, read it through the controller above. A widget
that never got a code still exports with one the server derives from the label («Кнопка» → `Knopka`,
«ЭЦП/SMS» → `ECP_SMS`); the UI warns «У виджета … нет кода» where a code is required.

#### A BUTTON runs a script through the «Изменение поля» trigger `[C]`

A button has no script slot of its own. It gets one the same way as any other field: the trigger
**«На изменение поля: <кнопка>»** in the BO's script dialog. Headlessly, that is the button's `fieldId` in
the `fieldScripts` map of `save-bo-scripts` (§5g «Wiring scripts onto a BO headlessly»):
`fieldScripts: {<button fieldId>: {afterChangeScriptId}}`.

- **The click is a field change.** The widget's click handler runs
  `forkJoin([load-button-url, load-button-field-ids, changeValue$()])`. `changeValue$` sends the button's
  value to the draft, and that fires the field's «Изменение поля» script server-side, like
  `save-field-value` does for any field (§6b). Each click fires it again, and its field writes come back
  in `fieldFormCommands` and show on the open form at once. Headlessly the same click is
  `save-field-value {values:[{fieldId:<button id>, value:""}]}`.
- **The script is the only thing a button reliably does; leave its `url` EMPTY.** What each url does on the
  record card is in the next section. In short: `call/plugin/…` needs a plugin installed on the server.
  `client/save-current-boi` and `create-boi/…` do nothing on the card. Any other url does nothing either.
- Worked example: buttons, each with its own field script:
  `RestRequest` GET → `resultCode` / `resultAsText` into the record's fields
  (`MYBPM-IMPORTS.md` §0S, `RestRequest` in §12a). The GET `[C]`: `Пусть #запрос# = Создать Rest-запрос`
  (`JavaObjectFactories` `BEAN_METHOD-RestExtensions-createJsonDeck` → `Object/RestRequest`) →
  `#запрос#.адрес = …` (`F-address-K-FIX-T-RestRequest`, write-only) → `#запрос#.Метод вызова = GET`
  (`F-method-K-FIX-T-RestRequest`, Enum `RestRequestMethod` `GET`/`POST`/`PUT`) → optional
  `#запрос#.#Заголовок(name, value)` (`F-setHeader-K-FIX-T-RestRequest`, `BlockAssign` without right) →
  `Пусть #ответ# = #запрос#.#вызвать` (`F-call-K-FIX-T-RestRequest` → `Object/RestResponse`) →
  `F-resultCode-K-FIX-T-RestResponse` (Number; into text via `'' ⊕ …`) and `F-resultAsText-K-FIX-T-RestResponse`.
  **A 4xx does not throw** — the script goes on with `resultCode` 401/403 and the error body; every non-2xx
  also raises a user notification that shows the WHOLE url, query string included — put secrets in a header.
  A Cyrillic value may go into `адрес` raw; the platform encodes it.

#### What a BUTTON's `url` does on the record card `[C]`

The card draws a button with
`mybpm-ng-widget-button`. A click runs `load-button-url` + `load-button-field-ids` +
`save-field-value(<button>, "")`, and the last call fires the button's field script. After that the url
is read by its PREFIX:

| url | what happens on the card |
|---|---|
| empty | nothing more. **This is the working button: a script on «Изменение поля» does the job** |
| `call/plugin/<name>/…` | `v2/button/call-button-plugin {boId, boiId, fieldId, draftId}`. `<name>` is a **plugin registered on the server**, not something you write. An unknown name answers HTTP 400 «No such plugin `<name>`» and a red toast. The card sends **no** field values: the plugin reads the record itself |
| `client/save-current-boi` | **nothing — the record is NOT saved.** No `validate-apply` is sent, the typed value stays unsaved, the dialog stays open |
| `create-boi/<toFieldCode>/<from->to, …>`, `client/create-boi/…` | **nothing on the card.** Which screen acts on it is `[U]`. It is meant `[I]` to open a create dialog for the BO behind the BO/CO field `<toFieldCode>`, copy the listed values (`Текст->Название`) and put the new record into that field |
| anything else (`https://…` too) | nothing. A button never navigates |

- **«Поля для отправки» = `save-button-field-ids` = the archive's `fieldCodes`.** The card does not send
  them anywhere. They are meant for the server plugin. In an archive they are a map
  `{"<field code>": "<archetype>"}` (`MYBPM-IMPORTS.md` §0.13). An import turns it back into the field
  ids that `load-button-field-ids` returns `[C]`.
- A button has its own lock: `v2/button/load-access-group {boId, buttonId}` answers
  `{all, view, edit, create, …}` with `accessForAll: true` by default; `save-access-group` P `{boId, buttonId}`
  B the group itself (only `view` is offered) is stored — no chosen-access-right call follows `[C]` (§5b «Widget lock»).

#### The CURRENT_USER widget («Текущий пользователь») — settings `[C]`

- **What it shows: the person who OPENS the card, not the record's author.** The card component
  (`app-widget-current-user`) asks `v2/widget-current-user/load-bo-id` for the «Пользователи»
  BO and shows `[authInfo.personId]`, read-only, through the ordinary nested-record selector. **A record
  stores nothing for it**: `v2/load-boi-values` of a saved record has no entry for the widget's
  `fieldId`. Do not use it to record who created or changed a record. Use the natives `CREATED_BY` /
  `LAST_MODIFIED_BY` for that.
- **The DTO** from `generate-business-form-widget {widgetType:"CURRENT_USER"}` is `type:"BO"`,
  `boFieldArchetype:"WIDGET"`, `widgetType:"CURRENT_USER"`, `refBoId` = «Пользователи», `isReadonly:true`,
  `viewType:"TABLE"`, and `boFieldRefs` = every field of «Пользователи» with
  `toShow:true` only on «Фамилия» (orderIndex 0) and «Имя» (1). One per BO: the palette removes it
  once it is placed. The server gives it a code from the label at the first save (`Tekuschiyi_polzovatel`).
- **Its settings are the three below plus the lock. There is no field script and no «Поведение» tab:**

| setting | constructor (gear) | API |
|---|---|---|
| view | «Вид отображения»: «Табличный» / «Одиночный» (`TABLE` / `SINGLE` only) | `viewType` on the field DTO, `save-business-object-portion` (§5b), mirrored in `editedFields` |
| columns | «Выбрать поля для отображения» (checkbox list with order numbers). **Shown only for «Одиночный»**; in «Табличный» columns are switched in the table body | `boFieldRefs[].toShow` + `orderIndex` on the DTO, same save |
| code | shown as read-only text, **no change-code control** in this build | `v2/widget-current-user/save-current-user-code {boId, currentUserId, code}` (params). **Asynchronous** like `save-iframe-url`: an immediate `load-current-user-code` returns the OLD code, a read 3 s later the new one. `load-business-object-by-id` keeps `code: null` |
| lock | the lock icon on the row | `v2/widget-current-user/load-access-group` / `save-access-group {boId, currentUserFieldId}` (params) + the access group as the body. Default `accessForAll: true` everywhere |

- **Switching to «Одиночный» in the constructor immediately calls**
  `v2/business-object-instance/remove-all-for-single-view-type {boId, fieldId}`. That is the call that
  trims existing records' values down to one. For this widget there are no stored values, so it is harmless.
  The UI save that follows sends the DTO with `viewType:"SINGLE"` and the ticked `boFieldRefs`.
- All four survive an export and an import (`MYBPM-IMPORTS.md` §0.13, «CURRENT_USER round-trips»):
  `currentUser.<code>` carries `viewType` and `fieldRefs` keyed by the «Пользователи» field CODES, and the
  lock is a normal `fieldAccessStructMap.<widget code>` entry of the `AccessStructDto`.

#### The CURRENT_* date widgets («Текущая дата / день / месяц / день и месяц / год») `[C]`

- **The DTO** from `generate-business-form-widget {widgetType:"CURRENT_DATE"}` (and the other four):
  `type:null`, `widgetType` = the type, `code:null` (also after the save, like every widget except
  BUTTON), no `gridPosition` (give it one; the constructor uses 4 rows). The server derives the code
  from the label and writes «й» as `yi`: `Tekuschaya_data`, `Tekuschiyi_den`, `Tekuschiyi_mesyac`,
  `Tekuschiyi_den_i_mesyac`, `Tekuschiyi_god`.
- **Settings: the code and the lock, nothing else.**
  - code: `v2/current-date/save-current-date-code {boId, currentDateId, code}` for **all five types**
    (the `<widget>Id` is the widget's `fieldId`). It is **asynchronous**: read back at once it is still
    the old code, after 3 s the new one.
  - lock: **each type has its own controller**: `v2/current-date`, `v2/current-day`, `v2/current-month`,
    `v2/current-day-and-month`, `v2/current-year`. Each has `load-access-group` / `save-access-group`,
    with the id key named after the controller (`currentDateId`, `currentDayId`, `currentMonthId`,
    `currentDayAndMonthId`, `currentYearId`) in params and the access group as the body. Only `view` is
    used, and the default is `accessForAll: true`. «Только участники» (`view.accessForAll:false,
    participants:true`) works on all five.
- **On the card**: a disabled `nz-date-picker` in the format
  `dd.MM.yyyy` / `dd` / `LLLL` / `dd.MM` / `yyyy`. For 1 October of year `YYYY` the five show `01.10.YYYY`, `01`,
  `октябрь`, `01.10` and `YYYY`. The placeholder of «день и месяц» is the untranslated key `day_and_month`.
- **Nothing is stored.** `v2/instance-field-form/load-field-data` gives every widget the server time when
  the DRAFT was created, as an ISO string, and a new draft gives a new time. A `save-field-value` into
  the widget is accepted and the record saves, but the next draft shows the current time again. `load-boi-values` does not list the widgets. For a stored date use a DATE field or
  the native `CREATED_AT`.
- The palette offers each type once per BO; **the server accepts a second widget of the same type** (it
  gets its own derived code).
- Archive: `currentDates.<code>` + `fieldAccessStructMap.<code>`, both survive (`MYBPM-IMPORTS.md` §0.13,
  «CURRENT_* date widgets round-trip»).

#### The CAPTCHA widget («Блок captcha») — settings and what it does to saves `[C]`

- **The DTO** from `generate-business-form-widget {widgetType:"CAPTCHA"}`: `type:null`,
  `widgetType:"CAPTCHA"`, label «Блок captcha», `code:null` (also after the save, like every widget but
  BUTTON). The server derives the code `Blok_captcha`. It may repeat on a BO. Height 6 rows.
- **Settings: the code and the lock, nothing else.** The gear holds only the code (the change-code
  dialog calls `saveCaptchaCode`); the gear side is `[I]` (read off the client code, not the screen).
  - code: `v2/captcha/save-captcha-code {boId, captchaId, code}`, **asynchronous**: the old code is
    still read back 1 s later, the new one after 2 s. **The server does not check the code**: a Cyrillic
    one is stored as is, so check the code yourself against the naming convention (§0U.5 rule 12).
  - lock: `v2/captcha/load-access-group` / `save-access-group {boId, captchaId}` (params) + the access
    group as the body. Only `view` is used, and the default is `accessForAll: true`.
- **On the card** (dialog card): an image, an input and «Подтвердить».
  It is shown at once. Another card component shows it only after the first value change.
  - image: `GET /web/v2/captcha/generate?draftId=<draft>` with the `token` header → a PNG of 160×50 with
    five characters. **It is a GET with a query string**: a POST answers `405 Method Not Allowed`.
  - check: `POST v2/captcha/validate {draftId, code}` (params) → `true` / `false`. On `false` the card
    fetches a new image right away. On `true` the button turns into «Подтверждено» and a «Вы прошли
    верификацию» line appears. The captcha belongs to the DRAFT.
- **The server enforces it** (`CustomBoCaptchaValidator.validateOnSave`):
  `v2/instance-form/validate-apply-remove-draft` answers `{"errorType":"CaptchaNotVerified",
  "message":"… :: Капча не верифицирована"}` for a draft that CHANGED a value and for a NEW record,
  until the captcha of that draft was validated. A draft with no changes saves. **The four-call cycle of §6a is blocked the same way**: `apply-and-remove-draft`
  answers `CaptchaNotVerified` and no record is created. **So the record API (§6a), the headless form cycle (§6b) and every client that has
  no human to read the image cannot save records of a BO with a captcha.** Whether scripts and the xlsx
  import are blocked too is `[U]`. Removing the widget (`deletedFieldIds`) makes saving work again at once.
- The positive path (a solved captcha, then a save) is `[U]`: solving the image needs a person.
- Archive: `captcha.<code>` + `fieldAccessStructMap.<code>`, both survive (`MYBPM-IMPORTS.md` §0.13,
  «CAPTCHA round-trips»).

#### The SIGNATURE widget («ЭЦП / СМС») — settings `[C]`

One SIGNATURE per BO.

- **The DTO** from `generate-business-form-widget {widgetType:"SIGNATURE"}`: `type:null`,
  `widgetType:"SIGNATURE"`, label «ЭЦП/SMS», 6 rows high. The server derives the code from the label
  (`ECP_SMS`). Unlike the other widgets it shows the field-script icon in the constructor `[I]`.
- **The gear popover** shows: the code (pencil → change-code dialog), «Поля для подписания» (chips +
  «Обычное / Массовое подписание», «Выбрать все»), «Документы для подписания» (print forms of this BO,
  plus for mass signing those of the referenced BOs) and «Указать номер для подписания» (a radio list of the
  BO's `INPUT_PHONE` fields). Nothing is saved when the popover closes. The constructor keeps the changes
  and sends them only on «Сохранить», right after `save-business-object-portion`:

```
POST v2/signature/save-signature-settings     BODY (not params):
{boId, signatureId, signingPhoneId,          ← fieldId of an INPUT_PHONE field, or null
 addFieldIds, delFieldIds,                    ← signed fields, as DELTAS
 addMassFieldIds, delMassFieldIds,
 addPfRecordIds, delPfRecordIds,              ← print form ids of this BO
 addMassPfRecord, delMassPfRecord}            ← [{boId: <referenced BO>, printFormId}]
```

  The UI sends exactly this. The API call with the same body works without the
  UI and answers `""`. Only the ids you list change. `signingPhoneId` is a plain value: `null` clears it.
- **Field ids here are NOT bare field ids**: `load-fields {boId}` (the candidates) answers
  `[{id:"D:<fieldId>", label, fullLabel, refFields:[…]}]`. A BO field offers its target's fields as
  `refFields` with ids `D:<fieldId>-<refBoId>-D:<refFieldId>` (label «Регионы - Название»), and ticking the
  parent in the UI adds the children too. `load-mass-fields {boId}` lists the BO fields (mass signing = signing
  the linked records). `load-signature-phones {boId}` → `[{fieldId, label}]`, `load-mass-print-forms {boId}`
  → `[{boId, boName, pfRecords}]` per referenced BO.
- **Read back** with `load-signature-settings {boId, signatureId}` →
  `{fields, massFields, pfRecords, massPfRecords, isAllFieldsChosen, signaturePhone:{fieldId,label}}`.
- **Mass signing needs the referenced BO's own SIGNATURE widget.** The candidates carry three flags. The
  UI shows the matching message instead of a checkbox: `signFieldMissing` («в БО … необходимо добавить
  виджет ЭЦП/SMS»), `signFieldUnsupported` («…добавить такой-же тип подписания») and `signFieldEmpty`
  («…указать подписываемые поля/документы»). With the widget added the flag becomes
  Unsupported, and **nothing on the stand clears it** `[C]` — do not retry ticked fields or a print form on
  the linked widget, the same widget code or id, no phone on either side, a stand restart: the linked BO
  keeps `signFieldUnsupported` (and the mass FIELD row keeps `signFieldEmpty` as well). Every linked BO with a SIGNATURE carries it, hand-made ones included. The criterion is
  server-side only `[U]`, the client merely prints the flag. `load-mass-print-forms` answers one row per
  SIGNATURE widget of every BO referenced by ANY BO field (not only the mass fields), and its `pfRecords`
  stay empty, so the UI cannot pick a mass print form at all.
  `save-signature-settings` still ACCEPTS a mass print form the list does not offer, and the export carries it.
- **Code** — `save-signature-code {boId, signatureId, code}` (params) is **asynchronous**: an immediate
  `load-signature-code` still returns the old code. **Lock** — `load-access-group {boId, signatureId}` /
  `save-access-group` (params + the group as the body) is asynchronous too (~2–3 s). Groups go in through
  `view.orgUnitToAdd` and out through `orgUnitToDelete`, as for every lock (R5).
- **On the record card** the widget shows «Тип подписания: Выберите» → «ЭЦП» / «SMS» (the client enum
  `CHOOSE / EDS / OTP`; the type is chosen per signing, it is not a setting). «SMS» → «Подписать» opens the
  dialog. It calls `v2/instance-form/create-instance-by-signature {boId, boiId, draftId, fieldId, parentDraftId}`,
  `load-active-sms` and `load-filled-signature-group {boId, boiId, signatureId, draftId}` →
  `{fields:[{fieldId, label, value}], printFormList, signingPhone, maskCountry}`. The «Отправить SMS-код»
  button stays disabled while the record's phone field is empty. The rest of the flow (`generate-code`,
  `sign-otp`, `save-signed-data`, `load-signatures-list`) is `[U]`: it sends a real SMS. In
  scripts the result is `#получи подписи` → `Object/MybpmSignature[]` (`MYBPM-IMPORTS.md` §12a).
- **The archive form** (`signatures.<code>`) and what survives an import: `MYBPM-IMPORTS.md` §0.13 «SIGNATURE
  round-trips». In short, everything travels by CODE except `massPrintFormCodes`, which no import brings
  back (`[I]`: nothing is offered to resolve it against); re-importing onto the SAME BO also clears the phone
  and duplicates the print forms (trap 71).

#### System fields (natives) — settings `[C]`

A native is added over the API with `generate-business-form-field-by-native` + the §5b portion save.
A native's `fieldId` = its `code` = the native type (`CREATED_BY`, …) — use it wherever an
API takes a `fieldId`.

**Constructor** (gear on a native): tab 1 shows the native's name and, ONLY for `CREATED_BY` /
`LAST_MODIFIED_BY`, «Вид отображения» Табличный / Одиночный (the columns are chosen like on any `BO`
field); the other four have nothing there. Then the info tab (id, system type, code — the code cannot be
changed), the lock (operations VIEW and EDIT only), «Интеграция» (IN / OUT checkboxes, the time-zone box
for the `FULL_DATE` natives), the script tab and delete. No «Необходимо заполнить» / «Только для чтения»
block.

| setting | API (`editedFields` patch) | on the card |
|---|---|---|
| `label` / `labelMap` (rename) | kept | the new label |
| `hideLabel` | kept (no constructor control for natives) | label hidden, value shown |
| `viewType` `TABLE` / `SINGLE` + `boFieldRefs[].toShow` (`CREATED_BY`, `LAST_MODIFIED_BY`) | kept | TABLE = a table with the chosen columns of «Пользователи»; SINGLE = a chip with the first chosen column (e.g. the job title) |
| `needUploadToOutTable` | kept | — |
| `needLoadFromInTables`, `inMigrationTimezoneMinutes`, `isRequired` | **silently dropped** (read back `null`), also as one-key patches | — |
| `isReadonly` | meaningless: every native ALWAYS reads back `isReadonly: true`, `readonly: true`; `false` does not stick | read-only |
| lock | `load-field-access-group` / `save-field-access-group` with `fieldId: "<NATIVE_TYPE>"`, then `save-bo-field-chosen-access-right` — kept | — |

- `OPEN_COUNT` grows by one on every card open; `IN_MIGRATION_UPDATED_AT` is empty unless an
  IN migration wrote the record.
- **The archive does NOT carry a native's lock**: the export writes it (`AccessStructDto.fieldAccessStructMap.
  <NATIVE_TYPE>`), the import ignores it — and still sets `chosenAccessRight: true`, so the copy shows an
  orange lock over rights that are «всем». A dynamic field's lock in the same archive arrives. After an
  import, set native locks with `save-field-access-group` (`MYBPM-IMPORTS.md` §0.12 «What travels»).

#### Print forms (`v2/print-form`) over the API `[C]`

A print form is a .docx template on a BO. It is what a SIGNATURE's «Документы для подписания» lists. Every
call has its args in the PARAMS:

| step | call | note |
|---|---|---|
| 1 | `POST /web/v2/file/upload` | multipart, field `file`, the `token` header. Answers the new fileId as a JSON string (24 hex chars). The UI accepts only `.docx` |
| 2 | `create-draft {boId, printFormId:null}` | → draftId (a bare string). Pass `printFormId` to edit an existing form |
| 3 | `save-name {draftId, name}`, `save-type {draftId, type}` | type = the OUTPUT format `PDF` / `DOCX` |
| 4 | `save-file-Id {draftId, fileId}` | note the capital `I`. → `{fileName, pageCount}` |
| 5 | `apply-draft {boId, draftId}` | **asynchronous**: `load-print-forms` right after it may still be empty |
| read | `load-print-forms {boId}` → `[{printFormId, name, fileType, orderIndex}]`; `load-print-form {boId, printFormId}` → `+ fileId, fileInfo`; `get-print-form-code {boId, printFormId}` | the server derives the code from the name («Проба ПФ подпись» → `Proba_PF_podpis`); the change-code dialog changes it (below) |
| order | `save-print-form-order-indexes` P `{boId}` B `[{printFormId, orderIndex}]` | ALL rows, `0..n-1` in the new order → `printForms.<id>.orderIndex` |
| access | `load-access-group {boId, printFormId}` → the generic access DTO (`all, useAll, view, edit, create, delete, archive, export, duplicate, add`); `save-access-group` P `{boId, printFormId}` B the whole DTO | → `printForms.<id>.accessGroupId`. The UI uses only `view` («Просмотр») and `export` (download) |
| test values | `load-test-values {boId, draftId, type}`, `type` = `TEMPLATE` (the template's placeholders) / `BO` (every dynamic field label) / `NATIVE` (system fields) → `[{label, value, isFound}]`; `save-test-value` P `{draftId}` B `{label, value}` | stored apart from the BO, one set per BO keyed by label (below) |
| download | `GET v2/print-form/download-test ?boId&draftId` (a draft) or `?boId&printFormId` (a saved form) | the template filled with the test values; file name = the template's, extension of `fileType` |
| delete | `delete-print-form {boId, printFormId}`, `remove-draft {draftId}` | other rows keep their `orderIndex` |

An export carries the template itself: `printForms[]` on the BO and one `ExportStructFileDto` line per file
(`MYBPM-IMPORTS.md` §0.13 «Print forms»).

- **`save-file-Id` can take minutes** `[C]` (more than 2 minutes). A browser call
  keeps running after the automation's timeout, so a «retry» creates a second form; the code is not unique
  (both get the same code). Read `load-print-forms` before retrying. `delete-print-form` is asynchronous as
  well — the form is still listed for a few seconds.
- **Re-imports and rollbacks multiply forms** (trap 71): a re-import matches forms by `newId`, not by code.
- **Template placeholders** `[C]`: `${<field label>}` (`MYBPM-IMPORTS.md` §0.13 «Print forms»). A placeholder
  with no value stays literal in the result.

#### Print forms in the UI `[C]`

- **The panel** exists only after the record-card rail «+» picker ticks «Печатные формы» and the card
  СОХРАНИТЬ saves it (§5k). Its rail icon opens the list (`load-print-forms`) with «Добавить документ» at the
  bottom.
- **«Добавить документ»** → dialog «Добавление печатной формы» = `create-draft`. Typing «Наименование» =
  `save-name` at once; the radio «Файл при скачивании» DOCX / PDF = `save-type` at once; «Шаблон(*.docx)» takes
  only a .docx (upload → `save-file-Id` → `load-test-values TEMPLATE`) and shows a page preview. The right pane
  «Переменные» has tabs «Из шаблона» / «Из объекта» / «Системные» (`TEMPLATE` / `BO` / `NATIVE`) with a test
  value per row (`save-test-value` on typing). «Скачать с тестовыми значениями» = `download-test` of the
  draft. СОХРАНИТЬ (grey until name + template) = `apply-draft`; ОТМЕНИТЬ or a backdrop click = `remove-draft`.
- **A row** carries, left to right: the type icon (pdf/docx — downloads the form with the test values), the
  gear (the change-code dialog «Изменение кода Печатной формы»: `print-form/refresh-code` →
  `analyze-code-usage {boId, printFormId}`, `verify-print-form-code {boId, printFormCode}` while typing,
  «ИЗМЕНИТЬ КОД» = `apply-new-code {newPrintFormCode, refreshId}`, closes silently), the pencil (dialog
  «Редактирование печатной формы» = `create-draft {boId, printFormId}`), the lock (access popover: «Просмотр» /
  download, «ВСЕМ / ВЫБОРОЧНО» → `save-access-group`), the trash (confirm «Удаление печатной формы» →
  `delete-print-form`, the row drops locally). Dragging a row = `save-print-form-order-indexes` for all rows,
  sent even when the row lands where it was.
- **Renaming a form regenerates its code** from the new name: a custom code is replaced by the transliterated
  new name, so whatever names the old code (a SIGNATURE's `printFormCodes`) no longer finds the form `[I]`. An
  edit that keeps the name keeps the code. Set the code again with the gear dialog after a rename.
- **Test values are shared by all print forms of the BO**, keyed by label: a new form's dialog opens with them
  filled, and a form never given a value downloads with them.
- **A new form is listed FIRST** until an order is saved (every form has `orderIndex` 0).
- **`apply-draft` and the list reload right after it may show the OLD name** (stale read); reopening the panel
  shows the new one.

#### A nested table (`type:"BO"`, `viewType:"TABLE"`) on a record card `[C]`

Built over the API with the R1 cycle: `generate-business-form-field {boId, fieldType:"BO", fieldBoId:<child
BO>}`, then `viewType:"TABLE"` (+ `tabId` for a tab) on the DTO and in `editedFields`; a second save turns
the columns on — `editedFields: [{fieldId, viewType:"TABLE", boFieldRefs:[…each with toShow:true,
orderIndex:i]}]` (the generator returns every `boFieldRefs[].toShow:false`, trap 53). Two such fields
onto the SAME child BO keep separate lists per record.

- **On the card**: the table has «Добавить» → a picker that lists **every record of the child BO** (not
  only this record's) with checkboxes, its own «Добавить», «ВЫБРАТЬ» / «ОТМЕНИТЬ». The picker's «Добавить»
  opens a CREATE dialog of the child (`boiDialogType=CREATE`, `parentDraftId=<card draft>`); after
  «СОХРАНИТЬ» the new record comes back into the picker already ticked, «ВЫБРАТЬ» adds the ticked rows to
  the table. That is the picker mode, `isKindAddForSelect: false` (the generator's default outside a panel).
- **«Только добавить» mode** `[C]` — the field's settings show a switch «Выбрать и добавить /
  Только добавить» (i18n `select_and_add` / `only_add`), which writes **`isKindAddForSelect: true`**
  (`editedFields: [{fieldId, isKindAddForSelect:true}]`). Then «Добавить» opens the child's CREATE dialog
  at once — no picker, so existing child records can't be picked again. It is a mode of the table, not a
  right. The UI also turns on a registry column when `tableColToShow` is `null` (`assignTableColToShow`).
- **Row order**: before the card is saved the table shows rows in the order they were added; after
  «СОХРАНИТЬ» and reopening it shows them sorted by the child's first column. A script must not rely on
  either — sort it itself: set the child's sort (`save-bo-table-sort`, below) and read the rows with
  `F-VALUE_FROM_LIST-K-DYN-R-D-S-boi_fields` («Значения как в реестре» — the registry's order, no drafts)
  instead of `#Значение`, or do a selection pass (`ЦИКЛ COUNT раз { лучший = 10⁹; foreach строка: ЕСЛИ номер >
  пред И номер < лучший → лучший = номер; ЕСЛИ лучший < 10⁹ → пред = лучший; обработать }`, only `More`/`Less`/
  `And`) `[C]` (§5g «The script language»).
- **Sorting the table** `[C]` (travels in an archive as the child's `sortFieldCode` /
  `sortFieldOrder`, `MYBPM-IMPORTS.md` §2, `[C]`): the table reads its order from the CHILD BO —
  `load-bo-table-sort {boId:<child>}` (params) → `defaultOrdering`. The arrow on the header and the
  insertion order of newly added rows follow it. Set it with `save-bo-table-sort` (params `{boId:<child>,
  fieldId, order:"ASC"|"DESC"}`), the same call as the registry header click. The read-back lagged a few
  seconds (first answer `UNSET`, then `{fieldId, state:"ASC", archetype:"DYNAMIC"}`).
- **Size of the child's record dialog** `[C]`: the size is a setting of the child BO,
  `save-business-object-grid-layout-position` with a **body** of `{boId, gridLayoutPosition:{id:"0", x, y,
  w, h}}` (read: `load-business-object-grid-layout-position` params `{boId}`; `""` = never set = full
  size). The width is `w` of 16 columns of `0.9·innerWidth`. The height is `h` rows of 30 px, capped at
  `0.9·innerHeight` — the server takes any `h` `[C]`, so that cap is the only ceiling. The viewer re-centres `x = ceil((16−w)/2)`. A form of `R` rows
  needs `h = R + 5` `[C]` (title + button bar 99 px, body padding 28); without a position the dialog is
  90 % × 90 % of the screen. A child's window is narrower than its parent's (`MYBPM-IMPORTS.md` §0.8a step 7). For two fields in one row, `w:6, h:8` gives a
  compact dialog: fields plus the СОХРАНИТЬ/ОТМЕНИТЬ bar.
- **A required `INPUT_NUMBER` starts at 0** on a CREATE dialog, so it counts as filled. The red `*` and
  the warning appear only after the user clears it. `isRequired` really is on, but nothing forces the
  user to type a number.
- Driving it from an in-page script: `el.click()` on the picker's «Добавить» does nothing — dispatch
  `pointerdown`/`mousedown`/`pointerup`/`mouseup`/`click` at the element's centre (§10). The CREATE
  dialog animates in: find its inputs by their label, not by position, or the text lands in «Поиск поля».

#### The tool

`tools/create-bo-constructor.bun.ts` now drives all three families in one run:

```
bun tools/create-bo-constructor.bun.ts --token-file /tmp/token --group "Бизнес-объект" \
   --name "Проба виджеты конструктор" \
   --field "Наименование:INPUT_TEXT" \
   --widget "BUTTON:Кнопка:knopka_k:https://example.org/k" --widget "SIGNATURE:ЭЦП/SMS:ecp_sms_k" \
   --widget "CURRENT_USER:Текущий пользователь:cur_user_k" \
   --native CREATED_AT --native CREATED_BY --native OPEN_COUNT
```

It generates every element, lays them out, saves the BO once, then sets each widget's code and url
through the controllers above.

#### The archive route carries all of it — checklist items included

A «Чек лист» keeps its items in the field's **`defaultValue`** (a JSON string of `{label, checked}`), and
that key travels: imported items show up on a new record's form, `checked:true` ones ticked `[C]`. Do not look for them in
`options` / `fieldOptionsStruct` (that reads as «items are lost») — a checklist does not use them (an import ignores that struct on a
checklist and even resets the field's `optionSource` to `null`). Everything else — all 27 types with their settings, all six system fields, all ten widgets with their
codes and urls — survives the archive round trip unchanged.

### 5j. BO header settings — name, description, code, «Помечать новые», «Скрыть кнопку добавить», Карточка/Вкладка `[C]`

The settings of the BO ITSELF that sit in the constructor header and its gear popover. Format side:
`MYBPM-IMPORTS.md` §2 «BO header settings in the archive».

| setting | UI place | API (all `v2/business-objects/…`, PARAMS half, answer `""`) | archive key |
|---|---|---|---|
| name | header «Наименование:» input | portion `{businessObject:{id, nameMap, recordNameMap, description}}` | `name` |
| record name | — (no control of its own) | the same portion, `recordNameMap` | `recordName` |
| fields that name a record | «Карточка» view → gear right of the BO name in the canvas header → popover: search «Найти поля для заголовка карточки» + a checkbox per DYNAMIC field (no system fields, no `TAB_GROUP`), order badges 1, 2 …; tick / untick writes AT ONCE; no drag — a re-tick moves the field to the END | `save-bo-fields-for-bo-name` (§5i «Название записи») | `titleToShow` / `titleOrderIndex` on each field |
| description | header centre textarea | the same portion, `description` | `description` |
| code | gear → «Код бизнес - объекта» → pencil → dialog «Изменение кода бизнес объекта» | `save-business-object-code {businessObjectId, businessObjectCode}` — or the dialog's cycle, below | `code` |
| «Помечать новые (непросмотренные) записи» | gear → checkbox → «Сохранить» | `save-business-object-settings {businessObjectId, businessObjectCode, isTouchEnabled}`; read `load-bo-is-touch-enabled {boId}` | `isTouchEnabled` |
| «Скрыть кнопку добавить» | gear → checkbox → «Сохранить» | `save-bo-hide-add-button-from-registry {boId, hideAddButtonFromRegistry}` | `hideAddButtonFromRegistry` |
| Карточка / Вкладка | toggle «Карточка ◯ Вкладка» at the right end of the canvas header, writes AT ONCE | `save-boi-view-type {boId, type: "FORM"\|"TAB"}` | `instanceViewType` |
| record window size | eye icon right of that toggle → the record preview → drag its bottom-right corner, writes AT ONCE; close = a click outside it | `save-business-object-grid-layout-position` BODY `{boId, gridLayoutPosition}` (§5i «Size of the child's record dialog») | `gridLayoutPosition` |
| «Список полей» | gear → link → a field chooser (search + every field label, sorted by label) | none — navigation: a label click closes the popovers, opens the tab holding the field and scrolls the canvas to it, highlighted | — |

All of them read back in `load-business-object-by-id` at once. Defaults of a new BO: `isTouchEnabled: true`,
`hideAddButtonFromRegistry: false`, `instanceViewType: "FORM"`, `description: ""`.

- **The header name input writes BOTH maps** `[C]`: typing in «Наименование» overwrites `recordName`
  with the same text. A `recordName` different from the name comes from the API, an archive or the sidebar
  «Переименовать» (§5m); the screen shows it in one place only — the constructor palette's list of BOs (the drag
  source of BO-link fields) `[C]`. `load-bo-components` returns it beside `name`, and the record title does NOT
  use it (next point).
- **A record with no `titleToShow` field is named after the BO's `name`, not its `recordName`** `[C]` —
  the record tab carries the BO name.
- **«Скрыть кнопку добавить»** `[C]`: the registry loses its create button; the `⋮` there then offers only
  «Импорт из .xlsx» / «Экспорт в .xlsx» — records still come in through Excel and the API.
- **TAB** `[C]`: a record opens as a page tab (`display-instance?…&isTab=true&boiViewType=TAB`), FORM as a dialog.
- **`isTouchEnabled`** `[C]` as stored; what it does `[I]`: the menu-item editor asks
  `load-bo-is-touch-enabled` and shows the «needCountMenuItem» (unread counter) option only when it is true. The
  counter itself is `[U]` — records you create yourself are never «new» to you.
- **Archive** `[C]`: all seven keys of the table travel. A
  re-import WITHOUT `isTouchEnabled` / `hideAddButtonFromRegistry` / `instanceViewType` / `description` RESETS them
  to `true` / `false` / `FORM` / `null` — always ship every key.
- **The popover «Сохранить» re-sends the code** through `save-business-object-settings` (the input there is
  read-only), so that endpoint also changes the code.
- **The record window size is per BO** `[C]`: one `gridLayoutPosition` on the BO for every user, and only the
  constructor preview resizes it — the registry's record dialog opens at that size and has no resize handle. The
  preview re-centres `x = ceil((16 − w) / 2)` and shows `h` capped at `floor(0.9·innerHeight / 30)`; the stored `h`
  keeps the dragged value.

#### Changing the code — the dialog's cycle, and the two direct calls

The dialog runs controller **`bo/refresh-code`** — `/web/bo/refresh-code/<m>`, NOT under `v2` (a `v2/bo/…` call
answers 404): `analyze-code-usage {boId}` → `{refreshCodeDtoId, migrationType: [], alreadyInUse,
involvedInAnyMigration}`; poll `is-analyze-done {refreshId}` → `{done, errorMessage, scriptOwners, bpOwners}`;
then `apply-new-code {refreshId, newBoCode}` (answers `""` and the new code is live at once `[C]`); `cancel {refreshId}` drops it, though the run on the server goes on to its end `[I]`. The analysis scans the scripts and
processes that use the code (so the dialog can list them). Fields have the same cycle under `field/refresh-code`
(`analyze-code-usage {boId, fieldId}`, `apply-new-code {refreshId, newFieldCode}`).

- **In the dialog** `[C]`: opening it starts the analysis (`analyze-code-usage` + `load-business-object-code` +
  `is-analyze-done`); typing runs `verify-business-object-code` (debounced). A TAKEN code shows only an orange
  border and a warning icon — no text — and «ИЗМЕНИТЬ КОД» stays grey; the button is also grey while the analysis
  runs, the code is unchanged or invalid. «ИЗМЕНИТЬ КОД» = `apply-new-code`, the dialog closes with no message and
  the popover shows the new code at once. Each opening is a new analysis. The same dialog changes the code of a
  field and of a print form.

- `apply-new-code` before `done` answers `""` and changes NOTHING `[C]`.
- The dialog checks the new code on the client — not empty, no leading digit or one of `- = \` ~ ! @ # $ % ^ & * ( ) +`,
  no `#`, not a Java keyword or `id`/`in_id`/`out_id`/`inserted_date`/`in_status`/`occupied_id`/`occupied_at`/`removed`
  (`[I]`) — and on the server: `verify-business-object-code {businessObjectCode}` → `false` for an empty
  or TAKEN code, `true` for anything else, Cyrillic and spaces included `[C]`.
- **`save-business-object-code` and `save-business-object-settings` change the code at once and check NOTHING**
  `[C]` — they accept a code already used by another BO of the company (two BOs then share it), Cyrillic,
  spaces and the empty string. They also skip the usage analysis, so scripts and processes that name the old
  code are not migrated. Before calling either, run `verify-business-object-code` yourself.
- **Only one field-code analysis runs on the stand at a time** `[C]` — an `analyze-code-usage` started while
  another one is still running (any field, any company; BO-code analyses are counted apart) gets a
  `refreshCodeDtoId` the server does not keep: `is-analyze-done` answers `done: true`, `errorMessage: null`
  at once, and `apply-new-code` then fails with `RuntimeException «no refreshCodeDto with id: …»`. An unknown
  id behaves the same — **`done: true` within a second or two is NOT a finished analysis**; a real one takes
  ~35 s. `cancel` does not free the slot, and each lost call seems to keep it busy longer `[I]`: run code
  changes one at a time, never in parallel, never cancel-and-retry in a loop; if analyses keep coming back
  instantly, stop calling for ~5 min, then one analysis runs normally (trap 59).

### 5k. Card tabs — `boTabs`, `delBoTabs`, the messenger link field `[C]`

The icons on the right-hand rail of a record card. Constructor: «Карточка» view → the rail right of the form →
`+` → a checkbox list «Чат / Люди / Файлы / История / Печатные формы / Telegram / WhatsApp»; a tab is removed by
its trash icon (confirm «Удаление вкладки бизнес-объекта. Продолжить?») or by unticking it (no confirm); HISTORY and
WHATSAPP/TELEGRAM carry a gear instead of a trash icon — for a messenger tab the trash sits in the gear's popover
(below). The list has a search box; Telegram / WhatsApp are disabled there while the company's messenger is not
connected `[C]` — so is the whole «Использование» tab of Settings → «Мессенджеры» (§5n). Nothing is written until
the card «СОХРАНИТЬ». Format
side: `MYBPM-IMPORTS.md` §2 «BO card tabs in the archive».

**Reorder the rail** `[C]`: the rail has no drag. Its order is the order the boxes were ticked — untick a tab and
tick it again to move it to the END, repeat until the order is right, then «СОХРАНИТЬ». The save sends `boTabs` in
rail order with `orderIndex` 1, 2 …; an untick + re-tick of a saved tab nets out (`delBoTabs: []`).

On the record card: CHAT = the record's chat («N собеседников», message box), PEOPLE =
its participants, FILES = a file list with «Загрузить файл», PRINT_FORM = the print forms, HISTORY = the journal
(§5h «История»). The rail follows `orderIndex`; a click puts `boTabType=<TYPE>` into the URL.

**CHAT and PEOPLE on the card** `[C]`:
- Opening a card sends `v2/chat/ensure-room` (the controller also has `load-room-type {businessObjectId}` and
  `load-persons-for-mention {searchValue, chosenMembers}`). CHAT = «N собеседников» + ⊕, the message list, a box
  «Введите сообщение» with @-mention, attachment and microphone; Enter sends.
- **The messages do not go through `/web/v2`**: a WebSocket `ws://<stand>/websocket` carries JSON frames
  `{service, params}` — `chat/message-list/send-message {roomId, text, replyMessageId:null, imageFileId:null,
  appealToUserIds:[]}`, `user-read-message {messageId, chatType:"BOI"}`, `user-started-edit-text` /
  `user-stopped-edit-text {roomId}`; `roomId` = the record id. The rest of that service is read off the client
  `[I]`: `load-page {roomId, pageId}`, `load-writing-users`, `watch-room` / `unwatch-room`, `load-message-by-id`,
  `delete-message {messageId}`, `chat/reply-message`; the server pushes `page`, `new-message`, `deleted-message-id`,
  `set-writing-text-users`.
- PEOPLE = «Участники: N», a row per member (initials, name, e-mail, trash) and «⊕ Пригласить сотрудника». It and the
  chat's ⊕ open the SAME person picker (company tree, a checkbox per person, `v2/org-unit/load-filtered-persons-v2`);
  ticking and closing it → `v2/business-object-instance/add-members-to-instance` P `{businessObjectId, boInstanceId}`
  B `[{id, type:"PERSON", name, avatar, parentGroupNames, email}]`. Trash → «Исключение из участников» ДА / НЕТ →
  `delete-members-from-instance` B `[{id, type}]`. Read with `members-of-instance {businessObjectId, boInstanceId,
  draftId}`.
- **The current user is never listed nor counted** — the author is a member from the start, so «Участники: 1»
  means one OTHER person.

**API** — `save-business-object-portion` with a PARTIAL BO inside `jsonPart` (R1), nothing else of the BO changes —
**a bare body `{businessObject:…}` without `jsonPart` answers an id too and changes NOTHING** `[C]`:
```js
{businessObject: {id, boTabs: [{type: "CHAT", orderIndex: 1}, {type: "FILES", orderIndex: 2}], delBoTabs: ["PEOPLE"]}}
```
- **`boTabs` is an UPSERT, not the full set** — a tab left out of the list stays. Only `delBoTabs: [<type>]`
  removes one. A new `orderIndex` on a listed tab moves it. The card «СОХРАНИТЬ» sends the whole list
  renumbered 1..n plus `delBoTabs` for what was removed.
- **Nothing is validated** — `TELEGRAM` was accepted on a BO outside the company messenger list, with no
  messenger connected (`messenger/settings/load-messenger-bo-settings {messengerType}` →
  `{isActive:false, isConnected:false, boAllow:[]}`). The card then shows the tab: without a link field a click
  answers the error «no filed with id =null», with one it is disabled. The constructor offers TELEGRAM/WHATSAPP
  disabled in its list («выберите данный бизнес-объект в меню Настройки»), so only the API or an archive puts the tab
  on a BO of a company whose messenger is not connected.
- **Messenger tab in the constructor** `[C]`: the rail tab's gear → popover with a gear (settings) and a trash
  in its header. Settings: «Выберите метод поиска» → Логин / Телефон, then «Выберите поле» → the fields of the
  matching type (Логин → `INPUT_TEXT`; Телефон → `INPUT_PHONE` `[I]`); the popover «СОХРАНИТЬ» writes the link field AT
  ONCE (`save-messenger-link-field-id`, no card save). A click outside an open dropdown only closes it — the first
  click on «СОХРАНИТЬ» is eaten. Trash → confirm «Удаление вкладки бизнес-объекта. Продолжить?» → the tab leaves the
  rail, the card «СОХРАНИТЬ» writes `boTabs` without it; **the link field stays set** — clear it with
  `fieldId: null` (next point).
- **Link field** (the field whose value — a Telegram login for `INPUT_TEXT`, a phone for `INPUT_PHONE` — ties a
  record to a messenger chat): `v2/business-objects/save-messenger-link-field-id {boId, fieldId, messengerType: "TELEGRAM"|"WHATSAPP"}`
  (PARAMS half, answers `""`; `fieldId: null` clears it), read back in `load-business-object-by-id` as
  `tgLinkFieldId` / `waLinkFieldId`. `get-messenger-link-field-id {boId, messengerType}` →
  `{userSearchType: "LOGIN"|"PHONE", linkFieldId}` LAGS: right after the save it still answered `null`, a few
  seconds later the field and `LOGIN`. Read `load-business-object-by-id` instead. The structure export reads the
  same lagging source — an export right after a link change can carry the old link; wait ~10 s. The search method of the
  constructor form is not sent — the server derives `userSearchType` from the field type.
- **Archive**: `boTabs` (a map) travels and only ADDS; the links travel as `messengerFieldCode` (Telegram) and
  `whatsAppFieldCode` (WhatsApp), and a re-import never clears them (`MYBPM-IMPORTS.md` §2).
- What a connected messenger does with the tab (chat mirroring, the user search) is `[U]`; the company switch is
  `messenger/settings/save-messenger-bo-settings` (company-wide).

### 5l. BO views — «Календарь», «Карта», «Группировка» `[C]`

Three registry views are switched on the BO itself. Format side: `MYBPM-IMPORTS.md` §2 «BO views in the archive».

| view | UI place | API (`v2/business-objects/…`, PARAMS half, answer `""`) | archive key |
|---|---|---|---|
| calendar | constructor view «Календарь» → toggle «Включить календарь» | `save-is-calendar-enabled {boId, isCalendarEnabled}` | `isCalendarEnabled` |
| map | constructor view «Карта» → toggle «Включить карту» | `save-is-map-enabled {boId, isMapEnabled}` | `isMapEnabled` |
| grouping | `…/editing/<boId>/grouping-editing` → toggle «Включить группировку» | `save-is-grouping-enabled {boId, isGroupingEnabled}` | `isGroupingEnabled` |

- Read back: `load-bo-calendar-enabled` / `load-bo-map-enabled` / `load-bo-grouping-enabled {boId}` → `true|false`,
  or the three keys of `load-business-object-by-id`. **The loaders lag a few seconds** — right after a switch they
  still answered the old value, ~8 s later the new one.
- **Nothing is validated**: map and grouping were accepted on a BO without a `GEO_POINT` and without a reference
  field (the editor only shows a «disabled» text in that case).
- The registry's view chooser (top right, «Список ▾») lists «Календарь» / «Карта» / «Группировка» exactly for the
  enabled flags; switching one off removes it from the chooser.

**Calendar.** The event title is the «Настройка отображения заголовка» chips: `v2/calendar/save-calendar-view-titles
{boId, titles: [{id: <fieldId>, name: <label>}]}` (PARAMS half; the whole list each time), read by
`v2/calendar/load-calendar-view-settings {boId}` → `{titles, template}`. With «Дата» and «Статус» chosen the event
reads «Статус : Новый, Дата : 05.10.2026». A new BO starts with one title (the name field, or another field — the
default is not stable). **The titles do NOT travel in the archive** — no key in the export; a re-import leaves the
stand's titles alone, a copy gets its own default. The hover card is `calendarCardTemplates` (§5i, travels).
Which dates place an event: `needShowToCalendar` (§5h).
- **Titles in the constructor** `[C]`: «Календарь» view → «Настройка отображения заголовка:» = chips + `⋮`. `⋮` →
  picker (search + every field, `TAB_GROUP` included; loaded by `load-bo-field-records {boId}`): a tick appends
  the field, an untick or a chip's `×` drops it — each AT ONCE, the whole list. The chips have no drag: the order is
  the tick order, a re-tick moves a field to the end. The last chip can go too (`titles: []`), then a link
  «Выберите» opens the same picker.
- **Hover card** `[C]`: «Настройка отображения информации при наведении:» → gear → dialog: left = search +
  «Динамические поля» / «Системные поля» (`v2/calendar/load-calendar-card-fields {boId}` → only the fields not on the
  card yet), right = the card's header / content / footer. Drag a field onto a zone; the header holds ONE field (a
  second one replaces it), content and footer several; drag it back onto the list to remove it. «СОХРАНИТЬ» =
  `v2/calendar/save-calendar-card-template` P `{boId}` B `{header, content, footer, headerDelFieldIds,
  contentDelFieldIds, footerDelFieldIds, alreadySelectedIds: []}`, items `{fieldId, label, orderIndex, kind:"DYNAMIC",
  native:false, dynamic:true}` → `""`; the server fills `alreadySelectedIds`, the `*DelFieldIds` are loose client
  bookkeeping. Read back: `load-calendar-view-settings` → `template.cardTemplate`.
- **Where the card shows** `[C]`: the registry calendar (view chooser → «Календарь», period link Месяц / Неделя / День)
  shows it on mouse-over of every event in the MONTH view; in the WEEK view only a timed event (`FULL_DATE`, in the hour
  grid) gets it, an all-day `DATE` event in the top strip has none. The card lists «label: value» per field.
- **Card and Gantt columns through an archive** `[C]`: the export carries the card as `calendarCardTemplates
  {header, content, footer, headerDelFieldCodes, contentFieldCodes, footerDelFieldCodes}` — each zone keyed by FIELD
  CODE, `{"<code>": {label, orderIndex, kind: "DYNAMIC"}}` (the middle bookkeeping key really is spelled
  `contentFieldCodes`) — and the Gantt columns as `timelineTemplates {"<PERIOD field code>": {columns: {"<field code>":
  {order, archetype: "DYNAMIC"}}}}`, each column field also carrying `gantTableLocations {"<PERIOD field code>":
  {colToShow, colOrderIndex}}`. Onto a new BO (a copy) both arrive as exported. **A re-import MERGES per field and
  never removes**: a listed field is added to its zone or column list (or updated), an unlisted one stays where it was
  with its old order (two columns may then share one `order`), the `*DelFieldCodes` keys are ignored, empty zones and
  `timelineTemplates: {}` change nothing; the `label` is stored as shipped. A card field or a column is removed only
  on the stand: the card dialog / `save-calendar-card-template`, `v2/timeline/remove-column`.

**Map.** The registry «Карта» is a Leaflet map of the BO's `GEO_POINT` values, one marker per record.
Points come from `v2/geo/load-bracket-boi-points` (body = the registry bracket filter `{boId, dynamicFilters,
nativeFilters, brackets, search, paging:{offset, limit, hasNext}, ordering, state}`) → `[{boiId, coordinate:{lat, lon},
fields:[{label, displayValue, …}]}]` — **and the `fields` of a point are the KANBAN card template's fields**. So:
- **A BO with a `DROPDOWN_SINGLE` that has no kanban card template cannot show its map** `[C]`: as soon as it holds a
  record, `load-bracket-boi-points` answers NullPointerException «cardTemplate is null» and the map stays empty;
  the kanban view and the constructor's kanban editor die with the same error. A BO built in the constructor gets
  the template on its own; an ARCHIVE BO gets it only from `kanbanCardTemplates` (`MYBPM-IMPORTS.md` 0.5c), and
  an archive BO with a dropdown imported without one is broken this way (trap 61).
- **Two repairs, both keep the records** `[C]`: `v2/kanban/save-kanban-card-template` P `{boId, fieldId:<dropdown>}`
  with a header field (§7), or a re-import with `kanbanCardTemplates` for that dropdown — the map, the kanban view and
  the editor come back.
- A BO with a GEO_POINT and no dropdown at all needs no template `[C]`: its point carries EVERY form field,
  and the map opened from a menu item with `isMapEnabled` shows the marker.

**Grouping.** The levels and columns are per FIELD, `groupingInfo {colToShow, colOrderIndex, nodeTreeActive,
nodeTreeLevel}` (`nodeTreeActive` + `nodeTreeLevel` 0.. = a tree level, `colToShow` + `colOrderIndex` = a table
column), saved by `v2/boi-grouping/save-business-object-grouping-fields` with a BODY `{businessObjectId, fieldList:
[{fieldId, archetype: "DYNAMIC", groupingInfo}]}` (only the listed fields change); the constructor tree is
`load-business-object-grouping-tree {boId}`. A tree level must be a `BO` / `CO` field with `viewType` `SINGLE` or
`MULTIPLE`.
- **The constructor page has no button** — the view chooser does not list it. **Loading
  `…/editing/<boId>/grouping-editing` directly gives a blank page**; it renders only when reached inside the app:
  open another editor page of the BO, then `history.pushState({}, '', '/business-objects/editing/<boId>/grouping-editing');
  dispatchEvent(new PopStateEvent('popstate', {state: {}}))`. Its toggle writes `isGroupingEnabled` like the API.
- **The registry «Группировка» is dead on this build** `[C]`: the view calls
  `v2/boi-grouping/load-bo-instance-grouping-table` and `load-bo-instance-grouping-root` — both **404** on the
  server; only `load-bo-instance-grouping-search` answers (`{nodes: [], hasNext: true}`). The view shows an empty
  tree. Do not offer grouping to a user; the flag and the levels store and travel, nothing renders them.
- **The editor** `[C]`: without a `SINGLE`/`MULTIPLE` BO field it shows only a text that there is no such attribute.
  Left: the toggle (at once); when on, its label becomes a link «Включить группировку :» → a level picker (only
  `SINGLE`/`MULTIPLE` BO fields): a tick writes `groupingInfo {nodeTreeLevel:0, nodeTreeActive:true}` AT ONCE and
  asks `v2/boi-grouping/load-business-object-grouping-next-candidate` P `{groupingBo:<boId>, currentBoId:<referenced
  BO>}` for the next level's candidates; an untick writes `{nodeTreeActive:false, nodeTreeLevel:null}`. Right: the
  columns header `+` → picker of every field but `TAB_GROUP`; a tick writes `{colToShow:true, colOrderIndex:<n>}`, the
  hover trash `{colToShow:false}` — AT ONCE, the remaining columns are NOT re-indexed.

**Timeline («Диаграмма Ганта»).** One columns table per `PERIOD` / `PERIOD_TIME` field; a BO without one has no
timeline. Templates: `v2/timeline/load-templates {boId}` → `[{boId, label, timelineFieldId, columns:[{fieldId, label,
orderIndex}]}]` (archive key `timelineTemplates`, `MYBPM-IMPORTS.md` §2). Constructor view chooser → «Диаграмма Ганта»
(`…/editing/<boId>/timeline-editing`), every action AT ONCE `[C]`:
- `+` → picker (every field but `TAB_GROUP`): a tick = `v2/timeline/save-columns` P `{boId, timelineFieldId}` B
  `[only the new column {fieldId, label, orderIndex:<last+1>}]` (append) + `save-table-locations-for-timelines` P
  `{boId}` B `[{fieldId, archetype, gantTableLocations:[{timelineFieldId, colOrderIndex, colToShow:true}]}]`.
- Hover a header cell → only a trash (no sort): `remove-column` P `{boId, timelineFieldId, fieldId}` + table-locations;
  an untick in the picker does the same. **The LAST column can be removed** (unlike the registry columns).
- Drag a header cell = `save-columns` with ALL columns in the new order. The fields' own `gantTableLocations` keep
  stale indexes then — `timelineTemplates` holds the order. No column resize.
- **The card «СОХРАНИТЬ» fills empty lists on the CLIENT**: it adds the top field (by `y`, then `x`; not `TAB_GROUP` /
  `PROGRESS_BAR`) to every timeline with no column (`v2/timeline/save-column-for-timelines` P `{boId,
  timelineFieldIds}` B `{fieldId, label, orderIndex:0}`); the same client step makes the first 3 fields registry
  columns when the BO has none (`save-business-form-field`) `[I]`. A portion save over the API does neither.
- Registry: the view chooser lists «Диаграмма Ганта по полю <label>» per `PERIOD` field →
  `…/viewing-list/bo/<boId>/timeline-view?fieldId=<periodFieldId>…` (without `fieldId` the page is blank); left table
  = the template columns in their order, right = bars «dd.mm.yyyy – dd.mm.yyyy», link «Масштаб». A licence banner of
  the Gantt library sits at the bottom (trap 56).

### 5m. The constructor sidebar — BO groups and the BO's row: «Дублировать», «Переименовать», order, «Добавить в группу», «Экспортировать», «Удалить», the create-record iframe URL `[C]`

The left list of the constructor (`/business-objects/editing/<boId>`) shows the BOs by group; the row's ⋮ menu has
«Права доступа» (menu rights, known), «Переименовать», «Добавить в группу», «Дублировать», «Экспортировать»,
«Удалить». All calls below are `v2/business-objects/…` and answer `""` unless said otherwise. Read the list with
`load-business-object-groups {forEdit: true}` (PARAMS) → `[{id, name, code, orderIndex, kind, records: [{id, name,
orderIndex, boCategory}]}]`, records sorted by `orderIndex`. Format side: `MYBPM-IMPORTS.md` §2 «BO place in the
sidebar».

**The groups** `[C]` (their calls: §5 «Verifying an import through the API», the group lifecycle):
- **The sidebar lists only the groups that hold a BO** — it reads `load-bo-groups {forEdit: true}`, which leaves out
  a group with no BO the user sees. A new empty group stays on screen only until the page reloads; then it is gone
  from the list and from «Добавить в группу», and only the API (`move-business-object-to-group`,
  `save-business-object-group`, `delete-business-object-group`) or an archive reaches it. Fill a new group before
  leaving the page.
- **Create** — caption ⊕ → «Группа» → `create-business-object-group {orderIndex, kind: "MANUAL"}` at once, no dialog;
  the group «Группа №N» (code `Gruppa__N`) opens its name input focused. `orderIndex` = after the last LISTED group,
  so it can repeat a hidden empty group's value.
- **Rename** — ⋮ «Переименовать» (or the new group's open input): typing saves by itself after 500 ms —
  `save-business-object-group` BODY = the whole group with the new name, one call per typing burst; Enter and a
  click away only end the editing.
- **Code** — ⋮ «Изменить код» → popover «Изменение кода группы»: a well-formed code is checked while typing with
  `verify-business-object-group-code {boGroupId, boGroupCode}` (taken → a red icon, no text); СОХРАНИТЬ →
  `save-business-object-group` with the new code. With no call and no message (СОХРАНИТЬ just stays grey) the
  popover refuses an empty code, a space, Cyrillic, a leading digit and a hyphen. ОТМЕНИТЬ returns to the ⋮ menu.
- **Delete** — ⋮ «Удалить» → `v2/delete-script-usage/analyze-bo-group {boGroupId}` → `is-analyze-done {analyzeId}`
  → dialog «Удаление группы БО: использование в скриптах» (the script usages; УДАЛИТЬ ВСЁ РАВНО / ОТМЕНИТЬ) →
  `delete-business-object-group {boGroupId}`. **It deletes the BOs in the group too** — the dialog speaks only of
  scripts; which BOs survive: §5 (the group lifecycle). Trap 74.
- **«Общее» (`kind: DEFAULT`) has no ⋮** — it is not renamed, recoded or deleted in the UI.
- **Groups cannot be reordered by drag** `[C]`, a real mouse included: every group block is itself the drop list of
  its BOs, and the list of groups is exactly as large as the groups, so the dragged group always falls into the BO
  list of the group under the pointer and the drop sends nothing. (The client's group-drop handler — `save-business-object-group`
  with the midpoint `orderIndex` — is never reached.) Move a group with `save-business-object-group` BODY = the whole
  group with the new `orderIndex` (the sidebar shows the new order after a reload `[C]`) or the archive's group line.

**The list search finds BOs by NAME only** `[C]`: «Поиск» above the groups filters on the client (no call) and
collapses the groups — open a group to see what matched. A BO code finds nothing there; code → BO is
`load-bo-id-by-code {boCode}` (or the code line of each BO's header gear, §5j).

**«Дублировать» = `clone-business-object {boId}`** (PARAMS) → `{id, name, orderIndex, boCategory}` of the new BO; the UI
asks nothing and jumps to the clone's editor (its header still shows the source's name until a reload). What the clone
gets:
- name `Копия_<name>_<N>` and code `<code>_<N>`, where N is a company-wide clone counter (one per clone,
  deleted ones included). **The other languages come out as `Copy_null_<N>` / `Көшірме_null_<N>` / `Köşırme_null_<N>`**
  when the source has no text in them — rename the clone in every language you show.
- the same group and the same `orderIndex` as the source;
- every field with the **same field ids and codes** (a field id is unique only inside its BO), the card layout, the
  registry columns, `boTabs`, the messenger link fields, `instanceViewType`, the header flags, the calendar/map/grouping
  flags, `groupingInfo`, the kanban card template, record rights and the menu-rights record;
- **the scripts, all versions** (work and test) as NEW script modules whose `scriptId`s repeat the source's — the
  definitions are stored per (module, scriptId), so editing the clone's script leaves the source alone; the hooks fire on the clone's records;
- NOT copied: the records, the calendar event titles (the clone gets a default), the create-record iframe token, menu
  items;
- **a business process clone loses its work version**: both versions and both diagrams copy byte for byte, but the old
  work version comes back with `isWork: false` (the test one stays test) — publish one before the process can run.
A record saved into a clone through §6a is an ordinary record of the clone.

**«Переименовать» = `save-bo-record`** BODY `{id, name}` — and on this build it writes **`recordName` only**: `name`,
`nameMap`, the sidebar row and the header keep the old name, also after a reload and a 10-s wait (UI and API alike);
the new text shows only in the constructor palette's list of BOs (§5j). The working rename is the header «Наименование» input (§5j), which writes `name` and
`recordName` together. Trap 63.

**Order inside a group = `save-bo-record`** BODY `{id, orderIndex}`. Dragging a row sends it with the midpoint of the
two neighbours' `orderIndex`. **Every archive-created BO carries the template's `orderIndex` 47480000**, so two archive
BOs side by side have the same value, the dragged row gets that value too and after a reload it falls back to the end
of the block of equal values — the drag is lost. Give such BOs distinct values
(this call, or `orderIndex` in the archive). A BO with `orderIndex: null` (a re-import without the key, `MYBPM-IMPORTS.md`
§2) is listed first in its group. Trap 64.

**«Добавить в группу» MOVES the BO** — the submenu is a radio list of the groups, one choice, and it calls
`move-business-object-to-group {boId, boGroupId}` (PARAMS); the BO leaves its old group and keeps its `orderIndex`.
Works on clones, archive BOs and constructor BOs alike. Dragging a row into another group does the same plus a
`save-bo-record` for the place. **A group created on this page takes no BO until it has been expanded once**
`[C]`: picking it closes the popover and sends nothing (the client fails before the call). Expand the new group (its
arrow → `load-bo-records-by-group-id {groupId, forEdit: true, searchValue: ""}`), then move; the rows may not redraw
until a reload. Trap 75.

**«Экспортировать» downloads nothing** `[C]`: it opens the export screen
(`/settings?formType=export&settingsOpenPageUrl=import_export`) and puts the BO into the export basket —
`struct/save-bo-export-records` BODY `[{boId, boName: <its recordName>, boCategory, hasScript, isStructureExport: true,
isAccessRightsExport: true, isScriptsExport: false}]`: structure and access rights, no scripts. The export itself is
that screen's button (§5 «Export tab»).

**«Удалить»** `[C]` → `load-bo-usage {boId}` → `{menuItemNames, refBoNames}` and `v2/delete-script-usage/analyze-bo
{boId}` (+ `is-analyze-done`) → dialog «Удаление бизнес-объекта»: «Последствия удаления» (menu items and BOs that
reference it), «Места использования» (scripts), УДАЛИТЬ ВСЁ РАВНО / ОТМЕНИТЬ → `delete-business-object
{businessObjectId}` → `""`. The page stays on the deleted BO's editor, with no message. The delete is soft (§5 «A
deleted BO comes back»): **its records stay readable by the BO id** (`load-bo-instance-bracket-table`), and **the BO
leaves the export basket**. The menu items, referencing `BO` fields and composite links the dialog lists are removed
with it for good — §5b «Delete a BO».

**The create-record iframe URL** — header gear → «Сгенерировать встраиваемый URL на создание» → «Пользователь:
Выберите» (a person chooser, `v2/org-unit/load-filtered-persons-v2`) → «Сформировать»:
- `generate-create-bo-token {boId, personId}` → a bare 216-character token; `load-create-bo-token {boId}` →
  `{createBoToken, boId, orgUnitRecord: {id, name, email, …}}`, or `""` when none was made.
- The three URLs are `<origin>/iframe/<token>/bo?globalLang=rus|eng|kaz`. The page shows the BO's create form with
  «СОХРАНИТЬ» / «ОТМЕНИТЬ»; a record saved there lands in the BO (`isTouched: true` for the BO's owner).
- **Generating again revokes the old token**: `v2/auth/load-create-bo-token-record {createBoToken, timeOffsetZoneInMinutes,
  timezoneRegion}` (PARAMS, no login needed) answers `{createBoToken, boId, personId}` for the current token and
  RuntimeException «can't find by token» for the previous one. There is no other way to revoke.
- The token is per BO: a clone does not inherit it, the archive does not carry it.
- **Opening the URL in a browser that is logged in to the stand stores the token in that origin's localStorage**
  (`LOCAL_Screate_bo_token`), and an HTTP interceptor then adds a `create_bo_token` header to EVERY request of that
  origin, the user's own session included. Remove the key after testing an iframe URL. Trap 65.
- The token alone is not a session: a request with only `create_bo_token` (no `token`) answers SecurityError «Illegal
  Session». Which person a record made through the URL is authored by, and whether the page works in a browser with no
  stand login at all, is `[U]` (needs a logged-out browser).
- The iframe page itself is the Angular route `/iframe/:createBoToken/bo` (`IframeModule`), which calls
  `load-create-bo-token-record`, stores the token, then opens the ordinary record form in CREATE mode.


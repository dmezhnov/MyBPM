## 0U. COOKBOOK — drive a running stand from this section alone

**Read this section if your job is «do X on a live MyBPM stand»** — create a business object, import a
structure archive, hand out access rights, build a menu, import records from Excel, or read any of it
back. It is self-contained: the transport, the authentication, one complete request with its complete
answer, and then one numbered recipe per task with literal payloads. Sections 1–12 are the material
for exotic cases; this one is *what to send*.

Two rules that apply to every recipe:

- **Everything here is plain HTTP; tools are optional.** Every step below is executable with `curl` or
  `fetch` and nothing else. The `tools/*.bun.ts` scripts named next to a recipe come from the repository this
  document belongs to and are NOT shipped with it. **If they are available, prefer them** — they make exactly
  these calls and check the answers; if not, follow the text — the result is the same. The same holds for
  the **`mybpm-stand` MCP server**: its tools connected → §0U.8 says which recipe each one makes.
- **Never infer the result of a call — read it back.** Every recipe ends with a verification step that
  says which call to make and which field to compare. The stand answers HTTP 200 to a great many things
  it did not do (§0U.2).


### 0U.1 What you must have before the first call

Ask the user for these, one request at a time, and wait for the answer:

1. **The stand URL** — e.g. `https://<stand>`. Everything below is `POST <stand>/web/…`.
   An archive or an export never carries the host; the user is the only source.
2. **The company (tenant)** — one host serves several: `<stand>` serves both `<company-c>` and `<company-a>`.
   The tenant is selected by the credentials/token, not by a header or a parameter, but you need its name
   to talk about it and to know which sidebar you are looking at. **Never assume a screen or a BO group
   exists because another company on the same host has it.**
3. **Authentication**, one of the two routes below. With the `mybpm-stand` MCP server connected there is
   nothing to ask: it holds the accounts (§0U.8) — `stand_list` names each account with its stand and company; an account
   it does not hold yet is added by the user on its accounts page (`stand_accounts`), never through the chat
   (a local stand — `localhost` — may also be added with `stand_account_save`, which takes the password).

#### Route A — log in headlessly (username + password)

```
POST <stand>/web/v2/auth/v3/login
Content-Type: application/json

{"useParamsFromBody":true,
 "params_Lr1oSgwPR8":null,
 "body_o1nhHUG480":{
   "dXNlcm5hbWU=":"<base64 of the username>",
   "cGFzc3dvcmQ=":"<base64 of the password>",
   "timeOffsetZoneInMinutes":-300,
   "timezoneRegion":"Asia/Almaty",
   "clientType":"WEB",
   "userAgent":"curl",
   "pushToken":null,
   "clientVersion":""}}
```

- The two magic keys are not a typo: the client sends the username under the literal key
  `dXNlcm5hbWU=` (base64 of `username`) and the password under `cGFzc3dvcmQ=` (base64 of `password`),
  **and the values are base64 too** (`btoa(unescape(encodeURIComponent(value)))`, i.e. base64 of the
  UTF-8 bytes). `clientType` is `WEB` or `MOBILE`.
- **The response body IS the token** `[C]` — a JSON string (`"abc…"`, ~236 bytes with the quotes); **strip the
  quotes** and send the rest as the `token` header of every later call (with the quotes: `SecurityError`
  «Illegal Session», as in route B). `GET /web/v2/auth/load-auth-info` with that header names the user
  and lists their `functionCodes` — the quickest check that the login landed on the intended account.
- Wrong credentials answer **HTTP 401** with
  `{"message":"Не верен пользователь и/или пароль","errorType":"IllegalLoginOrPassword",…}` `[C]`.
  A malformed login body answers 400 or 500 instead (trap 36) — read `errorType`, the status alone does not say
  which error it is (§0U.2).
- `POST /web/v2/auth/load-token` (empty params and body) returns the token of the CURRENT session, and
  `GET /web/v2/auth/load-auth-info` describes who you are. `GET /web/v2/auth/logout` ends the session.

#### Route B — take the token out of a logged-in browser

The **confirmed** route `[C]`:

```js
localStorage.LOCAL_PRIVATE_SwebToken     // in DevTools on a page of the stand
```

**Strip the surrounding JSON quotes.** The raw value is a JSON string (`"abc…"`); the header takes
`abc…`. Sent with the quotes, every call answers `SecurityError` «Illegal Session» — which therefore
means «bad token», not «expired session».

- No cookies and no company header are needed: **the token alone selects the user and the tenant**
  `[C]`. A curl/Bun client outside the browser needs nothing else.
- The token is short-lived. Read it again at the start of a session, keep it in a file, never in a
  command line and never in a commit.
- **A browser-automation tool may refuse to return the token** — some refuse any value derived from
  `localStorage` or from a response header (§10). Then keep the token INSIDE the page and call the API
  from there — the in-page helper of §10; a human (DevTools) or Route A gets a token for a standalone client.

### 0U.2 One complete call — request, success, error

Every `/web` endpoint takes the same envelope. Two magic keys carry what a normal API would put in the
query string and in the body:

```
POST <stand>/web/v2/business-objects/load-business-object-by-id
Content-Type: application/json
token: <the token, no quotes>

{"useParamsFromBody": true,
 "params_Lr1oSgwPR8": {"businessObjectId": "OpmGDzaQRUT27jky"},
 "body_o1nhHUG480":  {}}
```

Answer — HTTP 200, the DTO itself, no wrapper:

```json
{"id":"OpmGDzaQRUT27jky","name":"Проба UI","code":"Proba_UI",
 "boCategory":"BO","isDictionary":false,"formFields":[…],"nameMap":{"KAZ":null,"ENG":null,"RUS":"Проба UI","QAZ":null},…}
```

Rules that hold for every endpoint `[C]`:

- **`params_Lr1oSgwPR8` = the query parameters, `body_o1nhHUG480` = the body.** Which of the two a value
  belongs in is decided by the endpoint, not by you — each recipe below says so, and §0U.3 shows how to
  read it off the client's own code. Guessing wrong gives HTTP 400 «Required parameter 'x' is not
  present» or a silent no-op.
- Both keys must be present; `{}` (or `null`) is the empty value.
- **An error comes back with a non-2xx status and a JSON body** `[C]`: a platform error is
  `{"message":…, "className":"kz.greetgo…", "errorType":"…", "traceId":…, "stackTrace":[~100 lines]}` — HTTP
  500 for a business error («данный бизнес-объект не существует») and for a bad or missing session
  (`SecurityError` «Illegal Session»), 401 for a wrong password, 403 `AccessDenied` («У вас недостаточно прав…»)
  for an action the user's own level forbids (raising one's own access level), 403 `AuthProblemException` for a
  login of a deleted user; a request the framework cannot bind is HTTP 400
  with a different body, `{"type":"about:blank","title":"Bad Request","status":400,"detail":"Required parameter
  'x' is not present."}` (no `errorType`); an unknown method is 404. **Treat any non-2xx status as an error and
  read the reason from the body** (`errorType` + `message`, else `detail`); never print the `stackTrace` — cut it
  (`text.slice(0, 300)`, or read only `message` and `errorType`). A 2xx answer is not proof of a write either
  (several calls answer 200 and do nothing — read every write back).
- **Some methods answer 200 with an EMPTY body.** `JSON.parse("")` throws — treat an empty body as
  success returning `null` (`remove-draft`, `save-menu-item-icon-name`, `save-import-description`, …).
- **Some methods answer a bare JSON string**, not an object: `import-file` → `"<importId>"`,
  `load-dev-bo-process-id` → `"<boProcessId>"`, `v2/co/generate-draft` → `"<draftId>"`. Parse
  defensively.
- Three endpoints are **not** JSON: file upload is `multipart/form-data` with the file under the field
  name **`file`** and every parameter as an ordinary form field; file download is a GET (or a POST with a
  RAW body, no envelope) returning the bytes with the name in `Content-Disposition`.

A minimal client, which is all any recipe needs:

```ts
async function call(stand: string, token: string, path: string, params = {}, body = {}) {
  const res = await fetch(`${stand}/web${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token },
    body: JSON.stringify({ useParamsFromBody: true, params_Lr1oSgwPR8: params, body_o1nhHUG480: body }),
  });
  const text = await res.text();
  let out = null;
  try { out = text ? JSON.parse(text) : null; } catch { out = text; }
  if (!res.ok || (out && typeof out === "object" && ("errorType" in out || "className" in out)))
    throw new Error(`${path}: HTTP ${res.status} ${out?.errorType ?? ""} ${out?.message ?? out?.detail ?? String(text).slice(0, 300)}`);
  return out;
}
```

### 0U.3 Finding an endpoint this document does not list

The endpoint list here will always be partial. **Grep the client bundle offline — it beats sniffing the
browser**, needs no auth and no browser at all `[C]`:

1. `curl -sS <stand>/ | grep -o 'src="[^"]*"'` → `runtime.<hash>.js`, `main.<hash>.js`.
2. `runtime.*.js` contains ONE object literal `{<chunkId>:"<16-hex hash>",…}`. Parse it and fetch every `<stand>/<chunkId>.<hash>.js`. The app code is in those lazy
   chunks — `main.js` is vendor code and contains none of it.
3. Grep the downloaded chunks:
   - `grep -ho 'ControllerPrefix("[^"]*")' *.js | sort -u` → every controller on the stand (≈100).
   - Inside a controller, each method reads
     `postJson("/load-bo-groups", <body>, <params>)` — **body FIRST, params SECOND** in the client's
     signature, so the call maps straight onto the envelope of §0U.2. `postFileJson(path, file, params)`
     and `postFile(path, file, params)` are the multipart ones; `downloadResource(path, params)` is a
     GET returning bytes; `getResourcePost(path, body, params)` posts a RAW body (no envelope) and gets
     bytes back.
4. Enum values (statuses, categories, figure types, icon names) are plain strings in the same chunks —
   grep for a value you know and read its neighbours.

The page-side XHR logger is the fallback for a call built dynamically, but it is slower and misses
everything that fires before the logger is installed. **The Angular client uses XHR, not `fetch`** — a
`window.fetch` patch records nothing (trap 30).

### 0U.4 Recipes

All of them are on the controller `POST <stand>/web/v2/business-objects/<method>` unless a step says
otherwise. `P` marks values that go into `params_Lr1oSgwPR8`, `B` into `body_o1nhHUG480`.

#### R1 — Create a business object with fields, in the constructor

No archive is involved. This is the cheapest way to put a BO on a stand.

1. **Resolve the group.** `load-business-object-groups` — `P {"forEdit":true}`, `B {}` → `[{id,name,code,orderIndex,kind,
   isGeneral,records:[{id,name,nameReadonly,orderIndex,boCategory}]}]` — every group, the empty ones included, each with
   its BOs `[C]`. **Not `load-bo-groups`**: it leaves out every group that holds no BO the user sees, whatever
   `forEdit` says `[C]` — an empty group is invisible to it.
   Pick the group **by name, from what the stand actually returned**; the group must already exist.
2. **Create.** `create-bo` — `P {}`, **`B {"boGroupId":"<group id>","boCategory":"BO"}`** →
   `{"id":"…","name":"Бизнес объект №7",…}`. **The BO is on the stand from this moment on**, under a
   generated name. There is no dialog and no undo — a mistake means deleting it.
3. **Rename** (this is also what gives it its code). `save-business-object-portion` — `P {}`, `B`:

   ```json
   {"jsonPart":"{\"businessObject\":{\"id\":\"<boId>\",\"nameMap\":{\"KAZ\":null,\"ENG\":null,\"RUS\":\"Мой БО\",\"QAZ\":null},\"recordNameMap\":{\"KAZ\":null,\"ENG\":null,\"RUS\":\"Мой БО\",\"QAZ\":null},\"description\":\"\"}}",
    "orderIndex":0,"isLast":true,"id":null}
   ```

   `jsonPart` is a STRING containing JSON, and that JSON must have the `businessObject` wrapper — a bare
   DTO throws `UndeclaredThrowableException`. For a rename the `businessObject` may be partial.
   **Never send a `code`**: the server transliterates it from the name and cuts it to 30 characters.
4. **Wait 3 seconds.** A field save that lands within ~1 s of the rename makes the server append a
   16-character uniquifier to the just-generated code («Test_koda_4HXpmEa21vtnNLVsl»), and a
   BO code is **never regenerated** afterwards (trap 24).
5. **Read the BO back** — `load-business-object-by-id` — `P {"businessObjectId":"<boId>"}` → the full
   constructor DTO. You need it whole for step 7.
6. **Generate one field per field.** `generate-business-form-field` —
   `P {"boId":"<boId>","fieldType":"INPUT_TEXT"}` → a ready ~60-key field DTO with a
   fresh `fieldId` and `code: null`. Set exactly three things on it and touch nothing else:

   ```json
   "label": "Наименование",
   "labelMap": {"KAZ":null,"ENG":null,"RUS":"Наименование","QAZ":null},
   "gridPosition": {"x":0,"y":<3·index>,"cols":15,"rows":3}
   ```

   **Omit a parameter you have no value for — do not send it as `null`**: the client drops null-valued
   parameters, so `fieldBoId` appears only for a nested object (`fieldType: "BO"`, R2 «Panel»).
   `fieldType` is the palette type — `INPUT_TEXT`, `INPUT_NUMBER`, `CHECKBOX`, `DATE`, `FULL_DATE`
   (**not** `DATE_TIME` — that name never existed), `INPUT_TEXT_LANG`, `STATIC_TEXT`, `BO`, … (the full
   enum with the palette labels is §5i «Field types — label → `fieldType`», which also covers widgets
   and system fields). `cols: 15` is
   the full form width, `rows: 3` one line (what the constructor itself assigns `[C]`; 4 leaves an empty band);
   short fields share a row (same `y`, `cols` 5 + 5 + 5 or 5 + 10, one grid per form), other types take other heights — see
   «Layout» below.
   **Get the label right the first time**: a FIELD's code is generated from its label at the first save
   and never regenerated (trap 22).
7. **Save the BO with the fields.** `save-business-object-portion` — `P {}`, `B` as in step 3, but the
   `jsonPart` JSON is now the FULL object:

   ```json
   {"businessObject": <the DTO of step 5 with the new field DTOs appended to formFields>,
    "editedFields": [{"fieldId":"<new id>","gridPosition":{"x":0,"y":0,"cols":15,"rows":3},"needFreezeWhenScroll":false}],
    "addedFieldIds": ["<new id>", …],
    "deletedFieldIds": []}
   ```

   If the serialised JSON exceeds **80 000 characters**, cut it into parts of that size and send one call
   per part: `orderIndex` 0,1,2…, `isLast` true on the last, and `id` = **whatever the previous call
   returned** (`null` for the first). That accumulator is the client's own chunking protocol.
8. **Verify.** `load-business-object-by-id` again → compare `name`, `code` (did the race of step 4 bite?)
   and, for every field, `label` / `code` / `type`. The BO is now at
   `<stand>/business-objects/editing/<boId>/object-editing`.

**Field type by meaning — unasked.** A value that is a date, a time, a month, a year, a range or a quantity
goes into a field of that type, never into `INPUT_TEXT` / `TEXTAREA`, and a day, a moment, a month or a year
never into `INPUT_NUMBER` («Год» 2026 as a number has no picker and is not compared by its unit) — also when
a script searches, compares or groups by it: the typed field does all of that (below). A duration is a
quantity: «Срок, дней», «Время в пути, ч» are `INPUT_NUMBER`.

| the value | `fieldType` |
|---|---|
| a day — «Дата», «Срок», «День» | `DATE` |
| a moment, day and time — «Создано в», «Напомнить в» | `FULL_DATE` |
| a time of day | `TIME` |
| a month — «Месяц», «За месяц» | `YEAR_AND_MONTH` |
| a year | `YEAR` |
| a range a user sees | `PERIOD` / `PERIOD_TIME` |
| a range a script searches by | two `DATE` / `FULL_DATE` fields, start and end — a `PERIOD*` has no filter |
| a count, an amount, hours, a percent | `INPUT_NUMBER`, one field per unit — no «4 ч = 0.5 дн» text |

- **A month or a year field holds an instant inside its month or year, not the 1st** `[C]`: a pick on the
  card keeps today's day and the current time (§6b, the table of `value` per type), a script stores the
  instant it writes, an xlsx the 1st at 00:00. So it is compared by its unit, never as an instant or a text:
  a script filter on a `DATE` / `YEAR_AND_MONTH` / `YEAR` field compares by day / month / year in the stand's
  time zone — `ExactEquality` with any day of October finds every October record `[C]`; in a loop
  `F-extractYear-K-FIX-T-Date` / `F-extractMonth-K-FIX-T-Date` or `F-equals-K-FIX-T-Date` with unit `MONTHS` `[C]`.
- No format hint in a label («Месяц (ГГГГ-ММ)»): the picker shows the format.
- A text key built from typed values (a sort key «группа · дата») only where a limit of the typed field
  leaves no other way; it is a system field on the hidden «Системные» tab.

**Field settings** («Обязательное», «Уникальное», «Выпадающий список») are set on the SAME field DTO in
step 6 — there is no separate endpoint (§5h):

- `isRequired: true` («Необходимо заполнить»), `isUnique: true` («Уникальное поле»),
  `isReadonly: true` («Только для чтения»; never together with `isRequired`);
- turning `isRequired` or `isUnique` on also means `tableColToShow: true` — the UI does that itself;
- a dropdown fed by a DICTIONARY: `optionSource: "FROM_BO"`, `refBoId: "<dictionary boId>"`,
  `options: []` (`load-bo-dictionary-list` lists the dictionaries; `load-dictionary-bo-field-options`
  with `boId` **in params** lists a dictionary's rows);
- a dropdown with a local list: `optionSource: "FROM_FIELD"`, `refBoId: null`, one `options` entry per
  variant with an id from `POST /web/v2/id-loader/load-portion {} {}`;
- mirror every key you set into that field's `editedFields` entry, then save as in step 7.

**Widgets and system fields** go into the same save, but each has its OWN generator instead of step 6's:
`generate-business-form-widget {widgetType}` and `generate-business-form-field-by-native {nativeType}`
(§5i — which also lists the per-type keys of `QUESTIONNAIRE` / `PROGRESS_BAR` / `TAB_GROUP` /
`FILE_UPLOAD` / `STATIC_TEXT`, and the separate controllers that hold a widget's code and url).

**Do not use** `save-business-form-field` to create fields: it answers 200 with an empty body and writes
nothing (trap 19) — it is the registry-column writer (§5b). Accelerator: `tools/create-bo-constructor.bun.ts` (`--field "Метка:TYPE[@boId]
[#a|b|c][!req,uniq,readonly]"`, `--widget "TYPE:Метка[:код][:url]"`, `--native <NATIVE_TYPE>`).

**Layout — apply to every BO with a form, unasked** (same rules as `MYBPM-IMPORTS.md` 0.8 / 0.8a; there they
are archive keys, here they are keys of the field DTO and the calls named). Goal: no field stretched over
empty space, no wasted band, **no scroll inside a scroll**. «Visible field» = one a user of the form sees,
not counting headings, the `TAB_GROUP` and the system fields.

- **Cell of each type** `[C]` — the same table as `MYBPM-IMPORTS.md` 0.8, where the legend is; the form
  lint reads it from there. `rows` = ⌈(painted + 15) / 30⌉ (one grid row = 30 px); `items` = by that formula with
  `n` = the count at the named key (a string parsed as JSON first; an array → its elements, an object → its keys,
  anything else, a broken string too → 0); `tabs` = the tallest tab + 3 (+ 6 on a `TAB` page). *in a row*: `pairs` = a short one-line
  field, `alone` = alone at full width, `free` = either. *width*: `stretches` fills the cell, `narrow` fills it but the
  cell is at most 5 columns, `own` keeps its own width. *min px* = the narrowest cell that shows the whole box.
  On a 1280 px screen a record window of width `W` gives each column `colPx = (72·W − 69 − 39·d) / 15` px (`d` = 0 on
  the form, 1 on a tab), a cell is `cols·colPx − 1` px, so a kind with a *min px* needs `cols ≥ ⌈(min px + 1) / colPx⌉`:
  at `w: 10` a `PERIOD` 8, an `INPUT_PHONE` 6 (7 on a tab), a `DATE` 4; at `w: 12` 7, 5 and 4.

| kind | painted, px | rows | in a row | width | min px |
|---|---|---|---|---|---|
| `INPUT_TEXT` / `INPUT_TEXT_LANG` / `INPUT_EMAIL` / `LINK` | 58 | 3 | pairs | stretches | — |
| `INPUT_NUMBER` | 58 | 3 | pairs | narrow | — |
| `INPUT_PHONE` | 58 | 3 | pairs | stretches | 245 |
| `DATE` / `FULL_DATE` | 58 | 3 | pairs | own | 165 |
| `TIME` | 58 | 3 | pairs | own | 125 |
| `CHECKBOX` / `DROPDOWN_SINGLE` / `BO SINGLE` | 58 | 3 | pairs | own | — |
| `YEAR` / `YEAR_AND_MONTH` | 58 `[I]` | 3 | pairs | own | 124 |
| `PERIOD` / `PERIOD_TIME` | 58 `[I]` | 3 | pairs | own | 325 |
| `CO SINGLE` | 58 `[I]` | 3 | pairs | — | — |
| `TEXTAREA` / `TEXTAREA_LANG` | — | ≥ 6 | alone | stretches | — |
| `BO TABLE` / `CO TABLE` / `BO` / `CO` | — | ≥ 6 | alone | stretches | — |
| `STATIC_TEXT` | 46 a heading | ≥ 3 | alone | stretches | — |
| `TAB_GROUP` | — | tabs | alone | stretches | — |
| `FILE_UPLOAD SINGLE` | 77 with its file, 49 empty | 4 | free | own | — |
| `FILE_UPLOAD MULTIPLE` / `FILE_UPLOAD` | 49 + 20 per file | ≥ 4 | free | own | — |
| `FILE_UPLOAD TILE` | 120 | 5 | free | own | — |
| `CHECKLIST` | 53 + 34·n, n = `defaultValue` | items | alone | own | — |
| `RADIO_BUTTON_GROUP` | 22 + 24·n, n = `fieldOptionsStruct.options` | items | free | own | — |
| `PROGRESS_BAR` | 115 | 5 | alone | stretches | — |
| `QUESTIONNAIRE` / `GEO_POINT` | — `[I]` | 8 | alone | stretches | — |
| `SIGNATURE` | 91 | ≥ 4 | free | fills | — |
| `CAPTCHA` | 164 | 6 | free | own | — |
| `CURRENT_USER` | 90 | 4 | free | stretches | — |
| `IFRAME` | — `[I]` | 8 | alone | stretches | — |
| `BUTTON` / `CURRENT_DATE` / `CURRENT_DAY` / `CURRENT_MONTH` / `CURRENT_DAY_AND_MONTH` / `CURRENT_YEAR` | — `[I]` | 3 | free | — | — |
| `CREATED_BY SINGLE` / `LAST_MODIFIED_BY SINGLE` | 58 `[I]` | 3 | pairs | own | — |
| `CREATED_BY` / `LAST_MODIFIED_BY` | — | ≥ 6 | alone | stretches | — |
| `CREATED_AT` / `LAST_MODIFIED_AT` / `OPEN_COUNT` / `IN_MIGRATION_UPDATED_AT` | 58 `[I]` | 3 | free | — | — |

- **Rows** `[C]`: a row is one or more cells with the SAME `y` and the SAME `rows`; `x` runs 0, 0 + cols …, and
  the `cols` of a row sum to 15; the next row's `y` = this `y` + this `rows` (a field on a tab counts `y` from 0
  on its tab). Short one-line fields that belong together stand 3 per row (5 + 5 + 5) or 2 (5 + 10 / 10 + 5, the wide cell to
  the longer value) — телефон + email, дата + сумма, a `SINGLE` reference + a dropdown; a form of nothing but
  full-width fields is a defect. In a row with a `stretches` field the wider cell goes to it, never to an `own` box; a `narrow` field
  takes 5 columns at most — 5 + 10 beside text or an `own` box, 5 + 5 for two of them, `x 0, cols 5` alone, and no cell of the next
  row may lie wholly in the empty columns it leaves (it floats up). **One grid per form (per tab)**: of two rows of ≥ 2 cells one right under the
  other, the column starts of one are a part of the other's — never 8 + 7 under 5 + 5 + 5 (labels at 0, 8 against
  0, 5, 10: a staircase); 8 + 7 only when every row of ≥ 2 cells next to it is 8 + 7 too (`MYBPM-IMPORTS.md` 0.8).
  Alone at full width: the `alone` kinds of the table. A short field with no partner stands alone at `x 0`, `cols 8`, never stretched — an exception, at most 2 per
  form (per tab): every field alone at `cols 8` is still the «one per row» defect;
  no cell of the row below may fit wholly into its free columns 8–14 — it would float up beside it — so under
  it goes a full-width row, a pair split 5 + 10, or nothing. Never mix heights in one row — the next row floats into the hole (§4 of
  `MYBPM-IMPORTS.md`). A `CHECKBOX` toggle sits a little higher than its row-mates' boxes — acceptable.
- **Registry columns**: `tableColToShow: true` on the name + at most 5 key values (status, date, amount, the main
  reference) — **6 columns at most**; every field as a column cuts each header to «Мар…». Turning `isRequired` /
  `isUnique` on switches the column on by itself — switch it off again if it would make a seventh.
- **Editor toolbar of a `TEXTAREA`, by meaning** `[C]`: `params.buttonTypes` (§5i «Per-type settings»); a
  comment, a note, a reason → `"[]"` — no buttons (a thin empty strip stays); a description a user formats →
  `["bold","italic","ul","ol"]`; the default ten only for rich content (a letter, an instruction).
- **Columns of a `TABLE`, by meaning**: 2–5 fields of the line BO with `toShow: true` — what the line is, then
  количество, цена, сумма, дата, статус; never one column. A `SINGLE` chip: the name, plus a field that tells
  records apart (номер, госномер) when the name alone does not.
- **Groups**: when the visible fields fall into two or more themes, open each with a heading — a `STATIC_TEXT`
  with `staticValueMap: {RUS: '<div style="font-size:18px;font-weight:700;color:#1f2d3d;border-bottom:1px solid #d9dee5;padding-bottom:6px">Тема</div>'}` (a bare `<h3><b>` renders as a small bold label, §8), `hideLabel: true`, `tableColToShow: false`, `rows: 3`
  `[C]` (2 scrolls inside itself; heading + subheading line = 4). The heading names the SECTION, never a field
  label of the BO (`SameBoFieldsLabel`, trap 14); every heading has at least one field under it, and one heading
  over the whole form groups nothing.
- **Tabs** (§5i «Tabs (`TAB_GROUP`) over the API») when the form has **more than 12 visible fields** or more than
  ~23 rows — also on a record opened as a page tab (`instanceViewType: "TAB"`); over 8 visible fields at least
  group headings: split by meaning, each tab ≤ 12 visible fields, **balance the tabs** — the group is as tall as its
  TALLEST tab `[C]`. Keep the name field above the group or on the first (default) tab. Codes `tabs`, `tab_*`
  (0U.5 rule 12). Nested tabs (a second `TAB_GROUP` on a tab) only when one tab still holds > 12 visible fields
  AND ≥ 3 groups. Group `rows` `[C]`: top-level = tallest tab + **3** (+ **6** on a page tab `instanceViewType: "TAB"`: there the group's box is `(rows − 1)·30 − 111` px, + 5 scrolls), nested =
  tallest tab + **2** («rows of a
  tab» = `max(y + rows)` of its fields and of the widgets that name it in `tabCode` `[C]`); one row less scrolls inside the group.
  The «Отслеживать статус» wrapper (`trackedFieldCode`) draws NO tab bar: a bordered box round the date and «Статус»
  (9 + 6, rows 3), `rows` **4**, `cols` 15, a cell of its stack like a field `[C]`.
- **System fields → the hidden tab «Системные»**: every field only a script, process or integration reads or
  writes goes on a tab with code `tab_system`, label «Системные», the LAST tab of the top-level `TAB_GROUP`
  (`isDefault: false`); a form with no other tabs gets a `TAB_GROUP` holding only that tab, placed UNDER the
  ordinary fields. Close the tab with VIEW «никому» (R5 step 6: `save-field-tab-access-group`, `view.accessForAll:
  false`, no units; then `save-bo-field-tab-chosen-access-right` `chosenAccessRight:true`). A non-admin does not
  get a lone group whose every tab is hidden `[C]`; the window keeps the `h` that counts it, so they see an empty
  band `[I]` — keep the system tab short. Never put a field a user must fill there; hidden is not secret (R5 step 6).
- **The record window** `[C]`: `save-business-object-grid-layout-position` BODY `{boId, gridLayoutPosition:{id:"0",
  x, y, w, h}}` (§5i «Size of the child's record dialog»). **`h` = form rows + 5** (form rows = `max(y + rows)` of
  the top-level cells, a `TAB_GROUP` counted with its own `rows`); the dialog is capped at 90 % of the screen
  (~28 units on 1080p), so > ~23 rows needs tabs. `w: 10` for a form of one-line fields, 12–15 only for tables or
  several fields per row; `x = ceil((16 − w) / 2)`. A BO opened from another BO's reference/table gets `w` at least
  2 less than its parent. With a lot of content (several tables, still > ~23 rows after tabs) open the record as a
  page tab instead (§5j «Карточка/Вкладка», `instanceViewType: "TAB"`).

#### R2 — The other four object kinds

`boCategory` in step 2 of R1 selects the kind: **`BO`** | **`BO_DICTIONARY`** (справочник) |
**`BO_PANEL`** (панель) | **`BO_COMPOSITE`** (составной объект) | **`BO_PROCESS`** (бизнес-процесс).
Three of them need nothing else; two have machinery of their own.

- **Dictionary** — R1 unchanged. The server pre-builds the two system fields «Код» (`INPUT_TEXT`,
  unique+required) and «Значение» (`INPUT_TEXT_LANG`, required); `generate-business-form-field` is only
  for extra ones. The BO comes back with `isDictionary: true`.
- **Panel** — R1 unchanged, but a panel is born with `formFields: []` and is built out of **nested
  objects**: call `generate-business-form-field` with
  `P {"boId":"<panelId>","fieldType":"BO","fieldBoId":"<the BO to show>"}` and give that field
  `gridPosition.rows: 6`. The saved field comes back
  `type:"BO", viewType:"TABLE", isKindAddForSelect:true, refBoId:<the BO>`.
- **Composite object** — **not** the R1 cycle after step 2. It has its own controller `v2/co` and a
  DRAFT protocol; see R2a.
- **Business process** — **not** the R1 cycle after step 3. It has its own two controllers and a
  versioned diagram; see R2b. (Its *fields* are still edited with R1 steps 5–8.)

##### R2a — Composite object (`v2/co`)

Everything is written into a draft as you go; the bottom bar of the editor only commits it.

1. `create-bo` — `B {"boGroupId":…,"boCategory":"BO_COMPOSITE"}` → `coId`.
2. `POST /web/v2/co/generate-draft` — `P {"coId":"<coId>"}` → `"<draftId>"` (a bare string).
   **Not idempotent** — every call mints a new draft; a stray one must be removed by hand (trap 29).
3. `POST /web/v2/co/add-bo-to-co` — `P {"coId":…,"draftId":…,"boId":"<source BO>"}` — once per source.
4. `POST /web/v2/co/load-bo-fields-for-co` — `P {"boId":"<source BO>"}` → `[{fieldId,label,code,type,…}]`
   (needs no draft).
5. `POST /web/v2/co/add-co-field-to-simple` — `P {"coId":…,"draftId":…}`,
   **`B [{"boId":"<source BO>","fieldId":"<source field>"}]`**. It creates **one attribute per link in
   the body** — to build a «составной атрибут» send ONE link here, then
   `add-co-field-to-composite` — `P {"coId":…,"draftId":…,"coFieldId":"<that attribute>"}`, `B` the
   remaining links.
   `add-co-field-to-simple` answers the new attributes `[{coFieldId, …}]` — take the `coFieldId` from it;
   `add-co-field-to-composite` answers the updated attribute. The attribute's code = the source field's code.
6. `POST /web/v2/co/apply-and-remove-draft` — `P {"draftId":…}` (empty response body) = СОХРАНИТЬ.
   `remove-draft` with the same params = ОТМЕНИТЬ.
7. Rename with R1 step 3 — it works, but **a composite's code does NOT follow the name**; it keeps the
   one generated from «Составной объект №N».
8. **Verify**: `generate-draft` → `load-co-fields-simple` / `load-co-fields-composite` → `remove-draft`.
   Reading a committed composite needs a draft of its own, because step 6 destroyed the one you had.
   Accelerator: `tools/create-co-constructor.bun.ts`.
9. **Registry column** `[C]`: the draft cycle sets none, and a registry with none answers `AccessDenied` to everyone
   (trap 48). Give at least one attribute `tableColToShow: true` + `tableColOrderIndex` by a portion save (§5b), 7 s
   after a code save at the earliest (trap 108: inside that window the column is lost), and expect the registry to
   show it ~5.5 s after the save.

##### R2b — Business process (`v2/bo-process-editor2`, `v2/bo-process-editor`)

1. `create-bo` — `B {"boGroupId":…,"boCategory":"BO_PROCESS"}` → `boId`. The platform pre-builds the
   system field `PROCESS_STATUS` and **version 1 holding a single `Enter` figure**.
2. Rename with R1 step 3 — here the code DOES follow the name.
3. `POST /web/v2/bo-process-editor2/load-dev-bo-process-id` — `P {"boId":…}` → `"<boProcessId>"` (bare
   string), the editable version. `load-bo-process-versions` — `P {"boId":…}` →
   `[{boProcessId,isWork,isTest,version,comment}]`.
4. `POST /web/v2/bo-process-editor/load-bo-process-def` — `P {"boProcessId":…}` →
   `{"figures":{"<id>":{"x":…,"y":…,"type":"Enter"}},"arrows":{}}`. Find the `Enter`.
5. `POST /web/v2/bo-process-editor/load-new-ids` — `P {"count":2}` → fresh ids. **Never invent ids here.**
6. `POST /web/v2/bo-process-editor/apply-update-cmd` — `P {"boProcessId":…}`, `B`:

   ```json
   {"name":"ADD_FIGURE",
    "forward": {"type":"Group","list":[
       {"type":"Set","dotPath":"figures.<newFigId>","value":{"x":440,"y":104,"type":"Exit"}},
       {"type":"Set","dotPath":"arrows.<newArrId>","value":{"startFigureId":"<enterId>","startSlotName":"main","finishFigureId":"<newFigId>","finishSlotName":"main"}}]},
    "backward":{"type":"Group","list":[
       {"type":"Unset","dotPath":"arrows.<newArrId>"},
       {"type":"Unset","dotPath":"figures.<newFigId>"}]}}
   ```

   `type` ∈ `Set` | `Unset` | `Group`; `dotPath` is a dotted path into the def, so the same shape moves a
   figure (`figures.<id>.x`) or renames an arrow. `backward` is what `undo` replays — always send both.
   **There is no draft and no СОХРАНИТЬ here**: the command writes immediately.
   Figure types: `Enter` | `Exit` | `Switch` | `SingleToParallel` | `ParallelToSingle` | `Form` |
   `Script` | `Timer` | `Point` | `Terminator`; slots `main` / `left` / `right`.
7. **Verify.** `POST /web/v2/bo-process-editor/validate-def` — `P {"boProcessId":…}` → `[]` when the
   diagram is valid. A process with no Exit answers «Нет точка окончания» + «Из фигуры должен быть
   выход». Accelerator: `tools/create-process-constructor.bun.ts` (`--show <boId>` prints versions,
   figures, arrows and validation of any process).

#### R3 — Import a structure archive (`.mybpm.zip`)

How to BUILD the archive → `MYBPM-IMPORTS.md` §0. This is how to ship it. MCP connected → `import_analyze`
(steps 1–4), `import_apply` (5–7), `import_rollback` (§0U.8). The controller prefix is
**`import-structure`**, not `v2/…`: `POST <stand>/web/import-structure/<method>`.
**Several analysed imports may wait side by side** `[C]`, each applies on its own — keep each `importId`.
**Any user of the company may run it** `[C]`: the API checks no rights — only the UI hides the import page from a non-admin.

1. `POST /web/import-structure/import-file` — **multipart**, the zip under the field name `file` → `"<importId>"` (bare string).
   **The filename must end in `.mybpm.zip` or `.mybpm`** — any other name is rejected with «Расширение файла
   должно быть…» `[C]`; beyond that it is only what the import log shows.
2. `insert-file-data` — `P {"importId":…}` → `"<processId>"`. Poll it (step 2p).
3. `analyze-file-data` — `P {"importId":…}` → `"<processId>"`. Poll it.
   **2p. Polling**: `POST /web/v2/process-indicator/load-state-short` — `P {"processId":…}` →
   `{"label":…,"percentage":…,"isFinished":true}`. Poll about once a second. On a small archive both
   processes are already finished on the first poll.
4. **Read the dry run — nothing has been written to the stand yet** (status stays `ANALYZED`):
   - `load-import-data` — `P {"importId":…}` → `{status, error, conflicts}`;
   - `load-import-errors` — `P {"importId":…,"pageId":null}` → `{"errorRecords":[]}` when clean;
   - `load-import-bo-infos` — **`B {"importId":…}`** (body, not params!) →
     `[{importRecordId,name,boCategory,structTypes}]`, one row per object in the archive;
   - `load-import-bo-record` — `P {"importId":…,"recordId":…}` → the per-BO pre-apply diff (added fields,
     changed fields, added tabs/widgets; in `accessRightsInfo` «after» a unit named `XXX` / `XXX XXX` is one the
     rights name but neither the target nor the archive has — the apply drops it, `MYBPM-IMPORTS.md` §8);
   - the record lines (tab «Инстанции»): `load-import-instances` — `P {"importId":…,"boCode":…}` →
     `{businessObjects:[{boCode, boName, instanceCount}], instances:[{compositeId, boCode, name, existsOnTarget,
     applyMode}]}` (the `instances` of that BO); `save-import-instance-mode` — `P {importId, compositeId,
     applyMode}` → `null`, `applyMode` `CREATE_ONLY` («Только создание», the default) or `UPSERT` («Обновить
     поля»), only before the apply; `save-import-instance-mode-for-bo` takes `{importId, boCode, applyMode}` for all
     lines of a BO `[I]`. `UPSERT` overwrites the existing or conflict-mapped user / group with the archive's
     record — a user's e-mail is the login (`MYBPM-IMPORTS.md` §8) `[C]`.
   **Read this before applying — all three, an empty `errorRecords` alone is not a guarantee.** The analysis
   errors of the UI «Ошибки» tab come back in `load-import-errors` of the SAME `importId` `[C]` (another
   import's errors look empty); an analyzer crash is not an error
   record but `load-import-data` → `status:"INTERNAL_ERROR"` + a Java stack in `error`; and errors raised
   only while APPLYING never reach either — they are in the apply process (trap 57).
   **A process's `PROCESS_STATUS` field reported «В системе не найден бизнес объект, на который ссылается
   поле»** = the company has never had a process, so the «Статус процесса» dictionary does not exist yet:
   cancel, create any process with `create-bo {boGroupId, boCategory:"BO_PROCESS"}` (R2), delete it with
   `delete-business-object` — the dictionary stays — and import again (§5f) `[C]`.
5. `save-import-description` — `P {"importId":…,"value":"что и зачем импортируем"}` → empty body.
   The description is **required**: `apply-import` without it answers `{"type":"DESCRIPTION_ERROR"}` and
   starts nothing — the status stays `ANALYZED` and the `processId` never runs (do not poll it); save the
   description and apply again `[C]`.
6. `POST /web/v2/process-indicator/pre-create-process` — `P {}` → `"<processId>"`.
7. `apply-import` — `P {"importId":…,"processId":…}` → `{"type":"APPLIED"}`. Poll the process. **This is
   the only call that writes.**
   To abandon instead: `cancel-import` — `P {"importId":…}` → `CANCELED` (on any status but `ANALYZED` it
   does nothing); `remove-import` hides the log row too — **never on an `APPLIED` import**: it can then no
   longer be rolled back (trap 81).
8. **Verify** with R4. Statuses: `IN_PROGRESS|ANALYZED|APPLIED|ROLLED_BACK|DESCRIPTION_ERROR|
   INTERNAL_ERROR|CANCELED`. An applied import can be undone: `load-import-rollback-preview` then
   `rollback-import` — `P {"importId":…,"processId":…}` (a fresh `processId` from
   `pre-create-process`) → `{"type":"ROLLED_BACK"}`, status `ROLLED_BACK`, `canRollback:false`.
   Only the import with `canRollback:true` can be undone, and «latest» may not be the one you applied
   last — read §5 «Rollback trap» before undoing anything but a single import. A rolled-back BO is deleted
   SOFTLY: an archive with the same `oldId` revives it with all its old fields (§5 «A deleted BO comes back»).

**Moving a system into another company** (checklist: `MYBPM-IMPORTS.md` §8 «Moving a system to another company»)
`[C]`: export also the «Элементы меню» and «Настройки» baskets; on the target create the groups / users first and
give the options that script constants name the source's codes (one constructor save of a BO fills its missing
option codes from the labels — the built-in `Person` options of a new company have none); map the conflicts, keep
every record line on «Только создание»; after the apply check that every `SingleSelectRefCode` constant has an
`optionId` (`scripts_read defs`) and re-point each menu filter value of an own-options dropdown — it still holds
the source option id, and the item lists nothing. A BO whose code the target has keeps the target's id.

Traps: **`load-import-state` is not a reliable «is something open?» probe** — it answered
`{"importExists":false}` while an analysed import was waiting (trap 35). Take the `importId` from
`import-file` and keep it. Accelerator: `tools/api-import-structure.bun.ts`.

#### R4 — Read anything back (the verification toolbox)

Use these instead of screenshots; several of these screens are invisible to text extraction anyway.

All of these but the last are `POST /web/v2/business-objects/<call>` (envelope §10) `[C]`; without the
`v2/business-objects/` prefix they answer 404.

| question | call | params |
|---|---|---|
| which BO groups exist? | `load-business-object-groups` | `{"forEdit":true}` → every group with its BOs (`records`) `[C]`; **`load-bo-groups` leaves out the empty groups** `[C]` |
| what is in a group? | `load-bo-records-by-group-id` | `{"groupId":…}` — **`groupId`**, not `boGroupId` |
| what is this BO? | `load-business-object-by-id` | `{"businessObjectId":…}` |
| id of a BO whose code I know | `load-bo-id-by-code` | `{"boCode":…}` |
| name only | `load-business-object-name` | `{"boId":…}` |
| the BO's fields | `load-bo-fields-for-drag` | `{"boId":…}` — `code` comes back `null` here, identifies by label |
| the dictionary options of a field | `load-dictionary-bo-field-options` | `{"boId":…}` |
| how many records match a filter | `v2/business-object-instance/load-bo-instance-bracket-table` | see R6 |

**The archive's `oldId` becomes the BO's real id on the stand** `[C]` — unless the company already has a BO
with that `code`: then the archive merges into it and the stand's id stays (`MYBPM-IMPORTS.md` §8) —, and an
imported field/tab id equals the archive's `newId`. That is how a generated archive and later API calls
are stitched together. A BO created in the constructor gets a platform id instead — ids are 16 characters
over `A-Za-z0-9@~`, so **an id really can start with `~` or contain `@`**; do not "clean" them.

#### R4a — EXPORT a BO's structure (or menu items) through the API `[C]`

The reverse of an import, and the only way to read the real serialization of something built by hand
(`kanbanCardTemplates`, `MenuItemStructDto`). Controller **`struct`** — a
basket the stand keeps per user, then one download (MCP connected → `structure_export`, §0U.8). **The controller is `/web/struct/<method>`, NOT under
`/web/v2`** (trap 41) — a `v2/struct/…` call answers 404 and an in-page helper that parses the body silently
takes it for data; only `pre-create-process` (step 4) is `/web/v2`:

| # | call | params / body | note |
|---|---|---|---|
| 1 | `struct/count-bo-export-records` | `{}` / `{}` | how many BOs are in the basket now |
| 2 | `struct/load-bo-export-records` | `{offset,limit}` | the basket: `{boId, boName, boCategory, hasScript, isStructureExport, isAccessRightsExport, isScriptsExport}` |
| 3 | `struct/save-bo-export-records` | **body** = an ARRAY of those records | adds to the basket; answers `""` |
| 4 | `v2/process-indicator/pre-create-process` | `{}` | → processId |
| 5 | `struct/export-company-structure` | params `{processId}`, body `{}` | the response body IS the `.mybpm.zip` |
| 6 | `struct/remove-bo-export-records` | **body** = an ARRAY OF `boId` STRINGS | take out what you added, put back what you took out |

- **The three flags of a record already in the basket** change one at a time: `struct/change-export-is-access-rights`
  P `{boId, value}` `[C]` (what the row's «Права доступа» box sends; the screen keeps at least one flag on).
  The BOs not yet in the basket: `v2/business-objects/load-un-exported-bo-records {}` → `[{id, name, boCategory,
  kind, hasScript, isSelected, boFieldRecords}]` `[C]`.

- **An export taken right after a rights write may come out without the `AccessStructDto`** `[I]` (the same
  late write as R5's read-back): check the DTO tally and export again.
- **Read the basket first and restore it afterwards** — it is the user's own selection on the
  «Импорт/Экспорт» screen, not scratch space. Take out only the user's BOs (`remove-bo-export-records` with their
  ids), add yours, export, remove yours, save the user's records back.
- **`struct/clear-export-records` `{}` empties EVERY basket** `[C]` — the BOs, the menu items, the report
  groups and the ticked company settings, not only the BO basket; the «Глобальные методы» switch stays as it was.
  An export that clears first loses the user's menu items, reports and settings and exports without them. Use it
  only when the user asked for an empty basket. It is also what the BO basket's «Очистить все» sends (trap 87).
  Each other basket has a clear of its own (below).
- **Both basket writes work over the API** `[C]`: **`remove-*` takes an array of id STRINGS**
  (`["zm8ufIOguCPru0bu"]`), not the records that `save-*` takes. Sending records to `remove-*` — with or
  without the `isMenuExport:true` flag the basket adds — gives HTTP 400 «Failed to read request».
  The UI alternative: `/settings?settingsOpenPageUrl=import_export&formType=export`, the ⊕ next to a
  basket caption opens a checkbox popover (closing it saves), the row's delete icon removes one (it opens
  a confirm whose buttons are `.confirm-button-block .ok-btn`).
- **Menu items have a basket of their own** `[C]` — the same six calls with `menu` in the
  name: `struct/count-menu-export-records`, `load-menu-export-records`, `save-menu-export-records`,
  `remove-menu-export-records` (array of `menuItemId` strings), `clear-menu-export-records`, plus the
  picker `struct/load-unexported-menu-records` `{}` → `[{menuItemId, code, displayName, type, parentId,
  boId, boName}]` — every menu item NOT yet in the basket. `save-menu-export-records` takes an ARRAY of
  those rows. Steps 4–5 then export BOTH baskets together; a menu item comes out as a `MenuItemStructDto`
  line (`MYBPM-IMPORTS.md` §5e). The export pulls in no BO line for the items' BOs — only what the BO
  basket holds.
- **Report groups («Аналитика») have a basket of their own** `[C]` — the same set with `report` in the name:
  `struct/count-report-export-records`, `load-report-export-records {paging}`, `save-report-export-records`
  (an ARRAY of picker rows + `isReportExport: true`), `remove-report-export-records` (array of `recordId`
  strings), `clear-report-export-records`, and the picker `struct/load-unexported-report-records {}` →
  `[{recordId, type: "GROUP", code, displayName, groupId, groupName, isGeneral}]`. A group exports as one
  `ReportGroupStructDto {groupKey, name, nameEng, nameKaz, nameQaz, isGeneral}` line (the general group:
  `groupKey: "GENERAL"`, `isGeneral: true`); what an import does with it is unverified `[U]`
  (`MYBPM-IMPORTS.md` §1 «Zip layout and parsing»).
- **The «Глобальные методы» switch** `[C]`: `struct/load-export-is-global-methods {}` → `true|false`,
  `struct/change-export-is-global-methods` P `{value}` — on screen it is the last box of the «Настройки» list
  (§5 «Export tab»). With it on (and every basket empty) steps 4–5 export
  `CompanyMetadataStructDto` + one `ScriptDefStructDto` per global method + one `CompanyGlobalMethodsStructDto`
  (`MYBPM-IMPORTS.md` §5d «Company-global methods»: an import REPLACES the stand's whole list and does not
  refresh the running copy — §5g). Switch it back off afterwards — it is the user's selection.
- **The company-settings basket** `[C]`: `load-settings-export-kinds` → `[{kind, selected}]` (14 kinds),
  `change-settings-export-kind` **P** `{kind, value}` (in B it does nothing), `count-settings-export-kinds`,
  `clear-settings-export-kinds` (the «Очистить все» of «Настройки» sends it AND switches «Глобальные методы» off).
  A ticked kind exports as one `CompanySettingsStructDto {kind, payloadJson}` line;
  see §5o (`SCRIPT_SETTINGS`) and §5n «Every kind of the settings basket».
  Untick it afterwards — it is the user's selection too.
- Getting the bytes OUT of the browser: fetch the zip inside the page and POST the `arrayBuffer` to a
  local `Bun.serve` — the same 127.0.0.1 bridge the import dry run used (§5).
- Also present but not needed for this: `v2/business-objects/export-structure` /
  `export-structure-to-file` with `{settings: {type: "BO_STRUCTURE"|"COMPANY_STRUCTURE"|"ALL",
  exportKindList}}`, and `struct/load-bo-dependencies` (what the «Зависимости» panel shows).

#### R5 — Access rights on a BO

Controller `v2/business-objects`. An archive that carries an access DTO REPLACES these rights with its own
(group ids included); an archive without one leaves them alone (`MYBPM-IMPORTS.md` §8, `[C]`).

1. `load-access-group` — `P {"businessObjectId":…}` → an object with one entry per action:
   `all, useAll, view, edit, create, delete, archive, export, duplicate, add`. Each action carries
   `accessForAll` (false = ВЫБОРОЧНО), `participants`, `authorsField{…}`, `fromFields{<fieldId>:{…}}`,
   `orgUnitRecordList`, `orgUnitToAdd`, `orgUnitToDelete`.
2. Patch it in place. «Автор (инициатор)» = `authorsField.accessForAuthor`; «Содержимое поля» =
   `fromFields[<fieldId>].accessForContent`. **`authorsField` is `null` on an untouched BO — create the
   object before setting a flag on it** (trap 2).
3. To grant a group: `load-org-unit-record-list` — `P {"filter":"","skipFirstCount":0}` → the groups and
   users (**group ids here have no `G-` prefix**; an archive's `orgUnitIds` do). Put the full unit
   records into **`view.orgUnitToAdd`** and set `accessForAll: false`.
   **Groups persist ONLY through `orgUnitToAdd` / `orgUnitToDelete`, never through `orgUnitRecordList`**
   (trap 3) — the UI sends `orgUnitToAdd: []` for groups that are already there.
4. `save-access-group` — `P {}`, `B {"businessObjectId":…,"accessGroup":<the whole object>}`.
5. Follow it the way the UI does: `save-business-object-portion` with
   `jsonPart = "{\"businessObject\":{\"id\":\"<boId>\",\"nameMap\":{},\"recordNameMap\":{},\"chosenAccessRight\":true}}"`.
   **A BO's lock only turns ON** `[C]`: the same portion with `false` is ignored and no other call turns it off
   (the UI never sends `false`) — after a reset to «все» the BO keeps the lock; it marks the BO, the actions decide.
   **A read right after a save may still answer the old rights** `[C]` — read again after a second or two before
   calling a save lost.
6. Field-level and tab-level rights are the same shape on
   `load-field-access-group` / `save-field-access-group` — `{businessObjectId, fieldId, accessGroup}` (only
   `view` and `edit` matter) — and `load-field-tab-access-group` / `save-field-tab-access-group`
   (`+ tabId`). An unknown `tabId` answers `view.accessForAll:true, authorsField:null`, so a «никто»
   answer can be real. **A tab has only the VIEW right** `[C]`: VIEW «никто» on a tab hides the tab from
   every non-admin AND drops its fields from their registry columns and kanban cards (§7 «What the card draws»); a non-admin's save keeps the hidden
   values; **an admin still sees the tab and its columns** `[C]`. The form learns it per user: the
   `TAB_GROUP` entry of `v2/instance-field-form/load-field-data` lists in `tabs[]` only the tabs that user may see
   (`load-field-structure` still lists every id in `tabIds`), and a group with no visible tab is missing from
   `v2/instance-form/load-field-structure` altogether `[C]`. **Hidden is not secret** `[C]`: the rule only filters what the form and the registry draw — a non-admin still reads the tab's values through the API by its tab id (`v2/business-object-instance/v2/load-boi-values` with `tabId`, `v2/instance-form/load-field-structure-tab` + `v2/instance-field-form/load-field-data-tab`). Never put a password, a key or a personal secret on «Системные». That is the hidden system tab «Системные»
   (`tab_system`) every form gets for its technical fields (`MYBPM-IMPORTS.md` §0.8a step 6).
7. **Verify** by calling `load-access-group` again and comparing — this is the one area where the UI
   silently sends nothing when it thinks nothing changed. What each subject really opens (field content,
   author, participants) is the table in §3 «What each subject opens» `[C]`; checking it needs a second,
   NON-admin login (§0U.1 route A) — an admin sees every record whatever the rights say.

#### R6 — A sidebar menu item and a record filter

Controller **`v2/menu-item`** (the `business-objects` menu-access endpoints fail with `NoBoWithId`).
**Or ship the items IN the structure archive** `[C]`: a `MenuItemStructDto` line per item,
everything by code, the item's views (list, kanban) included (`MYBPM-IMPORTS.md` 0.5d, 0.15 / §5e) — then R3
alone builds BO + menu (+ kanban), and a rollback of that import removes the menu items too. The API
route below is for items on BOs that are already on the stand, and for access rights.

1. Mint an id: `POST /web/v2/id-loader/load-portion` → an array of ids.
2. `create-menu-item` — `P {}`, `B` = the item itself:
   `{"id":…,"type":"GROUP"|"BO","displayName":…,"displayNameMap":{"RUS":…},"boId":…,"iconName":…,
   "orderIndex":100000,"isPanel":false,"boPages":{…},"chosenAccessRight":false,"parentId":…}`.
   `iconName`: an icon BY MEANING for every item, unasked (§4 «Icons by meaning»); the generic defaults
   GROUP `bo-g-draggable`, BO `man-with-company`, dictionary `bo-d-draggable` only when the user wants no icons.
   The built-in roots «Бизнес» … «Аналитика» hold `orderIndex` 30000–60000 — put your own roots from 100000.
3. Icons: `save-menu-item-icon-name` — `P {"menuItemId":…,"iconName":"<namespace>:<name>"}` → empty
   body (or set `iconName` right in `create-menu-item`). **Take the name from §4 «Menu icon catalogue»**
   (`phosphor:*` or `menu-item:*`, 1153 names): the server stores ANY string, and a name outside the
   catalogue gives an item with no icon at all.
4. Rights: `load-access-group` / `save-access-group` on **`v2/menu-item`** — `P {"menuItemId":…}`, body =
   the access group (same shape as R5); then `save-menu-item-chosen-access-right` —
   `P {"menuItemId":…,"chosenAccessRight":true}`. Only `view` matters for navigation. **Rights do not
   cascade** `[C]`: each item is filtered by its OWN rights — set them on every item you want hidden
   (§4 «Menu-item rights»).
5. A record filter: `load-bracket-filter` — `P {"menuItemId":…}` **creates** the filter record if it is
   missing → `POST /web/v2/bracket-filter/save` — `B {"id":…,"boId":…,"brackets":[<root>]}`. A bracket is
   `{id,parentId,parentTreeIds,connectionType,notType,dynamicFilters,nativeFilters,brackets}`.
   Semantics: filters inside ONE bracket are AND-ed; **a bracket's own filters
   are IGNORED if it has sub-brackets**; siblings combine by the EARLIER sibling's `connectionType`. The
   value of each filter type (a local dropdown takes the option ID, a user field takes field REFS) and «пусто
   does not filter»: §4 «Record filters».
6. **Verify a filter without saving it**: `POST /web/v2/business-object-instance/load-bo-instance-bracket-table`
   — `B {"boId":…,"dynamicFilters":[],"nativeFilters":[],"search":"","paging":…,"ordering":null,"state":"ALL","brackets":[…]}`
   → read `totalHits`. `state` takes the `BoiState` values `ALL|ARCHIVED|REMOVED|OFFLINE|DEV` (the registry tabs) `[I]`.
7. `delete-menu-item` — `P {"menuItemId":…}` (on a `GROUP` it deletes the children too — trap 76);
   `load-nav-items` — `P {"parentId":…}` → the children. Rename, code, move, the counter and the mobile flag:
   one call each, §4. The same by hand: §4 «Menu in the UI».

#### R7 — Records (instances) from Excel

**Records never travel in a structure archive** — they are xlsx imported into a BO registry. The file
format is exacting: step 2 below carries what a template fill needs (the full format, same rules, is
`MYBPM-IMPORTS.md` Part III, §0X cookbook). The API is
`v2/bo-transfer` — template, upload, act, apply and export `[C]` (driven from a page of the stand, §10):

1. `GET /web/v2/bo-transfer/download-template?businessObjectId=<boId>&selectedFieldIds=<id>&selectedFieldIds=<id>…` — an
   ordinary GET with query parameters and the `token` header (no envelope) — **one `selectedFieldIds` per
   field**; a comma-separated list fails `NullPointerException … colHeader is null` — returning the xlsx `[C]`: the
   header rows (one row; two with merged nested blocks and freeze at A3; three, frozen at A4, when a nested block
   shows the child's composite field), no table part, and no data rows — except a `CO` field, whose template
   carries one sample DATA row per source BO: delete those rows before filling. Field ids come from `load-business-object-by-id` → `formFields[].fieldId`. The columns follow the order
   of the `selectedFieldIds`; a selection the stand cannot parse gives every field in form order `[C]`. **Take a fresh template after
   every structure change**: the columns follow the BO, and their positions move between exports.
2. Fill it. The three rules that break the most files: every cell must be an **inline string** (a numeric
   `103` becomes «103.0» and breaks lookups); the header must have **frozen rows** (or a double bottom
   border in column A) or the whole file is rejected; dropdowns match **by label**, references by the
   target's **unique field or an `ID` sub-column** — and the referenced records must already exist.
   A sub-header is the target's own label WITH its tab prefix, as the template writes it
   («Пользователь.Почта» for a Person block on a stand whose Person fields sit on a tab; a bare «Почта» or
   «Email» rejects the file with `NoFieldWithLabel`) `[C]`. A sub-column may name a field the reference
   hides (`toShow:false`): a block showing only a non-unique field links once you add the unique field's
   sub-column by hand — its template and export never carry it `[C]`. A Person block links by its e-mail
   sub-column alone `[C]`. **`isReadonly` fields are written**
   on create and update and cleared by a blank cell `[C]` — drop their columns unless you mean to overwrite.
   The rest of the format a template fill needs (same rules as `MYBPM-IMPORTS.md` 0X.2–0X.4) `[C]`:
   - **Ask the user first** for the template (or a registry export) of the target BO, its **unique field** (or an
     own field labelled `ID`) — without one every row CREATES and a re-run duplicates, so say the file is
     create-only and get a yes — and the existing dictionary values of every dropdown column.
   - **Layout**: one sheet `Sheet0`, `sharedStrings.xml` empty; header row 1, or rows 1–2 when the BO has a nested
     object (row 1 a merged block caption, row 2 the target's sub-headers; other columns merged A1:A2; freeze at
     A3), or rows 1–3 when a nested block shows the child's `CO` field (keep all three — two of them reject the file
     with `BoFieldNotSpecified`); a cell in every column of every header row, empty ones included — a column
     whose cell is missing from the last header row is silently not read `[C]`; a sheet with neither freeze nor double border dies with `kD4QsxZrAY` «Система не может отделить строки
     заголовка от строк данных». Keep the table part `xl/tables/table1.xml` consistent with `dimension` (§9).
   - **Map columns by LABEL, never by position**: a column is the (row-1 block, row-2 field) pair; split a row-1
     label on the FIRST dot — the prefix is the tab («Системные.Код»), the rest is the field label after strip.
   - **Values**: checkbox `Да`/`Нет`; date `dd.mm.yyyy` with a four-digit year (parsed leniently, §6);
     date-time `25.10.2025 10:33`; month `MM.YYYY` and year `YYYY`, nothing else (`2026-10` fails the row; stored
     as the 1st / 1 January at 00:00 in the stand's zone); period `dd.mm.yyyy – dd.mm.yyyy` with the EN DASH «–»
     (U+2013), period with time `dd.mm.yyyy hh:mm - dd.mm.yyyy hh:mm` with a HYPHEN — any other separator silently
     stores end = start (IMPORTS 19.1); numbers and codes as text; a dropdown by its
     LABEL (`NotFoundDictByLabel` when the value is not on the stand); dictionary codes are case-sensitive
     (`MRP` ≠ `mrp`).
   - **A TABLE nested object = the parent row REPEATED**, one row per child (the parent's scalars on every row is
     safe). A target with no unique field links only by an `ID` sub-column; a missing target fails the row with
     `NoUniqueFieldValue` (the rest imports) — **a nested block never creates targets**, and never resolves
     against rows of the same file: split self-references into a later file.
   - **A composite (`CO`) field is a block** `[C]`: «Наименование БО» = the source BO's NAME («Пользователи»), then
     attribute sub-columns by label. The record is found ONLY through an attribute bound to a UNIQUE field of
     that source (a user: the one bound to Email) — add that sub-column by hand when the template lacks it; with
     only «Фамилия» / «Имя» the row reports success and stores no link, a source without a unique field cannot be
     linked at all, an unknown key fails the row. A sub-column of an attribute that is not bound in a row's
     source rejects the WHOLE file, even empty. An empty block keeps the link on an update, a filled one
     replaces it; an export's CO block has no key sub-column, so it does not re-import as it is
     (`MYBPM-IMPORTS.md` 0X.4 rule 13).
   - **No label may repeat another field's label** — a «Текст» heading named like a field rejects the file with
     `SameBoFieldsLabel` (labels are matched across ALL fields, any tab).
   - **Read the finished file back** and rebuild the data model from its cells before uploading.
3. `POST /web/v2/bo-transfer/import-from-file` — **multipart**, file under `file`, plus the form field
   `businessObjectId` → a bare `"<actId>"` string (no envelope on this call: plain multipart, `token`
   header).
4. `is-import-file-finished` — `P {"actId":…}` → `true` when done; then `load-import-file` — `P {"actId":…}` →
   `{importId, total, newRecords, updatedRecords, errorRecords, fileError}` (`importId` = the actId). **Nothing
   is written yet** — this is the same two-phase shape as R3. **The counts are ROWS, not records** `[C]`: a new
   record on two rows (a TABLE block with two links) counts 2 in `newRecords` and is created once, with both links.
   **A header error comes back from `is-import-file-finished` itself** `[C]`: instead of `true`/`false` it
   answers an error object whose `message` is the reason («qy7G90BqN7 :: Ошибка при импорте данных: Нет поля с
   именем 'Почта' в бизнес-объекте 'Пользователи'») — stop polling on anything that is not a boolean, or the
   loop spins forever.
5. `apply-imported` — `P {"importId":…}` writes (answers `""`); poll `watch-import-finished` — `P {"importId":…}`
   → `true`; `cancel-imported` drops it; `imported-ok` closes it;
   Before applying, read each row's error with `load-bo-import-table` — `B {"importId":…, "paging":{"offset":0,"limit":10}}`
   → `{heads, records:[{hasError, errorText, values}], emptyExplain}` `[C]` (params instead of body → NPE): `heads` are the
   column captions as strings, `values` align with them. A dropdown label not on the stand fails its row with
   «Не найдено значение `X` в поле `Статус`. Это поле должно содержать одно из следующих значений: …», the rest
   imports. `emptyExplain` («Поле не заполнено, потому что не найдено уникального значения для связанного
   объекта …») lists every sub-column of a block even when the link resolved — not an error. `cancel-imported`
   and `apply-imported` answer `""` `[C]`. `download-errors` is a
   GET `?importId=` (POST → 405); after an apply it returned the header only, no rows `[C]` — do not rely on it.
6. Export: `export-bracket-bo` — **B** = the registry filter plus the selection:
   `{boId, dynamicFilters:[], nativeFilters:[], brackets:[], search:"", paging:{offset:0,limit:50},
   ordering:{fieldId:"",state:"UNSET",archetype:null}, state:"ALL", boInstanceIds:[…], boFieldIds:[…],
   needBoiId:true}` → a bare `"<exportId>"`; `is-bo-export-file-ready` — `P {"exportId":…}` → `true`;
   `load-bo-export-file` — `P {"exportId":…}` (envelope) → the xlsx bytes. **`paging` is ignored** — every
   record of the filter goes into the file; `boInstanceIds` and `search` do filter `[C]`. A nested block that shows
   the child's composite (`CO`) gets no cell for it, and the later cells of each row move one column left (the id
   column stays empty) `[C]` — shift them back when reading, never re-import such a file (`MYBPM-IMPORTS.md` 19.2). A TABLE block in the
   file = the record REPEATED, one row per link, its scalars and SINGLE blocks on every row and no merges in the
   data rows `[C]` — rebuild the records by «Внутренний айди» (or the unique field). **`needBoiId:true` adds a last
   column «Внутренний айди»** holding each record's id — **a re-import does NOT match rows by it** `[C]`:
   the header is accepted and the value ignored; re-importing its own export into a BO with no unique field
   creates a duplicate record. Rows match by the unique field only (`MYBPM-IMPORTS.md` §19.5). In the UI it
   is the «Внутренний айди» checkbox of «Экспорт в .xlsx» — administrators only, off by default.
   **`boFieldIds` decides the columns** `[C]`: a non-empty list = exactly those fields in that order; an
   EMPTY list = every field except `TAB_GROUP`, including `STATIC_TEXT` (its text in every row) and fields
   with `tableColToShow: false`. The UI's «Экспорт в .xlsx» (the registry's ⋮; under browser automation its
   download may not reach a readable folder, as with the structure export — use these calls, §10) is a chooser over the same
   fields, pre-ticked with this person's last choice for the BO (shared with the template chooser, §6 «The import and
   export dialogs in the UI»); it sends what is ticked, in the order of the numbers shown. No field flag
   hides a field from an API export — list the fields you want. **An EMPTY list exports the nested blocks
   EMPTY** `[C]`: their caption and sub-headers are there, every sub-cell is blank and a TABLE reference is
   not expanded into repeated rows, although the links exist. To read links back from a file, always list the fields.
   A sub-column that is itself a reference (a nested reference inside the target) is in no template and
   no export: the stand drops it from the block (`MYBPM-IMPORTS.md` 0X.4 rule 6).
7. **Verify** by exporting the registry again and rebuilding the data model from the cells. **File order
   matters**: users → groups → dictionaries → records → link files, and a reference resolves only against
   records that were on the stand BEFORE the file was imported.

**A blank cell CLEARS the field** on an existing record (text, number, checkbox, dropdown, textarea —
   `DATE` excepted — no cell value clears a date: blank or spaces keep it, `-`/`null`/`0` fail the row, so empty a date with §6a `value: null`), whether the cell is empty or absent from the row, and the act still says «обновлено»
   with 0 errors; **a column missing from the file KEEPS the field**. To update a few fields, ship only
   those columns plus the key. After removing columns re-letter the cells contiguously — a header with
   skipped letters misread the next column `[C]` (`MYBPM-IMPORTS.md` §19.6).
**A nested block links, it never edits and never unlinks** `[C]`: only the unique (or `ID`) sub-column is
   read, the other sub-columns are NOT written into the child and the child's other fields stay intact; an
   EMPTY block keeps the existing link (unlike a blank scalar cell); on an update a SINGLE block replaces
   the link and a TABLE block only ADDS children. A child found by a non-unique sub-column alone is not
   linked, with no error.
**Never write a column for the SINGLE side of a two-way link** — such rows are silently dropped (trap 13).
**An xlsx import runs none of the BO's scripts** `[C]` — no hook, no field script, on a created record or an
   updated one (trap 51); what a script would compute must be in the file, or go through the form cycle (§6b).
   A process does start: an `ON_INSTANCE_CREATE` run way with `ON_UPLOAD_XLSX` in `changeVariantSet` runs on
   every record the file creates `[C]` (§5f «Run ways»).

#### R8 — Export the structure of a company

MCP connected → `structure_export` (§0U.8) does steps 1–3 for the BOs you name and puts the user's basket back.

1. Pick what to export. The export basket is **server-side, persisted state** — it still holds whatever
   was selected in some earlier session. In the UI:
   `/settings?settingsOpenPageUrl=import_export&formType=export`, the grey ⊕ right of «Бизнес-объекты (N)»
   adds BOs (it lists only the BOs not yet in the basket and saves the ticks when it closes), the row's trash
   icon removes one.
2. `POST /web/v2/process-indicator/pre-create-process` — `P {}` → `processId`.
3. `POST /web/struct/export-company-structure?processId=<id>` with body `{}` → the zip bytes;
   `Content-Disposition` carries the generated name. **Under browser automation the «Выгрузить» button's
   download may not reach a readable folder** (§10) — do this from the shell.
4. Unconfirmed dependencies do not block the export; the archive then holds only the selected BOs.
   The file name's company slug is not necessarily the tenant you are in.

#### R9 — One record by hand (UI), and the same without the UI

1. **UI** `[C]`: sidebar **«Бизнес»** (`/business-objects/viewing-list`) → the group → the BO → its
   registry → **«Добавить»** → fill the fields → **СОХРАНИТЬ**. A draft is created as soon as the form opens;
   closing it unsaved asks «Несохраненные данные — … Закрыть без сохранения?» → ДА drops it. An existing
   record: click its row, edit, СОХРАНИТЬ. The registry tabs В работе / Архивные / Удаленные / Тестовые
   are the record states. A registry column header sorts for THIS person only (remembered, §6c); the BO's
   default sort is the constructor's «Список» view (`save-bo-table-sort`, §5b «The rest of the constructor's
   controls»). Search, conditions, row actions, mass change and every field type's control on the card: §6c.
2. **API, scripts run** — the form cycle of §6b (what the UI's own dialog sends). **API, no script runs** —
   the draft cycle of §6a. Read back with `load-boi-values` (§6b table) or `load-bo-instance-bracket-table` (R6
   step 6; its `state` is the `BoiState` `ALL|ARCHIVED|REMOVED|OFFLINE|DEV` — the registry tab `[I]`).
3. **A dictionary row is an ordinary record of the dictionary BO** `[C]`: created, edited and deleted by the same
   cycles; the system fields are `code` («Код») and `label` («Значение», `INPUT_TEXT_LANG`, a value
   `{"RUS": "…"}` `[I]`); its xlsx template has the columns «Код» / «Значение» (§6).
4. **Moving a kanban card = changing the record's column dropdown** `[C]`: §6b `save-field-value` with the
   new option id, then save — it runs the dropdown's «Изменение поля» hook like any form change. The board's
   own drag is `v2/kanban/move-kanban-card` P `{boId, fieldId, optionId, instanceId}` (§7), and **every such call runs
   the dropdown's «Изменение поля» hook** — a move into the column the card already is in included — and stores the
   value at once, no draft `[C]`.
5. **Delete / archive / restore / duplicate a record** `[C]`: the API calls and their params are §6a «Related in
   the same controller» (all in the PARAMS half, trap 46; `restore-bo-instance` takes an ARRAY in `boInstanceId`); the
   UI controls — the registry toolbar, the row icons, the card's ⋮ — are §6c. A duplicate is stored at once; the UI
   has no permanent delete.

#### R10 — A whole system from a spec — build everything the stand can take

**When:** the request is a SYSTEM, not one object — «реализуй CRM по этой концепции», a spec with objects, a
work path, automations, reports, roles. The job is the whole spec, not «the BOs it names»; shipping the BOs
and dropping the rest «for scope» is a fraction reported as done.

0. **Stand data — read it yourself, ask only for the group.** Unless the request says the stand is empty
   («пустой стенд», «новая компания»), ask one thing: «куда положить новые БО (группы — разделы конструктора): в новые
   группы по темам (назову их сам) или все в одну существующую (какую)?». When the stand is empty never ask
   the group name — name the groups yourself. **New groups go by theme**: more than ~6 BOs → 2–4 groups by
   meaning (автосервис: «Клиенты и автомобили», «Заказы и работы», «Склад и закупки»; a dictionary joins the
   theme whose BOs pick from it), each
   at least 2 BOs; fewer stay in one group named after the system. Then read
   the rest: the group's `code`, `name`, `orderIndex` by `load-business-object-groups {"forEdit":true}` (R4) — copy them
   verbatim into the archive; a group whose `code` is `null` cannot be targeted by an archive — build a new
   group and say why, or give it a code (`save-business-object-group`, §«Verifying an import through the
   API» — one-way, ask first). Taken BO codes: `load-bo-id-by-code` for every code you plan — a free code
   finds no BO `[I]`; an export of all BOs (R8) lists them all. **Without stand access** (the user only
   hands files over) ask exactly the question of `MYBPM-IMPORTS.md` 0.2 step 0: «Стенд пустой (новая
   компания)? Если нет: (1) куда положить новые БО (группы — разделы конструктора): в новые группы по темам
   (назову их сам) или все в одну существующую (тогда пришлите экспорт структуры любого БО из неё — группу
   возьму из него); (2) чтобы коды
   новых БО не совпали с уже существующими, пришлите экспорт структуры всех БО компании — или скажите «без
   экспорта», и я добавлю к кодам короткий случайный суффикс.» An export holds a `BoGroupStructDto` line only
   for the groups of the exported BOs `[C]`; a line without `code` is a code-less old group. There is no
   per-group export, and BO codes are unique across the company.

1. **Decompose the spec into a coverage table BEFORE the first write** — one row per requirement (an object,
   a list of values, a status path, an automation, a calculation, a report, a role, a notification) — each
   automation, report and role a row of its own, and so is a calculation or automation stated inside an
   object's description (a number given automatically, a value recomputed on save) —, each row given exactly ONE route from this table, written
   as the literal text of its «Route» cell («where possible», «partly», «если поддерживается», «требует
   серверной логики», «внешняя настройка», «настройка на стенде» and two routes joined by «или» are no route —
   an item that fits none is «not doable» with its row of the last table):

   | Route | What goes there | Recipe |
   |---|---|---|
   | structure | BOs, dictionaries AND their values, fields, links, layout, kanban card templates — by an archive (`MYBPM-IMPORTS.md` §0, dictionary values as row lines 0.5b) or the constructor | R3, or R1 / R2 |
   | a hook script | computed fields and totals (stock, reserve, balance = a sum over lines), auto-fill, «when X is saved, set Y» | §5g |
   | a business process | a path someone RUNS figure by figure, with forms and branches (approval) | R2 / §5f |
   | the menu | one item per user job (none for line BOs, several for different views or filters) — at the root up to ~5, else one group per theme; a kanban only on the item of a BO with a status path, by `status` — a type, category, source or priority dropdown opens no board unless the user asked for that board (its card template is no request); an icon by meaning on every line | R6 |
   | rights by role | read the stand's groups, then write the rules | R5 |
   | records | initial records of working BOs; values of a dictionary already on the stand | R7 or R9 |
   | not doable | the last table of this recipe | — |

2. **Do every row that has a recipe — in this task.** On a live stand even rights and dictionary values are
   doable (the group ids are readable here, R5; a dictionary row is an ordinary record, R9 step 3). Never
   «the structure now, the rest later».
3. **The menu counts as ASKED** — a system the user has to dig out of «Бизнес-объекты» is not delivered. One
   item per user job — up to ~5 at the root, more in one menu group per theme (the themes of the BO groups),
   never one group holding everything; the kanban on the item of every BO with a
   status dropdown; an icon BY MEANING on every line, unasked (R6 step 3, §4 «Icons by meaning»).
4. **A row you do not do needs a reason from this closed list — nothing else is a reason:** a stand input
   is missing (0U.1, the user has it — ask); the platform cannot do it (name its row of the last table); its
   only route is `[U]` (name the section that marks it). «Out of scope», «too large», «better by hand», «there
   is no computed field type» are NOT reasons.
5. **The report** (0U.6): the contents READ BACK from the stand (R4), never from your plan — groups, BOs by
   category, scripts by owner and hook, processes, menu items, rights; plus the coverage table — every spec
   item, its route, done / not done + the reason — printed as a table at the end of the reply; an item not
   done is a row of its own, never inside a row marked done, never only in a list of limitations.

**Modelling patterns** — how a spec becomes BOs and links:

- **Header and lines** (заказ-наряд → работы и запчасти, заказ поставщику → позиции): the line BO has a `SINGLE`
  `BO` field to the header, the header a `TABLE` field to the line BO, and **each names the other as its linked
  field** — `boRefStruct.linkedFieldCode` in an archive, «Поведение» → «Связь объектов» → «Заполнить поле
  "<label>"» (`linkedFieldId`) in the constructor; that control appears only once the back field exists, so
  create both fields first (§5h «Reference fields») `[C]`. A `TABLE` without the back link leaves every line
  an orphan in one global registry: no line knows its header, and the lines of one header cannot be listed or
  summed from the line side. **The line BO is never the catalogue**: «запчасти в заказе» is a line BO (header,
  a reference to the catalogue, quantity, price), «запчасти на складе» a catalogue BO (article, name, stock)
  linked to no order.
- **Child documents** (оплаты по заказу, автомобили → владелец, записи → клиент): the same `SINGLE`↔`TABLE`
  pair, so the children show on the parent's card. A child's `SINGLE` without the parent's `TABLE` back makes
  them invisible there.
- **One stage growing out of another** (запись → заказ-наряд, лид → сделка): link the later record to the one
  it came from, so the chain is navigable both ways. **Many-to-many**: two `TABLE` fields naming each other.
- **Dictionary or local list**: values users add to over time, or that several BOs pick from → a dictionary +
  a «Выпадающий список» «из справочника»; a short fixed list owned by one field (способ оплаты) → a local list
  («Задать вручную»). **No dropdown opens empty**: every value the spec names or implies (марки, типы КПП,
  посты) is filled — by the archive's row lines (`MYBPM-IMPORTS.md` 0.5b) or as dictionary records (R9).
- **Status**: a record's lifecycle is a dropdown `status` with a LOCAL list of the spec's stages («Задать
  вручную») and its kanban card template (§7) — never a dictionary: the stages belong to one field, and the local list fixes their order
  and colours; a business
  process is for a path someone runs step by step. Do not turn every status into a process.
- **Computed values** (сумма заказа = сумма строк, остаток = сумма − оплачено): a plain field plus the owner BO's
  «Сохранение» hook that fills it (§5g); a total = a foreach over the header's `TABLE` value, add each line's
  number, assign the sum to the header's field. Each step `[C]`, the whole recipe `[I]`; it recomputes when
  the HEADER is saved, not when a line is edited in its own card `[I]`.
- **Which BO gets a menu item**: every working list (клиенты, автомобили, заказы, записи, оплаты, поставщики);
  NOT the line BOs (edited inside the header's table). A dictionary or catalogue BO goes into the menu group
  of the theme whose BOs pick from it, or gets no item — never one group of all dictionaries.

**What the platform cannot do** — name the row for every spec item you skip:

| Spec item | Why | Instead |
|---|---|---|
| Reports, dashboards, analytics | operative reports are their own module (menu type `REPORT`, R4a); not mapped here `[U]` | not done — say so; a registry with its columns, grouping (§5l) or a kanban covers a simple list report |
| SMS, telephony, calls, a messenger bot | external services configured by the stand's admin | not done — say so; only a record's Telegram / WhatsApp link field exists (§5k) |
| E-mail / push notifications from a script | the script palette has the actions; their delivery was never checked `[U]` | only if asked, marked `[U]` |
| A time-driven automation («напомнить через 3 дня») | a `SCHEDULED` process start has never been seen to fire `[U]` (§5f) | a hook on save, or a process started by hand |
| A guard: forbid a save or a status change until a condition («без согласования нельзя начать работы») | no hook that refuses a save or rolls a status back is known `[U]` (§5g) | a path someone RUNS step by step → a business process with an approval branch (§5f); a value that must be there → «Обязательное» (§5h); otherwise not done — say so |
| Deleting a field, a tab or an option by an archive | an import never deletes | the constructor or `deletedFieldIds` (R1) |

### 0U.5 Hard rules

1. **A non-2xx status is an error; its reason is `errorType` / `message` in the body** (`detail` on a 400).
   A wrong token is 500 `SecurityError`, a wrong password 401, a business error 500 — the status never tells
   which. A 200 does not prove a write: read it back.
2. **The `token` header takes the localStorage value WITHOUT its JSON quotes.** With them: `SecurityError`
   «Illegal Session».
3. **`params_Lr1oSgwPR8` vs `body_o1nhHUG480` is decided by the endpoint.** Both keys always present.
4. **Never send a `code` on create** — BO codes and field codes are generated by the server from the names
   (a transliteration), the BO code is cut to 30 characters, and a FIELD's code is fixed at its first save
   and never regenerated. Anything that must reference a BO by code takes it from
   `load-business-object-by-id`, never from a guess. **Then rename every NEW code to the naming convention**
   (rule 12) with the dedicated setter — `save-business-object-code` for a BO (§5j),
   `save-business-field-code` for a field (PARAMS `{businessObjectId, businessFieldId, businessFieldCode}`) —
   before any script, kanban template or menu item refers to it. **A setter called right after the portion save
   that added the field may not see it yet** `[C]`: `NoBoFieldWithId … «Данное поле не сохранено в бизнес-объекте»`
   for about a second, then the same call passes — retry it every 0.5 s on exactly that error (the widget code
   and url setters the same `[I]`).
5. **`create-bo` writes immediately.** So does `apply-update-cmd`, so does every `v2/co/add-*`. There is
   no dialog to cancel; the only undo is deletion.
6. **One structure import per company at a time**, and only `apply-import` writes — everything before it
   is a dry run you should read.
7. **An `AccessStructDto` in an archive REPLACES the BO's rights** set by hand (groups included —
   `orgUnitIds` of THIS stand arrive, `[C]`); a structure-only archive leaves them untouched. So the line
   travels by case (`MYBPM-IMPORTS.md` §0.9 rule 10): an amendment of an export carries the exported line,
   changed only where asked; a blind update (no export with «Права доступа») ships none unless the user asks to
   change rights — then the whole wanted set; a NEW BO always carries one — the rights the task defines, else
   the all-open line with the «никому» rule of the hidden system tab `tab_system` (§0.8a step 6). Group and
   department ids come only from the user.
8. **Re-read after every write.** The platform answers 200 for `save-business-form-field` used to create
   a field (creates nothing), for an empty kanban template save (writes nothing) and for a rights popup that decided
   nothing changed.
9. **Never print a stack trace into the session** — a MyBPM error carries ~100 lines of Java. Read
   `message` and `errorType`.
10. Do not fight the UI where an API exists. And where you must use the UI, read §10: clicks in this app
    go through an in-page script (`el.click()` matched on `innerText`), text through the native value
    setter — simulated typing silently drops spaces and punctuation.
11. **Every BO shows at least one field in its registry, and every BO-reference field shows at least one
    field of the BO it points at**. A BO with no
    `tableColToShow` field answers `AccessDenied` in its registry and lists no rows (trap 48). A reference
    with every `boFieldRefs[].toShow: false` renders an empty selector on the card (trap 53). The API
    creates both states by default, so set a column (`editedFields: [{fieldId, tableColToShow:true,
    tableColOrderIndex:0}]`) and a displayed field of every reference before handing the BO over.
    The default column is the name field, first.
12. **Codes you set follow the naming convention** (the same table as `MYBPM-IMPORTS.md` §0.6a): English,
    snake_case, latin/digits/`_`, ≤ 30 characters shortened by meaning (never cut from the right).
    Field and widget — lower case (`client_name`); `CHECKBOX` — `is_*` (`is_paid`); `TAB_GROUP` — `tabs`,
    or `tabs_*` when the BO has several; a tab — `tab_*` by meaning (`tab_documents`); an object (BO,
    dictionary, composite, process, panel), a BO group and a menu item — first letter capital, the rest
    lower (`Client_order`, `Sales`, `Client_orders`); a list option, a questionnaire row/column, a
    progress step and an exposed-service code — lower case (`in_progress`, `create_order`). Fixed codes
    (`CODE` / `LABEL` of a dictionary, `PROCESS_STATUS`, native field ids) stay. **A code that already
    exists on the stand is never renamed** to fit — scripts, templates and menus reference it.

### 0U.6 Self-check before you say it worked

- [ ] Every call's answer was checked: a non-2xx status read for its `errorType`, a 2xx write read back.
- [ ] The report lists what was READ BACK (R4), never the plan, and names no object the stand does not
      have; for a whole system (R10) it carries the coverage table — every spec item, its route, done / not
      done + a reason from R10's closed list, an item not done in a row of its own.
- [ ] The object was read back with R4 and its `name`, `code` and field list match what was asked for.
- [ ] For a BO built with R1: the code did NOT acquire a 16-character tail (the rename race).
- [ ] For an import: `load-import-data` says `APPLIED`, and the BO answers to `load-bo-id-by-code`.
- [ ] For a composite: `load-co-fields-simple` + `load-co-fields-composite` read through a FRESH draft,
      which was then removed.
- [ ] For a process: `validate-def` returned an empty list.
- [ ] For rights: `load-access-group` re-read and compared, not assumed.
- [ ] Nothing was left open: no dangling `v2/co` draft, no analysed-but-unapplied structure import.
- [ ] No field scrolls inside its own cell on the record card. Open a record and look at every field
      with tall content — a `STATIC_TEXT` / `TEXTAREA` holding HTML or an `<iframe>`, a nested table, a
      heading band: its wrapper inside the `ktd-grid-item` (e.g. `div.dff-static-text.scroll-bar`,
      `overflow-y:auto`) must have `scrollHeight <= clientHeight`. If not, raise the field's `rows`
      (≈29 px per row: a 34-row field is a 990 px grid item `[C]`) and shift the fields below,
      or shrink the content (the `height` of an `<iframe>` a script writes). The record window scrolling
      as a whole is a sign the window is too low; a scrollbar INSIDE a field is a defect. Check every tab, and
      a table with its real number of rows.
- [ ] The layout heights hold `[C]` (one grid row = 30 px): one-line input 3 rows, a styled heading 3, a
      top-level `TAB_GROUP` = its tallest tab + 3 (+ 6 on a `TAB` page; nested group + 2), and the record window
      `gridLayoutPosition.h` = form rows + 5 (the dialog is `h·30` px tall, 99 px of it title and buttons).
      Fix a scrolling tab group or window at its source: an archive-built BO in the archive
      (`MYBPM-IMPORTS.md` §0.8a), a constructor-built one by the R1 «Layout» calls (field `gridPosition` in the
      portion save, `save-business-object-grid-layout-position` for the window).
- [ ] The notifications your work raised were cleared, whichever way they came: every structure import
      leaves an «Анализ импорта завершен»; every non-2xx REST call from a script you clicked leaves
      «Ошибка — Возникла ошибка при запросе в сервис …» (`MYBPM-IMPORTS.md`, RestRequest section); a
      script's own `ScriptNotification` lands there too. They sit under the bell (header, «События»). Every notice pops up
      as a short-lived toast on the screen; the bell entries are the ones that are also KEPT. Some are toast-only — system
      errors, «the registration link was sent» — and never reach the bell `[C]`: nothing to clear, and no API call reads them.
      Check the count before your first write and after your last one. The red × on the «События» header deletes them all —
      `v2/user-notification/delete-notifications` (`P {}`, `B {}` — deletes ALL of them `[C]`); the grey × on one entry
      deletes that one; `v2/user-notification/count` / `load-notifications` read them `[C]`.
      **Headless, no UI** `[C]`: `load-notifications` `B {paging: {offset: 0, limit: 50}}` (without
      `paging` → NullPointerException) lists `[{row: {id, header, body, happenedAt}}]`; `delete-notification`
      `P {notificationId}` deletes ONE (answers empty, `count` drops by one) — delete exactly the ids your run
      raised. The client also has `delete-all-notifications` (no args) — it wipes the user's others too.
      Clear only what your own run raised.
- [ ] **Does it do the user's job? — the last check.** The read-backs above prove the stand holds what you
      sent; they do not prove it solves the user's task. Before saying it worked, check that it does: it works
      as asked, it is convenient for the people who will use it, it looks right to them. Choose how to check
      yourself, with whatever you have — e.g. opening a record as each role and doing the user's job in it,
      looking at every tab of the card on a screenshot, letting the process run and reading its outcome;
      none of these is required and none is the whole check. Fix what you find. The report says what you
      checked, how, and what you could not check and why.

### 0U.7 Where the rest is

§1 request conventions · §2 the working method · §3 rights · §4 menus and filters (API and «Menu in the UI») · §5 archive import and
export, §5b–5f one section per object kind, §5g the script API, §5h field settings, **§5i every field
type, widget and system field**, §5j BO header settings, §5k card tabs, §5l BO views (calendar / map / grouping), §5m the constructor sidebar: BO groups (create, rename, code, delete) and the BO's row (clone, rename, order, group, export, delete, create-record iframe URL), §5n company settings that name a BO (physical removal, offline, messengers), §5o «Выставление сервисов» (a BO as a public HTTP endpoint, its archive line) · §6 Excel records: the routes and the import / export dialogs (the FILE FORMAT is
`MYBPM-IMPORTS.md` Part III), §6a/§6b a record without the UI, **§6c the registry and the record card in the UI** (search, conditions, row actions, mass change, every field type's control) · §7 kanban (solved — the card template ships in the archive) · §8 the HTML
sanitizer · §9 tooling · §10 browser-automation traps · **§11 the numbered trap list — read it when
something behaves impossibly** · §12 what is still unknown · §0U.8 the `mybpm-stand` MCP server.


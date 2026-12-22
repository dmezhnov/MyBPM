## 0. COOKBOOK — produce a working archive from this section alone

**Read this section if your job is «make me an archive».** It is self-contained **for the FORMAT** but
not for the target: the inputs of 0.2a belong to the stand and must be **asked for**. Sections 1–8 explain
*why*; this one is *what to type*. Follow it literally and **never invent a key name** — a key you cannot
find in this section does not belong in the file.

**How to read it.** The core runs from here to «0.11 Building the zip» — read ALL of it, every archive
needs it. Behind it, read ONLY the optional blocks your task names: system fields 0.12; widgets 0.13;
kanban views 0.14; more menu options (views, icons, rights) 0.15–0.16;
a panel, a composite or a process 0.17–0.18; the rarer field types (questionnaire, progress bar, file,
checklist, HTML text) 0.19; predicting a code the stand made itself 0.20.

### 0.1 The artefact

A file `<any-name>.mybpm.zip` — an ordinary zip holding exactly **two members inside one folder**:

```
data-2026-09-18T10-43-21-715/0000001.mybpm    ← the payload, JSONL, UTF-8
data-2026-09-18T10-43-21-715/metadata.mybpm   ← literally: objectCount-2
```

Rules, all `[C]`:

- The folder name is `data-<timestamp>`: the four characters **`data-` are a literal prefix and part of
  the name** — `data-2026-09-18T10-43-21-715/`, not `2026-09-18T10-43-21-715/`. Drop the prefix and the
  import fails. The timestamp after it is free-form (`YYYY-MM-DDTHH-MM-SS-mmm` is what real exports use;
  any value is fine — it is not read). The **folder must exist**: the two members cannot sit at the zip
  root.
- The member names `0000001.mybpm` and `metadata.mybpm` are fixed.
- `metadata.mybpm` contains the single ASCII string `objectCount-<N>` where **N = the number of lines**
  in `0000001.mybpm`. No trailing newline, no JSON, no quotes. Keep N exact. (A too-HIGH N is not
  checked `[C]`; a too-low N is `[U]`.)
- `0000001.mybpm` is **JSONL**: one DTO per line, each line a complete JSON object, `\n` between lines
  and one `\n` at the end. It is NOT a JSON array — do not wrap it in `[ ]`, do not pretty-print it.
  Each line must be minified onto a single line.
- Compression may be **STORED (method 0)** — the importer accepts an uncompressed zip, so a builder does
  not need a deflate implementation.
- The outer file name **must end in `.mybpm.zip` or `.mybpm`** — the upload rejects any other name
  («Расширение файла должно быть…») `[C]`; the rest of the name is free. Real exports are named
  `MyBPM-export-<tenant>-v<build>-<YYYY-MM-DDTHH-MM-SS>.mybpm.zip`.

### 0.2 Algorithm

0. **Ask for the stand data of 0.2a** — group name, taken BO codes, ids/codes of referenced objects.
   Do not start building before the user has answered, or has told you to build without them. Ask ONLY
   what the request has not already answered: «пустой стенд», «новая компания», «a fresh stand» answers
   the groups (NEW ones — you name them yourself, by theme, step 1) and the taken codes (none) — never ask
   those again, not even «как назвать группу».
   For a system built from a spec (0.2b) that does not say the stand is empty, ask exactly this, in the
   same reply as the coverage table, and nothing else: «Стенд пустой (новая компания)? Если нет:
   (1) куда положить новые БО (группы — разделы конструктора): в новые группы по темам (назову их сам) или все
   в одну существующую (тогда пришлите экспорт структуры любого БО из неё — группу возьму из него); (2) чтобы коды новых БО не совпали с уже существующими, пришлите экспорт структуры всех БО
   компании — или скажите «без экспорта», и я добавлю к кодам короткий случайный суффикс.» Ask for FILES
   only — never for access to the stand, and never for «the export of a group»: an export is of the
   company's BOs that were picked for it, there is no per-group export, and BO codes are unique across
   the whole company. A `Person` id is never asked (0.2c step 8).
   **Reading the export the user sends** `[C]`: it holds a `BoGroupStructDto` line only for the groups of
   the exported BOs (`BoStructDto.boGroupOldId` = the group's `oldId`) — copy that line's `code`, `name`
   and `orderIndex` verbatim; the taken codes are the `code` of every `BoStructDto` line. **A group line
   without `code`** is an old group that has none — an archive cannot target it (a code-less line renames
   a fixed group, 0.9 rule 1): put the new BOs into a NEW group and say why. A group that has a code
   carries it in the export `[I]`.
1. **Collect the input**: the display name of the BO, its fields (label + UI type), and its BO group —
   an EXISTING one the user named (§0.2a), or new ones you name yourself. **New groups go by theme**: a
   system of more than ~6 BOs is split into 2–4 groups by meaning (автосервис: «Клиенты и автомобили»,
   «Заказы и работы», «Склад и закупки»), each group at least 2 BOs; fewer BOs stay in one
   group named after the system. Each group is its own line of 0.3 with its own `code` (several group lines
   work, 0.3), and each BO's `boGroupOldId` names the `oldId` of its theme's line. A dictionary goes to the
   theme whose BOs pick from it (марки → «Клиенты и автомобили»), never into a group of all dictionaries.
2. **Decide the codes** by the naming convention of 0.6a: English, snake_case — `Client_order` for the
   BO, `client_name` for a field, `is_*` for a checkbox, `tabs` / `tab_*` for tabs. At most 30
   characters, shortened by meaning. These are the ONLY values you invent.
3. **Mint the ids** by the rule in 0.7 — one per group, one for the BO, one per field. First decide «new build or
   amendment» (0.7 «Which ids: a new build or an amendment»): what already exists keeps its ids, only the new
   gets fresh ones from this build's salt.
4. **Write the group lines first** = one group DTO per group, template 0.3.
5. **Write line 2** = the BO DTO, template 0.4, with one entry of template 0.5 per field inside
   `dynamicFields` — and, if the form also carries «системные поля» or «виджеты», their own maps
   (0.12 `nativeFields`, 0.13 `signatures` / `buttons` / `iframes` / `captcha` / `currentDates` /
   `currentUser`). Those three families never share a map.
6. **Lay the fields out** by the one rule in 0.8 — the `y` counter runs through the widget and system
   fields too, they live on the same grid.
6a. **Make it look right** by 0.8a — tabs over 12 visible fields, group headings, the hidden «Системные»
   tab for technical fields (plus its `AccessStructDto` line), the tab group and window heights, the window size.
7. If the object is not a plain BO (dictionary / panel / composite / process), apply 0.5b (a dictionary) or 0.17 (panel, composite, process)
   **on top of** the same two lines.
7a. If the user also wants the object **in the sidebar menu** (navigation: an item that opens the BO,
   optionally inside a menu group, optionally with extra views such as a kanban), append the menu lines
   of 0.5d AFTER the BO lines — optional, and never added unasked for single objects; for a whole system
   built from a spec the menu counts as asked (0.2b step 4).
8. **Check against 0.9 and 0.10**, then zip as in 0.1 and hand it over as in 0.11.

A `CompanyMetadataStructDto` line is **not** needed — omit it. A reference to the built-in `Person` is
resolved by its code, not by an id (§6 «Person reference»).

### 0.2a Stand data — ASK for it, never invent it

The inputs below **cannot be derived from this document**: they are properties of the target stand, and
every one of them fails SILENTLY when guessed — the archive stays valid, the import reports success, the
damage shows up later. So: **ask the user for them before building.** If the user answers «build without»,
take the fallback of the last column, state in one line which default you took and what it risks, and
build — a guess is allowed only when it has been named out loud and confirmed.

**Decide FIRST, object by object: does the request say it already EXISTS on the stand?** This one
question settles every case below. **An empty stand** («пустой стенд», «новая компания») settles the first
two rows of the table without asking: the group is NEW and the codes are free. A `Person` field needs no
stand id either — it is resolved by `boInfo.code` (§6 «Person reference»), so it is built, never asked for.

- **Not said to exist → it is NEW, and you build it in THIS archive** — together with every supporting
  object it needs. «Каталог товаров, категория выбирается из справочника категорий» = build the
  dictionary «Категории» AND the catalogue, the dropdown pointing at the dictionary by code (0.5).
  «Процесс согласования договора» = build the process AND, if its Form step needs a record to show, the
  BO it points at (intra-archive reference, below). «Мини-CRM» = all of its BOs, wired to each other.
  Say in one line which supporting objects you added and that each one merges into an existing object
  of the same code if the stand already has one (hence the code suffix of the table below).
- **Said to exist** («на стенде есть…», «у нас уже есть…», «панель с реестрами X, Y» — a registry is
  always of something that exists, «добавь в БО X…») → it is STAND DATA: ask for its id / code by the
  table below and never build a stand-in for it.
- **Never degrade a NEW object** into a text field or a local list «because its code is unknown» — you
  are the one choosing its code. A degrade (the last column of the table) is for an object that EXISTS
  and whose id or code the user did not give.

| Ask for | Why guessing fails silently | Fallback if the user declines to supply it |
|---|---|---|
| The **BO group**: the `code`, `name` and `orderIndex` of an existing group (its `BoGroupStructDto` line in an export of any BO of that group, 0.2 step 0), or «a new group» + its name | the importer matches groups BY `code`; a line without `code` **renames an existing group**, and a matched line overwrites the group's `name` and `orderIndex` with its own (§0.3, §8) — the customer's group list is destroyed | ask which group; for an existing one copy its `code`, `name` and `orderIndex` verbatim from the export (a group whose `code` is `null` — no `code` in its export line — cannot be targeted until it is given one; without that, build a new group and say why — `save-business-object-group` with a new `code`, §8 «After the import — the stand-side calls»; that is a stand write and one-way, a code never goes back to `null`, so ask before doing it); for a new one mint a new `code` and say that a group will be CREATED |
| The **BO codes already on the stand** — the `code` of every `BoStructDto` line of an export of all the company's BOs (0.2 step 0) | import MERGES by code: a colliding code edits an EXISTING BO instead of creating a new one, and the report still says success | append a short random suffix to the code (`Demo_bo_p7q2`) so a collision is improbable, and say you did |
| For a `BO` / `CO` field to a BO that EXISTS on the stand — the target's **`oldRefBoId` + code + name** (not for `Person`: it resolves by code, §6 «Person reference»); for a `DROPDOWN_SINGLE` fed `FROM_BO` — the **dictionary CODE** (a `RADIO_BUTTON_GROUP` cannot take a dictionary at all) | ids and codes live on the stand; a wrong id is a dangling reference, and the analysis only warns («В Составном объекте не достаёт БО») — the warning does **not** block ПРИМЕНИТЬ | do NOT emit the field with an invented id. Either drop it, or degrade it — a dropdown to a local list (`optionSource: "FROM_FIELD"`), a reference to `INPUT_TEXT` — and list every field you dropped or degraded |
| To CHANGE a BO that already exists (add a field, rename, re-lay the form) — a **fresh export of that BO** (its `BoStructDto` line as the stand wrote it), or your own last archive of THIS conversation if the BO was imported from it and not changed on the stand since (0.7 case 2) | the importer matches the BO by `oldId` and its fields by `newId` (0.7); a BO line rebuilt from the template of 0.4 RESETS every header setting the template carries (`isTouchEnabled`, `description`, `instanceViewType`, views, `orderIndex` — the BO moves in the sidebar) and lays the new field over the existing ones, and the report still says success | build NOTHING: no archive. Say that a change to an existing BO is made on its export — take the line, ADD the new field entry (new `newId`, `y` = below the last field, next `tableColOrderIndex`), keep every other key and value as exported — and ask for the export — unless your own last archive of this conversation is that BO (0.7 case 2): then edit it the same way. **Deleting a field, a tab or an option is impossible by import** (§8: an import never deletes) — say so and name the route: the constructor, or `deletedFieldIds` of `save-business-object-portion` (`MYBPM-UI-API.md` R1) |



**A BO defined on ANOTHER LINE OF THE SAME ARCHIVE is not stand data — reference it, do not degrade it**
`[C]` (the stand keeps the target's `oldId` as its id). When your own archive creates the target, you
already know its id: you minted it. Write `"oldRefBoId": "<that BO's own oldId>"` plus
`boRefStruct.boInfo = {code, name, boCategory}` copied from that same line (0.5a). **Mint every BO's `oldId`
from its seed (0.7) BEFORE writing any field**: a header's `TABLE` names its line BO, which sits LATER in the
file — compute that id from `"bo." + code`, never look it up in a map filled while the lines are built (that
leaves every forward `TABLE` with `oldRefBoId: ""` and an empty `boInfo`). The degrade of the table's third row applies only when the
target is NOT in this archive.

**Every id literal printed in this document is `<company-a>`'s, not yours** `[C]` — copying one out of an
example IS inventing an id. Mint your own by 0.7.

**0.2a covers the rows of its table and NOTHING else.** It is not a licence to replace whatever you feel
unsure about with something simpler: tabs, a local dropdown, a dictionary, a link between two BOs of this
archive, a menu need no stand data at all. If the document tells you how to build the thing asked for,
build it; 0.2a applies only when a **stand id or a stand code** is what is missing. A panel, a composite
and a process have rules of their own — 0.17.

Two more rules that need no asking, they are absolute: `Person` / `Department` / `PersonGroup` are
reserved codes — never a BO of your own (§6, import dies with «Несоответствие типов объектов»); a line with one of them is the built-in BO itself, changed only on its export (§6 «Built-in BOs»); never use `Company` either — it is the «Аккаунт» BO, invisible to every login but `root`, and whether a BO of that code clashes is `[U]`, and an `AccessStructDto` follows its
case of 0.9 rule 10 — it REPLACES the rights set on the stand: carried over on an amendment, absent on a
blind update unless the user asks, always present for a new BO. The user
reads ids and codes off the stand (`MYBPM-UI-API.md` R4); an id may start with `~` or contain `@` — copy it
as is.

### 0.2b A whole system from a spec — build everything the archive can carry

**When this applies:** the request is a SYSTEM, not one object — «реализуй CRM по этой концепции», «создай
архив для всей системы», a spec with sections on objects, a work path, automations, reports, roles. The
job is then the whole spec, not «the BOs the spec names». Do these steps in this order:

1. **Print the coverage table FIRST — in your reply, before any file is written.** One row per requirement
   of the spec (an object, a list of values, a status path, a link between objects, an automation, a
   calculation, a report, a role, a notification), columns «spec item | route | built by». Each
   automation, report and role is a row of its own — never one row for «rights, reports and notifications».
   A calculation or automation stated inside an object's description (a number given automatically, a value
   recomputed on save, a date derived from another) is a row of its own too — the object's «an archive line»
   row does not cover it.
   Each row gets exactly ONE route from the table below, written as the literal text of its «Route» cell;
   «where the format supports it», «if possible», «partly», «если поддерживается», «где это поддерживается
   форматом», «требует серверной логики», «внешняя настройка», «настройка на стенде» and two routes joined by
   «или» are no route — an
   item that fits none is «not expressible» with its row of 0.2d:

   | Route | What goes there | Built by |
   |---|---|---|
   | an archive line | BOs, dictionaries AND their values, fields (on a built-in BO too — on its export, §6 «Built-in BOs»), links between BOs, tabs and layout, kanban card templates, the menu | 0.3–0.5d, 0.2c |
   | a hook script in the archive | computed fields and totals (stock, reserve, balance = a sum over lines), auto-fill, «when X is saved, set Y» | 0.2c step 7, §5d, Part II |
   | a business process in the archive | a path someone RUNS step by step, with forms and branches (approval) | 0.18, §5c |
   | an xlsx after the import | initial records of working BOs (clients, cars, stock) | Part III, 0.2d |
   | stand-only | rights by role, users and groups | 0.2d |
   | not expressible | reports and dashboards, SMS / telephony, anything 0.2d lists | 0.2d |

2. **Model the objects by 0.2c** — every link between two objects of the spec becomes a `BO` field (0.5a),
   never a text field; every list of values becomes a dictionary (0.5b) or a local list (0.5).
3. **Build every row routed to an archive line, a hook script or a process — in this reply, in one
   archive**, in this line order: group lines (by theme, 0.2 step 1), dictionaries, BOs (every BO `oldId` minted from its seed
   up front, so a `TABLE` can name a BO written after it, 0.2a), script lines, process lines, menu lines last. Never «the structure now, the scripts later».
4. **The menu counts as ASKED** (0.5d). One item per user job (0.2c step 9). Up to ~5 items → all at
   the root, no group. More → one menu `GROUP` per theme (the same themes as the BO groups, 0.2 step 1),
   each holding its items — never one group holding everything. On the item of every BO with a status
   path switch the kanban on by its status dropdown — and on no other item: a type, category, source,
   priority or city dropdown is no status path, its BO's item opens the list only (0.5d «Kanban only by
   `status`»); every line carries an icon by ITS OWN meaning — every group a different one, every dictionary by what it
   lists (0.5d «Icons by meaning»). The «never added
   unasked» of 0.2 step 7a is about a request for single objects.
5. **A row you do not build needs a reason from this closed list — nothing else is a reason:**
   - a stand id or code is missing (0.2a) — name it, and ask;
   - the archive cannot carry it — name its row of 0.2d;
   - its only route is `[U]` — name the section that marks it.

   «Cannot be verified offline», «out of scope», «too large», «better done by hand», «отмечается вручную» for a
   status path with an approval stage, «an archive has no
   computed field type» are NOT reasons. Nothing in this document is verified offline — the user runs the
   import analysis and it reports what is wrong; scope is what the spec says; a computed field is a plain
   field plus a hook (0.2c step 7).
6. **Run 0.10 and report by 0.10 «The report»** — the coverage table again, each row now marked built /
   not built + the reason / to do after the import — **printed as the table, at the end of the reply**; a prose
   «Что включено» / «Ограничения» instead is no report. A row is built only when all it names is in the file;
   a part that is not is split off into a row of its own, not built + its reason — every limitation the reply
   names («вводится вручную», «не вычисляется автоматически») is such a row. **Every row routed to «a hook script in the archive» or
   «a business process in the archive» is in the file** (a `ScriptDefStructDto` / `BO_PROCESS` line you can
   name), or it is marked «not built» in its own row with a reason from step 5. A blanket line instead —
   «это пока структурная основа», «скрипты и процесс не включены», «будут добавлены позже» — breaks step 3
   and is no report.

### 0.2c Modelling patterns — how a spec becomes BOs and links

Walk the spec through these nine questions, in order; each answer is a line or a field of the archive.

1. **Header and lines?** (заказ-наряд → работы и запчасти, заказ поставщику → позиции, счёт → строки) →
   a separate LINE BO; the line BO carries a `SINGLE` `BO` field to the header, the header a `TABLE` `BO`
   field to the line BO, each naming the other in `boRefStruct.linkedFieldCode` — the pair of 0.5a, both
   ends in this archive. A `TABLE` without the back link leaves every line an orphan in one global
   registry: no line knows its header, and the lines of one header cannot be listed or summed. Never a
   `TEXTAREA` «работы» instead of line records. **The line BO is never the catalogue**: «запчасти в
   заказе» is `Order_part` (`work_order` → the header, `spare_part` → the catalogue, quantity, price), and
   «запчасти на складе» is `Spare_part` (article, name, stock) with no link to any order — one BO for both
   makes every stock item belong to one order.
2. **A child document?** (оплаты по заказу, записи → клиент, автомобили → владелец) → the same
   `SINGLE`↔`TABLE` pair, so the children show on the parent's card. A child's `SINGLE` without the
   parent's `TABLE` back makes the children invisible on the parent.
3. **One stage growing out of another?** (запись → заказ-наряд, лид → сделка) → a `SINGLE` on the later
   record to the one it came from, and the `TABLE` (or a linked `SINGLE`) back — navigable both ways.
4. **Many-to-many?** (мастера ↔ заказы) → two `TABLE` fields naming each other (§6 «M:N»).
5. **A list of values?** Values users will add to over time, or that more than one BO picks from (марки,
   виды работ, категории запчастей) → a dictionary (`BO_DICTIONARY`, 0.5b) + `DROPDOWN_SINGLE` `FROM_BO`.
   A catalogue whose rows carry more than a name — a price, a duration (работы, запчасти с ценой) — is a
   plain `BO` with those fields that the lines reference (step 1). A short fixed list owned by one field
   (способ оплаты: наличные / карта / перевод) → a local list (`FROM_FIELD`, 0.5). Both TRAVEL in the
   archive: a local list's options inside the field, a dictionary's values as its row lines (0.5b). **No
   dropdown opens empty**: every value the spec names or implies (марки, категории, типы КПП, виды топлива,
   посты) is shipped — a dictionary with no row lines only when its values are truly the user's own data
   and the spec gives none, and then the report says «заполнить после импорта». Values allowed only per role
   or status (действия задачи: исполнителю «В работе» — три из одиннадцати) → one dictionary + a `BO` reference
   with the «Из поля» filter on a hidden source field the «Открытие» hook fills (§3 «Reference fields — «С
   фильтром»…»), not a dropdown per status.
6. **A status path?** A record's lifecycle (Новый → В работе → Готов → Выдан) → a `DROPDOWN_SINGLE`
   `status` with a LOCAL list (`FROM_FIELD`) holding the spec's stages as options, its kanban card template
   (0.5c), and in a system build its menu item shows the kanban by it (0.2b step 4). Only this field opens
   a board unasked: a type, a category or any other classifying dropdown gets its card template and nothing
   more (0.5d «Kanban only by `status`»). Never a dictionary for
   statuses: the stages belong to one field, and the local list fixes their order and colours. A `BO_PROCESS` is for a path someone RUNS figure by figure — forms, a script, a branch
   (approval, 0.18). Do not turn every status into a process, and never fake `PROCESS_STATUS` with a
   dropdown.
7. **A computed value?** (сумма заказа = сумма строк, остаток = сумма − оплачено, дата готовности = приём
   + срок) → a plain field (`INPUT_NUMBER`, `DATE` …) plus the owner BO's `afterSaveScriptId` hook that
   fills it (§5d «Generated bodies on every trigger», the body by 0S). A total over lines: `BlockForeach`
   over the header's `TABLE` `.#Значение`, read each line's number with the two hops, add it to a
   variable, assign the variable to the header's field (0S.7 «A nested table», «Writing a field»). The whole
   sum hook is `[C]` and READY — §5d «A ready sum hook»: copy it, rename the five field codes; it also
   writes each line's own sum (часы × цена) in the same loop, and an empty number reads as 0 `[C]`. It recomputes when the HEADER is saved; a line
   edited in its own card does not run the header's hook `[I]`.
8. **A responsible person?** (мастер, менеджер, автор записи) → a `BO` field to the built-in `Person` (§6
   «Person reference»): `"oldRefBoId": ""`, `boInfo {code:"Person", name:"Пользователи", boCategory:"BO"}`
   — the stand resolves it by that code, so it needs no stand id and is ALWAYS built. Or the current-user
   widget / the system «Автор» (0.12, 0.13) when the person is simply who created the record.
9. **Which BO gets a menu item, and how many?** One item per JOB a user does with the records — there is no
   count per BO. A BO a user opens as a working list (клиенты, автомобили, заказы, записи, оплаты,
   поставщики, заказы поставщикам) usually has one. NONE for the line BOs — they are edited inside the
   header's table — and none for a service BO nobody opens by hand. SEVERAL when another view or another
   filter serves a different job of the spec: «Мои заказы» (records I created), «Заказы в работе» (status
   = a value), «Запись на сервис» as a calendar beside the list (its BO `isCalendarEnabled: true`, §2 «BO views») — each its own item with its own name, view
   and `bracketFilter` (0.15 «One BO, several items»). Never add an item to reach a quota, never one per
   view the BO merely supports. A dictionary or a catalogue BO (прайс работ, номенклатура) gets its item in the menu group of the
   theme whose BOs pick from it, next to them (марки авто → «Клиенты и автомобили», статьи расходов → beside
   «Оплаты»); one used by several themes goes to the theme it belongs to most, or gets no item (it stays
   reachable under «Бизнес-объекты»). **Never one group collecting all dictionaries** — group by meaning, not
   by object kind. A `BO_PROCESS` started by a run way
   (0.18) gets an item only when users need the list of running approvals; otherwise none.

### 0.2d What never travels in an archive

Name the row of this table for every spec item you do not build (0.2b step 5) — do not invent a reason of
your own.

| Spec item | Why the archive cannot carry it | What to do instead |
|---|---|---|
| Rights by role («мастер видит только свои заказы») | an `AccessStructDto` names a group or department by `G-<id>` / `D-<id>` of the TARGET stand, and it REPLACES the rights set there (0.9 rule 10); rights by author, participants or a Person field need no ids and DO travel | ask for the group / department ids (0.2a); without them list those rights in the report as a stand-side step (`MYBPM-UI-API.md` R5) |
| Initial records of working BOs (clients, cars, stock) | records are an xlsx (0.9 rule 11); only a dictionary's values travel as row lines (0.5b) | put them into the report as a table and load them by Part III after the import |
| Reports, dashboards, analytics | operative reports have their own export basket (`menuItemType` `REPORT`, §5e); none was shipped in an archive `[U]` | not built — say so; a registry with its columns, grouping (§2 «BO views») or a kanban covers a simple list report |
| SMS, telephony, calls, a messenger bot | external services configured on the stand, not structure | not built — say so. Only the link FIELD of a record to Telegram / WhatsApp travels (`messengerFieldCode`, `whatsAppFieldCode`, §2 «BO card tabs») |
| E-mail / push notifications from a script | the script palette has the actions (§12a «Built-in objects», `alert`); their delivery was never checked `[U]` | build them only if asked and say they are `[U]` |
| A time-driven automation («напомнить через 3 дня») | a `SCHEDULED` process start has never been seen to fire `[U]` (§5c) | not built — say so; a hook on save or a manually started process is the working route |
| A guard: forbid a save or a status change until a condition («без согласования нельзя начать работы») | no hook that refuses a save or rolls a status back is known `[U]` (§5d) | a path someone RUNS step by step → a business process with an approval branch (0.18); a value that must be there → «Обязательное» (`isRequired`, 0.5); otherwise not built — say so |
| Users, departments, groups, companies | they are RECORDS of the built-in BOs `Person` / `Department` / `PersonGroup` / `Company` (reserved codes, 0.2a; `Company` only for the `root` login), not structure; an archive carries an org unit only as an `ExportStructInstanceDto` next to the rights or settings that name it; it never CREATES a unit — an unknown one must be mapped onto an existing unit before the apply, and the unit is left as it is unless its record line is set to «Обновить поля» (§8) `[C]` | records: an xlsx of records (Part III; group membership from the group side) or the stand by hand; a new user e-mails an invitation (§3) |
| Deleting a field, a tab or an option | an import never deletes (§8) | the constructor or the API (`MYBPM-UI-API.md` R1): an option or a progress step goes only through `deletedFieldOptionIds` / `deletedFieldProgressStepIds` and the records keep its id `[C]`; a tab's fields go into `deletedFieldIds` with it or stay orphaned — off the form, values still stored `[C]` (`MYBPM-UI-API.md` §5b) |

### 0.3 Line 1 — the BO group (copy verbatim, change `name`, `code`, `orderIndex` and the two ids)

```json
{"@class":"kz.greetgo.mybpm.reg.structure.model.dto.BoGroupStructDto","oldId":"3H84o9iM@G4jaOL3","name":"Проба группа","code":"Probe_group","orderIndex":1110000,"kind":"MANUAL","newId":"ca3w3BgmzJGmWO7q"}
```

- **Every group line carries a `code` — the importer matches groups BY `code`, not by name** `[C]`
  (§8): a `code` that exists on the stand puts the BOs into that group;
  a `code` the stand does not have CREATES a new group (its id = the line's `newId`, its name = `name`).
  **A matched group still takes the line's `name` AND `orderIndex`** `[C]` — it is renamed and moved. So for an
  EXISTING group copy all four — `code`, `name`, `orderIndex`, `kind` — from `load-business-object-groups` (0.2a). **A line WITHOUT `code` is written onto one fixed stand group and RENAMES
  it** — whatever `name` says, even the exact name of another existing group. That is the defect that
  destroys the customer's group list (§8). Never ship a group line without `code`.
- To put the BOs into an EXISTING group, copy its `code` from `load-business-object-groups` (0.2a). Old stand groups
  often have `code: null` — such a group cannot be targeted by an archive; ask the user for a group that has a
  code, ship a new group with a new code, or (with the user's yes — it is one-way) give that group a code
  first with `save-business-object-group` (§8 «After the import — the stand-side calls»). A group created on a stand now always
  gets a code (`Gruppa__N`). Read the list with `load-business-object-groups {forEdit: true}` — `load-bo-groups`
  leaves out every group that holds no BO `[C]`.
- The two ids above are the SAMPLE's, not yours — mint your own by 0.7 (0.2a).
- `oldId` ties this line to the BO line (`BoStructDto.boGroupOldId` repeats it). It is NOT a stand id —
  every export of the same group carries a different one, so any value of the right shape is fine.
- `kind` is `MANUAL` — for a NEW group and for an existing `MANUAL` one. **The one exception is the company's
  general group «Общее»** (`load-business-object-groups`: `kind: DEFAULT`, `isGeneral: true`, code `General`): a line that
  targets it repeats `"kind": "DEFAULT"`. **A matched general group takes the line's `kind` like its `name`
  and `orderIndex`** `[C]`: `MANUAL` demotes it, the company is left with no general group, and every BO in no
  group — the built-in «Пользователи», «Департамент», «Рабочая группа», «Аккаунт» — vanishes from the BO list
  and from `load-bo-groups`. Rolling back that import gives the group `DEFAULT` back and the built-in BOs
  reappear `[C]`; other repairs: `[U]`.
- **Never send `"kind": "DEFAULT"` on any other line** (a new group, or one whose code the stand gives another
  kind): a group CREATED by import with `kind: DEFAULT` becomes a general group of the company, which cannot be
  deleted — not by `delete-business-object-group`, not by the rollback of that import («Can not delete general
  group»), and saving it as `MANUAL` is ignored. It then lists every BO of the company that is in no group `[C]`.
  So `General` + `DEFAULT` goes only to a stand whose `load-business-object-groups` shows exactly that group.
  `orderIndex` is the group's place in the list — a new group takes it, and
  a matched group is MOVED to it `[C]` (above), so repeat the stand's own value.
- **Several group lines in one archive work** when every one of them has a `code` `[C]`. Without codes they collapse into the one fixed
  group (§8).

### 0.4 Line 2 — the business object

Copy this whole object, minify it to one line, and change only the six `←` marked places. Every other
key must be present with exactly this value — a missing key is NOT «keep what the stand has»: a re-import
without `isTouchEnabled`, `hideAddButtonFromRegistry`, `instanceViewType` and `description` RESET them to
`true` / `false` / `FORM` / `null` `[C]` (§2 «BO header settings»), and an unknown key is a guess
that can break the analysis (§8).

**The `←` notes in the blocks below are annotations, NOT part of the file.** Strip each `←` and
everything after it on that line — the shipped line must be pure minified JSON.

```text
{
  "@class": "kz.greetgo.mybpm.reg.structure.model.dto.BoStructDto",
  "oldId": "WbX5Wa8gcabbVbF1",              ← id of the BO — MINT YOUR OWN (0.7); becomes its real id on the stand
  "code": "Cookbook_demo",                  ← code of the BO: English, first letter capital, snake_case, ≤ 30 chars (0.6a)
  "category": "BO",                         ← BO | BO_DICTIONARY | BO_PANEL | BO_COMPOSITE | BO_PROCESS (0.17)
  "kind": "GENERAL",
  "boGroupOldId": "3H84o9iM@G4jaOL3",       ← = oldId of line 1, character for character
  "instanceViewType": "FORM",               ← FORM = a record opens as a dialog, TAB = as a page tab (0.8a decides)
  "gridLayoutPosition": {"x": 3, "y": 0, "w": 10, "h": 26, "id": "0"},   ← the record WINDOW, sized by 0.8a — a dictionary too (0.5b)
  "bos": [],
  "boTabs": {},                             ← card tabs, e.g. {"CHAT": 1, "FILES": 2} — ADDS only, never removes (§2 «BO card tabs»)
  "printForms": [],
  "name":       {"rus": "Демо из кукбука"}, ← display name
  "recordName": {"rus": "Демо из кукбука"}, ← same text (the constructor keeps it = name; shown only in the constructor palette's BO list)
  "staticValue": {},
  "description": "",
  "orderIndex": 47480000,                   ← CHANGE IT: the BO's place in its group, a DIFFERENT number per BO — e.g. 100000, 200000, 300000 for three BOs; 47480000 is the sample's (0.9 rule 17)
  "dynamicFields": { "<fieldCode>": { …template 0.5… } },   ← one entry per field, keyed by field code
  "nativeFields": {},
  "dictionaryFields": [],
  "actual": true,
  "isCalendarEnabled": false,              ← registry views (§2 «BO views»); a map also needs the
  "isMapEnabled": false,                     kanban card template of every dropdown, grouping renders nothing
  "isGroupingEnabled": false,
  "isCodeReadonly": false,
  "chosenAccessRight": false,
  "isTouchEnabled": true,                  ← «Помечать новые (непросмотренные) записи»
  "hideAddButtonFromRegistry": false,      ← true = no create button in the registry
  "kanbanCardTemplates": {},                ← empty ONLY when the BO has no DROPDOWN_SINGLE; otherwise one
                                              template per dropdown (0.5c), or kanban AND map die
  "timelineTemplates": {},
  "calendarCardTemplates": {"header":{},"content":{},"footer":{},"headerDelFieldCodes":{},"contentFieldCodes":{},"footerDelFieldCodes":{}},
  "signatures": {},
  "buttons": {},
  "iframes": {},
  "currentDates": {},
  "captcha": {},
  "currentUser": {}
}
```

**`dynamicFields` is an OBJECT keyed by field code, never an array.** The key repeats the field's own
`code`.

### 0.4a A setting the templates do not carry — find its key, never invent one

The templates of §0 carry what a new object needs. Every other setting (a registry's default sort, a
field's default value, a BO's calendar view, a tab's rights …) is a key of its own, and **only a key this
document names exists** — the importer knows nothing else:

1. **Find the setting by its meaning** in the catalogues: BO level — §2 («What an export carries per BO»,
   «BO header settings», «BO card tabs», «BO views», «BO place in the sidebar»); field level — §3 «Field
   flags», 0.19 for the rarer types, 0.12 system fields, 0.13 widgets; menu — 0.5d, 0.15; rights — §7;
   scripts and hooks — §5d, Part II. Copy the key, its place in the object and its values exactly as
   written there; the key goes only into the place 0.4b lists for it.
2. **Not found → write no key.** Tell the user that the archive does not carry this setting and that it
   is set in the constructor after the import. A guessed key (sortType for `sortFieldOrder`, a sort
   inside `boPages`, childMenuItems in a menu line) is dropped by the importer without a word — the
   report says success and the setting is not there — or breaks the analysis (§8). Never answer
   «настроено» for a setting whose key you did not find.
3. The form lint (0.10) checks every key of the file against this document and prints each one it never
   names as invented, and each named key outside its place of 0.4b as misplaced.

Keys a stand export carries that no section here describes — copy them from an export as they are, never
write them yourself: `accessGroupStruct`, `accessRightsInstanceSource`, `accessSetType`,
`scriptInstanceSource`, `settingsInstanceSource`, `settingsKind`, `defaultValueEng`, `defaultValueKaz`,
`defaultValueQaz`, `inSlotsCount`, `outSlotsCount`, `labelDeltaX`, `labelDeltaY`, `needDisableTabs`,
`showAsStepper`, `columns`, `businessObjectCode`, `labelEng`, `labelKaz`, `labelQaz` (an option's label in that language),
`boCodeToId`, `fieldCodeToId` (in a script's `valueTypeStruct`, copies of its `boCode` / `fieldCode`).

### 0.4b Where each key sits

A key is legal only in its own place: `sortFieldCode` belongs to the BO line, inside a menu line's
`boPages` the importer drops it without a word. Each line below is `<DtoClass> <place>: <keys>` — the
class is the `@class` of the archive line, the place is the nearest key above the key, `(top)` is the
line itself, and a member of a map (fields by code, options by id, figures, arrows …) is `<map>.*`; the
keys of a map are data, not keys. Places with the same keys share a line, `|` between them. Write a key
only where its line puts it; a key this list has elsewhere is a misplaced key, and the form lint (0.10)
prints it with the places where it sits.

```text
AccessStructDto (top): @class boAccessStruct boCategory boCode boName fieldAccessStructMap
AccessStructDto accessGroupStruct|boAccessStruct|tabAccessStructMap.*: add all archive create delete denyAll duplicate edit export view
AccessStructDto add|all|archive|create|delete|duplicate|edit|export|view: authorsField denyAll fromFields orgUnitIds participants
AccessStructDto authorsField|fromFields.*: author childDepartment content department employees fieldCodes head parentDepartment
AccessStructDto fieldAccessStructMap.*: accessGroupStruct tabAccessStructMap
BoGroupStructDto (top): @class code kind name newId oldId orderIndex
BoProcessVersionsStructDto (top): @class oldId processVersions workProcess
BoProcessVersionsStructDto arrows.*: finishFigureId finishSlotName labelDeltaX labelDeltaY name startFigureId startSlotName
BoProcessVersionsStructDto figureStructs.*: @class archetype fieldCode inSlotsCount outSlotsCount x y
BoProcessVersionsStructDto processVersions.*|workProcess: arrows figureStructs methodScriptIds runWayMap scriptsDefIds
BoProcessVersionsStructDto refBoInfo: boCategory code name
BoProcessVersionsStructDto runWayMap.*: changeVariantSet fieldCodes fieldValues orderIndex processFieldCode refBoInfo runWay useFieldValues
BoScriptVersionsStructDto (top): @class ownerBoInfo testScripts workScripts
BoScriptVersionsStructDto ownerBoInfo: boCategory code name
BoScriptVersionsStructDto testScripts|workScripts: afterSaveScriptId fieldScripts methodScriptIds onCloseScriptId onInstanceCreationId onOpenFormScriptId scriptDefIds
BoStructDto (top): @class actual boGroupOldId boTabs bos buttons calendarCardTemplates captcha category chosenAccessRight code currentDates currentUser description dictionaryFields dynamicFields gridLayoutPosition hideAddButtonFromRegistry iframes instanceViewType isCalendarEnabled isCodeReadonly isGroupingEnabled isMapEnabled isTouchEnabled kanbanCardTemplates kind messengerFieldCode name nativeFields oldId orderIndex printForms recordName signatures sortFieldCode sortFieldOrder staticValue timelineTemplates whatsAppFieldCode
BoStructDto boInfo|dictionaryBoInfo: boCategory code name
BoStructDto boRefStruct: boInfo fieldRefs linkedFieldCode relMainInnerFieldCode
BoStructDto bracketFilter: boCode brackets fieldCode
BoStructDto brackets.*: connectionType dynamicFilters nativeFilters notType order parentTreeIds
BoStructDto buttons.*: code fieldCodes gridPosition label newId tabCode type url
BoStructDto captcha.*: code gridPosition label newId tabCode type
BoStructDto columns.*: archetype order
BoStructDto currentDates.*: code gridPosition label newId tabCode type widgetType
BoStructDto currentUser.*: code fieldRefs gridPosition label newId tabCode type viewType
BoStructDto dynamicFields.*: archetype boFieldCodes boRefStruct bracketFilter chosenAccessRight code copyFromFieldCode dateOnlyFuture dateOnlyPast defaultValue defaultValueEng defaultValueKaz defaultValueMap defaultValueQaz fieldOptionsStruct fieldTabs gantTableLocations gridPosition groupingInfo hideLabel inMigrationTimezoneMinutes isAppendable isClickable isCodeReadonly isHeightDynamic isHistoryTracking isKindAddForSelect isProgressBarSticky isReadonly isRequired isRequiredAll isSelectOnly isSeparated isSystem isUnique kind label linkedCoSettings maxLength needAddToParticipants needChangeParentBoByLinkedBo needFreezeWhenScroll needLoadFromInTables needMarkNew needShowToCalendar needTrackStatus needUploadToOutTable newId oldRefBoId params progressSteps questionnaireIsMultiple questionnaires removeType staticValue tabCodePath tableColOrderIndex tableColToShow tableWidth textCase titleOrderIndex titleToShow trackedFieldCode type unacceptableValue useAsKeyInMigration viewType
BoStructDto dynamicFilters.*: boiIds businessObjectCode fieldCode fromFieldCodes isCurrentUser isEmptyValue numberFrom numberTo type value
BoStructDto fieldCodes.*: archetype boRefCode fieldCode fieldCodes ownerFieldArchetype
BoStructDto fieldOption: code color hiddenInKanban label labelEng labelKaz labelQaz orderIndex
BoStructDto fieldOptionsStruct: dictionaryBoInfo dictionaryOptionSetting optionSource options
BoStructDto fieldRefs.*: gridPosition orderIndex tableWidth toShow
BoStructDto fieldTabs.*: chosenAccessRight code isDefault isRight label newId orderIndex
BoStructDto gantTableLocations.*: colOrderIndex colToShow
BoStructDto gridLayoutPosition: h id w x y
BoStructDto gridPosition: cols rows x y
BoStructDto iframes.*: code gridPosition label newId tabCode type url
BoStructDto kanbanCardTemplates.*: kanbanFields
BoStructDto kanbanFields.*: archetype cardOrderIndex locationType
BoStructDto label|name|recordName|staticValue: eng kaz qaz rus
BoStructDto massFieldCodes.*: fieldCodes ownerFieldArchetype
BoStructDto nativeFields.*: archetype boFieldCodes boRefStruct chosenAccessRight fieldTabs gantTableLocations gridPosition groupingInfo hideLabel isCodeReadonly isSystem label linkedCoSettings nativeFieldId needChangeParentBoByLinkedBo needFreezeWhenScroll needLoadFromInTables needMarkNew needUploadToOutTable newId params progressSteps questionnaires staticValue titleOrderIndex titleToShow type unacceptableValue useAsKeyInMigration viewType
BoStructDto options.*: fieldOption newOptionId
BoStructDto params: buttonTypes contentType enableSequence needDisableTabs showAsStepper url viewType
BoStructDto printForms: fileId fileType name newId orderIndex printFormCode
BoStructDto progressSteps.*: code label orderIndex
BoStructDto questionnaireDto: code isColumn label orderIndex
BoStructDto questionnaires.*: newId questionnaireDto
BoStructDto signatures.*: code fieldCodes gridPosition label massFieldCodes massPrintFormCodes newId printFormCodes signingPhoneCode tabCode type
BoStructDto tabCode|tabCodePath: tabCode tabGroupCode
BoStructDto timelineTemplates.*: columns
CompanyGlobalMethodsStructDto (top): @class scriptDefIds
CompanyMetadataStructDto (top): @class departmentBoId personBoId personGroupBoId
CompanySettingsStructDto (top): @class kind payloadJson
ExportStructFileDto (top): @class content fileId mimeType name
ExportStructInstanceDto (top): @class boCode compositeId fieldMap kind sources
ExportStructInstanceDto accessRightsInstanceSource: accessSetType accessSourceType boCode fieldCode tabCode
ExportStructInstanceDto defaultValueInstanceSource: boCode fieldCode
ExportStructInstanceDto fieldMap.*: isUnique kind orderIndex showTable storedValue type
ExportStructInstanceDto scriptInstanceSource: boCode fieldCode isWork runWay
ExportStructInstanceDto settingsInstanceSource: settingsKind
ExportStructInstanceDto sources: accessRightsInstanceSource defaultValueInstanceSource scriptInstanceSource settingsInstanceSource sourceType
MenuItemStructDto (top): @class accessGroup boCode boName boPages bracketFilter chosenAccessRight iconName isPanel menuItemCode menuItemName menuItemType needCountMenuItem needHideInMobApp orderIndex parentMenuItemCode
MenuItemStructDto accessGroup: add all archive create delete denyAll duplicate edit export view
MenuItemStructDto add|all|archive|create|delete|duplicate|edit|export|view: denyAll fromFields orgUnitIds participants
MenuItemStructDto boPages: calendarIndex groupingIndex isCalendarEnabled isGroupingEnabled isKanbanEnabled isListEnabled isMapEnabled isTimelineEnabled kanbanFieldCode kanbanIndex listIndex mapIndex timelineFieldCode timelineIndex
MenuItemStructDto bracketFilter: boCode brackets type
MenuItemStructDto brackets.*: connectionType dynamicFilters nativeFilters notType order parentTreeIds
MenuItemStructDto nativeFilters.*: isCurrentUser isEmptyValue orgUnitIds type
ReportGroupStructDto (top): @class groupKey isGeneral name nameEng nameKaz nameQaz
ScriptDefStructDto (top): @class blocks compositeId expressions
ScriptDefStructDto args.*: exprId name order
ScriptDefStructDto blocks.*: @class bodyBlockId branches downBlockId elementVarName exitType ifExprId leftExprId methodName params returnExprId returnType rightExprId srcExprId targetArrowId thenBlockId valueExprId varName x y
ScriptDefStructDto branches.*: blockId exprId hasExpr order
ScriptDefStructDto expressions.*: @class actId argExprIds args boCode canWriteValue constType enumBaseType enumValue exprValueType fieldCode funcName isTextMultiline latitude leftExprId longitude methodArgs more objectDescriptor opType optionCode optionInstanceId optionSource rightExprId useArgNames value valueTypeStruct varBlockId
ScriptDefStructDto more.*: exprId opType order
ScriptDefStructDto params.*: name order type
ScriptDefStructDto returnType|type|valueTypeStruct: baseType boCode boCodeToId enumNativeName fieldCode fieldCodeToId isArray type
```

> **Reading in chunks? You are NOT done.** The cookbook core runs on to «0.11 Building the zip»
> (≈ 700 more lines): the field template right below, links 0.5a, dictionary 0.5b, kanban 0.5c, menu 0.5d,
> ids 0.7, layout 0.8a, hard rules 0.9, self-check
> 0.10. Call the reader again with the next offset before you ask, plan or write anything.

### 0.5 The field template — one copy per field

Paste this once per field inside `dynamicFields`. **Only the `←` lines change**; the long boolean
block is the exact set a stand-built field carries and is copied as is.

**The `←` notes in the blocks below are annotations, NOT part of the file.** Strip each `←` and
everything after it on that line — the shipped line must be pure minified JSON.

```text
{
  "code": "name",                          ← the field code (0.6a: English lower snake_case); must equal the key in dynamicFields
  "newId": "qmEhH4GnZvawC3R4",             ← id of the field — MINT YOUR OWN (0.7), unique inside the archive
  "archetype": "DYNAMIC",
  "kind": "GENERAL",
  "boRefStruct": {"fieldRefs": {}},
  "label": {"rus": "Наименование"},        ← the label the user sees (no leading spaces)
  "staticValue": {},
  "isUnique": false,                       ← «Уникальное»
  "isRequired": false,                     ← «Обязательное»
  "isAppendable": false,
  "isRequiredAll": false,
  "isReadonly": false,
  "isClickable": true,
  "isSelectOnly": false,
  "isSeparated": false,
  "needAddToParticipants": false,
  "needShowToCalendar": true,
  "dateOnlyFuture": false,
  "dateOnlyPast": false,
  "needTrackStatus": false,
  "tableColToShow": false,                 ← true only on a registry column: the name + at most 5 key values (below)
  "isHistoryTracking": false,
  "isKindAddForSelect": false,
  "titleToShow": false,
  "questionnaireIsMultiple": false,
  "isProgressBarSticky": false,
  "hideLabel": false,
  "chosenAccessRight": false,
  "unacceptableValue": false,
  "isSystem": false,
  "isCodeReadonly": false,
  "needLoadFromInTables": false,
  "useAsKeyInMigration": false,
  "needUploadToOutTable": false,
  "needChangeParentBoByLinkedBo": true,
  "needFreezeWhenScroll": false,
  "needMarkNew": false,
  "textCase": "NONE",
  "inMigrationTimezoneMinutes": 0,
  "type": "INPUT_TEXT",                    ← the field type, table below
  "groupingInfo": {},
  "fieldTabs": {},
  "tableColOrderIndex": 0,                 ← the field's POSITION: 0 for the 1st field, 1 for the 2nd, 2 for the 3rd … — NOT 0 on every field
  "gridPosition": {"x": 0, "y": 0, "cols": 15, "rows": 3},   ← layout, rules 0.8 and 0.8a (3 = a one-line input)
  "removeType": "STRIKETHROUGH",
  "gantTableLocations": {},
  "boFieldCodes": [],
  "linkedCoSettings": {},
  "questionnaires": {},
  "progressSteps": {},
  "params": {}
}
```

**`tableColOrderIndex` is a counter, not a constant.** The literal `0` in the template belongs to the
FIRST field only: the second field carries `1`, the third `2`, and so on, in the order the entries sit in
`dynamicFields` — that order is the registry's column order. Leaving `0` on every field leaves the column
order undefined. The counter runs over **every entry of `dynamicFields`, with no exceptions**; the things
that do not carry the key and do not advance it live in OTHER maps — the system fields of 0.12
(`nativeFields`) and the six widget maps of 0.13.

**«Widget» in this document means ONLY a member of the six maps of 0.13** — `SIGNATURE`, `BUTTON`,
`IFRAME`, `CAPTCHA`, `CURRENT_DATE`, `CURRENT_USER`. The palette's «Виджеты» section is a different
thing and is not a guide to the archive: `TAB_GROUP` and `PROGRESS_BAR` stand there, and they are
ORDINARY `dynamicFields` entries. So `STATIC_TEXT`, `TAB_GROUP`, `PROGRESS_BAR`, `QUESTIONNAIRE`,
`FILE_UPLOAD`, `CHECKLIST`, `GEO_POINT` all sit in `dynamicFields`, all carry the full template of this
section, and all take their turn in the `tableColOrderIndex` counter. Anything in `dynamicFields`
without the key is rule 6 of 0.9 — the key is not optional for «non-input» fields.

**To make a field required or unique, write `true` in `isRequired` / `isUnique`. To turn something off,
write `false` — never delete the key** (§8: a dropped key keeps the stand's old value).
`isRequired` and `isReadonly` must never both be `true` — such a record cannot be saved (the constructor
greys the second checkbox out as soon as the first is ticked). Both flags survive an import unchanged
`[C]` and behave on the stand exactly as a constructor-built flag: an empty required field is
refused with «Обязательные поля не заполнены», a duplicate unique one with «Продублировано уникальное
поле». A UI-built BO ALSO carries `tableColToShow: true` on every required/unique field (the constructor
sets it automatically) — copy that if the archive should reproduce a stand-built registry.

**Which fields are registry columns — the default.** `tableColToShow: true` on the fields a user scans the
list by: the name / title / ФИО field (a string — that is fine), plus **at most 5** key values (status, date,
amount, the main reference) — **6 columns at most**; a 13-column registry cuts every header to «Мар…», «К…».
The template above carries `false`: switch it on per field, never copy `true` onto every field. Put the name field FIRST in `dynamicFields`, so it gets `tableColOrderIndex`
0 and `y: 0`. The counter follows the ORDER OF ENTRIES, the form follows `y` — they are independent: a
`PROGRESS_BAR`, heading or `TAB_GROUP` on top of the form takes `y: 0` and the name field moves down, yet it
still stands AFTER the name field in `dynamicFields` and takes the next counter value. Long texts (`TEXTAREA`), headings, files, tabs and checklists are `false`.
A BO with **no** registry column at all answers «У Вас недостаточно прав на поля, которые выведены в реестр»
instead of its rows `[C]` — keep at least one.
A `DROPDOWN_SINGLE` additionally needs `fieldOptionsStruct` (§5) — a dictionary by CODE, or a local list.

**The documented exceptions to «never drop a key»: the composite, and `PROCESS_STATUS` (0.18).** A `BO_COMPOSITE` has no form, so
its fields carry no `gridPosition`, no `tableColOrderIndex` and no `removeType` (0.17, §5b) — an archive
built without exactly those three imports `[C]`. Nowhere else may a key of this template be
absent.

Types you may put in `"type"` — this is the WHOLE palette of «Элементы страницы», 23 types `[C]`. Four more types exist and are reached
differently: `BO` / `CO` (dragged out of «Вложенные объекты»), `TAB_GROUP` / `PROGRESS_BAR` (they sit in
the «Виджеты» section of the palette but are ordinary `dynamicFields` entries).

| UI «Тип поля» | `type` | extra keys in the archive |
|---|---|---|
| Текстовое поле | `INPUT_TEXT` | — |
| Текстовый блок | `TEXTAREA` | — (the value may be HTML, below) |
| Текст (заголовок секции, статический HTML) | `STATIC_TEXT` | `staticValue` |
| Число | `INPUT_NUMBER` | — |
| Чекбокс | `CHECKBOX` | — |
| Дата | `DATE` | — |
| Дата и время | `FULL_DATE` | — |
| Время | `TIME` | — |
| Период / Период со временем | `PERIOD` / `PERIOD_TIME` | — |
| Год / Год и месяц | `YEAR` / `YEAR_AND_MONTH` | — |
| Выпадающий список | `DROPDOWN_SINGLE` | `fieldOptionsStruct` (§5) |
| Единичный выбор | `RADIO_BUTTON_GROUP` | `fieldOptionsStruct` — the LOCAL shape only (a dictionary is lost on import, §3 «Единичный выбор») |
| Чек лист | `CHECKLIST` | **`defaultValue`** = the items as a JSON string, + `isAppendable: true` (below) |
| Опросник | `QUESTIONNAIRE` | `questionnaires` |
| Прогресс-бар | `PROGRESS_BAR` | `progressSteps` |
| Вкладки | `TAB_GROUP` | `fieldTabs` |
| Карта | `GEO_POINT` | — |
| Ссылка | `LINK` | — |
| Загрузка файла | `FILE_UPLOAD` | `params.viewType` SINGLE/MULTIPLE/TILE + `params.contentType` ALL/FOR_CAMERA (also IMAGE/DOCUMENT; mobile app only, below); **a field for photos (фото, снимки, photo) → `params.viewType: "TILE"`** — MULTIPLE shows only «Прикрепите файл», no pictures (0.19) |
| Email / Телефон | `INPUT_EMAIL` / `INPUT_PHONE` | — |
| Мультиязычное текстовое поле | `INPUT_TEXT_LANG` | — |
| Мультиязычный текстовый блок | `TEXTAREA_LANG` | — (the value may be HTML, below) |
| Вложенный объект / Пользователь | `BO` | `oldRefBoId` + `boRefStruct.boInfo` |
| Составной объект | `CO` | `oldRefBoId` + `boRefStruct.boInfo` with `boCategory: "BO_COMPOSITE"` |

**Field type by meaning — unasked.** A value that is a date, a time, a month, a year, a range or a quantity
goes into a field of that type, never into `INPUT_TEXT` / `TEXTAREA`, and a day, a moment, a month or a year
never into `INPUT_NUMBER` («Год» 2026 as a number has no picker and is not compared by its unit) — also when
a script searches, compares or groups by it: the typed field does all of that (below). A duration is a
quantity: «Срок, дней», «Время в пути, ч» are `INPUT_NUMBER`.

| the value | `type` |
|---|---|
| a day — «Дата», «Срок», «День» | `DATE` |
| a moment, day and time — «Создано в», «Напомнить в» | `FULL_DATE` |
| a time of day | `TIME` |
| a month — «Месяц», «За месяц» | `YEAR_AND_MONTH` |
| a year | `YEAR` |
| a range a user sees | `PERIOD` / `PERIOD_TIME` |
| a range a script searches by | two `DATE` / `FULL_DATE` fields, start and end — a `PERIOD*` has no filter (§12a «Searching records — filters») |
| a count, an amount, hours, a percent | `INPUT_NUMBER`, one field per unit — no «4 ч = 0.5 дн» text |

- **A month or a year field holds an instant inside its month or year, not the 1st** `[C]`: a pick on the
  card keeps today's day and the current time, a script stores the instant it writes, an xlsx the 1st at
  00:00. So it is compared by its unit, never as an instant or a text: a filter on a `DATE` /
  `YEAR_AND_MONTH` / `YEAR` field compares by day / month / year — `ExactEquality` with any day of
  October finds every October record `[C]`; in a loop `F-extractYear-K-FIX-T-Date` /
  `F-extractMonth-K-FIX-T-Date` or `F-equals-K-FIX-T-Date` with unit `MONTHS` `[C]`.
- No format hint in a label («Месяц (ГГГГ-ММ)»): the picker shows the format.
- A text key built from typed values (a sort key «группа · дата») only where a limit of the typed field
  leaves no other way; it is a system field on the hidden «Системные» tab (0.8a step 1).

The types that need extra keys — every shape `[C]`:

- `STATIC_TEXT` — the HTML of the heading goes into `"staticValue": {"rus": "<div style=\"font-size:18px;font-weight:700;color:#1f2d3d;border-bottom:1px solid #d9dee5;padding-bottom:6px\">…</div>"}` (a bare `<h3><b>` renders as a small bold label `[C]`; no `transform` / `text-transform` and no DOM event name in it — §4 «Sections»), with
  `"hideLabel": true`, `"tableColToShow": false` and the cell `{"x":0,"y":<y>,"cols":15,"rows":3}` — a
  one-line group heading (0.8a). A heading text **must not repeat any field label of the same BO** — that
  breaks Excel import.
- `TEXTAREA` / `TEXTAREA_LANG` — **choose the editor toolbar by meaning, unasked**: `params.buttonTypes` is
  the JSON TEXT of an array of buttons (§3 «Per-type settings»). A comment, a note, a reason, an address,
  a complaint → `"params": {"buttonTypes": "[]"}` — no buttons at all (a thin empty strip stays) `[C]`. A
  description a user may format → `"[\"bold\",\"italic\",\"ul\",\"ol\"]"`. No key (the default ten,
  with tables, links and pictures) only for rich content — a letter, an article, an instruction.
- `BO` (nested object / reference) — add `"oldRefBoId": "<the target BO's id ON THE STAND>"`,
  `"viewType": "TABLE"` (or `SINGLE`, 3 rows — 0.8), `"isHeightDynamic": true`, and
  `"boRefStruct": {"boInfo": {"code": "<target code>", "name": "<target name>", "boCategory": "BO"}, "fieldRefs": {}}`.
  The target must already exist on the stand and **its id and code must be read off the stand**, never
  guessed — unless this same archive creates it, in which case its `oldId` IS the id (0.2a), or it is the
  built-in `Person`, which needs `"oldRefBoId": ""` and `boInfo.code: "Person"` only (§6 «Person reference»).
- `CO` — the same, with `"boCategory": "BO_COMPOSITE"` and the composite's id (which itself often starts
  with «@», e.g. `@feclOAWUnwXFQ8c` — parse such a spec from the right).
- `DROPDOWN_SINGLE`, `RADIO_BUTTON_GROUP` — one extra key, `fieldOptionsStruct`, in exactly one of the
  two shapes below — a `RADIO_BUTTON_GROUP` only the first, the local list. Copy the literal.

  A LOCAL list («Задать вручную») — **`options` is an OBJECT keyed by the option's own code, never an
  ARRAY**, and every entry wraps its payload in `fieldOption`:

  ```text
  "fieldOptionsStruct": {"optionSource": "FROM_FIELD", "dictionaryOptionSetting": {}, "options": {
     "new":         {"fieldOption": {"code": "new",         "label": "Новый",    "orderIndex": 0,     "color": null, "hiddenInKanban": false}, "newOptionId": "<16 chars>"},
     "in_progress": {"fieldOption": {"code": "in_progress", "label": "В работе", "orderIndex": 10000, "color": null, "hiddenInKanban": false}, "newOptionId": "<16 chars>"}}}
  ```

  The map key repeats `fieldOption.code`, the code follows 0.6a (English lower snake_case), and
  **`fieldOption.label` is a PLAIN STRING** — not `{"rus": …}`, the one label in the whole file that is
  not a language map. `orderIndex` steps 0, 10000, 20000…; `newOptionId` is a fresh id by 0.7.
  **`newOptionId` becomes the option's id on the stand**, so an option chosen in advance — the field's
  `defaultValue` — is written as that `newOptionId`: `"defaultValue": "<the newOptionId of «В работе»>"`.
  Not the code, not an id copied from a stand export — both are stored as they are and point at nothing
  (§3 «Единичный выбор»).

  A DICTIONARY — named BY CODE, so it needs no stand id; this is the one cross-object reference 0.2a
  does not block:

  ```text
  "fieldOptionsStruct": {"optionSource": "FROM_BO", "options": {}, "dictionaryOptionSetting": {},
     "dictionaryBoInfo": {"code": "Dolzh", "name": "Должность", "boCategory": "BO_DICTIONARY"}}
  ```

  `options` stays EMPTY here — the rows live in the dictionary and the form reads them at runtime.
- `TAB_GROUP` — its own code is `tabs` (`tabs_*` when the BO has several, 0.6a); `"fieldTabs"` keyed by the tab code (`tab_*`):
  `{"tab_main": {"label":{"rus":"Общее"},"orderIndex":0,"chosenAccessRight":false,"isRight":false,"isDefault":true,"code":"tab_main","newId":"<16 chars>"}}`
  `isDefault: true` on exactly one tab — the tab a record opens on (none → the first) `[C]`; an import moves it on a
  group already on the stand too `[C]`, which the constructor cannot do (`MYBPM-UI-API.md` §5b «Tabs»).
  Fields on a tab carry `tabCodePath: {tabGroupCode, tabCode}` — both CODES. **A widget on a tab (an entry of
  any of the six maps of 0.13) carries the same object under the key `tabCode` instead** `[C]`: the import puts
  it on that tab and the export writes it back the same way, and its `gridPosition.y` counts from the top of
  the tab like a field's. `tabCodePath` on a widget is silently IGNORED `[C]` — the widget lands outside the
  tabs at its `y` in the form's stack, overlapping whatever sits there. **A TAB_GROUP must have a
  code** `[C]`: a group created over the API without a label gets code `""`, and a stand
  export then DROPS the group itself and its tab rules, writing the group's id into its fields'
  `tabGroupCode` (the archive cannot be imported back). Give the group a code before exporting
  with `save-business-field-code` (§8 «After the import — the stand-side calls»). Per-tab locks → §7.

Cell heights the constructor itself assigns: 3 rows for a one-line input, 4 for other plain fields, **6** for
`BO` / `CO` / `LINK` / `FILE_UPLOAD` / `CHECKLIST` / `RADIO_BUTTON_GROUP` / `PROGRESS_BAR`, **8** for
`STATIC_TEXT` / `QUESTIONNAIRE` / `TAB_GROUP` / `GEO_POINT`. These are defaults, not targets — write the
`rows` of the table «Cell of each type» (0.8).

> **Your first read most likely ended near here — the core is only half read.** Still ahead, and every
> system needs them: links 0.5a (right below), dictionary 0.5b, kanban 0.5c, **menu 0.5d**, ids 0.7, layout
> 0.8a, hard rules 0.9, self-check 0.10, zip 0.11. Call the reader again NOW with `offset` = the line after
> the last one you got and `limit` 400 (a larger limit may be refused as too big), and repeat until «0.11
> Building the zip» has scrolled past. Do not ask, plan or write before that.

### 0.5a A link between two BOs — the `SINGLE`↔`TABLE` pair

Header–lines, parent–child and stage chains (0.2c steps 1–3) are ONE pattern: two `BO` fields, one on each
BO, naming each other. Both are the full template of 0.5 with these keys changed — the keys `[C]`, the pair
printed whole `[I]`. Example: `Work_order` (header, `oldId` `<WO>`) and `Order_work` (its lines, `oldId`
`<OW>`), both in this archive:

```text
on Work_order, in dynamicFields:                       ← the header's TABLE of its lines
"works": { …template 0.5…,
  "code": "works", "label": {"rus": "Работы"}, "type": "BO",
  "oldRefBoId": "<OW>",                                 ← the LINE BO's oldId (minted by you, 0.7)
  "viewType": "TABLE", "isHeightDynamic": true,
  "isKindAddForSelect": true,                           ← «Добавить» creates a new line; false = pick an existing record
  "tableColToShow": false,
  "boRefStruct": {"boInfo": {"code": "Order_work", "name": "Работы заказа", "boCategory": "BO"},
                  "fieldRefs": {"work": {"toShow": true, "orderIndex": 0},
                                "price": {"toShow": true, "orderIndex": 1}},   ← columns: codes of Order_work fields
                  "linkedFieldCode": "work_order"},     ← the code of the back field on Order_work
  "gridPosition": {"x": 0, "y": <y>, "cols": 15, "rows": 6} }

on Order_work, in dynamicFields:                       ← the line's SINGLE back to its header
"work_order": { …template 0.5…,
  "code": "work_order", "label": {"rus": "Заказ-наряд"}, "type": "BO",
  "oldRefBoId": "<WO>",                                 ← the HEADER's oldId
  "viewType": "SINGLE", "isHeightDynamic": true,
  "tableColToShow": true,
  "boRefStruct": {"boInfo": {"code": "Work_order", "name": "Заказ-наряд", "boCategory": "BO"},
                  "fieldRefs": {"number": {"toShow": true, "orderIndex": 0}},  ← what the chip shows: a Work_order field
                  "linkedFieldCode": "works"},          ← the code of the TABLE on Work_order
  "gridPosition": {"x": 0, "y": <y>, "cols": 15, "rows": 3} }   ← a SINGLE is one line: 3 rows; it may share a row (0.8)
```

- **Every `BO` field carries all three**: `oldRefBoId` (the target), `boRefStruct.boInfo` (the target's
  code, name, category) and at least one `fieldRefs` entry with `toShow: true`. A helper that writes
  `"boRefStruct": {"fieldRefs": {}}` for every reference ships references that point at nothing or render empty.
- **`linkedFieldCode` sits INSIDE `boRefStruct`**, never at the top level, and each end names the OTHER
  end's field code — a field that EXISTS on the other BO and names this one back. `Automobile.history`
  `TABLE` with `linkedFieldCode: "automobile"` needs a field `automobile` on `Work_order` whose own
  `linkedFieldCode` is `"history"`. One back field serves only one field.
- `fieldRefs` keys are field CODES of the TARGET BO; at least one `toShow: true` (0.9 rule 15) — without it
  the reference renders empty.
- **Columns by meaning, unasked.** A `TABLE` shows **2–5** columns, `orderIndex` 0, 1, 2 …: what the line
  is (работа, запчасть, автомобиль), then the values a user checks at a glance — количество, цена, сумма,
  дата, статус. A table of one column is a defect. A column's `tableWidth` is a PERCENT of the table: set
  none, or keep the sum of the shown columns under 100 — at 100 the columns without one squeeze (§«Field flags»). A `SINGLE` chip shows the name, plus one field that
  tells two records apart (номер, дата, госномер) when the name alone does not.
- **Line order**: for a pair that points both ways the order does not matter `[C]` — so mint ALL BO `oldId`s
  from their seeds (0.7) before building any field, and fill both ends from those ids. A builder that
  records ids only as it emits lines writes the header's `TABLE` before its line BO exists → `oldRefBoId: ""`.
- A one-way reference (a lookup with no back list: a record → its dictionary-like catalogue entry) is the
  `SINGLE` field alone, without `linkedFieldCode`.
- A target that is NOT in this archive (it already exists on the stand) needs its stand id and code — 0.2a.
  Settings beyond these (`removeType`, `copyFromFieldCode`, filters): §3 «Reference fields».

### 0.5b A dictionary — `BO_DICTIONARY`

A dictionary is the same two lines of 0.3 + 0.4 with `"category": "BO_DICTIONARY"`, `"gridLayoutPosition":
{"x": 4, "y": 0, "w": 8, "h": 11, "id": "0"}` (the window of a row's card, sized like any form by 0.8a step 7: the
two system fields below are 6 rows, so `h` 11 — every extra field row adds its rows; with `null` a two-field
card opens at 90 % × 90 % of the screen `[C]`), `"dictionaryFields": ["CODE","LABEL"]` and these two REQUIRED system fields as the first entries of
`dynamicFields` (0.9 rule 18 — the importer does not add them and a dictionary without them is broken).
A dropdown on another BO points at it BY CODE (0.5, the `FROM_BO` shape). Its values travel as row lines —
«The values» below.

**`dictionaryFields` is a key of EVERY BO, not a dictionary-only key.** The template of 0.4 already
carries `"dictionaryFields": []` and it stays there on a plain BO, a panel, a composite and a process.
The row above CHANGES its value, it does not ADD the key — deleting it from a non-dictionary is rule 6
of 0.9 all over again: import merges, a missing key keeps whatever the stand already had.

**`dictionaryFields` is the literal `["CODE","LABEL"]`, in capitals** — it is an enum, not a list of
field codes. The two system fields it refers to have the LOWERCASE codes `code` and `label`. Both
spellings appear, and they are not interchangeable: capitals in `dictionaryFields`, lowercase as the keys
of `dynamicFields`.

A dictionary's two system fields — the template of 0.5 with these values, at `y: 0` and `y: 3`,
`cols: 15`, `rows: 3`, `tableColOrderIndex` 0 and 1, `isSystem: true`:

- `code`: `"type": "INPUT_TEXT"`, `"isUnique": true`, `"isRequired": true`,
  `"label": {"rus":"Код","kaz":"Код","qaz":"Kod","eng":"Code"}`
- `label`: `"type": "INPUT_TEXT_LANG"`, `"isRequired": true`,
  `"label": {"rus":"Значение","kaz":"Мәні","qaz":"Mani","eng":"Value"}`

Dictionary row codes are **case-sensitive** (`MRP` ≠ `mrp`).

**The values — one `ExportStructInstanceDto` line per row** `[C]`. Ship every value the spec names or
implies (0.2c step 5); a dictionary without row lines opens every dropdown on it empty. Copy the line,
change the `←` values, one line per row, minified to ONE line (0.9 rule 3), placed right AFTER the
dictionary's BO line:

```text
{"@class":"kz.greetgo.mybpm.reg.structure.model.dto.ExportStructInstanceDto",
 "compositeId":"<D>-<R>",                       ← <D> = the dictionary's oldId, <R> = the row id (0.7, seed = salt + dictionary code + row code)
 "boCode":"Car_brand",                          ← the dictionary's code
 "kind":"GENERAL",
 "fieldMap":{
   "code":{"type":"INPUT_TEXT","storedValue":"toyota","isUnique":true,"showTable":true,"orderIndex":2147483647,"kind":"GENERAL"},      ← the row code (0.6a)
   "label":{"type":"INPUT_TEXT_LANG","storedValue":"{\"RUS\":\"Toyota\"}","isUnique":false,"showTable":true,"orderIndex":2147483647,"kind":"GENERAL"}}}   ← the text the dropdown shows: a JSON STRING, key RUS in capitals
```

- The stand keeps `<R>` as the record id `[C]`, the registry shows `code` and `label` as sent, and every
  `FROM_BO` dropdown on the dictionary lists the row at once. A rollback of the import deletes the rows `[C]`.
- `sources` is not needed — a row line with no `sources` key, with `[]` and with a `DEFAULT_VALUE` source all
  land the same `[C]`. Count every row line in `objectCount`.
- `label.storedValue` is the language map as a JSON TEXT (`"{\"RUS\":\"…\"}"`), not an object; `code.storedValue`
  a plain string. An extra field of the dictionary goes into `fieldMap` under its code with its own `type` `[I]`.
- **The dropdown does not keep the file order** `[C]` — the rows come out in the stand's own order; there is
  no known key that sets it `[U]`.
- **A dropdown default on a dictionary row does not work** `[C]`: `"defaultValue": "<R>"` on a `FROM_BO`
  field is stored, but the create form does not preselect it. Do not ship one; a field that needs a preset
  value gets it from a hook (§5d) or is a local list with its `defaultValue` (0.5).
- Rows only for a dictionary THIS archive creates. The values of a dictionary already on the stand are
  records — the xlsx of Part III.


### 0.5c Kanban card template — one per dropdown

**Every `DROPDOWN_SINGLE` of a BO gets an entry in that BO's `kanbanCardTemplates`, even when nobody asked
for a kanban** `[C]` (0.9 rule 16): without it the BO's kanban, map and kanban editor die with
«cardTemplate is null» once a record exists. The outer key is the dropdown's code (its options become the
columns), the inner keys are the fields shown on the card:

```text
"kanbanCardTemplates": {
  "Status": {                          ← CODE of the DROPDOWN whose options become the columns
    "kanbanFields": {
      "Naimenovanie": {"cardOrderIndex": 0, "locationType": "HEADER",  "archetype": "DYNAMIC"},
      "Ispolnitel":   {"cardOrderIndex": 0, "locationType": "CONTENT", "archetype": "DYNAMIC"},
      "CREATED_BY":   {"cardOrderIndex": 1, "locationType": "CONTENT", "archetype": "NATIVE"},
      "Kommentariyi": {"cardOrderIndex": 0, "locationType": "FOOTER",  "archetype": "DYNAMIC"}
    }
  }
}
```

- The outer key is the code of a `DROPDOWN_SINGLE` field of THIS BO; one entry per such field, so a BO with
  several dropdowns carries several. Never a text, number or `BO` field — and a BO with no dropdown keeps
  `"kanbanCardTemplates": {}`.
- **A template is not a board.** It only keeps the BO drawable; it switches no kanban on anywhere. Whether a
  menu item shows a board is decided by 0.5d «Kanban only by `status`» — a template for a client type or a
  category is written, a menu kanban by it is not.
- **Only an archive BO depends on this key**: a dropdown added by the stand's portion save (the constructor's own
  call) to a BO whose other fields are already saved gets a default card from the server (header = the first field), one
  saved together with the other fields gets an empty card, a dropdown that arrives in an archive gets nothing but
  what the line carries `[C]`.
- A constructor-made BO exports `kanbanCardTemplates.<dropdown code> = {kanbanFields:{}}` — an empty card; fill
  `kanbanFields` in that line and re-import the one-BO archive: the BO is updated in place (same id, records kept) `[C]`.
- The inner key is the CODE of the field shown on the card — a key of `dynamicFields` with
  `archetype: "DYNAMIC"`, or a key of `nativeFields` (the native type itself) with `archetype: "NATIVE"`.
  Ids never appear here, exactly like everywhere else in a `BoStructDto`.
- `locationType` is `HEADER` | `CONTENT` | `FOOTER`; `cardOrderIndex` orders the fields inside one
  location and is a plain int.
- **Card fields every viewer sees as placed** `[C]`: a field of a tab whose VIEW is «никому» (the hidden
  «Системные» tab, 0.8a step 6) — or of a tab group lying on it — is dropped from the card for every non-admin;
  a tab limited to some users shows it only to them. A `CO` field draws another value of the chosen record, not
  its name. Put on the card fields of open tabs, a `BO` field instead of a `CO`; the form lint (0.10) flags both.
- **Column colours live on the dropdown, not here**: each option's `fieldOption.color` (0.5) — a CSS colour
  name in any case (`RED`, `green`) or hex (`#0048ff`, `#0f0`) `[C]` — colours that column's title and bar;
  `null` = black title, default blue bar. Give statuses colours when the spec names them or implies them
  (new = blue, done = green, cancelled = grey `#9e9e9e`); avoid light ones (`YELLOW`), they are unreadable on white.
- `tools/make-probe-archive.bun.ts --kanban "Статус:HEADER=Наименование;CONTENT=Исполнитель,CREATED_BY;FOOTER=Комментарий"`
  writes exactly this.

The smallest valid template is one `HEADER` field — the BO's name field. Where the board is shown (the
BO's own registry offers it by itself; a menu item needs `kanbanFieldCode`, 0.5d) and the rest: 0.14.

### 0.5d Sidebar menu lines — `MenuItemStructDto`

Lines AFTER the BO lines. A menu item is NAVIGATION: a row in the sidebar that opens a BO's records, or a
folder (`GROUP`) holding such rows. One line per item; a group and the items inside it are separate lines.
**Everything is referenced BY CODE** — the parent group, the BO, the kanban field — and a menu line has
**no id at all**. Copy the templates literally and change only the values marked `←`. (`@class` is
`…model.dto.MenuItemStructDto` — there is no «Sidebar» class, and `menuItemType` is `BO` or `GROUP`.)

**An item that opens a BO** — the list view only, at the root of the sidebar `[C]`:

```json
{"@class":"kz.greetgo.mybpm.reg.structure.model.dto.MenuItemStructDto",
 "menuItemCode":"Requests",                  ← your code, latin, unique among MENU codes
 "menuItemName":"Заявки",                        ← the text in the sidebar
 "boCode":"Request",                             ← the BO's `code`
 "boName":"Заявки",                              ← the BO's `name.rus`
 "iconName":"phosphor:clipboard-text",          ← an icon BY MEANING, 0.5d «Icons by meaning»
 "orderIndex":950000,                            ← position among its siblings
 "boPages":{"isKanbanEnabled":false,"kanbanIndex":0,
            "isCalendarEnabled":false,"calendarIndex":0,"isTimelineEnabled":false,"timelineIndex":0,
            "isListEnabled":true,"listIndex":1,
            "isMapEnabled":false,"mapIndex":0,"isGroupingEnabled":false,"groupingIndex":0},
 "chosenAccessRight":false,"needCountMenuItem":false,"isPanel":false,"needHideInMobApp":false,
 "bracketFilter":{"boCode":"Request","type":"MENU_ITEM","brackets":{}},
 "menuItemType":"BO"}
```

(This list-only shape is what the stand EXPORTS for such an item, and it IMPORTS as is `[C]`.)

**A group** (a folder in the sidebar) — in a system build of more than ~5 items, one per theme (0.2b step 4); otherwise when the user wants the items grouped:

```json
{"@class":"kz.greetgo.mybpm.reg.structure.model.dto.MenuItemStructDto",
 "menuItemCode":"Probe_menu",            ← your code
 "menuItemName":"Проба меню",          ← the text in the sidebar
 "iconName":"phosphor:folder",        ← an icon BY MEANING, 0.5d «Icons by meaning»
 "orderIndex":950000,
 "chosenAccessRight":false,"needCountMenuItem":false,"isPanel":false,"needHideInMobApp":false,
 "menuItemType":"GROUP"}
```

To put a BO item inside the group, add `"parentMenuItemCode":"<the GROUP's menuItemCode>"` to the item
(right after `menuItemName`); without the key the item is a root.

**`boPages` = the views of the item**: all twelve keys always written; `*Index` = the tab position,
1-based, over the ENABLED views only. The kanban variant (kanban first tab, list second) `[C]`:

```text
"boPages":{"isKanbanEnabled":true,"kanbanIndex":1,
           "isCalendarEnabled":false,"calendarIndex":0,"isTimelineEnabled":false,"timelineIndex":0,
           "isListEnabled":true,"listIndex":2,
           "isMapEnabled":false,"mapIndex":0,"isGroupingEnabled":false,"groupingIndex":0,
           "kanbanFieldCode":"status"}          ← code of a DROPDOWN of that BO = the columns
```

Rules `[C]`:

- **A `GROUP` line carries NO `boPages`, NO `bracketFilter`, NO `boCode` / `boName`.** A `BO` line carries
  both `boPages` and `bracketFilter`; `bracketFilter.boCode` repeats `boCode`, `brackets: {}` = every record.
- `kanbanFieldCode` appears ONLY when the kanban is on; it is a `DROPDOWN_SINGLE` of that BO AND a key of
  its `kanbanCardTemplates` (0.5c). **A BO with a `status` dropdown opens its kanban by `status`** — another
  dropdown (a service type, a category) only on a SECOND item of the same BO beside the status one.
- **Kanban only by `status`.** Unasked, a menu item switches a kanban on ONLY by `status` — the lifecycle field
  of 0.2c step 6, the stages a record moves through. Most dropdowns are no such path: a client type, a
  category, a source, a priority, a city, a payment method — a record is CLASSIFIED by them, it does not move
  along them. Their BO's item keeps `isKanbanEnabled: false` (the list only), and a BO with no `status` gets no
  kanban on its item at all. A board by such a dropdown only when the user asked for a board by THAT field:
  on a second item beside the `status` one, or on the BO's only item when the BO has no `status`. Its card
  template (0.5c) exists either way and is never the reason.
- `boCode` names a BO of THIS archive, or a BO already on the stand (a stand code — ask, 0.2a). The same for
  `parentMenuItemCode`: a `GROUP` line of this archive, or a group code given by the user — never guessed.
- Put the `GROUP` line BEFORE its children. `orderIndex`: the built-in roots «Бизнес» … «Аналитика» hold
  30000–60000 — put your roots after them (100000, 200000 …), children count inside their parent (10000, 20000 …).
- `iconName`: **every line gets an icon BY MEANING, without being asked** — each group by ITS OWN theme
  (Клиенты и авто → `phosphor:address-book`, Работы → `phosphor:briefcase`, Склад → `phosphor:archive`), never the one icon
  of the whole system on every group; each item by what its records are (клиенты → `phosphor:users`,
  заказ-наряды → `phosphor:wrench`, оплаты → `phosphor:money`); each dictionary by what it LISTS (марки →
  `phosphor:car`, посты/боксы → `phosphor:buildings`, виды топлива → `phosphor:gas-pump`, причины отказа →
  `phosphor:warning`, единицы → `phosphor:ruler`), `phosphor:book` only when nothing in the table fits.
  **Two `GROUP` lines never share an icon, a `GROUP` never takes the icon of one of its own items, and three or
  more siblings with one icon is a defect** (the lint of 0.10 reports all three, and checks every name against
  0.16 when it is given this document). Take the name from the table below (or from 0.16) WITH its prefix; never compose
  one from memory — the importer accepts any string and the sidebar shows an EMPTY place for a wrong one.
  Two items of one group should differ. In the report list «item → icon» so the user can change them. The
  generic defaults `bo-g-draggable` (group), `man-with-company` (BO), `bo-d-draggable` (dictionary) only
  when the user asked for no icons.

  **Icons by meaning** `[C]` — all names exist on the stand (0.16 has the full 1153):

  | Meaning | `iconName` |
  |---|---|
  | people, clients, contacts, staff | `phosphor:users`, `phosphor:user`, `phosphor:user-circle`, `phosphor:address-book`, `phosphor:identification-card`, `phosphor:handshake` |
  | vehicles, transport, delivery | `phosphor:car`, `phosphor:truck`, `phosphor:bus`, `phosphor:airplane`, `phosphor:gas-pump` |
  | work, service, repair, tasks | `phosphor:wrench`, `phosphor:gear`, `phosphor:clipboard-text`, `phosphor:list-checks`, `phosphor:kanban`, `phosphor:note-pencil` |
  | money, payments, invoices | `phosphor:money`, `phosphor:wallet`, `phosphor:credit-card`, `phosphor:receipt`, `phosphor:coins`, `phosphor:currency-rub`, `phosphor:bank`, `phosphor:calculator` |
  | goods, stock, purchases, suppliers | `phosphor:package`, `phosphor:shopping-cart`, `phosphor:storefront`, `phosphor:archive-box`, `phosphor:barcode`, `phosphor:tag`, `phosphor:factory` |
  | documents, contracts, folders | `phosphor:file-text`, `phosphor:files`, `phosphor:folder`, `phosphor:folder-open`, `phosphor:briefcase`, `phosphor:notebook` |
  | dictionaries, catalogues | `phosphor:book`, `phosphor:books`, `phosphor:list-bullets` |
  | schedule, appointments, time | `phosphor:calendar`, `phosphor:calendar-check`, `phosphor:clock`, `phosphor:timer` |
  | places, branches, objects | `phosphor:house`, `phosphor:buildings`, `phosphor:map-pin`, `phosphor:globe` |
  | calls, mail, chats, campaigns | `phosphor:phone`, `phosphor:envelope`, `phosphor:chat`, `phosphor:megaphone` |
  | reports, analytics | `phosphor:chart-bar`, `phosphor:chart-pie`, `phosphor:chart-line-up`, `phosphor:trend-up` |
  | medicine, education, food, hotel | `phosphor:first-aid`, `phosphor:heartbeat`, `phosphor:pill`, `phosphor:graduation-cap`, `phosphor:student`, `phosphor:fork-knife`, `phosphor:bed` |
  | IT, equipment, quality, risks | `phosphor:desktop`, `phosphor:database`, `phosphor:shield-check`, `phosphor:star`, `phosphor:warning` |
- **A `menuItemCode` that already exists on the stand is an EDIT of that item** `[C]`: the import overwrites
  its name, order, views and filter in place, keeping its id. Your codes must be new to the stand — never
  reuse a code seen there unless the user asked to change THAT item; a re-import of your own archive
  updates your items instead of adding second ones.
- Calendar, timeline and map views, menu rights, a menu-only archive: 0.15.

### 0.6a Naming convention for new codes

Every code you write yourself — in an archive, in `!code=`, in a «Изменить код» rename — is **English**
(translate the meaning, do not transliterate), `snake_case`, latin letters, digits and `_` only:

| What | Rule | Example |
|---|---|---|
| Field, widget (`dynamicFields`, `signatures`, `buttons`, `iframes`, `captcha`, `currentDates`, `currentUser`) | lower case | `client_name`, `sign_contract` |
| `CHECKBOX` field | `is_*` | `is_active`, `is_paid` |
| `TAB_GROUP` widget | `tabs` when the BO has one, `tabs_*` when it has several | `tabs`, `tabs_finance` |
| Tab (`fieldTabs` key, `tabCodePath.tabCode`) | `tab_*` by meaning, not by number | `tab_main`, `tab_documents` |
| Object — BO, dictionary, composite, process, panel | first letter capital, the rest lower | `Client_order` |
| Option of `DROPDOWN_SINGLE` / `RADIO_BUTTON_GROUP`, `QUESTIONNAIRE` row / column, `PROGRESS_BAR` step | lower case, like a field | `in_progress`, `has_car`, `draft` |
| BO group (`BoGroupStructDto.code`) | like an object | `Sales` |
| Menu item (`menuItemCode`) | like an object | `Client_orders` |
| Exposed-service code (the URL part) | lower case, like a field | `create_order` |

- **At most 30 characters.** Shorten a longer code by meaning (`contract_signing_date_planned` →
  `planned_signing_date`), never by cutting it from the right as the stand does.
- **Codes the platform fixes stay as they are**: `CODE` / `LABEL` of a dictionary, `PROCESS_STATUS`, the
  `nativeFields` ids, and a `CHECKLIST` item has no code at all (`defaultValue` `[{label,checked}]`).
- **Codes that already exist on a stand are never renamed** to fit the convention: scripts, kanban
  templates, menu items, composites and `tabCodePath` reference them by code. The convention is for NEW
  codes only; a reference to an existing object uses its real code, whatever it looks like.
- **An archive applies the convention at once.** The constructor and the API do not: `create-bo` takes no
  code and every new field, option and tab gets the transliteration of 0.20. Built that way, rename each code
  right after creating it (`MYBPM-UI-API.md` §5j «code» for a BO, `save-business-field-code` for a field;
  an option's code is kept as sent when the field is patched) — before any script, template or menu item
  refers to it.

### 0.7 Ids

Every `oldId` / `newId` is a **16-character** string over the alphabet
`A-Z a-z 0-9 @ ~` (e.g. `WbX5Wa8gcabbVbF1`, `3H84o9iM@G4jaOL3`, `Q0zI~z9Ra2R7Q3yd`). **Those three are
`<company-a>`'s — they show the shape, they are not values to copy** (0.2a).

- **Derive them deterministically from a seed** — take sha256 of the seed and map the first 16 bytes onto
  the alphabet (byte % 64 → `A-Za-z0-9@~`). Reason: the stand keeps the archive's `oldId` as the BO's REAL
  id, so a re-import of a regenerated archive UPDATES the same BO instead of creating a duplicate. Random ids
  fork the object on every re-import.
- **Every seed starts with the build salt** — a short random string (e.g. `k7f2`) you pick ONCE at the
  start of a new build and reuse for every later build of the same system in the same conversation. Without
  it the code alone decides the id, and every build from scratch of a «Client» mints the SAME id — which the
  stand still remembers after a rollback or a deletion (§8 «A deleted BO comes back»).
- **One seed per id, unique across the WHOLE file** — the seed names everything that makes the id
  unique, never the code alone (field and option codes repeat between BOs: `work_order`, `status`):

  | Id | Seed |
  |---|---|
  | group `oldId` / `newId` | `salt + ".group." + code` / `salt + ".group-new." + code` |
  | BO `oldId` | `salt + ".bo." + BO code` |
  | field `newId` | `salt + ".field." + BO code + "." + field code` |
  | option `newOptionId` | `salt + ".opt." + BO code + "." + field code + "." + option code` |
  | tab `newId` | `salt + ".tab." + BO code + "." + tab code` |
  | dictionary row `<R>` (0.5b) | `salt + ".row." + dictionary code + "." + row code` |
- **Which ids: a new build or an amendment** — decide before minting anything:
  1. **An archive or a stand export is attached** and the user asks to change or extend it → it is an
     amendment. Every object already in that file — group, BO, field, option, tab, dictionary row — keeps its
     id AND its code exactly as the file has them, whoever built the file and whatever its ids look like.
     Edit that file's lines; never rebuild an existing object from memory (a single mistyped id makes a
     duplicate instead of an update). Only what is NEW gets ids, from a fresh salt of this build.
  2. **Nothing is attached, but you built the archive earlier in THIS conversation** and the user asks to
     change it → also an amendment: take your own last archive (the file you produced) and edit it as in 1.
     If that file is gone, regenerate with the SAME salt you reported (0.11) and the SAME codes — the
     formula then gives every unchanged object its old id.
  3. **The user asks to amend, but there is neither a file nor a salt of yours in the conversation** → ask
     for the last archive or a stand export of those BOs. Never start over with a new salt silently: every
     object would come in as a duplicate.
  4. **A build from scratch** (the first build of the conversation, or the user says «заново», «с нуля»)
     → a NEW salt, even when an earlier attempt of the same system was imported and rolled back or deleted.
  In an amendment never rename the code of an existing field or BO: a new code is a new seed, a new id,
  and the old field stays on the stand beside the new one.
- Which ids must be equal:
  - `BoStructDto.boGroupOldId` **=** `BoGroupStructDto.oldId`;
  - `BoProcessVersionsStructDto.oldId` **=** `BoStructDto.oldId` (processes only);
  - everything else is simply unique inside the archive.
- Field ids use `newId` (not `oldId`); the BO and the group use `oldId` (the group also carries a
  `newId`, any unique value).
- **A re-import matches the BO by `oldId` and its fields by `newId`** `[C]`; an `oldId` the company does not
  know with a `code` it has is merged into that BO by code (§8) — keep both fixed
  between builds of the same object (the same salt and code, or the ids of the given file, as above). What a
  re-import does to an existing BO, and to one that was rolled back or deleted: §8 «Re-import of the same ids».


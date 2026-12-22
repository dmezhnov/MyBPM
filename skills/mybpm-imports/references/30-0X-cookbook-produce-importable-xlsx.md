## 0X. COOKBOOK — produce an importable xlsx from this section alone

**Read this part if your job is «fill me a file that loads these records into BO X».** Like §0 and §0S it
is self-contained for the FORMAT; unlike them it cannot start from a blank page — the file is always a
FILLED-IN TEMPLATE taken off the stand, never a sheet you compose. That is the first thing to ask for.

What a model invents when it skips the reading, by class — each one fails rows or the whole file:

| Class | Invented | Real | Where |
|---|---|---|---|
| Source | a sheet composed from scratch | the stand's own template or export, filled in | 0X.1, 0X.3 |
| Cells | numeric or shared-string cells | every cell `inlineStr`, numbers and dates as text | 0X.4 rule 1 |
| Columns | columns by position; a bare sub-header («Почта») | the (block, field) label pair; the target's label with its tab prefix | 0X.4 rules 3, 11 |
| Values | a dropdown by code or by a value the dictionary lacks; a reference to a row of the same file | the label of an existing value; targets already on the stand | 0X.2 steps 3–4, 0X.3 |
| Links | a column for the SINGLE side of a linked pair; a child edited through a nested block | the TABLE side; the child's own file | 0X.4 rules 4, 10 |
| Updates | a blank cell meaning «leave as is» | a blank cell erases; drop the column to keep the field | 0X.4 rule 7 |
| Stand data | the unique field or the dictionary values guessed | asked for (0X.3) | 0X.3 |

### 0X.1 The artefact

An `.xlsx` whose bytes come from the stand's own template or export, with data rows appended:

- one sheet, `Sheet0`; **every cell `t="inlineStr"`**, `sharedStrings.xml` empty — numbers, dates and
  codes are all TEXT (a numeric `103` comes back «103.0» and breaks a unique-field lookup);
- the header is row 1, or rows 1–2 when the BO has a nested object (block caption over sub-headers), or rows
  1–3 when a nested block shows a composite (`CO`) field of the child (its third row «Наименование БО», 19.3), and
  the importer finds it **by the frozen rows** (A2 / A3 / A4) or by a double bottom border in column A —
  a sheet with neither dies with `kD4QsxZrAY` «Система не может отделить строки заголовка от строк данных»;
- an Excel table part `xl/tables/table1.xml` rides along in stand files; keep it consistent with
  `dimension` (the xlsx-library traps are 19.9).

### 0X.2 Algorithm

0. **Ask for the stand data of 0X.3.** Without the template file itself there is nothing to fill.
1. **Take a FRESH template** — an export of the registry (the registry's ⋮ at the bottom right → «Экспорт в .xlsx»,
   or «Импорт из .xlsx» → «Скачать шаблон»; both choosers pre-tick the fields that person ticked last, and the
   columns follow the numbers shown, not the form); the
   API route is `MYBPM-UI-API.md` §0U R7.
   Columns follow the BO at export time and their positions move between exports.
2. **Build the column map by LABELS, never by position**: the (row-1 block, row-2 field) pair identifies a
   column. Split a row-1 label on the FIRST dot — the prefix is the tab («Системные.Код»).
3. **Fill the rows.** Values: checkbox `Да`/`Нет`; date `dd.mm.yyyy` with a four-digit year (parsed leniently —
   `31.02.2026` silently becomes 03.03.2026, 19.6 `[C]`); date-time `25.10.2025 10:33`; month `MM.YYYY`; year
   `YYYY`; period `dd.mm.yyyy – dd.mm.yyyy` with the EN DASH «–» (U+2013), period with time
   `dd.mm.yyyy hh:mm - dd.mm.yyyy hh:mm` with a HYPHEN — any other separator silently stores end = start (19.1
   `[C]`); a dropdown is matched by its LABEL; a reference by the target's unique field
   or by an `ID` sub-column; a composite (`CO`) by the source BO's NAME in «Наименование БО» plus the sub-column of
   the attribute bound to that source's unique field (0X.4 rule 13). A TABLE nested object = the parent row REPEATED per child. A nested block
   only LINKS: its other sub-columns are never written into the child (19.6) — to change a child, import
   the child's own file.
4. **Order the files** when there is more than one: users → groups → dictionaries → records → link files.
   A reference resolves only against records that were on the stand BEFORE the file — never against rows
   of the same file.
5. **Read the finished xlsx BACK** and rebuild the data model from its cells (labels → codes).
6. Hand it over as in 0X.6 — and remember the import is TWO-PHASE: the upload only builds an act.

### 0X.3 Stand data — ASK for it, never invent it

The same contract as §0.2a, with a heavier list, because a record file is mostly stand state:

| Ask for | Why guessing fails | Fallback if the user declines |
|---|---|---|
| **The template or a registry export of the target BO** (the file, not its description) | column layout, merges, freeze rows, styles and the table part all come from it; a hand-composed sheet is rejected at the header | none — stop and ask again. This one has no fallback |
| The BO's **unique field** (or a field of its own labelled `ID`) | no unique field and no `ID` → every import CREATES, so a re-run duplicates instead of updating — the export's «Внутренний айди» column does NOT prevent it (19.5) | say plainly that the file will be create-only and ask for confirmation before shipping it |
| **The dictionary values that already exist** on the stand, for every dropdown column | dropdowns match by LABEL and the value must already be there — otherwise `NotFoundDictByLabel`, that row fails | fill only the dropdowns whose labels the user gave, leave the rest empty, and list them |
| For every reference column — **the referenced records must already exist** | v4.24 does NOT create targets from a nested block (`NoUniqueFieldValue`, the row fails) | build the child file first and say the import order |
| Whether any column is the **SINGLE side of a two-way link** | such rows are SILENTLY dropped: «успешно, 5 записей» and the registry shows «0 из 0» | never write that column; set the link from the TABLE side (19.4) |

Absolute, no asking needed: numbers as text; never index by column position; **a blank cell CLEARS the
field on an existing record** (19.6) — on an update file every cell you leave empty is an erase, so fill
every column you keep or drop the column entirely.

### 0X.4 Hard rules

1. Every cell `inlineStr`; no numeric cells, ever.
2. Frozen header rows (or the double bottom border) — else the whole file is rejected.
3. Resolve columns by the (block, field) label pair; a template from another day is a different layout.
4. Never write a column for the SINGLE side of a linked pair.
5. Never name a section heading («Текст») like a field of the same BO — `SameBoFieldsLabel` rejects the
   file while reading the header, and labels are matched across ALL fields regardless of tab.
6. A sub-column that is itself a nested reference must be omitted — the stand's own template and export
   leave it out too (19.3 `[C]`). Under the 2-row header it rejects the whole file (`BoFieldNotSpecified`); a
   3-row header that expands it is accepted but its values are ignored, so it buys nothing. A child's
   COMPOSITE (`CO`) sub-column is the exception: the template keeps it with a third header row — keep all three
   rows as the template has them (19.3 `[C]`).
7. **A blank cell is an ERASE, a missing column is a KEEP** (19.6 `[C]`): on an update, every cell left empty
   clears that field (DATE excepted); a field whose column is absent from the file is left as it was. To
   update only some fields, DELETE the other columns — never blank them. **No cell value clears a `DATE`**
   (19.6 `[C]`) — to empty a date use the record API (`MYBPM-UI-API.md` §6a, `value: null`).
8. Dictionary codes are case-sensitive (`MRP` ≠ `mrp`).
9. **No holes in the cell addresses**: when you remove columns, re-letter the rest contiguously (A, B, C…)
   in the header AND every data row, and fix `dimension`. A sheet whose header skipped letters misread the
   column after the hole — a filled checkbox came out «Нет» `[C]`. **Every header row has a cell in every
   column**, an empty one included: a column whose cell is missing from the last header row is not read at all —
   its values are dropped with no error, and a row filled only there is skipped `[C]`.
10. **A nested block links, it never edits and never unlinks** (19.6 `[C]`): only the sub-column holding
    the target's unique field (or `ID`) matters — the other sub-columns are ignored, the child keeps all its
    fields. On an update a filled SINGLE block REPLACES the link, a TABLE block ADDS its children to the
    ones already linked (never removes), and an EMPTY block keeps whatever link was there. To drop a child
    from a collection, use the record card or the API, not a file.
11. **A sub-header is the TARGET's own field label with the target's tab prefix**, exactly as the
    template writes it («Пользователь.Почта», «Пользователь.Фамилия» on a stand whose Person fields sit on a
    tab «Пользователь»). A bare «Почта» or «Email» there rejects the whole file (`NoFieldWithLabel` «Нет поля с
    именем …») `[C]`. Any field of the target may be a sub-column, also one the reference HIDES
    (`toShow:false`), so when a block shows no key, ADD the sub-column of the target's unique field — the
    link then resolves through it (19.3 `[C]`).
12. **`isReadonly` does not protect a field from a file** (19.6 `[C]`): the import writes read-only fields on
    create and on update, and a blank cell clears them like any other. Leave such columns out unless you mean
    to overwrite them.
13. **A composite (`CO`) block links through the source's unique field** (19.3 `[C]`): the sub-column
    «Наименование БО» holds the source BO's NAME («Пользователи»), and the record is found ONLY through the
    sub-column of a composite attribute bound to a UNIQUE field of that source (a user: the attribute bound to
    Email) — add it by hand when the template leaves it out. Attributes bound to non-unique fields («Фамилия»,
    «Имя» — the template's own columns) only display: such a row reports success and stores NO link. A source
    without a unique field cannot be linked by a file. **Every attribute sub-column in the file must be bound to
    the source of every row**: a row of a source the attribute has no binding in rejects the WHOLE file, even
    with that cell empty. An empty block keeps the link on an update, a filled one replaces it; never add
    «Внутренний айди» to the block. The template's sample rows under the header (one per source) are data —
    delete them. An export of a CO field cannot be re-imported as it is: add the key sub-column.

### 0X.5 Self-check before shipping

- [ ] The file opens and every data cell is `inlineStr` (grep the sheet xml for `t="n"` — none).
- [ ] The header rows match the template byte-for-byte; merges and freeze survived the edit.
- [ ] Column map rebuilt FROM THE FINISHED FILE, not from the plan, and it matches the data model.
- [ ] No SINGLE-side link column; no `STATIC_TEXT` hint column (drop those by field TYPE, 19.2).
- [ ] Every composite (`CO`) block carries the sub-column of the attribute bound to the source's unique field
      (0X.4 rule 13), and no attribute sub-column unbound in a row's source.
- [ ] Every dropdown value exists in its dictionary; every reference value exists on the stand.
- [ ] Row count equals what you promised, and the file order is written down for the operator.
- [ ] On an update file: no empty cell in a kept column unless erasing it is the intent; cell addresses
      contiguous (no skipped column letters) in every row.
- [ ] **Does it do the user's job? — the last check.** The checks above prove the file loads; they do not
      prove it carries what the user wanted. Before handing it over, check that it does: the right records,
      the right values in the right fields, nothing lost or doubled, an update that changes only what was
      meant. Choose how to check yourself, with whatever you have — e.g. comparing the rows with the source
      data by count and by sampled values, importing it on a stand and opening the records in the registry
      and on the card; none of these is required and none is the whole check. Fix what you find. Tell the
      user what you checked, how, and what you could not check and why.

### 0X.6 Handing the file over

The user loads it: the registry's ⋮ → «Импорт из .xlsx» → «Выберите файл» → ЗАГРУЗИТЬ. The upload only builds an
**act** — read «Новые / Ошибок / Обновлений» and the failing rows, then ПРИМЕНИТЬ deliberately (ОТМЕНИТЬ writes
nothing). A blank cell shows only as «updated». **The act screen shows the first 10 rows only**; «Скачать файл с
ошибками» lists every failing row with its Excel row number and message — before ПРИМЕНИТЬ, not after. Loading it yourself (API: template, upload, act, apply, export) is `MYBPM-UI-API.md` §0U R7 and §6.
Emptying a `DATE` is not possible from a cell (19.6) — it is a record-API write, `MYBPM-UI-API.md` §6a.


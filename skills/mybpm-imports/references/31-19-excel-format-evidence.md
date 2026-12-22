## 19. The Excel format — evidence

**Read this section only when** an xlsx import failed or your case is not in §0X — §0X holds every rule a build
needs.

### 19.1 Sheet format `[C]` unless noted

- Sheet `Sheet0`. **Every cell is `t="inlineStr"`**, `sharedStrings.xml` is empty, numbers are TEXT.
  **Write numbers as text**: a numeric cell `103` became «103.0» and broke a unique-field lookup.
- Row 1 = the field label, prefixed `«<Вкладка>.»` when the field sits on a tab («Системные.Код»). Headers
  change when tabs change. Split on the FIRST dot; the rest equals `dynamicFields[].label.rus` **after
  strip** (labels can carry leading spaces).
- A nested BO spans several columns: row 1 = a merged block caption, row 2 = sub-headers = the referenced
  BO's `fieldRefs` with `toShow` (sub-headers carry the target's own tab prefix, e.g. «Цель.Формулировка»;
  Person: its own labels with its tab prefix, e.g. «Пользователь.Фамилия», «Пользователь.Почта» — 0X.4
  rule 11). Other columns are merged A1:A2. A dropdown is one cell. Freeze at A3.
  A sheet without nested blocks has ONE header row and data from row 2.
- **A composite (`CO`) field is a block too** `[C]`: row 1 its label merged over the block, row 2 the
  sub-headers «Наименование БО» (the source BO's NAME, e.g. «Пользователи») and then the composite's attributes
  by their labels — those with `tableColToShow` (attributes are not tab-prefixed). The template writes one
  sample row per source BO under the header («Пользователи», «Департамент»…) — the allowed «Наименование БО»
  values. **They are DATA rows: delete them before filling** — uploaded as they are, a sample row of a source
  the shown attributes are not bound in rejects the whole file (19.3). The stand stores the link as `"<source BO id>-<record id>"`. An export writes «Наименование БО» and
  the attribute values of the chosen record. How a cell resolves: 19.3.
- **Header detection**: by FROZEN ROWS, else by a DOUBLE bottom border in column A. A plain sheet with neither
  fails with `kD4QsxZrAY` «Система не может отделить строки заголовка от строк данных».
- **A TABLE nested object = the parent repeated on several rows**, one row per child. Writing the
  parent's scalars on EVERY row is safe. An export writes it the same way — scalars and SINGLE blocks on
  every row, no merges in the data rows; tell its records apart by «Внутренний айди» or the unique field.
- Values: checkboxes `Да`/`Нет`; date-time `25.10.2025 10:33`; dates `dd.mm.yyyy`; dictionary registry columns
  «Значение», «Код».
- **Periods** `[C]`: `PERIOD` is `01.10.2026 – 30.11.2026` with the EN DASH «–» (U+2013), `PERIOD_TIME` is
  `01.10.2026 09:00 - 30.11.2026 18:30` with a HYPHEN (spaces around it optional) — what the export writes. Any
  other separator (the other type's, «—») passes the act and is applied with NO error, but the record stores
  end = start: the end is lost. Build the cell with the separator of its type; check one record after the import.
- **Month and year** `[C]`: `YEAR_AND_MONTH` is the text `MM.YYYY` (`10.2026`), `YEAR` is `YYYY` — the export writes
  them so and the import takes nothing else: `2026-10`, `7.2026`, `15.10.2026`, `октябрь 2026` fail the row with
  «Неверный формат года и месяца - используйте формат MM.YYYY», a year other than four digits with «Неверный формат
  года - … год должен содержать четыре цифры». The import stores the 1st of the month / 1 January at 00:00 in the
  stand's time zone.
- Not known yet `[U]` — §20: the cell format of `TIME`, `CHECKLIST`,
  `FILE_UPLOAD`, a `*_LANG` text, an HTML `TEXTAREA`, `QUESTIONNAIRE`, `GEO_POINT`, `PROGRESS_BAR`; whether a file
  can delete or archive records, create DEV (test) records or set a record's participants. Do not ship such
  columns until §20 answers them; set those values on the stand instead (the card, or the record API).
- Styles in stand files: nested sheet `s="7"`, last column `s="8"`; flat sheet `s="3"`, last `s="4"`; data
  rows carry thin left/bottom borders. The xlsx also carries an Excel table part `xl/tables/table1.xml`.
  Styles do not matter to the import: data rows with no `s` attribute import alike.

### 19.2 Columns missing from / leaking into an export

- **No field flag decides the export columns — the export request does** `[C]`. `export-bracket-bo`
  carries `boFieldIds`: a non-empty list gives exactly those fields, in that order; an EMPTY list gives
  every field of the BO except `TAB_GROUP` — `STATIC_TEXT` included and `tableColToShow: false` fields
  included. The UI's «Экспорт в .xlsx» is a field chooser over all fields but `TAB_GROUP`, pre-ticked with
  the registry columns (`tableColToShow`, numbered in their order); the user ticks or unticks any field, and
  the ticked list is sent. `tableColToShow` therefore only sets the UI's default, and `tableColOrderIndex`
  only its order.
- **An EMPTY `boFieldIds` exports the nested blocks EMPTY** `[C]`: caption and sub-headers are written, but
  every sub-cell is blank and a TABLE reference is not expanded into repeated rows, although the links
  exist. A file meant to show or carry links must come from an export that LISTS the fields (the UI
  always does).
- **A child's composite (`CO`) in a nested block breaks the export's columns** `[C]`: the export writes the
  three-row header (19.3) but no cell for that column, and every later cell of the row moves one column LEFT —
  the next field's value lands under «Наименование БО», the record id under the field before «Внутренний айди»,
  which stays empty; a linked composite changes nothing. Read such a file by shifting the cells after the column
  back, and never re-import it as it is — export without that block, or hide the composite in the nested block.
- **So STATIC_TEXT («Текст») fields appear as columns** — their plain text repeated in every row — when an
  export sent an empty list or the user ticked them. **Drop such hint columns by field TYPE (STATIC_TEXT)
  read from the archive, never by a label pattern.** For the same reason a real field can be absent from a
  user's export (it was not ticked) — never conclude from one export that a field does not exist.

### 19.3 Resolution rules

- **Dropdown cells are matched by LABEL, not by code** `[C]` (`NotFoundDictByLabel` «Не найден элемент
  справочника … label = …»). The dictionary values must already exist on the stand.
- **References resolve by the TARGET BO's UNIQUE field** (flag `isUnique`; dictionaries: `code`; Person:
  Email) through the sub-column holding it, **or by an `ID` sub-column** `[C]`. `fieldRefs.toShow` decides
  which sub-columns a template has, and that set changes when the display config changes — write what
  the sub-column expects and re-check it on every export.
- **A sub-column may name a field the reference HIDES** `[C]`: when a SINGLE reference shows only a non-unique
  field of the child and hides its unique field (`toShow:false`), a block that adds the hidden unique
  sub-column is accepted and links by it; a hidden non-key sub-column is accepted too and ignored (the
  child keeps its value). A block with only the shown non-unique sub-column creates the record with no
  link. So the export of such a block cannot restore its links — add the key sub-column by hand. The
  sub-header is the target's label with its tab prefix (0X.4 rule 11).
- **A target without a unique field links only by `ID`** `[C]`: a parent file whose nested block had no
  `ID` sub-column created the parents but the block came back EMPTY. Do not expect matching by a
  non-unique code. Likewise a block whose unique sub-column is EMPTY and only a non-unique one is filled
  («Имя» = an existing child's exact name) creates the parent with no link and reports no error `[C]`.
- **A composite (`CO`) cell resolves through the source's unique field only** `[C]` (0X.4 rule 13).
  «Наименование БО» picks the source BO by name; the record is looked up through the sub-column of an
  attribute bound to a UNIQUE field of that source — any attribute of the composite may be a sub-column, also
  one without `tableColToShow` that the template leaves out (a user: the attribute bound to Email). An unknown
  value fails that row («Не найдено значение у бизнес-объекта `Пользователи` для уникального поля `Email` =
  …»), the rest imports. Only non-unique attributes filled («Фамилия», «Имя») → the row reports success and the
  field stays EMPTY; a source with no unique field (e.g. a «Департамент» without one) can never be linked from a
  file. A row whose source has no binding for an attribute sub-column present in the sheet rejects the WHOLE
  file, even when that cell is empty («Вы не можете совершить операцию, потому что данный бизнес-объект не
  существует… boId = … <source BO id>») — a file that mixes sources may carry only attributes bound in every
  one of them. A sub-column «Внутренний айди» inside the block is not a key: the link stays empty and the
  row's later columns are misread. On an update an EMPTY block keeps the link and a filled one REPLACES it
  (as a SINGLE nested block, 19.6). Multi-value (TABLE) composites in a file `[U]`.
- **A child's composite (`CO`) field shown in a nested block makes the header THREE rows** `[C]`: the
  template puts the CO under the block in row 2 and «Наименование БО» under it in row 3, every other header
  cell merged down to row 3, frozen at A4. The stand accepts its own template back with data from row 4; a
  file that keeps only two of those header rows is rejected as a whole (`BoFieldNotSpecified` «Не указаны
  дочерние поля для поля `<CO>` у бизнес объекта `<child>`»). Keep all three rows. The block only links
  (19.6): the child's CO is not written from it `[I]`.
- **A referenced record that does not exist → `NoUniqueFieldValue`**, that row fails and the rest of the
  file imports `[C]`. **A nested block does NOT create target records** in v4.24 — import the referenced
  BO first.
- **A reference resolves only against records that were on the stand BEFORE the file was imported, not
  against rows of the same file** `[C]` → split self-references into a later file. **File ORDER matters**:
  users → groups → dictionaries → records → link files.
- A failed import yields a downloadable «Ошибки при загрузке …» xlsx: row numbers + error codes, roughly
  one error per row.
- **A sub-column that is itself a reference** (BO «Внук» → «Родитель» shown with its own reference «Ребёнок»)
  `[C]`: the stand's `download-template` and its export both DROP that sub-column — the block holds only the
  target's plain sub-columns. Written by hand under the usual 2-row header, the file is rejected while
  reading the header with `BoFieldNotSpecified` «Не указаны дочерние поля для поля `Ребёнок` у бизнес
  объекта `Проба родитель`»; a sub-header «Ребёнок.Код» answers «Нет поля с именем 'Ребёнок.Код'». The
  importer does read a **3-row header** — row 1 the block caption (merged over its columns), row 2 the
  sub-headers with «Ребёнок» over its own columns, row 3 the grandchild's sub-headers («Код»), every other
  header cell merged down to row 3, frozen at A4 — but the third level only parses: its codes are neither
  written into the middle record nor checked for existence. Since a block only links (19.6), a deeper
  level can never change anything — **omit
  such sub-columns** and keep the template's 2-row header.
- `SameBoFieldsLabel` «Встретились одинаковые названия полей в одном бизнес-объекте… X: DROPDOWN_SINGLE vs
  STATIC_TEXT»: header labels are matched against ALL fields of the BO, including «Текст» section headings
  and regardless of tab. **Never name a section or field like another field.**
- Dictionary row codes are case-sensitive (`MRP` ≠ `mrp`).

### 19.4 Linked references (a SINGLE↔TABLE pair) — confirmed defect `[C]`

- **A row whose SINGLE side of a two-way link is filled is silently dropped**: the import reports success
  (e.g. 5 records) and the registry shows «0 из 0» — even with only the code sub-column present.
- The defect is the platform's, not the file's: do not retry with the platform's own registry export of a
  hand-set link or with a pair of BOs linked by hand in the constructor — both fail the same way.
- **Working route: set links from the TABLE side** — import a parent file whose table column lists the
  child codes; the existing child is found by its unique field and its SINGLE field gets filled `[C]`.
  Several children = the parent row repeated.
- Plain (non-linked) SINGLE refs and plain TABLE refs filled from the parent side import fine.
- **Safe practice: do not write columns for the SINGLE sides of links at all.**

### 19.5 Merge / idempotency

- **Match by the BO's own `ID` field → OVERRIDE, not duplicate** `[C]`: an ordinary field labelled «ID»
  (e.g. «Системные.ID», code `ID_`) — client-chosen ids (`base62(sha256(seed))[:16]`, A-Za-z0-9) were
  accepted and kept. Keep it in the file. A BO without such a field has no `ID` header: «ID» or «ID_» there
  is rejected `NoFieldWithLabel`.
- **The export's «Внутренний айди» column does NOT match** `[C]`. An API export with `needBoiId:true` adds it
  as the LAST column (in the UI: the «Внутренний айди» checkbox of «Экспорт в .xlsx», administrators only,
  off by default); the importer reads the header without complaint and then ignores the value: without a
  unique field a re-import of the export DUPLICATES the record, and with one the row is matched by the
  unique value only (a row with the record's id but a new unique value counts «новая»). Updates go by the unique field (next bullet) — drop the column or leave it, it
  changes nothing.
- **Match by the unique field → UPDATE** `[C]`: adding a unique text field «Код» to the built-in «Рабочая
  группа» made its import idempotent. **A BO with neither an ID column nor a unique field always CREATES.**
- **An xlsx import runs none of the BO's scripts** `[C]` — no hook and no field script, on a created record or
  an updated one (§15). Values a script would compute must be in the file or filled later through the form.
  A process does start: an `ON_INSTANCE_CREATE` run way whose `changeVariantSet` lists `ON_UPLOAD_XLSX`
  runs on every record the file creates `[C]` (§5c «`runWayMap`») — the way to compute on imported records.
- Re-importing a full export with rows APPENDED kept the existing rows and added the new ones. `[C]`
- Built-in «Рабочая группа» registry format: «Имя» + nested «Руководитель» (Email/Фамилия/Имя) + table
  «Пользователи» (Email/Фамилия/Имя); merges A1:A2 / B1:D1 / E1:G1, freeze A3. **Group membership imports
  from the group side (the table).** Users import with the columns Фамилия, Имя, Email `[C]` (that stand's labels).
  **A Person block's sub-headers are the «Пользователи» BO's own labels with its tab prefix**, whatever the
  field `[C]`: when the Person fields sit on a tab «Пользователь», a reference showing
  surname/name/email/Отчество/phone/position/accessLevel/ad_employee_id gives the template (and the export)
  «Пользователь.Фамилия», «.Имя», «.Почта», «.Отчество», «.Телефон», «.Должность», «.Роль», «.Табельный
  номер»; the export writes the role as its option label («Пользователь»). A block with only «Пользователь.Почта»
  links the person; «Почта» and «Email» without the prefix are refused (`NoFieldWithLabel`). Labels and the
  tab differ per stand — take them from that stand's template.

### 19.6 Destructive risks — all `[U]`, act defensively

- **A blank cell CLEARS the field on an existing record** `[C]`: an update matched by the unique field,
  with `INPUT_TEXT`, `INPUT_NUMBER`, `CHECKBOX`, `DROPDOWN_SINGLE` and `TEXTAREA` cells
  left empty, stored empty values (text → `""`, the rest → `null`, a checkbox reads «Нет»). It does not
  matter whether the cell is present with empty text (`<is><t></t></is>`) or absent from the row — both
  erase. The act does not warn: it reports the row as «обновлено», 0 errors. **`DATE` is the exception —
  no cell value clears it** `[C]`: an empty cell (`<t></t>`, `<c t="inlineStr"/>` with no text, or no cell)
  and a cell of spaces leave the stored date untouched; `-`, `null`, `0` fail the row («Дата: неверный формат
  значения в колонке `Дата`, укажите формат: DD.MM.YYYY, имеющееся неверное значение `-`»). To empty a
  date, use the record API: `save-boi-value` with `value: null` (or `""`) clears it (`MYBPM-UI-API.md` §6a) `[C]`.
- **A date cell is parsed LENIENTLY** `[C]` — a wrong date becomes another real date with no error:
  `31.02.2026` → 03.03.2026, `00.00.0000` → 30.11.0002, `1.1.26` → 01.01.0026 (the year is taken
  literally); `2026-10-01` is accepted as 01.10.2026. Write `dd.mm.yyyy` with a four-digit year and
  check the act's rows (`load-bo-import-table`, `MYBPM-UI-API.md` §6) before applying.
- **A column MISSING from the file keeps the field** `[C]`: the fields whose columns are absent are left
  as they were. So the safe way to update a few fields is a file with ONLY those columns (plus the key) —
  not a full file with blanks.
- **Holes in the cell addresses break reading** `[C]`: columns removed by dropping their cells but
  keeping the other cells' letters import «успешно», yet the column after a hole is misread (a filled
  checkbox comes out «Нет» on every row); re-lettered contiguously, the same data imports right.
  Re-letter after removing columns.
- **A nested block never writes into the child** `[C]`: a SINGLE or a TABLE block links the existing
  child and leaves it unchanged — a changed value in a non-key sub-column is ignored, and the child's
  fields without a sub-column keep their values. Same on create and on update of the parent. The
  sub-column holding the unique field (or `ID`) is the lookup key; the rest are display only.
- **An EMPTY nested block keeps the link** `[C]` — unlike a blank scalar cell: on an update an empty
  SINGLE or TABLE block leaves the existing links as they were.
- **A filled block on an update** `[C]`: SINGLE → the link is REPLACED (C1 → C2); TABLE → the listed
  children are ADDED to those already linked, nothing is removed. A file cannot unlink a child.
- Deleting child records and re-importing them loses the parent's collection binding — re-bind by hand `[I]`.
- Aggregate fields over a collection could be zeroed by importing collection rows without amounts `[I]`.
- A `DROPDOWN_SINGLE` with `optionSource: FROM_FIELD` and an EMPTY option list will reject any value `[I]`.
- **The importer writes into `isReadonly` fields** `[C]`: INPUT_TEXT, INPUT_NUMBER and CHECKBOX fields flagged
  «Только для чтения» take the file's values on create, are overwritten on update, and blank cells clear
  them. Read-only guards the card, not the import.
- **An empty `INPUT_NUMBER` exports as «0»** `[C]`: a record whose number was never set came out «0» in the
  export, so re-importing that export writes 0 where there was nothing.
- Records have a `removeType` of their own (soft delete): deleted records may keep their codes.

### 19.7 The two phases of a records import

Two phases: the upload builds an "act" with a new/updated/error summary, and a separate apply
creates the records in parallel `[I]`.
The act counts ROWS, not records `[C]`: a new record on two rows (a TABLE block with two links) is 2 new
rows, and one record is created with both links. A hint about mechanisms only: in v4.24 a
BO-ref cell neither creates the referenced record (`NoUniqueFieldValue`, 19.3) nor updates it (19.6).

### 19.8 Techniques that work `[C]`

- **Round-trip instead of guessing**: take a stand export, edit it, import it, export again and read back.
- Editing an export by rewriting only `xl/worksheets/sheet1.xml` (append rows before `</sheetData>`, update
  `dimension ref`) and re-zipping every other member byte-for-byte imports fine — also as a STORED
  (uncompressed) zip.
- Re-importing an unchanged export of a BO with a unique field is a no-op update (every row «обновлено», values
  unchanged) `[C]` — a cheap way to restore records after a destructive probe.
- **Before handing a file over, read the xlsx BACK and rebuild the data model from its cells** (labels →
  codes).
- Hand-made files must reproduce the header format exactly (the template's freeze row + merges, a cell in
  every column of every header row — 0X.4 rule 9).

### 19.9 Editing an xlsx with a spreadsheet library — the traps `[C]` (same list: `MYBPM-UI-API.md` §9)

- The Excel table `displayName` must be Latin (`Table1`…) — a Cyrillic one makes Excel offer to «repair».
- `tableColumns` names must match the header cells exactly, else Excel «repairs» the file. When inserting
  columns, rebuild `tableColumns` by header name and extend the table `ref`, the autoFilter and the
  conditional-format `sqref`.
- **A spreadsheet library does not widen an existing table**: after adding or removing rows update BOTH the sheet
  `dimension` and the table `ref` (e.g. `A1:D35`), otherwise Excel reports the table as broken. A
  hand-made sheet without a table part needs only `dimension`.
- A spreadsheet library writes a number as a numeric cell (`t="n"` — «103» comes back «103.0» and breaks a
  lookup) and a string as a SHARED string, not `inlineStr`. Stand files use `inlineStr` only (0X.4 rule 1);
  whether the importer accepts shared strings was never tried `[U]` — the 19.8 technique (rewrite
  `sheet1.xml` yourself) avoids the question. Grep the sheet xml for `t="n"` before shipping.
- **A library's load-and-save DROPS Google's `xl/metadata` part** → if it must survive, patch the XML inside the
  zip instead of loading the workbook (the 19.8 technique).
- Moving rows: move the values AND the row heights together.
- **A header cell left out of the XML loses its column** `[C]`: a library (or a hand patch) that writes only
  the non-empty header cells drops the last header row's empty cells, and a column whose cell is missing from
  that row is not read — no error, its values are lost. Write a cell for every column of every header row.
- Appended rows get no style — the importer does not need one: data rows with no `s` attribute at all
  imported fine `[C]` (header detection uses the freeze / double border of 19.1). Copy a sample row's style
  only to make the file look like a stand file.


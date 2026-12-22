## 7. Access rights inside the archive (`AccessStructDto`)

The API and UI side of rights → `MYBPM-UI-API.md`. When a line travels at all — amendment, blind update, new
BO — is 0.9 rule 10.

- `boAccessStruct` per action: `all, create, view, edit, delete, archive, export, duplicate, add`. Each
  action carries `denyAll`, `orgUnitIds: ["G-<groupId>", …]`, `authorsField{author, …}`,
  `fromFields{<personFieldCode>: same flags}`, `participants`.
- Field rules: `fieldAccessStructMap[fieldCode]` (only `view` + `edit` are meaningful per field).
  Tab rules: `fieldAccessStructMap[<TAB_GROUP code>].tabAccessStructMap[<tab code>]` — the same nine
  actions, only `view` + `edit` meaningful. **Tab rules round-trip** `[C]`: a tab
  rule (e.g. view + edit locked to one group) exported and imported — also as a copy under a new BO
  code — arrives with exactly that lock on that tab, the other tabs untouched, and the field still on its
  tab. «никому» (`view.denyAll:true`, empty `orgUnitIds`) also imports.
  Both keys are CODES; the 0.10 form lint checks that they name a real `TAB_GROUP` and its tab.
  **A tab has only the VIEW right** `[C]` (the constructor offers no other; `edit` in the struct is not
  applied separately). «никому» on VIEW hides the tab from every non-admin user — the tab disappears from
  the card AND its fields disappear from the registry columns and the kanban cards (0.5c), and a non-admin who edits and saves the
  record keeps the hidden fields' values `[C]`. **An admin always sees the tab and its columns** `[C]`.
  A `TAB_GROUP` all of whose tabs a user may not see is dropped from that user's form `[C]`. **Hidden is not secret** `[C]`: the rule only filters what the form and the registry draw — a non-admin still reads the tab's values through the API by its tab id (`v2/business-object-instance/v2/load-boi-values` with `tabId`, `v2/instance-form/load-field-structure-tab` + `v2/instance-field-form/load-field-data-tab`). Never put a password, a key or a personal secret on «Системные».
  This is the hidden system tab of 0.8a step 6.
- Semantics `[I]`: `denyAll:false` = «всем»;
  `denyAll:true` + empty `orgUnitIds` + all-false `authorsField` = «никому»; `denyAll:true` + ids and/or
  `author:true` = «только этим». The struct's **top-level** `denyAll` is a "custom rights are set" flag,
  not a global deny (BOs carry it true while their actions stay open).
- `chosenAccessRight:true` marks fields/tabs with individual rights. **It is only the orange lock in the
  constructor** `[C]`: a tab imported with `chosenAccessRight:false` and a «никому» rule
  still gets that rule, and the flag stays `false` as written. Write it `true` wherever you ship a
  rule so the constructor shows the lock.
- **What each subject opens** `[C]` (for a non-admin user, `view` restricted to ONE subject): `fromFields.<Person field code>` with «Содержимое поля» → exactly the records whose
  field names that user; `authorsField` «Автор» → exactly the records they created; `participants:true`
  («Участники») → the records they are a participant of. The author is a participant from the start; a
  Person field with `needAddToParticipants:true` (§3 «Reference fields») adds the person put into it, with a
  bell event «Вас добавили». `authorsField`'s «Содержимое поля» flag alone and a `fromFields` entry's
  «Автор» flag alone open NOTHING (the latter is `true` by default on every exported entry — harmless).
  Head / employees / department flags are `[U]` (§18). `authorsField.fieldCodes` `[I]` = the Person
  fields of the AUTHOR's own record (`Преемник`, `Предшественник`): «the author's successor sees it too».
  So for «a record is visible to the person in field X» write `fromFields.X` with «Содержимое поля» — that is
  enough on its own; add «Автор» if the creator must keep seeing it. The API names and the measurements →
  `MYBPM-UI-API.md` §3 «What each subject opens».
- Stand exports write `fromFields` for EVERY Person-ref field in EVERY action; it is a real setting, not a
  blind default.
- Rights of subjects are OR-ed: a per-record/per-field grant cannot narrow a group-level grant.
- Keep dictionary `view` open to everyone, otherwise dropdowns bound to it cannot open `[U]`.


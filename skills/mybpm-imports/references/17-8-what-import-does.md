## 8. What import does

- **Import MERGES into the BO already on the stand** `[C]`: a key ABSENT from the archive keeps its stand
  value; an explicit flag overwrites it. **Rule: to hide or disable something, write the flag
  as `false`; never drop the key. Write field-level flags explicitly on every field.**
- **Nothing is ever deleted by an import** `[C]`: an archive without a
  field that the stand BO has leaves the field in place (the pre-apply diff has only «added» / «changed»
  categories, and the import client has no delete path at all). Tabs too `[C]`: an archive that drops
  a TAB_GROUP or a tab leaves the group, the tab (same id) and the fields on it (same `tabId`) in place;
  the diff lists the kept fields as «changed» and the apply is clean. Remove fields and tabs in the constructor
  or through the API (`deletedFieldIds` of `save-business-object-portion`, `MYBPM-UI-API.md` R1).
- Structure import does not touch instance values — belief consistent with everything seen `[I]`.
- **Import checks no string** `[C]`: HTML, labels and codes of a BO line are stored verbatim, also those
  the stand's reject check refuses (`MYBPM-UI-API.md` §8 «Check 1»). Such a string then makes every
  constructor save of the BO fail with HTTP 500 until a re-import with the string cleaned — the lint
  (0.10) reports it as ERROR.
- **Import APPLIES `AccessStructDto`, group ids included** `[C]`: rights
  reset on the stand come back from an export taken with «Права доступа» — every group on its action.
  `denyAll`, `author`, `fromFields`, field rules and tab rules arrive too. The import does NOT
  clear `orgUnitIds`; ids are `G-<group id>` of the TARGET stand: an archive built on another stand names groups the
  target does not know, and each must be mapped onto an existing group before the apply (below).
- **An archive WITHOUT `AccessStructDto` leaves the stand's rights untouched** `[C]`. So a structure-only archive is the safe way to
  update a BO whose rights were set by hand; an archive WITH the DTO replaces them.
- An export with rights also carries one `ExportStructInstanceDto` per unit it mentions — the unit's whole
  RECORD, not only its id `[C]`: a group (`boCode:"PersonGroup"`, `kind:"PERSON_GROUP"`, `fieldMap` with `name`,
  `header`, `users`), a user (`boCode:"Person"`, `kind:"PERSON"`, `fieldMap` with `surname`, `name`, `email` —
  the login —, `phone`, `accessLevel`, `personGroup` …), each with `sources[].accessRightsInstanceSource`;
  `compositeId` = `<unit BO id>-<record id>`, and the `G-<id>` / `P-<id>` of `orgUnitIds` is that same record id.
  A dictionary in the export carries its rows the same way (`sources[].sourceType:"DEFAULT_VALUE"`), and a row
  keeps its id on the target. So an export of BOs only still holds `Person` / `PersonGroup` / dictionary rows.
- **Each record line has an apply mode, chosen before the apply** `[C]`: the analysis screen's tab «Инстанции»
  lists the lines per BO with «Что произойдёт» and «Режим» — «Только создание» (`CREATE_ONLY`, the default) or
  «Обновить поля» (`UPSERT`), per line or «Для всех инстанций этого объекта» (API: `MYBPM-UI-API.md` R3 step 4).
  `CREATE_ONLY` never changes a record that exists on the target: a line matched by id or mapped by a conflict
  leaves that user / group as it is, and the rights point at it. **`UPSERT` writes the archive's fields onto
  that record** `[C]`: a user mapped by a conflict takes the SOURCE user's name, phone and **e-mail — the login, so
  their own login stops working** — and a group takes the archive's name, head and members. A conflict-mapped line
  shows «Будет создана» although it writes onto the mapped unit. Across companies keep every line on «Только
  создание». The same holds for dictionary rows: a row the target already has keeps its values under «Только
  создание» — a label changed on the source arrives only with «Обновить поля» on that row. `[I]` A rollback does not give an overwritten name back `[I]`.
- **A unit named in the rights whose record line is NOT in the archive is dropped silently** `[C]`: the analysis
  shows no conflict and no error, its per-BO diff lists the unit in «after» under the name `XXX` (a user
  `XXX XXX`), and the apply removes it from the right — an action left with no one is «nobody». An id the target
  knows (the same company) stays. So never cut `Person` / `PersonGroup` lines out of an archive whose rights name
  them; keep them and leave their mode on «Только создание».
- **The import never creates a group (or department) from such a line** `[C]`. A line whose id the target
  does not know makes the analysis report a `SELECT_INSTANCE` conflict (`exportedOrgUnitName`, `selectFromIds`
  = the candidates), and the apply is refused («Conflicts have to be resolved before applying») until the
  conflict is mapped onto an EXISTING group (the UI's conflict dialog, `MYBPM-UI-API.md` §5). So create the
  groups on the target first (records of `PersonGroup`, §3), then import and map each conflict.
- **No unit of that kind on the target at all → no conflict, the right goes to nobody** `[C]`. The conflict needs
  candidates: when the company has not a single group (department, user) the analysis reports instead an error
  `ACCESS_RIGHTS_ORG_UNIT_NOT_MAPPED` per unit, which does NOT block the apply — the unit is dropped from the
  right, and an action left with no one is «nobody». Read the analysis errors; on such a target create the units
  first and analyse again.
- Getting group ids for an archive: set probe rights on one BO with a DIFFERENT group per action
  (view/edit/delete/archive/export), export the structure, map ids by action; or call
  `load-org-unit-record-list`. Archive ids are `G-<id>`, API ids have no prefix.
- **«APPLIED» does not mean the BO was created** `[C]`: an apply whose process ends
  `hasError: true, errorState: "ONLY_INTERMEDIATE_ERRORS"` still sets the import to `APPLIED`, yet the BO
  may be missing — e.g. `kanbanCardTemplates` naming a field code the archive no longer has
  («no field with code: …»). `load-import-errors` stays empty; the message is only in
  `v2/process-indicator/load-state {processId}` → `phases.*.errors`. After every apply check the poll's
  `hasError` and load the BO. When you delete a field from an archive, delete it from every
  `kanbanCardTemplates.*.kanbanFields` too.
- BOs created via import carry `kanbanCardTemplates:{}` unless the archive fills it — the cause of «kanban
  does not work for imported BOs» and of a dead MAP view; fill it per dropdown (0.5c).


### Re-import of the same ids — matched by `oldId` / `newId` `[C]`

- **A re-import matches the BO by `oldId` and its fields by `newId`** `[C]`.
- **An `oldId` the company does not know, with a BO `code` it has, merges into that BO by code** `[C]`: the BO
  keeps the stand's id, the fields are matched by code (the pre-apply diff lists them all as «changed», none as
  «added»), the rights and scripts of the archive replace the stand's. This is what re-importing a stand export
  does, since every export mints fresh ids (§1), and what an archive from another company does to a BO of the same
  code on the target. A new code takes the archive's `oldId` as its id, and its options take the archive's
  `newOptionId`s — so option ids differ between companies (§8 «Moving a system to another company»).
- What a re-import does
  to an existing field's `type` or `code` (same `newId`, new value), or to a BO's `category` (same `oldId`), is
  not known yet `[U]` — §18; change those in the constructor.
  An archive whose BO `oldId` was already imported, but whose field `newId`s are all fresh, analyses with
  no error and no conflict and applies: it **adds** its fields to that BO next to the ones it already has,
  with the **same codes** (two «Текст» with code `Tekst`, two buttons `Plagin`, and so on). It also
  **rewrites the BO's `code` and name** to the archive's. Each imported field takes its `newId` as
  its real `fieldId`. So: keep a field's `newId` fixed between imports of the same BO (derive it from a seed,
  as above). When you copy an archive to make a NEW BO, change the BO's `oldId` as well as its `code`.
  Change the field `newId`s too: what happens when a new BO's `newId` equals a field id of ANOTHER BO is `[U]`.
  A stand export is safe to copy this way, since its ids are freshly minted (§2).
- **A deleted BO comes back — with ALL its old fields** `[C]`. Both a rollback of the import and
  `delete-business-object` delete a BO SOFTLY: it is gone by code (`load-bo-id-by-code` → «No bo with code»,
  out of the sidebar), but its id still holds the BO with every field. An archive that carries the same
  `oldId` again brings it back with all its OLD fields beside the new ones — fields the new archive does not
  name stay, each with its old `gridPosition`, so they overlap the new layout. The analysis diff lists only
  the new fields as «added» and warns about nothing `[C]`. **Only the BO itself comes back** `[C]`:
  `delete-business-object` also deleted the menu items that open it, removed every `BO` field of another BO that
  pointed at it (its records keep the stored ids, no read shows them) and dropped it from every composite's
  sources; none of that returns with the BO — an archive that needs them carries those menu items, fields and
  composite links again. A revived `BO` field that pointed at a
  dictionary removed by a ROLLBACK keeps the dead id: opening its options answers «… данный бизнес-объект не
  существует» `[C]`; a dictionary removed by `delete-business-object` stays resolvable and the options
  are simply empty `[C]`. Why the two removals differ is `[I]` (rollback deletes the dictionary hard).
  **So a new attempt of a rolled-back or deleted system needs NEW ids** — a new salt (0.7 case 4), never the
  seeds of the earlier attempt; to reuse a revived BO instead, delete its stale fields (`deletedFieldIds`,
  `MYBPM-UI-API.md` R1).

### BO groups on import — matched by `code` `[C]`

What a group line of the archive does to the stand's groups:

| archive group line | result |
|---|---|
| no `code`, new name | the stand group «Бизнес-объект» was **renamed** to the new name, BO put into it |
| no `code`, new name, unique `orderIndex` | the same group renamed AND moved to that `orderIndex` |
| no `code`, `name` = another existing group («Tests») | the same «Бизнес-объект» renamed to «Tests» — two groups «Tests» |
| two lines, no codes | both BOs in the same renamed group (the name of the LAST line) |
| `code` = an existing group's code, `name` / `orderIndex` = the group's own | BO in that group, nothing renamed |
| `code` = an existing group's code, another `name` / `orderIndex` | BO in that group, the group RENAMED and MOVED to the line's values |
| `code` new to the stand | a NEW group created — id = the line's `newId`, `code` kept |
| two lines, one existing code + one new code | each BO in its own group, one group created, nothing renamed (the existing line carried the group's own name) |

- **Groups are matched by `code`.** A line without `code` is written onto ONE fixed stand group (here
  «Бизнес-объект»; NOT the group with the largest `orderIndex`; why that one is `[U]` — do not re-probe
  it, a new group always gets a code) — name and
  `orderIndex` are overwritten. The name is NOT a key: the «safe recipe» «copy an existing
  group's name» works only because the name copied was that same fixed group's own name.
- The symptom «two groups → all BOs in «Справочники», renamed» is this same behaviour: group lines
  without `code`.
- **A code-matched line is NOT a safe pointer** — it rewrites the group's `name` and `orderIndex` to its
  own. Only a line that repeats both exactly leaves the group as it was.
- **Rollback deletes the imported BOs and a group the import CREATED, but does NOT undo a rename** — the
  rollback preview lists no `restoreItems` for the group. Repair by hand: `v2/business-objects/
  save-business-object-group` with the group object of `load-business-object-groups` and the old `name` / `orderIndex`
  («After the import — the stand-side calls» below).
- Stand groups made in the UI mostly have `code: null`; an archive can reach only
  a group that has a code. Giving an existing group a code is `save-business-object-group` with `code`
  (`verify-business-object-group-code` checks only that it is free) `[C]`: an archive with that code then puts
  its BO into the group. It is one-way — `code: null` is refused, so the group can never
  be code-less again. A group created now always gets a code `Gruppa__N`.
- **An import never deletes a group** `[I]` (the import client has no delete path, above): an archive without
  a group's line leaves it in place; only a rollback removes a group, and only one that import CREATED.

### Moving a system to another company or stand — what does not carry over by itself `[C]`

An export of one company imported into another applies cleanly and still loses things silently. Check each:

1. **Export everything the system uses**: the BOs with Структура + Права доступа + Скрипты, «Элементы меню»,
   «Аналитика» if used, and «Настройки» — company settings (audit trail, global methods …) travel only in that
   basket (§2 «The other company-settings kinds»); a BO-only export leaves them at the target's values.
2. **Before the import, on the target**: create the groups, departments and users the rights name (records, §3);
   give the options that script constants name the SAME codes as on the source — a constant travels as
   `optionCode` (§5d, 0S.6), and the built-in options of a new company (`Person.accessLevel`, `status` …) have no
   code until the BO is saved once in the constructor, which fills every missing option code from its label
   (`MYBPM-UI-API.md` R1). Compare the codes of both sides.
3. **At the analysis**: map every conflict onto the target's unit, keep every record line on «Только создание»
   (§8 above), and read the per-BO diff — a unit named `XXX` will be dropped from the rights.
4. **After the apply**:
   - every `SingleSelectRefCode` constant of every script has an `optionId` — one whose option code the target
     lacks comes without it, the script still translates and compares with an empty option at run time (an
     «only admins may …» check then refuses the admin);
   - every menu-item filter on a dropdown with its own options (`optionSource FROM_FIELD`) still holds the SOURCE
     option id as `value` — the item lists nothing; set each value to the target option with the same label and
     save the filter (`MYBPM-UI-API.md` §4 «Record filters»). A dictionary dropdown's value is the row code, and
     dictionary rows keep their ids, so those filters survive;
   - a BO whose code the target already had kept the target's id (§8 «Re-import»), a new one took the archive's
     — anything outside the archive that names a BO by id (links, integrations) is re-pointed by hand;
   - read the rights back and compare what each user sees on both sides.

#### After the import — the stand-side calls `[C]`

These settings do not travel (or travel only one way) and are set on the stand after the import — the calls
are in `MYBPM-UI-API.md`: a code for a code-less BO group or undoing a group rename (§5 «Verifying an import
through the API»); a code for a `TAB_GROUP` or any field (`save-business-field-code`, §5i «Tabs»); a lock on
a system field (§5i «System fields»); a SIGNATURE's phone and mass print form (§5i «The SIGNATURE widget»);
deleting a stray print-form copy (§5i «Print forms»); removing a card tab — `boTabs` only adds (§5k);
clearing a messenger link field (§5k); calendar event titles (§5l); «Зависимость от» / «Внутреннее поле» of a
`BO` field (§5h «С фильтром» и «Зависимость полей»). Deleting a field or a tab is the constructor's job
(R1); company settings that never travel (OTP department, Google Maps key, messenger BO / user lists) are set
on their «Настройки» pages (§5n).

---

# Part II — Block IDE scripts

Scripts are delivered as **paste-ready JSON**, not as code: the editor is a Scratch-like block IDE whose
interpreter is written in Java. This part covers the JSON schema, the delivery (paste) protocol, runtime
semantics of the built-in actions, and the business-process specifics.

**If your task is «write me a script», read §0S and nothing else.** It is the script counterpart of §0:
complete literal templates of every block and expression, the `actId` catalogue, the rules that break a
script silently, a whole worked example and a self-check list. §§9–16 are the reference material behind it;
§12a is a lookup table, opened only for a name 0S does not print.

---


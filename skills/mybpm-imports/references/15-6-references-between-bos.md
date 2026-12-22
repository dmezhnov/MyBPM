## 6. References between BOs

- Type `BO`, `viewType` SINGLE / TABLE / MULTIPLE, `oldRefBoId`, `boRefStruct{boInfo, fieldRefs,
  linkedFieldCode}`. A two-way link is a SINGLE↔TABLE pair joined by `linkedFieldCode`.
- **`oldRefBoId` ≠ the target's `oldId` is NORMAL** — not a bug.
- **M:N = two `TABLE` fields, each naming the other in `boRefStruct.linkedFieldCode`** `[C]`: BO A
  with `TABLE` → B (`linkedFieldCode` = B's field), BO B with `TABLE` → A (`linkedFieldCode`
  = A's field), both may be in ONE archive, `isKindAddForSelect:false`, `fieldRefs` = the other BO's unique
  «Код». The stand stores `linkedFieldId` on both ends (and lists the `TABLE` field in the
  constructor's `linkedBo.fieldsForLink`); its own export of the pair carries exactly these keys.
  On records:
  - **Adding is mirrored and APPENDS** `[C]` — linking A to B adds A to B's back field, and the
    back field keeps the records it already had. The same through the form cycle (UI) and the script-less
    `save-boi-value` cycle, from either side.
  - **Removing through the form/UI is NOT mirrored** `[C]` — the row's ⊖ in the card (it sends
    `saveType:"REMOVE"`) and a replace without the id both leave the owner in the removed record's back
    field. The two sides drift apart; remove on BOTH sides yourself.
  - **Removing through `save-boi-value` (MYBPM-UI-API.md §6a) EMPTIES the removed record's whole back field**
    `[C]` — its links to every other record are lost too.
    Never remove from an M:N field with `save-boi-value`.
  - The xlsx route is untested for M:N `[U]`.
- `fieldRefs` = the reference's display config («Выбрать поля для отображения»):
  `{fieldCode: {toShow, orderIndex, gridPosition}}`. In real exports the gridPositions are a flattened
  copy of the TARGET BO's layout; a synthetic non-overlapping stack imports fine. `fieldRefs` does **not**
  resolve Excel references (that goes through the target's unique field) but it **defines the Excel
  sub-columns**.
- How the stand serializes a hand-made linked pair: the SINGLE side lists the linked field in `fieldRefs`
  as `{"gridPosition":{…}}` with no `toShow` and `tableColToShow:false`; the TABLE side does **not** list
  the linked field and has `isKindAddForSelect:false`. A stand's SINGLE side may additionally carry
  `isReadonly:true, chosenAccessRight:true`. A generated pair differing in exactly these points behaves
  identically on import — irrelevant to the Excel link defect. `[C]`
- A hand-made plain TABLE reference (no `linkedFieldCode`) exports with `fieldRefs` of only the toShow fields.

### Person reference

Type `BO`, `boInfo{code:"Person", name:"Пользователи", boCategory:"BO"}`, `"oldRefBoId": ""`.
**The stand resolves a reference to `Person` by `boInfo.code`, not by `oldRefBoId`** `[C]`: `""`, the
source company's `personBoId` (an export from another company, with or without its `CompanyMetadataStructDto`
line) and the target's own id all import into a field that points at the TARGET company's `Person` and picks
its users; a re-export writes the target's `personBoId`. So a `Person` reference is never stand data — build
it without asking. **`boInfo` is mandatory on every `BO` field**: a `BO` field without it fails the analysis
with `INTERNAL_ERROR` «fieldStruct with type BO don't have boRef» `[C]`. `Department` / `PersonGroup`
references resolve the same way `[I]`. Platform default for a fresh Person reference `[C]`: `surname`, `name`, `email`,
`personGroup` are `toShow:true`, every other Person field false (phone, position, department, status,
accessLevel, adGuid, ad_employee_id, is_external, is_lang, person_avatar, phoneVerified). To show ФИО
only, write `email` and `personGroup` as explicit `toShow:false` — because import merges (§7).

### Built-in BOs

Codes `Person`, `Department`, `PersonGroup` are taken — a user BO coded `Department` failed import with
«Несоответствие типов объектов» `[C]`. **Never give them to a BO of your own.**

**A field on a built-in BO travels on that BO's export** `[C]` for `Person`, `[I]` for `Department` and
`PersonGroup`: the export basket offers the built-in BOs, and the export carries a `BoStructDto` for each —
`kind` `PERSON` / `DEPARTMENT` / `PERSON_GROUP`, no `boGroupOldId` (a built-in BO sits in no group, so the
archive needs no group line), every built-in field with its own `kind` (`PERSON_SURNAME` …) and
`"isSystem": true`. Add the new field entry to that line exactly as on any existing BO (0.7 case 1: a new
`newId`, `"kind": "GENERAL"`, `"isSystem": false`) and import it: the importer finds the built-in BO by its
`code` — the line's `oldId` need not be the stand's id — adds the field and leaves the built-in fields as
they are (fields the line leaves out stay too, §8). Delete such a field in the constructor or by
`deletedFieldIds` (`MYBPM-UI-API.md` R1).

**The line must carry its `kind`** `[C]`: a `Person` line WITHOUT `kind` passes the analysis, then the apply
erases the BO's kind — the company's «Пользователи» stop loading (`load-business-object-by-id` fails), and
the rollback and every later import fail on the same lookup; only a direct repair in the database brings it
back. Never build a built-in BO's line from the template of 0.4 either: it resets its header settings
(0.2a «To CHANGE a BO»). The form lint (0.10) stops a built-in code whose `kind` is not the built-in one.


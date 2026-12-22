## 7. Kanban — columns, the card template (API, constructor, archive), the board `[C]`

A kanban is two independent pieces:

1. **Columns** — switched on where the board is shown; the one confirmed place is a MENU ITEM:
   `boPages.isKanbanEnabled`, `kanbanIndex`, `listIndex`, `kanbanFieldId` (§4).
   **The BO's own registry needs no switch** `[C]`: opened from «Бизнес-объекты» it offers «Канбан по полю:
   <label>» per `DROPDOWN_SINGLE` and renders the board at
   `/business-objects/viewing-list/bo/<boId>/kanban-view?fieldId=<dropdown fieldId>&boId=<boId>&menuItemId=<dropdown fieldId>&businessObjectId=<boId>`.
   A local-list dropdown (`FROM_FIELD`) qualifies exactly like a dictionary one (`FROM_BO`) `[C]`:
   `v2/kanban/load-kanban-fields {boId}` lists both and the board shows the local options as columns.
   A reference field (`BO` / `CO`) and a panel registry offer no kanban view in the constructor `[C]`
   (`MYBPM-IMPORTS.md` 0.5c).
2. **The card** — per BUSINESS OBJECT and dropdown: `kanbanCardTemplates` on the BO. **Adding a `DROPDOWN_SINGLE`
   in the constructor or over the API makes the SERVER write a default card** `[C]` from the fields ALREADY SAVED on
   the BO: header = the first field, content = the other simple dynamic fields by `y` (not `TAB_GROUP`,
   `FULL_DATE`, `PERIOD` or the dropdown itself; natives such as `CREATED_BY` neither), footer = `PARTICIPANTS`
   (left out of the answer while that native is not on the form). **A dropdown saved in the same portion save as
   the other fields — a new BO built in one save — gets an EMPTY card** `[C]` (`load-kanban-template` answers
   empty `header` / `content` / `footer`): set it with `save-kanban-card-template`. **An imported BO gets
   none** — it carries `{}` unless the archive ships the template, so the
   view shows «cardTemplate is null». Three writers, all `[C]`: `save-kanban-card-template` (below), the
   constructor's card editor (it sends that same call) and the archive (`MYBPM-IMPORTS.md` §0.5c, keyed by the
   dropdown's CODE, the card fields by CODE with `locationType` + `archetype`). The API call and the archive also
   repair a BO broken so, records kept; the constructor's editor dies on such a BO with the same error (trap 61).

**Over the API** `[C]`: `v2/kanban/save-kanban-card-template` P `{boId, fieldId:<dropdown fieldId>}` B `{header,
content, footer, headerDelFieldIds, contentDelFieldIds, footerDelFieldIds}` → `""`. Items are the runtime shape
below, at least `{kanbanFieldId:"D-<fieldId>"|"N-<NATIVE_TYPE>", cardOrderIndex, fieldKind, type}`; the
`*DelFieldIds` hold such ids. It is a PARTIAL update: every listed item is set (zone + order), every id of the
`*DelFieldIds` that is not on the new card is removed, a field in neither stays. It creates the dropdown's entry
when there is none — the repair of «cardTemplate is null». An EMPTY body returns 200 and does nothing. The write
lands a moment later: `load-kanban-template` shows the new card a moment AFTER the call answered (the first read
right after it may still return the old one) `[C]` — read back until it matches. To REPLACE a card, list every
field of the old card that is not on the new one in `*DelFieldIds`; a field moved to another zone is just listed
in its new zone `[C]`. MCP connected → `kanban_card_save` does this.

**In the constructor** `[C]`: view chooser → «Канбан» (`…/editing/<boId>/kanban-editing`, «Канбан для выпадающего
списка с названием - <label>»): one column per option, the first one shows a SAMPLE card with a gear. Gear → dialog:
left = search + «Динамические поля» (the fields NOT on the card) + «Системные поля» (natives on the form), from
`load-kanban-card-fields {boId, fieldId}`; right = the card's header / content / footer. Drag a field into a zone,
between zones, inside one, or back onto the LEFT LIST to remove it (a drop on the empty space below the list does
nothing); the header holds ONE field (a second one pushes the first back). «СОХРАНИТЬ» / «ОТМЕНИТЬ» appear after the
first change; СОХРАНИТЬ = `save-kanban-card-template` with `cardOrderIndex` re-numbered 0.. per zone. Close = the
red ⊗.

**What the card draws** `[C]`:
- **A field of a tab the user may not see is dropped from that user's card** — a dynamic field and a system field (`CREATED_BY`) alike, through a tab group lying on such a tab too; with VIEW «никому» (the hidden «Системные» tab, R5 step 6) that is every non-admin, while an admin sees it. `load-bracket-kanban-cards` still returns the field to them: the client hides it, as the form does. Put on the card only fields of tabs open to its viewers.
- **A `CO` field draws another value of the chosen record, not its name**: where the registry shows the record's name, the card shows a value of another attribute of that record (e.g. its type); which attribute `[U]`. The constructor offers a `CO` all the same (`load-kanban-card-fields` lists only the fields NOT on the card yet). Show a `BO` field, or a text field a hook fills from the choice, on an open tab.
- MCP connected → `kanban_card_save` notes both.

**On the board** `[C]`: dragging a card into another column = `has-rights` P `{businessObjectId, boInstanceId,
type:"EDIT", boiPageType:"KANBAN"}`, then `v2/kanban/move-kanban-card` P `{boId, fieldId, optionId, instanceId}` B
`{}` → `""`, then `load-bracket-total-card-count` per column. The value is stored at once, and every such call runs
the dropdown's «Изменение поля» hook, a move into the same column included (R9 step 4).

**The template, as it goes into the BO's line of the archive** (`BoStructDto`, next to `dynamicFields`;
same block: `MYBPM-IMPORTS.md` §0.5c) `[C]`:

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

- Outer key = the CODE of a `DROPDOWN_*` field of this BO (one entry per field offered as a board);
  inner key = the CODE of a card field — a dynamic field (`DYNAMIC`) or a native type (`NATIVE`). Codes
  only, never ids. `locationType` `HEADER|CONTENT|FOOTER`; `cardOrderIndex` orders inside a location.
- `tools/make-probe-archive.bun.ts --kanban "Статус:HEADER=Наименование;CONTENT=Исполнитель,CREATED_BY;FOOTER=Комментарий"`
  writes exactly this for a NEW BO; add `--menu "…:BO@<code>@<name>!kanban=<dropdown code>"` and the
  same archive also switches the board on in a sidebar item. Ship it with R3.
- For a BO that is ALREADY on the stand: its line comes out of the struct export of R4a, the key is
  added and the line re-imported — **this works** `[C]` (it repairs an archive BO whose kanban and
  map die with «cardTemplate is null», §5l); keep the `kanbanFields` wrapper — without it the import is APPLIED
  and changes nothing. A constructor-made BO's export already carries
  `kanbanCardTemplates.<dropdown code> = {kanbanFields:{}}` (empty); the one-BO re-import updates the BO in place —
  same id, records kept `[C]`.
- `save-business-object-portion` does not carry the key (a full-DTO re-save changes nothing).
- `v2/kanban/load-kanban-template` answers `{boId, label, kanbanFieldId, cardTemplate:{header, content, footer,
  *DelFieldIds}, hasRights, options:[{id, label, code, color, orderIndex, hiddenInKanban}]}` `[C]`; no card on the
  BO for that dropdown = empty `header` / `content` / `footer` arrays (or a null `cardTemplate`).
- Runtime shape of a template item (what the kanban endpoints return, ids not codes):
  `{type:"KanbanCardFieldDynamic"|"KanbanCardFieldNative", coKanbanFieldId:null,
  kanbanFieldId:"D-<fieldId>"|"N-<NATIVE_TYPE>", label, cardOrderIndex, fieldKind:"DYNAMIC"|"NATIVE",
  isNotExistInBo:false, dynamicFieldType|nativeFieldType}`.
- The rest of `v2/kanban/*` (params `{boId, fieldId}`): `load-kanban-fields {boId}` →
  the dropdowns usable as columns; `load-kanban-card-fields {boId, fieldId}`; `save-business-field-option` (B one
  option DTO — a column's colour, «Скрыть из списка», order; §5b «Option colour») `[C]`; `move-kanban-card` (above);
  `load-bracket-kanban-cards` (body `{boId, dynamicFilters, nativeFilters, brackets, search, paging,
  ordering, state, kanbanFieldOptionId, kanbanFieldId}`).

### How the registry and the kanban sort — the request `[C]`

- The registry (`v2/business-object-instance/load-bo-instance-bracket-table`) and the kanban
  (`load-bracket-kanban-cards`) run the same query. The client sends `paging` as **`{limit:20, offset:0}`**,
  not `{page,size}`, and `ordering` as **`{archetype:null, fieldId:null, state:"UNSET"}`**, not `null`; both
  shapes are accepted. «Загрузить ещё» pages on with `offset` 20, 40, 60….
- An explicit `ordering` sorts by that field: `{archetype:"NATIVE", fieldId:"CREATED_AT", state:"DESC"}`, or
  `{archetype:"DYNAMIC", fieldId:<field id>, state:"ASC"|"DESC"}` — exactly what a click on a column header sends.
  `NATIVE UPDATED_AT` is **not** a valid ordering field (`IllegalArgumentException: No enum constant …`).
- **The default sort follows the FIRST registry column** (`tableColOrderIndex` 0), not `sortFieldId` `[C]`; on a
  BO with a UNIQUE field the server picks the unique one `[I]`.
- `v2/business-objects/save-bo-table-sort` takes its arguments in the **PARAMS** half (`{boId, fieldId, order}`);
  sent in the body it answers 200 and writes nothing. With params it writes `sortFieldId` (read back from
  `load-business-object-by-id`); `fieldId: null` clears it, the constructor clears it with `order: "UNSET"` and no
  `fieldId` (its «Список» view: the sort icon of a column cycles ASC → DESC → off, §5b). The ORDER OF A NESTED TABLE does follow it (§5i).
- **The registry REMEMBERS the sort a header click chose — per person per (BO, menu item)** `[C]`: the click sends
  `v2/bracket-filter/save-person-ordering`, and every later opening (navigation or F5) arrives sorted that way until
  another header is clicked; the search and the conditions are remembered the same way (§6c).
- A BO with **no** registry column answers `AccessDenied` «У Вас недостаточно прав на поля, которые выведены
  в реестр» even though every field has `accessForAll: true` — not rights, an empty column set. Trap 48.

Two related traps `[C]`:

- **`delete-bo-instance` takes `boInstanceIds` in the PARAMS half.** Sent in the body
  (`params {businessObjectId}`, `body {boInstanceIds}`) it answers 200 and deletes nothing; with both in
  params it answers `true` and the rows disappear. Trap 46.
- **A field that is not a registry column is invisible in `load-bo-instance-bracket-table`** — the row
  `values[]` carry only the `tableColToShow` fields, so you cannot read back what you wrote into a plain
  field there. Flipping `tableColToShow: true` (a one-key `editedFields` patch) makes both the column and
  the full-text `search` find it `[I]`.


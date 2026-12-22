## 5e. Sidebar menu items inside the archive (`MenuItemStructDto`) `[C]`

The cookbook templates and rules are 0.5d and 0.15. The export screen has a separate «Элементы меню» basket
(§2 «Taking a fresh export — the minimum»).

**The line.** One `MenuItemStructDto` per item, a group and its children as separate lines. Keys, in the
exporter's order: `menuItemCode`, `menuItemName`, `parentMenuItemCode` (absent on a root),
`boCode` + `boName` (BO items only), `iconName`, `orderIndex` (the exporter writes a float, `10000.0`;
an int imports fine), `boPages` (BO items only), `chosenAccessRight`, `needCountMenuItem`, `isPanel`,
`needHideInMobApp`, `bracketFilter` (BO items only), `menuItemType` (what `needHideInMobApp` / `needCountMenuItem`
`true` do is not known yet `[U]` — §18; ship `false`). The line has **no id of any kind** —
not the menu item's own, not the BO's, not the parent's.

- `menuItemType`: `GROUP` | `BO` confirmed. The client enum is `BO_MANAGER COMPANY_MANAGER BO SETTINGS
  ANALYTIC REPORT GROUP PROCEDURES` (there is no `OTHER`). The UI itself creates only `BO` and `GROUP`
  items; `ANALYTIC`, `BO_MANAGER`, `COMPANY_MANAGER`, `SETTINGS` are the built-in items, one of each per
  company; `REPORT` belongs to operative reports, which have their own export basket
  (`MYBPM-UI-API.md` R4a). None of those was shipped in an archive `[U]`.
- `menuItemCode` is the menu item's `code` on the stand (`v2/menu-item/load-nav-items` returns it as
  `code`; the sidebar kebab «Изменить код» edits it). Items made in the UI get a transliteration plus a
  random tail (`GruppatqrXI0InJC5abW8w`) or the transliteration alone (`Kanban_iz_arhiva__proba_`), so a
  stand code is read off the stand, never derived.
- `boPages` is the API's `boPages` (`MYBPM-UI-API.md` §4) **with `kanbanFieldId` replaced by
  `kanbanFieldCode`**. The importer resolves the code into the real field id (the `newId` of the archive's own
  field) and adds `timelineFieldId: null` if the archive does not mention it.
- `parentMenuItemCode` is resolved the same way: the child gets `parentId` = the group's new id. Whether a
  re-import with ANOTHER `parentMenuItemCode` moves an existing item is not known yet `[U]` — §18.
- A `GROUP` line (no `boPages`, `bracketFilter`, `boCode`, `boName`, 0.5d) is stored with `boPages: null`.
- `bracketFilter` = the item's record filter, `{boCode, type: "MENU_ITEM", brackets}`. **Its shape
  differs from the API's** (`MYBPM-UI-API.md` §0U R6.5, arrays): here `brackets` and the filters inside
  are MAPS keyed by 8-character ids. A non-empty filter — «only records I created»:

  ```json
  "bracketFilter":{"boCode":"TestSumProcess","type":"MENU_ITEM","brackets":{
    "fx5mBogt":{"parentTreeIds":{},"order":0,"connectionType":"AND","notType":"DEFAULT",
                "dynamicFilters":{},
                "nativeFilters":{"iLWNZjcz":{"type":"CREATED_BY","isCurrentUser":true,
                                            "isEmptyValue":false,"orgUnitIds":{}}}}}}
  ```

  An empty filter (`brackets: {}`) still makes the stand create a bracket-filter record for the item
  (`bracketFilterId` is set). **A NON-empty filter imports whole** `[C]`, `dynamicFilters` included — an
  entry has the same shape as a field filter (0.5 «A record filter on the field
  TRAVELS»: `{"ajW7xfc8": {"fieldCode": "Tekst", "type": "INPUT_TEXT", "value": "фильтр", "numberFrom": 0,
  "numberTo": 0, "isCurrentUser": false, "isEmptyValue": false, "boiIds": {}, "fromFieldCodes": {}}}`); the
  BO may ship in the same archive, and `v2/menu-item/load-bracket-filter` returns the bracket ANDing its
  filters. A `DROPDOWN_SINGLE` entry on a dictionary field takes `value` = the dictionary row's `code` and the
  item's registry shows only those records `[C]` (example in 0.15 «One BO, several items»). A dropdown with its own options
  (`FROM_FIELD`) keeps `value` = the option id AS EXPORTED: imported into another company, where the options get
  new ids, the filter matches nothing `[C]` (§8 «Moving a system to another company»). `fieldCode` is resolved to the field id of the (new) BO, and the map keys are free
  8-char ids that become the ids of the bracket and of each filter as they are.
- **A menu line may reference a BO that is not in the archive**: an export of menu items carries no BO
  line for the items' BOs. Such a line relies on the BO already being on the stand, by `boCode`.
- Line order: an export may list a child BEFORE its group, so the importer probably tolerates any order
  `[I]`; a generated archive puts the group first, the order proved on import.

**The analysis step sees menu lines** `[C]`. `load-import-bo-infos` lists each one next to the BOs, with
`boCategory: null` and `structTypes: ["MENU"]` (the BO line: `["STRUCTURE"]`). `load-import-bo-record`
fills `menuInfo` instead of `structureInfo`:

```json
"menuInfo":{"type":"BO","displayName":"Проба канбана из меню","oldDisplayName":null,
  "parentMenuItemCode":"Proba_menu","boCode":"Proba_menu_bo",
  "boName":"Проба меню БО","iconName":"man-with-company","menuItemState":"CREATE",
  "changedAspects":["display_name","linked_bo","parent_menu_item","icon","bracket_filter","bo_pages","order_index"],
  "changeDetails":{"parent_menu_item":"Proba_menu","linked_bo":"Proba_menu_bo"}}
```

**A `menuItemCode` that already exists is UPDATED IN PLACE** `[C]`: the item keeps its id and its
`bracketFilterId` and takes the line's name and order; no second item is created. The dry run reports
`menuItemState: "UPDATE"` with `oldDisplayName` = the current name and
`changedAspects: ["display_name","order_index","bracket_filter","bo_pages","linked_bo"]` — the last three
listed even when they did not change, so `changedAspects` is not a real diff for them (why a stand code is
never reused: 0.5d).

**Rollback removes menu items too** `[C]`. `load-import-rollback-preview` lists in `deleteItems` the BO
(`category: "BUSINESS_OBJECT"`, `code: "<boCode>#BUSINESS_OBJECT"`) and every menu line
(`category: "MENU"`, `code: "<menuItemCode>#MENU"`, `structTypes: ["MENU"]`); `rollback-import`
answers `{"type":"ROLLED_BACK"}` and the BO and the menu items are gone.

**Icons** `[C]`: `iconName` is stored exactly as shipped and never validated (0.5d) — a made-up name passes
the dry run clean. The frontend fetches `<ns>:<name>` as `/assets/icons/<ns>/<name>.svg`, so «a valid
icon» = «that file exists»: all 1153 names of 0.16 answer 200. Both namespaces are in live use
(`phosphor:house`, `menu-item:022-presentation`).

**Rolling back an UPDATE restores a snapshot, and the stand may pick the wrong import as «latest»** `[C]`
— the rules: `MYBPM-UI-API.md` §5 «Rollback trap». The preview of an import that UPDATED a menu item lists
`restoreItems` (`action: "RESTORE"`, the BO and the menu line) and no `deleteItems`; only the import that
created them lists `deleteItems`.

**Menu access rights travel** `[C]`: an item with view limited to one
group exports `chosenAccessRight: true` + `accessGroup` (`{denyAll:true, all:{…}, view:{denyAll:true,
orgUnitIds:["G-<id>"]}, …}` — the `AccessStructDto` action shape) and one `ExportStructInstanceDto` per
group (`boCode:"PersonGroup"`); the import applies it (an item reset to «всем» gets the group back).
Calendar and timeline views: the 0.15 table.


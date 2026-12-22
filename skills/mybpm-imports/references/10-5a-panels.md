## 5a. Panels (панели) `[C]`

- `category: "BO_PANEL"`, everything else the shape of a plain BO — no panel-specific key anywhere in
  `BoStructDto` (`dictionaryFields: []`, `nativeFields: {}`, `boTabs: {}`, `bos: []`).
- **A panel's content lives in `dynamicFields` as `type: "BO"` entries** — registry widgets. Per entry:
  `oldRefBoId` (the target BO), `boRefStruct.boInfo{code,name,boCategory}`, `viewType: "TABLE"`,
  `isKindAddForSelect: true`, `isHeightDynamic: true`, `isReadonly: true`, `gridPosition.rows: 6`+.
  A hand-built archive with just those keys imports and the stand resolves `oldRefBoId` to a live BO
  (`tools/make-probe-archive.bun.ts --category BO_PANEL --field "Метка:BO@<boId>@<boCode>"`).
- What a REAL panel adds on top: `boRefStruct.fieldRefs` — one entry per
  field of the target BO with `toShow` / `orderIndex` / `gridPosition`, i.e. the widget's column layout —
  and `bracketFilter` (`{boCode, fieldCode, brackets{…}}`), which is what turns a registry into «Мои
  встречи»: `nativeFilters{type:"CREATED_BY", isCurrentUser:true}` OR a `dynamicFilters` entry on a
  Person field with `isCurrentUser: true`. A hand-built `fieldRefs` (codes of the target's fields, `toShow`,
  `orderIndex`) imports and gives the widget its columns `[C]`; a `bracketFilter` on a `BO` field
  travels too (§3 «Reference fields — «С фильтром»…» `[C]`), the `isCurrentUser` variant is unverified `[U]`.
- **`readFromRegistry` — registry or a picked list** `[C]`. Absent / `null` / `true` = the widget shows the WHOLE registry of the
  referenced BO (the default — the export omits the key then); `false` = an ordinary reference table that
  holds only the records put into it, saved in the panel's record, which is per user (its id is the
  viewer's `personId`). The import keeps each of the three values as given. Give every widget
  `boRefStruct.fieldRefs` with at least one `toShow: true` (the generator's `!show=<codes>`): a widget with
  no columns renders empty. Through the constructor the box can be turned OFF but not back ON (a server
  defect) — `MYBPM-UI-API.md` §5h «Читать из реестра».


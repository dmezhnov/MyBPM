## 5b. Composite objects (составные объекты) `[C]`

A composite object unites the records of several BOs into one registry; in an archive it is a single
`BoStructDto`, `category: "BO_COMPOSITE"`, `kind: "GENERAL"`. An export of one composite
holds exactly 3 objects — `CompanyMetadataStructDto`, one `BoGroupStructDto`, one `BoStructDto` — and no
`AccessStructDto`.

- **`bos: [{code, name, boCategory}]`** — the source BOs, referenced **by CODE only**, no id and no
  nested DTO. The importer looks them up **by code — first among the lines of the archive itself, and
  otherwise on the stand** `[C]` (both import routes) — and writes the real `boId`s into the live `links`. So a composite and the BOs it joins
  can travel in ONE archive, in any line order (composite first also analyses clean).
- **A `boFieldCodes.fieldCode` that no source BO has CRASHES the analyzer** `[C]`. Not a
  readable error — the import goes `status: "INTERNAL_ERROR"` and `load-import-data.error` carries a Java
  stack trace: `Optional.orElseThrow` in `StructureImportAnalyzer.fieldCodeToId` ← `analyzeFieldStructs`
  ← `analyzeCoStruct`. **Every `fieldCode` of every `boFieldCodes` entry must
  exist in that source BO** — check it before shipping, the platform will not tell you which one is
  missing. Presumably the same crash when the source is on the stand and the code is wrong `[I]`.
  - **`name` is not used for matching** — only `code` is. A code that matches nothing makes the analysis
    fail with **«В Составном объекте не достаёт БО»** in the «Ошибки» tab, and **ПРИМЕНИТЬ is not
    blocked by it**; drop the import instead of applying a composite with a missing source.
    **`load-import-errors` DOES report it** `[C]` (read it against the right import — another
    import's errors look empty): one record per missing source,
    `{ownerBoInfo:{code,name,boCategory:"BO_COMPOSITE"}, requiredBoInfo:{code,name,boCategory},
    errorType:"CO_UNSATISFIED_DEPENDENCY"}` — `requiredBoInfo.code` names exactly the code to fix.
    So the API route needs no UI dialog to see it (`MYBPM-UI-API.md` §5, the dry-run validator).
  - One cause of that error: **a BO code is cut to 30 characters**, so a name whose transliteration
    runs past 30 characters gets a truncated code, possibly with a trailing underscore. Always READ the source codes off the stand
    (`load-business-object-by-id → code`), never transliterate them by hand.
- **Each entry of `dynamicFields` carries `boFieldCodes: [{boCode, fieldCode}]`** — which field of which
  source BO feeds this composite attribute. One entry = a «простой атрибут», two or more = a «составной
  атрибут» (the live API expresses the same relation as `links: [{boId, fieldId}]`, see
  `MYBPM-UI-API.md` §5e).
- The rest of the field DTO is an ordinary dynamic field (`type: "INPUT_TEXT"`, the full boolean set,
  `boRefStruct.fieldRefs: {}`, `linkedCoSettings: {}`); `nativeFields`, `dictionaryFields`, `boTabs`,
  `printForms` are all empty. There is no layout — a composite has no form: its fields carry no
  `gridPosition`, no `tableColOrderIndex` and no `removeType`, and an archive generated without them
  imports fine `[C]`.
- **An attribute may be of any field type** `[C]` — every field type except `CO` itself, which was not tried
  as an attribute `[U]`; the import keeps the type. Give a typed attribute the per-type settings of its
  FIRST source field, copied — options with fresh ids (`fieldOptionsStruct`), `oldRefBoId` + `boRefStruct` of a
  reference, `questionnaires`, `progressSteps`, `fieldTabs`, a checklist's `defaultValue`, `params`; the stand keeps
  that payload as given. **It does not drive what the registry shows**: each cell of the composite's registry
  comes from the SOURCE record's own field, so a dropdown, radio or checklist shows the option of its source even
  when the attribute's option list lacks it. Different option sets per source are therefore harmless. **Keep one
  type per attribute**: the platform refuses to merge fields of DIFFERENT types into one attribute
  (`IllegalFieldType`, `MYBPM-UI-API.md` §5e) `[C]`; what an import does with such `boFieldCodes` is not known `[U]`.
- **A registry column is an attribute with `tableColToShow: true`** `[C]` — 0.9 rule 15 holds for a composite too:
  with none its registry answers `AccessDenied` to everyone. `STATIC_TEXT` and `TAB_GROUP` may be attributes but are
  never shown. A source not linked to an attribute leaves its cell empty.
- **An export of a composite gives every attribute a fresh `newId`** `[C]` — the payload is otherwise the archive
  as imported (`boRefStruct.boInfo.name` becomes the target BO's name). Never match export ids against stand ids.
- **A plain BO holds composite rows through a `CO` field** (`refBoId`/`oldRefBoId` = the composite) `[C]`; its
  table shows the composite's attributes and may hold rows of any source; through the API its value is
  `["<source boId>-<boiId>", …]` (`MYBPM-UI-API.md` §5e, §6b).
- **Generator**: `tools/make-probe-archive.bun.ts --category BO_COMPOSITE`
  `--source "<код БО>:<Имя>[:<категория>]"` (repeatable) and
  `--co-field "Метка:TYPE=<boCode>.<fieldCode>[+<boCode>.<fieldCode>…]"` (repeatable) — one link makes a
  «простой атрибут», two or more a «составной». It refuses a `--co-field` naming a BO no `--source`
  declares. Both import routes work end to end `[C]` (`MYBPM-UI-API.md` §5e).
- The import dialog labels the node **«Составной объект/<имя>»** and lists the attributes under
  «Добавленные поля» like any other BO; `load-import-bo-infos` returns `boCategory: "BO_COMPOSITE"`.
- What a re-import of a composite does to an attribute it relabels or no longer lists, or to a source it drops, is
  not known yet `[U]` — §18 (an import never deletes, §8, so a dropped attribute most likely stays `[I]`).


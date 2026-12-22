## 1. Zip layout and parsing

**§1–§8 are the reference behind §0 — open one only when a §0 step names it or your case is not in §0.** A build
from a spec reads §0 and nothing else of Part I.

- File name `MyBPM-export-<tenant>-v<build>-<YYYY-MM-DDTHH-MM-SS>.mybpm.zip` (timestamp ALMT). The outer
  name is free on import. `[C]`
- Members: `data-<ts>/0000001.mybpm` and `data-<ts>/metadata.mybpm` (= `objectCount-N`). The inner
  `data-<ts>` folder name is part of the format. `[C]`
- `0000001.mybpm` is **JSONL — one DTO per line**. `JSON.parse` / `json.loads` of the whole member fails
  («Extra data»). Recipe: `unzip -p <zip> 'data-*/0000001.mybpm'`, parse line by line, select the line
  whose `code` is the wanted BO (`BoStructDto`, display name in `name.rus`). `[C]`
- Line order: `CompanyMetadataStructDto`; then each `BoGroupStructDto` followed by its `BoStructDto`(s);
  `AccessStructDto` / `ScriptDef` optional (absence of the access DTO = default access); sidebar menu
  items (`MenuItemStructDto`, §5e) come after the BOs; company-global methods are their
  `ScriptDefStructDto`s followed by one `CompanyGlobalMethodsStructDto` (§5d «Company-global methods» —
  importing it REPLACES the stand's whole list). A one-BO export
  = 3 lines + its `AccessStructDto` if any. `[C]`
- **A report group** (the export page's «Аналитика» basket) is one `ReportGroupStructDto` line `[C]` — the
  general group:
  `{"@class":"kz.greetgo.mybpm.reg.structure.model.dto.ReportGroupStructDto","groupKey":"GENERAL","name":"Общая группа","nameEng":"General group","nameKaz":"Жалпы топ","nameQaz":"Jalpy top","isGeneral":true}`.
  What an import does with it is unverified `[U]` — leave such a line out of an archive you build; in an
  export you amend, keep it as it is.
- `CompanyMetadataStructDto` carries the company ids `personBoId`, `departmentBoId`, `personGroupBoId`
  (different per company). It has **no** stand host/URL, so record the stand URL in project memory.
  CompanyMetadata ids copied from another company import fine, and the line can be left out. `[C]`
- **`CompanyMetadataStructDto` is OPTIONAL** `[C]`: a **2-line**
  archive (`BoGroupStructDto` + `BoStructDto`, `objectCount-2`, no access DTO) analyses with an empty
  error list and applies. A `Person` reference does not need it either — it resolves by `boInfo.code`
  (§6 «Person reference»). `[C]`
- **An export mints fresh ids every time** `[C]`: a BO's `oldId`, its fields' `newId`s, its options' `newOptionId`s
  and a group's `newId` differ in every export of the same object; only a group's `oldId` is its stand id. So
  `boGroupOldId` only ties the lines of ONE archive together, and the importer matches groups by `code` and an
  exported BO by its `code` (§8).
- **The stand keeps the archive's `oldId` as the BO's real id** when no BO of the company has that `oldId` or that
  `code` `[C]`; a BO whose code the company already has is merged into it and keeps the stand's id (§8) — it appears verbatim in the
  registry URL and comes back from `v2/business-objects/load-bo-id-by-code`. Deterministic ids therefore address the same BO on every
  re-import — one more reason to seed them, never randomise; the build salt of 0.7 keeps two builds from scratch apart.
- **A generated archive may be STORED (zip method 0)** `[C]` — the importer accepts it; no compression
  needed (a self-contained writer: 0.11 «Zipping by hand»). Optional accelerators if `tools/` is available:
  `tools/make-probe-archive.bun.ts` builds it (deterministic sha256-seeded ids, `--with-metadata` adds
  `CompanyMetadataStructDto`), `tools/api-import-structure.bun.ts` ships it (the calls: `MYBPM-UI-API.md` §5).
- Use **deterministic ids** in a generator (e.g. sha256 of a seed) so a re-import updates instead of
  duplicating.


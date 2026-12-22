## 20. Open questions — records

Every record-import behaviour this part relies on is `[C]`; these are open and NOT relied on:

- `[U]` Cell formats of `TIME`, `CHECKLIST`, `FILE_UPLOAD`, a
  `*_LANG` text, an HTML `TEXTAREA`, `QUESTIONNAIRE`, `GEO_POINT`, `PROGRESS_BAR` (19.1) — check: set each on one
  record on the stand, export with listed `boFieldIds`, re-import the edited export, read back.
- `[U]` Whether a file can delete or archive records — check: look for a state column in the template and in
  `load-bo-import-details`.
- `[U]` Whether a file can create DEV (test) records — check: look for an import in the «Тестовые» registry.
- `[U]` Whether a file sets a record's participants — check: look for such a column in the template.
- `[U]` A rollback of an APPLIED records import (`MYBPM-UI-API.md` §0U R7) — check: look for a `bo-transfer` rollback call and
  a rollback control in the import log, try it on a probe BO.

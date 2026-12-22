## 18. Open questions

- SIGNATURE: what clears `signFieldUnsupported` («такой-же тип подписания») on a referenced BO — nothing on
  the stand does (`MYBPM-UI-API.md` §5i), so only the vendor can answer; until then `massPrintFormCodes`
  never survives an import (§0.13 «SIGNATURE round-trips»).
- `[U]` Whether a reference to an ordinary user BO of the stand also resolves by `boInfo.code` with a foreign or
  empty `oldRefBoId`, as a `Person` reference does (§6) — check: export a BO with such a reference from one company,
  import it into another that has a BO of the target's code, read the field's `refBoId`.
- The storage format of a `Date` constant, and which output each swapped `DatePattern` label really gives.
- Whether a CO element's `#Сохранить` stores the SOURCE record, and whether `F-ADD` on a CO field accepts
  a record of a BO that is not one of the composite's sources.
- `[U]` A re-import of a fresh export with one field's `type` or `code` changed (same `newId`), or the BO's
  `category` changed (same `oldId`) — check: import it, read `load-business-object-by-id` `formFields[]` / `boCategory`.
- `[U]` A composite re-import with one attribute relabelled and one dropped, or a source dropped — check: import,
  read the composite's fields in `load-business-object-by-id`.
- `[U]` Scalar `defaultValue` / `defaultValueMap` (text, number, date, checkbox) — check: set one in the
  constructor, export, re-import onto a copy, open «Добавить» and read the draft value.
- `[U]` A key that sets the order of dictionary rows in a dropdown (0.5b) — check: ship rows with an `orderIndex`
  at the line level, open the dropdown.
- `[U]` Whether a re-import UNWIRES a hook it omits / nulls in `workScripts`, or REMOVES a local method it
  drops from `methodScriptIds` — check: re-import so, read `load-bo-scripts` and `list-local-methods`.
- `[U]` A process's local methods in `methodScriptIds` of `BoProcessVersionsStructDto` — check: create one with
  `bo-process-editor/create-local-method` `P {boProcessId, methodName}`, call it from a Script figure, export.
- `[U]` Form timers: whether they fire, and their keys in the typed struct — check: arm `createTimer` 1 min on a
  DEV process, watch `load-process-steps`; export and read the `FigureFormStruct`.
- `[U]` Renaming a global or local method (same `scriptId`, new `methodName`) — check: re-import so, run
  `translate-script` on a caller.
- `[U]` Whether a re-import with another `parentMenuItemCode` moves an existing menu item, and what
  `needHideInMobApp` / `needCountMenuItem` `true` do — check: re-import so, read `v2/menu-item/load-nav-items`
  and the sidebar on the web and mobile clients.
- `[U]` Rights flags head / employees / department / parent-child department (§7) — check: a second non-admin
  login, one flag at a time, count the records it sees.
- `[U]` Settings kinds `TELEPHONY`, `IN_MIGRATION`, `OUT_MIGRATION`, `APPEARANCE` (§2) — check: needs a stand with
  a telephony provider / Kafka; export, re-import, read the settings page.
- `[U]` Run time of `#Удалить` / `#Архивировать` / `#Восстановить` / `#Дублировать` (§12a) — check: a BUTTON
  script on a probe BO calling each, then read the record's state in the registry filters.

---

# Part III — Records (instances) as Excel

Records never travel in a structure archive: a `.mybpm.zip` carries the SHAPE of a business object, an
xlsx carries its ROWS. The transport — the registry's ⋮ «Импорт из .xlsx» / «Экспорт в .xlsx» and the `v2/bo-transfer`
routes — is in `MYBPM-UI-API.md` §6 and §0U R7; **this part is the file itself**.


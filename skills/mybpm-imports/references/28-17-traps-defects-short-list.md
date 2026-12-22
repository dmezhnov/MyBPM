## 17. Traps and defects — the short list

Archive:
1. `dynamicFields` is an object, not an array.
2. `0000001.mybpm` is JSONL — never parse the whole member.
3. An export contains only what was selected, and only as of that moment.
4. Import MERGES: to unset something write the flag `false`, never drop the key.
5. An `AccessStructDto` REPLACES the stand rights, group ids included (`G-<id>` of the target stand); an
   archive without it leaves them alone, it does not wipe `orgUnitIds` (§8).
6. A group line WITHOUT `code` renames one fixed stand group and all BOs land there; groups are matched
   by `code`, never by name (§0.3, §8). Rollback does not undo the rename.
7. `removeType: STRIKETHROUGH` is on every field and means nothing.
8. `oldRefBoId` never equals the target's `oldId` — not a bug.
9. Built-in codes `Person` / `Department` / `PersonGroup` are reserved; a clash fails the whole import, and a line of the built-in
   BO itself without its `kind` breaks the company's users (§6 «Built-in BOs») (`Company` — the
   «Аккаунт» BO, invisible to every login but `root` — never use it either; whether it clashes is `[U]`).
10. The form grid compacts vertically — holes are eaten and rows drift.
11. A STATIC_TEXT section heading must not repeat a field name (breaks Excel import).
12. `required + readonly` together makes a record unsavable.

Scripts:
13. `wl-copy` without `--type text/plain` → the paste is silently ignored; a script ending in `wl-copy`
    hangs its caller.
14. A method hat never pastes; an entry point in the clipboard blocks method pastes.
15. A body paste types every parameter as a number — string parameters need `'' Concat param` first, or
    assignments vanish without an error.
16. Parameter carriers «Переменная №N» can bind arguments to the wrong roles (only non-commutative probes
    catch it); the server `paste` always makes them, initialised to 0 — write a method body that reads its
    parameters by `apply-update-cmd` instead (`MYBPM-UI-API.md` §5g).
17. The IDE regenerates every id — diff structurally (id-free pseudocode), never by key.
18. "No red in the IDE" proves nothing; structural equality proves nothing about runtime.
19. Never compare numbers with `Eq` (scale-sensitive); `0/100` prints as `0E-30`.
20. `#Подстрока` with `start >= end` returns the whole string.
21. `#Заменить` is literal, not regex; a broken regex silently returns `Нет`; never backslash a letter.
22. Test a boolean as a bare condition — shorter than `Eq <Boolean>` (which also works, §15).
23. Expressions must be a strict TREE, never a DAG (each expression referenced exactly once — the IDE warns
    «…операнд номер 1, который уже ранее использовался»), and a variable name is unique across the whole
    METHOD, foreach element names included.
24. Never re-paste a whole script "just in case" — it reverts every IDE edit made since the dump.
25. Never assume a primitive is missing — ask for a palette screenshot. Never guess an actId — have the
    user build the block and copy the JSON. The palette
    need not be guessed at all: §12a is the complete catalogue, read off the stand.
26. **An enum value the server does not know bricks the BO** `[C]`.
    A script def is stored as sent — `apply-update-cmd` (and, by the same storage, an archive) writes
    e.g. `"opType":"GreaterEq"` without complaint. From then on the server cannot decode the BO's script
    module: `translate-script`, `load-script-def`, `load-bo-scripts` of EVERY version (work included),
    `load-bo-script-versions`, `apply-update-cmd`, `undo`, `delete-local-method` and
    `remove-bo-script-version` all answer `IllegalArgumentException: No enum constant …OpType.GreaterEq`
    — so the bad value cannot be overwritten either. Other BOs' scripts keep working. No API or import repair exists — deleting the BO leaves its script module behind,
    still broken; `save-bo-scripts`, `copy-bo-script-version`, `unset-in-work-version` and a blind
    `apply-update-cmd` that `Set`s `blocks`/`expressions` to `{}` all decode first and fail; a structure import
    carrying the BO's scripts is refused at `apply-import` with the same 500 while the BO exists (import status
    stays `ANALYZED`; a structure-only archive of the same BO applies), and after deletion it applies — the BO
    comes back under its old id with a new script version — yet the versions still do not decode, and on that live BO the re-wiring calls and an archive with the broken module id as prefix fail the same. It needs
    the vendor: changing that `opType` value on their side (`GreaterEq` → `MoreEq`) repairs it `[C]` (`MYBPM-UI-API.md` trap 49). Hence: every enum-typed key (`opType`, `exitType`, `exprValueType`,
    `constType`, block/expression `type`, `varType`) takes ONLY a value listed in §10–§12a — a
    string-typed key (`actId`, `enumValue`, `varName`) is safe to get wrong, the validator reports it.
    **A wrong SHAPE is the same trap** `[I]` (not reproduced on purpose — it is unrepairable):
    `ExprCall.args` written as `{"<paramId>":"<exprId>"}` (a string) instead of
    `{"<paramId>":{"exprId":"<exprId>"}}` in a COMPANY-GLOBAL method left the global module undecodable
    («Failed to decode 'ScriptModuleDto'») — the «Глобальные методы» list stopped loading, every process's
    `validate-def` failed and figure scripts could no longer be edited. Copy every object-valued key
    (`args`, `argExprIds`, `branches`, `more`, `params`, `valueType`) from §10–§11 exactly.
27. **A record written through the plain record API runs no script** `[C]` — hooks and field
    scripts run only inside the form controllers (`MYBPM-UI-API.md` §6b). Testing a hook with
    `save-boi-value` shows «nothing fired» and proves nothing.
28. **A test script version runs only on test (`DEV`) records** `[C]` — a freshly wired test version looks
    dead on ordinary records until `in-work-bo-script-version`.
29. **«Закрытие» writes into the saved RECORD, not into the draft being discarded** `[C]` — and it does not
    run on save. Do not use it to «undo» the form; do not expect it after СОХРАНИТЬ.
30. **An import of scripts onto an existing BO with an EMPTY script module fails** `[C]` — `apply-import`
    answers «Нет скриптов для экспорта у БО с кодом …», the import stays `ANALYZED`, its process never
    runs (§5d «Local methods travel»). Check the `apply-import` answer before polling.
31. **One `translate-script` coincided with a ~30-s 502 of the whole stand** `[U]` cause (a
    hook whose only statement calls a local method, `BlockAssign` + `ExprCall`, args `{}`). Not repeated.
32. **A `DROPDOWN_SINGLE` without a kanban card template kills the map and the kanban** `[C]` — an
    archive BO with `kanbanCardTemplates: {}` and a dropdown answers «cardTemplate is null» in its «Карта» view,
    its kanban and the constructor's kanban editor once it holds a record. Ship a template per dropdown (0.14);
    a re-import with one repairs the BO.
33. **The registry «Группировка» is dead** `[C]` — the server answers 404 to its data calls;
    `isGroupingEnabled` / `groupingInfo` store and travel but nothing renders (§2 «BO views»).
34. **An import of «Выставление сервисов» replaces the whole list; its rollback leaves dead rows** `[C]`
    — §2 «Exposed services».
35. **A freshly created BO's first script version is blind for a few seconds** `[C]` — right after the BO is
    created, the one version `load-bo-script-versions` returns has an empty `load-bo-def-list`, so every field act
    written then fails `translate-script` and the hook cannot be published. Wait until the list fills, then write
    (or re-translate) in that same version (`MYBPM-UI-API.md` §5o, trap 68). A BO whose scripts came in by archive
    is not affected.
36. **A service file answer needs a file name with a known extension** `[C]` — `x.xyz` or a bare `x`
    fails with `NoFileMimeType` inside the «Создание» script and the service answers 500; with a known extension
    the response Content-Type is taken from it, not from RESULT_CONTENT_TYPE (§2 «Exposed services»,
    `MYBPM-UI-API.md` §5o, trap 69).
37. **A company-settings import replaces some kinds, merges others and only half-overwrites AUDIT_TRAIL** `[C]`
    — OFFLINE / MOBILE / LANGUAGES / SCRIPT_SETTINGS replace (a language left out of the map is switched
    off), PHYSICAL_REMOVAL upserts and never removes, AUDIT_TRAIL overwrites the FIRST audit row whatever its journal,
    MESSENGER does nothing without a connected messenger. Ship a kind only from a fresh export of the target stand
    (§2 «The other company-settings kinds»).
38. **On a test (`DEV`) record a script's link fields hide every ordinary record** `[C]` — `BO` and `CO`
    collections read empty (`F-COUNT` 0), only DEV children are seen; a script that «finds nothing» on a test
    record may be right. Test link logic with DEV children or on an ordinary record under the work version (0S.7).
39. **A child's field written by a script is lost when the parent form is cancelled** `[C]` — it is stored
    only with the parent's save, unless the script calls `#Сохранить` on the child, which stores it at once,
    cancel or not (0S.7).
40. **Re-importing a stand export onto the BO it came from is not a no-op** `[C]` — it ADDS a copy of every
    print form (forms are matched by `newId`, which every export renews), clears a SIGNATURE's phone and never
    brings back `massPrintFormCodes`; a rollback of it adds yet another print-form copy (0.13 «SIGNATURE
    round-trips», «Print forms»; `MYBPM-UI-API.md` §5 «Rollback trap»).

Records (Excel): the traps of that format live in `MYBPM-UI-API.md` §11 (8 — numeric cells, 9 — header
detection, 10 — never index columns by position, 13 — the SINGLE-side link column) and are not renumbered
here; the rules themselves are §0X.4.


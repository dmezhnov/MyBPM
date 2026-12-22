# MyBPM — what you feed a stand: archives, scripts, records

**STOP — read before you write a single line.** This file is about 6000 lines and the user's spec may be
several pages. A file built after reading the first few hundred lines is filled in from memory, and memory
gets the names wrong: the importer then rejects the file or silently drops what it does not know.

1. **Read the user's spec in full** — every page, every table. An object or field you did not read is a
   missing row of the build. A PDF read by page ranges: keep calling until the last page — «pages 1–5» of
   a 7-page file is not the spec. **Already opened the spec together with this file, before you saw this
   line?** Then you stopped at the range you guessed: call the reader again for the NEXT pages (e.g. «6–20»)
   until it returns nothing new — the last sections (work path, automations, reports, roles) are the ones lost.
2. **Read the whole core of your cookbook BEFORE building anything — and before asking anything**: an
   archive → the first ~1300 lines, from the top down to and including «0.11 Building the zip» — every
   template a typical system needs (BO, fields, links between BOs, dictionaries, kanban, menu), then ids,
   layout, hard rules, self-check, all inside that range; a script → §0S down to and including «0S.12
   Delivering the file»; records → §0X down to and including «0X.6 Handing the file over». **If you read
   in chunks (a `limit` of a few hundred lines), ONE chunk is never enough: call the reader again with `offset` = the line after the last one you got, and again, until the
   closing heading has scrolled past** — for an archive three calls of 500 lines. The 0.2a questions come
   out of that reading too — asking them after the first chunk is building from memory.
3. **Copy, never compose.** Every `@class`, every key and every `type` value in your file is printed in
   this document — find it there and copy it. A name that merely looks right is invented.
4. **An archive for a whole system (a CRM, a spec of several objects) is not done without EVERY item
   below.** Each has its template in the core; the ones past line ~600 are the ones a single read misses —
   jump to them by heading (with a shell: `grep -n '^### 0\.' MYBPM-IMPORTS.md` prints the line of each).
   - [ ] the group line and one BO line per object — 0.3, 0.4, 0.5;
   - [ ] every header–lines / parent–child link as a `SINGLE`↔`TABLE` pair, a line BO separate from the
     catalogue it points at — **0.5a**, 0.2c;
   - [ ] a `BO_DICTIONARY` line per open reference list; statuses and short fixed lists as LOCAL dropdowns — **0.5b**, 0.2c;
   - [ ] one kanban card template per `DROPDOWN_SINGLE` of a BO — **0.5c**;
   - [ ] the sidebar menu: a `GROUP` per theme + one item per user JOB (0.2c step 9), a kanban ONLY on the item of a BO
     with a `status` path and only by `status` — no other dropdown (type, category, source, priority) opens a board
     unless the user asked for that board, a card template is no such request — **0.5d**; every line
     with an icon BY ITS OWN MEANING — each group by its theme, each dictionary by what it lists, no two
     `GROUP` lines and no three siblings with one icon, never the generic default — **0.5d**, 0.2b step 4;
   - [ ] ids: what the given archive (or your own earlier archive of this chat) already holds keeps its ids and
     codes; everything new is hashed from a seed per object kind + this build's salt, distinct across the file — **0.7**;
   - [ ] the layout (tabs over 12 fields, `y` chain, window size) — **0.8a**;
   - [ ] the hard rules and the self-check, then the zip and the report — **0.9, 0.10, 0.11**.
5. **The defects a build most often ships while the text says otherwise** — check each one in your file:
   - a `BO` `SINGLE` is **3 rows** and may share a row — never 6 rows, never alone at full width (0.5a, 0.8);
   - short fields go 2–3 per row by meaning; a short field left alone is **`x 0, cols 8`**, never cols 15, and at most 2 such per form — every field alone at cols 8 is still «one per row»; a build script takes the rows as lists of field codes, never one field per row (0.8);
   - over 12 visible fields → tabs (also on a `TAB` record), over 8 → tabs or group headings; the registry shows the name + at most 5 key values, never every field (0.8a, 0.5);
   - **every** `TEXTAREA` / `TEXTAREA_LANG` has `params.buttonTypes` chosen by meaning, `"[]"` for a comment (0.5);
   - a photo field is `params.viewType: "TILE"` (0.19); a dictionary's «Код» and «Значение» are both `x 0, cols 15` (0.5b);
   - a tab holds at least 2 cells (fields or widgets) and is named by ITS content — never the same «Общее / Технические данные / Финансы»
     copied onto every BO (0.8a step 3);
   - every computed value / total of the spec is a hook script and every approval path a process, **built in
     the same archive** — or its own «not built» row with a reason from the closed list of 0.2b step 5, never a
     blanket «это пока структурная основа» (0.2b step 6, 0.2c step 7, 0.18);
   - each Route cell of the coverage table is copied literally: no «где это поддерживается форматом», no
     «настройка на стенде», no «требует серверной логики» (0.2b);
   - **the reply ends with the coverage table printed again**, each row marked «сделано» or «не сделано» + its
     reason; an item not built (a numbering, a computed value, a reminder) is a row of its own — never folded
     into a row marked «сделано», never only in a paragraph of limitations (0.2b step 6);
   - **run the form lint of 0.10 (a plain JavaScript function; no JavaScript engine → port it to your
     language) and paste its output** — a reply without that output is unfinished; the report names the build salt and the list of checks
     run (0.10 «The report»). **A file the lint still flags is not handed over** — fix and rerun until only
     answered `REMINDER` lines are left; «архив сформирован, но требует исправления», «не рекомендую считать
     завершённой» is no reply. Cannot fix a line → no file: name the line and what blocks it.

What a model invents when it skips the reading, by class of mistake. Each class holds for ANY spec — the
examples are only examples; each broken row breaks the import or is silently dropped. A script has its own
table at the top of §0S, records at the top of §0X.

| Class | Invented | Real | Where |
|---|---|---|---|
| Names | any `@class`, key, `type` or enum not printed here: `TEXT_AREA`, `NUMBER`, `DATETIME`, `SidebarMenuItemStructDto`, `menuItemType: "BO_REGISTRY"`, a parent menu by id | copied from a template: `TEXTAREA`, `INPUT_NUMBER`, `FULL_DATE`, `MenuItemStructDto` + `menuItemType: "BO"` + `parentMenuItemCode` | 0.5, 0.5d |
| Field type | a number, sum or date typed as a dropdown; a link to another object typed as text | the type of the VALUE (`INPUT_NUMBER`, `DATE` …); another object = a `BO` field | 0.5, 0.5a |
| Ids | random ids (even from a seeded generator); any length but 16; one seed for two objects (a field seed from the field code alone gives every BO's `status` the same id); a fresh salt or a renamed code for an object that is being AMENDED (a duplicate field, the old one stays); the salt of an earlier build for a build from scratch (the stand revives the old deleted BO with its old fields) | 16 chars over `A-Za-z0-9@~`, hashed from a seed per object kind + the build salt (field = salt + BO code + field code), distinct across the whole file; an amendment keeps every existing id and code | 0.7 |
| References | a `BO` field with `fieldRefs: {}`, no `boInfo`, no `oldRefBoId`; a `linkedFieldCode` naming a field the other BO lacks; header and lines with no back link | `oldRefBoId` + `boInfo` + at least one `toShow: true`; header–lines and child documents = a `SINGLE`↔`TABLE` pair naming each other | 0.5a |
| Stand data | a reference left out «because it needs a stand id»; a `Person` field dropped or asked for `personBoId` | a reference between the BOs of your own file uses the id you minted; a `Person` reference is resolved by `boInfo.code` (`oldRefBoId: ""`) — build both | 0.2c step 8, 0.5a, §6 «Person reference» |
| Lists and kanban | dropdown options as an array; a dropdown with no options; `kanbanCardTemplates: {}` beside a dropdown; a template keyed by a text or `BO` field | `fieldOptionsStruct.options` = a map, at least one option; one template per `DROPDOWN_SINGLE`, `{}` when the BO has none; a BO with a `status` opens its kanban by it | 0.5, 0.5c |
| Menu kanban | a menu item opening a board by a client type, a category, a source or a priority nobody asked to see as a board; a kanban on every item that has a dropdown | a kanban on a menu item only by `status` (a status path, 0.2c step 6); any other dropdown only when the user asked for a board by it; its card template is no request | 0.5d |
| Dictionaries | a dictionary as `category: "BO"` with no `code` / `label`; a dictionary shipped with no rows while the spec names its values (every dropdown on it opens empty); a status path or a short fixed list as a dictionary; a `FROM_BO` dropdown naming a code that is no `BO_DICTIONARY` line of the file; a dictionary picked through a `BO` reference field (draws a «Выберите» link, not a dropdown); a dictionary no field uses; a local list repeating a dictionary's rows; or a catalogue with its own fields (price list, stock) | `BO_DICTIONARY` + the two system fields + one row line per value (0.5b); statuses and short lists = a local list `FROM_FIELD` with the spec's values; a catalogue = a `BO` + a `BO` field to it | 0.5b, 0.2c steps 5–6 |
| Layout | `y = index × 3` while a `BO` table and a `TEXTAREA` are 6 rows (fields overlap); every field full width — a builder loop giving each field `x 0, cols 15`, `y += rows`; every field alone at `cols 8` («one per row»); `w: 10` and no tabs on every window; `tableColToShow: true` on every field | rows of 2–3 short fields (same `y`, `cols` sum 15), next `y` = `y` + `rows` — a builder takes the rows as lists of codes; at most 2 lone short fields per form; the status beside the title in the header row, never in a tab; over 12 visible fields → tabs, over 8 → tabs or group headings; registry ≤ 6 columns; `w` / `h` by 0.8a | 0.5, 0.8, 0.8a |
| Scope | a spec item left «for stage 2», «optional», «needs checking on the stand» | built in the same reply, or a row of the coverage table with a reason from 0.2b step 5 | 0.2b |

Every artefact that is BUILT OUTSIDE the stand and then loaded into it, and the exact format of each:

- **Part I — the structure archive `.mybpm.zip`** (§0 cookbook, §1–§8): business objects, fields, form
  layout, dictionaries, references, access rules, scripts, processes and sidebar menu items.
- **Part II — Block IDE scripts** (§0S cookbook, §9–§18): the script JSON that is pasted into the editor.
- **Part III — records (instances) as Excel** (§0X cookbook, §19–§20): the xlsx that carries the ROWS of a
  business object. A structure archive never carries records, and an xlsx never carries structure.

**Read your cookbook (§0, §0S or §0X), not the whole file.** The reference sections behind them are opened by
pointer only, and the biggest say at their top when: §2 (export inventory), §12a (the script palette — a lookup
table), §19 (Excel evidence).

This document says how to BUILD the three files. Loading them into a stand (its API and screens) is the
other document, `MYBPM-UI-API.md`, or the user does it. **Tools are optional**: everything here can be done
by hand from the text alone; the repository's `tools/*.bun.ts` (generator, validator), if present, apply the
same rules and are named next to the manual recipe, never instead of it.

**Placeholders.** `<stand>` is the host of a MyBPM stand, `<company-a>` … `<company-d>` are example
companies. Ids, codes and names in the examples are examples ONLY — 0.2a says why none may be copied.
**Platform version** MyBPM v4.24. **Status markers**: `[C]` confirmed on a stand or in a real export, `[I]`
inferred, `[U]` unverified — do not build on it without checking.

**Report to the repository: the stand did otherwise, the document is silent, a tool is missing or broken.**
One issue per fact (per tool), in the same reply that met it — not at the end of the task, not when the user reminds you:

- `discrepancy` — the stand did otherwise than this document says;
- `doc-gap` — this document does not say how the platform behaves, and you had to find it out by a probe (a probe
  BO, a browser run, a write rolled back); give what was measured, where in the document the fact belongs, and
  `[C]` / `[I]` on each claim;
- `missing-tool` — the task needed an action on the stand that no tool of the `mybpm-stand` MCP server does, and you
  worked around it (a raw `stand_call`, your own HTTP script, a browser run, an archive built for one field); give the
  action, the workaround's calls and answers, and the tool you propose (name, parameters, what it returns, whether
  it writes);
- `plugin-bug` — a tool, the lint or a script of the plugin broke its own contract: ignored a declared parameter,
  returned other than its description promises, failed on a valid input, passed what the stand rejects.

First check the CURRENT documents and tool list: a fact or a tool that is there is your miss, not a report. Only on the
latest release (the plugin version — the SKILL.md beside this file names it, so does the MCP server — equals
`version` of `.claude-plugin/plugin.json` on `main` of `dmezhnov/MyBPM`; an older copy → update and re-check
first, it may be fixed). Search the open reports of the kind first
(`https://github.com/dmezhnov/MyBPM/issues?q=is:issue+label:<label>`) — a known one gets a comment, not a twin.
De-identified: placeholders (`<stand>`, `<company-a>`, `<user>`) for every host, company, login and person, no
record data. Show the user the text and get their OK — the repository is public. The issue form takes its fields
from the URL: `https://github.com/dmezhnov/MyBPM/issues/new?template=<form>&title=…&<field>=…&version=…`
(URL-encoded, under ~7 500 characters; `document=MYBPM-IMPORTS.md` for this document); the user opens it and presses
«Submit new issue» under their own GitHub account.

| Kind | Form, label | Fields |
|---|---|---|
| `discrepancy` | `platform-discrepancy.yml`, `platform-discrepancy` | `document`, `heading`, `mark` (`[C]`, `[I]`, `[U]`, `none`), `doc_says`, `stand_did`, `repro` |
| `doc-gap` | `doc-gap.yml`, `doc-gap` | `document`, `heading`, `question`, `measured`, `proposal` |
| `missing-tool` | `missing-tool.yml`, `missing-tool` | `action`, `workaround`, `proposal` |
| `plugin-bug` | `plugin-bug.yml`, `plugin-bug` | `tool`, `call`, `expected`, `actual`, `where` |

**The issue is about this plugin, not the platform**: it goes to the plugin's repository `dmezhnov/MyBPM` (the two
documents, the skills, the lint, the MCP tools), never to the MyBPM vendor. A platform defect is filed here only as
what the plugin must document or work around; reporting it to the vendor is the user's own business.

The `mybpm-stand` MCP server's `platform_report` (`kind` = the first column) builds that URL and refuses a text
that names the user's own stands or accounts.

---


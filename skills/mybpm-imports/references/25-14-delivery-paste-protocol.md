## 14. Delivery: the paste protocol

### Clipboard (Linux / Wayland)

- **Always `wl-copy --type text/plain < file.json`.** A bare `wl-copy < file` sniffs the content and
  advertises `application/json` first → **the paste is silently ignored**. Verify with
  `wl-paste -n | md5sum` against the file before the user pastes (`wl-paste` without `-n` appends `\n`). `[C]`
- **A script that ends with `wl-copy` hangs its caller**: wl-copy daemonises and inherits stdout/the pipe,
  so `bun run x.bun.ts | tail` never returns. Run it bare, or
  `> log 2>&1 < /dev/null`, or give the script a no-copy flag for dry runs. Killing the wrapper is safe —
  wl-copy keeps the clipboard.
- **Reading a copy back**: the user copies the method/process in the IDE → `wl-paste -n > live.json`.
  Never retype JSON the user pasted into chat. **The IDE is the ONLY source of the current script** —
  nothing is on disk. A user copy overwrites the clipboard, so a patch script that reads the clipboard
  while it holds something else dies with `SyntaxError: JSON Parse error` — copy in the IDE first, then
  run the patch. A copy the user pasted into a chat can be recovered from that chat's saved transcript
  (the message containing `"copiedType"`).
- **Pasting from browser automation** `[C]`: the IDE pastes from the canvas CONTEXT MENU (right click →
  «Вставить») and reads the clipboard with `navigator.clipboard.readText()` when the menu opens — in a page driven by
  automation that fails («Document is not focused») and the item silently pastes nothing. Override it in the page first
  (`navigator.clipboard.readText = async () => <the JSON as a string>`), then click «Вставить» with a REAL
  mouse click (`el.click()` and synthetic mouse events on its `<tr>` are ignored). After a navigation the first
  click on the scripts icon is swallowed — click `[selenide=q9qtPW3E-bo-script-icon]` from JS. The menu's
  paste is `v2/script/paste` + one `apply-update-cmd`, so the API does the same with no UI at all (`MYBPM-UI-API.md` §5g).

### Hats and paste order

- **Pasting a method hat NEVER works** `[C]`: a fragment whose `startBlockIds` point at a `BlockFixMethod`
  is silently not pasted, even onto an empty canvas. The `Выйти из метода` block pastes fine inside a body.
- A **process** script WITH its `BlockFixEntryPoint` hat DOES paste. `[C]`
- **An entry point in the clipboard blocks method pastes** `[C]`. So: paste every method first, copy the
  process script LAST, and copy nothing afterwards.

### Protocol

- **New method**: the user creates it by hand (name, params, return type) and copies the empty method out;
  the agent reads the clipboard, puts the real param ids into the script, rebuilds it.
- **Body of an existing method**: strip the hat (drop `BlockFixMethod`, re-point `startBlockIds` at its
  `downBlockId`; stripped body = generated blocks − 1); the user opens the method, clears the body, pastes.
  The param VAR_REF ids in the fragment must be the method's live param ids.
- **Paste leaves first** (callees before callers). A method pasted before its callee exists keeps a
  synthetic param id in its `ExprCall` and **must be re-pasted** after the callee is created — the
  «не определён тип» warning at the time hides this.
- **Fields before pasting is not required**: a body reading a not-yet-created field drew the raw actId with
  a warning, and after the field was created the binding **resolved by itself, no re-paste**. `[C]`
- **Large scripts — deliver a PATCH PROGRAM**, not re-emitted JSON: read the clipboard → modify → write
  clipboard + file; assert all anchor ids first, walk from `startBlockIds`, refuse to write if any
  reference dangles or anything is unreachable. **Locate anchors by SHAPE** (varName, branch structure),
  never by id. `[C]`
- **Patch the live copy, never a stored older file**: manual IDE edits exist only in the live copy. For the
  same reason **never re-paste a full script "just in case"** — it silently reverts every IDE edit made
  after the dump.
- **Clone from live**: when a verified subtree exists, clone it (remap ids and `varBlockId`, edit only
  `varName`/`actId`) instead of building from constructors. GC unowned expressions and walk removed
  subtrees so no orphans remain.
- **Never re-derive JSON primitives from memory**. Grep session
  transcripts, unescape `\"`, copy real `CONST` / `argExprIds` / `branches`.
- User preferences: ONE request at a time (ask, wait for the copy, take the ids, ask again — no
  checklists); deliver WHOLE scripts/bodies, never fragments to splice by hand.

### Tooling that already exists

None of them is needed — every rule they apply is written in this section. They live in a PROJECT repository,
not beside this document; if the user has that folder at hand, prefer them over a checker written from scratch: a hat-stripper (drop the method hat, re-point
`startBlockIds`), a scope / dangling-reference / duplicate-variable / reachability checker, a canonical
id-free comparison of a generated fragment against a live copy (`canon-compare.bun.ts`), a formula
simulator and a script generator built on this section.
Every rule in this section is already encoded in one of them.

### Paste size — no limit found

Bodies up to 352 blocks / 791 expressions / 298 KB; processes up to 684 blocks / 1726 expressions / 554 KB,
all pasted without loss where read back. If a paste ever chokes, split into method + helper.

### What the IDE rewrites on paste

- **Every block and expression id is regenerated** (the start block id too) — a copy never matches the file
  by md5 and a key-by-key diff is worthless. `[C]` Exception: an out-of-fragment VAR_REF to a METHOD
  PARAMETER keeps its id on a body paste, unless carriers appear.
- **Serialization defaults differ** and are semantically irrelevant — normalise both sides before diffing:
  `canWriteValue:false`, `isTextMultiline:false`, `latitude/longitude:0`, `methodArgs:{}`, `more:{}`,
  `branches:{}`, `useArgNames:false`, long vs short `valueType` form, `baseType:null` vs absent. In
  `branches` the IDE drops `exprId:null` / `hasExpr:false`. An empty-string CONST loses its `value` key.
  Parameter display names differ (`text` vs `#текст#`); block x/y change. Direction depends on the
  generator: a body copy LACKED the defaults, a whole-process copy ADDED them.
- **CRITICAL — parameter types are lost on a body paste.** The body has no parameter declaration, so the
  IDE assumes the parameter is a number: `Пусть #остаток# = <bare param ref>` creates a
  NUMERIC variable and **every string assignment into it is silently dropped** (no error shown).
  **Fix `[C]`: initialise a text variable through a type-giving op —
  `'' Concat param` — as the first block, never a bare param ref.** Using the parameter as an argument of a
  String-typed actId is harmless; a variable typed by something else (e.g. an empty-string CONST) is
  unaffected. For a BO-typed parameter there is no such trick — pass the data another way.
- **Parameter carriers «Переменная №N»**: sometimes the IDE does not bind param refs in place but adds one
  `BlockNewVar` per referenced parameter at the top (`Переменная №N := <param>`) and rewires all uses to
  them. Frequent, not systematic in IDE pastes, trigger unknown `[U]`. **The server half is deterministic**
  `[C]`: `v2/script/paste` receives only `{copied}` — no target script — and for a body or a whole
  method with its hat it turns each VAR_REF to a method parameter into a DETACHED carrier
  `BlockFixEmpty → BlockNewVar «Переменная №N» = 0` (a Number CONST, not the parameter), and returns the
  body itself under a third `BlockFixEmpty`, not hung under the hat. Written as returned, that method
  computes with zeros. So for a method body that reads its parameters, **do not route it through `paste`**:
  write it with `apply-update-cmd` directly (`MYBPM-UI-API.md` §5g). The №-numbering often runs crossed relative to the
  parameters — **crossed NAMES alone are cosmetic; only the initialiser-vs-use binding matters**. Wrong
  bindings change the results of non-commutative ops (`5-3` → `-2`, `4/2` → `0.5`).
  Detection: match each carrier's initialiser **by parameter id** (stable) against how the body uses it,
  and always include non-commutative probes (`5-3`, `4/2`, `9^0.5`, `2<3`) in stand checklists. Fixes, both `[C]`: (a) correct the few initialisers at the top (correctly
  bound carriers are harmless); (b) delete the carriers and reconnect refs to the parameters — the next
  copy then has body + hat and no carriers.

### Validator phases — `translate-script` stops at the first failing phase `[C]`

The server
checks in phases and **reports only the phase that fails** — an error list is never the whole story, fix and
re-check until `{"success":true}`:
1. **Script structure**: `noEntryPoint` «Нет точки входа» (a hook body needs the `BlockFixEntryPoint` hat in
   the fragment — it pastes fine into a hook) and `blockIf__allBranchMustReturn__orContinueDownWithReturn`
   (a hook must END with `{"type":"BlockExit","exitType":"FROM_METHOD"}` — put it `downBlockId` of the last
   top-level block). A variable whose type has no ext type (`getPrintForms` of a record) fails here too.
   A binary `ExprOp` without `rightExprId` fails here as `exprOp_operandIdIsNull` «Не задан операнд номер 2
   в операции Plus», and the variable it initialises additionally as «Не указан расширенный тип
   (valueExtType == null)» `[C]`.
2. **Types**, all at once (17 in one list): a scalar added to / searched in a typed array
   (`illegalElementTypeForList`), `Readonly/Required/Shown -K-DYN-R-M-` need a user/department/group ref as
   argument, `SHOWN_BO_IN_CO_FIELD` needs a BO chosen as a CO attribute, `addFile_v2` wants a `File`, a
   filter kind not applicable to the field (`inapplicableFilter`), `sendToUsers` wants Person/PersonGroup/
   Department, the four `associateSingle*Ref*` of a spreadsheet tab need a reference main field.
3. **Read / write access, ONE error per run**: some properties are WRITE-ONLY — they may only stand on the
   left of `=` (`exprAct__readWayIsAbsent` «Нет действия на чтение у акта …») — and some are READ-ONLY
   (`exprAct__writeWayIsAbsent` «Нет действия на запись у акта …» when assigned). The catalogue carries NO
   read/write flag (`load-act-record-list` / `load-act-details` / the IDE bundle) — only this phase tells.
   `[C]`:

   | object | write-only | read-only | read + write |
   |---|---|---|---|
   | `RestRequest` | `sendingText`, `sendingXmlTag`, `sendingMultipartForm`, `sendingJsonDeck`, `sendingJsonArr`, `address`, `method` | `showHeaders` | `readTimeout`, `connectTimeout`, `writeTimeout`, `callTimeout`, `checkSslCertificate` |
   | `ElectronicTableBoTab` | `cellType` | | |

   So a REST call is written `запрос.адрес = …`, `запрос.Метод вызова = GET`, `запрос.отправляемый … = …`,
   then `#ответ# = запрос.#вызвать`; the request's own address/body cannot be read back. Properties of the
   other objects compile when READ; whether they are writable is unknown `[U]`.
4. **Java compilation** — the script is translated to `Main.java` and compiled (`compile:compiler.err.*`,
   `sourceMessage` carries the Java line; the `exprId` sits at the TOP level of the diagnostic, not in
   `messageArgs`). **Defect** `[C]`: the catalogue offers `saveBoiChanges` / `updateOpenedBoi` /
   `closeOpenedBoi` (`-K-FIX-T-BoiRefCode`) also on a BO type (`BoRefCode`), a field (`BoiFieldRefCode`)
   and a progress step (`ProgressStepRefCode`); phases 1-3 accept them, the compiler rejects them
   («BoRefCode cannot be converted to BoiRefCode»). Use them only on a record.
   Two `INFO` diagnostics `compile:compiler.note.unchecked.*` («uses unchecked or unsafe operations») come
   with a success and mean nothing.
Undo between attempts: `v2/script/undo {scriptModuleId, scriptId}` reverts the whole paste (one command).

**Every other catalogue act (454 of the 476) translates with `{"success":true}`** `[C]`; the rest are the
cases above — the `RestRequest` properties (phase 3's table), `ElectronicTableBoTab.cellType` (write-only),
`getPrintForms` (phase 1), `SHOWN_BO_IN_CO_FIELD`, `addFile_v2`, `sendToUsers` and the four
`associateSingle*Ref*` (phase 2 — they need arguments of the right kind, not a platform defect). Compiling
is not running: these translations say nothing about execution on a record.

### Verifying a pasted script

- **"The IDE showed no red" is NOT a check** — the IDE can silently drop expressions. Always copy back and compare
  structurally. **Structural equality is not runtime proof either**: some defects show only on the stand
  (§15) — a stand run is a separate step.
- **Counters first**: blocks / expressions / direct param refs of the copy vs body + hat (+ carriers).
  Catches carriers and lost expressions in seconds.
- **Scope sanity check before pasting**: on a stripped body the scope checker must report "variable out of
  scope" for EXACTLY the method's parameter ids and nothing else.
- **Canonical compare** — use the third form, the first two are superseded:
  1. renumber ids in visit order and diff — it breaks on ANY structural difference (a small insertion
     floods the diff with false lines);
  2. **id-free line pseudocode**: walk from `startBlockIds`, render expressions recursively, resolve
     VAR_REF → `varName`, map `CONST(String,'')`/`None` → `EMPTY`, drop the METHOD header and the defaults
     above, then `diff`. For methods with
     parameters: detect carriers on both sides, inline/skip them, try every permutation of parameter roles,
     **match roles by the parameter's ORDER in the signature, never by name**, and READ the per-parameter
     result rather than the "body matches" verdict.
- **Run the test suite against the read-back copy** (swap the live file in for the generated one) — that
  proves behavioural identity; keep the `pasted_<name>.json` copies as the authoritative snapshot. If the
  tests only hit error cases, a green run proves nothing — add a discriminating case.
- A copy proven identical while the stand still behaves the old way → suspect the method was not
  saved/published, or that a different method is called — not the code `[I]`.
- **Checker hygiene**: take every path from argv — a verifier with hard-coded paths can compare a file
  with itself and pass.


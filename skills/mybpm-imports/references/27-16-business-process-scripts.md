## 16. Business-process scripts

- A process script starts with `BlockFixEntryPoint` (the «ТОЧКА ВХОДА» hat). Unlike method hats it pastes
  together with its hat, and it must be the LAST fragment put into the clipboard. `[C]`
- The process record's own fields are reached through `THIS_PROCESS` (IDE: `ЭТОТ_ПРОЦЕСС`), an
  `exprValueType: ExprValue` with `constType:"BoiRefCode"`: `THIS_PROCESS.F-step`, `.F-error_code`,
  `.F-request`, … each via `F-<field>-K-DYN-S-boi_fields`.
- A process script can create a new BO instance and fill its fields.
- **Failure path**: set an error-code reference (`~Код ошибки~.#Значение = <BoiRefCode>`), then `BlockExit`
  with `exitType: "FROM_METHOD_BY_ARROW"` and the `targetArrowId` of the error arrow.
- A process JSON round-trips paste → copy with only the entry block's x/y changing. `[C]`
- **How a figure's script leaves it** `[C]`: a **Script** figure (one outgoing arrow) ends in `{"exitType":"FROM_METHOD","type":"BlockExit"}`
  («Выйти из скрипта»); a **Switch** figure (several NAMED outgoing arrows) ends every path in
  `{"exitType":"FROM_METHOD_BY_ARROW","targetArrowId":"<one of ITS OWN arrows>","type":"BlockExit"}`
  («Выйти из скрипта по стрелке: <name>»). The IDE offers exactly that split — a Switch has no plain exit,
  a Script no exit by arrow. **The validators do not enforce it**: the swapped forms and an arrow of
  another figure pass `translate-script` and `validate-def`; only a missing `targetArrowId` fails
  («Не указан targetArrowId»). Write only what the IDE would offer. The arrow ids of a figure:
  `v2/script-browser/load-exit-variants` (`MYBPM-UI-API.md` §5g); in an archive they are the `arrows` keys of the
  `BoProcessVersionsStructDto` whose `startFigureId` is that Switch.
- **A Switch with a condition** `[C]`: the process field «Заявка» (`Zayavka`, a BO reference) points at a record with a CHECKBOX
  «Одобрить» (`Odobrit`); the Switch reads it and leaves by one of its two arrows:

  ```json
  "blocks": {
   "<hat>":  {"x":40,"y":40,"downBlockId":"<if>","type":"BlockFixEntryPoint"},
   "<if>":   {"ifExprId":"<e4>","thenBlockId":"<exitYes>",
              "branches":{"<br>":{"blockId":"<exitNo>","order":10}},"type":"BlockIf"},
   "<exitYes>":{"exitType":"FROM_METHOD_BY_ARROW","targetArrowId":"<arrow «Да»>","type":"BlockExit"},
   "<exitNo>": {"exitType":"FROM_METHOD_BY_ARROW","targetArrowId":"<arrow «Нет»>","type":"BlockExit"}},
  "expressions": {
   "<e1>":{"exprValueType":"THIS_PROCESS","constType":"BoiRefCode","type":"ExprValue"},
   "<e2>":{"leftExprId":"<e1>","actId":"F-Zayavka-K-DYN-S-boi_fields","type":"ExprAct"},
   "<e3>":{"leftExprId":"<e2>","actId":"F-Odobrit-K-DYN-S-boi_fields","type":"ExprAct"},
   "<e4>":{"leftExprId":"<e3>","actId":"F-VALUE-K-DYN-R-D-S-boi_fields","type":"ExprAct"}}
  ```

  IDE reading: `ЕСЛИ ЭТОТ_ПРОЦЕСС.Заявка.Одобрить.#Значение ТО выйти по стрелке: Да ИНАЧЕ выйти по
  стрелке: Нет`. A field of the REFERENCED record is reached by applying its
  `F-<code>-K-DYN-S-boi_fields` straight to the reference field (no `#Значение` hop in between, as §12a
  says for a single link); the boolean is tested bare (trap 22); the `ЕСЛИ` has no `downBlockId`, because
  both of its branches are exits. The condition is evaluated at run time («Одобрить» = Да → Exit «Да»,
  = Нет → Exit «Нет»). The value read is the one saved at the moment the Switch runs.
- **Arrow slot names differ per figure** `[C]`: Enter/Exit `main`/`top`/`bottom`; Switch
  `up`/`right`/`down`/`left`; Script and Timer `left`/`right`/`top`/`bottom` + the four corners
  (`topLeft`…); Form = Script's without `bottom` plus `timerCreate`/`timerOpenForm`/`timerTouchDraft`;
  Terminator `left`/`right`/`top`/`bottom`; SingleToParallel `in` + `out1…N`, ParallelToSingle `out` +
  `in1…N`. A wrong name on a Switch falls back to `up`, on a Script/Terminator to `top`, on a Form/Timer to
  nothing — use the real names (full table: `MYBPM-UI-API.md` §5f «Slots»).
- **How a process runs** `[C]`: it **starts when a record is first SAVED** (not when the form opens); Enter passes at once;
  a **Form** step stands (status «В ожидании») **until the record held in the Form's BO field is saved**,
  then the process runs on through Script / Switch to the Exit, and the status becomes «Завершён».
  **What a Script / Switch figure writes is saved when the figure is left** (its exit block) `[C]` — no
  `#Сохранить`, no card save. **A card that is open does not show such a write** until it is reopened — the
  client never refreshes a record by itself `[C]`; a process can push a refresh of one record to one user
  with a dedicated method `[C]` (its name `[U]`).
  **The Form binds to the record that is in the field WHEN THE STEP BEGINS.** A field filled later is never
  watched, and the step stays stuck. So the design rule is: fill a Form's field before the process gets
  there, either in the record's first save or in a Script placed before the Form. **The save that
  releases a Form must CHANGE a value** of that record `[C]` — opening and saving it
  unchanged (or re-sending the stored value) leaves the step standing. The start is asynchronous: the
  steps can still be empty right after the first save. A test version runs only
  on test records, and their reference fields list only test records `[I]`. The run-time API and the
  manual unstick («Продолжить принудительно» = `push-step-forcibly` on the stuck step's OUTGOING arrow):
  `MYBPM-UI-API.md` §5f «Running a process on a record».
- **A Timer** `[C]`. The figure watches ONE date field of the process (`FULL_DATE`; the editor stores
  `fieldId`, the archive `archetype:"DYNAMIC", fieldCode`, §5c). When the process ENTERS the Timer it reads
  that field once: a future date → the step stands until then; an EMPTY field or a date in the PAST → it
  passes at once. It fires 10–40 s after the due time (a scheduler tick): the step goes `STAND` →
  `WAITING` (due, not yet fired) → `PASSED`. **Changing the field on the record while the Timer stands
  does NOT move it** — a save setting it into the past leaves the step standing until the ORIGINAL due time.
  Setting the date in a Script right before the Timer is the pattern:
  `ЭТОТ_ПРОЦЕСС.Пауза.#Значение = Сейчас.увеличить(1, минуты)` →

  ```
  {"<assign>":{"leftExprId":"<Пауза.#Значение>","rightExprId":"<inc>","downBlockId":"<exit>","type":"BlockAssign"}}
  "<now>":  {"exprValueType":"CONST","constType":"JavaObjectFactories","objectDescriptor":"BEAN_METHOD-DateExtensions-now",
             "valueType":{"type":"Object","baseType":"Date"},"type":"ExprValue"}
  "<inc>":  {"leftExprId":"<now>","actId":"F-incDate-K-FIX-T-Date","argExprIds":{"amount":"<1>","unit":"<MINUTES>"},"type":"ExprAct"}
  ```

  (`amount` a `BigDecimal` constant, `unit` a `DateDeltaUnit` enum constant — shapes in §12.) **`#Обновить
  таймер для процесса` is NOT needed before a Timer** — the Timer fires without it. What it is for, per
  the platform's own description: after changing the date of a Timer that is ALREADY standing, call it on
  that field to move the schedule — `[C]` (e.g. from a parallel branch). A script's
  assignment alone does not move a standing Timer, exactly like a save from the form. Calling it right
  before the Timer is harmless (it fires on time).
- **Parallel branches** `[C]`. A
  **SingleToParallel** (`outSlotsCount: N`, exits `out1…outN`) starts EVERY branch at once. A
  **ParallelToSingle** (`inSlotsCount: N`, entries `in1…inN`, exit
  `out`) is a real join: its step appears as `STAND` as soon as the first branch reaches it and passes only
  when the LAST one arrives. One step per figure, all `PASSED`; a Timer in one branch does
  not hold the others. In the archive they are `FigureSingleToParallelStruct {outSlotsCount}` /
  `FigureParallelToSingleStruct {inSlotsCount}` (§5c) `[C]`.
- **A Terminator ends the WHOLE process, not just its branch** `[C]` (API and archive): the moment one branch
  passes a Terminator, **a step standing in another branch (e.g. a Timer) turns `PASSED` with no next
  step** — the figures after it never run, not even after the Timer's due time; a step entered right after
  the Terminator is closed at once. `load-process-steps` shows nothing
  special: the cut Timer is just `PASSED`, `nextProcessSteps: []`, no diagnostic message. Use it for
  «stop everything» (e.g. a cancel branch); an Exit ends only ITS branch (next point). **A run with no Exit
  passed keeps «Статус процесса» «В исполнении»** («Статус процесса» point below).
- **An Exit inside one branch ends only that branch** `[C]`. A process may have SEVERAL Exits —
  `validate-def` is clean with two, no join needed. Unlike a Terminator, an Exit closes only the branch
  that reached it, and the other branches run to their own end.
- **«Статус процесса» of a finished run is «Завершён» (`FINISHED`) only if the run passed an Exit** `[C]`.
  A run with nothing left to do and no Exit passed keeps «В исполнении» (`EXECUTING`) for good: a path
  ending in a Terminator, a figure with no outgoing arrow (a dead end), a Terminator that cut another branch
  before its Exit. A Terminator in one branch while the other branch passes its Exit in the same run reads
  «Завершён». A failed step gives «Завершён с ошибкой», a standing Form / Timer «В ожидании». A loop with no wait in it (Script → Script → back) stops at the 1000th step of one run: that step turns `FAILED` with the diagnostic `step.limit.reached.cycle` «Достигнут максимальное кол-во пройденных шагов в процессе. Возможно в процессе присутствует цикл», so «Завершён с ошибкой» `[C]`; the count is per run, so a Timer whose date is still ahead ends the run and a loop through it is never stopped by that limit — it runs on forever «В ожидании» `[C]` (the same through a Form `[I]`), while a Timer whose date has already come passes at once in the same run and counts like a Script `[C]`. **The record
  action «#Терминируй процесс» never gives «Завершён»** `[C]`: called in the process's own Script, that Script
  passes, the figure after it (an Exit too) turns `STOPPED` and the status is «В ожидании» for good; called
  from another process's Script on a record standing on a Timer, that Timer turns `PASSED` with no next
  step, does not fire at its due time, and the record keeps «В ожидании» for good. So **every path of a process ends in an Exit**.
- **A Point is a bend on an arrow, nothing more** `[C]` (API and archive): the
  editor makes it with «Вставить точку» in an arrow's context menu, which CUTS the arrow in two — the old
  arrow now ends at the Point, a new one leads from the Point to the old target. At run time it is a step
  of its own that passes in the same instant (`PASSED`, one prev and one next step, no script, no
  delay): the figure behind it runs as if the arrow were whole. Use it only to route arrows on the
  diagram. Shapes: §5c (archive), `MYBPM-UI-API.md` §5f «Point» (editor).
- **The same three facts through an ARCHIVE** `[C]`: `tools/process-exit-branch.spec.json`
  (with the Point) → `make-probe-archive.bun.ts --process-spec … --process-status …` → import → on an
  ORDINARY record an Exit in one branch leaves the other branch's Timer standing, `#Обновить таймер для
  процесса` reschedules that Timer, and a Point passes through. The act id `F-updateTrapDate-K-FIX-T-BoiFieldRefCode` is FIX, so it travels as is.
- **A configured process from a spec, headlessly** `[C]`: `tools/process-builder.ts` builds
  fields + figures + named arrows + Script/Switch bodies (the JSON above, generated) through the
  constructor API and runs both Switch branches on test records. This is the
  API route (`MYBPM-UI-API.md` §5f point 6). **The archive route for the same spec is `[C]` too**
 : `make-probe-archive.bun.ts --process-spec` → import → both branches on DEV and ordinary
  records — the script bodies above travel as `ScriptDefStructDto` with `@class` names, and the one trap
  is `PROCESS_STATUS`'s `defaultValue` (§5c).

### Verifying on the stand

- **Test card**: a BO card with an input field, an output field and a button whose script calls the methods
  (e.g. fields «Формула» / «Ответ», button «Вычисление», script
  `Ответ.#Значение = calculate(formula: Формула.#Значение)`) runs any method on the stand without the
  process. `[C]`
- **Split every checklist by ENTRY POINT.** A test card exercises ONLY the methods its button calls;
  anything the process does in its own context (variable substitution from process collections, step loops,
  process-level branches, error codes, reads of the record's fields) is verified ONLY by running the
  process on a real record. A mixed checklist gives a false "works". Also: a card that composes a pipeline by hand (`f(g(x))`) can pass on
  old code — keep the card wired to the bare entry point under test.
- **Proving a step condition is evaluated**: run the same step with the condition and with its opposite; a
  difference in whether the step executes proves evaluation (identical outcomes mean the condition is
  ignored).

---


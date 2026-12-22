## 15. Runtime semantics of the built-in actions

### When each hook runs `[C]`

| action on the record | hooks that ran, in order | what is kept |
|---|---|---|
| open a NEW record | Открытие | written into the draft |
| change a field | Изменение поля (that field) — on EVERY change call, even the same value again or one the server then refuses | draft |
| save a NEW record | Добавление новой записи → Сохранение | draft + both writes land in the record |
| open an EXISTING record | Открытие | draft |
| save an EXISTING record | Сохранение (NOT «Добавление») | record |
| close/cancel an EXISTING record without saving | Закрытие | **its writes go straight into the RECORD**, while the discarded draft's edits — the «Открытие» write of the same session included — are lost |
| cancel a NEW record | — | nothing is created |
| save and close | no «Закрытие» | — |

- `onOpenFormScriptId` = Открытие, `onInstanceCreationId` = Добавление новой записи (runs at the first
  SAVE, not when the empty form opens), `afterSaveScriptId` = Сохранение, `onCloseScriptId` = Закрытие.
- **Only the FORM controllers run scripts** — `POST /web/v2/instance-form-create-draft/create-draft-with-boi`
  (new) / `…/create-draft` (existing), `v2/instance-field-form/save-field-value`,
  `v2/instance-form/validate-apply-remove-draft`, `v2/instance-form/remove-draft`; bodies and value
  formats: `MYBPM-UI-API.md` §6b. A record created through the plain record API (`create-draft`
  + `save-boi-value` + `apply-and-remove-draft`, `MYBPM-UI-API.md` §6a) runs none `[C]`, and **neither does
  an xlsx record import** `[C]` — neither for a created record nor for an existing one it updates (matched
  by its unique field): no «Добавление», no «Сохранение», no field script, every marker empty.
- A **test** script version runs only on test records (`boiState DEV`, the «Тестовые» tab); ordinary
  records run the **work** version. A BO whose only version is a test one runs nothing on ordinary records.
- **A field script fires on all 27 field types** `[C]` — `FILE_UPLOAD` (a real uploaded file),
  `CHECKLIST` (the item list) and `CO` (a composite row) included; value shapes: `MYBPM-UI-API.md` §6b.
- **Cancelling a NEW record headlessly = `delete-boi` then `remove-draft`** `[C]` — what the UI sends. A bare
  `remove-draft` of a new draft on a BO with a «Закрытие» script fails `RuntimeException … No boi with id`
  and leaves the draft behind (`MYBPM-UI-API.md` §6b).

Number/string facts below without a marker are `[I]`.

### Numbers are Java `BigDecimal`

- **`Eq` is scale-sensitive, `Less`/`More` are not.** `[C]` `Eq` behaves as `BigDecimal.equals()`
  (`2.0` ≠ `2`), `Less`/`More` as `compareTo`. Readings: `2.0 = 2` false, `4/2 = 2` false, `4/2 <> 2` true,
  `4/2 >= 2` true, `1+1.0 = 2` false (`Plus` carries the operand scale), `0.1+0.2 = 0.3` true (same scale).
  A divisor guard `Eq 0` lets `1 / (0.5 − 0.5)` (= `0.0`) through to native division.
  **Rule: never compare numbers with `Eq`.** Equality = «not `l < r` and not `l > r`»; a zero test = not
  less and not more than 0; `>=` = «if `l < r` then false else true», `<=` mirrored via `More`.
  Any `Eq` guard inherits the defect: `x = 0` misses `0.0`, `y = intPart(y)` rejects
  `2.0`. An off-stand decimal simulator is scale-insensitive and can NEVER reproduce this — only the stand can.
- **Native division: scale 30** (30 digits after the point), **no exception** on non-terminating quotients
  (`1/3` → `0.333333333333333333333333333333`, `4/2` → `2.000000000000000000000000000000`). `[C]`
- `Div` keeps full precision; what a number FIELD shows is the field's display format (`1/3*1000000` →
  `333333.333`). `[C]`
- Multiplication is exact `[I]`; a negative integer power computed as `1 / pow_int` carries hundreds of
  digits until the division rounds to 30 dp (`1.015^(−240)` worked) `[C]`.
- **`#Округлять дробную часть: N` is `setScale(N)`**: `round(1/3, 2)` → `0.33`; rounding to 12 leaves scale
  12 (`3.000000000000`). `[C]`
- `#Взять целую часть` truncates **toward zero** and normalises the scale (`int(9/2)` → `4`); behaviour on
  negative inputs is unknown `[U]`.
- **Division by zero: platform behaviour unverified** `[U]` — guard divisors with Less/More.
- Native number actions have no error channel; on huge arguments the IDE aborting the calculation is `[I]`.
- `Less`/`More` on a TEXT value would compare lexicographically (`"10" < "9"`) `[I]` — wrap both sides in
  `#В число`.

### Number ↔ text

- **`'' ⊕ число` is Java `BigDecimal.toString()`**: it keeps the scale (`3.000000000000`) and switches to
  scientific notation when the adjusted exponent < −6 — `0 / 100` → **`0E-30`**. `[C]` Any code parsing
  numbers out of text must accept an exponent
  (`^[-+]?[0-9]+(?:\.[0-9]+)?(?:[Ee][-+]?[0-9]+)?$`) or normalise zero.
- **No native "strip trailing zeros" is known** `[U]`. Working trim: guard `^[-+]?[0-9]+\.[0-9]+$` (a dot
  must be present, else `10` → `1`), strip zeros, drop a dangling `.` `[C]`.
- `#В число` parses `3.000000000000` fine. Strictness on spaces/empty strings is modelled as Java
  `new BigDecimal(String)` `[I]`; the decimal separator must be a DOT (`1,5` not recognised) `[U]`.

### Strings

- **`#Заменить(что, чем, всё)` replaces LITERALLY, not by regex**: `"a1b2".#Заменить("[0-9]","")` → `a1b2`.
  `[C]` A naive per-name replace corrupts longer names (parameter `n` inside `min`).
- **`#Подстрока` indices are 0-based**, end exclusive (Java-style `[I]`).
- **`#Подстрока` with `start >= end` does NOT return `""` — it returns the WHOLE string.** `[C]` Chopping a tail with `#Подстрока(хвост, 1, #Длина)`
  leaves a 1-char tail unchanged. **Guard: `ЕСЛИ конец > начало : … ИНАЧЕ : target = ""`.**
- **String `Eq` is case-sensitive** and nothing folds case (`Parameter.MRP+1` → 4326, `Parameter.mrp+1` →
  error). `[C]`
- Idiom: `('' ⊕ #код#) Eq #токен#` forces a text comparison when the operand type is unknown.

### Regex = `java.util.regex`

- No recursion `(?&name)`, no `(?(DEFINE))`; regex101 in PCRE2 only for experiments. Case-sensitive, no
  flags used. **Always anchor `^…$`** — whether `#Регулярка?` is matches- or find-semantics is unknown `[U]`.
- **A `PatternSyntaxException` is SWALLOWED**: the block returns `Нет` instead of erroring, so a broken
  pattern looks like "never matches". `[C]`
- Building a character class from data: inside `[…]` a `-` between two chars is a RANGE (`+-*` → `bad
  character range`; same risk for `]`, `^`, `\`), so escape punctuation — `"\" ⊕ #символ#` gives
  `^[^\+\-\*\/() ]$` for any order. **But never backslash a LETTER**: `\o` → `Illegal/unsupported escape
  sequence`, `\a` = BEL, `\d` = digit class — word operators (`or`, `and`) broke a method that way. The fix
  splits symbols by shape: single punctuation → escaped class member, words → alternation `^(?:A|B|…)$`.
  `[C]`
- Word-shape test that works: `^[A-Za-zА-Яа-яЁё_].*$`. A 21-alternative group worked in a pasted process.
- The `regExp` argument accepts a VARIABLE `[C]`; a method cannot be called inside a regex.

### Booleans and checkboxes

- **`Eq` between Bools answers right in every form** `[C]`: a computed Bool variable (`Пусть #ложь# = 1 > 2`)
  against `CONST no` / `yes`, two constants, a CALLED METHOD's Bool return value against `CONST no` / `yes`
  (directly and through a variable), and the gate `ЕСЛИ (Eq <метод>(), Нет) → Выйти из метода` — it fires and
  the statements after it do not run.
  **Style: test a boolean as `ЕСЛИ #переменная#` (`ifExprId` = VAR_REF or the call itself, else branch
  `exprId:null`)** — shorter than `Eq` against `Да`/`Нет`; an early exit from a branch and `FROM_CIRCLE`
  inside loops are fine.
- `Or`, `Xor`, `Not`, `LessEq`, `MoreEq`, `OrEq`, `AndNotEq` run correctly on a record `[C]` (§12a) — no need
  for nested IFs.
- A checkbox's value act as a bare IF condition fires both ways `[C]`. Concatenated into a text it gives `true` / `false` `[C]` — the same as a
  computed Bool (`'' ⊕ (Да Or Нет)` → `true`); not `yes`, `Да` or `1`.

### Control flow and program structure — hard limits

- **`ИНАЧЕ ЕСЛИ` executes exactly ONE branch** of the chain; "try each candidate until one matches" must be
  written as independent sequential `ЕСЛИ` blocks.
- **No while-loop** — counted loop and foreach only; a counted loop with a pass cap guards
  recursion/fixed points. The bound is evaluated once on entry and the
  counter runs from 1 `[C]` (§12): changing the bound's variable inside the body does not shorten the loop —
  leave it with `Выйти из цикла`.
- **No arrays** (hence no stack). **No dynamic dispatch**: a method cannot be called by a name taken from
  data `[C]`, a dictionary field cannot hold a script — one explicit branch per operation.
- **No iteration over the fields of an instance, nor over BO codes**: each field read is a compiled
  `ExprAct` with its own actId, so a name → field mapping is written out (one IF per field) and a field
  newly added to a BO is invisible to such code until the code is extended.
- **`findByFilter` reads a dictionary row at runtime** `[C]`; matching by `code` is case-sensitive.

### Idioms

- **Bounded while**: `ЦИКЛ i : "200"` + `Выйти из цикла` on the exit condition. `[C]`
- **Bool as condition**: a Bool variable (or a Bool-returning act such as `isEmpty`,
  `doesItMatchARegularExpression`) directly as `ifExprId`, no `= Да`; its complement is a bare «Иначе», not
  `Eq(x, Нет)` — shorter, and `Eq` on Bools works too (§15).
- A Number 0/1 flag where an "is it set" test is needed inside an elif chain.
- **Substring guard**: `ЕСЛИ конец > начало : target = #Подстрока(src, i, j) ИНАЧЕ : target = ""`.
- `'' Concat <параметр>` as the first block of a body to pin a String type (§14).


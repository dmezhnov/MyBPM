## 12. actIds

### String — `-K-FIX-T-String` `[C]` unless marked

```
#Регулярка?   F-doesItMatchARegularExpression-K-FIX-T-String   arg regExp (accepts a VAR_REF)
#Подстрока    F-substring-K-FIX-T-String                       args startIndex, endIndex
#Длина        F-length-K-FIX-T-String
#Пусто?       F-isEmpty-K-FIX-T-String
#Заменить     F-replaceByTemplate-K-FIX-T-String               args target, replacement, needReplaceAll
#В число      F-convertToBigDecimal-K-FIX-T-String
#Содержит     F-contains-K-FIX-T-String                        arg fragment — runs: 'abc' ∋ 'b' → Да, 'z' → Нет
```

There is **no `indexOf`** in the known String palette (not proven exhaustive).

### Number — `-K-FIX-T-BigDecimal`

Full palette: operators `≥ ≤ ≠ • > = < / - +`;
`#не чётное ли?`, `#Чётное ли?`, `#Пусто?`, `#Превратить в русскую пропись`, `#Превратить в казахскую
пропись`, `#Превратить в дату`, `#Округлять дробную часть: <N>`, `#Округлить до целого`, `#Модуль`,
`#Взять целую часть`, `#Взять дробную часть`. **No `ceil`.**

```
#Взять целую часть        F-intPart-K-FIX-T-BigDecimal
#Взять дробную часть      F-fractionPart-K-FIX-T-BigDecimal
#Модуль                   F-abs-K-FIX-T-BigDecimal
#не чётное ли?            F-isOdd-K-FIX-T-BigDecimal
#Округлить до целого      F-round-K-FIX-T-BigDecimal
#Округлять дробную часть  F-roundFractionPart-K-FIX-T-BigDecimal   arg value
```

`#Чётное ли?` = `F-isEven-K-FIX-T-BigDecimal` (§12a) — runs: `4` → Да, `3` → Нет `[C]`. Natives accept any BigDecimal.

### Field access (DYN)

- **Field**: `F-<field code>-K-DYN-S-boi_fields`, an `ExprAct` without args. Built from the FIELD CODE
  only, so two BOs with the same field codes get identical actIds, and case is preserved (`Argument` →
  `F-Argument-…`). **A field created in a BO therefore needs no id exchange with the IDE** (unlike method
  parameter ids), but the code must be EXACT — the IDE marks an absent code red. `[C]`
- **Value**: `.#Значение` = `F-VALUE-K-DYN-R-D-S-boi_fields` — the ONLY generic value accessor
  (checkbox/number/text/lists all go through it). The field act returns a **reference**, so
  **reading a value is two hops**:

  ```
  field  ExprAct{ leftExprId: VAR_REF(<object var>), actId: "F-<code>-K-DYN-S-boi_fields" }
  value  ExprAct{ leftExprId: <field>,               actId: "F-VALUE-K-DYN-R-D-S-boi_fields" }
  .RUS   ExprAct{ leftExprId: <value>,               actId: "F-RUS-K-DYN-S-TextLang" }   // multilingual only
  ```

  Without `VALUE` a variable receives a REFERENCE. Comparison seems to dereference `[I]`; **Concat does
  not** (the reference lands in the string). **Rule: every value read goes through `.#Значение`.** `[C]`
- **Multilingual (`INPUT_TEXT_LANG`) = three hops**: `.Значение на языке Русский` = `F-RUS-K-DYN-S-TextLang`
  (IDE: `#На русском#`). The system `label` of every dictionary is TextLang → `label.VALUE.RUS`. Plain
  `INPUT_TEXT`/`TEXTAREA` fields (`code`, `name`, `description`) are read WITHOUT the RUS hop. Making a
  field multilingual later means adding that hop in every script. `[C]` **Writing** one language goes the
  other way: `F-VALUE_IN_LANG-K-DYN-R-D-S-boi_fields` (`language` = `MybpmLang` `RUS`) on the field
  reference, `~Поле~.#Значение на языке(Язык.RUS) = …`; assigning to `.#Значение.Значение на языке Русский`
  is a silent no-op. `[C]`
- **Collections (link-many)**: `~Параметры~ = ~Модель заявки~.params`, iterated by `BlockForeach` over
  `<list field>.#Значение` (the list needs the VALUE hop too); the loop source may be a nested act without
  an intermediate variable. Create instance `F-CI-K-DYN-R-C-S-bo_fields` (left = `BoRefCode`),
  add `F-ADD-K-DYN-R-D-S-boi_fields` (arg `adding`), count `F-COUNT-K-DYN-R-D-S-boi_fields`.
- **Checkbox**: the value act used directly as an `Если` condition works both ways `[C]`; concatenated into a text it reads `true` / `false` (English, lower case) `[C]` (§15).
- **Process record**: `ЭТОТ_ПРОЦЕСС.F-<code>-K-DYN-S-boi_fields` (§16).

### SingleSelect («Единичный выбор»)

Not a reference to a dictionary — in a card it renders as a chip that looks like a link. Read in two hops
(`.<поле>` → `.#Значение`, no RUS) and compare against an option constant, never against text:

```json
{"actId":"F-operator_type-K-DYN-S-boi_fields"}
{"actId":"F-VALUE-K-DYN-R-D-S-boi_fields"}
{"exprValueType":"CONST","constType":"SingleSelectRefCode","boCode":"Operator",
 "fieldCode":"operator_type","optionId":"INDEX_BINARY",
 "valueType":{"type":"SingleSelect","baseType":"SingleSelectRefCode",
              "boCode":"Operator","fieldCode":"operator_type"}}
```

`boCode` = the BO owning the field; **in an archive the key is `optionCode` = the option CODE given at
creation; on the stand / clipboard it is `optionId` = the option's stand id** `[C]` (an archive `optionId` is
dropped silently and the assignment writes an empty option). An option **cannot be held in a local variable** — carry a numeric code instead `[I]`.

### Dictionary search

`<BoRefCode "Operator">.F-findByFilter-K-FIX-T-BoRefCode` (IDE: «НайтиПоФильтру») returns the rows; loop
over them and read e.g. `#оператор#.Значение.#Значение.Русский`. **Available in METHODS too**, not only in
processes `[C]`.

**Field and dictionary references are compile-time constants** `[I]`: the field actId is a literal and a
dictionary's `boCode` is a CONST inside the expression's `valueType`. Therefore reading "the field named in
a variable" needs one IF per field, and a dictionary whose code is computed at run time cannot be
enumerated (§15).


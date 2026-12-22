## 12a. The whole palette — read off the stand's own catalogue API `[C]`

**A lookup table, never read top to bottom:** open it only when a script needs an action, function or object
that 0S.5–0S.8 do not show, and jump to its subheading («Searching records», «Built-in objects» …).

The IDE builds every list it shows from six calls of `v2/script` (`MYBPM-UI-API.md` §5g «The catalogue
calls»). **This section is the complete language; anything not here does not exist.**

### The toolbox — what the IDE's left panel really holds `[C]`

| panel row | creates | JSON |
|---|---|---|
| ТОЧКА ВХОДА / method hat | `BlockFixEntryPoint` (hook, process) or `BlockFixMethod` (local method) | §10 |
| «Пусть переменная = ⬭» | `BlockNewVar` | §10 |
| «⬭ = ⬭» + «‹значение›» | `BlockAssign` + an empty `ExprValue` | §10 |
| «Выход» + «⬭.‹действие›» | `BlockExit` + an empty `ExprAct` | §10 |
| «‹Вызов метода›» | `ExprCall` | §11 |
| «Если ⬡ то» / «Цикл элемент :» | `BlockIf` / `BlockForeach` | §10 |
| `+` `∙` `И` `=` | `ExprOp` Plus / Mul / And / Eq — the operator is changed afterwards from the value's action list | §11 |

A **hidden «old elements» panel** exists (shown only when `load-script-meta-state` answers
`showPanelWithOldElements:true`): `BlockSetVar` (`varType` `LocalCreate`/`LocalRef`),
`BlockSetField`, `BlockObject`, `BlockReturn` (or `BlockSwitchExit` in a `SwitchCondition` script),
`ExprConst` (`valueBool`/`valueNumber`/`valueTxt`), `ExprVar`, `ExprField`, `ExprObject`, `ExprNewBoi`,
`ExprBoiFind`, `ExprCreateObject`, `BlockFunc`, `ExprFunc`. **Do not generate them**: `translate-script`
accepts a `BlockFunc` but answers `WARN used_deprecated_blocks` «…оптимизация компиляции отключена» —
the whole script then runs unoptimised. Everything they did is reachable through the modern elements.

### Every `opType` — 17, with the operators each one may be chained with in `more` `[C]`

These 17 are all the values there are.

| `opType` | sign | result | may continue in `more` with |
|---|---|---|---|
| `Concat` | ◊ | Text | Concat |
| `Plus` `Minus` `Mul` `Div` | + - ∙ / | Number | Plus Minus Mul Div |
| `And` `Or` `Xor` | И ИЛИ ИЛИ-ИЛИ | Bool | And Or Xor |
| `Not` | НЕ | Bool | — (**unary: `leftExprId` only**) |
| `Less` `LessEq` `More` `MoreEq` | < ⩽ > ⩾ | Bool | Less LessEq More MoreEq |
| `Eq` | = | Bool | `OrEq` («или =»: `a = x или = y`) |
| `NotEq` | ≠ | Bool | `AndNotEq` («и ≠») |

`Or`, `Not`, `Xor`, `LessEq`, `MoreEq`, `OrEq` and `AndNotEq` all **compile** (`translate-script`
`success:true`) and **run correctly on a record** `[C]`; so do `#Содержит` and `#Чётное ли?`. In the action list of a value an operator appears as a pseudo-action
`K-OP-OP-<opType>`; that id is never written into a script — choosing it produces an `ExprOp`.

**A wrong `opType` string destroys the BO's scripts** — see §17 trap 26 before you write one by hand.

### Value kinds of `ExprValue` — the 15 entries of «выберите значение» `[C]`

`load-const-value-type-list` returns them; the key names are those `load-const-form` binds (`recordIdDotPaths`
/ `updateDotPathMap` / `textDotPath`).

| UI | `exprValueType` / `constType` | keys |
|---|---|---|
| Переменная | `VAR_REF` | `varBlockId` |
| **ЭТА ИНСТАНЦИЯ** (BO script) / ЭТОТ ПРОЦЕСС (process) | `THIS_PROCESS`, `constType:"BoiRefCode"` | — the record the script runs on |
| Текст / Число | `CONST` `String` / `BigDecimal` | `value` (a string) |
| Да/Нет | `CONST` `Boolean` | `value` `"yes"`/`"no"` |
| Дата/время | `CONST` `Date` | `value` (format not captured `[U]`) |
| Гео-координаты | `CONST` `GeoPoint` | `latitude`, `longitude`, `geoPointShowType` (`DEGREES_PARTS`/`DEGREES_MIN_SEC`) |
| Бизнес-объект (тип) / (экземпляр) | `CONST` `BoRefCode` / `BoiRefCode` | `boCode` / `boCode`+`boiId` |
| Одиночный выбор | `CONST` `SingleSelectRefCode` | `boCode`, `fieldCode`, `optionId` (stand id; in an archive `optionCode` = the code) |
| **Перечисление** | `CONST` `Enum` | **`enumBaseType`, `enumValue`**; `valueType:{type:"EnumRef",baseType:<enum>,enumNativeName:<enum>}` |
| **Встроенные объекты** | `CONST` `JavaObjectFactories` | **`objectDescriptor`** (table below); `valueType:{type:"Object",baseType:<class>}` |
| Метод скрипта | `CONST` `ScriptMethodRef` | `value` (for a timer / a confirm-form button) |
| Печатная форма | `CONST` `PrintFormRef` | `boCode`, `printFormCode` |
| Аналитика | `CONST` `ReportRefCode` | `reportCode` |

Enum literal: `{"type":"ExprValue","exprValueType":"CONST","constType":"Enum",
"valueType":{"type":"EnumRef","baseType":"DateDeltaUnit","enumNativeName":"DateDeltaUnit"},
"enumBaseType":"DateDeltaUnit","enumValue":"DAYS"}`.

### Enumerations — the 16 that exist `[C]`

| enum | values (`enumValue` → label) |
|---|---|
| `EdsSignerType` | `PHYSICAL` PHYSICAL, `LEGAL` LEGAL |
| `MybpmSignatureType` | `EDS` EDS, `OTP` OTP |
| `AlignmentVertical` | `TOP` К ВЕРХНЕМУ КРАЮ, `CENTER` ПО СЕРЕДИНЕ, `BOTTOM` К НИЖНЕМУ КРАЮ, `JUSTIFY` JUSTIFY, `DISTRIBUTED` DISTRIBUTED |
| `AlignmentHorizontal` | `GENERAL` ПО УМОЛЧАНИЮ, `LEFT` К ЛЕВОМУ КРАЮ, `CENTER` ПО ЦЕНТРУ, `RIGHT` К ПРАВОМУ КРАЮ, `FILL` ЗАПОЛНИТЬ ВСЮ ШИРИНУ, `JUSTIFY` ЗАПОЛНИТЬ ВСЮ ШИРИНУ КРОМЕ ПОСЛЕДНЕЙ, `CENTER_SELECTION` CENTER_SELECTION, `DISTRIBUTED` DISTRIBUTED |
| `DateDeltaUnit` | `MILLI_SECONDS` миллисекунды, `SECONDS` секунды, `MINUTES` минуты, `HOURS` часы, `DAYS` дни, `MONTHS` месяцы, `YEARS` годы |
| `RestRequestMethod` | `GET` GET, `POST` POST, `PUT` PUT |
| `TimePattern` | `HH_MM_COLON` ЧЧ:ММ |
| `DatePattern` | `DD_MM_YYYY_DOT` ДД.ММ.ГГГГ, `DD_MM_YY_DOT` ДД.ММ.ГГ, `DD_MM_YYYY_SLASH` ДД/ММ/ГГГГ, `DD_MM_YY_SLASH` ДД/ММ/ГГ, `DD_MM_YYYY_DASH` ДД-ММ-ГГГГ, `DD_MM_YY_DASH` ДД-ММ-ГГ, `YYYY_MM_DD_DOT` ГГГГ.ММ.ДД, `YY_MM_DD_DOT` ГГ.ММ.ДД, `YYYY_MM_DD_SLASH` ГГГГ/ММ/ДД, `YY_MM_DD_SLASH` ГГ/ММ/ДД, `YY_MM_DD_DASH` ГГГГ-ММ-ДД, `YYYY_MM_DD_DASH` ГГ-ММ-ДД |
| `ReportFilterSortType` | `ASC` По возрастанию, `DESC` По убыванию |
| `ElectronicBorderStyle` | `NONE` НЕТ ГРАНИЦЫ, `THIN` ЛИНИЯ ТОНКАЯ, `MEDIUM` ЛИНИЯ СРЕДНЕЙ ТОЛЩИНЫ, `THICK` ЛИНИЯ ТОЛСТАЯ, `HAIR` ЛИНИЯ ОЧЕНЬ ТОНКАЯ, `DASHED` ЧЁРТОЧКАМИ ТОНКИМИ, `MEDIUM_DASHED` ЧЁРТОЧКАМИ СРЕДНЕЙ ТОЛЩИНЫ, `DOTTED` ТОЧЕЧКАМИ ТОНКИМИ, `DOUBLE` ДВОЙНАЯ ЛИНИЯ, `DASH_DOT` ЧЕРТА ТОЧКА ТОНКАЯ, `MEDIUM_DASH_DOT` ЧЕРТА ТОЧКА СРЕДНЕЙ ТОЛЩИНЫ, `DASH_DOT_DOT` ЧЕРТА ТОЧКА ТОЧКА ТОНКАЯ, `MEDIUM_DASH_DOT_DOT` ЧЕРТА ТОЧКА ТОЧКА СРЕДНЕЙ ТОЛЩИНЫ, `SLANTED_DASH_DOT` НАКЛОННАЯ ЧЕРТА ТОЧКА |
| `ElectronicUnderline` | `SINGLE` ЛИНИЯ, `DOUBLE` ДВОЙНАЯ ЛИНИЯ, `NONE` НЕТ ПОДЧЁРКИВАНИЯ |
| `MybpmFileType` | `PDF` PDF, `DOC` DOC, `UNKNOWN` UNKNOWN |
| `MybpmUrlType` | `OPEN_BOI_CREATE` Открыть создание экземпляра, `OPEN_BOI_EDIT` Открыть экземпляр на изменение, `SET_NEW_PASS` Получение ссылки на установку пароля |
| `ElectronicCellType` | `TEXT` Текст, `NUMBER` Число, `DATE` Дата, `BOOL` Да/Нет, `FORMULA` Формула |
| `Color` | `RED` красный, `GREEN` зеленый, `YELLOW` желтый, `BLUE` синий, `ORANGE` оранжевый, `PURPLE` фиолетовый |
| `MybpmLang` | `RUS` RUS, `ENG` ENG, `KAZ` KAZ, `QAZ` QAZ |
`DatePattern`: two CODES are swapped **on the platform side**, the labels tell the truth `[C]` — `YY_MM_DD_DASH`
(label «ГГГГ-ММ-ДД») prints `2026-10-01`, `YYYY_MM_DD_DASH` (label «ГГ-ММ-ДД») prints `26-10-01`. The others print
what their names say (`DD_MM_YYYY_DOT` 01.10.2026, `DD_MM_YY_SLASH` 01/10/26, `YY_MM_DD_DOT` 26.10.01). For an ISO date
write `YY_MM_DD_DASH`.

**Enum arguments run** `[C]`: an `Enum` CONST in `argExprIds` works — `dateToString(pattern)`,
`convertToDate(datePattern)`, `incDate(amount, unit)` (`MONTHS` +1 → next month, `HOURS` 36 → next day+12h),
`diff`, `equals`; and an enum may be held in a variable (`Пусть #u# = HOURS`, then `unit: VAR_REF`). Semantics:
`a.diff(b, DAYS)` = **b − a** (`(d+3 дня).diff(d)` = −3); `a.equals(b, unit)` compares truncated to
the unit (d+5 h equals d by `DAYS` = Да, by `HOURS` = Нет).

### Built-in objects («Встроенные объекты») — the 22 factories `[C]`

`load-value-ext-type-for-expr` gives the type each returns; a factory is an `ExprValue` constant, so it is
written wherever a value is expected (usually `Пусть #x# = <factory>`).

| `objectDescriptor` | UI | returns |
|---|---|---|
| `BEAN_METHOD-GeoMapExtensions-geoMap` | Карта | `Object/GeoMap` |
| `BEAN_METHOD-DateExtensions-now` | Сейчас | `Date` |
| `BEAN_METHOD-MybpmSystemFactory-newMybpmSystem` | Система | `Object/MybpmSystem` |
| `BEAN_METHOD-MybpmLangFactory-getSystemDefaultLanguage` | Системный язык | `EnumRef/MybpmLang` |
| `BEAN_METHOD-ScriptEmailFactory-newScriptEmail` | Создать Email | `Object/ScriptEmail` |
| `BEAN_METHOD-JsonExtensions-createJsonArr` | Создать Json [] массив | `Object/JsonDeck[]` |
| `BEAN_METHOD-JsonExtensions-createJsonDeck` | Создать Json {} объект | `Object/JsonDeck` |
| `BEAN_METHOD-JsonExtensions-createScriptMultipartForm` | Создать Multipart Form | `Object/ScriptMultipartForm` |
| `BEAN_METHOD-RestExtensions-createJsonDeck` | Создать Rest-запрос | `Object/RestRequest` |
| `BEAN_METHOD-ScriptSmsFactory-newScriptSms` | Создать Sms | `Object/ScriptSms` |
| `BEAN_METHOD-UuidExtension-createManagerUUID` | Создать UUID-менеджер | `Object/ManagerUUID` |
| `BEAN_METHOD-MybpmFileExtensions-createArchiveManager` | Создать Архивариус | `Object/ArchiveManager` |
| `BEAN_METHOD-MybpmSignatureFactory-newSignedField` | Создать Подписанное поле | `Object/SignedField` |
| `BEAN_METHOD-MybpmSignatureFactory-newScriptEmail` | Создать Подпись | `Object/MybpmSignature` |
| `BEAN_METHOD-XmlExtensions-createScriptXmlManager` | Создать конструктор XML/JSON | `Object/ScriptXmlManager` |
| `BEAN_METHOD-MybpmUrlFactory-create` | Создать конструктор ссылок | `Object/MybpmUrl` |
| `BEAN_METHOD-ScriptMultiLangTextFactory-newMultiLangText` | Создать мультиязычный текст | `Object/ScriptMultiLangText` |
| `BEAN_METHOD-ScriptNotificationFactory-newScriptNotification` | Создать оповещение | `Object/ScriptNotification` |
| `BEAN_METHOD-ScriptMethodTimerFactory-newScriptMethodTimer` | Создать таймер | `Object/ScriptMethodTimerPlaque` |
| `BEAN_METHOD-ConfirmFormFactory-newConfirmForm` | Создать форму подтверждения | `Object/ConfirmForm` |
| `BEAN_METHOD-ElectronicTableExtensions-newElectronicColorWrapper` | Создать цветовую палитру | `Object/ElectronicColorPalette` |
| `BEAN_METHOD-ElectronicTableExtensions-createElectronicTableBo` | Создать электронную таблицу | `Object/ElectronicTableBo` |
### Actions on the basic value types `[C]`

`argExprIds` keys are the `argId`s below; `?` marks an argument the IDE lets you leave empty. Every type
also offers the operators its row in the `opType` table allows.

**Текст `Text/String`**

```text
F-toBase64-K-FIX-T-String                            -> Base64                                () → Text/String
F-isBigDecimal-K-FIX-T-String                        #Число ли?                               () → Bool/boolean
F-killSides-K-FIX-T-String                           #Убрать по краям                         (countLeft:Number/BigDecimal?, countRight:Number/BigDecimal?) → Text/String
F-trim-K-FIX-T-String                                #Убрать все пробелы по бокам             () → Text/String
F-doesItMatchARegularExpression-K-FIX-T-String       #Соответствует ли регулярному выражению  (regExp:Text/String?) → Bool/boolean
F-contains-K-FIX-T-String                            #Содержит ли                             (fragment:Text/String?) → Bool/boolean
F-isEmpty-K-FIX-T-String                             #Пусто?                                  () → Bool/boolean
F-strToJsonDeck-K-FIX-T-String                       #Преобразовать в Json {} объект          () → Object/JsonDeck
F-strToJsonArr-K-FIX-T-String                        #Преобразовать в Json [] массив          () → Object/JsonDeck[]
F-substring-K-FIX-T-String                           #Подстрока,                              (startIndex:Number/BigDecimal?, endIndex:Number/BigDecimal?) → Text/String
F-cutRight-K-FIX-T-String                            #Отрезать справа                         (count:Number/BigDecimal) → Text/String
F-cutLeft-K-FIX-T-String                             #Отрезать слева                          (count:Number/BigDecimal) → Text/String
F-cutMiddle-K-FIX-T-String                           #Отрезать по середине                    (count:Number/BigDecimal, skipCount:Number/BigDecimal, skipLeft:Bool/Boolean) → Text/String
F-remove-K-FIX-T-String                              #Исключить из строки                     (regex:Text/String?) → Text/String
F-returnLastIndex-K-FIX-T-String                     #Индекс конца последней подстроки        (indexStr:Text/String?) → Number/BigDecimal
F-writeToFile-K-FIX-T-String                         #Записать в файл                         (fileName:Text/String) → File/MybpmFile
F-replaceByIndexes-K-FIX-T-String                    #Заменить текст по индексу               (startIndex:Number/BigDecimal?, endIndex:Number/BigDecimal?, fragment:Text/String?) → Text/String
F-replaceByTemplate-K-FIX-T-String                   #Заменить                                (target:Text/String?, replacement:Text/String?, needReplaceAll:Bool/boolean) → Text/String
F-isDefined-K-FIX-T-String                           #Есть символ(ы)?                         () → Bool/boolean
F-length-K-FIX-T-String                              #Длина                                   () → Number/BigDecimal
F-partAfter-K-FIX-T-String                           #Всё правее                              (index:Number/BigDecimal?) → Text/String
F-concat-K-FIX-T-String                              #Вставить подстроку                      (sharedString:Text/String?, index:Number/BigDecimal?) → Text/String
F-convertToBigDecimal-K-FIX-T-String                 #В число                                 () → Number/BigDecimal
F-convertToLowerCase-K-FIX-T-String                  #В нижний регистр                        () → Text/String
F-convertToDate-K-FIX-T-String                       #В дату                                  (datePattern:EnumRef/DatePattern) → Date
F-convertToUpperCase-K-FIX-T-String                  #В верхний регистр                       () → Text/String
F-contentType_to_fileExtension-K-FIX-T-String        #Content-Type конвертировать в расширение файла () → Text/String
F-textToFile-K-FIX-T-String                          #Base64 преобразовать в файл             (fileName:Text/String) → File/MybpmFile
operators: Concat NotEq Eq
```

**Число `Number/BigDecimal`**

```text
F-isOdd-K-FIX-T-BigDecimal                           #не чётное ли?                           () → Bool/boolean
F-isEven-K-FIX-T-BigDecimal                          #Чётное ли?                              () → Bool/boolean
F-isNull-K-FIX-T-BigDecimal                          #Пусто?                                  () → Bool/boolean
F-numberToWordsRU-K-FIX-T-BigDecimal                 #Превратить в русскую пропись            () → Text/String
F-numberToWordsKZ-K-FIX-T-BigDecimal                 #Превратить в казахскую пропись          () → Text/String
F-toDate-K-FIX-T-BigDecimal                          #Превратить в дату                       () → Date
F-roundFractionPart-K-FIX-T-BigDecimal               #Округлять дробную часть:                (value:Number/BigDecimal?) → Number/BigDecimal
F-round-K-FIX-T-BigDecimal                           #Округлить до целого                     () → Number/BigDecimal
F-abs-K-FIX-T-BigDecimal                             #Модуль                                  () → Number/BigDecimal
F-intPart-K-FIX-T-BigDecimal                         #Взять целую часть                       () → Number/BigDecimal
F-fractionPart-K-FIX-T-BigDecimal                    #Взять дробную часть                     () → Number/BigDecimal
operators: MoreEq LessEq NotEq Mul More Eq Less Div Minus Plus
```

**Да/Нет `Bool/Boolean`**

```text
operators: NotEq Not Xor Or And Eq
```

**Дата `Date` (DATE, FULL_DATE, TIME, YEAR, YEAR_AND_MONTH)**

```text
F-incWorkingDate-K-FIX-T-Date                        увеличить (рабочие)                      (amount:Number/BigDecimal, unit:EnumRef/DateDeltaUnit, irgUnit:Bo/BoiRefCode) → Date
F-incDate-K-FIX-T-Date                               увеличить                                (amount:Number/BigDecimal, unit:EnumRef/DateDeltaUnit) → Date
F-isEquals_GMD-K-FIX-T-Date                          сравнить (ГМД)                           (anotherDate:Date) → Bool/boolean
F-changeTime-K-FIX-T-Date                            сменить время                            (time:Date?) → Date
F-diffWorkingDate-K-FIX-T-Date                       разница (рабочие)                        (anotherDate:Date, unit:EnumRef/DateDeltaUnit) → Number/BigDecimal
F-diff-K-FIX-T-Date                                  разница                                  (anotherDate:Date, unit:EnumRef/DateDeltaUnit) → Number/BigDecimal
F-equals-K-FIX-T-Date                                равно                                    (anotherDate:Date, unit:EnumRef/DateDeltaUnit) → Bool/boolean
F-isDayOff-K-FIX-T-Date                              праздничный или выходной день            () → Bool/boolean
F-extractMonth-K-FIX-T-Date                          получить месяц (1-12)                    () → Number/BigDecimal
F-extractYear-K-FIX-T-Date                           получить год                             () → Number/BigDecimal
F-toPeriod-K-FIX-T-Date                              период                                   (to:Date?) → Object/Period
F-notEquals-K-FIX-T-Date                             не равно                                 (anotherDate:Date, unit:EnumRef/DateDeltaUnit) → Bool/boolean
F-lessEq-K-FIX-T-Date                                меньше или равно                         (anotherDate:Date, unit:EnumRef/DateDeltaUnit) → Bool/boolean
F-less-K-FIX-T-Date                                  меньше                                   (anotherDate:Date, unit:EnumRef/DateDeltaUnit) → Bool/boolean
F-extractDayOfMonth-K-FIX-T-Date                     изъять день месяца                       () → Number/BigDecimal
F-isDefined-K-FIX-T-Date                             заполнена?                               () → Bool/boolean
F-moreEq-K-FIX-T-Date                                больше или равно                         (anotherDate:Date, unit:EnumRef/DateDeltaUnit) → Bool/boolean
F-more-K-FIX-T-Date                                  больше                                   (anotherDate:Date, unit:EnumRef/DateDeltaUnit) → Bool/boolean
F-extractDayWeek-K-FIX-T-Date                        Получить день недели                     () → Number/BigDecimal
F-dateToString-K-FIX-T-Date                          Дата в строку                            (pattern:EnumRef/DatePattern) → Text/String
F-timeToString-K-FIX-T-Date                          Время в строку                           (pattern:EnumRef/TimePattern) → Text/String
operators: NotEq Eq
```

The «(рабочие)» functions and `isDayOff` count by the stand's working-time schedule `[I]`: weekday working hours
plus periods of «Выходные и праздничные дни», kept per org unit (company, department, group, user; a unit without
its own inherits its parent's). `isDayOff` reads the company's; `irgUnit` of `incWorkingDate` picks the unit. No
archive, script or xlsx sets that schedule: it is set on the stand (`MYBPM-UI-API.md` §5p).

**Период `Period` (PERIOD, PERIOD_TIME)**

```text
F-diffPeriod-K-FIX-T-Period                          разница                                  (unit:EnumRef/DateDeltaUnit) → Number/BigDecimal
F-first-K-FIX-T-Period                               первая дата-время                        () → Date
F-second-K-FIX-T-Period                              вторая дата-время                        () → Date
operators: NotEq Eq
```

**Мультиязычный текст `TextLang`**

```text
F-KAZ-K-DYN-S-TextLang                               Значение на языке Қазақша                () → Text/String
F-RUS-K-DYN-S-TextLang                               Значение на языке Русский                () → Text/String
F-QAZ-K-DYN-S-TextLang                               Значение на языке Qazaqsha               () → Text/String
F-ENG-K-DYN-S-TextLang                               Значение на языке English                () → Text/String
operators: NotEq Eq
```

**Гео-точка `GeoPoint`**

```text
F-getLatitude-K-FIX-T-GeoPoint                       #широта                                  () → Number/BigDecimal
F-getLongitude-K-FIX-T-GeoPoint                      #долгота                                 () → Number/BigDecimal
operators: NotEq Eq
```

**Одиночный выбор `SingleSelect/SingleSelectRefCode` (DROPDOWN_SINGLE, RADIO_BUTTON_GROUP)**

```text
F-isEmpty-K-FIX-T-SingleSelectRefCode                пусто?                                   () → Bool/boolean
F-getBoiFieldOptionValue-K-FIX-T-SingleSelectRefCode Текст                                    () → Text/String
F-getBoiFieldOptionShown-K-FIX-T-SingleSelectRefCode Получить видимость                       (boiRefCode:Bo/BoiRefCode, boiRefCodeOrgUnit:Bo/BoiRefCode?) → Bool/boolean
F-extractBoCode-K-FIX-T-SingleSelectRefCode          Код БО                                   () → Text/String
F-replaceByLabel-K-FIX-T-SingleSelectRefCode         Заменить по тексту                       (text:Text/String) → SingleSelect/SingleSelectRefCode
F-setBoiFieldOptionShown-K-FIX-T-SingleSelectRefCode Видимость                                (boiRef:Bo/BoiRefCode, boiRefOrgUnit:Bo/BoiRefCode?, value:Bool/boolean) → —
operators: NotEq Eq
```

**Любой массив `…[]` (`-K-FIX-T-Iterable`)**

```text
F-contains-K-FIX-T-Iterable                          содержит ли                              (element:Object) → Bool/boolean
F-count-K-FIX-T-Iterable                             размер                                   () → Number/BigDecimal
F-isEmpty-K-FIX-T-Iterable                           пустой?                                  () → Bool/boolean
F-last-K-FIX-T-Iterable                              последний                                () → Object
F-first-K-FIX-T-Iterable                             первый                                   () → Object
F-add-K-FIX-T-Iterable                               добавить                                 (element:Object?) → —
F-get-K-FIX-T-Iterable                               взять                                    (index:Number/BigDecimal) → Object
operators: 
```

**`Bo/BoiRef` (ссылка без кода; из функций)**

```text
F-boiRef_to_boiRefCode-K-FIX-T-BoiRef                #С кодом                                 () → Bo/BoiRefCode
F-boiRef_to_boCode-K-FIX-T-BoiRef                    #Дай код БО                              () → Text/String
F-boiRef_to_boiId-K-FIX-T-BoiRef                     #Дай идентификатор инстанции БО          () → Text/String
F-boiRef_to_boId-K-FIX-T-BoiRef                      #Дай идентификатор БО                    () → Text/String
operators: NotEq Eq
```

**`BoField/BoiFieldRef`**

```text
F-boiFieldRef_to_BoiFieldRefCode-K-FIX-T-BoiFieldRef #С кодом                                 () → BoField/BoiFieldRefCode
F-boiFieldRef_to_fieldCode-K-FIX-T-BoiFieldRef       #Дай код поля БО                         () → Text/String
F-boiFieldRef_to_boCode-K-FIX-T-BoiFieldRef          #Дай код БО                              () → Text/String
F-boiFieldRef_to_fieldId-K-FIX-T-BoiFieldRef         #Дай идентификатор поля БО               () → Text/String
F-boiFieldRef_to_boiId-K-FIX-T-BoiFieldRef           #Дай идентификатор инстанции БО          () → Text/String
F-boiFieldRef_to_boId-K-FIX-T-BoiFieldRef            #Дай идентификатор БО                    () → Text/String
operators: NotEq Eq
```

**Подпись `Object/MybpmSignature`**

```text
F-type-K-FIX-T-MybpmSignature                        Тип подписи (MybpmSignatureType)         () → EnumRef/MybpmSignatureType
F-extendedKeyUsages-K-FIX-T-MybpmSignature           Список кодов использования сертификата   () → Text/String[]
F-serialNumber-K-FIX-T-MybpmSignature                Серийный номер сертификата               () → Text/String
F-mail-K-FIX-T-MybpmSignature                        Почта получателя сертификата             () → Text/String
F-fullName-K-FIX-T-MybpmSignature                    Полное имя                               () → Text/String
F-signedFields-K-FIX-T-MybpmSignature                Подписанные поля                         () → Object/SignedField[]
F-signedFiles-K-FIX-T-MybpmSignature                 Подписанные документы                    () → File/MybpmFile[]
F-getPersonBoiRefCode-K-FIX-T-MybpmSignature         Подписавший пользователь                 () → Bo/BoiRefCode
F-phoneNumber-K-FIX-T-MybpmSignature                 Номер телефона                           () → Text/String
F-organizationName-K-FIX-T-MybpmSignature            Наименование организации и форма         () → Text/String
F-edsSignerType-K-FIX-T-MybpmSignature               Категория подписи (EdsSignerType)        () → EnumRef/EdsSignerType
F-iin-K-FIX-T-MybpmSignature                         ИИН из сертификата                       () → Text/String
F-signedAt-K-FIX-T-MybpmSignature                    Дата подписи                             () → Date
F-certificateEndDate-K-FIX-T-MybpmSignature          Дата окончания сертификата               () → Date
F-certificateStartDate-K-FIX-T-MybpmSignature        Дата начала сертификата                  () → Date
F-organizationBin-K-FIX-T-MybpmSignature             БИН организации из сертификата           () → Text/String
F-removeMybpmSignature-K-FIX-T-MybpmSignature        #удалить                                 () → —
operators: NotEq Eq
```
### A field of a record — `<record>.<field>` returns `Bo/BoiFieldRefCode` `[C]`

Every field reference offers:

```text
F-VALUE-K-DYN-R-D-S-boi_fields                    #Значение                  → the value type (table below)
F-Readonly-K-DYN-R-M-S-boi_fields                 #Только для чтения (orgUnit?) → Bool   — ASSIGNABLE: `поле.#Только для чтения = Да`
F-Required-K-DYN-R-M-S-boi_fields                 #Обязателен для заполнения (orgUnit?) → Bool — assignable
F-Shown-K-DYN-R-M-S-boi_fields                    #Видимость (orgUnit?) → Bool           — assignable
F-addError-K-FIX-T-BoiFieldRefCode                #Добавить ошибку (scriptMultiLangText:Object/ScriptMultiLangText)
F-removeError-K-FIX-T-BoiFieldRefCode             #Удалить ошибку
F-isPresent-K-FIX-T-BoiFieldRefCode               #Существует? → Bool
F-reloadDisplayValue-K-FIX-T-BoiFieldRefCode      #Обновить из базы
F-boiFieldRefCode_to_{boCode,boId,boiId,fieldCode,fieldId}-K-FIX-T-BoiFieldRefCode → Text
F-saveBoiChanges / F-closeOpenedBoi / F-updateOpenedBoi(target)  -K-FIX-T-BoiRefCode  (act on the owning record)
```

(`-K-DYN-R-M-` = a field **meta** attribute; the `-R-D-` acts are the field's **data**.) The same three
meta acts exist for widgets as `…-K-DYN-R-M-S-boi_widgets`.

**Meta assign and field errors at run time** `[C]` (field hook in the form cycle):
- `поле.#Только для чтения = Да`, `#Обязателен = Да`, `#Видимость = Нет` take effect at once and read back in the
  same script (`Да`/`Нет`). They reach the client as `fieldFormCommandsSometimes` `READONLY` / `REQUIRED` /
  `HIDE_FIELD` (`commandB`), the reverse `= Нет`/`= Да` as the same commands with `false` (+ `LOAD_FIELD` for a
  field made visible again). They are **form state, not rules**: a `save-field-value` into a field the script
  made read-only is STORED all the same, and the record saved with it — read-only is the client's job.
- `#Добавить ошибку(<ScriptMultiLangText>)` — build the text with `Создать мультиязычный текст` +
  `.Добавить(text, RUS)` (both statements = `BlockAssign` without right) — answers `SHOW_FIELD_ERROR` with the RUS
  text under the field, `ALERT_SAVE_BUTTON_NOTIFICATION` with the same text, `notValid:true`, and **blocks the
  save**: `validate-apply-remove-draft` answers no `CLOSE_DIALOG_SAVE` (the error is repeated) until a script
  runs `#Удалить ошибку` on that field — then `CAN_ENABLE_SAVE_BUTTON`, `notValid:false`, and the save goes through.
  This is the way to veto a save from a script.

| field type | `#Значение` returns | extra acts on the field reference |
|---|---|---|
| INPUT_TEXT, TEXTAREA, INPUT_PHONE, INPUT_EMAIL, LINK | Text | — |
| INPUT_NUMBER | Number | — |
| CHECKBOX | Bool | — |
| DATE, FULL_DATE, TIME, YEAR, YEAR_AND_MONTH | Date | — |
| PERIOD, PERIOD_TIME | Period | — |
| INPUT_TEXT_LANG, TEXTAREA_LANG, STATIC_TEXT | TextLang | `F-VALUE_IN_LANG-K-DYN-R-D-S-boi_fields (language:EnumRef/MybpmLang)` → Text — readable AND assignable (`поле.#Значение на языке(Язык.RUS) = …`), the only way to write one language; `.#Значение.<язык> = …` is a no-op `[C]` |
| DROPDOWN_SINGLE, RADIO_BUTTON_GROUP | SingleSelect | — |
| GEO_POINT | GeoPoint | — |
| FILE_UPLOAD | File/MybpmFile | `F-addFile_v2-K-FIX-T-BoiFieldRefCode (file)` |
| BO (view TABLE or MULTIPLE) / CO | `Bo/BoiRefCode[]` (CO: records of the composite, `boCode` = its code) | `F-ADD (adding)`, `F-DELETE (deleting)`, `F-COUNT`, `F-FIRST`, `F-LAST`, `F-VALUE_FROM_LIST` («Значения как в реестре» — the same records in the registry's sort order, drafts excluded; `#Значение` has no order and keeps drafts), all `-K-DYN-R-D-S-boi_fields`; CO also `F-SHOWN_BO_IN_CO_FIELD-K-DYN-R-M-S-boi_fields (boRefCode, orgUnit)`; a CO element reads its attributes by `CO_CODE-<composite code>-F-<attr>-K-DYN-S-boi_fields` (0S.7) `[C]` |
| BO (view SINGLE, and the natives CREATED_BY, LAST_MODIFIED_BY) | `Bo/BoiRefCode` | `F-COUNT`, `F-FIRST`, `F-LAST`, `F-VALUE_FROM_LIST`, `F-HAS_REF`, all `-K-DYN-R-D-S-boi_fields` — **no `F-ADD` / `F-DELETE`** `[C]` — **and every field of the target BO directly**: `rec.CREATED_BY.surname` is `F-surname-K-DYN-S-boi_fields` applied to the field reference, no `#Значение` hop |
| PROGRESS_BAR | — (no `#Значение`) | one act per step: `F-<field>-K-DYN-PS-<stepCode>-S-boi_fields` → `ProgressBar/ProgressStepRefCode` |
| CHECKLIST, QUESTIONNAIRE | — (**`#Значение` has no type** — not readable from a script) | — |

Other members of a record (`<record>.` on `Bo/BoiRefCode`):

- widgets `F-<widgetCode>-K-DYN-S-boi_widgets` (current user / date / day / month / year, button, iframe,
  captcha, signature) — the current-user widget behaves like a BO-link field; the signature widget adds
  `F-signFields` / `F-signDocs` / `F-signList` / `F-signCount` (`-K-DYN-S-boi_widgets`);
- tabs `F-TAB_<code>_<id>-K-DYN-S-boi_tabs` with `F-COLOR-K-DYN-R-C-S-boi_tabs (color:EnumRef/Color)`;
- the record-level actions:

```text
F-count-K-FIX-T-BoiRefCode                           размер                                   () → Number/BigDecimal
F-isEmpty-K-FIX-T-BoiRefCode                         пустой?                                  () → Bool/boolean
F-last-K-FIX-T-BoiRefCode                            последний                                () → Bo/BoiRefCode
F-first-K-FIX-T-BoiRefCode                           первый                                   () → Bo/BoiRefCode
F-getPrintForms-K-FIX-T-BoiRefCode                   Печатные формы                           () → Object/BoiPrintFormsRefCode
F-readSignatures-K-FIX-T-BoiRefCode                  #получи подписи                          () → Object/MybpmSignature[]
F-deleteBoi-K-FIX-T-BoiRefCode                       #Удалить                                 () → —
F-showFormDel-K-FIX-T-BoiRefCode                     #Убрать форму                            (for:Bo/BoiRefCode?) → —
F-setFormMetadataAccess-K-FIX-T-BoiRefCode           #Только для чтения инстанции             (for:Bo/BoiRefCode?, value:Bool/boolean) → —
F-saveBoiChanges-K-FIX-T-BoiRefCode                  #Сохранить                               () → —
F-showForm-K-FIX-T-BoiRefCode                        #Отобразить форму                        (for:Bo/BoiRefCode?) → —
F-updateOpenedBoi-K-FIX-T-BoiRefCode                 #Обновить из базы открытую инстанцию     (target:Bo/BoiRefCode) → —
F-closeOpenedBoi-K-FIX-T-BoiRefCode                  #Закрыть                                 () → —
F-duplicate-K-FIX-T-BoiRefCode                       #Дублировать                             () → Bo/BoiRefCode
F-boiRefCode_to_boCode-K-FIX-T-BoiRefCode            #Дай код БО                              () → Text/String
F-boiRefCode_to_boiId-K-FIX-T-BoiRefCode             #Дай идентификатор инстанции БО          () → Text/String
F-boiRefCode_to_boId-K-FIX-T-BoiRefCode              #Дай идентификатор БО                    () → Text/String
F-restoreBoi-K-FIX-T-BoiRefCode                      #Восстановить                            () → —
F-archiveBoi-K-FIX-T-BoiRefCode                      #Архивировать                            () → —
```
What `#Удалить`, `#Архивировать`, `#Восстановить` and `#Дублировать` do to the record at run time is not known yet
`[U]` — §18; they are palette entries, not tested runs.
The BO **type** (`BoRefCode` constant) offers `F-<field>-K-DYN-S-bo_fields` (a field of the TYPE, not of a
record → `Bo/BoFieldRefCode`), `F-findByFilter-K-FIX-T-BoRefCode (filter:Filter/AbstractFilter?)` →
`Bo/BoiRefCode[]`, and `F-CI-K-DYN-R-C-S-bo_fields` (create a record).

### Searching records — filters `[C]`

A filter is built on a field of the BO **type** and fed to `findByFilter`:

```text
<BoRefCode>.F-<field>-K-DYN-S-bo_fields                      → Bo/BoFieldRefCode
   .F-find-K-FIX-T-BoFieldRefCode (fieldValue)               → Bo/BoiRefCode[]   (also findSmall / findArchived / findRemoved)
   .F-create…Filter-K-FIX-T-BoFieldRefCode (…)               → Filter/AbstractFilter
<filter>.F-createAndFilter / F-createOrFilter (rightFilter) / F-createNotFilter  -K-FIX-T-AbstractFilter
<BoRefCode>.F-findByFilter-K-FIX-T-BoRefCode (filter)       → Bo/BoiRefCode[]
```

Which filter constructors a field offers depends on its type:

| field type | filter constructors (`F-create<X>Filter-K-FIX-T-BoFieldRefCode`) |
|---|---|
| text kinds (INPUT_TEXT, TEXTAREA, PHONE, EMAIL, LINK) | `ExactEquality (value)`, `ExactInequality (value)`, `ContainsText`, `ContainsPhraseText`, `StartsWithText`, `EndsWithText` (value:Text) |
| NUMBER, all dates, CREATED_AT … | `ExactEquality`, `ExactInequality`, `GreaterThan`, `LessThan`, `GreaterThanOrEqual`, `LessThanOrEqual` (value); `GreaterThanButLessThan`, `GreaterThanOrEqualButLessThan`, `GreaterThanButLessThanOrEqual`, `GreaterThanOrEqualButLessThanOrEqual` (from, to) |
| CHECKBOX, DROPDOWN_SINGLE, RADIO_BUTTON_GROUP, single BO link | `ExactEquality`, `ExactInequality` (value) |
| BO link (multiple) | `ExactEquality`, `ExactInequality`, `ContainsAny (value:Iterable[])`, `ExactEmpty ()` |
| CO | `ContainsAny`, `ExactEmpty` |
| TextLang kinds, PERIOD*, GEO_POINT, FILE_UPLOAD, CHECKLIST, QUESTIONNAIRE, PROGRESS_BAR | none — only `find*` |

**A date filter compares by the field's unit, in the stand's time zone** `[C]`: `DATE` by day, `YEAR_AND_MONTH`
by month, `YEAR` by year — the time of day, and a month's day, are ignored. On a month field
`ExactEquality (20.10.2026)` finds every October record, `GreaterThan (01.10.2026)` November on,
`GreaterThanOrEqualButLessThan (01.10.2026, 01.11.2026)` on a `DATE` the whole of October. A `FULL_DATE`
matches an equal instant `[C]`. `F-convertToDate-K-FIX-T-String` of «01.10.2026» is 00:00 of that day in the
stand's zone, a date written into a field is stored as that instant, and `F-extractMonth` / `F-extractYear`
read it in the stand's zone `[C]`.

**`findByFilter` never returns draft records** `[C]` — only saved ones, whatever the filter (an unsaved
new record, a child made by `F-CI` before the save, are not found). A save hook of a NEW record runs while
the record is still a draft, so that hook never finds the record itself `[C]`.
**`findByFilter` searches the stand's search index** `[C]`; the index lags a save only slightly — a person
working in the UI never notices it `[C]`. Whether hooks and process runs of one BO run one at a time is
`[U]` — assume runs started at the same moment race `[I]`. So a search sees every record a person saved
before it, while runs started at the same moment (one xlsx file, an API loop) can read the same state `[I]`. The result has a cap — its size is unknown, far above 10 000 records `[I]` — so a scan
with no filter is complete at ordinary volumes.
**A duplicate in a unique field under a process:** a process that creates a dictionary row whose `code`
already exists fails `[C]`; whether writing a duplicate into any BO's `isUnique` field fails the process the
same way is `[U]`.

**Runtime semantics** `[C]` (counts below are for records a1/1/Да, b2/2/Нет, c3/3/Нет; hook «Открытие» of a NEW record): `ExactEquality`/`ExactInequality` on text and number, `StartsWithText «c»` → 1,
`EndsWithText «1»` → 1, `ContainsPhraseText «b2»` → 1, but **`ContainsText «2»` → 0** — it is a word/token match,
not a substring one (use `EndsWith`/`StartsWith`, or `#Содержит` on the value in a loop, for a true substring);
`GreaterThan 1` → 2, `GreaterThanOrEqual 2` → 2, `LessThan 2` → 1, `LessThanOrEqual 2` → 2, `GreaterThanButLessThan
(1,3)` → 1 and `GreaterThanOrEqualButLessThanOrEqual (1,3)` → 3 (bounds exclusive/inclusive as named);
`CHECKBOX ExactEquality Да` → 1; `And` → 1, `Or` → 2, `Not` → 2; **`findByFilter` with no filter = every
record** (3); `find` / `findSmall` by a value → 1. A `BlockForeach` over the result types its element as a
record and reads its fields (`#r#.Kod.#Значение`).

### Built-in functions (`ExprFunc` / `BlockFunc` — old panel only) `[C]`

`{"type":"ExprFunc","groupId":"<group>","funcId":"<func>","args":{"a0":{"exprId":…},…}}`; `BlockFunc` the
same as a statement. They are listed because old scripts contain them; each has a modern equivalent
(an action or a built-in object) and a `BlockFunc` switches compile optimisation off.

| group | functions |
|---|---|
| `str` Работа со строками | `contains`(a0:Text/String, a1:Text/String)→Bool/Boolean |
| `print` Работа с печатными формами | `getPrintForm`(a0:Bo/BoiRef, a1:Text/String)→File/MybpmFile[] |
| `signature` Работа с подписями | `readSignatures`(a0:Bo/BoiRef)→Object/MybpmSignature[]; `removeSignature`(a0:Object/MybpmSignature)→— |
| `fieldMetaData` Работа с полями | `readBoiFieldMeta`(a0:BoField/BoiFieldRef, a1:Bo/BoiRef, a2:EnumRef/FieldMetaType)→Bool/Boolean; `getBoiActualRecord`(a0:Bo/BoiRef)→Bool/Boolean; `writeBoiFormMetaReadonly`(a0:Bo/BoiRef, a1:Bo/BoiRef, a2:Bool/Boolean)→—; `writeBoiFieldOptionShown`(a0:Bo/BoiRef, a1:SingleSelect/SingleSelectRef, a2:Bo/BoiRef, a3:Bool/Boolean)→—; `writeBoiFieldMeta`(a0:BoField/BoiFieldRef, a1:Bo/BoiRef, a2:EnumRef/FieldMetaType, a3:Bool/Boolean)→— |
| `alert` Оповещения | `sendEmail`(a0:Text/String, a1:Text/String, a2:Text/String, a3:File/MybpmFile[])→—; `sendNavigableMultiLangPushNotificationToManyRecipients`(a0:Bo/BoiRef[], a1:TextLang, a2:TextLang, a3:Text/String, a4:Bool/Boolean, a5:Bool/Boolean, a6:Number/BigDecimal)→—; `sendNavigablePushNotification`(a0:Bo/BoiRef, a1:Text/String, a2:Text/String, a3:Text/String, a4:Bool/Boolean, a5:Bool/Boolean, a6:Number/BigDecimal)→—; `sendEmailToUsers`(a0:Bo/BoiRef, a1:Text/String, a2:Text/String, a3:File/MybpmFile[])→—; `sendPushNotification`(a0:Bo/BoiRef, a1:Text/String, a2:Text/String, a3:Text/String, a4:Bool/Boolean, a5:Number/BigDecimal, a6:Text/String, a7:Text/String)→—; `sendNavigableMultiLangPushNotification`(a0:Bo/BoiRef, a1:TextLang, a2:TextLang, a3:Text/String, a4:Bool/Boolean, a5:Bool/Boolean, a6:Number/BigDecimal)→— |
| `boProcess` Работа с бизнес-процессами | `go`(a0:Bo/BoiRef)→— |
| `self` Работа с текущим процессом | `getCurrentBoiProcess`()→Bo/BoiRef |
| `dates` Работа с датами | `incWorkingDateMillis`(a0:Bo/BoiRef, a1:Date, a2:Number/BigDecimal)→Date; `diffHours`(a0:Date, a1:Date)→Number/BigDecimal; `incDateYears`(a0:Date, a1:Number/BigDecimal)→Date; `secondDateFromPeriod`(a0:Period)→Date; `incDateMinutes`(a0:Date, a1:Number/BigDecimal)→Date; `currentMonth`()→Number/BigDecimal; `incWorkingDateHours`(a0:Bo/BoiRef, a1:Date, a2:Number/BigDecimal)→Date; `currentYear`()→Number/BigDecimal; `checkDateRange`(a0:Date, a1:Date, a2:Date)→Bool/Boolean; `eqDateYMD`(a0:Date, a1:Date)→Bool/Boolean; `getDayOfWeek`(a0:Date)→Number/BigDecimal; `diffDays`(a0:Date, a1:Date)→Number/BigDecimal; `now`()→Date; `getMonth`(a0:Date)→Number/BigDecimal; `incWorkingDateDays`(a0:Bo/BoiRef, a1:Date, a2:Number/BigDecimal)→Date; `incDateHours`(a0:Date, a1:Number/BigDecimal)→Date; `incWorkingDateSeconds`(a0:Bo/BoiRef, a1:Date, a2:Number/BigDecimal)→Date; `assembleDateWithTime`(a0:Date, a1:Date)→Date; `incDateDays`(a0:Date, a1:Number/BigDecimal)→Date; `incDateMillis`(a0:Date, a1:Number/BigDecimal)→Date; `diffYears`(a0:Date, a1:Date)→Number/BigDecimal; `incWorkingDateMonths`(a0:Bo/BoiRef, a1:Date, a2:Number/BigDecimal)→Date; `diffMonth`(a0:Date, a1:Date)→Number/BigDecimal; `checkDate`(a0:Date)→Bool/Boolean; `getDay`(a0:Date)→Number/BigDecimal; `firstDateFromPeriod`(a0:Period)→Date; `incWorkingDateMinutes`(a0:Bo/BoiRef, a1:Date, a2:Number/BigDecimal)→Date; `getYear`(a0:Date)→Number/BigDecimal; `currentDay`()→Number/BigDecimal; `incDateMonths`(a0:Date, a1:Number/BigDecimal)→Date; `diffMinutes`(a0:Date, a1:Date)→Number/BigDecimal; `incDateSeconds`(a0:Date, a1:Number/BigDecimal)→Date; `incWorkingDateYears`(a0:Bo/BoiRef, a1:Date, a2:Number/BigDecimal)→Date |
| `terminator` Другое | `renameFile`(a0:File/MybpmFile[], a1:Text/String)→—; `terminate`(a0:Bo/BoiRef)→— |
| `bo` Работа с бизнес-объектами | `restoreBoi`(a0:Bo/BoiRef)→—; `addRefToField`(a0:BoField/BoiFieldRef, a1:Bo/BoiRef)→—; `removeBoi`(a0:Bo/BoiRef)→—; `delFileFromField`(a0:BoField/BoiFieldRef, a1:File/MybpmFile[])→—; `delRefToField`(a0:BoField/BoiFieldRef, a1:Bo/BoiRef)→—; `addFileToField`(a0:BoField/BoiFieldRef, a1:File/MybpmFile[])→—; `archiveBoi`(a0:Bo/BoiRef)→— |
### The objects the factories return — their actions `[C]`

Property-like actions (no arguments, a value type) are **assignable** (`BlockAssign`, left = the act):
`email.«Заголовок письма» = "…"`, `rest.«адрес» = "…"`, `confirm.«метод Да» = <ScriptMethodRef>`.
Actions that return nothing are written as a statement: `BlockAssign` with `leftExprId` only (below).

`Object/GeoMap`
```text
F-geoPointAddresses-K-FIX-T-GeoMap                         Указать точки                          (originGeoPoint:GeoPoint, destinationGeoPoint:GeoPoint) → —
F-strAddresses-K-FIX-T-GeoMap                              Указать адреса                         (originStr:Text/String, destinationStr:Text/String) → —
F-getDistance-K-FIX-T-GeoMap                               Получить расстояние                    () → Number/BigDecimal
F-getGeoPointFromAddress-K-FIX-T-GeoMap                    Получить геолокацию по адресу          (address:Text/String) → GeoPoint
F-openRoute-K-FIX-T-GeoMap                                 Открыть маршрут                        () → Text/String
F-myGeolocation-K-FIX-T-GeoMap                             Моя геолокация                         () → GeoPoint
```

`Object/MybpmSystem`
```text
F-download-K-FIX-T-MybpmSystem                             Скачать файлы                          (field:BoField/BoiFieldRefCode?) → —
F-getSystemUser-K-FIX-T-MybpmSystem                        Системный пользователь                 () → Bo/BoiRefCode
F-refreshBrowserPage-K-FIX-T-MybpmSystem                   Перезагрузить страницу                 () → —
```

`Object/ScriptEmail`
```text
F-sendToUsers-K-FIX-T-ScriptEmail                          послать пользователям                  (whom:Bo/BoiRefCode?) → —
F-body-K-FIX-T-ScriptEmail                                 Текст содержимого                      () → Text/String
F-attachments-K-FIX-T-ScriptEmail                          Прикреплённые файлы                    () → File/MybpmFile[]
F-sendToAddress-K-FIX-T-ScriptEmail                        Отправить на Email-адрес               (email:Text/String?) → —
F-topic-K-FIX-T-ScriptEmail                                Заголовок письма                       () → Text/String
```

`Object/ScriptMultipartForm`
```text
F-addFile-K-FIX-T-ScriptMultipartForm                      добавить файл:                         (name:Text/String, file:File/MybpmFile?) → —
F-addParam-K-FIX-T-ScriptMultipartForm                     добавить параметр:                     (name:Text/String, value:Text/String?) → —
```

`Object/RestRequest`
```text
F-sendingText-K-FIX-T-RestRequest                          отправляемый текст                     () → Text/String
F-sendingXmlTag-K-FIX-T-RestRequest                        отправляемый XML                       () → Object/XmlTag
F-sendingMultipartForm-K-FIX-T-RestRequest                 отправляемый Multipart Form            () → Object/ScriptMultipartForm
F-sendingJsonDeck-K-FIX-T-RestRequest                      отправляемый Json {} объект            () → Object/JsonDeck
F-sendingJsonArr-K-FIX-T-RestRequest                       отправляемый Json [] массив            () → Object/JsonDeck[]
F-address-K-FIX-T-RestRequest                              адрес                                  () → Text/String
F-showHeaders-K-FIX-T-RestRequest                          Получить заголовки                     () → Text/String
F-method-K-FIX-T-RestRequest                               Метод вызова                           () → EnumRef/RestRequestMethod
F-readTimeout-K-FIX-T-RestRequest                          #тайм-аут чтения                       () → Number/BigDecimal
F-connectTimeout-K-FIX-T-RestRequest                       #тайм-аут подключения                  () → Number/BigDecimal
F-writeTimeout-K-FIX-T-RestRequest                         #тайм-аут записи                       () → Number/BigDecimal
F-callTimeout-K-FIX-T-RestRequest                          #тайм-аут вызова                       () → Number/BigDecimal
F-checkSslCertificate-K-FIX-T-RestRequest                  #проверять сертификат                  () → Bool/boolean
F-call-K-FIX-T-RestRequest                                 #вызвать                               () → Object/RestResponse
F-setHeader-K-FIX-T-RestRequest                            #Заголовок                             (name:Text/String, value:Text/String) → —
```

`Object/ScriptSms`
```text
F-message-K-FIX-T-ScriptSms                                Текст содержимого                      () → Text/String
F-sendToPhone-K-FIX-T-ScriptSms                            Отправить по номеру                    (phone:Text/String?) → —
```

`Object/ManagerUUID`
```text
F-textToUUID-K-FIX-T-ManagerUUID                           #преобразовать в UUID                  (text:Text/String) → Object/UUID
F-createLicenceNumber-K-FIX-T-ManagerUUID                  #Сгенерировать случайный лицензионный ключ () → Text/String
F-createRandom-K-FIX-T-ManagerUUID                         #Сгенерировать случайный               () → Object/UUID
```

`Object/ArchiveManager`
```text
F-addFile-K-FIX-T-ArchiveManager                           Добавить файл                          (archiveFile:File/MybpmFile) → —
F-archiveFiles-K-FIX-T-ArchiveManager                      #архивировать                          (text:Text/String?) → File/MybpmFile
```

`Object/ScriptXmlManager`
```text
F-putVarValue-K-FIX-T-ScriptXmlManager                     установить переменную шаблона          (name:Text/String, value:Text/String) → —
F-createXmlTagWithNamespace-K-FIX-T-ScriptXmlManager       создать тег XML в пространстве имён    (namespaceUri:Text/String, tagName:Text/String) → Object/XmlTag
F-createXmlTag-K-FIX-T-ScriptXmlManager                    создать тег XML                        (tagName:Text/String) → Object/XmlTag
F-convertToXmlTag-K-FIX-T-ScriptXmlManager                 преобразовать в XML                    (xmlText:Text/String) → Object/XmlTag
F-convertToJsonObject-K-FIX-T-ScriptXmlManager             преобразовать в JSON {} объект         (text:Text/String) → Object/JsonDeck
F-convertToJsonArray-K-FIX-T-ScriptXmlManager              преобразовать в JSON [] массив         (text:Text/String) → Object/JsonDeck[]
```

`Object/ScriptNotification`
```text
F-body-K-FIX-T-ScriptNotification                          тело                                   () → Text/String
F-url-K-FIX-T-ScriptNotification                           ссылка                                 () → Text/String
F-sendToManyRecipients-K-FIX-T-ScriptNotification          послать множеству получателей          (target:Bo/BoiRefCode[]) → —
F-send-K-FIX-T-ScriptNotification                          послать                                (target:Bo/BoiRefCode) → —
F-openUrlOnInit-K-FIX-T-ScriptNotification                 открыть ссылку?                        () → Bool/boolean
F-topicMultiLang-K-FIX-T-ScriptNotification                мультиязычный заголовок                () → TextLang
F-bodyMultiLang-K-FIX-T-ScriptNotification                 мультиязычное тело                     () → TextLang
F-topic-K-FIX-T-ScriptNotification                         заголовок                              () → Text/String
F-duration-K-FIX-T-ScriptNotification                      длительность (секунд)                  () → Number/BigDecimal
F-needAudio-K-FIX-T-ScriptNotification                     аудио                                  () → Bool/boolean
```

`Object/ScriptMethodTimerPlaque`
```text
F-scheduleMethod-K-FIX-T-ScriptMethodTimerPlaque           Запланировать вызов                    (method:Object/ScriptMethodRef?, executeAt:Date?) → —
```

`Object/ConfirmForm`
```text
F-noButtonText-K-FIX-T-ConfirmForm                         текст кнопки Нет                       () → Text/String
F-yesButtonText-K-FIX-T-ConfirmForm                        текст кнопки Да                        () → Text/String
F-text-K-FIX-T-ConfirmForm                                 текст                                  () → Text/String
F-show-K-FIX-T-ConfirmForm                                 показать                               () → —
F-noMethod-K-FIX-T-ConfirmForm                             метод Нет                              () → Object/ScriptMethodRef
F-yesMethod-K-FIX-T-ConfirmForm                            метод Да                               () → Object/ScriptMethodRef
F-title-K-FIX-T-ConfirmForm                                заголовок                              () → Text/String
```

`Object/ElectronicColorPalette`
```text
F-blue-K-FIX-T-ElectronicColorPalette                      Синий (0..255)                         () → Number/BigDecimal
F-alpha-K-FIX-T-ElectronicColorPalette                     Синий (0..255)                         () → Number/BigDecimal
F-isAbsent-K-FIX-T-ElectronicColorPalette                  Отсутствует цвет?                      () → Bool/boolean
F-red-K-FIX-T-ElectronicColorPalette                       Красный (0..255)                       () → Number/BigDecimal
F-green-K-FIX-T-ElectronicColorPalette                     Зелёный (0..255)                       () → Number/BigDecimal
F-setRGB-K-FIX-T-ElectronicColorPalette                    Задать RGB                             (r:Number/BigDecimal?, g:Number/BigDecimal?, b:Number/BigDecimal?) → Object/ElectronicColorPalette
F-setARGB-K-FIX-T-ElectronicColorPalette                   Задать ARGB                            (a:Number/BigDecimal?, r:Number/BigDecimal?, g:Number/BigDecimal?, b:Number/BigDecimal?) → Object/ElectronicColorPalette
F-isDefined-K-FIX-T-ElectronicColorPalette                 Задан цвет?                            () → Bool/boolean
F-copy-K-FIX-T-ElectronicColorPalette                      #Скопировать                           () → Object/ElectronicColorPalette
F-makeTeal-K-FIX-T-ElectronicColorPalette                  #Сделать цветом МОРСКОЙ ВОЛНЫ          () → Object/ElectronicColorPalette
F-makeIndigo-K-FIX-T-ElectronicColorPalette                #Сделать цветом ИНДИГО                 () → Object/ElectronicColorPalette
F-makeAmber-K-FIX-T-ElectronicColorPalette                 #Сделать ЯНТАРНЫМ                      () → Object/ElectronicColorPalette
F-makeBlack-K-FIX-T-ElectronicColorPalette                 #Сделать ЧЁРНЫМ                        () → Object/ElectronicColorPalette
F-makePurple-K-FIX-T-ElectronicColorPalette                #Сделать ФИОЛЕТОВЫМ                    () → Object/ElectronicColorPalette
F-makeNavyBlue-K-FIX-T-ElectronicColorPalette              #Сделать ТЁМНО-СИНИМ                   () → Object/ElectronicColorPalette
F-makeBlue-K-FIX-T-ElectronicColorPalette                  #Сделать СИНИМ                         () → Object/ElectronicColorPalette
F-makeGray-K-FIX-T-ElectronicColorPalette                  #Сделать СЕРЫМ                         () → Object/ElectronicColorPalette
F-makeLightSteelBlue-K-FIX-T-ElectronicColorPalette        #Сделать СЕРО-ГОЛУБЫМ                  () → Object/ElectronicColorPalette
F-makeLightGray-K-FIX-T-ElectronicColorPalette             #Сделать СВЕТЛО-СЕРЫМ                  () → Object/ElectronicColorPalette
F-makeLightGreen-K-FIX-T-ElectronicColorPalette            #Сделать СВЕТЛО-ЗЕЛЁНЫМ                () → Object/ElectronicColorPalette
F-makeLightBlue-K-FIX-T-ElectronicColorPalette             #Сделать СВЕТЛО-ГОЛУБЫМ                () → Object/ElectronicColorPalette
F-makeLimeLightGreen-K-FIX-T-ElectronicColorPalette        #Сделать САЛАТОВЫМ                     () → Object/ElectronicColorPalette
F-makePink-K-FIX-T-ElectronicColorPalette                  #Сделать РОЗОВЫМ                       () → Object/ElectronicColorPalette
F-makeMagenta-K-FIX-T-ElectronicColorPalette               #Сделать ПУРПУРНЫМ                     () → Object/ElectronicColorPalette
F-makeOrange-K-FIX-T-ElectronicColorPalette                #Сделать ОРАНЖЕВЫМ                     () → Object/ElectronicColorPalette
F-makeOlive-K-FIX-T-ElectronicColorPalette                 #Сделать ОЛИВКОВЫМ                     () → Object/ElectronicColorPalette
F-makeRed-K-FIX-T-ElectronicColorPalette                   #Сделать КРАСНЫМ                       () → Object/ElectronicColorPalette
F-makeBrown-K-FIX-T-ElectronicColorPalette                 #Сделать КОРИЧНЕВЫМ                    () → Object/ElectronicColorPalette
F-makeGold-K-FIX-T-ElectronicColorPalette                  #Сделать ЗОЛОТЫМ                       () → Object/ElectronicColorPalette
F-makeGreen-K-FIX-T-ElectronicColorPalette                 #Сделать ЗЕЛЁНЫМ                       () → Object/ElectronicColorPalette
F-makeYellow-K-FIX-T-ElectronicColorPalette                #Сделать ЖЁЛТЫМ                        () → Object/ElectronicColorPalette
F-makeDeepPurple-K-FIX-T-ElectronicColorPalette            #Сделать ГЛУБОКИМ ФИОЛЕТОВЫМ           () → Object/ElectronicColorPalette
F-makeDeepOrange-K-FIX-T-ElectronicColorPalette            #Сделать ГЛУБОКИМ ОРАНЖЕВЫМ            () → Object/ElectronicColorPalette
F-makeCyan-K-FIX-T-ElectronicColorPalette                  #Сделать БИРЮЗОВЫМ                     () → Object/ElectronicColorPalette
F-makeWhite-K-FIX-T-ElectronicColorPalette                 #Сделать БЕЛЫМ                         () → Object/ElectronicColorPalette
F-clear-K-FIX-T-ElectronicColorPalette                     #Очистить цвет                         () → Object/ElectronicColorPalette
```

`Object/ElectronicTableBo`
```text
F-createTab-K-FIX-T-ElectronicTableBo                      #Создать новый лист                    (tabTitle:Text/String) → Object/ElectronicTableBoTab
F-convertToMybpmFileXlsx-K-FIX-T-ElectronicTableBo         #Преобразовать в файл XLSX             (fileName:Text/String?) → File/MybpmFile
F-convertToMybpmFilePdf-K-FIX-T-ElectronicTableBo          #Преобразовать в файл PDF              (fileName:Text/String?) → File/MybpmFile
F-firstTab-K-FIX-T-ElectronicTableBo                       #Первый лист                           () → Object/ElectronicTableBoTab
F-tabCount-K-FIX-T-ElectronicTableBo                       #Количество листов                     () → Number/BigInteger
F-isTabWithTitle-K-FIX-T-ElectronicTableBo                 #Есть ли лист с названием              (title:Text/String) → Bool/boolean
F-appendFromFileXlsx-K-FIX-T-ElectronicTableBo             #Добавить листы из файла               (file:Object) → —
F-tabByTitle-K-FIX-T-ElectronicTableBo                     #Дай лист по названию                  (title:Text/String) → Object/ElectronicTableBoTab
F-tabByIndex-K-FIX-T-ElectronicTableBo                     #Дай лист по индексу                   (tabIndex:Number/int) → Object/ElectronicTableBoTab
```

`Object/XmlTag`
```text
F-setInnerText-K-FIX-T-XmlTag                              установить текст внутри                (text:Text/String) → —
F-putNamespaceUriPrefix-K-FIX-T-XmlTag                     установить префикс                     (paramName:Text/String, namespaceUri:Text/String) → —
F-createChild-K-FIX-T-XmlTag                               создать дочерний тег                   (tagName:Text/String) → Object/XmlTag
F-getInnerText-K-FIX-T-XmlTag                              получить текст внутри                  () → Text/String
F-getAttrAsText-K-FIX-T-XmlTag                             получить текст атрибута                (attrName:Text/String) → Text/String
F-getInnerDate-K-FIX-T-XmlTag                              получить дату внутри                   () → Date
F-gotoTag-K-FIX-T-XmlTag                                   перейти                                (qNamePath:Text/String) → Object/XmlTag
F-tagName-K-FIX-T-XmlTag                                   имя тега                               () → Text/String
F-setAttrAsText-K-FIX-T-XmlTag                             задать атрибут                         (attrName:Text/String, attrValue:Text/String) → —
F-children-K-FIX-T-XmlTag                                  внутренние XML теги                    () → Object/XmlTag[]
F-outerToXml-K-FIX-T-XmlTag                                XML в текст                            (pretty:Bool/boolean) → Text/String
```

`Object/RestResponse`
```text
F-resultAsText-K-FIX-T-RestResponse                        результат как текст                    () → Text/String
F-resultAsMybpmByteArray-K-FIX-T-RestResponse              результат как массив байтов            () → Object/MybpmByteArray
F-resultAsXml-K-FIX-T-RestResponse                         результат как XML                      () → Object/XmlTag
F-resultAsJsonDeck-K-FIX-T-RestResponse                    результат как Json {} объект           () → Object/JsonDeck
F-resultAsJsonArr-K-FIX-T-RestResponse                     результат как Json [] массив           () → Object/JsonDeck[]
F-resultCode-K-FIX-T-RestResponse                          код статуса вызова                     () → Number/BigDecimal
F-headers-K-FIX-T-RestResponse                             имена заголовков                       () → Text/String[]
F-headerNumber-K-FIX-T-RestResponse                        заголовок как число                    (headerName:Text/String) → Number/BigDecimal
F-headerText-K-FIX-T-RestResponse                          заголовок как текст                    (headerName:Text/String) → Text/String
F-headerDate-K-FIX-T-RestResponse                          заголовок как дата/время               (headerName:Text/String) → Date
```

A GET request `[C]`:
`Пусть #запрос# = Создать Rest-запрос` (`JavaObjectFactories` `BEAN_METHOD-RestExtensions-createJsonDeck`)
→ `#запрос#.адрес = …` → `#запрос#.Метод вызова = GET` (an `Enum` constant `RestRequestMethod`) →
optional `#запрос#.#Заголовок("Referer", …)` (a `BlockAssign` with `leftExprId` only) →
`Пусть #ответ# = #запрос#.#вызвать`.
- **A 4xx does not throw.** The script goes on with `resultCode` 403 or 401 and the error body in
  `resultAsText`.
- **Every non-2xx also raises a notification for the user**: «Ошибка — Возникла ошибка при запросе в
  сервис <full url> причина: Forbidden». **The url is shown whole, query string and `apikey=` included** —
  keep secrets out of the query where you can (put them in a header).
- **Number → text works with `'' ⊕ resultCode`.**
- **`headerText` of a header the response lacks gives an empty string.**

Chained requests and JSON parsing `[C]`:
- **A Cyrillic and spaced value can go into `адрес` raw** (`"…&geocode=" ⊕ <address field>`). The
  platform encodes it correctly. A raw curl URL, by contrast, needs `--data-urlencode`.
- **JSON walk**: `resultAsJsonDeck` → `getAsJsonDeck(name)` … → `getAsJsonArr(name)`. **A
  `BlockForeach` over a `JsonDeck[]` types its element as `JsonDeck`**, so the loop body goes on with
  `getAsJsonDeck` / `getAsText` on the element. Use that for «the first item». `F-first-K-FIX-T-Iterable`
  returns a bare `Object`, which is not verified to take the `JsonDeck` acts.
- **JSON without a request** `[C]`: `Создать Json {} объект` + `.установить(name, value)` for a
  text, a number and a Bool, then `#превратить json в текст` → `{"a":"x","n":5,"b":true}` (typed, in insertion
  order); `#Преобразовать в Json {} объект` on a text, then `getAsText` / `getAsNumber` (`2.5`), `isNumber` /
  `isText` / `isJsonDeck` / `isJsonArr` (right answers, `isNumber` on a text key = Нет), a nested `getAsJsonDeck`,
  and a foreach over `getAsJsonArr`; `#Преобразовать в Json [] массив` of `[1,2,3]` → `размер` 3. **A missing key
  is not an error**: `getAsText("nope")` returns the empty text and the script goes on.
- **A Rest response into a file field**: `resultAsMybpmByteArray` → `convertToFile(fileName)`, then
  **`BlockAssign` to the FILE_UPLOAD field's `#Значение`, which REPLACES the file**.
  `F-addFile_v2-K-FIX-T-BoiFieldRefCode` on the field reference APPENDS one more file on each run.
  **In «Множественный» mode `#Значение` is `File[]`**, and assigning one file fails `translate-script`
  with `blockAssign_arrayAssignNoArray`. The script language has no array constructor. What works is
  `Пусть #файлы# = (Создать Email).Прикреплённые файлы` (`BEAN_METHOD-ScriptEmailFactory-newScriptEmail`
  → `F-attachments-K-FIX-T-ScriptEmail`, an empty `File[]`), then
  `#файлы#.добавить(<file>)` (`F-add-K-FIX-T-Iterable`, a `BlockAssign` without `rightExprId`), then
  `<field>.#Значение = #файлы#`. This works, and it still replaces rather than appends.
- **A TEXTAREA is an HTML editor (summernote)**, so `\n` in a written text collapses into
  a space. Separate lines with `<br>`, which the sanitizer keeps. The same holds for `TEXTAREA_LANG`, and
  a script may write any HTML fragment into either, not only `<br>` `[C]`.
- `F-returnLastIndex-K-FIX-T-String` plus `substring(0, idx)` plus `trim` split `"lon lat"` correctly.
  Take the lat as `trim(replace(pos, lon, ""))`, which does not depend on the exact index semantics.

`Object/UUID`
```text
F-uuidToString-K-FIX-T-UUID                                #В текст                               () → Text/String
```

`Object/ElectronicTableBoTab`
```text
F-maxBatchSize-K-FIX-T-ElectronicTableBoTab                максимальный размер порции данных      () → Number/int
F-currentRowIndex-K-FIX-T-ElectronicTableBoTab             индекс строки загрузки/выгрузки        () → Number/int
F-colWidth-K-FIX-T-ElectronicTableBoTab                    Ширина колонки                         (colIndex:Number/int) → Number/BigDecimal
F-cellType-K-FIX-T-ElectronicTableBoTab                    Тип ячейки                             (rowIndex:Number/int, colIndex:Number/int) → EnumRef/ElectronicCellType
F-cellText-K-FIX-T-ElectronicTableBoTab                    Текст ячейки                           (rowIndex:Number/int, colIndex:Number/int) → Text/String
F-cellStyle-K-FIX-T-ElectronicTableBoTab                   Стиль ячейки:                          (rowIndex:Number/int, colIndex:Number/int) → Object/ElectronicCellStyle
F-title-K-FIX-T-ElectronicTableBoTab                       Имя листа                              () → Text/String
F-rowHeight-K-FIX-T-ElectronicTableBoTab                   Высота строки                          (rowIndex:Number/int) → Number/BigDecimal
F-removeThisTab-K-FIX-T-ElectronicTableBoTab               #Удалить этот лист                     () → —
F-putErrorsIntoKeyColumn-K-FIX-T-ElectronicTableBoTab      #Ошибки помещать в колонку с индексом  (field:Number/int) → —
F-clearAssociations-K-FIX-T-ElectronicTableBoTab           #Очистить ассоциации                   () → —
F-countRows-K-FIX-T-ElectronicTableBoTab                   #Количество строк                      () → Number/int
F-countCols-K-FIX-T-ElectronicTableBoTab                   #Количество колонок                    () → Number/int
F-associateSingleUniqueRefCO-K-FIX-T-ElectronicTableBoTab  #Ассоциировать ссылку на композитный объект (КЛЮЧ) (field1:Object/BoFieldRefCode, field2:Object/BoFieldRefCode, colIndexFld:Number/int, colIndexType:Number/int, createIfNotFound:Bool/Boolean?) → —
F-associateSingleRefCO-K-FIX-T-ElectronicTableBoTab        #Ассоциировать ссылку на композитный объект (field1:Object/BoFieldRefCode, field2:Object/BoFieldRefCode, colIndexFld:Number/int, colIndexType:Number/int) → —
F-associateSingleUniqueRefBO-K-FIX-T-ElectronicTableBoTab  #Ассоциировать ссылку на бизнес-объект (КЛЮЧ) (field1:Object/BoFieldRefCode, field2:Object/BoFieldRefCode, colIndexFld:Number/int, createIfNotFound:Bool/Boolean?) → —
F-associateSingleRefBO-K-FIX-T-ElectronicTableBoTab        #Ассоциировать ссылку на бизнес-объект (field1:Object/BoFieldRefCode, field2:Object/BoFieldRefCode, colIndexFld:Number/int) → —
F-associateFieldByColIndex-K-FIX-T-ElectronicTableBoTab    #Ассоциировать поле                    (field:Object/BoFieldRefCode, colIndex:Number/int) → —
F-associateKeyFieldByColIndex-K-FIX-T-ElectronicTableBoTab #Ассоциировать УНИКАЛЬНОЕ поле         (field:Object/BoFieldRefCode, colIndex:Number/int) → —
F-copyFromTableToBo_colEqText-K-FIX-T-ElectronicTableBoTab # СКОПИРОВАТЬ: Электронная Таблица ➔ Бизнес-объект по условию (colIndex:Number/int, text:Text/String) → —
F-copyFromTableToBo-K-FIX-T-ElectronicTableBoTab           # СКОПИРОВАТЬ: Электронная Таблица ➔ Бизнес-объект () → —
F-copyFromBoToTable-K-FIX-T-ElectronicTableBoTab           # СКОПИРОВАТЬ: Бизнес-объект ➔ Электронная Таблица (filter:Filter/AbstractFilter?, sortField:Object/BoFieldRefCode?, ascending:Bool/Boolean?) → —
```

`Object/ElectronicCellStyle`
```text
F-font-K-FIX-T-ElectronicCellStyle                         Стиль текста                           () → Object/ElectronicFontWrapper
F-borderRight-K-FIX-T-ElectronicCellStyle                  Граница справа                         () → Object/ElectronicCellBorder
F-borderBottom-K-FIX-T-ElectronicCellStyle                 Граница снизу                          () → Object/ElectronicCellBorder
F-borderLeft-K-FIX-T-ElectronicCellStyle                   Граница слева                          () → Object/ElectronicCellBorder
F-borderTop-K-FIX-T-ElectronicCellStyle                    Граница сверху                         () → Object/ElectronicCellBorder
F-alignmentHorizontal-K-FIX-T-ElectronicCellStyle          Выравнивание по горизонтали            () → EnumRef/AlignmentHorizontal
F-alignmentVertical-K-FIX-T-ElectronicCellStyle            Выравнивание по вертикали              () → EnumRef/AlignmentVertical
F-borders_setColor-K-FIX-T-ElectronicCellStyle             #Установить цвет сразу всем границам   (color:Object/ElectronicColorPalette) → —
F-borders_setStyle-K-FIX-T-ElectronicCellStyle             #Установить стиль сразу всем границам  (color:EnumRef/ElectronicBorderStyle?) → —
F-copyFrom-K-FIX-T-ElectronicCellStyle                     #Скопировать сюда все стили из         (acs:Object/ElectronicCellStyle) → —
```

`Object/BoFieldRefCode`
```text
F-findRemoved-K-FIX-T-BoFieldRefCode                       Найти по этому полю в удаленных        (fieldValue:Object?) → Bo/BoiRefCode[]
F-findArchived-K-FIX-T-BoFieldRefCode                      Найти по этому полю в архивных         (fieldValue:Object?) → Bo/BoiRefCode[]
F-findSmall-K-FIX-T-BoFieldRefCode                         Найти по этому полю (мало данных)      (fieldValue:Object?) → Bo/BoiRefCode[]
F-find-K-FIX-T-BoFieldRefCode                              Найти по этому полю                    (fieldValue:Object?) → Bo/BoiRefCode[]
```

`Object/ElectronicFontWrapper`
```text
F-bgColor-K-FIX-T-ElectronicFontWrapper                    Цвет фона                              () → Object/ElectronicColorPalette
F-fontColor-K-FIX-T-ElectronicFontWrapper                  Цвет текста                            () → Object/ElectronicColorPalette
F-fontHeight-K-FIX-T-ElectronicFontWrapper                 Размер шрифта                          () → Number/BigDecimal
F-fontUnderline-K-FIX-T-ElectronicFontWrapper              Подчёркивание                          () → EnumRef/ElectronicUnderline
F-italic-K-FIX-T-ElectronicFontWrapper                     Наклонность                            () → Bool/boolean
F-fontName-K-FIX-T-ElectronicFontWrapper                   Имя шрифта                             () → Text/String
F-strikeout-K-FIX-T-ElectronicFontWrapper                  Зачёркнутость                          () → Bool/boolean
F-bold-K-FIX-T-ElectronicFontWrapper                       Жирность                               () → Bool/boolean
```

`Object/ElectronicCellBorder`
```text
F-color-K-FIX-T-ElectronicCellBorder                       Цвет                                   () → Object/ElectronicColorPalette
F-style-K-FIX-T-ElectronicCellBorder                       Стиль                                  () → EnumRef/ElectronicBorderStyle
```

`Object/JsonDeck`
```text
F-put-K-FIX-T-JsonDeck                                     установить                             (paramName:Text/String, value:Object) → —
F-toTextPretty-K-FIX-T-JsonDeck                            #превратить json в текст (красиво)     () → Text/String
F-toText-K-FIX-T-JsonDeck                                  #превратить json в текст               () → Text/String
F-isNumber-K-FIX-T-JsonDeck                                #Число ли?                             (paramName:Text/String) → Bool/boolean
F-isText-K-FIX-T-JsonDeck                                  #Текст ли?                             (paramName:Text/String) → Bool/boolean
F-isDate-K-FIX-T-JsonDeck                                  #Дата/время ли?                        (paramName:Text/String) → Bool/boolean
F-isBool-K-FIX-T-JsonDeck                                  #Да/Нет ли?                            (paramName:Text/String) → Bool/boolean
F-getAsNumber-K-FIX-T-JsonDeck                             #Взять число                           (paramName:Text/String) → Number/BigDecimal
F-getAsText-K-FIX-T-JsonDeck                               #Взять текст                           (paramName:Text/String) → Text/String
F-getAsDate-K-FIX-T-JsonDeck                               #Взять дату/время                      (paramName:Text/String) → Date
F-getAsBool-K-FIX-T-JsonDeck                               #Взять Да/Нет                          (paramName:Text/String) → Bool/boolean
F-getAsJsonDeck-K-FIX-T-JsonDeck                           #Взять Json {} объект                  (paramName:Text/String) → Object/JsonDeck
F-getAsJsonArr-K-FIX-T-JsonDeck                            #Взять Json [] массив                  (paramName:Text/String) → Object/JsonDeck[]
F-isJsonDeck-K-FIX-T-JsonDeck                              #Json {} объект ли?                    (paramName:Text/String) → Bool/boolean
F-isJsonArr-K-FIX-T-JsonDeck                               #Json [] массив ли?                    (paramName:Text/String) → Bool/boolean
```

`Filter/AbstractFilter`
```text
F-createNotFilter-K-FIX-T-AbstractFilter                   НЕ                                     () → Filter/AbstractFilter
F-createOrFilter-K-FIX-T-AbstractFilter                    ИЛИ                                    (rightFilter:Filter/AbstractFilter) → Filter/AbstractFilter
F-createAndFilter-K-FIX-T-AbstractFilter                   И                                      (rightFilter:Filter/AbstractFilter) → Filter/AbstractFilter
```

`Object/ScriptMultiLangText`
```text
F-addText-K-FIX-T-ScriptMultiLangText                      Добавить                               (text:Text/String, lang:EnumRef/MybpmLang) → —
```

`File/MybpmFile`
```text
F-isEmpty-K-FIX-T-MybpmFile                                пусто?                                 () → Bool/boolean
F-type-K-FIX-T-MybpmFile                                   Тип файла                              () → EnumRef/MybpmFileType
F-createdAt-K-FIX-T-MybpmFile                              Когда создали                          () → Date
F-name-K-FIX-T-MybpmFile                                   Имя                                    () → Text/String
F-unzipFile-K-FIX-T-MybpmFile                              #разархивировать                       () → Object/File[]
F-toMybpmByteArray-K-FIX-T-MybpmFile                       #преобразовать в массив байтов         () → Object/MybpmByteArray
F-extractFileExtension-K-FIX-T-MybpmFile                   #Скачать и преобразовать в Java-файл   () → Object/File
F-loadFromFile-K-FIX-T-MybpmFile                           #Превратить в электронную таблицу      () → Object/ElectronicTableBo
```

`Object/MybpmByteArray`
```text
F-convertToFile-K-FIX-T-MybpmByteArray                     конвертировать в файл                  (fileName:Text/String) → File/MybpmFile
F-toBase64-K-FIX-T-MybpmByteArray                          #преобразовать в текст Base64          () → Text/String
```

`Object/MybpmUrl`
```text
F-boiRefCode-K-FIX-T-MybpmUrl                              Экземпляр БО                           () → Bo/BoiRefCode
F-type-K-FIX-T-MybpmUrl                                    Тип ссылки                             () → EnumRef/MybpmUrlType
F-personRefCode-K-FIX-T-MybpmUrl                           Ссылка на пользователя                 () → Bo/BoiRefCode
F-fieldRefCode-K-FIX-T-MybpmUrl                            Поле экземпляра БО                     () → BoField/BoiFieldRefCode
F-isExternal-K-FIX-T-MybpmUrl                              Внешняя ссылка                         () → Bool/boolean
F-generate-K-FIX-T-MybpmUrl                                #Сформировать                          () → Text/String
```

`Object/SignedField`
```text
F-fieldId-K-FIX-T-SignedField                              Идентификатор поля                     () → Text/String
F-boId-K-FIX-T-SignedField                                 Идентификатор БО                       () → Text/String
F-mybpmFiles-K-FIX-T-SignedField                           Документы                              () → File/MybpmFile[]
```

`ProgressBar/ProgressStepRefCode`
```text
F-getColor-K-FIX-T-ProgressStepRefCode                     #получить цвет                         () → EnumRef/Color
F-setColorUntil-K-FIX-T-ProgressStepRefCode                #покрасить предыдущие в                (color:EnumRef/Color) → —
F-setColor-K-FIX-T-ProgressStepRefCode                     #покрасить в                           (color:EnumRef/Color) → —
F-clearAfter-K-FIX-T-ProgressStepRefCode                   #очистить последующие                  () → —
F-clear-K-FIX-T-ProgressStepRefCode                        #очистить                              () → —
F-hasColor-K-FIX-T-ProgressStepRefCode                     #есть цвет?                            () → Bool/boolean
F-saveBoiChanges-K-FIX-T-BoiRefCode                        #Сохранить                             () → —
F-updateOpenedBoi-K-FIX-T-BoiRefCode                       #Обновить из базы открытую инстанцию   (target:Bo/BoiRefCode) → —
F-closeOpenedBoi-K-FIX-T-BoiRefCode                        #Закрыть                               () → —
```
### Calling an action that returns nothing — `BlockAssign` without `rightExprId` `[C]`

`{"type":"BlockAssign","leftExprId":"<ExprAct of a void action>"}` — no `rightExprId`. The IDE draws it
with the right slot hidden (`scriptMetaState.blockAssignStates[<blockId>].hideRightExpr`, UI state only,
not part of the def). Compiled for `JsonDeck.put`, `ScriptMultiLangText.addText` and
`field.#Добавить ошибку`. A method call used as a statement is the same shape with an
`ExprCall` on the left.

### Actions that exist only on a PROCESS record `[C]`

`load-act-record-list` offers these three ONLY when `leftType` is a record (`BoiRefCode`) — or the type
(`BoRefCode`) — of a `BO_PROCESS` BO; on a plain BO's record they are absent. All three take no arguments and return nothing
(use them as `BlockAssign` without `rightExprId`, see above):

```
F-goForProcess-K-FIX-T-BoiRefCode      #Запустить процесс     () → —   start the business process of that record
F-continueProcess-K-FIX-T-BoiRefCode   #Продолжить процесс    () → —   release every wait of that process: a Form
                                                                         it waits on, or a Timer, passes on at once
F-terminateProcess-K-FIX-T-BoiRefCode  #Терминируй процесс    () → —   stop the whole process, all arrows halt;
                                                                         status stays «В ожидании» (§16)
```

A process record also has the field action `F-PROCESS_STATUS-K-DYN-S-boi_fields` (its `PROCESS_STATUS`).
`F-updateTrapDate-K-FIX-T-BoiFieldRefCode` «#Обновить таймер для процесса» `[C]` is an action on a process FIELD (`BoiFieldRefCode` = `ЭТОТ_ПРОЦЕСС.<field>`, no
`#Значение` hop), no arguments, returns nothing — a `BlockAssign` with only `leftExprId`. Platform's
description: «a Timer's schedule is not updated automatically when its field changes; to move it, change
the field and then call this». The same list on a process field also offers `#Удалить ошибку`,
`#Добавить ошибку`, `#Существует?`, `#Обновить из базы`, `#Дай код поля БО` / `#Дай код БО` /
`#Дай идентификатор …`, and the three record actions above. When it is (not) needed: §16 «A Timer».


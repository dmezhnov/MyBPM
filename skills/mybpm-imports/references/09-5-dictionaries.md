## 5. Dictionaries (справочники)

The dictionary line, its two system fields `code` / `label` (0.9 rule 18), its row lines and both dropdown
shapes are 0.5b and 0.5 — copy them from there. What else holds:

- A dictionary MAY carry extra fields (e.g. `lower_limit`, `fixed_amount`, `rate`, `starting_price`).
- **A hand-built dictionary archive imports cleanly** `[C]`: `nativeFields` stays `{}`, and the stand rebuilds
  exactly the dictionary the constructor would (`isDictionary: true`; the constructor itself puts
  `code`/`label` at `y: 0` / `y: 4`). `tools/make-probe-archive.bun.ts --category BO_DICTIONARY` emits it.
- **The caption of `label` varies per BO**: on `Parameter` it is «Значение» and holds the value (the name
  lives in a separate `name` field); on «Шаг скоринга» it is «Наименование». Never assume `label` = name —
  read `dynamicFields`. `[C]`
- Row lines of real exports carry `sources` `DEFAULT_VALUE{boCode, fieldCode:code}`, and the `boId` inside
  `compositeId`/`oldRefBoId` differs from `BoStructDto.oldId` — normal. The rows of a dictionary already on
  the stand are filled by the records xlsx (Part III, «Код» / «Значение»).
- **Both dropdown shapes round-trip through an import exactly as sent** `[C]`. The dictionary is named by
  CODE (unlike a nested object, which carries `oldRefBoId`) and the importer resolves it to the stand's
  `refBoId`. A `FROM_FIELD` field with `options: {}` is simply a dropdown whose list is still empty; an
  option's `color` = a CSS colour name or hex, or null (§3 «Per-type settings»).
  `tools/make-probe-archive.bun.ts` emits both: `--field "Должность:DROPDOWN_SINGLE@Dolzh@Должность"` /
  `--field "Статус:DROPDOWN_SINGLE#Новый|В работе|Готово"`.


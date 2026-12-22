## 4. Form layout (`gridPosition`)

Every field carries `gridPosition {x, y, cols, rows}` on a form grid **15 columns** wide. `[C]`
**The key names are `cols`/`rows`, not `w`/`h`** — `w`/`h` belong to the BO-level `gridLayoutPosition`
(record window, end of this section).

- Cell sizes the constructor itself assigns `[C]`: FULL_DATE / PERIOD 15×4; LINK / FILE_UPLOAD / Person
  ref 15×6; one-line inputs 3 rows; nested tables 9 rows; STATIC_TEXT 15×8; dictionary `code`/`label` 15×4.
- **Heights** `[C]` (one grid row = 30 px; the rows to write: 0.8, `TAB_GROUP` 0.8a step 5): a one-line input
  is label + box = 58 px, so 4 rows leave an empty band; a heading (0.5 template) with `hideLabel` needs
  46 px (2 rows scroll inside the cell); a `SINGLE` chip with a chosen record fits 3 rows too `[I]`. Rows of
  2 and 3 fields are drawn exactly as written, no overlap.
- **Widget widths** `[C]`: a text input FILLS its cell (a wide cell = a wide empty box); reference/select
  boxes shrink to fit; the «Период» box is FIXED at ~3 columns, so a 10-column cell is 2/3 empty.
  A good rhythm is 5 columns per compact field (three per row); a ~46-char checkbox label still fits
  in 5 columns (~500 px of a 1500 px form). One grid row = the height of one field LABEL line.
- **Checkbox alignment** `[C]`: the label sits to the RIGHT of the toggle and the widget is one line high
  at the TOP of its cell, while an input cell is label + box — so in a mixed row the toggle floats one
  label-height above the inputs. Fix that works: shift the checkbox cell `y+1, h−1` and grow the cell
  directly above it by +1 row.
- **The grid compacts VERTICALLY** `[C]` — like react-grid-layout `compactType:'vertical'`: every cell
  floats up until it hits the cell above *in its own columns*; a hole in a column is eaten and everything
  below it moves up. Rules: keep columns contiguous, never leave space mid-form; to start a cell lower
  than its row-mates, stretch the cell directly ABOVE it (same `x`, same `w`) by +1 row. Impossible when
  the cell above spans other columns (full-width table/section) or at the first row of a form (an empty
  first row is pulled back up).
- **Tables**: constructor checkbox «Динамическая высота» = field flag **`isHeightDynamic`** (optional per
  field). With `isHeightDynamic:true` and a 5-row cell (label + header +
  one row) the empty band under short tables disappears; import applies the flag. `[C]`
- **Sections** = everything between one full-width «Текст» (STATIC_TEXT) field and the next. HTML goes in
  `staticValue.rus` — a FRAGMENT (no doctype / `html` / `head` / `title`, no `<style>` block — inline
  `style` only). The import stores it verbatim, but **a string the stand's reject check refuses locks the
  BO**: every later constructor save of it answers HTTP 500 «Обнаружено недопустимое значение: …» until a
  clean re-import `[C]`. So in EVERY string of a BO line — HTML, labels, names, codes, option texts `[C]`:
  no CSS `transform` / `text-transform` (any `form:`, `object:`, `embed:`, `applet:` inside markup — «Platform: X»
  or «Business object: X» inside tags too); no DOM event-handler name (`on` + an event: `onstart`, `onchange`,
  `onerror`, `onclick`, `onselect`…) as a substring anywhere — `buttonstart`, `nonstop`, `personchange` hit,
  `button_start` does not; no word `script` inside markup (`<p>the scripts</p><p>…`); no `javascript:` /
  `vbscript:`, no `eval(` / `expression(`; no `<script>`, `<object>`,
  `<embed>`, `<applet>`, `<form>` elements. `letter-spacing`, `clamp()` and `conic-gradient` pass
  `[C]`. Use `div` / `span` / `p` / `h1`–`h6` / tables: `main`, `header`, `section`, `article`
  and `aria-label` are dropped by the card when it renders; `h1`–`h3` lose bold → set `font-weight:700`
  explicitly. (Same rules with the route table: `MYBPM-UI-API.md` §8.) 15×3 showed the platform's own scrollbar inside
  the band for "heading + subheading" → use **15×4** or more. `hideLabel:true` avoids the field label
  duplicating the heading — import applies it on a «Текст» field too `[C]`: the card shows only the
  HTML, no label row.
  **A section heading must not repeat any field name of the BO — it breaks Excel import** (`SameBoFieldsLabel`).
- **Tabs**: one `TAB_GROUP` field (code `Vkladki` in exports) with `fieldTabs` (tab codes + labels);
  fields on a tab carry `tabCodePath{tabGroupCode, tabCode}`. `boTabs` can stay `{}` while tabs exist `[C]`.
  Fields outside tabs coexist with a tab group in the same BO. Tab order = `fieldTabs` order; the first
  tab is the default. A tab group whose only tab is a service tab can sit UNDER the ordinary fields instead of opening the form.
- **Record window**: `BoStructDto.gridLayoutPosition` `{x,y,w,h,id:"0"}` is the record WINDOW on a
  16-column SCREEN grid, not the form; a dictionary has one too — its row card is the same dialog (the two
  system fields alone: `{x:4,w:8,h:11}`) `[C]`. The dialog is exactly `h·30` px tall and
  `w/16` of 90 % of the browser width (`w: 10` = 1055 px on a 1876 px window); its title and button bar
  take 99 px and the body pads 28, so a form of `R` rows fits without a scroll at **`h = R + 5`** `[C]` (0.8a step 7).
  Without `gridLayoutPosition` the dialog opens at 90 % × 90 % of the screen `[C]`. Known values:
  `{x:1,w:15,h:21}`, `{x:1,w:15,h:18}` (top-level BOs), `{x:3,w:11,h:18}` / `{x:3,w:10,h:28}` (BOs opened
  only from a parent's table). Import applies it `[C]` (read back with `load-business-object-grid-layout-position`), and the
  server stores any `h` `[C]`. The ceiling is the CLIENT's: one unit
  is 30 px and the dialog is capped at `0.9·innerHeight` (`MYBPM-UI-API.md`, «Size of the child's record
  dialog» under «A nested table … on a record card»), so `h:200` opens exactly as tall as `h:40` — about 28 units on a 965 px window. A larger `h`
  only means «as tall as the screen allows».


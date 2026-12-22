## 10. Browser-automation traps

**Read this section only when** a program drives the stand's UI in a real browser — any automation tool
(a browser extension, a DevTools-protocol client, Playwright, Selenium); the API route never needs it.
The words used below: an **in-page script** = JavaScript the tool evaluates inside the stand's page; a
**screenshot**; a **coordinate click** = a mouse event the tool sends at a point; **simulated typing** =
key events the tool sends; the **accessibility tree** = what the tool's «read the page / find an element»
calls see; the **network log** = the tool's list of requests.

What depends on the tool, not on the stand — check yours before relying on it:
- **What an in-page script may return.** A tool may refuse or mask results that look like credentials or
  URLs: values derived from `localStorage` or from response headers, text with a query string or
  cookie-like `=`/`&`/`?`. Then the token never leaves the page — drive the API through the in-page helper
  below, which reads the token inside the page and returns only the parsed body; leave `location.href` out
  of a result (a record panel's URL carries `draftId=…`); replace `[=&?]` before returning a text; pass an
  id that may contain `~` hex-dumped (`[...new TextEncoder().encode(id)].map(b=>b.toString(16)…)`) and
  decode it outside; return anything large through the local bridge below. A masked result does not mean
  the code did not run.
- **How long one in-page call may take.** A tool may cut the call after a fixed time (45 s has been seen)
  **while the page keeps running the promise** — the timeout kills the wait, not the work. So for anything
  long (a loop of imports, a poll, a settings-only import of ~10–20 s) do not await it in the call: start
  it as `window.__pending = run(list).then(r => window.__pendingDone = r)`, return at once, and poll
  `window.__pendingDone` in later calls. A long save loop cut off this way is still running: verify with a
  separate read, never rerun it.
- **Page state survives between in-page calls** — `window.__x` set in one call is readable in the next;
  only a navigation or a reload wipes it. Re-inject helpers after every navigation (a missing one fails
  with `ReferenceError` BEFORE it sends anything).
- **A network log may dump whole `data:image/…;base64` URLs** — filter it by `/web/` and keep the limit
  small. A log that lists URL + status only does not show bodies: to see what the UI really sends, patch
  `XMLHttpRequest` in the page (**the Angular client uses XHR, not `fetch`** — a `fetch` patch records
  nothing) and push `/web/` request bodies into `window.__log`.
- **Screenshots and the window.** A tool may resize the real window to its capture frame, and a scaled
  screenshot may shrink the viewport one step per call until the layout collapses and every drag misses —
  take screenshots unscaled; if the viewport is already wrecked, open a new tab. The viewport can differ
  between two screenshots, so a point computed from the previous one misses. A screenshot of a hidden
  window (`document.visibilityState === "hidden"`) times out while in-page scripts keep working — switch to
  the API calls the UI would have made (§6b), or bring the window forward. A screenshot also times out
  every few calls on this stand at random; repeating the same call works. A screenshot that emulates a
  viewport (a device-metrics override) re-renders the record card and closes an open picker — take it before
  opening the picker, or without the emulation.
- **Coordinate frames.** Coordinate clicks are in the screenshot's frame, which need not equal CSS pixels.
  Measure the factor instead of guessing: `document.addEventListener('mousedown', e =>
  __pts.push([e.clientX,e.clientY]), true)`, click a known point, read it back, then click at CSS / factor
  with every rect from `getBoundingClientRect()`.

The stand's own behaviour under automation `[C]`:
- **Drive this app's clicks from an in-page script, not from coordinate clicks.** A coordinate click
  computed from an element's rect lands a full row off, and the mousedown calibration above catches
  nothing although the click visibly happens. `el.click()` on the element found by its text works every
  time and needs no coordinates. Two gotchas:
  - filter by **`innerText`**, not `textContent` — the buttons' `textContent` did not match `'ПРИМЕНИТЬ'`
    while `innerText` did;
  - scope the query to `.cdk-overlay-container` for anything inside a dialog, and click the `<button>`,
    not the `<span>` inside it.
- **Some controls ignore `el.click()`**: the «Добавить» inside a nested table's picker reacts only to a
  full mouse sequence. Dispatch `pointerdown`, `mousedown`, `pointerup`, `mouseup`, `click` (bubbling,
  with `clientX/Y`) on `document.elementFromPoint(<centre>)` — this also works while screenshots time out.
  Check first that the point is not covered by a `cdk-overlay-backdrop` (an open «Внимание» confirm
  dialog sits on top and swallows the click). The constructor's «СОХРАНИТЬ» is the opposite case: it
  ignores real mouse clicks and saves on `button.click()` (§2).
- **Do not type into this app's Angular inputs.** Simulated typing silently drops spaces, `:` and `()`,
  can lose trailing text, and does not replace a selection — after a triple click the text is APPENDED
  («Чекбокс» + «Активен» = «ЧекбоксАктивен»). Set the value through the native setter and fire the events
  Angular listens to —
  ```js
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;
  set.call(ta, text); ta.dispatchEvent(new Event('input',{bubbles:true}));
  ta.dispatchEvent(new Event('change',{bubbles:true}));
  ```
  (`HTMLInputElement.prototype` for an `<input>`), then READ `.value` back before saving — a field code is
  generated from the label at the first save and never regenerated.
- **Coordinate drags are needed in two places only**: a palette item onto the constructor canvas (§5b)
  and a figure's slot dot in the process editor (§5f). A tool's own press-move-release drag drives this
  CDK drag-drop fine.
- **The sidebar, popovers and the BO-group list are not in the accessibility tree** — read the sidebar
  with `document.querySelector('.menu-list').innerText`. **The BO-group list is CDK-virtualised**: a
  group below the fold is not in the DOM at all and scrolling the page does nothing. Scroll the container
  itself — `document.querySelector('.cdk-drop-list.scroll-bar').scrollTop = …` — then take a screenshot.
  Its `innerText` reads empty; locate rows by `input.value` + `getBoundingClientRect`.
- **A screenshot taken right after a navigation shows a half-loaded screen**: the composite editor
  rendered its panes empty and looked like an import that had written nothing. Wait, or re-navigate,
  before concluding anything from a screenshot — and prefer an API read-back as the evidence.
- **File inputs and downloads.** A file goes in by setting the files of the hidden `input[type=file]`
  (§5 «Import tab») — never click the button, it opens the operating system's file picker, which the
  automation cannot see or fill. A browser download the UI starts («Выгрузить», «Экспорт в .xlsx») may
  never reach a folder the program can read in an automated browser profile — take the bytes from the
  API instead (§5 «Export through the API», §6).
- **The in-page API helper** — the token stays in the page, the call returns only the parsed body:
  ```js
  window.__c = async (path, params = {}, body = {}) => {
    const t = JSON.parse(localStorage.LOCAL_PRIVATE_SwebToken);
    const r = await fetch('/web/' + path, {method: 'POST',
      headers: {'Content-Type': 'application/json', token: t},
      body: JSON.stringify({useParamsFromBody: true, params_Lr1oSgwPR8: params, body_o1nhHUG480: body})});
    const s = await r.text(); try { return JSON.parse(s); } catch { return s; }
  };
  await __c('import-structure/load-import-state')      // path WITHOUT /web/, with v2/ where it belongs
  ```
  **Keep the envelope even where a plain call seems to work**: with the params in the query string and a
  bare JSON body, `bo-process-editor2/create-draft` and `load-draft-data` answer normally, but
  `update-draft` (whose body is an ARRAY) answers 400 «Failed to read request»; the same array inside
  `body_o1nhHUG480` goes through. Never return `r.headers.get(…)` (the export's file name sits in
  `content-disposition` — derive a name yourself).
- **Bytes in and out of the page go through a local bridge** — a `Bun.serve` on `127.0.0.1` with
  `Access-Control-Allow-Origin: *` (§5): `GET /get?name=` feeds a file INTO the page (the zip for
  `import-file`), `POST /save?name=` takes bytes OUT (an export, a JSON dump). Two shell traps around it:
  start it **detached** (`setsid nohup bun bridge.bun.ts > log 2>&1 < /dev/null &`) or a supervising
  harness may reap it; and stop it **by PID** — `pkill -f 'bun bridge.bun.ts'` inside a shell command
  matches the wrapper shell's own command line and kills it, so the rest of that command silently never
  runs. Writing one is ~20 lines of `Bun.serve`; if `tools/` is available, use the committed
  `tools/bridge.bun.ts`, started detached by `mise run bridge` and stopped by pid with
  `mise run bridge-stop`; files live in `tools/out/bridge/`.
- **Pasting into the Block IDE from automation**: the IDE pastes from the canvas CONTEXT MENU (right
  click → «Вставить»), not from Ctrl+V, and reads the clipboard with `navigator.clipboard.readText()` when
  the menu opens — which fails in an automated page («Document is not focused»), so the item silently
  pastes nothing. Fix: override it in the page before the right click —
  `navigator.clipboard.readText = async () => window.__scr` (the JSON fetched from the local bridge) —
  then click «Вставить» with a REAL coordinate click (`el.click()` and synthetic mouse events on its
  `<tr>` are ignored); compute the point from the `<tr>` rect × (screenshot width / `innerWidth`). The
  paste is `v2/script/paste` + one `apply-update-cmd`. After a navigation the first click on the scripts
  icon is swallowed — click `[selenide=q9qtPW3E-bo-script-icon]` from an in-page script instead.
  **Usually you do not need the UI at all**: the same two calls work headlessly from any page of the
  stand (`fetch('/web/…')` with the page's own token) — §5g «Writing a script headlessly».
- **Drive the API from `https://<stand>/favicon.ico`, not from the app**: the stand root redirects to the
  LAST opened route, and a record panel there re-creates its draft and reloads by itself — an in-page job
  started from it can vanish mid-run, and the tab can freeze (screenshots time out). The favicon URL is
  the same origin, so `localStorage` (the token) and `fetch('/web/…')` work, and nothing on it reloads.
  Use the app only for what needs the UI. The client bundle is readable from there too — `fetch('/')` →
  the `runtime.*.js` chunk map → grep the chunks for a controller path to learn a call's shape without
  clicking.
- **Open a record card by URL**: `/business-objects/viewing-list/bo/<boId>/list-view?fieldId=list&boId=<boId>&boiId=<boiId>&draftId=&menuItemId=list&businessObjectId=<boId>&boiDialogType=EDIT&boiViewType=FORM&boiState=ALL`
  — the registry with that record open in its dialog (the page mints its own draft). The shorter
  `/viewing-list/bo/<boId>/list-view` (no `/business-objects`) is NOT a route — it lands on «Главная».
- **Never reuse the `/business-objects/viewing-single/panel?…` URL for an ordinary BO**: with
  `isPanel=false` and a real `boiId` the page rewrites itself to the home PANEL's `boiId` and
  `isPanel=true` — and the BO gets a new empty record under that same id.
- **Reading a date picker without screenshots**: the card's pickers are `nz-date-picker` /
  `nz-range-picker` / `nz-year-picker` elements; `mousedown` + `click` + `focus` on their `input` opens a
  `.ant-picker-dropdown`, whose `td.ant-picker-cell-in-view` cells carry `title` (`30-9-2026`) and
  `ant-picker-cell-disabled`; `.ant-picker-header-next-btn` pages on. **Dropdowns of earlier pickers stay
  in the DOM** — record the set of dropdowns before the click and read only the new one, or you read a
  stale calendar. Run the loop fire-and-forget (`window.__r`) — eight pickers take longer than a cut-off
  in-page call.
- **The registry and the record card** (§6c):
  - **While a record card, a picker or a popover is open, screenshots time out** — read the overlay from the DOM
    (`.cdk-overlay-pane` `innerText`) and click by element.
  - **Some controls take only a REAL click** — a coordinate click of the tool, not a dispatched event: the items of
    the registry's ⋮ menu, a chip's ×. **The registry «Поиск» needs real typing** — the native value setter plus
    `input` sends nothing there (the opposite of the card's inputs above).
  - **Hover-only controls** have opacity 0 until the mouse is over them: a date's ×, a table row's minus, the row
    icons of the registry. Move the real mouse there first.
  - **The first input of a card is its «Поиск поля» box**, not the first field.
  - **Every `ui-radio` gets an id `ui-radioN` numbered per component** — the card's radio field and an open picker's
    table both have `ui-radio1`, so `label[for=ui-radio1]` may toggle the wrong one; click the input itself.
  - **Focus**: a text field is sent on blur; a click and typing in one batch lost the focus — click, check
    `document.activeElement`, then type. A click right after typing in a contenteditable (a checklist label) is
    eaten by the blur, and so is the first click on СОХРАНИТЬ after a nested card closes or after Escape closed a
    dropdown (the composite editor's view selector) — check and click again.
  - **A full-width nested table's row minus sits under the card's tab rail container** — a real click at its point
    hits the container (`elementFromPoint`); a dispatched click on the icon works.
  - **Escape with a picker open closes the WHOLE card** (`remove-draft`) and leaves the picker overlay orphaned.
  - **The card's ⋮ menu items move once the menu has rendered**, and a time picker's minute column scrolls after
    the hour click — re-read the rect before every click, never reuse a point.
  - **ПРИМЕНИТЬ of an xlsx import reloads the registry page two seconds later** — in-page helpers and the request
    log are gone; re-inject them.
- **The structure import screen** (§5):
  - **The log row's ↺ and − appear only on a real mouse hover** over the row (opacity 0, slid off to the right);
    a dispatched event does not reveal them. Hover, re-read the icon's rect, then click.
  - **ПРИМЕНИТЬ and a rollback reload the page** — keep the request log outside the page (POST it to the local
    bridge after every call) or it is lost with the reload.
  - **The confirm dialogs animate in** — a coordinate click right after one opens misses «Да»; click the element
    with that text (`.ok-btn`).
  - The confirm buttons are `div.btn.ok-btn` / `.no-btn`, not `<button>` — the accessibility tree lists only «Нет».
- **The structure export screen** (§5 «Export tab»):
  - **A ⊕ picker saves only when it closes** — after ticking, click outside the popover and wait for
    `save-*-export-records` in the network log before reading the basket; Escape does not close it.
  - **The «Настройки» list is clipped by the left pane** — scroll it before a coordinate click on the last rows
    («Внешний вид», «Глобальные методы»), or click the checkbox element.
  - The confirm dialogs animate in, as on the import screen — click «Да» by element after it has appeared.
  - **After the BO basket's «Очистить все» the other baskets on screen are stale** (trap 87) — reload before
    reading them from the DOM.
- **The settings pages** (§5n, §5o):
  - **A table row's «−» («Аудиторский след», «Выставление сервисов») shows only while a real mouse is over the
    row** — then it sits at the row's right end inside the table, while its bounding rect may still report a
    position just outside the window. Hover the row, locate the icon on a screenshot, click it there; the confirm
    dialog may appear ~1 s later — wait for «Да» before clicking it.
  - **Reorder the «Выставление сервисов» rows with a real mouse drag** of the handle at the row's left.
  - **Escape closes some pickers and not others** (the same «Никому» picker closes by it on «Оффлайн режим», not
    on «Мобильное приложение») — close them with a click outside.


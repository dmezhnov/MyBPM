## 2. Working method (user's rules)

- **«Тыкай через UI, ты сильно долго делаешь» / «если не получается через API делай через UI».** Speed
  beats elegance: stop exploring an API after ~2 failed guesses and sniff the UI instead. Minimal
  screenshots.
- After setting anything via API, **re-load and compare**. After a UI popup, click СОХРАНИТЬ and confirm
  the save call returned 200.
- **State stand facts only after READING the stand** (API or export) — never infer them.
- **The constructor's «СОХРАНИТЬ» ignores real mouse clicks and saves on `button.click()` from JS**
  `[C]` (`mybpm-ng-action-buttons button.main`, with a field-settings panel open). This is the
  opposite of the Form dialog's checkboxes (§5f). If a click sends nothing, check the XHR log, then try
  the other kind of click.


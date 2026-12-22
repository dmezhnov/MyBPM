## 1. Request conventions

- `POST https://<stand>/web/v2/<controller>/<method>`, header `token`, body:

  ```json
  {"useParamsFromBody": true,
   "params_Lr1oSgwPR8": { …query params… },
   "body_o1nhHUG480":  { …body… }}
  ```

- **Token**: `localStorage.LOCAL_PRIVATE_SwebToken`, **with the surrounding JSON quotes stripped**, is the
  `token` header — no XHR sniffing needed. `[C]` Sent WITH the quotes the stand answers
  `SecurityError` «Illegal Session» (HTTP 500, not a 401 — the same answer as no token at all), so that error means «bad token», not
  «expired session». In the browser the Angular client reads the same key, so a curl/Bun client outside the
  browser needs nothing else: **no cookies** (`document.cookie` is empty) and no company
  header — the token alone selects the tenant.
- **A browser is not the only way to get a token** — the stand has a headless login `[C]`:
  `POST /web/v2/auth/v3/login`, standard envelope, body
  `{"dXNlcm5hbWU=":"<base64 of the login>","cGFzc3dvcmQ=":"<base64 of the password>",
  "timeOffsetZoneInMinutes":-300,"timezoneRegion":"Asia/Almaty","clientType":"WEB","userAgent":"curl",
  "pushToken":null,"clientVersion":""}`. The two keys are literally base64 of `username` / `password`,
  and the values are base64 of the UTF-8 bytes (`btoa(unescape(encodeURIComponent(v)))`).
  **The response body is the token itself**, as a JSON string — strip the quotes.
  Wrong credentials: HTTP 401 + `{"errorType":"IllegalLoginOrPassword","message":"Не верен пользователь
  и/или пароль"}`. A user whose «Пользователи» record is deleted (state `REMOVED`) gets HTTP 403 +
  `{"errorType":"AuthProblemException","message":"… Пользователь удален"}` `[C]`. The rest of the controller: `load-token` (the current session's token),
  `load-auth-info` (GET, who am I), `fast-login`, `otp-login`, `verify-code`, `send-to-verify`,
  `has-otp-settings`, `get-all-masks`, `save-company`, `logout` (GET). A second, non-admin login is how
  rights are verified (§3 «What each subject opens») — the admin token sees everything.
- **The login page in the UI** `[C]`: logged out, every route goes to `/auth` — «Пользователь», «Пароль» (eye
  toggle), «ВОЙТИ», «Забыли пароль?». Opening it calls `v2/auth/has-otp-settings` (`true` → header tabs «По почте»
  / «По телефону», below), `GET v2/auth/can-create-company` (a server setting; `true` → a company-registration view
  that sends `save-company P {name, email}` and toasts `company_invitation_is_send` `[I]`) and
  `v2/login-cmd/load-login-cmd-list` → `[{cmd, message}]` (a `show-attention-message` command shows its message as
  a sticky toast «Внимание»; the client ignores any other command). ВОЙТИ = `v3/login` (above; `userAgent` = a
  per-browser id, `clientVersion` = the client build), then `load-auth-info`, `load-person-profile-details`,
  `v2/security/verifying P {userAgent}`; the token goes to `localStorage.LOCAL_PRIVATE_SwebToken` and the page
  lands on `/business-objects/viewing-list`. A wrong password: red «Не верен пользователь и/или пароль» under the
  fields, a toast «Ошибка», and ВОЙТИ stays disabled until a field is edited.
- **«Забыли пароль?»** `[C]` swaps the form in place (the URL stays `/auth`): «Пользователь» + ВОССТАНОВИТЬ →
  `v2/invitation/v2/send-to-person-password P {email, clientType:"WEB"}` → 200, empty body, for ANY address —
  the form returns to the login view with the toast «Письмо будет отправлено на e-mail пользователя, если он
  существует в системе», which does not say whether the user exists. A known address gets a reset link to the
  same page an invitation opens (§3 «The invited person's page»), with the same 48-hour life.
- **The avatar menu** (the name block top right) `[C]`: Перейти в профиль, Сменить пароль, Сменить язык, QR-код для
  мобильной версии, О платформе, Выйти. Escape closes none of the dialogs it opens; a second one stacks on top.
  - The first three open ONE dialog «<Фамилия> <Имя>» on the tab ДАННЫЕ О ПОЛЬЗОВАТЕЛЕ / ЯЗЫК СИСТЕМЫ /
    БЕЗОПАСНОСТЬ, loading `v2/user-profile/v2/load-person-profile-details` → `{surname, name, leader, position, phone,
    email, avatarFileId}` and `v2/person/v2/load-person-access-level`. ДАННЫЕ: Фамилия and Имя editable (the header
    name follows the typing before any save), Email / Должность / Телефон read-only, the role as a chip, «Сменить
    аватар»; no company anywhere. ЯЗЫК СИСТЕМЫ lists the active languages (`v2/company/system-languages`).
    СОХРАНИТЬ → `v2/person/v2/update-person-access-level P {accessLevel:<the current level>}` +
    `v2/person/update-person-profile-details B {surname, name, leader, position, phone, email, avatarFileId}` +
    a re-load. A user who sends a higher level for themselves gets HTTP 403 `AccessDenied` and keeps the level.
  - БЕЗОПАСНОСТЬ: Старый пароль, Новый пароль, Повторите пароль → СОХРАНИТЬ → `v2/person/v3/update-password` B
    `{"b2xkUGFzc3dvcmQ=": btoa(old), "bmV3UGFzc3dvcmQ=": btoa(new)}` (the keys are base64 of `oldPassword` /
    `newPassword`) → **HTTP 200 either way** with `{oldPasswordErrorMessage, newPasswordErrorMessage, hasError}`:
    a wrong old password is `hasError:true` + «Неправильный текущий пароль» (the dialog shows «Неверный пароль»),
    so read `hasError`, not the status. On success the same СОХРАНИТЬ also sends the ДАННЫЕ calls above and closes
    the dialog; the current session stays valid, the old password stops working at once. A password with a
    character outside Latin-1 is never sent (trap 105).
  - QR-код для мобильной версии → «Мобильная версия»: a QR of the address `v2/security/proxy` returns, printed
    under it. О платформе → «Платформа MyBPM», tab ВЕРСИИ: Имя хоста, Код аккаунта (the company code), Версия
    сервера, Версия клиента (`/v2/about_dialog/load-details`).
  - Выйти → `GET v2/auth/logout`, the token leaves localStorage, the page goes to `/auth`; the old token then
    answers 500 «Illegal Session».
- **OTP sign-in** `[I]` (only while an «OTP-аутентификация» row is active, §5n; it creates an external user): the tab
  «По телефону» → a phone input masked by `get-all-masks` (no token needed) → `send-to-verify P {phone}` (toast
  «SMS-код был успешно отправлен») → a 6-digit code → `verify-code P {code, phone}` → `false` = «Неверный код
  подтверждения»; `true` → `otp-login` B `{"cGhvbmVOdW1iZXI=": <base64 of the phone>, "Y29kZQ==": <base64 of the
  code>, timeOffsetZoneInMinutes, timezoneRegion, clientType, userAgent, pushToken}` → the token. The repeat link →
  `send-to-verify-again P {phone}` («Код отправлен повторно»).
- **`fast-login`** `[C]`: the route `/auth/fast-login/<email>?gotoRef=<path>` sends `v2/auth/fast-login P {username,
  timeOffsetZoneInMinutes, timezoneRegion}` — a session for that address with no password, then goes to
  `gotoRef`. It works only on a server started with a developer switch; elsewhere it answers 500 «disabled fast
  login». Not a route for a client.
- **A user's API token — a long-lived alternative to the session token** `[C]`: a header **`API_TOKEN: <token>`**
  (name case-insensitive; a header only — not a parameter, not the `token` header) makes the call run AS THAT
  USER, on the whole `/web` API and on a «Защищённый» exposed service (§5o). The token is a 24-hex string; the
  server stores no expiry for it `[I]`. `v2/person/load-api-token P {personId}` → the token or `null`;
  `generate-api-token P {personId}` → a new token; `remove-api-token P {personId}` → deletes the current token.
  The UI is the user's card on «Компания» (§3 «A user's API token in the UI»). **A token replaced by a second
  `generate-api-token` stays valid** — `remove-api-token` deletes only the current one, and nothing in the API or
  the UI revokes the older one; only the stand's database can (trap 104). A removed token still works for ~20 s
  (server cache), then answers like a bad session (500 «Illegal Session»).
- **Fresh ids**: `v2/id-loader/load-portion` returns an array of ids; use them for objects you create.
- **Finding an endpoint — grep the whole bundle offline, it beats sniffing** `[C]`.
  Endpoints live in lazy JS chunks (`956.*.js` — rights, menu, icons; `9839` — BO controller + the HTTP
  service itself; `5675` — structure import; `7094`/`7584` — process indicator). Pull them all without a
  browser, no auth needed for static assets:
  1. `curl -sS https://<stand>/ | grep -o 'src="[^"]*"'` → `runtime.<hash>.js`, `main.<hash>.js`;
  2. `runtime.*.js` contains ONE object literal `{<chunkId>:"<16-hex hash>",…}`
     — parse it and fetch every `https://<stand>/<chunkId>.<hash>.js`;
  3. grep the downloaded chunks. A controller is `…setControllerPrefix("v2/business-objects")`, and each
     method reads `postJson("/load-bo-groups",{},{boId:u})` — body first, params second, so the call maps
     straight onto the envelope. `postFileJson(path,file,params)` = multipart.
  The page-side XHR/fetch logger is still the fallback when the call is built dynamically, but it is slower
  and misses anything that fires before the logger is installed.
- A stand export carries no host/URL — record the stand URL in the project memory.
- URL patterns: BO constructor `/business-objects/editing/<boId>/object-editing`; its editable list is
  `/business-objects/editing`. `/business-objects/viewing-list` (sidebar «Бизнес») is the read-only
  twin — it has no create/edit controls at all. See §5b.


## 3. Access rights

Archive-side shape (`AccessStructDto`) and the import behaviour that wipes group ids → `MYBPM-IMPORTS.md` §7–8.

### UI

BO constructor → lock icon (top right) → popup «Права доступа»: a row of action icons (view, create, edit,
archive, duplicate, delete, export); per action a toggle ВСЕМ / ВЫБОРОЧНО. ВЫБОРОЧНО on a fresh BO pre-adds an
«Автор» chip and «Выберите», which opens the subject tree; once chips exist the tree opens from the ⋮ right of
them. Each tree item and the flag of the action it sets (`save-access-group`, API below) `[C]`:

| tree item | flag |
|---|---|
| «Автор (инициатор)» ▸ «Автор (инициатор)» / «Руководитель» / «Подчиненные» / «Департамент» | `authorsField.accessForAuthor` / `accessForHead` / `accessForEmployees` / `accessForDepartment` |
| «Из поля "X"» (one per Person field) ▸ «Содержимое поля» / «Руководитель» / «Подчиненные» / «Департамент» | `fromFields[<fieldId>].accessForContent` / `accessForHead` / `accessForEmployees` / `accessForDepartment` |
| «Участники» (an item of its own) | `participants: true` |
| groups, users, «Еще...» | org units (R5) |

`accessForChildDepartment` / `accessForParentDepartment` have no visible control — API only. The chips name the
choice: «Автор», «Участники», «Руководитель (Автор)», «Подчиненные - (Автор)», «Департамент - (Автор)»,
«Содержимое поля - (X)», «Руководитель - (X)», «Сотрудники - (X)» (= `accessForEmployees`), «Департамент - (X)».
**The author's sub-items reach the action only when the tree closes** `[C]` — close it (a click outside), check
the chips, then СОХРАНИТЬ; a script that presses СОХРАНИТЬ with the tree open loses them. Always click СОХРАНИТЬ and
check the request returned 200. The field-level lock popup **sends nothing when unchanged**.

Simplification the user accepts: when a field's view/edit equals the BO's, just say «Всем».

**Users, groups and departments are ordinary BOs with ordinary records** `[C]`: «Пользователи» (`Person`, the
company's `personBoId`; a user's record id IS their `personId`), «Рабочая группа» (`PersonGroup`,
`personGroupBoId`; members = its table «Пользователи», head = «Руководитель») and «Подразделения» /
«Департамент» (`Department`, `departmentBoId`) are created, changed and deleted like any record (R9, §6, xlsx R7). One exception — **a new
«Пользователи» record sends an invitation** `[C]`: creating it in the UI e-mails a link to the address in its
Email field; the person opens it, sets a password and can log in from then on. A record created over the API by
the §6b form cycle (`record_save` with scripts) sends it too `[C]` — the answer carries the notification
`person_invitation_is_send`; the §6a draft cycle and an xlsx: `[U]` — §12. So never create a user with a real person's address as
test data. **A structure archive never creates a group or department** `[C]`: one it names that the stand lacks
stops the apply until mapped onto an existing unit, and the unit stays as it is unless its record line is set to «Обновить поля» (§5
«Conflicts», R3 step 4).

The built-in BOs are told apart by the BO `kind` (`PERSON`, `PERSON_GROUP`, `DEPARTMENT`, `COMPANY`), never by name:
the name is the company's own («Подразделения» in one company, «Департамент» in another) `[C]`. Their built-in fields
are `isSystem` and carry a field `kind` of their own (a company's added fields have `kind: GENERAL`) `[C]`:

| BO | field code — kind (type) |
|---|---|
| `Person` | `surname` PERSON_SURNAME, `name` PERSON_NAME, `phone` PERSON_PHONE, `email` PERSON_EMAIL (required, unique), `phoneVerified` / `is_external` (CHECKBOX), `department` PERSON_DEPARTMENT (BO SINGLE → Department), `position` PERSON_POSITION (dropdown), `status` PERSON_STATUS (option ids `ACTIVE` / `INACTIVE` / `FIRED`), `accessLevel` PERSON_ACCESS_LEVEL — the role, option ids `ACCESS_ALLOWED` «Пользователь», `ACCESS_ALLOWED_CONTROL_BO` «Администратор объектов», `ACCESS_ALLOWED_CONTROL_PERSON` «Администратор пользователей», `ADMIN` «Суперадмин»; `personGroup` PERSON_PERSON_GROUP (BO TABLE → PersonGroup), `person_avatar` (FILE_UPLOAD), `adGuid` / `ad_employee_id` (AD sync), `is_lang` PERSON_IS_LANG (option ids `RUS` `ENG` `KAZ` `QAZ`) |
| `PersonGroup` | `name` PERSON_GROUP_NAME, `header` PERSON_GROUP_HEADER (BO SINGLE → Person), `users` PERSON_GROUP_PERSON (BO TABLE → Person) |
| `Department` | `name` DEPARTMENT_NAME, `header` DEPARTMENT_HEADER (BO SINGLE → Person), `parent` DEPARTMENT_PARENT (BO SINGLE → Department), `person` DEPARTMENT_PERSON (BO TABLE → Person) |
| `Company` | `code` COMPANY_CODE (required, unique), `name` COMPANY_NAME (required, unique), `company_email` COMPANY_EMAIL «Почта админа» (required, unique), `company_user_role` COMPANY_USER_ROLE (option ids `ADMIN` «Администратор» — the default — / `ACCESS_ALLOWED` «Пользователь»), `company_enabled` COMPANY_ENABLED «Активный» (option ids `true` / `false`, default `true`), `link` «Ссылка» (BO SINGLE → `Company` itself, kind GENERAL) |

A company may hang hooks on these BOs like on any other (`hasScript`), so a test record of them runs the company's
own scripts.

**A company adds fields of its own to them** `[C]` like to any BO — the constructor, `save-business-object-portion`
(`bo_fields_save`) — and deletes them the same way; such a field has `kind: GENERAL`, `isSystem: false` and holds
values like any field, while the built-in fields are `fieldReadonly: true` (their settings are not editable).
The export basket offers the built-in BOs (R4a, `load-un-exported-bo-records`), and an archive adds a field to
one on its export line — that line must keep its `kind` (`PERSON` …): a `Person` line without `kind` passes the
analysis, then the apply erases the BO's kind, «Пользователи» stop loading and the rollback and every later
import fail, until the kind is put back in the database (`MYBPM-IMPORTS.md` §6 «Built-in BOs»).

**A fourth built-in BO — «Аккаунт» (code `Company`, BO kind `COMPANY`)** `[C]`: the list of the COMPANIES (tenants)
of one domain — a stand may hold several, each a record of it, and **a record's id IS that company's `companyId`**
(the one `stand_list` / the session gives). Only the special account with the login `root` sees and edits this BO;
for an ordinary admin of a company it does not exist at all — not in the BO groups, and `load-bo-id-by-code`
`Company` answers «not found» — although its own rights (R5 `load-access-group`) say VIEW «всем»: it is hidden by
the login, not by the rights model. `root` sees it in the general group «Общее» (`kind: DEFAULT`) next to the other built-in BOs: they sit in no group, and only the general group lists them `[C]`. Its
Email field (`company_email`, kind `COMPANY_EMAIL`) carries the «Выслать приглашение» link to that company's admin
(below). A change on a record of it changes a live tenant — never touch an existing company's record as a test.

**A new «Аккаунт» record creates a company and invites its admin** `[C]`: `root` saves it through the §6b form cycle
(`record_save` on `Company`: `code`, `name`, `company_email`, `company_user_role`, `company_enabled`) — the answer
carries the notification `company_invitation_is_send`, and the address in `company_email` gets «MyBPM - приглашение
на регистрацию»: the login (= that address) and a link `https://<stand>/set-new-admin?invitationId=<id>` where the
admin enters a surname, a name and a password `[C]`. The new tenant starts with one BO group «Общее» (code `General`, kind `DEFAULT`) holding only «Пользователи»,
«Департамент» and «Рабочая группа», and one user — the admin, named by what they entered on that page `[C]`. Its users, BOs and menu are reached by logging in as that
admin `[C]`; the admin does not see «Аккаунт».

**«Выслать приглашение»** sends the invitation again. It is NOT a `BUTTON` widget: it is part of the Email field
itself (field kind `PERSON_EMAIL`, the `dff-input-email` component), drawn only on an existing record's card
(never in the create dialog) and only for a user with the right `SEND_invitation` `[C]`. The call:
`POST /web/v2/invitation/send-to-person` P `{personId:<the record id>}` → `null` `[C]`. The UI then shows a short-lived toast that the link was sent; that one is toast-only and never kept in the bell `[C]`, so a
headless call has no trace of it — the person's mailbox is the proof. `send-to-admin {companyId}` is the same link
on a company card's Email of kind `COMPANY_EMAIL` `[I]`.

**The invited person's page** `[C]`: the invitation link — and the password-reset link of «Забыли пароль?» (§1) — is
`https://<stand>/set-new-password?invitationId=<id>&globalLang=<lang>`, valid 48 hours (a server setting). Opening
it FIRST ENDS the browser's current session (`logout`), then calls `v2/invitation/check-person P {invitationId}` →
`{newInvitationId, personFio, email}` and `v2/person/password-settings` → `{minPasswordLength, needCheckDigits,
needCheckCapitalLetters, needCheckLowercaseLetters, needCheckSpecialCharacters}`. The page: «Пользователь» (the
e-mail, read-only), «Пароль», «Повторите пароль», ВОЙТИ (disabled until a password is typed); the client checks
those rules and the match («Пароли не совпадают») itself, with no call. ВОЙТИ → `v2/invitation/v2/complete-person`
B `{newInvitationId, "bmV3UGFzc3dvcmQ=": btoa(password)}` → 200, empty body; the client then logs in by itself and
lands on the BO list. The link is spent: opened again it shows «Ссылка недействительна» and a toast «Ошибка», as an
expired one does. A password with a character outside Latin-1 is never sent (trap 105).

**Finding a user in the UI** `[C]`: sidebar «Компания» (`/company`) → the search box «Поиск» of the «Компания»
column → `v2/company/load-root-list-use-param P {searchParam}` → the matching users as a flat list. It matches
NAMES only — a piece of an e-mail («system@», «yopmail») finds nothing, the same as the API search
(`v2/org-unit/load-filtered-persons-v2`). A click on a user opens the card «Пользователь» in the right pane.

**A user's API token in the UI** `[C]` (the token itself: §1): the bottom of that card reads «API Токен: Токен
не сгенерирован» with the link «Сгенерировать токен» → `generate-api-token`; the token then shows in a read-only
input with an eye icon (hiding = no call, dots; showing = `load-api-token`), and the link becomes «Удалить токен» →
confirm «Удаление токена» / «Удаление токена. Продолжить?» ДА / НЕТ → `remove-api-token`. There is no
«regenerate» in the UI: delete, then generate.

What the head / employees / department flags open for a non-admin user: `[U]` — §12.

### API — `POST /web/v2/business-objects/<method>`

- `load-access-group` params `{businessObjectId}` → an object with the actions
  `all, useAll, view, edit, create, delete, archive, export, duplicate, add`. Each action:
  `accessForAll` (false = ВЫБОРОЧНО), `participants`,
  `authorsField{accessForContent, accessForHead, accessForAuthor, accessForEmployees, accessForDepartment, …}`
  (**null on untouched BOs — create the object**), `fromFields{<fieldId>: same flags}`,
  `orgUnitRecordList[{id,type:GROUP|PERSON,name,…}]`, `orgUnitToAdd`, `orgUnitToDelete`.
  Mapping: «Автор (инициатор)» = `authorsField.accessForAuthor`; «Содержимое поля» =
  `fromFields[fieldId].accessForContent`. `accessForAuthor` is true on every `fromFields` entry of
  `all`/`view` by default, and it opens nothing (below).
- **What each subject opens** `[C]` — for a non-admin user reading the registry
  (`load-bo-instance-bracket-table` → `totalHits`), `view` set to `accessForAll:false` plus ONE subject:

  | subject (`view`) | the user sees |
  |---|---|
  | nothing at all | no record |
  | `fromFields[<Person field>].accessForContent` («Из поля → Содержимое поля») | exactly the records whose field holds them |
  | `authorsField.accessForAuthor` («Автор (инициатор)») | exactly the records they created |
  | `participants:true` («Участники») | the records they are a participant of |
  | `authorsField.accessForContent` alone | no record |
  | `fromFields[<field>].accessForAuthor` alone | no record — the default `true` there is inert |

  **Participants**: the author of a record is its participant from the start (so `participants:true`
  also shows a user their own records); `v2/business-object-instance/members-of-instance` —
  `P {businessObjectId, boInstanceId, draftId:null}` → `[{id, type:"PERSON", name, email, …}]` reads them;
  `add-members-to-instance` (same params, **B** = an array of org units `[{id,type:"PERSON",name}]`, → `""`)
  and `delete-members-from-instance` (same params, the same array of the units to drop, → `""`) change them `[C]`. A Person field with `needAddToParticipants:true` adds the
  person put into it — even through the script-less draft cycle (§6a). Each addition raises a bell event
  «Вас добавили» (`type:"ADD_PARTICIPANTS"`) for the added person (`v2/user-notification/count` →
  `events`). A user named in the field of a record they are NOT a participant of does not see it under
  `participants:true` alone.
  Not measured `[U]`: `accessForHead` / `accessForEmployees` / `accessForDepartment` / `…ParentDepartment` /
  `…ChildDepartment` and `authorsField.fieldIds`. The latter is
  `[I]` the Person fields of the AUTHOR's own record — `load-org-field-record-list` lists, under each Person
  field, the Person BO's own Person fields (`Преемник`, `Предшественник`), and `load-field-access-author-person-list
  {name:"Сотрудник"}` serves the author row the same way.
  **Re-sending `fromFields:{}` does NOT remove a field entry** — the server keeps it; set its flags to
  `false` instead. Treat the visibility of a record created right after a rights save as unreliable for a
  minute — it may show although no subject covers it; re-check after a re-save.
- `save-access-group` body `{businessObjectId, accessGroup:<the same object>}`.
  **Groups persist only through `orgUnitToAdd` (full unit records) / `orgUnitToDelete`, NOT through
  `orgUnitRecordList`** `[C]` — the UI sends `orgUnitToAdd: []` for groups that are already there.
  The UI follows the save with `save-business-object-portion`, body
  `{jsonPart:"{\"businessObject\":{\"id\":\"<bo>\",\"nameMap\":{},\"recordNameMap\":{},\"chosenAccessRight\":true}}",orderIndex:0,isLast:true,id:null}`.
- `load-org-field-record-list` params `{businessObjectId}` → the Person fields usable in rights
  `[{id,name,kind}]`. Some reference fields are not offered (a «Сотрудник» field may come back `[]`).
- `load-org-unit-record-list` params `{filter:"", skipFirstCount:0}` → groups (and users). **Group ids in
  the API have no `G-` prefix**; the archive's `orgUnitIds` use `G-<id>`. A group's id is its `PersonGroup`
  record id `[C]`.
- Field rights: `load-field-access-group` params `{businessObjectId, fieldId}`;
  `save-field-access-group` body `{businessObjectId, fieldId, accessGroup}` — only `view` + `edit` matter.
  The UI follows it with `save-bo-field-chosen-access-right` — **PARAMS** `{boId, fieldId, chosenAccessRight}`
  (`true` while any action is not «все», `false` turns the field's lock off) `[C]`; a flag written right after
  the rights can be overtaken by a late earlier write — read the field's `chosenAccessRight` back `[C]`.
- Tab rights: `load-field-tab-access-group` params `{businessObjectId, fieldId:<TAB_GROUP field id>, tabId}`;
  `save-field-tab-access-group` body `{businessObjectId, fieldId, tabId, accessGroup}`. An unknown/unset
  `tabId` answers `view.accessForAll:true, authorsField:null`, so a «никто» answer is real.
  The UI follows it with `save-bo-field-tab-chosen-access-right` — **PARAMS** `{boId, fieldId, tabId,
  chosenAccessRight}` (in the body: 400 «Required parameter 'boId'») — which only turns the lock on the
  tab chip orange `[C]`. Both live on `v2/business-objects`, not on `v2/access`. A tab carries only VIEW;
  «никто» hides the tab and its registry columns from non-admins, never from an admin `[C]` (R5 step 6). To reset a tab: `accessForAll:true`, `orgUnitToDelete` = the
  current `orgUnitRecordList`, then the flag `false`.
  **Tab rules travel in an archive** `[C]` as
  `AccessStructDto.fieldAccessStructMap.<TAB_GROUP code>.tabAccessStructMap.<tab code>`; details in
  `MYBPM-IMPORTS.md` §7.
- **Field and tab ids on the stand equal `newId` in an imported archive** — that is how a generated archive
  and the API are stitched together.
- Also seen on the controller: `load-field-access-author-person-list`. Dictionary options:
  `load-dictionary-bo-field-options {boId}`.
- **Group rights travel in an archive** `[C]` (export with «Права доступа»; the import puts the groups
  back). An archive WITHOUT an access DTO leaves the rights untouched. The export also writes each mentioned
  group as an `ExportStructInstanceDto` (`boCode:"PersonGroup"`). «Из поля → Содержимое поля» may come back
  unchecked after a re-import — re-check `fromFields` after an import that carried rights.


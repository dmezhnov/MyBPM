## 4. Sidebar menu — controller `v2/menu-item`

Everything in this section is `[C]`.

- `create-menu-item` body = the item itself:
  `{id, type: GROUP|BO, displayName, displayNameMap{RUS}, boId, iconName, orderIndex, isPanel:false,
  boPages{…}, chosenAccessRight:false, parentId}`; `id` comes from `v2/id-loader/load-portion`. It answers
  `null` and keeps that id `[C]`; the `boPages` of the body hold — list, kanban and timeline come on at once, no
  `save-menu-item-bo-pages` after it `[C]`.
- **The stand makes the item's CODE itself, by transliterating the name** `[C]`: «MCP группа» → `MCP_gruppa`
  — not rule 12. Change it with `verify-menu-item-code {menuItemId, code}` → `true` when the code is free, then
  `change-menu-item-code {menuItemId, code}` `[C]`; only uniqueness is checked — a code with a space passes, so
  give it the rule-12 form yourself. An archive carries the code as `MenuItemStructDto.menuItemCode`
  (`MYBPM-IMPORTS.md` §5e).
- The rest of an item, one call per property, all `P`, empty answer `[C]`: name —
  `save-menu-item-display-name` `B {menuItemId, languageMap:{RUS:…}}`; the unread counter —
  `save-menu-item-need-count {menuItemId, needCountMenuItem}`; hiding in the mobile app —
  `save-menu-item-need-hide-in-mob-app {menuItemId, needHideInMobApp}`; place — inside one list
  `save-menu-item-order-index {menuItemId, orderIndex}`, root → group (or group → group)
  `move-to-group-menu-item {parentId, menuItemId, orderIndex}`, group → root
  `take-out-of-group-menu-item {menuItemId, orderIndex}`; ungroup — `take-out-all-of-menu-item-group
  {menuItemGroupId}` (the children go to the root right after the group, the group stays, empty). The UI
  never moves a `GROUP` into a group. `load-nav-items` returns `needCountMenuItem` and `needHideInMobApp`
  on every item.
- **The UI creates only `BO` and `GROUP` items** `[C]`. The client enum also has `ANALYTIC`,
  `BO_MANAGER`, `COMPANY_MANAGER`, `SETTINGS` (the built-in items, one of each per company), `REPORT`
  (operative reports, their own export basket, R4a) and `PROCEDURES` — none is created by hand.
- `iconName`: **every item you create gets an icon BY MEANING, without being asked** — each group by ITS
  OWN theme (Клиенты → `phosphor:address-book`, Работы → `phosphor:briefcase`, Склад → `phosphor:archive`; two groups never
  share an icon, a group never takes one of its items' icons), each item by what its records are (клиенты → `phosphor:users`, заказ-наряды →
  `phosphor:wrench`, оплаты → `phosphor:money`), each dictionary by what it lists (марки → `phosphor:car`, посты →
  `phosphor:buildings`, причины → `phosphor:warning`; `phosphor:book` only when nothing fits); items of one group differ; the report lists «item → icon». The generic defaults GROUP `bo-g-draggable`, BO
  `man-with-company`, dictionary `bo-d-draggable` (no prefix) only when the user wants no icons.
- **Icons by meaning** `[C]` — a short list, all names exist on the stand (the full 1153: «Menu icon catalogue» below):

  | Meaning | `iconName` |
  |---|---|
  | people, clients, contacts, staff | `phosphor:users`, `phosphor:user`, `phosphor:user-circle`, `phosphor:address-book`, `phosphor:identification-card`, `phosphor:handshake` |
  | vehicles, transport, delivery | `phosphor:car`, `phosphor:truck`, `phosphor:bus`, `phosphor:airplane`, `phosphor:gas-pump` |
  | work, service, repair, tasks | `phosphor:wrench`, `phosphor:gear`, `phosphor:clipboard-text`, `phosphor:list-checks`, `phosphor:kanban`, `phosphor:note-pencil` |
  | money, payments, invoices | `phosphor:money`, `phosphor:wallet`, `phosphor:credit-card`, `phosphor:receipt`, `phosphor:coins`, `phosphor:currency-rub`, `phosphor:bank`, `phosphor:calculator` |
  | goods, stock, purchases, suppliers | `phosphor:package`, `phosphor:shopping-cart`, `phosphor:storefront`, `phosphor:archive-box`, `phosphor:barcode`, `phosphor:tag`, `phosphor:factory` |
  | documents, contracts, folders | `phosphor:file-text`, `phosphor:files`, `phosphor:folder`, `phosphor:folder-open`, `phosphor:briefcase`, `phosphor:notebook` |
  | dictionaries, catalogues | `phosphor:book`, `phosphor:books`, `phosphor:list-bullets` |
  | schedule, appointments, time | `phosphor:calendar`, `phosphor:calendar-check`, `phosphor:clock`, `phosphor:timer` |
  | places, branches, objects | `phosphor:house`, `phosphor:buildings`, `phosphor:map-pin`, `phosphor:globe` |
  | calls, mail, chats, campaigns | `phosphor:phone`, `phosphor:envelope`, `phosphor:chat`, `phosphor:megaphone` |
  | reports, analytics | `phosphor:chart-bar`, `phosphor:chart-pie`, `phosphor:chart-line-up`, `phosphor:trend-up` |
  | medicine, education, food, hotel | `phosphor:first-aid`, `phosphor:heartbeat`, `phosphor:pill`, `phosphor:graduation-cap`, `phosphor:student`, `phosphor:fork-knife`, `phosphor:bed` |
  | IT, equipment, quality, risks | `phosphor:desktop`, `phosphor:database`, `phosphor:shield-check`, `phosphor:star`, `phosphor:warning` |
- `delete-menu-item {menuItemId}` → `null`, the item leaves `load-nav-items` `[C]`; **on a `GROUP` it deletes
  every item inside too** `[C]` (`load-menu-item` of a child then answers `MenuItemNotFound`); to keep the
  children, ungroup first. `load-nav-items {parentId}` → the children with their ids
  (`{parentId: null}` → the roots). Each item carries a `code` too — the menu CODE by which a structure
  archive addresses it (`MYBPM-IMPORTS.md` §5e); the kebab's «Изменить код» edits it.
- **Menu items also travel in a structure archive** `[C]` — `MenuItemStructDto`, parent /
  BO / kanban column field all by code (`MYBPM-IMPORTS.md` 0.5d, 0.15, §5e); export them with the menu basket
  of §0U R4a.
- **A menu item's kanban URL mislabels its ids** `[C]`: opening a BO item with the kanban on
  goes to `/business-objects/viewing-single/bo/<menuItemId>/kanban-view?businessObjectId=…&fieldId=…&menuItemId=…&boId=…`,
  where the real menu item id is the PATH segment and the `menuItemId` QUERY parameter carries the kanban
  column FIELD id. Read ids off the path, not the query.
- The built-in roots are «Бизнес» 30000, «Компания» 40000, «Настройки» 50000, «Аналитика» 60000 (a company
  may collect them into a group of its own, §5 «Route») — put your own roots after them (100000, 200000, …);
  the UI's ⊕ puts a new group at the last root + 10000.
- `save-menu-item-bo-pages` params `{menuItemId}`, body `boPages` = the item's views: list, kanban,
  calendar, timeline, map, grouping, each an `is*Enabled` flag + an `*Index` (tab order, 1-based over the
  enabled views; always send all twelve keys, disabled ones with index 0). What each view needs `[C]`:
  list — nothing; kanban — `kanbanFieldId` = a `DROPDOWN_SINGLE` of the BO AND that field's card template on
  the BO (§7); calendar — the BO's `isCalendarEnabled` (§5l) and a `FULL_DATE` with `needShowToCalendar` (§5h),
  nothing on the item; timeline — `timelineFieldId` = a `PERIOD` / `PERIOD_TIME` field (`v2/timeline/load-fields`,
  «Menu-item rights» below), nothing else; map — the BO's `isMapEnabled`, a `GEO_POINT`, and a kanban card
  template for every dropdown (§5l); grouping — dead server-side, never enable it. Kanban keys: `isKanbanEnabled`, `kanbanIndex`, `kanbanFieldId` — they switch
  the board and its COLUMNS on for THIS item; the CARD lives on the BO and must come from the archive (§7).
- Icons: `save-menu-item-icon-name` params `{menuItemId, iconName:"<namespace>:<name>"}` (empty 200).
  **Valid names = the catalogue below** (1153 names, `phosphor:*` AND `menu-item:*`); the server accepts
  anything, so a wrong name is found only as a blank in the sidebar. The built-in items use system icons
  (portfolio, no-color-settings, no-color-archive, man-with-company) — leave them alone.

### Menu in the UI `[C]`

Every action below saves at once — there is no overall «Сохранить». Sidebar names are `<input>` values
inside `app-bo-record`; a click on the row's `.container` opens the item.

- **A group**: ⊕ at the bottom of the sidebar → «Добавить группу в меню» → `create-menu-item` `GROUP`
  «Группа» (`bo-g-draggable`, last root + 10000). Works on any page. An empty group shows the hint
  «перетащите бизнес объекты в эту группу».
- **A BO item**: open the constructor list (`/business-objects/editing` — the pencil next to «Бизнес»; on
  `/business-objects/viewing-list` the BO rows are greyed and do not drag) and drag a BO row onto the sidebar —
  between two roots, or onto an EXPANDED group → `create-menu-item` `BO` (name = the BO's name,
  `man-with-company`, view «Список» on). Dragging a whole BO-group HEADER makes a `GROUP` item of that name
  plus one BO item per BO of the group, built-in BOs included (`load-bo-records-by-group-id`). The item's
  editor opens by itself after a create.
- **Moving**: drag a sidebar row — inside one list `save-menu-item-order-index` with the midpoint of its new
  neighbours' `orderIndex`; onto an expanded group `move-to-group-menu-item`; out of a group between two roots
  `take-out-of-group-menu-item`. Sidebar rows drag on any page.
- **The ⋮ of a BO item** opens its editor: ☑ Список · ☐ Канбан из поля «Выберите» · ☐ Календарь · ☐ Диаграмма
  Ганта из поля «Выберите» · ☐ Отображать кол-во новых записей · ☑ Отображать в моб. приложении · Изменить код
  · Права доступа · Переименовать · Изменить иконку · Фильтр · Удалить. Opening it calls `load-bracket-filter`,
  which creates the filter record when the item has none.
- **The ⋮ of a GROUP item**: Отображать в моб. приложении · Изменить код · Права доступа · Переименовать ·
  Изменить иконку · Разгруппировать · Удалить — no views, no counter, no filter.
- **Views**: each box sends the whole `boPages` (`save-menu-item-bo-pages`) at once. «Выберите» next to «Канбан
  из поля» lists the BO's dropdowns, next to «Диаграмма Ганта» its `PERIOD` fields; picking one ticks the box
  too. The grey number right of a ticked view is its tab order = the order in which the boxes were ticked;
  unticking renumbers the rest — re-tick in the wanted order to reorder. A row is shown only when the BO allows
  that view: «Канбан» with a dropdown, «Карта» with `isMapEnabled`, «Группировка» with `isGroupingEnabled`,
  «Календарь» with `isCalendarEnabled` (a new BO has it on; the box does not check for a `FULL_DATE`), Гант with
  a `PERIOD` / `PERIOD_TIME` field. The kanban still needs the BO's card template (§7).
- **«Отображать кол-во новых записей»** → `save-menu-item-need-count`; unticking **«Отображать в моб.
  приложении»** → `save-menu-item-need-hide-in-mob-app {needHideInMobApp:true}`.
- **«Изменить код»** → popover «Изменение кода пункта меню» with an EMPTY input (the current code is not
  shown); each pause in typing runs `verify-menu-item-code`, a taken code shows ⚠ and greys СОХРАНИТЬ →
  СОХРАНИТЬ = `change-menu-item-code`.
- **«Переименовать»** → popover «Изменение названия» → СОХРАНИТЬ = `save-menu-item-display-name`.
- **«Изменить иконку»** → an icon grid under a strip of tabs; no search box, no name on hover; one click =
  `save-menu-item-icon-name`, the picker stays open. Find the name in «Menu icon catalogue» below, the tab
  first.
- **«Права доступа»** → ONE tab «Просмотр»: «Операция доступны ВСЕМ ◯ ВЫБОРОЧНО» → «Выберите» → a FLAT
  chooser of persons and groups with search (no Автор / Участники / Из поля tree as on a BO) → chips →
  СОХРАНИТЬ = `save-access-group` + `save-menu-item-chosen-access-right`. The lock in the editor turns orange
  when the item is selective. Semantics: «Menu-item rights» below.
- **«Фильтр»** → popover «Фильтр:» → funnel-plus → the BO's fields, system ones included → pick one → its
  «Выберите» → the value (a dropdown: radio list of the options) → a chip; more funnel-plus = more AND
  conditions → СОХРАНИТЬ = one `bracket-filter/save`. The red funnel-x (shown when a condition exists) clears
  the conditions in the popover only; СОХРАНИТЬ then stores `brackets: []`. Trap: ОТМЕНИТЬ sends nothing,
  yet «Фильтр» reopened from the same editor still shows the unsaved state — close the item editor and reopen
  it to see what is saved.
- **«Разгруппировать»** → «Подтверждение / Вы разгруппировываете группу» → ДА →
  `take-out-all-of-menu-item-group`.
- **«Удалить»** → «Удаление пункта меню / Вы уверены, что хотите удалить данный раздел из главного меню?» →
  ДА → `delete-menu-item`; on a group it deletes the items inside too.
- **Label width** `[C]`: the expanded sidebar cuts a label wider than its box with «…» — 128 px on a root item,
  112 px on a GROUP (its arrow), 131 px on an item inside a group; 13 px «PT Root UI» medium, ≈ 6.7 px a lowercase
  Cyrillic letter, ≈ 7.8 px a capital. So about 18 characters read whole on an item, 15 on a group, fewer in
  capitals. The same for an admin and a user (the admin's ⋮ does not narrow it). The collapsed sidebar shows icons
  only.
- **What a user sees**: a click on the item → `/business-objects/viewing-single/bo/<menuItemId>/list-view?…`;
  the views are a dropdown at the top right of the registry (Список / Канбан / Диаграмма Ганта / Календарь, in
  tab order). Popovers do not close on Escape — a click on an empty page area closes the top one.

### Menu icon catalogue `[C]`

Every value `iconName` may take besides the defaults (GROUP `bo-g-draggable`, BO `man-with-company`,
dictionary `bo-d-draggable` — no prefix). The same list serves both routes: `save-menu-item-icon-name`
/ `create-menu-item` here, and a `MenuItemStructDto` line in an archive (R6, §5).

- **The server checks nothing** `[C]`: `create-menu-item`, `save-menu-item-icon-name` and an archive
  import store any name verbatim — a name with a space, a made-up name — and the dry run stays clean and applies (`APPLIED`).
  A wrong name shows up only in the sidebar — an EMPTY place instead of an
  icon. So copy every name from the list below; when the user describes an icon by meaning («домик»,
  «деньги»), take the closest name and say which one you took.
- **How the frontend draws a name**: `<namespace>:<name>` is fetched as
  `/assets/icons/<namespace>/<name>.svg` (a name with a space is URL-encoded
  and drawn). So «valid» = «the file exists»: all 1153 names below answer HTTP 200, a made-up one 404.
  Two namespaces, both used by the stand's own items (`phosphor:house`, `menu-item:022-presentation`).
- Plausible Phosphor names that are NOT on the stand (404): `seal-check`, `ranking`, `toolbox`, `gavel`
  — never compose a name from memory of the Phosphor set.
- Where the list comes from: the picker «Изменить иконку» is the component `app-phosphor-icon-chooser`
  in lazy chunk `956.<hash>.js` — 18 arrays, one per tab. `tools/menu-icons.bun.ts --stand https://<stand>
  --check --md` re-reads it from a stand, HEADs every file and prints this list again; a new build may
  change it. «tab N (head icon X)» = the picker's N-th tab from the left and the picture on its header —
  only for finding an icon in the UI. Names in «» contain a space that is part of the name.

`phosphor:` —
- tab 1 (head icon `recycle`, 111): arrow-arc-left arrow-arc-right arrow-bend-double-up-left arrow-bend-double-up-right arrow-bend-down-left arrow-bend-down-right arrow-bend-left-down arrow-bend-left-up arrow-bend-right-down arrow-bend-right-up arrow-bend-up-left arrow-bend-up-right arrow-circle-down arrow-circle-down-left arrow-circle-down-right arrow-circle-left arrow-circle-right arrow-circle-up arrow-circle-up-left arrow-circle-up-right arrow-clockwise arrow-counter-clockwise arrow-down arrow-down-left arrow-down-right arrow-elbow-down-left arrow-elbow-down-right arrow-elbow-left arrow-elbow-left-down arrow-elbow-left-up arrow-elbow-right arrow-elbow-right-down arrow-elbow-right-up arrow-elbow-up-left arrow-elbow-up-right arrow-fat-down arrow-fat-left arrow-fat-line-down arrow-fat-line-left arrow-fat-line-right arrow-fat-line-up arrow-fat-lines-down arrow-fat-lines-left arrow-fat-lines-right arrow-fat-lines-up arrow-fat-right arrow-fat-up arrow-left arrow-line-down arrow-line-down-left arrow-line-down-right arrow-line-left arrow-line-right arrow-line-up arrow-line-up-left arrow-line-up-right arrow-right arrow-square-down arrow-square-down-left arrow-square-down-right arrow-square-in arrow-square-left arrow-square-out arrow-square-right arrow-square-up arrow-square-up-left arrow-square-up-right arrow-u-down-left arrow-u-down-right arrow-u-left-down arrow-u-left-up arrow-u-right-down arrow-u-right-up arrow-u-up-left arrow-u-up-right arrow-up arrow-up-left arrow-up-right arrows-clockwise arrows-counter-clockwise arrows-down-up arrows-horizontal arrows-in arrows-in-cardinal arrows-in-line-horizontal arrows-in-line-vertical arrows-in-simple arrows-left-right arrows-out arrows-out-cardinal arrows-out-line-horizontal arrows-out-line-vertical arrows-out-simple arrows-vertical caret-circle-double-down caret-circle-double-left caret-circle-double-right caret-circle-double-up caret-circle-down caret-circle-left caret-circle-right caret-circle-up caret-double-down caret-double-left caret-double-right caret-double-up caret-down caret-left caret-right caret-up recycle
- tab 2 (head icon `radio`, 54): address-book asterisk asterisk-simple at broadcast chat chat-centered chat-centered-dots chat-centered-text chat-circle chat-circle-dots chat-circle-text chat-dots chat-teardrop chat-teardrop-dots chat-teardrop-text chat-text chats chats-circle chats-teardrop envelope envelope-open envelope-simple envelope-simple-open export hash hash-straight megaphone megaphone-simple paper-plane paper-plane-right paper-plane-tilt peace phone phone-call phone-disconnect phone-incoming phone-outgoing phone-slash phone-x quotes radio rss rss-simple share share-network star star-half sticker thumbs-down thumbs-up translate voicemail yin-yang
- tab 3 (head icon `game-controller`, 42): alien baseball basketball club confetti crown crown-simple diamond dice-five dice-four dice-one dice-six dice-three dice-two finn-the-human flying-saucer football game-controller ghost heart heart-break heart-straight heart-straight-break horse mask-happy mask-sad medal parachute pinwheel poker-chip puzzle-piece scroll skull soccer-ball spade spiral strategy sword target tennis-ball trophy volleyball
- tab 4 (head icon `microphone-stage`, 86): airplay aperture article article-medium article-ny-times camera camera-rotate camera-slash closed-captioning copyleft copyright corners-in corners-out disc ear ear-slash eject eject-simple equalizer faders faders-horizontal fast-forward fast-forward-circle film-script film-slate film-strip frame-corners gif headphones headset image image-square microphone microphone-slash microphone-stage music-note music-note-simple music-notes music-notes-plus music-notes-simple newspaper newspaper-clipping pause pause-circle piano-keys picture-in-picture play play-circle playlist queue record repeat repeat-once rewind rewind-circle screencast shuffle shuffle-angular shuffle-simple skip-back skip-back-circle skip-forward skip-forward-circle sliders sliders-horizontal speaker-high speaker-low speaker-none speaker-simple-high speaker-simple-low speaker-simple-none speaker-simple-slash speaker-simple-x speaker-slash speaker-x stop stop-circle television television-simple video-camera video-camera-slash wave-sawtooth wave-sine wave-square wave-triangle webcam
- tab 5 (head icon `lock-key`, 35): circle-wavy circle-wavy-check circle-wavy-question circle-wavy-warning detective fingerprint fingerprint-simple info key keyhole lock lock-key lock-key-open lock-laminated lock-laminated-open lock-open lock-simple lock-simple-open password prohibit prohibit-inset question shield shield-check shield-checkered shield-chevron shield-plus shield-slash shield-star shield-warning vault wall warning warning-circle warning-octagon
- tab 6 (head icon `google-chrome-logo`, 48): android-logo angular-logo app-store-logo apple-logo apple-podcasts-logo behance-logo codepen-logo codesandbox-logo discord-logo dribbble-logo facebook-logo figma-logo framer-logo github-logo gitlab-logo gitlab-logo-simple google-chrome-logo google-logo google-photos-logo google-play-logo google-podcasts-logo instagram-logo linkedin-logo linux-logo medium-logo messenger-logo microsoft-excel-logo microsoft-powerpoint-logo microsoft-teams-logo microsoft-word-logo ny-times-logo phosphor-logo pinterest-logo reddit-logo sketch-logo slack-logo snapchat-logo spotify-logo square-logo stack-overflow-logo stripe-logo telegram-logo tiktok-logo twitch-logo twitter-logo whatsapp-logo windows-logo youtube-logo
- tab 7 (head icon `palette`, 88): align-bottom align-bottom-simple align-center-horizontal align-center-horizontal-simple align-center-vertical align-center-vertical-simple align-left align-left-simple align-right align-right-simple align-top align-top-simple bezier-curve bounding-box circle circle-dashed circle-half circle-half-tilt circle-notch circles-four circles-three circles-three-plus columns crop cube cylinder diamonds-four drop-half drop-half-bottom eraser eye eye-closed eye-slash eyedropper eyedropper-sample flow-arrow gradient grid-four hexagon highlighter-circle intersect layout line-segment line-segments magic-wand marker-circle octagon paint-brush paint-brush-broad paint-brush-household paint-bucket paint-roller palette pen pen-nib pen-nib-straight pencil pencil-circle pencil-line pencil-simple pencil-simple-line perspective placeholder polygon rectangle rows ruler scissors scribble-loop selection selection-all selection-background selection-foreground selection-inverse selection-plus selection-slash sidebar sidebar-simple square square-half square-half-bottom squares-four stack stack-simple stamp swatches triangle vignette
- tab 8 (head icon `heartbeat`, 18): activity bandaids barbell bed brain face-mask first-aid first-aid-kit flask hand-soap heartbeat lifebuoy pill prescription syringe test-tube toilet toilet-paper
- tab 9 (head icon `paperclip`, 115): archive archive-box archive-tray briefcase briefcase-metal cards clipboard clipboard-text copy copy-simple cursor-text file file-arrow-down file-arrow-up file-audio file-cloud file-code file-css file-csv file-doc file-dotted file-html file-image file-jpg file-js file-jsx file-lock file-minus file-pdf file-plus file-png file-ppt file-rs file-search file-text file-ts file-tsx file-video file-vue file-x file-xls file-zip files floppy-disk floppy-disk-back folder folder-dotted folder-lock folder-minus folder-notch folder-notch-minus folder-notch-open folder-notch-plus folder-open folder-plus folder-simple folder-simple-dotted folder-simple-lock folder-simple-minus folder-simple-plus folder-simple-star folder-simple-user folder-star folder-user folders funnel funnel-simple kanban list list-bullets list-checks list-dashes list-numbers list-plus note note-blank note-pencil notebook notepad paperclip paperclip-horizontal presentation presentation-chart printer projector-screen projector-screen-chart push-pin push-pin-simple push-pin-simple-slash push-pin-slash sort-ascending sort-descending text-aa text-align-center text-align-justify text-align-left text-align-right text-bolder text-h text-h-five text-h-four text-h-one text-h-six text-h-three text-h-two text-indent text-italic text-outdent text-strikethrough text-t text-underline textbox trash trash-simple tray
- tab 10 (head icon `desktop-tower`, 119): app-window backspace battery-charging battery-charging-vertical battery-empty battery-full battery-high battery-low battery-medium battery-plus battery-warning battery-warning-vertical bell bell-ringing bell-simple bell-simple-ringing bell-simple-slash bell-simple-z bell-slash bell-z bluetooth bluetooth-connected bluetooth-slash bluetooth-x browser browsers cell-signal-full cell-signal-high cell-signal-low cell-signal-medium cell-signal-none cell-signal-slash cell-signal-x check check-circle check-square check-square-offset checks cloud-arrow-down cloud-arrow-up cloud-check cloud-slash command computer-tower cursor desktop desktop-tower device-mobile device-mobile-camera device-mobile-speaker device-tablet device-tablet-camera device-tablet-speaker dots-nine dots-six dots-six-vertical dots-three dots-three-circle dots-three-circle-vertical dots-three-outline dots-three-outline-vertical dots-three-vertical download download-simple flashlight gauge gear gear-six hard-drive hard-drives key-return keyboard laptop lightbulb lightbulb-filament lightning lightning-slash link link-break link-simple link-simple-break link-simple-horizontal link-simple-horizontal-break magnifying-glass magnifying-glass-minus magnifying-glass-plus monitor monitor-play mouse mouse-simple notification nut option plug plugs plugs-connected power qr-code radio-button scan sign-in sign-out sim-card spinner spinner-gap swap tabs toggle-left toggle-right upload upload-simple vibrate wifi-high wifi-low wifi-medium wifi-none wifi-slash wifi-x wrench
- tab 11 (head icon `currency-dollar`, 74): armchair backpack bag bag-simple balloon barcode bathtub beer-bottle binoculars brandy buildings cake cardholder coat-hanger coffee coin coin-vertical coins cookie cooking-pot credit-card currency-btc currency-circle-dollar currency-cny currency-dollar currency-dollar-simple currency-eth currency-eur currency-gbp currency-inr currency-jpy currency-krw currency-kzt currency-ngn currency-rub egg egg-crack eyeglasses factory fork-knife gift hamburger handbag handbag-simple knife ladder ladder-simple lamp martini money needle package pizza popcorn receipt rug scales shopping-bag shopping-bag-open shopping-cart shopping-cart-simple shower storefront sunglasses t-shirt tag tag-chevron tag-simple ticket tote tote-simple trademark-registered wallet wine
- tab 12 (head icon `code`, 23): brackets-angle brackets-curly brackets-round brackets-square bug bug-beetle bug-droid code code-simple cpu database git-branch git-commit git-diff git-fork git-merge git-pull-request magnet magnet-straight robot terminal terminal-window tree-structure
- tab 13 (head icon `map-pin-line`, 50): airplane airplane-in-flight airplane-landing airplane-takeoff airplane-tilt anchor anchor-simple barricade bicycle boat bus car car-simple compass crosshair crosshair-simple door flag flag-banner flag-checkered gas-pump globe globe-hemisphere-east globe-hemisphere-west globe-simple globe-stand headlights house house-line house-simple jeep map-pin map-pin-line map-trifold navigation-arrow path police-car rocket rocket-launch signpost suitcase suitcase-simple taxi traffic-cone traffic-sign traffic-signal train train-regional train-simple truck
- tab 14 (head icon `person`, 47): baby gender-female gender-intersex gender-male gender-neuter gender-nonbinary gender-transgender hand hand-eye hand-fist hand-grabbing hand-palm hand-pointing hand-waving hands-clapping handshake identification-badge identification-card person person-simple person-simple-run person-simple-walk smiley smiley-blank smiley-meh smiley-nervous smiley-sad smiley-sticker smiley-wink smiley-x-eyes user user-circle user-circle-gear user-circle-minus user-circle-plus user-focus user-gear user-list user-minus user-plus user-rectangle user-square user-switch users users-four users-three wheelchair
- tab 15 (head icon `alarm`, 20): alarm calendar calendar-blank calendar-check calendar-plus calendar-x clock clock-afternoon clock-clockwise clock-counter-clockwise hourglass hourglass-high hourglass-low hourglass-medium hourglass-simple hourglass-simple-high hourglass-simple-low hourglass-simple-medium timer watch
- tab 16 (head icon `graduation-cap`, 14): book book-bookmark book-open bookmark bookmark-simple bookmarks bookmarks-simple books chalkboard chalkboard-simple chalkboard-teacher exam graduation-cap student
- tab 17 (head icon `calculator`, 57): bank calculator chart-bar chart-bar-horizontal chart-line chart-line-up chart-pie chart-pie-slice divide equals function graph infinity math-operations minus minus-circle number-circle-eight number-circle-five number-circle-four number-circle-nine number-circle-one number-circle-seven number-circle-six number-circle-three number-circle-two number-circle-zero number-eight number-five number-four number-nine number-one number-seven number-six number-square-eight number-square-five number-square-four number-square-nine number-square-one number-square-seven number-square-six number-square-three number-square-two number-square-zero number-three number-two number-zero percent plus plus-circle plus-minus radical table trend-down trend-up x x-circle x-square
- tab 18 (head icon `bird`, 46): atom bird butterfly cactus campfire cat cloud cloud-fog cloud-lightning cloud-moon cloud-rain cloud-snow cloud-sun dog drop fire fire-simple fish fish-simple flame flower flower-lotus leaf moon moon-stars mountains paw-print planet rainbow rainbow-cloud snowflake sparkle star-four sun sun-dim sun-horizon thermometer thermometer-cold thermometer-hot thermometer-simple tree tree-evergreen umbrella umbrella-simple waves wind
- not in any tab, file exists: pause-slash

`menu-item:` —
- tab 11 (head icon `currency-dollar`, 105): 001-dollar 001-notebook 002-credit-card «002-price tag» 003-auction 003-banknote 004-calculator «004-speech bubble» «005-asset management» 005-diamond «006-bar graph» 006-dollar-symbol 007-coin 007-euro 008-bank 008-bitcoin 009-worker 009-yen 010-partners 010-pound 011-piggy-bank «011-return of investment» 012-balance 012-money-bag 013-balance 013-recruitment 014-atm «014-income statement» 015-percent 015-startup 016-presentation 016-wallet 017-money-exchange 017-salary 018-briefcase «018-credit card» 019-briefcase 019-search 020-contract 020-idea 021-badges «021-pie chart» 022-growth 022-presentation 023-money 023-profits 024-oil 024-smartphone 025-building 025-profit 026-moneybox 026-notes 027-finance 027-safebox 028-gold-ingots 028-success 029-euro 029-vision 030-credit-card-1 030-exchange «031-id card» 031-target 032-manager 032-planning 033-clipboard 033-pyramid-chart 034-envelope «034-flow chart» 035-employee 035-pie-chart 036-bank 036-calculator 037-light-bulb 037-target 038-check 038-deadline «039-digital currency» 039-income «040-hierarchical structure» 040-point-of-service «041-bar graph» 041-currency 042-funnel 042-wallet 043-ipo 043-smartphone 044-analytics 044-certificate 045-businessman 045-ruby «046-atm machine» 046-umbrella 047-abacus 047-contract «048-chinese yuan» «049-gold bar» 049-key 050-security 050-tax clipboard office-building planning task to-do-list to-do

### Menu-item rights

- **Correct API** `[C]`: `v2/menu-item/load-access-group` params `{menuItemId}`;
  `v2/menu-item/save-access-group` params `{menuItemId}`, body = the access group itself (same shape as BO
  rights: groups through `view.orgUnitToAdd` / `orgUnitToDelete`, `accessForAll:false`); then
  `save-menu-item-chosen-access-right` params `{menuItemId, chosenAccessRight:true}` (the UI sends it after
  saving). Only `view` matters for navigation.
- **WRONG** (fails with `NoBoWithId` for menu items): `v2/business-objects/load|save-business-menu-access-group`.
- **They travel in an archive** `[C]`: the item's `MenuItemStructDto` gets `chosenAccessRight:true`
  + `accessGroup` (the `AccessStructDto` action shape, `orgUnitIds:["G-<id>"]`)
  (`MYBPM-IMPORTS.md` §0.5d, §0.15, §5e). The calendar and timeline views of
  `boPages` travel too — the timeline as `timelineFieldCode` (a `PERIOD` field's code) — `[C]`;
  set them over the API with `save-menu-item-bo-pages` params `{menuItemId}`, body = the whole `boPages`
  (`timelineFieldId` = a field of `v2/timeline/load-fields {boId}` — the BO's `PERIOD`/`PERIOD_TIME` fields).
- **No cascade; each item is filtered by its own `view`** `[C]` (a non-admin user's `load-nav-items`, the
  call the sidebar makes): a GROUP closed to them («ВЫБОРОЧНО», nobody) disappears from the root, but
  `load-nav-items {parentId:<that group>}` still returns its open children — they are only unreachable in
  the sidebar. With the group open and one child closed, only the other child comes back; that child
  reappears once the user is put into its `view.orgUnitToAdd` (a PERSON unit works as well as a group).
- **Menu rights and BO rights are independent** `[C]`: an item open to the user stays in their sidebar while
  the BO's own `view` shows them nothing — the registry then opens empty. Hide a screen with the menu
  rights, protect the records with the BO rights (§3).

### Record filters (bracket filters)

- `load-bracket-filter {menuItemId}` (POST — a GET answers 405) **creates** the item's filter record if it is missing
  (`bracketFilterId` is null until then) and answers it whole: `{id, companyId, boId, fieldId:null, type:"MENU_ITEM",
  actual, brackets}` `[C]` → then `v2/bracket-filter/save` body `{id:<filter id>, boId, brackets:[root]}` → `null`
  `[C]`. `brackets: []` clears the conditions — the item lists every record again `[C]`.
- **The CLIENT applies the filter** `[C]`: opening the item, the registry and the kanban read
  `load-bracket-filter` and send its brackets in their own calls (`load-bo-instance-bracket-table`,
  `load-bracket-kanban-cards`) — the server is not told the item. Anyone calling the API without those
  brackets gets every record the BO rights allow.
- **An archive can carry the filter instead** `[C]`: a menu line's `bracketFilter.brackets` (maps keyed by
  8-char ids, `fieldCode` instead of `fieldId`) imports whole — `MYBPM-IMPORTS.md` §5e; a dictionary
  dropdown entry there takes `value` = the row's `code`, no `businessObjectId` `[C]`. One BO may have several
  items, one per user job (a list of all, «Мои …», «… в работе»), each with its own filter.
- A bracket: `{id, parentId, parentTreeIds, connectionType, notType: DEFAULT|NOT, dynamicFilters,
  nativeFilters, brackets}`.
- **Semantics** `[C]`: filters inside ONE bracket are AND-ed; a bracket's own
  filters are **IGNORED if it has sub-brackets**; siblings combine by the EARLIER sibling's
  `connectionType` — so put the OR on the first sibling.
- A dynamic filter: `{id (8 chars), fieldId, label, type, value, options:[], businessFields:[], businessObjectId:null,
  chipsMode:false, numberFrom:0, numberTo:0, selectedBois:[], boiIds:[], isCurrentUser:false, isEmptyValue:false,
  fromFields:[]}`. By type `[C]`:
  - a user field (`BO` → Person) «текущий пользователь»: `type:"BO"`, `businessObjectId` = the company's
    `personBoId`, `isCurrentUser:true`, `businessFields` = REFS of the Person Фамилия / Имя fields
    `{fieldId, orderIndex, label, toShow:true, type}` — bare field ids answer HTTP 400 «Failed to read request»;
  - a composite (`CO`) over «Пользователи» «текущий пользователь» `[C]`: the same item with `type:"CO"` — `businessObjectId` = the
    `personBoId` (NOT the composite id: with it the condition is ignored and every record matches), `isCurrentUser:true`, the
    Person `businessFields`; it matches the records whose element is the viewer;
  - a LOCAL dropdown (`DROPDOWN_SINGLE`, options on the field): `value` = the option's ID — its code matches nothing;
  - a DICTIONARY dropdown: `businessObjectId` = the dictionary BO, `value` = the option CODE (from
    `load-dictionary-bo-field-options {boId}`);
  - `CHECKBOX`: `value` `"true"` / `"false"`; `INPUT_TEXT`: `value` = the exact text;
  - the records the viewer created: `nativeFilters: [{type:"CREATED_BY", isCurrentUser:true}]`;
  - other types: the value shape is not known `[U]`.
- **«Пусто» does not filter** `[C]`: `isEmptyValue:true` is IGNORED by `load-bo-instance-bracket-table` —
  every record matches (BO, INPUT_TEXT, DROPDOWN alike), and its NOT matches none. Whether a SAVED filter honours
  it `[U]`. A `notType:"NOT"` bracket and an OR between sibling brackets work `[C]`.
- **Test a filter without saving it**: `v2/business-object-instance/load-bo-instance-bracket-table` body
  `{boId, dynamicFilters:[], nativeFilters:[], search:"", paging, ordering:null, state:"ALL", brackets}`
  → read `totalHits`.


// What an import does to rights, tabs and fields without a word (MYBPM-UI-API.md §5, MYBPM-IMPORTS.md §8) and the modes import_apply takes for it:
// the rows of the task test-import-modes, which test-mcp runs too. Each part has a mock stand of its own (a package of rights reaches every right its
// holders have in the company) and carries its state on, so the order inside a part matters.
import { type Check, refused, type Step } from "./mcp-steps.ts";

// ── the archives ──
const C = "kz.greetgo.mybpm.reg.structure.model.";
const GROUP = "G-GROUP00000000001", AUDIT = "G-GROUP00000000002", ADMIN = "P-PERSON0000000001"; // «Менеджеры», «Аудит» and Mock Admin of the mock
/** An action closed to everyone but these units (and the author). */
const only = (ids: string[], author = false) => ({ denyAll: true, participants: false, authorsField: { content: false, author }, fromFields: {}, orgUnitIds: ids });
const viewOf = (...ids: string[]) => ({ denyAll: true, view: only(ids) });
const field = (code: string, rus: string, type = "INPUT_TEXT", more = {}) => ({ [code]: { code, type, label: { rus }, ...more } });
const onTab = (tabGroupCode: string, tabCode: string) => ({ tabCodePath: { tabGroupCode, tabCode } });
const boLine = (code: string, rus: string, dynamicFields: object, nativeFields = {}) => ({ "@class": `${C}dto.BoStructDto`, code, category: "BO", name: { rus }, dynamicFields, nativeFields });
const rightsLine = (boCode: string, boName: string, actions: object, fieldAccessStructMap = {}) =>
  ({ "@class": `${C}access.AccessStructDto`, boCode, boName, boCategory: "BO", boAccessStruct: { denyAll: true, ...actions }, fieldAccessStructMap });
const unitLine = (key: string, name: string, sources = [{ sourceType: "ACCESS_RIGHTS" }]) => ({ "@class": `${C}dto.ExportStructInstanceDto`, sources, fieldMap: { name: { storedValue: name } },
  boCode: key[0] === "P" ? "Person" : "PersonGroup", compositeId: `${key[0] === "P" ? "PERSONBO00000001" : "GROUPBO000000001"}-${key.slice(2)}` });
const menuLine = (more = {}) => ({ "@class": `${C}dto.MenuItemStructDto`, menuItemCode: "imp_menu", menuItemName: "Импорт меню", menuItemType: "BO", boCode: "imp_rights", iconName: "phosphor:folder", orderIndex: 110000, ...more });
const packageLine = (n: number, boCode: string, boName: string, accessType: string, holderType: "GROUP" | "PERSON", holder: string) => ({ "@class": `${C}access.HolderAccessSliceDto`, rowId: `PACKAGEROW00000${n}`,
  placeKind: "BO", boCode, boName, placeLabel: boName, accessType, holderType, holderKeyKind: holderType === "PERSON" ? "EMAIL" : "NAME", holderKey: holder, holderLabel: holder });

const TITLE = field("title", "Название");
const RIGHTS_BO = boLine("imp_rights", "Импорт прав", { ...TITLE, ...field("sum", "Сумма", "INPUT_NUMBER"), ...field("kind", "Вид", "DROPDOWN_SINGLE"),
  ...field("tabs", "tabs", "TAB_GROUP", { fieldTabs: { tab_main: { code: "tab_main", label: { rus: "Основное" }, isDefault: true }, tab_system: { code: "tab_system", label: { rus: "Системные" } } } }),
  ...field("note", "Заметка", "TEXTAREA", onTab("tabs", "tab_main")) }, { CREATED_AT: { label: { rus: "Создано" } } });
const OTHER_BO = boLine("imp_other", "Импорт другой", TITLE);
/** The full rights line of imp_rights; `unit` = who sees the system field and the main tab. */
const rightsFull = (unit = GROUP) => rightsLine("imp_rights", "Импорт прав", { view: only([GROUP, ADMIN], true), edit: only([GROUP]) }, { sum: { accessGroupStruct: viewOf(GROUP) },
  CREATED_AT: { accessGroupStruct: viewOf(unit) }, tabs: { tabAccessStructMap: { tab_main: viewOf(unit), tab_system: viewOf() } } });
const NEW = [RIGHTS_BO, rightsFull(), OTHER_BO, rightsLine("imp_other", "Импорт другой", { view: only([GROUP]) })];
const GROUP_LINE = unitLine(GROUP, "Менеджеры"), ADMIN_LINE = unitLine(ADMIN, "Mock Admin"), AUDIT_LINE = unitLine(AUDIT, "Аудит");

// ── the rows ──
const same = (got: string[] | undefined, ...want: string[]) => JSON.stringify([...(got ?? [])].sort()) === JSON.stringify(want.sort());
/** The lists over all BOs of an import: a place of a BO carries its code, here mostly imp_rights. */
const inBo = (texts: string[]) => texts.map((t) => (/^(MENU ·|\w+: )/.test(t) ? t : `imp_rights: ${t}`));
const putBack = (r: any, ...want: string[]) => same(r.rulesPutBack, ...inBo(want));
const opens = (r: any, ...want: string[]) => same(r.opened, ...inBo(want));
const importId = "@import_analyze.importId";
const analyzed = (name: string, ok: Check = () => true, more: object = { skipLint: true }): Step => ["import_analyze", { name, ...more }, (r) => r.status === "ANALYZED" && ok(r)];
/** The lines as the archive `name`, analysed. They hold no group line and no ids, so the form lint is skipped. */
const uploaded = (name: string, lines: object[], ok?: Check, more?: object): Step[] =>
  [["archive_put", { name, part: 1, last: true, lines: lines.map((l) => JSON.stringify(l)).join("\n") }, (r) => r.lines === lines.length], analyzed(name, ok, more)];
const applied = (modes: object, ok: Check = () => true): Step => ["import_apply", { importId, description: "mcp modes", ...modes }, (r) => r.status === "APPLIED" && ok(r)];
const refuses = (modes: object, ...names: RegExp[]): Step => ["import_apply", { importId, description: "mcp modes", ...modes }, refused(...names)];
const rolledBack = (ok: Check = () => true, more = {}): Step => ["import_rollback", { importId, confirm: true, ...more }, (r) => r.log.status === "ROLLED_BACK" && ok(r)];
/** The action `action` of a place reads exactly `want`. */
/** A right without its mark of a default (tools/script-overrides.ts). */
const plain = (right: any) => right?.default ?? right;
const reads = (at: object, want: unknown, action = "view"): Step => ["rights_read", { ...("menu" in at ? {} : { code: "imp_rights" }), ...at }, (r) => Bun.deepEquals(plain(r.rights[action]), want)];
const saves = (at: object, set: object, ok: Check = () => true): Step => ["rights_save", { ...("menu" in at ? {} : { code: "imp_rights" }), ...at, set }, (r) => !r.mismatch?.length && ok(r)];
/** The fields of imp_rights are exactly these. */
const fields = (...codes: string[]): Step => ["bo_read", { code: "imp_rights", raw: true }, (r) => same(r.formFields.map((f: any) => f.code ?? f.nativeFieldType), ...codes)];

const MANAGERS = { groups: ["Менеджеры"] }, WITH_ADMIN = { ...MANAGERS, persons: ["Mock Admin"] }, FINAL = " (a rollback does not give it back)";
const CREATED = "FIELD · Создано · view · Менеджеры", MAIN = "TAB · Основное · view · Менеджеры", SYSTEM = "TAB · Системные · view · nobody";
const TABS_UNDONE = ["imp_rights: TAB · Системные · view · nobody", "imp_rights: TAB · Основное · view · Аудит", "imp_rights: FIELD · Создано · view · Аудит"];
const groupLeft: Check = (r) => r.notUndone?.length === 1 && /^imp_rights: the TAB_GROUP tabs_no that fieldTabs CREATE made stays on the form - bo_fields_save \{"code":"imp_rights","delete":\["FLD\w+"\]\} takes it off$/.test(r.notUndone[0]);
const LOSERS = [`BO · Импорт прав · view · Mock Admin${FINAL}`, "BO · Импорт прав · view · author"];
const NARROW = [rightsLine("imp_rights", "Импорт прав", { view: only([GROUP]), edit: only([GROUP]) }), GROUP_LINE];
const CONFLICT = [rightsLine("imp_other", "Импорт другой", { view: only(["G-GARCHIVE00000002"]) }), unitLine("G-GARCHIVE00000002", "Продавцы")];
const PACKAGE = [packageLine(1, "imp_rights", "Импорт прав", "view", "GROUP", "Менеджеры"), packageLine(2, "imp_rights", "Импорт прав", "view", "PERSON", "admin@mock"),
  packageLine(3, "imp_rights", "Импорт прав", "edit", "PERSON", "admin@mock"), packageLine(4, "imp_rights", "Импорт прав", "view", "GROUP", "Нет такой"), packageLine(5, "imp_nowhere", "Нет такого", "view", "GROUP", "Менеджеры")];
/** The menu item imp_menu: a place of the row helpers, the text of its rule, its line with the view of «Аудит», the note that names who sees it after a rollback. */
const MENU = { menu: "imp_menu" }, MENU_VIEW = "MENU · Импорт меню · view · ", TO_AUDIT = menuLine({ chosenAccessRight: true, accessGroup: viewOf(AUDIT) });
const wipes = (...who: string[]): Check => (r) => same(r.rights["menu:imp_menu"].wiped, ...who.map((w) => MENU_VIEW + w));
const closedNow = (r: any, who: string) => r.notes?.length === 1 && r.notes[0].startsWith(`menu items closed now: ${MENU_VIEW}${who}. A viewer the import itself had taken off`);
/** The menu item imp_menu over imp_rights, a kanban by its dropdown. */
const menuItem: Step[] = [["menu_save", { create: [{ name: "Импорт меню", bo: "imp_rights", icon: "folder", views: { list: true, kanban: "kind" } }] }, (r) => r.items.length === 1],
  ["menu_save", { change: [{ item: "Импорт меню", code: "imp_menu" }] }, (r) => r.items[0].code === "imp_menu"]];

/** Both BOs with their closed rules, as every part but the first starts. */
const made: Step[] = [...uploaded("new", [...NEW, GROUP_LINE, ADMIN_LINE]), applied({})];

const rightsLines: Step[] = [
  // a new BO only adds; the rule of its system field does not come with the archive and is written after the apply
  ...uploaded("new", [...NEW, GROUP_LINE, ADMIN_LINE], ({ rights: { imp_rights: x, imp_other: y } }) =>
    same(x.adds, "BO · Импорт прав · view · Менеджеры, Mock Admin, author", "BO · Импорт прав · edit · Менеджеры", "FIELD · Сумма · view · Менеджеры", CREATED, MAIN, SYSTEM) && same(x.wiped, CREATED) && !x.takes
    && same(y.adds, "BO · Импорт другой · view · Менеджеры") && !y.wiped && !y.takes),
  applied({}, (r) => putBack(r, CREATED) && !r.opened),
  reads({ field: "CREATED_AT" }, MANAGERS),
  // the same archive over the BO it made: nobody gains or loses, the system field still needs its rule back
  analyzed("new", ({ rights: { imp_rights: x } }) => !x.adds && !x.takes && same(x.wiped, CREATED)),
  applied({}, (r) => putBack(r, CREATED)),
  reads({ field: "CREATED_AT" }, MANAGERS), reads({ tab: "tab_main" }, MANAGERS), reads({}, { ...MANAGERS, persons: ["Mock Admin"], author: true }),
  // a right by a Person field of a BO the stand does not have yet: named by the field's code
  ...uploaded("from", [boLine("imp_from", "Импорт из поля", field("boss", "Начальник", "BO", { newId: "BOSSFIELD0000001" })), rightsLine("imp_from", "Импорт из поля", { view: { ...only([]), fromFields: { boss: { content: true } } } })],
    (r) => same(r.rights.imp_from.adds, "BO · Импорт из поля · view · from the field boss")),
  ["import_cancel", { importId, remove: true }, (r) => r.cancelled],
  // an archive without rights: nothing to say about a BO without tabs and system fields, and a mode has nothing to act on
  ...uploaded("other", [OTHER_BO], (r) => !("rights" in r)),
  applied({ rightsMode: "CREATE_ONLY" }, (r) => r.notes.length === 1 && /rightsMode had nothing to act on/.test(r.notes[0])),
  reads({ code: "imp_other" }, MANAGERS),
  // a BO line alone opens the closed tabs and system fields it carries: named, and written back after the apply and after the rollback
  ...uploaded("bare", [RIGHTS_BO], ({ rights: { imp_rights: x } }) => same(x.wiped, MAIN, SYSTEM, CREATED) && !x.by && !x.takes),
  ["import_report", { importId }, (r) => same(r.rights.imp_rights.wiped, MAIN, SYSTEM, `${CREATED} (if the BO line carries the field)`)],
  applied({}, (r) => putBack(r, MAIN, SYSTEM, CREATED) && !r.notes),
  reads({ tab: "tab_main" }, MANAGERS), reads({ tab: "tab_system" }, "nobody"), reads({ field: "CREATED_AT" }, MANAGERS),
  rolledBack((r) => putBack(r, MAIN, SYSTEM, CREATED) && !r.notes && !r.notUndone),
  reads({ tab: "tab_main" }, MANAGERS), reads({ tab: "tab_system" }, "nobody"), reads({ field: "CREATED_AT" }, MANAGERS),
  // UPSERT = as in the archive: the tabs stay open and are named, the system field is closed again all the same
  analyzed("bare"),
  applied({ rightsMode: "UPSERT" }, (r) => opens(r, MAIN + FINAL, SYSTEM + FINAL) && putBack(r, CREATED)),
  reads({ tab: "tab_main" }, "all"), reads({ field: "CREATED_AT" }, MANAGERS),
  saves({ tab: "tab_main" }, { view: MANAGERS }, (r) => plain(r.was.view) === "all"), saves({ tab: "tab_system" }, { view: "nobody" }),

  // a rights line alone takes the view from a user and from the author: shown, refused without a mode; the stand has no mode for such a line but UPSERT
  ...uploaded("narrow", NARROW, (r) => same(r.rights.imp_rights.takes, ...LOSERS) && r.rights.imp_rights.by === "line" && !r.rights.imp_rights.wiped && /rights\.\*\.takes.*show the user/.test(r.next)),
  ["import_report", { importId }, (r) => same(r.rights.imp_rights.takes, ...LOSERS)],
  refuses({}, /rights would be taken away/, /imp_rights \(line\): .*Mock Admin \(a rollback does not give it back\).*author/),
  refuses({ rightsMode: "ALL" }, /"ALL" is no mode/),
  refuses({ rightsMode: { nope: "UPSERT" } }, /nope not among the rights of this import/),
  refuses({ rightsMode: "CREATE_ONLY" }, /no such mode for an ordinary rights line/, /Mock Admin.*author/),
  refuses({ rightsMode: { imp_rights: "IGNORE" } }, /no such mode for an ordinary rights line/),
  // a refusal changes nothing
  ["import_report", { importId }, (r) => r.status === "ANALYZED"], reads({}, { ...MANAGERS, persons: ["Mock Admin"], author: true }),
  saves({ field: "sum" }, { view: WITH_ADMIN }), saves({ field: "CREATED_AT" }, { view: WITH_ADMIN }),
  applied({ rightsMode: "UPSERT" }, (r) => same(r.rights.imp_rights.takes, ...LOSERS) && !r.opened && !r.rulesPutBack),
  reads({}, MANAGERS), reads({ field: "sum" }, WITH_ADMIN), saves({}, { edit: WITH_ADMIN }),
  // the rollback gives the right back to the author, not to the user without a unit line. It takes that user out of every other rule of the BO too -
  // of fields the rights line never named, of an action saved since the apply: written back
  rolledBack((r) => putBack(r, "FIELD · Сумма · view · Mock Admin", "FIELD · Создано · view · Mock Admin", "BO · Импорт прав · edit · Mock Admin") && !r.notes && !r.notUndone),
  reads({}, { ...MANAGERS, author: true }), reads({ field: "sum" }, WITH_ADMIN), reads({ field: "CREATED_AT" }, WITH_ADMIN), reads({}, WITH_ADMIN, "edit"),
  saves({ field: "sum" }, { view: MANAGERS }), saves({ field: "CREATED_AT" }, { view: MANAGERS }), saves({}, { edit: MANAGERS }),
  saves({}, { view: { ...MANAGERS, persons: ["admin@mock"], author: true } }, (r) => Bun.deepEquals(r.was, { view: { ...MANAGERS, author: true } })),

  // the view of a tab and of a system field goes to another group: no rollback gives it back, and it says so
  ...uploaded("moved", [RIGHTS_BO, rightsFull(AUDIT), GROUP_LINE, ADMIN_LINE, AUDIT_LINE], ({ rights: { imp_rights: x } }) => same(x.takes, CREATED + FINAL, MAIN + FINAL)
    && same(x.adds, "FIELD · Создано · view · Аудит", "TAB · Основное · view · Аудит") && same(x.wiped, "FIELD · Создано · view · Аудит")),
  refuses({}, /rights would be taken away/),
  applied({ rightsMode: "UPSERT" }, (r) => putBack(r, "FIELD · Создано · view · Аудит") && !r.opened),
  reads({ tab: "tab_main" }, { groups: ["Аудит"] }), reads({ field: "CREATED_AT" }, { groups: ["Аудит"] }),
  ["import_rollback", { importId }, (r) => r.preview.canRollback && same(r.notUndone, ...TABS_UNDONE)],
  rolledBack((r) => putBack(r, "FIELD · Создано · view · Аудит") && same(r.notUndone, ...TABS_UNDONE)),
  reads({ tab: "tab_main" }, { groups: ["Аудит"] }), reads({ field: "CREATED_AT" }, { groups: ["Аудит"] }),
  saves({ tab: "tab_main" }, { view: MANAGERS }, (r) => Bun.deepEquals(r.was, { view: { default: { groups: ["Аудит"] } } })), saves({ field: "CREATED_AT" }, { view: MANAGERS }),
  // the same rights line without the BO line: the rule of the system field comes and goes with the import, the rules of the tabs do nothing
  ...uploaded("alone", [rightsFull(AUDIT), GROUP_LINE, ADMIN_LINE, AUDIT_LINE], ({ rights: { imp_rights: x } }) => same(x.takes, CREATED) && !x.wiped
    && x.nothing.length === 2 && x.nothing.every((n: string) => /^TAB · tabs\/tab_\w+ · view - the archive has no BO line with the TAB_GROUP tabs/.test(n))),
  applied({ rightsMode: "UPSERT" }, (r) => !r.rulesPutBack && !r.opened),
  reads({ field: "CREATED_AT" }, { groups: ["Аудит"] }), reads({ tab: "tab_main" }, MANAGERS),
  rolledBack((r) => !r.rulesPutBack && !r.notUndone), reads({ field: "CREATED_AT" }, MANAGERS), reads({ tab: "tab_main" }, MANAGERS),
  // a rule that OPENS a tab does nothing either
  ...uploaded("alone-open", [rightsLine("imp_rights", "Импорт прав", { view: only([GROUP, ADMIN], true), edit: only([GROUP]) }, { tabs: { tabAccessStructMap: { tab_main: { denyAll: false, view: { ...only([]), denyAll: false } } } } }), GROUP_LINE, ADMIN_LINE],
    ({ rights: { imp_rights: x } }) => !x.takes && same(x.nothing, "TAB · tabs/tab_main · view - the archive has no BO line with the TAB_GROUP tabs, the stand ignores the rule")),
];

const packagesAndMenu: Step[] = [
  ...made,
  // a package of rights passes the lint without skipLint; it takes away every right its holders have and it does not list, on a BO it never names too
  ...uploaded("package", PACKAGE, ({ rights: { imp_rights: x, imp_other: y, imp_nowhere: z } }) => same(x.takes, "BO · Импорт прав · edit · Менеджеры", "FIELD · Сумма · view · Менеджеры", CREATED, MAIN)
      && same(x.adds, "BO · Импорт прав · edit · admin@mock") && same(x.nothing, "BO · Импорт прав · view · Нет такой - no such holder on this stand") && x.by === "package"
      && same(y.takes, "BO · Импорт другой · view · Менеджеры") && same(z.nothing, "BO · Нет такого · view · Менеджеры - no such BO, field, tab or report on this stand"), {}),
  refuses({}, /imp_rights \(package\): .*edit · Менеджеры/, /imp_other \(package\): BO · Импорт другой · view · Менеджеры/),
  refuses({ rightsMode: { imp_rights: "CREATE_ONLY" } }, /imp_other \(package\)/, /^(?!.*imp_rights \(package\))/s),
  applied({ rightsMode: "CREATE_ONLY" }, ({ rights: { imp_rights: x, imp_other: y } }) => !x.takes && !y.takes && same(x.adds, "BO · Импорт прав · edit · admin@mock")),
  reads({}, { ...MANAGERS, persons: ["Mock Admin"] }, "edit"), reads({ field: "sum" }, MANAGERS), reads({ code: "imp_other" }, MANAGERS),
  rolledBack(), reads({}, MANAGERS, "edit"),
  analyzed("package", undefined, {}),
  applied({ rightsMode: { imp_rights: "UPSERT", imp_other: "IGNORE" } }, ({ rights: { imp_rights: x, imp_other: y } }) => x.takes.length === 4 && !y.takes),
  reads({}, { persons: ["Mock Admin"] }, "edit"), reads({ field: "sum" }, "nobody"), reads({ tab: "tab_main" }, "nobody"), reads({ code: "imp_other" }, MANAGERS),
  rolledBack(), reads({}, MANAGERS, "edit"), reads({ field: "sum" }, MANAGERS), reads({ tab: "tab_main" }, MANAGERS), reads({ field: "CREATED_AT" }, MANAGERS),

  // ── a menu item: the chosenAccessRight of its line decides, and the analysis of the stand shows nothing of it (IMPORTS §5e) ──
  ...menuItem, saves(MENU, { view: MANAGERS }),
  // not true: the item opens, also with an accessGroup beside it; its former viewers are written back
  ...uploaded("menu", [menuLine()], wipes("Менеджеры")),
  applied({}, (r) => putBack(r, MENU_VIEW + "Менеджеры") && r.notes.some((n: string) => /keeps its former viewers beside the archive's/.test(n))), reads(MENU, MANAGERS),
  ...uploaded("menu-beside", [menuLine({ chosenAccessRight: false, accessGroup: viewOf(GROUP) }), GROUP_LINE], wipes("Менеджеры")),
  applied({}, (r) => putBack(r, MENU_VIEW + "Менеджеры")), reads(MENU, MANAGERS),
  // true without accessGroup: the item keeps its viewers, there is nothing to say
  ...uploaded("menu-keeps", [menuLine({ chosenAccessRight: true })], (r) => !("rights" in r)),
  applied({}, (r) => !r.rulesPutBack && !r.opened), reads(MENU, MANAGERS),
  // true with accessGroup: the former viewers stay beside the archive's. The rollback drops a viewer without a unit line, who is written back; the archive's own is not
  ...uploaded("menu-other", [TO_AUDIT, AUDIT_LINE], wipes("Менеджеры")),
  applied({}, (r) => putBack(r, MENU_VIEW + "Менеджеры")),
  ["rights_read", MENU, (r) => same(r.rights.view.groups, "Менеджеры", "Аудит")],
  rolledBack((r) => putBack(r, MENU_VIEW + "Менеджеры") && closedNow(r, "Менеджеры")), reads(MENU, MANAGERS),
  // UPSERT for the item: the archive's viewers alone; who lost the view is named. The rollback cannot give it back without a unit line and says who sees the item
  analyzed("menu-other"),
  applied({ rightsMode: { "menu:imp_menu": "UPSERT" } }, (r) => !r.opened && !r.rulesPutBack && same(r.rights["menu:imp_menu"].takes, MENU_VIEW + "Менеджеры" + FINAL)), reads(MENU, { groups: ["Аудит"] }),
  rolledBack((r) => !r.rulesPutBack && closedNow(r, "nobody")), reads(MENU, "nobody"),
  // with their unit line in the archive the former viewers come back by themselves, as the author does
  saves(MENU, { view: { ...MANAGERS, author: true } }),
  ...uploaded("menu-lines", [TO_AUDIT, AUDIT_LINE, GROUP_LINE], wipes("Менеджеры, author")),
  applied({ rightsMode: "UPSERT" }, (r) => same(r.rights["menu:imp_menu"].takes, MENU_VIEW + "Менеджеры", MENU_VIEW + "author")), reads(MENU, { groups: ["Аудит"] }),
  rolledBack((r) => !r.rulesPutBack && closedNow(r, "Менеджеры, author")), reads(MENU, { ...MANAGERS, author: true }),
  // UPSERT of a line that opens the item: named, with those whom no rollback gives it back
  analyzed("menu"),
  applied({ rightsMode: "UPSERT" }, (r) => opens(r, `${MENU_VIEW}Менеджеры, author (a rollback does not give it back to Менеджеры)`) && !r.rights["menu:imp_menu"].takes), reads(MENU, "all"),
  rolledBack((r) => !r.rulesPutBack && closedNow(r, "author")), reads(MENU, { author: true }),
  // an item that was open before the import is open again after the rollback, whatever was closed since
  saves(MENU, { view: "all" }), analyzed("menu-other", (r) => !("rights" in r)), applied({}, (r) => !r.rulesPutBack), reads(MENU, { groups: ["Аудит"] }),
  saves(MENU, { view: { groups: ["Менеджеры", "Аудит"] } }), rolledBack((r) => !r.rulesPutBack && !r.notes), reads(MENU, "all"),
  // viewers the apply drops: one without a unit line, one the stand does not know - a menu line alone raises no conflict
  ...uploaded("menu-idle", [menuLine({ chosenAccessRight: true, accessGroup: viewOf("G-GARCHIVE00000002", GROUP) }), unitLine("G-GARCHIVE00000002", "Продавцы")], (r) => !r.conflicts.length && same(r.rights["menu:imp_menu"].nothing,
    MENU_VIEW + "GROUP GARCHIVE00000002 - not on this stand, and a menu line alone raises no conflict to map it (a rights line of a BO in the archive does), the apply drops it",
    MENU_VIEW + "GROUP GROUP00000000001 - no unit line in the archive, the apply drops it")),
  applied({}, (r) => !r.rulesPutBack), reads(MENU, "nobody"), rolledBack((r) => !r.notes), reads(MENU, "all"),
  // a rights line in the archive raises the conflict. After the rollback a user without a unit line surely stood there before; a group may be the one the conflict was mapped onto: named, not written back
  saves(MENU, { view: { groups: ["Аудит"], persons: ["admin@mock"] } }),
  ...uploaded("menu-conflict", [...CONFLICT, menuLine({ chosenAccessRight: true, accessGroup: viewOf("G-GARCHIVE00000002") })], (r) => r.conflicts.length === 1 && !r.rights["menu:imp_menu"].nothing),
  applied({ resolve: { CONFLICT00000001: "Менеджеры" } }, (r) => putBack(r, MENU_VIEW + "Аудит, Mock Admin")),
  ["rights_read", MENU, (r) => same(r.rights.view.groups, "Менеджеры", "Аудит") && same(r.rights.view.persons, "Mock Admin")],
  ["import_rollback", { importId }, (r) => r.notUndone.length === 2 && r.notUndone.every((n: string) => /^(imp_other: BO · Импорт другой · view · Менеджеры|MENU · Импорт меню · view · Менеджеры, Аудит) - the rollback takes a unit without a unit line/.test(n))],
  rolledBack((r) => putBack(r, MENU_VIEW + "Mock Admin") && same(r.notUndone.map((n: string) => n.split(" - ")[0]), "imp_other: BO · Импорт другой · view · Менеджеры", MENU_VIEW + "Менеджеры", MENU_VIEW + "Аудит")),
  reads(MENU, { persons: ["Mock Admin"] }), saves({ code: "imp_other" }, { view: MANAGERS }),

  // a department holds rights too: shown, and named when a save drops it
  saves({}, { edit: { ...MANAGERS, departments: ["Продажи"] } }), reads({}, { ...MANAGERS, departments: ["Продажи"] }, "edit"),
  saves({}, { edit: MANAGERS }, (r) => Bun.deepEquals(r.was, { edit: { default: { ...MANAGERS, departments: ["Продажи"] } } })),
];

const fieldsAndUnits: Step[] = [
  ...made, ...menuItem,
  // fields the archive lacks: named and kept unless deleteFields names them
  ...uploaded("fields", [boLine("imp_rights", "Импорт прав", TITLE)], (r) => same(r.untouchedFields.imp_rights, "sum", "kind", "tabs (TAB_GROUP)", "note") && !r.rights
    && r.notes.some((n: string) => /"Импорт меню" is a kanban by imp_rights\.kind: deleting the field/.test(n))),
  applied({}, (r) => !r.deletedFields && !r.rulesPutBack), fields("title", "sum", "kind", "tabs", "note", "CREATED_AT"),
  analyzed("fields"),
  refuses({ deleteFields: { nope: ["sum"] } }, /nope is no BO of this import with fields the archive lacks \(imp_rights\)/),
  refuses({ deleteFields: { imp_rights: ["title"] } }, /"title" is not among the fields the archive lacks: tabs, sum, kind, note/),
  refuses({ deleteFields: { imp_rights: ["tabs"] } }, /tab group tabs would go alone.*: note - name them too/),
  // a field marked on the stand's own screen is deleted by the apply: refused until the call says so; what it does not name is kept
  ["stand_call", { path: "import-structure/save-import-field-deletion-mode", params: { importId, boCode: "imp_rights", fieldCode: "sum", mode: "DELETE" } }, () => true],
  ["import_report", { importId }, (r) => r.untouchedFields.imp_rights.includes("sum - marked DELETE")],
  refuses({}, /marked "Удалить" on the stand and not named here: sum/),
  applied({ deleteFields: { imp_rights: ["kind"] } }, (r) => same(r.deletedFields, "imp_rights.kind") && r.notes.some((n: string) => /"Импорт меню" was the kanban of the deleted field imp_rights\.kind and went with it/.test(n))),
  fields("title", "sum", "tabs", "note", "CREATED_AT"),
  ["menu_read", {}, (r) => !r.items.some((m: any) => m.code === "imp_menu")],
  // the rollback opens the closed tabs although the import never touched them; it brings the field back, not the menu item
  rolledBack((r) => putBack(r, MAIN, SYSTEM, CREATED)), fields("title", "sum", "kind", "tabs", "note", "CREATED_AT"), reads({ tab: "tab_system" }, "nobody"),
  ["menu_read", {}, (r) => !r.items.some((m: any) => m.code === "imp_menu")],

  // a field whose tab the stand lacks: left out and named unless fieldTabs puts it on a tab
  ...uploaded("tabless", [boLine("imp_rights", "Импорт прав", { ...TITLE, ...field("extra", "Дополнение", "INPUT_TEXT", onTab("tabs_no", "tab_no")) })], (r) => r.fieldTabs.length === 1 && /fieldTabs: these fields are NOT imported/.test(r.next)
    && r.fieldTabs[0].field === "imp_rights.extra" && r.fieldTabs[0].archiveTab === "tabs_no/tab_no" && r.fieldTabs[0].mode === "SKIP" && same(r.fieldTabs[0].tabs.map((t: any) => t.tab), "tabs/tab_main", "tabs/tab_system")),
  refuses({ fieldTabs: { "imp_rights.title": "CREATE" } }, /imp_rights\.title is no field of this import whose tab the stand lacks \(imp_rights\.extra\)/),
  refuses({ fieldTabs: { "imp_rights.extra": "tabs/nope" } }, /pass SKIP, CREATE or one of tabs\/tab_main, tabs\/tab_system/),
  applied({}, (r) => r.notImported.length === 1 && /^imp_rights\.extra - the stand has no tab tabs_no\/tab_no/.test(r.notImported[0])), fields("title", "sum", "kind", "tabs", "note", "CREATED_AT"),
  analyzed("tabless"), applied({ fieldTabs: { "imp_rights.extra": "tabs/tab_main" } }, (r) => !r.notImported),
  ["bo_read", { code: "imp_rights", raw: true }, ({ formFields: f }) => f.find((x: any) => x.code === "extra").tabId === f.find((x: any) => x.code === "tabs").tabs.find((t: any) => t.code === "tab_main").id],
  rolledBack(),
  analyzed("tabless"), applied({ fieldTabs: { "imp_rights.extra": "CREATE" } }, (r) => !r.notImported), fields("title", "sum", "kind", "tabs", "note", "CREATED_AT", "tabs_no", "extra"),
  // the rollback takes the field away and leaves the group made for it: the preview and the answer name it and the call that removes it
  ["import_rollback", { importId }, groupLeft], rolledBack(groupLeft), fields("title", "sum", "kind", "tabs", "note", "CREATED_AT", "tabs_no"),
  ["bo_fields_save", { code: "imp_rights", delete: ["@bo_read.formFields.6.fieldId"] }, () => true], fields("title", "sum", "kind", "tabs", "note", "CREATED_AT"),

  // a group of the archive the stand does not know: mapped onto the very group that would lose the right it takes nothing, onto another one it does
  ...uploaded("conflict", CONFLICT, (r) => r.conflicts.length === 1 && same(r.rights.imp_other.takes, `BO · Импорт другой · view · Менеджеры (kept if the conflict is mapped onto it)${FINAL}`)),
  refuses({}, /conflicts still open/),
  applied({ resolve: { CONFLICT00000001: "Менеджеры" } }, (r) => !r.rights.imp_other.takes),
  reads({ code: "imp_other" }, MANAGERS),
  analyzed("conflict"),
  refuses({ resolve: { CONFLICT00000001: "Аудит" } }, /imp_other \(line\): BO · Импорт другой · view · Менеджеры \(a rollback/),
  applied({ rightsMode: "UPSERT" }), reads({ code: "imp_other" }, { groups: ["Аудит"] }),

  // a unit line without the source ACCESS_RIGHTS writes over the living group, and the rollback would delete the group
  saves({}, { edit: { groups: ["Менеджеры", "Аудит"] } }),
  ...uploaded("unit", [OTHER_BO, unitLine(AUDIT, "Аудит из архива", [])], (r) => r.notes.some((n: string) => /unit line of the living GROUP "Аудит" \(GROUP00000000002\) has no source ACCESS_RIGHTS.*rollback DELETES it/.test(n))),
  applied({}),
  ["import_rollback", { importId }, (r) => /DELETES GROUP "Аудит из архива" \(GROUP00000000002\)/.test(r.deletesUnits) && /deleteUnits:true only when they agree/.test(r.next)],
  ["import_rollback", { importId, confirm: true }, refused(/would delete living users \/ groups - GROUP "Аудит из архива"/, /restore-bo-instance/)],
  rolledBack((r) => r.notes.some((n: string) => /deleted with the import: GROUP "Аудит из архива"/.test(n)), { deleteUnits: true }),
  // the deleted group still stands in the rights; an archive that does not name it takes nothing from anyone
  ...uploaded("gone", [rightsFull(), GROUP_LINE, ADMIN_LINE], ({ rights: { imp_rights: x } }) => !x.takes && same(x.nothing.filter((n: string) => !n.startsWith("TAB")), "BO · Импорт прав · edit · Аудит - deleted on this stand")),
  applied({}), reads({}, MANAGERS, "edit"),

  // a user id that is a group's id, left in the rights by an import: the stand cannot read its own diff, so nobody knows who loses what
  ["stand_call", { path: "v2/business-objects/save-access-group", body: { businessObjectId: "@bo_read.id", accessGroup: { view: { accessForAll: false, participants: false, orgUnitToAdd: [{ id: "GROUP00000000001", type: "PERSON", name: "" }], orgUnitToDelete: [] } } } }, () => true],
  ...uploaded("narrow", NARROW, (r) => /not readable \(.*NoPersonWithId.*who loses what is unknown/.test(r.rights["Импорт прав"].takes[0])),
  refuses({}, /rights would be taken away.*Импорт прав \(line\): not readable/),
  ["import_cancel", { importId, remove: true }, (r) => r.cancelled && r.removed],
];

// ── the lock of a place comes and goes with an import by itself: a lock over a place open to everyone is the mark of a lost rule ──
const LOCK = { chosenAccessRight: true };
/** The BO line of imp_rights with the lock of every place that has a rule in rightsFull, as an export writes it; `tabs` = other labels of its tabs. */
const locked = (code: string, name: string, tabs: Record<string, string> = {}) => {
  const bo: any = { ...structuredClone(RIGHTS_BO), code, name: { rus: name } };
  for (const [tab, rus] of Object.entries(tabs)) bo.dynamicFields.tabs.fieldTabs[tab].label = { rus };
  for (const place of [bo, bo.dynamicFields.sum, ...Object.values<any>(bo.dynamicFields.tabs.fieldTabs), bo.nativeFields.CREATED_AT]) Object.assign(place, LOCK);
  return bo;
};
const TABS = ["TAB · Основное", "TAB · Системные"], LOCKED = [...TABS, "FIELD · Создано"];
const bareLock = (place: string) => `${place} - its lock came without a closed rule: open to everyone`;
const lockedOpen = (place: string) => `${place} - its lock is on, but it is open to everyone: `;
const mayLose = (...places: string[]) => places.map((p) => lockedOpen(p) + "a rule it had before the import does not come back");
const lost = (...places: string[]) => places.map((p) => lockedOpen(p) + "the mark of a rule an import lost, the rollback did not give it back - rights_save it");
const inRights = (...places: string[]) => places.map((p) => `imp_rights: ${p}`);
/** The folder imp_folder: a menu item without a BO, which carries no rights in its line. */
const FOLDER = { menu: "imp_folder" }, FOLDER_VIEW = "MENU · Импорт папка · view";
const folderLine = (more = {}) => ({ "@class": `${C}dto.MenuItemStructDto`, menuItemCode: "imp_folder", menuItemName: "Импорт папка", menuItemType: "GROUP", iconName: "phosphor:folder", orderIndex: 120000, ...more });
const idle = (code: string, ...want: string[]): Check => (r) => same(r.rights[`menu:${code}`].nothing, ...want);
const quiet: Check = (r) => !r.rulesPutBack && !r.opened && !r.notUndone && !r.notes;

const folders: Step[] = [
  ...made,
  ["menu_save", { create: [{ name: "Импорт папка", type: "GROUP", icon: "folder" }] }, (r) => r.items.length === 1],
  ["menu_save", { change: [{ item: "Импорт папка", code: "imp_folder" }] }, (r) => r.items[0].code === "imp_folder"], saves(FOLDER, { view: MANAGERS }),
  // the exported line of a closed folder has the lock and no viewers: the folder keeps its own, there is nothing to say
  ...uploaded("folder", [folderLine(LOCK)], (r) => !("rights" in r)), applied({}, quiet), reads(FOLDER, MANAGERS), rolledBack(quiet), reads(FOLDER, MANAGERS),
  // without the lock it opens and is written back
  ...uploaded("folder-open", [folderLine()], (r) => same(r.rights["menu:imp_folder"].wiped, `${FOLDER_VIEW} · Менеджеры`)),
  ["import_report", { importId }, (r) => same(r.rights["menu:imp_folder"].wiped, `${FOLDER_VIEW} · Менеджеры (if its line is not chosenAccessRight true)`)],
  applied({}, (r) => putBack(r, `${FOLDER_VIEW} · Менеджеры`) && !r.opened), reads(FOLDER, MANAGERS), rolledBack(quiet), reads(FOLDER, MANAGERS),
  // UPSERT leaves it open, and so does the rollback: only the lock comes back and marks the place
  analyzed("folder-open"), applied({ rightsMode: "UPSERT" }, (r) => opens(r, `${FOLDER_VIEW} · Менеджеры${FINAL}`) && !r.rulesPutBack), reads(FOLDER, "all"),
  ["import_rollback", { importId }, (r) => r.preview.canRollback && !r.notUndone],
  rolledBack((r) => same(r.notUndone, ...lost("MENU · Импорт папка")) && !r.rulesPutBack && !r.notes), reads(FOLDER, "all"), saves(FOLDER, { view: MANAGERS }),
  // viewers written into its line by hand do nothing, with the lock and without
  ...uploaded("folder-rights", [folderLine({ ...LOCK, accessGroup: viewOf(AUDIT) }), AUDIT_LINE], (r) => idle("imp_folder", `${FOLDER_VIEW} - the stand ignores the accessGroup of a folder (GROUP): it keeps the viewers it has`)(r) && !r.rights["menu:imp_folder"].wiped),
  applied({}, quiet), reads(FOLDER, MANAGERS),
  ...uploaded("folder-both", [folderLine({ accessGroup: viewOf(AUDIT) }), AUDIT_LINE], (r) => idle("imp_folder", `${FOLDER_VIEW} - the stand ignores the accessGroup of a folder (GROUP)`)(r) && same(r.rights["menu:imp_folder"].wiped, `${FOLDER_VIEW} · Менеджеры`)),
  ["import_cancel", { importId, remove: true }, (r) => r.cancelled],
  // what the stand does not have yet comes open: a folder always, an item whose line has no viewers or no lock
  ...uploaded("new-items", [folderLine({ menuItemCode: "imp_folder2", menuItemName: "Новая папка", ...LOCK }), menuLine({ menuItemCode: "imp_item2", menuItemName: "Новый пункт", ...LOCK }),
    menuLine({ menuItemCode: "imp_item3", menuItemName: "Без замка", accessGroup: viewOf(AUDIT) }), menuLine({ menuItemCode: "imp_item4", menuItemName: "Как надо", ...LOCK, accessGroup: viewOf(AUDIT) }), AUDIT_LINE], (r) => !r.rights["menu:imp_item4"]
      && idle("imp_folder2", "MENU · Новая папка · view - the lock of a new item brings no viewers: open to everyone after the apply, rights_save closes it")(r)
      && idle("imp_item2", "MENU · Новый пункт · view - the lock of a new item brings no viewers: open to everyone after the apply, rights_save closes it")(r)
      && idle("imp_item3", "MENU · Без замка · view - the stand ignores an accessGroup without chosenAccessRight true: open to everyone after the apply, rights_save closes it")(r)),
  applied({}, (r) => opens(r, bareLock("MENU · Новая папка"), bareLock("MENU · Новый пункт")) && !r.rulesPutBack && !r.notes),
  ...["imp_folder2", "imp_item2", "imp_item3"].map((menu) => reads({ menu }, "all")), reads({ menu: "imp_item4" }, { groups: ["Аудит"] }),
  // once more, over the items it made: their locks are of before now, and only the folder's can be a rollback's doing
  analyzed("new-items"), applied({}, (r) => !r.opened), rolledBack((r) => same(r.notUndone, ...lost("MENU · Новая папка"))),
];

/** The lock of a BO and of its places. */
const boLocks: Step[] = [
  ...made,
  ...uploaded("locks", [locked("imp_rights", "Импорт прав")], (r) => same(r.rights.imp_rights.wiped, MAIN, SYSTEM, CREATED)),
  applied({}, (r) => putBack(r, MAIN, SYSTEM, CREATED) && !r.opened && !r.notes), rolledBack((r) => putBack(r, MAIN, SYSTEM, CREATED) && !r.notUndone && !r.notes),
  // left open by UPSERT: named once by the apply, also a tab the archive renames, and by the preview and the answer of the rollback, which gives back nothing but the lock
  ...uploaded("renamed", [locked("imp_rights", "Импорт прав", { tab_main: "Главное" })]), applied({ rightsMode: "UPSERT" }, (r) => opens(r, MAIN + FINAL, SYSTEM + FINAL) && putBack(r, CREATED)),
  ["import_rollback", { importId }, (r) => same(r.notUndone, ...mayLose(...inRights("TAB · Главное", "TAB · Системные")))],
  rolledBack((r) => putBack(r, CREATED) && same(r.notUndone, ...lost(...inRights(...TABS)))),
  reads({ tab: "tab_main" }, "all"), reads({ tab: "tab_system" }, "all"), reads({ field: "CREATED_AT" }, MANAGERS), saves({ tab: "tab_main" }, { view: MANAGERS }), saves({ tab: "tab_system" }, { view: "nobody" }),
  // applied on the stand's own screen, where nothing is closed again; no lock in the archive, so only the rollback brings the marks
  ...uploaded("screen", [RIGHTS_BO]), ["stand_call", { path: "import-structure/apply-import", params: { importId, processId: "PROC" } }, (r) => r.type === "APPLIED"],
  ["import_rollback", { importId }, (r) => r.preview.canRollback && !r.notUndone],
  rolledBack((r) => same(r.notUndone, ...lost(...inRights(...TABS)))), reads({ tab: "tab_main" }, "all"),
  // the rule of a tab that the import's rights line set is named with its viewers, one the line opens as lost
  ...uploaded("set-open", [locked("imp_rights", "Импорт прав"), rightsLine("imp_rights", "Импорт прав", { view: only([GROUP, ADMIN], true), edit: only([GROUP]) }, { tabs: { tabAccessStructMap: { tab_main: viewOf(), tab_system: { denyAll: false, view: { ...only([]), denyAll: false } } } } }), GROUP_LINE, ADMIN_LINE]),
  applied({ rightsMode: "UPSERT" }), ["import_rollback", { importId }, (r) => same(r.notUndone, "imp_rights: TAB · Основное · view · nobody", ...mayLose("imp_rights: TAB · Системные"))],

  // a BO the stand does not have: every lock whose rule the archive leaves out is named, the BO's own too - but not the tab «Системные» of imp_rights, open under its lock since before
  ...uploaded("new-bo", [locked("imp_rights", "Импорт прав", { tab_system: "Служебные" }), locked("imp_locked", "Импорт замков")], (r) => same(r.rights.imp_rights.wiped, "TAB · Основное · view · nobody", CREATED) && !r.rights.imp_locked),
  applied({}, (r) => opens(r, ...["BO · Импорт замков", ...LOCKED, "FIELD · Сумма"].map((p) => bareLock(`imp_locked: ${p}`))) && putBack(r, "TAB · Основное · view · nobody", CREATED) && !r.notes),
  reads({ code: "imp_locked" }, "all"), reads({ code: "imp_locked", tab: "tab_system" }, "all"),
  // a rollback can have lost the rules of tabs and system fields only: the BO's own lock and the one of an ordinary field are not its doing
  analyzed("new-bo"), applied({}, (r) => !r.opened), rolledBack((r) => same(r.notUndone, ...lost("imp_rights: TAB · Служебные", ...LOCKED.map((p) => `imp_locked: ${p}`)))),
  // with its rights line there is nothing to name; the rule of the system field is written after the apply
  ...uploaded("new-rights", [locked("imp_closed", "Импорт закрытый"), { ...rightsFull(), boCode: "imp_closed", boName: "Импорт закрытый" }, GROUP_LINE, ADMIN_LINE]),
  applied({}, (r) => putBack(r, `imp_closed: ${CREATED}`) && !r.opened && !r.notes), reads({ code: "imp_closed", tab: "tab_system" }, "nobody"), rolledBack(quiet),
];

/** The parts, independent of one another. */
export const importModeParts: Record<string, Step[]> = { "rights lines": rightsLines, "packages and menu items": packagesAndMenu, "fields, tabs and units": fieldsAndUnits, folders, "locks of a BO": boLocks };

/**
 * The rights rules of the form lint: one set of tools/lint-cases.ts.
 *
 * Fixtures: rights-bo = a BO with a closed tab, a closed field and a closed system field, its rights line and the line of
 * the group; rights-menu = a menu item with a closed view and a closed folder (a GROUP item, whose rights do not travel); rights-package = the rights of two users, a group and a department.
 */
import { caseSet, cls, fixture, of, without, wrongKind, type Line, type LintCase } from "./lint-case-set.ts";

export const FIXTURES = ["rights-bo", "rights-menu", "rights-package"] as const;
const GROUP = "G-B5pAsITFs7p5KJzP", UNIT = "07JsWOdyLuobm8vq-B5pAsITFs7p5KJzP";

const DROPPED = "no unit line (ExportStructInstanceDto), the apply drops them from the right without a word (§8 \"Unit lines\")";
const FORM = "an id is \"G-<group id>\", \"P-<user id>\" or \"D-<department id>\"; with one of another form the apply ignores the whole rights line without a word (§8 \"Unit lines\")";
const SKIPPED = "the stand skips the line, and its holder loses that right (§7)";
const NEW = "no sources - the apply writes them as NEW records over the living users / groups, and a rollback deletes those; \"sources\":[{\"sourceType\":\"ACCESS_RIGHTS\"}] (§8 \"Unit lines\")";
const SIDE = `REMINDER unit lines ${UNIT}: only SCRIPT / DEFAULT_VALUE in sources - in the company they came from the apply writes over the living user / group and a rollback deletes it: add {"sourceType":"ACCESS_RIGHTS"} beside them (§8 "Unit lines")`;
const NO_LINE = "REMINDER probe_tabs: no rights line — right only for a blind update of a BO already on the stand; a new BO always carries one, the all-open line of 0.8a step 6 when the task says nothing about rights (0.9 rule 10)";
const OPENED = "REMINDER probe_tabs: on the stand already? Without a rights line the apply opens to EVERYONE each tab and system field of these BO lines that is closed there, and no rollback closes it: amend an export taken WITH \"Права доступа\", or name in the report what to close again (0.9 rule 10, §8)";
const SYSTEM = "REMINDER rights of probe_tabs: the rule of system field CREATED_AT does not arrive while the BO line carries the field, everyone sees it after the apply: leave the field out of the BO line, or name in the report what to close again (0.12)";
const IDLE = "REMINDER tab rules probe_tabs.tabs.tab_system, probe_tabs.tabs.tab_main: no BO line of that BO in the file - the stand ignores them without a word, the tabs keep the rules they have: to change one, carry the BO line with its TAB_GROUP, else say so in the report (§8)";
const RIGHTS = "REMINDER rights lines of probe_tabs: name each one's case in the report — an amendment (the source archive's line, changed only where asked), a new BO (always a line; orgUnitIds only ids the user gave), a blind update (only when the user asked to change rights, and the whole set) (0.9 rule 10)";
const NO_TAB_LINE = "probe_tabs: tab_system without its AccessStructDto line (0.8a step 6)";
const TAB = "rights of probe_tabs: tab tabs.tab_system is closed in the export and has no rule here - the apply opens it to EVERYONE, and no rollback closes it; carry the export's rule, an opening the user asked for is written out as \"denyAll\": false (§8)";
const WRITTEN = "carry the export's line, an opening the user asked for is written out as \"chosenAccessRight\": false, \"accessGroup\": {\"view\": {\"denyAll\": false}} (§5e)";
const ITEM_OPENS = `menu Proba_prav_BO: chosenAccessRight is true in the export and not here - the apply opens the item to EVERYONE; ${WRITTEN}`;
const FOLDER_OPENS = `menu Proba_papka: chosenAccessRight is true in the export and not here - the apply opens the item to EVERYONE, and no rollback closes a group; ${WRITTEN}`;
const ITEM_IDLE = "menu Proba_prav_BO: accessGroup closes the view and chosenAccessRight is not true - the apply opens the item to EVERYONE: \"chosenAccessRight\": true (§5e)";
const FOLDER_IDLE = "menu Proba_papka: accessGroup on a GROUP line - the stand ignores it: close the group there after the import, each item in it by its own line (§5e)";
const BARE = "an item on the stand keeps its viewers, a new one is open to everyone: close it there after the import, or name it in the report (§5e)";
const ITEM_BARE = `REMINDER menu Proba_prav_BO: chosenAccessRight true without accessGroup - ${BARE}`, FOLDER_BARE = `REMINDER menu Proba_papka: chosenAccessRight true without accessGroup (the rights of a GROUP do not travel) - ${BARE}`;
const INVENTED = (at: string, key: string) => `${at}: key "${key}" is not in this document — invented, the importer drops it silently or fails; find the setting by meaning or write no key and say so (0.4a)`;

export async function rightsCases(): Promise<LintCase[]> {
  const { out, add } = caseSet<(typeof FIXTURES)[number]>();
  const view = (l: Line[]) => of(l, "AccessStructDto").boAccessStruct.view, tabs = (l: Line[]) => of(l, "AccessStructDto").fieldAccessStructMap.tabs.tabAccessStructMap;

  const LOOSE = (t: string, what: string) => `${t}: ${what} closed without the top-level "denyAll": true of the same struct - open to EVERYONE after the apply, though the constructor shows the lock (§7)`;
  await add("rights-bo", "a closed BO without the top-level flag", (l) => { of(l, "AccessStructDto").boAccessStruct.denyAll = false; }, [LOOSE("rights of probe_tabs", "the BO")]);
  await add("rights-bo", "a closed field and tab without the top-level flag", (l) => { delete of(l, "AccessStructDto").fieldAccessStructMap.Summa.accessGroupStruct.denyAll; delete tabs(l).tab_system.denyAll; }, [LOOSE("rights of probe_tabs", "field Summa, tab tabs.tab_system")]);
  await add("rights-bo", "a field closed by the rule of all actions", (l) => { const s = of(l, "AccessStructDto").fieldAccessStructMap.Summa.accessGroupStruct; s.denyAll = false; s.all.denyAll = true; }, []);
  await add("rights-menu", "a closed menu item without the top-level flag", (l) => { l.find((x) => x.menuItemCode === "Proba_prav_BO")!.accessGroup.denyAll = false; }, [LOOSE("menu Proba_prav_BO", "the item")]);
  await add("rights-bo", "the unit line cut out", without("ExportStructInstanceDto"), [`units in the rights of probe_tabs: ${GROUP} - ${DROPPED}`]);
  await add("rights-bo", "a unit id without its letter", (l) => { view(l).orgUnitIds = [GROUP.slice(2)]; }, [`units in the rights of probe_tabs: ${GROUP.slice(2)} - ${FORM}`]);
  await add("rights-bo", "a group id with a user's letter", (l) => { view(l).orgUnitIds = [`P-${GROUP.slice(2)}`]; }, [`units in the rights of probe_tabs: P-${GROUP.slice(2)} - ${DROPPED}`]);
  await add("rights-bo", "a unit line without sources", (l) => { delete of(l, "ExportStructInstanceDto").sources; }, [`unit lines ${UNIT}: ${NEW}`]);
  await add("rights-bo", "a unit line with an empty list of sources", (l) => { of(l, "ExportStructInstanceDto").sources = []; }, [`unit lines ${UNIT}: ${NEW}`]);
  await add("rights-bo", "a unit line of a script constant", (l) => { of(l, "ExportStructInstanceDto").sources = [{ sourceType: "SCRIPT" }]; }, [SIDE]);
  await add("rights-bo", "the source of a right beside the one of a script", (l) => { of(l, "ExportStructInstanceDto").sources = [{ sourceType: "SCRIPT" }, { sourceType: "ACCESS_RIGHTS" }]; }, []);
  await add("rights-bo", "no rights line", without("AccessStructDto"), [NO_LINE, OPENED, NO_TAB_LINE], [SYSTEM, RIGHTS]);
  await add("rights-bo", "no rights line over a BO line without tabs and system fields", (l) => {
    const bo = of(l, "BoStructDto"); bo.nativeFields = {}; delete bo.dynamicFields.tabs;
    for (const f of Object.values(bo.dynamicFields) as Line[]) delete f.tabCodePath;
    return without("AccessStructDto")(l);
  }, [NO_LINE], [], false, [OPENED, SYSTEM]);
  await add("rights-bo", "the export as it is", () => {}, [], [], false, [IDLE]);
  await add("rights-bo", "the rights line without the BO line", without("BoStructDto"), [IDLE], [], false, [SYSTEM, OPENED, NO_LINE]);
  await add("rights-bo", "the rights line alone that opens a tab", (l) => { tabs(l).tab_main.view = { ...tabs(l).tab_main.view, denyAll: false, orgUnitIds: [] }; return without("BoStructDto")(l); }, [IDLE], [], false, [SYSTEM, OPENED, NO_LINE]);
  await add("rights-bo", "no rule on the system field", (l) => { delete of(l, "AccessStructDto").fieldAccessStructMap.CREATED_AT; }, [], [SYSTEM]);
  await add("rights-bo", "an amendment that loses the rule of a closed tab", (l) => { delete tabs(l).tab_system; }, [TAB], [], true);
  await add("rights-bo", "an amendment that opens the tab in so many words", (l) => { tabs(l).tab_system.view = { ...tabs(l).tab_system.view, denyAll: false, orgUnitIds: [] }; }, [], [], true);
  await add("rights-bo", "an amendment without the rights line", without("AccessStructDto"), [NO_LINE, OPENED, TAB, TAB.replace("tab_system", "tab_main")], [SYSTEM, RIGHTS], true);

  await add("rights-menu", "the unit line of a menu right cut out", without("ExportStructInstanceDto"), [`units in the rights of menu Proba_prav_BO: ${GROUP} - ${DROPPED}`]);
  const item = (l: Line[]) => of(l, "MenuItemStructDto"), folder = (l: Line[]) => l.find((x) => x.menuItemCode === "Proba_papka")!;
  await add("rights-menu", "an amendment that leaves the item its lock and drops the viewers", (l) => { delete item(l).accessGroup; }, [ITEM_BARE], [], true);
  await add("rights-menu", "an amendment that takes the lock off the item", (l) => { item(l).chosenAccessRight = false; delete item(l).accessGroup; }, [ITEM_OPENS], [], true);
  await add("rights-menu", "an amendment that takes the lock off beside the export's viewers", (l) => { item(l).chosenAccessRight = false; }, [ITEM_IDLE], [], true);
  await add("rights-menu", "a closed view without the key of the lock", (l) => { delete item(l).chosenAccessRight; }, [ITEM_IDLE, "menu Proba_prav_BO: key chosenAccessRight missing (0.5d)"]);
  await add("rights-menu", "an amendment that opens the item in so many words", (l) => { item(l).chosenAccessRight = false; item(l).accessGroup = { view: { denyAll: false } }; }, [], [], true);
  await add("rights-menu", "an amendment that opens the folder", (l) => { folder(l).chosenAccessRight = false; }, [FOLDER_OPENS], [FOLDER_BARE], true);
  await add("rights-menu", "an amendment that opens the folder in so many words", (l) => { folder(l).chosenAccessRight = false; folder(l).accessGroup = { view: { denyAll: false } }; }, [], [FOLDER_BARE], true);
  await add("rights-menu", "an open folder in an archive of its own", (l) => { folder(l).chosenAccessRight = false; }, [], [FOLDER_BARE]);
  await add("rights-menu", "rights written by hand into the folder", (l) => { folder(l).accessGroup = item(l).accessGroup; }, [FOLDER_IDLE], [FOLDER_BARE]);
  await add("rights-menu", "an invented key beside the author", (l) => { of(l, "MenuItemStructDto").accessGroup.view.authorsField.bogusKey = true; }, [INVENTED("Proba_prav_BO.authorsField", "bogusKey")]);

  const row = (l: Line[], kind: string, holder = "GROUP") => l.find((x) => x.placeKind === kind && x.holderType === holder)!;
  const bad = async (name: string, kind: string, holder: string, change: Line, says: string) => {
    const id = row((await fixture("rights-package")).trimEnd().split("\n").map((l) => JSON.parse(l)), kind, holder).rowId;
    await add("rights-package", name, (l) => { const r = row(l, kind, holder); for (const [k, v] of Object.entries(change)) if (v === undefined) delete r[k]; else r[k] = v; }, [`right ${id}: ${says} - ${SKIPPED}`]);
  };
  await add("rights-package", "an action in capitals", (l) => { row(l, "BO").accessType = "VIEW"; }, [wrongKind(3, "HolderAccessSliceDto probe_api", "accessType", "VIEW", "one of all, create, view, edit, delete, archive, export, duplicate, add", "the right")]);
  await add("rights-package", "a place kind that does not exist", (l) => { row(l, "BO").placeKind = "FORM"; }, [wrongKind(3, "HolderAccessSliceDto probe_api", "placeKind", "FORM", "a value of HOLDER_ACCESS_PLACE_KIND (0.4b)", "the right")]);
  await bad("a field place without the field", "FIELD", "GROUP", { fieldCode: undefined }, "no fieldCode");
  await bad("a tab place without the tab", "TAB", "GROUP", { tabCode: undefined }, "no tabCode");
  await bad("a report place without the report", "REPORT", "GROUP", { entityCode: undefined }, "no entityCode");
  await bad("a menu place without the item", "REPORT", "GROUP", { placeKind: "MENU", entityCode: undefined }, "no entityCode");
  await bad("a user by name", "BO", "PERSON", { holderKeyKind: "NAME" }, "holderKeyKind NAME, not EMAIL");
  await bad("a department by e-mail", "BO", "DEPARTMENT", { holderKeyKind: "EMAIL" }, "holderKeyKind EMAIL, not NAME");
  const line = (await fixture("rights-package")).split("\n")[1], first = JSON.parse(line) as Line;
  await add("rights-package", "a line without placeKind", (l) => { delete l[1].placeKind; }, [`FATAL right ${first.rowId}: no placeKind - the analysis of the whole archive fails (§7)`]);
  await add("rights-package", "a line written twice", (l) => [...l, l[1]], [`right ${first.rowId}: id ${first.rowId} repeats right ${first.rowId} (0.7)`]);
  await add("rights-package", "a key of another DTO in a line", (l) => { l[1].denyAll = true; }, ["line 2: key \"denyAll\" in HolderAccessSliceDto (top) — it sits in AccessStructDto accessGroupStruct, AccessStructDto boAccessStruct, AccessStructDto tabAccessStructMap.*, …; the importer drops it there without a word (0.4b)"]);
  await add("rights-package", "an invented key in a line", (l) => { l[1].bogusKey = 1; }, [INVENTED("line 2", "bogusKey")]);
  return out;
}

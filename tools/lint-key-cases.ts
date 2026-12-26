/**
 * The key rules of the form lint (MYBPM-IMPORTS.md 0.4a, 0.4b) and the rules for a process's schedule and timers (5c): one set of tools/lint-cases.ts.
 *
 * Fixture: keys-export = a genuine export that holds the rare keys: a BO with nested filter brackets, date conditions, names in languages
 * and a button colour, a process with three schedules and Form timers, two menu items.
 */
import { caseSet, of, wrongKind, type Edit, type Line, type LintCase } from "./lint-case-set.ts";

export const FIXTURES = ["keys-export"] as const;
const WEEK = "Z4qZm3Xyly08ys7n", FORM = "ebRjjAr91xVN5POY";
const PROC = (path: string, v: unknown, must: string) => wrongKind(5, "BoProcessVersionsStructDto probe_schedule", `workProcess.${path}`, v, must, "every figure, arrow and run way");
const REPEAT = "one of EVERYDAY, EVERY_WEEK, EVERY_MONTH, EVERY_LAST_DAY_OF_MONTH, EVERY_WORKING_DAY, EVERY_LAST_WORKING_DAY_OF_MONTH", SCH = `runWayMap.${WEEK}.schedule`, WAY = `probe_schedule: run way ${WEEK}`;
const invented = (at: string, key: string) => `${at}: key "${key}" is not in this document — invented, the importer drops it silently or fails; find the setting by meaning or write no key and say so (0.4a)`;
const misplaced = (at: string, key: string, place: string, there: string) => `${at}: key "${key}" in ${place} — it sits in ${there}; the importer drops it there without a word (0.4b)`;

export async function keyCases(): Promise<LintCase[]> {
  const { out, add } = caseSet<(typeof FIXTURES)[number]>();
  const work = (l: Line[]) => of(l, "BoProcessVersionsStructDto").workProcess;
  const both = (...edits: Edit[]): Edit => (l) => edits.reduce((x, e) => e(x) ?? x, l);

  // a key the source export carries at the same place is the stand's own
  const newer: Edit = (l) => { of(l, "MenuItemStructDto").newerStandKey = true; }, page: Edit = (l) => { of(l, "MenuItemStructDto").boPages.sortFieldCode = "x"; };
  const PAGE = misplaced("Proba_zayavki", "sortFieldCode", "MenuItemStructDto boPages", "BoStructDto (top)");
  await add("keys-export", "a key of no document", newer, [invented("Proba_zayavki", "newerStandKey")]);
  await add("keys-export", "a key of no document that the source has", newer, [], [], newer);
  await add("keys-export", "a key of no document, not in the source", newer, [invented("Proba_zayavki", "newerStandKey")], [], true);
  await add("keys-export", "a key the source has at another place", both(newer, (l) => { of(l, "MenuItemStructDto").boPages.newerStandKey = "x"; }), [invented("Proba_zayavki.boPages", "newerStandKey")], [], newer);
  await add("keys-export", "a key of another place", page, [PAGE]);
  await add("keys-export", "a key of another place that the source has there", page, [], [], page);
  await add("keys-export", "a key of another place, not in the source", page, [PAGE], [], true);

  // a schedule and a timer
  const sch = (change: (q: Line) => void): Edit => (l) => { change(work(l).runWayMap[WEEK].schedule); };
  const one = (name: string, change: (q: Line) => void, ...lines: string[]) => add("keys-export", name, sch(change), lines);
  const LIST = (v: unknown) => PROC(`${SCH}.daysOfWeek`, v, "an object {}");
  await one("the days as the API's list", (q) => { q.daysOfWeek = [1, 3]; }, LIST([1, 3]));
  await one("an empty list of days", (q) => { q.daysOfWeek = []; }, LIST([]));
  await one("a day in lower case", (q) => { q.daysOfWeek = { monday: 1, FRIDAY: 1 }; }, `${WAY}: daysOfWeek monday, not MONDAY … SUNDAY - the start settings of that version never open, HTTP 500 (§5c)`);
  await one("a made-up repeat", (q) => { q.repeatType = "DAILY"; }, PROC(`${SCH}.repeatType`, "DAILY", REPEAT));
  await one("a made-up end", (q) => { q.repeatUntilType = "NEVER"; }, PROC(`${SCH}.repeatUntilType`, "NEVER", "one of NO_END_DATE, REPEAT_COUNT, EXPIRATION_DATE"));
  await one("the time changed beside its special key", (q) => { q.startTime = "2026-12-30T09:00:00Z"; }, `${WAY}: specialStartTimeFormat 04:15 is not the startTime 2026-12-30T09:00:00Z and wins over it - drop the special… key (§5c)`);
  await one("the end changed beside its special key", (q) => { q.endRepeatTime = "2027-02-28T00:00:00Z"; }, `${WAY}: specialEndRepeatTimeFormat 2027.01.30 is not the endRepeatTime 2027-02-28T00:00:00Z and wins over it - drop the special… key (§5c)`);
  await one("the time changed, the special key dropped", (q) => { q.startTime = "2026-12-30T09:00:00Z"; delete q.specialStartTimeFormat; });
  await one("the smallest schedule", (q) => { for (const k of Object.keys(q)) if (!/^(repeatType|repeatUntilType|startTime|startRepeatTime)$/.test(k)) delete q[k]; q.repeatType = "EVERYDAY"; });
  await add("keys-export", "a made-up timer unit", (l) => { work(l).figureStructs[FORM].createTimer.unitType = "SECONDS"; },
    [PROC(`figureStructs.${FORM}.createTimer.unitType`, "SECONDS", "one of MINUTES, HOURS, DAYS")]);
  // "Ограничить значениями из поля": a second BO field in the place under the first one
  const RESTRICT = (rv: string, over: object = {}): Edit => (l) => {
    const d = l.find((x) => x.code === "probe_keys")!.dynamicFields, o = d.orders;
    d.picked = { ...structuredClone(o), code: "picked", label: "Выбранные", newId: "pIcKeDfIeLd00001", linkedCoSettings: {}, bracketFilter: undefined, gridPosition: { ...o.gridPosition, y: o.gridPosition.y + o.gridPosition.rows }, restrictValuesFromFieldCode: rv, ...over };
  };
  const wrong = (rv: string) => `probe_keys.picked: restrictValuesFromFieldCode ${rv} — another BO field of probe_keys, both BO (not CO) and on the same BO; else the picker offers nothing, and an unknown code is dropped (§3)`;
  await add("keys-export", "the choice restricted by a field on the same BO", RESTRICT("orders"), [], [], false, [wrong("orders")]);
  await add("keys-export", "the choice restricted by a text field", RESTRICT("title"), [wrong("title")], [], false, []);
  await add("keys-export", "the choice restricted by an unknown field", RESTRICT("no_such"), [wrong("no_such")], [], false, []);
  await add("keys-export", "the choice restricted by the field itself", RESTRICT("picked"), [wrong("picked")], [], false, []);
  await add("keys-export", "the choice restricted by a field on another BO", (l) => { RESTRICT("orders")(l); l.find((x) => x.code === "probe_keys")!.dynamicFields.picked.boRefStruct.boInfo.code = "probe_client"; }, [wrong("orders")], [], false, []);
  await add("keys-export", "the restriction on a text field", (l) => { l.find((x) => x.code === "probe_keys")!.dynamicFields.title.restrictValuesFromFieldCode = "orders"; },
    ["probe_keys.title: linkedCoSettings / copyFromFieldCode / restrictValuesFromFieldCode on a INPUT_TEXT — BO / CO fields only (§3)"]);
  const bad = sch((q) => { q.repeatType = "DAILY"; });
  await add("keys-export", "a bad schedule the source has", bad, [], [], bad);
  await add("keys-export", "a bad schedule put into an amendment", bad, [PROC(`${SCH}.repeatType`, "DAILY", REPEAT)], [], true, []);
  return out;
}

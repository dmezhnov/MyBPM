/**
 * The rules for report lines of the form lint (MYBPM-IMPORTS.md 0.10b): one set of tools/lint-cases.ts, a case per defect.
 *
 * Fixtures: report-bo = a report over two BOs with their lines, rights and the report's group (a sort, a filter of three conditions,
 * a total with a condition, a column through a link, an employee's surname); report-alone = two closed reports and their group,
 * no BO line.
 */
import { caseSet, cls, of, without, fixture, wrongKind, type Edit, type Line, type LintCase } from "./lint-case-set.ts";

export const FIXTURES = ["report-bo", "report-alone"] as const;

const SEE = '(§1 "Reports")';
const none = (d: string, code = "probe_full") => `report ${code}: ${d} - the apply creates no report and says nothing ${SEE}`;
const dead = (d: string, code = "probe_full") => `report ${code}: ${d} - the report never opens ${SEE}`;
const odd = (d: string, code = "probe_full") => `report ${code}: ${d} ${SEE}`;
const NO_GROUP = `REMINDER report probe_full: no line of its group «проба линт» - right only when the group is on the stand, else no report is created ${SEE}`;
const shows = (what: string) => `REMINDER report probe_full: shows ${what}, closed in this file, to everyone who sees the report - close the report too, or name it in the report ${SEE}`;
const unchecked = (bos: string) => `REMINDER reports: no BO line of ${bos} here, field codes and types not checked - check them on the stand, a wrong one gives a report that never opens ${SEE}`;

export async function reportCases(): Promise<LintCase[]> {
  const { out, add } = caseSet<(typeof FIXTURES)[number]>();
  const report = (l: Line[], code = "probe_full") => l.find((x) => x.reportCode === code)!, bo = (l: Line[], code: string) => l.find((x) => cls(x) === "BoStructDto" && x.code === code)!;
  /** A change of the report of report-bo: `c` = its columns, `r` = the line. */
  const on = (change: (c: Line, r: Line) => void): Edit => (l) => { const r = report(l); change(r.reportColumns, r); };
  const one = (name: string, change: (c: Line, r: Line) => void, ...lines: string[]) => add("report-bo", name, on(change), lines);
  /** Changes the filter of the report, a JSON text: `ds` = its three conditions (status, amount, date), one per bracket. */
  const filter = (change: (ds: Line[], q: Line) => void) => (_: Line, r: Line) => {
    const q = JSON.parse(r.reportFilter.parameters); change(q.brackets.map((b: Line) => b.dynamicFilters[0]), q); r.reportFilter.parameters = JSON.stringify(q);
  };
  const shut = { denyAll: true, view: { denyAll: true } };

  // no report at all
  await one("no reportCode", (_, r) => { delete r.reportCode; }, none("no reportCode", "undefined"));
  await one("no reportName", (_, r) => { r.reportName = ""; }, none("no reportName"));
  await add("report-bo", "columns as a list", on((c, r) => { r.reportColumns = Object.values(c); }), [wrongKind(6, "ReportStructDto probe_full", "reportColumns", Object.values((await fixture("report-bo")).trimEnd().split("\n").map((x) => JSON.parse(x) as Line).find((x) => x.reportCode === "probe_full")!.reportColumns), "an object {}", "the report")], [], false, []); // the place check (0.4b) then takes each attribute for a column
  await add("report-bo", "a report written twice", (l) => [...l, report(l)], [none("a later line has the same reportCode")]);
  await one("no main column", (c) => { c.nomer.mainColumn = false; }, none("0 columns with mainColumn true, not one"));
  await one("two main columns", (c) => { c.summa.mainColumn = true; }, none("2 columns with mainColumn true, not one"));
  await one("a column without a title", (c) => { delete c.data.title; }, none("column data: no title"));
  await one("a column without its BO", (c) => { delete c.data.boCode; }, none("column data: no boCode"));
  await one("a column without its field", (c) => { delete c.data.attribute.fieldCode; }, none("column data: no attribute.fieldCode"));
  await one("two columns with one defect are one line", (c) => { delete c.data.title; delete c.status.title; }, none("column data, status: no title"));
  await one("a column of another kind", (c) => { c.data.columnType = "FORMULA"; }, none("column data: columnType FORMULA, not BO"));
  await one("a made-up field type", (c) => { c.data.attribute.fieldType = "TEXT"; }, wrongKind(6, "ReportStructDto probe_full", "reportColumns.data.attribute.fieldType", "TEXT", "a value of FIELD_TYPE (0.4b)", "the report"));
  await one("a linked column without the link", (c) => { delete c.gorod.linkWithParentBo; }, none("column gorod: isNestedBo without linkWithParentBo"));
  await one("a made-up total", (c) => { c.summa.totalGroupType = "SUM"; }, wrongKind(6, "ReportStructDto probe_full", "reportColumns.summa.totalGroupType", "SUM", "one of MAX_VALUE, MIN_VALUE, ELEMENT_COUNT, UNIQUE_COUNT, AVERAGE_VALUE, TOTAL, FIRST_VALUE, LAST_VALUE", "the report"));
  await one("a sort type in lower case", (_, r) => { r.reportFilter.sortType = "desc"; }, wrongKind(6, "ReportStructDto probe_full", "reportFilter.sortType", "desc", "one of ASC, DESC", "the report"));
  await one("the filter as an object", (_, r) => { r.reportFilter.parameters = {}; }, wrongKind(6, "ReportStructDto probe_full", "reportFilter.parameters", {}, "a text", "the report"));

  // a report that never opens
  await one("every column hidden", (c, r) => { for (const x of Object.values<Line>(c)) x.showInTable = false; delete r.reportFilter; }, dead("no column is shown"));
  await one("a column without a field type", (c) => { delete c.data.attribute.fieldType; }, dead("column data: no attribute.fieldType"));
  await one("a column without its place", (c) => { delete c.data.orderIndex; }, dead("column data: no orderIndex"));
  await one("a field the BO does not have", (c) => { c.data.attribute.fieldCode = "CREATED_AT"; }, dead("column data: probe_order has no field CREATED_AT (a system field is no column)"));
  await one("a link as a column", (c) => { c.data.attribute = { fieldCode: "client", fieldType: "BO" }; },
    dead('column data: a link is no column - take a field of the BO it leads to: its boCode, isNestedBo true, linkWithParentBo "probe_order__del__client"'));
  await one("a file as a column", (c) => { c.otvetstvennyi.attribute.fieldType = "FILE_UPLOAD"; }, dead("column otvetstvennyi: a FILE_UPLOAD is no column"));
  await one("a field of a linked BO without the link", (c) => { delete c.gorod.linkWithParentBo; delete c.gorod.isNestedBo; },
    dead('column gorod: a field of probe_client without isNestedBo and linkWithParentBo "<parent boCode>__del__<its link field>"'));
  await one("a link without its parent", (c) => { c.gorod.linkWithParentBo = "client"; }, dead('column gorod: linkWithParentBo "client" is not "<parent boCode>__del__<its link field>"'));
  await one("a link through a field that is none", (c) => { c.gorod.linkWithParentBo = "probe_order__del__status"; }, dead("column gorod: status of probe_order is no link"));
  await one("a number's total on a dropdown", (c) => { c.status.totalGroupType = "TOTAL"; }, dead("column status: TOTAL on a DROPDOWN_SINGLE, numbers only"));
  await one("a count on a dropdown", (c) => { c.status.totalGroupType = "UNIQUE_COUNT"; });
  await one("a total with a condition on a dropdown", (c) => { c.summa.totalFilter = c.summa.totalFilter.replace('"type":"INPUT_NUMBER"', '"type":"DROPDOWN_SINGLE"'); },
    dead("column summa: a total with a DROPDOWN_SINGLE condition - number, date and checkbox only"));
  await one("a named total with a condition on a text", (c) => { const t = Object.values<Line>(c.summa.numericTotalList)[0]; t.filter = t.filter.replace('"type":"INPUT_NUMBER"', '"type":"INPUT_TEXT"'); },
    dead("column summa: a total with a INPUT_TEXT condition - number, date and checkbox only"));
  await one("a sort by a column that is not there", (_, r) => { r.reportFilter.sortColumnCode = "amount"; }, dead("sorted by amount, no shown column"));
  await one("a sort by a hidden column", (c) => { c.summa.showInTable = false; }, dead("sorted by summa, no shown column"));
  await one("two conditions in one bracket", filter((ds, q) => { q.brackets[0].dynamicFilters.push(ds[1]); q.brackets.splice(1, 1); }),
    dead("a filter bracket with two conditions or a bracket inside - one condition each, side by side"));
  await one("a bracket inside a bracket", filter((_, q) => { q.brackets[0].brackets = q.brackets.splice(1, 1); }),
    dead("a filter bracket with two conditions or a bracket inside - one condition each, side by side"));
  await one("a condition without its field", filter((ds) => { ds[0].fieldId = ""; }), dead("filter condition status without fieldId"));

  // other than asked
  await one("two columns in one place", (c) => { c.data.orderIndex = c.status.orderIndex; }, odd("equal orderIndex, any order of the columns"));
  await one("a column without showInTable", (c) => { delete c.data.showInTable; }, odd("column data: no showInTable, so it is left out"));
  await one("a column without actual", (c) => { delete c.data.actual; }, odd("column data: no actual, so it is left out"));
  await one("a date as a text", (c) => { c.data.attribute.fieldType = "INPUT_TEXT"; }, odd("column data: fieldType INPUT_TEXT, the field is DATE - raw values or a report that never opens"));
  await one("a text under another text type", (c) => { c.nomer.attribute.fieldType = "TEXTAREA"; });
  await one("a link to another BO", (c) => { c.gorod.linkWithParentBo = "probe_order__del__responsible"; }, odd("column gorod: responsible of probe_order is no link to probe_client, the stand may take another"));
  await one("a sort without its direction", (_, r) => { delete r.reportFilter.sortType; }, odd("sortColumnCode without sortType, not sorted"));
  await one("a filter that is no JSON", (_, r) => { r.reportFilter.parameters = "status = new"; }, odd("reportFilter.parameters is no JSON text with brackets, not filtered"));
  await one("the screen's own spelling of the BO in the filter", filter((_, q) => { q.boId = "boId"; }), odd('"boId":"boId" in the filter, every later export leaves the report out - write "probe_order"'));
  await one("a condition with a field code for its id", filter((ds) => { ds[0].fieldId = "status"; }), odd("filter condition status: fieldId status is no field id, no rows"));
  await one("a condition without its column", filter((ds) => { delete ds[0].columnId; }), odd("filter condition Статус without columnId, ignored"));
  await one("a number with one end", filter((ds) => { ds[1].numberTo = null; }), odd("filter condition summa needs numberFrom ≤ numberTo, ignored"));
  await one("a number with the ends swapped", filter((ds) => { ds[1].numberFrom = 1000; ds[1].numberTo = 1; }), odd("filter condition summa needs numberFrom ≤ numberTo, ignored"));
  await one("a date without its start", filter((ds) => { ds[2].dateFrom = null; }), odd("filter condition data without dateFrom, ignored"));
  await one("an option by name", filter((ds) => { ds[0].value = "Новая"; }), odd("filter condition status: value Новая is no option id, no rows"));
  await one("an empty number, date and option need no value", filter((ds) => { for (const d of ds) { d.isEmptyValue = true; d.value = d.numberFrom = d.numberTo = d.dateFrom = null; } }));
  await one("a report in no list", (_, r) => { delete r.groupKey; }, odd("no groupKey, the report is in no list"));
  await one("a group key as the group's name", (_, r) => { r.groupKey = "Проба линт "; }, odd('groupKey "Проба линт ", must be "проба линт"'));
  await one("a lock without the viewers", (_, r) => { r.hasAccessRights = true; }, odd("hasAccessRights true without accessGroup, open to EVERYONE"));
  await add("report-alone", "the viewers without the lock", (l) => { report(l, "Proba_otch_t").hasAccessRights = false; }, [odd("accessGroup without hasAccessRights true, open to EVERYONE", "Proba_otch_t")]);
  const CLOSED = `REMINDER report Proba_otch_t: closed in the export, the lock is not whole here - the report stays closed; an opening the user asked for is "hasAccessRights": true, "accessGroup": {"denyAll": false, "view": {"denyAll": false}} ${SEE}`;
  const T = (l: Line[]) => report(l, "Proba_otch_t");
  await add("report-alone", "a lock without its top-level flag", (l) => { delete T(l).accessGroup.denyAll; },
    ['report Proba_otch_t: the report closed without the top-level "denyAll": true of the same struct - open to EVERYONE after the apply, though the constructor shows the lock (§7)']);
  await add("report-alone", "a lock left out of an amendment", (l) => { delete T(l).hasAccessRights; delete T(l).accessGroup; }, [CLOSED], [], true, []);
  await add("report-alone", "a lock switched off in an amendment", (l) => { T(l).hasAccessRights = false; }, [CLOSED], [], true, []);
  await add("report-alone", "an opening written out", (l) => { T(l).accessGroup = { denyAll: false, view: { denyAll: false } }; }, [], [], true, [CLOSED]);
  await one("defects of three kinds are three lines", (c, r) => { delete c.data.title; delete c.data.orderIndex; delete c.status.actual; delete r.groupKey; },
    none("column data: no title"), dead("column data: no orderIndex"), odd("column status: no actual, so it is left out; no groupKey, the report is in no list"));
  await one("switches written as words", (c, r) => { for (const x of Object.values<Line>(c)) for (const k of ["actual", "showInTable", "mainColumn", "isNestedBo"]) x[k] = String(x[k]); r.hasAccessRights = "false"; });

  // the group
  const group = (l: Line[]) => of(l, "ReportGroupStructDto");
  await add("report-bo", "the group's key as its name", (l) => { group(l).groupKey = "Проба линт"; }, [`report group «Проба линт»: groupKey "Проба линт", must be "проба линт" ${SEE}`]);
  await add("report-bo", "a group line with every key an export writes", (l) => { Object.assign(group(l), { nameEng: "Probe", nameKaz: "Сынақ", orderIndex: 5000 }); }, []);
  await add("report-bo", "no line of the group", without("ReportGroupStructDto"), [NO_GROUP]);
  await add("report-bo", "the general group needs no line", (l) => { const r = report(l); r.groupKey = "GENERAL"; r.groupIsGeneral = true; return without("ReportGroupStructDto")(l); }, []);

  // what the report shows of closed objects; BOs outside the file
  const rights = (l: Line[]) => of(l, "AccessStructDto"), closeBo: Edit = (l) => { Object.assign(rights(l).boAccessStruct.view, shut.view); };
  const closeField: Edit = (l) => { Object.assign(rights(l).fieldAccessStructMap.amount.accessGroupStruct.view, shut.view); };
  await add("report-bo", "an open report over a closed BO", closeBo, [shows("probe_order")]);
  await add("report-bo", "an open report over a closed field", closeField, [shows("probe_order.amount")]);
  await add("report-bo", "a closed report over a closed BO", (l) => { closeBo(l); Object.assign(report(l), { hasAccessRights: true, accessGroup: shut }); }, []);
  await add("report-bo", "a BO of the report left out of the file", (l) => l.filter((x) => x.code !== "probe_client"), [unchecked("probe_client")], [], false, []);
  await one("another field of the employee", (c) => { c.otvetstvennyi.attribute.fieldCode = "phone"; }, unchecked("Person"));

  // amendments: what the export carries is not asked about again
  const hide = on((c) => { c.summa.showInTable = false; }), DEFECT = dead("sorted by summa, no shown column"), title = on((_, r) => { r.reportName = "Заявки месяца"; });
  const both = (...edits: Edit[]): Edit => (l) => edits.reduce((x, e) => e(x) ?? x, l);
  await add("report-bo", "an amendment without the line of a group that is on the stand", both(title, without("ReportGroupStructDto")), [], [], true);
  await add("report-bo", "a new report in a group that is on the stand", (l) => [...without("ReportGroupStructDto")(l), { ...report(l), reportCode: "probe_new" }], [], [], true);
  await add("report-bo", "a defect the export has", hide, [], [], hide);
  await add("report-bo", "a defect the export has, the report amended", both(hide, title), [DEFECT], [], hide);
  await add("report-bo", "a defect the export has, a field the report does not show amended", both(hide, (l) => { bo(l, "probe_order").dynamicFields.is_urgent.label.rus = "Срочно"; }), [], [], hide);
  await add("report-bo", "a field a carried report shows taken away", (l) => { delete bo(l, "probe_client").dynamicFields.city; }, [dead("column gorod: probe_client has no field city (a system field is no column)")], [], true, []);
  await add("report-bo", "a link a carried report goes through turned to another BO", (l) => { bo(l, "probe_order").dynamicFields.client.boRefStruct.boInfo.code = "Person"; },
    [odd("column gorod: client of probe_order is no link to probe_client, the stand may take another")], [], true, []);
  await add("report-bo", "a carried report that shows what the export closes", closeBo, [], [], closeBo);
  await add("report-bo", "a carried report over a BO the file closes", closeBo, [shows("probe_order")], [], true, []);
  await add("report-alone", "one of two reports amended", (l) => { report(l, "Proba_portfeli").reportName = "Портфели"; }, [unchecked("probe_order, probe_client, probe_folder")], [], true);
  return out;
}

// Structure imports of the mock stand (tools/mock-stand.bun.ts): upload, analysis, the modes, apply and rollback, with everything a stand does
// to rights, tabs and fields without a word (MYBPM-UI-API.md §5, MYBPM-IMPORTS.md §8):
//   - a unit (group, user, department) without its record line leaves the right; an unknown one with a line is a conflict when the archive has a
//     rights line of a BO, and leaves the right of a menu item without a word when it has none;
//   - a unit line without the source ACCESS_RIGHTS / SETTINGS overwrites or creates the unit, and the rollback deletes it;
//   - a BO line opens to everyone the tabs of its TAB_GROUPs that the rights line has no rule for, and every system field it carries - a system
//     field `settleMs` later, and a rule saved before that is lost;
//   - the rule of a tab in a rights line acts only when the BO line carries the TAB_GROUP, otherwise it is ignored without a word;
//   - a menu line whose chosenAccessRight is not true opens the item; with true its accessGroup is the new view, without one the item keeps its viewers;
//     a folder (GROUP) never takes an accessGroup;
//   - the lock (chosenAccessRight) of a BO, a tab, a field and a menu item is the archive's after an apply and the former one after a rollback, whatever became of
//     the rule: a lock over a place open to everyone is the mark of a lost rule;
//   - a package of rights reaches every right its holders have on the BOs, and its rollback is exact;
//   - a rollback opens the tabs and system fields of a BO whose BO line it undoes (a tab whose rule came with the rights line stays as it stands), and
//     what else it writes back - a menu item with a BO; the BO's own actions and every field under a rights line - keeps only the units with a record line;
//     a folder stands as it is.
import { unzip } from "./zip.ts";

type Unit = { id: string; type: string; name: string; email?: string | null };
export type ImportBo = { id: string; code: string; name: string; boCategory: string; chosenAccessRight?: boolean; fields?: any[]; deleted?: boolean; kanban?: Record<string, any> };
/** What the importer reads and writes of the stand. `rights`: access groups by `bo:<bo>` | `f:<bo>:<field>` | `t:<bo>:<field>:<tab>` | `m:<item>`. */
export type World = {
  bos: Map<string, ImportBo>; byCode: (code: string) => ImportBo | undefined; org: Unit[]; nav: any[];
  rights: { read: (key: string) => any; set: (key: string, group: any) => void; open: (key: string, late?: boolean) => void; keys: () => string[] };
  nextId: (prefix: string) => string; fail: (message: string) => any; ring: (header: string, body: string) => void;
};

export const ACTIONS = ["all", "view", "edit", "create", "delete", "archive", "export", "duplicate", "add"];
const LETTERS: Record<string, string> = { G: "GROUP", P: "PERSON", D: "DEPARTMENT" };
/** The BO of each kind of unit: the code its record lines carry → what the stand calls it. */
export const UNIT_BOS: Record<string, { type: string; kind: string; boId: string; name: string }> = {
  Person: { type: "PERSON", kind: "PERSON", boId: "PERSONBO00000001", name: "Пользователи" },
  PersonGroup: { type: "GROUP", kind: "PERSON_GROUP", boId: "GROUPBO000000001", name: "Группы пользователей" },
  Department: { type: "DEPARTMENT", kind: "DEPARTMENT", boId: "DEPARTBO00000001", name: "Отделы" } };

type UnitLine = { type: string; id: string; name: string; boCode: string; compositeId: string; guarded: boolean };
type HolderRow = { rowId: string; boCode: string; name: string; existsOnTarget: boolean; holderMissing: boolean; anchorMissing: boolean; targetOnly: boolean; applyMode: string;
  place?: string; action: string; unit?: Unit };
type Undo = { bos: ImportBo[]; createdBos: string[]; items: any[]; createdItems: string[]; units: Unit[]; rights: Map<string, any> };
type Import = { status: string; fileName: string; description: string | null; removed?: boolean; lines: any[]; units: UnitLine[]; conflicts: Record<string, any>;
  instances: any[]; errors: any[]; rows: HolderRow[]; fieldModes: Map<string, string>; undo?: Undo };
type Rec = { id: string; code: string; line?: any; access?: any; menu?: any };

const dto = (l: any) => String(l["@class"]).split(".").pop()!;
const label = (x: any, code: string): string => x?.label?.rus ?? code;
const isClosed = (rule: any) => !!rule && !rule.accessForAll;
const same = (a: { type: string; id: string }, b: { type: string; id: string }) => a.type === b.type && a.id === b.id;

export function importer(w: World) {
  const imports = new Map<string, Import>();
  const open = () => [...imports].find(([, i]) => i.status === "ANALYZED");
  const canRollback = (id: string) => [...imports].filter(([, i]) => !i.removed && i.status === "APPLIED").pop()?.[0] === id;
  const logRow = (id: string) => { const i = imports.get(id)!; return { id, fileName: i.fileName, description: i.description, status: i.status, canRollback: canRollback(id), newerAppliedImportsCount: 0 }; };

  function upload(file: Uint8Array): string {
    const text = new TextDecoder().decode(unzip(file).find((e) => e.name.endsWith("/0000001.mybpm"))?.data);
    const lines = text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const units = lines.filter((l) => dto(l) === "ExportStructInstanceDto" && UNIT_BOS[l.boCode]).map((l): UnitLine => ({ type: UNIT_BOS[l.boCode].type, id: l.compositeId.slice(l.compositeId.indexOf("-") + 1),
      boCode: l.boCode, compositeId: l.compositeId, name: ["surname", "name"].map((k) => l.fieldMap?.[k]?.storedValue).filter(Boolean).join(" "),
      guarded: (l.sources ?? []).some((s: any) => ["ACCESS_RIGHTS", "SETTINGS"].includes(s.sourceType)) }));
    const id = w.nextId("IMP");
    imports.set(id, { status: "UPLOADED", fileName: "upload.mybpm.zip", description: null, lines, units, conflicts: {}, instances: [], errors: [], rows: [], fieldModes: new Map() });
    return id;
  }

  const recordsOf = (i: Import): Rec[] => {
    const bos = i.lines.filter((l) => dto(l) === "BoStructDto"), rights = i.lines.filter((l) => dto(l) === "AccessStructDto");
    return [...[...new Set([...bos.map((l) => l.code), ...rights.map((l) => l.boCode)])].map((code) => ({ id: `REC-${code}`, code, line: bos.find((l) => l.code === code), access: rights.find((l) => l.boCode === code) })),
      ...i.lines.filter((l) => dto(l) === "MenuItemStructDto").map((l) => ({ id: `REC-menu-${l.menuItemCode}`, code: l.menuItemCode, menu: l }))];
  };
  const tabsOf = (bo?: ImportBo) => (bo?.fields ?? []).filter((f) => f.type === "TAB_GROUP").flatMap((g) => (g.tabs ?? []).map((t: any) => ({ g, t })));
  const nativesOf = (bo: ImportBo) => (bo.fields ?? []).filter((f) => f.nativeFieldType);
  const onTab = (path: any) => ({ g, t }: any) => g.code === path.tabGroupCode && t.code === path.tabCode;
  /** Is there a rule for this tab in the rights line, and the BO line that lets it act? */
  const tabRule = (r: Rec, group: string, tab: string): any => r.line?.dynamicFields?.[group]?.fieldTabs?.[tab] && r.access?.fieldAccessStructMap?.[group]?.tabAccessStructMap?.[tab];

  // ── the analysis ──
  function analyze(i: Import) {
    const known = (u: UnitLine) => w.org.some((x) => same(x, u)), rights = i.lines.some((l) => dto(l) === "AccessStructDto");
    i.status = "ANALYZED";
    i.units.filter((u) => rights && u.guarded && !known(u)).forEach((u, n) => { i.conflicts[`CONFLICT${String(n + 1).padStart(8, "0")}`] = { isResolved: false,
      selectInstance: { boId: UNIT_BOS[u.boCode].boId, exportedOrgUnitType: u.type, exportedOrgUnitName: u.name, exportedOrgUnitId: `${u.type[0]}-${u.id}`, selectFromIds: [] } }; });
    i.instances = i.units.map((u) => ({ compositeId: u.compositeId, boCode: u.boCode, name: u.name, existsOnTarget: rights && u.guarded && known(u), applyMode: "CREATE_ONLY" }));
    for (const r of recordsOf(i).filter((x) => x.line)) {
      const tabs = tabsOf(w.byCode(r.code)), own = Object.entries<any>(r.line.dynamicFields ?? {});
      for (const [code, f] of own) {
        const path = f.tabCodePath;
        if (!path || tabs.some(onTab(path)) || own.some(([g, x]) => g === path.tabGroupCode && x.fieldTabs?.[path.tabCode])) continue;
        i.errors.push({ errorId: w.nextId("ERR"), errorType: "FIELD_TAB_NOT_FOUND", ownerBoInfo: { code: r.code, name: r.line.name?.rus }, newFieldInfo: { fieldCode: code, fieldName: label(f, code), type: f.type },
          tabGroupCode: path.tabGroupCode, tabCode: path.tabCode, tabApplyMode: "SKIP", selectedTabGroupCode: null, selectedTabCode: null,
          availableTabs: tabs.map(({ g, t }: any) => ({ tabGroupCode: g.code, tabGroupName: g.label, tabCode: t.code, tabName: t.label })) });
      }
    }
    i.rows = holderRows(i);
    for (const r of i.rows) if (r.holderMissing || r.anchorMissing) i.errors.push({ errorId: w.nextId("ERR"), ownerBoInfo: { code: r.boCode },
      errorType: r.anchorMissing ? "ACCESS_RIGHTS_BO_UNSATISFIED_DEPENDENCY" : "ACCESS_RIGHTS_ORG_UNIT_NOT_MAPPED" });
  }

  /** The rows of a package of rights: its own lines, then every right its holders have on the BOs of the stand and the package lacks. */
  function holderRows(i: Import): HolderRow[] {
    const lines = i.lines.filter((l) => dto(l) === "HolderAccessSliceDto");
    const rows = lines.map((l): HolderRow => {
      const bo = w.byCode(l.boCode), f = (bo?.fields ?? []).find((x) => x.code === l.fieldCode), t = f?.tabs?.find((x: any) => x.code === l.tabCode);
      const place = !bo ? undefined : l.placeKind === "BO" ? `bo:${bo.id}` : l.placeKind === "FIELD" ? f && `f:${bo.id}:${f.fieldId}` : l.placeKind === "TAB" ? t && `t:${bo.id}:${f.fieldId}:${t.id}` : undefined;
      const unit = w.org.find((u) => u.type === l.holderType && (l.holderKeyKind === "EMAIL" ? u.email : u.name) === l.holderKey);
      return { rowId: l.rowId, boCode: l.boCode, name: `${l.placeKind} · ${l.placeLabel} · ${l.accessType} · ${l.holderLabel}`, holderMissing: !unit, anchorMissing: !place, targetOnly: false, applyMode: "CREATE_ONLY",
        existsOnTarget: !!place && !!unit && isClosed(w.rights.read(place)[l.accessType]) && w.rights.read(place)[l.accessType].orgUnitRecordList.some((u: Unit) => same(u, unit)), place, action: l.accessType, unit };
    });
    const holders = rows.flatMap((r) => (r.unit ? [r.unit] : []));
    for (const key of lines.length ? w.rights.keys() : []) {
      const [kind, boId, fieldId, tabId] = key.split(":"), bo = w.bos.get(boId), f = bo?.fields?.find((x) => x.fieldId === fieldId);
      if (!bo || bo.deleted || kind === "m") continue;
      const place = kind === "bo" ? `BO · ${bo.name}` : kind === "f" ? `FIELD · ${f?.label}` : `TAB · ${f?.tabs?.find((x: any) => x.id === tabId)?.label}`, group = w.rights.read(key);
      for (const action of ACTIONS.filter((a) => isClosed(group[a]))) for (const unit of group[action].orgUnitRecordList as Unit[])
        if (holders.some((h) => same(h, unit)) && !rows.some((r) => r.place === key && r.action === action && r.unit && same(r.unit, unit)))
          rows.push({ rowId: w.nextId("ROW"), boCode: bo.code, name: `${place} · ${action} · ${unit.name}`, existsOnTarget: true, holderMissing: false, anchorMissing: false, targetOnly: true, applyMode: "UPSERT", place: key, action, unit });
    }
    return rows;
  }

  /** An access group of the archive as the stand holds it. `diff` = for the analysis: a unit without a line reads XXX, one under a conflict keeps the
   *  archive's id; otherwise as the apply writes it: the first is dropped, the second is the chosen unit. */
  function groupOf(i: Import, group: any, fields: any[], diff: boolean) {
    const unit = (key: string): Unit | undefined => {
      const type = LETTERS[key[0]], id = key.slice(2), line = i.units.find((u) => same(u, { type, id })), conflict = Object.values(i.conflicts).find((c) => c.selectInstance.exportedOrgUnitId === key);
      const chosen = w.org.find((u) => u.id === conflict?.chosen), own = w.org.find((u) => same(u, { type, id }));
      if (!diff) return line && (chosen ?? own);
      return { id, type, name: !line ? (type === "PERSON" ? "XXX XXX" : "XXX") : conflict ? chosen?.name ?? line.name : own?.name ?? line.name };
    };
    const newId = (code: string) => i.lines.filter((l) => dto(l) === "BoStructDto").map((l) => l.dynamicFields?.[code]?.newId).find(Boolean);
    const flags = (block: any) => Object.fromEntries(["content", "head", "author", "employees", "department", "parentDepartment", "childDepartment"].map((k) => [`accessFor${k[0].toUpperCase()}${k.slice(1)}`, !!block?.[k]]));
    return { useAll: false, ...Object.fromEntries(ACTIONS.map((k) => {
      const a = group?.[k];
      return [k, !a?.denyAll ? null : { accessForAll: false, participants: !!a.participants, authorsField: flags(a.authorsField), orgUnitRecordList: (a.orgUnitIds ?? []).map(unit).filter(Boolean),
        fromFields: Object.fromEntries(Object.entries(a.fromFields ?? {}).map(([code, v]) => [fields.find((f) => f.code === code)?.fieldId ?? newId(code) ?? code, flags(v)])) }];
    })) };
  }
  const onStand = (key?: string) => { const g = key ? w.rights.read(key) : {}; return { useAll: !key, ...Object.fromEntries(ACTIONS.map((k) => [k, isClosed(g[k]) ? g[k] : null])) }; };

  function record(i: Import, id: string) {
    const r = recordsOf(i).find((x) => x.id === id)!;
    if (r.menu) {
      const item = w.nav.find((m) => m.code === r.code);
      return { id, name: r.menu.menuItemName, oldBoName: item?.displayName ?? null, boCategory: null, code: r.code, structTypes: ["MENU"], structureInfo: null, accessRightsInfo: null,
        menuInfo: { type: r.menu.menuItemType, displayName: r.menu.menuItemName, boCode: r.menu.boCode, menuItemState: item ? "UPDATE" : "CREATE", changedAspects: ["access_rights", "bo_pages", "linked_bo"] } };
    }
    const bo = w.byCode(r.code), fields = bo?.fields ?? [], own = r.line?.dynamicFields ?? {}, rows = Object.entries<any>(r.access?.fieldAccessStructMap ?? {});
    // an import wrote P-<group id> into the rights: the stand cannot read the record of that BO any more
    if (bo && r.access && ACTIONS.some((a) => w.rights.read(`bo:${bo.id}`)[a]?.orgUnitRecordList?.some((u: Unit) => u.type === "PERSON" && w.org.some((g) => g.type === "GROUP" && g.id === u.id))))
      return w.fail("NoPersonWithId :: Не найден Пользователь");
    const info = (code: string) => ({ fieldCode: code, fieldName: label(own[code], code), isUnique: false, type: own[code].type });
    const change = (key: string | undefined, group: any) => ({ accessGroupChange: { before: onStand(key), after: groupOf(i, group, fields, true) }, fromFieldIdsChange: {} });
    return { id, name: r.line?.name?.rus ?? r.access.boName, oldBoName: bo?.name ?? null, boCategory: r.line?.category ?? r.access.boCategory, code: r.code, menuInfo: null,
      structTypes: [...(r.line ? ["STRUCTURE"] : []), ...(r.access ? ["ACCESS_RIGHTS"] : [])],
      structureInfo: !r.line ? null : { addedField: Object.keys(own).filter((c) => !fields.some((f) => f.code === c)).map(info), changedField: Object.keys(own).filter((c) => fields.some((f) => f.code === c)).map(info),
        untouchedFields: fields.filter((f) => f.type && !f.widgetType && !f.nativeFieldType && !own[f.code]).map((f) => ({ fieldCode: f.code, fieldName: f.label, type: f.type, mode: i.fieldModes.get(`${r.code}.${f.code}`) ?? "KEEP" })),
        addedBoTabs: [], addedWidgets: [], changedWidgets: [] },
      accessRightsInfo: !r.access ? null : { boAccessRightChange: change(bo && `bo:${bo.id}`, r.access.boAccessStruct),
        fieldAccessRightsChange: rows.filter(([, x]) => x.accessGroupStruct).map(([code, x]) => { const f = fields.find((y) => y.code === code), native = !!f?.nativeFieldType || code in (r.line?.nativeFields ?? {});
          return { ...change(f && `f:${bo!.id}:${f.fieldId}`, x.accessGroupStruct), fieldCode: code, fieldName: f?.label ?? label(own[code] ?? r.line?.nativeFields?.[code], code), fieldArchetype: native ? "NATIVE" : "DYNAMIC" }; }),
        tabAccessRightsChange: rows.flatMap(([code, x]) => Object.entries<any>(x.tabAccessStructMap ?? {}).filter(([tabCode]) => tabRule(r, code, tabCode)).map(([tabCode, group]) => { const at = tabsOf(bo).find(onTab({ tabGroupCode: code, tabCode }));
          return { ...change(at && `t:${bo!.id}:${at.g.fieldId}:${at.t.id}`, group), tabCode, tabName: at?.t.label ?? label(own[code]?.fieldTabs?.[tabCode], tabCode), tabGroupCode: code }; })) } };
  }

  // ── the apply ──
  /** Merges the fields of a BO line into the BO: codes match, tabs keep their ids; a field whose tab nobody has goes by the choice made for it. */
  function mergeFields(i: Import, bo: ImportBo, line: any) {
    const fields = (bo.fields ??= []), own = Object.entries<any>(line.dynamicFields ?? {}).sort(([, a], [, b]) => Number(b.type === "TAB_GROUP") - Number(a.type === "TAB_GROUP")); // the tab groups first
    const put = (code: string, x: any) => { const f = fields.find((y) => y.code === code); if (f) Object.assign(f, x); else fields.push({ fieldId: w.nextId("FLD"), code, ...x }); };
    for (const [code, f] of own) {
      const x: any = { label: label(f, code), type: f.type, boFieldArchetype: "DYNAMIC", chosenAccessRight: f.chosenAccessRight === true, gridPosition: f.gridPosition, ...(f.viewType && { viewType: f.viewType }) };
      if (f.type === "TAB_GROUP") {
        const old: any[] = fields.find((y) => y.code === code)?.tabs ?? [], sent = Object.entries<any>(f.fieldTabs ?? {});
        x.tabs = [...old.filter((t) => !f.fieldTabs?.[t.code]), ...sent.map(([c, t]) => ({ id: old.find((o) => o.code === c)?.id ?? w.nextId("TAB"), code: c, label: label(t, c), isDefault: !!t.isDefault, chosenAccessRight: t.chosenAccessRight === true }))];
      }
      const e = i.errors.find((y) => y.errorType === "FIELD_TAB_NOT_FOUND" && y.ownerBoInfo.code === line.code && y.newFieldInfo.fieldCode === code);
      if (e?.tabApplyMode === "SKIP") continue;
      if (e?.tabApplyMode === "CREATE") put(e.tabGroupCode, { label: e.tabGroupCode, type: "TAB_GROUP", boFieldArchetype: "DYNAMIC", tabs: [{ id: w.nextId("TAB"), code: e.tabCode, label: e.tabCode, isDefault: true }] });
      const path = e?.tabApplyMode === "USE_EXISTING" ? { tabGroupCode: e.selectedTabGroupCode, tabCode: e.selectedTabCode } : f.tabCodePath;
      put(code, { ...x, tabId: path ? tabsOf(bo).find(onTab(path))?.t.id : null });
    }
    for (const [native, f] of Object.entries<any>(line.nativeFields ?? {})) put(native, { fieldId: native /* the same on every BO, as on a stand */, nativeFieldType: native, boFieldArchetype: "NATIVE", label: label(f, native), gridPosition: f.gridPosition, chosenAccessRight: f.chosenAccessRight === true });
  }

  function apply(i: Import) {
    const undo: Undo = { bos: [], createdBos: [], items: [], createdItems: [], units: [], rights: new Map(w.rights.keys().map((k) => [k, w.rights.read(k)])) };
    for (const u of i.units.filter((x) => !x.guarded)) {
      const own = w.org.find((x) => same(x, u));
      if (own) own.name = u.name || own.name; else w.org.push({ id: u.id, type: u.type, name: u.name, email: null });
      undo.units.push({ id: u.id, type: u.type, name: u.name });
    }
    for (const r of recordsOf(i)) {
      if (r.menu) { applyMenu(i, r.menu, undo); continue; }
      let bo = w.byCode(r.code);
      if (bo) undo.bos.push(structuredClone(bo));
      else if (r.line) { bo = { id: w.nextId("BO"), code: r.code, name: "", boCategory: r.line.category, fields: [] }; w.bos.set(bo.id, bo); undo.createdBos.push(bo.id); }
      else continue; // a rights line of a BO nobody has
      if (r.line) {
        Object.assign(bo, { name: r.line.name?.rus ?? r.code, kanban: r.line.kanbanCardTemplates, chosenAccessRight: r.line.chosenAccessRight === true });
        mergeFields(i, bo, r.line);
        const gone = bo.fields!.filter((f) => i.fieldModes.get(`${r.code}.${f.code}`) === "DELETE");
        bo.fields = bo.fields!.filter((f) => !gone.includes(f));
        for (const f of gone) for (const m of w.nav.filter((x) => x.boPages?.kanbanFieldId === f.fieldId)) w.nav.splice(w.nav.indexOf(m), 1); // no rollback brings the item back
        openRules(bo, (g) => g.code in (r.line.dynamicFields ?? {}), (native) => native in (r.line.nativeFields ?? {}));
      }
      if (!r.access) continue;
      const write = (key: string, group: any) => w.rights.set(key, groupOf(i, group, bo!.fields!, false));
      write(`bo:${bo.id}`, r.access.boAccessStruct);
      for (const [code, x] of Object.entries<any>(r.access.fieldAccessStructMap ?? {})) {
        const f = bo.fields!.find((y) => y.code === code);
        if (!f) continue;
        if (x.accessGroupStruct && !(f.nativeFieldType && code in (r.line?.nativeFields ?? {}))) write(`f:${bo.id}:${f.fieldId}`, x.accessGroupStruct); // a system field of the BO line never gets its rule
        for (const t of f.tabs ?? []) { const group = tabRule(r, code, t.code); if (group) write(`t:${bo.id}:${f.fieldId}:${t.id}`, group); }
      }
    }
    for (const r of i.rows) if (r.place && r.unit && r.applyMode !== "IGNORE") {
      const group = w.rights.read(r.place), rule = group[r.action];
      if (!isClosed(rule)) continue; // a right added to an action open to everyone leaves it open
      const others = rule.orgUnitRecordList.filter((u: Unit) => !same(u, r.unit!));
      if (r.targetOnly && r.applyMode !== "UPSERT") continue;
      rule.orgUnitRecordList = r.targetOnly ? others : [...others, r.unit];
      w.rights.set(r.place, group);
    }
    Object.assign(i, { status: "APPLIED", undo });
  }

  function applyMenu(i: Import, m: any, undo: Undo) {
    let item = w.nav.find((x) => x.code === m.menuItemCode);
    if (item) undo.items.push(structuredClone(item));
    else { item = { id: w.nextId("MENU"), code: m.menuItemCode, parentId: null, bracketFilterId: null }; w.nav.push(item); undo.createdItems.push(item.id); }
    Object.assign(item, { type: m.menuItemType, displayName: m.menuItemName, iconName: m.iconName, orderIndex: m.orderIndex, boId: w.byCode(m.boCode)?.id });
    item.chosenAccessRight = m.chosenAccessRight === true;
    if (!item.chosenAccessRight) w.rights.open(`m:${item.id}`);
    else if (m.accessGroup && m.menuItemType !== "GROUP") w.rights.set(`m:${item.id}`, groupOf(i, m.accessGroup, [], false));
  }

  /** The rule as a rollback writes it back: only the units with a record line in the archive. */
  const narrowed = (i: Import, group: any) => {
    for (const a of ACTIONS) if (isClosed(group[a])) group[a].orgUnitRecordList = group[a].orgUnitRecordList.filter((u: Unit) => i.units.some((l) => same(l, u)));
    return group;
  };

  const openRules = (bo: ImportBo, tab: (g: any, t: any) => boolean, native: (code: string) => boolean) => {
    for (const { g, t } of tabsOf(bo)) if (tab(g, t)) w.rights.open(`t:${bo.id}:${g.fieldId}:${t.id}`);
    for (const f of nativesOf(bo)) if (native(f.nativeFieldType)) w.rights.open(`f:${bo.id}:${f.fieldId}`, true);
  };

  function rollback(i: Import) {
    const undo = i.undo!;
    for (const id of undo.createdBos) w.bos.delete(id);
    for (const id of undo.createdItems) w.nav.splice(w.nav.findIndex((m) => m.id === id), 1);
    for (const u of undo.units) w.org.splice(w.org.findIndex((x) => same(x, u)), 1);
    for (const old of undo.bos) {
      const r = recordsOf(i).find((x) => x.code === old.code)!;
      for (const e of i.errors) if (e.tabApplyMode === "CREATE" && e.ownerBoInfo.code === old.code) { // the group made for a field stays, the field goes
        const group = w.byCode(old.code)!.fields!.find((f) => f.code === e.tabGroupCode);
        if (group && !old.fields!.includes(group)) old.fields!.push(group);
      }
      w.bos.set(old.id, old);
      if (r.access) for (const [key, group] of undo.rights) if (key.split(":")[1] === old.id && key[0] !== "t") w.rights.set(key, narrowed(i, group));
      if (r.line) openRules(old, (g, t) => !tabRule(r, g.code, t.code), () => true);
    }
    for (const place of new Set(i.rows.flatMap((r) => r.place ?? []))) w.rights.set(place, undo.rights.get(place)); // a package comes back exactly
    for (const old of undo.items) {
      const key = `m:${old.id}`, group = undo.rights.get(key);
      w.nav.splice(w.nav.findIndex((m) => m.id === old.id), 1, old);
      if (old.type === "GROUP") continue; // the lock alone comes back
      if (old.chosenAccessRight && group) w.rights.set(key, narrowed(i, group)); else w.rights.open(key); // a rule saved without the lock counts as open
    }
    i.status = "ROLLED_BACK";
  }

  function preview(id: string) {
    const i = imports.get(id)!, { undo, rows } = i, bo = (b: ImportBo) => ({ category: b.boCategory === "BO_DICTIONARY" ? "DICTIONARY" : "BUSINESS_OBJECT", entityKind: null, code: `${b.code}#${b.boCategory === "BO_DICTIONARY" ? "DICTIONARY" : "BUSINESS_OBJECT"}`, name: b.name });
    const item = (m: any) => ({ category: "MENU", entityKind: null, code: `${m.code}#MENU`, name: m.displayName }), of = Object.values(UNIT_BOS);
    const restored = (b: ImportBo) => { const r = recordsOf(i).find((x) => x.code === b.code)!; return { ...bo(b), accessRightsBoChanged: r.access ? true : null, structTypes: [...(r.access ? ["ACCESS_RIGHTS"] : []), ...(r.line ? ["STRUCTURE"] : [])] }; };
    // a package: one item per right it changed
    const changed = rows.filter((r) => r.place && (r.targetOnly ? r.applyMode === "UPSERT" : !r.existsOnTarget && r.applyMode !== "IGNORE"))
      .map((r) => ({ category: "BUSINESS_OBJECT", entityKind: null, code: `holder-access:${r.rowId}`, name: r.name, structTypes: ["ACCESS_RIGHTS"] }));
    return { rollbackAvailable: true, canRollback: canRollback(id), newerAppliedImportsCount: 0,
      restoreItems: [...(undo?.bos ?? []).map(restored), ...changed, ...(undo?.items ?? []).map((m) => ({ ...item(m), structTypes: ["MENU"] }))].map((x) => ({ action: "RESTORE", ...x })),
      deleteItems: [...(undo?.createdBos ?? []).map((x) => bo(w.bos.get(x)!)), ...(undo?.createdItems ?? []).map((x) => item(w.nav.find((m) => m.id === x))),
        ...(undo?.units ?? []).map((u) => { const b = of.find((x) => x.type === u.type)!; return { category: "OTHER", entityKind: "BOI", code: u.id, name: b.name, parentId: b.boId }; })].map((x) => ({ action: "DELETE", ...x })) };
  }

  /** The routes `import-structure/*` and `v2/struct/conflict/*`, by their last segment. */
  return function route(name: string, params: any, body: any, file?: Uint8Array): any {
    const i = imports.get(params.importId ?? body.importId)!;
    switch (name) {
      case "load-import-state": { const o = open(); return { importExists: !!o, importId: o?.[0] ?? null, fileName: o?.[1].fileName ?? null }; }
      case "import-file": return open() ? w.fail("an import is already open") : upload(file!);
      case "insert-file-data": return w.nextId("PROC");
      case "analyze-file-data": analyze(i); w.ring("Анализ импорта завершен", "Перейдите к настройкам импорта/экспорта структуры"); return w.nextId("PROC");
      case "load-import-data": return { status: i?.status, error: null, conflicts: i?.conflicts ?? {} };
      case "load-select-instance-table": { const type = i.conflicts[params.conflictId ?? body.conflictId].selectInstance.exportedOrgUnitType;
        return { records: w.org.filter((u) => u.type === type).map((u) => ({ instanceId: u.id, values: [{ fieldId: "F_name", value: u.name, displayValue: u.name }], state: "ALL" })) }; }
      case "resolve-conflicts": for (const r of body) Object.assign(i.conflicts[r.conflictId], { isResolved: true, chosen: r.selectInstance.selectedBoiId }); return null;
      case "load-import-errors": return { errorRecords: i.errors, nextPageId: null };
      case "load-import-bo-infos": return recordsOf(i).map((r) => ({ importRecordId: r.id, name: r.line?.name?.rus ?? r.access?.boName ?? r.menu.menuItemName, boCategory: r.line?.category ?? r.access?.boCategory ?? null,
        structTypes: r.menu ? ["MENU"] : [...(r.access ? ["ACCESS_RIGHTS"] : []), ...(r.line ? ["STRUCTURE"] : [])] }));
      case "load-import-bo-record": return record(i, params.recordId);
      case "load-import-instances": {
        const codes = [...new Set(i.instances.map((x) => x.boCode))], bo = params.boCode || codes[0];
        return { businessObjects: codes.map((c) => ({ boCode: c, boName: c, instanceCount: i.instances.filter((x) => x.boCode === c).length })), instances: i.instances.filter((x) => x.boCode === bo) };
      }
      case "load-import-holder-access": {
        const codes = [...new Set(i.rows.map((r) => r.boCode))], bo = params.boCode || codes[0];
        return { businessObjects: codes.map((c) => ({ boCode: c, boName: w.byCode(c)?.name ?? c, instanceCount: i.rows.filter((r) => r.boCode === c).length })),
          rows: i.rows.filter((r) => r.boCode === bo).map(({ place, action, unit, ...r }) => r) };
      }
      case "save-import-instance-mode": case "save-import-holder-access-mode-for-bo": case "save-import-field-deletion-mode": case "save-import-tab-resolution":
        if (i.status !== "ANALYZED") return w.fail("import modes can be changed only before apply");
        if (name === "save-import-instance-mode") i.instances.find((x) => x.compositeId === params.compositeId)!.applyMode = params.applyMode;
        else if (name === "save-import-holder-access-mode-for-bo") for (const r of i.rows.filter((x) => x.boCode === params.boCode)) r.applyMode = params.applyMode; // an unknown code: nothing, no error
        else if (name === "save-import-field-deletion-mode") i.fieldModes.set(`${params.boCode}.${params.fieldCode}`, params.mode);
        else Object.assign(i.errors.find((e) => e.errorId === params.errorId)!, { tabApplyMode: params.applyMode, selectedTabGroupCode: params.selectedTabGroupCode ?? null, selectedTabCode: params.selectedTabCode ?? null });
        return name === "save-import-instance-mode" ? null : "";
      case "save-import-description": i.description = params.value; return null;
      case "apply-import":
        if (Object.values(i.conflicts).some((c) => !c.isResolved)) return w.fail("Conflicts have to be resolved before applying");
        apply(i); return { type: "APPLIED" };
      case "cancel-import": if (["ANALYZED", "UPLOADED"].includes(i.status)) i.status = "CANCELED"; return null;
      case "remove-import": i.removed = true; return null; // soft: load-import-data still answers
      case "load-import-rollback-preview": return preview(params.importId);
      case "rollback-import": rollback(i); return { type: "ROLLED_BACK" };
      case "load-import-file-records": return [...imports.keys()].filter((id) => !imports.get(id)!.removed).reverse().map(logRow);
    }
  };
}

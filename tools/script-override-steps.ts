/** Rows of test-mcp on the settings a script may override (tools/script-overrides.ts): every row of the list that a tool returns is asked
 *  for on the mock stand and must come back marked as a default; what no script changes comes back plain. */
import { SCRIPT_OVERRIDES, type RightsTarget } from "./script-overrides.ts";
import type { Step } from "./mcp-steps.ts";

const code = "mcp_probe_defaults", MANAGERS = { groups: ["Менеджеры"] };
const AT: Record<RightsTarget, object> = { bo: { code }, field: { code, field: "needed" }, tab: { code, tab: "Первая" }, menu: { menu: "Проба умолчаний" } };
const rights = SCRIPT_OVERRIDES.flatMap((o) => o.right ?? []), flags = SCRIPT_OVERRIDES.flatMap((o) => o.flag ?? []);
const marked = (target: string, action: string) => rights.some((r) => r.target === target && r.action === action);
/** Exactly the listed actions of a target are {default: …}, all the others are not. */
const onlyListed = (target: string) => (r: any) => Object.entries<any>(r.rights).every(([k, v]) => (Object.keys(v).join() === "default") === marked(target, k));
/** A field of the BO per flag, coded by the flag, with that flag alone on. */
const FLAG_CODES: Record<string, string> = Object.fromEntries(flags.map((f) => [f.name, f.name === "required" ? "needed" : `only_${f.name}`]));
const flagsMarked = (r: any) => flags.every((f) => { const row = r.fields.find((x: any) => x.code === FLAG_CODES[f.name]);
  return row?.[`${f.name}ByDefault`] === true && flags.every((g) => !(g.name in row) && (g === f || !(`${g.name}ByDefault` in row))); });

export const overrideSteps: Step[] = [
  ["bo_create", { group: "Бизнес-объект", name: "MCP probe defaults", code, window: false,
    fields: flags.map((f) => ({ label: f.name, type: "INPUT_TEXT", code: FLAG_CODES[f.name], tab: "Первая", [f.name]: true })) }, flagsMarked],
  ["bo_read", { code }, flagsMarked],
  ["menu_save", { create: [{ name: "Проба умолчаний", bo: code, icon: "gear" }] }, () => true],
  // every listed right: given in the form it is read in, read back marked, closed
  ...rights.flatMap(({ target, action }): Step[] => [
    ["rights_save", { ...AT[target], set: { [action]: { default: MANAGERS } } }, (r) => !r.mismatch?.length && r.was[action].default === "all" && Bun.deepEquals(r.rights[action], { default: MANAGERS })],
    ["rights_read", AT[target], (r) => Bun.deepEquals(r.rights[action], { default: MANAGERS })],
    ["rights_save", { ...AT[target], set: { [action]: "nobody" } }, (r) => !r.mismatch?.length && r.rights[action].default === "nobody"],
  ]),
  ...Object.entries(AT).map(([target, at]): Step => ["rights_read", at, onlyListed(target)]),
];

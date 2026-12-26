/** What the case sets of tools/lint-cases.ts are written with. */
export type LintCase = { name: string; base: string; jsonl: string; source?: string; add: string[]; gone: string[]; never?: string[] }; // never = the change moves other lines too: only check that `add` came and `never` did not
export type Line = Record<string, any>;
/** Changes the parsed lines in place or returns the lines to keep. */
export type Edit = (l: Line[]) => Line[] | void;

export const fixture = (name: string) => Bun.file(`${import.meta.dir}/fixtures/${name}.jsonl`).text();
export const cls = (l: Line) => String(l["@class"]).split(".").pop();
export const of = (l: Line[], c: string) => l.find((x) => cls(x) === c)!;
export const without = (c: string) => (l: Line[]) => l.filter((x) => cls(x) !== c);

/** The line of lintKinds (0.10c) about one value. */
export const wrongKind = (line: number, name: string, path: string, value: unknown, must: string, lost: string) =>
  `line ${line} (${name}): ${path} ${JSON.stringify(value).slice(0, 40)}, must be ${must} - the import drops the WHOLE line without a word: ${lost} (§8 "One value of the wrong kind")`;

/** The cases of one set and the function that adds one: `edit` makes the file out of the fixture; `source` = the export the file
 *  amends: `true` the untouched fixture, an edit what it makes of it. */
export function caseSet<Base extends string>() {
  const out: LintCase[] = [];
  async function add(base: Base, name: string, edit: Edit, lines: string[], gone: string[] = [], source: boolean | Edit = false, never?: string[]) {
    const text = await fixture(base);
    const make = (e: Edit) => { const l = text.trimEnd().split("\n").map((x) => JSON.parse(x) as Line); return (e(l) ?? l).map((x) => JSON.stringify(x)).join("\n") + "\n"; };
    out.push({ name, base, jsonl: make(edit), ...(source ? { source: source === true ? text : make(source) } : {}), add: lines, gone, ...(never ? { never } : {}) });
  }
  return { out, add };
}

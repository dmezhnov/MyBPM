// Every plugin manifest folder at the repository root (.claude-plugin, .codex-plugin, any future .<x>-plugin) is a
// client that installs this plugin; tools/plugin-clients.json holds its install and update commands. This check fails
// when a manifest folder has no row there, or a row's install command is missing from a text that tells users how
// to install (installIn) or its update command from a place that tells how to update (updateIn).
// Run: bun tools/plugin-clients-check.bun.ts [--root <dir>]   (exit 1 with the list of gaps)

import { DOCS, docText, referencesDir, type Doc } from "./docs.ts";

type Client = { dir: string; client: string; install: string[]; update: string[] };
type Table = { installIn: string[]; updateIn: string[]; clients: Client[] };

const i = Bun.argv.indexOf("--root");
const root = i > 0 ? Bun.argv[i + 1] : ".";
const table: Table = await Bun.file(`${root}/tools/plugin-clients.json`).json();

/** The manifest folders at the root: hidden folders named .<client>-plugin that hold a plugin.json. */
async function manifestDirs(): Promise<string[]> {
    const dirs = new Set<string>();
    for (const p of new Bun.Glob(".*-plugin/plugin.json").scanSync({ cwd: root, dot: true })) dirs.add(p.split("/")[0]);
    return [...dirs].sort();
}

/** A file's text; a platform document is glued from its reference files when they are there (it is built, not committed). */
async function textOf(f: string): Promise<string> {
    if (f in DOCS && (await Bun.$`test -d ${root}/${referencesDir(f as Doc)}`.nothrow().quiet()).exitCode === 0) return docText(f as Doc, undefined, root);
    return Bun.file(`${root}/${f}`).text();
}

const gaps: string[] = [];
for (const dir of await manifestDirs())
    if (!table.clients.some((c) => c.dir === dir)) gaps.push(`${dir}/plugin.json has no row in tools/plugin-clients.json`);
for (const c of table.clients) {
    if (!(await Bun.file(`${root}/${c.dir}/plugin.json`).exists())) gaps.push(`${c.client}: ${c.dir}/plugin.json does not exist`);
    for (const [cmds, files] of [[c.install, table.installIn], [c.update, table.updateIn]] as const)
        for (const f of files) {
            const text = await textOf(f);
            for (const cmd of cmds) if (!text.includes(cmd)) gaps.push(`${c.client}: ${f} lacks \`${cmd}\``);
        }
}
if (gaps.length) {
    console.error(`plugin clients: ${gaps.length} gap(s)\n- ${gaps.join("\n- ")}`);
    process.exit(1);
}
console.log(`plugin clients: ${table.clients.map((c) => c.client).join(", ")} - install and update named everywhere`);

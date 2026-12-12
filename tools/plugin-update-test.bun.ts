// The plugin_update tool of the mybpm-stand MCP server on each way a copy is installed, against a local
// "latest release" (version 99.0.0 and dist/mcp/mybpm-stand.mcpb): a Claude Code registry copy runs the two
// `claude plugin` commands (a fake claude that logs its arguments), a Codex copy the two `codex plugin`
// commands, a checkout fast-forwards, an unzipped .mcpb is
// written over, a Claude Desktop extension only gets the steps, and the latest copy changes nothing.
// Run: bun tools/plugin-update-test.bun.ts   (needs mcp/mybpm-stand.cjs and dist/mcp/mybpm-stand.mcpb; exit 1 on a failure)

import { $ } from "bun";

const ROOT = `${process.cwd()}/dist/plugin-update-test`;
const SERVER = "mcp/mybpm-stand.cjs";
const MCPB = "dist/mcp/mybpm-stand.mcpb";

const failures: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) failures.push(what); };

const release = Bun.serve({
    port: 0,
    fetch(req) {
        const path = new URL(req.url).pathname;
        if (path === "/latest/plugin.json") return Response.json({ version: "99.0.0" });
        if (path === "/release/mybpm-stand.mcpb") return new Response(Bun.file(MCPB));
        return new Response("not found", { status: 404 });
    },
});
const base = `http://127.0.0.1:${release.port}`;
const env = { ...Bun.env, HOME: `${ROOT}/home`, MYBPM_LATEST_URL: `${base}/latest/plugin.json`, MYBPM_RELEASE_URL: `${base}/release`,
    MYBPM_CLAUDE_BIN: `${ROOT}/fake-claude`, MYBPM_CODEX_BIN: `${ROOT}/fake-codex`, CLAUDE_CODE_ENTRYPOINT: "cli" };

/** Call plugin_update on the server copy at `server`; the parsed result or the error text. */
async function update(server: string, extra: Record<string, string> = {}): Promise<any> {
    const r = await $`bun tools/mcp-client.bun.ts call plugin_update {} --server ${server} --json`.env({ ...env, ...extra }).nothrow().quiet();
    const row = JSON.parse(r.stdout.toString() || "[]")[0];
    if (!row?.result) failures.push(`plugin_update on ${server}: ${r.stdout}${r.stderr}`);
    return row?.result ?? {};
}

/** A copy of the server with a plugin.json (or an .mcpb manifest.json) of version 1.0.0 beside it. */
async function copyAt(dir: string, manifest: ".claude-plugin/plugin.json" | "manifest.json"): Promise<string> {
    const serverDir = manifest === "manifest.json" ? `${dir}/server` : `${dir}/mcp`;
    await $`mkdir -p ${serverDir} ${dir}/.claude-plugin`.quiet();
    await Bun.write(`${serverDir}/mybpm-stand.cjs`, Bun.file(SERVER));
    await Bun.write(`${dir}/${manifest}`, JSON.stringify({ name: "mybpm", version: "1.0.0" }));
    return `${serverDir}/mybpm-stand.cjs`;
}

await $`rm -rf ${ROOT} && mkdir -p ${ROOT}/home`.quiet();
await Bun.write(`${ROOT}/fake-claude`, `#!/bin/sh\necho "$@" >> ${ROOT}/claude.log\n`);
await $`chmod +x ${ROOT}/fake-claude`.quiet();
await Bun.write(`${ROOT}/fake-codex`, `#!/bin/sh\necho "$@" >> ${ROOT}/codex.log\n`);
await $`chmod +x ${ROOT}/fake-codex`.quiet();

// 1. Claude Code registry: both commands, in order; the block names the restart
{
    const server = await copyAt(`${ROOT}/home/.claude/plugins/cache/mybpm/mybpm/1.0.0`, ".claude-plugin/plugin.json");
    const r = await update(server);
    const log = (await Bun.file(`${ROOT}/claude.log`).exists()) ? await Bun.file(`${ROOT}/claude.log`).text() : "";
    check(r.updated === true && r.to === "99.0.0", `registry: updated ${JSON.stringify(r)}`);
    check(log === "plugin marketplace update mybpm\nplugin update mybpm@mybpm\n", `registry: claude was called with ${JSON.stringify(log)}`);
    check(/updated: 1\.0\.0 → 99\.0\.0/.test(r.block ?? "") && /restart Claude Code/.test(r.block ?? ""), `registry: block ${JSON.stringify(r.block)}`);
    // the same copy from Claude Desktop in Code mode: the restart is Desktop's
    const d = await update(server, { CLAUDE_CODE_ENTRYPOINT: "claude-desktop" });
    check(/quit Claude Desktop fully/.test(d.block ?? ""), `registry, Desktop Code mode: block ${JSON.stringify(d.block)}`);
    // a failing claude: the error carries its exit code and stderr
    await Bun.write(`${ROOT}/failing-claude`, "#!/bin/sh\necho 'marketplace mybpm not found' >&2\nexit 3\n");
    await $`chmod +x ${ROOT}/failing-claude`.quiet();
    const f = await $`bun tools/mcp-client.bun.ts call plugin_update {} --server ${server} --json`.env({ ...env, MYBPM_CLAUDE_BIN: `${ROOT}/failing-claude` }).nothrow().quiet();
    check(/exit 3/.test(f.stdout.toString()) && /marketplace mybpm not found/.test(f.stdout.toString()), `registry, failing claude: ${f.stdout}`);
}

// 1b. Codex plugin cache: both codex commands, in order; the copy holds a .git (Codex clones the marketplace),
// which must not be taken for a checkout
{
    const dir = `${ROOT}/home/.codex/plugins/cache/mybpm/mybpm/1.0.0`;
    const server = await copyAt(dir, ".claude-plugin/plugin.json");
    await $`git init -q ${dir}`.quiet();
    const r = await update(server);
    const log = (await Bun.file(`${ROOT}/codex.log`).exists()) ? await Bun.file(`${ROOT}/codex.log`).text() : "";
    check(r.updated === true && r.to === "99.0.0", `codex: updated ${JSON.stringify(r)}`);
    check(log === "plugin marketplace upgrade mybpm\nplugin add mybpm@mybpm\n", `codex: codex was called with ${JSON.stringify(log)}`);
    check(/restart Codex/.test(r.block ?? ""), `codex: block ${JSON.stringify(r.block)}`);
}

// 2. a checkout: git pull --ff-only takes the new commit
{
    const origin = `${ROOT}/origin`, clone = `${ROOT}/checkout`;
    await $`git init -q -b main ${origin} && git -C ${origin} -c user.name=t -c user.email=t@t commit -q --allow-empty -m one`.quiet();
    await $`git clone -q ${origin} ${clone}`.quiet();
    await $`git -C ${origin} -c user.name=t -c user.email=t@t commit -q --allow-empty -m two`.quiet();
    const server = await copyAt(clone, ".claude-plugin/plugin.json");
    const r = await update(server);
    const [head, want] = [(await $`git -C ${clone} rev-parse HEAD`.text()).trim(), (await $`git -C ${origin} rev-parse HEAD`.text()).trim()];
    check(r.updated === true && head === want, `checkout: updated ${JSON.stringify(r)}, HEAD ${head} vs origin ${want}`);
}

// 3. a server unzipped from the .mcpb: the release is written over its folder
{
    const dir = `${ROOT}/unzipped`;
    const server = await copyAt(dir, "manifest.json");
    const r = await update(server);
    const after = (await Bun.file(`${dir}/manifest.json`).json()).version;
    const shipped = JSON.parse(await $`unzip -p ${MCPB} manifest.json`.text()).version;
    check(r.updated === true && after === shipped, `unzipped: updated ${JSON.stringify(r)}, manifest.json ${after} vs the .mcpb ${shipped}`);
}

// 4. a Claude Desktop extension: nothing changes, the steps are given
{
    const dir = `${ROOT}/home/Claude Extensions/mybpm-stand`;
    const server = await copyAt(dir, "manifest.json");
    const r = await update(server);
    const after = (await Bun.file(`${dir}/manifest.json`).json()).version;
    check(r.updated === false && after === "1.0.0" && /download .*mybpm-stand\.mcpb, open it and Install/.test(r.block ?? ""), `extension: ${JSON.stringify(r)}`);
}

// 5. the latest copy: nothing to do
{
    const server = await copyAt(`${ROOT}/latest`, ".claude-plugin/plugin.json");
    await Bun.write(`${ROOT}/latest/.claude-plugin/plugin.json`, JSON.stringify({ name: "mybpm", version: "99.0.0" }));
    const r = await update(server);
    check(r.updated === false && /is the latest release/.test(r.why ?? ""), `latest: ${JSON.stringify(r)}`);
}

release.stop(true);
if (failures.length) {
    console.error(`plugin_update: ${failures.length} failure(s)\n- ${failures.join("\n- ")}`);
    process.exit(1);
}
console.log("plugin_update: registry (CLI, Desktop Code mode, a failing claude), Codex, checkout, unzipped .mcpb, Desktop extension, latest — OK");

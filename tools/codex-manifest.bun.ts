// .codex-plugin/plugin.json from .claude-plugin/plugin.json.
//
// Codex reads a plugin's .codex-plugin/plugin.json before .claude-plugin/plugin.json, does
// not expand ${CLAUDE_PLUGIN_ROOT}, and starts a stdio MCP server in the session's folder
// unless the server has a "cwd", which it resolves against the plugin root (Codex 0.175.0).
// So each agent gets its own manifest, and the Codex one is derived: every
// "${CLAUDE_PLUGIN_ROOT}/" becomes "./", every stdio server gets cwd "." and Claude's icon
// becomes interface.logo and interface.composerIcon.
// Run: bun tools/codex-manifest.bun.ts [--check]
// (--check exits 1 when the committed file differs from what this would write).

export const CLAUDE_MANIFEST = ".claude-plugin/plugin.json";
export const CODEX_MANIFEST = ".codex-plugin/plugin.json";

export function codexManifest(claudeManifestText: string): string {
    const rooted = (value: unknown): unknown =>
        typeof value === "string"
            ? value.replaceAll("${CLAUDE_PLUGIN_ROOT}/", "./")
            : Array.isArray(value)
              ? value.map(rooted)
              : value !== null && typeof value === "object"
                ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rooted(v)]))
                : value;
    const manifest = JSON.parse(claudeManifestText) as Record<string, unknown>;
    const servers = rooted(manifest.mcpServers) as Record<string, Record<string, unknown>> | undefined;
    const inPluginRoot = (server: Record<string, unknown>) => ("command" in server ? { ...server, cwd: server.cwd ?? "." } : server);
    const mcpServers = servers === undefined ? undefined : Object.fromEntries(Object.entries(servers).map(([name, server]) => [name, inPluginRoot(server)]));
    // Codex draws a plugin icon from interface.logo / interface.composerIcon, Claude from icon
    const icon = typeof manifest.icon === "string" ? manifest.icon : undefined;
    const out = { ...manifest, mcpServers, ...(icon === undefined ? {} : { interface: { ...(manifest.interface as object | undefined), logo: icon, composerIcon: icon } }) };
    const text = JSON.stringify(out, null, 2) + "\n";
    if (text.includes("CLAUDE_PLUGIN_ROOT")) throw new Error(`${CLAUDE_MANIFEST}: \${CLAUDE_PLUGIN_ROOT} left outside mcpServers or not followed by "/"`);
    return text;
}

if (import.meta.main) {
    const want = codexManifest(await Bun.file(CLAUDE_MANIFEST).text());
    if (Bun.argv.includes("--check")) {
        const file = Bun.file(CODEX_MANIFEST);
        const have = (await file.exists()) ? await file.text() : "";
        if (have !== want) {
            console.error(`${CODEX_MANIFEST} is stale against ${CLAUDE_MANIFEST} — run mise run codex-manifest and commit`);
            process.exit(1);
        }
    } else {
        await Bun.write(CODEX_MANIFEST, want);
        console.log(CODEX_MANIFEST);
    }
}

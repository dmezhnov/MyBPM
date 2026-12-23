# MyBPM plugin

Knowledge and tools for an AI assistant working with the MyBPM low-code platform.

- **mybpm-imports** (skill; its reference files glued = `MYBPM-IMPORTS.md`): build what you feed a stand - a structure archive
  `.mybpm.zip` (business objects, fields, layout, dictionaries, processes, rights, menu, kanban), a Block IDE
  script, an xlsx of records - and check an archive with the form lint, a script with the script lint.
- **mybpm-stand** (skill; its reference files glued = `MYBPM-UI-API.md`): drive a running stand through its `/web/v2` API and UI.
- **mybpm-stand MCP server** (`mcp/mybpm-stand.cjs`, Node >= 18 or Bun): the stand recipes as tools - import,
  export, constructor, rights, menu, records, xlsx, scripts, processes, the bell. Stand accounts are added on the
  server's own local page; passwords never pass through the chat.

## Install

Every release carries `mybpm-plugin.zip` (the whole plugin), `mybpm-imports.zip` and `mybpm-stand.zip` (one skill
each with its reference files) and `mybpm-stand.mcpb` (the server alone).

- **Claude Code:** `claude plugin marketplace add dmezhnov/MyBPM`, `claude plugin install mybpm@mybpm`, restart.
- **Claude Desktop:** Customize → Plugins → «+ Add» → Add marketplace `dmezhnov/MyBPM`, then Discover → «+» on
  Mybpm; or Upload plugin with `mybpm-plugin.zip`.
- **ChatGPT:** on the web, Plugins → Skills → upload the two skill zips; the desktop app, Plugins → Add → Upload
  plugin archive → `mybpm-plugin.zip`.
- **Codex:** `codex plugin marketplace add dmezhnov/MyBPM`, `codex plugin add mybpm@mybpm`, start a new session.
- **Cursor, VS Code and other MCP clients:** register `node <path>/mybpm-stand.cjs` as a stdio server (the tools
  only, no skills).

Details per client: `MYBPM-UI-API.md` §0U.8. A newer release is noticed by the server, and the assistant updates
the plugin itself where a program can (tool `plugin_update`).

## Reporting

A stand that behaves unlike the documents, a gap in them, a missing tool or a plugin bug goes to this repository's
issues (tool `platform_report` prefills the form). Issues are about this plugin, not about the MyBPM platform.

## Development

The documentation is written in `skills/<skill>/references/*.md`; `mise run docs-build` glues each skill's files
into `MYBPM-IMPORTS.md` / `MYBPM-UI-API.md` at the root (not committed on `test`; CI commits them to `main`). Work
on branch `test`. `mise test` runs every check CI runs (skill anchors and reference files, the generated lints and their Python ports, the MCP server against
a mock stand, the plugin zip). `mise run plugin-zip`, `mise run skills-zip` and `mise run mcp-pack` build the release
files into `dist/`.

## Publishing

Changes reach `main` only through `mise publish <version> "<message>"`: it runs `mise test`, writes the version into
`.claude-plugin/plugin.json`, commits and pushes to `test`; `.github/workflows/publish.yml` reruns the tests there
and, when green, merges `test` into `main`, adds a commit with the built root documents, tags it `v<version>` and
creates the release with the files above.

## License

MIT, see `LICENSE`.

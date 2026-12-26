# MyBPM platform notes

This repository is **documentation about the MyBPM low-code platform, written for an AI to act on**,
plus the `tools/` that were built while verifying it. It is not tied to any one installation: hosts and
companies appear as placeholders (`<stand>`, `<company-a>` …), never by a customer name.

**The documents describe the latest implementation of the platform — no dates or times in them.** No
«confirmed on 2026-…», no «(2026-09-30, `<stand>`)» after a fact, no history of when something was
found or corrected: a fact is stated as it holds now, and a superseded one is rewritten, not annotated.
Dates belong in memory and git history only.

**No evidence in the documents either.** They say WHAT holds and WHAT TO DO, never how it was found
out: no probe or round-trip narratives, no «verified on `<company-a>` by exporting and re-importing…», no
sample-file names, no «the user confirmed». A fact carries its `[C]`/`[I]`/`[U]` mark and nothing else;
the proof goes into memory (`docs-evidence-archive`) or stays in git.

## Platform knowledge
Everything lives in two documents — read the relevant one before relying on a fact, and write NEW
platform facts into them (marked `[C]` confirmed / `[I]` inferred / `[U]` unverified), not into memory:

- `MYBPM-IMPORTS.md` — everything you FEED a stand, one part per artefact
  format: I the structure archive `.mybpm.zip` (BOs, fields, layout,
  dictionaries, references, access DTOs, import semantics), II Block IDE scripts
  (JSON schema, paste protocol, runtime semantics, business processes), III the
  xlsx of records (sheet format, resolution rules, merge, destructive risks).
  Three independent cookbooks: §0, §0S, §0X.
- `MYBPM-UI-API.md` — the running stand: `/web/v2` API, access rights, menus,
  the routes that deliver those artefacts (structure import §5, records §6),
  kanban, HTML sanitizer, xlsx/Drive tooling, browser-automation traps.
  One cookbook: §0U.

Rule of thumb: **format → `MYBPM-IMPORTS.md`, transport → `MYBPM-UI-API.md`.**

**Each document is written as the reference files of its skill and only built whole**: `skills/mybpm-imports/references/*.md`
glued in name order = `MYBPM-IMPORTS.md`, `skills/mybpm-stand/references/*.md` = `MYBPM-UI-API.md`. Edit the
reference files, never the root documents: `mise run docs-build` builds them, they are not committed on `test`, and CI
commits them to `main` after a green run. A file stays under 95k chars (~25k tokens; `mise run skills-check` fails
over it): a part that grows past it is split at a `### ` heading into a new file whose name keeps the order
(`NN-<section>-<slug>.md`; `05a-…` sorts between `05-…` and `06-…`). **The links at the top of a
reference file are generated** (`mise run skills-gen`, from the «§5h», «0.10», «R3» its text names) and are not part of the
document: never edit them, write the section in the text. A number may exist in both documents, so a section of the other
one is written right after its name: «`MYBPM-UI-API.md` §5». Tools read a document through
`docText()` of `tools/docs.ts`, never the root file.

`tools/` holds the generators, validators and API clients used to confirm those facts; each file says at
the top what it does and how to run it. The stand host is always passed in — none of them has a default.

## Skills
The repository is also a Claude Code plugin (`.claude-plugin/`) with two skills that carry the documents as their
reference files: `skills/mybpm-imports` → `MYBPM-IMPORTS.md`, `skills/mybpm-stand` → `MYBPM-UI-API.md`. Each
`SKILL.md` holds a generated list of its reference files with the headings in each (`mise run skills-gen`) and routes
to headings by their literal text, so **after adding, renaming or renumbering a heading or a file run
`mise run skills-gen` and `mise run skills-check`**. `mise run skills-zip` packs `dist/skills/<name>.zip`
(SKILL.md + references/ + scripts) for upload to claude.ai.

The skill ships the form lint twice: `scripts/lint-archive.js` is GENERATED from the `function lint…` blocks of
`MYBPM-IMPORTS.md` (`lintArchive` in 0.10, `lintReports` in 0.10b and `lintKinds` in 0.10c, which it calls; `mise run skills-gen`; tools take them through
`lintSource()` of `tools/docs.ts`), `scripts/lint_archive.py` is a HAND port for chats with Python
but no JavaScript. The file of 0.10 is near its size limit: a new group of rules is a function and a section of its own, like 0.10b,
and passes `err` a second argument, what the line is about, so an amendment folds it (0.10 «How to run it»).
**A new key in 0.4b carries the mark of its kind** (`?`, `#`, `~`, `{}`, `[]`, `=SET`, none = a text): `lintKinds` checks every value by it, no rule of its own is needed.
**After any change of a lint block port it into `lint_archive.py`, run
`mise run lint-parity` (both lints on fuzzed archives, outputs must be equal) and set the
`# lintArchive sha256:` marker to the hash `mise test` prints** — `mise test` fails while the marker is stale.
JS behaviour that differs between engines (a sort whose comparator may return NaN) is made deterministic in
the document first, then ported.

The script lint (rules of `MYBPM-IMPORTS.md` 0S for a Block IDE script) has ONE source, `tools/lint-script.js`: `mise run skills-gen`
builds `scripts/lint-script.js` of the skill from it, `tools/validate-script.bun.ts` and the MCP (`script_write` warnings) import it,
`scripts/lint_script.py` is its HAND port. **After any change of it port it into `lint_script.py`, run `mise run lint-script-parity` and set
the `# lintScript sha256:` marker to the hash `mise run test-lint-script` prints**; then `mise run mcp-build`. A rule changed in the text of 0S is changed there too.

**Releases go through `mise publish <version> "<message>"`, never a direct push to `main`**: it runs
`mise test`, writes the version into `.claude-plugin/plugin.json`, commits everything and pushes to
`test`; `.github/workflows/publish.yml` reruns `mise test` there and, only if green, merges `test` into
`main` with a commit of the built root documents (via the `RELEASE_SSH_KEY` deploy key) and creates the release
`v<version>` with the skill zips. `main` is therefore not a fast-forward of `test`: **work and publish on the local
branch `test`** (`mise publish` refuses any other branch).
**English for everything the repository shows**: the README, the GitHub «About» description and every commit
message (the `mise publish` message included, so the release notes are English too).
**Every release takes in the open Renovate PRs first**: before `mise publish`, `gh pr list --author app/renovate`;
merge each one into `test` (`gh pr merge <n> --merge`), then `git pull origin test` into the local branch, so the
release run of `mise test` is their check (the PRs have no CI of their own). A PR that breaks the run is closed with
the reason, not left hanging. Versions change only through these PRs, never by hand.
**After every publish the installed plugin must be updated** so the user has the latest skills at once:
`mise publish` does it itself after a green CI run (`claude plugin marketplace update mybpm` +
`claude plugin update mybpm@mybpm`); if the task stopped before that, run both commands by hand, then
tell the user to restart Claude Code (a plugin update applies on restart).

## Working copy
Folders of concrete projects built on the platform may sit beside these documents in a working copy.
They are **not part of this repository** (see `.gitignore`): each has its own repository and its own
memory. Nothing project-specific — customer names, stand hosts, record data — belongs in the two
documents above.

The memory of this folder
(`~/.claude/projects/-home-dmezhnov-programming-MyBPM/memory/`) keeps only
decisions, the queue of unverified facts and project status; its index is
imported below. Project decisions and status go into the project's own memory.

@~/.claude/projects/-home-dmezhnov-programming-MyBPM/memory/MEMORY.md

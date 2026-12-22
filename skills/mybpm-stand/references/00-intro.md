# MyBPM stand — browser UI and REST API reference

**STOP — read before you act.** This file is about 5000 lines and the user's spec may be several pages. Read
the spec in full — every page, every table — and the whole of §0U down to and including «0U.6 Self-check
before you say it worked» BEFORE the first call — and before asking anything. **If you read in chunks (a
`limit` of a few hundred lines), ONE chunk is never enough:** call the reader again with `offset` = the line
after the last one you got, until that heading has scrolled past. A PDF read by page ranges: up to its last page. Every endpoint, payload key and enum value you
send is printed in this document (or found by 0U.3) — copy it; a name that merely looks right is invented,
and the stand answers it with an error or silently ignores it.

How to drive a running MyBPM stand: the `/web/v2` REST envelope and the endpoints found so far (access
rights, menus, kanban), the constructor/registry UI screens behind them, **record (instance) import and
export through Excel**, the HTML sanitizer, and the tooling around all of it (xlsx patching, Google Drive,
browser automation).

The FORMAT of everything you feed a stand — the structure archive, Block IDE scripts and the xlsx of
records — → `MYBPM-IMPORTS.md`. This document is the transport and the stand itself.

**If your task is «do something on a live stand», read §0U and nothing else.** It is a self-contained
cookbook: how to authenticate, one complete request with its complete answer, how to find an endpoint
this document does not list, and then a numbered recipe with literal payloads per task (create a BO of
any of the five kinds, import a structure archive, hand out rights, build a menu, import records from
Excel, export). Sections 1–12 are the material for non-trivial cases; §0U is
enough to drive a stand. Its counterparts for files are `MYBPM-IMPORTS.md` §0 (archives), §0S (Block
IDE scripts) and §0X (records in xlsx) — the four cookbooks are independent, read the one you need.

**Placeholders.** This document describes the PLATFORM, not one installation of it, so every host and
company name is replaced by a placeholder: `<stand>` is the host of a MyBPM stand (an archive never
carries it — the user is the only source, §0U.1), `<company-a>` … `<company-d>` are companies
(tenants), and `<COMPANY_A>` is the `companyCode` of `<company-a>`.
`<company-a>` and `<company-c>` live on the same `<stand>`. Where a fact depends on WHICH installation
it came from, the origin mark carries the platform build instead of a name. The document describes the
LATEST platform implementation, so it carries no dates.

**A tenant's display name and its `companyCode` are different strings** `[C]`
(`GET /web/v2/auth/load-auth-info` → `{companyId:"…", companyCode:"<COMPANY_A>", …}`): a company
answers a code that may look nothing like its name. Do not take that code for a second company.

**Status markers**: `[C]` confirmed on a stand, `[I]` inferred, `[U]` unverified.

**Report to the repository: the stand did otherwise, the document is silent, a tool is missing or broken.**
One issue per fact (per tool), in the same reply that met it — not at the end of the task, not when the user reminds you:

- `discrepancy` — the stand did otherwise than this document says;
- `doc-gap` — this document does not say how the platform behaves, and you had to find it out by a probe (a probe
  BO, a browser run, a write rolled back); give what was measured, where in the document the fact belongs, and
  `[C]` / `[I]` on each claim;
- `missing-tool` — the task needed an action on the stand that no tool of the `mybpm-stand` MCP server does, and you
  worked around it (a raw `stand_call`, your own HTTP script, a browser run, an archive built for one field); give the
  action, the workaround's calls and answers, and the tool you propose (name, parameters, what it returns, whether
  it writes);
- `plugin-bug` — a tool, the lint or a script of the plugin broke its own contract: ignored a declared parameter,
  returned other than its description promises, failed on a valid input, passed what the stand rejects.

First check the CURRENT documents and tool list: a fact or a tool that is there is your miss, not a report. Only on the
latest release (the plugin version — the SKILL.md beside this file names it, so does the MCP server — equals
`version` of `.claude-plugin/plugin.json` on `main` of `dmezhnov/MyBPM`; an older copy → update and re-check
first, it may be fixed). Search the open reports of the kind first
(`https://github.com/dmezhnov/MyBPM/issues?q=is:issue+label:<label>`) — a known one gets a comment, not a twin.
De-identified: placeholders (`<stand>`, `<company-a>`, `<user>`) for every host, company, login and person, no
record data. Show the user the text and get their OK — the repository is public. The issue form takes its fields
from the URL: `https://github.com/dmezhnov/MyBPM/issues/new?template=<form>&title=…&<field>=…&version=…`
(URL-encoded, under ~7 500 characters; `document=MYBPM-UI-API.md` for this document); the user opens it and presses
«Submit new issue» under their own GitHub account.

| Kind | Form, label | Fields |
|---|---|---|
| `discrepancy` | `platform-discrepancy.yml`, `platform-discrepancy` | `document`, `heading`, `mark` (`[C]`, `[I]`, `[U]`, `none`), `doc_says`, `stand_did`, `repro` |
| `doc-gap` | `doc-gap.yml`, `doc-gap` | `document`, `heading`, `question`, `measured`, `proposal` |
| `missing-tool` | `missing-tool.yml`, `missing-tool` | `action`, `workaround`, `proposal` |
| `plugin-bug` | `plugin-bug.yml`, `plugin-bug` | `tool`, `call`, `expected`, `actual`, `where` |

**The issue is about this plugin, not the platform**: it goes to the plugin's repository `dmezhnov/MyBPM` (the two
documents, the skills, the lint, the MCP tools), never to the MyBPM vendor. A platform defect is filed here only as
what the plugin must document or work around; reporting it to the vendor is the user's own business.

The `mybpm-stand` MCP server's `platform_report` (`kind` = the first column) builds that URL and refuses a text
that names the user's own stands or accounts.

---


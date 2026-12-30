/**
 * The mybpm-stand MCP server: a running MyBPM stand behind task-level tools (MYBPM-UI-API.md «0U.8»).
 *
 * Local stdio only — the stand token never leaves the machine. `mise run mcp-build` bundles this file into
 * mcp/mybpm-stand.cjs, which runs under any Node >= 18 (Claude Desktop ships its own) and under Bun; the
 * Claude Code plugin starts it from plugin.json, Claude Desktop from the .mcpb that `mise run mcp-pack` builds.
 *
 * Started with arguments it is a one-shot terminal command instead: `<tool> --arg value …` runs one tool and
 * prints its result (`mise run stand` wraps it; `list` / `<tool> help` print the tools / a tool's arguments).
 *
 * Node built-ins (`node:fs`, `node:child_process`, `node:zlib` …) instead of Bun's API: the bundle runs under
 * plain Node in Claude Desktop, where Bun does not exist.
 *
 * Accounts — a login on a stand host; several may be kept, all equal (none is the default):
 *   ~/.config/mybpm/tokens/<host>/<login>.token  — the session token: added on the accounts page (stand_accounts)
 *                                                  or by `mise run stand-login <host> <login>`
 *   ~/.config/mybpm/accounts.json                — per account its name, the stand's origin, who logged in, remember
 *   the OS secret store                           — the password of an account saved with «Запомнить пароль» (on by
 *                                                  default): Linux Secret Service (secret-tool), macOS Keychain
 *                                                  (security), Windows DPAPI (~/.config/mybpm/secrets/<host>/<login>.dpapi)
 *   MYBPM_STAND + MYBPM_TOKEN (+ MYBPM_LOGIN)     — one more account from the environment (tests, a one-off)
 *   MYBPM_SECRETS_FILE=<file>                    — tests only: remembered passwords in this plain JSON file, not the OS store
 *   MYBPM_TRACE=<file>                           — append every stand call (path, params, body, answer; cut) as a JSON line
 * The password goes from the accounts page to the stand and, when remembered, to the OS secret store — never to a plain
 * file. An expired session of a remembered account is renewed by itself: the server logs in again and repeats the call;
 * otherwise the user logs in on that page again. A password is a tool argument only in stand_account_save, which takes
 * local stands (localhost) alone; a token is never a tool argument or a tool result.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, rmdirSync, writeFileSync, appendFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { inflateRawSync } from "node:zlib";
import { unzip, zip } from "../tools/zip.ts";
import { cellOf as cellRuleOf, cellTable, loneColsOf, maxColsOf, minColsOf, rowsOf, type CellRule } from "../tools/cell-table.ts";
import { lintScript } from "../tools/lint-script.js";
import { defaultsNote, flagsByDefault, rightByDefault, type RightsTarget } from "../tools/script-overrides.ts";
import ICONS from "../tools/menu-icons.json";
import { PAGE_HTML } from "./accounts-page.ts";

// ── accounts ─────────────────────────────────────────────────────────────────────────────────────────────

// The folder of the running file. Not `__dirname`: `bun build` replaces it by the build machine's absolute path.
const HERE = dirname(realpathSync(process.argv[1]));
const CONFIG = join(homedir(), ".config", "mybpm");
const TOKENS = join(CONFIG, "tokens");
const BOOK = join(CONFIG, "accounts.json");
const CACHE = join(homedir(), ".cache", "mybpm");
const env = process.env;

/** `mybpm.example.com`, `https://mybpm.example.com/` → origin; a bare host means https. */
function origin(stand: string): string {
  const s = stand.trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(s) ? s : `https://${s}`;
}
const hostKey = (stand: string) => origin(stand).replace(/^https?:\/\//, "");
/** The folder of a host's tokens: the `:` of a port is not allowed in a Windows file name. */
const hostDir = (o: string) => hostKey(o).replace(/:/g, "_");

type Meta = { origin?: string; name?: string; fio?: string; email?: string; companyCode?: string; savedAt?: string; remember?: boolean };
type Book = { accounts: Record<string, Meta> }; // key = `<hostDir>/<login>`
type Cred = { key: string; origin: string; login: string; name?: string; token?: string; file?: string; meta: Meta };

function readBook(): Book {
  try { const b = JSON.parse(readFileSync(BOOK, "utf8")); return { accounts: b.accounts ?? {} }; }
  catch { return { accounts: {} }; }
}
function writeBook(b: Book) {
  mkdirSync(CONFIG, { recursive: true });
  writeFileSync(BOOK, JSON.stringify(b, null, 1) + "\n", { mode: 0o600 });
}

function accounts(): Cred[] {
  const book = readBook(), out: Cred[] = [];
  if (env.MYBPM_STAND && env.MYBPM_TOKEN) {
    const o = origin(env.MYBPM_STAND), login = env.MYBPM_LOGIN ?? "";
    out.push({ key: `${hostDir(o)}/${login}`, origin: o, login, token: env.MYBPM_TOKEN, meta: {} });
  }
  if (existsSync(TOKENS))
    for (const dir of readdirSync(TOKENS)) {
      let files: string[] = [];
      try { files = readdirSync(join(TOKENS, dir)); } catch { continue; }
      for (const f of files) {
        const key = `${dir}/${f.slice(0, -6)}`;
        if (!f.endsWith(".token") || out.some((c) => c.key === key)) continue;
        const meta = book.accounts[key] ?? {};
        out.push({ key, origin: meta.origin ?? origin(dir), login: f.slice(0, -6), name: meta.name, file: join(TOKENS, dir, f), meta });
      }
    }
  return out;
}

const label = (c: Cred) => `${c.name ? `«${c.name}» ` : ""}${hostKey(c.origin)} / ${c.login || "?"}`;
const listed = (cs: Cred[]) => cs.map(label).join("; ");
const NO_ACCOUNTS = "no stand accounts yet — call stand_accounts and give the user its link to a local page where they log in " +
  "(the password goes to that page, never to the chat); do not open their browser unasked";

/** Which account a call goes to: `stand` is an account name or a host; nothing named = the only account there is. */
function pickStand(stand?: string, login?: string): Cred {
  const all = accounts();
  if (!all.length) throw new Error(NO_ACCOUNTS);
  if (!stand && !login) {
    if (all.length === 1) return all[0];
    throw new Error(`several accounts — ask the user which one to work with (unless they said it in this conversation) and pass \`stand\` on every call: ${listed(all)}`);
  }
  const hits = matchAccounts(all, stand, login);
  if (hits.length === 1) return hits[0];
  throw new Error(`several accounts match — pass \`login\`: ${listed(hits)}`);
}

/** The accounts a `stand` (an account name, else a host) and a `login` name; none matching is an error naming the known ones. */
function matchAccounts(all: Cred[], stand?: string, login?: string): Cred[] {
  const want = stand?.trim().toLowerCase();
  let hits = !want ? all : all.filter((c) => c.name?.trim().toLowerCase() === want);
  if (want && !hits.length) hits = all.filter((c) => hostKey(c.origin).toLowerCase() === hostKey(want));
  if (login) hits = hits.filter((c) => c.login.toLowerCase() === login.trim().toLowerCase());
  if (!hits.length) throw new Error(`no account ${[stand, login].filter(Boolean).join(" / ")} — known: ${listed(all)}. ` +
    "A new one is added with stand_accounts (the user logs in on a local page).");
  return hits;
}

const tokenOf = (c: Cred) => (c.token ?? readFileSync(c.file!, "utf8")).trim().replace(/^"|"$/g, "");

/** Stand exceptions with a known cause: the error carries what to do instead. A new one is a row here. */
const STAND_ERROR_HINTS: [RegExp, string][] = [
  [/there is no boi table for BO with type: BO_PANEL/, "a panel (BO_PANEL) has no registry: its record is per user and its id IS the user's personId (stand_list) — read it with record_read { code, id: personId }"],
];

class StandError extends Error {
  constructor(public errorType: string, message: string) {
    const hint = STAND_ERROR_HINTS.find(([re]) => re.test(message))?.[1];
    super(`${errorType}: ${message}${hint ? ` — ${hint}` : ""}`);
  }
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

async function passwordLogin(o: string, login: string, password: string): Promise<string> {
  const r = await fetch(`${o}/web/v2/auth/v3/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ useParamsFromBody: true, params_Lr1oSgwPR8: null, body_o1nhHUG480: {
      "dXNlcm5hbWU=": b64(login), "cGFzc3dvcmQ=": b64(password), timeOffsetZoneInMinutes: -300,
      timezoneRegion: "Asia/Almaty", clientType: "WEB", userAgent: "mybpm-stand MCP", pushToken: null, clientVersion: "" } }),
  });
  const body = await r.json().catch(() => null);
  if (typeof body !== "string") throw new StandError(body?.errorType ?? `HTTP ${r.status}`, body?.message ?? "login failed");
  return body;
}

async function authInfo(o: string, token: string): Promise<any> {
  const r = await fetch(`${o}/web/v2/auth/load-auth-info`, { headers: { token }, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => null);
  if (!j || typeof j !== "object" || "errorType" in j || !j.email) throw new StandError(j?.errorType ?? `HTTP ${r.status}`, j?.message ?? "no session");
  return j;
}

const tokenFile = (key: string) => join(TOKENS, `${key}.token`);

// ── remembered passwords: the OS secret store, keyed by the account key `<hostDir>/<login>`

const SERVICE = "mybpm-stand";
const run = (cmd: string, args: string[], input?: string) =>
  execFileSync(cmd, args, { input: input ?? "", timeout: 15000, stdio: ["pipe", "pipe", "pipe"] }).toString();
// Windows: DPAPI through PowerShell — the blob is readable only by this Windows user; UTF-8 both ways, the password on stdin
const PS_UTF8 = "[Console]::InputEncoding=[Text.Encoding]::UTF8;[Console]::OutputEncoding=[Text.Encoding]::UTF8;";
const ps = (script: string, input: string) => run("powershell", ["-NoProfile", "-NonInteractive", "-Command", PS_UTF8 + script], input).replace(/\r?\n$/, "");
const dpapiFile = (key: string) => join(CONFIG, "secrets", `${key}.dpapi`);

const secrets = {
  /** Keep the password; throws when the store is missing or refuses. */
  put(key: string, label: string, password: string) {
    if (env.MYBPM_SECRETS_FILE) {
      let all: Record<string, string> = {};
      try { all = JSON.parse(readFileSync(env.MYBPM_SECRETS_FILE, "utf8")); } catch {}
      all[key] = password;
      writeFileSync(env.MYBPM_SECRETS_FILE, JSON.stringify(all), { mode: 0o600 });
    } else if (process.platform === "win32") {
      const blob = ps("$p=[Console]::In.ReadToEnd(); ConvertTo-SecureString $p -AsPlainText -Force | ConvertFrom-SecureString", password);
      mkdirSync(dirname(dpapiFile(key)), { recursive: true });
      writeFileSync(dpapiFile(key), blob, { mode: 0o600 });
    } else if (process.platform === "darwin") {
      // `security` takes the password only as an argument (-w without a value reads the terminal, not stdin)
      run("security", ["add-generic-password", "-U", "-s", SERVICE, "-a", key, "-l", label, "-w", password]);
    } else run("secret-tool", ["store", "--label", label, "service", SERVICE, "account", key], password);
  },
  /** The remembered password, or undefined. */
  get(key: string): string | undefined {
    try {
      if (env.MYBPM_SECRETS_FILE) return JSON.parse(readFileSync(env.MYBPM_SECRETS_FILE, "utf8"))[key];
      if (process.platform === "win32")
        return ps("$b=[Console]::In.ReadToEnd().Trim(); $s=ConvertTo-SecureString $b; " +
          "[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))", readFileSync(dpapiFile(key), "utf8")) || undefined;
      if (process.platform === "darwin") return run("security", ["find-generic-password", "-s", SERVICE, "-a", key, "-w"]).replace(/\n$/, "") || undefined;
      return run("secret-tool", ["lookup", "service", SERVICE, "account", key]) || undefined;
    } catch { return undefined; }
  },
  drop(key: string) {
    try {
      if (env.MYBPM_SECRETS_FILE) {
        const all = JSON.parse(readFileSync(env.MYBPM_SECRETS_FILE, "utf8"));
        delete all[key];
        writeFileSync(env.MYBPM_SECRETS_FILE, JSON.stringify(all), { mode: 0o600 });
      } else if (process.platform === "win32") rmSync(dpapiFile(key), { force: true });
      else if (process.platform === "darwin") run("security", ["delete-generic-password", "-s", SERVICE, "-a", key]);
      else run("secret-tool", ["clear", "service", SERVICE, "account", key]);
    } catch {} // nothing kept is not an error
  },
};
const storeName = () => env.MYBPM_SECRETS_FILE ? "MYBPM_SECRETS_FILE" : process.platform === "win32" ? "Windows DPAPI"
  : process.platform === "darwin" ? "macOS Keychain" : "Secret Service (secret-tool)";

/** An expired session of a remembered account: log in with the kept password and keep the new token. */
async function relogin(c: Cred): Promise<{ ok: boolean; error?: string }> {
  if (!c.file || !c.meta.remember) return { ok: false };
  const password = secrets.get(c.key);
  if (!password) return { ok: false, error: `the password is not in the ${storeName()} any more` };
  try {
    writeFileSync(c.file, await passwordLogin(c.origin, c.login, password), { mode: 0o600 });
    return { ok: true };
  } catch (e: any) { return { ok: false, error: `the remembered password did not log in (${e.message})` }; }
}

/** localhost, 127.x, ::1 — a stand on this machine, where stand_account_save may take a password. */
const isLocal = (o: string) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/i.test(hostKey(o));

/** Add an account or change one (`was` = its key): with a password logs in and keeps the new token. */
async function saveAccount(a: { was?: string; stand?: string; login?: string; password?: string; name?: string; remember?: boolean }) {
  const stand = a.stand?.trim() ?? "", login = a.login?.trim() ?? "";
  if (!stand || !login) throw new Error("стенд и логин обязательны");
  if (/[\\/]/.test(login)) throw new Error("логин не может содержать / или \\");
  const o = origin(stand), key = `${hostDir(o)}/${login}`, name = a.name?.trim() || undefined, book = readBook();
  if (name && Object.entries(book.accounts).some(([k, m]) => k !== key && k !== a.was && m.name?.toLowerCase() === name.toLowerCase()))
    throw new Error(`название «${name}» уже занято`);
  let meta: Meta = { ...(book.accounts[a.was ?? key] ?? book.accounts[key] ?? {}), origin: o, name };
  const remember = a.remember !== false; // on by default
  let rememberError: string | undefined;
  if (a.password) {
    const token = await passwordLogin(o, login, a.password).catch((e) => {
      throw e instanceof StandError && e.errorType === "SecurityError" ? new Error(`стенд не принял логин или пароль (${e.message})`) : e;
    });
    const me = await authInfo(o, token).catch(() => ({}));
    mkdirSync(join(TOKENS, hostDir(o)), { recursive: true });
    writeFileSync(tokenFile(key), token, { mode: 0o600 });
    meta = { ...meta, fio: me.fio, email: me.email, companyCode: me.companyCode, savedAt: new Date().toISOString() };
    if (remember)
      try { secrets.put(key, `MyBPM ${hostKey(o)} / ${login}`, a.password); meta.remember = true; }
      catch (e: any) { meta.remember = false; rememberError = `пароль не запомнен — ${storeName()} недоступно: ${String(e.message).split("\n")[0]}`; }
  } else if (!existsSync(tokenFile(key))) throw new Error("нужен пароль: такой учётки ещё нет, или изменены стенд или логин");
  if (!remember) { secrets.drop(key); meta.remember = false; }
  else if (!a.password && !meta.remember) rememberError = "пароль не запомнен — чтобы запомнить, введите его";
  const before = accounts();
  book.accounts[key] = meta;
  if (a.was && a.was !== key) {
    const old = before.find((c) => c.key === a.was);
    if (old?.file) dropFiles(old);
    secrets.drop(a.was);
    delete book.accounts[a.was];
  }
  writeBook(book);
  return { key, name, stand: hostKey(o), login, fio: meta.fio, email: meta.email, companyCode: meta.companyCode,
    remembered: !!meta.remember, ...(rememberError ? { rememberError } : {}) };
}

function dropFiles(c: Cred) {
  rmSync(c.file!, { force: true });
  try { rmdirSync(dirname(c.file!)); } catch {} // only when empty
}

async function removeAccount(c: Cred) {
  if (!c.file) throw new Error(`${label(c)} comes from MYBPM_STAND / MYBPM_TOKEN of the server's environment — remove it there`);
  // end the session on the stand too (GET v2/auth/logout); an unreachable stand does not block the removal
  await fetch(`${c.origin}/web/v2/auth/logout`, { headers: { token: tokenOf(c) }, signal: AbortSignal.timeout(5000) }).catch(() => {});
  dropFiles(c);
  secrets.drop(c.key);
  const book = readBook();
  delete book.accounts[c.key];
  writeBook(book);
  return { removed: label(c) };
}

async function checkAccount(c: Cred, details = false): Promise<{ alive: boolean; error?: string; relogged?: boolean; me?: any; [k: string]: any }> {
  let relogged = false;
  try {
    const me = await authInfo(c.origin, tokenOf(c)).catch(async (e) => {
      // a dead session of a remembered account: log in again by itself
      const r = await relogin(c);
      if (!r.ok) throw r.error ? new Error(`${e.message}; ${r.error}`) : e;
      relogged = true;
      return authInfo(c.origin, tokenOf(c));
    });
    if (c.file) {
      const book = readBook();
      book.accounts[c.key] = { ...(book.accounts[c.key] ?? { origin: c.origin }), fio: me.fio, email: me.email, companyCode: me.companyCode };
      writeBook(book);
    }
    const again = relogged ? { relogged } : {};
    if (details) return { alive: true, me, ...again };
    return { alive: true, fio: me.fio, email: me.email, companyCode: me.companyCode, ...again };
  } catch (e: any) { return { alive: false, error: e.message }; }
}

function accountRows() {
  return accounts().map((c) => ({ key: c.key, name: c.name ?? null, stand: hostKey(c.origin), origin: c.origin, login: c.login,
    fio: c.meta.fio ?? null, companyCode: c.meta.companyCode ?? null, savedAt: c.meta.savedAt ?? null,
    remember: c.meta.remember ?? null, via: c.file ? "token file" : "MYBPM_TOKEN" }));
}

const byKey = (key: string) => {
  const c = accounts().find((x) => x.key === key);
  if (!c) throw new Error("нет такой учётки — обновите страницу");
  return c;
};

// ── the accounts page: a local form, so a password goes from the user's browser to this server, never via the model

let pageUrl: string | undefined;

function accountsPage(): Promise<string> {
  if (pageUrl) return Promise.resolve(pageUrl);
  // the secret in the path keeps other local processes and web pages (a cross-origin POST) out
  const secret = randomBytes(16).toString("hex");
  return new Promise((ok, fail) => {
    const srv = createServer(async (req, res) => {
      const reply = (code: number, body: unknown, type = "application/json") => {
        res.writeHead(code, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" });
        res.end(typeof body === "string" ? body : JSON.stringify(body));
      };
      const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!path.startsWith(`/${secret}/`)) return reply(404, "not found", "text/plain");
      const route = path.slice(secret.length + 2);
      try {
        if (req.method === "GET" && route === "") return reply(200, PAGE_HTML, "text/html");
        if (req.method !== "POST" || !String(req.headers["content-type"]).startsWith("application/json")) return reply(405, { error: "POST JSON only" });
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const a = raw ? JSON.parse(raw) : {};
        switch (route) {
          case "api/list": return reply(200, accountRows());
          case "api/save": return reply(200, await saveAccount(a));
          case "api/remove": return reply(200, await removeAccount(byKey(a.key)));
          case "api/check": return reply(200, await checkAccount(byKey(a.key)));
        }
        return reply(404, { error: "no such route" });
      } catch (e: any) { return reply(400, { error: e.message }); }
    });
    srv.on("error", fail);
    srv.listen(0, "127.0.0.1", () => {
      srv.unref();
      ok((pageUrl = `http://127.0.0.1:${(srv.address() as any).port}/${secret}/`));
    });
  });
}

function openBrowser(url: string): boolean {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]]
    : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try {
    spawn(cmd as string, args as string[], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
    return true;
  } catch { return false; }
}

// ── the transport (MYBPM-UI-API.md 0U.2) ─────────────────────────────────────────────────────────────────

type Stand = { c: Cred; call: (path: string, params?: unknown, body?: unknown) => Promise<any>;
  get: (path: string) => Promise<any>; upload: (path: string, file: Uint8Array, name: string, form?: Record<string, string>) => Promise<any>;
  bytes: (path: string, params?: unknown, body?: unknown) => Promise<{ data: Uint8Array; name: string }>;
  download: (path: string) => Promise<{ data: Uint8Array; name: string }> };

function parse(text: string): any {
  if (!text) return null;
  let out: any = text;
  try { out = JSON.parse(text); } catch {}
  if (out && typeof out === "object" && !Array.isArray(out) && ("errorType" in out || "className" in out))
    throw new StandError(out.errorType ?? out.className, String(out.message ?? "").slice(0, 600));
  return out;
}

const stand = (args: { stand?: string; login?: string }): Stand => standOf(pickStand(args.stand, args.login));

const reloginHow = (c: Cred) => isLocal(c.origin)
  ? "a local stand: stand_account_save logs in again (ask the user for the password if you do not have it), or stand_accounts"
  : "call stand_accounts and give the user its link to log in again («Изменить» on that account); the password goes to that page, not to the chat";

// trap 108: for ~5.5 s after a portion save or a BO code save the stand checks the structure against the BO as it was —
// a tab just added is unknown, the code of a tab just deleted is taken, an edit of a field just added (also a composite
// attribute added after a code save) is lost, the BO code can fall back to the generated one, the registry still has
// its old columns. So each of those writes opens a window per stand (5362–5745 ms measured, hence 7 s), every later
// structure write waits it out, and a tool returns only once it is over (settleAll).
const SETTLE_MS = Number(process.env.MYBPM_SETTLE_MS ?? 7000);
const OPENS_WINDOW = /\/(save-business-object-portion|save-business-object-code)$/;
const settleUntil = new Map<string, number>();
const STRUCTURE_WRITE = /^v2\/(?!business-object-instance\/|id-loader\/)[^/]+\/(save|update|delete|create|add|remove|rename|set|change|move)-/;
const settle = async (origin: string) => { const ms = (settleUntil.get(origin) ?? 0) - Date.now(); if (ms > 0) await sleep(ms); };
const settleAll = () => Promise.all([...settleUntil.keys()].map(settle));

/** At most MYBPM_PARALLEL (default 6, as a browser per host) requests in flight per stand: a tool that fans out over a
 *  list (versions, fields, records) queues here instead of bursting the stand's proxy into 502 / 504. */
const PARALLEL = Math.max(1, Number(process.env.MYBPM_PARALLEL ?? 6));
const inFlight = new Map<string, { n: number; queue: (() => void)[] }>();
async function limited<T>(origin: string, job: () => Promise<T>): Promise<T> {
  const slot = inFlight.get(origin) ?? inFlight.set(origin, { n: 0, queue: [] }).get(origin)!;
  if (slot.n >= PARALLEL) await new Promise<void>((go) => slot.queue.push(go));
  else slot.n++;
  try { return await job(); }
  finally { const next = slot.queue.shift(); if (next) next(); else slot.n--; }
}

function standOf(c: Cred): Stand {
  const url = (p: string) => `${c.origin}/web/${p.replace(/^\/?(web\/)?/, "")}`;
  const envelope = (params: unknown, body: unknown) =>
    JSON.stringify({ useParamsFromBody: true, params_Lr1oSgwPR8: params ?? {}, body_o1nhHUG480: body ?? {} });
  // a SecurityError is either a missing right or a dead session: the session is asked to tell them apart
  // a dead session of a remembered account logs in again inside checkAccount, and the call is repeated once
  async function send(make: (token: string) => Promise<Response>): Promise<Response> {
    // the slot is held until the answer is read: the stand is busy with a request until then
    const [r, body] = await limited(c.origin, async () => { const r = await make(tokenOf(c)); return [r, await r.clone().text()] as const; });
    if (!/"errorType"\s*:\s*"SecurityError"/.test(body)) return r;
    const chk = await checkAccount(c);
    if (!chk.alive) throw new Error(`the session of ${label(c)} has expired${chk.error ? ` (${chk.error})` : ""} — ` + reloginHow(c));
    return chk.relogged ? make(tokenOf(c)) : r;
  }
  const text = async (r: Response) => {
    const t = await r.text();
    if (!r.ok && !t.includes("errorType")) throw new StandError(`HTTP ${r.status}`, t.slice(0, 300));
    return parse(t);
  };
  return {
    c,
    call: async (p, params, body) => {
      const cut = (v: unknown) => { const s = JSON.stringify(v) ?? ""; return s.length > 4000 ? s.slice(0, 4000) + "…" : s; };
      const route = p.replace(/^\/?(web\/)?/, "");
      if (STRUCTURE_WRITE.test(route)) await settle(c.origin);
      const r = text(await send((token) =>
        fetch(url(p), { method: "POST", headers: { "Content-Type": "application/json", token }, body: envelope(params, body) })));
      if (OPENS_WINDOW.test(route)) await r.then(() => settleUntil.set(c.origin, Date.now() + SETTLE_MS), () => {});
      if (process.env.MYBPM_TRACE) await r.then((v) => ({ answer: cut(v) }), (e) => ({ error: String(e.message) }))
        .then((o) => appendFileSync(process.env.MYBPM_TRACE!, JSON.stringify({ p, params: cut(params), body: cut(body), ...o }) + "\n"));
      return r;
    },
    get: async (p) => text(await send((token) => fetch(url(p), { headers: { token } }))),
    upload: async (p, file, name, form) => text(await send((token) => {
      const fd = new FormData();
      fd.append("file", new Blob([file]), name);
      for (const [k, v] of Object.entries(form ?? {})) fd.append(k, v);
      return fetch(url(p), { method: "POST", headers: { token }, body: fd });
    })),
    bytes: async (p, params, body) => fileOf(await send((token) =>
      fetch(url(p), { method: "POST", headers: { "Content-Type": "application/json", token }, body: envelope(params, body) })), "export.mybpm.zip"),
    download: async (p) => fileOf(await send((token) => fetch(url(p), { headers: { token } })), "download.xlsx"),
  };
}

/** A file answer: its bytes and the name from Content-Disposition (`+` there is a space); a JSON error body throws. */
async function fileOf(r: Response, fallback: string): Promise<{ data: Uint8Array; name: string }> {
  const data = new Uint8Array(await r.arrayBuffer());
  if (data[0] === 0x7b) parse(new TextDecoder().decode(data)); // `{` = an error body, not a zip
  if (!r.ok) throw new StandError(`HTTP ${r.status}`, new TextDecoder().decode(data).slice(0, 300));
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(r.headers.get("content-disposition") ?? "")?.[1];
  return { data, name: name ? decodeURIComponent(name.replace(/\+/g, " ")) : fallback };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The progress indicator behind every long operation: poll until isFinished (a rollback stops at 25 %). */
async function waitProcess(s: Stand, processId: string, seconds = 300): Promise<any> {
  for (let i = 0; i < seconds; i++) {
    const st = await s.call("v2/process-indicator/load-state-short", { processId });
    if (st?.isFinished) return st;
    await sleep(1000);
  }
  throw new Error(`process ${processId} did not finish in ${seconds} s — read import_log before retrying`);
}

// ── archives ─────────────────────────────────────────────────────────────────────────────────────────────

/** Every member of a zip, STORED or DEFLATED (no zip64). */
function unzip(b: Buffer): { name: string; data: Buffer }[] {
  let eocd = b.length - 22;
  while (eocd >= 0 && b.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip: no end of central directory");
  const out: { name: string; data: Buffer }[] = [];
  let p = b.readUInt32LE(eocd + 16);
  for (let i = 0, n = b.readUInt16LE(eocd + 10); i < n; i++) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nameLen = b.readUInt16LE(p + 28);
    const local = b.readUInt32LE(p + 42), name = b.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28), raw = b.subarray(start, start + size);
    out.push({ name, data: method === 8 ? inflateRawSync(raw) : raw });
  }
  return out;
}

/** The DTO lines of an archive (.mybpm.zip or its 0000001.mybpm). */
// Every line of an archive: a stand export splits a large one into data-*/0000001.mybpm, 0000002.mybpm … — all are read, in order.
function archiveLines(file: string): any[] {
  const b = readFileSync(file);
  const text = b.readUInt32LE(0) === 0x04034b50
    ? unzip(b).filter((e) => /(^|\/)data-[^/]*\/\d{7}\.mybpm$/.test(e.name)).sort((x, y) => x.name.localeCompare(y.name))
      .map((e) => e.data.toString("utf8").replace(/\n*$/, "\n")).join("")
    : b.toString("utf8");
  return text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

/** What an archive holds, in a few lines instead of its JSON: DTO tally and the BOs by code. */
function summarize(file: string) {
  const b = readFileSync(file), lines = archiveLines(file);
  const types: Record<string, number> = {};
  const dto = (l: any) => String(l["@class"] ?? "?").split(".").pop()!;
  for (const l of lines) types[dto(l)] = (types[dto(l)] ?? 0) + 1;
  const bos = lines.filter((l) => dto(l) === "BoStructDto")
    .map((l) => ({ code: l.code, name: l.name?.rus ?? l.name, category: l.category, fields: Object.keys(l.dynamicFields ?? {}).length }));
  return { file, bytes: b.length, lines: lines.length, types, bos };
}

/** The lint the skill ships (MYBPM-IMPORTS.md 0.10), run as it is — beside this file in the plugin and in the .mcpb.
 *  `source` = the export the archive amends: what it carries unchanged is left as exported (one REMINDER). */
function lint(file: string, source?: string): { ok: boolean; out: string } {
  const script = [join(HERE, "..", "skills", "mybpm-imports", "scripts", "lint-archive.js")].find(existsSync);
  if (!script) return { ok: true, out: "form lint: NOT RUN (lint-archive.js not found beside the server)" };
  try {
    return { ok: true, out: execFileSync(process.execPath, [script, file, ...(source ? ["--source", source] : [])], { encoding: "utf8" }).trim() };
  } catch (e: any) {
    if (e.status === 1) return { ok: false, out: String(e.stdout).trim() };
    throw new Error(`lint-archive.js failed: ${String(e.stderr || e.message).slice(0, 500)}`);
  }
}

/** The form lint's layout lines (MYBPM-IMPORTS.md 0.8, 0.8a) and field type lines (0.5 «Field type by meaning») of one BO,
 *  run on the BO's own export: the check of archive_lint itself, not a copy of it, so a rule added to the lint reaches
 *  bo_create / bo_fields_save at once. */
async function layoutLint(s: Stand, boId: string, code: string): Promise<string[]> {
  let file = "";
  try {
    // right after a create or a code set the export can still carry the old codes (trap 24) — its lines would then name
    // another code and be filtered away, a silent «no lines»: wait until the export holds the BO as it reads back
    const bo = await loadBo(s, boId), codes: string[] = (bo.formFields ?? []).filter((f: any) => f.boFieldArchetype === "DYNAMIC" && f.code).map((f: any) => f.code);
    let lag = "";
    for (let i = 0; i < 5; i++) {
      if (i) await sleep(2000);
      if (file) rmSync(file, { force: true });
      const { data, name } = await exportBos(s, [boId]);
      file = saveFile(join(CACHE, "layout-lint"), "exports", name, data);
      const all = archiveLines(file).filter((l) => String(l["@class"]).endsWith(".BoStructDto")), line = all.find((l) => l.code === code) ?? (all.length === 1 ? all[0] : undefined); // its oldId is no API id
      const got = Object.values<any>(line?.dynamicFields ?? {}).map((f) => f.code), missing = codes.filter((c) => !got.includes(c));
      lag = !line ? "no line of the BO" : line.code !== code ? `BO code ${line.code}, not ${code}` : missing.length ? `no field ${missing.join(", ")}` : "";
      if (!lag) break;
    }
    if (lag) return [`layout lint NOT RUN (the export lags behind the BO: ${lag}) — structure_export the BO later and archive_lint it`];
    const { out } = lint(file);
    if (/NOT RUN/.test(out)) return [`layout lint: ${out}`];
    const mine = (l: string) => [".", ":", " "].some((c) => l.startsWith(code + c));
    const type = (l: string) => l.startsWith(`REMINDER ${code}.`) && /\(0\.5 «Field type by meaning»\)$/.test(l);
    return out.split("\n").filter((l) => (mine(l) && (/\(0\.8a?( step \d+)?\)$/.test(l) || /overlaps the cell before it/.test(l))) || type(l))
      .map((l) => (type(l) ? `field type: ${l}` : `layout lint: ${l}`));
  } catch (e: any) {
    return [`layout lint NOT RUN (${e.message}) — structure_export the BO and archive_lint it`];
  } finally {
    if (file) rmSync(file, { force: true });
  }
}

/** A .mybpm.zip of these DTOs (MYBPM-IMPORTS.md 0.11): data-<stamp>/0000001.mybpm + metadata.mybpm. */
function writeArchive(file: string, objects: any[]): string {
  const d = "data-" + new Date().toISOString().replace(/[:.]/g, "-").replace("Z", "");
  const enc = new TextEncoder();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, zip([
    { name: `${d}/0000001.mybpm`, data: enc.encode(objects.map((o) => JSON.stringify(o)).join("\n") + "\n") },
    { name: `${d}/metadata.mybpm`, data: enc.encode(`objectCount-${objects.length}`) },
  ]));
  return file;
}

const safeName = (n: string) => {
  if (!/^[\w.-]{1,80}$/.test(n)) throw new Error("name: letters, digits, `_`, `-`, `.` only");
  return n.replace(/\.mybpm(\.zip)?$/, "");
};

function archivePath(args: { path?: string; name?: string }): string {
  const p = args.path ? resolve(args.path.replace(/^~(?=\/|$)/, homedir()))
    : args.name ? join(CACHE, "archives", safeName(args.name), `${safeName(args.name)}.mybpm.zip`) : "";
  if (!p) throw new Error("pass `path` (a .mybpm.zip on this machine) or `name` (one built with archive_put)");
  if (!existsSync(p)) throw new Error(`${p}: no such file${args.name ? " — finish it with archive_put last:true" : ""}`);
  return p;
}

/** SingleSelect constants without `optionId` that an operator compares: «<boCode>.<fieldCode>» each. An ASSIGNED one is legal —
 *  it clears the field (IMPORTS «Clearing a field») — so only operands of an ExprOp count. */
function emptyOptionCompares(def: any): string[] {
  const ex = def?.expressions ?? {}, out: string[] = [];
  const bare = (id: string) => ex[id]?.constType === "SingleSelectRefCode" && ex[id]?.exprValueType === "CONST" && !ex[id]?.optionId;
  for (const e of Object.values<any>(ex)) {
    if (e?.type !== "ExprOp") continue;
    for (const id of [e.leftExprId, e.rightExprId, ...Object.values<any>(e.more ?? {}).map((m) => m?.exprId)])
      if (id && bare(id)) out.push(`${ex[id].boCode}.${ex[id].fieldCode}`);
  }
  return out;
}

// ── imports (MYBPM-UI-API.md R3, §5) ─────────────────────────────────────────────────────────────────────

const cut = (s: unknown, n = 1500) => (typeof s === "string" && s.length > n ? s.slice(0, n) + " …" : s);
const clean = (o: any) => JSON.parse(JSON.stringify(o, (_, v) => (v === null || (Array.isArray(v) && !v.length) ? undefined : v)));

const IMP = "import-structure/";

/** The archive's record lines (tab «Инстанции», R3 step 4) with their apply mode — Person / PersonGroup / dictionary rows. */
async function recordLines(s: Stand, importId: string, strict = false) {
  const first = await s.call(IMP + "load-import-instances", { importId }).catch((e: any) => { if (strict) throw e; return null; });
  const rows: any[] = [];
  for (const b of first?.businessObjects ?? []) {
    const page = await s.call(IMP + "load-import-instances", { importId, boCode: b.boCode }).catch((e: any) => { if (strict) throw e; return null; });
    for (const i of page?.instances ?? []) rows.push({ bo: i.boCode, name: i.name, compositeId: i.compositeId, existsOnTarget: i.existsOnTarget, mode: i.applyMode });
  }
  return rows;
}

async function logRow(s: Stand, importId: string) {
  const rows = await s.call(IMP + "load-import-file-records", {}, { paging: { offset: 0, limit: 50 } });
  return (rows ?? []).find((r: any) => r.id === importId);
}

const CF_ = "v2/struct/conflict/";

/** An org unit of the archive the stand does not know (§5 «Conflicts»): one row each, with the units it may map onto. */
async function conflictRows(s: Stand, importId: string, conflicts: any) {
  return Promise.all(Object.entries(conflicts ?? {}).map(async ([conflictId, c]: [string, any]) => {
    const si = c?.selectInstance ?? {};
    const row: any = { conflictId, type: si.exportedOrgUnitType, name: si.exportedOrgUnitName, archiveId: si.exportedOrgUnitId, resolved: !!c?.isResolved };
    if (!row.resolved) {
      const t = await s.call(CF_ + "load-select-instance-table", {}, { importId, conflictId, searchValue: "", paging: { limit: 50, offset: 0 } }).catch((e: any) => ({ error: e.message }));
      row.candidates = t?.error ? `not read: ${t.error}` : (t?.records ?? []).map((r: any) => clean({ id: r.instanceId,
        text: (r.values ?? []).map((v: any) => v.displayValue ?? v.value).filter((v: any) => v != null && v !== "").join(" · "),
        removed: r.state === "REMOVED" || undefined }));
    }
    return row;
  }));
}

// ── what an import takes away, opens or drops without a word (UI-API §5, IMPORTS §8) ─────────────────────

type Unit = { type: string; id: string; name: string };
const unitKey = (u: Unit) => `${u.type}-${u.id}`;

/** A rule as its subjects: undefined = everyone (no rule, or accessForAll), else key -> the name shown; no key = nobody. */
function ruleOf(x: any, fields: any[] = []): Map<string, string> | undefined {
  if (!x || x.accessForAll) return undefined;
  const out = new Map<string, string>((x.orgUnitRecordList ?? []).map((u: Unit) => [unitKey(u), u.name ?? u.id]));
  for (const [k, on] of Object.entries(x.authorsField ?? {})) if (on === true) out.set(k, k === "accessForAuthor" ? "author" : k.replace(/^accessFor/, ""));
  if (x.participants) out.set("participants", "participants");
  for (const [id, v] of Object.entries<any>(x.fromFields ?? {}))
    if (v?.accessForContent) out.set(`from ${id}`, `from the field ${nameOf(fields.find((f) => f.fieldId === id) ?? { fieldId: id })}`);
  return out;
}
const holders = (rule: Map<string, string>) => [...rule.values()].join(", ") || "nobody";
const closedActions = (group: any) => BO_ACTIONS.filter((k) => ruleOf(group?.[k]));

/** What an import does to one right, in the words of the stand's own rows: «BO · Проба API · view · Проба группа». `final` = a rollback does
 *  not give it back (a unit without its line in the archive, IMPORTS §8). */
type RightsRow = { by: "package" | "line"; does: "adds" | "takes" | "nothing"; text: string; lost?: Unit; final?: boolean };
type ImportRights = { name: string; by: Set<string>; rows: RightsRow[]; wiped: string[] };

/** One place of an ordinary rights line: `before` = the stand, `after` = the apply. `open` = the units under a conflict, by the archive's
 *  id: true = already mapped. Such a unit keeps the archive's id in `after`, so it is matched with `before` by type and name.
 *  `stays` = a rollback does not return the place to its former rule, whoever loses it here loses it for good. */
function lineRows(where: string, change: any, o: { isNew: boolean; fields: any[]; conflicts: Map<string, boolean>; stays?: boolean }): RightsRow[] {
  const rows: RightsRow[] = [];
  for (const action of BO_ACTIONS) {
    const row = (does: RightsRow["does"], who: string, lost?: Unit) => rows.push({ by: "line", does, text: `${where} · ${action} · ${who}`, lost, final: does === "takes" && o.stays });
    const had: Unit[] = o.isNew ? [] : change?.before?.[action]?.orgUnitRecordList ?? [];
    const before = o.isNew ? undefined : ruleOf(change?.before?.[action], o.fields), after = ruleOf(change?.after?.[action], o.fields);
    let mayStay = ""; // an open conflict may still be mapped onto one of those who lose
    for (const u of after ? (change.after[action].orgUnitRecordList ?? []) as Unit[] : []) {
      const mapped = o.conflicts.get(u.id);
      if (mapped === undefined && !/^XXX( XXX)?$/.test(u.name ?? "")) continue;
      after!.delete(unitKey(u));
      if (mapped === undefined) { // no unit line in the archive: the apply drops the unit, known to the stand or not
        if (!before?.has(unitKey(u))) row("nothing", `${u.type} ${u.id} - no unit line in the archive, the apply drops it`);
        continue;
      }
      const same = had.find((h) => h.type === u.type && h.name === u.name && !after!.has(unitKey(h)));
      after!.set(same ? unitKey(same) : unitKey(u), u.name);
      if (!same && !mapped) mayStay = " (kept if the conflict is mapped onto it)";
    }
    if (!before) {
      if (after) row(o.isNew ? "adds" : "takes", o.isNew ? holders(after) : after.size ? `everyone but ${holders(after)}` : "everyone");
      continue;
    }
    if (!after) { row("adds", "everyone"); continue; }
    for (const [k, name] of after) if (!before.has(k)) row("adds", name);
    for (const [k, name] of before) if (!after.has(k)) {
      const lost = had.find((h) => unitKey(h) === k);
      row("takes", name + (lost ? mayStay : ""), lost);
    }
  }
  return rows;
}

/** The rows of a rights line (AccessStructDto) of one BO: its actions, fields and tabs. `fields` = the BO on the stand, undefined = a new BO;
 *  `own` = the archive's fields, which name the ones the stand does not have yet. */
function boRightsRows(rec: any, fields: any[] | undefined, conflicts: Map<string, boolean>, own: any[]): RightsRow[] {
  const info = rec.accessRightsInfo ?? {}, added = new Set((rec.structureInfo?.addedField ?? []).map((f: any) => f.fieldCode));
  const onStand = (code: string, label: string) => fields?.find((f) => f.code === code || f.nativeFieldType === code || (!f.code && f.label === label));
  // measured: a rollback leaves a tab as it stands and opens every system field of a BO it restores (IMPORTS §8)
  const hasBoLine = !!rec.structTypes?.includes("STRUCTURE");
  const rows = (where: string, c: any, exists: boolean, stays = false) => lineRows(where, c?.accessGroupChange, { fields: [...(fields ?? []), ...own], conflicts, stays,
    isNew: !fields || (!exists && !closedActions(c?.accessGroupChange?.before).length) });
  return [
    ...rows(`BO · ${rec.name}`, info.boAccessRightChange, true),
    ...(info.fieldAccessRightsChange ?? []).flatMap((c: any) =>
      rows(`FIELD · ${c.fieldName ?? c.fieldCode}`, c, !added.has(c.fieldCode) && !!onStand(c.fieldCode, c.fieldName), hasBoLine && c.fieldArchetype === "NATIVE")),
    ...(info.tabAccessRightsChange ?? []).flatMap((c: any) => rows(`TAB · ${c.tabName ?? c.tabCode}`, c,
      !added.has(c.tabGroupCode) && !!onStand(c.tabGroupCode, c.tabGroupCode)?.tabs?.some((t: any) => t.code === c.tabCode || t.label === c.tabName), true)),
  ];
}

/** A package of rights (HolderAccessSliceDto), asked per BO: without boCode the stand answers the first one's rows only. It reaches every
 *  right its holders have in the company, so `businessObjects` also names BOs, reports and menu items the archive does not. */
async function packageRights(s: Stand, importId: string): Promise<{ code: string; name: string; raw: any[]; rows: RightsRow[] }[]> {
  // a server older than the packages has no such route
  const first = await s.call(IMP + "load-import-holder-access", { importId }).catch((e: any) => { if (e?.errorType === "HTTP 404") return null; throw e; });
  return Promise.all((first?.businessObjects ?? []).map(async (b: any) => {
    const raw: any[] = (await s.call(IMP + "load-import-holder-access", { importId, boCode: b.boCode }))?.rows ?? [];
    const rows = raw.flatMap((r): RightsRow[] => {
      const row = (does: RightsRow["does"], why = "") => [{ by: "package" as const, does, text: r.name + why }];
      if (r.holderMissing) return row("nothing", " - no such holder on this stand");
      if (r.anchorMissing) return row("nothing", " - no such BO, field, tab or report on this stand");
      if (r.targetOnly) return r.applyMode === "UPSERT" ? row("takes") : [];
      if (r.existsOnTarget) return [];
      return r.applyMode === "IGNORE" ? row("nothing", " - ignored") : row("adds");
    });
    return { code: b.boCode, name: b.boName, raw, rows };
  }));
}

/** A closed rule the apply or the rollback may open to everyone without a word. `want` = the access group that must hold in the end;
 *  `union` = the former subjects are added to the new ones (a menu item: the analysis never shows what its line does to its rights);
 *  `openStays` = a place that reads open is left open: after a rollback that is how it was before the import;
 *  `late` = the place reads open already, so only the end of `graceMs` tells whether the rule came; `native` = a system field; `folder` = a menu
 *  item of the type GROUP: its line carries no viewers, and a rollback gives back its lock, not its rule. */
type KeptRule = { key: string; id?: string; what: string; want: any; fields: any[]; at: () => Promise<RightsAt>; graceMs: number; native?: string; folder?: boolean; union?: boolean; openStays?: boolean; late?: boolean };

// measured: a tab and a menu item read open at once, a system field 2.4-4.3 s later, and a save before it reads open is lost
const QUICK_MS = Math.min(SETTLE_MS, 1200);
/** A place as a list over several BOs names it: a tab «Системные» is on every one of them. */
const placed = (p: { key: string; what: string }) => (p.key.startsWith("menu:") ? p.what : `${p.key}: ${p.what}`);
const ruleTexts = (r: KeptRule, actions = closedActions(r.want), place = placed(r)) => actions.map((k) => `${place} · ${k} · ${holders(ruleOf(r.want[k], r.fields)!)}`);
const NOT_BACK = " (a rollback does not give it back)";

/** One place of rights on the stand; `key` = the BO's code, or `menu:<code>`; `id` = of the BO, the field, the tab or the menu item: an import may rename a place.
 *  A system field has the same id on every BO, so only `key` and `id` together tell a place. */
type Place = { key: string; id: string; what: string; at: RightsAt; graceMs: number; native?: string; folder?: boolean };
/** The rules of these places that are closed now; the lock flag may lie, so each one is read. */
async function closedRules(fields: any[], places: Place[]): Promise<KeptRule[]> {
  const read = await Promise.all(places.map(async (p) => ({ ...p, fields, want: await p.at.load(), at: async () => p.at })));
  return read.filter((r) => closedActions(r.want).length);
}
const fieldPlace = (s: Stand, key: string, boId: string, fields: any[], f: any): Place =>
  ({ key, id: f.fieldId, what: `FIELD · ${f.label ?? f.code ?? f.nativeFieldType}`, at: fieldAt(s, boId, fields, f), graceMs: SETTLE_MS, native: f.nativeFieldType || undefined });
const tabPlaces = (s: Stand, key: string, boId: string, fields: any[], take: (g: any, t: any) => boolean): Place[] => fields.filter((g) => g.type === "TAB_GROUP")
  .flatMap((g) => (g.tabs ?? []).filter((t: any) => take(g, t)).map((t: any) => ({ key, id: t.id, what: `TAB · ${t.label ?? t.code}`, at: tabAt(s, boId, fields, g, t), graceMs: QUICK_MS })));
const menuPlaces = async (s: Stand, codes: string[], take: (m: any) => boolean): Promise<Place[]> => (codes.length ? await menuTree(s) : []).filter((m) => codes.includes(m.code) && take(m))
  .map((m) => ({ key: `menu:${m.code}`, id: m.id, what: `MENU · ${m.displayName}`, at: menuAt(s, m.id), graceMs: QUICK_MS, folder: m.type === "GROUP" }));

/** The closed rules of a BO's tabs and system fields as they stand now. */
const boRules = (s: Stand, key: string, boId: string, fields: any[], take: { tab?: (g: any, t: any) => boolean; native?: (f: any) => boolean } = {}): Promise<KeptRule[]> => closedRules(fields, [
  ...tabPlaces(s, key, boId, fields, take.tab ?? (() => true)),
  ...fields.filter((f) => f.nativeFieldType && (take.native?.(f) ?? true)).map((f) => fieldPlace(s, key, boId, fields, f)),
]);

/** The closed views of these menu items, by code. */
const menuRules = async (s: Stand, codes: string[], take: (m: any) => boolean = () => true): Promise<KeptRule[]> =>
  (await closedRules([], await menuPlaces(s, codes, take))).map((r) => ({ ...r, union: true }));
const isFolder = (m: any) => m.type === "GROUP";
const boPlace = (s: Stand, key: string, boId: string, bo: any): Place => ({ key, id: boId, what: `BO · ${bo.name ?? key}`, at: boAt(s, boId, bo.formFields ?? [], key), graceMs: SETTLE_MS });
/** The id of a BO by its code; null = the stand has none. */
const boIdIfAny = (s: Stand, boCode: string): Promise<string | null> =>
  s.call(BO_ + "load-bo-id-by-code", { boCode }).catch((e: any) => { if (/No bo with code/.test(e.message)) return null; throw e; });

/** The places of these BOs and menu items whose lock is on while everyone sees them - the mark of a rule that an import lost: the lock comes with the
 *  BO line or the menu line and comes back with a rollback, the rule with neither (IMPORTS §8). A `rollback` can only have lost the rule of a tab, a
 *  system field or a folder, so it looks at those alone. Read twice: a rule may arrive after its lock. */
async function openLocks(s: Stand, boCodes: string[], menuCodes: string[], after: "apply" | "rollback"): Promise<Place[]> {
  const undone = after === "rollback";
  const bos = await Promise.all(boCodes.map(async (code) => {
    const boId = await boIdIfAny(s, code);
    if (!boId) return [];
    const bo = await loadBo(s, boId), fields: any[] = bo.formFields ?? [];
    return [...(bo.chosenAccessRight && !undone ? [boPlace(s, code, boId, bo)] : []), ...tabPlaces(s, code, boId, fields, (_, t) => t.chosenAccessRight),
      ...fields.filter((f) => f.chosenAccessRight && (undone ? f.nativeFieldType : !f.widgetType)).map((f) => fieldPlace(s, code, boId, fields, f))];
  }));
  const stillOpen = async (places: Place[]) => {
    const closed = await Promise.all(places.map(async (p) => closedActions(await p.at.load()).length));
    return places.filter((_, i) => !closed[i]);
  };
  const open = await stillOpen([...bos.flat(), ...await menuPlaces(s, menuCodes, (m) => m.chosenAccessRight && (!undone || isFolder(m)))]);
  if (!open.length) return [];
  await sleep(QUICK_MS);
  return stillOpen(open);
}
const capped = (texts: string[], max = 40) => (texts.length > max ? [...texts.slice(0, max), `... and ${texts.length - max} more`] : texts);

/** The closed actions of a rule that do not hold now: open to everyone, or (`union`) without one of the former subjects. */
const lostActions = (r: KeptRule, now: any) => closedActions(r.want).filter((k) => {
  const n = ruleOf(now?.[k]);
  return n ? !!r.union && [...ruleOf(r.want[k])!.keys()].some((x) => !n.has(x)) : !r.openStays;
});

/** The former subjects of a rule that is still closed but no longer has them; `unit` = the group, user or department among them. */
const lostSubjects = (r: KeptRule, now: any, place = r.what) => closedActions(r.want).flatMap((k) => {
  const n = ruleOf(now?.[k]), units: Unit[] = r.want[k].orgUnitRecordList ?? [];
  return n ? [...ruleOf(r.want[k], r.fields)!].filter(([key]) => !n.has(key)).map(([key, name]) => ({ text: `${place} · ${k} · ${name}`, unit: units.find((u) => unitKey(u) === key) })) : [];
});

/** Writes the closed actions of `want` over `now` and switches the lock on. Units persist only through orgUnitToAdd (trap 3), all of
 *  them: what still reads as «already there» may be a stale read. A rule that is closed now keeps its own subjects too. */
async function writeRule(at: RightsAt, want: any, now: any, actions: string[]) {
  const next = structuredClone(now ?? {});
  for (const k of actions) {
    const w = structuredClone(want[k]), n = next[k], closed = !!ruleOf(n), units: Unit[] = w.orgUnitRecordList ?? [], there: Unit[] = n?.orgUnitRecordList ?? [];
    next[k] = { ...w, accessForAll: false, orgUnitRecordList: there, orgUnitToAdd: units,
      orgUnitToDelete: closed ? [] : there.filter((u) => !units.some((x) => unitKey(x) === unitKey(u))) };
    if (!closed) continue;
    next[k].participants = !!(w.participants || n.participants);
    next[k].fromFields = { ...n.fromFields, ...w.fromFields };
    for (const [flag, on] of Object.entries(n.authorsField ?? {})) if (on === true) (next[k].authorsField ??= authorsBlock())[flag] = true;
  }
  await at.save(next);
  if (actions.some((k) => !ruleOf(now?.[k]))) await at.flag?.(true);
}

/** Reads the place of a rule until something of it is lost or its grace is over, counted from `since`. */
async function awaitLoss(r: KeptRule, since: number): Promise<{ at: RightsAt; now: any; lost: string[] }> {
  const at = await r.at(), left = () => r.graceMs - (Date.now() - since);
  let now = await at.load(), lost = lostActions(r, now);
  for (let i = 1; left() > 0 && (r.late || !lost.length); i++) {
    await sleep(Math.min(500 * i, 2000, Math.max(left(), 1)));
    now = await at.load(); lost = lostActions(r, now);
  }
  return { at, now, lost };
}

/** After an apply or a rollback: every rule is read until the stand has settled, and one that it opened or narrowed is written back - once
 *  it READS so, never before - and read again. `notes` = the ones that did not come back. */
async function keepRules(s: Stand, rules: KeptRule[]): Promise<{ rulesPutBack: string[]; notes: string[] }> {
  const since = Date.now(), rulesPutBack: string[] = [], notes: string[] = [];
  await Promise.all(rules.map(async (r) => {
    const now = r.openStays ? "these are without the right now" : "open to everyone now";
    try {
      const { at, now: read, lost: gone } = await awaitLoss(r, since);
      if (!gone.length) return;
      const texts = ruleTexts(r, gone);
      let lost = gone;
      await writeRule(at, r.want, read, lost);
      for (let i = 0; i < 24 && lost.length; i++) { await sleep(500); lost = lostActions(r, await at.load()); }
      rulesPutBack.push(...texts.filter((_, i) => !lost.length || !ruleTexts(r, lost).includes(texts[i])));
      if (lost.length) notes.push(`NOT put back, ${now} - rights_save it: ${ruleTexts(r, lost).join("; ")}`);
    } catch (e: any) { notes.push(`NOT put back (${e.message}), maybe ${now} - rights_read, then rights_save it: ${ruleTexts(r).join("; ")}`); }
  }));
  return { rulesPutBack, notes };
}

/** Does the company still have this unit? A deleted one stays in the rights but is not listed. A name that finds nothing is checked against
 *  the whole list; a list cut at its page limit proves nothing, so the unit counts as living. */
async function unitLives(s: Stand, u: Unit, lists: Map<string, Promise<Unit[]>>): Promise<boolean> {
  const list = (filter: string) => lists.get(filter) ?? lists.set(filter, orgUnits(s, filter)).get(filter)!;
  const has = (units: Unit[]) => units.some((x) => unitKey(x) === unitKey(u));
  if (u.name && has(await list(u.name))) return true;
  const all = await list("");
  return has(all) || all.length >= ORG_UNITS_MAX;
}

/** The archive's rule of a system field as the stand can hold it: units by the stand's ids (one under a conflict by type and name), only living ones. */
async function standRule(s: Stand, after: any, conflicts: Map<string, boolean>, lists: Map<string, Promise<Unit[]>>) {
  const want = structuredClone(after);
  for (const k of closedActions(want)) {
    const units = await Promise.all(((want[k].orgUnitRecordList ?? []) as Unit[]).map(async (u) => conflicts.has(u.id)
      ? (await orgUnits(s, u.name)).find((x) => x.type === u.type && x.name === u.name) : (await unitLives(s, u, lists)) ? u : undefined));
    want[k].orgUnitRecordList = units.filter(Boolean);
  }
  return want;
}

/** What is known of an import before its apply; `codes` = the BOs with a BO line and the menu items. */
type ImportFacts = { data: any; errors: any[]; bos: any[]; codes: { bos: string[]; menus: string[] }; conflicts: any[]; records: any[]; rights: Map<string, ImportRights>; packages: Map<string, any[]>;
  untouched: { code: string; fields: any[]; stand: any[] }[]; tabless: any[]; atRisk: KeptRule[]; notes: string[] };

/** `lines` = the archive's DTO lines, when the caller has the file: only they tell whether a system field or a menu right is in it. */
async function importErrors(s: Stand, importId: string): Promise<any[]> {
  const errors: any[] = [];
  let pageId: string | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await s.call(IMP + "load-import-errors", pageId ? { importId, pageId } : { importId });
    errors.push(...(page?.errorRecords ?? []).map((e: any) => clean({ ...e, id: undefined, importId: undefined })));
    if (!page?.nextPageId || !page?.errorRecords?.length) break;
    pageId = page.nextPageId;
  }
  return errors;
}

async function importFacts(s: Stand, importId: string, lines?: any[]): Promise<ImportFacts> {
  const data = await s.call(IMP + "load-import-data", { importId });
  const errors = await importErrors(s, importId);
  const bos = await s.call(IMP + "load-import-bo-infos", {}, { importId });
  const f: ImportFacts = { data, errors, bos, codes: { bos: [], menus: [] }, conflicts: await conflictRows(s, importId, data?.conflicts), records: [], rights: new Map(), packages: new Map(),
    untouched: [], tabless: tablessFields(errors), atRisk: [], notes: [] };
  if (data?.status !== "ANALYZED") return f;
  f.records = await recordLines(s, importId);
  const conflicts = new Map<string, boolean>(f.conflicts.map((c) => [String(c.archiveId ?? "").replace(/^[GPD]-/, ""), c.resolved]));
  const lists = new Map<string, Promise<Unit[]>>();
  const entry = (code: string, name: string) => f.rights.get(code) ?? f.rights.set(code, { name, by: new Set(), rows: [], wiped: [] }).get(code)!;
  const recs: any[] = await Promise.all((bos ?? []).filter((b: any) => b.structTypes?.some((t: string) => ["STRUCTURE", "ACCESS_RIGHTS", "MENU"].includes(t)))
    .map(async (b: any) => {
      const r = await s.call(IMP + "load-import-bo-record", { importId, recordId: b.importRecordId }).catch((e: any) => ({ unread: e.message }));
      return { ...r, name: r?.name ?? b.name, structTypes: b.structTypes };
    }));
  const codesOf = (type: string) => recs.filter((r) => r.structTypes.includes(type) && r.code).map((r) => r.code as string);
  f.codes = { bos: codesOf("STRUCTURE"), menus: codesOf("MENU") };
  await Promise.all(recs.filter((r) => !r.structTypes.includes("MENU")).map(async (r) => {
    const line = r.structTypes.includes("ACCESS_RIGHTS"), rights = line ? entry(r.code ?? r.name, r.name) : undefined;
    rights?.by.add("line");
    if (r.unread) {
      rights?.rows.push({ by: "line", does: "takes", text: `not readable (${r.unread}) - who loses what is unknown (UI-API §5 "Reading the rights diff")` });
      f.notes.push(`${r.name}: the analysis record is not readable (${r.unread}) - the fields the archive lacks and the closed rules the apply opens are unknown`);
      return;
    }
    const boId = r.oldBoName == null ? undefined : await s.call(BO_ + "load-bo-id-by-code", { boCode: r.code });
    const fields: any[] | undefined = boId ? (await loadBo(s, boId)).formFields ?? [] : undefined;
    const rows = line ? boRightsRows(r, fields, conflicts, archiveFields(lines, r.code)) : [];
    await Promise.all(rows.filter((x) => x.does === "takes" && x.lost).map(async (x) => {
      if (!(await unitLives(s, x.lost!, lists))) Object.assign(x, { does: "nothing", text: `${x.text} - deleted on this stand` });
      else x.final ||= !hasLine(f.records, x.lost!.id);
    }));
    rights?.rows.push(...rows, ...(line && lines ? idleTabRules(lines, r.code) : []));
    if (!r.structTypes.includes("STRUCTURE")) return;
    if (fields && r.structureInfo?.untouchedFields?.length) f.untouched.push({ code: r.code, fields: r.structureInfo.untouchedFields, stand: fields });
    f.atRisk.push(...await rulesAtRisk(s, r, boId, fields, lines, (after) => standRule(s, after, conflicts, lists)));
  }));
  f.atRisk.push(...await menuRulesAtRisk(s, recs, lines));
  const created = recs.filter((r) => r.menuInfo?.menuItemState === "CREATE").map((r) => r.code as string);
  for (const { code, name, rows } of await idleMenuRights(s, lines ?? [], created, conflicts, lists)) entry(`menu:${code}`, name).rows.push(...rows);
  for (const r of f.atRisk) entry(r.key, r.what.replace(/^\S+ · /, "")).wiped.push(...ruleTexts(r, undefined, r.what).map((t) => t + unsure(r, lines)));
  for (const [key, r] of f.rights) if (!key.startsWith("menu:")) r.name = recs.find((x) => x.code === key)?.name ?? r.name;
  for (const p of await packageRights(s, importId)) {
    f.packages.set(p.code, p.raw);
    const e = entry(p.code, p.name); e.by.add("package"); e.rows.push(...p.rows);
  }
  return f;
}

const dtoOf = (l: any) => String(l["@class"] ?? "?").split(".").pop()!;
const unitIdOf = (compositeId: string) => String(compositeId).slice(String(compositeId).indexOf("-") + 1);
/** Does the archive have the unit line of this unit? Without it an apply drops the unit from every right, and a rollback does not give it back. */
const hasLine = (records: any[], unitId: string) => records.some((r) => unitIdOf(r.compositeId) === unitId);
/** The fields of the archive's BO line by the ids the stand gives them (`newId`). */
const archiveFields = (lines: any[] | undefined, code: string): any[] =>
  Object.entries<any>(lines?.find((l) => dtoOf(l) === "BoStructDto" && l.code === code)?.dynamicFields ?? {}).map(([key, x]) => ({ fieldId: x?.newId, code: key }));

/** What of a menu line's rights the apply drops without a word (IMPORTS §5e): the whole accessGroup of a folder and one beside a lock that is not true; the
 *  lock of a new item without an accessGroup; of the viewers a unit without its line, and one this stand does not have - a menu line raises no conflict
 *  by itself, only a rights line of a BO in the same archive does. `created` = the codes of the items the stand does not have. */
async function idleMenuRights(s: Stand, lines: any[], created: string[], conflicts: Map<string, boolean>, lists: Map<string, Promise<Unit[]>>) {
  const TYPES: Record<string, string> = { G: "GROUP", P: "PERSON", D: "DEPARTMENT" }, records = lines.filter((l) => dtoOf(l) === "ExportStructInstanceDto");
  const whole = (l: any): string => {
    const folder = l.menuItemType === "GROUP", isNew = created.includes(l.menuItemCode), locked = l.chosenAccessRight === true;
    const then = isNew ? ": open to everyone after the apply, rights_save closes it" : folder && locked ? ": it keeps the viewers it has" : "";
    if (folder && l.accessGroup) return `the stand ignores the accessGroup of a folder (GROUP)${then}`;
    if (!locked && l.accessGroup?.view?.denyAll) return `the stand ignores an accessGroup without chosenAccessRight true${then}`;
    return locked && isNew && !l.accessGroup ? `the lock of a new item brings no viewers${then}` : "";
  };
  const dropped = async (key: string): Promise<string> => {
    const id = key.replace(/^[GPD]-/, ""), type = TYPES[key[0]] ?? "unit";
    const why = !hasLine(records, id) ? "no unit line in the archive" : conflicts.has(id) || (await unitLives(s, { type, id, name: "" }, lists)) ? ""
      : "not on this stand, and a menu line alone raises no conflict to map it (a rights line of a BO in the archive does)";
    return why && ` · ${type} ${id} - ${why}, the apply drops it`;
  };
  const all = await Promise.all(lines.filter((l) => dtoOf(l) === "MenuItemStructDto").map(async (l) => {
    const why = whole(l), view = l.chosenAccessRight === true && l.accessGroup?.view?.denyAll ? l.accessGroup.view : undefined;
    const texts = why ? [` - ${why}`] : (await Promise.all(((view?.orgUnitIds ?? []) as string[]).map(dropped))).filter(Boolean);
    return { code: l.menuItemCode as string, name: l.menuItemName as string, rows: texts.map((t): RightsRow => ({ by: "line", does: "nothing", text: `MENU · ${l.menuItemName} · view${t}` })) };
  }));
  return all.filter((x) => x.rows.length);
}

/** The tab rules of a rights line, closing or opening, that the stand ignores without a word: they act only when the BO line carries the TAB_GROUP (IMPORTS §8). */
function idleTabRules(lines: any[], code: string): RightsRow[] {
  const bo = lines.find((l) => dtoOf(l) === "BoStructDto" && l.code === code), rights = lines.find((l) => dtoOf(l) === "AccessStructDto" && l.boCode === code);
  return Object.entries<any>(rights?.fieldAccessStructMap ?? {}).filter(([group]) => !bo?.dynamicFields?.[group])
    .flatMap(([group, x]) => Object.keys(x?.tabAccessStructMap ?? {})
      .map((tab) => ({ by: "line", does: "nothing", text: `TAB · ${group}/${tab} · view - the archive has no BO line with the TAB_GROUP ${group}, the stand ignores the rule` })));
}
/** What the analysis cannot tell without the archive's lines. */
const unsure = (r: KeptRule, lines?: any[]) => (lines ? "" : r.native ? " (if the BO line carries the field)" : r.folder ? " (if its line is not chosenAccessRight true)" : r.union ? " (if the item's line leaves them out)" : "");

/** The closed tabs and system fields of a BO that its line rewrites (IMPORTS §8): a tab of a TAB_GROUP the line carries, unless the rights
 *  line has a rule for it; a system field always, even with a rule in the rights line - so that rule, not the former one, must hold after. */
async function rulesAtRisk(s: Stand, r: any, boId: string | undefined, fields: any[] | undefined, lines: any[] | undefined, onStand: (after: any) => Promise<any>): Promise<KeptRule[]> {
  const info = r.accessRightsInfo ?? {}, tabRows: any[] = info.tabAccessRightsChange ?? [];
  const groups = (r.structureInfo?.changedField ?? []).filter((f: any) => f.type === "TAB_GROUP").map((f: any) => f.fieldCode);
  const line = lines?.find((l) => dtoOf(l) === "BoStructDto" && l.code === r.code), carries = (native: string) => !line || native in (line.nativeFields ?? {});
  const rules = !boId ? [] : await boRules(s, r.code, boId, fields!, { native: (f) => carries(f.nativeFieldType),
    tab: (g, t) => (g.code ? groups.includes(g.code) : groups.length > 0) && !tabRows.some((c) => c.tabGroupCode === (g.code ?? c.tabGroupCode) && (c.tabCode === t.code || c.tabName === t.label)) });
  for (const c of (info.fieldAccessRightsChange ?? []).filter((x: any) => x.fieldArchetype === "NATIVE" && carries(x.fieldCode))) {
    const old = rules.findIndex((x) => x.native === c.fieldCode), after = c.accessGroupChange?.after;
    if (old >= 0) rules.splice(old, 1);
    if (!closedActions(after).length) continue; // the archive opens it on purpose
    rules.push({ key: r.code, id: fields?.find((f) => f.nativeFieldType === c.fieldCode)?.fieldId, what: `FIELD · ${c.fieldName ?? c.fieldCode}`, native: c.fieldCode, want: await onStand(after), fields: [...(fields ?? []), ...archiveFields(lines, r.code)], graceMs: SETTLE_MS, late: old < 0,
      at: async () => {
        const id = boId ?? await s.call(BO_ + "load-bo-id-by-code", { boCode: r.code }), now = (await loadBo(s, id)).formFields ?? [];
        const field = now.find((f: any) => f.nativeFieldType === c.fieldCode);
        if (!field) throw new Error(`${r.code} has no system field ${c.fieldCode}`);
        return fieldAt(s, id, now, field);
      } });
  }
  return rules;
}

/** The closed menu items the import updates: a line whose chosenAccessRight is not true opens the item to everyone, one with `true` and an
 *  accessGroup leaves it to that group's viewers - a folder keeps its own -, and the analysis shows neither (IMPORTS §5e). With the archive's lines
 *  an item that keeps every former subject is left out. */
async function menuRulesAtRisk(s: Stand, recs: any[], lines?: any[]): Promise<KeptRule[]> {
  const rules = await menuRules(s, recs.filter((r) => r.structTypes.includes("MENU") && r.menuInfo?.menuItemState === "UPDATE").map((r) => r.code));
  if (!lines) return rules;
  const records = lines.filter((l) => dtoOf(l) === "ExportStructInstanceDto");
  return rules.filter((r) => {
    const line = lines.find((l) => dtoOf(l) === "MenuItemStructDto" && `menu:${l.menuItemCode}` === r.key), view = line?.accessGroup?.view, had = r.want.view;
    if (line?.chosenAccessRight !== true) return true;
    if (r.folder || !line.accessGroup) return false; // the item keeps its viewers
    if (!view?.denyAll) return true;
    const units = (view.orgUnitIds ?? []).map((id: string) => id.replace(/^[GPD]-/, "")).filter((id: string) => hasLine(records, id));
    return !(had.orgUnitRecordList ?? []).every((u: Unit) => units.includes(u.id)) || (had.participants && !view.participants)
      || Object.entries(had.authorsField ?? {}).some(([k, on]) => on === true && !view.authorsField?.[k.replace(/^accessFor(.)/, (_, c) => c.toLowerCase())]);
  });
}

/** Fields the import leaves out because the stand lacks their tab (the analysis error FIELD_TAB_NOT_FOUND), with the tabs to choose from. */
const tablessFields = (errors: any[]) => errors.filter((e) => e.errorType === "FIELD_TAB_NOT_FOUND").map((e) => ({ errorId: e.errorId,
  field: `${e.ownerBoInfo?.code}.${e.newFieldInfo?.fieldCode}`, name: e.newFieldInfo?.fieldName, archiveTab: `${e.tabGroupCode}/${e.tabCode}`,
  mode: e.tabApplyMode ?? "SKIP", chosen: e.selectedTabCode ? `${e.selectedTabGroupCode}/${e.selectedTabCode}` : undefined,
  tabs: (e.availableTabs ?? []).map((t: any) => ({ tab: `${t.tabGroupCode}/${t.tabCode}`, name: [t.tabGroupName, t.tabName].filter(Boolean).join(" / ") })) }));

/** Unit lines that count as new records because their sources lack ACCESS_RIGHTS / SETTINGS (IMPORTS §8 «Unit lines»): who they are on this stand. */
async function unitLineNotes(s: Stand, lines: any[]): Promise<string[]> {
  const TYPES: Record<string, string> = { PERSON: "PERSON", PERSON_GROUP: "GROUP", DEPARTMENT: "DEPARTMENT", Person: "PERSON", PersonGroup: "GROUP", Department: "DEPARTMENT" };
  const risky = lines.filter((l) => dtoOf(l) === "ExportStructInstanceDto" && TYPES[l.kind ?? l.boCode]
    && !(l.sources ?? []).some((x: any) => ["ACCESS_RIGHTS", "SETTINGS"].includes(x.sourceType)));
  if (!risky.length) return [];
  const all = await orgUnits(s, "");
  return risky.map((l) => {
    const type = TYPES[l.kind ?? l.boCode], id = unitIdOf(l.compositeId), u = all.find((x) => x.type === type && x.id === id);
    return u ? `unit line of the living ${type} "${u.name}" (${id}) has no source ACCESS_RIGHTS: the apply writes the archive's values over it, and a rollback DELETES it (a deleted user cannot log in) - add {"sourceType":"ACCESS_RIGHTS"} to its sources (IMPORTS §8 "Unit lines")`
      : `unit line ${l.compositeId} (${type}) has no source ACCESS_RIGHTS and this stand lists no such unit: the apply CREATES it (IMPORTS §8 "Unit lines")`;
  });
}

const rightsOut = (rights: Map<string, ImportRights>) => Object.fromEntries([...rights].map(([code, r]) => {
  const of = (does: string) => r.rows.filter((x) => x.does === does).map((x) => x.text + (x.final ? NOT_BACK : ""));
  return [code, clean({ name: r.name, by: [...r.by].join(" + ") || undefined, takes: of("takes"), adds: of("adds"), nothing: of("nothing"), wiped: r.wiped })];
}));

/** A field to delete takes the menu item whose kanban is by it along, and no rollback brings that item back (UI-API §5). */
async function kanbanItems(s: Stand, fields: { bo: string; code: string; fieldId?: string }[]): Promise<{ item: string; field: string }[]> {
  if (!fields.length) return [];
  return (await menuTree(s)).flatMap((m) => fields.filter((f) => f.fieldId && m.boPages?.isKanbanEnabled && m.boPages.kanbanFieldId === f.fieldId)
    .map((f) => ({ item: m.displayName, field: `${f.bo}.${f.code}` })));
}

async function importReport(s: Stand, importId: string, lines?: any[]) {
  const f = await importFacts(s, importId, lines);
  const kanban = await kanbanItems(s, f.untouched.flatMap((u) => u.fields.filter((x) => x.type === "DROPDOWN_SINGLE")
    .map((x) => ({ bo: u.code, code: x.fieldCode, fieldId: u.stand.find((y) => y.code === x.fieldCode)?.fieldId }))));
  const notes = [
    ...f.records.filter((r) => r.mode === "UPSERT" && r.existsOnTarget !== undefined).map((r) =>
      `record line ${r.bo} «${r.name}» is «Обновить поля» (UPSERT): the apply overwrites the existing or conflict-mapped record with the archive's — a user's e-mail is the login (IMPORTS §8)`),
    ...(lines && f.data?.status === "ANALYZED" ? await unitLineNotes(s, lines) : []),
    ...kanban.map((k) => `the menu item "${k.item}" is a kanban by ${k.field}: deleting the field (deleteFields) deletes the item too, and no rollback brings it back`),
    ...f.notes,
  ];
  return { importId, status: f.data?.status, error: cut(f.data?.error), conflicts: f.conflicts, errors: f.errors, bos: f.bos,
    ...(f.records.length ? { records: f.records } : {}), ...(f.rights.size ? { rights: rightsOut(f.rights) } : {}),
    ...(f.untouched.length ? { untouchedFields: Object.fromEntries(f.untouched.map((u) => [u.code, u.fields.map(untouchedName)])) } : {}),
    ...(f.tabless.length ? { fieldTabs: f.tabless.map(({ errorId, ...x }) => clean(x)) } : {}), ...(notes.length ? { notes } : {}) };
}
const untouchedName = (x: any) => x.fieldCode + (x.type === "TAB_GROUP" ? " (TAB_GROUP)" : "") + (x.mode === "DELETE" ? " - marked DELETE" : "");

/** Upload + insert + analyze (R3 steps 1-4): the import stays ANALYZED, nothing is written. */
async function analyzeFile(s: Stand, file: string) {
  const state = await s.call(IMP + "load-import-state");
  if (state?.importExists) throw new Error(`an import is already open: importId ${state.importId} (${state.fileName}) — import_apply or import_cancel it first`);
  let fileName = basename(file);
  if (!/\.mybpm(\.zip)?$/.test(fileName)) fileName += ".mybpm.zip";
  const importId = await s.upload(IMP + "import-file", readFileSync(file), fileName);
  await waitProcess(s, await s.call(IMP + "insert-file-data", { importId }));
  await waitProcess(s, await s.call(IMP + "analyze-file-data", { importId }));
  return importReport(s, importId, archiveLines(file));
}

/** What the user has to decide before the apply, in one line per question. */
function analyzedNext(r: any): string {
  const asks = [
    r.conflicts.some((c: any) => !c.resolved) && "conflicts: show the user each unit and its candidates, ask which existing unit it maps onto (the unit stays as it is; its record line must stay «Только создание»: «Обновить поля» overwrites it, a user's e-mail = login included); then import_apply with resolve, or import_cancel",
    Object.values<any>(r.rights ?? {}).some((x) => x.takes) && "rights.*.takes: the apply takes these rights away - show the user who loses what and ask which rightsMode import_apply gets; without one it refuses",
    r.fieldTabs && "fieldTabs: these fields are NOT imported unless import_apply gets fieldTabs - ask the user which tab each goes on",
  ].filter(Boolean);
  return asks.length ? asks.join(" | ") : "read errors + bos; then import_apply (asks the user) or import_cancel";
}

/** `resolve` = {conflictId: unit id | its shown text} → resolve-conflicts; any conflict left open refuses. */
async function resolveConflicts(s: Stand, importId: string, resolve: Record<string, string> = {}) {
  const data = await s.call(IMP + "load-import-data", { importId });
  const rows = await conflictRows(s, importId, data?.conflicts);
  const body: any[] = [];
  for (const [conflictId, key] of Object.entries(resolve)) {
    const r = rows.find((x) => x.conflictId === conflictId);
    if (!r) throw new Error(`resolve: no conflict ${conflictId} in this import (${rows.map((x) => x.conflictId).join(", ") || "none"})`);
    if (r.resolved) continue;
    const cands = Array.isArray(r.candidates) ? r.candidates : [];
    const lc = String(key).trim().toLowerCase();
    const hit = cands.find((c: any) => c.id === key) ?? cands.find((c: any) => !c.removed && String(c.text ?? "").toLowerCase() === lc)
      ?? cands.find((c: any) => !c.removed && String(c.text ?? "").toLowerCase().includes(lc));
    if (!hit) throw new Error(`resolve ${conflictId} («${r.name}»): no unit «${key}» among ${JSON.stringify(cands).slice(0, 500)}`);
    body.push({ conflictId, selectInstance: { selectedBoiId: hit.id } });
  }
  if (body.length) await s.call(CF_ + "resolve-conflicts", { importId }, body);
  const open = (await conflictRows(s, importId, (await s.call(IMP + "load-import-data", { importId }))?.conflicts)).filter((r) => !r.resolved);
  if (open.length) throw new Error(`conflicts still open — the stand refuses the apply until each is mapped onto an existing unit; pass resolve {conflictId: unit id} (the chosen unit stays as it is while its record line is «Только создание», the default): ${JSON.stringify(open).slice(0, 1500)}`);
}

const RIGHTS_MODES = ["CREATE_ONLY", "UPSERT", "IGNORE"];

/** The mode of each BO's rights by the argument `rightsMode`; refuses a code or a mode that does not exist, a mode the stand cannot carry
 *  out (it has none for an ordinary rights line), and an import that takes rights away without one. */
function rightsModes(f: ImportFacts, want: unknown): (code: string) => string | undefined {
  const all = typeof want === "string" ? want : undefined, per: Record<string, unknown> = want && typeof want === "object" ? want as any : {};
  for (const m of [...(all === undefined ? [] : [all]), ...Object.values(per)])
    if (!RIGHTS_MODES.includes(m as string)) throw new Error(`rightsMode: "${m}" is no mode - ${RIGHTS_MODES.join(", ")}`);
  const strange = Object.keys(per).filter((code) => !f.rights.has(code));
  if (strange.length) throw new Error(`rightsMode: ${strange.join(", ")} not among the rights of this import (the stand would answer 200 and do nothing) - ${[...f.rights.keys()].join(", ") || "it has none"}`);
  const modeOf = (code: string) => (per[code] as string | undefined) ?? all;
  const rowsOf = (r: ImportRights, by: string, ...does: string[]) => r.rows.filter((x) => x.by === by && does.includes(x.does)).map((x) => x.text);
  const cannot = [...f.rights].flatMap(([code, r]) => {
    const bad = modeOf(code) === "CREATE_ONLY" ? rowsOf(r, "line", "takes") : modeOf(code) === "IGNORE" ? rowsOf(r, "line", "takes", "adds") : [];
    return bad.length ? [`${code}: ${bad.join("; ")}`] : [];
  });
  if (cannot.length) throw new Error(`rightsMode: the stand has no such mode for an ordinary rights line (AccessStructDto), it applies the line exactly as written (UPSERT). Name everyone who must keep the right in the line, with their unit lines, or drop the line from the archive: ${cut(cannot.join(" | "), 2500)}`);
  const takes = [...f.rights].flatMap(([code, r]) => {
    const t = modeOf(code) ? [] : r.rows.filter((x) => x.does === "takes");
    return t.length ? [`${code} (${[...r.by].join(" + ")}): ${t.map((x) => x.text + (x.final ? NOT_BACK : "")).join("; ")}`] : [];
  });
  if (takes.length) throw new Error(`rights would be taken away - nothing is applied, the import stays ANALYZED. Show the user who loses what and ask, then pass rightsMode: UPSERT = exactly as in the archive (takes them away); CREATE_ONLY = only add, IGNORE = leave the rights alone - these two only for a package of rights: in an ordinary rights line (line) name everyone who must keep the right, or drop the line. One value for all or {"<code>": mode}. ${cut(takes.join(" | "), 3000)}`);
  return modeOf;
}

/** Sets the mode of the rights of a package, BO by BO, and reads the rows back; the rights as they will be applied. */
async function setPackageModes(s: Stand, importId: string, f: ImportFacts, modeOf: (code: string) => string | undefined) {
  const codes = [...f.packages.keys()].filter((code) => modeOf(code));
  if (!codes.length) return;
  for (const boCode of codes) await s.call(IMP + "save-import-holder-access-mode-for-bo", { importId, boCode, applyMode: modeOf(boCode) });
  for (const p of await packageRights(s, importId)) {
    const off = p.raw.filter((r) => codes.includes(p.code) && !r.holderMissing && !r.anchorMissing && r.applyMode !== modeOf(p.code));
    if (off.length) throw new Error(`rightsMode ${modeOf(p.code)} did not hold for ${p.code}, nothing is applied: ${off.map((r) => `${r.name} = ${r.applyMode}`).join("; ").slice(0, 800)}`);
    const e = f.rights.get(p.code)!;
    e.rows = [...e.rows.filter((x) => x.by !== "package"), ...p.rows];
  }
}

/** `deleteFields` {<BO code>: [field code]} against the fields the archive lacks; nothing is written yet. */
function fieldsToDelete(f: ImportFacts, want: Record<string, string[]> = {}) {
  const list = (u: ImportFacts["untouched"][0]) => u.fields.map((x) => x.fieldCode).join(", ");
  for (const code of Object.keys(want))
    if (!f.untouched.some((u) => u.code === code)) throw new Error(`deleteFields: ${code} is no BO of this import with fields the archive lacks (${f.untouched.map((u) => u.code).join(", ") || "none"})`);
  return f.untouched.map((u) => {
    const marked = u.fields.filter((x) => x.mode === "DELETE").map((x) => x.fieldCode);
    if (!want[u.code] && marked.length) throw new Error(`deleteFields: ${u.code} has fields marked "Удалить" on the stand and not named here: ${marked.join(", ")} - name them to delete them, or pass {"${u.code}": []} to keep them`);
    const hit = (want[u.code] ?? []).map((k) => {
      const x = u.fields.find((y) => y.fieldCode === k) ?? u.fields.find((y) => y.fieldName === k);
      if (!x) throw new Error(`deleteFields.${u.code}: "${k}" is not among the fields the archive lacks: ${list(u)}`);
      return x;
    });
    for (const g of hit.filter((x) => x.type === "TAB_GROUP")) {
      const tabs = (u.stand.find((x) => x.type === "TAB_GROUP" && x.code === g.fieldCode)?.tabs ?? []).map((t: any) => t.id);
      const left = u.stand.filter((x) => tabs.includes(x.tabId) && !hit.some((h) => h.fieldCode === x.code));
      if (left.length) throw new Error(`deleteFields.${u.code}: the tab group ${g.fieldCode} would go alone and leave the fields of its tabs on the BO but off the form: ${left.map(nameOf).join(", ")} - name them too (the ones the archive lacks: ${list(u)}) or leave the group`);
    }
    return { code: u.code, all: u.fields, fields: hit.map((x) => ({ bo: u.code, code: x.fieldCode as string, fieldId: u.stand.find((y) => y.code === x.fieldCode)?.fieldId as string | undefined })) };
  });
}

/** Marks exactly these fields for deletion and reads the marks back. */
async function setFieldModes(s: Stand, importId: string, f: ImportFacts, del: ReturnType<typeof fieldsToDelete>) {
  const changed = del.map((d) => ({ ...d, set: d.all.flatMap((x) => {
    const mode = d.fields.some((y) => y.code === x.fieldCode) ? "DELETE" : "KEEP";
    return mode === (x.mode ?? "KEEP") ? [] : [{ fieldCode: x.fieldCode, mode }];
  }) })).filter((d) => d.set.length);
  for (const d of changed) for (const x of d.set) await s.call(IMP + "save-import-field-deletion-mode", { importId, boCode: d.code, ...x });
  if (!changed.length) return;
  const now = (await importFacts(s, importId)).untouched;
  const off = changed.flatMap((d) => d.set.filter((x) => (now.find((u) => u.code === d.code)?.fields.find((y) => y.fieldCode === x.fieldCode)?.mode ?? "KEEP") !== x.mode).map((x) => `${d.code}.${x.fieldCode}`));
  if (off.length) throw new Error(`deleteFields: the stand did not take the mark of ${off.join(", ")}, nothing is applied`);
}

/** `fieldTabs` {"<BO code>.<field code>": "SKIP" | "CREATE" | "<tab group code>/<tab code>"} against the fields without a tab; nothing is written yet. */
function tabChoices(f: ImportFacts, want: Record<string, string> = {}) {
  return Object.entries(want).map(([field, to]) => {
    const x = f.tabless.find((t) => t.field === field);
    if (!x) throw new Error(`fieldTabs: ${field} is no field of this import whose tab the stand lacks (${f.tabless.map((t) => t.field).join(", ") || "none"})`);
    if (to === "SKIP" || to === "CREATE") return { ...x, set: { applyMode: to } };
    if (!x.tabs.some((t: any) => t.tab === to)) throw new Error(`fieldTabs.${field}: "${to}" - pass SKIP, CREATE or one of ${x.tabs.map((t: any) => t.tab).join(", ") || "(this BO has no tabs)"}`);
    const [selectedTabGroupCode, selectedTabCode] = to.split("/");
    return { ...x, set: { applyMode: "USE_EXISTING", selectedTabGroupCode, selectedTabCode } };
  });
}

/** Description + apply-import, waited for (R3 steps 5-7). Every decision is checked before the first one is written: the stand keeps a
 *  mode, so one set by a call that then refuses would act in the next apply. */
async function applyImport(s: Stand, importId: string, a: { description: string; resolve?: Record<string, string>; rightsMode?: unknown;
  deleteFields?: Record<string, string[]>; fieldTabs?: Record<string, string> }) {
  // without a description apply-import answers DESCRIPTION_ERROR and starts no process (UI-API trap 82)
  if (!String(a.description ?? "").trim()) throw new Error("description is empty — the stand would answer DESCRIPTION_ERROR and apply nothing");
  await resolveConflicts(s, importId, a.resolve);
  const f = await importFacts(s, importId);
  const del = fieldsToDelete(f, a.deleteFields), choices = tabChoices(f, a.fieldTabs), modeOf = rightsModes(f, a.rightsMode);
  const deleted = del.flatMap((d) => d.fields), kanban = await kanbanItems(s, deleted);
  const marked = await openLocks(s, f.codes.bos, f.codes.menus, "apply"); // a lock over an open place of before is not this import's doing
  await setFieldModes(s, importId, f, del);
  for (const c of choices) await s.call(IMP + "save-import-tab-resolution", { importId, errorId: c.errorId, ...c.set });
  const tabless = choices.length ? tablessFields((await importFacts(s, importId)).errors) : f.tabless;
  const off = choices.filter((c) => tabless.find((t) => t.field === c.field)?.mode !== c.set.applyMode);
  if (off.length) throw new Error(`fieldTabs: the stand did not take the choice for ${off.map((c) => c.field).join(", ")}, nothing is applied`);
  await setPackageModes(s, importId, f, modeOf);
  await s.call(IMP + "save-import-description", { importId, value: a.description });
  const processId = await s.call("v2/process-indicator/pre-create-process");
  const applied = await s.call(IMP + "apply-import", { importId, processId });
  if (applied?.type && applied.type !== "APPLIED") throw new Error(`apply-import answered ${applied.type} — nothing was applied, the import stays ANALYZED`);
  const st = await waitProcess(s, processId).catch((e: any) => { throw new Error(e.message + openedWarning(f.atRisk)); });
  // with UPSERT the archive's word on tabs and menu items stands; a system field never keeps its rule by itself (IMPORTS §8)
  const asWritten = f.atRisk.filter((r) => !r.native && modeOf(r.key) === "UPSERT");
  const kept = await keepRules(s, f.atRisk.filter((r) => !asWritten.includes(r)));
  const written = await Promise.all(asWritten.map(async (r) => ({ r, now: await (await r.at()).load() })));
  // a rollback leaves a tab and a folder open; a menu item with a BO it closes again, but only for the viewers with a unit line in the archive (IMPORTS §5e, §8)
  const noLine = (r: KeptRule) => ((r.want.view?.orgUnitRecordList ?? []) as Unit[]).filter((u) => !hasLine(f.records, u.id)).map((u) => u.name);
  const final = (r: KeptRule) => !r.union || r.folder ? NOT_BACK : noLine(r).length ? ` (a rollback does not give it back to ${noLine(r).join(", ")})` : "";
  const opened = written.flatMap(({ r, now }) => ruleTexts(r, lostActions({ ...r, union: false }, now)).map((t) => t + final(r)));
  const byId = (p: Place | KeptRule) => `${p.key}/${p.id ?? p.what}`, named = new Set([...marked, ...f.atRisk].map(byId)), lockNotes: string[] = [];
  const bare = await openLocks(s, f.codes.bos, f.codes.menus, "apply").catch((e: any) => { lockNotes.push(`the locks are not read (${e.message}): a tab, a field or a menu item may be open to everyone though the archive locks it - bo_read, rights_read`); return [] as Place[]; });
  opened.push(...capped(bare.filter((p) => !named.has(byId(p)) && !named.has(`${p.key}/${p.what}`)).map((p) => `${placed(p)} - its lock came without a closed rule: open to everyone`)));
  // who lost a menu item is known only now: the analysis does not show what its line does to the rights
  for (const { r, now } of written) f.rights.get(r.key)!.rows.push(...lostSubjects(r, now).map(({ text, unit }): RightsRow => ({ by: "line", does: "takes", text, final: !!unit && !hasLine(f.records, unit.id) })));
  const data = await s.call(IMP + "load-import-data", { importId });
  const notes = [
    ...kept.notes, ...lockNotes,
    ...kanban.map((k) => `the menu item "${k.item}" was the kanban of the deleted field ${k.field} and went with it; a rollback brings the field back, not the item - menu_save makes it anew`),
    ...(a.rightsMode !== undefined && !f.rights.size ? ["rightsMode had nothing to act on: this import changes no rights"] : []),
    ...(kept.rulesPutBack.some((t) => t.startsWith("MENU")) ? ["a menu item keeps its former viewers beside the archive's; to open it or to take someone off: rights_save menu:<code>, or rightsMode UPSERT for menu:<code>"] : []),
  ];
  return clean({ importId, applied, process: { label: st?.label, percentage: st?.percentage }, status: data?.status, error: cut(data?.error),
    rights: f.rights.size ? rightsOut(f.rights) : undefined, rulesPutBack: kept.rulesPutBack, opened,
    deletedFields: deleted.map((d) => `${d.bo}.${d.code}`),
    notImported: tabless.filter((t) => t.mode === "SKIP").map((t) => `${t.field} - the stand has no tab ${t.archiveTab}; import it again with fieldTabs (CREATE${t.tabs.map((x: any) => `, ${x.tab}`).join("")})`),
    notes, log: await logRow(s, importId) });
}
const openedWarning = (rules: KeptRule[]) => rules.length ? `; closed rules it may have opened to everyone or taken units from - read them (rights_read) once it is over: ${rules.flatMap((r) => ruleTexts(r)).join("; ").slice(0, 1500)}` : "";

/** The users, groups and departments a rollback would delete: a unit line without the source ACCESS_RIGHTS counts as created by the import,
 *  also when the unit was on the stand before (IMPORTS §8 «Unit lines»). */
async function unitsRolledBack(s: Stand, preview: any): Promise<{ type: string; id: string; name: string; boId: string }[]> {
  const rows = (preview?.deleteItems ?? []).filter((x: any) => x.entityKind === "BOI");
  if (!rows.length) return [];
  const types: [string, string][] = [["PERSON", "PERSON"], ["PERSON_GROUP", "GROUP"], ["DEPARTMENT", "DEPARTMENT"]];
  const boIds = new Map(await Promise.all(types.map(async ([kind, type]) => [await s.call(BO_ + "load-bo-id-by-kind", { kind }).catch(() => null), type] as [string, string])));
  const units = rows.filter((x: any) => boIds.has(x.parentId)), all: Unit[] = units.length ? await orgUnits(s, "") : [];
  return units.map((x: any) => ({ type: boIds.get(x.parentId)!, id: x.code, boId: x.parentId, name: all.find((u) => u.id === x.code)?.name ?? "(not listed)" }));
}

/** A BO or a menu item a rollback restores, and which of its lines it undoes: `structure` = the BO line, `rights` = the rights line (a server that does not say: both). */
type Restored = { code: string; menu: boolean; structure: boolean; rights: boolean };
const PACKAGED = "holder-access:"; // a right of a package stands in the preview by itself and comes back exactly
const restoredItems = (preview: any): Restored[] => (preview?.restoreItems ?? []).filter((x: any) => x.category !== "SETTINGS" && !x.entityKind && !String(x.code).startsWith(PACKAGED))
  .map((x: any) => ({ code: String(x.code).replace(/#[A-Z_]+$/, ""), menu: x.category === "MENU",
    structure: x.structTypes?.includes("STRUCTURE") ?? true, rights: x.structTypes?.includes("ACCESS_RIGHTS") ?? true }));

/** The closed rules, as they stand now, that a rollback changes without a word (IMPORTS §8). `opened`: undoing a BO line it opens the BO's tabs and
 *  system fields, also the ones closed after the apply. `narrowed`: a rule it writes back loses every unit without a unit line in the archive -
 *  the view of a menu item with a BO (a folder keeps its viewers) and, undoing a rights line, the BO's own actions and fields, also a field that line never named. */
async function rulesRolledBack(s: Stand, items: Restored[]): Promise<{ opened: KeptRule[]; narrowed: KeptRule[] }> {
  const bos = await Promise.all(items.filter((x) => !x.menu).map(async ({ code, structure, rights }) => {
    const boId = await s.call(BO_ + "load-bo-id-by-code", { boCode: code }).catch(() => null);
    if (!boId) return { opened: [], narrowed: [] };
    const bo = await loadBo(s, boId), fields: any[] = bo.formFields ?? [];
    // a widget has no rule of its own; a system field is opened with the BO line, narrowed without it
    const own = [boPlace(s, code, boId, bo),
      ...fields.filter((f) => !f.widgetType && !(f.nativeFieldType && structure)).map((f) => fieldPlace(s, code, boId, fields, f))];
    const [opened, narrowed] = await Promise.all([structure ? boRules(s, code, boId, fields) : [], rights ? closedRules(fields, own) : []]);
    return { opened, narrowed };
  }));
  return { opened: bos.flatMap((b) => b.opened), narrowed: [...bos.flatMap((b) => b.narrowed), ...await menuRules(s, items.filter((x) => x.menu).map((x) => x.code), (m) => !isFolder(m))] };
}

/** Those of the narrowed rules' units that the rollback takes out, as rules to write back. An apply drops a unit without a line, so one that
 *  stands now did not come with the import: it goes `back`. Uncertain (`ask`) for a kind of unit that a conflict was mapped onto - the chosen
 *  one has no line either, and the stand does not name it -, beside a package of rights, whose holders have no lines, and when the lines are not readable. */
async function unitsNarrowed(s: Stand, importId: string, preview: any, rules: KeptRule[]): Promise<{ back: KeptRule[]; ask: KeptRule[] }> {
  if (!rules.length) return { back: [], ask: [] };
  const [records, data] = await Promise.all([recordLines(s, importId, true).catch(() => undefined), s.call(IMP + "load-import-data", { importId })]);
  const mapped = new Set(Object.values<any>(data?.conflicts ?? {}).filter((c) => c?.isResolved).map((c) => c.selectInstance?.exportedOrgUnitType));
  const packaged = (preview?.restoreItems ?? []).some((x: any) => String(x.code).startsWith(PACKAGED)), sure = (u: Unit) => !!records && !packaged && !mapped.has(u.type);
  const only = (r: KeptRule, pick: (u: Unit) => boolean): KeptRule[] => {
    const want = Object.fromEntries(closedActions(r.want).flatMap((k) => {
      const units = ((r.want[k].orgUnitRecordList ?? []) as Unit[]).filter((u) => !hasLine(records ?? [], u.id) && pick(u));
      return units.length ? [[k, { ...r.want[k], participants: false, authorsField: authorsBlock(), fromFields: {}, orgUnitRecordList: units }]] : [];
    }));
    return Object.keys(want).length ? [{ ...r, want, union: true, openStays: true, graceMs: SETTLE_MS }] : [];
  };
  return { back: rules.flatMap((r) => only(r, sure)), ask: rules.flatMap((r) => only(r, (u) => !sure(u))) };
}

/** The rules of tabs and system fields that the rights lines of an import set, as they stand now: a rollback does not return them to what they were
 *  before the import, and the stand no longer knows that (its diff is read live). `codes` = the BOs the rollback restores. */
async function rulesNotUndone(s: Stand, importId: string, codes: string[]): Promise<string[]> {
  const bos: any[] = await s.call(IMP + "load-import-bo-infos", {}, { importId }) ?? [];
  const texts = await Promise.all(bos.filter((b) => ["STRUCTURE", "ACCESS_RIGHTS"].every((t) => b.structTypes?.includes(t))).map(async (b) => {
    const r = await s.call(IMP + "load-import-bo-record", { importId, recordId: b.importRecordId }).catch((e: any) => ({ unread: e.message }));
    if (r.unread) return [`${b.name}: not readable (${r.unread})`];
    if (!codes.includes(r.code)) return [];
    const info = r.accessRightsInfo ?? {}, places: [string, any][] = [...(info.tabAccessRightsChange ?? []).map((c: any) => [`TAB · ${c.tabName ?? c.tabCode}`, c]),
      ...(info.fieldAccessRightsChange ?? []).filter((c: any) => c.fieldArchetype === "NATIVE").map((c: any) => [`FIELD · ${c.fieldName ?? c.fieldCode}`, c])];
    return places.flatMap(([what, c]) => {
      const { before: now, after } = c.accessGroupChange ?? {};
      return BO_ACTIONS.filter((k) => ruleOf(now?.[k]) || ruleOf(after?.[k])).map((k) => { const rule = ruleOf(now?.[k]); return `${r.code}: ${what} · ${k} · ${rule ? holders(rule) : "everyone"}`; });
    });
  }));
  return texts.flat();
}

/** The TAB_GROUPs that fieldTabs CREATE made in the BOs a rollback restores: it takes the fields away and leaves the group on the form (UI-API §5). */
async function tabGroupsLeft(s: Stand, importId: string, codes: string[]): Promise<string[]> {
  const made = new Map((await importErrors(s, importId)).filter((e) => e.errorType === "FIELD_TAB_NOT_FOUND" && e.tabApplyMode === "CREATE" && codes.includes(e.ownerBoInfo?.code))
    .map((e) => [`${e.ownerBoInfo.code}/${e.tabGroupCode}`, { bo: e.ownerBoInfo.code as string, group: e.tabGroupCode as string }]));
  const left = await Promise.all([...made.values()].map(async ({ bo, group }) => {
    const boId = await s.call(BO_ + "load-bo-id-by-code", { boCode: bo }).catch(() => null);
    const field = boId && ((await loadBo(s, boId)).formFields ?? []).find((f: any) => f.code === group);
    return field ? [`${bo}: the TAB_GROUP ${group} that fieldTabs CREATE made stays on the form - bo_fields_save {"code":"${bo}","delete":["${field.fieldId}"]} takes it off`] : [];
  }));
  return left.flat();
}

async function rollbackImport(s: Stand, importId: string, a: { confirm?: boolean; deleteUnits?: boolean }) {
  const preview = await s.call(IMP + "load-import-rollback-preview", { importId });
  const units = await unitsRolledBack(s, preview);
  const deletes = units.map((u) => `${u.type} "${u.name}" (${u.id})`).join(", ");
  const back = () => [...new Set(units.map((u) => u.boId))].map((boId) => `stand_call v2/business-object-instance/restore-bo-instance {"businessObjectId":"${boId}","boInstanceId":${JSON.stringify(units.filter((u) => u.boId === boId).map((u) => u.id))}}`).join("; ");
  const items = preview?.canRollback ? restoredItems(preview) : [], codes = items.filter((x) => !x.menu).map((x) => x.code);
  const [setByLine, groups] = items.length ? await Promise.all([rulesNotUndone(s, importId, codes), tabGroupsLeft(s, importId, codes)]) : [[], []];
  const lockNotes: string[] = [];
  /** `notUndone`: the rules the import set, and the ones it lost by the locks as they stand now - before the rollback a lock may be the archive's own, after it is the former one. */
  const notUndone = async (more: string[], why: string) => {
    const bare = await openLocks(s, items.filter((x) => !x.menu && x.structure).map((x) => x.code), items.filter((x) => x.menu).map((x) => x.code), "rollback")
      .catch((e: any) => { lockNotes.push(`the locks are not read (${e.message}): a tab, a system field or a folder may have lost its rule with the import - rights_read`); return [] as Place[]; });
    return [...capped(setByLine), ...capped(bare.map((p) => `${placed(p)} - its lock is on, but it is open to everyone: ${why}`)), ...groups, ...more];
  };
  const { opened, narrowed } = await rulesRolledBack(s, items), taken = await unitsNarrowed(s, importId, preview, narrowed);
  const unsure = "the rollback takes a unit without a unit line in the archive out of the right, and whether this one came with the import cannot be told, so it is not given back: ask the user, rights_save";
  if (!a.confirm) return clean({ preview, notUndone: await notUndone(taken.ask.flatMap((r) => ruleTexts(r)).map((t) => `${t} - ${unsure}`), "a rule it had before the import does not come back"), notes: lockNotes, deletesUnits: deletes ? `the rollback DELETES ${deletes} - a deleted user cannot log in, also when they were here before the import` : undefined,
    next: !preview?.canRollback ? "canRollback is false — not the latest applied import"
      : `show the user; import_rollback confirm:true undoes it${deletes ? ", with deleteUnits:true only when they agree to lose these users / groups" : ""}` });
  if (!preview?.canRollback) throw new Error(`canRollback is false (newerAppliedImportsCount ${preview?.newerAppliedImportsCount}) — not the latest applied import`);
  if (deletes && !a.deleteUnits) throw new Error(`the rollback would delete living users / groups - ${deletes} - though they may have been here before the import; a deleted user cannot log in. Nothing is rolled back. Ask the user; deleteUnits:true goes on, and brings-back is ${back()}`);
  const processId = await s.call("v2/process-indicator/pre-create-process");
  const result = await s.call(IMP + "rollback-import", { importId, processId });
  await waitProcess(s, processId).catch((e: any) => { throw new Error(e.message + openedWarning([...opened, ...taken.back, ...taken.ask])); });
  const since = Date.now(), [kept, ...gone] = await Promise.all([keepRules(s, [...opened, ...taken.back]),
    ...taken.ask.map(async (r) => lostSubjects(r, (await awaitLoss(r, since)).now, placed(r)).map((x) => `${x.text} - ${unsure}`))]);
  const closed = (await menuRules(s, items.filter((x) => x.menu).map((x) => x.code), (m) => !isFolder(m))).flatMap((r) => ruleTexts(r)), left = await notUndone(gone.flat(), "the mark of a rule an import lost, the rollback did not give it back - rights_save it");
  return clean({ importId, result, rulesPutBack: kept.rulesPutBack, notUndone: left, notes: [...kept.notes, ...lockNotes,
    ...(closed.length ? [`menu items closed now: ${closed.join("; ")}. A viewer the import itself had taken off comes back only with a unit line in the archive (IMPORTS §5e) - show the user this list, rights_save menu:<code> gives the view back`] : []),
    ...(deletes ? [`deleted with the import: ${deletes}; to bring them back: ${back()}`] : [])], log: await logRow(s, importId) });
}

/** Exactly these BOs through the server-side export basket (R4a); the user's own basket is put back. */
async function exportBos(s: Stand, ids: string[], o: { rights?: boolean; scripts?: boolean } = {}) {
  const records = await Promise.all(ids.map(async (id) => {
    const bo = await s.call("v2/business-objects/load-business-object-by-id", { businessObjectId: id });
    return { boId: id, boName: bo.name, boCategory: bo.boCategory, hasScript: !!bo.hasScript, isStructureExport: true,
      isAccessRightsExport: !!o.rights, isScriptsExport: !!o.scripts && !!bo.hasScript };
  }));
  const saved = (await s.call("struct/load-bo-export-records", { offset: 0, limit: 1000 })) ?? [];
  const others = { menuItems: await s.call("struct/count-menu-export-records"), globalMethods: await s.call("struct/load-export-is-global-methods"),
    settingsKinds: await s.call("struct/count-settings-export-kinds"), reportItems: await s.call("struct/count-report-export-records") };
  // remove-bo-export-records, not clear-export-records: clear also empties the menu, settings and report baskets (R4a step 6)
  if (saved.length) await s.call("struct/remove-bo-export-records", {}, saved.map((r: any) => r.boId));
  try {
    await s.call("struct/save-bo-export-records", {}, records);
    const processId = await s.call("v2/process-indicator/pre-create-process");
    const { data, name } = await s.bytes("struct/export-company-structure", { processId });
    return { data, name, others };
  } finally {
    await s.call("struct/remove-bo-export-records", {}, records.map((r) => r.boId));
    if (saved.length) await s.call("struct/save-bo-export-records", {}, saved);
  }
}

/** Process versions whose figures the stand has and the exported file has not: a version without a Script or Switch figure is exported empty, without a word (R4a). */
async function emptyProcesses(s: Stand, ids: string[], file: string): Promise<string[]> {
  const lines = archiveLines(file), out: string[] = [], of = (c: string) => lines.filter((l) => String(l["@class"]).endsWith(`.${c}`));
  for (const boId of ids) {
    const bo = await s.call("v2/business-objects/load-business-object-by-id", { businessObjectId: boId });
    if (bo?.boCategory !== "BO_PROCESS") continue;
    const line = of("BoStructDto").find((l) => l.code === bo.code), pv = line && of("BoProcessVersionsStructDto").find((l) => l.oldId === line.oldId);
    for (const v of (await s.call(PE2_ + "load-bo-process-versions", { boId })) ?? []) {
      if (!v.isWork && !v.isTest) continue; // no other version is exported
      const figures: any[] = Object.values((await s.call(PE_ + "load-bo-process-def", { boProcessId: v.boProcessId }))?.figures ?? {});
      const got = v.isWork ? pv?.workProcess : pv?.processVersions?.[v.boProcessId];
      if (figures.length < 2 || Object.keys(got?.figureStructs ?? {}).length) continue; // an Enter alone is no loss
      out.push(`process ${bo.code}, version ${v.version}: ${figures.length} figures on the stand, none in the file - ${figures.some((f) => /^(Script|Switch)$/.test(f.type))
        ? "do not amend or move this file; export again" : "a version without a Script or Switch figure is exported EMPTY; add a Script figure to it (process_edit), then export again"} (R4a)`);
    }
  }
  return out;
}

// ── notifications ────────────────────────────────────────────────────────────────────────────────────────

const seenAtStart = new Map<string, Set<string>>(); // account key → notification ids present before this session's first stand call

/** Before the first stand call of a session, note which notifications already exist — what appears later is ours. */
async function baseline(t: Tool, args: any) {
  if (t.offline) return;
  try { const s = stand(args); if (!seenAtStart.has(s.c.key)) await notifications(s, 100); } catch {}
}

async function notifications(s: Stand, limit: number) {
  const rows = (await s.call("v2/user-notification/load-notifications", {}, { paging: { offset: 0, limit } })) ?? [];
  if (!seenAtStart.has(s.c.key)) seenAtStart.set(s.c.key, new Set(rows.map((r: any) => r.row?.id)));
  const before = seenAtStart.get(s.c.key)!;
  return rows.map((r: any) => ({ id: r.row?.id, header: r.row?.header, body: cut(r.row?.body, 200), happenedAt: r.row?.happenedAt, newThisSession: !before.has(r.row?.id) }));
}

// ── the constructor (MYBPM-UI-API.md R1, R2, R2a, §5i, §5j) ──────────────────────────────────────────────

const BO_ = "v2/business-objects/";
const ru = (v: string | null) => ({ KAZ: null, ENG: null, RUS: v, QAZ: null });
const WIDGETS = ["BUTTON", "IFRAME", "SIGNATURE", "CAPTCHA", "CURRENT_DATE", "CURRENT_DAY", "CURRENT_MONTH", "CURRENT_DAY_AND_MONTH", "CURRENT_YEAR", "CURRENT_USER"];
const NATIVES = ["CREATED_AT", "CREATED_BY", "LAST_MODIFIED_AT", "LAST_MODIFIED_BY", "OPEN_COUNT", "IN_MIGRATION_UPDATED_AT"];
/** The table «Cell of each type» (MYBPM-IMPORTS.md 0.8): in the skill's reference files, skills/mybpm-imports/references/
 *  beside mcp/ in the repository and the plugin, beside server/ in the .mcpb; the table sits in one of them. */
let CELLS: Record<string, CellRule> | undefined;
function cells(): Record<string, CellRule> {
  if (CELLS) return CELLS;
  const dir = join(HERE, "..", "skills", "mybpm-imports", "references");
  if (!existsSync(dir)) throw new Error(`${dir} not found — the cell heights and widths come from the table «Cell of each type» of MYBPM-IMPORTS.md (0.8)`);
  const doc = readdirSync(dir).filter((n) => n.endsWith(".md")).sort().map((n) => readFileSync(join(dir, n), "utf8")).join("");
  CELLS = cellTable(doc);
  if (!Object.keys(CELLS).length) throw new Error(`${dir} holds no table «Cell of each type» (MYBPM-IMPORTS.md 0.8)`);
  return CELLS;
}
const HEADING = (t: string) => `<div style="font-size:18px;font-weight:700;color:#1f2d3d;border-bottom:1px solid #d9dee5;padding-bottom:6px">${t}</div>`;
const WIDGET_CODE: Record<string, [controller: string, method: string, idKey: string]> = {
  SIGNATURE: ["signature", "save-signature-code", "signatureId"], BUTTON: ["button", "save-button-code", "buttonId"],
  IFRAME: ["iframe", "save-iframe-code", "iframeId"], CAPTCHA: ["captcha", "save-captcha-code", "captchaId"],
  CURRENT_USER: ["widget-current-user", "save-current-user-code", "currentUserId"],
  ...Object.fromEntries(["CURRENT_DATE", "CURRENT_DAY", "CURRENT_MONTH", "CURRENT_DAY_AND_MONTH", "CURRENT_YEAR"]
    .map((t) => [t, ["current-date", "save-current-date-code", "currentDateId"]])),
};
/** A field's type for a reader: a widget's own (CURRENT_USER comes as type "BO" with widgetType "CURRENT_USER"). */
const fieldType = (f: any) => f.widgetType ?? f.type ?? f.nativeFieldType;
/** A widget's code as its own controller reads it: load-business-object-by-id gives some widgets none (CURRENT_USER: code
 *  null) and the setters are asynchronous (~3 s, UI-API §5i «A widget's code and url»). `want` = poll until it reads that. */
async function widgetCode(s: Stand, boId: string, f: any, want?: string) {
  const w = WIDGET_CODE[f.widgetType ?? f.type];
  if (!w) return f.code;
  for (let i = 0; ; i++) {
    const got = await s.call(`v2/${w[0]}/${w[1].replace("save-", "load-")}`, { boId, [w[2]]: f.fieldId });
    if (want === undefined || got === want || i >= 20) return got;
    await sleep(500);
  }
}
// dropped on a field that is being added: a second patch on the saved field sets them (§5h «Поведение»)
const LOST_ON_ADD = ["useAsKeyInMigration", "needMarkNew", "needAddToParticipants"];

type Opt = string | { label: string; code?: string; color?: string };
type FieldSpec = { label?: string; type: string; code?: string; refBoId?: string; viewType?: "TABLE" | "SINGLE"; options?: Opt[];
  required?: boolean; unique?: boolean; readonly?: boolean; column?: boolean; cols?: number; rows?: number; x?: number; y?: number;
  tab?: string; heading?: boolean; html?: string; url?: string; questionnaire?: { rows?: Opt[]; columns?: Opt[] }; steps?: Opt[]; set?: Record<string, unknown> };

/** A key the tool does not know is refused, not dropped: an unknown key used to be ignored without a word. */
function onlyKeys(what: string, o: object, known: string[]) {
  const bad = Object.keys(o).filter((k) => !known.includes(k));
  if (bad.length) throw new Error(`${what}: unknown key${bad.length > 1 ? "s" : ""} ${bad.map((k) => `«${k}»`).join(", ")} — known: ${known.join(", ")}; any other key of the field DTO goes inside set:{…}`);
}

// the keys of a bo_fields_save `edit` item — its schema below
const EDIT_KEYS = ["fieldId", "label", "required", "unique", "readonly", "column", "x", "y", "cols", "rows", "html", "optionCodes", "steps", "set"];

/** PROGRESS_BAR steps as the field DTO holds them; a step keeps the id of an old step with its code or label, a new one gets a minted id. */
async function progressSteps(s: Stand, steps: Opt[], old: any[] = []) {
  const items = steps.map((o) => (typeof o === "string" ? { label: o } : o));
  const kept = items.map((v) => old.find((x) => (v.code && x.code === v.code) || x.label === v.label)?.id);
  const ids = await freshIds(s, kept.filter((x) => !x).length);
  return items.map((v, j) => ({ id: kept[j] ?? ids.shift(), orderIndex: j, label: v.label, code: v.code ?? null, labelMap: ru(v.label) }));
}

const FIELD_SPEC = { type: "object", required: ["type"], properties: {
  label: { type: "string", description: "The label — the field's code is NOT derived from it if you pass `code`; get it right the first time (trap 22)." },
  type: { type: "string", description: "A field type of UI-API §5i (INPUT_TEXT, INPUT_NUMBER, DATE, FULL_DATE, DROPDOWN_SINGLE, BO, CO, TEXTAREA, STATIC_TEXT, …), a widget (BUTTON, IFRAME, SIGNATURE, CAPTCHA, CURRENT_DATE…, CURRENT_USER) or a system field (CREATED_AT, CREATED_BY, LAST_MODIFIED_AT, LAST_MODIFIED_BY, OPEN_COUNT, IN_MIGRATION_UPDATED_AT)." },
  code: { type: "string", description: "The code by the naming convention (0U.5 rule 12: English snake_case, `is_*` for a CHECKBOX); set right after the save. Pass it for every field and widget." },
  refBoId: { type: "string", description: "BO / CO: the BO shown (a user field: personBoId of stand_list); DROPDOWN_SINGLE: the dictionary it reads (optionSource FROM_BO)." },
  viewType: { type: "string", enum: ["TABLE", "SINGLE"], description: "BO / CO: a table (6 rows high, full width) or one chip (3 rows). Default TABLE." },
  options: { type: "array", items: {}, description: "DROPDOWN_SINGLE / RADIO_BUTTON_GROUP: the local list (FROM_FIELD); CHECKLIST: its items. A string or {label, code, color}." },
  required: { type: "boolean" }, unique: { type: "boolean" }, readonly: { type: "boolean", description: "Never together with required." },
  column: { type: "boolean", description: "A registry column. Default: the first field, plus required / unique ones; 6 at most (R1 «Layout»)." },
  cols: { type: "number", description: "Width of 15. Short fields that belong together share a row — consecutive fields that fit are packed into one row: 5 + 5 + 5, a pair 5 + 10 / 10 + 5; one grid per form (IMPORTS 0.8: 8 + 7 only when every row of ≥ 2 cells next to it is 8 + 7 too). Default 15; a short field left alone in its row gets x 0, cols 8 instead (15 when the row below would float up into the empty half) — give `cols` to pair fields by meaning, a lone field is at most 2 per form. Held to the table of IMPORTS 0.8: a narrow INPUT_NUMBER gets at most 5, a kind with a min px (INPUT_PHONE, DATE, PERIOD …) at least the cols its box needs in the record window (W 10 unless `window.w` says otherwise; a tab is narrower) — a change shows in notes." },
  rows: { type: "number", description: "Height; default by type (R1 «Layout»: 3 one-line, 6 text/table/file, 8 questionnaire/map)." },
  x: { type: "number" }, y: { type: "number", description: "x / y on every field = you own the layout; otherwise it is packed for you." },
  tab: { type: "string", description: "The tab label this field goes on: every field with a `tab` lands in one TAB_GROUP (code `tabs`) placed where the first of them stands; tabs in order of appearance, the first is the default." },
  heading: { type: "boolean", description: "STATIC_TEXT: a section heading (the styled <div> of R1 «Layout», label hidden, no column)." },
  html: { type: "string", description: "STATIC_TEXT: the HTML shown." },
  questionnaire: { type: "object", description: "QUESTIONNAIRE: {rows, columns} — the question rows and the answer columns, each a string or {label, code}. Default one row «Вопрос 1» and columns «Да», «Нет»: an empty label makes the constructor form invalid, its СОХРАНИТЬ greys out (§5b).", properties: { rows: { type: "array", items: {} }, columns: { type: "array", items: {} } } },
  url: { type: "string", description: "BUTTON / IFRAME: its url (https only for an IFRAME)." },
  steps: { type: "array", items: {}, description: "PROGRESS_BAR: its steps in order, each a string or {label, code}; the step ids are minted (a step without one breaks the save, §5i)." },
  set: { type: "object", description: "Any other key of the field DTO, e.g. {\"params\":{\"viewType\":\"TILE\",\"contentType\":\"ALL\"}} for a FILE_UPLOAD (§5h, §5i)." },
} };

// keys an edit sends that read back in another form (HTML through the sanitizer, labelMap / options / steps / the registry
// order filled or renumbered by the server, flags of the save itself) — not compared
const UNCOMPARED = new Set(["fieldId", "labelMap", "staticValueMap", "options", "progressSteps", "tableColOrderIndex", "needFreezeWhenScroll",
  "deletedFieldOptionIds", "deletedFieldProgressStepIds", "deletedFieldTabIds"]);
/** Where a value sent in an edit is not what the field reads back ("" = kept): a tab list by its default tab (an edit
 *  never moves it, UI-API §5b «Tabs»), an object key by key, other lists not compared, null / undefined / false alike. */
function offBy(sent: unknown, got: any): string {
  const norm = (v: unknown) => (v === undefined || v === null || v === false ? null : v);
  if (Array.isArray(sent)) {
    if (!sent.every((x) => x && typeof x === "object" && "isDefault" in x)) return "";
    const want = sent.find((x: any) => x.isDefault)?.id, have = (got ?? []).find((x: any) => x.isDefault)?.id;
    return want && want !== have ? `default tab ${have} kept, not ${want}` : "";
  }
  if (sent && typeof sent === "object")
    return Object.entries(sent).map(([k, v]) => { const o = offBy(v, got?.[k]); return o && `${k} ${o}`; }).filter(Boolean).join(", ");
  return norm(sent) === norm(got) ? "" : `= ${JSON.stringify(got ?? null)}, not ${JSON.stringify(sent)}`;
}
/** A nested table's column widths are PERCENTS (UI-API §5b «width»): shown columns without one share 100 − sum, so at a
 *  sum ≥ 100 they get none and squeeze to their content. */
function nestedWidths(fields: any[]): string[] {
  return fields.filter((f) => f.type === "BO" && f.viewType === "TABLE").flatMap((f) => {
    const shown = (f.boFieldRefs ?? []).filter((r: any) => r.toShow), sum = shown.reduce((n: number, r: any) => n + (r.tableWidth || 0), 0);
    const bare = shown.filter((r: any) => !r.tableWidth);
    return sum >= 100 && bare.length ? [`nested table «${nameOf(f)}»: column widths sum to ${sum} % — ${bare.map((r: any) => r.label).join(", ")} get no width and squeeze; keep the sum under 100`] : [];
  });
}
/** The notes of an edit the stand did not keep — every key sent, read back (trap 108: an edit of a field added seconds before is lost). */
function editsKept(sent: any[], fields: any[]): string[] {
  return sent.flatMap((e) => {
    const f = fields.find((x) => x.fieldId === e.fieldId);
    if (!f) return [];
    const off = Object.entries(e).filter(([k]) => !UNCOMPARED.has(k)).map(([k, v]) => { const o = offBy(v, f[k]); return o && `${k} ${o}`; }).filter(Boolean);
    return off.length ? [`edit of «${nameOf(f)}» not kept: ${off.join("; ")} — bo_read shows the field; a tab group's default moves only by an archive import (UI-API §5b «Tabs»)`] : [];
  });
}

/** save-business-object-portion: the JSON cut at 80 000 characters, each part carrying the previous part's id (R1 step 7). */
async function savePortion(s: Stand, payload: object) {
  const json = JSON.stringify(payload);
  let id: string | null = null;
  for (let i = 0, n = Math.max(1, Math.ceil(json.length / 80000)); i < n; i++)
    id = await s.call(BO_ + "save-business-object-portion", {}, { jsonPart: json.slice(i * 80000, (i + 1) * 80000), orderIndex: i, isLast: i === n - 1, id });
}

const loadBo = (s: Stand, id: string) => s.call(BO_ + "load-business-object-by-id", { businessObjectId: id });

// Every BO group with its BOs (records) in one call. load-bo-groups leaves out a group that holds no BO the user sees,
// whatever forEdit says (MYBPM-UI-API.md R1), so it never shows an empty group.
const boGroups = async (s: Stand): Promise<any[]> => (await s.call(BO_ + "load-business-object-groups", { forEdit: true })) ?? [];

async function groupOf(s: Stand, group: string) {
  const groups = await boGroups(s);
  const g = groups.find((x: any) => x.id === group) ?? groups.filter((x: any) => x.name?.toLowerCase() === group.trim().toLowerCase())[0];
  if (!g) throw new Error(`no BO group «${group}» — the group must exist (bo_groups lists them): ${groups.map((x: any) => x.name).join(", ")}`);
  return g;
}

async function freshIds(s: Stand, n: number): Promise<string[]> {
  const ids: string[] = [];
  while (ids.length < n) {
    const got = (await s.call("v2/id-loader/load-portion")) ?? [];
    if (!got.length) throw new Error("v2/id-loader/load-portion returned no ids");
    ids.push(...got);
  }
  return ids.slice(0, n);
}

/** The columns of a reference: the target's registry columns, else its first field; at most 5 shown (trap 53). */
async function boFieldRefs(s: Stand, refBoId: string) {
  const t = await loadBo(s, refBoId);
  const fields = [...(t.formFields ?? [])]
    .sort((a, b) => (a.gridPosition?.y ?? 0) - (b.gridPosition?.y ?? 0) || (a.gridPosition?.x ?? 0) - (b.gridPosition?.x ?? 0))
    .sort((a, b) => (a.tableColOrderIndex ?? 0) - (b.tableColOrderIndex ?? 0));
  const any = fields.some((f) => f.tableColToShow), refs: any[] = [];
  for (const g of fields) {
    let toShow = !!g.tableColToShow || (!any && !refs.some((x) => x.toShow));
    if (["TAB_GROUP", "PROGRESS_BAR", "STATIC_TEXT"].includes(g.type) || refs.filter((x) => x.toShow).length >= 5) toShow = false;
    refs.push({ fieldId: g.fieldId, label: g.label, toShow, type: g.type, checked: false, orderIndex: g.tableColOrderIndex, gridPosition: g.gridPosition });
  }
  return refs;
}

const isRef = (f: FieldSpec) => f.type === "BO" || f.type === "CO";
const cellSpec = (f: FieldSpec) => cellRuleOf(cells(), f.type, f.viewType ?? (f.set?.params as any)?.viewType);
// n of an `items` cell (CHECKLIST, RADIO_BUTTON_GROUP) = the spec's `options`, not itemsOf(): the table names the archive key
// (defaultValue, fieldOptionsStruct.options), and the field saved here is the API DTO, where the same items sit elsewhere
// (`options`). layoutLint() then counts them on the export by the table's key, so a gap between the two is a «layout lint» note.
const heightOf = (f: FieldSpec) => f.rows ?? (rowsOf(cellSpec(f), f.options?.length ?? 0) || 3);
const aloneOf = (f: FieldSpec) => cellSpec(f)?.place === "alone";
const visible = (f: FieldSpec) => !["STATIC_TEXT", "TAB_GROUP"].includes(f.type) && !NATIVES.includes(f.type);

type Cell = { x: number; y: number; cols: number; rows: number };
/** The cols a field takes: its `cols` (15 for an `alone` kind), kept within the table's width (IMPORTS 0.8): a `narrow` kind
 *  at most 5, a kind with a min px at least ⌈(min px + 1) / colPx⌉ in a window of width `win` (0 = no window), `lvl` tabs deep.
 *  A `cols` the caller gave and this changes goes into the notes. */
function colsOf(f: FieldSpec, win: number, lvl: number, notes: string[], where: string): number {
  const k = cellSpec(f), cols = aloneOf(f) ? 15 : Math.min(15, Math.max(1, f.cols ?? 15));
  const fit = Math.min(maxColsOf(k), Math.max(cols, win ? minColsOf(k, win, lvl) : 0));
  if (fit !== cols && f.cols !== undefined)
    notes.push(`${where}: «${f.label ?? f.type}» cols ${cols} → ${fit} — ${fit < cols ? `a ${k!.kind} is narrow, at most 5 columns`
      : `a ${k!.kind} box needs ${k!.minPx} px in a window w ${win}${lvl ? " on a tab" : ""}`} (IMPORTS 0.8)`);
  return fit;
}

/** A short field the caller gave no `cols` and that stands alone in its row → `x 0, cols 8` (IMPORTS 0.8), unless its box needs
 *  more there or a cell of the row right below starts in columns 8–14 (it would float up into the empty half) — then it keeps 15. */
function shortenLone(specs: FieldSpec[], cells: Cell[], win: number, lvl: number) {
  const ys = [...new Set(cells.map((c) => c.y))];
  ys.forEach((y, i) => {
    const row = cells.filter((c) => c.y === y), f = specs[cells.indexOf(row[0])], k = cellSpec(f);
    if (row.length !== 1 || f.cols !== undefined || loneColsOf(k)[0] !== 8 || (win && minColsOf(k, win, lvl) > 8)) return;
    if (!cells.some((c) => c.y === ys[i + 1] && c.x >= 8)) row[0].cols = 8;
  });
}

/** Pack the fields of one container (the form or a tab, `lvl` 0 / 1) into rows of 15 columns, from `y0` down (R1 «Layout»). */
function pack(specs: FieldSpec[], y0: number, notes: string[], where: string, win: number, lvl: number): { cells: Cell[]; bottom: number } {
  const cells: Cell[] = [];
  let y = y0, row: Cell[] = [];
  const close = () => {
    if (!row.length) return;
    y += row[0].rows; row = [];
  };
  for (const f of specs) {
    const cols = colsOf(f, win, lvl, notes, where), rows = heightOf(f);
    const used = row.reduce((n, c) => n + c.cols, 0);
    if (row.length && (aloneOf(f) || used + cols > 15 || row[0].rows !== rows)) close();
    const c = { x: row.reduce((n, c) => n + c.cols, 0), y, cols, rows };
    row.push(c); cells.push(c);
  }
  close();
  shortenLone(specs, cells, win, lvl);
  if (specs.filter(visible).length > 12) notes.push(`${where}: ${specs.filter(visible).length} visible fields — over 12 asks for tabs (pass \`tab\`)`);
  return { cells, bottom: y };
}

const bottomOf = (fields: any[]) => Math.max(0, ...fields.filter((f) => !f.tabId).map((f) => (f.gridPosition?.y ?? 0) + (f.gridPosition?.rows ?? 0)));

/**
 * Generate, lay out and save new fields on a BO in one portion save (R1 steps 5–7, §5i), then the second patch,
 * the codes and widget urls. Returns what was added and the layout notes.
 */
async function addFields(s: Stand, boId: string, specs: FieldSpec[], window?: boolean | { w?: number; h?: number }) {
  const notes: string[] = [];
  specs.forEach((f, i) => onlyKeys(`field ${i} («${f.label ?? f.type}»)`, f, Object.keys(FIELD_SPEC.properties)));
  const bo = await loadBo(s, boId);
  const own = specs.every((f) => f.x !== undefined && f.y !== undefined);
  const plain = specs.filter((f) => !f.tab), tabbed = specs.filter((f) => f.tab);
  const tabLabels = [...new Set(tabbed.map((f) => f.tab!))];
  const added: any[] = [], edits: any[] = [], later: { spec: FieldSpec; dto: any }[] = [];
  const hadColumn = (bo.formFields ?? []).some((f: any) => f.tableColToShow);

  // where everything goes: the top level gets the plain fields and, at the first tabbed field's place, one TAB_GROUP
  const groupAt = tabbed.length ? specs.indexOf(tabbed[0]) : -1;
  const top: FieldSpec[] = plain.slice();
  const groupSpec: FieldSpec = { type: "TAB_GROUP", label: undefined, code: "tabs" };
  if (groupAt >= 0) top.splice(specs.slice(0, groupAt).filter((f) => !f.tab).length, 0, groupSpec);
  // the window the cells are sized for (IMPORTS 0.8 «Cell width in px»): the one asked for, the BO's own when it is left as it is,
  // else 10 — the narrower of the two the layout below may choose (10 / 12), so a min px holds in either; none for a panel or a page tab
  const cellWin = bo.boCategory === "BO_PANEL" || bo.instanceViewType === "TAB" ? 0
    : (typeof window === "object" && window.w) || (window === false ? bo.gridLayoutPosition?.w ?? 10 : 10);
  const tabPacks = tabLabels.map((t) => pack(tabbed.filter((f) => f.tab === t), 0, notes, `tab «${t}»`, cellWin, 1));
  if (groupAt >= 0) groupSpec.rows = Math.max(...tabPacks.map((p) => p.bottom)) + 3;
  const y0 = bottomOf(bo.formFields ?? []);
  const topPack = own ? { cells: [], bottom: 0 } : pack(top, y0, notes, "form", cellWin, 0);
  const tabIds = tabLabels.length ? await freshIds(s, tabLabels.length) : [];

  const grid = (f: FieldSpec) => ({ rows: f.questionnaire?.rows?.length ? f.questionnaire.rows : ["Вопрос 1"], columns: f.questionnaire?.columns?.length ? f.questionnaire.columns : ["Да", "Нет"] });
  const optIds = await freshIds(s, specs.reduce((n, f) => n + (["DROPDOWN_SINGLE", "RADIO_BUTTON_GROUP"].includes(f.type) ? f.options?.length ?? 0
    : f.type === "QUESTIONNAIRE" ? grid(f).rows.length + grid(f).columns.length : 0), 0));
  let column = (bo.formFields ?? []).filter((f: any) => f.tableColToShow).length;

  const make = async (f: FieldSpec, cell: Cell | undefined, tabId: string | undefined) => {
    const dto = WIDGETS.includes(f.type) ? await s.call(BO_ + "generate-business-form-widget", { widgetType: f.type })
      : NATIVES.includes(f.type) ? await s.call(BO_ + "generate-business-form-field-by-native", { nativeType: f.type })
      : await s.call(BO_ + "generate-business-form-field", { boId, fieldType: f.type, ...(isRef(f) && f.refBoId ? { fieldBoId: f.refBoId } : {}) });
    if (!dto?.fieldId) throw new Error(`the stand made no field for ${f.type}${f.type === "PARTICIPANTS" ? " (PARTICIPANTS cannot be created)" : ""}`);
    const gridPosition = own && f.x !== undefined ? { x: f.x, y: f.y!, cols: f.cols ?? 15, rows: heightOf(f) } : cell!;
    const edit: any = { fieldId: dto.fieldId, gridPosition, needFreezeWhenScroll: false };
    const set = (k: string, v: unknown) => { dto[k] = v; edit[k] = v; };
    dto.gridPosition = gridPosition;
    if (f.label) { set("label", f.label); set("labelMap", ru(f.label)); }
    if (tabId) set("tabId", tabId);
    if (f.required) set("isRequired", true);
    if (f.unique) set("isUnique", true);
    if (f.readonly) set("isReadonly", true);
    if (f.type === "STATIC_TEXT") {
      set("staticValueMap", ru(f.heading ? HEADING(f.html ?? f.label ?? "") : f.html ?? ""));
      if (f.heading) set("hideLabel", true);
    }
    if (isRef(f) && f.refBoId) {
      set("refBoId", f.refBoId); set("viewType", f.viewType ?? "TABLE"); set("boFieldRefs", await boFieldRefs(s, f.refBoId));
    }
    if ((f.type === "CREATED_BY" || f.type === "LAST_MODIFIED_BY") && f.viewType) set("viewType", f.viewType);
    if (f.type === "DROPDOWN_SINGLE" && f.refBoId) { set("optionSource", "FROM_BO"); set("refBoId", f.refBoId); set("options", []); }
    if (["DROPDOWN_SINGLE", "RADIO_BUTTON_GROUP"].includes(f.type) && f.options?.length) {
      set("optionSource", "FROM_FIELD"); set("refBoId", null);
      set("options", f.options.map((o, j) => { const v = typeof o === "string" ? { label: o } : o;
        return { instanceId: null, id: optIds.shift(), label: v.label, color: v.color ?? null, code: v.code ?? null, orderIndex: j, hiddenInKanban: false, labelMap: ru(v.label) }; }));
    }
    // the generator returns one row and one column with empty labels — the constructor then cannot save the BO (§5b)
    if (f.type === "QUESTIONNAIRE") {
      const { rows, columns } = grid(f), item = (o: Opt, j: number, isColumn: boolean) => { const v = typeof o === "string" ? { label: o } : o;
        return { id: optIds.shift(), label: v.label, labelMap: ru(v.label), orderIndex: j, isColumn, ...(v.code ? { code: v.code } : {}) }; };
      set("questionnaires", [...rows.map((o, j) => item(o, j, false)), ...columns.map((o, j) => item(o, j, true))]);
    }
    if (f.steps?.length) {
      if (f.type !== "PROGRESS_BAR") throw new Error(`«${f.label ?? f.type}»: steps belong to a PROGRESS_BAR`);
      set("progressSteps", await progressSteps(s, f.steps));
    }
    if (f.type === "CHECKLIST" && f.options?.length) {
      set("defaultValue", JSON.stringify(f.options.map((o) => ({ label: typeof o === "string" ? o : o.label, checked: false })))); set("isAppendable", true);
    }
    const wantColumn = f.column ?? ((f.required || f.unique) ? true : !hadColumn && column === 0 && visible(f) && !WIDGETS.includes(f.type) ? true : undefined);
    if (wantColumn !== undefined) {
      set("tableColToShow", wantColumn);
      if (wantColumn) set("tableColOrderIndex", column++);
    }
    for (const [k, v] of Object.entries(f.set ?? {})) set(k, v);
    added.push(dto); edits.push(edit); later.push({ spec: f, dto });
    return dto;
  };

  for (const [i, f] of top.entries()) {
    if (f !== groupSpec) { await make(f, topPack.cells[i], undefined); continue; }
    const g = await make(f, topPack.cells[i] ?? { x: 0, y: y0, cols: 15, rows: f.rows! }, undefined);
    const tabs = tabLabels.map((t, j) => ({ id: tabIds[j], label: t, labelMap: ru(t), isActive: j === 0, chosenAccessRight: false, orderIndex: j, isInvalid: false, isRight: false, isDefault: j === 0 }));
    g.tabs = tabs; edits[edits.length - 1].tabs = tabs;
    for (const [j, t] of tabLabels.entries()) {
      const mine = tabbed.filter((x) => x.tab === t);
      for (const [k, x] of mine.entries()) await make(x, tabPacks[j].cells[k], tabIds[j]);
    }
  }
  if (column > 6) notes.push(`${column} registry columns — 6 at most (R1 «Layout»): pass column:false on the minor ones`);

  bo.formFields = [...(bo.formFields ?? []), ...added];
  await savePortion(s, { businessObject: bo, editedFields: edits, addedFieldIds: added.map((f) => f.fieldId), deletedFieldIds: [] });

  // the keys an added field loses, in ONE patch per field (a same-field patch without needMarkNew resets it)
  const second = later.map(({ dto }) => ({ fieldId: dto.fieldId, ...Object.fromEntries(LOST_ON_ADD.filter((k) => dto[k]).map((k) => [k, true])) }))
    .filter((p) => Object.keys(p).length > 1);
  if (second.length) {
    const saved = await loadBo(s, boId);
    for (const f of saved.formFields ?? []) Object.assign(f, second.find((p) => p.fieldId === f.fieldId) ?? {});
    await savePortion(s, { businessObject: saved, editedFields: second, addedFieldIds: [], deletedFieldIds: [] });
  }

  // codes (0U.5 rule 4 + 12) and widget urls — after the save, each by its own setter, all in PARAMS; a setter
  // called right after the save does not see the field yet (NoBoFieldWithId) — it is retried until it does
  const uncoded: string[] = [];
  const settled = async <T>(go: () => Promise<T>): Promise<T> => {
    for (let i = 0; ; i++) {
      try { return await go(); } catch (e: any) { if (i >= 20 || !/NoBoFieldWithId/.test(e.message)) throw e; await sleep(500); }
    }
  };
  for (const { spec, dto } of later) {
    const w = WIDGET_CODE[spec.type];
    if (spec.code && w) {
      await settled(() => s.call(`v2/${w[0]}/${w[1]}`, { boId, [w[2]]: dto.fieldId, code: spec.code }));
      const got = await widgetCode(s, boId, { fieldId: dto.fieldId, widgetType: spec.type }, spec.code);
      if (got !== spec.code) notes.push(`«${spec.label ?? spec.type}»: the widget code reads back «${got}», not «${spec.code}» after 10 s — bo_code_set it`);
    }
    else if (spec.code && !NATIVES.includes(spec.type))
      await settled(() => s.call(BO_ + "save-business-field-code", { businessObjectId: boId, businessFieldId: dto.fieldId, businessFieldCode: spec.code }));
    else if (!NATIVES.includes(spec.type) && !(spec.type === "STATIC_TEXT")) uncoded.push(spec.label ?? spec.type);
    if (spec.url && spec.type === "BUTTON") await settled(() => s.call("v2/button/save-button-url", { boId, buttonId: dto.fieldId, url: spec.url }));
    if (spec.url && spec.type === "IFRAME") await settled(() => s.call("v2/iframe/save-iframe-url", { boId, iframeId: dto.fieldId, url: spec.url }));
  }
  // option codes: ADD generates them from the labels, and a little after the save — an EDIT of `options` (what the
  // constructor sends) made too early is overwritten; so it goes after the setters above, read back, repeated
  const wantCodes = (spec: FieldSpec) => (spec.options ?? []).map((o) => (typeof o === "string" ? null : o.code ?? null));
  const coded = later.filter(({ spec }) => ["DROPDOWN_SINGLE", "RADIO_BUTTON_GROUP"].includes(spec.type) && wantCodes(spec).some(Boolean));
  const byOrder = (f: any) => [...(f?.options ?? [])].sort((a: any, b: any) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  for (let i = 0; coded.length; i++) {
    const cur = await loadBo(s, boId), edits: any[] = [], off: string[] = [];
    for (const { spec, dto } of coded) {
      const f = (cur.formFields ?? []).find((x: any) => x.fieldId === dto.fieldId), opts = byOrder(f), codes = wantCodes(spec);
      const wrong = codes.map((c, j) => (c && opts[j]?.code !== c ? `${c} → ${opts[j]?.code}` : null)).filter(Boolean);
      if (!f || !wrong.length) continue;
      off.push(`«${spec.label ?? spec.type}»: ${wrong.join(", ")}`);
      f.options = opts.map((o: any, j: number) => (codes[j] ? { ...o, code: codes[j] } : o));
      edits.push({ fieldId: f.fieldId, options: f.options });
    }
    if (!edits.length) break;
    if (i >= 4) { notes.push(`option codes not kept (set them in the field body of the constructor): ${off.join("; ")}`); break; }
    if (i) await sleep(1000);
    await savePortion(s, { businessObject: cur, editedFields: edits, addedFieldIds: [], deletedFieldIds: [] });
  }
  if (uncoded.length) notes.push(`no \`code\` given — the server's transliteration stays (0U.5 rule 12 wants English snake_case): ${uncoded.join(", ")}`);
  if (tabLabels.length) notes.push("tab codes stay derived from the tab labels (rule 12 wants tab_*) — set them in the constructor's tab popover");

  // the record window (R1 «Layout»): h = form rows + 5, w 10 for one-line fields, 12 with tables or shared rows
  let win: unknown;
  if (window !== false && bo.boCategory !== "BO_PANEL") {
    const after = await loadBo(s, boId);
    const rows = bottomOf(after.formFields ?? []);
    const wide = (after.formFields ?? []).some((f: any) => (f.gridPosition?.cols ?? 15) < 15 || (f.type === "BO" && f.viewType === "TABLE"));
    const w = (typeof window === "object" && window.w) || (wide ? 12 : 10), h = (typeof window === "object" && window.h) || rows + 5;
    if (h > 28) notes.push(`the record window needs h ${h} — over ~28 (90 % of a 1080p screen): split into tabs or open records as a page tab (§5j)`);
    await s.call(BO_ + "save-business-object-grid-layout-position", {}, { boId, gridLayoutPosition: { id: "0", x: Math.ceil((16 - w) / 2), y: 0, w, h } });
    win = { w, h };
  }
  return { added: later.map(({ spec, dto }) => ({ fieldId: dto.fieldId, label: spec.label ?? dto.label, type: spec.type })), window: win, notes };
}

/** One row per field of a BO read back: what a caller compares against what it asked for. */
const fieldRows = async (s: Stand, bo: any) => Promise.all((bo.formFields ?? []).map(async (f: any) => clean({ fieldId: f.fieldId,
  code: f.widgetType && f.code == null ? await widgetCode(s, bo.id, f) : f.code, label: f.label, type: fieldType(f), tabId: f.tabId,
  grid: f.gridPosition && [f.gridPosition.x, f.gridPosition.y, f.gridPosition.cols, f.gridPosition.rows].join("/"),
  ...flagsByDefault(f), column: f.tableColToShow ? f.tableColOrderIndex ?? true : undefined })));

/** Set the registry columns of a BO to `want` (codes, fieldIds or labels, in order; every other field leaves the registry) or,
 *  without it, renumber the columns 0, 1, 2 … in their current order when a delete left a gap or an add a repeat — the UI's
 *  registry editor re-indexes after every change too (§5b «save-business-form-field»). Read back; a mismatch is a note. */
async function registryColumns(s: Stand, boId: string, want?: string[]): Promise<string[]> {
  const bo = await loadBo(s, boId), fields: any[] = bo.formFields ?? [];
  const pick = (k: string) => {
    const hit = fields.filter((f) => f.fieldId === k || f.code === k);
    const by = hit.length ? hit : fields.filter((f) => f.label === k);
    if (by.length !== 1) throw new Error(`columns: «${k}» ${by.length ? "names several fields — pass the code or fieldId" : "is no field of this BO (bo_read lists them)"}`);
    return by[0];
  };
  const now = fields.filter((f) => f.tableColToShow).sort((a, b) => (a.tableColOrderIndex ?? 0) - (b.tableColOrderIndex ?? 0));
  const order = want ? want.map(pick) : now;
  if (new Set(order).size !== order.length) throw new Error("columns: a field is named twice");
  if (want && !order.length) throw new Error("columns: at least one — a registry with no columns answers AccessDenied (trap 48)");
  const edits = fields.flatMap((f) => {
    const i = order.indexOf(f), show = i >= 0;
    return !!f.tableColToShow === show && (!show || f.tableColOrderIndex === i) ? []
      : [{ fieldId: f.fieldId, tableColToShow: show, ...(show ? { tableColOrderIndex: i } : {}) }];
  });
  if (!edits.length) return [];
  for (const e of edits) Object.assign(fields.find((f) => f.fieldId === e.fieldId), e);
  await savePortion(s, { businessObject: bo, editedFields: edits, addedFieldIds: [], deletedFieldIds: [] });
  const got = ((await loadBo(s, boId)).formFields ?? []).filter((f: any) => f.tableColToShow)
    .sort((a: any, b: any) => (a.tableColOrderIndex ?? 0) - (b.tableColOrderIndex ?? 0)).map(nameOf);
  const asked = order.map(nameOf);
  return got.join("\u0001") === asked.join("\u0001") ? [`registry columns: ${asked.join(", ")}`]
    : [`registry columns read back as ${got.join(", ") || "none"}, not ${asked.join(", ")}`];
}

/** A composite's registry columns after its draft cycle, which sets none (trap 48: no column → AccessDenied for all):
 *  `want` as given, else the first attribute when no attribute is a column yet (`first` = the one this call made). */
async function coColumns(s: Stand, coId: string, want: string[] | undefined, first: string | undefined): Promise<string[]> {
  if (want) return registryColumns(s, coId, want);
  const fields: any[] = (await loadBo(s, coId)).formFields ?? [];
  if (fields.some((f) => f.tableColToShow)) return [];
  const pick = fields.find((f) => f.fieldId === first) ?? fields.find((f) => !["STATIC_TEXT", "TAB_GROUP"].includes(f.type));
  if (!pick) return ["registry: the composite has no attribute yet, so no column — its registry answers AccessDenied until one is added (trap 48)"];
  return registryColumns(s, coId, [pick.fieldId]);
}

// ── records (MYBPM-UI-API.md §6a, §6b, traps 46, 47) ─────────────────────────────────────────────────────

const BOI_ = "v2/business-object-instance/";
const DATES = ["DATE", "FULL_DATE", "TIME", "YEAR", "YEAR_AND_MONTH"];
const LANGS = ["INPUT_TEXT_LANG", "TEXTAREA_LANG", "STATIC_TEXT"];
const NOT_VALUES = ["TAB_GROUP", "PARTICIPANTS"];

// trap 73: the ES breaker fails a call and lets the same call through seconds or minutes later
const ES_ERR = /EsDataTooLarge|Data too large/i;
const ES_WAIT = Number(process.env.MYBPM_ES_WAIT_MS ?? 60000);
const ES_PAUSE = Math.min(3000, ES_WAIT / 20);
const APPLY = /apply-remove-draft|apply-and-remove-draft/;

/** The stand with every record call repeated while ES breaks — except an apply, which goes through applyDraft. */
const esRetry = (s: Stand): Stand => ({ ...s, call: async (p, params, body) => {
  for (const t0 = Date.now(); ;) {
    try { return await s.call(p, params, body); }
    catch (e: any) { if (APPLY.test(p) || !ES_ERR.test(e.message) || Date.now() - t0 > ES_WAIT) throw e; await sleep(ES_PAUSE); }
  }
} });

/** An apply of a draft under trap 73: repeated while ES breaks; a repeat that finds the draft gone means an
 *  earlier attempt went through (§5b «Data too large») — `{ appliedEarlier: true }`, the caller re-reads the record. */
async function applyDraft(s: Stand, p: string, params: unknown): Promise<any> {
  for (let t0 = Date.now(), broke = false; ;) {
    try { return await s.call(p, params, {}); }
    catch (e: any) {
      if (broke && /NoBoInstanceDraft/.test(e.message)) return { appliedEarlier: true };
      if (!ES_ERR.test(e.message) || Date.now() - t0 > ES_WAIT) throw e;
      broke = true; await sleep(ES_PAUSE);
    }
  }
}

/** The fields a record carries a value in: the BO's dynamic fields (no widgets, system fields or tab groups). */
const valueFields = (bo: any) => (bo.formFields ?? []).filter((f: any) => f.type && !f.widgetType && !f.nativeFieldType && !NOT_VALUES.includes(f.type));
const nameOf = (f: any) => f.code || f.label || f.fieldId;

/** A field by code, fieldId or exact label (the label only when no other field shares it). */
function fieldBy(fields: any[], key: string) {
  const f = fields.find((x) => x.code === key) ?? fields.find((x) => x.fieldId === key);
  if (f) return f;
  const byLabel = fields.filter((x) => x.label === key);
  if (byLabel.length === 1) return byLabel[0];
  throw new Error(`no field «${key}»${byLabel.length ? " — several fields carry this label, pass the code" : ""}: ${fields.map(nameOf).join(", ")}`);
}

const iso = (v: unknown) => {
  const d = new Date(v as any);
  if (isNaN(d.getTime())) throw new Error(`«${v}» is not a date — pass an ISO date or instant (2026-10-17, 2026-10-17T09:30:00Z)`);
  return d.toISOString();
};

/** A plain value → what save-field-value / save-boi-value store for this field type (§6b «The value … per type»). */
function toStored(f: any, v: any): string | null {
  const t = f.type, json = (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x));
  if (v === null || v === undefined) return DATES.includes(t) ? null : t === "BO" || t === "CO" || t === "FILE_UPLOAD" ? "[]" : "";
  if (DATES.includes(t)) return JSON.stringify(iso(v));
  if (t === "PERIOD" || t === "PERIOD_TIME") {
    const [start, end] = periodEnds(v);
    return JSON.stringify({ startDate: iso(start), endDate: iso(end) });
  }
  if (t === "CHECKBOX") return String(v === true || /^(true|да|yes|1)$/i.test(String(v)));
  if (t === "DROPDOWN_SINGLE" || t === "RADIO_BUTTON_GROUP") {
    if (f.optionSource === "FROM_BO") return String(v); // the dictionary record's CODE: stored as its id, the card shows it
    const opts: any[] = f.options ?? [], s = String(v).trim().toLowerCase();
    const o = opts.find((x) => x.id === v) ?? opts.find((x) => x.code && x.code.toLowerCase() === s) ?? opts.find((x) => String(x.label).toLowerCase() === s);
    if (!o) throw new Error(`«${v}» is not an option of «${nameOf(f)}»: ${opts.map((x) => x.label + (x.code ? ` (${x.code})` : "")).join(", ")}`);
    return o.id;
  }
  if (t === "BO" || t === "CO" || t === "FILE_UPLOAD") return JSON.stringify(Array.isArray(v) ? v : [v]);
  if (LANGS.includes(t)) return JSON.stringify(typeof v === "string" ? { RUS: v } : v);
  if (t === "CHECKLIST") return JSON.stringify((Array.isArray(v) ? v : [v]).map((x) => (typeof x === "string" ? { label: x, checked: false } : x)));
  if (["GEO_POINT", "QUESTIONNAIRE", "PROGRESS_BAR"].includes(t)) return json(v);
  return String(v);
}

/** Every value of one record: load-boi-values once outside tabs and once per tab of each TAB_GROUP (tabId:null misses tab fields). */
async function recordValues(s: Stand, bo: any, boiId: string) {
  const tabs = (bo.formFields ?? []).filter((f: any) => f.type === "TAB_GROUP").flatMap((g: any) => (g.tabs ?? []).map((t: any) => t.id));
  const got = new Map<string, any>();
  let state: string | undefined;
  for (const tabId of [null, ...tabs]) {
    const r = await s.call(BOI_ + "v2/load-boi-values", {}, { businessObjectId: bo.id, boInstanceId: boiId, draftId: null, tabId });
    state ??= r?.state;
    for (const v of r?.fields ?? []) if (!got.has(v.fieldId)) got.set(v.fieldId, v);
  }
  const refs = valueFields(bo).filter((f: any) => f.type === "BO" || f.type === "CO");
  if (refs.length) {
    // load-boi-values answers "" for BO / CO fields; a bare §6a draft runs no hook and load-field-data gives storedValue —
    // of the fields above the tabs only: a tab's fields come from load-field-data-tab, one call per tab
    const draftId = await s.call(BOI_ + "create-draft", {}, {});
    try {
      const data: any[] = (await s.call("v2/instance-field-form/load-field-data", { boId: bo.id, boiId, draftId })) ?? [];
      for (const tabId of new Set(refs.map((f: any) => f.tabId).filter(Boolean)))
        data.push(...((await s.call("v2/instance-field-form/load-field-data-tab", { boId: bo.id, boiId, draftId, tabId })) ?? []));
      for (const f of refs) { const d = data.find((x) => x.fieldId === f.fieldId); if (d) got.set(f.fieldId, { ...got.get(f.fieldId), value: d.storedValue, displayValue: undefined }); }
    } finally { await s.call(BOI_ + "remove-draft", { draftId }, {}).catch(() => {}); }
  }
  const values: Record<string, unknown> = {};
  for (const f of valueFields(bo)) {
    const v = got.get(f.fieldId);
    if (!v) continue;
    const empty = v.value === "" || v.value === "[]" || v.value === null;
    if (empty && (v.displayValue ?? "") === "") continue;
    values[nameOf(f)] = v.displayValue === undefined || v.displayValue === v.value || v.displayValue === "" ? v.value : { value: v.value, display: v.displayValue };
  }
  return { state, values };
}

/** Commands of a form answer, flattened: «CLOSE_DIALOG_SAVE», field errors, notifications. */
function formOutcome(answers: any[], fields: any[]) {
  const all = JSON.stringify(answers);
  const errors: any[] = [], notes: any[] = [];
  const walk = (o: any) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach(walk);
    if (o.commandType === "SHOW_FIELD_ERROR") { const f = fields.find((x) => x.fieldId === o.fieldId); errors.push({ field: f ? nameOf(f) : o.fieldId, error: o.errorMessage }); }
    if (o.commandType === "SHOW_NOTIFICATION") {
      const b = o.notificationBody ?? {};
      notes.push(clean({ type: b.notificationType ?? o.notificationType ?? o.type, text: b.notificationText?.text ?? o.message ?? o.text,
        details: b.details?.map((d: any) => d.text), scriptErrorId: o.scriptErrorId ?? undefined }));
      return;
    }
    Object.values(o).forEach(walk);
  };
  walk(answers);
  return { saved: all.includes("CLOSE_DIALOG_SAVE"), errors, notifications: notes };
}

// ── xlsx of records (MYBPM-UI-API.md R7, §6; MYBPM-IMPORTS.md Part III) ───────────────────────────────────

const XF_ = "v2/bo-transfer/";
const ID_COLUMN = "Внутренний айди";
const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const enxml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const colName = (i: number) => { let s = ""; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const colIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join("");

/** The first sheet of an xlsx as a grid of strings (inline, shared and plain cells) and its header: one row, or two
 *  when the freeze is at row 3 (nested blocks); a column = (row-1 caption carried over its merge, row-2 sub-header). */
function readSheet(bytes: Uint8Array) {
  const entries = unzip(Buffer.from(bytes));
  const get = (n: string) => entries.find((e) => e.name === n)?.data.toString("utf8");
  const sheet = entries.map((e) => e.name).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if (!sheet) throw new Error("not an xlsx: no worksheet");
  const shared = [...(get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const xml = get(sheet)!, grid: string[][] = [];
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const n = Number(/\br="(\d+)"/.exec(r[1])?.[1] ?? grid.length + 1), cells: string[] = [];
    for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1], t = /\bt="(\w+)"/.exec(c[1])?.[1], inner = c[2] ?? "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      cells[ref ? colIndex(ref) : cells.length] = t === "inlineStr" ? texts(inner) : v === undefined ? "" : t === "s" ? shared[Number(v)] ?? "" : unxml(v);
    }
    grid[n - 1] = Array.from(cells, (x) => x ?? "");
  }
  const rows = Array.from(grid, (r) => r ?? []);
  // the frozen rows: 1, 2 under a nested block, 3 when a nested block shows the child's composite (MYBPM-IMPORTS.md 19.3)
  const head = Math.min(3, Math.max(1, Math.round(Number(/<pane\b[^>]*\bySplit="([\d.]+)"/.exec(xml)?.[1] ?? 1))));
  const spread = (n: number) => { // a header row with its horizontal merges filled in
    const r = [...(rows[n - 1] ?? [])];
    for (const m of xml.matchAll(new RegExp(`<mergeCell ref="([A-Z]+)${n}:([A-Z]+)${n}"/>`, "g")))
      for (let i = colIndex(m[1]) + 1; i <= colIndex(m[2]); i++) r[i] = r[colIndex(m[1])];
    return r;
  };
  const caption = spread(1), sub = head >= 2 ? spread(2) : [], sub2 = head === 3 ? rows[2] ?? [] : [];
  const width = Math.max(caption.length, sub.length, sub2.length);
  const columns = Array.from({ length: width }, (_, i) => ({ column: colName(i), caption: caption[i] ?? "", sub: sub[i] ?? "", sub2: sub2[i] ?? "" }));
  return { entries, sheet, xml, head, columns, data: rows.slice(head) };
}

type SheetColumn = { caption: string; sub: string; sub2?: string };

/** Header rows as the stand writes them: a block's caption merged over its sub-columns, a sub-header over its third-row
 *  cells, every other header cell merged down to the last header row, and a cell in EVERY column — a column whose cell is
 *  missing from the last header row is not read at all (MYBPM-IMPORTS.md 0X.4 rule 9). */
function headerXml(cols: SheetColumn[]) {
  const head = cols.some((c) => c.sub2) ? 3 : cols.some((c) => c.sub) ? 2 : 1, merges: string[] = [];
  const runs = (key: (c: SheetColumn) => string) => { // [first, last] of each run of equal keys
    const out: [number, number][] = [];
    for (let i = 0; i < cols.length; i++) { let j = i; while (j + 1 < cols.length && key(cols[j + 1]) === key(cols[i])) j++; out.push([i, j]); i = j; }
    return out;
  };
  const text = (r: number) => cols.map(() => ""), rows = [text(1), text(2), text(3)];
  for (const [i, j] of runs((c) => c.caption)) {
    rows[0][i] = cols[i].caption;
    if (j > i) merges.push(`${colName(i)}1:${colName(j)}1`);
    else if (head > 1 && !cols[i].sub) merges.push(`${colName(i)}1:${colName(i)}${head}`);
  }
  if (head > 1) for (const [i, j] of runs((c) => `${c.caption}\u0000${c.sub}`)) {
    if (!cols[i].sub) continue;
    rows[1][i] = cols[i].sub;
    if (j > i) merges.push(`${colName(i)}2:${colName(j)}2`);
    else if (head === 3 && !cols[i].sub2) merges.push(`${colName(i)}2:${colName(i)}3`);
  }
  if (head === 3) cols.forEach((c, i) => { rows[2][i] = c.sub2 ?? ""; });
  const xml = rows.slice(0, head).map((r, n) => `<row r="${n + 1}">` + r.map((v, i) => v === "" ? `<c r="${colName(i)}${n + 1}"/>`
    : `<c r="${colName(i)}${n + 1}" t="inlineStr"><is><t xml:space="preserve">${enxml(v)}</t></is></c>`).join("") + "</row>");
  return { head, rows: xml, merges };
}

/** A sheet with these data rows under its header, every cell an inline string (a numeric cell breaks lookups, R7 step 2).
 *  With `cols` the header rows, merges and freeze are written anew for those columns (a block may gain or lose sub-columns). */
function writeSheet(x: ReturnType<typeof readSheet>, lines: string[][], cols?: SheetColumn[]): Uint8Array {
  const h = cols ? headerXml(cols) : undefined, head = h?.head ?? x.head, width = cols?.length ?? x.columns.length;
  const rows = lines.map((r, j) => `<row r="${head + j + 1}">` + r.map((v, i) => (v === "" ? "" :
    `<c r="${colName(i)}${head + j + 1}" t="inlineStr"><is><t xml:space="preserve">${enxml(v)}</t></is></c>`)).join("") + "</row>");
  let xml = x.xml.replace(/<sheetData>[\s\S]*<\/sheetData>|<sheetData\/>/, (all) => {
    const keep = h?.rows ?? [...all.matchAll(/<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)].map((m) => m[0]).slice(0, x.head);
    return `<sheetData>${keep.join("\n")}\n${rows.join("\n")}\n</sheetData>`;
  }).replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:${colName(width - 1)}${head + lines.length}"/>`);
  if (h) {
    const merges = h.merges.length ? `<mergeCells count="${h.merges.length}">${h.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "";
    xml = (/<mergeCells[\s\S]*?<\/mergeCells>/.test(xml) ? xml.replace(/<mergeCells[\s\S]*?<\/mergeCells>/, merges) : xml.replace("</sheetData>", `</sheetData>${merges}`))
      .replace(/<cols>[\s\S]*?<\/cols>/, "");
    if (/<pane\b[^>]*\/>/.test(xml)) xml = xml.replace(/<pane\b[^>]*\/>/, `<pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/>`);
    else throw new Error("the template has no frozen header rows — the stand would reject the file (R7 step 2)");
  }
  return zip(x.entries.map((e) => ({ name: e.name, data: new Uint8Array(e.name === x.sheet ? Buffer.from(xml, "utf8") : e.data) })));
}

/** The fields an xlsx carries: the record's values, no headings. */
const xlsxFields = (bo: any) => valueFields(bo).filter((f: any) => f.type !== "STATIC_TEXT");

/** A field's caption in a template / export: its label, «<tab label>.<label>» for a field on a tab. */
function captionOf(bo: any, f: any): string {
  if (!f.tabId) return f.label ?? "";
  const tab = (bo.formFields ?? []).flatMap((g: any) => g.tabs ?? []).find((t: any) => t.id === f.tabId);
  return tab ? `${tab.label ?? tab.labelMap?.RUS ?? ""}.${f.label}` : f.label;
}

/** Which field each column of a sheet belongs to (by caption, never by position — R7 step 2). */
function fieldColumns<T extends SheetColumn>(bo: any, cols: T[]): (T & { field?: any })[] {
  const fields = xlsxFields(bo);
  return cols.map((c) => ({ ...c, field: c.caption === ID_COLUMN ? undefined : fields.find((f: any) => captionOf(bo, f) === c.caption) }));
}

async function template(s: Stand, boId: string, fields: any[]) {
  const q = fields.map((f) => `selectedFieldIds=${encodeURIComponent(f.fieldId)}`).join("&");
  return s.download(`${XF_}download-template?businessObjectId=${encodeURIComponent(boId)}&${q}`);
}

/** A file of the stand written to `out`, else ~/Downloads, else ~/.cache/mybpm/<sub>; the name made safe on Windows. */
function saveFile(out: string | undefined, sub: string, name: string, data: Uint8Array): string {
  const dl = join(homedir(), "Downloads");
  const dir = out ? resolve(out.replace(/^~(?=\/|$)/, homedir())) : existsSync(dl) ? dl : join(CACHE, sub);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, basename(name).replace(/[\\/:*?"<>|]/g, "-"));
  writeFileSync(file, data);
  return file;
}

/** A period's two ends from {start, end} / {startDate, endDate} / [start, end] or its cell text «01.10.2026 – 30.11.2026»
 *  (any dash — what xlsx_export returns); a dd.mm.yyyy[ hh:mm] end becomes ISO, so a string is never read char by char. */
function periodEnds(v: any): [unknown, unknown] {
  if (typeof v !== "string") return [v?.startDate ?? v?.start ?? v?.[0], v?.endDate ?? v?.end ?? v?.[1]];
  const D = String.raw`(\d{2}\.\d{2}\.\d{4}(?: \d{2}:\d{2})?|\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?)`;
  const m = new RegExp(`^\\s*${D}\\s*[-–—]\\s*${D}\\s*$`).exec(v);
  if (!m) throw new Error(`«${v}» is not a period — pass {start, end} or «01.10.2026 – 30.11.2026»`);
  const isoOf = (x: string) => x.replace(/^(\d{2})\.(\d{2})\.(\d{4})(?: (\d{2}:\d{2}))?$/, (_, d, mo, y, hm) => `${y}-${mo}-${d}` + (hm ? `T${hm}` : ""));
  return [isoOf(m[1]), isoOf(m[2])];
}

/** A date as the xlsx wants it — dd.mm.yyyy (+ « HH:MM») — taken literally from an ISO string, no time zone shift. */
function xlsxDate(v: unknown, time: boolean): string {
  const s = String(v).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
  if (!m) { if (/^\d{2}\.\d{2}\.\d{4}/.test(s)) return s; throw new Error(`«${s}» is not a date — pass 2026-10-17 or 17.10.2026`); }
  return `${m[3]}.${m[2]}.${m[1]}` + (time ? ` ${m[4] ?? "00"}:${m[5] ?? "00"}` : "");
}

/** A plain scalar → the cell text of R7 step 2 (Да/Нет, dd.mm.yyyy, a dropdown by LABEL, numbers as text). */
function cellOf(f: any, v: any, warn: (w: string) => void): string {
  const t = f.type;
  if (v === null || v === undefined || v === "") return "";
  if (t === "CHECKBOX") return v === true || /^(true|да|yes|1)$/i.test(String(v)) ? "Да" : "Нет";
  if (t === "DATE" || t === "FULL_DATE") return xlsxDate(v, t === "FULL_DATE");
  // the export's separators: PERIOD an EN DASH, PERIOD_TIME a hyphen — the other one silently stores end = start (IMPORTS 19.1)
  if (t === "PERIOD" || t === "PERIOD_TIME") {
    const [start, end] = periodEnds(v);
    return `${xlsxDate(start, t === "PERIOD_TIME")} ${t === "PERIOD" ? "–" : "-"} ${xlsxDate(end, t === "PERIOD_TIME")}`;
  }
  if ((t === "DROPDOWN_SINGLE" || t === "RADIO_BUTTON_GROUP") && f.optionSource !== "FROM_BO") {
    const opts: any[] = f.options ?? [], s = String(v).trim().toLowerCase();
    const o = opts.find((x) => x.id === v) ?? opts.find((x) => x.code && x.code.toLowerCase() === s) ?? opts.find((x) => String(x.label).toLowerCase() === s);
    if (!o) warn(`«${v}» is not an option of «${nameOf(f)}» (${opts.map((x) => x.label).join(", ")}) — its row will fail`);
    return o ? o.label : String(v);
  }
  if ((t === "DROPDOWN_SINGLE" || t === "RADIO_BUTTON_GROUP") && f.dictLabels) {
    const m: Map<string, string> = f.dictLabels, k = String(v).trim().toLowerCase(), label = m.get(k);
    if (label === undefined) warn(`«${v}» is no record of the dictionary of «${nameOf(f)}» (by code, id or label) — its row will fail`);
    return label ?? String(v);
  }
  if (LANGS.includes(t) && typeof v === "object") return String(v.RUS ?? Object.values(v)[0] ?? "");
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

/** A dictionary's records as lower-case code / id / label → label, read from its registry (columns `code` and `label`,
 *  MYBPM-IMPORTS.md 0.5b); null with a warning when the registry does not show both — the values then go in as given. */
async function dictLabelsOf(s: Stand, dictId: string, field: string, warn: (w: string) => void): Promise<Map<string, string> | undefined> {
  const m = new Map<string, string>();
  for (let offset = 0; offset < 2000; offset += 200) {
    const t = await s.call(BOI_ + "load-bo-instance-bracket-table", {}, { boId: dictId, dynamicFilters: [], nativeFilters: [], search: "",
      paging: { offset, limit: 200 }, ordering: { archetype: "NATIVE", fieldId: "CREATED_AT", state: "ASC" }, state: "ALL", brackets: [] });
    for (const r of t?.records ?? []) {
      const cell = (code: string) => (r.values ?? []).find((v: any) => v.fieldCode === code);
      const code = cell("code"), label = cell("label");
      if (!code || !label) { warn(`the dictionary of «${field}» does not show «Код» and «Значение» in its registry — its values go into the file as given, and the import matches the LABEL only`); return undefined; }
      const text = String(label.displayValue || label.value);
      for (const k of [code.value, r.instanceId, text]) if (k) m.set(String(k).trim().toLowerCase(), text);
    }
    if (!t?.hasNext) break;
  }
  return m;
}

/** The act of an uploaded file: counts (ROWS, not records — a TABLE block repeats its record) and the failing rows.
 *  emptyExplain («не найдено уникального значения…» for every block sub-column) is noise and left out. */
async function actReport(s: Stand, importId: string, head: number) {
  const act = await s.call(XF_ + "load-import-file", { actId: importId });
  const errorRows: any[] = [];
  let scanned = 0;
  for (let offset = 0; offset < 2000 && errorRows.length < 50; offset += 100) {
    const t = await s.call(XF_ + "load-bo-import-table", {}, { importId, paging: { offset, limit: 100 } });
    const recs: any[] = t?.records ?? [];
    recs.forEach((r, j) => { if (r.hasError && errorRows.length < 50) errorRows.push({ line: head + offset + j + 1, error: r.errorText,
      values: Object.fromEntries((t.heads ?? []).map((h: string, i: number) => [h, r.values?.[i]]).filter(([, v]: any) => v !== "" && v != null)) }); });
    scanned += recs.length;
    if (recs.length < 100) break;
  }
  return clean({ importId, file: act?.fileName, rows: act?.total, newRows: act?.newRecords, updatedRows: act?.updatedRecords, errorRows: act?.errorRecords,
    fileError: act?.fileError, failing: errorRows });
}

/** The own key of a BO's rows: its unique fields, or an own field labelled «ID» (MYBPM-IMPORTS.md §19.5). */
const keysOf = (bo: any) => xlsxFields(bo).filter((f: any) => f.isUnique || f.label === "ID");

/** xlsx_import `rows` → a file on a fresh template of the fields they use: one line per record, a TABLE block's
 *  children on repeated lines with the parent's cells copied (R7 step 2). The header is written anew: a block gains the
 *  sub-column of the target's key when the template hides it, a composite block holds «Наименование БО» and only the
 *  attributes the rows fill (MYBPM-IMPORTS.md 0X.4 rule 13). Warns of what the stand does silently. */
async function buildRows(s: Stand, bo: any, rows: Record<string, any>[], warn: (w: string) => void) {
  const fields = xlsxFields(bo), used: any[] = [];
  for (const r of rows) for (const k of Object.keys(r)) { const f = fieldBy(fields, k); if (!used.includes(f)) used.push(f); }
  if (!used.length) throw new Error("`rows` carry no values");
  const tpl = await template(s, bo.id, used), sheet = readSheet(tpl.data);
  const cols: (SheetColumn & { field?: any })[] = fieldColumns(bo, sheet.columns);
  for (const f of used) if (!cols.some((c) => c.field === f))
    throw new Error(`the template has no column for «${nameOf(f)}»: ${sheet.columns.map((c) => c.caption).join(", ")}`);
  const loaded = new Map<string, any>();
  const boOf = async (id: string) => { if (!loaded.has(id)) loaded.set(id, await loadBo(s, id)); return loaded.get(id); };
  const bare = (sub: string) => sub.slice(sub.indexOf(".") + 1);
  const subsOf = (f: any) => cols.filter((c) => c.field === f && !c.sub2).map((c) => c.sub);
  const addSub = (f: any, sub: string) => {
    if (subsOf(f).includes(sub)) return;
    const at = cols.map((c) => c.field).lastIndexOf(f);
    cols.splice(at + 1, 0, { caption: cols[at].caption, sub, sub2: "", field: f });
  };
  const isKey = (x: any) => x && (x.isUnique || x.label === "ID"); // a user's Email is unique

  // a BO block item → {sub-header: text}; the target's field missing from the template gets its sub-column
  async function boItem(f: any, it: any): Promise<Record<string, string>> {
    const t = await boOf(f.refBoId), tf = xlsxFields(t);
    if (it && typeof it === "object") return Object.fromEntries(Object.entries(it).map(([k, x]) => {
      const sub = subsOf(f).find((c) => c === k) ?? subsOf(f).find((c) => bare(c) === k);
      if (sub) return [sub, String(x ?? "")];
      const target = tf.find((y: any) => y.code === k || y.label === k || captionOf(t, y) === k);
      if (!target) throw new Error(`«${nameOf(f)}» has no sub-column «${k}» and «${t.name}» no such field: ${subsOf(f).join(", ")}`);
      addSub(f, captionOf(t, target));
      return [captionOf(t, target), String(x ?? "")];
    }));
    const keys = keysOf(t).map((x: any) => x.label);
    const hit = subsOf(f).find((c) => keys.includes(bare(c))) ?? subsOf(f).find((c) => bare(c) === "ID");
    if (hit) return { [hit]: String(it) };
    const kf = keysOf(t)[0];
    if (!kf) throw new Error(`«${nameOf(f)}»: «${t.name}» has no unique field (nor an own «ID») — a plain value cannot link it; pass {"<sub-header>": value} or add a unique field (MYBPM-IMPORTS.md 19.3)`);
    addSub(f, captionOf(t, kf)); // the reference hides the key: a hidden sub-column is accepted and links (19.3)
    return { [captionOf(t, kf)]: String(it) };
  }

  // a composite item → {«Наименование БО»: source name, attribute label: text}
  const SOURCE = "Наименование БО", coUsed = new Map<any, { attrs: Set<any>; sources: Set<string> }>();
  async function coItem(f: any, it: any): Promise<Record<string, string>> {
    const co = await boOf(f.refBoId), attrs: any[] = valueFields(co);
    const sources: string[] = [...new Set(attrs.flatMap((a) => (a.boFieldIds ?? []).map((b: any) => b.boId)))];
    const bound = (a: any, src: string) => (a.boFieldIds ?? []).find((b: any) => b.boId === src);
    const keyAttrs = async (src: string) => { const sf = (await boOf(src)).formFields ?? [];
      return attrs.filter((a) => isKey(sf.find((x: any) => x.fieldId === bound(a, src)?.fieldId))); };
    const names = Object.fromEntries(await Promise.all(sources.map(async (id) => [id, (await boOf(id)).name])));
    const pick: Record<string, any> = it && typeof it === "object" ? { ...it } : {};
    let src: string | undefined;
    const want = pick[SOURCE] ?? pick.source;
    delete pick[SOURCE]; delete pick.source;
    const given = Object.keys(pick).map((k) => attrs.find((a) => a.code === k || a.label === k)
      ?? (() => { throw new Error(`«${nameOf(f)}»: «${k}» is not an attribute of «${co.name}»: ${attrs.map((a) => a.label).join(", ")}`); })());
    if (want !== undefined) {
      src = sources.find((id) => id === want || String(names[id]).toLowerCase() === String(want).toLowerCase());
      if (!src) throw new Error(`«${nameOf(f)}»: «${want}» is not a source of «${co.name}»: ${sources.map((id) => names[id]).join(", ")}`);
    } else {
      const fit = [];
      for (const id of sources) if (it && typeof it === "object" ? given.every((a) => bound(a, id)) : (await keyAttrs(id)).length) fit.push(id);
      if (fit.length !== 1) throw new Error(`«${nameOf(f)}»: pass {"${SOURCE}": ${sources.map((id) => `«${names[id]}»`).join(" / ")}, "<attribute>": value} — ` +
        (fit.length ? "several sources fit" : "no source fits"));
      src = fit[0];
    }
    const out: Record<string, string> = { [SOURCE]: names[src!] };
    if (!(it && typeof it === "object")) {
      const k = (await keyAttrs(src!))[0];
      if (!k) throw new Error(`«${nameOf(f)}»: no attribute of «${co.name}» is bound to a unique field of «${names[src!]}» — a file cannot link it (MYBPM-IMPORTS.md 19.3)`);
      given.push(k); pick[k.label] = it;
    }
    for (const a of given) if (!bound(a, src!))
      throw new Error(`«${nameOf(f)}»: the attribute «${a.label}» is not bound in «${names[src!]}» — the stand rejects the WHOLE file (MYBPM-IMPORTS.md 19.3)`);
    const keys = await keyAttrs(src!);
    if (!given.some((a) => keys.includes(a))) warn(`«${nameOf(f)}»: no attribute bound to a unique field of «${names[src!]}» (${keys.map((a) => a.label).join(", ") || "none"}) — the row stores NO link`);
    const u = coUsed.get(f) ?? { attrs: new Set(), sources: new Set() };
    coUsed.set(f, u); u.sources.add(src!);
    for (const a of given) { u.attrs.add(a); out[a.label] = String(pick[a.code] ?? pick[a.label] ?? ""); }
    return out;
  }

  // pass 1: every value of a block as {sub-header: text} items, the block's columns settled
  const norm: Record<string, any>[] = [];
  for (const r of rows) {
    const n: Record<string, any> = {};
    for (const [k, v] of Object.entries(r)) {
      const f = fieldBy(fields, k);
      if (f.type !== "BO" && f.type !== "CO") { n[f.fieldId] = v; continue; }
      const items = v === null || v === undefined || v === "" ? [] : Array.isArray(v) ? v : [v];
      if (f.viewType === "SINGLE" && items.length > 1) throw new Error(`«${nameOf(f)}» holds one record, the row gives ${items.length}`);
      n[f.fieldId] = [];
      for (const it of items) n[f.fieldId].push(f.type === "CO" ? await coItem(f, it) : await boItem(f, it));
    }
    norm.push(n);
  }
  for (const f of used.filter((x) => x.type === "CO")) { // «Наименование БО» + the attributes filled, bound in every source used
    const u = coUsed.get(f), attrs = valueFields(await boOf(f.refBoId)).filter((a: any) => u?.attrs.has(a));
    for (const a of attrs) for (const src of u!.sources) if (!(a.boFieldIds ?? []).some((b: any) => b.boId === src))
      throw new Error(`«${nameOf(f)}»: the rows use the attribute «${a.label}» and the source «${(await boOf(src)).name}», where it is not bound — ` +
        "the stand rejects the WHOLE file (MYBPM-IMPORTS.md 19.3): split the rows into one file per source");
    const at = cols.findIndex((c) => c.field === f), caption = cols[at].caption;
    const block = [SOURCE, ...attrs.map((a: any) => a.label)].map((sub) => ({ caption, sub, sub2: "", field: f }));
    cols.splice(at, cols.filter((c) => c.field === f).length, ...block);
  }

  // a dropdown over a dictionary: the file matches the dictionary record's LABEL only (a code fails the row) — so a code
  // or an id given in the rows is written as its label (MYBPM-IMPORTS.md 19.1)
  const dicts = new Set(norm.flatMap((n) => Object.keys(n)).map((id) => fields.find((x: any) => x.fieldId === id))
    .filter((f: any) => (f.type === "DROPDOWN_SINGLE" || f.type === "RADIO_BUTTON_GROUP") && f.optionSource === "FROM_BO"));
  for (const f of dicts) (f as any).dictLabels = await dictLabelsOf(s, (f as any).refBoId, nameOf(f), warn);

  // pass 2: the lines
  const idx = (f: any, sub?: string) => cols.findIndex((c) => c.field === f && (sub === undefined || (c.sub === sub && !c.sub2)));
  const lines: string[][] = [];
  for (const n of norm) {
    const base = Array<string>(cols.length).fill(""), kids: Map<number, string>[] = [];
    for (const [id, v] of Object.entries(n)) {
      const f = fields.find((x: any) => x.fieldId === id);
      if (f.type !== "BO" && f.type !== "CO") { base[idx(f)] = cellOf(f, v, warn); continue; }
      for (const [j, it] of (v as Record<string, string>[]).entries())
        for (const [sub, x] of Object.entries(it)) if (j === 0 && f.viewType === "SINGLE") base[idx(f, sub)] = x; else (kids[j] ??= new Map()).set(idx(f, sub), x);
    }
    for (let j = 0; j < Math.max(1, kids.length); j++) { const line = [...base]; for (const [i, x] of kids[j] ?? []) line[i] = x; lines.push(line); }
  }
  const keys = keysOf(bo);
  if (!keys.length) warn("the BO has no unique field (nor an own «ID»): every row CREATES a record, a re-run duplicates them");
  else if (!keys.some((f: any) => used.includes(f))) warn(`the key field (${keys.map(nameOf).join(" / ")}) is not in the rows: every row CREATES a record`);
  const block = (f: any) => f.type === "BO" || f.type === "CO";
  const blank = used.filter((f) => !block(f) && f.type !== "DATE" && rows.some((r) => { const k = Object.keys(r).find((x) => fieldBy(fields, x) === f); return !k || r[k] === null || r[k] === ""; }));
  if (blank.length) warn(`blank cells CLEAR the field on an existing record: ${blank.map(nameOf).join(", ")} (a DATE keeps its value; a column left out keeps the field)`);
  if (used.some((f) => block(f) && f.viewType !== "SINGLE")) warn("a TABLE block only ADDS links on an update, it never unlinks (MYBPM-IMPORTS.md 0X.4)");
  const ro = used.filter((f) => f.isReadonly);
  if (ro.length) warn(`isReadonly fields are written by the import: ${ro.map(nameOf).join(", ")}`);
  const header = cols.map(({ caption, sub, sub2 }) => ({ caption, sub, sub2 }));
  return { data: writeSheet(sheet, lines, header), name: tpl.name, head: headerXml(header).head, lines: lines.length };
}

const actHead = new Map<string, number>(); // importId → header rows of its file, for line numbers in a re-read

// ── scripts and processes (MYBPM-UI-API.md §5f, §5g; MYBPM-IMPORTS.md Part II) ────────────────────────────

const SE_ = "v2/bo-scripts-editor/", SC_ = "v2/script/", SB_ = "v2/script-browser/";
const PE_ = "v2/bo-process-editor/", PE2_ = "v2/bo-process-editor2/", BP_ = "v2/boi-process/";
const HOOKS: Record<string, string> = { onOpen: "onOpenFormScriptId", afterSave: "afterSaveScriptId", onClose: "onCloseScriptId", onCreate: "onInstanceCreationId" };

// the enum-typed keys (UI-API §5g «The script language»): any other value bricks the BO's scripts for good (trap 49);
// the old-panel types are not generated but are valid in a def read back
const S_BLOCKS = new Set(["BlockNewVar", "BlockAssign", "BlockIf", "BlockForeach", "BlockExit", "BlockFixMethod", "BlockFixEntryPoint",
  "BlockSetVar", "BlockSetField", "BlockObject", "BlockReturn", "BlockSwitchExit", "BlockFunc", "BlockFixEmpty"]);
const S_EXPRS = new Set(["ExprValue", "ExprOp", "ExprAct", "ExprCall",
  "ExprConst", "ExprVar", "ExprField", "ExprObject", "ExprNewBoi", "ExprBoiFind", "ExprCreateObject", "ExprFunc"]);
const S_EXITS = new Set(["FROM_METHOD", "FROM_CIRCLE", "FROM_CIRCLE_ITER", "FROM_METHOD_BY_ARROW"]);
const S_VALUES = new Set(["CONST", "VAR_REF", "THIS_PROCESS"]);
const S_CONSTS = new Set(["String", "BigDecimal", "Boolean", "Date", "GeoPoint", "BoRefCode", "BoiRefCode", "SingleSelectRefCode", "Enum",
  "JavaObjectFactories", "ScriptMethodRef", "PrintFormRef", "ReportRefCode"]);
const S_OPS = new Set(["Concat", "Plus", "Minus", "Mul", "Div", "And", "Or", "Xor", "Not", "Less", "LessEq", "More", "MoreEq", "Eq", "NotEq", "OrEq", "AndNotEq"]);
const ID16 = /^[A-Za-z0-9@~]{16}$/;
const ID_ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@~";
/** Any 16 characters of the id alphabet are taken as they are (§5g «/paste breaks parameter references»). */
const newId = () => Array.from(randomBytes(16), (b) => ID_ABC[b % 64]).join("");

/** What would brick or break a def before it is written (trap 49): errors refuse the write, warnings are reported. */
function scriptProblems(def: any): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  const blocks: Record<string, any> = def?.blocks ?? {}, exprs: Record<string, any> = def?.expressions ?? {};
  if (!def || typeof def !== "object" || typeof blocks !== "object" || typeof exprs !== "object") return { errors: ["def must be {blocks: {…}, expressions: {…}}"], warnings };
  const uses = new Map<string, number>(), params = new Set<string>(), down: [string, string][] = [];
  const hats = Object.entries(blocks).filter(([, b]) => b?.type === "BlockFixMethod" || b?.type === "BlockFixEntryPoint");
  for (const [, h] of hats) for (const p of Object.keys(h.params ?? {})) params.add(p);
  const useExpr = (where: string, id: unknown) => {
    if (id == null) return;
    if (typeof id !== "string" || !exprs[id]) { errors.push(`${where} → ${JSON.stringify(id)}: no such expression`); return; }
    uses.set(id, (uses.get(id) ?? 0) + 1);
  };
  const useBlock = (where: string, from: string, id: unknown) => {
    if (id == null) return;
    if (typeof id !== "string" || !blocks[id]) errors.push(`${where} → ${JSON.stringify(id)}: no such block`);
    else down.push([from, id]);
  };
  const objects = (where: string, m: any, each: (k: string, v: any) => void) => {
    if (m == null) return;
    if (typeof m !== "object" || Array.isArray(m)) { errors.push(`${where} must be an object keyed by id`); return; }
    for (const [k, v] of Object.entries(m)) {
      if (!v || typeof v !== "object") { errors.push(`${where}.${k} must be an object, not ${JSON.stringify(v)} (a wrong shape bricks the module)`); continue; }
      each(k, v);
    }
  };
  const refs = (where: string, from: string, o: any) => {
    for (const [k, v] of Object.entries(o)) {
      if (/(^e|E)xprId$/.test(k)) useExpr(`${where}.${k}`, v);
      else if (/(^b|B)lockId$/.test(k) && k !== "varBlockId") useBlock(`${where}.${k}`, from, v);
    }
  };
  for (const [id, b] of Object.entries(blocks)) {
    const w = `blocks.${id}`;
    if (!ID16.test(id)) errors.push(`${w}: an id is 16 characters of A-Z a-z 0-9 @ ~`);
    if (!b || typeof b !== "object") { errors.push(`${w} is not an object`); continue; }
    if ("@class" in b) errors.push(`${w}: \`@class\` is the ARCHIVE shape — the editor takes \`type\` (MYBPM-IMPORTS.md §5d vs §0S.3)`);
    if (!S_BLOCKS.has(b.type)) errors.push(`${w}.type ${JSON.stringify(b.type)} is not a block type`);
    if (b.exitType != null && !S_EXITS.has(b.exitType)) errors.push(`${w}.exitType ${JSON.stringify(b.exitType)} is not an exit type`);
    refs(w, id, b);
    objects(`${w}.branches`, b.branches, (k, br) => {
      if (!ID16.test(k)) errors.push(`${w}.branches.${k}: a branch key is a 16-character id`);
      refs(`${w}.branches.${k}`, id, br);
    });
    objects(`${w}.params`, b.params, () => {});
  }
  for (const [id, e] of Object.entries(exprs)) {
    const w = `expressions.${id}`;
    // the editor leaves a stray `expressions.undefined: {type: "Expr"}` in live defs; the stand translates them — not a fault
    if (id === "undefined" && e?.type === "Expr" && Object.keys(e).length === 1) { warnings.push(`${w} {type: "Expr"} — a stray entry the editor leaves; harmless`); continue; }
    if (!ID16.test(id)) errors.push(`${w}: an id is 16 characters of A-Z a-z 0-9 @ ~`);
    if (!e || typeof e !== "object") { errors.push(`${w} is not an object`); continue; }
    if ("@class" in e) errors.push(`${w}: \`@class\` is the ARCHIVE shape — the editor takes \`type\``);
    if (!S_EXPRS.has(e.type)) errors.push(`${w}.type ${JSON.stringify(e.type)} is not an expression type`);
    if (e.exprValueType != null && !S_VALUES.has(e.exprValueType)) errors.push(`${w}.exprValueType ${JSON.stringify(e.exprValueType)} is not one of CONST VAR_REF THIS_PROCESS`);
    if (e.constType != null && !S_CONSTS.has(e.constType)) errors.push(`${w}.constType ${JSON.stringify(e.constType)} is not a value kind`);
    if (e.opType != null && !S_OPS.has(e.opType)) errors.push(`${w}.opType ${JSON.stringify(e.opType)} is not an operation`);
    if (e.exprValueType === "VAR_REF" && !blocks[e.varBlockId] && !params.has(e.varBlockId))
      errors.push(`${w}.varBlockId ${JSON.stringify(e.varBlockId)}: neither a block nor a parameter of the hat`);
    refs(w, id, e);
    for (const [k, v] of Object.entries(e.argExprIds ?? {})) useExpr(`${w}.argExprIds.${k}`, v);
    objects(`${w}.args`, e.args, (k, v) => useExpr(`${w}.args.${k}.exprId`, v.exprId));
    objects(`${w}.more`, e.more, (k, v) => {
      if (v.opType != null && !S_OPS.has(v.opType)) errors.push(`${w}.more.${k}.opType ${JSON.stringify(v.opType)} is not an operation`);
      useExpr(`${w}.more.${k}.exprId`, v.exprId);
    });
  }
  for (const [id, n] of uses) if (n > 1) errors.push(`expressions.${id} is used ${n} times — every use needs its own expression`);
  for (const id of Object.keys(exprs)) if (!uses.has(id) && id !== "undefined") warnings.push(`expressions.${id} is used nowhere`);
  if (Object.keys(blocks).length && hats.length !== 1)
    errors.push(`${hats.length} hats (BlockFixEntryPoint / BlockFixMethod) — a script has exactly one`);
  if (hats.length === 1) {
    const seen = new Set([hats[0][0]]), todo = [hats[0][0]];
    while (todo.length) { const at = todo.pop()!; for (const [f, t] of down) if (f === at && !seen.has(t)) { seen.add(t); todo.push(t); } }
    for (const id of Object.keys(blocks)) if (!seen.has(id) && blocks[id]?.type !== "BlockFixEmpty") warnings.push(`blocks.${id} is not reached from the hat`);
  }
  return { errors, warnings };
}

// The script lint's rules a def that passed scriptProblems() can still break: house style (0S.2a), how a script ends and
// branches (0S.5), field access (0S.7), runtime semantics (0S.9). Its other rules are about the clipboard file or are
// refused / warned about by scriptProblems() itself, which also takes the old panel's types.
const STYLE_RULES = new Set(["0S.2a", "0S.5", "0S.7", "0S.9/1", "0S.9/2", "0S.9/3", "0S.9/5", "0S.9/7", "0S.9/8"]);
const STYLE_MAX = 20;

/** The script lint of MYBPM-IMPORTS.md §0S (tools/lint-script.js) on a def: `[rule] message` lines, never a refusal. */
function styleLines(def: any, kind: "hook" | "method" | "process"): string[] {
  const root = Object.entries<any>(def?.blocks ?? {}).find(([, b]) => b?.type === "BlockFixMethod" || b?.type === "BlockFixEntryPoint")?.[0];
  if (!root) return [];
  const file = { copiedType: "SCRIPT_BLOCKS", mouseX: 0, mouseY: 0, startBlockIds: [root], blocks: def.blocks, expressions: def.expressions ?? {} };
  return lintScript(JSON.stringify(file), undefined, { kind }).findings.filter((f) => f.sev !== "FATAL" && STYLE_RULES.has(f.rule)).map((f) => `[${f.rule}] ${f.msg}`);
}

/** What the new def adds to the lint lines; those the old def already had are only counted. */
function styleWarnings(def: any, old: any, figure: boolean): string[] {
  const blocks = Object.values<any>(def.blocks);
  const kind = blocks.some((b) => b?.type === "BlockFixMethod") ? "method"
    : figure || blocks.some((b) => b?.exitType === "FROM_METHOD_BY_ARROW") ? "process" : "hook";
  const had = new Set(styleLines(old, kind)), all = styleLines(def, kind), fresh = all.filter((l) => !had.has(l)), kept = all.length - fresh.length;
  return [...fresh.slice(0, STYLE_MAX), ...(fresh.length > STYLE_MAX ? [`… and ${fresh.length - STYLE_MAX} more script lint lines`] : []),
    ...(kept ? [`${kept} script lint line${kept > 1 ? "s" : ""} the script already had before this write (not listed)`] : [])];
}

/** One patch command whose `backward` puts back what `def` holds now (never the server undo — it can wipe an imported def). */
function patchCmd(name: string, def: any, entries: [string, unknown][]) {
  const at = (p: string) => p.split(".").reduce((o, k) => (o == null ? undefined : o[k]), def);
  const op = (dotPath: string, value: unknown) => (value === undefined ? { type: "Unset", dotPath } : { type: "Set", dotPath, value });
  return { name, forward: { type: "Group", list: entries.map(([p, v]) => op(p, v)) },
    backward: { type: "Group", list: entries.map(([p]) => op(p, at(p))).reverse() } };
}
const undoCmd = (c: ReturnType<typeof patchCmd>) => ({ name: `revert ${c.name}`, forward: c.backward, backward: c.forward });

async function translate(s: Stand, scriptModuleId: string, scriptId: string) {
  const t = await s.call(SC_ + "translate-script", { scriptModuleId, scriptId });
  const msgs = (t?.diagnosticMessageList ?? []).map((m: any) => [m.type, m.messageCode, m.message].filter(Boolean).join(" "));
  return { success: !!t?.success, ...(msgs.length ? { messages: msgs.slice(0, 20) } : {}) };
}

/** Replace a script's def in ONE apply-update-cmd (old ids not in the new def are unset), translate, and put the old
 *  def back when it does not translate (unless keep). A method keeps its BlockFixMethod hat. */
async function writeScript(s: Stand, scriptModuleId: string, scriptId: string, def: any, o: { keep?: boolean; dryRun?: boolean; figure?: boolean } = {}) {
  if (def?.copied) def = def.copied; // the clipboard JSON of §0S.3
  def = { blocks: def?.blocks ?? {}, expressions: def?.expressions ?? {} };
  const old = (await s.call(SC_ + "load-script-def", { scriptModuleId, scriptId })) ?? {};
  const hat = Object.entries<any>(old.blocks ?? {}).find(([, b]) => b?.type === "BlockFixMethod");
  const p = scriptProblems(def);
  if (hat && def.blocks[hat[0]]?.type !== "BlockFixMethod")
    p.errors.push(`a method: keep its hat blocks.${hat[0]} (BlockFixMethod «${hat[1].methodName}», its params and returnType) — scripts_read defs:true shows it`);
  if (!p.errors.length) p.warnings.push(...styleWarnings(def, old, !!o.figure));
  if (p.errors.length || o.dryRun) return clean({ written: false, ...p,
    why: p.errors.length ? "refused before writing: a def like this bricks or breaks the module (trap 49)" : "dryRun: the def passes the check, nothing written" });
  const entries: [string, unknown][] = [];
  for (const k of ["blocks", "expressions"] as const) {
    for (const id of Object.keys(old[k] ?? {})) if (!(id in def[k])) entries.push([`${k}.${id}`, undefined]);
    for (const [id, v] of Object.entries(def[k])) entries.push([`${k}.${id}`, v]);
  }
  const cmd = patchCmd("script", old, entries);
  await s.call(SC_ + "apply-update-cmd", { scriptModuleId, scriptId }, cmd);
  const t = await translate(s, scriptModuleId, scriptId);
  if (t.success || o.keep) return clean({ written: true, translate: t, warnings: p.warnings });
  await s.call(SC_ + "apply-update-cmd", { scriptModuleId, scriptId }, undoCmd(cmd));
  return clean({ written: false, reverted: true, translate: t, warnings: p.warnings,
    why: "the new def did not translate — the old one is back; fix the def (keep:true stores it anyway)" });
}

/** A version by "work" | "test" | its id | its number; none given → the work one, else the test one. */
function pickVersion(list: any[], want: string | undefined, idKey: string) {
  const v = want === "work" ? list.find((x) => x.isWork) : want === "test" ? list.find((x) => x.isTest)
    : want ? list.find((x) => x[idKey] === want || String(x.version) === String(want)) : list.find((x) => x.isWork) ?? list.find((x) => x.isTest);
  if (!v) throw new Error(`no version ${want ?? "work/test"}: ${JSON.stringify(list.map((x) => ({ id: x[idKey], version: x.version, isWork: x.isWork, isTest: x.isTest })))}`);
  return v;
}
const versionRows = (list: any[], idKey: string) => list.map((x) => clean({ id: x[idKey], version: x.version, work: x.isWork || undefined, test: x.isTest || undefined, comment: x.comment || undefined }));

/** in-work / in-test / copy / remove / change-comment of a script or a process version — one shape for both editors. */
async function versionAction(s: Stand, kind: "script" | "process", boId: string, a: any) {
  const [ctl, list, idKey, noun] = kind === "script" ? [SE_, "load-bo-script-versions", "boScriptModId", "bo-script-version"]
    : [PE2_, "load-bo-process-versions", "boProcessId", "bo-process-version"];
  const idParam = kind === "script" ? "boScriptsId" : "boProcessId";
  const before: any[] = (await s.call(ctl + list, { boId })) ?? [];
  if (!a.action) return { boId, versions: versionRows(before, idKey) };
  if (a.action === "unset" && kind !== "script") throw new Error("unset: script versions only — a process version is taken out of work by publishing another one");
  const v = pickVersion(before, a.version ?? (a.action === "copy" || a.action === "comment" ? undefined : a.action === "unset" ? "work" : "test"), idKey);
  const method = ({ work: `in-work-${noun}`, test: `in-test-${noun}`, copy: `copy-${noun}`, remove: `remove-${noun}`, comment: `change-${noun}-comment`, unset: "unset-in-work-version" } as any)[a.action];
  if (!method) throw new Error("action is one of work, test, copy, remove, comment" + (kind === "script" ? ", unset" : ""));
  if (a.action === "unset" && !v.isWork) throw new Error(`version ${v.version} is not the work one — unset takes the work version out of work`);
  if (a.action === "remove" && (v.isWork || v.isTest)) throw new Error(`version ${v.version} is the ${v.isWork ? "work" : "test"} one — the stand keeps it; make another one work/test first`);
  // unset-in-work-version names the version boScriptId (singular), every other call boScriptsId
  const answer = await s.call(ctl + method, { boId, [a.action === "unset" ? "boScriptId" : idParam]: v[idKey], ...(a.action === "comment" ? { comment: a.comment ?? "" } : {}) });
  const refused = Array.isArray(answer) ? answer.filter((x: any) => x?.text).map((x: any) => x.text) : [];
  const after: any[] = (await s.call(ctl + list, { boId })) ?? [];
  return clean({ boId, action: a.action, version: v.version, ...(refused.length ? { refused } : {}), versions: versionRows(after, idKey) });
}

/** The script versions of a BO and the one asked for. A fresh BO's load-bo-def-list is empty for a few seconds (trap 68) and
 *  no field act translates meanwhile — wait for it (≤15 s); still empty = blind. */
async function scriptVersion(s: Stand, boId: string, want?: string) {
  const list: any[] = (await s.call(SE_ + "load-bo-script-versions", { boId })) ?? [];
  const v = pickVersion(list, want, "boScriptModId");
  const empty = async () => { const d = await s.call(SC_ + "load-bo-def-list", { scriptModuleId: v.boScriptModId, scriptId: null }).catch(() => null); return Array.isArray(d?.list) && !d.list.length; };
  let blind = await empty();
  for (let i = 0; blind && i < 15; i++) { await sleep(1000); blind = await empty(); }
  return { list, v, id: v.boScriptModId as string, blind };
}

// the slot names a figure takes (§5f «Slots»); a wrong one silently means another slot or nothing
const SCRIPT_SLOTS = ["left", "right", "top", "bottom", "topLeft", "topRight", "bottomLeft", "bottomRight"];
function slotsOf(f: any): string[] {
  switch (f.type) {
    case "Enter": case "Exit": return ["main", "top", "bottom"];
    case "Switch": return ["up", "right", "down", "left"];
    case "Script": case "Timer": return SCRIPT_SLOTS;
    case "Form": return [...SCRIPT_SLOTS.filter((x) => x !== "bottom"), "timerCreate", "timerOpenForm", "timerTouchDraft"];
    case "Terminator": return ["left", "right", "top", "bottom"];
    case "Point": return [0, 45, 90, 135, 180, 225, 270, 315].map((d) => `angle_${d}`);
    case "SingleToParallel": return ["in", ...Array.from({ length: f.outSlotsCount ?? 2 }, (_, i) => `out${i + 1}`)];
    case "ParallelToSingle": return ["out", ...Array.from({ length: f.inSlotsCount ?? 2 }, (_, i) => `in${i + 1}`)];
  }
  return [];
}
const FIGURES = ["Enter", "Exit", "Switch", "SingleToParallel", "ParallelToSingle", "Form", "Script", "Timer", "Point", "Terminator"];
const OUT_SLOT: Record<string, string> = { Enter: "main", Exit: "main", Switch: "right", Point: "angle_0" };
const IN_SLOT: Record<string, string> = { Enter: "main", Exit: "main", Switch: "left", Point: "angle_180" };

/** A process version: "dev" = the editable one (load-dev-bo-process-id), else as pickVersion. */
async function processVersion(s: Stand, boId: string, want?: string) {
  const list: any[] = (await s.call(PE2_ + "load-bo-process-versions", { boId })) ?? [];
  if (want === "dev") want = await s.call(PE2_ + "load-dev-bo-process-id", { boId });
  const v = pickVersion(list, want, "boProcessId");
  return { list, v, id: v.boProcessId as string };
}

/** The process a record runs: its version, the def and the figure labels. */
async function boiProcess(s: Stand, boId: string, boiId: string) {
  const r = await s.call("v2/boi-process2/load-boi-process-id", { boId, boiId, draftId: null });
  const boProcessId: string = typeof r === "string" ? r : r?.boProcessId ?? r?.id;
  if (!boProcessId) throw new Error(`record ${boiId} runs no process: ${JSON.stringify(r)}`);
  return { boProcessId, def: (await s.call(PE_ + "load-bo-process-def", { boProcessId })) ?? {} };
}

function figureLabel(f: any, fields: Map<string, any>) {
  const fld = f.fieldId ? fields.get(f.fieldId) : undefined;
  return fld ? `${f.type} «${fld.label}»` : f.type;
}

/** The run ways of a version through the dialog's draft (dropped again), ids turned into codes. */
async function runWays(s: Stand, bo: any, boProcessId: string) {
  const draftId = await s.call(PE2_ + "create-draft", { boProcessId });
  try {
    const map = (await s.call(PE2_ + "load-draft-data", { draftId }))?.runWayMap ?? {};
    const rows = [];
    for (const [id, w] of Object.entries<any>(map)) {
      const pf = (bo.formFields ?? []).find((f: any) => f.fieldId === w.processFieldId);
      const target = pf?.refBoId ? await loadBo(s, pf.refBoId).catch(() => null) : null;
      const code = (fid: string) => { const f = (target?.formFields ?? []).find((x: any) => x.fieldId === fid); return f ? nameOf(f) : fid; };
      rows.push(clean({ id, runWay: w.runWay, orderIndex: w.orderIndex, processField: pf ? nameOf(pf) : w.processFieldId, target: target?.code,
        fields: Object.keys(w.fieldIdsSet ?? {}).map(code), variants: Object.keys(w.changeVariantSet ?? {}),
        values: w.fieldValues && Object.fromEntries(Object.entries(w.fieldValues).filter(([k]) => !w.useFieldValuesSet || k in w.useFieldValuesSet).map(([k, v]) => [code(k), v])),
        schedule: w.schedule }));
    }
    return rows;
  } finally { await s.call(PE2_ + "remove-draft", { draftId }).catch(() => {}); }
}

/** A step's diagnostic without the Java stack trace (~15 KB each): its first line, when it says more than the message. */
function diagnostic(d: any) {
  const first = String(d.exceptionStackTrace ?? "").split("\n")[0].trim();
  return clean({ type: d.type, code: d.messageCode, message: d.message, trace: first && first !== d.message ? `${first} …` : undefined });
}

/** A step that keeps its run alive: STAND / GO / WAITING, and a STOPPED Timer — stop-step leaves its timer due,
 *  it fires at its time and the run goes on (§5f, trap 107). A REMOVED record's run goes no further: its Timer fires
 *  and stays WAITING for good, its Form is never saved again — only a GO step or a Timer not yet fired counts. */
const liveStep = (x: any, def: any, removed = false) => {
  const timer = def.figures?.[x.figureId]?.type === "Timer";
  if (removed) return x.state === "GO" || (timer && ["STAND", "STOPPED"].includes(x.state));
  return ["STAND", "GO", "WAITING"].includes(x.state) || (x.state === "STOPPED" && timer);
};

async function processSteps(s: Stand, boProcessId: string, boiId: string, def: any, fields: Map<string, any>, removed = false) {
  const steps: any[] = (await s.call(BP_ + "load-process-steps", { boProcessId, boiId })) ?? [];
  const arrows = Object.entries<any>(def.arrows ?? {});
  return { over: steps.length > 0 && !steps.some((x) => liveStep(x, def, removed)),
    steps: steps.map((x) => {
      const f = def.figures?.[x.figureId];
      return clean({ figure: x.figureId, what: f ? figureLabel(f, fields) : undefined, state: x.state,
        scriptRunSuccess: x.scriptRunSuccess === false ? false : undefined, diagnostics: (x.diagnosticMessages ?? []).map(diagnostic),
        out: arrows.filter(([, a]) => a.startFigureId === x.figureId).map(([id, a]) => `${id}${a.name ? ` «${a.name}»` : ""} → ${a.finishFigureId}`) });
    }) };
}

// ── live runs: what a delete must end first (trap 107) ──

/** Every record of a BO by id → whether it is REMOVED, in every state — DEV too, and REMOVED unless `removed` is false:
 *  a deleted record's Timer not yet fired is still due (trap 107). */
async function allRecordIds(s: Stand, boId: string, removed = true, cap = 2000): Promise<Map<string, boolean>> {
  const ids = new Map<string, boolean>();
  for (const state of ["ALL", "DEV", "ARCHIVED", ...(removed ? ["REMOVED"] : [])])
    for (let offset = 0; ; offset += 200) {
      const r = await s.call(BOI_ + "load-bo-instance-bracket-table", {}, { boId, dynamicFilters: [], nativeFilters: [], search: "",
        paging: { offset, limit: 200 }, ordering: { archetype: "NATIVE", fieldId: "CREATED_AT", state: "DESC" }, state, brackets: [] });
      for (const x of r?.records ?? []) ids.set(x.instanceId, state === "REMOVED");
      if (ids.size > cap) throw new Error(`process ${boId} has over ${cap} records: its runs were not all checked — end them by hand (process_push terminate)`);
      if (!r?.hasNext) break;
    }
  return ids;
}

type Run = { boiId: string; boProcessId: string; def: any; live: string[]; removed: boolean };

/** The alive runs of process `boId` among all its records (REMOVED ones too unless `removed` is false);
 *  `versions` keeps only runs of those versions. */
async function liveRuns(s: Stand, boId: string, versions?: Set<string>, removed = true): Promise<Run[]> {
  const defs = new Map<string, any>(), runs: Run[] = [];
  for (const [boiId, isRemoved] of await allRecordIds(s, boId, removed)) {
    const r = await s.call("v2/boi-process2/load-boi-process-id", { boId, boiId, draftId: null });
    const boProcessId: string | undefined = typeof r === "string" ? r : r?.boProcessId ?? r?.id;
    if (!boProcessId || (versions && !versions.has(boProcessId))) continue;
    if (!defs.has(boProcessId)) defs.set(boProcessId, (await s.call(PE_ + "load-bo-process-def", { boProcessId })) ?? {});
    const def = defs.get(boProcessId), steps: any[] = (await s.call(BP_ + "load-process-steps", { boProcessId, boiId })) ?? [];
    const live = steps.filter((x) => liveStep(x, def, isRemoved)).map((x) => `${x.figureId} ${def.figures?.[x.figureId]?.type ?? "?"} ${x.state}`);
    if (live.length) runs.push({ boiId, boProcessId, def, live, removed: isRemoved });
  }
  return runs;
}

const runBrief = (r: Run) => ({ boiId: r.boiId, boProcessId: r.boProcessId, live: r.live, ...(r.removed ? { removed: true } : {}) });

/** Ends a run for good: terminate along an arrow into an Exit drops its timer; stop-step leaves a Timer due (trap 107). */
async function endRun(s: Stand, r: Run) {
  const exit = Object.entries<any>(r.def.arrows ?? {}).find(([, x]) => r.def.figures?.[x.finishFigureId]?.type === "Exit")?.[0];
  if (!exit) throw new Error(`run ${r.boiId}: its version ${r.boProcessId} has no arrow into an Exit to end it on — end it with process_push`);
  let standError: string | undefined; // a terminate may answer an error yet move (§5f): the re-read decides
  try { await s.call(BP_ + "push-step-terminate-all", { boProcessId: r.boProcessId, boiId: r.boiId, arrowId: exit }); } catch (e) { standError = (e as Error).message; }
  for (let i = 0; i < 20; i++) {
    const steps: any[] = (await s.call(BP_ + "load-process-steps", { boProcessId: r.boProcessId, boiId: r.boiId })) ?? [];
    if (!steps.some((x) => liveStep(x, r.def, r.removed))) return;
    await sleep(500);
  }
  throw new Error(`run ${r.boiId} is still alive after terminate along ${exit}${standError ? ` (the stand answered: ${standError})` : ""} — nothing was deleted`);
}

/** Alive runs of OTHER processes whose scripts use the BO: a usage hit of baseType BO_PROCESS names the version (scriptModuleId).
 *  REMOVED records are left out: their runs reach no further script (trap 107). */
async function readerRuns(s: Stand, boId: string, hits: any[]) {
  const versions = new Set(hits.filter((h) => h.baseType === "BO_PROCESS").map((h) => h.scriptModuleId as string));
  const out: { process: string; boId: string; runs: ReturnType<typeof runBrief>[] }[] = [];
  if (!versions.size) return out;
  for (const g of await boGroups(s))
    for (const b of g.records ?? []) {
      if (b.boCategory !== "BO_PROCESS" || b.id === boId) continue;
      const mine = ((await s.call(PE2_ + "load-bo-process-versions", { boId: b.id })) ?? []).map((v: any) => v.boProcessId).filter((id: string) => versions.has(id));
      if (!mine.length) continue;
      const runs = await liveRuns(s, b.id, new Set(mine), false);
      if (runs.length) out.push({ process: b.name, boId: b.id, runs: runs.map(runBrief) });
    }
  return out;
}

/** The company-global methods module (one per company) and its methods. */
async function globalMethods(s: Stand) {
  const m = await s.call(SC_ + "ensure-company-global-script-module", {});
  return { scriptModuleId: m?.scriptModuleId as string, methods: ((await s.call(SC_ + "list-company-global-methods", {})) ?? []) as { scriptId: string; methodName: string }[] };
}

/** The script a write goes to: explicit ids, a global method, a process figure, or a hook / field / local method of a BO version. */
async function scriptTarget(s: Stand, a: any): Promise<{ scriptModuleId: string; scriptId: string; what: string }> {
  if (a.scriptModuleId && a.scriptId) return { scriptModuleId: a.scriptModuleId, scriptId: a.scriptId, what: "script" };
  if (a.globalMethod) {
    const g = await globalMethods(s), m = g.methods.find((x) => x.methodName === a.globalMethod);
    if (!m) throw new Error(`no global method «${a.globalMethod}»: ${g.methods.map((x) => x.methodName).join(", ") || "none"} — scripts_wire global:true methods:[…] creates one`);
    return { scriptModuleId: g.scriptModuleId, scriptId: m.scriptId, what: `global method «${a.globalMethod}»` };
  }
  const boId = await boById(s, a);
  if (a.figure) return { scriptModuleId: (await processVersion(s, boId, a.version ?? "dev")).id, scriptId: a.figure, what: `figure ${a.figure}` };
  const v = await scriptVersion(s, boId, a.version ?? "test"), w = (await s.call(SE_ + "load-bo-scripts", { boId, boScriptsId: v.id })) ?? {};
  let scriptId: string | undefined, what: string;
  if (a.hook) {
    if (!HOOKS[a.hook]) throw new Error(`hook is one of ${Object.keys(HOOKS).join(", ")}`);
    scriptId = w[HOOKS[a.hook]]; what = `hook ${a.hook}`;
  } else if (a.field) {
    const f = fieldBy((await loadBo(s, boId)).formFields ?? [], a.field);
    scriptId = w.fieldScripts?.[f.fieldId]?.afterChangeScriptId; what = `field ${nameOf(f)}`;
  } else if (a.method) {
    scriptId = ((await s.call(SE_ + "list-local-methods", { boScriptsId: v.id })) ?? []).find((m: any) => m.methodName === a.method)?.scriptId; what = `method «${a.method}»`;
  } else throw new Error("say which script: scriptModuleId + scriptId, or boId/code with hook | field | method | figure, or globalMethod");
  if (!scriptId) throw new Error(`${what} is not wired on version ${v.v.version} — scripts_wire first`);
  return { scriptModuleId: v.id, scriptId, what: `${what}, version ${v.v.version}` };
}

// ── a report to the repository → a prefilled GitHub issue (the user submits it) ─────────────────────────────

const ISSUES = "https://github.com/dmezhnov/MyBPM/issues";

/** One row per kind of report: its issue form .github/ISSUE_TEMPLATE/<template>, label, and the form fields as
 *  [argument, form field id, required, what to write]. mise test checks every kind against its form. */
const REPORT_KINDS: Record<string, { template: string; label: string; when: string;
  fields: [arg: string, id: string, required: boolean, description: string][] }> = {
  discrepancy: { template: "platform-discrepancy.yml", label: "platform-discrepancy",
    when: "the stand did otherwise than a document says",
    fields: [["document", "document", true, "MYBPM-IMPORTS.md or MYBPM-UI-API.md"],
      ["heading", "heading", true, "The heading (§, item, trap number) the fact is under"],
      ["mark", "mark", false, "The mark the document gives the fact: [C], [I], [U] or none"],
      ["docSays", "doc_says", true, "What the document says — quote it"],
      ["standDid", "stand_did", true, "What the stand did instead: the exact answer / error text, de-identified"],
      ["repro", "repro", false, "The minimal API calls (path, params, body) or UI steps that show it, de-identified"]] },
  "doc-gap": { template: "doc-gap.yml", label: "doc-gap",
    when: "the documents are silent: you had to find the platform behaviour out by a probe",
    fields: [["document", "document", true, "The document the fact belongs in: MYBPM-IMPORTS.md or MYBPM-UI-API.md"],
      ["heading", "heading", true, "The heading (§, item, trap number) the fact belongs under"],
      ["question", "question", true, "What you needed to know and the documents do not say"],
      ["measured", "measured", true, "What the probe showed: calls, answers, stand version, de-identified"],
      ["proposal", "proposal", true, "The text to add, each claim marked [C] (measured) or [I] (inferred)"]] },
  "missing-tool": { template: "missing-tool.yml", label: "missing-tool",
    when: "a task needed an action on the stand that no tool of the plugin does, and you worked around it",
    fields: [["action", "action", true, "The action the task needed, and why"],
      ["workaround", "workaround", true, "How you did it instead: raw stand_call / HTTP calls (path, body, answer), browser steps, stand version, de-identified"],
      ["proposal", "proposal", true, "The tool: name, parameters, what it returns, whether it writes to the stand"]] },
  "plugin-bug": { template: "plugin-bug.yml", label: "plugin-bug",
    when: "a tool of the plugin broke its own contract: ignored a declared parameter, returned other than its description promises, failed on a valid input, a lint passed what the stand rejects",
    fields: [["tool", "tool", true, "The tool (or the lint / script) that misbehaved"],
      ["call", "call", true, "The call: its arguments, de-identified"],
      ["expected", "expected", true, "What its schema / description promises"],
      ["actual", "actual", true, "What it did: the exact answer / error text, de-identified"],
      ["where", "where", false, "Where in the plugin code the cause is, if found"]] },
};

/** The tool arguments of every kind; an argument several kinds share says what it is for each. */
function reportProps(): Record<string, any> {
  const said: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(REPORT_KINDS))
    for (const [arg, , req, d] of v.fields) (said[arg] ??= []).push(`${k}${req ? "" : " (optional)"}: ${d}`);
  return Object.fromEntries(Object.entries(said).map(([arg, ds]) => [arg, { type: "string", description: ds.join(" | ") }]));
}

/** What of the user's own stands must not leave in a public issue: hosts, logins, names, company codes. */
function leaks(text: string): string[] {
  const words = new Set<string>();
  for (const c of accounts()) {
    for (const w of [hostKey(c.origin), c.login, c.meta.email, c.meta.fio, c.meta.companyCode, c.name]) if (w && w.length > 2) words.add(w);
    const host = hostKey(c.origin).split(".");
    if (host.length > 2) words.add(host.slice(-2).join("."));
  }
  const low = text.toLowerCase();
  return [...words].filter((w) => low.includes(w.toLowerCase()));
}

// ── tools ────────────────────────────────────────────────────────────────────────────────────────────────

/** offline: the tool works without a stand session — no `stand`/`login` in its schema unless it declares its own, no
 *  notification baseline before it. */
type Tool ={ name: string; description: string; props?: Record<string, any>; required?: string[];
  write?: boolean; offline?: boolean; run: (a: any) => Promise<unknown> };

const STAND_ARGS = {
  stand: { type: "string", description: "The account: its name or the stand host (stand_list). Required when several accounts are kept — ask the user which one; may be omitted only when there is one account." },
  login: { type: "string", description: "Login on that stand, when it has several accounts." },
};
const AUTH_PATHS = /auth\/(v3\/login|load-token|fast-login|otp-login)|person\/(load|generate)-api-token/;
const READ_METHOD = /^(load|count|verify|get|find|search)-/;
/** Methods stand_call refuses: a task tool does them with the checks the raw call skips. */
const GUARDED_PATHS: Record<string, string> = {
  "v2/business-objects/delete-business-object": "bo_delete",
};

/** What the delete dialog lists: scripts that use the BO (an analysis polled until done), menu items, referencing BOs. */
async function boUsage(s: Stand, boId: string) {
  const out: any = {};
  try {
    const { analyzeId } = await s.call("v2/delete-script-usage/analyze-bo", { boId });
    for (let wait = 500, t0 = Date.now(); ; wait = Math.min(wait + 500, 5000)) {
      const r = await s.call("v2/delete-script-usage/is-analyze-done", { analyzeId });
      if (r?.done) { out.scripts = r.errorMessage ? `not read: ${r.errorMessage}` : r.hits ?? []; break; }
      if (Date.now() - t0 > 60000) { await s.call("v2/delete-script-usage/cancel", { analyzeId }).catch(() => {}); out.scripts = "not read: the analysis took over 60 s"; break; }
      await sleep(wait);
    }
  } catch (e: any) { out.scripts = `not read: ${e.message}`; }
  try {
    const u = await s.call(BO_ + "load-bo-usage", { boId });
    out.menuItems = u?.menuItemNames ?? []; out.refBos = u?.refBoNames ?? [];
  } catch (e: any) { out.menuItems = out.refBos = `not read: ${e.message}`; }
  return out;
}

async function boById(s: Stand, a: { boId?: string; code?: string }): Promise<string> {
  if (a.boId) return a.boId;
  if (!a.code) throw new Error("pass `boId` or `code`");
  return s.call("v2/business-objects/load-bo-id-by-code", { boCode: a.code });
}

// ── rights (UI-API R5) ──
const MENU_ = "v2/menu-item/";
const BO_ACTIONS = ["all", "view", "edit", "create", "delete", "archive", "export", "duplicate", "add"];
/** The author block the server leaves null on an untouched BO (trap 2). */
const authorsBlock = () => ({ accessForContent: false, accessForHead: false, accessForAuthor: false, accessForEmployees: false,
  accessForDepartment: false, accessForParentDepartment: false, accessForChildDepartment: false, fieldIds: [] as string[] });

/** Every menu item, walking GROUP items down (load-nav-items per level). */
async function menuTree(s: Stand, parentId: string | null = null, depth = 0): Promise<any[]> {
  const out: any[] = [];
  for (const it of (await s.call(MENU_ + "load-nav-items", { parentId })) ?? []) {
    out.push({ ...it, depth });
    if (it.type === "GROUP" && depth < 5) out.push(...(await menuTree(s, it.id, depth + 1)));
  }
  return out;
}

/** One menu item of the tree by id, code or name. */
function menuItem(tree: any[], key: string) {
  const hit = tree.filter((m) => m.id === key || m.code === key || m.displayName === key);
  if (hit.length !== 1) throw new Error(`${hit.length ? "several" : "no"} menu items «${key}» — pass its id: ${tree.map((m) => `${m.displayName} (${m.code ?? m.id})`).join(", ")}`);
  return hit[0];
}

/** A sidebar label wider than its box is cut with «…» (UI-API §4 «Menu in the UI»): about 18 characters on an item, 15 on a group. */
function menuLabelNote(name: string, type: string): string[] {
  const max = type === "GROUP" ? 15 : 18, n = [...name.trim()].length;
  return n > max ? [`«${name}»: ${n} characters — the sidebar shows about ${max} before «…» (UI-API §4 «Menu in the UI»); a shorter name reads whole`] : [];
}

type RightsAt = { what: string; target: RightsTarget; boId?: string; fields: any[]; actions: string[]; load: () => Promise<any>;
  save: (group: any) => Promise<unknown>; flag?: (on: boolean) => unknown; flagNow?: () => Promise<boolean> };

const menuAt = (s: Stand, id: string): RightsAt => ({ what: `menu item ${id}`, target: "menu", fields: [], actions: ["view"],
  load: () => s.call(MENU_ + "load-access-group", { menuItemId: id }),
  save: (g) => s.call(MENU_ + "save-access-group", { menuItemId: id }, g),
  flag: (on) => s.call(MENU_ + "save-menu-item-chosen-access-right", { menuItemId: id, chosenAccessRight: on }) });

function tabAt(s: Stand, boId: string, fields: any[], group: any, tab: any, boCode = boId): RightsAt {
  const fieldId = group.fieldId, tabId = tab.id, key = { businessObjectId: boId, fieldId, tabId };
  return { what: `tab «${tab.label}» of ${boCode}`, target: "tab", boId, fields, actions: ["view"],
    load: () => s.call(BO_ + "load-field-tab-access-group", key),
    save: (g) => s.call(BO_ + "save-field-tab-access-group", {}, { ...key, accessGroup: g }),
    flag: (on) => s.call(BO_ + "save-bo-field-tab-chosen-access-right", { boId, fieldId, tabId, chosenAccessRight: on }),
    flagNow: async () => !!(await loadBo(s, boId)).formFields?.find((x: any) => x.fieldId === fieldId)?.tabs?.find((x: any) => x.id === tabId)?.chosenAccessRight };
}

function fieldAt(s: Stand, boId: string, fields: any[], f: any, boCode = boId): RightsAt {
  const key = { businessObjectId: boId, fieldId: f.fieldId };
  return { what: `field «${nameOf(f)}» of ${boCode}`, target: "field", boId, fields, actions: ["view", "edit"],
    load: () => s.call(BO_ + "load-field-access-group", key),
    save: (g) => s.call(BO_ + "save-field-access-group", {}, { ...key, accessGroup: g }),
    flag: (on) => s.call(BO_ + "save-bo-field-chosen-access-right", { boId, fieldId: f.fieldId, chosenAccessRight: on }),
    flagNow: async () => !!(await loadBo(s, boId)).formFields?.find((x: any) => x.fieldId === f.fieldId)?.chosenAccessRight };
}

function boAt(s: Stand, boId: string, fields: any[], boCode?: string): RightsAt {
  return { what: `BO ${boCode ?? boId}`, target: "bo", boId, fields, actions: BO_ACTIONS,
    load: () => s.call(BO_ + "load-access-group", { businessObjectId: boId }),
    save: (g) => s.call(BO_ + "save-access-group", {}, { businessObjectId: boId, accessGroup: g }),
    // the UI only ever turns a BO's lock ON (portion save); a portion with false is ignored, and no other call exists
    flag: (on) => on ? savePortion(s, { businessObject: { id: boId, nameMap: {}, recordNameMap: {}, chosenAccessRight: true } }) : "keep" };
}

/** Where the rights live: a menu item, a tab, a field, or the BO itself. */
async function rightsAt(s: Stand, a: any): Promise<RightsAt> {
  if (a.menuItemId || a.menu) return menuAt(s, a.menuItemId ?? menuItem(await menuTree(s), a.menu).id);
  const boId = await boById(s, a), bo = await loadBo(s, boId), fields = bo.formFields ?? [];
  if (a.tab) {
    const tabs = fields.filter((f: any) => f.type === "TAB_GROUP").flatMap((g: any) => (g.tabs ?? []).map((t: any) => ({ g, t })));
    const hit = tabs.filter(({ t }: any) => t.id === a.tab || t.code === a.tab || t.label === a.tab);
    if (hit.length !== 1) throw new Error(`${hit.length ? "several" : "no"} tabs «${a.tab}» — pass the tab id: ${tabs.map(({ t }: any) => `${t.label} (${t.id})`).join(", ")}`);
    return tabAt(s, boId, fields, hit[0].g, hit[0].t, bo.code);
  }
  if (a.field) return fieldAt(s, boId, fields, fieldBy(fields, a.field), bo.code);
  return boAt(s, boId, fields, bo.code);
}

/** Close every tab labelled «Системные» or coded tab_system with VIEW «никому» (IMPORTS 0.8a); notes on what happened. */
async function closeSystemTabs(s: Stand, boId: string): Promise<string[]> {
  const tabs = ((await loadBo(s, boId)).formFields ?? []).filter((f: any) => f.type === "TAB_GROUP")
    .flatMap((g: any) => g.tabs ?? []).filter((t: any) => t.label === "Системные" || t.code === "tab_system");
  const notes: string[] = [];
  for (const t of tabs) {
    try {
      const r: any = await rightsSave(s, await rightsAt(s, { boId, tab: t.id }), { view: "nobody" });
      notes.push(r.mismatch.length ? `tab «${t.label}»: VIEW «никому» did not hold — rights_save it: ${JSON.stringify(r.mismatch)}` : `tab «${t.label}» closed: VIEW «никому» (an admin still sees it)`);
    } catch (e: any) { notes.push(`tab «${t.label}» NOT closed (${e.message}) — rights_save tab + {view: "nobody"}`); }
  }
  return notes;
}

/** Card fields some viewer does not see as placed (UI-API §7): a CO draws another value of the chosen record, a field of a tab
 *  (or of a tab group lying on a tab) whose VIEW is not «all» is dropped from the card for whoever may not see that tab. */
async function cardNotes(s: Stand, boId: string, fields: any[], kanbanFieldIds: string[]): Promise<string[]> {
  const notes: string[] = [], views = new Map<string, any>();
  for (const kid of kanbanFieldIds) {
    const id = kid.replace(/^[DN]-/, ""), f = fields.find((x: any) => kid.startsWith("N-") ? x.nativeFieldType === id : x.fieldId === id);
    if (!f) continue;
    if (f.type === "CO") notes.push(`card field «${nameOf(f)}» is a CO: the board draws another value of the chosen record (e.g. its type), not its name as the registry does — show a BO field or a text field filled by a hook instead`);
    for (let tabId = f.tabId, n = 0; tabId && n < 9; n++) {
      const g = fields.find((x: any) => x.type === "TAB_GROUP" && (x.tabs ?? []).some((t: any) => t.id === tabId));
      if (!g) break;
      if (!views.has(tabId)) views.set(tabId, rightsOf((await s.call(BO_ + "load-field-tab-access-group", { businessObjectId: boId, fieldId: g.fieldId, tabId }))?.view, fields));
      const v = views.get(tabId), tab = g.tabs.find((t: any) => t.id === tabId);
      if (v !== undefined && v !== "all") {
        notes.push(`card field «${nameOf(f)}» lies on tab «${tab.label}» (VIEW ${JSON.stringify(v)}): the board drops it for every non-admin who may not see that tab${v === "nobody" ? " — that is everyone but admins; show a field of an open tab" : ""}`);
        break;
      }
      tabId = g.tabId;
    }
  }
  return notes;
}

/** One action as the user reads it: "all", "nobody" or its subjects. */
function rightsOf(x: any, fields: any[]) {
  if (!x) return undefined;
  if (x.accessForAll) return "all";
  const units = x.orgUnitRecordList ?? [], af = x.authorsField ?? {};
  const code = (id: string) => { const f = fields.find((y) => y.fieldId === id); return f ? nameOf(f) : id; };
  const out = clean({
    groups: units.filter((u: any) => u.type === "GROUP").map((u: any) => u.name),
    persons: units.filter((u: any) => u.type === "PERSON").map((u: any) => u.name),
    departments: units.filter((u: any) => u.type === "DEPARTMENT").map((u: any) => u.name),
    author: af.accessForAuthor || undefined, participants: x.participants || undefined,
    fromFields: Object.entries(x.fromFields ?? {}).filter(([, v]: any) => v?.accessForContent).map(([k]) => code(k)),
    other: [...Object.entries(af).filter(([k, v]) => v === true && k !== "accessForAuthor").map(([k]) => k.replace(/^accessFor/, "")),
      ...units.filter((u: any) => !(u.type in UNIT_NAMES)).map((u: any) => `${u.type} ${u.name}`)],
  });
  return Object.keys(out).length ? out : "nobody";
}

const UNIT_NAMES = { GROUP: "group", PERSON: "user", DEPARTMENT: "department" };
type UnitType = keyof typeof UNIT_NAMES;
const ORG_UNITS_MAX = 1000; // 50 pages of 20

/** Org units (groups, users and departments) matching a name, all pages. */
async function orgUnits(s: Stand, filter: string) {
  const out: any[] = [];
  for (let page = 0; page < ORG_UNITS_MAX / 20; page++) {
    const got = (await s.call(BO_ + "load-org-unit-record-list", { filter, skipFirstCount: out.length })) ?? [];
    out.push(...got.filter((u: any) => !out.some((o) => o.id === u.id && o.type === u.type)));
    if (!got.length || got.length < 20) break;
  }
  return out;
}

/** A group or a department (name | id) or a user (e-mail | name | id) → the full org-unit record rights take. */
async function orgUnit(s: Stand, type: UnitType, key: string) {
  const kind = UNIT_NAMES[type];
  let name = key;
  if (type === "PERSON" && key.includes("@")) {
    // the person search does not match e-mails: read the whole list and pick by e-mail
    const found = ((await s.call("v2/org-unit/load-filtered-persons-v2", { filter: "", chosenPersonIds: [] }, { limit: 1000, offset: 0 })) ?? [])
      .flatMap((g: any) => g.persons ?? []).find((p: any) => p.email?.toLowerCase() === key.toLowerCase());
    if (!found) throw new Error(`no user with e-mail «${key}» (persons_find)`);
    name = found.name; key = found.id;
  }
  const lc = (v: string) => v?.trim().toLowerCase();
  const byId = (us: any[]) => us.find((u) => u.type === type && (u.id === key || u.id === key.replace(/^[GD]-/, "")));
  const named = (us: any[]) => us.filter((u) => u.type === type && lc(u.name) === lc(name));
  let units = await orgUnits(s, name), hit = byId(units);
  if (!hit) { const n = named(units); if (n.length > 1) throw new Error(`several ${kind}s «${key}» — pass the id: ${n.map((u) => u.id).join(", ")}`); hit = n[0]; }
  if (!hit && units.length === 0) { units = await orgUnits(s, ""); hit = byId(units); }
  if (!hit) throw new Error(`no ${kind} «${key}»${units.length ? `; close: ${units.filter((u) => u.type === type).slice(0, 10).map((u) => u.name).join(", ")}` : ""}`);
  return hit;
}

/** The action after a spec: "all" | "nobody" | {groups, persons, departments, author, participants, fromFields} — EXACTLY these subjects. */
async function rightsApply(s: Stand, cur: any, spec: any, at: RightsAt) {
  const g = structuredClone(cur ?? {}), units = g.orgUnitRecordList ?? [];
  const off = (b: any) => { for (const k of Object.keys(b ?? {})) if (k.startsWith("accessFor")) b[k] = false; };
  if (spec === "all") {
    Object.assign(g, { accessForAll: true, participants: false, orgUnitToAdd: [], orgUnitToDelete: units });
    off(g.authorsField);
    for (const v of Object.values(g.fromFields ?? {}) as any[]) v.accessForContent = false;
    return g;
  }
  const want = spec === "nobody" ? {} : spec;
  if (typeof want !== "object") throw new Error(`a right is "all", "nobody" or {groups, persons, departments, author, participants, fromFields} — got ${JSON.stringify(spec)}`);
  const wanted = [...await Promise.all((want.groups ?? []).map((k: string) => orgUnit(s, "GROUP", k))),
    ...await Promise.all((want.persons ?? []).map((k: string) => orgUnit(s, "PERSON", k))),
    ...await Promise.all((want.departments ?? []).map((k: string) => orgUnit(s, "DEPARTMENT", k)))];
  Object.assign(g, { accessForAll: false, participants: !!want.participants,
    orgUnitToAdd: wanted.filter((w) => !units.some((u: any) => u.id === w.id)),
    orgUnitToDelete: units.filter((u: any) => !wanted.some((w) => w.id === u.id)) });
  g.authorsField ??= authorsBlock();
  off(g.authorsField);
  g.authorsField.accessForAuthor = !!want.author;
  if (want.fromFields?.length && !at.boId) throw new Error("fromFields applies to a BO, a field or a tab — not to a menu item");
  const ff = new Set<string>((want.fromFields ?? []).map((k: string) => fieldBy(at.fields, k).fieldId));
  g.fromFields ??= {};
  for (const [k, v] of Object.entries(g.fromFields) as [string, any][]) v.accessForContent = ff.has(k);
  for (const k of ff) g.fromFields[k] ??= { ...authorsBlock(), accessForAuthor: true, accessForContent: true };
  return g;
}

/** A spec normalised the way rightsOf reads it back — for the comparison after the save. */
async function rightsWant(s: Stand, spec: any, fields: any[]) {
  if (spec === "all" || spec === "nobody") return spec;
  const names = async (type: UnitType, keys: string[] = []) => (await Promise.all(keys.map((k) => orgUnit(s, type, k)))).map((u) => u.name).sort();
  const out = clean({ groups: await names("GROUP", spec.groups), persons: await names("PERSON", spec.persons),
    departments: await names("DEPARTMENT", spec.departments), author: spec.author || undefined,
    participants: spec.participants || undefined, fromFields: (spec.fromFields ?? []).map((k: string) => nameOf(fieldBy(fields, k))).sort() });
  return Object.keys(out).length ? out : "nobody";
}
const rightsKey = (r: any) => JSON.stringify(typeof r === "string" ? r : { ...r, groups: r.groups?.slice().sort(), persons: r.persons?.slice().sort(), departments: r.departments?.slice().sort(), fromFields: r.fromFields?.slice().sort() });

/** A spec as rights_read answers it, {default: spec}, is the spec itself. */
const specOf = (spec: any) => spec && typeof spec === "object" && Object.keys(spec).join() === "default" ? spec.default : spec;
/** The rights of a target as an answer gives them: what a script may override is marked as a default. */
const rightsRow = (at: RightsAt, group: any, actions = at.actions) =>
  Object.fromEntries(actions.map((k) => [k, rightByDefault(at.target, k, rightsOf(group[k], at.fields))]));

/** Save the actions of `given` on a target, flip «выборочно» (chosenAccessRight) to match, re-read and compare. */
async function rightsSave(s: Stand, at: RightsAt, given: Record<string, any>, dryRun = false) {
  const set = Object.fromEntries(Object.entries(given).map(([k, spec]) => [k, specOf(spec)]));
  const bad = Object.keys(set).filter((k) => !at.actions.includes(k));
  if (bad.length) throw new Error(`${at.what} has no action ${bad.join(", ")} — it takes ${at.actions.join(", ")}`);
  const cur = await at.load(), next = structuredClone(cur);
  for (const [k, spec] of Object.entries(set)) next[k] = await rightsApply(s, cur[k], spec, at);
  const was = Object.fromEntries(Object.keys(set).map((k) => [k, rightByDefault(at.target, k, rightsOf(cur[k], at.fields) ?? "all")])); // who had it: nobody is dropped without a word
  if (dryRun) return { what: at.what, dryRun: true, was, body: Object.fromEntries(Object.keys(set).map((k) => [k, next[k]])) };
  await at.save(next);
  const want = Object.fromEntries(await Promise.all(Object.entries(set).map(async ([k, spec]) => [k, await rightsWant(s, spec, at.fields)])));
  // a read right after the save may still answer the old rights: read again for a few seconds
  let after: any, mismatch: any[] = [];
  for (let i = 0; i < 4; i++) {
    if (i) await sleep(1500);
    after = await at.load();
    mismatch = Object.keys(set).map((k) => ({ action: k, want: want[k], got: rightsOf(after[k], at.fields) })).filter((m) => rightsKey(m.want) !== rightsKey(m.got));
    if (!mismatch.length) break;
  }
  const on = at.actions.some((k) => after[k] && !after[k].accessForAll);
  const kept = at.flag ? (await at.flag(on)) === "keep" : false;
  // a flag written right after the rights may be overtaken by a late earlier write: check it and write again
  for (let i = 0; at.flag && at.flagNow && i < 3 && (await at.flagNow()) !== on; i++) { await sleep(1500); await at.flag(on); }
  return { what: at.what, chosenAccessRight: at.flag ? on || (kept ? "stays on" : false) : undefined,
    note: kept ? "every action is «all» again, but a BO's «выборочно» lock cannot be turned off through the API (the UI never does it either) — it only marks the BO [I]" : undefined,
    was, rights: rightsRow(at, after), mismatch };
}

// ── menu (UI-API R6, §4) and record filters (§4 «Record filters») ──
/** Every icon name the sidebar draws (UI-API §4 «Menu icon catalogue»); the server stores any string. */
const ICON_NAMES = new Set<string>([...(ICONS as any).tabs.flatMap((t: any) => t.names), ...((ICONS as any).offPicker ?? [])]);
/** UI-API §4 «Icons by meaning». */
const ICONS_BY_MEANING: [string, string[]][] = [
  ["people, clients, contacts, staff", ["users", "user", "user-circle", "address-book", "identification-card", "handshake"]],
  ["vehicles, transport, delivery", ["car", "truck", "bus", "airplane", "gas-pump"]],
  ["work, service, repair, tasks", ["wrench", "gear", "clipboard-text", "list-checks", "kanban", "note-pencil"]],
  ["money, payments, invoices", ["money", "wallet", "credit-card", "receipt", "coins", "currency-rub", "bank", "calculator"]],
  ["goods, stock, purchases, suppliers", ["package", "shopping-cart", "storefront", "archive-box", "barcode", "tag", "factory"]],
  ["documents, contracts, folders", ["file-text", "files", "folder", "folder-open", "briefcase", "notebook"]],
  ["dictionaries, catalogues", ["book", "books", "list-bullets"]],
  ["schedule, appointments, time", ["calendar", "calendar-check", "clock", "timer"]],
  ["places, branches, objects", ["house", "buildings", "map-pin", "globe"]],
  ["calls, mail, chats, campaigns", ["phone", "envelope", "chat", "megaphone"]],
  ["reports, analytics", ["chart-bar", "chart-pie", "chart-line-up", "trend-up"]],
  ["medicine, education, food, hotel", ["first-aid", "heartbeat", "pill", "graduation-cap", "student", "fork-knife", "bed"]],
  ["IT, equipment, quality, risks", ["desktop", "database", "shield-check", "star", "warning"]],
].map(([m, n]) => [m as string, (n as string[]).map((x) => `phosphor:${x}`)]);

function iconOf(name: string) {
  const n = /:/.test(name) ? name : `phosphor:${name}`;
  if (!ICON_NAMES.has(n)) throw new Error(`«${name}» is not a sidebar icon (the stand would store it and draw a blank) — pick one with menu_icons`);
  return n;
}

const VIEWS = ["list", "kanban", "calendar", "timeline", "map", "grouping"];
const up = (k: string) => k[0].toUpperCase() + k.slice(1);
/** The views of an item as {list: true, kanban: "<field code>", …} — what boPages switches on. */
function viewsOf(p: any, fields: any[] = []) {
  if (!p) return undefined;
  const code = (id: string) => { const f = fields.find((x) => x.fieldId === id); return f ? nameOf(f) : id; };
  return Object.fromEntries(VIEWS.filter((k) => p[`is${up(k)}Enabled`])
    .map((k) => [k, k === "kanban" && p.kanbanFieldId ? code(p.kanbanFieldId) : k === "timeline" && p.timelineFieldId ? code(p.timelineFieldId) : true]));
}

/** views {list?, kanban?: dropdown code | true, calendar?, timeline?: PERIOD code | true, map?} → all twelve boPages keys
 *  (+ kanbanFieldId / timelineFieldId); `base` = the item's current boPages, merged under the given views. */
async function boPagesOf(s: Stand, bo: any, views: any, base?: any) {
  const v: any = { ...(viewsOf(base, bo.formFields) ?? {}), ...(views ?? (base ? {} : { list: true })) };
  if (v.grouping) throw new Error("the grouping view is dead on the server (UI-API §4) — leave it off");
  const notes: string[] = [];
  const pick = (k: string, types: string[]) => {
    if (!v[k]) return null;
    const fields = (bo.formFields ?? []).filter((f: any) => types.includes(f.type));
    if (v[k] === true) {
      if (fields.length !== 1) throw new Error(`views.${k}: pass the field code — ${fields.length ? `several ${types.join(" / ")} fields: ${fields.map(nameOf).join(", ")}` : `the BO has no ${types.join(" / ")} field`}`);
      return fields[0].fieldId;
    }
    const f = fieldBy(bo.formFields ?? [], v[k]);
    if (!types.includes(f.type)) throw new Error(`views.${k}: «${v[k]}» is ${f.type}, the ${k} needs ${types.join(" / ")}`);
    return f.fieldId;
  };
  const pages: any = { kanbanFieldId: pick("kanban", ["DROPDOWN_SINGLE"]), timelineFieldId: pick("timeline", ["PERIOD", "PERIOD_TIME"]) };
  let n = 0;
  for (const k of VIEWS) { pages[`is${up(k)}Enabled`] = !!v[k]; pages[`${k}Index`] = v[k] ? ++n : 0; }
  if (!n) throw new Error("views: switch at least one view on (list, kanban, calendar, timeline, map)");
  if (pages.kanbanFieldId) {
    const t = await s.call("v2/kanban/load-kanban-template", { boId: bo.id, fieldId: pages.kanbanFieldId }).catch(() => null);
    const c = t?.cardTemplate; // {header, content, footer: [] each} when the BO has no card for this dropdown
    const empty = !c || !["header", "content", "footer"].some((k) => c[k]?.length);
    if (empty) notes.push(`kanban «${v.kanban}»: the BO has no card template for this dropdown — the board dies with «cardTemplate is null» once a record exists, until kanban_card_save sets one (UI-API §7)`);
  }
  if (v.calendar && !bo.isCalendarEnabled) notes.push("calendar: the BO's own calendar switch (isCalendarEnabled, §5l) is off — the view stays empty until it is on and a FULL_DATE has needShowToCalendar");
  if (v.map && !bo.isMapEnabled) notes.push("map: the BO's own map switch (isMapEnabled, §5l) is off");
  return { pages, notes };
}
const pagesKey = (p: any) => JSON.stringify(VIEWS.flatMap((k) => [p?.[`is${up(k)}Enabled`] ?? false, p?.[`${k}Index`] ?? 0]).concat(p?.kanbanFieldId ?? null, p?.timelineFieldId ?? null));

const menuRow = (m: any, fields?: any[]) => clean({ id: m.id, code: m.code, type: m.type, name: m.displayName, icon: m.iconName, boId: m.boId,
  parentId: m.parentId, order: m.orderIndex, depth: m.depth, views: viewsOf(m.boPages, fields), selectiveRights: m.chosenAccessRight || undefined,
  filter: m.bracketFilterId ? true : undefined, count: m.needCountMenuItem || undefined, hiddenInMobApp: m.needHideInMobApp || undefined,
  removed: m.isRemoved || undefined });

/** menuRow of each item, a kanban / timeline field shown by its code. */
async function menuRows(s: Stand, items: any[]) {
  const fields = new Map<string, any[]>();
  for (const m of items) if (m.boId && (m.boPages?.kanbanFieldId || m.boPages?.timelineFieldId) && !fields.has(m.boId))
    fields.set(m.boId, (await loadBo(s, m.boId).catch(() => ({}))).formFields ?? []);
  return items.map((m) => menuRow(m, fields.get(m.boId)));
}

/** Dropdown values of an item's filter that are none of the condition's options — an option id of another company after a
 *  cross-company import (IMPORTS §8 «Moving a system to another company»): the item lists nothing. */
async function staleFilterValues(s: Stand, m: any): Promise<string[]> {
  const f = await s.call("v2/menu-item/load-bracket-filter", { menuItemId: m.id }).catch(() => null), out: string[] = [];
  const walk = (bs: any[]) => { for (const b of bs ?? []) {
    for (const d of b?.dynamicFilters ?? [])
      if (["DROPDOWN_SINGLE", "RADIO_BUTTON_GROUP"].includes(d?.type) && d?.value && d?.options?.length && !d.options.some((o: any) => o?.id === d.value))
        out.push(`menu item «${m.displayName ?? m.name}»: filter «${d.label ?? d.fieldId}» = ${d.value}, none of its options (${d.options.map((o: any) => o?.label).join(", ")}) — it lists nothing; set it to the option with the source's label (filter_save)`);
    walk(b?.brackets);
  } };
  walk(f?.brackets);
  return out;
}

/** An item and everything under it. */
const menuBranch = (tree: any[], id: string): any[] => [tree.find((m) => m.id === id), ...tree.filter((m) => m.parentId === id).flatMap((c) => menuBranch(tree, c.id))].filter(Boolean);

// a filter: a condition {field, eq? | currentUser?, not?} | {native: "CREATED_BY", currentUser: true}, or a group {all | any: […], not?}
const id8 = () => newId().slice(0, 8);
const isGroup = (n: any) => Array.isArray(n?.all) || Array.isArray(n?.any);

/** A filter spec → the root bracket of `brackets` (UI-API §4 «Record filters»: AND inside a bracket, a bracket's own filters
 *  are ignored when it has sub-brackets, siblings joined by the EARLIER sibling's connectionType). */
async function bracketsOf(s: Stand, bo: any, spec: any) {
  const notes: string[] = [], fields = valueFields(bo);
  let person: { boId: string; fields: any[] } | undefined;
  const personInfo = async () => {
    if (person) return person;
    const boId = await s.call("v2/business-objects/load-bo-id-by-kind", { kind: "PERSON" });
    const pf = ((await loadBo(s, boId)).formFields ?? []).filter((f: any) => /^(Фамилия|Имя)$/i.test(f.label ?? "") || /^(surname|last_?name|name|first_?name)$/i.test(f.code ?? ""));
    if (!pf.length) notes.push("the Person BO has no Фамилия / Имя field: businessFields left empty [U]");
    // the UI sends field refs, not ids (toBusinessFieldRef): bare ids answer 400 «Failed to read request»
    return (person = { boId, fields: pf.map((f: any, i: number) => ({ fieldId: f.fieldId, orderIndex: i, label: f.label, toShow: true, type: f.type })) });
  };
  const cond = async (c: any) => {
    if (c.native) {
      if (!c.currentUser) throw new Error(`a system-field condition takes {native: "CREATED_BY", currentUser: true} only — got ${JSON.stringify(c)}`);
      return { native: { type: c.native, isCurrentUser: true } };
    }
    if (!c.field) throw new Error(`a condition needs field (or native): ${JSON.stringify(c)}`);
    const f = fieldBy(fields, c.field);
    const item: any = { id: id8(), fieldId: f.fieldId, label: f.label, type: f.type, value: null, options: [], businessFields: [], businessObjectId: null,
      chipsMode: false, numberTo: 0, numberFrom: 0, selectedBois: [], boiIds: [], isCurrentUser: false, isEmptyValue: false, fromFields: [] };
    if (c.empty) throw new Error("an «empty» condition is not offered: the bracket table ignores isEmptyValue (every record matches, any field type)");
    if (c.currentUser) {
      const p = await personInfo();
      if (f.type === "CO") {
        // a composite matches the viewer only through its Person source; its own id as businessObjectId is ignored (all records)
        const co = await loadBo(s, f.refBoId);
        if (!valueFields(co).some((a: any) => (a.boFieldIds ?? []).some((b: any) => b.boId === p.boId)))
          throw new Error(`currentUser on the composite «${nameOf(f)}» needs «Пользователи» among the sources of «${co.name}»`);
      } else if (f.type !== "BO" || f.refBoId !== p.boId) throw new Error(`currentUser needs a user field (BO → Person, or a composite over Person), «${nameOf(f)}» is ${f.type}${f.refBoId ? ` → ${f.refBoId}` : ""}`);
      Object.assign(item, { businessObjectId: p.boId, businessFields: p.fields, isCurrentUser: true });
    } else if (c.eq === undefined) throw new Error(`condition on «${nameOf(f)}»: pass eq, currentUser or empty`);
    else if (f.type === "DROPDOWN_SINGLE" || f.type === "RADIO_BUTTON_GROUP") {
      if (f.optionSource === "FROM_BO") Object.assign(item, { value: String(c.eq), businessObjectId: f.refBoId }); // the dictionary record's code
      else {
        const w = String(c.eq).trim().toLowerCase(), opts: any[] = f.options ?? [];
        const o = opts.find((x) => x.id === c.eq || x.code?.toLowerCase() === w) ?? opts.find((x) => String(x.label).toLowerCase() === w);
        if (!o) throw new Error(`«${c.eq}» is not an option of «${nameOf(f)}»: ${opts.map((x) => x.label + (x.code ? ` (${x.code})` : "")).join(", ")}`);
        item.value = o.id;
      }
    } else if (f.type === "CHECKBOX") item.value = String(c.eq === true || /^(true|да|yes|1)$/i.test(String(c.eq)));
    else if (["INPUT_TEXT", "TEXTAREA"].includes(f.type)) item.value = String(c.eq);
    else {
      item.value = Array.isArray(c.eq) ? undefined : String(c.eq);
      if (Array.isArray(c.eq)) item.boiIds = c.eq;
      notes.push(`«${nameOf(f)}» (${f.type}): the value shape of this type in a filter is not checked on a stand [U] — compare the count with filter_try before saving`);
    }
    return { dynamic: item };
  };
  const plain = (n: any) => !isGroup(n) && !n.not;
  const build = async (n: any, parentId: string, tree: string[]): Promise<any> => {
    const b: any = { id: id8(), parentId, parentTreeIds: tree, connectionType: "AND", notType: n.not ? "NOT" : "DEFAULT", dynamicFilters: [], nativeFilters: [], brackets: [] };
    const kids: any[] = isGroup(n) ? n.all ?? n.any : [n];
    if (!kids.length) throw new Error("an empty all / any group");
    if (!isGroup(n) || (kids.every(plain) && (n.all || kids.length === 1))) {
      for (const k of kids) { const c = await cond(k); if (c.dynamic) b.dynamicFilters.push(c.dynamic); else b.nativeFilters.push(c.native); }
    } else {
      for (const k of kids) {
        const sub = await build(k, b.id, [...tree, b.id]);
        sub.connectionType = n.any ? "OR" : "AND";
        b.brackets.push(sub);
      }
    }
    return b;
  };
  if (!spec || typeof spec !== "object") throw new Error("pass `filter`: {field, eq} | {all: […]} | {any: […]}");
  return { root: await build(spec, "", []), notes };
}

/** The registry of a BO under brackets: the count and the first rows (records_find's shape). */
async function bracketTable(s: Stand, boId: string, brackets: any[], limit = 5) {
  const t = await esRetry(s).call(BOI_ + "load-bo-instance-bracket-table", {}, { boId, dynamicFilters: [], nativeFilters: [], search: "",
    paging: { offset: 0, limit }, ordering: { archetype: "NATIVE", fieldId: "CREATED_AT", state: "DESC" }, state: "ALL", brackets });
  const heads: any[] = t?.heads ?? [];
  return { total: t?.totalHits, records: (t?.records ?? []).map((r: any) => ({ id: r.instanceId,
    values: Object.fromEntries((r.values ?? []).map((v: any) => [v.fieldCode || heads.find((h) => h.fieldId === v.fieldId)?.name || v.fieldId,
      v.displayValue === undefined || v.displayValue === v.value ? v.value : v.displayValue])) })) };
}

const tools: Tool[] = [
  // 1. connection
  { name: "stand_list", offline: true, description: "Every stand account this server keeps — all equal, none is the default — each asked live: name, stand host, login, alive (the session works) or the error, who it logs in as (fio, email) and which company (tenant) it selects (companyCode, companyId, personId, the company's Person BO id personBoId). Start here; several accounts and the user has not said which → ask them, then pass `stand` on every call. Never shows a token.",
    props: { stand: { type: "string", description: "Only the accounts of this name or stand host." },
      login: { type: "string", description: "Only the accounts with this login." },
      functions: { type: "boolean", description: "Also list each user's functionCodes (long)." } },
    run: async (a) => {
      const all = accounts(), listedOnes = a.stand || a.login ? matchAccounts(all, a.stand, a.login) : all;
      const rows = await Promise.all(listedOnes.map(async (c) => {
        const base = { name: c.name ?? null, stand: hostKey(c.origin), login: c.login, via: c.file ? "token file" : "MYBPM_TOKEN",
          passwordRemembered: !!c.meta.remember };
        const r = await checkAccount(c, true);
        if (!r.alive) return { ...base, alive: false, error: r.error, fio: c.meta.fio ?? null, companyCode: c.meta.companyCode ?? null,
          fix: `the session expired or the stand is unreachable — ${reloginHow(c)}` };
        const me = (r as any).me, s = standOf(c);
        const personBoId = await s.call("v2/business-objects/load-bo-id-by-kind", { kind: "PERSON" }).catch(() => null);
        return { ...base, alive: true, ...(r.relogged ? { relogged: true } : {}), fio: me.fio, email: me.email, companyCode: me.companyCode, companyId: me.companyId, personId: me.personId,
          personBoId, language: me.language, ...(a.functions ? { functionCodes: me.functionCodes } : {}) };
      }));
      return { accounts: rows,
        manage: rows.length ? "adding, renaming, a re-login after an expired session — stand_accounts (a page in the user's browser; a local " +
          "stand — also stand_account_save); stand_remove removes one. A remembered password (passwordRemembered) renews an expired session by itself"
          : NO_ACCOUNTS };
    } },
  { name: "stand_accounts", offline: true, description: "The accounts page — a local page of this server where the user adds a stand account (stand host, login, password, an optional name, «Запомнить пароль» — on by default: kept in the OS secret store, an expired session then logs in again by itself), edits one (rename, another login, log in again when the session expired), or removes one. The password goes from that page straight to the stand: never ask for it in the chat (a local stand — localhost — may also go through stand_account_save). Returns the page URL: give it to the user as a link and wait for them. It opens their browser only with open:true — pass it only when the user asked you to open the page or to add / re-log an account, never just because a question found no account, and stand_list shows the result. `stand` / `login` / `name` prefill the add form.",
    props: { stand: { type: "string", description: "A stand host to prefill." }, login: { type: "string", description: "A login to prefill." },
      name: { type: "string", description: "A name to prefill, e.g. «Тестовый core2»." },
      open: { type: "boolean", description: "true = also open the page in the user's browser; only when the user asked for it. Default false: the URL only." } },
    run: async (a) => {
      const url = await accountsPage();
      const pre = new URLSearchParams(Object.entries({ stand: a.stand, login: a.login, name: a.name }).filter(([, v]) => v) as [string, string][]);
      const link = url + (pre.toString() ? `#add&${pre}` : "");
      return { url: link, opened: a.open === true ? openBrowser(link) : false,
        tell: "Give the user the url as a link (opened:true = it is already open in their browser). They log in there; the password never comes to the chat. When they say it is done, call stand_list." };
    } },
  { name: "stand_remove", offline: true, write: true, description: "Remove a stand account from this computer: ends its session on the stand (logout), deletes the saved token and the remembered password. Ask the user first.",
    props: { stand: { type: "string", description: "The account: its name or the stand host (stand_list)." },
      login: { type: "string", description: "Login on that stand, when it has several accounts." } },
    required: ["stand"],
    run: async (a) => removeAccount(pickStand(a.stand, a.login)) },
  { name: "stand_account_save", offline: true, write: true, description: "Add, edit or log in again an account of a LOCAL stand (host localhost / 127.x / [::1]) without the accounts page — the password is an argument here, so any other host is refused: send the user to stand_accounts. A new account or a re-login needs `password`; a rename or `remember:false` alone does not. `was` = the account to change (its name or host, + `login` of it when the host has several — as `stand` elsewhere). `remember` (default true) keeps the password in the OS secret store, so an expired session logs in again by itself. Ask the user before adding, changing or removing an account unless they let you manage local accounts.",
    props: { stand: { type: "string", description: "The local stand: localhost:8091, http://127.0.0.1:8080 … (a bare host means http:// here — write https:// for a local stand with TLS)." },
      login: { type: "string", description: "Login on that stand." },
      password: { type: "string", description: "The password: needed for a new account and to log in again." },
      name: { type: "string", description: "An optional account name." },
      remember: { type: "boolean", description: "Keep the password in the OS secret store (default true); false forgets a kept one." },
      was: { type: "string", description: "Changing an existing account: its name or host." },
      wasLogin: { type: "string", description: "The login of the account in `was`, when that host has several." } },
    required: ["stand", "login"],
    run: async (a) => {
      // a host without a scheme is http here: a local stand rarely has TLS
      const o = /^https?:\/\//.test(a.stand.trim()) ? origin(a.stand) : origin(`http://${a.stand.trim()}`);
      if (!isLocal(o)) throw new Error(`stand_account_save takes local stands only (localhost) — ${hostKey(o)} goes through stand_accounts: give the user its link`);
      const was = a.was ? pickStand(a.was, a.wasLogin) : undefined;
      if (was && !isLocal(was.origin)) throw new Error(`${label(was)} is not a local stand — local stands only; use stand_accounts`);
      // no `name` keeps the account's name (the page always sends its field)
      const same = was ?? accounts().find((c) => c.key === `${hostDir(o)}/${String(a.login).trim()}`);
      return saveAccount({ was: was?.key, stand: o, login: a.login, password: a.password, name: a.name ?? same?.name, remember: a.remember });
    } },

  // 2. reading the structure
  { name: "bo_groups", description: "Every BO group of the company with the BOs in it (id, name, boCategory), empty groups included (load-business-object-groups). Group codes are what an archive's BoGroupStructDto matches.",
    run: async (a) => {
      const s = stand(a);
      return (await boGroups(s)).map((g: any) => ({ id: g.id, code: g.code, name: g.name, kind: g.kind, orderIndex: g.orderIndex,
        bos: (g.records ?? []).map((b: any) => ({ id: b.id, name: b.name, boCategory: b.boCategory })) }));
    } },
  { name: "bo_find", description: "Find a BO: by `code` (exact, load-bo-id-by-code — also the existence check after a delete or rollback) or by a piece of its `name` (case-insensitive, over every group).",
    props: { code: { type: "string" }, name: { type: "string" } },
    run: async (a) => {
      const s = stand(a);
      if (a.code) {
        let id: string;
        try { id = await s.call("v2/business-objects/load-bo-id-by-code", { boCode: a.code }); }
        catch (e: any) { if (/No bo with code/.test(e.message)) return { exists: false, code: a.code }; throw e; }
        const bo = await s.call("v2/business-objects/load-business-object-by-id", { businessObjectId: id });
        return { exists: true, id, code: bo?.code, name: bo?.name, boCategory: bo?.boCategory };
      }
      if (!a.name) throw new Error("pass `code` or `name`");
      const q = String(a.name).toLowerCase(), hits: any[] = [];
      for (const g of await boGroups(s))
        for (const b of g.records ?? [])
          if (String(b.name).toLowerCase().includes(q)) hits.push({ id: b.id, name: b.name, boCategory: b.boCategory, group: g.name });
      return hits;
    } },
  { name: "bo_read", description: "One BO's structure as a compact summary: header (id, code, name, category, kind, card tabs) and one row per field — fieldId, code, label, type (field type, widget or native), tabId, grid x/y/cols/rows, refBoId, requiredByDefault, readonlyByDefault, registry column. `raw: true` returns the whole DTO of load-business-object-by-id instead (isRequired, isReadonly there are the same defaults). " + defaultsNote("flag"),
    props: { boId: { type: "string" }, code: { type: "string" }, raw: { type: "boolean" } },
    run: async (a) => {
      const s = stand(a);
      const bo = await s.call("v2/business-objects/load-business-object-by-id", { businessObjectId: await boById(s, a) });
      if (a.raw) return bo;
      return clean({ id: bo.id, code: bo.code, name: bo.name, boCategory: bo.boCategory, kind: bo.kind, isDictionary: bo.isDictionary,
        hasScript: bo.hasScript, boTabs: bo.boTabs, fields: await Promise.all((bo.formFields ?? []).map(async (f: any) => ({
          fieldId: f.fieldId, code: f.widgetType && f.code == null ? await widgetCode(s, bo.id, f) : f.code, label: f.label, type: fieldType(f), archetype: f.boFieldArchetype,
          tabId: f.tabId, grid: f.gridPosition && [f.gridPosition.x, f.gridPosition.y, f.gridPosition.cols, f.gridPosition.rows].join("/"),
          refBoId: f.refBoId, ...flagsByDefault(f), column: f.tableColToShow ? f.tableColOrderIndex ?? true : undefined }))) });
    } },
  { name: "persons_find", description: "Users of the company by a piece of name or e-mail (v2/org-unit/load-filtered-persons-v2; the stand's search does not match e-mails, so a filter with «@» reads the whole list and matches the e-mail here): id, name, email, groups. The id is what a Person field or a rights subject takes.",
    props: { filter: { type: "string" }, limit: { type: "number" } }, required: ["filter"],
    run: async (a) => {
      const s = stand(a);
      const mail = String(a.filter).includes("@"), lc = String(a.filter).toLowerCase();
      const groups = (await s.call("v2/org-unit/load-filtered-persons-v2", { filter: mail ? "" : a.filter, chosenPersonIds: [] }, { limit: mail ? 1000 : a.limit ?? 20, offset: 0 })) ?? [];
      return groups.flatMap((g: any) => g.persons ?? []).filter((p: any) => !mail || p.email?.toLowerCase().includes(lc)).slice(0, a.limit ?? 20)
        .map((p: any) => ({ id: p.id, name: p.name, email: p.email, groups: p.parentGroupNames || undefined }));
    } },

  // 3. the archive
  { name: "archive_put", offline: true, description: "Build a .mybpm.zip on THIS machine from the JSONL lines of 0000001.mybpm (MYBPM-IMPORTS.md 0.11) — the way to hand an archive over when your own code runs elsewhere (claude.ai / Claude Desktop chat) and cannot reach the stand. Send the lines in parts of up to ~100 KB: part 1 starts the archive, each next part appends, `last: true` checks every line is JSON, writes metadata.mybpm and zips. Then archive_lint / import_analyze with the same `name`.",
    props: { name: { type: "string", description: "Archive name, e.g. `crm` → crm.mybpm.zip" }, part: { type: "number", description: "1, 2, 3 …" },
      lines: { type: "string", description: "JSONL: one DTO per line, in archive order" }, last: { type: "boolean" } },
    required: ["name", "part", "lines"],
    run: async (a) => {
      const name = safeName(a.name), dir = join(CACHE, "archives", name), jsonl = join(dir, `${name}.jsonl`);
      mkdirSync(dir, { recursive: true });
      const chunk = String(a.lines).replace(/\r/g, "").replace(/\n*$/, "\n");
      if (a.part === 1) writeFileSync(jsonl, chunk);
      else if (!existsSync(jsonl)) throw new Error("part 1 never arrived — start again with part 1");
      else appendFileSync(jsonl, chunk);
      const lines = readFileSync(jsonl, "utf8").split("\n").filter((l) => l.trim());
      if (!a.last) return { name, part: a.part, linesSoFar: lines.length };
      const objects = lines.map((l, i) => { try { return JSON.parse(l); } catch (e: any) { throw new Error(`line ${i + 1} is not JSON: ${e.message}`); } });
      const file = writeArchive(join(dir, `${name}.mybpm.zip`), objects);
      return { ...summarize(file), lint: lint(file).out };
    } },
  { name: "archive_lint", offline: true, description: "Run the form lint of MYBPM-IMPORTS.md 0.10 (the skill's lint-archive.js) on an archive and summarise what it holds. Every line other than `form lint: OK` and REMINDER is a defect to fix before importing.",
    props: { path: { type: "string" }, name: { type: "string" }, source: { type: "string", description: "On an amendment: path of the export this archive amends (0.7 case 1) — lines on what it carries unchanged become one REMINDER" } },
    run: async (a) => { const f = archivePath(a); const l = lint(f, a.source && archivePath({ path: a.source })); return { ...summarize(f), lintOk: l.ok, lint: l.out }; } },
  { name: "import_analyze", description: "Upload an archive and run the stand's analysis (R3 steps 1-4) — the dry run: NOTHING is written, the import stays ANALYZED. Lints first and stops on a defect unless `skipLint`. Returns importId, status, analysis errors, conflicts, one row per BO, the archive's record lines (Person / PersonGroup / dictionary rows) with their apply mode — «Только создание» CREATE_ONLY leaves an existing or conflict-mapped record as it is, «Обновить поля» UPSERT overwrites it (R3 step 4) — and what the apply would do without a word (UI-API §5): `rights` {<BO code>: {by: line (AccessStructDto) | package (rights only; it reaches every right its holders have in the company), takes: who LOSES what, adds, nothing: rows that do nothing, wiped: closed tabs and system fields the apply opens to everyone, menu:<code> items it opens or takes viewers from — import_apply puts them back}}; `untouchedFields` {<BO code>: [fields the archive lacks]} — they stay unless import_apply gets deleteFields; `fieldTabs` — fields whose tab the stand lacks, NOT imported unless import_apply gets fieldTabs; notes. Show the user every `takes` row. Next: import_apply (writes) or import_cancel. Several analysed imports may wait side by side; each one applies on its own.",
    props: { path: { type: "string", description: "A .mybpm.zip on this machine" }, name: { type: "string", description: "An archive built with archive_put" },
      source: { type: "string", description: "On an amendment: path of the export this archive amends (0.7 case 1) — lines on what it carries unchanged become one REMINDER" }, skipLint: { type: "boolean" } },
    run: async (a) => {
      const file = archivePath(a);
      if (!a.skipLint) { const l = lint(file, a.source && archivePath({ path: a.source })); if (!l.ok) return { stopped: "the form lint flags defects — fix the archive (or pass skipLint)", lint: l.out }; }
      const r = await analyzeFile(stand(a), file);
      return { ...r, next: analyzedNext(r) };
    } },
  { name: "import_report", description: "Re-read an import: status, errors, conflicts, BOs and, while it is ANALYZED, `rights` / `untouchedFields` / `fieldTabs` as import_analyze gives them; with `recordId` (a bos[].importRecordId) the raw per-BO pre-apply diff (load-import-bo-record).",
    props: { importId: { type: "string" }, recordId: { type: "string" } }, required: ["importId"],
    run: async (a) => {
      const s = stand(a);
      if (a.recordId) return s.call("import-structure/load-import-bo-record", { importId: a.importId, recordId: a.recordId });
      return { ...(await importReport(s, a.importId)), log: await logRow(s, a.importId) };
    } },
  { name: "import_apply", write: true, description: "APPLY an analysed import — the one call that writes the structure to the stand (R3 steps 5-7). Ask the user first and give them the description. Conflicts (§5 «Conflicts»: a group or user the archive names in its rights that the stand does not know) must each be mapped onto an EXISTING unit first — `resolve` {conflictId: unit id or its shown text} from the candidates import_analyze listed; the import never creates a unit; the chosen unit is left as it is while its record line keeps the default mode «Только создание» (an «Обновить поля» line overwrites it with the source record — a user's e-mail, the login, included), so ask the user which unit. Any conflict left open refuses. So does an import that takes rights away (`rights.*.takes` of import_analyze) while `rightsMode` is not given: the refusal lists who loses what — show it to the user and ask, never choose the mode yourself. The closed rules the stand opens to everyone on the way (`wiped`: tabs, system fields, a menu item whose line is not `chosenAccessRight: true`) are written back after the apply → `rulesPutBack`; for some seconds they are open. A menu item keeps its former viewers beside the archive's. `opened` = what is open to everyone in the end: what UPSERT left so, and in every mode a BO, tab, field or menu item whose lock came without a closed rule (an export without «Права доступа», a new folder) — show it to the user, rights_save closes it. Waits for the apply process, then reads the import log back (status APPLIED, canRollback); `notImported` = fields left out because the stand lacks their tab.",
    props: { importId: { type: "string" }, description: { type: "string", description: "What and why — required by the stand" },
      resolve: { type: "object", description: "{conflictId: unit id | shown text of a candidate}" },
      rightsMode: { description: "What to do with the rights, one value for all or {\"<code of import_analyze.rights>\": mode}: UPSERT = exactly as in the archive, takes rights away (a closed tab the archive has no rule for and a menu item whose line is not `chosenAccessRight: true` then stay open to everyone → `opened`; the former viewers a menu item lost → `rights.menu:<code>.takes`); CREATE_ONLY = only add; IGNORE = none of it. The last two exist for a package of rights only: an ordinary rights line is applied as written, so name everyone who must keep the right in it, or drop the line." },
      deleteFields: { type: "object", description: "{\"<BO code>\": [field code]} — delete these fields of `untouchedFields` with the import; all others stay. The records keep the values, a rollback brings the field back, but not a menu item whose kanban is by it. A TAB_GROUP only together with the fields of its tabs." },
      fieldTabs: { type: "object", description: "{\"<BO code>.<field code>\": \"SKIP\" | \"CREATE\" | \"<tab group code>/<tab code>\"} for the rows of `fieldTabs`: SKIP (default) = the field is not imported, CREATE = the archive's tab is made at the bottom of the form, a tab of the row = the field goes there." } }, required: ["importId", "description"],
    run: async (a) => ({ ...(await applyImport(stand(a), a.importId, { description: a.description, resolve: a.resolve, rightsMode: a.rightsMode, deleteFields: a.deleteFields, fieldTabs: a.fieldTabs })),
      next: "verify with bo_find / bo_read; then notifications_read + notifications_clear" }) },
  { name: "import_cancel", write: true, description: "Drop an analysed (not applied) import: cancel-import, status CANCELED; `remove: true` also deletes its log row (also of a CANCELED or failed import). Refuses an APPLIED import: the stand ignores the cancel, and removing its row strands it — it can no longer be rolled back (UI-API §5); undo it with import_rollback.",
    props: { importId: { type: "string" }, remove: { type: "boolean" } }, required: ["importId"],
    run: async (a) => {
      const s = stand(a);
      const status = (await s.call("import-structure/load-import-data", { importId: a.importId }))?.status;
      if (status === "APPLIED") throw new Error("the import is APPLIED — cancel does nothing to it and remove would strand it (no rollback any more); undo it with import_rollback");
      // the stand takes cancel-import only from an import still waiting for the apply, on any other status it is a no-op
      const cancelled = status === "ANALYZED" || status === "UPLOADED";
      if (cancelled) await s.call("import-structure/cancel-import", { importId: a.importId });
      if (a.remove) await s.call("import-structure/remove-import", { importId: a.importId });
      return { importId: a.importId, status, cancelled, removed: !!a.remove };
    } },
  { name: "import_rollback", write: true, description: "Undo an APPLIED import. Without `confirm` it only returns the preview (what would be deleted / restored, canRollback). With `confirm: true` — after the user agreed — it rolls back. Only the import with canRollback:true can be undone; read MYBPM-UI-API.md §5 «Rollback trap» before undoing anything but a single import. It can DELETE living users, groups and departments (`deletesUnits`: their line in the archive had no source ACCESS_RIGHTS) and then refuses without `deleteUnits: true`. The stand opens the closed tabs and system fields of a BO whose BO line it undoes, and from every other right it restores (a menu item; the BO's own actions and fields under a rights line) it drops the units without a unit line in the archive: both are written back as they stood just before the rollback → `rulesPutBack`. What it does not give back: the `takes` rows marked so by import_apply, and `notUndone` — the rules of tabs and system fields that the import's rights line set: they stay as they are now, the stand no longer knows the former ones; tell the user, rights_save what must change; units that may have come with the import through a mapped conflict; a tab, a system field or a folder that is open to everyone under its lock, the mark of a rule an import lost; and the TAB_GROUP that fieldTabs CREATE made: it stays on the form.",
    props: { importId: { type: "string" }, confirm: { type: "boolean" }, deleteUnits: { type: "boolean", description: "true = go on although the rollback deletes the users / groups / departments the preview names; only after the user agreed to lose them" } }, required: ["importId"],
    run: async (a) => rollbackImport(stand(a), a.importId, { confirm: a.confirm, deleteUnits: a.deleteUnits }) },
  { name: "import_log", description: "The import log (newest first: fileName, description, imported_at, status, canRollback) and whether an import is open. The reliable way to learn what happened to an import whose call was cut off.",
    props: { limit: { type: "number" } },
    run: async (a) => {
      const s = stand(a);
      return { open: await s.call("import-structure/load-import-state"),
        log: await s.call("import-structure/load-import-file-records", {}, { paging: { offset: 0, limit: a.limit ?? 10 } }) };
    } },

  // 4. export
  { name: "structure_export", description: "Export BOs' structure to a .mybpm.zip on this machine (R4a / R8): puts exactly these BOs into the server-side export basket, exports, then puts the user's own basket back. Returns the file path and a summary (DTO tally, BOs), not the JSON — read the file if you need it. Menu items / report groups / global methods / settings already selected in the user's other baskets come along and are reported (alsoInBaskets). `warnings` = processes whose figures are not in the file.",
    props: { boIds: { type: "array", items: { type: "string" } }, codes: { type: "array", items: { type: "string" } },
      rights: { type: "boolean", description: "Include AccessStructDto" }, scripts: { type: "boolean", description: "Include scripts" },
      out: { type: "string", description: "Directory for the file (default ~/Downloads, else ~/.cache/mybpm/exports)" } },
    run: async (a) => {
      const s = stand(a);
      const ids: string[] = [...(a.boIds ?? [])];
      for (const code of a.codes ?? []) ids.push(await s.call("v2/business-objects/load-bo-id-by-code", { boCode: code }));
      if (!ids.length) throw new Error("pass `boIds` or `codes`");
      const { data, name, others } = await exportBos(s, ids, a);
      const file = saveFile(a.out, "exports", name, data), warnings = await emptyProcesses(s, ids, file);
      return { ...summarize(file), alsoInBaskets: others, ...(warnings.length ? { warnings } : {}) };
    } },

  // 5. the constructor — a BO without an archive (R1, R2, R2a, §5i, §5j)
  { name: "bo_create", write: true, description: "Create a BO in the constructor, with its fields, in one call (R1 steps 1–8; R2 for a dictionary / panel / process): create-bo in an EXISTING group → rename (gives the code) → 3 s against the rename race (trap 24) → the code you pass → every field generated, laid out and saved in one portion save → field codes, widget urls → the record window → read back → the BO exported and run through the form lint of archive_lint (its layout lines, «layout lint: …» in notes, are defects: fix them with bo_fields_save edit x/y/cols; a «field type: REMINDER …» note is a text field whose name holds a date, a month, a year, a range or a quantity, or a number whose label holds a date, a month or a year — the typed field, or say in the reply why not, IMPORTS 0.5 «Field type by meaning»). Writes immediately and has no undo but bo_delete: ask the user first. Get labels right the first time (a field's server code is fixed at its first save). A composite is co_build.",
    props: { group: { type: "string", description: "The BO group, by id or exact name (bo_groups); it must exist." },
      kind: { type: "string", enum: ["BO", "BO_DICTIONARY", "BO_PANEL", "BO_PROCESS"], description: "Default BO." },
      name: { type: "string" }, description: { type: "string" },
      code: { type: "string", description: "The BO code by the naming convention (0U.5 rule 12: English snake_case). Checked free first; without it the server's transliteration of the name stays." },
      fields: { type: "array", items: FIELD_SPEC, description: "In form order, top to bottom." },
      window: { description: "The record window: omit = sized from the form (h = rows + 5, w 10 or 12); {w, h} = these; false = leave it." } },
    required: ["group", "name"],
    run: async (a) => {
      const s = stand(a), kind = a.kind ?? "BO";
      const g = await groupOf(s, a.group);
      if (a.code && !(await s.call(BO_ + "verify-business-object-code", { businessObjectCode: a.code })))
        throw new Error(`BO code «${a.code}» is empty or taken in this company — pick another (bo_find shows who has it)`);
      const created = await s.call(BO_ + "create-bo", {}, { boGroupId: g.id, boCategory: kind });
      const id = created?.id;
      if (!id) throw new Error(`create-bo answered no id: ${JSON.stringify(created)?.slice(0, 200)}`);
      try {
        await savePortion(s, { businessObject: { id, nameMap: ru(a.name), recordNameMap: ru(a.name), description: a.description ?? "" } });
        await sleep(3000);
        if (a.code) await s.call(BO_ + "save-business-object-code", { businessObjectId: id, businessObjectCode: a.code });
        const done = a.fields?.length ? await addFields(s, id, a.fields, a.window) : { added: [], window: undefined, notes: [] as string[] };
        let bo = await loadBo(s, id);
        if (a.code && bo.code !== a.code) {
          await s.call(BO_ + "save-business-object-code", { businessObjectId: id, businessObjectCode: a.code });
          await sleep(1000); bo = await loadBo(s, id);
          done.notes.push(bo.code === a.code ? `the code was overwritten after the first set (trap 24) — set again: ${a.code}` : `the code is «${bo.code}», not «${a.code}» even after a second set — bo_code_set it`);
        }
        done.notes.push(...await closeSystemTabs(s, id));
        if (a.fields?.length) done.notes.push(...await layoutLint(s, id, bo.code));
        if (!a.code && /_[A-Za-z0-9]{16}$/.test(bo.code ?? "")) done.notes.push(`the code «${bo.code}» carries the rename-race uniquifier (trap 24) — bo_code_set it`);
        return clean({ id, name: bo.name, code: bo.code, boCategory: bo.boCategory, group: g.name,
          url: `${s.c.origin}/business-objects/editing/${id}/object-editing`, window: done.window, notes: done.notes, fields: await fieldRows(s, bo),
          next: "compare fields with what you asked; codes of tabs are not set by this tool (§5k); rights → rights_save" });
      } catch (e: any) {
        throw new Error(`${e.message} — the BO ${id} («${created.name}») EXISTS on the stand: finish it with bo_fields_save, or bo_delete it`);
      }
    } },
  { name: "bo_fields_save", write: true, description: "Change the fields of an existing BO: `add` new ones (laid out below the form, or on tabs — as in bo_create), `edit` existing ones (only the keys you pass are applied: editedFields, trap 53), `delete` by fieldId (an import never deletes a field — this is the way; a script that names the field stops compiling), `columns` = the registry in order. Edits and deletions go in one save, additions in a second, the registry order in a third; after a change of the layout the BO is run through the form lint as in bo_create («layout lint: …» and «field type: …» in notes). `required` and `readonly`: " + defaultsNote("flag") + " Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      add: { type: "array", items: FIELD_SPEC },
      edit: { type: "array", items: { type: "object", required: ["fieldId"], properties: {
        fieldId: { type: "string" }, label: { type: "string", description: "Renames the label; the field code stays (bo_code_set changes it)" },
        required: { type: "boolean" }, unique: { type: "boolean" }, readonly: { type: "boolean" }, column: { type: "boolean", description: "Registry column on / off" },
        x: { type: "number" }, y: { type: "number" }, cols: { type: "number" }, rows: { type: "number" },
        html: { type: "string", description: "STATIC_TEXT: the new HTML" },
        optionCodes: { type: "object", description: "DROPDOWN_SINGLE / RADIO_BUTTON_GROUP: {\"<option label or current code>\": \"new_code\"}" },
        steps: { type: "array", items: {}, description: "PROGRESS_BAR: the whole new step list (string or {label, code}); a step with an old one's code or label keeps its id, new ones get minted ids, an old step left out is deleted (records that hold it keep its code, shown as no step)" },
        set: { type: "object", description: "Any other key of the field DTO (a move to another tab: {\"tabId\": …}; the toolbar of a TEXTAREA: {\"params\": {\"buttonTypes\": …}})" } } } },
      delete: { type: "array", items: { type: "string" }, description: "fieldIds" },
      columns: { type: "array", items: { type: "string" }, description: "The whole registry, in order: field codes, fieldIds or labels (an added field by its label); every other field leaves the registry. Applied after add / edit / delete — the way to put a replacing field into the old one's place (an added column lands last). Without it the columns are only renumbered 0, 1, 2 … when a change left a gap or a repeat" },
      window: { description: "As in bo_create; applies with `add`." } },
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a);
      if (!a.add?.length && !a.edit?.length && !a.delete?.length && !a.columns) throw new Error("pass `add`, `edit`, `delete` or `columns`");
      const notes: string[] = [], sent: any[] = [];
      if (a.edit?.length || a.delete?.length) {
        const bo = await loadBo(s, boId), fields: any[] = bo.formFields ?? [], edits: any[] = sent;
        const drop = new Set<string>(a.delete ?? []);
        for (const id of drop) if (!fields.some((f) => f.fieldId === id)) throw new Error(`no field ${id} on this BO (bo_read lists them)`);
        for (const [i, e] of (a.edit ?? []).entries()) {
          onlyKeys(`edit[${i}]`, e, EDIT_KEYS);
          const f = fields.find((x) => x.fieldId === e.fieldId);
          if (!f) throw new Error(`no field ${e.fieldId} on this BO (bo_read lists them)`);
          if (drop.has(e.fieldId)) throw new Error(`field ${e.fieldId} is both edited and deleted`);
          const edit: any = { fieldId: f.fieldId }, set = (k: string, v: unknown) => { f[k] = v; edit[k] = v; };
          if (e.label !== undefined) { set("label", e.label); set("labelMap", { ...(f.labelMap ?? ru(null)), RUS: e.label }); }
          if (e.required !== undefined) { set("isRequired", e.required); if (e.required) set("isReadonly", false); }
          if (e.unique !== undefined) set("isUnique", e.unique);
          if (e.readonly !== undefined) { set("isReadonly", e.readonly); if (e.readonly) set("isRequired", false); }
          if ((e.required || e.unique) && e.column === undefined && !f.tableColToShow) e.column = true;
          if (e.column !== undefined) {
            set("tableColToShow", e.column);
            if (e.column && !f.tableColToShow) set("tableColOrderIndex", fields.filter((x) => x.tableColToShow && x !== f).length);
          }
          if (["x", "y", "cols", "rows"].some((k) => e[k] !== undefined)) {
            const p = f.gridPosition ?? { x: 0, y: 0, cols: 15, rows: 3 };
            set("gridPosition", { x: e.x ?? p.x, y: e.y ?? p.y, cols: e.cols ?? p.cols, rows: e.rows ?? p.rows }); set("needFreezeWhenScroll", false);
          }
          if (e.html !== undefined) set("staticValueMap", { ...(f.staticValueMap ?? ru(null)), RUS: e.html });
          if (e.optionCodes) {
            const opts: any[] = f.options ?? [];
            for (const k of Object.keys(e.optionCodes)) if (!opts.some((o) => o.label === k || o.code === k))
              throw new Error(`«${k}» is not an option of ${f.label ?? f.fieldId}: ${opts.map((o) => `${o.label} (${o.code})`).join(", ")}`);
            set("options", opts.map((o) => { const c = e.optionCodes[o.label] ?? e.optionCodes[o.code]; return c ? { ...o, code: c } : o; }));
          }
          if (e.steps !== undefined) {
            if (f.type !== "PROGRESS_BAR") throw new Error(`${f.label ?? f.fieldId}: steps belong to a PROGRESS_BAR`);
            const old: any[] = f.progressSteps ?? [], steps = await progressSteps(s, e.steps, old);
            set("progressSteps", steps);
            // the stand only adds and updates the steps sent; a step is removed only by its id here (§5b «Progress steps»)
            const gone = old.map((x) => x.id).filter((id) => id && !steps.some((x) => x.id === id));
            if (gone.length) edit.deletedFieldProgressStepIds = gone;
          }
          for (const [k, v] of Object.entries(e.set ?? {})) set(k, v);
          edits.push(edit);
        }
        bo.formFields = fields.filter((f) => !drop.has(f.fieldId));
        await savePortion(s, { businessObject: bo, editedFields: edits, addedFieldIds: [], deletedFieldIds: [...drop] });
        if (drop.size) notes.push("deleted fields are gone from the form; a script or process that names them must be rewritten (0U.5, §5i)");
      }
      const added = a.add?.length ? await addFields(s, boId, a.add, a.window) : undefined;
      notes.push(...await registryColumns(s, boId, a.columns));
      const bo = await loadBo(s, boId);
      notes.push(...editsKept(sent, bo.formFields ?? []), ...nestedWidths(bo.formFields ?? []));
      const lost = (a.delete ?? []).filter((id: string) => (bo.formFields ?? []).some((f: any) => f.fieldId === id));
      if (lost.length) notes.push(`still on the BO after the delete: ${lost.join(", ")}`);
      for (const e of (a.edit ?? []).filter((x: any) => x.steps)) {
        const got = [...((bo.formFields ?? []).find((f: any) => f.fieldId === e.fieldId)?.progressSteps ?? [])]
          .sort((x: any, y: any) => (x.orderIndex ?? 0) - (y.orderIndex ?? 0)).map((x: any) => x.label);
        const want = e.steps.map((o: Opt) => (typeof o === "string" ? o : o.label));
        if (got.join("\u0001") !== want.join("\u0001")) notes.push(`steps of ${e.fieldId} read back as ${got.join(", ") || "none"}, not ${want.join(", ")}`);
      }
      if (a.add?.length || a.edit?.some((e: any) => ["x", "y", "cols", "rows"].some((k) => e[k] !== undefined) || e.set?.gridPosition || e.set?.tabId) || a.delete?.length)
        notes.push(...await layoutLint(s, boId, bo.code));
      return clean({ boId, code: bo.code, added: added?.added, window: added?.window, notes: [...notes, ...(added?.notes ?? [])], fields: await fieldRows(s, bo) });
    } },
  { name: "bo_code_set", write: true, description: "Set the code of a BO, or of one of its fields / widgets (`fieldId`), to the naming convention (0U.5 rules 4 + 12) — for codes NOTHING uses yet: the direct setters skip the usage analysis, so scripts, processes, kanban templates and menu items that name the old code are not migrated (§5j, trap 60). A code already in use → change it in the constructor's code dialog instead. A BO code is checked free first. Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO's CURRENT code, instead of boId" },
      fieldId: { type: "string", description: "A field or widget of that BO; omit = the BO itself" }, newCode: { type: "string" } },
    required: ["newCode"],
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), newCode = String(a.newCode).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(newCode)) throw new Error("newCode: Latin letters, digits and `_`, not starting with a digit (0U.5 rule 12)");
      const bo = await loadBo(s, boId);
      if (!a.fieldId) {
        if (bo.code === newCode) return { boId, code: newCode, unchanged: true };
        if (!(await s.call(BO_ + "verify-business-object-code", { businessObjectCode: newCode }))) throw new Error(`BO code «${newCode}» is taken in this company`);
        await s.call(BO_ + "save-business-object-code", { businessObjectId: boId, businessObjectCode: newCode });
        return { boId, was: bo.code, code: (await loadBo(s, boId)).code };
      }
      const f = (bo.formFields ?? []).find((x: any) => x.fieldId === a.fieldId);
      if (!f) throw new Error(`no field ${a.fieldId} on this BO (bo_read lists them)`);
      if (f.nativeFieldType || NATIVES.includes(f.type)) throw new Error("a system field has no code of its own");
      if ((bo.formFields ?? []).some((x: any) => x !== f && x.code === newCode)) throw new Error(`another field of this BO already has the code «${newCode}»`);
      const w = WIDGET_CODE[f.widgetType ?? f.type];
      if (w) {
        const was = await widgetCode(s, boId, f);
        await s.call(`v2/${w[0]}/${w[1]}`, { boId, [w[2]]: f.fieldId, code: newCode });
        return { boId, fieldId: a.fieldId, was, code: await widgetCode(s, boId, f, newCode) };
      }
      await s.call(BO_ + "save-business-field-code", { businessObjectId: boId, businessFieldId: f.fieldId, businessFieldCode: newCode });
      const back = ((await loadBo(s, boId)).formFields ?? []).find((x: any) => x.fieldId === a.fieldId);
      return { boId, fieldId: a.fieldId, was: f.code, code: back?.code };
    } },
  { name: "bo_delete", write: true, description: "Delete a BO (constructor ⋮ → «Удалить»). Without `confirm` only the preview: the BO and what uses it (v2/delete-script-usage/analyze-bo). With `confirm: true` — after the user agreed — delete-business-object, then the code check. The delete is SOFT: the id keeps the BO with all its fields, and an archive with the same oldId revives it with the old fields — a new attempt needs new ids (§5 «A deleted BO comes back», MYBPM-IMPORTS.md 0.7). What the preview lists goes for good, a revive does not bring it back: the menu items that open the BO, the BO fields of other BOs that point at it, its links in composites (§5b «Delete a BO»). Its script module survives (trap 25). Alive process runs block the delete (trap 107): `runs.own` = this process's own runs, ended first with `endRuns: true` (terminate into an Exit); `runs.readers` = runs of other processes whose scripts use the BO — change or end those first, or pass `readersOk: true` when the user accepts that they fail.",
    props: { boId: { type: "string" }, code: { type: "string" }, confirm: { type: "boolean" },
      endRuns: { type: "boolean", description: "A process BO: end its alive runs (terminate into an Exit) before the delete — after the user agreed" },
      readersOk: { type: "boolean", description: "Delete although alive runs of other processes use the BO (they fail at their next step)" } },
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), bo = await loadBo(s, boId);
      const head = { boId, code: bo.code, name: bo.name, boCategory: bo.boCategory, fields: (bo.formFields ?? []).length };
      const usage = await boUsage(s, boId);
      const own = bo.boCategory === "BO_PROCESS" ? await liveRuns(s, boId) : [];
      const readers = Array.isArray(usage.scripts) ? await readerRuns(s, boId, usage.scripts) : undefined;
      const runs = clean({ own: own.map(runBrief), readers, readersNotChecked: readers ? undefined : "the script usage was not read" });
      if (!a.confirm) return { ...head, usage, ...(Object.keys(runs).length ? { runs } : {}),
        next: `show the user what goes${own.length ? "; bo_delete confirm:true endRuns:true ends the runs first" : ""}; bo_delete confirm:true deletes` };
      if (own.length && !a.endRuns)
        throw new Error(`${own.length} run(s) of this process are alive (${own.map((r) => r.boiId).join(", ")}): deleted, their timers keep firing against a missing BO and no tool reaches them (trap 107) — nothing was deleted; with the user's OK, bo_delete confirm:true endRuns:true ends them first`);
      if ((readers === undefined || readers.length) && !a.readersOk)
        throw new Error(`${readers ? `alive runs of processes whose scripts use this BO: ${readers.map((p) => `«${p.process}» ${p.runs.length}`).join(", ")}` : "the script usage was not read, so alive runs of processes that use this BO are not known"} — they fail at their next step once it is gone (trap 107); nothing was deleted: change or end them, or pass readersOk:true after the user agreed`);
      for (const r of own) await endRun(s, r);
      await s.call(BO_ + "delete-business-object", { businessObjectId: boId });
      let gone = false;
      try { await s.call(BO_ + "load-bo-id-by-code", { boCode: bo.code }); } catch (e: any) { gone = /No bo with code/.test(e.message); }
      return clean({ ...head, deleted: gone, ended: own.map((r) => r.boiId), ...(gone ? {} : { warning: "the code still resolves — read bo_find before going on" }) });
    } },
  { name: "co_build", write: true, description: "Build a composite object (BO_COMPOSITE) in the constructor — its draft cycle of R2a / §5e: create-bo → rename → code → ONE draft: sources added, each attribute created with its first link and extended with the rest (2+ links = «составной атрибут»), renamed / recoded → apply-and-remove-draft; on any failure the draft is removed. The draft cycle sets no registry column, and a registry with none answers AccessDenied to everyone (trap 48): `columns` sets them, otherwise a composite left with no column gets its first attribute as one. Read back through a draft of its own, removed too. `coId` extends an existing composite instead of creating one. Ask the user first.",
    props: { group: { type: "string", description: "The BO group by id or name (new composite)" }, name: { type: "string" }, description: { type: "string" },
      code: { type: "string", description: "The composite's code (0U.5 rule 12); its auto-name code stays otherwise — the code never follows the name here" },
      coId: { type: "string", description: "An existing composite to add sources / attributes to" },
      sources: { type: "array", items: { type: "string" }, description: "Source BOs by id or exact name; those named in links are added by themselves" },
      attrs: { type: "array", items: { type: "object", required: ["links"], properties: {
        label: { type: "string", description: "Default = the first source field's label" }, code: { type: "string", description: "Default = the first source field's code" },
        links: { type: "array", items: { type: "object", required: ["bo", "field"], properties: {
          bo: { type: "string", description: "Source BO id or exact name" }, field: { type: "string", description: "Source field label or fieldId" } } } } } } },
      columns: { type: "array", items: { type: "string" }, description: "The whole registry in order: attribute codes, labels or coFieldIds (as bo_fields_save columns). Default: unchanged, or the first attribute when the composite has no column" } },
    run: async (a) => {
      const s = stand(a);
      if (!a.coId && (!a.group || !a.name)) throw new Error("pass `group` + `name` for a new composite, or `coId`");
      const index = new Map<string, string>(); // name → id, read once when a name is used
      const boIdOf = async (ref: string) => {
        if (ID16.test(ref)) return ref;
        if (!index.size) for (const g of await boGroups(s))
          for (const b of g.records ?? [])
            index.set(b.name, index.has(b.name) ? "" : b.id);
        const id = index.get(ref);
        if (id === undefined) throw new Error(`no BO named «${ref}» (bo_find)`);
        if (!id) throw new Error(`several BOs are named «${ref}» — pass its id`);
        return id;
      };
      // every source resolves before create-bo: a bad name must not leave an empty composite behind
      const srcIds: string[] = [];
      for (const r of [...(a.sources ?? []), ...(a.attrs ?? []).flatMap((x: any) => x.links.map((l: any) => l.bo))]) {
        const id = await boIdOf(r);
        if (!srcIds.includes(id)) srcIds.push(id);
      }
      let coId = a.coId, created = false;
      if (!coId) {
        const g = await groupOf(s, a.group);
        if (a.code && !(await s.call(BO_ + "verify-business-object-code", { businessObjectCode: a.code }))) throw new Error(`code «${a.code}» is empty or taken`);
        coId = (await s.call(BO_ + "create-bo", {}, { boGroupId: g.id, boCategory: "BO_COMPOSITE" }))?.id;
        if (!coId) throw new Error("create-bo answered no id");
        created = true;
        await savePortion(s, { businessObject: { id: coId, nameMap: ru(a.name), recordNameMap: ru(a.name), description: a.description ?? "" } });
        if (a.code) await s.call(BO_ + "save-business-object-code", { businessObjectId: coId, businessObjectCode: a.code });
      }
      const exists = created ? ` — the composite ${coId} EXISTS on the stand (empty): rerun with coId, or bo_delete it` : "";
      const draftId = await s.call("v2/co/generate-draft", { coId });
      const attrsOut: any[] = [];
      try {
        const have = new Set(((await s.call("v2/co/load-bo-records-for-co", { coId, draftId })) ?? []).map((b: any) => b.id ?? b.boId));
        const fieldsOf = new Map<string, any[]>();
        for (const id of srcIds) {
          if (!have.has(id)) await s.call("v2/co/add-bo-to-co", { coId, draftId, boId: id });
          fieldsOf.set(id, (await s.call("v2/co/load-bo-fields-for-co", { boId: id })) ?? []);
        }
        const link = async (l: { bo: string; field: string }) => {
          const boId = await boIdOf(l.bo), list = fieldsOf.get(boId)!;
          const f = list.find((x) => (x.fieldId ?? x.id) === l.field) ?? list.find((x) => (x.label ?? x.name) === l.field);
          if (!f) throw new Error(`«${l.field}» is not a field of ${l.bo}: ${list.map((x) => x.label ?? x.name).filter(Boolean).join(", ")}`);
          return { boId, fieldId: f.fieldId ?? f.id };
        };
        for (const at of a.attrs ?? []) {
          // the reply lists the attributes it made (§5e)
          const fresh = (await s.call("v2/co/add-co-field-to-simple", { coId, draftId }, [await link(at.links[0])])) ?? [];
          if (!Array.isArray(fresh) || fresh.length !== 1) throw new Error(`add-co-field-to-simple made ${fresh.length} attributes, expected 1 (the source field may be linked already)`);
          const coFieldId = fresh[0].coFieldId;
          if (at.links.length > 1) await s.call("v2/co/add-co-field-to-composite", { coId, draftId, coFieldId }, await Promise.all(at.links.slice(1).map(link)));
          if (at.label) await s.call("v2/co/change-co-field-label", { coId, draftId, coFieldId, label: at.label });
          if (at.code) await s.call("v2/co/change-co-field-code", { coId, draftId, coFieldId, code: at.code });
          attrsOut.push({ coFieldId, links: at.links.length });
        }
        await s.call("v2/co/apply-and-remove-draft", { draftId });
      } catch (e: any) {
        await s.call("v2/co/remove-draft", { draftId }).catch(() => {});
        throw new Error(`${e.message} — the draft was removed, nothing of this call was committed${exists}`);
      }
      const notes = await coColumns(s, coId, a.columns, attrsOut[0]?.coFieldId);
      const bo = await loadBo(s, coId), check = await s.call("v2/co/generate-draft", { coId });
      try {
        const row = (f: any) => ({ coFieldId: f.coFieldId, label: f.label, code: f.code, links: (f.links ?? []).length });
        return { coId, name: bo.name, code: bo.code, url: `${s.c.origin}/business-objects/editing/${coId}/composite-editing`,
          sources: ((await s.call("v2/co/load-bo-records-for-co", { coId, draftId: check })) ?? []).map((b: any) => b.name ?? b.id),
          simple: ((await s.call("v2/co/load-co-fields-simple", { coId, draftId: check })) ?? []).map(row),
          composite: ((await s.call("v2/co/load-co-fields-composite", { coId, draftId: check })) ?? []).map(row), added: attrsOut,
          columns: (bo.formFields ?? []).filter((f: any) => f.tableColToShow).sort((x: any, y: any) => (x.tableColOrderIndex ?? 0) - (y.tableColOrderIndex ?? 0)).map(nameOf),
          ...(notes.length ? { notes } : {}) };
      } finally { await s.call("v2/co/remove-draft", { draftId: check }).catch(() => {}); }
    } },

  // 6. records (§6a, §6b)
  { name: "records_find", description: "Records of a BO from its registry (load-bo-instance-bracket-table, explicit CREATED_AT DESC ordering, §7): id, state and the REGISTRY COLUMNS only (trap 47 — record_read gives every field). `search` = the registry's full-text box; `where` = {field code / label: value} matched exactly (value or shown text, case-insensitive) over up to 2000 records — the way to find a record by its code. A registry with no columns answers AccessDenied (trap 48). A panel (BO_PANEL) has no registry: record_read with id = the user's personId (stand_list).",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" }, search: { type: "string" },
      where: { type: "object", description: "{fieldCodeOrLabel: value}, all must match; the fields must be registry columns" },
      state: { type: "string", enum: ["ALL", "ARCHIVED", "REMOVED", "DEV"], description: "Default ALL (the working records)" },
      limit: { type: "number", description: "Default 20, at most 200" }, offset: { type: "number" } },
    run: async (a) => {
      const s = esRetry(stand(a)), boId = await boById(s, a);
      const page = (offset: number, limit: number) => s.call(BOI_ + "load-bo-instance-bracket-table", {}, { boId, dynamicFilters: [], nativeFilters: [],
        search: a.search ?? "", paging: { offset, limit }, ordering: { archetype: "NATIVE", fieldId: "CREATED_AT", state: "DESC" }, state: a.state ?? "ALL", brackets: [] });
      const limit = Math.min(200, a.limit ?? 20);
      const row = (heads: any[], r: any) => ({ id: r.instanceId, ...(r.state && r.state !== "ALL" ? { state: r.state } : {}),
        values: Object.fromEntries((r.values ?? []).map((v: any) => [v.fieldCode || heads.find((h) => h.fieldId === v.fieldId)?.name || v.fieldId,
          v.displayValue === undefined || v.displayValue === v.value ? v.value : v.displayValue])) });
      if (!a.where) {
        const t = await page(a.offset ?? 0, limit);
        return { columns: (t?.heads ?? []).map((h: any) => h.name), total: t?.totalHits, hasNext: t?.hasNext, records: (t?.records ?? []).map((r: any) => row(t.heads ?? [], r)) };
      }
      const want = Object.entries(a.where as Record<string, unknown>).map(([k, v]) => [k, String(v).trim().toLowerCase()] as const);
      const hits: any[] = [];
      let scanned = 0, total: number | undefined, columns: string[] = [];
      for (let offset = 0; offset < 2000 && hits.length < limit; offset += 100) {
        const t = await page(offset, 100), heads: any[] = t?.heads ?? [];
        total = t?.totalHits; columns = heads.map((h) => h.name);
        for (const [k] of want) if (!heads.some((h) => h.name === k) && !(t?.records ?? []).some((r: any) => r.values?.some((v: any) => v.fieldCode === k)) && (t?.records ?? []).length)
          throw new Error(`«${k}» is not a registry column of this BO (trap 47): ${columns.join(", ")} — match on a column, or turn it on with bo_fields_save edit column:true`);
        for (const r of t?.records ?? []) {
          const ok = want.every(([k, w]) => (r.values ?? []).some((v: any) => (v.fieldCode === k || heads.find((h) => h.fieldId === v.fieldId)?.name === k)
            && [v.value, v.displayValue].some((x) => String(x ?? "").trim().toLowerCase() === w)));
          if (ok) hits.push(row(heads, r));
        }
        scanned += (t?.records ?? []).length;
        if (!t?.hasNext) break;
      }
      return { columns, total, scanned, records: hits.slice(0, limit) };
    } },
  { name: "record_read", description: "One record, every field: values keyed by field code (label when it has none) — the raw stored value, or {value, display} when the shown text differs (a dropdown's option code / label, a reference's id / name). Reads each tab of the form too. A panel's (BO_PANEL) record is per user: its id is the user's personId (stand_list). BO / CO fields, on a tab too, come from a bare draft (§6a, no hook runs) dropped right after: their stored id arrays.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" }, id: { type: "string", description: "The record id (records_find)" } },
    required: ["id"],
    run: async (a) => {
      const s = esRetry(stand(a)), boId = await boById(s, a), bo = await loadBo(s, boId);
      const r = await recordValues(s, bo, a.id);
      return { boId, id: a.id, state: r.state, values: r.values };
    } },
  { name: "record_save", write: true, description: "Create a record (no `id`) or change one (`id`), values by field code / fieldId / label in PLAIN form — the tool converts each to what the type stores (§6b table): text and numbers as is, CHECKBOX true/false, DATE… an ISO date, PERIOD {start, end} or its text «01.10.2026 – 30.11.2026», DROPDOWN / RADIO the option label or code (a dictionary dropdown: the dictionary record's CODE), BO a record id or an array of them, CO \"<source BO id>-<record id>\" items, *_LANG a string (→ RUS) or {RUS, KAZ, ENG}, CHECKLIST [{label, checked}], FILE_UPLOAD file ids; null clears. scripts:true (default) = the FORM cycle — the BO's hooks run as in the UI dialog, saved only when the answer carries CLOSE_DIALOG_SAVE, else nothing is kept and the field errors come back; scripts:false = the draft cycle (§6a): no hook, no field rules (textCase, maxLength), no counter number, no DROPDOWN_SINGLE. A kanban card move = a save of its status field. Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" }, id: { type: "string", description: "The record to change; omit = a new one" },
      values: { type: "object", description: "{fieldCodeOrLabel: plain value}" },
      scripts: { type: "boolean", description: "Default true: run the BO's hooks (form cycle). false: store without hooks or rules (draft cycle)" },
      dev: { type: "boolean", description: "A TEST record (boiState DEV, the BO's TEST script version); new records only. Its scripts see only TEST records in link fields (MYBPM-IMPORTS.md 0S.7) — a note says so when you set one" } },
    required: ["values"],
    run: async (a) => {
      const s = esRetry(stand(a)), boId = await boById(s, a), bo = await loadBo(s, boId), fields = valueFields(bo);
      const vals = Object.entries(a.values ?? {}).map(([k, v]) => { const f = fieldBy(fields, k); return { f, fieldId: f.fieldId, value: toStored(f, v) }; });
      if (!vals.length) throw new Error("pass `values`");
      const scripts = a.scripts !== false;
      // a test record's scripts see only test records in their link fields: a probe on links to ordinary records reads empty
      const links = vals.filter((v) => (v.f.type === "BO" || v.f.type === "CO") && v.value && v.value !== "[]");
      const devNote = a.dev && scripts && links.length ? `a script on this TEST record sees only TEST records in ${links.map((v) => nameOf(v.f)).join(", ")} — links to ordinary records read empty there (MYBPM-IMPORTS.md 0S.7); probe such a script on an ordinary record with the work version` : undefined;
      if (!scripts) {
        const dd = vals.filter((v) => v.f.type === "DROPDOWN_SINGLE");
        if (dd.length) throw new Error(`the draft cycle does not store a DROPDOWN_SINGLE (§6a): ${dd.map((v) => nameOf(v.f)).join(", ")} — use scripts:true`);
        const draftId = await s.call(BOI_ + "create-draft", {}, {});
        const boiId = a.id ?? (await s.call(BOI_ + "v2/create-boi", { draftId, boId }, {}));
        await s.call(BOI_ + "v2/save-boi-value", {}, { draftId, boId, boInstanceId: boiId, newIsDev: !!a.dev, setNewIsDev: !!a.dev && !a.id,
          values: vals.map((v) => ({ fieldId: v.fieldId, value: v.value, saveType: null })) });
        await applyDraft(s, BOI_ + "apply-and-remove-draft", { draftId, boProcessId: null, isAutoSave: false });
        return { boId, id: boiId, created: !a.id, saved: true, cycle: "draft (no scripts)", record: (await recordValues(s, bo, boiId)).values };
      }
      let draftId: string, boiId: string;
      if (a.id) { boiId = a.id; draftId = await s.call("v2/instance-form-create-draft/create-draft", { boId, boiId, draftId: null }, {}); }
      else ({ draftId, boiId } = await s.call("v2/instance-form-create-draft/create-draft-with-boi", { boId, boiState: a.dev ? "DEV" : "ALL", isReadMode: false }, {}));
      const answers: any[] = [];
      let out: ReturnType<typeof formOutcome>;
      try {
        for (const v of vals) answers.push(await s.call("v2/instance-field-form/save-field-value", {}, { draftId, boId, boInstanceId: boiId, values: [{ fieldId: v.fieldId, value: v.value }] }));
        const applied = await applyDraft(s, "v2/instance-form/validate-apply-remove-draft", { draftId });
        if (applied?.appliedEarlier) // the answer was lost to ES, the draft is gone: the record is what the stand kept
          return { boId, id: boiId, created: !a.id, saved: true, cycle: "form (scripts ran)", note: "the apply answer was lost to an ES error (trap 73) — the values below are what the stand stored",
            record: (await recordValues(s, bo, boiId)).values };
        answers.push(applied);
        out = formOutcome(answers, fields);
      } catch (e: any) {
        if (!ES_ERR.test(e.message)) out = { saved: false, errors: [{ field: null, error: e.message }], notifications: [] };
        else { // ES kept breaking past the wait: whether the record was stored is unknown — nothing is deleted
          await s.call("v2/instance-form/remove-draft", { draftId }, {}).catch(() => {});
          return { boId, id: boiId, saved: "unknown", cycle: "form (scripts ran)", error: e.message,
            next: `the stand kept answering «Data too large» (trap 73); in a minute record_read id ${boiId} — values there = stored, an error = nothing was kept${a.id ? "" : "; a stored but unwanted record goes with record_delete"}` };
        }
      }
      if (!out.saved) {
        // nothing kept: a new record is deleted with its draft first (what the UI sends), an existing one only closed
        if (!a.id) await s.call(BOI_ + "v2/delete-boi", { draftId, boiId }, {}).catch(() => {});
        await s.call("v2/instance-form/remove-draft", { draftId }, {}).catch(() => {});
        return clean({ boId, id: a.id, saved: false, cycle: "form (scripts ran)", errors: out.errors, notifications: out.notifications, note: devNote,
          why: out.errors.length ? "a field error vetoed the save (a script or a rule) — nothing was stored"
            : out.notifications.some((n: any) => /^script_/.test(n.text ?? "")) ? "a hook script failed (text = which hook) — nothing was stored; scripts_read shows whether it translates (an emptied body fails: write entry → exit)"
            : "no CLOSE_DIALOG_SAVE — e.g. an empty required field; nothing was stored" });
      }
      return clean({ boId, id: boiId, created: !a.id, saved: true, cycle: "form (scripts ran)", notifications: out.notifications, note: devNote, record: (await recordValues(s, bo, boiId)).values });
    } },
  { name: "record_delete", write: true, description: "Delete records of a BO (delete-bo-instance, ids in the PARAMS — trap 46). Without `confirm` only the preview: each record's values. With `confirm: true` — after the user agreed — deletes, then re-reads. The delete is SOFT: the record goes to state REMOVED, references to it stay stored and show it struck through or hidden (§5h «Reference fields»). A process record's run goes no further once it is REMOVED — its Timer fires and stays WAITING, nothing runs on (trap 107); a Timer not yet fired still counts as alive for a later bo_delete of the process BO.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" }, ids: { type: "array", items: { type: "string" } }, confirm: { type: "boolean" } },
    required: ["ids"],
    run: async (a) => {
      const s = esRetry(stand(a)), boId = await boById(s, a), bo = await loadBo(s, boId), ids: string[] = a.ids ?? [];
      if (!ids.length) throw new Error("pass `ids`");
      const before = await Promise.all(ids.map(async (id) => ({ id, ...(await recordValues(s, bo, id)) })));
      if (!a.confirm) return clean({ boId, bo: bo.name, records: before, next: "show the user what goes; record_delete confirm:true deletes" });
      const answer = await s.call(BOI_ + "delete-bo-instance", { businessObjectId: boId, boInstanceIds: ids }, {});
      const after = await Promise.all(ids.map(async (id) => ({ id, state: (await recordValues(s, bo, id).catch(() => ({ state: "gone" }))).state })));
      const left = after.filter((r) => r.state !== "REMOVED" && r.state !== "gone");
      return clean({ boId, answer, deleted: after, ...(left.length ? { warning: `still not REMOVED: ${left.map((r) => r.id).join(", ")}` } : {}) });
    } },

  // 7. records through xlsx (R7, §6; MYBPM-IMPORTS.md Part III)
  { name: "xlsx_template", description: "The stand's own xlsx template of a BO's registry (download-template): saved on this machine, plus what each column is — caption, sub-header of a nested block, field code and type — and the BO's key field (unique / «ID»; none → an import only creates). Columns follow the BO, so take a fresh one after every structure change. To import, xlsx_import `rows` builds the file for you.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      fields: { type: "array", items: { type: "string" }, description: "Field codes / labels, in column order; default every value field" },
      out: { type: "string", description: "Directory for the file (default ~/Downloads, else ~/.cache/mybpm/xlsx)" } },
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), bo = await loadBo(s, boId), all = xlsxFields(bo);
      const fields = a.fields?.length ? a.fields.map((k: string) => fieldBy(all, k)) : all;
      const tpl = await template(s, boId, fields), sheet = readSheet(tpl.data);
      return { file: saveFile(a.out, "xlsx", tpl.name, tpl.data), headerRows: sheet.head,
        columns: fieldColumns(bo, sheet.columns).map((c) => clean({ column: c.column, caption: c.caption, sub: c.sub || undefined, sub2: c.sub2 || undefined, field: c.field && nameOf(c.field), type: c.field?.type })),
        key: keysOf(bo).map(nameOf), ...(keysOf(bo).length ? {} : { warning: "no unique field (nor an own «ID»): every imported row CREATES a record" }) };
    } },
  { name: "xlsx_import", write: true, description: "Import records from an xlsx in two phases, as the registry's «Импорт из Excel» (R7 steps 3–5). Phase 1 — `path` (an xlsx on this machine) or `rows` ([{fieldCodeOrLabel: plain value}], the file is built on a fresh template and saved): upload → the stand's act: rows new / updated / failing with each failing row's reason (counts are ROWS — a TABLE block repeats its record), plus warnings (no key field → every row creates; blank cells clear fields; a TABLE block only adds links). NOTHING is written in phase 1. Phase 2 — `importId` + `confirm: true` after the user agreed: apply (failing rows are skipped); `importId` + `cancel: true` drops the act. `rows` values: text / numbers, CHECKBOX true/false, DATE an ISO date (written literally, dd.mm.yyyy), PERIOD {start, end} or its text (any dash — the cell gets the separator of its type), a dropdown's label or code (a dictionary dropdown: its record's code, id or label — the cell gets the label, the only thing the import matches), a BO field the target's key (its unique field, a user's Email) or {\"<sub-header or target field>\": value} (a key the template hides gets its sub-column), an array of them for a TABLE; a CO field the key of the one source whose attribute is bound to a unique field, or {\"Наименование БО\": source name, \"<attribute>\": value} — the block then holds only those attributes, every one must be bound in each source the rows use (else the stand rejects the whole file), and a row with no key attribute stores no link (MYBPM-IMPORTS.md 0X.4 rule 13). An xlsx import runs NONE of the BO's scripts (trap 51) — record_save does.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      path: { type: "string", description: "An xlsx on this machine (a filled template or an export)" },
      rows: { type: "array", items: { type: "object" }, description: "Records as {fieldCodeOrLabel: plain value}; the file is built for you" },
      importId: { type: "string", description: "Phase 2: the act of phase 1" }, confirm: { type: "boolean" }, cancel: { type: "boolean" },
      out: { type: "string", description: "Directory for the built file (default ~/Downloads, else ~/.cache/mybpm/xlsx)" } },
    run: async (a) => {
      const s = stand(a);
      if (a.importId) {
        const importId = a.importId;
        if (a.cancel) { await s.call(XF_ + "cancel-imported", { importId }); return { importId, canceled: true }; }
        if (!a.confirm) return { ...(await actReport(s, importId, actHead.get(importId) ?? 1)), next: "confirm:true applies, cancel:true drops it" };
        await s.call(XF_ + "apply-imported", { importId });
        for (const t0 = Date.now(); (await s.call(XF_ + "watch-import-finished", { importId })) !== true; await sleep(2000))
          if (Date.now() - t0 > 600000) throw new Error(`the apply of ${importId} did not finish in 10 min — xlsx_export / records_find shows what is in`);
        const act = await s.call(XF_ + "load-import-file", { actId: importId });
        await s.call(XF_ + "imported-ok", { importId }).catch(() => {});
        return clean({ importId, applied: true, rows: act?.total, newRows: act?.newRecords, updatedRows: act?.updatedRecords, skippedRows: act?.errorRecords,
          next: "verify: xlsx_export (or records_find / record_read) and compare with what was meant (R7 step 7)" });
      }
      const boId = await boById(s, a), bo = await loadBo(s, boId), warnings: string[] = [];
      const warn = (w: string) => { if (!warnings.includes(w)) warnings.push(w); };
      let data: Uint8Array, name: string, file: string, head: number;
      if (a.rows?.length) {
        const b = await buildRows(s, bo, a.rows, warn);
        ({ data, name, head } = b);
        file = saveFile(a.out, "xlsx", name.replace(/^Шаблон\s*/, "").replace(/(\.xlsx)?$/i, " import.xlsx"), data);
      } else if (a.path) {
        file = resolve(a.path.replace(/^~(?=\/|$)/, homedir()));
        if (!existsSync(file)) throw new Error(`${file}: no such file`);
        data = new Uint8Array(readFileSync(file)); name = basename(file);
        const sheet = readSheet(data), cols = fieldColumns(bo, sheet.columns);
        head = sheet.head;
        const odd = cols.filter((c) => c.caption && !c.field && c.caption !== ID_COLUMN).map((c) => c.caption);
        if (odd.length) warn(`captions that name no field of «${bo.name}» (the stand rejects the file): ${[...new Set(odd)].join(", ")}`);
        if (!keysOf(bo).some((f: any) => cols.some((c) => c.field === f))) warn("no key column (unique field / «ID»): every row CREATES a record");
      } else throw new Error("pass `path` or `rows` (phase 1), or `importId` with confirm / cancel (phase 2)");
      const actId: string = await s.upload(XF_ + "import-from-file", data, name, { businessObjectId: boId });
      actHead.set(actId, head);
      for (const t0 = Date.now(); ; await sleep(1000)) {
        let r: any;
        try { r = await s.call(XF_ + "is-import-file-finished", { actId }); }
        catch (e: any) { r = { message: e.message }; }
        if (r === true) break;
        if (r !== false) { // a header error comes back here instead of a boolean (R7 step 4)
          await s.call(XF_ + "cancel-imported", { importId: actId }).catch(() => {});
          return clean({ importId: actId, file, fileError: r?.message ?? JSON.stringify(r), warnings,
            next: "the file was rejected as a whole — fix what fileError names: the header (captions, sub-headers, freeze) or a composite sub-column not bound in a row's source (MYBPM-IMPORTS.md 19.3); upload again" });
        }
        if (Date.now() - t0 > 120000) throw new Error(`the act of ${actId} is not ready after 2 min — xlsx_import importId:${actId} re-reads it`);
      }
      return { ...(await actReport(s, actId, head)), file, warnings,
        next: "NOTHING is written yet: show the user the counts, failing rows and warnings; xlsx_import importId + confirm:true applies (failing rows are skipped), cancel:true drops it" };
    } },
  { name: "xlsx_export", description: "Export records to an xlsx (the registry's «Экспорт в .xlsx», R7 step 6): saved on this machine and read back as records — values keyed by field code: the cell text (dropdown label, Да/Нет, dd.mm.yyyy), a block (BO or CO) as {sub-header: text}, a TABLE block as a list of them (its repeated rows folded by the record id column). The export ignores paging: every record of the filter goes into the file, `limit` only cuts what is returned here.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      fields: { type: "array", items: { type: "string" }, description: "Field codes / labels, in column order; default every value field (an empty list on the stand would blank the blocks)" },
      ids: { type: "array", items: { type: "string" }, description: "Only these records" }, search: { type: "string", description: "The registry's full-text box" },
      state: { type: "string", enum: ["ALL", "ARCHIVED", "REMOVED", "DEV"], description: "Default ALL" },
      limit: { type: "number", description: "Records returned here (default 50); the file holds all" },
      out: { type: "string", description: "Directory for the file (default ~/Downloads, else ~/.cache/mybpm/xlsx)" } },
    run: async (a) => {
      const s = esRetry(stand(a)), boId = await boById(s, a), bo = await loadBo(s, boId), all = xlsxFields(bo);
      const fields = a.fields?.length ? a.fields.map((k: string) => fieldBy(all, k)) : all;
      const body = { boId, dynamicFilters: [], nativeFilters: [], brackets: [], search: a.search ?? "", paging: { offset: 0, limit: 50 },
        ordering: { fieldId: "", state: "UNSET", archetype: null }, state: a.state ?? "ALL", boInstanceIds: a.ids ?? [], boFieldIds: fields.map((f: any) => f.fieldId), needBoiId: true };
      let exportId: string, noIds = false;
      try { exportId = await s.call(XF_ + "export-bracket-bo", {}, body); }
      catch (e: any) {
        if (ES_ERR.test(e.message)) throw e;
        exportId = await s.call(XF_ + "export-bracket-bo", {}, { ...body, needBoiId: false }); noIds = true;
      } // the id column is for administrators
      for (const t0 = Date.now(); (await s.call(XF_ + "is-bo-export-file-ready", { exportId })) !== true; await sleep(1000))
        if (Date.now() - t0 > 300000) throw new Error(`the export ${exportId} is not ready after 5 min`);
      const { data, name } = await s.bytes(XF_ + "load-bo-export-file", { exportId });
      const file = saveFile(a.out, "xlsx", name, data), sheet = readSheet(data), cols = fieldColumns(bo, sheet.columns);
      // the stand writes no cell for a child's composite in a nested block and moves the later cells one column left
      // (MYBPM-IMPORTS.md 19.2): put them back
      const holes = sheet.columns.flatMap((c, i) => (c.sub2 ? [i] : []));
      for (const row of sheet.data) for (const k of holes) if (row.length > k) row.splice(k, 0, "");
      const idCol = cols.findIndex((c) => c.caption === ID_COLUMN);
      const records: { id?: string; values: Record<string, any> }[] = [];
      let prev = "";
      for (const row of sheet.data) {
        if (!row.some((v) => v !== "")) continue;
        // a TABLE block repeats its record on several rows: one record per id, or per run of equal other cells
        const key = idCol >= 0 ? row[idCol] : JSON.stringify(cols.map((c, i) => ((c.field?.type === "BO" || c.field?.type === "CO") && c.field.viewType !== "SINGLE" ? "" : row[i] ?? "")));
        if (key !== prev || !records.length) records.push({ ...(idCol >= 0 ? { id: row[idCol] } : {}), values: {} });
        prev = key;
        const rec = records[records.length - 1];
        for (const f of fields) {
          const fc = cols.flatMap((c, i) => (c.field === f ? [{ ...c, i }] : []));
          if (!fc.length) continue;
          if (f.type !== "BO" && f.type !== "CO") { if (!(nameOf(f) in rec.values) && (row[fc[0].i] ?? "") !== "") rec.values[nameOf(f)] = row[fc[0].i]; continue; }
          const obj = Object.fromEntries(fc.map((c) => [[c.sub || c.caption, c.sub2].filter(Boolean).join(" › "), row[c.i] ?? ""]).filter(([, v]) => v !== ""));
          if (!Object.keys(obj).length) continue;
          if (f.viewType === "SINGLE") { rec.values[nameOf(f)] ??= obj; continue; }
          const list: any[] = (rec.values[nameOf(f)] ??= []);
          if (!list.some((x) => JSON.stringify(x) === JSON.stringify(obj))) list.push(obj);
        }
      }
      const limit = a.limit ?? 50;
      return clean({ file, columns: sheet.columns.map((c) => [c.caption, c.sub, c.sub2].filter(Boolean).join(" › ")), total: records.length,
        records: records.slice(0, limit), cut: records.length > limit ? `${records.length - limit} more in the file` : undefined,
        note: [noIds ? "no «Внутренний айди» column (it is for administrators): records are told apart by their cells" : "",
          holes.length ? "the stand left the nested composite column(s) empty and shifted the later cells left in the FILE — read here back in place; do not re-import that file as it is (MYBPM-IMPORTS.md 19.2)" : ""].filter(Boolean).join("; ") || undefined });
    } },

  // 8. scripts (§5g; the language: MYBPM-IMPORTS.md Part II)
  { name: "scripts_read", description: "A BO's Block IDE scripts (§5g «Reading a BO's scripts headlessly»): its script versions, the wiring of the chosen one — the four hooks (onOpen, afterSave, onClose, onCreate), the field scripts keyed by field CODE, the local methods — and per script {scriptModuleId, scriptId}, whether it translates (check, default true) and with defs:true its def {blocks, expressions}. A blind version (trap 68: empty load-bo-def-list) is flagged. A script that compares with an option constant lacking its optionId (an option code the stand lacked at an import) gets a note. global:true — the company-global methods instead (no BO needed). Process figures' scripts: process_read.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      version: { type: "string", description: "work | test | a version id or number; default the work one, else the test one" },
      defs: { type: "boolean", description: "Also each script's def (long)" }, check: { type: "boolean", description: "Default true: translate-script each one" },
      global: { type: "boolean", description: "The company-global methods" } },
    run: async (a) => {
      const s = stand(a), check = a.check !== false;
      const one = async (scriptModuleId: string, scriptId: string, extra: object) => {
        const def = await s.call(SC_ + "load-script-def", { scriptModuleId, scriptId });
        const empty = emptyOptionCompares(def);
        return clean({ ...extra, scriptModuleId, scriptId,
          ...(check ? { translate: await translate(s, scriptModuleId, scriptId) } : {}),
          ...(empty.length ? { notes: empty.map((c) => `compares with an option constant of ${c} that has no optionId — it translates, yet at run time compares with an empty option (an option code the stand lacks at import, IMPORTS §8 «Moving a system to another company»); set the option`) } : {}),
          ...(a.defs ? { def } : {}) });
      };
      if (a.global) {
        const g = await globalMethods(s);
        return { scriptModuleId: g.scriptModuleId, methods: await Promise.all(g.methods.map((m) => one(g.scriptModuleId, m.scriptId, { method: m.methodName }))) };
      }
      const boId = await boById(s, a), bo = await loadBo(s, boId), v = await scriptVersion(s, boId, a.version);
      const w = (await s.call(SE_ + "load-bo-scripts", { boId, boScriptsId: v.id })) ?? {};
      const byId = new Map<string, any>((bo.formFields ?? []).map((f: any) => [f.fieldId, f]));
      const scripts: Promise<any>[] = [];
      for (const [hook, key] of Object.entries(HOOKS)) if (w[key]) scripts.push(one(v.id, w[key], { hook }));
      for (const [fid, fs] of Object.entries<any>(w.fieldScripts ?? {}))
        if (fs?.afterChangeScriptId) scripts.push(one(v.id, fs.afterChangeScriptId, { field: byId.get(fid) ? nameOf(byId.get(fid)) : fid, fieldId: fid }));
      for (const m of (await s.call(SE_ + "list-local-methods", { boScriptsId: v.id })) ?? []) scripts.push(one(v.id, m.scriptId, { method: m.methodName }));
      return clean({ boId, bo: bo.name, versions: versionRows(v.list, "boScriptModId"), version: { id: v.id, version: v.v.version, work: v.v.isWork, test: v.v.isTest },
        ...(v.blind ? { blind: "load-bo-def-list is still empty after 15 s (trap 68): no field act translates — read again in a minute" } : {}),
        methodsScriptId: w.methodsScriptId, scripts: await Promise.all(scripts),
        runs: "a TEST version runs only on test (DEV) records; ordinary records run the work version (none → nothing runs)" });
    } },
  { name: "script_write", write: true, description: "Write the body of ONE script — a hook, a field script, a local or global method, a process Script / Switch figure — from a def {blocks, expressions} in the editor's shape (`type`, not the archive's `@class`; MYBPM-IMPORTS.md §0S, §12, §12a; the clipboard JSON of §0S.3 is taken too). Before writing, the def is checked against what bricks a module for good (trap 49: enum values off the table, ids not 16 characters, dangling or reused expressions, wrong object shapes, not exactly one hat) — any problem refuses the write. A method keeps its BlockFixMethod hat (scripts_read defs:true shows it). Then ONE apply-update-cmd replaces the whole def, translate-script checks it, and a def that does not translate is replaced by the old one again (keep:true stores it anyway). `warnings` also carries what the script lint of §0S finds in the new def — house style (0S.2a: a path written twice, undecorated names, late header, copied bodies) and runtime traps (0S.5, 0S.7, 0S.9) — each with its section: they never refuse the write; fix them or say why not; lines the script had before are only counted. dryRun:true = only the checks. Ask the user first.",
    props: { scriptModuleId: { type: "string" }, scriptId: { type: "string" },
      boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      hook: { type: "string", enum: Object.keys(HOOKS) }, field: { type: "string", description: "A field script: the field's code / label" },
      method: { type: "string", description: "A local method by name" }, globalMethod: { type: "string", description: "A company-global method by name" },
      figure: { type: "string", description: "A process figure id (Script / Switch)" },
      version: { type: "string", description: "work | test | dev | a version id or number; default test (a BO's scripts), dev (a process)" },
      def: { type: "object", description: "{blocks: {<id>: {type, …}}, expressions: {<id>: {type, …}}}" },
      keep: { type: "boolean" }, dryRun: { type: "boolean" } },
    required: ["def"],
    run: async (a) => {
      const s = stand(a), t = await scriptTarget(s, a);
      return { ...t, ...(await writeScript(s, t.scriptModuleId, t.scriptId, a.def, { keep: a.keep, dryRun: a.dryRun, figure: !!a.figure })) };
    } },
  { name: "scripts_wire", write: true, description: "Wire scripts onto a BO (§5g «Wiring scripts onto a BO headlessly»): hooks (onOpen, afterSave, onClose, onCreate) and field scripts (by field code) get a script id each — an existing one is kept — then save-bo-scripts stores the whole wiring; unwire: a field script leaves the wiring; a hook stays wired (the stand keeps a hook id — the IDE itself keeps all four) and its body is cleared, so it runs nothing. methods create local methods; removeMethods deletes them from this version — a local method belongs to every script version, so it comes back unless allVersions:true (UI-API trap 68a). Default the TEST version: it runs only on test records — script_version work publishes it. global:true → methods / removeMethods act on the company-global methods (no BO). Bodies: script_write. Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      version: { type: "string", description: "work | test | a version id or number; default test" },
      hooks: { type: "array", items: { type: "string", enum: Object.keys(HOOKS) } }, fields: { type: "array", items: { type: "string" }, description: "Field codes / labels that get an «Изменение поля» script" },
      unwire: { type: "array", items: { type: "string" }, description: "Hook names or field codes to unwire" },
      methods: { type: "array", items: { type: "string" }, description: "Method names to create (existing ones are kept)" },
      removeMethods: { type: "array", items: { type: "string" } },
      allVersions: { type: "boolean", description: "removeMethods: delete from every script version (a local method belongs to all of them), the work one included — scripts that call it break" },
      global: { type: "boolean" } },
    run: async (a) => {
      const s = stand(a), notes: string[] = [];
      const methods = async (list: () => Promise<any[]>, create: (n: string) => Promise<any>, drop: (id: string) => Promise<any>,
        holders?: (id: string) => Promise<string[]>) => {
        const have = new Map<string, string>(((await list()) ?? []).map((m: any) => [m.methodName, m.scriptId]));
        for (const n of a.methods ?? []) if (!have.has(n)) have.set(n, (await create(n))?.scriptId);
        const dropped: string[] = [];
        for (const n of a.removeMethods ?? []) { const id = have.get(n); if (!id) notes.push(`no method «${n}»`); else { await drop(id); dropped.push(n); } }
        if (dropped.length) {
          await sleep(3000); // a method other versions still list comes back within ~3 s (trap 68a)
          const now = new Set(((await list()) ?? []).map((m: any) => m.methodName));
          for (const n of dropped) {
            if (!now.has(n)) { have.delete(n); continue; }
            const others = holders ? await holders(have.get(n)!) : [];
            notes.push(`method «${n}» came back: versions ${others.join(", ") || "?"} list it too (a local method belongs to every script version of the BO, trap 68a) — ` +
              `removeMethods with allVersions:true deletes it from all of them, the work one included`);
          }
        }
        return Object.fromEntries(have);
      };
      if (a.global) {
        const g = await globalMethods(s);
        return clean({ scriptModuleId: g.scriptModuleId, methods: await methods(async () => (await globalMethods(s)).methods,
          (methodName) => s.call(SC_ + "create-company-global-method", { methodName }), (scriptId) => s.call(SC_ + "delete-company-global-method", { scriptId })), notes });
      }
      const boId = await boById(s, a), bo = await loadBo(s, boId);
      const v = await scriptVersion(s, boId, a.version ?? "test");
      if (v.blind) throw new Error(`version ${v.v.version}: load-bo-def-list is still empty after 15 s (trap 68) — no field script would translate; try again in a minute`);
      const cur = (await s.call(SE_ + "load-bo-scripts", { boId, boScriptsId: v.id })) ?? {};
      const fs: Record<string, any> = { ...(cur.fieldScripts ?? {}) };
      const hooks = Object.fromEntries(Object.values(HOOKS).map((k) => [k, cur[k] ?? null]));
      const want: [string, (id: string) => void][] = [];
      for (const h of a.hooks ?? []) {
        if (!HOOKS[h]) throw new Error(`hook is one of ${Object.keys(HOOKS).join(", ")}`);
        if (!hooks[HOOKS[h]]) want.push([h, (id) => { hooks[HOOKS[h]] = id; }]);
      }
      for (const c of a.fields ?? []) {
        const f = fieldBy(bo.formFields ?? [], c);
        if (!fs[f.fieldId]?.afterChangeScriptId) want.push([nameOf(f), (id) => { fs[f.fieldId] = { afterChangeScriptId: id }; }]);
      }
      const clear: string[] = [];
      for (const u of a.unwire ?? []) {
        if (HOOKS[u]) { if (hooks[HOOKS[u]]) clear.push(hooks[HOOKS[u]]); } // save-bo-scripts ignores a null / "" hook (§5g)
        else delete fs[fieldBy(bo.formFields ?? [], u).fieldId];
      }
      // an EMPTIED hook body ({blocks:{}}) fails the save (script_after_save_error «Нет точки входа»): hat → exit instead
      for (const scriptId of clear) {
        const hat = newId(), exit = newId();
        await writeScript(s, v.id, scriptId, { blocks: { [hat]: { x: 40, y: 40, downBlockId: exit, type: "BlockFixEntryPoint" },
          [exit]: { exitType: "FROM_METHOD", type: "BlockExit" } }, expressions: {} }, { keep: true });
      }
      if (clear.length) notes.push(`hooks ${(a.unwire ?? []).filter((u: string) => HOOKS[u]).join(", ")}: still wired (the stand keeps hook ids), body = entry → exit — they run nothing`);
      if (want.length) {
        const r = await s.call(SC_ + "load-new-ids", { count: want.length });
        const ids: string[] = Array.isArray(r) ? r : r?.ids ?? r?.list ?? [];
        if (ids.length < want.length) throw new Error(`load-new-ids gave ${JSON.stringify(r)}`);
        want.forEach(([, set], i) => set(ids[i]));
      }
      if (want.length || Object.keys(fs).length !== Object.keys(cur.fieldScripts ?? {}).length)
        await s.call(SE_ + "save-bo-scripts", {}, { id: v.id, boId, ...hooks, fieldScripts: fs,
          methodScriptIds: cur.methodScriptIds ?? [], methodsScriptId: cur.methodsScriptId ?? null });
      // after the save: it replaces methodScriptIds with what it is sent
      // a local method is listed by every script version of the BO and is gone only when each of them drops it (trap 68a)
      const holding = async (scriptId: string) => (await Promise.all(v.list.map(async (x: any) =>
        ((await s.call(SE_ + "list-local-methods", { boScriptsId: x.boScriptModId })) ?? []).some((m: any) => m.scriptId === scriptId) ? x : null))).filter(Boolean);
      const ms = await methods(() => s.call(SE_ + "list-local-methods", { boScriptsId: v.id }),
        (methodName) => s.call(SE_ + "create-local-method", { boScriptsId: v.id, methodName }),
        async (scriptId) => {
          const from = a.allVersions ? await holding(scriptId) : [v.v];
          for (const x of from) await s.call(SE_ + "delete-local-method", { boScriptsId: x.boScriptModId, scriptId });
        },
        async (scriptId) => (await holding(scriptId)).map((x: any) => x.version + (x.isWork ? " (work)" : x.isTest ? " (test)" : "")));
      const w = (await s.call(SE_ + "load-bo-scripts", { boId, boScriptsId: v.id })) ?? {};
      const byId = new Map<string, any>((bo.formFields ?? []).map((f: any) => [f.fieldId, f]));
      return clean({ boId, version: { id: v.id, version: v.v.version, work: v.v.isWork, test: v.v.isTest }, scriptModuleId: v.id,
        hooks: Object.fromEntries(Object.entries(HOOKS).map(([h, k]) => [h, w[k] ?? null]).filter(([, id]) => id)),
        fields: Object.fromEntries(Object.entries<any>(w.fieldScripts ?? {}).map(([fid, x]) => [byId.get(fid) ? nameOf(byId.get(fid)) : fid, x?.afterChangeScriptId])),
        methods: ms, notes, next: "script_write writes each body (a new one is empty and does not translate until then)" });
    } },
  { name: "script_version", write: true, description: "A BO's script versions (§5g): no action → the list; action work (publish: ordinary records run it; the stand then makes a fresh test copy; a refusal comes back as refused, e.g. script_after_save_cause = a hook that does not translate), unset (take the work version out of work — the UI «Убрать из опубликованных»; ordinary records then run no script), test (make it the test version), copy, remove (not the work or test one), comment. version: work | test | id | number (default test; copy / comment / unset default the work one). Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      action: { type: "string", enum: ["work", "unset", "test", "copy", "remove", "comment"] }, version: { type: "string" }, comment: { type: "string" } },
    run: async (a) => { const s = stand(a); return versionAction(s, "script", await boById(s, a), a); } },

  // 9. processes (§5f)
  { name: "process_read", description: "A business process (a BO_PROCESS BO) as it runs (§5f): its versions; the chosen version's figures (type, x/y, a Form's / Timer's field label) and arrows (from, slot, to, slot, name) in walk order from the Enter — a figure no arrow reaches is «не подключена»; validate-def; per Script / Switch figure its exit variants and translate (check, default true), with defs:true its def; the run ways (WHEN it starts) with field codes. To explain a process walk the arrows from the Enter (MYBPM-IMPORTS.md §5c).",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      version: { type: "string", description: "work | test | dev | a version id or number; default the work one, else the test one" },
      defs: { type: "boolean" }, check: { type: "boolean", description: "Default true" } },
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), bo = await loadBo(s, boId), v = await processVersion(s, boId, a.version), id = v.id;
      const def = (await s.call(PE_ + "load-bo-process-def", { boProcessId: id })) ?? {};
      const fields = new Map<string, any>((bo.formFields ?? []).map((f: any) => [f.fieldId, f]));
      const figs = def.figures ?? {}, arrows = Object.entries<any>(def.arrows ?? {});
      const enter = Object.keys(figs).find((k) => figs[k].type === "Enter");
      const order: string[] = enter ? [enter] : [];
      for (let i = 0; i < order.length; i++)
        for (const [, ar] of arrows) if (ar.startFigureId === order[i] && figs[ar.finishFigureId] && !order.includes(ar.finishFigureId)) order.push(ar.finishFigureId);
      const figures = await Promise.all([...order, ...Object.keys(figs).filter((k) => !order.includes(k))].map(async (fid) => {
        const f = figs[fid], scripted = f.type === "Script" || f.type === "Switch";
        return clean({ id: fid, what: figureLabel(f, fields), x: f.x, y: f.y, field: f.fieldId ? (fields.get(f.fieldId) ? nameOf(fields.get(f.fieldId)) : f.fieldId) : undefined,
          slots: f.outSlotsCount ?? f.inSlotsCount, ...(order.includes(fid) ? {} : { reached: "не подключена — no arrow from the Enter leads here" }),
          out: arrows.filter(([, ar]) => ar.startFigureId === fid).map(([aid, ar]) => clean({ arrow: aid, name: ar.name, slot: ar.startSlotName, to: ar.finishFigureId, toSlot: ar.finishSlotName })),
          ...(scripted ? { exits: await s.call(SB_ + "load-exit-variants", { scriptModuleId: id, scriptId: fid }).catch((e: any) => `not read: ${e.message}`) } : {}),
          ...(scripted && a.check !== false ? { translate: await translate(s, id, fid).catch((e: any) => ({ error: e.message })) } : {}),
          ...(scripted && a.defs ? { def: await s.call(SC_ + "load-script-def", { scriptModuleId: id, scriptId: fid }) } : {}) });
      }));
      const validate = ((await s.call(PE_ + "validate-def", { boProcessId: id, boiId: null, testMode: true })) ?? []).map((e: any) => clean({ type: e.type, place: e.place, id: e.id ?? e.figureId ?? e.arrowId, message: e.message }));
      return clean({ boId, bo: bo.name, versions: versionRows(v.list, "boProcessId"), boProcessId: id, version: v.v.version,
        runs: v.v.isWork ? "the work version: ordinary records run it" : v.v.isTest ? "the TEST version: only test (DEV) records run it (process_version work publishes it)" : "neither work nor test: nothing runs it",
        figures, validate: validate.length ? validate : "clean", runWays: await runWays(s, bo, id).then((r) => (r.length ? r : "none — nothing starts this process by itself (process_run_ways adds one)")).catch((e: any) => `not read: ${e.message}`) });
    } },
  { name: "process_edit", write: true, description: "Change a process diagram in ONE apply-update-cmd (§5f — no draft, no СОХРАНИТЬ: it is written at once) whose backward restores the old state: add figures [{key, type, x, y, field (a Form's BO-reference / a Timer's date field: code or label), slots (S2P / P2S branch count, default 2)}] (not an Enter — every process has one), arrows [{key?, from, fromSlot?, to, toSlot?, name?}] (from / to = a new figure's key or an existing figure id; slots default right → left, Enter / Exit main, Switch right / left; S2P out1… / P2S in1… must be named; a Switch's outgoing arrows need names), change [{id, x?, y?, field?, name?, fromSlot?, toSlot?}] (a figure or an arrow), remove [ids] (a figure takes its arrows). Slot names off the §5f table are refused. Every NEW Script gets a minimal body (exit) and every new Switch exits by its first outgoing arrow so none runs «Скрипт не определён»; real bodies: script_write figure:<id>. Then validate-def. Default the dev (editable) version. Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      version: { type: "string", description: "dev (default) | work | test | a version id or number" },
      figures: { type: "array", items: { type: "object", required: ["key", "type", "x", "y"], properties: { key: { type: "string" }, type: { type: "string", enum: FIGURES.filter((f) => f !== "Enter") },
        x: { type: "number" }, y: { type: "number" }, field: { type: "string" }, slots: { type: "number" } } } },
      arrows: { type: "array", items: { type: "object", required: ["from", "to"], properties: { key: { type: "string" }, from: { type: "string" }, fromSlot: { type: "string" },
        to: { type: "string" }, toSlot: { type: "string" }, name: { type: "string" } } } },
      change: { type: "array", items: { type: "object", required: ["id"] } }, remove: { type: "array", items: { type: "string" } } },
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), bo = await loadBo(s, boId), v = await processVersion(s, boId, a.version ?? "dev"), id = v.id;
      const old = (await s.call(PE_ + "load-bo-process-def", { boProcessId: id })) ?? {};
      const figs: Record<string, any> = JSON.parse(JSON.stringify(old.figures ?? {})), arrs: Record<string, any> = JSON.parse(JSON.stringify(old.arrows ?? {}));
      const addF: any[] = a.figures ?? [], addA: any[] = a.arrows ?? [], entries: [string, unknown][] = [], keys: Record<string, string> = {};
      const fieldId = (c: string | undefined) => (c ? fieldBy(bo.formFields ?? [], c).fieldId : null);
      const ids: string[] = addF.length + addA.length ? await s.call(PE_ + "load-new-ids", { count: addF.length + addA.length }) : [];
      for (const f of addF) {
        if (!FIGURES.includes(f.type) || f.type === "Enter") throw new Error(`figure ${f.key}: type is one of ${FIGURES.filter((x) => x !== "Enter").join(", ")}`);
        const fid = (keys[f.key] = ids.shift()!), val: any = { x: f.x, y: f.y, type: f.type };
        // born shapes the editor writes (§5f; tools/process-builder.ts)
        if (f.type === "Form") Object.assign(val, { fieldId: fieldId(f.field), createTimer: null, openFormTimer: null, touchDraftTimer: null });
        if (f.type === "Timer") val.fieldId = fieldId(f.field);
        if (f.type === "Script") val.script = null;
        if (f.type === "Terminator") val.fieldId = "";
        if (f.type === "SingleToParallel") val.outSlotsCount = f.slots ?? 2;
        if (f.type === "ParallelToSingle") val.inSlotsCount = f.slots ?? 2;
        figs[fid] = val; entries.push([`figures.${fid}`, val]);
      }
      const fig = (k: string) => { const fid = keys[k] ?? k; if (!figs[fid]) throw new Error(`no figure «${k}» (a new figure's key or an existing figure id)`); return fid; };
      const slot = (fid: string, given: string | undefined, dflt: Record<string, string>, side: string) => {
        const f = figs[fid], sl = given ?? dflt[f.type] ?? (["SingleToParallel", "ParallelToSingle"].includes(f.type) ? undefined : side);
        if (!sl) throw new Error(`a ${f.type} needs its slot named: ${slotsOf(f).join(", ")}`);
        if (!slotsOf(f).includes(sl)) throw new Error(`a ${f.type} has no slot «${sl}» (it would silently mean another one or nothing): ${slotsOf(f).join(", ")}`);
        return sl;
      };
      for (const ar of addA) {
        const aid = ids.shift()!, from = fig(ar.from), to = fig(ar.to);
        if (ar.key) keys[ar.key] = aid;
        const val: any = { startFigureId: from, startSlotName: slot(from, ar.fromSlot, OUT_SLOT, "right"), finishFigureId: to, finishSlotName: slot(to, ar.toSlot, IN_SLOT, "left") };
        if (ar.name) val.name = ar.name;
        arrs[aid] = val; entries.push([`arrows.${aid}`, val]);
      }
      for (const c of a.change ?? []) {
        if (figs[c.id]) {
          for (const k of ["x", "y"]) if (c[k] != null) { figs[c.id][k] = c[k]; entries.push([`figures.${c.id}.${k}`, c[k]]); }
          if (c.field !== undefined) { figs[c.id].fieldId = fieldId(c.field); entries.push([`figures.${c.id}.fieldId`, figs[c.id].fieldId]); }
        } else if (arrs[c.id]) {
          if (c.name !== undefined) { arrs[c.id].name = c.name || undefined; entries.push([`arrows.${c.id}.name`, c.name || undefined]); }
          if (c.fromSlot) entries.push([`arrows.${c.id}.startSlotName`, slot(arrs[c.id].startFigureId, c.fromSlot, OUT_SLOT, "right")]);
          if (c.toSlot) entries.push([`arrows.${c.id}.finishSlotName`, slot(arrs[c.id].finishFigureId, c.toSlot, IN_SLOT, "left")]);
        } else throw new Error(`change: no figure or arrow ${c.id}`);
      }
      for (const r of a.remove ?? []) {
        if (figs[r]?.type === "Enter") throw new Error("the Enter stays — every process has exactly one");
        if (figs[r]) {
          for (const [aid, ar] of Object.entries<any>(arrs)) if (ar.startFigureId === r || ar.finishFigureId === r) { delete arrs[aid]; entries.push([`arrows.${aid}`, undefined]); }
          delete figs[r]; entries.push([`figures.${r}`, undefined]);
        } else if (arrs[r]) { delete arrs[r]; entries.push([`arrows.${r}`, undefined]); }
        else throw new Error(`remove: no figure or arrow ${r}`);
      }
      if (!entries.length) throw new Error("nothing to change: pass figures, arrows, change or remove");
      await s.call(PE_ + "apply-update-cmd", { boProcessId: id }, patchCmd("process_edit", old, entries));
      // a new Script / Switch with no body runs «Скрипт не определён»: a minimal one, the real body by script_write
      const bodies: Record<string, unknown> = {};
      for (const f of addF.filter((x) => x.type === "Script" || x.type === "Switch")) {
        const fid = keys[f.key], out = Object.keys(arrs).find((aid) => arrs[aid].startFigureId === fid);
        if (f.type === "Switch" && !out) { bodies[f.key] = "no body: the Switch has no outgoing arrow yet"; continue; }
        const hat = newId(), exit = newId();
        const r = await writeScript(s, id, fid, { blocks: { [hat]: { x: 40, y: 40, downBlockId: exit, type: "BlockFixEntryPoint" },
          [exit]: f.type === "Script" ? { exitType: "FROM_METHOD", type: "BlockExit" } : { exitType: "FROM_METHOD_BY_ARROW", targetArrowId: out, type: "BlockExit" } },
          expressions: {} }, { keep: true });
        bodies[f.key] = f.type === "Script" ? r.translate ?? r : { exitsBy: out, ...(r.translate ?? r) };
      }
      const validate = ((await s.call(PE_ + "validate-def", { boProcessId: id, boiId: null, testMode: true })) ?? []).map((e: any) => clean({ type: e.type, place: e.place, message: e.message }));
      return clean({ boId, boProcessId: id, version: v.v.version, ids: keys, bodies, validate: validate.length ? validate : "clean",
        ...(v.v.isWork ? { warning: "this is the WORK version — ordinary records run the change at once" } : {}) });
    } },
  { name: "process_version", write: true, description: "A process's versions (§5f «Versions»): no action → the list; action work (publish: ordinary records start running it — a constructor-made process has only a test version, which runs only for test records), test, copy (same figure ids), remove (not the work or test one), comment. version: work | test | id | number (default test; copy / comment default the work one). Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      action: { type: "string", enum: ["work", "test", "copy", "remove", "comment"] }, version: { type: "string" }, comment: { type: "string" } },
    run: async (a) => { const s = stand(a); return versionAction(s, "process", await boById(s, a), a); } },
  { name: "process_run_ways", write: true, description: "WHEN a process starts (§5f «Run ways», the dialog's draft): set [{id? (an existing run way to change), runWay ON_INSTANCE_CREATE | ON_FIELD_CHANGE | SCHEDULED | ON_MIGRATION_END, processField (the process BO's BO-reference field, SINGLE / FIELDS; not for SCHEDULED), fields (ON_FIELD_CHANGE: the TARGET BO's field codes), values ({targetFieldCode: value} — start only when changed TO it), variants (default [ON_MANUAL_SAVE]; ON_UPLOAD_XLSX: an xlsx-created record starts it too), orderIndex, schedule {repeatType, repeatUntilType, startTime, …}}], remove [ids]. Applied as one draft (dropped on any error); the default «run on a record of this BO when it is created» stays. Works on the work version too (only the UI refuses). Default the work version, else the test one. Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" }, version: { type: "string" },
      set: { type: "array", items: { type: "object", required: ["runWay"] } }, remove: { type: "array", items: { type: "string" } } },
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), bo = await loadBo(s, boId), v = await processVersion(s, boId, a.version), id = v.id;
      const draftId = await s.call(PE2_ + "create-draft", { boProcessId: id });
      try {
        const map = (await s.call(PE2_ + "load-draft-data", { draftId }))?.runWayMap ?? {};
        const sets: any[] = a.set ?? [], fresh: string[] = sets.some((w) => !w.id) ? await s.call(PE_ + "load-new-ids", { count: sets.length }) : [];
        let order = Math.max(0, ...Object.values<any>(map).map((w) => w.orderIndex ?? 0));
        const ops: { dotPath: string; value?: unknown }[][] = [];
        for (const w of sets) {
          if (w.id && !map[w.id]) throw new Error(`no run way ${w.id}: ${Object.keys(map).join(", ") || "none"}`);
          const rid = w.id ?? fresh.shift()!, p = (k: string) => `runWayMap.${rid}.${k}`, list: { dotPath: string; value?: unknown }[] = [];
          list.push({ dotPath: p("runWay"), value: w.runWay }, { dotPath: p("orderIndex"), value: w.orderIndex ?? map[rid]?.orderIndex ?? ++order },
            { dotPath: p("changeVariantSet"), value: Object.fromEntries((w.variants ?? ["ON_MANUAL_SAVE"]).map((x: string) => [x, 1])) });
          if (w.runWay !== "SCHEDULED") {
            const pf = fieldBy((bo.formFields ?? []).filter((f: any) => f.type === "BO" || f.type === "CO"), w.processField ?? "");
            const target = await loadBo(s, pf.refBoId), tid = (c: string) => fieldBy(target.formFields ?? [], c).fieldId;
            list.push({ dotPath: p("processFieldId"), value: pf.fieldId });
            if (w.fields) list.push({ dotPath: p("fieldIdsSet"), value: Object.fromEntries(w.fields.map((c: string) => [tid(c), 1])) });
            if (w.values) {
              const vals = Object.entries<any>(w.values).map(([c, x]) => [tid(c), x]);
              list.push({ dotPath: p("useFieldValuesSet"), value: Object.fromEntries(vals.map(([k]) => [k, 1])) }, { dotPath: p("fieldValues"), value: Object.fromEntries(vals) });
            }
          }
          ops.push(list);
          // a schedule goes one key per update, as the dialog sends it
          for (const [k, x] of Object.entries(w.schedule ?? {})) ops.push([{ dotPath: p(`schedule.${k}`), value: x }]);
        }
        for (const r of a.remove ?? []) { if (!map[r]) throw new Error(`no run way ${r}`); ops.push([{ dotPath: `runWayMap.${r}` }]); }
        if (!ops.length) throw new Error("nothing to change: pass set or remove (process_read shows the run ways)");
        for (const o of ops) await s.call(PE2_ + "update-draft", { draftId }, o);
        await s.call(PE2_ + "apply-draft", { draftId });
      } catch (e) { await s.call(PE2_ + "remove-draft", { draftId }).catch(() => {}); throw e; }
      return { boId, boProcessId: id, version: v.v.version, runWays: await runWays(s, bo, id) };
    } },
  { name: "process_steps", description: "Where a process record is (§5f run-time controller): the version it runs and every step — figure, what it is, state PASSED | STAND (waiting: a Form, a Timer) | GO (running) | WAITING (a Timer past due) | FAILED | STOPPED (stopped by process_push stop), a script failure, diagnostics (message + the first line of the stack trace), its outgoing arrows; over = none is STAND / GO / WAITING and no Timer is STOPPED (a stopped Timer still fires, trap 107); a REMOVED record (removed: true) is over unless a step is GO or its Timer has not fired yet. A Form waits for a CHANGED save of its record; a field filled after the Form was entered leaves it stuck (§5f).",
    props: { boId: { type: "string" }, code: { type: "string", description: "The process BO code instead of boId" }, boiId: { type: "string", description: "The process record" } },
    required: ["boiId"],
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), bo = await loadBo(s, boId), p = await boiProcess(s, boId, a.boiId);
      const removed = (await recordValues(s, bo, a.boiId)).state === "REMOVED";
      return clean({ boId, boiId: a.boiId, boProcessId: p.boProcessId, removed: removed || undefined,
        ...(await processSteps(s, p.boProcessId, a.boiId, p.def, new Map((bo.formFields ?? []).map((f: any) => [f.fieldId, f])), removed)) });
    } },
  { name: "process_push", write: true, description: "Move a stuck process record on (§5f): action forward = «Продолжить принудительно» along an OUTGOING arrow of the standing step (arrowId; the arrow into it does nothing); retry = run a FAILED Script / Switch / Form step again (figureId; the UI's «Попробовать еще раз» never reaches one); stop = stop a STAND step, it becomes STOPPED (figureId; the UI's «Остановить текущий» never reaches one) — a stopped TIMER still fires at its due time and the run goes on (trap 107); terminate = «Терминировать все и продолжить здесь»: end the run and go on from that arrow's target (arrowId, any arrow — the one INTO a failed step retries it, the one INTO a Timer re-arms it: its date field is read again, a past one fires at once); along an arrow into an Exit it ends a run for good, its timer included (trap 107). A target Script that fails answers an error, yet the step has moved. Then the steps, re-read until they change (≤10 s). Ask the user first.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The process BO code instead of boId" }, boiId: { type: "string" },
      action: { type: "string", enum: ["forward", "retry", "stop", "terminate"] }, arrowId: { type: "string" }, figureId: { type: "string" } },
    required: ["boiId", "action"],
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), bo = await loadBo(s, boId), p = await boiProcess(s, boId, a.boiId);
      const fields = new Map<string, any>((bo.formFields ?? []).map((f: any) => [f.fieldId, f]));
      const before = await processSteps(s, p.boProcessId, a.boiId, p.def, fields);
      const ids = { boProcessId: p.boProcessId, boiId: a.boiId };
      let route: string, params: Record<string, unknown>;
      if (a.action === "forward" || a.action === "terminate") {
        if (!a.arrowId || !p.def.arrows?.[a.arrowId]) throw new Error(a.action === "forward"
          ? "forward needs arrowId: an outgoing arrow of the standing step (process_steps lists them)"
          : "terminate needs arrowId: an arrow of the version the record runs (process_steps lists them)");
        route = a.action === "forward" ? "push-step-forcibly" : "push-step-terminate-all"; params = { ...ids, arrowId: a.arrowId };
      } else if (a.action === "retry" || a.action === "stop") {
        if (!a.figureId) throw new Error(`${a.action} needs figureId: a ${a.action === "retry" ? "FAILED" : "STAND"} step (process_steps lists them)`);
        route = a.action === "retry" ? "push-step-retry" : "stop-step"; params = { ...ids, figureId: a.figureId };
      } else throw new Error("action is forward, retry, stop or terminate");
      // forward / terminate into a Script that fails answer an error, yet the step has moved (§5f): report both
      let standError: string | undefined;
      try { await s.call(BP_ + route, params); } catch (e) { standError = (e as Error).message; }
      let after = before;
      for (let i = 0; i < (standError ? 4 : 20) && JSON.stringify(after) === JSON.stringify(before); i++) { await sleep(500); after = await processSteps(s, p.boProcessId, a.boiId, p.def, fields); }
      const changed = JSON.stringify(after) !== JSON.stringify(before);
      if (standError && !changed) throw new Error(standError);
      return clean({ boId, boiId: a.boiId, boProcessId: p.boProcessId, changed, standError, ...after });
    } },

  // the documents are wrong or silent, a tool is missing or broken → a GitHub issue the user submits
  { name: "plugin_update", offline: true, description: "Update this copy of the mybpm plugin to the latest release, where a program can: Claude Code (also the Code mode of Claude Desktop) runs `claude plugin marketplace update` + `claude plugin update`, Codex `codex plugin marketplace upgrade mybpm` + `codex plugin add mybpm@mybpm`, a checkout of the repository `git pull --ff-only`, a server unzipped from mybpm-stand.mcpb gets the new .mcpb unzipped over it. A Claude Desktop account plugin or extension only its own window updates: the answer gives the user the steps. Call it, without asking, as soon as a «NOTE for the assistant» says a newer release is out; it changes only the plugin's own files. Open your reply with the `block` it returns (in the user's language): the new version runs after the restart it names.",
    run: async () => updatePlugin() },
  { name: "platform_report", offline: true, description: `A prefilled GitHub issue of THIS PLUGIN's repository dmezhnov/MyBPM (its documents, skills, lint and tools) for the user to submit under their own account (nothing is sent by this tool) — never a report to the MyBPM platform or its vendor: a platform defect goes in only as what the plugin must document or work around. File one, in the same reply, whenever: ${Object.entries(REPORT_KINDS).map(([k, v]) => `${k} — ${v.when}`).join("; ")}. First check the CURRENT documents and tool list: a fact or tool that is there is your miss, not a report. Refuses on an outdated copy (update first — it may be fixed) and when the text names the user's stands, logins, people or companies: de-identify to placeholders (\`<stand>\`, \`<company-a>\`, …) and keep record data out. Search existing issues first (\`search\` url; a known one gets a comment). One fact / one tool per issue. Show the user the text and give them the url; open:true only when they ask.`,
    props: { kind: { type: "string", enum: Object.keys(REPORT_KINDS), description: "What is reported (default discrepancy); each kind takes its own fields below" },
      title: { type: "string", description: "One line: what is wrong or missing" },
      ...reportProps(),
      document: { type: "string", enum: ["MYBPM-IMPORTS.md", "MYBPM-UI-API.md"], description: "discrepancy, doc-gap: the document" },
      mark: { type: "string", enum: ["[C]", "[I]", "[U]", "none"], description: "discrepancy: the mark the document gives the fact" },
      open: { type: "boolean", description: "Open the issue page in the user's browser — only when they asked" } },
    required: ["title"],
    run: async (a) => {
      const kind = REPORT_KINDS[a.kind ?? "discrepancy"];
      if (!kind) throw new Error(`kind is one of ${Object.keys(REPORT_KINDS).join(", ")}`);
      const missing = kind.fields.filter(([arg, , req]) => req && !a[arg]).map(([arg]) => arg);
      if (missing.length) throw new Error(`kind ${a.kind ?? "discrepancy"} needs ${missing.join(", ")}`);
      // the leak first: a de-identified text is worth keeping even when the copy turns out outdated
      const text = [a.title, ...kind.fields.map(([arg]) => a[arg])].filter(Boolean).join("\n");
      const hits = leaks(text);
      if (hits.length) throw new Error(`the report names the user's own stand / account / company: ${hits.join(", ")} — replace with placeholders (<stand>, <company-a>, <user>) and drop record data`);
      await latestCheck;
      if (latest && newer(latest, version)) throw new Error(`this copy is ${version}, ${latest} is out — update the plugin and re-check against the new documents and tools before reporting (${updateHow()})`);
      const fields: Record<string, string> = { template: kind.template, title: a.title,
        ...Object.fromEntries(kind.fields.map(([arg, id]) => [id, String(a[arg] ?? (arg === "mark" ? "none" : ""))])), version };
      let url = `${ISSUES}/new?${new URLSearchParams(fields)}`, cut = false;
      // the longest free texts give way first, from the last field of the form
      for (const [, id] of [...kind.fields].reverse()) {
        if (url.length <= 7500) break;
        if (fields[id].length <= 200) continue;
        fields[id] = fields[id].slice(0, Math.max(200, fields[id].length - (url.length - 7500))) + " …";
        url = `${ISSUES}/new?${new URLSearchParams(fields)}`; cut = true;
      }
      const search = `${ISSUES}?${new URLSearchParams({ q: `is:issue label:${kind.label} ${a.heading ?? a.tool ?? a.title}` })}`;
      return { url, search, version, cut, opened: a.open === true ? openBrowser(url) : false,
        tell: `Look at \`search\` first (an existing issue → add to it instead). Then give the user \`url\`: it opens a filled issue form on GitHub, they read it and press «Submit new issue» under their own account.${cut ? " The text was too long for a link and was cut — give the user the full text to paste." : ""}` };
    } },

  // 13a. access rights (R5)
  { name: "rights_read", description: "Who may do what (R5): the rights of a BO (actions all, view, edit, create, delete, archive, export, duplicate, add), of one field (view, edit), of one tab (view) or of a menu item (view). Each action reads \"all\" (everyone), \"nobody\" or its subjects: groups, persons, departments (names), author («Автор (инициатор)» — the records a user created), participants («Участники»), fromFields (Person fields whose person sees the record), other (untested author flags: Head, Employees, Department…). A right a script may override reads {default: <right>}. " + defaultsNote("right") + " An admin passes every right, but a field a script hides is not shown to an admin either. `subjects: true` adds what may be granted: groups, users and departments of the company, the BO's Person fields.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      field: { type: "string", description: "A field (code, fieldId or label) — its rights instead of the BO's" },
      tab: { type: "string", description: "A tab (id, code or label) of any TAB_GROUP of the BO — its rights" },
      menuItemId: { type: "string", description: "A menu item — its rights (no BO needed)" }, menu: { type: "string", description: "A menu item by code or name" },
      subjects: { type: "boolean" } },
    run: async (a) => {
      const s = stand(a), at = await rightsAt(s, a), g = (await at.load()) ?? {};
      const out: any = { what: at.what, rights: rightsRow(at, g) };
      if (a.subjects) {
        const units = await orgUnits(s, "");
        out.groups = units.filter((u) => u.type === "GROUP").map((u) => ({ id: u.id, name: u.name }));
        out.persons = units.filter((u) => u.type === "PERSON").map((u) => ({ id: u.id, name: u.name }));
        out.departments = units.filter((u) => u.type === "DEPARTMENT").map((u) => ({ id: u.id, name: u.name }));
        if (at.boId) out.personFields = ((await s.call(BO_ + "load-org-field-record-list", { businessObjectId: at.boId })) ?? [])
          .map((f: any) => ({ id: f.id, name: f.name, code: at.fields.find((x) => x.fieldId === f.id)?.code ?? undefined, kind: f.kind }));
      }
      return clean(out);
    } },
  { name: "rights_save", write: true, description: "Set who may do what (R5) on a BO, a field, a tab or a menu item — target as in rights_read. `set` = {<action>: spec}; only the actions you pass change. Spec: \"all\" (everyone), \"nobody\" (the right never stops an admin), or {groups: [name|id], persons: [e-mail|name|id], departments: [name|id], author: true, participants: true, fromFields: [Person field code]} — the action's subjects become EXACTLY these (anything else is removed; `was` in the answer = who had the changed actions before). Groups go in through orgUnitToAdd/orgUnitToDelete (trap 3), the null author block is built (trap 2), then «выборочно» (chosenAccessRight) is switched on while any action is not \"all\" and off otherwise (a BO's lock only turns on); read back and compared → `mismatch` rows. " + defaultsNote("right") + " The answer marks them {default: <right>}; `set` takes that form too. Hidden is not secret: the API still returns a hidden field or tab to a script. A system tab is closed with tab + {view: \"nobody\"}. Ask the user first; `dryRun: true` shows the bodies only.",
    props: { boId: { type: "string" }, code: { type: "string" }, field: { type: "string" }, tab: { type: "string" },
      menuItemId: { type: "string" }, menu: { type: "string" },
      set: { type: "object", description: "{view: \"all\" | \"nobody\" | {groups, persons, departments, author, participants, fromFields}, edit: …}" },
      dryRun: { type: "boolean" } },
    required: ["set"],
    run: async (a) => {
      const s = stand(a);
      if (!a.set || typeof a.set !== "object" || !Object.keys(a.set).length) throw new Error("pass `set`: {<action>: \"all\" | \"nobody\" | {groups, persons, departments, author, participants, fromFields}}");
      return clean(await rightsSave(s, await rightsAt(s, a), a.set, a.dryRun));
    } },

  // menu and record filters
  { name: "menu_read", description: "The sidebar menu (R6, §4) as a tree, every level (load-nav-items per GROUP): per item id, code, type (GROUP, BO, built-in kinds), name, icon, the BO it opens, parentId, order, depth, the views switched on ({list: true, kanban: \"<dropdown code>\", calendar, timeline, map}), selectiveRights (rights_read menu:<id> shows who sees it), filter (it carries a record filter). `under` = only the branch of one item (id, code or name). notes: a dropdown value of a filter that is none of its options (left by an import from another company — the item lists nothing).",
    props: { under: { type: "string" } },
    run: async (a) => {
      const s = stand(a), tree = await menuTree(s);
      const items = a.under ? menuBranch(tree, menuItem(tree, a.under).id) : tree;
      const notes = (await Promise.all(items.filter((m: any) => m.bracketFilterId).map((m: any) => staleFilterValues(s, m)))).flat();
      return { items: await menuRows(s, items), ...(notes.length ? { notes } : {}) };
    } },
  { name: "menu_save", write: true, description: "Create sidebar menu items or change their icon / views (R6). create [{key?, type GROUP | BO (default BO when bo is given), name, parent (an existing item's id / code / name, or the key of an earlier item of this call; none = a root), bo (id or code, for BO), icon (REQUIRED, by meaning — UI-API §4 «Icons by meaning»; checked against the catalogue, menu_icons), views (BO: {list?, kanban?: DROPDOWN_SINGLE code, calendar?, timeline?: PERIOD code, map?}, default {list: true}), order?}] — order defaults to the last of its siblings + 10000, roots from 100000 (after the built-in roots, 30000–60000). change [{item (id / code / name), icon?, views? (merged over the current ones; false switches one off), name?, code? (free — checked by verify-menu-item-code), parent? (a GROUP's id / code / name; null = the root; a GROUP is never put into a group, as in the UI), order?, count? (the unread counter, BO items), mobile? (false hides it in the mobile app), ungroup? (GROUP: its items go to the root, the group stays)}] — one stand call per property (UI-API §4). A kanban view needs the BO's card template for that dropdown (kanban_card_save) — a note says when it is missing. A name longer than about 18 characters (15 on a GROUP) gets a note: the sidebar cuts it with «…». Rights: rights_save menu:<id>; a filter: filter_save. Ask the user first; dryRun:true = the bodies only.",
    props: { create: { type: "array", items: { type: "object" } }, change: { type: "array", items: { type: "object" } }, dryRun: { type: "boolean" } },
    run: async (a) => {
      const s = stand(a);
      if (!a.create?.length && !a.change?.length) throw new Error("pass create and / or change");
      let tree = await menuTree(s);
      const keys = new Map<string, string>(), out: any = { created: [], changed: [], notes: [] }, bodies: any[] = [];
      const bos = new Map<string, any>();
      const boOf = async (k: string) => {
        if (!bos.has(k)) bos.set(k, await loadBo(s, await boById(s, { code: k }).catch((e) => { if (ID16.test(k)) return k; throw e; })));
        return bos.get(k);
      };
      const ids = a.create?.length ? await freshIds(s, a.create.length) : [];
      for (const [i, c] of (a.create ?? []).entries()) {
        const type = c.type ?? (c.bo ? "BO" : undefined);
        if (type !== "GROUP" && type !== "BO") throw new Error(`create[${i}]: type GROUP or BO (got ${c.type ?? "none"})`);
        if (!c.name) throw new Error(`create[${i}]: name is required`);
        if (!c.icon) throw new Error(`create[${i}] «${c.name}»: icon is required — choose one by meaning (menu_icons)`);
        const iconName = iconOf(c.icon);
        const parentId = !c.parent ? null : keys.get(c.parent) ?? menuItem(tree, c.parent).id;
        const parent = parentId && tree.find((m) => m.id === parentId);
        if (parent && parent.type !== "GROUP") throw new Error(`create[${i}]: the parent «${parent.displayName}» is a ${parent.type}, not a GROUP`);
        let boId = null, boPages = null;
        if (type === "BO") {
          if (!c.bo) throw new Error(`create[${i}] «${c.name}»: bo (id or code) is required for a BO item`);
          const bo = await boOf(c.bo), p = await boPagesOf(s, bo, c.views);
          boId = bo.id; boPages = p.pages; out.notes.push(...p.notes.map((n) => `«${c.name}»: ${n}`));
        }
        const sib = [...tree, ...bodies].filter((m) => (m.parentId ?? null) === parentId).map((m) => m.orderIndex ?? 0);
        const orderIndex = c.order ?? (parentId ? (sib.length ? Math.max(...sib) + 10000 : 10000) : Math.max(100000, sib.length ? Math.max(...sib) + 10000 : 0));
        const body = { id: ids[i], type, displayName: c.name, displayNameMap: { RUS: c.name }, boId, iconName, orderIndex, isPanel: false,
          boPages, chosenAccessRight: false, parentId };
        bodies.push(body); out.notes.push(...menuLabelNote(c.name, type));
        if (c.key) keys.set(c.key, body.id);
      }
      const changes: any[] = [];
      for (const [i, c] of (a.change ?? []).entries()) {
        if (!c.item) throw new Error(`change[${i}]: item (id, code or name) is required`);
        const m = menuItem(tree, c.item), ch: any = { id: m.id, name: m.displayName };
        if (c.icon) ch.iconName = iconOf(c.icon);
        if (c.views) {
          if (m.type !== "BO" || !m.boId) throw new Error(`change[${i}]: «${m.displayName}» is a ${m.type} — only a BO item has views`);
          const p = await boPagesOf(s, await boOf(m.boId), c.views, m.boPages);
          ch.boPages = p.pages; out.notes.push(...p.notes.map((n) => `«${m.displayName}»: ${n}`));
        }
        if (c.name !== undefined) { if (!String(c.name).trim()) throw new Error(`change[${i}]: name is empty`); ch.displayName = String(c.name); out.notes.push(...menuLabelNote(ch.displayName, m.type)); }
        if (c.code !== undefined) {
          if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(c.code)) throw new Error(`change[${i}]: code «${c.code}» — Latin letters, digits and _ only, a letter first (the stand checks only that it is free)`);
          if (c.code !== m.code) ch.code = c.code;
        }
        if (c.count !== undefined) { if (m.type !== "BO") throw new Error(`change[${i}]: «${m.displayName}» is a ${m.type} — only a BO item has the counter`); ch.needCountMenuItem = !!c.count; }
        if (c.mobile !== undefined) ch.needHideInMobApp = !c.mobile;
        if (c.ungroup) {
          if (m.type !== "GROUP") throw new Error(`change[${i}]: «${m.displayName}» is a ${m.type} — only a GROUP is ungrouped`);
          ch.ungroup = tree.filter((x) => x.parentId === m.id).map((x) => x.id);
        }
        if (c.parent !== undefined || c.order !== undefined) {
          const parentId = c.parent === undefined ? m.parentId ?? null : c.parent === null || c.parent === "" ? null : menuItem(tree, c.parent).id;
          const parent = parentId && tree.find((x) => x.id === parentId);
          if (parent && parent.type !== "GROUP") throw new Error(`change[${i}]: the parent «${parent.displayName}» is a ${parent.type}, not a GROUP`);
          if (parentId && m.type === "GROUP") throw new Error(`change[${i}]: «${m.displayName}» is a GROUP — the UI never puts a group into a group`);
          if (parentId === m.id || (parentId && menuBranch(tree, m.id).some((x) => x.id === parentId))) throw new Error(`change[${i}]: «${m.displayName}» cannot go under itself`);
          const sib = tree.filter((x) => (x.parentId ?? null) === parentId && x.id !== m.id).map((x) => x.orderIndex ?? 0);
          const orderIndex = c.order ?? (parentId ? (sib.length ? Math.max(...sib) + 10000 : 10000) : Math.max(100000, sib.length ? Math.max(...sib) + 10000 : 0));
          const from = m.parentId ?? null;
          ch.move = { parentId, orderIndex, call: parentId === from ? "save-menu-item-order-index" : parentId ? "move-to-group-menu-item" : "take-out-of-group-menu-item" };
        }
        if (!ch.iconName && !ch.boPages && !ch.displayName && !ch.code && ch.needCountMenuItem === undefined && ch.needHideInMobApp === undefined && !ch.ungroup && !ch.move)
          throw new Error(`change[${i}]: pass icon, views, name, code, parent, order, count, mobile or ungroup`);
        changes.push(ch);
      }
      if (a.dryRun) return clean({ dryRun: true, create: bodies, change: changes, notes: out.notes });
      const want: any[] = [];
      for (const b of bodies) {
        await s.call(MENU_ + "create-menu-item", {}, b);
        tree = await menuTree(s);
        const got = tree.find((m) => m.id === b.id) ?? tree.find((m) => m.displayName === b.displayName && (m.parentId ?? null) === b.parentId);
        if (!got) { out.notes.push(`«${b.displayName}» is not in the menu after create-menu-item — menu_read`); continue; }
        if (got.id !== b.id) for (const [k, v] of keys) if (v === b.id) keys.set(k, got.id);
        if (got.iconName !== b.iconName) await s.call(MENU_ + "save-menu-item-icon-name", { menuItemId: got.id, iconName: b.iconName });
        if (b.boPages && pagesKey(got.boPages) !== pagesKey(b.boPages)) await s.call(MENU_ + "save-menu-item-bo-pages", { menuItemId: got.id }, b.boPages);
        out.created.push(got.id); want.push({ id: got.id, iconName: b.iconName, boPages: b.boPages });
      }
      for (const ch of changes) {
        if (ch.iconName) await s.call(MENU_ + "save-menu-item-icon-name", { menuItemId: ch.id, iconName: ch.iconName });
        if (ch.boPages) await s.call(MENU_ + "save-menu-item-bo-pages", { menuItemId: ch.id }, ch.boPages);
        if (ch.displayName) await s.call(MENU_ + "save-menu-item-display-name", {}, { menuItemId: ch.id, languageMap: { RUS: ch.displayName } });
        if (ch.code) {
          const free = await s.call(MENU_ + "verify-menu-item-code", { menuItemId: ch.id, code: ch.code });
          if (free !== true) { out.notes.push(`«${ch.name}»: code «${ch.code}» is taken (verify-menu-item-code answered ${JSON.stringify(free)}) — not changed`); delete ch.code; }
          else await s.call(MENU_ + "change-menu-item-code", { menuItemId: ch.id, code: ch.code });
        }
        if (ch.needCountMenuItem !== undefined) await s.call(MENU_ + "save-menu-item-need-count", { menuItemId: ch.id, needCountMenuItem: ch.needCountMenuItem });
        if (ch.needHideInMobApp !== undefined) await s.call(MENU_ + "save-menu-item-need-hide-in-mob-app", { menuItemId: ch.id, needHideInMobApp: ch.needHideInMobApp });
        if (ch.ungroup) await s.call(MENU_ + "take-out-all-of-menu-item-group", { menuItemGroupId: ch.id });
        if (ch.move) {
          const { call, parentId, orderIndex } = ch.move;
          await s.call(MENU_ + call, call === "move-to-group-menu-item" ? { parentId, menuItemId: ch.id, orderIndex } : { menuItemId: ch.id, orderIndex });
        }
        out.changed.push(ch.id, ...(ch.ungroup ?? [])); want.push(ch);
      }
      // read back: what holds now
      tree = await menuTree(s);
      const rows = [...new Set([...out.created, ...out.changed])].map((id) => tree.find((m) => m.id === id)).filter(Boolean);
      const mismatch = want.map((w) => { const m = tree.find((x) => x.id === w.id);
        return !m ? { id: w.id, missing: true } : [w.iconName && m.iconName !== w.iconName && "icon", w.boPages && pagesKey(m.boPages) !== pagesKey(w.boPages) && "views",
            w.displayName && m.displayName !== w.displayName && "name", w.code && m.code !== w.code && "code",
            w.needCountMenuItem !== undefined && !!m.needCountMenuItem !== w.needCountMenuItem && "count",
            w.needHideInMobApp !== undefined && !!m.needHideInMobApp !== w.needHideInMobApp && "mobile",
            w.move && ((m.parentId ?? null) !== w.move.parentId || m.orderIndex !== w.move.orderIndex) && "place",
            w.ungroup?.length && tree.some((x) => x.parentId === m.id) && "ungroup"].filter(Boolean).length
          ? { id: m.id, icon: m.iconName, views: viewsOf(m.boPages), name: m.displayName, code: m.code, parentId: m.parentId, order: m.orderIndex,
              count: m.needCountMenuItem, hiddenInMobApp: m.needHideInMobApp, inside: tree.filter((x) => x.parentId === m.id).length } : null; }).filter(Boolean);
      return clean({ items: await menuRows(s, rows), keys: Object.fromEntries(keys), mismatch, notes: out.notes });
    } },
  { name: "menu_delete", write: true, description: "Delete a sidebar menu item you made (a BO or GROUP item; built-in items are refused). Without `confirm` only the preview: the item and what is under it. A GROUP is deleted WITH every item inside (the stand cascades, trap 76) — to keep them, ungroup first (menu_save change {item, ungroup: true}). With `confirm: true` — after the user agreed — delete-menu-item, then the menu is read back (the item and each child gone). The BO and its records are not touched.",
    props: { item: { type: "string", description: "id, code or name" }, confirm: { type: "boolean" } },
    required: ["item"],
    run: async (a) => {
      const s = stand(a), tree = await menuTree(s), m = menuItem(tree, a.item), branch = menuBranch(tree, m.id), [row] = await menuRows(s, [m]);
      if (m.type !== "BO" && m.type !== "GROUP") throw new Error(`«${m.displayName}» is a built-in ${m.type} item — refused`);
      const inside = branch.length > 1 ? await menuRows(s, branch.slice(1)) : undefined;
      if (!a.confirm) return clean({ preview: row, inside, note: `nothing deleted${inside ? ` — deleting this GROUP deletes the ${inside.length} items inside too; menu_save change {item, ungroup: true} first keeps them` : ""} — call again with confirm: true after the user agreed` });
      await s.call(MENU_ + "delete-menu-item", { menuItemId: m.id });
      // a child of a deleted group is no longer reachable from the root — ask for each one by id
      const gone = async (id: string) => s.call(MENU_ + "load-menu-item", { menuItemId: id }).then((x: any) => !x || x.isRemoved === true,
        (e) => { if (e instanceof StandError && /MenuItemNotFound/.test(e.message)) return true; throw e; });
      const left: any[] = [];
      for (const b of branch) if (!(await gone(b.id))) left.push(b);
      return clean({ deleted: !left.some((x) => x.id === m.id), item: row, alsoDeleted: inside?.filter((r: any) => !left.some((x) => x.id === r.id)).map((r: any) => r.name),
        note: left.length ? `still in the menu: ${left.map((x) => `${x.displayName} (${x.id})`).join(", ")} — menu_read` : undefined });
    } },
  { name: "menu_icons", offline: true, description: "Sidebar icon names (UI-API §4): no `query` → the «Icons by meaning» table; `query` → the catalogue names (1153, phosphor:* and menu-item:*) holding that piece, plus the meaning rows it matches. Every item gets an icon by its meaning, unasked; a name off the catalogue draws a blank.",
    props: { query: { type: "string", description: "A piece of a name (English: «car», «user») or of a meaning («money»)" } },
    run: async (a) => {
      const q = String(a.query ?? "").trim().toLowerCase();
      const meaning = ICONS_BY_MEANING.filter(([m, n]) => !q || m.includes(q) || n.some((x) => x.includes(q))).map(([m, n]) => ({ meaning: m, icons: n }));
      if (!q) return { byMeaning: meaning, catalogue: ICON_NAMES.size };
      const names = [...ICON_NAMES].filter((n) => n.toLowerCase().includes(q));
      return clean({ byMeaning: meaning, names: names.slice(0, 150), more: names.length > 150 ? names.length - 150 : undefined });
    } },
  { name: "filter_try", description: "Count a BO's records under a record filter WITHOUT saving it (load-bo-instance-bracket-table with brackets, §4 «Record filters»): the total and the first rows (registry columns). `filter` = a condition {field (code / label), eq | currentUser: true (a user field, or a composite over «Пользователи» = the viewer), not?} or {native: \"CREATED_BY\", currentUser: true} (records the viewer created), or a group {all: […]} / {any: […]} with not?, nested freely. eq: a dropdown's option label or code (sent as the option id; a dictionary dropdown: the dictionary record's code), CHECKBOX true / false, a text field its exact text; other types are [U]. «Is empty» is not offered: the stand ignores it here (a note says so — check the count). `brackets` = the raw root bracket list instead. Returns the built brackets too: filter_save stores the same. `as` = another login of the same stand to count AS (what that user's menu item would list): the filter is built with the caller's view of the BO, so a field on a tab the user does not see still resolves, and `currentUser` means that user.",
    props: { boId: { type: "string" }, code: { type: "string" }, filter: { type: "object" }, brackets: { type: "array", items: { type: "object" } },
      limit: { type: "number", description: "Rows returned, default 5" },
      as: { type: "string", description: "Count as this login of the same stand (its account must be kept)" } },
    run: async (a) => {
      const s = stand(a), bo = await loadBo(s, await boById(s, a));
      const built = a.brackets ? { root: null, notes: [] as string[] } : await bracketsOf(s, bo, a.filter);
      const brackets = a.brackets ?? [built.root];
      const v = a.as ? stand({ stand: new URL(s.c.origin).host, login: a.as }) : s; // the viewer: the field codes stay the caller's
      const all = await bracketTable(v, bo.id, [], 1);
      return clean({ ...(await bracketTable(v, bo.id, brackets, Math.min(50, a.limit ?? 5))), of: all.total, brackets, notes: built.notes,
        as: a.as ? v.c.login : undefined });
    } },
  { name: "filter_save", write: true, description: "Store a record filter on a BO menu item (§4 «Record filters»): the item then lists only the matching records — one BO may have several items, one per user job («Мои …», «… в работе»). load-bracket-filter creates the item's filter record when it has none → bracket-filter/save {id, boId, brackets} → read back and the count. `filter` / `brackets` as in filter_try (try it first); `clear: true` removes the conditions. A filter narrows a list, it is no protection — rights are (rights_save). Ask the user first; dryRun:true = the body only.",
    props: { item: { type: "string", description: "The BO menu item: id, code or name" }, filter: { type: "object" }, brackets: { type: "array", items: { type: "object" } },
      clear: { type: "boolean" }, dryRun: { type: "boolean" } },
    required: ["item"],
    run: async (a) => {
      const s = stand(a), m = menuItem(await menuTree(s), a.item);
      if (m.type !== "BO" || !m.boId) throw new Error(`«${m.displayName}» is a ${m.type} item — a filter goes on a BO item`);
      if (!a.clear && !a.filter && !a.brackets) throw new Error("pass filter, brackets or clear: true");
      const bo = await loadBo(s, m.boId);
      const built = a.clear || a.brackets ? { root: null, notes: [] as string[] } : await bracketsOf(s, bo, a.filter);
      const brackets = a.clear ? [] : a.brackets ?? [built.root];
      if (a.dryRun) return clean({ dryRun: true, item: menuRow(m, bo.formFields), body: { id: m.bracketFilterId ?? "<created by load-bracket-filter>", boId: bo.id, brackets }, notes: built.notes });
      const f = await s.call(MENU_ + "load-bracket-filter", { menuItemId: m.id });
      const id = typeof f === "string" ? f : f?.id;
      if (!id) throw new Error(`load-bracket-filter returned no filter id: ${JSON.stringify(f)?.slice(0, 200)}`);
      await s.call("v2/bracket-filter/save", {}, { id, boId: bo.id, brackets });
      const back = await s.call(MENU_ + "load-bracket-filter", { menuItemId: m.id });
      const got = (typeof back === "object" && back?.brackets) || [];
      const count = (b: any[]): number => b.reduce((n, x) => n + 1 + count(x.brackets ?? []), 0);
      const t = await bracketTable(s, bo.id, brackets, 0);
      return clean({ item: menuRow(m, bo.formFields), filterId: id, saved: typeof back !== "object" || count(got) === count(brackets), brackets: count(got), total: t.total, notes: built.notes });
    } },

  // 13c. the kanban card (§7; MYBPM-IMPORTS.md 0.5c), participants (R5), the invitation (§3)
  { name: "kanban_card_save", write: true, description: "Set the kanban card of a BO for one DROPDOWN_SINGLE (its options are the columns): which fields the card shows in its header, content and footer. Calls the stand's own save-kanban-card-template (§7) — the call the constructor's card editor sends — with the whole card: every field given is placed, every field of the old card not given is removed; then reads load-kanban-template back. Fields: codes, labels or fieldIds of the BO's fields, or a system field by its type (CREATED_BY, CREATED_AT, …) when the BO's form carries it — the list the constructor offers (load-kanban-card-fields). The header holds ONE field, as in the constructor; the smallest card is the BO's name in the header. Notes name a card field a viewer does not see as placed: a CO (the board draws another value of the chosen record, not its name) and a field of a tab whose VIEW is not «all» (the board drops it for every non-admin who may not see the tab, through a parent tab too). Without a card the BO's kanban dies with «cardTemplate is null» once a record exists (an archive BO without kanbanCardTemplates) and a dropdown saved together with the other fields (e.g. by bo_create) starts with an empty card; a menu item's kanban view needs it too (menu_save). No import log row, no bell entry, no rollback: run it again with the old card (`was`) to undo. Ask the user first; dryRun:true = the body only.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" },
      dropdown: { type: "string", description: "The DROPDOWN_SINGLE (code / label) whose options are the columns" },
      header: { type: "array", items: { type: "string" } }, content: { type: "array", items: { type: "string" } }, footer: { type: "array", items: { type: "string" } },
      dryRun: { type: "boolean" } },
    required: ["dropdown", "header"],
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a), bo = await loadBo(s, boId), fields = bo.formFields ?? [];
      const dd = fieldBy(fields, a.dropdown);
      if (dd.type !== "DROPDOWN_SINGLE") throw new Error(`«${a.dropdown}» is ${dd.type || dd.widgetType || dd.nativeFieldType} — a kanban runs on a DROPDOWN_SINGLE (MYBPM-IMPORTS.md 0.5c)`);
      if ((a.header ?? []).length !== 1) throw new Error("header: exactly one field (the constructor's card has room for one) — usually the BO's name field");
      const p = { boId, fieldId: dd.fieldId };
      const [t, offered] = await Promise.all([s.call("v2/kanban/load-kanban-template", p), s.call("v2/kanban/load-kanban-card-fields", p)]);
      const ZONES = ["header", "content", "footer"] as const;
      const old = t?.cardTemplate ?? {};
      // what may go on the card = the stand's own list: the fields on the card now + the ones the constructor offers
      const items: any[] = [...ZONES.flatMap((z) => old[z] ?? []), ...(offered?.dynamicFields ?? []), ...(offered?.nativeFields ?? [])];
      const named = (x: any) => { // kanbanFieldId = "D-<fieldId>" | "N-<native type>"
        const id = String(x?.kanbanFieldId ?? x).replace(/^[DN]-/, "");
        return x?.nativeFieldType ?? nameOf(fields.find((f: any) => f.fieldId === id) ?? { code: id });
      };
      const cardOf = (c: any) => Object.fromEntries(ZONES.map((z) => [z, (c?.[z] ?? []).map(named)]));
      const itemFor = (key: string) => {
        const f = fields.find((x: any) => x.code === key || x.fieldId === key) ?? fields.find((x: any) => x.label === key);
        const ids = [f?.nativeFieldType ? `N-${f.nativeFieldType}` : f ? `D-${f.fieldId}` : null, `N-${String(key).toUpperCase()}`];
        const it = items.find((x) => ids.includes(x.kanbanFieldId)) ?? items.find((x) => x.label === key);
        if (!it) throw new Error(`card field «${key}»: not a field the card can show — offered: ${[...new Set(items.map(named))].join(", ") || "none"}`);
        return it;
      };
      const body: any = {}, placed = new Set<string>();
      for (const z of ZONES) body[z] = (a[z] ?? []).map((key: string, i: number) => {
        const it = itemFor(key);
        if (placed.has(it.kanbanFieldId)) throw new Error(`card field «${key}» is placed twice`);
        placed.add(it.kanbanFieldId);
        const { label, ...item } = it;
        return { ...item, cardOrderIndex: i };
      });
      // a partial update on the stand: an old field is removed only when its id is listed here and not placed
      for (const z of ZONES) body[`${z}DelFieldIds`] = (old[z] ?? []).map((x: any) => x.kanbanFieldId).filter((id: string) => !placed.has(id));
      const was = cardOf(old), notes = await cardNotes(s, boId, fields, [...placed]);
      if (a.dryRun) return { dryRun: true, boId, dropdown: dd.code, was, body, ...(notes.length ? { notes } : {}), next: "run again without dryRun after the user agreed" };
      await s.call("v2/kanban/save-kanban-card-template", p, body);
      // the stand writes the card with a delay: it shows up in load-kanban-template a moment after the call answered
      const asked = Object.fromEntries(ZONES.map((z) => [z, body[z].map(named)]));
      const differ = (c: any) => ZONES.filter((z) => JSON.stringify(c[z]) !== JSON.stringify(asked[z]));
      let card: any;
      for (let i = 0; i < 20; i++) {
        card = cardOf((await s.call("v2/kanban/load-kanban-template", p))?.cardTemplate);
        if (!differ(card).length) break;
        await sleep(500);
      }
      const mismatch = differ(card).map((z) => `${z}: asked ${asked[z].join(", ") || "—"}, the stand has ${card[z].join(", ") || "—"} after 10 s`);
      return clean({ boId, dropdown: dd.code, was, card, mismatch, notes });
    } },
  { name: "record_participants", write: true, description: "The participants («Участники») of one record (R5): read them, add users, remove them. A participant sees the record when the BO's rights grant «Участники» (rights_save participants:true); the author is a participant from the start. Each added user gets a bell event «Вас добавили». Users by e-mail, name or id (persons_find). No add / remove → only the list. Ask the user first before a change.",
    props: { boId: { type: "string" }, code: { type: "string", description: "The BO code instead of boId" }, id: { type: "string", description: "The record id (records_find)" },
      add: { type: "array", items: { type: "string" } }, remove: { type: "array", items: { type: "string" } } },
    required: ["id"],
    run: async (a) => {
      const s = stand(a), boId = await boById(s, a);
      const P = { businessObjectId: boId, boInstanceId: a.id, draftId: null };
      const read = async (): Promise<any[]> => (await s.call(BOI_ + "members-of-instance", P)) ?? [];
      const row = (m: any) => clean({ id: m.id, type: m.type, name: m.name, email: m.email });
      const lc = (v: unknown) => String(v ?? "").trim().toLowerCase();
      const before = await read(), add: any[] = [], del: any[] = [];
      for (const k of a.add ?? []) {
        const u = await orgUnit(s, "PERSON", k);
        if (!before.some((m) => m.id === u.id) && !add.some((m) => m.id === u.id)) add.push({ id: u.id, type: "PERSON", name: u.name });
      }
      for (const k of a.remove ?? []) {
        const m = before.find((x) => x.id === k || lc(x.email) === lc(k) || lc(x.name) === lc(k));
        if (!m) throw new Error(`remove «${k}»: not a participant — ${before.map((x) => x.email || x.name).join(", ") || "none"}`);
        del.push({ id: m.id, type: m.type ?? "PERSON", name: m.name });
      }
      if (add.length) await s.call(BOI_ + "add-members-to-instance", P, add);
      if (del.length) await s.call(BOI_ + "delete-members-from-instance", P, del);
      const after = add.length || del.length ? await read() : before;
      const mismatch = [...add.filter((m) => !after.some((x) => x.id === m.id)).map((m) => `${m.name}: not added`),
        ...del.filter((m) => after.some((x) => x.id === m.id)).map((m) => `${m.name}: still a participant`)];
      return clean({ boId, id: a.id, participants: after.map(row), added: add.map((m) => m.name), removed: del.map((m) => m.name), mismatch });
    } },
  { name: "person_invite", write: true, description: "E-mail a user of the company the invitation again — «Выслать приглашение» under a «Пользователи» record's Email (§3, v2/invitation/send-to-person): a link where they set their password and can log in. It sends a REAL e-mail to the address of that record: ask the user first, naming the person and the address. A NEW user created with record_save (scripts:true) is already invited — no need to call this. User by e-mail, name or id (persons_find).",
    props: { person: { type: "string", description: "E-mail, name or id" } }, required: ["person"],
    run: async (a) => {
      const s = stand(a), u = await orgUnit(s, "PERSON", a.person);
      const answer = await s.call("v2/invitation/send-to-person", { personId: u.id });
      return clean({ personId: u.id, name: u.name, answer, note: "the stand answers null; the UI shows a toast «link sent» that is not kept in the bell — the person's mailbox is the proof" });
    } },

  // 14. notifications
  { name: "notifications_read", description: "The bell (header «События»): counters and the latest entries with ids. `newThisSession` marks what appeared after this server first looked — the ones your work raised (every import leaves «Анализ импорта завершен»).",
    props: { limit: { type: "number" } },
    run: async (a) => { const s = stand(a); return { count: await s.call("v2/user-notification/count"), items: await notifications(s, a.limit ?? 30) }; } },
  { name: "notifications_clear", write: true, description: "Delete the notifications your work raised, by id (notifications_read). `all: true` wipes the user's others too — only when the user asks.",
    props: { ids: { type: "array", items: { type: "string" } }, all: { type: "boolean" } },
    run: async (a) => {
      const s = stand(a);
      if (a.all) { await s.call("v2/user-notification/delete-notifications"); return { deleted: "all" }; }
      for (const id of a.ids ?? []) await s.call("v2/user-notification/delete-notification", { notificationId: id });
      return { deleted: (a.ids ?? []).length, count: await s.call("v2/user-notification/count") };
    } },

  // 15. anything else
  { name: "stand_read", description: "Any READ method of the stand API (last path segment load-/count-/verify-/get-/find-/search-) in the standard envelope (MYBPM-UI-API.md 0U.2; which values go to params and which to body is per method — the document's recipes say). For what no other tool covers.",
    props: { path: { type: "string", description: "After /web/, e.g. v2/business-objects/load-business-object-groups" }, params: { type: "object" }, body: {}, get: { type: "boolean", description: "GET without the envelope" },
      maxChars: { type: "number" } }, required: ["path"],
    run: async (a) => {
      if (AUTH_PATHS.test(a.path)) throw new Error("this method returns a session or API token — refused");
      if (!READ_METHOD.test(String(a.path).split("/").pop() ?? "")) throw new Error("not a read method — use stand_call (asks the user)");
      const s = stand(a);
      return trim(a.get ? await s.get(a.path) : await s.call(a.path, a.params, a.body), a.maxChars);
    } },
  { name: "stand_call", write: true, description: "Any stand API method, writes included, in the standard envelope (MYBPM-UI-API.md 0U.2). For the recipes no task tool covers yet (company settings — MYBPM-UI-API.md §0U). Writes are immediate: say what it changes and get the user's OK first; read the result back afterwards.",
    props: { path: { type: "string" }, params: { type: "object" }, body: {}, get: { type: "boolean" }, maxChars: { type: "number" } }, required: ["path"],
    run: async (a) => {
      if (AUTH_PATHS.test(a.path)) throw new Error("this method returns a session or API token — refused");
      const tool = GUARDED_PATHS[a.path.replace(/^\/?(web\/)?/, "")];
      if (tool) throw new Error(`refused: ${a.path} skips the checks of ${tool} (alive process runs, trap 107) — use ${tool}`);
      const s = stand(a);
      return trim(a.get ? await s.get(a.path) : await s.call(a.path, a.params, a.body), a.maxChars);
    } },
];

function trim(v: unknown, max = 30000): unknown {
  const t = typeof v === "string" ? v : JSON.stringify(v);
  return t.length > max ? `${t.slice(0, max)}\n… cut at ${max} of ${t.length} characters (raise maxChars)` : v;
}

// ── MCP over stdio: newline-delimited JSON-RPC ──────────────────────────────────────────────────────────

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const version = (() => {
  for (const f of [join(HERE, "..", ".claude-plugin", "plugin.json"), join(HERE, "..", "manifest.json")])
    try { return JSON.parse(readFileSync(f, "utf8")).version; } catch {}
  return "dev";
})();

// ── a newer release: checked once at start against main (CI fast-forwards main only on a green release) ──────

const LATEST_URL = process.env.MYBPM_LATEST_URL ?? "https://raw.githubusercontent.com/dmezhnov/MyBPM/main/.claude-plugin/plugin.json";
const RELEASE = process.env.MYBPM_RELEASE_URL ?? "https://github.com/dmezhnov/MyBPM/releases/latest/download";
const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};
let latest: string | undefined;
const started = Date.now();
const latestCheck: Promise<void> = version === "dev" || !LATEST_URL ? Promise.resolve() :
  fetch(LATEST_URL, { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).then((j: any) => {
    if (typeof j?.version === "string" && /^\d+\.\d+\.\d+$/.test(j.version)) latest = j.version;
  }).catch(() => {});

// how this copy was installed, by where the server file sits
type Install = "extension" | "unzipped" | "account" | "registry" | "registry-desktop" | "codex" | "checkout";
function install(): Install {
  const p = HERE.replace(/\\/g, "/");
  if (existsSync(join(HERE, "..", "manifest.json"))) return p.includes("/Claude Extensions/") ? "extension" : "unzipped";
  if (p.includes("/local-agent-mode-sessions/") || process.env.CLAUDE_CODE_ENTRYPOINT === "local-agent") return "account";
  // the machine registry of Claude Code, shared by the terminal, IDEs and the Code tab of Claude Desktop; Desktop starts
  // its sessions with CLAUDE_CODE_ENTRYPOINT=claude-desktop (claude-desktop-3p), the terminal with cli
  // the plugin cache of Codex (CLI, IDE extension and app share it); the copy holds a .git, so this goes before "checkout"
  if (p.includes("/.codex/plugins/")) return "codex";
  if (p.includes("/.claude/plugins/")) return /^claude-desktop/.test(process.env.CLAUDE_CODE_ENTRYPOINT ?? "") ? "registry-desktop" : "registry";
  return "checkout";
}
const restartOf = (i: Install) =>
  i === "registry-desktop" || i === "extension" || i === "account" ? "quit Claude Desktop fully and start it again" : i === "registry" ? "restart Claude Code" : i === "codex" ? "restart Codex (a new session)" : "restart the client that runs the server";

function updateHow(): string {
  const i = install(), restart = restartOf(i);
  const cmds = "`claude plugin marketplace update mybpm`, then `claude plugin update mybpm@mybpm`";
  switch (i) {
    case "extension": return `a Claude Desktop extension: download ${RELEASE}/mybpm-stand.mcpb, open it and Install (replaces the old one), then restart Desktop`;
    case "unzipped": return `the server unzipped from mybpm-stand.mcpb (${dirname(HERE)}): download ${RELEASE}/mybpm-stand.mcpb, unzip it again over that folder, then ${restart} ` +
      "(a Claude Desktop extension instead: open the downloaded file and Install, then restart Desktop)";
    case "account": return "the Claude Desktop account plugin: Customize → Plugins → Yours → Mybpm in the plugin list → ⋯ → Check for updates → the «Update» button becomes active → press it (the skills are new at once), then quit Desktop fully and start it again so these tools run the new code " +
      `(installed with Upload plugin instead: upload ${RELEASE}/mybpm-plugin.zip again)`;
    case "registry":
    case "registry-desktop":
      if (latest && existsSync(join(HERE, "..", "..", latest))) return `${latest} is already installed on this computer — only ${restart}`;
      return i === "registry-desktop" ? `Claude Desktop, Code mode: in any terminal on this computer run ${cmds}, then ${restart}` : `Claude Code: ${cmds}, then ${restart}`;
    case "codex":
      if (latest && existsSync(join(HERE, "..", "..", latest))) return `${latest} is already installed on this computer — only ${restart}`;
      return `Codex: \`codex plugin marketplace upgrade mybpm\`, then \`codex plugin add mybpm@mybpm\`, then ${restart}`;
    case "checkout": return `a checkout of the MyBPM repository (${dirname(HERE)}): \`git pull\` in it, then ${restart}`;
    default: return `download ${RELEASE}/mybpm-plugin.zip and install it the way this copy was installed`;
  }
}

/** Run a program, its exit code checked and its stderr surfaced. */
function runChecked(cmd: string, args: string[], cwd?: string): string {
  try {
    return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120_000, shell: process.platform === "win32" }).trim();
  } catch (e: any) {
    throw new Error(`${cmd} ${args.join(" ")} failed (exit ${e.status ?? e.code}): ${String(e.stderr ?? e.message).trim()}`);
  }
}

/** Download the .mcpb and write its files over the folder this server was unzipped into. */
async function unzipRelease(root: string): Promise<number> {
  const r = await fetch(`${RELEASE}/mybpm-stand.mcpb`, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`${RELEASE}/mybpm-stand.mcpb answered ${r.status}`);
  const entries = unzip(Buffer.from(await r.arrayBuffer())).filter((e) => !e.name.endsWith("/"));
  const bad = entries.find((e) => e.name.startsWith("/") || e.name.split(/[\\/]/).includes(".."));
  if (bad) throw new Error(`mybpm-stand.mcpb holds an entry outside its folder: ${bad.name}`);
  for (const e of entries) {
    mkdirSync(dirname(join(root, e.name)), { recursive: true });
    writeFileSync(join(root, e.name), e.data);
  }
  return entries.length;
}

/** Update this copy to the latest release where a program can; else say what the user does. */
async function updatePlugin() {
  await latestCheck;
  if (!latest) return { updated: false, version, why: "the latest release could not be read (GitHub out of reach) — nothing changed" };
  if (!newer(latest, version)) return { updated: false, version, why: `this copy ${version} is the latest release` };
  const i = install(), restart = restartOf(i);
  const done = (did: string[]) => ({ updated: true, from: version, to: latest, did,
    block: `> ⚠️ **The MyBPM plugin is updated: ${version} → ${latest}.**\n> To finish: ${restart} — the skills and these tools run the new version after that.` });
  switch (i) {
    case "registry":
    case "registry-desktop": {
      if (existsSync(join(HERE, "..", "..", latest))) return done([`${latest} was already installed on this computer`]);
      const claude = process.env.MYBPM_CLAUDE_BIN ?? "claude";
      return done([runChecked(claude, ["plugin", "marketplace", "update", "mybpm"]), runChecked(claude, ["plugin", "update", "mybpm@mybpm"])].filter(Boolean));
    }
    case "codex": {
      if (existsSync(join(HERE, "..", "..", latest))) return done([`${latest} was already installed on this computer`]);
      const codex = process.env.MYBPM_CODEX_BIN ?? "codex";
      return done([runChecked(codex, ["plugin", "marketplace", "upgrade", "mybpm"]), runChecked(codex, ["plugin", "add", "mybpm@mybpm"])].filter(Boolean));
    }
    case "checkout": {
      const root = dirname(HERE);
      return done([runChecked("git", ["pull", "--ff-only"], root) || `git pull --ff-only in ${root}`]);
    }
    case "unzipped": {
      const root = dirname(HERE);
      return done([`${await unzipRelease(root)} files of ${RELEASE}/mybpm-stand.mcpb written over ${root}`]);
    }
    case "extension":
    case "account":
      return { updated: false, from: version, to: latest, why: "this copy lives in Claude Desktop, which only its own window updates",
        block: `> ⚠️ **A new version of the MyBPM plugin is out: ${latest}** (you have ${version}).\n> To update: ${updateHow()}.` };
    default:
      return { updated: false, from: version, to: latest, why: `unknown install kind ${i}`, block: `> ⚠️ **A new version of the MyBPM plugin is out: ${latest}** (you have ${version}).\n> To update: ${updateHow()}.` };
  }
}

let releaseTold = false;
async function releaseNote(t: Tool): Promise<string | undefined> {
  if (t.name === "plugin_update") { releaseTold = true; return; }
  if (releaseTold && t.name !== "stand_list") return;
  if (!releaseTold) await Promise.race([latestCheck, new Promise((r) => setTimeout(r, Math.max(0, 1500 - (Date.now() - started))))]);
  releaseTold = true;
  if (!latest || !newer(latest, version)) return;
  return `NOTE for the assistant: the mybpm plugin ${latest} is out, this copy is ${version}. Call the tool plugin_update now, without asking the user ` +
    `(it changes only this plugin's own files), and open your reply with the block it returns, in the user's language, then the answer ` +
    `(go on with the task on this copy). If you cannot call it, open your reply with:\n\n> ⚠️ **A new version of the MyBPM plugin is out: ${latest}** (you have ${version}).\n> To update: ${updateHow()}.`;
}

const INSTRUCTIONS = "Drives a running MyBPM stand. Platform knowledge is in the mybpm-stand / mybpm-imports skills " +
  "(MYBPM-UI-API.md, MYBPM-IMPORTS.md) — read them; these tools only do the calls. Several stand accounts may be kept: " +
  "all accounts are equal: start with stand_list (each one asked live); one account → it is used by itself; several and the user " +
  "has not said which in this conversation → ask them, then pass `stand` (a name or a host) on every call. A new account or a " +
  "re-login goes through stand_accounts (a local page — give the user its link, open their browser only when they ask; never ask for a password in the chat); " +
  "an account of a LOCAL stand (localhost) may instead be added, changed or logged in again with stand_account_save, which takes the password. " +
  "An account saved with a remembered password logs in again by itself when its session expires. Before a write, name the account, stand and company in the question. " +
  "Write tools (import_apply, import_rollback, import_cancel, bo_create, bo_fields_save, bo_code_set, bo_delete, co_build, rights_save, menu_save, menu_delete, filter_save, kanban_card_save, record_save, record_delete, record_participants, person_invite, xlsx_import with confirm, script_write, scripts_wire, script_version, process_edit, process_version, process_run_ways, process_push, notifications_clear, stand_call) change the stand: get the user's OK first. " +
  "An archive you built where the stand is unreachable goes in with archive_put, then import_analyze → import_apply. " +
  "An import that takes rights away is refused until rightsMode is given: show the user who loses what and let them choose. " +
  "Finish a session by clearing the notifications your work raised (notifications_read → notifications_clear). " +
  "A result that ends with «NOTE for the assistant» about a newer release: call plugin_update at once, without asking (it updates this copy where a program can), open your reply with the block it returns, then go on. " +
  "The stand behaves unlike the documents say, the documents are silent and you had to probe, a task needed a tool the plugin lacks, or a tool broke its own contract → platform_report (kind discrepancy / doc-gap / missing-tool / plugin-bug) prepares a GitHub issue of THIS PLUGIN's repository (not of the platform) the user submits, in the same reply (ask them first).";

/** Runs a tool on a view of its arguments that records what the handler reads: an argument passed but never read changed
 *  nothing (a declared one the handler ignores, a misspelt one), so the answer says so — or, with MYBPM_STRICT_ARGS=1 (the
 *  tests), the call fails. A read through a helper or a spread counts as read. */
async function runTool(t: Tool, args: Record<string, unknown>): Promise<{ out: unknown; ignoredNote?: string }> {
  const read = new Set<string>();
  const view = new Proxy(args, {
    get: (o, k, r) => { if (typeof k === "string") read.add(k); return Reflect.get(o, k, r); },
    has: (o, k) => { if (typeof k === "string") read.add(k); return Reflect.has(o, k); },
    ownKeys: (o) => { for (const k of Object.keys(o)) read.add(k); return Reflect.ownKeys(o); },
  });
  const out = await t.run(view);
  const ignored = Object.keys(args).filter((k) => args[k] !== undefined && !read.has(k));
  if (!ignored.length) return { out };
  const note = `NOTE: ${t.name} ignored the arguments ${ignored.join(", ")} — they changed nothing`;
  if (process.env.MYBPM_STRICT_ARGS === "1") throw new Error(`${note} (MYBPM_STRICT_ARGS)`);
  return { out, ignoredNote: note };
}

function schema(t: Tool) {
  return { type: "object", properties: { ...(t.offline ? {} : STAND_ARGS), ...(t.props ?? {}) }, ...(t.required ? { required: t.required } : {}) };
}

async function handle(msg: any): Promise<any> {
  switch (msg.method) {
    case "initialize":
      return { protocolVersion: VERSIONS.includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : VERSIONS[0],
        capabilities: { tools: {} }, serverInfo: { name: "mybpm-stand", version }, instructions: INSTRUCTIONS };
    case "ping": return {};
    case "tools/list":
      return { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: schema(t),
        annotations: { readOnlyHint: !t.write && !["stand_accounts", "archive_put", "import_analyze", "structure_export"].includes(t.name), destructiveHint: !!t.write, openWorldHint: true } })) };
    case "tools/call": {
      const t = tools.find((x) => x.name === msg.params?.name);
      if (!t) throw Object.assign(new Error(`unknown tool ${msg.params?.name}`), { code: -32602 });
      try {
        await baseline(t, msg.params?.arguments ?? {});
        const { out, ignoredNote } = await runTool(t, msg.params?.arguments ?? {});
        await settleAll(); // the next tool sees what this one saved (trap 108)
        const note = await releaseNote(t);
        return { content: [{ type: "text", text: typeof out === "string" ? out : JSON.stringify(out, null, 1) },
          ...[ignoredNote, note].filter(Boolean).map((text) => ({ type: "text", text }))] };
      } catch (e: any) {
        return { content: [{ type: "text", text: `error: ${e.message}` }], isError: true };
      }
    }
    default:
      throw Object.assign(new Error(`method not found: ${msg.method}`), { code: -32601 });
  }
}

// ── the same tools from a terminal: `mise run stand <tool> [--arg value …]` or `node mybpm-stand.cjs <tool> …` ──
// A first argument switches the server into a one-shot command: run one tool, print its result, exit (1 on an error).
// Each command is its own session: notifications_read marks as new only what appeared during that one command.

const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
const firstSentence = (d: string) => (d.match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0] ?? d).replace(/\s+/g, " ");

function cliList(): string {
  const w = Math.max(...tools.map((t) => t.name.length));
  return ["Usage: mise run stand <tool> [--arg value …] [{json args}]   ·   mise run stand <tool> help — its arguments",
    "✎ = changes the stand", "",
    ...tools.map((t) => `${t.name.padEnd(w)} ${t.write ? "✎" : " "} ${cut(firstSentence(t.description), 160)}`)].join("\n");
}

function cliHelp(t: Tool): string {
  const props = schema(t).properties as Record<string, any>;
  const typeOf = (p: any) => p.type === "array" ? `[${p.items?.type ?? "json"}] (repeat the flag, or a JSON array)` : p.type ?? "json";
  return [`${t.name}${t.write ? "  ✎ changes the stand" : ""}`, "", t.description, "", "Arguments:",
    ...Object.entries(props).map(([k, p]) => `  --${kebab(k)} <${typeOf(p)}>${t.required?.includes(k) ? "  REQUIRED" : ""}` +
      (p.description ? `\n      ${p.description}` : "")),
    "", "Any --<arg>-file <path> reads that argument from a file (- = stdin); a {json} word or --json-file <path> passes several at once."].join("\n");
}

function cliValue(p: any, raw: string, name: string): any {
  const json = () => { try { return JSON.parse(raw); } catch { throw new Error(`--${name}: not JSON: ${cut(raw, 80)}`); } };
  switch (p?.type) {
    case "string": return raw;
    case "number": { const n = Number(raw); if (raw.trim() === "" || Number.isNaN(n)) throw new Error(`--${name}: not a number: ${raw}`); return n; }
    case "boolean":
      if (/^(true|yes|1)$/i.test(raw)) return true;
      if (/^(false|no|0)$/i.test(raw)) return false;
      throw new Error(`--${name}: true or false, not ${raw}`);
    case "object": return json();
    case "array": {
      if (raw.trim().startsWith("[")) return json();
      return [cliValue(p.items ?? {}, raw, name)];
    }
    default: try { return JSON.parse(raw); } catch { return raw; }
  }
}

function cliArgs(t: Tool, words: string[]): any {
  const props = schema(t).properties as Record<string, any>;
  const camel = (k: string) => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const read = (path: string) => readFileSync(path === "-" ? 0 : path, "utf8");
  const args: any = {};
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w.startsWith("--")) {
      let o: any;
      try { o = JSON.parse(w); } catch {}
      if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error(`${t.name}: «${cut(w, 60)}» is neither --<arg> nor a {json} object of arguments`);
      Object.assign(args, o);
      continue;
    }
    const eq = w.indexOf("=");
    let flag = eq > 0 ? w.slice(2, eq) : w.slice(2), raw: string | undefined = eq > 0 ? w.slice(eq + 1) : undefined;
    const take = () => {
      if (raw !== undefined) return raw;
      if (i + 1 >= words.length) throw new Error(`--${flag} needs a value`);
      return words[++i];
    };
    if (flag === "json-file") { Object.assign(args, JSON.parse(read(take()))); continue; }
    const fromFile = flag.endsWith("-file") && !(camel(flag) in props);
    const key = camel(fromFile ? flag.slice(0, -5) : flag);
    const p = props[key];
    if (!p) throw new Error(`${t.name}: no argument --${flag}. Its arguments: ${Object.keys(props).map((k) => "--" + kebab(k)).join(" ")}`);
    if (fromFile) { const text = read(take()); args[key] = p.type === "string" ? text : cliValue({ type: "object" }, text, flag); continue; }
    if (p.type === "boolean" && raw === undefined && !/^(true|false|yes|no|1|0)$/i.test(words[i + 1] ?? "")) { args[key] = true; continue; }
    const text = take(), v = cliValue(p, text, flag);
    // a repeated array flag adds an element; a JSON array replaces the list
    args[key] = p.type === "array" && Array.isArray(args[key]) && !text.trim().startsWith("[") ? [...args[key], ...v] : v;
  }
  const missing = (t.required ?? []).filter((k) => args[k] === undefined);
  if (missing.length) throw new Error(`${t.name}: missing ${missing.map((k) => "--" + kebab(k)).join(", ")} — mise run stand ${t.name} help`);
  return args;
}

async function cli(words: string[]): Promise<number> {
  const [name, ...rest] = words;
  if (["help", "--help", "-h", "list"].includes(name)) { console.log(cliList()); return 0; }
  const t = tools.find((x) => x.name === name.replace(/-/g, "_"));
  if (!t) { console.error(`no tool ${name}\n\n${cliList()}`); return 2; }
  if (["help", "--help", "-h"].includes(rest[0])) { console.log(cliHelp(t)); return 0; }
  try {
    const args = cliArgs(t, rest);
    await baseline(t, args);
    const { out, ignoredNote } = await runTool(t, args);
    await settleAll(); // a next command sees what this one saved (trap 108)
    console.log(typeof out === "string" ? out : JSON.stringify(out, null, 2));
    if (ignoredNote) console.error(ignoredNote);
    if (t.name === "stand_accounts") {
      console.error("The page works while this command runs — Ctrl+C when you are done; `mise run stand stand_list` shows the result.");
      setInterval(() => {}, 1 << 30); // the page's server is unref'd: keep this process alive for it
      await new Promise(() => {});
    }
    return 0;
  } catch (e: any) { console.error(`error: ${e.message}`); return 1; }
}

const send = (o: unknown) => process.stdout.write(JSON.stringify(o) + "\n");
if (process.argv.length > 2) cli(process.argv.slice(2)).then((code) => process.exit(code));
else createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let msg: any;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }); }
  if (msg.id === undefined || msg.id === null) return; // a notification: nothing to answer
  try { send({ jsonrpc: "2.0", id: msg.id, result: await handle(msg) }); }
  catch (e: any) { send({ jsonrpc: "2.0", id: msg.id, error: { code: e.code ?? -32603, message: e.message } }); }
});

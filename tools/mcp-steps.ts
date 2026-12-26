// The rows of an MCP test - [tool, arguments, check of its answer] - run one after another through tools/mcp-client.bun.ts against a mock
// stand of their own (tools/mock-stand.bun.ts). Used by the tasks test-mcp and test-import-modes of mise.toml.
import { $ } from "bun";

export type Check = ((r: any) => boolean) & { refusal?: true };
export type Step = [tool: string, args: unknown, ok: Check];

/** The check of a row whose answer must be an error that names all of these. */
export const refused = (...names: RegExp[]): Check => Object.assign((r: any) => names.every((x) => x.test(String(r))), { refusal: true as const });

/** A mock stand on `port`, and the environment of an MCP server logged in to it. `own` = the folder, under the current one, of its home,
 *  secrets and request log; `latency` = how long it holds a request, ms: only a check of the requests in flight needs them to overlap. */
export async function mockStand(own: string, port: number, latency = 15) {
  const home = `${process.cwd()}/${own}`, stand = `http://127.0.0.1:${port}`;
  await $`mkdir -p ${own}/home`.quiet();
  const mock = Bun.spawn(["bun", "tools/mock-stand.bun.ts", `${own}/requests.jsonl`],
    { env: { ...Bun.env, PORT: String(port), MOCK_MCP: "1", MOCK_SETTLE_MS: "300", MOCK_LATENCY_MS: String(latency) }, stdout: "ignore" });
  for (let i = 0; !(await fetch(`${stand}/max-in-flight`).then((r) => r.ok, () => false)); i++) {
    if (mock.exitCode !== null || i > 100) { mock.kill(); throw new Error(`the mock stand does not answer on ${stand} (exit code ${mock.exitCode})`); }
    await Bun.sleep(100);
  }
  return { stop: () => mock.kill(), env: { ...Bun.env, HOME: `${home}/home`, MYBPM_STAND: stand, MYBPM_TOKEN: "mock-token", MYBPM_LOGIN: "admin@mock",
    MYBPM_LATEST_URL: `${stand}/latest/plugin.json`, MYBPM_ES_WAIT_MS: "2000", MYBPM_SETTLE_MS: "400", MYBPM_STRICT_ARGS: "1", MYBPM_SECRETS_FILE: `${home}/secrets.json` } };
}

/** Compares the answers with the rows, prints each one that differs and answers how many do. An error is right only in a row that expects it:
 *  its check is `refused(…)`, or (the older rows) the error has the words of `known`. */
export function judge(label: string, steps: Step[], report: any[], known?: RegExp): number {
  let bad = 0;
  steps.forEach(([tool, , ok], i) => {
    const got = report[i];
    let pass = false;
    try { pass = !!got && (got.isError ? !!ok.refusal || !!known?.test(JSON.stringify(got.result)) : !ok.refusal) && ok(got.result); } catch {}
    if (pass) return;
    bad++;
    console.error(`${label} step ${i + 1} ${tool}: ${JSON.stringify(got?.result)?.slice(0, 300)}${got?.result?.notes ? `\n  notes: ${JSON.stringify(got.result.notes)}` : ""}`);
  });
  if (report.length !== steps.length) { bad++; console.error(`${label}: ${report.length}/${steps.length} steps answered`); }
  return bad;
}

/** Runs the rows on a mock stand of their own under the runtime `rt`; answers the number of failures. */
export async function runSteps(label: string, steps: Step[], rt: string, own: string, port: number): Promise<number> {
  const { env, stop } = await mockStand(own, port, 1);
  try {
    const r = await $`bun tools/mcp-client.bun.ts call ${steps.flatMap(([tool, args]) => [tool, JSON.stringify(args)])} --runtime ${rt} --json`.env(env).nothrow().quiet();
    const bad = judge(label, steps, JSON.parse(r.stdout.toString() || "[]"));
    if (bad && r.stderr.length) console.error(r.stderr.toString());
    return bad;
  } finally { stop(); }
}

/** Runs independent parts at the same time, each on a mock stand of its own: ports from `port` up, folders under `own`. */
export async function runParts(label: string, parts: Record<string, Step[]>, rt: string, own: string, port: number): Promise<number> {
  const bad = await Promise.all(Object.entries(parts).map(([name, steps], i) => runSteps(`${label}, ${name} (${rt})`, steps, rt, `${own}/${i}`, port + i)));
  return bad.reduce((sum, n) => sum + n, 0);
}

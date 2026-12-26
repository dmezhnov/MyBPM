/** Runs mise tasks that share no folder at the same time; each one's output is printed whole when it ends, so the logs do not mix.
 *  Answers whether every one succeeded. */
export async function together(tasks: string[]): Promise<boolean> {
  const ends = await Promise.all(tasks.map(async (task) => {
    const t0 = Date.now(), p = Bun.spawn(["mise", "run", task], { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    const [out, err, code] = await Promise.all([p.stdout.text(), p.stderr.text(), p.exited]);
    console.log(`--- ${task}: ${code ? `FAILED, exit ${code}` : "passed"}, ${Math.round((Date.now() - t0) / 1000)} s\n${out}${err}`.trimEnd());
    return code === 0;
  }));
  return ends.every(Boolean);
}

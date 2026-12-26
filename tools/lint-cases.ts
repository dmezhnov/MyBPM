/**
 * "One change - one line" cases of the form lint (MYBPM-IMPORTS.md 0.10): a real export of tools/fixtures with one change,
 * the lines the change must add to the lint's output and the ones it must take away. The sets are tools/lint-key-cases.ts,
 * tools/lint-kind-cases.ts, tools/lint-rights-cases.ts and tools/lint-report-cases.ts; tools/lint-archive.test.ts checks them on the JavaScript lint, tools/lint-parity.bun.ts
 * runs the same cases through both lints.
 */
import { FIXTURES as KEYS, keyCases } from "./lint-key-cases.ts";
import { kindCases } from "./lint-kind-cases.ts";
import { FIXTURES as REPORTS, reportCases } from "./lint-report-cases.ts";
import { FIXTURES as RIGHTS, rightsCases } from "./lint-rights-cases.ts";

export const FIXTURES: string[] = [...RIGHTS, ...REPORTS, ...KEYS];
export const lintCases = async () => [...await rightsCases(), ...await reportCases(), ...await keyCases(), ...await kindCases()];

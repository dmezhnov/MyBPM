#!/usr/bin/env python3
# The Python side of tools/lint-script-parity.bun.ts: one case per stdin line {"text", "spec"}, one line out per case:
# {"out": <lint text>} or {"err": <exception>}. Not run by hand.
#   python3 tools/lint-script-parity-runner.py <MYBPM-IMPORTS.md>  < cases.jsonl
import json
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ inside the skill folder: skills-zip packs every file there
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "skills", "mybpm-imports", "scripts"))
import lint_script as ls  # noqa: E402

sys.setrecursionlimit(20000)
doc = open(sys.argv[1], encoding="utf-8").read()
for line in sys.stdin:
    c = json.loads(line)
    try:
        res = {"out": ls.report(ls.lint_script(c["text"], doc, c["spec"]))}
    except Exception as e:  # noqa: BLE001 — any crash is a parity failure the harness reports
        res = {"err": f"{type(e).__name__}: {e}"}
    sys.stdout.write(json.dumps(res) + "\n")

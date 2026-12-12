#!/usr/bin/env python3
"""Checks that the regression jobs of the CI workflow still run every check, and every part of the
checks that are split over several jobs.

Usage: check_ci_coverage.py [path of ci.yml]     (needs PyYAML; the default is .github/workflows/ci.yml)

The browser harness runs as several parallel jobs (`regression-*` in `ci.yml`). Splitting has one
failure that nothing else would notice: a check or a part of a check that is in no job any more.
This script reads the workflow and fails when
- a script that a job runs does not exist;
- a part of `check_i18n.py` (its `PARTS` table) is in no shard of the string-table job, in two, or
  is not a part at all;
- `check_persian.py` does not run exactly once at each size (`--only desktop`, `--only phone`) and
  once for the rest (`--only rest`);
- `verify.py` does not run the parts fixtures, solo and vs once on each build, and the screenshot
  part once;
- a check of the list below is run in no job or in two;
- a job that runs a check that needs Node and the npm packages does not ask for them.

To add a check: put it in a job of `ci.yml` and in `RUN_ONCE` below.
Exit 0 = pass.
"""

import collections
import pathlib
import re
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
DEFAULT_WORKFLOW = ROOT / ".github/workflows/ci.yml"
HARNESS = ROOT / "tests/harness"
SETUP_ACTION = "./.github/actions/harness"

MULTI_FILE = "builds/dist"
SINGLE_FILE = "builds/dist-single/TetriZZ.html"

# Checks that run once, whole, in exactly one job. (verify.py, check_i18n.py and check_persian.py are
# handled by their parts below.)
RUN_ONCE = [
    "check_network_config.py",
    "check_offline_site.py",
    "check_update_flow.py",
    "check_relay_handshake.py",
    "check_relay_room.py",
    "check_relay_leave.py",
    "check_relay_join_errors.py",
    "check_backend_pick.py",
    "check_ui_smoke.py",
    "check_settings_io.py",
    "check_dialogs.py",
    "check_keyboard_nav.py",
    "check_a11y.py",
    "check_language_picker.py",
    "check_rtl_layout.py",
]

# Checks that build the page themselves or read node_modules.
NEEDS_NODE = ["check_update_flow.py", "check_language_picker.py", "check_a11y.py"]

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + ((" - " + detail) if detail and not ok else ""))


def i18n_parts():
    """The parts of check_i18n.py, read from its PARTS table."""
    source = (HARNESS / "check_i18n.py").read_text()
    start = source.index("PARTS = {")
    block = source[start : source.index("\n}", start)]
    return re.findall(r'^\s+"(\w+)":', block, re.M)


def regression_jobs(workflow):
    return {name: job for name, job in workflow["jobs"].items() if name.startswith("regression-")}


def run_lines(job):
    """Every line of every `run` step of a job, with a shell line continuation joined."""
    lines = []
    for step in job.get("steps", []):
        if "run" in step:
            lines.extend(step["run"].replace("\\\n", " ").splitlines())
    return lines


def main(workflow_path):
    workflow = yaml.safe_load(pathlib.Path(workflow_path).read_text())
    jobs = regression_jobs(workflow)
    check("the workflow has regression jobs", bool(jobs), "no job named regression-*")
    lines = {name: run_lines(job) for name, job in jobs.items()}
    every_line = [line for per_job in lines.values() for line in per_job]

    # 1. Scripts exist.
    referenced = sorted({m.group(1) for line in every_line for m in re.finditer(r"tests/harness/([\w.]+\.(?:py|sh|mjs))", line)})
    missing = [name for name in referenced if not (HARNESS / name).exists()]
    check("every script a regression job runs exists (%d)" % len(referenced), not missing, "missing: " + ", ".join(missing))

    # 2. String table: every part in exactly one shard.
    wanted = i18n_parts()
    check("check_i18n.py lists its parts (%d)" % len(wanted), len(wanted) >= 2 and len(set(wanted)) == len(wanted), str(wanted))
    shards = []
    for name, job in jobs.items():
        if any("check_i18n.py" in line for line in lines[name]):
            include = job.get("strategy", {}).get("matrix", {}).get("include", [])
            shards.extend(str(entry.get("parts", "")).split() for entry in include)
            runs = "\n".join(lines[name])
            check("%s: check_i18n.py runs through --part" % name, "--part" in runs and "$PARTS" in runs, "it must loop over $PARTS and pass --part")
    placed = collections.Counter(part for shard in shards for part in shard)
    check("string table: every part is in a shard", not [p for p in wanted if p not in placed], "missing: " + ", ".join(p for p in wanted if p not in placed))
    check("string table: no part is in two shards", not [p for p, n in placed.items() if n > 1], "twice: " + ", ".join(p for p, n in placed.items() if n > 1))
    check("string table: every part in a shard exists", not [p for p in placed if p not in wanted], "unknown: " + ", ".join(p for p in placed if p not in wanted))

    # 3. Persian: desktop, phone and the rest, once each.
    persian = collections.Counter()
    for line in every_line:
        if "check_persian.py" in line:
            found = re.search(r"--only\s+(\w+)", line)
            persian[found.group(1) if found else "(whole)"] += 1
    check("Persian: desktop, phone and the rest run once each, and nothing else", persian == collections.Counter({"desktop": 1, "phone": 1, "rest": 1}), str(dict(persian)))

    # 4. verify.py: three parts on each build, the screenshots once on the single file.
    verify = collections.Counter()
    for line in every_line:
        if "verify.py" not in line:
            continue
        target = re.search(r"verify\.py\s+(\S+)", line).group(1)
        loop = re.match(r"\s*for part in ([\w ]+);", line)
        if loop:
            for part in loop.group(1).split():
                verify[(target, part)] += 1
        else:
            part = re.search(r"--part\s+(\w+)", line)
            verify[(target, part.group(1) if part else "(whole)")] += 1
    expected = collections.Counter({(t, p): 1 for t in (MULTI_FILE, SINGLE_FILE) for p in ("fixtures", "solo", "vs")})
    expected[(SINGLE_FILE, "screens")] = 1
    check("verify.py: fixtures, solo and vs on both builds, screens on the single file, once each", verify == expected, "found %s" % dict(verify))

    # 5. The checks that run whole: once each.
    for name in RUN_ONCE:
        count = sum(1 for line in every_line if name in line)
        check("%s runs once" % name, count == 1, "runs %d times" % count)

    # 6. Node where it is needed.
    for name, job in jobs.items():
        needs_node = [script for script in NEEDS_NODE if any(script in line for line in lines[name])]
        if not needs_node:
            continue
        setups = [step for step in job.get("steps", []) if step.get("uses") == SETUP_ACTION]
        asked = bool(setups) and str(setups[0].get("with", {}).get("node", "false")).lower() == "true"
        check("%s: asks for Node (%s)" % (name, ", ".join(needs_node)), asked, "the setup step needs `with: node: \"true\"`")

    ok = all(results)
    print("ci coverage: " + ("PASS" if ok else "FAIL (%d)" % results.count(False)))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_WORKFLOW))

#!/usr/bin/env python3
"""check_skill_up.py — skill-up 行为基线门禁（PR 级）。

执行（skill-up run，贵且非确定）留在本地/发版；本脚本只做确定性对比：
1. changed-skills 强制证据：改了带 evals/eval.yaml 技能的行为面
   （SKILL.md / references/ / scripts/），PR 必须附带覆盖该技能的
   skill-up-*.json 结果（cases 或带非空 reason 的 excluded 显式豁免），否则红。
   技能集合取工作区与 merge-base 的并集，同 PR 删 eval.yaml 不能脱离证据门。
2. 防自比机械化：新结果对 merge-base 上的旧 gate 文件对比，而非工作区的
   gate——基线与结果同 commit 更新也不能拿当前和当前自比。
3. 回归口径：case PASS->FAIL 即红；pass_rate 下降但仍 PASS 只警告（引擎
   非确定性）；engine/judge_model 漂移即红；空 cases 的纯反馈文件不参与对比。
4. gate 文件更新：删 case 必须在 excluded 里带原因；非 PASS 不得入 gate；
   留任 case 的 pass_rate 暗降至少警告；engine 重锁必须是独立 PR（不夹带
   技能本体或新结果文件改动）。结构校验（含首次落地）绝对生效：非 PASS
   不入 gate、豁免须带原因、engine/judge 必须在场、同 key 不得两边挂。
5. 覆盖完备性（含首次落地）：每个 eval.yaml 启用的 case 必须出现在 gate 的
   cases 或 excluded 里；引用不存在的 case 文件同样判红，防“启用但永远不跑”。

用法:
  python evals/check_skill_up.py --base origin/main
退出码: 有回归或缺证据为 1, 否则 0。gate 文件: evals/results/skill-up-gate.json。
"""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

GATE_REL = "evals/results/skill-up-gate.json"
RESULTS_PREFIX = "evals/results/skill-up-"
CASE_ENTRY_RE = re.compile(r"^\s*-\s+['\"]?(evals/cases/[^\s#'\"]+\.ya?ml)['\"]?\s*(?:#.*)?$", re.MULTILINE)
CASE_INLINE_RE = re.compile(r"^\s*files:\s*\[([^\]]*)\]", re.MULTILINE)
CASE_ID_RE = re.compile(r"^id:\s*['\"]?([^\s#'\"]+)['\"]?\s*(?:#.*)?$", re.MULTILINE)


def case_key(c):
    return (c["skill"], c["case"])


def is_result_file(path):
    return path.startswith(RESULTS_PREFIX) and path.endswith(".json") and path != GATE_REL


def behavior_skill(path):
    """从变更路径提取行为面被改的技能名；非行为面（evals/、assets/ 等）返回 None。"""
    parts = path.split("/")
    if len(parts) < 5 or parts[0] != "plugins" or parts[2] != "skills":
        return None
    skill = parts[3]
    if skill.endswith("-workspace"):
        return None
    rest = "/".join(parts[4:])
    if rest == "SKILL.md" or rest.startswith(("references/", "scripts/")):
        return skill
    return None


def compare_results(base_gate, results):
    """新运行结果对旧 gate 的回归判定。返回 (regressions, warnings)。"""
    regressions, warnings = [], []
    if not results.get("cases"):
        return regressions, warnings
    for field in ("engine", "judge_model"):
        if results.get(field) != base_gate.get(field):
            regressions.append(f"{field} drift: gate={base_gate.get(field)} results={results.get(field)}")
    base_map = {case_key(c): c for c in base_gate.get("cases", [])}
    for c in results["cases"]:
        key = case_key(c)
        before = base_map.get(key)
        if before is None:
            if c.get("result") != "PASS":
                warnings.append(f"new case not PASS: {key[0]}/{key[1]}")
            continue
        if before.get("result") == "PASS" and c.get("result") != "PASS":
            regressions.append(f"PASS->FAIL: {key[0]}/{key[1]}")
        elif c.get("pass_rate", 0) < before.get("pass_rate", 0):
            warnings.append(f"pass_rate drop (still PASS): {key[0]}/{key[1]} {before['pass_rate']} -> {c['pass_rate']}")
    return regressions, warnings


def check_gate_update(base_gate, new_gate, bodies_changed, results_changed):
    """gate 文件本身的更新审查：删 case 须登记原因，非 PASS 不得入 gate，重锁须独立 PR。
    留任 case 的 pass_rate 暗降至少警告（否则棘轮被悄悄拉低）。返回 (regressions, warnings)。"""
    regressions, warnings = [], []
    base_map = {case_key(c): c for c in base_gate.get("cases", [])}
    new_map = {case_key(c): c for c in new_gate.get("cases", [])}
    excluded = {case_key(e): e.get("reason", "") for e in new_gate.get("excluded", [])}
    for key, before in sorted(base_map.items()):
        after = new_map.get(key)
        if after is None:
            if not excluded.get(key):
                regressions.append(f"case removed without excluded reason: {key[0]}/{key[1]}")
            continue
        if before.get("result") == "PASS" and after.get("result") != "PASS":
            regressions.append(f"gate lowered PASS->FAIL: {key[0]}/{key[1]}")
        elif after.get("pass_rate", 0) < before.get("pass_rate", 0):
            warnings.append(f"gate pass_rate lowered: {key[0]}/{key[1]} {before['pass_rate']} -> {after['pass_rate']}")
    for key, c in sorted(new_map.items()):
        if key not in base_map and c.get("result") != "PASS":
            regressions.append(f"non-PASS case entered gate: {key[0]}/{key[1]}")
    engine_changed = (new_gate.get("engine"), new_gate.get("judge_model")) != (
        base_gate.get("engine"),
        base_gate.get("judge_model"),
    )
    if engine_changed and (bodies_changed or results_changed):
        regressions.append("engine/judge re-lock must be a dedicated PR (no skill-body or results changes)")
    return regressions, warnings


def enabled_cases(repo):
    """每个技能 eval.yaml 启用的 (skill, case) 集合，外加缺失的 case 文件。

    case 名以文件内 `id:` 为准，缺失时退回文件名 stem。支持块列表与行内列表，
    条目可带引号或行尾注释。启用但不在 gate/excluded 的用例会被主流程判红，
    防止“写了 case、永远不会跑”的假覆盖。
    """
    enabled, missing = set(), []
    for cfg in (repo / "plugins").glob("*/skills/*/evals/eval.yaml"):
        skill = cfg.parent.parent.name
        if skill.endswith("-workspace"):
            continue
        text = cfg.read_text(encoding="utf-8")
        entries = list(CASE_ENTRY_RE.findall(text))
        for inline in CASE_INLINE_RE.findall(text):
            entries.extend(item.strip().strip("'\"") for item in inline.split(",") if item.strip())
        for rel in entries:
            case_file = cfg.parent.parent / rel
            if not case_file.exists():
                missing.append((skill, rel))
                continue
            match = CASE_ID_RE.search(case_file.read_text(encoding="utf-8"))
            enabled.add((skill, match.group(1) if match else Path(rel).stem))
    return enabled, missing


def coverage_from_results(docs, allowed_keys=None):
    """cases 直接算覆盖；excluded 必须带非空 reason 才算显式豁免（防编造条目绕过）。

    allowed_keys 给定时，只统计落在“已启用 case 或 gate 已登记豁免”里的键，
    防止用一个不存在的 case（或编造的 excluded）覆盖整个技能。
    """
    covered = set()
    for doc in docs:
        for c in doc.get("cases", []):
            if allowed_keys is None or case_key(c) in allowed_keys:
                covered.add(c["skill"])
        for e in doc.get("excluded", []):
            if not str(e.get("reason") or "").strip():
                continue
            if allowed_keys is None or case_key(e) in allowed_keys:
                covered.add(e["skill"])
    return covered


def check_gate_structure(gate_doc):
    """gate 文件的绝对结构校验（首次落地也跑）：非 PASS 不入 gate、豁免须带原因、
    engine/judge 必须在场、同 key 不得既 covered 又 excluded。"""
    regressions = []
    for field in ("engine", "judge_model"):
        if not str(gate_doc.get(field) or "").strip():
            regressions.append(f"gate missing {field}")
    cases = {case_key(c): c for c in gate_doc.get("cases", [])}
    excluded = {case_key(e): e for e in gate_doc.get("excluded", [])}
    for key, c in sorted(cases.items()):
        if c.get("result") != "PASS":
            regressions.append(f"non-PASS case in gate: {key[0]}/{key[1]}")
    for key, e in sorted(excluded.items()):
        if not str(e.get("reason") or "").strip():
            regressions.append(f"excluded without reason: {key[0]}/{key[1]}")
    for key in sorted(cases.keys() & excluded.keys()):
        regressions.append(f"case both covered and excluded: {key[0]}/{key[1]}")
    return regressions


def skills_needing_evidence(changed_files, skills_with_evals, covered):
    needing = set()
    for f in changed_files:
        skill = behavior_skill(f)
        if skill and skill in skills_with_evals:
            needing.add(skill)
    return sorted(needing - covered)


def git(repo, *args):
    # core.quotepath=false：非 ASCII 路径原样输出，否则中文路径被八进制转义后失配
    return subprocess.run(
        ["git", "-c", "core.quotepath=false", *args],
        cwd=repo,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    ).stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base", default="origin/main", help="对比基准 ref（CI 用 origin/main）")
    parser.add_argument("--repo-root", default=str(Path(__file__).resolve().parent.parent))
    args = parser.parse_args()
    repo = Path(args.repo_root)

    merge_base = git(repo, "merge-base", args.base, "HEAD").strip()
    status_lines = git(repo, "diff", "--name-status", "--no-renames", merge_base, "HEAD").splitlines()
    status = {}
    for line in status_lines:
        if line.strip():
            s, _, p = line.partition("\t")
            status[p] = s
    changed = list(status)

    try:
        base_gate = json.loads(git(repo, "show", f"{merge_base}:{GATE_REL}"))
    except subprocess.CalledProcessError:
        base_gate = None
    gate_path = repo / GATE_REL
    new_gate = json.loads(gate_path.read_text(encoding="utf-8")) if gate_path.exists() else None

    results_docs = []
    for f in changed:
        path = repo / f
        if is_result_file(f) and path.exists():
            results_docs.append((f, json.loads(path.read_text(encoding="utf-8"))))

    # 技能集合取工作区 ∪ merge-base：同 PR 删 eval.yaml 不能使技能脱离证据门
    skills_with_evals = {
        p.name
        for p in (repo / "plugins").glob("*/skills/*")
        if p.is_dir() and not p.name.endswith("-workspace") and (p / "evals" / "eval.yaml").exists()
    }
    for f in git(repo, "ls-tree", "-r", "--name-only", merge_base, "--", "plugins/").splitlines():
        parts = f.split("/")
        if len(parts) == 6 and parts[2] == "skills" and parts[4:] == ["evals", "eval.yaml"]:
            skills_with_evals.add(parts[3])
    bodies_changed = bool({behavior_skill(f) for f in changed} - {None})

    regressions, warnings = [], []
    for f, s in status.items():
        if s == "D" and is_result_file(f):
            warnings.append(f"results file deleted: {f}")
    enabled, missing_cases = enabled_cases(repo)
    for skill, rel in sorted(missing_cases):
        regressions.append(f"eval.yaml references missing case file: {skill}/{rel}")
    covered_keys = set()
    if new_gate is not None:
        regressions.extend(check_gate_structure(new_gate))
        for c in new_gate.get("cases", []):
            if not list((repo / "plugins").glob(f"*/skills/{c['skill']}/evals/cases/{c['case']}.yaml")):
                warnings.append(f"gate case has no case file (stale key): {c['skill']}/{c['case']}")
        covered_keys = {case_key(c) for c in new_gate.get("cases", [])}
        covered_keys |= {case_key(e) for e in new_gate.get("excluded", [])}
    for skill, case in sorted(enabled - covered_keys):
        regressions.append(f"enabled case missing from gate/excluded: {skill}/{case}")
    if base_gate is None:
        print("note: no gate file at merge-base; regression comparison skipped (first landing)")
    else:
        if new_gate is None:
            regressions.append("gate file deleted")
        for f, doc in results_docs:
            regs, warns = compare_results(base_gate, doc)
            regressions.extend(f"{f}: {r}" for r in regs)
            warnings.extend(f"{f}: {w}" for w in warns)
        if GATE_REL in changed and new_gate is not None:
            regs, warns = check_gate_update(base_gate, new_gate, bodies_changed, bool(results_docs))
            regressions.extend(regs)
            warnings.extend(warns)

    covered = coverage_from_results([doc for _, doc in results_docs], enabled | covered_keys)
    for skill in skills_needing_evidence(changed, skills_with_evals, covered):
        regressions.append(
            f"skill '{skill}' behavior changed without skill-up evidence"
            " (commit a skill-up-*.json covering it, cases or excluded with reason)"
        )

    for w in warnings:
        print(f"WARN: {w}")
    if regressions:
        print("REGRESSION:")
        for r in regressions:
            print(f"  - {r}")
        return 1
    print("OK: skill-up gate 无回归")
    return 0


if __name__ == "__main__":
    sys.exit(main())

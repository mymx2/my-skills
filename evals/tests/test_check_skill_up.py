"""check_skill_up 的单元测试。

锁定行为基线门禁的判定口径：PASS->FAIL 即红、pass_rate 下降但仍 PASS 只警告、
engine/judge 漂移即红、空 cases 纯反馈文件跳过、删 case 须登记原因、
重锁须独立 PR、changed-skills 缺证据即红。全部用合成字典，不碰真实 evals/runs。
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from check_skill_up import (  # noqa: E402
    behavior_skill,
    case_key,
    check_gate_structure,
    check_gate_update,
    compare_results,
    coverage_from_results,
    enabled_cases,
    is_result_file,
    skills_needing_evidence,
)


def gate(cases=None, excluded=None, engine="codebuddy", judge="openai/kimi-k3-1"):
    return {"engine": engine, "judge_model": judge, "cases": cases or [], "excluded": excluded or []}


def case(skill="check", name="incident-replay", result="PASS", rate=1.0):
    return {"skill": skill, "case": name, "passed": 4, "total": 4, "pass_rate": rate, "result": result}


def results(cases=None, excluded=None, engine="codebuddy", judge="openai/kimi-k3-1"):
    return gate(cases, excluded, engine, judge)


def test_case_key_and_result_file_detection():
    assert case_key(case()) == ("check", "incident-replay")
    assert is_result_file("evals/results/skill-up-2026-11-01.json")
    assert not is_result_file("evals/results/skill-up-gate.json")
    assert not is_result_file("evals/results/lexical-routing.json")


def test_pass_to_fail_is_regression():
    regs, _ = compare_results(gate([case()]), results([case(result="FAIL", rate=0.5)]))
    assert any("PASS->FAIL" in r for r in regs)


def test_pass_rate_drop_while_pass_is_warning_only():
    regs, warns = compare_results(gate([case(rate=1.0)]), results([case(rate=0.8)]))
    assert regs == []
    assert any("pass_rate drop" in w for w in warns)


def test_engine_and_judge_drift_is_regression():
    regs, _ = compare_results(gate([case()]), results([case()], engine="claude_code"))
    assert any("engine drift" in r for r in regs)
    regs, _ = compare_results(gate([case()]), results([case()], judge="other/model"))
    assert any("judge_model drift" in r for r in regs)


def test_empty_cases_feedback_file_skipped():
    regs, warns = compare_results(gate([case()]), results([], engine="other"))
    assert regs == [] and warns == []


def test_new_case_and_improvement_are_clean():
    regs, _ = compare_results(gate([case()]), results([case(), case(skill="write", name="new-one")]))
    assert regs == []
    regs, _ = compare_results(gate([case(result="FAIL", rate=0.5)]), results([case()]))
    assert regs == []


def test_gate_update_removed_case_needs_excluded_reason():
    base = gate([case()])
    regs, _ = check_gate_update(base, gate([]), False, False)
    assert any("without excluded reason" in r for r in regs)
    regs, _ = check_gate_update(
        base, gate([], [{"skill": "check", "case": "incident-replay", "reason": ""}]), False, False
    )
    assert regs
    clean = gate([], [{"skill": "check", "case": "incident-replay", "reason": "judge budget exceeded"}])
    regs, _ = check_gate_update(base, clean, False, False)
    assert regs == []


def test_gate_update_rejects_fail_entries_and_lowering():
    base = gate([case()])
    regs, _ = check_gate_update(base, gate([case(skill="write", name="x", result="FAIL")]), False, False)
    assert any("non-PASS" in r for r in regs)
    regs, _ = check_gate_update(base, gate([case(result="FAIL")]), False, False)
    assert any("lowered" in r for r in regs)


def test_gate_update_rate_lowering_warns():
    regs, warns = check_gate_update(gate([case(rate=1.0)]), gate([case(rate=0.5)]), False, False)
    assert regs == []
    assert any("gate pass_rate lowered" in w for w in warns)


def test_engine_relock_must_be_dedicated_pr():
    base = gate([case()])
    new = gate([case()], engine="claude_code")
    regs, _ = check_gate_update(base, new, False, False)
    assert regs == []
    regs, _ = check_gate_update(base, new, True, False)
    assert any("dedicated PR" in r for r in regs)
    regs, _ = check_gate_update(base, new, False, True)
    assert any("dedicated PR" in r for r in regs)


def test_exclusion_requires_nonempty_reason():
    assert coverage_from_results([results([], [{"skill": "ui", "case": "x", "reason": ""}])]) == set()
    assert coverage_from_results([results([], [{"skill": "ui", "case": "x"}])]) == set()
    assert coverage_from_results([results([], [{"skill": "ui", "case": "x", "reason": "no browser"}])]) == {"ui"}


def test_gate_structure_checks():
    assert check_gate_structure(gate([case()])) == []
    assert any("non-PASS" in r for r in check_gate_structure(gate([case(result="FAIL")])))
    assert any(
        "without reason" in r
        for r in check_gate_structure(gate([], [{"skill": "check", "case": "incident-replay", "reason": ""}]))
    )
    assert any("missing engine" in r for r in check_gate_structure(gate([case()], engine="")))
    contradictory = gate([case()], [{"skill": "check", "case": "incident-replay", "reason": "x"}])
    assert any("both covered and excluded" in r for r in check_gate_structure(contradictory))


def test_behavior_skill_path_parsing():
    assert behavior_skill("plugins/dyc/skills/check/SKILL.md") == "check"
    assert behavior_skill("plugins/dyc/skills/check/references/security-playbooks/db.md") == "check"
    assert behavior_skill("plugins/dyc/skills/check/scripts/run.py") == "check"
    assert behavior_skill("plugins/dyc/skills/check/evals/eval.yaml") is None
    assert behavior_skill("plugins/dyc/skills/check/assets/logo.png") is None
    assert behavior_skill("plugins/dyc/skills/check-workspace/SKILL.md") is None
    assert behavior_skill("evals/README.md") is None
    assert behavior_skill("AGENTS.md") is None


def test_changed_skills_evidence_requirement():
    changed = ["plugins/dyc/skills/check/SKILL.md", "plugins/dyc/skills/hunt/references/x.md"]
    with_evals = {"check", "hunt", "write"}
    assert skills_needing_evidence(changed, with_evals, set()) == ["check", "hunt"]
    covered = coverage_from_results(
        [results([case()]), results([], [{"skill": "hunt", "case": "x", "reason": "no browser"}])]
    )
    assert skills_needing_evidence(changed, with_evals, covered) == []
    # 无 eval.yaml 的技能不要求证据；evals 自身改动不触发
    assert skills_needing_evidence(["plugins/dyc/skills/forge/SKILL.md"], with_evals, set()) == []
    assert skills_needing_evidence(["plugins/dyc/skills/check/evals/cases/x.yaml"], with_evals, set()) == []


# ---- main() 端到端（临时 git 仓库，不碰真实 evals/runs） ----

import json  # noqa: E402
import subprocess  # noqa: E402

SCRIPT = Path(__file__).resolve().parent.parent / "check_skill_up.py"


def build_repo(tmp_path):
    def git(*args):
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True, text=True)

    def write(rel, text):
        p = tmp_path / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    git("init", "-b", "main")
    write("evals/results/skill-up-gate.json", json.dumps(gate([case(skill="demo")])))
    write(
        "plugins/dyc/skills/demo/evals/eval.yaml",
        "cases:\n  files:\n    - evals/cases/incident-replay.yaml\n",
    )
    write("plugins/dyc/skills/demo/evals/cases/incident-replay.yaml", "id: incident-replay\n")
    write("plugins/dyc/skills/demo/SKILL.md", "v1\n")
    git("add", ".")
    git("-c", "user.name=t", "-c", "user.email=t@x", "-c", "commit.gpgsign=false", "commit", "-m", "base")
    git("checkout", "-b", "feature")
    return git, write


def run_gate(tmp_path):
    return subprocess.run(
        [sys.executable, str(SCRIPT), "--base", "main", "--repo-root", str(tmp_path)],
        capture_output=True,
        text=True,
    )


def commit_all(git, msg="change"):
    git("add", ".")
    git("-c", "user.name=t", "-c", "user.email=t@x", "-c", "commit.gpgsign=false", "commit", "-m", msg)


def test_main_fail_result_blocks(tmp_path):
    git, write = build_repo(tmp_path)
    write("plugins/dyc/skills/demo/SKILL.md", "v2\n")
    write("evals/results/skill-up-2026-11-10.json", json.dumps(results([case(skill="demo", result="FAIL", rate=0.5)])))
    commit_all(git)
    proc = run_gate(tmp_path)
    assert proc.returncode == 1
    assert "PASS->FAIL" in proc.stdout


def test_main_missing_evidence_blocks(tmp_path):
    git, write = build_repo(tmp_path)
    write("plugins/dyc/skills/demo/SKILL.md", "v2\n")
    commit_all(git)
    proc = run_gate(tmp_path)
    assert proc.returncode == 1
    assert "without skill-up evidence" in proc.stdout


def test_main_clean_pass_and_exclusion_escape(tmp_path):
    git, write = build_repo(tmp_path)
    write("plugins/dyc/skills/demo/SKILL.md", "v2\n")
    write("evals/results/skill-up-2026-11-10.json", json.dumps(results([case(skill="demo", rate=0.9)])))
    commit_all(git)
    proc = run_gate(tmp_path)
    assert proc.returncode == 0
    assert "pass_rate drop" in proc.stdout  # 警告不拦截

    write("plugins/dyc/skills/demo/SKILL.md", "v3\n")
    write(
        "plugins/dyc/skills/demo/evals/eval.yaml",
        "cases:\n  files:\n    - evals/cases/incident-replay.yaml\n    - evals/cases/excluded-case.yaml\n",
    )
    write("plugins/dyc/skills/demo/evals/cases/excluded-case.yaml", "id: excluded-case\n")
    write(
        "evals/results/skill-up-gate.json",
        json.dumps(
            gate(
                [case(skill="demo")],
                [{"skill": "demo", "case": "excluded-case", "reason": "engine lacks tool"}],
            )
        ),
    )
    write(
        "evals/results/skill-up-2026-11-11.json",
        json.dumps(results([], [{"skill": "demo", "case": "excluded-case", "reason": "engine lacks tool"}])),
    )
    commit_all(git, "exclusion")
    assert run_gate(tmp_path).returncode == 0


def test_coverage_ignores_invented_excluded_case(tmp_path):
    """结果文件里编造一个未启用的 excluded case，不能覆盖被改技能。"""
    git, write = build_repo(tmp_path)
    write("plugins/dyc/skills/demo/SKILL.md", "v2\n")
    write(
        "evals/results/skill-up-2026-11-11.json",
        json.dumps(results([], [{"skill": "demo", "case": "invented", "reason": "whatever"}])),
    )
    commit_all(git)
    proc = run_gate(tmp_path)
    assert proc.returncode == 1
    assert "without skill-up evidence" in proc.stdout


def test_main_anti_self_compare_gate_and_results_same_pr(tmp_path):
    """gate 与结果同 PR 自批：对比必须仍用 merge-base 的旧 gate，PASS->FAIL 照红。"""
    git, write = build_repo(tmp_path)
    write("plugins/dyc/skills/demo/SKILL.md", "v2\n")
    write("evals/results/skill-up-2026-11-10.json", json.dumps(results([case(skill="demo", result="FAIL", rate=0.5)])))
    write("evals/results/skill-up-gate.json", json.dumps(gate([case(skill="demo", result="FAIL", rate=0.5)])))
    commit_all(git)
    proc = run_gate(tmp_path)
    assert proc.returncode == 1
    assert "PASS->FAIL" in proc.stdout


def test_main_gate_deletion_blocks(tmp_path):
    git, _ = build_repo(tmp_path)
    (tmp_path / "evals/results/skill-up-gate.json").unlink()
    commit_all(git, "delete gate")
    proc = run_gate(tmp_path)
    assert proc.returncode == 1
    assert "gate file deleted" in proc.stdout


def test_main_first_landing_validates_structure(tmp_path):
    """base 无 gate 的首次落地 PR：结构校验仍生效，非 PASS 不得入 gate。"""

    def git(*args):
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True, text=True)

    def write(rel, text):
        p = tmp_path / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    git("init", "-b", "main")
    write("README.md", "base\n")
    git("add", ".")
    git("-c", "user.name=t", "-c", "user.email=t@x", "-c", "commit.gpgsign=false", "commit", "-m", "base")
    git("checkout", "-b", "feature")
    write("evals/results/skill-up-gate.json", json.dumps(gate([case(result="FAIL")])))
    git("add", ".")
    git("-c", "user.name=t", "-c", "user.email=t@x", "-c", "commit.gpgsign=false", "commit", "-m", "land gate")
    proc = run_gate(tmp_path)
    assert proc.returncode == 1
    assert "non-PASS case in gate" in proc.stdout


def test_main_merge_base_when_main_advances(tmp_path):
    """main 在分支后前进：对比仍锚定 merge-base，不误吞 main 的新提交。"""
    git, write = build_repo(tmp_path)
    write("plugins/dyc/skills/demo/SKILL.md", "v2\n")
    write("evals/results/skill-up-2026-11-10.json", json.dumps(results([case(skill="demo", result="FAIL", rate=0.5)])))
    commit_all(git)
    git("checkout", "main")
    write("README.md", "main moves\n")
    commit_all(git, "main advances")
    git("checkout", "feature")
    proc = run_gate(tmp_path)
    assert proc.returncode == 1
    assert "PASS->FAIL" in proc.stdout


def test_enabled_cases_reads_ids_and_reports_missing(tmp_path):
    skill = tmp_path / "plugins" / "p" / "skills" / "demo-skill"
    (skill / "evals" / "cases").mkdir(parents=True)
    (skill / "evals" / "eval.yaml").write_text(
        "cases:\n  files:\n    - evals/cases/a.yaml\n    - evals/cases/b.yaml\n    - evals/cases/gone.yaml\n",
        encoding="utf-8",
    )
    (skill / "evals" / "cases" / "a.yaml").write_text("id: alpha\n", encoding="utf-8")
    (skill / "evals" / "cases" / "b.yaml").write_text("title: no id here\n", encoding="utf-8")
    enabled, missing = enabled_cases(tmp_path)
    assert enabled == {("demo-skill", "alpha"), ("demo-skill", "b")}
    assert missing == [("demo-skill", "evals/cases/gone.yaml")]


def test_main_enabled_case_must_be_in_gate(tmp_path):
    """eval.yaml 启用的 case 不在 gate/excluded 里时必须判红。"""
    git, write = build_repo(tmp_path)
    write("plugins/dyc/skills/demo/evals/eval.yaml", "cases:\n  files:\n    - evals/cases/new-case.yaml\n")
    write("plugins/dyc/skills/demo/evals/cases/new-case.yaml", "id: new-case\n")
    commit_all(git)
    proc = run_gate(tmp_path)
    assert proc.returncode == 1
    assert "enabled case missing from gate/excluded: demo/new-case" in proc.stdout


def test_enabled_cases_handles_quotes_comments_and_inline(tmp_path):
    a = tmp_path / "plugins" / "p" / "skills" / "skill-a"
    (a / "evals" / "cases").mkdir(parents=True)
    (a / "evals" / "eval.yaml").write_text(
        'cases:\n  files:\n    - "evals/cases/a.yaml"  # quoted\n    - evals/cases/b.yaml\n',
        encoding="utf-8",
    )
    (a / "evals" / "cases" / "a.yaml").write_text('id: "alpha"  # quoted id\n', encoding="utf-8")
    (a / "evals" / "cases" / "b.yaml").write_text("title: no id\n", encoding="utf-8")

    b = tmp_path / "plugins" / "p" / "skills" / "skill-b"
    (b / "evals" / "cases").mkdir(parents=True)
    (b / "evals" / "eval.yaml").write_text(
        'cases:\n  files: [evals/cases/c.yaml, "evals/cases/d.yaml"]\n',
        encoding="utf-8",
    )
    (b / "evals" / "cases" / "c.yaml").write_text("id: gamma\n", encoding="utf-8")

    enabled, missing = enabled_cases(tmp_path)
    assert enabled == {("skill-a", "alpha"), ("skill-a", "b"), ("skill-b", "gamma")}
    assert missing == [("skill-b", "evals/cases/d.yaml")]


def test_coverage_from_results_respects_allowed_keys():
    docs = [
        {
            "cases": [{"skill": "demo", "case": "known"}],
            "excluded": [{"skill": "demo", "case": "excused", "reason": "engine"}],
        }
    ]
    assert coverage_from_results(docs, {("demo", "known")}) == {"demo"}
    assert coverage_from_results(docs, {("demo", "excused")}) == {"demo"}
    assert coverage_from_results(docs, set()) == set()
    assert coverage_from_results(docs) == {"demo"}

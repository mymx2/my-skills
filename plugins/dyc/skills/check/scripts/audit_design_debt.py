#!/usr/bin/env python3
"""Design-debt scan for frontend code.

Adapted from the design-review plugin's design-debt audit; rewritten in Python
stdlib with upstream false positives and exit-code semantics fixed. Finds
hard-coded colors, functional colors, arbitrary Tailwind values, inline styles,
px magic numbers, and one-off shadows. Token values from DESIGN.md downgrade
matching values from major/minor to debt.

Noise gate: when no DESIGN.md is found, token-aware downgrading is
unavailable, so major findings are downgraded to minor candidates and a single
info finding states the missing contract. Findings are candidates for review,
not a verdict.

Pure stdlib, read-only. `ok` means no blocker/major findings. Exit 0 when ok,
1 when blocker/major findings exist (or the --fail-on threshold is met),
2 on usage or read errors.

Run as: python <skill-base-dir>/scripts/audit_design_debt.py --root . --json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from dataclasses import dataclass
from pathlib import Path

SKIP_DIRS = {
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "dist",
    "build",
    ".next",
    "coverage",
    "vendor",
    ".venv",
    "venv",
    "__pycache__",
    "target",
    ".cache",
    ".turbo",
    ".parcel-cache",
}
DEFAULT_INCLUDE = [
    "**/*.ts",
    "**/*.tsx",
    "**/*.js",
    "**/*.jsx",
    "**/*.mjs",
    "**/*.cjs",
    "**/*.css",
    "**/*.scss",
    "**/*.html",
    "**/*.vue",
    "**/*.svelte",
]
DEFAULT_EXCLUDE = [
    "**/*.test.*",
    "**/*.spec.*",
    "**/*.d.ts",
    "**/*.min.*",
    "**/*.config.*",
    "**/theme/**",
    "**/tokens/**",
    "**/design-system/**",
]
ALLOWED_COLORS = {"#000", "#fff", "#000000", "#ffffff"}
CSS_VAR_RE = re.compile(r"^\s*--[A-Za-z0-9_-]+\s*:")
COMMENT_RE = re.compile(r"^\s*(?://|/\*|\*|<!--)")
TOKEN_FUNCTIONAL_RE = re.compile(r"^(?:rgb|rgba|hsl|hsla)\(\s*(?:var\(--[A-Za-z0-9_-]+\)|[\s/,])+\)$")


@dataclass(frozen=True)
class Rule:
    name: str
    pattern: re.Pattern[str]
    severity: str
    recommendation: str


RULES = (
    Rule(
        "arbitrary-tailwind",
        re.compile(r"(?:[A-Za-z0-9_:/-]+-\[[^\]]+\])"),
        "debt",
        "Prefer theme tokens, component variants, or documented utility classes before arbitrary Tailwind values.",
    ),
    Rule(
        "hard-coded-color",
        re.compile(r"(?<![\w-])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b"),
        "major",
        "Replace direct color values with semantic tokens or CSS variables.",
    ),
    Rule(
        "functional-color",
        re.compile(r"\b(?:rgb|rgba|hsl|hsla)\((?:[^()]|\([^)]*\))*\)"),
        "major",
        "Replace rgb/hsl values with semantic tokens or CSS variables.",
    ),
    Rule(
        "px-magic-number",
        re.compile(r"(?<![\w.-])(?:[2-9]|[1-9]\d{1,3})px\b"),
        "minor",
        "Use spacing, typography, radius, or component tokens instead of local px values.",
    ),
    Rule(
        "custom-shadow",
        re.compile(r"\bbox-shadow\s*:"),
        "debt",
        "Use documented elevation/shadow tokens instead of one-off shadows.",
    ),
)
INLINE_STYLE_RE = re.compile(r"\bstyle\s*=\s*(?:\{\{|\"|')")


def glob_to_regex(pattern: str) -> re.Pattern[str]:
    pattern = pattern.replace("\\", "/")
    out: list[str] = ["^"]
    index = 0
    while index < len(pattern):
        char = pattern[index]
        if char == "*":
            if index + 1 < len(pattern) and pattern[index + 1] == "*":
                index += 2
                if index < len(pattern) and pattern[index] == "/":
                    out.append("(?:.*/)?")
                    index += 1
                else:
                    out.append(".*")
                continue
            out.append("[^/]*")
        elif char == "?":
            out.append("[^/]")
        elif char in ".+^${}()|[]\\":
            out.append("\\" + char)
        else:
            out.append(char)
        index += 1
    out.append("$")
    return re.compile("".join(out))


def iter_files(root: Path, includes: list[str], excludes: list[str]) -> list[Path]:
    include_res = [glob_to_regex(pattern) for pattern in includes]
    exclude_res = [glob_to_regex(pattern) for pattern in excludes]
    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(name for name in dirnames if name not in SKIP_DIRS)
        for filename in sorted(filenames):
            path = Path(dirpath) / filename
            try:
                relative = path.relative_to(root).as_posix()
            except ValueError:
                continue
            if any(pattern.match(relative) for pattern in exclude_res):
                continue
            if any(pattern.match(relative) for pattern in include_res):
                found.append(path)
    return found


def load_token_values(design_md: Path) -> set[str]:
    try:
        text = design_md.read_text(encoding="utf-8")
    except OSError:
        return set()
    values = {match.group(0).lower() for match in re.finditer(r"#[0-9a-fA-F]{3,8}", text)}
    values.update(match.group(0).lower() for match in re.finditer(r"\b\d+(?:\.\d+)?px\b", text))
    return values


def overlaps(start: int, end: int, consumed: list[tuple[int, int]]) -> bool:
    return any(start < other_end and end > other_start for other_start, other_end in consumed)


def scan_line(line: str, token_values: set[str]) -> list[dict]:
    findings: list[dict] = []
    if COMMENT_RE.match(line):
        return findings
    consumed: list[tuple[int, int]] = []
    is_css_var = bool(CSS_VAR_RE.match(line))

    for rule in RULES:
        if rule.name in ("hard-coded-color", "px-magic-number") and is_css_var:
            continue
        for match in rule.pattern.finditer(line):
            start, end = match.span()
            observed = match.group(0)
            if overlaps(start, end, consumed):
                continue
            if rule.name == "functional-color" and TOKEN_FUNCTIONAL_RE.match(observed):
                continue
            severity = rule.severity
            if rule.name == "hard-coded-color":
                lower = observed.lower()
                if lower in ALLOWED_COLORS:
                    continue
                severity = "debt" if lower in token_values else rule.severity
            if rule.name == "px-magic-number":
                severity = "debt" if observed.lower() in token_values else rule.severity
            consumed.append((start, end))
            findings.append(
                {
                    "rule": rule.name,
                    "severity": severity,
                    "observed": observed,
                    "recommendation": rule.recommendation,
                }
            )

    for match in INLINE_STYLE_RE.finditer(line):
        if overlaps(*match.span(), consumed):
            continue
        findings.append(
            {
                "rule": "inline-style",
                "severity": "major",
                "observed": match.group(0),
                "recommendation": "Move visual styling into design-system components, tokens, or approved CSS classes.",
            }
        )
    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description="Scan frontend code for design debt.")
    parser.add_argument("--root", default=".", help="Project root to scan")
    parser.add_argument("--design-md", default=None, help="Path to DESIGN.md for token awareness")
    parser.add_argument("--include", default=None, help="Comma-separated include globs")
    parser.add_argument("--exclude", default=None, help="Comma-separated extra exclude globs")
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON")
    parser.add_argument(
        "--fail-on",
        choices=("major", "minor", "debt"),
        default="major",
        help="Exit 1 when findings at or above this severity exist (default: major)",
    )
    args = parser.parse_args()

    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f"error: root is not a directory: {root}", file=sys.stderr)
        return 2

    design_md = Path(args.design_md) if args.design_md else root / "DESIGN.md"
    contract_available = design_md.is_file()
    includes = [item.strip() for item in args.include.split(",") if item.strip()] if args.include else DEFAULT_INCLUDE
    excludes = list(DEFAULT_EXCLUDE)
    if args.exclude:
        excludes.extend(item.strip() for item in args.exclude.split(",") if item.strip())
    token_values = load_token_values(design_md)

    findings: list[dict] = []
    files = iter_files(root, includes, excludes)
    for path in files:
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        relative = path.relative_to(root).as_posix()
        for line_number, line in enumerate(text.splitlines(), start=1):
            for item in scan_line(line, token_values):
                if not contract_available and item["severity"] == "major":
                    item["severity"] = "minor"
                findings.append(
                    {
                        "file": relative,
                        "line": line_number,
                        "evidence": line.strip()[:200],
                        **item,
                    }
                )
    if not contract_available:
        findings.append(
            {
                "file": "",
                "line": 0,
                "rule": "design-md-missing",
                "severity": "info",
                "observed": f"DESIGN.md not found at {design_md.as_posix()}; token-aware downgrades unavailable",
                "evidence": "no design contract",
                "recommendation": "Add DESIGN.md or pass --design-md; untokenized hard-coded values are reported as minor candidates until a contract exists.",
            }
        )

    order = {"blocker": 0, "major": 1, "minor": 2, "debt": 3, "info": 4}
    findings.sort(key=lambda item: (order.get(item["severity"], 9), item["file"], item["line"], item["rule"]))
    summary: dict[str, int] = {}
    for item in findings:
        summary[item["rule"]] = summary.get(item["rule"], 0) + 1
    severity_counts: dict[str, int] = {}
    for item in findings:
        severity_counts[item["severity"]] = severity_counts.get(item["severity"], 0) + 1
    severity_rank = {"blocker": 0, "major": 1, "minor": 2, "debt": 3, "info": 4}
    ok = not any(severity_rank.get(item["severity"], 9) <= severity_rank["major"] for item in findings)
    failed = any(severity_rank.get(item["severity"], 9) <= severity_rank[args.fail_on] for item in findings)
    report = {
        "ok": ok,
        "root": root.as_posix(),
        "scannedFileCount": len(files),
        "tokenValueCount": len(token_values),
        "contractAvailable": contract_available,
        "summary": summary,
        "severity": severity_counts,
        "findings": findings,
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        for item in findings:
            location = f"{item['file']}:{item['line']}" if item["file"] else item["rule"]
            print(f"[{item['severity']}] {item['rule']}: {location} {item['observed']}")
            print(f"  fix: {item['recommendation']}")
        print(f"{'OK' if ok else 'FAIL'}: {summary or 'no findings'}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())

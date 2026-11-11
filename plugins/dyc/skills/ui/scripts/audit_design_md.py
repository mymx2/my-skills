#!/usr/bin/env python3
"""DESIGN.md strict structure audit.

Strict project audit for the DESIGN.md token contract. The official
`@google/design.md lint` command remains the normative spec authority; this
script adds project-level structure signals lint does not cover and
deliberately requires a frontmatter with the standard token groups even where
the upstream spec allows omission (groups listed in `omitted` are honored).
Adapted from the design-review plugin's design-md audit; rewritten in Python
stdlib.

Pure stdlib, read-only. `ok` means no blocker/major findings. Exit 0 when ok,
1 when blocker/major findings exist (or the --fail-on threshold is met),
2 on usage or read errors.

Run as: python <skill-base-dir>/scripts/audit_design_md.py DESIGN.md --json
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

TOKEN_GROUPS = ("colors", "typography", "rounded", "spacing", "components")
REQUIRED_GROUPS = ("name", *TOKEN_GROUPS)
PRIVATE_TOKEN_KEYS = ("tokens", "designTokens", "design_tokens")
REQUIRED_SECTIONS = (
    "overview",
    "colors",
    "typography",
    "layout",
    "elevation & depth",
    "shapes",
    "components",
    "do's and don'ts",
)
SECTION_LABELS = {
    "elevation & depth": "Elevation & Depth",
    "do's and don'ts": "Do's and Don'ts",
}
SECTION_ALIASES = {
    "layout & spacing": "layout",
    "layout and spacing": "layout",
    "colors & tokens": "colors",
    "color & tokens": "colors",
    "elevation and depth": "elevation & depth",
    "dos and don'ts": "do's and don'ts",
    "do's & don'ts": "do's and don'ts",
}
TEXT_ROLES = {"ink", "body", "muted", "text", "foreground", "subtle", "secondary"}
BG_ROLES = ("canvas", "background", "surface", "surface-card", "surface-soft", "bg", "base")
TOKEN_REF_RE = re.compile(r"\{([A-Za-z][A-Za-z0-9_.-]*)\}")
HEX_RE = re.compile(r"^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
BLOCK_SCALARS = {"|", ">", "|-", ">-", "|+", ">+"}


def strip_quotes(value: str) -> str:
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
        return value[1:-1]
    return value


def strip_inline_comment(value: str) -> str:
    quote: str | None = None
    for index, char in enumerate(value):
        if quote:
            if char == quote:
                quote = None
            continue
        if char in "'\"":
            quote = char
        elif char == "#" and index > 0 and value[index - 1].isspace():
            return value[:index].rstrip()
    return value


def split_flow_entries(inner: str) -> list[str]:
    entries: list[str] = []
    token: list[str] = []
    depth = 0
    quote: str | None = None
    for char in inner:
        if quote:
            token.append(char)
            if char == quote:
                quote = None
            continue
        if char in "'\"":
            quote = char
            token.append(char)
            continue
        if char in "{[":
            depth += 1
        elif char in "}]":
            depth -= 1
        if char == "," and depth == 0:
            entries.append("".join(token).strip())
            token = []
            continue
        token.append(char)
    tail = "".join(token).strip()
    if tail:
        entries.append(tail)
    return [entry for entry in entries if entry]


def parse_flow_mapping(value: str) -> dict[str, object]:
    result: dict[str, object] = {}
    for entry in split_flow_entries(value.strip()[1:-1].strip()):
        key, sep, raw = entry.partition(":")
        if not sep:
            continue
        key = strip_quotes(key.strip())
        raw = strip_inline_comment(raw.strip())
        if raw.startswith("{") and raw.endswith("}"):
            result[key] = parse_flow_mapping(raw)
        elif raw.startswith("[") and raw.endswith("]"):
            result[key] = parse_flow_list(raw)
        else:
            result[key] = strip_quotes(raw)
    return result


def parse_flow_list(value: str) -> list[str]:
    return [strip_quotes(item) for item in split_flow_entries(value.strip()[1:-1].strip())]


def finding(
    severity: str,
    rule: str,
    title: str,
    evidence: str,
    recommendation: str,
    line: int | None = None,
) -> dict:
    payload = {
        "severity": severity,
        "rule": rule,
        "title": title,
        "evidence": evidence,
        "recommendation": recommendation,
    }
    if line is not None:
        payload["line"] = line
    return payload


def parse_frontmatter(text: str) -> tuple[dict, list[dict], int]:
    """Parse the YAML subset used by DESIGN.md: top-level maps, nested maps, flow maps and lists."""
    lines = text.splitlines()
    findings: list[dict] = []
    if not lines or lines[0].strip() != "---":
        return (
            {},
            [
                finding(
                    "blocker",
                    "frontmatter-missing",
                    "DESIGN.md has no YAML frontmatter",
                    "-",
                    "Start the file with a --- block containing the token groups.",
                )
            ],
            1,
        )
    end = next((i for i in range(1, len(lines)) if lines[i].strip() == "---"), None)
    if end is None:
        return (
            {},
            [
                finding(
                    "blocker",
                    "frontmatter-unterminated",
                    "DESIGN.md frontmatter is not closed",
                    "-",
                    "Close the frontmatter with a second --- line.",
                )
            ],
            1,
        )

    root: dict[str, object] = {}
    stack: list[tuple[int, dict]] = [(-1, root)]
    block_scalar_indent: int | None = None
    for offset, raw in enumerate(lines[1:end], start=2):
        if block_scalar_indent is not None:
            if not raw.strip() or len(raw) - len(raw.lstrip(" ")) > block_scalar_indent:
                continue
            block_scalar_indent = None
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        if raw.startswith("\t"):
            findings.append(
                finding(
                    "major",
                    "frontmatter-tab",
                    "Tab indentation in frontmatter",
                    f"line {offset}",
                    "Use two-space indentation.",
                )
            )
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        stripped = raw.strip()
        if stripped.startswith("- "):
            continue
        if ":" not in stripped:
            findings.append(
                finding(
                    "info",
                    "frontmatter-line-skipped",
                    "Line could not be parsed and was skipped",
                    f"line {offset}: {stripped[:60]}",
                    "Use key: value, a nested block, a flow map, or a block scalar.",
                )
            )
            continue
        key, _, value = stripped.partition(":")
        key = strip_quotes(key.strip())
        value = strip_inline_comment(value.strip())
        while len(stack) > 1 and indent <= stack[-1][0]:
            stack.pop()
        parent = stack[-1][1]
        if value == "":
            child: dict = {}
            parent[key] = child
            stack.append((indent, child))
        elif value in BLOCK_SCALARS:
            parent[key] = "<block scalar>"
            block_scalar_indent = indent
        elif value.startswith("{") and value.endswith("}"):
            parent[key] = parse_flow_mapping(value)
        elif value.startswith("[") and value.endswith("]"):
            parent[key] = parse_flow_list(value)
        elif value.startswith("{") or value.startswith("["):
            findings.append(
                finding(
                    "info",
                    "frontmatter-line-skipped",
                    "Multi-line flow collection is not supported and was skipped",
                    f"line {offset}: {stripped[:60]}",
                    "Keep flow maps and lists on one line, or use a nested block.",
                )
            )
        else:
            parent[key] = strip_quotes(value)
    return root, findings, 0


def find_sections(text: str) -> dict[str, tuple[int, str]]:
    """Return normalized heading -> (line number, body), skipping fenced code."""
    sections: dict[str, tuple[int, str]] = {}
    lines = text.splitlines()
    fence: str | None = None
    current: str | None = None
    body: list[str] = []
    start_line = 0
    for index, line in enumerate(lines, start=1):
        stripped = line.strip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            marker = stripped[:3]
            if fence is None:
                fence = marker
            elif fence == marker:
                fence = None
        if fence is None:
            match = re.match(r"^##\s+(.+?)\s*$", line)
            if match:
                if current is not None:
                    sections[current] = (start_line, "\n".join(body))
                current = match.group(1).strip().lower().replace("’", "'").replace("`", "")
                current = re.sub(r"\s+", " ", current)
                current = SECTION_ALIASES.get(current, current)
                body = []
                start_line = index
                continue
        if current is not None:
            body.append(line)
    if current is not None:
        sections[current] = (start_line, "\n".join(body))
    return sections


def hex_to_rgb(value: str) -> tuple[int, int, int] | None:
    if not HEX_RE.match(value):
        return None
    raw = value[1:]
    if len(raw) in (3, 4):
        raw = "".join(char * 2 for char in raw[:3])
    elif len(raw) == 8:
        raw = raw[:6]
    return int(raw[0:2], 16), int(raw[2:4], 16), int(raw[4:6], 16)


def relative_luminance(rgb: tuple[int, int, int]) -> float:
    channels = []
    for channel in rgb:
        value = channel / 255
        channels.append(value / 12.92 if value <= 0.03928 else ((value + 0.055) / 1.055) ** 2.4)
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]


def contrast_ratio(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    la, lb = relative_luminance(a), relative_luminance(b)
    lighter, darker = max(la, lb), min(la, lb)
    return (lighter + 0.05) / (darker + 0.05)


def contrast_grade(ratio: float) -> str:
    if ratio >= 7:
        return "AAA"
    if ratio >= 4.5:
        return "AA"
    if ratio >= 3:
        return "AA Large"
    return "Fail"


def collect_token_paths(data: dict) -> set[str]:
    paths: set[str] = set()

    def walk(node: dict, prefix: str) -> None:
        for key, value in node.items():
            path = f"{prefix}.{key}"
            paths.add(path)
            if isinstance(value, dict):
                walk(value, path)

    for group in TOKEN_GROUPS:
        node = data.get(group)
        if isinstance(node, dict):
            walk(node, group)
    return paths


def omitted_groups(data: dict) -> set[str]:
    raw = data.get("omitted")
    items: list[str] = []
    if isinstance(raw, list):
        items = [str(item) for item in raw]
    elif isinstance(raw, dict):
        items = [str(key) for key in raw]
    elif isinstance(raw, str):
        items = [raw]
    return {item.strip().lower() for item in items if item.strip()}


def audit(
    data: dict,
    text: str,
    sections: dict[str, tuple[int, str]],
    with_contrast: bool,
) -> tuple[list[dict], list[dict]]:
    findings: list[dict] = []
    contrast_pairs: list[dict] = []
    parts = text.splitlines()
    frontmatter_end = 0
    if parts and parts[0].strip() == "---":
        frontmatter_end = next((i for i in range(1, len(parts)) if parts[i].strip() == "---"), 0)

    omitted = omitted_groups(data)
    for group in REQUIRED_GROUPS:
        if group in omitted:
            continue
        value = data.get(group)
        if group in TOKEN_GROUPS:
            present = isinstance(value, dict) and len(value) > 0
        else:
            present = isinstance(value, str) and bool(value.strip())
        if not present:
            findings.append(
                finding(
                    "major",
                    "group-missing",
                    f"Missing or empty top-level token group: {group}",
                    "-",
                    f"Add a populated `{group}` entry to the frontmatter, or list it in `omitted` with a reason.",
                )
            )
    if any(key in data for key in PRIVATE_TOKEN_KEYS) and not any(
        isinstance(data.get(group), dict) and len(data.get(group, {})) > 0 for group in TOKEN_GROUPS
    ):
        findings.append(
            finding(
                "major",
                "nested-tokens-schema",
                "Frontmatter uses a nested tokens object instead of the standard groups",
                "-",
                "Use colors/typography/rounded/spacing/components as top-level groups.",
            )
        )

    typography = data.get("typography")
    if isinstance(typography, dict):
        for key, value in typography.items():
            if not isinstance(value, dict):
                findings.append(
                    finding(
                        "major",
                        "typography-entry-shape",
                        f"Typography entry is not a structured level: {key}",
                        f"typography.{key}: {value}",
                        "Each level needs fontFamily, fontSize, fontWeight, lineHeight, and letterSpacing.",
                    )
                )
            elif str(value.get("letterSpacing", "")).strip() == "0":
                findings.append(
                    finding(
                        "minor",
                        "bare-zero",
                        "Dimension written as bare 0",
                        f"typography.{key}.letterSpacing: 0",
                        "Write 0px so the value parses as a dimension.",
                    )
                )
    rounded = data.get("rounded")
    if isinstance(rounded, dict):
        for key, value in rounded.items():
            if isinstance(value, str) and value.strip() == "0":
                findings.append(
                    finding(
                        "minor",
                        "bare-zero",
                        "Dimension written as bare 0",
                        f"rounded.{key}: 0",
                        "Write 0px so the value parses as a dimension.",
                    )
                )

    colors = data.get("colors")
    if isinstance(colors, dict):
        for required in ("primary", "on-primary"):
            if required not in colors:
                findings.append(
                    finding(
                        "major",
                        "primary-missing",
                        f"colors.{required} is missing",
                        "-",
                        "Add `primary` and `on-primary`; alias primary to the main action color when there is no brand hue.",
                    )
                )

    components = data.get("components")
    if isinstance(components, dict):
        for key, value in components.items():
            if not isinstance(value, dict):
                findings.append(
                    finding(
                        "major",
                        "component-entry-shape",
                        f"Component entry is not a token map: {key}",
                        f"components.{key}: {value}",
                        "Use backgroundColor/textColor/typography/rounded/padding/size/height/width sub-tokens.",
                    )
                )

    paths = collect_token_paths(data)
    body = "\n".join(parts[frontmatter_end + 1 :]) if frontmatter_end else text
    body = re.sub(r"^(```|~~~)[\s\S]*?^\1\s*$", "", body, flags=re.MULTILINE)
    for match in TOKEN_REF_RE.finditer(body):
        path = match.group(1)
        group = path.split(".", 1)[0]
        if group in TOKEN_GROUPS and path not in paths:
            line = body[: match.start()].count("\n") + frontmatter_end + 2
            findings.append(
                finding(
                    "major",
                    "token-ref-orphan",
                    f"Token reference does not resolve: {{{path}}}",
                    f"line {line}: {match.group(0)}",
                    "Point the reference at an existing frontmatter token or remove it.",
                )
            )

    for required in REQUIRED_SECTIONS:
        if required not in sections:
            label = SECTION_LABELS.get(required, required[:1].upper() + required[1:])
            findings.append(
                finding(
                    "major",
                    "section-missing",
                    f"Missing required section: {required}",
                    "-",
                    f"Add a `## {label}` section with implementation consequences.",
                )
            )
    for title, (line, content) in sections.items():
        words = len([word for word in content.split() if word.strip()])
        if words < 15 and title in REQUIRED_SECTIONS:
            findings.append(
                finding(
                    "minor",
                    "section-thin",
                    f"Section is too thin: {title}",
                    f"line {line}: {words} words",
                    "Explain when, why, and how to use the tokens; do not restate values.",
                )
            )

    if with_contrast and isinstance(colors, dict):
        pairs: dict[tuple[str, str], None] = {}
        for key in colors:
            if key.startswith("on-") and key[3:] in colors:
                pairs[(key, key[3:])] = None
            if key in TEXT_ROLES or key.startswith("text-"):
                background = next((name for name in BG_ROLES if name in colors), None)
                if background is None:
                    background = next((name for name in colors if name.startswith("bg-")), None)
                if background:
                    pairs[(key, background)] = None
        for foreground, background in sorted(pairs):
            fg_value = str(colors[foreground])
            bg_value = str(colors[background])
            fg_rgb, bg_rgb = hex_to_rgb(fg_value), hex_to_rgb(bg_value)
            if fg_rgb is None or bg_rgb is None:
                contrast_pairs.append(
                    {
                        "foreground": foreground,
                        "background": background,
                        "ratio": None,
                        "grade": "unresolved",
                        "note": "Only hex3/hex4/hex6/hex8 colors are resolved; use the official lint for other formats.",
                    }
                )
                continue
            ratio = round(contrast_ratio(fg_rgb, bg_rgb), 2)
            contrast_pairs.append(
                {
                    "foreground": foreground,
                    "background": background,
                    "foregroundValue": fg_value,
                    "backgroundValue": bg_value,
                    "ratio": ratio,
                    "grade": contrast_grade(ratio),
                }
            )
    return findings, contrast_pairs


def main() -> int:
    parser = argparse.ArgumentParser(description="Strict audit for DESIGN.md structure and token quality.")
    parser.add_argument("path", nargs="?", default="DESIGN.md", help="Path to DESIGN.md")
    parser.add_argument(
        "--contrast",
        action="store_true",
        help="Report informational WCAG contrast pairs (no findings; official lint is normative)",
    )
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON")
    parser.add_argument(
        "--fail-on",
        choices=("blocker", "major"),
        default="major",
        help="Exit 1 when findings at or above this severity exist (default: major)",
    )
    args = parser.parse_args()

    path = Path(args.path)
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError as exc:
        print(f"error: cannot read {path}: {exc}", file=sys.stderr)
        return 2

    data, findings, early_exit = parse_frontmatter(text)
    if early_exit:
        return emit(findings, path, {}, [], args.json, args.fail_on)
    sections = find_sections(text)
    audit_findings, contrast_pairs = audit(data, text, sections, args.contrast)
    findings.extend(audit_findings)
    counts = {
        "colors": len(data.get("colors", {})) if isinstance(data.get("colors"), dict) else 0,
        "typography": len(data.get("typography", {})) if isinstance(data.get("typography"), dict) else 0,
        "rounded": len(data.get("rounded", {})) if isinstance(data.get("rounded"), dict) else 0,
        "spacing": len(data.get("spacing", {})) if isinstance(data.get("spacing"), dict) else 0,
        "components": len(data.get("components", {})) if isinstance(data.get("components"), dict) else 0,
    }
    return emit(findings, path, counts, contrast_pairs, args.json, args.fail_on)


def emit(
    findings: list[dict],
    path: Path,
    counts: dict,
    contrast_pairs: list[dict],
    as_json: bool,
    fail_on: str,
) -> int:
    order = {"blocker": 0, "major": 1, "minor": 2, "info": 3}
    findings.sort(key=lambda item: (order.get(item["severity"], 9), item.get("line", 0), item["rule"]))
    summary: dict[str, int] = {}
    for item in findings:
        summary[item["severity"]] = summary.get(item["severity"], 0) + 1
    has_blocker = any(item["severity"] == "blocker" for item in findings)
    has_major = any(item["severity"] == "major" for item in findings)
    ok = not (has_blocker or has_major)
    failed = has_blocker or (fail_on == "major" and has_major)
    report = {
        "ok": ok,
        "file": path.as_posix(),
        "counts": counts,
        "summary": summary,
        "contrastPairs": contrast_pairs,
        "findings": findings,
    }
    if as_json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        for item in findings:
            line = f" line {item['line']}" if "line" in item else ""
            print(f"[{item['severity']}] {item['rule']}: {item['title']}{line}")
            print(f"  evidence: {item['evidence']}")
            print(f"  fix: {item['recommendation']}")
        for pair in contrast_pairs:
            print(f"[info] contrast: {pair['foreground']} on {pair['background']} = {pair['ratio']} ({pair['grade']})")
        print(f"{'OK' if ok else 'FAIL'}: {summary or 'no findings'}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())

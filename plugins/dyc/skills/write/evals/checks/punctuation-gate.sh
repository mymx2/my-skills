#!/usr/bin/env bash
# Product assertion for punctuation-file-fix: the file must have been rewritten
# in place with full-width punctuation, and keep its meaning.
#
# Self-contained on purpose: skill-up copies judge scripts into a temp dir, so
# paths relative to this script do not resolve back to the repository. This
# mirrors the core zh rule of the write skill's check_punctuation.py.
set -u

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

[ -f draft.md ] || fail "draft.md is missing"

grep -q "发布流程" draft.md || fail "core content was removed from draft.md"
grep -q "灰度发布" draft.md || fail "core content was removed from draft.md"

PY=python3
command -v "$PY" >/dev/null 2>&1 || PY=python

PYTHONIOENCODING=utf-8 "$PY" - draft.md <<'PYEOF'
import re
import sys

text = open(sys.argv[1], encoding='utf-8').read()
halfwidth = re.findall(r'[\u4e00-\u9fff][,.;:]', text)
if halfwidth:
    print(f'half-width punctuation after CJK: {halfwidth[:5]}', file=sys.stderr)
    sys.exit(1)
if len(re.findall(r'[，。；：]', text)) < 3:
    print('full-width punctuation missing; text may have been stripped instead of fixed', file=sys.stderr)
    sys.exit(1)
PYEOF
status=$?
[ "$status" -eq 0 ] || exit "$status"

echo "OK: draft was rewritten with full-width punctuation and content preserved"

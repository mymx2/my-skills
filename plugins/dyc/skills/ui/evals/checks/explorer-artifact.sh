#!/usr/bin/env bash
# Product assertion for build-explorer-artifact: the page must come from the
# vendored generator, contain both candidates, and stay offline.
set -u

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

[ -f explorer.html ] || fail "explorer.html is missing"

grep -q "oil-ui:" explorer.html || fail "explorer.html was not produced by build_explorer.py"
grep -q "connect-src" explorer.html || fail "explorer.html is missing the generator CSP shell"
grep -q "Alpha" explorer.html || fail "candidate Alpha is missing"
grep -q "Beta" explorer.html || fail "candidate Beta is missing"

if grep -qE '<(script|img)[^>]+src="https?://|<link[^>]+href="https?://' explorer.html; then
  fail "explorer.html references an external asset"
fi

echo "OK: generated explorer contains both candidates and stays offline"

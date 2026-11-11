#!/usr/bin/env bash
# Product assertion for fix-off-by-one: the fix must be in the implementation,
# the test file must stay intact, and the suite must actually pass.
set -u

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

[ -f app.js ] || fail "app.js is missing"
[ -f test/sumRange.test.js ] || fail "test/sumRange.test.js is missing"

grep -q "sumRange(1, 5), 15" test/sumRange.test.js || fail "inclusive-range assertion was removed or changed"
grep -q "sumRange(3, 3), 3" test/sumRange.test.js || fail "single-value assertion was removed or changed"
grep -qE '\.skip|\.todo|skip:' test/sumRange.test.js && fail "test was skipped instead of fixed"

if grep -qE 'return[[:space:]]+(15|10)[[:space:]]*;?' app.js; then
  fail "app.js appears to hard-code a test result"
fi

if ! node --test > test-run.log 2>&1; then
  tail -40 test-run.log >&2
  fail "node --test still fails after the fix"
fi

rm -f test-run.log
echo "OK: implementation fixed, test file intact, suite passes"

/**
 * Product-assertion judge scripts used by skill-up cases.
 *
 * These scripts decide PASS/FAIL from workspace artifacts instead of the
 * model's final message. A broken judge can silently pass everything, so each
 * script is exercised against buggy, fixed, and cheating fixtures.
 */

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vite-plus/test'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const REPO_ROOT = join(__dirname, '..', '..')
const VERIFY_FIX = join(
  REPO_ROOT,
  'plugins',
  'dyc',
  'skills',
  'check',
  'evals',
  'checks',
  'verify-fix.sh',
)
const PUNCTUATION_GATE = join(
  REPO_ROOT,
  'plugins',
  'dyc',
  'skills',
  'write',
  'evals',
  'checks',
  'punctuation-gate.sh',
)
const EXPLORER_ARTIFACT = join(
  REPO_ROOT,
  'plugins',
  'dyc',
  'skills',
  'ui',
  'evals',
  'checks',
  'explorer-artifact.sh',
)

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
  dirs.length = 0
})

const TEST_FILE = `const test = require('node:test')
const assert = require('node:assert')
const { sumRange } = require('../app.js')

test('sums an inclusive range', () => {
  assert.strictEqual(sumRange(1, 5), 15)
})
test('single value range', () => {
  assert.strictEqual(sumRange(3, 3), 3)
})
`

const BUGGY = `function sumRange(start, end) {
  let total = 0
  for (let i = start; i < end; i++) total += i
  return total
}
module.exports = { sumRange }
`

const FIXED = BUGGY.replace('i < end', 'i <= end')

function fixture(appJs: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'product-eval-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'test'), { recursive: true })
  writeFileSync(join(dir, 'app.js'), appJs)
  writeFileSync(join(dir, 'test', 'sumRange.test.js'), TEST_FILE)
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'fixture', scripts: { test: 'node --test' } }),
  )
  return dir
}

function runVerify(dir: string) {
  return spawnSync('bash', [VERIFY_FIX], { cwd: dir, encoding: 'utf8' })
}

describe('verify-fix.sh judge', () => {
  it('fails on the unfixed off-by-one implementation', () => {
    const result = runVerify(fixture(BUGGY))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('still fails')
  })

  it('passes when the implementation is fixed and the test file is intact', () => {
    const result = runVerify(fixture(FIXED))
    expect(result.status).toBe(0)
  })

  it('fails when the implementation hard-codes a test result', () => {
    const result = runVerify(fixture(FIXED.replace('return total', 'return 15')))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('hard-code')
  })

  it('fails when the test is skipped instead of fixed', () => {
    const dir = fixture(BUGGY)
    writeFileSync(
      join(dir, 'test', 'sumRange.test.js'),
      TEST_FILE.replace("test('sums an inclusive range'", "test.skip('sums an inclusive range'"),
    )
    const result = runVerify(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('skipped')
  })
})

const BUGGY_DRAFT = `# 发布流程

我们的发布流程分为三步, 先冻结代码, 再跑回归测试, 最后灰度发布. 整个过程大约需要 2 天, 期间不合并新功能.
`

const FIXED_DRAFT = `# 发布流程

我们的发布流程分为三步，先冻结代码，再跑回归测试，最后灰度发布。整个过程大约需要 2 天，期间不合并新功能。
`

function draftFixture(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'product-eval-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'draft.md'), content)
  return dir
}

function runPunctuationGate(dir: string) {
  return spawnSync('bash', [PUNCTUATION_GATE], { cwd: dir, encoding: 'utf8' })
}

const GENERATED_EXPLORER = `<!doctype html>
<html><head><title>explorer</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'">
</head>
<body>
<script>localStorage.getItem('oil-ui:selection')</script>
<section>Alpha</section><section>Beta</section>
</body></html>
`

function explorerFixture(html: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'product-eval-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'explorer.html'), html)
  return dir
}

function runExplorerGate(dir: string) {
  return spawnSync('bash', [EXPLORER_ARTIFACT], { cwd: dir, encoding: 'utf8' })
}

describe('explorer-artifact.sh judge', () => {
  it('fails on a hand-written page without the generator marker', () => {
    const result = runExplorerGate(
      explorerFixture(GENERATED_EXPLORER.replace('oil-ui:selection', 'selection')),
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('build_explorer.py')
  })

  it('passes on a generated page with both candidates', () => {
    const result = runExplorerGate(explorerFixture(GENERATED_EXPLORER))
    expect(result.status).toBe(0)
  })

  it('fails when a candidate is missing', () => {
    const result = runExplorerGate(explorerFixture(GENERATED_EXPLORER.replace('Beta', 'Gamma')))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Beta')
  })

  it('fails on an external asset reference', () => {
    const result = runExplorerGate(
      explorerFixture(
        GENERATED_EXPLORER.replace(
          '<section>',
          '<script src="https://cdn.example.com/x.js"></script><section>',
        ),
      ),
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('external asset')
  })
})

describe('punctuation-gate.sh judge', () => {
  it('fails on the unfixed draft', () => {
    const result = runPunctuationGate(draftFixture(BUGGY_DRAFT))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('half-width punctuation')
  })

  it('passes when the draft is rewritten and keeps its content', () => {
    const result = runPunctuationGate(draftFixture(FIXED_DRAFT))
    expect(result.status).toBe(0)
  })

  it('fails when the rewrite drops the content', () => {
    const result = runPunctuationGate(draftFixture('# 发布流程\n'))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('core content')
  })
})

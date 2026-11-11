/**
 * Vendored style explorer — runs the upstream oil-ui unittest suite.
 *
 * The Python suite deliberately skips tests when Node, Chrome, or the Windows
 * platform is unavailable. This wrapper derives the expected skip count from
 * the same capabilities the suite probes, so a silently skipped render
 * contract fails the gate instead of passing green.
 */

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const REPO_ROOT = join(__dirname, '..', '..')
const SCRIPTS_DIR = join(REPO_ROOT, 'plugins', 'dyc', 'skills', 'ui', 'scripts')

const PY_ENV = { ...process.env, PYTHONIOENCODING: 'utf-8' }

function commandExists(command: string): boolean {
  const probe = process.platform === 'win32' ? 'where' : 'which'
  return spawnSync(probe, [command], { stdio: 'ignore' }).status === 0
}

function chromeExists(): boolean {
  if (commandExists('google-chrome') || commandExists('chromium')) return true
  return existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
}

function resolvePython(): string {
  if (commandExists('python')) return 'python'
  if (commandExists('python3')) return 'python3'
  throw new Error('python 3.10+ is required to run the style explorer suite')
}

describe('style explorer (vendored oil-ui)', () => {
  it('runs the full unittest suite with no unexpected skips', () => {
    const nodePresent = commandExists('node')
    const chromePresent = chromeExists()
    const platformSkip = process.platform === 'win32' ? 0 : 1
    const expectedSkips = !nodePresent ? 5 : !chromePresent ? 3 + platformSkip : platformSkip

    const run = spawnSync(resolvePython(), ['-m', 'unittest', '-v', 'test_build_explorer'], {
      cwd: SCRIPTS_DIR,
      encoding: 'utf-8',
      timeout: 110_000,
      env: PY_ENV,
    })

    const output = `${run.stdout ?? ''}\n${run.stderr ?? ''}`
    expect(run.status, output).toBe(0)
    expect(output).toContain('Ran 57 tests')

    const summary = output.match(/^OK( \(skipped=\d+\))?$/m)
    expect(summary, output).not.toBeNull()

    const skipped = Number(summary?.[1]?.match(/\d+/)?.[0] ?? 0)
    if (skipped !== expectedSkips) {
      const skipLines = output
        .split(/\r?\n/)
        .filter(line => line.includes('skipped'))
        .join('\n')
      throw new Error(
        `expected ${expectedSkips} skip(s) from local capabilities, got ${skipped}. ` +
          `A render contract may have been skipped silently:\n${skipLines}`,
      )
    }
  })
})

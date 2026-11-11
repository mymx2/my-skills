/**
 * Deterministic design audits (Python stdlib).
 *
 * Runs the DESIGN.md structure audit and the design-debt scan against temp
 * fixtures. Asserts finding classes, token-aware downgrades, the fixed
 * hsl(var()) false positive, parser edge cases (flow maps, null groups, block
 * scalars, omitted groups, BOM/CRLF), the no-contract noise gate, glob
 * coverage, and meaningful exit codes.
 */

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vite-plus/test'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const REPO_ROOT = join(__dirname, '..', '..')
const UI_AUDIT = join(REPO_ROOT, 'plugins', 'dyc', 'skills', 'ui', 'scripts', 'audit_design_md.py')
const DEBT_AUDIT = join(
  REPO_ROOT,
  'plugins',
  'dyc',
  'skills',
  'check',
  'scripts',
  'audit_design_debt.py',
)
const PY_ENV = { ...process.env, PYTHONIOENCODING: 'utf-8' }

const VALID_DESIGN = `---
version: alpha
name: Fixture-design
description: Fixture for the DESIGN.md audit.
colors:
  primary: "#2563eb"
  on-primary: "#ffffff"
  ink: "#111827"
  body: "#374151"
  muted: "#6b7280"
  canvas: "#ffffff"
  surface: "#f9fafb"
  hairline: "#e5e7eb"
  danger: "#dc2626"
typography:
  display-lg:
    fontFamily: "Inter, sans-serif"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: 0px
  heading-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 24px
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: 0px
  caption:
    fontFamily: "Inter, sans-serif"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: 0px
  button-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: 0px
rounded:
  none: 0px
  sm: 6px
  md: 8px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  section: 64px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-md}"
    rounded: "{rounded.md}"
  button-primary-hover:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  button-primary-disabled:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.on-primary}"
  text-input:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
  text-input-focused:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
  table-row-selected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
  badge-error:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-primary}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
---
# Fixture Design

A compact fixture used to verify the DESIGN.md audit and the design-debt scan.

## Overview

This fixture describes a small product surface with a blue primary action, neutral text roles, a light canvas, and a danger state. It exists only to exercise the audit rules and does not represent a real brand or product direction.

## Colors

The palette uses semantic roles rather than raw scale names. \`{colors.primary}\` drives the main action, \`{colors.on-primary}\` is the foreground on it, and the canvas, surface, hairline, ink, body, muted, and danger roles cover the remaining product surfaces and states.

## Typography

The type scale covers display, heading, body, caption, and button roles. Each level records family, size, weight, line height, and letter spacing so an agent can apply it without inventing values.

## Layout

The layout uses a 4px spacing rhythm and a small radius scale. Containers align to a shared max width, and section spacing comes from the section token rather than a local margin.

## Elevation & Depth

Depth is expressed with surface steps and a single documented shadow. One-off shadows are not part of the contract; a new elevation level must be added as a token before feature code uses it.

## Shapes

Radii run from none to full. Buttons use the medium radius, cards use the same radius, and avatars use the full radius. Feature code should not invent intermediate radii for one component.

## Components

Buttons have primary, hover, and disabled states. Text inputs have default and focused states. Table rows have a selected state, badges have an error state, and cards compose the surface and radius tokens. Every state maps to a frontmatter component key.

## Do's and Don'ts

Use semantic tokens for color, spacing, typography, and radius. Do not hard-code hex values in feature code. Do not invent a new variant for a single page. Do not replace a shared primitive with local markup unless the component system has no equivalent.
`

const BAD_DESIGN = `---
version: alpha
name: Bad-design
description: Bad fixture.
colors:
  primary: "#999999"
  on-primary: "#ffffff"
  ink: "#111111"
typography:
  body-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
rounded:
  none: 0
spacing:
  sm: 8px
components:
  button-primary: "#999999"
---
# Bad Design

## Overview

Short.

## Components

See {colors.nope} for the missing role.
`

const BAD_SOURCE = `import { Button } from '@/components/ui/button'

export function BadForm() {
  return (
    <div style={{ padding: '12px' }}>
      <button className="bg-[#123456] text-[13px] px-[13px]">Submit</button>
      <input className="border" />
      <span style={{ color: 'hsl(var(--primary))' }}>ok</span>
    </div>
  )
}
`

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'design-audit-'))
  tempDirs.push(dir)
  return dir
}

function resolvePython(): string {
  const probe = process.platform === 'win32' ? 'where' : 'which'
  for (const candidate of ['python', 'python3']) {
    if (spawnSync(probe, [candidate], { stdio: 'ignore' }).status === 0) return candidate
  }
  throw new Error('python 3.10+ is required to run the design audit tests')
}

function run(script: string, args: string[]) {
  return spawnSync(resolvePython(), [script, ...args], {
    encoding: 'utf-8',
    timeout: 30_000,
    env: PY_ENV,
  })
}

function auditDesign(content: string, extraArgs: string[] = []) {
  const dir = makeTempDir()
  const file = join(dir, 'DESIGN.md')
  writeFileSync(file, content, 'utf-8')
  const runResult = run(UI_AUDIT, [file, '--contrast', '--json', ...extraArgs])
  const report = runResult.stdout ? JSON.parse(runResult.stdout) : null
  return { runResult, report }
}

function inlineColors(content: string): string {
  return content.replace(
    /colors:\n(?: {2}.*\n)+/,
    'colors: {primary: "#2563eb", on-primary: "#ffffff", ink: "#111827", body: "#374151", muted: "#6b7280", canvas: "#ffffff", surface: "#f9fafb", hairline: "#e5e7eb", danger: "#dc2626"}\n',
  )
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('audit_design_md.py', () => {
  it('passes a complete DESIGN.md and reports contrast pairs as information', () => {
    const { runResult, report } = auditDesign(VALID_DESIGN)
    expect(runResult.status, runResult.stdout).toBe(0)
    expect(report.ok).toBe(true)
    expect(
      report.findings.filter((item: { severity: string }) => item.severity === 'major'),
    ).toEqual([])
    expect(report.contrastPairs.length).toBeGreaterThan(0)
    expect(report.contrastPairs.some((pair: { grade: string }) => pair.grade === 'AAA')).toBe(true)
  })

  it('fails a thin DESIGN.md and reports sections, orphan references, shapes, and bare zero', () => {
    const { runResult, report } = auditDesign(BAD_DESIGN)
    expect(runResult.status).toBe(1)
    const rules = new Set(report.findings.map((item: { rule: string }) => item.rule))
    expect(rules).toContain('section-missing')
    expect(rules).toContain('token-ref-orphan')
    expect(rules).toContain('component-entry-shape')
    expect(rules).toContain('bare-zero')
    expect(rules).not.toContain('contrast')
    expect(report.contrastPairs.some((pair: { grade: string }) => pair.grade === 'Fail')).toBe(true)
    expect(report.ok).toBe(false)
  })

  it('rejects a file without frontmatter with a blocker', () => {
    const { runResult, report } = auditDesign('# No frontmatter\n')
    expect(runResult.status).toBe(1)
    expect(report.findings[0].rule).toBe('frontmatter-missing')
  })

  it('parses inline flow maps and block scalars without false group findings', () => {
    const content = inlineColors(VALID_DESIGN).replace(
      'description: Fixture for the DESIGN.md audit.',
      'description: |\n  Fixture for the DESIGN.md audit: it contains a colon: and stays valid.',
    )
    const { runResult, report } = auditDesign(content)
    expect(runResult.status, runResult.stdout).toBe(0)
    expect(report.ok).toBe(true)
    expect(report.counts.colors).toBe(9)
  })

  it('treats an empty group as missing', () => {
    const content = VALID_DESIGN.replace(/spacing:\n(?: {2}.*\n)+/, 'spacing:\n')
    const { runResult, report } = auditDesign(content)
    expect(runResult.status).toBe(1)
    const groupFindings = report.findings.filter(
      (item: { rule: string; title: string }) =>
        item.rule === 'group-missing' && item.title.includes('spacing'),
    )
    expect(groupFindings.length).toBe(1)
  })

  it('honors omitted groups', () => {
    const content = VALID_DESIGN.replace(/spacing:\n(?: {2}.*\n)+/, '').replace(
      'description: Fixture for the DESIGN.md audit.',
      'description: Fixture for the DESIGN.md audit.\nomitted: [spacing]',
    )
    const { runResult, report } = auditDesign(content)
    expect(runResult.status, runResult.stdout).toBe(0)
    expect(report.ok).toBe(true)
  })

  it('accepts spec-shape fixtures: aliases, object omitted, deep paths, optional fields', () => {
    const content = `---
name: Spec-shape
omitted:
  version: "not used yet"
  description: "not used yet"
colors:
  primary: "#2563eb"
  on-primary: "#ffffff"
typography:
  body-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0px
rounded:
  md: 8px
spacing:
  md: 16px
components:
  b:
    backgroundColor: "{colors.primary}"
---
# Spec Shape

## Overview

A fixture using alternate headings and object-style omitted.

## Colors

Semantic roles with a primary action.

## Typography

Body level only.

## Layout & Spacing

Four-pixel rhythm.

## Elevation & Depth

Surface steps.

## Shapes

Shared radius.

## Components

The component references {components.b.backgroundColor} through a deep path.

## Do's and Don'ts

Use tokens; do not hard-code.
`
    const { runResult, report } = auditDesign(content)
    expect(runResult.status, runResult.stdout).toBe(0)
    expect(report.ok).toBe(true)
    const majors = report.findings.filter((item: { severity: string }) => item.severity === 'major')
    expect(majors).toEqual([])
  })

  it('accepts BOM and CRLF input', () => {
    const content = `\uFEFF${VALID_DESIGN.replace(/\n/g, '\r\n')}`
    const { runResult, report } = auditDesign(content)
    expect(runResult.status, runResult.stdout).toBe(0)
    expect(report.ok).toBe(true)
  })

  it('flags tab indentation as a structural error', () => {
    const content = VALID_DESIGN.replace('  primary: "#2563eb"', '\tprimary: "#2563eb"')
    const { runResult, report } = auditDesign(content)
    expect(runResult.status).toBe(1)
    expect(report.findings.some((item: { rule: string }) => item.rule === 'frontmatter-tab')).toBe(
      true,
    )
  })

  it('supports --fail-on blocker without hiding major findings', () => {
    const { runResult, report } = auditDesign(BAD_DESIGN, ['--fail-on', 'blocker'])
    expect(report.ok).toBe(false)
    expect(runResult.status).toBe(0)
  })

  it('defaults to human-readable output', () => {
    const dir = makeTempDir()
    const file = join(dir, 'DESIGN.md')
    writeFileSync(file, VALID_DESIGN, 'utf-8')
    const runResult = run(UI_AUDIT, [file])
    expect(runResult.status).toBe(0)
    expect(runResult.stdout).toContain('OK')
    expect(() => JSON.parse(runResult.stdout)).toThrow()
  })
})

describe('audit_design_debt.py', () => {
  it('reports real debt without double counting or hsl(var()) false positives', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'DESIGN.md'), VALID_DESIGN, 'utf-8')
    writeFileSync(join(dir, 'src', 'BadForm.tsx'), BAD_SOURCE, 'utf-8')

    const runResult = run(DEBT_AUDIT, ['--root', dir, '--json'])
    expect(runResult.status).toBe(1)
    const report = JSON.parse(runResult.stdout)
    expect(report.summary['arbitrary-tailwind']).toBe(3)
    expect(report.summary['inline-style']).toBe(2)
    expect(report.summary['hard-coded-color']).toBeUndefined()
    expect(report.summary['functional-color']).toBeUndefined()
    const px = report.findings.find((item: { rule: string }) => item.rule === 'px-magic-number')
    expect(px?.severity).toBe('debt')
  })

  it('exits 0 when only debt-level findings remain', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'Wide.tsx'), '<div className="w-[437px]" />\n', 'utf-8')

    const runResult = run(DEBT_AUDIT, ['--root', dir, '--json'])
    expect(runResult.status).toBe(0)
    const report = JSON.parse(runResult.stdout)
    expect(report.ok).toBe(true)
    expect(report.summary['arbitrary-tailwind']).toBe(1)
  })

  it('ignores token values declared in DESIGN.md for color severity', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'DESIGN.md'), VALID_DESIGN, 'utf-8')
    writeFileSync(join(dir, 'src', 'TokenColor.tsx'), '<div color="#2563eb" />\n', 'utf-8')

    const runResult = run(DEBT_AUDIT, ['--root', dir, '--json'])
    expect(runResult.status).toBe(0)
    const report = JSON.parse(runResult.stdout)
    const finding = report.findings.find(
      (item: { rule: string }) => item.rule === 'hard-coded-color',
    )
    expect(finding?.severity).toBe('debt')
  })

  it('downgrades majors and reports one notice when no DESIGN.md exists', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'NoContract.tsx'), '<div color="#123456" />\n', 'utf-8')

    const runResult = run(DEBT_AUDIT, ['--root', dir, '--json'])
    expect(runResult.status).toBe(0)
    const report = JSON.parse(runResult.stdout)
    expect(report.contractAvailable).toBe(false)
    expect(report.summary['design-md-missing']).toBe(1)
    const color = report.findings.find((item: { rule: string }) => item.rule === 'hard-coded-color')
    expect(color?.severity).toBe('minor')
  })

  it('scans direct children and nested directories', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'src', 'nested'), { recursive: true })
    writeFileSync(join(dir, 'src', 'App.tsx'), '<div className="w-[437px]" />\n', 'utf-8')
    writeFileSync(join(dir, 'src', 'nested', 'Deep.tsx'), '<div className="h-[91px]" />\n', 'utf-8')

    const runResult = run(DEBT_AUDIT, ['--root', dir, '--json'])
    const report = JSON.parse(runResult.stdout)
    expect(report.scannedFileCount).toBe(2)
    expect(report.summary['arbitrary-tailwind']).toBe(2)
  })

  it('supports --fail-on debt threshold', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'Wide.tsx'), '<div className="w-[437px]" />\n', 'utf-8')

    const defaultRun = run(DEBT_AUDIT, ['--root', dir, '--json'])
    expect(defaultRun.status).toBe(0)
    const debtRun = run(DEBT_AUDIT, ['--root', dir, '--json', '--fail-on', 'debt'])
    expect(debtRun.status).toBe(1)
  })

  it('does not skip CSS id selectors as comments', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'style.css'), '#hero { color: #ff0000; }\n', 'utf-8')

    const runResult = run(DEBT_AUDIT, ['--root', dir, '--json'])
    const report = JSON.parse(runResult.stdout)
    expect(report.summary['hard-coded-color']).toBe(1)
  })

  it('reports rgb with var alpha but skips pure token functions', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(
      join(dir, 'src', 'Colors.css'),
      '.a { color: rgb(0 0 0 / var(--alpha)); }\n.b { color: hsl(var(--primary)); }\n.c { color: rgb(var(--r) var(--g) var(--b)); }\n',
      'utf-8',
    )

    const runResult = run(DEBT_AUDIT, ['--root', dir, '--json'])
    const report = JSON.parse(runResult.stdout)
    const functional = report.findings.filter(
      (item: { rule: string }) => item.rule === 'functional-color',
    )
    expect(functional.length).toBe(1)
    expect(functional[0].observed).toContain('rgb(')
  })
})

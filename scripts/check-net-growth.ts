#!/usr/bin/env node
/**
 * check-net-growth.ts — 净增 diff 门（PR 级，warn-only 阶段）。
 *
 * 把 agents.md 的"蒸馏净增约束"机械化：对 merge-base..HEAD 的 diff，
 * 技能 Markdown（plugins 下各插件 skills 段）与 AGENTS.md 的修改文件
 * 新增行数应 <= 删除行数。全新文件豁免但打印（新技能由触发区分度门把关）；
 * 搬家（-M 识别的 rename）按修改计，防止换路径逃出预算。
 * PR 任意 commit 带 `Net-Growth-Exception: <reason>` trailer 即整单豁免
 * （git trailers 原生解析，正文提及不算；合并前消费，squash 丢失无妨）。
 *
 * warn-only：超预算只警告不拦截（exit 0）；git 操作失败说明门禁本身坏了，
 * exit 1 要求修门而不是放行。转正标准：>=20 个 PR 观察、误报率 <10%、
 * 警告全部闭环后再考虑改 fail。
 *
 * 用法: node scripts/check-net-growth.ts --base origin/main
 * 零第三方依赖，Node >= 23 直接运行（原生 type stripping）。
 */

import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export interface FileChange {
  path: string
  status: string
  added: number
  deleted: number
}

/** 管辖范围：技能 Markdown 与根 AGENTS.md（大小写敏感，CI 在 Linux 上跑）。 */
export function isCoveredPath(p: string): boolean {
  return p === 'AGENTS.md' || /^plugins\/[^/]+\/skills\/[^/]+\/.*\.md$/.test(p)
}

/** 解析 git diff --numstat（--no-renames 下无 old => new 形态；二进制行跳过）。 */
export function parseNumstat(text: string): Map<string, { added: number; deleted: number }> {
  const out = new Map<string, { added: number; deleted: number }>()
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const [a, d, ...rest] = line.split('\t')
    const added = Number(a)
    const deleted = Number(d)
    if (!Number.isFinite(added) || !Number.isFinite(deleted)) continue
    out.set(rest.join('\t'), { added, deleted })
  }
  return out
}

/** 解析 git diff --name-status 的 A/M/D 单路径行；R/C 双路径行由 parseRenames 负责。 */
export function parseNameStatus(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const [status, ...rest] = line.split('\t')
    if (rest.length !== 1) continue
    out.set(rest[0], status)
  }
  return out
}

/** 解析 -M 输出中的 rename 行（R<score>\told\tnew），返回 new -> old。 */
export function parseRenames(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const [status, oldPath, newPath] = line.split('\t')
    if (status?.startsWith('R') && oldPath && newPath) out.set(newPath, oldPath)
  }
  return out
}

/** 净增判定：修改文件 added > deleted 即超预算；新增文件豁免但单列。 */
export function evaluateGrowth(changes: FileChange[]): {
  violations: FileChange[]
  exemptNew: FileChange[]
} {
  return {
    violations: changes.filter(c => c.status === 'M' && c.added > c.deleted),
    exemptNew: changes.filter(c => c.status === 'A'),
  }
}

/** PR 级豁免：git trailers 解析出的 Net-Growth-Exception 值有非空行（正文提及不算）。 */
export function hasExemptionTrailer(trailerValues: string): boolean {
  return trailerValues.split(/\r?\n/).some(line => line.trim().length > 0)
}

function git(repo: string, ...args: string[]): string {
  // core.quotepath=false：非 ASCII 路径原样输出，否则中文路径被八进制转义后静默漏检
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: repo,
    encoding: 'utf8',
  })
}

function main(): number {
  const argv = process.argv.slice(2)
  const arg = (name: string, fallback: string): string => {
    const i = argv.indexOf(name)
    return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback
  }
  const repo = path.resolve(
    arg('--repo-root', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')),
  )
  const base = arg('--base', 'origin/main')

  let mergeBase: string
  let changes: FileChange[]
  let logText: string
  try {
    mergeBase = git(repo, 'merge-base', base, 'HEAD').trim()
    const statusText = git(repo, 'diff', '--name-status', '-M', mergeBase, 'HEAD')
    const status = parseNameStatus(statusText)
    const renames = parseRenames(statusText)
    // numstat 用 --no-renames：rename 拆成 A(new)+D(old)，合成 M 时 added 取新路径、deleted 取旧路径
    const numstat = parseNumstat(git(repo, 'diff', '--numstat', '--no-renames', mergeBase, 'HEAD'))
    changes = [...status.entries()]
      .filter(([p]) => isCoveredPath(p))
      .map(([p, s]) => ({
        path: p,
        status: s,
        added: numstat.get(p)?.added ?? 0,
        deleted: numstat.get(p)?.deleted ?? 0,
      }))
    for (const [newPath, oldPath] of renames) {
      if (!isCoveredPath(newPath)) continue
      changes.push({
        path: newPath,
        status: 'M',
        added: numstat.get(newPath)?.added ?? 0,
        deleted: numstat.get(oldPath)?.deleted ?? 0,
      })
    }
    logText = git(
      repo,
      'log',
      '--format=%(trailers:key=Net-Growth-Exception,valueonly)',
      `${mergeBase}..HEAD`,
    )
  } catch (err) {
    console.error(
      `net-growth gate broken (git failed): ${err instanceof Error ? err.message : String(err)}`,
    )
    console.error('Fix the gate (fetch-depth: 0? base ref reachable?) rather than ignoring this.')
    return 1
  }

  const lines: string[] = []
  if (changes.length === 0) {
    lines.push('net-growth: no covered Markdown changes')
  } else if (hasExemptionTrailer(logText)) {
    lines.push('net-growth: Net-Growth-Exception trailer present, budget skipped for this PR')
  } else {
    const { violations, exemptNew } = evaluateGrowth(changes)
    for (const c of exemptNew) lines.push(`net-growth: new file exempt ${c.path} (+${c.added})`)
    for (const c of violations) {
      const msg = `WARN net-growth: ${c.path} +${c.added}/-${c.deleted} (added > deleted; merge/dedupe or add Net-Growth-Exception trailer)`
      lines.push(msg)
      if (process.env.GITHUB_ACTIONS) console.log(`::warning file=${c.path}::${msg}`)
    }
    if (violations.length === 0) lines.push('net-growth: within budget')
  }
  for (const line of lines) console.log(line)
  const summary = process.env.GITHUB_STEP_SUMMARY
  if (summary) appendFileSync(summary, `${lines.map(l => `- ${l}`).join('\n')}\n`)
  return 0
}

const isMain =
  !!process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) process.exit(main())

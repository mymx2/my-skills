#!/usr/bin/env node
/**
 * check-duplication.ts — 技能内重复检测门禁（仓库级）。
 *
 * 同一技能的 SKILL.md 与 references/ 之间做句子级查重，防止"单一事实源"
 * 靠约定空转。口径：
 *   - 结构性豁免：frontmatter、代码围栏、表格行、标题、文件头引导区
 *     （首个内容行之前连续的 blockquote/标题/空行，覆盖来源标注与路由句）；
 *   - 句长过滤：归一化后 >=20 字符且（>=10 个汉字或 >=40 字符），碎片不进入比对；
 *   - 精确重复（归一化哈希相等）或字符 3-gram Jaccard >= 0.7 判重复对；
 *   - 涉及 SKILL.md 的对只 report（常驻契约与 reference 的有意呼应不拦）；
 *   - reference 之间的对受门禁：入库 baseline 即"双副本登记"，只拦新增；
 *     句子被改动会改变哈希、脱离登记，强制重新审查。跨技能不查（隔离副本合法）。
 *
 * 用法:
 *   node scripts/check-duplication.ts                   # 门禁：新增重复对即 exit 1
 *   node scripts/check-duplication.ts --report          # 盘点：打印全部重复对
 *   node scripts/check-duplication.ts --update-baseline # 审查后重新登记
 * 零第三方依赖，Node >= 23 直接运行（原生 type stripping）。
 */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SEP_RE } from '../plugins/dyc/skills/forge/scripts/checks-content.ts'
import { findSkillDirs, referenceFiles, stripFrontmatter } from './check-orphaned-references.ts'

export const JACCARD_THRESHOLD = 0.7
const BASELINE_REL = 'scripts/baselines/skill-duplication.json'

export interface Sentence {
  file: string
  line: number
  text: string
  norm: string
}

export interface DupPair {
  fileA: string
  lineA: number
  textA: string
  hashA: string
  fileB: string
  lineB: number
  textB: string
  hashB: string
  score: number
  involvesSkillMd: boolean
}

/** 归一化：小写，只留汉字与字母数字（标点、空白、Markdown 记号全部去除）。 */
export function normalizeSentence(s: string): string {
  return s.toLowerCase().replace(/[^\p{Script=Han}a-z0-9]/gu, '')
}

/** 句长过滤：碎片不进比对；中文句 >=20 字符且 >=10 汉字，纯英文句 >=40 字符。 */
export function passesFilter(norm: string): boolean {
  if (norm.length < 20) return false
  const cjk = (norm.match(/\p{Script=Han}/gu) ?? []).length
  return cjk >= 10 || norm.length >= 40
}

/**
 * 从 Markdown 提取可比对句子。豁免 frontmatter、代码围栏、表格、标题、
 * 文件头引导区（首个内容行前的连续 blockquote/标题/空行——引导区是登记外的
 * 合法副本位，来源标注与路由句放这里）。围栏按 CommonMark 同型闭合：
 * 只有同字符且不少于开启长度的纯围栏行才能关闭，围栏内异型标记是内容。
 */
export function extractSentences(text: string, file: string): Sentence[] {
  const lines = stripFrontmatter(text).split(/\r\n|\r|\n/)
  const out: Sentence[] = []
  let fence: string | null = null
  let inHeader = true
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const trimmed = raw.trim()
    const fenceMark = trimmed.match(/^(`{3,}|~{3,})/)
    if (fenceMark) {
      inHeader = false
      if (fence === null) {
        fence = fenceMark[1]
      } else if (
        fenceMark[1][0] === fence[0] &&
        fenceMark[1].length >= fence.length &&
        trimmed === fenceMark[1]
      ) {
        fence = null
      }
      continue
    }
    if (fence !== null) continue
    if (!trimmed) continue
    const isHeading = /^#{1,6}\s/.test(trimmed)
    const isQuote = trimmed.startsWith('>')
    if (inHeader) {
      if (isHeading || isQuote) continue
      inHeader = false
    }
    if (isHeading) continue
    if (trimmed.startsWith('|') || SEP_RE.test(trimmed)) continue
    const prose = trimmed
      .replace(/^>\s?/, '')
      .replace(/^(?:[-*+]|\d+\.)\s+/, '')
      .replace(/\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/[`*_]/g, '')
    for (const part of prose.split(/(?<=[。；！？])|(?<=[.;!?])(?=\s|$)/)) {
      const sentence = part.trim()
      const norm = normalizeSentence(sentence)
      if (passesFilter(norm)) out.push({ file, line: i + 1, text: sentence, norm })
    }
  }
  return out
}

/** 字符 3-gram 集合。 */
export function shingles(norm: string): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i + 3 <= norm.length; i++) out.add(norm.slice(i, i + 3))
  return out
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const g of a) if (b.has(g)) shared++
  return shared / (a.size + b.size - shared)
}

export function hashNorm(norm: string): string {
  return createHash('sha1').update(norm).digest('hex')
}

/**
 * 在一个技能的句子集合里找跨文件重复对。倒排索引生成候选，避免全量两两比对。
 * 同一对文件间同一哈希组合只保留一对（多个句子撞同一对时取首个）。
 */
export function findDuplicatePairs(sentences: Sentence[]): DupPair[] {
  const grams = sentences.map(s => shingles(s.norm))
  const index = new Map<string, number[]>()
  for (let i = 0; i < sentences.length; i++) {
    for (const g of grams[i]) {
      const bucket = index.get(g)
      if (bucket) bucket.push(i)
      else index.set(g, [i])
    }
  }
  const candidates = new Set<string>()
  for (const bucket of index.values()) {
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const a = Math.min(bucket[i], bucket[j])
        const b = Math.max(bucket[i], bucket[j])
        candidates.add(`${a}:${b}`)
      }
    }
  }
  const pairs = new Map<string, DupPair>()
  for (const key of candidates) {
    const [ai, bi] = key.split(':').map(Number)
    const a = sentences[ai]
    const b = sentences[bi]
    if (a.file === b.file) continue
    const exact = a.norm === b.norm
    const score = exact ? 1 : jaccard(grams[ai], grams[bi])
    if (!exact && score < JACCARD_THRESHOLD) continue
    const [first, second] = a.file < b.file ? [a, b] : [b, a]
    const hashA = hashNorm(first.norm)
    const hashB = hashNorm(second.norm)
    const pairKey = `${first.file}|${second.file}|${hashA}|${hashB}`
    if (!pairs.has(pairKey)) {
      pairs.set(pairKey, {
        fileA: first.file,
        lineA: first.line,
        textA: first.text,
        hashA,
        fileB: second.file,
        lineB: second.line,
        textB: second.text,
        hashB,
        score,
        involvesSkillMd: first.file === 'SKILL.md' || second.file === 'SKILL.md',
      })
    }
  }
  return [...pairs.values()].sort((x, y) =>
    `${x.fileA}|${x.fileB}|${x.hashA}`.localeCompare(`${y.fileA}|${y.fileB}|${y.hashA}`),
  )
}

/** 收集一个技能的比对句子（SKILL.md + references/ 递归，POSIX 相对路径）。 */
export function collectSkillSentences(skillDir: string): Sentence[] {
  const files = [path.join(skillDir, 'SKILL.md'), ...referenceFiles(skillDir)]
  return files.flatMap(file =>
    extractSentences(
      readFileSync(file, 'utf8'),
      path.relative(skillDir, file).split(path.sep).join('/'),
    ),
  )
}

export interface BaselineEntry {
  skill: string
  fileA: string
  fileB: string
  hashA: string
  hashB: string
  score: number
  excerptA: string
  excerptB: string
}

export function pairKey(skill: string, p: DupPair): string {
  return `${skill}|${p.fileA}|${p.fileB}|${p.hashA}|${p.hashB}`
}

/** 门禁判定：gated（reference 之间）对中不在 baseline 的即新增；baseline 里消失的列为 stale。 */
export function diffAgainstBaseline(
  current: Array<{ skill: string; pair: DupPair }>,
  baseline: BaselineEntry[],
): { fresh: Array<{ skill: string; pair: DupPair }>; stale: BaselineEntry[] } {
  const registered = new Set(
    baseline.map(e => `${e.skill}|${e.fileA}|${e.fileB}|${e.hashA}|${e.hashB}`),
  )
  const gated = current.filter(({ pair }) => !pair.involvesSkillMd)
  const fresh = gated.filter(({ skill, pair }) => !registered.has(pairKey(skill, pair)))
  const currentKeys = new Set(gated.map(({ skill, pair }) => pairKey(skill, pair)))
  const stale = baseline.filter(
    e => !currentKeys.has(`${e.skill}|${e.fileA}|${e.fileB}|${e.hashA}|${e.hashB}`),
  )
  return { fresh, stale }
}

function collectAll(root: string): Array<{ skill: string; pair: DupPair }> {
  const out: Array<{ skill: string; pair: DupPair }> = []
  for (const dir of findSkillDirs(root)) {
    const skill = path.basename(dir)
    for (const pair of findDuplicatePairs(collectSkillSentences(dir))) out.push({ skill, pair })
  }
  return out
}

function excerpt(text: string): string {
  return text.length > 100 ? `${text.slice(0, 100)}…` : text
}

function printPair(skill: string, p: DupPair): void {
  const tag = p.involvesSkillMd ? 'report' : 'gate'
  console.log(
    `[${tag}] ${skill}: ${p.fileA}:${p.lineA} <-> ${p.fileB}:${p.lineB} (jaccard=${p.score.toFixed(2)})`,
  )
  console.log(`  A: ${excerpt(p.textA)}`)
  console.log(`  B: ${excerpt(p.textB)}`)
}

function main(): number {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const mode = process.argv[2] ?? ''
  const all = collectAll(root)
  const baselinePath = path.join(root, BASELINE_REL)

  if (mode === '--report') {
    for (const { skill, pair } of all) printPair(skill, pair)
    console.log(
      `\n${all.length} pair(s) total (${all.filter(x => !x.pair.involvesSkillMd).length} gated)`,
    )
    return 0
  }

  if (mode === '--update-baseline') {
    const entries: BaselineEntry[] = all
      .filter(({ pair }) => !pair.involvesSkillMd)
      .map(({ skill, pair }) => ({
        skill,
        fileA: pair.fileA,
        fileB: pair.fileB,
        hashA: pair.hashA,
        hashB: pair.hashB,
        score: pair.score,
        excerptA: excerpt(pair.textA),
        excerptB: excerpt(pair.textB),
      }))
    mkdirSync(path.dirname(baselinePath), { recursive: true })
    writeFileSync(baselinePath, `${JSON.stringify({ pairs: entries }, null, 2)}\n`)
    console.log(`baseline updated: ${entries.length} registered pair(s) -> ${BASELINE_REL}`)
    return 0
  }

  const baseline: BaselineEntry[] = existsSync(baselinePath)
    ? JSON.parse(readFileSync(baselinePath, 'utf8')).pairs
    : []
  const { fresh, stale } = diffAgainstBaseline(all, baseline)
  for (const { skill, pair } of all.filter(x => x.pair.involvesSkillMd)) printPair(skill, pair)
  if (stale.length > 0) {
    console.log(
      `note: ${stale.length} baseline entry(ies) no longer present; prune with --update-baseline`,
    )
  }
  if (fresh.length > 0) {
    console.error('\nNEW DUPLICATE PAIRS (reference <-> reference, not registered):')
    for (const { skill, pair } of fresh) printPair(skill, pair)
    console.error(
      '\nMerge/dedupe the copies, or register intentional copies after review' +
        ' with --update-baseline (baseline = 双副本登记).',
    )
    return 1
  }
  console.log('OK: no new duplicate pairs')
  return 0
}

const isMain =
  !!process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) process.exit(main())

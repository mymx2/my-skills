#!/usr/bin/env node
/**
 * check-orphaned-references.ts — 孤儿 reference 反向门禁（仓库级）。
 *
 * 每个技能的 references/ 下全部 .md（递归）必须被 SKILL.md 正文按路径提及，
 * 未被任何流程加载的 reference 是死重。提及口径复用 forge 规则库的 REF_PATTERN
 * （全文匹配，含表格与行内代码；frontmatter 里的提及不算）。
 * 正向存在性（提到的文件必须存在）由 forge 校验器负责，本脚本只管反向。
 *
 * 用法: node scripts/check-orphaned-references.ts
 * 零第三方依赖，Node >= 23 直接运行（原生 type stripping）。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  REF_PATTERN,
  SCAN_EXCLUDED_DIRS,
} from '../plugins/dyc/skills/forge/scripts/checks-content.ts'

/** 去掉 frontmatter 块（文件首行 --- 到下一个 ---），返回正文。 */
export function stripFrontmatter(text: string): string {
  const lines = text.split(/\r\n|\r|\n/)
  if (lines[0] !== '---') return text
  const end = lines.indexOf('---', 1)
  return end === -1 ? text : lines.slice(end + 1).join('\n')
}

/** 递归收集 references/ 下的 *.md（目录不存在时返回空）。 */
export function referenceFiles(skillDir: string): string[] {
  const refDir = path.join(skillDir, 'references')
  if (!existsSync(refDir)) return []
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SCAN_EXCLUDED_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full)
    }
  }
  walk(refDir)
  return out.sort()
}

/**
 * 返回 skillDir 下未被 SKILL.md 正文提及的 reference（POSIX 相对路径）。
 * 只认 REF_PATTERN 口径的路径提及（references/...），裸文件名不算——
 * description 里的普通词（如 "documentation"）不能替同名文件免检。
 */
export function findOrphanedReferences(skillDir: string): string[] {
  const body = stripFrontmatter(readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8'))
  const mentioned = new Set<string>()
  for (const m of body.matchAll(REF_PATTERN)) mentioned.add(m[0])
  return referenceFiles(skillDir)
    .map(file => path.relative(skillDir, file).split(path.sep).join('/'))
    .filter(rel => !mentioned.has(rel))
}

/** 发现仓库里全部技能目录（plugins 下各插件 skills 段，含 SKILL.md，跳过 *-workspace）。 */
export function findSkillDirs(root: string): string[] {
  const pluginsDir = path.join(root, 'plugins')
  if (!existsSync(pluginsDir)) return []
  const out: string[] = []
  for (const plugin of readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!plugin.isDirectory() || SCAN_EXCLUDED_DIRS.has(plugin.name)) continue
    const skillsDir = path.join(pluginsDir, plugin.name, 'skills')
    if (!existsSync(skillsDir)) continue
    for (const skill of readdirSync(skillsDir, { withFileTypes: true })) {
      if (!skill.isDirectory() || skill.name.endsWith('-workspace')) continue
      if (SCAN_EXCLUDED_DIRS.has(skill.name)) continue
      const dir = path.join(skillsDir, skill.name)
      if (existsSync(path.join(dir, 'SKILL.md'))) out.push(dir)
    }
  }
  return out.sort()
}

function main(): number {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const orphans: string[] = []
  for (const dir of findSkillDirs(root)) {
    const rel = path.relative(root, dir).split(path.sep).join('/')
    const found = findOrphanedReferences(dir)
    if (found.length > 0) {
      for (const ref of found) orphans.push(`${rel}/${ref}`)
    } else {
      console.log(`ok: no orphaned references ${rel}`)
    }
  }
  if (orphans.length > 0) {
    console.error('ORPHANED REFERENCES (not mentioned in SKILL.md body):')
    for (const ref of orphans) console.error(`  - ${ref}`)
    console.error('Load them from a SKILL.md process step (references/<file>.md) or delete them.')
    return 1
  }
  console.log('OK: no orphaned references')
  return 0
}

const isMain =
  !!process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) process.exit(main())

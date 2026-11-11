/**
 * check-orphaned-references.ts 的单元测试 + 真实树门禁。
 *
 * fixture 写在系统临时目录；真实树断言当前仓库零孤儿（与 skill-evals.test.ts
 * 的登记门同一模式：vp test 即 CI 门禁，无需另接 test 链）。
 */

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'
import {
  findOrphanedReferences,
  findSkillDirs,
  stripFrontmatter,
} from '../check-orphaned-references.ts'

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))

function writeFile(root: string, rel: string, text: string): string {
  const file = join(root, rel)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, text)
  return file
}

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'orphan-'))
}

describe('stripFrontmatter', () => {
  it('去掉首尾 --- 之间的块', () => {
    expect(stripFrontmatter('---\nname: x\n---\nbody\n')).toBe('body\n')
  })
  it('无 frontmatter 时原样返回', () => {
    expect(stripFrontmatter('# title\n')).toBe('# title\n')
  })
})

describe('findOrphanedReferences', () => {
  it('表格行内代码里的路径提及算数（不剥 inline code / 表格）', () => {
    const root = tmp()
    const skill = join(root, 'skills', 'demo')
    writeFile(
      root,
      'skills/demo/SKILL.md',
      '| 场景 | 加载 |\n| --- | --- |\n| 审计 | `references/guide.md` |\n',
    )
    writeFile(root, 'skills/demo/references/guide.md', '# guide\n')
    expect(findOrphanedReferences(skill)).toEqual([])
  })

  it('未被提及的 reference 判孤儿', () => {
    const root = tmp()
    const skill = join(root, 'skills', 'demo')
    writeFile(root, 'skills/demo/SKILL.md', 'body\n')
    writeFile(root, 'skills/demo/references/dead.md', '# dead\n')
    expect(findOrphanedReferences(skill)).toEqual(['references/dead.md'])
  })

  it('嵌套子目录按完整相对路径匹配', () => {
    const root = tmp()
    const skill = join(root, 'skills', 'demo')
    writeFile(root, 'skills/demo/SKILL.md', 'Load `references/playbooks/db.md` when SQL appears.\n')
    writeFile(root, 'skills/demo/references/playbooks/db.md', '# db\n')
    expect(findOrphanedReferences(skill)).toEqual([])
  })

  it('frontmatter 里的提及不算', () => {
    const root = tmp()
    const skill = join(root, 'skills', 'demo')
    writeFile(
      root,
      'skills/demo/SKILL.md',
      '---\nname: demo\ndescription: see references/guide.md\n---\nbody\n',
    )
    writeFile(root, 'skills/demo/references/guide.md', '# guide\n')
    expect(findOrphanedReferences(skill)).toEqual(['references/guide.md'])
  })

  it('裸文件名不算提及（普通词不能替同名文件免检）', () => {
    const root = tmp()
    const skill = join(root, 'skills', 'demo')
    writeFile(root, 'skills/demo/SKILL.md', 'Write documentation for the user.\n')
    writeFile(root, 'skills/demo/references/documentation.md', '# doc\n')
    expect(findOrphanedReferences(skill)).toEqual(['references/documentation.md'])
  })

  it('非 .md 文件不在管辖范围', () => {
    const root = tmp()
    const skill = join(root, 'skills', 'demo')
    writeFile(root, 'skills/demo/SKILL.md', 'body\n')
    writeFile(root, 'skills/demo/references/template.txt', 'asset\n')
    expect(findOrphanedReferences(skill)).toEqual([])
  })
})

describe('仓库门禁：零孤儿 reference', () => {
  it('当前树每个技能的 references 全部被 SKILL.md 正文提及', () => {
    const dirs = findSkillDirs(REPO_ROOT)
    expect(dirs.length).toBeGreaterThanOrEqual(12)
    const orphans = dirs.flatMap(dir => findOrphanedReferences(dir))
    expect(orphans).toEqual([])
  })
})

/**
 * check-net-growth.ts 的单元测试 + 临时 git 仓库端到端。
 *
 * 纯函数锁定解析与判定口径；集成测试在 tmpdir 建真实 git 仓库验证
 * warn-only 行为：超预算警告但 exit 0、新文件豁免、trailer 整单豁免。
 */

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'
import {
  evaluateGrowth,
  hasExemptionTrailer,
  isCoveredPath,
  parseNameStatus,
  parseNumstat,
  parseRenames,
} from '../check-net-growth.ts'

const SCRIPT = fileURLToPath(new URL('../check-net-growth.ts', import.meta.url))

describe('isCoveredPath', () => {
  it('管辖技能 Markdown 与 AGENTS.md（大小写敏感）', () => {
    expect(isCoveredPath('AGENTS.md')).toBe(true)
    expect(isCoveredPath('agents.md')).toBe(false)
    expect(isCoveredPath('plugins/dyc/skills/check/SKILL.md')).toBe(true)
    expect(isCoveredPath('plugins/dyc/skills/check/references/x.md')).toBe(true)
    expect(isCoveredPath('plugins/dyc/skills/check/scripts/x.py')).toBe(false)
    expect(isCoveredPath('plugins/dyc/plugin.json')).toBe(false)
    expect(isCoveredPath('evals/README.md')).toBe(false)
  })
})

describe('numstat / name-status 解析', () => {
  it('numstat 跳过二进制行', () => {
    const got = parseNumstat('3\t1\ta.md\n-\t-\tbin.png\n3\t1\tb.md\n')
    expect(got.get('a.md')).toEqual({ added: 3, deleted: 1 })
    expect(got.has('bin.png')).toBe(false)
  })
  it('name-status 解析 A/M/D', () => {
    const got = parseNameStatus('M\ta.md\nA\tb.md\nD\tc.md\n')
    expect(got.get('a.md')).toBe('M')
    expect(got.get('b.md')).toBe('A')
    expect(got.get('c.md')).toBe('D')
  })
  it('name-status 跳过 R 双路径行，由 parseRenames 接管', () => {
    const got = parseNameStatus('R100\told.md\tnew.md\nM\ta.md\n')
    expect(got.size).toBe(1)
    expect(got.get('a.md')).toBe('M')
    const renames = parseRenames('R100\told.md\tnew.md\nM\ta.md\n')
    expect(renames.get('new.md')).toBe('old.md')
    expect(renames.size).toBe(1)
  })
})

describe('evaluateGrowth / trailer', () => {
  it('修改文件超预算判违规，新增豁免，删除不算', () => {
    const { violations, exemptNew } = evaluateGrowth([
      { path: 'a.md', status: 'M', added: 5, deleted: 1 },
      { path: 'b.md', status: 'M', added: 2, deleted: 2 },
      { path: 'c.md', status: 'A', added: 99, deleted: 0 },
      { path: 'd.md', status: 'D', added: 0, deleted: 50 },
    ])
    expect(violations.map(c => c.path)).toEqual(['a.md'])
    expect(exemptNew.map(c => c.path)).toEqual(['c.md'])
  })
  it('trailer 值非空才豁免（输入是 git trailers 解析结果，正文提及不会进入）', () => {
    expect(hasExemptionTrailer('new skill landed\n')).toBe(true)
    expect(hasExemptionTrailer('')).toBe(false)
    expect(hasExemptionTrailer('  \n\n')).toBe(false)
  })
})

describe('端到端（临时 git 仓库，warn-only）', () => {
  function fixture() {
    const repo = mkdtempSync(join(tmpdir(), 'netgrowth-'))
    const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' })
    const commit = (msg: string) =>
      git(
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '-m',
        msg,
      )
    const write = (rel: string, text: string) => {
      const file = join(repo, rel)
      mkdirSync(join(file, '..'), { recursive: true })
      writeFileSync(file, text)
    }
    const run = (): string =>
      execFileSync(process.execPath, [SCRIPT, '--repo-root', repo, '--base', 'main'], {
        encoding: 'utf8',
      })
    git('init', '-b', 'main')
    return { repo, git, commit, write, run }
  }

  it('超预算警告但 exit 0；新文件豁免；trailer 整单豁免', () => {
    const { git, commit, write, run } = fixture()
    write('AGENTS.md', '# root\n')
    write('plugins/dyc/skills/demo/SKILL.md', 'line one\n')
    git('add', 'AGENTS.md', 'plugins')
    commit('base')
    git('checkout', '-b', 'feature')

    write('plugins/dyc/skills/demo/SKILL.md', 'line one\nline two\nline three\nline four\n')
    git('add', 'plugins')
    commit('grow skill')
    write('plugins/dyc/skills/demo/references/new.md', '# new\n\n'.repeat(30))
    git('add', 'plugins')
    commit('add reference')

    const out = run()
    expect(out).toContain('WARN net-growth: plugins/dyc/skills/demo/SKILL.md +3/-0')
    expect(out).toContain('new file exempt plugins/dyc/skills/demo/references/new.md')

    write('AGENTS.md', '# root\n\nextra\n')
    git('add', 'AGENTS.md')
    commit('grow root\n\nNet-Growth-Exception: fixture exercises the escape hatch')
    const out2 = run()
    expect(out2).toContain('trailer present')
    expect(out2).not.toContain('WARN net-growth')
  })

  it('中文路径被管辖（core.quotepath=false 防八进制转义漏检）', () => {
    const { git, commit, write, run } = fixture()
    write('plugins/dyc/skills/demo/references/中文.md', '一行\n')
    git('add', 'plugins')
    commit('base')
    git('checkout', '-b', 'feature')
    write('plugins/dyc/skills/demo/references/中文.md', '一行\n二行\n三行\n四行\n')
    git('add', 'plugins')
    commit('grow')
    expect(run()).toContain('WARN net-growth: plugins/dyc/skills/demo/references/中文.md +3/-0')
  })

  it('搬家按修改计：纯搬家在预算内，搬家加增写超预算', () => {
    const { git, commit, write, run } = fixture()
    const body = '内容行\n'.repeat(30)
    write('plugins/dyc/skills/demo/references/old.md', body)
    git('add', 'plugins')
    commit('base')
    git('checkout', '-b', 'feature')
    git(
      'mv',
      'plugins/dyc/skills/demo/references/old.md',
      'plugins/dyc/skills/demo/references/new.md',
    )
    commit('pure move')
    expect(run()).toContain('within budget')

    write('plugins/dyc/skills/demo/references/new.md', `${body}增写一行\n增写两行\n`)
    git('add', 'plugins')
    commit('move and grow')
    expect(run()).toContain('WARN net-growth: plugins/dyc/skills/demo/references/new.md +32/-30')
  })

  it('正文提及 trailer 不豁免，真 trailer 才豁免', () => {
    const { git, commit, write, run } = fixture()
    write('plugins/dyc/skills/demo/SKILL.md', 'one\n')
    git('add', 'plugins')
    commit('base')
    git('checkout', '-b', 'feature')
    write('plugins/dyc/skills/demo/SKILL.md', 'one\ntwo\nthree\n')
    git('add', 'plugins')
    commit('grow\n\nsee Net-Growth-Exception: mentioned in body, not a trailer\n\nfooter')
    expect(run()).toContain('WARN net-growth')

    write('plugins/dyc/skills/demo/SKILL.md', 'one\ntwo\nthree\nfour\n')
    git('add', 'plugins')
    commit('grow more\n\nNet-Growth-Exception: real trailer')
    expect(run()).toContain('trailer present')
  })
})

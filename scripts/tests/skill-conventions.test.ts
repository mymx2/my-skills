/**
 * 仓库级技能约定。
 *
 * 输出语言规则不在 validate-skill 的七门内（外部技能作者不一定需要），
 * 但本仓库的 12 个技能必须一致声明，否则中文会话的输出语言会漂移。
 * 跨厂商调用语法与裸 python 由 validate-skill.ts 的 portability 门覆盖。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..')
const SKILLS = join(REPO_ROOT, 'plugins', 'dyc', 'skills')

const skillNames = readdirSync(SKILLS, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.endsWith('-workspace'))
  .map(entry => entry.name)
  .filter(name => existsSync(join(SKILLS, name, 'SKILL.md')))

describe('skill conventions', () => {
  it('discovers the shipped skills', () => {
    expect(skillNames.length).toBeGreaterThanOrEqual(12)
  })

  it('every skill declares an output-language rule', () => {
    const missing = skillNames.filter(
      name =>
        !/\*\*Output language:\*\*/.test(readFileSync(join(SKILLS, name, 'SKILL.md'), 'utf8')),
    )
    expect(missing).toEqual([])
  })
})

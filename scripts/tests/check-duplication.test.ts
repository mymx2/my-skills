/**
 * check-duplication.ts 的单元测试 + 真实树门禁。
 *
 * 锁定评审结论里的误报防线：结构性豁免（围栏/表格/标题/文件头引导区）、
 * 句长 AND 口径、SKILL.md 对只 report、baseline 只拦新增。
 * 真实树断言：当前 gated 重复对必须全部已登记（vp test 即 CI 门禁）。
 */

import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'
import { findSkillDirs } from '../check-orphaned-references.ts'
import {
  collectSkillSentences,
  diffAgainstBaseline,
  extractSentences,
  findDuplicatePairs,
  jaccard,
  normalizeSentence,
  passesFilter,
  shingles,
  type Sentence,
} from '../check-duplication.ts'

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** 够长（>=20 字符且 >=10 汉字）的中文测试句。 */
const LONG_ZH = '这是一条足够长的中文规则句子，用来通过句长过滤。'
const OTHER_ZH = '完全不同的另一条中文句子在这里讨论别的话题内容。'

function sentence(file: string, text: string, line = 1): Sentence {
  return { file, line, text, norm: normalizeSentence(text) }
}

describe('normalizeSentence / passesFilter', () => {
  it('去除标点空白并小写', () => {
    expect(normalizeSentence('**规则**：Use `vp` TEST!')).toBe('规则usevptest')
  })
  it('中文碎片被过滤，长中文句通过', () => {
    expect(passesFilter(normalizeSentence('所属维度：D2 输入校验'))).toBe(false)
    expect(passesFilter(normalizeSentence(LONG_ZH))).toBe(true)
  })
  it('纯英文句 >=40 字符才通过', () => {
    expect(passesFilter(normalizeSentence('Too short to pass.'))).toBe(false)
    expect(
      passesFilter(
        normalizeSentence('This is an English sentence long enough to pass the filter.'),
      ),
    ).toBe(true)
  })
})

describe('extractSentences 结构性豁免', () => {
  it('frontmatter 不进入比对', () => {
    const text = `---\nname: x\ndescription: ${LONG_ZH}\n---\n${OTHER_ZH}\n`
    const got = extractSentences(text, 'a.md')
    expect(got.map(s => s.text)).toEqual([OTHER_ZH])
  })

  it('代码围栏内容跳过', () => {
    const text = `\`\`\`\n${LONG_ZH}\n\`\`\`\n\n${OTHER_ZH}\n`
    expect(extractSentences(text, 'a.md').map(s => s.text)).toEqual([OTHER_ZH])
  })

  it('围栏内异型标记不闭合（``` 内的 ~~~ 是内容），其后正文仍扫描', () => {
    const text = `\`\`\`\n~~~\n${LONG_ZH}\n\`\`\`\n\n${OTHER_ZH}\n`
    expect(extractSentences(text, 'a.md').map(s => s.text)).toEqual([OTHER_ZH])
  })

  it('更短的同型围栏不闭合外层围栏', () => {
    const text = `\`\`\`\`\n\`\`\`\n${LONG_ZH}\n\`\`\`\`\n\n${OTHER_ZH}\n`
    expect(extractSentences(text, 'a.md').map(s => s.text)).toEqual([OTHER_ZH])
  })

  it('表格行与标题跳过', () => {
    const text = `| 列 | 值 |\n| --- | --- |\n| ${LONG_ZH} | x |\n\n## ${LONG_ZH}\n\n${OTHER_ZH}\n`
    expect(extractSentences(text, 'a.md').map(s => s.text)).toEqual([OTHER_ZH])
  })

  it('文件头引导区的 blockquote 豁免（来源标注/路由句）', () => {
    const text = `# 标题\n\n> 来源：某个上游项目的改编声明，足够长也不该比对。\n> 加载判定：配置出现某特征时加载，足够长也不该比对。\n\n## 规则\n\n- ${LONG_ZH}\n`
    expect(extractSentences(text, 'a.md').map(s => s.text)).toEqual([LONG_ZH])
  })

  it('正文中段的 blockquote 不豁免', () => {
    const text = `${OTHER_ZH}\n\n> ${LONG_ZH}\n`
    expect(extractSentences(text, 'a.md').map(s => s.text)).toEqual([OTHER_ZH, LONG_ZH])
  })

  it('CJK 标点分句，列表记号剥离', () => {
    const text =
      '- 第一句话足够长以至于可以通过句长过滤机制。第二句话也足够长以至于可以通过句长过滤机制。\n'
    expect(extractSentences(text, 'a.md')).toHaveLength(2)
  })
})

describe('findDuplicatePairs', () => {
  it('跨文件精确重复判对，reference 之间受门禁', () => {
    const pairs = findDuplicatePairs([
      sentence('references/a.md', LONG_ZH),
      sentence('references/b.md', LONG_ZH, 2),
    ])
    expect(pairs).toHaveLength(1)
    expect(pairs[0].score).toBe(1)
    expect(pairs[0].involvesSkillMd).toBe(false)
  })

  it('涉及 SKILL.md 的对标记为 report', () => {
    const pairs = findDuplicatePairs([
      sentence('SKILL.md', LONG_ZH),
      sentence('references/a.md', LONG_ZH),
    ])
    expect(pairs).toHaveLength(1)
    expect(pairs[0].involvesSkillMd).toBe(true)
  })

  it('同文件自重复不判对', () => {
    expect(
      findDuplicatePairs([
        sentence('references/a.md', LONG_ZH),
        sentence('references/a.md', LONG_ZH, 5),
      ]),
    ).toEqual([])
  })

  it('低于阈值的相似不判对', () => {
    expect(
      findDuplicatePairs([
        sentence('references/a.md', LONG_ZH),
        sentence('references/b.md', OTHER_ZH),
      ]),
    ).toEqual([])
  })

  it('jaccard 基本口径', () => {
    expect(jaccard(shingles('abcd'), shingles('abcd'))).toBe(1)
    expect(jaccard(new Set(), shingles('abcd'))).toBe(0)
  })
})

describe('diffAgainstBaseline', () => {
  const pair = findDuplicatePairs([
    sentence('references/a.md', LONG_ZH),
    sentence('references/b.md', LONG_ZH),
  ])[0]
  const entry = {
    skill: 'demo',
    fileA: pair.fileA,
    fileB: pair.fileB,
    hashA: pair.hashA,
    hashB: pair.hashB,
    score: 1,
    excerptA: LONG_ZH,
    excerptB: LONG_ZH,
  }

  it('已登记的对放行', () => {
    const { fresh, stale } = diffAgainstBaseline([{ skill: 'demo', pair }], [entry])
    expect(fresh).toEqual([])
    expect(stale).toEqual([])
  })

  it('未登记的对判新增', () => {
    expect(diffAgainstBaseline([{ skill: 'demo', pair }], []).fresh).toHaveLength(1)
  })

  it('baseline 里消失的条目列 stale 但不判新增', () => {
    const { fresh, stale } = diffAgainstBaseline([], [entry])
    expect(fresh).toEqual([])
    expect(stale).toEqual([entry])
  })
})

describe('仓库门禁：无新增重复对', () => {
  it('当前树 gated 重复对全部已登记', () => {
    const dirs = findSkillDirs(REPO_ROOT)
    expect(dirs.length).toBeGreaterThanOrEqual(12)
    const all = dirs.flatMap(dir =>
      findDuplicatePairs(collectSkillSentences(dir)).map(pair => ({ skill: basename(dir), pair })),
    )
    const baseline = JSON.parse(
      readFileSync(join(REPO_ROOT, 'scripts', 'baselines', 'skill-duplication.json'), 'utf8'),
    ).pairs
    expect(diffAgainstBaseline(all, baseline).fresh).toEqual([])
  })
})

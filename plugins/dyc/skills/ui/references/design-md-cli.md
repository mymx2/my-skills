# DESIGN.md（@google/design.md CLI 工具链）

> 区分：本文件讲的是可 lint 的 DESIGN.md token 契约（`@google/design.md` CLI），不是 `design-reference` reference 里那份 9 节设计方向脚手架。

三个 DESIGN.md 文件各管一段，先按任务选文件：

| 任务                                        | 文件                         |
| ------------------------------------------- | ---------------------------- |
| 新建 DESIGN.md、查 token schema 与文件结构  | `design-md-format-spec.md`   |
| 查 lint/diff/export 完整命令、选项、错误码  | `design-md-cli-reference.md` |
| 写 prose、定方向、走 create→lint→交付工作流 | 本文件                       |

DESIGN.md 把设计系统写成 agent 可读的契约：YAML token 给出精确值，prose 解释为什么。只写 prose 不写 token 的"设计规范"对 agent 是装饰品，lint 过的 token 才是事实源。

## Outcome Contract

- **Outcome**: Review mode returns findings, a concrete patch, and open design decisions without rewriting the file; Author mode produces a lint-clean DESIGN.md; a diff/export operation produces JSON evidence.
- **Done when**: Review mode has every finding backed by evidence and a patch, with unresolved conflicts listed as Open Design Decisions; Author mode has `summary.errors` 0 and every token value traceable to the user or an existing token reference.
- **Evidence**: `lint` / `diff` / `export` 的 JSON 输出与退出码。
- **Output**: Review mode returns findings plus patch; Author mode returns the modified DESIGN.md plus the lint summary.
- **Authorization**: 可以创建和编辑 DESIGN.md、运行 CLI。不要安装全局依赖、不要修改项目构建配置，除非用户明确要求。

## Mode Picker

| Ask                                                            | Mode                                  |
| -------------------------------------------------------------- | ------------------------------------- |
| 已有 DESIGN.md，要审查/改进（review/audit/check/lint）         | [Review Mode](#review-mode)           |
| 没有 DESIGN.md，或用户明确要 create/write/generate/update/save | [Create or Edit](#create-or-edit)     |
| 校验现有文件                                                   | [Validate](#validate)                 |
| 对比两个版本                                                   | [Compare Versions](#compare-versions) |
| 导出 token 到 Tailwind/DTCG                                    | [Export Tokens](#export-tokens)       |

**Mode rule:** when the user says review, audit, check, or lint, use Review Mode regardless of file quality. Author mode is only for a missing file or an explicit request to create, write, generate, update, or save the file. Never answer a review request by regenerating the whole file.

## Review Mode

Audit the existing file and return findings plus a concrete patch. Do not replace the file.

1. Check structure: YAML frontmatter parses; the standard token groups exist (`version`, `name`, `description`, `colors`, `typography`, `rounded`, `spacing`, `components`); required sections are present (Overview, Colors, Typography, Layout, Elevation & Depth, Shapes, Components, Do's and Don'ts).
2. Check token quality: semantic roles rather than raw names; valid `{path.to.token}` references with no orphans; typography entries carry family, size, weight, line height, letter spacing; colors include foreground/background pairs; component entries are token maps, not a list of component names.
3. Check rationale: prose explains when, why, and how to use tokens and components; vague words without implementation consequences are findings.
4. Check component guidance: variants and states are explicit (default, hover, focus-visible, active, disabled, loading, selected, error, success, warning, empty); new variants are not invented per page.
5. Check accessibility contract: contrast expectations, focus-visible rules, color-not-alone, motion/reduced-motion, form and error states.
6. Check implementation alignment in both directions: defined but not implemented; implemented but undocumented; raw values that should be tokens; component behavior not covered by the contract.
7. Output findings (severity, evidence, expected, recommended edit, verification) plus a patch block. Unresolved conflicts become **Open Design Decisions**, not invented rules.

### Common weaknesses

- Token names are raw (`blue500`) and never semantic (`primary`, `surface`, `danger`).
- Typography lists fonts but not hierarchy or use cases.
- The component section lists components but omits states.
- Do/Don't rules are vague ("make it clean").
- The contract and the theme drift apart in either direction.

## Evidence & Confidence

Authoring starts from evidence, not taste: package.json, global styles, CSS variables, Tailwind/theme config, component sources, Storybook stories, screenshots, and existing token files. Label every extracted rule as `confirmed` (authoritative docs or repeated component primitives), `likely` (repeated in product surfaces but undocumented), `tentative` (observed once or ambiguous), or `conflict` (sources disagree). Never silently merge conflicting values: report both sides, the evidence, and a recommendation, and leave the decision to the design owner.

## Create or Edit

1. If the file exists and the user wants a local improvement, use [Review Mode](#review-mode). Author mode is for a missing file or an explicit whole-file request.
2. Collect evidence first; rules that only exist in code are labeled inferred in prose. Never invent brand policy.
3. Write standard frontmatter and prose per the [Authoring Rules](#authoring-rules) below and the schema in the `design-md-format-spec` reference.
4. Run [Validate](#validate) and paste the lint JSON summary.

## Authoring Rules

Token values come from the user or existing token references; never invent colors, sizes, or spacing to fill a quota. Include literal `primary` and `on-primary`; when the product has no brand hue, alias `primary` to the main action color and explain the choice in prose. Component frontmatter is a token map using the official sub-tokens from the `design-md-format-spec` reference; put border, shadow, gap, cursor, and outline details in the markdown `## Components` section. Completeness is judged by lint results and contract coverage, not by a target token count.

## Validate

1. 先跑本地确定性结构审计：`python3 <skill-base-dir>/scripts/audit_design_md.py DESIGN.md --contrast --json`；blocker/major 先修，再看官方 lint。该脚本是严格项目审计，官方 lint 仍是规范权威；脚本只读、纯 stdlib，退出码 1 表示存在 blocker/major。
2. 运行 `npx @google/design.md lint DESIGN.md`（Windows/PowerShell 上用 `designmd` 别名，机制见 CLI reference 的 Windows 段）。
3. error 级 findings 必须修完再交付；warning 级逐条判断，不修的在交付说明里列出。
4. 完整命令与选项表见 `design-md-cli-reference` reference。

## Compare Versions

1. 运行 `npx @google/design.md diff <before> <after>`。
2. 退出码 1 表示 after 引入回归（更多 error/warning），先把回归清零再谈 token 变更本身。
3. 向用户汇报 `tokens` 里的 added/removed/modified，而不是贴整段 JSON。

## Export Tokens

1. 确认目标格式：Tailwind v3 用 `json-tailwind`，Tailwind v4 用 `css-tailwind`，跨工具流通用 `dtcg`。
2. 运行 `npx @google/design.md export --format <fmt> DESIGN.md` 并重定向到目标文件。
3. 导出后提醒用户：DESIGN.md 是源头，导出产物不要手改，改完重新导出。

## Hard Rules

- **Author 模式先 lint 再交付。** 任何创建/编辑以 lint exit 0 为完成标准，没有例外；Review 模式以 findings + patch 交付，不写盘。
- **token 是规范值，prose 是理由。** 两者冲突时改 prose，不改 token 迎合文字。
- **不编造设计值。** 颜色、字号、间距要么用户给，要么从既有 token 引用派生。
- **Windows 用 `designmd`。** 任何平台不确定时都优先 `designmd` 别名，行为完全一致。

## Rationalization Smells

- "改动很小，不用跑 lint"，broken-ref 和 contrast-ratio 都是小改动引入的；lint 只要一秒。
- "prose 写详细点就等于设计系统"，没有 token 的 prose 无法被 lint，也无法被导出，对 agent 不可执行。
- "warning 可以忽略"，warning 里藏着 missing-primary 和 missing-typography，agent 会因此自动编造主色和字体。

## Gotchas

| What happened                                                      | Rule                                                                          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Windows/PowerShell 上 `npx @google/design.md` 无输出或打开了编辑器 | `.md` 后缀撞上 Windows 文件关联；用 `designmd` 别名，完整机制见 CLI reference |
| 组件写了 textColor 但没过 contrast-ratio                           | 该规则按 WCAG AA 4.5:1 判定，换色值而不是降标准                               |

## Output

- 修改后的 DESIGN.md（或 diff/export 结果）。
- lint JSON 的 `summary` 行与未处理 warning 清单。
- 引用的参考文件：`design-md-format-spec`（格式规范）、`design-md-cli-reference`（CLI 完整参考）。

## Non-goals

- 不做没有 DESIGN.md 载体的通用 UI 设计或排版评审。
- 不替代用户做设计决策（风格、品牌色由用户定，本技能保证其被结构化表达）。
- 不维护导出产物的手动修改，源头改动后一律重新导出。

---

_Review/Author discipline, authoring rules, and confidence labels adapted from the design-review plugin's design-md-review (review-vs-author rule, token quality bar, source confidence)._

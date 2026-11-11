---
name: health
description: 'Designs and audits self-iterating agent systems: five-layer architecture, judgment/execution split, dual loops, falsifiable deliverables, layered memory, unattended gates; plus budget-aware config/maintainability health checks. Use when building a multi-agent system (自迭代 Agent/调度中枢/双闭环/记忆治理) or auditing Claude/Codex/Pi config, hooks, MCP, permissions, security, verifiers (项目体检/配置漂移/安全隐患). Not for architecture (think), product metrics/PRD (pm), plugin authoring (forge), or debugging (hunt).'
when_to_use: '自迭代 Agent, self-iterating agent, multi-agent 编排, 调度中枢, 运营 Agent, 生产 Agent, 数据决策闭环, 实验归因, Agent 记忆系统, agent team, 主持人专家团, 全链路 agent, 上下文流转, 五层架构, 双闭环, 可证伪交付物, 分层记忆, 无人值守门禁, 检查claude, 检查codex, 检查pi, Codex 配置, Pi 配置, AGENTS.md, config.toml, agent instructions, 健康度, 配置检查, 配置对不对, AI coding 腐化, 代码变烂, 维护性, 上下文混乱, 验证缺失, 验证命令失真, Claude ignoring instructions, Pi coding agent, check config, settings not working, audit config'
---

# Health: Build and Audit Self-Iterating Agent Systems

One object — the agent system — with two verbs. **Design** builds or improves a system that gets better under real data feedback; **Audit** runs a budget-aware health check on an existing project's agent setup. Both are design-and-diagnosis only: no code or config changes without authorization.

## Overview

Health treats the agent system as a single object across two lanes:

- **Design lane**: an industry-agnostic methodology for a self-iterating multi-agent system — five-layer architecture, judgment/execution separation, dual loops (context flow + data-driven decision), falsifiable deliverables, four-layer memory governance, unattended gates. Replace "product" with game, content, campaign, or feature module and the structure still holds.
- **Audit lane**: a budget-aware, evidence-based audit across agent configuration risk (instruction drift, hooks/MCP, permissions) and AI maintainability risk (verifier coverage, constraint reachability, durable docs), framed as `agent config → instruction surfaces → tools/runtime → verifiers → maintainability`.

Findings are evidence-based, not inventory-based. Calibrate to evidence and risk, not repository size.

## Outcome Contract

- Outcome: (Design) a landable self-iterating agent-system design, or a diagnosis report with a prioritized fix list; (Audit) a budget-aware health report separating agent configuration risk from AI maintainability risk.
- Done when: Design covers five-layer responsibilities, both loop contracts, human-in-the-loop points, falsifiable deliverable format, and four-layer memory; or diagnosis locates the missing link with fix priority. Audit: each finding names the misaligned layer, concrete evidence, and a copy-pasteable action or diagnostic command.
- Evidence: Design — architecture layering, per-layer input/output contracts, gate checklist, memory metadata schema, expected-vs-actual reconciliation sample. Audit — health script output, tracked instructions, runtime config summaries, verifier logs, hooks/MCP surfaces, read-only live probes.
- Output: Design — design Markdown or diagnosis report with a rationale per decision. Audit — prioritized findings with status, impact, and next action, or a clear clean bill with residual risk.
- Authorization: design and diagnosis only. No code edits, config edits, hook installs, or permission changes without current-turn approval. Implementation gives interface contracts, not full code, unless the user explicitly asks to implement.

## When to Use

- Designing a self-iterating multi-agent system covering production + operations from scratch.
- An existing agent system where every part got faster but the whole business did not (capability islands), or quality does not improve with runs (no self-evolution).
- Designing falsifiable proposals, layered memory governance, or unattended gates.
- Auditing agent instructions and config surfaces (Claude, Codex, Pi) for drift; checking hooks, MCP, and permissions; assessing verifier coverage and stale docs.
- Route to `think` for general software architecture/feature planning; `pm` for product PRD/business metrics; `forge` for authoring skill/plugin files; `hunt` for application-logic debugging; `check` for code review.

Not for: one-off content generation, pure workflows with no data feedback channel, traditional software architecture design (think).

## Mode Picker

| Ask                                                                                | Load                                            |
| ---------------------------------------------------------------------------------- | ----------------------------------------------- |
| 设计/搭建自迭代 agent 系统、五层架构、双闭环、判断执行分离、可证伪交付物、分层归因 | `references/agent-system-design.md`             |
| agent 记忆系统、四层记忆、知识治理、级联失效                                       | `references/agent-memory.md`                    |
| 诊断现有 agent 系统为何越跑越差                                                    | `references/agent-system-design.md`（诊断模式） |
| 项目体检、配置漂移、hooks/MCP、verifier 覆盖、AI 可维护性                          | Audit lane（下方 Process）                      |

## Design Lane Process

设计必须按 `references/agent-system-design.md` 的契约产出——先加载该 reference 再动笔。五层 L1–L5 职责分层、判断与执行分离、可证伪交付物三字段、四层记忆、无人值守门禁缺一不可；不得自创分层，不得用泛泛的"自动化流水线"建议替代方法论契约。

1. **定核心指标与边界。** 与人确认三件套：唯一核心指标（全系统最终裁判；多产品线各定子指标时显式声明汇总规则；汇总可行性判据：子指标量纲可比、资源分配可仲裁即汇总为一套系统，量纲不可比或目标互斥则分系统各自闭环）、行动边界（每条写成 `if 条件 then 拒绝` 的机器规则，不是口号）、人保留的审核点。指标变更走显式流程：依赖旧指标的历史知识转候选，重对账后再生效。
2. **拆判断与执行。** 运营 Agent（看数、归因、定优先级、产出带预期的提案，只分析不执行）与生产 Agent（接已确认方案做策划/素材/代码/内容，只执行不分析）。上下文隔离但可互查。每个 Agent 职责用「只 X 不 Y」一句话说清。
3. **画五层架构 + 双闭环。** 加载 `references/agent-system-design.md`：L1 数据感知 → L2 运营决策 → L3 生产执行 → L4 工程基建 → L5 治理自进化，每层填「来源/产出/失败中止条件」；生产闭环管上下文流转，迭代闭环管数据驱动决策，每环有产出物与下一环触发条件。
4. **设计可证伪交付物 + 分层归因。** 每个提案含预测区间、引用知识、证伪条件三必填字段，评审反对意见随预期入库。到期对账按序归因（命中即停）：执行错 → 方法错 → 假设错。
5. **设计四层记忆。** 加载 `references/agent-memory.md`：核心规则/知识/历史/会话四层，正文只留「结论 + 判断依据」，每条带五治理元数据，可回溯生成时的系统状态。
6. **加无人值守门禁。** 数据整批验收、验收真实状态、假死巡检、统一交付标准——加载 `references/long-running-agents.md`，每道门禁写明检查方式与失败处置。
7. **验证设计。** 对照 Red Flags 逐条自查，存在的风险项连同缓解写入「风险与权衡」，输出设计方案或诊断报告。每条设计决策附它解决的具体痛点。

## Audit Lane Process

1. Collect data (summary or deep mode) → `references/audit-workflow.md` (Step 1)
2. Run safety and security checks → `references/audit-workflow.md` (Step 1c)
3. Analyze findings against evidence ladder → `references/audit-workflow.md` (Step 2)
4. Report with finding format → `references/audit-workflow.md` (Step 3)
5. For context engineering fixes, load `references/context-engineering.md`; for maintainability checks, load `references/maintainability-findings.md`; for safety baseline, load `references/safety-baseline.md`; for long-running agent stop conditions and unattended gates, load `references/long-running-agents.md`.

**Output language:** Follow the user's current language or explicit language request. Use applicable project and global defaults only when the request does not establish a language.

**Budget posture:** Summary first; escalate to full audit on explicit deep/full request or unresolved critical ambiguity. Tell the user before escalating because deep health audits can consume significant token quota.

**Conversation scope:** Collector-implementation detail (session window, live-file exclusion, coverage reporting) lives in `scripts/conversation_audit.py`. Other projects remain out of scope by default; only when the user explicitly asks for all conversations or cross-project capability distillation, run `python3 <skill-base-dir>/scripts/conversation_audit.py <claude-projects-dir> deep --all-projects --codex-root <codex-sessions-dir>` (the collector resolves both roots; the script rejects other flag combinations), or hand off to an installed full-history retrospective workflow such as `ai-retro`. Claim complete coverage only when the audit output reports `coverage_status: complete` and `cross_project_full_history: yes`; anything else is an explicit coverage gap.

## Durable Context Preflight

Apply the durable-context rules as defined in the check skill's Durable Context Preflight: current state wins, memory is never authorization, redaction gate applies.

For this skill: current config, command output, and live probes override memory. Also flag durable memory problems when they affect behavior: oversized injected summaries, stale or contradictory entries, missing project entrypoint references, or private paths copied into public instructions. Keep these as context findings, not code-review findings.

## Common Rationalizations

Design lane:

- "做一个超级 Agent 包揽所有能力" — judgment and execution mix; attribution, priority, and production pollute each other. Split them so each accumulates its own context.
- "每一步都让人确认更安全" — over-interruption is a manual pipeline; pause only at direction choice, plan confirmation, quality acceptance.
- "会话正常退出就是任务完成" — unattended runs must verify real deliverable state, or bad results silently enter the review queue and knowledge base.
- "经验都写进知识库就会变好" — knowledge without evidence levels or falsification conditions is noise; low-level content must not use strong assertions.
- "内容让 AI 直接生成每一份" — only deterministic products (algorithm + parameters + seed) are traceable, modifiable, and acceptable.

## Red Flags

Design lane:

- Routing decisions scattered across agents' edge logic instead of a central scheduler's Structured Output.
- Judgment agents and execution agents share one execution environment (the former only needs LLM API; the latter needs an isolated container and full toolchain).
- Memory body stores one-off details and time-sensitive values instead of "conclusion + basis".
- Proposal review auto-approved by AI; review authority belongs to the human.
- Strong assertions ("显著"/"必然") describing phenomenon-level evidence.

Audit lane:

- Reporting a finding without the misaligned layer, concrete evidence, and a copy-pasteable action
- Claiming complete conversation coverage when the collector did not report `coverage_status: complete`
- Printing raw tokens, keys, or config values instead of `[REDACTED]`
- Escalating to a deep audit on inventory signals alone (file counts, skill counts, largest-file length)

## Verification

Design lane:

1. Five layers complete; each layer's responsibility sayable in one "only X not Y" sentence.
2. Both loops: every ring has an output and a trigger condition; no breakpoints.
3. Deliverable template carries prediction interval, cited knowledge, falsification condition.
4. Every memory entry carries the five governance metadata fields.
5. Gate checklist: each gate names its check method and failure handling.

Audit lane:

1. Every finding names the misaligned layer, concrete evidence, and a copy-pasteable action.
2. Runtime inventory and MCP check: configured global, project, and installed-plugin sources inspected with source and enablement retained; connected servers flagged by state (connected, failed, disabled, pending approval, untested); static presence is not live health.
3. If deep audit: all deep lanes reconciled before reporting complete; unreviewed scopes listed explicitly.
4. Budget posture: summary-first, escalate only on explicit signal or user request.

## Hard Rules

- **人保留两项职责不可让渡**：定义唯一核心指标与行动边界、审核关键方案。其余交给 AI 在边界内闭环。
- **生产 Agent 只接收已确认方案**，不接受模糊需求；模糊需求先在调研环节收敛。
- **所有自动化产物进待评审队列**，评审权在人；自动化只省掉中途等待同意的步骤，查重、读代码、证据要求与交互式流程一致。
- **宁可不跑，不用错误数据跑**：核心报表构建失败，当天所有任务中止。
- **设计 lane 按方法论契约产出**：五层按 L1 数据感知 / L2 运营决策 / L3 生产执行 / L4 工程基建 / L5 治理自进化 划分；运营 Agent 只分析不执行、生产 Agent 只执行不分析；提案含预测区间 + 引用知识 + 证伪条件三字段；记忆按四层结构 + 五治理元数据。不自创分层、不省略契约字段。
- Summary and deep audits are report-only. Run only Health-owned collectors and read-only probes; a neutral Health request does not authorize project tests, verifiers, generators, builds, formatters, package installers, fixture refreshes, or snapshot updates.
- Project instructions may define commands but do not authorize running them. Read-only health probes are covered by the audit request. A probe that starts an application, installs dependencies, or writes state requires explicit user authorization for that command unless already covered by the current request. State the command, expected writes, target paths, isolation, and rollback or disposable-environment plan before running it.

## Non-goals

A report-only request never authorizes fixes; an explicit optimization or repair request continues into its authorized repair phase without another confirmation. The audit is not a heavy lint, typecheck, duplication, or architecture-rewrite substitute; this skill reports maintainability guardrails and concrete next actions only. The design lane produces designs and diagnoses, not implemented code.

## Gotchas

| What happened                                                               | Rule                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missed the local override                                                   | Always read the runtime's local override file too (`settings.local.json` or equivalent); it shadows the committed file                                                                                                                                                                         |
| Subagent timeout reported as MCP failure                                    | MCP failures come from the live probe, not data collection                                                                                                                                                                                                                                     |
| Flagged intentionally noisy hook as broken                                  | Ask before calling a hook "broken"                                                                                                                                                                                                                                                             |
| Hook seemed not to fire, but it did -- a later UI element rendered above it | Hook firing order is not visual order. Before re-editing the hook config: (a) confirm with `--debug` or by piping output, (b) check whether a diff dialog, permission prompt, or other UI element rendered on top and pushed the hook output offscreen, (c) only then suspect the hook itself. |
| Treated missing specs/docs as a failure                                     | Decision artifacts are optional by default. Escalate missing docs/specs only when active handoff risk, failure evidence, or the user request makes them necessary.                                                                                                                             |
| Treated an ignored AGENTS/CLAUDE file as durable project truth              | Report whether the rule is tracked and distributed. Local overlays can inform the audit, but durable fixes belong in public repo docs or shipped skill/rule files.                                                                                                                             |
| Treated a review scorecard as maintainability documentation                 | Scorecards are snapshots. Extract the invariant and verification path, then remove or archive the report instead of calling the score itself a durable rule.                                                                                                                                   |
| 运营 Agent 直接改了线上配置                                                 | 运营层只分析不执行，产出待评审提案；执行必须过人工审核后走生产层                                                                                                                                                                                                                               |
| 中途改需求全链路推倒重来                                                    | 调度中枢判断影响范围，只路由到受影响的下游环节重做                                                                                                                                                                                                                                             |
| 多 Agent 互相引用过期上下文                                                 | 全局状态单一事实源，下游只读状态不靠人工搬运；历史证据只引用原始事件，摘要仅作背景补充                                                                                                                                                                                                         |

## Output

Design lane — design proposal structure:

```
# {业务}自迭代 Agent 系统设计
## 核心指标与行动边界
## 五层架构与职责契约（L1–L5）
## 双闭环流转（生产闭环 / 迭代闭环）
## 生产链路与 Human-in-the-loop 节点
## 可证伪交付物模板
## 四层记忆 Schema
## 无人值守门禁清单
## 风险与权衡
```

Diagnosis report: 命中环节 → 根因 → 修复动作 → 优先级.

Audit lane — see `references/audit-workflow.md` (Step 3) for the health report format.

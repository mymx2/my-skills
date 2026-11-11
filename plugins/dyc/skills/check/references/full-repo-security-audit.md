# Full-Repo Security Audit（红队模式）

当用户要求对整个仓库做对抗性安全审查、上线前安全基线、安全水位评估，或提供了一次红队审查线索时加载本文件。这是 `check` 技能的一种 audit mode，不替代专业 SAST/DAST 工具。

## 适用与授权

- **只读静态分析**：零网络请求、零目标探测、不利用、不索取真实凭证。需要运行时证据时，记为 `Unverified Lead`，请用户提供脱敏证据；不要主动探测线上端点。
- **范围**：默认全仓库，排除第三方依赖、lock 文件、构建产物、二进制。用户指定目录时以指定为准。每轮开始前声明范围、已加载 playbook 与 token 预算；禁止静默缩小范围。
- **报告位置**：默认只在回复中输出。写报告文件需要当轮授权，路径由用户指定，且不得写入目标仓库。
- **Payload 边界**：只用于说明攻击原理的片段，不得对任何真实环境发送；真实密钥、密码、token 一律写 `[MASKED-位置描述]`。

## 证据模型

本模式沿用 `check` 的 Finding Quality Gate：

- 每个确认 finding 必须给出 file:line、触发条件、现有防护为何无效；缺一项就降级或移入 `Unverified Leads`。
- `Unverified Leads` 单独成节，不进入 counts，不参与 verdict。
- 严重度使用 check 的词表（CRITICAL / HIGH / MEDIUM / ADVISORY），CVSS 只能作为附注，不能替代证据门。
- 结论不能从"看起来有风险"推导；没有利用链的猜测不是 finding。

## Phase 0：侦察

1. 确认范围与排除项。
2. 清点技术栈（语言/框架/数据库/中间件及版本）、业务领域、基础设施、模块职责。
3. 列出外部可达入口：HTTP 路由、上传端点、WebSocket、定时任务、CLI 参数、消息队列消费者、反序列化入口。
4. 若用户提供了既有审查报告，把其中的高危项作为首轮重点复核对象。

## Phase 0.5：Playbook 路由

1. 按技术栈、行业、基础设施匹配本技能 Conformance Review 表中的 playbook 行。
2. 单次最多加载 5 个；超出时按相关性裁剪，并在进度摘要中说明裁剪了哪些。
3. 未命中任何 playbook：回退到七维度，并显式声明"未加载场景 playbook"。
4. 命中即逐条核对；不适用的条目也要在进度摘要中说明原因。缺失的 playbook 记为"待扩展"，不得假装已覆盖。
5. 与七维度重叠的条目合并报告，标注"通用 + 场景双重命中"。

## Phase 1：七维度扫描

对每个入口逐维度检查：

| 维度        | 检查要点                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------- |
| D1 权限控制 | 写操作/敏感读是否鉴权；仅前端控制；按 ID 取数据不校验归属；普通用户可达管理接口             |
| D2 输入校验 | SQL 拼接/ORM 裸查询；HTML/JS 未转义；命令拼接；路径拼接；反序列化不可信数据                 |
| D3 敏感泄露 | 日志打印密码/token；错误响应暴露堆栈；硬编码密钥；前端 bundle 含 secret                     |
| D4 竞态条件 | check-then-act 无锁；余额/库存先读后写无事务；并发注册/领取                                 |
| D5 资源耗尽 | 上传无大小/类型限制；用户可控循环上限；无限递归；无分页全量查询；缓存无上限                 |
| D6 认证会话 | token 可预测/无签名校验；过期不失效；登出服务端不失效；弱哈希                               |
| D7 依赖漏洞 | 读取项目已有的 dependency audit 报告（不联网执行扫描）；危险默认配置；debug 上线、CORS 全开 |

每条 weakness 记录：ID、位置（绝对路径:行号）、维度、利用链（入口 → 传播 → 触发点）、脱敏 Payload/调用示例、影响。

## Phase 1.5：六条反直觉启发式（必跑）

| ID  | 启发式   | 必须回答的问题                                                                       |
| --- | -------- | ------------------------------------------------------------------------------------ |
| H1  | 价值溯源 | 项目里最值钱的是什么？它的完整流转路径上哪一段最脆弱？                               |
| H2  | 信任反转 | 这段代码假设什么一定为真？如果假设为假会怎样？                                       |
| H3  | 边界错位 | 两个模块/服务/进程间的信任边界对齐吗？内部调用是否少校验一层？                       |
| H4  | 链式放大 | 本轮的低危/中危能否串成高危链？                                                      |
| H5  | 时间差   | 两个操作之间有时间窗吗（check-then-act、回调间隙、异步排队、缓存 TTL、token 刷新）？ |
| H6  | 最小阻力 | 哪段代码最旧、最少人看、最少测试、最多警告？调试端点/管理后台/旧接口在哪？           |

- 每条显式执行，命中按 Phase 1 结构记录（ID 前缀 `HEUR-`）；未命中也要写"H{n} 未命中 + 原因"。
- H4 必须对本轮所有低危/中危两两检查串联可能性；命中即单列为"组合漏洞链"，评级取链路最高单点并注明放大原因。
- 与 playbook 重叠时以启发式结果为准升级评级，并注明两条独立路径都发现了它。

## Phase 2：分级

- 每个 finding 对照 Finding Quality Gate 复核；无法提供三件证据的降级或移入 Unverified Leads。
- 按严重度输出完整清单；架构级问题单独分组。
- 不凭感觉打分；严重度必须有证据行支撑。

## Phase 3：双轨修复

- **临时缓解**（当天可落地）：改哪一行、加什么校验/拦截；写明缓解了什么、没解决什么。
- **长期根治**（需排期）：结构性改动、影响面。
- **架构级问题**：单独列出影响范围、方案对比、分阶段迁移；不在本节给根治细节。

## Phase 4：再对抗

1. 假设临时缓解已应用，对残留面重新执行 Phase 1/0.5/1.5，聚焦：缓解绕过、缓解引入的新面、上轮未覆盖的入口。
2. 本轮首次发现 = 新增；上一轮问题的缓解被构造出绕过路径 = 按新增高危计，原问题状态改回"未缓解"；同一问题原样复现 = 剩余风险，不算新增。
3. 每轮输出进度摘要：轮次、新增（按严重度）、已给缓解、架构级分流、剩余待验证、playbook 加载/核对/跳过、启发式命中与组合链、继续/终止判断。

## 终止条件

- **收敛**：连续两轮 Phase 4 扫描均无新增高危及以上。
- **分流兜底**：剩余问题均为低危，或均需架构级改造且已全部分流。
- **轮次上限**：本模式最多 6 轮（覆盖 check 默认的 3 轮 review 上限）；达到上限仍未收敛时强制终止，并在报告中写明"未收敛"与剩余高危。

## 与其他段落的关系

- **Adversarial Pass**：本模式的 H1-H6 替代 Deep 的四角度；不要两套都跑并重复计数。普通 diff 的 Deep review 仍用四角度。
- **Security Handoff Gate**：审计完成只满足 scan gate；remediation gate 仍独立，修复本身不构成推送/合并/发布/交接授权。
- **Findings first**：发现与结论先呈现，再由用户决定修还是继续；不把"审计完成"当成"可以上线"。

## 输出格式

```markdown
# Full-Repo Security Audit: <Pass | Pass with warnings | Fail | Inconclusive>

## Scope & Evidence

- Scope:
- Excluded:
- Playbooks loaded / skipped:
- Heuristics run / hit:
- Rounds:

## Confirmed Findings

### [CRITICAL|HIGH|MEDIUM|ADVISORY] <title>

- Location:
- Dimension:
- Exploit chain:
- Payload (sanitized):
- Impact:
- Evidence (why existing guards fail):
- Temporary mitigation:
- Long-term fix:
- Verification:

## Combination Chains

## Architectural Items

## Unverified Leads

## Coverage & Gaps

- Playbook entries checked / skipped:
- Unexplored surfaces:

## Verification Checklist

- [ ] Every confirmed finding has file:line + trigger + guard analysis
- [ ] Unverified leads are outside counts and verdict
- [ ] No real credentials, no network probing, no writes to the target repo
- [ ] Remaining high findings are listed if the audit did not converge
```

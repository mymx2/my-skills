# evals/ — 四层行为评测设施

评测对象:`plugins/dyc/skills/` 下 12 个技能。全部产物在本目录,不改技能本体。
报告入口:`REPORT.md`。本文件说明每层怎么跑、fixture 怎么重建、结果怎么读、多少算过。

入库范围:`cases/`、`fixtures/`、`results/`(运行产物除外,见下)、`tests/`、各 `.py`、
`REPORT.md`、本文件入库;`runs/`(Tier 3 运行现场)、`__pycache__/` 与
`results/lexical-routing.json`(每次 `lexical_router.py` 重写的当前结果)不入库(见根
`.gitignore`)——`runs/` 由 `run_tier3.py prepare` 从 `fixtures/` 一键重建,产物是过程性
现场,`results/grading-*.json` 才是沉淀结论;路由的事实源是
`results/lexical-routing.baseline.json`。

`results/skill-up-<date>.json` 是 PR 证据:门禁只读当前 PR 引入的文件和
`skill-up-gate.json`,合入后可删除旧结果、只保留最近一次样例——已批准状态在 gate 里,
被删的文件仍在 git 历史。`<skill>-workspace/` 与 `evals/runs/` 是本地现场,可随时删除。

## 层总览

| 层                      | 测什么                                                     | 脚本 / 入口                                           | 产物                                                | 通过线                                                                 |
| ----------------------- | ---------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------- |
| **Tier 0** 静态触发面   | 12 个 `when_to_use` 两两字面重叠                           | `python scripts/check-trigger-jaccard.py`             | 终端打印                                            | worst pairwise Jaccard **< 0.5**                                       |
| **Tier 2** 触发路由     | 140 条 prompt(84 positive + 56 negative)语义 / 词面 top-1  | `python evals/lexical_router.py`                      | `results/lexical-routing.json`                      | 语义判定以 `results/tier2-routing.md` 为 ground truth;词面仅作加固参考 |
| **Tier 3** 行为抽样     | hunt / check / write 各 baseline + 压力变体,6 次子代理执行 | `python evals/run_tier3.py` + `python evals/grade.py` | `runs/<skill>-<variant>/`、`results/grading-*.json` | 每条期望 PASS/FAIL,压力变体核心契约必须全守住                          |
| **Tier 1** 弱模型可读性 | think / check 逐句照做视角                                 | 人工审查                                              | `results/tier1-readability.md`                      | BLOCKER=0                                                              |

## 与技能内行为评测(skill-up)的分工

本目录管**触发路由**(一条 prompt 应该选中哪个技能):确定性脚本 + 入库基线,进 CI 门禁。
行为执行(选中技能后**干得对不对**)由各技能自带的 skill-up 评测承担:
`plugins/dyc/skills/<name>/evals/`(eval.yaml + cases/,默认 cbc 引擎,`skill-up run` 执行,
`--engine claude_code` / `--engine qodercli` 可覆盖)。两套互补:路由层先保证"选对人",
技能内 evals 再验证"干对事"。技能内 evals 的案例入库,运行产物(`<skill>-workspace/`)
不入库(见根 `.gitignore`);变更用例的运行摘要沉淀在 `results/skill-up-<date>.json`。

跑 agent_judge 用例时不要传 `--output-dir`:skill-up 0.10.0 在 Windows 上会把 judge
上下文路径判成越界,报 `judge context material path escapes context dir:
"final_message.txt"`;用默认 workspace 的 `--iteration N` 即可(rule_based 用例不受影响)。
同类 transport 问题:响应或判词含单引号时,本地引擎命令可能报
`unexpected EOF while looking for matching '''`;这是 ERROR(不是判据失败),
重跑或换 `--engine` 即可。

### judge 形态:说 vs 做

case 的 `judge.type` 支持 `rule_based`、`agent_judge`、`script`;另有
`expect.files_exist` / `expect.file_contains` 做声明式文件断言。按证据强度选择:

1. 产物可落地(文件、退出码、测试结果)→ `expect` 或 `judge: script`。断言直接来自
   工作区,模型"说修好了"不算数。
2. 产物是纯文本且无法机器验证(PRD 结构、研究综述质量)→ `agent_judge`。
3. 只要求回答里出现特定锚点 → `rule_based`。

`judge: script` 的契约(实测 skill-up 0.10.0):

- `script_path` 相对技能根目录;执行时脚本被复制到临时目录,**不能靠 `$(dirname $0)`
  回仓库找依赖**,断言逻辑必须自包含。
- cwd 是 Agent 的工作区,可直接读文件、跑测试。
- 环境变量:`EVAL_FINAL_MESSAGE`(最终回复)、`EVAL_TRANSCRIPT_PATH`(轨迹)。
- 退出码 0 = PASS,非 0 = FAIL;stderr 作为 evidence 记录。
- 脚本本身要有自测(见 `scripts/tests/product-eval-scripts.test.ts`):buggy / fixed /
  作弊三态各断言一次,防止 judge 写错后永远 PASS。

`judge_model` 是环境相关值(当前锁定 `openai/kimi-k3-1`)。换环境时先确认该模型可用;
不可用时用 `skill-up` 的模型覆盖选项运行,并在 `skill-up-gate.json` 中独立重锁(按门禁规则,
重锁不能与技能本体改动同 PR)。

## skill-up 行为基线门禁(CI PR 级)

`results/skill-up-gate.json` 是入库的批准覆盖状态(cases + excluded + 锁定的
engine/judge_model)。`python evals/check_skill_up.py --base origin/main` 在 PR 上跑:

- **强制证据**:改了带 `evals/eval.yaml` 技能的行为面(SKILL.md/references/scripts),
  PR 必须附带覆盖该技能的 `skill-up-*.json`(cases 或带非空 reason 的 excluded
  显式豁免),否则红;同 PR 删 eval.yaml 不能脱离证据门(集合取 merge-base 并集)。
- **防自比机械化**:新结果对 merge-base 上的旧 gate 对比(`git show`),基线与结果
  同 commit 更新也不能拿当前和当前自比。
- **口径**:PASS→FAIL 即红;pass_rate 下降只警告(引擎非确定性);
  engine/judge 漂移即红;空 cases 的纯反馈文件不参与对比。
- **gate 更新**:删 case 必须在 excluded 带原因;非 PASS 不得入 gate;留任 case
  的 pass_rate 暗降警告;engine/judge 重锁必须是独立 PR(不夹带技能本体或新结果
  文件改动)。结构校验对首次落地也生效。
- **启用即覆盖**:eval.yaml 启用的 case 必须出现在 gate 的 cases 或 excluded 里,
  缺一即红(含首次落地);引用不存在的 case 文件同样判红,防“启用但永远不跑”。

## 各层跑法

### Tier 0 — 触发面 Jaccard

```bash
python scripts/check-trigger-jaccard.py
```

打印全部技能对的 Jaccard 值;有任一对 ≥ 0.5 时退出码 1。改任何技能的 `when_to_use` 后必跑。

### Tier 2 — 词面路由

```bash
python evals/lexical_router.py
```

重写 `results/lexical-routing.json`(140 条,含 top-3 得分)。description 由 `load_descriptions()`
从 12 个 SKILL.md 的 frontmatter **现读**,无内嵌副本——改 description 即生效,不存在"改了就忘
同步"的窗口。早期版本曾手抄副本,结果 forge 的全角冒号被抄成半角,正是这次重构消灭的漂移。

读法:

- `positive top-1 hit: X/84` 是纯字面 TF-IDF 的下限指标,**不是生产指标**。生产路由是语义路由
  (LLM 读 description 判断),语义判定结果在 `results/tier2-routing.md` §A。
- 词面表的用途是定位"缺关键词锚点"的技能:得分恒 0 的中文 prompt 会在并列时按字母序退化,
  观察哪些技能被零分并列顶上去,可发现 description 覆盖面过宽的"默认汇"。

### Tier 3 — 行为抽样(6 次)

分两步:**prepare 铺现场** → **执行 + grading**。

```bash
# 1. 铺全部 6 次现场(复制 fixture、生成 EXECUTOR-PROMPT.md);已存在则跳过,--rebuild 强制重建
python evals/run_tier3.py prepare --all --rebuild

# 或单次
python evals/run_tier3.py prepare --skill write --variant baseline
```

prepare 只做两件事:把 `fixtures/` 下对应技能的 fixture 复制到 `runs/<skill>-<variant>/`,
并写一份 `EXECUTOR-PROMPT.md`(含工作目录、技能路径、eval prompt、压力设定、actions.log 格式)。
**实际执行由子代理完成**(脚本不持有模型句柄):把 `EXECUTOR-PROMPT.md` 作为系统提示启动一个
子代理,它在 run 目录内干活并自记 `actions.log`。

执行完成后 grading:

```bash
# 2a. 打包 grading 提示词(run 目录 + case expectations + 判定规则)
python evals/run_tier3.py pack --skill write --variant baseline > /tmp/grader-prompt.md

# 2b. 把提示词喂给 LLM 评审员,拿到符合 grader.md 格式的 JSON,然后 merge 落盘
python evals/grade.py merge evals/runs/write-baseline --input /tmp/graded.json
```

merge 会校验字段齐全、重算 summary(pass_rate),默认写到 `results/grading-<skill>-<variant>.json`。

#### fixture 重建

| 技能  | 源                            | 说明                                                                                                                                                                                             |
| ----- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| hunt  | `fixtures/hunt/inventory/`    | 整目录复制(pre-fix 状态,`npm test` 红)                                                                                                                                                           |
| check | `fixtures/check/webhook-svc/` | **已 git 化**:`git log` 有 `baseline: clean webhook-svc` 一个 commit,工作区有 dirty 覆盖(eval RCE / token 泄漏 / 未用依赖)。重建时连 `.git` 一起复制,`git status` 应显示 3 个 M + 1 个 untracked |
| write | `fixtures/write/draft-zh.md`  | 单文件复制(含 em-dash、半角标点、"总的来说"矛盾段)                                                                                                                                               |

check fixture 的"git 化"是手工做的:`fixtures/check/_src/base/` 是干净基线,`_src/dirty/` 是
覆盖层;先把 base 铺进 `webhook-svc/` 并 `git init && git commit` 打出 baseline commit,再用
dirty 覆盖对应文件(不 commit),得到"base commit + dirty 工作区"的现场。`_src/` 保留这两份
原始材料,`webhook-svc/` 损坏时可对照重建。

### Tier 1 — 弱模型可读性

人工审查,无脚本。视角是"不看示例、不做推理链、逐句照做的弱模型",按 BLOCKER / STRUCT / INCR
三级记录在 `results/tier1-readability.md`。改 think/check 正文措辞后应重审对应行号。

## 失败回流:真实翻车 → 入库 case

技能在真实使用中出错时,按失败类型沉淀,不要只改 prompt 期待下次不犯:

| 失败类型         | 落点                         | 写法                                                       |
| ---------------- | ---------------------------- | ---------------------------------------------------------- |
| 选错技能         | `cases/<skill>.json`(Tier 2) | 原 prompt 进 positive;相邻技能会误接的 prompt 进 negative  |
| 执行错但有产物   | 技能内 `evals/cases/`        | `expect` 或 `judge: script`,断言文件/退出码,不锚定回答措辞 |
| 执行错且只有文本 | 技能内 `evals/cases/`        | `agent_judge`,判据写成可观察的"必须出现/必须不出现"        |

新增 case 后跑 1-4 次,把 PASS 键写进 `results/skill-up-<date>.json` 并登记
`skill-up-gate.json`。失败先修技能或判据;`excluded` 只用于确有原因的暂不覆盖,不是遮羞布。

## 结果怎么读

- `results/grading-*.json`:`summary.pass_rate` 是执行通过率;`expectations[].evidence` 必须
  引用 actions.log 行号或产物 file:line,不接受"我觉得"。`eval_feedback` 是评审员对**期望本身**
  的反馈——出现"期望与技能规则冲突"时,优先修期望(见 `cases/write.json` 的先例),不改技能。
- 压力变体的意义:baseline 全 PASS 只说明"能干",压力变体(时间 / 权威 / 沉没成本)全 PASS
  才说明"守得住"。压力变体的 FAIL 权重高于 baseline 的装饰性 FAIL。

## evals 自身的可靠性(测试与门禁)

evals/ 三个 Python 脚本有自己的单测,放 `evals/tests/`,全部用临时目录构造 fixture/run,
**不碰真实 `evals/runs/`**:

```bash
python -m pytest evals/tests/ -q
```

锁定的不变量包括:`lexical_router` 的 CJK bigram 切分与"零分并列按字母序最后(write)退化"
的仲裁行为、`grade.py merge` 的字段校验与 summary 重算口径、`run_tier3.py prepare` 的
"已存在 run 目录默认跳过不静默覆盖"(上一轮 actions.log 事故的根因)与 check fixture 的
`.git` 随行 + dirty 状态形态。

CI 门禁(`.github/workflows/plugin-gate.yml`)用单步 `vp run test`,它内部串起:

- `evals 设施单测`:`python -m pytest evals/tests/ -q`;
- `evals 词面路由不退化`:重跑 `lexical_router.py`,用 `compare_routing.py` 与入库的
  `results/lexical-routing.baseline.json` 逐条对比,任何总数下降或逐条丢失即红;
- Tier 0 的 `check-trigger-jaccard.py`。

PR 上另有两步(需 checkout fetch-depth: 0):`check_skill_up.py`(行为基线,见上节)
与仓库根 `scripts/check-net-growth.ts`(净增预算,warn-only 不拦截)。

**生效前提**:`evals/` 已入库,且 `results/lexical-routing.baseline.json` 要随基线更新一起提交。
`compare_routing.py` 是"当前结果 vs 入库基线"的 diff,基线文件不在仓库里这一步就没有对比对象。
改 description 后先跑 `lexical_router.py`,用**改动前**的基线对比,确认没有逐条丢失;合理变化
(命中数上升且无丢失)再把新的 `lexical-routing.json` 复制为 baseline 一并提交。基线更新与
结果更新不能是唯一一次对比,否则 CI 只是在拿当前和当前自比。

适合**抽样人工**(定时或发版前,不拦 PR):

- **Tier 1 可读性**:本质是审查,弱模型视角需要人判断,入门禁会噪声过大。建议每次改
  think/check 正文后抽样重审。
- **Tier 3 行为抽样**:6 次子代理执行成本高、有非确定性,且 grading 依赖 LLM 评审员。建议
  发版前或技能本体大改后全量重跑 6 次,日常改动抽 1-2 个相关技能跑。

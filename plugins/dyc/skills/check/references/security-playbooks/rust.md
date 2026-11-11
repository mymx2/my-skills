# Rust 后端攻击模式清单

> 来源：red-team-attack playbook（无 LICENSE，按项目所有者口径不做许可阻断；本地改编，已按本仓库证据模型重写）。
> 加载判定：项目根含 `Cargo.toml`，或依赖含 axum / actix-web / rocket / tonic / warp。

## 核对规则

- 命中即逐条核对；不适用的条目在进度摘要中声明原因。
- 与 check 的七维度重叠时合并报告，标注"通用 + 场景双重命中"。
- Payload 只用于说明攻击原理，禁止对真实环境发送。

## 检查清单

### RUST-01：unsafe 代码块滥用

- **ID**：`RUST-01`
- **所属维度**：D2 输入校验、D5 资源耗尽
- **攻击原理**：`unsafe` 块绕过 Rust 内存安全保证，可引入缓冲区溢出、use-after-free、整数溢出等 C 级漏洞
- **检查要点**：
  1. grep `unsafe \{` / `unsafe fn` / `unsafe impl` 的全部使用
  2. 每个 unsafe 块是否注释了"safety invariant"说明
  3. FFI 边界（`extern "C"`）的输入是否经 `std::slice::from_raw_parts` 长度校验
- **影响**：内存破坏 → RCE / 信息泄露 / DoS
- **常见误报排除**：unsafe 仅用于已审计的成熟 crate、每个 unsafe 块有 safety 注释、FFI 输入已校验
- **关联条目**：D2、RUST-02

### RUST-02：整数溢出 / 下溢（release 模式）

- **ID**：`RUST-02`
- **所属维度**：D2 输入校验、D4 竞态条件
- **攻击原理**：release 模式下整数运算溢出**不会 panic**（环绕），可导致长度校验绕过、余额计算错误、数组越界
- **检查要点**：
  1. grep `as u` / `as i` 的强制类型转换（尤其大 → 小：`as u8` / `as u16`）
  2. 查找 `+` / `-` / `*` 运算未用 `.checked_add` / `.saturating_add`
  3. 余额 / 库存 / 计数器类计算是否用 `i128` / `Decimal`
- **影响**：长度校验绕过 → 缓冲区溢出 / 余额计算错误 → 金融漏洞
- **常见误报排除**：已用 `checked_*` / `saturating_*` 系列、金额类用 `rust_decimal::Decimal`、循环索引已用 `usize`
- **关联条目**：D4、RUST-01

### RUST-03：unwrap() / expect() 滥用导致 DoS

- **ID**：`RUST-03`
- **所属维度**：D5 资源耗尽
- **攻击原理**：请求路径上的 `.unwrap()` / `.expect()` 在遇到 `Err` / `None` 时 panic，导致 tokio worker 崩溃 → 服务不可用
- **检查要点**：
  1. grep `\.unwrap()` / `\.expect(` 在请求处理路径中
  2. 查找 `Result::unwrap` 在异步任务 spawn 中的使用
  3. 错误是否被转换为 HTTP 错误响应（500）还是直接 panic
- **影响**：单条恶意请求可让服务崩溃
- **常见误报排除**：`unwrap` 仅在测试 / 启动初始化中、请求路径全部用 `?` 传播错误
- **关联条目**：D5、RUST-04

### RUST-04：serde 反序列化炸弹

- **ID**：`RUST-04`
- **所属维度**：D5 资源耗尽、D2 输入校验
- **攻击原理**：serde 默认无长度 / 深度限制，恶意 JSON 可让反序列化消耗无限内存 / CPU；或字段类型不匹配导致 panic
- **检查要点**：
  1. 请求体反序列化是否设 `#[serde(deny_unknown_fields)]`
  2. 数组字段是否用 `#[serde(deserialize_with = "...")]` 限制长度
  3. `axum::Json` / `actix_web::web::Json` 的默认 body size 限制（通常 2MB，是否被覆盖）
- **影响**：DoS（内存耗尽 / CPU 卡死）
- **常见误报排除**：已用 `serde_with` 的 `LengthLimit`、body size 已限制、嵌套深度已用 `serde_json::Deserializer` 配置
- **关联条目**：D5、D2 反序列化

### RUST-05：SQLx / Diesel 裸字符串拼接

- **ID**：`RUST-05`
- **所属维度**：D2 输入校验
- **攻击原理**：`sqlx::query("SELECT ... WHERE id = " + &user_input)` / `format!` 拼 SQL 绕过了参数绑定保护
- **检查要点**：
  1. grep `sqlx::query\(` 的参数是否用 `format!` / `+` 拼接
  2. 查找 `.execute(&pool)` 前的 SQL 构建方式
  3. 动态 WHERE 条件是否用 `sqlx::QueryBuilder` / Diesel `into_boxed()`
- **影响**：SQL 注入 → 数据泄露 / 数据篡改 / RCE（若数据库支持 UDF）
- **常见误报排除**：全部用 `$1` / `?` 占位符、动态条件用 QueryBuilder
- **关联条目**：D2 SQL 拼接

### RUST-06：async 任务 spawn 不处理 join error

- **ID**：`RUST-06`
- **所属维度**：D5 资源耗尽、D3 敏感泄露
- **攻击原理**：`tokio::spawn` 返回的 JoinHandle 未 `.await`，任务 panic 不会被捕获，可能导致 worker 悄悄死亡、错误未记录
- **检查要点**：
  1. grep `tokio::spawn\(` 后是否 `.await` 了返回的 JoinHandle
  2. 未 await 的 spawn 是否用 `tokio::task::spawn_local` / `JoinSet` 管理
  3. panic 是否被 `catch_unwind` 包裹
- **影响**：后台任务悄悄崩溃 / 错误日志缺失 / 资源泄露
- **常见误报排除**：spawn 后立即 `.await`、使用 `JoinSet`、panic 已 catch
- **关联条目**：D5、RUST-03

### RUST-07：Axum extractor 顺序漏洞

- **ID**：`RUST-07`
- **所属维度**：D1 权限控制
- **攻击原理**：Axum 的 `Extension<UserId>` extractor 若放在 `Json` 之后，可能被恶意请求绕过；鉴权中间件若依赖 Path extractor 的值可能被路径穿越绕过
- **检查要点**：
  1. handler 参数中鉴权 extractor（`Extension<User>` / `FromRequestParts` 实现）是否放最前
  2. 鉴权中间件是否依赖 Path 参数（可能被 `%2F` / `..` 绕过）
  3. 是否所有路由都挂鉴权层（无裸路由）
- **影响**：绕过鉴权 / 水平越权
- **常见误报排除**：鉴权 extractor 永远在最前、所有路由经统一鉴权层
- **关联条目**：D1

### RUST-08：临时资源未释放（tokio 任务 / 文件句柄 / socket）

- **ID**：`RUST-08`
- **所属维度**：D5 资源耗尽
- **攻击原理**：请求处理中途 return 时忘记释放已 acquire 的资源（数据库连接、文件锁、信号量）
- **检查要点**：
  1. grep `?` 提前 return 前 acquire 的资源是否有 RAII 包裹
  2. 文件 / socket 是否用 `tokio::io::BufReader` / 自动关闭包裹
  3. 信号量 / 连接池 acquire 是否在 scope 结束时自动释放
- **影响**：连接池耗尽 → DoS / 文件句柄泄露 → 进程崩溃
- **常见误报排除**：RAII 包裹、无 `?` 提前 return、scope guard
- **关联条目**：D5

### RUST-09：cargo 依赖污染

- **ID**：`RUST-09`
- **所属维度**：D7 依赖漏洞
- **攻击原理**：crates.io typosquatting（`serde` vs `serda`）、恶意 build.rs、依赖版本范围被劫持
- **检查要点**：
  1. 读取已有的 `cargo audit` 报告（不联网执行扫描）
  2. `build.rs` 是否执行网络请求 / 写入可疑文件
  3. `Cargo.toml` 依赖名与知名 crate 的相似度
  4. `Cargo.lock` 是否提交
- **影响**：供应链后门 / RCE / 凭证窃取
- **常见误报排除**：依赖均来自官方源、lock 文件已提交、build.rs 仅做常规构建
- **关联条目**：D7、NODEJS-07

### RUST-10：敏感信息进入 panic 信息 / 日志

- **ID**：`RUST-10`
- **所属维度**：D3 敏感泄露
- **攻击原理**：`panic!("password: {}", password)` / `tracing::info!` 记录完整请求体（含密码 / token）→ 日志系统泄露
- **检查要点**：
  1. grep `panic!\(` / `tracing::info!\(` / `println!\(` 中是否含 secret / token / password 字段
  2. `Debug` trait 实现是否脱敏（尤其 User / Session 类型）
  3. 错误响应是否序列化完整错误上下文
- **影响**：凭证泄露 / 内部数据泄露
- **常见误报排除**：`Debug` 实现已用 `secrecy::Secret`、日志脱敏中间件已启用
- **关联条目**：D3、RUST-03

# Node.js 后端攻击模式清单

> 来源：red-team-attack playbook（无 LICENSE，按项目所有者口径不做许可阻断；本地改编，已按本仓库证据模型重写）。
> 加载判定：`package.json` 依赖含 express / koa / fastify / @nestjs/core / hono，或启动脚本使用 node / tsx / ts-node / bun。

## 核对规则

- 命中即逐条核对；不适用的条目在进度摘要中声明原因。
- 与 check 的七维度重叠时合并报告，标注"通用 + 场景双重命中"。
- Payload 只用于说明攻击原理，禁止对真实环境发送。

## 检查清单

### NODEJS-01：原型污染（Prototype Pollution）

- **ID**：`NODEJS-01`
- **所属维度**：D2 输入校验
- **攻击原理**：Node.js 的 `Object.prototype` 可被 `__proto__` / `constructor.prototype` 键注入，污染全局对象，导致后续所有对象行为被篡改（绕过鉴权、注入默认参数、RCE）
- **检查要点**：
  1. grep 搜索 `__proto__` / `constructor[` / `for...in` 未做 `hasOwnProperty` 检查
  2. 查找深度合并函数（`lodash.merge` / `merge-deep` / 自定义 `deepMerge`）是否过滤特殊键
  3. 用户可控输入直接用于 `Object.assign` / 展开运算符的目标
- **Payload 示例**：
  ```json
  { "__proto__": { "isAdmin": true, "polluted": true } }
  ```
- **影响**：绕过权限检查（isAdmin=true）/ 注入任意默认配置 / 若配合模板引擎可 RCE
- **常见误报排除**：项目已用 `Object.create(null)` 作字典容器、深度合并已过滤 `__proto__` / `constructor` / `prototype` 三键、TypeScript 强类型约束下无裸 `any` 对象
- **关联条目**：D2 反序列化、NODEJS-07

### NODEJS-02：Server-Side Request Forgery（SSRF）

- **ID**：`NODEJS-02`
- **所属维度**：D2 输入校验
- **攻击原理**：用户可控 URL 直接传给 `fetch` / `axios` / `http.request`，可访问内网元数据服务（AWS/GCP/Azure metadata）或本地服务
- **检查要点**：
  1. grep `fetch\(` / `axios\.get\(` / `request\(` / `urllib` 的 URL 参数来源是否为用户输入
  2. 查找 URL 白名单校验（IP 段 / hostname / scheme）
  3. 是否有"先 DNS 解析再请求"的二次解析（可被 DNS Rebinding 绕过）
- **Payload 示例**：
  ```
  url=http://169.254.169.254/latest/meta-data/iam/security-credentials/
  url=http://0x7f000001/
  url=file:///etc/passwd
  ```
- **影响**：获取云实例 IAM 凭证（接管整个云账号）/ 内网服务未授权访问 / 本地文件读取
- **常见误报排除**：URL 已用 `new URL()` 严格解析 + scheme 白名单（仅 http/https）+ IP 段黑名单（含 link-local）+ 禁用重定向
- **关联条目**：NODEJS-03、D2 路径拼接

### NODEJS-03：ReDoS（正则表达式拒绝服务）

- **ID**：`NODEJS-03`
- **所属维度**：D5 资源耗尽
- **攻击原理**：单线程 Node.js 遇灾难性回溯正则，单个恶意输入可卡死整个进程
- **检查要点**：
  1. grep `new RegExp\(` 中的用户可控模式
  2. 校验邮箱/URL/手机号等正则是否有嵌套 `*` / `+` 量词（`(a+)+` / `(a|a)*` / `(a*)*`）
  3. 中间件（body-parser / express-validator）的正则是否可被外部触发
- **Payload 示例**：
  ```
  email=aaaaaaaaaaaaaaaaaaaaaaaaaaaa@
  （配合 /^([a-z]+)*@$/ 触发指数回溯）
  ```
- **影响**：单进程卡死 → 整个服务不可用
- **常见误报排除**：使用 `re2` / `safe-regex` 库、正则无嵌套量词、已用 worker threads 隔离
- **关联条目**：NODEJS-04、D5 用户可控循环

### NODEJS-04：Event Loop 阻塞

- **ID**：`NODEJS-04`
- **所属维度**：D5 资源耗尽
- **攻击原理**：CPU 密集型同步操作（大 JSON.parse / 大数组 sort / 同步 I/O / 大文件 readFileSync）会阻塞事件循环
- **检查要点**：
  1. grep `readFileSync` / `writeFileSync` / `execSync` / `spawnSync` / `JSON.parse(` 在请求处理路径中
  2. 查找大数组 `.sort()` / `.map()` 嵌套 / 大 Buffer 同步操作
  3. bcrypt/argon2 是否用的同步版本（`hashSync` / `compareSync`）
- **影响**：事件循环阻塞 → 整个 Node 进程所有请求延迟飙升
- **常见误报排除**：同步操作仅在启动时 / CLI 命令中、CPU 密集已用 worker_threads 卸载
- **关联条目**：NODEJS-03、D5

### NODEJS-05：JWT 库混用 / 算法降级

- **ID**：`NODEJS-05`
- **所属维度**：D6 认证会话
- **攻击原理**：jwt 库接受 `alg: none` / `alg: HS256` 时不校验签名；或 HMAC 与 RSA 算法混用，攻击者把公钥当 HMAC 密钥签名
- **检查要点**：
  1. grep `jwt.verify\(` 是否显式传 `algorithms` 参数
  2. 查找 `jwt.decode(` 是否被用于鉴权（仅解码不校验）
  3. 密钥是否来自环境变量 / 是否有最小长度校验
- **Payload 示例**：
  ```
  { "alg": "none", "typ": "JWT" }.{ "sub": "admin" }.
  （无签名部分）
  ```
- **影响**：伪造任意用户身份 / 绕过鉴权
- **常见误报排除**：已用 `algorithms: ['RS256']` 显式锁定、密钥长度 ≥ 32 字节、jwt 仅用于非鉴权场景
- **关联条目**：D6 token 校验

### NODEJS-06：模板引擎注入（SSTI）

- **ID**：`NODEJS-06`
- **所属维度**：D2 输入校验
- **攻击原理**：EJS / Pug / Handlebars / Nunjucks 等模板引擎渲染用户输入，可执行任意 JS / 读文件 / RCE
- **检查要点**：
  1. grep `ejs.render\(` / `pug.render\(` / `nunjucks.renderString(` 的模板字符串参数是否来自用户
  2. Handlebars 是否开了 `noEscape` / `{{{ }}}` 三重大括号
  3. 查找 `vm.runInNewContext` / `eval` 配合模板
- **影响**：RCE / 读取服务器文件 / 数据泄露
- **常见误报排除**：模板字符串是静态文件、用户输入仅作为 context 数据、Handlebars 默认转义未关闭
- **关联条目**：D2 HTML/JS 未转义

### NODEJS-07：依赖污染（Supply Chain）

- **ID**：`NODEJS-07`
- **所属维度**：D7 依赖漏洞
- **攻击原理**：typosquatting 包（`lodash` vs `1odash`）、恶意 postinstall 脚本、依赖版本范围（`^` / `~`）被劫持
- **检查要点**：
  1. 读取项目已有的 `npm audit` 报告（不联网执行扫描）；无报告时按 lockfile 版本对照常识库并标注置信度
  2. 检查 `package.json` 的 postinstall / preinstall 脚本
  3. 依赖名与知名包的相似度（typosquatting）
  4. `package-lock.json` 是否提交、是否有可疑 registry URL
- **影响**：RCE / 凭证窃取 / 后门
- **常见误报排除**：依赖均来自官方 registry、lock 文件已提交、postinstall 为常见构建脚本
- **关联条目**：D7、NODEJS-01

### NODEJS-08：WebSocket 鉴权缺失

- **ID**：`NODEJS-08`
- **所属维度**：D1 权限控制
- **攻击原理**：ws / socket.io 连接建立后未校验身份、未校验 Origin，可被任意客户端连入并订阅事件
- **检查要点**：
  1. grep `new WebSocketServer\(` / `io.on('connection` 的 upgrade 阶段鉴权
  2. 是否检查 `Origin` 头（防 CSRF via WebSocket）
  3. 每条消息是否校验发送者身份（不能只鉴权连接）
- **影响**：未授权订阅事件 / 接收其他用户数据 / 注入恶意消息
- **常见误报排除**：连接握手阶段已校验 JWT、每条消息有发送者身份校验、Origin 白名单
- **关联条目**：D1、D6

### NODEJS-09：临时文件 / 上传文件路径穿越

- **ID**：`NODEJS-09`
- **所属维度**：D2 输入校验、D5 资源耗尽
- **攻击原理**：multer / busboy 上传的原始文件名未剥离路径分隔符，写入时穿越；或临时文件不删除导致磁盘耗尽
- **检查要点**：
  1. grep `multer` / `busboy` / `formidable` 的 filename 处理
  2. 查找 `fs.writeFile(` 的目标路径是否经 `path.join` + `path.resolve` + 前缀校验
  3. 临时目录清理策略
- **影响**：任意文件写入 / 磁盘耗尽 / 覆盖系统文件
- **常见误报排除**：文件名用 UUID 重命名、写入路径在沙箱内、上传大小已限制
- **关联条目**：D2 路径拼接、D5 文件上传

### NODEJS-10：未捕获的 Promise rejection / unhandledRejection

- **ID**：`NODEJS-10`
- **所属维度**：D3 敏感泄露、D5 资源耗尽
- **攻击原理**：未捕获 rejection 在 Node 18+ 直接让进程退出；`unhandledRejection` 监听器可能记录敏感错误栈
- **检查要点**：
  1. 入口是否注册 `process.on('unhandledRejection'` / `uncaughtException`
  2. 错误日志是否脱敏（token / 密码 / 身份证）
  3. Express 的错误中间件是否把原始 stack 返回给客户端
- **影响**：进程崩溃（DoS）/ 敏感信息泄露
- **常见误报排除**：已有全局错误捕获、错误日志脱敏、Express 错误中间件生产模式隐藏 stack
- **关联条目**：D3 错误响应暴露堆栈、D5

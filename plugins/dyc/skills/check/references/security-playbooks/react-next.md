# React / Next.js 前端攻击模式清单

> 来源：red-team-attack playbook（无 LICENSE，按项目所有者口径不做许可阻断；本地改编，已按本仓库证据模型重写）。
> 加载判定：依赖含 react / next / remix / @astrojs/react，或使用 JSX/TSX、next.config。

## 核对规则

- 命中即逐条核对；不适用的条目在进度摘要中声明原因。
- 与 check 的七维度重叠时合并报告，标注"通用 + 场景双重命中"。
- Payload 只用于说明攻击原理，禁止对真实环境发送。

## 检查清单

### REACT-01：XSS via dangerouslySetInnerHTML

- **ID**：`REACT-01`
- **所属维度**：D2 输入校验
- **攻击原理**：`dangerouslySetInnerHTML={{ __html: userInput }}` 直接渲染未经净化的 HTML，注入 `<script>` / `onerror=` / `javascript:` 等
- **检查要点**：
  1. grep `dangerouslySetInnerHTML` 的所有使用
  2. 输入是否经 DOMPurify / sanitize-html 净化
  3. 是否配合 `__html:` 使用用户可控内容
- **影响**：盗取 Cookie / Token、执行任意操作、会话劫持
- **常见误报排除**：`__html` 是静态字符串、输入来自可信 CMS 且已净化、仅用于 i18n 翻译内容且已净化
- **关联条目**：D2 HTML/JS 未转义

### REACT-02：Server Component 数据泄露

- **ID**：`REACT-02`
- **所属维度**：D3 敏感泄露
- **攻击原理**：Next.js App Router 的 Server Component 把敏感数据（API key、内部 ID）通过 props 传给 Client Component，序列化后进入前端 bundle 可见
- **检查要点**：
  1. grep `'use client'` 边界，追踪 props 来源
  2. Server Action 返回的对象是否含 secret / token / 内部字段
  3. `cookies()` / `headers()` 返回值是否被传递到 Client
- **影响**：API key 泄露 / 内部数据暴露
- **常见误报排除**：Server Component 仅做数据聚合、secret 仅在 Server Action 内使用、传递到 Client 的字段已显式白名单化
- **关联条目**：D3 前端 bundle 含 secret

### REACT-03：Server Action 越权

- **ID**：`REACT-03`
- **所属维度**：D1 权限控制
- **攻击原理**：Next.js Server Action 可被前端直接 POST 调用，若未在 action 内校验调用者身份，等同于未鉴权 API
- **检查要点**：
  1. grep `'use server'` 函数内部是否校验 session / JWT / cookie
  2. 按 ID 取数据的 action 是否校验归属（水平越权）
  3. 管理操作的 action 是否校验角色（垂直越权）
- **影响**：任意用户可执行任意 Server Action
- **常见误报排除**：每个 action 顶部都有 `requireAuth()` 调用、ID 查询前校验所有权
- **关联条目**：D1、NODEJS-05

### REACT-04：useEffect 依赖陷阱导致数据泄露

- **ID**：`REACT-04`
- **所属维度**：D3 敏感泄露、D5 资源耗尽
- **攻击原理**：`useEffect` 依赖含敏感对象，每次 render 都重新触发（日志泄露 / API 风暴 / Token 频繁刷新）
- **检查要点**：
  1. grep `useEffect\(` 的依赖数组是否含 `user` / `session` / `token` 对象
  2. 查找无依赖数组的 `useEffect`（每次 render 都执行）
  3. 订阅类 `useEffect` 是否有 cleanup 函数
- **影响**：敏感日志泛滥 / API 限流触发 / 内存泄露
- **常见误报排除**：依赖数组为 `[]` 或具体基础值、订阅有 cleanup、对象已用 `useMemo` 稳定
- **关联条目**：D5 内存泄露

### REACT-05：Next.js Route Handler 越权 / 信息泄露

- **ID**：`REACT-05`
- **所属维度**：D1 权限控制、D3 敏感泄露
- **攻击原理**：`app/api/*/route.ts` 是公开 HTTP 端点，若未鉴权等同裸 API；错误处理未包裹时原始错误信息返回客户端
- **检查要点**：
  1. grep `app/api/**/route.ts` 的 GET/POST/PUT/DELETE handler
  2. 每个 handler 是否首行校验 session / JWT / CSRF
  3. try/catch 是否返回脱敏错误响应
- **影响**：未授权访问数据 / 越权操作 / 错误栈泄露
- **常见误报排除**：每个 route 顶部都有 `withAuth` 包装、错误中间件统一脱敏
- **关联条目**：D1、D3

### REACT-06：第三方组件供应链漏洞

- **ID**：`REACT-06`
- **所属维度**：D7 依赖漏洞
- **攻击原理**：第三方 React 组件（UI 库 / form 库 / markdown 渲染器）含 XSS 后门、依赖被投毒
- **检查要点**：
  1. 读取已有的 `npm audit` 报告（不联网执行扫描）
  2. markdown 渲染器（react-markdown / markdown-to-jsx）是否允许 raw HTML
  3. form 库（react-hook-form / formik）是否自动 escape 输入
- **影响**：XSS / 后门 / 数据泄露
- **常见误报排除**：依赖均来自官方源、lock 文件已提交、markdown 渲染器默认 escape
- **关联条目**：D7、NODEJS-07

### REACT-07：客户端状态篡改（Redux / Zustand store）

- **ID**：`REACT-07`
- **所属维度**：D1 权限控制
- **攻击原理**：把 `isAdmin` / `hasPermission` / `price` 等鉴权 / 价格字段放前端 store，后端信任前端传来的值
- **检查要点**：
  1. grep Redux / Zustand / Jotai / Recoil store 中含 `isAdmin` / `role` / `price` / `discount` 字段
  2. 这些字段是否被用于服务端鉴权 / 定价决策
  3. 后端是否在收到前端值后**重新校验**
- **影响**：绕过权限 / 价格篡改 / 优惠券重复使用
- **常见误报排除**：这些字段仅用于 UI 显示、服务端决策前重新校验
- **关联条目**：D1、REACT-03

### REACT-08：CSRF via Next.js Server Action

- **ID**：`REACT-08`
- **所属维度**：D6 认证会话
- **攻击原理**：Next.js Server Action 默认基于 cookie 鉴权，未启用 CSRF 保护时可被跨站表单调用
- **检查要点**：
  1. `next.config.js` 是否启用 experimental `serverActions.allowedOrigins`
  2. Server Action 是否校验 `Origin` / `Referer` 头
  3. 关键操作（转账 / 改密）是否有二次确认
- **影响**：跨站触发敏感操作
- **常见误报排除**：已启用 `allowedOrigins`、关键操作有二次鉴权
- **关联条目**：D6、REACT-03

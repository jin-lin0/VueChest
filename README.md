# VueChest（前端）

基于 **Vue 3 + TypeScript + Vite** 的单页应用，是 [VueChest](https://server.020201.xyz) 的「应用中心」前端。提供 AI 对话、股票分析、音乐、面试题库、API 管理、开发工具箱（42 个开发小工具）等内置工具，并内置可安装第三方应用的「应用市场」。

> 后端服务见同级目录 `../VueChestServer`，项目总览见根目录 [`README.md`](../README.md)。

## 技术栈

- **前端框架**: Vue 3.5 + TypeScript
- **构建工具**: Vite 7
- **状态管理**: Pinia
- **路由**: Vue Router 4
- **Markdown**: marked + highlight.js + md-editor-v3
- **可视化 / 图形**: three（3D 赛车）、lightweight-charts（K 线）
- **本地存储**: IndexedDB（idb）
- **其它**: lunar-javascript（农历）、vuedraggable（拖拽排序）
- **代码质量**: ESLint + Prettier

## 推荐开发环境

- [VSCode](https://code.visualstudio.com/) + [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar)（请禁用 Vetur）
- Node.js: `^20.19.0 || >=22.12.0`

## 内置应用

源码位于 `src/apps/`，由 `src/router/index.ts` 挂载路由：

| 应用           | 路由                 | 说明                                                                                                                                                                                                                                                                                                          |
| -------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI 聊天        | `/ai-chat`           | 多平台模型（OpenRouter / 硅基流动 DeepSeek），服务端中转密钥，历史落库                                                                                                                                                                                                                                        |
| 股票研究工作台 | `/stock`             | 腾讯实时行情与 K 线；大盘、技术指标、估值、财务、公告、研究笔记与价格提醒                                                                                                                                                                                                                                     |
| B 站字幕       | `/bilibili-subtitle` | 提取 B 站视频字幕                                                                                                                                                                                                                                                                                             |
| 音乐           | `/music`             | 网易云音乐播放、收藏分组、持久队列、播放历史、相似推荐与睡眠定时                                                                                                                                                                                                                                              |
| 面试题库       | `/interview`         | 题目练习 + 知识文档（后台管理题库）                                                                                                                                                                                                                                                                           |
| API 管理       | `/api-manager`       | 免费接口目录、环境变量、请求集合、自动断言、导入导出与在线调试                                                                                                                                                                                                                                                |
| 开发工具箱     | `/dev-toolbox`       | 42 个开发小工具，分 8 类（编码解码 / 时间日期 / 格式化转换 / 加密生成 / 文本处理 / 前端网络 / 图片媒体 / 单位换算）：TOML/INI/Query/FormData、HTTP 状态码/Curl/JSON Schema、Punycode/Hex/Gzip、图片→Base64/主色调/占位图、单位换算等；侧边栏支持搜索、分组折叠、最近使用、?tool= 深链，右键可「置顶」常用工具 |
| 赛车游戏       | `/racing`            | 3D 赛车小游戏                                                                                                                                                                                                                                                                                                 |
| 贪吃蛇         | `/snake`             | 本地双人 / 人机对战                                                                                                                                                                                                                                                                                           |
| 音游实验室     | `/rhythm`            | 自动分析音乐节拍生成谱面的 4 键下落式音游                                                                                                                                                                                                                                                                     |
| 星渊幸存者     | `/neon-survivor`     | 六分钟霓虹肉鸽射击：双摇杆战斗、随机强化与三阶段 Boss                                                                                                                                                                                                                                                         |
| 游戏中心       | `/games`             | 汇总游戏入口、本机记录、每日挑战、赛车档案与成就                                                                                                                                                                                                                                                              |
| 帮助文档       | `/docs`              | 数据库里的 Markdown 文档中心                                                                                                                                                                                                                                                                                   |

股票行情、搜索、估值与 K 线统一经服务端查询腾讯。内部标的与 API 使用带市场前缀的身份（如 `sh000001`），保留市场和股票、指数、基金类型；六位代码可通过搜索查询，历史记录不做推断或迁移。行情先显示，历史数据随后加载；主行情、自选、模拟持仓和提醒共享批量报价。股票和基金使用前复权数据，指数使用普通日线；技术指标只接纳服务端明确确认收盘的日线，缺少确认日期的响应会被拒绝。财务与公告入口复用 westock 查询，需要登录。

均线回测提供“允许尾盘卖出”选项，默认关闭。开启后用当日最终日线信号与收盘价近似卖出；买入仍在下一可交易日开盘执行。模型对股票和基金统一采用 T+1，当日买入的仓位不能当日卖出，受限或无成交量的卖出顺延至后续可交易日开盘。尾盘模式属于日线近似，未验证真实盘中信号与成交。

当前财务入口查询上市公司报表；选择基金或指数时会说明数据适用范围，基金财务信息应查阅基金定期报告。

另含页面级模块：`/` 首页、`/market` 应用市场（含按下载量与评分排序的「热门榜」，可上传/安装 `market-apps/` 中的第三方应用）、`/login` `/register` 认证、`/admin` 后台管理（题库、分类、应用、用户）。

全局命令面板支持 `⌘/Ctrl + K` 唤起，可搜索内置应用、已安装应用、市场应用、页面、App 快捷操作，以及**帮助文档**（文档注册表体积较大，仅在输入 2 个及以上字符时才懒加载）。系统 App 通过各自目录下的 `commands.ts` 暴露操作命令，命令面板只负责搜索、排序和执行；目前已接入音乐控制、流水线预设、股票研究与模拟持仓、面试随机练习，以及 API 请求和集合运行。

登录后可在 `/settings/account` 选择性同步工作区布局、开发工具箱预设、面试进度、API 工作台、音乐设置或股票本地数据。未勾选的数据不会上传或下载；API 环境变量和股票持仓默认不勾选，并在界面中标记为可能含敏感数据。

## 目录结构

```
src/
├── apps/        内置应用（每个子目录一个 App.vue 入口）
├── views/       页面级视图（首页 / 市场 / 开发者中心 / 通知中心 / 后台 / 认证）
├── layouts/     布局（含 AdminLayout）
├── components/  common/ 通用组件 · business/ 业务组件
├── composables/ 组合式逻辑（含 useTheme、useChatStream 等）
├── config/      前端配置（API、AI 平台类型等）
├── lib/         有副作用的服务封装（markdown/db/storage/request/app-loader）
├── utils/       纯函数工具（clipboard/lunar/index 等）
├── docs/        文档中心 Markdown 源文件
├── router/      路由与导航守卫
├── stores/      Pinia 状态
├── styles/      全局样式与主题 tokens
└── types/       全局类型
```

> **约定**：`lib/` 放有单例/副作用的封装，`utils/` 放纯函数；通用 UI 优先使用 `components/common/` 下的封装组件（如 `CustomSelect`、`Toast`、`MarkdownView`）。

## 快速开始

### 安装依赖

```sh
pnpm install
```

### 开发环境

```sh
pnpm dev
```

默认启动在 `http://localhost:5173`，通过 `.env.development` 中的 `VITE_API_BASE_URL` 连接后端（默认 `http://localhost:3000`）。

### 生产构建

```sh
pnpm build
```

依次生成文档懒加载目录、执行 TypeScript 类型检查、Vite 构建、首屏预算和路由预算检查。入口 gzip 预算为 29KB，JavaScript 合计预算为 100KB。路由预算统计静态依赖及首帧必需的动态组件，延后加载的 Markdown 等功能另外报告体积。

命令面板和非首帧 Markdown 按需加载；拖拽保留 vuedraggable，通过 Vue runtime-only 别名避免引入模板编译器。导入限制由 ESLint 检查，运行时编译器由构建插件检查，无需额外扫描命令。

### 预览构建产物

```sh
pnpm preview
```

### 代码检查 / 格式化

```sh
pnpm lint      # 只检查 ESLint，不修改文件
pnpm lint:fix  # 自动修复可安全处理的 ESLint 问题
pnpm format    # 使用 Prettier 格式化 src/
pnpm check     # 完整质量检查：lint、测试、文档校验、主应用与市场应用构建预算
```

## 环境变量

| 文件               | 变量                | 说明                                             |
| ------------------ | ------------------- | ------------------------------------------------ |
| `.env.development` | `VITE_API_BASE_URL` | 开发后端地址（默认 `http://localhost:3000`）     |
| `.env.production`  | `VITE_API_BASE_URL` | 生产后端地址（默认 `https://server.020201.xyz`） |

## 通知中心

- **入口**：首页顶栏铃铛（`components/business/NotificationCenter.vue`），未读角标同时写入 favicon 与
  Badging API（`lib/app-badge.ts`）。完整列表在 `/notifications`（`views/Notifications.vue`）。
- **状态**：`stores/notifications.ts`。登录后由 `App.vue` 调用 `bootstrapNotifications()`（拉一次未读数 +
  每 60s 轮询，后台标签页自动跳过），退出登录清空角标。
  注意 `App.vue` 里用的是**动态 `import()`** 而不是顶层 import：入口 gzip 预算贴着上限，
  通知 store 连带展示层约 3.5KB，放进首屏关键路径会顶破预算；角标晚几百毫秒出现无感。
- **乐观更新**：标记已读 / 删除都先改本地再发请求，失败则回滚到服务端状态并重新拉取，
  不会出现「界面说已读、刷新又变未读」的错觉。
- **纯函数拆分**：类型→图标映射、相对时间、站内跳转白名单（`lib/notification-format.ts`）
  与 favicon 角标（`lib/app-badge.ts`）都是无副作用函数，可直接单测。

> ⚠️ **本项目不使用 Service Worker。** `main.ts` 启动时会主动注销所有已注册的 Service Worker。
> 因此没有浏览器系统级推送，通知只做站内投递。

## 开发者数据看板

`/developer`（`views/DeveloperCenter.vue`）顶部新增数据看板，数据来自后端 `GET /api/developer/analytics`：

- 四块指标：应用数 / 上架数 / 待审版本 / 窗口内下载量
- 下载趋势（面积图）与评论趋势（柱状图），共用 `components/common/TrendChart.vue`
- 应用维度表格：窗口内下载、评论数、平均评分，以及 32px 迷你走势
- 评分分布 1~5 星条形图、平均审核耗时

`TrendChart` 是手写 SVG（`components/common/trend-chart.ts` 负责几何计算，纯函数），
没有引入图表库：`viewBox` + `preserveAspectRatio="none"` 做自适应拉伸，
`vector-effect="non-scaling-stroke"` 保证线宽不被拉伸变形。

## 市场应用预览、构建和发布

各市场 App 通过 [@vuechest/market](./packages/market/README.md) 提供的 `vuechest-market` 命令预览和发布。在本仓库执行 `pnpm install` 时，pnpm 会链接版本匹配的工作区 SDK。独立项目可使用 npm 版本或本地安装包。

### 本地预览

在仓库根目录运行 `pnpm dev:market special-days`，或进入任意市场 App 目录运行 `pnpm dev`。打开终端输出的地址，保存代码会自动重载沙箱。可以切换手机宽度和深浅主题。预览数据与正式账号隔离，不会发送邮件、上传应用或递增版本号。

### 独立仓库

每个 App 自带 `package.json` 和发布命令，可直接将 `market-apps/<目录名>` 的源码放入独立仓库。也可在 VueChest 根目录执行 `pnpm market:export todo`，从 `market-apps/dist/todo.zip` 获取独立项目。省略名称会分别导出所有 App。

如果 SDK 版本尚未发布到 npm，使用 `pnpm market:export todo --local-sdk`。导出包会内含 SDK 的 npm 安装包，解压后仍用以下命令。

```sh
pnpm install
pnpm dev                 # 本地预览，不需要登录
pnpm release --dry-run   # 仅本地构建和校验，输出 dist/app.js
pnpm release             # 发布当前 App
```

使用环境变量或项目内的 `.env.local` 配置 `MARKET_PASS` 和 `MARKET_USER`（默认 `admin`）。可用 `MARKET_API_URL` 指定市场服务，默认 `https://server.020201.xyz`。导出包不包含凭据。

已有独立市场 App 使用 1.1.0 或更高版本的 SDK，在 `package.json` 的 `scripts` 中添加 `"dev": "vuechest-market dev"` 和 `"release": "vuechest-market release"`。构建配置见[工具包说明](./packages/market/README.md)。

### 当前仓库

根目录执行一次 `pnpm install` 即可安装主项目和所有市场 App 的依赖。应用目录没有环境配置时使用 Git 仓库根目录的 `.env` 和 `.env.production`，默认沿用 `VITE_API_BASE_URL`。

```sh
cd market-apps/todo
pnpm release
```

根目录命令支持指定一个或多个目录名，省略时处理全部应用。根目录发布保留手动升版规则，也支持 `--dry-run`。

```sh
pnpm build:market                 # 构建全部应用到 dist/market-apps/
pnpm publish:market ai-notes todo # 仅构建并发布指定应用
```

### 发布 SDK 到 npm

在 `packages/market` 目录确认版本号尚未发布，执行 `npm publish --dry-run` 预演，确认后执行 `npm publish`。SDK 的 `publishConfig` 指定了 npm 官方源和公开访问权限，不影响日常安装源。首次登录或凭据失效时运行 `npm login --registry=https://registry.npmjs.org/`。

### 版本和审核

应用入口和发布脚本共用 `meta.json`。脚本优先按 `appId` 匹配自己的应用，未指定时按同名匹配，未匹配到同名应用则新建。改名前请先指定原应用的 `appId`，已有应用的展示资料在开发者中心维护。

- 首次发布或本地版本更高时，直接使用 `meta.json` 的 `version`。本地版本落后或目标版本正在审核时停止。
- 版本与线上相同时，若应用包 SHA-256 和权限均未变化则跳过。若有变化，`pnpm release` 自动升补丁版本（如 `1.0.9 → 1.0.10`），用新版本重新构建，提交成功后写回 `meta.json`。需要其他版本号时，发布前手动修改 `version`。
- 应用包内联 CSS 后直传 R2，`permissions` 随版本提交。管理员直接通过，普通开发者提交审核。发布不会自动上架已下架的应用。

`market-apps/` 目录：`ai-notes`（AI 速记，演示云端同步 + AI + 通知 + 剪贴板）、`bookmark`、`counter`、`expense`、`notes`、`pomodoro`、`special-days`、`todo`。

## 市场应用能力与权限

市场应用运行在 `public/sandbox.html` 的 iframe 沙箱（`sandbox="allow-scripts"`，**不开启** `allow-same-origin`）内，宿主通过 `src/lib/sandbox-bridge.ts` 按白名单代理其能力请求。

| 能力       | 权限键 / 开关                     | 说明                                                     |
| ---------- | --------------------------------- | -------------------------------------------------------- |
| 本地存储   | 默认开放                          | 按 `appId` 命名空间隔离，读写自己的数据                  |
| 主题       | 默认开放                          | 跟随站点深浅色                                           |
| 网络请求   | `allowNetwork` 域名白名单         | 默认拒绝一切域名，按域名逐个放行（15s 超时）             |
| 站内通知   | `notify`                          | 弹宿主 Toast                                             |
| 剪贴板     | `clipboard`                       | 读写系统剪贴板                                           |
| 账号信息   | `profile`                         | 只读用户名与头像（需登录）                               |
| 云端存储   | `cloud`                           | 按「用户 + 应用」隔离的云端 KV（需登录）                 |
| AI 生成    | `ai`                              | 受控调用站内 AI 中转（需登录）                           |
| 文件上传   | `files`                           | 上传附件到 R2（需登录，单文件 ≤4MB）                     |

应用在应用包 `meta.permissions` 里声明所需能力，上传时写入服务端并随版本审核；安装（或更新时新增权限）会弹出授权确认，未确认不写入本地。运行时 `window.__VueChest__.permissions` 返回本次实际授予的权限，应用可据此降级到本地存储。

授权闸门放在 `src/stores/market.ts` 的 `ensureConsent` 里（**fail-closed**），弹窗是挂在 `App.vue` 上的全局组件 `MarketPermissionDialog`。这样从市场列表、应用详情、工作区模板恢复、跨设备同步等任何入口安装 / 更新都必然经过确认，新增入口也不会漏；声明 0 权限的应用不打扰用户，更新时只对**新增**的权限再次确认。后台自动更新无人值守，走 `consent: 'skip'`，遇到新增权限就跳过并记入 `updateErrors`，绝不静默授权。

> 后端配套接口：`/api/app-data`（云端 KV，按 userId + appId 隔离）与 `/api/app-ai`（受控 AI 代理，要求应用已声明 `ai` 权限）。开发者文档见站内「帮助中心 → 市场应用可用能力」。

## 文档维护

在 `/admin/docs` 管理文档。新建地址为 `/admin/docs/new?folder=<目录ID>`，阅读地址为 `/docs?doc=<文档ID>`，编辑地址为 `/admin/docs/<文档ID>/edit`。目录或文档跨入口移动后，原地址仍按 ID 定位到当前入口，并使用当前入口的权限。链接到小节时在阅读地址后追加 `#<锚点>`，打开整个入口时使用 `/docs?tab=<入口ID>`。

```sh
pnpm docs:validate                  # 从同级 VueChestServer 的数据库导出并校验
pnpm docs:validate docs-backup.json # 校验指定的 JSON 快照
pnpm interview:validate             # 只检查题目覆盖、所属章节和答案代码块语法
```

新增牛客题目时，在「牛客面试题库」和对应的标准答案文档中写入相同的题目文本。答案文档以题目文本作为三级标题。后端可使用 `pnpm --silent docs:export` 导出 JSON 快照。

## A 股短线交易知识库

股票分析应用内置一个持续成长的「A 股短线交易知识库」（路由 `/stock/knowledge`，从股票分析页的「🧠 知识中心」进入）。知识以「原子（atom）」为单位组织，每条带分类、标签、可信度、引用与关联，支持分类/标签筛选、全文搜索、详情阅读与知识图谱浏览。

知识数据**不进前端仓库**：原始原子聚合后发布到 Cloudflare R2 公开桶，前端运行时直连 R2 拉取，更新知识库**无需重新构建前端**。

### 本地数据目录

`src/apps/stock/knowledge/data/`：

```
data/
├── raw/         源知识原子（输入）：每个 <domain>.json 是一个 KnowledgeAtom[] 数组
└── generated/   聚合产物（输出，由 build 生成）：atoms / index / graph 三个 JSON
```

> `data/` 整体已加入 `.gitignore`，不进版本控制；R2 为权威源。

### 脚本（scripts/knowledge/）

| 脚本                     | 作用                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `r2-kb.mjs`              | R2 共用助手：复用 `VueChestServer/.env` 的 R2 凭证与 `@aws-sdk`，提供 getR2 / 上传 / 列举 / 下载 / 删除 / 复制。前端不引 aws-sdk。                                                                                             |
| `kb-sync-raw.mjs`        | `--pull` 把 R2 的 `stock/knowledge/raw/*` 下载到本地 `data/raw/`；`--push` 把本地 `data/raw/*` 上传到 R2。                                                                                                                     |
| `build-knowledge.mjs`    | 聚合本地 `data/raw/*` → 产出 `atoms.json` / `index.json` / `graph.json`（写入 `data/generated/`），并发布到 R2 的 `stock/knowledge/generated/`。发布前校验本地 raw 是否覆盖 R2 全量（防止误覆盖成子集），可用 `--force` 跳过。 |
| `validate-knowledge.mjs` | 质量门禁：检查 raw 原子是否合规（必需小节 / category / confidence / citations）。                                                                                                                                              |

### npm 命令

```sh
pnpm kb:pull      # 拉取 R2 上的全部 raw 到本地（改 JSON 前先跑，避免覆盖他人改动）
pnpm kb:validate  # 只读自检 raw 是否合规
pnpm kb:publish   # 上传 raw 到 R2 → 聚合并发布 3 个产物到 R2（前端直连自动生效）
```

### R2 存储

- 桶：`vuechest`，公开基地址 `https://files.020201.xyz`（可用 `VITE_KB_R2_BASE` 覆盖）。
- 路径：`stock/knowledge/raw/*.json`（源原子）与 `stock/knowledge/generated/*.json`（聚合产物）。
- 前端 `loader.ts` 运行时拉取 `index.json` / `atoms.json` / `graph.json` 三个文件，并以 `index.generatedAt` 作为缓存版本号自动绕过 CDN / 浏览器缓存。
- R2 已配置 CORS，放行前端域名（`app.020201.xyz` / `localhost:5173` / `localhost:3000`）。

### 持续扩展

每周一 09:00 有一个自动化任务（`automation-1784654144242`）自动研究一个新子主题、写入 `data/raw/auto-YYYY-MM-DD.json`、推送并重新聚合发布，知识库因此持续成长。

## 部署

已配置 `vercel.json`：

- SPA 回退：未匹配路由重写到 `/`。
- 第三方代理重写：`/meting-api` → 网易云音乐网关；股票数据统一通过 `/api/research-stocks` 查询。

详见根目录 [`README.md`](../README.md#部署)。

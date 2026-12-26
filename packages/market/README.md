# @vuechest/market

VueChest 市场应用的本地预览、发布命令和沙箱 SDK。支持 Node.js 20.19+（20.x）或 22.12+、Vue 3.5 和 Vite 6/7。

## 在应用中使用

首次接入时执行 `pnpm add -D @vuechest/market`。已有项目在首次检出后执行 `pnpm install` 即可。

在应用的 `package.json` 中添加开发和发布命令。

```json
{
  "scripts": {
    "dev": "vuechest-market dev",
    "release": "vuechest-market release"
  }
}
```

应用根目录的 `meta.json` 需要包含 `name`、`icon` 和 `version`。入口文件应将这份元数据作为 `meta` 导出。使用 Vite 库模式在 `dist/` 生成单个名为 `MarketApp` 的 IIFE，工具会将 CSS 内联到 JS 文件。

## 本地预览

运行 `pnpm dev`，打开终端打印的本机地址。默认从 5174 起选用空闲端口，可用 `pnpm dev --port 5200` 固定端口。也可直接运行 `pnpm exec vuechest-market dev [应用目录]`。按 Ctrl+C 停止。

保存源码、样式或元数据后，工具在内存中重新构建并重载应用。构建出错时，页面显示错误，修正后自动恢复。预览不写入应用的 `dist/`，不需要发布凭据。

本地存储和模拟云存储按浏览器、端口和应用目录隔离，重载时保留，可通过工具栏清空。预览按 `meta.permissions` 开放模拟云存储、模拟账号、临时剪贴板和通知。网络代理、AI 和文件上传调用会返回错误。不会发送真实邮件。

需要为 `cloud.get` 提供缺省值时，可在 `meta.json` 中设置 `preview.cloud`。例如 `"preview": { "cloud": { "notes": [] } }`。这些值在本地预览页可见，发布命令会从应用包中排除它们。

## 发布

```sh
pnpm release --dry-run
pnpm release
```

预演仅在本地构建和校验。正式提交时，通过环境变量或应用目录下的 `.env.local` 设置 `MARKET_USER`、`MARKET_PASS`，可用 `MARKET_API_URL` 指定市场服务。请将 `.env.local` 加入 `.gitignore`。

默认按当前账号下的同名应用匹配。改名前，在 `meta.json` 中填写原应用的数字 `appId`。本地版本与线上相同时，包和权限未变化就跳过，有变化则自动递增补丁版本并在提交成功后写回。

## SDK 导入路径

| 路径 | 用途 |
| --- | --- |
| `@vuechest/market/bridge` | 读写宿主提供的应用存储 |
| `@vuechest/market/useListStore` | 持久化 Vue 响应式列表 |
| `@vuechest/market/lunar` | 公历和农历换算 |
| `@vuechest/market/notebook.css` | 笔记应用共用样式 |

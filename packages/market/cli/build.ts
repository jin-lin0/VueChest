import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { build, normalizePath } from 'vite'
import { extractMetaFromBundle } from '../protocol/app-loader.ts'
import { isMarketVersion } from '../protocol/version.ts'
import { isSandboxPermission } from '../protocol/permissions.ts'

interface MarketMeta {
  appId?: number
  name: string
  icon: string
  description?: string
  category?: string
  readme?: string
  version: string
  permissions?: string[]
}

export function readMarketApp(directory: string, outputDir?: string) {
  // Vite 会按真实路径解析 meta.json。
  const dir = realpathSync(directory)
  const name = basename(dir)
  const metaPath = join(dir, 'meta.json')
  const source = readFileSync(metaPath, 'utf8')
  const meta: MarketMeta = JSON.parse(source)
  if (!meta.name?.trim() || !meta.icon?.trim()) throw new Error(`${name}：缺少名称或图标`)
  if (!isMarketVersion(meta.version)) throw new Error(`${name}：meta.json 版本号格式无效`)
  if (meta.appId !== undefined && (!Number.isSafeInteger(meta.appId) || meta.appId < 1)) {
    throw new Error(`${name}：无效的 appId`)
  }
  if (
    meta.permissions !== undefined &&
    (!Array.isArray(meta.permissions) || !meta.permissions.every(isSandboxPermission))
  ) {
    throw new Error(`${name}：meta.json 权限声明无效`)
  }
  return { name, dir, metaPath, source, meta, outputDir }
}

export type MarketApp = ReturnType<typeof readMarketApp>

export async function buildMarketApp(app: MarketApp, version = app.meta.version) {
  console.log(`构建 ${app.name} · ${version}`)
  const { name, icon, description, permissions } = app.meta
  await build({
    root: app.dir,
    logLevel: 'warn',
    plugins: [
      {
        name: 'market-app-meta',
        enforce: 'pre',
        // 只把公开字段编入应用包。自动升版时先在内存里构建，提交成功后再改源文件。
        load(id) {
          if (id === normalizePath(app.metaPath)) {
            return JSON.stringify({ name, icon, description, version, permissions })
          }
        },
      },
    ],
  })

  const dist = join(app.dir, 'dist')
  const files = readdirSync(dist)
  const entries = files.filter((file) => file.endsWith('.js'))
  if (entries.length !== 1) throw new Error(`${app.name}：市场应用必须构建成单个 JS 文件`)
  const css = files
    .filter((file) => file.endsWith('.css'))
    .map((file) => readFileSync(join(dist, file), 'utf8'))
    .join('\n')
  let code = readFileSync(join(dist, entries[0]!), 'utf8')
  if (css) {
    code =
      `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.appendChild(s)})();` +
      code
  }
  const meta = extractMetaFromBundle(code)
  if (
    meta?.name !== name ||
    meta.version !== version ||
    JSON.stringify(meta.permissions) !== JSON.stringify(permissions ?? [])
  ) {
    throw new Error(`${app.name}：应用包中的名称、版本或权限与 meta.json 不一致`)
  }
  const file = new File([code], entries[0]!, { type: 'application/javascript' })
  if (file.size > 10 * 1024 * 1024) throw new Error(`${app.name}：应用包超过 10 MB`)
  if (app.outputDir) mkdirSync(app.outputDir, { recursive: true })
  const dest = app.outputDir
    ? join(app.outputDir, `${app.name}-${file.name}`)
    : join(dist, file.name)
  writeFileSync(dest, code)
  console.log(`  → ${dest} (${file.size} bytes)`)
  return { file, sha256: createHash('sha256').update(code).digest('hex'), version }
}

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs, parseEnv } from 'node:util'
import { compareVersions, isMarketVersion } from '../protocol/version.ts'
import { buildMarketApp, readMarketApp, type MarketApp } from './build.ts'

interface OwnedApp {
  id: number
  name: string
  version: string
  status: string
  versions: { version: string; reviewStatus: string }[]
}

type Bundle = Awaited<ReturnType<typeof buildMarketApp>>

function readEnv(path: string) {
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {}
}

function marketApi(base: string) {
  let token: string
  async function request<T>(path: string, body?: object): Promise<T> {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    })
    const json = await response.json().catch(() => null)
    if (!response.ok || !json?.success) {
      throw new Error(json?.error || `${path} 请求失败 (HTTP ${response.status})`)
    }
    return json.data
  }
  return {
    async login(username: string, password: string) {
      const data = await request<{ token: string }>('/api/auth/login', { username, password })
      token = data.token
    },
    logout: () => request('/api/auth/logout', {}),
    list: () => request<OwnedApp[]>('/api/developer/apps'),
    detail: (id: number) =>
      request<{ version: string; sha256: string; permissions: string[] }>(`/api/market/apps/${id}`),
    async upload(meta: MarketApp['meta'], appId: number | undefined, bundle: Bundle) {
      const { file, version, sha256 } = bundle
      const { key, uploadUrl, headers } = await request<{
        key: string
        uploadUrl: string
        headers: Record<string, string>
      }>('/api/uploads/presign', {
        kind: 'app',
        contentType: file.type,
        size: file.size,
        name: `${meta.name}-v${version}`,
        sha256,
      })
      const uploaded = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type, ...headers },
        body: file,
      })
      if (!uploaded.ok) throw new Error(`${meta.name}：R2 上传失败 (${uploaded.status})`)
      await request('/api/uploads/complete', { kind: 'app', key, sha256 })
      return request<{ id: number; version: string; status: string; isListed: boolean }>(
        '/api/market/apps',
        {
          appId,
          name: meta.name,
          icon: meta.icon,
          description: meta.description || '',
          category: meta.category || '工具',
          readme: meta.readme || '',
          version,
          fileKey: key,
          fileSize: file.size,
          sha256,
          permissions: meta.permissions ?? [],
        },
      )
    },
  }
}

function nextPatch(version: string) {
  const parts = /^(v?\d+\.\d+\.)(\d+)$/.exec(version)
  if (parts) {
    const next = parts[1] + String(Number(parts[2]) + 1)
    if (isMarketVersion(next) && compareVersions(next, version) > 0) return next
  }
  throw new Error(`不能自动升版 ${version}，请手动提高 meta.json 的版本号`)
}

async function planRelease(
  api: ReturnType<typeof marketApi>,
  owned: OwnedApp[],
  app: MarketApp,
  bundle: Bundle,
  autoPatch: boolean,
) {
  const { meta } = app
  const target = owned.find((item) =>
    meta.appId ? item.id === meta.appId : item.name === meta.name,
  )
  if (meta.appId && !target) throw new Error(`${meta.name}：未找到指定应用 ${meta.appId}`)
  let version = meta.version
  if (target?.status === 'approved') {
    const diff = compareVersions(version, target.version)
    if (diff < 0) {
      throw new Error(
        `${meta.name}：本地版本 ${version} 低于线上 ${target.version}，请先核对代码和版本`,
      )
    }
    if (diff === 0) {
      const current = await api.detail(target.id)
      if (current.version !== target.version)
        throw new Error(`${meta.name}：线上版本已变化，请重试`)
      const permissions = new Set(meta.permissions ?? [])
      if (
        current.sha256 === bundle.sha256 &&
        current.permissions.length === permissions.size &&
        current.permissions.every((key) => permissions.has(key))
      ) {
        console.log(`跳过 ${meta.name} ${version}，线上包和权限未变化`)
        return
      }
      if (!autoPatch)
        throw new Error(`${meta.name}：应用包或权限变化，请提高版本号或在应用目录执行 pnpm release`)
      version = nextPatch(version)
    }
  }
  const existing = target?.versions.find((item) => item.version === version)
  if (existing?.reviewStatus === 'pending' || existing?.reviewStatus === 'approved') {
    throw new Error(`${meta.name}：版本 ${version} 已发布或正在审核`)
  }
  if (version !== meta.version) bundle = await buildMarketApp(app, version)
  return { app, appId: target?.id, bundle }
}

function saveVersion(app: MarketApp, version: string) {
  if (version === app.meta.version) return
  if (readFileSync(app.metaPath, 'utf8') !== app.source) {
    throw new Error(`提交期间 meta.json 已变化，请手动同步版本 ${version}`)
  }
  const updated = app.source.replace(
    /("version"\s*:\s*")[^"]+"/,
    (_, prefix) => `${prefix}${version}"`,
  )
  writeFileSync(app.metaPath, updated)
  console.log(`已更新 ${app.name}/meta.json · ${app.meta.version} → ${version}`)
}

export async function publishMarketApps(
  apps: MarketApp[],
  { configDir, dryRun, autoPatch }: { configDir: string; dryRun: boolean; autoPatch: boolean },
) {
  const env = {
    ...readEnv(join(configDir, '.env.production')),
    ...readEnv(join(configDir, '.env')),
    ...readEnv(join(configDir, '.env.local')),
    ...process.env,
  }
  const base = (env.MARKET_API_URL || env.VITE_API_BASE_URL || 'https://server.020201.xyz').replace(
    /\/+$/,
    '',
  )
  if (!dryRun && !env.MARKET_PASS)
    throw new Error('请设置 MARKET_PASS 环境变量或在应用目录的 .env.local 中配置')

  console.log(
    `${dryRun ? '本地预演' : '发布目标'} · ${base} · ${apps.map((app) => app.name).join('、')}`,
  )
  const builds = []
  for (const app of apps) {
    const bundle = await buildMarketApp(app)
    builds.push({ app, bundle })
    if (dryRun) console.log(`${app.meta.name} · SHA-256 ${bundle.sha256}`)
  }
  if (dryRun) {
    console.log('本地检查通过，未连接市场、升版或上传')
    return
  }

  const api = marketApi(base)
  await api.login(env.MARKET_USER || 'admin', env.MARKET_PASS!)
  try {
    const owned = await api.list()
    const releases = []
    for (const { app, bundle } of builds) {
      const plan = await planRelease(api, owned, app, bundle, autoPatch)
      if (plan) releases.push(plan)
    }
    for (const { app, appId, bundle } of releases) {
      const result = await api.upload(app.meta, appId, bundle)
      const status =
        result.status === 'approved'
          ? result.isListed
            ? '已发布'
            : '已发布，未上架'
          : '已提交审核'
      console.log(`${status} · ${app.meta.name} ${result.version} (id=${result.id})`)
      saveVersion(app, bundle.version)
    }
  } finally {
    await api.logout().catch(() => console.warn('发布会话退出失败'))
  }
}

// 独立项目只读自己的配置。嵌套应用没有配置时，可共用所在 Git 仓库的发布凭据。
function configDirectory(cwd: string) {
  if (['.env', '.env.local', '.env.production'].some((file) => existsSync(join(cwd, file))))
    return cwd
  for (let dir = cwd; dir !== dirname(dir); dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir
  }
  return cwd
}

export async function runMarketCli(cwd: string, args: string[]) {
  if (args[0] === 'dev') {
    const { runPreview } = await import('./dev.ts')
    return runPreview(cwd, args.slice(1))
  }
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  })
  if (values.help) {
    console.log('vuechest-market dev [directory] [--port 5174]')
    console.log('vuechest-market release [--dry-run]')
    return
  }
  if (positionals.length !== 1 || positionals[0] !== 'release') {
    throw new Error('请在应用目录执行 vuechest-market release [--dry-run]')
  }
  const app = readMarketApp(cwd)
  await publishMarketApps([app], {
    configDir: configDirectory(app.dir),
    dryRun: !!values['dry-run'],
    autoPatch: true,
  })
}

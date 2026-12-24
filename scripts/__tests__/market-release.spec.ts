import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { extractMetaFromBundle } from '../../src/lib/app-loader'
import { runMarketCli } from '@vuechest/market/release'
import { publishSelectedApps } from '../market-apps'

let root: string
let dir: string
const meta = { name: '待办', icon: '📝', version: '1.0.9', permissions: ['cloud'] }
const localMeta = () => readFileSync(join(dir, 'meta.json'), 'utf8')
const release = (...args: string[]) => runMarketCli(dir, ['release', ...args])

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'market-release-'))
  dir = join(root, 'market-apps/todo')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'market-app-todo', type: 'module' }),
  )
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta))
  writeFileSync(
    join(dir, 'index.js'),
    "import meta from './meta.json'; import './app.css'; export default {meta}",
  )
  writeFileSync(join(dir, 'app.css'), '.todo { color: red }')
  writeFileSync(
    join(dir, 'vite.config.ts'),
    `export default {
    build: { lib: { entry: 'index.js', name: 'MarketApp', formats: ['iife'], fileName: () => 'app.js' } }
  }`,
  )
  // 未选中的应用即使配置损坏也不能影响当前目录。
  const other = join(root, 'market-apps/other')
  mkdirSync(other)
  writeFileSync(join(other, 'vite.config.ts'), "throw new Error('不应构建')")
  vi.stubEnv('MARKET_API_URL', 'https://market.test')
  vi.stubEnv('MARKET_PASS', 'test')
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

function mockMarket() {
  const app = {
    id: 7,
    name: meta.name,
    version: meta.version,
    status: 'approved',
    versions: [] as { version: string; reviewStatus: string }[],
  }
  const state = {
    app,
    sha256: 'old',
    upload: '',
    fail: false,
    created: [] as Record<string, unknown>[],
  }
  const ok = (data: unknown) => Response.json({ success: true, data })
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    const path = new URL(String(url)).pathname
    if (path === '/api/auth/login') return ok({ token: 'login-token' })
    if (path === '/upload') {
      expect(options?.method).toBe('PUT')
      state.upload = await (options?.body as File).text()
      expect(options?.headers).toMatchObject({
        'x-amz-meta-sha256': createHash('sha256').update(state.upload).digest('hex'),
      })
      return new Response()
    }
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer login-token' })
    const body = options?.body ? JSON.parse(String(options.body)) : {}
    switch (path) {
      case '/api/developer/apps':
        return ok([app])
      case '/api/market/apps/7':
        return ok({ version: app.version, sha256: state.sha256, permissions: meta.permissions })
      case '/api/uploads/presign':
        return ok({
          key: 'apps/key.js',
          uploadUrl: 'https://storage.test/upload',
          headers: { 'x-amz-meta-sha256': body.sha256 },
        })
      case '/api/uploads/complete':
        expect(body.sha256).toBe(createHash('sha256').update(state.upload).digest('hex'))
        return ok({})
      case '/api/market/apps':
        if (state.fail) return Response.json({ error: '提交失败' }, { status: 409 })
        state.created.push(body)
        app.version = body.version
        state.sha256 = body.sha256
        return ok({ ...app, isListed: true })
      case '/api/auth/logout':
        return ok({})
      default:
        throw new Error(path)
    }
  })
  return state
}

it('只预演当前目录或根目录指定的应用，不需要密码或网络', async () => {
  vi.stubEnv('MARKET_PASS', '')
  await release('--dry-run')
  await publishSelectedApps(root, ['todo', '--dry-run'])
  expect(fetch).not.toHaveBeenCalled()
  expect(localMeta()).toBe(JSON.stringify(meta))
})

it('新仓库可独立发布，不依赖上级目录名、凭据或输出目录', async () => {
  const repo = join(root, 'independent-project')
  renameSync(dir, repo)
  mkdirSync(join(repo, '.git'))
  writeFileSync(join(root, '.env'), 'MARKET_PASS=parent')
  writeFileSync(
    join(repo, '.env.local'),
    'MARKET_USER=author\nMARKET_PASS=own\nMARKET_API_URL=https://standalone.test',
  )
  vi.stubEnv('MARKET_PASS', undefined)
  vi.stubEnv('MARKET_USER', undefined)
  vi.stubEnv('MARKET_API_URL', undefined)
  const state = mockMarket()
  await runMarketCli(repo, ['release'])
  const [url, options] = vi.mocked(fetch).mock.calls[0]!
  expect(url).toBe('https://standalone.test/api/auth/login')
  expect(JSON.parse(String(options?.body))).toEqual({ username: 'author', password: 'own' })
  expect(state.upload).toBe(readFileSync(join(repo, 'dist/app.js'), 'utf8'))
  expect(JSON.parse(readFileSync(join(repo, 'meta.json'), 'utf8')).version).toBe('1.0.10')
})

it('拒绝错误目录、跨应用参数和拼错的选项，避免误发', async () => {
  await expect(runMarketCli(root, ['release'])).rejects.toThrow('meta.json')
  await expect(release('other')).rejects.toThrow('应用目录')
  await expect(publishSelectedApps(root, ['../todo'])).rejects.toThrow('找不到市场 App')
  await expect(release('--dryrun')).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})

it('首次发布使用本地版本，指定的 appId 不存在时不能意外新建', async () => {
  const state = mockMarket()
  state.app.name = '其他应用'
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ ...meta, appId: 77 }))
  await expect(release()).rejects.toThrow('未找到指定应用')
  expect(state.upload).toBe('')
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta))
  await release()
  expect(state.created[0]).toMatchObject(meta)
  expect(state.created[0]).not.toHaveProperty('appId')
  expect(localMeta()).toBe(JSON.stringify(meta))
})

it('包变化时自动升补丁版本，上传的包与本地版本一致，再次执行跳过', async () => {
  const state = mockMarket()
  await release()
  expect(state.upload).toContain('.todo')
  expect(state.upload).toBe(readFileSync(join(dir, 'dist/app.js'), 'utf8'))
  const expected = { ...meta, version: '1.0.10' }
  expect(extractMetaFromBundle(state.upload)).toMatchObject(expected)
  expect(state.created[0]).toMatchObject({
    ...expected,
    appId: 7,
    fileKey: 'apps/key.js',
    sha256: createHash('sha256').update(state.upload).digest('hex'),
  })
  expect(localMeta()).toBe(JSON.stringify(expected))
  await release()
  expect(state.created).toHaveLength(1)
  expect(
    vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/presign')),
  ).toHaveLength(1)
})

it('提交失败保留本地版本，根目录发布不自动升版', async () => {
  const state = mockMarket()
  await expect(publishSelectedApps(root, ['todo'])).rejects.toThrow('提高版本号')
  expect(state.upload).toBe('')
  state.fail = true
  await expect(release()).rejects.toThrow('提交失败')
  expect(localMeta()).toBe(JSON.stringify(meta))
})

it('低版本和审核中的版本在上传前拦截，手动指定的更高版本原样发布', async () => {
  const state = mockMarket()
  state.app.version = '1.0.10'
  await expect(release()).rejects.toThrow('低于线上')
  state.app.version = meta.version
  state.app.versions.push({ version: '1.0.10', reviewStatus: 'pending' })
  await expect(release()).rejects.toThrow('正在审核')
  expect(state.upload).toBe('')
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ ...meta, version: '1.1.0' }))
  await release()
  expect(state.created[0]).toMatchObject({ version: '1.1.0' })
})

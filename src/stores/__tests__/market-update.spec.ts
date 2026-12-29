import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  storage: new Map<string, unknown>(),
  apiGet: vi.fn(),
  apiPatch: vi.fn(),
  applyPatch: vi.fn(),
  auth: {
    token: null as string | null,
    user: null as { id: number } | null,
  },
}))

vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) =>
    mocks.storage.has(key) ? mocks.storage.get(key) : (fallback ?? null),
  hasStorage: (key: string) => mocks.storage.has(key),
  getStorageAsync: async (key: string, fallback?: unknown) => mocks.storage.get(key) ?? fallback,
  setStorage: (key: string, value: unknown) => mocks.storage.set(key, value),
  removeStorage: (key: string) => mocks.storage.delete(key),
  applyStoragePatch: mocks.applyPatch,
}))

vi.mock('@/lib/request', () => ({
  api: {
    get: mocks.apiGet,
    post: vi.fn(),
    patch: mocks.apiPatch,
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

vi.mock('@/stores/auth', async () => {
  const { reactive } = await import('vue')
  mocks.auth = reactive(mocks.auth)
  return { useAuthStore: () => mocks.auth }
})

import type { MarketAppItem } from '../market'
import { PermissionCancelledError, useMarketStore } from '../market'

afterEach(() => vi.unstubAllGlobals())

const installed = {
  id: 1,
  name: '测试应用',
  icon: '🧩',
  route: '/market-installed/1',
  description: '旧版本',
  version: '1.0.0',
  installedAt: 100,
}

const latest: MarketAppItem = {
  id: 1,
  name: '测试应用',
  icon: '🧩',
  description: '新版本',
  version: '2.0.0',
  author: 'tester',
  category: '工具',
  size: 100,
  isOfficial: false,
  downloads: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
}

function mockMarketApi() {
  mocks.apiGet.mockImplementation((path: string) => {
    // 批量：/api/market/apps?ids=1,2,3 —— 刷新已装应用元信息走这条（一次拿完）
    const batch = /^\/api\/market\/apps\?ids=([\d,]+)$/.exec(path)
    if (batch) {
      const ids = batch[1].split(',').map(Number)
      return Promise.resolve({ data: { items: ids.map((id) => ({ ...latest, id })) } })
    }
    const detail = /^\/api\/market\/apps\/(\d+)$/.exec(path)
    if (detail) return Promise.resolve({ data: { ...latest, id: Number(detail[1]) } })
    const download = /^\/api\/market\/apps\/(\d+)\/download$/.exec(path)
    if (download) {
      return Promise.resolve({
        data: {
          fileUrl: 'https://cdn.example.com/app.js',
          name: latest.name,
          version: latest.version,
        },
      })
    }
    return Promise.reject(new Error(`unexpected path: ${path}`))
  })
}

/** 让下载接口声明额外权限，用于验证安装 / 更新前的授权闸门。 */
function declarePermissions(payload: Record<string, unknown>) {
  const original = mocks.apiGet.getMockImplementation()!
  mocks.apiGet.mockImplementation((path: string) =>
    path.endsWith('/download')
      ? Promise.resolve({
          data: {
            fileUrl: 'https://cdn.example.com/app.js',
            name: latest.name,
            version: latest.version,
            ...payload,
          },
        })
      : original(path),
  )
}

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.storage.clear()
  mocks.apiGet.mockReset()
  mocks.apiPatch.mockReset().mockResolvedValue({})
  mocks.auth.token = null
  mocks.auth.user = null
  mocks.applyPatch.mockReset().mockImplementation(async (patch: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) mocks.storage.delete(key)
      else mocks.storage.set(key, JSON.parse(JSON.stringify(value)))
    }
  })
  mocks.storage.set('market_installed_apps', [{ ...installed }])
  mocks.storage.set('market-bundle-1', 'old bundle')
  mockMarketApi()
})

describe('market app updates', () => {
  it('超过 100 个已装应用时分批检查，不遗漏后面的更新', async () => {
    mocks.storage.set(
      'market_installed_apps',
      Array.from({ length: 205 }, (_, i) => ({ ...installed, id: i + 1 })),
    )
    const store = useMarketStore()
    store.initInstalledApps()
    await store.checkForUpdates({ force: true })

    const requests = mocks.apiGet.mock.calls
      .map(([path]) => String(path))
      .filter((path) => path.startsWith('/api/market/apps?ids='))
    expect(requests.map((path) => path.split('=')[1].split(',').length)).toEqual([100, 100, 5])
    expect(store.availableUpdates).toHaveLength(205)
    expect(store.updateCheckError).toBe('')
  })

  it('刷新多个已装应用时只发一次批量请求，而不是每个应用一次', async () => {
    mocks.storage.set('market_installed_apps', [
      { ...installed, id: 1 },
      { ...installed, id: 2 },
      { ...installed, id: 3 },
    ])
    const store = useMarketStore()
    store.initInstalledApps()
    await store.checkForUpdates({ force: true })

    const appRequests = mocks.apiGet.mock.calls
      .map((call) => call[0] as string)
      .filter((path) => path.startsWith('/api/market/apps'))
    expect(appRequests).toEqual(['/api/market/apps?ids=1,2,3'])

    // 批量结果要真的被逐个采用，而不是「请求少了但功能坏了」
    expect(store.availableUpdates.map((item) => item.installed.id).sort()).toEqual([1, 2, 3])
    expect(store.installedApps.every((item) => item.description === '新版本')).toBe(true)
  })

  it('批量结果缺少某个应用时只提示部分失败，其余照常采用', async () => {
    mocks.storage.set('market_installed_apps', [
      { ...installed, id: 1 },
      { ...installed, id: 2 },
      { ...installed, id: 3 },
    ])
    mocks.apiGet.mockImplementation((path: string) => {
      const batch = /^\/api\/market\/apps\?ids=([\d,]+)$/.exec(path)
      if (batch) {
        // 服务端没回 2 号（例如已被下架）
        const ids = batch[1]
          .split(',')
          .map(Number)
          .filter((id) => id !== 2)
        return Promise.resolve({ data: { items: ids.map((id) => ({ ...latest, id })) } })
      }
      return Promise.reject(new Error(`unexpected path: ${path}`))
    })
    const store = useMarketStore()
    store.initInstalledApps()
    await store.checkForUpdates({ force: true })

    expect(store.updateCheckError).toBe('有 1 个应用暂时无法检查更新')
    expect(store.availableUpdates.map((item) => item.installed.id).sort()).toEqual([1, 3])
  })

  it('批量请求整批失败时保留原状态并提示重试', async () => {
    mocks.apiGet.mockImplementation((path: string) => {
      if (path.startsWith('/api/market/apps?ids=')) return Promise.reject(new Error('网络断了'))
      return Promise.reject(new Error(`unexpected path: ${path}`))
    })
    const store = useMarketStore()
    store.initInstalledApps()
    await store.checkForUpdates({ force: true })

    expect(store.updateCheckError).toBe('检查更新失败，请确认网络或服务状态后重试')
    expect(store.installedApps[0].description).toBe('旧版本')
    expect(store.hasUpdate(1)).toBe(false)
  })

  it('只装一个应用时批量请求也只带一个 id', async () => {
    const store = useMarketStore()
    store.initInstalledApps()
    await store.checkForUpdates({ force: true })

    expect(mocks.apiGet.mock.calls.map((call) => call[0])).toEqual(['/api/market/apps?ids=1'])
    expect(store.hasUpdate(1)).toBe(true)
  })

  it('keeps displayed metadata unchanged when saving refreshed app information fails', async () => {
    const store = useMarketStore()
    store.initInstalledApps()
    mocks.applyPatch.mockRejectedValueOnce(new Error('磁盘空间不足'))
    await store.checkForUpdates({ force: true })
    expect(store.installedApps[0].description).toBe('旧版本')
    expect(store.updateCheckError).toBe('磁盘空间不足')
  })

  it('restores the installed version on a cache miss and discards it after uninstall', async () => {
    mocks.storage.delete('market-bundle-1')
    const original = mocks.apiGet.getMockImplementation()!
    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/market/apps/1/versions')
        return Promise.resolve({ data: [{ id: 11, version: '1.0.0', status: 'active' }] })
      if (path === '/api/market/apps/1/versions/11/download')
        return Promise.resolve({ data: { fileUrl: 'https://cdn.example.com/old.js' } })
      return original(path)
    })
    let finish!: (response: Response) => void
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const store = useMarketStore()
    store.initInstalledApps()
    const pending = store.ensureBundle(1)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('https://cdn.example.com/old.js'))
    await store.uninstallApp(1)
    finish(new Response('old bundle'))
    expect(await pending).toBeNull()
    expect(mocks.storage.has('market-bundle-1')).toBe(false)
  })

  it('saves explicit uninstalls in order and discards queued work after switching accounts', async () => {
    mocks.auth.token = 'account-one'
    mocks.auth.user = { id: 1 }
    mocks.storage.set('market_installed_apps', [installed, { ...installed, id: 2 }])
    mocks.apiGet.mockResolvedValueOnce({ data: [1, 2] })
    const store = useMarketStore()
    store.initInstalledApps()
    await store.syncWithServer()
    let finish!: (result: { data: number[] }) => void
    mocks.apiPatch.mockImplementationOnce(
      () =>
        new Promise<{ data: number[] }>((resolve) => {
          finish = resolve
        }),
    )
    const first = store.uninstallApp(1)
    await vi.waitFor(() => expect(mocks.apiPatch).toHaveBeenCalledTimes(1))
    const second = store.uninstallApp(2)
    expect(mocks.apiPatch).toHaveBeenCalledTimes(1)
    mocks.apiPatch.mockResolvedValueOnce({ data: [] })
    finish({ data: [2] })
    await Promise.all([first, second])
    expect(mocks.apiPatch.mock.calls.map(([, change]) => change)).toEqual([
      { remove: [1] },
      { remove: [2] },
    ])
    expect(store.installedApps).toEqual([])

    const obsolete = store.uninstallApp(3)
    const discarded = expect(obsolete).rejects.toThrow('登录状态已变化')
    mocks.auth.token = 'account-two'
    await discarded
    expect(mocks.apiPatch).toHaveBeenCalledTimes(2)
  })

  it('persists a declined restore without overwriting other cloud apps or restoring it after reload', async () => {
    mocks.auth.token = 'account-one'
    mocks.auth.user = { id: 1 }
    declarePermissions({ permissions: ['cloud'] })
    const marketApi = mocks.apiGet.getMockImplementation()!
    let serverIds = [2, 3]
    mocks.apiGet.mockImplementation((path: string) =>
      path === '/api/auth/installed-apps' ? Promise.resolve({ data: serverIds }) : marketApi(path),
    )
    mocks.apiPatch.mockImplementation(async (_path, { remove }) => {
      serverIds = serverIds.filter((id) => !remove.includes(id))
      return { data: serverIds }
    })
    const fetchBundle = vi.fn(() => Promise.resolve(new Response('bundle')))
    vi.stubGlobal('fetch', fetchBundle)

    const store = useMarketStore()
    store.initInstalledApps()
    const sync = store.syncWithServer()
    await vi.waitFor(() => expect(store.pendingPermissionConsent?.appId).toBe(2))

    mocks.apiPatch.mockRejectedValueOnce(new Error('暂时无法同步'))
    await expect(store.declinePermissionInstall()).rejects.toThrow('暂时无法同步')
    expect(store.pendingPermissionConsent?.appId).toBe(2)
    expect(serverIds).toEqual([2, 3])
    expect(fetchBundle).not.toHaveBeenCalled()

    await store.declinePermissionInstall()
    expect(serverIds).toEqual([3])
    expect(mocks.apiPatch.mock.calls.map(([, change]) => change)).toEqual([
      { remove: [2] },
      { remove: [2] },
    ])
    expect(store.pendingPermissionConsent?.appId).toBe(3)
    store.resolvePermissionConsent(true)
    await sync
    expect(serverIds).toEqual([3])
    expect(store.updateCheckError).toBe('')
    expect(fetchBundle).toHaveBeenCalledTimes(1)

    const reloaded = useMarketStore(createPinia())
    reloaded.initInstalledApps()
    await reloaded.syncWithServer()
    expect(reloaded.pendingPermissionConsent).toBeNull()
    expect(reloaded.isInstalled(2)).toBe(false)
    expect(reloaded.isInstalled(3)).toBe(true)
  })

  it('keeps local packages out of the cloud list until an explicit install succeeds', async () => {
    mocks.auth.token = 'account-one'
    mocks.auth.user = { id: 1 }
    mocks.storage.set('market_installed_apps', [installed, { ...installed, id: 2 }])
    mocks.storage.set('market-bundle-2', 'cached bundle')
    declarePermissions({ permissions: ['cloud'] })
    const marketApi = mocks.apiGet.getMockImplementation()!
    mocks.apiGet.mockImplementation((path: string) =>
      path === '/api/auth/installed-apps' ? Promise.resolve({ data: [1] }) : marketApi(path),
    )

    const otherDevice = useMarketStore()
    otherDevice.initInstalledApps()
    expect(otherDevice.installedApps).toEqual([])
    await otherDevice.syncWithServer()
    expect(mocks.apiPatch).not.toHaveBeenCalled()
    expect(otherDevice.installedApps.map((app) => app.id)).toEqual([1])
    expect(otherDevice.pendingPermissionConsent).toBeNull()
    expect(mocks.storage.get('market-bundle-2')).toBe('cached bundle')

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('bundle'))),
    )
    mocks.apiPatch.mockRejectedValueOnce(new Error('暂时无法同步'))
    const failedInstall = otherDevice.installApp(2)
    const rejected = expect(failedInstall).rejects.toThrow('暂时无法同步')
    await vi.waitFor(() => expect(otherDevice.pendingPermissionConsent?.appId).toBe(2))
    otherDevice.resolvePermissionConsent(true)
    await rejected
    expect(otherDevice.isInstalled(2)).toBe(false)

    mocks.apiPatch.mockResolvedValueOnce({ data: [1, 2] })
    const install = otherDevice.installApp(2)
    await vi.waitFor(() => expect(otherDevice.pendingPermissionConsent?.appId).toBe(2))
    otherDevice.resolvePermissionConsent(true)
    await install
    expect(mocks.apiPatch).toHaveBeenLastCalledWith(
      '/api/auth/installed-apps',
      { add: [2] },
      {
        timeoutMs: 10_000,
      },
    )
    expect(otherDevice.isInstalled(2)).toBe(true)
  })

  it('replaces the bundle only after a successful download', async () => {
    const bundle = new TextEncoder().encode('new bundle')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        arrayBuffer: async () => bundle.buffer,
      }),
    )
    const store = useMarketStore()
    store.initInstalledApps()

    await store.checkForUpdates({ force: true })
    expect(store.hasUpdate(1)).toBe(true)

    await store.updateApp(1)

    expect(store.installedApps[0].version).toBe('2.0.0')
    expect(store.installedApps[0].installedAt).toBe(100)
    expect(mocks.storage.get('market-bundle-1')).toBe('new bundle')
    expect(store.hasUpdate(1)).toBe(false)
    expect(store.hasRollback(1)).toBe(true)

    await store.rollbackApp(1)
    expect(store.installedApps[0].version).toBe('1.0.0')
    expect(mocks.storage.get('market-bundle-1')).toBe('old bundle')
  })

  it('keeps the old version and bundle when the download fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }),
    )
    const store = useMarketStore()
    store.initInstalledApps()
    await store.checkForUpdates({ force: true })

    await expect(store.updateApp(1)).rejects.toThrow('应用包下载失败 (404)')

    expect(store.installedApps[0].version).toBe('1.0.0')
    expect(mocks.storage.get('market-bundle-1')).toBe('old bundle')
    expect(store.updateErrors[1]).toContain('404')
  })

  it('keeps the bundle, metadata and rollback point unchanged if durable commit fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('new bundle')))
    const store = useMarketStore()
    store.initInstalledApps()
    mocks.applyPatch.mockRejectedValueOnce(new Error('磁盘空间不足'))
    await expect(store.updateApp(1)).rejects.toThrow('磁盘空间不足')
    expect(store.installedApps[0].version).toBe('1.0.0')
    expect(mocks.storage.get('market-bundle-1')).toBe('old bundle')
    expect(store.hasRollback(1)).toBe(false)
  })

  it('批量更新跳过权限扩大的版本，保留可手动确认的条目和原版本记录', async () => {
    mocks.storage.set('market_installed_apps', [
      installed,
      { ...installed, id: 2 },
      { ...installed, id: 3 },
    ])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('new bundle')))
    const store = useMarketStore()
    store.initInstalledApps()
    store.latestApps = {
      1: latest,
      2: { ...latest, id: 2, permissions: ['cloud'] },
      3: { ...latest, id: 3, allowNetwork: ['new.example.com'] },
    }
    await store.updateAll()
    expect(store.pendingPermissionConsent).toBeNull()
    expect(store.installedApps[0]).toMatchObject({
      version: latest.version,
      previousVersion: installed.version,
    })
    expect(store.availableUpdates.map((item) => item.installed.id)).toEqual([2, 3])
    expect(
      mocks.apiGet.mock.calls.map(([path]) => path).filter((path) => path.endsWith('/download')),
    ).toEqual(['/api/market/apps/1/download'])
    expect(store.updateErrors[2]).toBeFalsy()
    expect(store.updateErrors[3]).toBeFalsy()
  })

  it('asks the user before an update that adds network access and stages nothing until approved', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('expanded bundle')))
    declarePermissions({ allowNetwork: ['new.example.com'] })
    const store = useMarketStore()
    store.initInstalledApps()
    const pending = store.updateApp(1)
    await vi.waitFor(() => expect(store.pendingPermissionConsent).not.toBeNull())
    expect(store.pendingPermissionConsent).toMatchObject({
      appId: 1,
      action: 'update',
      addedNetwork: ['new.example.com'],
      addedCapabilities: [],
    })
    // 弹窗还开着：包不该被下载，更不该落盘
    expect(fetch).not.toHaveBeenCalled()
    expect(mocks.applyPatch).not.toHaveBeenCalled()

    store.resolvePermissionConsent(true)
    await pending
    expect(store.pendingPermissionConsent).toBeNull()
    expect(store.installedApps[0].version).toBe('2.0.0')
  })

  it('keeps the old version and records no error when the user rejects the new permissions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('expanded bundle')))
    declarePermissions({ allowNetwork: ['new.example.com'] })
    const store = useMarketStore()
    store.initInstalledApps()
    const pending = store.updateApp(1)
    await vi.waitFor(() => expect(store.pendingPermissionConsent).not.toBeNull())
    store.resolvePermissionConsent(false)

    await expect(pending).rejects.toBeInstanceOf(PermissionCancelledError)
    expect(store.installedApps[0].version).toBe('1.0.0')
    expect(mocks.storage.get('market-bundle-1')).toBe('old bundle')
    // 取消是用户的主动选择，不是失败：不该留下红色错误条
    expect(store.updateErrors[1]).toBe('')
  })

  it('fails unattended updates that need new permissions instead of granting them silently', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('expanded bundle')))
    declarePermissions({ allowNetwork: ['new.example.com'] })
    const store = useMarketStore()
    store.initInstalledApps()
    await expect(store.updateApp(1, { consent: 'skip' })).rejects.toThrow('需手动确认')
    expect(store.pendingPermissionConsent).toBeNull()
    expect(store.updateErrors[1]).toContain('需手动确认')
    expect(mocks.applyPatch).not.toHaveBeenCalled()
    expect(mocks.storage.get('market-bundle-1')).toBe('old bundle')
  })

  it('asks the user before an update that adds a capability permission', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('expanded bundle')))
    declarePermissions({ allowNetwork: [], permissions: ['cloud'] })
    const store = useMarketStore()
    store.initInstalledApps()
    const pending = store.updateApp(1)
    await vi.waitFor(() => expect(store.pendingPermissionConsent).not.toBeNull())
    expect(store.pendingPermissionConsent).toMatchObject({
      action: 'update',
      addedCapabilities: ['cloud'],
    })
    expect(mocks.applyPatch).not.toHaveBeenCalled()
    store.resolvePermissionConsent(true)
    await pending
    expect(store.installedApps[0].permissions).toEqual(['cloud'])
  })

  it('asks for confirmation on install when the app declares permissions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('bundle')))
    declarePermissions({ allowNetwork: [], permissions: ['cloud', 'ai'] })
    const store = useMarketStore()
    const pending = store.installApp(1)
    await vi.waitFor(() => expect(store.pendingPermissionConsent).not.toBeNull())
    expect(store.pendingPermissionConsent).toMatchObject({
      appId: 1,
      action: 'install',
      capabilities: ['cloud', 'ai'],
    })
    store.resolvePermissionConsent(true)
    await pending
    expect(store.installedApps).toHaveLength(1)
    expect(store.installedApps[0].permissions).toEqual(['cloud', 'ai'])
  })

  it('installs without a dialog when the app declares no permissions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('plain bundle')))
    const store = useMarketStore()
    await store.installApp(1)
    expect(store.pendingPermissionConsent).toBeNull()
    expect(store.installedApps).toHaveLength(1)
    expect(store.installedApps[0].permissions).toEqual([])
  })

  it('serialises concurrent permission requests so none is dropped', async () => {
    // 每次请求都要给一个全新的 Response —— 复用同一个实例会让 body 二次读取报错
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('bundle'))),
    )
    declarePermissions({ permissions: ['cloud'] })
    const store = useMarketStore()
    const first = store.installApp(1)
    const second = store.installApp(2)
    const seen: number[] = []

    await vi.waitFor(() => expect(store.pendingPermissionConsent).not.toBeNull())
    seen.push(store.pendingPermissionConsent!.appId)
    store.resolvePermissionConsent(true)

    await vi.waitFor(() => expect(store.pendingPermissionConsent).not.toBeNull())
    seen.push(store.pendingPermissionConsent!.appId)
    store.resolvePermissionConsent(true)

    await Promise.all([first, second])
    expect(seen.sort()).toEqual([1, 2])
    expect(store.pendingPermissionConsent).toBeNull()
    expect(store.installedApps.map((item) => item.id).sort()).toEqual([1, 2])
  })

  it('does not ask again when an update adds no new permissions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('new bundle')))
    declarePermissions({ allowNetwork: [], permissions: ['cloud'] })
    mocks.storage.set('market_installed_apps', [{ ...installed, permissions: ['cloud'] }])
    const store = useMarketStore()
    store.initInstalledApps()
    await store.updateApp(1)
    expect(store.pendingPermissionConsent).toBeNull()
    expect(store.installedApps[0].version).toBe('2.0.0')
  })

  it('coalesces duplicate installs and keeps uninstall unchanged on storage failure', async () => {
    let resolveFetch!: (value: Response) => void
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const store = useMarketStore()
    const first = store.installApp(1)
    const second = store.installApp(1)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    resolveFetch(new Response('new bundle'))
    await Promise.all([first, second])
    expect(store.installedApps).toHaveLength(1)
    mocks.applyPatch.mockRejectedValueOnce(new Error('持久化失败'))
    await expect(store.uninstallApp(1)).rejects.toThrow('持久化失败')
    expect(store.installedApps).toHaveLength(1)
    expect(mocks.storage.get('market-bundle-1')).toBe('new bundle')
  })
})

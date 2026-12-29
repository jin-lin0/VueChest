import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, getActivePinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  storage: new Map<string, unknown>(),
  patch: vi.fn(),
  local: new Map<string, string>(),
  api: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
  workspace: {
    ownerId: 1 as number | null,
    config: { workspaces: [{ id: 'local', name: 'Local' }] },
    fetchCloudWorkspace: vi.fn(),
    applyCloudWorkspace: vi.fn(),
    restoreLocalConfig: vi.fn(),
    lastSyncedAt: null as number | null,
    pushToServer: vi.fn(),
    commitCloudWorkspace: vi.fn(),
    setCloudSyncEnabled: vi.fn(),
  },
}))

vi.mock('@/config', () => ({
  STORAGE_KEYS: {
    INTERVIEW_FAVORITES: 'interview_favorites',
    API_MANAGER_USER_APIS: 'api-user',
    API_MANAGER_PINNED_IDS: 'api-pinned',
    API_MANAGER_ENVIRONMENTS: 'api-envs',
    API_MANAGER_ACTIVE_ENVIRONMENT: 'api-active-env',
    API_MANAGER_COLLECTIONS: 'api-collections',
    API_MANAGER_ACTIVE_COLLECTION: 'api-active-collection',
    API_MANAGER_SAVED_REQUESTS: 'api-requests',
    MUSIC_VOLUME: 'music-volume',
    MUSIC_SEARCH_HISTORY: 'music-search',
    MUSIC_QUEUE: 'music-queue',
    MUSIC_PLAY_MODE: 'music-mode',
    STOCK_FAVORITES: 'stock-favorites',
    STOCK_ALERTS: 'stock-alerts',
    STOCK_NOTES: 'stock-notes',
    STOCK_POSITIONS: 'stock-positions',
  },
}))

vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) =>
    mocks.storage.has(key) ? mocks.storage.get(key) : (fallback ?? null),
  setStorage: (key: string, value: unknown) => mocks.storage.set(key, value),
  removeStorage: (key: string) => mocks.storage.delete(key),
  applyStoragePatch: mocks.patch,
}))

vi.mock('@/lib/request', () => ({ api: mocks.api }))
vi.mock('../workspace', async () => {
  const { reactive } = await import('vue')
  mocks.workspace = reactive(mocks.workspace)
  return { useWorkspaceStore: () => mocks.workspace }
})

import { useCloudSyncStore } from '../cloudSync'

afterEach(() => {
  disposePinia(getActivePinia()!)
  vi.unstubAllGlobals()
})

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.storage.clear()
  mocks.local.clear()
  vi.clearAllMocks()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => mocks.local.get(key) ?? null,
    setItem: (key: string, value: string) => mocks.local.set(key, value),
    removeItem: (key: string) => mocks.local.delete(key),
  })
  mocks.workspace.ownerId = 1
  mocks.patch.mockReset().mockImplementation(async (data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data)) {
      if (value === null) mocks.storage.delete(key)
      else mocks.storage.set(key, structuredClone(value))
    }
  })
  mocks.workspace.fetchCloudWorkspace.mockResolvedValue(null)
  mocks.workspace.applyCloudWorkspace.mockResolvedValue(undefined)
  mocks.workspace.restoreLocalConfig.mockResolvedValue(undefined)
  mocks.workspace.pushToServer.mockResolvedValue(true)
})

describe('selective cloud sync', () => {
  it('uses conservative defaults and persists category choices', () => {
    const store = useCloudSyncStore()
    expect(store.selection).toEqual(['workspace', 'toolbox', 'interview'])

    store.setCategoryEnabled('api-manager', true)
    expect(store.selection).toContain('api-manager')
    expect(mocks.storage.get('cloud-sync:selection')).toContain('api-manager')
    expect(mocks.workspace.setCloudSyncEnabled).toHaveBeenLastCalledWith(true)
  })

  it('uploads only selected category snapshots while preserving existing cloud categories', async () => {
    mocks.storage.set('cloud-sync:selection', ['toolbox', 'interview'])
    mocks.storage.set('interview_favorites', [1, 3, 3, 0, '4'])
    mocks.local.set('dev-toolbox:presets', '[{"name":"clean"}]')
    mocks.local.set(
      'dev-toolbox:operations',
      '[{"id":"js:trim","name":"trim","code":"return input.trim()"}]',
    )
    mocks.local.set('dev-toolbox:history', '[{"input":"private"}]')
    mocks.local.set('dev-toolbox:input', 'draft')
    const store = useCloudSyncStore()
    store.remote = {
      version: 1,
      selection: ['music'],
      categories: {
        music: { updatedAt: 1, data: { storage: { 'music-mode': 'random' } } },
      },
      updatedAt: 1,
    }
    mocks.api.get.mockResolvedValue({
      data: { config: store.remote, updatedAt: new Date().toISOString() },
    })
    mocks.api.put.mockImplementation(async (_path: string, body: { config: unknown }) => ({
      data: { config: body.config, updatedAt: new Date().toISOString() },
    }))

    await store.uploadSelected()

    const body = mocks.api.put.mock.calls[0][1]
    expect(body.config.selection).toEqual(['toolbox', 'interview'])
    expect(body.config.categories.music).toBeUndefined()
    expect(body.base).toEqual({ toolbox: null, interview: null })
    expect(body.config.categories.toolbox.data.localStorage['dev-toolbox:presets']).toBe(
      '[{"name":"clean"}]',
    )
    expect(body.config.categories.toolbox.data.localStorage['dev-toolbox:operations']).toBe(
      '[{"id":"js:trim","name":"trim","code":"return input.trim()"}]',
    )
    expect(body.config.categories.toolbox.data.localStorage).not.toHaveProperty(
      'dev-toolbox:history',
    )
    expect(body.config.categories.toolbox.data.localStorage).not.toHaveProperty('dev-toolbox:input')
    expect(body.config.categories.interview.data.storage).toEqual({
      interview_favorites: [1, 3],
    })
    expect(mocks.workspace.pushToServer).not.toHaveBeenCalled()
  })

  it('downloads only selected categories and reports missing cloud copies', async () => {
    mocks.storage.set('cloud-sync:selection', ['interview', 'music'])
    const remote = {
      version: 1 as const,
      selection: ['interview', 'music'] as const,
      categories: {
        interview: {
          updatedAt: 2,
          data: {
            storage: { interview_favorites: [4] },
          },
        },
      },
      updatedAt: 2,
    }
    mocks.api.get.mockResolvedValue({
      data: { config: remote, updatedAt: new Date().toISOString() },
    })
    const store = useCloudSyncStore()

    const result = await store.downloadSelected()

    expect(result.applied).toEqual(['interview'])
    expect(result.missing).toEqual(['music'])
    expect(mocks.storage.get('interview_favorites')).toEqual([4])
  })

  it('keeps local favorites when the cloud copy is missing the favorites key', async () => {
    mocks.storage.set('cloud-sync:selection', ['interview'])
    mocks.storage.set('interview_favorites', [5])
    mocks.api.get.mockResolvedValue({
      data: {
        config: {
          version: 1,
          selection: ['interview'],
          categories: {
            interview: {
              updatedAt: 2,
              data: { storage: {} },
            },
          },
          updatedAt: 2,
        },
        updatedAt: '2026-09-07',
      },
    })
    const store = useCloudSyncStore()

    const result = await store.downloadSelected()

    expect(result.missing).toEqual(['interview'])
    expect(mocks.storage.get('interview_favorites')).toEqual([5])
    expect(mocks.patch).not.toHaveBeenCalled()
  })
})

describe('cloud backup and recovery', () => {
  function prepareRemote(ids: string[] = ['interview']) {
    mocks.storage.set('cloud-sync:selection', ids)
    mocks.storage.set('interview_favorites', [11])
    mocks.api.get.mockResolvedValue({
      data: {
        config: {
          version: 1,
          selection: ids,
          updatedAt: 2,
          categories: {
            interview: {
              updatedAt: 2,
              data: { storage: { interview_favorites: [22, 23] } },
            },
          },
        },
        updatedAt: '2026-09-07',
      },
    })
    return useCloudSyncStore()
  }

  it('previews without changing local data, saves a durable backup first, and can undo a restore', async () => {
    const store = prepareRemote()
    const preview = await store.prepareDownload()
    expect(mocks.storage.get('interview_favorites')).toEqual([11])
    expect(preview.entries[0]).toMatchObject({
      id: 'interview',
      available: true,
      localCount: 1,
      remoteCount: 2,
    })
    await store.downloadSelected(preview)
    expect(mocks.patch.mock.calls[0][0]).toHaveProperty('cloud-sync:backup:1')
    expect(mocks.storage.get('interview_favorites')).toEqual([22, 23])
    await store.restoreBackup()
    expect(mocks.storage.get('interview_favorites')).toEqual([11])
    await store.restoreBackup()
    expect(mocks.storage.get('interview_favorites')).toEqual([22, 23])
  })

  it('never overwrites local data if the backup cannot be persisted', async () => {
    const store = prepareRemote()
    const preview = await store.prepareDownload()
    mocks.patch.mockRejectedValueOnce(new Error('磁盘空间不足'))
    await expect(store.downloadSelected(preview)).rejects.toThrow('磁盘空间不足')
    expect(mocks.storage.get('interview_favorites')).toEqual([11])
    expect(store.isSyncing).toBe(false)
  })

  it('uses the reviewed snapshot even if the selection or cloud changes afterwards', async () => {
    const store = prepareRemote()
    const preview = await store.prepareDownload()
    store.setCategoryEnabled('interview', false)
    store.setCategoryEnabled('stock', true)
    store.remote!.categories.interview!.data.storage!['interview_favorites'] = [33]
    const result = await store.downloadSelected(preview)
    expect(result.applied).toEqual(['interview'])
    expect(mocks.storage.get('interview_favorites')).toEqual([22, 23])
    await expect(store.downloadSelected(preview)).rejects.toThrow('重新预览')
  })

  it('distinguishes missing data from write failures and keeps the recovery point', async () => {
    const store = prepareRemote(['interview', 'music'])
    const realPatch = mocks.patch.getMockImplementation()!
    mocks.patch.mockImplementation(async (data: Record<string, unknown>) => {
      if ('interview_favorites' in data) throw new Error('本地写入失败')
      await realPatch(data)
    })
    const result = await store.downloadSelected()
    expect(result.applied).toEqual([])
    expect(result.missing).toEqual(['music'])
    expect(result.failed).toEqual([{ id: 'interview', message: '本地写入失败' }])
    expect(store.localBackup?.categories.interview?.data.storage?.['interview_favorites']).toEqual([
      11,
    ])
  })

  it('rejects a snapshot from an account that has since signed out', async () => {
    const store = prepareRemote()
    const preview = await store.prepareDownload()
    mocks.workspace.ownerId = null
    await expect(store.downloadSelected(preview)).rejects.toThrow('账号已切换')
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('restores workspaces locally without uploading the recovered state', async () => {
    const store = prepareRemote(['workspace'])
    mocks.workspace.fetchCloudWorkspace.mockResolvedValue({
      version: 1,
      workspaces: [{ id: 'cloud', name: 'Cloud' }],
      updatedAt: 2,
    })
    await store.downloadSelected()
    expect(mocks.workspace.applyCloudWorkspace).toHaveBeenCalledOnce()
    await store.restoreBackup()
    expect(mocks.workspace.restoreLocalConfig).toHaveBeenCalledWith(mocks.workspace.config)
    expect(mocks.workspace.pushToServer).not.toHaveBeenCalled()
  })

  it('部分恢复失败时失败项可重试，成功项仍能撤销', async () => {
    const store = prepareRemote(['workspace', 'interview'])
    mocks.workspace.fetchCloudWorkspace.mockResolvedValueOnce({ updatedAt: 3, workspaces: [] })
    await store.downloadSelected()
    mocks.workspace.restoreLocalConfig.mockRejectedValueOnce(new Error('写入失败'))
    const result = await store.restoreBackup()
    expect(result.applied).toEqual(['interview'])
    expect(result.failed).toEqual([{ id: 'workspace', message: '写入失败' }])
    expect(mocks.storage.get('interview_favorites')).toEqual([11])
    expect(mocks.storage.get('cloud-sync:backup:1')).toMatchObject({
      workspace: mocks.workspace.config,
      categories: { interview: { data: { storage: { interview_favorites: [22, 23] } } } },
    })
    await store.restoreBackup()
    expect(mocks.storage.get('interview_favorites')).toEqual([22, 23])
  })

  it('invalidates a reviewed snapshot after switching away and back to its account', async () => {
    const store = prepareRemote()
    const preview = await store.prepareDownload()
    mocks.workspace.ownerId = 2
    mocks.workspace.ownerId = 1
    await expect(store.downloadSelected(preview)).rejects.toThrow('重新预览')
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('does not write an old recovery point under a new account after a restore failure', async () => {
    const store = prepareRemote()
    await store.downloadSelected()
    const original = mocks.patch.getMockImplementation()!
    mocks.patch.mockImplementation(async (patch: Record<string, unknown>) => {
      if ('interview_favorites' in patch) {
        mocks.workspace.ownerId = 2
        throw new Error('Write failed')
      }
      await original(patch)
    })
    await expect(store.restoreBackup()).rejects.toThrow('账号已切换')
    expect(mocks.storage.has('cloud-sync:backup:2')).toBe(false)
    expect(store.localBackup).toBeNull()
  })
})

describe('游戏存档云同步', () => {
  it('只上传游戏存档，删除也只提交选中分类和已读版本', async () => {
    mocks.storage.set('cloud-sync:selection', ['games'])
    mocks.storage.set('games:survivor:best-score', 50000)
    mocks.storage.set('games:rhythm:source', { id: 'pending' })
    const remote = { version: 1, selection: ['games'], updatedAt: 3, categories: {
      games: { updatedAt: 3, data: { storage: {} } },
      music: { updatedAt: 2, data: { storage: {} } },
    } }
    mocks.api.get.mockResolvedValue({ data: { config: remote } })
    mocks.api.put.mockResolvedValue({ data: { config: remote } })
    const store = useCloudSyncStore()
    await store.uploadSelected()
    const upload = mocks.api.put.mock.calls[0][1]
    expect(upload.base).toEqual({ games: 3 })
    expect(Object.keys(upload.config.categories)).toEqual(['games'])
    const values = upload.config.categories.games.data.storage
    expect(values['games:survivor:best-score']).toBe(50000)
    expect(values).not.toHaveProperty('games:rhythm:source')
    await store.deleteSelectedCloudData()
    expect(mocks.api.put.mock.calls[1][1]).toMatchObject({
      base: { games: 3 }, remove: true, config: { selection: ['games'], categories: {} },
    })
    expect(mocks.api.delete).not.toHaveBeenCalled()
  })

  it('从预览下载后能恢复，拒绝格式错误的游戏档案', async () => {
    mocks.storage.set('cloud-sync:selection', ['games'])
    mocks.storage.set('games:survivor:best-score', 42)
    const storage: Record<string, unknown> = { 'games:survivor:best-score': 88 }
    mocks.api.get.mockResolvedValue({ data: { config: {
      version: 1, updatedAt: 3, categories: { games: { updatedAt: 3, data: { storage } } },
    } } })
    const store = useCloudSyncStore()
    const preview = await store.prepareDownload()
    expect(preview.entries[0]).toMatchObject({ id: 'games', localCount: 1, remoteCount: 1 })
    await store.downloadSelected(preview)
    expect(mocks.storage.get('games:survivor:best-score')).toBe(88)
    await store.restoreBackup()
    expect(mocks.storage.get('games:survivor:best-score')).toBe(42)
    const undo = store.localBackup
    storage['games:profile'] = {}
    expect((await store.downloadSelected()).failed).toHaveLength(1)
    expect(mocks.storage.get('games:survivor:best-score')).toBe(42)
    expect(store.localBackup).toEqual(undo)
    await store.restoreBackup()
    expect(mocks.storage.get('games:survivor:best-score')).toBe(88)
  })

  it('坏档和云端未提供的游戏条目不妨碍恢复正常成绩，撤销只改动已恢复的条目', async () => {
    mocks.storage.set('cloud-sync:selection', ['games'])
    const best = 'games:survivor:best-score'
    const scores = 'games:rhythm:scores'
    const sound = 'games:survivor:sound'
    mocks.storage.set(best, 42)
    mocks.storage.set(scores, '损坏')
    mocks.storage.set(sound, true)
    const storage = { [best]: 88, [scores]: [] }
    mocks.api.get.mockResolvedValue({ data: { config: {
      version: 1, updatedAt: 3, categories: { games: { updatedAt: 3, data: { storage } } },
    } } })
    const store = useCloudSyncStore()
    expect((await store.downloadSelected()).applied).toEqual(['games'])
    mocks.storage.set(sound, false)
    expect((await store.restoreBackup()).applied).toEqual(['games'])
    expect(mocks.storage.get(best)).toBe(42)
    expect(mocks.storage.get(scores)).toEqual([])
    expect(mocks.storage.get(sound)).toBe(false)
    const newScores = [{ title: '新成绩', songId: 'test', score: 123 }]
    mocks.storage.set(scores, newScores)
    await store.restoreBackup()
    expect(mocks.storage.get(best)).toBe(88)
    expect(mocks.storage.get(scores)).toEqual(newScores)
    expect(mocks.storage.get(sound)).toBe(false)
  })
})

it('使用用户已查看的云端版本，提交前不静默接受其他设备的修改', async () => {
  mocks.storage.set('cloud-sync:selection', ['interview'])
  mocks.storage.set('interview_favorites', [4])
  const category = { updatedAt: 5, data: { storage: { interview_favorites: [1] } } }
  const config = { version: 1, selection: ['interview'], updatedAt: 5, categories: { interview: category } }
  mocks.api.get.mockResolvedValueOnce({ data: { config } })
  const store = useCloudSyncStore()
  await store.fetchRemote()
  mocks.api.put.mockRejectedValueOnce(new Error('云端数据已更新，请刷新后重试'))
  await expect(store.uploadSelected()).rejects.toThrow('云端数据已更新')
  expect(mocks.api.get).toHaveBeenCalledOnce()
  expect(mocks.api.put.mock.calls[0][1].base).toEqual({ interview: 5 })
  expect(store.isSyncing).toBe(false)
  expect(mocks.storage.get('interview_favorites')).toEqual([4])
})

it('布局和游戏一起提交已查看的版本，整批冲突后不单独上传或删除布局', async () => {
  mocks.storage.set('cloud-sync:selection', ['workspace', 'games'])
  mocks.storage.set('games:survivor:best-score', 101)
  const categories = { games: { updatedAt: 9, data: { storage: {} } } }
  mocks.api.get.mockResolvedValue({ data: { config: {
    version: 1, selection: ['workspace', 'games'], updatedAt: 9, categories,
  } } })
  const snapshot = { updatedAt: 30, workspaces: [{ id: 'one' }] }
  mocks.workspace.commitCloudWorkspace.mockImplementation(async (write) => write(snapshot))
  const store = useCloudSyncStore()
  await store.fetchRemote()
  mocks.api.put.mockRejectedValueOnce(new Error('云端数据已更新'))
  await expect(store.uploadSelected(4)).rejects.toThrow('云端数据已更新')
  expect(mocks.api.put).toHaveBeenCalledOnce()
  expect(mocks.api.put.mock.calls[0]).toMatchObject(['/api/auth/sync', {
    base: { workspace: 4, games: 9 }, workspace: snapshot, remove: false,
    config: { categories: { games: { data: { storage: { 'games:survivor:best-score': 101 } } } } },
  }])
  expect(store.remote?.categories.games?.updatedAt).toBe(9)
  expect(mocks.workspace.pushToServer).not.toHaveBeenCalled()
  mocks.api.put.mockResolvedValueOnce({ data: null, workspaceUpdatedAt: null })
  await store.deleteSelectedCloudData(4)
  expect(mocks.api.put.mock.calls[1][1]).toMatchObject({
    base: { workspace: 4, games: 9 }, remove: true, config: { categories: {} },
  })
  expect(mocks.api.put.mock.calls[1][1].workspace).toBeUndefined()
  expect(mocks.api.delete).not.toHaveBeenCalled()
  expect(store.remote).toBeNull()
  expect(mocks.storage.get('games:survivor:best-score')).toBe(101)
})

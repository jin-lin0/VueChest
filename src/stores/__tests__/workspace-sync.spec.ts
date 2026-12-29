import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  normalizeBackground,
  normalizeAppearance,
  normalizeLayout,
  resolveAppearance,
} from '@/lib/workspace-appearance'
import { createPinia, setActivePinia } from 'pinia'
const mocks = vi.hoisted(() => ({
  storage: new Map<string, unknown>(),
  get: vi.fn(),
  put: vi.fn(),
}))
vi.mock('@/config', () => ({
  APP_MODULES: [{ id: 1 }],
  STORAGE_KEYS: {
    HOME_APP_ORDER: 'order',
    HOME_APP_HIDDEN: 'hidden',
    WORKSPACE_CONFIG_PREFIX: 'workspace-config',
  },
}))
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) => mocks.storage.get(key) ?? fallback,
  setStorage: (key: string, value: unknown) =>
    mocks.storage.set(key, JSON.parse(JSON.stringify(value))),
  removeStorage: (key: string) => mocks.storage.delete(key),
  applyStoragePatch: async (patch: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(patch))
      mocks.storage.set(key, JSON.parse(JSON.stringify(value)))
  },
}))
vi.mock('@/lib/request', () => ({ api: { get: mocks.get, put: mocks.put, delete: vi.fn() } }))
import { useWorkspaceStore } from '../workspace'
beforeEach(() => {
  setActivePinia(createPinia())
  mocks.storage.clear()
  mocks.get.mockReset()
  mocks.put.mockReset().mockResolvedValue({ data: { config: { updatedAt: 20 } } })
})

describe('workspace sync ownership', () => {
  it('preserves workspace names with emoji and internal spaces on reload', () => {
    const store = useWorkspaceStore()
    store.init()
    const workspaceId = store.createWorkspace('🧰 工作区')!
    store.updateWorkspace(workspaceId, '研发  🧪')

    setActivePinia(createPinia())
    const reloaded = useWorkspaceStore()
    reloaded.init()
    expect(reloaded.activeWorkspace.name).toBe('研发  🧪')
    expect(reloaded.activeWorkspace).not.toHaveProperty('icon')
  })

  it('keeps local layouts across store recreation and does not copy another account into a new one', () => {
    const store = useWorkspaceStore()
    store.init()
    store.createWorkspace('Guest')
    store.switchToUser(1)
    store.createWorkspace('Only account one')
    store.switchToUser(2)
    expect(store.config.workspaces.map((item) => item.name)).not.toContain('Only account one')
    setActivePinia(createPinia())
    const reloaded = useWorkspaceStore()
    reloaded.switchToUser(1)
    expect(reloaded.config.workspaces.map((item) => item.name)).toContain('Only account one')
  })

  it('ignores a cloud download completed after logout', async () => {
    let finish!: (value: unknown) => void
    mocks.get.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const store = useWorkspaceStore()
    const pending = store.syncWithServer(1)
    store.switchToGuest()
    finish({
      data: {
        config: {
          version: 1,
          updatedAt: Date.now() + 10_000,
          workspaces: [{ id: 'remote', name: 'Other account cloud', items: [] }],
        },
        updatedAt: new Date().toISOString(),
      },
    })
    await pending
    expect(store.ownerId).toBeNull()
    expect(store.config.workspaces.map((item) => item.id)).not.toContain('remote')
    expect(store.syncState).toBe('local')
    expect(mocks.put).not.toHaveBeenCalled()
  })

  it('serializes cloud writes so the latest layout is persisted last', async () => {
    const store = useWorkspaceStore()
    store.switchToUser(1)
    store.createWorkspace('first')
    let finish!: () => void
    mocks.put.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ data: { config: { updatedAt: 10 } } })
        }),
    )
    const first = store.pushToServer(true)
    await vi.waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1))
    store.updateWorkspace(store.activeWorkspace.id, '🧪  latest')
    const second = store.pushToServer(true)
    expect(mocks.put).toHaveBeenCalledTimes(1)
    finish()
    await Promise.all([first, second])
    expect(mocks.put).toHaveBeenCalledTimes(2)
    expect(mocks.put.mock.calls[0][1].base).toBeNull()
    expect(mocks.put.mock.calls[1][1].base).toBe(10)
    expect(store.config.cloudBase).toBe(20)
    expect(store.config.layoutUpdatedAt).toBe(20)
    expect(mocks.put.mock.calls[1][1].config.workspaces.at(-1).name).toBe('🧪  latest')
    expect(store.syncState).toBe('synced')
  })
})

describe('工作区个性化', () => {
  it('独立外观、默认背景、模板和云同步使用相同的布局', async () => {
    const store = useWorkspaceStore()
    store.switchToUser(7)
    const id = store.activeWorkspace.id
    const background = normalizeBackground({
      preset: 'mint',
      opacity: 72.4,
      blur: 3.24,
      intensity: 69.5,
    })
    expect(background).toMatchObject({ opacity: 72.4, blur: 3.2, intensity: 69.5 })
    const appearance = normalizeAppearance({
      layout: 'list',
      color: 'purple',
      icon: 'book',
      cardDensity: 'compact',
      showAppDescriptions: false,
      showRecent: true,
      background: normalizeBackground({ preset: 'sky', blur: 5.7, opacity: 89.1 }),
    })
    const layout = normalizeLayout({ layout: 'icons', columns: 6, showRecent: true })
    await store.saveAppearance({ background, photo: '', layout })
    await store.saveAppearance({ id, appearance, photo: '' })
    const template = store.exportActiveWorkspace()
    expect(template.appearance).toEqual(appearance)
    store.importWorkspace(template)
    expect(store.activeWorkspace.appearance).toEqual(appearance)
    const second = store.createWorkspace('第二个工作区')
    expect(store.activeWorkspace.appearance.background).toBeUndefined()
    await store.pushToServer(true)
    const cloud = mocks.put.mock.calls.at(-1)?.[1].config
    expect(cloud.background).toEqual(background)
    expect(cloud.preferences).toEqual(layout)
    expect(cloud.workspaces[0].appearance.useGlobalLayout).toBe(false)
    expect(cloud.workspaces[0].appearance).toEqual(appearance)
    setActivePinia(createPinia())
    const restored = useWorkspaceStore()
    restored.switchToUser(7)
    expect(restored.activeWorkspace.id).toBe(second)
    expect(restored.activeWorkspace.appearance.useGlobalLayout).toBe(true)
    expect(
      resolveAppearance(restored.activeWorkspace.appearance, restored.config.preferences),
    ).toMatchObject(layout)
    expect(restored.config.background).toEqual(background)
    restored.updatePreferences({ showWorkspaceBar: false })
    await restored.applyCloudWorkspace({
      ...cloud,
      preferences: { ...layout, columns: 3 },
      background: { ...background, preset: 'lilac' },
    })
    expect(restored.config.preferences).toEqual({ ...layout, columns: 3, showWorkspaceBar: false })
    expect(restored.config.background.preset).toBe('lilac')
    restored.setActiveWorkspace(id)
    expect(restored.activeWorkspace.appearance).toEqual(appearance)
    expect(
      resolveAppearance(restored.activeWorkspace.appearance, restored.config.preferences),
    ).toEqual(appearance)
  })

  it('照片按账号和工作区分开，图片数据不进入布局、模板和云请求，删除或换背景时释放', async () => {
    const store = useWorkspaceStore()
    store.switchToUser(7)
    const id = store.activeWorkspace.id
    const photo = 'data:image/webp;base64,YWJj'
    const other = 'data:image/png;base64,ZGVm'
    const background = normalizeBackground({ preset: 'photo', position: 'top' })
    await store.saveAppearance({ background, photo })
    await store.saveAppearance({
      id,
      appearance: normalizeAppearance({ background }),
      photo: other,
    })
    expect(store.getPhoto()).toBe(photo)
    expect(store.getPhoto(id)).toBe(other)
    expect(JSON.stringify(store.config)).not.toContain('base64')
    expect(store.exportActiveWorkspace().appearance?.background).toBeUndefined()
    await store.pushToServer(true)
    expect(JSON.stringify(mocks.put.mock.calls)).not.toContain('base64')
    store.switchToUser(12)
    expect(store.getPhoto()).toBe('')
    expect(store.getPhoto(id)).toBe('')
    store.switchToUser(7)
    expect(store.getPhoto(id)).toBe(other)
    await store.saveAppearance({ background: normalizeBackground(), photo: '' })
    expect(store.getPhoto()).toBe('')
    store.createWorkspace('第二个工作区')
    store.deleteWorkspace(id)
    expect(store.getPhoto(id)).toBe('')
  })

  it('另一台设备没有本机图片时仍可修改布局，并保留原设备的背景设置', async () => {
    const store = useWorkspaceStore()
    store.switchToUser(7)
    const id = store.activeWorkspace.id
    const background = normalizeBackground({ preset: 'photo', blur: 6 })
    await expect(store.saveAppearance({ background, photo: '' })).rejects.toThrow()
    await store.applyCloudWorkspace({
      version: 1,
      updatedAt: 1,
      preferences: store.config.preferences,
      background,
      workspaces: [{ ...store.activeWorkspace, appearance: normalizeAppearance({ background }) }],
    })
    await store.saveAppearance({
      id,
      appearance: { ...store.activeWorkspace.appearance, icon: 'book', layout: 'list' },
      photo: '',
    })
    expect(store.activeWorkspace.appearance).toMatchObject({
      icon: 'book',
      layout: 'list',
      background,
    })
    expect(store.config.background).toEqual(background)
    expect(store.getPhoto(id)).toBe('')
  })

  it('拒绝非位图的照片地址，非法字段和数值不会直接作为 CSS 使用', async () => {
    const store = useWorkspaceStore()
    store.init()
    await expect(
      store.saveAppearance({
        background: normalizeBackground({ preset: 'photo' }),
        photo: 'https://example.com/track',
      }),
    ).rejects.toThrow()
    expect(store.config.background.preset).toBe('default')
    expect(
      normalizeBackground({ color: 'url(test)', intensity: -4, blur: 80, opacity: 0 }),
    ).toMatchObject({ color: '#8da7ec', intensity: 0, blur: 24, opacity: 65 })
  })
})

describe('工作区云端版本', () => {
  it('撤销下载后刷新仍保留恢复的本机工作区，不覆盖云端', async () => {
    const store = useWorkspaceStore()
    store.switchToUser(1)
    store.createWorkspace('已恢复')
    await store.pushToServer(true)
    const saved = JSON.parse(JSON.stringify(store.config))
    const cloud = { ...saved, updatedAt: 30, workspaces: [{ id: 'remote', name: '云端', items: [] }] }
    await store.applyCloudWorkspace(cloud)
    await store.restoreLocalConfig(saved)
    mocks.get.mockResolvedValue({ data: { config: cloud } })
    setActivePinia(createPinia())
    const reloaded = useWorkspaceStore()
    await reloaded.syncWithServer(1)
    expect(reloaded.activeWorkspace.name).toBe('已恢复')
    expect(reloaded.syncState).toBe('error')
    expect(mocks.put).toHaveBeenCalledOnce()
  })

  it('云端布局写入期间的新编辑不会被稍后完成的下载覆盖', async () => {
    const store = useWorkspaceStore()
    store.switchToUser(1)
    const pending = store.applyCloudWorkspace({
      ...store.config, updatedAt: 15, workspaces: [{ ...store.activeWorkspace, name: '云端' }],
    })
    store.createWorkspace('正在编辑')
    await expect(pending).rejects.toThrow('工作区')
    expect(store.activeWorkspace.name).toBe('正在编辑')
    expect(store.syncState).toBe('error')
    setActivePinia(createPinia())
    const reloaded = useWorkspaceStore()
    reloaded.switchToUser(1)
    expect(reloaded.activeWorkspace.name).toBe('正在编辑')
  })

  it('两端都修改后保留本机编辑，刷新后也不自动覆盖任一端', async () => {
    const first = useWorkspaceStore()
    first.switchToUser(1)
    await first.pushToServer(true)
    first.createWorkspace('本机编辑')
    mocks.put.mockRejectedValueOnce(new Error('版本过期'))
    expect(await first.pushToServer(true)).toBe(false)
    expect(mocks.put.mock.calls[1][1].base).toBe(20)
    mocks.get.mockResolvedValue({ data: { config: {
      updatedAt: 30, workspaces: [{ id: 'remote', name: '其他设备', items: [] }],
    } } })
    setActivePinia(createPinia())
    const reloaded = useWorkspaceStore()
    await reloaded.syncWithServer(1)
    expect(reloaded.syncState).toBe('error')
    expect(reloaded.activeWorkspace.name).toBe('本机编辑')
    expect(reloaded.config.cloudBase).toBe(20)
    expect(mocks.put).toHaveBeenCalledTimes(2)
  })

  it('云端删除后刷新不会重新上传，手动上传使用当前版本', async () => {
    const store = useWorkspaceStore()
    store.switchToUser(1)
    await store.pushToServer(true)
    mocks.get.mockResolvedValue({ data: null })
    await store.syncWithServer(1)
    expect(store.config.cloudBase).toBeNull()
    await store.syncWithServer(1)
    expect(mocks.put).toHaveBeenCalledOnce()
    await store.pushToServer(true)
    expect(mocks.put.mock.calls[1][1].base).toBeNull()
  })

  it('本机没有改动时自动应用新布局，并用下载的版本提交下一次修改', async () => {
    const store = useWorkspaceStore()
    mocks.get.mockResolvedValue({ data: { config: {
      updatedAt: 17, workspaces: [{ id: 'remote', name: '云端', items: [] }],
    } } })
    await store.syncWithServer(2)
    expect(store.activeWorkspace.name).toBe('云端')
    expect(store.config.cloudBase).toBe(17)
    store.createWorkspace('第二个')
    await store.pushToServer()
    expect(mocks.put.mock.calls[0][1].base).toBe(17)
    expect(store.config.cloudBase).toBe(20)
  })
})

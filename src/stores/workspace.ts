import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { APP_MODULES, STORAGE_KEYS } from '@/config'
import { getStorage, setStorage, applyStoragePatch, removeStorage } from '@/lib/storage'
import {
  normalizeAppearance,
  normalizeBackground,
  normalizeLayout,
  type HomeBackground,
  type WorkspaceAppearance,
  type WorkspaceLayout,
} from '@/lib/workspace-appearance'
import { api } from '@/lib/request'

export interface WorkspaceItem {
  appKey: string
}

export interface WorkspaceDefinition {
  id: string
  name: string
  items: WorkspaceItem[]
  appearance: WorkspaceAppearance
}

export interface RecentWorkspaceApp {
  appKey: string
  openedAt: number
}

export interface WorkspacePreferences extends WorkspaceLayout {
  showWorkspaceBar: boolean
}

export interface WorkspaceConfig {
  version: 1
  activeWorkspaceId: string
  workspaces: WorkspaceDefinition[]
  recentApps: RecentWorkspaceApp[]
  knownApps: string[]
  preferences: WorkspacePreferences
  background: HomeBackground
  layoutUpdatedAt: number
  cloudBase?: number | null
}

export interface WorkspaceCloudConfig {
  version: 1
  workspaces: WorkspaceDefinition[]
  background: HomeBackground
  preferences: WorkspaceLayout
  updatedAt: number
}

export interface WorkspaceTemplateData {
  version: 1
  name: string
  description?: string
  appKeys: string[]
  appearance?: WorkspaceAppearance
}

export type WorkspaceSyncState = 'local' | 'syncing' | 'synced' | 'error'

export const MAX_WORKSPACES = 8
export const MAX_WORKSPACE_NAME_LENGTH = 30
const MAX_RECENT_APPS = 12
const APP_KEY_RE = /^(builtin|market):\d+$/
const availableBuiltinAppKeys = () =>
  APP_MODULES.filter((app) => !app.devOnly || import.meta.env.DEV).map((app) => `builtin:${app.id}`)

const defaultHiddenBuiltinKeys = () =>
  APP_MODULES.filter((app) => (!app.devOnly || import.meta.env.DEV) && app.defaultHidden).map(
    (app) => `builtin:${app.id}`,
  )

const defaultBuiltinAppKeys = () =>
  APP_MODULES.filter((app) => (!app.devOnly || import.meta.env.DEV) && !app.defaultHidden).map(
    (app) => `builtin:${app.id}`,
  )

const createId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `workspace-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))

function normalizeWorkspaceName(value: unknown, fallback: string) {
  const name = (typeof value === 'string' && value.trim()) || fallback
  return name.slice(0, MAX_WORKSPACE_NAME_LENGTH).replace(/[\uD800-\uDBFF]$/u, '')
}

function normalizeWorkspaceItems(value: unknown): WorkspaceItem[] {
  if (!Array.isArray(value)) return []

  const seen = new Set<string>()
  const items: WorkspaceItem[] = []
  for (const entry of value) {
    const appKey =
      entry && typeof entry === 'object' && 'appKey' in entry
        ? String((entry as { appKey?: unknown }).appKey || '')
        : ''
    if (!APP_KEY_RE.test(appKey) || seen.has(appKey)) continue

    seen.add(appKey)
    items.push({ appKey })
    if (items.length >= 100) break
  }
  return items
}

function createInitialConfig(): WorkspaceConfig {
  const keys = defaultBuiltinAppKeys()
  const availableKeys = availableBuiltinAppKeys()
  const oldOrder = getStorage<number[]>(STORAGE_KEYS.HOME_APP_ORDER, []) || []
  const oldHidden = new Set(getStorage<number[]>(STORAGE_KEYS.HOME_APP_HIDDEN, []) || [])
  const orderedKeys = oldOrder
    .filter((id) => !oldHidden.has(id) && keys.includes(`builtin:${id}`))
    .map((id) => `builtin:${id}`)
  const seen = new Set(orderedKeys)

  keys.forEach((key) => {
    const id = Number(key.split(':')[1])
    if (!seen.has(key) && !oldHidden.has(id)) orderedKeys.push(key)
  })

  const id = createId()
  return {
    version: 1,
    activeWorkspaceId: id,
    workspaces: [
      {
        id,
        name: '我的工作台',
        appearance: normalizeAppearance(),
        items: orderedKeys.map((appKey) => ({ appKey })),
      },
    ],
    recentApps: [],
    knownApps: availableKeys,
    preferences: {
      showWorkspaceBar: true,
      ...normalizeLayout(),
    },
    background: normalizeBackground(),
    layoutUpdatedAt: 0,
  }
}

function normalizeConfig(value: unknown): WorkspaceConfig {
  const fallback = createInitialConfig()
  if (!value || typeof value !== 'object') return fallback

  const raw = value as Partial<WorkspaceConfig>
  const defaults = normalizeLayout(raw.preferences)
  const workspaces = Array.isArray(raw.workspaces)
    ? raw.workspaces
        .slice(0, MAX_WORKSPACES)
        .filter((item): item is WorkspaceDefinition => !!item && typeof item === 'object')
        .map((item) => ({
          id: typeof item.id === 'string' && item.id ? item.id.slice(0, 64) : createId(),
          name: normalizeWorkspaceName(item.name, '未命名工作区'),
          items: normalizeWorkspaceItems(item.items),
          appearance: normalizeAppearance(item.appearance, defaults),
        }))
    : []

  if (workspaces.length === 0) return fallback

  const activeWorkspaceId = workspaces.some((item) => item.id === raw.activeWorkspaceId)
    ? raw.activeWorkspaceId!
    : workspaces[0].id

  return {
    version: 1,
    activeWorkspaceId,
    workspaces,
    recentApps: Array.isArray(raw.recentApps)
      ? raw.recentApps
          .filter((item) => item && APP_KEY_RE.test(item.appKey))
          .slice(0, MAX_RECENT_APPS)
          .map((item) => ({
            appKey: item.appKey,
            openedAt: Number.isFinite(item.openedAt) ? item.openedAt : Date.now(),
          }))
      : [],
    knownApps: Array.isArray(raw.knownApps)
      ? [
          ...new Set([
            ...raw.knownApps.filter((key) => typeof key === 'string' && APP_KEY_RE.test(key)),
            ...defaultHiddenBuiltinKeys(),
          ]),
        ]
      : availableBuiltinAppKeys(),
    preferences: {
      showWorkspaceBar: raw.preferences?.showWorkspaceBar !== false,
      ...defaults,
    },
    background: normalizeBackground(raw.background),
    layoutUpdatedAt: Number.isFinite(raw.layoutUpdatedAt) ? Number(raw.layoutUpdatedAt) : 0,
    cloudBase: raw.cloudBase === null || Number.isFinite(raw.cloudBase) ? raw.cloudBase : undefined,
  }
}

function normalizeCloudConfig(value: unknown): WorkspaceCloudConfig {
  const normalized = normalizeConfig(value)
  const raw = value as Partial<WorkspaceCloudConfig> | null
  return {
    version: 1,
    workspaces: normalized.workspaces,
    background: normalized.background,
    preferences: normalizeLayout(normalized.preferences),
    updatedAt: Number.isFinite(raw?.updatedAt) ? Number(raw?.updatedAt) : 0,
  }
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const config = ref<WorkspaceConfig>(createInitialConfig())
  const ownerId = ref<number | null>(null)
  const initialized = ref(false)
  const syncState = ref<WorkspaceSyncState>('local')
  const lastSyncedAt = ref<number | null>(null)
  const cloudSyncEnabled = ref(true)
  let syncTimer: ReturnType<typeof setTimeout> | null = null
  let contextRevision = 0
  let layoutRevision = 0
  let pushQueue = Promise.resolve()

  function invalidateSync() {
    contextRevision++
    if (syncTimer) clearTimeout(syncTimer)
    syncTimer = null
  }

  const storageKey = (userId: number | null) =>
    `${STORAGE_KEYS.WORKSPACE_CONFIG_PREFIX}:${userId === null ? 'guest' : userId}`

  const activeWorkspace = computed(
    () =>
      config.value.workspaces.find((item) => item.id === config.value.activeWorkspaceId) ||
      config.value.workspaces[0],
  )

  function init() {
    if (initialized.value) return
    const saved = getStorage<WorkspaceConfig>(storageKey(null))
    config.value = normalizeConfig(saved)
    initialized.value = true
  }

  function saveLocal() {
    setStorage(storageKey(ownerId.value), clone(config.value))
    syncState.value = ownerId.value === null ? 'local' : syncState.value
  }

  function saveLayout() {
    layoutRevision++
    config.value.layoutUpdatedAt = Math.max(Date.now(), config.value.layoutUpdatedAt + 1)
    saveLocal()
    scheduleCloudSync()
  }

  function getCloudConfig(): WorkspaceCloudConfig {
    return {
      version: 1,
      workspaces: clone(config.value.workspaces),
      background: clone(config.value.background),
      preferences: normalizeLayout(config.value.preferences),
      updatedAt: config.value.layoutUpdatedAt,
    }
  }

  function scheduleCloudSync() {
    if (ownerId.value === null || !cloudSyncEnabled.value) return
    if (syncTimer) clearTimeout(syncTimer)
    syncTimer = setTimeout(() => void pushToServer(), 800)
  }

  // 手动整批同步与自动布局保存共用队列。排队期间的本机修改仍保留为待同步状态。
  function commitCloudWorkspace(
    write: (snapshot: WorkspaceCloudConfig) => Promise<number | null>,
  ) {
    const owner = ownerId.value
    const revision = contextRevision
    const snapshot = getCloudConfig()
    const layout = layoutRevision
    const current = () => owner !== null && ownerId.value === owner && contextRevision === revision
    if (syncTimer) clearTimeout(syncTimer)
    syncTimer = null
    const operation = pushQueue.then(async () => {
      if (!current()) throw new Error('工作区或账号已变化，请重新操作')
      syncState.value = 'syncing'
      try {
        const version = await write(snapshot)
        if (!current()) throw new Error('工作区或账号已变化，请重新操作')
        if (version !== null && !Number.isFinite(version)) throw new Error('云端版本无效')
        config.value.cloudBase = version
        const unchanged = layoutRevision === layout
        if (version !== null) {
          config.value.layoutUpdatedAt = unchanged
            ? version
            : Math.max(config.value.layoutUpdatedAt, version + 1)
        }
        saveLocal()
        lastSyncedAt.value = version
        syncState.value = unchanged && version !== null ? 'synced' : 'local'
      } catch (error) {
        if (current()) syncState.value = 'error'
        throw error
      }
    })
    pushQueue = operation.catch(() => {})
    return operation
  }

  async function pushToServer(force = false) {
    if (ownerId.value === null || (!cloudSyncEnabled.value && !force)) return false
    try {
      await commitCloudWorkspace(async (snapshot) => {
        const { data } = await api.put<{ data: { config: WorkspaceCloudConfig } }>(
          '/api/auth/workspace',
          { config: snapshot, base: config.value.cloudBase ?? null },
        )
        return data.config.updatedAt
      })
      return true
    } catch {
      return false
    }
  }

  function bindUserConfig(userId: number) {
    init()
    if (ownerId.value === userId) return
    invalidateSync()
    const saved = getStorage<WorkspaceConfig>(storageKey(userId))
    config.value = normalizeConfig(
      saved ||
        (ownerId.value === null ? config.value : getStorage<WorkspaceConfig>(storageKey(null))),
    )
    ownerId.value = userId
    setStorage(storageKey(userId), clone(config.value))
  }

  async function syncWithServer(userId: number) {
    bindUserConfig(userId)
    cloudSyncEnabled.value = true
    const revision = ++contextRevision
    const layoutAtStart = config.value.layoutUpdatedAt
    const current = () => ownerId.value === userId && revision === contextRevision

    syncState.value = 'syncing'
    try {
      const remote = await fetchCloudWorkspace()
      if (!current()) return
      const base = config.value.cloudBase
      const edited = config.value.layoutUpdatedAt !== layoutAtStart
      const localChanged = base !== undefined && base !== config.value.layoutUpdatedAt

      // 上次同步后两端均有修改时，保留双方，等待用户在同步页选择上传或下载。
      if ((edited || localChanged) && (base ?? null) !== (remote?.updatedAt ?? null)) {
        syncState.value = 'error'
        return
      }
      if (!remote && !edited && (base === null || base === layoutAtStart)) {
        // 已删除的云端副本不能因刷新页面自动复活。
        config.value.cloudBase = null
        saveLocal()
        lastSyncedAt.value = null
        syncState.value = 'local'
        return
      }
      if (!remote || edited || localChanged) {
        await pushToServer()
        return
      }
      if (base === undefined && layoutAtStart > remote.updatedAt) {
        syncState.value = 'error'
        return
      }
      if (remote.updatedAt !== layoutAtStart) {
        await applyCloudWorkspace(remote)
        return
      }
      config.value.cloudBase = remote.updatedAt
      saveLocal()
      lastSyncedAt.value = remote.updatedAt
      syncState.value = 'synced'
    } catch {
      if (current()) syncState.value = 'error'
    }
  }

  function switchToUser(userId: number) {
    bindUserConfig(userId)
    invalidateSync()
    cloudSyncEnabled.value = false
    syncState.value = 'local'
    lastSyncedAt.value = null
  }

  function setCloudSyncEnabled(enabled: boolean) {
    if (cloudSyncEnabled.value !== enabled) invalidateSync()
    cloudSyncEnabled.value = enabled
    if (!enabled) syncState.value = 'local'
  }

  async function fetchCloudWorkspace(): Promise<WorkspaceCloudConfig | null> {
    if (ownerId.value === null) return null
    const owner = ownerId.value
    const revision = contextRevision
    const { data } = await api.get<{
      data: { config: WorkspaceCloudConfig; updatedAt: string } | null
    }>('/api/auth/workspace')
    if (ownerId.value !== owner || contextRevision !== revision)
      throw new Error('工作区或账号已变化，请重新操作')
    return data?.config ? normalizeCloudConfig(data.config) : null
  }

  async function applyCloudWorkspace(remote: WorkspaceCloudConfig) {
    const next = clone(config.value)
    const cloud = normalizeCloudConfig(remote)
    next.workspaces = cloud.workspaces
    next.background = cloud.background
    Object.assign(next.preferences, cloud.preferences)
    next.layoutUpdatedAt = cloud.updatedAt
    next.cloudBase = cloud.updatedAt
    if (!next.workspaces.some((item) => item.id === next.activeWorkspaceId)) {
      next.activeWorkspaceId = next.workspaces[0].id
    }
    await replaceLocalConfig(next)
    lastSyncedAt.value = cloud.updatedAt
    syncState.value = 'synced'
  }

  function restoreLocalConfig(snapshot: WorkspaceConfig) {
    // 本机恢复的布局未与当前云端对账，不能沿用备份中的同步版本。
    return replaceLocalConfig({ ...snapshot, cloudBase: null })
  }

  async function replaceLocalConfig(snapshot: WorkspaceConfig) {
    const owner = ownerId.value
    invalidateSync()
    const revision = contextRevision
    const layout = layoutRevision
    const next = normalizeConfig(clone(snapshot))
    try {
      await applyStoragePatch({ [storageKey(owner)]: next })
    } catch (error) {
      if (ownerId.value === owner && revision === contextRevision) syncState.value = 'error'
      throw error
    }
    if (ownerId.value !== owner || revision !== contextRevision)
      throw new Error('工作区或账号已变化，请重新操作')
    if (layout !== layoutRevision) {
      saveLocal()
      syncState.value = 'error'
      throw new Error('工作区已编辑，请重新操作')
    }
    config.value = next
    syncState.value = 'local'
    lastSyncedAt.value = null
  }

  function switchToGuest() {
    init()
    if (ownerId.value === null) return
    invalidateSync()
    ownerId.value = null
    cloudSyncEnabled.value = true
    config.value = normalizeConfig(getStorage<WorkspaceConfig>(storageKey(null)))
    syncState.value = 'local'
    lastSyncedAt.value = null
  }

  // 照片单独存放，切换工作区、记录最近使用及云同步都不需要复制图片。
  const photoKey = (id?: string) =>
    storageKey(ownerId.value) + (id ? ':space:' + id : ':home') + ':wallpaper'
  function validPhoto(data: unknown): data is string {
    return (
      typeof data === 'string' &&
      data.length <= 3 * 1024 * 1024 &&
      /^data:image\/(webp|jpeg|png);base64,[a-z0-9+/=]+$/i.test(data)
    )
  }
  function getPhoto(id?: string) {
    const data = getStorage<string>(photoKey(id))
    return validPhoto(data) ? data : ''
  }

  async function saveAppearance(
    change:
      | { id: string; appearance: WorkspaceAppearance; photo: string }
      | { background: HomeBackground; photo: string; layout?: WorkspaceLayout },
  ) {
    const owner = ownerId.value
    const current = config.value
    const id = 'id' in change ? change.id : undefined
    const space = id ? current.workspaces.find((item) => item.id === id) : undefined
    if ('id' in change && !space) throw new Error('工作区不存在')
    const appearance = 'appearance' in change ? normalizeAppearance(change.appearance) : undefined
    const background =
      'background' in change ? normalizeBackground(change.background) : appearance?.background
    const key = photoKey(id)
    const previous = getStorage<string>(key) ?? null
    const next = background?.preset === 'photo' ? change.photo || null : null
    // 其他设备只会同步样式，缺少本机照片时仍允许修改原有的工作区。
    const existing = space ? space.appearance.background : current.background
    const missingLocalPhoto = !previous && !next && existing?.preset === 'photo'
    if (background?.preset === 'photo' && !missingLocalPhoto && !validPhoto(next))
      throw new Error('请选择本机图片')
    if (previous !== next) {
      await applyStoragePatch({ [key]: next })
      if (
        owner !== ownerId.value ||
        current !== config.value ||
        (space && !current.workspaces.includes(space))
      ) {
        await applyStoragePatch({ [key]: previous })
        throw new Error('工作区已切换，请重试')
      }
    }
    if (space && appearance) space.appearance = appearance
    else if (background) {
      current.background = background
      if ('layout' in change && change.layout)
        Object.assign(current.preferences, normalizeLayout(change.layout))
    }
    saveLayout()
  }

  function setActiveWorkspace(id: string) {
    if (!config.value.workspaces.some((item) => item.id === id)) return
    config.value.activeWorkspaceId = id
    saveLocal()
  }

  function setWorkspaceOrder(workspaces: WorkspaceDefinition[]) {
    const currentIds = new Set(config.value.workspaces.map((item) => item.id))
    if (
      workspaces.length !== config.value.workspaces.length ||
      new Set(workspaces.map((item) => item.id)).size !== workspaces.length ||
      workspaces.some((item) => !currentIds.has(item.id))
    ) {
      return
    }
    config.value.workspaces = workspaces
    saveLayout()
  }

  function updatePreferences(preferences: Partial<WorkspacePreferences>) {
    config.value.preferences = {
      ...config.value.preferences,
      ...preferences,
    }
    if (Object.keys(preferences).some((key) => key !== 'showWorkspaceBar')) saveLayout()
    else saveLocal()
  }

  function createWorkspace(name: string) {
    if (config.value.workspaces.length >= MAX_WORKSPACES) return null
    const workspace: WorkspaceDefinition = {
      id: createId(),
      name: normalizeWorkspaceName(name, `工作区 ${config.value.workspaces.length + 1}`),
      items: [],
      appearance: normalizeAppearance(),
    }
    config.value.workspaces.push(workspace)
    config.value.activeWorkspaceId = workspace.id
    saveLayout()
    return workspace.id
  }

  function exportActiveWorkspace(): WorkspaceTemplateData {
    const appearance = normalizeAppearance(activeWorkspace.value.appearance)
    if (appearance.background?.preset === 'photo') delete appearance.background
    return {
      appearance,
      version: 1,
      name: activeWorkspace.value.name,
      appKeys: activeWorkspace.value.items.map((item) => item.appKey),
    }
  }

  function importWorkspace(template: WorkspaceTemplateData) {
    if (config.value.workspaces.length >= MAX_WORKSPACES) {
      throw new Error(`最多创建 ${MAX_WORKSPACES} 个工作区`)
    }
    const appKeys = [
      ...new Set((template.appKeys || []).filter((key) => APP_KEY_RE.test(key))),
    ].slice(0, 100)
    const workspace: WorkspaceDefinition = {
      id: createId(),
      name: normalizeWorkspaceName(template.name, '导入的工作区'),
      appearance: normalizeAppearance(template.appearance),
      items: appKeys.map((appKey) => ({ appKey })),
    }
    config.value.workspaces.push(workspace)
    config.value.activeWorkspaceId = workspace.id
    config.value.knownApps = [...new Set([...config.value.knownApps, ...appKeys])]
    saveLayout()
    return workspace.id
  }

  function updateWorkspace(id: string, name: string) {
    const workspace = config.value.workspaces.find((item) => item.id === id)
    if (!workspace) return
    workspace.name = normalizeWorkspaceName(name, workspace.name)
    saveLayout()
  }

  function deleteWorkspace(id: string) {
    if (config.value.workspaces.length <= 1) return false
    const index = config.value.workspaces.findIndex((item) => item.id === id)
    if (index < 0) return false
    if (getStorage(photoKey(id))) removeStorage(photoKey(id))
    config.value.workspaces.splice(index, 1)
    if (config.value.activeWorkspaceId === id) {
      config.value.activeWorkspaceId = config.value.workspaces[Math.max(0, index - 1)].id
    }
    saveLayout()
    return true
  }

  function setActiveItems(items: WorkspaceItem[]) {
    if (!activeWorkspace.value) return
    activeWorkspace.value.items = normalizeWorkspaceItems(items)
    saveLayout()
  }

  function hasApp(appKey: string) {
    return !!activeWorkspace.value?.items.some((item) => item.appKey === appKey)
  }

  function setWorkspaceApp(id: string, appKey: string, enabled: boolean) {
    const space = config.value.workspaces.find((item) => item.id === id)
    if (!space || !APP_KEY_RE.test(appKey)) return
    const index = space.items.findIndex((item) => item.appKey === appKey)
    if (enabled === (index >= 0)) return
    if (enabled) space.items.push({ appKey })
    else space.items.splice(index, 1)
    if (!config.value.knownApps.includes(appKey)) config.value.knownApps.push(appKey)
    saveLayout()
  }

  function toggleApp(appKey: string, enabled = !hasApp(appKey)) {
    setWorkspaceApp(config.value.activeWorkspaceId, appKey, enabled)
  }

  function recordRecent(appKey: string) {
    if (!APP_KEY_RE.test(appKey)) return
    config.value.recentApps = [
      { appKey, openedAt: Date.now() },
      ...config.value.recentApps.filter((item) => item.appKey !== appKey),
    ].slice(0, MAX_RECENT_APPS)
    saveLocal()
  }

  function reconcileAvailableApps(appKeys: string[]) {
    const validKeys = [...new Set(appKeys.filter((key) => APP_KEY_RE.test(key)))]
    const known = new Set(config.value.knownApps)
    const additions = validKeys.filter((key) => !known.has(key))
    if (additions.length === 0) return

    const placedApps = new Set(
      config.value.workspaces.flatMap((workspace) => workspace.items.map((item) => item.appKey)),
    )
    let layoutChanged = false
    additions.forEach((appKey) => {
      if (!placedApps.has(appKey) && activeWorkspace.value) {
        activeWorkspace.value.items.push({ appKey })
        placedApps.add(appKey)
        layoutChanged = true
      }
      known.add(appKey)
    })
    config.value.knownApps = [...known]
    if (layoutChanged) saveLayout()
    else saveLocal()
  }

  return {
    config,
    ownerId,
    initialized,
    syncState,
    lastSyncedAt,
    cloudSyncEnabled,
    activeWorkspace,
    init,
    syncWithServer,
    switchToUser,
    setCloudSyncEnabled,
    fetchCloudWorkspace,
    applyCloudWorkspace,
    restoreLocalConfig,
    commitCloudWorkspace,
    pushToServer,
    switchToGuest,
    getPhoto,
    saveAppearance,
    setActiveWorkspace,
    setWorkspaceOrder,
    updatePreferences,
    createWorkspace,
    exportActiveWorkspace,
    importWorkspace,
    updateWorkspace,
    deleteWorkspace,
    setActiveItems,
    hasApp,
    toggleApp,
    setWorkspaceApp,
    recordRecent,
    reconcileAvailableApps,
  }
})

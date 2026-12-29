import { TOOLBOX_LOCAL_STORAGE_KEYS } from '@/apps/dev-toolbox/storage'
import { gameSaveKeys, validGameEntry, validGameData } from '@/apps/game-center/saveData'
import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { STORAGE_KEYS } from '@/config'
import { readInterviewFavoriteIds } from '@/apps/interview/utils'
import { api } from '@/lib/request'
import { getStorage, setStorage, applyStoragePatch } from '@/lib/storage'
import { useWorkspaceStore, type WorkspaceCloudConfig, type WorkspaceConfig } from './workspace'

export type CloudSyncCategoryId =
  | 'workspace'
  | 'toolbox'
  | 'interview'
  | 'api-manager'
  | 'music'
  | 'stock'
  | 'games'

export interface CloudSyncCategoryDefinition {
  id: CloudSyncCategoryId
  title: string
  description: string
  sensitive?: boolean
}

interface CloudCategoryPayload {
  updatedAt: number
  data: {
    storage?: Record<string, unknown>
    localStorage?: Record<string, string | null>
  }
}

export interface SelectiveCloudSyncConfig {
  version: 1
  selection: CloudSyncCategoryId[]
  categories: Partial<Record<Exclude<CloudSyncCategoryId, 'workspace'>, CloudCategoryPayload>>
  updatedAt: number
}

export const CLOUD_SYNC_CATEGORIES: CloudSyncCategoryDefinition[] = [
  {
    id: 'workspace',
    title: '工作区布局',
    description: '工作区、应用顺序与外观（不含本机图片）',
  },
  {
    id: 'toolbox',
    title: '开发工具箱',
    description: '置顶工具、文本转换预设、自定义操作',
  },
  {
    id: 'interview',
    title: '面试题库收藏',
    description: '收藏的题目',
  },
  {
    id: 'api-manager',
    title: 'API 工作台',
    description: '集合、保存的请求、自定义 API 和环境变量',
    sensitive: true,
  },
  {
    id: 'music',
    title: '音乐播放设置',
    description: '播放队列、音量、播放模式、搜索记录',
  },
  { id: 'games', title: '游戏存档', description: '进度、成绩、成就与游戏设置' },
  {
    id: 'stock',
    title: '股票本地数据',
    description: '自选、提醒、研究笔记和本地持仓',
    sensitive: true,
  },
]

const SELECTION_KEY = 'cloud-sync:selection'
const DEFAULT_SELECTION: CloudSyncCategoryId[] = ['workspace', 'toolbox', 'interview']

const STORAGE_CATEGORY_KEYS: Record<
  Exclude<CloudSyncCategoryId, 'workspace' | 'toolbox'>,
  string[]
> = {
  games: gameSaveKeys,
  interview: [STORAGE_KEYS.INTERVIEW_FAVORITES],
  'api-manager': [
    STORAGE_KEYS.API_MANAGER_USER_APIS,
    STORAGE_KEYS.API_MANAGER_PINNED_IDS,
    STORAGE_KEYS.API_MANAGER_ENVIRONMENTS,
    STORAGE_KEYS.API_MANAGER_ACTIVE_ENVIRONMENT,
    STORAGE_KEYS.API_MANAGER_COLLECTIONS,
    STORAGE_KEYS.API_MANAGER_ACTIVE_COLLECTION,
    STORAGE_KEYS.API_MANAGER_SAVED_REQUESTS,
  ],
  music: [
    STORAGE_KEYS.MUSIC_VOLUME,
    STORAGE_KEYS.MUSIC_SEARCH_HISTORY,
    STORAGE_KEYS.MUSIC_QUEUE,
    STORAGE_KEYS.MUSIC_PLAY_MODE,
  ],
  stock: [
    STORAGE_KEYS.STOCK_FAVORITES,
    STORAGE_KEYS.STOCK_ALERTS,
    STORAGE_KEYS.STOCK_NOTES,
    STORAGE_KEYS.STOCK_SNAPSHOTS,
    STORAGE_KEYS.STOCK_POSITIONS,
  ],
}

const isCategoryId = (value: unknown): value is CloudSyncCategoryId =>
  CLOUD_SYNC_CATEGORIES.some((category) => category.id === value)

function normalizeSelection(value: unknown): CloudSyncCategoryId[] {
  if (!Array.isArray(value)) return [...DEFAULT_SELECTION]
  return [...new Set(value.filter(isCategoryId))]
}

function normalizeSyncedValue(key: string, value: unknown) {
  if (key === STORAGE_KEYS.INTERVIEW_FAVORITES && value !== null) {
    return readInterviewFavoriteIds(value) ?? undefined
  }
  return value
}

function collectCategoryData(id: Exclude<CloudSyncCategoryId, 'workspace'>): CloudCategoryPayload {
  if (id === 'toolbox') {
    return {
      updatedAt: Date.now(),
      data: {
        localStorage: Object.fromEntries(
          TOOLBOX_LOCAL_STORAGE_KEYS.map((key) => [key, localStorage.getItem(key)]),
        ),
      },
    }
  }

  return {
    updatedAt: Date.now(),
    data: {
      storage: Object.fromEntries(
        STORAGE_CATEGORY_KEYS[id].map((key) => [
          key,
          normalizeSyncedValue(key, getStorage(key)) ?? null,
        ]),
      ),
    },
  }
}

async function applyCategoryData(
  id: Exclude<CloudSyncCategoryId, 'workspace'>,
  payload: CloudCategoryPayload,
) {
  if (!payload?.data || typeof payload.data !== 'object') throw new Error('云端数据格式无效')
  if (id === 'toolbox') {
    const values = payload.data.localStorage
    if (!values || typeof values !== 'object' || Array.isArray(values))
      throw new Error('工具箱数据格式无效')
    const before = collectCategoryData('toolbox').data.localStorage!
    try {
      for (const key of TOOLBOX_LOCAL_STORAGE_KEYS) {
        if (!(key in values)) continue
        const value = values[key]
        if (value !== null && typeof value !== 'string') throw new Error('工具箱数据格式无效')
        if (value === null) localStorage.removeItem(key)
        else localStorage.setItem(key, value)
      }
    } catch (error) {
      // localStorage 没有事务，写入失败时尽量恢复该类别原有数据。
      for (const [key, value] of Object.entries(before)) {
        try {
          if (value === null) localStorage.removeItem(key)
          else localStorage.setItem(key, value)
        } catch {}
      }
      throw error
    }
    return
  }
  const values = payload.data.storage
  if (!values || typeof values !== 'object' || Array.isArray(values))
    throw new Error('云端数据格式无效')
  if (id === 'games' && !validGameData(values)) throw new Error('游戏存档格式不正确')
  const allowed = new Set(STORAGE_CATEGORY_KEYS[id])
  await applyStoragePatch(
    Object.fromEntries(
      Object.entries(values)
        .filter(([key]) => allowed.has(key))
        .map(([key, value]) => [key, normalizeSyncedValue(key, value)])
        .filter(([, value]) => value !== undefined),
    ),
  )
}

export interface CloudSyncBackup {
  version: 1
  createdAt: number
  ownerId: number | null
  selection: CloudSyncCategoryId[]
  workspace?: WorkspaceConfig
  categories: SelectiveCloudSyncConfig['categories']
}

export interface CloudSyncDownloadPreview {
  ownerId: number | null
  selection: CloudSyncCategoryId[]
  workspace: WorkspaceCloudConfig | null
  categories: SelectiveCloudSyncConfig['categories']
  entries: Array<{
    id: CloudSyncCategoryId
    title: string
    available: boolean
    localCount: number
    remoteCount: number
  }>
}

const cloneSnapshot = <T>(value: T): T => JSON.parse(JSON.stringify(value))
function hasCategoryData(
  id: Exclude<CloudSyncCategoryId, 'workspace'>,
  payload?: CloudCategoryPayload,
) {
  if (id === 'interview') {
    const key = STORAGE_KEYS.INTERVIEW_FAVORITES
    return normalizeSyncedValue(key, payload?.data?.storage?.[key]) !== undefined
  }
  return Boolean(payload)
}

function categoryCount(
  id: Exclude<CloudSyncCategoryId, 'workspace'>,
  payload?: CloudCategoryPayload,
) {
  if (id === 'interview') {
    return (
      readInterviewFavoriteIds(payload?.data?.storage?.[STORAGE_KEYS.INTERVIEW_FAVORITES])
        ?.length ?? 0
    )
  }
  return Object.values(payload?.data?.storage || payload?.data?.localStorage || {}).filter(
    (value) => value !== null,
  ).length
}

export const useCloudSyncStore = defineStore('cloud-sync', () => {
  const workspace = useWorkspaceStore()
  const selection = ref<CloudSyncCategoryId[]>(
    normalizeSelection(getStorage<CloudSyncCategoryId[]>(SELECTION_KEY, DEFAULT_SELECTION)),
  )
  const remote = ref<SelectiveCloudSyncConfig | null>(null)
  const remoteUpdatedAt = ref<number | null>(null)
  const isLoading = ref(false)
  const isSyncing = ref(false)
  let remoteRevision = 0
  let remoteLoaded = false
  let activePreview: CloudSyncDownloadPreview | null = null
  const backupKey = (owner = workspace.ownerId) => `cloud-sync:backup:${owner ?? 'guest'}`
  const localBackup = ref<CloudSyncBackup | null>(getStorage(backupKey()))
  watch(
    () => workspace.ownerId,
    () => {
      remoteRevision++
      remoteLoaded = false
      activePreview = null
      remote.value = null
      remoteUpdatedAt.value = null
      isLoading.value = false
      localBackup.value = getStorage(backupKey())
    },
    { flush: 'sync' },
  )
  const assertOwner = (owner: number | null) => {
    if (workspace.ownerId !== owner) throw new Error('账号已切换，请重新操作')
  }
  const checkIdle = () => {
    if (isSyncing.value) throw new Error('已有同步操作正在进行，请稍后重试')
  }
  async function saveBackup(ids: CloudSyncCategoryId[], incoming: CloudSyncBackup['categories']) {
    const snapshot: CloudSyncBackup = {
      version: 1,
      createdAt: Date.now(),
      ownerId: workspace.ownerId,
      selection: [...ids],
      categories: {},
    }
    for (const id of ids) {
      if (id === 'workspace') snapshot.workspace = cloneSnapshot(workspace.config)
      else {
        const payload = cloneSnapshot(collectCategoryData(id))
        if (id === 'games') {
          // 下载和撤销都只备份即将替换的条目，损坏的本机条目不能阻断其他成绩恢复。
          const target = incoming.games?.data?.storage ?? {}
          const values = payload.data.storage!
          for (const key of Object.keys(values)) {
            if (!(key in target) || !validGameEntry(key, values[key])) delete values[key]
          }
        }
        snapshot.categories[id] = payload
      }
    }
    await applyStoragePatch({ [backupKey(snapshot.ownerId)]: snapshot })
    assertOwner(snapshot.ownerId)
    localBackup.value = snapshot
    return snapshot
  }

  const selectedSet = computed(() => new Set(selection.value))
  const hasRemoteData = (id: CloudSyncCategoryId) =>
    id === 'workspace'
      ? workspace.lastSyncedAt !== null
      : hasCategoryData(id, remote.value?.categories[id])

  function persistSelection() {
    setStorage(SELECTION_KEY, [...selection.value])
    workspace.setCloudSyncEnabled(selection.value.includes('workspace'))
  }

  function setCategoryEnabled(id: CloudSyncCategoryId, enabled: boolean) {
    const next = new Set(selection.value)
    if (enabled) next.add(id)
    else next.delete(id)
    selection.value = CLOUD_SYNC_CATEGORIES.map((category) => category.id).filter((categoryId) =>
      next.has(categoryId),
    )
    persistSelection()
  }

  async function fetchRemote(options: { adoptSelection?: boolean } = {}) {
    const owner = workspace.ownerId
    const revision = ++remoteRevision
    isLoading.value = true
    try {
      const { data } = await api.get<{
        data: { config: SelectiveCloudSyncConfig; updatedAt: string } | null
      }>('/api/auth/sync')
      assertOwner(owner)
      if (revision !== remoteRevision) throw new Error('云端检查已被新的操作替代，请重试')
      remote.value = data?.config || null
      remoteLoaded = true
      remoteUpdatedAt.value = data
        ? data.config.updatedAt || Date.parse(data.updatedAt) || Date.now()
        : null
      if (data?.config && options.adoptSelection !== false) {
        selection.value = normalizeSelection(data.config.selection)
        persistSelection()
      }
      return remote.value
    } finally {
      if (revision === remoteRevision) isLoading.value = false
    }
  }

  async function writeSelection(remove: boolean, workspaceBase?: number | null) {
    checkIdle()
    if (!selection.value.length) throw new Error('请至少选择一类数据')
    const owner = workspace.ownerId
    const ids = [...selection.value]
    isSyncing.value = true
    try {
      // 只使用用户查看过的版本。检查和提交之间的远端变化由服务端整批拒绝。
      if (!remoteLoaded) await fetchRemote({ adoptSelection: false })
      assertOwner(owner)
      const categories: SelectiveCloudSyncConfig['categories'] = {}
      const base: Record<string, number | null> = {}
      for (const id of ids) {
        if (id === 'workspace') {
          if (workspaceBase === undefined) throw new Error('请先刷新云端工作区')
          base.workspace = workspaceBase
          continue
        }
        base[id] = remote.value?.categories[id]?.updatedAt ?? null
        if (!remove) {
          const payload = collectCategoryData(id)
          if (id === 'games' && !validGameData(payload.data.storage)) throw new Error('游戏存档格式不正确')
          categories[id] = payload
        }
      }
      const config: SelectiveCloudSyncConfig = {
        version: 1, selection: ids, categories, updatedAt: Date.now(),
      }
      const submit = async (snapshot?: WorkspaceCloudConfig) => {
        assertOwner(owner)
        const { data, workspaceUpdatedAt } = await api.put<{
          data: { config: SelectiveCloudSyncConfig; updatedAt: string } | null
          workspaceUpdatedAt: number | null
        }>('/api/auth/sync', { config, base, remove, workspace: remove ? undefined : snapshot })
        assertOwner(owner)
        remote.value = data?.config ?? null
        remoteUpdatedAt.value = data ? data.config.updatedAt || Date.parse(data.updatedAt) : null
        return workspaceUpdatedAt
      }
      if (ids.includes('workspace')) await workspace.commitCloudWorkspace(submit)
      else await submit()
      return ids.length
    } finally {
      isSyncing.value = false
    }
  }

  const uploadSelected = (workspaceBase?: number | null) => writeSelection(false, workspaceBase)
  const deleteSelectedCloudData = (workspaceBase?: number | null) => writeSelection(true, workspaceBase)

  async function prepareDownload(): Promise<CloudSyncDownloadPreview> {
    checkIdle()
    if (!selection.value.length) throw new Error('请至少选择一类数据')
    const ids = [...selection.value]
    const ownerId = workspace.ownerId
    isSyncing.value = true
    try {
      const [latest, remoteWorkspace] = await Promise.all([
        fetchRemote({ adoptSelection: false }),
        ids.includes('workspace') ? workspace.fetchCloudWorkspace() : Promise.resolve(null),
      ])
      assertOwner(ownerId)
      const preview: CloudSyncDownloadPreview = cloneSnapshot({
        ownerId,
        selection: ids,
        workspace: remoteWorkspace,
        categories: latest?.categories || {},
        entries: ids.map((id) => ({
          id,
          title: CLOUD_SYNC_CATEGORIES.find((category) => category.id === id)!.title,
          available:
            id === 'workspace'
              ? Boolean(remoteWorkspace)
              : hasCategoryData(id, latest?.categories[id]),
          localCount:
            id === 'workspace'
              ? workspace.config.workspaces.length
              : categoryCount(id, collectCategoryData(id)),
          remoteCount:
            id === 'workspace'
              ? remoteWorkspace?.workspaces.length || 0
              : categoryCount(id, latest?.categories[id]),
        })),
      })
      activePreview = preview
      return preview
    } finally {
      isSyncing.value = false
    }
  }

  async function downloadSelected(prepared?: CloudSyncDownloadPreview) {
    checkIdle()
    const preview = prepared || (await prepareDownload())
    checkIdle()
    assertOwner(preview.ownerId)
    if (activePreview !== preview) throw new Error('请重新预览云端数据')
    activePreview = null
    isSyncing.value = true
    try {
      const available = preview.entries.filter((entry) => entry.available).map((entry) => entry.id)
      const missing = preview.entries.filter((entry) => !entry.available).map((entry) => entry.id)
      const applied: CloudSyncCategoryId[] = []
      const failed: Array<{ id: CloudSyncCategoryId; message: string }> = []
      // 先排除无效云存档，避免一次没有写入的下载覆盖上次的撤销备份。
      const pending = available.filter((id) => {
        if (id !== 'games') return true
        const values = preview.categories.games?.data?.storage
        if (values && Object.keys(values).length && validGameData(values)) return true
        failed.push({ id, message: '游戏存档格式不正确' })
        return false
      })
      if (pending.length) await saveBackup(pending, preview.categories)
      for (const id of pending) {
        assertOwner(preview.ownerId)
        try {
          if (id === 'workspace') await workspace.applyCloudWorkspace(preview.workspace!)
          else await applyCategoryData(id, preview.categories[id]!)
          applied.push(id)
        } catch (error) {
          failed.push({ id, message: error instanceof Error ? error.message : '本地写入失败' })
        }
        assertOwner(preview.ownerId)
      }
      return { applied, missing, failed }
    } finally {
      isSyncing.value = false
    }
  }

  async function restoreBackup() {
    checkIdle()
    const backup = cloneSnapshot(localBackup.value)
    if (!backup) throw new Error('本机还没有同步备份')
    assertOwner(backup.ownerId)
    isSyncing.value = true
    try {
      // 先保存当前数据，使本次恢复也可以撤销。
      const undo = await saveBackup(backup.selection, backup.categories)
      const applied: CloudSyncCategoryId[] = []
      const failed: Array<{ id: CloudSyncCategoryId; message: string }> = []
      for (const id of backup.selection) {
        assertOwner(backup.ownerId)
        try {
          if (id === 'workspace') {
            if (!backup.workspace) throw new Error('备份缺少工作区数据')
            await workspace.restoreLocalConfig(backup.workspace)
          } else {
            if (!backup.categories[id]) throw new Error('备份缺少数据')
            await applyCategoryData(id, backup.categories[id]!)
          }
          applied.push(id)
        } catch (error) {
          failed.push({ id, message: error instanceof Error ? error.message : '恢复失败' })
        }
        assertOwner(backup.ownerId)
      }
      if (failed.length) {
        // 只为失败项保留原备份，成功恢复的分类仍可撤销。
        const retry = cloneSnapshot(undo)
        for (const { id } of failed) {
          if (id === 'workspace') retry.workspace = backup.workspace
          else retry.categories[id] = backup.categories[id]
        }
        await applyStoragePatch({ [backupKey(backup.ownerId)]: retry })
        assertOwner(backup.ownerId)
        localBackup.value = retry
      }
      return { applied, failed }
    } finally {
      isSyncing.value = false
    }
  }

  return {
    selection,
    localBackup,
    prepareDownload,
    restoreBackup,
    remote,
    remoteUpdatedAt,
    isLoading,
    isSyncing,
    selectedSet,
    hasRemoteData,
    setCategoryEnabled,
    fetchRemote,
    uploadSelected,
    downloadSelected,
    deleteSelectedCloudData,
  }
})

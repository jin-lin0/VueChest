import { TOOLBOX_LOCAL_STORAGE_KEYS } from '@/apps/dev-toolbox/storage'
import { gameSaveKeys, isObject, validGameEntry } from '@/apps/game-center/saveData'
import {
  applyStoragePatch, exportAllData, getStorageAsync, importAllData, RECOVERY_KEY, storageKeys,
} from './storage'

export const backupScopes = [
  { value: 'all', label: '全部本机数据' },
  { value: 'workspace', label: '工作区与壁纸' },
  { value: 'games', label: '游戏存档' },
  { value: 'toolbox', label: '工具箱设置与预设' },
  { value: 'interview', label: '面试题库' },
  { value: 'music', label: '音乐' },
  { value: 'stock', label: '股票' },
  { value: 'api-manager', label: 'API 工作台' },
  { value: 'market', label: '市场应用与数据' },
  { value: 'other', label: '其他应用与偏好' },
] as const

export type BackupScope = typeof backupScopes[number]['value']
type Data = Record<string, unknown>
type Toolbox = Record<string, string>
export interface Backup {
  format: 'vuechest-backup'
  version: 1
  scope: BackupScope
  createdAt: number
  count: number
  data: Data
  toolbox: Toolbox
  skipped?: string[]
}

export const scopeLabel = (scope: BackupScope) =>
  backupScopes.find((item) => item.value === scope)!.label

function category(key: string): BackupScope {
  if (key.startsWith('workspace-config:') || key.startsWith('home_app_')) return 'workspace'
  if ((gameSaveKeys as string[]).includes(key)) return 'games'
  if (/^(market[-_]|sandbox:)/.test(key)) return 'market'
  if (/^interview[:_]/.test(key)) return 'interview'
  if (key.startsWith('music-')) return 'music'
  if (key.startsWith('stock-')) return 'stock'
  if (key.startsWith('api-manager:')) return 'api-manager'
  return 'other'
}

const includes = (scope: BackupScope, key: string) =>
  key !== RECOVERY_KEY && (scope === 'all' || category(key) === scope)
const withToolbox = (scope: BackupScope) => scope === 'toolbox' || scope === 'all'

function readToolbox(scope: BackupScope) {
  const values: Toolbox = {}
  if (withToolbox(scope)) {
    for (const key of TOOLBOX_LOCAL_STORAGE_KEYS) {
      const value = localStorage.getItem(key)
      if (value !== null) values[key] = value
    }
  }
  return values
}

function writeToolbox(values: Toolbox) {
  for (const key of TOOLBOX_LOCAL_STORAGE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(values, key)) localStorage.removeItem(key)
    else localStorage.setItem(key, values[key])
  }
}

export function makeBackup(scope: BackupScope, data: Data, toolbox: Toolbox = {}): Backup {
  return {
    format: 'vuechest-backup', version: 1, scope, createdAt: Date.now(),
    count: Object.keys(data).length + Object.keys(toolbox).length, data, toolbox,
  }
}

function checkBackup(value: unknown, allowEmpty: boolean, local: boolean): Backup {
  const invalid = new Error('请选择有效且非空的 VueChest 备份文件')
  if (!isObject(value) || value.format !== 'vuechest-backup' || value.version !== 1 ||
      !backupScopes.some((item) => item.value === value.scope) ||
      !Number.isSafeInteger(value.createdAt) || Number(value.createdAt) <= 0 ||
      !isObject(value.data) || !isObject(value.toolbox)) throw invalid
  const { data, toolbox, skipped = [] } = value
  const scope = value.scope as BackupScope
  const keys = Object.keys(data)
  const count = keys.length + Object.keys(toolbox).length
  if ((!count && !allowEmpty) || count !== value.count ||
      !Array.isArray(skipped) || new Set(skipped).size !== skipped.length ||
      skipped.some((key) => typeof key !== 'string' || category(key) !== 'games' ||
        !includes(scope, key) || key in data) ||
      keys.some((key) => !key || !includes(scope, key) ||
        ['__proto__', 'constructor', 'prototype'].includes(key)) ||
      Object.entries(toolbox).some(([key, item]) =>
        !withToolbox(scope) || !TOOLBOX_LOCAL_STORAGE_KEYS.includes(key) || typeof item !== 'string')) {
    throw invalid
  }
  // 云同步用 null 表示删除，备份文件只接受实际存在的存档。
  const bad = keys.filter((key) => category(key) === 'games' &&
    (data[key] === null || !validGameEntry(key, data[key])))
  const backup = value as unknown as Backup
  if (!bad.length) return backup
  if (!local) throw new Error('游戏存档格式不正确')
  // 仅本机快照可隔离坏档。保留跳过的键，恢复和撤销时都不改动它们。
  const clean = { ...data }
  for (const key of bad) delete clean[key]
  return { ...backup, data: clean, count: count - bad.length, skipped: [...skipped, ...bad] }
}

export function parseBackup(value: unknown, allowEmpty = false): Backup {
  return checkBackup(value, allowEmpty, false)
}

export async function collectBackup(scope: BackupScope) {
  const data = await exportAllData((key) => includes(scope, key))
  return checkBackup(makeBackup(scope, data, readToolbox(scope)), true, true)
}

export function previewBackup(backup: Backup) {
  const before = storageKeys()
  const after = [...Object.keys(backup.data), ...before.filter((key) => backup.skipped?.includes(key))]
  const count = (keys: string[], scope: BackupScope) => keys.filter((key) => category(key) === scope).length
  return backupScopes.filter(({ value }) => value !== 'all' &&
    (backup.scope === 'all' || backup.scope === value))
    .map(({ label, value }) => ({
      label,
      local: value === 'toolbox' ? Object.keys(readToolbox(value)).length : count(before, value),
      incoming: value === 'toolbox' ? Object.keys(backup.toolbox).length : count(after, value),
    }))
    .filter((row) => row.local || row.incoming)
}

export async function readRecovery() {
  const point = await getStorageAsync<Backup>(RECOVERY_KEY)
  return point === null ? null : checkBackup(point, true, true)
}

function guardRecovery(expected: Backup | null) {
  return {
    key: RECOVERY_KEY,
    check(current: unknown) {
      if (expected ? !isObject(current) || current.createdAt !== expected.createdAt : current !== undefined)
        throw new Error('恢复点已变化，请重新打开数据管理')
    },
  }
}

// 手动和自动快照共用同一个版本序列，即使系统时间回拨也能识别过期预览。
function nextRecovery(point: Backup, expected: Backup | null) {
  if (expected) point.createdAt = Math.max(point.createdAt, expected.createdAt + 1)
  return point
}

export async function saveRecovery(scope: BackupScope, expected: Backup | null = null) {
  const point = nextRecovery(await collectBackup(scope), expected)
  if (!point.count && point.skipped?.length) throw new Error('没有可用的游戏存档')
  await applyStoragePatch({ [RECOVERY_KEY]: point }, guardRecovery(expected))
  return point
}

export async function replaceFromBackup(backup: Backup, expected: Backup | null = null) {
  const { scope, data, toolbox, skipped } = parseBackup(backup, true)
  const incoming = { ...data }
  // 还原账号布局后，首次云端对账应保留双方，等待手动选择。
  for (const [key, value] of Object.entries(data)) {
    if (/^workspace-config:\d+$/.test(key) && isObject(value)) incoming[key] = { ...value, cloudBase: null }
  }
  let previous: Toolbox | undefined
  try {
    await importAllData(incoming, {
      include: (key) => includes(scope, key) && !skipped?.includes(key),
      recoveryKey: RECOVERY_KEY,
      guard: guardRecovery(expected),
      recovery: (before) => {
        // 事务内通过版本检查后才改动工具箱，避免冲突时回滚掉其他页面的修改。
        if (withToolbox(scope)) {
          previous = readToolbox(scope)
          writeToolbox(toolbox)
        }
        return nextRecovery({ ...makeBackup(scope, before, previous), skipped }, expected)
      },
    })
  } catch (error) {
    // localStorage 不参与 IndexedDB 事务，失败时还原工具箱。
    if (previous) {
      try {
        writeToolbox(previous)
      } catch {
        throw new Error('工具箱回滚失败，请检查本机存储空间')
      }
    }
    throw error
  }
}

// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { dbGetAll, dbImportAll, dbSet } from '../db'
import {
  collectBackup, makeBackup, parseBackup, previewBackup, readRecovery, replaceFromBackup, saveRecovery,
} from '../data-backup'
import { applyStoragePatch, getStorage, getStorageAsync, importAllData, RECOVERY_KEY } from '../storage'

beforeEach(async () => {
  localStorage.clear()
  await importAllData({ interview_favorites: [1], 'games:survivor:best-score': 24, 'market-bundle-1': 'original' })
})

async function restorePoint() {
  const point = (await readRecovery())!
  await replaceFromBackup(point, point)
}

it('分类替换、恢复、撤销均保留其他分类，完整备份不嵌套恢复点', async () => {
  await replaceFromBackup(makeBackup('games', { 'games:survivor:sound': false }))
  expect(getStorage('games:survivor:best-score')).toBeNull()
  expect((await readRecovery())?.data).toEqual({ 'games:survivor:best-score': 24 })
  await restorePoint()
  expect(getStorage('games:survivor:best-score')).toBe(24)
  await restorePoint()
  const all = parseBackup(JSON.parse(JSON.stringify(await collectBackup('all'))))
  expect(all.data).toEqual({
    interview_favorites: [1], 'games:survivor:sound': false, 'market-bundle-1': 'original',
  })
  expect((await collectBackup('interview')).data).toEqual({ interview_favorites: [1] })
})

it('重置可恢复应用包及工具箱，且不碰非工具箱的 localStorage 键', async () => {
  localStorage.setItem('dev-toolbox:pinned', '["diff"]')
  localStorage.setItem('unrelated', 'keep')
  const expected = await saveRecovery('games')
  await replaceFromBackup(makeBackup('all', {}), expected)
  expect(Object.keys(await dbGetAll())).toEqual([RECOVERY_KEY])
  expect(localStorage.getItem('dev-toolbox:pinned')).toBeNull()
  await restorePoint()
  expect(await getStorageAsync('market-bundle-1')).toBe('original')
  expect(localStorage.getItem('dev-toolbox:pinned')).toBe('["diff"]')
  expect(localStorage.getItem('unrelated')).toBe('keep')
})

it('损坏的游戏档案不阻断重置后的恢复，预览、恢复和撤销均保留对应的本机条目', async () => {
  await applyStoragePatch({ 'games:profile': {}, 'games:rhythm:scores': 'bad' })
  await replaceFromBackup(makeBackup('all', {}))
  const point = (await readRecovery())!
  expect(point.skipped).toEqual(['games:profile', 'games:rhythm:scores'])
  expect(point.count).toBe(3)
  expect(point.data).not.toHaveProperty('games:profile')
  await applyStoragePatch({ 'games:rhythm:scores': [] })
  expect(previewBackup(point)).toContainEqual({ label: '游戏存档', local: 1, incoming: 2 })
  await replaceFromBackup(point, point)
  expect(getStorage('interview_favorites')).toEqual([1])
  expect(await getStorageAsync('market-bundle-1')).toBe('original')
  expect(getStorage('games:survivor:best-score')).toBe(24)
  expect(getStorage('games:profile')).toBeNull()
  expect(getStorage('games:rhythm:scores')).toEqual([])
  await restorePoint()
  expect(await dbGetAll()).toEqual({ 'games:rhythm:scores': [], [RECOVERY_KEY]: expect.any(Object) })
})

it('手动备份跳过坏档，外部文件仍拒绝无效游戏数据和越界跳过项', async () => {
  await applyStoragePatch({ 'games:profile': {} })
  const exported = parseBackup(JSON.parse(JSON.stringify(await collectBackup('all'))))
  expect(exported.skipped).toEqual(['games:profile'])
  expect(exported.data).not.toHaveProperty('games:profile')
  expect(await saveRecovery('all')).toEqual(await readRecovery())
  expect(() => parseBackup(makeBackup('all', { docs: [], 'games:profile': {} }))).toThrow()
  expect(() => parseBackup(makeBackup('games', { 'games:profile': null }))).toThrow()
  for (const skipped of [['docs'], ['games:survivor:best-score'], 'games:profile']) {
    expect(() => parseBackup({ ...exported, skipped })).toThrow()
  }
  await dbSet(RECOVERY_KEY, { ...exported, count: 999 })
  await expect(readRecovery()).rejects.toThrow()
})

it('创建时检查其他标签页新建或替换的恢复点，重新打开读取最新版本', async () => {
  const other = makeBackup('interview', { interview_favorites: [2] })
  await dbSet(RECOVERY_KEY, other)
  await expect(saveRecovery('games')).rejects.toThrow('恢复点已变化')
  expect(await readRecovery()).toEqual(other)
  const changed = { ...other, createdAt: other.createdAt + 1 }
  await dbSet(RECOVERY_KEY, changed)
  await expect(saveRecovery('games', other)).rejects.toThrow('恢复点已变化')
  expect(await readRecovery()).toEqual(changed)
  expect(await saveRecovery('games', changed)).toEqual(await readRecovery())
})

it('预览后其他标签页创建恢复点，导入、重置均不写入，也不改动工具箱', async () => {
  const expected = await readRecovery()
  localStorage.setItem('dev-toolbox:pinned', '["diff"]')
  await dbSet(RECOVERY_KEY, makeBackup('interview', { interview_favorites: [7] }))
  const before = await dbGetAll()
  const remove = vi.spyOn(Storage.prototype, 'removeItem')
  try {
    for (const backup of [makeBackup('games', { 'games:survivor:sound': false }), makeBackup('all', {})]) {
      await expect(replaceFromBackup(backup, expected)).rejects.toThrow('恢复点已变化')
      expect(await dbGetAll()).toEqual(before)
    }
    expect(remove).not.toHaveBeenCalled()
  } finally {
    remove.mockRestore()
  }
})

it('同一毫秒内替换也会推进恢复点版本，并拒绝以旧版本再次写入', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(123)
  try {
    const expected = await saveRecovery('games')
    await replaceFromBackup(makeBackup('all', {}), expected)
    const current = (await readRecovery())!
    expect(current.createdAt).toBeGreaterThan(expected.createdAt)
    await expect(replaceFromBackup(expected, expected)).rejects.toThrow('恢复点已变化')
    expect(await readRecovery()).toEqual(current)
  } finally {
    time.mockRestore()
  }
})

it('导入或恢复账号工作区时解除旧云端版本关联，壁纸和备份原文不变', async () => {
  const key = 'workspace-config:7'
  const photo = key + ':home:wallpaper'
  const backup = makeBackup('workspace', {
    [key]: { layoutUpdatedAt: 20, cloudBase: 20, workspaces: [{ id: 'a' }] },
    [photo]: 'mock-photo',
  })
  await replaceFromBackup(backup)
  expect(getStorage(key)).toMatchObject({ cloudBase: null, layoutUpdatedAt: 20 })
  expect(getStorage(photo)).toBe('mock-photo')
  expect(backup.data[key]).toMatchObject({ cloudBase: 20 })
})

it('事务内写入失败会同时回滚旧数据、恢复点和工具箱', async () => {
  localStorage.setItem('dev-toolbox:pinned', '["diff"]')
  const expected = await saveRecovery('interview')
  const before = await dbGetAll()
  const put = vi.spyOn(IDBObjectStore.prototype, 'put')
  put.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
  try {
    await expect(replaceFromBackup(makeBackup('all', { docs: [] }), expected)).rejects.toThrow('QuotaExceededError')
  } finally {
    put.mockRestore()
  }
  expect(await dbGetAll()).toEqual(before)
  expect(localStorage.getItem('dev-toolbox:pinned')).toBe('["diff"]')
  expect(getStorage('interview_favorites')).toEqual([1])
  await expect(dbImportAll({ bad: () => 0 })).rejects.toThrow()
  expect(await dbGetAll()).toEqual(before)
})

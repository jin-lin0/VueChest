import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import { dbImportAll, dbGetAll } from '../db'
import * as db from '../db'
import {
  applyStoragePatch, exportAllData, getStorage, getStorageAsync, hasStorage, importAllData, initStorage, RECOVERY_KEY,
} from '../storage'

it('启动仅加载必要数据，延迟读取不会丢失备份、回退包或覆盖更新', async () => {
  const data = {
    'workspace-config:guest': { name: 'example' },
    'market-bundle-1': 'bundle',
    'market-rollback-bundle-1': 'previous',
    'sandbox:1:notes': [{ text: 'note' }],
  }
  await dbImportAll({ ...data, [RECOVERY_KEY]: { large: true } })
  const read = vi.spyOn(IDBObjectStore.prototype, 'get')
  const bulk = vi.spyOn(IDBObjectStore.prototype, 'getAll')
  try {
    await initStorage()
    expect(read.mock.calls.map(([key]) => key)).toEqual(['workspace-config:guest'])
    expect(bulk).not.toHaveBeenCalled()
    expect(getStorage('workspace-config:guest')).toEqual({ name: 'example' })
    expect(hasStorage('market-rollback-bundle-1')).toBe(true)
    expect(await exportAllData()).toEqual(data)
    expect(getStorage('market-bundle-1')).toBeNull()
    expect(await getStorageAsync('market-bundle-1')).toBe('bundle')
    expect(getStorage('market-bundle-1')).toBe('bundle')
    await applyStoragePatch({ 'market-rollback-bundle-1': null, 'sandbox:1:notes': [2] })
    expect(hasStorage('market-rollback-bundle-1')).toBe(false)
    expect(await getStorageAsync('sandbox:1:notes')).toEqual([2])
    expect(await dbGetAll()).not.toHaveProperty('market-rollback-bundle-1')
  } finally {
    read.mockRestore()
    bulk.mockRestore()
  }
})

it('重新导入同名应用包后，未完成的旧读取返回最新内容且不污染缓存', async () => {
  const key = 'market-bundle-7'
  await initStorage()
  await importAllData({ [key]: 'previous' })
  let finish!: (value: string) => void
  const read = vi.spyOn(db, 'dbGet').mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
  try {
    const pending = getStorageAsync(key)
    await vi.waitFor(() => expect(read).toHaveBeenCalledWith(key))
    await importAllData({ [key]: 'current' })
    finish('previous')
    expect(await pending).toBe('current')
    expect(getStorage(key)).toBe('current')
    expect(await dbGetAll()).toEqual({ [key]: 'current' })
  } finally {
    read.mockRestore()
  }
})

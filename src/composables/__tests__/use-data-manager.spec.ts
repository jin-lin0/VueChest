// @vitest-environment happy-dom
import { createApp, nextTick } from 'vue'
import DataManagerDialog from '@/components/business/DataManagerDialog.vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeBackup } from '@/lib/data-backup'
import { useDataManager } from '../useDataManager'

const mocks = vi.hoisted(() => ({
  getStorageAsync: vi.fn(),
  applyStoragePatch: vi.fn(),
  exportAllData: vi.fn(),
  importAllData: vi.fn(),
}))

vi.mock('@/lib/storage', () => ({
  getStorageAsync: mocks.getStorageAsync,
  applyStoragePatch: mocks.applyStoragePatch,
  storageKeys: () => ['docs'],
  RECOVERY_KEY: 'data-manager:recovery',
  exportAllData: mocks.exportAllData,
  importAllData: mocks.importAllData,
}))

const reload = vi.fn()
const confirm = vi.fn()
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm }) }))

function dialogButton(label: string) {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'))
    .find((item) => item.textContent?.includes(label))!
}

function createManager() {
  return useDataManager({ confirm, reload })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  mocks.getStorageAsync.mockResolvedValue(null)
  mocks.applyStoragePatch.mockResolvedValue(undefined)
  mocks.exportAllData.mockResolvedValue({})
  mocks.importAllData.mockResolvedValue(undefined)
  confirm.mockResolvedValue(true)
})

it('读取恢复点时禁用创建，读完后取消确认不会覆盖，替换成功后清除旧预览', async () => {
  const point = makeBackup('all', { docs: [1] })
  let resolve!: (value: typeof point) => void
  mocks.getStorageAsync.mockReturnValueOnce(new Promise((done) => { resolve = done }))
  const app = createApp(DataManagerDialog)
  app.mount(document.createElement('div'))
  try {
    const button = dialogButton('创建恢复点')
    expect(button.disabled).toBe(true)
    button.click()
    expect(mocks.applyStoragePatch).not.toHaveBeenCalled()
    resolve(point)
    await vi.waitFor(() => expect(button.disabled).toBe(false))
    dialogButton('预览恢复点').click()
    confirm.mockResolvedValueOnce(false)
    button.click()
    await nextTick()
    await vi.waitFor(() => expect(button.disabled).toBe(false))
    expect(confirm).toHaveBeenCalledOnce()
    expect(mocks.applyStoragePatch).not.toHaveBeenCalled()
    expect(dialogButton('恢复此版本')).toBeTruthy()
    button.click()
    expect(confirm).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(mocks.applyStoragePatch).toHaveBeenCalledOnce())
    expect(dialogButton('恢复此版本')).toBeUndefined()
  } finally {
    app.unmount()
  }
})

it('重新打开时若读取失败，不展示旧恢复点，也不能直接覆盖', async () => {
  const manager = createManager()
  mocks.getStorageAsync.mockResolvedValueOnce(makeBackup('all', { docs: [1] }))
  await manager.openDataManager()
  mocks.getStorageAsync.mockRejectedValueOnce(new Error('读取异常'))
  await manager.openDataManager()
  expect(manager.recovery.value).toBeNull()
  expect(manager.busy.value).toBe(false)
  expect(manager.importStatus.value).toContain('读取恢复点失败')
  await manager.createPoint()
  expect(mocks.applyStoragePatch).not.toHaveBeenCalled()
})

describe('导入：解析失败与写入失败必须分开说', () => {
  it('JSON 解析失败：只说解析失败，不碰存储', async () => {
    const manager = createManager()
    manager.importText.value = '{ 这不是 JSON'

    await manager.handleImport()

    expect(manager.importStatus.value).toBe('JSON 解析失败，请检查文件内容')
    expect(manager.importOk.value).toBe(false)
    expect(mocks.importAllData).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('写入失败：说的是「写入本地数据时出错」，绝不能再说成解析失败', async () => {
    mocks.importAllData.mockRejectedValue(new Error('QuotaExceededError'))
    const manager = createManager()
    manager.importText.value = JSON.stringify(makeBackup('all', { docs: [] }))

    manager.handleImport()
    expect(mocks.importAllData).not.toHaveBeenCalled()
    await manager.applyPreview()

    expect(mocks.importAllData).toHaveBeenCalledTimes(1)
    expect(manager.importStatus.value).toContain('导入失败')
    expect(manager.importStatus.value).toContain('QuotaExceededError')
    expect(manager.busy.value).toBe(false)
    expect(manager.importStatus.value).not.toContain('JSON 解析失败')
    expect(manager.importOk.value).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('结构性不合法的备份（空对象 / 数组 / 非对象）单独提示，不写库', async () => {
    const manager = createManager()
    for (const bad of ['{}', '[]', '"文本"', 'null']) {
      manager.importText.value = bad
      await manager.handleImport()
      expect(manager.importStatus.value).toBe('请选择有效且非空的 VueChest 备份文件')
    }
    expect(mocks.importAllData).not.toHaveBeenCalled()
  })

  it('成功：状态转绿，并在 700ms 后刷新页面', async () => {
    vi.useFakeTimers()
    const manager = createManager()
    manager.importText.value = JSON.stringify(makeBackup('all', { docs: [{ id: 1 }] }))

    manager.handleImport()
    expect(mocks.importAllData).not.toHaveBeenCalled()
    await manager.applyPreview()

    expect(mocks.importAllData).toHaveBeenCalledWith({ docs: [{ id: 1 }] }, expect.objectContaining({ recoveryKey: 'data-manager:recovery' }))
    expect(manager.importStatus.value).toBe('导入成功，即将刷新页面')
    expect(manager.importOk.value).toBe(true)
    expect(reload).not.toHaveBeenCalled()

    vi.advanceTimersByTime(700)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('导入进行中不接受第二次触发：整表覆盖不允许并发', async () => {
    let release: (() => void) | undefined
    mocks.importAllData.mockImplementation(
      () =>
        new Promise<void>((resolveImport) => {
          release = () => resolveImport()
        }),
    )
    const manager = createManager()
    manager.importText.value = JSON.stringify(makeBackup('all', { docs: [] }))

    manager.handleImport()
    const first = manager.applyPreview()
    expect(manager.busy.value).toBe(true)
    await manager.applyPreview()

    expect(mocks.importAllData).toHaveBeenCalledTimes(1)

    release?.()
    await first
    expect(manager.busy.value).toBe(true)
  })
})

describe('重置：失败也要说话', () => {
  it('确认框等待期间禁止导入，成功后等待刷新期间禁止再次重置', async () => {
    vi.useFakeTimers()
    let accept!: (ok: boolean) => void
    confirm.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          accept = resolve
        }),
    )
    const manager = createManager()
    manager.importText.value = '{"docs":[]}'
    const reset = manager.handleReset()
    await manager.handleImport()
    expect(mocks.importAllData).not.toHaveBeenCalled()
    accept(true)
    await reset
    await manager.handleReset()
    await manager.handleImport()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(mocks.importAllData).toHaveBeenCalledExactlyOnceWith({}, expect.any(Object))
    vi.advanceTimersByTime(700)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('用户取消：不写库、不刷新、不显示状态', async () => {
    confirm.mockResolvedValue(false)
    const manager = createManager()

    await manager.handleReset()

    expect(mocks.importAllData).not.toHaveBeenCalled()
    expect(manager.importStatus.value).toBe('')
    expect(reload).not.toHaveBeenCalled()
  })

  it('清库失败：报「重置失败」并保持非成功样式，且不刷新页面', async () => {
    mocks.importAllData.mockRejectedValue(new Error('QuotaExceededError'))
    const manager = createManager()

    await expect(manager.handleReset()).resolves.toBeUndefined()

    expect(manager.importStatus.value).toContain('重置失败')
    expect(manager.busy.value).toBe(false)
    expect(manager.importOk.value).toBe(false)
    expect(reload).not.toHaveBeenCalled()
    expect(manager.busy.value).toBe(false)
  })

  it('清库成功：状态转绿并刷新页面', async () => {
    vi.useFakeTimers()
    const manager = createManager()

    await manager.handleReset()

    expect(mocks.importAllData).toHaveBeenCalledWith({}, expect.any(Object))
    expect(manager.importStatus.value).toBe('已重置，即将刷新页面')
    expect(manager.importOk.value).toBe(true)
    vi.advanceTimersByTime(700)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('导出', () => {
  it('把全部数据打成 JSON 交给浏览器下载', async () => {
    mocks.exportAllData.mockResolvedValue({ docs: [{ id: 1 }] })
    const blobs: Blob[] = []
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      blobs.push(blob as Blob)
      return 'blob:mock'
    }
    URL.revokeObjectURL = () => {}
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    try {
      const manager = createManager()
      await manager.handleExport()

      expect(click).toHaveBeenCalledTimes(1)
      expect(blobs).toHaveLength(1)
      expect(await blobs[0].text()).toContain('"id": 1')
    } finally {
      click.mockRestore()
      URL.createObjectURL = original.create
      URL.revokeObjectURL = original.revoke
    }
  })
})

it('数据管理弹窗按实际操作显示重置失败和创建恢复点成功的状态', async () => {
  mocks.importAllData.mockRejectedValueOnce(new Error('写入失败'))
  const app = createApp(DataManagerDialog)
  app.mount(document.createElement('div'))
  try {
    const reset = dialogButton('重置本机数据')
    await vi.waitFor(() => expect(reset.disabled).toBe(false))
    reset.click()
    const status = () => document.querySelector('[role="dialog"] [role="status"]')
    await vi.waitFor(() => expect(status()?.textContent).toContain('重置失败'))
    expect(status()?.classList.contains('success')).toBe(false)
    dialogButton('创建恢复点').click()
    await vi.waitFor(() => expect(status()?.textContent).toContain('已创建恢复点'))
    expect(status()?.classList.contains('success')).toBe(true)
  } finally {
    app.unmount()
  }
})

it('误选游戏专用存档、裸数据或跨分类备份都不会出现写库入口', async () => {
  const manager = createManager()
  for (const bad of [
    { version: 2, profile: {}, gameData: {} },
    { docs: [] },
    makeBackup('games', { interview_favorites: [1] }),
    makeBackup('games', { 'games:profile': {} }),
    makeBackup('all', { 'data-manager:recovery': {} }),
    { ...makeBackup('all', { docs: [] }), count: 20 },
    makeBackup('all', {}, { unrelated: 'bad' }),
  ]) {
    manager.importText.value = JSON.stringify(bad)
    manager.handleImport()
    expect(manager.preview.value).toBeNull()
    await manager.applyPreview()
  }
  expect(confirm).not.toHaveBeenCalled()
  expect(mocks.importAllData).not.toHaveBeenCalled()
})

it('文件只预览，取消确认或再编辑均不会应用旧预览', async () => {
  const manager = createManager()
  const text = JSON.stringify(makeBackup('games', { 'games:survivor:best-score': 50 }))
  const file = new File([text], 'games.json')
  await manager.handleFileImport({ target: { files: [file] } } as unknown as Event)
  expect(manager.preview.value?.rows).toEqual([{ label: '游戏存档', local: 0, incoming: 1 }])
  expect(mocks.importAllData).not.toHaveBeenCalled()
  confirm.mockResolvedValueOnce(false)
  await manager.applyPreview()
  expect(confirm).toHaveBeenCalledOnce()
  manager.importText.value = 'invalid'
  await manager.applyPreview()
  expect(manager.preview.value).toBeNull()
  expect(manager.busy.value).toBe(false)
  expect(mocks.importAllData).not.toHaveBeenCalled()
})

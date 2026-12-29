import { ref, shallowRef, watch } from 'vue'
import { errorMessage } from '@/lib/error-message'
import {
  collectBackup, makeBackup, parseBackup, previewBackup, readRecovery, replaceFromBackup,
  saveRecovery, scopeLabel, type Backup, type BackupScope,
} from '@/lib/data-backup'
import { downloadFile } from '@/utils/common'

interface DataManagerOptions {
  confirm: (message: string) => Promise<boolean>
  reload?: () => void
}

export function useDataManager({
  confirm,
  reload = () => window.location.reload(),
}: DataManagerOptions) {
  const scope = ref<BackupScope>('all')
  const importText = ref('')
  const importStatus = ref('')
  const importOk = ref(false)
  const busy = ref(false)
  const recovery = shallowRef<Backup | null>(null)
  const recoveryReady = ref(false)
  const preview = shallowRef<{
    backup: Backup
    rows: ReturnType<typeof previewBackup>
    restore: boolean
  } | null>(null)

  function setStatus(message: string, ok = false) {
    importStatus.value = message
    importOk.value = ok
  }

  watch(importText, () => {
    preview.value = null
    setStatus('')
  }, { flush: 'sync' })

  async function openDataManager() {
    if (busy.value) return
    busy.value = true
    recoveryReady.value = false
    recovery.value = null
    importText.value = ''
    preview.value = null
    setStatus('')
    try {
      recovery.value = await readRecovery()
      recoveryReady.value = true
    } catch (error) {
      setStatus('读取恢复点失败：' + errorMessage(error))
    } finally {
      busy.value = false
    }
  }

  const skippedNotice = (backup: Backup) =>
    backup.skipped?.length ? `，已跳过 ${backup.skipped.length} 项损坏的游戏数据` : ''

  async function handleExport() {
    if (busy.value) return
    busy.value = true
    try {
      const backup = await collectBackup(scope.value)
      if (!backup.count) return setStatus(backup.skipped?.length ? '没有可用的游戏存档' : '所选分类暂无数据')
      downloadFile(
        `vuechest-${scope.value}-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(backup, null, 2), 'application/json',
      )
      setStatus('已导出' + scopeLabel(backup.scope) + skippedNotice(backup), true)
    } catch (error) {
      setStatus('导出失败：' + errorMessage(error))
    } finally {
      busy.value = false
    }
  }

  function showPreview(backup: Backup, restore = false) {
    preview.value = { backup, rows: previewBackup(backup), restore }
    setStatus('')
  }

  function parseText(text: string) {
    preview.value = null
    try {
      showPreview(parseBackup(JSON.parse(text)))
    } catch (error) {
      setStatus(error instanceof SyntaxError ? 'JSON 解析失败，请检查文件内容' : errorMessage(error))
    }
  }

  function handleImport() {
    if (!busy.value) parseText(importText.value)
  }

  async function handleFileImport(event: Event) {
    if (busy.value) return
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    input.value = ''
    busy.value = true
    importText.value = ''
    preview.value = null
    try {
      parseText(await file.text())
    } catch {
      setStatus('备份文件读取失败')
    } finally {
      busy.value = false
    }
  }

  async function createPoint() {
    if (busy.value || !recoveryReady.value) return
    busy.value = true
    try {
      if (recovery.value && !(await confirm('确定替换现有恢复点吗？'))) return
      recovery.value = await saveRecovery(scope.value, recovery.value)
      if (preview.value?.restore) preview.value = null
      setStatus('已创建恢复点' + skippedNotice(recovery.value), true)
    } catch (error) {
      setStatus('创建恢复点失败：' + errorMessage(error))
    } finally {
      busy.value = false
    }
  }

  function reviewPoint() {
    if (!busy.value && recovery.value) {
      importText.value = ''
      showPreview(recovery.value, true)
    }
  }

  async function replace(backup: Backup, action: '重置' | '恢复' | '导入') {
    if (busy.value) return
    busy.value = true
    setStatus('')
    const reviewed = preview.value
    try {
      const effect = action === '重置' ? '清空全部本机数据' : '替换' + scopeLabel(backup.scope)
      if (!(await confirm(`确定${action}吗？将${effect}，并用当前数据替换本机恢复点。`))) return
      if (reviewed !== preview.value) return
      await replaceFromBackup(backup, recovery.value)
      setStatus(action === '重置' ? '已重置，即将刷新页面' : action + '成功，即将刷新页面', true)
      setTimeout(reload, 700)
    } catch (error) {
      setStatus(`${action}失败：写入本地数据时出错（${errorMessage(error)}）`)
    } finally {
      if (!importOk.value) busy.value = false
    }
  }

  function applyPreview() {
    const item = preview.value
    if (item) return replace(item.backup, item.restore ? '恢复' : '导入')
  }

  function handleReset() {
    return replace(makeBackup('all', {}), '重置')
  }

  return {
    scope, importText, importStatus, importOk, busy, recovery, recoveryReady, preview,
    openDataManager, handleExport, handleImport, handleFileImport, handleReset, createPoint,
    reviewPoint, applyPreview,
  }
}

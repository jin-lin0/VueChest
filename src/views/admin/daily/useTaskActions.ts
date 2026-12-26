import { ref, onScopeDispose } from 'vue'
import { useConfirm } from '@/composables/useConfirm'
import { api } from '@/lib/request'
import type { TaskItem, ToastType, RunResult } from './types'
import { canCatchUp } from './task-state'

type Notify = (type: ToastType, message: string) => void

export function useTaskActions(refresh: () => Promise<void>, notify: Notify) {
  const { confirm } = useConfirm()
  const runningId = ref('')
  const togglingId = ref('')
  const batch = ref(false)
  let disposed = false
  onScopeDispose(() => {
    disposed = true
  })

  async function execute(task: TaskItem): Promise<RunResult> {
    runningId.value = task.id
    try {
      const { data } = await api.post<{ data: { success: boolean; results: RunResult[] } }>(
        `/api/daily/admin/tasks/${encodeURIComponent(task.id)}/run`,
        task.pending ? { collectOnly: true } : { force: task.todayCompleted },
      )
      const result = data.results[0]
      if (!result) throw new Error('未收到执行结果')
      if (result.recorded === false)
        return { ...result, status: 'failed', summary: `${result.summary}（日志未保存）` }
      return data.success ? result : { ...result, status: 'failed' }
    } catch (error) {
      return {
        task: task.id,
        status: 'failed',
        summary: error instanceof Error ? error.message : '执行任务失败',
      }
    }
  }

  async function run(task: TaskItem) {
    if (
      batch.value ||
      runningId.value ||
      task.running ||
      !task.configured ||
      task.executor === 'worker'
    )
      return
    const message =
      task.executor === 'global'
        ? task.todayCompleted
          ? '今天已发送日报，确定再次发送邮件吗？'
          : '确定生成并发送日报邮件吗？'
        : task.todayCompleted
          ? `${task.name} 今日已完成，确定重新执行吗？`
          : task.id === 'workbuddy-travel' && !task.pending
            ? '确定领取已到站的奖励，并在有名额时派猫出发吗？'
            : ''
    if (message && !(await confirm(message))) return
    if (disposed || batch.value || runningId.value) return
    try {
      const result = await execute(task)
      const tone =
        result.status === 'failed'
          ? 'error'
          : ['success', 'already_done'].includes(result.status)
            ? 'success'
            : 'info'
      notify(tone, `${task.name} · ${result.summary}`)
      if (!disposed) await refresh()
    } finally {
      runningId.value = ''
    }
  }

  async function catchUp(tasks: TaskItem[]) {
    const targets = tasks.filter(canCatchUp)
    if (!targets.length || batch.value || runningId.value) return
    const names = targets.map((t) => t.name + (t.pending ? '（仅检查奖励）' : '')).join('、')
    if (!(await confirm(`确定补跑以下 ${targets.length} 项任务吗？\n${names}`))) return
    if (disposed || batch.value || runningId.value) return
    batch.value = true
    try {
      const { data } = await api.post<{ data: { results: RunResult[] } }>(
        '/api/daily/admin/tasks/catch-up',
        { tasks: targets.map(({ id, pending }) => (pending ? { id, collectOnly: true } : { id })) },
      )
      if (disposed) return
      const { results } = data
      const completed = results.filter(
        (r) => r.recorded !== false && ['already_done', 'success'].includes(r.status),
      ).length
      const failed = results.filter((r) => r.status === 'failed' || r.recorded === false).length
      const other = results.length - failed - completed
      const counts = [
        `完成 ${completed} 项`,
        other && `待完成 ${other} 项`,
        failed && `失败 ${failed} 项`,
      ]
      notify(failed ? 'error' : other ? 'info' : 'success', counts.filter(Boolean).join('，'))
    } catch (error) {
      if (!disposed) notify('error', error instanceof Error ? error.message : '批量补跑失败')
    } finally {
      batch.value = false
      if (!disposed) await refresh()
    }
  }

  async function toggle(task: TaskItem) {
    if (togglingId.value || task.running || !task.configured) return
    togglingId.value = task.id
    const enabled = !task.enabled
    try {
      await api.put(`/api/daily/admin/tasks/${encodeURIComponent(task.id)}/enabled`, { enabled })
      notify('success', `${task.name} 已${enabled ? '恢复定时执行' : '暂停'}`)
      if (!disposed) await refresh()
    } catch (error) {
      notify('error', error instanceof Error ? error.message : '切换任务开关失败')
    } finally {
      togglingId.value = ''
    }
  }

  return { runningId, togglingId, batch, run, catchUp, toggle }
}

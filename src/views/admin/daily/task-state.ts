import type { TaskItem } from './types'

export function isScheduled(task: TaskItem) {
  return task.configured && task.enabled && task.scheduledToday !== false
}

export function isUnfinished(task: TaskItem) {
  return isScheduled(task) && !task.todayCompleted
}

export function hasFailed(task: TaskItem) {
  return task.lastRun?.success === false
}

export function needsManualCheckin(task: TaskItem) {
  if (!isUnfinished(task)) return false
  const todayStatus = task.ranToday ? task.lastRun?.status : undefined
  if (todayStatus === 'inactive') return false
  return task.site?.manualCheckin === true || todayStatus === 'manual'
}

export function managesCredentials(task: TaskItem) {
  return task.requiresCredentials !== false && !task.credentialSource
}

export function canCatchUp(task: TaskItem) {
  return task.executor === 'server' && isUnfinished(task) && !task.running
}

export function taskStatus(task: TaskItem) {
  if (task.running) return { label: '执行中', tone: 'accent' }
  if (!task.configured) return { label: '未配置', tone: 'warning' }
  if (!task.enabled) return { label: '已暂停', tone: '' }
  if (task.pending) return { label: '旅行中', tone: 'accent' }
  if (task.todayCompleted) return { label: '已完成', tone: 'success' }
  if (task.scheduledToday === false) return { label: '今日休息', tone: '' }
  if (needsManualCheckin(task)) return { label: '手动签到', tone: 'warning' }
  if (task.ranToday && hasFailed(task)) return { label: '执行失败', tone: 'danger' }
  if (task.ranToday && ['skipped', 'inactive'].includes(task.lastRun?.status ?? ''))
    return { label: '已跳过', tone: '' }
  return { label: '待执行', tone: '' }
}

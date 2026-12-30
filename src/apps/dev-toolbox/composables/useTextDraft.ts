import {
  computed,
  inject,
  onUnmounted,
  provide,
  ref,
  watch,
  type InjectionKey,
  type Ref,
} from 'vue'
import { useToast } from '@/composables/useToast'
import { operationId, presetId } from '../navigation'
import { privacy, STORAGE } from '../textLibrary'
import { defaultTool, TOOL_ACTIVE, type ToolSeed } from './useToolTab'

interface Draft {
  id: string
  text: string
}

const DRAFTS: InjectionKey<{
  originals: Map<string, string>
  restore: (id: string) => string
  save: (draft: Draft, immediate?: boolean) => void
  discard: (id: string, text: string) => void
}> = Symbol('text-drafts')

function readDraft(id: string) {
  try {
    const draft = JSON.parse(localStorage.getItem(STORAGE.input) || 'null')
    if (draft?.id === id && typeof draft.text === 'string') return draft.text as string
  } catch {
    // 损坏的草稿不影响打开工具。
  }
}

export function provideTextDrafts() {
  const { addToast } = useToast()
  // 换向前的原文仅在本次工具箱会话内保留，每个方向最多一份。
  const originals = new Map<string, string>()
  // 所有标签共用一个待保存项，关闭页面时按最后编辑顺序保存。
  let pending: Draft | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  function cancel() {
    clearTimeout(timer)
    pending = undefined
  }
  function flush() {
    const draft = pending
    cancel()
    if (!draft || privacy.value) return
    try {
      localStorage.setItem(STORAGE.input, JSON.stringify(draft))
    } catch {
      addToast('warning', '输入过长，未保存')
    }
  }
  function save(draft: Draft, immediate = false) {
    // 切换入口时先写入上一份，避免新入口在防抖期间被删除时两份都丢失。
    if (pending && pending.id !== draft.id) flush()
    else cancel()
    originals.delete(draft.id)
    pending = draft
    if (immediate) flush()
    else timer = setTimeout(flush, 320)
  }
  function restore(id: string) {
    const original = originals.get(id)
    originals.delete(id)
    return original ?? (pending?.id === id ? pending.text : readDraft(id)) ?? ''
  }
  function discard(id: string, text?: string) {
    if (pending?.id === id) cancel()
    originals.delete(id)
    const saved = readDraft(id)
    if (saved !== undefined && (text === undefined || saved === text))
      localStorage.removeItem(STORAGE.input)
  }
  watch(privacy, (enabled) => {
    if (enabled) {
      cancel()
      originals.clear()
      localStorage.removeItem(STORAGE.input)
    }
    localStorage.setItem(STORAGE.privacy, enabled ? '1' : '0')
  })
  window.addEventListener('pagehide', flush)
  onUnmounted(() => {
    window.removeEventListener('pagehide', flush)
    flush()
  })
  provide(DRAFTS, { originals, restore, save, discard })
  return { discard }
}

export function useTextDraft(input: Ref<string>, seed: ToolSeed, privateMode: Ref<boolean>) {
  const drafts = inject(DRAFTS)!
  const active = inject(TOOL_ACTIVE, ref(true))
  const id = computed(() => {
    // 删除来源后仍可在当前标签编辑，副本不再属于任何持久化入口。
    if (seed.detached || seed.transient) return
    if (seed.operation) return operationId(seed.operation, seed.direction)
    if (seed.preset) return presetId(seed.preset)
    return defaultTool
  })
  if (id.value && !privateMode.value) input.value = drafts.restore(id.value)
  function reuseOutput(text: string) {
    if (id.value && !privateMode.value && seed.direction && seed.plan?.steps.length === 1)
      drafts.originals.set(id.value, input.value)
    input.value = text
  }
  watch([input, id], ([text, key]) => {
    if (key && !privateMode.value) drafts.save({ id: key, text })
  })
  watch(privateMode, (enabled) => {
    if (id.value && enabled && !privacy.value) drafts.discard(id.value, input.value)
  })
  watch(privacy, (enabled) => {
    if (id.value && !enabled && !privateMode.value && active.value)
      drafts.save({ id: id.value, text: input.value }, true)
  })
  return { reuseOutput }
}

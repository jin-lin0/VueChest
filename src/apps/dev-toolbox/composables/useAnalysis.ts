import { onScopeDispose, ref, shallowRef, watch, type ComputedRef } from 'vue'
import { analyze, type JobInput, type JobOutput } from '../analysis'
import { useRealtime } from './useRealtime'

export function useAnalysis<K extends 'regex' | 'diff'>(job: K, input: ComputedRef<JobInput<K>>) {
  const result = shallowRef<JobOutput<K>>()
  const error = ref('')
  const busy = ref(false)
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout>
  function reset() {
    controller?.abort()
    clearTimeout(timer)
    busy.value = false
    error.value = ''
    result.value = undefined
  }
  function run() {
    reset()
    const { signal } = (controller = new AbortController())
    busy.value = true
    timer = setTimeout(async () => {
      try {
        const output = await analyze(job, input.value, signal)
        if (!signal.aborted) result.value = output
      } catch (reason) {
        if (!signal.aborted) error.value = reason instanceof Error ? reason.message : '计算失败'
      } finally {
        if (!signal.aborted) busy.value = false
      }
    }, 150)
  }
  watch(input, reset)
  useRealtime(run, { watch: input, immediate: true })
  onScopeDispose(reset)
  return { result, error, busy, run }
}

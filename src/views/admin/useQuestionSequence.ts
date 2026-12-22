import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@/lib/request'
import type { QuestionLink } from '@/types/interview'

/** 每次从列表进入时固定题序，编辑标题、修改分类或保存时间都不应打乱本轮切题。 */
export function useQuestionSequence(questionId: Ref<string | undefined>) {
  const router = useRouter()
  const outline = shallowRef<QuestionLink[]>([])
  const failed = ref(false)
  const revision = ref(0)
  const index = computed(() =>
    outline.value.findIndex((item) => String(item.id) === questionId.value),
  )
  const previousQuestionId = computed(() => outline.value[index.value - 1]?.id ?? null)
  const nextQuestionId = computed(() =>
    index.value < 0 ? null : (outline.value[index.value + 1]?.id ?? null),
  )
  const scope = computed(() => {
    if (!questionId.value) return null
    const value = router.options.history.state.questionScope
    return typeof value === 'string' ? value : ''
  })
  watch(
    [scope, revision],
    async ([query], _, onCleanup) => {
      outline.value = []
      failed.value = false
      if (query === null) return
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      try {
        const params = new URLSearchParams(query)
        params.set('outline', '1')
        const result = await api.get<{ questions: QuestionLink[] }>(
          '/api/questions/sequence?' + params,
          { auth: false, signal: controller.signal },
        )
        if (!controller.signal.aborted) outline.value = result.questions
      } catch {
        if (!controller.signal.aborted) failed.value = true
      }
    },
    { immediate: true },
  )

  function updateTitle(title: string) {
    if (index.value < 0 || outline.value[index.value].title === title) return
    outline.value = outline.value.map((item, i) => (i === index.value ? { ...item, title } : item))
  }
  return {
    outline,
    index,
    previousQuestionId,
    nextQuestionId,
    scope,
    failed,
    updateTitle,
    retry: () => revision.value++,
  }
}

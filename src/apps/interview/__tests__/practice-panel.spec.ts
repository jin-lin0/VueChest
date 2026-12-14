// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Question } from '@/types/interview'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { formatFailureCode, starterCursor } from '../practice-preview'
import type { RunResult } from '../runner/execute'
import PracticePanel from '../components/PracticePanel.vue'
import Interview from '../App.vue'

const mocks = vi.hoisted(() => ({
  cache: new Map<string, unknown>(),
  get: vi.fn(),
  confirm: vi.fn().mockResolvedValue(true),
}))
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string) => mocks.cache.get(key) ?? null,
  setStorage: (key: string, value: unknown) => mocks.cache.set(key, value),
  removeStorage: (key: string) => mocks.cache.delete(key),
}))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ isAuthenticated: false, isAdmin: false }),
}))
vi.mock('@/lib/request', () => ({ api: { get: mocks.get } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm: mocks.confirm }) }))
vi.mock('@/components/common/CodeEditor.vue', async () => {
  const { h, defineComponent } = await import('vue')
  return {
    default: defineComponent({
      props: ['modelValue'],
      emits: ['update:modelValue'],
      setup(props, { emit, expose }) {
        expose({ focus: vi.fn() })
        return () =>
          h('textarea', {
            value: props.modelValue,
            onInput: (e: Event) =>
              emit('update:modelValue', (e.target as HTMLTextAreaElement).value),
          })
      },
    }),
  }
})
vi.mock('@/components/common/MarkdownViewLazy', () => ({ default: { render: () => null } }))
vi.mock('../components/FollowUp.vue', () => ({ __esModule: true, default: { render: () => null } }))

const initial = 'function add(a, b) {\n\n}'
const practice = {
  mode: 'implement' as const,
  starter: initial,
  tests: [
    { expression: 'add(1, 2)', expected: '3' },
    { expression: 'add(1, 9)', expected: '10' },
  ],
}
const question = { id: 12, title: '手写加法', practice, answer: '参考答案' } as Question
const key = STORAGE_KEYS.INTERVIEW_PRACTICE_PREFIX + '12:implement'
let app: App
const root = document.createElement('div')
const editor = () => root.querySelector('textarea')!
const button = (text: string) =>
  Array.from((root.querySelector('.detail-shell') ?? root).querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === text,
  )!
async function mount(config = practice) {
  app = createApp(PracticePanel, { questionId: question.id, practice: config })
  app.mount(root)
  await vi.waitFor(() => expect(editor()).toBeTruthy())
}
async function enter(value: string) {
  editor().value = value
  editor().dispatchEvent(new Event('input'))
  await nextTick()
}
afterEach(() => {
  app.unmount()
  mocks.cache.clear()
  vi.unstubAllGlobals()
})

it('只保留一份草稿，重置恢复题目初始代码并清空草稿', async () => {
  mocks.cache.set(key, { draft: '旧草稿', history: [{ text: '旧记录' }] })
  await mount()
  expect(editor().value).toBe('旧草稿')
  expect(mocks.cache.get(key)).toEqual({ draft: '旧草稿' })
  expect(root.textContent).not.toContain('提交记录')
  await enter('新草稿')
  await vi.waitFor(() => expect(mocks.cache.get(key)).toEqual({ draft: '新草稿' }))
  button('重置').click()
  await vi.waitFor(() => expect(editor().value).toBe(initial))
  expect(mocks.cache.has(key)).toBe(false)
})

it('无模板时保持空白，不用题目片段或用例生成函数', async () => {
  await mount({ ...practice, starter: '' })
  expect(editor().value).toBe('')
  expect(root.querySelector('.target')).toBeNull()
  await enter('work')
  button('重置').click()
  await vi.waitFor(() => expect(editor().value).toBe(''))
  expect(mocks.cache.has(key)).toBe(false)
})

function respondWith(result: RunResult) {
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (event: { data: RunResult }) => void
      terminate() {}
      postMessage() {
        this.onmessage?.({ data: result })
      }
    },
  )
}

it('初始不展示用例，运行测试后只对照第一个失败结果，编辑即清除', async () => {
  respondWith({ status: 'failed', test: practice.tests[1], actual: '9' })
  await mount()
  expect(editor().value).toBe(initial)
  expect(root.textContent).not.toContain('测试用例')
  expect(root.querySelector('pre, .target, [role="status"]')).toBeNull()
  button('运行测试').click()
  await nextTick()
  expect(root.textContent).not.toContain('add(1, 2)')
  expect(root.querySelector('pre[aria-label="调用"]')?.textContent).toBe('add(1, 9)')
  expect(root.querySelector('pre[aria-label="期望结果"]')?.textContent).toBe('10')
  expect(root.querySelector('pre[aria-label="实际结果"]')?.textContent).toBe('9')
  expect(mocks.cache.has(key)).toBe(false)
  await enter('function add(a,b) { return a+b }')
  expect(root.querySelector('[role="status"]')).toBeNull()
})

it('测试全部通过只展示状态，不保存提交记录', async () => {
  respondWith({ status: 'passed' })
  await mount()
  button('运行测试').click()
  await nextTick()
  expect(root.querySelector('[role="status"]')?.textContent?.trim()).toBe('测试全部通过')
  expect(root.querySelector('pre')).toBeNull()
  expect(mocks.cache.has(key)).toBe(false)
})

it('运行出错只展示报错内容，无用例列表', async () => {
  respondWith({ status: 'error', error: 'add is not defined' })
  await mount()
  button('运行测试').click()
  await nextTick()
  expect(root.querySelector('pre')?.textContent).toBe('add is not defined')
  expect(root.textContent).not.toContain('add(1, 2)')
})

it('重置时光标落在模板空行，较长的失败调用按代码排版', async () => {
  expect(starterCursor(initial)).toBe(initial.indexOf('\n') + 1)
  expect(starterCursor('')).toBe(0)
  expect(
    await formatFailureCode(
      'new Promise(resolve => { const log = []; const f = add(1,2); resolve(log) })',
    ),
  ).toContain('\n  const log = []')
})

async function openQuestion(q: Question) {
  mocks.get.mockImplementation(async (path: string) =>
    path.endsWith('/categories') ? [] : { ...q, nextQuestionId: 13 },
  )
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ name: 'interview', path: '/interview', component: Interview }],
  })
  await router.push('/interview?questionId=12')
  app = createApp(Interview).use(router)
  app.mount(root)
  await vi.waitFor(() => expect(root.querySelector('h1')?.textContent).toBe(q.title))
}

it('手写题按设置展开答案，允许手动收起并在下一题重新应用默认值', async () => {
  mocks.cache.set(STORAGE_KEYS.INTERVIEW_SHOW_ANSWER, true)
  await openQuestion(question)
  await vi.waitFor(() => expect(editor()?.value).toBe(initial))
  expect(root.querySelector('.answer-section')).toBeTruthy()
  button('收起答案').click()
  await nextTick()
  expect(root.querySelector('.answer-section')).toBeNull()
  button('下一题').click()
  await vi.waitFor(() => expect(root.querySelector('.answer-section')).toBeTruthy())
})

it.each(['什么是闭包？', 'JS说输出 - 原型', '这段代码有什么问题？'])(
  '%s 只读题干和参考答案，没有手写入口和输出按钮',
  async (title) => {
    const codeSnippet = title.includes('闭包')
      ? null
      : { source: 'console.log(1)', language: 'javascript' }
    await openQuestion({ ...question, title, codeSnippet, practice: null })
    if (codeSnippet) {
      await vi.waitFor(() =>
        expect(root.querySelector('.question-code code')?.textContent).toBe(codeSnippet.source),
      )
    }
    expect(root.querySelector('.practice, .practice-action, textarea')).toBeNull()
    expect(button('手写练习')).toBeUndefined()
    expect(button('查看输出')).toBeUndefined()
    expect(root.querySelector('.answer-section')).toBeNull()
    button('查看参考答案').click()
    await nextTick()
    expect(root.querySelector('.answer-section')).toBeTruthy()
  },
)

it('未配置练习的手写题仍可作答，保留原题代码并留空编辑器', async () => {
  const codeSnippet = { source: 'add(1, 2)', language: 'javascript' }
  await openQuestion({ ...question, practice: null, codeSnippet })
  await vi.waitFor(() => expect(editor()?.value).toBe(''))
  expect(root.querySelector('.question-code code')?.textContent).toBe(codeSnippet.source)
})

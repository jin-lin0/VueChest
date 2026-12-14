// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import type { CodePractice, QuestionLink } from '@/types/interview'
import QuestionTraining from '../QuestionTraining.vue'
import { checkPractice, MAX_TESTS } from '../question-practice'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  confirm: vi.fn(),
}))
vi.mock('@/lib/request', () => ({ api: { get: mocks.get } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm: mocks.confirm }) }))
vi.mock('@/components/common/CodeEditor.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: ['label', 'modelValue'],
      emits: ['update:modelValue'],
      setup(props, { emit, expose }) {
        expose({ focus: vi.fn() })
        return () =>
          h('textarea', {
            'aria-label': props.label,
            value: props.modelValue,
            onInput: (event: Event) =>
              emit('update:modelValue', (event.target as HTMLTextAreaElement).value),
          })
      },
    }),
  }
})

const sum = { expression: 'add(1, 2)', expected: '3' }
const starter = 'function add(a,b) {}'
const first = { id: 1, title: '什么是闭包？' }
const second = { id: 2, title: '内存泄漏如何排查？' }
const followUps = ref<QuestionLink[]>([])
const practice = ref<CodePractice | null>(null)
let app: App
const field = (name: string) =>
  document.querySelector<HTMLTextAreaElement>('textarea[aria-label="' + name + '"]')!
async function click(name: string) {
  const target = Array.from(document.querySelectorAll('button')).find(
    (button) => button.getAttribute('aria-label') === name || button.textContent?.trim() === name,
  )
  if (!target) throw new Error('找不到按钮 ' + name)
  target.click()
  await nextTick()
}
async function input(name: string, text: string) {
  const target = field(name)
  target.value = text
  target.dispatchEvent(new Event('input'))
  await nextTick()
}
async function open(selector: string) {
  document.querySelector<HTMLButtonElement>('.training ' + selector)!.click()
  await nextTick()
  if (selector === '.practice-trigger')
    await vi.waitFor(() => expect(field('初始代码')).toBeTruthy())
}

beforeEach(() => {
  mocks.get.mockResolvedValue({
    questions: [
      { id: 3, title: '当前题目' },
      { ...first, answer: '可以访问外层作用域的变量' },
      {
        ...second,
        answer: '比较两次**堆快照**。',
        codeSnippet: { source: 'const cache = new Map()', language: 'javascript' },
        options: ['快照', '日志'],
        analysis: '关注未释放的对象',
      },
    ],
    totalPages: 1,
  })
  followUps.value = [first]
  practice.value = { mode: 'implement', starter, tests: [{ ...sum }] }
  const host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () =>
      h(QuestionTraining, {
        id: '3',
        followUps: followUps.value,
        practice: practice.value,
        'onUpdate:followUps': (links: QuestionLink[]) => (followUps.value = links),
        'onUpdate:practice': (value: CodePractice | null) => (practice.value = value),
      }),
  })
  app.mount(host)
})

afterEach(() => {
  app.unmount()
  document.body.replaceChildren()
  vi.clearAllMocks()
})

it('追问选择器排除本题，支持调整顺序并在应用后写入', async () => {
  await open('button')
  await vi.waitFor(() => expect(document.querySelectorAll('.picker-items li')).toHaveLength(2))
  expect(document.querySelector('.picker-items')?.textContent).not.toContain('当前题目')
  await click('添加追问 ' + second.title)
  expect(document.querySelector('.preview')).toBeNull()
  await click('上移追问 2')
  expect(followUps.value).toEqual([first])
  await click('应用')
  expect(followUps.value).toEqual([second, first])
})

it('点击条目只预览题干、代码和答案，切换预览及返回都不改变追问', async () => {
  await open('button')
  await vi.waitFor(() => expect(document.querySelectorAll('.question-title')).toHaveLength(2))
  await click(second.title)
  const preview = () => document.querySelector('.preview')
  expect(preview()?.querySelector('h3')?.textContent).toBe(second.title)
  expect(preview()?.textContent).toContain('关注未释放的对象')
  expect(preview()?.querySelectorAll('ol li')).toHaveLength(2)
  await vi.waitFor(() => {
    expect(preview()?.querySelector('strong')?.textContent).toBe('堆快照')
    expect(preview()?.querySelector('pre')?.textContent).toBe('const cache = new Map()')
  })
  await click(first.title)
  await vi.waitFor(() => expect(preview()?.textContent).toContain('可以访问外层作用域的变量'))
  expect(preview()?.querySelector('pre')).toBeNull()
  expect(preview()?.querySelector('[aria-label="添加当前追问"]')).toBeNull()
  expect(mocks.get).toHaveBeenCalledTimes(1)
  await click('返回列表')
  expect(preview()).toBeNull()
  await click('应用')
  expect(followUps.value).toEqual([first])
})

it('在预览中点击加号只添加一次，保留搜索框和列表位置', async () => {
  await open('button')
  await vi.waitFor(() => expect(document.querySelectorAll('.question-title')).toHaveLength(2))
  const search = document.querySelector<HTMLInputElement>('.question-search input')!
  search.value = '内存'
  search.dispatchEvent(new Event('input'))
  const list = document.querySelector<HTMLElement>('.picker-items')!
  list.scrollTop = 56
  await click(second.title)
  await click('添加当前追问')
  expect(document.querySelector('.preview')).toBeNull()
  expect(document.querySelector('.picker-items')).toBe(list)
  expect(search.value).toBe('内存')
  expect(list.scrollTop).toBe(56)
  expect(document.querySelectorAll('.linked-mark')).toHaveLength(2)
  await click('应用')
  expect(followUps.value).toEqual([first, second])
})

it('从已关联列表预览可重试加载详情，Esc 只退出预览', async () => {
  await open('button')
  await vi.waitFor(() => expect(document.querySelectorAll('.question-title')).toHaveLength(2))
  mocks.get
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ...first, answer: '闭包的答案' })
  document.querySelector<HTMLButtonElement>('.link-title')!.click()
  await vi.waitFor(() => expect(document.querySelector('.preview [role="alert"]')).toBeTruthy())
  await click('重试')
  await vi.waitFor(() =>
    expect(document.querySelector('.preview')?.textContent).toContain('闭包的答案'),
  )
  document
    .querySelector('.preview button')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true }))
  await nextTick()
  expect(document.querySelector('.preview')).toBeNull()
  expect(document.querySelector('.selection li')).toBeTruthy()
  await click('应用')
  expect(followUps.value).toEqual([first])
})

it('已关联 30 道时仍可预览，但不能添加', async () => {
  followUps.value = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, title: '题目' + i }))
  await nextTick()
  await open('button')
  await vi.waitFor(() => expect(document.querySelectorAll('.question-title')).toHaveLength(2))
  await click(second.title)
  expect(document.querySelector('.preview h3')?.textContent).toBe(second.title)
  expect(document.querySelector<HTMLButtonElement>('[aria-label="添加当前追问"]')?.disabled).toBe(
    true,
  )
  expect(document.querySelectorAll('.candidate button:disabled')).toHaveLength(2)
})

it('取消关联编辑不会修改题目', async () => {
  await open('button')
  await click('移除追问 1')
  await click('取消')
  expect(followUps.value).toEqual([first])
})

it('复制用例后可以独立修改、排序和删除，文本结果自动编码成 JSON 字符串', async () => {
  await open('.practice-trigger')
  expect(field('初始代码').value).toBe(starter)
  await click('用例 1')
  await click('复制用例')
  expect(field('调用表达式').value).toBe(sum.expression)
  await input('调用表达式', "add('1', '2')")
  await click('文本')
  await input('期望结果', '12')
  await click('上移用例')
  await click('用例 2')
  expect(field('期望结果').value).toBe('3')
  await click('添加用例')
  expect(field('调用表达式').value).toBe('')
  await click('删除用例')
  await click('用例 1')
  expect(field('期望结果').value).toBe('12')
  expect(practice.value?.tests).toEqual([sum])
  await click('应用')
  expect(practice.value?.tests).toEqual([{ expression: "add('1', '2')", expected: '"12"' }, sum])
})

it('应用时定位首个无效用例，修复后保留不同页签的修改', async () => {
  await open('.practice-trigger')
  await input('初始代码', '')
  await click('添加用例')
  await input('调用表达式', 'add(2, 3)')
  await input('期望结果', '[5')
  await click('初始代码')
  await click('应用')
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('JSON')
  expect(field('调用表达式').value).toBe('add(2, 3)')
  expect(practice.value?.starter).toBe(starter)
  await input('期望结果', '5')
  await click('应用')
  expect(practice.value?.starter).toBe('')
  expect(practice.value?.tests).toHaveLength(2)
})

it('取消练习编辑时丢弃变更', async () => {
  await open('.practice-trigger')
  await input('初始代码', 'changed')
  await click('用例 1')
  await input('调用表达式', 'add(2, 4)')
  await click('取消')
  expect(practice.value).toEqual({ mode: 'implement', starter, tests: [sum] })
})

it('达到用例上限时禁用新增和复制，删除后恢复', async () => {
  practice.value!.tests = Array.from({ length: MAX_TESTS }, () => ({ ...sum }))
  await nextTick()
  await open('.practice-trigger')
  await click('用例 1')
  const disabled = () =>
    document.querySelectorAll(
      'button[aria-label="添加用例"]:disabled,button[aria-label="复制用例"]:disabled',
    )
  expect(disabled()).toHaveLength(2)
  await click('删除用例')
  expect(disabled()).toHaveLength(0)
})

it('校验调用表达式语法并允许异步表达式', () => {
  const config: CodePractice = {
    mode: 'debug',
    starter: '',
    tests: [{ expression: 'Promise.resolve(1)', expected: '1' }],
  }
  expect(checkPractice(config)).toBeNull()
  config.tests.push({ expression: 'add(', expected: '3' })
  expect(checkPractice(config)).toMatchObject({ index: 1, field: 'expression' })
})

it('未配置时初始为空，可以直接创建第一条用例', async () => {
  practice.value = null
  await nextTick()
  await open('.practice-trigger')
  expect(field('初始代码').value).toBe('')
  await click('添加用例')
  await input('调用表达式', 'add(1, 2)')
  await input('期望结果', '3')
  await click('应用')
  expect(practice.value).toEqual({ mode: 'implement', starter: '', tests: [sum] })
})

it('移除配置前需要确认', async () => {
  await open('.practice-trigger')
  mocks.confirm.mockResolvedValueOnce(false)
  await click('移除配置')
  expect(practice.value?.starter).toBe(starter)
  mocks.confirm.mockResolvedValueOnce(true)
  await click('移除配置')
  expect(practice.value).toBeNull()
})

// @vitest-environment happy-dom
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { registerToastHost } from '@/composables/useToast'
import Toolbox from '../App.vue'
import { STORAGE } from '../textLibrary'
import { RULES_KEY } from '../scriptRules'

let app: App
async function mount(query: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/dev-toolbox', component: Toolbox }],
  })
  await router.push('/dev-toolbox?tool=' + query)
  const el = document.createElement('div')
  document.body.append(el)
  app = createApp(Toolbox)
  app.use(router)
  app.mount(el)
  await nextTick()
}
afterEach(() => {
  app.unmount()
  document.body.replaceChildren()
  localStorage.clear()
})
function find<T extends HTMLElement = HTMLElement>(selector: string) {
  const el = document.querySelector<T>(selector)
  if (!el) throw Error('找不到 ' + selector)
  return el
}
const pane = '.tool-pane:not([style*="display: none"]) '
const input = () => find<HTMLTextAreaElement>(pane + '.ce-ta:not([readonly])')
const result = () => find<HTMLTextAreaElement>(pane + '.ce-ta[readonly]').value
async function fill(el: HTMLTextAreaElement | HTMLInputElement, text: string) {
  el.value = text
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}
async function click(label: string, scope = pane) {
  const btn = Array.from(document.querySelectorAll<HTMLButtonElement>(scope + 'button')).find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  )
  if (!btn) throw Error('找不到 ' + label)
  btn.click()
  await nextTick()
}
const wait = <T>(fn: () => T) => vi.waitFor(fn, { timeout: 5000 })

it('侧栏无最近使用，可搜索并置顶单步，叠加操作并查看中间结果', async () => {
  await mount('text-transform')
  expect(document.querySelectorAll('.tb-tool-btn')).toHaveLength(17)
  expect(find('.tb-sidebar').textContent).not.toContain('最近使用')
  const search = find<HTMLInputElement>('.tb-search-input')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))
  await nextTick()
  expect(document.activeElement).toBe(search)
  await fill(search, '去重')
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await wait(() => expect(find(pane + '.steps').textContent).toContain('行去重'))
  await click('步骤设置')
  await click('置顶 行去重')
  expect(JSON.parse(localStorage.getItem('dev-toolbox:pinned')!)).toEqual(['unique-lines'])
  await fill(input(), 'b\na\nb')
  await wait(() => expect(result()).toBe('b\na'))
  await click('添加操作')
  await click('升序排列')
  await wait(() => expect(result()).toBe('a\nb'))
  await click('1. 行去重')
  expect(result()).toBe('b\na')
  await click('查看最终结果')
  expect(result()).toBe('a\nb')
  await click('步骤设置')
  await click('启用步骤')
  await wait(() => expect(result()).toBe('a\nb\nb'))
  await click('文本转换', '.tool-tabs ')
  expect(input().value).toBe('')
  await click('行去重', '.tool-tabs ')
  expect(input().value).toBe('b\na\nb')
})

it('加载本地 JS 预设只等待手动运行，开启隐私模式保留之前的历史', async () => {
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([
      { id: 'p', name: '本地', steps: [{ id: '1', operation: 'custom-js', ruleId: 'demo' }] },
    ]),
  )
  localStorage.setItem(
    RULES_KEY,
    JSON.stringify([{ id: 'demo', name: '示例', code: 'return input' }]),
  )
  localStorage.setItem(STORAGE.history, '[]')
  await mount('text-transform&preset=p')
  await wait(() => expect(find(pane + '.settings').textContent).toContain('示例'))
  await fill(input(), 'test')
  expect(find(pane + '.actions').textContent).not.toContain('实时转换')
  await click('更多操作')
  await click('隐私模式')
  await nextTick()
  expect(localStorage.getItem(STORAGE.history)).toBe('[]')
  expect(result()).toBe('')
  expect(localStorage.getItem(STORAGE.privacy)).toBe('1')
})

it('JS 规则弹窗内快捷键只格式化一次，取消编辑保留原规则', async () => {
  await mount('custom-js')
  await wait(() => expect(find(pane + '.settings').textContent).toContain('新增规则'))
  const dialog = '[role="dialog"][aria-label="JavaScript 规则"] '
  await click('新增规则')
  const name = find<HTMLInputElement>(dialog + 'input')
  const code = find<HTMLTextAreaElement>(dialog + 'textarea')
  expect(find<HTMLLabelElement>(dialog + 'label[for]').htmlFor).toBe(code.id)
  await fill(name, '清理空白')
  await fill(code, 'return    input.trim()')
  const addToast = vi.fn()
  registerToastHost({ addToast, removeToast: vi.fn() })
  addToast.mockClear()
  try {
    code.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true, cancelable: true }),
    )
    await wait(() => expect(code.value.trim()).toBe('return input.trim()'))
    expect(addToast).toHaveBeenCalledTimes(1)
  } finally {
    registerToastHost(null)
  }
  await click('保存规则', dialog)
  await wait(() => expect(document.querySelector(dialog)).toBeNull())
  const saved = localStorage.getItem(RULES_KEY)!
  expect(JSON.parse(saved)[0].name).toBe('清理空白')
  await click('编辑规则')
  await fill(find<HTMLInputElement>(dialog + 'input'), '未保存')
  await click('取消', dialog)
  await wait(() => expect(document.querySelector(dialog)).toBeNull())
  expect(localStorage.getItem(RULES_KEY)).toBe(saved)
})

it('同一标签往返编辑和 Schema 校验会共用 JSON 并刷新结果', async () => {
  await mount('json')
  await wait(() => input())
  await fill(input(), '{"a":1}')
  await wait(() => expect(JSON.parse(result())).toEqual({ a: 1 }))
  await click('Schema 校验')
  await wait(() =>
    expect(document.querySelectorAll(pane + '.ce-ta:not([readonly])')).toHaveLength(2),
  )
  const data = document.querySelectorAll<HTMLTextAreaElement>(pane + '.ce-ta:not([readonly])')[1]
  expect(data.value).toBe('{"a":1}')
  await fill(data, '{"a":2}')
  await click('编辑')
  await wait(() => expect(JSON.parse(result())).toEqual({ a: 2 }))
})

it('双向转换时使用上次输出作为新输入', async () => {
  await mount('json-csv')
  await wait(() => input())
  await fill(input(), '[{"id":"007","qty":2}]')
  await wait(() => expect(result()).toBe('id,qty\n007,2'))
  await click('交换格式')
  expect(input().value).toBe('id,qty\n007,2')
  await wait(() => expect(JSON.parse(result())).toEqual([{ id: '007', qty: 2 }]))
})

it('旧预设可批量处理文件，抽屉关闭后仍能下载结果', async () => {
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'trim', name: '整理', steps: [{ id: '1', operation: 'trim-lines' }] }]),
  )
  await mount('pipeline&preset=trim')
  await wait(() => expect(find(pane + '.steps').textContent).toContain('逐行去空格'))
  await click('更多操作')
  await click('批量处理')
  const picker = await wait(() => find<HTMLInputElement>('.batch-card input[type=file]'))
  Object.defineProperty(picker, 'files', {
    value: [new File([' a '], 'a.txt'), new File([' b '], 'b.txt')],
  })
  picker.dispatchEvent(new Event('change'))
  await wait(() => expect(find('.batch-summary').textContent).toContain('2 成功'))
  await click('关闭', '[role=dialog] ')
  await wait(() => expect(document.querySelector('[role=dialog]')).toBeNull())
  await click('更多操作')
  await click('批量处理')
  await wait(() => expect(find('.download-batch').textContent).toContain('ZIP'))
  expect(document.querySelectorAll('.batch-result-list li')).toHaveLength(2)
  expect(localStorage.getItem(STORAGE.history)).toBeNull()
})

it('手动运行记录可恢复输入和结果，导入文件不改动原标签', async () => {
  localStorage.setItem('dev-toolbox:realtime', '0')
  await mount('unique-lines')
  await wait(() => input())
  await fill(input(), '一\n一\n二')
  await click('运行')
  await wait(() => expect(result()).toBe('一\n二'))
  await click('清空输入')
  await click('更多操作')
  await click('运行记录')
  const record = await wait(() => find<HTMLButtonElement>('.history-main'))
  record.click()
  await wait(() => expect(result()).toBe('一\n二'))
  expect(input().value).toBe('一\n一\n二')
  const picker = find<HTMLInputElement>('.tb-header input[type=file]')
  Object.defineProperty(picker, 'files', { value: [new File(['other'], 'other.txt')] })
  picker.dispatchEvent(new Event('change'))
  await wait(() => expect(input().value).toBe('other'))
  await click('运行')
  await wait(() => expect(result()).toBe('other'))
  expect(JSON.parse(localStorage.getItem(STORAGE.history)!)).toHaveLength(1)
  await click('行去重', '.tool-tabs ')
  expect(input().value).toBe('一\n一\n二')
})

it('自动识别 CSV 时忽略引号内的标点，按分号拆列', async () => {
  await mount('format')
  await wait(() => input())
  await fill(input(), '"id,number";name\n7;测试')
  await wait(() => expect(JSON.parse(result())).toEqual([{ 'id,number': 7, name: '测试' }]))
})

it('默认收起操作和辅助菜单，可以跨分类搜索、键盘添加和取消', async () => {
  await mount('text-transform')
  await wait(() => input())
  const has = (title: string) =>
    Array.from(document.querySelectorAll(pane + 'button')).some(
      (b) => b.textContent?.trim() === title,
    )
  expect(has('行去重')).toBe(false)
  expect(has('批量处理')).toBe(false)
  expect(has('运行')).toBe(false)
  await click('添加操作')
  const search = find<HTMLInputElement>(pane + 'input[aria-label=搜索操作]')
  expect(document.activeElement).toBe(search)
  await fill(search, 'base64')
  expect(document.querySelectorAll(pane + '[role=option]')).toHaveLength(2)
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  search.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }),
  )
  await nextTick()
  expect(document.querySelector(pane + '.steps')).toBeNull()
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await nextTick()
  expect(find(pane + '.steps').textContent).toContain('Base64 解码')
  expect(find(pane + '.settings').textContent).toContain('URL-safe')
  expect(document.querySelector(pane + '[role=dialog]')).toBeNull()
  await click('添加操作')
  find(pane + 'input[aria-label=搜索操作]').dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  )
  await nextTick()
  expect(document.querySelector(pane + '[role=dialog]')).toBeNull()
  expect(document.activeElement?.textContent?.trim()).toBe('添加操作')
  await click('实时转换')
  expect(has('运行')).toBe(true)
})
it('添加带参数的操作后只显示相关配置，更多结果操作能直接复用输出', async () => {
  await mount('text-transform')
  await wait(() => input())
  await click('添加操作')
  await click('清理与替换')
  await click('查找替换')
  await fill(find<HTMLInputElement>(pane + '[aria-label="匹配内容"]'), 'A')
  await fill(find<HTMLInputElement>(pane + '[aria-label="替换为"]'), 'B')
  await fill(input(), 'A1')
  await wait(() => expect(result()).toBe('B1'))
  await click('更多结果操作')
  await click('用结果替换输入')
  expect(input().value).toBe('B1')
  expect(document.querySelector(pane + '.steps')).toBeNull()
})

it('实时转换仅在主动运行后写入记录，隐私模式会隐藏记录入口', async () => {
  await mount('uppercase')
  await wait(() => input())
  await fill(input(), 'test')
  await wait(() => expect(result()).toBe('TEST'))
  expect(localStorage.getItem(STORAGE.history)).toBeNull()
  await click('更多操作')
  await click('运行并记录')
  await wait(() =>
    expect(JSON.parse(localStorage.getItem(STORAGE.history)!)[0].output).toBe('TEST'),
  )
  await click('更多操作')
  await click('隐私模式')
  await click('更多操作')
  expect(find(pane + '.actions').textContent).not.toContain('运行记录')
  expect(find(pane + '.actions').textContent).not.toContain('运行并记录')
  expect(find(pane + '[aria-label="隐私模式已开启"]')).toBeTruthy()
})

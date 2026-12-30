// @vitest-environment happy-dom
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { registerToastHost } from '@/composables/useToast'
import { useConfirmController } from '@/composables/useConfirm'
import Toolbox from '../App.vue'
import { STORAGE } from '../textLibrary'
import * as customOperations from '../customOperations'
import { availableModules } from '../operationModules'
import * as common from '@/utils/common'
import * as analysis from '../analysis'
import { inspectRegex } from '../regex'
import { compareText } from '../compare'
import { utf8ToBase64 } from '@/utils/devtoolbox'
import { encodePipeline } from '../pipeline'
import { newStep, type PipelineOperation } from '../operations'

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
  return router
}
afterEach(() => {
  app.unmount()
  vi.restoreAllMocks()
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
const intermediate = () =>
  find<HTMLTextAreaElement>(pane + '.editor:last-child .ce-ta:not([readonly])')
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

async function press(el: Element, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  el.dispatchEvent(event)
  await nextTick()
  return event.defaultPrevented
}

it('搜索方向键循环、变更关键词复位，输入法确认不跳转，回车将焦点交给当前编辑器', async () => {
  const router = await mount('json')
  await wait(() => input())
  const search = find<HTMLInputElement>('.tb-search-input')
  search.focus()
  const active = () => document.getElementById(search.getAttribute('aria-activedescendant') || '')
  await fill(search, 'base64')
  expect(active()?.textContent).toContain('Base64 编码')
  expect(await press(search, 'ArrowDown', { isComposing: true })).toBe(false)
  expect(active()?.textContent).toContain('Base64 编码')
  await press(search, 'ArrowUp')
  expect(active()?.textContent).toContain('图片 Base64')
  await press(search, 'ArrowDown')
  await press(search, 'ArrowDown')
  expect(active()?.textContent).toContain('Base64 解码')
  expect(await press(search, 'Enter', { isComposing: true })).toBe(false)
  expect(document.activeElement).toBe(search)
  expect(router.currentRoute.value.query.tool).toBe('json')
  await fill(search, '不存在的工具')
  expect(search.hasAttribute('aria-activedescendant')).toBe(false)
  await press(search, 'Enter')
  expect(router.currentRoute.value.query.tool).toBe('json')
  await fill(search, '时间戳')
  expect(active()?.querySelector('button')?.title).toBe('时间戳 · 时间工具')
  await fill(search, 'base64')
  await press(search, 'ArrowDown')
  await press(search, 'Enter')
  await wait(() => expect(router.currentRoute.value.query.operation).toBe('base64-decode'))
  await wait(() => expect(document.activeElement === input()).toBe(true))
  expect(search.value).toBe('')
  expect(find(pane + '.step').textContent).toContain('Base64 解码')
})

it('空搜索时可按键跨组移动，跳过已收起分组，置顶排序保留焦点', async () => {
  localStorage.setItem('dev-toolbox:pinned', '["op:uppercase","json"]')
  localStorage.setItem('dev-toolbox:collapsed', '["文本与数据"]')
  await mount('json')
  const search = find<HTMLInputElement>('.tb-search-input')
  search.focus()
  await press(search, 'ArrowDown')
  const first = find('.tb-tool-btn')
  expect(document.activeElement).toBe(first)
  await press(first, 'ArrowDown', { altKey: true })
  expect(document.activeElement).toBe(first)
  expect(localStorage.getItem('dev-toolbox:pinned')).toBe('["json","op:uppercase"]')
  await press(first, 'ArrowDown')
  expect(document.activeElement?.textContent).toBe('时间工具')
  await press(document.activeElement!, 'End')
  expect(document.activeElement?.textContent).toBe('二维码')
  await press(document.activeElement!, 'Home')
  expect(document.activeElement?.textContent).toBe('JSON 查看与校验')
  await press(document.activeElement!, 'ArrowUp')
  expect(document.activeElement).toBe(search)
})

it('抽屉中 Esc 先清空搜索再退出，输入法取消时保留查询', async () => {
  await mount('json')
  await click('打开工具列表', '.tb-header ')
  const search = await wait(() => find<HTMLInputElement>('.vc-drawer .tb-search-input'))
  await fill(search, '预设')
  await press(search, 'Escape', { isComposing: true })
  expect(search.value).toBe('预设')
  await press(search, 'Escape')
  expect(search.value).toBe('')
  expect(document.activeElement).toBe(search)
  expect(search.isConnected).toBe(true)
  await press(search, 'Escape')
  await wait(() => expect(search.isConnected).toBe(false))
})

async function addOperation(label: string) {
  await click('添加操作')
  await fill(find<HTMLInputElement>(pane + '[aria-label=搜索操作]'), label)
  await click(label)
}

async function choose(label: string, choice: string) {
  const trigger = find(pane + '[role=combobox][aria-label="' + label + '"]')
  trigger.click()
  await nextTick()
  const option = Array.from(
    document
      .getElementById(trigger.getAttribute('aria-controls')!)!
      .querySelectorAll<HTMLElement>('[role=option]'),
  ).find((el) => el.textContent?.trim() === choice)
  if (!option) throw Error('找不到选项 ' + choice)
  option.click()
  await nextTick()
}

async function mountSteps(...operations: PipelineOperation[]) {
  const plan = encodePipeline(operations.map(newStep))
  await mount('text-transform&p=' + plan)
  await wait(() => input())
  await click('分步执行')
}

it('侧栏搜索可直接打开单个操作，置顶后可叠加操作并查看中间结果', async () => {
  localStorage.setItem(
    'dev-toolbox:pinned',
    JSON.stringify(['unique-lines', 'text-transform', 'base64-decode']),
  )
  await mount('json')
  expect(document.querySelectorAll('.tb-tool-btn')).toHaveLength(10)
  expect(find('.tb-sidebar').textContent).not.toContain('最近使用')
  expect(JSON.parse(localStorage.getItem('dev-toolbox:pinned')!)).toEqual(['text-transform'])
  const search = find<HTMLInputElement>('.tb-search-input')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))
  await nextTick()
  expect(document.activeElement).toBe(search)
  await fill(search, '去重')
  expect(document.querySelectorAll('.tb-tool-btn')).toHaveLength(1)
  expect(find('.tb-tool-btn').textContent).toContain('行去重')
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await wait(() => expect(find(pane + '.step').textContent).toContain('行去重'))
  await click('置顶到侧栏 行去重')
  expect(find('.tb-row.current').textContent).toContain('行去重')
  expect(JSON.parse(localStorage.getItem('dev-toolbox:pinned')!)).toEqual([
    'op:unique-lines',
    'text-transform',
  ])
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
  await click('JSON 查看与校验', '.tool-tabs ')
  expect(input().value).toBe('')
  await click('行去重', '.tb-sidebar ')
  expect(input().value).toBe('b\na\nb')
})

it('加载本地 JS 预设只等待手动运行，开启隐私模式保留之前的历史', async () => {
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'p', name: '本地', steps: [{ id: '1', operation: 'js:demo' }] }]),
  )
  localStorage.setItem(
    STORAGE.operations,
    JSON.stringify([{ id: 'js:demo', name: '示例', code: 'return input' }]),
  )
  localStorage.setItem(STORAGE.history, '[]')
  await mount('text-transform&preset=p')
  await wait(() => expect(find(pane + '.steps').textContent).toContain('示例'))
  await fill(input(), 'test')
  expect(find(pane + '.actions').textContent).not.toContain('实时转换')
  await click('更多操作')
  await click('隐私模式')
  await nextTick()
  expect(localStorage.getItem(STORAGE.history)).toBe('[]')
  expect(result()).toBe('')
  expect(localStorage.getItem(STORAGE.privacy)).toBe('1')
})

it('操作面板直接创建并添加 JS，快捷键仅格式化一次，取消编辑保留原代码', async () => {
  await mount('text-transform')
  await wait(() => input())
  await click('添加操作')
  await click('新建 JS 操作')
  const dialog = '[role="dialog"][aria-modal=true] '
  const name = await wait(() => find<HTMLInputElement>(dialog + 'input'))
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
  await click('保存并添加', dialog)
  await wait(() => expect(document.querySelector(dialog)).toBeNull())
  const saved = localStorage.getItem(STORAGE.operations)!
  expect(JSON.parse(saved)[0].name).toBe('清理空白')
  expect(find(pane + '.steps').textContent).toContain('1. 清理空白')
  expect(find(pane + '.settings').textContent).not.toMatch(/规则|选择操作/)
  await click('添加操作')
  await click('编辑操作 清理空白')
  await wait(() => find(dialog))
  await fill(find<HTMLInputElement>(dialog + 'input'), '未保存')
  await click('取消', dialog)
  await wait(() => expect(document.querySelector(dialog)).toBeNull())
  expect(localStorage.getItem(STORAGE.operations)).toBe(saved)
})

it('导出菜单按实际依赖复制安装命令、函数和独立 JS，内置源码只读', async () => {
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
  const download = vi.spyOn(common, 'downloadFile').mockImplementation(() => {})
  await mount('text-transform&operation=format-json-csv')
  await wait(() => input())
  await click('查看代码')
  const dialog = '[role=dialog][aria-modal=true] '
  const deps = await wait(() => find(dialog + '[aria-label="内置 npm 依赖"]'))
  expect(deps.textContent).toBe('core-js-pure · papaparse')
  expect(find(dialog).textContent).not.toMatch(/复制安装命令|可用依赖/)
  await click('导出', dialog)
  await click('复制安装命令', dialog)
  expect(copy).toHaveBeenLastCalledWith('pnpm add core-js-pure papaparse')
  expect(find(dialog).textContent).not.toContain('复制安装命令')
  await click('导出', dialog)
  await click('复制函数', dialog)
  const fn = copy.mock.calls.at(-1)![0]
  expect(fn).toContain('async function transform(input)')
  expect(fn).not.toMatch(/__load|detectFormat|export \{/)
  await click('导出', dialog)
  await click('下载 JS', dialog)
  expect(download).toHaveBeenCalledWith(
    'JSON → CSV.mjs',
    fn + '\n\nexport { transform }\n',
    'text/javascript',
  )
  await click('另存为自定义操作', dialog)
  const code = find<HTMLTextAreaElement>(dialog + 'textarea')
  const original = code.value
  await click('可用依赖', dialog)
  await click('定位导入 papaparse', dialog)
  expect(code.value).toBe(original)
  expect(code.value.slice(code.selectionStart, code.selectionEnd)).toBe("import('papaparse')")
})

it('可用依赖按用途和包名搜索，支持键盘、输入法、插入和定位已有导入', async () => {
  await mount('text-transform')
  await wait(() => input())
  await click('添加操作')
  await click('新建 JS 操作')
  const dialog = '[role=dialog][aria-modal=true] '
  const code = await wait(() => find<HTMLTextAreaElement>(dialog + 'textarea'))
  await click('导出', dialog)
  expect(find(dialog).textContent).not.toContain('复制安装命令')
  await click('导出', dialog)
  await click('可用依赖', dialog)
  const search = find<HTMLInputElement>(dialog + '[aria-label=搜索依赖]')
  expect(document.querySelectorAll(dialog + '[role=option]')).toHaveLength(availableModules.length)
  await fill(search, '不存在')
  await press(search, 'Enter')
  expect(find(dialog + '[role=status]').textContent).toBe('未找到依赖')
  await fill(search, 'HTML')
  await press(search, 'ArrowDown')
  expect(find(dialog + '[role=option][aria-selected=true]').textContent).toContain('entities')
  await fill(search, '命名转换')
  await press(search, 'Enter', { isComposing: true })
  expect(code.value).toBe('return input')
  await press(search, 'Enter')
  await wait(() => expect(document.activeElement).toBe(code))
  const statement = "import * as changeCase from 'change-case'"
  expect(code.value).toBe(statement + '\nreturn input')
  await wait(() => expect(find(dialog + '.dependencies').textContent).toBe('change-case'))
  await click('可用依赖', dialog)
  await fill(find<HTMLInputElement>(dialog + '[aria-label=搜索依赖]'), 'CHANGE-CASE')
  await click('定位导入 change-case', dialog)
  expect(code.value.slice(code.selectionStart, code.selectionEnd)).toBe(statement)
  expect(code.value).toBe(statement + '\nreturn input')
  await click('可用依赖', dialog)
  await press(find(dialog + '[aria-label=搜索依赖]'), 'Escape')
  expect(document.activeElement).toBe(find(dialog + '.module-trigger'))
  expect(code.isConnected).toBe(true)
})

it('不支持的包在试运行和保存时提示，修正后仍可导出和保存', async () => {
  await mount('text-transform')
  await wait(() => input())
  await click('添加操作')
  await click('新建 JS 操作')
  const dialog = '[role=dialog][aria-modal=true] '
  const code = await wait(() => find<HTMLTextAreaElement>(dialog + 'textarea'))
  await fill(find<HTMLInputElement>(dialog + '.name-field input'), '调整日期')
  await fill(code, "import dayjs from 'dayjs'\nreturn dayjs(input)")
  await click('试运行', dialog)
  await wait(() =>
    expect(find(dialog + '[role=alert]').textContent).toContain('站内不支持导入“dayjs”'),
  )
  await fill(code, "import * as yaml from 'js-yaml'\nreturn await import('other')")
  await click('保存并添加', dialog)
  await wait(() =>
    expect(find(dialog + '[role=alert]').textContent).toContain('站内不支持导入“other”'),
  )
  expect(localStorage.getItem(STORAGE.operations)).toBeNull()
  await click('导出', dialog)
  expect(find(dialog).textContent).not.toContain('复制安装命令')
  await click('导出', dialog)
  await fill(code, "import * as yaml from 'js-yaml'\nreturn yaml.dump(input)")
  expect(document.querySelector(dialog + '[role=alert]')).toBeNull()
  await wait(() => find(dialog + '.dependencies'))
  await click('导出', dialog)
  expect(find(dialog).textContent).toContain('复制安装命令')
  await click('导出', dialog)
  await click('保存并添加', dialog)
  await wait(() => expect(document.querySelector(dialog)).toBeNull())
  expect(JSON.parse(localStorage.getItem(STORAGE.operations)!)[0].code).toBe(code.value)
})

it('JSON 查看与校验保留树形提取和共享输入，不再重复提供文本转换', async () => {
  await mount('json')
  await wait(() => input())
  await fill(input(), '{"a":1}')
  await wait(() => expect(find(pane + '.json-tree').textContent).toContain('a1'))
  expect(find(pane + '.json-app').textContent).not.toMatch(/格式化|压缩|转义/)
  await click('Schema 校验')
  await wait(() =>
    expect(document.querySelectorAll(pane + '.ce-ta:not([readonly])')).toHaveLength(2),
  )
  const data = document.querySelectorAll<HTMLTextAreaElement>(pane + '.ce-ta:not([readonly])')[1]
  expect(data.value).toBe('{"a":1}')
  await fill(data, '{"a":2}')
  await click('树形查看')
  await wait(() => expect(find(pane + '.json-tree').textContent).toContain('a2'))
  await click('提取', pane + '.json-row:last-child ')
  await wait(() => expect(input().value).toBe('2'))
  await click('JSON 查看与校验', '.tool-tabs ')
  expect(input().value).toBe('{"a":2}')
})

it('搜索格式方向可直接置顶、跨标签复用，重新打开时仍使用同一组输入和输出格式', async () => {
  const router = await mount('json')
  await wait(() => input())
  const search = find<HTMLInputElement>('.tb-search-input')
  await fill(search, 'json 转 csv')
  expect(document.querySelectorAll('.tb-tool-btn')).toHaveLength(1)
  await click('置顶 JSON → CSV', '.tb-sidebar ')
  expect(localStorage.getItem('dev-toolbox:pinned')).toBe('["op:format-json-csv"]')
  find('.tb-tool-btn').click()
  await wait(() => expect(find(pane + '.step').textContent).toContain('JSON → CSV'))
  await fill(input(), '[{"name":"北京"}]')
  await wait(() => expect(result()).toBe('name\n北京'))
  expect(router.currentRoute.value.query).toEqual({
    tool: 'text-transform',
    operation: 'format-json-csv',
  })
  expect(find(pane + '[aria-label="取消置顶 JSON → CSV"]').getAttribute('aria-pressed')).toBe(
    'true',
  )
  await click('文本转换', '.tb-sidebar ')
  await wait(() => expect(router.currentRoute.value.query.operation).toBeUndefined())
  await addOperation('CSV → JSON')
  await click('置顶到侧栏 CSV → JSON')
  await fill(input(), 'id,name\n1,上海')
  await wait(() => expect(JSON.parse(result())).toEqual([{ id: 1, name: '上海' }]))
  await click('JSON → CSV', '.tb-sidebar ')
  expect(input().value).toBe('[{"name":"北京"}]')
  await wait(() => expect(router.currentRoute.value.query.operation).toBe('format-json-csv'))
  app.unmount()
  document.body.replaceChildren()
  await mount('text-transform&operation=format-json-csv')
  await wait(() => expect(find(pane + '.step').textContent).toContain('JSON → CSV'))
  expect(find('.tb-row.current').textContent).toBe('JSON → CSV')
  await click('CSV → JSON', '.tb-sidebar ')
  await wait(() => expect(find(pane + '.step').textContent).toContain('CSV → JSON'))
})

it('交换直达格式同步标签和地址，原方向置顶可独立重开，不覆盖反向转换的结果', async () => {
  localStorage.setItem('dev-toolbox:pinned', '["op:format-json-csv","op:format-csv-json"]')
  const router = await mount('text-transform&operation=format-json-csv')
  await wait(() => input())
  await fill(input(), '[{"id":7}]')
  await wait(() => expect(result()).toBe('id\n7'))
  await click('交换格式')
  await wait(() => expect(router.currentRoute.value.query.operation).toBe('format-csv-json'))
  expect(find('.tool-tabs .selected').textContent).toBe('CSV → JSON')
  expect(find('.tb-row.current').textContent).toBe('CSV → JSON')
  expect(input().value).toBe('id\n7')
  await wait(() => expect(JSON.parse(result())).toEqual([{ id: 7 }]))
  await wait(() => expect(JSON.parse(localStorage.getItem(STORAGE.input)!)?.text).toBe('id\n7'))
  await click('JSON → CSV', '.tb-sidebar ')
  await wait(() => expect(find(pane + '.step').textContent).toContain('JSON → CSV'))
  expect(document.querySelectorAll('.tool-tabs > div')).toHaveLength(2)
  expect(input().value).toBe('[{"id":7}]')
  await wait(() => expect(result()).toBe('id\n7'))
  await click('CSV → JSON', '.tb-sidebar ')
  expect(input().value).toBe('id\n7')
  expect(JSON.parse(result())).toEqual([{ id: 7 }])
})

it('直达草稿仅在同一入口恢复，格式换向和快速切换不会串用输入', async () => {
  localStorage.setItem(
    'dev-toolbox:pinned',
    '["op:format-json-csv","op:format-csv-json","op:uppercase"]',
  )
  await mount('text-transform&operation=format-json-csv')
  await wait(() => input())
  await fill(input(), '[{"id":"007"}]')
  await wait(() => expect(result()).toBe('id\n007'))
  await click('交换格式')
  await click('JSON → CSV', '.tb-sidebar ')
  await wait(() => expect(input().value).toBe('[{"id":"007"}]'))
  await click('CSV → JSON', '.tb-sidebar ')
  expect(input().value).toBe('id\n007')
  await fill(input(), 'id\n88')
  app.unmount()
  document.body.replaceChildren()
  await mount('text-transform&operation=format-csv-json')
  await wait(() => expect(input().value).toBe('id\n88'))
  await wait(() => expect(JSON.parse(result())).toEqual([{ id: 88 }]))
  await click('JSON → CSV', '.tb-sidebar ')
  expect(input().value).toBe('')
  await click('转大写', '.tb-sidebar ')
  expect(input().value).toBe('')
})

it('连续编辑不同标签，离开页面和卸载时只保存最后编辑的预设草稿', async () => {
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'demo', name: '整理', steps: [newStep('uppercase')] }]),
  )
  localStorage.setItem('dev-toolbox:pinned', '["preset:demo","op:uppercase"]')
  await mount('text-transform&preset=demo')
  await wait(() => input())
  await fill(input(), 'one')
  await click('转大写', '.tb-sidebar ')
  expect(input().value).toBe('')
  await fill(input(), 'two')
  await click('整理', '.tb-sidebar ')
  expect(input().value).toBe('one')
  await fill(input(), 'three')
  window.dispatchEvent(new Event('pagehide'))
  expect(JSON.parse(localStorage.getItem(STORAGE.input)!)).toEqual({
    id: 'preset:demo',
    text: 'three',
  })
  await click('转大写', '.tb-sidebar ')
  await fill(input(), 'four')
  await click('整理', '.tb-sidebar ')
  await fill(input(), 'five')
  app.unmount()
  document.body.replaceChildren()
  await mount('text-transform&preset=demo')
  await wait(() => expect(input().value).toBe('five'))
  await click('转大写', '.tb-sidebar ')
  expect(input().value).toBe('')
})

async function deletePreset(name: string) {
  await click('预设')
  await wait(() => find('.preset-apply'))
  await click('删除预设：' + name, '.preset-row ')
  await click('关闭', '[role=dialog] ')
  await wait(() => expect(document.querySelector('[role=dialog]')).toBeNull())
}

it('快速编辑后删除预设，保留可编辑的标签副本，不覆盖普通入口的草稿', async () => {
  const original = { id: 'text-transform', text: '普通草稿' }
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'demo', name: '整理', steps: [newStep('uppercase')] }]),
  )
  localStorage.setItem('dev-toolbox:pinned', '["preset:demo"]')
  const router = await mount('text-transform')
  await wait(() => input())
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    await fill(input(), original.text)
    await click('整理', '.tb-sidebar ')
    await fill(input(), 'before')
    await deletePreset('整理')
  } finally {
    vi.useRealTimers()
  }
  await wait(() => expect(router.currentRoute.value.query.preset).toBeUndefined())
  expect(input().value).toBe('before')
  expect(find('.tool-tabs .selected').textContent).toBe('整理 · 草稿')
  window.dispatchEvent(new Event('pagehide'))
  expect(JSON.parse(localStorage.getItem(STORAGE.input)!)).toEqual(original)
  await fill(input(), 'after')
  await wait(() => expect(result()).toBe('AFTER'))
  await click('文本转换', '.tb-sidebar ')
  expect(input().value).toBe(original.text)
  await click('整理 · 草稿', '.tool-tabs ')
  expect(input().value).toBe('after')
  app.unmount()
  document.body.replaceChildren()
  await mount('text-transform')
  await wait(() => expect(input().value).toBe(original.text))
})

it('后台预设被删除不会抢占其他标签待保存的草稿，退出隐私模式也不写入副本', async () => {
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'demo', name: '整理', steps: [newStep('uppercase')] }]),
  )
  localStorage.setItem(STORAGE.input, JSON.stringify({ id: 'preset:demo', text: '旧输入' }))
  await mount('text-transform&preset=demo')
  await wait(() => expect(input().value).toBe('旧输入'))
  await click('文本转换', '.tb-sidebar ')
  await fill(input(), '最新输入')
  await deletePreset('整理')
  window.dispatchEvent(new Event('pagehide'))
  expect(JSON.parse(localStorage.getItem(STORAGE.input)!)).toEqual({
    id: 'text-transform',
    text: '最新输入',
  })
  await click('整理 · 草稿', '.tool-tabs ')
  expect(input().value).toBe('旧输入')
  await click('更多操作')
  await click('隐私模式')
  await fill(input(), '临时输入')
  await click('更多操作')
  await click('隐私模式')
  window.dispatchEvent(new Event('pagehide'))
  expect(localStorage.getItem(STORAGE.input)).toBeNull()
  await click('文本转换', '.tb-sidebar ')
  expect(input().value).toBe('最新输入')
})

it('删除自定义操作清除对应的本地草稿，替换缺失步骤后仍在原标签处理', async () => {
  localStorage.setItem(
    STORAGE.operations,
    JSON.stringify([{ id: 'js:demo', name: '摘取', code: 'return input' }]),
  )
  localStorage.setItem('dev-toolbox:pinned', '["op:js:demo"]')
  localStorage.setItem(STORAGE.input, JSON.stringify({ id: 'op:js:demo', text: 'before' }))
  const router = await mount('text-transform&operation=js:demo')
  await wait(() => expect(input().value).toBe('before'))
  await click('添加操作')
  await click('我的操作')
  await click('删除操作 摘取')
  useConfirmController().handleConfirm()
  await wait(() => expect(router.currentRoute.value.query.operation).toBeUndefined())
  expect(localStorage.getItem('dev-toolbox:pinned')).toBe('[]')
  expect(find('.tool-tabs .selected').textContent).toBe('摘取 · 草稿')
  expect(input().value).toBe('before')
  expect(localStorage.getItem(STORAGE.input)).toBeNull()
  await click('替换此步骤')
  await fill(find<HTMLInputElement>(pane + '[aria-label=搜索操作]'), '转大写')
  await click('转大写')
  await fill(input(), 'after')
  await wait(() => expect(result()).toBe('AFTER'))
  window.dispatchEvent(new Event('pagehide'))
  expect(localStorage.getItem(STORAGE.input)).toBeNull()
  await click('文本转换', '.tb-sidebar ')
  expect(input().value).toBe('')
})

it('关闭标签后删除预设，同样清理该入口已保存的草稿', async () => {
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'demo', name: '整理', steps: [newStep('uppercase')] }]),
  )
  await mount('text-transform&preset=demo')
  await wait(() => input())
  await fill(input(), '已保存')
  window.dispatchEvent(new Event('pagehide'))
  await click('关闭 整理', '.tool-tabs ')
  await wait(() => expect(input().value).toBe(''))
  await deletePreset('整理')
  expect(localStorage.getItem(STORAGE.input)).toBeNull()
})

it('打开含隐私步骤的分享链接，不读取或清除普通入口的草稿', async () => {
  const original = { id: 'text-transform', text: '普通草稿' }
  localStorage.setItem(STORAGE.input, JSON.stringify(original))
  const plan = encodePipeline([newStep('trim-lines'), newStep('curl')])
  await mount('text-transform&p=' + plan)
  await wait(() => find(pane + '[aria-label="隐私模式已开启"]'))
  expect(input().value).toBe('')
  await fill(input(), '临时输入')
  window.dispatchEvent(new Event('pagehide'))
  expect(JSON.parse(localStorage.getItem(STORAGE.input)!)).toEqual(original)
  await click('文本转换', '.tb-sidebar ')
  expect(input().value).toBe(original.text)
})

it('开启隐私模式清除换向前的草稿，关掉后不保存后台标签的内容', async () => {
  localStorage.setItem('dev-toolbox:pinned', '["op:format-json-csv","op:format-csv-json"]')
  await mount('text-transform&operation=format-json-csv')
  await wait(() => input())
  await fill(input(), '[{"id":7}]')
  await wait(() => expect(result()).toBe('id\n7'))
  await click('交换格式')
  await click('更多操作')
  await click('隐私模式')
  window.dispatchEvent(new Event('pagehide'))
  expect(localStorage.getItem(STORAGE.input)).toBeNull()
  await click('文本转换', '.tb-sidebar ')
  expect(input().value).toBe('')
  await fill(input(), '新草稿')
  await click('更多操作')
  await click('隐私模式')
  expect(JSON.parse(localStorage.getItem(STORAGE.input)!)).toEqual({
    id: 'text-transform',
    text: '新草稿',
  })
  await click('JSON → CSV', '.tb-sidebar ')
  expect(input().value).toBe('')
  await click('CSV → JSON', '.tb-sidebar ')
  expect(input().value).toBe('id\n7')
})

it('按需高亮不会重置输入焦点，纯文本和长文本只显示原始输入，Tab 可离开编辑器', async () => {
  await mount('text-transform')
  const editor = await wait(() => input())
  editor.focus()
  await fill(editor, '<b>text</b>')
  expect(await press(editor, 'Tab')).toBe(false)
  expect(document.querySelector(pane + '.ce-pre')).toBeNull()
  await fill(editor, '{"name":"<b>text</b>"}')
  await wait(() => find(pane + '.ce-pre .hljs-attr'))
  expect(document.querySelector(pane + '.ce-pre b')).toBeNull()
  expect(document.activeElement).toBe(editor)
  expect(await press(editor, 'Tab', { shiftKey: true })).toBe(false)
  expect(editor.value).toBe('{"name":"<b>text</b>"}')
  await fill(editor, '["' + 'a'.repeat(200000) + '"]')
  expect(document.querySelector(pane + '.ce-pre')).toBeNull()
  expect(document.activeElement).toBe(editor)
})

it('双向转换时使用上次输出作为新输入', async () => {
  await mount('text-transform')
  await wait(() => input())
  await addOperation('格式转换')
  await choose('输入格式', 'JSON')
  await choose('输出格式', 'CSV')
  await fill(input(), '[{"id":"007","qty":2}]')
  await wait(() => expect(result()).toBe('id,qty\n007,2'))
  await click('交换格式')
  expect(input().value).toBe('id,qty\n007,2')
  await wait(() => expect(JSON.parse(result())).toEqual([{ id: '007', qty: 2 }]))
})

it('预设可批量处理文件，抽屉关闭后仍能下载结果', async () => {
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'trim', name: '整理', steps: [{ id: '1', operation: 'trim-lines' }] }]),
  )
  await mount('text-transform&preset=trim')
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
  await mount('text-transform')
  await wait(() => input())
  await addOperation('行去重')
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
  await click('文本转换', '.tool-tabs ')
  expect(input().value).toBe('一\n一\n二')
})

it('一次导入两个文件按选择顺序打开同一个对比标签，保留原标签和差异导航', async () => {
  localStorage.setItem('dev-toolbox:realtime', '0')
  const analyze = vi.spyOn(analysis, 'analyze')
  await mount('diff')
  const original = await wait(() => input())
  await fill(original, '草稿')
  const before = 'old\na\nb\n'
  const after = 'new\na\nc\n'
  const picker = find<HTMLInputElement>('.tb-header input[type=file]')
  Object.defineProperty(picker, 'files', {
    value: [new File([before], 'z.txt'), new File([after], 'a.txt')],
  })
  picker.dispatchEvent(new Event('change'))
  await wait(() => expect(input().value).toBe(before))
  expect(find<HTMLTextAreaElement>(pane + '[aria-label=对比文本]').value).toBe(after)
  expect(document.querySelectorAll('.tool-tabs > div')).toHaveLength(2)
  expect(find('.tool-tabs .selected').textContent).toContain('z.txt ↔ a.txt')
  expect(analyze).not.toHaveBeenCalled()
  const request = { before, after, mode: 'line', trim: false, ignoreCase: false } as const
  analyze.mockResolvedValueOnce(compareText(request))
  await click('立即执行')
  await wait(() => find(pane + '.diff-out'))
  expect(analyze).toHaveBeenCalledWith('diff', request, expect.anything())
  await click('上一处差异')
  expect(find(pane + '.active.added .txt').textContent).toBe('c')
  await click('下一处差异')
  expect(find(pane + '.active.added .txt').textContent).toBe('new')
  await click('交换文本')
  expect(document.querySelector(pane + '.diff-out')).toBeNull()
  expect(input().value).toBe(after)
  await click('文本对比', '.tool-tabs ')
  expect(input().value).toBe('草稿')
})

it('正则切换全局标志、定位匹配、提取命名组后按原参数转为步骤', async () => {
  localStorage.setItem('dev-toolbox:realtime', '0')
  const analyze = vi.spyOn(analysis, 'analyze')
  const text = 'A-123 B-456'
  const pattern = '[A-Z]-(?<id>\\d+)'
  await mount('regex')
  const target = await wait(() => input())
  await fill(target, text)
  await fill(find<HTMLInputElement>(pane + '[aria-label=正则表达式]'), pattern)
  for (const flags of ['', 'g']) {
    await click('全局匹配')
    expect(document.querySelector(pane + '.match')).toBeNull()
    const options = { pattern, flags, replacement: '' }
    analyze.mockResolvedValueOnce(inspectRegex(text, options))
    await click('立即执行')
    await wait(() => expect(document.querySelectorAll(pane + '.match')).toHaveLength(flags ? 2 : 1))
    expect(analyze).toHaveBeenLastCalledWith('regex', { text, options }, expect.anything())
  }
  await click('定位第 2 处匹配')
  expect(target.value.slice(target.selectionStart, target.selectionEnd)).toBe('B-456')
  await click('提取')
  await choose('提取内容', 'id')
  expect(result()).toBe('123\n456')
  await click('在文本转换中打开')
  await wait(() => find(pane + '.steps'))
  expect(input().value).toBe(text)
  await click('运行')
  await wait(() => expect(result()).toBe('123\n456'))
})

it('自动识别 CSV 时忽略引号内的标点，按分号拆列', async () => {
  await mount('text-transform')
  await wait(() => input())
  await addOperation('格式转换')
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
  await click('手动运行')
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
  await mount('text-transform')
  await wait(() => input())
  await addOperation('转大写')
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

it('分步解码后可格式化、修改 JSON，再编码修改过的文本，原输入与步骤不变', async () => {
  await mount('text-transform')
  await wait(() => input())
  await click('分步执行')
  await addOperation('Base64 解码')
  await addOperation('Base64 编码')
  const original = '{"name":"用户","n":1}'
  const encoded = utf8ToBase64(original)
  await fill(input(), encoded)
  expect(result()).toBe('')
  expect(find(pane + '[aria-current=step]').textContent).toContain('Base64 解码')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe(original))
  expect(find(pane + '[aria-current=step]').textContent).toContain('Base64 编码')
  await click('格式化结果')
  const formatted = JSON.stringify(JSON.parse(original), null, 2)
  await wait(() => expect(intermediate().value).toBe(formatted))
  const edited = formatted.replace('用户', '中文🌏')
  await fill(intermediate(), edited)
  expect(localStorage.getItem(STORAGE.history)).toBeNull()
  await click('下一步')
  await wait(() => expect(result()).toBe(utf8ToBase64(edited)))
  expect(input().value).toBe(encoded)
  expect(document.querySelectorAll(pane + '.step')).toHaveLength(2)
  const saved = localStorage.getItem(STORAGE.history)!
  expect(JSON.parse(saved)).toMatchObject([{ input: encoded, output: utf8ToBase64(edited) }])
  expect(saved).not.toContain('中文')
  await click('1. Base64 解码')
  expect(intermediate().value).toBe(edited)
  await fill(intermediate(), '{"n":3}')
  await click('下一步')
  await wait(() => expect(result()).toBe(utf8ToBase64('{"n":3}')))
  await click('重新开始')
  expect(result()).toBe('')
  expect(input().value).toBe(encoded)
  expect(find(pane + '.step.on').textContent).toContain('Base64 解码')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe(original))
})

it('调整后续参数保留上一步编辑，变更原文或上游配置则重新开始', async () => {
  await mountSteps('base64-decode', 'base64-encode')
  await fill(input(), utf8ToBase64('a'))
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('a'))
  await fill(intermediate(), '🍎')
  await click('2. Base64 编码')
  find<HTMLInputElement>(pane + '.settings input').click()
  await nextTick()
  expect(intermediate().value).toBe('🍎')
  await click('下一步')
  await wait(() => expect(result()).toBe(utf8ToBase64('🍎', true)))
  await click('1. Base64 解码')
  find<HTMLInputElement>(pane + '.settings input').click()
  await nextTick()
  expect(result()).toBe('')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('a'))
  await fill(input(), utf8ToBase64('b'))
  expect(result()).toBe('')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('b'))
})

it('跳过停用步骤，失败后仍可修正上一步，快捷键只前进一次', async () => {
  await mountSteps('base64-decode', 'uppercase', 'json-minify', 'base64-encode')
  await click('2. 转大写')
  await click('步骤设置')
  await click('启用步骤')
  await fill(input(), utf8ToBase64('invalid'))
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('invalid'))
  await click('下一步')
  await wait(() => expect(find(pane + '[role=alert]').textContent).toContain('JSON 压缩'))
  expect(intermediate().value).toBe('invalid')
  expect(localStorage.getItem(STORAGE.history)).toBeNull()
  await fill(intermediate(), '{ "x": "hello" }')
  expect(document.querySelector(pane + '[role=alert]')).toBeNull()
  intermediate().dispatchEvent(
    new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }),
  )
  await wait(() => expect(intermediate().value).toBe('{"x":"hello"}'))
  expect(find(pane + '.editor:last-child strong').textContent).toContain('第 3 步')
  await click('下一步')
  await wait(() => expect(result()).toBe(utf8ToBase64('{"x":"hello"}')))
})

it('分步允许空的中间结果，隐私模式不存入历史，切换回整条运行沿用原输入', async () => {
  await mountSteps('digits', 'json-escape')
  await click('更多操作')
  await click('隐私模式')
  await fill(input(), 'abc')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe(''))
  await click('下一步')
  await wait(() => expect(result()).toBe('""'))
  expect(localStorage.getItem(STORAGE.history)).toBeNull()
  await click('手动运行')
  await fill(input(), '123abc')
  expect(result()).toBe('')
  await click('运行')
  await wait(() => expect(result()).toBe('"123"'))
  await click('实时转换')
  await fill(input(), 'a4b5')
  await wait(() => expect(result()).toBe(JSON.stringify('4\n5')))
  expect(localStorage.getItem(STORAGE.input)).toBeNull()
})

it('预设恢复分步模式且不保存草稿，运行记录仅恢复原文和最终结果', async () => {
  await mountSteps('base64-decode', 'base64-encode')
  const encoded = utf8ToBase64('原文')
  await fill(input(), encoded)
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('原文'))
  await fill(intermediate(), '已编辑')
  await click('预设')
  const name = await wait(() => find<HTMLInputElement>('[aria-label=新预设名称]'))
  await fill(name, '二次编码')
  await click('保存', '.preset-create ')
  const plans = localStorage.getItem(STORAGE.presets)!
  expect(plans).not.toContain('已编辑')
  expect(JSON.parse(plans)[0]).toMatchObject({ name: '二次编码', stepwise: true })
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
  await click('分享预设：二次编码', '.preset-row ')
  const link = new URL(copy.mock.calls[0][0])
  expect(Object.fromEntries(link.searchParams)).toEqual({
    tool: 'text-transform',
    p: encodePipeline([newStep('base64-decode'), newStep('base64-encode')]),
    mode: 'step',
  })
  await click('关闭', '[role=dialog] ')
  await wait(() => expect(document.querySelector('[role=dialog]')).toBeNull())
  await click('下一步')
  await wait(() => expect(result()).toBe(utf8ToBase64('已编辑')))
  await click('实时转换')
  await wait(() => expect(result()).toBe(encoded))
  await click('预设')
  const preset = await wait(() => find<HTMLButtonElement>('.preset-apply'))
  preset.click()
  await wait(() => expect(document.querySelector('[role=dialog]')).toBeNull())
  expect(find(pane + '.execution [aria-pressed=true]').textContent).toContain('分步执行')
  expect(result()).toBe('')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('原文'))
  await click('清空输入')
  await click('更多操作')
  await click('运行记录')
  const record = await wait(() => find<HTMLButtonElement>('.history-main'))
  record.click()
  await wait(() => expect(result()).toBe(utf8ToBase64('已编辑')))
  expect(input().value).toBe(encoded)
  expect(JSON.parse(localStorage.getItem(STORAGE.history)!)).toHaveLength(1)
  await click('重新开始')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('原文'))
})

it('打开分步分享链接只装载步骤，其他标签的实时转换设置互不影响', async () => {
  const plan = encodePipeline([newStep('base64-decode'), newStep('base64-encode')])
  localStorage.setItem(
    STORAGE.input,
    JSON.stringify({ id: 'text-transform', text: utf8ToBase64('原始内容') }),
  )
  await mount('text-transform&p=' + plan + '&mode=step')
  await wait(() => input())
  expect(find(pane + '.execution [aria-pressed=true]').textContent).toContain('分步执行')
  expect(result()).toBe('')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('原始内容'))
  await fill(intermediate(), '草稿')
  await click('文本转换', '.tb-sidebar ')
  await wait(() =>
    expect(find(pane + '.execution [aria-pressed=true]').textContent).toContain('实时转换'),
  )
  await click('手动运行')
  await click('实时转换')
  await click('文本转换', '.tool-tabs ')
  expect(intermediate().value).toBe('草稿')
  await click('下一步')
  await wait(() => expect(result()).toBe(utf8ToBase64('草稿')))
})

it('分步只在轮到 JS 时执行，修改中间结果后忽略旧异步结果，回看不重复执行', async () => {
  let finish!: (value: string) => void
  const run = vi
    .spyOn(customOperations, 'executeScript')
    .mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve
        }),
    )
    .mockImplementation(async (text) => text + '!')
  localStorage.setItem(
    STORAGE.operations,
    JSON.stringify([{ id: 'js:example', name: '示例', code: 'return input + "!"' }]),
  )
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([
      {
        id: 'example',
        name: '分步操作',
        stepwise: true,
        steps: [newStep('uppercase'), newStep('js:example'), newStep('base64-encode')],
      },
    ]),
  )
  await mount('text-transform&preset=example')
  await wait(() => input())
  await fill(input(), 'a')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('A'))
  expect(run).not.toHaveBeenCalled()
  await click('下一步')
  expect(find<HTMLButtonElement>(pane + '.run').disabled).toBe(true)
  await wait(() => expect(run).toHaveBeenCalledOnce())
  await fill(intermediate(), '改')
  finish('过期')
  await nextTick()
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('改!'))
  await fill(intermediate(), '再次编辑')
  await click('1. 转大写')
  expect(intermediate().value).toBe('改')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('再次编辑'))
  expect(run).toHaveBeenCalledTimes(2)
  await click('下一步')
  await wait(() => expect(result()).toBe(utf8ToBase64('再次编辑')))
})

it('增删和移动后续步骤不丢失草稿，移动上游步骤后不复用旧输出', async () => {
  await mountSteps('base64-decode', 'uppercase', 'base64-encode')
  await fill(input(), utf8ToBase64('abc'))
  await click('下一步')
  await wait(() => intermediate())
  await fill(intermediate(), 'custom')
  await click('移除第 2 步')
  expect(intermediate().value).toBe('custom')
  await addOperation('JSON 压缩')
  await click('步骤设置')
  await click('步骤前移')
  expect(intermediate().value).toBe('custom')
  await click('下一步')
  await wait(() => expect(find(pane + '[role=alert]').textContent).toContain('JSON 压缩'))
  await fill(intermediate(), '{ "edited": true }')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('{"edited":true}'))
  await click('步骤设置')
  await click('步骤前移')
  expect(result()).toBe('')
  expect(find(pane + '[aria-current=step]').textContent).toContain('JSON 压缩')
})

it('从已配置操作查看源码、另存为副本，内置操作仍可照常添加', async () => {
  await mount('text-transform')
  await wait(() => input())
  await addOperation('查找替换')
  await fill(find<HTMLInputElement>(pane + '[aria-label="匹配内容"]'), 'x')
  await fill(find<HTMLInputElement>(pane + '[aria-label="替换为"]'), 'y')
  await click('查看代码')
  const dialog = '[role=dialog][aria-modal=true] '
  const code = await wait(() => find<HTMLTextAreaElement>(dialog + 'textarea'))
  expect(code.readOnly).toBe(true)
  expect(code.value).toContain('"pattern": "x"')
  expect(code.value).toContain('"replacement": "y"')
  expect(code.value).toContain('input.split')
  await click('另存为自定义操作', dialog)
  expect(code.readOnly).toBe(false)
  await fill(find<HTMLInputElement>(dialog + 'input'), '替换并大写')
  await fill(code, 'return (')
  await click('保存并替换', dialog)
  await wait(() => expect(find(dialog + '[role=alert]').textContent).toContain('语法错误'))
  expect(localStorage.getItem(STORAGE.operations)).toBeNull()
  await fill(code, "return input.replace(/x/g, 'y').toUpperCase()")
  await click('保存并替换', dialog)
  await wait(() => expect(document.querySelector(dialog)).toBeNull())
  expect(find(pane + '.steps').textContent).toContain('1. 替换并大写')
  expect(document.querySelectorAll(pane + '.step')).toHaveLength(1)
  await addOperation('查找替换')
  expect(find<HTMLInputElement>(pane + '[aria-label="匹配内容"]').value).toBe('')
  expect(find(pane + '.steps').textContent).toContain('2. 查找替换')
})

it('操作面板管理自定义名称及删除确认，预设中缺少的操作可以原位替换', async () => {
  localStorage.setItem(
    STORAGE.operations,
    JSON.stringify([{ id: 'js:1', name: '摘取', code: 'return input' }]),
  )
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'p', name: '组合', steps: [newStep('js:1'), newStep('lowercase')] }]),
  )
  await mount('text-transform&preset=p')
  await wait(() => input())
  await click('添加操作')
  await click('我的操作')
  await click('编辑操作 摘取')
  const dialog = '[role=dialog][aria-modal=true] '
  const field = await wait(() => find<HTMLInputElement>(dialog + 'input'))
  await fill(field, '新的名称')
  await click('保存修改', dialog)
  await wait(() => expect(document.querySelector(dialog)).toBeNull())
  expect(find(pane + '.steps').textContent).toContain('1. 新的名称')
  expect(JSON.parse(localStorage.getItem(STORAGE.operations)!)[0].id).toBe('js:1')
  await addOperation('新的名称')
  expect(find(pane + '.steps').textContent).toContain('3. 新的名称')
  await click('移除第 3 步')
  const confirm = useConfirmController()
  await click('添加操作')
  await click('我的操作')
  await click('删除操作 新的名称')
  expect(confirm.state.message).toContain('1 个预设')
  confirm.handleCancel()
  expect(JSON.parse(localStorage.getItem(STORAGE.operations)!)).toHaveLength(1)
  await click('添加操作')
  await click('我的操作')
  await click('删除操作 新的名称')
  confirm.handleConfirm()
  await wait(() => expect(localStorage.getItem(STORAGE.operations)).toBe('[]'))
  await click('1. 已删除的操作')
  await click('替换此步骤')
  await fill(find<HTMLInputElement>(pane + '[aria-label=搜索操作]'), '逐行去空格')
  await click('逐行去空格')
  expect(document.querySelectorAll(pane + '.step')).toHaveLength(2)
  await fill(input(), '  INPUT  ')
  await wait(() => expect(result()).toBe('input'))
})

it('解码、两次格式转换、再编码的节点按各自的配置运行', async () => {
  await mount('text-transform')
  await wait(() => input())
  await click('分步执行')
  const original = utf8ToBase64('id;name\n007;北京')
  await fill(input(), original)
  await addOperation('Base64 解码')
  await addOperation('格式转换')
  await choose('输入格式', 'CSV')
  await choose('分隔符', '分号')
  await addOperation('格式转换')
  await choose('输入格式', 'JSON')
  await choose('输出格式', 'CSV')
  await choose('分隔符', '制表符')
  await addOperation('Base64 编码')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('id;name\n007;北京'))
  await click('下一步')
  await wait(() => expect(JSON.parse(intermediate().value)).toEqual([{ id: '007', name: '北京' }]))
  await fill(intermediate(), '[{"id":"008","name":"上海"}]')
  await click('下一步')
  await wait(() => expect(intermediate().value).toBe('id\tname\n008\t上海'))
  await click('下一步')
  await wait(() => expect(result()).toBe(utf8ToBase64('id\tname\n008\t上海')))
  expect(input().value).toBe(original)
})

it('下游出错时仍可用上游 JSON 树选择字段，再继续转换', async () => {
  await mount('text-transform')
  await wait(() => input())
  await addOperation('URL 解析')
  await addOperation('JSON 取值')
  await addOperation('Base64 解码')
  await fill(input(), 'https://example.com/?encoded=' + encodeURIComponent(utf8ToBase64('完成')))
  await wait(() => expect(find(pane + '[role=alert]').textContent).toContain('Base64 解码'))
  await click('2. JSON 取值')
  await click('选择字段')
  const dialog = '[role=dialog][aria-label="选择字段"] '
  await wait(() => find(dialog + '.json-tree'))
  await click('选择 $.params.encoded', dialog)
  expect(find<HTMLInputElement>(pane + '[aria-label="JSON 路径"]').value).toBe('$.params.encoded')
  await wait(() => expect(result()).toBe('完成'))
})

it('自定义操作能从侧栏搜索、置顶和直达，输入和切换标签都不会自动执行', async () => {
  const spy = vi.spyOn(customOperations, 'executeScript')
  localStorage.setItem(
    STORAGE.operations,
    JSON.stringify([{ id: 'js:example', name: '筛选客户', code: 'return input' }]),
  )
  await mount('json')
  await wait(() => input())
  const search = find<HTMLInputElement>('.tb-search-input')
  await fill(search, '筛选客户')
  expect(document.querySelectorAll('.tb-tool-btn')).toHaveLength(1)
  await click('置顶 筛选客户', '.tb-sidebar ')
  expect(localStorage.getItem('dev-toolbox:pinned')).toBe('["op:js:example"]')
  find('.tb-tool-btn').click()
  await wait(() => find(pane + '.steps'))
  await fill(input(), 'demo')
  expect(find(pane + '.steps').textContent).toContain('1. 筛选客户')
  expect(spy).not.toHaveBeenCalled()
})

it('保存并置顶预设，保留参数和模式，改名与删除同步侧栏和标签', async () => {
  const router = await mount('text-transform')
  await wait(() => input())
  await click('分步执行')
  await addOperation('查找替换')
  await fill(find<HTMLInputElement>(pane + '[aria-label=匹配内容]'), 'old')
  await fill(find<HTMLInputElement>(pane + '[aria-label=替换为]'), 'new')
  await click('预设')
  await fill(await wait(() => find<HTMLInputElement>('[aria-label=新预设名称]')), '换名')
  await click('保存并置顶', '.preset-create ')
  const id = JSON.parse(localStorage.getItem(STORAGE.presets)!)[0].id
  expect(JSON.parse(localStorage.getItem('dev-toolbox:pinned')!)).toEqual(['preset:' + id])
  await click('关闭', '[role=dialog] ')
  await wait(() => expect(document.querySelector('[role=dialog]')).toBeNull())
  await click('换名', '.tb-sidebar ')
  await wait(() =>
    expect(router.currentRoute.value.query).toEqual({ tool: 'text-transform', preset: id }),
  )
  expect(find('.tool-tabs .selected').textContent).toContain('换名')
  expect(find(pane + '.execution [aria-pressed=true]').textContent).toContain('分步执行')
  await fill(input(), 'old')
  await click('下一步')
  await wait(() => expect(result()).toBe('new'))
  await click('预设')
  await wait(() => find('.preset-apply'))
  await click('重命名预设：换名', '.preset-row ')
  await fill(find<HTMLInputElement>('.preset-name-input'), '修订')
  await click('保存预设名称', '.preset-row ')
  expect(find('.tb-row.current').textContent).toContain('修订')
  expect(find('.tool-tabs .selected').textContent).toContain('修订')
  await click('删除预设：修订', '.preset-row ')
  await wait(() => expect(router.currentRoute.value.query.preset).toBeUndefined())
  expect(localStorage.getItem('dev-toolbox:pinned')).toBe('[]')
  expect(find('.tb-sidebar').textContent).not.toContain('修订')
  expect(input().value).toBe('old')
  expect(result()).toBe('new')
})

it('恢复混合置顶，操作面板可以直接置顶，子视图与路由共享同一标签', async () => {
  localStorage.setItem(
    'dev-toolbox:pinned',
    JSON.stringify(['timezone', 'op:uppercase', 'op:js:missing', 'preset:gone']),
  )
  const router = await mount('text-transform&operation=uppercase')
  await wait(() => input())
  expect(find(pane + '.step').textContent).toContain('转大写')
  expect(find('.tb-row.current').textContent).toContain('转大写')
  await click('添加操作')
  await click('置顶到侧栏 转小写')
  expect(localStorage.getItem('dev-toolbox:pinned')).toBe(
    '["op:lowercase","timezone","op:uppercase"]',
  )
  await click('添加操作')
  await click('时区转换', '.tb-sidebar ')
  await wait(() => expect(router.currentRoute.value.query.tool).toBe('timezone'))
  expect(router.currentRoute.value.query.operation).toBeUndefined()
  await click('时长计算')
  await wait(() => expect(router.currentRoute.value.query.tool).toBe('duration'))
  await click('置顶 时长计算')
  expect(find('.tb-row.current').textContent).toContain('时长计算')
  await click('时区转换', '.tb-sidebar ')
  expect(document.querySelectorAll('.tool-tabs > div')).toHaveLength(2)
  expect(find(pane + '.modes [aria-pressed=true]').textContent).toBe('时区转换')
})

it('置顶区支持拖动和键盘调整混合顺序，边界不越位，重新打开后仍能直达', async () => {
  const key = 'dev-toolbox:pinned'
  localStorage.setItem(
    STORAGE.presets,
    JSON.stringify([{ id: 'p', name: '整理', steps: [newStep('uppercase')] }]),
  )
  localStorage.setItem(key, JSON.stringify(['json', 'op:lowercase', 'preset:p']))
  await mount('json')
  await wait(() => input())
  const rows = () => document.querySelectorAll<HTMLElement>('.tb-sidebar .tb-row[draggable=true]')
  const [first, second, last] = Array.from(rows())
  first.dispatchEvent(new Event('dragstart'))
  last.dispatchEvent(new Event('drop'))
  first.dispatchEvent(new Event('dragend'))
  await nextTick()
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(['op:lowercase', 'preset:p', 'json'])
  const move = async (row: HTMLElement, key: string) => {
    row
      .querySelector('button')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, bubbles: true }))
    await nextTick()
  }
  await move(second, 'ArrowUp')
  await move(first, 'ArrowDown')
  expect(rows()[0]).toBe(second)
  expect(rows()[2]).toBe(first)
  await move(last, 'ArrowUp')
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(['preset:p', 'op:lowercase', 'json'])
  await click('排序', '.tb-sidebar ')
  expect(find<HTMLButtonElement>('.tb-sidebar [aria-label="上移 整理"]').disabled).toBe(true)
  await click('下移 转小写', '.tb-sidebar ')
  await click('完成', '.tb-sidebar ')
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(['preset:p', 'json', 'op:lowercase'])
  app.unmount()
  document.body.replaceChildren()
  const router = await mount('json')
  expect(rows()[0].textContent).toContain('整理')
  await click('整理', '.tb-sidebar ')
  await wait(() => expect(find(pane + '.step').textContent).toContain('转大写'))
  await wait(() => expect(router.currentRoute.value.query.preset).toBe('p'))
})

it('颜色工具调整透明度，计算合成对比度，错误输入不显示旧结果', async () => {
  await mount('color')
  const value = await wait(() =>
    find<HTMLInputElement>(pane + '[aria-label=颜色值], ' + pane + '#toolbox-color'),
  )
  await fill(value, '#000')
  await wait(() => expect(find(pane + '.contrast output').textContent).toContain('21.00'))
  await fill(find<HTMLInputElement>(pane + '[aria-label=不透明度]'), '50')
  await wait(() => expect(value.value).toBe('#00000080'))
  expect(find(pane + '.values').textContent).toContain('rgba(0, 0, 0, 0.5)')
  await fill(value, 'not-a-color')
  await wait(() => find(pane + '[role=alert]'))
  expect(document.querySelector(pane + '.fmt-val')).toBeNull()
})

it('从时间戳查看各时区保持精确毫秒，超出范围只显示错误', async () => {
  await mount('timestamp')
  const value = await wait(() => find<HTMLInputElement>(pane + 'input[aria-label=时间戳]'))
  await fill(value, '-0.125')
  expect(find(pane + '.out').textContent).toContain('1969-12-31T23:59:59.875Z')
  await click('查看各时区')
  await wait(() =>
    expect(find(pane + '.tz-app .out').textContent).toContain('1969-12-31T23:59:59.875Z'),
  )
  await fill(find<HTMLInputElement>(pane + 'input[aria-label=时间戳]'), '8640000000000001')
  expect(find(pane + '[role=alert]').textContent).toContain('范围')
  expect(document.querySelector(pane + '.tz-list')).toBeNull()
})

it('反向时差显示负号，交换起止时间后更新总秒数', async () => {
  await mount('duration')
  await fill(
    await wait(() => find<HTMLInputElement>(pane + '[aria-label=开始时间]')),
    '2026-01-01T13:00',
  )
  await fill(find<HTMLInputElement>(pane + '[aria-label=结束时间]'), '2026-01-01T12:00')
  expect(find(pane + '.result').textContent).toContain('-3600')
  await click('交换起止时间')
  expect(find(pane + '.result').textContent).not.toContain('-3600')
  expect(find(pane + '.result').textContent).toContain('3600')
})

it('随机数拒绝超宽范围、反向区间和小数个数，单值区间正常生成', async () => {
  await mount('generator')
  const max = await wait(() => find<HTMLInputElement>(pane + '[aria-label=最大值]'))
  const generate = () => click('生成', pane + '.gen-app .card:nth-child(3) ')
  await fill(max, '5000000000')
  await generate()
  expect(find(pane + '[role=alert]').textContent).toContain('范围')
  await fill(max, '0')
  await generate()
  expect(find(pane + '[role=alert]').textContent).toContain('整数范围')
  await fill(max, '1')
  const count = find<HTMLInputElement>(pane + '[aria-label=随机数个数]')
  await fill(count, '1.5')
  await generate()
  expect(find(pane + '[role=alert]').textContent).toContain('个数')
  await fill(count, '2')
  await generate()
  expect(document.querySelectorAll(pane + '.list.inline li')).toHaveLength(2)
})

it('树形显示和提取保留大整数、负零与数值原文', async () => {
  await mount('json')
  await wait(() => input())
  await fill(input(), '{"data":{"id":9223372036854775807,"d":-0,"e":1.00}}')
  await wait(() => expect(find(pane + '.json-tree').textContent).toContain('id9223372036854775807'))
  await click('提取', pane + '.json-row:nth-of-type(2) ')
  await wait(() =>
    expect(input().value).toBe('{\n  "id": 9223372036854775807,\n  "d": -0,\n  "e": 1.00\n}'),
  )
})

it('Schema 复用同一个 $id 时重新编译规则，手动模式编辑后清空旧结论', async () => {
  localStorage.setItem('dev-toolbox:realtime', '0')
  await mount('json-schema')
  const schema = await wait(() => find<HTMLTextAreaElement>(pane + '[aria-label="JSON Schema"]'))
  const data = find<HTMLTextAreaElement>(pane + '[aria-label="待校验 JSON"]')
  await fill(schema, '{"$id":"https://example.com/item","type":"number"}')
  await fill(data, '42')
  await click('立即执行')
  await wait(() => expect(find(pane + '.result [role=status]').textContent).toBe('通过'))
  await fill(schema, '{"$id":"https://example.com/item","type":"string"}')
  expect(document.querySelector(pane + '.result [role=status]')).toBeNull()
  await click('立即执行')
  await wait(() => expect(find(pane + '.result [role=alert]').textContent).toContain('需要 string'))
  await click('树形查看')
  await wait(() => find(pane + '.json-tree'))
  expect(document.querySelector(pane + '.pane-tools .run')).toBeNull()
})

it('二维码手动执行使用当前尺寸，输入或纠错等级变化立即清空旧图，超长内容不提供下载', async () => {
  localStorage.setItem('dev-toolbox:realtime', '0')
  await mount('qrcode')
  const content = await wait(() => find<HTMLTextAreaElement>(pane + '[aria-label=二维码内容]'))
  const preview = () => find<HTMLImageElement>(pane + 'img.qr-img')
  const download = pane + '[download="qrcode.png"]'
  await fill(content, '你好 🌏')
  await choose('二维码尺寸', '256 px')
  expect(document.querySelector(download)).toBeNull()
  await click('立即执行')
  const qr = await wait(preview)
  expect(qr.src).toMatch(/^data:image\/png;base64,/)
  expect(find<HTMLAnchorElement>(download).href).toEqual(qr.src)
  const png = atob(qr.src.split(',')[1])
  expect(png.slice(16, 24)).toBe('\x00\x00\x01\x00\x00\x00\x01\x00')
  await choose('纠错等级', 'H · 30%')
  expect(document.querySelector(download)).toBeNull()
  await click('立即执行')
  await wait(preview)
  await fill(content, 'y'.repeat(7090))
  expect(document.querySelector(pane + 'img.qr-img')).toBeNull()
  await click('立即执行')
  await wait(() => expect(find(pane + '[role=alert]').textContent).toContain('缩短'))
  expect(document.querySelector(download)).toBeNull()
  await click('清空文本')
  expect(document.querySelector(pane + '[role=alert]')).toBeNull()
})

it('图片可粘贴编码、区分两种复制内容，切换方向保留图片且编辑即清空旧结果', async () => {
  const load = await import('../images')
  const image = new Image()
  Object.defineProperties(image, { naturalWidth: { value: 1 }, naturalHeight: { value: 2 } })
  vi.spyOn(load, 'loadImage').mockResolvedValue(image)
  await mount('image-base64')
  const root = await wait(() => find(pane + '.image-base64-app'))
  await click('Base64 转图片')
  const paste = new Event('paste', { bubbles: true, cancelable: true })
  const content = 'GIF89a'
  Object.defineProperty(paste, 'clipboardData', {
    value: { files: [new File([content], 'demo.gif', { type: 'image/gif' })] },
  })
  root.dispatchEvent(paste)
  expect(paste.defaultPrevented).toBe(true)
  const dataUrl = 'data:image/gif;base64,' + btoa(content)
  await wait(() =>
    expect(find<HTMLTextAreaElement>(pane + '[aria-label="Data URL 结果"]').value).toBe(dataUrl),
  )
  expect(root.textContent).toContain('1 × 2 · 6 B')
  expect(root.textContent).toContain('复制 Data URL')
  expect(root.textContent).toContain('复制 Base64')
  await click('Base64')
  expect(find<HTMLTextAreaElement>(pane + '[aria-label="Base64 结果"]').value).toBe(btoa(content))
  await click('Base64 转图片')
  const raw = find<HTMLTextAreaElement>(pane + '[aria-label="图片 Base64"]')
  expect(raw.value).toBe(dataUrl)
  await fill(raw, 'not an image!')
  expect(root.querySelector('[download]')).toBeNull()
  await click('还原图片')
  expect(find(pane + '[role=alert]').textContent).toContain('无效')
  await fill(raw, btoa(content))
  await click('还原图片')
  await wait(() =>
    expect(find<HTMLAnchorElement>(pane + '[download="image.gif"]').href).toBe(dataUrl),
  )
  await click('清空图片')
  expect(raw.value).toBe('')
  expect(root.querySelector('img')).toBeNull()
  await click('文本对比', '.tb-sidebar ')
  await wait(() => find(pane + '.df-app'))
  const hidden = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(hidden, 'clipboardData', {
    value: { files: [new File([content], 'other.gif', { type: 'image/gif' })] },
  })
  document.dispatchEvent(hidden)
  expect(hidden.defaultPrevented).toBe(false)
  await click('图片 Base64', '.tool-tabs ')
  expect(root.querySelector('[aria-label="图片 Base64"]')).toBe(raw)
  expect(raw.value).toBe('')
})

it('还原图片期间换入新内容，过期的加载结果不能覆盖当前输入', async () => {
  const load = await import('../images')
  let resolveImage!: (image: HTMLImageElement) => void
  vi.spyOn(load, 'loadImage').mockReturnValue(
    new Promise((resolve) => {
      resolveImage = resolve
    }),
  )
  await mount('image-base64')
  await wait(() => find(pane + '.image-base64-app'))
  await click('Base64 转图片')
  const raw = find<HTMLTextAreaElement>(pane + '[aria-label="图片 Base64"]')
  await fill(raw, btoa('GIF89a'))
  await click('还原图片')
  await fill(raw, btoa('GIF87a'))
  resolveImage(new Image())
  await nextTick()
  await nextTick()
  expect(document.querySelector(pane + '[download]')).toBeNull()
  expect(raw.value).toBe(btoa('GIF87a'))
})

it('从图片 Base64 提取主色，点按取色、转换和导出只使用当前图片', async () => {
  localStorage.setItem('dev-toolbox:realtime', '0')
  const images = await import('../images')
  const palette = await import('../palette')
  const image = new Image()
  Object.defineProperties(image, { naturalWidth: { value: 2 }, naturalHeight: { value: 1 } })
  vi.spyOn(images, 'loadImage').mockResolvedValue(image)
  vi.spyOn(images, 'imageFrame').mockReturnValue({
    width: 2,
    height: 1,
    data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
  } as ImageData)
  vi.spyOn(palette, 'pixelColor').mockReturnValue('#0000ff80')
  const router = await mount('image-base64')
  await wait(() => find(pane + '.image-base64-app'))
  await click('Base64 转图片')
  await fill(find<HTMLTextAreaElement>(pane + '[aria-label="图片 Base64"]'), btoa('GIF89a'))
  await click('还原图片')
  await wait(() => find(pane + '.image-base64-app .palette'))
  await click('提取主色')
  const root = await wait(() => find(pane + '.palette-app'))
  await wait(() => expect(root.querySelectorAll('li')).toHaveLength(2))
  expect(root.textContent).toContain('50%')
  await click('从图片取色')
  await click('转换 #0000ff80')
  await wait(() => expect(router.currentRoute.value.query.tool).toBe('color'))
  await wait(() => expect(find(pane + '.values').textContent).toContain('#0000ff80'))
  expect(find('.tool-tabs .selected').textContent).toContain('颜色工具')
  await click('主色调提取')
  const next = find(pane + 'li code').textContent!
  await click('转换 ' + next)
  await wait(() => expect(find(pane + '.values').textContent).toContain(next))
  await click('主色调提取')
  expect(find('.tool-tabs .selected').textContent).toContain('主色调提取')
  await fill(find<HTMLInputElement>(pane + '[aria-label=主色数量]'), '1')
  expect(root.querySelectorAll('li')).toHaveLength(1)
  const hex = find(pane + 'li code').textContent!
  await click('JSON')
  await click('文本转换')
  await wait(() => expect(JSON.parse(input().value)).toEqual([hex]))
  expect(localStorage.getItem(STORAGE.input)).toBeNull()
})

it('主色调清空会释放地址，较慢的旧图即使完成解码也不再显示', async () => {
  const images = await import('../images')
  let finish!: (image: HTMLImageElement) => void
  vi.spyOn(images, 'loadImage')
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    .mockRejectedValueOnce(new Error('decode failed'))
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  const sample = vi.spyOn(images, 'imageFrame')
  await mount('palette')
  const root = await wait(() => find(pane + '.palette-app'))
  const paste = () => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [new File(['x'], 'test.png', { type: 'image/png' })] },
    })
    root.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  }
  paste()
  await nextTick()
  await click('清空图片')
  expect(revoke).toHaveBeenCalledOnce()
  paste()
  await wait(() => expect(root.querySelector('[role=alert]')?.textContent).toBe('图片读取失败'))
  finish(new Image())
  await nextTick()
  expect(revoke).toHaveBeenCalledTimes(2)
  expect(sample).not.toHaveBeenCalled()
  expect(root.querySelector('img')).toBeNull()
  expect(root.querySelector('.export')).toBeNull()
})

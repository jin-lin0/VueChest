// @vitest-environment happy-dom
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { registerToastHost } from '@/composables/useToast'
import { useConfirmController } from '@/composables/useConfirm'
import Toolbox from '../App.vue'
import { STORAGE } from '../textLibrary'
import * as customOperations from '../customOperations'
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

it('侧栏只搜索和置顶文本转换，可叠加操作并查看中间结果', async () => {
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
  expect(find('.tb-tool-btn').textContent).toContain('文本转换')
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await wait(() =>
    expect(find<HTMLInputElement>(pane + '[aria-label=搜索操作]').value).toBe('去重'),
  )
  await click('行去重')
  await click('步骤设置')
  expect(find(pane + '.menu').textContent).not.toContain('置顶')
  await click('步骤设置')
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
  await click('文本转换', '.tool-tabs ')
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

it('JSON 查看与校验保留树形提取和共享输入，不再重复提供文本转换', async () => {
  await mount('json')
  await wait(() => input())
  await fill(input(), '{"a":1}')
  expect(find(pane + '.json-tree').textContent).toContain('a1')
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
  expect(intermediate().value).toBe(formatted)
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
  localStorage.setItem(STORAGE.input, utf8ToBase64('原始内容'))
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
  expect(run).toHaveBeenCalledOnce()
  expect(find<HTMLButtonElement>(pane + '.run').disabled).toBe(true)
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

it('自定义操作能从侧栏搜索进入操作面板，搜索本身不添加也不执行', async () => {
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
  find('.tb-tool-btn').click()
  await wait(() => expect(find(pane + '[role=option]').textContent).toContain('筛选客户'))
  expect(document.querySelector(pane + '.steps')).toBeNull()
  await click('筛选客户')
  await fill(input(), 'demo')
  expect(find(pane + '.steps').textContent).toContain('1. 筛选客户')
  expect(spy).not.toHaveBeenCalled()
})

// @vitest-environment happy-dom
import { createApp, nextTick, type App as VueApp } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { useConfirmController } from '@/composables/useConfirm'
import Workbench from '../App.vue'
import type { ApiItem } from '../defaults'
import type { RequestHistoryItem, SavedRequest } from '../types'

const storage = vi.hoisted(() => new Map<string, unknown>())
const applyPatch = vi.hoisted(() =>
  vi.fn(async (data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data))
      storage.set(key, JSON.parse(JSON.stringify(value)))
  }),
)
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback: unknown) => storage.get(key) ?? fallback,
  setStorage: (key: string, value: unknown) => storage.set(key, JSON.parse(JSON.stringify(value))),
  applyStoragePatch: applyPatch,
}))
vi.mock('@/lib/app-transfer', () => ({ takeTransfer: () => null, sendToApp: vi.fn() }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}))

const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () =>
      new Response(JSON.stringify({ name: 'demo', results: [{ id: 42 }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', mock)
  return mock
})
let app: VueApp
function mount() {
  const root = document.createElement('div')
  document.body.appendChild(root)
  app = createApp(Workbench)
  app.mount(root)
}
function element<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error('找不到元素 ' + selector)
  return found
}
function input(selector: string) {
  return element<HTMLInputElement>(selector)
}
async function fill(selector: string, value: string) {
  const target = input(selector)
  target.value = value
  target.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}
async function click(selector: string) {
  element(selector).click()
  await nextTick()
}
async function openAdvanced(tab: 'tests' | 'extract' | 'policy') {
  await click('.advanced-trigger')
  await click(`[data-tab="${tab}"]`)
}
async function saveCopy() {
  await click('button[aria-label="更多请求操作"]')
  await click('.save-copy')
  await submitSave()
}
async function submitSave() {
  await click('.api-dialog-submit')
  await vi.waitFor(() => expect(document.querySelector('[aria-label="请求名称"]')).toBeNull())
}
const address = '.address-input'
const itemsKey = STORAGE_KEYS.API_MANAGER_USER_APIS
const savedKey = STORAGE_KEYS.API_MANAGER_SAVED_REQUESTS
const historyKey = STORAGE_KEYS.API_MANAGER_HISTORY
const url = 'https://example.org/todos'

beforeEach(async () => {
  storage.clear()
  applyPatch.mockClear()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
  mount()
  await nextTick()
})
afterEach(() => {
  app.unmount()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('工作台日常调试流程', () => {
  it('目录和请求分开显示，往返保留筛选、草稿和配置', async () => {
    expect(document.querySelector('.catalog-panel')).toBeNull()
    expect(document.querySelector('.starter-panel')).toBeTruthy()
    expect(document.querySelector('.response-card')).toBeNull()
    expect(document.querySelector('.import-action')).toBeNull()
    await fill(address, url + '?limit=2')
    expect(document.querySelector('.starter-panel')).toBeNull()
    expect(element('.response-placeholder').textContent).toContain('等待发送')
    expect(document.querySelector('.request-policy')).toBeNull()
    await openAdvanced('policy')
    await fill('[aria-label="超时毫秒数"]', '4000')
    await fill('[aria-label="失败重试次数"]', '2')
    await click('.catalog-toggle')
    expect(document.querySelector(address)).toBeNull()
    expect(document.querySelector('.import-action')).toBeTruthy()
    await fill('.search-box input', 'npm 包最新版本')
    await vi.waitFor(() => expect(document.querySelectorAll('.catalog-item')).toHaveLength(1))
    await click('.lab-nav button:first-child')
    expect(input(address).value).toBe(url + '?limit=2')
    expect(input('[aria-label="超时毫秒数"]').value).toBe('4000')
    expect(input('[aria-label="失败重试次数"]').value).toBe('2')
    await click('.catalog-toggle')
    expect(input('.search-box input').value).toBe('npm 包最新版本')
    await click('.catalog-item')
    expect(element('.lab-opened .selected').textContent).toContain('npm 包最新版本')
    await click('.lab-opened > div:first-child button')
    await click('.request-card .runner-tabs > button')
    expect(input('[aria-label="查询参数值 1"]').value).toBe('2')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('放大响应可还原，选取字段后回到提取配置，保留当前请求', async () => {
    await click('.example-run')
    await vi.waitFor(() => expect(document.querySelector('.json-tree')).toBeTruthy())
    const requestUrl = input(address).value
    await fill('[aria-label="查询参数名 1"]', 'page')
    await fill('[aria-label="查询参数值 1"]', '3')
    await click('[aria-label="放大响应"]')
    expect(element('.request-card').style.display).toBe('none')
    element('.expand-response').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    await nextTick()
    expect(element('.request-card').style.display).not.toBe('none')
    await click('.expand-response')
    await click('.response-tools button:nth-child(2)')
    await click('[aria-label="选择 $.name"]')
    expect(input('[aria-label="JSONPath"]').value).toBe('$.name')
    expect(element('.request-card').style.display).not.toBe('none')
    expect(input(address).value).toBe(requestUrl + '?page=3')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('放大响应时 Esc 先关闭菜单，再还原响应', async () => {
    await click('.example-run')
    await vi.waitFor(() => expect(document.querySelector('.json-tree')).toBeTruthy())
    await click('.expand-response')
    const trigger = element('button[aria-label="更多响应操作"]')
    trigger.click()
    await nextTick()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const escape = async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await nextTick()
    }
    await escape()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('.response-expanded')).toBeTruthy()
    await escape()
    expect(document.querySelector('.response-expanded')).toBeNull()
  })

  it.each([true, false])(
    '从集合返回完整编辑时同步规则并保留草稿，原标签处于前台 %s',
    async (active) => {
      await click('.toolbar-primary')
      await fill(address, url)
      await click('.save-request')
      await submitSave()
      await fill(address, url + '/edited')
      await openAdvanced('extract')
      await click('.extraction-editor .add-table-row')
      await fill('[aria-label="JSONPath"]', '$.name')
      await fill('[aria-label="变量名"]', 'localName')
      if (!active) await click('.lab-opened > div:first-child button')
      await click('.lab-nav button:nth-child(3)')
      await fill('[aria-label="请求步骤名称"]', '单条记录')
      await click('.flow-inspector-tabs button:nth-child(3)')
      await click('.flow-add-rule')
      await fill('[aria-label="响应字段"]', '$.results[0].id')
      await fill('[aria-label="变量名"]', 'recordId')
      await click('.flow-inspector-tabs button:nth-child(4)')
      await fill('[aria-label="断言期望值"]', '201')
      await click('.flow-step-inspector > header button')
      expect(input(address).value).toBe(url + '/edited')
      expect(element('.lab-opened .selected').textContent).toContain('单条记录')
      expect(
        Array.from(
          document.querySelectorAll<HTMLInputElement>('[aria-label="变量名"]'),
          (field) => field.value,
        ),
      ).toEqual(['localName', 'recordId'])
      await openAdvanced('tests')
      expect(input('.assertion-row input[type="text"]').value).toBe('201')
      await click('.save-request')
      await submitSave()
      expect(storage.get(savedKey)).toMatchObject([
        { name: '单条记录', extractions: [{ variable: 'localName' }, { variable: 'recordId' }] },
      ])
    },
  )

  it('直接导入 cURL 也是未保存的草稿，取消关闭后仍能编辑', async () => {
    await click('.curl-fast')
    await fill('.api-dialog-fields textarea', `curl '${url}' --json '{"name":"demo"}'`)
    await click('.api-dialog-submit')
    await click('.lab-opened .selected button:last-child')
    const confirmation = useConfirmController()
    expect(confirmation.state.visible).toBe(true)
    confirmation.handleCancel()
    await nextTick()
    expect(input(address).value).toBe(url)
    expect(input('.request-body-editor textarea').value).toBe('{"name":"demo"}')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('格式化 JSON 只变更空白，保留数字、重复键及转义字符，失败时保留输入', async () => {
    await click('.method-select .select-trigger')
    await click('[role=option]:nth-child(2)')
    const body = '.request-body-editor textarea'
    const format = '.body-options button'
    await fill(body, '{"id":9876543210123456789,"n":1.200e-5,"id":[{},[]],"text":"a  b, { }"}')
    await click(format)
    expect(input(body).value).toBe(
      '{\n  "id": 9876543210123456789,\n  "n": 1.200e-5,\n  "id": [\n    {},\n    []\n  ],\n  "text": "a  b, { }"\n}',
    )
    await fill(body, '{"id":')
    await click(format)
    expect(element('.request-body-editor [role="alert"]').textContent).toContain('JSON')
    expect(input(body).value).toBe('{"id":')
  })

  it('上传文件按请求保存到当前页面，另存的副本和未保存的换选不会影响集合', async () => {
    await click('.curl-fast')
    await fill('.api-dialog-fields textarea', `curl '${url}' -F 'upload=@demo.txt'`)
    await click('.api-dialog-submit')
    await vi.waitFor(() => expect(document.querySelector('.api-dialog-fields textarea')).toBeNull())
    async function chooseFile(name: string) {
      const el = input('.request-body-editor input[type=file]')
      Object.defineProperty(el, 'files', { configurable: true, value: [new File(['demo'], name)] })
      el.dispatchEvent(new Event('change', { bubbles: true }))
      await nextTick()
    }
    await chooseFile('first.txt')
    await click('.save-request')
    await submitSave()
    await chooseFile('copy.txt')
    await saveCopy()
    await chooseFile('unsaved.txt')
    await click('.lab-nav button:nth-child(3)')
    await click('.flow-run-action')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(
      fetchMock.mock.calls.map(([, init]) => ((init.body as FormData).get('upload') as File).name),
    ).toEqual(['copy.txt', 'first.txt'])
    await click('.lab-nav button:first-child')
    expect(element('.form-field small').textContent).toContain('unsaved.txt')
  })

  it('切换标签不会中断在途请求，较晚的响应只更新原标签', async () => {
    let resolveFirst!: (response: Response) => void
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveFirst = resolve
      }),
    )
    await fill(address, url + '/first')
    await click('.quick-send')
    await click('.toolbar-primary')
    expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(false)
    expect(element('.lab-opened button').getAttribute('aria-busy')).toBe('true')
    await fill(address, url + '/second')
    fetchMock.mockResolvedValueOnce(new Response('second'))
    await click('.quick-send')
    await vi.waitFor(() => expect(element('.response-body').textContent).toBe('second'))
    resolveFirst(new Response('first'))
    await vi.waitFor(() => expect(storage.get(historyKey)).toHaveLength(2))
    expect(element('.response-body').textContent).toBe('second')
    await click('.lab-opened button')
    expect(input(address).value).toBe(url + '/first')
    expect(element('.response-body').textContent).toBe('first')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('按请求记住 JSON 搜索和原文视图，重新发送后清空旧搜索', async () => {
    await fill(address, url)
    await click('.quick-send')
    await vi.waitFor(() => expect(document.querySelector('.json-tree')).toBeTruthy())
    await click('.toolbar-primary')
    await fill(address, url + '/second')
    await click('.quick-send')
    await vi.waitFor(() => expect(document.querySelector('.json-tree')).toBeTruthy())
    await fill('[aria-label="搜索键或值"]', 'results')
    await click('.lab-opened > div:first-child button')
    expect(input('[aria-label="搜索键或值"]').value).toBe('')
    expect(element('.json-tree').textContent).toContain('demo')
    await click('.response-tools button')
    await click('.lab-opened > div:last-child button')
    expect(input('[aria-label="搜索键或值"]').value).toBe('results')
    await click('.response-tabs > button:nth-child(2)')
    await click('.response-tabs > button:first-child')
    expect(input('[aria-label="搜索键或值"]').value).toBe('results')
    await click('.response-tools button')
    await click('.response-tools button')
    expect(input('[aria-label="搜索键或值"]').value).toBe('results')
    await click('.quick-send')
    await vi.waitFor(() => expect(input('[aria-label="搜索键或值"]').value).toBe(''))
    await click('.lab-opened > div:first-child button')
    expect(element('.response-body code').textContent).toContain('"name":"demo"')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('主动取消和关闭标签均能中止请求，迟到的结果不会生成历史', async () => {
    const pending: ((response: Response) => void)[] = []
    const defer = () => new Promise<Response>((resolve) => pending.push(resolve))
    fetchMock.mockImplementationOnce(defer).mockImplementationOnce(defer)
    await fill(address, url)
    await click('.quick-send')
    await click('.cancel-send')
    expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true)
    expect(element('.response-card').textContent).toContain('已取消')
    await click('.response-error button')
    await click('.toolbar-primary')
    await click('.lab-opened > div:first-child button:last-child')
    const confirmation = useConfirmController()
    expect(confirmation.state.visible).toBe(true)
    confirmation.handleCancel()
    await nextTick()
    expect(fetchMock.mock.calls[1][1].signal?.aborted).toBe(false)
    await click('.lab-opened > div:first-child button:last-child')
    confirmation.handleConfirm()
    await nextTick()
    expect(fetchMock.mock.calls[1][1].signal?.aborted).toBe(true)
    pending.forEach((resolve) => resolve(new Response('late')))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(storage.get(historyKey)).toEqual([])
    expect(input(address).value).toBe('')
    expect(document.querySelector('.response-body')).toBeNull()
  })

  it('从当前响应按原始字段路径提取，不重发请求，原文保留空白和大整数', async () => {
    const raw = '{ "groups": [{ "codes": {"200":"成功"} }], "id": 9876543210123456789 }\n'
    fetchMock.mockResolvedValueOnce(new Response(raw))
    await click('.example-run')
    await vi.waitFor(() => expect(document.querySelector('.json-tree')).toBeTruthy())
    await click('.response-tools button:nth-child(2)')
    await fill('[aria-label="搜索键或值"]', '成功')
    await click('.json-row button:last-child')
    expect(input('[aria-label="JSONPath"]').value).toBe('$.groups[0].codes["200"]')
    await fill('[aria-label="变量名"]', 'statusText')
    await click('.extract-now')
    expect(storage.get(STORAGE_KEYS.API_MANAGER_ENVIRONMENTS)).toMatchObject([
      { variables: [{ key: 'statusText', value: '成功', enabled: true }] },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await click('.response-tools button')
    expect(element('.response-body code').textContent).toBe(raw)
  })

  it('树形预览和字段提取保留长整数，保存后集合使用相同的响应值', async () => {
    const id = '9876543210123456789'
    const body = `{"id":${id},"n":1.200e-5,"tag":1,"tag":2}`
    fetchMock.mockResolvedValueOnce(new Response(body)).mockResolvedValueOnce(new Response(body))
    await fill(address, url)
    await click('.quick-send')
    await vi.waitFor(() => expect(document.querySelector('.json-tree')).toBeTruthy())
    expect(element('.json-tree').textContent).toContain(id)
    await click('.response-tools button:nth-child(2)')
    await click('[aria-label="选择 $.id"]')
    await click('.extract-now')
    expect(storage.get(STORAGE_KEYS.API_MANAGER_ENVIRONMENTS)).toMatchObject([
      { variables: [{ key: 'id', value: id }] },
    ])
    await click('.save-request')
    await submitSave()
    await click('.lab-nav button:nth-child(3)')
    await click('.flow-run-action')
    await vi.waitFor(() => expect(document.querySelector('.flow-response-body')).toBeTruthy())
    expect(element('.flow-response-body').textContent?.replace(/\s/g, '')).toBe(body)
    await click('.flow-inspector-tabs button:nth-child(3)')
    expect(element('.flow-rule-run-results .passed code').textContent).toBe(id)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('网络失败后可重试，空响应与请求错误分开显示', async () => {
    await fill(address, url)
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await click('.quick-send')
    await vi.waitFor(() => expect(element('.response-error').textContent).toContain('CORS'))
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await click('.response-error button')
    await vi.waitFor(() => expect(element('.response-card').textContent).toContain('无响应正文'))
    expect(document.querySelector('.response-error')).toBeNull()
    expect((storage.get(historyKey) as RequestHistoryItem[]).map((h) => h.ok)).toEqual([
      true,
      false,
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('无需先建档，地址和查询参数双向更新，回车发送并还原历史', async () => {
    expect(input(address).value).toBe('')
    await fill(address, url + '?tag=a+b&tag=two#section')
    expect(input('[aria-label="查询参数值 1"]').value).toBe('a b')
    await fill('[aria-label="查询参数值 2"]', 'a/b')
    expect(input(address).value).toBe(url + '?tag=a+b&tag=a%2Fb#section')
    await click('.query-editor .add-table-row')
    await fill('[aria-label="查询参数名 3"]', 'limit')
    await fill('[aria-label="查询参数值 3"]', '25')
    await click('[aria-label="删除查询参数 2"]')
    const outgoing = url + '?tag=a+b&limit=25#section'
    expect(input(address).value).toBe(outgoing)
    input(address).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(fetchMock).toHaveBeenCalledWith(outgoing, expect.objectContaining({ method: 'GET' }))
    await vi.waitFor(() => expect(element('.response-card').textContent).toContain('200'))
    expect(storage.get(itemsKey)).toEqual([])
    expect(storage.get(savedKey)).toEqual([])
    const history = storage.get(historyKey) as RequestHistoryItem[]
    expect(history[0].requestUrl).toBe(url + '?tag=a+b&limit=25')
    app.unmount()
    document.body.replaceChildren()
    mount()
    await nextTick()
    await click('.compact-history button')
    expect(input(address).value).toBe(history[0].requestUrl)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('地址无效或必填参数被清空时不发请求，不增加历史', async () => {
    await fill(address, '/relative')
    await click('.quick-send')
    expect(element('[role=alert]').textContent).toContain('http')
    await click('.catalog-toggle')
    await vi.waitFor(() => expect(document.querySelector('.catalog-item')).toBeTruthy())
    await fill('.search-box input', 'npm 包最新版本')
    await click('.catalog-item')
    await fill('.runtime-param input', '')
    await click('.quick-send')
    expect(element('.request-card [role=alert]').textContent).toContain('package')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(storage.get(historyKey)).toEqual([])
  })

  it('从目录改成独立地址后重开历史，不再带入目录原参数', async () => {
    await click('.catalog-toggle')
    await vi.waitFor(() => expect(document.querySelector('.catalog-item')).toBeTruthy())
    await fill('.search-box input', 'npm 包最新版本')
    await click('.catalog-item')
    await fill('.runtime-param input', 'demo')
    await fill(address, url + '?page=3')
    await click('.quick-send')
    await vi.waitFor(() => expect(storage.get(historyKey)).toHaveLength(1))
    expect(document.querySelector('.compact-history')).toBeNull()
    await click('.lab-nav button:last-child')
    expect((storage.get(historyKey) as RequestHistoryItem[])[0].snapshot?.paramValues).toEqual({})
    await click('.history-list .record button')
    expect(document.querySelector('.runtime-param')).toBeNull()
    await fill('[aria-label="查询参数值 1"]', '4')
    await click('.quick-send')
    expect(fetchMock.mock.calls.map(([address]) => address)).toEqual([
      url + '?page=3',
      url + '?page=4',
    ])
    await click('.catalog-toggle')
    await click('.catalog-item')
    await fill(address, 'https://registry.npmjs.org/{package}/latest')
    expect(input('.runtime-param input').value).toBe('demo')
  })

  it('粘贴 cURL 只导入到新标签，保留原草稿，切换请求方法不会误发正文', async () => {
    await fill(address, url)
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => `curl '${url}/1' --json '{"name":"demo"}'` },
    })
    input(address).dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(true)
    expect(input(address).value).toBe(url + '/1')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(storage.get(itemsKey)).toEqual([])
    expect(storage.get(savedKey)).toEqual([])
    await click('.body-options button')
    const formatted = JSON.stringify({ name: 'demo' }, null, 2)
    expect(input('.request-body-editor textarea').value).toBe(formatted)
    await click('.lab-opened > div:first-child button')
    expect(input(address).value).toBe(url)
    await click('.lab-opened > div:last-child button')
    expect(input('.request-body-editor textarea').value).toBe(formatted)
    await click('.method-select .select-trigger')
    await click('[role=option]:first-child')
    expect(document.querySelector('.request-body-editor')).toBeNull()
    await click('.quick-send')
    expect(fetchMock).toHaveBeenCalledWith(
      url + '/1',
      expect.objectContaining({ method: 'GET', body: undefined }),
    )
  })

  it('保存失败保留输入和原集合，重试只写入一次，刷新后可重开', async () => {
    await fill(address, url)
    await click('.save-request')
    await fill('[aria-label="请求名称"]', '  ')
    expect(input('.api-dialog-submit').disabled).toBe(true)
    await fill('[aria-label="请求名称"]', '示例')
    applyPatch.mockRejectedValueOnce(new Error('QuotaExceededError'))
    await click('.api-dialog-submit')
    await vi.waitFor(() =>
      expect(element('.api-dialog-fields [role=alert]').textContent).toContain('保存失败'),
    )
    expect(input('[aria-label="请求名称"]').value).toBe('示例')
    expect(storage.get(itemsKey)).toEqual([])
    expect(storage.get(savedKey)).toEqual([])
    await submitSave()
    expect(storage.get(itemsKey)).toHaveLength(1)
    expect(storage.get(savedKey)).toHaveLength(1)
    await fill(address, url + '/new')
    await click('.save-request')
    applyPatch.mockRejectedValueOnce(new Error('QuotaExceededError'))
    await click('.api-dialog-submit')
    await vi.waitFor(() =>
      expect(element('.api-dialog-fields [role=alert]').textContent).toContain('保存失败'),
    )
    expect(input(address).value).toBe(url + '/new')
    app.unmount()
    document.body.replaceChildren()
    mount()
    await nextTick()
    await click('.recent-apis button')
    expect(input(address).value).toBe(url)
    expect(element('.lab-opened .selected button').title).toBe('示例')
    expect(applyPatch).toHaveBeenCalledTimes(3)
  })

  it('保存后可重开，副本单独更新，集合按保存的地址执行', async () => {
    await fill(address, url)
    await click('.save-request')
    await fill('[aria-label="请求名称"]', '列表')
    await submitSave()
    await click('.toolbar-primary')
    await click('.recent-apis button')
    expect(input(address).value).toBe(url)
    await saveCopy()
    await fill(address, url + '/1')
    await click('.save-request')
    await submitSave()
    const saved = storage.get(savedKey) as SavedRequest[]
    const apis = storage.get(itemsKey) as ApiItem[]
    expect(saved).toHaveLength(2)
    expect(apis).toHaveLength(2)
    expect(apis.every((a) => a.catalogVisible === false)).toBe(true)
    const addresses = saved.map((s) => apis.find((a) => a.id === s.apiId)?.url)
    expect(addresses).toEqual([url + '/1', url])
    await click('.lab-nav button:nth-child(3)')
    await click('.flow-run-action')
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.map(([address]) => address)).toEqual(addresses),
    )
  })
})

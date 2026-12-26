import { createPreviewBridge } from './bridge.js'

const $ = (id) => document.getElementById(id)
const stage = $('stage')
const status = $('status')
const problem = $('error')
const theme = $('theme')
const mobile = $('mobile')
let dark = matchMedia('(prefers-color-scheme: dark)').matches
let frame, bridge, active, toastTimer
let request = 0

function notify(text) {
  clearTimeout(toastTimer)
  $('toast').textContent = text
  $('toast').hidden = false
  toastTimer = setTimeout(() => {
    $('toast').hidden = true
  }, 2600)
}

function updateTheme() {
  document.documentElement.classList.toggle('dark', dark)
  theme.textContent = dark ? '浅色' : '深色'
  frame?.contentWindow?.postMessage({ kind: 'theme', isDark: dark }, '*')
}

function mount() {
  if (!active) return
  frame = document.createElement('iframe')
  frame.title = active.meta.name
  frame.sandbox = 'allow-scripts allow-forms allow-modals'
  frame.referrerPolicy = 'no-referrer'
  frame.src = '/sandbox.html'
  stage.replaceChildren(frame)
}

window.addEventListener('message', (event) => {
  if (!frame || event.source !== frame.contentWindow || !event.data) return
  const message = event.data
  if (message.kind === 'ready') {
    frame.contentWindow.postMessage(
      {
        kind: 'bootstrap',
        appId: active.appId,
        bundle: active.bundle,
        permissions: active.meta.permissions,
        storage: bridge.snapshot(),
        theme: dark,
        parentOrigin: location.origin,
      },
      '*',
    )
  } else if (message.kind === 'history-back') {
    notify('已在预览首页')
  } else if (message.kind === 'capability' || message.kind === 'fetch') {
    const result = bridge.respond(message)
    frame.contentWindow.postMessage(result, '*')
    if (result.error && message.name?.startsWith('storage.')) notify(result.error)
  }
})

async function load() {
  const id = ++request
  try {
    const res = await fetch('/bundle')
    if (!res.ok) throw new Error('读取应用包失败')
    const data = await res.json()
    if (id !== request) return
    if (data.error) throw new Error(data.error)
    bridge = createPreviewBridge(
      data.appId,
      data.meta.permissions,
      localStorage,
      notify,
      data.cloud,
    )
    active = data
    document.title = data.meta.name + ' · 本地预览'
    $('name').textContent = data.meta.name
    $('version').textContent = 'v' + data.meta.version
    problem.hidden = true
    status.textContent = '本地预览'
    $('clear').disabled = false
    mount()
  } catch (error) {
    if (id !== request) return
    status.textContent = '预览失败'
    problem.textContent = error.message
    problem.hidden = false
  }
}

theme.onclick = () => {
  dark = !dark
  updateTheme()
}
mobile.onclick = () => {
  const enabled = stage.classList.toggle('mobile')
  mobile.setAttribute('aria-pressed', String(enabled))
  mobile.textContent = enabled ? '桌面' : '手机'
}
$('reload').onclick = load
$('clear').onclick = () => {
  if (bridge && confirm('清空此应用的本地预览数据？')) {
    bridge.clear()
    mount()
  }
}
updateTheme()
const events = new EventSource('/events')
events.onmessage = load
events.onerror = () => {
  status.textContent = '正在重连…'
}

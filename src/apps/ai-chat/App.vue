<script setup lang="ts">
import { ref, reactive, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { defineAsyncComponent } from 'vue'
import { USER_INFO_KEY } from '@/lib/constants'
import { takeTransfer } from '@/lib/app-transfer'
import {
  Sparkles,
  Paperclip,
  Search,
  Ellipsis,
  BookOpenText,
  ArrowUp,
  ArrowDown,
  X,
} from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import Popover from '@/components/common/Popover.vue'
import { useRouter } from 'vue-router'
import { getStorage, removeStorage, setStorage } from '@/lib/storage'
import { copyToClipboard } from '@/utils/clipboard'
import { downloadFile } from '@/utils/common'
import { useConfirm } from '@/composables/useConfirm'
import { useLatestRequest } from '@/composables/useLatestRequest'
import MarkdownView from '@/components/common/MarkdownView.vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import { STORAGE_KEYS } from '@/config/storage-keys'
import ChatSidebar from './components/ChatSidebar.vue'
import {
  fetchProviders,
  forkConversation,
  fetchConversationPage,
  fetchConversation,
  deleteConversation,
  renameConversation,
  resolveModelSelection,
  type ProviderMeta,
  type ModelOption,
  type ChatMessage,
  type ConversationSummary,
} from './config'
import { ChatStreamError, useChatStream } from './composables/useChatStream'
import { PARTIAL_ANSWER_WARNING_CODES, resolveModelFailure } from './model-failure'
import {
  conversationToJson,
  conversationToMarkdown,
  safeConversationFilename,
} from './conversation-utils'

defineOptions({ name: 'AIChatView' })

const ConversationStarters = defineAsyncComponent(
  () => import('./components/ConversationStarters.vue'),
)
const Drawer = defineAsyncComponent(() => import('@/components/common/Drawer.vue'))

interface Message {
  id: string
  serverId?: number
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
}

const SaveToNotebook = defineAsyncComponent(
  () => import('@/components/business/SaveToNotebook.vue'),
)

/** 会话元数据（不含消息，服务端为主、本地仅保留容错缓存） */
type ChatSession = ConversationSummary

const router = useRouter()
const { confirm } = useConfirm()

const sessions = ref<ChatSession[]>([])
const sessionQuery = ref('')
const matchingIds = ref<Set<string> | null>(null)
const sessionPage = ref(1)
const sessionsHasMore = ref(false)
const sessionsLoading = ref(false)
const currentSessionId = ref<string | null>(null)
const currentMessages = ref<Message[]>([])
const inputMessage = ref('')
const editingTarget = ref<{ index: number; serverId: number } | null>(null)
const isLoading = ref(false)
const historyLoading = ref(false)
const historyRequest = useLatestRequest()
const sessionsRequest = useLatestRequest()
let disposed = false
const providers = ref<ProviderMeta[]>([])
const selectedProviderId = ref(getStorage<string>(STORAGE_KEYS.AI_CHAT_PROVIDER, '') || '')
const selectedModel = ref('')
const lastResolvedModel = ref('')

const FALLBACK_PROVIDER: ProviderMeta = { id: '', name: 'AI 助手', models: [], defaultModel: '' }
const currentProvider = computed<ProviderMeta>(
  () => providers.value.find((p) => p.id === selectedProviderId.value) || FALLBACK_PROVIDER,
)

const modelOptions = computed<SelectOption[]>(() =>
  providers.value.flatMap((p) =>
    p.models.map((m) => ({ label: p.name + ' · ' + m.name, value: JSON.stringify([p.id, m.id]) })),
  ),
)
function chooseModel(raw: string | number) {
  if (!raw) return
  const [provider, model] = JSON.parse(String(raw))
  selectProvider(provider)
  selectedModel.value = model
}

const isMobile = ref(window.innerWidth <= 768)
const showSidebar = ref(!isMobile.value)
const error = ref('')
const suggestedModel = ref<ModelOption | null>(null)
const errorLevel = ref<'error' | 'warning'>('error')

function showError(
  message: string,
  suggestion: ModelOption | null = null,
  level: 'error' | 'warning' = 'error',
) {
  error.value = message
  suggestedModel.value = suggestion
  errorLevel.value = level
}

function clearError() {
  error.value = ''
  suggestedModel.value = null
  errorLevel.value = 'error'
}

function switchToSuggestedModel() {
  if (!suggestedModel.value) return
  selectedModel.value = suggestedModel.value.id
  lastResolvedModel.value = ''
  clearError()
}

const streamRequest = useLatestRequest()

/** 中止正在进行的流式请求，避免旧流继续推送增量或造成内存泄漏 */
const abortActiveStream = () => {
  streamRequest.cancel()
  isLoading.value = false
}
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const messagesContainer = ref<HTMLDivElement | null>(null)
const isUserScrolled = ref(false)
const showScrollToBottom = ref(false)

const account = (() => {
  try {
    return JSON.parse(localStorage.getItem(USER_INFO_KEY) || '{}')?.id || 'local'
  } catch {
    return 'local'
  }
})()
const space = (key: string) => 'chat:' + account + ':' + key
type SessionLabels = Record<string, { pin?: boolean; archived?: boolean; folder?: string }>
const labels = ref<SessionLabels>(getStorage<SessionLabels>(space('labels')) || {})
const drafts = getStorage<Record<string, string>>(space('drafts')) || {}
const origins = ref(getStorage<Record<string, string>>(space('origins')) || {})
const more = ref(false)
const prompts = ref(false)
const promptItems = ref(
  getStorage<string[]>(space('prompts')) || [
    '请提炼关键结论并列出下一步行动。',
    '请审阅下面的代码，按严重程度给出修改建议。',
  ],
)
const promptInput = ref('')
const inPage = ref('')
const findOpen = ref(false)
const matchIndex = ref(0)
const matches = computed(() =>
  currentMessages.value.flatMap((m, i) =>
    inPage.value.trim() && m.content.toLowerCase().includes(inPage.value.trim().toLowerCase())
      ? [i]
      : [],
  ),
)
function jump(step = 0) {
  const list = matches.value
  if (!list.length) return
  matchIndex.value = step ? (matchIndex.value + step + list.length) % list.length : 0
  nextTick(() =>
    messagesContainer.value
      ?.querySelectorAll('.message')
      [list[matchIndex.value]]?.scrollIntoView?.({ block: 'center' }),
  )
}
watch(inPage, () => jump())
const fileInput = ref<HTMLInputElement>()
const attachment = ref<{ name: string; image?: string; text?: string }>()
const supportsImage = computed(
  () => currentProvider.value.models.find((m) => m.id === selectedModel.value)?.image,
)
let readVersion = 0
async function attach() {
  const file = fileInput.value?.files?.[0]
  if (!file) return
  fileInput.value!.value = ''
  const version = ++readVersion
  try {
    const image = /^image\/(png|jpeg|webp)$/.test(file.type)
    if (image && !supportsImage.value) throw Error('请选择支持图片的模型')
    if (file.size > (image ? 1024 * 1024 : 48000))
      throw Error(image ? '图片不能超过 1 MB' : '文本附件不能超过 48 KB')
    if (!image && !/\.(txt|md|json|ts|js|css|vue|py|csv|html|yaml|yml|xml|log)$/i.test(file.name))
      throw Error('不支持的附件类型')
    const data = image
      ? await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(Error('读取图片失败'))
          reader.readAsDataURL(file)
        })
      : await file.text()
    if (version === readVersion)
      attachment.value = image ? { name: file.name, image: data } : { name: file.name, text: data }
  } catch (e) {
    if (version === readVersion) showError(e instanceof Error ? e.message : '读取失败')
  }
}
function storePrompts() {
  setStorage(space('prompts'), promptItems.value)
}
function addPrompt() {
  if (!promptInput.value.trim()) return
  promptItems.value = [
    promptInput.value.trim(),
    ...promptItems.value.filter((item) => item !== promptInput.value.trim()),
  ]
  promptInput.value = ''
  storePrompts()
}
const comparing = ref(false)
const originalAnswer = ref('')
const regeneratedIndex = ref(-1)
const regeneratedAnswer = computed(() => {
  const message = currentMessages.value[regeneratedIndex.value]
  return message?.role === 'assistant' ? message.content : ''
})
const branching = ref(false)
let selectionVersion = 0
function saveDraft(id: string | null, text: string) {
  if (!id) return
  if (text.trim()) drafts[id] = text
  else delete drafts[id]
  setStorage(space('drafts'), drafts)
}
watch(
  inputMessage,
  (text) => {
    if (!editingTarget.value) saveDraft(currentSessionId.value, text)
  },
  { flush: 'sync' },
)
watch(labels, (value) => setStorage(space('labels'), value), { deep: true })
watch(
  currentSessionId,
  (id) => {
    selectionVersion++
    readVersion++
    more.value = false
    attachment.value = undefined
    originalAnswer.value = ''
    regeneratedIndex.value = -1
    comparing.value = false
    inPage.value = ''
    findOpen.value = false
    inputMessage.value = id ? drafts[id] || '' : ''
  },
  { flush: 'sync' },
)
/** 只复制分叉点之前的消息。原会话及其后续回答保持不变。 */
async function fork(count: number) {
  const source = currentSessionId.value
  if (!source || branching.value || isLoading.value) return false
  const version = selectionVersion
  branching.value = true
  try {
    const through = currentMessages.value[count - 1]?.serverId
    if (count && !through) throw Error('消息尚未保存')
    const branch = through ? await forkConversation(source, through) : null
    const data = branch ? await fetchConversation(branch.id) : null
    if (disposed || version !== selectionVersion) return false
    const session = branch
      ? {
          ...branch,
          provider: selectedProviderId.value,
          model: selectedModel.value,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
      : createSession()
    if (branch) sessions.value.unshift(session)
    origins.value[session.id] = source
    setStorage(space('origins'), origins.value)
    currentSessionId.value = session.id
    currentMessages.value =
      data?.messages.map((m) => ({
        id: generateId(),
        serverId: m.id,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp || Date.now(),
      })) || []
    saveSessions()
    return true
  } catch (e) {
    if (version === selectionVersion) showError(e instanceof Error ? e.message : '分支创建失败')
    return false
  } finally {
    branching.value = false
  }
}

const sortedSessions = computed(() => [...sessions.value].sort((a, b) => b.updatedAt - a.updatedAt))

const sidebarSessions = computed(() => {
  const ids = matchingIds.value
  return ids ? sortedSessions.value.filter((session) => ids.has(session.id)) : sortedSessions.value
})

const canSend = computed(
  () =>
    inputMessage.value.trim() &&
    selectedProviderId.value &&
    selectedModel.value &&
    !isLoading.value &&
    !historyLoading.value &&
    !branching.value &&
    (!attachment.value?.image || supportsImage.value),
)

const goBack = () => {
  router.push('/')
}

/** 切换平台：更新选中值、持久化、并把模型重置为该平台的默认值（或本地记忆） */
const selectProvider = (raw?: string | number) => {
  const id = String(raw ?? selectedProviderId.value)
  const meta = providers.value.find((p) => p.id === id)
  if (!meta) return
  selectedProviderId.value = id
  setStorage(STORAGE_KEYS.AI_CHAT_PROVIDER, id)
  selectedModel.value = resolveModelSelection(
    meta,
    getStorage<string>(`${STORAGE_KEYS.AI_CHAT_MODEL_PREFIX}${id}`, ''),
  )
}

const generateId = () => crypto.randomUUID()

const createSession = (): ChatSession => {
  const session: ChatSession = {
    id: generateId(),
    title: '新对话',
    provider: selectedProviderId.value || null,
    model: selectedModel.value || null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  sessions.value.push(session)
  saveSessions()
  return session
}

/** 新建并直接跳转到空会话：新会话必为空，不请求 /messages */
const startNewConversation = () => {
  const s = createSession()
  currentSessionId.value = s.id
  currentMessages.value = []
  if (isMobile.value) {
    showSidebar.value = false
  }
}

const switchSession = (id: string) => {
  abortActiveStream()
  currentSessionId.value = id
  currentMessages.value = []
  clearError()
  if (isMobile.value) {
    showSidebar.value = false
  }
  loadMessages(id)
}

const deleteSession = async (id: string) => {
  const idx = sessions.value.findIndex((s) => s.id === id)
  if (idx === -1) return
  if (id === currentSessionId.value && isLoading.value) {
    showError('请等待当前回答结束后再删除会话')
    return
  }

  if (!(await confirm('确定删除这个会话及全部消息？')) || disposed) return
  try {
    await deleteConversation(id)
  } catch (reason) {
    // 尚未发送过消息的新会话只存在本地，服务端返回 404 时仍可正常移除。
    const status =
      reason && typeof reason === 'object' && 'status' in reason
        ? Number((reason as { status?: unknown }).status)
        : 0
    if (status !== 404) {
      showError(reason instanceof Error ? reason.message : '删除会话失败')
      return
    }
  }

  saveDraft(id, '')
  delete labels.value[id]
  delete origins.value[id]
  setStorage(space('origins'), origins.value)
  const currentIndex = sessions.value.findIndex((session) => session.id === id)
  if (currentIndex >= 0) sessions.value.splice(currentIndex, 1)
  if (currentSessionId.value === id) {
    const next = sortedSessions.value[0]
    if (next) {
      currentSessionId.value = next.id
      await loadMessages(next.id)
    } else {
      currentSessionId.value = null
      currentMessages.value = []
    }
  }
  saveSessions()
}

const saveSessions = () => {
  setStorage(space('sessions'), sessions.value)
}

const loadSessions = async (options: { query?: string; page?: number; append?: boolean } = {}) => {
  const localFallback = getStorage<ChatSession[]>(space('sessions'), []) ?? []
  const query = options.query ?? sessionQuery.value
  const page = options.page || 1
  const request = sessionsRequest.start()
  sessionQuery.value = query
  sessionsLoading.value = true
  try {
    const result = await fetchConversationPage({ query, page, limit: 50 }, request.signal)
    if (!request.isCurrent()) return
    // 搜索只筛选侧栏。当前会话仍需用于导出、重命名和接收流式结果。
    if (query || options.append) {
      const existing = new Set(sessions.value.map((item) => item.id))
      sessions.value.push(...result.items.filter((item) => !existing.has(item.id)))
    } else {
      const ids = new Set(result.items.map((item) => item.id))
      const retained = localFallback.filter(
        (item) => !ids.has(item.id) && drafts[item.id] && item.title === '新对话',
      )
      const active = currentSession.value
      if (active && !ids.has(active.id) && !retained.some((item) => item.id === active.id))
        retained.push(active)
      sessions.value = [...retained, ...result.items]
    }
    if (query) {
      const ids = options.append && matchingIds.value ? matchingIds.value : new Set<string>()
      for (const item of result.items) ids.add(item.id)
      matchingIds.value = ids
    } else matchingIds.value = null
    sessionQuery.value = query
    sessionPage.value = result.page
    sessionsHasMore.value = result.hasMore
    if (!query) saveSessions()
  } catch (reason) {
    if (!request.isCurrent()) return
    if (!options.append && !query) {
      matchingIds.value = null
      sessions.value = localFallback
    }
    showError(reason instanceof Error ? reason.message : '加载会话列表失败')
  } finally {
    if (request.isCurrent()) sessionsLoading.value = false
    request.finish()
  }
}

const searchSessions = (query: string) => {
  void loadSessions({ query, page: 1 })
}

const loadMoreSessions = () => {
  if (!sessionsHasMore.value || sessionsLoading.value) return
  void loadSessions({ query: sessionQuery.value, page: sessionPage.value + 1, append: true })
}

const renameSession = async (id: string, title: string) => {
  try {
    await renameConversation(id, title)
    const session = sessions.value.find((item) => item.id === id)
    if (session) session.title = title.trim()
    saveSessions()
  } catch (reason) {
    showError(reason instanceof Error ? reason.message : '重命名会话失败')
  }
}

/** 拉取服务端已配置的平台 + 模型列表 */
const loadProviders = async () => {
  try {
    const list = await fetchProviders()
    if (disposed) return
    providers.value = list
    if (list.length === 0) {
      selectedProviderId.value = ''
      selectedModel.value = ''
      showError('没有可用的 AI 平台或免费模型')
      return
    }
    const stored = getStorage<string>(STORAGE_KEYS.AI_CHAT_PROVIDER, '')
    const valid = list.some((p) => p.id === stored)
    if (!valid) {
      selectedProviderId.value = list[0].id
      setStorage(STORAGE_KEYS.AI_CHAT_PROVIDER, list[0].id)
    }
    const meta = list.find((p) => p.id === selectedProviderId.value)
    selectedModel.value = meta
      ? resolveModelSelection(
          meta,
          getStorage<string>(`${STORAGE_KEYS.AI_CHAT_MODEL_PREFIX}${selectedProviderId.value}`, ''),
        )
      : ''
  } catch {
    if (disposed) return
    showError('加载平台列表失败，请检查服务端是否已启动并配置 API Key')
  }
}

/** 打开会话时，从服务端拉取历史消息并还原平台/模型 */
const loadMessages = async (id: string) => {
  const request = historyRequest.start()
  historyLoading.value = true
  try {
    const data = await fetchConversation(id, request.signal)
    if (!request.isCurrent()) return
    currentMessages.value = (data.messages || []).map((m: ChatMessage) => ({
      id: generateId(),
      serverId: m.id,
      role: m.role,
      content: m.content,
      timestamp: m.timestamp || Date.now(),
    }))
    if (data.provider && providers.value.some((p) => p.id === data.provider)) {
      selectedProviderId.value = data.provider
      setStorage(STORAGE_KEYS.AI_CHAT_PROVIDER, data.provider)
      const provider = providers.value.find((item) => item.id === data.provider)
      if (provider) selectedModel.value = resolveModelSelection(provider, data.model)
    }
    const sess = sessions.value.find((s) => s.id === id)
    if (!sess) {
      sessions.value.push({
        id,
        title: data.title,
        provider: data.provider,
        model: data.model,
        createdAt: data.messages[0]?.timestamp || Date.now(),
        updatedAt: data.messages.at(-1)?.timestamp || Date.now(),
      })
      saveSessions()
    } else if (data.title) {
      sess.title = data.title
      sess.provider = data.provider
      sess.model = data.model
      saveSessions()
    }
  } catch (reason) {
    if (!request.isCurrent()) return
    currentMessages.value = []
    const status =
      reason && typeof reason === 'object' && 'status' in reason ? Number(reason.status) : 0
    if (status !== 404) showError('加载会话失败，请重新选择会话重试')
  } finally {
    if (request.isCurrent()) historyLoading.value = false
    request.finish()
  }
}

const isAtBottom = () => {
  if (!messagesContainer.value) return true
  const { scrollTop, scrollHeight, clientHeight } = messagesContainer.value
  return scrollHeight - scrollTop - clientHeight < 50
}

const scrollToBottom = () => {
  if (!isUserScrolled.value && messagesContainer.value) {
    messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
  }
}

const scrollToBottomForce = () => {
  if (messagesContainer.value) {
    messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
    isUserScrolled.value = false
    showScrollToBottom.value = false
  }
}

const handleScroll = () => {
  if (!messagesContainer.value) return
  const atBottom = isAtBottom()
  isUserScrolled.value = !atBottom
  showScrollToBottom.value = !atBottom
}

const formatTime = (ts: number) => {
  const d = new Date(ts)
  const now = new Date()
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()

  const time = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  if (isToday) return time
  return `${d.getMonth() + 1}/${d.getDate()} ${time}`
}

const sendMessage = async () => {
  if (!canSend.value) return
  const draft = inputMessage.value.trim()
  const file = attachment.value
  const messageText = file
    ? draft + '\n\n附件 ' + file.name + (file.text ? '\n' + file.text : '')
    : draft
  if (new TextEncoder().encode(messageText).length > 64000) {
    showError('消息超过 64 KB，请缩短后发送')
    return
  }
  if (editingTarget.value) {
    const index = editingTarget.value.index
    if (!(await fork(index))) return
  }
  clearError()

  // 开始新请求前先释放可能仍在进行的上一个流，确保同一时刻只有一条活跃流
  const convId = currentSessionId.value || createSession().id
  currentSessionId.value = convId
  abortActiveStream()
  const stream = streamRequest.start()
  const isCurrentStream = stream.isCurrent
  const requestProviderId = selectedProviderId.value
  const requestProvider =
    providers.value.find((provider) => provider.id === requestProviderId) || currentProvider.value
  const requestModelId = selectedModel.value
  let resolvedRequestModelId = ''

  const rollbackMessages = currentMessages.value.map((message) => ({ ...message }))
  const userMessage = reactive<Message>({
    id: generateId(),
    role: 'user',
    content: messageText,
    timestamp: Date.now(),
  })
  currentMessages.value.push(userMessage)
  editingTarget.value = null
  attachment.value = undefined
  const session = sessions.value.find((s) => s.id === convId)
  if (session) {
    if (session.title === '新对话') {
      session.title =
        userMessage.content.slice(0, 20) + (userMessage.content.length > 20 ? '...' : '')
    }
    session.provider = selectedProviderId.value
    session.model = selectedModel.value
    session.updatedAt = Date.now()
    saveSessions()
  }

  inputMessage.value = ''
  isLoading.value = true

  await nextTick()
  if (!isCurrentStream()) return
  scrollToBottom()

  // 完整上下文发给服务端做转发；服务端只落库「最新一轮」user+assistant
  const apiMessages = currentMessages.value
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: m.content }))

  const assistantMessage = reactive<Message>({
    id: generateId(),
    role: 'assistant',
    content: '',
    timestamp: Date.now(),
  })
  currentMessages.value.push(assistantMessage)

  const { streamChat } = useChatStream()
  let scrollFrame: number | null = null

  try {
    for await (const delta of streamChat({
      conversationId: convId,
      provider: requestProviderId,
      model: requestModelId,
      messages: apiMessages,
      signal: stream.signal,
      image: file?.image,
      onModelResolved: (usedModel) => {
        resolvedRequestModelId = usedModel
        if (!isCurrentStream()) return
        if (selectedProviderId.value !== requestProviderId) return
        lastResolvedModel.value = usedModel
        if (!currentProvider.value.models.some((option) => option.id === usedModel)) return
        selectedModel.value = usedModel
        const activeSession = sessions.value.find((item) => item.id === convId)
        if (activeSession) {
          activeSession.model = usedModel
          saveSessions()
        }
      },
      onPersisted: (persisted) => {
        if (!isCurrentStream()) return
        if (persisted.userMessageId) userMessage.serverId = persisted.userMessageId
        if (persisted.assistantMessageId) {
          assistantMessage.serverId = persisted.assistantMessageId
        }
        const activeSession = sessions.value.find((item) => item.id === convId)
        if (activeSession) {
          activeSession.title = persisted.title
          activeSession.updatedAt = Date.now()
          saveSessions()
        }
      },
    })) {
      // 若已切换到其它会话，跳过写入（旧流会被 watch/abort 及时中止，这里是兜底）
      if (!isCurrentStream()) break
      assistantMessage.content += delta
      if (scrollFrame === null) {
        scrollFrame = requestAnimationFrame(() => {
          scrollFrame = null
          if (isCurrentStream()) scrollToBottom()
        })
      }
    }
    if (!isCurrentStream()) return
    const sess = sessions.value.find((s) => s.id === convId)
    if (sess) {
      sess.provider = requestProviderId
      sess.model = resolvedRequestModelId || requestModelId
      sess.updatedAt = Date.now()
      saveSessions()
    }
  } catch (err: unknown) {
    if (!isCurrentStream() || (err instanceof Error && err.name === 'AbortError')) return
    const code = err instanceof ChatStreamError ? err.code : 'AI_STREAM_ERROR'
    const failedModelId = resolvedRequestModelId || requestModelId
    const hasPartialAnswer = Boolean(assistantMessage.content.trim())
    if (hasPartialAnswer && code === 'PERSISTENCE_FAILED') {
      // 回答已完整收到，只是落库失败，不该用红色报错吓用户。
      showError('回答已生成，但保存会话失败，请刷新后检查记录。', null, 'warning')
    } else if (hasPartialAnswer && PARTIAL_ANSWER_WARNING_CODES.has(code)) {
      // 已经收到部分回答：降级为警告，保留内容供复制/重新生成。
      showError('回答可能不完整，已保留收到的部分内容，可点击重新生成。', null, 'warning')
    } else {
      const notice = resolveModelFailure(requestProvider.models, failedModelId, code)
      showError(notice.message, notice.suggestedModel)
    }
    // 保留已收到的部分回答供复制；错误提示不作为下一轮对话上下文。
    if (!assistantMessage.content) {
      currentMessages.value = rollbackMessages
      if (!inputMessage.value) {
        inputMessage.value = draft
        attachment.value = file
      }
    }
  } finally {
    if (scrollFrame !== null) cancelAnimationFrame(scrollFrame)
    if (isCurrentStream()) {
      stream.finish()
      isLoading.value = false
      await nextTick()
      if (!disposed && currentSessionId.value === convId) scrollToBottom()
    }
  }
}

const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    sendMessage()
  }
}

const editMessage = (index: number) => {
  const message = currentMessages.value[index]
  if (isLoading.value || message?.role !== 'user' || !message.serverId) return
  editingTarget.value = { index, serverId: message.serverId }
  inputMessage.value = message.content
  nextTick(() => textareaRef.value?.focus())
}

const cancelEditing = () => {
  inputMessage.value = drafts[currentSessionId.value || ''] || ''
  editingTarget.value = null
}
async function regenerateMessage(index: number) {
  const answer = currentMessages.value[index]
  const question = currentMessages.value[index - 1]
  if (!answer?.serverId || question?.role !== 'user' || !canRegenerate.value) return
  if (await fork(index - 1)) {
    originalAnswer.value = answer.content
    regeneratedIndex.value = currentMessages.value.length + 1
    inputMessage.value = question.content
    await sendMessage()
    if (!regeneratedAnswer.value) originalAnswer.value = ''
  }
}
const canRegenerate = computed(() => !isLoading.value && !branching.value && !!selectedModel.value)
const stopGenerating = () => {
  abortActiveStream()
}

const currentSession = computed(() =>
  sessions.value.find((session) => session.id === currentSessionId.value),
)

const exportConversationJson = () => {
  if (!currentSession.value) return
  downloadFile(
    `ai-${safeConversationFilename(currentSession.value.title)}.json`,
    conversationToJson(currentSession.value, currentMessages.value),
    'application/json;charset=utf-8',
  )
}

const exportConversationMarkdown = () => {
  if (!currentSession.value) return
  downloadFile(
    `ai-${safeConversationFilename(currentSession.value.title)}.md`,
    conversationToMarkdown(currentSession.value, currentMessages.value),
    'text/markdown;charset=utf-8',
  )
}

/** 菜单项自己收起浮层，不依赖容器上的点击冒泡 */
function runMenuAction(action: () => void) {
  more.value = false
  action()
}

const deleteCurrentConversation = async () => {
  if (!currentSessionId.value) return
  await deleteSession(currentSessionId.value)
  if (!currentSessionId.value) startNewConversation()
}

const autoResize = () => {
  if (textareaRef.value) {
    textareaRef.value.style.height = 'auto'
    textareaRef.value.style.height = Math.min(textareaRef.value.scrollHeight, 120) + 'px'
  }
}

watch(inputMessage, () => {
  nextTick(autoResize)
})

/** 切换会话时释放上一个流，避免旧流把增量写进新会话 */
watch(
  currentSessionId,
  () => {
    abortActiveStream()
    historyRequest.cancel()
    historyLoading.value = false
    editingTarget.value = null
  },
  { flush: 'sync' },
)

watch(selectedModel, (val) => {
  setStorage(`${STORAGE_KEYS.AI_CHAT_MODEL_PREFIX}${selectedProviderId.value}`, val)
})

const handleResize = () => {
  isMobile.value = window.innerWidth <= 768
  if (isMobile.value) {
    showSidebar.value = false
  }
}

const copiedMessageId = ref<string | null>(null)

const copyMessage = (content: string, messageId: string) =>
  copyToClipboard(content, () => {
    copiedMessageId.value = messageId
    setTimeout(() => {
      copiedMessageId.value = null
    }, 2000)
  })

onMounted(async () => {
  await Promise.all([loadSessions(), loadProviders()])
  if (disposed) return
  // 初始化期间用户可能已新建或选择会话，不能再覆盖他的选择。
  if (!currentSessionId.value) {
    const existing = sortedSessions.value.find((item) => !labels.value[item.id]?.archived)
    if (existing) switchSession(existing.id)
    else startNewConversation()
  }
  const incoming = takeTransfer('chat')
  if (incoming) {
    startNewConversation()
    inputMessage.value = incoming.text
  }
  const draft = getStorage<{ text?: string }>(STORAGE_KEYS.AI_CHAT_DRAFT)
  if (!incoming && draft?.text) {
    startNewConversation()
    inputMessage.value = draft.text
    removeStorage(STORAGE_KEYS.AI_CHAT_DRAFT)
    await nextTick()
    textareaRef.value?.focus()
  }
  if (isMobile.value) {
    showSidebar.value = false
  }
  if (!disposed) window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  disposed = true
  abortActiveStream()
  window.removeEventListener('resize', handleResize)
})
</script>

<template>
  <div class="chat-page">
    <aside v-if="!isMobile" class="sidebar" :class="{ collapsed: !showSidebar }">
      <ChatSidebar
        :show-sidebar="showSidebar"
        :sessions="sidebarSessions"
        :initial-query="sessionQuery"
        v-model:labels="labels"
        :current-id="currentSessionId"
        :loading="sessionsLoading"
        :has-more="sessionsHasMore"
        @back="goBack"
        @new="startNewConversation"
        @select="switchSession"
        @delete="deleteSession"
        @rename="renameSession"
        @search="searchSessions"
        @load-more="loadMoreSessions"
      />
    </aside>

    <Drawer v-else :open="showSidebar" :width="260" :no-padding="true" @close="showSidebar = false">
      <ChatSidebar
        :show-sidebar="true"
        :sessions="sidebarSessions"
        :initial-query="sessionQuery"
        v-model:labels="labels"
        :current-id="currentSessionId"
        :loading="sessionsLoading"
        :has-more="sessionsHasMore"
        @back="goBack"
        @new="startNewConversation"
        @select="switchSession"
        @delete="deleteSession"
        @rename="renameSession"
        @search="searchSessions"
        @load-more="loadMoreSessions"
      />
    </Drawer>

    <main class="chat-main">
      <header class="chat-header">
        <button
          class="btn-icon sidebar-toggle"
          aria-label="打开会话列表"
          :aria-expanded="showSidebar"
          @click="showSidebar = !showSidebar"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M3 12h18M3 6h18M3 18h18" />
          </svg>
        </button>
        <div class="header-center">
          <CustomSelect
            :model-value="JSON.stringify([selectedProviderId, selectedModel])"
            :options="modelOptions"
            placeholder="选择模型"
            aria-label="平台和模型"
            size="sm"
            @change="chooseModel"
          />
        </div>
        <div class="header-actions">
          <button class="btn-icon" aria-label="查找消息" @click="findOpen = !findOpen">
            <Search :size="17" />
          </button>
          <Popover v-model:open="more">
            <template #trigger="{ toggle }">
              <button class="btn-icon" aria-label="更多操作" :aria-expanded="more" @click="toggle">
                <Ellipsis :size="18" />
              </button>
            </template>
            <div class="chat-menu">
              <button
                :disabled="!currentMessages.length"
                @click="runMenuAction(exportConversationMarkdown)"
              >
                导出 Markdown
              </button>
              <button
                :disabled="!currentMessages.length"
                @click="runMenuAction(exportConversationJson)"
              >
                导出 JSON
              </button>
              <button class="danger" @click="runMenuAction(deleteCurrentConversation)">
                删除会话
              </button>
            </div>
          </Popover>
        </div>
      </header>
      <div v-if="findOpen" class="chat-find">
        <input
          v-model="inPage"
          aria-label="查找当前会话"
          placeholder="查找当前会话"
          @keydown.enter="jump(1)"
          @keydown.esc="findOpen = false"
        />
        <small>{{ matches.length ? matchIndex + 1 : 0 }} / {{ matches.length }}</small>
        <button aria-label="上一个" @click="jump(-1)"><ArrowUp :size="15" /></button
        ><button aria-label="下一个" @click="jump(1)"><ArrowDown :size="15" /></button
        ><button aria-label="关闭查找" @click="findOpen = false"><X :size="15" /></button>
      </div>
      <div v-if="currentSessionId && origins[currentSessionId]" class="branch-bar">
        <button @click="switchSession(origins[currentSessionId])">← 原会话</button>
        <button v-if="originalAnswer && regeneratedAnswer" @click="comparing = true">
          对比回答
        </button>
      </div>

      <div ref="messagesContainer" class="messages-area" @scroll="handleScroll">
        <div v-if="historyLoading" class="welcome" role="status">正在加载会话…</div>
        <div v-else-if="currentMessages.length === 0" class="welcome">
          <div class="welcome-icon"><Sparkles :size="34" /></div>
          <h2>今天想聊些什么？</h2>

          <ConversationStarters v-if="currentSessionId" @select="inputMessage = $event" />
        </div>

        <template v-else>
          <div
            v-for="(msg, index) in currentMessages"
            :key="msg.id"
            class="message"
            :class="[msg.role, { found: findOpen && matches[matchIndex] === index }]"
          >
            <div class="message-avatar">
              <span v-if="msg.role === 'user'">👤</span>
              <span v-else>🤖</span>
            </div>
            <div class="message-body">
              <template v-if="msg.role === 'assistant'">
                <div v-if="msg.content" class="message-content">
                  <MarkdownView
                    :content="msg.content"
                    :streaming="isLoading && msg === currentMessages.at(-1)"
                  />
                </div>
                <div
                  v-else-if="isLoading && index === currentMessages.length - 1"
                  class="typing-indicator"
                >
                  <span></span><span></span><span></span>
                </div>
              </template>
              <div v-else class="message-content">{{ msg.content }}</div>
              <div class="message-meta">
                <span class="message-time">{{ formatTime(msg.timestamp) }}</span>
                <template
                  v-if="
                    msg.role === 'assistant' &&
                    msg.content &&
                    !(isLoading && index === currentMessages.length - 1)
                  "
                >
                  <SaveToNotebook :title="currentSession?.title || 'AI 对话'" :text="msg.content" />
                  <button
                    v-if="msg.serverId"
                    class="copy-btn"
                    :disabled="isLoading || branching"
                    @click="fork(index + 1)"
                  >
                    创建分支
                  </button>
                </template>
                <button
                  v-if="msg.role === 'user' && msg.serverId"
                  class="copy-btn"
                  title="编辑此问题并重新发送"
                  @click="editMessage(index)"
                >
                  编辑重发
                </button>
                <button
                  v-if="msg.role === 'assistant' && msg.content && msg.serverId"
                  class="copy-btn"
                  title="用当前模型在新分支中重新生成"
                  :disabled="!canRegenerate"
                  @click="regenerateMessage(index)"
                >
                  重新生成
                </button>
                <button
                  v-if="msg.role === 'assistant' && msg.content"
                  class="copy-btn"
                  :class="{ copied: copiedMessageId === msg.id }"
                  @click="copyMessage(msg.content, msg.id)"
                  :title="copiedMessageId === msg.id ? '已复制' : '复制'"
                >
                  <svg
                    v-if="copiedMessageId !== msg.id"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                  >
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <svg
                    v-else
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </template>
      </div>

      <Transition name="fade">
        <button
          v-if="showScrollToBottom"
          class="scroll-to-bottom-btn"
          @click="scrollToBottomForce"
          title="滚动到底部"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </Transition>

      <div v-if="error" class="error-bar" :class="{ warning: errorLevel === 'warning' }">
        <span>{{ error }}</span>
        <div class="error-actions">
          <button
            v-if="suggestedModel"
            class="error-switch"
            :title="`切换到 ${suggestedModel.name}`"
            @click="switchToSuggestedModel"
          >
            切换到 {{ suggestedModel.name }}
          </button>
          <button class="error-dismiss" aria-label="关闭错误提示" @click="clearError">×</button>
        </div>
      </div>

      <div class="input-area">
        <div v-if="editingTarget" class="editing-banner">
          <span>编辑后将创建新分支</span>
          <button @click="cancelEditing">取消</button>
        </div>
        <div v-if="attachment" class="branch-bar">
          <span>{{ attachment.name }}</span
          ><button aria-label="移除附件" @click="attachment = undefined"><X :size="14" /></button
          ><small v-if="attachment.image && !supportsImage">当前模型不支持图片</small>
        </div>
        <div class="input-wrapper">
          <input
            hidden
            ref="fileInput"
            type="file"
            :accept="
              '.txt,.md,.json,.csv,.js,.ts,.css,.py,.vue,.html,.xml,.yml,.yaml,.log' +
              (supportsImage ? ',image/png,image/jpeg,image/webp' : '')
            "
            @change="attach"
          />
          <button
            class="chat-tool"
            aria-label="添加附件"
            :title="supportsImage ? '添加图片或文本' : '添加文本文件'"
            @click="fileInput?.click()"
          >
            <Paperclip :size="17" />
          </button>
          <button
            class="chat-tool"
            title="常用提示词"
            aria-label="常用提示词"
            @click="prompts = true"
          >
            <BookOpenText :size="17" />
          </button>
          <textarea
            ref="textareaRef"
            v-model="inputMessage"
            @keydown="handleKeydown"
            placeholder="输入问题"
            aria-label="输入问题"
            rows="1"
            :disabled="isLoading"
          />
          <button v-if="isLoading" class="send-btn stop" title="停止生成" @click="stopGenerating">
            <span class="stop-icon"></span>
          </button>
          <button
            v-else
            class="send-btn"
            aria-label="发送消息"
            :class="{ active: canSend }"
            :disabled="!canSend"
            @click="() => sendMessage()"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>
        <div class="input-footer">
          <span>
            {{ currentProvider.name || 'AI 助手' }}
            <template v-if="lastResolvedModel"> · 实际模型 {{ lastResolvedModel }}</template>
          </span>
        </div>
      </div>
    </main>
    <Modal v-model:open="prompts" title="常用提示词"
      ><div class="prompt-list">
        <div v-for="(p, i) in promptItems" :key="p">
          <button
            @click="
              () => {
                inputMessage += p
                prompts = false
              }
            "
          >
            {{ p }}</button
          ><button
            aria-label="删除提示词"
            @click="
              () => {
                promptItems.splice(i, 1)
                storePrompts()
              }
            "
          >
            <X :size="15" />
          </button>
        </div>
        <div>
          <input
            v-model="promptInput"
            placeholder="新提示词"
            aria-label="新提示词"
            @keydown.enter="addPrompt"
          /><button @click="addPrompt">添加</button>
        </div>
      </div></Modal
    >
    <Modal v-model:open="comparing" title="对比回答" :width="1060"
      ><div class="compare">
        <article>
          <h3>原回答</h3>
          <MarkdownView :content="originalAnswer" />
        </article>
        <article>
          <h3>新回答</h3>
          <MarkdownView :content="regeneratedAnswer" />
        </article></div
    ></Modal>
  </div>
</template>

<style scoped>
.chat-page {
  display: flex;
  height: 100%;
  background: var(--bg-page);
  overflow: hidden;
}

.sidebar {
  width: 260px;
  background: var(--bg-elevated);
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
  transition: width 0.3s ease;
  flex-shrink: 0;
}

.sidebar.collapsed {
  width: 52px;
}

.btn-icon {
  background: none;
  border: none;
  color: inherit;
  cursor: pointer;
  padding: 6px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s;
}

.btn-icon:hover {
  background: var(--bg-hover);
}

.chat-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.chat-header {
  display: flex;
  align-items: center;
  padding: 10px 16px;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-light);
  gap: 12px;
  flex-shrink: 0;
}

.chat-header .btn-icon {
  color: var(--text-secondary);
}

.header-center {
  flex: 1;
  display: flex;
  justify-content: center;
  gap: 12px;
}

.header-actions {
  display: flex;
  gap: 4px;
}

.header-actions .btn-icon {
  color: var(--text-secondary);
}

.text-action {
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  padding: 5px 7px;
  cursor: pointer;
  font-size: var(--font-size-meta);
}

.text-action:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.messages-area {
  isolation: isolate;
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  text-align: center;
  padding: 40px 20px;
}

.welcome-icon {
  font-size: var(--font-size-display-md);
  margin-bottom: 16px;
}

.welcome h2 {
  font-size: var(--font-size-4xl);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.welcome p {
  font-size: var(--font-size-body-lg);
  color: var(--text-secondary);
  margin-bottom: 32px;
}

.message {
  display: flex;
  gap: 12px;
  max-width: 800px;
  width: 100%;
  margin: 0 auto;
  animation: fadeIn 0.3s ease;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.message.user {
  flex-direction: row-reverse;
}

.message-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-size-title-lg);
  flex-shrink: 0;
  background: var(--bg-subtle);
}

.message.user .message-avatar {
  background: var(--accent);
}

.message-body {
  flex: 1;
  min-width: 0;
}

.message.user .message-body {
  text-align: right;
}

.message-content {
  padding: 12px 16px;
  border-radius: 16px;
  font-size: var(--font-size-body);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
  display: inline-block;
  text-align: left;
  max-width: 100%;
}

.message.assistant .message-content {
  background: var(--bg-card);
  color: var(--text-primary);
  border: 1px solid var(--border-light);
  border-top-left-radius: 4px;
}

.message.user .message-content {
  background: var(--accent);
  color: var(--text-inverse);
  border-top-right-radius: 4px;
}

.message-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  padding: 0 4px;
}

.message-time {
  font-size: var(--font-size-meta);
  color: var(--text-muted);
}

.copy-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 4px;
  background: transparent;
  border: none;
  border-radius: 4px;
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.2s ease;
  font-size: var(--font-size-meta);
}

.copy-btn:hover {
  color: var(--accent-text);
}

.copy-btn.copied {
  color: var(--success-text);
}

.copy-btn svg {
  flex-shrink: 0;
}

.typing-indicator {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 12px 16px;
}

.typing-indicator span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-muted);
  animation: bounce 1.4s infinite;
}

.typing-indicator span:nth-child(2) {
  animation-delay: 0.2s;
}

.typing-indicator span:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes bounce {
  0%,
  80%,
  100% {
    transform: scale(0.6);
    opacity: 0.4;
  }
  40% {
    transform: scale(1);
    opacity: 1;
  }
}

.error-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  background: var(--danger-bg);
  border-top: 1px solid var(--border);
  color: var(--danger-text);
  font-size: var(--font-size-control);
}

.error-bar > span {
  flex: 1;
  min-width: 0;
}

.error-bar.warning {
  background: var(--warning-bg);
  color: var(--warning-text);
}

.error-bar.warning .error-switch {
  border-color: color-mix(in srgb, var(--warning) 35%, transparent);
  color: var(--warning-text);
}

.error-bar.warning .error-switch:hover {
  border-color: var(--warning);
}

.error-bar.warning .error-dismiss {
  color: var(--warning-text);
}

.error-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.error-bar .error-switch {
  max-width: min(320px, 40vw);
  padding: 5px 10px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent);
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--danger-text);
  cursor: pointer;
  font-size: var(--font-size-small);
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.error-bar .error-switch:hover {
  border-color: var(--danger);
}

.error-bar .error-dismiss {
  background: none;
  border: none;
  color: var(--danger-text);
  cursor: pointer;
  font-size: var(--font-size-title-lg);
  line-height: 1;
}

.scroll-to-bottom-btn {
  position: absolute;
  bottom: 100px;
  right: 24px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  transition: all 0.2s;
  z-index: 10;
}

.scroll-to-bottom-btn:hover {
  background: var(--accent);
  color: var(--text-inverse);
  border-color: var(--accent);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(var(--accent-rgb), 0.3);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.chat-main {
  position: relative;
}

.input-area {
  padding: 8px 20px 12px;
  background: var(--bg-card);
  border-top: 1px solid var(--border-light);
  flex-shrink: 0;
}

.editing-banner {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  max-width: 800px;
  margin: 0 auto 7px;
  color: var(--accent-text);
  font-size: var(--font-size-small);
}

.editing-banner button {
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}

.input-wrapper {
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 4px 4px 4px 14px;
  transition: border-color 0.2s;
}

.input-wrapper:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.1);
}

.input-wrapper textarea {
  flex: 1;
  border: none;
  background: transparent;
  font-size: var(--font-size-body);
  line-height: 1.5;
  resize: none;
  outline: none;
  max-height: 120px;
  color: var(--text-primary);
  padding: 6px 0;
}

.input-wrapper textarea::placeholder {
  color: var(--text-muted);
}

.send-btn {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: none;
  background: var(--border);
  color: var(--text-inverse);
  cursor: not-allowed;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all 0.2s;
}

.send-btn.active {
  background: var(--accent);
  cursor: pointer;
}

.send-btn.active:hover {
  background: var(--accent-strong);
}

.send-btn.stop {
  background: var(--danger);
  cursor: pointer;
}

.stop-icon {
  width: 11px;
  height: 11px;
  border-radius: 2px;
  background: white;
}

.input-footer {
  text-align: center;
  font-size: var(--font-size-meta);
  color: var(--text-muted);
  margin-top: 8px;
}

@media (max-width: 768px) {
  .sidebar {
    display: none;
  }

  .chat-header {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    padding: 8px 10px;
    gap: 8px;
  }

  .header-center {
    grid-column: 1 / -1;
    grid-row: 2;
    width: 100%;
    min-width: 0;
    gap: 6px;
  }

  .header-center :deep(.custom-select) {
    min-width: 0;
  }

  .header-center :deep(.custom-select:first-child) {
    flex: 1 1 38%;
  }

  .header-center :deep(.custom-select:last-child) {
    flex: 1 1 62%;
  }

  .header-actions {
    grid-column: 3;
    grid-row: 1;
  }

  .sidebar-toggle {
    grid-column: 1;
    grid-row: 1;
    flex-shrink: 0;
  }

  .welcome-icon {
    font-size: var(--font-size-9xl);
  }

  .welcome h2 {
    font-size: var(--font-size-heading);
  }

  .welcome p {
    font-size: var(--font-size-body);
  }

  .messages-area {
    padding: 12px;
    gap: 12px;
  }

  .error-bar {
    align-items: stretch;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
  }

  .error-actions {
    justify-content: flex-end;
  }

  .error-bar .error-switch {
    max-width: calc(100vw - 64px);
  }

  .message {
    gap: 8px;
  }

  .message-avatar {
    width: 32px;
    height: 32px;
    font-size: var(--font-size-title);
  }

  .message-content {
    padding: 10px 14px;
    font-size: var(--font-size-body);
  }

  .input-area {
    padding: 6px 10px 10px;
  }

  .input-wrapper {
    padding: 4px 4px 4px 12px;
  }

  .input-footer {
    margin-top: 6px;
  }
}

.chat-page .header-center {
  display: flex;
  min-width: 0;
  max-width: 440px;
  flex: 1;
  overflow: visible;
}
.chat-page .header-center :deep(.custom-select:first-child) {
  display: block;
  width: 100%;
  min-width: 0;
  max-width: 100%;
}
.chat-page .chat-header {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: nowrap;
  overflow: visible;
  position: relative;
  z-index: 3;
}
.chat-page .header-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 5px;
}
.chat-menu {
  display: grid;
  min-width: 160px;
  padding: 5px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
}
.chat-menu button,
.chat-tool,
.chat-find button,
.branch-bar button,
.prompt-list button {
  color: var(--text-secondary);
  text-align: left;
  padding: 9px;
  background: none;
  cursor: pointer;
  border: 0;
  border-radius: 8px;
  font-size: var(--font-size-body);
  display: inline-flex;
  align-items: center;
}
.chat-menu button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.chat-menu button:enabled:is(:hover, :focus-visible),
.chat-tool:hover,
.prompt-list button:hover,
.chat-find button:hover {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.chat-menu .danger,
.chat-menu .danger:enabled:is(:hover, :focus-visible) {
  color: var(--danger-text);
}
.chat-menu .danger:enabled:is(:hover, :focus-visible) {
  background: var(--danger-bg);
}
.chat-find,
.branch-bar,
.prompt-list > div {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--border-light);
}
.branch-bar button {
  color: var(--accent-text);
}
.branch-bar span {
  max-width: 70%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chat-find input,
.prompt-list input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--border-light);
  padding: 8px;
  background: var(--bg-subtle);
  color: var(--text-primary);
  border-radius: 8px;
}
.prompt-list > div {
  justify-content: space-between;
}
.compare {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 20px;
}
.compare article {
  min-width: 0;
  overflow: auto;
}
.chat-main .input-area {
  width: min(100%, 920px);
  align-self: center;
  border: 0;
  background: none;
  box-sizing: border-box;
}
.chat-main .input-wrapper {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  box-shadow: var(--shadow-sm);
  padding: 9px;
  gap: 3px;
  align-items: flex-end;
  border-radius: 19px;
}
.chat-main .input-wrapper textarea {
  min-width: 0;
  padding: 9px 4px;
}
.chat-main .message {
  max-width: 900px;
  margin-inline: auto;
}
.chat-main .found {
  outline: 2px solid var(--accent-light);
  border-radius: 14px;
}
.chat-main .message-meta {
  opacity: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.message-meta :deep(.note-action) {
  padding: 4px;
  border: 0;
}
.chat-main .welcome-icon {
  background: var(--accent-bg);
  color: var(--accent-text);
  width: 64px;
  height: 64px;
  display: grid;
  place-items: center;
  border-radius: 20px;
  margin: 0 auto 12px;
}
.message-content :deep(table) {
  display: block;
  max-width: 100%;
  overflow: auto;
}
.chat-page .message-content :deep(pre) {
  max-width: 100%;
  overflow: auto;
}
</style>

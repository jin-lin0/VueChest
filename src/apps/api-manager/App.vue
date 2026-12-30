<script setup lang="ts">
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ClipboardPaste,
  ChevronRight,
  FolderOpen,
  Globe,
  History,
  Library,
  Search,
  Send,
  Star,
  Braces,
  Check,
  Download,
  ExternalLink,
  GripVertical,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
  Variable,
  Workflow,
  X,
} from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import ActionMenu from '@/components/common/ActionMenu.vue'
import CopyButton from '@/components/common/CopyButton.vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import Modal from '@/components/common/Modal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Toast from '@/components/common/Toast.vue'
import { takeTransfer, sendToApp } from '@/lib/app-transfer'
import { historySnapshot } from './history'
import {
  addressError,
  createDraftApi,
  draftName,
  hasParameter,
  queryFields,
} from './request-address'
import { parseCurlCommand } from './curl-importer'
import WorkspaceRequestPicker from './components/WorkspaceRequestPicker.vue'
import RequestTabs from './components/RequestTabs.vue'
import RequestEditor from './components/RequestEditor.vue'
import ResponsePanel from './components/ResponsePanel.vue'
import CollectionSidebar from './components/CollectionSidebar.vue'
import { useCollectionRunner } from './useCollectionRunner'
import { assertionTypeOptions } from './editor-options'
import {
  HTTP_METHODS,
  canSendBody,
  formatJsonBody,
  prepareRequestBody,
  type RequestBodyMode,
  type RequestFormField,
  type RequestFiles,
} from './request-body'
import { useConfirm } from '@/composables/useConfirm'
import type { ApiItem } from './defaults'
import { useApiManagerPersistence } from './useApiManagerPersistence'
import {
  applyAuth,
  evaluateResponseExtractions,
  resolvedHeaders,
  type AuthConfig,
  type ExtractionRule,
} from './collection-runner'
import {
  findVariableReferences,
  requestsForCollection,
  upsertCollectionRequest,
} from './collection-workspace'
import {
  buildCurlCommand,
  buildRequestUrl,
  formatBytes,
  getStatusTone,
  inferApiAccess,
  missingRequiredParams,
  evaluateAssertions,
  resolveVariables,
  type AssertionResult,
  type AssertionRule,
  type RequestHeader,
} from './request-utils'
import { REQUEST_TIMEOUT_MS, parseResponseBody } from './request-executor'
import {
  createRequestHeader as createHeader,
  createSavedRequestFromCurl,
  createSavedRequestFromApi as buildSavedRequestFromApi,
  syncDraftRules,
} from './saved-request'
import type {
  ApiCollection,
  ApiEnvironment,
  ApiResponse,
  AuthDraft,
  CollectionRuntimeVariable,
  RequestHistoryItem,
  RequestTab,
  SavedRequest,
  WorkspaceResponseSection,
  WorkspaceStepTab,
} from './types'

type CatalogScope = 'all' | 'featured' | 'pinned' | 'recent' | 'custom'
type ResponseTab = 'preview' | 'headers' | 'tests'

const router = useRouter()
const route = useRoute()
const { confirm } = useConfirm()
const toastRef = ref<InstanceType<typeof Toast> | null>(null)

const {
  userApis,
  pinnedSystemIds,
  recentIds,
  requestHistory,
  environments,
  activeEnvironmentId,
  collections,
  activeCollectionId,
  savedRequests,
  hydrate: hydratePersistentState,
  persistWorkspace,
} = useApiManagerPersistence()

const defaultApis = ref<ApiItem[]>([])
const isCatalogLoading = ref(true)

const searchQuery = ref('')
const catalogScope = ref<CatalogScope>('all')
const selectedCategory = ref<string | number>('all')
const selectedApi = ref<ApiItem | null>(null)
const responseExpanded = ref(false)
const addressInput = ref<HTMLInputElement>()
const runner = ref<HTMLElement>()
const addressMessage = ref('')
const saveDialog = ref<{ name: string; collectionId: string; copy: boolean } | null>(null)
const saving = ref(false)
const saveError = ref('')
const collectionOptions = computed(() =>
  collections.value.map(({ id, name }) => ({ value: id, label: name })),
)

const paramValues = ref<Record<string, string>>({})
const requestHeaders = ref<RequestHeader[]>([])
const requestBody = ref('')
const requestBodyMode = ref<RequestBodyMode>('raw')
const requestFormFields = ref<RequestFormField[]>([])
// 每个请求保留保存时选中的文件，仅用于本次页面会话。
const savedFiles = ref<Record<string, RequestFiles>>({})
watch(
  () => new Set(savedRequests.value.map((request) => request.id)),
  (ids) => {
    for (const id of Object.keys(savedFiles.value)) {
      if (!ids.has(id)) delete savedFiles.value[id]
    }
  },
)
const requestTab = ref<RequestTab>('params')
const validationMessage = ref<string | null>(null)
const assertions = ref<AssertionRule[]>([])
const view = ref<'explore' | 'catalog' | 'collections' | 'history'>('explore')
const showWorkspaceManager = computed({
  get: () => view.value === 'collections',
  set: (show: boolean) => (view.value = show ? 'collections' : 'explore'),
})
const curlDialogOpen = ref(false)
const curlText = ref('')
const curlError = ref('')
const curlPrefix = /^\s*curl(?:\.exe)?\s/i
function openCurl(text = '') {
  curlText.value = text.trim() && !curlPrefix.test(text) ? 'curl ' + text : text
  curlError.value = ''
  curlDialogOpen.value = true
}
function importCurl(text: string) {
  try {
    const parsed = parseCurlCommand(text)
    const invalid = addressError(parsed.url, true)
    if (invalid) throw new Error(invalid)
    const api = createDraftApi(parsed.url, parsed.method)
    const draft = createSavedRequestFromCurl(api, activeCollectionId.value, parsed)
    activate(api, 'draft:' + api.id)
    restoreRequest(draft)
    if (activeTab.value) activeTab.value.dirty = true
    requestTab.value = canSendBody(api.method)
      ? 'body'
      : draft.headers.length
        ? 'headers'
        : 'params'
    curlDialogOpen.value = false
    curlText.value = ''
    notify('success', '已导入请求')
  } catch (reason) {
    openCurl(text)
    curlError.value = reason instanceof Error ? reason.message : '无法解析 cURL'
  }
}
function pasteAddress(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text') || ''
  if (!curlPrefix.test(text)) return
  event.preventDefault()
  importCurl(text)
}
const historyQuery = ref('')
const visibleHistory = computed(() =>
  requestHistory.value.filter((item) =>
    [item.apiName, item.method, item.status ?? 'ERR', item.requestUrl]
      .join(' ')
      .toLowerCase()
      .includes(historyQuery.value.trim().toLowerCase()),
  ),
)
const responseBodies = ref<Record<string, string>>({})
const compared = ref<string[]>([])
function compareHistory() {
  const [a, b] = compared.value
  if (a && b)
    void sendToApp(router, {
      tool: 'diff',
      text: responseBodies.value[a],
      compare: responseBodies.value[b],
    })
}
const newEnvironmentName = ref('')
const newCollectionName = ref('')
const editingSavedRequestId = ref<string | null>(null)
const definitionFileRef = ref<HTMLInputElement | null>(null)
const authDraft = ref<AuthDraft>({
  type: 'none',
  token: '',
  name: 'X-API-Key',
  value: '',
  location: 'header',
  username: '',
  password: '',
})
const extractionRules = ref<ExtractionRule[]>([])
const retryCount = ref(0)
const requestTimeoutMs = ref(REQUEST_TIMEOUT_MS)
const selectedWorkspaceRequestId = ref<string | null>(null)
const workspaceStepTab = ref<WorkspaceStepTab>('request')
const workspaceResponseSection = ref<WorkspaceResponseSection>('body')
const showNewCollectionInput = ref(false)
const draggedWorkspaceRequestId = ref<string | null>(null)
const collectionContextMenu = ref<{ collectionId: string; x: number; y: number } | null>(null)
const showWorkspaceRequestPicker = ref(false)

const showAddForm = ref(false)
const editingId = ref<string | number | null>(null)
const formErrors = ref<Record<string, string>>({})
const blankForm = (): Partial<ApiItem> => ({
  name: '',
  url: '',
  method: 'GET',
  category: '',
  description: '',
  params: [],
  docsUrl: '',
  auth: 'none',
  cors: 'unknown',
})
const formData = ref<Partial<ApiItem>>(blankForm())

const methodOptions: SelectOption[] = HTTP_METHODS.map((value) => ({
  value,
  label: value,
}))
const typeOptions: SelectOption[] = [
  { value: 'string', label: '字符串' },
  { value: 'number', label: '数字' },
  { value: 'boolean', label: '布尔值' },
]
const authOptions: SelectOption[] = [
  { value: 'none', label: '无需 Key' },
  { value: 'optional', label: '可选鉴权' },
  { value: 'api-key', label: '需要 Key' },
]
const corsOptions: SelectOption[] = [
  { value: 'supported', label: '支持 CORS' },
  { value: 'unknown', label: '未知 / 待验证' },
]

let routeCommandsReady = false
let handledRouteCommand = ''
async function applyRouteCommand() {
  if (!routeCommandsReady) return
  const requestId = typeof route.query.request === 'string' ? route.query.request : ''
  const collectionId =
    typeof route.query.runCollection === 'string' ? route.query.runCollection : ''
  const commandKey = `${requestId}|${collectionId}|${String(route.query.command || '')}`
  if ((!requestId && !collectionId) || commandKey === handledRouteCommand) return
  handledRouteCommand = commandKey

  if (requestId) {
    const saved = savedRequests.value.find((item) => item.id === requestId)
    if (saved) openSavedRequest(saved)
    else notify('warning', '保存的请求已不存在')
    return
  }

  const collection = collections.value.find((item) => item.id === collectionId)
  if (!collection) {
    notify('warning', '请求集合已不存在')
    return
  }
  selectWorkspaceCollection(collection.id)
  showWorkspaceManager.value = true
  await runActiveCollection()
}

onMounted(async () => {
  hydratePersistentState()
  newRequest(false)

  defaultApis.value = (await import('./defaults')).defaultApis
  isCatalogLoading.value = false
  routeCommandsReady = true
  const incoming = takeTransfer('curl')
  if (incoming) openCurl(incoming.text)
  else await applyRouteCommand()
})

watch(activeCollectionId, (value, previous) => {
  if (value !== previous) {
    collectionResults.value = []
    collectionRuntimeVariables.value = []
    selectedWorkspaceRequestId.value =
      requestsForCollection(savedRequests.value, value)[0]?.id || null
  }
})
watch(showWorkspaceManager, (visible) => {
  if (!visible) {
    showWorkspaceRequestPicker.value = false
    collectionContextMenu.value = null
    return
  }
  const selectedExists = activeCollectionRequests.value.some(
    (item) => item.id === selectedWorkspaceRequestId.value,
  )
  if (!selectedExists)
    selectedWorkspaceRequestId.value = activeCollectionRequests.value[0]?.id || null
})
watch(
  () => [route.query.request, route.query.runCollection, route.query.command],
  () => void applyRouteCommand(),
)

const systemApis = computed(() =>
  defaultApis.value.map((api) => ({
    ...api,
    createdAt: api.createdAt ?? '2000-01-01T00:00:00.000Z',
    pinned: pinnedSystemIds.value.includes(api.id),
  })),
)
const apis = computed<ApiItem[]>(() => [...systemApis.value, ...userApis.value])
const catalogApis = computed(() => apis.value.filter((api) => api.catalogVisible !== false))
const sourceApi = computed(() => apis.value.find((api) => api.id === selectedApi.value?.id))
const catalogSource = computed(() =>
  sourceApi.value?.catalogVisible !== false ? sourceApi.value : undefined,
)
const featuredApis = computed(() => catalogApis.value.filter((api) => api.featured).slice(0, 4))
const catalogScopes = [
  { value: 'all', label: '全部' },
  { value: 'featured', label: '推荐' },
  { value: 'pinned', label: '置顶' },
  { value: 'recent', label: '最近' },
  { value: 'custom', label: '自建' },
] as const

const categoryCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const api of catalogApis.value) counts.set(api.category, (counts.get(api.category) ?? 0) + 1)
  return counts
})
const categories = computed(() =>
  [...categoryCounts.value.keys()].sort((a, b) => a.localeCompare(b)),
)
const categoryOptions = computed<SelectOption[]>(() => [
  { value: 'all', label: '全部分类' },
  ...categories.value.map((category) => ({
    value: category,
    label: `${category} · ${categoryCounts.value.get(category) ?? 0}`,
  })),
])

const filteredApis = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  const recentOrder = new Map(recentIds.value.map((id, index) => [id, index]))

  return catalogApis.value
    .filter((api) => {
      if (selectedCategory.value !== 'all' && api.category !== selectedCategory.value) return false
      if (catalogScope.value === 'custom' && !api.userCreated) return false
      if (catalogScope.value === 'featured' && !api.featured) return false
      if (catalogScope.value === 'pinned' && !api.pinned) return false
      if (catalogScope.value === 'recent' && !recentIds.value.includes(api.id)) return false
      if (!query) return true
      return [api.name, api.url, api.category, api.description, ...(api.tags ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(query)
    })
    .sort((a, b) => {
      if (catalogScope.value === 'recent') {
        return (recentOrder.get(a.id) ?? 99) - (recentOrder.get(b.id) ?? 99)
      }
      if (Boolean(a.pinned) !== Boolean(b.pinned))
        return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
      if (Boolean(a.featured) !== Boolean(b.featured))
        return Number(Boolean(b.featured)) - Number(Boolean(a.featured))
      return a.name.localeCompare(b.name, 'zh-CN')
    })
})

const activeEnvironment = computed(
  () =>
    environments.value.find((item) => item.id === activeEnvironmentId.value) ||
    environments.value[0],
)
const activeVariables = computed(() => activeEnvironment.value?.variables || [])
const environmentOptions = computed<SelectOption[]>(() =>
  environments.value.map((item) => ({ value: item.id, label: item.name })),
)
const activeCollection = computed(
  () =>
    collections.value.find((item) => item.id === activeCollectionId.value) || collections.value[0],
)
const activeCollectionRequests = computed(() =>
  requestsForCollection(savedRequests.value, activeCollectionId.value),
)
const {
  collectionRunning,
  collectionResults,
  collectionRuntimeVariables,
  runningRequestId,
  runActiveCollection,
  stopCollection,
} = useCollectionRunner({
  collectionId: activeCollectionId,
  requests: activeCollectionRequests,
  variables: activeVariables,
  files: savedFiles,
  apiFor: apiForSavedRequest,
  notify,
  select: (id, completed) => {
    selectedWorkspaceRequestId.value = id
    if (completed) {
      workspaceStepTab.value = 'response'
      workspaceResponseSection.value = 'body'
    }
  },
})
const editingSavedRequest = computed(() =>
  savedRequests.value.find((item) => item.id === editingSavedRequestId.value),
)
const selectedWorkspaceRequest = computed(() =>
  activeCollectionRequests.value.find((item) => item.id === selectedWorkspaceRequestId.value),
)
const selectedWorkspaceApi = computed(() =>
  apis.value.find((item) => item.id === selectedWorkspaceRequest.value?.apiId),
)
const selectedWorkspaceResult = computed(() =>
  collectionResults.value.find((item) => item.id === selectedWorkspaceRequestId.value),
)
const finalCollectionResult = computed(() => collectionResults.value.at(-1))
const collectionTotalTime = computed(() =>
  collectionResults.value.reduce((total, item) => total + item.time, 0),
)
const selectedWorkspaceResponseBody = computed(() => {
  const body = selectedWorkspaceResult.value?.response?.body || ''
  if (!body) return ''
  try {
    return formatJsonBody(body)
  } catch {
    return body
  }
})
const workspaceRuntimeVariables = computed<CollectionRuntimeVariable[]>(() => {
  if (collectionRuntimeVariables.value.length) return collectionRuntimeVariables.value
  const declared = new Map<string, CollectionRuntimeVariable>()
  for (const request of activeCollectionRequests.value) {
    for (const rule of request.extractions || []) {
      if (!rule.enabled || !rule.variable.trim()) continue
      declared.set(rule.variable, {
        key: rule.variable,
        value: '',
        sourceRequestId: request.id,
        sourceRequestName: request.name,
      })
    }
  }
  return [...declared.values()]
})
const currentUrl = computed(() =>
  selectedApi.value
    ? buildRequestUrl(selectedApi.value, paramValues.value, activeVariables.value)
    : '',
)
const previewUrl = computed(() =>
  selectedApi.value?.params.length ? buildRequestUrl(selectedApi.value, paramValues.value) : '',
)
const curlCommand = computed(() => {
  if (!selectedApi.value || addressError(currentUrl.value)) return ''
  const authenticated = applyAuth(
    currentUrl.value,
    resolvedHeaders(requestHeaders.value, activeVariables.value),
    currentAuthConfig(),
    activeVariables.value,
  )
  return buildCurlCommand(
    selectedApi.value,
    authenticated.url,
    Object.entries(authenticated.headers).map(([name, value]) => ({
      id: name,
      name,
      value,
      enabled: true,
    })),
    resolveVariables(requestBody.value, activeVariables.value),
    requestBodyMode.value,
    requestFormFields.value.map((field) => ({
      ...field,
      name: resolveVariables(field.name, activeVariables.value),
      value: resolveVariables(field.value, activeVariables.value),
      filename: field.filename
        ? resolveVariables(field.filename, activeVariables.value)
        : undefined,
      contentType: field.contentType
        ? resolveVariables(field.contentType, activeVariables.value)
        : undefined,
    })),
  )
})

function notify(type: 'success' | 'error' | 'warning' | 'info', message: string) {
  toastRef.value?.addToast(type, message)
}

function currentAuthConfig(): AuthConfig {
  if (authDraft.value.type === 'bearer') {
    return { type: 'bearer', token: authDraft.value.token }
  }
  if (authDraft.value.type === 'api-key') {
    return {
      type: 'api-key',
      name: authDraft.value.name,
      value: authDraft.value.value,
      location: authDraft.value.location,
    }
  }
  if (authDraft.value.type === 'basic') {
    return {
      type: 'basic',
      username: authDraft.value.username,
      password: authDraft.value.password,
    }
  }
  return { type: 'none' }
}

function loadAuthConfig(auth?: AuthConfig) {
  authDraft.value = {
    type: auth?.type || 'none',
    token: auth?.type === 'bearer' ? auth.token : '',
    name: auth?.type === 'api-key' ? auth.name : 'X-API-Key',
    value: auth?.type === 'api-key' ? auth.value : '',
    location: auth?.type === 'api-key' ? auth.location : 'header',
    username: auth?.type === 'basic' ? auth.username : '',
    password: auth?.type === 'basic' ? auth.password : '',
  }
}

function resetRequest(api: ApiItem) {
  paramValues.value = Object.fromEntries(
    api.params.map((param) => [param.name, param.defaultValue]),
  )
  requestHeaders.value = [createHeader('Accept', '*/*')]
  requestBody.value = canSendBody(api.method) ? '{\n  \n}' : ''
  requestBodyMode.value = 'raw'
  requestFormFields.value = []
  requestTab.value = !api.params.length && canSendBody(api.method) ? 'body' : 'params'
  addressMessage.value = ''
  assertions.value = [
    { id: crypto.randomUUID(), type: 'status', expected: '200', enabled: true },
    { id: crypto.randomUUID(), type: 'time', expected: '2000', enabled: false },
  ]
  loadAuthConfig()
  extractionRules.value = []
  retryCount.value = 0
  requestTimeoutMs.value = REQUEST_TIMEOUT_MS
  validationMessage.value = null
}

function restoreRequest(saved: SavedRequest) {
  paramValues.value = { ...saved.paramValues }
  requestHeaders.value = saved.headers.map((item) => ({ ...item }))
  requestBody.value = saved.body
  requestBodyMode.value = saved.bodyMode || 'raw'
  requestFormFields.value = (saved.formFields || []).map((field) => ({ ...field }))
  assertions.value = saved.assertions.map((item) => ({ ...item }))
  loadAuthConfig(saved.auth)
  extractionRules.value = (saved.extractions || []).map((item) => ({ ...item }))
  retryCount.value = saved.retryCount || 0
  requestTimeoutMs.value = saved.timeoutMs || REQUEST_TIMEOUT_MS
}
interface DraftTab {
  key: string
  api: ApiItem
  definition: ApiItem
  name: string
  dirty?: boolean
  draft?: SavedRequest
  files: RequestFiles
  savedId?: string | null
  controller?: AbortController
  response: ApiResponse | null
  results: AssertionResult[]
  lastText?: string
  previous?: string
  error: string | null
  tab?: RequestTab
  responseTab: ResponseTab
  responseFilter: string
  showTree: boolean
}
const opened = ref<DraftTab[]>([])
const activeKey = ref('')
const activeTab = computed(() => opened.value.find((t) => t.key === activeKey.value))
const isLoading = computed(() => !!activeTab.value?.controller)
watch(
  [
    activeKey,
    () => selectedApi.value?.url,
    () => selectedApi.value?.method,
    paramValues,
    requestHeaders,
    requestBody,
    requestBodyMode,
    requestFormFields,
    () => activeTab.value?.files,
    assertions,
    authDraft,
    extractionRules,
    retryCount,
    requestTimeoutMs,
  ],
  ([key], [previous]) => {
    if (view.value === 'explore' && key === previous && activeTab.value)
      activeTab.value.dirty = true
  },
  { deep: true },
)

watch(
  () => {
    const request = showWorkspaceManager.value && selectedWorkspaceRequest.value
    if (!request) return
    return {
      id: request.id,
      name: request.name,
      assertions: request.assertions.map((rule) => ({ ...rule })),
      extractions: (request.extractions || []).map((rule) => ({ ...rule })),
    }
  },
  (request, previous) => {
    if (!request || request.id !== previous?.id) return
    const tab = opened.value.find((item) => item.key === 'saved:' + request.id)
    if (!tab) return
    tab.name = request.name
    if (tab === activeTab.value) {
      syncDraftRules(assertions.value, previous.assertions, request.assertions)
      syncDraftRules(extractionRules.value, previous.extractions, request.extractions)
    } else if (tab.draft) {
      syncDraftRules(tab.draft.assertions, previous.assertions, request.assertions)
      syncDraftRules((tab.draft.extractions ??= []), previous.extractions, request.extractions)
    }
  },
)
watch([activeKey, view], () => {
  responseExpanded.value = false
})
function stash() {
  const tab = activeTab.value
  if (tab && selectedApi.value) {
    tab.api = selectedApi.value
    tab.draft = snapshotRequest()
    // 临时移除的目录参数只保留在本标签，方便改回地址。
    if (tab.draft) tab.draft.paramValues = { ...paramValues.value }
    tab.savedId = editingSavedRequestId.value
    tab.tab = requestTab.value
  }
  activeKey.value = ''
  selectedApi.value = null
}
function activate(api: ApiItem, key: string, name = api.name) {
  view.value = 'explore'
  showAddForm.value = false
  if (activeKey.value === key) return false
  stash()
  activeKey.value = key
  const tab = opened.value.find((t) => t.key === key)
  selectedApi.value = tab?.api ?? { ...api, params: api.params.map((param) => ({ ...param })) }
  editingSavedRequestId.value = null
  if (catalogSource.value) {
    recentIds.value = [api.id, ...recentIds.value.filter((id) => id !== api.id)].slice(0, 12)
  }
  resetRequest(selectedApi.value)
  if (!tab) {
    opened.value.push({
      api: selectedApi.value,
      definition: api,
      key,
      name,
      files: {},
      response: null,
      results: [],
      error: null,
      responseTab: 'preview',
      responseFilter: '',
      showTree: true,
    })
    return true
  }
  if (tab.draft) {
    restoreRequest(tab.draft)
    const saved = savedRequests.value.find((item) => item.id === tab.savedId)
    editingSavedRequestId.value = saved?.id ?? null
    if (saved) activeCollectionId.value = saved.collectionId
    requestTab.value = tab.tab || requestTab.value
  }
  return false
}
function selectApi(api: ApiItem) {
  activate(api, 'api:' + api.id)
}
function resumeTab(tab: DraftTab) {
  activate(tab.api, tab.key, tab.name)
}
async function closeTab(tab: DraftTab) {
  if (tab.dirty && !(await confirm('关闭「' + tab.name + '」并放弃未保存的修改？'))) return
  discard(tab)
}
function discard(tab: DraftTab) {
  const index = opened.value.indexOf(tab)
  const active = tab.key === activeKey.value
  if (active) stash()
  disposeTab(tab)
  opened.value = opened.value.filter((item) => item.key !== tab.key)
  if (active) {
    const next = opened.value[index] ?? opened.value[index - 1]
    if (next) resumeTab(next)
    else newRequest(false)
  }
}
function closeApi() {
  stash()
  view.value = 'explore'
}

function newRequest(focus = true) {
  const api = createDraftApi()
  activate(api, 'draft:' + api.id)
  if (focus) void nextTick(() => addressInput.value?.focus())
}

function updateAddress(url: string) {
  const api = selectedApi.value
  if (!api) return
  api.url = url
  const tab = activeTab.value
  const source = tab?.definition
  if (source?.params.length) {
    const entered = new Set(queryFields(url).map((row) => row.name))
    api.params = source.params.filter(
      ({ name }) =>
        hasParameter(url, name) ||
        (!hasParameter(source.url, name) &&
          !entered.has(name) &&
          source.url.split('?')[0] === url.split('?')[0]),
    )
  }
  if (activeKey.value.startsWith('draft:')) {
    api.name = draftName(url)
    if (tab) tab.name = api.name
  }
}
function changeMethod() {
  if (selectedApi.value)
    requestTab.value = canSendBody(selectedApi.value.method) ? 'body' : 'params'
}
watch(
  [() => selectedApi.value?.url, () => selectedApi.value?.method, paramValues, activeEnvironmentId],
  () => {
    addressMessage.value = ''
    validationMessage.value = null
  },
  { deep: true },
)

function checkAddress(saving: boolean) {
  const api = selectedApi.value
  if (!api) return false
  const invalid = addressError(saving ? api.url : currentUrl.value, saving)
  if (!invalid) return true
  addressMessage.value = invalid
  addressInput.value?.focus()
  return false
}

function runExample() {
  const url = new URL(import.meta.env.BASE_URL + 'api-examples/http-status.json', location.origin)
  const api = createDraftApi(url.href, 'GET', 'HTTP 状态码')
  activate(api, 'example:' + api.id)
  void executeApi()
}

function addResponseExtraction(path: string) {
  const existing = extractionRules.value.find((rule) => rule.path === path)
  if (!existing) {
    const base = path.split('.').pop()?.replace(/[^\w]/g, '') || 'value'
    const used = new Set([
      ...extractionRules.value.map((rule) => rule.variable),
      ...activeVariables.value.map((item) => item.key),
    ])
    let variable = base
    for (let i = 2; used.has(variable); i++) variable = base + i
    extractionRules.value.push({ id: crypto.randomUUID(), path, variable, enabled: true })
  } else existing.enabled = true
  responseExpanded.value = false
  requestTab.value = 'extract'
  void nextTick(() =>
    runner.value?.querySelector('.request-card')?.scrollIntoView({ block: 'nearest' }),
  )
}

function applyExtractions(
  data: unknown,
  rules: ExtractionRule[],
  environment = activeEnvironment.value,
) {
  const results = evaluateResponseExtractions(data, rules)
  if (!results.length) return
  if (!environment || !environments.value.includes(environment)) {
    notify('warning', '原环境已删除，未提取变量')
    return
  }
  let count = 0
  for (const result of results) {
    if (!result.passed || result.value === undefined) continue
    upsertEnvironmentVariable(result.variable, result.value, true, environment)
    count++
  }
  const failed = results.find((item) => !item.passed)
  if (failed) notify('warning', count ? '已提取 ' + count + ' 项，' + failed.detail : failed.detail)
  else notify('success', '已提取 ' + count + ' 个环境变量')
}

function showResponse() {
  void nextTick(() => {
    const panel = runner.value?.querySelector('.response-card')
    const left = runner.value?.querySelector('.request-card')
    if (panel && left && panel.getBoundingClientRect().top > left.getBoundingClientRect().top) {
      panel.scrollIntoView({ block: 'start' })
    }
  })
}

function handleShortcut(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
    // 浮层在 document 上处理 Esc，先让菜单和搜索框响应。
    if (
      event.currentTarget instanceof Element &&
      event.currentTarget.querySelector('[aria-expanded="true"]')
    )
      return
    if (
      event.target instanceof HTMLInputElement &&
      event.target.type === 'search' &&
      event.target.value
    )
      return
    responseExpanded.value = false
    return
  }
  if (!(event.metaKey || event.ctrlKey) || event.isComposing || event.altKey || event.shiftKey)
    return
  if (view.value !== 'explore' || !selectedApi.value || curlDialogOpen.value || saveDialog.value)
    return
  if (event.key === 'Enter') {
    event.preventDefault()
    void executeApi()
  } else if (event.key.toLowerCase() === 's') {
    event.preventDefault()
    saveCurrentRequest()
  }
}

function addHistory(item: Omit<RequestHistoryItem, 'id' | 'createdAt'>, text?: string) {
  const id = crypto.randomUUID()
  if (text !== undefined) responseBodies.value[id] = text
  const removed = requestHistory.value[24]
  if (removed) {
    delete responseBodies.value[removed.id]
    compared.value = compared.value.filter((k) => k !== removed.id)
  }
  requestHistory.value = [
    { ...item, id, createdAt: new Date().toISOString() },
    ...requestHistory.value,
  ].slice(0, 25)
}

async function executeApi() {
  const api = selectedApi.value
  const tab = activeTab.value
  if (!api || !tab || tab.controller) return

  if (curlPrefix.test(api.url)) {
    importCurl(api.url)
    return
  }
  if (!checkAddress(false)) return
  const missing = missingRequiredParams(api, paramValues.value, activeVariables.value)
  if (missing.length) {
    validationMessage.value = `请先填写必填参数：${missing.join('、')}`
    responseExpanded.value = false
    requestTab.value = 'params'
    void nextTick(() => {
      const inputs = runner.value?.querySelectorAll<HTMLInputElement>('.runtime-param input')
      const input = Array.from(inputs || []).find(
        (input) => input.getAttribute('aria-label') === missing[0],
      )
      input?.focus()
      input?.scrollIntoView({ block: 'center' })
    })
    return
  }

  const snapshot = snapshotRequest()!
  const environment = activeEnvironment.value
  const history = {
    ...historySnapshot(snapshot, api.url),
    params: api.params.map(({ name, type, required }) => ({ name, type, required })),
    environmentId: activeEnvironmentId.value,
    apiId: api.id,
    apiName: snapshot.name,
    method: api.method,
  }
  if (tab.response?.imageUrl) URL.revokeObjectURL(tab.response.imageUrl)
  validationMessage.value = null
  tab.results = []
  showResponse()
  tab.error = null
  tab.response = null
  tab.responseTab = 'preview'
  tab.responseFilter = ''

  const controller = markRaw(new AbortController())
  tab.controller = controller
  let timedOut = false
  const timeout = Math.min(120_000, Math.max(1000, snapshot.timeoutMs || REQUEST_TIMEOUT_MS))
  const timeoutId = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeout)
  const startedAt = performance.now()

  try {
    const baseHeaders = resolvedHeaders(requestHeaders.value, activeVariables.value)
    const authenticated = applyAuth(
      currentUrl.value,
      baseHeaders,
      currentAuthConfig(),
      activeVariables.value,
    )
    const prepared = prepareRequestBody({
      method: api.method,
      body: requestBody.value,
      bodyMode: requestBodyMode.value,
      formFields: requestFormFields.value,
      files: tab.files,
      variables: activeVariables.value,
      headers: authenticated.headers,
    })

    let result: Response | null = null
    const attempts = Math.min(3, Math.max(0, retryCount.value)) + 1
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        result = await fetch(authenticated.url, {
          method: history.method,
          headers: prepared.headers,
          body: prepared.body,
          signal: controller.signal,
        })
        if (result.status < 500 || attempt === attempts - 1) break
        await result.body?.cancel()
      } catch (reason) {
        if (attempt === attempts - 1 || controller.signal.aborted) throw reason
      }
    }
    if (!result) throw new Error('请求未返回响应')
    const contentType = result.headers.get('content-type') ?? ''
    const parsed = await parseResponseBody(result, contentType)
    if (tab.controller !== controller) {
      if (parsed.imageUrl) URL.revokeObjectURL(parsed.imageUrl)
      return
    }
    const time = Math.round(performance.now() - startedAt)
    const responseHeaders: Record<string, string> = {}
    result.headers.forEach((value, name) => {
      responseHeaders[name] = value
    })
    tab.response = {
      status: result.status,
      statusText: result.statusText,
      time,
      contentType,
      headers: responseHeaders,
      ...parsed,
    }
    const printed = parsed.imageUrl ? undefined : parsed.text
    if (printed !== undefined) {
      tab.previous = tab.lastText
      tab.lastText = printed
    }
    tab.results = evaluateAssertions(snapshot.assertions, {
      status: result.status,
      time,
      body: parsed.text,
    })
    applyExtractions(parsed.data, snapshot.extractions || [], environment)
    addHistory(
      {
        ...history,
        status: result.status,
        time,
        ok: result.ok,
      },
      printed,
    )
  } catch (reason) {
    if (tab.controller !== controller) return
    const time = Math.round(performance.now() - startedAt)
    const message = timedOut
      ? `请求超过 ${Math.round(timeout / 1000)} 秒，已自动取消`
      : reason instanceof DOMException && reason.name === 'AbortError'
        ? '请求已取消'
        : reason instanceof TypeError
          ? '请检查网络、请求地址或目标服务的 CORS 设置'
          : reason instanceof Error
            ? reason.message
            : '请求失败，请检查网络或 API 地址'
    tab.error = message
    addHistory({
      ...history,
      time,
      ok: false,
      error: message,
    })
  } finally {
    window.clearTimeout(timeoutId)
    if (tab.controller === controller) tab.controller = undefined
  }
}

function abortRequest(tab: DraftTab) {
  if (!tab.controller) return
  tab.controller.abort()
  tab.controller = undefined
  tab.error = '请求已取消'
}

function disposeTab(tab: DraftTab) {
  abortRequest(tab)
  if (tab.response?.imageUrl) URL.revokeObjectURL(tab.response.imageUrl)
}

function accessFor(api: ApiItem) {
  return inferApiAccess(api)
}

function setScope(scope: CatalogScope) {
  catalogScope.value = scope
}

function resetFilters() {
  searchQuery.value = ''
  selectedCategory.value = 'all'
  setScope('all')
}

function showAddFormPanel() {
  closeApi()
  showAddForm.value = true
  editingId.value = null
  formData.value = blankForm()
  formErrors.value = {}
}

function editApi(api: ApiItem) {
  closeApi()
  showAddForm.value = true
  editingId.value = api.id
  formData.value = {
    ...api,
    params: api.params.map((param) => ({ ...param })),
  }
  formErrors.value = {}
}

function cancelForm() {
  const last = opened.value.at(-1)
  if (last) resumeTab(last)
  else newRequest(false)
  showAddForm.value = false
  editingId.value = null
  formErrors.value = {}
}

function validateForm(): boolean {
  const errors: Record<string, string> = {}
  const name = formData.value.name?.trim() ?? ''
  const url = formData.value.url?.trim() ?? ''
  if (!name) errors.name = '请填写 API 名称'
  const invalid = addressError(url, true)
  if (invalid) errors.url = invalid

  const params = formData.value.params ?? []
  const names = params.map((param) => param.name.trim()).filter(Boolean)
  if (params.some((param) => !param.name.trim())) errors.params = '参数名不能为空'
  else if (new Set(names).size !== names.length) errors.params = '参数名不能重复'

  formErrors.value = errors
  return Object.keys(errors).length === 0
}

function saveApi() {
  if (!validateForm()) return
  const isEditing = editingId.value !== null
  const payload: Omit<ApiItem, 'id'> = {
    name: formData.value.name!.trim(),
    url: formData.value.url!.trim(),
    method: formData.value.method ?? 'GET',
    category: formData.value.category?.trim() || '未分类',
    description: formData.value.description?.trim() || '用户自定义 API',
    params: (formData.value.params ?? []).map((param) => ({
      ...param,
      name: param.name.trim(),
      description: param.description.trim(),
    })),
    docsUrl: formData.value.docsUrl?.trim() || undefined,
    auth: formData.value.auth ?? 'none',
    cors: formData.value.cors ?? 'unknown',
    userCreated: true,
    createdAt: new Date().toISOString(),
    pinned: false,
  }

  let saved: ApiItem
  if (editingId.value !== null) {
    const index = userApis.value.findIndex((api) => api.id === editingId.value)
    if (index === -1) return
    saved = {
      ...userApis.value[index],
      ...payload,
      id: editingId.value,
      createdAt: userApis.value[index].createdAt,
      pinned: userApis.value[index].pinned,
    }
    userApis.value[index] = saved
  } else {
    saved = { ...payload, id: crypto.randomUUID() }
    userApis.value.push(saved)
  }

  showAddForm.value = false
  editingId.value = null
  formErrors.value = {}
  const openedApi = opened.value.find((t) => t.key === 'api:' + saved.id)
  if (openedApi) {
    openedApi.api = { ...saved }
    openedApi.definition = saved
    openedApi.name = saved.name
  }
  selectApi(saved)
  notify('success', isEditing ? 'API 已更新' : 'API 已添加')
}

async function deleteApi(api: ApiItem) {
  const ok = await confirm(`确定删除自定义 API「${api.name}」吗？`)
  if (!ok) return
  userApis.value = userApis.value.filter((item) => item.id !== api.id)
  recentIds.value = recentIds.value.filter((id) => id !== api.id)
  for (const t of opened.value.filter((t) => t.api.id === api.id)) discard(t)
  notify('success', 'API 已删除')
}

function togglePin(api: ApiItem) {
  const willPin = !api.pinned
  const userApi = userApis.value.find((item) => item.id === api.id)
  if (userApi) userApi.pinned = !userApi.pinned
  else if (pinnedSystemIds.value.includes(api.id)) {
    pinnedSystemIds.value = pinnedSystemIds.value.filter((id) => id !== api.id)
  } else pinnedSystemIds.value = [...pinnedSystemIds.value, api.id]
  notify('success', willPin ? `已置顶「${api.name}」` : `已取消置顶「${api.name}」`)
}

function addParam() {
  if (!formData.value.params) formData.value.params = []
  formData.value.params.push({
    name: '',
    type: 'string',
    defaultValue: '',
    required: false,
    description: '',
  })
}

function removeParam(index: number) {
  formData.value.params?.splice(index, 1)
}

function addEnvironment() {
  const name = newEnvironmentName.value.trim()
  if (!name) return
  const environment: ApiEnvironment = { id: crypto.randomUUID(), name, variables: [] }
  environments.value.push(environment)
  activeEnvironmentId.value = environment.id
  newEnvironmentName.value = ''
}

function removeEnvironment(id: string) {
  if (environments.value.length <= 1) return
  environments.value = environments.value.filter((item) => item.id !== id)
  if (activeEnvironmentId.value === id) activeEnvironmentId.value = environments.value[0].id
}

function addEnvironmentVariable() {
  activeEnvironment.value?.variables.push({
    id: crypto.randomUUID(),
    key: '',
    value: '',
    enabled: true,
  })
}

function removeEnvironmentVariable(id: string) {
  if (!activeEnvironment.value) return
  activeEnvironment.value.variables = activeEnvironment.value.variables.filter(
    (item) => item.id !== id,
  )
}

function upsertEnvironmentVariable(
  key: string,
  value: string,
  overwrite: boolean,
  environment = activeEnvironment.value,
) {
  if (!environment || !key.trim()) return 'skipped'
  const normalized = key.trim()
  const existing = environment.variables.find((item) => item.key === normalized)
  if (existing) {
    if (!overwrite && existing.value !== value) return 'conflict'
    existing.value = value
    existing.enabled = true
    return 'updated'
  }
  environment.variables.push({
    id: crypto.randomUUID(),
    key: normalized,
    value,
    enabled: true,
  })
  return 'created'
}

function addCollection() {
  const name = newCollectionName.value.trim()
  if (!name) return
  const colors = ['#667eea', '#0f766e', '#e65f5c', '#d97706', '#2563eb']
  const collection: ApiCollection = {
    id: crypto.randomUUID(),
    name,
    color: colors[collections.value.length % colors.length],
  }
  collections.value.push(collection)
  activeCollectionId.value = collection.id
  newCollectionName.value = ''
  showNewCollectionInput.value = false
}

function selectWorkspaceCollection(id: string) {
  activeCollectionId.value = id
  workspaceStepTab.value = 'request'
  collectionContextMenu.value = null
}

function createWorkspaceCollection() {
  if (!newCollectionName.value.trim())
    newCollectionName.value = `新集合 ${collections.value.length + 1}`
  addCollection()
}

function cancelWorkspaceCollectionCreation() {
  newCollectionName.value = ''
  showNewCollectionInput.value = false
}

function referencedApis(apis: ApiItem[], requests: SavedRequest[]) {
  const referencedApiIds = new Set(requests.map((request) => request.apiId))
  return apis.filter((api) => api.catalogVisible !== false || referencedApiIds.has(api.id))
}

function removeCollection(id: string) {
  if (collections.value.length <= 1) return
  collections.value = collections.value.filter((item) => item.id !== id)
  savedRequests.value = savedRequests.value.filter((item) => item.collectionId !== id)
  userApis.value = referencedApis(userApis.value, savedRequests.value)
  if (activeCollectionId.value === id) activeCollectionId.value = collections.value[0].id
}

async function confirmRemoveCollection(id: string) {
  collectionContextMenu.value = null
  if (collections.value.length <= 1) {
    notify('info', '至少保留一个集合')
    return
  }
  const collection = collections.value.find((item) => item.id === id)
  if (!collection) return
  const ok = await confirm(`删除集合「${collection.name}」及其中的全部请求？`)
  if (ok) removeCollection(id)
}

function openCollectionContextMenu(event: MouseEvent, collectionId: string) {
  const width = 180
  const height = 84
  collectionContextMenu.value = {
    collectionId,
    x: Math.min(event.clientX, window.innerWidth - width - 8),
    y: Math.min(event.clientY, window.innerHeight - height - 8),
  }
}

function snapshotRequest(asCopy = false): SavedRequest | undefined {
  if (!selectedApi.value) return undefined
  const existing = asCopy ? undefined : editingSavedRequest.value
  const name = existing?.name || selectedApi.value.name
  const saved: SavedRequest = {
    id: existing?.id || crypto.randomUUID(),
    name,
    collectionId: existing?.collectionId || activeCollectionId.value || collections.value[0].id,
    apiId: selectedApi.value.id,
    paramValues: Object.fromEntries(
      selectedApi.value.params.map((param) => [
        param.name,
        paramValues.value[param.name] ?? param.defaultValue,
      ]),
    ),
    headers: requestHeaders.value.map((item) => ({ ...item })),
    body: requestBody.value,
    bodyMode: requestBodyMode.value,
    formFields: requestFormFields.value.map((field) => ({ ...field })),
    assertions: assertions.value.map((item) => ({ ...item })),
    auth: currentAuthConfig(),
    extractions: extractionRules.value.map((item) => ({ ...item })),
    retryCount: retryCount.value,
    timeoutMs: requestTimeoutMs.value,
    createdAt: existing?.createdAt || new Date().toISOString(),
  }
  return saved
}
function saveCurrentRequest(copy = false) {
  if (!selectedApi.value || !checkAddress(true)) return
  saveError.value = ''
  const existing = editingSavedRequest.value
  const name = existing?.name || selectedApi.value.name
  saveDialog.value = {
    name: copy ? name + ' 副本' : name,
    collectionId: existing?.collectionId || activeCollectionId.value,
    copy,
  }
}

async function persistCurrentRequest() {
  const dialog = saveDialog.value
  const api = selectedApi.value
  if (saving.value || !api || !dialog?.name.trim()) return
  if (!collections.value.some((collection) => collection.id === dialog.collectionId)) {
    saveError.value = '请选择请求集合'
    return
  }
  const saved = snapshotRequest(dialog.copy)!
  const files = { ...activeTab.value?.files }
  const existing = !dialog.copy && editingSavedRequest.value
  saved.name = dialog.name.trim()
  saved.collectionId = dialog.collectionId
  const original = sourceApi.value
  let nextApi = api
  const nextApis = [...userApis.value]
  if (!original || original.url !== api.url.trim() || original.method !== api.method) {
    // 给改过地址或方法的请求独立定义，避免影响目录和引用同一接口的其他集合。
    const privateApi: ApiItem = {
      ...createDraftApi(api.url.trim(), api.method, saved.name),
      params: api.params.map((param) => ({ ...param })),
      createdAt: new Date().toISOString(),
    }
    nextApis.push(privateApi)
    saved.apiId = privateApi.id
    nextApi = { ...privateApi }
  }
  const requests = upsertCollectionRequest(savedRequests.value, saved)
  saving.value = true
  saveError.value = ''
  try {
    await persistWorkspace({ apis: referencedApis(nextApis, requests), requests })
    savedFiles.value[saved.id] = files
  } catch {
    saveError.value = '保存失败，请检查浏览器存储空间后重试'
    return
  } finally {
    saving.value = false
  }
  saveDialog.value = null
  if (selectedApi.value !== api) return
  selectedApi.value = nextApi
  const tab = opened.value.find((t) => t.key === activeKey.value)
  if (tab && selectedApi.value) {
    tab.name = saved.name
    tab.dirty = false
    tab.api = selectedApi.value
    tab.definition = { ...nextApi }
    tab.key = 'saved:' + saved.id
    activeKey.value = tab.key
  }
  editingSavedRequestId.value = saved.id
  activeCollectionId.value = saved.collectionId
  selectedWorkspaceRequestId.value = saved.id
  notify('success', existing ? '请求已更新' : '请求已保存')
}

function createSavedRequestFromApi(
  api: ApiItem,
  collectionId = activeCollectionId.value,
  name = api.name,
): SavedRequest {
  return buildSavedRequestFromApi(api, collectionId, name)
}

function appendWorkspaceRequests(requests: SavedRequest[]) {
  if (!requests.length) return
  savedRequests.value = [...savedRequests.value, ...requests]
  selectedWorkspaceRequestId.value = requests[0].id
  workspaceStepTab.value = 'request'
  collectionResults.value = []
  collectionRuntimeVariables.value = []
  showWorkspaceRequestPicker.value = false
}

function openWorkspaceRequestPicker() {
  showWorkspaceRequestPicker.value = true
}

function addCreatedWorkspaceRequest(api: ApiItem, saved = createSavedRequestFromApi(api)) {
  userApis.value.push(api)
  appendWorkspaceRequests([saved])
  notify(
    'success',
    api.catalogVisible === false
      ? '已添加工作区请求「' + api.name + '」'
      : '已添加请求「' + api.name + '」，并保存到 API 目录',
  )
}

function openSavedRequest(saved: SavedRequest) {
  const api = apis.value.find((item) => item.id === saved.apiId)
  if (!api) {
    notify('warning', '原始 API 已不存在')
    return
  }
  activeCollectionId.value = saved.collectionId
  if (!activate(api, 'saved:' + saved.id, saved.name)) return
  editingSavedRequestId.value = saved.id
  if (activeTab.value) activeTab.value.files = { ...savedFiles.value[saved.id] }
  restoreRequest(saved)
  showWorkspaceManager.value = false
}

function removeSavedRequest(id: string) {
  savedRequests.value = savedRequests.value.filter((item) => item.id !== id)
  userApis.value = referencedApis(userApis.value, savedRequests.value)
  collectionResults.value = collectionResults.value.filter((item) => item.id !== id)
  if (selectedWorkspaceRequestId.value === id) {
    selectedWorkspaceRequestId.value = activeCollectionRequests.value[0]?.id || null
  }
  if (editingSavedRequestId.value === id) {
    editingSavedRequestId.value = null
  }
}

function moveSavedRequest(saved: SavedRequest, direction: -1 | 1) {
  const collectionItems = savedRequests.value.filter(
    (item) => item.collectionId === saved.collectionId,
  )
  const position = collectionItems.findIndex((item) => item.id === saved.id)
  const target = collectionItems[position + direction]
  if (!target) return
  const fromIndex = savedRequests.value.findIndex((item) => item.id === saved.id)
  const targetIndex = savedRequests.value.findIndex((item) => item.id === target.id)
  ;[savedRequests.value[fromIndex], savedRequests.value[targetIndex]] = [
    savedRequests.value[targetIndex],
    savedRequests.value[fromIndex],
  ]
}

function dropWorkspaceRequest(target: SavedRequest) {
  const dragged = activeCollectionRequests.value.find(
    (item) => item.id === draggedWorkspaceRequestId.value,
  )
  draggedWorkspaceRequestId.value = null
  if (!dragged || dragged.id === target.id) return

  const fromIndex = savedRequests.value.findIndex((item) => item.id === dragged.id)
  const targetIndex = savedRequests.value.findIndex((item) => item.id === target.id)
  const next = [...savedRequests.value]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(targetIndex, 0, moved)
  savedRequests.value = next
}

function apiForSavedRequest(saved: SavedRequest) {
  return apis.value.find((item) => item.id === saved.apiId)
}

function selectWorkspaceStep(id: string) {
  selectedWorkspaceRequestId.value = id
  workspaceResponseSection.value = 'body'
  workspaceStepTab.value = collectionResults.value.some((item) => item.id === id)
    ? 'response'
    : 'request'
}

function showFinalCollectionResponse() {
  const result = finalCollectionResult.value
  if (!result) return
  selectWorkspaceStep(result.id)
}

function authVariableValues(auth?: AuthConfig) {
  if (!auth || auth.type === 'none') return []
  if (auth.type === 'bearer') return [auth.token]
  if (auth.type === 'api-key') return [auth.name, auth.value]
  return [auth.username, auth.password]
}

function requestVariableReferences(saved: SavedRequest) {
  const api = apiForSavedRequest(saved)
  return findVariableReferences([
    api?.url || '',
    ...Object.values(saved.paramValues),
    ...saved.headers.flatMap((header) => [header.name, header.value]),
    saved.body,
    ...(saved.formFields || [])
      .filter((field) => field.enabled)
      .flatMap((field) => [field.name, field.value, field.filename || '', field.contentType || '']),
    ...authVariableValues(saved.auth),
  ])
}

function connectorVariables(saved: SavedRequest, next?: SavedRequest) {
  if (!next) return []
  const nextInputs = new Set(requestVariableReferences(next))
  return (saved.extractions || []).filter(
    (rule) => rule.enabled && rule.variable && nextInputs.has(rule.variable),
  )
}

function variableSource(saved: SavedRequest, variable: string) {
  const currentIndex = activeCollectionRequests.value.findIndex((item) => item.id === saved.id)
  let source: SavedRequest | undefined
  for (let index = currentIndex - 1; index >= 0; index -= 1) {
    const candidate = activeCollectionRequests.value[index]
    if ((candidate.extractions || []).some((rule) => rule.enabled && rule.variable === variable)) {
      source = candidate
      break
    }
  }
  if (source) return source.name
  if (activeVariables.value.some((item) => item.enabled && item.key === variable)) return '环境'
  return '未定义'
}

function addWorkspaceExtractionRule() {
  const saved = selectedWorkspaceRequest.value
  if (!saved) return
  if (!saved.extractions) saved.extractions = []
  saved.extractions.push({
    id: crypto.randomUUID(),
    path: '$.data.token',
    variable: 'token',
    enabled: true,
  })
}

function removeWorkspaceExtractionRule(id: string) {
  const saved = selectedWorkspaceRequest.value
  if (!saved) return
  saved.extractions = (saved.extractions || []).filter((item) => item.id !== id)
}

function addWorkspaceAssertion() {
  selectedWorkspaceRequest.value?.assertions.push({
    id: crypto.randomUUID(),
    type: 'status',
    expected: '200',
    enabled: true,
  })
}

function removeWorkspaceAssertion(id: string) {
  const saved = selectedWorkspaceRequest.value
  if (!saved) return
  saved.assertions = saved.assertions.filter((item) => item.id !== id)
}

async function saveWorkspace() {
  try {
    await persistWorkspace()
    notify('success', `已保存集合「${activeCollection.value?.name || ''}」`)
  } catch {
    notify('error', '集合保存失败，请重试')
  }
}

function createEnvironmentFromWorkspace() {
  newEnvironmentName.value = `环境 ${environments.value.length + 1}`
  addEnvironment()
}

function exportWorkspace() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    userApis: userApis.value,
    environments: environments.value,
    collections: collections.value,
    savedRequests: savedRequests.value,
  }
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `vuechest-api-workspace-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

function importWorkspace(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    try {
      const payload = JSON.parse(String(reader.result || '{}')) as {
        version?: number
        userApis?: ApiItem[]
        environments?: ApiEnvironment[]
        collections?: ApiCollection[]
        savedRequests?: SavedRequest[]
      }
      if (payload.version !== 1) throw new Error('不支持的工作区版本')
      if (Array.isArray(payload.userApis)) userApis.value = payload.userApis
      if (Array.isArray(payload.environments) && payload.environments.length) {
        environments.value = payload.environments
        activeEnvironmentId.value = environments.value[0].id
      }
      if (Array.isArray(payload.collections) && payload.collections.length) {
        collections.value = payload.collections
        activeCollectionId.value = collections.value[0].id
      }
      if (Array.isArray(payload.savedRequests)) savedRequests.value = payload.savedRequests
      notify('success', 'API 工作区已导入')
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : '导入失败')
    }
  }
  reader.readAsText(file)
  ;(event.target as HTMLInputElement).value = ''
}

function importApiDefinition(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = async () => {
    try {
      const { importApiDocument } = await import('./importers')
      const imported = importApiDocument(String(reader.result || ''))
      const collection: ApiCollection = {
        id: crypto.randomUUID(),
        name: imported.name.slice(0, 40),
        color: '#2563eb',
      }
      collections.value.push(collection)
      activeCollectionId.value = collection.id
      for (const request of imported.requests) {
        userApis.value.push(request.api)
        savedRequests.value.push({
          id: crypto.randomUUID(),
          name: request.name,
          collectionId: collection.id,
          apiId: request.api.id,
          paramValues: Object.fromEntries(
            request.api.params.map((param) => [param.name, param.defaultValue]),
          ),
          headers: request.headers,
          body: request.body,
          bodyMode: request.bodyMode,
          formFields: request.formFields,
          assertions: [{ id: crypto.randomUUID(), type: 'status', expected: '200', enabled: true }],
          auth: { type: 'none' },
          extractions: [],
          retryCount: 0,
          timeoutMs: REQUEST_TIMEOUT_MS,
          createdAt: new Date().toISOString(),
        })
      }
      let conflicts = 0
      for (const variable of imported.variables) {
        if (upsertEnvironmentVariable(variable.key, variable.value, false) === 'conflict') {
          conflicts += 1
        }
      }
      view.value = 'collections'
      notify(
        conflicts ? 'warning' : 'success',
        `已导入 ${imported.requests.length} 个请求${conflicts ? `，跳过 ${conflicts} 个变量冲突` : ''}`,
      )
    } catch (reason) {
      notify('error', reason instanceof Error ? reason.message : 'API 文档导入失败')
    }
  }
  reader.readAsText(file)
  input.value = ''
}

function exportCollectionReport() {
  if (!collectionResults.value.length) return
  const payload = {
    exportedAt: new Date().toISOString(),
    collection: collections.value.find((item) => item.id === activeCollectionId.value)?.name,
    summary: {
      passed: collectionResults.value.filter((item) => item.ok).length,
      total: collectionResults.value.length,
      time: collectionTotalTime.value,
    },
    results: collectionResults.value,
    runtimeVariables: collectionRuntimeVariables.value,
  }
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `api-collection-report-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

async function clearHistory() {
  if (!requestHistory.value.length) return
  const ok = await confirm('确定清空全部请求历史吗？')
  if (ok) {
    requestHistory.value = []
    compared.value = []
    responseBodies.value = {}
    for (const tab of opened.value) {
      tab.previous = undefined
      tab.lastText = undefined
    }
  }
}

function openHistoryItem(item: RequestHistoryItem) {
  const original = apis.value.find((candidate) => candidate.id === item.apiId)
  const api = item.requestUrl
    ? {
        ...(original || createDraftApi()),
        id: item.apiId,
        url: item.requestUrl,
        params:
          item.params?.map((param) => ({ ...param, defaultValue: '', description: '' })) ??
          original?.params ??
          [],
        method: item.method,
        name: item.apiName,
      }
    : original
  if (!api) {
    notify('warning', '原始接口已删除')
    return
  }
  if (
    !activate(api, 'history:' + item.id, item.apiName + ' · ' + formatHistoryTime(item.createdAt))
  )
    return
  if (item.snapshot) restoreRequest(item.snapshot)
  if (item.environmentId && environments.value.some((e) => e.id === item.environmentId))
    activeEnvironmentId.value = item.environmentId
  if (item.omitted) notify('info', '凭证、文件或非 JSON 正文需要重新填写')
  else if (!item.snapshot) notify('info', '此记录没有请求快照')
}

function formatHistoryTime(value: string): string {
  const date = new Date(value)
  const diffMinutes = Math.round((date.getTime() - Date.now()) / 60_000)
  if (Math.abs(diffMinutes) < 1) return '刚刚'
  if (Math.abs(diffMinutes) < 60)
    return new Intl.RelativeTimeFormat('zh-CN', { numeric: 'auto' }).format(diffMinutes, 'minute')
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

onBeforeUnmount(() => {
  opened.value.forEach(disposeTab)
})
</script>

<template>
  <div class="api-workbench" @keydown="handleShortcut">
    <header class="topbar">
      <div class="topbar-leading">
        <button
          class="icon-button back-button"
          type="button"
          aria-label="返回首页"
          @click="router.push('/')"
        >
          <ArrowLeft :size="19" />
        </button>
        <div class="topbar-title">
          <strong>API 工作台</strong>
        </div>
      </div>

      <nav class="lab-nav" aria-label="工作台视图">
        <button :aria-pressed="view === 'explore'" @click="view = 'explore'">
          <Globe :size="16" />请求调试
        </button>
        <button class="catalog-toggle" :aria-pressed="view === 'catalog'" @click="view = 'catalog'">
          <Library :size="16" />接口目录
        </button>
        <button :aria-pressed="view === 'collections'" @click="view = 'collections'">
          <FolderOpen :size="16" />请求集合
        </button>
        <button :aria-pressed="view === 'history'" @click="view = 'history'">
          <History :size="16" />请求历史
        </button>
      </nav>

      <div class="topbar-actions">
        <div class="environment-switcher" title="当前请求环境">
          <CustomSelect
            v-model="activeEnvironmentId"
            :options="environmentOptions"
            aria-label="当前环境"
            size="sm"
            block
          />
        </div>

        <button
          class="toolbar-primary"
          type="button"
          aria-label="新建请求"
          title="新建请求"
          @click="newRequest()"
        >
          <Plus :size="16" />
          <span>新建请求</span>
        </button>
      </div>
    </header>

    <main v-if="view === 'catalog'" class="catalog-panel" aria-label="API 目录">
      <div class="catalog-heading">
        <h2>
          接口目录 <span class="catalog-count">{{ filteredApis.length }}</span>
        </h2>
        <div class="catalog-actions">
          <button
            class="toolbar-action import-action"
            type="button"
            aria-label="导入 OpenAPI / Postman"
            title="导入 OpenAPI / Postman"
            @click="definitionFileRef?.click()"
          >
            <Upload :size="16" />
            <span>导入定义</span>
          </button>
          <input
            ref="definitionFileRef"
            type="file"
            accept="application/json,.json,.yaml,.yml"
            hidden
            @change="importApiDefinition"
          />

          <button class="toolbar-primary add-definition" type="button" @click="showAddFormPanel">
            <Plus :size="15" />自定义 API
          </button>
        </div>
      </div>
      <div class="catalog-filters">
        <label class="search-box">
          <Search :size="16" />
          <input
            v-model="searchQuery"
            type="search"
            aria-label="搜索接口"
            placeholder="搜索接口或 URL"
          />
        </label>
        <CustomSelect
          v-model="selectedCategory"
          :options="categoryOptions"
          aria-label="接口分类"
          searchable
          size="sm"
          block
        />
        <div class="scope-tabs" role="group" aria-label="目录筛选">
          <button
            v-for="scope in catalogScopes"
            :key="scope.value"
            :aria-pressed="catalogScope === scope.value"
            type="button"
            @click="setScope(scope.value)"
          >
            {{ scope.label }}
          </button>
        </div>
        <button
          v-if="searchQuery || selectedCategory !== 'all' || catalogScope !== 'all'"
          type="button"
          class="reset-filters"
          @click="resetFilters"
        >
          重置
        </button>
      </div>
      <div class="catalog-list vc-scrollbar vc-scrollbar--thin">
        <div v-if="isCatalogLoading" class="catalog-loading" aria-label="正在载入 API">
          <span v-for="index in 6" :key="index"></span>
        </div>

        <div
          v-for="api in filteredApis"
          v-else
          :key="api.id"
          class="catalog-row"
          :class="{ active: selectedApi?.id === api.id }"
        >
          <button type="button" class="catalog-item" @click="selectApi(api)">
            <span class="method-dot" :class="api.method.toLowerCase()">{{ api.method }}</span>
            <span class="catalog-item-copy">
              <strong>{{ api.name }}</strong>
              <small>{{ api.description || api.url }}</small>
            </span>
            <span class="catalog-category">{{ api.category }}</span>
            <ChevronRight :size="15" />
          </button>
          <button
            class="catalog-pin-button"
            :aria-pressed="!!api.pinned"
            type="button"
            :aria-label="api.pinned ? `取消置顶 ${api.name}` : `置顶 ${api.name}`"
            :title="api.pinned ? '取消置顶' : '置顶'"
            @click="togglePin(api)"
          >
            <Star :size="16" />
          </button>
        </div>

        <EmptyState v-if="!isCatalogLoading && filteredApis.length === 0" title="没有匹配的 API" />
      </div>
    </main>
    <main v-else-if="view === 'explore'" class="api-shell">
      <section class="workspace-panel">
        <div v-if="showAddForm" class="editor-screen">
          <div class="editor-heading">
            <div>
              <button type="button" @click="cancelForm"><ArrowLeft :size="15" />返回</button>
              <h1>{{ editingId === null ? '添加自定义 API' : '编辑自定义 API' }}</h1>
            </div>
          </div>

          <div class="editor-grid">
            <section class="editor-card">
              <div class="card-heading">
                <div>
                  <h2>基础信息</h2>
                </div>
              </div>
              <div class="field-grid two-columns">
                <label class="field"
                  ><span>API 名称 <b>*</b></span
                  ><input
                    v-model="formData.name"
                    type="text"
                    placeholder="例如：项目版本查询"
                  /><small v-if="formErrors.name" class="field-error">{{
                    formErrors.name
                  }}</small></label
                >
                <label class="field"
                  ><span>分类</span
                  ><input v-model="formData.category" type="text" placeholder="例如：开发"
                /></label>
              </div>
              <div class="field method-url-field">
                <span>请求地址 <b>*</b></span>
                <div>
                  <CustomSelect
                    v-model="formData.method"
                    :options="methodOptions"
                    size="sm"
                  /><input
                    v-model="formData.url"
                    type="text"
                    placeholder="https://api.example.com/users/{id}"
                  />
                </div>
                <small v-if="formErrors.url" class="field-error">{{ formErrors.url }}</small>
              </div>
              <label class="field"
                ><span>用途说明</span><textarea v-model="formData.description" rows="3"></textarea>
              </label>
              <label class="field"
                ><span>官方文档</span
                ><input
                  v-model="formData.docsUrl"
                  type="url"
                  placeholder="https://docs.example.com/api"
              /></label>
              <div class="field-grid two-columns">
                <label class="field"
                  ><span>鉴权方式</span
                  ><CustomSelect v-model="formData.auth" :options="authOptions" size="sm" block
                /></label>
                <label class="field"
                  ><span>浏览器跨域</span
                  ><CustomSelect v-model="formData.cors" :options="corsOptions" size="sm" block
                /></label>
              </div>
            </section>

            <section class="editor-card params-editor-card">
              <div class="card-heading with-action">
                <div>
                  <h2>参数定义</h2>
                </div>
                <button type="button" @click="addParam">＋ 添加参数</button>
              </div>
              <p v-if="formErrors.params" class="form-banner error">{{ formErrors.params }}</p>
              <div v-if="formData.params?.length" class="form-params-list">
                <div v-for="(param, index) in formData.params" :key="index" class="form-param-row">
                  <div class="param-index">{{ String(index + 1).padStart(2, '0') }}</div>
                  <div class="param-fields">
                    <input v-model="param.name" type="text" placeholder="参数名" /><CustomSelect
                      v-model="param.type"
                      :options="typeOptions"
                      size="sm"
                      block
                    /><input v-model="param.defaultValue" type="text" placeholder="默认值" /><input
                      v-model="param.description"
                      type="text"
                      placeholder="参数说明"
                    />
                  </div>
                  <label class="required-toggle"
                    ><input v-model="param.required" type="checkbox" /><span></span>必填</label
                  >
                  <button
                    class="remove-row"
                    type="button"
                    aria-label="删除参数"
                    @click="removeParam(index)"
                  >
                    ×
                  </button>
                </div>
              </div>
            </section>
          </div>

          <div class="editor-actions">
            <button class="secondary-button" type="button" @click="cancelForm">取消</button
            ><button class="primary-button" type="button" @click="saveApi">
              {{ editingId === null ? '保存并开始调试' : '保存修改' }}
            </button>
          </div>
        </div>

        <div v-else-if="selectedApi && activeTab" class="request-screen">
          <header class="endpoint-header">
            <RequestTabs
              v-if="opened.length > 1"
              :active-key="activeKey"
              :name="activeTab.name"
              :dirty="activeTab.dirty"
              :count="opened.length"
            >
              <div v-for="t in opened" :key="t.key" :class="{ selected: activeKey === t.key }">
                <button
                  :aria-pressed="t.key === activeKey"
                  :aria-busy="!!t.controller"
                  :title="t.dirty ? t.name + ' · 未保存' : t.name"
                  @click="resumeTab(t)"
                >
                  <b :class="t.api.method.toLowerCase()">{{
                    t.controller ? '发送中' : t.api.method
                  }}</b
                  ><span
                    v-if="t.dirty"
                    class="draft-indicator"
                    role="img"
                    aria-label="未保存"
                  ></span
                  >{{ t.name }}</button
                ><button :aria-label="'关闭 ' + t.name" @click="closeTab(t)">
                  <X :size="13" />
                </button>
              </div>
            </RequestTabs>
            <div v-else class="endpoint-title-line">
              <h1>
                {{
                  editingSavedRequest?.name ||
                  (activeKey.startsWith('draft:') ? '快速请求' : selectedApi.name)
                }}
              </h1>
              <span
                v-if="activeTab.dirty"
                class="draft-indicator"
                role="img"
                aria-label="未保存"
              ></span>
            </div>
            <div class="endpoint-actions">
              <button
                type="button"
                class="curl-fast"
                @click="openCurl()"
                aria-label="导入 cURL"
                title="导入 cURL"
              >
                <ClipboardPaste :size="15" /> <span>导入 cURL</span>
              </button>
              <button
                type="button"
                class="save-request"
                title="Ctrl / ⌘ + S"
                @click="saveCurrentRequest()"
              >
                <Save :size="15" /> {{ editingSavedRequest ? '更新' : '保存' }}
              </button>
              <ActionMenu
                v-if="selectedApi.url || editingSavedRequest || catalogSource"
                :key="activeKey"
                label="更多请求操作"
              >
                <button
                  v-if="editingSavedRequest"
                  class="save-copy"
                  type="button"
                  @click="saveCurrentRequest(true)"
                >
                  另存为
                </button>
                <CopyButton
                  v-if="selectedApi.url"
                  :text="currentUrl"
                  label="复制 URL"
                  :icon="false"
                  :toast="notify"
                />
                <CopyButton
                  v-if="selectedApi.url"
                  :text="curlCommand"
                  label="复制 cURL"
                  :icon="false"
                  :toast="notify"
                />
                <template v-if="catalogSource">
                  <hr />
                  <button type="button" @click="togglePin(catalogSource)">
                    {{ catalogSource.pinned ? '取消置顶' : '置顶接口' }}
                  </button>
                  <template v-if="catalogSource.userCreated">
                    <button type="button" @click="editApi(catalogSource)">编辑定义</button>
                    <button type="button" class="danger" @click="deleteApi(catalogSource)">
                      删除定义
                    </button>
                  </template>
                </template>
              </ActionMenu>
            </div>
          </header>
          <div class="request-url-bar">
            <CustomSelect
              v-model="selectedApi.method"
              :options="methodOptions"
              class="method-select"
              :class="selectedApi.method.toLowerCase()"
              aria-label="请求方法"
              block
              :disabled="isLoading"
              @change="changeMethod"
            />
            <input
              ref="addressInput"
              class="address-input"
              type="text"
              autocomplete="off"
              spellcheck="false"
              placeholder="输入 URL 或粘贴 cURL"
              aria-label="请求地址"
              :value="selectedApi.url"
              :aria-invalid="!!addressMessage"
              :disabled="isLoading"
              @input="updateAddress(($event.target as HTMLInputElement).value)"
              @paste="pasteAddress"
              @keydown.enter.exact.prevent="!$event.isComposing && executeApi()"
            />
            <button
              v-if="!isLoading"
              class="quick-send"
              title="Ctrl / ⌘ + Enter"
              @click="executeApi"
            >
              <Send :size="16" />发送
            </button>
            <button v-else class="quick-send cancel-send" @click="abortRequest(activeTab)">
              取消
            </button>
          </div>
          <p v-if="addressMessage" class="form-banner error" role="alert">{{ addressMessage }}</p>
          <div v-if="catalogSource" class="endpoint-summary">
            <span>{{ accessFor(catalogSource).authLabel }}</span>
            <span>{{ accessFor(catalogSource).corsLabel }}</span>
            <p v-if="catalogSource.description">{{ catalogSource.description }}</p>
            <a
              v-if="catalogSource.docsUrl"
              :href="catalogSource.docsUrl"
              target="_blank"
              rel="noreferrer"
            >
              <BookOpen :size="15" /> 文档
            </a>
          </div>
          <code v-if="previewUrl && previewUrl !== selectedApi.url" class="preview-url">{{
            previewUrl
          }}</code>

          <div ref="runner" class="runner-grid" :class="{ 'response-expanded': responseExpanded }">
            <RequestEditor
              v-show="!responseExpanded"
              :selected-api="selectedApi"
              :key="activeKey"
              @update-address="updateAddress"
              :validation-message="validationMessage"
              :can-extract="
                !!activeTab.response &&
                !activeTab.response.imageUrl &&
                !activeTab.response.truncated
              "
              @extract="applyExtractions(activeTab.response?.data, extractionRules)"
              v-model:paramValues="paramValues"
              v-model:requestHeaders="requestHeaders"
              v-model:requestBody="requestBody"
              v-model:requestBodyMode="requestBodyMode"
              v-model:requestFormFields="requestFormFields"
              v-model:requestFiles="activeTab.files"
              v-model:requestTab="requestTab"
              v-model:assertions="assertions"
              v-model:authDraft="authDraft"
              v-model:extractionRules="extractionRules"
              v-model:retryCount="retryCount"
              v-model:requestTimeoutMs="requestTimeoutMs"
              @remove-assertion="
                activeTab.results = activeTab.results.filter((item) => item.id !== $event)
              "
            />

            <section
              v-if="
                !selectedApi.url.trim() && !activeTab.response && !activeTab.error && !isLoading
              "
              class="starter-panel"
            >
              <div class="starter-heading">
                <h2>
                  {{
                    savedRequests.length
                      ? '已保存'
                      : requestHistory.length
                        ? '最近请求'
                        : '推荐接口'
                  }}
                </h2>
                <button class="example-run" type="button" @click="runExample">
                  <Play :size="14" /> 运行本地示例
                </button>
              </div>
              <div v-if="savedRequests.length" class="recent-apis">
                <button
                  v-for="saved in savedRequests.slice(0, 4)"
                  :key="saved.id"
                  @click="openSavedRequest(saved)"
                >
                  <b class="method-dot" :class="apiForSavedRequest(saved)?.method.toLowerCase()">{{
                    apiForSavedRequest(saved)?.method
                  }}</b>
                  <strong>{{ saved.name }}</strong>
                  <ChevronRight :size="15" />
                </button>
              </div>
              <div v-else-if="requestHistory.length" class="compact-history">
                <button
                  v-for="item in requestHistory.slice(0, 4)"
                  :key="item.id"
                  @click="openHistoryItem(item)"
                >
                  <b class="method-dot" :class="item.method.toLowerCase()">{{ item.method }}</b>
                  <strong>{{ item.apiName }}</strong>
                  <time>{{ formatHistoryTime(item.createdAt) }}</time>
                </button>
              </div>
              <div v-else class="sample-requests">
                <button
                  v-for="api in featuredApis"
                  :key="api.id"
                  type="button"
                  @click="selectApi(api)"
                  :title="api.description"
                >
                  <span class="method-dot" :class="api.method.toLowerCase()">{{ api.method }}</span>
                  <strong>{{ api.name }}</strong>
                  <ChevronRight :size="15" />
                </button>
              </div>
            </section>
            <ResponsePanel
              v-else
              v-model:expanded="responseExpanded"
              :key="'response:' + activeKey"
              v-model:tab="activeTab.responseTab"
              v-model:filter="activeTab.responseFilter"
              v-model:tree="activeTab.showTree"
              :response="activeTab.response"
              :previous="activeTab.previous"
              :is-loading="isLoading"
              :error="activeTab.error"
              :assertion-results="activeTab.results"
              @retry="executeApi"
              @select-path="addResponseExtraction"
            />
          </div>
        </div>
      </section>
    </main>

    <div v-else-if="view === 'history'" class="history-page workspace-panel">
      <section class="overview-section history-section">
        <div class="section-heading inline-heading">
          <div>
            <h2>请求历史</h2>
          </div>
          <input
            type="search"
            v-model="historyQuery"
            placeholder="搜索地址、名称、方法或状态码"
            aria-label="搜索历史"
          />
          <button :disabled="compared.length !== 2" @click="compareHistory">
            对比响应 ({{ compared.length }}/2)
          </button>
          <button v-if="requestHistory.length" type="button" @click="clearHistory">清空记录</button>
        </div>
        <div v-if="requestHistory.length" class="history-list">
          <div class="record" v-for="item in visibleHistory" :key="item.id">
            <input
              type="checkbox"
              v-model="compared"
              :value="item.id"
              :aria-label="'对比 ' + item.apiName"
              :title="item.id in responseBodies ? '选择响应' : '本次会话无响应正文'"
              :disabled="
                !(item.id in responseBodies) ||
                (compared.length === 2 && !compared.includes(item.id))
              "
            />
            <button type="button" @click="openHistoryItem(item)">
              <span class="history-status" :class="item.ok ? 'success' : 'danger'"
                ><i></i>{{ item.status ?? 'ERR' }}</span
              >
              <span
                ><strong>{{ item.apiName }}</strong
                ><small
                  >{{ item.method }} · {{ formatHistoryTime(item.createdAt) }}
                  {{ item.requestUrl }}</small
                ></span
              >
              <b>{{ item.time }} ms</b
              ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
            </button>
          </div>
          <small v-if="!visibleHistory.length">未找到记录</small>
        </div>
        <div v-else class="history-empty">
          <span>↗</span>
          <div>
            <strong>还没有请求记录</strong>
          </div>
        </div>
      </section>
    </div>
    <section v-else class="collection-workspace-modal inline-workspace">
      <div class="flow-workspace-topbar">
        <div v-if="activeCollection" class="flow-collection-title">
          <input v-model="activeCollection.name" aria-label="集合名称" />
          <span>{{ activeCollectionRequests.length }} 个请求</span>
          <button
            v-if="collections.length > 1"
            type="button"
            aria-label="删除当前集合"
            title="删除当前集合"
            @click="confirmRemoveCollection(activeCollectionId)"
          >
            <Trash2 :size="16" />
          </button>
        </div>
        <div class="flow-topbar-actions">
          <button class="flow-secondary-action" type="button" @click="saveWorkspace">
            <Save :size="15" /> 保存
          </button>
          <button
            v-if="!collectionRunning"
            class="flow-run-action"
            type="button"
            :disabled="collectionRunning || !activeCollectionRequests.length"
            @click="runActiveCollection"
          >
            <Play :size="15" fill="currentColor" />
            运行流程
          </button>
          <button
            v-if="collectionRunning"
            type="button"
            class="flow-run-action"
            @click="stopCollection"
          >
            停止运行
          </button>
        </div>
      </div>
      <div class="flow-workspace-shell">
        <CollectionSidebar
          v-model:show-new="showNewCollectionInput"
          v-model:name="newCollectionName"
          :collections="collections"
          :saved-requests="savedRequests"
          :active-collection-id="activeCollectionId"
          @select="selectWorkspaceCollection"
          @context="openCollectionContextMenu"
          @create="createWorkspaceCollection"
          @cancel="cancelWorkspaceCollectionCreation"
          @export="exportWorkspace"
          @import="importWorkspace"
        />

        <main class="flow-editor-main">
          <header class="flow-editor-heading">
            <div>
              <strong>请求流程</strong>
              <span v-if="collectionResults.length">
                {{ collectionResults.filter((item) => item.ok).length }}/{{
                  collectionResults.length
                }}
                通过
              </span>
            </div>
            <div>
              <button v-if="collectionResults.length" type="button" @click="exportCollectionReport">
                <Download :size="14" /> 报告
              </button>
              <button
                v-if="activeCollectionRequests.length"
                type="button"
                @click="openWorkspaceRequestPicker()"
              >
                <Plus :size="14" /> 添加请求
              </button>
            </div>
          </header>

          <section class="flow-canvas" aria-label="集合请求流程">
            <div v-if="activeCollectionRequests.length" class="flow-stage-track">
              <template v-for="(saved, index) in activeCollectionRequests" :key="saved.id">
                <article
                  class="flow-stage"
                  :class="{
                    selected: saved.id === selectedWorkspaceRequestId,
                    running: saved.id === runningRequestId,
                    failed: collectionResults.find((item) => item.id === saved.id && !item.ok),
                  }"
                  draggable="true"
                  @click="selectWorkspaceStep(saved.id)"
                  @dragstart="draggedWorkspaceRequestId = saved.id"
                  @dragend="draggedWorkspaceRequestId = null"
                  @dragover.prevent
                  @drop.prevent="dropWorkspaceRequest(saved)"
                >
                  <header>
                    <button
                      class="flow-drag-handle"
                      type="button"
                      :aria-label="'拖动请求 ' + saved.name"
                      @keydown.up.prevent="moveSavedRequest(saved, -1)"
                      @keydown.down.prevent="moveSavedRequest(saved, 1)"
                    >
                      <GripVertical :size="16" />
                    </button>
                    <span class="flow-stage-number">{{ index + 1 }}</span>
                    <span
                      class="method-badge"
                      :class="
                        'method-' + (apiForSavedRequest(saved)?.method.toLowerCase() || 'get')
                      "
                    >
                      {{ apiForSavedRequest(saved)?.method || 'API' }}
                    </span>
                    <strong :title="saved.name">{{ saved.name }}</strong>
                    <span
                      v-if="collectionResults.find((item) => item.id === saved.id)"
                      class="flow-stage-status"
                      :class="{
                        success: collectionResults.find((item) => item.id === saved.id)?.ok,
                      }"
                    >
                      {{ collectionResults.find((item) => item.id === saved.id)?.status || 'ERR' }}
                      · {{ collectionResults.find((item) => item.id === saved.id)?.time }}ms
                    </span>
                    <button
                      type="button"
                      :aria-label="'删除请求 ' + saved.name"
                      @click.stop="removeSavedRequest(saved.id)"
                    >
                      <Trash2 :size="14" />
                    </button>
                  </header>
                  <code>{{ apiForSavedRequest(saved)?.url || '原始 API 已不存在' }}</code>
                  <div
                    v-if="
                      requestVariableReferences(saved).length ||
                      saved.extractions?.some((rule) => rule.enabled)
                    "
                    class="flow-stage-variables"
                  >
                    <div>
                      <span>输入</span>
                      <template v-if="requestVariableReferences(saved).length">
                        <b v-for="variable in requestVariableReferences(saved)" :key="variable">
                          <Variable :size="12" />{{ variable }}
                          <small>{{ variableSource(saved, variable) }}</small>
                        </b>
                      </template>
                      <em v-else>—</em>
                    </div>
                    <div>
                      <span>输出</span>
                      <template
                        v-if="(saved.extractions || []).filter((item) => item.enabled).length"
                      >
                        <b
                          v-for="rule in (saved.extractions || []).filter((item) => item.enabled)"
                          :key="rule.id"
                          class="output"
                        >
                          <Braces :size="12" />{{ rule.variable || '未命名' }}
                        </b>
                      </template>
                      <em v-else>—</em>
                    </div>
                  </div>
                </article>

                <div v-if="index < activeCollectionRequests.length - 1" class="flow-connector">
                  <span
                    v-for="rule in connectorVariables(saved, activeCollectionRequests[index + 1])"
                    :key="rule.id"
                  >
                    {{ rule.variable }}
                  </span>
                  <ArrowRight :size="18" />
                </div>
              </template>
            </div>
            <div v-else class="flow-empty-state">
              <Workflow :size="30" />
              <strong>这个集合还没有请求</strong>
              <button type="button" @click="openWorkspaceRequestPicker()">
                <Plus :size="15" /> 添加请求
              </button>
            </div>
          </section>

          <section v-if="selectedWorkspaceRequest" class="flow-step-inspector">
            <header>
              <div>
                <span
                  class="method-badge"
                  :class="'method-' + (selectedWorkspaceApi?.method.toLowerCase() || 'get')"
                >
                  {{ selectedWorkspaceApi?.method || 'API' }}
                </span>
                <input v-model="selectedWorkspaceRequest.name" aria-label="请求步骤名称" />
              </div>
              <button type="button" @click="openSavedRequest(selectedWorkspaceRequest)">
                <ExternalLink :size="14" /> 完整编辑
              </button>
            </header>
            <nav class="flow-inspector-tabs" aria-label="请求步骤详情">
              <button
                type="button"
                :class="{ active: workspaceStepTab === 'request' }"
                @click="workspaceStepTab = 'request'"
              >
                请求
              </button>
              <button
                type="button"
                :class="{ active: workspaceStepTab === 'response' }"
                @click="workspaceStepTab = 'response'"
              >
                响应
              </button>
              <button
                type="button"
                :class="{ active: workspaceStepTab === 'extract' }"
                @click="workspaceStepTab = 'extract'"
              >
                提取
                <span v-if="selectedWorkspaceRequest.extractions?.length">{{
                  selectedWorkspaceRequest.extractions.length
                }}</span>
              </button>
              <button
                type="button"
                :class="{ active: workspaceStepTab === 'assertions' }"
                @click="workspaceStepTab = 'assertions'"
              >
                断言 <span>{{ selectedWorkspaceRequest.assertions.length }}</span>
              </button>
            </nav>

            <div v-if="workspaceStepTab === 'request'" class="flow-request-summary">
              <div>
                <span>{{ selectedWorkspaceResult ? '实际 URL' : '请求地址' }}</span
                ><code>{{
                  selectedWorkspaceResult?.request.url || selectedWorkspaceApi?.url
                }}</code>
              </div>
              <div v-if="requestVariableReferences(selectedWorkspaceRequest).length">
                <span>使用变量</span>
                <b
                  v-for="variable in requestVariableReferences(selectedWorkspaceRequest)"
                  :key="variable"
                >
                  <span v-pre>{{</span>{{ variable }}<span v-pre>}}</span>
                  <small>来自{{ variableSource(selectedWorkspaceRequest, variable) }}</small>
                </b>
              </div>
              <div v-if="selectedWorkspaceResult">
                <span>请求头</span>
                <div
                  v-if="Object.keys(selectedWorkspaceResult.request.headers).length"
                  class="flow-inline-pairs"
                >
                  <code v-for="(value, name) in selectedWorkspaceResult.request.headers" :key="name"
                    ><strong>{{ name }}</strong
                    >{{ value }}</code
                  >
                </div>
                <em v-else>无</em>
              </div>
              <div v-if="selectedWorkspaceResult?.request.body" class="flow-request-body-row">
                <span>请求体</span>
                <pre><code>{{ selectedWorkspaceResult.request.body }}</code></pre>
              </div>
            </div>

            <div v-else-if="workspaceStepTab === 'response'" class="flow-response-result">
              <div v-if="selectedWorkspaceResult" class="flow-result-metrics">
                <span
                  class="status-pill"
                  :class="
                    selectedWorkspaceResult.status
                      ? getStatusTone(selectedWorkspaceResult.status)
                      : 'danger'
                  "
                >
                  <i></i>{{ selectedWorkspaceResult.status || 'ERR' }}
                  {{ selectedWorkspaceResult.statusText || '' }}
                </span>
                <span>{{ selectedWorkspaceResult.time }} ms</span>
                <span>{{ formatBytes(selectedWorkspaceResult.response?.size) }}</span>
                <span>
                  断言 {{ selectedWorkspaceResult.testsPassed }}/{{
                    selectedWorkspaceResult.testsTotal
                  }}
                </span>
              </div>

              <div v-if="selectedWorkspaceResult?.error" class="flow-result-error">
                <span>!</span>
                <div>
                  <strong>请求没有完成</strong>
                  <p>{{ selectedWorkspaceResult.error }}</p>
                </div>
              </div>

              <template v-else-if="selectedWorkspaceResult?.response">
                <div class="flow-result-toolbar">
                  <div>
                    <button
                      type="button"
                      :class="{ active: workspaceResponseSection === 'body' }"
                      @click="workspaceResponseSection = 'body'"
                    >
                      正文
                    </button>
                    <button
                      type="button"
                      :class="{ active: workspaceResponseSection === 'headers' }"
                      @click="workspaceResponseSection = 'headers'"
                    >
                      响应头
                      <span>{{
                        Object.keys(selectedWorkspaceResult.response.headers).length
                      }}</span>
                    </button>
                  </div>
                  <CopyButton
                    v-if="workspaceResponseSection === 'body' && selectedWorkspaceResponseBody"
                    :text="selectedWorkspaceResponseBody"
                    label="复制响应"
                    :icon="false"
                    variant="mini"
                  />
                </div>
                <div v-if="selectedWorkspaceResult.response.truncated" class="flow-result-warning">
                  响应已截取前 512 KB
                </div>
                <pre
                  v-if="workspaceResponseSection === 'body' && selectedWorkspaceResponseBody"
                  class="flow-response-body"
                ><code>{{ selectedWorkspaceResponseBody }}</code></pre>
                <div
                  v-else-if="workspaceResponseSection === 'headers'"
                  class="flow-response-headers"
                >
                  <div
                    v-for="(value, name) in selectedWorkspaceResult.response.headers"
                    :key="name"
                  >
                    <strong>{{ name }}</strong
                    ><code>{{ value }}</code>
                  </div>
                  <p v-if="!Object.keys(selectedWorkspaceResult.response.headers).length">
                    无响应头
                  </p>
                </div>
                <div v-else class="flow-result-empty">响应体为空</div>
              </template>

              <div v-else class="flow-result-placeholder">
                <Workflow :size="24" />
                <div>
                  <strong>还没有运行结果</strong>
                </div>
              </div>
            </div>

            <div v-else-if="workspaceStepTab === 'extract'" class="flow-rule-editor">
              <div class="flow-rule-head">
                <span>启用</span><span>响应字段</span><span></span><span>本次运行变量</span
                ><span></span>
              </div>
              <div
                v-for="rule in selectedWorkspaceRequest.extractions || []"
                :key="rule.id"
                class="flow-rule-row"
              >
                <label class="row-check">
                  <input v-model="rule.enabled" type="checkbox" aria-label="启用提取规则" />
                  <span></span>
                </label>
                <input
                  v-model="rule.path"
                  type="text"
                  aria-label="响应字段"
                  placeholder="$.data.token"
                />
                <ArrowRight :size="16" />
                <input
                  v-model="rule.variable"
                  type="text"
                  aria-label="变量名"
                  placeholder="token"
                />
                <button
                  type="button"
                  aria-label="删除提取规则"
                  @click="removeWorkspaceExtractionRule(rule.id)"
                >
                  <Trash2 :size="15" />
                </button>
              </div>
              <button class="flow-add-rule" type="button" @click="addWorkspaceExtractionRule">
                <Plus :size="15" /> 添加提取规则
              </button>
              <section v-if="selectedWorkspaceResult" class="flow-rule-run-results">
                <header>
                  <strong>本次提取</strong>
                  <span
                    >{{
                      selectedWorkspaceResult.extractions.filter((item) => item.passed).length
                    }}/{{ selectedWorkspaceResult.extractions.length }} 成功</span
                  >
                </header>
                <div
                  v-for="item in selectedWorkspaceResult.extractions"
                  :key="item.id"
                  :class="item.passed ? 'passed' : 'failed'"
                >
                  <span>{{ item.passed ? '✓' : '×' }}</span>
                  <div>
                    <strong>{{ item.variable || '未命名变量' }}</strong>
                    <small>{{ item.path || '未填写响应字段' }} · {{ item.detail }}</small>
                  </div>
                  <code v-if="item.passed">{{ item.value }}</code>
                </div>
                <p v-if="!selectedWorkspaceResult.extractions.length">没有启用的提取规则。</p>
              </section>
            </div>

            <div v-else class="flow-rule-editor assertion-mode">
              <div class="flow-rule-head assertion">
                <span>启用</span><span>断言</span><span>期望值</span><span></span>
              </div>
              <div
                v-for="rule in selectedWorkspaceRequest.assertions"
                :key="rule.id"
                class="flow-rule-row assertion"
              >
                <label class="row-check">
                  <input v-model="rule.enabled" type="checkbox" aria-label="启用断言" />
                  <span></span>
                </label>
                <CustomSelect
                  v-model="rule.type"
                  :options="assertionTypeOptions"
                  aria-label="断言类型"
                  size="sm"
                  block
                />
                <input
                  v-model="rule.expected"
                  type="text"
                  aria-label="断言期望值"
                  placeholder="期望值"
                />
                <button
                  type="button"
                  aria-label="删除断言"
                  @click="removeWorkspaceAssertion(rule.id)"
                >
                  <Trash2 :size="15" />
                </button>
              </div>
              <button class="flow-add-rule" type="button" @click="addWorkspaceAssertion">
                <Plus :size="15" /> 添加断言
              </button>
              <section v-if="selectedWorkspaceResult" class="flow-rule-run-results">
                <header>
                  <strong>本次断言</strong>
                  <span
                    >{{ selectedWorkspaceResult.testsPassed }}/{{
                      selectedWorkspaceResult.testsTotal
                    }}
                    通过</span
                  >
                </header>
                <div
                  v-for="item in selectedWorkspaceResult.assertions"
                  :key="item.id"
                  :class="item.passed ? 'passed' : 'failed'"
                >
                  <span>{{ item.passed ? '✓' : '×' }}</span>
                  <div>
                    <strong>{{ item.label }}</strong
                    ><small>{{ item.detail }}</small>
                  </div>
                </div>
                <p v-if="!selectedWorkspaceResult.assertions.length">没有启用的断言。</p>
              </section>
            </div>
          </section>
        </main>

        <aside class="flow-variable-sidebar">
          <section v-if="collectionResults.length" class="flow-run-overview">
            <header>
              <div><Check :size="15" /><strong>运行结果</strong></div>
              <span
                :class="{
                  failed: collectionResults.some((item) => !item.ok),
                }"
                >{{ collectionResults.filter((item) => item.ok).length }}/{{
                  collectionResults.length
                }}</span
              >
            </header>
            <div class="flow-overview-metrics">
              <div>
                <span>总耗时</span><strong>{{ collectionTotalTime }} ms</strong>
              </div>
              <div>
                <span>最终状态</span
                ><strong :class="{ failed: !finalCollectionResult?.ok }">{{
                  finalCollectionResult?.status || 'ERR'
                }}</strong>
              </div>
            </div>
            <button
              type="button"
              class="flow-final-result-button"
              @click="showFinalCollectionResponse"
            >
              查看最终响应 <ArrowRight :size="14" />
            </button>
          </section>
          <section v-if="workspaceRuntimeVariables.length">
            <header>
              <div><Variable :size="15" /><strong>本次运行</strong></div>
              <span>{{ workspaceRuntimeVariables.length }}</span>
            </header>
            <div class="flow-runtime-list">
              <div v-for="variable in workspaceRuntimeVariables" :key="variable.key">
                <span>V</span>
                <div>
                  <strong>{{ variable.key }}</strong>
                  <small>来自 {{ variable.sourceRequestName }}</small>
                  <code>{{ variable.value || '运行后可见' }}</code>
                </div>
              </div>
            </div>
          </section>

          <section class="flow-environment-section">
            <header>
              <div><Braces :size="15" /><strong>环境</strong></div>
              <div>
                <button type="button" aria-label="新建环境" @click="createEnvironmentFromWorkspace">
                  <Plus :size="14" />
                </button>
                <button
                  v-if="environments.length > 1"
                  type="button"
                  aria-label="删除当前环境"
                  @click="removeEnvironment(activeEnvironmentId)"
                >
                  <Trash2 :size="14" />
                </button>
              </div>
            </header>
            <div class="flow-environment-list">
              <div v-for="variable in activeEnvironment?.variables || []" :key="variable.id">
                <label class="row-check">
                  <input v-model="variable.enabled" type="checkbox" /><span></span>
                </label>
                <input
                  v-model="variable.key"
                  type="text"
                  aria-label="环境变量名"
                  placeholder="baseUrl"
                />
                <input
                  v-model="variable.value"
                  type="text"
                  aria-label="环境变量值"
                  placeholder="值"
                />
                <button
                  type="button"
                  aria-label="删除环境变量"
                  @click="removeEnvironmentVariable(variable.id)"
                >
                  <X :size="13" />
                </button>
              </div>
              <button type="button" @click="addEnvironmentVariable">
                <Plus :size="14" /> 添加变量
              </button>
            </div>
          </section>
        </aside>

        <template v-if="collectionContextMenu">
          <button
            class="collection-context-dismiss"
            type="button"
            aria-label="关闭集合菜单"
            @click="collectionContextMenu = null"
            @contextmenu.prevent="collectionContextMenu = null"
          ></button>
          <div
            class="collection-context-menu"
            role="menu"
            :style="{
              left: collectionContextMenu.x + 'px',
              top: collectionContextMenu.y + 'px',
            }"
          >
            <strong>{{
              collections.find((item) => item.id === collectionContextMenu?.collectionId)?.name
            }}</strong>
            <button
              type="button"
              role="menuitem"
              :disabled="collections.length <= 1"
              @click="confirmRemoveCollection(collectionContextMenu.collectionId)"
            >
              <Trash2 :size="15" /> 删除集合
            </button>
          </div>
        </template>

        <WorkspaceRequestPicker
          v-if="showWorkspaceRequestPicker"
          :apis="apis"
          :catalog-apis="catalogApis"
          :saved-requests="savedRequests"
          :collections="collections"
          :active-collection-id="activeCollectionId"
          :active-collection-name="activeCollection?.name || ''"
          @close="showWorkspaceRequestPicker = false"
          @append="appendWorkspaceRequests"
          @create="addCreatedWorkspaceRequest"
          @notify="notify"
        />
      </div>
    </section>

    <Modal
      v-model:open="curlDialogOpen"
      title="导入 cURL"
      :icon="ClipboardPaste"
      :width="600"
      @close="curlText = ''"
    >
      <div class="api-dialog-fields">
        <textarea
          v-model="curlText"
          spellcheck="false"
          rows="7"
          aria-label="cURL 命令"
          placeholder="curl https://example.com"
          @input="curlError = ''"
          @keydown.ctrl.enter.prevent="importCurl(curlText)"
          @keydown.meta.enter.prevent="importCurl(curlText)"
        />
        <p v-if="curlError" role="alert">{{ curlError }}</p>
      </div>
      <template #footer>
        <button
          class="api-dialog-submit"
          type="button"
          :disabled="!curlText.trim()"
          @click="importCurl(curlText)"
        >
          导入到新标签
        </button>
      </template>
    </Modal>
    <Modal
      :open="!!saveDialog"
      :title="saveDialog?.copy ? '另存为副本' : editingSavedRequest ? '更新请求' : '保存请求'"
      :icon="Save"
      :show-close="!saving"
      :close-on-overlay="!saving"
      @close="!saving && (saveDialog = null)"
    >
      <div v-if="saveDialog" class="api-dialog-fields">
        <label
          >请求名称<input
            v-model="saveDialog.name"
            :disabled="saving"
            required
            autocomplete="off"
            aria-label="请求名称"
            @keydown.enter.prevent="!$event.isComposing && persistCurrentRequest()"
        /></label>
        <label
          >请求集合<CustomSelect
            v-model="saveDialog.collectionId"
            :disabled="saving"
            :options="collectionOptions"
            aria-label="请求集合"
            block
        /></label>
        <p v-if="saveError" role="alert">{{ saveError }}</p>
      </div>
      <template #footer>
        <button
          class="api-dialog-submit"
          type="button"
          @click="persistCurrentRequest"
          :disabled="saving || !saveDialog?.name.trim()"
        >
          {{ saving ? '保存中' : '保存' }}
        </button>
      </template>
    </Modal>
    <Toast ref="toastRef" />
  </div>
</template>

<style src="./api-manager.css"></style>

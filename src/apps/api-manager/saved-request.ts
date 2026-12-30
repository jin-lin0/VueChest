import type { ParsedCurlRequest } from './curl-importer'
import type { ApiItem } from './defaults'
import { REQUEST_TIMEOUT_MS } from './request-executor'
import type { RequestHeader } from './request-utils'
import type { SavedRequest } from './types'
import { canSendBody } from './request-body'

interface SavedRequestFactoryOptions {
  createId?: () => string
  now?: () => string
}

const defaultFactoryOptions: Required<SavedRequestFactoryOptions> = {
  createId: () => crypto.randomUUID(),
  now: () => new Date().toISOString(),
}

function factoryOptions(options: SavedRequestFactoryOptions): Required<SavedRequestFactoryOptions> {
  return { ...defaultFactoryOptions, ...options }
}

export function createRequestHeader(
  name = '',
  value = '',
  createId: () => string = defaultFactoryOptions.createId,
): RequestHeader {
  return { id: createId(), name, value, enabled: true }
}

/** 只同步在集合中改过的字段，保留调试标签内尚未保存的规则。 */
export function syncDraftRules<T extends { id: string }>(draft: T[], previous: T[], current: T[]) {
  const before = new Map(previous.map((rule) => [rule.id, rule]))
  const after = new Set(current.map((rule) => rule.id))
  for (let index = draft.length - 1; index >= 0; index--) {
    const { id } = draft[index]
    if (before.has(id) && !after.has(id)) draft.splice(index, 1)
  }
  for (const rule of current) {
    const original = before.get(rule.id)
    if (!original) {
      draft.push({ ...rule })
      continue
    }
    const local = draft.find((item) => item.id === rule.id)
    if (!local) continue
    for (const key in rule) {
      if (rule[key] !== original[key]) local[key] = rule[key]
    }
  }
}

export function createSavedRequestFromApi(
  api: ApiItem,
  collectionId: string,
  name = api.name,
  options: SavedRequestFactoryOptions = {},
): SavedRequest {
  const factory = factoryOptions(options)
  return {
    id: factory.createId(),
    name,
    collectionId,
    apiId: api.id,
    paramValues: Object.fromEntries(api.params.map((param) => [param.name, param.defaultValue])),
    headers: [createRequestHeader('Accept', '*/*', factory.createId)],
    body: canSendBody(api.method) ? '{\n  \n}' : '',
    assertions: [
      { id: factory.createId(), type: 'status', expected: '200', enabled: true },
      { id: factory.createId(), type: 'time', expected: '2000', enabled: false },
    ],
    auth: { type: 'none' },
    extractions: [],
    retryCount: 0,
    timeoutMs: REQUEST_TIMEOUT_MS,
    createdAt: factory.now(),
  }
}

export function createSavedRequestFromCurl(
  api: ApiItem,
  collectionId: string,
  parsed: ParsedCurlRequest,
): SavedRequest {
  const saved = createSavedRequestFromApi(api, collectionId)
  saved.headers = parsed.headers.map((header) => createRequestHeader(header.name, header.value))
  saved.body = parsed.body
  saved.bodyMode = parsed.bodyMode
  saved.formFields = parsed.formFields
  if (parsed.basicAuth) saved.auth = { type: 'basic', ...parsed.basicAuth }
  return saved
}

export function cloneSavedRequestToCollection(
  saved: SavedRequest,
  collectionId: string,
  options: SavedRequestFactoryOptions = {},
): SavedRequest {
  const factory = factoryOptions(options)
  return {
    ...saved,
    id: factory.createId(),
    collectionId,
    paramValues: { ...saved.paramValues },
    formFields: saved.formFields?.map((field) => ({ ...field, id: factory.createId() })),
    headers: saved.headers.map((header) => ({ ...header, id: factory.createId() })),
    assertions: saved.assertions.map((rule) => ({ ...rule, id: factory.createId() })),
    extractions: (saved.extractions || []).map((rule) => ({
      ...rule,
      id: factory.createId(),
    })),
    auth: saved.auth ? { ...saved.auth } : { type: 'none' },
    createdAt: factory.now(),
  }
}

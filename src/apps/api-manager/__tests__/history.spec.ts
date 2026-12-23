import { describe, it, expect } from 'vitest'
import { historySnapshot } from '../history'
import type { SavedRequest } from '../types'
const request: SavedRequest = {
  id: '1',
  apiId: 1,
  collectionId: 'one',
  createdAt: 'now',
  name: 'Post',
  paramValues: { page: '7', api_key: 'hidden' },
  headers: [
    { id: 'a', name: 'Authorization', value: 'hidden', enabled: true },
    { id: 'b', name: 'Accept', value: 'application/json', enabled: true },
  ],
  auth: { type: 'bearer', token: 'hidden' },
  body: JSON.stringify({ nested: { password: 'hidden', name: 'ok' } }),
  assertions: [],
}
describe('请求快照', () => {
  it('还原参数和 JSON，去除认证和敏感值且不改动编辑器', () => {
    const { snapshot, omitted } = historySnapshot(request)
    expect(omitted).toBe(true)
    expect(JSON.stringify(snapshot)).not.toContain('hidden')
    expect(snapshot.paramValues.page).toBe('7')
    expect(snapshot.headers[1].value).toBe('application/json')
    expect(JSON.parse(snapshot.body).nested.name).toBe('ok')
    expect(request.headers[0].value).toBe('hidden')
  })
  it('不记录未解析正文或文件内容', () => {
    const { snapshot } = historySnapshot({
      ...request,
      body: 'raw text',
      formFields: [
        {
          id: 'file',
          name: 'file',
          type: 'file',
          enabled: true,
          value: 'raw text',
          filename: 'doc.txt',
        },
      ],
    })
    expect(snapshot.body).toBe('')
    expect(snapshot.formFields?.[0].filename).toBeUndefined()
    expect(snapshot.formFields?.[0].id).not.toBe('file')
  })
})

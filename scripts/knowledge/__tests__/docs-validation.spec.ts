import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const validator = fileURLToPath(new URL('../validate-docs.mjs', import.meta.url))

function checkSnapshot(markdown: string, interviewMarkdown = '# 内部') {
  return spawnSync(process.execPath, [validator, '-'], {
    input: JSON.stringify({
      collections: [
        { id: 'help', name: '帮助中心', visibility: 'public' },
        { id: 'kb', name: '知识库', visibility: 'admin' },
        { id: 's-123456789abcde', name: '团队手册', visibility: 'user' },
      ],
      folders: [
        {
          id: 'team-root',
          title: '默认目录',
          collection: 's-123456789abcde',
          parentId: null,
          sortOrder: 0,
        },
        { id: 'help-root', title: '帮助', collection: 'help', parentId: null, sortOrder: 0 },
        { id: 'kb-interview', title: '面试', collection: 'kb', parentId: null, sortOrder: 0 },
        {
          id: 'interview-qa',
          title: '问答',
          collection: 'kb',
          parentId: 'kb-interview',
          sortOrder: 0,
        },
      ],
      documents: [
        {
          id: 'team',
          folderId: 'team-root',
          title: '团队',
          markdown: '# 团队',
          sortOrder: 0,
          visibility: 'user',
        },
        { id: 'intro', folderId: 'help-root', title: '简介', markdown, sortOrder: 0 },
        {
          id: 'private',
          folderId: 'interview-qa',
          title: '内部',
          markdown: interviewMarkdown,
          sortOrder: 0,
        },
      ],
    }),
    encoding: 'utf8',
  })
}

describe('数据库文档快照校验', () => {
  it('从 JSON 校验新文档链接并保留代码示例里的文件路径', () => {
    const result = checkSnapshot('[内部](/docs?doc=private)\n\n```md\n[示例](./sample.md)\n```')
    expect(result.status, result.stderr).toBe(0)
  })

  it('自定义入口的文档链接根据稳定 ID 校验', () => {
    const result = checkSnapshot('[团队](/docs?doc=team#mdh-0) [知识库](/docs?tab=kb)')
    expect(result.status, result.stderr).toBe(0)
  })

  it.each([
    ['[混用入口](/docs?tab=kb&doc=private#mdh-0)', '单篇文档链接不能包含 tab'],
    ['[混用入口](/docs?doc=private&tab=help)', '单篇文档链接不能包含 tab'],
    ['[空标识](/docs?doc=)', '站内链接无效'],
    ['[缺失](/docs?doc=missing)', '站内链接无效'],
    ['[多个标识](/docs?doc=private&doc=team)', '站内链接无效'],
    ['[文件路径](./private.md)', '使用了文件路径链接'],
  ])('拒绝失效的数据库文档链接 %s', (markdown, message) => {
    const result = checkSnapshot(markdown)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(message)
  })

  it('检查从数据库导出的示例代码', () => {
    const result = checkSnapshot('# 帮助', '```js\nconst = 1\n```')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('代码语法校验失败')
  })
})

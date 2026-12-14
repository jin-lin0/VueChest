import { parse, type NewExpression } from 'acorn'
import variant from '@jitl/quickjs-singlefile-browser-release-sync'
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core'
import type { PracticeTest } from '@/types/interview'
import environment from './environment.js?raw'

export interface RunRequest {
  code: string
  tests: PracticeTest[]
}
export type RunResult =
  | { status: 'output'; output: string }
  | { status: 'passed' }
  | { status: 'failed'; test: PracticeTest; actual: string }
  | { status: 'error'; error: string }

function equal(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true
  if (
    !actual ||
    !expected ||
    typeof actual !== 'object' ||
    typeof expected !== 'object' ||
    Array.isArray(actual) !== Array.isArray(expected)
  )
    return false
  const a = actual as Record<string, unknown>
  const b = expected as Record<string, unknown>
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(b).every((k) => Object.prototype.hasOwnProperty.call(a, k) && equal(a[k], b[k]))
  )
}

function errorText(error: unknown) {
  const text = error instanceof Error ? error.message : String(error)
  return text === 'interrupted' ? '运行超时，请检查循环或递归' : text.slice(0, 2000)
}

// QuickJS 会把 new new A().method() 的最后一次调用归到内层。按语法树仅给构造目标加括号。
function groupConstructors(code: string) {
  if (!/\bnew\s+new\b/.test(code)) return code
  const edits: { offset: number; text: string }[] = []
  function visit(node: unknown) {
    if (!node || typeof node !== 'object') return
    if ('type' in node && node.type === 'NewExpression') {
      const { callee } = node as NewExpression
      if (callee.type === 'MemberExpression' && callee.object.type === 'NewExpression') {
        edits.push({ offset: callee.start, text: '(' }, { offset: callee.end, text: ')' })
      }
    }
    Object.values(node).forEach(visit)
  }
  visit(parse(code, { ecmaVersion: 'latest' }))
  for (const { offset, text } of edits.sort((a, b) => b.offset - a.offset)) {
    code = code.slice(0, offset) + text + code.slice(offset)
  }
  return code
}

function evaluate(engine: QuickJSWASMModule, code: string, test?: PracticeTest) {
  const vm = engine.newContext()
  const deadline = Date.now() + 800
  vm.runtime.setMemoryLimit(16 * 1024 * 1024)
  vm.runtime.setMaxStackSize(512 * 1024)
  vm.runtime.setInterruptHandler(() => Date.now() > deadline)
  function run(source: string) {
    const result = vm.unwrapResult(vm.evalCode(source, 'practice.js', { type: 'global' }))
    return result.consume((value) => vm.dump(value)) as unknown
  }
  try {
    run(environment + '\n;void 0')
    run(code + '\n;void 0')
    if (test) run(`__practice.check((${test.expression}\n))`)
    // 每个宏任务结束后排空微任务。虚拟时间直接推进到下一个定时器。
    for (let step = 0; ; step++) {
      if (step >= 1000 || Date.now() > deadline) throw new Error('运行超时，请检查循环或计时器')
      if (vm.runtime.hasPendingJob()) {
        vm.unwrapResult(vm.runtime.executePendingJobs(100))
        continue
      }
      if (test && run('__practice.done')) break
      if (!run('__practice.next()')) break
    }
    if (test && !run('__practice.done')) throw new Error('Promise 未完成')
    const failure = run('__practice.failure')
    if (typeof failure === 'string') throw new Error(failure)
    return {
      output: String(run('__practice.output.join("\\n")')),
      actual: run('__practice.actual'),
    }
  } finally {
    vm.dispose()
  }
}

export async function execute({ code, tests }: RunRequest): Promise<RunResult> {
  try {
    code = groupConstructors(code)
    const engine = await newQuickJSWASMModuleFromVariant(variant)
    if (!tests.length) return { status: 'output', output: evaluate(engine, code).output }
    for (const test of tests) {
      const { actual } = evaluate(engine, code, test)
      if (!equal(actual, JSON.parse(test.expected))) {
        return {
          status: 'failed',
          test,
          actual: (JSON.stringify(actual) ?? String(actual)).slice(0, 4000),
        }
      }
    }
    return { status: 'passed' }
  } catch (e) {
    return { status: 'error', error: errorText(e) }
  }
}

import type { Comparison, compareText } from './compare'
import type { inspectRegex, RegexOptions } from './regex'

interface Jobs {
  diff: { input: Comparison; output: ReturnType<typeof compareText> }
  regex: { input: { text: string; options: RegexOptions }; output: ReturnType<typeof inspectRegex> }
  matches: { input: { text: string; options: RegexOptions }; output: string }
  'regex-replace': Jobs['matches']
}
export type Job = keyof Jobs
export type JobInput<K extends Job> = Jobs[K]['input']
export type JobOutput<K extends Job> = Jobs[K]['output']
export type Request = { [K in Job]: { job: K; input: JobInput<K> } }[Job]

// 每次计算独占一个线程，输入变化和超时均能终止正在运行的正则。
export async function analyze<K extends Job>(
  job: K,
  input: JobInput<K>,
  signal?: AbortSignal,
): Promise<JobOutput<K>> {
  signal?.throwIfAborted()
  const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
  const timeout = AbortSignal.timeout(3000)
  const stop = AbortSignal.any(signal ? [signal, timeout] : [timeout])
  try {
    return await new Promise<JobOutput<K>>((resolve, reject) => {
      stop.addEventListener(
        'abort',
        () =>
          reject(
            signal?.aborted
              ? signal.reason
              : Error(job === 'diff' ? '对比超时，请缩短文本' : '匹配超时，请简化正则表达式'),
          ),
        { once: true },
      )
      worker.onmessage = ({ data }) =>
        data.error ? reject(Error(data.error)) : resolve(data.result)
      worker.onerror = (event) => reject(Error(event.message || '计算失败'))
      worker.postMessage({ job, input })
    })
  } finally {
    worker.terminate()
  }
}

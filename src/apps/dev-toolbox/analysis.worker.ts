import type { Request } from './analysis'
import { compareText } from './compare'
import { inspectRegex, matchList, extractGroup, replaceMatches } from './regex'

function compute({ job, input }: Request) {
  switch (job) {
    case 'diff':
      return compareText(input)
    case 'regex':
      return inspectRegex(input.text, input.options)
    case 'matches':
      return extractGroup(matchList(input.text, input.options), input.options.capture)
    case 'regex-replace':
      return replaceMatches(input.text, input.options)
  }
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    self.postMessage({ result: compute(data) })
  } catch (reason) {
    self.postMessage({ error: reason instanceof Error ? reason.message : '计算失败' })
  }
}

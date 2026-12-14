import { execute, type RunRequest } from './execute'

self.onmessage = async (event: MessageEvent<RunRequest>) => {
  self.postMessage(await execute(event.data))
}

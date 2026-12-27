import { onScopeDispose, ref, shallowRef } from 'vue'
import { useLatestRequest } from '@/composables/useLatestRequest'
import { createPulseTest } from '../core/pulse-test'
import { musicApi } from '@/lib/musicApi'
import { analyze, type AnalyzeResult } from '../core/analyze'

export interface RhythmSource {
  id: string
  title: string
  artist: string
}

interface Track {
  title: string
  analysis: AnalyzeResult
  buffer: AudioBuffer
}

export function useRhythmAudio() {
  const pending = useLatestRequest()
  const track = shallowRef<Track | null>(null)
  const cache = new Map<string, Track>()
  const stage = ref('')
  const error = ref('')
  const selectedSongId = ref<string | null>(null)
  let context: AudioContext | undefined

  function getContext() {
    return (context ??= new AudioContext())
  }

  async function load(
    key: string,
    title: string,
    read: (signal: AbortSignal) => Promise<ArrayBuffer> | AudioBuffer,
  ) {
    const request = pending.start()
    error.value = ''
    track.value = null
    try {
      const cached = cache.get(key)
      if (cached) {
        track.value = cached
        return
      }
      stage.value = '获取音频中…'
      const data = await read(request.signal)
      if (!request.isCurrent()) return
      stage.value = '解码中…'
      const buffer = data instanceof ArrayBuffer ? await getContext().decodeAudioData(data) : data
      if (!request.isCurrent()) return
      stage.value = '分析节奏中…'
      const analysis = await analyze(buffer, request.signal)
      if (!request.isCurrent()) return
      track.value = { title, buffer, analysis }
      cache.set(key, track.value)
      if (cache.size > 2) cache.delete(cache.keys().next().value!)
    } catch (e) {
      if (request.isCurrent()) error.value = e instanceof Error ? e.message : '音频加载失败'
    } finally {
      if (request.isCurrent()) stage.value = ''
      request.finish()
    }
  }

  function pickSong(song: RhythmSource) {
    selectedSongId.value = song.id
    return load(
      'netease:' + song.id,
      [song.title, song.artist].filter(Boolean).join(' - '),
      (signal) => musicApi.songAudio(song.id, signal),
    )
  }

  function pickFile(file: File) {
    selectedSongId.value = null
    return load(
      `local:${file.name}:${file.size}:${file.lastModified}`,
      '本地文件 ' + file.name,
      () => file.arrayBuffer(),
    )
  }

  function pickTest() {
    selectedSongId.value = null
    return load('pulse', '节奏试打', () => createPulseTest(getContext()))
  }

  onScopeDispose(() => {
    cache.clear()
    void context?.close().catch(() => {})
  })

  return { track, error, stage, selectedSongId, getContext, pickSong, pickFile, pickTest }
}

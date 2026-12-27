import { onScopeDispose, ref, shallowRef } from 'vue'
import { useLatestRequest } from '@/composables/useLatestRequest'
import { createPulseTest } from '../core/pulse-test'
import { musicApi } from '@/lib/musicApi'
import { analyze, type AnalyzeResult } from '../core/analyze'
import type { RhythmSource } from '../core/ranking'

interface Track {
  source?: RhythmSource
  title: string
  analysis: AnalyzeResult
  buffer: AudioBuffer
}

export function useRhythmAudio() {
  const pending = useLatestRequest()
  const track = shallowRef<Track | null>(null)
  const loadingTitle = ref('')
  const stage = ref('')
  const error = ref('')
  const selectedSongId = ref<string | null>(null)
  let context: AudioContext | undefined

  function getContext() {
    return (context ??= new AudioContext())
  }

  async function load(
    title: string,
    read: (signal: AbortSignal) => Promise<ArrayBuffer> | AudioBuffer,
    source?: RhythmSource,
  ) {
    const request = pending.start()
    error.value = ''
    track.value = null
    loadingTitle.value = title
    try {
      stage.value = '获取音频中…'
      const data = await read(request.signal)
      if (!request.isCurrent()) return
      stage.value = '解码中…'
      const buffer = data instanceof ArrayBuffer ? await getContext().decodeAudioData(data) : data
      if (!request.isCurrent()) return
      stage.value = '分析节奏中…'
      const analysis = await analyze(buffer, request.signal)
      if (!request.isCurrent()) return
      track.value = { title, buffer, analysis, source }
    } catch (e) {
      if (request.isCurrent()) error.value = e instanceof Error ? e.message : '音频加载失败'
    } finally {
      if (request.isCurrent()) stage.value = ''
      request.finish()
    }
  }

  function cancelLoad() {
    pending.cancel()
    stage.value = ''
    selectedSongId.value = null
  }

  function pickSong(song: RhythmSource) {
    selectedSongId.value = String(song.id)
    return load(
      [song.title, song.artist].filter(Boolean).join(' - '),
      (signal) => musicApi.songAudio(song.id, signal),
      { id: String(song.id), title: song.title, artist: song.artist },
    )
  }

  function pickFile(file: File) {
    selectedSongId.value = null
    return load('本地文件 ' + file.name, () => file.arrayBuffer())
  }

  function pickTest() {
    selectedSongId.value = null
    return load('节奏试打', () => createPulseTest(getContext()))
  }

  onScopeDispose(() => {
    void context?.close().catch(() => {})
  })

  return {
    track,
    error,
    stage,
    loadingTitle,
    selectedSongId,
    cancelLoad,
    getContext,
    pickSong,
    pickFile,
    pickTest,
  }
}

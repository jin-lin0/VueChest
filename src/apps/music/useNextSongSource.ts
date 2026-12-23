import { watch } from 'vue'
import { musicApi } from '@/lib/musicApi'
import type { useMusicStore } from '@/stores/music'

// 提前完成签名地址解析和 CDN 建连，不下载整首音频，也不启动第二个播放器。
export function useNextSongSource(music: ReturnType<typeof useMusicStore>) {
  let ready: { id: string; url: string; expires: number } | undefined

  watch(
    () => {
      const remaining = music.duration - music.currentTime
      if (!music.isPlaying || !music.duration || remaining > 15) return
      const id = music.nextSong?.id
      return id !== music.activeSong?.id ? id : undefined
    },
    async (id, _, onCleanup) => {
      if (!id) return
      const controller = new AbortController()
      const link = document.createElement('link')
      onCleanup(() => {
        controller.abort()
        link.remove()
        // 切歌时，播放监听器可能尚未接手已准备好的地址。
        if (music.activeSong?.id !== id) ready = undefined
      })
      try {
        const source = await musicApi.songSource(id, controller.signal)
        if (controller.signal.aborted) return
        ready = { id, url: source.href, expires: Date.now() + 30_000 }
        link.rel = 'preconnect'
        link.href = source.origin
        document.head.append(link)
      } catch {
        // 预取失败不影响当前播放，切歌照常走 stream。
      }
    },
  )

  return () => {
    const source = ready
    ready = undefined
    if (source && source.id === music.activeSong?.id && source.expires > Date.now())
      return source.url
  }
}

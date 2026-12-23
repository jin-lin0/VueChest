import { watch } from 'vue'
import type { useMusicStore } from '@/stores/music'

export function useMusicMediaSession(music: ReturnType<typeof useMusicStore>) {
  const session = navigator.mediaSession
  if (!session) return

  function setHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
    try {
      session.setActionHandler(action, handler)
    } catch {
      // 部分浏览器仅支持播放和暂停。
    }
  }

  watch(
    () => !!music.activeSong,
    (active, _, onCleanup) => {
      if (!active) return
      setHandler('play', () => {
        if (!music.isPlaying) music.togglePlay()
      })
      setHandler('pause', () => {
        music.isPlaying = false
      })
      setHandler('previoustrack', () => music.playPrev())
      setHandler('nexttrack', () => music.playNext())
      onCleanup(() => {
        setHandler('play', null)
        setHandler('pause', null)
        setHandler('previoustrack', null)
        setHandler('nexttrack', null)
        session.metadata = null
      })
    },
    { immediate: true },
  )

  if (typeof MediaMetadata === 'undefined') return
  watch(
    () => music.activeSong,
    (song) => {
      if (!song) return
      const metadata = new MediaMetadata({
        title: song.name,
        artist: song.artists,
        album: song.album,
      })
      if (song.coverUrl) {
        try {
          metadata.artwork = [{ src: song.coverUrl }]
        } catch {
          // 无效封面不影响系统控件显示曲名。
        }
      }
      session.metadata = metadata
    },
    { immediate: true },
  )
}

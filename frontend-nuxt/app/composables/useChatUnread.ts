import { useState, useNuxtApp } from '#imports'

let sharedAudioCtx: AudioContext | null = null
let audioUnlocked = false

function getUnlockedAudioContext(): AudioContext | null {
  if (!import.meta.client || typeof window === 'undefined') return null
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
  if (!AudioCtx) return null

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx()
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {})
  }
  return sharedAudioCtx
}

export const useChatUnread = () => {
  const nuxtApp = useNuxtApp()
  const totalUnread = useState<number>('chat_total_unread', () => 0)
  const soundEnabled = useState<boolean>('chat_sound_enabled', () => true)
  const desktopNotifyEnabled = useState<boolean>('chat_desktop_notify', () => true)

  const setTotalUnread = (count: number) => {
    totalUnread.value = Math.max(0, Number(count) || 0)
  }

  const setSoundEnabled = (enabled: boolean) => {
    soundEnabled.value = Boolean(enabled)
    if (!import.meta.client) return
    try {
      localStorage.setItem('edpsby_chat_sound', enabled ? '1' : '0')
    } catch {}
  }

  const loadSoundPref = () => {
    if (!import.meta.client) return
    try {
      const saved = localStorage.getItem('edpsby_chat_sound')
      if (saved === '0') soundEnabled.value = false
      else if (saved === '1') soundEnabled.value = true
    } catch {}
  }

  const unlockAudio = () => {
    const ctx = getUnlockedAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        audioUnlocked = true
      }).catch(() => {})
    } else {
      audioUnlocked = true
    }
  }

  const requestNotificationPermission = async () => {
    if (!import.meta.client || typeof Notification === 'undefined') return 'denied'
    if (Notification.permission === 'default') {
      try {
        return await Notification.requestPermission()
      } catch {
        return Notification.permission
      }
    }
    return Notification.permission
  }

  const showDesktopNotification = (title: string, body: string, onClick?: () => void) => {
    if (!import.meta.client || !desktopNotifyEnabled.value) return
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return

    try {
      const n = new Notification(title, {
        body,
        tag: 'edpsby-chat',
        renotify: true
      } as NotificationOptions)

      n.onclick = () => {
        window.focus()
        n.close()
        onClick?.()
      }
    } catch {}
  }

  const playNotificationSound = (force = false) => {
    if ((!force && !soundEnabled.value) || !import.meta.client) return
    try {
      const ctx = getUnlockedAudioContext()
      if (!ctx) return

      const triggerTone = () => {
        const now = ctx.currentTime
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()

        osc.type = 'sine'
        osc.frequency.setValueAtTime(880, now)
        osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.12)

        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.exponentialRampToValueAtTime(0.22, now + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35)

        osc.connect(gain)
        gain.connect(ctx.destination)

        osc.start(now)
        osc.stop(now + 0.36)
      }

      if (ctx.state === 'suspended') {
        ctx.resume().then(() => {
          audioUnlocked = true
          triggerTone()
        }).catch(() => {})
      } else {
        triggerTone()
      }
    } catch {}
  }

  const refreshUnread = async () => {
    try {
      const api = (nuxtApp as any)?.$api
      if (typeof api !== 'function') return
      const res: any = await api('/chat/rooms', { method: 'GET' })
      const rooms = res?.data || []
      totalUnread.value = rooms.reduce(
        (sum: number, room: any) => sum + (Number(room?.unread_count) || 0),
        0
      )
    } catch {}
  }

  const notifyIncomingMessage = (opts: {
    title: string
    body: string
    onClick?: () => void
    forceSound?: boolean
  }) => {
    if (!import.meta.client) return
    if (document.hidden || opts.forceSound) {
      playNotificationSound(opts.forceSound)
      showDesktopNotification(opts.title, opts.body, opts.onClick)
    }
  }

  return {
    totalUnread,
    soundEnabled,
    desktopNotifyEnabled,
    audioUnlocked,
    setTotalUnread,
    setSoundEnabled,
    loadSoundPref,
    unlockAudio,
    requestNotificationPermission,
    showDesktopNotification,
    playNotificationSound,
    notifyIncomingMessage,
    refreshUnread
  }
}
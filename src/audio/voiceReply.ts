/* 小伴语音回复播放：认领浏览器音频队列 → 拉取 WAV → 播放 → 上报结果 */

import {
  claimNextVoiceAudio, completeVoicePlayback, fetchVoiceAudio, stopVoiceTurn,
} from '../api/hapic'

export type VoiceReplyState = 'waiting' | 'playing' | 'done' | 'stopped' | 'failed'

const POLL_INTERVAL_MS = 600
const WAIT_TIMEOUT_MS = 25000

let currentAudio: HTMLAudioElement | null = null
let currentUrl: string | null = null
let currentTurnId: string | null = null
/** 已认领（claim）的播放条目；只有认领过才允许上报 complete，否则服务端 409 */
let claimedTurnId: string | null = null
let cancelled = false

function cleanup(): void {
  if (currentAudio) {
    currentAudio.onended = null
    currentAudio.onerror = null
    currentAudio.pause()
    currentAudio.src = ''
    currentAudio = null
  }
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl)
    currentUrl = null
  }
  currentTurnId = null
  claimedTurnId = null
}

/**
 * 轮询并播放一轮语音回复。
 * 语音未就绪期间处于 waiting；拿到音频后自动播放；
 * 播放完成上报 played。任何失败都会上报并回调 failed。
 */
export async function playVoiceReply(turnId: string, onState: (s: VoiceReplyState) => void): Promise<void> {
  cancelled = false
  currentTurnId = turnId
  onState('waiting')
  const deadline = Date.now() + WAIT_TIMEOUT_MS
  try {
    for (;;) {
      if (cancelled) return
      const next = await claimNextVoiceAudio()
      if (next) {
        currentTurnId = next.turnId
        claimedTurnId = next.turnId
        const blob = await fetchVoiceAudio(next.turnId)
        if (cancelled) { void completeVoicePlayback(next.turnId, 'stopped'); return }
        if (blob.size > 8 * 1024 * 1024) throw new Error('audio_too_large')
        currentUrl = URL.createObjectURL(blob)
        const audio = new Audio(currentUrl)
        currentAudio = audio
        audio.onended = () => {
          void completeVoicePlayback(next.turnId, 'played')
          cleanup()
          onState('done')
        }
        audio.onerror = () => {
          void completeVoicePlayback(next.turnId, 'failed')
          cleanup()
          onState('failed')
        }
        onState('playing')
        await audio.play().catch(() => {
          // 浏览器自动播放策略拦截：保持 playing 状态，由页面提示用户点播放键
        })
        return
      }
      if (Date.now() > deadline) throw new Error('voice_reply_timeout')
      await new Promise((r) => window.setTimeout(r, POLL_INTERVAL_MS))
    }
  } catch (e) {
    if (claimedTurnId) void completeVoicePlayback(claimedTurnId, 'failed')
    cleanup()
    if (!cancelled) onState('failed')
    throw e
  }
}

/** 打断当前语音回复（停止播放 + 通知服务端停止合成） */
export async function stopVoiceReply(): Promise<void> {
  cancelled = true
  const claimed = claimedTurnId
  if (currentAudio) {
    currentAudio.pause()
  }
  window.speechSynthesis?.cancel()
  if (claimed) void completeVoicePlayback(claimed, 'stopped')
  try { await stopVoiceTurn() } catch { /* 服务不可达时静默 */ }
  cleanup()
}

/** 云端 TTS 不可用时的本机朗读兜底（浏览器内置中文语音，慢速柔和） */
export function speakTextLocally(text: string): void {
  const synth = window.speechSynthesis
  if (!synth) return
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'zh-CN'
  u.rate = 0.95
  u.pitch = 1
  synth.speak(u)
}

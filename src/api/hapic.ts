import type { ChatMessage } from './types'

/* ------------------------------------------------------------
 * HAPIC 语音服务适配层。
 *
 * 对接语音组同学的本地服务（ShenSetius/HAPIC，默认 127.0.0.1:4173，
 * 对方仓库执行 `npm run voice:local` 启动，详见其 docs/operations/LOCAL_VOICE.md）。
 *
 * 链路：前端 fetch('/hapic/*') → vite 代理 → 127.0.0.1:4173/api/*
 * （代理负责改写 Host/Origin 以通过 HAPIC 的本地回环校验）。
 *
 * 服务不在线时各方法抛错，由 api/chat.ts 回退到 Mock，不影响演示。
 * ------------------------------------------------------------ */

const BASE = '/hapic'
const TIMEOUT_MS = 2500
const TURN_TIMEOUT_MS = 30000

let sessionToken: string | null = null
let onlineCache: { at: number; value: boolean } = { at: 0, value: false }

async function hapicFetch<T>(path: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await ensureSession()
    const ctrl = new AbortController()
    const t = window.setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const res = await fetch(`${BASE}${path}`, {
        ...init,
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-hapic-session': token,
          'x-hapic-browser-client': browserClientId(),
          ...(init.headers ?? {}),
        },
      })
      // 服务重启后旧令牌失效：丢弃缓存令牌重试一次
      if (res.status === 401 && attempt === 0) {
        sessionToken = null
        continue
      }
      if (!res.ok) throw new Error(`[hapic] ${res.status} ${path}`)
      return (await res.json()) as T
    } finally {
      window.clearTimeout(t)
    }
  }
  throw new Error(`[hapic] session retry exhausted ${path}`)
}

/** GET /api/session 取会话令牌（HAPIC 其余端点要求 x-hapic-session 头） */
async function ensureSession(): Promise<string> {
  if (sessionToken) return sessionToken
  const ctrl = new AbortController()
  const t = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${BASE}/session`, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`[hapic] ${res.status} /session`)
    const data = (await res.json()) as { token: string }
    sessionToken = data.token
    return sessionToken
  } finally {
    window.clearTimeout(t)
  }
}

/** 探测语音服务是否在线（结果缓存 5 秒，避免反复探测） */
export async function isHapicOnline(): Promise<boolean> {
  if (Date.now() - onlineCache.at < 5000) return onlineCache.value
  let ok = false
  try {
    await hapicFetch('/status')
    ok = true
  } catch {
    ok = false
  }
  onlineCache = { at: Date.now(), value: ok }
  return ok
}

export interface HapicVoiceStatus {
  ttsEnabled: boolean
  voicePreferencesAvailable: boolean
  repeatAvailable?: boolean
  audioOutputTarget: string
}

/** GET /api/status：TTS / 语音能力状态（Qwen TTS 启用前 ttsEnabled=false） */
export function getVoiceStatus(): Promise<HapicVoiceStatus> {
  return hapicFetch('/status')
}

/* ---------- 语音回合（转写文本进，TTS 语音出） ---------- */

const CLIENT_KEY = 'hapic.browserClientId'

/** 浏览器客户端标识（HAPIC 浏览器音频输出协议要求 20–64 位），本地持久化 */
export function browserClientId(): string {
  let id = localStorage.getItem(CLIENT_KEY)
  if (!id || !/^[A-Za-z0-9_-]{20,64}$/.test(id)) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 32)
    localStorage.setItem(CLIENT_KEY, id)
  }
  return id
}

export interface HapicVoiceTurnAck {
  conversationId: string
  turnId: string
}

/**
 * POST /api/voice：语音回合。提交浏览器识别出的最终转写，
 * Agent 生成回复并由 Qwen TTS 合成语音，进入浏览器播放队列。
 * 返回 202 回执（含 turnId），语音经 browser-output 端点轮询获取。
 */
export function sendVoiceTurn(text: string): Promise<HapicVoiceTurnAck> {
  return hapicFetch<HapicVoiceTurnAck>('/voice', {
    method: 'POST',
    body: JSON.stringify({ text, locale: 'zh-CN', final: true }),
    headers: { 'x-hapic-browser-client': browserClientId() },
  }, TURN_TIMEOUT_MS)
}

export interface HapicVoicePlaybackItem {
  turnId: string
  [key: string]: unknown
}

/** GET /api/voice/browser-output/next：认领下一段待播语音（无则 null） */
export async function claimNextVoiceAudio(): Promise<HapicVoicePlaybackItem | null> {
  const r = await hapicFetch<{ playback: HapicVoicePlaybackItem | null }>('/voice/browser-output/next', {
    headers: { 'x-hapic-browser-client': browserClientId() },
  })
  return r.playback ?? null
}

/** GET /api/voice/browser-output/{turnId}/audio：取 WAV 音频字节 */
export async function fetchVoiceAudio(turnId: string): Promise<Blob> {
  const token = await ensureSession()
  const res = await fetch(`${BASE}/voice/browser-output/${encodeURIComponent(turnId)}/audio`, {
    headers: { 'x-hapic-session': token, 'x-hapic-browser-client': browserClientId() },
  })
  if (!res.ok) throw new Error(`[hapic] ${res.status} audio ${turnId}`)
  return res.blob()
}

/** POST …/complete：上报播放结果（played / stopped / failed），释放队列 */
export function completeVoicePlayback(turnId: string, state: 'played' | 'stopped' | 'failed'): Promise<unknown> {
  return hapicFetch(`/voice/browser-output/${encodeURIComponent(turnId)}/complete`, {
    method: 'POST',
    body: JSON.stringify({ state }),
    headers: { 'x-hapic-browser-client': browserClientId() },
  })
}

/** POST /api/voice/stop：打断当前语音回复 */
export function stopVoiceTurn(): Promise<unknown> {
  return hapicFetch('/voice/stop', {
    method: 'POST',
    body: JSON.stringify({}),
    headers: { 'x-hapic-browser-client': browserClientId() },
  })
}

/**
 * POST /api/text：一轮文字对话。
 * HAPIC 内部走 Letta Agent（当前模型 deepseek/deepseek-flash），同步返回小伴回复。
 */
export async function sendTextTurn(text: string): Promise<{ conversationId: string; assistantText: string }> {
  return hapicFetch<{ conversationId: string; assistantText: string }>('/text', {
    method: 'POST',
    body: JSON.stringify({ text }),
  }, TURN_TIMEOUT_MS)
}

interface HapicTimelineMessage {
  id: string
  role?: string
  text: string
  /** timeline 消息用 occurredAt（ISO 字符串）；旧格式为 createdAt */
  occurredAt?: string
  createdAt?: string | number
}

function toTimestamp(value: string | number | undefined): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') return Date.parse(value) || 0
  return 0
}

/**
 * GET /api/timeline?stream=conversation：完整对话时间线（含用户与小伴双方消息）。
 * HAPIC 的 /api/messages 只返回助手输出，双方对话要用 timeline 端点。
 */
export async function listMessages(): Promise<ChatMessage[]> {
  const r = await hapicFetch<{ messages: HapicTimelineMessage[] }>('/timeline?stream=conversation&limit=50')
  return r.messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      id: String(m.id),
      role: m.role as ChatMessage['role'],
      text: m.text,
      createdAt: toTimestamp(m.occurredAt ?? m.createdAt),
    }))
}

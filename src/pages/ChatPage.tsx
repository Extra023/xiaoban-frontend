import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getMessages, pushAssistantReply, sendMessage, sendTextTurnOnline } from '../api/chat'
import { getVoiceStatus, isHapicOnline, sendVoiceTurn } from '../api/hapic'
import { playVoiceReply, speakTextLocally, stopVoiceReply, type VoiceReplyState } from '../audio/voiceReply'
import { FALLBACK_REPLY, SAMPLE_REPLIES } from '../api/chat'
import { isSpeechInputSupported, startSpeechSession } from '../audio/speechInput'
import { recordChatSignal } from '../audio/recommender'
import type { ChatMessage } from '../api/types'
import { TopBar } from '../components/ui'
import { Icon } from '../components/Icon'

/** 02 统一聊天记录（递进页：从陪伴主页进入；HAPIC 在线时为真实对话 + 语音回复） */
export default function ChatPage() {
  const [searchParams] = useSearchParams()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [muted, setMuted] = useState(false)
  const [online, setOnline] = useState<boolean | null>(null)
  const [voiceReady, setVoiceReady] = useState(false)
  const [voiceReply, setVoiceReply] = useState<VoiceReplyState | null>(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceHint, setVoiceHint] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stopSpeechRef = useRef<(() => void) | null>(null)
  const hintTimerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    getMessages().then(setMessages)
    isHapicOnline().then(async (ok) => {
      setOnline(ok)
      if (ok) {
        try {
          const s = await getVoiceStatus()
          setVoiceReady(s.ttsEnabled && s.audioOutputTarget === 'browser')
        } catch { setVoiceReady(false) }
      }
    })
    return () => {
      stopSpeechRef.current?.()
      window.clearTimeout(hintTimerRef.current)
      void stopVoiceReply()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 从主页唤醒词进入（?listen=1）时自动开始聆听
  useEffect(() => {
    if (searchParams.get('listen') === '1') {
      const t = window.setTimeout(() => toggleListen(), 400)
      return () => window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  function showVoiceHint(text: string, ms = 4000) {
    setVoiceHint(text)
    window.clearTimeout(hintTimerRef.current)
    hintTimerRef.current = window.setTimeout(() => setVoiceHint(null), ms)
  }

  function toggleListen() {
    if (listening) {
      stopSpeechRef.current?.()
      stopSpeechRef.current = null
      setListening(false)
      return
    }
    if (!isSpeechInputSupported()) {
      showVoiceHint('当前浏览器不支持语音输入，请打字')
      return
    }
    setListening(true)
    showVoiceHint('正在聆听，请说话…', 60000)
    stopSpeechRef.current = startSpeechSession({
      onInterim: (text) => setInput(text),
      onFinal: (text) => {
        setInput(text)
        void send(text)
      },
      onError: (message) => showVoiceHint(message),
      onEnd: () => {
        setListening(false)
        stopSpeechRef.current = null
        setVoiceHint((h) => (h === '正在聆听，请说话…' ? null : h))
      },
    })
  }

  async function send(override?: string) {
    const text = (override ?? input).trim()
    if (!text || sending) return
    recordChatSignal(text)
    setSending(true)
    try {
      // 语音服务 + Qwen TTS 就绪：走语音回合（小伴语音回复，自动播放）
      if (online && voiceReady) {
        let ack: Awaited<ReturnType<typeof sendVoiceTurn>> | null = null
        try {
          ack = await sendVoiceTurn(text)
        } catch {
          ack = null // 语音回合没发出去 → 落入下方文字路径
        }
        if (ack) {
          setInput('')
          if (!muted) {
            try {
              await playVoiceReply(ack.turnId, (s) => {
                setVoiceReply(s === 'done' || s === 'failed' || s === 'stopped' ? null : s)
              })
              setMessages(await getMessages())
            } catch {
              // 云端 TTS 合成失败（如凭证失效）：回复文字已在时间线，用本机语音朗读兜底
              const msgs = await getMessages()
              setMessages(msgs)
              const lastAi = [...msgs].reverse().find((m) => m.role === 'assistant')
              if (lastAi) speakTextLocally(lastAi.text)
              showVoiceHint('云端语音合成暂不可用，已用本机语音朗读')
            }
          } else {
            // 静音时语音入队即视为已读，稍后刷新时间线取回文字回复
            window.setTimeout(() => { void getMessages().then(setMessages) }, 5000)
          }
          return
        }
      }
      let reply: string | null = null
      let failed = false
      try {
        reply = await sendTextTurnOnline(text)
      } catch {
        failed = true
      }
      if (reply != null) {
        // 真实服务：重新拉取会话历史（含双方消息）
        setMessages(await getMessages())
      } else if (!failed) {
        // 本地演示：用户消息 + 示例回复
        const userMsg = await sendMessage(text)
        const replyText = SAMPLE_REPLIES[text] ?? FALLBACK_REPLY
        const aiMsg = await pushAssistantReply(replyText)
        setMessages((prev) => [...prev, userMsg, aiMsg])
      } else {
        // 服务在线但本轮失败（如模型暂不可用）：提示重说
        const userMsg = await sendMessage(text)
        const aiMsg = await pushAssistantReply('小伴这会儿有点没听清，请再说一次。')
        setMessages((prev) => [...prev, userMsg, aiMsg])
      }
      setInput('')
    } finally {
      setSending(false)
    }
  }

  /** 打断小伴的语音回复 */
  function interruptVoice() {
    void stopVoiceReply()
    setVoiceReply(null)
  }

  const now = new Date()

  return (
    <div className="page">
      <TopBar
        title="与小伴的交流"
        backTo="/"
        right={(
          <button
            className="back-pill t-orange"
            style={muted ? { opacity: 0.55 } : undefined}
            onClick={() => setMuted((m) => !m)}
            aria-label="语音开关"
          >
            <Icon name="speaker" size={14} strokeWidth={2} /> 声音
          </button>
        )}
      />
      <div className="page-body">
        <div className="chathd-date">今天 · {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}</div>
        <div className="chat-scroll" ref={scrollRef}>
          {messages.map((m) => m.role === 'assistant' ? (
            <div key={m.id} className="bubble-ai">
              <span className="chat-ai-avatar" style={{ marginTop: 2 }}>
                <Icon name="family" size={16} strokeWidth={0} filled />
              </span>
              <span className="bubble-ai-body">
                {m.text}
                {m.tag && <span className="bubble-tag">{m.tag}</span>}
              </span>
            </div>
          ) : (
            <div key={m.id} className="bubble-user">{m.text}</div>
          ))}
        </div>
        <div className={`chat-link${online ? ' on' : ''}${voiceHint ? ' hint' : ''}`}>
          {voiceHint ?? (online == null ? '正在检测语音服务…' : online ? (voiceReady ? '语音服务已连接 · 小伴语音回复' : '语音服务已连接 · 小伴实时回复') : '语音服务未连接 · 本地演示模式')}
        </div>
        {voiceReply && (
          <div className="chat-link hint" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <span>{voiceReply === 'waiting' ? '小伴正在组织语音回复…' : '正在播放小伴的语音…'}</span>
            <button className="btn btn-ghost" style={{ height: 30, padding: '0 12px', fontSize: 13 }} onClick={interruptVoice}>停止</button>
          </div>
        )}
        <div className="chat-inputbar">
          <button
            className={`chat-mic${listening ? ' listening' : ''}`}
            onClick={toggleListen}
            aria-label={listening ? '停止语音输入' : '语音输入'}
            aria-pressed={listening}
          >
            <Icon name="mic" size={22} strokeWidth={2} />
          </button>
          <input
            className="chat-input"
            value={input}
            placeholder={listening ? '正在聆听，请说话…' : '打字或点麦克风和小伴说话…'}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void send() }}
          />
          <button className="btn btn-primary chat-send" disabled={sending || !input.trim()} onClick={() => void send()}>
            发送
          </button>
        </div>
      </div>
    </div>
  )
}

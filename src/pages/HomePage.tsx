import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getHomeState, setStandby } from '../api/home'
import { getLatestMessage } from '../api/chat'
import { getVoiceStatus, isHapicOnline } from '../api/hapic'
import { startWakeWord, wakeWordKeyword } from '../audio/wakeWord'
import { Icon } from '../components/Icon'
import type { ChatMessage, HomeState } from '../api/types'

type WakeState = 'off' | 'starting' | 'on' | 'unavailable'

/**
 * 01 陪伴主页（语音模块 · 新范式：唤醒词 + 常态待机监测）
 * 语音服务在线时自动开启「小暖」本机唤醒待机（音频不出本机）；
 * 命中唤醒词 → 进入聊天记录页并自动开始聆听。
 */
export default function HomePage() {
  const navigate = useNavigate()
  const [state, setState] = useState<HomeState | null>(null)
  const [latest, setLatest] = useState<ChatMessage | null>(null)
  const [wakeState, setWakeState] = useState<WakeState>('off')
  const stopWakeRef = useRef<null | (() => Promise<void>)>(null)

  useEffect(() => {
    getHomeState().then(setState)
    getLatestMessage().then(setLatest)
    void (async () => {
      if (!(await isHapicOnline())) { setWakeState('unavailable'); return }
      try {
        const s = await getVoiceStatus()
        if (!s.ttsEnabled) { setWakeState('unavailable'); return }
        await startWake()
      } catch {
        setWakeState('unavailable')
      }
    })()
    return () => {
      void stopWakeRef.current?.()
      stopWakeRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function startWake() {
    setWakeState('starting')
    try {
      stopWakeRef.current = await startWakeWord(() => {
        void stopWakeRef.current?.()
        stopWakeRef.current = null
        setWakeState('off')
        navigate('/chat?listen=1')
      })
      setWakeState('on')
      void setStandby(false)
    } catch {
      setWakeState('unavailable')
    }
  }

  /** 语音开关：开启/停止唤醒待机（服务不可用时保持原样，不影响其他功能） */
  function toggleVoice() {
    if (wakeState === 'on' || wakeState === 'starting') {
      void stopWakeRef.current?.()
      stopWakeRef.current = null
      setWakeState('off')
      void setStandby(true)
    } else if (wakeState === 'off') {
      void startWake()
    }
  }

  const weather = state?.weather ?? { text: '晴', temp: 26 }
  const pillText = wakeState === 'on'
    ? `“${wakeWordKeyword()}”唤醒待机中`
    : wakeState === 'starting'
      ? '正在开启唤醒监听…'
      : '安静待命'

  return (
    <div className="page">
      <div className="page-body home-page">
        <div className="home-top">
          <span className="home-weather">
            <Icon name="sun" size={15} />
            {weather.text} {weather.temp}°C
          </span>
          <button className="back-pill t-orange" onClick={() => navigate('/settings')}>设置</button>
        </div>

        <div className="home-main" style={{ gap: 14 }}>
          <div className="home-avatar" style={{ width: 72, height: 72 }}>
            <Icon name="family" size={32} strokeWidth={0} filled style={{ opacity: 0.9 }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="home-hello">{state?.greeting ?? '小伴在这里陪着您'}</div>
            <div className="home-sub">
              需要时，可以叫一声“{wakeWordKeyword()}”
            </div>
            <button className={`voice-pill${wakeState === 'on' ? ' on' : ''}`} onClick={toggleVoice} aria-pressed={wakeState === 'on'}>
              <Icon name={wakeState === 'on' ? 'pause' : 'moon'} size={15} strokeWidth={2.2} />
              {pillText}
            </button>
          </div>
          <div className="card home-recent">
            <div className="home-recent-label">最近的交流</div>
            <div className="home-recent-text">{state?.wakeWord ?? '小伴'}：{state?.recentNote ?? latest?.text ?? '下午散步回来，记得喝点水呀。'}</div>
          </div>
        </div>

        <button className="btn btn-primary btn-block btn-lg" onClick={() => navigate('/chat')}>
          <Icon name="history" size={22} strokeWidth={2} />
          查看聊天记录
        </button>
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button className="btn btn-orange-soft btn-block" onClick={() => navigate('/sleep/monitor')}>助眠</button>
          <button className="btn btn-orange-soft btn-block" onClick={() => navigate('/health')}>健康</button>
        </div>
      </div>
    </div>
  )
}

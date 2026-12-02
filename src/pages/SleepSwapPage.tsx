import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { TopBar } from '../components/ui'
import { Head, Block, Row } from '../components/blocks'
import {
  MOOD_OPTIONS, currentAffectState, currentMood, recommendSleepPlaylist,
  saveMood, type EveningMood, type Recommendation,
} from '../audio/recommender'

/** 10 换个内容（默认按聊天识别情绪自动推荐；手动选心情为备选入口） */
export default function SleepSwapPage() {
  const navigate = useNavigate()
  const [moodInfo, setMoodInfo] = useState(currentMood())
  const [showPicker, setShowPicker] = useState(false)
  const [playlist, setPlaylist] = useState<Recommendation[]>([])
  const mood = moodInfo.mood
  const moodLabel = MOOD_OPTIONS.find((o) => o.key === mood)?.label

  useEffect(() => {
    setPlaylist(recommendSleepPlaylist(currentAffectState()))
  }, [moodInfo])

  function pickMood(next: EveningMood) {
    saveMood(next)
    setMoodInfo(currentMood())
    setShowPicker(false)
  }

  return (
    <div className="page">
      <TopBar title="换个内容" backTo="/sleep/pick" tone="purple" />
      <div className="page-body scroll">
        <Block title="今晚智能推荐">
          <div className="blk-note">
            {mood
              ? (moodInfo.source === 'chat'
                ? `根据您和小伴最近的聊天，今晚心情：${moodLabel}`
                : `今晚心情：${moodLabel}（您手动选的）`)
              : '还没聊到心情，先按放松给您推荐'}
          </div>
          <div style={{ marginBottom: 8 }}>
            <button
              className="btn btn-ghost"
              style={{ height: 36, padding: '0 12px', fontSize: 14 }}
              onClick={() => setShowPicker((v) => !v)}
            >
              {showPicker ? '收起' : '想换个心情？点这里'}
            </button>
          </div>
          {showPicker && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
              {MOOD_OPTIONS.map((o) => (
                <button
                  key={o.key}
                  className={`btn ${mood === o.key ? 'btn-purple' : 'btn-purple-soft'}`}
                  style={{ height: 44, padding: '0 18px', borderRadius: 22 }}
                  onClick={() => pickMood(o.key)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
          <div className="blk-note">推荐：{playlist.length > 0 ? `${playlist[0].track.title}等 ${playlist.length} 首` : '正在为您挑选…'}</div>
          <div className="blk-note" style={{ marginTop: 2 }}>先同频陪伴，再慢慢降速</div>
          <div style={{ height: 6 }} />
          {playlist.map((r, i) => (
            <Row
              key={r.track.id}
              title={`${i + 1}. ${r.track.title}`}
              sub={r.reason}
              action="播放"
              tone="purple"
              onClick={() => navigate(`/sleep/playing?music=${r.track.id}`)}
            />
          ))}
          <div className="blk-note" style={{ marginTop: 6 }}>只是建议，不自动播放；您随时可以换</div>
        </Block>
        <Head>更多内容</Head>
        <Block>
          <Row title="听雨声" action="选择" tone="purple" />
          <Row title="跟着放松" sub="舒缓引导 · 向下还有更多内容" action="选择" tone="purple" />
          <Row title="聊一会儿" action="聊天" tone="purple" />
          <Row title="音乐与自然声" sub="音乐、森林、海浪等声音" action="选择" tone="purple" />
        </Block>
        <Head>自己搭配</Head>
        <Block>
          <Row title="自由组合" sub="音乐与背景声 · 可单独关闭背景" action="调整" tone="purple" />
        </Block>
      </div>
    </div>
  )
}

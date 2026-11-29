import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { TopBar } from '../components/ui'
import { Head, Block, Row } from '../components/blocks'
import {
  MOOD_OPTIONS, currentAffectState, loadMood, recommendSleepPlaylist,
  saveMood, type EveningMood, type Recommendation,
} from '../audio/recommender'

/** 10 换个内容（v4 长滚动：智能推荐音乐 + 内容入口 + 更多 + 自己搭配） */
export default function SleepSwapPage() {
  const navigate = useNavigate()
  const [mood, setMood] = useState<EveningMood | null>(loadMood())
  const [playlist, setPlaylist] = useState<Recommendation[]>([])

  useEffect(() => {
    setPlaylist(recommendSleepPlaylist(currentAffectState()))
  }, [mood])

  function pickMood(next: EveningMood) {
    setMood(next)
    saveMood(next)
  }

  return (
    <div className="page">
      <TopBar title="换个内容" backTo="/sleep/pick" tone="purple" />
      <div className="page-body scroll">
        <Block title="今晚智能推荐">
          <div className="blk-note">① 先选今晚情绪</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span aria-hidden style={{
              width: 32, height: 32, borderRadius: 16, flexShrink: 0,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--purple-l)', color: 'var(--purple-d)', fontWeight: 700, fontSize: 16,
            }}>②</span>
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
          <div style={{ height: 10 }} />
          {mood && (
            <>
              <div className="blk-note">③ 推荐：{playlist.length > 0 ? `${playlist[0].track.title}等 ${playlist.length} 首` : ''}</div>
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
            </>
          )}
          {mood && <div className="blk-note" style={{ marginTop: 6 }}>只是建议，不自动播放；您随时可以换</div>}
        </Block>
        <Head>更多内容</Head>
        <Block>
          <Row title="听睡前故事" action="选择" tone="purple" />
          <Row title="听雨声" action="选择" tone="purple" />
          <Row title="跟着放松" sub="舒缓引导 · 向下还有更多内容" action="选择" tone="purple" />
        </Block>
        <Head>更多内容</Head>
        <Block>
          <Row title="聊一会儿" action="聊天" tone="purple" />
          <Row title="音乐与自然声" sub="音乐、森林、海浪等声音" action="选择" tone="purple" />
          <Row title="固定故事" action="查看" tone="purple" />
          <Row title="为我新编故事" sub="AI生成 · 明确标注来源" action="选择" tone="purple" />
        </Block>
        <Block title="灯笼花园 · 8分钟">
          <div className="blk-note">为您新编的温柔故事 · 示例</div>
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <button className="btn btn-purple-soft btn-block" style={{ height: 48 }}>试听</button>
            <button className="btn btn-purple-soft btn-block" style={{ height: 48 }}>换一个</button>
          </div>
        </Block>
        <Head>自己搭配</Head>
        <Block>
          <Row title="自由组合" sub="引导、故事与背景 · 可单独关闭背景" action="调整" tone="purple" />
        </Block>
        <Block title="雨夜慢读 · AI推荐示例">
          <div className="blk-note">温和放松2分钟，再听灯笼花园8分钟；可配轻柔雨声。只是建议，不自动执行。</div>
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <button className="btn btn-purple btn-block" style={{ height: 48 }}>选这个内容</button>
            <button className="btn btn-purple-soft btn-block" style={{ height: 48 }}>换个推荐</button>
          </div>
        </Block>
      </div>
    </div>
  )
}

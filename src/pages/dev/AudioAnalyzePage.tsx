import { useEffect, useRef, useState } from 'react'
import { MUSIC_LIBRARY, type MusicTrack } from '../../audio/musicLibrary'
import { analyzeTrackWithLLM, fuseTrackAnalysis, type FusedTrackAnalysis } from '../../audio/llmAnalysis'

/* 开发工具：真实音频特征分析（一次性元数据提取）
 * 方法（与音乐情感计算文献一致的特征路线，Eerola & Vuoskoski 特征集）：
 * - BPM：谱通量 onset 强度包络的自相关（40–200 BPM 范围取峰）
 * - 调式（大小调倾向）：chroma 中大三度 vs 小三度能量比 → modeScore（正值偏大调）
 * - 唤醒度 arousal：onset 强度（能量/节奏活动）与谱质心（明亮度）加权
 * - 效价 valence：调式（大调偏正）为主， tempo 微调
 * 结果自动下载 analysis.json，供写入 musicLibrary.ts。 */

interface TrackFeatures {
  id: string
  durationSec: number
  bpm: number
  modeScore: number
  arousal: number
  valence: number
  meanRms: number
  centroidHz: number
  /** 情绪范围：窗口化唤醒度的 P90–P10（越窄越稳定，入睡引导偏好窄范围） */
  moodRange: number
  /** 起音攻击帧占比（打击感；钢琴类中等、持续垫底类极低） */
  percussiveRatio: number
  /** 乐器倾向启发：piano-like 钢琴类 / sustained-pad 持续垫底类 / mixed 混合 */
  instrumentHint: 'piano-like' | 'sustained-pad' | 'mixed'
}

const SR = 22050

function fft(re: Float32Array, im: Float32Array, n: number) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wr = Math.cos(ang), wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let cwr = 1, cwi = 0
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j], ui = im[i + j]
        const vr = re[i + j + len / 2] * cwr - im[i + j + len / 2] * cwi
        const vi = re[i + j + len / 2] * cwi + im[i + j + len / 2] * cwr
        re[i + j] = ur + vr; im[i + j] = ui + vi
        re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi
        const nwr = cwr * wr - cwi * wi
        cwi = cwr * wi + cwi * wr; cwr = nwr
      }
    }
  }
}

async function analyze(ctx: AudioContext, track: MusicTrack): Promise<TrackFeatures> {
  const buf = await (await fetch(track.src)).arrayBuffer()
  const audio = await ctx.decodeAudioData(buf)
  const n = audio.length
  const src = audio.getChannelData(0)
  // 降采样到 22050（mono）
  const ratio = Math.max(1, Math.round(audio.sampleRate / SR))
  const m = Math.floor(n / ratio)
  const mono = new Float32Array(m)
  for (let i = 0; i < m; i++) mono[i] = src[i * ratio]

  const WIN = 2048, HOP = 512
  const frames = Math.floor((m - WIN) / HOP)
  const flux: number[] = []
  const centroids: number[] = []
  const rmsVals: number[] = []
  const chroma = new Float64Array(12)
  let prevMag = new Float64Array(WIN / 2)

  for (let f = 0; f < frames; f++) {
    const re = new Float32Array(WIN), im = new Float32Array(WIN)
    const off = f * HOP
    for (let i = 0; i < WIN; i++) re[i] = mono[off + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)))
    fft(re, im, WIN)
    const mag = new Float64Array(WIN / 2)
    let sum = 0, cSum = 0, rSum = 0
    for (let k = 1; k < WIN / 2; k++) {
      mag[k] = Math.hypot(re[k], im[k])
      sum += mag[k]
      cSum += (k * SR / WIN) * mag[k]
    }
    for (let i = 0; i < WIN; i++) rSum += mono[off + i] * mono[off + i]
    flux.push(Math.max(0, mag.reduce((a, v, k) => a + Math.max(0, v - prevMag[k]), 0)))
    centroids.push(sum > 0 ? cSum / sum : 0)
    rmsVals.push(Math.sqrt(rSum / WIN))
    // chroma（幅度按音级累加）
    for (let k = 2; k < WIN / 2; k++) {
      const freq = (k * SR) / WIN
      if (freq < 55 || freq > 4000) continue
      const midi = Math.round(69 + 12 * Math.log2(freq / 440))
      chroma[((midi % 12) + 12) % 12] += mag[k]
    }
    prevMag = mag
  }

  // BPM：onset 包络自相关（40–200 BPM），带八度修正：
  // 古典钢琴曲的伴奏脉冲常使自相关抓到八分音符（2× 真实速度），
  // 若半速位置的相关强度足够（>40%），则取半速
  const mean = flux.reduce((a, b) => a + b, 0) / flux.length
  const env = flux.map((v) => v - mean)
  const ac = (lag: number): number => {
    let v = 0
    for (let i = 0; i + lag < env.length; i++) v += env[i] * env[i + lag]
    return v
  }
  const lagOf = (bpm: number) => Math.round((60 / bpm) * (SR / HOP))
  let bestBpm = 60, bestV = -1
  for (let bpm = 40; bpm <= 200; bpm++) {
    const lag = lagOf(bpm)
    if (lag >= env.length - 1) continue
    const v = ac(lag)
    if (v > bestV) { bestV = v; bestBpm = bpm }
  }
  while (bestBpm > 80 && ac(lagOf(bestBpm / 2)) > bestV * 0.4) bestBpm /= 2

  // 调式：音级 4（相对 C 的大三度）与音级 3（小三度）能量之比 → modeScore（正值偏大调）
  const maj = chroma[4] + 1e-9, min3 = chroma[3] + 1e-9
  const modeScore = (maj - min3) / (maj + min3)

  const meanRms = rmsVals.reduce((a, b) => a + b, 0) / rmsVals.length
  const meanCent = centroids.reduce((a, b) => a + b, 0) / centroids.length
  const onsetNorm = Math.min(1, mean / 2500)
  const brightNorm = Math.min(1, meanCent / 2500)
  const arousal = Math.round(Math.min(1, Math.max(0, 0.55 * onsetNorm + 0.45 * brightNorm)) * 100) / 100
  const tempoN = Math.min(1, bestBpm / 120)
  const valence = Math.round(Math.min(1, Math.max(0, 0.52 + 0.3 * modeScore + 0.18 * (tempoN - 0.5))) * 100) / 100

  // 情绪范围：约 10 秒窗口的 arousal 序列，取 P90–P10（对野值稳健）
  const framesPerWin = Math.max(1, Math.round((10 * SR) / HOP))
  const winArousal: number[] = []
  for (let s = 0; s + framesPerWin <= flux.length; s += framesPerWin) {
    let fSum = 0, cSum = 0
    for (let i = s; i < s + framesPerWin; i++) { fSum += flux[i]; cSum += centroids[i] }
    const wOn = Math.min(1, fSum / framesPerWin / 2500)
    const wBr = Math.min(1, cSum / framesPerWin / 2500)
    winArousal.push(0.55 * wOn + 0.45 * wBr)
  }
  winArousal.sort((a, b) => a - b)
  const p = (q: number) => winArousal[Math.min(winArousal.length - 1, Math.floor(q * winArousal.length))] ?? 0
  const moodRange = winArousal.length
    ? Math.round(Math.min(1, (p(0.9) - p(0.1)) * 2.5) * 100) / 100
    : 0

  // 乐器倾向：起音攻击帧占比（谱通量 > 均值 + 1.5×标准差）
  const fluxStd = Math.sqrt(flux.reduce((a, v) => a + (v - mean) * (v - mean), 0) / flux.length)
  const attackThresh = mean + 1.5 * fluxStd
  const percussiveRatio = Math.round((flux.filter((v) => v > attackThresh).length / flux.length) * 100) / 100
  const instrumentHint: TrackFeatures['instrumentHint'] =
    percussiveRatio < 0.06 ? 'sustained-pad'
      : percussiveRatio <= 0.35 && meanCent < 2000 ? 'piano-like'
        : 'mixed'

  return {
    id: track.id,
    durationSec: Math.round(audio.duration),
    bpm: bestBpm,
    modeScore: Math.round(modeScore * 100) / 100,
    arousal,
    valence,
    meanRms: Math.round(meanRms * 10000) / 10000,
    centroidHz: Math.round(meanCent),
    moodRange,
    percussiveRatio,
    instrumentHint,
  }
}

export default function AudioAnalyzePage() {
  const [log, setLog] = useState<string[]>([])
  const [result, setResult] = useState<TrackFeatures[] | null>(null)
  const [llmKey, setLlmKey] = useState(() => localStorage.getItem('dev.deepseekKey') ?? '')
  const [fused, setFused] = useState<FusedTrackAnalysis[] | null>(null)
  const [llmRunning, setLlmRunning] = useState(false)
  const runningRef = useRef(false)

  useEffect(() => {
    if (runningRef.current) return
    runningRef.current = true
    const ctx = new AudioContext()
    ;(async () => {
      const out: TrackFeatures[] = []
      for (const t of MUSIC_LIBRARY) {
        setLog((l) => [...l, `分析中：${t.title}…`])
        try {
          const f = await analyze(ctx, t)
          out.push(f)
          setLog((l) => [...l, `  ✓ ${f.durationSec}s BPM=${f.bpm} mode=${f.modeScore} V=${f.valence} A=${f.arousal} 情绪范围=${f.moodRange} 乐器=${f.instrumentHint}(${f.percussiveRatio})`])
        } catch (e) {
          setLog((l) => [...l, `  ✗ ${t.title}: ${e}`])
        }
      }
      setResult(out)
      const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'music-analysis.json'
      a.click()
    })()
    return () => { void ctx.close() }
  }, [])

  /** DSP 实测完成后，逐首调 DeepSeek 做语义分析并融合 */
  async function runLlmFusion() {
    if (!result || !llmKey.trim() || llmRunning) return
    localStorage.setItem('dev.deepseekKey', llmKey.trim())
    setLlmRunning(true)
    setFused(null)
    const out: FusedTrackAnalysis[] = []
    for (const t of MUSIC_LIBRARY) {
      const dsp = result.find((r) => r.id === t.id)
      if (!dsp) continue
      setLog((l) => [...l, `大模型分析：${t.title}…`])
      try {
        const llm = await analyzeTrackWithLLM(t, dsp, llmKey.trim())
        const f = fuseTrackAnalysis(t, dsp, llm)
        out.push(f)
        setLog((l) => [...l, `  ✓ V=${f.valence} A=${f.arousal} 熟悉=${f.familiarity} 助眠=${f.sleepFit} ${f.moodCharacter}`])
      } catch (e) {
        setLog((l) => [...l, `  ✗ ${t.title}: ${e}`])
      }
    }
    setFused(out)
    setLlmRunning(false)
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'music-analysis-fused.json'
    a.click()
  }

  return (
    <div className="page">
      <div className="page-body scroll">
        <div className="blk-title" style={{ padding: '20px 16px 0' }}>音频特征分析（开发工具）</div>
        <div style={{ padding: '12px 16px 0', display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            className="chat-input"
            style={{ flex: 1 }}
            type="password"
            placeholder="DeepSeek API Key（仅存本机 localStorage）"
            value={llmKey}
            onChange={(e) => setLlmKey(e.target.value)}
          />
          <button
            className="btn btn-purple"
            style={{ height: 40, padding: '0 16px' }}
            disabled={!result || !llmKey.trim() || llmRunning}
            onClick={() => void runLlmFusion()}
          >
            {llmRunning ? '分析中…' : '融合大模型分析'}
          </button>
        </div>
        <pre style={{ padding: 16, fontSize: 13, whiteSpace: 'pre-wrap' }}>{log.join('\n')}</pre>
        {result && (
          <pre style={{ padding: 16, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(result, null, 2)}</pre>
        )}
        {fused && (
          <>
            <div className="blk-title" style={{ padding: '12px 16px 0' }}>DSP + 大模型融合结果</div>
            <pre style={{ padding: 16, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(fused, null, 2)}</pre>
          </>
        )}
      </div>
    </div>
  )
}

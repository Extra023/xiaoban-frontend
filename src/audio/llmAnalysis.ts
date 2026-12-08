/* 大模型音乐语义分析（与 DSP 实测融合）
 *
 * 分工：
 * - DSP（/dev/audio-analyze 的 Web Audio 引擎）：声学信号实测——BPM、调式、
 *   效价/唤醒、情绪范围、乐器倾向。客观但不懂"这首曲子是什么"。
 * - LLM（DeepSeek）：音乐学语义——曲目背景、乐器构成、情绪性格、氛围标签、
 *   中国老年群体熟悉度、助眠适配度。懂语义但测不了信号。
 * 融合策略：效价/唤醒取 0.65·DSP + 0.35·LLM（声学为准、语义校正）；
 * 乐器/氛围/熟悉度以 LLM 为主（DSP 启发式仅互证）；情绪范围只信 DSP。
 */

import type { MusicTrack } from './musicLibrary'

export interface LlmTrackAnalysis {
  valence: number
  arousal: number
  /** 中国老年群体熟悉度 0–1 */
  familiarity: number
  instruments: string[]
  atmosphere: string[]
  /** 一句话情绪性格（中文，≤20 字） */
  moodCharacter: string
  /** 助眠适配度 0–1（LLM 综合评估） */
  sleepFit: number
}

export interface FusedTrackAnalysis {
  id: string
  valence: number
  arousal: number
  familiarity: number
  instruments: string[]
  atmosphere: string[]
  moodCharacter: string
  sleepFit: number
  moodRange: number
  bpm: number
}

const DSP_DTO = {
  model: 'deepseek-chat',
  temperature: 0.2,
  response_format: { type: 'json_object' as const },
}

function buildPrompt(track: MusicTrack, dsp: { bpm: number; modeScore: number; valence: number; arousal: number; moodRange: number; instrumentHint: string }): string {
  return `你是音乐情感计算专家，熟悉中国老年群体的音乐偏好。请分析这首助眠候选曲目。

曲目：${track.title} — ${track.artist}
声学实测（Web Audio DSP）：BPM=${dsp.bpm}，调式分=${dsp.modeScore}（正值偏大全），效价=${dsp.valence}，唤醒度=${dsp.arousal}，情绪范围=${dsp.moodRange}（0-1，越窄越平稳），乐器倾向=${dsp.instrumentHint}

只输出 JSON（不要输出其他内容）：
{
  "valence": 0到1的数,       // 音乐学角度的愉悦度（小调/沉重偏0，明朗偏1）
  "arousal": 0到1的数,       // 音乐学角度的唤醒度（平静偏0，激烈偏1）
  "familiarity": 0到1的数,   // 中国60-80岁老人对该曲的熟悉程度
  "instruments": ["乐器"],   // 实际乐器构成（中文，如 钢琴/弦乐/合成器垫底）
  "atmosphere": ["氛围"],    // 2-3个氛围标签（中文，如 静谧/温暖/安稳/梦幻/轻盈/深沉）
  "moodCharacter": "一句话情绪性格，20字以内",
  "sleepFit": 0到1的数       // 作为老年人睡前助眠音乐的适配度
}`
}

/** 调 DeepSeek 分析单首曲目（经 vite 代理 /llm → api.deepseek.com，避免浏览器跨域） */
export async function analyzeTrackWithLLM(
  track: MusicTrack,
  dsp: { bpm: number; modeScore: number; valence: number; arousal: number; moodRange: number; instrumentHint: string },
  apiKey: string,
): Promise<LlmTrackAnalysis> {
  const res = await fetch('/llm/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      ...DSP_DTO,
      messages: [{ role: 'user', content: buildPrompt(track, dsp) }],
    }),
  })
  if (!res.ok) throw new Error(`LLM ${res.status}`)
  const data = (await res.json()) as { choices: Array<{ message: { content: string } }> }
  const parsed = JSON.parse(data.choices[0].message.content) as Partial<LlmTrackAnalysis>
  const clamp01 = (v: unknown, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : dflt)
  return {
    valence: clamp01(parsed.valence, dsp.valence),
    arousal: clamp01(parsed.arousal, dsp.arousal),
    familiarity: clamp01(parsed.familiarity, track.familiarity),
    instruments: Array.isArray(parsed.instruments) && parsed.instruments.length ? parsed.instruments.map(String) : track.instruments,
    atmosphere: Array.isArray(parsed.atmosphere) && parsed.atmosphere.length ? parsed.atmosphere.map(String) : track.atmosphere,
    moodCharacter: typeof parsed.moodCharacter === 'string' ? parsed.moodCharacter.slice(0, 24) : '',
    sleepFit: clamp01(parsed.sleepFit, 0.5),
  }
}

/** DSP 实测 + LLM 语义 → 融合特征 */
export function fuseTrackAnalysis(
  track: MusicTrack,
  dsp: { bpm: number; valence: number; arousal: number; moodRange: number },
  llm: LlmTrackAnalysis,
): FusedTrackAnalysis {
  return {
    id: track.id,
    valence: Math.round((0.65 * dsp.valence + 0.35 * llm.valence) * 100) / 100,
    arousal: Math.round((0.65 * dsp.arousal + 0.35 * llm.arousal) * 100) / 100,
    familiarity: llm.familiarity,
    instruments: llm.instruments,
    atmosphere: llm.atmosphere,
    moodCharacter: llm.moodCharacter,
    sleepFit: llm.sleepFit,
    moodRange: dsp.moodRange,
    bpm: dsp.bpm,
  }
}

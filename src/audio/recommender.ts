/* ============================================================
 * 音乐推荐算法
 *
 * 设计要点：
 * 1. Thayer / Russell 二维情绪模型：情绪由效价 valence（愉悦—不悦）
 *    与唤醒度 arousal（激动—平静）刻画，音乐情感推荐的主流表示。
 * 2. ISO 原则（音乐治疗，Starcke et al. 2021, PMC8656869）：
 *    先播放与当前情绪"同频"的音乐建立接纳，再逐步引导向目标情绪
 *    转移——比直接播放目标状态音乐更顺滑、不引起抵触。
 * 3. 助眠音乐的理想情感空间：接近中性的效价 + 低唤醒
 *    （Emotion-Aware Music Recommendation 研究对助眠曲目的实验结论）。
 * 4. 老年听众所爱：正/中性效价 + 低唤醒，且熟悉度权重显著高于年轻组
 *    （"Tune Yourself In" 跨年龄研究；Bottiroli 2014 关于 tempo/mode
 *    对老年人认知与情绪的影响）。
 * 5. 入睡引导应选慢速（BPM 低）、无歌词的纯器乐，避免突强动态。
 * 6. 乐器与氛围：原声钢琴/弦乐等真实乐器的接受度高于合成垫底；
 *    情绪范围（窗口化唤醒度 P90–P10，实测）越窄的曲目情绪越稳定，
 *    更适合入睡引导；氛围标签与当晚情绪匹配（焦虑→安稳温暖等）。
 *
 * 输入信号：
 * - 今晚自报情绪（平静/有点烦/疲惫/高兴）——助眠入口手动选择（优先级最高）
 * - 语音聊天内容——老人对小伴说的话做关键词情绪识别（未手动选择时使用）
 * - 晨间反馈（睡得好/一般/没睡好）——健康模块已有数据
 * - 时段（22 点后加深低唤醒倾向）与近端多样性（防重复疲劳）
 *
 * 输出：3–5 首的入睡引导播放列表（首曲贴合当前情绪，随后渐进降唤醒）。
 * ============================================================ */

import { MUSIC_LIBRARY, type MusicTrack } from './musicLibrary'

/** 用户情绪状态（输入） */
export type EveningMood = 'calm' | 'anxious' | 'tired' | 'happy'
export type MorningFeeling = 'good' | 'ok' | 'bad'

export interface UserAffectState {
  /** 今晚自报情绪（助眠入口选择） */
  mood: EveningMood | null
  /** 最近一次晨间反馈 */
  morningFeeling: MorningFeeling | null
  /** 当前小时（0–23） */
  hour: number
  /** 近期已播放曲目 id（近端多样性约束） */
  recentTrackIds: string[]
}

/** 播放列表单项 */
export interface Recommendation {
  track: MusicTrack
  /** 推荐理由（适老化文案） */
  reason: string
}

/* ---------- 情绪 → valence/arousal 映射 ---------- */

/** 自报情绪在 VA 空间中的位置（先验估计） */
const MOOD_VA: Record<EveningMood, { v: number; a: number; label: string }> = {
  calm:   { v: 0.6,  a: 0.3,  label: '平静' },
  anxious:{ v: 0.35, a: 0.75, label: '有点烦' },
  tired:  { v: 0.45, a: 0.35, label: '疲惫' },
  happy:  { v: 0.75, a: 0.6,  label: '高兴' },
}

/* ---------- 目标状态 ---------- */

/** 助眠目标区：中性效价 ±，低唤醒（文献 3） */
const TARGET_VALENCE = 0.55
const TARGET_AROUSAL_MAX = 0.25

/* ---------- 权重 ---------- */

const W_VALENCE = 0.20    // 效价贴合
const W_AROUSAL = 0.30    // 唤醒度引导（助眠的核心杠杆，权重最高）
const W_FAMILIAR = 0.20   // 熟悉度（老年群体显著偏好熟悉曲目）
const W_DIVERSITY = 0.06  // 近端多样性
const W_TEMPO = 0.04      // 慢速倾向
const W_INSTRUMENT = 0.06 // 乐器贴合（原声钢琴/弦乐优先，合成垫底靠后）
const W_MOODRANGE = 0.06  // 情绪范围（窄范围=情绪稳定，入睡引导偏好）
const W_ATMOSPHERE = 0.03 // 氛围匹配（情绪 → 氛围标签）
const W_SLEEPFIT = 0.05   // 助眠适配度（DeepSeek 大模型对曲目性格 × 睡前场景的综合评估）

/** 熟悉度权重随自报情绪微调：焦虑时更依赖熟悉曲目获得安全感 */
function familiarWeight(mood: EveningMood | null): number {
  return mood === 'anxious' ? W_FAMILIAR * 1.4 : W_FAMILIAR
}

/* ---------- 乐器与氛围 ---------- */

/** 乐器贴合度：原声钢琴/弦乐最适合老年助眠；混合编制次之；纯合成垫底再次之 */
function instrumentFit(track: MusicTrack): number {
  const inst = track.instruments
  const acoustic = inst.some((i) => i === '钢琴' || i === '弦乐' || i === '吉他')
  const pad = inst.some((i) => i.includes('垫底') || i.includes('合成'))
  if (acoustic && !pad) return 1
  if (acoustic && pad) return 0.8
  return 0.6
}

/** 情绪 → 偏好氛围标签（焦虑要安稳温暖，疲惫要静谧，高兴可略明亮） */
const MOOD_ATMOSPHERE: Record<EveningMood, string[]> = {
  anxious: ['安稳', '温暖', '安宁'],
  tired: ['静谧', '安稳', '极静'],
  happy: ['轻盈', '明亮', '清澈'],
  calm: ['静谧', '宁静', '温柔'],
}

function atmosphereFit(track: MusicTrack, mood: EveningMood | null): number {
  if (!mood) return 0.5 // 无情绪输入时取中立
  const want = MOOD_ATMOSPHERE[mood]
  const hits = track.atmosphere.filter((a) => want.includes(a)).length
  return Math.min(1, hits / 1.5)
}

/* ---------- 评分函数 ---------- */

function scoreTrack(track: MusicTrack, targetArousal: number, state: UserAffectState): number {
  const valenceFit = 1 - Math.abs(track.valence - TARGET_VALENCE)
  const arousalFit = 1 - Math.abs(track.arousal - targetArousal)
  const familiar = track.familiarity
  const diversity = state.recentTrackIds.includes(track.id) ? 0 : 1
  const tempoFit = 1 - Math.min(1, track.bpm / 200) // 越慢越贴合入睡
  const moodRangeFit = 1 - track.moodRange // 情绪范围越窄越稳定
  return (
    W_VALENCE * valenceFit +
    W_AROUSAL * arousalFit +
    familiarWeight(state.mood) * familiar +
    W_DIVERSITY * diversity +
    W_TEMPO * tempoFit +
    W_INSTRUMENT * instrumentFit(track) +
    W_MOODRANGE * moodRangeFit +
    W_ATMOSPHERE * atmosphereFit(track, state.mood) +
    W_SLEEPFIT * track.sleepFit
  )
}

/* ---------- 主算法：ISO 渐进引导播放列表 ---------- */

/**
 * 生成入睡引导播放列表：
 * 第 1 首贴合当前情绪（ISO 原则的"同频"阶段），
 * 之后每首将目标唤醒度向低唤醒区推进一档，直至进入目标区间，
 * 每档内取评分最高且未选过的曲目。全程保持纯器乐硬约束。
 */
export function recommendSleepPlaylist(state: UserAffectState, length = 4): Recommendation[] {
  const moodVa = state.mood ? MOOD_VA[state.mood] : null

  // 起始唤醒度：自报情绪优先；缺省时按晨间反馈推断（没睡好→更疲惫更低唤醒）
  let startArousal = moodVa?.a ?? 0.45
  if (!moodVa && state.morningFeeling === 'bad') startArousal = 0.3
  if (!moodVa && state.morningFeeling === 'good') startArousal = 0.5

  // 时段修正：22 点后（临近入睡）起始唤醒度上限收紧
  if (state.hour >= 22) startArousal = Math.min(startArousal, 0.35)

  const picked: MusicTrack[] = []
  const pool = MUSIC_LIBRARY.filter((t) => t.instrumental)

  for (let i = 0; i < length; i++) {
    // ISO 推进：每档向目标区靠近 1/length 步长
    const step = (startArousal - TARGET_AROUSAL_MAX) / length
    const targetArousal = Math.max(TARGET_AROUSAL_MAX, startArousal - step * i)

    // 硬约束：不播放比"当前档"唤醒度更高的曲目（防止情绪突增）
    const candidates = pool.filter(
      (t) => !picked.includes(t) && t.arousal <= targetArousal + 0.15,
    )
    if (!candidates.length) break

    let best: MusicTrack | null = null
    if (i === 0 && startArousal > 0.5) {
      // ISO 同频阶段：情绪偏高时，首曲直接选"最接近当前唤醒度"的曲目建立接纳，
      // 不用综合分（避免熟悉度把曲目拉回低唤醒，违背同频原则）
      let bestD = Infinity
      for (const t of candidates) {
        const d = Math.abs(t.arousal - startArousal)
        if (d < bestD) { bestD = d; best = t }
      }
    } else {
      let bestScore = -Infinity
      for (const t of candidates) {
        const s = scoreTrack(t, targetArousal, state)
        if (s > bestScore) { bestScore = s; best = t }
      }
    }
    if (best) picked.push(best)
  }

  return picked.map((track, i) => ({
    track,
    reason: buildReason(track, i, state),
  }))
}

/* ---------- 推荐理由文案 ---------- */

function buildReason(track: MusicTrack, index: number, state: UserAffectState): string {
  const moodLabel = state.mood ? MOOD_VA[state.mood].label : null
  if (index === 0) {
    if (moodLabel === '有点烦') return '先陪您静静心，曲子很缓'
    if (moodLabel === '疲惫') return '这首轻，不吵人'
    if (moodLabel === '高兴') return '跟着您的好兴致，慢慢慢下来'
    return '从这首开始，慢慢放松'
  }
  if (track.moodCharacter) return track.moodCharacter
  if (track.familiarity >= 0.6) return '您可能听过这首老曲子'
  if (track.arousal <= 0.15) return '越来越轻，准备入睡'
  return '继续往下放松'
}

/* ---------- 情绪输入的小工具（页面用） ---------- */

export const MOOD_OPTIONS: Array<{ key: EveningMood; label: string }> = [
  { key: 'calm', label: '平静' },
  { key: 'anxious', label: '有点烦' },
  { key: 'tired', label: '疲惫' },
  { key: 'happy', label: '高兴' },
]

const MOOD_KEY = 'sleep.eveningMood'
const MORNING_KEY = 'sleep.morningFeeling'
const RECENT_KEY = 'sleep.recentTracks'

export function loadMood(): EveningMood | null {
  return loadMoodEntry()?.mood ?? null
}

/** 手动选择的时间戳（兼容旧版纯字符串存储） */
function loadMoodEntry(): { mood: EveningMood; at: number } | null {
  const raw = localStorage.getItem(MOOD_KEY)
  if (!raw) return null
  if (raw in MOOD_VA) return { mood: raw as EveningMood, at: 0 }
  try {
    const v = JSON.parse(raw)
    if (v && v.mood in MOOD_VA && typeof v.at === 'number') return { mood: v.mood, at: v.at }
  } catch { /* 忽略坏数据 */ }
  return null
}
export function saveMood(mood: EveningMood): void {
  localStorage.setItem(MOOD_KEY, JSON.stringify({ mood, at: Date.now() }))
}
export function loadMorningFeeling(): MorningFeeling | null {
  const v = localStorage.getItem(MORNING_KEY)
  return v === 'good' || v === 'ok' || v === 'bad' ? v : null
}
export function loadRecentTracks(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
export function recordPlayed(trackId: string): void {
  const list = [trackId, ...loadRecentTracks()].slice(0, 10)
  localStorage.setItem(RECENT_KEY, JSON.stringify(list))
}

/* ---------- 语音聊天 → 情绪识别 ---------- */

const CHAT_SIGNAL_KEY = 'sleep.chatSignals'

/** 负面口语短语 */
const NEG_PHRASES = ['睡不好', '没睡好', '睡不着', '不好受', '不舒服', '不好']

/** 适老口语情绪词表 */
const CHAT_MOOD_WORDS: Array<{ mood: EveningMood; words: string[] }> = [
  { mood: 'anxious', words: ['烦', '愁', '担心', '着急', '心慌', '焦虑', '生气', '害怕', '孤独', '寂寞', '想家', '上火', '烦躁'] },
  { mood: 'tired', words: ['累', '乏', '疲惫', '没精神', '没力气', '没劲', '困', '腰酸', '腿疼', '头晕', '难受', '失眠'] },
  { mood: 'happy', words: ['高兴', '开心', '挺好', '舒服', '踏实', '放心', '乐', '美', '爽', '不错'] },
  { mood: 'calm', words: ['平静', '安静', '平和', '还好', '一般', '没事', '稳定'] },
]

/** 从老人发送的一句话里识别情绪；识别不到返回 null */
export function inferMoodFromText(text: string): EveningMood | null {
  let t = text
  for (const p of NEG_PHRASES) {
    if (t.includes(p)) { t = t.split(p).join(''); return 'tired' }
  }
  let best: EveningMood | null = null
  let bestHits = 0
  for (const { mood, words } of CHAT_MOOD_WORDS) {
    const hits = words.filter((w) => t.includes(w)).length
    if (hits > bestHits) { bestHits = hits; best = mood }
  }
  return bestHits > 0 ? best : null
}

/** 聊天层每收到一条老人消息时调用（语音转写或打字均可） */
export function recordChatSignal(text: string): void {
  const mood = inferMoodFromText(text)
  if (!mood) return
  let list: Array<{ mood: EveningMood; at: number }> = []
  try {
    const v = JSON.parse(localStorage.getItem(CHAT_SIGNAL_KEY) ?? '[]')
    if (Array.isArray(v)) list = v
  } catch { /* 忽略坏数据 */ }
  list = [{ mood, at: Date.now() }, ...list].slice(0, 5)
  localStorage.setItem(CHAT_SIGNAL_KEY, JSON.stringify(list))
}

/** 最近一次 24 小时内的聊天情绪（含时间戳；无则 null） */
export function loadChatMoodEntry(): { mood: EveningMood; at: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(CHAT_SIGNAL_KEY) ?? '[]')
    if (Array.isArray(v) && v.length && Date.now() - v[0].at < 24 * 3600 * 1000) {
      return v[0].mood in MOOD_VA ? { mood: v[0].mood, at: v[0].at } : null
    }
  } catch { /* 忽略坏数据 */ }
  return null
}

/** 最近一次 24 小时内的聊天情绪（无则 null） */
export function loadChatMood(): EveningMood | null {
  return loadChatMoodEntry()?.mood ?? null
}

/** 当前生效情绪及其来源（manual=手动选择 / chat=聊天识别；取时间较新者） */
export function currentMood(): { mood: EveningMood | null; source: 'manual' | 'chat' | null } {
  const chip = loadMoodEntry()
  const chat = loadChatMoodEntry()
  if (chat && (!chip || chat.at > chip.at)) return { mood: chat.mood, source: 'chat' }
  if (chip) return { mood: chip.mood, source: 'manual' }
  return { mood: null, source: null }
}

/** 组装当前用户状态（页面调用入口） */
export function currentAffectState(): UserAffectState {
  return {
    mood: currentMood().mood,
    morningFeeling: loadMorningFeeling(),
    hour: new Date().getHours(),
    recentTrackIds: loadRecentTracks(),
  }
}

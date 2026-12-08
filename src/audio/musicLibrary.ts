/* 助眠音乐库：10 首开源授权曲目（CC-BY / 公有领域）
 *
 * 授权来源：
 * - Kevin MacLeod（incompetech.com）：CC BY 4.0，署名 "Kevin MacLeod (incompetech.com)"
 * - Wikimedia Commons：Chopin / Debussy 曲目为公有领域录音
 *
 * 每首标注情感特征（效价 valence / 唤醒度 arousal，取值 0–1）与 BPM。
 * 数值为真实音频分析结果（开发工具 /dev/audio-analyze，Web Audio 引擎）：
 * BPM = onset 强度包络自相关（含八度修正）；调式 = chroma 大小三度能量比；
 * arousal = 节奏活动 + 谱质心亮度；valence = 调式 + 速度微调。
 */

export interface MusicTrack {
  id: string
  title: string
  artist: string
  src: string
  license: string
  /** 效价（愉悦度）0–1，1 = 积极愉悦（实测） */
  valence: number
  /** 唤醒度（能量）0–1，1 = 高能量紧张（实测） */
  arousal: number
  /** 实测速度（BPM，onset 自相关） */
  bpm: number
  /** 熟悉度先验：中国老年群体对该曲目的熟悉程度 0–1（文献估计） */
  familiarity: number
  /** 纯器乐（无歌词；助眠场景建议仅使用纯器乐） */
  instrumental: boolean
  /** 乐器构成（人工标注，与分析引擎的 instrumentHint 互证） */
  instruments: string[]
  /** 氛围标签（情绪范围的氛围面向：静谧/温暖/安稳/梦幻…） */
  atmosphere: string[]
  /** 情绪范围 0–1：窗口化唤醒度 P90–P10（实测，越窄越稳定，入睡引导偏好窄范围） */
  moodRange: number
  tags: string[]
}

export const MUSIC_LIBRARY: MusicTrack[] = [
  {
    id: 'beethoven-moonlight-1',
    title: '贝多芬：月光奏鸣曲（第一乐章）',
    artist: 'L. v. Beethoven（Wikimedia Commons 录音）',
    src: '/audio/music/Beethoven - Moonlight Sonata.ogg',
    license: '公有领域',
    valence: 0.57, arousal: 0.2, bpm: 50,
    familiarity: 0.8, instrumental: true,
    instruments: ['钢琴'], atmosphere: ['静谧', '深沉'], moodRange: 0.05,
    tags: ['钢琴', '经典', '静谧'],
  },
  {
    id: 'chopin-nocturne-op9-2',
    title: '肖邦：夜曲 Op.9 No.2',
    artist: 'F. Chopin（Wikimedia Commons 录音）',
    src: '/audio/music/Chopin - Nocturne Op9 No2.mp3',
    license: '公有领域',
    valence: 0.66, arousal: 0.12, bpm: 64,
    familiarity: 0.85, instrumental: true,
    instruments: ['钢琴'], atmosphere: ['温柔', '怀旧'], moodRange: 0.23,
    tags: ['钢琴', '经典', '怀旧'],
  },
  {
    id: 'debussy-clair-de-lune',
    title: '德彪西：月光（Clair de lune）',
    artist: 'C. Debussy（Wikimedia Commons 录音）',
    src: '/audio/music/Debussy - Clair de Lune.ogg',
    license: '公有领域',
    valence: 0.65, arousal: 0.14, bpm: 60,
    familiarity: 0.6, instrumental: true,
    instruments: ['钢琴'], atmosphere: ['静谧', '朦胧'], moodRange: 0.14,
    tags: ['钢琴', '印象派', '静谧'],
  },
  {
    id: 'meditation-impromptu-01',
    title: 'Meditation Impromptu 01',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Meditation Impromptu 01.mp3',
    license: 'CC BY 4.0',
    valence: 0.7, arousal: 0.1, bpm: 61,
    familiarity: 0.3, instrumental: true,
    instruments: ['钢琴'], atmosphere: ['安宁', '冥想'], moodRange: 0.03,
    tags: ['冥想', '钢琴', '低唤醒'],
  },
  {
    id: 'almost-in-f',
    title: 'Almost in F',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Almost in F.mp3',
    license: 'CC BY 4.0',
    valence: 0.69, arousal: 0.09, bpm: 48,
    familiarity: 0.3, instrumental: true,
    instruments: ['钢琴', '氛围垫底'], atmosphere: ['温暖', '漂浮'], moodRange: 0.05,
    tags: ['氛围', '柔和'],
  },
  {
    id: 'at-rest',
    title: 'At Rest',
    artist: 'Kevin MacLeod',
    src: '/audio/music/At Rest.mp3',
    license: 'CC BY 4.0',
    valence: 0.58, arousal: 0.14, bpm: 50,
    familiarity: 0.3, instrumental: true,
    instruments: ['钢琴', '氛围垫底'], atmosphere: ['安稳', '低回'], moodRange: 0.21,
    tags: ['氛围', '低能量'],
  },
  {
    id: 'calmant',
    title: 'Calmant（宁静）',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Calmant.mp3',
    license: 'CC BY 4.0',
    valence: 0.65, arousal: 0.08, bpm: 53,
    familiarity: 0.3, instrumental: true,
    instruments: ['钢琴'], atmosphere: ['宁静', '清澈'], moodRange: 0.05,
    tags: ['钢琴', '宁静'],
  },
  {
    id: 'dreamy-flashback',
    title: 'Dreamy Flashback',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Dreamy Flashback.mp3',
    license: 'CC BY 4.0',
    valence: 0.71, arousal: 0.09, bpm: 98,
    familiarity: 0.3, instrumental: true,
    instruments: ['钢琴'], atmosphere: ['梦幻', '怀旧'], moodRange: 0.01,
    tags: ['怀旧', '轻缓'],
  },
  {
    id: 'frost-waltz',
    title: 'Frost Waltz（霜之圆舞）',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Frost Waltz.mp3',
    license: 'CC BY 4.0',
    valence: 0.55, arousal: 0.23, bpm: 42,
    familiarity: 0.3, instrumental: true,
    instruments: ['钢琴'], atmosphere: ['轻盈', '圆舞'], moodRange: 0.24,
    tags: ['圆舞曲', '曲库最高唤醒'],
  },
  {
    id: 'wisps-of-whorls',
    title: 'Wisps of Whorls',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Wisps of Whorls.mp3',
    license: 'CC BY 4.0',
    valence: 0.7, arousal: 0.03, bpm: 44,
    familiarity: 0.3, instrumental: true,
    instruments: ['合成器垫底'], atmosphere: ['缥缈', '极静'], moodRange: 0.02,
    tags: ['氛围', '曲库最低唤醒'],
  },
]

export function findTrack(id: string): MusicTrack | null {
  return MUSIC_LIBRARY.find((t) => t.id === id) ?? null
}

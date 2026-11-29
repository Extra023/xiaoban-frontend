/* 助眠音乐库：10 首开源授权曲目（CC-BY / 公有领域）
 *
 * 授权来源：
 * - Kevin MacLeod（incompetech.com）：CC BY 4.0，署名 "Kevin MacLeod (incompetech.com)"
 * - Wikimedia Commons：Chopin / Debussy 曲目为公有领域录音
 *
 * 每首标注情感特征（效价 valence / 唤醒度 arousal，取值 0–1），
 * 供 recommender.ts 的情绪感知推荐使用。特征值依据：
 * - Thayer / Russell 二维情绪模型（valence × arousal）
 * - 音乐情感计算文献中 tempo / mode 与 valence-arousal 的对应关系
 */

export interface MusicTrack {
  id: string
  title: string
  artist: string
  src: string
  license: string
  /** 效价（愉悦度）0–1，1 = 积极愉悦 */
  valence: number
  /** 唤醒度（能量）0–1，1 = 高能量紧张 */
  arousal: number
  /** 估计速度（BPM） */
  bpm: number
  /** 熟悉度先验：中国老年群体对该曲目的熟悉程度 0–1 */
  familiarity: number
  /** 纯器乐（无歌词；助眠场景建议仅使用纯器乐） */
  instrumental: boolean
  tags: string[]
}

export const MUSIC_LIBRARY: MusicTrack[] = [
  {
    id: 'gymnopedie-1',
    title: 'Gymnopedie No.1（萨蒂：裸体歌舞第一号）',
    artist: 'Kevin MacLeod（Satie 曲）',
    src: '/audio/music/Gymnopedie No 1.mp3',
    license: 'CC BY 4.0',
    valence: 0.55, arousal: 0.18, bpm: 72,
    familiarity: 0.7, instrumental: true,
    tags: ['钢琴', '经典', '舒缓'],
  },
  {
    id: 'chopin-nocturne-op9-2',
    title: '肖邦：夜曲 Op.9 No.2',
    artist: 'F. Chopin（Wikimedia Commons 录音）',
    src: '/audio/music/Chopin - Nocturne Op9 No2.mp3',
    license: '公有领域',
    valence: 0.6, arousal: 0.25, bpm: 62,
    familiarity: 0.85, instrumental: true,
    tags: ['钢琴', '经典', '怀旧'],
  },
  {
    id: 'debussy-clair-de-lune',
    title: '德彪西：月光（Clair de lune）',
    artist: 'C. Debussy（Wikimedia Commons 录音）',
    src: '/audio/music/Debussy - Clair de Lune.ogg',
    license: '公有领域',
    valence: 0.55, arousal: 0.22, bpm: 60,
    familiarity: 0.6, instrumental: true,
    tags: ['钢琴', '印象派', '静谧'],
  },
  {
    id: 'meditation-impromptu-01',
    title: 'Meditation Impromptu 01',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Meditation Impromptu 01.mp3',
    license: 'CC BY 4.0',
    valence: 0.5, arousal: 0.15, bpm: 50,
    familiarity: 0.3, instrumental: true,
    tags: ['冥想', '钢琴', '低唤醒'],
  },
  {
    id: 'almost-in-f',
    title: 'Almost in F',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Almost in F.mp3',
    license: 'CC BY 4.0',
    valence: 0.5, arousal: 0.2, bpm: 58,
    familiarity: 0.3, instrumental: true,
    tags: ['氛围', '柔和'],
  },
  {
    id: 'at-rest',
    title: 'At Rest',
    artist: 'Kevin MacLeod',
    src: '/audio/music/At Rest.mp3',
    license: 'CC BY 4.0',
    valence: 0.45, arousal: 0.12, bpm: 46,
    familiarity: 0.3, instrumental: true,
    tags: ['氛围', '极低唤醒'],
  },
  {
    id: 'calmant',
    title: 'Calmant（宁静）',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Calmant.mp3',
    license: 'CC BY 4.0',
    valence: 0.5, arousal: 0.15, bpm: 55,
    familiarity: 0.3, instrumental: true,
    tags: ['钢琴', '宁静'],
  },
  {
    id: 'dreamy-flashback',
    title: 'Dreamy Flashback',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Dreamy Flashback.mp3',
    license: 'CC BY 4.0',
    valence: 0.55, arousal: 0.2, bpm: 64,
    familiarity: 0.3, instrumental: true,
    tags: ['怀旧', '柔和'],
  },
  {
    id: 'frost-waltz',
    title: 'Frost Waltz（霜之圆舞）',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Frost Waltz.mp3',
    license: 'CC BY 4.0',
    valence: 0.5, arousal: 0.3, bpm: 90,
    familiarity: 0.3, instrumental: true,
    tags: ['圆舞曲', '轻缓'],
  },
  {
    id: 'wisps-of-whorls',
    title: 'Wisps of Whorls',
    artist: 'Kevin MacLeod',
    src: '/audio/music/Wisps of Whorls.mp3',
    license: 'CC BY 4.0',
    valence: 0.45, arousal: 0.25, bpm: 68,
    familiarity: 0.3, instrumental: true,
    tags: ['氛围', '缥缈'],
  },
]

export function findTrack(id: string): MusicTrack | null {
  return MUSIC_LIBRARY.find((t) => t.id === id) ?? null
}

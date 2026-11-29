/* 助眠音频引擎：真实氛围音（Mixkit 录音）+ 程序化生成音 + 音乐库曲目 */

let ambience: HTMLAudioElement | null = null
let volume = 0.3

export type AmbienceKind = 'rain' | 'forest' | 'white'

/** 场景清单：真实录音来自 Mixkit（Mixkit License，免费可商用、无需署名） */
export const AMBIENCE_SCENES: Record<AmbienceKind, { src: string; label: string }> = {
  rain: { src: '/audio/rain-loop.mp3', label: '自然雨声' },
  forest: { src: '/audio/forest-rain.mp3', label: '森林夜雨' },
  white: { src: '/audio/white.wav', label: '舒缓白噪音' },
}

export function getVolume(): number {
  return volume
}

export function setVolume(v: number): void {
  volume = Math.max(0, Math.min(1, v))
  if (ambience) ambience.volume = volume
}

export function pauseAmbience(): void {
  ambience?.pause()
}

export function resumeAmbience(): void {
  void ambience?.play().catch(() => undefined)
}

/** 循环播放氛围音 */
export function playAmbience(kind: AmbienceKind): void {
  stopAmbience()
  const el = new Audio(AMBIENCE_SCENES[kind].src)
  el.loop = true
  el.volume = volume
  void el.play().catch(() => undefined)
  ambience = el
}

export function stopAmbience(): void {
  if (ambience) {
    ambience.pause()
    ambience.src = ''
    ambience = null
  }
}

/** 播放音乐库单曲（循环） */
export function playTrack(src: string): void {
  stopAmbience()
  const el = new Audio(src)
  el.loop = true
  el.volume = volume
  void el.play().catch(() => undefined)
  ambience = el
}

export function isAmbienceOn(): boolean {
  return ambience != null
}

/** 停止全部播放 */
export function stopAll(): void {
  stopAmbience()
}

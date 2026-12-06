/* 「小暖」本机唤醒词（HAPIC KWS，sherpa-onnx 关键词识别）
 *
 * 模型与推理全部在本机浏览器内运行（Web Worker + ONNX），音频不上传。
 * 资源由 HAPIC 语音服务托管：/api/voice/kws/*（经 vite 代理直达，见 vite.config.ts）。
 * 首次加载需下载约 13MB 模型（force-cache，之后走浏览器缓存）。
 */

const KWS_CLIENT_URL = '/api/voice/kws/client.js'
const MAX_QUEUED_FRAMES = 4

interface WakeSpotter {
  processAudio(samples: Float32Array, sampleRate: number): Promise<Array<{ keyword?: string; startTime?: number }>>
  reset(): Promise<void>
  dispose(): Promise<void>
}

interface HapicWakeWordGlobal {
  keyword: string
  loadSpotter(): Promise<WakeSpotter>
  disposeSpotter(): Promise<void>
}

declare global {
  interface Window { HAPICWakeWord?: HapicWakeWordGlobal }
}

let scriptPromise: Promise<void> | null = null

/** 加载 KWS 客户端脚本（幂等） */
function loadKwsScript(): Promise<void> {
  if (window.HAPICWakeWord) return Promise.resolve()
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise<void>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = KWS_CLIENT_URL
    el.onload = () => (window.HAPICWakeWord ? resolve() : reject(new Error('wake_word_client_invalid')))
    el.onerror = () => reject(new Error('wake_word_client_unavailable'))
    document.head.appendChild(el)
  })
  scriptPromise.catch(() => { scriptPromise = null })
  return scriptPromise
}

export function wakeWordKeyword(): string {
  return window.HAPICWakeWord?.keyword ?? '小暖'
}

/**
 * 开启唤醒词监听：加载模型 → 打开麦克风 → 本机识别。
 * 命中唤醒词时回调 onWake。返回停止函数（释放麦克风与模型）。
 * 语音服务不在线或麦克风被拒时会抛错，调用方降级处理。
 */
export async function startWakeWord(onWake: () => void): Promise<() => Promise<void>> {
  await loadKwsScript()
  const api = window.HAPICWakeWord
  if (!api) throw new Error('wake_word_client_invalid')

  const spotter = await api.loadSpotter()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  })
  const ctx = new AudioContext()
  const source = ctx.createMediaStreamSource(stream)
  const processor = ctx.createScriptProcessor(4096, 1, 1)
  const silentGain = ctx.createGain()
  silentGain.gain.value = 0

  let listening = true
  let queuedFrames = 0
  let pending: Promise<void> = Promise.resolve()

  processor.onaudioprocess = (event) => {
    if (!listening) return
    if (queuedFrames >= MAX_QUEUED_FRAMES) return // 识别跟不上时丢帧，不阻塞音频线程
    const samples = event.inputBuffer.getChannelData(0).slice()
    const sampleRate = event.inputBuffer.sampleRate
    queuedFrames += 1
    pending = pending.then(async () => {
      if (!listening) return
      const hits = await spotter.processAudio(samples, sampleRate)
      if (listening && hits.length) onWake()
    }).catch(() => undefined)
      .finally(() => { queuedFrames = Math.max(0, queuedFrames - 1) })
  }

  source.connect(processor)
  processor.connect(silentGain)
  silentGain.connect(ctx.destination)
  await spotter.reset().catch(() => undefined)

  return async function stopWakeWord() {
    listening = false
    processor.onaudioprocess = null
    try { source.disconnect() } catch { /* 已断开 */ }
    try { processor.disconnect() } catch { /* 已断开 */ }
    try { silentGain.disconnect() } catch { /* 已断开 */ }
    for (const track of stream.getTracks()) track.stop()
    if (ctx.state !== 'closed') await ctx.close().catch(() => undefined)
    await api.disposeSpotter().catch(() => undefined)
  }
}

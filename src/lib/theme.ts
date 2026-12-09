/* ------------------------------------------------------------
 * 日间 / 夜间主题
 * - 默认 auto：跟随时间，晚 20:00 切夜间、早 06:00 恢复白天
 * - 可在「设置 → 显示主题」手动锁定白天或夜间
 * - 选择持久化在 localStorage；主题通过 <html data-theme> 驱动 CSS 变量
 * ---------------------------------------------------------- */
import { useEffect, useState } from 'react'

export type ThemeMode = 'auto' | 'day' | 'night'
export type ResolvedTheme = 'day' | 'night'

const KEY = 'xiaoban-theme-mode'
const CHANGE_EVENT = 'xb-theme-change'

export function getThemeMode(): ThemeMode {
  const v = localStorage.getItem(KEY)
  return v === 'day' || v === 'night' ? v : 'auto'
}

/** 夜间时段：20:00 – 次日 06:00 */
export function resolveTheme(mode: ThemeMode, date: Date = new Date()): ResolvedTheme {
  if (mode !== 'auto') return mode
  const h = date.getHours()
  return h >= 20 || h < 6 ? 'night' : 'day'
}

/** 把解析后的主题写到 <html data-theme>，返回当前生效主题 */
export function applyTheme(mode: ThemeMode = getThemeMode()): ResolvedTheme {
  const t = resolveTheme(mode)
  document.documentElement.dataset.theme = t
  return t
}

export function setThemeMode(mode: ThemeMode) {
  localStorage.setItem(KEY, mode)
  applyTheme(mode)
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/**
 * 主题 Hook：返回当前模式与生效主题；
 * auto 模式下每 30s 校对一次时间，到点自动切换；设置页手动切换即时生效。
 */
export function useTheme(): { mode: ThemeMode; theme: ResolvedTheme; setMode: (m: ThemeMode) => void } {
  const [mode, setModeState] = useState<ThemeMode>(getThemeMode)
  const [theme, setTheme] = useState<ResolvedTheme>(() => resolveTheme(getThemeMode()))

  useEffect(() => {
    const sync = () => {
      setModeState(getThemeMode())
      setTheme(applyTheme())
    }
    const timer = window.setInterval(sync, 30_000)
    window.addEventListener(CHANGE_EVENT, sync)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener(CHANGE_EVENT, sync)
    }
  }, [])

  return { mode, theme, setMode: setThemeMode }
}

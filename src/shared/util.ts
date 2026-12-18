export const MAX_KEYWORDS = 10
export const MAX_KEYWORD_LENGTH = 60
export const MAX_NICKNAME_LENGTH = 24

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** "docs, GitHub ,, docs" → ["docs", "github"] */
export function parseKeywords(input: string): string[] {
  const seen = new Set<string>()
  for (const raw of input.split(',')) {
    const word = raw.trim().toLowerCase().slice(0, MAX_KEYWORD_LENGTH)
    if (word) seen.add(word)
    if (seen.size >= MAX_KEYWORDS) break
  }
  return [...seen]
}

/** 754 → "12:34", 3754 → "1:02:34" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds))
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  const seconds = s % 60
  const mm = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes)
  const ss = String(seconds).padStart(2, '0')
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}

/** 3900 → "1h 05m", 300 → "5m", 20 → "0m" */
export function formatDuration(totalSeconds: number): string {
  const minutesTotal = Math.floor(Math.max(0, totalSeconds) / 60)
  const hours = Math.floor(minutesTotal / 60)
  const minutes = minutesTotal % 60
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`
}

export function isSameLocalDay(a: number, b: number): boolean {
  const da = new Date(a)
  const db = new Date(b)
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  )
}

/** (1, 'nugget') → "1 nugget", (3, 'app') → "3 apps". Regular English plurals only. */
export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

/**
 * 1234 → "1,234", 120000 → "120K". Grouped in full below 100,000 and compact from there, so
 * a big balance still fits the header at the smallest window. Show the exact figure in a
 * tooltip or screen-reader text wherever this is used.
 */
export function formatCount(n: number, locale?: string): string {
  const options: Intl.NumberFormatOptions =
    Math.abs(n) >= 100_000
      ? { notation: 'compact', maximumSignificantDigits: 3 }
      : { maximumFractionDigits: 0 }
  return new Intl.NumberFormat(locale, options).format(n)
}

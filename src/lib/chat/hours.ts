import { WEEKDAYS, type ChatbotSettings } from "../chatbot-settings"

/** Office hours in India time (Asia/Kolkata, UTC+5:30, no daylight saving). */
const IST_MS = 5.5 * 60 * 60 * 1000
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

/** Monday = 0 … Sunday = 6, and minutes since midnight, in India time. */
export function istParts(now: Date) {
  const d = new Date(now.getTime() + IST_MS)
  return { weekday: (d.getUTCDay() + 6) % 7, minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d.toISOString().slice(0, 10) }
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** "09:30" → "9:30 am" */
export function formatTime(hhmm: string) {
  const m = toMinutes(hhmm)
  const h = Math.floor(m / 60)
  const suffix = h >= 12 ? "pm" : "am"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m % 60).padStart(2, "0")} ${suffix}`
}

export function isOpenNow(hours: ChatbotSettings["office_hours"], now = new Date()): boolean {
  const { weekday, minutes } = istParts(now)
  const day = hours[WEEKDAYS[weekday]]
  return !day.closed && minutes >= toMinutes(day.open) && minutes < toMinutes(day.close)
}

/** "today at 9:30 am", "tomorrow at 9:30 am", "Monday at 9:30 am", or null if always closed. */
export function nextOpening(hours: ChatbotSettings["office_hours"], now = new Date()): string | null {
  const { weekday, minutes } = istParts(now)
  for (let offset = 0; offset < 8; offset++) {
    const wd = (weekday + offset) % 7
    const day = hours[WEEKDAYS[wd]]
    if (day.closed) continue
    if (offset === 0 && minutes >= toMinutes(day.open)) continue
    const when = offset === 0 ? "today" : offset === 1 ? "tomorrow" : DAY_NAMES[wd]
    return `${when} at ${formatTime(day.open)}`
  }
  return null
}

/** e.g. "Mon–Sat, 9:30 am – 6:30 pm" (simple summary for messages). */
export function hoursSummary(hours: ChatbotSettings["office_hours"]): string {
  const open = WEEKDAYS.map((d, i) => ({ i, ...hours[d] })).filter((d) => !d.closed)
  if (!open.length) return "Closed"
  const same = open.every((d) => d.open === open[0].open && d.close === open[0].close)
  const short = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  const contiguous = open.every((d, k) => k === 0 || d.i === open[k - 1].i + 1)
  const days = contiguous && open.length > 1 ? `${short[open[0].i]}–${short[open[open.length - 1].i]}` : open.map((d) => short[d.i]).join(", ")
  return same ? `${days}, ${formatTime(open[0].open)} – ${formatTime(open[0].close)}` : `${days} (hours vary)`
}

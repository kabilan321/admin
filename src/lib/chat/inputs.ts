import { cleanText, normalizeIndianPhone } from "../lead-utils"
import { istParts } from "./hours"
import type { Answer, ChatInput, ChatOption } from "./types"

export type Parsed = { ok: true; answer: Answer } | { ok: false; error: string }

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}₹ ]/gu, " ").replace(/\s+/g, " ").trim()

/** Finds an option by id, number ("2"), label, or keywords in free text. */
export function matchOption(options: ChatOption[], raw: string): ChatOption | null {
  const text = raw.trim()
  if (!text) return null
  const byId = options.find((o) => o.id === text)
  if (byId) return byId
  if (/^\d{1,2}$/.test(text)) {
    const i = Number(text) - 1
    if (options[i]) return options[i]
  }
  const n = norm(text)
  const byLabel = options.find((o) => norm(o.label) === n)
  if (byLabel) return byLabel
  const hits = options.filter((o) => (o.keywords ?? []).some((k) => n.includes(norm(k))) || (norm(o.label).length > 3 && n.includes(norm(o.label))))
  return hits.length === 1 ? hits[0] : null
}

/* -------------------------------- dates ------------------------------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/** "2026-12-21" → "Mon, 21 Dec" */
export function formatDay(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`)
  return `${WEEK[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

const addDays = (iso: string, n: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10)

/** Date input: tomorrow … +60 days, no Sundays, with the next 6 working days as quick picks. */
export function dateInput(now: Date, maxDays = 60): Extract<ChatInput, { type: "date" }> {
  const today = istParts(now).date
  const min = addDays(today, 1)
  const suggestions: ChatOption[] = []
  for (let i = 1; suggestions.length < 6 && i < 14; i++) {
    const d = addDays(today, i)
    if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) suggestions.push({ id: d, label: formatDay(d) })
  }
  return { type: "date", min, max: addDays(today, maxDays), disabled_weekdays: [0], suggestions }
}

/** Accepts 2026-12-21, 21/12/2026, 21-12-26, 21/12, "tomorrow". Returns YYYY-MM-DD or null. */
export function parseDate(raw: string, now: Date): string | null {
  const t = raw.trim().toLowerCase()
  const today = istParts(now).date
  if (t === "today") return today
  if (t === "tomorrow" || t === "tmrw") return addDays(today, 1)
  let y: number, m: number, d: number
  let match = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  else if ((match = t.match(/^(\d{1,2})[/\-. ](\d{1,2})(?:[/\-. ](\d{2,4}))?$/))) {
    d = Number(match[1])
    m = Number(match[2])
    y = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : Number(today.slice(0, 4))
    if (!match[3] && `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` < today) y += 1
  } else return null
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  const check = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== iso ? null : iso
}

/* ------------------------------- parsing ------------------------------ */

const YES = ["yes", "y", "agree", "i agree", "ok", "okay", "sure", "true", "haan", "ha"]

/** Validates one answer for an input. `raw` can be an array for multi-select. */
export function parseAnswer(input: ChatInput, raw: string | string[], now: Date): Parsed {
  const text = Array.isArray(raw) ? raw.join(",") : String(raw ?? "")
  const value = text.trim().slice(0, 2000)
  switch (input.type) {
    case "options":
    case "slot": {
      const options = input.options
      if (input.type === "options" && input.multi) {
        const parts = (Array.isArray(raw) ? raw : value.split(/\s*,\s*|\s+and\s+/i)).map((p) => p.trim()).filter(Boolean)
        const picked: ChatOption[] = []
        for (const p of parts) {
          const o = matchOption(options, p)
          if (!o) return { ok: false, error: "Please pick from the options shown." }
          if (!picked.includes(o)) picked.push(o)
        }
        if (!picked.length) return { ok: false, error: "Please pick at least one option." }
        return { ok: true, answer: { value: picked.map((o) => o.id).join(","), label: picked.map((o) => o.label).join(", ") } }
      }
      const o = matchOption(options, value)
      if (o) return { ok: true, answer: { value: o.id, label: o.label } }
      if (input.type === "options" && input.allow_text && value) {
        const clean = cleanText(value, 200) ?? ""
        return clean ? { ok: true, answer: { value: clean, label: clean } } : { ok: false, error: "Please type your answer." }
      }
      return { ok: false, error: "Sorry, I didn't get that. Please pick one of the options." }
    }
    case "text": {
      if (input.skip_label && (value === "__skip" || norm(value) === "skip")) return { ok: true, answer: { value: "", label: "Skipped" } }
      const clean = cleanText(value, input.max_length ?? 500) ?? ""
      const min = input.min_length ?? 1
      if (clean.length < min) return { ok: false, error: min > 2 ? `Please write a little more (at least ${min} characters).` : "Please type your answer." }
      return { ok: true, answer: { value: clean, label: clean } }
    }
    case "phone": {
      const phone = normalizeIndianPhone(value)
      return phone
        ? { ok: true, answer: { value: phone, label: `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` } }
        : { ok: false, error: "Please enter a valid 10-digit mobile number (starting with 6, 7, 8 or 9)." }
    }
    case "email": {
      if (input.optional && (!value || value === "__skip" || norm(value) === "skip")) return { ok: true, answer: { value: "", label: "Skipped" } }
      const email = value.toLowerCase()
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 200
        ? { ok: true, answer: { value: email, label: email } }
        : { ok: false, error: "Please enter a valid email address." }
    }
    case "pincode": {
      const pin = value.replace(/\s/g, "")
      return /^[1-9]\d{5}$/.test(pin) ? { ok: true, answer: { value: pin, label: pin } } : { ok: false, error: "Please enter a valid 6-digit pincode." }
    }
    case "number": {
      const n = Number(value.replace(/[₹,\s]/g, "").replace(/\/-$/, ""))
      if (!Number.isFinite(n) || value === "") return { ok: false, error: "Please enter a number." }
      if (n < input.min || n > input.max) return { ok: false, error: `Please enter a number between ${input.min.toLocaleString("en-IN")} and ${input.max.toLocaleString("en-IN")}.` }
      return { ok: true, answer: { value: String(Math.round(n)), label: `${input.prefix ?? ""}${Math.round(n).toLocaleString("en-IN")}` } }
    }
    case "date": {
      const iso = parseDate(value, now)
      if (!iso) return { ok: false, error: "Please pick a date (for example 21/12/2026)." }
      if (iso < input.min) return { ok: false, error: "Please pick a date from tomorrow onwards." }
      if (iso > input.max) return { ok: false, error: "Please pick a date within the next 2 months." }
      if (input.disabled_weekdays.includes(new Date(`${iso}T00:00:00Z`).getUTCDay())) return { ok: false, error: "We don't visit on Sundays. Please pick another day." }
      return { ok: true, answer: { value: iso, label: formatDay(iso) } }
    }
    case "consent":
      return YES.includes(norm(value)) || value === "__agree"
        ? { ok: true, answer: { value: "yes", label: "Agreed" } }
        : { ok: false, error: "We need your OK to contact you. Tap \"I agree\" to continue, or ask to talk to a person." }
    case "none":
      return { ok: false, error: "This chat is finished. Tap \"Start over\" to begin again." }
  }
}

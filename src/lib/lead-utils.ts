import { createHash, randomInt } from "crypto"
import { REFERENCE_PREFIX, type LeadDivision, type LeadType } from "./lead-constants"

/** Letters/digits without look-alikes (no 0/O, 1/I/L). */
export const REFERENCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
const REFERENCE_LENGTH = 6

/** e.g. "SQ-24F7K2" */
export function makeLeadReference(type: LeadType, random: (max: number) => number = randomInt): string {
  let code = ""
  for (let i = 0; i < REFERENCE_LENGTH; i++) code += REFERENCE_ALPHABET[random(REFERENCE_ALPHABET.length)]
  return `${REFERENCE_PREFIX[type]}-${code}`
}

const INDIAN_MOBILE = /^[6-9]\d{9}$/

/**
 * Indian mobile number → 10 digits, or null if it is not a valid mobile.
 * Accepts "+91 98765 43210", "09876543210", "919876543210", "98765-43210".
 */
export function normalizeIndianPhone(input: string | null | undefined): string | null {
  if (!input) return null
  let digits = String(input).replace(/\D/g, "")
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1)
  return INDIAN_MOBILE.test(digits) ? digits : null
}

/** "9876543210" → "98******10" (for logs). */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "-"
  return phone.length <= 4 ? "****" : `${phone.slice(0, 2)}${"*".repeat(phone.length - 4)}${phone.slice(-2)}`
}

/** "ravi@example.com" → "r***@example.com" (for logs). */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "-"
  const [user, domain] = email.split("@")
  return domain ? `${user.slice(0, 1)}***@${domain}` : "***"
}

/** sha256(IP + salt). Returns null when there is no IP. */
export function hashIp(ip: string | null | undefined, salt: string): string | null {
  if (!ip) return null
  return createHash("sha256").update(`${ip}|${salt}`).digest("hex")
}

/** Trim, remove HTML tags and control characters, cap the length. */
export function cleanText(value: unknown, max = 2000): string | null {
  if (value === null || value === undefined) return null
  const text = String(value)
    .replace(/<[^>]*>/g, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max)
  return text || null
}

export type LeadDetail = { label: string; value: string }
export type LeadDetails = Record<string, LeadDetail>

/**
 * Fields that can be merged when the same person sends the same kind of
 * enquiry again within 24 hours. New non-empty values win; empty values
 * never wipe out what we already have.
 */
export type MergeableLead = {
  name?: string | null
  email?: string | null
  city?: string | null
  state?: string | null
  pincode?: string | null
  address?: string | null
  message?: string | null
  product_id?: string | null
  product_handle?: string | null
  product_title?: string | null
  monthly_bill?: number | null
  estimated_kw?: number | null
  estimated_savings_year?: number | null
  preferred_date?: Date | null
  preferred_slot?: string | null
  division?: LeadDivision | null
  consent?: boolean
  details?: LeadDetails | null
}

const MERGE_KEYS = [
  "name",
  "email",
  "city",
  "state",
  "pincode",
  "address",
  "product_id",
  "product_handle",
  "product_title",
  "monthly_bill",
  "estimated_kw",
  "estimated_savings_year",
  "preferred_date",
  "preferred_slot",
  "division",
] as const satisfies readonly (keyof MergeableLead)[]

const isEmpty = (v: unknown) => v === null || v === undefined || v === ""

/** Returns only the fields that change on the existing lead. */
export function mergeLeadFields(existing: MergeableLead, incoming: MergeableLead): Partial<MergeableLead> {
  const update: Partial<MergeableLead> = {}
  for (const key of MERGE_KEYS) {
    const next = incoming[key]
    if (!isEmpty(next) && next !== existing[key]) (update as Record<string, unknown>)[key] = next
  }
  // Messages are kept, not replaced: a second message is appended.
  if (!isEmpty(incoming.message) && incoming.message !== existing.message) {
    update.message = existing.message ? `${existing.message}\n---\n${incoming.message}` : incoming.message
  }
  if (incoming.consent && !existing.consent) update.consent = true
  if (incoming.details && Object.keys(incoming.details).length) {
    update.details = { ...(existing.details ?? {}), ...incoming.details }
  }
  return update
}

/** Value of a details entry, lower-cased, or "" */
export const detailValue = (details: LeadDetails | null | undefined, key: string): string =>
  String(details?.[key]?.value ?? "").toLowerCase()

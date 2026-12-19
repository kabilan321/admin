import { z } from "@medusajs/framework/zod"
import {
  FORM_LEAD_TYPES,
  LEAD_DIVISIONS,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TEMPERATURES,
  LEAD_SORTS,
  LEAD_TYPES,
} from "./lead-constants"
import { cleanText, normalizeIndianPhone, type LeadDetails } from "./lead-utils"

/** Trimmed, HTML-free text; empty becomes null. */
const text = (max: number) =>
  z
    .union([z.string(), z.number()])
    .nullish()
    .transform((v) => cleanText(v, max))

const optionalEmail = z
  .string()
  .trim()
  .max(200)
  .nullish()
  .transform((v) => (v ? v.toLowerCase() : null))
  .refine((v) => v === null || z.string().email().safeParse(v).success, "Please enter a valid email address.")

const pincode = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v.replace(/\s/g, "") : null))
  .refine((v) => v === null || /^[1-9]\d{5}$/.test(v), "Please enter a valid 6-digit pincode.")

/** "2026-12-24" → Date at 00:00 UTC of that day. */
const isoDay = z
  .string()
  .trim()
  .nullish()
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Date must look like 2026-12-24.")
  .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), "That date does not exist.")

const money = z.coerce.number().min(0).max(10_000_000).nullish()

/** details: { key: { label, value } } or { key: value }. Max 60 entries. */
const details = z
  .record(
    z.string().max(60),
    z.union([
      z.object({ label: z.string().max(120), value: z.union([z.string(), z.number(), z.boolean()]).nullable() }),
      z.union([z.string(), z.number(), z.boolean()]).nullable(),
    ]),
  )
  .nullish()
  .refine((d) => !d || Object.keys(d).length <= 60, "Too many answers.")
  .transform((d): LeadDetails | null => {
    if (!d) return null
    const out: LeadDetails = {}
    for (const [rawKey, entry] of Object.entries(d)) {
      const key = rawKey.replace(/[^\w-]/g, "").slice(0, 60)
      if (!key) continue
      const isObj = entry !== null && typeof entry === "object"
      const raw = isObj ? (entry as { value: unknown }).value : entry
      const value = typeof raw === "boolean" ? (raw ? "Yes" : "No") : cleanText(raw, 1000)
      if (value === null) continue
      const label = isObj ? cleanText((entry as { label: string }).label, 120) : null
      out[key] = { label: label ?? key.replace(/[_-]/g, " "), value }
    }
    return Object.keys(out).length ? out : null
  })

export const trackingSchema = z
  .object({
    source_page: text(300),
    landing_page: text(300),
    referrer: text(300),
    utm_source: text(120),
    utm_medium: text(120),
    utm_campaign: text(120),
    utm_term: text(120),
    utm_content: text(120),
  })
  .partial()
  .nullish()

const contactFields = {
  name: text(120),
  phone: z.string().trim().max(20).nullish(),
  email: optionalEmail,
  city: text(80),
  state: text(80),
  pincode,
  address: text(500),
  message: text(3000),
  product_handle: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => (v && /^[a-z0-9-]+$/i.test(v) ? v : null)),
  monthly_bill: money,
  preferred_date: isoDay,
  preferred_slot: text(40),
}

/** POST /store/ecozynth/leads */
export const StoreLeadSchema = z
  .object({
    type: z.enum(FORM_LEAD_TYPES as [string, ...string[]]),
    division: z.enum(LEAD_DIVISIONS).nullish(),
    ...contactFields,
    consent: z.boolean().default(false),
    whatsapp_opt_in: z.boolean().default(false),
    details,
    tracking: trackingSchema,
    /** Honeypot: hidden field, must stay empty. */
    company_website: z.string().max(500).nullish(),
    /** When the form was shown and submitted (ms since epoch, browser clock). */
    started_at: z.coerce.number().int().positive(),
    submitted_at: z.coerce.number().int().positive().nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "newsletter") {
      if (!v.email) ctx.addIssue({ code: "custom", path: ["email"], message: "Please enter your email address." })
    } else if (!normalizeIndianPhone(v.phone)) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "Please enter a valid 10-digit Indian mobile number." })
    }
    if (!v.consent) ctx.addIssue({ code: "custom", path: ["consent"], message: "Please agree to be contacted." })
  })
export type StoreLeadBody = z.infer<typeof StoreLeadSchema>

/** POST /admin/ecozynth/leads (walk-in or phone call) */
export const AdminCreateLeadSchema = z
  .object({
    type: z.enum(LEAD_TYPES),
    division: z.enum(LEAD_DIVISIONS).nullish(),
    ...contactFields,
    consent: z.boolean().default(true),
    details,
  })
  .superRefine((v, ctx) => {
    if (!normalizeIndianPhone(v.phone) && !v.email) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter a valid mobile number or an email." })
    }
  })

const nullableDateTime = z
  .union([z.string().datetime({ offset: true }), z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === null ? null : new Date(v.length === 10 ? `${v}T00:00:00Z` : v)))

/** POST /admin/ecozynth/leads/:id */
export const AdminUpdateLeadSchema = z
  .object({
    status: z.enum(LEAD_STATUSES),
    assigned_to: z.string().max(100).nullable(),
    next_follow_up_at: nullableDateTime,
    name: text(120),
    phone: z
      .string()
      .trim()
      .max(20)
      .nullable()
      .refine((v) => v === null || v === "" || normalizeIndianPhone(v) !== null, "Please enter a valid 10-digit Indian mobile number."),
    email: optionalEmail,
    city: text(80),
    state: text(80),
    pincode,
    address: text(500),
    message: text(3000),
    division: z.enum(LEAD_DIVISIONS).nullable(),
    preferred_date: isoDay,
    preferred_slot: text(40),
    monthly_bill: money,
  })
  .partial()
  .strict()

export const AdminNoteSchema = z.object({ note: z.string().trim().min(1, "Write a note first.").max(3000).transform((v) => cleanText(v, 3000) ?? "") })
export const AdminContactedSchema = z.object({ via: z.enum(["whatsapp", "call"]) })

const csvList = <T extends readonly [string, ...string[]]>(values: T) => z.enum(values).optional()

/** GET /admin/ecozynth/leads and export.csv */
export const AdminLeadListQuery = z.object({
  status: z.enum([...LEAD_STATUSES, "incomplete"] as [string, ...string[]]).optional(),
  type: csvList(LEAD_TYPES),
  division: csvList(LEAD_DIVISIONS),
  temperature: csvList(LEAD_TEMPERATURES),
  source: csvList(LEAD_SOURCES),
  q: z.string().trim().max(100).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  assigned_to: z.string().max(100).optional(),
  sort: z.enum(LEAD_SORTS).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(25),
  offset: z.coerce.number().int().min(0).default(0),
})
export type AdminLeadListQueryType = z.infer<typeof AdminLeadListQuery>

/** First validation message, in plain words. */
export const firstIssue = (error: z.ZodError) => error.issues[0]?.message || "Please check the form and try again."

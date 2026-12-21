/** Shared types and labels for the admin Leads page. */

export const LEAD_STATUSES = ["new", "contacted", "survey_booked", "quoted", "won", "lost", "spam"] as const
export type LeadStatus = (typeof LEAD_STATUSES)[number]
export const LEAD_TYPES = ["solar_quote", "site_survey", "contact", "water_test", "dealer", "bulk", "warranty", "service", "callback", "chatbot", "newsletter"] as const
export type LeadType = (typeof LEAD_TYPES)[number]
export const LEAD_SOURCES = ["website_form", "website_chat", "whatsapp", "admin_manual"] as const
export type LeadSource = (typeof LEAD_SOURCES)[number]
export type Temperature = "hot" | "warm" | "cold"
export type Division = "aqua" | "solar" | "both"

export const STATUS_LABEL: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  survey_booked: "Survey booked",
  quoted: "Quoted",
  won: "Won",
  lost: "Lost",
  spam: "Spam",
}
export const STATUS_COLOR: Record<LeadStatus, "blue" | "orange" | "purple" | "green" | "red" | "grey"> = {
  new: "blue",
  contacted: "orange",
  survey_booked: "purple",
  quoted: "purple",
  won: "green",
  lost: "grey",
  spam: "red",
}
export const TYPE_LABEL: Record<LeadType, string> = {
  solar_quote: "Solar quote",
  site_survey: "Site survey",
  contact: "Contact",
  water_test: "Water test",
  dealer: "Dealer",
  bulk: "Bulk / B2B",
  warranty: "Warranty",
  service: "Service",
  callback: "Call back",
  chatbot: "Chat question",
  newsletter: "Newsletter",
}
export const SOURCE_LABEL: Record<LeadSource, string> = { website_form: "Form", website_chat: "Chat", whatsapp: "WhatsApp", admin_manual: "Manual" }
export const DIVISION_LABEL: Record<Division, string> = { aqua: "Aqua", solar: "Solar", both: "Aqua + Solar" }

export type LeadDetail = { label: string; value: string }
export type TranscriptEntry = { from: "bot" | "user"; text: string; at: string }

export type Lead = {
  id: string
  reference: string
  type: LeadType
  division: Division | null
  status: LeadStatus
  score: number
  temperature: Temperature
  is_complete: boolean
  name: string | null
  phone: string | null
  email: string | null
  city: string | null
  state: string | null
  pincode: string | null
  address: string | null
  message: string | null
  details: Record<string, LeadDetail> | null
  product_handle: string | null
  product_title: string | null
  monthly_bill: number | null
  estimated_kw: number | null
  estimated_savings_year: number | null
  preferred_date: string | null
  preferred_slot: string | null
  source: LeadSource
  source_page: string | null
  landing_page: string | null
  referrer: string | null
  utm_source: string | null
  utm_medium: string | null
  utm_campaign: string | null
  utm_term: string | null
  utm_content: string | null
  consent: boolean
  whatsapp_opt_in: boolean
  assigned_to: string | null
  next_follow_up_at: string | null
  last_contacted_at: string | null
  transcript: TranscriptEntry[] | null
  duplicate_count: number
  created_at: string
}

export type LeadActivity = {
  id: string
  kind: string
  from_status: string | null
  to_status: string | null
  note: string | null
  user_id: string | null
  created_at: string
}

export type LeadStats = {
  total: number
  new_today: number
  this_month: number
  hot: number
  incomplete: number
  overdue_follow_ups: number
  conversion_rate: number
  by_status: Record<LeadStatus, number>
}

export const leadsKey = ["ecozynth-leads"] as const
export const leadStatsKey = ["ecozynth-lead-stats"] as const

const IST = "Asia/Kolkata"
/** "19 Dec, 4:30 pm" */
export function formatWhen(iso: string | null | undefined) {
  if (!iso) return "-"
  const d = new Date(iso)
  const date = d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: IST })
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST }).toLowerCase()
  return `${date}, ${time}`
}
/** "Mon, 21 Dec" for date-only values (stored at 00:00 UTC). */
export const formatDay = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "-"

export const rupees = (n: number | null | undefined) =>
  n === null || n === undefined ? "-" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n)

export const formatPhone = (p: string | null) => (p ? `+91 ${p.slice(0, 5)} ${p.slice(5)}` : "-")

export const isOverdue = (lead: Pick<Lead, "next_follow_up_at" | "status">) =>
  Boolean(lead.next_follow_up_at && new Date(lead.next_follow_up_at) < new Date() && !["won", "lost", "spam"].includes(lead.status))

/** wa.me link with a friendly first message. */
export function whatsappLink(lead: Lead) {
  const first = (lead.name ?? "").split(/\s+/)[0] || "there"
  const about = lead.product_title ? ` about ${lead.product_title}` : ` about your ${TYPE_LABEL[lead.type].toLowerCase()} request`
  const text = `Hi ${first}, this is Ecozynth. Thank you for contacting us${about} (ref ${lead.reference}). When is a good time to talk?`
  return `https://wa.me/91${lead.phone}?text=${encodeURIComponent(text)}`
}

export const errorMessage = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong")

/** HTTP status of a failed admin request (the SDK's FetchError carries it). */
const errorStatus = (error: unknown): number | undefined =>
  typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : undefined

/** True when the request failed because the login session has expired. */
export const isAuthError = (error: unknown) => {
  const status = errorStatus(error)
  return status === 401 || status === 403
}

/**
 * Shared react-query settings for the lead numbers and list: retry short network or
 * database hiccups a few times before showing an error, but never retry a logged-out request.
 */
export const leadQueryRetry = {
  retry: (failureCount: number, error: unknown) => !isAuthError(error) && failureCount < 3,
  retryDelay: (attempt: number) => Math.min(1000 * 2 ** attempt, 8000),
} as const

/** Enum values of the lead module (keep in sync with src/modules/lead/models). */

export const LEAD_TYPES = [
  "solar_quote",
  "site_survey",
  "contact",
  "water_test",
  "dealer",
  "bulk",
  "warranty",
  "service",
  "callback",
  "chatbot",
  "newsletter",
] as const
export type LeadType = (typeof LEAD_TYPES)[number]

/** Types a website form may create (chat leads come through the chat routes). */
export const FORM_LEAD_TYPES = LEAD_TYPES.filter((t) => t !== "chatbot") as Exclude<LeadType, "chatbot">[]

export const LEAD_DIVISIONS = ["aqua", "solar", "both"] as const
export type LeadDivision = (typeof LEAD_DIVISIONS)[number]

export const LEAD_STATUSES = ["new", "contacted", "survey_booked", "quoted", "won", "lost", "spam"] as const
export type LeadStatus = (typeof LEAD_STATUSES)[number]
/** Statuses where no more follow-up is expected. */
export const CLOSED_STATUSES: readonly LeadStatus[] = ["won", "lost", "spam"]

export const LEAD_TEMPERATURES = ["hot", "warm", "cold"] as const
export type LeadTemperature = (typeof LEAD_TEMPERATURES)[number]

export const LEAD_SOURCES = ["website_form", "website_chat", "whatsapp", "admin_manual"] as const
export type LeadSource = (typeof LEAD_SOURCES)[number]

export const ACTIVITY_KINDS = [
  "created",
  "status_changed",
  "note",
  "assigned",
  "follow_up_set",
  "contacted_whatsapp",
  "contacted_call",
  "merged_duplicate",
  "updated",
] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

/** Reference prefix per lead type, e.g. SQ-24F7K2. */
export const REFERENCE_PREFIX: Record<LeadType, string> = {
  solar_quote: "SQ",
  site_survey: "SS",
  contact: "CT",
  water_test: "WT",
  dealer: "DL",
  bulk: "BE",
  warranty: "WR",
  service: "SR",
  callback: "CB",
  chatbot: "CH",
  newsletter: "NL",
}

export const LEAD_EVENTS = {
  created: "ecozynth.lead.created",
  statusChanged: "ecozynth.lead.status_changed",
} as const

/** A lead with the same phone and type within this window is merged, not duplicated. */
export const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000

export const LEAD_SORTS = ["created_at", "-created_at", "score", "-score", "next_follow_up_at", "-next_follow_up_at"] as const
export type LeadSort = (typeof LEAD_SORTS)[number]

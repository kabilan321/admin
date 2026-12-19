import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { LEAD_MODULE } from "../modules/lead"
import type LeadModuleService from "../modules/lead/service"
import {
  CLOSED_STATUSES,
  DUPLICATE_WINDOW_MS,
  LEAD_EVENTS,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TEMPERATURES,
  LEAD_TYPES,
  type ActivityKind,
  type LeadSort,
  type LeadDivision,
  type LeadSource,
  type LeadStatus,
  type LeadType,
} from "./lead-constants"
import { scoreLead, type ScoreSignals } from "./lead-scoring"
import {
  detailValue,
  makeLeadReference,
  maskPhone,
  mergeLeadFields,
  normalizeIndianPhone,
  type LeadDetails,
} from "./lead-utils"

/**
 * Leads: website forms, chat, WhatsApp and manual entries.
 * Route handlers in src/api/(admin|store)/ecozynth/leads stay thin and call these.
 */

export const leadService = (container: MedusaContainer) => container.resolve<LeadModuleService>(LEAD_MODULE)

export type TranscriptEntry = { from: "bot" | "user"; text: string; at: string }

/** The transcript is stored as a JSON array (the model's json type is typed as an object). */
const asJson = (transcript: TranscriptEntry[] | null | undefined) =>
  (transcript ?? null) as unknown as Record<string, unknown> | null

export type LeadInput = {
  type: LeadType
  division?: LeadDivision | null
  source: LeadSource
  is_complete?: boolean
  name?: string | null
  phone?: string | null
  email?: string | null
  city?: string | null
  state?: string | null
  pincode?: string | null
  address?: string | null
  message?: string | null
  details?: LeadDetails | null
  product_handle?: string | null
  monthly_bill?: number | null
  estimated_kw?: number | null
  estimated_savings_year?: number | null
  preferred_date?: Date | null
  preferred_slot?: string | null
  consent?: boolean
  whatsapp_opt_in?: boolean
  transcript?: TranscriptEntry[] | null
  tracking?: {
    source_page?: string | null
    landing_page?: string | null
    referrer?: string | null
    utm_source?: string | null
    utm_medium?: string | null
    utm_campaign?: string | null
    utm_term?: string | null
    utm_content?: string | null
  }
  ip_hash?: string | null
  user_agent?: string | null
}

/** The lead as stored (only the fields this file relies on are typed). */
export type LeadRecord = {
  id: string
  reference: string
  type: LeadType
  division: LeadDivision | null
  status: LeadStatus
  score: number
  temperature: "hot" | "warm" | "cold"
  is_complete: boolean
  name: string | null
  phone: string | null
  email: string | null
  city: string | null
  state: string | null
  pincode: string | null
  address: string | null
  message: string | null
  details: LeadDetails | null
  product_id: string | null
  product_handle: string | null
  product_title: string | null
  monthly_bill: number | null
  estimated_kw: number | null
  estimated_savings_year: number | null
  preferred_date: Date | null
  preferred_slot: string | null
  source: LeadSource
  source_page: string | null
  consent: boolean
  consent_at: Date | null
  whatsapp_opt_in: boolean
  assigned_to: string | null
  next_follow_up_at: Date | null
  last_contacted_at: Date | null
  transcript: TranscriptEntry[] | null
  duplicate_count: number
  created_at: Date
  updated_at: Date
}

/* ------------------------------------------------------------------ */
/* Scoring                                                             */
/* ------------------------------------------------------------------ */

export function leadSignals(lead: Partial<LeadRecord>): ScoreSignals {
  const d = lead.details ?? null
  const property = `${detailValue(d, "property_type")} ${detailValue(d, "business_type")}`
  return {
    division: lead.division ?? null,
    monthlyBill: lead.monthly_bill ?? null,
    isBusiness: property.includes("business") || Boolean(detailValue(d, "business_type")),
    hasSurveyDate: Boolean(lead.preferred_date),
    hasEmail: Boolean(lead.email),
    ownsHomeOrRccRoof: detailValue(d, "owns_home").startsWith("yes") || detailValue(d, "roof_type").includes("rcc"),
    fromProductPage: Boolean(lead.product_handle) || String(lead.source_page ?? "").startsWith("/product/"),
    wholeHouse: detailValue(d, "where").includes("whole") || detailValue(d, "scope").includes("whole"),
    waterTestBooked: lead.type === "water_test",
    productChosen: Boolean(lead.product_handle),
    validPhone: normalizeIndianPhone(lead.phone) !== null,
    consent: Boolean(lead.consent),
  }
}

/* ------------------------------------------------------------------ */
/* Create / merge                                                      */
/* ------------------------------------------------------------------ */

async function productForHandle(container: MedusaContainer, handle: string | null | undefined) {
  if (!handle) return null
  const productModule = container.resolve(Modules.PRODUCT)
  const [product] = await productModule.listProducts({ handle }, { select: ["id", "title", "handle"], take: 1 })
  return product ?? null
}

async function uniqueReference(service: LeadModuleService, type: LeadType): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const reference = makeLeadReference(type)
    const [taken] = await service.listLeads({ reference }, { select: ["id"], take: 1, withDeleted: true })
    if (!taken) return reference
  }
  throw new Error("Could not create a unique lead reference.")
}

async function addActivity(
  service: LeadModuleService,
  leadId: string,
  kind: ActivityKind,
  extra: { from_status?: string | null; to_status?: string | null; note?: string | null; user_id?: string | null } = {},
) {
  await service.createLeadActivities({ lead_id: leadId, kind, ...extra })
}

async function emit(container: MedusaContainer, name: string, data: Record<string, unknown>) {
  try {
    await container.resolve(Modules.EVENT_BUS).emit({ name, data })
  } catch (e) {
    container.resolve("logger").warn(`[leads] could not emit ${name}: ${e instanceof Error ? e.message : "unknown error"}`)
  }
}

const log = (container: MedusaContainer, message: string) => container.resolve("logger").info(`[leads] ${message}`)

/**
 * Creates a lead, or merges it into the same person's lead of the same type
 * from the last 24 hours (same reference is returned).
 */
export async function createOrMergeLead(
  container: MedusaContainer,
  input: LeadInput,
  options: { actorId?: string | null; now?: Date } = {},
): Promise<{ lead: LeadRecord; merged: boolean }> {
  const service = leadService(container)
  const now = options.now ?? new Date()
  const phone = normalizeIndianPhone(input.phone)
  const product = await productForHandle(container, input.product_handle)
  const isComplete = input.is_complete ?? true

  if (phone) {
    const [existing] = (await service.listLeads(
      { phone, type: input.type, created_at: { $gte: new Date(now.getTime() - DUPLICATE_WINDOW_MS) } },
      { take: 1, order: { created_at: "DESC" } },
    )) as unknown as LeadRecord[]
    if (existing) {
      const update = mergeLeadFields(existing, {
        ...input,
        product_id: product?.id ?? null,
        product_handle: product?.handle ?? input.product_handle ?? null,
        product_title: product?.title ?? null,
      })
      const next = { ...existing, ...update }
      const { score, temperature } = scoreLead(leadSignals(next))
      const updated = (await service.updateLeads({
        id: existing.id,
        ...update,
        ...(update.consent ? { consent_at: now } : {}),
        ...(input.transcript ? { transcript: asJson(input.transcript) } : {}),
        ...(input.whatsapp_opt_in ? { whatsapp_opt_in: true } : {}),
        duplicate_count: existing.duplicate_count + 1,
        score,
        temperature,
      })) as unknown as LeadRecord
      await addActivity(service, existing.id, "merged_duplicate", {
        note: "Same person sent this request again within 24 hours; new answers were added.",
        user_id: options.actorId ?? null,
      })
      log(container, `merged duplicate into ${existing.reference} (${maskPhone(phone)})`)
      return { lead: updated, merged: true }
    }
  }

  const reference = await uniqueReference(service, input.type)
  const base: Partial<LeadRecord> = {
    type: input.type,
    division: input.division ?? null,
    phone,
    email: input.email ?? null,
    monthly_bill: input.monthly_bill ?? null,
    preferred_date: input.preferred_date ?? null,
    product_handle: product?.handle ?? input.product_handle ?? null,
    source_page: input.tracking?.source_page ?? null,
    consent: Boolean(input.consent),
    details: input.details ?? null,
  }
  const { score, temperature } = scoreLead(leadSignals(base))
  const created = (await service.createLeads({
    reference,
    type: input.type,
    division: input.division ?? null,
    status: "new",
    score,
    temperature,
    is_complete: isComplete,
    name: input.name ?? null,
    phone,
    email: input.email ?? null,
    city: input.city ?? null,
    state: input.state ?? null,
    pincode: input.pincode ?? null,
    address: input.address ?? null,
    message: input.message ?? null,
    details: input.details ?? null,
    product_id: product?.id ?? null,
    product_handle: base.product_handle,
    product_title: product?.title ?? null,
    monthly_bill: input.monthly_bill ?? null,
    estimated_kw: input.estimated_kw ?? null,
    estimated_savings_year: input.estimated_savings_year ?? null,
    preferred_date: input.preferred_date ?? null,
    preferred_slot: input.preferred_slot ?? null,
    source: input.source,
    source_page: input.tracking?.source_page ?? null,
    landing_page: input.tracking?.landing_page ?? null,
    referrer: input.tracking?.referrer ?? null,
    utm_source: input.tracking?.utm_source ?? null,
    utm_medium: input.tracking?.utm_medium ?? null,
    utm_campaign: input.tracking?.utm_campaign ?? null,
    utm_term: input.tracking?.utm_term ?? null,
    utm_content: input.tracking?.utm_content ?? null,
    consent: Boolean(input.consent),
    consent_at: input.consent ? now : null,
    whatsapp_opt_in: Boolean(input.whatsapp_opt_in),
    transcript: asJson(input.transcript),
    ip_hash: input.ip_hash ?? null,
    user_agent: input.user_agent ?? null,
  })) as unknown as LeadRecord
  await addActivity(service, created.id, "created", { to_status: "new", user_id: options.actorId ?? null })
  log(container, `created ${created.reference} (${input.type}, ${maskPhone(phone)})`)
  if (isComplete) await emit(container, LEAD_EVENTS.created, { id: created.id })
  return { lead: created, merged: false }
}

/** Marks a chat lead complete (fires the "created" notification once). */
export async function completeLead(container: MedusaContainer, id: string) {
  const service = leadService(container)
  const lead = (await service.retrieveLead(id)) as unknown as LeadRecord
  if (lead.is_complete) return lead
  const updated = (await service.updateLeads({ id, is_complete: true })) as unknown as LeadRecord
  await emit(container, LEAD_EVENTS.created, { id })
  return updated
}

/* ------------------------------------------------------------------ */
/* Admin updates                                                       */
/* ------------------------------------------------------------------ */

export type LeadUpdate = Partial<
  Pick<
    LeadRecord,
    | "status"
    | "assigned_to"
    | "next_follow_up_at"
    | "name"
    | "phone"
    | "email"
    | "city"
    | "state"
    | "pincode"
    | "address"
    | "message"
    | "division"
    | "preferred_date"
    | "preferred_slot"
    | "monthly_bill"
  >
>

export async function updateLead(container: MedusaContainer, id: string, patch: LeadUpdate, actorId: string | null) {
  const service = leadService(container)
  const current = { ...((await service.retrieveLead(id)) as unknown as LeadRecord) }
  const update: Record<string, unknown> = { ...patch }
  if (patch.phone !== undefined) update.phone = patch.phone ? normalizeIndianPhone(patch.phone) : null

  const next = { ...current, ...update } as LeadRecord
  const { score, temperature } = scoreLead(leadSignals(next))
  const updated = (await service.updateLeads({ id, ...update, score, temperature })) as unknown as LeadRecord

  if (patch.status && patch.status !== current.status) {
    await addActivity(service, id, "status_changed", { from_status: current.status, to_status: patch.status, user_id: actorId })
    await emit(container, LEAD_EVENTS.statusChanged, { id, from: current.status, to: patch.status })
  }
  if (patch.assigned_to !== undefined && patch.assigned_to !== current.assigned_to) {
    await addActivity(service, id, "assigned", { note: patch.assigned_to ?? "Unassigned", user_id: actorId })
  }
  if (patch.next_follow_up_at !== undefined) {
    const before = current.next_follow_up_at ? new Date(current.next_follow_up_at).getTime() : null
    const after = patch.next_follow_up_at ? new Date(patch.next_follow_up_at).getTime() : null
    if (before !== after) {
      await addActivity(service, id, "follow_up_set", {
        note: patch.next_follow_up_at ? new Date(patch.next_follow_up_at).toISOString() : "Cleared",
        user_id: actorId,
      })
    }
  }
  const contactKeys = ["name", "phone", "email", "city", "state", "pincode", "address", "message", "division", "preferred_date", "preferred_slot", "monthly_bill"] as const
  const changed = contactKeys.filter((k) => patch[k] !== undefined && String(update[k] ?? "") !== String(current[k] ?? ""))
  if (changed.length) await addActivity(service, id, "updated", { note: `Changed: ${changed.join(", ")}`, user_id: actorId })
  return updated
}

export async function addLeadNote(container: MedusaContainer, id: string, note: string, actorId: string | null) {
  const service = leadService(container)
  await service.retrieveLead(id)
  await addActivity(service, id, "note", { note, user_id: actorId })
}

export async function markLeadContacted(container: MedusaContainer, id: string, via: "whatsapp" | "call", actorId: string | null) {
  const service = leadService(container)
  const current = { ...((await service.retrieveLead(id)) as unknown as LeadRecord) }
  await addActivity(service, id, via === "whatsapp" ? "contacted_whatsapp" : "contacted_call", { user_id: actorId })
  const update: Record<string, unknown> = { id, last_contacted_at: new Date() }
  if (current.status === "new") {
    update.status = "contacted"
    await addActivity(service, id, "status_changed", { from_status: "new", to_status: "contacted", user_id: actorId })
    await emit(container, LEAD_EVENTS.statusChanged, { id, from: "new", to: "contacted" })
  }
  return (await service.updateLeads(update)) as unknown as LeadRecord
}

/* ------------------------------------------------------------------ */
/* Listing and stats                                                   */
/* ------------------------------------------------------------------ */

export type LeadFilters = {
  /** A status, or "incomplete" for unfinished chats. */
  status?: LeadStatus | "incomplete"
  type?: LeadType
  division?: LeadDivision
  temperature?: "hot" | "warm" | "cold"
  source?: LeadSource
  q?: string
  from?: Date
  to?: Date
  assigned_to?: string
}

export function buildLeadFilter(f: LeadFilters): Record<string, unknown> {
  const filter: Record<string, unknown> = {}
  if (f.status === "incomplete") filter.is_complete = false
  else if (f.status) filter.status = f.status
  if (f.type) filter.type = f.type
  if (f.division) filter.division = f.division
  if (f.temperature) filter.temperature = f.temperature
  if (f.source) filter.source = f.source
  if (f.assigned_to) filter.assigned_to = f.assigned_to
  if (f.from || f.to) {
    filter.created_at = { ...(f.from ? { $gte: f.from } : {}), ...(f.to ? { $lte: f.to } : {}) }
  }
  const q = f.q?.trim()
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`
    const digits = q.replace(/\D/g, "")
    filter.$or = [
      { name: { $ilike: like } },
      { email: { $ilike: like } },
      { reference: { $ilike: like } },
      ...(digits.length >= 3 ? [{ phone: { $ilike: `%${digits.slice(-10)}%` } }] : []),
    ]
  }
  return filter
}


export async function listLeads(
  container: MedusaContainer,
  filters: LeadFilters,
  page: { limit: number; offset: number; sort?: LeadSort },
) {
  const sort = page.sort ?? "-created_at"
  const field = sort.replace(/^-/, "")
  const [leads, count] = await leadService(container).listAndCountLeads(buildLeadFilter(filters), {
    take: page.limit,
    skip: page.offset,
    order: { [field]: sort.startsWith("-") ? "DESC" : "ASC" },
  })
  return { leads: leads as unknown as LeadRecord[], count }
}

export async function getLeadWithActivities(container: MedusaContainer, id: string) {
  const service = leadService(container)
  const lead = (await service.retrieveLead(id)) as unknown as LeadRecord
  const activities = await service.listLeadActivities({ lead_id: id }, { order: { created_at: "DESC" }, take: 500 })
  return { lead, activities }
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
/** "2026-12-19" for a date, in India time. */
export const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10)

type StatsRow = Pick<LeadRecord, "status" | "type" | "temperature" | "source" | "is_complete" | "created_at" | "next_follow_up_at">

/** Pure: stats from a list of leads (tested). */
export function computeLeadStats(rows: StatsRow[], now = new Date()) {
  const zero = <T extends string>(keys: readonly T[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<T, number>
  const byStatus = zero(LEAD_STATUSES)
  const byType = zero(LEAD_TYPES)
  const byTemperature = zero(LEAD_TEMPERATURES)
  const bySource = zero(LEAD_SOURCES)
  const days: Record<string, number> = {}
  for (let i = 29; i >= 0; i--) days[istDay(new Date(now.getTime() - i * 86400000))] = 0
  const today = istDay(now)
  const monthPrefix = today.slice(0, 7)
  let incomplete = 0
  let overdue = 0
  let newToday = 0
  let thisMonth = 0
  for (const r of rows) {
    byStatus[r.status] += 1
    byType[r.type] += 1
    byTemperature[r.temperature] += 1
    bySource[r.source] += 1
    if (!r.is_complete) incomplete += 1
    const day = istDay(new Date(r.created_at))
    if (day in days) days[day] += 1
    if (day === today) newToday += 1
    if (day.startsWith(monthPrefix)) thisMonth += 1
    if (r.next_follow_up_at && new Date(r.next_follow_up_at) < now && !CLOSED_STATUSES.includes(r.status)) overdue += 1
  }
  const counted = rows.length - byStatus.spam
  return {
    total: rows.length,
    new_today: newToday,
    this_month: thisMonth,
    hot: byTemperature.hot,
    incomplete,
    overdue_follow_ups: overdue,
    conversion_rate: counted ? Math.round((byStatus.won / counted) * 1000) / 10 : 0,
    by_status: byStatus,
    by_type: byType,
    by_temperature: byTemperature,
    by_source: bySource,
    per_day: Object.entries(days).map(([date, count]) => ({ date, count })),
  }
}

export async function leadStats(container: MedusaContainer) {
  const rows = (await leadService(container).listLeads(
    {},
    { select: ["status", "type", "temperature", "source", "is_complete", "created_at", "next_follow_up_at"], take: 50000 },
  )) as unknown as StatsRow[]
  return computeLeadStats(rows)
}

/* ------------------------------------------------------------------ */
/* CSV export                                                          */
/* ------------------------------------------------------------------ */

const CSV_COLUMNS: [string, (l: LeadRecord) => unknown][] = [
  ["Reference", (l) => l.reference],
  ["Created", (l) => l.created_at],
  ["Status", (l) => l.status],
  ["Temperature", (l) => l.temperature],
  ["Score", (l) => l.score],
  ["Type", (l) => l.type],
  ["Division", (l) => l.division],
  ["Source", (l) => l.source],
  ["Complete", (l) => (l.is_complete ? "yes" : "no")],
  ["Name", (l) => l.name],
  ["Phone", (l) => l.phone],
  ["Email", (l) => l.email],
  ["City", (l) => l.city],
  ["State", (l) => l.state],
  ["Pincode", (l) => l.pincode],
  ["Address", (l) => l.address],
  ["Product", (l) => l.product_title ?? l.product_handle],
  ["Monthly bill", (l) => l.monthly_bill],
  ["Estimated kW", (l) => l.estimated_kw],
  ["Preferred date", (l) => (l.preferred_date ? new Date(l.preferred_date).toISOString().slice(0, 10) : "")],
  ["Preferred slot", (l) => l.preferred_slot],
  ["Message", (l) => l.message],
  ["Answers", (l) => Object.values(l.details ?? {}).map((d) => `${d.label}: ${d.value}`).join(" | ")],
  ["Next follow-up", (l) => l.next_follow_up_at],
  ["Last contacted", (l) => l.last_contacted_at],
  ["Source page", (l) => l.source_page],
]

/** One CSV cell: quoted, and protected against spreadsheet formulas. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ""
  let text = value instanceof Date ? value.toISOString() : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text
}

/** UTF-8 CSV with BOM and CRLF line endings, so Excel opens it correctly. */
export function leadsToCsv(leads: LeadRecord[]): string {
  const lines = [CSV_COLUMNS.map(([h]) => csvCell(h)).join(",")]
  for (const lead of leads) lines.push(CSV_COLUMNS.map(([, get]) => csvCell(get(lead))).join(","))
  return "\uFEFF" + lines.join("\r\n") + "\r\n"
}

export const isLeadStatus = (v: unknown): v is LeadStatus => LEAD_STATUSES.includes(v as LeadStatus)

/* ------------------------------------------------------------------ */
/* Chat / WhatsApp leads                                               */
/* ------------------------------------------------------------------ */

export type ChatLeadInput = {
  type: LeadType
  division: LeadDivision | null
  source: "website_chat" | "whatsapp"
  complete: boolean
  data: Omit<LeadInput, "type" | "division" | "source" | "is_complete" | "transcript">
  transcript: TranscriptEntry[]
}

/**
 * Creates the chat's lead the first time (partial: is_complete=false), then
 * updates the same lead with every later answer. Completing it sends the
 * "new lead" notification once.
 */
export async function syncChatLead(container: MedusaContainer, leadId: string | null, input: ChatLeadInput): Promise<LeadRecord> {
  const service = leadService(container)
  if (!leadId) {
    const { lead, merged } = await createOrMergeLead(container, {
      ...input.data,
      type: input.type,
      division: input.division,
      source: input.source,
      is_complete: input.complete,
      transcript: input.transcript,
    })
    if (merged && input.complete && !lead.is_complete) return completeLead(container, lead.id)
    return lead
  }

  const existing = { ...((await service.retrieveLead(leadId)) as unknown as LeadRecord) }
  const product = await productForHandle(container, input.data.product_handle)
  const update: Record<string, unknown> = {
    ...mergeLeadFields(existing, {
      ...input.data,
      phone: undefined,
      division: input.division,
      product_id: product?.id ?? null,
      product_handle: product?.handle ?? input.data.product_handle ?? null,
      product_title: product?.title ?? null,
    } as Parameters<typeof mergeLeadFields>[1]),
    transcript: asJson(input.transcript),
  }
  const phone = normalizeIndianPhone(input.data.phone)
  if (phone && phone !== existing.phone) update.phone = phone
  if (input.data.consent && !existing.consent_at) update.consent_at = new Date()
  // Unfinished chats may still change type (e.g. "call me" → "book a survey").
  if (!existing.is_complete && input.type !== existing.type) update.type = input.type
  const { score, temperature } = scoreLead(leadSignals({ ...existing, ...update } as Partial<LeadRecord>))
  const updated = (await service.updateLeads({ id: leadId, ...update, score, temperature })) as unknown as LeadRecord
  if (input.complete && !existing.is_complete) return completeLead(container, leadId)
  return updated
}

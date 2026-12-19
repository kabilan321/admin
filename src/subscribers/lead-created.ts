import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { Modules } from "@medusajs/framework/utils"
import { getChatbotSettings } from "../lib/chatbot-settings"
import { LEAD_EVENTS } from "../lib/lead-constants"
import { leadService, type LeadRecord } from "../lib/leads"

/**
 * New complete lead → email to the team (LEAD_NOTIFY_EMAILS + the list on the
 * admin Chatbot page). Needs SENDGRID_API_KEY; without it only the reference
 * is logged (never customer details).
 */

const ADMIN_URL = () => (process.env.MEDUSA_BACKEND_URL || "https://admin.ecozynth.com").replace(/\/+$/, "")

const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

const TYPE_TEXT: Record<string, string> = {
  solar_quote: "Solar quote",
  site_survey: "Site survey",
  contact: "Contact message",
  water_test: "Free water test",
  dealer: "Dealer enquiry",
  bulk: "Bulk / B2B enquiry",
  warranty: "Warranty registration",
  service: "Service request",
  callback: "Call-back request",
  chatbot: "Chat question",
  newsletter: "Newsletter sign-up",
}

export function leadEmail(lead: LeadRecord) {
  const type = TYPE_TEXT[lead.type] ?? lead.type
  const temp = lead.temperature === "hot" ? "🔥 HOT" : lead.temperature === "warm" ? "Warm" : "Cold"
  const phone = lead.phone ? `+91 ${lead.phone}` : "-"
  const wa = lead.phone ? `https://wa.me/91${lead.phone}` : null
  const link = `${ADMIN_URL()}/app/leads?lead=${lead.id}`
  const answers = Object.values(lead.details ?? {}).slice(0, 12)
  const rows: [string, string][] = [
    ["Reference", lead.reference],
    ["Type", type],
    ["Temperature", `${temp} (score ${lead.score})`],
    ["Name", lead.name ?? "-"],
    ["Phone", phone],
    ["Email", lead.email ?? "-"],
    ["City / pincode", [lead.city, lead.pincode].filter(Boolean).join(" ") || "-"],
    ...answers.map((d) => [d.label, d.value] as [string, string]),
  ]
  const subject = `${temp === "🔥 HOT" ? "🔥 " : ""}New lead ${lead.reference}: ${type}${lead.name ? ` from ${lead.name}` : ""}`
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#18181b">
<h2 style="margin:0 0 12px">New lead: ${esc(type)}</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows
    .map(([k, v]) => `<tr><td style="color:#71717a;vertical-align:top">${esc(k)}</td><td><strong>${esc(v)}</strong></td></tr>`)
    .join("")}</table>
<p style="margin-top:16px">
${lead.phone ? `<a href="tel:+91${esc(lead.phone)}" style="margin-right:12px">📞 Call ${esc(phone)}</a>` : ""}
${wa ? `<a href="${esc(wa)}" style="margin-right:12px">💬 WhatsApp</a>` : ""}
<a href="${esc(link)}">Open in admin →</a>
</p></div>`
  return { subject, html }
}

export default async function leadCreated({ event: { data }, container }: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve("logger")
  try {
    const lead = (await leadService(container).retrieveLead(data.id)) as unknown as LeadRecord
    const settings = await getChatbotSettings(container)
    const to = [...new Set([...(process.env.LEAD_NOTIFY_EMAILS ?? "").split(","), ...settings.notify_emails].map((e) => e.trim().toLowerCase()).filter(Boolean))]
    if (!process.env.SENDGRID_API_KEY || !to.length) {
      logger.info(`[leads] new lead ${lead.reference} (${lead.type}); email alert not configured`)
      return
    }
    const { subject, html } = leadEmail(lead)
    const notification = container.resolve(Modules.NOTIFICATION)
    await notification.createNotifications(to.map((email) => ({ to: email, channel: "email", template: "ecozynth-new-lead", content: { subject, html }, data: { reference: lead.reference } })))
    logger.info(`[leads] emailed ${to.length} team member(s) about ${lead.reference}`)
  } catch (e) {
    logger.error(`[leads] new-lead email failed: ${e instanceof Error ? e.message : "unknown error"}`)
  }
}

export const config: SubscriberConfig = { event: LEAD_EVENTS.created }

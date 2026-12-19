import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { getChatbotSettings } from "../../../../../lib/chatbot-settings"
import { firstIssue } from "../../../../../lib/lead-validators"
import type { LeadRecord } from "../../../../../lib/leads"
import { leadEmail } from "../../../../../subscribers/lead-created"

const TestEmailSchema = z.object({ to: z.string().trim().email("Enter a valid email address.").max(200).optional() })

/** A made-up lead, only used to show what the alert email looks like. */
const SAMPLE = {
  id: "lead_sample",
  reference: "SQ-TEST01",
  type: "solar_quote",
  temperature: "hot",
  score: 75,
  name: "TEST Sample Customer",
  phone: "9999999999",
  email: null,
  city: "Bengaluru",
  pincode: "560043",
  details: {
    bill: { label: "Monthly bill (₹)", value: "4,000" },
    roof: { label: "Roof type", value: "RCC" },
    date: { label: "Preferred survey date", value: "Sample date" },
  },
} as unknown as LeadRecord

/**
 * POST /admin/ecozynth/chatbot-settings/test-email { to? }
 * Sends a sample new-lead email, to `to` or to the saved notification list.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = TestEmailSchema.safeParse(req.body ?? {})
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  if (!process.env.SENDGRID_API_KEY) {
    return res.status(400).json({
      message: "SendGrid is not set up yet. Add SENDGRID_API_KEY and SENDGRID_FROM to the server settings, then restart the admin.",
    })
  }
  if (!process.env.SENDGRID_FROM) {
    return res.status(400).json({ message: "SENDGRID_FROM (the verified sender email) is missing in the server settings." })
  }
  const settings = await getChatbotSettings(req.scope)
  const to = parsed.data.to
    ? [parsed.data.to.toLowerCase()]
    : [...new Set([...(process.env.LEAD_NOTIFY_EMAILS ?? "").split(","), ...settings.notify_emails].map((e) => e.trim().toLowerCase()).filter(Boolean))]
  if (!to.length) return res.status(400).json({ message: "Add at least one email under “Lead notification emails” and save first." })

  const { subject, html } = leadEmail(SAMPLE)
  try {
    const notification = req.scope.resolve(Modules.NOTIFICATION)
    await notification.createNotifications(
      to.map((email) => ({ to: email, channel: "email", template: "ecozynth-test-lead", content: { subject: `[TEST] ${subject}`, html }, data: {} }))
    )
    res.json({ sent_to: to })
  } catch (e) {
    // SendGrid's reason helps here (wrong key, sender not verified); it contains no customer data.
    const reason = e instanceof Error ? e.message : "unknown error"
    req.scope.resolve("logger").error(`[leads] test email failed: ${reason}`)
    res.status(502).json({ message: `SendGrid refused the email: ${reason.slice(0, 300)}` })
  }
}

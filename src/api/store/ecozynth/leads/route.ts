import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createOrMergeLead } from "../../../../lib/leads"
import { makeLeadReference, maskPhone } from "../../../../lib/lead-utils"
import type { LeadType } from "../../../../lib/lead-constants"
import { StoreLeadSchema, firstIssue } from "../../../../lib/lead-validators"
import { clientIpHash, shortUserAgent } from "../../../../lib/client-ip"

/** Forms filled in faster than this are treated as bots. */
const MIN_FILL_MS = 3000

const THANK_YOU = "Thank you! Our team will call you soon."

/**
 * POST /store/ecozynth/leads  (website forms, called server-side by the website)
 * Body: type, division, name, phone, email, city, state, pincode, address, message,
 * product_handle, monthly_bill, preferred_date (YYYY-MM-DD), preferred_slot, consent,
 * details { key: { label, value } }, tracking { source_page, landing_page, referrer, utm_* },
 * company_website (honeypot, must be empty), started_at / submitted_at (ms).
 * → 201 { reference, message }
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = StoreLeadSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error), field: parsed.error.issues[0]?.path.join(".") })
  const body = parsed.data
  const logger = req.scope.resolve("logger")

  // Bot traps. The honeypot gets a normal-looking answer so bots don't learn.
  if (body.company_website) {
    logger.info(`[leads] honeypot hit (${body.type}), not saved`)
    return res.status(201).json({ reference: makeLeadReference(body.type as LeadType), message: THANK_YOU })
  }
  const elapsed = (body.submitted_at ?? Date.now()) - body.started_at
  if (elapsed < MIN_FILL_MS) {
    return res.status(400).json({ message: "That was very quick! Please check your details and send the form again." })
  }

  try {
    const { lead } = await createOrMergeLead(req.scope, {
      type: body.type as LeadType,
      division: body.division ?? null,
      source: "website_form",
      name: body.name,
      phone: body.phone,
      email: body.email,
      city: body.city,
      state: body.state,
      pincode: body.pincode,
      address: body.address,
      message: body.message,
      details: body.details,
      product_handle: body.product_handle,
      monthly_bill: body.monthly_bill ?? null,
      preferred_date: body.preferred_date,
      preferred_slot: body.preferred_slot,
      consent: body.consent,
      whatsapp_opt_in: body.whatsapp_opt_in,
      tracking: body.tracking ?? undefined,
      ip_hash: clientIpHash(req),
      user_agent: shortUserAgent(req),
    })
    res.status(201).json({ reference: lead.reference, message: THANK_YOU })
  } catch (e) {
    logger.error(`[leads] could not save a ${body.type} lead (${maskPhone(body.phone)}): ${e instanceof Error ? e.message : "unknown"}`)
    res.status(500).json({ message: "Sorry, we could not save your request. Please WhatsApp or call us." })
  }
}

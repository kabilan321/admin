import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createOrMergeLead, listLeads } from "../../../../lib/leads"
import { AdminCreateLeadSchema, AdminLeadListQuery, firstIssue } from "../../../../lib/lead-validators"
import { actorId, filtersFromQuery, sendLeadError } from "./_shared"

/** GET /admin/ecozynth/leads?status&type&division&temperature&source&q&from&to&assigned_to&sort&limit&offset */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AdminLeadListQuery.safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  try {
    const { limit, offset, sort } = parsed.data
    const { leads, count } = await listLeads(req.scope, filtersFromQuery(parsed.data), { limit, offset, sort })
    res.json({ leads, count, limit, offset })
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

/** POST /admin/ecozynth/leads : add a walk-in or phone-call lead by hand. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AdminCreateLeadSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  try {
    const { lead, merged } = await createOrMergeLead(req.scope, { ...parsed.data, source: "admin_manual" }, { actorId: actorId(req) })
    res.status(merged ? 200 : 201).json({ lead, merged })
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

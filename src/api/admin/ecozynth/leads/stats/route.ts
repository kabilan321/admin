import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { leadStats } from "../../../../../lib/leads"
import { sendLeadError } from "../_shared"

/** GET /admin/ecozynth/leads/stats : counts, last 30 days, conversion, overdue follow-ups. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.json(await leadStats(req.scope))
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

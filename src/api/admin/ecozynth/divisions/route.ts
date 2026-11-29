import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { DIVISIONS, getCustomFields, getDivisionCategories } from "../../../../lib/divisions"
import { sendError } from "../_util"

/**
 * GET /admin/ecozynth/divisions
 * Aqua and Solar: their top-level category, sub-categories and custom fields.
 * Creates the two top-level categories the first time.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const fields = await getCustomFields(req.scope)
    const entries = await Promise.all(
      DIVISIONS.map(async (d) => [d, { ...(await getDivisionCategories(req.scope, d)), fields: fields[d] }] as const)
    )
    res.json(Object.fromEntries(entries))
  } catch (e) {
    sendError(res, e)
  }
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createDivisionCategory, getDivisionCategories, isDivision } from "../../../../../../lib/divisions"
import { bodyOf, sendError } from "../../../_util"

/**
 * POST /admin/ecozynth/divisions/:division/categories  { name, description?, parent_category_id? }
 * Adds a category under Aqua or Solar. Returns that division's categories.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const division = req.params.division
  if (!isDivision(division)) return res.status(404).json({ message: "Unknown division." })
  try {
    const body = bodyOf(req.body)
    await createDivisionCategory(req.scope, division, {
      name: String(body.name ?? ""),
      description: body.description ? String(body.description) : null,
      parent_category_id: body.parent_category_id ? String(body.parent_category_id) : null,
    })
    res.json(await getDivisionCategories(req.scope, division))
  } catch (e) {
    sendError(res, e)
  }
}

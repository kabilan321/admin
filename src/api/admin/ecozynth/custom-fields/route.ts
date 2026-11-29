import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getCustomFields, isDivision, saveCustomFields } from "../../../../lib/divisions"
import { bodyOf, sendError } from "../_util"

/** GET /admin/ecozynth/custom-fields : { aqua: [...], solar: [...] } */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.json(await getCustomFields(req.scope))
  } catch (e) {
    sendError(res, e)
  }
}

/**
 * POST /admin/ecozynth/custom-fields  { division, fields: [{ key?, label, type, unit? }] }
 * Replaces that division's field list (order = display order).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = bodyOf(req.body)
  if (!isDivision(body.division)) return res.status(400).json({ message: "Unknown division." })
  if (!Array.isArray(body.fields)) return res.status(400).json({ message: "fields must be a list." })
  try {
    const fields = (body.fields as unknown[]).map((f) => {
      const x = bodyOf(f)
      return {
        key: x.key ? String(x.key) : null,
        label: String(x.label ?? ""),
        type: String(x.type ?? ""),
        unit: x.unit ? String(x.unit) : null,
      }
    })
    res.json(await saveCustomFields(req.scope, body.division, fields))
  } catch (e) {
    sendError(res, e)
  }
}

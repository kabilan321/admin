import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getProductDetails, saveProductDetails } from "../../../../../../lib/divisions"
import { bodyOf, sendError } from "../../../_util"

/** GET /admin/ecozynth/products/:id/details : division, its custom fields and this product's values */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.json(await getProductDetails(req.scope, req.params.id))
  } catch (e) {
    sendError(res, e)
  }
}

/** POST /admin/ecozynth/products/:id/details  { short_description?, values?: { key: value } } */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const body = bodyOf(req.body)
    res.json(
      await saveProductDetails(req.scope, req.params.id, {
        short_description: body.short_description === undefined ? undefined : String(body.short_description ?? ""),
        values: body.values && typeof body.values === "object" ? (body.values as Record<string, unknown>) : undefined,
      })
    )
  } catch (e) {
    sendError(res, e)
  }
}

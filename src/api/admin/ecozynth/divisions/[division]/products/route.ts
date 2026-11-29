import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createDivisionProduct, isDivision, listDivisionProducts } from "../../../../../../lib/divisions"
import { bodyOf, sendError } from "../../../_util"

/** GET /admin/ecozynth/divisions/:division/products : every product (drafts too), newest first */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const division = req.params.division
  if (!isDivision(division)) return res.status(404).json({ message: "Unknown division." })
  try {
    res.json(await listDivisionProducts(req.scope, division))
  } catch (e) {
    sendError(res, e)
  }
}

/**
 * POST /admin/ecozynth/divisions/:division/products
 * { title, category_id?, price, stock?, short_description?, status?, images?: string[], specs?: { key: value } }
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const division = req.params.division
  if (!isDivision(division)) return res.status(404).json({ message: "Unknown division." })
  try {
    const body = bodyOf(req.body)
    const product = await createDivisionProduct(req.scope, division, {
      title: String(body.title ?? ""),
      category_id: body.category_id ? String(body.category_id) : null,
      price: Number(body.price),
      stock: body.stock === null || body.stock === undefined || body.stock === "" ? null : Number(body.stock),
      short_description: body.short_description ? String(body.short_description) : null,
      status: body.status === "draft" ? "draft" : "published",
      images: Array.isArray(body.images) ? body.images.map(String) : [],
      specs: body.specs && typeof body.specs === "object" ? (body.specs as Record<string, unknown>) : {},
    })
    res.json({ product: { id: product.id, handle: product.handle, title: product.title } })
  } catch (e) {
    sendError(res, e)
  }
}

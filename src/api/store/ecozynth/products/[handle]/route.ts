import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getDivisionProductByHandle } from "../../../../../lib/divisions"

/** GET /store/ecozynth/products/:handle  (website product page). 404 if not found or not published. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const found = await getDivisionProductByHandle(req.scope, req.params.handle)
  if (!found) return res.status(404).json({ message: "Product not found." })
  const { status: _status, category, ...product } = found.product
  res.json({
    product: { ...product, category: category ? { handle: category.handle, name: category.name } : null },
    fields: found.fields,
  })
}

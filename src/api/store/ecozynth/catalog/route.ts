import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isDivision, listDivisionProducts } from "../../../../lib/divisions"

/**
 * GET /store/ecozynth/catalog?division=aqua|solar  (website shop pages)
 * Published products of one division, its sub-categories and custom fields.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const division = req.query.division
  if (!isDivision(division)) return res.status(400).json({ message: "division must be aqua or solar." })
  const { categories, fields, products } = await listDivisionProducts(req.scope, division, { publishedOnly: true })
  res.json({
    division,
    categories: categories.map(({ id, handle, name, description }) => ({ id, handle, name, description })),
    fields,
    products: products.map(({ status: _status, category, ...p }) => ({
      ...p,
      category: category ? { handle: category.handle, name: category.name } : null,
    })),
  })
}

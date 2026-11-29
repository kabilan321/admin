import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPriceStock, hasSizes, saveSizes, setPrices, setStock } from "../../../../../../lib/stock"

/**
 * Admin "Price & Stock" box on the product page: sizes, price and stock in one place.
 *
 * GET  /admin/ecozynth/products/:id/price-stock
 *   → { has_sizes, variants: [{ id, title, price, stock }] }   (stock null = not tracked)
 * POST /admin/ecozynth/products/:id/price-stock
 *   { variants: [{ id?, title, price, stock }] }  the full list of sizes:
 *   rows without id are new sizes, missing sizes are removed, changed titles renamed.
 *
 * /admin routes are only reachable by logged-in admin users.
 */
async function respond(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const [has_sizes, variants] = await Promise.all([
    hasSizes(req.scope, req.params.id),
    getPriceStock(req.scope, req.params.id),
  ])
  res.json({ has_sizes, variants })
}

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  await respond(req, res)
}

type Body = { variants?: { id?: unknown; title?: unknown; price?: unknown; stock?: unknown }[] }

const wholeNumber = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0

export async function POST(req: AuthenticatedMedusaRequest<Body>, res: MedusaResponse) {
  const current = await getPriceStock(req.scope, req.params.id)
  const known = new Set(current.map((v) => v.id))
  const input = Array.isArray(req.body?.variants) ? req.body!.variants! : []

  if (!input.length) return res.status(400).json({ message: "Keep at least one size." })
  const rows: { id?: string; title: string; price: number; stock: number | null }[] = []
  for (const row of input) {
    const id = row?.id === undefined || row?.id === null || row?.id === "" ? undefined : String(row.id)
    if (id && !known.has(id)) {
      return res.status(400).json({ message: "A size in this request does not belong to this product." })
    }
    const title = String(row?.title ?? "").trim()
    if (!title || title.length > 30) {
      return res.status(400).json({ message: "Every size needs a name (up to 30 characters)." })
    }
    if (typeof row.price !== "number" || !(row.price >= 0)) {
      return res.status(400).json({ message: `Size ${title} needs a price of 0 or more.` })
    }
    if (row.stock !== null && !wholeNumber(row.stock)) {
      return res.status(400).json({ message: `Stock for ${title} must be a whole number of 0 or more, or empty.` })
    }
    rows.push({ id, title, price: row.price, stock: row.stock as number | null })
  }
  const titles = rows.map((r) => r.title.toLowerCase())
  if (new Set(titles).size !== titles.length) {
    return res.status(400).json({ message: "Two sizes have the same name." })
  }

  try {
    // Sizes first (new ones get an id), then price and stock for every size
    const ids = await saveSizes(req.scope, req.params.id, rows)
    const prices: { variant_id: string; price: number }[] = []
    const stock: { variant_id: string; quantity: number | null }[] = []
    rows.forEach((r, i) => {
      const before = r.id ? current.find((v) => v.id === r.id) : undefined
      if (before && before.price !== r.price) prices.push({ variant_id: ids[i], price: r.price })
      if ((before?.stock ?? null) !== r.stock) stock.push({ variant_id: ids[i], quantity: r.stock })
    })
    await setPrices(req.scope, prices)
    await setStock(req.scope, stock)
  } catch (e) {
    return res.status(400).json({ message: e instanceof Error ? e.message : "Could not save sizes." })
  }
  await respond(req, res)
}

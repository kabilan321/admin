import type { MedusaContainer } from "@medusajs/framework/types"
import type { ChatbotSettings } from "../chatbot-settings"
import { listDivisionProducts, type Division, type DivisionProduct } from "../divisions"
import type { ChatProduct } from "./types"

/** Product suggestions for the chat, from the real published catalog (read only). */

const CACHE_MS = 60_000
const cache = new Map<Division, { at: number; products: DivisionProduct[] }>()

async function catalog(container: MedusaContainer, division: Division): Promise<DivisionProduct[]> {
  const hit = cache.get(division)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.products
  const { products } = await listDivisionProducts(container, division, { publishedOnly: true })
  cache.set(division, { at: Date.now(), products })
  return products
}

export const toChatProduct = (p: DivisionProduct, note: string | null = null): ChatProduct => ({
  handle: p.handle,
  title: p.title,
  division: p.division,
  price: p.price,
  thumbnail: p.thumbnail,
  variant_id: p.variant_id,
  url: `/product/${p.handle}`,
  note,
})

/** Capacity in kW from the "capacity" custom field ("3", "3 kW", "3.5kW"). */
export const capacityOf = (p: DivisionProduct): number | null => {
  const raw = p.specs.find((s) => s.key === "capacity")?.value
  const n = raw ? parseFloat(raw) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Up to 3 solar products whose capacity is closest to the recommended size. */
export function pickSolar(products: DivisionProduct[], kw: number): ChatProduct[] {
  return products
    .map((p) => ({ p, cap: capacityOf(p) }))
    .filter((x): x is { p: DivisionProduct; cap: number } => x.cap !== null)
    .sort((x, y) => Math.abs(x.cap - kw) - Math.abs(y.cap - kw) || (x.p.price ?? Infinity) - (y.p.price ?? Infinity))
    .slice(0, 3)
    .map(({ p, cap }) => toChatProduct(p, `${cap} kW`))
}

const BUDGET: Record<string, [number, number]> = { lt2k: [0, 2000], "2to5k": [2000, 5000], "5to15k": [5000, 15000], gt15k: [15000, Infinity] }
const WHERE_WORDS: Record<string, RegExp> = {
  whole_house: /soften|whole|house|tank/i,
  shower: /shower|bath/i,
  kitchen: /tap|kitchen|faucet|drink/i,
  appliances: /soften|washing|appliance|geyser|heater/i,
}

/** Up to 3 aqua products: settings map (problem + where → categories), then name match, then any priced product. */
export function pickAqua(products: DivisionProduct[], settings: ChatbotSettings, problems: string[], where: string, budget: string): ChatProduct[] {
  const handles = new Set(
    settings.aqua_map
      .filter((r) => (r.problem === "any" || problems.includes(r.problem)) && (r.where === "any" || r.where === where))
      .flatMap((r) => r.category_handles),
  )
  const [lo, hi] = BUDGET[budget] ?? [0, Infinity]
  const inBudget = (p: DivisionProduct) => p.price === null || (p.price >= lo && p.price <= hi)
  const byBudget = (list: DivisionProduct[]) => [...list.filter(inBudget), ...list.filter((p) => !inBudget(p))]

  const mapped = products.filter((p) => p.category && handles.has(p.category.handle))
  const words = WHERE_WORDS[where]
  const named = words ? products.filter((p) => words.test(`${p.title} ${p.category?.name ?? ""}`)) : []
  const fallback = products.filter((p) => p.price !== null)

  const out: DivisionProduct[] = []
  for (const p of [...byBudget(mapped), ...byBudget(named), ...byBudget(fallback)]) {
    if (!out.includes(p)) out.push(p)
    if (out.length === 3) break
  }
  return out.map((p) => toChatProduct(p))
}

export function makeRecommenders(container: MedusaContainer, settings: ChatbotSettings) {
  return {
    recommendSolar: async (kw: number) => pickSolar(await catalog(container, "solar"), kw),
    recommendAqua: async (problems: string[], where: string, budget: string) => pickAqua(await catalog(container, "aqua"), settings, problems, where, budget),
    searchProducts: async (q: string) => {
      const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1)
      if (!words.length) return []
      const all = [...(await catalog(container, "aqua")), ...(await catalog(container, "solar"))]
      return all
        .map((p) => ({ p, hits: words.filter((w) => p.title.toLowerCase().includes(w)).length }))
        .filter((x) => x.hits > 0)
        .sort((x, y) => y.hits - x.hits)
        .slice(0, 5)
        .map((x) => toChatProduct(x.p))
    },
  }
}

/** One published product by handle (product-page chat). */
export async function productByHandle(container: MedusaContainer, handle: string) {
  for (const division of ["solar", "aqua"] as Division[]) {
    const p = (await catalog(container, division)).find((x) => x.handle === handle)
    if (p) return { handle: p.handle, title: p.title, division: p.division, price: p.price }
  }
  return null
}

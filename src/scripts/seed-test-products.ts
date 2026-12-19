import type { ExecArgs } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createDivisionCategory,
  createDivisionProduct,
  getDivisionCategories,
  type Division,
  type NewDivisionProduct,
} from "../lib/divisions"

/**
 * TEST products for local development (chat recommendations, shop pages).
 *   npm run seed:test-products
 * Refuses to run unless DATABASE_URL points to localhost. NEVER run it on production.
 * Safe to run twice: existing categories and products (same title) are skipped.
 */

type Item = NewDivisionProduct & { category: string }

const TEST_PRODUCTS: Record<Division, Item[]> = {
  solar: [
    { category: "Solar kits", title: "TEST 1 kW On-Grid Solar Kit", price: 75000, specs: { capacity: 1, panel_count: 2, panel_wattage: 540, phase: "Single phase", warranty_years: 25, installation_included: true } },
    { category: "Solar kits", title: "TEST 3 kW On-Grid Solar Kit", price: 185000, specs: { capacity: 3, panel_count: 6, panel_wattage: 540, phase: "Single phase", warranty_years: 25, installation_included: true } },
    { category: "Solar kits", title: "TEST 5 kW On-Grid Solar Kit", price: 290000, specs: { capacity: 5, panel_count: 10, panel_wattage: 540, phase: "Three phase", warranty_years: 25, installation_included: true } },
    { category: "Solar kits", title: "TEST 10 kW On-Grid Solar Kit", price: 540000, specs: { capacity: 10, panel_count: 19, panel_wattage: 540, phase: "Three phase", warranty_years: 25, installation_included: true } },
    { category: "Inverters", title: "TEST 3 kW On-Grid Inverter", price: 32000, specs: { capacity: 3, phase: "Single phase", inverter_brand: "Test brand", warranty_years: 5 } },
    { category: "Inverters", title: "TEST 5 kW Hybrid Inverter", price: 68000, specs: { capacity: 5, phase: "Single phase", inverter_brand: "Test brand", warranty_years: 5 } },
  ],
  aqua: [
    { category: "Shower filters", title: "TEST Shower Filter Basic", price: 1499, stock: 50, specs: { stages: "3-stage", filter_life: "6 months", warranty: "6 months" } },
    { category: "Shower filters", title: "TEST Shower Filter Pro", price: 2999, stock: 30, specs: { stages: "15-stage", filter_life: "8 months", warranty: "1 year" } },
    { category: "Water softeners", title: "TEST Whole House Water Softener", price: 24999, stock: 10, specs: { stages: "Resin softener", connection_size: "1 inch", warranty: "1 year" } },
    { category: "Water softeners", title: "TEST Compact Softener for Washing Machine", price: 4999, stock: 20, specs: { stages: "Polyphosphate", connection_size: "3/4 inch", warranty: "6 months" } },
    { category: "Tap filters", title: "TEST Kitchen Tap Filter", price: 899, stock: 80, specs: { stages: "2-stage", filter_life: "3 months", warranty: "3 months" } },
    { category: "Cartridges", title: "TEST Shower Filter Replacement Cartridge", price: 699, stock: 100, specs: { filter_life: "6 months" } },
  ],
}

export function assertLocalDatabase(url: string | undefined) {
  let host = ""
  try {
    host = new URL(url ?? "").hostname
  } catch {
    // fall through
  }
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("seed-test-products only runs against a localhost DATABASE_URL. Refusing to touch this database.")
  }
}

export default async function seedTestProducts({ container }: ExecArgs) {
  assertLocalDatabase(process.env.DATABASE_URL)
  const logger = container.resolve("logger")
  const productModule = container.resolve(Modules.PRODUCT)

  for (const division of Object.keys(TEST_PRODUCTS) as Division[]) {
    for (const item of TEST_PRODUCTS[division]) {
      let { categories } = await getDivisionCategories(container, division)
      let category = categories.find((c) => c.name === item.category)
      if (!category) {
        await createDivisionCategory(container, division, { name: item.category })
        ;({ categories } = await getDivisionCategories(container, division))
        category = categories.find((c) => c.name === item.category)
      }
      const [existing] = await productModule.listProducts({ title: item.title }, { select: ["id"], take: 1 })
      if (existing) {
        logger.info(`skip (exists): ${item.title}`)
        continue
      }
      const { category: _c, ...product } = item
      await createDivisionProduct(container, division, { ...product, category_id: category?.id, status: "published" })
      logger.info(`created: ${item.title}`)
    }
  }
  logger.info("Test products ready.")
}

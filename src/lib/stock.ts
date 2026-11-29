import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createAndLinkProductOptionsToProductWorkflow,
  createInventoryLevelsWorkflow,
  createProductVariantsWorkflow,
  deleteProductVariantsWorkflow,
  updateInventoryLevelsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows"

/**
 * Stock and price per variant (one variant per size), as edited in the admin's
 * "Price & Stock" box and the "In stock" column when creating a product.
 *
 * "Stock" is the number still available to buy: what is on the shelf minus
 * what open orders have reserved. Medusa reserves a piece when an order is
 * placed, so the number goes down by itself. null = stock is not tracked
 * (the variant never sells out).
 *
 * The store has one stock location ("Ecozynth Warehouse"), linked to the
 * website's sales channel; all stock is kept there.
 */

const CURRENCY = "inr"

type Level = { id: string; location_id: string; stocked_quantity: number; reserved_quantity: number }
type VariantRow = {
  id: string
  title: string
  product_id: string
  variant_rank?: number
  manage_inventory: boolean
  inventory_items?: { inventory_item_id: string; inventory?: { location_levels?: Level[] } }[]
  price_set?: { prices?: { id: string; amount: number; currency_code: string; rules_count?: number }[] }
}

const VARIANT_FIELDS = [
  "id",
  "title",
  "product_id",
  "variant_rank",
  "manage_inventory",
  "inventory_items.inventory_item_id",
  "inventory_items.inventory.location_levels.id",
  "inventory_items.inventory.location_levels.location_id",
  "inventory_items.inventory.location_levels.stocked_quantity",
  "inventory_items.inventory.location_levels.reserved_quantity",
  "price_set.prices.id",
  "price_set.prices.amount",
  "price_set.prices.currency_code",
  "price_set.prices.rules_count",
]

async function loadVariants(container: MedusaContainer, filters: Record<string, unknown>) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product_variant", fields: VARIANT_FIELDS, filters })
  return (data as unknown as VariantRow[]).sort((a, b) => (a.variant_rank ?? 0) - (b.variant_rank ?? 0))
}

async function stockLocationId(container: MedusaContainer) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "stock_location", fields: ["id"] })
  if (!data.length) throw new Error("No stock location is set up (run src/scripts/setup-checkout.ts).")
  return data[0].id as string
}

const levelAt = (v: VariantRow, locationId: string) =>
  v.inventory_items?.[0]?.inventory?.location_levels?.find((l) => l.location_id === locationId)

/** Available pieces (null = not tracked) */
function available(v: VariantRow, locationId: string): number | null {
  if (!v.manage_inventory) return null
  const level = levelAt(v, locationId)
  if (!level) return 0
  return Math.max(0, Number(level.stocked_quantity ?? 0) - Number(level.reserved_quantity ?? 0))
}

/** The single INR price that applies to everyone (not a region- or rule-specific one) */
const basePrice = (v: VariantRow) =>
  v.price_set?.prices?.find((p) => p.currency_code === CURRENCY && !p.rules_count) ??
  v.price_set?.prices?.find((p) => p.currency_code === CURRENCY)

export type VariantPriceStock = { id: string; title: string; price: number | null; stock: number | null }

export async function getPriceStock(container: MedusaContainer, productId: string): Promise<VariantPriceStock[]> {
  const [variants, locationId] = await Promise.all([
    loadVariants(container, { product_id: productId }),
    stockLocationId(container),
  ])
  return variants.map((v) => ({
    id: v.id,
    title: v.title,
    price: basePrice(v)?.amount ?? null,
    stock: available(v, locationId),
  }))
}

/**
 * Price and stock for many products at once (product lists), in variant order.
 * Works before a stock location exists: tracked stock then reads as 0.
 */
export async function getPriceStockForProducts(
  container: MedusaContainer,
  productIds: string[]
): Promise<Map<string, VariantPriceStock[]>> {
  const out = new Map<string, VariantPriceStock[]>()
  if (!productIds.length) return out
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [variants, { data: locations }] = await Promise.all([
    loadVariants(container, { product_id: productIds }),
    query.graph({ entity: "stock_location", fields: ["id"] }),
  ])
  const locationId = (locations[0]?.id as string | undefined) ?? ""
  for (const v of variants) {
    const list = out.get(v.product_id) ?? []
    list.push({ id: v.id, title: v.title, price: basePrice(v)?.amount ?? null, stock: available(v, locationId) })
    out.set(v.product_id, list)
  }
  return out
}

/**
 * Sets the INR price of each variant. Leaves one price per variant, so the
 * same price applies on the website for every region.
 */
export async function setPrices(container: MedusaContainer, entries: { variant_id: string; price: number }[]) {
  if (!entries.length) return
  const variants = await loadVariants(container, { id: entries.map((e) => e.variant_id) })
  await updateProductVariantsWorkflow(container).run({
    input: {
      product_variants: entries.map((e) => {
        const existing = basePrice(variants.find((v) => v.id === e.variant_id)!)
        return {
          id: e.variant_id,
          prices: [{ ...(existing ? { id: existing.id } : {}), amount: e.price, currency_code: CURRENCY }],
        }
      }),
    },
  })
}

/**
 * Sets how many pieces of each variant are available. quantity null turns
 * stock tracking off for that variant.
 */
export async function setStock(container: MedusaContainer, entries: { variant_id: string; quantity: number | null }[]) {
  if (!entries.length) return
  const ids = entries.map((e) => e.variant_id)
  let variants = await loadVariants(container, { id: ids })
  const byId = () => new Map(variants.map((v) => [v.id, v]))

  // Not tracked any more
  const untrack = entries
    .filter((e) => e.quantity === null && byId().get(e.variant_id)?.manage_inventory)
    .map((e) => e.variant_id)
  if (untrack.length) {
    await updateProductVariantsWorkflow(container).run({
      input: { selector: { id: untrack }, update: { manage_inventory: false } },
    })
  }

  // Tracked: turning tracking on makes Medusa create the inventory item
  const tracked = entries.filter((e): e is { variant_id: string; quantity: number } => e.quantity !== null)
  const needsItem = tracked
    .filter((e) => {
      const v = byId().get(e.variant_id)
      return !v?.manage_inventory || !v.inventory_items?.length
    })
    .map((e) => e.variant_id)
  if (needsItem.length) {
    await updateProductVariantsWorkflow(container).run({
      input: { selector: { id: needsItem }, update: { manage_inventory: true } },
    })
    variants = await loadVariants(container, { id: ids })
  }
  if (!tracked.length) return

  const locationId = await stockLocationId(container)
  const creates: { inventory_item_id: string; location_id: string; stocked_quantity: number }[] = []
  const updates: { inventory_item_id: string; location_id: string; stocked_quantity: number }[] = []
  for (const e of tracked) {
    const v = byId().get(e.variant_id)
    const itemId = v?.inventory_items?.[0]?.inventory_item_id
    if (!v || !itemId) throw new Error(`Could not set up stock for variant ${e.variant_id}.`)
    const level = levelAt(v, locationId)
    if (level) {
      // Keep pieces reserved by open orders on the shelf, on top of the new available number
      updates.push({ inventory_item_id: itemId, location_id: locationId, stocked_quantity: e.quantity + Number(level.reserved_quantity ?? 0) })
    } else {
      creates.push({ inventory_item_id: itemId, location_id: locationId, stocked_quantity: e.quantity })
    }
  }
  if (creates.length) await createInventoryLevelsWorkflow(container).run({ input: { inventory_levels: creates } })
  if (updates.length) await updateInventoryLevelsWorkflow(container).run({ input: { updates } })
}

const SIZE_OPTION = "Size"

/**
 * Adds, renames and removes sizes so the product ends up with exactly the
 * given list. Rows with an id are existing sizes (renamed if the title
 * changed); rows without one are new sizes. Sizes not in the list are deleted.
 * Returns the variant id for every row, in the same order.
 *
 * Every size is a value of the product's own "Size" option plus one variant.
 * Medusa only lets a variant use values that are linked to the product, so
 * new values are created and linked first, and unused ones unlinked last.
 */
export async function saveSizes(
  container: MedusaContainer,
  productId: string,
  rows: { id?: string; title: string; price: number }[]
): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "options.id", "options.title", "options.values.id", "options.values.value", "variants.id", "variants.title"],
    filters: { id: productId },
  })
  const product = data[0] as any
  if (!product) throw new Error("Product not found.")
  const option = (product.options ?? []).find((o: any) => o.title === SIZE_OPTION)
  const variants: { id: string; title: string }[] = product.variants ?? []

  const renames = rows.filter((r) => r.id && variants.find((v) => v.id === r.id)?.title !== r.title)
  const creates = rows.filter((r) => !r.id)
  const deletes = variants.filter((v) => !rows.some((r) => r.id === v.id)).map((v) => v.id)
  if (!renames.length && !creates.length && !deletes.length) return rows.map((r) => r.id!)
  if (!option) {
    throw new Error("This product has no sizes, so sizes can't be added, renamed or removed here.")
  }

  // 1. New size values, linked to this product
  const existingValues: { id: string; value: string }[] = option.values ?? []
  const newValues = [...new Set([...renames, ...creates].map((r) => r.title))].filter(
    (title) => !existingValues.some((v) => v.value === title)
  )
  if (newValues.length) {
    await createAndLinkProductOptionsToProductWorkflow(container).run({
      input: { product_id: productId, update: [{ product_option_id: option.id, add: newValues.map((value) => ({ value })) }] },
    })
  }

  // 2. Renamed sizes
  if (renames.length) {
    await updateProductVariantsWorkflow(container).run({
      input: {
        product_variants: renames.map((r) => ({ id: r.id!, title: r.title, options: { [SIZE_OPTION]: r.title } })),
      },
    })
  }

  // 3. New sizes (stock is set afterwards, like for the other sizes)
  const ids = rows.map((r) => r.id ?? "")
  if (creates.length) {
    const { result } = await createProductVariantsWorkflow(container).run({
      input: {
        product_variants: creates.map((r) => ({
          product_id: productId,
          title: r.title,
          options: { [SIZE_OPTION]: r.title },
          manage_inventory: false,
          allow_backorder: false,
          prices: [{ amount: r.price, currency_code: CURRENCY }],
        })),
      },
    })
    rows.forEach((r, i) => {
      if (!r.id) ids[i] = (result as { id: string; title: string }[]).find((v) => v.title === r.title)!.id
    })
  }

  // 4. Removed sizes
  if (deletes.length) {
    await deleteProductVariantsWorkflow(container).run({ input: { ids: deletes } })
  }

  // 5. Unlink size values no size uses any more
  const used = new Set(rows.map((r) => r.title))
  const unused = existingValues.filter((v) => !used.has(v.value)).map((v) => v.id)
  if (unused.length) {
    await createAndLinkProductOptionsToProductWorkflow(container).run({
      input: { product_id: productId, update: [{ product_option_id: option.id, remove: unused }] },
    })
  }
  return ids
}

/** True when the product has a "Size" option (shirts, kurtas); false for one-size products (veshtis) */
export async function hasSizes(container: MedusaContainer, productId: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product", fields: ["options.title"], filters: { id: productId } })
  return ((data[0] as any)?.options ?? []).some((o: any) => o.title === SIZE_OPTION)
}

/**
 * Cart items that no longer have enough stock, e.g. ["KURINJI (M)"].
 * Checked before taking a payment so nobody pays for a sold-out piece.
 */
export async function soldOutCartItems(container: MedusaContainer, cartId: string): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    fields: ["id", "items.quantity", "items.variant_id", "items.product_title", "items.variant_title"],
    filters: { id: cartId },
  })
  const items = ((data[0] as any)?.items ?? []).filter((i: any) => i?.variant_id)
  if (!items.length) return []

  const [variants, locationId] = await Promise.all([
    loadVariants(container, { id: [...new Set(items.map((i: any) => i.variant_id))] }),
    stockLocationId(container),
  ])
  const wanted = new Map<string, number>()
  for (const i of items) wanted.set(i.variant_id, (wanted.get(i.variant_id) ?? 0) + Number(i.quantity ?? 0))

  const soldOut: string[] = []
  for (const [variantId, qty] of wanted) {
    const v = variants.find((x) => x.id === variantId)
    const left = v ? available(v, locationId) : null
    if (left !== null && left < qty) {
      const item = items.find((i: any) => i.variant_id === variantId)
      const size = item?.variant_title && !/default/i.test(item.variant_title) ? ` (${item.variant_title})` : ""
      soldOut.push(`${item?.product_title ?? "An item"}${size}`)
    }
  }
  return soldOut
}

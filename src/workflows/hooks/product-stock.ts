import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import { setStock } from "../../lib/stock"

/**
 * "In stock" column of the admin's Create product form: the form sends
 * additional_data.ecozynth_stock = [{ title: "M", quantity: 2 }, ...] (one entry
 * per size that has a number). Once the product exists, put that stock on
 * the matching variants.
 */
createProductsWorkflow.hooks.productsCreated(async ({ products, additional_data }, { container }) => {
  const stock = (additional_data as { ecozynth_stock?: { title: string; quantity: number }[] } | undefined)?.ecozynth_stock
  if (!stock?.length || products.length !== 1) return

  const entries = (products[0].variants ?? []).flatMap((variant) => {
    const match = stock.find((s) => s.title === variant.title)
    return match ? [{ variant_id: variant.id, quantity: match.quantity }] : []
  })
  await setStock(container, entries)
})

import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createRegionsWorkflow, updateStoresWorkflow } from "@medusajs/medusa/core-flows"
import { ensureDivisionRoots } from "../lib/divisions"

/**
 * One-time store setup for Ecozynth (no sample products):
 *  - INR as the store's default currency
 *  - an "India" region in INR
 *  - the "Aqua" and "Solar" top-level categories
 *
 * Run with:  npm run seed    (then: npx medusa exec ./src/scripts/setup-checkout.ts)
 * Safe to run again: anything that already exists is kept.
 */
export default async function seed({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const storeModule = container.resolve(Modules.STORE)

  // 1. INR as default currency
  const [store] = await storeModule.listStores({}, { relations: ["supported_currencies"] })
  const hasInrDefault = store.supported_currencies?.some((c) => c.currency_code === "inr" && c.is_default)
  if (!hasInrDefault) {
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: store.id },
        update: { supported_currencies: [{ currency_code: "inr", is_default: true, is_tax_inclusive: true }] },
      },
    })
    logger.info("Store currency set to INR.")
  }

  // 2. India region
  const { data: regions } = await query.graph({ entity: "region", fields: ["id"], filters: { currency_code: "inr" } })
  if (!regions.length) {
    await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: "India",
            currency_code: "inr",
            countries: ["in"],
            payment_providers: ["pp_system_default"],
            is_tax_inclusive: true,
          },
        ],
      },
    })
    logger.info('Created region "India" (INR).')
  }

  // 3. Aqua and Solar top-level categories
  await ensureDivisionRoots(container)
  logger.info("Store setup done.")
}

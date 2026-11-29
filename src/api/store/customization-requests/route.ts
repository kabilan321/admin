import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CUSTOMIZATION_MODULE } from "../../../modules/customization"
import type CustomizationModuleService from "../../../modules/customization/service"
import { parseCustomization, tooManyRequests, visitor } from "../../../lib/customization"

/**
 * POST /store/customization-requests
 *   { garment, material, material_other?, collar, sleeve, size, measurements,
 *     notes?, name, email, phone }
 *
 * Saves a "Customize Your Own Saree" request; it shows up in the admin under
 * Products → Customization requests.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { data, error } = parseCustomization(req.body)
  if (!data) return res.status(400).json({ message: error })
  // Only complete requests count towards the limit
  if (tooManyRequests(`request:${visitor(req)}`, 5, 60 * 60 * 1000)) {
    return res.status(429).json({ message: "Too many requests. Please try again later or message us on WhatsApp." })
  }

  const service = req.scope.resolve<CustomizationModuleService>(CUSTOMIZATION_MODULE)
  const request = await service.createCustomizationRequests(data)
  res.json({ id: request.id })
}

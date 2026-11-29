import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CUSTOMIZATION_MODULE } from "../../../../modules/customization"
import type CustomizationModuleService from "../../../../modules/customization/service"

const STATUSES = ["pending", "accepted", "cancelled"] as const

/**
 * POST /admin/customization-requests/:id  { status: "accepted" | "cancelled" | "pending" }
 *
 * Accept (✓) or cancel a request. Emailing the customer about it will be
 * added later (Resend).
 */
export async function POST(req: AuthenticatedMedusaRequest<{ status?: unknown }>, res: MedusaResponse) {
  const status = req.body?.status as (typeof STATUSES)[number]
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ message: "Status must be accepted, cancelled or pending." })
  }
  const service = req.scope.resolve<CustomizationModuleService>(CUSTOMIZATION_MODULE)
  await service.retrieveCustomizationRequest(req.params.id) // 404 if it doesn't exist
  const request = await service.updateCustomizationRequests({ id: req.params.id, status })
  res.json({ customization_request: request })
}

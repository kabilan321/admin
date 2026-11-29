import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CUSTOMIZATION_MODULE } from "../../../modules/customization"
import type CustomizationModuleService from "../../../modules/customization/service"

const STATUSES = ["pending", "accepted", "cancelled"]

/**
 * GET /admin/customization-requests?status=pending
 * Newest first. Used by the admin page Products → Customization requests.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const status = String(req.query.status ?? "")
  const service = req.scope.resolve<CustomizationModuleService>(CUSTOMIZATION_MODULE)
  const [requests, count] = await service.listAndCountCustomizationRequests(
    STATUSES.includes(status) ? { status: status as "pending" } : {},
    { order: { created_at: "DESC" }, take: 200 }
  )
  res.json({ customization_requests: requests, count })
}

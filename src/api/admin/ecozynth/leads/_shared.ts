import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import type { LeadFilters } from "../../../../lib/leads"
import type { AdminLeadListQueryType } from "../../../../lib/lead-validators"

/** 404 for a missing lead, 400 for bad data, otherwise a logged 500. */
export function sendLeadError(req: MedusaRequest, res: MedusaResponse, error: unknown) {
  if (error instanceof MedusaError) {
    if (error.type === MedusaError.Types.NOT_FOUND) return res.status(404).json({ message: "Lead not found." })
    if (error.type === MedusaError.Types.INVALID_DATA) return res.status(400).json({ message: error.message })
  }
  req.scope.resolve("logger").error(`[leads] ${error instanceof Error ? error.message : "unknown error"}`)
  res.status(500).json({ message: "Something went wrong. Please try again." })
}

export const actorId = (req: MedusaRequest): string | null =>
  (req as MedusaRequest & { auth_context?: { actor_id?: string } }).auth_context?.actor_id ?? null

/** Query → filters. Dates are India days: from 00:00 to 23:59:59 IST. */
export function filtersFromQuery(q: AdminLeadListQueryType): LeadFilters {
  return {
    status: q.status as LeadFilters["status"],
    type: q.type,
    division: q.division,
    temperature: q.temperature,
    source: q.source,
    q: q.q,
    assigned_to: q.assigned_to,
    from: q.from ? new Date(`${q.from}T00:00:00+05:30`) : undefined,
    to: q.to ? new Date(`${q.to}T23:59:59.999+05:30`) : undefined,
  }
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getLeadWithActivities, leadService, updateLead } from "../../../../../lib/leads"
import { AdminUpdateLeadSchema, firstIssue } from "../../../../../lib/lead-validators"
import { actorId, sendLeadError } from "../_shared"

/** GET /admin/ecozynth/leads/:id : lead + activity timeline (newest first). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.json(await getLeadWithActivities(req.scope, req.params.id))
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

/** POST /admin/ecozynth/leads/:id : status, assignee, follow-up date, contact fields. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AdminUpdateLeadSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  try {
    const lead = await updateLead(req.scope, req.params.id, parsed.data, actorId(req))
    res.json({ lead })
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

/** DELETE /admin/ecozynth/leads/:id : soft delete (can be restored in the database). */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  try {
    const service = leadService(req.scope)
    await service.retrieveLead(req.params.id)
    await service.softDeleteLeads(req.params.id)
    res.json({ id: req.params.id, object: "lead", deleted: true })
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

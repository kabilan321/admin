import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { addLeadNote, getLeadWithActivities } from "../../../../../../lib/leads"
import { AdminNoteSchema, firstIssue } from "../../../../../../lib/lead-validators"
import { actorId, sendLeadError } from "../../_shared"

/** POST /admin/ecozynth/leads/:id/notes { note } */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AdminNoteSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  try {
    await addLeadNote(req.scope, req.params.id, parsed.data.note, actorId(req))
    res.status(201).json(await getLeadWithActivities(req.scope, req.params.id))
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { markLeadContacted } from "../../../../../../lib/leads"
import { AdminContactedSchema, firstIssue } from "../../../../../../lib/lead-validators"
import { actorId, sendLeadError } from "../../_shared"

/** POST /admin/ecozynth/leads/:id/contacted { via: "whatsapp" | "call" } : new → contacted. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AdminContactedSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  try {
    res.json({ lead: await markLeadContacted(req.scope, req.params.id, parsed.data.via, actorId(req)) })
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

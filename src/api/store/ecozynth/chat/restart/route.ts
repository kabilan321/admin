import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { firstIssue } from "../../../../../lib/lead-validators"
import { SessionOnlySchema, answer } from "../_shared"

/** POST /store/ecozynth/chat/restart { session_id } */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = SessionOnlySchema.safeParse(req.body ?? {})
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  return answer(req, res, parsed.data.session_id, "__restart")
}

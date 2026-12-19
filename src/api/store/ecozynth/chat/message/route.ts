import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { firstIssue } from "../../../../../lib/lead-validators"
import { MessageSchema, answer } from "../_shared"

/** POST /store/ecozynth/chat/message { session_id, value } (option id, typed text, or a list for multi-select) */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = MessageSchema.safeParse(req.body ?? {})
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  return answer(req, res, parsed.data.session_id, parsed.data.value)
}

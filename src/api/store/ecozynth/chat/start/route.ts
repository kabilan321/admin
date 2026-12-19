import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { firstIssue } from "../../../../../lib/lead-validators"
import { getChatbotSettings } from "../../../../../lib/chatbot-settings"
import { webStart } from "../../../../../lib/chat/service"
import { StartSchema, chatError, requestInfo } from "../_shared"

/** POST /store/ecozynth/chat/start { session_id?, entry, context?: { product_handle?, page? }, tracking? } */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = StartSchema.safeParse(req.body ?? {})
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  try {
    if (!(await getChatbotSettings(req.scope)).enabled) return res.status(404).json({ message: "Chat is turned off.", code: "chat_disabled" })
    const b = parsed.data
    const tracking = b.tracking ? Object.fromEntries(Object.entries(b.tracking).map(([k, v]) => [k, v ?? null])) : null
    res.json(await webStart(req.scope, { session_id: b.session_id, entry: b.entry, product_handle: b.context?.product_handle, page: b.context?.page, tracking }, requestInfo(req)))
  } catch (e) {
    chatError(req, res, e)
  }
}

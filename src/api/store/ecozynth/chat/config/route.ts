import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getChatbotSettings } from "../../../../../lib/chatbot-settings"
import { hoursSummary, isOpenNow, nextOpening } from "../../../../../lib/chat/hours"
import { MENU_OPTIONS } from "../../../../../lib/chat/flows"

/** GET /store/ecozynth/chat/config : public chat settings (no secrets). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const s = await getChatbotSettings(req.scope)
    res.setHeader("Cache-Control", "public, max-age=60")
    res.json({
      enabled: s.enabled,
      bot_name: s.bot_name,
      greeting: s.welcome,
      avatar_url: s.avatar_url,
      whatsapp_number: s.whatsapp_number,
      call_number: s.call_number,
      office_hours: s.office_hours,
      hours_text: hoursSummary(s.office_hours),
      is_open_now: isOpenNow(s.office_hours),
      next_opening: nextOpening(s.office_hours),
      proactive: s.proactive,
      quick_replies: MENU_OPTIONS.map(({ id, label }) => ({ id, label })),
    })
  } catch (e) {
    req.scope.resolve("logger").error(`[chat] config: ${e instanceof Error ? e.message : "unknown"}`)
    res.status(500).json({ message: "Chat settings are not available." })
  }
}

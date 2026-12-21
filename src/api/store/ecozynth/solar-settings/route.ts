import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getChatbotSettings } from "../../../../lib/chatbot-settings"

/** GET /store/ecozynth/solar-settings : the solar calculator values (fixed in src/lib/chatbot-settings.ts). Public, no secrets. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const s = await getChatbotSettings(req.scope)
    res.setHeader("Cache-Control", "public, max-age=60")
    res.json({ solar: s.solar })
  } catch (e) {
    req.scope.resolve("logger").error(`[solar] settings: ${e instanceof Error ? e.message : "unknown"}`)
    res.status(500).json({ message: "Solar settings are not available." })
  }
}

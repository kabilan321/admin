import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ChatbotSettingsSchema, DEFAULT_CHATBOT_SETTINGS, getChatbotSettings, saveChatbotSettings } from "../../../../lib/chatbot-settings"
import { firstIssue } from "../../../../lib/lead-validators"

/** GET /admin/ecozynth/chatbot-settings : { settings, defaults } */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.json({ settings: await getChatbotSettings(req.scope, true), defaults: DEFAULT_CHATBOT_SETTINGS })
  } catch (e) {
    req.scope.resolve("logger").error(`[chatbot-settings] ${e instanceof Error ? e.message : "unknown"}`)
    res.status(500).json({ message: "Could not load the chatbot settings." })
  }
}

/** POST /admin/ecozynth/chatbot-settings : the full settings object. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ChatbotSettingsSchema.safeParse(req.body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return res.status(400).json({ message: `${issue?.path.join(" › ") || "Settings"}: ${firstIssue(parsed.error)}` })
  }
  try {
    res.json({ settings: await saveChatbotSettings(req.scope, parsed.data) })
  } catch (e) {
    req.scope.resolve("logger").error(`[chatbot-settings] ${e instanceof Error ? e.message : "unknown"}`)
    res.status(500).json({ message: "Could not save the chatbot settings." })
  }
}

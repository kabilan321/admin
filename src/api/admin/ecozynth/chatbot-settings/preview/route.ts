import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { ChatbotSettingsSchema } from "../../../../../lib/chatbot-settings"
import { firstIssue } from "../../../../../lib/lead-validators"
import { calculateSolar } from "../../../../../lib/solar-calculator"

const PreviewSchema = z.object({
  bill: z.coerce.number().min(100).max(10_000_000),
  property: z.enum(["home", "business"]).default("home"),
  solar: ChatbotSettingsSchema.shape.solar,
})

/** POST /admin/ecozynth/chatbot-settings/preview { bill, property, solar } : estimate with unsaved values. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = PreviewSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  res.json({ estimate: calculateSolar(parsed.data.bill, parsed.data.property, parsed.data.solar) })
}

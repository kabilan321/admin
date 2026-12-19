import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { clientIpHash, shortUserAgent } from "../../../../lib/client-ip"
import { trackingSchema } from "../../../../lib/lead-validators"
import { webAnswer, type RequestInfo } from "../../../../lib/chat/service"

export const sessionId = z.string().regex(/^[a-f0-9]{32}$/, "Unknown chat session.")

export const StartSchema = z.object({
  session_id: sessionId.nullish(),
  entry: z.enum(["default", "product", "solar", "aqua", "service"]).default("default"),
  context: z
    .object({
      product_handle: z.string().trim().max(200).regex(/^[a-z0-9-]*$/i).nullish(),
      page: z.string().trim().max(300).nullish(),
    })
    .nullish(),
  tracking: trackingSchema,
})

export const MessageSchema = z.object({
  session_id: sessionId,
  value: z.union([z.string().max(2000), z.array(z.string().max(100)).max(10)]),
})

export const SessionOnlySchema = z.object({ session_id: sessionId })

export const requestInfo = (req: MedusaRequest): RequestInfo => ({ ip_hash: clientIpHash(req), user_agent: shortUserAgent(req) })

export function chatError(req: MedusaRequest, res: MedusaResponse, e: unknown) {
  req.scope.resolve("logger").error(`[chat] ${e instanceof Error ? e.message : "unknown error"}`)
  res.status(500).json({ message: "Sorry, the chat is having trouble. Please WhatsApp or call us." })
}

/** Shared body of /chat/message, /chat/back and /chat/restart. */
export async function answer(req: MedusaRequest, res: MedusaResponse, sessionIdValue: string, value: string | string[]) {
  try {
    const out = await webAnswer(req.scope, sessionIdValue, value, requestInfo(req))
    if (!out) return res.status(404).json({ message: "This chat has expired. Please start again.", code: "chat_expired" })
    res.json(out)
  } catch (e) {
    chatError(req, res, e)
  }
}

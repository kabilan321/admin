import type { MedusaContainer } from "@medusajs/framework/types"
import { cleanupExpiredSessions } from "../lib/chat/service"

/** Every night at 3:00: delete chat sessions with no message for 30 days (leads are kept). */
export default async function cleanupChatSessions(container: MedusaContainer) {
  const removed = await cleanupExpiredSessions(container)
  if (removed) container.resolve("logger").info(`[chat] removed ${removed} old chat session(s)`)
}

export const config = { name: "cleanup-chat-sessions", schedule: "0 3 * * *" }

import { randomBytes } from "crypto"
import type { MedusaContainer } from "@medusajs/framework/types"
import { getChatbotSettings, type ChatbotSettings } from "../chatbot-settings"
import { leadService, syncChatLead } from "../leads"
import { maskPhone } from "../lead-utils"
import { currentTurn, handleAnswer, startChat, type EngineEnv } from "./engine"
import { makeRecommenders, productByHandle } from "./recommend"
import type { ChatContext, ChatDeps, ChatEntry, ChatState, ChatTurn } from "./types"

/** Chat sessions in the database (chat_session) + the engine. */

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000

type SessionRow = {
  id: string
  channel: "web" | "whatsapp"
  external_id: string
  flow: string | null
  step: string | null
  answers: Record<string, unknown> | null
  lead_id: string | null
  handed_to_human: boolean
  expires_at: Date | null
  metadata: Record<string, unknown> | null
}

export type RequestInfo = { ip_hash: string | null; user_agent: string | null }

export const newSessionId = () => randomBytes(16).toString("hex")

export async function loadSession(container: MedusaContainer, channel: "web" | "whatsapp", externalId: string) {
  const [row] = (await leadService(container).listChatSessions({ channel, external_id: externalId }, { take: 1, order: { created_at: "DESC" } })) as unknown as SessionRow[]
  if (!row) return null
  if (row.expires_at && new Date(row.expires_at) < new Date()) return null
  const saved = (row.metadata?.state ?? null) as Omit<ChatState, "answers"> | null
  if (!saved || !row.flow || !row.step) return null
  const state: ChatState = { ...saved, flow: row.flow, step: row.step, answers: (row.answers ?? {}) as ChatState["answers"] }
  return { row, state }
}

export async function saveSession(container: MedusaContainer, channel: "web" | "whatsapp", externalId: string, state: ChatState, rowId: string | null) {
  const service = leadService(container)
  const now = new Date()
  const { answers, ...rest } = state
  const data = {
    channel,
    external_id: externalId,
    flow: state.flow,
    step: state.step,
    answers: answers as unknown as Record<string, unknown>,
    lead_id: state.lead_id ?? null,
    last_message_at: now,
    expires_at: new Date(now.getTime() + SESSION_TTL_MS),
    metadata: { state: rest } as unknown as Record<string, unknown>,
  }
  if (rowId) await service.updateChatSessions({ id: rowId, ...data })
  else await service.createChatSessions(data)
}

export function makeDeps(container: MedusaContainer, settings: ChatbotSettings, source: "website_chat" | "whatsapp", info: RequestInfo, state: () => ChatState): ChatDeps {
  return {
    ...makeRecommenders(container, settings),
    syncLead: async (sync, leadId, transcript) => {
      const s = state()
      const lead = await syncChatLead(container, leadId, {
        type: sync.plan.type,
        division: sync.plan.division,
        source,
        complete: sync.complete,
        transcript,
        data: {
          ...sync.data,
          whatsapp_opt_in: source === "whatsapp",
          tracking: { ...(s.context.tracking ?? {}), source_page: s.context.page ?? s.context.tracking?.source_page ?? null },
          ip_hash: info.ip_hash,
          user_agent: info.user_agent,
        },
      })
      container.resolve("logger").info(`[chat] lead ${lead.reference} ${sync.complete ? "completed" : "saved"} (${maskPhone(lead.phone)})`)
      return { id: lead.id, reference: lead.reference }
    },
  }
}

export type ChatReply = ChatTurn & { session_id: string; lead_reference: string | null; resumed?: boolean }

const reply = (sessionId: string, state: ChatState, turn: ChatTurn, extra: Partial<ChatReply> = {}): ChatReply => ({
  session_id: sessionId,
  ...turn,
  lead_reference: state.reference ?? null,
  ...extra,
})

/** Website: start a chat, or resume one (same session_id) after a refresh. */
export async function webStart(
  container: MedusaContainer,
  input: { session_id?: string | null; entry: ChatEntry; product_handle?: string | null; page?: string | null; tracking?: Record<string, string | null> | null },
  info: RequestInfo,
): Promise<ChatReply> {
  const settings = await getChatbotSettings(container)
  if (input.session_id) {
    const found = await loadSession(container, "web", input.session_id)
    if (found) {
      let live = found.state
      const env: EngineEnv = { settings, now: new Date(), deps: makeDeps(container, settings, "website_chat", info, () => live) }
      const { state, turn } = await currentTurn(found.state, env)
      live = state
      return reply(input.session_id, state, turn, { resumed: true })
    }
  }
  const product = input.product_handle ? await productByHandle(container, input.product_handle).catch(() => null) : null
  const context: ChatContext = { channel: "web", entry: input.entry, product, page: input.page ?? null, tracking: input.tracking ?? null }
  const sessionId = newSessionId()
  let live: ChatState | null = null
  const env: EngineEnv = { settings, now: new Date(), deps: makeDeps(container, settings, "website_chat", info, () => live as ChatState) }
  const { state, turn } = await startChat(context, env)
  live = state
  await saveSession(container, "web", sessionId, state, null)
  return reply(sessionId, state, turn)
}

/** Website: one answer, "__back" or "__restart". null = unknown/expired session. */
export async function webAnswer(container: MedusaContainer, sessionId: string, value: string | string[], info: RequestInfo): Promise<ChatReply | null> {
  const found = await loadSession(container, "web", sessionId)
  if (!found) return null
  const settings = await getChatbotSettings(container)
  let live = found.state
  const env: EngineEnv = { settings, now: new Date(), deps: makeDeps(container, settings, "website_chat", info, () => live) }
  const { state, turn } = await handleAnswer(found.state, value, env)
  live = state
  await saveSession(container, "web", sessionId, state, found.row.id)
  return reply(sessionId, state, turn)
}

/** Deletes sessions with no message for 30 days. Returns how many. */
export async function cleanupExpiredSessions(container: MedusaContainer, now = new Date()) {
  const service = leadService(container)
  const old = await service.listChatSessions({ last_message_at: { $lt: new Date(now.getTime() - SESSION_TTL_MS) } }, { select: ["id"], take: 5000 })
  if (old.length) await service.deleteChatSessions(old.map((s: { id: string }) => s.id))
  return old.length
}

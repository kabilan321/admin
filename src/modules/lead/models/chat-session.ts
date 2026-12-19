import { model } from "@medusajs/framework/utils"

/** One conversation with the chat engine (website chat or WhatsApp). */
export const ChatSession = model
  .define("chat_session", {
    id: model.id({ prefix: "chat" }).primaryKey(),
    channel: model.enum(["web", "whatsapp"]),
    /** Web session id or WhatsApp wa_id. */
    external_id: model.text(),
    flow: model.text().nullable(),
    step: model.text().nullable(),
    answers: model.json().nullable(),
    lead_id: model.text().nullable(),
    handed_to_human: model.boolean().default(false),
    last_message_at: model.dateTime().nullable(),
    expires_at: model.dateTime().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([{ on: ["channel", "external_id"] }])

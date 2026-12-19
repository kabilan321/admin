import { model } from "@medusajs/framework/utils"
import { LeadActivity } from "./lead-activity"

/**
 * A sales/support enquiry from the website (forms or chat), WhatsApp or the
 * admin. Values for the enums live in src/lib/lead-constants.ts.
 */
export const Lead = model
  .define("lead", {
    id: model.id({ prefix: "lead" }).primaryKey(),
    /** Human-friendly code shown to the customer, e.g. SQ-24F7K2. */
    reference: model.text().unique(),
    type: model.enum([
      "solar_quote",
      "site_survey",
      "contact",
      "water_test",
      "dealer",
      "bulk",
      "warranty",
      "service",
      "callback",
      "chatbot",
      "newsletter",
    ]),
    division: model.enum(["aqua", "solar", "both"]).nullable(),
    status: model
      .enum(["new", "contacted", "survey_booked", "quoted", "won", "lost", "spam"])
      .default("new"),
    score: model.number().default(0),
    temperature: model.enum(["hot", "warm", "cold"]).default("cold"),
    /** false while a chat is still collecting answers. */
    is_complete: model.boolean().default(true),

    name: model.text().nullable(),
    /** 10-digit Indian mobile number (no +91). */
    phone: model.text().nullable(),
    email: model.text().nullable(),
    city: model.text().nullable(),
    state: model.text().nullable(),
    pincode: model.text().nullable(),
    address: model.text().nullable(),
    message: model.text().nullable(),
    /** All answers as { key: { label, value } } so the admin can show them without code changes. */
    details: model.json().nullable(),

    product_id: model.text().nullable(),
    product_handle: model.text().nullable(),
    product_title: model.text().nullable(),

    monthly_bill: model.number().nullable(),
    estimated_kw: model.float().nullable(),
    estimated_savings_year: model.number().nullable(),

    /** The chosen day, stored as 00:00 UTC of that date. */
    preferred_date: model.dateTime().nullable(),
    preferred_slot: model.text().nullable(),

    source: model.enum(["website_form", "website_chat", "whatsapp", "admin_manual"]),
    source_page: model.text().nullable(),
    landing_page: model.text().nullable(),
    referrer: model.text().nullable(),
    utm_source: model.text().nullable(),
    utm_medium: model.text().nullable(),
    utm_campaign: model.text().nullable(),
    utm_term: model.text().nullable(),
    utm_content: model.text().nullable(),

    consent: model.boolean().default(false),
    consent_at: model.dateTime().nullable(),
    whatsapp_opt_in: model.boolean().default(false),

    /** Admin user id. */
    assigned_to: model.text().nullable(),
    next_follow_up_at: model.dateTime().nullable(),
    last_contacted_at: model.dateTime().nullable(),

    /** Chat messages: [{ from: "bot" | "user", text, at }] */
    transcript: model.json().nullable(),
    duplicate_count: model.number().default(0),

    /** sha256(IP + LEAD_IP_SALT). The raw IP is never stored. */
    ip_hash: model.text().nullable(),
    user_agent: model.text().nullable(),
    metadata: model.json().nullable(),

    activities: model.hasMany(() => LeadActivity, { mappedBy: "lead" }),
  })
  .indexes([
    { on: ["phone", "type"] },
    { on: ["status"] },
    { on: ["created_at"] },
  ])

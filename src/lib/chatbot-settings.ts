import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { DEFAULT_SOLAR_SETTINGS, type SolarSettings } from "./solar-calculator"

/**
 * Chatbot settings, edited on the admin "Chatbot" page and stored as JSON in
 * the store's metadata (same pattern as ecozynth_custom_fields).
 */
export const CHATBOT_METADATA_KEY = "ecozynth_chatbot_settings"

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const
export type Weekday = (typeof WEEKDAYS)[number]

export const AQUA_PROBLEMS = ["scaling", "hair_skin", "salty", "iron", "smell", "not_sure"] as const
export const AQUA_WHERE = ["whole_house", "shower", "kitchen", "appliances"] as const

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 09:30.")
const money = z.coerce.number().min(0).max(10_000_000)

export const ChatbotSettingsSchema = z.object({
  enabled: z.boolean(),
  bot_name: z.string().trim().min(1).max(40),
  welcome: z.string().trim().min(1).max(400),
  avatar_url: z.string().trim().url().max(500).nullable(),
  /** Digits with country code, e.g. 918296970769 */
  whatsapp_number: z.string().trim().regex(/^\d{10,15}$/, "WhatsApp number: digits only, with country code (91…)."),
  /** e.g. +918296970769 */
  call_number: z.string().trim().regex(/^\+?\d{10,15}$/, "Call number: digits only, may start with +."),
  timezone: z.literal("Asia/Kolkata"),
  office_hours: z.object(
    Object.fromEntries(WEEKDAYS.map((d) => [d, z.object({ open: time, close: time, closed: z.boolean() })])) as Record<
      Weekday,
      z.ZodObject<{ open: typeof time; close: typeof time; closed: z.ZodBoolean }>
    >,
  ),
  proactive: z.object({
    enabled: z.boolean(),
    delay_seconds: z.coerce.number().int().min(5).max(600),
    /** Paths where the nudge may show. "/product/*" matches all product pages. */
    pages: z.array(z.string().trim().regex(/^\/[\w\-/*]*$/).max(100)).max(30),
  }),
  faqs: z
    .array(
      z.object({
        id: z.string().trim().regex(/^[a-z0-9_-]{1,40}$/),
        question: z.string().trim().min(3).max(120),
        answer: z.string().trim().min(3).max(1000),
        keywords: z.array(z.string().trim().toLowerCase().min(2).max(30)).max(20),
        division: z.enum(["aqua", "solar", "both"]),
      }),
    )
    .max(30),
  solar: z.object(
    Object.fromEntries(Object.keys(DEFAULT_SOLAR_SETTINGS).map((k) => [k, money])) as Record<keyof SolarSettings, typeof money>,
  ),
  notify_emails: z.array(z.string().trim().toLowerCase().email()).max(10),
  aqua_map: z
    .array(
      z.object({
        problem: z.enum([...AQUA_PROBLEMS, "any"]),
        where: z.enum([...AQUA_WHERE, "any"]),
        category_handles: z.array(z.string().trim().regex(/^[a-z0-9-]+$/)).min(1).max(5),
      }),
    )
    .max(40),
})

export type ChatbotSettings = z.infer<typeof ChatbotSettingsSchema>
export type ChatFaq = ChatbotSettings["faqs"][number]

const day = (open: string, close: string, closed = false) => ({ open, close, closed })

export const DEFAULT_CHATBOT_SETTINGS: ChatbotSettings = {
  enabled: true,
  bot_name: "Eco Assistant",
  welcome: "Hi! I'm Eco Assistant from Ecozynth. I can estimate your solar savings, help with water problems, or connect you to our team. What would you like to do?",
  avatar_url: null,
  whatsapp_number: "918296970769",
  call_number: "+918296970769",
  timezone: "Asia/Kolkata",
  office_hours: {
    mon: day("09:30", "18:30"),
    tue: day("09:30", "18:30"),
    wed: day("09:30", "18:30"),
    thu: day("09:30", "18:30"),
    fri: day("09:30", "18:30"),
    sat: day("09:30", "18:30"),
    sun: day("09:30", "18:30", true),
  },
  proactive: {
    enabled: true,
    delay_seconds: 20,
    pages: ["/", "/solar", "/aqua", "/solar-calculator", "/solar-subsidy", "/filter-guide", "/product/*"],
  },
  faqs: [
    {
      id: "subsidy",
      question: "How much subsidy can I get?",
      answer: "Homes can get up to ₹78,000 under PM Surya Ghar: ₹30,000 per kW for the first 2 kW and ₹18,000 for the 3rd kW. We handle the paperwork for you. The subsidy comes to your bank account after installation and inspection.",
      keywords: ["subsidy", "surya", "ghar", "government", "pm"],
      division: "solar",
    },
    {
      id: "warranty",
      question: "What warranty do I get?",
      answer: "Solar panels come with a 25-year performance warranty from the maker, inverters usually 5–10 years, and we give a 5-year workmanship warranty on installation. Aqua products have a 6–12 month warranty depending on the product.",
      keywords: ["warranty", "guarantee", "years"],
      division: "both",
    },
    {
      id: "installation",
      question: "How long does installation take?",
      answer: "After the site survey and your go-ahead, a home solar system is usually installed in 1–3 days. Net-metering approval from the electricity board can take 2–6 weeks. Aqua products are installed within 2–3 days of delivery in Bengaluru.",
      keywords: ["installation", "install", "time", "days", "how long"],
      division: "both",
    },
    {
      id: "emi",
      question: "Can I pay in EMI?",
      answer: "Yes. Zero-cost EMI is available on many cards, or you can pay 20% upfront and the rest in easy EMIs. Terms and conditions apply.",
      keywords: ["emi", "loan", "instalment", "installment", "finance", "monthly payment"],
      division: "both",
    },
    {
      id: "net_metering",
      question: "What is net metering?",
      answer: "Net metering lets you send extra solar power to the grid. The electricity board counts it against what you use, so you only pay for the difference. We apply for it on your behalf.",
      keywords: ["net metering", "net meter", "grid", "export", "bescom"],
      division: "solar",
    },
    {
      id: "delivery",
      question: "How fast is delivery?",
      answer: "Aqua products ship in 3–5 working days across India, with free shipping on orders above ₹999. Solar systems are delivered and installed by our team after the site survey.",
      keywords: ["delivery", "shipping", "ship", "courier", "dispatch"],
      division: "both",
    },
  ],
  solar: { ...DEFAULT_SOLAR_SETTINGS },
  notify_emails: [],
  aqua_map: [
    { problem: "scaling", where: "whole_house", category_handles: ["automatic-water-softener"] },
    { problem: "scaling", where: "appliances", category_handles: ["automatic-water-softener"] },
    { problem: "any", where: "whole_house", category_handles: ["automatic-water-softener"] },
  ],
}

/** Saved settings on top of the defaults (new settings keys get their default). */
export function mergeWithDefaults(raw: unknown): ChatbotSettings {
  const saved = raw && typeof raw === "object" ? (raw as Partial<ChatbotSettings>) : {}
  const merged = {
    ...DEFAULT_CHATBOT_SETTINGS,
    ...saved,
    office_hours: { ...DEFAULT_CHATBOT_SETTINGS.office_hours, ...(saved.office_hours ?? {}) },
    proactive: { ...DEFAULT_CHATBOT_SETTINGS.proactive, ...(saved.proactive ?? {}) },
    solar: { ...DEFAULT_CHATBOT_SETTINGS.solar, ...(saved.solar ?? {}) },
  }
  const parsed = ChatbotSettingsSchema.safeParse(merged)
  return parsed.success ? parsed.data : DEFAULT_CHATBOT_SETTINGS
}

let cache: { at: number; value: ChatbotSettings } | null = null
const CACHE_MS = 30_000

export async function getChatbotSettings(container: MedusaContainer, fresh = false): Promise<ChatbotSettings> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value
  const storeModule = container.resolve(Modules.STORE)
  const [store] = await storeModule.listStores({}, { select: ["id", "metadata"] })
  let raw: unknown = store?.metadata?.[CHATBOT_METADATA_KEY]
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw)
    } catch {
      raw = null
    }
  }
  const value = mergeWithDefaults(raw)
  cache = { at: Date.now(), value }
  return value
}

export async function saveChatbotSettings(container: MedusaContainer, input: ChatbotSettings): Promise<ChatbotSettings> {
  const storeModule = container.resolve(Modules.STORE)
  const [store] = await storeModule.listStores({}, { select: ["id", "metadata"] })
  if (!store) throw new Error("No store found.")
  await storeModule.updateStores(store.id, {
    metadata: { ...(store.metadata ?? {}), [CHATBOT_METADATA_KEY]: JSON.stringify(input) },
  })
  cache = { at: Date.now(), value: input }
  return input
}

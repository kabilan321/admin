import type { ChatbotSettings } from "../chatbot-settings"
import type { LeadDivision, LeadType } from "../lead-constants"
import type { LeadDetails } from "../lead-utils"
import type { SolarEstimate } from "../solar-calculator"

/* ------------------------------------------------------------------ */
/* What the website / WhatsApp receive                                 */
/* ------------------------------------------------------------------ */

export type ChatOption = { id: string; label: string; keywords?: string[] }

export type ChatInput =
  | { type: "options"; options: ChatOption[]; multi?: boolean; allow_text?: boolean; placeholder?: string }
  | { type: "text"; placeholder?: string; min_length?: number; max_length?: number; skip_label?: string }
  | { type: "phone" }
  | { type: "email"; optional?: boolean }
  | { type: "pincode" }
  | { type: "number"; min: number; max: number; prefix?: string; placeholder?: string }
  /** min/max are YYYY-MM-DD (India time); Sundays are not allowed. suggestions = next working days. */
  | { type: "date"; min: string; max: string; disabled_weekdays: number[]; suggestions: ChatOption[] }
  | { type: "slot"; options: ChatOption[] }
  | { type: "consent"; text: string; policy_url: string }
  | { type: "none" }

export type ChatProduct = {
  handle: string
  title: string
  division: "aqua" | "solar"
  price: number | null
  thumbnail: string | null
  variant_id: string | null
  url: string
  note: string | null
}

export type BotMessage =
  | { type: "text"; text: string; links?: { label: string; url: string }[] }
  | { type: "estimate_card"; estimate: SolarEstimate; note: string }
  | { type: "product_cards"; products: ChatProduct[] }
  | { type: "summary"; title: string; rows: { label: string; value: string }[] }
  | { type: "handoff"; open: boolean; text: string; whatsapp_url: string; call_url: string }
  | { type: "success"; reference: string; title: string; next_steps: string[]; whatsapp_url: string }

export type ChatProgress = { step: number; total: number } | null

/** One reply of the engine. */
export type ChatTurn = {
  messages: BotMessage[]
  input: ChatInput
  progress: ChatProgress
  /** Shown under the input when the answer was not valid. */
  error?: string
  done: boolean
}

/* ------------------------------------------------------------------ */
/* Session state (stored in chat_session)                              */
/* ------------------------------------------------------------------ */

/** value: machine value; label: what the person chose/typed; q: the question (for summaries). */
export type Answer = { value: string; label: string; q?: string }

export type ChatEntry = "default" | "product" | "solar" | "aqua" | "service"

export type ChatContext = {
  channel: "web" | "whatsapp"
  entry: ChatEntry
  /** Known on WhatsApp (from the sender's number). */
  channel_phone?: string | null
  product?: { handle: string; title: string; division: "aqua" | "solar"; price: number | null } | null
  page?: string | null
  tracking?: Record<string, string | null> | null
}

export type ChatState = {
  flow: string
  step: string
  answers: Record<string, Answer>
  /** Snapshots for "Back". */
  history: { flow: string; step: string; answers: Record<string, Answer> }[]
  context: ChatContext
  lead_id?: string | null
  /** The flow the current lead belongs to (a new flow starts a new lead). */
  lead_flow?: string | null
  reference?: string | null
  completed?: boolean
  /** Temporary data for dynamic steps (e.g. product search results). */
  scratch?: Record<string, unknown>
  transcript: { from: "bot" | "user"; text: string; at: string }[]
}

/* ------------------------------------------------------------------ */
/* Flow definitions                                                    */
/* ------------------------------------------------------------------ */

/** Everything a step can look at. */
export type StepCtx = {
  state: ChatState
  settings: ChatbotSettings
  now: Date
  deps: ChatDeps
  /** First name, once known. */
  first: string
}

export type LeadPlan = {
  type: LeadType
  division: LeadDivision | null
}

export type Step = {
  id: string
  /** Messages shown when the step starts (the question is usually the last one). */
  say: (c: StepCtx) => BotMessage[] | Promise<BotMessage[]>
  input: ChatInput | ((c: StepCtx) => ChatInput | Promise<ChatInput>)
  /** Label used in the summary, admin answers and transcript. Omit to keep the answer out of the summary. */
  label?: string
  /** Skip this step (no question) when true. */
  skip?: (c: StepCtx) => boolean
  /** Extra check on a valid answer; return an error message to ask again. */
  validate?: (answer: Answer, c: StepCtx) => string | null
  /** Answering this step confirms the request (the lead becomes complete). */
  completes?: boolean
  /** Runs after a valid answer (may look things up and store them in state.scratch). */
  after?: (c: StepCtx) => void | Promise<void>
  /** Next step id in this flow, "flow:<id>" to switch flows, or "end". */
  next: string | ((c: StepCtx) => string)
}

export type Flow = {
  id: string
  title: string
  /** The lead this flow creates (null: no lead, e.g. FAQ). */
  lead: ((c: StepCtx) => LeadPlan | null) | null
  steps: Step[]
  /** Step ids counted in the progress bar. */
  progress?: string[]
}

/* ------------------------------------------------------------------ */
/* Things the engine needs from outside (database, catalog)            */
/* ------------------------------------------------------------------ */

export type ChatDeps = {
  recommendSolar: (kw: number) => Promise<ChatProduct[]>
  recommendAqua: (problems: string[], where: string, budget: string) => Promise<ChatProduct[]>
  searchProducts: (q: string) => Promise<ChatProduct[]>
  /** Creates or updates the chat's lead; returns its id and reference. */
  syncLead: (sync: LeadSync, leadId: string | null, transcript: ChatState["transcript"]) => Promise<{ id: string; reference: string }>
}

/** What the service should do with the lead after this turn. */
export type LeadSync = {
  plan: LeadPlan
  complete: boolean
  data: {
    name: string | null
    phone: string | null
    email: string | null
    city: string | null
    pincode: string | null
    address: string | null
    message: string | null
    monthly_bill: number | null
    estimated_kw: number | null
    estimated_savings_year: number | null
    preferred_date: Date | null
    preferred_slot: string | null
    consent: boolean
    product_handle: string | null
    details: LeadDetails
  }
}

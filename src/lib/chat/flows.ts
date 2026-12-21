import type { ChatbotSettings } from "../chatbot-settings"
import type { LeadDivision } from "../lead-constants"
import type { LeadDetails } from "../lead-utils"
import { calculateSolar, formatINR } from "../solar-calculator"
import { hoursSummary, isOpenNow, nextOpening } from "./hours"
import { dateInput } from "./inputs"
import type { BotMessage, ChatInput, ChatOption, ChatProduct, Flow, LeadPlan, LeadSync, Step, StepCtx } from "./types"

/** Callback promise shown after every chat request. Keep in step with CALLBACK_TIME on the website. */
export const CALLBACK_TIME = "within 24 hours"

/**
 * All chat conversations, as data. The same flows run on the website chat
 * and on WhatsApp. Question wording lives here.
 */

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

export const text = (t: string, links?: { label: string; url: string }[]): BotMessage => (links?.length ? { type: "text", text: t, links } : { type: "text", text: t })
export const a = (c: StepCtx, key: string) => c.state.answers[key]?.value ?? ""
const opt = (id: string, label: string, keywords?: string[]): ChatOption => (keywords ? { id, label, keywords } : { id, label })
const options = (list: ChatOption[], extra: Partial<Extract<ChatInput, { type: "options" }>> = {}): ChatInput => ({ type: "options", options: list, ...extra })

export const PRIVACY_URL = "/policies/privacy-policy"
export const waUrl = (settings: ChatbotSettings, message: string) => `https://wa.me/${settings.whatsapp_number}?text=${encodeURIComponent(message)}`
export const callUrl = (settings: ChatbotSettings) => `tel:${settings.call_number.startsWith("+") ? settings.call_number : `+${settings.call_number}`}`

/** Key answers as one line, for WhatsApp messages. */
export function answersLine(c: StepCtx, max = 6) {
  return Object.values(c.state.answers)
    .filter((x) => x.q && x.value && x.q !== "Consent" && x.q !== "Mobile")
    .slice(0, max)
    .map((x) => `${x.q}: ${x.label}`)
    .join("; ")
}

function handoffMessage(c: StepCtx): string {
  const flow = FLOWS[c.state.flow]
  const parts = [`Hi Ecozynth! I'm ${a(c, "name") || "chatting from your website"}.`]
  if (flow && flow.id !== "menu" && flow.id !== "human") parts.push(`I'm asking about: ${flow.title}.`)
  if (c.state.context.product) parts.push(`Product: ${c.state.context.product.title}.`)
  const line = answersLine(c)
  if (line) parts.push(line + ".")
  if (c.state.reference) parts.push(`My reference: ${c.state.reference}.`)
  return parts.join(" ")
}

const bill = (c: StepCtx) => {
  const n = Number(a(c, "bill"))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/* ------------------------------------------------------------------ */
/* Shared steps (contact details, summary, success)                    */
/* ------------------------------------------------------------------ */

const nameStep = (next: Step["next"], ask = "May I know your name?"): Step => ({
  id: "name",
  label: "Name",
  skip: (c) => Boolean(a(c, "name")),
  say: () => [text(ask)],
  input: { type: "text", placeholder: "Your name", min_length: 2, max_length: 60 },
  next,
})

const phoneStep = (next: Step["next"], why: (c: StepCtx) => string): Step => ({
  id: "phone",
  label: "Mobile",
  skip: (c) => Boolean(a(c, "phone") || c.state.context.channel_phone),
  say: (c) => [text(`Thanks${c.first ? `, ${c.first}` : ""}! What's your 10-digit mobile number? ${why(c)}`)],
  input: { type: "phone" },
  next,
})

const pincodeStep = (next: Step["next"], ask = "What's your pincode?"): Step => ({
  id: "pincode",
  label: "Pincode",
  skip: (c) => Boolean(a(c, "pincode")) || /^[1-9]\d{5}$/.test(a(c, "location")),
  say: () => [text(ask)],
  input: { type: "pincode" },
  next,
})

const dateStep = (next: Step["next"], ask: string, when: (c: StepCtx) => boolean = () => true): Step => ({
  id: "date",
  label: "Preferred date",
  skip: (c) => !when(c),
  say: () => [text(ask)],
  input: (c) => dateInput(c.now),
  next,
})

export const SLOTS: ChatOption[] = [opt("9-12", "9 am – 12 pm", ["morning"]), opt("12-3", "12 – 3 pm", ["afternoon", "noon"]), opt("3-6", "3 – 6 pm", ["evening"])]

const slotStep = (next: Step["next"], when: (c: StepCtx) => boolean = () => true): Step => ({
  id: "slot",
  label: "Time slot",
  skip: (c) => !when(c),
  say: () => [text("Which time suits you?")],
  input: { type: "slot", options: SLOTS },
  next,
})

const consentStep = (next: Step["next"]): Step => ({
  id: "consent",
  label: "Consent",
  skip: (c) => a(c, "consent") === "yes",
  say: () => [text("One last thing: may we contact you about this request?", [{ label: "Privacy policy", url: PRIVACY_URL }])],
  input: { type: "consent", text: "I agree to be contacted by Ecozynth on call or WhatsApp about this request.", policy_url: PRIVACY_URL },
  next,
})

const summaryStep = (title: string): Step => ({
  id: "summary",
  completes: true,
  say: (c) => [
    {
      type: "summary",
      title,
      rows: Object.values(c.state.answers)
        .filter((x) => x.q && x.q !== "Consent" && x.value !== "")
        .map((x) => ({ label: x.q as string, value: x.label })),
    },
    text("Is everything correct?"),
  ],
  input: options([opt("confirm", "Yes, send it", ["yes", "correct", "confirm", "send"]), opt("__back", "Change something"), opt("__restart", "Start over")]),
  next: "done",
})

const doneStep = (nextSteps: (c: StepCtx) => string[], title = "Request received!"): Step => ({
  id: "done",
  say: (c) => [
    {
      type: "success",
      reference: c.state.reference ?? "",
      title,
      next_steps: nextSteps(c),
      whatsapp_url: waUrl(c.settings, `Hi Ecozynth! My reference is ${c.state.reference}. ${answersLine(c, 4)}`.trim()),
    },
  ],
  input: { type: "none" },
  next: "end",
})

const firstDay = (c: StepCtx) => c.state.answers.date?.label

/* ------------------------------------------------------------------ */
/* Menu (entry: default)                                               */
/* ------------------------------------------------------------------ */

export const MENU_OPTIONS: ChatOption[] = [
  opt("solar_home", "Solar for my home", ["solar", "home", "house", "rooftop", "panel", "bill", "subsidy"]),
  opt("solar_business", "Solar for business", ["business", "factory", "office", "commercial", "shop", "school"]),
  opt("water", "Water problem", ["water", "hard", "softener", "filter", "scaling", "hair"]),
  opt("water_test", "Free water test", ["test", "tds", "testing"]),
  opt("service", "Service / complaint", ["service", "repair", "complaint", "amc", "cartridge", "not working"]),
  opt("dealer", "Dealer / bulk order", ["dealer", "bulk", "distributor", "b2b", "wholesale"]),
  opt("faq", "Quick questions", ["question", "faq", "how", "what", "emi", "warranty"]),
  opt("__human", "Talk to a person", ["person", "human", "agent", "call", "talk", "executive"]),
]

const menu: Flow = {
  id: "menu",
  title: "Main menu",
  lead: null,
  steps: [
    {
      id: "menu",
      say: (c) => [text(c.settings.welcome)],
      input: options(MENU_OPTIONS),
      next: (c) => `flow:${a(c, "menu")}`,
    },
  ],
}

/* ------------------------------------------------------------------ */
/* A. Solar for home                                                   */
/* ------------------------------------------------------------------ */

const homeBillOptions = [
  opt("1200", "Under ₹1,500"),
  opt("2250", "₹1,500 – 3,000"),
  opt("4000", "₹3,000 – 5,000"),
  opt("7500", "₹5,000 – 10,000"),
  opt("12000", "Above ₹10,000"),
  opt("custom", "Type amount"),
]
const businessBillOptions = [
  opt("8000", "Under ₹10,000"),
  opt("17500", "₹10,000 – 25,000"),
  opt("37500", "₹25,000 – 50,000"),
  opt("75000", "₹50,000 – 1 lakh"),
  opt("150000", "Above ₹1 lakh"),
  opt("custom", "Type amount"),
]

/** Bill question that also accepts a typed amount ("3500", "₹3,500"). */
const billStep = (ask: string, list: ChatOption[], next: string): Step => ({
  id: "bill",
  label: "Monthly bill",
  say: () => [text(ask)],
  input: options(list, { allow_text: true, placeholder: "Or type the amount, e.g. 3500" }),
  validate: (ans) => {
    if (list.some((o) => o.id === ans.value)) return null
    const n = Number(ans.value.replace(/[₹,\s]/g, ""))
    return Number.isFinite(n) && n >= 100 && n <= 10_000_000 ? null : "Please pick an option, or type your bill amount in rupees (for example 3500)."
  },
  after: (c) => {
    const ans = c.state.answers.bill
    if (ans.value === "custom" || list.some((o) => o.id === ans.value)) return
    const n = Math.round(Number(ans.value.replace(/[₹,\s]/g, "")))
    c.state.answers.bill = { value: String(n), label: formatINR(n), q: "Monthly bill" }
  },
  next: (c) => (a(c, "bill") === "custom" ? "bill_amount" : next),
})

const billAmountStep = (next: string, max: number): Step => ({
  id: "bill_amount",
  say: () => [text("Please type your average monthly bill in rupees.")],
  input: { type: "number", min: 100, max, prefix: "₹", placeholder: "e.g. 3500" },
  after: (c) => {
    const n = Number(a(c, "bill_amount"))
    c.state.answers.bill = { value: String(n), label: formatINR(n), q: "Monthly bill" }
    delete c.state.answers.bill_amount
  },
  next,
})

const locationStep = (next: string, ask: string): Step => ({
  id: "location",
  label: "City / pincode",
  say: () => [text(ask)],
  input: { type: "text", placeholder: "City or 6-digit pincode", min_length: 3, max_length: 60 },
  next,
})

const solarHome: Flow = {
  id: "solar_home",
  title: "Solar for home",
  lead: (c) => ({ type: a(c, "survey") === "yes" ? "site_survey" : "solar_quote", division: "solar" }),
  progress: ["bill", "roof_type", "owns_home", "location", "survey", "name", "phone", "date", "slot", "consent", "summary"],
  steps: [
    billStep("Let's see how much solar can save you. What's your average monthly electricity bill?", homeBillOptions, "roof_type"),
    billAmountStep("roof_type", 1_000_000),
    {
      id: "roof_type",
      label: "Roof type",
      say: () => [text("What kind of roof do you have?")],
      input: options([opt("rcc", "RCC concrete", ["concrete", "rcc", "terrace", "flat"]), opt("metal", "Metal sheet", ["metal", "sheet", "tin"]), opt("tiled", "Tiled", ["tile", "tiles"]), opt("not_sure", "Not sure")]),
      next: "owns_home",
    },
    {
      id: "owns_home",
      label: "Own the house?",
      say: () => [text("Do you own the house?")],
      input: options([opt("yes", "Yes, I own it", ["own", "yes", "mine"]), opt("rented", "It's rented", ["rent", "rented", "tenant", "no"])]),
      next: "location",
    },
    locationStep("survey", "Which city or pincode is the house in?"),
    {
      id: "survey",
      label: "Free site survey",
      say: async (c) => {
        const est = calculateSolar(bill(c), "home", c.settings.solar)
        const out: BotMessage[] = [
          text(`Here's your estimate${c.first ? `, ${c.first}` : ""}:`),
          { type: "estimate_card", estimate: est, note: "Estimate only. Final price after a free site survey." },
        ]
        if (a(c, "owns_home") === "rented") out.push(text("As the house is rented, the owner's consent will be needed for installation."))
        const kits = await c.deps.recommendSolar(est.system_kw).catch(() => [])
        if (kits.length) out.push(text("Kits that match your home:"), { type: "product_cards", products: kits })
        out.push(text("Would you like a free site survey? Our engineer will check your roof and give you the exact price."))
        return out
      },
      input: options([opt("yes", "Yes, book it", ["yes", "book", "survey"]), opt("call", "Just call me", ["call", "phone"]), opt("no", "Not now", ["no", "later", "not now"])]),
      next: (c) => (a(c, "survey") === "no" ? "not_now" : "name"),
    },
    {
      id: "not_now",
      say: () => [text("No problem! Your estimate stays in this chat. Come back anytime, or ask us anything.")],
      input: options([opt("__menu", "Main menu"), opt("__human", "Talk to a person")]),
      next: "end",
    },
    nameStep("phone", "Great! May I know your name?"),
    phoneStep("date", (c) => (a(c, "survey") === "yes" ? "We'll call to confirm the visit." : "Our solar expert will call you.")),
    dateStep("slot", "Which day should our engineer visit? (We don't visit on Sundays.)", (c) => a(c, "survey") === "yes"),
    slotStep("consent", (c) => a(c, "survey") === "yes"),
    consentStep("summary"),
    summaryStep("Your solar request"),
    doneStep((c) =>
      a(c, "survey") === "yes"
        ? [`We'll call you ${CALLBACK_TIME} to confirm the visit on ${firstDay(c)}.`, "Our engineer checks your roof, shade and wiring (about 45 minutes).", "You get the exact design and price, with subsidy help."]
        : [`Our solar expert will call you ${CALLBACK_TIME}.`, "Keep a recent electricity bill handy.", "We'll explain the system, subsidy and EMI options."],
    ),
  ],
}

/* ------------------------------------------------------------------ */
/* B. Solar for business                                               */
/* ------------------------------------------------------------------ */

const solarBusiness: Flow = {
  id: "solar_business",
  title: "Solar for business",
  lead: () => ({ type: "solar_quote", division: "solar" }),
  progress: ["business_type", "bill", "connection", "location", "name", "phone", "consent", "summary"],
  steps: [
    {
      id: "business_type",
      label: "Business type",
      say: () => [text("Solar can cut business power costs a lot. What kind of place is it?")],
      input: options([
        opt("factory", "Factory", ["factory", "industry", "plant", "manufacturing"]),
        opt("shop_office", "Shop / Office", ["shop", "office", "store", "showroom"]),
        opt("school_hospital", "School / Hospital", ["school", "college", "hospital", "clinic"]),
        opt("apartment", "Apartment / Society", ["apartment", "society", "flats", "association"]),
        opt("farm", "Farm", ["farm", "pump", "agri"]),
        opt("other", "Other"),
      ]),
      next: "bill",
    },
    billStep("What's the average monthly electricity bill?", businessBillOptions, "connection"),
    billAmountStep("connection", 10_000_000),
    {
      id: "connection",
      label: "Connection",
      say: () => [text("What type of electricity connection is it?")],
      input: options([opt("single", "Single phase"), opt("three", "Three phase", ["3 phase", "three"]), opt("ht", "HT connection", ["ht", "high tension"]), opt("not_sure", "Not sure")]),
      next: "location",
    },
    locationStep("name", "Which city or pincode is it in?"),
    nameStep("phone", "Thanks! Who should we speak to? Your name, please."),
    phoneStep("consent", () => "Our commercial solar team will call you."),
    consentStep("summary"),
    summaryStep("Your business solar request"),
    doneStep(() => [`Our commercial solar team will call you ${CALLBACK_TIME}.`, "Keep the last 3–6 months' electricity bills ready.", "We'll plan a site visit and share a proposal with savings and payback."]),
  ],
}

/* ------------------------------------------------------------------ */
/* C. Water problem                                                    */
/* ------------------------------------------------------------------ */

export const WATER_PROBLEMS: ChatOption[] = [
  opt("scaling", "White spots / scaling", ["white", "spots", "scale", "scaling", "limescale", "hard"]),
  opt("hair_skin", "Hair fall / dry skin", ["hair", "skin", "dry", "itchy"]),
  opt("salty", "Salty taste", ["salt", "salty", "taste", "tds"]),
  opt("iron", "Yellow / iron stains", ["yellow", "iron", "rust", "brown", "stain"]),
  opt("smell", "Bad smell", ["smell", "odour", "odor", "stink"]),
  opt("not_sure", "Not sure", ["not sure", "dont know", "don't know"]),
]

const WATER_ADVICE: Record<string, string> = {
  scaling: "White spots and scaling usually mean hard water. A water softener fixes it at the source.",
  hair_skin: "Hard water and chlorine are common causes of hair fall and dry skin. A good shower filter helps a lot.",
  salty: "A salty taste usually means high TDS. A water test tells us the right fix.",
  iron: "Yellow stains point to iron in the water. An iron-removal filter is the right fix.",
  smell: "A bad smell can come from bacteria or sulphur. A water test will show the cause.",
  not_sure: "No problem. A free water test will tell us exactly what's in your water.",
}

const water: Flow = {
  id: "water",
  title: "Water problem",
  lead: (c) => (a(c, "next_action") === "test" ? { type: "water_test", division: "aqua" } : a(c, "next_action") === "call" ? { type: "callback", division: "aqua" } : null),
  progress: ["source", "problems", "where", "budget", "next_action", "name", "phone", "pincode", "date", "slot", "consent", "summary"],
  steps: [
    {
      id: "source",
      label: "Water source",
      say: () => [text("Let's find the right fix for your water. Where does your water come from?")],
      input: options([opt("borewell", "Borewell", ["bore", "borewell", "well"]), opt("municipal", "Municipal / BWSSB", ["municipal", "corporation", "bwssb", "cauvery", "tap"]), opt("tanker", "Tanker", ["tanker"]), opt("mixed", "Mixed / not sure", ["mixed", "both", "not sure"])]),
      next: "problems",
    },
    {
      id: "problems",
      label: "Problems",
      say: () => [text("What problems do you notice? Pick all that apply, then tap Done.")],
      input: options(WATER_PROBLEMS, { multi: true }),
      next: "where",
    },
    {
      id: "where",
      label: "Where",
      say: () => [text("Where do you need clean water most?")],
      input: options([opt("whole_house", "Whole house", ["whole", "entire", "all", "house"]), opt("shower", "Bathroom shower", ["shower", "bath", "bathroom"]), opt("kitchen", "Kitchen tap", ["kitchen", "tap", "drinking", "cooking"]), opt("appliances", "Appliances", ["washing", "machine", "geyser", "appliance", "dishwasher"])]),
      next: "budget",
    },
    {
      id: "budget",
      label: "Budget",
      say: () => [text("What budget do you have in mind?")],
      input: options([opt("lt2k", "Under ₹2,000"), opt("2to5k", "₹2,000 – 5,000"), opt("5to15k", "₹5,000 – 15,000"), opt("gt15k", "Above ₹15,000")]),
      next: "next_action",
    },
    {
      id: "next_action",
      label: "Next step",
      say: async (c) => {
        const problems = a(c, "problems").split(",").filter(Boolean)
        const advice = problems.map((p) => WATER_ADVICE[p]).filter(Boolean).slice(0, 2)
        const out: BotMessage[] = [text(advice.join(" ") || WATER_ADVICE.not_sure)]
        const products = await c.deps.recommendAqua(problems, a(c, "where"), a(c, "budget")).catch(() => [] as ChatProduct[])
        if (products.length) out.push(text("These should help:"), { type: "product_cards", products })
        out.push(text("What would you like to do next?"))
        return out
      },
      input: options([opt("test", "Book free water test", ["test", "book"]), opt("call", "Get a call back", ["call", "callback", "phone"]), opt("shop", "I'll shop myself", ["shop", "buy", "myself"])]),
      next: (c) => (a(c, "next_action") === "shop" ? "shop_end" : "name"),
    },
    {
      id: "shop_end",
      say: () => [text("Great! You can see all our water products here.", [{ label: "Shop Aqua products", url: "/aqua" }])],
      input: options([opt("__menu", "Main menu"), opt("__human", "Talk to a person")]),
      next: "end",
    },
    nameStep("phone"),
    phoneStep("pincode", (c) => (a(c, "next_action") === "test" ? "We'll call to confirm the water test." : "Our water expert will call you.")),
    pincodeStep("date"),
    dateStep("slot", "Which day suits you for the free water test? (No visits on Sundays.)", (c) => a(c, "next_action") === "test"),
    slotStep("consent", (c) => a(c, "next_action") === "test"),
    consentStep("summary"),
    summaryStep("Your water request"),
    doneStep((c) =>
      a(c, "next_action") === "test"
        ? [`We'll call you to confirm the water test on ${firstDay(c)}.`, "Our expert tests hardness, TDS and iron at your home.", "You get a simple report and the right solution."]
        : [`Our water expert will call you ${CALLBACK_TIME}.`, "We'll suggest the right product for your problem."],
    ),
  ],
}

/* ------------------------------------------------------------------ */
/* D. Free water test                                                  */
/* ------------------------------------------------------------------ */

const waterTest: Flow = {
  id: "water_test",
  title: "Free water test",
  lead: () => ({ type: "water_test", division: "aqua" }),
  progress: ["pincode", "city", "source", "date", "slot", "name", "phone", "consent", "summary"],
  steps: [
    pincodeStep("city", "Our free water test checks hardness, TDS and iron at your home. What's your pincode?"),
    {
      id: "city",
      label: "Area / city",
      skip: (c) => Boolean(a(c, "city")),
      say: () => [text("Which area and city?")],
      input: { type: "text", placeholder: "e.g. Kalyan Nagar, Bengaluru", min_length: 3, max_length: 80 },
      next: "source",
    },
    {
      id: "source",
      label: "Water source",
      skip: (c) => Boolean(a(c, "source")),
      say: () => [text("Where does your water come from?")],
      input: options([opt("borewell", "Borewell", ["bore", "well"]), opt("municipal", "Municipal / BWSSB", ["municipal", "corporation", "bwssb", "cauvery"]), opt("tanker", "Tanker"), opt("mixed", "Mixed / not sure", ["mixed", "both", "not sure"])]),
      next: "date",
    },
    dateStep("slot", "Which day suits you? (No visits on Sundays.)"),
    slotStep("name"),
    nameStep("phone"),
    phoneStep("consent", () => "We'll call to confirm the visit."),
    consentStep("summary"),
    summaryStep("Your free water test"),
    doneStep((c) => [`We'll call you to confirm the test on ${firstDay(c)}.`, "The test takes about 20 minutes.", "You get a simple report and advice, free."]),
  ],
}

/* ------------------------------------------------------------------ */
/* E. Service / complaint                                              */
/* ------------------------------------------------------------------ */

const SERVICE_TYPES: ChatOption[] = [
  opt("installation", "Installation", ["install", "installation", "fitting"]),
  opt("repair", "Repair", ["repair", "not working", "broken", "leak", "problem"]),
  opt("amc", "AMC", ["amc", "annual", "maintenance contract"]),
  opt("cartridge", "Cartridge replacement", ["cartridge", "replace", "refill", "filter change"]),
  opt("solar_clean", "Solar cleaning / maintenance", ["cleaning", "clean", "solar", "panel"]),
]

const service: Flow = {
  id: "service",
  title: "Service / complaint",
  lead: (c) => {
    const picked = (c.state.scratch?.matches as ChatProduct[] | undefined)?.find((p) => p.handle === a(c, "product_pick"))
    const division: LeadDivision | null = picked?.division ?? (a(c, "service_type") === "solar_clean" ? "solar" : a(c, "service_type") === "cartridge" ? "aqua" : null)
    return { type: "service", division }
  },
  progress: ["service_type", "product", "order_id", "issue", "name", "phone", "address", "pincode", "consent", "summary"],
  steps: [
    {
      id: "service_type",
      label: "Service needed",
      say: () => [text("Sorry you need help! What do you need?")],
      input: options(SERVICE_TYPES),
      next: "product",
    },
    {
      id: "product",
      label: "Product",
      say: () => [text("Which product is it? Type its name, or tap \"Not sure\".")],
      input: { type: "text", placeholder: "e.g. shower filter, 3 kW solar", min_length: 2, max_length: 80, skip_label: "Not sure" },
      after: async (c) => {
        const q = a(c, "product")
        const matches = q ? (await c.deps.searchProducts(q).catch(() => [] as ChatProduct[])).slice(0, 5) : []
        c.state.scratch = { ...(c.state.scratch ?? {}), matches }
      },
      next: (c) => (((c.state.scratch?.matches as ChatProduct[] | undefined) ?? []).length ? "product_pick" : "order_id"),
    },
    {
      id: "product_pick",
      label: "Matching product",
      say: () => [text("Is it one of these?")],
      input: (c) =>
        options([...((c.state.scratch?.matches as ChatProduct[] | undefined) ?? []).map((p) => opt(p.handle, p.title.slice(0, 24))), opt("none", "None of these", ["none", "no"])]),
      next: "order_id",
    },
    {
      id: "order_id",
      label: "Order ID",
      say: () => [text("Do you have the order ID? Type it, or tap Skip.")],
      input: { type: "text", placeholder: "Order ID (optional)", max_length: 40, skip_label: "Skip" },
      next: "issue",
    },
    {
      id: "issue",
      label: "Issue",
      say: () => [text("Please describe the problem in a few words.")],
      input: { type: "text", placeholder: "What's happening?", min_length: 10, max_length: 1000 },
      next: "name",
    },
    nameStep("phone"),
    phoneStep("address", () => "Our service team will call you."),
    {
      id: "address",
      label: "Address",
      skip: (c) => Boolean(a(c, "address")),
      say: () => [text("What's the address for the visit?")],
      input: { type: "text", placeholder: "House no., street, area", min_length: 8, max_length: 300 },
      next: "pincode",
    },
    pincodeStep("consent"),
    consentStep("summary"),
    summaryStep("Your service request"),
    doneStep(() => [`Our service team will call you ${CALLBACK_TIME}.`, "Keep the product and invoice handy if you can.", "Quote your reference when we call."]),
  ],
}

/* ------------------------------------------------------------------ */
/* F. Dealer or bulk enquiry                                           */
/* ------------------------------------------------------------------ */

const DIVISION_OPTIONS = [opt("aqua", "Aqua (water)", ["aqua", "water"]), opt("solar", "Solar", ["solar"]), opt("both", "Both", ["both", "all"])]

const dealer: Flow = {
  id: "dealer",
  title: "Dealer / bulk enquiry",
  lead: (c) => ({ type: a(c, "kind") === "bulk" ? "bulk" : "dealer", division: (a(c, "interest") || null) as LeadDivision | null }),
  progress: ["kind", "business_name", "interest", "quantity", "location", "name", "phone", "consent", "summary"],
  steps: [
    {
      id: "kind",
      label: "Enquiry",
      say: () => [text("Great to hear from you! What would you like?")],
      input: options([opt("dealer", "Become a dealer", ["dealer", "distributor", "partner", "franchise"]), opt("bulk", "Bulk / B2B order", ["bulk", "b2b", "order", "wholesale", "project"])]),
      next: "business_name",
    },
    {
      id: "business_name",
      label: "Business / organisation",
      say: () => [text("What's the name of your business or organisation?")],
      input: { type: "text", placeholder: "Business name", min_length: 2, max_length: 120 },
      next: "interest",
    },
    {
      id: "interest",
      label: "Interested in",
      say: () => [text("Which products are you interested in?")],
      input: options(DIVISION_OPTIONS),
      next: (c) => (a(c, "kind") === "bulk" ? "quantity" : "location"),
    },
    {
      id: "quantity",
      label: "Quantity / size",
      say: () => [text("Roughly how many units, or what system size?")],
      input: { type: "text", placeholder: "e.g. 50 shower filters, 20 kW", min_length: 1, max_length: 200 },
      next: "location",
    },
    locationStep("name", "Which city are you in?"),
    nameStep("phone", "And your name?"),
    phoneStep("consent", () => "Our sales team will call you."),
    consentStep("summary"),
    summaryStep("Your enquiry"),
    doneStep(() => [`Our sales team will call you ${CALLBACK_TIME}.`, "We'll share pricing, terms and next steps."]),
  ],
}

/* ------------------------------------------------------------------ */
/* G. Quick questions (FAQ)                                            */
/* ------------------------------------------------------------------ */

const faqOptions = (c: StepCtx): ChatOption[] => {
  const division = c.state.context.product?.division
  return c.settings.faqs
    .filter((f) => !division || f.division === "both" || f.division === division)
    .slice(0, 9)
    .map((f) => opt(f.id, f.question.length > 24 ? `${f.question.slice(0, 23)}…` : f.question, f.keywords))
}

/** Best FAQ for free text, by keyword hits. */
export function findFaq(settings: ChatbotSettings, q: string) {
  const t = q.toLowerCase()
  let best: { faq: ChatbotSettings["faqs"][number]; hits: number } | null = null
  for (const faq of settings.faqs) {
    const hits = faq.keywords.filter((k) => t.includes(k)).length
    if (hits && (!best || hits > best.hits)) best = { faq, hits }
  }
  return best?.faq ?? null
}

const faq: Flow = {
  id: "faq",
  title: "Quick questions",
  lead: null,
  steps: [
    {
      id: "topic",
      say: (c) => [text(c.settings.faqs.length ? "Tap a question, or type your own." : "Type your question.")],
      input: (c) => options(faqOptions(c), { allow_text: true, placeholder: "Type your question" }),
      next: "answer",
    },
    {
      id: "answer",
      say: (c) => {
        const id = a(c, "topic")
        const found = c.settings.faqs.find((f) => f.id === id) ?? findFaq(c.settings, id)
        return found
          ? [text(`${found.question}\n\n${found.answer}`)]
          : [text("Sorry, I don't have an answer for that yet. Our team will be happy to help.")]
      },
      input: options([opt("again", "Ask another", ["another", "more", "question"]), opt("quote", "Get a quote", ["quote", "price", "cost"]), opt("__human", "Talk to a person")]),
      next: (c) => {
        if (a(c, "answer") === "again") return "topic"
        const id = a(c, "topic")
        const division = c.settings.faqs.find((f) => f.id === id)?.division ?? c.state.context.product?.division
        return division === "aqua" ? "flow:water" : "flow:solar_home"
      },
    },
  ],
}

/* ------------------------------------------------------------------ */
/* H. Talk to a person                                                 */
/* ------------------------------------------------------------------ */

const human: Flow = {
  id: "human",
  title: "Talk to a person",
  lead: (c) => ({ type: "callback", division: (c.state.context.product?.division ?? null) as LeadDivision | null }),
  progress: ["handoff", "name", "phone", "consent", "summary"],
  steps: [
    {
      id: "handoff",
      label: "Request",
      say: (c) => {
        const open = isOpenNow(c.settings.office_hours, c.now)
        const when = nextOpening(c.settings.office_hours, c.now)
        return [
          {
            type: "handoff",
            open,
            text: open
              ? "Our team is online now. Chat with an expert on WhatsApp or give us a call."
              : `We're closed right now (${hoursSummary(c.settings.office_hours)}). Leave your number and we'll call you${when ? ` ${when}` : " soon"}.`,
            whatsapp_url: waUrl(c.settings, handoffMessage(c)),
            call_url: callUrl(c.settings),
          },
        ]
      },
      input: options([opt("callback", "Call me back", ["call me", "callback", "number", "leave"]), opt("__menu", "Main menu")]),
      next: "name",
    },
    nameStep("phone"),
    phoneStep("consent", () => "We'll call you back."),
    consentStep("summary"),
    summaryStep("Call-back request"),
    doneStep((c) => {
      const open = isOpenNow(c.settings.office_hours, c.now)
      const when = nextOpening(c.settings.office_hours, c.now)
      return [open ? "We'll call you back shortly." : `We'll call you back ${when ?? "soon"}.`, "Save our number so you know it's us."]
    }, "Call-back booked!"),
  ],
}

/* ------------------------------------------------------------------ */
/* Product page entry                                                  */
/* ------------------------------------------------------------------ */

const product: Flow = {
  id: "product",
  title: "Product question",
  lead: (c) => {
    const p = c.state.context.product
    return p ? { type: p.division === "solar" ? "solar_quote" : "chatbot", division: p.division } : { type: "chatbot", division: null }
  },
  progress: ["product_menu", "name", "phone", "pincode", "consent", "summary"],
  steps: [
    {
      id: "product_menu",
      label: "Asked about",
      say: (c) => {
        const p = c.state.context.product
        return [text(p ? `Have a question about ${p.title}?` : "How can I help with this product?")]
      },
      input: options([opt("quote", "Get price / quote", ["price", "quote", "cost", "rate"]), opt("fit", "Is it right for me?", ["right", "suitable", "fit", "which"]), opt("install", "Installation", ["install", "installation", "fitting"]), opt("__human", "Talk to a person")]),
      next: (c) => {
        const v = a(c, "product_menu")
        if (v === "fit") return c.state.context.product?.division === "solar" ? "flow:solar_home" : "flow:water"
        if (v === "install") return "install_info"
        return "name"
      },
    },
    {
      id: "install_info",
      say: (c) => {
        const f = c.settings.faqs.find((x) => x.id === "installation") ?? findFaq(c.settings, "installation")
        return [text(f?.answer ?? "Our team handles installation. We'll share the details when we call.")]
      },
      input: options([opt("quote", "Get price / quote", ["price", "quote"]), opt("__menu", "Main menu"), opt("__human", "Talk to a person")]),
      next: "name",
    },
    nameStep("phone"),
    phoneStep("pincode", () => "We'll call you with the price and details."),
    pincodeStep("consent"),
    consentStep("summary"),
    summaryStep("Your product enquiry"),
    doneStep(() => [`Our team will call you ${CALLBACK_TIME} with the price and details.`]),
  ],
}

/* ------------------------------------------------------------------ */

export const FLOWS: Record<string, Flow> = Object.fromEntries(
  [menu, solarHome, solarBusiness, water, waterTest, service, dealer, faq, human, product].map((f) => [f.id, f]),
)

/** Where each entry point starts. */
export function entryFlow(entry: string, hasProduct: boolean): string {
  if (entry === "product") return hasProduct ? "product" : "menu"
  if (entry === "solar") return "solar_home"
  if (entry === "aqua") return "water"
  if (entry === "service") return "service"
  return "menu"
}

/* ------------------------------------------------------------------ */
/* Answers → lead fields                                               */
/* ------------------------------------------------------------------ */

export function buildLeadSync(c: StepCtx, plan: LeadPlan, complete: boolean): LeadSync {
  const ans = c.state.answers
  const loc = a(c, "location")
  const pinFromLoc = /^[1-9]\d{5}$/.test(loc) ? loc : null
  const monthly = bill(c) || null
  const flow = c.state.flow
  const est = monthly && (flow === "solar_home" || flow === "solar_business") ? calculateSolar(monthly, flow === "solar_home" ? "home" : "business", c.settings.solar) : null

  const details: LeadDetails = { chat_topic: { label: "Chat topic", value: FLOWS[flow]?.title ?? flow } }
  for (const [key, x] of Object.entries(ans)) {
    if (x.q && x.value !== "" && key !== "consent" && key !== "phone" && key !== "name") details[key] = { label: x.q, value: x.label }
  }
  if (est) {
    details.estimate_kw = { label: "Estimated system", value: `${est.system_kw} kW (${est.panel_count} panels)` }
    details.estimate_cost = { label: "Estimated net cost", value: `${formatINR(est.net_cost)} after ${formatINR(est.subsidy)} subsidy` }
    details.estimate_savings = { label: "Estimated savings", value: `${formatINR(est.monthly_savings)}/month, payback ${est.payback_years} years` }
  }
  const picked = (c.state.scratch?.matches as ChatProduct[] | undefined)?.find((p) => p.handle === a(c, "product_pick"))
  const date = a(c, "date")
  return {
    plan,
    complete,
    data: {
      name: a(c, "name") || null,
      phone: a(c, "phone") || c.state.context.channel_phone || null,
      email: a(c, "email") || null,
      city: a(c, "city") || (loc && !pinFromLoc ? loc : null),
      pincode: a(c, "pincode") || pinFromLoc,
      address: a(c, "address") || null,
      message: a(c, "issue") || (c.state.context.product && flow === "product" ? `Asked about ${c.state.context.product.title}` : null),
      monthly_bill: monthly,
      estimated_kw: est?.system_kw ?? null,
      estimated_savings_year: est?.yearly_savings ?? null,
      preferred_date: date ? new Date(`${date}T00:00:00Z`) : null,
      preferred_slot: ans.slot?.label ?? null,
      consent: a(c, "consent") === "yes",
      product_handle: c.state.context.product?.handle ?? picked?.handle ?? null,
      details,
    },
  }
}

import { describe, expect, it } from "@jest/globals"
import { DEFAULT_CHATBOT_SETTINGS, mergeWithDefaults } from "../chatbot-settings"
import { handleAnswer, startChat, type EngineEnv } from "../chat/engine"
import { parseDate } from "../chat/inputs"
import { isOpenNow, nextOpening } from "../chat/hours"
import type { ChatContext, ChatDeps, ChatProduct, ChatState, ChatTurn, LeadSync } from "../chat/types"
import { calculateSolar } from "../solar-calculator"

// Friday 18 Dec 2026, 11:00 IST (office open)
const NOW = new Date("2026-12-18T11:00:00+05:30")
const TOMORROW = "2026-12-19"
const SUNDAY = "2026-12-20"

const kit = (kw: number): ChatProduct => ({ handle: `kit-${kw}`, title: `${kw} kW kit`, division: "solar", price: kw * 60000, thumbnail: null, variant_id: null, url: `/product/kit-${kw}`, note: `${kw} kW` })

function harness(overrides: Partial<ChatDeps> = {}) {
  const syncs: { sync: LeadSync; leadId: string | null; transcriptLength: number }[] = []
  const deps: ChatDeps = {
    recommendSolar: async (kw) => [kit(kw)],
    recommendAqua: async () => [{ ...kit(1), handle: "softener", title: "Softener", division: "aqua" }],
    searchProducts: async (q) => (q.includes("shower") ? [{ ...kit(1), handle: "shower-filter", title: "Shower Filter", division: "aqua" }] : []),
    syncLead: async (sync, leadId, transcript) => {
      syncs.push({ sync, leadId, transcriptLength: transcript.length })
      return { id: leadId ?? `lead_${syncs.length}`, reference: leadId ? "SQ-AAAAAA" : "SQ-AAAAAA" }
    },
    ...overrides,
  }
  const env: EngineEnv = { settings: DEFAULT_CHATBOT_SETTINGS, deps, now: NOW }
  let state: ChatState
  let turn: ChatTurn
  const ctx = (entry: ChatContext["entry"], extra: Partial<ChatContext> = {}): ChatContext => ({ channel: "web", entry, ...extra })
  return {
    syncs,
    env,
    async start(entry: ChatContext["entry"], extra: Partial<ChatContext> = {}) {
      ;({ state, turn } = await startChat(ctx(entry, extra), env))
      return turn
    },
    async say(value: string | string[]) {
      ;({ state, turn } = await handleAnswer(state, value, env))
      return turn
    },
    get state() {
      return state
    },
    get turn() {
      return turn
    },
  }
}

const types = (t: ChatTurn) => t.messages.map((m) => m.type)
const lastText = (t: ChatTurn) => {
  const m = [...t.messages].reverse().find((x) => x.type === "text")
  return m && m.type === "text" ? m.text : ""
}

describe("A. Solar for home", () => {
  it("happy path with survey: estimate, products, partial capture, one completion", async () => {
    const h = harness()
    const first = await h.start("solar")
    expect(lastText(first)).toMatch(/monthly electricity bill/)
    // date + slot only count once a survey is booked
    expect(first.progress).toEqual({ step: 1, total: 9 })
    await h.say("4000")
    await h.say("rcc")
    await h.say("yes")
    const survey = await h.say("Bengaluru")
    expect(types(survey)).toEqual(["text", "estimate_card", "text", "product_cards", "text"])
    const card = survey.messages[1]
    expect(card.type === "estimate_card" && card.estimate.system_kw).toBe(calculateSolar(4000).system_kw)
    await h.say("yes")
    expect(h.turn.progress).toEqual({ step: 6, total: 11 })
    const phoneQ = await h.say("TEST User")
    expect(lastText(phoneQ)).toContain("Thanks, TEST!")
    expect(h.syncs).toHaveLength(0) // no phone yet
    expect(h.turn.progress).toEqual({ step: 7, total: 11 })
    await h.say("9999999999")
    expect(h.turn.progress).toEqual({ step: 8, total: 11 })
    expect(h.syncs).toHaveLength(1) // partial capture
    expect(h.syncs[0].sync.complete).toBe(false)
    expect(h.syncs[0].sync.plan).toEqual({ type: "site_survey", division: "solar" })
    expect(h.syncs[0].sync.data).toMatchObject({ phone: "9999999999", monthly_bill: 4000, city: "Bengaluru" })
    expect(h.turn.input.type).toBe("date")
    await h.say(TOMORROW)
    await h.say("12-3")
    const summary = await h.say("__agree")
    expect(types(summary)).toEqual(["summary", "text"])
    const done = await h.say("confirm")
    expect(done.done).toBe(true)
    const success = done.messages[0]
    expect(success.type === "success" && success.reference).toBe("SQ-AAAAAA")
    const completes = h.syncs.filter((s) => s.sync.complete)
    expect(completes).toHaveLength(1)
    expect(completes[0].sync.data.preferred_date?.toISOString().slice(0, 10)).toBe(TOMORROW)
    expect(completes[0].sync.data.preferred_slot).toBe("12 – 3 pm")
    expect(completes[0].sync.data.estimated_kw).toBe(calculateSolar(4000).system_kw)
    expect(h.syncs.every((s, i) => i === 0 || s.leadId === "lead_1")).toBe(true) // same lead updated
  })

  it("typed bill amount, custom amount and 'Not now'", async () => {
    const h = harness()
    await h.start("solar")
    await h.say("₹3,500")
    expect(h.state.answers.bill).toMatchObject({ value: "3500", label: "₹3,500" })
    await h.say("__back")
    await h.say("custom")
    expect(h.turn.input.type).toBe("number")
    await h.say("6000")
    expect(h.state.answers.bill.value).toBe("6000")
    expect(h.state.answers.bill_amount).toBeUndefined()
    await h.say("metal")
    await h.say("rented")
    const s = await h.say("560043")
    expect(s.messages.some((m) => m.type === "text" && m.text.includes("owner's consent"))).toBe(true)
    const nn = await h.say("Not now")
    expect(lastText(nn)).toMatch(/No problem/)
    expect(h.syncs).toHaveLength(0)
  })

  it("rejects bad input without moving on", async () => {
    const h = harness()
    await h.start("solar")
    const bad = await h.say("blah")
    expect(bad.error).toBeTruthy()
    expect(h.state.step).toBe("bill")
    await h.say("4000")
    await h.say("rcc")
    await h.say("yes")
    await h.say("Mysuru")
    await h.say("yes")
    await h.say("TEST")
    expect((await h.say("12345")).error).toMatch(/10-digit/)
    await h.say("9999999999")
    expect((await h.say(SUNDAY)).error).toMatch(/Sundays/)
    expect((await h.say("2026-12-18")).error).toMatch(/tomorrow/)
    expect((await h.say("2027-12-18")).error).toMatch(/2 months/)
    await h.say(TOMORROW)
    await h.say("morning")
    expect((await h.say("no")).error).toMatch(/OK to contact/)
  })
})

describe("B. Solar for business", () => {
  it("creates a solar_quote with business details", async () => {
    const h = harness()
    await h.start("default")
    await h.say("solar_business")
    await h.say("factory")
    await h.say("75000")
    await h.say("three")
    await h.say("Hosur")
    await h.say("TEST")
    await h.say("9999999999")
    await h.say("__agree")
    await h.say("confirm")
    const last = h.syncs[h.syncs.length - 1].sync
    expect(last.complete).toBe(true)
    expect(last.plan).toEqual({ type: "solar_quote", division: "solar" })
    expect(last.data.details.business_type).toEqual({ label: "Business type", value: "Factory" })
    expect(last.data.estimated_kw).toBeGreaterThan(0)
  })
})

describe("C. Water problem", () => {
  it("multi-select problems, products, water test booking", async () => {
    const h = harness()
    await h.start("aqua")
    await h.say("borewell")
    const multi = h.turn.input
    expect(multi.type === "options" && multi.multi).toBe(true)
    const where = await h.say(["scaling", "hair_skin"])
    expect(h.state.answers.problems.label).toBe("White spots / scaling, Hair fall / dry skin")
    expect(where.error).toBeUndefined()
    await h.say("whole house")
    const next = await h.say("5to15k")
    expect(types(next)).toContain("product_cards")
    await h.say("test")
    await h.say("TEST")
    await h.say("9999999999")
    expect(h.syncs[0].sync.plan).toEqual({ type: "water_test", division: "aqua" })
    await h.say("560043")
    await h.say(TOMORROW)
    await h.say("3-6")
    await h.say("yes")
    await h.say("confirm")
    expect(h.syncs[h.syncs.length - 1].sync.data).toMatchObject({ pincode: "560043", preferred_slot: "3 – 6 pm", consent: true })
  })
  it("'I'll shop myself' ends without a lead", async () => {
    const h = harness()
    await h.start("aqua")
    for (const v of ["tanker", "smell", "kitchen", "lt2k"]) await h.say(v)
    const t = await h.say("shop")
    expect(t.messages[0].type === "text" && t.messages[0].links?.[0].url).toBe("/aqua")
    expect(h.syncs).toHaveLength(0)
  })
})

describe("D–H and product entry", () => {
  it("D. free water test", async () => {
    const h = harness()
    await h.start("default")
    await h.say("water_test")
    for (const v of ["560043", "Kalyan Nagar", "municipal", TOMORROW, "9-12", "TEST", "9999999999", "yes", "confirm"]) await h.say(v)
    expect(h.turn.done).toBe(true)
    expect(h.syncs[h.syncs.length - 1].sync.plan.type).toBe("water_test")
  })

  it("E. service with product search and order id skip", async () => {
    const h = harness()
    await h.start("service")
    await h.say("repair")
    const pick = await h.say("my shower filter")
    expect(pick.input.type === "options" && pick.input.options.map((o) => o.id)).toEqual(["shower-filter", "none"])
    await h.say("shower-filter")
    await h.say("Skip")
    expect((await h.say("leaks")).error).toMatch(/at least 10/)
    for (const v of ["Water leaks from the joint", "TEST", "9999999999", "12, 1st Main, Kalyan Nagar", "560043", "yes", "confirm"]) await h.say(v)
    const last = h.syncs[h.syncs.length - 1].sync
    expect(last.plan).toEqual({ type: "service", division: "aqua" })
    expect(last.data).toMatchObject({ product_handle: "shower-filter", message: "Water leaks from the joint", address: "12, 1st Main, Kalyan Nagar" })
  })

  it("F. bulk enquiry asks quantity; dealer does not", async () => {
    const h = harness()
    await h.start("default")
    await h.say("dealer")
    await h.say("bulk")
    await h.say("TEST Pvt Ltd")
    const q = await h.say("both")
    expect(h.state.step).toBe("quantity")
    expect(q.error).toBeUndefined()
    for (const v of ["50 filters", "Chennai", "TEST", "9999999999", "yes", "confirm"]) await h.say(v)
    expect(h.syncs[h.syncs.length - 1].sync.plan).toEqual({ type: "bulk", division: "both" })
  })

  it("G. FAQ by tap and by typed keywords, then back to menu options", async () => {
    const h = harness()
    await h.start("default")
    await h.say("faq")
    const ans = await h.say("emi")
    expect(lastText(ans)).toMatch(/EMI/)
    await h.say("again")
    const typed = await h.say("how long will installation take")
    expect(lastText(typed)).toMatch(/1–3 days/)
    await h.say("again")
    const unknown = await h.say("do you sell cars")
    expect(lastText(unknown)).toMatch(/don't have an answer/)
    expect(h.syncs).toHaveLength(0)
  })

  it("H. talk to a person: open vs closed, callback lead", async () => {
    const h = harness()
    await h.start("default")
    const open = await h.say("__human")
    const ho = open.messages[0]
    expect(ho.type === "handoff" && ho.open).toBe(true)
    expect(ho.type === "handoff" && decodeURIComponent(ho.whatsapp_url)).toContain("wa.me/918296970769")

    const closed = harness()
    closed.env.now = new Date("2026-12-20T11:00:00+05:30") // Sunday
    await closed.start("default")
    const c = await closed.say("talk to a person")
    const m = c.messages[0]
    expect(m.type === "handoff" && m.open).toBe(false)
    expect(m.type === "handoff" && m.text).toContain("tomorrow at 9:30 am")
    for (const v of ["callback", "TEST", "9999999999", "yes", "confirm"]) await closed.say(v)
    expect(closed.syncs[closed.syncs.length - 1].sync.plan.type).toBe("callback")
  })

  it("product entry mentions the product and can jump to the solar flow", async () => {
    const h = harness()
    const t = await h.start("product", { product: { handle: "kit-3", title: "3 kW On-Grid Kit", division: "solar", price: 180000 } })
    expect(t.messages.map((m) => (m.type === "text" ? m.text : "")).join(" ")).toContain("3 kW On-Grid Kit")
    await h.say("fit")
    expect(h.state.flow).toBe("solar_home")
    await h.say("__back")
    expect(h.state.flow).toBe("product")
    for (const v of ["quote", "TEST", "9999999999", "560043", "yes", "confirm"]) await h.say(v)
    const last = h.syncs[h.syncs.length - 1].sync
    expect(last.plan).toEqual({ type: "solar_quote", division: "solar" })
    expect(last.data.product_handle).toBe("kit-3")
  })
})

describe("commands and safety", () => {
  it("back, start over and menu work anywhere", async () => {
    const h = harness()
    await h.start("solar")
    await h.say("4000")
    await h.say("rcc")
    await h.say("back")
    expect(h.state.step).toBe("roof_type")
    expect(h.state.answers.roof_type).toBeUndefined()
    await h.say("start over")
    expect(h.state.step).toBe("bill")
    expect(h.state.answers).toEqual({})
    await h.say("menu")
    expect(h.state.flow).toBe("menu")
  })

  it("a failed save on confirm is not reported as success", async () => {
    let calls = 0
    const h = harness({
      syncLead: async () => {
        calls++
        if (calls > 1) throw new Error("db down")
        return { id: "lead_1", reference: "CB-AAAAAA" }
      },
    })
    await h.start("default")
    for (const v of ["__human", "callback", "TEST", "9999999999", "yes"]) await h.say(v)
    const t = await h.say("confirm")
    expect(t.error).toBeTruthy()
    expect(t.messages[0].type).toBe("handoff")
    expect(h.state.step).toBe("summary")
  })

  it("WhatsApp: phone comes from the channel and is not asked", async () => {
    const h = harness()
    await h.start("default", { channel: "whatsapp", channel_phone: "9999999999" })
    await h.say("__human")
    await h.say("callback")
    const t = await h.say("TEST")
    expect(t.input.type).toBe("consent")
    expect(h.syncs[0].sync.data.phone).toBe("9999999999")
  })

  it("after the end, any message opens the menu", async () => {
    const h = harness()
    await h.start("default")
    for (const v of ["__human", "callback", "TEST", "9999999999", "yes", "confirm"]) await h.say(v)
    expect(h.turn.done).toBe(true)
    await h.say("thanks")
    expect(h.state.flow).toBe("menu")
  })
})

describe("helpers", () => {
  it("parses Indian date formats", () => {
    expect(parseDate("21/12/2026", NOW)).toBe("2026-12-21")
    expect(parseDate("21-12-26", NOW)).toBe("2026-12-21")
    expect(parseDate("5/1", NOW)).toBe("2027-01-05")
    expect(parseDate("tomorrow", NOW)).toBe(TOMORROW)
    expect(parseDate("31/02/2027", NOW)).toBeNull()
  })
  it("office hours in India time", () => {
    const h = DEFAULT_CHATBOT_SETTINGS.office_hours
    expect(isOpenNow(h, NOW)).toBe(true)
    expect(isOpenNow(h, new Date("2026-12-18T19:00:00+05:30"))).toBe(false)
    expect(nextOpening(h, new Date("2026-12-18T19:00:00+05:30"))).toBe("tomorrow at 9:30 am")
    expect(nextOpening(h, new Date("2026-12-19T19:00:00+05:30"))).toBe("Monday at 9:30 am")
    expect(nextOpening(h, new Date("2026-12-18T07:00:00+05:30"))).toBe("today at 9:30 am")
  })
  it("settings fall back to defaults when stored data is broken", () => {
    expect(mergeWithDefaults({ bot_name: "" }).bot_name).toBe("Eco Assistant")
    expect(mergeWithDefaults({ bot_name: "Ezy" }).bot_name).toBe("Ezy")
    expect(mergeWithDefaults(null).faqs.length).toBeGreaterThan(0)
  })
  it("backend solar calculator matches the website formulas", () => {
    const e = calculateSolar(4000)
    // 500 units / 120 = 4.17 → 4.5 kW; 9 panels; ₹2,70,000 - ₹78,000 = ₹1,92,000
    expect(e).toMatchObject({ system_kw: 4.5, panel_count: 9, system_cost: 270000, subsidy: 78000, net_cost: 192000, monthly_savings: 4000 })
    expect(calculateSolar(4000, "business").subsidy).toBe(0)
  })
})

import { describe, expect, it } from "@jest/globals"
import { Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { LEAD_MODULE } from "../../modules/lead"
import { LEAD_EVENTS } from "../lead-constants"
import { completeLead, computeLeadStats, createOrMergeLead, csvCell, leadsToCsv, markLeadContacted, updateLead, type LeadRecord } from "../leads"

type Row = Record<string, unknown> & { id: string; created_at: Date }

/** In-memory stand-in for the lead module service. */
function fakeContainer() {
  const leads: Row[] = []
  const activities: Row[] = []
  const emitted: { name: string; data: Record<string, unknown> }[] = []
  let n = 0
  const matches = (row: Row, filter: Record<string, unknown>) =>
    Object.entries(filter).every(([k, v]) => {
      if (v && typeof v === "object" && "$gte" in (v as object)) return (row[k] as Date) >= (v as { $gte: Date }).$gte
      return row[k] === v
    })
  const service = {
    listLeads: async (filter: Record<string, unknown>) =>
      leads.filter((l) => matches(l, filter)).sort((a, b) => +b.created_at - +a.created_at),
    createLeads: async (data: Record<string, unknown>) => {
      const row = { duplicate_count: 0, ...data, id: `lead_${++n}`, created_at: new Date() } as Row
      leads.push(row)
      return row
    },
    updateLeads: async ({ id, ...data }: Record<string, unknown>) => {
      const row = leads.find((l) => l.id === id)!
      Object.assign(row, data)
      return row
    },
    retrieveLead: async (id: string) => leads.find((l) => l.id === id)!,
    createLeadActivities: async (data: Record<string, unknown>) => {
      activities.push({ ...data, id: `act_${activities.length}`, created_at: new Date() })
    },
  }
  const silent = { info: () => {}, warn: () => {}, error: () => {} }
  const container = {
    resolve: (key: string) => {
      if (key === LEAD_MODULE) return service
      if (key === Modules.PRODUCT) return { listProducts: async () => [{ id: "prod_1", handle: "solar-kit-3kw", title: "3 kW Solar Kit" }] }
      if (key === Modules.EVENT_BUS) return { emit: async (e: { name: string; data: Record<string, unknown> }) => emitted.push(e) }
      if (key === "logger") return silent
      throw new Error(`unexpected resolve ${key}`)
    },
  } as unknown as MedusaContainer
  return { container, leads, activities, emitted }
}

const solarForm = {
  type: "solar_quote" as const,
  division: "solar" as const,
  source: "website_form" as const,
  name: "Ravi Kumar",
  phone: "+91 98765 43210",
  monthly_bill: 6000,
  consent: true,
  details: { roof_type: { label: "Roof type", value: "RCC" } },
}

describe("createOrMergeLead", () => {
  it("creates a lead with a reference, score, activity and event", async () => {
    const { container, leads, activities, emitted } = fakeContainer()
    const { lead, merged } = await createOrMergeLead(container, solarForm)
    expect(merged).toBe(false)
    expect(lead.reference).toMatch(/^SQ-[A-Z2-9]{6}$/)
    expect(lead.phone).toBe("9876543210")
    // bill ≥5000 (30) + RCC roof (10) + phone (10) + consent (5)
    expect(lead.score).toBe(55)
    expect(lead.temperature).toBe("warm")
    expect(leads).toHaveLength(1)
    expect(activities.map((a) => a.kind)).toEqual(["created"])
    expect(emitted).toEqual([{ name: LEAD_EVENTS.created, data: { id: lead.id } }])
  })

  it("links the product by handle", async () => {
    const { container } = fakeContainer()
    const { lead } = await createOrMergeLead(container, { ...solarForm, product_handle: "solar-kit-3kw" })
    expect(lead.product_title).toBe("3 kW Solar Kit")
    expect(lead.product_id).toBe("prod_1")
  })

  it("merges the same phone + type within 24 hours and returns the same reference", async () => {
    const { container, leads, activities, emitted } = fakeContainer()
    const first = await createOrMergeLead(container, solarForm)
    const second = await createOrMergeLead(container, {
      ...solarForm,
      phone: "09876543210",
      email: "ravi@example.com",
      preferred_date: new Date("2027-01-05T00:00:00Z"),
      details: { owns_home: { label: "Own the house", value: "Yes" } },
    })
    expect(second.merged).toBe(true)
    expect(second.lead.reference).toBe(first.lead.reference)
    expect(leads).toHaveLength(1)
    expect(second.lead.duplicate_count).toBe(1)
    expect(second.lead.email).toBe("ravi@example.com")
    expect(Object.keys(second.lead.details!)).toEqual(["roof_type", "owns_home"])
    // + survey date (20) + email (5) now → hot
    expect(second.lead.temperature).toBe("hot")
    expect(activities.map((a) => a.kind)).toEqual(["created", "merged_duplicate"])
    expect(emitted).toHaveLength(1) // the team is not emailed twice
  })

  it("does not merge a different type or a lead older than 24 hours", async () => {
    const { container, leads } = fakeContainer()
    await createOrMergeLead(container, solarForm)
    await createOrMergeLead(container, { ...solarForm, type: "contact" })
    expect(leads).toHaveLength(2)
    leads[0].created_at = new Date(Date.now() - 25 * 60 * 60 * 1000)
    await createOrMergeLead(container, solarForm)
    expect(leads).toHaveLength(3)
  })

  it("partial chat lead: no event until completed, then exactly one", async () => {
    const { container, emitted } = fakeContainer()
    const { lead } = await createOrMergeLead(container, { ...solarForm, type: "chatbot", source: "website_chat", is_complete: false })
    expect(lead.is_complete).toBe(false)
    expect(emitted).toHaveLength(0)
    await completeLead(container, lead.id)
    await completeLead(container, lead.id)
    expect(emitted).toHaveLength(1)
  })
})

describe("updateLead / markLeadContacted", () => {
  it("writes status_changed activity and event", async () => {
    const { container, activities, emitted } = fakeContainer()
    const { lead } = await createOrMergeLead(container, solarForm)
    await updateLead(container, lead.id, { status: "quoted", city: "Mysuru" }, "user_1")
    const kinds = activities.map((a) => a.kind)
    expect(kinds).toEqual(["created", "status_changed", "updated"])
    expect(activities[1]).toMatchObject({ from_status: "new", to_status: "quoted", user_id: "user_1" })
    expect(emitted.map((e) => e.name)).toEqual([LEAD_EVENTS.created, LEAD_EVENTS.statusChanged])
  })
  it("contacted moves new → contacted only once", async () => {
    const { container, activities } = fakeContainer()
    const { lead } = await createOrMergeLead(container, solarForm)
    const a = await markLeadContacted(container, lead.id, "whatsapp", null)
    expect(a.status).toBe("contacted")
    expect(a.last_contacted_at).toBeInstanceOf(Date)
    await markLeadContacted(container, lead.id, "call", null)
    expect(activities.map((x) => x.kind)).toEqual(["created", "contacted_whatsapp", "status_changed", "contacted_call"])
  })
})

describe("computeLeadStats", () => {
  const now = new Date("2026-12-19T10:00:00+05:30")
  const row = (o: Partial<LeadRecord>) =>
    ({ status: "new", type: "contact", temperature: "cold", source: "website_form", is_complete: true, created_at: now, next_follow_up_at: null, ...o }) as LeadRecord
  it("counts today, month, hot, overdue, incomplete and conversion", () => {
    const s = computeLeadStats(
      [
        row({ temperature: "hot" }),
        row({ status: "won", created_at: new Date("2026-12-01T10:00:00+05:30") }),
        row({ status: "spam" }),
        row({ is_complete: false, next_follow_up_at: new Date("2026-12-18T10:00:00+05:30") }),
        row({ status: "won", next_follow_up_at: new Date("2026-12-18T10:00:00+05:30") }),
        row({ created_at: new Date("2026-10-01T10:00:00+05:30") }),
      ],
      now,
    )
    expect(s.total).toBe(6)
    expect(s.new_today).toBe(4)
    expect(s.this_month).toBe(5)
    expect(s.hot).toBe(1)
    expect(s.incomplete).toBe(1)
    expect(s.overdue_follow_ups).toBe(1) // the won one does not count
    expect(s.conversion_rate).toBe(40) // 2 won of 5 (spam excluded)
    expect(s.per_day).toHaveLength(30)
    expect(s.per_day[29]).toEqual({ date: "2026-12-19", count: 4 })
  })
})

describe("CSV", () => {
  it("quotes, escapes and blocks spreadsheet formulas", () => {
    expect(csvCell('He said "hi", ok')).toBe('"He said ""hi"", ok"')
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)")
    expect(csvCell(null)).toBe("")
  })
  it("starts with a BOM and uses CRLF", () => {
    const csv = leadsToCsv([{ reference: "SQ-ABCDEF", name: "रवि", details: null } as LeadRecord])
    expect(csv.startsWith("\uFEFFReference,")).toBe(true)
    expect(csv.split("\r\n")).toHaveLength(3)
    expect(csv).toContain("रवि")
  })
})

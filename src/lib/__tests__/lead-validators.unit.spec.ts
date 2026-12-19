import { describe, expect, it } from "@jest/globals"
import { StoreLeadSchema, AdminUpdateLeadSchema } from "../lead-validators"
import { createRateLimiter } from "../rate-limit"

const base = { type: "solar_quote", phone: "98765 43210", consent: true, started_at: 1 }

describe("StoreLeadSchema", () => {
  it("accepts a valid form and cleans it", () => {
    const r = StoreLeadSchema.parse({
      ...base,
      name: "  <script>x</script>Ravi ",
      email: "RAVI@Example.com",
      pincode: "560 043",
      preferred_date: "2027-01-05",
      details: { roof_type: { label: "Roof", value: "RCC" }, owns_home: true, "bad key!": "x" },
    })
    expect(r.name).toBe("xRavi")
    expect(r.email).toBe("ravi@example.com")
    expect(r.pincode).toBe("560043")
    expect(r.preferred_date?.toISOString()).toBe("2027-01-05T00:00:00.000Z")
    expect(r.details).toEqual({
      roof_type: { label: "Roof", value: "RCC" },
      owns_home: { label: "owns home", value: "Yes" },
      badkey: { label: "badkey", value: "x" },
    })
  })
  it.each([
    [{ phone: "12345" }, "phone"],
    [{ consent: false }, "consent"],
    [{ email: "nope" }, "email"],
    [{ pincode: "012345" }, "pincode"],
    [{ type: "chatbot" }, "type"],
    [{ preferred_date: "05/01/2027" }, "preferred_date"],
  ])("rejects %o", (patch, field) => {
    const r = StoreLeadSchema.safeParse({ ...base, ...patch })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].path[0]).toBe(field)
  })
  it("newsletter needs an email, not a phone", () => {
    expect(StoreLeadSchema.safeParse({ type: "newsletter", email: "a@b.in", consent: true, started_at: 1 }).success).toBe(true)
    expect(StoreLeadSchema.safeParse({ type: "newsletter", consent: true, started_at: 1 }).success).toBe(false)
  })
})

describe("AdminUpdateLeadSchema", () => {
  it("rejects unknown fields and bad statuses", () => {
    expect(AdminUpdateLeadSchema.safeParse({ reference: "X" }).success).toBe(false)
    expect(AdminUpdateLeadSchema.safeParse({ status: "maybe" }).success).toBe(false)
    expect(AdminUpdateLeadSchema.parse({ status: "won", next_follow_up_at: null })).toEqual({ status: "won", next_follow_up_at: null })
  })
})

describe("rate limiter", () => {
  it("allows max hits per window, then blocks, then resets", async () => {
    const limit = createRateLimiter()
    const rule = { name: "t", max: 2, windowMs: 1000 }
    expect((await limit(rule, "ip", 0)).allowed).toBe(true)
    expect((await limit(rule, "ip", 10)).allowed).toBe(true)
    const third = await limit(rule, "ip", 20)
    expect(third.allowed).toBe(false)
    expect(third.retryAfterSec).toBe(1)
    expect((await limit(rule, "other-ip", 20)).allowed).toBe(true)
    expect((await limit(rule, "ip", 1001)).allowed).toBe(true)
  })
})

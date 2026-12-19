import { describe, expect, it } from "@jest/globals"
import { cleanText, hashIp, makeLeadReference, maskEmail, maskPhone, mergeLeadFields, normalizeIndianPhone, REFERENCE_ALPHABET } from "../lead-utils"

describe("makeLeadReference", () => {
  it("uses the type prefix and 6 safe characters", () => {
    for (let i = 0; i < 200; i++) {
      const ref = makeLeadReference("solar_quote")
      expect(ref).toMatch(/^SQ-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/)
    }
    expect(makeLeadReference("water_test")).toMatch(/^WT-/)
    expect(makeLeadReference("chatbot")).toMatch(/^CH-/)
  })
  it("never uses look-alike characters", () => {
    for (const c of "01OIL") expect(REFERENCE_ALPHABET).not.toContain(c)
  })
  it("is deterministic with an injected random source", () => {
    expect(makeLeadReference("contact", () => 0)).toBe("CT-222222")
  })
})

describe("normalizeIndianPhone", () => {
  it.each([
    ["9876543210", "9876543210"],
    ["+91 98765 43210", "9876543210"],
    ["919876543210", "9876543210"],
    ["09876543210", "9876543210"],
    ["98765-43210", "9876543210"],
  ])("%s → %s", (input, out) => expect(normalizeIndianPhone(input)).toBe(out))
  it.each(["5876543210", "987654321", "98765432101", "", null, undefined, "abc"])("rejects %s", (input) =>
    expect(normalizeIndianPhone(input as string)).toBeNull(),
  )
})

describe("masking and hashing", () => {
  it("masks phones and emails for logs", () => {
    expect(maskPhone("9876543210")).toBe("98******10")
    expect(maskPhone(null)).toBe("-")
    expect(maskEmail("ravi@example.com")).toBe("r***@example.com")
  })
  it("hashes IPs with the salt and never returns the raw IP", () => {
    const a = hashIp("1.2.3.4", "salt-a")
    expect(a).toHaveLength(64)
    expect(a).not.toContain("1.2.3.4")
    expect(hashIp("1.2.3.4", "salt-b")).not.toBe(a)
    expect(hashIp(null, "x")).toBeNull()
  })
})

describe("cleanText", () => {
  it("strips HTML, control characters and trims", () => {
    expect(cleanText("  <b>Hello</b>\u0007 world  ")).toBe("Hello world")
    expect(cleanText("   ")).toBeNull()
    expect(cleanText("abcdef", 3)).toBe("abc")
  })
})

describe("mergeLeadFields", () => {
  const existing = {
    name: "Ravi",
    email: null,
    city: "Bengaluru",
    message: "First message",
    consent: false,
    details: { roof_type: { label: "Roof", value: "RCC" } },
  }
  it("keeps old values when new ones are empty, and adds new ones", () => {
    const update = mergeLeadFields(existing, { name: "", email: "ravi@example.com", city: null })
    expect(update).toEqual({ email: "ravi@example.com" })
  })
  it("appends a second message instead of replacing it", () => {
    expect(mergeLeadFields(existing, { message: "Second" }).message).toBe("First message\n---\nSecond")
  })
  it("merges details and turns consent on but never off", () => {
    const update = mergeLeadFields(existing, { consent: true, details: { owns_home: { label: "Own home", value: "Yes" } } })
    expect(update.consent).toBe(true)
    expect(update.details).toEqual({ roof_type: { label: "Roof", value: "RCC" }, owns_home: { label: "Own home", value: "Yes" } })
    expect(mergeLeadFields({ consent: true }, { consent: false })).toEqual({})
  })
})

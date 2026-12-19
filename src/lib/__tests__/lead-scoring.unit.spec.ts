import { describe, expect, it } from "@jest/globals"
import { SCORE_WEIGHTS, scoreLead, temperatureFor, type ScoreSignals } from "../lead-scoring"

const none: ScoreSignals = {
  division: null,
  monthlyBill: null,
  isBusiness: false,
  hasSurveyDate: false,
  hasEmail: false,
  ownsHomeOrRccRoof: false,
  fromProductPage: false,
  wholeHouse: false,
  waterTestBooked: false,
  productChosen: false,
  validPhone: false,
  consent: false,
}

describe("scoreLead", () => {
  it("scores an empty lead as 0 / cold", () => {
    expect(scoreLead(none)).toEqual({ score: 0, temperature: "cold" })
  })
  it("solar: high bill + survey date + phone + consent = hot", () => {
    const r = scoreLead({ ...none, division: "solar", monthlyBill: 6000, hasSurveyDate: true, validPhone: true, consent: true })
    expect(r.score).toBe(30 + 20 + 10 + 5)
    expect(r.temperature).toBe("hot")
  })
  it("solar: bill ₹2,500–4,999 gets the smaller bonus only", () => {
    expect(scoreLead({ ...none, division: "solar", monthlyBill: 2500 }).score).toBe(SCORE_WEIGHTS.solar.billAtLeast2500)
    expect(scoreLead({ ...none, division: "solar", monthlyBill: 2499 }).score).toBe(0)
  })
  it("solar signals do not count for aqua leads and vice versa", () => {
    expect(scoreLead({ ...none, division: "aqua", monthlyBill: 9000, hasSurveyDate: true }).score).toBe(0)
    expect(scoreLead({ ...none, division: "solar", waterTestBooked: true, wholeHouse: true }).score).toBe(0)
  })
  it("aqua: whole house + water test + product = 45 (warm)", () => {
    const r = scoreLead({ ...none, division: "aqua", wholeHouse: true, waterTestBooked: true, productChosen: true })
    expect(r).toEqual({ score: 45, temperature: "warm" })
  })
  it("caps at 100", () => {
    const all = Object.fromEntries(Object.keys(none).map((k) => [k, true])) as unknown as ScoreSignals
    expect(scoreLead({ ...all, division: "both", monthlyBill: 99999 }).score).toBe(100)
  })
  it("accepts custom weights", () => {
    const w = { ...SCORE_WEIGHTS, any: { validPhone: 70, consent: 0 } }
    expect(scoreLead({ ...none, validPhone: true }, w).temperature).toBe("hot")
  })
})

describe("temperatureFor", () => {
  it.each([[0, "cold"], [29, "cold"], [30, "warm"], [59, "warm"], [60, "hot"], [100, "hot"]])("%i → %s", (score, t) =>
    expect(temperatureFor(score)).toBe(t),
  )
})

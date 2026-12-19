import type { LeadTemperature } from "./lead-constants"

/**
 * Lead score (0–100) and temperature. Change the weights here.
 * Signals are worked out from a lead in src/lib/leads.ts (leadSignals).
 */
export const SCORE_WEIGHTS = {
  solar: {
    billAtLeast5000: 30,
    billAtLeast2500: 20,
    business: 15,
    surveyDate: 20,
    email: 5,
    ownsHomeOrRccRoof: 10,
    fromProductPage: 5,
  },
  aqua: {
    wholeHouse: 15,
    waterTestBooked: 20,
    productChosen: 10,
  },
  any: {
    validPhone: 10,
    consent: 5,
  },
} as const

/** Same shape as SCORE_WEIGHTS, any numbers. */
export type ScoreWeights = { [G in keyof typeof SCORE_WEIGHTS]: { [K in keyof (typeof SCORE_WEIGHTS)[G]]: number } }

export const TEMPERATURE_THRESHOLDS = { hot: 60, warm: 30 } as const

export type ScoreSignals = {
  division: "aqua" | "solar" | "both" | null
  monthlyBill: number | null
  isBusiness: boolean
  hasSurveyDate: boolean
  hasEmail: boolean
  ownsHomeOrRccRoof: boolean
  fromProductPage: boolean
  wholeHouse: boolean
  waterTestBooked: boolean
  productChosen: boolean
  validPhone: boolean
  consent: boolean
}

export function scoreLead(s: ScoreSignals, w: ScoreWeights = SCORE_WEIGHTS): { score: number; temperature: LeadTemperature } {
  let score = 0
  const solar = s.division === "solar" || s.division === "both"
  const aqua = s.division === "aqua" || s.division === "both"
  if (solar) {
    if (s.monthlyBill !== null && s.monthlyBill >= 5000) score += w.solar.billAtLeast5000
    else if (s.monthlyBill !== null && s.monthlyBill >= 2500) score += w.solar.billAtLeast2500
    if (s.isBusiness) score += w.solar.business
    if (s.hasSurveyDate) score += w.solar.surveyDate
    if (s.hasEmail) score += w.solar.email
    if (s.ownsHomeOrRccRoof) score += w.solar.ownsHomeOrRccRoof
    if (s.fromProductPage) score += w.solar.fromProductPage
  }
  if (aqua) {
    if (s.wholeHouse) score += w.aqua.wholeHouse
    if (s.waterTestBooked) score += w.aqua.waterTestBooked
    if (s.productChosen) score += w.aqua.productChosen
  }
  if (s.validPhone) score += w.any.validPhone
  if (s.consent) score += w.any.consent
  score = Math.max(0, Math.min(100, score))
  return { score, temperature: temperatureFor(score) }
}

export const temperatureFor = (score: number): LeadTemperature =>
  score >= TEMPERATURE_THRESHOLDS.hot ? "hot" : score >= TEMPERATURE_THRESHOLDS.warm ? "warm" : "cold"

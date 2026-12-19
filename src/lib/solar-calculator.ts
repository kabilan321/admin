/**
 * Solar estimate. Same formulas as the website's calculateSolar()
 * (ecozynth-main/src/demo/config.ts); the numbers come from the Chatbot
 * settings page (SolarSettings), with the website's values as defaults.
 */

export type SolarSettings = {
  units_per_kw_month: number
  roof_sqft_per_kw: number
  tariff_per_unit: number
  cost_per_watt_home: number
  cost_per_watt_business: number
  panel_wp: number
  min_kw: number
  max_kw_home: number
  max_kw_business: number
  lifetime_years: number
  tariff_escalation_pct: number
  subsidy_per_kw_first_two: number
  subsidy_third_kw: number
  subsidy_cap: number
}

export const DEFAULT_SOLAR_SETTINGS: SolarSettings = {
  units_per_kw_month: 120,
  roof_sqft_per_kw: 100,
  tariff_per_unit: 8,
  cost_per_watt_home: 60,
  cost_per_watt_business: 52,
  panel_wp: 540,
  min_kw: 1,
  max_kw_home: 10,
  max_kw_business: 100,
  lifetime_years: 25,
  tariff_escalation_pct: 3,
  subsidy_per_kw_first_two: 30000,
  subsidy_third_kw: 18000,
  subsidy_cap: 78000,
}

export type PropertyType = "home" | "business"

export type SolarEstimate = {
  monthly_bill: number
  monthly_units: number
  system_kw: number
  panel_count: number
  roof_area_sqft: number
  system_cost: number
  subsidy: number
  net_cost: number
  monthly_savings: number
  yearly_savings: number
  payback_years: number
  lifetime_savings: number
  lifetime_years: number
}

/** PM Surya Ghar style residential subsidy (homes only). */
export function estimateSubsidy(systemKw: number, property: PropertyType, s: SolarSettings = DEFAULT_SOLAR_SETTINGS): number {
  if (property !== "home") return 0
  const firstTwo = Math.min(systemKw, 2) * s.subsidy_per_kw_first_two
  const third = Math.max(0, Math.min(systemKw - 2, 1)) * s.subsidy_third_kw
  return Math.min(firstTwo + third, s.subsidy_cap)
}

export function calculateSolar(
  monthlyBill: number,
  property: PropertyType = "home",
  s: SolarSettings = DEFAULT_SOLAR_SETTINGS,
): SolarEstimate {
  const monthlyUnits = s.tariff_per_unit > 0 ? monthlyBill / s.tariff_per_unit : 0
  const rawKw = s.units_per_kw_month > 0 ? monthlyUnits / s.units_per_kw_month : 0
  const maxKw = property === "home" ? s.max_kw_home : s.max_kw_business
  // Round up to the nearest 0.5 kW, within sensible limits.
  const systemKw = Math.min(maxKw, Math.max(s.min_kw, Math.ceil(rawKw * 2) / 2))

  const panelCount = Math.ceil((systemKw * 1000) / s.panel_wp)
  const roofArea = Math.round(systemKw * s.roof_sqft_per_kw)
  const costPerWatt = property === "home" ? s.cost_per_watt_home : s.cost_per_watt_business
  const systemCost = Math.round(systemKw * 1000 * costPerWatt)
  const subsidy = estimateSubsidy(systemKw, property, s)
  const netCost = systemCost - subsidy

  const generated = systemKw * s.units_per_kw_month
  const monthlySavings = Math.round(Math.min(generated, monthlyUnits) * s.tariff_per_unit)
  const yearlySavings = monthlySavings * 12
  const g = s.tariff_escalation_pct / 100
  const lifetimeSavings = Math.round(
    g === 0 ? yearlySavings * s.lifetime_years : (yearlySavings * ((1 + g) ** s.lifetime_years - 1)) / g,
  )

  return {
    monthly_bill: Math.round(monthlyBill),
    monthly_units: Math.round(monthlyUnits),
    system_kw: systemKw,
    panel_count: panelCount,
    roof_area_sqft: roofArea,
    system_cost: systemCost,
    subsidy,
    net_cost: netCost,
    monthly_savings: monthlySavings,
    yearly_savings: yearlySavings,
    payback_years: yearlySavings > 0 ? Math.round((netCost / yearlySavings) * 10) / 10 : 0,
    lifetime_savings: lifetimeSavings,
    lifetime_years: s.lifetime_years,
  }
}

const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })
export const formatINR = (n: number) => INR.format(n)

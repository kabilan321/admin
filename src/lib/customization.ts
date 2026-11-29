/**
 * Choices offered by the website's "Customize Your Own Saree" form
 * (website-main/app/customization). Keep both lists in sync.
 */
export const GARMENTS = ["shirt", "kurta"] as const
export const MATERIALS = ["Cotton", "Silk", "Other material"] as const
// Shirt: collar + sleeve. Kurta: collar + lining (no sleeve choice).
export const SHIRT_COLLARS = ["Mandarin collar", "Open notch collar"] as const
export const KURTA_COLLARS = ["V-slit collar", "Mandarin collar"] as const
export const SLEEVES = ["Full sleeve", "Half sleeve"] as const
export const LININGS = ["With lining", "Without lining"] as const
export const SIZES = ["M", "L"] as const
export const MEASUREMENT_NAMES = ["Chest", "Shoulder", "Length"] as const

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max)
const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null =>
  list.includes(value as T) ? (value as T) : null

export type CustomizationInput = {
  garment: (typeof GARMENTS)[number]
  material: string
  material_other: string | null
  collar: string
  sleeve: string | null
  lining: string | null
  size: string
  measurements: Record<string, number>
  notes: string | null
  name: string
  email: string
  phone: string
}

/** Checks a request from the website. Returns the clean data or a message for the customer. */
export function parseCustomization(body: any): { data?: CustomizationInput; error?: string } {
  const garment = oneOf(GARMENTS, body?.garment)
  if (!garment) return { error: "Please choose a shirt or a kurta." }
  const isShirt = garment === "shirt"
  const material = oneOf(MATERIALS, body?.material)
  const collar = oneOf(isShirt ? SHIRT_COLLARS : KURTA_COLLARS, body?.collar)
  const sleeve = isShirt ? oneOf(SLEEVES, body?.sleeve) : null
  const lining = isShirt ? null : oneOf(LININGS, body?.lining)
  const size = oneOf(SIZES, body?.size)
  if (!material) return { error: "Please choose a material." }
  if (!collar) return { error: "Please choose a collar." }
  if (isShirt && !sleeve) return { error: "Please choose full or half sleeve." }
  if (!isShirt && !lining) return { error: "Please choose with or without lining." }
  if (!size) return { error: "Please choose a size." }

  const material_other = material === "Other material" ? text(body?.material_other, 200) : ""
  if (material === "Other material" && !material_other) return { error: "Please tell us which material." }

  const measurements: Record<string, number> = {}
  for (const name of MEASUREMENT_NAMES) {
    const value = Number(body?.measurements?.[name])
    if (!Number.isFinite(value) || value <= 0 || value > 100) {
      return { error: `Please check the ${name.toLowerCase()} measurement.` }
    }
    measurements[name] = Math.round(value * 10) / 10
  }

  const name = text(body?.name, 100)
  const email = text(body?.email, 254).toLowerCase()
  const phone = text(body?.phone, 20)
  if (name.length < 2) return { error: "Please enter your name." }
  if (!EMAIL.test(email)) return { error: "Please enter a valid email address." }
  if (phone.replace(/\D/g, "").length < 10) return { error: "Please enter your phone / WhatsApp number." }

  return {
    data: {
      garment,
      material,
      material_other: material_other || null,
      collar,
      sleeve,
      lining,
      size,
      measurements,
      notes: text(body?.notes, 1000) || null,
      name,
      email,
      phone,
    },
  }
}

/** Request number customers write on their saree parcel, e.g. "BR-K7Q2ZD" (same as the website shows) */
export const requestNumber = (id: string) => `BR-${id.slice(-6).toUpperCase()}`

/**
 * Very small in-memory limit per visitor (IP), so the public form can't be
 * used to flood the store. Resets when the server restarts.
 */
const hits = new Map<string, number[]>()

/** The visitor's address. Behind Hostinger's CDN every request comes from the CDN, so use the forwarded one. */
export function visitor(req: { ip?: string; headers: Record<string, unknown> }) {
  const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim()
  return forwarded || req.ip || "unknown"
}

export function tooManyRequests(key: string, max: number, windowMs: number) {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > max
}

import { sdk } from "./sdk"

/**
 * Aqua / Solar ("divisions") for the admin pages.
 * Backend: src/lib/divisions.ts and src/api/admin/ecozynth.
 */
export type Division = "aqua" | "solar"
export const DIVISIONS: Division[] = ["aqua", "solar"]
export const DIVISION_LABEL: Record<Division, string> = { aqua: "Aqua", solar: "Solar" }
export const isDivision = (value: unknown): value is Division => value === "aqua" || value === "solar"

export type FieldType = "text" | "number" | "textarea" | "boolean"
export const FIELD_TYPES: { value: FieldType; label: string; hint: string }[] = [
  { value: "text", label: "Short text", hint: "e.g. brand, model, connection size" },
  { value: "textarea", label: "Long text", hint: "several lines, e.g. what's in the box" },
  { value: "number", label: "Number", hint: "e.g. capacity, wattage (add a unit)" },
  { value: "boolean", label: "Yes / No", hint: "e.g. installation included" },
]
export const fieldTypeLabel = (type: FieldType) => FIELD_TYPES.find((t) => t.value === type)?.label ?? type

export type CustomField = { key: string; label: string; type: FieldType; unit: string | null }
export type CustomFields = Record<Division, CustomField[]>

export type DivisionCategory = { id: string; name: string; handle: string; description: string | null; depth: number }
export type DivisionInfo = {
  root: { id: string; name: string; handle: string }
  categories: DivisionCategory[]
  fields: CustomField[]
}

export type DivisionProduct = {
  id: string
  handle: string
  title: string
  status: string
  division: Division
  short_description: string | null
  thumbnail: string | null
  images: string[]
  category: { id: string; handle: string; name: string } | null
  price: number | null
  stock: number | null
  variant_id: string | null
  created_at: string
  specs: { key: string; label: string; value: string; unit: string | null }[]
}

export type DivisionProductList = DivisionInfo & { products: DivisionProduct[] }

export const divisionsQueryKey = ["ecozynth-divisions"]
export const fetchDivisions = () => sdk.client.fetch<Record<Division, DivisionInfo>>("/admin/ecozynth/divisions")

export const divisionProductsQueryKey = (division: Division) => ["ecozynth-division-products", division]
export const fetchDivisionProducts = (division: Division) =>
  sdk.client.fetch<DivisionProductList>(`/admin/ecozynth/divisions/${division}/products`)

export const customFieldsQueryKey = ["ecozynth-custom-fields"]

export const rupees = (n: number | null) =>
  n === null ? "-" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n)

export const stockText = (n: number | null) => (n === null ? "Not tracked" : n === 0 ? "Sold out" : `${n} in stock`)

export const errorMessage = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong")

export const fieldLabel = (f: Pick<CustomField, "label" | "unit">) => (f.unit ? `${f.label} (${f.unit})` : f.label)

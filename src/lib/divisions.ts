import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { getPriceStockForProducts, setStock } from "./stock"

/**
 * Ecozynth's two product lines ("divisions"): Aqua and Solar.
 *
 * - Each division is a top-level product category (handle "aqua" / "solar").
 *   Its sub-categories (Water Softeners, Hybrid Kits, ...) sit under it, and a
 *   product belongs to a division through its category.
 * - Custom fields: per-division list of extra product fields (e.g. "Capacity",
 *   kW). The list is kept in the store's metadata; each product's values are in
 *   the product's metadata as "spec_<key>".
 *
 * Used by the admin pages (Aqua, Solar, Custom fields, Categories) and by the
 * website's shop pages (src/api/store/ecozynth).
 */

export const DIVISIONS = ["aqua", "solar"] as const
export type Division = (typeof DIVISIONS)[number]
export const DIVISION_LABEL: Record<Division, string> = { aqua: "Aqua", solar: "Solar" }
export const isDivision = (value: unknown): value is Division => value === "aqua" || value === "solar"

export const FIELD_TYPES = ["text", "number", "textarea", "boolean"] as const
export type FieldType = (typeof FIELD_TYPES)[number]
export type CustomField = { key: string; label: string; type: FieldType; unit: string | null }
export type CustomFields = Record<Division, CustomField[]>

const FIELDS_METADATA_KEY = "ecozynth_custom_fields"
export const SPEC_PREFIX = "spec_"
const MAX_FIELDS = 50

/** Shown until the fields are first edited (taken from the website's product specs). */
const DEFAULT_FIELDS: CustomFields = {
  aqua: [
    { key: "stages", label: "Filtration stages", type: "text", unit: null },
    { key: "filter_life", label: "Filter life", type: "text", unit: null },
    { key: "connection_size", label: "Connection size", type: "text", unit: null },
    { key: "warranty", label: "Warranty", type: "text", unit: null },
  ],
  solar: [
    { key: "capacity", label: "Capacity", type: "number", unit: "kW" },
    { key: "panel_count", label: "Number of panels", type: "number", unit: null },
    { key: "panel_wattage", label: "Panel wattage", type: "number", unit: "Wp" },
    { key: "phase", label: "Phase", type: "text", unit: null },
    { key: "inverter_brand", label: "Inverter brand", type: "text", unit: null },
    { key: "warranty_years", label: "Warranty", type: "number", unit: "years" },
    { key: "installation_included", label: "Installation included", type: "boolean", unit: null },
  ],
}

const slugify = (text: string, separator = "-") =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, separator)
    .replace(new RegExp(`^\\${separator}+|\\${separator}+$`, "g"), "")

/* ------------------------------------------------------------------ */
/* Categories                                                          */
/* ------------------------------------------------------------------ */

type CategoryRow = {
  id: string
  name: string
  handle: string
  description: string | null
  parent_category_id: string | null
  mpath: string | null
  rank: number | null
}
export type DivisionRoots = Record<Division, { id: string; name: string; handle: string }>

const CATEGORY_FIELDS = ["id", "name", "handle", "description", "parent_category_id", "mpath", "rank"]

async function loadRootCategories(container: MedusaContainer) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product_category",
    fields: ["id", "name", "handle"],
    filters: { handle: [...DIVISIONS] },
  })
  return data as { id: string; name: string; handle: string }[]
}

/** The "Aqua" and "Solar" top-level categories, created if missing. */
export async function ensureDivisionRoots(container: MedusaContainer): Promise<DivisionRoots> {
  let rows = await loadRootCategories(container)
  const missing = DIVISIONS.filter((d) => !rows.some((r) => r.handle === d))
  if (missing.length) {
    try {
      await createProductCategoriesWorkflow(container).run({
        input: {
          product_categories: missing.map((d) => ({
            name: DIVISION_LABEL[d],
            handle: d,
            is_active: true,
            is_internal: false,
          })),
        },
      })
    } catch {
      // Another request created them at the same time; read them again below
    }
    rows = await loadRootCategories(container)
  }
  const roots = {} as DivisionRoots
  for (const d of DIVISIONS) {
    const row = rows.find((r) => r.handle === d)
    if (!row) throw new Error(`Could not set up the "${DIVISION_LABEL[d]}" category.`)
    roots[d] = row
  }
  return roots
}

async function loadAllCategories(container: MedusaContainer): Promise<CategoryRow[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product_category", fields: CATEGORY_FIELDS })
  return data as unknown as CategoryRow[]
}

const pathIds = (c: Pick<CategoryRow, "mpath">) => (c.mpath ?? "").split(".").filter(Boolean)

/** Which division a category belongs to (null = neither) */
function divisionOfCategory(c: Pick<CategoryRow, "id" | "mpath">, roots: DivisionRoots): Division | null {
  const ids = [...pathIds(c), c.id]
  return DIVISIONS.find((d) => ids.includes(roots[d].id)) ?? null
}

export type DivisionCategory = { id: string; name: string; handle: string; description: string | null; depth: number }

/** Sub-categories of a division (not the top-level one itself), in tree order */
function categoriesOf(all: CategoryRow[], roots: DivisionRoots, division: Division): DivisionCategory[] {
  const rootId = roots[division].id
  const byParent = new Map<string | null, CategoryRow[]>()
  for (const c of all) {
    const list = byParent.get(c.parent_category_id) ?? []
    list.push(c)
    byParent.set(c.parent_category_id, list)
  }
  const out: DivisionCategory[] = []
  const walk = (parentId: string, depth: number) => {
    const children = (byParent.get(parentId) ?? []).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    for (const c of children) {
      out.push({ id: c.id, name: c.name, handle: c.handle, description: c.description || null, depth })
      walk(c.id, depth + 1)
    }
  }
  walk(rootId, 0)
  return out
}

export async function getDivisionCategories(container: MedusaContainer, division: Division) {
  const [roots, all] = await Promise.all([ensureDivisionRoots(container), loadAllCategories(container)])
  return { root: roots[division], categories: categoriesOf(all, roots, division) }
}

/** Creates a sub-category under Aqua or Solar (or under one of its sub-categories). */
export async function createDivisionCategory(
  container: MedusaContainer,
  division: Division,
  input: { name: string; description?: string | null; parent_category_id?: string | null }
) {
  const name = input.name.trim()
  if (!name) throw new Error("Enter a category name.")
  if (name.length > 80) throw new Error("Category names can be at most 80 characters.")

  const [roots, all] = await Promise.all([ensureDivisionRoots(container), loadAllCategories(container)])
  let parentId = roots[division].id
  if (input.parent_category_id) {
    const parent = all.find((c) => c.id === input.parent_category_id)
    if (!parent || divisionOfCategory(parent, roots) !== division) {
      throw new Error(`That parent category is not under ${DIVISION_LABEL[division]}.`)
    }
    parentId = parent.id
  }

  // Handles are unique across the whole store ("accessories" can exist in both divisions)
  const taken = new Set(all.map((c) => c.handle))
  const base = slugify(name) || "category"
  let handle = taken.has(base) ? `${division}-${base}` : base
  for (let n = 2; taken.has(handle); n++) handle = `${division}-${base}-${n}`

  const { result } = await createProductCategoriesWorkflow(container).run({
    input: {
      product_categories: [
        {
          name,
          handle,
          description: input.description?.trim() || undefined,
          parent_category_id: parentId,
          is_active: true,
          is_internal: false,
        },
      ],
    },
  })
  return result[0]
}

/* ------------------------------------------------------------------ */
/* Custom fields                                                       */
/* ------------------------------------------------------------------ */

export async function getCustomFields(container: MedusaContainer): Promise<CustomFields> {
  const storeModule = container.resolve(Modules.STORE)
  const [store] = await storeModule.listStores({}, { select: ["id", "metadata"] })
  const raw = store?.metadata?.[FIELDS_METADATA_KEY]
  if (typeof raw !== "string") return structuredClone(DEFAULT_FIELDS)
  try {
    const parsed = JSON.parse(raw) as Partial<CustomFields>
    return {
      aqua: Array.isArray(parsed.aqua) ? parsed.aqua : structuredClone(DEFAULT_FIELDS.aqua),
      solar: Array.isArray(parsed.solar) ? parsed.solar : structuredClone(DEFAULT_FIELDS.solar),
    }
  } catch {
    return structuredClone(DEFAULT_FIELDS)
  }
}

/**
 * Replaces one division's field list. Existing fields keep their key (so
 * renaming a label never loses product values); new fields get a key made
 * from their label.
 */
export async function saveCustomFields(
  container: MedusaContainer,
  division: Division,
  input: { key?: string | null; label: string; type: string; unit?: string | null }[]
): Promise<CustomFields> {
  if (input.length > MAX_FIELDS) throw new Error(`At most ${MAX_FIELDS} fields per division.`)
  const current = await getCustomFields(container)
  const existingKeys = new Set(current[division].map((f) => f.key))
  const used = new Set<string>()
  const fields: CustomField[] = []

  for (const f of input) {
    const label = String(f.label ?? "").trim()
    if (!label) throw new Error("Every field needs a name.")
    if (label.length > 60) throw new Error(`"${label.slice(0, 20)}…" is too long (60 characters max).`)
    if (!FIELD_TYPES.includes(f.type as FieldType)) throw new Error(`"${label}" has an unknown type.`)
    const unit = String(f.unit ?? "").trim().slice(0, 20) || null

    // New fields never take a key that is (or was) in use, so a deleted
    // field's old product values can't reappear under a new field
    let key = f.key && existingKeys.has(f.key) ? f.key : ""
    if (!key) {
      const base = slugify(label, "_") || "field"
      key = base
      for (let n = 2; used.has(key) || existingKeys.has(key); n++) key = `${base}_${n}`
    }
    if (used.has(key)) throw new Error(`Two fields are called "${label}".`)
    used.add(key)
    fields.push({ key, label, type: f.type as FieldType, unit })
  }

  const next: CustomFields = { ...current, [division]: fields }
  const storeModule = container.resolve(Modules.STORE)
  const [store] = await storeModule.listStores({}, { select: ["id", "metadata"] })
  await storeModule.updateStores(store.id, {
    metadata: { ...(store.metadata ?? {}), [FIELDS_METADATA_KEY]: JSON.stringify(next) },
  })
  return next
}

/** Normalises a typed value for storage ("" = empty) */
function cleanValue(field: CustomField, value: unknown): string {
  const text = String(value ?? "").trim()
  if (!text) return ""
  if (field.type === "boolean") return text === "true" || text === "Yes" ? "true" : "false"
  if (field.type === "number") {
    const n = Number(text)
    if (!Number.isFinite(n)) throw new Error(`"${field.label}" must be a number.`)
    return String(n)
  }
  return text.slice(0, field.type === "textarea" ? 5000 : 500)
}

const displayValue = (field: CustomField, stored: string) =>
  field.type === "boolean" ? (stored === "true" ? "Yes" : "No") : stored

/* ------------------------------------------------------------------ */
/* Products                                                            */
/* ------------------------------------------------------------------ */

type ProductRow = {
  id: string
  handle: string
  title: string
  status: string
  thumbnail: string | null
  created_at: string | Date
  metadata: Record<string, unknown> | null
  images?: { url: string; rank?: number | null }[] | null
  categories?: { id: string; name: string; handle: string; mpath: string | null }[] | null
}

const PRODUCT_FIELDS = [
  "id",
  "handle",
  "title",
  "status",
  "thumbnail",
  "created_at",
  "metadata",
  "images.url",
  "images.rank",
  "categories.id",
  "categories.name",
  "categories.handle",
  "categories.mpath",
]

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

function productDivision(p: ProductRow, roots: DivisionRoots): Division | null {
  for (const c of p.categories ?? []) {
    const d = divisionOfCategory(c, roots)
    if (d) return d
  }
  return null
}

async function toDivisionProducts(
  container: MedusaContainer,
  rows: ProductRow[],
  roots: DivisionRoots,
  fields: CustomFields
): Promise<DivisionProduct[]> {
  const priceStock = await getPriceStockForProducts(
    container,
    rows.map((r) => r.id)
  )
  const out: DivisionProduct[] = []
  for (const p of rows) {
    const division = productDivision(p, roots)
    if (!division) continue
    const meta = p.metadata ?? {}
    const images = [...(p.images ?? [])].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)).map((i) => i.url)
    const category =
      (p.categories ?? []).find((c) => divisionOfCategory(c, roots) === division && c.id !== roots[division].id) ?? null
    const first = priceStock.get(p.id)?.[0]
    out.push({
      id: p.id,
      handle: p.handle,
      title: p.title,
      status: p.status,
      division,
      short_description: typeof meta.short_description === "string" && meta.short_description ? meta.short_description : null,
      thumbnail: p.thumbnail ?? images[0] ?? null,
      images: images.length ? images : p.thumbnail ? [p.thumbnail] : [],
      category: category ? { id: category.id, handle: category.handle, name: category.name } : null,
      price: first?.price ?? null,
      stock: first ? first.stock : null,
      variant_id: first?.id ?? null,
      created_at: new Date(p.created_at).toISOString(),
      specs: fields[division].flatMap((f) => {
        const stored = String(meta[SPEC_PREFIX + f.key] ?? "").trim()
        return stored ? [{ key: f.key, label: f.label, value: displayValue(f, stored), unit: f.unit }] : []
      }),
    })
  }
  return out
}

/** All products of a division, newest first. publishedOnly for the website. */
export async function listDivisionProducts(
  container: MedusaContainer,
  division: Division,
  options: { publishedOnly?: boolean } = {}
) {
  const [roots, all, fields] = await Promise.all([
    ensureDivisionRoots(container),
    loadAllCategories(container),
    getCustomFields(container),
  ])
  const categories = categoriesOf(all, roots, division)
  const categoryIds = [roots[division].id, ...categories.map((c) => c.id)]

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: PRODUCT_FIELDS,
    filters: {
      categories: { id: categoryIds },
      ...(options.publishedOnly ? { status: "published" } : {}),
    },
    pagination: { order: { created_at: "DESC" } },
  })
  const products = await toDivisionProducts(container, data as unknown as ProductRow[], roots, fields)
  return { root: roots[division], categories, fields: fields[division], products }
}

/** One product by handle (website product page) */
export async function getDivisionProductByHandle(container: MedusaContainer, handle: string) {
  const [roots, fields] = await Promise.all([ensureDivisionRoots(container), getCustomFields(container)])
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: PRODUCT_FIELDS,
    filters: { handle, status: "published" },
  })
  const [product] = await toDivisionProducts(container, data as unknown as ProductRow[], roots, fields)
  return product ? { product, fields: fields[product.division] } : null
}

export type NewDivisionProduct = {
  title: string
  category_id?: string | null
  price: number
  stock?: number | null
  short_description?: string | null
  status?: "published" | "draft"
  images?: string[]
  specs?: Record<string, unknown>
}

/** "Add product" on the Aqua / Solar page: one product with one price (INR) and optional stock */
export async function createDivisionProduct(container: MedusaContainer, division: Division, input: NewDivisionProduct) {
  const title = String(input.title ?? "").trim()
  if (!title) throw new Error("Enter a product name.")
  const price = Number(input.price)
  if (!Number.isFinite(price) || price < 0) throw new Error("Enter a valid price.")
  const stock = input.stock === null || input.stock === undefined || String(input.stock) === "" ? null : Number(input.stock)
  if (stock !== null && (!Number.isInteger(stock) || stock < 0)) throw new Error("Stock must be a whole number, or empty.")

  const [roots, all, fields] = await Promise.all([
    ensureDivisionRoots(container),
    loadAllCategories(container),
    getCustomFields(container),
  ])
  let categoryId = roots[division].id
  if (input.category_id) {
    const category = all.find((c) => c.id === input.category_id)
    if (!category || divisionOfCategory(category, roots) !== division) {
      throw new Error(`Pick one of the ${DIVISION_LABEL[division]} categories.`)
    }
    categoryId = category.id
  }

  const metadata: Record<string, unknown> = {}
  const shortDescription = String(input.short_description ?? "").trim()
  if (shortDescription) metadata.short_description = shortDescription.slice(0, 2000)
  for (const f of fields[division]) {
    const value = cleanValue(f, input.specs?.[f.key])
    if (value) metadata[SPEC_PREFIX + f.key] = value
  }

  const storeModule = container.resolve(Modules.STORE)
  const fulfillment = container.resolve(Modules.FULFILLMENT)
  const [store] = await storeModule.listStores({}, { select: ["id", "default_sales_channel_id"] })
  const profiles = await fulfillment.listShippingProfiles({}, { select: ["id", "type"] })
  const profile = profiles.find((p) => p.type === "default") ?? profiles[0]

  const images = (input.images ?? []).filter((u) => typeof u === "string" && /^https?:\/\//.test(u)).slice(0, 20)

  const { result } = await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          title,
          status: input.status === "draft" ? "draft" : "published",
          thumbnail: images[0],
          images: images.map((url) => ({ url })),
          category_ids: [categoryId],
          ...(profile ? { shipping_profile_id: profile.id } : {}),
          ...(store?.default_sales_channel_id ? { sales_channels: [{ id: store.default_sales_channel_id }] } : {}),
          options: [{ title: "Default option", values: ["Default option value"] }],
          variants: [
            {
              title: "Default variant",
              options: { "Default option": "Default option value" },
              manage_inventory: false,
              allow_backorder: false,
              prices: [{ currency_code: "inr", amount: price }],
            },
          ],
          metadata,
        },
      ],
    },
  })
  const product = result[0]
  const variantId = product.variants?.[0]?.id
  if (stock !== null && variantId) await setStock(container, [{ variant_id: variantId, quantity: stock }])
  return product
}

/* ------------------------------------------------------------------ */
/* Product page: division, short description and custom field values  */
/* ------------------------------------------------------------------ */

export async function getProductDetails(container: MedusaContainer, productId: string) {
  const [roots, fields] = await Promise.all([ensureDivisionRoots(container), getCustomFields(container)])
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product", fields: PRODUCT_FIELDS, filters: { id: productId } })
  const product = (data as unknown as ProductRow[])[0]
  if (!product) throw new Error("Product not found.")
  const division = productDivision(product, roots)
  const meta = product.metadata ?? {}
  const divisionFields = division ? fields[division] : []
  return {
    division,
    fields: divisionFields,
    short_description: typeof meta.short_description === "string" ? meta.short_description : "",
    values: Object.fromEntries(divisionFields.map((f) => [f.key, String(meta[SPEC_PREFIX + f.key] ?? "")])),
  }
}

export async function saveProductDetails(
  container: MedusaContainer,
  productId: string,
  input: { short_description?: string | null; values?: Record<string, unknown> }
) {
  const productModule = container.resolve(Modules.PRODUCT)
  const current = await productModule.retrieveProduct(productId, { select: ["id", "metadata"] })
  const details = await getProductDetails(container, productId)

  const metadata: Record<string, unknown> = { ...(current.metadata ?? {}) }
  if (input.short_description !== undefined) {
    metadata.short_description = String(input.short_description ?? "").trim().slice(0, 2000)
  }
  for (const f of details.fields) {
    if (!input.values || !(f.key in input.values)) continue
    metadata[SPEC_PREFIX + f.key] = cleanValue(f, input.values[f.key])
  }
  await updateProductsWorkflow(container).run({ input: { selector: { id: productId }, update: { metadata } } })
  return getProductDetails(container, productId)
}

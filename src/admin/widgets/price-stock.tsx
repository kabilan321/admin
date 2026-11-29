import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types"
import { Button, Container, Drawer, Heading, IconButton, Input, Label, Text, toast } from "@medusajs/ui"
import { Plus, Trash } from "@medusajs/icons"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { sdk } from "../lib/sdk"

/**
 * "Sizes, Price & Stock" box on the product page: the one place to add,
 * rename and remove sizes and set each size's price and stock.
 * (Medusa's own Options, Variants and Attributes boxes are hidden; see
 * admin-customizations.js.)
 *
 * Stock = pieces still available to buy. It goes down by itself when someone
 * orders; the website shows "Only 2 left", "Only 1 left", "Sold out".
 * Empty = not tracked (never sells out).
 *
 * Backend: src/api/admin/ecozynth/products/[id]/price-stock/route.ts
 */
type Row = { id: string; title: string; price: number | null; stock: number | null }
type Data = { has_sizes: boolean; variants: Row[] }
type FormRow = { key: string; id?: string; title: string; price: string; stock: string }

const sizeLabel = (title: string) => (/^default/i.test(title) ? "One size" : title)
const rupees = (n: number | null) =>
  n === null ? "-" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n)
const stockText = (n: number | null) => (n === null ? "Not tracked" : n === 0 ? "Sold out" : `${n} left`)
let newKey = 0

const PriceStockWidget = ({ data: product }: DetailWidgetProps<AdminProduct>) => {
  const queryClient = useQueryClient()
  const url = `/admin/ecozynth/products/${product.id}/price-stock`
  const queryKey = ["ecozynth-price-stock", product.id]
  const { data, isLoading } = useQuery({ queryKey, queryFn: () => sdk.client.fetch<Data>(url) })
  const rows = data?.variants ?? []
  const hasSizes = !!data?.has_sizes

  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<FormRow[]>([])

  const openEditor = (next: boolean) => {
    if (next) {
      setForm(
        rows.map((r) => ({
          key: r.id,
          id: r.id,
          title: r.title,
          price: r.price === null ? "" : String(r.price),
          stock: r.stock === null ? "" : String(r.stock),
        }))
      )
    }
    setOpen(next)
  }

  const update = (key: string, field: "title" | "price" | "stock", value: string) =>
    setForm((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)))
  const addSize = () =>
    setForm((prev) => [...prev, { key: `new-${++newKey}`, title: "", price: prev[0]?.price ?? "", stock: "" }])
  const removeSize = (key: string) => setForm((prev) => prev.filter((r) => r.key !== key))

  const save = async () => {
    const variants = []
    for (const r of form) {
      const name = hasSizes ? r.title.trim() : r.title
      if (!name) {
        toast.error("Give every size a name, e.g. XL")
        return
      }
      const price = Number(r.price)
      if (r.price.trim() === "" || !Number.isFinite(price) || price < 0) {
        toast.error(`Enter a price for ${sizeLabel(name)}`)
        return
      }
      const stock = r.stock.trim() === "" ? null : Number(r.stock)
      if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
        toast.error(`Stock for ${sizeLabel(name)} must be a whole number, or empty`)
        return
      }
      variants.push({ id: r.id, title: name, price, stock })
    }
    const names = variants.map((v) => v.title.toLowerCase())
    if (new Set(names).size !== names.length) {
      toast.error("Two sizes have the same name")
      return
    }
    const removed = rows.filter((r) => !form.some((f) => f.id === r.id)).map((r) => r.title)
    if (removed.length && !window.confirm(`Remove size ${removed.join(", ")} from this product?`)) return

    setSaving(true)
    try {
      const result = await sdk.client.fetch<Data>(url, { method: "POST", body: { variants } })
      queryClient.setQueryData(queryKey, result)
      await queryClient.invalidateQueries({ queryKey: ["products"] })
      toast.success("Sizes, price and stock saved")
      setOpen(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">{hasSizes ? "Sizes, Price & Stock" : "Price & Stock"}</Heading>
        <Button size="small" variant="secondary" onClick={() => openEditor(true)} disabled={isLoading || !rows.length}>
          Edit
        </Button>
      </div>

      <div className="text-ui-fg-subtle grid grid-cols-3 px-6 py-3">
        <Text size="small" weight="plus">Size</Text>
        <Text size="small" weight="plus">Price</Text>
        <Text size="small" weight="plus">In stock</Text>
      </div>
      {isLoading ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">Loading…</Text>
      ) : (
        rows.map((r) => (
          <div key={r.id} className="text-ui-fg-subtle grid grid-cols-3 px-6 py-3">
            <Text size="small">{sizeLabel(r.title)}</Text>
            <Text size="small">{rupees(r.price)}</Text>
            <Text size="small" className={r.stock === 0 ? "text-ui-fg-error" : undefined}>
              {stockText(r.stock)}
            </Text>
          </div>
        ))
      )}

      <Drawer open={open} onOpenChange={openEditor}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>{hasSizes ? "Edit sizes, price & stock" : "Edit price & stock"}</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-y-6 overflow-y-auto">
            <Text size="small" className="text-ui-fg-subtle">
              In stock = pieces customers can still buy. It goes down by itself when someone orders. Leave it
              empty if you don't want to track stock for that size.
            </Text>

            <div className="flex flex-col gap-y-3">
              <div className="grid grid-cols-[1fr_1fr_1fr_28px] gap-3">
                <Label size="small" weight="plus">Size</Label>
                <Label size="small" weight="plus">Price (INR)</Label>
                <Label size="small" weight="plus">In stock</Label>
                <span />
              </div>
              {form.map((r) => (
                <div key={r.key} className="grid grid-cols-[1fr_1fr_1fr_28px] items-center gap-3">
                  {hasSizes ? (
                    <Input
                      aria-label="Size"
                      placeholder="e.g. XL"
                      value={r.title}
                      onChange={(e) => update(r.key, "title", e.target.value)}
                    />
                  ) : (
                    <Text size="small">{sizeLabel(r.title)}</Text>
                  )}
                  <Input
                    aria-label={`Price for ${sizeLabel(r.title)}`}
                    type="number"
                    min={0}
                    step="any"
                    value={r.price}
                    onChange={(e) => update(r.key, "price", e.target.value)}
                  />
                  <Input
                    aria-label={`Stock for ${sizeLabel(r.title)}`}
                    type="number"
                    min={0}
                    step={1}
                    placeholder="Not tracked"
                    value={r.stock}
                    onChange={(e) => update(r.key, "stock", e.target.value)}
                  />
                  {hasSizes && form.length > 1 ? (
                    <IconButton
                      size="small"
                      variant="transparent"
                      aria-label={`Remove size ${r.title}`}
                      onClick={() => removeSize(r.key)}
                    >
                      <Trash />
                    </IconButton>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
              {hasSizes && (
                <div>
                  <Button size="small" variant="secondary" onClick={addSize}>
                    <Plus />
                    Add size
                  </Button>
                </div>
              )}
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Drawer.Close asChild>
              <Button size="small" variant="secondary" disabled={saving}>
                Cancel
              </Button>
            </Drawer.Close>
            <Button size="small" onClick={save} isLoading={saving}>
              Save
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details",
  id: "ecozynth:price-stock",
})

export default PriceStockWidget

import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types"
import { Badge, Button, Container, Drawer, Heading, Label, Text, Textarea, toast } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { FieldInput } from "../components/field-input"
import { sdk } from "../lib/sdk"
import { type CustomField, DIVISION_LABEL, type Division, errorMessage } from "../lib/divisions"

/**
 * "Product details" box on the product page: Aqua / Solar (from the product's
 * category), the short description and that division's custom fields.
 * Saved in the product's metadata, which the website reads.
 * Backend: src/api/admin/ecozynth/products/[id]/details.
 */
type Details = {
  division: Division | null
  fields: CustomField[]
  short_description: string
  values: Record<string, string>
}

const show = (f: CustomField, v: string) => {
  if (!v) return "-"
  if (f.type === "boolean") return v === "true" ? "Yes" : "No"
  return f.unit ? `${v} ${f.unit}` : v
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="text-ui-fg-subtle grid grid-cols-2 items-start px-6 py-4">
    <Text size="small" leading="compact" weight="plus">{label}</Text>
    <Text size="small" leading="compact" className="whitespace-pre-line break-words">{value || "-"}</Text>
  </div>
)

const ProductDetailsWidget = ({ data: product }: DetailWidgetProps<AdminProduct>) => {
  const queryClient = useQueryClient()
  // Under Medusa's product detail key, so it refreshes when the product (e.g. its category) changes
  const queryKey = ["products", "detail", product.id, "ecozynth-details"]
  const url = `/admin/ecozynth/products/${product.id}/details`
  const { data, isLoading } = useQuery({ queryKey, queryFn: () => sdk.client.fetch<Details>(url) })

  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [shortDescription, setShortDescription] = useState("")
  const [values, setValues] = useState<Record<string, string>>({})

  const openEditor = (next: boolean) => {
    if (next && data) {
      setShortDescription(data.short_description)
      setValues({ ...data.values })
    }
    setOpen(next)
  }

  const save = async () => {
    setSaving(true)
    try {
      const saved = await sdk.client.fetch<Details>(url, {
        method: "POST",
        body: { short_description: shortDescription, values },
      })
      queryClient.setQueryData(queryKey, saved)
      await queryClient.invalidateQueries({ queryKey: ["ecozynth-division-products"] })
      toast.success("Product details saved")
      setOpen(false)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const division = data?.division ?? null
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-3 px-6 py-4">
        <div className="flex items-center gap-2">
          <Heading level="h2">Product details</Heading>
          {data && (
            <Badge size="2xsmall" color={division === "aqua" ? "blue" : division === "solar" ? "orange" : "grey"}>
              {division ? DIVISION_LABEL[division] : "No division"}
            </Badge>
          )}
        </div>
        <Button size="small" variant="secondary" onClick={() => openEditor(true)} disabled={!data}>
          Edit
        </Button>
      </div>

      {isLoading || !data ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">Loading…</Text>
      ) : (
        <>
          <Row label="Short description" value={data.short_description} />
          {data.fields.map((f) => (
            <Row key={f.key} label={f.label} value={show(f, data.values[f.key] ?? "")} />
          ))}
          {!division && (
            <Text size="small" className="text-ui-fg-subtle px-6 py-4">
              Put this product in an Aqua or Solar category (Organize → Categories) to fill in its Aqua / Solar
              details and show it in that shop on the website.
            </Text>
          )}
        </>
      )}

      <Drawer open={open} onOpenChange={openEditor}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Edit product details</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-y-4 overflow-y-auto">
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="ez-short-description" size="small" weight="plus">Short description</Label>
              <Textarea
                id="ez-short-description"
                rows={4}
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
              />
            </div>
            {data?.fields.map((f) => (
              <FieldInput
                key={f.key}
                field={f}
                value={values[f.key] ?? ""}
                onChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))}
              />
            ))}
            {data && data.fields.length === 0 && division && (
              <Text size="small" className="text-ui-fg-subtle">
                No {DIVISION_LABEL[division]} custom fields yet: add them under Custom fields in the menu.
              </Text>
            )}
            {data && !division && (
              <Text size="small" className="text-ui-fg-subtle">
                The Aqua / Solar custom fields appear here once the product is in an Aqua or Solar category.
              </Text>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            <Drawer.Close asChild>
              <Button size="small" variant="secondary" disabled={saving}>Cancel</Button>
            </Drawer.Close>
            <Button size="small" onClick={save} isLoading={saving}>Save</Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details",
  id: "ecozynth:product-details",
})

export default ProductDetailsWidget

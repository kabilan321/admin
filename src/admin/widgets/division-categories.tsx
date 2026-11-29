import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Plus, Trash } from "@medusajs/icons"
import { Badge, Button, Container, Heading, IconButton, Input, Select, Text, toast } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { sdk } from "../lib/sdk"
import {
  DIVISION_LABEL,
  DIVISIONS,
  type Division,
  type DivisionInfo,
  divisionsQueryKey,
  errorMessage,
  fetchDivisions,
} from "../lib/divisions"

/**
 * Products → Categories: an "Aqua categories" and a "Solar categories" box
 * above Medusa's own list, to add and remove each division's categories.
 * They become the category filters on the website's Aqua / Solar shop.
 */
const TOP = "top"

const DivisionCategoriesWidget = () => {
  const { data, isLoading } = useQuery({ queryKey: divisionsQueryKey, queryFn: fetchDivisions })
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {DIVISIONS.map((d) => (
        <DivisionBox key={d} division={d} info={data?.[d]} loading={isLoading} />
      ))}
    </div>
  )
}

const DivisionBox = ({ division, info, loading }: { division: Division; info?: DivisionInfo; loading: boolean }) => {
  const label = DIVISION_LABEL[division]
  const queryClient = useQueryClient()
  const [name, setName] = useState("")
  const [parent, setParent] = useState(TOP)
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: divisionsQueryKey })
    await queryClient.invalidateQueries({ queryKey: ["ecozynth-division-products"] })
    // Medusa's own category list and pickers
    await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes("categor") })
  }

  const add = async () => {
    if (!name.trim()) return toast.error(`Enter a ${label} category name`)
    setBusy(true)
    try {
      await sdk.client.fetch(`/admin/ecozynth/divisions/${division}/categories`, {
        method: "POST",
        body: { name: name.trim(), parent_category_id: parent === TOP ? null : parent },
      })
      toast.success(`"${name.trim()}" added to ${label}`)
      setName("")
      await refresh()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: string, categoryName: string) => {
    if (!window.confirm(`Delete the ${label} category "${categoryName}"? Its products stay, but lose this category.`)) return
    setBusy(true)
    try {
      await sdk.admin.productCategory.delete(id)
      toast.success(`"${categoryName}" deleted`)
      await refresh()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const categories = info?.categories ?? []
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h2">{label} categories</Heading>
          <Text size="small" className="text-ui-fg-subtle">Filters on the website's {label} shop</Text>
        </div>
        <Badge size="2xsmall">{categories.length}</Badge>
      </div>

      <div className="max-h-72 overflow-y-auto">
        {loading ? (
          <Text size="small" className="text-ui-fg-subtle px-6 py-4">Loading…</Text>
        ) : categories.length ? (
          categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 px-6 py-2">
              <Text size="small" style={{ paddingLeft: c.depth * 16 }}>
                {c.depth > 0 && <span className="text-ui-fg-muted">↳ </span>}
                {c.name}
              </Text>
              <IconButton
                size="small"
                variant="transparent"
                aria-label={`Delete ${c.name}`}
                disabled={busy}
                onClick={() => remove(c.id, c.name)}
              >
                <Trash />
              </IconButton>
            </div>
          ))
        ) : (
          <Text size="small" className="text-ui-fg-subtle px-6 py-4">
            No {label} categories yet, e.g.{" "}
            {division === "aqua" ? "Water Softeners, Shower Filters, Cartridges" : "On-Grid Kits, Hybrid Kits, Inverters"}.
          </Text>
        )}
      </div>

      <div className="flex flex-col gap-2 px-6 py-4">
        <div className="flex gap-2">
          <Input
            size="small"
            placeholder={`New ${label} category`}
            aria-label={`New ${label} category name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <Button size="small" onClick={add} isLoading={busy} disabled={!info}>
            <Plus />
            Add
          </Button>
        </div>
        {categories.length > 0 && (
          <Select size="small" value={parent} onValueChange={setParent}>
            <Select.Trigger aria-label="Add under">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={TOP}>Directly under {label}</Select.Item>
              {categories.map((c) => (
                <Select.Item key={c.id} value={c.id}>
                  Inside {"— ".repeat(c.depth)}
                  {c.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        )}
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product_category.list.before",
})

export default DivisionCategoriesWidget

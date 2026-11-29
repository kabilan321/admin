import { ArrowDownMini, ArrowUpMini, PencilSquare, Plus, Trash } from "@medusajs/icons"
import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  IconButton,
  Input,
  Label,
  Select,
  Table,
  Tabs,
  Text,
  toast,
} from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useSearchParams } from "react-router-dom"
import { sdk } from "../../lib/sdk"
import {
  type CustomField,
  type CustomFields,
  DIVISION_LABEL,
  DIVISIONS,
  type Division,
  FIELD_TYPES,
  type FieldType,
  customFieldsQueryKey,
  divisionsQueryKey,
  errorMessage,
  fieldTypeLabel,
  isDivision,
} from "../../lib/divisions"

/**
 * Main menu → Custom fields: the extra product fields for Aqua and for Solar
 * (e.g. "Capacity (kW)"). They appear on every product of that division, in
 * the "Add product" form and on the website's product page.
 * Every change is saved straight away. Backend: src/lib/divisions.ts.
 */
type Draft = { key: string | null; label: string; type: FieldType; unit: string }
const emptyDraft: Draft = { key: null, label: "", type: "text", unit: "" }

const CustomFieldsPage = () => {
  const [params, setParams] = useSearchParams()
  const division: Division = isDivision(params.get("division")) ? (params.get("division") as Division) : "aqua"
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: customFieldsQueryKey,
    queryFn: () => sdk.client.fetch<CustomFields>("/admin/ecozynth/custom-fields"),
  })
  const [saving, setSaving] = useState(false)
  const [newField, setNewField] = useState<Draft>(emptyDraft)
  const [editing, setEditing] = useState<{ index: number; draft: Draft } | null>(null)

  const fields = data?.[division] ?? []
  const label = DIVISION_LABEL[division]

  const persist = async (next: (CustomField | Draft)[], success: string) => {
    setSaving(true)
    try {
      const saved = await sdk.client.fetch<CustomFields>("/admin/ecozynth/custom-fields", {
        method: "POST",
        body: {
          division,
          fields: next.map((f) => ({ key: f.key, label: f.label, type: f.type, unit: f.unit || null })),
        },
      })
      queryClient.setQueryData(customFieldsQueryKey, saved)
      await queryClient.invalidateQueries({ queryKey: divisionsQueryKey })
      await queryClient.invalidateQueries({ queryKey: ["ecozynth-division-products"] })
      await queryClient.invalidateQueries({ queryKey: ["products"] })
      toast.success(success)
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    } finally {
      setSaving(false)
    }
  }

  const add = async () => {
    if (!newField.label.trim()) return toast.error("Give the field a name, e.g. Capacity")
    if (await persist([...fields, { ...newField, key: null }], `"${newField.label.trim()}" added to ${label}`)) {
      setNewField(emptyDraft)
    }
  }
  const move = (index: number, by: -1 | 1) => {
    const next = [...fields]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    persist(next, "Order saved")
  }
  const remove = (index: number) => {
    const f = fields[index]
    if (!window.confirm(`Delete the ${label} field "${f.label}"? It disappears from every ${label} product and the website.`)) return
    persist(fields.filter((_, i) => i !== index), `"${f.label}" deleted`)
  }
  const saveEdit = async () => {
    if (!editing) return
    if (!editing.draft.label.trim()) return toast.error("Give the field a name")
    const next = fields.map((f, i) => (i === editing.index ? { ...editing.draft, key: f.key } : f))
    if (await persist(next, "Field saved")) setEditing(null)
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h1">Custom fields</Heading>
        <Text size="small" className="text-ui-fg-subtle mt-1">
          Extra product details for each division, like capacity or warranty. They appear on every product of that
          division and on the website's product page (empty ones are hidden).
        </Text>
      </div>

      <Tabs value={division} onValueChange={(v) => setParams({ division: v })}>
        <div className="px-6 pt-4">
          <Tabs.List>
            {DIVISIONS.map((d) => (
              <Tabs.Trigger key={d} value={d}>
                {DIVISION_LABEL[d]}
                {data && <Badge size="2xsmall" className="ml-2">{data[d].length}</Badge>}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </div>

        {DIVISIONS.map((d) => (
          <Tabs.Content key={d} value={d} className="pt-4">
            {isLoading ? (
              <Text size="small" className="text-ui-fg-subtle px-6 py-6">Loading…</Text>
            ) : (
              <>
                {fields.length ? (
                  <Table>
                    <Table.Header>
                      <Table.Row>
                        <Table.HeaderCell>Field</Table.HeaderCell>
                        <Table.HeaderCell>Type</Table.HeaderCell>
                        <Table.HeaderCell>Unit</Table.HeaderCell>
                        <Table.HeaderCell className="w-[1%] whitespace-nowrap text-right">Actions</Table.HeaderCell>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {fields.map((f, i) => (
                        <Table.Row key={f.key}>
                          <Table.Cell className="txt-compact-small-plus">{f.label}</Table.Cell>
                          <Table.Cell>{fieldTypeLabel(f.type)}</Table.Cell>
                          <Table.Cell>{f.unit || "-"}</Table.Cell>
                          <Table.Cell>
                            <div className="flex justify-end gap-1">
                              <IconButton size="small" variant="transparent" aria-label={`Move ${f.label} up`} disabled={saving || i === 0} onClick={() => move(i, -1)}>
                                <ArrowUpMini />
                              </IconButton>
                              <IconButton size="small" variant="transparent" aria-label={`Move ${f.label} down`} disabled={saving || i === fields.length - 1} onClick={() => move(i, 1)}>
                                <ArrowDownMini />
                              </IconButton>
                              <IconButton
                                size="small"
                                variant="transparent"
                                aria-label={`Edit ${f.label}`}
                                disabled={saving}
                                onClick={() => setEditing({ index: i, draft: { key: f.key, label: f.label, type: f.type, unit: f.unit ?? "" } })}
                              >
                                <PencilSquare />
                              </IconButton>
                              <IconButton size="small" variant="transparent" aria-label={`Delete ${f.label}`} disabled={saving} onClick={() => remove(i)}>
                                <Trash />
                              </IconButton>
                            </div>
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table>
                ) : (
                  <Text size="small" className="text-ui-fg-subtle px-6 pb-4">
                    No {label} fields yet. Add the first one below.
                  </Text>
                )}

                <div className="flex flex-col gap-y-3 px-6 py-5">
                  <Heading level="h3">Add a {label} field</Heading>
                  <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[2fr_1.3fr_1fr_auto]">
                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor={`new-label-${d}`} size="small" weight="plus">Field name</Label>
                      <Input
                        id={`new-label-${d}`}
                        placeholder={d === "solar" ? "e.g. Battery capacity" : "e.g. Flow rate"}
                        value={newField.label}
                        onChange={(e) => setNewField((p) => ({ ...p, label: e.target.value }))}
                        onKeyDown={(e) => e.key === "Enter" && add()}
                      />
                    </div>
                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor={`new-type-${d}`} size="small" weight="plus">Type</Label>
                      <TypeSelect id={`new-type-${d}`} value={newField.type} onChange={(type) => setNewField((p) => ({ ...p, type }))} />
                    </div>
                    <div className="flex flex-col gap-y-2">
                      <Label htmlFor={`new-unit-${d}`} size="small" weight="plus">Unit</Label>
                      <Input
                        id={`new-unit-${d}`}
                        placeholder={d === "solar" ? "e.g. kWh" : "e.g. L/hr"}
                        value={newField.unit}
                        onChange={(e) => setNewField((p) => ({ ...p, unit: e.target.value }))}
                        onKeyDown={(e) => e.key === "Enter" && add()}
                      />
                    </div>
                    <Button onClick={add} isLoading={saving}>
                      <Plus />
                      Add field
                    </Button>
                  </div>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {FIELD_TYPES.find((t) => t.value === newField.type)?.hint}. Unit is optional.
                  </Text>
                </div>
              </>
            )}
          </Tabs.Content>
        ))}
      </Tabs>

      <Drawer open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Edit {label} field</Drawer.Title>
          </Drawer.Header>
          {editing && (
            <Drawer.Body className="flex flex-col gap-y-4">
              <div className="flex flex-col gap-y-2">
                <Label htmlFor="edit-label" size="small" weight="plus">Field name</Label>
                <Input
                  id="edit-label"
                  value={editing.draft.label}
                  onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, label: e.target.value } })}
                />
              </div>
              <div className="flex flex-col gap-y-2">
                <Label htmlFor="edit-type" size="small" weight="plus">Type</Label>
                <TypeSelect
                  id="edit-type"
                  value={editing.draft.type}
                  onChange={(type) => setEditing({ ...editing, draft: { ...editing.draft, type } })}
                />
              </div>
              <div className="flex flex-col gap-y-2">
                <Label htmlFor="edit-unit" size="small" weight="plus">Unit</Label>
                <Input
                  id="edit-unit"
                  value={editing.draft.unit}
                  onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, unit: e.target.value } })}
                />
              </div>
              <Text size="xsmall" className="text-ui-fg-subtle">
                Renaming keeps the values already filled in on products.
              </Text>
            </Drawer.Body>
          )}
          <Drawer.Footer>
            <Drawer.Close asChild>
              <Button size="small" variant="secondary" disabled={saving}>Cancel</Button>
            </Drawer.Close>
            <Button size="small" onClick={saveEdit} isLoading={saving}>Save</Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

const TypeSelect = ({ id, value, onChange }: { id: string; value: FieldType; onChange: (type: FieldType) => void }) => (
  <Select value={value} onValueChange={(v) => onChange(v as FieldType)}>
    <Select.Trigger id={id}>
      <Select.Value />
    </Select.Trigger>
    <Select.Content>
      {FIELD_TYPES.map((t) => (
        <Select.Item key={t.value} value={t.value}>{t.label}</Select.Item>
      ))}
    </Select.Content>
  </Select>
)

export default CustomFieldsPage

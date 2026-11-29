import { Input, Label, Select, Textarea } from "@medusajs/ui"
import { type CustomField, fieldLabel } from "../lib/divisions"

/**
 * Input for one Aqua / Solar custom field. Values are strings: "" = empty,
 * Yes / No fields use "true" / "false".
 */
export const FieldInput = ({
  field,
  value,
  onChange,
  idPrefix = "ecozynth-field",
}: {
  field: CustomField
  value: string
  onChange: (value: string) => void
  idPrefix?: string
}) => {
  const id = `${idPrefix}-${field.key}`
  return (
    <div className="flex flex-col gap-y-2">
      <Label htmlFor={id} size="small" weight="plus">
        {fieldLabel(field)}
      </Label>
      {field.type === "boolean" ? (
        <Select value={value === "true" || value === "false" ? value : "unset"} onValueChange={(v) => onChange(v === "unset" ? "" : v)}>
          <Select.Trigger id={id}>
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="unset">Not set</Select.Item>
            <Select.Item value="true">Yes</Select.Item>
            <Select.Item value="false">No</Select.Item>
          </Select.Content>
        </Select>
      ) : field.type === "textarea" ? (
        <Textarea id={id} rows={3} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input
          id={id}
          type={field.type === "number" ? "number" : "text"}
          step={field.type === "number" ? "any" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  )
}

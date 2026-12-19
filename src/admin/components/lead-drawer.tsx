import { Badge, Button, Drawer, Input, Label, Select, Text, Textarea, toast } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { sdk } from "../lib/sdk"
import {
  DIVISION_LABEL,
  LEAD_STATUSES,
  type Lead,
  type LeadActivity,
  type LeadStatus,
  SOURCE_LABEL,
  STATUS_COLOR,
  STATUS_LABEL,
  TYPE_LABEL,
  errorMessage,
  formatDay,
  formatPhone,
  formatWhen,
  isOverdue,
  leadStatsKey,
  leadsKey,
  rupees,
  whatsappLink,
} from "../lib/leads"

const WEBSITE = "https://www.ecozynth.com"

const TEMP_BADGE = { hot: { color: "red", label: "🔥 Hot" }, warm: { color: "orange", label: "Warm" }, cold: { color: "grey", label: "Cold" } } as const
export const TemperatureBadge = ({ t }: { t: Lead["temperature"] }) => (
  <Badge color={TEMP_BADGE[t].color} size="2xsmall">
    {TEMP_BADGE[t].label}
  </Badge>
)

const ACTIVITY_TEXT: Record<string, (a: LeadActivity) => string> = {
  created: () => "Lead created",
  status_changed: (a) => `Status: ${STATUS_LABEL[a.from_status as LeadStatus] ?? a.from_status} → ${STATUS_LABEL[a.to_status as LeadStatus] ?? a.to_status}`,
  note: (a) => a.note ?? "",
  assigned: (a) => `Assigned: ${a.note ?? "-"}`,
  follow_up_set: (a) => (a.note && a.note !== "Cleared" ? `Follow-up set for ${formatDay(a.note)}` : "Follow-up cleared"),
  contacted_whatsapp: () => "Contacted on WhatsApp",
  contacted_call: () => "Called",
  merged_duplicate: (a) => a.note ?? "Same person sent the request again",
  updated: (a) => a.note ?? "Details updated",
}

type Detail = { lead: Lead; activities: LeadActivity[] }
type AdminUser = { id: string; first_name: string | null; last_name: string | null; email: string }
const userName = (u: AdminUser) => [u.first_name, u.last_name].filter(Boolean).join(" ") || u.email

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="space-y-2 border-t pt-4">
    <Text size="small" weight="plus" className="text-ui-fg-subtle uppercase tracking-wide">
      {title}
    </Text>
    {children}
  </div>
)

const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="flex justify-between gap-4 text-sm">
    <span className="text-ui-fg-subtle shrink-0">{label}</span>
    <span className="text-right break-words">{value || "-"}</span>
  </div>
)

const CONTACT_FIELDS = [
  ["name", "Name"],
  ["phone", "Mobile (10 digits)"],
  ["email", "Email"],
  ["city", "City"],
  ["state", "State"],
  ["pincode", "Pincode"],
  ["address", "Address"],
] as const
type ContactForm = Record<(typeof CONTACT_FIELDS)[number][0] | "message", string>
const toForm = (l: Lead): ContactForm => ({
  name: l.name ?? "",
  phone: l.phone ?? "",
  email: l.email ?? "",
  city: l.city ?? "",
  state: l.state ?? "",
  pincode: l.pincode ?? "",
  address: l.address ?? "",
  message: l.message ?? "",
})

/** Side panel with everything about one lead. */
export const LeadDrawer = ({ leadId, onClose }: { leadId: string | null; onClose: () => void }) => {
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [...leadsKey, "detail", leadId],
    queryFn: () => sdk.client.fetch<Detail>(`/admin/ecozynth/leads/${leadId}`),
    enabled: Boolean(leadId),
  })
  const { data: users } = useQuery({
    queryKey: ["ecozynth-admin-users"],
    queryFn: () => sdk.client.fetch<{ users: AdminUser[] }>("/admin/users", { query: { limit: 100 } }),
    staleTime: 5 * 60_000,
  })
  const [form, setForm] = useState<ContactForm | null>(null)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  const lead = data?.lead
  useEffect(() => {
    if (lead) setForm(toForm(lead))
  }, [lead])

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: leadsKey }),
      queryClient.invalidateQueries({ queryKey: leadStatsKey }),
    ])
  }

  const call = async (path: string, body: Record<string, unknown>, success?: string) => {
    setBusy(true)
    try {
      await sdk.client.fetch(`/admin/ecozynth/leads/${leadId}${path}`, { method: "POST", body })
      await refresh()
      if (success) toast.success(success)
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!lead || !window.confirm(`Delete lead ${lead.reference}? It will be hidden from the list.`)) return
    try {
      await sdk.client.fetch(`/admin/ecozynth/leads/${leadId}`, { method: "DELETE" })
      await refresh()
      toast.success("Lead deleted")
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const changed = lead && form ? (Object.keys(form) as (keyof ContactForm)[]).filter((k) => form[k].trim() !== ((lead[k] as string | null) ?? "")) : []

  return (
    <Drawer open={Boolean(leadId)} onOpenChange={(o) => !o && onClose()}>
      <Drawer.Content className="max-w-xl">
        <Drawer.Header>
          <Drawer.Title>{lead ? lead.name || "Lead" : "Lead"}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="space-y-4 overflow-y-auto">
          {isLoading ? <Text className="text-ui-fg-subtle">Loading…</Text> : null}
          {isError ? (
            <div className="space-y-2">
              <Text className="text-ui-fg-error">Could not load this lead.</Text>
              <Button size="small" variant="secondary" onClick={() => refetch()}>
                Try again
              </Button>
            </div>
          ) : null}
          {lead && form ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Text className="font-mono" weight="plus">
                  {lead.reference}
                </Text>
                <TemperatureBadge t={lead.temperature} />
                <Badge size="2xsmall">{TYPE_LABEL[lead.type]}</Badge>
                {lead.division ? <Badge size="2xsmall" color={lead.division === "solar" ? "orange" : "blue"}>{DIVISION_LABEL[lead.division]}</Badge> : null}
                {!lead.is_complete ? <Badge size="2xsmall" color="orange">Incomplete chat</Badge> : null}
                <Text size="small" className="text-ui-fg-subtle">
                  Score {lead.score} · {SOURCE_LABEL[lead.source]} · {formatWhen(lead.created_at)}
                  {lead.duplicate_count ? ` · sent ${lead.duplicate_count + 1}×` : ""}
                </Text>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label size="small">Status</Label>
                  <Select size="small" value={lead.status} onValueChange={(v) => call("", { status: v }, `Status: ${STATUS_LABEL[v as LeadStatus]}`)} disabled={busy}>
                    <Select.Trigger>
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      {LEAD_STATUSES.map((s) => (
                        <Select.Item key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
                <div>
                  <Label size="small">Assigned to</Label>
                  <Select size="small" value={lead.assigned_to ?? "none"} onValueChange={(v) => call("", { assigned_to: v === "none" ? null : v }, "Assignment saved")} disabled={busy}>
                    <Select.Trigger>
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value="none">Nobody</Select.Item>
                      {(users?.users ?? []).map((u) => (
                        <Select.Item key={u.id} value={u.id}>
                          {userName(u)}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
                <div>
                  <Label size="small">Next follow-up</Label>
                  <Input
                    size="small"
                    type="date"
                    className={isOverdue(lead) ? "text-ui-fg-error" : undefined}
                    value={lead.next_follow_up_at ? new Date(lead.next_follow_up_at).toISOString().slice(0, 10) : ""}
                    onChange={(e) => call("", { next_follow_up_at: e.target.value || null }, e.target.value ? "Follow-up date saved" : "Follow-up cleared")}
                    disabled={busy}
                  />
                </div>
                <div>
                  <Label size="small">Last contacted</Label>
                  <Text size="small" className="pt-2">{formatWhen(lead.last_contacted_at)}</Text>
                </div>
              </div>

              {lead.phone ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="small" asChild>
                    <a href={whatsappLink(lead)} target="_blank" rel="noopener noreferrer" onClick={() => call("/contacted", { via: "whatsapp" })}>
                      WhatsApp
                    </a>
                  </Button>
                  <Button size="small" variant="secondary" asChild>
                    <a href={`tel:+91${lead.phone}`} onClick={() => call("/contacted", { via: "call" })}>
                      Call {formatPhone(lead.phone)}
                    </a>
                  </Button>
                  <Button
                    size="small"
                    variant="transparent"
                    onClick={() => navigator.clipboard.writeText(lead.phone ?? "").then(() => toast.success("Phone copied"))}
                  >
                    Copy phone
                  </Button>
                </div>
              ) : null}

              <Section title="Contact details">
                <div className="grid grid-cols-2 gap-2">
                  {CONTACT_FIELDS.map(([k, label]) => (
                    <div key={k} className={k === "address" ? "col-span-2" : undefined}>
                      <Label size="xsmall">{label}</Label>
                      <Input size="small" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
                    </div>
                  ))}
                  <div className="col-span-2">
                    <Label size="xsmall">Message</Label>
                    <Textarea rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
                  </div>
                </div>
                <Button
                  size="small"
                  variant="secondary"
                  disabled={!changed.length || busy}
                  onClick={() => call("", Object.fromEntries(changed.map((k) => [k, form[k].trim() || null])), "Details saved")}
                >
                  Save details
                </Button>
              </Section>

              {lead.details && Object.keys(lead.details).length ? (
                <Section title="Answers">
                  {Object.entries(lead.details).map(([k, d]) => (
                    <Row key={k} label={d.label} value={d.value} />
                  ))}
                  {lead.monthly_bill ? <Row label="Monthly bill" value={rupees(lead.monthly_bill)} /> : null}
                  {lead.preferred_date ? <Row label="Preferred date" value={`${formatDay(lead.preferred_date)}${lead.preferred_slot ? `, ${lead.preferred_slot}` : ""}`} /> : null}
                </Section>
              ) : null}

              {lead.estimated_kw ? (
                <Section title="Solar estimate">
                  <Row label="System size" value={`${lead.estimated_kw} kW`} />
                  <Row label="Savings per year" value={rupees(lead.estimated_savings_year)} />
                </Section>
              ) : null}

              {lead.product_handle ? (
                <Section title="Product">
                  <a className="text-ui-fg-interactive text-sm hover:underline" href={`${WEBSITE}/product/${lead.product_handle}`} target="_blank" rel="noopener noreferrer">
                    {lead.product_title ?? lead.product_handle}
                  </a>
                </Section>
              ) : null}

              {lead.transcript?.length ? (
                <Section title="Chat transcript">
                  <div className="bg-ui-bg-subtle max-h-80 space-y-1.5 overflow-y-auto rounded-lg p-3">
                    {lead.transcript.map((m, i) => (
                      <div key={i} className={m.from === "user" ? "flex justify-end" : "flex"}>
                        <span className={`max-w-[85%] rounded-xl px-3 py-1.5 text-xs whitespace-pre-line ${m.from === "user" ? "bg-ui-button-inverted text-ui-fg-on-inverted" : "bg-ui-bg-base border"}`}>
                          {m.text}
                        </span>
                      </div>
                    ))}
                  </div>
                </Section>
              ) : null}

              <Section title="Where they came from">
                <Row label="Page" value={lead.source_page} />
                <Row label="Landing page" value={lead.landing_page} />
                <Row label="Referrer" value={lead.referrer} />
                <Row label="UTM" value={[lead.utm_source, lead.utm_medium, lead.utm_campaign, lead.utm_term, lead.utm_content].filter(Boolean).join(" / ")} />
                <Row label="Consent" value={lead.consent ? "Yes" : "No"} />
              </Section>

              <Section title="Activity">
                <div className="flex gap-2">
                  <Input size="small" placeholder="Add a note (e.g. called, will decide next week)" value={note} onChange={(e) => setNote(e.target.value)} />
                  <Button
                    size="small"
                    disabled={!note.trim() || busy}
                    onClick={async () => {
                      if (await call("/notes", { note }, "Note added")) setNote("")
                    }}
                  >
                    Add
                  </Button>
                </div>
                <ol className="space-y-2">
                  {data?.activities.map((a) => (
                    <li key={a.id} className="border-ui-border-base border-l-2 pl-3 text-sm">
                      <span>{(ACTIVITY_TEXT[a.kind] ?? (() => a.kind))(a)}</span>
                      <span className="text-ui-fg-muted block text-xs">{formatWhen(a.created_at)}</span>
                    </li>
                  ))}
                </ol>
              </Section>
            </>
          ) : null}
        </Drawer.Body>
        <Drawer.Footer>
          {lead ? (
            <Button size="small" variant="danger" onClick={remove}>
              Delete lead
            </Button>
          ) : null}
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              Close
            </Button>
          </Drawer.Close>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

export const StatusBadgeFor = ({ status }: { status: LeadStatus }) => (
  <Badge size="2xsmall" color={STATUS_COLOR[status]}>
    {STATUS_LABEL[status]}
  </Badge>
)


import { ArrowDownTray, Plus } from "@medusajs/icons"
import { Badge, Button, Checkbox, Container, Drawer, Heading, Input, Label, Select, Table, Tabs, Text, Textarea, toast } from "@medusajs/ui"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { LeadDrawer, StatusBadgeFor, TemperatureBadge } from "../../components/lead-drawer"
import { sdk } from "../../lib/sdk"
import {
  DIVISION_LABEL,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TYPES,
  type Lead,
  type LeadStats,
  type LeadType,
  SOURCE_LABEL,
  STATUS_LABEL,
  TYPE_LABEL,
  errorMessage,
  formatDay,
  formatPhone,
  formatWhen,
  isOverdue,
  leadStatsKey,
  leadsKey,
  isAuthError,
  leadQueryRetry,
} from "../../lib/leads"

/**
 * Main menu → Leads: every enquiry from website forms, the chat, WhatsApp and
 * manual entries. Filters live in the URL so a filtered view can be shared.
 * Backend: src/api/admin/ecozynth/leads/*, src/lib/leads.ts
 */

const PAGE_SIZE = 25
const FILTER_KEYS = ["status", "type", "division", "temperature", "source", "q", "from", "to"] as const

const StatCard = ({ label, value, tone }: { label: string; value: string | number; tone?: "red" | "green" }) => (
  <div className="bg-ui-bg-subtle rounded-lg px-4 py-3">
    <Text size="small" className="text-ui-fg-subtle">
      {label}
    </Text>
    <Text size="xlarge" weight="plus" className={tone === "red" ? "text-ui-fg-error" : tone === "green" ? "text-ui-tag-green-text" : undefined}>
      {value}
    </Text>
  </div>
)

const FilterSelect = ({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) => (
  <div className="min-w-[150px]">
    <Label size="xsmall" className="text-ui-fg-subtle">
      {label}
    </Label>
    <Select size="small" value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
      <Select.Trigger>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value="all">All</Select.Item>
        {options.map(([v, l]) => (
          <Select.Item key={v} value={v}>
            {l}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  </div>
)

type NewLead = { type: LeadType; division: string; name: string; phone: string; email: string; city: string; pincode: string; message: string; consent: boolean }
const emptyLead: NewLead = { type: "callback", division: "", name: "", phone: "", email: "", city: "", pincode: "", message: "", consent: true }

const AddLeadDrawer = ({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => void }) => {
  const [form, setForm] = useState<NewLead>(emptyLead)
  const [saving, setSaving] = useState(false)
  const set = (k: keyof NewLead, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }))
  const save = async () => {
    setSaving(true)
    try {
      const res = await sdk.client.fetch<{ lead: Lead; merged: boolean }>("/admin/ecozynth/leads", {
        method: "POST",
        body: {
          type: form.type,
          division: form.division || null,
          name: form.name || null,
          phone: form.phone || null,
          email: form.email || null,
          city: form.city || null,
          pincode: form.pincode || null,
          message: form.message || null,
          consent: form.consent,
        },
      })
      toast.success(res.merged ? `Added to existing lead ${res.lead.reference}` : `Lead ${res.lead.reference} created`)
      setForm(emptyLead)
      onOpenChange(false)
      onCreated(res.lead.id)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Add lead</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="space-y-3 overflow-y-auto">
          <Text size="small" className="text-ui-fg-subtle">
            For walk-ins and phone calls. Mobile number or email is needed.
          </Text>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label size="small">Type</Label>
              <Select size="small" value={form.type} onValueChange={(v) => set("type", v)}>
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  {LEAD_TYPES.map((t) => (
                    <Select.Item key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            <div>
              <Label size="small">Division</Label>
              <Select size="small" value={form.division || "none"} onValueChange={(v) => set("division", v === "none" ? "" : v)}>
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="none">Not set</Select.Item>
                  {(["aqua", "solar", "both"] as const).map((d) => (
                    <Select.Item key={d} value={d}>
                      {DIVISION_LABEL[d]}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            {(
              [
                ["name", "Name"],
                ["phone", "Mobile (10 digits)"],
                ["email", "Email"],
                ["city", "City"],
                ["pincode", "Pincode"],
              ] as const
            ).map(([k, l]) => (
              <div key={k}>
                <Label size="small">{l}</Label>
                <Input size="small" value={form[k]} onChange={(e) => set(k, e.target.value)} />
              </div>
            ))}
          </div>
          <div>
            <Label size="small">Notes / request</Label>
            <Textarea rows={3} value={form.message} onChange={(e) => set("message", e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="lead-consent" checked={form.consent} onCheckedChange={(c) => set("consent", c === true)} />
            <Label htmlFor="lead-consent" size="small">
              Customer agreed to be contacted
            </Label>
          </div>
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              Cancel
            </Button>
          </Drawer.Close>
          <Button size="small" onClick={save} isLoading={saving}>
            Save lead
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

const LeadsPage = () => {
  const [params, setParams] = useSearchParams()
  const queryClient = useQueryClient()
  const [openId, setOpenId] = useState<string | null>(params.get("lead"))
  const [adding, setAdding] = useState(false)
  const [search, setSearch] = useState(params.get("q") ?? "")

  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ""])) as Record<(typeof FILTER_KEYS)[number], string>
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0)

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete("page")
    setParams(next)
  }
  const setPage = (n: number) => {
    const next = new URLSearchParams(params)
    if (n > 0) next.set("page", String(n))
    else next.delete("page")
    setParams(next)
  }
  const query = Object.fromEntries(Object.entries(filters).filter(([, v]) => v))

  const stats = useQuery({
    queryKey: leadStatsKey,
    queryFn: () => sdk.client.fetch<LeadStats>("/admin/ecozynth/leads/stats"),
    refetchInterval: 60_000,
    ...leadQueryRetry,
  })
  const list = useQuery({
    queryKey: [...leadsKey, query, page],
    queryFn: () =>
      sdk.client.fetch<{ leads: Lead[]; count: number }>("/admin/ecozynth/leads", { query: { ...query, limit: PAGE_SIZE, offset: page * PAGE_SIZE } }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    ...leadQueryRetry,
  })

  const s = stats.data
  const count = list.data?.count ?? 0
  const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE))
  const exportUrl = `/admin/ecozynth/leads/export.csv?${new URLSearchParams(query).toString()}`
  const tabCount = (k: string) => (!s ? "" : k === "all" ? s.total : k === "incomplete" ? s.incomplete : s.by_status[k as keyof LeadStats["by_status"]] ?? 0)

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h1">Leads</Heading>
          <Text size="small" className="text-ui-fg-subtle mt-1">
            Enquiries from the website forms, the chat and WhatsApp. Click a lead to see everything and update it.
          </Text>
        </div>
        <div className="flex gap-2">
          <Button size="small" variant="secondary" asChild>
            <a href={exportUrl} download>
              <ArrowDownTray />
              Export CSV
            </a>
          </Button>
          <Button size="small" onClick={() => setAdding(true)}>
            <Plus />
            Add lead
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 px-6 py-4 md:grid-cols-5">
        {stats.isError && !s && !stats.isFetching ? (
          <Text size="small" className="text-ui-fg-error col-span-full">
            {isAuthError(stats.error) ? (
              <>
                Your login has expired. <Link className="underline" to="/login">Log in again</Link>
              </>
            ) : (
              <>
                Could not load the numbers. <button className="underline" onClick={() => stats.refetch()}>Try again</button>
              </>
            )}
          </Text>
        ) : (
          <>
            <StatCard label="New today" value={s?.new_today ?? "…"} />
            <StatCard label="🔥 Hot leads" value={s?.hot ?? "…"} />
            <StatCard label="Overdue follow-ups" value={s?.overdue_follow_ups ?? "…"} tone={s?.overdue_follow_ups ? "red" : undefined} />
            <StatCard label="This month" value={s?.this_month ?? "…"} />
            <StatCard label="Conversion (won)" value={s ? `${s.conversion_rate}%` : "…"} tone="green" />
          </>
        )}
      </div>

      <div className="space-y-3 px-6 py-4">
        <Tabs value={filters.status || "all"} onValueChange={(v) => setFilter("status", v === "all" ? "" : v)}>
          <Tabs.List className="flex-wrap">
            {(["all", ...LEAD_STATUSES, "incomplete"] as const).map((k) => (
              <Tabs.Trigger key={k} value={k}>
                {k === "all" ? "All" : k === "incomplete" ? "Incomplete chats" : STATUS_LABEL[k]}
                <span className="text-ui-fg-muted ml-1.5">{tabCount(k)}</span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs>
        <div className="flex flex-wrap items-end gap-3">
          <form
            className="min-w-[220px] flex-1"
            onSubmit={(e) => {
              e.preventDefault()
              setFilter("q", search.trim())
            }}
          >
            <Label size="xsmall" className="text-ui-fg-subtle">
              Search
            </Label>
            <Input size="small" type="search" placeholder="Name, phone, email or reference" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => search.trim() !== filters.q && setFilter("q", search.trim())} />
          </form>
          <FilterSelect label="Type" value={filters.type} onChange={(v) => setFilter("type", v)} options={LEAD_TYPES.map((t) => [t, TYPE_LABEL[t]])} />
          <FilterSelect label="Division" value={filters.division} onChange={(v) => setFilter("division", v)} options={Object.entries(DIVISION_LABEL)} />
          <FilterSelect label="Temperature" value={filters.temperature} onChange={(v) => setFilter("temperature", v)} options={[["hot", "Hot"], ["warm", "Warm"], ["cold", "Cold"]]} />
          <FilterSelect label="Source" value={filters.source} onChange={(v) => setFilter("source", v)} options={LEAD_SOURCES.map((x) => [x, SOURCE_LABEL[x]])} />
          <div>
            <Label size="xsmall" className="text-ui-fg-subtle">
              From
            </Label>
            <Input size="small" type="date" value={filters.from} onChange={(e) => setFilter("from", e.target.value)} />
          </div>
          <div>
            <Label size="xsmall" className="text-ui-fg-subtle">
              To
            </Label>
            <Input size="small" type="date" value={filters.to} onChange={(e) => setFilter("to", e.target.value)} />
          </div>
          {Object.keys(query).length ? (
            <Button
              size="small"
              variant="transparent"
              onClick={() => {
                setSearch("")
                setParams(new URLSearchParams())
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto">
        {list.isError && !list.data && !list.isFetching ? (
          <div className="space-y-2 px-6 py-8 text-center">
            {isAuthError(list.error) ? (
              <>
                <Text className="text-ui-fg-error">Your login has expired.</Text>
                <Button size="small" variant="secondary" asChild>
                  <Link to="/login">Log in again</Link>
                </Button>
              </>
            ) : (
              <>
                <Text className="text-ui-fg-error">Could not load the leads.</Text>
                <Button size="small" variant="secondary" onClick={() => list.refetch()}>
                  Try again
                </Button>
              </>
            )}
          </div>
        ) : list.isLoading ? (
          <Text className="text-ui-fg-subtle px-6 py-8 text-center">Loading leads…</Text>
        ) : !list.data?.leads.length ? (
          <div className="px-6 py-10 text-center">
            <Text weight="plus">No leads here yet</Text>
            <Text size="small" className="text-ui-fg-subtle">
              {Object.keys(query).length ? "Try clearing the filters." : "New enquiries from the website and chat will appear here within seconds."}
            </Text>
          </div>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                {["Reference", "Name", "Phone", "Type", "Division", "Temp.", "Status", "Source", "City", "Created", "Follow-up"].map((h) => (
                  <Table.HeaderCell key={h}>{h}</Table.HeaderCell>
                ))}
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {list.data.leads.map((l) => (
                <Table.Row key={l.id} className="cursor-pointer" onClick={() => setOpenId(l.id)}>
                  <Table.Cell className="font-mono text-xs">{l.reference}</Table.Cell>
                  <Table.Cell>
                    {l.name || "-"}
                    {!l.is_complete ? (
                      <Badge size="2xsmall" color="orange" className="ml-1.5">
                        Incomplete
                      </Badge>
                    ) : null}
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">{formatPhone(l.phone)}</Table.Cell>
                  <Table.Cell>{TYPE_LABEL[l.type]}</Table.Cell>
                  <Table.Cell>
                    {l.division ? (
                      <Badge size="2xsmall" color={l.division === "solar" ? "orange" : l.division === "aqua" ? "blue" : "purple"}>
                        {DIVISION_LABEL[l.division]}
                      </Badge>
                    ) : (
                      "-"
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <TemperatureBadge t={l.temperature} />
                  </Table.Cell>
                  <Table.Cell>
                    <StatusBadgeFor status={l.status} />
                  </Table.Cell>
                  <Table.Cell>{SOURCE_LABEL[l.source]}</Table.Cell>
                  <Table.Cell>{l.city || l.pincode || "-"}</Table.Cell>
                  <Table.Cell className="whitespace-nowrap">{formatWhen(l.created_at)}</Table.Cell>
                  <Table.Cell className={`whitespace-nowrap ${isOverdue(l) ? "text-ui-fg-error font-medium" : ""}`}>{l.next_follow_up_at ? formatDay(l.next_follow_up_at) : "-"}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
        {count > PAGE_SIZE ? (
          <Table.Pagination
            count={count}
            pageSize={PAGE_SIZE}
            pageIndex={page}
            pageCount={pageCount}
            canPreviousPage={page > 0}
            canNextPage={page + 1 < pageCount}
            previousPage={() => setPage(page - 1)}
            nextPage={() => setPage(page + 1)}
          />
        ) : null}
      </div>

      <LeadDrawer leadId={openId} onClose={() => setOpenId(null)} />
      <AddLeadDrawer
        open={adding}
        onOpenChange={setAdding}
        onCreated={(id) => {
          queryClient.invalidateQueries({ queryKey: leadsKey })
          queryClient.invalidateQueries({ queryKey: leadStatsKey })
          setOpenId(id)
        }}
      />
    </Container>
  )
}

export default LeadsPage

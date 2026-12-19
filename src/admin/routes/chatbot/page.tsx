import { ArrowDownMini, ArrowUpMini, Plus, Trash } from "@medusajs/icons"
import { Button, Checkbox, Container, Heading, IconButton, Input, Label, Select, Switch, Text, Textarea, toast } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { sdk } from "../../lib/sdk"
import { errorMessage, rupees } from "../../lib/leads"

/**
 * Main menu → Chatbot: settings of the website chat (and the WhatsApp bot).
 * Stored in the store's metadata ("ecozynth_chatbot_settings").
 * Backend: src/lib/chatbot-settings.ts, src/api/admin/ecozynth/chatbot-settings
 */

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const
const DAY_LABEL = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" }
type Day = { open: string; close: string; closed: boolean }
type Faq = { id: string; question: string; answer: string; keywords: string[]; division: "aqua" | "solar" | "both" }
type AquaRule = { problem: string; where: string; category_handles: string[] }
type Solar = Record<string, number>
type Settings = {
  enabled: boolean
  bot_name: string
  welcome: string
  avatar_url: string | null
  whatsapp_number: string
  call_number: string
  timezone: "Asia/Kolkata"
  office_hours: Record<(typeof WEEKDAYS)[number], Day>
  proactive: { enabled: boolean; delay_seconds: number; pages: string[] }
  faqs: Faq[]
  solar: Solar
  notify_emails: string[]
  aqua_map: AquaRule[]
}
type Estimate = { system_kw: number; panel_count: number; system_cost: number; subsidy: number; net_cost: number; monthly_savings: number; payback_years: number; lifetime_savings: number }

const SOLAR_FIELDS: [string, string][] = [
  ["units_per_kw_month", "Units per kW per month"],
  ["tariff_per_unit", "Tariff per unit (₹)"],
  ["tariff_escalation_pct", "Tariff increase per year (%)"],
  ["cost_per_watt_home", "Cost per watt, home (₹)"],
  ["cost_per_watt_business", "Cost per watt, business (₹)"],
  ["panel_wp", "Panel size (Wp)"],
  ["roof_sqft_per_kw", "Roof area per kW (sq ft)"],
  ["min_kw", "Smallest system (kW)"],
  ["max_kw_home", "Largest home system (kW)"],
  ["max_kw_business", "Largest business system (kW)"],
  ["lifetime_years", "Lifetime (years)"],
  ["subsidy_per_kw_first_two", "Subsidy per kW, first 2 kW (₹)"],
  ["subsidy_third_kw", "Subsidy for the 3rd kW (₹)"],
  ["subsidy_cap", "Subsidy cap (₹)"],
]
const PROBLEMS: [string, string][] = [
  ["any", "Any problem"],
  ["scaling", "White spots / scaling"],
  ["hair_skin", "Hair fall / dry skin"],
  ["salty", "Salty taste"],
  ["iron", "Yellow / iron stains"],
  ["smell", "Bad smell"],
  ["not_sure", "Not sure"],
]
const WHERE: [string, string][] = [
  ["any", "Anywhere"],
  ["whole_house", "Whole house"],
  ["shower", "Bathroom shower"],
  ["kitchen", "Kitchen tap"],
  ["appliances", "Appliances"],
]

const key = ["ecozynth-chatbot-settings"]
/** While typing, lists keep empty/untrimmed parts (so commas and new lines can be typed); clean() tidies them before saving. */
const parts = (s: string, sep: string) => s.split(sep)
const tidy = (list: string[], lower = false) => list.map((x) => (lower ? x.trim().toLowerCase() : x.trim())).filter(Boolean)
const clean = (d: Settings): Settings => ({
  ...d,
  bot_name: d.bot_name.trim(),
  welcome: d.welcome.trim(),
  proactive: { ...d.proactive, pages: tidy(d.proactive.pages) },
  notify_emails: tidy(d.notify_emails, true),
  faqs: d.faqs.map((f) => ({ ...f, question: f.question.trim(), answer: f.answer.trim(), keywords: tidy(f.keywords, true) })),
  aqua_map: d.aqua_map.map((r) => ({ ...r, category_handles: tidy(r.category_handles, true) })),
})
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || `faq_${Date.now()}`

const Card = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <div className="space-y-3 px-6 py-5">
    <div>
      <Heading level="h2">{title}</Heading>
      {hint ? (
        <Text size="small" className="text-ui-fg-subtle">
          {hint}
        </Text>
      ) : null}
    </div>
    {children}
  </div>
)

const MiniSelect = ({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) => (
  <Select size="small" value={value} onValueChange={onChange}>
    <Select.Trigger>
      <Select.Value />
    </Select.Trigger>
    <Select.Content>
      {options.map(([v, l]) => (
        <Select.Item key={v} value={v}>
          {l}
        </Select.Item>
      ))}
    </Select.Content>
  </Select>
)

/** Bot picture: upload to file storage (Cloudflare R2), like product images. Saved with "Save". */
const AvatarPicker = ({ url, onChange }: { url: string | null; onChange: (url: string | null) => void }) => {
  const [busy, setBusy] = useState(false)
  const upload = async (file: File | undefined) => {
    if (!file) return
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return toast.error("Use a PNG, JPG or WebP image")
    if (file.size > 1024 * 1024) return toast.error("The picture must be 1 MB or smaller")
    setBusy(true)
    try {
      const { files } = await sdk.admin.upload.create({ files: [file] })
      onChange(files[0]?.url ?? null)
      toast.success("Picture uploaded. Click Save to use it.")
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex items-center gap-4">
      {url ? (
        <img alt="Bot picture" className="size-14 rounded-full border object-cover" src={url} />
      ) : (
        <div className="flex size-14 items-center justify-center rounded-full border bg-ui-bg-subtle text-xs text-ui-fg-muted">None</div>
      )}
      <div className="space-y-1">
        <Label size="small">Bot picture (square, PNG/JPG/WebP, up to 1 MB)</Label>
        <div className="flex gap-2">
          <Button size="small" variant="secondary" isLoading={busy} asChild>
            <label className="cursor-pointer">
              {url ? "Change picture" : "Upload picture"}
              <input accept="image/png,image/jpeg,image/webp" className="sr-only" type="file" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = "" }} />
            </label>
          </Button>
          {url ? (
            <Button size="small" variant="transparent" onClick={() => onChange(null)}>
              Remove
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** Sends a sample lead email so the team can check SendGrid. */
const TestEmail = () => {
  const [to, setTo] = useState("")
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      const { sent_to } = await sdk.client.fetch<{ sent_to: string[] }>("/admin/ecozynth/chatbot-settings/test-email", {
        method: "POST",
        body: to.trim() ? { to: to.trim() } : {},
      })
      toast.success(`Test email sent to ${sent_to.join(", ")}. Check the inbox (and spam).`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-64 flex-1">
        <Label size="small">Send a test email to (empty = the saved list above)</Label>
        <Input size="small" type="email" placeholder="you@example.com" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <Button size="small" variant="secondary" isLoading={busy} onClick={send}>
        Send test email
      </Button>
    </div>
  )
}

const ChatbotPage = () => {
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: key,
    queryFn: () => sdk.client.fetch<{ settings: Settings; defaults: Settings }>("/admin/ecozynth/chatbot-settings"),
  })
  const [draft, setDraft] = useState<Settings | null>(null)
  const [saving, setSaving] = useState(false)
  const [newFaq, setNewFaq] = useState({ question: "", answer: "", keywords: "", division: "both" as Faq["division"] })
  const [editFaq, setEditFaq] = useState<number | null>(null)
  const [sampleBill, setSampleBill] = useState("3000")
  const [preview, setPreview] = useState<Estimate | null>(null)

  useEffect(() => {
    if (data?.settings) setDraft(data.settings)
  }, [data])

  // Estimate preview with the values on screen (not yet saved).
  useEffect(() => {
    if (!draft) return
    const bill = Number(sampleBill)
    if (!Number.isFinite(bill) || bill < 100) return setPreview(null)
    const t = setTimeout(() => {
      sdk.client
        .fetch<{ estimate: Estimate }>("/admin/ecozynth/chatbot-settings/preview", { method: "POST", body: { bill, property: "home", solar: draft.solar } })
        .then((r) => setPreview(r.estimate))
        .catch(() => setPreview(null))
    }, 400)
    return () => clearTimeout(t)
  }, [draft?.solar, sampleBill])

  if (isLoading) return <Container><Text className="text-ui-fg-subtle">Loading chatbot settings…</Text></Container>
  if (isError || !draft)
    return (
      <Container className="space-y-2">
        <Text className="text-ui-fg-error">Could not load the chatbot settings.</Text>
        <Button size="small" variant="secondary" onClick={() => refetch()}>
          Try again
        </Button>
      </Container>
    )

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v })
  const dirty = JSON.stringify(clean(draft)) !== JSON.stringify(data?.settings)

  const save = async () => {
    setSaving(true)
    try {
      const res = await sdk.client.fetch<{ settings: Settings }>("/admin/ecozynth/chatbot-settings", { method: "POST", body: clean(draft) })
      queryClient.setQueryData(key, { settings: res.settings, defaults: data?.defaults })
      toast.success("Chatbot settings saved. The website updates within a minute.")
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const moveFaq = (i: number, by: -1 | 1) => {
    const next = [...draft.faqs]
    const [x] = next.splice(i, 1)
    next.splice(i + by, 0, x)
    set("faqs", next)
  }

  const SaveBar = (
    <div className="flex items-center gap-3">
      {dirty ? (
        <Text size="small" className="text-ui-fg-subtle">
          Unsaved changes
        </Text>
      ) : null}
      <Button size="small" variant="secondary" disabled={!dirty || saving} onClick={() => setDraft(data?.settings ?? draft)}>
        Undo changes
      </Button>
      <Button size="small" disabled={!dirty} isLoading={saving} onClick={save}>
        Save
      </Button>
    </div>
  )

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h1">Chatbot</Heading>
          <Text size="small" className="text-ui-fg-subtle mt-1">
            The chat assistant on the website. Changes show on the website within a minute after saving.
          </Text>
        </div>
        {SaveBar}
      </div>

      <Card title="General">
        <div className="flex items-center gap-3">
          <Switch id="chat-enabled" checked={draft.enabled} onCheckedChange={(v) => set("enabled", v)} />
          <Label htmlFor="chat-enabled">{draft.enabled ? "Chat is ON" : "Chat is OFF (the website shows only the WhatsApp button)"}</Label>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <Label size="small">Bot name</Label>
            <Input size="small" value={draft.bot_name} onChange={(e) => set("bot_name", e.target.value)} />
          </div>
          <div>
            <Label size="small">WhatsApp number (with 91)</Label>
            <Input size="small" value={draft.whatsapp_number} onChange={(e) => set("whatsapp_number", e.target.value.replace(/\D/g, ""))} />
          </div>
          <div>
            <Label size="small">Call number</Label>
            <Input size="small" value={draft.call_number} onChange={(e) => set("call_number", e.target.value)} />
          </div>
        </div>
        <div>
          <Label size="small">Welcome message (main menu)</Label>
          <Textarea rows={3} value={draft.welcome} onChange={(e) => set("welcome", e.target.value)} />
        </div>
        <AvatarPicker url={draft.avatar_url} onChange={(url) => set("avatar_url", url)} />
      </Card>

      <Card title="Office hours" hint="India time. Outside these hours the chat offers a call-back instead of a live chat.">
        <div className="space-y-2">
          {WEEKDAYS.map((d) => {
            const day = draft.office_hours[d]
            const setDay = (v: Partial<Day>) => set("office_hours", { ...draft.office_hours, [d]: { ...day, ...v } })
            return (
              <div key={d} className="flex flex-wrap items-center gap-3">
                <Text size="small" className="w-24">
                  {DAY_LABEL[d]}
                </Text>
                <div className="flex items-center gap-1.5">
                  <Checkbox id={`closed-${d}`} checked={day.closed} onCheckedChange={(c) => setDay({ closed: c === true })} />
                  <Label size="small" htmlFor={`closed-${d}`}>
                    Closed
                  </Label>
                </div>
                <Input size="small" type="time" className="w-32" disabled={day.closed} value={day.open} onChange={(e) => setDay({ open: e.target.value })} />
                <Text size="small">to</Text>
                <Input size="small" type="time" className="w-32" disabled={day.closed} value={day.close} onChange={(e) => setDay({ close: e.target.value })} />
              </div>
            )
          })}
        </div>
      </Card>

      <Card title="Pop-up message" hint="A small bubble above the chat button, shown once per visit after a delay.">
        <div className="flex items-center gap-3">
          <Switch id="nudge" checked={draft.proactive.enabled} onCheckedChange={(v) => set("proactive", { ...draft.proactive, enabled: v })} />
          <Label htmlFor="nudge">{draft.proactive.enabled ? "On" : "Off"}</Label>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <Label size="small">Show after (seconds)</Label>
            <Input size="small" type="number" min={5} max={600} value={draft.proactive.delay_seconds} onChange={(e) => set("proactive", { ...draft.proactive, delay_seconds: Number(e.target.value) })} />
          </div>
          <div className="md:col-span-2">
            <Label size="small">Pages (one per line; /product/* = all product pages)</Label>
            <Textarea rows={4} value={draft.proactive.pages.join("\n")} onChange={(e) => set("proactive", { ...draft.proactive, pages: parts(e.target.value, "\n") })} />
          </div>
        </div>
      </Card>

      <Card title="Quick questions (FAQ)" hint="Shown in the chat under “Quick questions”. Keywords help match typed questions.">
        <div className="space-y-2">
          {draft.faqs.map((f, i) => (
            <div key={f.id} className="rounded-lg border p-3">
              {editFaq === i ? (
                <div className="space-y-2">
                  <Input size="small" value={f.question} onChange={(e) => set("faqs", draft.faqs.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
                  <Textarea rows={3} value={f.answer} onChange={(e) => set("faqs", draft.faqs.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
                  <div className="grid gap-2 md:grid-cols-2">
                    <Input size="small" placeholder="Keywords, comma separated" value={f.keywords.join(",")} onChange={(e) => set("faqs", draft.faqs.map((x, j) => (j === i ? { ...x, keywords: parts(e.target.value, ",") } : x)))} />
                    <MiniSelect value={f.division} onChange={(v) => set("faqs", draft.faqs.map((x, j) => (j === i ? { ...x, division: v as Faq["division"] } : x)))} options={[["both", "Aqua + Solar"], ["solar", "Solar"], ["aqua", "Aqua"]]} />
                  </div>
                  <Button size="small" variant="secondary" onClick={() => setEditFaq(null)}>
                    Done
                  </Button>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Text size="small" weight="plus">
                      {f.question}
                    </Text>
                    <Text size="small" className="text-ui-fg-subtle line-clamp-2">
                      {f.answer}
                    </Text>
                  </div>
                  <IconButton size="small" variant="transparent" disabled={i === 0} onClick={() => moveFaq(i, -1)} aria-label="Move up">
                    <ArrowUpMini />
                  </IconButton>
                  <IconButton size="small" variant="transparent" disabled={i === draft.faqs.length - 1} onClick={() => moveFaq(i, 1)} aria-label="Move down">
                    <ArrowDownMini />
                  </IconButton>
                  <Button size="small" variant="transparent" onClick={() => setEditFaq(i)}>
                    Edit
                  </Button>
                  <IconButton
                    size="small"
                    variant="transparent"
                    aria-label="Delete"
                    onClick={() => window.confirm(`Delete "${f.question}"?`) && set("faqs", draft.faqs.filter((_, j) => j !== i))}
                  >
                    <Trash />
                  </IconButton>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="bg-ui-bg-subtle space-y-2 rounded-lg p-3">
          <Text size="small" weight="plus">
            Add a question
          </Text>
          <Input size="small" placeholder="Question, e.g. Do you install in Mysuru?" value={newFaq.question} onChange={(e) => setNewFaq({ ...newFaq, question: e.target.value })} />
          <Textarea rows={2} placeholder="Answer" value={newFaq.answer} onChange={(e) => setNewFaq({ ...newFaq, answer: e.target.value })} />
          <div className="grid gap-2 md:grid-cols-2">
            <Input size="small" placeholder="Keywords, comma separated" value={newFaq.keywords} onChange={(e) => setNewFaq({ ...newFaq, keywords: e.target.value })} />
            <MiniSelect value={newFaq.division} onChange={(v) => setNewFaq({ ...newFaq, division: v as Faq["division"] })} options={[["both", "Aqua + Solar"], ["solar", "Solar"], ["aqua", "Aqua"]]} />
          </div>
          <Button
            size="small"
            variant="secondary"
            disabled={newFaq.question.trim().length < 3 || newFaq.answer.trim().length < 3}
            onClick={() => {
              const id = slug(newFaq.question)
              set("faqs", [...draft.faqs, { id: draft.faqs.some((f) => f.id === id) ? `${id}_${draft.faqs.length}` : id, question: newFaq.question.trim(), answer: newFaq.answer.trim(), keywords: tidy(parts(newFaq.keywords, ","), true), division: newFaq.division }])
              setNewFaq({ question: "", answer: "", keywords: "", division: "both" })
            }}
          >
            <Plus />
            Add question
          </Button>
        </div>
      </Card>

      <Card title="Solar calculator" hint="Used for the estimate in the chat. Check the preview before saving.">
        <div className="grid gap-3 md:grid-cols-3">
          {SOLAR_FIELDS.map(([k, label]) => (
            <div key={k}>
              <Label size="small">{label}</Label>
              <Input size="small" type="number" min={0} value={draft.solar[k]} onChange={(e) => set("solar", { ...draft.solar, [k]: Number(e.target.value) })} />
            </div>
          ))}
        </div>
        <div className="bg-ui-bg-subtle rounded-lg p-3">
          <div className="flex items-end gap-3">
            <div>
              <Label size="small">Estimate preview: monthly bill (₹)</Label>
              <Input size="small" type="number" className="w-40" value={sampleBill} onChange={(e) => setSampleBill(e.target.value)} />
            </div>
          </div>
          {preview ? (
            <Text size="small" className="mt-2">
              {preview.system_kw} kW · {preview.panel_count} panels · cost {rupees(preview.system_cost)} − subsidy {rupees(preview.subsidy)} = <strong>{rupees(preview.net_cost)}</strong> · saves {rupees(preview.monthly_savings)}/month · payback {preview.payback_years} years · lifetime {rupees(preview.lifetime_savings)}
            </Text>
          ) : (
            <Text size="small" className="text-ui-fg-subtle mt-2">
              Enter a bill of ₹100 or more to see the estimate.
            </Text>
          )}
        </div>
      </Card>

      <Card title="Water product suggestions" hint="Which product categories the chat suggests for a water problem. The first matching rows win; if nothing matches, it suggests products by name.">
        <div className="space-y-2">
          {draft.aqua_map.map((r, i) => (
            <div key={i} className="grid items-center gap-2 md:grid-cols-[1fr_1fr_2fr_auto]">
              <MiniSelect value={r.problem} onChange={(v) => set("aqua_map", draft.aqua_map.map((x, j) => (j === i ? { ...x, problem: v } : x)))} options={PROBLEMS} />
              <MiniSelect value={r.where} onChange={(v) => set("aqua_map", draft.aqua_map.map((x, j) => (j === i ? { ...x, where: v } : x)))} options={WHERE} />
              <Input size="small" placeholder="Category handles, comma separated" value={r.category_handles.join(",")} onChange={(e) => set("aqua_map", draft.aqua_map.map((x, j) => (j === i ? { ...x, category_handles: parts(e.target.value, ",") } : x)))} />
              <IconButton size="small" variant="transparent" aria-label="Delete row" onClick={() => set("aqua_map", draft.aqua_map.filter((_, j) => j !== i))}>
                <Trash />
              </IconButton>
            </div>
          ))}
        </div>
        <Button size="small" variant="secondary" onClick={() => set("aqua_map", [...draft.aqua_map, { problem: "any", where: "any", category_handles: [] }])}>
          <Plus />
          Add row
        </Button>
      </Card>

      <Card title="New lead emails" hint="Who gets an email for each new lead (one per line). Emails are sent only when SendGrid is set up on the server.">
        <Textarea rows={3} value={draft.notify_emails.join("\n")} onChange={(e) => set("notify_emails", parts(e.target.value, "\n"))} />
        <TestEmail />
      </Card>

      <div className="flex justify-end px-6 py-4">{SaveBar}</div>
    </Container>
  )
}

export default ChatbotPage

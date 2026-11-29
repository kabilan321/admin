import { Badge, Button, Container, Drawer, Heading, Text, toast } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { sdk } from "../../lib/sdk"

/**
 * Products → Customization requests: everything sent from the website's
 * "Customize Your Own Saree" form, newest first. Open a request to see all
 * details and accept (✓) or cancel it.
 *
 * Backend: src/api/admin/customization-requests, data in src/modules/customization.
 */
type Status = "pending" | "accepted" | "cancelled"
type CustomizationRequest = {
  id: string
  status: Status
  garment: "shirt" | "kurta"
  material: string
  material_other: string | null
  collar: string
  sleeve: string | null
  lining: string | null
  size: string
  measurements: Record<string, number>
  notes: string | null

  name: string
  email: string
  phone: string
  created_at: string
}

const FILTERS: { value: "" | Status; label: string }[] = [
  { value: "", label: "All" },
  { value: "pending", label: "New" },
  { value: "accepted", label: "Accepted" },
  { value: "cancelled", label: "Cancelled" },
]
const STATUS_BADGE: Record<Status, { label: string; color: "orange" | "green" | "grey" }> = {
  pending: { label: "New", color: "orange" },
  accepted: { label: "Accepted", color: "green" },
  cancelled: { label: "Cancelled", color: "grey" },
}

/** Number the customer writes on their saree parcel (same as the website shows after sending) */
const requestNumber = (id: string) => `EZ-${id.slice(-6).toUpperCase()}`
const garmentLabel = (g: string) => (g === "kurta" ? "Kurta" : "Shirt")
const materialLabel = (r: CustomizationRequest) =>
  r.material === "Other material" && r.material_other ? `Other: ${r.material_other}` : r.material
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
const whatsapp = (phone: string) => {
  const digits = phone.replace(/\D/g, "")
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[140px_1fr] gap-3 py-2">
    <Text size="small" className="text-ui-fg-subtle">{label}</Text>
    <div className="txt-small text-ui-fg-base break-words">{children}</div>
  </div>
)

const CustomizationRequestsPage = () => {
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<"" | Status>("")
  const [openId, setOpenId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const queryKey = ["ecozynth-customization-requests", filter]
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () =>
      sdk.client.fetch<{ customization_requests: CustomizationRequest[]; count: number }>(
        "/admin/customization-requests",
        { query: filter ? { status: filter } : {} }
      ),
  })
  const requests = data?.customization_requests ?? []
  const open = requests.find((r) => r.id === openId) ?? null

  const setStatus = async (r: CustomizationRequest, status: Status) => {
    const verb = status === "accepted" ? "Accept" : status === "cancelled" ? "Cancel" : "Reopen"
    if (!window.confirm(`${verb} the request from ${r.name}?`)) return
    setSaving(true)
    try {
      await sdk.client.fetch(`/admin/customization-requests/${r.id}`, { method: "POST", body: { status } })
      await queryClient.invalidateQueries({ queryKey: ["ecozynth-customization-requests"] })
      toast.success(status === "accepted" ? "Request accepted" : status === "cancelled" ? "Request cancelled" : "Request reopened")
      if (filter && filter !== status) setOpenId(null)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update the request")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h1">Customization requests</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Sent from "Customize Your Own Saree" on the website.
          </Text>
        </div>
        <div className="flex gap-2">
          {FILTERS.map((f) => (
            <Button
              key={f.value}
              size="small"
              variant={filter === f.value ? "primary" : "secondary"}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="text-ui-fg-subtle hidden grid-cols-[1.2fr_1.4fr_0.8fr_1fr_0.6fr_0.8fr] gap-3 px-6 py-3 md:grid">
        {["Request no.", "Customer", "Garment", "Material", "Size", "Status"].map((h) => (
          <Text key={h} size="small" weight="plus">{h}</Text>
        ))}
      </div>

      {isLoading ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-6">Loading…</Text>
      ) : !requests.length ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-6">No requests here yet.</Text>
      ) : (
        requests.map((r) => (
          <button
            key={r.id}
            onClick={() => setOpenId(r.id)}
            className="hover:bg-ui-bg-base-hover grid w-full grid-cols-2 gap-3 px-6 py-3 text-left md:grid-cols-[1.2fr_1.4fr_0.8fr_1fr_0.6fr_0.8fr]"
          >
            <div>
              <Text size="small" weight="plus">{requestNumber(r.id)}</Text>
              <Text size="xsmall" className="text-ui-fg-subtle">{when(r.created_at)}</Text>
            </div>
            <Text size="small" weight="plus">{r.name}</Text>
            <Text size="small">{garmentLabel(r.garment)}</Text>
            <Text size="small">{materialLabel(r)}</Text>
            <Text size="small">{r.size}</Text>
            <div>
              <Badge size="2xsmall" color={STATUS_BADGE[r.status].color}>{STATUS_BADGE[r.status].label}</Badge>
            </div>
          </button>
        ))
      )}

      <Drawer open={!!open} onOpenChange={(next) => !next && setOpenId(null)}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>
              {open ? `${requestNumber(open.id)} · ${open.name}` : "Request"}
            </Drawer.Title>
          </Drawer.Header>
          {open && (
            <Drawer.Body className="flex flex-col gap-6 overflow-y-auto">
              <div className="flex items-center gap-2">
                <Badge color={STATUS_BADGE[open.status].color}>{STATUS_BADGE[open.status].label}</Badge>
                <Text size="small" className="text-ui-fg-subtle">Received {when(open.created_at)}</Text>
              </div>

              <div>
                <Heading level="h3" className="mb-1">Garment</Heading>
                <Row label="Type">{garmentLabel(open.garment)}</Row>
                <Row label="Material">{materialLabel(open)}</Row>
                <Row label="Collar">{open.collar}</Row>
                {open.garment === "kurta" ? (
                  <Row label="Lining">{open.lining || "—"}</Row>
                ) : (
                  <Row label="Sleeve">{open.sleeve || "—"}</Row>
                )}
              </div>

              <div>
                <Heading level="h3" className="mb-1">Size {open.size} (inches)</Heading>
                {Object.entries(open.measurements ?? {}).map(([k, v]) => (
                  <Row key={k} label={k}>{v}"</Row>
                ))}
              </div>

              <div>
                <Heading level="h3" className="mb-1">Notes</Heading>
                <Text size="small" className="whitespace-pre-line">{open.notes || "—"}</Text>
              </div>

              <div>
                <Heading level="h3" className="mb-1">Customer</Heading>
                <Row label="Name">{open.name}</Row>
                <Row label="Email"><a className="text-ui-fg-interactive" href={`mailto:${open.email}`}>{open.email}</a></Row>
                <Row label="Phone / WhatsApp">
                  <a className="text-ui-fg-interactive" href={whatsapp(open.phone)} target="_blank" rel="noreferrer">{open.phone}</a>
                </Row>
              </div>

              <Text size="small" className="text-ui-fg-subtle">
                Accepting doesn't email the customer yet; that will come with the email (Resend) setup.
              </Text>
            </Drawer.Body>
          )}
          <Drawer.Footer>
            {open && open.status !== "pending" && (
              <Button size="small" variant="secondary" disabled={saving} onClick={() => setStatus(open, "pending")}>
                Mark as new
              </Button>
            )}
            {open && open.status !== "cancelled" && (
              <Button size="small" variant="danger" disabled={saving} onClick={() => setStatus(open, "cancelled")}>
                Cancel request
              </Button>
            )}
            {open && open.status !== "accepted" && (
              <Button size="small" isLoading={saving} onClick={() => setStatus(open, "accepted")}>
                ✓ Accept
              </Button>
            )}
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

// No menu label here: the main-menu item (right below Products) is added in
// admin-customizations.js, so it isn't listed twice.
export default CustomizationRequestsPage

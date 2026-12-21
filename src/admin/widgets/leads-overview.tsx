import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Button, Container, Heading, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import { sdk } from "../lib/sdk"
import { type LeadStats, isAuthError, leadQueryRetry, leadStatsKey } from "../lib/leads"

/** Small "Leads" box above the Orders list: new today, hot, overdue follow-ups. */
const Num = ({ label, value, red }: { label: string; value: number | string; red?: boolean }) => (
  <div>
    <Text size="small" className="text-ui-fg-subtle">
      {label}
    </Text>
    <Text size="large" weight="plus" className={red ? "text-ui-fg-error" : undefined}>
      {value}
    </Text>
  </div>
)

const LeadsOverview = () => {
  const { data, isLoading, isError, isFetching, error, refetch } = useQuery({
    queryKey: leadStatsKey,
    queryFn: () => sdk.client.fetch<LeadStats>("/admin/ecozynth/leads/stats"),
    refetchInterval: 60_000,
    ...leadQueryRetry,
  })
  return (
    <Container className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
      <Heading level="h2">Leads</Heading>
      {isError && !data && !isFetching ? (
        <Text size="small" className="text-ui-fg-error">
          {isAuthError(error) ? (
            <>
              Your login has expired. <Link className="underline" to="/login">Log in again</Link>
            </>
          ) : (
            <>
              Could not load leads. <button className="underline" onClick={() => refetch()}>Try again</button>
            </>
          )}
        </Text>
      ) : (
        <div className="flex gap-8">
          <Num label="New today" value={isLoading ? "…" : data?.new_today ?? 0} />
          <Num label="🔥 Hot" value={isLoading ? "…" : data?.hot ?? 0} />
          <Num label="Overdue follow-ups" value={isLoading ? "…" : data?.overdue_follow_ups ?? 0} red={Boolean(data?.overdue_follow_ups)} />
        </div>
      )}
      <Button size="small" variant="secondary" asChild>
        <Link to="/leads">Open leads</Link>
      </Button>
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "order.list.before" })

export default LeadsOverview

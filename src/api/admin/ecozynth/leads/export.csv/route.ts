import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { istDay, leadsToCsv, listLeads, type LeadRecord } from "../../../../../lib/leads"
import { AdminLeadListQuery, firstIssue } from "../../../../../lib/lead-validators"
import { filtersFromQuery, sendLeadError } from "../_shared"

const MAX_ROWS = 10_000

/** GET /admin/ecozynth/leads/export.csv (same filters as the list, max 10,000 rows) */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AdminLeadListQuery.safeParse({ ...req.query, limit: 200, offset: 0 })
  if (!parsed.success) return res.status(400).json({ message: firstIssue(parsed.error) })
  try {
    const filters = filtersFromQuery(parsed.data)
    const rows: LeadRecord[] = []
    for (let offset = 0; offset < MAX_ROWS; offset += 500) {
      const { leads } = await listLeads(req.scope, filters, { limit: 500, offset, sort: parsed.data.sort })
      rows.push(...leads)
      if (leads.length < 500) break
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8")
    res.setHeader("Content-Disposition", `attachment; filename="ecozynth-leads-${istDay(new Date())}.csv"`)
    res.setHeader("Cache-Control", "no-store")
    res.send(leadsToCsv(rows))
  } catch (e) {
    sendLeadError(req, res, e)
  }
}

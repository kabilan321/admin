import { model } from "@medusajs/framework/utils"
import { Lead } from "./lead"

/** Timeline entry of a lead (status changes, notes, calls...). */
export const LeadActivity = model.define("lead_activity", {
  id: model.id({ prefix: "leadact" }).primaryKey(),
  kind: model.enum([
    "created",
    "status_changed",
    "note",
    "assigned",
    "follow_up_set",
    "contacted_whatsapp",
    "contacted_call",
    "merged_duplicate",
    "updated",
  ]),
  from_status: model.text().nullable(),
  to_status: model.text().nullable(),
  note: model.text().nullable(),
  /** Admin user id, null for system/customer actions. */
  user_id: model.text().nullable(),
  lead: model.belongsTo(() => Lead, { mappedBy: "activities" }),
})

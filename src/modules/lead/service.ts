import { MedusaService } from "@medusajs/framework/utils"
import { ChatSession } from "./models/chat-session"
import { Lead } from "./models/lead"
import { LeadActivity } from "./models/lead-activity"

/** CRUD for leads, lead activities and chat sessions. Business rules: src/lib/leads.ts */
class LeadModuleService extends MedusaService({ Lead, LeadActivity, ChatSession }) {}

export default LeadModuleService

import { MedusaService } from "@medusajs/framework/utils"
import CustomizationRequest from "./models/customization-request"

class CustomizationModuleService extends MedusaService({
  CustomizationRequest,
}) {}

export default CustomizationModuleService

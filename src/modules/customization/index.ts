import { Module } from "@medusajs/framework/utils"
import CustomizationModuleService from "./service"

/** Customization requests ("Customize Your Own Saree" form). Registered in medusa-config.js. */
export const CUSTOMIZATION_MODULE = "customization"

export default Module(CUSTOMIZATION_MODULE, {
  service: CustomizationModuleService,
})

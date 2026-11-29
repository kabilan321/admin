import { model } from "@medusajs/framework/utils"

/**
 * A "Customize Your Own Saree" request from the website
 * (bhuvanreweaves.com/customization). Listed in the admin under
 * Products → Customization requests, where it is accepted or cancelled.
 */
const CustomizationRequest = model.define("customization_request", {
  id: model.id({ prefix: "custreq" }).primaryKey(),
  status: model.enum(["pending", "accepted", "cancelled"]).default("pending"),

  // Step 1: garment and style. Shirts choose a sleeve, kurtas a lining.
  garment: model.enum(["shirt", "kurta"]),
  material: model.text(),
  material_other: model.text().nullable(),
  collar: model.text(),
  sleeve: model.text().nullable(),
  lining: model.text().nullable(),

  // Step 2: size and measurements (inches), e.g. { Chest: 40, Shoulder: 18, Length: 29 }
  size: model.text(),
  measurements: model.json(),

  // Step 3: notes and contact details. (photo_url is no longer filled in: the
  // form has no photo upload; customers courier the saree instead.)
  notes: model.text().nullable(),
  photo_url: model.text().nullable(),
  name: model.text(),
  email: model.text(),
  phone: model.text(),
})

export default CustomizationRequest

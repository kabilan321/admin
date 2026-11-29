import { defineMiddlewares } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"

export default defineMiddlewares({
  routes: [
    {
      // Razorpay signs the exact bytes it sends, so keep the raw body
      matcher: "/hooks/razorpay",
      method: ["POST"],
      bodyParser: { preserveRawBody: true },
    },
    {
      // "In stock" column of the admin's Create product form
      // (used by src/workflows/hooks/product-stock.ts)
      matcher: "/admin/products",
      method: ["POST"],
      additionalDataValidator: {
        ecozynth_stock: z
          .array(z.object({ title: z.string(), quantity: z.number().int().min(0) }))
          .optional(),
      },
    },
  ],
})

import { defineMiddlewares, type MedusaNextFunction, type MedusaRequest, type MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { clientIp } from "../lib/client-ip"
import { createRateLimiter, RATE_LIMITS, type RateLimitRule } from "../lib/rate-limit"

const limiter = createRateLimiter()

/** Per visitor IP (hashed in memory key only) + route group. Answers 429 when over the limit. */
const rateLimit = (rule: RateLimitRule) => async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  try {
    const { allowed, retryAfterSec } = await limiter(rule, clientIp(req))
    if (!allowed) {
      res.setHeader("Retry-After", String(retryAfterSec))
      return res.status(429).json({ message: "Too many requests. Please wait a few minutes and try again, or WhatsApp us." })
    }
  } catch {
    // Never block a customer because the limiter failed.
  }
  next()
}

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
    {
      // Website forms (body is validated with zod in the route)
      matcher: "/store/ecozynth/leads",
      method: ["POST"],
      bodyParser: { sizeLimit: "64kb" },
      middlewares: [rateLimit(RATE_LIMITS.leads)],
    },
    {
      // Website chat (added in phase 4)
      matcher: "/store/ecozynth/chat/*",
      method: ["POST"],
      bodyParser: { sizeLimit: "32kb" },
      middlewares: [rateLimit(RATE_LIMITS.chat)],
    },
  ],
})

import type { MedusaResponse } from "@medusajs/framework/http"

/** Sends the error's message as a 400 (shown to the admin user as a toast) */
export function sendError(res: MedusaResponse, error: unknown) {
  res.status(400).json({ message: error instanceof Error ? error.message : "Something went wrong." })
}

export const bodyOf = (body: unknown): Record<string, unknown> =>
  body && typeof body === "object" ? (body as Record<string, unknown>) : {}

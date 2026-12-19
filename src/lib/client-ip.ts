import { timingSafeEqual } from "crypto"
import type { MedusaRequest } from "@medusajs/framework/http"
import { hashIp } from "./lead-utils"

const header = (req: MedusaRequest, name: string): string | null => {
  const v = req.headers[name]
  return (Array.isArray(v) ? v[0] : v)?.trim() || null
}

/** Constant-time string compare. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** True when the request comes from the website's server (shared secret header). */
export function isTrustedWebsiteServer(req: MedusaRequest): boolean {
  const expected = process.env.WEBSITE_SERVER_KEY
  const given = header(req, "x-ecozynth-server-key")
  return Boolean(expected && given && safeEqual(given, expected))
}

/**
 * The visitor's IP. The website calls us server-side, so it forwards the real
 * visitor IP in x-ecozynth-client-ip; that header is trusted only together
 * with the shared WEBSITE_SERVER_KEY.
 */
export function clientIp(req: MedusaRequest): string {
  if (isTrustedWebsiteServer(req)) {
    const forwarded = header(req, "x-ecozynth-client-ip")
    if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64)
  }
  return (req.ip || req.socket?.remoteAddress || "unknown").slice(0, 64)
}

/** sha256(IP + LEAD_IP_SALT). The raw IP is never stored. */
export const clientIpHash = (req: MedusaRequest): string | null =>
  hashIp(clientIp(req), process.env.LEAD_IP_SALT || process.env.COOKIE_SECRET || "ecozynth")

export const shortUserAgent = (req: MedusaRequest): string | null => header(req, "user-agent")?.slice(0, 200) ?? null

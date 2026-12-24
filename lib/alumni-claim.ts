import crypto from "node:crypto"

export type AlumniClaimTierId = "standard" | "vip" | "couples"

export const ALUMNI_TIER_DISCOUNTS: Record<AlumniClaimTierId, number> = {
  standard: 50,
  vip: 30,
  couples: 30,
}

export const ALUMNI_TIER_LIST: readonly AlumniClaimTierId[] = ["standard", "vip", "couples"]

export function isAlumniClaimTier(value: unknown): value is AlumniClaimTierId {
  return value === "standard" || value === "vip" || value === "couples"
}

export function getAlumniDiscountPercent(tierId: AlumniClaimTierId): number {
  return ALUMNI_TIER_DISCOUNTS[tierId]
}

export interface AlumniClaimPayload {
  email: string
  name: string
  exp: number
}

function getSigningSecret(): string {
  const secret =
    process.env.ALUMNI_CLAIM_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.PAYSTACK_SECRET_KEY?.trim() ||
    process.env.SENDGRID_API_KEY?.trim()
  if (!secret) {
    throw new Error("AUTH_SECRET is required to sign alumni claim links.")
  }
  return secret
}

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url")
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8")
}

function signSegment(encodedPayload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(encodedPayload).digest("base64url")
}

// Creates a tamper-proof token valid for 180 days by default.
export function createAlumniClaimToken(
  input: { email: string; name?: string },
  options?: { secret?: string; ttlDays?: number },
): string {
  const secret = options?.secret ?? getSigningSecret()
  const ttlDays = options?.ttlDays ?? 180
  const payload: AlumniClaimPayload = {
    email: input.email.trim().toLowerCase(),
    name: (input.name ?? "").trim().slice(0, 120),
    exp: Math.floor(Date.now() / 1000) + ttlDays * 24 * 60 * 60,
  }
  const encoded = toBase64Url(JSON.stringify(payload))
  const signature = signSegment(encoded, secret)
  return `${encoded}.${signature}`
}

export function verifyAlumniClaimToken(
  token: unknown,
  options?: { secret?: string },
): { ok: true; payload: AlumniClaimPayload } | { ok: false; error: string } {
  if (typeof token !== "string" || !token.includes(".")) {
    return { ok: false, error: "This invitation link is invalid." }
  }
  const [encoded, providedSig] = token.split(".")
  if (!encoded || !providedSig) {
    return { ok: false, error: "This invitation link is invalid." }
  }

  let secret: string
  try {
    secret = options?.secret ?? getSigningSecret()
  } catch {
    return { ok: false, error: "Invitation verification is temporarily unavailable." }
  }

  const expectedSig = signSegment(encoded, secret)
  const a = Buffer.from(providedSig, "utf8")
  const b = Buffer.from(expectedSig, "utf8")
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "This invitation link could not be verified." }
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as Partial<AlumniClaimPayload>
    if (
      typeof parsed.email !== "string" ||
      !parsed.email.includes("@") ||
      typeof parsed.exp !== "number"
    ) {
      return { ok: false, error: "This invitation link is malformed." }
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return { ok: false, error: "This invitation link has expired." }
    }
    return {
      ok: true,
      payload: {
        email: parsed.email.trim().toLowerCase(),
        name: typeof parsed.name === "string" ? parsed.name.trim() : "",
        exp: parsed.exp,
      },
    }
  } catch {
    return { ok: false, error: "This invitation link is invalid." }
  }
}

export function buildAlumniClaimUrl(baseUrl: string, token: string, tierId: AlumniClaimTierId): string {
  const cleanBase = baseUrl.replace(/\/+$/, "")
  const params = new URLSearchParams({ token, tier: tierId })
  return `${cleanBase}/claim?${params.toString()}`
}

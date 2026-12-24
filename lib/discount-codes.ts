export type DiscountCodeStatus = "active" | "used" | "blocked"

export interface DiscountCodeRecord {
  code: string
  discountPercent: number
  status: DiscountCodeStatus
  maxUses: number
  usesCount: number
  note: string
  allowedTier?: string | null
  assignedEmail?: string | null
  usedBy: string | null
  usedAt: string | null
  usedReference: string | null
  paymentConfirmedAt: string | null
  createdAt: string
  updatedAt: string
  createdBy: string | null
}

export interface DiscountCodesJsonDocument {
  codes: DiscountCodeRecord[]
}

export type DiscountEvaluation =
  | { ok: true; record: DiscountCodeRecord }
  | { ok: false; reason: "not_found" | "blocked" | "used" | "wrong_tier" | "wrong_email"; error: string }

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,31}$/
const RANDOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
const VALID_STATUSES: readonly DiscountCodeStatus[] = ["active", "used", "blocked"]

export function normalizeDiscountCode(input: unknown): string {
  return typeof input === "string" ? input.trim().toUpperCase() : ""
}

export function isValidCodeFormat(code: string): boolean {
  return CODE_PATTERN.test(code)
}

export function generateDiscountCode(prefix = "WL"): string {
  const cleanPrefix = normalizeDiscountCode(prefix).replace(/[^A-Z0-9]/g, "").slice(0, 8) || "WL"
  let suffix = ""
  const bytes = new Uint8Array(6)
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes)
    for (const value of bytes) {
      suffix += RANDOM_ALPHABET[value % RANDOM_ALPHABET.length]
    }
  } else {
    for (let i = 0; i < 6; i += 1) {
      suffix += RANDOM_ALPHABET[Math.floor(Math.random() * RANDOM_ALPHABET.length)]
    }
  }
  return `${cleanPrefix}-${suffix}`
}

export function evaluateDiscountCode(
  record: DiscountCodeRecord | null | undefined,
  context?: { tierId?: string | null; email?: string | null },
): DiscountEvaluation {
  if (!record) {
    return { ok: false, reason: "not_found", error: "Code not recognized." }
  }
  if (record.status === "blocked") {
    return { ok: false, reason: "blocked", error: "This code is no longer active." }
  }
  if (record.status === "used" || record.usesCount >= record.maxUses) {
    return { ok: false, reason: "used", error: "This code has already been used." }
  }
  if (record.allowedTier && context?.tierId) {
    const allowed = record.allowedTier.trim().toLowerCase()
    const requested = context.tierId.trim().toLowerCase()
    if (allowed !== requested) {
      const label = allowed.toUpperCase() === "VIP" ? "VIP" : `${allowed[0].toUpperCase()}${allowed.slice(1)}`
      return {
        ok: false,
        reason: "wrong_tier",
        error: `This code is only valid for the ${label} ticket.`,
      }
    }
  }
  if (record.assignedEmail && context?.email) {
    const assigned = record.assignedEmail.trim().toLowerCase()
    const requested = context.email.trim().toLowerCase()
    if (assigned !== requested) {
      return {
        ok: false,
        reason: "wrong_email",
        error: "This code is personal to another email address.",
      }
    }
  }
  return { ok: true, record }
}

export interface CreateDiscountCodeInput {
  code: string
  discountPercent: number
  maxUses: number
  note: string
  status: "active" | "blocked"
}

export function validateCreateDiscountCode(
  body: unknown,
): { ok: true; input: CreateDiscountCodeInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid request payload." }
  }
  const data = body as Record<string, unknown>
  const code = normalizeDiscountCode(data.code)
  if (!code || !isValidCodeFormat(code)) {
    return {
      ok: false,
      error: "Code must be 3–32 characters using letters, numbers, hyphens, or underscores.",
    }
  }

  const rawPercent = data.discountPercent === undefined || data.discountPercent === "" ? 50 : Number(data.discountPercent)
  if (!Number.isInteger(rawPercent) || rawPercent < 1 || rawPercent > 99) {
    return { ok: false, error: "Discount percent must be a whole number between 1 and 99." }
  }

  const rawMaxUses = data.maxUses === undefined || data.maxUses === "" ? 1 : Number(data.maxUses)
  if (!Number.isInteger(rawMaxUses) || rawMaxUses < 1 || rawMaxUses > 1000) {
    return { ok: false, error: "Max uses must be a whole number between 1 and 1,000." }
  }

  const note = typeof data.note === "string" ? data.note.trim().slice(0, 240) : ""
  const status = data.status === "blocked" ? "blocked" : "active"

  return {
    ok: true,
    input: {
      code,
      discountPercent: rawPercent,
      maxUses: rawMaxUses,
      note,
      status,
    },
  }
}

export interface UpdateDiscountCodePatch {
  action?: "block" | "activate" | "reset"
  discountPercent?: number
  maxUses?: number
  note?: string
}

export function validateUpdateDiscountCode(
  body: unknown,
): { ok: true; patch: UpdateDiscountCodePatch } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid update payload." }
  }
  const data = body as Record<string, unknown>
  const patch: UpdateDiscountCodePatch = {}

  if (data.action !== undefined) {
    if (data.action !== "block" && data.action !== "activate" && data.action !== "reset") {
      return { ok: false, error: "Unsupported action." }
    }
    patch.action = data.action
  }

  if (data.discountPercent !== undefined) {
    const percent = Number(data.discountPercent)
    if (!Number.isInteger(percent) || percent < 1 || percent > 99) {
      return { ok: false, error: "Discount percent must be between 1 and 99." }
    }
    patch.discountPercent = percent
  }

  if (data.maxUses !== undefined) {
    const maxUses = Number(data.maxUses)
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000) {
      return { ok: false, error: "Max uses must be between 1 and 1,000." }
    }
    patch.maxUses = maxUses
  }

  if (data.note !== undefined) {
    if (typeof data.note !== "string") {
      return { ok: false, error: "Note must be text." }
    }
    patch.note = data.note.trim().slice(0, 240)
  }

  if (
    patch.action === undefined &&
    patch.discountPercent === undefined &&
    patch.maxUses === undefined &&
    patch.note === undefined
  ) {
    return { ok: false, error: "No valid changes provided." }
  }

  return { ok: true, patch }
}

function asIsoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function parseDiscountCodesJson(
  raw: unknown,
): { ok: true; codes: DiscountCodeRecord[] } | { ok: false; error: string } {
  let list: unknown
  if (Array.isArray(raw)) {
    list = raw
  } else if (raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).codes)) {
    list = (raw as Record<string, unknown>).codes
  } else {
    return { ok: false, error: 'JSON must be an array or an object with a "codes" array.' }
  }

  const now = new Date().toISOString()
  const seen = new Set<string>()
  const parsed: DiscountCodeRecord[] = []

  for (let i = 0; i < (list as unknown[]).length; i += 1) {
    const entry = (list as unknown[])[i]
    if (!entry || typeof entry !== "object") {
      return { ok: false, error: `Entry ${i + 1} must be an object.` }
    }
    const item = entry as Record<string, unknown>
    const code = normalizeDiscountCode(item.code)
    if (!code || !isValidCodeFormat(code)) {
      return { ok: false, error: `Entry ${i + 1} has an invalid code.` }
    }
    if (seen.has(code)) {
      return { ok: false, error: `Duplicate code "${code}" in JSON.` }
    }
    seen.add(code)

    const discountPercent = item.discountPercent === undefined ? 50 : Number(item.discountPercent)
    if (!Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 99) {
      return { ok: false, error: `Code "${code}" has an invalid discountPercent (must be 1–99).` }
    }

    const maxUses = item.maxUses === undefined ? 1 : Number(item.maxUses)
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000) {
      return { ok: false, error: `Code "${code}" has an invalid maxUses (must be 1–1000).` }
    }

    const usesCount = item.usesCount === undefined ? 0 : Number(item.usesCount)
    if (!Number.isInteger(usesCount) || usesCount < 0) {
      return { ok: false, error: `Code "${code}" has an invalid usesCount.` }
    }

    const rawStatus = typeof item.status === "string" ? item.status.trim().toLowerCase() : "active"
    if (!VALID_STATUSES.includes(rawStatus as DiscountCodeStatus)) {
      return { ok: false, error: `Code "${code}" has an invalid status (use active, used, or blocked).` }
    }
    let status = rawStatus as DiscountCodeStatus
    if (status === "active" && usesCount >= maxUses) {
      status = "used"
    }

    parsed.push({
      code,
      discountPercent,
      status,
      maxUses,
      usesCount,
      note: typeof item.note === "string" ? item.note.trim().slice(0, 240) : "",
      allowedTier:
        typeof item.allowedTier === "string" && item.allowedTier.trim()
          ? item.allowedTier.trim().toLowerCase().slice(0, 32)
          : null,
      assignedEmail:
        typeof item.assignedEmail === "string" && item.assignedEmail.trim()
          ? item.assignedEmail.trim().toLowerCase().slice(0, 254)
          : null,
      usedBy: typeof item.usedBy === "string" && item.usedBy.trim() ? item.usedBy.trim().slice(0, 180) : null,
      usedAt: asIsoOrNull(item.usedAt),
      usedReference:
        typeof item.usedReference === "string" && item.usedReference.trim()
          ? item.usedReference.trim().slice(0, 120)
          : null,
      paymentConfirmedAt: asIsoOrNull(item.paymentConfirmedAt),
      createdAt: asIsoOrNull(item.createdAt) ?? now,
      updatedAt: asIsoOrNull(item.updatedAt) ?? now,
      createdBy:
        typeof item.createdBy === "string" && item.createdBy.trim() ? item.createdBy.trim().slice(0, 120) : null,
    })
  }

  return { ok: true, codes: parsed }
}

export function serializeDiscountCodesJson(codes: DiscountCodeRecord[]): string {
  const doc: DiscountCodesJsonDocument = { codes }
  return `${JSON.stringify(doc, null, 2)}\n`
}

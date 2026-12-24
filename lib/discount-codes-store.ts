import { neon } from "@neondatabase/serverless"
import { readFileSync } from "node:fs"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import {
  evaluateDiscountCode,
  generateDiscountCode,
  normalizeDiscountCode,
  parseDiscountCodesJson,
  serializeDiscountCodesJson,
  type DiscountCodeRecord,
  type DiscountCodeStatus,
  type UpdateDiscountCodePatch,
} from "./discount-codes"

const DEFAULT_JSON_FILE = path.join(process.cwd(), "data", "discount-codes.json")

const FALLBACK_SEED_CODES: DiscountCodeRecord[] = [
  {
    code: "WEALTHLAB50",
    discountPercent: 50,
    status: "used",
    maxUses: 1,
    usesCount: 1,
    note: "Initial 50% assistance code — already used and retired.",
    usedBy: "Redeemed prior to dynamic code rollout",
    usedAt: "2026-12-24T00:00:00.000Z",
    usedReference: null,
    paymentConfirmedAt: "2026-12-24T00:00:00.000Z",
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
    createdBy: "system",
  },
]

let tableReady: Promise<void> | null = null
let fileQueue: Promise<void> = Promise.resolve()

type DbRow = {
  code: string
  discount_percent: number
  status: string
  max_uses: number
  uses_count: number
  note: string
  allowed_tier: string | null
  assigned_email: string | null
  used_by: string | null
  used_at: string | null
  used_reference: string | null
  payment_confirmed_at: string | null
  created_at: string
  updated_at: string
  created_by: string | null
}

function getSeedCodes(): DiscountCodeRecord[] {
  try {
    const raw = readFileSync(DEFAULT_JSON_FILE, "utf8")
    const parsed = parseDiscountCodesJson(JSON.parse(raw))
    if (parsed.ok && parsed.codes.length > 0) return parsed.codes
  } catch {
    // Fall back to embedded seed when running in a bundled environment without the seed file on disk.
  }
  return FALLBACK_SEED_CODES.map((item) => ({ ...item }))
}

function usePostgres(): boolean {
  return Boolean(process.env.DATABASE_URL) && !process.env.DISCOUNT_CODES_FILE
}

function jsonFilePath(): string {
  return process.env.DISCOUNT_CODES_FILE || DEFAULT_JSON_FILE
}

function pgClient() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set")
  return neon(url)
}

function mapRow(row: DbRow): DiscountCodeRecord {
  const status: DiscountCodeStatus =
    row.status === "blocked" || row.status === "used" ? row.status : "active"
  return {
    code: String(row.code),
    discountPercent: Number(row.discount_percent),
    status,
    maxUses: Number(row.max_uses),
    usesCount: Number(row.uses_count),
    note: String(row.note ?? ""),
    allowedTier: row.allowed_tier ?? null,
    assignedEmail: row.assigned_email ?? null,
    usedBy: row.used_by ?? null,
    usedAt: row.used_at ?? null,
    usedReference: row.used_reference ?? null,
    paymentConfirmedAt: row.payment_confirmed_at ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    createdBy: row.created_by ?? null,
  }
}

async function ensureTable(sql: ReturnType<typeof pgClient>) {
  tableReady ??= (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS discount_codes (
        code TEXT PRIMARY KEY,
        discount_percent INTEGER NOT NULL CHECK (discount_percent BETWEEN 1 AND 99),
        status TEXT NOT NULL CHECK (status IN ('active', 'used', 'blocked')),
        max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses >= 1),
        uses_count INTEGER NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
        note TEXT NOT NULL DEFAULT '',
        allowed_tier TEXT,
        assigned_email TEXT,
        used_by TEXT,
        used_at TIMESTAMPTZ,
        used_reference TEXT,
        payment_confirmed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        created_by TEXT
      )
    `
    await sql`ALTER TABLE discount_codes ADD COLUMN IF NOT EXISTS allowed_tier TEXT`
    await sql`ALTER TABLE discount_codes ADD COLUMN IF NOT EXISTS assigned_email TEXT`
    const countRows = await sql`SELECT count(*)::int AS total FROM discount_codes`
    if (Number(countRows[0]?.total ?? 0) === 0) {
      for (const seed of getSeedCodes()) {
        await sql`
          INSERT INTO discount_codes (
            code, discount_percent, status, max_uses, uses_count, note,
            allowed_tier, assigned_email,
            used_by, used_at, used_reference, payment_confirmed_at,
            created_at, updated_at, created_by
          )
          VALUES (
            ${seed.code}, ${seed.discountPercent}, ${seed.status}, ${seed.maxUses}, ${seed.usesCount}, ${seed.note},
            ${seed.allowedTier ?? null}, ${seed.assignedEmail ?? null},
            ${seed.usedBy}, ${seed.usedAt}, ${seed.usedReference}, ${seed.paymentConfirmedAt},
            ${seed.createdAt}, ${seed.updatedAt}, ${seed.createdBy}
          )
          ON CONFLICT (code) DO NOTHING
        `
      }
    }
  })()

  try {
    await tableReady
  } catch (error) {
    tableReady = null
    throw error
  }
}

// Local JSON file fallback for test runs and database-free local development.
function withFileLock<T>(task: () => Promise<T>): Promise<T> {
  const next = fileQueue.then(task, task)
  fileQueue = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

async function readJsonFileCodes(): Promise<DiscountCodeRecord[]> {
  const file = jsonFilePath()
  try {
    const text = await readFile(/* turbopackIgnore: true */ file, "utf8")
    const parsed = parseDiscountCodesJson(JSON.parse(text))
    if (parsed.ok) return parsed.codes
    return getSeedCodes()
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      const seeds = getSeedCodes()
      await writeJsonFileCodes(seeds)
      return seeds
    }
    throw error
  }
}

async function writeJsonFileCodes(codes: DiscountCodeRecord[]): Promise<void> {
  const file = jsonFilePath()
  await mkdir(/* turbopackIgnore: true */ path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(/* turbopackIgnore: true */ temp, serializeDiscountCodesJson(codes), "utf8")
  await rename(/* turbopackIgnore: true */ temp, /* turbopackIgnore: true */ file)
}

function sortCodes(codes: DiscountCodeRecord[]): DiscountCodeRecord[] {
  return [...codes].sort((a, b) => {
    const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    return diff !== 0 ? diff : a.code.localeCompare(b.code)
  })
}

export async function listDiscountCodes(): Promise<DiscountCodeRecord[]> {
  if (!usePostgres()) {
    return withFileLock(async () => sortCodes(await readJsonFileCodes()))
  }
  const sql = pgClient()
  await ensureTable(sql)
  const rows = await sql`
    SELECT
      code, discount_percent, status, max_uses, uses_count, note,
      allowed_tier, assigned_email,
      used_by, used_at::text, used_reference, payment_confirmed_at::text,
      created_at::text, updated_at::text, created_by
    FROM discount_codes
    ORDER BY created_at DESC, code ASC
  `
  return (rows as DbRow[]).map(mapRow)
}

export async function getDiscountCode(rawCode: unknown): Promise<DiscountCodeRecord | null> {
  const code = normalizeDiscountCode(rawCode)
  if (!code) return null

  if (!usePostgres()) {
    return withFileLock(async () => {
      const codes = await readJsonFileCodes()
      return codes.find((item) => item.code === code) ?? null
    })
  }

  const sql = pgClient()
  await ensureTable(sql)
  const rows = await sql`
    SELECT
      code, discount_percent, status, max_uses, uses_count, note,
      allowed_tier, assigned_email,
      used_by, used_at::text, used_reference, payment_confirmed_at::text,
      created_at::text, updated_at::text, created_by
    FROM discount_codes
    WHERE code = ${code}
    LIMIT 1
  `
  return rows[0] ? mapRow(rows[0] as DbRow) : null
}

export async function createDiscountCode(input: {
  code: string
  discountPercent: number
  maxUses: number
  note: string
  status?: "active" | "blocked"
  allowedTier?: string | null
  assignedEmail?: string | null
  createdBy?: string | null
}): Promise<{ ok: true; record: DiscountCodeRecord } | { ok: false; error: string; status: number }> {
  const code = normalizeDiscountCode(input.code)
  const status = input.status === "blocked" ? "blocked" : "active"
  const allowedTier = input.allowedTier ? input.allowedTier.trim().toLowerCase() : null
  const assignedEmail = input.assignedEmail ? input.assignedEmail.trim().toLowerCase() : null
  const now = new Date().toISOString()

  if (!usePostgres()) {
    return withFileLock(async () => {
      const codes = await readJsonFileCodes()
      if (codes.some((item) => item.code === code)) {
        return { ok: false as const, error: `Code "${code}" already exists.`, status: 409 }
      }
      const record: DiscountCodeRecord = {
        code,
        discountPercent: input.discountPercent,
        status,
        maxUses: input.maxUses,
        usesCount: 0,
        note: input.note,
        allowedTier,
        assignedEmail,
        usedBy: null,
        usedAt: null,
        usedReference: null,
        paymentConfirmedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy ?? null,
      }
      await writeJsonFileCodes(sortCodes([record, ...codes]))
      return { ok: true as const, record }
    })
  }

  const sql = pgClient()
  await ensureTable(sql)
  const rows = await sql`
    INSERT INTO discount_codes (
      code, discount_percent, status, max_uses, uses_count, note, allowed_tier, assigned_email, created_by
    )
    VALUES (
      ${code}, ${input.discountPercent}, ${status}, ${input.maxUses}, 0, ${input.note}, ${allowedTier}, ${assignedEmail}, ${input.createdBy ?? null}
    )
    ON CONFLICT (code) DO NOTHING
    RETURNING
      code, discount_percent, status, max_uses, uses_count, note,
      allowed_tier, assigned_email,
      used_by, used_at::text, used_reference, payment_confirmed_at::text,
      created_at::text, updated_at::text, created_by
  `
  if (!rows[0]) {
    return { ok: false, error: `Code "${code}" already exists.`, status: 409 }
  }
  return { ok: true, record: mapRow(rows[0] as DbRow) }
}

function applyPatchToRecord(existing: DiscountCodeRecord, patch: UpdateDiscountCodePatch): DiscountCodeRecord {
  const now = new Date().toISOString()
  let next: DiscountCodeRecord = {
    ...existing,
    discountPercent: patch.discountPercent ?? existing.discountPercent,
    maxUses: patch.maxUses ?? existing.maxUses,
    note: patch.note !== undefined ? patch.note : existing.note,
    updatedAt: now,
  }

  if (patch.action === "block") {
    next = { ...next, status: "blocked" }
  } else if (patch.action === "reset") {
    next = {
      ...next,
      status: "active",
      usesCount: 0,
      usedBy: null,
      usedAt: null,
      usedReference: null,
      paymentConfirmedAt: null,
    }
  } else if (patch.action === "activate") {
    if (next.usesCount >= next.maxUses) {
      next = {
        ...next,
        status: "active",
        usesCount: 0,
        usedBy: null,
        usedAt: null,
        usedReference: null,
        paymentConfirmedAt: null,
      }
    } else {
      next = { ...next, status: "active" }
    }
  } else if (next.status === "active" && next.usesCount >= next.maxUses) {
    next = { ...next, status: "used" }
  } else if (next.status === "used" && next.usesCount < next.maxUses) {
    next = { ...next, status: "active" }
  }

  return next
}

export async function updateDiscountCode(
  rawCode: string,
  patch: UpdateDiscountCodePatch,
): Promise<{ ok: true; record: DiscountCodeRecord } | { ok: false; error: string; status: number }> {
  const code = normalizeDiscountCode(rawCode)

  if (!usePostgres()) {
    return withFileLock(async () => {
      const codes = await readJsonFileCodes()
      const idx = codes.findIndex((item) => item.code === code)
      if (idx === -1) return { ok: false as const, error: "Code not found.", status: 404 }
      const updated = applyPatchToRecord(codes[idx], patch)
      const next = [...codes]
      next[idx] = updated
      await writeJsonFileCodes(sortCodes(next))
      return { ok: true as const, record: updated }
    })
  }

  const sql = pgClient()
  await ensureTable(sql)
  const existing = await getDiscountCode(code)
  if (!existing) return { ok: false, error: "Code not found.", status: 404 }
  const next = applyPatchToRecord(existing, patch)
  const rows = await sql`
    UPDATE discount_codes
    SET
      discount_percent = ${next.discountPercent},
      status = ${next.status},
      max_uses = ${next.maxUses},
      uses_count = ${next.usesCount},
      note = ${next.note},
      used_by = ${next.usedBy},
      used_at = ${next.usedAt},
      used_reference = ${next.usedReference},
      payment_confirmed_at = ${next.paymentConfirmedAt},
      updated_at = now()
    WHERE code = ${code}
    RETURNING
      code, discount_percent, status, max_uses, uses_count, note,
      allowed_tier, assigned_email,
      used_by, used_at::text, used_reference, payment_confirmed_at::text,
      created_at::text, updated_at::text, created_by
  `
  if (!rows[0]) return { ok: false, error: "Code not found.", status: 404 }
  return { ok: true, record: mapRow(rows[0] as DbRow) }
}

export async function deleteDiscountCode(rawCode: string): Promise<boolean> {
  const code = normalizeDiscountCode(rawCode)
  if (!code) return false

  if (!usePostgres()) {
    return withFileLock(async () => {
      const codes = await readJsonFileCodes()
      const filtered = codes.filter((item) => item.code !== code)
      if (filtered.length === codes.length) return false
      await writeJsonFileCodes(filtered)
      return true
    })
  }

  const sql = pgClient()
  await ensureTable(sql)
  const rows = await sql`DELETE FROM discount_codes WHERE code = ${code} RETURNING code`
  return rows.length === 1
}

export async function importDiscountCodes(
  incoming: DiscountCodeRecord[],
  mode: "merge" | "replace",
): Promise<DiscountCodeRecord[]> {
  if (!usePostgres()) {
    return withFileLock(async () => {
      if (mode === "replace") {
        const next = sortCodes(incoming)
        await writeJsonFileCodes(next)
        return next
      }
      const existing = await readJsonFileCodes()
      const byCode = new Map(existing.map((item) => [item.code, item]))
      for (const item of incoming) {
        byCode.set(item.code, item)
      }
      const next = sortCodes(Array.from(byCode.values()))
      await writeJsonFileCodes(next)
      return next
    })
  }

  const sql = pgClient()
  await ensureTable(sql)
  if (mode === "replace") {
    const keepCodes = incoming.map((item) => item.code)
    if (keepCodes.length === 0) {
      await sql`DELETE FROM discount_codes`
    } else {
      await sql`DELETE FROM discount_codes WHERE NOT (code = ANY(${keepCodes}))`
    }
  }
  for (const item of incoming) {
    await sql`
      INSERT INTO discount_codes (
        code, discount_percent, status, max_uses, uses_count, note,
        allowed_tier, assigned_email,
        used_by, used_at, used_reference, payment_confirmed_at,
        created_at, updated_at, created_by
      )
      VALUES (
        ${item.code}, ${item.discountPercent}, ${item.status}, ${item.maxUses}, ${item.usesCount}, ${item.note},
        ${item.allowedTier ?? null}, ${item.assignedEmail ?? null},
        ${item.usedBy}, ${item.usedAt}, ${item.usedReference}, ${item.paymentConfirmedAt},
        ${item.createdAt}, now(), ${item.createdBy}
      )
      ON CONFLICT (code) DO UPDATE SET
        discount_percent = EXCLUDED.discount_percent,
        status = EXCLUDED.status,
        max_uses = EXCLUDED.max_uses,
        uses_count = EXCLUDED.uses_count,
        note = EXCLUDED.note,
        allowed_tier = EXCLUDED.allowed_tier,
        assigned_email = EXCLUDED.assigned_email,
        used_by = EXCLUDED.used_by,
        used_at = EXCLUDED.used_at,
        used_reference = EXCLUDED.used_reference,
        payment_confirmed_at = EXCLUDED.payment_confirmed_at,
        updated_at = now()
    `
  }
  return listDiscountCodes()
}

// Atomically consumes one use of an active code so single-use codes cannot be redeemed twice.
export async function claimDiscountCode(
  rawCode: unknown,
  usedBy: string,
  context?: { tierId?: string | null; email?: string | null },
): Promise<
  | { ok: true; record: DiscountCodeRecord }
  | { ok: false; reason: "not_found" | "blocked" | "used" | "wrong_tier" | "wrong_email"; error: string }
> {
  const code = normalizeDiscountCode(rawCode)
  if (!code) return { ok: false, reason: "not_found", error: "Code not recognized." }
  const cleanUser = usedBy.trim().slice(0, 180)
  const requestedTier = context?.tierId ? context.tierId.trim().toLowerCase() : null
  const requestedEmail = context?.email ? context.email.trim().toLowerCase() : null

  if (!usePostgres()) {
    return withFileLock(async () => {
      const codes = await readJsonFileCodes()
      const idx = codes.findIndex((item) => item.code === code)
      const check = evaluateDiscountCode(idx >= 0 ? codes[idx] : null, context)
      if (!check.ok) return check
      const now = new Date().toISOString()
      const current = codes[idx]
      const nextUses = current.usesCount + 1
      const updated: DiscountCodeRecord = {
        ...current,
        usesCount: nextUses,
        status: nextUses >= current.maxUses ? "used" : "active",
        usedBy: cleanUser,
        usedAt: now,
        updatedAt: now,
      }
      const next = [...codes]
      next[idx] = updated
      await writeJsonFileCodes(sortCodes(next))
      return { ok: true as const, record: updated }
    })
  }

  const sql = pgClient()
  await ensureTable(sql)
  const rows = await sql`
    UPDATE discount_codes
    SET
      uses_count = uses_count + 1,
      status = CASE WHEN uses_count + 1 >= max_uses THEN 'used' ELSE 'active' END,
      used_by = ${cleanUser},
      used_at = now(),
      updated_at = now()
    WHERE code = ${code}
      AND status = 'active'
      AND uses_count < max_uses
      AND (allowed_tier IS NULL OR ${requestedTier}::text IS NULL OR lower(allowed_tier) = ${requestedTier})
      AND (assigned_email IS NULL OR ${requestedEmail}::text IS NULL OR lower(assigned_email) = ${requestedEmail})
    RETURNING
      code, discount_percent, status, max_uses, uses_count, note,
      allowed_tier, assigned_email,
      used_by, used_at::text, used_reference, payment_confirmed_at::text,
      created_at::text, updated_at::text, created_by
  `
  if (rows[0]) {
    return { ok: true, record: mapRow(rows[0] as DbRow) }
  }
  const existing = await getDiscountCode(code)
  const evaluation = evaluateDiscountCode(existing, context)
  return evaluation.ok ? { ok: false, reason: "used", error: "This code has already been used." } : evaluation
}

// Automatically generates (or reuses/switches) a unique single-use tier-locked discount code
// when a returning participant clicks their preferred ticket category from the alumni email.
export async function issueAlumniDiscountCode(input: {
  email: string
  name: string
  tierId: string
  discountPercent: number
}): Promise<{ ok: true; record: DiscountCodeRecord } | { ok: false; error: string }> {
  const email = input.email.trim().toLowerCase()
  const tierId = input.tierId.trim().toLowerCase()
  const label = input.name.trim() || email
  const all = await listDiscountCodes()
  const mine = all.filter((item) => item.assignedEmail?.toLowerCase() === email && item.createdBy === "alumni-campaign")

  if (mine.some((item) => item.status === "used" || item.usesCount >= item.maxUses)) {
    return {
      ok: false,
      error: "Your returning-participant discount has already been redeemed.",
    }
  }

  const sameTierActive = mine.find(
    (item) =>
      item.status === "active" &&
      item.usesCount < item.maxUses &&
      item.allowedTier?.toLowerCase() === tierId &&
      item.discountPercent === input.discountPercent,
  )
  if (sameTierActive) {
    return { ok: true, record: sameTierActive }
  }

  // If the alumnus switched category before paying, retire any previous unused alumni code so they only hold one active code.
  for (const prev of mine) {
    if (prev.status === "active") {
      await updateDiscountCode(prev.code, { action: "block" })
    }
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateDiscountCode("ALUM")
    const created = await createDiscountCode({
      code,
      discountPercent: input.discountPercent,
      maxUses: 1,
      note: `Alumni exclusive (${label}) — ${tierId.toUpperCase()} ${input.discountPercent}% off`,
      status: "active",
      allowedTier: tierId,
      assignedEmail: email,
      createdBy: "alumni-campaign",
    })
    if (created.ok) return { ok: true, record: created.record }
  }

  return { ok: false, error: "Could not issue your personal discount code. Please try again." }
}

export async function attachDiscountCodeReference(rawCode: string, reference: string): Promise<void> {
  const code = normalizeDiscountCode(rawCode)
  if (!code || !reference) return
  const cleanRef = reference.trim().slice(0, 120)

  if (!usePostgres()) {
    await withFileLock(async () => {
      const codes = await readJsonFileCodes()
      const idx = codes.findIndex((item) => item.code === code)
      if (idx === -1) return
      const next = [...codes]
      next[idx] = { ...codes[idx], usedReference: cleanRef, updatedAt: new Date().toISOString() }
      await writeJsonFileCodes(next)
    })
    return
  }

  const sql = pgClient()
  await ensureTable(sql)
  await sql`
    UPDATE discount_codes
    SET used_reference = ${cleanRef}, updated_at = now()
    WHERE code = ${code}
  `
}

// Rolls back a claimed use if Paystack fails to initialize the checkout transaction.
export async function releaseDiscountCodeClaim(rawCode: string, usedBy: string): Promise<void> {
  const code = normalizeDiscountCode(rawCode)
  if (!code) return
  const cleanUser = usedBy.trim().slice(0, 180)

  if (!usePostgres()) {
    await withFileLock(async () => {
      const codes = await readJsonFileCodes()
      const idx = codes.findIndex((item) => item.code === code)
      if (idx === -1) return
      const current = codes[idx]
      if (current.usesCount <= 0) return
      const nextUses = Math.max(0, current.usesCount - 1)
      const next = [...codes]
      next[idx] = {
        ...current,
        usesCount: nextUses,
        status: current.status === "blocked" ? "blocked" : nextUses < current.maxUses ? "active" : "used",
        usedBy: nextUses === 0 && current.usedBy === cleanUser ? null : current.usedBy,
        usedAt: nextUses === 0 && current.usedBy === cleanUser ? null : current.usedAt,
        updatedAt: new Date().toISOString(),
      }
      await writeJsonFileCodes(next)
    })
    return
  }

  const sql = pgClient()
  await ensureTable(sql)
  await sql`
    UPDATE discount_codes
    SET
      uses_count = GREATEST(uses_count - 1, 0),
      status = CASE
        WHEN status = 'blocked' THEN 'blocked'
        WHEN GREATEST(uses_count - 1, 0) < max_uses THEN 'active'
        ELSE 'used'
      END,
      used_by = CASE WHEN GREATEST(uses_count - 1, 0) = 0 AND used_by = ${cleanUser} THEN NULL ELSE used_by END,
      used_at = CASE WHEN GREATEST(uses_count - 1, 0) = 0 AND used_by = ${cleanUser} THEN NULL ELSE used_at END,
      updated_at = now()
    WHERE code = ${code} AND uses_count > 0
  `
}

export async function confirmDiscountCodePayment(rawCode: unknown, reference?: unknown): Promise<void> {
  const code = normalizeDiscountCode(rawCode)
  if (!code) return
  const cleanRef = typeof reference === "string" && reference.trim() ? reference.trim().slice(0, 120) : null

  if (!usePostgres()) {
    await withFileLock(async () => {
      const codes = await readJsonFileCodes()
      const idx = codes.findIndex((item) => item.code === code)
      if (idx === -1) return
      const now = new Date().toISOString()
      const current = codes[idx]
      const usesCount = Math.max(current.usesCount, 1)
      const next = [...codes]
      next[idx] = {
        ...current,
        usesCount,
        status: current.status === "blocked" ? "blocked" : usesCount >= current.maxUses ? "used" : current.status,
        usedReference: cleanRef ?? current.usedReference,
        paymentConfirmedAt: now,
        updatedAt: now,
      }
      await writeJsonFileCodes(next)
    })
    return
  }

  const sql = pgClient()
  await ensureTable(sql)
  await sql`
    UPDATE discount_codes
    SET
      uses_count = GREATEST(uses_count, 1),
      status = CASE
        WHEN status = 'blocked' THEN 'blocked'
        WHEN GREATEST(uses_count, 1) >= max_uses THEN 'used'
        ELSE status
      END,
      used_reference = COALESCE(${cleanRef}, used_reference),
      payment_confirmed_at = now(),
      updated_at = now()
    WHERE code = ${code}
  `
}

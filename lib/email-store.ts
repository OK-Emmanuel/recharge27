import { neon } from "@neondatabase/serverless"
import crypto from "node:crypto"
import { readFileSync } from "node:fs"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import {
  normalizeEmail,
  parseAudienceJson,
  type AudienceContact,
  type AudienceSegment,
  type ConfirmedPaymentRecord,
  type EmailKind,
  type EmailSendLogRecord,
} from "./email-campaigns"

const ALUMNI_SEED_FILE = path.join(process.cwd(), "data", "alumni-2026.json")
const WAITLIST_SEED_FILE = path.join(process.cwd(), "data", "waitlist.json")
const COLD_SEED_FILE = path.join(process.cwd(), "data", "cold-list.json")
const LOCAL_STATE_FILE = path.join(process.cwd(), "data", "email-marketing-state.json")

const FALLBACK_ALUMNI = [
  { email: "olawuniemmanuelk@gmail.com", name: "Olawuni Emmanuel" },
  { email: "oluwapelumiolajide154@gmail.com", name: "Oluwapelumi Olajide" },
  { email: "eboshogwegracegodwin@gmail.com", name: "Ebo Grace" },
  { email: "bukayoapata.as@gmail.com", name: "Bukayo Apata" },
  { email: "azeezatyusuf221@gmail.com", name: "Alice Omotoyosi" },
  { email: "samdare1445@gmail.com", name: "G Sam" },
  { email: "sdamiloladaniel@gmail.com", name: "Samuel Daniel Oluwadamilola" },
  { email: "horperyemi99@gmail.com", name: "Opeyemi Adesina" },
  { email: "baruwavictor73@gmail.com", name: "Baruwa Victor" },
  { email: "oluwaferanmiadedo@gmail.com", name: "Adedo Segun" },
  { email: "joyisrael04@gmail.com", name: "Joy Israel" },
  { email: "onyeikechiamaka20@gmail.com", name: "Chiamaka Onyeike Akan" },
  { email: "sylasadesuyi2021@gmail.com", name: "Sylas Adesuyi" },
]

const FALLBACK_WAITLIST = [
  { email: "ajayikehinde702@gmail.com", name: "" },
  { email: "sdamiloladaniel@gmail.com", name: "Samuel Daniel Oluwadamilola" },
]

let tablesReady: Promise<void> | null = null
let localQueue: Promise<void> = Promise.resolve()

interface LocalEmailState {
  audiences: AudienceContact[]
  confirmedPayments: ConfirmedPaymentRecord[]
  sendLogs: EmailSendLogRecord[]
  claimTokens?: Array<{
    tokenHash: string
    email: string
    name: string
    expiresAt: string
  }>
}

function usePostgres(): boolean {
  return Boolean(process.env.DATABASE_URL) && !process.env.EMAIL_STATE_FILE
}

function localStatePath(): string {
  return process.env.EMAIL_STATE_FILE || LOCAL_STATE_FILE
}

function pgClient() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set")
  return neon(url)
}

function loadSeedList(filePath: string, fallback: Array<{ email: string; name: string }>): Array<{ email: string; name: string }> {
  try {
    const raw = readFileSync(/* turbopackIgnore: true */ filePath, "utf8")
    const parsed = parseAudienceJson(JSON.parse(raw))
    if (parsed.ok) return parsed.recipients
  } catch {
    // Use embedded fallback when bundled without data/*.json on disk.
  }
  return fallback
}

function buildSeedAudiences(): AudienceContact[] {
  const now = new Date().toISOString()
  const alumni = loadSeedList(ALUMNI_SEED_FILE, FALLBACK_ALUMNI).map((item) => ({
    email: normalizeEmail(item.email),
    name: item.name,
    segment: "alumni" as const,
    createdAt: now,
  }))
  const waitlist = loadSeedList(WAITLIST_SEED_FILE, FALLBACK_WAITLIST).map((item) => ({
    email: normalizeEmail(item.email),
    name: item.name,
    segment: "waitlist" as const,
    createdAt: now,
  }))
  const cold = loadSeedList(COLD_SEED_FILE, []).map((item) => ({
    email: normalizeEmail(item.email),
    name: item.name,
    segment: "cold" as const,
    createdAt: now,
  }))
  return [...alumni, ...waitlist, ...cold]
}

async function ensureTables(sql: ReturnType<typeof pgClient>) {
  tablesReady ??= (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS email_audiences (
        segment TEXT NOT NULL CHECK (segment IN ('alumni', 'waitlist', 'cold')),
        email TEXT NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (segment, email)
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS confirmed_payments (
        reference TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        first_name TEXT NOT NULL DEFAULT '',
        last_name TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        tier_name TEXT NOT NULL,
        amount_paid INTEGER NOT NULL,
        full_price INTEGER NOT NULL,
        balance_due INTEGER NOT NULL DEFAULT 0,
        is_flexible_payment BOOLEAN NOT NULL DEFAULT FALSE,
        discount_code TEXT,
        discount_percent INTEGER,
        original_price INTEGER,
        paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        confirmation_email_sent_at TIMESTAMPTZ,
        confirmation_message_id TEXT
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS email_send_logs (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        recipient_email TEXT NOT NULL,
        recipient_name TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
        provider_message_id TEXT,
        error_message TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS alumni_claim_tokens (
        token_hash TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `

    const alumniCount = await sql`SELECT count(*)::int AS total FROM email_audiences WHERE segment = 'alumni'`
    if (Number(alumniCount[0]?.total ?? 0) === 0) {
      for (const item of loadSeedList(ALUMNI_SEED_FILE, FALLBACK_ALUMNI)) {
        await sql`
          INSERT INTO email_audiences (segment, email, name)
          VALUES ('alumni', ${normalizeEmail(item.email)}, ${item.name})
          ON CONFLICT (segment, email) DO NOTHING
        `
      }
    }

    const waitlistCount = await sql`SELECT count(*)::int AS total FROM email_audiences WHERE segment = 'waitlist'`
    if (Number(waitlistCount[0]?.total ?? 0) === 0) {
      for (const item of loadSeedList(WAITLIST_SEED_FILE, FALLBACK_WAITLIST)) {
        await sql`
          INSERT INTO email_audiences (segment, email, name)
          VALUES ('waitlist', ${normalizeEmail(item.email)}, ${item.name})
          ON CONFLICT (segment, email) DO NOTHING
        `
      }
    }
  })()

  try {
    await tablesReady
  } catch (error) {
    tablesReady = null
    throw error
  }
}

function withLocalLock<T>(task: () => Promise<T>): Promise<T> {
  const next = localQueue.then(task, task)
  localQueue = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

async function readLocalState(): Promise<LocalEmailState> {
  const file = localStatePath()
  try {
    const text = await readFile(/* turbopackIgnore: true */ file, "utf8")
    const parsed = JSON.parse(text) as Partial<LocalEmailState>
    return {
      audiences: Array.isArray(parsed.audiences) ? parsed.audiences : buildSeedAudiences(),
      confirmedPayments: Array.isArray(parsed.confirmedPayments) ? parsed.confirmedPayments : [],
      sendLogs: Array.isArray(parsed.sendLogs) ? parsed.sendLogs : [],
      claimTokens: Array.isArray(parsed.claimTokens) ? parsed.claimTokens : [],
    }
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      const initial: LocalEmailState = {
        audiences: buildSeedAudiences(),
        confirmedPayments: [],
        sendLogs: [],
        claimTokens: [],
      }
      await writeLocalState(initial)
      return initial
    }
    throw error
  }
}

async function writeLocalState(state: LocalEmailState): Promise<void> {
  const file = localStatePath()
  await mkdir(/* turbopackIgnore: true */ path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(/* turbopackIgnore: true */ temp, `${JSON.stringify(state, null, 2)}\n`, "utf8")
  await rename(/* turbopackIgnore: true */ temp, /* turbopackIgnore: true */ file)
}

export async function listAllAudiences(): Promise<Record<AudienceSegment, AudienceContact[]>> {
  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      return {
        alumni: state.audiences.filter((c) => c.segment === "alumni"),
        waitlist: state.audiences.filter((c) => c.segment === "waitlist"),
        cold: state.audiences.filter((c) => c.segment === "cold"),
      }
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  const rows = await sql`
    SELECT segment, email, name, created_at::text
    FROM email_audiences
    ORDER BY created_at ASC, email ASC
  `
  const grouped: Record<AudienceSegment, AudienceContact[]> = { alumni: [], waitlist: [], cold: [] }
  for (const row of rows as Array<{ segment: AudienceSegment; email: string; name: string; created_at: string }>) {
    grouped[row.segment].push({
      segment: row.segment,
      email: row.email,
      name: row.name ?? "",
      createdAt: row.created_at,
    })
  }
  return grouped
}

export async function upsertAudienceContacts(
  segment: AudienceSegment,
  contacts: Array<{ email: string; name: string }>,
  mode: "merge" | "replace" = "merge",
): Promise<AudienceContact[]> {
  const normalized = contacts
    .map((c) => ({ email: normalizeEmail(c.email), name: c.name.trim().slice(0, 120) }))
    .filter((c) => c.email)

  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      const now = new Date().toISOString()
      const others = state.audiences.filter((c) => c.segment !== segment)
      const currentSegment = mode === "replace" ? [] : state.audiences.filter((c) => c.segment === segment)
      const byEmail = new Map(currentSegment.map((c) => [c.email, c]))
      for (const item of normalized) {
        const prev = byEmail.get(item.email)
        byEmail.set(item.email, {
          segment,
          email: item.email,
          name: item.name || prev?.name || "",
          createdAt: prev?.createdAt ?? now,
        })
      }
      const nextSegment = Array.from(byEmail.values())
      await writeLocalState({ ...state, audiences: [...others, ...nextSegment] })
      return nextSegment
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  if (mode === "replace") {
    const keepEmails = normalized.map((item) => item.email)
    if (keepEmails.length === 0) {
      await sql`DELETE FROM email_audiences WHERE segment = ${segment}`
    } else {
      await sql`DELETE FROM email_audiences WHERE segment = ${segment} AND NOT (email = ANY(${keepEmails}))`
    }
  }
  for (const item of normalized) {
    await sql`
      INSERT INTO email_audiences (segment, email, name)
      VALUES (${segment}, ${item.email}, ${item.name})
      ON CONFLICT (segment, email) DO UPDATE SET
        name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE email_audiences.name END
    `
  }
  const all = await listAllAudiences()
  return all[segment]
}

export async function removeAudienceContact(segment: AudienceSegment, rawEmail: string): Promise<boolean> {
  const email = normalizeEmail(rawEmail)
  if (!email) return false

  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      const filtered = state.audiences.filter((c) => !(c.segment === segment && c.email === email))
      if (filtered.length === state.audiences.length) return false
      await writeLocalState({ ...state, audiences: filtered })
      return true
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  const rows = await sql`
    DELETE FROM email_audiences
    WHERE segment = ${segment} AND email = ${email}
    RETURNING email
  `
  return rows.length === 1
}

export async function listConfirmedPayments(): Promise<ConfirmedPaymentRecord[]> {
  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      return [...state.confirmedPayments].sort(
        (a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime(),
      )
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  const rows = await sql`
    SELECT
      reference, email, first_name, last_name, phone, tier_name,
      amount_paid, full_price, balance_due, is_flexible_payment,
      discount_code, discount_percent, original_price,
      paid_at::text, confirmation_email_sent_at::text, confirmation_message_id
    FROM confirmed_payments
    ORDER BY paid_at DESC
  `
  return (rows as Array<Record<string, unknown>>).map((row) => ({
    reference: String(row.reference),
    email: String(row.email),
    firstName: String(row.first_name ?? ""),
    lastName: String(row.last_name ?? ""),
    phone: String(row.phone ?? ""),
    tierName: String(row.tier_name),
    amountPaid: Number(row.amount_paid),
    fullPrice: Number(row.full_price),
    balanceDue: Number(row.balance_due),
    isFlexiblePayment: Boolean(row.is_flexible_payment),
    discountCode: row.discount_code ? String(row.discount_code) : null,
    discountPercent: row.discount_percent != null ? Number(row.discount_percent) : null,
    originalPrice: row.original_price != null ? Number(row.original_price) : null,
    paidAt: String(row.paid_at),
    confirmationEmailSentAt: row.confirmation_email_sent_at ? String(row.confirmation_email_sent_at) : null,
    confirmationMessageId: row.confirmation_message_id ? String(row.confirmation_message_id) : null,
  }))
}

export async function getConfirmedPaymentByReference(reference: string): Promise<ConfirmedPaymentRecord | null> {
  const clean = reference.trim()
  if (!clean) return null

  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      return state.confirmedPayments.find((p) => p.reference === clean) ?? null
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  const rows = await sql`
    SELECT
      reference, email, first_name, last_name, phone, tier_name,
      amount_paid, full_price, balance_due, is_flexible_payment,
      discount_code, discount_percent, original_price,
      paid_at::text, confirmation_email_sent_at::text, confirmation_message_id
    FROM confirmed_payments
    WHERE reference = ${clean}
    LIMIT 1
  `
  if (!rows[0]) return null
  const row = rows[0] as Record<string, unknown>
  return {
    reference: String(row.reference),
    email: String(row.email),
    firstName: String(row.first_name ?? ""),
    lastName: String(row.last_name ?? ""),
    phone: String(row.phone ?? ""),
    tierName: String(row.tier_name),
    amountPaid: Number(row.amount_paid),
    fullPrice: Number(row.full_price),
    balanceDue: Number(row.balance_due),
    isFlexiblePayment: Boolean(row.is_flexible_payment),
    discountCode: row.discount_code ? String(row.discount_code) : null,
    discountPercent: row.discount_percent != null ? Number(row.discount_percent) : null,
    originalPrice: row.original_price != null ? Number(row.original_price) : null,
    paidAt: String(row.paid_at),
    confirmationEmailSentAt: row.confirmation_email_sent_at ? String(row.confirmation_email_sent_at) : null,
    confirmationMessageId: row.confirmation_message_id ? String(row.confirmation_message_id) : null,
  }
}

export async function hasConfirmedPaymentForEmail(rawEmail: string): Promise<boolean> {
  const email = normalizeEmail(rawEmail)
  if (!email) return false

  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      return state.confirmedPayments.some((p) => normalizeEmail(p.email) === email)
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  const rows = await sql`SELECT 1 FROM confirmed_payments WHERE lower(email) = ${email} LIMIT 1`
  return rows.length === 1
}

// Records a confirmed payment idempotently and returns whether a confirmation email still needs to be sent.
export async function recordConfirmedPayment(
  input: Omit<ConfirmedPaymentRecord, "confirmationEmailSentAt" | "confirmationMessageId">,
): Promise<{ record: ConfirmedPaymentRecord; alreadyEmailed: boolean }> {
  const email = normalizeEmail(input.email)
  const paidAt = input.paidAt || new Date().toISOString()

  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      const existing = state.confirmedPayments.find((p) => p.reference === input.reference)
      if (existing) {
        return { record: existing, alreadyEmailed: Boolean(existing.confirmationEmailSentAt) }
      }
      const record: ConfirmedPaymentRecord = {
        ...input,
        email,
        paidAt,
        confirmationEmailSentAt: null,
        confirmationMessageId: null,
      }
      await writeLocalState({ ...state, confirmedPayments: [record, ...state.confirmedPayments] })
      return { record, alreadyEmailed: false }
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  await sql`
    INSERT INTO confirmed_payments (
      reference, email, first_name, last_name, phone, tier_name,
      amount_paid, full_price, balance_due, is_flexible_payment,
      discount_code, discount_percent, original_price, paid_at
    )
    VALUES (
      ${input.reference}, ${email}, ${input.firstName}, ${input.lastName}, ${input.phone}, ${input.tierName},
      ${input.amountPaid}, ${input.fullPrice}, ${input.balanceDue}, ${input.isFlexiblePayment},
      ${input.discountCode}, ${input.discountPercent}, ${input.originalPrice}, ${paidAt}
    )
    ON CONFLICT (reference) DO NOTHING
  `
  const rows = await sql`
    SELECT
      reference, email, first_name, last_name, phone, tier_name,
      amount_paid, full_price, balance_due, is_flexible_payment,
      discount_code, discount_percent, original_price,
      paid_at::text, confirmation_email_sent_at::text, confirmation_message_id
    FROM confirmed_payments
    WHERE reference = ${input.reference}
    LIMIT 1
  `
  const row = rows[0] as Record<string, unknown>
  const record: ConfirmedPaymentRecord = {
    reference: String(row.reference),
    email: String(row.email),
    firstName: String(row.first_name ?? ""),
    lastName: String(row.last_name ?? ""),
    phone: String(row.phone ?? ""),
    tierName: String(row.tier_name),
    amountPaid: Number(row.amount_paid),
    fullPrice: Number(row.full_price),
    balanceDue: Number(row.balance_due),
    isFlexiblePayment: Boolean(row.is_flexible_payment),
    discountCode: row.discount_code ? String(row.discount_code) : null,
    discountPercent: row.discount_percent != null ? Number(row.discount_percent) : null,
    originalPrice: row.original_price != null ? Number(row.original_price) : null,
    paidAt: String(row.paid_at),
    confirmationEmailSentAt: row.confirmation_email_sent_at ? String(row.confirmation_email_sent_at) : null,
    confirmationMessageId: row.confirmation_message_id ? String(row.confirmation_message_id) : null,
  }
  return { record, alreadyEmailed: Boolean(record.confirmationEmailSentAt) }
}

// Atomically claims the right to send the post-payment confirmation email for a reference.
export async function claimConfirmationEmailSend(reference: string): Promise<boolean> {
  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      const idx = state.confirmedPayments.findIndex((p) => p.reference === reference)
      if (idx === -1 || state.confirmedPayments[idx].confirmationEmailSentAt) return false
      const next = [...state.confirmedPayments]
      next[idx] = { ...next[idx], confirmationEmailSentAt: new Date().toISOString() }
      await writeLocalState({ ...state, confirmedPayments: next })
      return true
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  const rows = await sql`
    UPDATE confirmed_payments
    SET confirmation_email_sent_at = now()
    WHERE reference = ${reference} AND confirmation_email_sent_at IS NULL
    RETURNING reference
  `
  return rows.length === 1
}

export async function finalizeConfirmationEmailSend(reference: string, messageId: string | null): Promise<void> {
  if (!usePostgres()) {
    await withLocalLock(async () => {
      const state = await readLocalState()
      const idx = state.confirmedPayments.findIndex((p) => p.reference === reference)
      if (idx === -1) return
      const next = [...state.confirmedPayments]
      next[idx] = { ...next[idx], confirmationMessageId: messageId }
      await writeLocalState({ ...state, confirmedPayments: next })
    })
    return
  }

  const sql = pgClient()
  await ensureTables(sql)
  await sql`
    UPDATE confirmed_payments
    SET confirmation_message_id = ${messageId}
    WHERE reference = ${reference}
  `
}

export async function releaseConfirmationEmailClaim(reference: string): Promise<void> {
  if (!usePostgres()) {
    await withLocalLock(async () => {
      const state = await readLocalState()
      const idx = state.confirmedPayments.findIndex((p) => p.reference === reference)
      if (idx === -1) return
      const next = [...state.confirmedPayments]
      next[idx] = { ...next[idx], confirmationEmailSentAt: null }
      await writeLocalState({ ...state, confirmedPayments: next })
    })
    return
  }

  const sql = pgClient()
  await ensureTables(sql)
  await sql`
    UPDATE confirmed_payments
    SET confirmation_email_sent_at = NULL
    WHERE reference = ${reference}
  `
}

export async function logEmailSend(input: {
  kind: EmailKind
  recipientEmail: string
  recipientName?: string
  subject: string
  status: "sent" | "failed"
  providerMessageId?: string | null
  errorMessage?: string | null
  metadata?: Record<string, unknown>
}): Promise<EmailSendLogRecord> {
  const record: EmailSendLogRecord = {
    id: crypto.randomUUID(),
    kind: input.kind,
    recipientEmail: normalizeEmail(input.recipientEmail),
    recipientName: (input.recipientName ?? "").trim().slice(0, 120),
    subject: input.subject.slice(0, 240),
    status: input.status,
    providerMessageId: input.providerMessageId ?? null,
    errorMessage: input.errorMessage ?? null,
    metadata: input.metadata ?? {},
    createdAt: new Date().toISOString(),
  }

  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      await writeLocalState({ ...state, sendLogs: [record, ...state.sendLogs].slice(0, 1000) })
      return record
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  await sql`
    INSERT INTO email_send_logs (
      id, kind, recipient_email, recipient_name, subject, status,
      provider_message_id, error_message, metadata
    )
    VALUES (
      ${record.id}, ${record.kind}, ${record.recipientEmail}, ${record.recipientName}, ${record.subject}, ${record.status},
      ${record.providerMessageId}, ${record.errorMessage}, ${JSON.stringify(record.metadata)}::jsonb
    )
  `
  return record
}

export async function listEmailSendLogs(limit = 200): Promise<EmailSendLogRecord[]> {
  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      return state.sendLogs.slice(0, limit)
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  const rows = await sql`
    SELECT
      id, kind, recipient_email, recipient_name, subject, status,
      provider_message_id, error_message, metadata, created_at::text
    FROM email_send_logs
    ORDER BY created_at DESC
    LIMIT ${limit}
  `
  return (rows as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    kind: row.kind as EmailKind,
    recipientEmail: String(row.recipient_email),
    recipientName: String(row.recipient_name ?? ""),
    subject: String(row.subject),
    status: row.status === "sent" ? "sent" : "failed",
    providerMessageId: row.provider_message_id ? String(row.provider_message_id) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    metadata: (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>,
    createdAt: String(row.created_at),
  }))
}

function hashClaimToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex")
}

// Persists a SHA-256 hash of each issued alumni claim token so links remain verifiable
// across environments (e.g., localhost vs production) even if AUTH_SECRET differs or rotates.
export async function saveAlumniClaimToken(input: {
  token: string
  email: string
  name: string
  expiresAt?: string
}): Promise<void> {
  const tokenHash = hashClaimToken(input.token)
  const email = normalizeEmail(input.email)
  const name = input.name.trim().slice(0, 120)
  const expiresAt =
    input.expiresAt || new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString()

  if (!usePostgres()) {
    await withLocalLock(async () => {
      const state = await readLocalState()
      const existing = (state.claimTokens ?? []).filter((item) => item.tokenHash !== tokenHash)
      await writeLocalState({
        ...state,
        claimTokens: [{ tokenHash, email, name, expiresAt }, ...existing],
      })
    })
    return
  }

  const sql = pgClient()
  await ensureTables(sql)
  await sql`
    INSERT INTO alumni_claim_tokens (token_hash, email, name, expires_at)
    VALUES (${tokenHash}, ${email}, ${name}, ${expiresAt})
    ON CONFLICT (token_hash) DO UPDATE SET
      email = EXCLUDED.email,
      name = EXCLUDED.name,
      expires_at = EXCLUDED.expires_at
  `
}

export async function lookupAlumniClaimToken(
  token: string,
): Promise<{ ok: true; payload: { email: string; name: string } } | { ok: false; error: string }> {
  if (!token) return { ok: false, error: "This invitation link is invalid." }
  const tokenHash = hashClaimToken(token)

  if (!usePostgres()) {
    return withLocalLock(async () => {
      const state = await readLocalState()
      const found = (state.claimTokens ?? []).find((item) => item.tokenHash === tokenHash)
      if (!found) return { ok: false as const, error: "This invitation link could not be verified." }
      if (new Date(found.expiresAt).getTime() < Date.now()) {
        return { ok: false as const, error: "This invitation link has expired." }
      }
      return { ok: true as const, payload: { email: found.email, name: found.name } }
    })
  }

  const sql = pgClient()
  await ensureTables(sql)
  const rows = await sql`
    SELECT email, name, expires_at::text
    FROM alumni_claim_tokens
    WHERE token_hash = ${tokenHash}
    LIMIT 1
  `
  const row = rows[0] as { email: string; name: string; expires_at: string } | undefined
  if (!row) return { ok: false, error: "This invitation link could not be verified." }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return { ok: false, error: "This invitation link has expired." }
  }
  return { ok: true, payload: { email: normalizeEmail(row.email), name: String(row.name ?? "") } }
}

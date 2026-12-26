export type AudienceSegment = "alumni" | "waitlist" | "cold"
export type CampaignType = "alumni_discount" | "waitlist_open" | "cold_outreach"
export type EmailKind = "post_payment" | "alumni_christmas" | CampaignType

export interface AudienceContact {
  email: string
  name: string
  segment: AudienceSegment
  createdAt: string
}

export interface ConfirmedPaymentRecord {
  reference: string
  email: string
  firstName: string
  lastName: string
  phone: string
  tierName: string
  amountPaid: number
  fullPrice: number
  balanceDue: number
  isFlexiblePayment: boolean
  discountCode: string | null
  discountPercent: number | null
  originalPrice: number | null
  paidAt: string
  confirmationEmailSentAt: string | null
  confirmationMessageId: string | null
}

export interface EmailSendLogRecord {
  id: string
  kind: EmailKind
  recipientEmail: string
  recipientName: string
  subject: string
  status: "sent" | "failed"
  providerMessageId: string | null
  errorMessage: string | null
  metadata: Record<string, unknown>
  createdAt: string
}

export interface CampaignCandidate {
  email: string
  name: string
  eligible: boolean
  exclusionReason: string | null
}

export interface CampaignAudienceSummary {
  campaign: CampaignType
  segment: AudienceSegment
  totalInSegment: number
  eligibleCount: number
  excludedCount: number
  alreadySentCount: number
  candidates: CampaignCandidate[]
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function normalizeEmail(input: unknown): string {
  return typeof input === "string" ? input.trim().toLowerCase() : ""
}

export function isValidEmail(input: unknown): boolean {
  const email = normalizeEmail(input)
  return email.length > 3 && email.length <= 254 && EMAIL_PATTERN.test(email)
}

export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const clean = fullName.trim().replace(/\s+/g, " ")
  if (!clean) return { firstName: "", lastName: "" }
  const parts = clean.split(" ")
  if (parts.length === 1) return { firstName: parts[0], lastName: "" }
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") }
}

export function extractFirstName(fullName: string, fallback = "there"): string {
  const { firstName, lastName } = splitFullName(fullName)
  if (!firstName) return fallback
  if (firstName.length === 1 && lastName) return `${firstName} ${lastName.split(" ")[0]}`
  return firstName
}

// Accepts:
// - ["a@b.com", "c@d.com"]
// - [{ email: "a@b.com", name: "Ada" }]
// - { recipients: [...] } or { emails: [...] }
export function parseAudienceJson(
  raw: unknown,
): { ok: true; recipients: Array<{ email: string; name: string }> } | { ok: false; error: string } {
  let list: unknown
  if (Array.isArray(raw)) {
    list = raw
  } else if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>
    if (Array.isArray(obj.recipients)) list = obj.recipients
    else if (Array.isArray(obj.emails)) list = obj.emails
    else if (Array.isArray(obj.contacts)) list = obj.contacts
    else return { ok: false, error: 'JSON must be an array or contain a "recipients" / "emails" array.' }
  } else {
    return { ok: false, error: 'JSON must be an array or contain a "recipients" / "emails" array.' }
  }

  const byEmail = new Map<string, string>()
  for (let i = 0; i < (list as unknown[]).length; i += 1) {
    const entry = (list as unknown[])[i]
    if (typeof entry === "string") {
      const email = normalizeEmail(entry)
      if (!isValidEmail(email)) {
        return { ok: false, error: `Entry ${i + 1} ("${entry}") is not a valid email address.` }
      }
      if (!byEmail.has(email)) byEmail.set(email, "")
      continue
    }
    if (!entry || typeof entry !== "object") {
      return { ok: false, error: `Entry ${i + 1} must be an email string or an object with an "email" field.` }
    }
    const item = entry as Record<string, unknown>
    const email = normalizeEmail(item.email)
    if (!isValidEmail(email)) {
      return { ok: false, error: `Entry ${i + 1} has an invalid email address.` }
    }
    const rawName =
      typeof item.name === "string"
        ? item.name
        : [item.firstName, item.lastName].filter((part) => typeof part === "string" && part.trim()).join(" ")
    const cleanName = rawName.trim().slice(0, 120)
    const existingName = byEmail.get(email)
    if (existingName === undefined || (!existingName && cleanName)) {
      byEmail.set(email, cleanName)
    }
  }

  return {
    ok: true,
    recipients: Array.from(byEmail.entries()).map(([email, name]) => ({ email, name })),
  }
}

// Strict segmentation priority prevents duplicate or irrelevant campaigns:
// 1. Confirmed buyers -> excluded from all marketing campaigns.
// 2. Alumni -> receive Alumni Exclusive Discount only.
// 3. Waitlist -> receive Waitlist Announcement (excluding paid buyers & alumni).
// 4. Cold list -> receive Cold Outreach (excluding paid buyers, alumni, waitlist & anyone already emailed).
export function computeCampaignAudiences(input: {
  alumni: AudienceContact[]
  waitlist: AudienceContact[]
  cold: AudienceContact[]
  paidEmails: string[]
  sentLogs: Pick<EmailSendLogRecord, "kind" | "recipientEmail" | "status" | "metadata">[]
}): Record<CampaignType, CampaignAudienceSummary> {
  const paidSet = new Set(input.paidEmails.map(normalizeEmail).filter(Boolean))
  const alumniSet = new Set(input.alumni.map((c) => normalizeEmail(c.email)).filter(Boolean))
  const waitlistSet = new Set(input.waitlist.map((c) => normalizeEmail(c.email)).filter(Boolean))

  const sentByKind: Record<EmailKind, Set<string>> = {
    post_payment: new Set(),
    alumni_christmas: new Set(),
    alumni_discount: new Set(),
    waitlist_open: new Set(),
    cold_outreach: new Set(),
  }
  const sentAnyMarketing = new Set<string>()

  for (const log of input.sentLogs) {
    if (log.status !== "sent") continue
    if (log.metadata && log.metadata.isTest === true) continue
    const email = normalizeEmail(log.recipientEmail)
    if (!email) continue
    if (sentByKind[log.kind]) {
      sentByKind[log.kind].add(email)
    }
    if (log.kind !== "post_payment" && log.kind !== "alumni_christmas") {
      sentAnyMarketing.add(email)
    }
  }

  function buildSummary(
    campaign: CampaignType,
    segment: AudienceSegment,
    contacts: AudienceContact[],
    evaluateExclusion: (email: string) => string | null,
  ): CampaignAudienceSummary {
    const seen = new Set<string>()
    const candidates: CampaignCandidate[] = []
    let eligibleCount = 0
    let excludedCount = 0
    let alreadySentCount = 0

    for (const contact of contacts) {
      const email = normalizeEmail(contact.email)
      if (!email || seen.has(email)) continue
      seen.add(email)

      const reason = evaluateExclusion(email)
      if (reason === null) {
        eligibleCount += 1
        candidates.push({ email, name: contact.name, eligible: true, exclusionReason: null })
      } else {
        excludedCount += 1
        if (reason.startsWith("Already sent")) alreadySentCount += 1
        candidates.push({ email, name: contact.name, eligible: false, exclusionReason: reason })
      }
    }

    return {
      campaign,
      segment,
      totalInSegment: candidates.length,
      eligibleCount,
      excludedCount,
      alreadySentCount,
      candidates,
    }
  }

  const alumniSummary = buildSummary("alumni_discount", "alumni", input.alumni, (email) => {
    if (paidSet.has(email)) return "Already registered (paid)"
    if (sentByKind.alumni_discount.has(email)) return "Already sent Alumni Discount campaign"
    return null
  })

  const waitlistSummary = buildSummary("waitlist_open", "waitlist", input.waitlist, (email) => {
    if (paidSet.has(email)) return "Already registered (paid)"
    if (alumniSet.has(email)) return "In Alumni segment (receives exclusive alumni offer instead)"
    if (sentByKind.waitlist_open.has(email)) return "Already sent Waitlist Announcement"
    if (sentByKind.alumni_discount.has(email)) return "Already sent Alumni Discount campaign"
    return null
  })

  const coldSummary = buildSummary("cold_outreach", "cold", input.cold, (email) => {
    if (paidSet.has(email)) return "Already registered (paid)"
    if (alumniSet.has(email)) return "In Alumni segment"
    if (waitlistSet.has(email)) return "In Waitlist segment"
    if (sentByKind.cold_outreach.has(email)) return "Already sent Cold Outreach campaign"
    if (sentAnyMarketing.has(email)) return "Already emailed in another campaign"
    return null
  })

  return {
    alumni_discount: alumniSummary,
    waitlist_open: waitlistSummary,
    cold_outreach: coldSummary,
  }
}

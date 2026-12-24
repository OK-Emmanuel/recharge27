import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import {
  ALUMNI_TIER_DISCOUNTS,
  buildAlumniClaimUrl,
  createAlumniClaimToken,
  verifyAlumniClaimToken,
} from "../lib/alumni-claim.ts"
import { evaluateDiscountCode } from "../lib/discount-codes.ts"
import {
  computeCampaignAudiences,
  parseAudienceJson,
} from "../lib/email-campaigns.ts"
import { DEFAULT_EMAIL_FROM, DEFAULT_EMAIL_REPLY_TO } from "../lib/sendgrid.ts"

test("alumni tier discounts match 50% Standard, 30% VIP, 30% Couples and signed claim tokens verify cleanly", () => {
  assert.deepEqual(ALUMNI_TIER_DISCOUNTS, { standard: 50, vip: 30, couples: 30 })

  const secret = "test-signing-secret-1234567890"
  const token = createAlumniClaimToken(
    { email: "OluwaferanmiAdedo@gmail.com", name: "Adedo Segun" },
    { secret, ttlDays: 30 },
  )
  const verified = verifyAlumniClaimToken(token, { secret })
  assert.equal(verified.ok, true)
  if (verified.ok) {
    assert.equal(verified.payload.email, "oluwaferanmiadedo@gmail.com")
    assert.equal(verified.payload.name, "Adedo Segun")
  }

  // Tampered token must be rejected
  assert.equal(verifyAlumniClaimToken(`${token}x`, { secret }).ok, false)
  // Expired token must be rejected
  const expired = createAlumniClaimToken({ email: "a@b.com" }, { secret, ttlDays: -1 })
  assert.equal(verifyAlumniClaimToken(expired, { secret }).ok, false)

  const url = buildAlumniClaimUrl("https://wealthlab.com.ng/", token, "standard")
  assert.ok(url.startsWith("https://wealthlab.com.ng/claim?"))
  assert.ok(url.includes("tier=standard"))
})

test("tier-locked and email-locked alumni discount codes reject wrong tier or wrong email", () => {
  const code = {
    code: "ALUM-7K4M9P",
    discountPercent: 50,
    status: "active",
    maxUses: 1,
    usesCount: 0,
    note: "Alumni standard 50%",
    allowedTier: "standard",
    assignedEmail: "oluwaferanmiadedo@gmail.com",
    usedBy: null,
    usedAt: null,
    usedReference: null,
    paymentConfirmedAt: null,
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
    createdBy: "alumni-campaign",
  }

  assert.equal(
    evaluateDiscountCode(code, { tierId: "standard", email: "OLUWAFERANMIADEDO@gmail.com" }).ok,
    true,
  )

  const wrongTier = evaluateDiscountCode(code, { tierId: "vip", email: "oluwaferanmiadedo@gmail.com" })
  assert.equal(wrongTier.ok, false)
  if (!wrongTier.ok) assert.equal(wrongTier.reason, "wrong_tier")

  const wrongEmail = evaluateDiscountCode(code, { tierId: "standard", email: "other@example.com" })
  assert.equal(wrongEmail.ok, false)
  if (!wrongEmail.ok) assert.equal(wrongEmail.reason, "wrong_email")
})

test("audience JSON parser accepts string arrays, object arrays, and wrapped documents", () => {
  const fromStrings = parseAudienceJson(["A@Example.com", "b@example.com", "a@example.com"])
  assert.equal(fromStrings.ok, true)
  if (fromStrings.ok) {
    assert.deepEqual(fromStrings.recipients, [
      { email: "a@example.com", name: "" },
      { email: "b@example.com", name: "" },
    ])
  }

  const fromObjects = parseAudienceJson({
    recipients: [{ email: "ada@example.com", firstName: "Ada", lastName: "Obi" }],
  })
  assert.equal(fromObjects.ok, true)
  if (fromObjects.ok) {
    assert.deepEqual(fromObjects.recipients, [{ email: "ada@example.com", name: "Ada Obi" }])
  }

  assert.equal(parseAudienceJson(["not-an-email"]).ok, false)
})

test("campaign segmentation deduplicates overlapping alumni/waitlist/cold contacts and excludes paid buyers", () => {
  const alumniSeed = JSON.parse(
    readFileSync(path.join(process.cwd(), "data", "alumni-2026.json"), "utf8"),
  )
  const waitlistSeed = JSON.parse(
    readFileSync(path.join(process.cwd(), "data", "waitlist.json"), "utf8"),
  )

  const alumniParsed = parseAudienceJson(alumniSeed)
  const waitlistParsed = parseAudienceJson(waitlistSeed)
  assert.equal(alumniParsed.ok, true)
  assert.equal(waitlistParsed.ok, true)
  if (!alumniParsed.ok || !waitlistParsed.ok) return

  assert.equal(alumniParsed.recipients.length, 13)
  assert.equal(waitlistParsed.recipients.length, 2)

  const now = "2026-12-24T00:00:00.000Z"
  const campaigns = computeCampaignAudiences({
    alumni: alumniParsed.recipients.map((r) => ({ ...r, segment: "alumni", createdAt: now })),
    waitlist: waitlistParsed.recipients.map((r) => ({ ...r, segment: "waitlist", createdAt: now })),
    cold: [
      { email: "cold1@example.com", name: "Cold One", segment: "cold", createdAt: now },
      { email: "ajayikehinde702@gmail.com", name: "Dup Waitlist", segment: "cold", createdAt: now },
      { email: "olawuniemmanuelk@gmail.com", name: "Dup Alumni", segment: "cold", createdAt: now },
      { email: "paid@example.com", name: "Paid Buyer", segment: "cold", createdAt: now },
    ],
    paidEmails: ["joyisrael04@gmail.com", "paid@example.com"],
    sentLogs: [
      // Test send should NEVER exclude a real recipient
      {
        kind: "alumni_discount",
        recipientEmail: "oluwaferanmiadedo@gmail.com",
        status: "sent",
        metadata: { isTest: true },
      },
      // Real send excludes recipient from receiving it twice
      {
        kind: "alumni_discount",
        recipientEmail: "sylasadesuyi2021@gmail.com",
        status: "sent",
        metadata: {},
      },
    ],
  })

  // Alumni: 13 total - 1 paid (joyisrael04) - 1 already sent (sylas) = 11 eligible; test send still eligible!
  assert.equal(campaigns.alumni_discount.eligibleCount, 11)
  assert.equal(
    campaigns.alumni_discount.candidates.find((c) => c.email === "oluwaferanmiadedo@gmail.com")?.eligible,
    true,
  )

  // Waitlist: sdamiloladaniel@gmail.com is in Alumni so automatically excluded; only ajayikehinde702@gmail.com eligible!
  assert.equal(campaigns.waitlist_open.eligibleCount, 1)
  assert.equal(
    campaigns.waitlist_open.candidates.find((c) => c.email === "ajayikehinde702@gmail.com")?.eligible,
    true,
  )
  assert.equal(
    campaigns.waitlist_open.candidates.find((c) => c.email === "sdamiloladaniel@gmail.com")?.eligible,
    false,
  )

  // Cold: only cold1@example.com eligible (waitlist, alumni, and paid all excluded)
  assert.equal(campaigns.cold_outreach.eligibleCount, 1)
  assert.equal(
    campaigns.cold_outreach.candidates.find((c) => c.email === "cold1@example.com")?.eligible,
    true,
  )
})

test("sender defaults use noreply@wealthlab.com.ng and wealthlab@techifice.com and templates omit Paystack copy", () => {
  assert.equal(DEFAULT_EMAIL_FROM, "noreply@wealthlab.com.ng")
  assert.equal(DEFAULT_EMAIL_REPLY_TO, "wealthlab@techifice.com")

  const templateSource = readFileSync(path.join(process.cwd(), "lib", "email-templates.ts"), "utf8")
  assert.equal(/paystack/i.test(templateSource), false, "Email templates must not mention Paystack")
  assert.equal(/wealthlab@techifice\.com|DEFAULT_EMAIL_REPLY_TO/.test(templateSource), true)
})

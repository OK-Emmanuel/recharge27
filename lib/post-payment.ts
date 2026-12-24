import { confirmDiscountCodePayment } from "@/lib/discount-codes-store"
import {
  claimConfirmationEmailSend,
  finalizeConfirmationEmailSend,
  logEmailSend,
  recordConfirmedPayment,
  releaseConfirmationEmailClaim,
} from "@/lib/email-store"
import { renderPostPaymentEmail } from "@/lib/email-templates"
import { sendSendGridEmail } from "@/lib/sendgrid"
import { site } from "@/lib/site"

export interface PaystackChargeData {
  reference: string
  amountKobo: number
  paidAt?: string | null
  customerEmail?: string | null
  metadata?: Record<string, unknown> | null
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback
}

function asNumber(value: unknown, fallback = 0): number {
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

// Idempotently records a confirmed payment, finalizes any discount code redemption,
// and sends the Post-Payment Confirmation Email once per Paystack reference.
export async function handleConfirmedPayment(data: PaystackChargeData): Promise<{
  recorded: boolean
  emailSent: boolean
  alreadyEmailed: boolean
  error?: string
}> {
  const metadata = (data.metadata && typeof data.metadata === "object" ? data.metadata : {}) as Record<string, unknown>
  const email = (asString(data.customerEmail) || asString(metadata.email)).toLowerCase()
  const firstName = asString(metadata.firstName)
  const lastName = asString(metadata.lastName)
  const phone = asString(metadata.phone)
  const tierName = asString(metadata.tierName, "Standard")
  const amountPaid = Math.round(data.amountKobo / 100)
  const isFlexiblePayment = metadata.isFlexiblePayment === true
  const fullPrice = asNumber(metadata.fullPrice, amountPaid)
  const balanceDue = isFlexiblePayment ? Math.max(0, asNumber(metadata.balanceDue, fullPrice - amountPaid)) : 0
  const discountCode = asString(metadata.discountCode) || null
  const discountPercent = metadata.discountPercent != null ? asNumber(metadata.discountPercent, 0) || null : null
  const originalPrice = metadata.originalPrice != null ? asNumber(metadata.originalPrice, 0) || null : null
  const paidAt = asString(data.paidAt) || new Date().toISOString()

  if (discountCode) {
    await confirmDiscountCodePayment(discountCode, data.reference).catch((error: unknown) => {
      console.error("Failed to confirm discount code payment:", error)
    })
  }

  if (!email) {
    return { recorded: false, emailSent: false, alreadyEmailed: false, error: "Missing recipient email." }
  }

  const { alreadyEmailed } = await recordConfirmedPayment({
    reference: data.reference,
    email,
    firstName,
    lastName,
    phone,
    tierName,
    amountPaid,
    fullPrice,
    balanceDue,
    isFlexiblePayment,
    discountCode,
    discountPercent,
    originalPrice,
    paidAt,
  })

  if (alreadyEmailed) {
    return { recorded: true, emailSent: false, alreadyEmailed: true }
  }

  const claimed = await claimConfirmationEmailSend(data.reference)
  if (!claimed) {
    return { recorded: true, emailSent: false, alreadyEmailed: true }
  }

  const rendered = renderPostPaymentEmail({
    firstName,
    lastName,
    email,
    tierName,
    amountPaid,
    fullPrice,
    balanceDue,
    isFlexiblePayment,
    reference: data.reference,
    confirmedAt: paidAt,
    discountCode,
    discountPercent,
    originalPrice,
    siteUrl: site.url,
  })

  const sent = await sendSendGridEmail({
    to: email,
    toName: `${firstName} ${lastName}`.trim() || undefined,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    categories: ["wealthlab-2027", "post-payment-confirmation"],
    customArgs: {
      email_kind: "post_payment",
      reference: data.reference,
      tier: tierName,
    },
  })

  if (!sent.ok) {
    await releaseConfirmationEmailClaim(data.reference).catch((err: unknown) => {
      console.error("Failed to release confirmation email claim:", err)
    })
    await logEmailSend({
      kind: "post_payment",
      recipientEmail: email,
      recipientName: `${firstName} ${lastName}`.trim(),
      subject: rendered.subject,
      status: "failed",
      errorMessage: sent.error,
      metadata: { reference: data.reference, tierName, amountPaid },
    }).catch(() => undefined)
    return { recorded: true, emailSent: false, alreadyEmailed: false, error: sent.error }
  }

  await finalizeConfirmationEmailSend(data.reference, sent.messageId).catch(() => undefined)
  await logEmailSend({
    kind: "post_payment",
    recipientEmail: email,
    recipientName: `${firstName} ${lastName}`.trim(),
    subject: rendered.subject,
    status: "sent",
    providerMessageId: sent.messageId,
    metadata: { reference: data.reference, tierName, amountPaid },
  }).catch(() => undefined)

  return { recorded: true, emailSent: true, alreadyEmailed: false }
}

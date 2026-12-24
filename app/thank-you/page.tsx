import { redirect } from "next/navigation"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { ThankYouView, type VerifiedPaymentSummary } from "@/components/thank-you-view"
import { getConfirmedPaymentByReference } from "@/lib/email-store"
import { handleConfirmedPayment } from "@/lib/post-payment"

export const dynamic = "force-dynamic"
export const metadata = {
  title: "Seat Confirmed | Wealth Lab 2027",
  robots: { index: false, follow: false },
}

const REFERENCE_PATTERN = /^[A-Za-z0-9_-]{6,120}$/

async function verifyAndLoadPayment(reference: string): Promise<VerifiedPaymentSummary | null> {
  // Fast path: already verified via Paystack webhook or a previous visit with this reference.
  const existing = await getConfirmedPaymentByReference(reference).catch(() => null)
  if (existing) {
    return {
      reference: existing.reference,
      firstName: existing.firstName,
      lastName: existing.lastName,
      email: existing.email,
      tierName: existing.tierName,
      amountPaid: existing.amountPaid,
      balanceDue: existing.balanceDue,
      isFlexiblePayment: existing.isFlexiblePayment,
    }
  }

  // Otherwise verify directly with Paystack so unverified/direct visits cannot access this page.
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim()
  if (!secret) return null

  try {
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${secret}` },
      cache: "no-store",
    })
    const payload = (await response.json()) as {
      status?: boolean
      data?: {
        status?: string
        reference?: string
        amount?: number
        paid_at?: string
        customer?: { email?: string }
        metadata?: Record<string, unknown>
      }
    }

    if (!response.ok || !payload.status || payload.data?.status !== "success") {
      return null
    }

    const confirmedRef = String(payload.data.reference || reference)
    const amountKobo = Number(payload.data.amount ?? 0)
    const metadata = (payload.data.metadata && typeof payload.data.metadata === "object"
      ? payload.data.metadata
      : {}) as Record<string, unknown>

    await handleConfirmedPayment({
      reference: confirmedRef,
      amountKobo,
      paidAt: payload.data.paid_at,
      customerEmail: payload.data.customer?.email,
      metadata,
    }).catch((error: unknown) => {
      console.error("Failed to finalize payment confirmation on thank-you page:", error)
    })

    const amountPaid = Math.round(amountKobo / 100)
    const isFlexiblePayment = metadata.isFlexiblePayment === true
    const fullPrice = Number.isFinite(Number(metadata.fullPrice)) ? Number(metadata.fullPrice) : amountPaid
    const balanceDue = isFlexiblePayment
      ? Math.max(0, Number.isFinite(Number(metadata.balanceDue)) ? Number(metadata.balanceDue) : fullPrice - amountPaid)
      : 0

    return {
      reference: confirmedRef,
      firstName: typeof metadata.firstName === "string" ? metadata.firstName.trim() : "",
      lastName: typeof metadata.lastName === "string" ? metadata.lastName.trim() : "",
      email: String(payload.data.customer?.email || metadata.email || "").trim().toLowerCase(),
      tierName: typeof metadata.tierName === "string" && metadata.tierName.trim() ? metadata.tierName.trim() : "Standard",
      amountPaid,
      balanceDue,
      isFlexiblePayment,
    }
  } catch (error: unknown) {
    console.error("Paystack reference verification failed:", error)
    return null
  }
}

export default async function ThankYouPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string; trxref?: string }>
}) {
  const params = await searchParams
  const reference = (params.reference || params.trxref || "").trim()

  if (!reference || !REFERENCE_PATTERN.test(reference)) {
    redirect("/#tickets")
  }

  const payment = await verifyAndLoadPayment(reference)
  if (!payment) {
    redirect("/#tickets")
  }

  return (
    <>
      <SiteHeader />
      <main className="atmosphere relative isolate overflow-hidden">
        <ThankYouView payment={payment} />
      </main>
      <SiteFooter />
    </>
  )
}

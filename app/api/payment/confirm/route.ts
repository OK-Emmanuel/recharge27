import { NextRequest, NextResponse } from "next/server"
import { handleConfirmedPayment } from "@/lib/post-payment"

const REFERENCE_PATTERN = /^[A-Za-z0-9_-]{6,120}$/

// Verifies a Paystack redirect reference on /thank-you and idempotently triggers the
// Post-Payment Confirmation Email so confirmation works immediately even before webhook arrival.
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as { reference?: unknown } | null
    const reference = typeof body?.reference === "string" ? body.reference.trim() : ""
    if (!reference || !REFERENCE_PATTERN.test(reference)) {
      return NextResponse.json({ ok: false, error: "Invalid reference." }, { status: 400 })
    }

    const secret = process.env.PAYSTACK_SECRET_KEY?.trim()
    if (!secret) {
      return NextResponse.json({ ok: false, error: "Payment service not configured." }, { status: 500 })
    }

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
      return NextResponse.json({ ok: false, confirmed: false }, { status: 200 })
    }

    const outcome = await handleConfirmedPayment({
      reference: String(payload.data.reference || reference),
      amountKobo: Number(payload.data.amount ?? 0),
      paidAt: payload.data.paid_at,
      customerEmail: payload.data.customer?.email,
      metadata: payload.data.metadata,
    })

    return NextResponse.json({
      ok: true,
      confirmed: true,
      emailSent: outcome.emailSent,
      alreadyEmailed: outcome.alreadyEmailed,
    })
  } catch (error: unknown) {
    console.error("Payment confirmation check failed:", error)
    return NextResponse.json({ ok: false, error: "Unable to confirm payment." }, { status: 500 })
  }
}

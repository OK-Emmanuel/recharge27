import { NextRequest, NextResponse } from "next/server"
import crypto from "node:crypto"
import { handleConfirmedPayment } from "@/lib/post-payment"

export async function POST(request: NextRequest) {
  try {
    const secret = process.env.PAYSTACK_SECRET_KEY
    if (!secret) return NextResponse.json({ error: "Payment service not configured" }, { status: 500 })

    const body = await request.text()
    const signature = request.headers.get("x-paystack-signature") ?? ""
    const hash = crypto.createHmac("sha512", secret).update(body).digest("hex")

    const valid =
      hash.length === signature.length && crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(signature))
    if (!valid) {
      console.error("Invalid webhook signature")
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }

    const event = JSON.parse(body)

    if (event.event === "charge.success") {
      const outcome = await handleConfirmedPayment({
        reference: String(event.data.reference ?? ""),
        amountKobo: Number(event.data.amount ?? 0),
        paidAt: event.data.paid_at,
        customerEmail: event.data.customer?.email,
        metadata: event.data.metadata,
      }).catch((confirmError: unknown) => {
        console.error("Post-payment processing error:", confirmError)
        return null
      })

      console.log("PAYMENT SUCCESSFUL:", {
        reference: event.data.reference,
        status: event.data.status === "success" ? "successful" : "failed",
        tierName: event.data.metadata?.tierName,
        discountCode: event.data.metadata?.discountCode,
        amount: event.data.amount / 100, // from kobo
        paidAt: event.data.paid_at,
        confirmationEmailSent: outcome?.emailSent ?? false,
      })
    }

    return NextResponse.json({ message: "Webhook processed" })
  } catch (error: unknown) {
    console.error("Webhook processing error:", error)
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 })
  }
}

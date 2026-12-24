import { NextRequest, NextResponse } from "next/server"
import { evaluateDiscountCode, normalizeDiscountCode } from "@/lib/discount-codes"
import {
  attachDiscountCodeReference,
  claimDiscountCode,
  getDiscountCode,
  releaseDiscountCodeClaim,
} from "@/lib/discount-codes-store"
import { sendRegistrationNotification } from "@/lib/notifications"
import { checkPayment, findTicket, type AppliedDiscount } from "@/lib/tickets"
import { site } from "@/lib/site"

const text = (value: unknown, max = 120) => (typeof value === "string" ? value.trim().slice(0, max) : "")

function resolveCallbackBaseUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "")
  const isLocalOrPlaceholder =
    !configured ||
    configured.includes("localhost") ||
    configured.includes("127.0.0.1") ||
    configured.includes("wealthlab.example")

  if (!isLocalOrPlaceholder) return configured

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https"
  if (forwardedHost && !forwardedHost.includes("localhost") && !forwardedHost.includes("127.0.0.1")) {
    return `${forwardedProto}://${forwardedHost}`.replace(/\/+$/, "")
  }

  const requestOrigin = request.nextUrl.origin.replace(/\/+$/, "")
  if (requestOrigin && !requestOrigin.includes("wealthlab.example")) {
    return requestOrigin
  }
  return site.url
}

export async function POST(request: NextRequest) {
  let claimedCode: string | null = null
  let claimedBy = ""

  try {
    const body = await request.json()
    const email = text(body.email, 254)
    const firstName = text(body.firstName)
    const lastName = text(body.lastName)
    const phone = text(body.phone, 30)
    const rawDiscountCode = normalizeDiscountCode(text(body.discountCode, 40))
    const isFlexiblePayment = body.isFlexiblePayment === true

    if (!email || !firstName || !lastName || !body.amount) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    const requestedTicket = findTicket(body.tierName)
    let verifiedDiscount: AppliedDiscount | null = null
    if (rawDiscountCode) {
      const existing = await getDiscountCode(rawDiscountCode)
      const evaluation = evaluateDiscountCode(existing, {
        tierId: requestedTicket?.id ?? null,
        email,
      })
      if (!evaluation.ok) {
        return NextResponse.json({ error: evaluation.error }, { status: 400 })
      }
      verifiedDiscount = {
        code: evaluation.record.code,
        discountPercent: evaluation.record.discountPercent,
      }
    }

    // Prices come from the server-side catalogue and verified discount record; browser amounts are validated against them.
    const check = checkPayment({
      tierName: body.tierName,
      amount: body.amount,
      isFlexiblePayment,
      discount: verifiedDiscount,
    })
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 })
    const { ticket, effectivePrice: fullPrice, originalPrice } = check
    const amount = Number(body.amount)

    if (!process.env.PAYSTACK_SECRET_KEY) {
      console.error("PAYSTACK_SECRET_KEY is not configured")
      return NextResponse.json({ error: "Payment service not configured" }, { status: 500 })
    }

    // Atomically consume one use of the discount code right before initializing Paystack.
    if (verifiedDiscount) {
      claimedBy = `${firstName} ${lastName} <${email}>`
      const claim = await claimDiscountCode(verifiedDiscount.code, claimedBy, {
        tierId: ticket.id,
        email,
      })
      if (!claim.ok) {
        return NextResponse.json({ error: claim.error }, { status: 409 })
      }
      claimedCode = claim.record.code
    }

    const customFields: { display_name: string; variable_name: string; value: string }[] = [
      { display_name: "Tier", variable_name: "tier", value: ticket.name },
    ]
    const metadata: Record<string, unknown> = {
      tierName: ticket.name,
      firstName,
      lastName,
      phone: phone || "Not provided",
      custom_fields: customFields,
    }

    if (check.discountCode && check.discountPercent) {
      Object.assign(metadata, {
        discountCode: check.discountCode,
        discountPercent: check.discountPercent,
        originalPrice,
        discountedPrice: fullPrice,
      })
      customFields.push({
        display_name: "Discount Code",
        variable_name: "discount_code",
        value: `${check.discountCode} (${check.discountPercent}% off)`,
      })
    }

    if (isFlexiblePayment) {
      Object.assign(metadata, {
        isFlexiblePayment: true,
        fullPrice,
        partialAmount: amount,
        balanceDue: fullPrice - amount,
        paymentType: "Partial Payment",
      })
      customFields.push(
        { display_name: "Payment Type", variable_name: "payment_type", value: "Flexible/Partial Payment" },
        { display_name: "Full Price", variable_name: "full_price", value: `₦${fullPrice.toLocaleString("en-NG")}` },
        { display_name: "Balance Due", variable_name: "balance_due", value: `₦${(fullPrice - amount).toLocaleString("en-NG")}` },
      )
    }

    const callbackBaseUrl = resolveCallbackBaseUrl(request)

    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        amount: amount * 100, // kobo
        currency: "NGN",
        callback_url: `${callbackBaseUrl}/thank-you`,
        metadata,
      }),
    })

    const data = await response.json()
    if (!response.ok) {
      if (claimedCode) {
        await releaseDiscountCodeClaim(claimedCode, claimedBy).catch((releaseError: unknown) => {
          console.error("Failed to release claimed discount code:", releaseError)
        })
        claimedCode = null
      }
      console.error("Paystack error:", data)
      return NextResponse.json({ error: data.message || "Payment initialization failed" }, { status: response.status })
    }

    if (claimedCode && data?.data?.reference) {
      await attachDiscountCodeReference(claimedCode, String(data.data.reference)).catch((attachError: unknown) => {
        console.error("Failed to attach payment reference to discount code:", attachError)
      })
    }

    try {
      await sendRegistrationNotification({
        firstName,
        lastName,
        email,
        phone: phone || "Not provided",
        tierName: ticket.name,
        price: amount,
        reference: data.data.reference,
        status: "pending",
        isFlexiblePayment,
        fullPrice,
        balanceDue: fullPrice - amount,
        discountCode: check.discountCode,
        discountPercent: check.discountPercent,
        originalPrice,
      })
    } catch (notificationError: unknown) {
      console.error("Failed to send notification:", notificationError)
    }

    return NextResponse.json({
      authorization_url: data.data.authorization_url,
      access_code: data.data.access_code,
      reference: data.data.reference,
    })
  } catch (error: unknown) {
    if (claimedCode) {
      await releaseDiscountCodeClaim(claimedCode, claimedBy).catch((releaseError: unknown) => {
        console.error("Failed to release claimed discount code:", releaseError)
      })
    }
    console.error("Payment initialization error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

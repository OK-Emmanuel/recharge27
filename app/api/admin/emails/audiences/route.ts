import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getEmailStudioSnapshot } from "@/lib/email-admin"
import {
  isValidEmail,
  normalizeEmail,
  parseAudienceJson,
  splitFullName,
  type AudienceSegment,
} from "@/lib/email-campaigns"
import {
  recordConfirmedPayment,
  removeAudienceContact,
  upsertAudienceContacts,
} from "@/lib/email-store"

const headers = { "Cache-Control": "no-store" }

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin")
  if (!origin) return true
  return origin === new URL(request.url).origin
}

function isSegment(value: unknown): value is AudienceSegment {
  return value === "alumni" || value === "waitlist" || value === "cold"
}

export async function POST(request: Request) {
  const session = await auth()
  if (session?.user?.role !== "admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers })
  }
  if (!sameOrigin(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin" }, { status: 403, headers })
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400, headers })
  }

  try {
    const origin = new URL(request.url).origin
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || origin

    // Allow recording an offline/manual paid buyer so they are automatically excluded from marketing.
    if (body.segment === "paid") {
      const email = normalizeEmail(body.email)
      if (!isValidEmail(email)) {
        return NextResponse.json({ ok: false, error: "Enter a valid buyer email address." }, { status: 400, headers })
      }
      const name = typeof body.name === "string" ? body.name.trim() : ""
      const { firstName, lastName } = splitFullName(name)
      const tierName = typeof body.tierName === "string" && body.tierName.trim() ? body.tierName.trim() : "Standard"
      const reference = `MANUAL-${Date.now()}`
      await recordConfirmedPayment({
        reference,
        email,
        firstName,
        lastName,
        phone: "",
        tierName,
        amountPaid: 0,
        fullPrice: 0,
        balanceDue: 0,
        isFlexiblePayment: false,
        discountCode: null,
        discountPercent: null,
        originalPrice: null,
        paidAt: new Date().toISOString(),
      })
      const snapshot = await getEmailStudioSnapshot(siteUrl)
      return NextResponse.json({ ok: true, snapshot }, { headers })
    }

    if (!isSegment(body.segment)) {
      return NextResponse.json({ ok: false, error: "Invalid audience segment." }, { status: 400, headers })
    }

    if ("importJson" in body) {
      const mode = body.mode === "replace" ? "replace" : "merge"
      const parsed = parseAudienceJson(body.importJson)
      if (!parsed.ok) {
        return NextResponse.json({ ok: false, error: parsed.error }, { status: 400, headers })
      }
      await upsertAudienceContacts(body.segment, parsed.recipients, mode)
      const snapshot = await getEmailStudioSnapshot(siteUrl)
      return NextResponse.json({ ok: true, importedCount: parsed.recipients.length, snapshot }, { headers })
    }

    const email = normalizeEmail(body.email)
    if (!isValidEmail(email)) {
      return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400, headers })
    }
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : ""
    await upsertAudienceContacts(body.segment, [{ email, name }], "merge")
    const snapshot = await getEmailStudioSnapshot(siteUrl)
    return NextResponse.json({ ok: true, snapshot }, { status: 201, headers })
  } catch (error: unknown) {
    console.error("Failed to update email audience:", error)
    return NextResponse.json({ ok: false, error: "Could not save audience changes." }, { status: 500, headers })
  }
}

export async function DELETE(request: Request) {
  const session = await auth()
  if (session?.user?.role !== "admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers })
  }
  if (!sameOrigin(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin" }, { status: 403, headers })
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400, headers })
  }

  if (!isSegment(body.segment) || !isValidEmail(body.email)) {
    return NextResponse.json({ ok: false, error: "Valid segment and email are required." }, { status: 400, headers })
  }

  try {
    await removeAudienceContact(body.segment, String(body.email))
    const origin = new URL(request.url).origin
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || origin
    const snapshot = await getEmailStudioSnapshot(siteUrl)
    return NextResponse.json({ ok: true, snapshot }, { headers })
  } catch (error: unknown) {
    console.error("Failed to remove audience contact:", error)
    return NextResponse.json({ ok: false, error: "Could not remove contact." }, { status: 500, headers })
  }
}

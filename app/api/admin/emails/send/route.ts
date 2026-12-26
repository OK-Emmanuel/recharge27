import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { buildAlumniClaimUrl, createAlumniClaimToken } from "@/lib/alumni-claim"
import { getEmailStudioSnapshot } from "@/lib/email-admin"
import {
  isValidEmail,
  normalizeEmail,
  type CampaignType,
  type EmailKind,
} from "@/lib/email-campaigns"
import { logEmailSend, saveAlumniClaimToken } from "@/lib/email-store"
import {
  renderAlumniChristmasEmail,
  renderAlumniDiscountEmail,
  renderColdOutreachEmail,
  renderPostPaymentEmail,
  renderWaitlistAnnouncementEmail,
  type RenderedEmail,
} from "@/lib/email-templates"
import { sendSendGridEmail } from "@/lib/sendgrid"

const headers = { "Cache-Control": "no-store" }

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin")
  if (!origin) return true
  return origin === new URL(request.url).origin
}

function isCampaignType(value: unknown): value is CampaignType {
  return value === "alumni_discount" || value === "waitlist_open" || value === "cold_outreach"
}

function isEmailKind(value: unknown): value is EmailKind {
  return value === "post_payment" || value === "alumni_christmas" || isCampaignType(value)
}

async function buildCampaignEmail(
  campaign: CampaignType,
  recipient: { email: string; name: string },
  siteUrl: string,
): Promise<RenderedEmail> {
  if (campaign === "alumni_discount") {
    const token = createAlumniClaimToken({ email: recipient.email, name: recipient.name })
    await saveAlumniClaimToken({ token, email: recipient.email, name: recipient.name }).catch((err: unknown) => {
      console.error("Failed to persist alumni claim token:", err)
    })
    return renderAlumniDiscountEmail({
      name: recipient.name,
      email: recipient.email,
      claimUrls: {
        standard: buildAlumniClaimUrl(siteUrl, token, "standard"),
        vip: buildAlumniClaimUrl(siteUrl, token, "vip"),
        couples: buildAlumniClaimUrl(siteUrl, token, "couples"),
      },
      siteUrl,
    })
  }
  if (campaign === "waitlist_open") {
    return renderWaitlistAnnouncementEmail({
      name: recipient.name,
      email: recipient.email,
      siteUrl,
    })
  }
  return renderColdOutreachEmail({
    name: recipient.name,
    email: recipient.email,
    siteUrl,
  })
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

  const origin = new URL(request.url).origin
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || origin).replace(/\/+$/, "")

  // Mode 1: Send a test email of any template to a single address.
  if (body.mode === "test") {
    const kind = body.kind
    const testEmail = normalizeEmail(body.email)
    const testName = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "Test Recipient"
    if (!isEmailKind(kind)) {
      return NextResponse.json({ ok: false, error: "Invalid template type." }, { status: 400, headers })
    }
    if (!isValidEmail(testEmail)) {
      return NextResponse.json({ ok: false, error: "Enter a valid test email address." }, { status: 400, headers })
    }

    const rendered =
      kind === "post_payment"
        ? renderPostPaymentEmail({
            firstName: testName.split(" ")[0] || "Test",
            lastName: testName.split(" ").slice(1).join(" "),
            email: testEmail,
            tierName: typeof body.tierName === "string" ? body.tierName : "VIP",
            amountPaid: 200000,
            fullPrice: 200000,
            balanceDue: 0,
            isFlexiblePayment: false,
            reference: `TEST-${Date.now().toString().slice(-6)}`,
            siteUrl,
          })
        : kind === "alumni_christmas"
          ? renderAlumniChristmasEmail({
              name: testName,
              email: testEmail,
              siteUrl,
            })
          : await buildCampaignEmail(kind, { email: testEmail, name: testName }, siteUrl)

    const result = await sendSendGridEmail({
      to: testEmail,
      toName: testName || undefined,
      subject: `[Test] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
      categories: ["wealthlab-2027", "test-send", kind],
      customArgs: { email_kind: kind, is_test: "true" },
    })

    await logEmailSend({
      kind,
      recipientEmail: testEmail,
      recipientName: testName,
      subject: `[Test] ${rendered.subject}`,
      status: result.ok ? "sent" : "failed",
      providerMessageId: result.ok ? result.messageId : null,
      errorMessage: result.ok ? null : result.error,
      metadata: { isTest: true, sentBy: session.user?.email ?? "admin" },
    })

    const snapshot = await getEmailStudioSnapshot(siteUrl)
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error, snapshot }, { status: 502, headers })
    }
    return NextResponse.json({ ok: true, messageId: result.messageId, snapshot }, { headers })
  }

  // Mode 2: Send a deduplicated marketing campaign to all eligible recipients in that segment.
  if (body.mode === "campaign") {
    const campaign = body.campaign
    if (!isCampaignType(campaign)) {
      return NextResponse.json({ ok: false, error: "Invalid campaign type." }, { status: 400, headers })
    }

    const before = await getEmailStudioSnapshot(siteUrl)
    const summary = before.campaigns[campaign]
    const eligible = summary.candidates.filter((candidate) => candidate.eligible)

    if (eligible.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "There are no eligible recipients remaining for this campaign.",
          snapshot: before,
        },
        { status: 400, headers },
      )
    }

    let sent = 0
    let failed = 0
    const errors: Array<{ email: string; error: string }> = []

    for (const recipient of eligible) {
      const rendered = await buildCampaignEmail(campaign, recipient, siteUrl)
      const outcome = await sendSendGridEmail({
        to: recipient.email,
        toName: recipient.name || undefined,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        categories: ["wealthlab-2027", campaign],
        customArgs: { email_kind: campaign },
      })

      await logEmailSend({
        kind: campaign,
        recipientEmail: recipient.email,
        recipientName: recipient.name,
        subject: rendered.subject,
        status: outcome.ok ? "sent" : "failed",
        providerMessageId: outcome.ok ? outcome.messageId : null,
        errorMessage: outcome.ok ? null : outcome.error,
        metadata: { sentBy: session.user?.email ?? "admin" },
      })

      if (outcome.ok) {
        sent += 1
      } else {
        failed += 1
        errors.push({ email: recipient.email, error: outcome.error })
      }
    }

    const snapshot = await getEmailStudioSnapshot(siteUrl)
    return NextResponse.json(
      {
        ok: failed === 0,
        sent,
        failed,
        skipped: summary.excludedCount,
        errors,
        snapshot,
      },
      { status: failed > 0 && sent === 0 ? 502 : 200, headers },
    )
  }

  return NextResponse.json({ ok: false, error: "Unsupported send mode." }, { status: 400, headers })
}

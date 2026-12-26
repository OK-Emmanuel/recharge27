import { DEFAULT_EMAIL_REPLY_TO } from "./sendgrid"
import { extractFirstName } from "./email-campaigns"
import { ALUMNI_TIER_DISCOUNTS } from "./alumni-claim"

export interface RenderedEmail {
  subject: string
  preheader: string
  html: string
  text: string
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function formatNgnHtml(amount: number): string {
  return `&#8358;${Math.round(amount).toLocaleString("en-NG")}`
}

function formatNgnPlain(amount: number): string {
  return `₦${Math.round(amount).toLocaleString("en-NG")}`
}

function supportEmail(): string {
  return process.env.EMAIL_REPLY_TO?.trim() || DEFAULT_EMAIL_REPLY_TO
}

function cleanSiteUrl(siteUrl: string): string {
  return siteUrl.replace(/\/+$/, "")
}

function wrapEmailLayout(params: {
  preheader: string
  eyebrow: string
  badgeHtml?: string
  bodyHtml: string
  footerNote: string
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Wealth Lab 2027</title>
</head>
<body style="margin:0;padding:0;background-color:#0f0d1e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${escapeHtml(params.preheader)}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0f0d1e;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background-color:#15142b;border:1px solid #2f2b4a;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="height:3px;background:linear-gradient(90deg,#5145b8,#dc1dda,#fef0c3);"></td>
          </tr>
          <tr>
            <td style="padding:36px 32px 16px 32px;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:16px;letter-spacing:0.32em;text-transform:uppercase;color:#f6f5ff;">
                WEALTH LAB
              </div>
              <div style="margin-top:6px;font-size:11px;letter-spacing:0.26em;text-transform:uppercase;color:#ed8aeb;">
                ${escapeHtml(params.eyebrow)}
              </div>
              ${params.badgeHtml ? `<div style="margin-top:20px;">${params.badgeHtml}</div>` : ""}
            </td>
          </tr>
          ${params.bodyHtml}
          <tr>
            <td style="padding:22px 32px;background-color:#0f0d1e;border-top:1px solid #2f2b4a;text-align:center;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:12px;letter-spacing:0.28em;text-transform:uppercase;color:#f6f5ff;">
                Wealth Lab 2027
              </div>
              <div style="margin-top:6px;font-size:11px;color:#8e88ad;line-height:1.55;">
                Ratio Fortunae &mdash; The Logic of Wealth.<br/>
                ${params.footerNote}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

// ============================================================================
// 1. POST-PAYMENT CONFIRMATION EMAIL
// ============================================================================

export interface PostPaymentEmailInput {
  firstName: string
  lastName: string
  email: string
  tierName: string
  amountPaid: number
  fullPrice: number
  balanceDue: number
  isFlexiblePayment: boolean
  reference: string
  confirmedAt?: string
  discountCode?: string | null
  discountPercent?: number | null
  originalPrice?: number | null
  siteUrl: string
}

function getTierCopy(tierName: string, contactEmail: string) {
  const key = tierName.trim().toLowerCase()
  if (key === "couples") {
    return {
      seats: "2 Confirmed Seats (Spouses)",
      summary:
        "Full attendance for both spouses across all three days (Day 1 virtual, Days 2 & 3 in-person), meals and refreshments, plus complimentary accommodation.",
      accommodationTitle: "Complimentary accommodation included",
      accommodationBody:
        "Your Couples pass includes complimentary accommodation at no extra cost. Our team will reach out privately with your room confirmation details.",
    }
  }
  if (key === "vip") {
    return {
      seats: "1 VIP Confirmed Seat",
      summary:
        "Every benefit Wealth Lab 2027 offers — full three-day attendance (Day 1 virtual, Days 2 & 3 in-person), all meals and refreshments, and complimentary accommodation.",
      accommodationTitle: "Complimentary VIP accommodation included",
      accommodationBody:
        "Your VIP pass includes complimentary accommodation at no extra cost. Our concierge team will confirm your check-in details privately ahead of arrival.",
    }
  }
  if (key === "team") {
    return {
      seats: "8 Confirmed Seats (Team)",
      summary:
        "Admission for your team of eight across all three days (Day 1 virtual, Days 2 & 3 in-person), with meals and refreshments for every team member.",
      accommodationTitle: "Team roster & accommodation assistance",
      accommodationBody: `Send an email to ${contactEmail} with the names and email addresses of your 8 team members so we can issue each person's private briefing. We can also arrange discounted group accommodation on request.`,
    }
  }
  return {
    seats: "1 Confirmed Seat",
    summary:
      "Full attendance across all three days (Day 1 virtual, Days 2 & 3 in-person) with meals and refreshments included.",
    accommodationTitle: "Accommodation assistance",
    accommodationBody: `Accommodation isn't bundled with the Standard ticket, but we arrange discounted hotel options near the venue. Send an email to ${contactEmail} and our team will help you book.`,
  }
}

export function renderPostPaymentEmail(input: PostPaymentEmailInput): RenderedEmail {
  const contact = supportEmail()
  const firstName = input.firstName.trim() || "there"
  const fullName = `${input.firstName} ${input.lastName}`.trim() || input.email
  const tierCopy = getTierCopy(input.tierName, contact)
  const isInstalment = input.isFlexiblePayment && input.balanceDue > 0
  const hasDiscount = Boolean(input.discountCode && input.discountPercent && input.originalPrice)
  const confirmedDate = new Date(input.confirmedAt || Date.now()).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })

  const subject = isInstalment
    ? `Seat reserved: Wealth Lab 2027 (${input.tierName} Ticket)`
    : `Confirmed: Your Wealth Lab 2027 access (${input.tierName} Ticket)`

  const preheader = isInstalment
    ? `Your commitment payment of ${formatNgnPlain(input.amountPaid)} is confirmed. Your ${input.tierName} seat is reserved.`
    : `Payment confirmed — your ${input.tierName} access for Wealth Lab 2027 (Ratio Fortunae) is valid and active.`

  const statusBadgeBg = isInstalment ? "#2b2416" : "#132920"
  const statusBadgeBorder = isInstalment ? "#8c6d23" : "#226b4e"
  const statusBadgeText = isInstalment ? "#fef0c3" : "#86efac"
  const statusBadgeLabel = isInstalment
    ? "SEAT RESERVED &middot; INSTALMENT ACTIVE"
    : "PAYMENT CONFIRMED &middot; ACCESS VALID"

  const badgeHtml = `<span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:${statusBadgeBg};border:1px solid ${statusBadgeBorder};font-size:10px;font-weight:600;letter-spacing:0.18em;color:${statusBadgeText};">${statusBadgeLabel}</span>`

  const discountRow =
    hasDiscount && input.discountCode && input.discountPercent
      ? `<tr>
          <td style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#cfc9e8;">Discount Applied</td>
          <td align="right" style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#fef0c3;font-weight:600;">
            ${input.discountPercent}% off &nbsp;<span style="font-family:monospace;font-size:12px;color:#ed8aeb;">${escapeHtml(input.discountCode)}</span>
          </td>
        </tr>`
      : ""

  const balanceRow = isInstalment
    ? `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#cfc9e8;">Balance Remaining</td>
        <td align="right" style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#fef0c3;font-weight:600;">
          ${formatNgnHtml(input.balanceDue)} <span style="font-weight:400;color:#cfc9e8;">(due before Day 1)</span>
        </td>
      </tr>`
    : ""

  const accommodationHtml = escapeHtml(tierCopy.accommodationBody).replace(
    escapeHtml(contact),
    `<a href="mailto:${escapeHtml(contact)}" style="color:#fef0c3;text-decoration:underline;">${escapeHtml(contact)}</a>`,
  )

  const bodyHtml = `
    <tr>
      <td style="padding:6px 32px 24px 32px;">
        <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:32px;line-height:1.12;color:#f6f5ff;">
          ${isInstalment ? "Your seat is held," : "Your seat is confirmed,"} <em style="color:#ed8aeb;">${escapeHtml(firstName)}.</em>
        </h1>
        <p style="margin:14px 0 0 0;font-size:15px;line-height:1.65;color:#cfc9e8;">
          ${
            isInstalment
              ? `Thank you for your commitment payment. Your <strong style="color:#f6f5ff;">${escapeHtml(input.tierName)}</strong> seat for Wealth Lab 2027 is officially reserved. Once your remaining balance is completed ahead of Day 1, your full access clearance will be finalized.`
              : `Thank you for registering. Your payment has been confirmed, and your <strong style="color:#f6f5ff;">${escapeHtml(input.tierName)}</strong> access for Wealth Lab 2027 is valid and active. Welcome to the room.`
          }
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 24px 32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0f0d1e;border:1px solid #2f2b4a;border-radius:12px;">
          <tr>
            <td style="padding:20px 22px 14px 22px;border-bottom:1px solid #2f2b4a;">
              <div style="font-size:10px;letter-spacing:0.26em;text-transform:uppercase;color:#fef0c3;">
                Confirmed Access Credential
              </div>
              <div style="margin-top:6px;font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#f6f5ff;">
                ${escapeHtml(input.tierName)} Ticket
              </div>
              <div style="margin-top:4px;font-size:12px;color:#cfc9e8;">
                ${escapeHtml(tierCopy.seats)} &nbsp;&middot;&nbsp; Three-Day Experience
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:6px 22px 18px 22px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#cfc9e8;">Pass Holder</td>
                  <td align="right" style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#f6f5ff;font-weight:500;">${escapeHtml(fullName)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#cfc9e8;">Access Status</td>
                  <td align="right" style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:${statusBadgeText};font-weight:600;">
                    ${isInstalment ? "Reserved (Instalment)" : "Valid &amp; Active"}
                  </td>
                </tr>
                ${discountRow}
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#cfc9e8;">Amount Paid</td>
                  <td align="right" style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:15px;color:#fef0c3;font-weight:700;">
                    ${
                      hasDiscount && input.originalPrice
                        ? `<span style="text-decoration:line-through;color:#8e88ad;font-weight:400;font-size:12px;margin-right:6px;">${formatNgnHtml(input.originalPrice)}</span>`
                        : ""
                    }${formatNgnHtml(input.amountPaid)}
                  </td>
                </tr>
                ${balanceRow}
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-size:13px;color:#cfc9e8;">Payment Reference</td>
                  <td align="right" style="padding:10px 0;border-bottom:1px solid #2f2b4a;font-family:monospace;font-size:12px;color:#f6f5ff;">${escapeHtml(input.reference)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0 0 0;font-size:13px;color:#cfc9e8;">Confirmed On</td>
                  <td align="right" style="padding:10px 0 0 0;font-size:13px;color:#f6f5ff;">${escapeHtml(confirmedDate)}</td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 24px 32px;">
        <div style="font-size:10px;letter-spacing:0.26em;text-transform:uppercase;color:#ed8aeb;margin-bottom:10px;">
          What Your Pass Covers
        </div>
        <p style="margin:0 0 14px 0;font-size:14px;line-height:1.65;color:#cfc9e8;">
          ${escapeHtml(tierCopy.summary)}
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#1c1a36;border-left:3px solid #fef0c3;border-radius:0 8px 8px 0;">
          <tr>
            <td style="padding:14px 16px;">
              <div style="font-size:13px;font-weight:600;color:#fef0c3;">${escapeHtml(tierCopy.accommodationTitle)}</div>
              <div style="margin-top:4px;font-size:13px;line-height:1.55;color:#cfc9e8;">${accommodationHtml}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 28px 32px;">
        <div style="font-size:10px;letter-spacing:0.26em;text-transform:uppercase;color:#ed8aeb;margin-bottom:14px;">
          What Happens Next
        </div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td valign="top" width="34" style="padding:0 0 14px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:#fef0c3;">01</td>
            <td style="padding:0 0 14px 0;font-size:13.5px;line-height:1.6;color:#cfc9e8;">
              <strong style="color:#f6f5ff;">Private venue disclosure:</strong> Because Wealth Lab is a closed room, the exact in-person location is shared privately with confirmed participants only ahead of the gathering.
            </td>
          </tr>
          <tr>
            <td valign="top" width="34" style="padding:0 0 14px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:#fef0c3;">02</td>
            <td style="padding:0 0 14px 0;font-size:13.5px;line-height:1.6;color:#cfc9e8;">
              <strong style="color:#f6f5ff;">Day 1 virtual access &amp; prep brief:</strong> Your private link for Day 1 and preparation notes for the Hot Seat and Three Circles will arrive in your inbox before we begin.
            </td>
          </tr>
          <tr>
            <td valign="top" width="34" style="padding:0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:#fef0c3;">03</td>
            <td style="padding:0;font-size:13.5px;line-height:1.6;color:#cfc9e8;">
              <strong style="color:#f6f5ff;">Keep this email handy:</strong> Your payment reference (<code style="font-family:monospace;color:#fef0c3;">${escapeHtml(input.reference)}</code>) serves as your check-in verification at the door.
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td align="center" style="padding:4px 32px 32px 32px;">
        <a href="${escapeHtml(cleanSiteUrl(input.siteUrl))}/#programme" style="display:inline-block;padding:13px 28px;border-radius:999px;background-color:#fef0c3;color:#2a2208;font-size:12px;font-weight:600;letter-spacing:0.2em;text-transform:uppercase;text-decoration:none;">
          View Event Programme &rarr;
        </a>
        <p style="margin:16px 0 0 0;font-size:12px;line-height:1.6;color:#9d96bf;">
          This is an automated confirmation from a no-reply address. For any questions about your seat, schedule, or accommodation, write to
          <a href="mailto:${escapeHtml(contact)}" style="color:#fef0c3;text-decoration:underline;">${escapeHtml(contact)}</a>.
        </p>
      </td>
    </tr>`

  const html = wrapEmailLayout({
    preheader,
    eyebrow: "Edition 2027 · Ratio Fortunae",
    badgeHtml,
    bodyHtml,
    footerNote: "This confirmation is personal to the named pass holder. Please keep venue communications confidential.",
  })

  const textLines = [
    `WEALTH LAB 2027 — RATIO FORTUNAE`,
    ``,
    `${isInstalment ? "Your seat is held" : "Your seat is confirmed"}, ${firstName}.`,
    ``,
    isInstalment
      ? `Thank you for your commitment payment. Your ${input.tierName} seat for Wealth Lab 2027 is officially reserved. Complete the remaining balance of ${formatNgnPlain(input.balanceDue)} before Day 1 to finalize your access.`
      : `Thank you for registering. Your payment has been confirmed and your ${input.tierName} access for Wealth Lab 2027 is valid and active. Welcome to the room.`,
    ``,
    `ACCESS CREDENTIAL`,
    `- Ticket: ${input.tierName} (${tierCopy.seats})`,
    `- Pass Holder: ${fullName}`,
    `- Status: ${isInstalment ? "Reserved (Instalment)" : "Valid & Active"}`,
    `- Amount Paid: ${formatNgnPlain(input.amountPaid)}`,
    ...(isInstalment ? [`- Balance Remaining: ${formatNgnPlain(input.balanceDue)} (due before Day 1)`] : []),
    ...(hasDiscount && input.discountCode ? [`- Discount: ${input.discountPercent}% off (${input.discountCode})`] : []),
    `- Reference: ${input.reference}`,
    `- Confirmed On: ${confirmedDate}`,
    ``,
    `WHAT YOUR PASS COVERS`,
    tierCopy.summary,
    `${tierCopy.accommodationTitle}: ${tierCopy.accommodationBody}`,
    ``,
    `WHAT HAPPENS NEXT`,
    `1. Private venue disclosure: The exact in-person location is sent privately to confirmed participants ahead of the gathering.`,
    `2. Day 1 virtual access & prep brief: Your virtual link and preparation notes will arrive before we begin.`,
    `3. Keep this email handy: Use reference ${input.reference} at check-in.`,
    ``,
    `Questions? Email us at ${contact}`,
    `Event Programme: ${cleanSiteUrl(input.siteUrl)}/#programme`,
  ]

  return { subject, preheader, html, text: textLines.join("\n") }
}

// ============================================================================
// 2. EXCLUSIVE ALUMNI DISCOUNT CAMPAIGN EMAIL (LAST EPISODE PARTICIPANTS)
// ============================================================================

export interface AlumniDiscountEmailInput {
  name: string
  email: string
  claimUrls: {
    standard: string
    vip: string
    couples: string
  }
  siteUrl: string
}

export function renderAlumniDiscountEmail(input: AlumniDiscountEmailInput): RenderedEmail {
  const contact = supportEmail()
  const firstName = extractFirstName(input.name, "Builder")
  const subject = `${firstName}, your exclusive Wealth Lab 2027 alumni privilege is ready`
  const preheader =
    "Because you were in the room with us last edition, claim 50% off Standard or 30% off VIP & Couples in one click."

  const badgeHtml = `<span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:#261c3d;border:1px solid #6b3ea8;font-size:10px;font-weight:600;letter-spacing:0.18em;color:#fef0c3;">ALUMNI PRIVILEGE &middot; ONE-TIME ACCESS</span>`

  const tiers = [
    {
      name: "Standard Ticket",
      discount: `${ALUMNI_TIER_DISCOUNTS.standard}% OFF`,
      original: 100000,
      price: 50000,
      detail: "Full three-day experience (Day 1 virtual, Days 2 & 3 in-person) with meals and discounted accommodation assistance.",
      cta: "Claim Standard — ₦50,000",
      href: input.claimUrls.standard,
      highlight: true,
    },
    {
      name: "VIP Ticket",
      discount: `${ALUMNI_TIER_DISCOUNTS.vip}% OFF`,
      original: 200000,
      price: 140000,
      detail: "Every event benefit, all meals & refreshments, plus complimentary accommodation included.",
      cta: "Claim VIP — ₦140,000",
      href: input.claimUrls.vip,
      highlight: false,
    },
    {
      name: "Couples Ticket",
      discount: `${ALUMNI_TIER_DISCOUNTS.couples}% OFF`,
      original: 150000,
      price: 105000,
      detail: "Both spouses across all three days, meals for two, plus complimentary accommodation included.",
      cta: "Claim Couples — ₦105,000",
      href: input.claimUrls.couples,
      highlight: false,
    },
  ]

  const tierCardsHtml = tiers
    .map(
      (tier) => `
      <tr>
        <td style="padding:0 0 14px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0f0d1e;border:1px solid ${tier.highlight ? "#8c6d23" : "#2f2b4a"};border-radius:12px;">
            <tr>
              <td style="padding:20px 22px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td>
                      <span style="display:inline-block;padding:3px 9px;border-radius:999px;background-color:#2b2416;color:#fef0c3;font-size:10px;font-weight:700;letter-spacing:0.16em;">${tier.discount}</span>
                      <div style="margin-top:8px;font-family:Georgia,'Times New Roman',serif;font-size:23px;color:#f6f5ff;">${tier.name}</div>
                    </td>
                    <td align="right" valign="top">
                      <div style="font-size:12px;color:#8e88ad;text-decoration:line-through;">${formatNgnHtml(tier.original)}</div>
                      <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#fef0c3;font-weight:600;line-height:1.1;">${formatNgnHtml(tier.price)}</div>
                    </td>
                  </tr>
                </table>
                <p style="margin:10px 0 16px 0;font-size:13px;line-height:1.6;color:#cfc9e8;">
                  ${escapeHtml(tier.detail)}
                </p>
                <a href="${escapeHtml(tier.href)}" style="display:inline-block;padding:11px 22px;border-radius:999px;background-color:${tier.highlight ? "#fef0c3" : "#1f1d3d"};border:1px solid ${tier.highlight ? "#fef0c3" : "#5a60c7"};color:${tier.highlight ? "#2a2208" : "#f6f5ff"};font-size:11px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;text-decoration:none;">
                  ${escapeHtml(tier.cta)} &rarr;
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>`,
    )
    .join("")

  const bodyHtml = `
    <tr>
      <td style="padding:6px 32px 22px 32px;">
        <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:32px;line-height:1.12;color:#f6f5ff;">
          You helped build the room, <em style="color:#ed8aeb;">${escapeHtml(firstName)}.</em>
        </h1>
        <p style="margin:14px 0 0 0;font-size:15px;line-height:1.65;color:#cfc9e8;">
          Because you attended the last edition of Wealth Lab, we set aside an exclusive returning-participant privilege for <strong style="color:#f6f5ff;">Wealth Lab 2027 &mdash; Ratio Fortunae</strong>.
        </p>
        <p style="margin:12px 0 0 0;font-size:14.5px;line-height:1.65;color:#cfc9e8;">
          This edition goes deeper across four pillars: <strong style="color:#f6f5ff;">Financial Intelligence &amp; Wealth Investment</strong>, <strong style="color:#f6f5ff;">Brand, Authority &amp; Power</strong>, <strong style="color:#f6f5ff;">Influence &amp; Elite Conduct</strong>, and <strong style="color:#f6f5ff;">Health &amp; Longevity</strong> &mdash; alongside the Hot Seat and Three Circles.
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 10px 32px;">
        <div style="font-size:10px;letter-spacing:0.26em;text-transform:uppercase;color:#ed8aeb;margin-bottom:14px;">
          Choose Your Category &mdash; Discount Applies Automatically
        </div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          ${tierCardsHtml}
        </table>
      </td>
    </tr>

    <tr>
      <td style="padding:6px 32px 30px 32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#1c1a36;border-left:3px solid #fef0c3;border-radius:0 8px 8px 0;">
          <tr>
            <td style="padding:14px 16px;font-size:13px;line-height:1.6;color:#cfc9e8;">
              <strong style="color:#fef0c3;">Zero extra steps:</strong> Clicking any button above automatically generates and applies your personal, single-use discount code and takes you straight to checkout &mdash; no manual code entry required. Instalments (50% minimum) are also available at checkout.
            </td>
          </tr>
        </table>
        <p style="margin:16px 0 0 0;font-size:12px;line-height:1.6;color:#9d96bf;text-align:center;">
          Questions before you claim your seat? Email our team at
          <a href="mailto:${escapeHtml(contact)}" style="color:#fef0c3;text-decoration:underline;">${escapeHtml(contact)}</a>.
        </p>
      </td>
    </tr>`

  const html = wrapEmailLayout({
    preheader,
    eyebrow: "Edition 2027 · Returning Participant Offer",
    badgeHtml,
    bodyHtml,
    footerNote: `This personal link is exclusively for ${escapeHtml(input.email)} and grants one single-use alumni redemption.`,
  })

  const text = [
    `WEALTH LAB 2027 — EXCLUSIVE ALUMNI PRIVILEGE`,
    ``,
    `Hello ${firstName},`,
    ``,
    `Because you attended the previous edition of Wealth Lab, you qualify for an exclusive single-use discount on Wealth Lab 2027 (Ratio Fortunae):`,
    ``,
    `- Standard Ticket (50% off — ₦50,000 instead of ₦100,000): ${input.claimUrls.standard}`,
    `- VIP Ticket (30% off — ₦140,000 instead of ₦200,000): ${input.claimUrls.vip}`,
    `- Couples Ticket (30% off — ₦105,000 instead of ₦150,000): ${input.claimUrls.couples}`,
    ``,
    `Simply click your preferred category above. Your personal single-use discount code will be generated and applied automatically so you can proceed directly to payment with zero extra steps.`,
    ``,
    `Questions? Email us at ${contact}`,
  ].join("\n")

  return { subject, preheader, html, text }
}

// ============================================================================
// 3. WAITLIST REGISTRATION ANNOUNCEMENT EMAIL
// ============================================================================

export interface WaitlistEmailInput {
  name?: string
  email: string
  siteUrl: string
}

export function renderWaitlistAnnouncementEmail(input: WaitlistEmailInput): RenderedEmail {
  const contact = supportEmail()
  const firstName = extractFirstName(input.name ?? "", "")
  const greeting = firstName ? `Doors are open, <em style="color:#ed8aeb;">${escapeHtml(firstName)}.</em>` : `Registration is now <em style="color:#ed8aeb;">officially open.</em>`
  const ticketsUrl = `${cleanSiteUrl(input.siteUrl)}/#tickets`
  const subject = "Wealth Lab 2027 registration is officially open"
  const preheader =
    "You asked to hear first when seats opened for Ratio Fortunae. Reserve your seat in the closed room today."

  const badgeHtml = `<span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:#2b2416;border:1px solid #8c6d23;font-size:10px;font-weight:600;letter-spacing:0.18em;color:#fef0c3;">PRIORITY NOTICE &middot; REGISTRATION OPEN</span>`

  const bodyHtml = `
    <tr>
      <td style="padding:6px 32px 22px 32px;">
        <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:32px;line-height:1.12;color:#f6f5ff;">
          ${greeting}
        </h1>
        <p style="margin:14px 0 0 0;font-size:15px;line-height:1.65;color:#cfc9e8;">
          You previously requested an invitation to <strong style="color:#f6f5ff;">Wealth Lab 2027 &mdash; Ratio Fortunae (The Logic of Wealth)</strong>. Registration is now officially live, and seats are open for reservation.
        </p>
        <p style="margin:12px 0 0 0;font-size:14.5px;line-height:1.65;color:#cfc9e8;">
          Because Wealth Lab is deliberately kept small and closed-door, seats are limited. Every ticket covers the full three-day experience &mdash; Day 1 virtual and Days 2 &amp; 3 in-person, with meals included.
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 24px 32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0f0d1e;border:1px solid #2f2b4a;border-radius:12px;">
          <tr>
            <td style="padding:20px 22px;">
              <div style="font-size:10px;letter-spacing:0.26em;text-transform:uppercase;color:#fef0c3;margin-bottom:12px;">
                Ticket Categories
              </div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:9px 0;border-bottom:1px solid #2f2b4a;font-size:13.5px;color:#f6f5ff;">Standard <span style="color:#9d96bf;font-size:12px;">&mdash; Individual builder</span></td>
                  <td align="right" style="padding:9px 0;border-bottom:1px solid #2f2b4a;font-size:14px;color:#fef0c3;font-weight:600;">&#8358;100,000</td>
                </tr>
                <tr>
                  <td style="padding:9px 0;border-bottom:1px solid #2f2b4a;font-size:13.5px;color:#f6f5ff;">Couples <span style="color:#9d96bf;font-size:12px;">&mdash; Both spouses + accommodation</span></td>
                  <td align="right" style="padding:9px 0;border-bottom:1px solid #2f2b4a;font-size:14px;color:#fef0c3;font-weight:600;">&#8358;150,000</td>
                </tr>
                <tr>
                  <td style="padding:9px 0;border-bottom:1px solid #2f2b4a;font-size:13.5px;color:#f6f5ff;">VIP <span style="color:#9d96bf;font-size:12px;">&mdash; Full experience + accommodation</span></td>
                  <td align="right" style="padding:9px 0;border-bottom:1px solid #2f2b4a;font-size:14px;color:#fef0c3;font-weight:600;">&#8358;200,000</td>
                </tr>
                <tr>
                  <td style="padding:9px 0 0 0;font-size:13.5px;color:#f6f5ff;">Team <span style="color:#9d96bf;font-size:12px;">&mdash; Admission for 8 people</span></td>
                  <td align="right" style="padding:9px 0 0 0;font-size:14px;color:#fef0c3;font-weight:600;">&#8358;500,000</td>
                </tr>
              </table>
              <p style="margin:14px 0 0 0;font-size:12px;color:#cfc9e8;">
                Flexible payment available: commit from 50% up front to hold your seat and complete the balance before Day 1.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td align="center" style="padding:4px 32px 32px 32px;">
        <a href="${escapeHtml(ticketsUrl)}" style="display:inline-block;padding:14px 30px;border-radius:999px;background-color:#fef0c3;color:#2a2208;font-size:12px;font-weight:600;letter-spacing:0.2em;text-transform:uppercase;text-decoration:none;">
          Complete Your Registration &rarr;
        </a>
        <p style="margin:16px 0 0 0;font-size:12px;line-height:1.6;color:#9d96bf;">
          Have a question before reserving? Reach our team at
          <a href="mailto:${escapeHtml(contact)}" style="color:#fef0c3;text-decoration:underline;">${escapeHtml(contact)}</a>.
        </p>
      </td>
    </tr>`

  const html = wrapEmailLayout({
    preheader,
    eyebrow: "Edition 2027 · Waitlist Release",
    badgeHtml,
    bodyHtml,
    footerNote: "You received this notice because you requested early access to Wealth Lab 2027.",
  })

  const text = [
    `WEALTH LAB 2027 — REGISTRATION IS OFFICIALLY OPEN`,
    ``,
    `${firstName ? `Hello ${firstName},` : "Hello,"}`,
    ``,
    `You previously requested an invitation to Wealth Lab 2027 — Ratio Fortunae (The Logic of Wealth). Registration is now officially open.`,
    ``,
    `Because the room is kept intentionally small and private, seats are limited. Every ticket includes Day 1 virtual and Days 2 & 3 in-person, with meals included:`,
    `- Standard: ₦100,000`,
    `- Couples (with accommodation): ₦150,000`,
    `- VIP (with accommodation): ₦200,000`,
    `- Team (8 seats): ₦500,000`,
    ``,
    `You can also pay in instalments starting with 50% to hold your seat.`,
    ``,
    `Reserve your seat here: ${ticketsUrl}`,
    `Questions? Email us at ${contact}`,
  ].join("\n")

  return { subject, preheader, html, text }
}

// ============================================================================
// 4. COLD OUTREACH CAMPAIGN EMAIL (EXISTING MAILING LIST)
// ============================================================================

export interface ColdOutreachEmailInput {
  name?: string
  email: string
  siteUrl: string
}

export function renderColdOutreachEmail(input: ColdOutreachEmailInput): RenderedEmail {
  const contact = supportEmail()
  const firstName = extractFirstName(input.name ?? "", "")
  const baseUrl = cleanSiteUrl(input.siteUrl)
  const ticketsUrl = `${baseUrl}/#tickets`
  const subject = "Inside a closed room for deliberate wealth builders — Wealth Lab 2027"
  const preheader =
    "Three days with practitioners who have done the work. No fluff, no hype — just the logic of wealth, authority, and execution."

  const bodyHtml = `
    <tr>
      <td style="padding:6px 32px 22px 32px;">
        <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:32px;line-height:1.12;color:#f6f5ff;">
          Wealth is strategic. <em style="color:#ed8aeb;">So is the room you build in.</em>
        </h1>
        <p style="margin:16px 0 0 0;font-size:15px;line-height:1.65;color:#cfc9e8;">
          ${firstName ? `Hello ${escapeHtml(firstName)},` : "Hello,"}
        </p>
        <p style="margin:10px 0 0 0;font-size:15px;line-height:1.65;color:#cfc9e8;">
          Most conferences give you inspiration that fades by Tuesday. <strong style="color:#f6f5ff;">Wealth Lab 2027 &mdash; Ratio Fortunae (The Logic of Wealth)</strong> is built differently: three focused days (Day 1 virtual, Days 2 &amp; 3 in a closed, private room) where builders, founders, and experienced professionals test their thinking against practitioners who have actually done the work.
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 24px 32px;">
        <div style="font-size:10px;letter-spacing:0.26em;text-transform:uppercase;color:#ed8aeb;margin-bottom:12px;">
          Four Areas We Are Tearing Apart
        </div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0f0d1e;border:1px solid #2f2b4a;border-radius:12px;">
          <tr>
            <td style="padding:18px 22px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="top" width="32" style="padding:0 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:17px;color:#fef0c3;">01</td>
                  <td style="padding:0 0 12px 0;font-size:13.5px;line-height:1.55;color:#cfc9e8;">
                    <strong style="color:#f6f5ff;">Financial Intelligence &amp; Wealth Investment</strong> &mdash; structuring money, assets, tax, and long-term security.
                  </td>
                </tr>
                <tr>
                  <td valign="top" width="32" style="padding:0 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:17px;color:#fef0c3;">02</td>
                  <td style="padding:0 0 12px 0;font-size:13.5px;line-height:1.55;color:#cfc9e8;">
                    <strong style="color:#f6f5ff;">Brand, Authority &amp; Power</strong> &mdash; staying credible in an AI-reshaped market and reading business politics clearly.
                  </td>
                </tr>
                <tr>
                  <td valign="top" width="32" style="padding:0 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:17px;color:#fef0c3;">03</td>
                  <td style="padding:0 0 12px 0;font-size:13.5px;line-height:1.55;color:#cfc9e8;">
                    <strong style="color:#f6f5ff;">Influence, Etiquette &amp; Elite Conduct</strong> &mdash; how to carry yourself and compound relationships in high-trust rooms.
                  </td>
                </tr>
                <tr>
                  <td valign="top" width="32" style="padding:0;font-family:Georgia,'Times New Roman',serif;font-size:17px;color:#fef0c3;">04</td>
                  <td style="padding:0;font-size:13.5px;line-height:1.55;color:#cfc9e8;">
                    <strong style="color:#f6f5ff;">Health, Protection &amp; Longevity</strong> &mdash; staying capable and protected for the long game.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 24px 32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#1c1a36;border-left:3px solid #ed8aeb;border-radius:0 8px 8px 0;">
          <tr>
            <td style="padding:16px 18px;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:16px;line-height:1.55;color:#f6f5ff;">
                &ldquo;The facilitators didn&apos;t just teach theory; they broke down wealth in a practical, relatable way that shifted how I think about money, growth, and opportunities.&rdquo;
              </div>
              <div style="margin-top:8px;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#fef0c3;">
                &mdash; Past Wealth Lab Participant
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td align="center" style="padding:4px 32px 32px 32px;">
        <a href="${escapeHtml(ticketsUrl)}" style="display:inline-block;padding:14px 30px;border-radius:999px;background-color:#fef0c3;color:#2a2208;font-size:12px;font-weight:600;letter-spacing:0.2em;text-transform:uppercase;text-decoration:none;">
          Explore &amp; Reserve Your Seat &rarr;
        </a>
        <p style="margin:14px 0 0 0;font-size:12.5px;color:#cfc9e8;">
          Tickets start at &#8358;100,000, with 50% instalment options available.
        </p>
        <p style="margin:12px 0 0 0;font-size:12px;line-height:1.6;color:#9d96bf;">
          Questions? Write directly to
          <a href="mailto:${escapeHtml(contact)}" style="color:#fef0c3;text-decoration:underline;">${escapeHtml(contact)}</a>.
        </p>
      </td>
    </tr>`

  const html = wrapEmailLayout({
    preheader,
    eyebrow: "Edition 2027 · An Invitation to Build",
    bodyHtml,
    footerNote: `You are receiving this invitation as part of our community mailing list. Questions? Contact ${escapeHtml(contact)}.`,
  })

  const text = [
    `WEALTH LAB 2027 — RATIO FORTUNAE (THE LOGIC OF WEALTH)`,
    ``,
    `${firstName ? `Hello ${firstName},` : "Hello,"}`,
    ``,
    `Most conferences give you inspiration that fades by Tuesday. Wealth Lab 2027 is three focused days (Day 1 virtual, Days 2 & 3 in a private closed room) where builders and professionals test their thinking against practitioners who have done the work.`,
    ``,
    `FOUR AREAS WE ARE TEARING APART`,
    `01. Financial Intelligence & Wealth Investment`,
    `02. Brand, Authority & Power`,
    `03. Influence, Etiquette & Elite Conduct`,
    `04. Health, Protection & Longevity`,
    ``,
    `Plus the Hot Seat (live executive feedback on real business challenges) and The Three Circles.`,
    ``,
    `Tickets start at ₦100,000, with 50% instalment options available.`,
    `Explore and reserve your seat: ${ticketsUrl}`,
    `Questions? Email us at ${contact}`,
  ].join("\n")

  return { subject, preheader, html, text }
}

// ============================================================================
// 5. ALUMNI CHRISTMAS GREETING EMAIL
// ============================================================================

export interface AlumniChristmasEmailInput {
  name: string
  email: string
  siteUrl: string
}

export function renderAlumniChristmasEmail(input: AlumniChristmasEmailInput): RenderedEmail {
  const contact = supportEmail()
  const firstName = extractFirstName(input.name, "Friend")
  const baseUrl = cleanSiteUrl(input.siteUrl)
  const subject = `Merry Christmas, ${firstName} — from all of us at Wealth Lab`
  const preheader =
    "Wishing you and your loved ones peace, joy, and a remarkable season — thank you for being part of the Wealth Lab room."

  const badgeHtml = `<span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:#2b2416;border:1px solid #8c6d23;font-size:10px;font-weight:600;letter-spacing:0.18em;color:#fef0c3;">SEASON&rsquo;S GREETINGS &middot; ALUMNI CIRCLE</span>`

  const bodyHtml = `
    <tr>
      <td style="padding:6px 32px 22px 32px;">
        <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:34px;line-height:1.12;color:#f6f5ff;">
          Merry Christmas, <em style="color:#fef0c3;">${escapeHtml(firstName)}.</em>
        </h1>
        <p style="margin:16px 0 0 0;font-size:15px;line-height:1.7;color:#cfc9e8;">
          Today is a day to pause from the noise, step back from the spreadsheets and strategy boards, and celebrate the people who make everything we build worth building.
        </p>
        <p style="margin:14px 0 0 0;font-size:15px;line-height:1.7;color:#cfc9e8;">
          We wanted to reach out personally to say <strong style="color:#f6f5ff;">thank you</strong> for being in the room with us at our last Wealth Lab gathering. The honesty, sharp perspective, and calibre of builders like you are what turn a room into a real movement.
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 24px 32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0f0d1e;border:1px solid #2f2b4a;border-radius:12px;">
          <tr>
            <td style="padding:22px 24px;">
              <div style="font-size:10px;letter-spacing:0.26em;text-transform:uppercase;color:#ed8aeb;margin-bottom:10px;">
                Our Wish For You This Season
              </div>
              <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:19px;line-height:1.55;color:#f6f5ff;">
                &ldquo;May your home be filled with warmth and laughter, your health stay strong, and the year ahead reward every deliberate seed you have planted.&rdquo;
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <tr>
      <td style="padding:0 32px 28px 32px;">
        <p style="margin:0;font-size:14.5px;line-height:1.7;color:#cfc9e8;">
          Enjoy every moment of Christmas with your family and loved ones. We look forward to building even deeper together in the new year.
        </p>
        <p style="margin:18px 0 0 0;font-family:Georgia,'Times New Roman',serif;font-size:19px;color:#fef0c3;">
          With gratitude and warm wishes,<br/>
          <span style="color:#f6f5ff;font-size:16px;">The Wealth Lab Team</span>
        </p>
      </td>
    </tr>

    <tr>
      <td align="center" style="padding:0 32px 30px 32px;">
        <a href="${escapeHtml(baseUrl)}" style="display:inline-block;padding:12px 26px;border-radius:999px;background-color:#1f1d3d;border:1px solid #5a60c7;color:#f6f5ff;font-size:11px;font-weight:600;letter-spacing:0.2em;text-transform:uppercase;text-decoration:none;">
          Visit Wealth Lab 2027 &rarr;
        </a>
        <p style="margin:14px 0 0 0;font-size:12px;line-height:1.6;color:#9d96bf;">
          Always glad to hear from you &mdash; write to us anytime at
          <a href="mailto:${escapeHtml(contact)}" style="color:#fef0c3;text-decoration:underline;">${escapeHtml(contact)}</a>.
        </p>
      </td>
    </tr>`

  const html = wrapEmailLayout({
    preheader,
    eyebrow: "Christmas 2026 · Wealth Lab Alumni",
    badgeHtml,
    bodyHtml,
    footerNote: "Sent with warmth to our Wealth Lab alumni circle.",
  })

  const text = [
    `MERRY CHRISTMAS, ${firstName.toUpperCase()} — FROM WEALTH LAB`,
    ``,
    `Today is a day to pause from the noise, step back from the strategy boards, and celebrate the people who make everything we build worth building.`,
    ``,
    `Thank you for being in the room with us at our last Wealth Lab gathering. The honesty, sharp perspective, and calibre of builders like you are what turn a room into a real movement.`,
    ``,
    `May your home be filled with warmth and laughter, your health stay strong, and the year ahead reward every deliberate seed you have planted.`,
    ``,
    `Enjoy every moment of Christmas with your family and loved ones. We look forward to building even deeper together in 2027.`,
    ``,
    `With gratitude and warm wishes,`,
    `The Wealth Lab Team`,
    `${baseUrl}`,
    `Contact: ${contact}`,
  ].join("\n")

  return { subject, preheader, html, text }
}

import { buildAlumniClaimUrl, createAlumniClaimToken } from "@/lib/alumni-claim"
import {
  computeCampaignAudiences,
  type AudienceContact,
  type AudienceSegment,
  type CampaignAudienceSummary,
  type CampaignType,
  type ConfirmedPaymentRecord,
  type EmailKind,
  type EmailSendLogRecord,
} from "@/lib/email-campaigns"
import { listAllAudiences, listConfirmedPayments, listEmailSendLogs } from "@/lib/email-store"
import {
  renderAlumniChristmasEmail,
  renderAlumniDiscountEmail,
  renderColdOutreachEmail,
  renderPostPaymentEmail,
  renderWaitlistAnnouncementEmail,
  type RenderedEmail,
} from "@/lib/email-templates"
import { getEmailConfig, type EmailConfig } from "@/lib/sendgrid"
import { site } from "@/lib/site"

export interface EmailStudioSnapshot {
  config: EmailConfig
  siteUrl: string
  audiences: Record<AudienceSegment, AudienceContact[]>
  confirmedPayments: ConfirmedPaymentRecord[]
  campaigns: Record<CampaignType, CampaignAudienceSummary>
  logs: EmailSendLogRecord[]
  previews: Record<EmailKind, RenderedEmail>
}

export function buildTemplatePreviews(siteUrl: string): Record<EmailKind, RenderedEmail> {
  let sampleToken = "sample-preview-token"
  try {
    sampleToken = createAlumniClaimToken({ email: "oluwaferanmiadedo@gmail.com", name: "Adedo Segun" })
  } catch {
    // Fallback preview token if AUTH_SECRET isn't set during preview build.
  }

  return {
    post_payment: renderPostPaymentEmail({
      firstName: "Segun",
      lastName: "Adedo",
      email: "oluwaferanmiadedo@gmail.com",
      tierName: "VIP",
      amountPaid: 200000,
      fullPrice: 200000,
      balanceDue: 0,
      isFlexiblePayment: false,
      reference: "WL27-SAMPLE-8492",
      confirmedAt: new Date().toISOString(),
      siteUrl,
    }),
    alumni_christmas: renderAlumniChristmasEmail({
      name: "Adedo Segun",
      email: "oluwaferanmiadedo@gmail.com",
      siteUrl,
    }),
    alumni_discount: renderAlumniDiscountEmail({
      name: "Adedo Segun",
      email: "oluwaferanmiadedo@gmail.com",
      claimUrls: {
        standard: buildAlumniClaimUrl(siteUrl, sampleToken, "standard"),
        vip: buildAlumniClaimUrl(siteUrl, sampleToken, "vip"),
        couples: buildAlumniClaimUrl(siteUrl, sampleToken, "couples"),
      },
      siteUrl,
    }),
    waitlist_open: renderWaitlistAnnouncementEmail({
      name: "Kehinde",
      email: "ajayikehinde702@gmail.com",
      siteUrl,
    }),
    cold_outreach: renderColdOutreachEmail({
      name: "Builder",
      email: "builder@example.com",
      siteUrl,
    }),
  }
}

export async function getEmailStudioSnapshot(siteUrlOverride?: string): Promise<EmailStudioSnapshot> {
  const effectiveSiteUrl = (siteUrlOverride || site.url).replace(/\/+$/, "")
  const [audiences, confirmedPayments, logs] = await Promise.all([
    listAllAudiences(),
    listConfirmedPayments(),
    listEmailSendLogs(200),
  ])

  const campaigns = computeCampaignAudiences({
    alumni: audiences.alumni,
    waitlist: audiences.waitlist,
    cold: audiences.cold,
    paidEmails: confirmedPayments.map((p) => p.email),
    sentLogs: logs,
  })

  return {
    config: getEmailConfig(),
    siteUrl: effectiveSiteUrl,
    audiences,
    confirmedPayments,
    campaigns,
    logs,
    previews: buildTemplatePreviews(effectiveSiteUrl),
  }
}

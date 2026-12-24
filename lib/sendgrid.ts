export const DEFAULT_EMAIL_FROM = "noreply@wealthlab.com.ng"
export const DEFAULT_EMAIL_FROM_NAME = "Wealth Lab"
export const DEFAULT_EMAIL_REPLY_TO = "wealthlab@techifice.com"

export interface EmailConfig {
  configured: boolean
  fromEmail: string
  fromName: string
  replyTo: string
}

export function getEmailConfig(): EmailConfig {
  return {
    configured: Boolean(process.env.SENDGRID_API_KEY?.trim()),
    fromEmail: process.env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM,
    fromName: process.env.EMAIL_FROM_NAME?.trim() || DEFAULT_EMAIL_FROM_NAME,
    replyTo: process.env.EMAIL_REPLY_TO?.trim() || DEFAULT_EMAIL_REPLY_TO,
  }
}

export interface SendEmailInput {
  to: string
  toName?: string
  subject: string
  html: string
  text: string
  categories?: string[]
  customArgs?: Record<string, string>
}

export type SendEmailResult =
  | { ok: true; messageId: string | null }
  | { ok: false; error: string; status?: number }

export async function sendSendGridEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.SENDGRID_API_KEY?.trim()
  if (!apiKey) {
    return { ok: false, error: "SENDGRID_API_KEY is not configured." }
  }

  const config = getEmailConfig()
  const toRecipient: { email: string; name?: string } = { email: input.to.trim() }
  if (input.toName?.trim()) {
    toRecipient.name = input.toName.trim()
  }

  const payload: Record<string, unknown> = {
    personalizations: [
      {
        to: [toRecipient],
        ...(input.customArgs ? { custom_args: input.customArgs } : {}),
      },
    ],
    from: {
      email: config.fromEmail,
      name: config.fromName,
    },
    reply_to: {
      email: config.replyTo,
      name: `${config.fromName} Team`,
    },
    subject: input.subject,
    content: [
      { type: "text/plain", value: input.text },
      { type: "text/html", value: input.html },
    ],
  }

  if (input.categories?.length) {
    payload.categories = input.categories.slice(0, 10)
  }

  try {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    })

    if (response.status === 202 || response.ok) {
      const messageId = response.headers.get("x-message-id")
      return { ok: true, messageId }
    }

    let detail = `SendGrid rejected the request (${response.status}).`
    try {
      const body = (await response.json()) as { errors?: Array<{ message?: string }> }
      const messages = body.errors?.map((err) => err.message).filter(Boolean)
      if (messages?.length) {
        detail = messages.join("; ")
      }
    } catch {
      // Keep status-based fallback message.
    }
    return { ok: false, error: detail, status: response.status }
  } catch (error: unknown) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Network error while contacting SendGrid.",
    }
  }
}

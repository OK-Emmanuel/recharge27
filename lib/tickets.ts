// Ticket catalogue. Prices are defined once in USD; naira is derived at ₦1,000 per $1.
export const NGN_PER_USD = 1000
// Flexible payments must commit at least this share of the full price up front.
export const MIN_INSTALMENT_SHARE = 0.5
// Reusable assistance code that reduces ticket pricing by 50%.
export const DISCOUNT_CODE = "WEALTHLAB50"
export const DISCOUNT_RATE = 0.5

export type AccommodationPolicy = "included" | "assisted"

export interface Ticket {
  id: string
  name: string
  usd: number
  audience: string
  summary: string
  benefits: string[]
  accommodation: AccommodationPolicy
  featured?: boolean
}

export const tickets: readonly Ticket[] = [
  {
    id: "standard",
    name: "Standard",
    usd: 100,
    audience: "For the individual builder",
    summary: "Both days of the event, with meals.",
    benefits: ["Full two-day attendance", "Meals and refreshments across both days", "Venue details once you're confirmed"],
    accommodation: "assisted",
  },
  {
    id: "couples",
    name: "Couples",
    usd: 150,
    audience: "For partners building together",
    summary: "Both days and meals for you and your spouse.",
    benefits: [
      "Full two-day attendance for both spouses",
      "Meals and refreshments for both spouses",
      "Complimentary accommodation",
      "Venue details once you're confirmed",
    ],
    accommodation: "included",
  },
  {
    id: "vip",
    name: "VIP",
    usd: 200,
    audience: "For the full experience",
    summary: "All the event's benefits, with accommodation.",
    benefits: [
      "Every benefit the event offers",
      "Full two-day attendance and meals",
      "Complimentary accommodation",
      "Venue details once you're confirmed",
    ],
    accommodation: "included",
    featured: true,
  },
  {
    id: "team",
    name: "Team",
    usd: 500,
    audience: "For organisations and circles",
    summary: "Admission for your team of eight.",
    benefits: [
      "Full two-day attendance for 8 people",
      "Meals and refreshments for the whole team",
      "Venue details once you're confirmed",
    ],
    accommodation: "assisted",
  },
]

export const ngn = (ticket: Pick<Ticket, "usd">) => ticket.usd * NGN_PER_USD

export const normalizeDiscountCode = (code: unknown): string =>
  typeof code === "string" ? code.trim().toUpperCase() : ""

export const isValidDiscountCode = (code: unknown): boolean => normalizeDiscountCode(code) === DISCOUNT_CODE

export const discountedNgn = (ticket: Pick<Ticket, "usd">, discountCode?: unknown): number => {
  const base = ngn(ticket)
  return isValidDiscountCode(discountCode) ? Math.round(base * (1 - DISCOUNT_RATE)) : base
}

export const discountedUsd = (ticket: Pick<Ticket, "usd">, discountCode?: unknown): number =>
  isValidDiscountCode(discountCode) ? Math.round(ticket.usd * (1 - DISCOUNT_RATE)) : ticket.usd

export const formatNgn = (amount: number) => `₦${amount.toLocaleString("en-NG")}`
export const formatUsd = (amount: number) => `$${amount.toLocaleString("en-US")}`

export function findTicket(name: unknown): Ticket | undefined {
  return tickets.find((ticket) => ticket.name === name)
}

export const minInstalment = (ticket: Pick<Ticket, "usd">, discountCode?: unknown) =>
  Math.ceil(discountedNgn(ticket, discountCode) * MIN_INSTALMENT_SHARE)

export type PaymentCheck =
  | {
      ok: true
      ticket: Ticket
      originalPrice: number
      effectivePrice: number
      discountCode?: string
    }
  | { ok: false; error: string }

// The payment API trusts the server-side catalogue, never the amount sent by the browser.
export function checkPayment(input: {
  tierName: unknown
  amount: unknown
  isFlexiblePayment?: unknown
  discountCode?: unknown
}): PaymentCheck {
  const ticket = findTicket(input.tierName)
  if (!ticket) return { ok: false, error: "Unknown ticket" }
  const amount = Number(input.amount)
  if (!Number.isInteger(amount)) return { ok: false, error: "Invalid amount" }

  const normalizedCode = normalizeDiscountCode(input.discountCode)
  if (normalizedCode && normalizedCode !== DISCOUNT_CODE) {
    return { ok: false, error: "Invalid discount code" }
  }

  const originalPrice = ngn(ticket)
  const effectivePrice = discountedNgn(ticket, normalizedCode)
  const discountMeta = normalizedCode ? { discountCode: normalizedCode } : {}

  if (input.isFlexiblePayment === true) {
    if (amount < minInstalment(ticket, normalizedCode) || amount > effectivePrice) {
      return { ok: false, error: "Amount outside the allowed range" }
    }
    return { ok: true, ticket, originalPrice, effectivePrice, ...discountMeta }
  }
  if (amount !== effectivePrice) return { ok: false, error: "Amount does not match the ticket price" }
  return { ok: true, ticket, originalPrice, effectivePrice, ...discountMeta }
}

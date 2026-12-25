import Link from "next/link"
import { CheckmarkCircle02Icon, InformationCircleIcon } from "@hugeicons/core-free-icons"
import { ClaimCheckout } from "@/components/claim-checkout"
import { Icon } from "@/components/icon"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import {
  ALUMNI_TIER_DISCOUNTS,
  ALUMNI_TIER_LIST,
  getAlumniDiscountPercent,
  isAlumniClaimTier,
  verifyAlumniClaimToken,
} from "@/lib/alumni-claim"
import { issueAlumniDiscountCode } from "@/lib/discount-codes-store"
import { splitFullName } from "@/lib/email-campaigns"
import { hasConfirmedPaymentForEmail, lookupAlumniClaimToken } from "@/lib/email-store"
import { tickets } from "@/lib/tickets"

export const dynamic = "force-dynamic"
export const metadata = {
  title: "Claim Your Alumni Seat | Wealth Lab 2027",
  robots: { index: false, follow: false },
}

export default async function ClaimAlumniPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; tier?: string }>
}) {
  const params = await searchParams
  const token = params.token ?? ""
  const rawTier = (params.tier ?? "standard").toLowerCase()
  const tierId = isAlumniClaimTier(rawTier) ? rawTier : "standard"
  const ticket = tickets.find((item) => item.id === tierId)

  const hmacVerified = verifyAlumniClaimToken(token)
  const verified = hmacVerified.ok
    ? hmacVerified
    : await lookupAlumniClaimToken(token).catch(() => hmacVerified)

  if (!verified.ok || !ticket) {
    return (
      <>
        <SiteHeader />
        <main className="atmosphere relative isolate overflow-hidden">
          <section className="relative z-10 mx-auto max-w-xl px-6 py-24 text-center sm:py-32">
            <Icon icon={InformationCircleIcon} size={48} className="mx-auto text-accent-bright" />
            <h1 className="section-title mt-6 text-4xl text-ivory sm:text-5xl">
              Invitation link <em>unavailable.</em>
            </h1>
            <p className="mt-4 text-mist">
              {verified.ok ? "Selected ticket category is unavailable." : verified.error} If you attended our previous
              edition, write to{" "}
              <a href="mailto:wealthlab@techifice.com" className="text-gold-deep underline underline-offset-4">
                wealthlab@techifice.com
              </a>{" "}
              and we will assist you immediately.
            </p>
            <Link href="/#tickets" className="btn-gold mt-8">
              View All Tickets
            </Link>
          </section>
        </main>
        <SiteFooter />
      </>
    )
  }

  const { email, name } = verified.payload
  const alreadyPaid = await hasConfirmedPaymentForEmail(email)

  if (alreadyPaid) {
    return (
      <>
        <SiteHeader />
        <main className="atmosphere relative isolate overflow-hidden">
          <section className="relative z-10 mx-auto max-w-xl px-6 py-24 text-center sm:py-32">
            <Icon icon={CheckmarkCircle02Icon} size={52} className="mx-auto text-accent-bright" />
            <h1 className="section-title mt-6 text-4xl text-ivory sm:text-5xl">
              Your seat is already <em>confirmed.</em>
            </h1>
            <p className="mt-4 text-mist">
              We already have a confirmed registration for <span className="text-ivory">{email}</span>. Check your inbox
              for your access details or email{" "}
              <a href="mailto:wealthlab@techifice.com" className="text-gold-deep underline underline-offset-4">
                wealthlab@techifice.com
              </a>{" "}
              if you need a fresh copy.
            </p>
            <Link href="/" className="btn-ghost mt-8">
              Back to Wealth Lab
            </Link>
          </section>
        </main>
        <SiteFooter />
      </>
    )
  }

  const discountPercent = getAlumniDiscountPercent(tierId)
  const issued = await issueAlumniDiscountCode({
    email,
    name,
    tierId,
    discountPercent,
  })

  if (!issued.ok) {
    return (
      <>
        <SiteHeader />
        <main className="atmosphere relative isolate overflow-hidden">
          <section className="relative z-10 mx-auto max-w-xl px-6 py-24 text-center sm:py-32">
            <Icon icon={InformationCircleIcon} size={48} className="mx-auto text-accent-bright" />
            <h1 className="section-title mt-6 text-4xl text-ivory sm:text-5xl">
              Discount already <em>redeemed.</em>
            </h1>
            <p className="mt-4 text-mist">
              {issued.error} If you experienced an interrupted checkout and need help completing your payment, email{" "}
              <a href="mailto:wealthlab@techifice.com" className="text-gold-deep underline underline-offset-4">
                wealthlab@techifice.com
              </a>
              .
            </p>
            <Link href="/#tickets" className="btn-ghost mt-8">
              View Standard Registration
            </Link>
          </section>
        </main>
        <SiteFooter />
      </>
    )
  }

  const { firstName, lastName } = splitFullName(name)
  const switchOptions = ALUMNI_TIER_LIST.map((id) => {
    const item = tickets.find((t) => t.id === id)
    return {
      id,
      name: item?.name ?? id,
      discountPercent: ALUMNI_TIER_DISCOUNTS[id],
      href: `/claim?token=${encodeURIComponent(token)}&tier=${id}`,
      active: id === tierId,
    }
  })

  return (
    <>
      <SiteHeader />
      <main className="atmosphere relative isolate overflow-hidden">
        <section className="relative z-10 px-6 py-16 sm:px-10 sm:py-24">
          <ClaimCheckout
            ticket={ticket}
            discountCode={issued.record.code}
            discountPercent={issued.record.discountPercent}
            initialFirstName={firstName}
            initialLastName={lastName}
            email={email}
            switchOptions={switchOptions}
          />
        </section>
      </main>
      <SiteFooter />
    </>
  )
}

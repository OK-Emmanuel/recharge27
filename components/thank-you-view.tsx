"use client"

import { useEffect } from "react"
import Link from "next/link"
import confetti from "canvas-confetti"
import { CheckmarkCircle02Icon, Mail01Icon, SquareLock02Icon } from "@hugeicons/core-free-icons"
import { Icon } from "@/components/icon"
import { formatNgn } from "@/lib/tickets"

export interface VerifiedPaymentSummary {
  reference: string
  firstName: string
  lastName: string
  email: string
  tierName: string
  amountPaid: number
  balanceDue: number
  isFlexiblePayment: boolean
}

export function ThankYouView({ payment }: { payment: VerifiedPaymentSummary }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const end = Date.now() + 2500
    const timer = setInterval(() => {
      const left = end - Date.now()
      if (left <= 0) return clearInterval(timer)
      const particleCount = 40 * (left / 2500)
      confetti({
        startVelocity: 30,
        spread: 360,
        ticks: 60,
        zIndex: 0,
        particleCount,
        origin: { x: 0.1 + Math.random() * 0.2, y: Math.random() - 0.2 },
      })
      confetti({
        startVelocity: 30,
        spread: 360,
        ticks: 60,
        zIndex: 0,
        particleCount,
        origin: { x: 0.7 + Math.random() * 0.2, y: Math.random() - 0.2 },
      })
    }, 250)
    return () => clearInterval(timer)
  }, [])

  const isInstalment = payment.isFlexiblePayment && payment.balanceDue > 0
  const displayName = payment.firstName.trim()

  return (
    <section className="relative z-10 mx-auto max-w-2xl px-6 py-24 text-center sm:py-32">
      <Icon icon={CheckmarkCircle02Icon} size={56} strokeWidth={1.25} className="mx-auto text-accent-bright" />
      <h1 className="section-title mt-8 text-5xl text-ivory sm:text-6xl">
        {isInstalment ? "Your seat is " : "Your seat is "}
        <em>{isInstalment ? "held." : "confirmed."}</em>
      </h1>
      <p className="mt-6 text-lg leading-relaxed text-mist">
        {displayName ? `Thank you, ${displayName}. ` : "Thank you. "}
        Your {payment.tierName} payment of{" "}
        <span className="font-medium text-ivory">{formatNgn(payment.amountPaid)}</span> has been confirmed, and your
        confirmation email is on its way to <span className="text-ivory">{payment.email}</span>.
      </p>

      <div className="card-surface mt-8 rounded-2xl p-6 text-left sm:p-8">
        <p className="eyebrow">Confirmed Access Details</p>
        <dl className="mt-4 divide-y divide-line text-sm">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-mist">Ticket Category</dt>
            <dd className="font-medium text-ivory">{payment.tierName} Ticket</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-mist">Amount Paid</dt>
            <dd className="font-medium text-gold-deep">{formatNgn(payment.amountPaid)}</dd>
          </div>
          {isInstalment && (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-mist">Balance Remaining</dt>
              <dd className="font-medium text-ivory">{formatNgn(payment.balanceDue)} (due before Day 1)</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-mist">Reference</dt>
            <dd className="font-mono text-xs text-ivory">{payment.reference}</dd>
          </div>
        </dl>
      </div>

      <ul className="card-surface mt-6 space-y-6 rounded-2xl p-6 text-left sm:p-8">
        <li className="flex gap-4">
          <Icon icon={Mail01Icon} size={24} className="mt-0.5 shrink-0 text-gold-deep" />
          <p className="text-mist">
            <span className="block font-serif text-xl text-ivory">Check your inbox</span>
            Your confirmation and access details have been sent to {payment.email}. Keep your reference handy for
            check-in.
          </p>
        </li>
        <li className="flex gap-4">
          <Icon icon={SquareLock02Icon} size={24} className="mt-0.5 shrink-0 text-gold-deep" />
          <p className="text-mist">
            <span className="block font-serif text-xl text-ivory">The venue is for confirmed participants</span>
            We will share the venue privately ahead of the event. For accommodation assistance or Team attendee rosters,
            write to{" "}
            <a href="mailto:wealthlab@techifice.com" className="text-gold-deep underline underline-offset-4">
              wealthlab@techifice.com
            </a>
            .
          </p>
        </li>
      </ul>

      <Link href="/" className="btn-ghost mt-10">
        Back to Wealth Lab
      </Link>
    </section>
  )
}

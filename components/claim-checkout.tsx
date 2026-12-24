"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight01Icon, CheckmarkCircle02Icon, InformationCircleIcon, Loading03Icon } from "@hugeicons/core-free-icons"
import { Icon } from "@/components/icon"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  discountedNgn,
  discountedUsd,
  formatNgn,
  formatUsd,
  minInstalment,
  ngn,
  type Ticket,
} from "@/lib/tickets"

type Mode = "full" | "instalment"

interface SwitchOption {
  id: string
  name: string
  discountPercent: number
  href: string
  active: boolean
}

export function ClaimCheckout({
  ticket,
  discountCode,
  discountPercent,
  initialFirstName,
  initialLastName,
  email,
  switchOptions,
}: {
  ticket: Ticket
  discountCode: string
  discountPercent: number
  initialFirstName: string
  initialLastName: string
  email: string
  switchOptions: SwitchOption[]
}) {
  const [mode, setMode] = useState<Mode>("full")
  const [firstName, setFirstName] = useState(initialFirstName)
  const [lastName, setLastName] = useState(initialLastName)
  const [phone, setPhone] = useState("")
  const [partialAmount, setPartialAmount] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const basePrice = ngn(ticket)
  const fullPrice = discountedNgn(ticket, discountPercent)
  const effectiveUsd = discountedUsd(ticket, discountPercent)
  const minAmount = minInstalment(ticket, discountPercent)
  const partial = Number.parseInt(partialAmount, 10) || 0
  const partialValid = partial >= minAmount && partial <= fullPrice
  const amount = mode === "full" ? fullPrice : partial

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    if (mode === "instalment" && !partialValid) {
      setError(`Enter an amount between ${formatNgn(minAmount)} and ${formatNgn(fullPrice)}.`)
      return
    }
    setLoading(true)
    try {
      const response = await fetch("/api/payment/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          amount,
          tierName: ticket.name,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim() || undefined,
          discountCode,
          ...(mode === "instalment" ? { isFlexiblePayment: true, fullPrice, partialAmount: partial } : {}),
        }),
      })
      const data = (await response.json()) as { authorization_url?: string; error?: string }
      if (!response.ok || !data.authorization_url) {
        throw new Error(data.error || "We could not start your payment.")
      }
      window.location.href = data.authorization_url
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "We could not start your payment.")
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="card-surface rounded-2xl p-6 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-6">
          <div>
            <p className="eyebrow">Alumni Exclusive Privilege</p>
            <h1 className="section-title mt-3 text-4xl text-ivory sm:text-5xl">
              {ticket.name} <em>Ticket</em>
            </h1>
            <p className="mt-2 text-sm text-mist">{ticket.summary}</p>
          </div>
          <div className="text-left sm:text-right">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gold px-3 py-1 text-[0.65rem] font-semibold tracking-[0.18em] text-[#2a2208] uppercase">
              <Icon icon={CheckmarkCircle02Icon} size={14} /> {discountPercent}% Off Applied
            </span>
            <p className="mt-3 font-serif text-4xl font-light text-ivory">{formatNgn(fullPrice)}</p>
            <p className="text-xs text-mist">
              <span className="line-through opacity-65">{formatNgn(basePrice)}</span> &nbsp;&middot;&nbsp;{" "}
              {formatUsd(effectiveUsd)}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-line bg-ink-soft/70 px-4 py-3 text-xs leading-relaxed text-mist">
          Your personal single-use alumni privilege is automatically applied for{" "}
          <span className="font-medium text-ivory">{email}</span> &mdash; no code entry needed.
        </div>

        <div
          role="group"
          aria-label="Payment option"
          className="mt-6 grid grid-cols-2 rounded-full border border-line p-1 text-[0.7rem] tracking-[0.14em] uppercase"
        >
          {(["full", "instalment"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`cursor-pointer rounded-full px-3 py-2.5 transition-colors ${
                mode === value ? "bg-gold text-[#2a2208]" : "text-mist hover:text-ivory"
              }`}
            >
              {value === "full" ? "Pay in full" : "Pay in instalments"}
            </button>
          ))}
        </div>

        {mode === "instalment" && (
          <div className="mt-4 flex gap-3 rounded-lg border border-line bg-ink-soft p-4 text-sm text-mist">
            <Icon icon={InformationCircleIcon} size={20} className="mt-0.5 shrink-0 text-accent-bright" />
            <p>
              Commit from {formatNgn(minAmount)} (50% minimum of your discounted price) to hold your seat. The balance
              is due before Day 1.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="claimFirstName">First name</Label>
              <Input
                id="claimFirstName"
                autoComplete="given-name"
                required
                disabled={loading}
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="claimLastName">Last name</Label>
              <Input
                id="claimLastName"
                autoComplete="family-name"
                required
                disabled={loading}
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="claimEmail">Email</Label>
            <Input id="claimEmail" type="email" value={email} readOnly disabled className="opacity-80" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="claimPhone">Phone number{mode === "full" ? " (optional)" : ""}</Label>
            <Input
              id="claimPhone"
              type="tel"
              autoComplete="tel"
              placeholder="08012345678"
              required={mode === "instalment"}
              disabled={loading}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>

          {mode === "instalment" && (
            <div className="space-y-2">
              <Label htmlFor="claimPartial">Commitment amount (₦)</Label>
              <Input
                id="claimPartial"
                type="number"
                inputMode="numeric"
                min={minAmount}
                max={fullPrice}
                step={1}
                placeholder={`Minimum ${minAmount.toLocaleString("en-NG")}`}
                required
                disabled={loading}
                value={partialAmount}
                onChange={(event) => setPartialAmount(event.target.value)}
              />
              {partial > 0 && partial < fullPrice && (
                <p className="text-xs text-accent-bright">
                  Balance after this payment: {formatNgn(fullPrice - partial)}
                </p>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || (mode === "instalment" && !partialValid)}
            className="btn-gold w-full disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <Icon icon={Loading03Icon} size={18} className="animate-spin" /> Redirecting to Payment
              </>
            ) : (
              <>
                Proceed to Payment &mdash; {formatNgn(amount)} <Icon icon={ArrowRight01Icon} size={16} />
              </>
            )}
          </button>
        </form>

        <div className="mt-8 border-t border-line pt-5">
          <p className="text-xs text-mist">Prefer a different ticket category?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {switchOptions.map((option) => (
              <Link
                key={option.id}
                href={option.href}
                className={`rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                  option.active
                    ? "border-gold-deep bg-gold/15 text-ivory"
                    : "border-line text-mist hover:border-accent-bright hover:text-ivory"
                }`}
              >
                {option.name} ({option.discountPercent}% off)
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

import assert from "node:assert/strict"
import test from "node:test"
import {
  checkPayment,
  discountedNgn,
  discountedUsd,
  formatNgn,
  minInstalment,
  ngn,
  tickets,
} from "../lib/tickets.ts"

test("naira prices follow $1 = ₦1,000", () => {
  assert.deepEqual(
    tickets.map((ticket) => [ticket.name, ticket.usd, ngn(ticket)]),
    [
      ["Standard", 100, 100000],
      ["Couples", 150, 150000],
      ["VIP", 200, 200000],
      ["Team", 500, 500000],
    ],
  )
  assert.equal(formatNgn(150000), "₦150,000")
})

test("couples and VIP include accommodation; standard and team get assistance", () => {
  const policy = Object.fromEntries(tickets.map((ticket) => [ticket.id, ticket.accommodation]))
  assert.deepEqual(policy, { standard: "assisted", couples: "included", vip: "included", team: "assisted" })
})

test("payments must match the server-side catalogue", () => {
  assert.equal(checkPayment({ tierName: "VIP", amount: 200000 }).ok, true)
  assert.equal(checkPayment({ tierName: "VIP", amount: 1 }).ok, false)
  assert.equal(checkPayment({ tierName: "Gold", amount: 200000 }).ok, false)
  assert.equal(checkPayment({ tierName: "VIP", amount: "abc" }).ok, false)
})

test("instalments need at least 50% and at most the full price", () => {
  const standard = tickets[0]
  assert.equal(minInstalment(standard), 50000)
  assert.equal(checkPayment({ tierName: "Standard", amount: 50000, isFlexiblePayment: true }).ok, true)
  assert.equal(checkPayment({ tierName: "Standard", amount: 49999, isFlexiblePayment: true }).ok, false)
  assert.equal(checkPayment({ tierName: "Standard", amount: 100001, isFlexiblePayment: true }).ok, false)
})

test("verified dynamic discount cuts ticket prices and validates full & instalment amounts", () => {
  const standard = tickets[0]
  assert.equal(discountedNgn(standard, 50), 50000)
  assert.equal(discountedUsd(standard, 50), 50)
  assert.equal(minInstalment(standard, 50), 25000)
  assert.equal(discountedNgn(standard, 25), 75000)

  const discount = { code: "WL-TEST50", discountPercent: 50 }
  const fullCheck = checkPayment({ tierName: "VIP", amount: 100000, discount })
  assert.equal(fullCheck.ok, true)
  if (fullCheck.ok) {
    assert.equal(fullCheck.originalPrice, 200000)
    assert.equal(fullCheck.effectivePrice, 100000)
    assert.equal(fullCheck.discountCode, "WL-TEST50")
    assert.equal(fullCheck.discountPercent, 50)
  }

  assert.equal(checkPayment({ tierName: "VIP", amount: 200000, discount }).ok, false)
  assert.equal(checkPayment({ tierName: "Standard", amount: 25000, isFlexiblePayment: true, discount }).ok, true)
  assert.equal(checkPayment({ tierName: "Standard", amount: 24999, isFlexiblePayment: true, discount }).ok, false)
  assert.equal(checkPayment({ tierName: "Standard", amount: 50001, isFlexiblePayment: true, discount }).ok, false)
})

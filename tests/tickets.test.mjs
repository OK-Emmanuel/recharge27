import assert from "node:assert/strict"
import test from "node:test"
import {
  checkPayment,
  DISCOUNT_CODE,
  discountedNgn,
  discountedUsd,
  formatNgn,
  isValidDiscountCode,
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

test("reusable discount code slashes ticket prices by 50% and validates server-side", () => {
  assert.equal(isValidDiscountCode(DISCOUNT_CODE), true)
  assert.equal(isValidDiscountCode(`  ${DISCOUNT_CODE.toLowerCase()}  `), true)
  assert.equal(isValidDiscountCode("INVALID"), false)

  const standard = tickets[0]
  assert.equal(discountedNgn(standard, DISCOUNT_CODE), 50000)
  assert.equal(discountedUsd(standard, DISCOUNT_CODE), 50)
  assert.equal(minInstalment(standard, DISCOUNT_CODE), 25000)

  const fullCheck = checkPayment({ tierName: "VIP", amount: 100000, discountCode: DISCOUNT_CODE.toLowerCase() })
  assert.equal(fullCheck.ok, true)
  if (fullCheck.ok) {
    assert.equal(fullCheck.originalPrice, 200000)
    assert.equal(fullCheck.effectivePrice, 100000)
    assert.equal(fullCheck.discountCode, DISCOUNT_CODE)
  }

  assert.equal(checkPayment({ tierName: "VIP", amount: 200000, discountCode: DISCOUNT_CODE }).ok, false)
  assert.equal(checkPayment({ tierName: "VIP", amount: 100000, discountCode: "NOPE" }).ok, false)

  assert.equal(
    checkPayment({ tierName: "Standard", amount: 25000, isFlexiblePayment: true, discountCode: DISCOUNT_CODE }).ok,
    true,
  )
  assert.equal(
    checkPayment({ tierName: "Standard", amount: 24999, isFlexiblePayment: true, discountCode: DISCOUNT_CODE }).ok,
    false,
  )
  assert.equal(
    checkPayment({ tierName: "Standard", amount: 50001, isFlexiblePayment: true, discountCode: DISCOUNT_CODE }).ok,
    false,
  )
})

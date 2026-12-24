import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import {
  evaluateDiscountCode,
  generateDiscountCode,
  isValidCodeFormat,
  normalizeDiscountCode,
  parseDiscountCodesJson,
  serializeDiscountCodesJson,
  validateCreateDiscountCode,
  validateUpdateDiscountCode,
} from "../lib/discount-codes.ts"

test("seed JSON marks WEALTHLAB50 as already used so it cannot be reused", () => {
  const raw = readFileSync(path.join(process.cwd(), "data", "discount-codes.json"), "utf8")
  const parsed = parseDiscountCodesJson(JSON.parse(raw))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return

  const legacy = parsed.codes.find((item) => item.code === "WEALTHLAB50")
  assert.ok(legacy, "WEALTHLAB50 should exist in seed JSON")
  assert.equal(legacy.status, "used")
  assert.equal(legacy.usesCount, 1)
  assert.equal(legacy.maxUses, 1)

  const evalResult = evaluateDiscountCode(legacy)
  assert.equal(evalResult.ok, false)
  if (!evalResult.ok) {
    assert.equal(evalResult.reason, "used")
  }
})

test("code formatting, generation, and single-use evaluation enforce status rules", () => {
  const generated = generateDiscountCode("wl")
  assert.equal(isValidCodeFormat(generated), true)
  assert.ok(generated.startsWith("WL-"))
  assert.equal(normalizeDiscountCode("  wl-abc123 "), "WL-ABC123")

  assert.equal(evaluateDiscountCode(null).ok, false)

  const activeCode = {
    code: "WL-ONEUSE",
    discountPercent: 50,
    status: "active",
    maxUses: 1,
    usesCount: 0,
    note: "",
    usedBy: null,
    usedAt: null,
    usedReference: null,
    paymentConfirmedAt: null,
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
    createdBy: "admin",
  }

  assert.equal(evaluateDiscountCode(activeCode).ok, true)

  const blocked = evaluateDiscountCode({ ...activeCode, status: "blocked" })
  assert.equal(blocked.ok, false)
  if (!blocked.ok) assert.equal(blocked.reason, "blocked")

  const exhausted = evaluateDiscountCode({ ...activeCode, usesCount: 1 })
  assert.equal(exhausted.ok, false)
  if (!exhausted.ok) assert.equal(exhausted.reason, "used")
})

test("create, update, and JSON round-trip validation reject malformed input", () => {
  const created = validateCreateDiscountCode({ code: "  help-01 ", note: "For Ada" })
  assert.equal(created.ok, true)
  if (created.ok) {
    assert.equal(created.input.code, "HELP-01")
    assert.equal(created.input.discountPercent, 50)
    assert.equal(created.input.maxUses, 1)
    assert.equal(created.input.status, "active")
  }

  assert.equal(validateCreateDiscountCode({ code: "X" }).ok, false)
  assert.equal(validateCreateDiscountCode({ code: "VALID1", discountPercent: 100 }).ok, false)
  assert.equal(validateCreateDiscountCode({ code: "VALID1", maxUses: 0 }).ok, false)

  assert.equal(validateUpdateDiscountCode({ action: "block" }).ok, true)
  assert.equal(validateUpdateDiscountCode({ action: "activate" }).ok, true)
  assert.equal(validateUpdateDiscountCode({ action: "reset" }).ok, true)
  assert.equal(validateUpdateDiscountCode({ action: "invalid" }).ok, false)
  assert.equal(validateUpdateDiscountCode({}).ok, false)

  const json = serializeDiscountCodesJson([
    {
      code: "WL-JSON1",
      discountPercent: 50,
      status: "active",
      maxUses: 1,
      usesCount: 0,
      note: "Round-trip",
      usedBy: null,
      usedAt: null,
      usedReference: null,
      paymentConfirmedAt: null,
      createdAt: "2026-12-24T00:00:00.000Z",
      updatedAt: "2026-12-24T00:00:00.000Z",
      createdBy: "admin",
    },
  ])
  const roundTripped = parseDiscountCodesJson(JSON.parse(json))
  assert.equal(roundTripped.ok, true)
  if (roundTripped.ok) {
    assert.equal(roundTripped.codes.length, 1)
    assert.equal(roundTripped.codes[0].code, "WL-JSON1")
  }

  const duplicate = parseDiscountCodesJson({
    codes: [{ code: "DUP-01" }, { code: "dup-01" }],
  })
  assert.equal(duplicate.ok, false)
})

import { NextRequest, NextResponse } from "next/server"
import { evaluateDiscountCode, normalizeDiscountCode } from "@/lib/discount-codes"
import { getDiscountCode } from "@/lib/discount-codes-store"

const headers = { "Cache-Control": "no-store" }

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const code = normalizeDiscountCode(body?.code)
    if (!code) {
      return NextResponse.json({ valid: false, error: "Enter a code." }, { status: 400, headers })
    }

    const record = await getDiscountCode(code)
    const evaluation = evaluateDiscountCode(record)
    if (!evaluation.ok) {
      return NextResponse.json({ valid: false, error: evaluation.error }, { status: 200, headers })
    }

    return NextResponse.json(
      {
        valid: true,
        code: evaluation.record.code,
        discountPercent: evaluation.record.discountPercent,
      },
      { status: 200, headers },
    )
  } catch (error: unknown) {
    console.error("Discount code validation error:", error)
    return NextResponse.json(
      { valid: false, error: "Unable to verify code right now. Please try again." },
      { status: 500, headers },
    )
  }
}

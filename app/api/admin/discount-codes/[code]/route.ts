import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { isValidCodeFormat, normalizeDiscountCode, validateUpdateDiscountCode } from "@/lib/discount-codes"
import { deleteDiscountCode, listDiscountCodes, updateDiscountCode } from "@/lib/discount-codes-store"

const headers = { "Cache-Control": "no-store" }

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin")
  if (!origin) return true
  return origin === new URL(request.url).origin
}

export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const session = await auth()
  if (session?.user?.role !== "admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers })
  }
  if (!sameOrigin(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin" }, { status: 403, headers })
  }

  const { code: rawParam } = await params
  const code = normalizeDiscountCode(decodeURIComponent(rawParam))
  if (!isValidCodeFormat(code)) {
    return NextResponse.json({ ok: false, error: "Invalid code." }, { status: 400, headers })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400, headers })
  }

  const validated = validateUpdateDiscountCode(body)
  if (!validated.ok) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400, headers })
  }

  try {
    const result = await updateDiscountCode(code, validated.patch)
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status, headers })
    }
    const codes = await listDiscountCodes()
    return NextResponse.json({ ok: true, record: result.record, codes }, { headers })
  } catch (error: unknown) {
    console.error("Failed to update discount code:", error)
    return NextResponse.json({ ok: false, error: "Could not update discount code." }, { status: 500, headers })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const session = await auth()
  if (session?.user?.role !== "admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers })
  }
  if (!sameOrigin(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin" }, { status: 403, headers })
  }

  const { code: rawParam } = await params
  const code = normalizeDiscountCode(decodeURIComponent(rawParam))
  if (!isValidCodeFormat(code)) {
    return NextResponse.json({ ok: false, error: "Invalid code." }, { status: 400, headers })
  }

  try {
    const removed = await deleteDiscountCode(code)
    if (!removed) {
      return NextResponse.json({ ok: false, error: "Code not found." }, { status: 404, headers })
    }
    const codes = await listDiscountCodes()
    return NextResponse.json({ ok: true, codes }, { headers })
  } catch (error: unknown) {
    console.error("Failed to delete discount code:", error)
    return NextResponse.json({ ok: false, error: "Could not delete discount code." }, { status: 500, headers })
  }
}

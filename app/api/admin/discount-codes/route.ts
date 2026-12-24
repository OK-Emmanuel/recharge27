import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import {
  parseDiscountCodesJson,
  validateCreateDiscountCode,
} from "@/lib/discount-codes"
import {
  createDiscountCode,
  importDiscountCodes,
  listDiscountCodes,
} from "@/lib/discount-codes-store"

const headers = { "Cache-Control": "no-store" }

async function requireAdmin() {
  const session = await auth()
  if (session?.user?.role !== "admin") return null
  return session
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin")
  if (!origin) return true
  return origin === new URL(request.url).origin
}

export async function GET() {
  const session = await requireAdmin()
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers })
  }

  try {
    const codes = await listDiscountCodes()
    return NextResponse.json({ ok: true, codes }, { headers })
  } catch (error: unknown) {
    console.error("Failed to list discount codes:", error)
    return NextResponse.json({ ok: false, error: "Failed to load discount codes." }, { status: 500, headers })
  }
}

export async function POST(request: Request) {
  const session = await requireAdmin()
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers })
  }
  if (!sameOrigin(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin" }, { status: 403, headers })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400, headers })
  }

  try {
    if (body && typeof body === "object" && "importJson" in body) {
      const payload = body as { importJson: unknown; mode?: unknown }
      const mode = payload.mode === "replace" ? "replace" : "merge"
      const parsed = parseDiscountCodesJson(payload.importJson)
      if (!parsed.ok) {
        return NextResponse.json({ ok: false, error: parsed.error }, { status: 400, headers })
      }
      const codes = await importDiscountCodes(parsed.codes, mode)
      return NextResponse.json({ ok: true, codes }, { status: 200, headers })
    }

    const validated = validateCreateDiscountCode(body)
    if (!validated.ok) {
      return NextResponse.json({ ok: false, error: validated.error }, { status: 400, headers })
    }

    const result = await createDiscountCode({
      ...validated.input,
      createdBy: session.user?.email ?? "admin",
    })
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status, headers })
    }

    const codes = await listDiscountCodes()
    return NextResponse.json({ ok: true, record: result.record, codes }, { status: 201, headers })
  } catch (error: unknown) {
    console.error("Failed to create or import discount code:", error)
    return NextResponse.json({ ok: false, error: "Could not save discount code." }, { status: 500, headers })
  }
}

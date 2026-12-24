import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getEmailStudioSnapshot } from "@/lib/email-admin"

const headers = { "Cache-Control": "no-store" }

export async function GET(request: Request) {
  const session = await auth()
  if (session?.user?.role !== "admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers })
  }

  try {
    const origin = new URL(request.url).origin
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || origin
    const snapshot = await getEmailStudioSnapshot(siteUrl)
    return NextResponse.json({ ok: true, snapshot }, { headers })
  } catch (error: unknown) {
    console.error("Failed to load email marketing snapshot:", error)
    return NextResponse.json({ ok: false, error: "Failed to load email studio." }, { status: 500, headers })
  }
}

import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { listDiscountCodes } from "@/lib/discount-codes-store"
import { DiscountCodesManager } from "@/components/admin/discount-codes-manager"

export default async function AdminDiscountCodesPage() {
  const session = await auth()

  if (!session || session.user?.role !== "admin") {
    redirect("/admin/login")
  }

  const codes = await listDiscountCodes()

  return (
    <div className="container mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div>
        <h1 className="mb-2 text-3xl font-bold text-foreground">Discount Codes</h1>
        <p className="text-muted-foreground">
          Create single-use assistance codes, block or reactivate existing codes, and manage your JSON code list.
        </p>
      </div>
      <DiscountCodesManager initialCodes={codes} />
    </div>
  )
}

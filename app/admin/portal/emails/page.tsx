import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getEmailStudioSnapshot } from "@/lib/email-admin"
import { EmailMarketingManager } from "@/components/admin/email-marketing-manager"

export default async function AdminEmailsPage() {
  const session = await auth()

  if (!session || session.user?.role !== "admin") {
    redirect("/admin/login")
  }

  const snapshot = await getEmailStudioSnapshot()

  return (
    <div className="container mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div>
        <h1 className="mb-2 text-3xl font-bold text-foreground">Email Marketing &amp; Notifications</h1>
        <p className="text-muted-foreground">
          Preview templates, manage segmented JSON audiences, send test emails, and trigger deduplicated campaigns via
          SendGrid.
        </p>
      </div>
      <EmailMarketingManager initialSnapshot={snapshot} />
    </div>
  )
}

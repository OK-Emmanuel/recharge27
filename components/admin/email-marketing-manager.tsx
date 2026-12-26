"use client"

import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { StatusBadge } from "@/components/admin/status-badge"
import { Mail, Plus, Send } from "@/components/icons"
import type { EmailStudioSnapshot } from "@/lib/email-admin"
import type { AudienceSegment, CampaignType, EmailKind } from "@/lib/email-campaigns"

type TabId = "campaigns" | "templates" | "audiences" | "logs"

const CAMPAIGN_META: Record<
  CampaignType,
  { title: string; subtitle: string; badge: string }
> = {
  alumni_discount: {
    title: "Exclusive Alumni Discount Campaign",
    subtitle:
      "Targets last episode participants who have not yet paid. Includes one-click claim buttons (Standard 50%, VIP 30%, Couples 30%) that auto-generate single-use codes.",
    badge: "Priority 1",
  },
  waitlist_open: {
    title: "Waitlist Registration Announcement",
    subtitle:
      "Announces Wealth Lab 2027 registration is officially open. Automatically excludes paid buyers and alumni (who receive the exclusive discount instead).",
    badge: "Priority 2",
  },
  cold_outreach: {
    title: "Cold Mailing List Campaign",
    subtitle:
      "Introduces Wealth Lab 2027 to your mailing list. Automatically excludes paid buyers, alumni, waitlist contacts, and anyone already emailed.",
    badge: "Priority 3",
  },
}

const TEMPLATE_META: Record<EmailKind, { label: string; description: string }> = {
  post_payment: {
    label: "Post-Payment Confirmation",
    description: "Sent automatically after a confirmed payment.",
  },
  alumni_christmas: {
    label: "Alumni Christmas Greeting",
    description: "Warm seasonal greeting for past Wealth Lab participants.",
  },
  alumni_discount: {
    label: "Alumni Exclusive Discount",
    description: "50% Standard / 30% VIP & Couples with zero-friction direct links.",
  },
  waitlist_open: {
    label: "Waitlist Announcement",
    description: "Registration open notice for waitlist signups.",
  },
  cold_outreach: {
    label: "Cold Mailing List",
    description: "Cold outreach introducing Wealth Lab 2027.",
  },
}

const SEGMENT_META: Record<AudienceSegment, { label: string; help: string }> = {
  alumni: {
    label: "Alumni (Last Episode)",
    help: "Preloaded with the 13 participants from recharge26/docs/data.md.",
  },
  waitlist: {
    label: "Waitlist",
    help: "People who requested early access. Overlapping alumni are automatically deduplicated.",
  },
  cold: {
    label: "Cold Mailing List",
    help: "Upload or paste your JSON recipient list when ready to launch cold outreach.",
  },
}

function formatDate(iso: string | null): string {
  if (!iso) return "—"
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return "—"
  return parsed.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function EmailMarketingManager({ initialSnapshot }: { initialSnapshot: EmailStudioSnapshot }) {
  const [snapshot, setSnapshot] = useState<EmailStudioSnapshot>(initialSnapshot)
  const [tab, setTab] = useState<TabId>("campaigns")
  const [selectedTemplate, setSelectedTemplate] = useState<EmailKind>("post_payment")
  const [selectedSegment, setSelectedSegment] = useState<AudienceSegment>("cold")
  const [expandedCampaign, setExpandedCampaign] = useState<CampaignType | null>("alumni_discount")

  const [testEmail, setTestEmail] = useState("")
  const [testName, setTestName] = useState("Segun Adedo")
  const [sendingTest, setSendingTest] = useState(false)
  const [sendingCampaign, setSendingCampaign] = useState<CampaignType | null>(null)

  const [singleEmail, setSingleEmail] = useState("")
  const [singleName, setSingleName] = useState("")
  const [buyerEmail, setBuyerEmail] = useState("")
  const [buyerName, setBuyerName] = useState("")
  const [jsonInput, setJsonInput] = useState("")
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge")
  const [savingAudience, setSavingAudience] = useState(false)

  const [banner, setBanner] = useState<{ kind: "ok" | "error"; text: string } | null>(null)

  const totalSent = snapshot.logs.filter((log) => log.status === "sent").length
  const totalFailed = snapshot.logs.filter((log) => log.status === "failed").length

  async function handleSendTest(event: React.FormEvent) {
    event.preventDefault()
    setBanner(null)
    setSendingTest(true)
    try {
      const response = await fetch("/api/admin/emails/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "test",
          kind: selectedTemplate,
          email: testEmail,
          name: testName,
        }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        error?: string
        snapshot?: EmailStudioSnapshot
      }
      if (data.snapshot) setSnapshot(data.snapshot)
      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Failed to send test email.")
      }
      setBanner({
        kind: "ok",
        text: `Test "${TEMPLATE_META[selectedTemplate].label}" email sent to ${testEmail}.`,
      })
    } catch (caught: unknown) {
      setBanner({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Failed to send test email.",
      })
    } finally {
      setSendingTest(false)
    }
  }

  async function handleSendCampaign(campaign: CampaignType) {
    const summary = snapshot.campaigns[campaign]
    if (summary.eligibleCount === 0) return
    const ok = window.confirm(
      `Send "${CAMPAIGN_META[campaign].title}" to ${summary.eligibleCount} eligible recipient${
        summary.eligibleCount === 1 ? "" : "s"
      }? (${summary.excludedCount} excluded/already sent will be skipped automatically.)`,
    )
    if (!ok) return

    setBanner(null)
    setSendingCampaign(campaign)
    try {
      const response = await fetch("/api/admin/emails/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "campaign", campaign }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        sent?: number
        failed?: number
        skipped?: number
        error?: string
        errors?: Array<{ email: string; error: string }>
        snapshot?: EmailStudioSnapshot
      }
      if (data.snapshot) setSnapshot(data.snapshot)
      if (!response.ok && !data.sent) {
        throw new Error(data.error || "Campaign send failed.")
      }
      const firstError = data.errors?.[0]
      setBanner({
        kind: (data.failed ?? 0) > 0 ? "error" : "ok",
        text: `Campaign completed: ${data.sent ?? 0} sent, ${data.failed ?? 0} failed, ${data.skipped ?? 0} skipped.${
          firstError ? ` First error (${firstError.email}): ${firstError.error}` : ""
        }`,
      })
    } catch (caught: unknown) {
      setBanner({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Campaign send failed.",
      })
    } finally {
      setSendingCampaign(null)
    }
  }

  async function handleAddSingle(event: React.FormEvent) {
    event.preventDefault()
    setBanner(null)
    setSavingAudience(true)
    try {
      const response = await fetch("/api/admin/emails/audiences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segment: selectedSegment,
          email: singleEmail,
          name: singleName,
        }),
      })
      const data = (await response.json()) as { ok?: boolean; error?: string; snapshot?: EmailStudioSnapshot }
      if (!response.ok || !data.ok || !data.snapshot) {
        throw new Error(data.error || "Could not add contact.")
      }
      setSnapshot(data.snapshot)
      setSingleEmail("")
      setSingleName("")
      setBanner({ kind: "ok", text: `Added contact to ${SEGMENT_META[selectedSegment].label}.` })
    } catch (caught: unknown) {
      setBanner({ kind: "error", text: caught instanceof Error ? caught.message : "Could not add contact." })
    } finally {
      setSavingAudience(false)
    }
  }

  async function handleImportJson(event: React.FormEvent) {
    event.preventDefault()
    setBanner(null)
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonInput)
    } catch {
      setBanner({ kind: "error", text: "Invalid JSON syntax. Please check your file or input." })
      return
    }
    setSavingAudience(true)
    try {
      const response = await fetch("/api/admin/emails/audiences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segment: selectedSegment,
          importJson: parsed,
          mode: importMode,
        }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        importedCount?: number
        error?: string
        snapshot?: EmailStudioSnapshot
      }
      if (!response.ok || !data.ok || !data.snapshot) {
        throw new Error(data.error || "JSON import failed.")
      }
      setSnapshot(data.snapshot)
      setJsonInput("")
      setBanner({
        kind: "ok",
        text: `Imported ${data.importedCount ?? 0} contact(s) into ${SEGMENT_META[selectedSegment].label} (${importMode}).`,
      })
    } catch (caught: unknown) {
      setBanner({ kind: "error", text: caught instanceof Error ? caught.message : "JSON import failed." })
    } finally {
      setSavingAudience(false)
    }
  }

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      setJsonInput(text)
    } catch {
      setBanner({ kind: "error", text: "Could not read the selected JSON file." })
    }
  }

  async function handleRemoveContact(segment: AudienceSegment, email: string) {
    setBanner(null)
    try {
      const response = await fetch("/api/admin/emails/audiences", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ segment, email }),
      })
      const data = (await response.json()) as { ok?: boolean; error?: string; snapshot?: EmailStudioSnapshot }
      if (!response.ok || !data.ok || !data.snapshot) {
        throw new Error(data.error || "Could not remove contact.")
      }
      setSnapshot(data.snapshot)
      setBanner({ kind: "ok", text: `Removed ${email} from ${SEGMENT_META[segment].label}.` })
    } catch (caught: unknown) {
      setBanner({ kind: "error", text: caught instanceof Error ? caught.message : "Could not remove contact." })
    }
  }

  async function handleAddManualBuyer(event: React.FormEvent) {
    event.preventDefault()
    setBanner(null)
    setSavingAudience(true)
    try {
      const response = await fetch("/api/admin/emails/audiences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ segment: "paid", email: buyerEmail, name: buyerName }),
      })
      const data = (await response.json()) as { ok?: boolean; error?: string; snapshot?: EmailStudioSnapshot }
      if (!response.ok || !data.ok || !data.snapshot) {
        throw new Error(data.error || "Could not record buyer.")
      }
      setSnapshot(data.snapshot)
      setBuyerEmail("")
      setBuyerName("")
      setBanner({
        kind: "ok",
        text: "Buyer recorded. They are now automatically excluded from all marketing campaigns.",
      })
    } catch (caught: unknown) {
      setBanner({ kind: "error", text: caught instanceof Error ? caught.message : "Could not record buyer." })
    } finally {
      setSavingAudience(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Sender Status & Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader className="pb-2">
            <CardDescription>SendGrid Status</CardDescription>
            <CardTitle className="mt-1 flex items-center gap-2 text-lg font-medium">
              <StatusBadge tone={snapshot.config.configured ? "success" : "danger"} dot>
                {snapshot.config.configured ? "Connected" : "Missing API Key"}
              </StatusBadge>
            </CardTitle>
            <p className="pt-1 text-xs text-muted-foreground">
              From: <code className="font-mono">{snapshot.config.fromEmail}</code>
              <br />
              Reply-To: <code className="font-mono">{snapshot.config.replyTo}</code>
            </p>
          </CardHeader>
        </Card>

        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader className="pb-2">
            <CardDescription>Alumni Eligible</CardDescription>
            <CardTitle className="text-3xl font-light text-foreground">
              {snapshot.campaigns.alumni_discount.eligibleCount}
              <span className="ml-2 text-sm text-muted-foreground">
                / {snapshot.campaigns.alumni_discount.totalInSegment}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader className="pb-2">
            <CardDescription>Waitlist &amp; Cold Eligible</CardDescription>
            <CardTitle className="text-3xl font-light text-foreground">
              {snapshot.campaigns.waitlist_open.eligibleCount + snapshot.campaigns.cold_outreach.eligibleCount}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {snapshot.campaigns.waitlist_open.eligibleCount} waitlist &middot;{" "}
              {snapshot.campaigns.cold_outreach.eligibleCount} cold
            </p>
          </CardHeader>
        </Card>

        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader className="pb-2">
            <CardDescription>Emails Logged</CardDescription>
            <CardTitle className="text-3xl font-light text-foreground">{totalSent}</CardTitle>
            <p className="text-xs text-muted-foreground">
              {snapshot.confirmedPayments.length} paid buyers excluded &middot; {totalFailed} failed
            </p>
          </CardHeader>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {(
          [
            { id: "campaigns", label: "Campaigns & Launch" },
            { id: "templates", label: "Templates & Test Send" },
            { id: "audiences", label: "Audiences (JSON Lists)" },
            { id: "logs", label: `Delivery Log (${snapshot.logs.length})` },
          ] as const
        ).map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={tab === item.id ? "default" : "outline"}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {banner && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${
            banner.kind === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-red-400/30 bg-red-500/10 text-red-300"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* TAB 1: CAMPAIGNS */}
      {tab === "campaigns" && (
        <div className="space-y-4">
          {(["alumni_discount", "waitlist_open", "cold_outreach"] as const).map((campaign) => {
            const meta = CAMPAIGN_META[campaign]
            const summary = snapshot.campaigns[campaign]
            const isExpanded = expandedCampaign === campaign
            const isSending = sendingCampaign === campaign

            return (
              <Card key={campaign} className="bg-[var(--card)] border-[var(--border)]">
                <CardHeader className="gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{meta.badge}</Badge>
                      <CardTitle className="text-foreground">{meta.title}</CardTitle>
                    </div>
                    <CardDescription className="max-w-2xl">{meta.subtitle}</CardDescription>
                    <div className="flex flex-wrap gap-2 pt-2 text-xs">
                      <StatusBadge tone="success" dot>
                        {summary.eligibleCount} eligible to send
                      </StatusBadge>
                      <StatusBadge tone="neutral">{summary.excludedCount} auto-excluded</StatusBadge>
                      <StatusBadge tone="info">{summary.alreadySentCount} already sent</StatusBadge>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedTemplate(campaign)
                        setTab("templates")
                      }}
                    >
                      Preview Template
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setExpandedCampaign(isExpanded ? null : campaign)}
                    >
                      {isExpanded ? "Hide Recipients" : `View Recipients (${summary.totalInSegment})`}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        !snapshot.config.configured || summary.eligibleCount === 0 || sendingCampaign !== null
                      }
                      onClick={() => void handleSendCampaign(campaign)}
                    >
                      <Send className="h-4 w-4" />
                      {isSending
                        ? "Sending..."
                        : `Send to ${summary.eligibleCount}`}
                    </Button>
                  </div>
                </CardHeader>

                {isExpanded && (
                  <CardContent className="border-t border-border pt-4">
                    {summary.candidates.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No contacts in this list yet. Switch to the{" "}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSegment(summary.segment)
                            setTab("audiences")
                          }}
                          className="cursor-pointer underline underline-offset-4 hover:text-foreground"
                        >
                          Audiences tab
                        </button>{" "}
                        to upload a JSON list.
                      </p>
                    ) : (
                      <div className="divide-y divide-border rounded-lg border border-border">
                        {summary.candidates.map((candidate) => (
                          <div
                            key={candidate.email}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                          >
                            <div>
                              <span className="font-medium text-foreground">
                                {candidate.name || candidate.email}
                              </span>
                              {candidate.name && (
                                <span className="ml-2 text-xs text-muted-foreground">{candidate.email}</span>
                              )}
                            </div>
                            {candidate.eligible ? (
                              <StatusBadge tone="success">Eligible</StatusBadge>
                            ) : (
                              <StatusBadge tone="neutral">{candidate.exclusionReason}</StatusBadge>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            )
          })}
        </div>
      )}

      {/* TAB 2: TEMPLATES & TEST SEND */}
      {tab === "templates" && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(TEMPLATE_META) as EmailKind[]).map((kind) => (
              <Button
                key={kind}
                type="button"
                size="sm"
                variant={selectedTemplate === kind ? "default" : "outline"}
                onClick={() => setSelectedTemplate(kind)}
              >
                {TEMPLATE_META[kind].label}
              </Button>
            ))}
          </div>

          <Card className="bg-[var(--card)] border-[var(--border)]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-foreground">
                <Mail className="h-5 w-5 text-[var(--accent-bright)]" />
                Send Test Email &mdash; {TEMPLATE_META[selectedTemplate].label}
              </CardTitle>
              <CardDescription>
                {TEMPLATE_META[selectedTemplate].description} Test sends are marked internally and will never block
                real campaign delivery.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSendTest} className="grid gap-4 sm:grid-cols-12">
                <div className="space-y-2 sm:col-span-5">
                  <Label htmlFor="testEmail">Recipient email</Label>
                  <Input
                    id="testEmail"
                    type="email"
                    required
                    value={testEmail}
                    disabled={sendingTest}
                    onChange={(event) => setTestEmail(event.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
                <div className="space-y-2 sm:col-span-4">
                  <Label htmlFor="testName">Sample name</Label>
                  <Input
                    id="testName"
                    value={testName}
                    disabled={sendingTest}
                    onChange={(event) => setTestName(event.target.value)}
                    placeholder="Segun Adedo"
                  />
                </div>
                <div className="flex items-end sm:col-span-3">
                  <Button type="submit" disabled={sendingTest || !snapshot.config.configured} className="w-full">
                    <Send className="h-4 w-4" />
                    {sendingTest ? "Sending..." : "Send Test"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="bg-[var(--card)] border-[var(--border)]">
            <CardHeader className="border-b border-border">
              <CardTitle className="text-base text-foreground">
                Subject: {snapshot.previews[selectedTemplate].subject}
              </CardTitle>
              <CardDescription>
                From: {snapshot.config.fromName} &lt;{snapshot.config.fromEmail}&gt; &nbsp;&middot;&nbsp; Reply-To:{" "}
                {snapshot.config.replyTo}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <iframe
                title={`Email preview: ${TEMPLATE_META[selectedTemplate].label}`}
                srcDoc={snapshot.previews[selectedTemplate].html}
                className="h-[760px] w-full rounded-xl border border-border bg-[#0f0d1e]"
                sandbox="allow-popups allow-popups-to-escape-sandbox"
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: AUDIENCES (JSON IMPORT / MANAGEMENT) */}
      {tab === "audiences" && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {(["alumni", "waitlist", "cold"] as const).map((seg) => (
              <Button
                key={seg}
                type="button"
                size="sm"
                variant={selectedSegment === seg ? "default" : "outline"}
                onClick={() => setSelectedSegment(seg)}
              >
                {SEGMENT_META[seg].label} ({snapshot.audiences[seg].length})
              </Button>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="bg-[var(--card)] border-[var(--border)]">
              <CardHeader>
                <CardTitle className="text-foreground">
                  Upload or Paste JSON &mdash; {SEGMENT_META[selectedSegment].label}
                </CardTitle>
                <CardDescription>{SEGMENT_META[selectedSegment].help}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="audienceFile">Load a .json file</Label>
                  <Input
                    id="audienceFile"
                    type="file"
                    accept=".json,application/json"
                    onChange={(event) => void handleFileUpload(event)}
                  />
                </div>

                <form onSubmit={handleImportJson} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="audienceJson">JSON payload</Label>
                    <div className="flex gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setImportMode("merge")}
                        className={`cursor-pointer rounded border px-2 py-0.5 ${
                          importMode === "merge"
                            ? "border-primary bg-primary/20 text-foreground"
                            : "border-border text-muted-foreground"
                        }`}
                      >
                        Merge
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportMode("replace")}
                        className={`cursor-pointer rounded border px-2 py-0.5 ${
                          importMode === "replace"
                            ? "border-destructive bg-destructive/20 text-foreground"
                            : "border-border text-muted-foreground"
                        }`}
                      >
                        Replace
                      </button>
                    </div>
                  </div>
                  <Textarea
                    id="audienceJson"
                    rows={6}
                    value={jsonInput}
                    disabled={savingAudience}
                    onChange={(event) => setJsonInput(event.target.value)}
                    placeholder={'[\n  "person1@example.com",\n  { "email": "person2@example.com", "name": "Ada Obi" }\n]'}
                    className="font-mono text-xs"
                  />
                  <Button type="submit" disabled={savingAudience || !jsonInput.trim()}>
                    {savingAudience ? "Importing..." : `Import JSON (${importMode})`}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card className="bg-[var(--card)] border-[var(--border)]">
                <CardHeader>
                  <CardTitle className="text-foreground">Add Single Contact</CardTitle>
                  <CardDescription>
                    Add an individual email into {SEGMENT_META[selectedSegment].label}.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAddSingle} className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="singleEmail">Email</Label>
                      <Input
                        id="singleEmail"
                        type="email"
                        required
                        value={singleEmail}
                        disabled={savingAudience}
                        onChange={(event) => setSingleEmail(event.target.value)}
                        placeholder="contact@example.com"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="singleName">Name (optional)</Label>
                      <Input
                        id="singleName"
                        value={singleName}
                        disabled={savingAudience}
                        onChange={(event) => setSingleName(event.target.value)}
                        placeholder="Full name"
                      />
                    </div>
                    <Button type="submit" disabled={savingAudience}>
                      <Plus className="h-4 w-4" /> Add Contact
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="bg-[var(--card)] border-[var(--border)]">
                <CardHeader>
                  <CardTitle className="text-foreground">
                    Confirmed Buyers Exclusion ({snapshot.confirmedPayments.length})
                  </CardTitle>
                  <CardDescription>
                    Online buyers are added automatically upon payment. Record any offline/bank-transfer buyer here so
                    they never receive sales campaigns.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAddManualBuyer} className="flex flex-wrap gap-2">
                    <Input
                      type="email"
                      required
                      value={buyerEmail}
                      disabled={savingAudience}
                      onChange={(event) => setBuyerEmail(event.target.value)}
                      placeholder="buyer@example.com"
                      className="min-w-[180px] flex-1"
                    />
                    <Input
                      value={buyerName}
                      disabled={savingAudience}
                      onChange={(event) => setBuyerName(event.target.value)}
                      placeholder="Name (optional)"
                      className="min-w-[140px] flex-1"
                    />
                    <Button type="submit" variant="outline" disabled={savingAudience}>
                      Exclude Buyer
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          </div>

          <Card className="bg-[var(--card)] border-[var(--border)]">
            <CardHeader>
              <CardTitle className="text-foreground">
                Contacts in {SEGMENT_META[selectedSegment].label} ({snapshot.audiences[selectedSegment].length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {snapshot.audiences[selectedSegment].length === 0 ? (
                <p className="text-sm text-muted-foreground">No contacts yet.</p>
              ) : (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {snapshot.audiences[selectedSegment].map((contact) => (
                    <div
                      key={contact.email}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                    >
                      <div>
                        <span className="font-medium text-foreground">{contact.name || contact.email}</span>
                        {contact.name && (
                          <span className="ml-2 text-xs text-muted-foreground">{contact.email}</span>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleRemoveContact(selectedSegment, contact.email)}
                        className="h-7 text-xs text-red-300 hover:bg-red-500/10 hover:text-red-200"
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: DELIVERY LOG */}
      {tab === "logs" && (
        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader>
            <CardTitle className="text-foreground">Delivery Log</CardTitle>
            <CardDescription>
              Audit trail of automated post-payment confirmations, campaign broadcasts, and test sends.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {snapshot.logs.length === 0 ? (
              <p className="rounded-lg border border-border bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">
                No emails have been sent yet.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {snapshot.logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={log.status === "sent" ? "success" : "danger"} dot>
                          {log.status}
                        </StatusBadge>
                        <Badge variant="outline">{TEMPLATE_META[log.kind]?.label ?? log.kind}</Badge>
                        {log.metadata?.isTest === true && <Badge variant="secondary">Test</Badge>}
                        <span className="font-medium text-foreground">{log.recipientEmail}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{log.subject}</p>
                      {log.errorMessage && <p className="text-xs text-red-300">{log.errorMessage}</p>}
                    </div>
                    <div className="text-xs text-muted-foreground sm:text-right">
                      <div>{formatDate(log.createdAt)}</div>
                      {log.providerMessageId && (
                        <div className="font-mono opacity-75">{log.providerMessageId.slice(0, 18)}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

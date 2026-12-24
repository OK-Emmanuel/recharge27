"use client"

import { useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { StatusBadge, type StatusTone } from "@/components/admin/status-badge"
import { Check, Download, Plus, Search, Ticket } from "@/components/icons"
import {
  generateDiscountCode,
  serializeDiscountCodesJson,
  type DiscountCodeRecord,
  type DiscountCodeStatus,
} from "@/lib/discount-codes"

type FilterStatus = "all" | DiscountCodeStatus

const STATUS_META: Record<DiscountCodeStatus, { label: string; tone: StatusTone }> = {
  active: { label: "Active", tone: "success" },
  used: { label: "Used", tone: "warning" },
  blocked: { label: "Blocked", tone: "danger" },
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

export function DiscountCodesManager({ initialCodes }: { initialCodes: DiscountCodeRecord[] }) {
  const [codes, setCodes] = useState<DiscountCodeRecord[]>(initialCodes)
  const [codeInput, setCodeInput] = useState("")
  const [discountPercent, setDiscountPercent] = useState("50")
  const [maxUses, setMaxUses] = useState("1")
  const [note, setNote] = useState("")
  const [creating, setCreating] = useState(false)
  const [busyCode, setBusyCode] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [copiedJson, setCopiedJson] = useState(false)
  const [filter, setFilter] = useState<FilterStatus>("all")
  const [query, setQuery] = useState("")
  const [banner, setBanner] = useState<{ kind: "ok" | "error"; text: string } | null>(null)
  const [showJsonPanel, setShowJsonPanel] = useState(false)
  const [importText, setImportText] = useState("")
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge")
  const [importing, setImporting] = useState(false)

  const stats = useMemo(() => {
    let active = 0
    let used = 0
    let blocked = 0
    let redemptions = 0
    for (const item of codes) {
      if (item.status === "active") active += 1
      else if (item.status === "used") used += 1
      else if (item.status === "blocked") blocked += 1
      redemptions += item.usesCount
    }
    return { active, used, blocked, total: codes.length, redemptions }
  }, [codes])

  const filteredCodes = useMemo(() => {
    const q = query.trim().toLowerCase()
    return codes.filter((item) => {
      if (filter !== "all" && item.status !== filter) return false
      if (!q) return true
      return (
        item.code.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        (item.usedBy ?? "").toLowerCase().includes(q)
      )
    })
  }, [codes, filter, query])

  const jsonSnapshot = useMemo(() => serializeDiscountCodesJson(codes), [codes])

  async function handleCopyCode(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedCode(value)
      window.setTimeout(() => setCopiedCode((curr) => (curr === value ? null : curr)), 1800)
    } catch {
      setBanner({ kind: "error", text: "Could not copy to clipboard." })
    }
  }

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(jsonSnapshot)
      setCopiedJson(true)
      window.setTimeout(() => setCopiedJson(false), 1800)
    } catch {
      setBanner({ kind: "error", text: "Could not copy JSON." })
    }
  }

  function handleDownloadJson() {
    const blob = new Blob([jsonSnapshot], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "discount-codes.json"
    anchor.click()
    URL.revokeObjectURL(url)
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault()
    setBanner(null)
    const finalCode = codeInput.trim() || generateDiscountCode("WL")
    setCreating(true)
    try {
      const response = await fetch("/api/admin/discount-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: finalCode,
          discountPercent: Number.parseInt(discountPercent, 10) || 50,
          maxUses: Number.parseInt(maxUses, 10) || 1,
          note,
          status: "active",
        }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        record?: DiscountCodeRecord
        codes?: DiscountCodeRecord[]
        error?: string
      }
      if (!response.ok || !data.ok || !data.codes) {
        throw new Error(data.error || "Could not create discount code.")
      }
      setCodes(data.codes)
      setCodeInput("")
      setDiscountPercent("50")
      setMaxUses("1")
      setNote("")
      setBanner({
        kind: "ok",
        text: `Created ${data.record?.code ?? finalCode} (${data.record?.discountPercent ?? 50}% off, ${data.record?.maxUses ?? 1} use${(data.record?.maxUses ?? 1) === 1 ? "" : "s"}).`,
      })
    } catch (caught: unknown) {
      setBanner({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Could not create discount code.",
      })
    } finally {
      setCreating(false)
    }
  }

  async function handleAction(code: string, action: "block" | "activate" | "reset") {
    setBanner(null)
    setBusyCode(code)
    try {
      const response = await fetch(`/api/admin/discount-codes/${encodeURIComponent(code)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        codes?: DiscountCodeRecord[]
        error?: string
      }
      if (!response.ok || !data.ok || !data.codes) {
        throw new Error(data.error || "Could not update code.")
      }
      setCodes(data.codes)
      const label =
        action === "block" ? "blocked" : action === "reset" ? "reset and reactivated" : "activated"
      setBanner({ kind: "ok", text: `${code} has been ${label}.` })
    } catch (caught: unknown) {
      setBanner({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Could not update code.",
      })
    } finally {
      setBusyCode(null)
    }
  }

  async function handleDelete(code: string) {
    if (!window.confirm(`Delete discount code "${code}" permanently?`)) return
    setBanner(null)
    setBusyCode(code)
    try {
      const response = await fetch(`/api/admin/discount-codes/${encodeURIComponent(code)}`, {
        method: "DELETE",
      })
      const data = (await response.json()) as {
        ok?: boolean
        codes?: DiscountCodeRecord[]
        error?: string
      }
      if (!response.ok || !data.ok || !data.codes) {
        throw new Error(data.error || "Could not delete code.")
      }
      setCodes(data.codes)
      setBanner({ kind: "ok", text: `Deleted ${code}.` })
    } catch (caught: unknown) {
      setBanner({
        kind: "error",
        text: caught instanceof Error ? caught.message : "Could not delete code.",
      })
    } finally {
      setBusyCode(null)
    }
  }

  async function handleImportJson(event: React.FormEvent) {
    event.preventDefault()
    setBanner(null)
    let parsed: unknown
    try {
      parsed = JSON.parse(importText)
    } catch {
      setBanner({ kind: "error", text: "Invalid JSON syntax. Please check your input." })
      return
    }
    setImporting(true)
    try {
      const response = await fetch("/api/admin/discount-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ importJson: parsed, mode: importMode }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        codes?: DiscountCodeRecord[]
        error?: string
      }
      if (!response.ok || !data.ok || !data.codes) {
        throw new Error(data.error || "JSON import failed.")
      }
      setCodes(data.codes)
      setImportText("")
      setBanner({
        kind: "ok",
        text: `Imported JSON (${importMode === "replace" ? "replaced list" : "merged into list"}). ${data.codes.length} total code${data.codes.length === 1 ? "" : "s"}.`,
      })
    } catch (caught: unknown) {
      setBanner({
        kind: "error",
        text: caught instanceof Error ? caught.message : "JSON import failed.",
      })
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader className="pb-2">
            <CardDescription>Active Codes</CardDescription>
            <CardTitle className="text-3xl font-light text-foreground">{stats.active}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader className="pb-2">
            <CardDescription>Used Codes</CardDescription>
            <CardTitle className="text-3xl font-light text-foreground">{stats.used}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader className="pb-2">
            <CardDescription>Blocked Codes</CardDescription>
            <CardTitle className="text-3xl font-light text-foreground">{stats.blocked}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-[var(--card)] border-[var(--border)]">
          <CardHeader className="pb-2">
            <CardDescription>Total Redemptions</CardDescription>
            <CardTitle className="text-3xl font-light text-foreground">{stats.redemptions}</CardTitle>
          </CardHeader>
        </Card>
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

      <Card className="bg-[var(--card)] border-[var(--border)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Ticket className="h-5 w-5 text-[var(--accent-bright)]" />
            Create Single-Use Discount Code
          </CardTitle>
          <CardDescription>
            New codes default to 50% off and one-time use. Once redeemed at checkout, a single-use code automatically
            locks so it cannot be reused.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-12">
            <div className="space-y-2 md:col-span-4">
              <Label htmlFor="newCode">Code</Label>
              <div className="flex gap-2">
                <Input
                  id="newCode"
                  value={codeInput}
                  disabled={creating}
                  onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
                  placeholder="e.g. WL-8K4M9P"
                  autoCapitalize="characters"
                  className="font-mono uppercase"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={creating}
                  onClick={() => setCodeInput(generateDiscountCode("WL"))}
                  className="shrink-0"
                >
                  Generate
                </Button>
              </div>
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="discountPercent">Discount (%)</Label>
              <Input
                id="discountPercent"
                type="number"
                min={1}
                max={99}
                value={discountPercent}
                disabled={creating}
                onChange={(event) => setDiscountPercent(event.target.value)}
                required
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="maxUses">Max uses</Label>
              <Input
                id="maxUses"
                type="number"
                min={1}
                max={1000}
                value={maxUses}
                disabled={creating}
                onChange={(event) => setMaxUses(event.target.value)}
                required
              />
            </div>

            <div className="space-y-2 md:col-span-4">
              <Label htmlFor="codeNote">Private note (optional)</Label>
              <Input
                id="codeNote"
                value={note}
                disabled={creating}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Who is this code for?"
                maxLength={240}
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-1 md:col-span-12">
              <p className="text-xs text-muted-foreground">
                Leave the code blank and click Create to auto-generate a unique single-use code.
              </p>
              <Button type="submit" disabled={creating}>
                <Plus className="h-4 w-4" />
                {creating ? "Creating..." : "Create Code"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="bg-[var(--card)] border-[var(--border)]">
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-foreground">All Discount Codes</CardTitle>
            <CardDescription>
              Block, activate, reset, copy, or remove codes at any time.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "active", "used", "blocked"] as const).map((status) => (
              <Button
                key={status}
                type="button"
                size="sm"
                variant={filter === status ? "default" : "outline"}
                onClick={() => setFilter(status)}
                className="capitalize"
              >
                {status}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search code, note, or recipient..."
              className="pl-9"
            />
          </div>

          {filteredCodes.length === 0 ? (
            <p className="rounded-lg border border-border bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">
              No discount codes match this filter.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {filteredCodes.map((item) => {
                const statusInfo = STATUS_META[item.status]
                const isBusy = busyCode === item.code
                return (
                  <div
                    key={item.code}
                    className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <code className="rounded bg-muted px-2.5 py-1 font-mono text-sm font-semibold tracking-wider text-foreground">
                          {item.code}
                        </code>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleCopyCode(item.code)}
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                        >
                          {copiedCode === item.code ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                            </>
                          ) : (
                            "Copy"
                          )}
                        </Button>
                        <StatusBadge tone={statusInfo.tone} dot>
                          {statusInfo.label}
                        </StatusBadge>
                        <Badge variant="outline">{item.discountPercent}% off</Badge>
                        <Badge variant="secondary">
                          {item.usesCount} / {item.maxUses} used
                        </Badge>
                      </div>

                      {item.note && <p className="text-sm text-muted-foreground">{item.note}</p>}

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>Created: {formatDate(item.createdAt)}</span>
                        {item.usedBy && <span>Used by: {item.usedBy}</span>}
                        {item.usedAt && <span>Used at: {formatDate(item.usedAt)}</span>}
                        {item.usedReference && (
                          <span>
                            Ref: <code className="font-mono">{item.usedReference}</code>
                            {item.paymentConfirmedAt ? " (Paid)" : " (Initiated)"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                      {item.status === "active" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => void handleAction(item.code, "block")}
                        >
                          Block
                        </Button>
                      )}
                      {item.status === "blocked" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => void handleAction(item.code, "activate")}
                        >
                          {item.usesCount >= item.maxUses ? "Reset & Activate" : "Activate"}
                        </Button>
                      )}
                      {item.status === "used" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void handleAction(item.code, "reset")}
                          >
                            Reset &amp; Activate
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void handleAction(item.code, "block")}
                          >
                            Block
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => void handleDelete(item.code)}
                        className="text-red-300 hover:bg-red-500/10 hover:text-red-200"
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="bg-[var(--card)] border-[var(--border)]">
        <CardHeader className="sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-foreground">JSON Export &amp; Import</CardTitle>
            <CardDescription>
              Inspect, download, or bulk-import discount codes in JSON format.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => void handleCopyJson()}>
              {copiedJson ? "JSON Copied" : "Copy JSON"}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={handleDownloadJson}>
              <Download className="h-4 w-4" /> Download JSON
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setShowJsonPanel((open) => !open)}
            >
              {showJsonPanel ? "Hide JSON" : "Show / Import JSON"}
            </Button>
          </div>
        </CardHeader>

        {showJsonPanel && (
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label>Current JSON snapshot</Label>
              <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-muted/40 p-4 font-mono text-xs text-foreground">
                {jsonSnapshot}
              </pre>
            </div>

            <form onSubmit={handleImportJson} className="space-y-3 border-t border-border pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="importJson">Import JSON (codes array or JSON document)</Label>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setImportMode("merge")}
                    className={`cursor-pointer rounded-md border px-2.5 py-1 ${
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
                    className={`cursor-pointer rounded-md border px-2.5 py-1 ${
                      importMode === "replace"
                        ? "border-destructive bg-destructive/20 text-foreground"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    Replace all
                  </button>
                </div>
              </div>
              <Textarea
                id="importJson"
                rows={6}
                value={importText}
                disabled={importing}
                onChange={(event) => setImportText(event.target.value)}
                placeholder={'{\n  "codes": [\n    { "code": "WL-FRIEND1", "discountPercent": 50, "status": "active", "maxUses": 1, "note": "Scholarship" }\n  ]\n}'}
                className="font-mono text-xs"
              />
              <Button type="submit" disabled={importing || !importText.trim()}>
                {importing ? "Importing..." : `Import JSON (${importMode})`}
              </Button>
            </form>
          </CardContent>
        )}
      </Card>
    </div>
  )
}

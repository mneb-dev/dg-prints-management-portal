import { useRef, useState } from "react"
import { AlertTriangleIcon, FileUpIcon, ScanBarcodeIcon } from "lucide-react"
import { toast } from "sonner"

import { FormDialogHeader } from "@/components/form-dialog-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { getErrorMessage } from "@/lib/api-error"
import { useAuth } from "@/lib/auth"
import { useExpenseActions } from "@/lib/expenses"
import { useEnabledPaymentMethods } from "@/lib/payment-methods"
import { importSpxBookings, type SpxBookingResult } from "@/lib/spx-bookings-api"
import { spxFeesNoteExists } from "@/lib/spx-fees-api"
import {
  parseSpxFees,
  SPX_FEES_CATEGORY,
  SPX_FEES_PAYMENT_METHOD,
  spxFeesExpense,
  spxFeesNote,
  spxFeesRange,
  type SpxFeesSummary,
} from "@/lib/spx-fees-import"
import { parseSpxReport, type SpxReportRow } from "@/lib/spx-tracking-import"
import { cn, formatCurrency } from "@/lib/utils"

const MAX_ROWS = 500

type Entry = { row: SpxReportRow; result: SpxBookingResult | null }

/** The report's shipping fees: a summary to log as one expense, or why it can't be read. */
type Fees = { summary: SpxFeesSummary; duplicate: boolean } | { error: string }

function describe(entry: Entry): { label: string; tone: "ok" | "muted" } {
  if (!entry.row.orderNumber) return { label: "No order number", tone: "muted" }
  switch (entry.result?.status) {
    case "will_arrange":
      return { label: "Will mark arranged", tone: "ok" }
    case "already_arranged":
      return { label: "Already arranged", tone: "muted" }
    case "not_found":
      return { label: "No such order", tone: "muted" }
    case "duplicate":
      return { label: "Listed twice", tone: "muted" }
    default:
      return { label: "Can't be used", tone: "muted" }
  }
}

/**
 * "Import SPX bookings": reads SPX's order report and marks the orders named in its Customer Reference No.
 * (set by Export to SPX) as arranged — SPX tracks parcels by that order number too — and, for users who can
 * manage expenses, logs the report's Actual Shipping Fee total as one expense (see spx-fees-import.ts).
 * A dry run shows what will change first. Mounted only while open.
 */
export function SpxBookingsImportDialog({
  onOpenChange,
  onImported,
}: {
  onOpenChange: (open: boolean) => void
  /** Called after orders were updated (to refresh the list). */
  onImported: () => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [isReading, setIsReading] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [fees, setFees] = useState<Fees | null>(null)
  const [addFees, setAddFees] = useState(false)

  const { role, hasPermission } = useAuth()
  // Same rule as the server's requirePermission: superadmin passes every check.
  const canAddExpense = role === "superadmin" || hasPermission("manage_expenses")
  const { addExpense } = useExpenseActions()
  const { paymentMethods } = useEnabledPaymentMethods()
  // Built at render so a payment-method list that loads after the file was read is still used.
  const feesExpense = fees && "summary" in fees ? spxFeesExpense(fees.summary, paymentMethods) : null

  /** Fees are optional: a problem with them is shown in their section and never blocks marking orders. */
  async function readFees(bytes: Uint8Array): Promise<Fees | null> {
    if (!canAddExpense) return null
    try {
      const summary = parseSpxFees(bytes)
      return { summary, duplicate: await spxFeesNoteExists(spxFeesNote(summary)) }
    } catch (err) {
      return { error: getErrorMessage(err) }
    }
  }

  async function handleFile(file: File) {
    setFileName(file.name)
    setEntries(null)
    setFees(null)
    setError(null)
    setIsReading(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const rows = parseSpxReport(bytes)
      if (rows.length === 0) throw new Error("The report has no parcels.")
      const withNumber = rows.filter((row) => row.orderNumber)
      if (withNumber.length > MAX_ROWS) throw new Error(`At most ${MAX_ROWS} parcels per import — split the report.`)
      const [results, readFeesResult] = await Promise.all([
        withNumber.length
          ? importSpxBookings(
              withNumber.map((row) => row.orderNumber!),
              true
            )
          : Promise.resolve([]),
        readFees(bytes),
      ])
      let next = 0
      const built = rows.map((row) => ({ row, result: row.orderNumber ? (results[next++] ?? null) : null }))
      setEntries(built)
      setSelected(new Set(built.flatMap((entry, index) => (entry.result?.status === "will_arrange" ? [index] : []))))
      setFees(readFeesResult)
      // Already logged (same date range) → off by default, so re-importing to catch late bookings doesn't double it.
      setAddFees(!!readFeesResult && "summary" in readFeesResult && !readFeesResult.duplicate)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsReading(false)
    }
  }

  function toggle(index: number, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(index)
      else next.delete(index)
      return next
    })
  }

  const willAddFees = addFees && !!feesExpense
  const canApply = selected.size > 0 || willAddFees

  async function handleApply() {
    if (!entries || !canApply || isApplying) return
    setIsApplying(true)
    const done: string[] = []
    try {
      if (selected.size > 0) {
        const indexes = [...selected]
        const results = await importSpxBookings(
          indexes.map((index) => entries[index].row.orderNumber!),
          false
        )
        const marked = results.filter((result) => result.status === "arranged").length
        done.push(`${marked} ${marked === 1 ? "order" : "orders"} marked as arranged`)
        onImported()
        // If the expense fails next, the dialog stays open: these rows are done and mustn't be re-sent.
        setEntries((prev) =>
          prev?.map((entry, index) =>
            indexes.includes(index) && entry.result
              ? { ...entry, result: { ...entry.result, status: "already_arranged" } }
              : entry
          ) ?? null
        )
        setSelected(new Set())
      }
      if (willAddFees && feesExpense) {
        try {
          await addExpense(feesExpense)
        } catch (err) {
          const reason = typeof err === "string" ? err : getErrorMessage(err)
          toast.error(
            done.length ? `${done[0]}, but the SPX fees expense wasn't added: ${reason}` : `SPX fees expense wasn't added: ${reason}`
          )
          return
        }
        done.push(`SPX fees ${formatCurrency(feesExpense.amount)} added to expenses`)
      }
      toast.success(`${done.join(" · ")}.`)
      onOpenChange(false)
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setIsApplying(false)
    }
  }

  const applyLabel =
    selected.size > 0 && willAddFees
      ? `Mark ${selected.size} arranged & add expense`
      : selected.size > 0
        ? `Mark ${selected.size} arranged`
        : willAddFees
          ? "Add expense"
          : "Mark 0 arranged"

  const missingNumber = entries?.filter((entry) => !entry.row.orderNumber).length ?? 0

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <FormDialogHeader
          icon={ScanBarcodeIcon}
          title={<>Import SPX bookings</>}
          description={
            <>
              Upload the order report downloaded from SPX. Orders named in its Customer Reference No. are marked
              arranged, and can then be tracked in SPX by their order number.
              {canAddExpense && " Its shipping fees can be added as one expense."}
            </>
          }
        />

        <DialogBody className="min-h-40">
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (file) void handleFile(file)
            }}
          />
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => fileInput.current?.click()} disabled={isReading || isApplying}>
              <FileUpIcon data-icon="inline-start" />
              {fileName ? "Choose another file" : "Choose SPX report (.xlsx)"}
            </Button>
            {fileName && <span className="min-w-0 truncate text-sm text-muted-foreground">{fileName}</span>}
          </div>

          {isReading ? (
            <div className="flex justify-center py-12">
              <Spinner className="size-6 text-muted-foreground" />
            </div>
          ) : error ? (
            <p className="py-8 text-center text-sm text-destructive">{error}</p>
          ) : entries ? (
            <div className="flex flex-col gap-2 pb-1">
              {fees && (
                <FeesSection
                  fees={fees}
                  canAdd={!!feesExpense}
                  checked={willAddFees}
                  disabled={isApplying}
                  onCheckedChange={setAddFees}
                />
              )}
              {missingNumber > 0 && (
                <p className="rounded-lg bg-muted px-4 py-2 text-xs text-muted-foreground">
                  {missingNumber} {missingNumber === 1 ? "parcel has" : "parcels have"} no order number — booked
                  directly in SPX, so {missingNumber === 1 ? "it can't" : "they can't"} be matched. Mark{" "}
                  {missingNumber === 1 ? "that order" : "those orders"} arranged by hand.
                </p>
              )}
              <ul className="flex flex-col divide-y rounded-lg border">
                {entries.map((entry, index) => {
                  const selectable = entry.result?.status === "will_arrange"
                  const { label, tone } = describe(entry)
                  return (
                    <li key={`${entry.row.trackingNumber}-${index}`}>
                      <label
                        className={cn(
                          "flex items-start gap-2 px-4 py-2 text-sm",
                          selectable ? "cursor-pointer" : "opacity-60"
                        )}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0 accent-primary"
                          checked={selected.has(index)}
                          disabled={!selectable}
                          onChange={(event) => toggle(index, event.target.checked)}
                          aria-label={`Mark ${entry.row.orderNumber ?? entry.row.trackingNumber} arranged`}
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <span className="font-medium">{entry.row.orderNumber ?? "—"}</span>
                            <span className="min-w-0 truncate text-muted-foreground">
                              {entry.result?.customerName || entry.row.recipientName}
                            </span>
                          </span>
                          {/* SPX's own number, only to help recognise the parcel — not saved. */}
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {entry.row.trackingNumber}
                          </span>
                        </span>
                        <Badge
                          variant="secondary"
                          className={cn(
                            "h-auto max-w-[45%] shrink-0 py-1 text-right whitespace-normal",
                            tone === "ok" && "bg-status-success/15 text-status-success"
                          )}
                        >
                          {label}
                        </Badge>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              In SPX, download the order list as Excel, then choose that file here.
            </p>
          )}
        </DialogBody>

        {entries && entries.length > 0 && (
          <DialogFooter className="items-center sm:justify-between">
            <span className="text-xs text-muted-foreground">
              {selected.size} of {entries.length} selected
            </span>
            <Button onClick={handleApply} disabled={!canApply || isApplying}>
              {isApplying && <Spinner data-icon="inline-start" />}
              {applyLabel}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** "Also add the SPX fees expense" — the report's Actual Shipping Fee total, dated its latest Create Time. */
function FeesSection({
  fees,
  canAdd,
  checked,
  disabled,
  onCheckedChange,
}: {
  fees: Fees
  canAdd: boolean
  checked: boolean
  disabled: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  if ("error" in fees) {
    return (
      <p className="rounded-lg bg-muted px-4 py-2 text-xs text-muted-foreground">
        Shipping fees not read, so no expense will be added: {fees.error}
      </p>
    )
  }
  const { summary, duplicate } = fees
  return (
    <div className="flex flex-col gap-2 rounded-lg border px-4 py-2 text-sm">
      <label className={cn("flex items-start gap-2", canAdd ? "cursor-pointer" : "opacity-60")}>
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-primary"
          checked={checked}
          disabled={!canAdd || disabled}
          onChange={(event) => onCheckedChange(event.target.checked)}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-medium">Also add the SPX fees expense</span>
          <span className="text-muted-foreground tabular-nums">
            {formatCurrency(summary.total)} · {summary.parcels} {summary.parcels === 1 ? "parcel" : "parcels"} ·{" "}
            {spxFeesRange(summary)} · {SPX_FEES_CATEGORY} · {SPX_FEES_PAYMENT_METHOD}
          </span>
          {summary.skipped > 0 && (
            <span className="text-xs text-muted-foreground">
              {summary.skipped} {summary.skipped === 1 ? "parcel has" : "parcels have"} no fee yet (e.g. "Confirm
              later" or cancelled) and {summary.skipped === 1 ? "isn't" : "aren't"} included.
            </span>
          )}
          {!canAdd && (
            <span className="text-xs text-muted-foreground">
              {SPX_FEES_PAYMENT_METHOD} isn't an enabled payment method — add the expense on the Expenses page.
            </span>
          )}
        </span>
      </label>
      {duplicate && (
        <p className="flex gap-2 text-xs text-status-warning">
          <AlertTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          An expense “{spxFeesNote(summary)}” already exists — only tick this if it's really a new charge.
        </p>
      )}
    </div>
  )
}

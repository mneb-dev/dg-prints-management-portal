import { useRef, useState, type ReactNode } from "react"
import { AlertTriangleIcon, TruckIcon } from "lucide-react"
import { format, parseISO } from "date-fns"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import type { ExpenseInput } from "@/lib/expenses"
import { useEnabledPaymentMethods } from "@/lib/payment-methods"
import { formatCurrency } from "@/lib/utils"

const CATEGORY = "Professional Services"
const PAYMENT_METHOD = "GCash"

export type SpxFeesPrefill = { input: ExpenseInput; notice: ReactNode }

/** Has an expense with exactly this note been logged already? (Search is a substring match.) */
async function noteAlreadyUsed(note: string): Promise<boolean> {
  try {
    const { data } = await apiClient.get<{ items: { notes: string }[] }>("/expenses", {
      params: { search: note, page: 1, pageSize: 20 },
    })
    return data.items.some((item) => item.notes.trim() === note)
  } catch {
    return false // only a hint — don't block the import on it
  }
}

/**
 * "Import SPX fees": reads the order report exported from the SPX portal, totals its Actual Basic Shipping
 * Fee and hands back a prefilled expense (dated the latest Create Time, Professional Services, GCash,
 * "SPX Fees (range)") for the normal expense form — staff check it there and save.
 */
export function SpxFeesImportButton({ onParsed }: { onParsed: (prefill: SpxFeesPrefill) => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [isReading, setIsReading] = useState(false)
  const { paymentMethods } = useEnabledPaymentMethods()

  async function handleFile(file: File) {
    setIsReading(true)
    try {
      // Loaded on use: keeps the xlsx reader out of the Expenses page bundle.
      const { parseSpxFees, spxFeesNote } = await import("@/lib/spx-fees-import")
      const summary = parseSpxFees(new Uint8Array(await file.arrayBuffer()))
      const note = spxFeesNote(summary)
      const duplicate = await noteAlreadyUsed(note)
      const gcash = paymentMethods.find((method) => method.toLowerCase() === PAYMENT_METHOD.toLowerCase())
      const range =
        summary.from === summary.to
          ? format(parseISO(summary.to), "MMM d, yyyy")
          : `${format(parseISO(summary.from), "MMM d")} – ${format(parseISO(summary.to), "MMM d, yyyy")}`

      onParsed({
        input: {
          date: summary.to,
          amount: summary.total,
          category: CATEGORY,
          paymentMethod: gcash ?? "",
          notes: note,
        },
        notice: (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2 rounded-lg border bg-muted/40 px-4 py-2 text-sm">
              <TruckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="flex flex-col gap-1">
                <span className="font-medium tabular-nums">
                  {formatCurrency(summary.total)} from {summary.parcels}{" "}
                  {summary.parcels === 1 ? "parcel" : "parcels"} · {range}
                </span>
                <span className="text-muted-foreground">
                  From {file.name}.
                  {summary.skipped > 0 &&
                    ` ${summary.skipped} ${summary.skipped === 1 ? "parcel has" : "parcels have"} no fee yet (e.g. "Confirm later" or cancelled) and ${summary.skipped === 1 ? "isn't" : "aren't"} included.`}
                  {!gcash && ` ${PAYMENT_METHOD} isn't an enabled payment method — pick one below.`}
                </span>
              </div>
            </div>
            {duplicate && (
              <div className="flex gap-2 rounded-lg border border-status-warning/40 bg-status-warning/10 px-4 py-2 text-sm">
                <AlertTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-status-warning" />
                <span>An expense with the note “{note}” already exists — check it isn't a double import.</span>
              </div>
            )}
          </div>
        ),
      })
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setIsReading(false)
    }
  }

  return (
    <>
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
      <Button
        variant="outline"
        aria-label="Import SPX fees"
        disabled={isReading}
        onClick={() => fileInput.current?.click()}
      >
        {isReading ? <Spinner data-icon="inline-start" /> : <TruckIcon data-icon="inline-start" />}
        <span className="hidden sm:inline">Import SPX fees</span>
      </Button>
    </>
  )
}

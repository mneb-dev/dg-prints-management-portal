import { useState } from "react"
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  HandCoinsIcon,
  PencilIcon,
  Trash2Icon,
  TriangleAlertIcon,
  Undo2Icon,
} from "lucide-react"
import { toast } from "sonner"

import { ConfirmDialog, Name } from "@/components/confirm-dialog"
import { PayrollStatusBadge } from "@/components/payroll/payroll-status-badge"
import { PayslipDetails } from "@/components/payroll/payslip-details"
import { RecapStrip } from "@/components/recap-strip"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { countLabel, formatPeriod, roundMoney, usePayroll, usePayrollActions, type Payroll } from "@/lib/payroll"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils"
import { deleteWithUndo } from "@/lib/undo-delete"

type Action = "approve" | "reopen" | "delete"

/** Admin side sheet for one payroll: every payslip, plus what can be done with it. */
export function PayrollSheet({
  payrollId,
  onClose,
  onEdit,
  onChanged,
}: {
  payrollId: string | null
  onClose: () => void
  onEdit: (payroll: Payroll) => void
  /** The list behind the sheet is out of date. */
  onChanged: () => void
}) {
  const { payroll: current, error, refetch } = usePayroll(payrollId)
  // Keep showing the last payroll while the sheet animates closed (payrollId is already null then).
  const [last, setLast] = useState<Payroll | null>(null)
  if (current && current !== last) setLast(current)
  const payroll = payrollId ? current : last

  return (
    <Sheet open={payrollId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full gap-6 overflow-y-auto bg-background p-4 *:shrink-0 data-[side=right]:w-full sm:p-6 data-[side=right]:sm:max-w-xl"
      >
        {payroll ? (
          <PayrollView
            key={payroll.id}
            payroll={payroll}
            onClose={onClose}
            onEdit={onEdit}
            onChanged={onChanged}
            refetch={refetch}
          />
        ) : (
          <>
            <SheetTitle className="sr-only">Payroll</SheetTitle>
            <SheetDescription className="sr-only">Payroll details</SheetDescription>
            {error ? (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <TriangleAlertIcon />
                  </EmptyMedia>
                  <EmptyTitle>Couldn't load this payroll</EmptyTitle>
                  <EmptyDescription>{error}</EmptyDescription>
                </EmptyHeader>
                <Button variant="outline" size="sm" onClick={refetch}>
                  Retry
                </Button>
              </Empty>
            ) : (
              <div className="flex flex-col gap-4" aria-busy>
                <Skeleton className="h-8 w-56" />
                <Skeleton className="h-16 w-full rounded-lg" />
                <Skeleton className="h-16 w-full rounded-lg" />
                <Skeleton className="h-16 w-full rounded-lg" />
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function PayrollView({
  payroll,
  onClose,
  onEdit,
  onChanged,
  refetch,
}: {
  payroll: Payroll
  onClose: () => void
  onEdit: (payroll: Payroll) => void
  onChanged: () => void
  refetch: () => void
}) {
  const { approvePayroll, reopenPayroll, deletePayroll } = usePayrollActions()
  const [confirming, setConfirming] = useState<Action | null>(null)
  const [isPending, setIsPending] = useState(false)

  const isDraft = payroll.status === "draft"
  const period = formatPeriod(payroll.periodStart, payroll.periodEnd)
  const total = (pick: (slip: Payroll["payslips"][number]) => number) =>
    roundMoney(payroll.payslips.reduce((sum, slip) => sum + pick(slip), 0))
  const totalNet = total((slip) => slip.netPay)
  const totalDeductions = total((slip) => slip.deductionTotal)
  const staffLabel = countLabel(payroll.payslips.length, "staff member")
  const unpayable = payroll.payslips.filter((slip) => slip.netPay <= 0 || !slip.userId).map((slip) => slip.name)

  async function run(action: Action) {
    if (action === "delete") {
      // Hidden now, deleted when the Undo window ends.
      const id = payroll.id
      setConfirming(null)
      onClose()
      deleteWithUndo({
        kind: "payroll",
        id,
        message: "Draft deleted.",
        request: { path: `/payroll/${id}` },
        commit: () => deletePayroll(id),
        onCommitted: onChanged,
        errorMessage: "Something went wrong. Please try again.",
      })
      return
    }
    setIsPending(true)
    try {
      if (action === "approve") {
        await approvePayroll(payroll.id, totalNet)
        toast.success("Payroll approved. Staff can now see their payslips.")
      } else if (action === "reopen") {
        await reopenPayroll(payroll.id)
        toast.success("Payroll reopened as a draft.")
      }
      onChanged()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Something went wrong. Please try again.")
      // Most refusals mean the amounts or status moved: show what's true now.
      refetch()
    } finally {
      setIsPending(false)
      setConfirming(null)
    }
  }

  return (
    <>
      <div className="flex flex-col gap-2 pr-8">
        <div className="flex flex-wrap items-center gap-2">
          <SheetTitle className="text-lg font-semibold">{period}</SheetTitle>
          <PayrollStatusBadge status={payroll.status} />
        </div>
        <SheetDescription>
          Release date {formatDate(payroll.releaseDate)}
          {payroll.approvedAt
            ? ` · Approved ${formatDateTime(payroll.approvedAt)}${payroll.approvedByName ? ` by ${payroll.approvedByName}` : ""}`
            : payroll.createdByName
              ? ` · Prepared by ${payroll.createdByName}`
              : ""}
        </SheetDescription>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isDraft ? (
          <>
            <Button disabled={unpayable.length > 0} onClick={() => setConfirming("approve")}>
              <CheckCircle2Icon data-icon="inline-start" />
              Approve
            </Button>
            <Button variant="outline" onClick={() => onEdit(payroll)}>
              <PencilIcon data-icon="inline-start" />
              Edit
            </Button>
            <Button variant="ghost" className="text-destructive" onClick={() => setConfirming("delete")}>
              <Trash2Icon data-icon="inline-start" />
              Delete
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={() => setConfirming("reopen")}>
            <Undo2Icon data-icon="inline-start" />
            Reopen
          </Button>
        )}
      </div>

      {isDraft && unpayable.length > 0 ? (
        <p className="text-sm text-destructive">
          Edit this payroll before approving: {unpayable.join(", ")} can't be paid with the current amounts.
        </p>
      ) : null}

      <RecapStrip
        items={[
          { label: "Staff", value: payroll.payslips.length },
          { label: "Gross", value: formatCurrency(total((slip) => slip.gross)) },
          ...(totalDeductions > 0 ? [{ label: "Deductions", value: `−${formatCurrency(totalDeductions)}` }] : []),
          { label: "Total net pay", value: formatCurrency(totalNet), emphasis: true },
        ]}
      />

      <ul className="flex flex-col gap-2">
        {payroll.payslips.map((slip) => (
          <li key={slip.id}>
            <Collapsible className="rounded-lg border bg-card">
              <CollapsibleTrigger className="group/slip flex w-full items-center gap-4 rounded-lg px-4 py-2 text-left outline-none hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{slip.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {countLabel(slip.daysWorked, "day")} worked
                    {slip.absentDays > 0 ? ` · ${slip.absentDays} absent` : ""}
                  </span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(slip.netPay)}</span>
                <ChevronDownIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[panel-open]/slip:rotate-180"
                />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="border-t p-4">
                  <PayslipDetails payslip={slip} />
                </div>
              </CollapsibleContent>
            </Collapsible>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={confirming === "approve"}
        onOpenChange={(open) => !open && setConfirming(null)}
        icon={HandCoinsIcon}
        title={`Approve payroll for ${staffLabel}?`}
        description={
          <>
            Records <Name>{formatCurrency(totalNet)}</Name> in expenses on {formatDate(payroll.releaseDate)}, marks the
            included commissions and bonuses as paid, and shows each person their payslip right away.
          </>
        }
        confirmLabel="Approve"
        pendingLabel="Approving…"
        cancelLabel="Not yet"
        isPending={isPending}
        onConfirm={() => run("approve")}
      />
      <ConfirmDialog
        open={confirming === "reopen"}
        onOpenChange={(open) => !open && setConfirming(null)}
        tone="warning"
        icon={Undo2Icon}
        title="Reopen this payroll?"
        description="Staff stop seeing these payslips, the expenses are removed, and the commissions and bonuses go back to unpaid until you approve again."
        confirmLabel="Reopen"
        pendingLabel="Reopening…"
        cancelLabel="Keep approved"
        isPending={isPending}
        onConfirm={() => run("reopen")}
      />
      <ConfirmDialog
        open={confirming === "delete"}
        onOpenChange={(open) => !open && setConfirming(null)}
        tone="danger"
        icon={Trash2Icon}
        title={`Delete the ${period} draft?`}
        description="Nothing has been paid yet, so only the draft is removed."
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        isPending={isPending}
        onConfirm={() => run("delete")}
      />
    </>
  )
}

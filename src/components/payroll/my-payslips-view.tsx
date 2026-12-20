import { useState, type FormEvent } from "react"
import { LockIcon } from "lucide-react"

import { DataCardItem, DataCardList } from "@/components/data-card-list"
import { PageHeader } from "@/components/page-header"
import { PaginationBar } from "@/components/pagination-bar"
import { PayrollEmpty, PayrollError, PayrollTableSkeleton } from "@/components/payroll/payroll-list-states"
import { PayslipDetails } from "@/components/payroll/payslip-details"
import { TABLE_HEAD_CLASS, TABLE_HEADER_CLASS, TABLE_SURFACE_CLASS } from "@/components/table-surface"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { PasswordInput } from "@/components/ui/password-input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useClampPage } from "@/lib/pagination"
import {
  countLabel,
  formatPeriod,
  openMyPayslip,
  useMyPayslips,
  type MyPayslip,
  type MyPayslipSummary,
} from "@/lib/payroll"
import { cn, formatDate } from "@/lib/utils"

/**
 * Staff: their own approved payslips. The list has no amounts (the server doesn't send them), and each
 * payslip asks for the password every time it's opened, so nobody else at a shared computer can read it.
 */
export function MyPayslipsView() {
  const { payslips, total, params, setParams, isLoading, isFetching, isError, error } = useMyPayslips()
  useClampPage(params.page, params.pageSize, total, isFetching, (page) => setParams({ page }))
  const [open, setOpen] = useState(false)
  // Kept after closing so the sheet doesn't go blank while it animates out.
  const [selected, setSelected] = useState<MyPayslipSummary | null>(null)
  // The opened payslip, with amounts. Only ever in this component, dropped as soon as the sheet closes.
  const [unlocked, setUnlocked] = useState<MyPayslip | null>(null)

  function show(payslip: MyPayslipSummary) {
    setSelected(payslip)
    setUnlocked(null)
    setOpen(true)
  }

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) setUnlocked(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Payroll" description="Your approved payslips. Enter your password to view one." />

      {isLoading ? (
        <PayrollTableSkeleton />
      ) : isError ? (
        <PayrollError title="Couldn't load your payslips" error={error} />
      ) : payslips.length === 0 ? (
        <PayrollEmpty title="No payslips yet" description="Your payslip shows up here once your payroll is approved." />
      ) : (
        <div
          aria-busy={isFetching}
          className={cn(TABLE_SURFACE_CLASS, isFetching && "opacity-60 transition-opacity duration-150")}
        >
          <div className="hidden md:block">
            <Table>
              <TableHeader className={TABLE_HEADER_CLASS}>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={TABLE_HEAD_CLASS}>Pay period</TableHead>
                  <TableHead className={TABLE_HEAD_CLASS}>Release date</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Days worked</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Absences</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "w-0")}>
                    <span className="sr-only">Locked</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payslips.map((payslip) => (
                  <TableRow
                    key={payslip.id}
                    onClick={() => show(payslip)}
                    className="cursor-pointer transition-colors duration-150 hover:bg-accent/40"
                  >
                    <TableCell className="px-4">
                      {/* The row is clickable for the mouse; this is the keyboard's way in. */}
                      <button type="button" className="rounded-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                        {formatPeriod(payslip.periodStart, payslip.periodEnd)}
                      </button>
                    </TableCell>
                    <TableCell className="px-4 whitespace-nowrap">{formatDate(payslip.releaseDate)}</TableCell>
                    <TableCell className="px-4 text-right tabular-nums">{payslip.daysWorked}</TableCell>
                    <TableCell className="px-4 text-right text-muted-foreground tabular-nums">
                      {payslip.absentDays || "—"}
                    </TableCell>
                    <TableCell className="px-4 text-muted-foreground">
                      <LockIcon className="size-4" aria-label="Enter your password to view" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DataCardList>
            {payslips.map((payslip) => (
              <DataCardItem key={payslip.id} onOpen={() => show(payslip)}>
                <div className="flex items-start justify-between gap-4">
                  <span className="font-medium">{formatPeriod(payslip.periodStart, payslip.periodEnd)}</span>
                  <LockIcon className="size-4 shrink-0 text-muted-foreground" aria-label="Enter your password to view" />
                </div>
                <span className="text-xs text-muted-foreground">
                  Release {formatDate(payslip.releaseDate)} · {countLabel(payslip.daysWorked, "day")} worked
                </span>
              </DataCardItem>
            ))}
          </DataCardList>
          <PaginationBar
            page={params.page}
            pageSize={params.pageSize}
            total={total}
            itemLabel="payslips"
            onPageChange={(page) => setParams({ page })}
            onPageSizeChange={(pageSize) => setParams({ pageSize, page: 1 })}
            disabled={isFetching}
          />
        </div>
      )}

      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side="right"
          className="w-full gap-6 overflow-y-auto bg-background p-4 data-[side=right]:w-full sm:p-6 data-[side=right]:sm:max-w-md"
        >
          {selected ? (
            <>
              <div className="flex flex-col gap-1 pr-8">
                <SheetTitle className="text-lg font-semibold">
                  {formatPeriod(selected.periodStart, selected.periodEnd)}
                </SheetTitle>
                <SheetDescription>Release date {formatDate(selected.releaseDate)}</SheetDescription>
              </div>
              {unlocked && unlocked.id === selected.id ? (
                <PayslipDetails payslip={unlocked} />
              ) : (
                // Keyed by payslip so the password field starts empty for each one.
                <UnlockPayslipForm key={selected.id} payslipId={selected.id} onUnlocked={setUnlocked} />
              )}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function UnlockPayslipForm({ payslipId, onUnlocked }: { payslipId: string; onUnlocked: (payslip: MyPayslip) => void }) {
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isChecking, setIsChecking] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!password) {
      setError("Enter your password.")
      return
    }
    setIsChecking(true)
    setError(null)
    try {
      const payslip = await openMyPayslip(payslipId, password)
      setPassword("")
      onUnlocked(payslip)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open this payslip.")
    } finally {
      setIsChecking(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field data-invalid={!!error}>
        <FieldLabel htmlFor="payslip-password">Password</FieldLabel>
        <FieldDescription>Enter your password to see this payslip.</FieldDescription>
        <PasswordInput
          id="payslip-password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={!!error}
          disabled={isChecking}
        />
        <FieldError>{error}</FieldError>
      </Field>
      <Button type="submit" disabled={isChecking}>
        {isChecking ? <Spinner data-icon="inline-start" /> : <LockIcon data-icon="inline-start" />}
        {isChecking ? "Checking…" : "View payslip"}
      </Button>
    </form>
  )
}

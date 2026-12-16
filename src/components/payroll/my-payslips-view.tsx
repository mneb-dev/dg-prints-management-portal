import { useState } from "react"

import { DataCardItem, DataCardList } from "@/components/data-card-list"
import { PageHeader } from "@/components/page-header"
import { PaginationBar } from "@/components/pagination-bar"
import { PayrollEmpty, PayrollError, PayrollTableSkeleton } from "@/components/payroll/payroll-list-states"
import { PayslipDetails } from "@/components/payroll/payslip-details"
import { TABLE_HEAD_CLASS, TABLE_HEADER_CLASS, TABLE_SURFACE_CLASS } from "@/components/table-surface"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useClampPage } from "@/lib/pagination"
import { countLabel, formatPeriod, useMyPayslips, type MyPayslip } from "@/lib/payroll"
import { cn, formatCurrency, formatDate } from "@/lib/utils"

/** Staff: their own approved payslips (the server never sends anyone else's, or drafts). */
export function MyPayslipsView() {
  const { payslips, total, params, setParams, isLoading, isFetching, isError, error } = useMyPayslips()
  useClampPage(params.page, params.pageSize, total, isFetching, (page) => setParams({ page }))
  const [open, setOpen] = useState(false)
  // Kept after closing so the sheet doesn't go blank while it animates out.
  const [selected, setSelected] = useState<MyPayslip | null>(null)

  function show(payslip: MyPayslip) {
    setSelected(payslip)
    setOpen(true)
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Payroll" description="Your approved payslips" />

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
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Absences</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Gross</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Deductions</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Net pay</TableHead>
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
                    <TableCell className="px-4 text-right text-muted-foreground tabular-nums">
                      {payslip.absentDays || "—"}
                    </TableCell>
                    <TableCell className="px-4 text-right tabular-nums">{formatCurrency(payslip.gross)}</TableCell>
                    <TableCell className="px-4 text-right text-muted-foreground tabular-nums">
                      {payslip.deductionTotal > 0 ? `−${formatCurrency(payslip.deductionTotal)}` : "—"}
                    </TableCell>
                    <TableCell className="px-4 text-right font-semibold tabular-nums">
                      {formatCurrency(payslip.netPay)}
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
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(payslip.netPay)}</span>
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

      <Sheet open={open} onOpenChange={setOpen}>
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
              <PayslipDetails payslip={selected} />
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}

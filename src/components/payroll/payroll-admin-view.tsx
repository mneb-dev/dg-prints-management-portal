import { useState } from "react"
import { HandCoinsIcon } from "lucide-react"
import { useSearchParams } from "react-router-dom"

import { DataCardItem, DataCardList } from "@/components/data-card-list"
import { PageHeader } from "@/components/page-header"
import { PaginationBar } from "@/components/pagination-bar"
import { PayrollEmpty, PayrollError, PayrollTableSkeleton } from "@/components/payroll/payroll-list-states"
import { PayrollSheet } from "@/components/payroll/payroll-sheet"
import { PayrollStatusBadge } from "@/components/payroll/payroll-status-badge"
import { RunPayrollDialog } from "@/components/payroll/run-payroll-dialog"
import { TABLE_HEAD_CLASS, TABLE_HEADER_CLASS, TABLE_SURFACE_CLASS } from "@/components/table-surface"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useClampPage } from "@/lib/pagination"
import { countLabel, formatPeriod, usePayrolls, type Payroll } from "@/lib/payroll"
import { cn, formatCurrency, formatDate } from "@/lib/utils"

/** Admin/superadmin: every payroll, with the run form and the review/approve sheet. */
export function PayrollAdminView() {
  const { payrolls, total, lastPeriodEnd, params, setParams, refetch, isLoading, isFetching, isError, error } =
    usePayrolls()
  useClampPage(params.page, params.pageSize, total, isFetching, (page) => setParams({ page }))

  // The open payroll lives in the URL, so Back closes the sheet (same as the Orders page).
  const [searchParams, setSearchParams] = useSearchParams()
  const openId = searchParams.get("payroll")
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Payroll | null>(null)

  function openPayroll(id: string) {
    setSearchParams({ payroll: id })
  }

  function handleRun() {
    setEditing(null)
    setFormOpen(true)
  }

  function handleEdit(payroll: Payroll) {
    setEditing(payroll)
    setFormOpen(true)
  }

  const runButton = (
    // lastPeriodEnd decides the default period, so wait for the list.
    <Button onClick={handleRun} disabled={isLoading}>
      <HandCoinsIcon data-icon="inline-start" />
      Run payroll
    </Button>
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Payroll" description="Prepare a draft, then approve it to pay staff" actions={runButton} />

      {isLoading ? (
        <PayrollTableSkeleton />
      ) : isError ? (
        <PayrollError title="Couldn't load payrolls" error={error} />
      ) : payrolls.length === 0 ? (
        <PayrollEmpty title="No payroll yet" description="Run your first payroll to get started." action={runButton} />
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
                  <TableHead className={TABLE_HEAD_CLASS}>Staff</TableHead>
                  <TableHead className={TABLE_HEAD_CLASS}>Status</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Total net pay</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payrolls.map((payroll) => (
                  <TableRow
                    key={payroll.id}
                    onClick={() => openPayroll(payroll.id)}
                    className="cursor-pointer transition-colors duration-150 hover:bg-accent/40"
                  >
                    <TableCell className="px-4">
                      {/* The row is clickable for the mouse; this is the keyboard's way in. */}
                      <button type="button" className="rounded-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                        {formatPeriod(payroll.periodStart, payroll.periodEnd)}
                      </button>
                    </TableCell>
                    <TableCell className="px-4 whitespace-nowrap">{formatDate(payroll.releaseDate)}</TableCell>
                    <TableCell className="px-4 text-muted-foreground">{payroll.staffCount}</TableCell>
                    <TableCell className="px-4">
                      <PayrollStatusBadge status={payroll.status} />
                    </TableCell>
                    <TableCell className="px-4 text-right font-medium tabular-nums">
                      {formatCurrency(payroll.totalNet)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DataCardList>
            {payrolls.map((payroll) => (
              <DataCardItem key={payroll.id} onOpen={() => openPayroll(payroll.id)}>
                <div className="flex items-start justify-between gap-4">
                  <span className="font-medium">{formatPeriod(payroll.periodStart, payroll.periodEnd)}</span>
                  <span className="shrink-0 font-medium tabular-nums">{formatCurrency(payroll.totalNet)}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs text-muted-foreground">
                    {countLabel(payroll.staffCount, "staff member")} · Release {formatDate(payroll.releaseDate)}
                  </span>
                  <PayrollStatusBadge status={payroll.status} />
                </div>
              </DataCardItem>
            ))}
          </DataCardList>
          <PaginationBar
            page={params.page}
            pageSize={params.pageSize}
            total={total}
            itemLabel="payrolls"
            onPageChange={(page) => setParams({ page })}
            onPageSizeChange={(pageSize) => setParams({ pageSize, page: 1 })}
            disabled={isFetching}
          />
        </div>
      )}

      <PayrollSheet payrollId={openId} onClose={() => setSearchParams({})} onEdit={handleEdit} onChanged={refetch} />

      <RunPayrollDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        payroll={editing}
        lastPeriodEnd={lastPeriodEnd}
        onSaved={(saved) => {
          setFormOpen(false)
          refetch()
          // Straight to the draft, where it's reviewed and approved.
          if (openId !== saved.id) openPayroll(saved.id)
        }}
      />
    </div>
  )
}

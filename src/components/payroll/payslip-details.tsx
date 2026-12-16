import type { ReactNode } from "react"
import { format, parseISO } from "date-fns"
import { ChevronDownIcon } from "lucide-react"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { countLabel, formatDays, type PayrollDayStatus, type Payslip } from "@/lib/payroll"
import { cn, formatCurrency } from "@/lib/utils"

const DAY_LABELS: Record<PayrollDayStatus, string> = { present: "Present", half: "Half day", absent: "Absent" }

const formatDay = (isoDate: string) => format(parseISO(isoDate), "EEE, MMM d")

type LineProps = { label: ReactNode; hint?: ReactNode; amount: ReactNode; strong?: boolean }

function LineContent({ label, hint, amount, strong, icon }: LineProps & { icon?: ReactNode }) {
  return (
    <>
      <span className="min-w-0">
        <span className={cn("inline-flex items-center gap-1 break-words", strong && "font-semibold")}>
          {label}
          {icon}
        </span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
      <span className={cn("shrink-0 tabular-nums", strong && "font-semibold")}>{amount}</span>
    </>
  )
}

/** One payslip line. With `children` it expands to show what the amount is made of. */
function Line({ children, ...line }: LineProps & { children?: ReactNode }) {
  if (!children) {
    return (
      <div className="flex items-start justify-between gap-4">
        <LineContent {...line} />
      </div>
    )
  }
  return (
    <Collapsible>
      <CollapsibleTrigger className="group/line flex w-full items-start justify-between gap-4 rounded-md text-left outline-none hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50">
        <LineContent
          {...line}
          icon={
            <ChevronDownIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[panel-open]/line:rotate-180"
            />
          }
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-2 flex flex-col gap-2 rounded-lg bg-muted/50 px-4 py-2 text-xs">{children}</ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

function Item({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-4">
      <span className="min-w-0 break-words">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </li>
  )
}

/** Full breakdown of one payslip: attendance, earnings, deductions, net pay. Shared by the staff
 * view and the admin's payroll sheet, so both always read the same. */
export function PayslipDetails({ payslip }: { payslip: Payslip }) {
  const datesWith = (status: "half" | "absent") =>
    formatDays(payslip.days.filter((day) => day.status === status).map((day) => day.date))

  const bonusDays = payslip.bonusDays - payslip.lateBonusDays.length

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-col gap-2">
        <Line
          label="Days worked"
          hint={payslip.halfDays > 0 ? `${countLabel(payslip.halfDays, "half day")}: ${datesWith("half")}` : null}
          amount={payslip.daysWorked}
        >
          {payslip.days.length > 0
            ? payslip.days.map((day) => (
                <Item key={day.date} label={formatDay(day.date)} value={DAY_LABELS[day.status]} />
              ))
            : null}
        </Line>
        <Line
          label="Absences"
          hint={payslip.absentDays > 0 ? datesWith("absent") : null}
          amount={payslip.absentDays > 0 ? payslip.absentDays : "None"}
        />
      </div>

      <div className="flex flex-col gap-2 border-t pt-4">
        <Line
          label="Basic pay"
          hint={`${formatCurrency(payslip.dailyRate)} × ${countLabel(payslip.daysWorked, "day")}`}
          amount={formatCurrency(payslip.basicPay)}
        />
        <Line
          label="Layout commissions"
          hint={
            payslip.commissionOrders > 0
              ? countLabel(payslip.commissionOrders, "order")
              : payslip.includeCommission
                ? null
                : "Not included in this payroll"
          }
          amount={formatCurrency(payslip.commission)}
        />
        <Line
          label="Total daily bonus"
          hint={
            bonusDays > 0
              ? `${countLabel(bonusDays, "day")}${payslip.absentDays > 0 ? " · absent days earn no bonus" : ""}`
              : payslip.includeBonus
                ? payslip.absentDays > 0
                  ? "Absent days earn no bonus"
                  : null
                : "Not included in this payroll"
          }
          amount={formatCurrency(payslip.bonus - payslip.lateBonus)}
        />
        {payslip.lateBonus > 0 ? (
          <Line
            label={`Late bonus: ${formatDays(payslip.lateBonusDays)}`}
            hint="Customer finished paying after that payroll was approved"
            amount={formatCurrency(payslip.lateBonus)}
          />
        ) : null}
        {payslip.adjustments.map((adjustment, index) => (
          <Line key={index} label={adjustment.remarks} hint="Adjustment" amount={formatCurrency(adjustment.amount)} />
        ))}
        <Line strong label="Gross" amount={formatCurrency(payslip.gross)} />
      </div>

      <div className="flex flex-col gap-2 border-t pt-4">
        {payslip.deductions.length === 0 ? (
          <Line label="Deductions" amount="None" />
        ) : (
          <>
            {payslip.deductions.map((deduction, index) => (
              <Line key={index} label={deduction.remarks} amount={`−${formatCurrency(deduction.amount)}`} />
            ))}
            <Line strong label="Total deductions" amount={`−${formatCurrency(payslip.deductionTotal)}`} />
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 rounded-lg bg-accent/50 px-4 py-2">
        <span className="font-semibold">Net pay</span>
        <span className="text-lg font-semibold text-primary tabular-nums">{formatCurrency(payslip.netPay)}</span>
      </div>
    </div>
  )
}

import { format, parseISO } from "date-fns"
import { CalendarDaysIcon } from "lucide-react"

import { DataCardField, DataCardItem, DataCardList } from "@/components/data-card-list"
import { DotBadge } from "@/components/dot-badge"
import { Money } from "@/components/money"
import { OrderFormSectionHeader } from "@/components/orders/order-form-section-header"
import { TABLE_HEAD_CLASS, TABLE_HEADER_CLASS } from "@/components/table-surface"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { DailyBonusDay } from "@/lib/daily-bonus"
import { useSalesVisibility } from "@/lib/sales-visibility"
import { cn, formatCurrency } from "@/lib/utils"

/** Every day of the month that had staff sales: the team's total, the tier amount each seller
 * earned, how many sellers, and what was paid out. Newest day first, with a month total. */
export function DailyBonusDaysTable({
  periodLabel,
  days,
  todayDate,
  totalStaffSales,
  pool,
  isLoading,
  isError,
}: {
  periodLabel: string
  days: DailyBonusDay[]
  /** Manila today ("yyyy-MM-dd"), to tag its row. */
  todayDate: string
  totalStaffSales: number
  /** Month total paid out. */
  pool: number
  isLoading: boolean
  isError: boolean
}) {
  const { isVisible } = useSalesVisibility()
  const sales = (amount: number) => <Money amount={amount} hidden={!isVisible} />
  const rows = [...days].reverse()
  const daysEarned = days.filter((day) => day.pool > 0).length

  const dayLabel = (day: DailyBonusDay) => (
    <span className="flex items-center gap-2">
      {format(parseISO(day.date), "EEE, MMM d")}
      {day.date === todayDate ? <DotBadge dotClassName="bg-order-status-violet">Today</DotBadge> : null}
    </span>
  )
  const bonus = (day: DailyBonusDay) =>
    day.pool > 0 ? formatCurrency(day.pool) : <span className="text-muted-foreground">No tier</span>
  const sellers = (day: DailyBonusDay) => (
    <>
      {day.sellers}
      {day.absentSellers > 0 ? (
        <span className="block text-xs text-muted-foreground">{day.absentSellers} absent, no bonus</span>
      ) : null}
    </>
  )
  const payout = (day: DailyBonusDay) =>
    day.payout > 0 ? <span className="font-semibold">{formatCurrency(day.payout)}</span> : <span className="text-muted-foreground">—</span>

  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="pb-4">
        <OrderFormSectionHeader
          icon={CalendarDaysIcon}
          title="Days this month"
          description={`${periodLabel} · ${daysEarned} ${daysEarned === 1 ? "day" : "days"} reached a tier`}
        />
      </CardHeader>
      <CardContent className="px-0">
        {isLoading ? (
          <div className="px-4 pb-4">
            <Skeleton className="h-40 w-full" />
          </div>
        ) : isError ? (
          <div className="px-4 pb-4">
            <Empty className="border">
              <EmptyMedia variant="icon">
                <CalendarDaysIcon />
              </EmptyMedia>
              <EmptyTitle>Couldn't load this month's days</EmptyTitle>
              <EmptyDescription>Try refreshing the page.</EmptyDescription>
            </Empty>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-4 pb-4">
            <Empty className="border">
              <EmptyMedia variant="icon">
                <CalendarDaysIcon />
              </EmptyMedia>
              <EmptyTitle>No staff sales yet this month</EmptyTitle>
              <EmptyDescription>Each day with paid staff orders shows up here.</EmptyDescription>
            </Empty>
          </div>
        ) : (
          <>
            <Table className="max-md:hidden">
              <TableHeader className={TABLE_HEADER_CLASS}>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={TABLE_HEAD_CLASS}>Day</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Team sales</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Bonus each</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Sellers</TableHead>
                  <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Paid out</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((day) => (
                  <TableRow key={day.date} className="hover:bg-transparent">
                    <TableCell className="px-4 font-medium">{dayLabel(day)}</TableCell>
                    <TableCell className="px-4 text-right tabular-nums">{sales(day.totalStaffSales)}</TableCell>
                    <TableCell className="px-4 text-right tabular-nums">{bonus(day)}</TableCell>
                    <TableCell className="px-4 text-right tabular-nums">{sellers(day)}</TableCell>
                    <TableCell className="px-4 text-right tabular-nums">{payout(day)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter className="bg-muted/40">
                <TableRow className="hover:bg-transparent">
                  <TableCell className="px-4 text-muted-foreground">Month total</TableCell>
                  <TableCell className="px-4 text-right tabular-nums">{sales(totalStaffSales)}</TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell className="px-4 text-right font-semibold tabular-nums">{formatCurrency(pool)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>

            <DataCardList className="border-t">
              {rows.map((day) => (
                <DataCardItem key={day.date}>
                  <div className="font-medium">{dayLabel(day)}</div>
                  <dl className="grid grid-cols-2 gap-4">
                    <DataCardField label="Team sales" className="tabular-nums">
                      {sales(day.totalStaffSales)}
                    </DataCardField>
                    <DataCardField label="Bonus each" className="tabular-nums">
                      {bonus(day)}
                    </DataCardField>
                    <DataCardField label="Sellers" className="tabular-nums">
                      {sellers(day)}
                    </DataCardField>
                    <DataCardField label="Paid out" className="tabular-nums">
                      {payout(day)}
                    </DataCardField>
                  </dl>
                </DataCardItem>
              ))}
              <DataCardItem className="bg-muted/40">
                <dl className="grid grid-cols-2 gap-4">
                  <DataCardField label="Month sales" className="tabular-nums">
                    {sales(totalStaffSales)}
                  </DataCardField>
                  <DataCardField label="Month paid out" className="font-semibold tabular-nums">
                    {formatCurrency(pool)}
                  </DataCardField>
                </dl>
              </DataCardItem>
            </DataCardList>
          </>
        )}
      </CardContent>
    </Card>
  )
}

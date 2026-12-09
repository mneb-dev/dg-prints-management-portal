import { useMemo, useState } from "react"
import { format } from "date-fns"
import {
  CalendarDaysIcon,
  CreditCardIcon,
  Loader2Icon,
  PieChartIcon,
  PiggyBankIcon,
  ReceiptTextIcon,
  Share2Icon,
  TrendingUpIcon,
  WalletIcon,
} from "lucide-react"

import { Money } from "@/components/money"
import { DateRangeFilter } from "@/components/date-range-filter"
import { StatCard } from "@/components/dashboard/stat-card"
import { BreakdownCard } from "@/components/finance/breakdown-card"
import { FinanceTrendChartCard } from "@/components/finance/finance-trend-chart-card"
import { SoldByFilter } from "@/components/finance/sold-by-filter"
import { PageHeader } from "@/components/page-header"
import { PeriodTrack } from "@/components/period-track"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { EXPENSE_CATEGORIES } from "@/lib/expenses"
import { computePeriodRange, PERIOD_PRESETS, type PeriodPreset, type PeriodRange } from "@/lib/finance-period"
import { useFinanceSummary } from "@/lib/finance"
import { useSalesVisibility } from "@/lib/sales-visibility"
import { useUserOptions } from "@/lib/users"
import { formatCurrency } from "@/lib/utils"

// Share-of-revenue percentages for the KPI cards, computed from the already-fetched summary
// (no extra request). Returns null when there's no meaningful denominator to divide by.
function formatSharePercent(value: number, total: number): number | null {
  if (total <= 0) return null
  return Math.round((value / total) * 100)
}

/** "Sep 1 – Sep 24, 2026", or "Dec 1, 2025 – Jan 15, 2026" across years. */
function formatRange(range: PeriodRange): string {
  const sameYear = range.start.getFullYear() === range.end.getFullYear()
  return `${format(range.start, sameYear ? "MMM d" : "MMM d, yyyy")} – ${format(range.end, "MMM d, yyyy")}`
}

export function FinancePage() {
  const [preset, setPreset] = useState<PeriodPreset>("this_month")
  const [customFrom, setCustomFrom] = useState("")
  const [customTo, setCustomTo] = useState("")
  // "Sold by" filter (orders.created_by); empty = everyone. Inactive users are included so a former
  // staff member's past sales can still be checked.
  const [soldBy, setSoldBy] = useState<string[]>([])
  const { users: sellerOptions, isLoading: isLoadingSellers } = useUserOptions(true, true)
  // Expenses aren't tied to a seller, so everything built on them is hidden while filtering.
  const isSellerFiltered = soldBy.length > 0
  // Only offered while "Sold by" is set (off by default); picking "All" turns it back off.
  const [excludeSundays, setExcludeSundays] = useState(false)
  const isExcludingSundays = isSellerFiltered && excludeSundays
  function handleSoldByChange(ids: string[]) {
    setSoldBy(ids)
    if (ids.length === 0) setExcludeSundays(false)
  }

  const range = useMemo(
    () => computePeriodRange(preset, customFrom, customTo, new Date()),
    [preset, customFrom, customTo]
  )
  const dateFrom = range ? format(range.start, "yyyy-MM-dd") : ""
  const dateTo = range ? format(range.end, "yyyy-MM-dd") : ""

  const { summary, isLoading, isError } = useFinanceSummary(dateFrom, dateTo, soldBy, isExcludingSundays)
  const { isVisible } = useSalesVisibility()

  // Once a summary has loaded, keep it visible while a range change refetches in the background
  // instead of flashing every card back to a skeleton — only the very first load blocks on one.
  const showSkeleton = isLoading && !summary
  const isRefreshing = isLoading && !!summary
  const totalRevenue = summary?.totalRevenue ?? 0
  const totalExpenses = summary?.totalExpenses ?? 0
  const netProfit = summary?.netProfit ?? 0
  const outstandingBalance = summary?.outstandingBalance ?? 0
  const orderCount = summary?.revenueOrderCount ?? 0
  const partialOrderCount = summary?.partialOrderCount ?? 0
  const expenseCount = summary?.expenseCount ?? 0
  // The series has one point per calendar day of the range (zero-filled, ending today at the latest),
  // so this is collected revenue per day including days with no sales — same figure as the chart's legend.
  const dayCount = summary?.series.length ?? 0
  const avgDailyRevenue = dayCount > 0 ? totalRevenue / dayCount : 0

  const expensesPct = formatSharePercent(totalExpenses, totalRevenue)
  const netProfitPct = formatSharePercent(netProfit, totalRevenue)
  // The server buckets orders without a payment method under "unspecified".
  const paymentMethodData = Object.fromEntries(
    Object.entries(summary?.revenueByPaymentMethod ?? {}).map(([method, amount]) => [
      method === "unspecified" ? "Not specified" : method,
      amount,
    ])
  )
  const money = (amount: number) => <Money amount={amount} hidden={!isVisible} />

  // "Jane Cruz, Mark Reyes" for up to two people, "4 people" beyond that.
  const soldByLabel =
    soldBy.length === 0
      ? ""
      : soldBy.length <= 2
        ? soldBy
            .map((id) => {
              const user = sellerOptions.find((candidate) => candidate.id === id)
              return user ? `${user.firstName} ${user.lastName}` : "Unknown"
            })
            .join(", ")
        : `${soldBy.length} people`
  const rangeLabel = range ? formatRange(range) : "Pick a start and end date"

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Finance"
        description={
          isSellerFiltered
            ? `${rangeLabel} · Sold by ${soldByLabel}${isExcludingSundays ? " · Sundays excluded" : ""}`
            : rangeLabel
        }
        actions={
          isRefreshing ? (
            <span className="flex items-center gap-2 rounded-full bg-background px-2 py-1 text-xs text-muted-foreground ring-1 ring-border">
              <Loader2Icon className="size-3.5 animate-spin" />
              Updating…
            </span>
          ) : undefined
        }
      />

      {/* One period control for the whole page: KPIs, chart and breakdowns all follow it. */}
      <div className="-mt-2 flex flex-col gap-4">
        <PeriodTrack presets={PERIOD_PRESETS} value={preset} onChange={setPreset} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <SoldByFilter
            users={sellerOptions}
            isLoading={isLoadingSellers}
            value={soldBy}
            onChange={handleSoldByChange}
          />
          {isSellerFiltered ? (
            <label className="flex items-center gap-2 text-sm">
              <Switch
                size="sm"
                checked={excludeSundays}
                onCheckedChange={(checked) => setExcludeSundays(!!checked)}
              />
              Exclude Sundays
            </label>
          ) : null}
          {isSellerFiltered ? (
            <p className="text-xs text-muted-foreground">
              Expenses aren't split by seller, so they're hidden while filtering.
            </p>
          ) : null}
        </div>
        {preset === "custom" && (
          <div className="animate-in duration-200 fade-in-0 slide-in-from-top-1 motion-reduce:animate-none">
            <DateRangeFilter
              id="finance-date-range"
              from={customFrom}
              to={customTo}
              onChange={(from, to) => {
                setCustomFrom(from)
                setCustomTo(to)
              }}
            />
          </div>
        )}
      </div>

      {/* Five KPIs: two across on small screens (the last spans the row), 3 + 2 on lg/xl, all five from 2xl.
          Filtered by seller: three (no Expenses / Net profit), two across then all three from lg. */}
      <div
        className={
          isSellerFiltered
            ? "grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 min-[420px]:max-lg:[&>*:last-child]:col-span-2 lg:grid-cols-3"
            : "grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 min-[420px]:max-lg:[&>*:last-child]:col-span-2 lg:grid-cols-6 lg:max-2xl:[&>*]:col-span-2 lg:max-2xl:[&>*:nth-last-child(-n+2)]:col-span-3 2xl:grid-cols-5"
        }
      >
        {showSkeleton ? (
          Array.from({ length: isSellerFiltered ? 3 : 5 }).map((_, index) => (
            <Skeleton key={index} className="h-[88px] w-full rounded-xl" />
          ))
        ) : (
          <>
            <StatCard
              icon={TrendingUpIcon}
              label="Revenue"
              value={money(totalRevenue)}
              description={
                `Collected from ${orderCount.toLocaleString()} ${orderCount === 1 ? "order" : "orders"}` +
                (partialOrderCount > 0 ? ` · ${partialOrderCount.toLocaleString()} partially paid` : "")
              }
            />
            {isSellerFiltered ? null : (
              <>
                <StatCard
                  icon={ReceiptTextIcon}
                  label="Expenses"
                  value={formatCurrency(totalExpenses)}
                  description={
                    `${expenseCount.toLocaleString()} logged` +
                    (expensesPct !== null && isVisible ? ` · ${expensesPct}% of revenue` : "")
                  }
                />
                <StatCard
                  icon={PiggyBankIcon}
                  label={netProfit < 0 && isVisible ? "Net loss" : "Net profit"}
                  value={money(netProfit)}
                  valueClassName={isVisible && netProfit < 0 ? "text-destructive" : undefined}
                  description={netProfitPct !== null && isVisible ? `${netProfitPct}% margin` : "Revenue minus expenses"}
                />
              </>
            )}
            <StatCard
              icon={WalletIcon}
              label="Outstanding"
              value={formatCurrency(outstandingBalance)}
              description="Unpaid balance on orders"
            />
            <StatCard
              icon={CalendarDaysIcon}
              label="Avg / day"
              value={money(avgDailyRevenue)}
              description={
                `Revenue over ${dayCount.toLocaleString()} ${dayCount === 1 ? "day" : "days"}` +
                (isExcludingSundays ? ", Sundays excluded" : ", incl. days with no sales")
              }
            />
          </>
        )}
      </div>

      <FinanceTrendChartCard
        range={range}
        series={summary?.series ?? []}
        totals={{ revenue: totalRevenue, expenses: totalExpenses, net: netProfit }}
        isLoading={showSkeleton}
        isError={isError}
        hideExpenses={isSellerFiltered}
      />

      {/* Two across on tablets (the third spans the row), three from xl. Filtered by seller: the
          expenses breakdown is hidden, so the remaining two sit side by side from md. */}
      <div
        className={
          isSellerFiltered
            ? "grid grid-cols-1 gap-4 md:grid-cols-2"
            : "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 md:max-xl:[&>*:last-child]:col-span-2"
        }
      >
        {isSellerFiltered ? null : (
          <BreakdownCard
            icon={ReceiptTextIcon}
            title="Expenses by category"
            description="Where the money went"
            data={summary?.expensesByCategory ?? {}}
            order={EXPENSE_CATEGORIES}
            isLoading={showSkeleton}
            isError={isError}
            emptyIcon={PieChartIcon}
            emptyTitle="No expenses in this period"
            emptyDescription="The category breakdown appears once expenses are logged."
          />
        )}
        <BreakdownCard
          icon={Share2Icon}
          title="Revenue by channel"
          description="Where collected money came from"
          data={summary?.revenueByChannel ?? {}}
          masked={!isVisible}
          isLoading={showSkeleton}
          isError={isError}
          emptyIcon={Share2Icon}
          emptyTitle="No revenue in this period"
          emptyDescription="The channel breakdown appears once payments are collected."
        />
        <BreakdownCard
          icon={CreditCardIcon}
          title="Payment methods"
          description="How customers paid"
          data={paymentMethodData}
          masked={!isVisible}
          isLoading={showSkeleton}
          isError={isError}
          emptyIcon={CreditCardIcon}
          emptyTitle="No revenue in this period"
          emptyDescription="The payment method breakdown appears once payments are collected."
        />
      </div>
    </div>
  )
}

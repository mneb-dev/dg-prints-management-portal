import { useMemo, useState, type ReactNode } from "react"
import { differenceInCalendarDays, endOfMonth, format, parseISO, startOfMonth, subMonths } from "date-fns"
import { CalendarCheckIcon, CalendarClockIcon, InfoIcon, PenToolIcon, TrophyIcon } from "lucide-react"
import { toast } from "sonner"

import { CommissionByStaffTable } from "@/components/commission/commission-by-staff-table"
import { CommissionFilterBar, type CommissionReleaseFilter } from "@/components/commission/commission-filter-bar"
import { CommissionOrdersTable } from "@/components/commission/commission-orders-table"
import { CommissionSummaryCards } from "@/components/commission/commission-summary-cards"
import { DailyBonusCalendar } from "@/components/commission/daily-bonus-calendar"
import { DailyBonusProgress } from "@/components/commission/daily-bonus-progress"
import { DAILY_BONUS_HISTORY } from "@/components/commission/incentive-history-sources"
import { IncentiveHistoryTable } from "@/components/commission/incentive-history-table"
import { IncentiveOwnShareChart } from "@/components/commission/incentive-own-share-chart"
import { IncentiveStaffShareTable } from "@/components/commission/incentive-staff-share-table"
import { IncentiveTierProgress } from "@/components/commission/incentive-tier-progress"
import { PageHeader } from "@/components/page-header"
import { PaginationBar } from "@/components/pagination-bar"
import { Tabs, TabsContent, TabsIndicator, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAuth } from "@/lib/auth"
import {
  useCommissionOrders,
  useCommissionReleaseActions,
  useCommissionSummary,
  useMonthlyIncentiveSummary,
  usePreviousMonthlyIncentiveSummary,
} from "@/lib/commission"
import {
  DAILY_BONUS_START_DATE,
  MONTHLY_INCENTIVE_END_DATE,
  useDailyBonusSummary,
  useLiveNow,
  usePreviousDailyBonusSummary,
} from "@/lib/daily-bonus"
import { computePeriodRange } from "@/lib/finance-period"
import { useClampPage } from "@/lib/pagination"
import { useUserOptions } from "@/lib/users"

type IncentivesTab = "daily" | "incentives" | "layout"

const TAB_DESCRIPTIONS: Record<IncentivesTab, string> = {
  daily: "Daily team target — everyone at work who sold that day earns the full bonus",
  incentives: "Monthly team bonus, split by each person's share of sales",
  layout: "Per-order commission for layout work",
}

// The monthly Sales-target bonus's last month; from MONTHLY_INCENTIVE_END_DATE it earns nothing.
const LAST_MONTHLY_FROM = format(subMonths(parseISO(MONTHLY_INCENTIVE_END_DATE), 1), "yyyy-MM-dd")
const LAST_MONTHLY_TO = format(endOfMonth(parseISO(LAST_MONTHLY_FROM)), "yyyy-MM-dd")

// Segmented tabs — the same raised-pill track as the app's other one-click switchers.
const TAB_CLASS =
  "h-7 gap-2 rounded-md px-2 hover:text-foreground data-[active]:font-semibold data-[active]:text-accent-foreground [&_svg]:size-4"

export function IncentivesPage() {
  const { role } = useAuth()
  const isStaffView = role === "staff"

  const [selectedStaffId, setSelectedStaffId] = useState("")
  const [releaseFilter, setReleaseFilter] = useState<CommissionReleaseFilter>("all")
  const [isMutating, setIsMutating] = useState(false)
  // Local date is fine here: the shop and its staff are all in the Philippines.
  const monthlyEnded = format(new Date(), "yyyy-MM-dd") >= MONTHLY_INCENTIVE_END_DATE
  const [tab, setTab] = useState<IncentivesTab>("daily")

  // Layout commission has no date filter -- it always covers all time.
  const layoutBy = isStaffView ? undefined : selectedStaffId || undefined

  // Admin/superadmin only: roster for the "filter by staff member" picker. Restricted to role
  // "staff" since that's who commission is meaningfully tracked for.
  const { users: staffOptions } = useUserOptions(!isStaffView, true, "staff")

  // The daily tab reloads every minute, so an unlocked tier shows up without a page refresh.
  const now = useLiveNow(tab === "daily")
  const today = format(now, "yyyy-MM-dd")

  const daysToStart = differenceInCalendarDays(parseISO(DAILY_BONUS_START_DATE), now)

  // Fixed to "this calendar month" -- the incentive tab has no date filter of its own, since the
  // monthly incentive pool is an inherently monthly concept, not a lookback window to widen.
  const monthlyIncentiveRange = useMemo(() => computePeriodRange("this_month", "", "", parseISO(today)), [today])
  const monthlyIncentiveDateFrom = monthlyIncentiveRange ? format(monthlyIncentiveRange.start, "yyyy-MM-dd") : ""
  const monthlyIncentiveDateTo = monthlyIncentiveRange ? format(monthlyIncentiveRange.end, "yyyy-MM-dd") : ""
  const monthlyIncentivePeriodLabel = monthlyIncentiveRange ? format(monthlyIncentiveRange.start, "MMMM yyyy") : ""
  // Once the monthly bonus has ended, its tab only has history: skip its live month.
  const {
    data: monthlyIncentive,
    isLoading: isMonthlyIncentiveLoading,
    isError: isMonthlyIncentiveError,
  } = useMonthlyIncentiveSummary(
    monthlyEnded ? "" : monthlyIncentiveDateFrom,
    monthlyEnded ? "" : monthlyIncentiveDateTo
  )

  const {
    data: dailyBonus,
    isLoading: isDailyBonusLoading,
    isError: isDailyBonusLoadError,
  } = useDailyBonusSummary(monthlyIncentiveDateFrom, monthlyIncentiveDateTo, now.getTime())
  // A failed reload keeps the last figures on screen.
  const isDailyBonusError = isDailyBonusLoadError && !dailyBonus
  // Until the bonus officially starts, the daily tab is a preview: nothing is earned yet.
  const isDailyPreview = (dailyBonus?.today.date ?? today) < DAILY_BONUS_START_DATE

  // Staff-only comparison data: last calendar month is always fully elapsed, so no "clamp to
  // today" logic is needed here the way computePeriodRange's in-progress-period clamp assumes.
  const previousMonthAnchor = useMemo(() => subMonths(new Date(), 1), [])
  const previousMonthFrom = format(startOfMonth(previousMonthAnchor), "yyyy-MM-dd")
  const previousMonthTo = format(endOfMonth(previousMonthAnchor), "yyyy-MM-dd")
  const previousMonthPeriodLabel = format(previousMonthAnchor, "MMMM yyyy")
  // Monthly tab, staff: last month while the monthly bonus runs, then its final month for good.
  const monthlyPreviousFrom = monthlyEnded ? LAST_MONTHLY_FROM : previousMonthFrom
  const monthlyPreviousTo = monthlyEnded ? LAST_MONTHLY_TO : previousMonthTo
  const monthlyPreviousLabel = format(parseISO(monthlyPreviousFrom), "MMMM yyyy")
  const {
    data: previousMonthlyIncentive,
    isLoading: isPreviousMonthlyIncentiveLoading,
    isError: isPreviousMonthlyIncentiveError,
  } = usePreviousMonthlyIncentiveSummary(isStaffView ? monthlyPreviousFrom : "", isStaffView ? monthlyPreviousTo : "")

  // Daily tab, staff: last month's daily bonuses, once there is a month to look back on.
  const showPreviousDaily = isStaffView && previousMonthTo >= DAILY_BONUS_START_DATE
  const {
    data: previousDailyBonus,
    isLoading: isPreviousDailyBonusLoading,
    isError: isPreviousDailyBonusError,
  } = usePreviousDailyBonusSummary(showPreviousDaily ? previousMonthFrom : "", showPreviousDaily ? previousMonthTo : "")
  const dailyComparisonPercent =
    dailyBonus?.ownShare && previousDailyBonus?.ownShare && previousDailyBonus.ownShare.commissionShare > 0
      ? ((dailyBonus.ownShare.commissionShare - previousDailyBonus.ownShare.commissionShare) /
          previousDailyBonus.ownShare.commissionShare) *
        100
      : null

  const comparisonPercent =
    monthlyIncentive?.ownShare &&
    previousMonthlyIncentive?.ownShare &&
    previousMonthlyIncentive.ownShare.commissionShare > 0
      ? ((monthlyIncentive.ownShare.commissionShare - previousMonthlyIncentive.ownShare.commissionShare) /
          previousMonthlyIncentive.ownShare.commissionShare) *
        100
      : null

  const { rows, isLoading, isError, refetch: refetchSummary } = useCommissionSummary(layoutBy)
  // Any filter change sends the orders table back to page 1: the stored page only counts while the
  // filters it was picked under are still the current ones.
  const ordersFilterKey = `${layoutBy ?? ""}|${releaseFilter}`
  const [ordersPageState, setOrdersPageState] = useState({ filterKey: ordersFilterKey, page: 1 })
  const ordersPage = ordersPageState.filterKey === ordersFilterKey ? ordersPageState.page : 1
  const setOrdersPage = (page: number) => setOrdersPageState({ filterKey: ordersFilterKey, page })
  const [ordersPageSize, setOrdersPageSize] = useState(10)

  const {
    rows: orderRows,
    total: orderTotal,
    pendingReleaseIds,
    isLoading: isOrdersLoading,
    isFetching: isOrdersFetching,
    isError: isOrdersError,
    refetch: refetchOrders,
  } = useCommissionOrders({
    layoutBy,
    release: releaseFilter,
    page: ordersPage,
    pageSize: ordersPageSize,
  })
  useClampPage(ordersPage, ordersPageSize, orderTotal, isOrdersFetching, setOrdersPage)
  const { release, unrelease } = useCommissionReleaseActions()

  // Once rows have loaded once, keep them visible while a filter change refetches in the
  // background instead of flashing every card back to a skeleton — only the first load blocks.
  const showSkeleton = isLoading && rows.length === 0
  const showOrdersSkeleton = isOrdersLoading && orderRows.length === 0

  const own = rows[0]
  const sum = (key: "totalCommission" | "totalOrderCount" | "unpaidCommission" | "unpaidOrderCount" | "pendingReleaseCommission" | "pendingReleaseOrderCount" | "releasedCommission" | "releasedOrderCount") =>
    isStaffView ? (own?.[key] ?? 0) : rows.reduce((total, row) => total + row[key], 0)

  async function handleRelease(orderIds: string[]) {
    setIsMutating(true)
    try {
      const releasedIds = await release(orderIds)
      if (releasedIds.length === orderIds.length) {
        toast.success("Commission released.")
      } else {
        toast.success(`${releasedIds.length} of ${orderIds.length} commissions released.`)
      }
      refetchOrders()
      refetchSummary()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to release commission.")
    } finally {
      setIsMutating(false)
    }
  }

  async function handleUnrelease(orderIds: string[]) {
    setIsMutating(true)
    try {
      await unrelease(orderIds)
      toast.success("Commission release undone.")
      refetchOrders()
      refetchSummary()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to undo commission release.")
    } finally {
      setIsMutating(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Incentives" description={TAB_DESCRIPTIONS[tab]} />

      <Tabs value={tab} onValueChange={(value) => setTab(value as IncentivesTab)}>
        <TabsList className="w-fit gap-1 rounded-lg border border-input bg-muted/60 p-1">
          <TabsTrigger value="daily" className={TAB_CLASS}>
            <CalendarCheckIcon aria-hidden />
            Daily Team Bonus
          </TabsTrigger>
          <TabsTrigger value="incentives" className={TAB_CLASS}>
            <TrophyIcon aria-hidden />
            Sales-target bonus
          </TabsTrigger>
          <TabsTrigger value="layout" className={TAB_CLASS}>
            <PenToolIcon aria-hidden />
            Layout commission
          </TabsTrigger>
          <TabsIndicator className="top-0.5 bottom-0.5 z-0 h-auto rounded-md bg-accent shadow-sm ring-1 ring-primary/40" />
        </TabsList>

        <TabsContent
          value="daily"
          className="flex animate-in flex-col gap-6 duration-200 fade-in-0 motion-reduce:animate-none"
        >
          {isDailyPreview ? (
            <BonusChangeBanner
              title="The Daily Team Bonus officially starts on January 1, 2027"
              description="It replaces the Sales-target bonus. Until then this page is a preview, and no daily bonus is earned."
              countdown={daysToStart <= 1 ? "Starts tomorrow" : `Starts in ${daysToStart} days`}
            />
          ) : null}

          <DailyBonusProgress
            date={dailyBonus?.today.date ?? ""}
            periodLabel={dailyBonus ? format(parseISO(dailyBonus.today.date), "EEEE, MMMM d") : "Today"}
            totalStaffSales={dailyBonus?.today.totalStaffSales ?? 0}
            pool={dailyBonus?.today.pool ?? 0}
            tiers={dailyBonus?.tiers ?? []}
            isLoading={isDailyBonusLoading && !dailyBonus}
            isError={isDailyBonusError}
            isStaffView={isStaffView}
            isPreview={isDailyPreview}
          />

          {isStaffView ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <IncentiveOwnShareChart
                {...DAILY_SHARE_COPY}
                {...(isDailyPreview ? DAILY_PREVIEW_SHARE_COPY : null)}
                periodLabel={monthlyIncentivePeriodLabel}
                ownShare={dailyBonus?.ownShare ?? null}
                pool={dailyBonus?.pool ?? 0}
                isLoading={isDailyBonusLoading && !dailyBonus}
                isError={isDailyBonusError}
                comparisonPercent={dailyComparisonPercent}
              />
              {showPreviousDaily ? (
                <IncentiveOwnShareChart
                  {...DAILY_SHARE_COPY}
                  periodLabel={previousMonthPeriodLabel}
                  ownShare={previousDailyBonus?.ownShare ?? null}
                  pool={previousDailyBonus?.pool ?? 0}
                  isLoading={isPreviousDailyBonusLoading && !previousDailyBonus}
                  isError={isPreviousDailyBonusError}
                />
              ) : null}
            </div>
          ) : null}

          {!isStaffView ? (
            <DailyBonusCalendar
              currentMonth={monthlyIncentiveDateFrom}
              current={dailyBonus}
              isCurrentLoading={isDailyBonusLoading && !dailyBonus}
              isCurrentError={isDailyBonusError}
            />
          ) : null}

          {!isStaffView ? (
            <IncentiveStaffShareTable
              rows={dailyBonus?.perStaff ?? []}
              isLoading={isDailyBonusLoading && !dailyBonus}
              isError={isDailyBonusError}
              title="Bonus split"
              description="What each person earned from this month's daily bonuses"
              amountLabel="Bonus"
              showDaysEarned
            />
          ) : null}

          {!isStaffView ? <IncentiveHistoryTable source={DAILY_BONUS_HISTORY} /> : null}
        </TabsContent>

        <TabsContent
          value="incentives"
          className="flex animate-in flex-col gap-6 duration-200 fade-in-0 motion-reduce:animate-none"
        >
          {monthlyEnded ? (
            <Notice>
              The monthly sales-target bonus ended in December 2026 and was replaced by the{" "}
              <button
                type="button"
                onClick={() => setTab("daily")}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Daily Team Bonus
              </button>
              . {isStaffView ? "Your last monthly bonus is below." : "Past months can still be released below."}
            </Notice>
          ) : (
            <>
              <BonusChangeBanner
                title="The Sales-target bonus will end on December 31, 2026"
                description="Sales made until then still count toward December's target. The Daily Team Bonus replaces it on January 1."
                countdown={
                  daysToStart <= 1 ? "Last day" : `${daysToStart - 1} ${daysToStart === 2 ? "day" : "days"} left`
                }
              />
              <IncentiveTierProgress
                periodLabel={monthlyIncentivePeriodLabel}
                totalStaffSales={monthlyIncentive?.totalStaffSales ?? 0}
                pool={monthlyIncentive?.pool ?? 0}
                tiers={monthlyIncentive?.tiers ?? []}
                isLoading={isMonthlyIncentiveLoading && !monthlyIncentive}
                isError={isMonthlyIncentiveError}
                isStaffView={isStaffView}
              />
            </>
          )}

          {isStaffView && monthlyEnded ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <IncentiveOwnShareChart
                periodLabel={monthlyPreviousLabel}
                ownShare={previousMonthlyIncentive?.ownShare ?? null}
                pool={previousMonthlyIncentive?.pool ?? 0}
                isLoading={isPreviousMonthlyIncentiveLoading && !previousMonthlyIncentive}
                isError={isPreviousMonthlyIncentiveError}
              />
            </div>
          ) : isStaffView ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <IncentiveOwnShareChart
                periodLabel={monthlyIncentivePeriodLabel}
                ownShare={monthlyIncentive?.ownShare ?? null}
                pool={monthlyIncentive?.pool ?? 0}
                isLoading={isMonthlyIncentiveLoading && !monthlyIncentive}
                isError={isMonthlyIncentiveError}
                comparisonPercent={comparisonPercent}
              />
              <IncentiveOwnShareChart
                periodLabel={monthlyPreviousLabel}
                ownShare={previousMonthlyIncentive?.ownShare ?? null}
                pool={previousMonthlyIncentive?.pool ?? 0}
                isLoading={isPreviousMonthlyIncentiveLoading && !previousMonthlyIncentive}
                isError={isPreviousMonthlyIncentiveError}
              />
            </div>
          ) : null}

          {!isStaffView ? (
            <>
              {!monthlyEnded ? (
                <IncentiveStaffShareTable
                  rows={monthlyIncentive?.perStaff ?? []}
                  isLoading={isMonthlyIncentiveLoading && !monthlyIncentive}
                  isError={isMonthlyIncentiveError}
                />
              ) : null}
              <IncentiveHistoryTable />
            </>
          ) : null}
        </TabsContent>

        <TabsContent
          value="layout"
          className="flex animate-in flex-col gap-6 duration-200 fade-in-0 motion-reduce:animate-none"
        >

          <CommissionFilterBar
            staffOptions={isStaffView ? undefined : staffOptions}
            selectedStaffId={isStaffView ? undefined : selectedStaffId}
            onSelectedStaffIdChange={isStaffView ? undefined : setSelectedStaffId}
            releaseFilter={releaseFilter}
            onReleaseFilterChange={setReleaseFilter}
          />

          <CommissionSummaryCards
            showTotals={!isStaffView}
            totalCommission={sum("totalCommission")}
            totalOrderCount={sum("totalOrderCount")}
            releasedCommission={sum("releasedCommission")}
            releasedOrderCount={sum("releasedOrderCount")}
            unpaidCommission={sum("unpaidCommission")}
            unpaidOrderCount={sum("unpaidOrderCount")}
            pendingReleaseCommission={sum("pendingReleaseCommission")}
            pendingReleaseOrderCount={sum("pendingReleaseOrderCount")}
            isLoading={showSkeleton}
          />

          {/* With one staff member picked, the table would only repeat the cards above. */}
          {!isStaffView && !selectedStaffId ? (
            <CommissionByStaffTable rows={rows} isLoading={showSkeleton} isError={isError} />
          ) : null}

          <CommissionOrdersTable
            rows={orderRows}
            pendingReleaseIds={pendingReleaseIds}
            isLoading={showOrdersSkeleton}
            isError={isOrdersError}
            isStaffView={isStaffView}
            showStaffColumn={!isStaffView && !selectedStaffId}
            onRelease={handleRelease}
            onUnrelease={handleUnrelease}
            isMutating={isMutating}
            footer={
              orderTotal > 0 && (
                <PaginationBar
                  page={ordersPage}
                  pageSize={ordersPageSize}
                  total={orderTotal}
                  itemLabel="orders"
                  onPageChange={setOrdersPage}
                  onPageSizeChange={(pageSize) => {
                    setOrdersPageSize(pageSize)
                    setOrdersPage(1)
                  }}
                  disabled={isOrdersFetching || isOrdersError}
                />
              )
            }
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}

const DAILY_SHARE_COPY = {
  description: "Your daily bonuses vs the rest of the team's",
  shareCaption: (percent: number) => `${percent.toFixed(1)}% of everything paid out this month`,
  emptyTitle: "No daily bonus earned",
  noPoolText: "No day reached a tier this month.",
  noShareText: "You had no sales on a day that reached a tier, or you were absent.",
}

// This month's card while nothing is earned yet.
const DAILY_PREVIEW_SHARE_COPY = {
  emptyTitle: "Not started yet",
  noPoolText: "Daily bonuses start on January 1, 2027.",
}

/** Staff and admins see this on both bonus tabs until the Daily Team Bonus replaces the
 * Sales-target bonus. Same gold look as the Orders page's
 * partial payments banner. */
function BonusChangeBanner({
  title,
  description,
  countdown,
}: {
  title: string
  description: string
  countdown: string
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-wrap items-center gap-4 rounded-xl border border-l-4 border-l-order-status-gold bg-order-status-gold/10 p-4 shadow-[var(--shadow-button)]"
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-order-status-gold/20 text-order-status-gold">
        <CalendarClockIcon aria-hidden className="size-6" />
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-lg leading-snug font-semibold text-balance">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <span className="shrink-0 rounded-full bg-order-status-gold/20 px-4 py-1 text-sm font-semibold tabular-nums ring-1 ring-order-status-gold/40">
        {countdown}
      </span>
    </section>
  )
}

/** One-line info strip, same look as the tier card's "next tier" hint. */
function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-accent/50 px-4 py-2 text-sm text-muted-foreground">
      <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
      <span>{children}</span>
    </p>
  )
}

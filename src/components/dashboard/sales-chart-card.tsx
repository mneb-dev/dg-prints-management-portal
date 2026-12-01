import { useMemo, useState } from "react"
import {
  eachDayOfInterval,
  endOfDay,
  endOfMonth,
  format,
  isWithinInterval,
  startOfDay,
  startOfMonth,
  subMonths,
} from "date-fns"
import {
  ChevronDownIcon,
  LineChartIcon,
  MinusIcon,
  RotateCcwIcon,
  SparklesIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { Money } from "@/components/money"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useAuth } from "@/lib/auth"
import { ORDER_TERMINAL_STATUSES } from "@/lib/order-status"
import { getAmountCollected, useSalesOrders } from "@/lib/orders"
import { MASKED_AMOUNT, useSalesVisibility } from "@/lib/sales-visibility"
import type { PaymentStatus, SalesPoint as SaleOrder } from "@/lib/orders"
import { PAYMENT_STATUS_LABELS } from "@/components/orders/payment-status-badge"
import { useUserOptions } from "@/lib/users"
import type { UserOption } from "@/lib/users"
import { formatCurrency } from "@/lib/utils"

type SalesPoint = { label: string; [seriesKey: string]: number | string }
type Bucket = { label: string; start: Date; end: Date }
type PeriodRange = { currentStart: Date; currentEnd: Date; previousStart: Date }

type CompareBy = "total" | "creator" | "payment"

const COMPARE_LABELS: Record<CompareBy, string> = {
  total: "Total",
  creator: "Staff",
  payment: "Payment",
}

const COMPARE_ARIA_LABELS: Record<CompareBy, string> = {
  total: "Show a single total line",
  creator: "Compare by staff",
  payment: "Compare by payment status",
}

const COMPARE_OPTIONS: CompareBy[] = ["total", "creator", "payment"]

// Only statuses that carry collected money: unpaid orders collect nothing, and refunded ones are
// already dropped by the terminal-status check, so either would just be a flat ₱0 line.
const COLLECTED_PAYMENT_STATUSES = ["partially_paid", "paid"] as const satisfies readonly PaymentStatus[]
type CollectedPaymentStatus = (typeof COLLECTED_PAYMENT_STATUSES)[number]

// Joined, pill-in-a-track segmented control built from ToggleGroup/Toggle — the active segment keeps
// Toggle's own primary-token pressed styles.
const SEGMENTED_GROUP_CLASS = "flex-nowrap gap-0.5 rounded-lg border border-input bg-muted/40 p-0.5"
const SEGMENTED_ITEM_CLASS = "h-7 rounded-md border-0 px-2.5 text-xs"

// The chart always covers the current month up to today (never future days), compared against
// the whole previous month.
function currentMonthRange(now: Date): PeriodRange {
  return {
    currentStart: startOfMonth(now),
    currentEnd: endOfDay(now),
    previousStart: startOfMonth(subMonths(now, 1)),
  }
}

// Money actually collected (getAmountCollected: full total when paid, the deposit when partially
// paid, nothing when unpaid). Cancelled/refunded/returned orders are excluded so a refund drops out
// of sales immediately — same predicate Finance's finance_summary() uses for revenue.
function collectedAmount(order: SaleOrder): number {
  return ORDER_TERMINAL_STATUSES.includes(order.status) ? 0 : getAmountCollected(order)
}

function sumOrdersInRange(orders: SaleOrder[], start: Date, end: Date): number {
  return orders.reduce((sum, order) => {
    const createdAt = new Date(order.createdAt)
    return isWithinInterval(createdAt, { start, end }) ? sum + collectedAmount(order) : sum
  }, 0)
}

function buildDailyBuckets(range: PeriodRange): Bucket[] {
  return eachDayOfInterval({ start: range.currentStart, end: range.currentEnd }).map((day) => ({
    label: format(day, "MMM d"),
    start: startOfDay(day),
    end: endOfDay(day),
  }))
}

function buildSeries(orders: SaleOrder[], buckets: Bucket[]): SalesPoint[] {
  return buckets.map((bucket) => ({
    label: bucket.label,
    total: sumOrdersInRange(orders, bucket.start, bucket.end),
  }))
}

function buildCreatorSeries(orders: SaleOrder[], buckets: Bucket[], creatorIds: string[]): SalesPoint[] {
  return buckets.map((bucket) => {
    const point: SalesPoint = { label: bucket.label }
    for (const id of creatorIds) {
      point[id] = sumOrdersInRange(
        orders.filter((order) => order.createdBy === id),
        bucket.start,
        bucket.end
      )
    }
    return point
  })
}

function buildPaymentStatusSeries(
  orders: SaleOrder[],
  buckets: Bucket[],
  statuses: CollectedPaymentStatus[]
): SalesPoint[] {
  return buckets.map((bucket) => {
    const point: SalesPoint = { label: bucket.label }
    for (const status of statuses) {
      point[status] = sumOrdersInRange(
        orders.filter((order) => order.payment.status === status),
        bucket.start,
        bucket.end
      )
    }
    return point
  })
}

type TrendKind = "up" | "down" | "flat" | "new" | "none"
type Trend = { kind: TrendKind; pct: number }

// Same tinted status-token variants the other Badges use — no bespoke colors.
const TREND_BADGE_VARIANTS = {
  up: "success",
  down: "destructive",
  flat: "secondary",
  new: "info",
} as const satisfies Record<Exclude<TrendKind, "none">, string>

// "new" = sales this period with nothing to compare against — shown as "New" rather than a
// made-up +100%. "none" = nothing on either side, so the badge is hidden entirely.
function computeTrend(current: number, previous: number): Trend {
  if (previous <= 0) return current > 0 ? { kind: "new", pct: 0 } : { kind: "none", pct: 0 }
  const pct = Math.round(((current - previous) / previous) * 100)
  if (pct === 0) return { kind: "flat", pct }
  return { kind: pct > 0 ? "up" : "down", pct }
}

function formatTrendValue(trend: Trend): string {
  if (trend.kind === "new") return "New"
  if (trend.kind === "flat") return "0%"
  return `${trend.pct > 0 ? "+" : "−"}${Math.abs(trend.pct).toLocaleString()}%`
}

function TrendIcon({ kind }: { kind: TrendKind }) {
  if (kind === "up") return <TrendingUpIcon aria-hidden />
  if (kind === "down") return <TrendingDownIcon aria-hidden />
  if (kind === "new") return <SparklesIcon aria-hidden />
  return <MinusIcon aria-hidden />
}

// Default "Compare by staff" lines when no one is explicitly picked: the creators who collected the
// most in the (already filtered) period, so the chart opens on the people who actually moved revenue.
function topCreatorIds(orders: SaleOrder[], limit: number): string[] {
  const totals = new Map<string, number>()
  for (const order of orders) {
    if (order.createdBy == null) continue
    const amount = collectedAmount(order)
    if (amount <= 0) continue
    totals.set(order.createdBy, (totals.get(order.createdBy) ?? 0) + amount)
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id)
}

const DEFAULT_CHART_CONFIG = {
  total: { label: "Collected", color: "var(--color-chart-1)" },
} satisfies ChartConfig

const LINE_COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
]
const MAX_SELECTED_CREATORS = LINE_COLORS.length

// Straight segments with a dot per day — easier to read day-by-day than a smoothed curve.
const LINE_DOT = { r: 3 }
const LINE_ACTIVE_DOT = { r: 5 }

function creatorFullName(user: UserOption): string {
  return `${user.firstName} ${user.lastName}`
}

// Colors are assigned by each person's stable position in the full user list (not selection
// order), so a person's line color never shifts just because they were reselected in a different
// order.
function buildCreatorChartConfig(selectedIds: string[], userOptions: UserOption[]): ChartConfig {
  const indexById = new Map(userOptions.map((user, index) => [user.id, index]))
  const sortedIds = [...selectedIds].sort((a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0))
  const config: ChartConfig = {}
  sortedIds.forEach((id, colorIndex) => {
    const user = userOptions.find((candidate) => candidate.id === id)
    config[id] = {
      label: user ? creatorFullName(user) : "Unknown",
      color: LINE_COLORS[colorIndex % LINE_COLORS.length],
    }
  })
  return config
}

// Colors are assigned by each status's stable position (not selection order), so a status's line
// color never shifts just because it was reselected in a different order.
function buildPaymentStatusChartConfig(selectedStatuses: CollectedPaymentStatus[]): ChartConfig {
  const sortedStatuses = [...selectedStatuses].sort(
    (a, b) => COLLECTED_PAYMENT_STATUSES.indexOf(a) - COLLECTED_PAYMENT_STATUSES.indexOf(b)
  )
  const config: ChartConfig = {}
  sortedStatuses.forEach((status, colorIndex) => {
    config[status] = {
      label: PAYMENT_STATUS_LABELS[status],
      color: LINE_COLORS[colorIndex % LINE_COLORS.length],
    }
  })
  return config
}

export function SalesChartCard() {
  const { role, user } = useAuth()
  const isStaffView = role === "staff"
  // Staff only ever see their own orders — filtered by the server's query, so they also fetch less.
  const ownUserId = isStaffView ? user?.id : undefined

  const [selectedCreatorIds, setSelectedCreatorIds] = useState<string[]>([])
  const [selectedPaymentStatuses, setSelectedPaymentStatuses] = useState<CollectedPaymentStatus[]>([])
  const [compareBy, setCompareBy] = useState<CompareBy>("total")

  // Computed once per mount — the dashboard is reloaded far more often than a month rolls over.
  const range = useMemo(() => currentMonthRange(new Date()), [])

  // Hold off until a staff member's id is known, so they never fetch the unfiltered list.
  const canFetch = !isStaffView || Boolean(ownUserId)
  const dateFrom = canFetch ? format(range.previousStart, "yyyy-MM-dd") : ""
  const dateTo = canFetch ? format(range.currentEnd, "yyyy-MM-dd") : ""
  const { salesOrders, isLoading, isError } = useSalesOrders(dateFrom, dateTo, ownUserId)
  const { isVisible } = useSalesVisibility()
  const showAmounts = !isStaffView && isVisible
  // The user list only feeds the admin "Created by" filter and comparison lines — staff skip it.
  const { users: userOptions, isLoading: isLoadingUsers } = useUserOptions(!isStaffView, true)
  // Fetch includes inactive users so past orders from a former staff member can still be
  // isolated/rolled up, but inactive accounts shouldn't be offered as pickable filter options.
  const activeUserOptions = userOptions.filter((user) => user.status === "active")

  const { currentOrders, previousOrders } = useMemo(() => {
    const current: SaleOrder[] = []
    const previous: SaleOrder[] = []
    for (const order of salesOrders) {
      const createdAt = new Date(order.createdAt)
      ;(createdAt >= range.currentStart ? current : previous).push(order)
    }
    return { currentOrders: current, previousOrders: previous }
  }, [salesOrders, range])

  const creatorIdSet = useMemo(() => new Set(selectedCreatorIds), [selectedCreatorIds])
  const paymentStatusSet = useMemo(() => new Set<PaymentStatus>(selectedPaymentStatuses), [selectedPaymentStatuses])
  const filteredCurrentOrders = useMemo(
    () =>
      currentOrders.filter(
        (order) =>
          (creatorIdSet.size === 0 || (order.createdBy != null && creatorIdSet.has(order.createdBy))) &&
          (paymentStatusSet.size === 0 || paymentStatusSet.has(order.payment.status))
      ),
    [currentOrders, creatorIdSet, paymentStatusSet]
  )
  const filteredPreviousOrders = useMemo(
    () =>
      previousOrders.filter(
        (order) =>
          (creatorIdSet.size === 0 || (order.createdBy != null && creatorIdSet.has(order.createdBy))) &&
          (paymentStatusSet.size === 0 || paymentStatusSet.has(order.payment.status))
      ),
    [previousOrders, creatorIdSet, paymentStatusSet]
  )

  // "Compare by" alone decides which lines the chart draws; the creator/payment filters only narrow
  // which orders are included. Staff always see the single total line.
  const effectiveCompareBy: CompareBy = isStaffView ? "total" : compareBy
  const creatorLineIds = useMemo(
    () =>
      effectiveCompareBy !== "creator"
        ? []
        : selectedCreatorIds.length > 0
          ? selectedCreatorIds
          : topCreatorIds(filteredCurrentOrders, MAX_SELECTED_CREATORS),
    [effectiveCompareBy, selectedCreatorIds, filteredCurrentOrders]
  )
  const paymentLineStatuses = useMemo<CollectedPaymentStatus[]>(
    () =>
      effectiveCompareBy !== "payment"
        ? []
        : selectedPaymentStatuses.length > 0
          ? selectedPaymentStatuses
          : [...COLLECTED_PAYMENT_STATUSES],
    [effectiveCompareBy, selectedPaymentStatuses]
  )
  const chartConfig = useMemo<ChartConfig>(() => {
    if (effectiveCompareBy === "creator") return buildCreatorChartConfig(creatorLineIds, userOptions)
    if (effectiveCompareBy === "payment") return buildPaymentStatusChartConfig(paymentLineStatuses)
    return DEFAULT_CHART_CONFIG
  }, [effectiveCompareBy, creatorLineIds, paymentLineStatuses, userOptions])
  const multiLineKeys: string[] | null =
    effectiveCompareBy === "creator"
      ? creatorLineIds
      : effectiveCompareBy === "payment"
        ? paymentLineStatuses
        : null
  const series = useMemo(() => {
    const buckets = buildDailyBuckets(range)
    if (effectiveCompareBy === "creator") return buildCreatorSeries(filteredCurrentOrders, buckets, creatorLineIds)
    if (effectiveCompareBy === "payment")
      return buildPaymentStatusSeries(filteredCurrentOrders, buckets, paymentLineStatuses)
    return buildSeries(filteredCurrentOrders, buckets)
  }, [filteredCurrentOrders, range, effectiveCompareBy, creatorLineIds, paymentLineStatuses])

  const hasActiveFilters =
    selectedPaymentStatuses.length > 0 || selectedCreatorIds.length > 0 || compareBy !== "total"

  function resetFilters() {
    setSelectedPaymentStatuses([])
    setSelectedCreatorIds([])
    setCompareBy("total")
  }

  // Chip dots reuse the line color when that dimension is driving the chart, otherwise the single
  // series color.
  function chipDotColor(key: string, isCompareDimension: boolean): string {
    return isCompareDimension ? ((chartConfig[key]?.color as string) ?? "var(--color-chart-1)") : "var(--color-chart-1)"
  }

  const periodTotal = filteredCurrentOrders.reduce((sum, order) => sum + collectedAmount(order), 0)
  const previousTotal = filteredPreviousOrders.reduce((sum, order) => sum + collectedAmount(order), 0)
  const trend = computeTrend(periodTotal, previousTotal)

  function toggleCreator(id: string, checked: boolean) {
    setSelectedCreatorIds((prev) => (checked ? [...prev, id] : prev.filter((existing) => existing !== id)))
  }

  function removeCreator(id: string) {
    setSelectedCreatorIds((prev) => prev.filter((existing) => existing !== id))
  }

  function togglePaymentStatus(status: CollectedPaymentStatus, checked: boolean) {
    setSelectedPaymentStatuses((prev) =>
      checked ? [...prev, status] : prev.filter((existing) => existing !== status)
    )
  }

  function removePaymentStatus(status: CollectedPaymentStatus) {
    setSelectedPaymentStatuses((prev) => prev.filter((existing) => existing !== status))
  }

  const creatorTriggerLabel =
    selectedCreatorIds.length === 0
      ? "All"
      : selectedCreatorIds.length === 1
        ? (() => {
            const user = userOptions.find((candidate) => candidate.id === selectedCreatorIds[0])
            return user ? creatorFullName(user) : "1 selected"
          })()
        : `${selectedCreatorIds.length} selected`
  const paymentTriggerLabel =
    selectedPaymentStatuses.length === 0
      ? "All"
      : selectedPaymentStatuses.length === 1
        ? PAYMENT_STATUS_LABELS[selectedPaymentStatuses[0]]
        : `${selectedPaymentStatuses.length} selected`

  const monthLabel = format(range.currentStart, "MMMM yyyy")

  return (
    <Card className="xl:col-span-3">
      <CardHeader>
        <CardTitle>Sales overview</CardTitle>
        <CardDescription>
          {isStaffView
            ? "Your sales this month — orders you created"
            : effectiveCompareBy === "creator"
            ? "Amount collected this month · compared by staff"
            : effectiveCompareBy === "payment"
              ? "Amount collected this month · compared by payment status"
              : "Amount collected this month"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!isStaffView ? (
          <div className="mb-4 flex flex-col gap-3 border-b pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="max-w-52 justify-between gap-1.5 text-xs"
                    />
                  }
                >
                  <span className="truncate">
                    <span className="text-muted-foreground">Payment:</span> {paymentTriggerLabel}
                  </span>
                  <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Filter by payment status</DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    checked={selectedPaymentStatuses.length === 0}
                    onCheckedChange={() => setSelectedPaymentStatuses([])}
                  >
                    All
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  {COLLECTED_PAYMENT_STATUSES.map((status) => (
                    <DropdownMenuCheckboxItem
                      key={status}
                      checked={selectedPaymentStatuses.includes(status)}
                      onCheckedChange={(checked) => togglePaymentStatus(status, !!checked)}
                    >
                      {PAYMENT_STATUS_LABELS[status]}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isLoadingUsers}
                      className="max-w-56 justify-between gap-1.5 text-xs"
                    />
                  }
                >
                  <span className="truncate">
                    <span className="text-muted-foreground">Created by:</span> {creatorTriggerLabel}
                  </span>
                  <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Filter by creator</DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    checked={selectedCreatorIds.length === 0}
                    onCheckedChange={() => setSelectedCreatorIds([])}
                  >
                    All
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  {activeUserOptions.map((user) => {
                    const isChecked = selectedCreatorIds.includes(user.id)
                    const atCap = !isChecked && selectedCreatorIds.length >= MAX_SELECTED_CREATORS
                    return (
                      <DropdownMenuCheckboxItem
                        key={user.id}
                        checked={isChecked}
                        disabled={atCap}
                        title={atCap ? `Up to ${MAX_SELECTED_CREATORS} people can be compared at once` : undefined}
                        onCheckedChange={(checked) => toggleCreator(user.id, !!checked)}
                      >
                        {creatorFullName(user)}
                      </DropdownMenuCheckboxItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
              <div className="ml-auto flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Compare by</span>
                <ToggleGroup
                  aria-label="Compare by"
                  value={[compareBy]}
                  onValueChange={(next) => {
                    const value = next[0] as CompareBy | undefined
                    if (value) setCompareBy(value)
                  }}
                  className={SEGMENTED_GROUP_CLASS}
                >
                  {COMPARE_OPTIONS.map((value) => (
                    <Toggle
                      key={value}
                      value={value}
                      aria-label={COMPARE_ARIA_LABELS[value]}
                      className={SEGMENTED_ITEM_CLASS}
                    >
                      {COMPARE_LABELS[value]}
                    </Toggle>
                  ))}
                </ToggleGroup>
                {hasActiveFilters ? (
                  <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={resetFilters}>
                    <RotateCcwIcon className="size-3.5" />
                    Reset
                  </Button>
                ) : null}
              </div>
            </div>

            {selectedPaymentStatuses.length > 0 || selectedCreatorIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedPaymentStatuses.map((status) => {
                  const name = PAYMENT_STATUS_LABELS[status]
                  return (
                    <Badge key={status} variant="secondary" className="gap-1.5 pr-1">
                      <span
                        aria-hidden
                        className="size-2 shrink-0 translate-y-px rounded-full"
                        style={{ backgroundColor: chipDotColor(status, effectiveCompareBy === "payment") }}
                      />
                      <span className="leading-tight">{name}</span>
                      <button
                        type="button"
                        onClick={() => removePaymentStatus(status)}
                        className="rounded-full p-0.5 hover:bg-foreground/10"
                      >
                        <XIcon className="size-3" />
                        <span className="sr-only">Remove filter: {name}</span>
                      </button>
                    </Badge>
                  )
                })}
                {selectedCreatorIds.map((id) => {
                  const user = userOptions.find((candidate) => candidate.id === id)
                  const name = user ? creatorFullName(user) : "Unknown"
                  return (
                    <Badge key={id} variant="secondary" className="gap-1.5 pr-1">
                      <span
                        aria-hidden
                        className="size-2 shrink-0 translate-y-px rounded-full"
                        style={{ backgroundColor: chipDotColor(id, effectiveCompareBy === "creator") }}
                      />
                      <span className="leading-tight">{name}</span>
                      <button
                        type="button"
                        onClick={() => removeCreator(id)}
                        className="rounded-full p-0.5 hover:bg-foreground/10"
                      >
                        <XIcon className="size-3" />
                        <span className="sr-only">Remove filter: {name}</span>
                      </button>
                    </Badge>
                  )
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        {isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : isError ? (
          <Empty className="border">
            <EmptyMedia variant="icon">
              <TriangleAlertIcon />
            </EmptyMedia>
            <EmptyTitle>Couldn't load sales data</EmptyTitle>
            <EmptyDescription>Try refreshing the page.</EmptyDescription>
          </Empty>
        ) : filteredCurrentOrders.length === 0 ? (
          <Empty className="border">
            <EmptyMedia variant="icon">
              <LineChartIcon />
            </EmptyMedia>
            <EmptyTitle>No sales yet this month</EmptyTitle>
            <EmptyDescription>
              {isStaffView
                ? "Paid orders you create will appear here."
                : "Collected payments will appear here once orders come in."}
            </EmptyDescription>
          </Empty>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                {!isStaffView ? (
                  <span className="text-3xl font-semibold tabular-nums">
                    <Money amount={periodTotal} hidden={!isVisible} />
                  </span>
                ) : null}
                <span className="text-xs text-muted-foreground">
                  {isStaffView ? `Your sales in ${monthLabel}` : `Collected in ${monthLabel}`}
                </span>
              </div>
              {trend.kind !== "none" ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Badge
                        variant={TREND_BADGE_VARIANTS[trend.kind]}
                        className="h-6 cursor-default gap-1.5 px-2.5 [&>svg]:size-3.5!"
                      />
                    }
                  >
                    <TrendIcon kind={trend.kind} />
                    <span className="font-semibold tabular-nums">{formatTrendValue(trend)}</span>
                    <span className="font-normal opacity-80">vs last month</span>
                  </TooltipTrigger>
                  <TooltipContent>
                    <div className="flex flex-col gap-0.5">
                      <span>
                        Last month: {format(range.previousStart, "MMM d, yyyy")} –{" "}
                        {format(endOfMonth(range.previousStart), "MMM d, yyyy")}
                      </span>
                      {showAmounts ? (
                        <span className="tabular-nums">
                          {formatCurrency(previousTotal)} → {formatCurrency(periodTotal)}
                        </span>
                      ) : null}
                    </div>
                  </TooltipContent>
                </Tooltip>
              ) : null}
            </div>
            <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
              <AreaChart data={series} margin={{ left: 4, right: 12, top: 8 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-total)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--color-total)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={64}
                  tickFormatter={(value: number) => (showAmounts ? formatCurrency(value) : MASKED_AMOUNT)}
                />
                <ChartTooltip
                  cursor={{ stroke: "var(--color-border)" }}
                  content={
                    <ChartTooltipContent
                      formatter={(value, name) => {
                        const isMulti = multiLineKeys !== null
                        const key = String(name)
                        const displayName = isMulti
                          ? (chartConfig[key]?.label ?? key)
                          : isStaffView
                            ? "Your sales"
                            : "Collected"
                        const swatch = isMulti ? (chartConfig[key]?.color as string) : "var(--color-chart-1)"
                        return (
                          <div className="flex w-full items-center gap-2">
                            <div className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: swatch }} />
                            <span className="flex-1 text-muted-foreground">{displayName}</span>
                            <span className="font-mono font-medium text-foreground tabular-nums">
                              {showAmounts ? formatCurrency(Number(value)) : MASKED_AMOUNT}
                            </span>
                          </div>
                        )
                      }}
                    />
                  }
                />
                {multiLineKeys ? (
                  multiLineKeys.map((key) => (
                    <Area
                      key={key}
                      type="linear"
                      dataKey={key}
                      name={key}
                      stroke={`var(--color-${key})`}
                      strokeWidth={2}
                      fillOpacity={0}
                      dot={{ ...LINE_DOT, fill: `var(--color-${key})` }}
                      activeDot={LINE_ACTIVE_DOT}
                    />
                  ))
                ) : (
                  <Area
                    type="linear"
                    dataKey="total"
                    stroke="var(--color-total)"
                    strokeWidth={2}
                    fill="url(#salesFill)"
                    dot={{ ...LINE_DOT, fill: "var(--color-total)" }}
                    activeDot={LINE_ACTIVE_DOT}
                  />
                )}
                {multiLineKeys ? <ChartLegend content={<ChartLegendContent />} /> : null}
              </AreaChart>
            </ChartContainer>
          </>
        )}
      </CardContent>
    </Card>
  )
}

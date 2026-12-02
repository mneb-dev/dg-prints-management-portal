import { useState } from "react"
import { PlusIcon } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"

import { PageHeader } from "@/components/page-header"
import { RefreshButton } from "@/components/refresh-button"
import { Button } from "@/components/ui/button"
import { ChannelMixCard } from "@/components/dashboard/channel-mix-card"
import { HotProductsCard } from "@/components/dashboard/hot-products-card"
import { PaymentSummaryCard } from "@/components/dashboard/payment-summary-card"
import { RecentOrdersCard } from "@/components/dashboard/recent-orders-card"
import { SalesChartCard } from "@/components/dashboard/sales-chart-card"
import { StatCard } from "@/components/dashboard/stat-card"
import { StatusPipelineCard } from "@/components/dashboard/status-pipeline-card"
import { TopCustomersCard } from "@/components/dashboard/top-customers-card"
import { useAuth } from "@/lib/auth"
import { CURING_STATUS_NAME, DASHBOARD_EXCLUDED_STATUSES } from "@/lib/order-status"
import { useActiveOrderStatuses, useOrderStatusLookup } from "@/lib/order-statuses"
import {
  ORDER_TERMINAL_STATUSES,
  useDashboardRefresh,
  useOrderActions,
  useOrderStats,
} from "@/lib/orders"
import { cn } from "@/lib/utils"

const STALE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

export function DashboardPage() {
  const { hasPermission } = useAuth()
  const { stats } = useOrderStats()
  const { setOrdersFilter } = useOrderActions()
  const { refresh, isRefreshing } = useDashboardRefresh()
  const navigate = useNavigate()
  const { statuses } = useActiveOrderStatuses()
  const { getLabel, getColors } = useOrderStatusLookup()

  // Every active, non-terminal, non-excluded status gets a tile, in admin-configured order —
  // including ones with a current count of 0, since the loop is driven by the master status
  // list, not by which keys stats.byStatus happens to have.
  const workflowStatuses = statuses.filter(
    (s) => !ORDER_TERMINAL_STATUSES.includes(s.name) && !DASHBOARD_EXCLUDED_STATUSES.includes(s.name)
  )

  // Late flag, same rule as the Order status pipeline: orders waiting 3+ days are late (never in
  // Curing, a planned wait); the chip turns to a warning once the stage's oldest order is 7+ days
  // old. Skipped when the server sends no aging data. "now" is fixed per mount (ages are whole days).
  const [now] = useState(() => Date.now())
  function getLateInfo(status: string, count: number) {
    const aging = stats?.agingByStatus?.[status]
    if (!aging || count === 0 || status === CURING_STATUS_NAME) return { late: 0, stale: false }
    const late = Math.min(count, aging.over3d ?? 0)
    const oldest = aging.oldestAt ? new Date(aging.oldestAt).getTime() : NaN
    const stale = late > 0 && !Number.isNaN(oldest) && now - oldest >= STALE_DAYS * DAY_MS
    return { late, stale }
  }

  function goToOrders(status: string) {
    setOrdersFilter({ status, page: 1 })
    navigate("/orders")
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Dashboard"
        description="Snapshot of orders, payments, and demand."
        actions={
          <>
            <RefreshButton onRefresh={refresh} isRefreshing={isRefreshing} />
            {hasPermission("manage_orders") ? (
              <Button render={<Link to="/orders/new" />} nativeButton={false}>
                <PlusIcon data-icon="inline-start" />
                <span className="hidden sm:inline">New Order</span>
              </Button>
            ) : undefined}
          </>
        }
      />

      {/* Clickable per-status tiles — each opens the Orders page filtered to that status. */}
      <div className="flex min-w-0 snap-x snap-mandatory scroll-px-2 gap-3 overflow-x-auto overflow-y-visible p-2 xl:snap-none xl:overflow-visible xl:p-0">
        {workflowStatuses.map((item) => {
          const count = stats?.byStatus[item.name] ?? 0
          const { late, stale } = getLateInfo(item.name, count)
          return (
            <div key={item.id} className="w-36 shrink-0 snap-start xl:w-0 xl:min-w-0 xl:flex-1">
              <StatCard
                label={getLabel(item.name)}
                value={count}
                dotClassName={getColors(item.name).solid}
                dotRingClassName={getColors(item.name).ring}
                onClick={() => goToOrders(item.name)}
                badge={
                  late > 0 ? (
                    <span
                      title={
                        `${late.toLocaleString()} waiting 3+ days` + (stale ? " · oldest over a week" : "")
                      }
                      className={cn(
                        "flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-xs leading-tight whitespace-nowrap tabular-nums",
                        stale ? "bg-status-warning/10 font-medium text-status-warning" : "bg-muted text-muted-foreground"
                      )}
                    >
                      {stale ? <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-status-warning" /> : null}
                      {late.toLocaleString()} late
                    </span>
                  ) : null
                }
              />
            </div>
          )
        })}
      </div>

      <SalesChartCard />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <StatusPipelineCard />
        <PaymentSummaryCard />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <RecentOrdersCard />
        <TopCustomersCard />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <HotProductsCard className="xl:col-span-2" />
        <ChannelMixCard />
      </div>
    </div>
  )
}

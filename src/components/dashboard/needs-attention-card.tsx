import { useState } from "react"
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import { Link } from "react-router-dom"

import { OrderStatusBadge } from "@/components/orders/order-status-badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { CURING_STATUS_NAME, DASHBOARD_EXCLUDED_STATUSES } from "@/lib/order-status"
import { ORDER_TERMINAL_STATUSES, useNeedsAttention, useOrderStats } from "@/lib/orders"
import { cn, formatDate } from "@/lib/utils"

// Same rule as the status tiles' late chips: 3+ days in a stage is late (the server only sends
// those), and 7+ days turns the wait into a warning.
const STALE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000
const SKELETON_ROWS = 5

// Statuses whose orders are never late: closed ones and Curing (a planned wait).
const NOT_LATE_STATUSES = [...ORDER_TERMINAL_STATUSES, ...DASHBOARD_EXCLUDED_STATUSES, CURING_STATUS_NAME]

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`
}

/** The active orders that have waited longest (3+ days) in their current stage — the to-do list
 * behind the status tiles' "N late" chips. A row opens the order in the Orders page slide-over. */
export function NeedsAttentionCard() {
  const { orders, isLoading, isError } = useNeedsAttention()
  const { stats } = useOrderStats()
  // Captured once per mount: waits are shown in whole days, so a fixed "now" keeps render pure.
  const [now] = useState(() => Date.now())

  // Totals across every stage (the list itself is capped), from the same aging data as the tiles.
  let lateTotal = 0
  let staleTotal = 0
  for (const [status, aging] of Object.entries(stats?.agingByStatus ?? {})) {
    if (NOT_LATE_STATUSES.includes(status)) continue
    lateTotal += aging.over3d
    staleTotal += aging.over7d
  }

  const description = !stats?.agingByStatus
    ? "Orders waiting longest in their stage"
    : lateTotal === 0
      ? "Nothing waiting 3+ days"
      : `${plural(lateTotal, "order", "orders")} waiting 3+ days` +
        (staleTotal > 0 ? ` · ${staleTotal.toLocaleString()} over a week` : "")

  return (
    <Card className="xl:col-span-2">
      <CardHeader>
        <CardTitle>Needs attention</CardTitle>
        <CardDescription className={cn(staleTotal > 0 && "font-medium text-status-warning")}>
          {description}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex flex-col">
            {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 border-b py-3 last:border-b-0">
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-20 rounded-4xl" />
                <Skeleton className="h-4 w-10" />
              </div>
            ))}
          </div>
        ) : isError ? (
          <Empty className="border">
            <EmptyMedia variant="icon">
              <TriangleAlertIcon />
            </EmptyMedia>
            <EmptyTitle>Couldn't load orders needing attention</EmptyTitle>
            <EmptyDescription>Try refreshing the page.</EmptyDescription>
          </Empty>
        ) : orders.length === 0 ? (
          <Empty className="border">
            <EmptyMedia variant="icon">
              <CircleCheckIcon />
            </EmptyMedia>
            <EmptyTitle>All caught up</EmptyTitle>
            <EmptyDescription>No order has waited 3+ days in its stage.</EmptyDescription>
          </Empty>
        ) : (
          // One shared grid with subgrid rows, so stage chips and waits line up down the list.
          <div className="-mx-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4">
            <div className="col-span-full grid grid-cols-subgrid border-b px-2 pb-2 text-xs font-medium text-muted-foreground">
              <span>Customer / order</span>
              <span>Stage</span>
              <span className="text-right">Waiting</span>
            </div>
            {orders.map((order) => {
              const days = Math.max(0, Math.floor((now - new Date(order.waitingSince).getTime()) / DAY_MS))
              const isStale = days >= STALE_DAYS
              return (
                <Link
                  key={order.id}
                  to={`/orders?order=${encodeURIComponent(order.id)}`}
                  aria-label={`Order ${order.orderNumber} for ${order.customerName}, waiting ${plural(days, "day", "days")}`}
                  className="col-span-full grid grid-cols-subgrid items-center rounded-md border-b px-2 py-2.5 text-sm transition-colors duration-200 ease-out outline-none last:border-b-0 hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span title={order.customerName} className="truncate leading-tight font-medium">
                      {order.customerName}
                    </span>
                    <span className="truncate text-xs leading-tight text-muted-foreground tabular-nums">
                      {order.orderNumber}
                    </span>
                  </div>
                  <div className="flex">
                    <OrderStatusBadge status={order.status} />
                  </div>
                  <span
                    title={`In this stage since ${formatDate(order.waitingSince)}`}
                    className={cn(
                      "flex items-center justify-end gap-1.5 leading-tight tabular-nums",
                      isStale ? "font-semibold text-status-warning" : "text-muted-foreground"
                    )}
                  >
                    {isStale ? <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-status-warning" /> : null}
                    {days}d
                  </span>
                </Link>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

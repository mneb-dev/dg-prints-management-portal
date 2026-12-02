import { useState } from "react"
import { ArrowRightIcon, WalletIcon } from "lucide-react"
import { useNavigate } from "react-router-dom"

import {
  PAYMENT_STATUS_LABELS,
  PaymentStatusBadge,
  PaymentStatusDot,
} from "@/components/orders/payment-status-badge"
import { IconBadge } from "@/components/icon-badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn, formatCurrency, formatDate } from "@/lib/utils"
import { useOrderActions, useOrderStats } from "@/lib/orders"
import type { PaymentStatus } from "@/lib/orders"

type FollowUpStatus = "unpaid" | "partially_paid"
const FOLLOW_UP_STATUSES = ["unpaid", "partially_paid"] as const satisfies readonly FollowUpStatus[]

const STATUS_WORDS: Record<FollowUpStatus, string> = {
  unpaid: "unpaid",
  partially_paid: "partially paid",
}

// Same hues as each status's dot in PaymentStatusBadge.
const SPLIT_BAR_CLASSES: Record<FollowUpStatus, string> = {
  unpaid: "bg-order-status-gold",
  partially_paid: "bg-order-status-violet",
}

const DAY_MS = 24 * 60 * 60 * 1000

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`
}

export function PaymentSummaryCard() {
  const { stats, isLoading } = useOrderStats()
  const { setOrdersFilter } = useOrderActions()
  const navigate = useNavigate()

  const outstandingBalance = stats?.outstandingBalance ?? 0
  const needsFollowUp = outstandingBalance > 0

  // Amount owed per row, from data the dashboard already loads. outstandingBalance is the unpaid +
  // partially paid balances over the same (unfiltered) orders partialPayments sums, so the unpaid
  // share is the difference. An older server without partialPayments shows counts only.
  const partialPayments = stats?.partialPayments
  const owedByStatus: Record<FollowUpStatus, number> | null = partialPayments
    ? {
        unpaid: Math.max(outstandingBalance - partialPayments.balance, 0),
        partially_paid: partialPayments.balance,
      }
    : null
  const partialOver7d = partialPayments?.over7d ?? 0
  const owingOrders = FOLLOW_UP_STATUSES.reduce((sum, status) => sum + (stats?.byPaymentStatus[status] ?? 0), 0)
  // Ages are whole days, so a "now" captured once per mount is precise enough and keeps render pure.
  const [now] = useState(() => Date.now())
  const oldestPartialDays =
    partialPayments && partialPayments.count > 0 && partialPayments.oldestAt
      ? Math.max(0, Math.floor((now - new Date(partialPayments.oldestAt).getTime()) / DAY_MS))
      : null

  // Rounded shares that always add up to 100.
  function sharePercent(status: FollowUpStatus): number {
    if (!owedByStatus || outstandingBalance <= 0) return 0
    const unpaidPct = Math.round((owedByStatus.unpaid / outstandingBalance) * 100)
    return status === "unpaid" ? unpaidPct : 100 - unpaidPct
  }

  function viewOrders(paymentStatus: PaymentStatus) {
    setOrdersFilter({ paymentStatus, page: 1 })
    navigate("/orders")
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <IconBadge
            icon={WalletIcon}
            size="sm"
            className={cn(
              needsFollowUp && "bg-brand-gradient text-primary-foreground shadow-[var(--shadow-button)]"
            )}
          />
          <CardTitle>Payments needing follow-up</CardTitle>
        </div>
      </CardHeader>
      {/* flex-1: when the card is stretched to its row neighbour's height, the balance box takes the
          extra room instead of leaving a blank gap under the rows. */}
      <CardContent className="flex flex-1 flex-col gap-3">
        {isLoading ? (
          <>
            <Skeleton className="min-h-22 w-full flex-1 rounded-lg" />
            <Skeleton className="h-15 w-full rounded-lg" />
            <Skeleton className="h-15 w-full rounded-lg" />
          </>
        ) : (
          <>
            <div
              className={cn(
                "flex flex-1 flex-col justify-between gap-4 rounded-lg border-l-4 p-4 transition-colors",
                needsFollowUp ? "border-primary bg-accent" : "border-transparent bg-muted"
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-muted-foreground">Outstanding balance</span>
                  <span
                    className={cn(
                      "text-3xl font-bold tabular-nums",
                      needsFollowUp ? "text-primary" : "text-foreground"
                    )}
                  >
                    {formatCurrency(outstandingBalance)}
                  </span>
                  <span className="text-xs leading-tight text-muted-foreground">
                    {needsFollowUp
                      ? `Across ${plural(owingOrders, "order", "orders")}`
                      : "Every order is paid in full"}
                  </span>
                </div>
                {needsFollowUp && (
                  <span className="relative mt-1.5 flex size-2.5 shrink-0" aria-hidden>
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
                  </span>
                )}
              </div>

              {needsFollowUp && owedByStatus ? (
                <div className="flex flex-col gap-2">
                  {/* Share of the balance still owed on unpaid vs partially paid orders. */}
                  <div
                    role="img"
                    aria-label={FOLLOW_UP_STATUSES.map(
                      (status) => `${PAYMENT_STATUS_LABELS[status]} ${sharePercent(status)}%`
                    ).join(", ")}
                    className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-background/60"
                  >
                    {FOLLOW_UP_STATUSES.map((status) =>
                      owedByStatus[status] > 0 ? (
                        <span
                          key={status}
                          className={cn("h-full first:rounded-l-full last:rounded-r-full", SPLIT_BAR_CLASSES[status])}
                          style={{ width: `${(owedByStatus[status] / outstandingBalance) * 100}%` }}
                        />
                      ) : null
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    {FOLLOW_UP_STATUSES.map((status) => (
                      <span key={status} className="flex items-center gap-1.5">
                        <PaymentStatusDot status={status} />
                        <span className="leading-tight text-muted-foreground">{PAYMENT_STATUS_LABELS[status]}</span>
                        <span className="leading-tight font-medium tabular-nums">{sharePercent(status)}%</span>
                      </span>
                    ))}
                  </div>
                  {oldestPartialDays !== null ? (
                    <span className="text-xs leading-tight text-muted-foreground">
                      Oldest partial payment: {plural(oldestPartialDays, "day", "days")}
                      {partialPayments?.oldestAt ? ` · since ${formatDate(partialPayments.oldestAt)}` : ""}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              {FOLLOW_UP_STATUSES.map((status) => {
                const count = stats?.byPaymentStatus[status] ?? 0
                const isClear = count === 0
                const owed = owedByStatus?.[status]
                const over7d = status === "partially_paid" && !isClear ? partialOver7d : 0
                const ordersWord = count === 1 ? "order" : "orders"
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => viewOrders(status)}
                    disabled={isClear}
                    aria-label={
                      `${count} ${STATUS_WORDS[status]} ${ordersWord}` +
                      (owed !== undefined && !isClear ? `, ${formatCurrency(owed)} owed` : "") +
                      (over7d > 0 ? `, ${over7d} over 7 days` : "") +
                      " — view orders"
                    }
                    className={cn(
                      // Clickable-row recipe: neutral chrome, brand-tinted border + wash on hover,
                      // press scale, focus ring.
                      "group/tile flex cursor-pointer flex-col gap-1.5 rounded-lg border bg-card px-3 py-2.5 text-left outline-none",
                      "transition-[scale,border-color,background-color] duration-200 ease-out",
                      "hover:border-primary/40 hover:bg-accent/60 active:scale-[0.98] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                      "motion-reduce:active:scale-100",
                      "disabled:cursor-default disabled:bg-muted/40 disabled:hover:border-border"
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <PaymentStatusBadge status={status} />
                      <span className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            "text-lg leading-tight font-semibold tabular-nums",
                            isClear && "text-muted-foreground"
                          )}
                        >
                          {count.toLocaleString()}
                        </span>
                        {!isClear && (
                          <ArrowRightIcon
                            aria-hidden
                            className="size-4 shrink-0 text-muted-foreground transition-[translate,color] duration-200 group-hover/tile:translate-x-0.5 group-hover/tile:text-primary motion-reduce:group-hover/tile:translate-x-0"
                          />
                        )}
                      </span>
                    </span>
                    {isClear ? (
                      <span className="text-xs leading-tight text-muted-foreground">All clear</span>
                    ) : owed !== undefined ? (
                      <span className="text-xs leading-tight text-muted-foreground tabular-nums">
                        {formatCurrency(owed)} owed
                        {over7d > 0 ? (
                          <span className="font-medium text-status-warning">
                            {" · "}
                            {over7d.toLocaleString()} over 7 days
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

import { PieChartIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react"
import { Cell, Pie, PieChart } from "recharts"

import { OrderFormSectionHeader } from "@/components/orders/order-form-section-header"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import type { MonthlyIncentiveOwnShare } from "@/lib/commission"
import { cn, formatCurrency } from "@/lib/utils"

const chartConfig = {
  you: { label: "You", color: "var(--color-chart-1)" },
  team: { label: "Rest of the team", color: "var(--color-chart-2)" },
} satisfies ChartConfig

export function IncentiveOwnShareChart({
  periodLabel,
  ownShare,
  pool,
  isLoading,
  isError,
  comparisonPercent,
  description = "Your share of the team's incentive pool",
  shareCaption = (percent) => `${percent.toFixed(1)}% of the team's sales this period`,
  emptyTitle = "No incentive earned",
  noPoolText = "The team didn't unlock a tier this period.",
  noShareText = "No eligible sales logged this period.",
}: {
  noShareText?: string
  description?: string
  shareCaption?: (percentageShare: number) => string
  emptyTitle?: string
  noPoolText?: string
  periodLabel: string
  ownShare: MonthlyIncentiveOwnShare | null
  pool: number
  isLoading: boolean
  isError: boolean
  /** When provided, shows a "+X% vs last month" pill next to the earned amount. Omit on the
   * previous-month card itself, which has nothing further back to compare against here. */
  comparisonPercent?: number | null
}) {
  const hasShare = !!ownShare && pool > 0 && ownShare.commissionShare > 0
  const restOfTeam = hasShare ? Math.max(pool - ownShare!.commissionShare, 0) : 0
  const data = hasShare
    ? [
        { name: "you", value: ownShare!.commissionShare, fill: "var(--color-chart-1)" },
        { name: "team", value: restOfTeam, fill: "var(--color-chart-2)" },
      ]
    : []

  return (
    <Card>
      <CardHeader>
        <OrderFormSectionHeader icon={PieChartIcon} title={periodLabel} description={description} />
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="mx-auto h-52 w-52 rounded-full" />
        ) : isError ? (
          <Empty className="border">
            <EmptyMedia variant="icon">
              <PieChartIcon />
            </EmptyMedia>
            <EmptyTitle>Couldn't load this period</EmptyTitle>
            <EmptyDescription>Try refreshing the page.</EmptyDescription>
          </Empty>
        ) : !hasShare ? (
          <Empty className="border">
            <EmptyMedia variant="icon">
              <PieChartIcon />
            </EmptyMedia>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
            <EmptyDescription>
              {pool <= 0 ? noPoolText : noShareText}
            </EmptyDescription>
          </Empty>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <ChartContainer config={chartConfig} className="mx-auto aspect-square max-h-52 w-full">
              <PieChart>
                <ChartTooltip
                  content={<ChartTooltipContent hideLabel formatter={(value) => formatCurrency(Number(value))} />}
                />
                <Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} strokeWidth={3}>
                  {data.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>

            <div className="flex flex-col items-center gap-1">
              <div className="flex items-center gap-2">
                <span className="text-2xl font-semibold tabular-nums">{formatCurrency(ownShare!.commissionShare)}</span>
                {comparisonPercent != null ? (
                  // Neutral pill; only the arrow and number carry the up/down color.
                  <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">
                    <span
                      className={cn(
                        "flex items-center gap-1 font-semibold tabular-nums",
                        comparisonPercent >= 0 ? "text-order-status-teal" : "text-destructive"
                      )}
                    >
                      {comparisonPercent >= 0 ? (
                        <TrendingUpIcon aria-hidden className="size-3.5" />
                      ) : (
                        <TrendingDownIcon aria-hidden className="size-3.5" />
                      )}
                      {comparisonPercent >= 0 ? "+" : "−"}
                      {Math.abs(Math.round(comparisonPercent))}%
                    </span>
                    vs last month
                  </span>
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">
                {shareCaption(ownShare!.percentageShare)}
              </span>
            </div>

            <div className="flex w-full flex-col gap-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-2 translate-y-px rounded-full" style={{ backgroundColor: "var(--color-chart-1)" }} />
                  You
                </span>
                <span className="font-medium tabular-nums">{formatCurrency(ownShare!.commissionShare)}</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-2 translate-y-px rounded-full" style={{ backgroundColor: "var(--color-chart-2)" }} />
                  Rest of the team
                </span>
                <span className="tabular-nums">{formatCurrency(restOfTeam)}</span>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

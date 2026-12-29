import { useEffect, useState, type CSSProperties } from "react"
import { CheckIcon, GiftIcon, LockIcon, TrophyIcon } from "lucide-react"

import { Money } from "@/components/money"
import { OrderFormSectionHeader } from "@/components/orders/order-form-section-header"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import type { MonthlyIncentiveTier } from "@/lib/commission"
import { getDailyBonusProgress, markTierCelebrated } from "@/lib/daily-bonus-progress"
import { useSalesVisibility } from "@/lib/sales-visibility"
import { cn, formatCurrency } from "@/lib/utils"

const CELEBRATION_MS = 4000
/** From here the bar shines and the prize pulses. */
const ALMOST_THERE_PERCENT = 80

function encouragement(sales: number, percent: number): string {
  if (sales <= 0) return "Let's get the first sale"
  if (percent >= ALMOST_THERE_PERCENT) return "Almost there!"
  if (percent >= 50) return "Past halfway"
  return "Good start"
}

/** Today's Daily Team Bonus as a goal to unlock: what's earned so far, the one next tier, and the later
 * tiers as padlocks with no amounts. Celebrates each unlock once per person per day. */
export function DailyBonusProgress({
  date,
  periodLabel,
  totalStaffSales,
  pool,
  tiers,
  isLoading,
  isError,
  isStaffView,
  isPreview,
}: {
  /** The Manila day shown ("yyyy-MM-dd"); empty until loaded. */
  date: string
  periodLabel: string
  totalStaffSales: number
  /** What each seller earns today so far. */
  pool: number
  tiers: MonthlyIncentiveTier[]
  isLoading: boolean
  isError: boolean
  /** Staff see how much is left, but not the team's total. */
  isStaffView: boolean
  /** Before the bonus officially starts: shows what today would have unlocked, though it earns nothing. */
  isPreview: boolean
}) {
  const { isVisible } = useSalesVisibility()
  const { unlockedCount, unlockedTier, nextTier, amountLeft, percent } = getDailyBonusProgress(totalStaffSales, tiers)
  // An empty date never celebrates.
  const celebrating = useUnlockCelebration(isPreview ? "" : date, unlockedTier)
  const amountEach = isPreview ? (unlockedTier?.amount ?? 0) : pool

  return (
    <Card className="relative overflow-hidden">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <OrderFormSectionHeader
            icon={TrophyIcon}
            title="Today's bonus"
            description={`${periodLabel} · resets at midnight`}
          />
          {isPreview ? <Badge variant="secondary">Preview</Badge> : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {isLoading ? (
          <>
            <Skeleton className="h-14 w-64 rounded-lg" />
            <Skeleton className="h-32 w-full rounded-lg" />
          </>
        ) : isError ? (
          <Empty className="border">
            <EmptyMedia variant="icon">
              <TrophyIcon />
            </EmptyMedia>
            <EmptyTitle>Couldn't load the Daily Team Bonus</EmptyTitle>
            <EmptyDescription>Try refreshing the page.</EmptyDescription>
          </Empty>
        ) : tiers.length === 0 ? (
          <Empty className="border">
            <EmptyMedia variant="icon">
              <GiftIcon />
            </EmptyMedia>
            <EmptyTitle>No Daily Team Bonus tiers yet</EmptyTitle>
            <EmptyDescription>Tiers are added in App settings.</EmptyDescription>
          </Empty>
        ) : (
          <>
            <dl className="flex flex-wrap items-start gap-x-8 gap-y-4">
              <div className="flex flex-col gap-1">
                <dt className="text-xs text-muted-foreground">
                  {isPreview ? "Each seller would earn today" : "Each seller earns today"}
                </dt>
                {amountEach > 0 ? (
                  <>
                    <dd
                      // Remounts on a new amount so the pop plays again.
                      key={amountEach}
                      className={cn(
                        "origin-left text-4xl leading-tight font-bold text-order-status-teal tabular-nums sm:text-5xl",
                        celebrating && "animate-[bonus-pop_600ms_ease-out] motion-reduce:animate-none"
                      )}
                    >
                      {formatCurrency(amountEach)}
                    </dd>
                    <dd className="text-sm text-muted-foreground">
                      {isPreview ? (
                        "Counts from January 1"
                      ) : celebrating ? (
                        <span className="font-semibold text-order-status-teal">Bonus unlocked!</span>
                      ) : (
                        "Make a sale today to earn it"
                      )}
                    </dd>
                  </>
                ) : (
                  <dd className="text-xl leading-tight font-semibold sm:text-2xl">No bonus unlocked yet</dd>
                )}
              </div>
              {!isStaffView ? (
                <div className="flex flex-col gap-1 sm:border-l sm:pl-8">
                  <dt className="text-xs text-muted-foreground">Team sales today</dt>
                  <dd className="text-xl leading-tight font-semibold tabular-nums sm:text-2xl">
                    <Money amount={totalStaffSales} hidden={!isVisible} />
                  </dd>
                </div>
              ) : null}
            </dl>

            {nextTier ? (
              <NextGoal
                // A new goal starts its bar from empty instead of sliding back from the last one.
                key={nextTier.threshold}
                amount={nextTier.amount}
                percent={percent}
                message={encouragement(totalStaffSales, percent)}
                distance={isVisible ? `${formatCurrency(amountLeft)} to go` : `${percent}% there`}
              />
            ) : (
              <div className="flex items-center gap-4 rounded-xl border border-order-status-gold/40 bg-order-status-gold/10 p-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-order-status-gold/20 text-order-status-gold">
                  <TrophyIcon aria-hidden className="size-6" />
                </span>
                <div className="min-w-0">
                  <p className="text-lg font-semibold">Top bonus reached</p>
                  <p className="text-sm text-muted-foreground">Every tier is unlocked. Great work, team!</p>
                </div>
              </div>
            )}

            <TierTrail total={tiers.length} unlockedCount={unlockedCount} celebrating={celebrating} />
          </>
        )}
      </CardContent>

      <p aria-live="polite" className="sr-only">
        {celebrating && unlockedTier ? `${formatCurrency(unlockedTier.amount)} bonus unlocked!` : ""}
      </p>
      {celebrating ? <Confetti /> : null}
    </Card>
  )
}

/** True for a few seconds after `tier` is reached for the first time today, or when the page is
 * first opened after that. */
function useUnlockCelebration(date: string, tier: MonthlyIncentiveTier | null): boolean {
  const { user } = useAuth()
  const userId = user?.id
  const threshold = tier?.threshold
  const [celebrated, setCelebrated] = useState<string | null>(null)

  useEffect(() => {
    if (!userId || !date || threshold === undefined) return
    if (markTierCelebrated(userId, date, threshold)) setCelebrated(`${date}|${threshold}`)
  }, [userId, date, threshold])

  useEffect(() => {
    if (!celebrated) return
    const timer = window.setTimeout(() => setCelebrated(null), CELEBRATION_MS)
    return () => window.clearTimeout(timer)
  }, [celebrated])

  return celebrated !== null && celebrated === `${date}|${threshold}`
}

function NextGoal({
  amount,
  percent,
  message,
  distance,
}: {
  amount: number
  percent: number
  message: string
  distance: string
}) {
  const almostThere = percent >= ALMOST_THERE_PERCENT
  return (
    <section
      aria-label="Next bonus"
      className={cn(
        "flex flex-col gap-4 rounded-xl border p-4 transition-colors duration-500",
        almostThere ? "border-order-status-gold/50 bg-order-status-gold/10" : "bg-accent/40"
      )}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-medium text-muted-foreground">{message}</p>
          <p className="text-2xl leading-tight font-bold tabular-nums sm:text-3xl">{distance}</p>
        </div>
        <div
          className={cn(
            "flex items-center gap-2 rounded-full bg-order-status-gold/20 px-4 py-2 ring-1 ring-order-status-gold/40",
            almostThere && "animate-[bonus-pulse_1.6s_ease-in-out_infinite] motion-reduce:animate-none"
          )}
        >
          <GiftIcon aria-hidden className="size-5 shrink-0 text-order-status-gold" />
          <span className="sr-only">Next bonus for each seller:</span>
          <span className="text-lg font-bold tabular-nums">{formatCurrency(amount)}</span>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Progress to the next bonus"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-4 overflow-hidden rounded-full bg-muted ring-1 ring-border"
      >
        <div
          className={cn(
            "relative h-full animate-[bonus-fill_900ms_ease-out] overflow-hidden rounded-full transition-[width,background-color] duration-700 ease-out motion-reduce:animate-none motion-reduce:transition-none",
            almostThere ? "bg-order-status-gold" : "bg-primary"
          )}
          style={{ width: `${percent}%` }}
        >
          {almostThere ? (
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 w-1/3 animate-[bonus-shine_1.8s_ease-in-out_infinite] bg-linear-to-r from-transparent via-white/60 to-transparent motion-reduce:hidden"
            />
          ) : null}
        </div>
      </div>
    </section>
  )
}

function TierTrail({
  total,
  unlockedCount,
  celebrating,
}: {
  total: number
  unlockedCount: number
  celebrating: boolean
}) {
  return (
    <ol aria-label="Bonus tiers" className="flex flex-wrap gap-2">
      {Array.from({ length: total }, (_, index) => {
        const isUnlocked = index < unlockedCount
        const isNext = index === unlockedCount
        return (
          <li
            key={index}
            className={cn(
              "flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors duration-500",
              isUnlocked
                ? "bg-order-status-teal text-white"
                : isNext
                  ? "bg-accent text-primary ring-2 ring-primary"
                  : "bg-muted text-muted-foreground",
              celebrating &&
                index === unlockedCount - 1 &&
                "animate-[bonus-pop_600ms_ease-out] motion-reduce:animate-none"
            )}
          >
            {isUnlocked ? (
              <CheckIcon aria-hidden className="size-4 stroke-3" />
            ) : isNext ? (
              <span aria-hidden>{index + 1}</span>
            ) : (
              <LockIcon aria-hidden className="size-4" />
            )}
            <span className="sr-only">
              Tier {index + 1}, {isUnlocked ? "unlocked" : isNext ? "next" : "locked"}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

const CONFETTI_COLORS = ["teal", "gold", "violet", "rose", "azure"].map((name) => `var(--order-status-${name})`)

// Fixed, evenly spread pieces: they burst up from the lower middle, then fall.
const CONFETTI_PIECES = Array.from({ length: 36 }, (_, index) => {
  const angle = (index / 36) * Math.PI * 2
  const distance = 90 + ((index * 53) % 130)
  return {
    "--confetti-x": `${Math.round(Math.cos(angle) * distance * 1.8)}px`,
    "--confetti-y": `${Math.round(Math.sin(angle) * distance - 40)}px`,
    "--confetti-turn": `${(index % 2 ? 1 : -1) * (180 + ((index * 47) % 360))}deg`,
    backgroundColor: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    animationDelay: `${(index % 6) * 30}ms`,
  } as CSSProperties
})

function Confetti() {
  return (
    <div aria-hidden data-confetti className="pointer-events-none absolute inset-0 motion-reduce:hidden">
      {CONFETTI_PIECES.map((style, index) => (
        <span
          key={index}
          style={style}
          className="absolute top-1/2 left-1/2 h-3 w-2 animate-[bonus-confetti_1.4s_ease-out_both] rounded-xs"
        />
      ))}
    </div>
  )
}

import type { MonthlyIncentiveTier } from "@/lib/commission-slice"

export type DailyBonusProgress = {
  unlockedCount: number
  /** Highest tier reached today; null before the first one. */
  unlockedTier: MonthlyIncentiveTier | null
  /** The one tier to aim for; null once all are unlocked (or none are set). */
  nextTier: MonthlyIncentiveTier | null
  /** Team sales still needed for `nextTier`. */
  amountLeft: number
  /** 0–99, measured from the last unlocked tier to the next one, so it restarts after each unlock. */
  percent: number
}

/** `tiers` must be sorted by threshold, as the server sends them. */
export function getDailyBonusProgress(sales: number, tiers: MonthlyIncentiveTier[]): DailyBonusProgress {
  const nextIndex = tiers.findIndex((tier) => sales < tier.threshold)
  const unlockedCount = nextIndex === -1 ? tiers.length : nextIndex
  const unlockedTier = tiers[unlockedCount - 1] ?? null
  const nextTier = tiers[unlockedCount] ?? null
  if (!nextTier) return { unlockedCount, unlockedTier, nextTier, amountLeft: 0, percent: 0 }

  const from = unlockedTier?.threshold ?? 0
  const percent = Math.floor(((sales - from) / (nextTier.threshold - from)) * 100)
  return {
    unlockedCount,
    unlockedTier,
    nextTier,
    amountLeft: nextTier.threshold - sales,
    percent: Math.min(Math.max(percent, 0), 99),
  }
}

const storageKey = (userId: string) => `dgprints_daily_bonus_celebrated:${userId}`

/** Records that this user has seen the tier at `threshold` unlocked on `date`. True only the first
 * time, so an unlock is celebrated once and never again after a reload or a refund. */
export function markTierCelebrated(userId: string, date: string, threshold: number): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(userId)) ?? "null") as {
      date?: string
      threshold?: number
    } | null
    if (saved?.date === date && (saved.threshold ?? 0) >= threshold) return false
    localStorage.setItem(storageKey(userId), JSON.stringify({ date, threshold }))
  } catch {
    // Storage blocked or malformed: celebrating again is harmless.
  }
  return true
}

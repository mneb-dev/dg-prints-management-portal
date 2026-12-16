import {
  useIncentiveMonthSplit,
  useMonthlyIncentiveHistory,
  useMonthlyIncentiveReleaseActions,
} from "@/lib/commission"
import {
  MONTHLY_INCENTIVE_END_DATE,
  useDailyBonusHistory,
  useDailyBonusMonthSplit,
  useDailyBonusReleaseActions,
} from "@/lib/daily-bonus"

/** What a release history table reads and says -- the monthly Sales-target bonus and the Daily
 * sales bonus share the same table. Hooks are module-level constants, so each table always calls
 * the same ones. */
export type IncentiveHistorySource = {
  useHistory: typeof useMonthlyIncentiveHistory
  useReleaseActions: typeof useMonthlyIncentiveReleaseActions
  useMonthSplit: typeof useIncentiveMonthSplit
  title: string
  description: string
  releasedToast: string
  undoneToast: string
  noPoolTooltip: string
  /** "Release March 2027's <noun>?" */
  releaseNoun: string
  /** Earliest/latest year the picker offers (the program's own lifetime). */
  firstYear?: number
  lastYear?: number
}

const MONTHLY_INCENTIVE_END_YEAR = Number(MONTHLY_INCENTIVE_END_DATE.slice(0, 4))

export const MONTHLY_INCENTIVE_HISTORY: IncentiveHistorySource = {
  useHistory: useMonthlyIncentiveHistory,
  useReleaseActions: useMonthlyIncentiveReleaseActions,
  useMonthSplit: useIncentiveMonthSplit,
  title: "Incentive releases",
  description: "Release each past month's pool to staff",
  releasedToast: "Monthly incentive released.",
  undoneToast: "Monthly incentive release undone.",
  noPoolTooltip: "No incentive to release — no tier was reached.",
  releaseNoun: "incentive",
  lastYear: MONTHLY_INCENTIVE_END_YEAR - 1,
}

export const DAILY_BONUS_HISTORY: IncentiveHistorySource = {
  useHistory: useDailyBonusHistory,
  useReleaseActions: useDailyBonusReleaseActions,
  useMonthSplit: useDailyBonusMonthSplit,
  title: "Daily bonus releases",
  description: "Release each past month's daily bonuses to staff",
  releasedToast: "Daily sales bonus released.",
  undoneToast: "Daily sales bonus release undone.",
  noPoolTooltip: "No bonus to release — no day reached a tier.",
  releaseNoun: "daily bonus",
}

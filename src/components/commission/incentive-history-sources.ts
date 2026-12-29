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
 * Team Bonus share the same table. Hooks are module-level constants, so each table always calls
 * the same ones. */
export type IncentiveHistorySource = {
  useHistory: typeof useMonthlyIncentiveHistory
  useReleaseActions: typeof useMonthlyIncentiveReleaseActions
  useMonthSplit: typeof useIncentiveMonthSplit
  title: string
  description: string
  undoneToast: string
  /** Wording for the Release button. Left out when months aren't released from this table: the daily
   * bonus is paid through payroll, so its rows show what payroll hasn't paid yet instead. */
  release?: {
    toast: string
    noPoolTooltip: string
    /** "Release March 2027's <noun>?" */
    noun: string
  }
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
  undoneToast: "Monthly incentive release undone.",
  release: {
    toast: "Monthly incentive released.",
    noPoolTooltip: "No incentive to release — no tier was reached.",
    noun: "incentive",
  },
  lastYear: MONTHLY_INCENTIVE_END_YEAR - 1,
}

export const DAILY_BONUS_HISTORY: IncentiveHistorySource = {
  useHistory: useDailyBonusHistory,
  useReleaseActions: useDailyBonusReleaseActions,
  useMonthSplit: useDailyBonusMonthSplit,
  title: "Daily Team Bonus by month",
  description: "Paid through payroll",
  undoneToast: "Daily Team Bonus release undone.",
}

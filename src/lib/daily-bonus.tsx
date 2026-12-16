import { useEffect } from "react"
import { endOfMonth, format, parseISO } from "date-fns"

import {
  fetchDailyBonusHistoryThunk,
  fetchDailyBonusMonthSplitThunk,
  fetchDailyBonusSummaryThunk,
  fetchPreviousDailyBonusSummaryThunk,
  releaseDailyBonusThunk,
  unreleaseDailyBonusThunk,
} from "@/lib/daily-bonus-slice"
import { useAppDispatch, useAppSelector } from "@/lib/hooks"

/** Shows the daily sales bonus on the Incentives and Settings pages. Local only for now (`npm run dev`):
 * deployed sites (dev and prod) show "Coming soon" on the tab and hide the Settings section. Payroll
 * and payslips still include the bonus. Set to true to show it everywhere. */
export const SHOW_DAILY_BONUS: boolean = import.meta.env.DEV

export { MONTHLY_INCENTIVE_END_DATE } from "@/lib/daily-bonus-slice"
export type {
  DailyBonusDay,
  DailyBonusOwnShare,
  DailyBonusStaffShare,
  DailyBonusSummary,
} from "@/lib/daily-bonus-slice"

/** The month's daily sales bonus (days, today's tier progress, per-staff split) for an explicit
 * calendar-month window. The server hides `perStaff` for staff-role callers. */
export function useDailyBonusSummary(dateFrom: string, dateTo: string) {
  const data = useAppSelector((state) => state.dailyBonus.summary)
  const status = useAppSelector((state) => state.dailyBonus.summaryStatus)
  const error = useAppSelector((state) => state.dailyBonus.summaryError)
  const dispatch = useAppDispatch()

  useEffect(() => {
    if (!dateFrom || !dateTo) return
    dispatch(fetchDailyBonusSummaryThunk({ dateFrom, dateTo }))
  }, [dispatch, dateFrom, dateTo])

  return {
    data,
    isLoading: status === "idle" || status === "loading",
    isError: status === "failed",
    error,
  }
}

/** Same as useDailyBonusSummary, in its own state slot (staff month-over-month comparison). */
export function usePreviousDailyBonusSummary(dateFrom: string, dateTo: string) {
  const data = useAppSelector((state) => state.dailyBonus.previous)
  const status = useAppSelector((state) => state.dailyBonus.previousStatus)
  const error = useAppSelector((state) => state.dailyBonus.previousError)
  const dispatch = useAppDispatch()

  useEffect(() => {
    if (!dateFrom || !dateTo) return
    dispatch(fetchPreviousDailyBonusSummaryThunk({ dateFrom, dateTo }))
  }, [dispatch, dateFrom, dateTo])

  return {
    data,
    isLoading: status === "idle" || status === "loading",
    isError: status === "failed",
    error,
  }
}

/** Admin/superadmin-only: release/undo a finished month's summed daily pools. */
export function useDailyBonusReleaseActions() {
  const dispatch = useAppDispatch()
  return {
    release: (dateFrom: string, dateTo: string) => dispatch(releaseDailyBonusThunk({ dateFrom, dateTo })).unwrap(),
    unrelease: (dateFrom: string, dateTo: string) =>
      dispatch(unreleaseDailyBonusThunk({ dateFrom, dateTo })).unwrap(),
  }
}

/** Admin/superadmin-only: one row per month of `year` since the daily bonus started. */
export function useDailyBonusHistory(year: number) {
  const rows = useAppSelector((state) => state.dailyBonus.history)
  const status = useAppSelector((state) => state.dailyBonus.historyStatus)
  const error = useAppSelector((state) => state.dailyBonus.historyError)
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(fetchDailyBonusHistoryThunk({ year }))
  }, [dispatch, year])

  return {
    rows,
    isLoading: status === "idle" || status === "loading",
    isError: status === "failed",
    error,
    refetch: () => {
      dispatch(fetchDailyBonusHistoryThunk({ year }))
    },
  }
}

/** Admin/superadmin-only: one month's per-staff split, cached per month (see useIncentiveMonthSplit). */
export function useDailyBonusMonthSplit(periodMonth: string | null) {
  const entry = useAppSelector((state) => (periodMonth ? state.dailyBonus.splits[periodMonth] : undefined))
  const dispatch = useAppDispatch()
  const isMissing = entry === undefined

  const fetchSplit = () => {
    if (!periodMonth) return
    const monthStart = parseISO(periodMonth)
    dispatch(
      fetchDailyBonusMonthSplitThunk({
        periodMonth,
        dateFrom: format(monthStart, "yyyy-MM-dd"),
        dateTo: format(endOfMonth(monthStart), "yyyy-MM-dd"),
      })
    )
  }

  useEffect(() => {
    if (isMissing) fetchSplit()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only when the month/cache entry changes
  }, [periodMonth, isMissing])

  return {
    rows: entry?.rows ?? [],
    isLoading: !entry || entry.status === "loading",
    isError: entry?.status === "failed",
    refetch: fetchSplit,
  }
}

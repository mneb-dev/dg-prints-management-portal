import { useEffect, useRef, useState } from "react"
import { endOfMonth, format, parseISO } from "date-fns"

import { useAuth } from "@/lib/auth"
import {
  fetchDailyBonusCalendarThunk,
  fetchDailyBonusHistoryThunk,
  fetchDailyBonusMonthSplitThunk,
  fetchDailyBonusSummaryThunk,
  fetchPreviousDailyBonusSummaryThunk,
  releaseDailyBonusThunk,
  unreleaseDailyBonusThunk,
} from "@/lib/daily-bonus-slice"
import { useAppDispatch, useAppSelector } from "@/lib/hooks"

/** Whether staff see the daily sales bonus. While `false` they get "Coming soon" on the Incentives page and no
 * Settings section. Payslips are not affected. */
const SHOW_DAILY_BONUS_TO_STAFF: boolean = false

/** Whether the signed-in user sees the daily sales bonus on the Incentives and Settings pages. Admins always do. */
export function useShowDailyBonus(): boolean {
  const { role } = useAuth()
  return role === "admin" || role === "superadmin" || (role === "staff" && SHOW_DAILY_BONUS_TO_STAFF)
}

export { MONTHLY_INCENTIVE_END_DATE } from "@/lib/daily-bonus-slice"
export type {
  DailyBonusDay,
  DailyBonusOwnShare,
  DailyBonusStaffShare,
  DailyBonusSummary,
} from "@/lib/daily-bonus-slice"

const REFRESH_MS = 60_000

/** The current time, moved forward every minute while `enabled` and the browser tab is visible, and
 * at once when either comes back after a minute or more. Drives the live daily bonus. */
export function useLiveNow(enabled: boolean): Date {
  const [now, setNow] = useState(() => new Date())
  const lastTick = useRef(now.getTime())

  useEffect(() => {
    if (!enabled) return
    const tick = () => {
      if (document.visibilityState !== "visible") return
      lastTick.current = Date.now()
      setNow(new Date())
    }
    const tickIfDue = () => {
      if (Date.now() - lastTick.current >= REFRESH_MS) tick()
    }
    tickIfDue()
    const timer = window.setInterval(tick, REFRESH_MS)
    document.addEventListener("visibilitychange", tickIfDue)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", tickIfDue)
    }
  }, [enabled])

  return now
}

/** The month's daily sales bonus (days, today's tier progress, per-staff split) for an explicit
 * calendar-month window. The server hides `perStaff` for staff-role callers. A new `refreshKey`
 * loads it again; the last figures stay in `data` meanwhile, and if that load fails. */
export function useDailyBonusSummary(dateFrom: string, dateTo: string, refreshKey = 0) {
  const data = useAppSelector((state) => state.dailyBonus.summary)
  const status = useAppSelector((state) => state.dailyBonus.summaryStatus)
  const error = useAppSelector((state) => state.dailyBonus.summaryError)
  const dispatch = useAppDispatch()

  useEffect(() => {
    if (!dateFrom || !dateTo) return
    dispatch(fetchDailyBonusSummaryThunk({ dateFrom, dateTo }))
  }, [dispatch, dateFrom, dateTo, refreshKey])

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

/** Admin/superadmin-only: any one month, for the calendar's month filter. `month` is its first day
 * ("yyyy-MM-dd"); null skips the request. */
export function useDailyBonusCalendarMonth(month: string | null) {
  const data = useAppSelector((state) => state.dailyBonus.calendar)
  const loadedMonth = useAppSelector((state) => state.dailyBonus.calendarMonth)
  const status = useAppSelector((state) => state.dailyBonus.calendarStatus)
  const dispatch = useAppDispatch()

  useEffect(() => {
    if (!month) return
    dispatch(
      fetchDailyBonusCalendarThunk({ dateFrom: month, dateTo: format(endOfMonth(parseISO(month)), "yyyy-MM-dd") })
    )
  }, [dispatch, month])

  // Until the effect above runs, the slot still holds the month picked before.
  const isCurrent = loadedMonth === month
  return {
    data: isCurrent ? data : null,
    isLoading: !isCurrent || status === "idle" || status === "loading",
    isError: isCurrent && status === "failed",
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

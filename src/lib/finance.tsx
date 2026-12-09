import { useEffect } from "react"

import { useAppDispatch, useAppSelector } from "@/lib/hooks"
import { fetchFinanceSummaryThunk } from "@/lib/finance-slice"

export type { FinanceSeriesPoint, FinanceSummary } from "@/lib/finance-slice"

/** Finance report summary (revenue/expenses/profit + breakdowns) for an explicit
 * [dateFrom, dateTo] window (both inclusive, "yyyy-MM-dd"). Refetches whenever the range
 * changes. Pass "" for both to skip fetching (e.g. an incomplete custom range). `soldBy` = optional
 * "Sold by" user ids (empty = everyone); only order-based figures follow it. `excludeSundays` leaves
 * Sunday data out (and Sundays out of the series). */
export function useFinanceSummary(
  dateFrom: string,
  dateTo: string,
  soldBy: string[] = [],
  excludeSundays = false
) {
  const summary = useAppSelector((state) => state.finance.summary)
  const status = useAppSelector((state) => state.finance.status)
  const error = useAppSelector((state) => state.finance.error)
  const dispatch = useAppDispatch()

  // Keyed by the joined ids so a fresh array with the same people doesn't refetch.
  const soldByKey = soldBy.join(",")

  useEffect(() => {
    if (!dateFrom || !dateTo) return
    dispatch(
      fetchFinanceSummaryThunk({
        dateFrom,
        dateTo,
        soldBy: soldByKey ? soldByKey.split(",") : [],
        excludeSundays,
      })
    )
  }, [dispatch, dateFrom, dateTo, soldByKey, excludeSundays])

  return {
    summary,
    isLoading: status === "idle" || status === "loading",
    isError: status === "failed",
    error,
  }
}

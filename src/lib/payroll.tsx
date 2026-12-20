import { useCallback, useEffect, useState } from "react"
import { addDays, eachDayOfInterval, format, getDay, isSameDay, parseISO } from "date-fns"

import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import { useAppDispatch, useAppSelector } from "@/lib/hooks"
import {
  approvePayrollThunk,
  deletePayrollThunk,
  fetchMyPayslipsThunk,
  fetchPayrollsThunk,
  fetchPayrollThunk,
  reopenPayrollThunk,
  savePayrollThunk,
  setMyPayslipsParams,
  setPayrollsParams,
} from "@/lib/payroll-slice"
import type {
  MyPayslip,
  PayrollEarnings,
  PayrollInput,
  PayrollPageParams,
  PayrollStaff,
} from "@/lib/payroll-slice"
import { useWithoutPendingDeletes } from "@/lib/undo-delete"

export type {
  MyPayslip,
  MyPayslipSummary,
  Payroll,
  PayrollDay,
  PayrollDayStatus,
  PayrollEarnings,
  PayrollInput,
  PayrollItem,
  PayrollListItem,
  PayrollPeriod,
  PayrollStatus,
  Payslip,
} from "@/lib/payroll-slice"

/** Shows the Payroll page.
 * Set to `true` to show it, or `import.meta.env.DEV` to show it only locally (deployed sites
 * then show "Coming soon" to everyone, admins included). */
export const SHOW_PAYROLL: boolean = true

/** Admin/superadmin: the paginated payroll list. */
export function usePayrolls() {
  const { items, total, lastPeriodEnd, params, status, error } = useAppSelector((state) => state.payroll.list)
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(fetchPayrollsThunk({ page: params.page, pageSize: params.pageSize }))
  }, [dispatch, params.page, params.pageSize])

  const visiblePayrolls = useWithoutPendingDeletes(items, "payroll")

  return {
    payrolls: visiblePayrolls,
    total,
    /** Last day any payroll covers; null before the first one. */
    lastPeriodEnd,
    params,
    setParams: (patch: Partial<PayrollPageParams>) => dispatch(setPayrollsParams(patch)),
    refetch: () => dispatch(fetchPayrollsThunk(params)),
    isLoading: status === "idle" || (status === "loading" && items.length === 0),
    isFetching: status === "loading" && items.length > 0,
    isError: status === "failed",
    error,
  }
}

/** The signed-in user's own approved payslips. */
export function useMyPayslips() {
  const { items, total, params, status, error } = useAppSelector((state) => state.payroll.mine)
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(fetchMyPayslipsThunk({ page: params.page, pageSize: params.pageSize }))
  }, [dispatch, params.page, params.pageSize])

  return {
    payslips: items,
    total,
    params,
    setParams: (patch: Partial<PayrollPageParams>) => dispatch(setMyPayslipsParams(patch)),
    isLoading: status === "idle" || (status === "loading" && items.length === 0),
    isFetching: status === "loading" && items.length > 0,
    isError: status === "failed",
    error,
  }
}

/** Staff: one of their own payslips with its amounts, after checking their password. Kept out of the
 * store on purpose: the caller holds it only while the payslip is open. A wrong password is a 403
 * (not 401, which would sign them out). */
export async function openMyPayslip(id: string, password: string): Promise<MyPayslip> {
  try {
    const { data } = await apiClient.post<MyPayslip>(`/payroll/mine/${id}/open`, { password })
    return data
  } catch (err) {
    throw new Error(getErrorMessage(err))
  }
}

/** Admin/superadmin: one payroll with every payslip, refetched each time it's opened. */
export function usePayroll(id: string | null) {
  const detail = useAppSelector((state) => state.payroll.detail)
  const dispatch = useAppDispatch()

  const refetch = useCallback(() => {
    if (id) dispatch(fetchPayrollThunk(id))
  }, [dispatch, id])

  useEffect(refetch, [refetch])

  const isCurrent = id !== null && detail.id === id
  return {
    payroll: isCurrent ? detail.data : null,
    error: isCurrent ? detail.error : null,
    refetch,
  }
}

export function usePayrollActions() {
  const dispatch = useAppDispatch()
  return {
    savePayroll: (input: PayrollInput, id?: string) => dispatch(savePayrollThunk({ id, input })).unwrap(),
    approvePayroll: (id: string, expectedTotal: number) =>
      dispatch(approvePayrollThunk({ id, expectedTotal })).unwrap(),
    reopenPayroll: (id: string) => dispatch(reopenPayrollThunk(id)).unwrap(),
    deletePayroll: (id: string) => dispatch(deletePayrollThunk(id)).unwrap(),
  }
}

/** Who can be put on a payroll, for the run form. Local state, fresh every time the form opens. */
export function usePayrollStaff() {
  const [staff, setStaff] = useState<PayrollStaff[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    apiClient
      .get<{ rows: PayrollStaff[] }>("/payroll/staff")
      .then(({ data }) => {
        if (!cancelled) setStaff(data.rows)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(getErrorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  return { staff: staff ?? [], isLoading: staff === null && error === null, error }
}

type EarningsResult = { key: string; rows: PayrollEarnings[]; error: string | null }

/** Commission and daily bonus each person is owed for a period, for the run form's live totals.
 * `payrollId` = the draft being edited. Local state: nothing else reads it and it must be fresh every time the form opens. */
export function usePayrollEarnings(dateFrom: string, dateTo: string, payrollId?: string) {
  const [result, setResult] = useState<EarningsResult | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = `${dateFrom}|${dateTo}|${attempt}`

  useEffect(() => {
    if (!dateFrom || !dateTo) return
    let cancelled = false
    apiClient
      .get<{ rows: PayrollEarnings[] }>("/payroll/earnings", { params: { dateFrom, dateTo, payrollId } })
      .then(({ data }) => {
        if (!cancelled) setResult({ key, rows: data.rows, error: null })
      })
      .catch((err: unknown) => {
        if (!cancelled) setResult({ key, rows: [], error: getErrorMessage(err) })
      })
    return () => {
      cancelled = true
    }
  }, [dateFrom, dateTo, payrollId, key])

  const current = result?.key === key ? result : null
  return {
    rows: current?.rows ?? [],
    isLoading: current === null,
    error: current?.error ?? null,
    retry: () => setAttempt((n) => n + 1),
  }
}

/** "Sep 7 – 12, 2026", "Sep 28 – Oct 3, 2026", "Sep 7, 2026". */
export function formatPeriod(start: string, end: string): string {
  const from = parseISO(start)
  const to = parseISO(end)
  if (isSameDay(from, to)) return format(from, "MMM d, yyyy")
  if (from.getFullYear() !== to.getFullYear()) return `${format(from, "MMM d, yyyy")} – ${format(to, "MMM d, yyyy")}`
  if (from.getMonth() !== to.getMonth()) return `${format(from, "MMM d")} – ${format(to, "MMM d, yyyy")}`
  return `${format(from, "MMM d")} – ${format(to, "d, yyyy")}`
}

/** Collapses days into ranges: "Sep 7–9, Sep 11". A gap starts a new range. */
export function formatDays(isoDates: string[]): string {
  const ranges: { start: Date; end: Date }[] = []
  for (const date of [...isoDates].sort().map((iso) => parseISO(iso))) {
    const current = ranges[ranges.length - 1]
    if (current && isSameDay(addDays(current.end, 1), date)) current.end = date
    else ranges.push({ start: date, end: date })
  }
  return ranges
    .map(({ start, end }) => {
      if (isSameDay(start, end)) return format(start, "MMM d")
      return start.getMonth() === end.getMonth()
        ? `${format(start, "MMM d")}–${format(end, "d")}`
        : `${format(start, "MMM d")}–${format(end, "MMM d")}`
    })
    .join(", ")
}

/** Every Mon–Sat in the period, as "yyyy-MM-dd". */
export function defaultWorkingDays(periodStart: string, periodEnd: string): string[] {
  if (!periodStart || !periodEnd || periodStart > periodEnd) return []
  return eachDayOfInterval({ start: parseISO(periodStart), end: parseISO(periodEnd) })
    .filter((date) => getDay(date) !== 0)
    .map((date) => format(date, "yyyy-MM-dd"))
}

export function countLabel(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

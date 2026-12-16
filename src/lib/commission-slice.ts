import { createAsyncThunk, createSlice } from "@reduxjs/toolkit"

import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import type { PaymentStatus } from "@/lib/orders-slice"
import type { RootState } from "@/lib/store"

export type CommissionSummaryRow = {
  layoutBy: string
  layoutByName: string
  paidCommission: number
  paidOrderCount: number
  unpaidCommission: number
  unpaidOrderCount: number
  totalCommission: number
  totalOrderCount: number
  releasedCommission: number
  releasedOrderCount: number
  pendingReleaseCommission: number
  pendingReleaseOrderCount: number
}

export type CommissionOrderRow = {
  id: string
  orderNumber: string
  customerName: string
  layoutFee: number
  commissionRate: number
  commissionAmount: number
  paymentStatus: PaymentStatus
  layoutBy: string
  layoutByName: string
  createdAt: string
  releasedAt: string | null
  releasedBy: string | null
  releasedByName: string | null
  /** Paid through an approved payroll: only reopening that payroll undoes it. */
  paidInPayroll: boolean
}

export type MonthlyIncentiveTier = {
  threshold: number
  amount: number
  progressPercent: number
  isMet: boolean
}

export type MonthlyIncentiveStaffShare = {
  userId: string
  name: string
  ownSales: number
  percentageShare: number
  commissionShare: number
  /** Daily bonus only: what releasing the month would still pay (payroll may have paid part of it). */
  owed?: number
}

export type MonthlyIncentiveOwnShare = {
  ownSales: number
  percentageShare: number
  commissionShare: number
}

export type MonthlyIncentiveSummary = {
  totalStaffSales: number
  pool: number
  tiers: MonthlyIncentiveTier[]
  perStaff: MonthlyIncentiveStaffShare[]
  /** The calling user's own row, regardless of role -- populated even when perStaff is stripped
   * for a staff caller. Null when the caller has no eligible sales in the period. */
  ownShare: MonthlyIncentiveOwnShare | null
  releasedAt: string | null
  releasedBy: string | null
  releasedByName: string | null
}

export type MonthlyIncentiveHistoryEntry = {
  periodMonth: string
  totalStaffSales: number
  pool: number
  releasedAt: string | null
  releasedBy: string | null
  releasedByName: string | null
  /** The one month release_monthly_incentive always refuses -- its sales total isn't final yet. */
  isCurrentMonth: boolean
  /** Daily bonus only: what releasing the month would still pay. 0 = payroll paid it all. */
  owed?: number
}

// No dates sent: the server treats that as all time.
export const fetchCommissionSummaryThunk = createAsyncThunk<
  CommissionSummaryRow[],
  { layoutBy?: string },
  { rejectValue: string; state: RootState }
>("commission/fetchSummary", async ({ layoutBy }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<{ rows: CommissionSummaryRow[] }>("/commissions/summary", {
      params: { layoutBy: layoutBy || undefined },
    })
    return data.rows
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

// Mutually exclusive besides "all": unreleased = paid but not yet released; awaiting_payment = not paid.
export type CommissionReleaseFilter = "all" | "released" | "unreleased" | "awaiting_payment"

export type CommissionOrdersQuery = {
  layoutBy?: string
  release: CommissionReleaseFilter
  page: number
  pageSize: number
}

export type CommissionOrdersPage = {
  rows: CommissionOrderRow[]
  /** Rows matching the release filter across every page. */
  total: number
  /** Every paid-but-unreleased order in the range (all pages, ignoring the release filter) — what
   * "Release all pending" acts on. */
  pendingReleaseIds: string[]
}

export const fetchCommissionOrdersThunk = createAsyncThunk<
  CommissionOrdersPage,
  CommissionOrdersQuery,
  { rejectValue: string; state: RootState }
>("commission/fetchOrders", async ({ layoutBy, release, page, pageSize }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<CommissionOrdersPage>("/commissions/orders", {
      params: { layoutBy: layoutBy || undefined, release, page, pageSize },
    })
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

// The server caps /commissions/release at this many ids per request.
const RELEASE_BATCH_SIZE = 500

export const releaseCommissionOrdersThunk = createAsyncThunk<
  string[],
  string[],
  { rejectValue: string; state: RootState }
>("commission/release", async (orderIds, { rejectWithValue }) => {
  try {
    const releasedIds: string[] = []
    for (let i = 0; i < orderIds.length; i += RELEASE_BATCH_SIZE) {
      const { data } = await apiClient.post<{ releasedIds: string[] }>("/commissions/release", {
        orderIds: orderIds.slice(i, i + RELEASE_BATCH_SIZE),
      })
      releasedIds.push(...data.releasedIds)
    }
    return releasedIds
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const unreleaseCommissionOrdersThunk = createAsyncThunk<
  string[],
  string[],
  { rejectValue: string; state: RootState }
>("commission/unrelease", async (orderIds, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.post<{ unreleasedIds: string[] }>("/commissions/unrelease", { orderIds })
    return data.unreleasedIds
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const fetchMonthlyIncentiveSummaryThunk = createAsyncThunk<
  MonthlyIncentiveSummary,
  { dateFrom: string; dateTo: string },
  { rejectValue: string; state: RootState }
>("commission/fetchMonthlyIncentiveSummary", async ({ dateFrom, dateTo }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<MonthlyIncentiveSummary>("/commissions/monthly-incentive-summary", {
      params: { dateFrom, dateTo },
    })
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

// Separate action type (and separate state slot below) from fetchMonthlyIncentiveSummaryThunk
// even though it hits the same endpoint -- lets the current-month and previous-month periods be
// in flight/cached independently instead of one dispatch overwriting the other's slot.
export const fetchPreviousMonthlyIncentiveSummaryThunk = createAsyncThunk<
  MonthlyIncentiveSummary,
  { dateFrom: string; dateTo: string },
  { rejectValue: string; state: RootState }
>("commission/fetchPreviousMonthlyIncentiveSummary", async ({ dateFrom, dateTo }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<MonthlyIncentiveSummary>("/commissions/monthly-incentive-summary", {
      params: { dateFrom, dateTo },
    })
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

// Per-month split for the release history table's expandable rows (and the release confirmation
// preview). Same endpoint again, but its own action type and a cache keyed by month, so any number
// of expanded months load independently without touching the current/previous-month slots.
export const fetchIncentiveMonthSplitThunk = createAsyncThunk<
  { periodMonth: string; perStaff: MonthlyIncentiveStaffShare[] },
  { periodMonth: string; dateFrom: string; dateTo: string },
  { rejectValue: string; state: RootState }
>("commission/fetchIncentiveMonthSplit", async ({ dateFrom, dateTo, periodMonth }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<MonthlyIncentiveSummary>("/commissions/monthly-incentive-summary", {
      params: { dateFrom, dateTo },
    })
    return { periodMonth, perStaff: data.perStaff }
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const releaseMonthlyIncentiveThunk = createAsyncThunk<
  { releaseId: string; periodMonth: string },
  { dateFrom: string; dateTo: string },
  { rejectValue: string; state: RootState }
>("commission/releaseMonthlyIncentive", async ({ dateFrom, dateTo }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.post<{ releaseId: string; periodMonth: string }>(
      "/commissions/monthly-incentive-summary/release",
      { dateFrom, dateTo }
    )
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const unreleaseMonthlyIncentiveThunk = createAsyncThunk<
  { unreleased: boolean; periodMonth: string | null },
  { dateFrom: string; dateTo: string },
  { rejectValue: string; state: RootState }
>("commission/unreleaseMonthlyIncentive", async ({ dateFrom, dateTo }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.post<{ unreleased: boolean; periodMonth: string | null }>(
      "/commissions/monthly-incentive-summary/unrelease",
      { dateFrom, dateTo }
    )
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const fetchMonthlyIncentiveHistoryThunk = createAsyncThunk<
  MonthlyIncentiveHistoryEntry[],
  { year: number },
  { rejectValue: string; state: RootState }
>("commission/fetchMonthlyIncentiveHistory", async ({ year }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<{ rows: MonthlyIncentiveHistoryEntry[] }>(
      "/commissions/monthly-incentive-summary/history",
      { params: { year } }
    )
    return data.rows
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

/** "yyyy-MM-dd" → the "yyyy-MM-01" periodMonth key the history RPC uses for that month. */
const monthKey = (date: string) => `${date.slice(0, 7)}-01`

export type IncentiveMonthSplitEntry = {
  status: "loading" | "succeeded" | "failed"
  rows: MonthlyIncentiveStaffShare[]
  error: string | null
  requestId: string
}

type CommissionState = {
  rows: CommissionSummaryRow[]
  status: "idle" | "loading" | "succeeded" | "failed"
  error: string | null
  latestRequestId: string | null
  orderRows: CommissionOrderRow[]
  orderTotal: number
  orderPendingReleaseIds: string[]
  orderStatus: "idle" | "loading" | "succeeded" | "failed"
  orderError: string | null
  latestOrdersRequestId: string | null
  monthlyIncentive: MonthlyIncentiveSummary | null
  monthlyIncentiveStatus: "idle" | "loading" | "succeeded" | "failed"
  monthlyIncentiveError: string | null
  latestMonthlyIncentiveRequestId: string | null
  monthlyIncentivePrevious: MonthlyIncentiveSummary | null
  monthlyIncentivePreviousStatus: "idle" | "loading" | "succeeded" | "failed"
  monthlyIncentivePreviousError: string | null
  latestMonthlyIncentivePreviousRequestId: string | null
  incentiveHistory: MonthlyIncentiveHistoryEntry[]
  incentiveHistoryStatus: "idle" | "loading" | "succeeded" | "failed"
  incentiveHistoryError: string | null
  latestIncentiveHistoryRequestId: string | null
  /** Keyed by periodMonth ("yyyy-MM-01"). */
  incentiveSplits: Record<string, IncentiveMonthSplitEntry>
}

const initialState: CommissionState = {
  rows: [],
  status: "idle",
  error: null,
  latestRequestId: null,
  orderRows: [],
  orderTotal: 0,
  orderPendingReleaseIds: [],
  orderStatus: "idle",
  orderError: null,
  latestOrdersRequestId: null,
  monthlyIncentive: null,
  monthlyIncentiveStatus: "idle",
  monthlyIncentiveError: null,
  latestMonthlyIncentiveRequestId: null,
  monthlyIncentivePrevious: null,
  monthlyIncentivePreviousStatus: "idle",
  monthlyIncentivePreviousError: null,
  latestMonthlyIncentivePreviousRequestId: null,
  incentiveHistory: [],
  incentiveHistoryStatus: "idle",
  incentiveHistoryError: null,
  latestIncentiveHistoryRequestId: null,
  incentiveSplits: {},
}

const commissionSlice = createSlice({
  name: "commission",
  initialState,
  reducers: {},
  extraReducers(builder) {
    builder
      .addCase(fetchCommissionSummaryThunk.pending, (state, action) => {
        state.status = "loading"
        state.error = null
        state.latestRequestId = action.meta.requestId
      })
      .addCase(fetchCommissionSummaryThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestRequestId) return
        state.status = "succeeded"
        state.rows = action.payload
      })
      .addCase(fetchCommissionSummaryThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestRequestId) return
        state.status = "failed"
        state.error = action.payload ?? "Failed to load commission summary."
      })
      .addCase(fetchCommissionOrdersThunk.pending, (state, action) => {
        state.orderStatus = "loading"
        state.orderError = null
        state.latestOrdersRequestId = action.meta.requestId
      })
      .addCase(fetchCommissionOrdersThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestOrdersRequestId) return
        state.orderStatus = "succeeded"
        state.orderRows = action.payload.rows
        state.orderTotal = action.payload.total
        state.orderPendingReleaseIds = action.payload.pendingReleaseIds
      })
      .addCase(fetchCommissionOrdersThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestOrdersRequestId) return
        state.orderStatus = "failed"
        state.orderError = action.payload ?? "Failed to load commission orders."
      })
      .addCase(fetchMonthlyIncentiveSummaryThunk.pending, (state, action) => {
        state.monthlyIncentiveStatus = "loading"
        state.monthlyIncentiveError = null
        state.latestMonthlyIncentiveRequestId = action.meta.requestId
      })
      .addCase(fetchMonthlyIncentiveSummaryThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestMonthlyIncentiveRequestId) return
        state.monthlyIncentiveStatus = "succeeded"
        state.monthlyIncentive = action.payload
      })
      .addCase(fetchMonthlyIncentiveSummaryThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestMonthlyIncentiveRequestId) return
        state.monthlyIncentiveStatus = "failed"
        state.monthlyIncentiveError = action.payload ?? "Failed to load monthly incentive summary."
      })
      .addCase(fetchPreviousMonthlyIncentiveSummaryThunk.pending, (state, action) => {
        state.monthlyIncentivePreviousStatus = "loading"
        state.monthlyIncentivePreviousError = null
        state.latestMonthlyIncentivePreviousRequestId = action.meta.requestId
      })
      .addCase(fetchPreviousMonthlyIncentiveSummaryThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestMonthlyIncentivePreviousRequestId) return
        state.monthlyIncentivePreviousStatus = "succeeded"
        state.monthlyIncentivePrevious = action.payload
      })
      .addCase(fetchPreviousMonthlyIncentiveSummaryThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestMonthlyIncentivePreviousRequestId) return
        state.monthlyIncentivePreviousStatus = "failed"
        state.monthlyIncentivePreviousError = action.payload ?? "Failed to load last month's incentive summary."
      })
      .addCase(fetchMonthlyIncentiveHistoryThunk.pending, (state, action) => {
        state.incentiveHistoryStatus = "loading"
        state.incentiveHistoryError = null
        state.latestIncentiveHistoryRequestId = action.meta.requestId
      })
      .addCase(fetchMonthlyIncentiveHistoryThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestIncentiveHistoryRequestId) return
        state.incentiveHistoryStatus = "succeeded"
        state.incentiveHistory = action.payload
      })
      .addCase(fetchMonthlyIncentiveHistoryThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestIncentiveHistoryRequestId) return
        state.incentiveHistoryStatus = "failed"
        state.incentiveHistoryError = action.payload ?? "Failed to load the incentive release history."
      })
      .addCase(fetchIncentiveMonthSplitThunk.pending, (state, action) => {
        const { periodMonth } = action.meta.arg
        state.incentiveSplits[periodMonth] = {
          status: "loading",
          rows: state.incentiveSplits[periodMonth]?.rows ?? [],
          error: null,
          requestId: action.meta.requestId,
        }
      })
      .addCase(fetchIncentiveMonthSplitThunk.fulfilled, (state, action) => {
        const entry = state.incentiveSplits[action.meta.arg.periodMonth]
        if (entry?.requestId !== action.meta.requestId) return
        entry.status = "succeeded"
        entry.rows = action.payload.perStaff
      })
      .addCase(fetchIncentiveMonthSplitThunk.rejected, (state, action) => {
        const entry = state.incentiveSplits[action.meta.arg.periodMonth]
        if (entry?.requestId !== action.meta.requestId) return
        entry.status = "failed"
        entry.error = action.payload ?? "Failed to load the incentive split."
      })
      // A release swaps a month's split from live to the locked snapshot (and undo swaps it back),
      // so drop that month's cached split -- whoever is showing it refetches.
      .addCase(releaseMonthlyIncentiveThunk.fulfilled, (state, action) => {
        delete state.incentiveSplits[monthKey(action.meta.arg.dateFrom)]
      })
      .addCase(unreleaseMonthlyIncentiveThunk.fulfilled, (state, action) => {
        delete state.incentiveSplits[monthKey(action.meta.arg.dateFrom)]
      })
  },
})

export default commissionSlice.reducer
export type { CommissionState }

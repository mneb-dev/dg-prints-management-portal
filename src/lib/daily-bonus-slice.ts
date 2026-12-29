import { createAsyncThunk, createSlice, isAnyOf } from "@reduxjs/toolkit"

import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import type {
  IncentiveMonthSplitEntry,
  MonthlyIncentiveHistoryEntry,
  MonthlyIncentiveOwnShare,
  MonthlyIncentiveStaffShare,
  MonthlyIncentiveTier,
} from "@/lib/commission-slice"
import {
  approvePayrollThunk,
  deletePayrollThunk,
  reopenPayrollThunk,
  savePayrollThunk,
} from "@/lib/payroll-slice"

/** First month with no monthly Sales-target bonus (the daily bonus replaced it). The server's
 * `monthly_incentive_end_date()` is the source of truth; this copy only decides when the monthly
 * tab switches to history only. */
export const MONTHLY_INCENTIVE_END_DATE = "2027-01-01"

/** First day the Daily Team Bonus counts; earlier days earn nothing. The server's
 * `daily_bonus_start_date()` is the source of truth; this copy only drives the banner and preview. */
export const DAILY_BONUS_START_DATE = "2027-01-01"

export type DailyBonusDay = {
  /** "yyyy-MM-dd", a Manila calendar day. */
  date: string
  totalStaffSales: number
  /** The tier amount each seller earns that day (0 = no tier reached). */
  pool: number
  /** Staff with an eligible sale that day who weren't absent -- each earns the full `pool` (no split). */
  sellers: number
  /** Staff with a sale but marked absent in payroll: the sale counts, they earn nothing. */
  absentSellers: number
  /** pool × sellers. */
  payout: number
}

export type DailyBonusStaffShare = MonthlyIncentiveStaffShare & {
  /** Days this person had sales on a day that reached a tier. */
  daysEarned: number
}

export type DailyBonusOwnShare = MonthlyIncentiveOwnShare & { daysEarned: number }

export type DailyBonusSummary = {
  /** Month totals: team sales and the total paid out (sum of daily payouts). */
  totalStaffSales: number
  pool: number
  /** Today (Manila); zeros when today isn't in the requested month. */
  today: DailyBonusDay
  /** The ladder, with progress against today's team sales. */
  tiers: MonthlyIncentiveTier[]
  /** Hidden (empty) for staff callers. */
  days: DailyBonusDay[]
  /** Hidden (empty) for staff callers. percentageShare = share of the month's payout. */
  perStaff: DailyBonusStaffShare[]
  ownShare: DailyBonusOwnShare | null
  releasedAt: string | null
  releasedBy: string | null
  releasedByName: string | null
}

type Range = { dateFrom: string; dateTo: string }

async function getSummary({ dateFrom, dateTo }: Range) {
  const { data } = await apiClient.get<DailyBonusSummary>("/commissions/daily-bonus-summary", {
    params: { dateFrom, dateTo },
  })
  return data
}

export const fetchDailyBonusSummaryThunk = createAsyncThunk<DailyBonusSummary, Range, { rejectValue: string }>(
  "dailyBonus/fetchSummary",
  async (range, { rejectWithValue }) => {
    try {
      return await getSummary(range)
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

// Own action type + state slot so last month (staff comparison) never overwrites this month.
export const fetchPreviousDailyBonusSummaryThunk = createAsyncThunk<DailyBonusSummary, Range, { rejectValue: string }>(
  "dailyBonus/fetchPreviousSummary",
  async (range, { rejectWithValue }) => {
    try {
      return await getSummary(range)
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

// The calendar's picked month, when it isn't the current one.
export const fetchDailyBonusCalendarThunk = createAsyncThunk<DailyBonusSummary, Range, { rejectValue: string }>(
  "dailyBonus/fetchCalendar",
  async (range, { rejectWithValue }) => {
    try {
      return await getSummary(range)
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

export const fetchDailyBonusMonthSplitThunk = createAsyncThunk<
  { periodMonth: string; perStaff: MonthlyIncentiveStaffShare[] },
  Range & { periodMonth: string },
  { rejectValue: string }
>("dailyBonus/fetchMonthSplit", async ({ periodMonth, ...range }, { rejectWithValue }) => {
  try {
    const data = await getSummary(range)
    return { periodMonth, perStaff: data.perStaff }
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const fetchDailyBonusHistoryThunk = createAsyncThunk<
  MonthlyIncentiveHistoryEntry[],
  { year: number },
  { rejectValue: string }
>("dailyBonus/fetchHistory", async ({ year }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<{ rows: MonthlyIncentiveHistoryEntry[] }>(
      "/commissions/daily-bonus-summary/history",
      { params: { year } }
    )
    return data.rows
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const releaseDailyBonusThunk = createAsyncThunk<
  { releaseId: string; periodMonth: string },
  Range,
  { rejectValue: string }
>("dailyBonus/release", async (range, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.post<{ releaseId: string; periodMonth: string }>(
      "/commissions/daily-bonus-summary/release",
      range
    )
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const unreleaseDailyBonusThunk = createAsyncThunk<
  { unreleased: boolean; periodMonth: string | null },
  Range,
  { rejectValue: string }
>("dailyBonus/unrelease", async (range, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.post<{ unreleased: boolean; periodMonth: string | null }>(
      "/commissions/daily-bonus-summary/unrelease",
      range
    )
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

type Status = "idle" | "loading" | "succeeded" | "failed"

type DailyBonusState = {
  summary: DailyBonusSummary | null
  summaryStatus: Status
  summaryError: string | null
  summaryRequestId: string | null
  previous: DailyBonusSummary | null
  previousStatus: Status
  previousError: string | null
  previousRequestId: string | null
  calendar: DailyBonusSummary | null
  /** First day of the month `calendar` is for, or is loading. */
  calendarMonth: string | null
  calendarStatus: Status
  calendarRequestId: string | null
  history: MonthlyIncentiveHistoryEntry[]
  historyStatus: Status
  historyError: string | null
  historyRequestId: string | null
  /** Keyed by periodMonth ("yyyy-MM-01"). */
  splits: Record<string, IncentiveMonthSplitEntry>
}

const initialState: DailyBonusState = {
  summary: null,
  summaryStatus: "idle",
  summaryError: null,
  summaryRequestId: null,
  previous: null,
  previousStatus: "idle",
  previousError: null,
  previousRequestId: null,
  calendar: null,
  calendarMonth: null,
  calendarStatus: "idle",
  calendarRequestId: null,
  history: [],
  historyStatus: "idle",
  historyError: null,
  historyRequestId: null,
  splits: {},
}

/** "yyyy-MM-dd" → the "yyyy-MM-01" periodMonth key the history RPC uses for that month. */
const monthKey = (date: string) => `${date.slice(0, 7)}-01`

const dailyBonusSlice = createSlice({
  name: "dailyBonus",
  initialState,
  reducers: {},
  extraReducers(builder) {
    builder
      .addCase(fetchDailyBonusSummaryThunk.pending, (state, action) => {
        state.summaryStatus = "loading"
        state.summaryError = null
        state.summaryRequestId = action.meta.requestId
      })
      .addCase(fetchDailyBonusSummaryThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.summaryRequestId) return
        state.summaryStatus = "succeeded"
        state.summary = action.payload
      })
      .addCase(fetchDailyBonusSummaryThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.summaryRequestId) return
        state.summaryStatus = "failed"
        state.summaryError = action.payload ?? "Failed to load the Daily Team Bonus."
      })
      .addCase(fetchPreviousDailyBonusSummaryThunk.pending, (state, action) => {
        state.previousStatus = "loading"
        state.previousError = null
        state.previousRequestId = action.meta.requestId
      })
      .addCase(fetchPreviousDailyBonusSummaryThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.previousRequestId) return
        state.previousStatus = "succeeded"
        state.previous = action.payload
      })
      .addCase(fetchPreviousDailyBonusSummaryThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.previousRequestId) return
        state.previousStatus = "failed"
        state.previousError = action.payload ?? "Failed to load last month's Daily Team Bonus."
      })
      .addCase(fetchDailyBonusCalendarThunk.pending, (state, action) => {
        state.calendar = null
        state.calendarMonth = action.meta.arg.dateFrom
        state.calendarStatus = "loading"
        state.calendarRequestId = action.meta.requestId
      })
      .addCase(fetchDailyBonusCalendarThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.calendarRequestId) return
        state.calendarStatus = "succeeded"
        state.calendar = action.payload
      })
      .addCase(fetchDailyBonusCalendarThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.calendarRequestId) return
        state.calendarStatus = "failed"
      })
      .addCase(fetchDailyBonusHistoryThunk.pending, (state, action) => {
        state.historyStatus = "loading"
        state.historyError = null
        state.historyRequestId = action.meta.requestId
      })
      .addCase(fetchDailyBonusHistoryThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.historyRequestId) return
        state.historyStatus = "succeeded"
        state.history = action.payload
      })
      .addCase(fetchDailyBonusHistoryThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.historyRequestId) return
        state.historyStatus = "failed"
        state.historyError = action.payload ?? "Failed to load the Daily Team Bonus history."
      })
      .addCase(fetchDailyBonusMonthSplitThunk.pending, (state, action) => {
        const { periodMonth } = action.meta.arg
        state.splits[periodMonth] = {
          status: "loading",
          rows: state.splits[periodMonth]?.rows ?? [],
          error: null,
          requestId: action.meta.requestId,
        }
      })
      .addCase(fetchDailyBonusMonthSplitThunk.fulfilled, (state, action) => {
        const entry = state.splits[action.meta.arg.periodMonth]
        if (entry?.requestId !== action.meta.requestId) return
        entry.status = "succeeded"
        entry.rows = action.payload.perStaff
      })
      .addCase(fetchDailyBonusMonthSplitThunk.rejected, (state, action) => {
        const entry = state.splits[action.meta.arg.periodMonth]
        if (entry?.requestId !== action.meta.requestId) return
        entry.status = "failed"
        entry.error = action.payload ?? "Failed to load the bonus split."
      })
      // A release swaps the month to its locked snapshot (undo swaps back): drop the cached split.
      .addCase(releaseDailyBonusThunk.fulfilled, (state, action) => {
        delete state.splits[monthKey(action.meta.arg.dateFrom)]
      })
      .addCase(unreleaseDailyBonusThunk.fulfilled, (state, action) => {
        delete state.splits[monthKey(action.meta.arg.dateFrom)]
      })
      // Absences marked in payroll, and what payroll paid, change these amounts.
      .addMatcher(
        isAnyOf(
          savePayrollThunk.fulfilled,
          approvePayrollThunk.fulfilled,
          reopenPayrollThunk.fulfilled,
          deletePayrollThunk.fulfilled
        ),
        (state) => {
          state.splits = {}
        }
      )
  },
})

export default dailyBonusSlice.reducer
export type { DailyBonusState }

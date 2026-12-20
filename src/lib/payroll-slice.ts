import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit"

import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import { loggedOut } from "@/lib/auth-slice"

export type PayrollDayStatus = "present" | "half" | "absent"
export type PayrollDay = { /** "yyyy-MM-dd" */ date: string; status: PayrollDayStatus }
/** One adjustment (added to pay) or deduction (taken off). `amount` is always positive. */
export type PayrollItem = { amount: number; remarks: string }
export type PayrollStatus = "draft" | "approved"

/** One person's pay. Amounts are live while the payroll is a draft, frozen once approved. */
export type Payslip = {
  id: string
  userId: string | null
  name: string
  /** The period's working days, oldest first. */
  days: PayrollDay[]
  /** Extra pay, e.g. a shortfall from the last payout. */
  adjustments: PayrollItem[]
  deductions: PayrollItem[]
  includeCommission: boolean
  includeBonus: boolean
  dailyRate: number
  /** Present = 1, half day = 0.5. */
  daysWorked: number
  halfDays: number
  absentDays: number
  basicPay: number
  commission: number
  commissionOrders: number
  bonus: number
  bonusDays: number
  /** Part of `bonus` from before the period: orders fully paid after that day's payroll was approved. */
  lateBonus: number
  /** "yyyy-MM-dd", already counted in bonusDays. */
  lateBonusDays: string[]
  adjustmentTotal: number
  /** basicPay + commission + bonus + adjustmentTotal */
  gross: number
  deductionTotal: number
  netPay: number
}

export type PayrollPeriod = { periodStart: string; periodEnd: string; releaseDate: string }

export type Payroll = PayrollPeriod & {
  id: string
  status: PayrollStatus
  createdByName: string
  createdAt: string
  approvedByName: string
  approvedAt: string | null
  payslips: Payslip[]
}

export type PayrollListItem = PayrollPeriod & {
  id: string
  status: PayrollStatus
  staffCount: number
  totalNet: number
}

/** The signed-in staff member's own approved payslip. */
export type MyPayslip = Payslip & PayrollPeriod & { approvedAt: string }

/** A row of the staff member's own list: dates and attendance only. The server sends the amounts
 * (`MyPayslip`) only after they re-enter their password, and those never go into the store. */
export type MyPayslipSummary = Pick<
  MyPayslip,
  "id" | "periodStart" | "periodEnd" | "releaseDate" | "approvedAt" | "daysWorked" | "halfDays" | "absentDays"
>

/** Someone who can be put on a payroll: active staff with a daily rate. */
export type PayrollStaff = { id: string; firstName: string; lastName: string; dailyRate: number }

/** Commission and daily bonus a person is still owed for a pay period. */
export type PayrollEarnings = {
  userId: string
  commission: number
  commissionOrders: number
  /** Unpaid bonus days, before this payroll's attendance is applied. `absentElsewhere` = another
   * payroll marks them absent that day. */
  bonusItems: { date: string; amount: number; absentElsewhere: boolean; late: boolean }[]
}

export type PayslipInput = {
  userId: string
  days: PayrollDay[]
  /** Extra pay, e.g. a shortfall from the last payout. */
  adjustments: PayrollItem[]
  deductions: PayrollItem[]
  includeCommission: boolean
  includeBonus: boolean
}

export type PayrollInput = PayrollPeriod & { payslips: PayslipInput[] }

export type PayrollPageParams = { page: number; pageSize: number }

type Reject = { rejectValue: string }

export const fetchPayrollsThunk = createAsyncThunk<
  { items: PayrollListItem[]; total: number; lastPeriodEnd: string | null },
  PayrollPageParams,
  Reject
>("payroll/fetchAll", async (params, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get("/payroll", { params })
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const fetchMyPayslipsThunk = createAsyncThunk<
  { items: MyPayslipSummary[]; total: number },
  PayrollPageParams,
  Reject
>("payroll/fetchMine", async (params, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get("/payroll/mine", { params })
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const fetchPayrollThunk = createAsyncThunk<Payroll, string, Reject>(
  "payroll/fetchOne",
  async (id, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<Payroll>(`/payroll/${id}`)
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

/** Creates a draft, or replaces the draft `id`. */
export const savePayrollThunk = createAsyncThunk<Payroll, { id?: string; input: PayrollInput }, Reject>(
  "payroll/save",
  async ({ id, input }, { rejectWithValue }) => {
    try {
      const { data } = id
        ? await apiClient.put<Payroll>(`/payroll/${id}`, input)
        : await apiClient.post<Payroll>("/payroll", input)
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

/** `expectedTotal` is the total net pay on screen; the server refuses if it changed since. */
export const approvePayrollThunk = createAsyncThunk<Payroll, { id: string; expectedTotal: number }, Reject>(
  "payroll/approve",
  async ({ id, expectedTotal }, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.post<Payroll>(`/payroll/${id}/approve`, { expectedTotal })
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

export const reopenPayrollThunk = createAsyncThunk<Payroll, string, Reject>(
  "payroll/reopen",
  async (id, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.post<Payroll>(`/payroll/${id}/reopen`)
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

export const deletePayrollThunk = createAsyncThunk<string, string, Reject>(
  "payroll/delete",
  async (id, { rejectWithValue }) => {
    try {
      await apiClient.delete(`/payroll/${id}`)
      return id
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

type PagedState<T> = {
  items: T[]
  total: number
  status: "idle" | "loading" | "succeeded" | "failed"
  error: string | null
  latestRequestId: string | null
  params: PayrollPageParams
}

type PayrollState = {
  list: PagedState<PayrollListItem> & { lastPeriodEnd: string | null }
  mine: PagedState<MyPayslipSummary>
  detail: { id: string | null; data: Payroll | null; error: string | null }
}

function emptyPage<T>(): PagedState<T> {
  return { items: [], total: 0, status: "idle", error: null, latestRequestId: null, params: { page: 1, pageSize: 10 } }
}

function emptyState(): PayrollState {
  return {
    list: { ...emptyPage<PayrollListItem>(), lastPeriodEnd: null },
    mine: emptyPage<MyPayslipSummary>(),
    detail: { id: null, data: null, error: null },
  }
}

const payrollSlice = createSlice({
  name: "payroll",
  initialState: emptyState(),
  reducers: {
    setPayrollsParams(state, action: PayloadAction<Partial<PayrollPageParams>>) {
      state.list.params = { ...state.list.params, ...action.payload }
    },
    setMyPayslipsParams(state, action: PayloadAction<Partial<PayrollPageParams>>) {
      state.mine.params = { ...state.mine.params, ...action.payload }
    },
  },
  extraReducers(builder) {
    const setDetail = (state: PayrollState, action: PayloadAction<Payroll>) => {
      state.detail = { id: action.payload.id, data: action.payload, error: null }
    }
    builder
      // Pay is private: nothing may survive into the next person's session on a shared computer. This
      // also clears latestRequestId, so a response still in flight at sign-out is ignored.
      .addCase(loggedOut, () => emptyState())
      .addCase(fetchPayrollsThunk.pending, ({ list }, { meta }) => {
        list.status = "loading"
        list.error = null
        list.latestRequestId = meta.requestId
      })
      .addCase(fetchPayrollsThunk.fulfilled, ({ list }, { meta, payload }) => {
        if (meta.requestId !== list.latestRequestId) return
        list.status = "succeeded"
        list.items = payload.items
        list.total = payload.total
        list.lastPeriodEnd = payload.lastPeriodEnd
      })
      .addCase(fetchPayrollsThunk.rejected, ({ list }, { meta, payload }) => {
        if (meta.requestId !== list.latestRequestId) return
        list.status = "failed"
        list.error = payload ?? "Failed to load payrolls."
      })
      .addCase(fetchMyPayslipsThunk.pending, ({ mine }, { meta }) => {
        mine.status = "loading"
        mine.error = null
        mine.latestRequestId = meta.requestId
      })
      .addCase(fetchMyPayslipsThunk.fulfilled, ({ mine }, { meta, payload }) => {
        if (meta.requestId !== mine.latestRequestId) return
        mine.status = "succeeded"
        mine.items = payload.items
        mine.total = payload.total
      })
      .addCase(fetchMyPayslipsThunk.rejected, ({ mine }, { meta, payload }) => {
        if (meta.requestId !== mine.latestRequestId) return
        mine.status = "failed"
        mine.error = payload ?? "Failed to load your payslips."
      })
      .addCase(fetchPayrollThunk.pending, (state, { meta }) => {
        // A refetch of the open payroll keeps showing it; opening another starts empty.
        if (state.detail.id !== meta.arg) state.detail = { id: meta.arg, data: null, error: null }
        else state.detail.error = null
      })
      .addCase(fetchPayrollThunk.fulfilled, (state, action) => {
        if (state.detail.id === action.meta.arg) setDetail(state, action)
      })
      .addCase(fetchPayrollThunk.rejected, (state, { meta, payload }) => {
        if (state.detail.id !== meta.arg) return
        state.detail.data = null
        state.detail.error = payload ?? "Failed to load this payroll."
      })
      .addCase(savePayrollThunk.fulfilled, setDetail)
      .addCase(approvePayrollThunk.fulfilled, setDetail)
      .addCase(reopenPayrollThunk.fulfilled, setDetail)
  },
})

export const { setPayrollsParams, setMyPayslipsParams } = payrollSlice.actions
export default payrollSlice.reducer

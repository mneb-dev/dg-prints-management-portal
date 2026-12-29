import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit"

import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import type { RootState } from "@/lib/store"

export type DailyBonusTier = {
  id: string
  threshold: number
  amount: number
  createdAt: string
  updatedAt: string
}

// `condition` dedupes the request when several components mount together (see
// order-statuses-slice.ts): the facade's `status === "idle"` check alone races.
export const fetchDailyBonusTiersThunk = createAsyncThunk<
  DailyBonusTier[],
  void,
  { rejectValue: string; state: RootState }
>(
  "dailyBonusTiers/fetchAll",
  async (_arg, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<DailyBonusTier[]>("/daily-bonus-tiers")
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  },
  {
    condition: (_arg, { getState }) => getState().dailyBonusTiers.status === "idle",
  }
)

export const createDailyBonusTierThunk = createAsyncThunk<
  DailyBonusTier,
  { threshold: number; amount: number },
  { rejectValue: string }
>("dailyBonusTiers/create", async (input, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.post<DailyBonusTier>("/daily-bonus-tiers", input)
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const updateDailyBonusTierThunk = createAsyncThunk<
  DailyBonusTier,
  { id: string; input: { threshold?: number; amount?: number } },
  { rejectValue: string }
>("dailyBonusTiers/update", async ({ id, input }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.put<DailyBonusTier>(`/daily-bonus-tiers/${id}`, input)
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const deleteDailyBonusTierThunk = createAsyncThunk<string, string, { rejectValue: string }>(
  "dailyBonusTiers/delete",
  async (id, { rejectWithValue }) => {
    try {
      await apiClient.delete(`/daily-bonus-tiers/${id}`)
      return id
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

type DailyBonusTiersState = {
  items: DailyBonusTier[]
  status: "idle" | "loading" | "succeeded" | "failed"
  error: string | null
}

const initialState: DailyBonusTiersState = {
  items: [],
  status: "idle",
  error: null,
}

const dailyBonusTiersSlice = createSlice({
  name: "dailyBonusTiers",
  initialState,
  reducers: {},
  extraReducers(builder) {
    builder
      .addCase(fetchDailyBonusTiersThunk.pending, (state) => {
        state.status = "loading"
        state.error = null
      })
      .addCase(fetchDailyBonusTiersThunk.fulfilled, (state, action: PayloadAction<DailyBonusTier[]>) => {
        state.status = "succeeded"
        state.items = action.payload
      })
      .addCase(fetchDailyBonusTiersThunk.rejected, (state, action) => {
        state.status = "failed"
        state.error = action.payload ?? "Failed to load Daily Team Bonus tiers."
      })
      .addCase(createDailyBonusTierThunk.fulfilled, (state, action: PayloadAction<DailyBonusTier>) => {
        state.items.push(action.payload)
        state.items.sort((a, b) => a.threshold - b.threshold)
      })
      .addCase(updateDailyBonusTierThunk.fulfilled, (state, action: PayloadAction<DailyBonusTier>) => {
        const index = state.items.findIndex((item) => item.id === action.payload.id)
        if (index !== -1) state.items[index] = action.payload
        state.items.sort((a, b) => a.threshold - b.threshold)
      })
      .addCase(deleteDailyBonusTierThunk.fulfilled, (state, action: PayloadAction<string>) => {
        state.items = state.items.filter((item) => item.id !== action.payload)
      })
  },
})

export default dailyBonusTiersSlice.reducer
export type { DailyBonusTiersState }

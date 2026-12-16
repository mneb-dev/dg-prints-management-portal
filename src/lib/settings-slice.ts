import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit"

import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import type { RootState } from "@/lib/store"

/** Online shop shipping fee per island group, picked from the buyer's province at checkout. */
export type ShippingRates = { luzon: number; visayas: number; mindanao: number }

import type { SpxItemType } from "@/lib/spx-item-types"

export type { SpxItemType }

/** Prefilled parcel details for "Export to SPX" (editable per order in the export dialog). */
export type SpxExportDefaults = {
  weightKg: number
  lengthCm: number
  widthCm: number
  heightCm: number
  itemType: SpxItemType
}

export type AppSettings = {
  /** Default shipping fee on the order form. */
  shippingFee: number
  /** Online shop shipping fees (Luzon / Visayas / Mindanao). */
  shippingRates: ShippingRates
  /** Messenger link for the online shop's "Message us on Facebook" button; "" = not configured. */
  messengerUrl: string
  /** Online shop convenience fee (% of items + shipping) added when the buyer pays online; 0 = off. */
  convenienceFeePercent: number
  /** Online payment options the shop's checkout offers (PayMongo types, display order; first = default).
   *  Separate from the payment methods staff pick on orders. */
  shopPaymentMethods: string[]
  spxExportDefaults: SpxExportDefaults
  /** An order counts toward the daily sales bonus only if it's fully paid within this many days of
   * being created (0 = the same day). */
  dailyBonusPaymentDays: number
  updatedAt: string
}

/** Partial: only the fields sent are updated. */
export type AppSettingsInput = Partial<
  Pick<
    AppSettings,
    | "shippingFee"
    | "shippingRates"
    | "messengerUrl"
    | "convenienceFeePercent"
    | "shopPaymentMethods"
    | "spxExportDefaults"
    | "dailyBonusPaymentDays"
  >
>

// `condition` dedupes the request when several components mount together — the Settings page and
// its cards all read settings (see order-statuses-slice.ts): the facade's idle check alone races.
export const fetchSettingsThunk = createAsyncThunk<AppSettings, void, { rejectValue: string; state: RootState }>(
  "settings/fetch",
  async (_arg, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<AppSettings>("/settings")
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  },
  {
    condition: (_arg, { getState }) => getState().settings.status === "idle",
  }
)

export const updateSettingsThunk = createAsyncThunk<
  AppSettings,
  AppSettingsInput,
  { rejectValue: string }
>("settings/update", async (input, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.put<AppSettings>("/settings", input)
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

type SettingsState = {
  data: AppSettings | null
  status: "idle" | "loading" | "succeeded" | "failed"
  error: string | null
}

const initialState: SettingsState = {
  data: null,
  status: "idle",
  error: null,
}

const settingsSlice = createSlice({
  name: "settings",
  initialState,
  reducers: {},
  extraReducers(builder) {
    builder
      .addCase(fetchSettingsThunk.pending, (state) => {
        state.status = "loading"
        state.error = null
      })
      .addCase(fetchSettingsThunk.fulfilled, (state, action: PayloadAction<AppSettings>) => {
        state.status = "succeeded"
        state.data = action.payload
      })
      .addCase(fetchSettingsThunk.rejected, (state, action) => {
        state.status = "failed"
        state.error = action.payload ?? "Failed to load settings."
      })
      .addCase(updateSettingsThunk.fulfilled, (state, action: PayloadAction<AppSettings>) => {
        state.status = "succeeded"
        state.data = action.payload
      })
  },
})

export default settingsSlice.reducer
export type { SettingsState }

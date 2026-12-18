import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit"

import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import type { LengthUnit } from "@/lib/length-units"
import type { PricingUnit, ProductCategory } from "@/lib/products"
import type { RootState } from "@/lib/store"
import type { StickerUnit } from "@/lib/sticker-quotation"

// Order statuses are now a managed, orderable list (see order-statuses.tsx) rather than a
// fixed set of literals — same treatment as OrderChannel/PaymentMethod below.
export type OrderStatus = string

const LEGACY_STATUS_MAP: Partial<Record<string, OrderStatus>> = {
  confirmed: "layout",
  in_progress: "print",
  ready: "pickup",
  completed: "released",
}

export type SelectedOption = {
  optionId: string
  optionName: string
  value: string
}

export type OrderItemPricing =
  | {
      pricingType: "Package"
      pricingEntryId: string
      packageName: string
      unitPrice: number
      unit: PricingUnit
      size?: { width: number; height: number; unit: "in" | "cm" }
    }
  | {
      pricingType: "Per Unit"
      pricingEntryId: string
      unitPrice: number
      unit: PricingUnit
      // Only present when `unit` is area-based (e.g. "sq.ft."). Other per-unit pricing
      // (e.g. per "A4" sheet, per "piece") has no dimensions — total is just price × quantity.
      // Always in feet — this is what pricing math uses, not what the user typed.
      width?: number
      height?: number
      // The value + unit the user actually entered in the quotation form, before conversion
      // to feet for pricing math. Absent on orders saved before this field existed.
      displaySize?: { width: number; height: number; unit: LengthUnit }
    }
  | {
      pricingType: "Fixed"
      pricingEntryId: string
      unitPrice: number
      unit: PricingUnit
    }
  | {
      pricingType: "Manual"
      productName: string
      unitPrice: number
    }
  | {
      // Sintra "Custom size" mode — a form-level override that bypasses the
      // product's configured pricing entirely. thickness/back-to-back aren't stored
      // structurally (the backend whitelists a fixed set of pricing keys); they're
      // folded into `packageName` as a human-readable description instead — see
      // describeSintraCustom/parseSintraCustomDescription in sintra-board-pricing.ts.
      pricingType: "Custom"
      unitPrice: number
      unit: "in"
      width: number
      height: number
      packageName: string
    }

export type OrderItem = {
  id: string
  productId: string
  productName: string
  productCategory: ProductCategory
  selectedOptions: SelectedOption[]
  quantity: number
  notes: string
  pricing: OrderItemPricing
  lineTotal: number
  stickerQuotation: {
    package: string | null
    width: number
    height: number
    unit: StickerUnit
    quantity: number
    free?: number
  } | null
}

/** Structured delivery address (order form's picker / Autofill). `ShippingAddress.address` is composed from it. */
export type ShippingAddressParts = {
  /** House/unit no., street, subdivision. */
  detail: string
  barangay: string
  city: string
  province: string
  zip: string
}

export type ShippingAddress = {
  name: string
  phone: string
  /** One-line address — what every screen shows and copies. */
  address: string
  fee: number
  /** Absent on older orders and online shop orders (free-text address only). */
  parts?: ShippingAddressParts
}

export type OrRequest = {
  id: string
  name: string
  address: string
  tin: string | null
  invoiceNumber: string | null
  createdAt: string
  updatedAt: string
}

export type OrRequestInput = {
  name: string
  address: string
  tin?: string
  invoiceNumber?: string
}

// Order channels and payment methods are now managed, orderable lists (see
// payment-methods.tsx / order-channels.tsx) rather than a fixed set of literals.
export type OrderChannel = string

export const PAYMENT_STATUSES = ["unpaid", "partially_paid", "paid", "refunded"] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

export type PaymentMethod = string

export type Payment = {
  status: PaymentStatus
  method: PaymentMethod | null
  downPayment: number
  balance: number
}

export type Order = {
  id: string
  orderNumber: string
  customerName: string
  customerPhone: string
  status: OrderStatus
  items: OrderItem[]
  subtotal: number
  discount: number
  additionalFees: number
  layoutFee: number
  layoutBy: string | null
  layoutByName: string
  total: number
  notes: string
  shippingAddress: ShippingAddress | null
  channel: OrderChannel
  payment: Payment
  createdAt: string
  updatedAt: string
  createdBy: string | null
  createdByName: string
  statusUpdatedBy: string | null
  statusUpdatedByName: string
  statusUpdatedAt: string | null
  orRequest: OrRequest | null
  /** Shipment arranged (booked in SPX). Independent of status; set from the Arrange shipment dialog. */
  arranged: boolean
  arrangedAt: string | null
  /** Paid through the online shop's PayMongo checkout: the payment can then only be marked refunded. */
  paidOnline: boolean
}

export type OrderInput = Omit<
  Order,
  | "id"
  | "orderNumber"
  | "createdAt"
  | "updatedAt"
  | "layoutByName"
  | "createdBy"
  | "createdByName"
  | "statusUpdatedBy"
  | "statusUpdatedByName"
  | "statusUpdatedAt"
  | "orRequest"
  | "arranged"
  | "arrangedAt"
  | "paidOnline"
>

// Fields only an admin/superadmin may include when updating an order (enforced
// server-side) — never sent on create, and never includes the *Name fields since
// those are always resolved live from the users list, never stored as a snapshot.
export type OrderAdminEditableFields = Pick<
  Order,
  "createdAt" | "createdBy" | "statusUpdatedAt" | "statusUpdatedBy"
>

export type OrderUpdateInput = Partial<OrderInput> & Partial<OrderAdminEditableFields>

export function normalizeOrder(order: Order): Order {
  return {
    ...order,
    status: LEGACY_STATUS_MAP[order.status] ?? order.status,
    channel: order.channel ?? "Walk-in",
    additionalFees: order.additionalFees ?? 0,
    layoutFee: order.layoutFee ?? 0,
    layoutBy: order.layoutBy ?? null,
    layoutByName: order.layoutByName ?? "",
    createdBy: order.createdBy ?? null,
    createdByName: order.createdByName ?? "",
    statusUpdatedBy: order.statusUpdatedBy ?? null,
    statusUpdatedByName: order.statusUpdatedByName ?? "",
    statusUpdatedAt: order.statusUpdatedAt ?? null,
    payment: order.payment ?? {
      status: "unpaid",
      method: null,
      downPayment: 0,
      balance: order.total,
    },
    shippingAddress: order.shippingAddress
      ? { ...order.shippingAddress, fee: order.shippingAddress.fee ?? 0 }
      : null,
    orRequest: order.orRequest ?? null,
    arranged: order.arranged ?? false,
    arrangedAt: order.arrangedAt ?? null,
    paidOnline: order.paidOnline ?? false,
    items: order.items.map((item) => ({
      ...item,
      stickerQuotation: item.stickerQuotation ?? null,
    })),
  }
}

export type OrdersQueryParams = {
  page: number
  pageSize: number
  search: string
  status: string
  paymentStatus: string
  category: string
  createdBy: string
  dateFrom: string
  dateTo: string
  sortBy: string
  sortDir: "asc" | "desc"
  channel: string
  hasOr: string
  /** "" (any) | "true" | "false" */
  arranged: string
}

export const DEFAULT_ORDERS_PARAMS: OrdersQueryParams = {
  page: 1,
  pageSize: 10,
  search: "",
  status: "",
  paymentStatus: "",
  category: "",
  createdBy: "",
  dateFrom: "",
  dateTo: "",
  sortBy: "created_at",
  sortDir: "desc",
  channel: "",
  hasOr: "",
  arranged: "",
}

export type OrdersListResponse = {
  items: Order[]
  total: number
  page: number
  pageSize: number
}

// One customer aggregated server-side over the ranking window (see CUSTOMER_RANKING_WINDOW_DAYS
// on the server) — powers the order form's customer combobox suggestions, top-5 badge, and
// auto-fill of Phone + shipping fields from the customer's most recent order.
export type CustomerRanking = {
  customerName: string
  customerPhone: string
  shippingAddress: ShippingAddress | null
  totalSpent: number
  orderCount: number
}

type CustomerRankingResponse = {
  customers: CustomerRanking[]
  windowDays: number
}

/** Customers matching `query` across all order history (any status, any date) — for the order
 * form's Customer Name suggestions. Not cached in Redux: each keystroke (debounced) asks the
 * server so customers created moments ago are included. Totals are all-time. */
export async function searchCustomers(query: string, signal?: AbortSignal): Promise<CustomerRanking[]> {
  const { data } = await apiClient.get<{ customers: CustomerRanking[] }>("/orders/customers/search", {
    params: { q: query },
    signal,
  })
  return data.customers
}

export const fetchOrdersThunk = createAsyncThunk<
  OrdersListResponse,
  OrdersQueryParams,
  { rejectValue: string; state: RootState }
>("orders/fetchAll", async (params, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<OrdersListResponse>("/orders", {
      params: {
        page: params.page,
        pageSize: params.pageSize,
        search: params.search || undefined,
        status: params.status || undefined,
        paymentStatus: params.paymentStatus || undefined,
        category: params.category || undefined,
        createdBy: params.createdBy || undefined,
        dateFrom: params.dateFrom || undefined,
        dateTo: params.dateTo || undefined,
        sortBy: params.sortBy,
        sortDir: params.sortDir,
        channel: params.channel || undefined,
        hasOr: params.hasOr || undefined,
        arranged: params.arranged || undefined,
      },
    })
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const fetchOrderByIdThunk = createAsyncThunk<Order, string, { rejectValue: string }>(
  "orders/fetchById",
  async (id, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<Order>(`/orders/${id}`)
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

export type OrderActivityAction =
  | "created"
  | "edited"
  | "arranged"
  | "unarranged"
  | "or_request"
  | "spx_import"
  | "commission_released"
  | "commission_unreleased"
  | "status_renamed"
  | "deleted"
  | "restored"

/** One changed value: `field` is a dotted path (`payment.status`), or `item` for a line item
 * (from/to = the line's summary; null side = added/removed; `detail` = what changed on it). */
export type OrderActivityChange = {
  field: string
  from: unknown
  to: unknown
  label?: string
  detail?: { field: string; from: unknown; to: unknown }[]
}

export type OrderActivityEntry = {
  at: string
  /** User id; null = online shop / system. */
  by: string | null
  byName: string
  action: OrderActivityAction
  changes?: OrderActivityChange[]
  note?: string
}

/** GET /orders/:id/activity — newest first; `users` names the user ids that appear as values. */
export type OrderActivity = {
  entries: OrderActivityEntry[]
  users: Record<string, string>
}

export const fetchOrderActivityThunk = createAsyncThunk<
  OrderActivity,
  { orderId: string; key: string },
  { rejectValue: string }
>("orders/fetchActivity", async ({ orderId }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<OrderActivity>(`/orders/${orderId}/activity`)
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const HOT_PRODUCT_TOP_N = 5
export const HOT_PRODUCT_MIN_ORDER_COUNT = 2

// Ranks products by how many of the latest 100 orders they appear in (breadth of demand,
// not summed quantity, so one bulk order doesn't outrank genuinely repeat-ordered products).
function computeHotProductIds(orders: Order[]): string[] {
  const counts = new Map<string, number>()
  for (const order of orders) {
    for (const item of order.items) {
      if (!item.productId) continue
      counts.set(item.productId, (counts.get(item.productId) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= HOT_PRODUCT_MIN_ORDER_COUNT)
    .sort((a, b) => b[1] - a[1])
    .slice(0, HOT_PRODUCT_TOP_N)
    .map(([productId]) => productId)
}

export const fetchRecentOrdersForRankingThunk = createAsyncThunk<
  Order[],
  void,
  { rejectValue: string; state: RootState }
>(
  "orders/fetchRecentForRanking",
  async (_arg, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<OrdersListResponse>("/orders", {
        params: { limit: 100, sortBy: "created_at", sortDir: "desc" },
      })
      return data.items
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  },
  {
    condition: (_arg, { getState }) => getState().orders.rankingStatus === "idle",
  }
)

/** One order as the dashboard sales chart needs it — only the fields it sums and groups by. */
export type SalesPoint = {
  id: string
  createdAt: string
  createdBy: string | null
  status: OrderStatus
  total: number
  payment: Pick<Payment, "status" | "balance">
}

type SalesPointsArgs = { dateFrom: string; dateTo: string; createdBy?: string }

function salesPointsKey({ dateFrom, dateTo, createdBy }: SalesPointsArgs): string {
  return `${dateFrom}|${dateTo}|${createdBy ?? ""}`
}

/** Every order created within ["dateFrom","dateTo"] (both inclusive, "yyyy-MM-dd"), slimmed to
 * `SalesPoint`s by the server's /orders/sales-points — for the dashboard sales chart. `createdBy`
 * narrows it to one user's orders server-side (staff see only their own). Skipped when the same
 * range already loaded; an order write clears that (`markOrdersChanged`) so the chart refetches. */
export const fetchSalesOrdersThunk = createAsyncThunk<
  SalesPoint[],
  SalesPointsArgs,
  { rejectValue: string; state: RootState }
>(
  "orders/fetchSales",
  async ({ dateFrom, dateTo, createdBy }, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<{ items: SalesPoint[] }>("/orders/sales-points", {
        params: { dateFrom, dateTo, createdBy: createdBy || undefined },
      })
      return data.items
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  },
  {
    condition: (args, { getState }) => {
      const { salesKey, salesStatus } = getState().orders
      const key = salesPointsKey(args)
      // Same range already loaded or loading — nothing to do.
      return !(salesKey === key && (salesStatus === "succeeded" || salesStatus === "loading"))
    },
  }
)

export const fetchTopCustomersThunk = createAsyncThunk<
  CustomerRankingResponse,
  void,
  { rejectValue: string; state: RootState }
>(
  "orders/fetchTopCustomers",
  async (_arg, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<CustomerRankingResponse>("/orders/customers/top")
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  },
  {
    condition: (_arg, { getState }) => getState().orders.customerRankingStatus === "idle",
  }
)

/** How long orders have been waiting in one status — `oldestAt` is when that status's
 * longest-waiting order entered it. */
export type StatusAging = {
  oldestAt: string | null
  over3d: number
  over7d: number
}

/** Partially paid orders (deposit taken, balance still owed) — the Orders page follow-up banner.
 * Age is from created_at (there's no payment timestamp). */
export type PartialPaymentsSummary = {
  count: number
  balance: number
  oldestAt: string | null
  over7d: number
  /** The subset already in "To Pack" — ready to ship but still owing a balance. Optional so an
   * older server still works; the banner then hides that callout. */
  toPack?: PartialToPackSummary
}

export type PartialToPackSummary = {
  count: number
  balance: number
  oldestAt: string | null
  /** The "To Pack" status key (found by label on the server) — what the Orders list filters by. */
  statusKey: string
}

export type OrderStats = {
  /** Optional so an older server still works; the banner then falls back to the count alone. */
  partialPayments?: PartialPaymentsSummary
  /** Orders created since midnight Philippine time (any status). Optional so an older server
   * still works; the sidebar badge then hides. */
  createdToday?: number
  byStatus: Record<string, number>
  /** Optional so an older server without aging support still works; the status tiles simply
   * hide their late chips when this is absent. */
  agingByStatus?: Record<string, StatusAging>
  byPaymentStatus: Record<string, number>
  byChannel: Record<string, number>
  outstandingBalance: number
  totalOrders: number
}

/** One active order that has waited 3+ days in its current stage (oldest first) — the dashboard's
 * "Needs attention" list. `waitingSince` is when it entered that stage (or was created). */
export type NeedsAttentionOrder = {
  id: string
  orderNumber: string
  customerName: string
  status: OrderStatus
  waitingSince: string
}

export const fetchNeedsAttentionThunk = createAsyncThunk<
  NeedsAttentionOrder[],
  void,
  { rejectValue: string; state: RootState }
>(
  "orders/fetchNeedsAttention",
  async (_arg, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<{ items: NeedsAttentionOrder[] }>("/orders/needs-attention")
      return data.items
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  },
  {
    condition: (_arg, { getState }) => getState().orders.needsAttentionStatus === "idle",
  }
)

/** Whole-dataset order KPI aggregates (status/payment/channel counts, outstanding AR) —
 * powers the sidebar badges and the dashboard's status tiles, payments and breakdown cards without the last-100-orders cap
 * that `fetchRecentOrdersForRankingThunk` is subject to. */
export const fetchOrderStatsThunk = createAsyncThunk<
  OrderStats,
  void,
  { rejectValue: string; state: RootState }
>(
  "orders/fetchStats",
  async (_arg, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.get<OrderStats>("/orders/stats")
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  },
  {
    condition: (_arg, { getState }) => getState().orders.orderStatsStatus === "idle",
  }
)

type DashboardSummaryResponse = {
  stats: OrderStats
  recentOrders: Order[]
  customers: CustomerRanking[]
  windowDays: number
  /** Absent on a server that predates the Needs attention list. */
  needsAttention?: NeedsAttentionOrder[]
}

/** Combines the three "fetch once per session" dashboard queries (stats, last-100-orders
 * ranking sample, top customers) into one request — used by the Dashboard's manual refresh
 * button, which previously fired fetchOrderStatsThunk/fetchRecentOrdersForRankingThunk/
 * fetchTopCustomersThunk as three separate requests via Promise.all. Its reducer cases below
 * update the exact same state fields those three thunks do, so anything reading orderStats/
 * recentOrders/hotProductIds/customerRankings doesn't need to know which path populated them. */
export const fetchDashboardSummaryThunk = createAsyncThunk<
  DashboardSummaryResponse,
  void,
  { rejectValue: string }
>("orders/fetchDashboardSummary", async (_arg, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.get<DashboardSummaryResponse>("/orders/dashboard-summary")
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

// Unlike products, order items don't need their ids stripped before POSTing: the
// server always force-regenerates item ids on create, and reuses client-supplied
// item ids on update — which is exactly what's wanted so an edited item is upserted
// in place rather than deleted and recreated.
export const createOrderThunk = createAsyncThunk<Order, OrderInput, { rejectValue: string }>(
  "orders/create",
  async (input, { rejectWithValue }) => {
    try {
      const { data } = await apiClient.post<Order>("/orders", input)
      return data
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

export const updateOrderThunk = createAsyncThunk<
  Order,
  { id: string; changes: OrderUpdateInput },
  { rejectValue: string }
>("orders/update", async ({ id, changes }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.put<Order>(`/orders/${id}`, changes)
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const saveOrRequestThunk = createAsyncThunk<
  Order,
  { id: string; input: OrRequestInput },
  { rejectValue: string }
>("orders/saveOrRequest", async ({ id, input }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.put<Order>(`/orders/${id}/or-request`, input)
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

export const setOrderArrangedThunk = createAsyncThunk<
  Order,
  { id: string; arranged: boolean },
  { rejectValue: string }
>("orders/setArranged", async ({ id, arranged }, { rejectWithValue }) => {
  try {
    const { data } = await apiClient.put<Order>(`/orders/${id}/arranged`, { arranged })
    return data
  } catch (err) {
    return rejectWithValue(getErrorMessage(err))
  }
})

/** Moves the order to Trash (admins review it there); `reason` is required by the server. */
export const deleteOrderThunk = createAsyncThunk<string, { id: string; reason: string }, { rejectValue: string }>(
  "orders/delete",
  async ({ id, reason }, { rejectWithValue }) => {
    try {
      await apiClient.delete(`/orders/${id}`, { data: { reason } })
      return id
    } catch (err) {
      return rejectWithValue(getErrorMessage(err))
    }
  }
)

type OrdersState = {
  items: Order[]
  total: number
  status: "idle" | "loading" | "succeeded" | "failed"
  error: string | null
  latestRequestId: string | null
  params: OrdersQueryParams
  current: Order | null
  currentStatus: "idle" | "loading" | "succeeded" | "failed"
  currentError: string | null
  hotProductIds: string[]
  recentOrders: Order[]
  rankingStatus: "idle" | "loading" | "succeeded" | "failed"
  rankingError: string | null
  customerRankings: CustomerRanking[]
  /** How many days back the server ranks customers over (its CUSTOMER_RANKING_WINDOW_DAYS);
   * null until the first ranking fetch lands. */
  customerRankingWindowDays: number | null
  customerRankingStatus: "idle" | "loading" | "succeeded" | "failed"
  customerRankingError: string | null
  orderStats: OrderStats | null
  orderStatsStatus: "idle" | "loading" | "succeeded" | "failed"
  orderStatsError: string | null
  needsAttention: NeedsAttentionOrder[]
  needsAttentionStatus: "idle" | "loading" | "succeeded" | "failed"
  needsAttentionError: string | null
  salesOrders: SalesPoint[]
  salesStatus: "idle" | "loading" | "succeeded" | "failed"
  salesError: string | null
  salesLatestRequestId: string | null
  /** Which range `salesOrders` holds (or is loading); null after an order write, so it refetches. */
  salesKey: string | null
  /** The open order's activity log. `activityKey` = the order version it was loaded for. */
  activity: OrderActivity | null
  activityOrderId: string | null
  activityKey: string | null
  activityStatus: "idle" | "loading" | "succeeded" | "failed"
  activityLatestRequestId: string | null
}

const initialState: OrdersState = {
  items: [],
  total: 0,
  status: "idle",
  error: null,
  latestRequestId: null,
  params: DEFAULT_ORDERS_PARAMS,
  current: null,
  currentStatus: "idle",
  currentError: null,
  hotProductIds: [],
  recentOrders: [],
  rankingStatus: "idle",
  rankingError: null,
  customerRankings: [],
  customerRankingWindowDays: null,
  customerRankingStatus: "idle",
  customerRankingError: null,
  orderStats: null,
  orderStatsStatus: "idle",
  orderStatsError: null,
  needsAttention: [],
  needsAttentionStatus: "idle",
  needsAttentionError: null,
  salesOrders: [],
  salesStatus: "idle",
  salesError: null,
  salesLatestRequestId: null,
  salesKey: null,
  activity: null,
  activityOrderId: null,
  activityKey: null,
  activityStatus: "idle",
  activityLatestRequestId: null,
}

const ordersSlice = createSlice({
  name: "orders",
  initialState,
  reducers: {
    setOrdersParams(state, action: PayloadAction<Partial<OrdersQueryParams>>) {
      state.params = { ...state.params, ...action.payload }
    },
    /** Resets the three "fetch once per session" dashboard query statuses back to "idle" so their
     * thunks' `condition` (which skips re-fetching once a status leaves "idle") allows a re-fetch —
     * for the Dashboard page's manual refresh button. */
    markDashboardStale(state) {
      state.orderStatsStatus = "idle"
      state.needsAttentionStatus = "idle"
      state.rankingStatus = "idle"
      state.customerRankingStatus = "idle"
      state.salesKey = null
    },
    /** After an order is created, edited or deleted: marks stale only what an edit can change —
     * the stats (counts, balances), top customers and the sales chart. The last-100-orders sample
     * (Hot products / Recent orders) is left alone; it refreshes with the Dashboard's Refresh. */
    markOrdersChanged(state) {
      state.orderStatsStatus = "idle"
      state.needsAttentionStatus = "idle"
      state.customerRankingStatus = "idle"
      state.salesKey = null
    },
  },
  extraReducers(builder) {
    builder
      .addCase(fetchOrdersThunk.pending, (state, action) => {
        state.status = "loading"
        state.error = null
        state.latestRequestId = action.meta.requestId
      })
      .addCase(fetchOrdersThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestRequestId) return
        state.status = "succeeded"
        state.items = action.payload.items.map(normalizeOrder)
        state.total = action.payload.total
      })
      .addCase(fetchOrdersThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestRequestId) return
        state.status = "failed"
        state.error = action.payload ?? "Failed to load orders."
      })
      .addCase(fetchOrderByIdThunk.pending, (state) => {
        state.currentStatus = "loading"
        state.currentError = null
      })
      .addCase(fetchOrderByIdThunk.fulfilled, (state, action: PayloadAction<Order>) => {
        state.currentStatus = "succeeded"
        state.current = normalizeOrder(action.payload)
      })
      .addCase(fetchOrderByIdThunk.rejected, (state, action) => {
        state.currentStatus = "failed"
        state.currentError = action.payload ?? "Failed to load order."
      })
      .addCase(createOrderThunk.fulfilled, (state, action: PayloadAction<Order>) => {
        state.current = normalizeOrder(action.payload)
      })
      .addCase(updateOrderThunk.fulfilled, (state, action: PayloadAction<Order>) => {
        const normalized = normalizeOrder(action.payload)
        if (state.current?.id === action.payload.id) {
          state.current = normalized
        }
        const idx = state.items.findIndex((order) => order.id === action.payload.id)
        if (idx !== -1) {
          state.items[idx] = normalized
        }
      })
      .addCase(saveOrRequestThunk.fulfilled, (state, action: PayloadAction<Order>) => {
        const normalized = normalizeOrder(action.payload)
        if (state.current?.id === action.payload.id) {
          state.current = normalized
        }
        const idx = state.items.findIndex((order) => order.id === action.payload.id)
        if (idx !== -1) {
          state.items[idx] = normalized
        }
      })
      .addCase(setOrderArrangedThunk.fulfilled, (state, action: PayloadAction<Order>) => {
        const normalized = normalizeOrder(action.payload)
        if (state.current?.id === action.payload.id) {
          state.current = normalized
        }
        const idx = state.items.findIndex((order) => order.id === action.payload.id)
        if (idx !== -1) {
          state.items[idx] = normalized
        }
      })
      .addCase(deleteOrderThunk.fulfilled, (state, action: PayloadAction<string>) => {
        if (state.current?.id === action.payload) {
          state.current = null
        }
      })
      .addCase(fetchRecentOrdersForRankingThunk.pending, (state) => {
        state.rankingStatus = "loading"
        state.rankingError = null
      })
      .addCase(fetchRecentOrdersForRankingThunk.fulfilled, (state, action: PayloadAction<Order[]>) => {
        state.rankingStatus = "succeeded"
        state.hotProductIds = computeHotProductIds(action.payload)
        state.recentOrders = action.payload.map(normalizeOrder)
      })
      .addCase(fetchRecentOrdersForRankingThunk.rejected, (state, action) => {
        state.rankingStatus = "failed"
        state.rankingError = action.payload ?? "Failed to load product rankings."
      })
      .addCase(fetchTopCustomersThunk.pending, (state) => {
        state.customerRankingStatus = "loading"
        state.customerRankingError = null
      })
      .addCase(fetchTopCustomersThunk.fulfilled, (state, action: PayloadAction<CustomerRankingResponse>) => {
        state.customerRankingStatus = "succeeded"
        state.customerRankings = action.payload.customers
        state.customerRankingWindowDays = action.payload.windowDays
      })
      .addCase(fetchTopCustomersThunk.rejected, (state, action) => {
        state.customerRankingStatus = "failed"
        state.customerRankingError = action.payload ?? "Failed to load customer rankings."
      })
      .addCase(fetchOrderStatsThunk.pending, (state) => {
        state.orderStatsStatus = "loading"
        state.orderStatsError = null
      })
      .addCase(fetchOrderStatsThunk.fulfilled, (state, action: PayloadAction<OrderStats>) => {
        state.orderStatsStatus = "succeeded"
        state.orderStats = action.payload
      })
      .addCase(fetchOrderStatsThunk.rejected, (state, action) => {
        state.orderStatsStatus = "failed"
        state.orderStatsError = action.payload ?? "Failed to load order stats."
      })
      .addCase(fetchNeedsAttentionThunk.pending, (state) => {
        state.needsAttentionStatus = "loading"
        state.needsAttentionError = null
      })
      .addCase(fetchNeedsAttentionThunk.fulfilled, (state, action: PayloadAction<NeedsAttentionOrder[]>) => {
        state.needsAttentionStatus = "succeeded"
        state.needsAttention = action.payload
      })
      .addCase(fetchNeedsAttentionThunk.rejected, (state, action) => {
        state.needsAttentionStatus = "failed"
        state.needsAttentionError = action.payload ?? "Failed to load orders needing attention."
      })
      .addCase(fetchDashboardSummaryThunk.pending, (state) => {
        state.orderStatsStatus = "loading"
        state.orderStatsError = null
        state.rankingStatus = "loading"
        state.rankingError = null
        state.customerRankingStatus = "loading"
        state.customerRankingError = null
      })
      .addCase(fetchDashboardSummaryThunk.fulfilled, (state, action: PayloadAction<DashboardSummaryResponse>) => {
        state.orderStatsStatus = "succeeded"
        state.orderStats = action.payload.stats
        state.rankingStatus = "succeeded"
        state.hotProductIds = computeHotProductIds(action.payload.recentOrders)
        state.recentOrders = action.payload.recentOrders.map(normalizeOrder)
        state.customerRankingStatus = "succeeded"
        state.customerRankings = action.payload.customers
        state.customerRankingWindowDays = action.payload.windowDays
        // An older server leaves it out: mark it idle so the list fetches it on its own.
        if (action.payload.needsAttention) {
          state.needsAttentionStatus = "succeeded"
          state.needsAttention = action.payload.needsAttention
        } else {
          state.needsAttentionStatus = "idle"
        }
      })
      .addCase(fetchDashboardSummaryThunk.rejected, (state, action) => {
        state.orderStatsStatus = "failed"
        state.orderStatsError = action.payload ?? "Failed to refresh dashboard."
        state.rankingStatus = "failed"
        state.rankingError = action.payload ?? "Failed to refresh dashboard."
        state.customerRankingStatus = "failed"
        state.customerRankingError = action.payload ?? "Failed to refresh dashboard."
      })
      .addCase(fetchSalesOrdersThunk.pending, (state, action) => {
        state.salesStatus = "loading"
        state.salesError = null
        state.salesLatestRequestId = action.meta.requestId
        state.salesKey = salesPointsKey(action.meta.arg)
      })
      .addCase(fetchSalesOrdersThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.salesLatestRequestId) return
        state.salesStatus = "succeeded"
        state.salesOrders = action.payload
      })
      .addCase(fetchSalesOrdersThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.salesLatestRequestId) return
        state.salesStatus = "failed"
        state.salesError = action.payload ?? "Failed to load sales data."
        state.salesKey = null
      })
      .addCase(fetchOrderActivityThunk.pending, (state, action) => {
        // Another order's log is dropped right away; the same order's stays shown while refreshing.
        if (state.activityOrderId !== action.meta.arg.orderId) state.activity = null
        state.activityOrderId = action.meta.arg.orderId
        state.activityKey = action.meta.arg.key
        state.activityStatus = "loading"
        state.activityLatestRequestId = action.meta.requestId
      })
      .addCase(fetchOrderActivityThunk.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.activityLatestRequestId) return
        state.activityStatus = "succeeded"
        state.activity = action.payload
      })
      .addCase(fetchOrderActivityThunk.rejected, (state, action) => {
        if (action.meta.requestId !== state.activityLatestRequestId) return
        state.activityStatus = "failed"
        state.activityKey = null
      })
  },
})

export const { setOrdersParams, markDashboardStale, markOrdersChanged } = ordersSlice.actions
export default ordersSlice.reducer
export type { OrdersState }

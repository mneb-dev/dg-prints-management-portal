import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { useAppDispatch, useAppSelector } from "@/lib/hooks"
import { useDebouncedValue } from "@/lib/use-debounced-value"
import {
  createOrderThunk,
  DEFAULT_ORDERS_PARAMS,
  deleteOrderThunk,
  fetchDashboardSummaryThunk,
  fetchOrderActivityThunk,
  fetchOrderByIdThunk,
  fetchNeedsAttentionThunk,
  fetchOrderStatsThunk,
  fetchOrdersThunk,
  fetchRecentOrdersForRankingThunk,
  fetchSalesOrdersThunk,
  fetchTopCustomersThunk,
  markDashboardStale,
  markOrdersChanged,
  searchCustomers,
  saveOrRequestThunk,
  setOrderArrangedThunk,
  setOrdersParams,
  updateOrderThunk,
} from "@/lib/orders-slice"
import type {
  CustomerRanking,
  Order,
  OrderInput,
  OrderStatus,
  OrdersQueryParams,
  OrderUpdateInput,
  OrRequestInput,
  Payment,
} from "@/lib/orders-slice"
import { useWithoutPendingDeletes } from "@/lib/undo-delete"

export {
  DEFAULT_ORDERS_PARAMS,
  HOT_PRODUCT_MIN_ORDER_COUNT,
  HOT_PRODUCT_TOP_N,
  PAYMENT_STATUSES,
} from "@/lib/orders-slice"
export {
  CURING_STATUS_NAME,
  ORDER_TERMINAL_STATUSES,
  canEditOrderMetadata,
  formatCuringDuration,
  getCategoryStatusFlowOptions,
  getOrderStatusOptions,
  getOrderWorkflowStatuses,
  getStatusFlowForCategory,
  isReleaseLockedForRole,
  isTerminalStatus,
} from "@/lib/order-status"
export type {
  CustomerRanking,
  Order,
  OrderActivity,
  OrderActivityAction,
  OrderActivityChange,
  OrderActivityEntry,
  OrderAdminEditableFields,
  OrderChannel,
  OrderInput,
  OrderItem,
  NeedsAttentionOrder,
  OrderItemPricing,
  OrderStats,
  OrderStatus,
  OrdersQueryParams,
  OrderUpdateInput,
  OrRequest,
  OrRequestInput,
  PartialPaymentsSummary,
  PartialToPackSummary,
  Payment,
  PaymentMethod,
  PaymentStatus,
  SalesPoint,
  ShippingAddress,
  ShippingAddressParts,
} from "@/lib/orders-slice"

/** The parts of an order the money helpers read — a full `Order` or a sales-chart `SalesPoint`. */
type OrderAmounts = { total: number; payment: Pick<Payment, "status" | "balance"> }

/** What's still owed on an order — 0 for statuses that can't carry a balance (paid/refunded).
 * Shared by the Orders table and the dashboard's Recent orders "₱X due" line. */
export function getAmountDue(order: OrderAmounts): number {
  const { status, balance } = order.payment
  return status === "paid" || status === "refunded" ? 0 : Math.max(0, balance)
}

/** Money actually collected on an order: the full total once paid, only the deposit while partially
 *  paid, nothing while unpaid or after a refund. Mirrors getAmountDue so the two always add up. */
export function getAmountCollected(order: OrderAmounts): number {
  const { status } = order.payment
  if (status === "unpaid" || status === "refunded") return 0
  return Math.max(order.total - getAmountDue(order), 0)
}

/** Channel the server stamps on orders placed through the online shop's checkout. */
export const ONLINE_SHOP_CHANNEL = "Online shop"

/** Who to credit for "Created by" / "Updated by": the staff member's name, "Online shop" for a
 *  shop order no staff member has touched yet, otherwise "Unknown user". */
export function actorLabel(name: string, order: Pick<Order, "channel">): string {
  if (name) return name
  return order.channel === ONLINE_SHOP_CHANNEL ? "Online shop" : "Unknown user"
}

/** Paginated Orders list — for the Orders list page only. Refetches whenever `params` changes. */
export function useOrders() {
  const orders = useAppSelector((state) => state.orders.items)
  const total = useAppSelector((state) => state.orders.total)
  const params = useAppSelector((state) => state.orders.params)
  const status = useAppSelector((state) => state.orders.status)
  const error = useAppSelector((state) => state.orders.error)
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(fetchOrdersThunk(params))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    dispatch,
    params.page,
    params.pageSize,
    params.search,
    params.status,
    params.paymentStatus,
    params.category,
    params.createdBy,
    params.dateFrom,
    params.dateTo,
    params.sortBy,
    params.sortDir,
    params.channel,
    params.hasOr,
    params.arranged,
  ])

  function setParams(patch: Partial<OrdersQueryParams>) {
    dispatch(setOrdersParams(patch))
  }

  function refetch() {
    dispatch(fetchOrdersThunk(params))
  }

  const visibleOrders = useWithoutPendingDeletes(orders, "order")

  return {
    orders: visibleOrders,
    total,
    params,
    setParams,
    refetch,
    isLoading: status === "idle" || (status === "loading" && orders.length === 0),
    isFetching: status === "loading" && orders.length > 0,
    isError: status === "failed",
    error,
  }
}

/** Top "hot" product ids from the latest 100 orders, fetched once per session — for the order-form product picker's hot badge. */
export function useHotProductIds() {
  const hotProductIds = useAppSelector((state) => state.orders.hotProductIds)
  const status = useAppSelector((state) => state.orders.rankingStatus)
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(fetchRecentOrdersForRankingThunk())
  }, [dispatch])

  return { hotProductIds, isLoading: status === "loading" || status === "idle" }
}

/** The latest 100 orders, fetched once per session (shared with `useHotProductIds`) — for dashboard
 * widgets that need real recent-order data. Scoped to the last 100 orders, not the full history. */
export function useRecentOrders() {
  const recentOrders = useAppSelector((state) => state.orders.recentOrders)
  const status = useAppSelector((state) => state.orders.rankingStatus)
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(fetchRecentOrdersForRankingThunk())
  }, [dispatch])

  return {
    recentOrders,
    isLoading: status === "loading" || status === "idle",
    isError: status === "failed",
  }
}

/** Every order created within ["dateFrom","dateTo"] (both inclusive, "yyyy-MM-dd"), as slim
 * `SalesPoint`s — for the dashboard sales chart, which needs a complete date-scoped total rather
 * than `useRecentOrders()`'s unscoped last-100-orders sample. `createdBy` limits it to one user's
 * orders (filtered server-side). Cached: coming back to the Dashboard doesn't refetch the same
 * range; an order write or the Dashboard's Refresh clears it. Pass `""` for the dates to skip. */
export function useSalesOrders(dateFrom: string, dateTo: string, createdBy?: string) {
  const salesOrders = useAppSelector((state) => state.orders.salesOrders)
  const status = useAppSelector((state) => state.orders.salesStatus)
  // Re-runs the effect when a write clears the cache key; the thunk's condition skips it otherwise.
  const salesKey = useAppSelector((state) => state.orders.salesKey)
  const dispatch = useAppDispatch()

  useEffect(() => {
    if (!dateFrom || !dateTo) return
    dispatch(fetchSalesOrdersThunk({ dateFrom, dateTo, createdBy }))
  }, [dispatch, dateFrom, dateTo, createdBy, salesKey])

  return {
    salesOrders,
    isLoading: status === "loading" || status === "idle",
    isError: status === "failed",
  }
}

/** Whole-dataset order KPI aggregates (status/payment/channel counts, outstanding AR),
 * fetched once per session (and again after an order write) — for the sidebar badges and dashboard cards that need true totals rather
 * than a last-100-orders sample. See `useRecentOrders()` for cards that need real row data. */
export function useOrderStats() {
  const stats = useAppSelector((state) => state.orders.orderStats)
  const status = useAppSelector((state) => state.orders.orderStatsStatus)
  const dispatch = useAppDispatch()

  // Re-runs when `status` changes so a long-lived consumer (the sidebar's Orders badge) refetches
  // after `markDashboardStale` resets it to "idle" — the thunk's `condition` only fires while
  // idle, so this never double-fetches.
  useEffect(() => {
    dispatch(fetchOrderStatsThunk())
  }, [dispatch, status])

  return {
    stats,
    isLoading: status === "loading" || status === "idle",
    isError: status === "failed",
  }
}

/** Active orders waiting 3+ days in their stage, oldest first (max 8) — the dashboard's Needs
 * attention list. Refetches after an order write or the Dashboard's Refresh, like the stats. */
export function useNeedsAttention() {
  const orders = useAppSelector((state) => state.orders.needsAttention)
  const status = useAppSelector((state) => state.orders.needsAttentionStatus)
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(fetchNeedsAttentionThunk())
  }, [dispatch, status])

  return {
    orders,
    isLoading: status === "loading" || status === "idle",
    isError: status === "failed",
  }
}

/** Customer names ranked by total amount spent within the server's ranking window, fetched once per
 * session — for the order form's customer combobox suggestions, its top-5 "Top" badge, and
 * auto-filling Phone/shipping fields (via `customerDetailsByName`) when a suggestion is picked. */
export function useCustomerRankings() {
  const rankings = useAppSelector((state) => state.orders.customerRankings)
  const status = useAppSelector((state) => state.orders.customerRankingStatus)
  const windowDays = useAppSelector((state) => state.orders.customerRankingWindowDays)
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(fetchTopCustomersThunk())
  }, [dispatch])

  const customerNames = useMemo(() => rankings.map((ranking) => ranking.customerName), [rankings])
  const topCustomerNames = useMemo(
    () => new Set(rankings.slice(0, 5).map((ranking) => ranking.customerName)),
    [rankings]
  )
  const customerDetailsByName = useMemo(
    () => new Map(rankings.map((ranking) => [ranking.customerName, ranking])),
    [rankings]
  )

  return {
    customerNames,
    topCustomerNames,
    customerDetailsByName,
    /** Days the ranking covers (server's CUSTOMER_RANKING_WINDOW_DAYS); null until loaded. */
    windowDays,
    isLoading: status === "loading" || status === "idle",
  }
}

function customerKey(name: string) {
  return name.trim().toLowerCase()
}

/** Server-side customer search over all order history (any status, any date) for the order
 * form's Customer Name suggestions — unlike `useCustomerRankings`, which only covers paid orders
 * in the ranking window. Debounced; stale responses are dropped. `findCustomer` feeds the
 * auto-fill of Phone/shipping on pick and the "Returning customer" hint. */
export function useCustomerSearch(query: string) {
  const debouncedQuery = useDebouncedValue(query.trim(), 250)
  const [customers, setCustomers] = useState<CustomerRanking[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    setIsLoading(true)
    searchCustomers(debouncedQuery, controller.signal)
      .then((items) => setCustomers(items))
      .catch(() => {
        // Aborted or failed — keep the previous suggestions; the field still accepts free text.
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [debouncedQuery])

  const customerNames = useMemo(() => customers.map((customer) => customer.customerName), [customers])
  // Keyed case-insensitively, matching how the server groups names (lower(trim(name))).
  const customerDetailsByKey = useMemo(
    () => new Map(customers.map((customer) => [customerKey(customer.customerName), customer])),
    [customers]
  )

  return {
    customerNames,
    findCustomer: (name: string) => customerDetailsByKey.get(customerKey(name)) ?? null,
    /** True while typing hasn't settled yet or a request is in flight. */
    isLoading: isLoading || debouncedQuery !== query.trim(),
  }
}

/** Re-runs the three "fetch once per session" dashboard queries (stats, recent-order ranking,
 * top customers) together — for the Dashboard page's manual refresh button. */
export function useDashboardRefresh() {
  const dispatch = useAppDispatch()
  const [isRefreshing, setIsRefreshing] = useState(false)

  async function refresh() {
    setIsRefreshing(true)
    dispatch(markDashboardStale())
    try {
      await dispatch(fetchDashboardSummaryThunk()).unwrap()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to refresh dashboard.")
    } finally {
      setIsRefreshing(false)
    }
  }

  return { refresh, isRefreshing }
}

/** Fetches a single order by id — for the Order detail/edit pages. */
/** The order's activity log (newest first). Refetches whenever the order's saved version changes
 * (an edit, arranged toggle or OR request), so the timeline follows writes made from the view. */
export function useOrderActivity(order: Order | undefined) {
  const dispatch = useAppDispatch()
  const activity = useAppSelector((state) => state.orders.activity)
  const activityOrderId = useAppSelector((state) => state.orders.activityOrderId)
  const activityKey = useAppSelector((state) => state.orders.activityKey)
  const status = useAppSelector((state) => state.orders.activityStatus)

  const orderId = order?.id
  const key = order
    ? [order.id, order.updatedAt, order.arrangedAt ?? "", order.orRequest?.updatedAt ?? ""].join("|")
    : null

  useEffect(() => {
    if (!orderId || !key || key === activityKey) return
    dispatch(fetchOrderActivityThunk({ orderId, key }))
    // activityKey is read only to skip a refetch another mounted view already started.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, orderId, key])

  const forThisOrder = activityOrderId === orderId
  return {
    activity: forThisOrder ? activity : null,
    isLoading: !forThisOrder || (status === "loading" && !activity),
    isError: forThisOrder && status === "failed",
  }
}

export function useOrder(id: string | undefined) {
  const dispatch = useAppDispatch()
  const order = useAppSelector((state) => state.orders.current)
  const status = useAppSelector((state) => state.orders.currentStatus)
  const error = useAppSelector((state) => state.orders.currentError)

  useEffect(() => {
    if (id) dispatch(fetchOrderByIdThunk(id))
  }, [dispatch, id])

  return {
    order: order?.id === id ? order : undefined,
    isLoading: status === "loading" || status === "idle",
    isError: status === "failed",
    error,
  }
}

/** Order create/update/delete only — no list fetch. For forms and dialogs. */
export function useOrderActions() {
  const dispatch = useAppDispatch()

  // After a write: refresh what an order change affects — the stats (sidebar badge, dashboard
  // counts/balances; refetched by the always-mounted useOrderStats), the cached customer ranking
  // (used to auto-fill the order form, so picking the same customer later doesn't fill stale
  // contact info) and the sales chart (refetched next time it's shown). The last-100-orders sample
  // isn't refetched on every edit — it refreshes with the Dashboard's Refresh button.
  function refreshCustomerRankings() {
    dispatch(markOrdersChanged())
    dispatch(fetchTopCustomersThunk())
  }

  async function addOrder(input: OrderInput): Promise<Order> {
    const created = await dispatch(createOrderThunk(input)).unwrap()
    refreshCustomerRankings()
    return created
  }

  async function updateOrder(id: string, changes: OrderUpdateInput): Promise<Order> {
    const updated = await dispatch(updateOrderThunk({ id, changes })).unwrap()
    refreshCustomerRankings()
    return updated
  }

  async function setOrderStatus(id: string, status: OrderStatus): Promise<Order> {
    return updateOrder(id, { status })
  }

  /** Moves the order to Trash with the reason staff gave; an admin restores or purges it. */
  async function deleteOrder(id: string, reason: string): Promise<void> {
    await dispatch(deleteOrderThunk({ id, reason })).unwrap()
    refreshCustomerRankings()
  }

  async function saveOrRequest(id: string, input: OrRequestInput): Promise<Order> {
    return dispatch(saveOrRequestThunk({ id, input })).unwrap()
  }

  async function setOrderArranged(id: string, arranged: boolean): Promise<Order> {
    return dispatch(setOrderArrangedThunk({ id, arranged })).unwrap()
  }

  /** Sets the Orders list page's filter params ahead of navigating there — e.g. a dashboard
   * widget linking to "unpaid orders" first primes the filter, then the caller navigates to /orders. */
  function setOrdersFilter(patch: Partial<OrdersQueryParams>) {
    dispatch(setOrdersParams({ ...DEFAULT_ORDERS_PARAMS, ...patch }))
  }

  return { addOrder, updateOrder, setOrderStatus, deleteOrder, saveOrRequest, setOrderArranged, setOrdersFilter }
}

/** Shared optimistic-update + toast behavior for changing an order's status — used by the
 * order details page and the orders table's inline status menu so both surfaces fail/succeed
 * the same way. Returns whether the update succeeded so callers can roll back local state. */
export function useOrderStatusUpdate() {
  const { setOrderStatus } = useOrderActions()
  const [isUpdating, setIsUpdating] = useState(false)

  async function updateStatus(order: Order, status: OrderStatus): Promise<boolean> {
    setIsUpdating(true)
    try {
      await setOrderStatus(order.id, status)
      toast.success("Status updated.")
      return true
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to update status.")
      return false
    } finally {
      setIsUpdating(false)
    }
  }

  return { updateStatus, isUpdating }
}

/** Shared toast behavior for changing an order's payment — used by the orders table's inline
 * payment menu for updates that don't need a confirmation dialog first (see `RecordPaymentDialog`
 * for the `partially_paid`/method-unknown cases, which collect input before calling `updateOrder`
 * directly). */
export function usePaymentStatusUpdate() {
  const { updateOrder } = useOrderActions()
  const [isUpdating, setIsUpdating] = useState(false)

  async function updatePayment(order: Order, payment: Payment): Promise<boolean> {
    setIsUpdating(true)
    try {
      await updateOrder(order.id, { payment })
      toast.success("Payment updated.")
      return true
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to update payment.")
      return false
    } finally {
      setIsUpdating(false)
    }
  }

  return { updatePayment, isUpdating }
}

import { lazy, Suspense, useEffect, useState } from "react"
import { format, parseISO } from "date-fns"
import {
  ArrowUpDownIcon,
  FileSpreadsheetIcon,
  PlusIcon,
  ScanBarcodeIcon,
  SearchCheckIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  UserXIcon,
} from "lucide-react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { toast } from "sonner"

import { ArrangeOrderDialog } from "@/components/orders/arrange-order-dialog"
import { CancelOrderDialog } from "@/components/orders/cancel-order-dialog"
import { CheckOnlinePaymentDialog } from "@/components/orders/check-online-payment-dialog"
import { DeleteOrderDialog } from "@/components/orders/delete-order-dialog"
import { OrderDetailsSheet } from "@/components/orders/order-details-sheet"
import { OrderTable } from "@/components/orders/order-table"
import { PartialPaymentsBanner } from "@/components/orders/partial-payments-banner"
import { PAYMENT_STATUS_LABELS, PaymentStatusDot } from "@/components/orders/payment-status-badge"
import { RecordPaymentDialog } from "@/components/orders/record-payment-dialog"
import { RefundOrderDialog } from "@/components/orders/refund-order-dialog"
import { RequestOrDialog } from "@/components/orders/request-or-dialog"
import { ReturnOrderDialog } from "@/components/orders/return-order-dialog"
import { DateRangeFilter } from "@/components/date-range-filter"
import {
  ACTIVE_FILTER_TRIGGER_CLASS,
  ActiveFilterChips,
  FilterSearchInput,
  FilterToolbar,
  type ActiveFilter,
} from "@/components/filter-toolbar"
import { ResponsiveFilters } from "@/components/responsive-filters"
import { PageHeader } from "@/components/page-header"
import { PaginationBar } from "@/components/pagination-bar"
import { RefreshButton } from "@/components/refresh-button"
import { SortControl } from "@/components/sort-control"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useAuth } from "@/lib/auth"
import { useCategories } from "@/lib/categories"
import { SPX_ADMIN_CREATE_ORDER_URL } from "@/lib/clipboard"
import { useOrderChannels } from "@/lib/order-channels"
import { useTrashedOrdersCount } from "@/lib/order-trash"
import { useActiveOrderStatuses, useOrderStatusLookup } from "@/lib/order-statuses"
import { useClampPage } from "@/lib/pagination"
import { useDebouncedValue } from "@/lib/use-debounced-value"
import { cn } from "@/lib/utils"
import { useUserOptions } from "@/lib/users"
import {
  DEFAULT_ORDERS_PARAMS,
  PAYMENT_STATUSES,
  useOrderActions,
  useOrders,
  type Order,
  type OrRequestInput,
  type Payment,
  type PaymentStatus,
} from "@/lib/orders"
import { deleteWithUndo } from "@/lib/undo-delete"

// The SPX bulk tools (and the spreadsheet code they bring) load only when one is opened.
const SpxExportDialog = lazy(() =>
  import("@/components/orders/spx-export-dialog").then((module) => ({ default: module.SpxExportDialog }))
)
const SpxBookingsImportDialog = lazy(() =>
  import("@/components/orders/spx-bookings-import-dialog").then((module) => ({
    default: module.SpxBookingsImportDialog,
  }))
)

const ANY_STATUS = "All Statuses"
const ANY_PAYMENT_STATUS = "All Payment Statuses"
const ANY_CATEGORY = "All Categories"
const ANY_CREATED_BY = "All Creators"
const ANY_CHANNEL = "All Channels"
const ANY_OR = "Any OR Status"
const ANY_ARRANGED = "Any Shipment"

const SORT_OPTIONS = [
  { value: "created_at", label: "Date Created" },
  { value: "order_number", label: "Order #" },
  { value: "customer_name", label: "Customer" },
  { value: "total", label: "Total" },
  { value: "status_updated_at", label: "Status Updated" },
]

function StatusDot({ className }: { className?: string }) {
  return <span aria-hidden className={cn("size-2 shrink-0 translate-y-px rounded-full", className)} />
}

/** "Sep 1 – Sep 23, 2026", "From Sep 1, 2026" or "Until Sep 23, 2026" for the date-range chip. */
function formatDateRangeChip(from: string, to: string): string {
  const fmt = (value: string) => format(parseISO(value), "MMM d, yyyy")
  if (from && to) {
    const sameYear = from.slice(0, 4) === to.slice(0, 4)
    return `${format(parseISO(from), sameYear ? "MMM d" : "MMM d, yyyy")} – ${fmt(to)}`
  }
  return from ? `From ${fmt(from)}` : `Until ${fmt(to)}`
}

/** The Orders search box. Holds its own text so a keystroke only re-renders this input, not the
 * page and its table; the debounced value is committed to the list params. Remounted (by key)
 * with an empty `initialValue` to clear it. */
function OrdersSearchInput({
  initialValue,
  committedSearch,
  onCommit,
  disabled,
}: {
  initialValue: string
  committedSearch: string
  onCommit: (search: string) => void
  disabled: boolean
}) {
  const [value, setValue] = useState(initialValue)
  const debounced = useDebouncedValue(value, 400)

  useEffect(() => {
    if (debounced !== committedSearch) onCommit(debounced)
    // Only when the debounced text settles — committedSearch/onCommit change identity as a result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])

  return (
    <FilterSearchInput
      value={value}
      onChange={setValue}
      placeholder="Search order #, customer, shipping, notes..."
      disabled={disabled}
      className="sm:min-w-56"
    />
  )
}

export function OrdersPage() {
  const navigate = useNavigate()
  const { hasPermission, role, user } = useAuth()
  const canManage = hasPermission("manage_orders")
  // Export to SPX / Import SPX bookings are bulk shipping tools for admins only.
  const canUseSpxBulk = canManage && (role === "admin" || role === "superadmin")
  const isAdmin = role === "admin" || role === "superadmin"
  const [trashVersion, setTrashVersion] = useState(0)
  // Re-read after each delete so the badge counts the order just trashed.
  const trashCount = useTrashedOrdersCount(isAdmin, trashVersion)
  const { orders, total, params, setParams, refetch, isLoading, isFetching, isError, error } = useOrders()
  useClampPage(params.page, params.pageSize, total, isFetching, (page) => setParams({ page }))
  // The order slide-over lives in the URL (?order=<id>) so browser Back closes it and a reload
  // reopens it. Links staff share still point at the full page, /orders/:id.
  const [searchParams, setSearchParams] = useSearchParams()
  const viewingOrderId = searchParams.get("order")
  const viewingListOrder = viewingOrderId ? orders.find((order) => order.id === viewingOrderId) : undefined

  const location = useLocation()

  function openOrderSheet(orderId: string) {
    const next = new URLSearchParams(searchParams)
    next.set("order", orderId)
    setSearchParams(next, { state: { orderSheetPushed: true } })
  }

  function closeOrderSheet() {
    // Opened by a click → step back so Back/Forward stay tidy; opened from a reloaded or pasted
    // URL → there's nothing of ours to go back to, so just drop the param.
    if ((location.state as { orderSheetPushed?: boolean } | null)?.orderSheetPushed) {
      navigate(-1)
      return
    }
    const next = new URLSearchParams(searchParams)
    next.delete("order")
    setSearchParams(next, { replace: true })
  }
  const { categories } = useCategories()
  const { statuses } = useActiveOrderStatuses()
  const { getLabel, getColors } = useOrderStatusLookup()
  const { orderChannels } = useOrderChannels()
  const { setOrderStatus, updateOrder, deleteOrder, saveOrRequest, setOrderArranged } = useOrderActions()
  // Fetched with includeInactive so a filter already applied to a former staff member's id still
  // resolves to their name (chip label, dropdown value) instead of falling back to the raw id.
  const { users: creatorOptionsRaw } = useUserOptions(true, true)
  const creatorLabel = (creator: { id: string; firstName: string; lastName: string }) =>
    creator.id === user?.id ? "Me" : `${creator.firstName} ${creator.lastName}`
  // Current user's own entry ("Me") always sorts last in the dropdown, everyone else keeps their existing order.
  const creatorOptions = [...creatorOptionsRaw].sort((a, b) =>
    a.id === user?.id ? 1 : b.id === user?.id ? -1 : 0
  )
  // Inactive/deleted users aren't offered as pickable filter options for staff, but admins/superadmins
  // can still filter by a former staff member's past orders — their name is suffixed "(Inactive)".
  const canSeeInactiveCreators = role === "admin" || role === "superadmin"
  const pickableCreatorOptions = canSeeInactiveCreators
    ? creatorOptions
    : creatorOptions.filter((creator) => creator.status === "active")
  const getCreatedByLabel = (id: string) => {
    const creator = creatorOptions.find((candidate) => candidate.id === id)
    return creator ? creatorLabel(creator) : id
  }
  // The search box keeps its own text (see OrdersSearchInput) so typing doesn't re-render the whole
  // table; bumping this key remounts it empty when filters are cleared from elsewhere.
  const [searchBoxKey, setSearchBoxKey] = useState(0)
  const resetSearchBox = () => setSearchBoxKey((key) => key + 1)
  const [checkPaymentOpen, setCheckPaymentOpen] = useState(false)
  const [spxExportOpen, setSpxExportOpen] = useState(false)
  const [trackingImportOpen, setTrackingImportOpen] = useState(false)
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null)
  const [arrangingOrder, setArrangingOrder] = useState<Order | null>(null)
  const [refundingOrder, setRefundingOrder] = useState<Order | null>(null)
  const [returningOrder, setReturningOrder] = useState<Order | null>(null)
  const [deletingOrder, setDeletingOrder] = useState<Order | null>(null)
  const [payingOrder, setPayingOrder] = useState<Order | null>(null)
  const [payingTargetStatus, setPayingTargetStatus] = useState<"paid" | "partially_paid" | null>(null)
  const [requestingOrOrder, setRequestingOrOrder] = useState<Order | null>(null)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isRefunding, setIsRefunding] = useState(false)
  const [isReturning, setIsReturning] = useState(false)
  const [isPaying, setIsPaying] = useState(false)
  const [isSavingOrRequest, setIsSavingOrRequest] = useState(false)
  const [isSavingArranged, setIsSavingArranged] = useState(false)

  // A row action's result already replaced that row in the list (orders-slice reducers), so the
  // whole page only needs reloading when the change could move the row or drop it out: a status,
  // payment, shipment or OR filter is active, or the list is sorted by last status change.
  function refetchIfListMayChange() {
    if (
      params.status ||
      params.paymentStatus ||
      params.arranged ||
      params.hasOr ||
      params.sortBy === "status_updated_at"
    ) {
      refetch()
    }
  }

  async function handleConfirmCancel(order: Order) {
    setIsCancelling(true)
    try {
      await setOrderStatus(order.id, "cancelled")
      toast.success("Order cancelled.")
      setCancellingOrder(null)
      refetchIfListMayChange()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to cancel order.")
    } finally {
      setIsCancelling(false)
    }
  }

  function handleConfirmArrange(_order: Order) {
    window.open(SPX_ADMIN_CREATE_ORDER_URL, "_blank", "noopener,noreferrer")
    setArrangingOrder(null)
  }

  async function handleToggleArranged(order: Order, arranged: boolean) {
    setIsSavingArranged(true)
    try {
      await setOrderArranged(order.id, arranged)
      toast.success(arranged ? "Marked as arranged." : "Marked as not arranged.")
      setArrangingOrder(null)
      refetchIfListMayChange()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to update shipment.")
    } finally {
      setIsSavingArranged(false)
    }
  }

  async function handleConfirmRefund(order: Order) {
    setIsRefunding(true)
    try {
      await setOrderStatus(order.id, "refunded")
      toast.success("Order refunded.")
      setRefundingOrder(null)
      refetchIfListMayChange()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to refund order.")
    } finally {
      setIsRefunding(false)
    }
  }

  async function handleConfirmReturn(order: Order) {
    setIsReturning(true)
    try {
      await setOrderStatus(order.id, "returned")
      toast.success("Order returned.")
      setReturningOrder(null)
      refetchIfListMayChange()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to return order.")
    } finally {
      setIsReturning(false)
    }
  }

  async function handleConfirmPayment(order: Order, payment: Payment) {
    setIsPaying(true)
    try {
      await updateOrder(order.id, { payment })
      toast.success("Payment updated.")
      setPayingOrder(null)
      setPayingTargetStatus(null)
      refetchIfListMayChange()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to update payment.")
    } finally {
      setIsPaying(false)
    }
  }

  function handleConfirmDelete(order: Order, reason: string) {
    setDeletingOrder(null)
    if (viewingOrderId === order.id) closeOrderSheet()
    deleteWithUndo({
      kind: "order",
      id: order.id,
      message: `Order ${order.orderNumber} moved to Trash. An admin will review it.`,
      request: { path: `/orders/${order.id}`, body: { reason } },
      commit: () => deleteOrder(order.id, reason),
      onCommitted: () => {
        setTrashVersion((version) => version + 1)
        refetch()
      },
      errorMessage: "Failed to delete order.",
    })
  }

  async function handleConfirmRequestOr(order: Order, input: OrRequestInput) {
    setIsSavingOrRequest(true)
    try {
      await saveOrRequest(order.id, input)
      toast.success(order.orRequest ? "OR request updated." : "OR request saved.")
      setRequestingOrOrder(null)
      refetchIfListMayChange()
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to save OR request.")
    } finally {
      setIsSavingOrRequest(false)
    }
  }

  // Filters tucked into the "More filters" popover — counted on its trigger so they're never hidden.
  const moreFilterCount = [
    params.category,
    params.createdBy,
    params.channel,
    params.hasOr,
    params.arranged,
  ].filter(Boolean).length

  const hasActiveFilters =
    params.search !== "" ||
    params.status !== "" ||
    params.paymentStatus !== "" ||
    params.category !== "" ||
    params.createdBy !== "" ||
    params.dateFrom !== "" ||
    params.dateTo !== "" ||
    params.channel !== "" ||
    params.hasOr !== "" ||
    params.arranged !== "" ||
    params.sortBy !== "created_at" ||
    params.sortDir !== "desc"

  function clearFilters() {
    resetSearchBox()
    setParams(DEFAULT_ORDERS_PARAMS)
  }

  const activeFilters: ActiveFilter[] = [
    params.search && {
      key: "search",
      label: `Search: "${params.search}"`,
      onRemove: () => {
        resetSearchBox()
        setParams({ search: "", page: 1 })
      },
    },
    params.status && {
      key: "status",
      label: getLabel(params.status),
      onRemove: () => setParams({ status: "", page: 1 }),
    },
    params.paymentStatus && {
      key: "paymentStatus",
      label: PAYMENT_STATUS_LABELS[params.paymentStatus as PaymentStatus] ?? params.paymentStatus,
      onRemove: () => setParams({ paymentStatus: "", page: 1 }),
    },
    params.category && {
      key: "category",
      label: params.category,
      onRemove: () => setParams({ category: "", page: 1 }),
    },
    params.createdBy && {
      key: "createdBy",
      label: `Created by: ${getCreatedByLabel(params.createdBy)}`,
      onRemove: () => setParams({ createdBy: "", page: 1 }),
    },
    (params.dateFrom || params.dateTo) && {
      key: "dateRange",
      label: formatDateRangeChip(params.dateFrom, params.dateTo),
      onRemove: () => setParams({ dateFrom: "", dateTo: "", page: 1 }),
    },
    params.channel && {
      key: "channel",
      label: params.channel,
      onRemove: () => setParams({ channel: "", page: 1 }),
    },
    params.hasOr && {
      key: "hasOr",
      label: params.hasOr === "true" ? "With OR" : "Without OR",
      onRemove: () => setParams({ hasOr: "", page: 1 }),
    },
    params.arranged && {
      key: "arranged",
      label: params.arranged === "true" ? "Arranged" : "Not arranged",
      onRemove: () => setParams({ arranged: "", page: 1 }),
    },
  ].filter((filter): filter is ActiveFilter => Boolean(filter))
  // What the phone "Filters" button badges: everything except the always-visible search.
  const secondaryFilterCount = activeFilters.filter((filter) => filter.key !== "search").length

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Orders"
        description={isLoading ? "Manage customer orders" : `${total.toLocaleString()} ${total === 1 ? "order" : "orders"}`}
        actions={
          <>
            <RefreshButton onRefresh={refetch} isRefreshing={isFetching} />
            {canManage ? (
              <Button variant="outline" onClick={() => setCheckPaymentOpen(true)}>
                <SearchCheckIcon data-icon="inline-start" />
                Check payment
              </Button>
            ) : undefined}
            {canUseSpxBulk ? (
              <Button variant="outline" onClick={() => setSpxExportOpen(true)}>
                <FileSpreadsheetIcon data-icon="inline-start" />
                Export to SPX
              </Button>
            ) : undefined}
            {isAdmin ? (
              <Button variant="outline" onClick={() => navigate("/orders/trash")}>
                <Trash2Icon data-icon="inline-start" />
                Trash
                {trashCount > 0 ? (
                  <Badge variant="secondary" className="tabular-nums">
                    {trashCount}
                  </Badge>
                ) : null}
              </Button>
            ) : undefined}
            {canUseSpxBulk ? (
              <Button variant="outline" onClick={() => setTrackingImportOpen(true)}>
                <ScanBarcodeIcon data-icon="inline-start" />
                Import SPX bookings
              </Button>
            ) : undefined}
            {canManage ? (
              <Button onClick={() => navigate("/orders/new")}>
                <PlusIcon data-icon="inline-start" />
                New Order
              </Button>
            ) : undefined}
          </>
        }
      />

      <PartialPaymentsBanner
        statusFilter={params.status}
        paymentStatusFilter={params.paymentStatus}
        onShow={() => {
          resetSearchBox()
          setParams({
            ...DEFAULT_ORDERS_PARAMS,
            pageSize: params.pageSize,
            paymentStatus: "partially_paid",
            sortBy: "created_at",
            sortDir: "asc",
          })
        }}
        onShowToPack={(statusKey) => {
          resetSearchBox()
          setParams({
            ...DEFAULT_ORDERS_PARAMS,
            pageSize: params.pageSize,
            status: statusKey,
            paymentStatus: "partially_paid",
            sortBy: "created_at",
            sortDir: "asc",
          })
        }}
        onShowAll={clearFilters}
      />

      <FilterToolbar className="gap-2">
        <OrdersSearchInput
          key={searchBoxKey}
          initialValue={searchBoxKey === 0 ? params.search : ""}
          committedSearch={params.search}
          onCommit={(search) => setParams({ search, page: 1 })}
          disabled={isLoading || isError}
        />

        <ResponsiveFilters activeCount={secondaryFilterCount} onClearAll={hasActiveFilters ? clearFilters : undefined} disabled={isLoading || isError}>
          <Select
            value={params.status || ANY_STATUS}
            onValueChange={(value) =>
              setParams({ status: value === ANY_STATUS ? "" : (value ?? ""), page: 1 })
            }
            disabled={isLoading || isError}
          >
            <SelectTrigger
              aria-label="Filter by status"
              className={cn("min-w-36", params.status && ACTIVE_FILTER_TRIGGER_CLASS)}
            >
              <SelectValue>
                {(value: string | null) =>
                  value && value !== ANY_STATUS ? (
                    <span className="flex items-center gap-2">
                      <StatusDot className={getColors(value).solid} />
                      <span className="leading-tight">{getLabel(value)}</span>
                    </span>
                  ) : (
                    "All statuses"
                  )
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY_STATUS}>All statuses</SelectItem>
              {statuses.map((item) => (
                <SelectItem key={item.id} value={item.name}>
                  <StatusDot className={getColors(item.name).solid} />
                  <span className="leading-tight">{getLabel(item.name)}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={params.paymentStatus || ANY_PAYMENT_STATUS}
            onValueChange={(value) =>
              setParams({ paymentStatus: value === ANY_PAYMENT_STATUS ? "" : (value ?? ""), page: 1 })
            }
            disabled={isLoading || isError}
          >
            <SelectTrigger
              aria-label="Filter by payment status"
              className={cn("min-w-36", params.paymentStatus && ACTIVE_FILTER_TRIGGER_CLASS)}
            >
              <SelectValue>
                {(value: string | null) =>
                  value && value !== ANY_PAYMENT_STATUS ? (
                    <span className="flex items-center gap-2">
                      <PaymentStatusDot status={value as PaymentStatus} />
                      <span className="leading-tight">{PAYMENT_STATUS_LABELS[value as PaymentStatus]}</span>
                    </span>
                  ) : (
                    "All payments"
                  )
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY_PAYMENT_STATUS}>All payments</SelectItem>
              {PAYMENT_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  <PaymentStatusDot status={status} />
                  <span className="leading-tight">{PAYMENT_STATUS_LABELS[status]}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <DateRangeFilter
            from={params.dateFrom}
            to={params.dateTo}
            onChange={(dateFrom, dateTo) => setParams({ dateFrom, dateTo, page: 1 })}
            disabled={isLoading || isError}
            ariaLabel="Filter by date range"
            title="Date range"
          />

          <Popover>
            <PopoverTrigger
              render={
                <Button
                  variant="outline"
                  disabled={isLoading || isError}
                  className={cn("gap-2", moreFilterCount > 0 && ACTIVE_FILTER_TRIGGER_CLASS)}
                />
              }
            >
              <SlidersHorizontalIcon data-icon="inline-start" />
              More filters
              {moreFilterCount > 0 ? (
                <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[0.65rem] font-semibold text-primary-foreground tabular-nums">
                  {moreFilterCount}
                </span>
              ) : null}
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-0">
              <div className="flex flex-col gap-4 p-4">
                <Field>
                  <FieldLabel htmlFor="orders-filter-category">Category</FieldLabel>
                  <Select
                    value={params.category || ANY_CATEGORY}
                    onValueChange={(value) =>
                      setParams({ category: value === ANY_CATEGORY ? "" : (value ?? ""), page: 1 })
                    }
                  >
                    <SelectTrigger
                      id="orders-filter-category"
                      className={cn("w-full", params.category && ACTIVE_FILTER_TRIGGER_CLASS)}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ANY_CATEGORY}>{ANY_CATEGORY}</SelectItem>
                      {categories.map((category) => (
                        <SelectItem key={category.id} value={category.name}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="orders-filter-created-by">Created by</FieldLabel>
                  <Select
                    value={params.createdBy || ANY_CREATED_BY}
                    onValueChange={(value) =>
                      setParams({ createdBy: value === ANY_CREATED_BY ? "" : (value ?? ""), page: 1 })
                    }
                  >
                    <SelectTrigger
                      id="orders-filter-created-by"
                      className={cn("w-full", params.createdBy && ACTIVE_FILTER_TRIGGER_CLASS)}
                    >
                      <SelectValue>
                        {(value: string | null) => {
                          if (!value || value === ANY_CREATED_BY) return ANY_CREATED_BY
                          const creator = creatorOptions.find((candidate) => candidate.id === value)
                          return (
                            <span className="flex items-center gap-2">
                              {getCreatedByLabel(value)}
                              {creator && creator.status !== "active" ? (
                                <UserXIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Inactive user" />
                              ) : null}
                            </span>
                          )
                        }}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ANY_CREATED_BY}>{ANY_CREATED_BY}</SelectItem>
                      {pickableCreatorOptions.map((creator) => (
                        <SelectItem key={creator.id} value={creator.id}>
                          {creatorLabel(creator)}
                          {creator.status !== "active" ? (
                            <UserXIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Inactive user" />
                          ) : null}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="orders-filter-channel">Channel</FieldLabel>
                  <Select
                    value={params.channel || ANY_CHANNEL}
                    onValueChange={(value) =>
                      setParams({ channel: value === ANY_CHANNEL ? "" : (value ?? ""), page: 1 })
                    }
                  >
                    <SelectTrigger
                      id="orders-filter-channel"
                      className={cn("w-full", params.channel && ACTIVE_FILTER_TRIGGER_CLASS)}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ANY_CHANNEL}>{ANY_CHANNEL}</SelectItem>
                      {orderChannels.map((channel) => (
                        <SelectItem key={channel.id} value={channel.name}>
                          {channel.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="orders-filter-or">OR status</FieldLabel>
                  <Select
                    value={params.hasOr === "true" ? "with" : params.hasOr === "false" ? "without" : ANY_OR}
                    onValueChange={(value) =>
                      setParams({ hasOr: value === "with" ? "true" : value === "without" ? "false" : "", page: 1 })
                    }
                  >
                    <SelectTrigger
                      id="orders-filter-or"
                      className={cn("w-full", params.hasOr && ACTIVE_FILTER_TRIGGER_CLASS)}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ANY_OR}>{ANY_OR}</SelectItem>
                      <SelectItem value="with">With OR</SelectItem>
                      <SelectItem value="without">Without OR</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="orders-filter-arranged">Shipment</FieldLabel>
                  <Select
                    value={
                      params.arranged === "true" ? "arranged" : params.arranged === "false" ? "not-arranged" : ANY_ARRANGED
                    }
                    onValueChange={(value) =>
                      setParams({
                        arranged: value === "arranged" ? "true" : value === "not-arranged" ? "false" : "",
                        page: 1,
                      })
                    }
                  >
                    <SelectTrigger
                      id="orders-filter-arranged"
                      className={cn("w-full", params.arranged && ACTIVE_FILTER_TRIGGER_CLASS)}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ANY_ARRANGED}>{ANY_ARRANGED}</SelectItem>
                      <SelectItem value="arranged">Arranged</SelectItem>
                      <SelectItem value="not-arranged">Not arranged</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <div className="flex justify-end border-t bg-muted/30 px-4 py-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={moreFilterCount === 0}
                  onClick={() =>
                    setParams({ category: "", createdBy: "", channel: "", hasOr: "", arranged: "", page: 1 })
                  }
                >
                  Reset
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <div className="flex items-center gap-2" title="Sort">
            <ArrowUpDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <SortControl
              value={params.sortBy}
              direction={params.sortDir}
              options={SORT_OPTIONS}
              onChange={(sortBy, sortDir) => setParams({ sortBy, sortDir, page: 1 })}
              disabled={isLoading || isError}
              className="flex-1 sm:min-w-44 sm:flex-none"
            />
          </div>
        </ResponsiveFilters>

        <ActiveFilterChips
          filters={activeFilters}
          onClearAll={hasActiveFilters ? clearFilters : undefined}
          disabled={isLoading || isError}
          label="Active filters:"
        />
      </FilterToolbar>

      <OrderTable
        orders={orders}
        isLoading={isLoading}
        isFetching={isFetching}
        isError={isError}
        error={error}
        hasActiveFilters={hasActiveFilters}
        searchTerm={params.search}
        canManage={canManage}
        role={role}
        onClearFilters={clearFilters}
        onCreate={() => navigate("/orders/new")}
        onView={(order) => openOrderSheet(order.id)}
        onEdit={(order) => navigate(`/orders/${order.id}/edit`)}
        onCancel={setCancellingOrder}
        onRefund={setRefundingOrder}
        onReturn={setReturningOrder}
        onDelete={setDeletingOrder}
        onArrange={setArrangingOrder}
        onRequestPayment={(order, targetStatus) => {
          setPayingOrder(order)
          setPayingTargetStatus(targetStatus)
        }}
        onRequestOR={setRequestingOrOrder}
        footer={
          total > 0 && (
            <PaginationBar
              page={params.page}
              pageSize={params.pageSize}
              total={total}
              itemLabel="orders"
              onPageChange={(page) => setParams({ page })}
              onPageSizeChange={(pageSize) => setParams({ pageSize, page: 1 })}
              disabled={isLoading || isFetching || isError}
            />
          )
        }
      />

      <CancelOrderDialog
        order={cancellingOrder}
        isPending={isCancelling}
        onOpenChange={(open) => !open && setCancellingOrder(null)}
        onConfirm={handleConfirmCancel}
      />

      <ArrangeOrderDialog
        order={arrangingOrder}
        isPending={isSavingArranged}
        onOpenChange={(open) => !open && setArrangingOrder(null)}
        onConfirm={handleConfirmArrange}
        onToggleArranged={handleToggleArranged}
      />

      <RefundOrderDialog
        order={refundingOrder}
        isPending={isRefunding}
        onOpenChange={(open) => !open && setRefundingOrder(null)}
        onConfirm={handleConfirmRefund}
      />

      <ReturnOrderDialog
        order={returningOrder}
        isPending={isReturning}
        onOpenChange={(open) => !open && setReturningOrder(null)}
        onConfirm={handleConfirmReturn}
      />

      <DeleteOrderDialog
        order={deletingOrder}
        onOpenChange={(open) => !open && setDeletingOrder(null)}
        onConfirm={handleConfirmDelete}
      />

      <RecordPaymentDialog
        order={payingOrder}
        targetStatus={payingTargetStatus}
        isPending={isPaying}
        onOpenChange={(open) => {
          if (!open) {
            setPayingOrder(null)
            setPayingTargetStatus(null)
          }
        }}
        onConfirm={handleConfirmPayment}
      />

      <RequestOrDialog
        order={requestingOrOrder}
        isPending={isSavingOrRequest}
        onOpenChange={(open) => !open && setRequestingOrOrder(null)}
        onConfirm={handleConfirmRequestOr}
      />

      <OrderDetailsSheet orderId={viewingOrderId} listOrder={viewingListOrder} onClose={closeOrderSheet} />

      {canManage && (
        <CheckOnlinePaymentDialog open={checkPaymentOpen} onOpenChange={setCheckPaymentOpen} onOrderCreated={refetch} />
      )}
      <Suspense fallback={null}>
        {canUseSpxBulk && spxExportOpen && (
          <SpxExportDialog
            onOpenChange={setSpxExportOpen}
            onArrange={async (orderIds) => {
              await Promise.all(orderIds.map((id) => setOrderArranged(id, true)))
              refetch()
            }}
          />
        )}
        {canUseSpxBulk && trackingImportOpen && (
          <SpxBookingsImportDialog onOpenChange={setTrackingImportOpen} onImported={refetch} />
        )}
      </Suspense>
    </div>
  )
}

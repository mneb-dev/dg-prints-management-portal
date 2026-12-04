import { useState, type ReactNode } from "react"
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  CopyIcon,
  ExternalLinkIcon,
  FileWarningIcon,
  HistoryIcon,
  LinkIcon,
  Maximize2Icon,
  MoreHorizontalIcon,
  PackageIcon,
  PencilIcon,
  PlusIcon,
  ReceiptTextIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
  TruckIcon,
  Undo2Icon,
  UserIcon,
  WalletIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react"
import { Link } from "react-router-dom"
import { toast } from "sonner"

import { CancelOrderDialog } from "@/components/orders/cancel-order-dialog"
import { OrderFormSectionHeader } from "@/components/orders/order-form-section-header"
import { OrderItemSummary } from "@/components/orders/order-item-summary"
import { OrderStatusBadge } from "@/components/orders/order-status-badge"
import { OrderStatusMenu } from "@/components/orders/order-status-menu"
import { OrderStatusStepper } from "@/components/orders/order-status-stepper"
import { OrderTotals } from "@/components/orders/order-summary-panel"
import { PaymentRecap } from "@/components/orders/payment-recap"
import { PaymentStatusBadge } from "@/components/orders/payment-status-badge"
import { PaymentStatusMenu } from "@/components/orders/payment-status-menu"
import { RecordPaymentDialog } from "@/components/orders/record-payment-dialog"
import { RefundOrderDialog } from "@/components/orders/refund-order-dialog"
import { ReturnOrderDialog } from "@/components/orders/return-order-dialog"
import { SpxTrackLink } from "@/components/orders/spx-track-link"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useAuth } from "@/lib/auth"
import { useCategories } from "@/lib/categories"
import { copyToClipboard, SPX_ADMIN_CREATE_ORDER_URL } from "@/lib/clipboard"
import { formatShippingForSpx } from "@/lib/ph-address"
import { activityActor, describeActivity } from "@/lib/order-activity"
import { useActiveOrderStatuses, useOrderStatusLookup } from "@/lib/order-statuses"
import {
  buildCopyableOrderText,
  buildCopyLines,
  formatOrderSummaryText,
  type CopyableLineItem,
} from "@/lib/quote-text"
import {
  actorLabel,
  getAmountCollected,
  getAmountDue,
  getOrderStatusOptions,
  isReleaseLockedForRole,
  isTerminalStatus,
  ONLINE_SHOP_CHANNEL,
  useCustomerRankings,
  useOrderActions,
  useOrderActivity,
  useOrderStatusUpdate,
} from "@/lib/orders"
import type { Order, OrderStatus, Payment } from "@/lib/orders"
import { cn, formatCurrency, formatDateTime, formatRelativeDate } from "@/lib/utils"

export type OrderDetailsLayout = "page" | "sheet"

/** Full URL of an order's view page — what staff send to each other. */
function orderPageUrl(orderId: string) {
  return `${window.location.origin}/orders/${orderId}`
}

/**
 * The read view of one order, shared by the `/orders/:id` page and the Orders page's slide-over
 * sheet. `layout="page"` is the two-column page; `layout="sheet"` is a single narrow column with
 * "copy link" / "open full page" / close in the header instead of the back arrow.
 *
 * Holds per-order UI state (optimistic status, open dialogs) — give it `key={order.id}` when the
 * same instance can switch orders.
 */
export function OrderDetailsView({
  order,
  layout,
  onClose,
}: {
  order: Order
  layout: OrderDetailsLayout
  /** Sheet only: closes the sheet. */
  onClose?: () => void
}) {
  const isSheet = layout === "sheet"
  const { setOrderStatus, updateOrder } = useOrderActions()
  const { updateStatus, isUpdating: isUpdatingStatus } = useOrderStatusUpdate()
  const { role, hasPermission } = useAuth()
  const canManage = hasPermission("manage_orders")
  const { categories } = useCategories()
  const { statuses } = useActiveOrderStatuses()
  const { customerDetailsByName, windowDays: customerWindowDays } = useCustomerRankings()
  const [cancelling, setCancelling] = useState(false)
  const [refunding, setRefunding] = useState(false)
  const [returning, setReturning] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isRefunding, setIsRefunding] = useState(false)
  const [isReturning, setIsReturning] = useState(false)
  const [optimisticStatus, setOptimisticStatus] = useState<OrderStatus | null>(null)
  const [payingTargetStatus, setPayingTargetStatus] = useState<"paid" | "partially_paid" | null>(null)
  const [isPaying, setIsPaying] = useState(false)

  const items = order.items
  const statusOptions = getOrderStatusOptions(
    order,
    categories,
    role,
    statuses.map((s) => s.name)
  )
  const releaseOption = statusOptions.find((option) => option.value === "released")
  const refundOption = statusOptions.find((option) => option.value === "refunded")
  const returnOption = statusOptions.find((option) => option.value === "returned")
  const isReleaseLocked = isReleaseLockedForRole(order.status, role)
  const canCancel = !isTerminalStatus(order.status) && !isReleaseLocked
  const canRefund = Boolean(refundOption && !refundOption.disabled)
  const canReturn = Boolean(returnOption && !returnOption.disabled)
  const canRelease = Boolean(releaseOption && !releaseOption.disabled)
  const canEditOrder = !isReleaseLocked
  const displayStatus = optimisticStatus ?? order.status
  // Same stored-value maths as the Orders table's "₱X due" (getAmountDue), so both always agree.
  const amountDue = getAmountDue(order)
  const amountPaid = getAmountCollected(order)
  const returningCustomer = customerDetailsByName.get(order.customerName.trim()) ?? null
  const unavailableReason = isReleaseLocked ? "Locked once released" : "Not available at this stage"

  function handleCopySummary() {
    if (items.length === 0) return

    const infoLines = buildCopyableOrderText(
      items.map((item) => {
        const copyable: CopyableLineItem = {
          options: item.selectedOptions.map((option) => ({ name: option.optionName, value: option.value })),
          pricing: item.pricing,
          stickerQuotation: item.stickerQuotation,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
          notes: item.notes,
          category: item.productCategory,
        }

        return { name: item.productName, lines: buildCopyLines(copyable) }
      })
    )

    copyToClipboard(
      formatOrderSummaryText({
        infoLines,
        subtotal: order.subtotal,
        additionalFees: order.additionalFees,
        layoutFee: order.layoutFee,
        shippingFee: order.shippingAddress?.fee ?? 0,
        discount: order.discount,
        total: order.total,
        notes: order.notes,
      })
    )
  }

  function handleCopyShippingAddress() {
    if (!order.shippingAddress) return
    copyToClipboard(formatShippingForSpx(order.shippingAddress))
  }

  function handleOpenSpx() {
    window.open(SPX_ADMIN_CREATE_ORDER_URL, "_blank", "noopener,noreferrer")
  }

  async function handleStatusChange(value: string | null) {
    if (!value || value === order.status) return
    if (value === "cancelled") return setCancelling(true)
    if (value === "refunded") return setRefunding(true)
    if (value === "returned") return setReturning(true)
    setOptimisticStatus(value as OrderStatus)
    await updateStatus(order, value as OrderStatus)
    setOptimisticStatus(null)
  }

  async function handleConfirmCancel(target: Order) {
    setIsCancelling(true)
    try {
      await setOrderStatus(target.id, "cancelled")
      toast.success("Order cancelled.")
      setCancelling(false)
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to cancel order.")
    } finally {
      setIsCancelling(false)
    }
  }

  async function handleConfirmRefund(target: Order) {
    setIsRefunding(true)
    try {
      await setOrderStatus(target.id, "refunded")
      toast.success("Order refunded.")
      setRefunding(false)
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to refund order.")
    } finally {
      setIsRefunding(false)
    }
  }

  async function handleConfirmReturn(target: Order) {
    setIsReturning(true)
    try {
      await setOrderStatus(target.id, "returned")
      toast.success("Order returned.")
      setReturning(false)
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to return order.")
    } finally {
      setIsReturning(false)
    }
  }

  async function handleConfirmPayment(target: Order, payment: Payment) {
    setIsPaying(true)
    try {
      await updateOrder(target.id, { payment })
      toast.success("Payment updated.")
      setPayingTargetStatus(null)
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to update payment.")
    } finally {
      setIsPaying(false)
    }
  }

  const titleBlock = (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {isSheet ? (
          <h2 className="text-xl font-semibold tabular-nums">Order {order.orderNumber}</h2>
        ) : (
          <h1 className="text-2xl font-semibold tabular-nums">Order {order.orderNumber}</h1>
        )}
        <OrderStatusBadge key={displayStatus} status={displayStatus} statusUpdatedAt={order.statusUpdatedAt} />
      </div>
      <p className="text-sm text-muted-foreground">
        Created{" "}
        <Tooltip>
          <TooltipTrigger className="cursor-default font-medium text-foreground">
            {formatRelativeDate(order.createdAt)}
          </TooltipTrigger>
          <TooltipContent>{formatDateTime(order.createdAt)}</TooltipContent>
        </Tooltip>{" "}
        by {actorLabel(order.createdByName, order)}
        {order.channel ? ` · ${order.channel}` : null}
      </p>
    </div>
  )

  const primaryActions = (
    <>
      {canRelease && (
        <Button variant="outline" disabled={isUpdatingStatus} onClick={() => handleStatusChange("released")}>
          <CheckCircle2Icon data-icon="inline-start" />
          Release
        </Button>
      )}
      {canEditOrder ? (
        <Button render={<Link to={`/orders/${order.id}/edit`} />} nativeButton={false}>
          <PencilIcon data-icon="inline-start" />
          Edit order
        </Button>
      ) : (
        <Tooltip>
          <TooltipTrigger render={<span tabIndex={0} className="inline-flex" />}>
            <Button disabled>
              <PencilIcon data-icon="inline-start" />
              Edit order
            </Button>
          </TooltipTrigger>
          <TooltipContent>Released orders are locked for your role.</TooltipContent>
        </Tooltip>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              aria-label="More order actions"
              className="data-popup-open:bg-accent data-popup-open:text-accent-foreground"
            />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <ActionMenuItem
            icon={<RotateCcwIcon />}
            label="Refund order"
            disabledReason={canRefund ? null : unavailableReason}
            onClick={() => setRefunding(true)}
          />
          <ActionMenuItem
            icon={<Undo2Icon />}
            label="Return order"
            disabledReason={canReturn ? null : unavailableReason}
            onClick={() => setReturning(true)}
          />
          <DropdownMenuSeparator />
          <ActionMenuItem
            icon={<XCircleIcon />}
            label="Cancel order"
            variant="destructive"
            disabledReason={canCancel ? null : isReleaseLocked ? "Locked once released" : "Order is already closed"}
            onClick={() => setCancelling(true)}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )

  // Header: identity + primary actions; anything destructive or rarely used lives in ⋯.
  const header = isSheet ? (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        {titleBlock}
        <div className="-mt-1 -mr-2 flex shrink-0 items-center">
          <IconAction label="Copy link" onClick={() => copyToClipboard(orderPageUrl(order.id))}>
            <LinkIcon />
          </IconAction>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Open full page"
                  render={<Link to={`/orders/${order.id}`} />}
                  nativeButton={false}
                />
              }
            >
              <Maximize2Icon />
            </TooltipTrigger>
            <TooltipContent>Open full page</TooltipContent>
          </Tooltip>
          <IconAction label="Close" onClick={() => onClose?.()}>
            <XIcon />
          </IconAction>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{primaryActions}</div>
    </div>
  ) : (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-2">
        <Button variant="ghost" size="icon-sm" className="mt-0.5" render={<Link to="/orders" />} nativeButton={false}>
          <ArrowLeftIcon />
          <span className="sr-only">Back to Orders</span>
        </Button>
        {titleBlock}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* After creating an order the user lands here — keep the next one a click away. */}
        {canManage && (
          <Button variant="outline" render={<Link to="/orders/new" />} nativeButton={false}>
            <PlusIcon data-icon="inline-start" />
            New order
          </Button>
        )}
        <IconAction label="Copy link" onClick={() => copyToClipboard(orderPageUrl(order.id))} variant="outline" size="icon">
          <LinkIcon />
        </IconAction>
        {primaryActions}
      </div>
    </div>
  )

  const dialogs = (
    <>
      <CancelOrderDialog
        order={cancelling ? order : null}
        isPending={isCancelling}
        onOpenChange={(open) => !open && setCancelling(false)}
        onConfirm={handleConfirmCancel}
      />
      <RefundOrderDialog
        order={refunding ? order : null}
        isPending={isRefunding}
        onOpenChange={(open) => !open && setRefunding(false)}
        onConfirm={handleConfirmRefund}
      />
      <ReturnOrderDialog
        order={returning ? order : null}
        isPending={isReturning}
        onOpenChange={(open) => !open && setReturning(false)}
        onConfirm={handleConfirmReturn}
      />
      <RecordPaymentDialog
        order={payingTargetStatus ? order : null}
        targetStatus={payingTargetStatus}
        isPending={isPaying}
        onOpenChange={(open) => !open && setPayingTargetStatus(null)}
        onConfirm={handleConfirmPayment}
      />
    </>
  )

  const stepperCard = (
    <Card>
      <CardContent>
        {/* Fed the optimistic status so the progress track animates the moment a new status is
            picked, not after the save round-trip. */}
        <OrderStatusStepper order={displayStatus !== order.status ? { ...order, status: displayStatus } : order} />
      </CardContent>
    </Card>
  )

  const itemsCard = items.length > 0 && (
    <Card>
      <CardHeader>
        <OrderFormSectionHeader
          icon={PackageIcon}
          title="Items"
          description={items.length === 1 ? "1 item" : `${items.length} items`}
        />
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {items.map((orderItem, index) => (
          <OrderItemSummary
            key={orderItem.id}
            item={orderItem}
            index={index}
            showIndex={items.length > 1}
            defaultOpen={items.length === 1}
          />
        ))}
      </CardContent>
    </Card>
  )

  const paymentCard = (
    <Card>
      <CardHeader>
        <OrderFormSectionHeader icon={WalletIcon} title="Payment" description="Channel and how much is paid" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <dt className="text-xs text-muted-foreground">Channel</dt>
            <dd className="font-medium">{order.channel || "—"}</dd>
          </div>
          <div className="flex flex-col gap-2">
            <dt className="text-xs text-muted-foreground">Status</dt>
            <dd>
              {canManage && !isReleaseLocked ? (
                <PaymentStatusMenu
                  order={order}
                  onRequestPayment={(_order, targetStatus) => setPayingTargetStatus(targetStatus)}
                />
              ) : (
                <PaymentStatusBadge status={order.payment.status} />
              )}
            </dd>
          </div>
          {order.payment.status !== "unpaid" && order.payment.status !== "refunded" && (
            <div className="flex flex-col gap-2">
              <dt className="text-xs text-muted-foreground">Method</dt>
              <dd className="font-medium">
                {order.payment.method || "—"}
                {order.paidOnline && <span className="font-normal text-muted-foreground"> · paid online</span>}
              </dd>
            </div>
          )}
        </dl>
        <PaymentRecap
          total={order.total}
          paid={amountPaid}
          balance={amountDue}
          isRefunded={order.payment.status === "refunded"}
        />
      </CardContent>
    </Card>
  )

  const shippingCard = order.shippingAddress && (
    <Card>
      <CardHeader>
        <OrderFormSectionHeader icon={TruckIcon} title="Shipping" description="Delivery details" />
        <CardAction className="flex gap-1">
          <IconAction label="Copy address" ariaLabel="Copy shipping address" onClick={handleCopyShippingAddress}>
            <CopyIcon />
          </IconAction>
          <IconAction label="Open SPX order form" onClick={handleOpenSpx}>
            <ExternalLinkIcon />
          </IconAction>
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="text-xs text-muted-foreground">Recipient</dt>
            <dd className="font-medium">{order.shippingAddress.name}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-xs text-muted-foreground">Phone</dt>
            <dd className="flex items-center gap-1">
              <a href={`tel:${order.shippingAddress.phone}`} className="tabular-nums hover:underline">
                {order.shippingAddress.phone}
              </a>
              {order.shippingAddress.phone && <CopyPhoneButton phone={order.shippingAddress.phone} />}
            </dd>
          </div>
          <div className="flex flex-col gap-1 sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Address</dt>
            <dd className="whitespace-pre-line">{order.shippingAddress.address}</dd>
          </div>
          {order.shippingAddress.fee > 0 && (
            <div className="flex flex-col gap-1">
              <dt className="text-xs text-muted-foreground">Shipping fee</dt>
              <dd className="tabular-nums">{formatCurrency(order.shippingAddress.fee)}</dd>
            </div>
          )}
          {order.arranged && (
            <div className="flex flex-col gap-1">
              <dt className="text-xs text-muted-foreground">SPX tracking</dt>
              <dd>
                <SpxTrackLink orderNumber={order.orderNumber} />
              </dd>
            </div>
          )}
        </dl>
      </CardContent>
    </Card>
  )

  const summaryCard = (
    <Card>
      <CardHeader>
        <OrderFormSectionHeader icon={ReceiptTextIcon} title="Order summary" />
        {items.length > 0 && (
          <CardAction>
            <IconAction label="Copy summary" ariaLabel="Copy order summary" onClick={handleCopySummary}>
              <CopyIcon />
            </IconAction>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <OrderTotals
          subtotal={order.subtotal}
          additionalFees={order.additionalFees}
          feeNote={order.notes}
          layoutFee={order.layoutFee}
          layoutByName={order.layoutByName || undefined}
          shippingFee={order.shippingAddress?.fee ?? 0}
          discount={order.discount}
          total={order.total}
        />
      </CardContent>
    </Card>
  )

  const customerCard = (
    <Card>
      <CardHeader>
        <OrderFormSectionHeader icon={UserIcon} title="Customer" />
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <p className="font-medium">{order.customerName}</p>
        {order.customerPhone && (
          <div className="flex items-center gap-1">
            <a href={`tel:${order.customerPhone}`} className="w-fit text-muted-foreground tabular-nums hover:underline">
              {order.customerPhone}
            </a>
            <CopyPhoneButton phone={order.customerPhone} />
          </div>
        )}
        {returningCustomer && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-order-status-teal" />
            Returning customer · {returningCustomer.orderCount}{" "}
            {returningCustomer.orderCount === 1 ? "order" : "orders"}
            {customerWindowDays ? ` in the last ${customerWindowDays} days` : ""}
          </p>
        )}
      </CardContent>
    </Card>
  )

  const activityCard = (
    <Card>
      <CardHeader>
        <OrderFormSectionHeader icon={HistoryIcon} title="Activity" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          {isReleaseLocked ? (
            <OrderStatusBadge status={order.status} statusUpdatedAt={order.statusUpdatedAt} />
          ) : (
            <OrderStatusMenu
              order={order}
              onCancel={() => setCancelling(true)}
              onRefund={() => setRefunding(true)}
              onReturn={() => setReturning(true)}
              onOptimisticChange={setOptimisticStatus}
              size="lg"
              role={role}
            />
          )}
        </div>
        <OrderActivityTimeline order={order} />
      </CardContent>
    </Card>
  )

  if (isSheet) {
    // One narrow column: what staff check most (status, money, items) first, then who/where, then history.
    return (
      <div className="flex flex-col gap-4">
        {header}
        {dialogs}
        {stepperCard}
        {summaryCard}
        {itemsCard}
        {paymentCard}
        {customerCard}
        {shippingCard}
        {activityCard}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {header}
      {dialogs}
      {stepperCard}

      {/* Same shape as the order form: content on the left, a sticky summary column on the right. */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-4">
          {itemsCard}
          {paymentCard}
          {shippingCard}
        </div>

        <div className="flex flex-col gap-4 xl:sticky xl:top-20 xl:self-start">
          {summaryCard}
          {customerCard}
          {activityCard}
        </div>
      </div>
    </div>
  )
}

/** Loading placeholder for the order view, in the shape of the given layout. */
export function OrderDetailsSkeleton({ layout }: { layout: OrderDetailsLayout }) {
  const stepper = (
    <Card>
      <CardContent className="flex items-center gap-2">
        {Array.from({ length: 4 }).flatMap((_, index) => [
          <Skeleton key={`chip-${index}`} className="size-9 shrink-0 rounded-full" />,
          index < 3 && <Skeleton key={`line-${index}`} className="h-0.5 flex-1" />,
        ])}
      </CardContent>
    </Card>
  )

  const block = (titleWidth: string, rows: number) => (
    <Card>
      <CardHeader>
        <Skeleton className={cn("h-5", titleWidth)} />
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {Array.from({ length: rows }).map((_, index) => (
          <Skeleton key={index} className="h-4 w-full" />
        ))}
      </CardContent>
    </Card>
  )

  if (layout === "sheet") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-56" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-8" />
          </div>
        </div>
        {stepper}
        {block("w-32", 4)}
        {block("w-20", 5)}
        {block("w-16", 3)}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Skeleton className="size-8 rounded-md" />
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-28" />
        </div>
      </div>

      {stepper}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 xl:col-span-2">
          {block("w-20", 6)}
          {block("w-16", 6)}
          {block("w-16", 3)}
        </div>
        <div className="flex flex-col gap-4 xl:col-span-1">
          {block("w-20", 3)}
          {block("w-32", 4)}
          {block("w-14", 3)}
        </div>
      </div>
    </div>
  )
}

export function OrderDetailsError({ error }: { error?: string | null }) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TriangleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>Couldn't load order</EmptyTitle>
        <EmptyDescription>{error ?? "Something went wrong."}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function OrderDetailsNotFound() {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileWarningIcon />
        </EmptyMedia>
        <EmptyTitle>Order not found</EmptyTitle>
        <EmptyDescription>This order may have been deleted.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

/** Icon-only button with a tooltip label. */
function IconAction({
  label,
  ariaLabel,
  onClick,
  children,
  variant = "ghost",
  size = "icon-sm",
}: {
  label: string
  ariaLabel?: string
  onClick: () => void
  children: ReactNode
  variant?: "ghost" | "outline"
  size?: "icon-sm" | "icon"
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button type="button" variant={variant} size={size} aria-label={ariaLabel ?? label} onClick={onClick} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** Small inline copy button that sits next to a phone number. */
function CopyPhoneButton({ phone }: { phone: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Copy phone number"
            onClick={() => copyToClipboard(phone)}
          />
        }
      >
        <CopyIcon />
      </TooltipTrigger>
      <TooltipContent>Copy phone</TooltipContent>
    </Tooltip>
  )
}

/** ⋯ menu item that stays visible when unavailable, with the reason underneath — so users see
 * *why* they can't refund/cancel rather than the option silently missing. */
function ActionMenuItem({
  icon,
  label,
  disabledReason,
  onClick,
  variant = "default",
}: {
  icon: ReactNode
  label: string
  disabledReason: string | null
  onClick: () => void
  variant?: "default" | "destructive"
}) {
  return (
    <DropdownMenuItem variant={variant} disabled={disabledReason !== null} onClick={onClick}>
      {icon}
      <span className="flex flex-col gap-1">
        <span className="leading-tight">{label}</span>
        {disabledReason ? (
          <span className="text-xs leading-tight text-muted-foreground">{disabledReason}</span>
        ) : null}
      </span>
    </DropdownMenuItem>
  )
}

const ACTIVITY_PREVIEW_COUNT = 5

/** Every recorded change to the order, newest first (GET /orders/:id/activity). Until the log
 * loads (or if it fails) it shows what the order row itself knows: created + last status change. */
function OrderActivityTimeline({ order }: { order: Order }) {
  const { activity, isError } = useOrderActivity(order)
  const { getLabel } = useOrderStatusLookup()
  const [showAll, setShowAll] = useState(false)

  if (!activity) {
    return (
      <div className="flex flex-col gap-2">
        {/* Mini timeline: newest first, dot + connector like the status stepper. */}
        <ol className="flex flex-col text-sm">
          {order.statusUpdatedAt && (
            <ActivityEntry
              label="Status updated"
              by={actorLabel(order.statusUpdatedByName, order)}
              at={order.statusUpdatedAt}
              isLatest
            />
          )}
          <ActivityEntry
            label="Created"
            by={actorLabel(order.createdByName, order)}
            at={order.createdAt}
            isLatest={!order.statusUpdatedAt}
            isLast
          />
        </ol>
        {isError && <p className="text-xs text-muted-foreground">Couldn't load the full history.</p>}
      </div>
    )
  }

  const isOnlineShopOrder = order.channel === ONLINE_SHOP_CHANNEL
  const ctx = { statusLabel: getLabel, users: activity.users }
  const visible = showAll ? activity.entries : activity.entries.slice(0, ACTIVITY_PREVIEW_COUNT)
  const hidden = activity.entries.length - visible.length

  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col text-sm">
        {visible.map((entry, index) => {
          const { title, lines } = describeActivity(entry, ctx)
          return (
            <ActivityEntry
              key={`${entry.at}-${index}`}
              label={title}
              lines={lines}
              by={activityActor(entry, isOnlineShopOrder)}
              at={entry.at}
              isLatest={index === 0}
              isLast={index === visible.length - 1}
            />
          )
        })}
      </ol>
      {(hidden > 0 || showAll) && activity.entries.length > ACTIVITY_PREVIEW_COUNT && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowAll((value) => !value)}>
          {showAll ? "Show less" : `Show all (${activity.entries.length})`}
        </Button>
      )}
    </div>
  )
}

function ActivityEntry({
  label,
  lines = [],
  by,
  at,
  isLatest = false,
  isLast = false,
}: {
  label: string
  lines?: string[]
  by: string
  at: string
  isLatest?: boolean
  isLast?: boolean
}) {
  return (
    <li className="flex gap-2">
      <div className="flex flex-col items-center">
        <span
          aria-hidden
          className={cn(
            "mt-1.5 size-2 shrink-0 rounded-full",
            isLatest ? "bg-primary ring-3 ring-primary/15" : "bg-muted-foreground/40"
          )}
        />
        {!isLast && <span aria-hidden className="w-px flex-1 bg-border" />}
      </div>
      <div className={cn("flex flex-col gap-1", !isLast && "pb-4")}>
        <span className="font-medium">{label}</span>
        {lines.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs break-words text-muted-foreground">
            {lines.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        )}
        <span className="text-xs text-muted-foreground">
          by {by} ·{" "}
          <Tooltip>
            <TooltipTrigger className="cursor-default font-medium text-foreground">
              {formatRelativeDate(at)}
            </TooltipTrigger>
            <TooltipContent>{formatDateTime(at)}</TooltipContent>
          </Tooltip>
        </span>
      </div>
    </li>
  )
}

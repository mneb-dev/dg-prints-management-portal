import { useState } from "react"

import { OrderDetailsError, OrderDetailsSkeleton, OrderDetailsView } from "@/components/orders/order-details-view"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { useOrder } from "@/lib/orders"
import type { Order } from "@/lib/orders"

/**
 * Right-side slide-over showing one order over the Orders list, so viewing an order doesn't leave
 * the list. Renders straight away from `listOrder` (the clicked row — list rows carry the full
 * order) while `useOrder` refreshes it in the background; the skeleton only shows when the order
 * isn't on the current list page (e.g. a reloaded `?order=` URL).
 */
export function OrderDetailsSheet({
  orderId,
  listOrder,
  onClose,
}: {
  orderId: string | null
  listOrder?: Order
  onClose: () => void
}) {
  const { order: fetched, isError, error } = useOrder(orderId ?? undefined)
  const current = orderId ? (fetched ?? listOrder) : undefined
  // Keep showing the last order while the sheet animates closed (orderId is already null then).
  const [lastOrder, setLastOrder] = useState<Order | undefined>(undefined)
  if (current && current !== lastOrder) setLastOrder(current)
  const order = orderId ? current : lastOrder

  return (
    <Sheet open={orderId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full gap-0 overflow-y-auto bg-background p-4 data-[side=right]:w-full sm:p-6 data-[side=right]:sm:max-w-2xl"
      >
        <SheetTitle className="sr-only">{order ? `Order ${order.orderNumber}` : "Order details"}</SheetTitle>
        <SheetDescription className="sr-only">Order details</SheetDescription>
        {order ? (
          <OrderDetailsView key={order.id} order={order} layout="sheet" onClose={onClose} />
        ) : orderId && isError ? (
          <OrderDetailsError error={error} />
        ) : (
          <OrderDetailsSkeleton layout="sheet" />
        )}
      </SheetContent>
    </Sheet>
  )
}

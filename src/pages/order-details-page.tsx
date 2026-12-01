import { useParams } from "react-router-dom"

import {
  OrderDetailsError,
  OrderDetailsNotFound,
  OrderDetailsSkeleton,
  OrderDetailsView,
} from "@/components/orders/order-details-view"
import { useOrder } from "@/lib/orders"

/** Full-page view of one order (`/orders/:id`) — the link staff share. The Orders page opens the
 * same view in a slide-over sheet (`OrderDetailsSheet`) for quick looks. */
export function OrderDetailsPage() {
  const { id } = useParams<{ id: string }>()
  const { order, isLoading, isError, error } = useOrder(id)

  if (isLoading) return <OrderDetailsSkeleton layout="page" />
  if (isError) return <OrderDetailsError error={error} />
  if (!order) return <OrderDetailsNotFound />

  return <OrderDetailsView key={order.id} order={order} layout="page" />
}

import { useState } from "react"
import { Trash2Icon } from "lucide-react"

import { ConfirmDialog, Name } from "@/components/confirm-dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import type { Order } from "@/lib/orders"

/** Same limits as the server's DELETE /orders/:id. */
const REASON_MIN = 3
const REASON_MAX = 500

/** Deleting an order moves it to Trash: the reason is required and an admin reviews it. */
export function DeleteOrderDialog({
  order,
  isDeleting,
  onOpenChange,
  onConfirm,
}: {
  order: Order | null
  isDeleting?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (order: Order, reason: string) => void
}) {
  // Kept per order, so reopening the dialog for another order starts empty.
  const [draft, setDraft] = useState<{ orderId: string; text: string } | null>(null)
  const reason = draft && draft.orderId === order?.id ? draft.text : ""
  const trimmed = reason.trim()

  return (
    <ConfirmDialog
      open={!!order}
      onOpenChange={onOpenChange}
      tone="danger"
      icon={Trash2Icon}
      title={<>Delete order <Name>{order?.orderNumber}</Name>?</>}
      description="It moves to Trash, where an admin reviews it and can restore it or delete it permanently."
      confirmLabel="Move to Trash"
      pendingLabel="Moving…"
      isPending={isDeleting}
      confirmDisabled={trimmed.length < REASON_MIN}
      onConfirm={() => order && trimmed.length >= REASON_MIN && onConfirm(order, trimmed)}
    >
      <Field>
        <FieldLabel htmlFor="delete-order-reason">Why are you deleting this order?</FieldLabel>
        <Textarea
          id="delete-order-reason"
          value={reason}
          onChange={(event) => order && setDraft({ orderId: order.id, text: event.target.value })}
          maxLength={REASON_MAX}
          placeholder="e.g. Duplicate of DGP-01234, customer cancelled before ordering"
          disabled={isDeleting}
        />
        <FieldDescription>Required. Admins see this when they review the deletion.</FieldDescription>
      </Field>
    </ConfirmDialog>
  )
}

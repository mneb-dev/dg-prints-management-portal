import { useState, type MouseEvent } from "react"
import { ArchiveRestoreIcon, ArrowLeftIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"

import { ConfirmDialog, Name } from "@/components/confirm-dialog"
import { DataCardItem, DataCardList, DataCardListSkeleton } from "@/components/data-card-list"
import { PageHeader } from "@/components/page-header"
import { RefreshButton } from "@/components/refresh-button"
import { TABLE_HEAD_CLASS, TABLE_HEADER_CLASS, TABLE_SURFACE_CLASS } from "@/components/table-surface"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  useOrderTrashActions,
  useTrashedOrder,
  useTrashedOrders,
  type TrashedOrderSummary,
} from "@/lib/order-trash"
import { cn, formatCurrency, formatDateTime } from "@/lib/utils"
import { deleteWithUndo, useWithoutPendingDeletes } from "@/lib/undo-delete"

function stopRowClick(event: MouseEvent) {
  event.stopPropagation()
}

function RowActions({
  item,
  onRestore,
  onPurge,
}: {
  item: TrashedOrderSummary
  onRestore: (item: TrashedOrderSummary) => void
  onPurge: (item: TrashedOrderSummary) => void
}) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="outline" size="sm" onClick={() => onRestore(item)}>
        <ArchiveRestoreIcon data-icon="inline-start" />
        Restore
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        onClick={() => onPurge(item)}
      >
        <Trash2Icon data-icon="inline-start" />
        Delete forever
      </Button>
    </div>
  )
}

function Columns() {
  return (
    <TableHeader className={TABLE_HEADER_CLASS}>
      <TableRow className="hover:bg-transparent">
        <TableHead className={TABLE_HEAD_CLASS}>Order</TableHead>
        <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>Total</TableHead>
        <TableHead className={TABLE_HEAD_CLASS}>Reason</TableHead>
        <TableHead className={TABLE_HEAD_CLASS}>Deleted</TableHead>
        <TableHead className={cn(TABLE_HEAD_CLASS, "w-0 text-right")}>
          <span className="sr-only">Actions</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  )
}

function deletedLine(item: TrashedOrderSummary) {
  return `${item.deletedByName || "Unknown user"} · ${formatDateTime(item.deletedAt)}`
}

/** Read-only look at the trashed order, so an admin can judge the deletion before deciding. */
function TrashedOrderPreview({
  id,
  onOpenChange,
}: {
  id: string | null
  onOpenChange: (open: boolean) => void
}) {
  const { detail, isLoading, error } = useTrashedOrder(id)
  const order = detail?.order

  return (
    <Sheet open={!!id} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{detail ? detail.orderNumber : "Deleted order"}</SheetTitle>
          <SheetDescription>{detail ? deletedLine(detail) : "In Trash"}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-6 px-4 pb-6">
          {isLoading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-4 w-32" />
            </div>
          ) : error || !detail || !order ? (
            <p className="text-muted-foreground">{error ?? "This order is no longer in Trash."}</p>
          ) : (
            <>
              <section className="flex flex-col gap-1">
                <h3 className="text-xs font-medium text-muted-foreground">Reason for deleting</h3>
                <p className="whitespace-pre-wrap">{detail.reason}</p>
              </section>

              <section className="flex flex-col gap-1">
                <h3 className="text-xs font-medium text-muted-foreground">Customer</h3>
                <p className="font-medium">{order.customerName || "—"}</p>
                {order.customerPhone ? <p className="text-muted-foreground">{order.customerPhone}</p> : null}
                {order.shippingAddress?.address ? (
                  <p className="text-muted-foreground">{order.shippingAddress.address}</p>
                ) : null}
              </section>

              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-medium text-muted-foreground">Items</h3>
                <ul className="flex flex-col divide-y divide-border">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-4 py-2">
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="font-medium">{item.productName}</span>
                        <span className="text-xs text-muted-foreground">
                          Qty {item.quantity}
                          {item.selectedOptions.length > 0
                            ? ` · ${item.selectedOptions.map((option) => option.value).join(", ")}`
                            : ""}
                        </span>
                      </div>
                      <span className="shrink-0 tabular-nums">{formatCurrency(item.lineTotal)}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="flex flex-col gap-1">
                <div className="flex justify-between gap-4 font-medium">
                  <span>Total</span>
                  <span className="tabular-nums">{formatCurrency(order.total)}</span>
                </div>
                <div className="flex justify-between gap-4 text-muted-foreground">
                  <span>Paid / balance</span>
                  <span className="tabular-nums">
                    {formatCurrency(order.payment.downPayment)} / {formatCurrency(order.payment.balance)}
                  </span>
                </div>
                <div className="flex justify-between gap-4 text-muted-foreground">
                  <span>Created</span>
                  <span>
                    {formatDateTime(order.createdAt)}
                    {order.createdByName ? ` · ${order.createdByName}` : ""}
                  </span>
                </div>
              </section>

              {order.notes ? (
                <section className="flex flex-col gap-1">
                  <h3 className="text-xs font-medium text-muted-foreground">Notes</h3>
                  <p className="whitespace-pre-wrap">{order.notes}</p>
                </section>
              ) : null}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function OrderTrashPage() {
  const navigate = useNavigate()
  const { rows: allRows, isLoading, isFetching, error, refetch, removeRow } = useTrashedOrders()
  const rows = useWithoutPendingDeletes(allRows, "trashed-order")
  const { restore, deleteForever } = useOrderTrashActions()

  const [previewId, setPreviewId] = useState<string | null>(null)
  const [restoring, setRestoring] = useState<TrashedOrderSummary | null>(null)
  const [purging, setPurging] = useState<TrashedOrderSummary | null>(null)
  const [isPending, setIsPending] = useState(false)

  async function handleRestore(item: TrashedOrderSummary) {
    setIsPending(true)
    try {
      await restore(item.id)
      removeRow(item.id)
      setRestoring(null)
      setPreviewId(null)
      toast.success(`Order ${item.orderNumber} restored.`, {
        action: { label: "View", onClick: () => navigate(`/orders/${item.id}`) },
      })
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to restore the order.")
    } finally {
      setIsPending(false)
    }
  }

  function handlePurge(item: TrashedOrderSummary) {
    setPurging(null)
    if (previewId === item.id) setPreviewId(null)
    deleteWithUndo({
      kind: "trashed-order",
      id: item.id,
      message: `Order ${item.orderNumber} permanently deleted.`,
      request: { path: `/orders/trash/${item.id}` },
      commit: () => deleteForever(item.id),
      onCommitted: () => removeRow(item.id),
      errorMessage: "Failed to delete the order.",
    })
  }

  const actionHandlers = { onRestore: setRestoring, onPurge: setPurging }

  let body
  if (isLoading) {
    body = (
      <div className={TABLE_SURFACE_CLASS}>
        <DataCardListSkeleton rows={4} />
        <Table className="max-md:hidden">
          <Columns />
          <TableBody>
            {Array.from({ length: 4 }).map((_, index) => (
              <TableRow key={index}>
                <TableCell className="px-4">
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                </TableCell>
                <TableCell className="px-4">
                  <Skeleton className="ml-auto h-4 w-20" />
                </TableCell>
                <TableCell className="px-4">
                  <Skeleton className="h-4 w-48" />
                </TableCell>
                <TableCell className="px-4">
                  <Skeleton className="h-4 w-36" />
                </TableCell>
                <TableCell className="px-4">
                  <Skeleton className="ml-auto h-7 w-44 rounded-md" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    )
  } else if (error && rows.length === 0) {
    body = (
      <Empty className={TABLE_SURFACE_CLASS}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TriangleAlertIcon />
          </EmptyMedia>
          <EmptyTitle>Couldn't load Trash</EmptyTitle>
          <EmptyDescription>{error}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  } else if (rows.length === 0) {
    body = (
      <Empty className={TABLE_SURFACE_CLASS}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Trash2Icon />
          </EmptyMedia>
          <EmptyTitle>Trash is empty</EmptyTitle>
          <EmptyDescription>Orders deleted by your team show up here for review.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  } else {
    body = (
      <div
        className={cn(TABLE_SURFACE_CLASS, isFetching && "opacity-60 transition-opacity duration-150")}
        aria-busy={isFetching}
      >
        <div className="hidden md:block">
          <Table>
            <Columns />
            <TableBody>
              {rows.map((item) => (
                <TableRow
                  key={item.id}
                  onClick={() => {
                    if (window.getSelection()?.toString()) return
                    setPreviewId(item.id)
                  }}
                  className="cursor-pointer transition-colors duration-150 hover:bg-accent/40"
                >
                  <TableCell className="px-4">
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="font-medium">{item.orderNumber}</span>
                      <span className="truncate text-xs text-muted-foreground">{item.customerName || "—"}</span>
                    </div>
                  </TableCell>
                  <TableCell className="px-4 text-right font-medium whitespace-nowrap tabular-nums">
                    {formatCurrency(item.total)}
                  </TableCell>
                  <TableCell className="max-w-80 px-4">
                    <p className="line-clamp-2 whitespace-normal">{item.reason}</p>
                  </TableCell>
                  <TableCell className="px-4">
                    <div>{item.deletedByName || "Unknown user"}</div>
                    <div className="text-xs whitespace-nowrap text-muted-foreground">
                      {formatDateTime(item.deletedAt)}
                    </div>
                  </TableCell>
                  <TableCell className="px-4" onClick={stopRowClick}>
                    <RowActions item={item} {...actionHandlers} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <DataCardList>
          {rows.map((item) => (
            <DataCardItem
              key={item.id}
              aria-label={`Deleted order ${item.orderNumber}`}
              onOpen={() => setPreviewId(item.id)}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium">{item.orderNumber}</span>
                  <span className="text-xs text-muted-foreground">{item.customerName || "—"}</span>
                </div>
                <span className="shrink-0 font-medium tabular-nums">{formatCurrency(item.total)}</span>
              </div>
              <p className="line-clamp-2">{item.reason}</p>
              <span className="text-xs text-muted-foreground">{deletedLine(item)}</span>
              <div onClick={stopRowClick}>
                <RowActions item={item} {...actionHandlers} />
              </div>
            </DataCardItem>
          ))}
        </DataCardList>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Trash"
        description={
          isLoading || rows.length === 0
            ? "Deleted orders waiting for review."
            : `${rows.length} deleted ${rows.length === 1 ? "order" : "orders"} waiting for review`
        }
        actions={
          <>
            <RefreshButton onRefresh={() => void refetch()} isRefreshing={isFetching} />
            <Button variant="outline" onClick={() => navigate("/orders")}>
              <ArrowLeftIcon data-icon="inline-start" />
              Orders
            </Button>
          </>
        }
      />

      {body}

      <TrashedOrderPreview id={previewId} onOpenChange={(open) => !open && setPreviewId(null)} />

      <ConfirmDialog
        open={!!restoring}
        onOpenChange={(open) => !open && setRestoring(null)}
        tone="primary"
        icon={ArchiveRestoreIcon}
        title={<>Restore order <Name>{restoring?.orderNumber}</Name>?</>}
        description="It goes back to the Orders list exactly as it was, and counts in sales and reports again."
        confirmLabel="Restore"
        pendingLabel="Restoring…"
        isPending={isPending}
        onConfirm={() => restoring && void handleRestore(restoring)}
      />

      <ConfirmDialog
        open={!!purging}
        onOpenChange={(open) => !open && setPurging(null)}
        tone="danger"
        icon={Trash2Icon}
        title={<>Permanently delete order <Name>{purging?.orderNumber}</Name>?</>}
        description="The order and its history are erased. After the few seconds to undo, this can't be undone."
        confirmLabel="Delete forever"
        onConfirm={() => purging && handlePurge(purging)}
      />
    </div>
  )
}

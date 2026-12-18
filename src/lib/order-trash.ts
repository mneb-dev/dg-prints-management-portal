import { useCallback, useEffect, useState } from "react"

import { apiClient } from "@/lib/api-client"
import { getErrorMessage } from "@/lib/api-error"
import { useAppDispatch } from "@/lib/hooks"
import { markOrdersChanged } from "@/lib/orders-slice"
import type { Order } from "@/lib/orders-slice"

/**
 * Order Trash (admin/superadmin). Deleting an order moves it here (server: trashed_orders);
 * admins restore it or delete it for good. Local state, not a slice: only the Trash page and the
 * Orders page's Trash button read it, and both want it fresh when they mount.
 */

export type TrashedOrderSummary = {
  id: string
  orderNumber: string
  customerName: string
  total: number
  reason: string
  deletedBy: string | null
  deletedByName: string
  deletedAt: string
}

export type TrashedOrderDetail = TrashedOrderSummary & { order: Order }

export function useTrashedOrders() {
  const [rows, setRows] = useState<TrashedOrderSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isFetching, setIsFetching] = useState(false)

  const refetch = useCallback(async () => {
    setIsFetching(true)
    try {
      const { data } = await apiClient.get<TrashedOrderSummary[]>("/orders/trash")
      setRows(data)
      setError(null)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsFetching(false)
    }
  }, [])

  // First load: no synchronous setState here (isFetching only tracks manual refreshes).
  useEffect(() => {
    let cancelled = false
    apiClient
      .get<TrashedOrderSummary[]>("/orders/trash")
      .then(({ data }) => {
        if (!cancelled) setRows(data)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(getErrorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  return {
    rows: rows ?? [],
    isLoading: rows === null && error === null,
    isFetching,
    error,
    refetch,
    /** Drops a row locally after restore / permanent delete, without waiting for a refetch. */
    removeRow: (id: string) => setRows((prev) => (prev ? prev.filter((row) => row.id !== id) : prev)),
  }
}

/** Trash size for the Orders page button. `enabled` = the user is an admin (others get 403);
 * bump `version` to re-read it (after a delete). */
export function useTrashedOrdersCount(enabled: boolean, version = 0) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    apiClient
      .get<{ count: number }>("/orders/trash/count")
      .then(({ data }) => {
        if (!cancelled) setCount(data.count)
      })
      .catch(() => {
        // Only a badge: leave it at 0.
      })
    return () => {
      cancelled = true
    }
  }, [enabled, version])

  return count
}

/** The full order as it was when deleted, for the preview sheet. */
export function useTrashedOrder(id: string | null) {
  const [result, setResult] = useState<{ id: string; detail: TrashedOrderDetail | null; error: string | null } | null>(
    null
  )

  useEffect(() => {
    if (!id) return
    let cancelled = false
    apiClient
      .get<TrashedOrderDetail>(`/orders/trash/${id}`)
      .then(({ data }) => {
        if (!cancelled) setResult({ id, detail: data, error: null })
      })
      .catch((err: unknown) => {
        if (!cancelled) setResult({ id, detail: null, error: getErrorMessage(err) })
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const current = result && result.id === id ? result : null
  return {
    detail: current?.detail ?? null,
    isLoading: !!id && current === null,
    error: current?.error ?? null,
  }
}

export function useOrderTrashActions() {
  const dispatch = useAppDispatch()

  /** Puts the order back; it reappears in lists and totals, so cached order data is marked stale. */
  async function restore(id: string): Promise<Order> {
    try {
      const { data } = await apiClient.post<Order>(`/orders/trash/${id}/restore`)
      dispatch(markOrdersChanged())
      return data
    } catch (err) {
      throw getErrorMessage(err)
    }
  }

  async function deleteForever(id: string): Promise<void> {
    try {
      await apiClient.delete(`/orders/trash/${id}`)
    } catch (err) {
      throw getErrorMessage(err)
    }
  }

  return { restore, deleteForever }
}

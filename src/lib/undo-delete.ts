import { useMemo, useSyncExternalStore, type CSSProperties } from "react"
import { toast } from "sonner"

import { API_BASE_URL, getAuthToken } from "@/lib/api-client"

/**
 * Deletes with an Undo window. After the user confirms, the item is hidden right away and a toast
 * with "Undo" and a countdown bar shows for UNDO_WINDOW_MS; the real delete is only sent when the
 * countdown ends (or the toast is closed). Undo cancels it: nothing ever reaches the server.
 *
 * Lists hide pending items by filtering on their key (`withoutPendingDeletes` /
 * `usePendingDeleteKeys`), so every list showing a deletable record must apply that filter.
 * Never call a delete thunk straight from a confirm dialog — go through `deleteWithUndo`.
 */

export const UNDO_WINDOW_MS = 6000

/** One record's key, e.g. pendingDeleteKey("expense", id). */
export function pendingDeleteKey(kind: string, id: string): string {
  return `${kind}:${id}`
}

type PendingDelete = {
  key: string
  /** The same request `commit` makes, replayed with fetch keepalive if the page closes first. */
  request: { path: string; body?: unknown }
  commit: () => Promise<unknown>
  onCommitted?: () => void
  errorMessage: string
  state: "waiting" | "sending"
  toastId?: string | number
}

const pending = new Map<string, PendingDelete>()
let keys: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()

function publish() {
  keys = new Set(pending.keys())
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Keys of the records currently waiting out their Undo window (or being deleted). */
export function usePendingDeleteKeys(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => keys)
}

/** `items` without the ones of this `kind` waiting to be deleted. Same array when nothing is pending. */
export function useWithoutPendingDeletes<T extends { id: string }>(items: T[], kind: string): T[] {
  const pendingKeys = usePendingDeleteKeys()
  return useMemo(() => {
    if (pendingKeys.size === 0) return items
    const visible = items.filter((item) => !pendingKeys.has(pendingDeleteKey(kind, item.id)))
    return visible.length === items.length ? items : visible
  }, [items, kind, pendingKeys])
}

async function send(entry: PendingDelete) {
  if (entry.state !== "waiting") return
  entry.state = "sending"
  try {
    await entry.commit()
    pending.delete(entry.key)
    publish()
    entry.onCommitted?.()
  } catch (err) {
    // The record comes back, with the server's reason (e.g. "used by 3 orders").
    pending.delete(entry.key)
    publish()
    toast.error(typeof err === "string" ? err : entry.errorMessage)
  }
}

export function deleteWithUndo({
  kind,
  id,
  message,
  request,
  commit,
  onCommitted,
  errorMessage = "Failed to delete.",
}: {
  kind: string
  id: string
  /** Toast text, e.g. "Expense deleted." */
  message: string
  request: { path: string; body?: unknown }
  /** Performs the delete (the domain's thunk), so slices update as before. Rejects with a message. */
  commit: () => Promise<unknown>
  /** After the server accepted it, e.g. refetch the list. */
  onCommitted?: () => void
  errorMessage?: string
}) {
  const key = pendingDeleteKey(kind, id)
  if (pending.has(key)) return
  const entry: PendingDelete = { key, request, commit, onCommitted, errorMessage, state: "waiting" }
  pending.set(key, entry)
  publish()

  entry.toastId = toast(message, {
    duration: UNDO_WINDOW_MS,
    className: "toast-undo",
    style: { "--toast-duration": `${UNDO_WINDOW_MS}ms` } as CSSProperties,
    action: {
      label: "Undo",
      onClick: () => {
        if (entry.state !== "waiting") return
        pending.delete(key)
        publish()
        toast.info("Deletion cancelled.")
      },
    },
    onAutoClose: () => void send(entry),
    // Closed with × or swiped away: the user is done with it, so delete now.
    onDismiss: () => void send(entry),
  })
}

/**
 * Sends every delete still in its Undo window right away — before sign-out, and when the page is
 * closed or reloaded (fetch keepalive survives the unload; axios can't).
 */
export function flushPendingDeletes() {
  const token = getAuthToken()
  for (const entry of pending.values()) {
    if (entry.state !== "waiting") continue
    entry.state = "sending"
    if (entry.toastId !== undefined) toast.dismiss(entry.toastId)
    void fetch(`${API_BASE_URL}${entry.request.path}`, {
      method: "DELETE",
      keepalive: true,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(entry.request.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: entry.request.body !== undefined ? JSON.stringify(entry.request.body) : undefined,
    }).catch(() => {
      // The page is going away; nothing left to tell the user.
    })
  }
  pending.clear()
  publish()
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPendingDeletes)
}

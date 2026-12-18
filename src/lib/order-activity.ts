import type { OrderActivityChange, OrderActivityEntry } from "@/lib/orders-slice"
import { formatCurrency, formatDateTime } from "@/lib/utils"

/** Turns stored activity entries (dotted field paths + raw values) into timeline text. */

export type ActivityLabelContext = {
  /** Order status name → its label (from useOrderStatusLookup). */
  statusLabel: (name: string) => string
  /** User id → display name, from GET /orders/:id/activity. */
  users: Record<string, string>
}

export type DescribedActivity = {
  title: string
  /** One line per changed value. */
  lines: string[]
}

const FIELD_LABELS: Record<string, string> = {
  status: "Status",
  customerName: "Customer",
  customerPhone: "Phone",
  channel: "Channel",
  notes: "Notes",
  subtotal: "Subtotal",
  discount: "Discount",
  additionalFees: "Additional fees",
  layoutFee: "Layout fee",
  layoutBy: "Layout by",
  total: "Total",
  createdAt: "Created date",
  createdBy: "Created by",
  statusUpdatedAt: "Status date",
  statusUpdatedBy: "Status updated by",
  "payment.status": "Payment",
  "payment.method": "Payment method",
  "payment.downPayment": "Down payment",
  "payment.balance": "Balance",
  "shippingAddress.name": "Recipient",
  "shippingAddress.phone": "Recipient phone",
  "shippingAddress.address": "Delivery address",
  "shippingAddress.fee": "Shipping fee",
  "shippingAddress.parts.detail": "Street / house no.",
  "shippingAddress.parts.barangay": "Barangay",
  "shippingAddress.parts.city": "City",
  "shippingAddress.parts.province": "Province",
  "shippingAddress.parts.zip": "Postal code",
  "orRequest.name": "OR name",
  "orRequest.address": "OR address",
  "orRequest.tin": "TIN",
  "orRequest.invoiceNumber": "Invoice no.",
  // Line item details
  productName: "Product",
  quantity: "Quantity",
  selectedOptions: "Options",
  lineTotal: "Line total",
  "pricing.pricingType": "Pricing",
  "pricing.unitPrice": "Unit price",
  "pricing.unit": "Unit",
  "pricing.packageName": "Package",
  "pricing.width": "Width",
  "pricing.height": "Height",
}

const MONEY_FIELDS = new Set([
  "subtotal",
  "discount",
  "additionalFees",
  "layoutFee",
  "total",
  "payment.downPayment",
  "payment.balance",
  "shippingAddress.fee",
  "lineTotal",
  "pricing.unitPrice",
])
const DATE_FIELDS = new Set(["createdAt", "statusUpdatedAt"])
const USER_FIELDS = new Set(["createdBy", "layoutBy", "statusUpdatedBy"])

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  unpaid: "Unpaid",
  partially_paid: "Partially paid",
  paid: "Paid",
  refunded: "Refunded",
}

const ACTION_TITLES: Record<string, string> = {
  created: "Order created",
  arranged: "Marked shipment arranged",
  unarranged: "Unmarked shipment arranged",
  or_request: "OR request updated",
  spx_import: "Marked arranged (SPX bookings import)",
  commission_released: "Commission released",
  commission_unreleased: "Commission release undone",
  status_renamed: "Status renamed",
  deleted: "Moved to Trash",
  restored: "Restored from Trash",
}

/** "shippingAddress.parts.zip" → "Zip"; "pricing.displaySize.width" → "Display size width". */
function humanize(field: string): string {
  const words = field
    .split(".")
    .filter((part) => part !== "pricing" && part !== "parts")
    .join(" ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? humanize(field)
}

const MAX_TEXT = 80

function formatValue(field: string, value: unknown, ctx: ActivityLabelContext): string {
  if (value === null || value === undefined || value === "") return "—"
  if (MONEY_FIELDS.has(field) && typeof value === "number") return formatCurrency(value)
  if (DATE_FIELDS.has(field) && typeof value === "string") return formatDateTime(value)
  if (USER_FIELDS.has(field) && typeof value === "string") return ctx.users[value] || "Unknown user"
  if (field === "status" && typeof value === "string") return ctx.statusLabel(value)
  if (field === "payment.status" && typeof value === "string") return PAYMENT_STATUS_LABELS[value] ?? value
  if (typeof value === "boolean") return value ? "Yes" : "No"
  const text = typeof value === "string" || typeof value === "number" ? String(value) : JSON.stringify(value)
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text
}

function describeValueChange(
  change: { field: string; from: unknown; to: unknown },
  ctx: ActivityLabelContext
): string {
  return `${fieldLabel(change.field)}: ${formatValue(change.field, change.from, ctx)} → ${formatValue(change.field, change.to, ctx)}`
}

function describeChange(change: OrderActivityChange, ctx: ActivityLabelContext): string {
  if (change.field !== "item") return describeValueChange(change, ctx)
  if (change.from === null) return `Added item: ${String(change.to)}`
  if (change.to === null) return `Removed item: ${String(change.from)}`
  const detail = (change.detail ?? []).map((inner) => describeValueChange(inner, ctx)).join("; ")
  return `${change.label || "Item"} — ${detail}`
}

function editedTitle(changes: OrderActivityChange[]): string {
  const groups: string[] = []
  const add = (label: string) => {
    if (!groups.includes(label)) groups.push(label)
  }
  for (const change of changes) {
    if (change.field === "status") add("Status changed")
    else if (change.field.startsWith("payment.")) add("Payment updated")
    else if (change.field === "item") add("Items edited")
    else if (change.field.startsWith("shippingAddress.")) add("Delivery updated")
    else add("Details edited")
  }
  return groups.join(" · ") || "Order edited"
}

/** When the one-line address changed, its structured parts changed with it — show only the address. */
function withoutRedundantParts(changes: OrderActivityChange[]): OrderActivityChange[] {
  if (!changes.some((change) => change.field === "shippingAddress.address")) return changes
  return changes.filter((change) => !change.field.startsWith("shippingAddress.parts."))
}

export function describeActivity(entry: OrderActivityEntry, ctx: ActivityLabelContext): DescribedActivity {
  const changes = withoutRedundantParts(entry.changes ?? [])
  const lines = changes.map((change) => describeChange(change, ctx))
  if (entry.note) lines.unshift(entry.note)

  if (entry.action === "edited") {
    // A lone status/payment change reads best as the title itself.
    if (changes.length === 1 && changes[0].field !== "item") {
      return { title: describeChange(changes[0], ctx), lines: entry.note ? [entry.note] : [] }
    }
    return { title: editedTitle(changes), lines }
  }
  return { title: ACTION_TITLES[entry.action] ?? "Order updated", lines }
}

/** Who did it: the user's name; for an entry with no user, the online shop (its orders' creation)
 * or "Unknown user" (a user since deleted, or an order from before users were recorded). */
export function activityActor(entry: OrderActivityEntry, isOnlineShopOrder: boolean): string {
  if (entry.byName) return entry.byName
  if (!entry.by && entry.action === "created" && isOnlineShopOrder) return "Online shop"
  return "Unknown user"
}

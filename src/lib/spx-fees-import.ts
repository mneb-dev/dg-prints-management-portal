import { format, parseISO } from "date-fns"

import type { ExpenseInput } from "@/lib/expenses-slice"
import { findHeaderRow, readXlsxRows } from "@/lib/xlsx-read"

// Reads the shipping fees from SPX's order report for "Import SPX bookings" (Orders page), which logs them as
// one expense: adds up the "Actual Shipping Fee" column and finds the date range from "Create Time". Pure — no
// network — so it can be checked in Node.

export type SpxFeesSummary = {
  /** Earliest / latest Create Time, yyyy-MM-dd. The expense is dated `to`. */
  from: string
  to: string
  /** Sum of Actual Shipping Fee, in pesos (rounded to centavos). */
  total: number
  /** Parcels whose fee was added. */
  parcels: number
  /** Parcels with no fee (blank, "-" or 0 — e.g. cancelled) — not added. */
  skipped: number
}

const HEADERS = {
  created: "create time",
  fee: "actual shipping fee",
} as const

const pad = (n: number) => String(n).padStart(2, "0")

/** Create Time → yyyy-MM-dd, or null. Takes the date as written (no timezone shift). SPX writes it day-first
 * as text ("30-11-2026 18:21"); also accepts year-first text ("2026-11-30 14:05") and an Excel date serial
 * ("46356.43") in case the file was re-saved in Excel. */
function toIsoDate(value: string): string | null {
  const text = value.trim()
  if (/^\d+(\.\d+)?$/.test(text)) {
    const serial = Math.floor(Number(text))
    if (serial < 1) return null
    // Excel's day 0 is 1899-12-30 (it counts the fictional 1900-02-29), so this is right for any modern date.
    const date = new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000)
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
  }
  let parts: [number, number, number] | null = null
  const dayFirst = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\D|$)/.exec(text)
  const yearFirst = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/.exec(text)
  if (dayFirst) parts = [Number(dayFirst[3]), Number(dayFirst[2]), Number(dayFirst[1])]
  else if (yearFirst) parts = [Number(yearFirst[1]), Number(yearFirst[2]), Number(yearFirst[3])]
  if (!parts) return null
  const [year, month, day] = parts
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${year}-${pad(month)}-${pad(day)}`
}

/** "₱1,234.50" / "1234.5" → centavos; null when blank, "-" or not a number. */
function toCentavos(value: string): number | null {
  const text = value.replace(/[₱,\s]/g, "").replace(/^php/i, "")
  if (!text || text === "-") return null
  const amount = Number(text)
  return Number.isFinite(amount) ? Math.round(amount * 100) : null
}

/** Totals the report. Throws a readable error when the file isn't the SPX report, a Create Time can't be read
 * (rather than silently leaving its fee out), or no parcel has a fee. */
export function parseSpxFees(bytes: Uint8Array): SpxFeesSummary {
  const rows = readXlsxRows(bytes)
  const header = findHeaderRow(rows, [HEADERS.created, HEADERS.fee])
  if (!header) {
    throw new Error('This doesn\'t look like SPX\'s report — no "Create Time" and "Actual Shipping Fee" columns.')
  }
  const created = header.col(HEADERS.created)
  const fee = header.col(HEADERS.fee)

  let centavos = 0
  let parcels = 0
  let skipped = 0
  let from = ""
  let to = ""
  rows.slice(header.index + 1).forEach((row, offset) => {
    const createdText = (row[created] ?? "").trim()
    const feeText = (row[fee] ?? "").trim()
    if (!createdText && !feeText) return // blank line
    const amount = toCentavos(feeText)
    if (amount === null || amount <= 0) {
      skipped++
      return
    }
    const date = toIsoDate(createdText)
    if (!date) {
      const rowNumber = header.index + offset + 2
      throw new Error(`Couldn't read the Create Time "${createdText || "(blank)"}" on row ${rowNumber}.`)
    }
    centavos += amount
    parcels++
    if (!from || date < from) from = date
    if (!to || date > to) to = date
  })

  if (parcels === 0) throw new Error("No shipping fees found in this file.")
  return { from, to, total: centavos / 100, parcels, skipped }
}

/** "Nov 1 – Nov 30, 2026"; the year is repeated only when the range crosses one. */
export function spxFeesRange({ from, to }: Pick<SpxFeesSummary, "from" | "to">): string {
  const start = parseISO(from)
  const end = parseISO(to)
  if (from === to) return format(end, "MMM d, yyyy")
  const sameYear = start.getFullYear() === end.getFullYear()
  return `${format(start, sameYear ? "MMM d" : "MMM d, yyyy")} – ${format(end, "MMM d, yyyy")}`
}

/** "SPX Fees (Nov 1 – Nov 30, 2026)" — also how a re-import spots an expense that was already added. */
export function spxFeesNote(summary: Pick<SpxFeesSummary, "from" | "to">): string {
  return `SPX Fees (${spxFeesRange(summary)})`
}

export const SPX_FEES_CATEGORY = "Professional Services"
export const SPX_FEES_PAYMENT_METHOD = "GCash"

/** The expense to log for the report: dated its latest Create Time. Null when GCash isn't an enabled
 * payment method (matched case-insensitively against `enabledMethods`, using its configured spelling). */
export function spxFeesExpense(
  summary: SpxFeesSummary,
  enabledMethods: string[]
): ExpenseInput | null {
  const method = enabledMethods.find((name) => name.toLowerCase() === SPX_FEES_PAYMENT_METHOD.toLowerCase())
  if (!method) return null
  return {
    date: summary.to,
    amount: summary.total,
    category: SPX_FEES_CATEGORY,
    paymentMethod: method,
    notes: spxFeesNote(summary),
  }
}

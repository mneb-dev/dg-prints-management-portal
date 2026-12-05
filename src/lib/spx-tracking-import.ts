import { findHeaderRow, readXlsxRows } from "@/lib/xlsx-read"

// Reads SPX's order report (.xlsx downloaded from SPX's order list) for "Import SPX tracking". Pure — no
// network — so it can be checked in Node. Columns are found by header name: the report starts with a
// "Report Download Time" line, then the headers, and SPX may add or move columns.

export type SpxReportRow = {
  trackingNumber: string
  /** The Customer Reference No. — our order number when the parcel came from Export to SPX; null when blank/"-". */
  orderNumber: string | null
  recipientName: string
  trackingStatus: string
}

const HEADERS = {
  tracking: "tracking no.",
  reference: "customer reference no.",
  recipient: "recipient name",
  status: "tracking status",
} as const

/** The report's parcels. Throws a readable error when the file isn't SPX's order report. */
export function parseSpxReport(bytes: Uint8Array): SpxReportRow[] {
  const rows = readXlsxRows(bytes)
  const header = findHeaderRow(rows, [HEADERS.tracking, HEADERS.reference])
  if (!header) {
    throw new Error('This doesn\'t look like SPX\'s order report — no "Tracking No." and "Customer Reference No." columns.')
  }
  const [tracking, reference, recipient, status] = [
    header.col(HEADERS.tracking),
    header.col(HEADERS.reference),
    header.col(HEADERS.recipient),
    header.col(HEADERS.status),
  ]

  return rows
    .slice(header.index + 1)
    .map((row) => {
      const ref = (row[reference] ?? "").trim()
      return {
        trackingNumber: (row[tracking] ?? "").trim().toUpperCase(),
        orderNumber: ref && ref !== "-" ? ref : null,
        recipientName: recipient >= 0 ? (row[recipient] ?? "") : "",
        trackingStatus: status >= 0 ? (row[status] ?? "") : "",
      }
    })
    .filter((row) => row.trackingNumber && row.trackingNumber !== "-")
}

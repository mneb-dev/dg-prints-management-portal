import { strFromU8, unzipSync } from "fflate"

// Minimal .xlsx reader for the SPX imports (bookings, fees): first sheet only, cells as text. Pure — no
// network — so it can be checked in Node. Number cells come back as their raw value (dates as Excel serials).

const decodeXml = (value: string) =>
  value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")

/** Text of every <t> inside a shared string or inline string (rich text has several runs). */
const textOf = (xml: string) => decodeXml([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""))

/** "AB12" → 27 (0-based column index). */
function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? "A"
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
}

function readFirstSheet(files: Record<string, Uint8Array>): string {
  const workbook = files["xl/workbook.xml"] ? strFromU8(files["xl/workbook.xml"]) : ""
  const rels = files["xl/_rels/workbook.xml.rels"] ? strFromU8(files["xl/_rels/workbook.xml.rels"]) : ""
  const rid = /<sheet\s[^>]*r:id="([^"]+)"/.exec(workbook)?.[1]
  const target = rid ? new RegExp(`<Relationship\s[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] : undefined
  const path = target ? `xl/${target.replace(/^\/?xl\//, "")}` : "xl/worksheets/sheet1.xml"
  const sheet = files[path]
  if (!sheet) throw new Error("This file has no sheet to read.")
  return strFromU8(sheet)
}

/** Every row of the first sheet as an array of cell texts (by column position). Throws a readable error
 * when the bytes aren't an .xlsx file. */
export function readXlsxRows(bytes: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes)
  } catch {
    throw new Error("This isn't an Excel (.xlsx) file.")
  }
  const shared = files["xl/sharedStrings.xml"]
    ? [...strFromU8(files["xl/sharedStrings.xml"]).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]))
    : []
  const sheet = readFirstSheet(files)
  return [...sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((rowMatch) => {
    const cells: string[] = []
    for (const cell of rowMatch[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cell[1]
      const inner = cell[2] ?? ""
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1]
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1]
      const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1]
      let value = ""
      if (type === "s" && raw !== undefined) value = shared[Number(raw)] ?? ""
      else if (type === "inlineStr") value = textOf(inner)
      else if (raw !== undefined) value = decodeXml(raw)
      cells[ref ? columnIndex(ref) : cells.length] = value.trim()
    }
    return Array.from(cells, (value) => value ?? "")
  })
}

/** The first row whose cells (case-insensitive) include every `required` name — reports often have a
 * title line above the headers, and columns may move. `col(name)` is that header's index, -1 if absent. */
export function findHeaderRow(
  rows: string[][],
  required: string[]
): { index: number; col: (name: string) => number } | null {
  const wanted = required.map((name) => name.toLowerCase())
  const index = rows.findIndex((row) => {
    const names = row.map((cell) => cell.toLowerCase())
    return wanted.every((name) => names.includes(name))
  })
  if (index === -1) return null
  const names = rows[index].map((cell) => cell.toLowerCase())
  return { index, col: (name: string) => names.indexOf(name.toLowerCase()) }
}

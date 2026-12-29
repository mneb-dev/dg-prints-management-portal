import { useState } from "react"
import { addDays, addWeeks, differenceInCalendarDays, format, min, parseISO, startOfWeek } from "date-fns"
import { CalendarIcon, CheckIcon, HandCoinsIcon, PlusIcon, SaveIcon, TriangleAlertIcon, UsersIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { DateRangeFilter } from "@/components/date-range-filter"
import { FormDialogHeader } from "@/components/form-dialog-header"
import { FormSection } from "@/components/form-section"
import { RecapStrip } from "@/components/recap-strip"
import { SEGMENT_CLASS, SEGMENT_TRACK_CLASS } from "@/components/segmented"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { CurrencyInput } from "@/components/ui/currency-input"
import { Dialog, DialogBody, DialogContent, DialogFooter } from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup } from "@/components/ui/toggle-group"
import {
  countLabel,
  defaultWorkingDays,
  formatDays,
  formatPeriod,
  roundMoney,
  usePayrollActions,
  usePayrollEarnings,
  usePayrollStaff,
  type Payroll,
  type PayrollDayStatus,
  type PayrollItem,
} from "@/lib/payroll"
import { cn, formatCurrency } from "@/lib/utils"

const ISO = "yyyy-MM-dd"
/** Same limits as the server's /payroll routes. */
const MAX_PERIOD_DAYS = 62
const REMARKS_MAX_LENGTH = 60

const CELL_TRIGGER_CLASS =
  "inline-flex items-center gap-2 rounded-md px-2 py-1 underline decoration-dotted underline-offset-4 hover:bg-muted hover:text-foreground"
const HEAD_CLASS = "px-4 text-xs font-medium text-muted-foreground"

const DAY_STATUS_OPTIONS: { value: PayrollDayStatus; label: string }[] = [
  { value: "present", label: "Present" },
  { value: "half", label: "Half" },
  { value: "absent", label: "Absent" },
]

/** One line added to (adjustment) or taken off (deduction) a staff member's pay. Amount is kept as
 * the raw input string so a half-typed value isn't coerced while editing. */
type PayItem = { id: string; amount: string; remarks: string }
type PayItemKind = "adjustments" | "deductions"

/** Everything the admin set for one person. Days not in `marks` are present. */
type StaffEntry = {
  marks: Record<string, "half" | "absent">
  adjustments: PayItem[]
  deductions: PayItem[]
  includeCommission: boolean
  includeBonus: boolean
}

const EMPTY_ENTRY: StaffEntry = {
  marks: {},
  adjustments: [],
  deductions: [],
  includeCommission: true,
  includeBonus: true,
}

function newItem(): PayItem {
  return { id: crypto.randomUUID(), amount: "", remarks: "" }
}

function itemAmount(item: PayItem): number {
  const value = Number(item.amount)
  return Number.isFinite(value) && value > 0 ? roundMoney(value) : 0
}

/** Untouched rows (no amount, no remarks) are ignored rather than blocking the save — opening the
 * popover adds one for convenience. */
function filledItems(list: PayItem[]): PayItem[] {
  return list.filter((item) => item.amount.trim() !== "" || item.remarks.trim() !== "")
}

function itemsTotal(items: PayItem[]): number {
  return roundMoney(items.reduce((sum, item) => sum + itemAmount(item), 0))
}

function itemsError(items: PayItem[], kind: PayItemKind, firstName: string): string | null {
  if (items.some((item) => itemAmount(item) === 0)) return `Enter an amount for each of ${firstName}'s ${kind}.`
  if (items.some((item) => item.remarks.trim() === "")) return `Add a remark for each of ${firstName}'s ${kind}.`
  return null
}

const toFormItems = (items: PayrollItem[]): PayItem[] =>
  items.map((item) => ({ id: crypto.randomUUID(), amount: String(item.amount), remarks: item.remarks }))

const toPayrollItems = (items: PayItem[]): PayrollItem[] =>
  items.map((item) => ({ amount: itemAmount(item), remarks: item.remarks.trim() }))

/** From the day after the last payroll (so no day is missed) until today; this week's Monday when
 * there's no earlier payroll, or it already covers today or is too long ago. */
function defaultPeriod(lastPeriodEnd: string | null): { start: string; end: string } {
  const today = new Date()
  const monday = startOfWeek(today, { weekStartsOn: 1 })
  const next = lastPeriodEnd ? addDays(parseISO(lastPeriodEnd), 1) : null
  const gap = next ? differenceInCalendarDays(today, next) : -1
  const start = next && gap >= 0 && gap < MAX_PERIOD_DAYS ? next : monday
  return { start: format(start, ISO), end: format(today, ISO) }
}

type FormState = {
  periodStart: string
  periodEnd: string
  releaseDate: string
  workingDays: string[]
  entries: Record<string, StaffEntry>
}

function initialState(payroll: Payroll | null, lastPeriodEnd: string | null): FormState {
  if (!payroll) {
    const { start, end } = defaultPeriod(lastPeriodEnd)
    return {
      periodStart: start,
      periodEnd: end,
      releaseDate: format(new Date(), ISO),
      workingDays: defaultWorkingDays(start, end),
      entries: {},
    }
  }
  const entries: Record<string, StaffEntry> = {}
  for (const slip of payroll.payslips) {
    if (!slip.userId) continue
    const marks: StaffEntry["marks"] = {}
    for (const day of slip.days) if (day.status !== "present") marks[day.date] = day.status
    entries[slip.userId] = {
      marks,
      adjustments: toFormItems(slip.adjustments),
      deductions: toFormItems(slip.deductions),
      includeCommission: slip.includeCommission,
      includeBonus: slip.includeBonus,
    }
  }
  return {
    periodStart: payroll.periodStart,
    periodEnd: payroll.periodEnd,
    releaseDate: payroll.releaseDate,
    workingDays: [...new Set(payroll.payslips.flatMap((slip) => slip.days.map((day) => day.date)))].sort(),
    entries,
  }
}

/** Runs a new payroll, or edits a draft when `payroll` is given. Saving never pays anyone: it makes
 * a draft that's approved from the payroll's side sheet. */
export function RunPayrollDialog({
  open,
  onOpenChange,
  payroll,
  lastPeriodEnd,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  payroll: Payroll | null
  lastPeriodEnd: string | null
  onSaved: (payroll: Payroll) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        {/* Mounted only while open, so every opening starts from fresh state. */}
        <RunPayrollForm
          payroll={payroll}
          lastPeriodEnd={lastPeriodEnd}
          onCancel={() => onOpenChange(false)}
          onSaved={onSaved}
        />
      </DialogContent>
    </Dialog>
  )
}

function RunPayrollForm({
  payroll,
  lastPeriodEnd,
  onCancel,
  onSaved,
}: {
  payroll: Payroll | null
  lastPeriodEnd: string | null
  onCancel: () => void
  onSaved: (payroll: Payroll) => void
}) {
  const { staff, isLoading: isStaffLoading, error: staffError } = usePayrollStaff()
  const { savePayroll } = usePayrollActions()
  const [form, setForm] = useState<FormState>(() => initialState(payroll, lastPeriodEnd))
  const [isSaving, setIsSaving] = useState(false)
  const { periodStart, periodEnd, releaseDate, workingDays, entries } = form

  const periodDays =
    periodStart && periodEnd ? differenceInCalendarDays(parseISO(periodEnd), parseISO(periodStart)) + 1 : 0
  const isPeriodTooLong = periodDays > MAX_PERIOD_DAYS
  const isPeriodValid = periodDays > 0 && !isPeriodTooLong
  const earnings = usePayrollEarnings(
    isPeriodValid ? periodStart : "",
    isPeriodValid ? periodEnd : "",
    payroll?.id
  )

  function setWorkingDays(days: string[]) {
    const keep = new Set(days)
    setForm((prev) => ({
      ...prev,
      workingDays: [...keep].sort(),
      // Drop marks for days no longer worked, so a day removed and re-added starts as present.
      entries: Object.fromEntries(
        Object.entries(prev.entries).map(([id, entry]) => [
          id,
          { ...entry, marks: Object.fromEntries(Object.entries(entry.marks).filter(([iso]) => keep.has(iso))) },
        ])
      ),
    }))
  }

  function setPeriod(start: string, end: string) {
    setForm((prev) => ({ ...prev, periodStart: start, periodEnd: end }))
    setWorkingDays(defaultWorkingDays(start, end))
  }

  function updateEntry(userId: string, update: (entry: StaffEntry) => StaffEntry) {
    setForm((prev) => ({
      ...prev,
      entries: { ...prev.entries, [userId]: update(prev.entries[userId] ?? EMPTY_ENTRY) },
    }))
  }

  function toggleStaff(userId: string) {
    setForm((prev) => {
      if (!(userId in prev.entries)) return { ...prev, entries: { ...prev.entries, [userId]: EMPTY_ENTRY } }
      const { [userId]: _removed, ...rest } = prev.entries
      return { ...prev, entries: rest }
    })
  }

  const allSelected = staff.length > 0 && staff.every((person) => person.id in entries)

  function toggleAllStaff() {
    setForm((prev) => ({
      ...prev,
      entries: allSelected
        ? {}
        : Object.fromEntries(staff.map((person) => [person.id, prev.entries[person.id] ?? EMPTY_ENTRY])),
    }))
  }

  function setMark(userId: string, iso: string, status: PayrollDayStatus) {
    updateEntry(userId, (entry) => {
      const { [iso]: _previous, ...marks } = entry.marks
      return { ...entry, marks: status === "present" ? marks : { ...marks, [iso]: status } }
    })
  }

  // People in this draft who can't be paid any more (deactivated, or their daily rate was removed).
  const droppedNames = isStaffLoading || staffError
    ? []
    : (payroll?.payslips ?? [])
        .filter((slip) => !staff.some((person) => person.id === slip.userId))
        .map((slip) => slip.name)

  // Everything the review table, totals, validation and save need per person, computed once.
  const lines = staff
    .filter((person) => person.id in entries)
    .map((person) => {
      const entry = entries[person.id]
      const marks = Object.values(entry.marks)
      const halfCount = marks.filter((mark) => mark === "half").length
      const absentCount = marks.filter((mark) => mark === "absent").length
      const days = workingDays.length - absentCount - halfCount * 0.5
      const owed = earnings.rows.find((row) => row.userId === person.id)
      const basic = roundMoney(person.dailyRate * days)
      const commission = entry.includeCommission ? (owed?.commission ?? 0) : 0
      // Same rule as the server: no daily bonus on an absent day. A day outside this payroll's working
      // days follows what another payroll marked. Late bonuses (before this period) are always paid.
      const bonusItems = owed?.bonusItems ?? []
      const bonusItemsOwed = bonusItems.filter((item) =>
        !item.late && workingDays.includes(item.date) ? entry.marks[item.date] !== "absent" : !item.absentElsewhere
      )
      const bonusOwed = roundMoney(bonusItemsOwed.reduce((total, item) => total + item.amount, 0))
      const bonus = entry.includeBonus ? bonusOwed : 0
      const adjustments = filledItems(entry.adjustments)
      const deductions = filledItems(entry.deductions)
      const deductionTotal = itemsTotal(deductions)
      const gross = roundMoney(basic + commission + bonus + itemsTotal(adjustments))
      const net = roundMoney(gross - deductionTotal)

      const adjustmentError = itemsError(adjustments, "adjustments", person.firstName)
      let deductionError = itemsError(deductions, "deductions", person.firstName)
      let payError: string | null = null
      if (!adjustmentError && !deductionError && net <= 0 && !earnings.isLoading && !earnings.error) {
        if (deductionTotal > 0) {
          deductionError = `${person.firstName}'s deductions (${formatCurrency(deductionTotal)}) can't reach or exceed their pay (${formatCurrency(gross)}).`
        } else {
          payError = `${person.firstName} has no pay this period. Remove them or change their days.`
        }
      }
      return {
        person,
        entry,
        owed,
        bonusOwed,
        bonusDays: bonusItemsOwed.filter((item) => !item.late).length,
        lateBonusDays: bonusItemsOwed.filter((item) => item.late).map((item) => item.date),
        bonusDaysLost: bonusItems.length - bonusItemsOwed.length,
        days,
        halfCount,
        absentCount,
        basic,
        commission,
        bonus,
        adjustments,
        adjustmentError,
        gross,
        deductions,
        deductionTotal,
        deductionError,
        payError,
        net,
      }
    })

  const sum = (pick: (line: (typeof lines)[number]) => number) =>
    roundMoney(lines.reduce((total, line) => total + pick(line), 0))
  const totalDeductions = sum((line) => line.deductionTotal)
  const errors = lines.flatMap((line) =>
    [line.adjustmentError, line.deductionError, line.payError].filter((error) => error !== null)
  )
  const hasReview = isPeriodValid && lines.length > 0 && workingDays.length > 0
  const canSave =
    hasReview && releaseDate !== "" && errors.length === 0 && !earnings.isLoading && !earnings.error && !isSaving

  async function handleSave() {
    setIsSaving(true)
    try {
      const saved = await savePayroll(
        {
          periodStart,
          periodEnd,
          releaseDate,
          payslips: lines.map(({ person, entry, adjustments, deductions }) => ({
            userId: person.id,
            days: workingDays.map((date) => ({ date, status: entry.marks[date] ?? "present" })),
            adjustments: toPayrollItems(adjustments),
            deductions: toPayrollItems(deductions),
            includeCommission: entry.includeCommission,
            includeBonus: entry.includeBonus,
          })),
        },
        payroll?.id
      )
      toast.success("Draft saved. Review it, then approve.")
      onSaved(saved)
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to save payroll.")
      setIsSaving(false)
    }
  }

  return (
    <>
      <FormDialogHeader
        icon={HandCoinsIcon}
        title={payroll ? "Edit payroll draft" : "Run payroll"}
        description="Saved as a draft first. Staff see their payslip once you approve it."
      />

      <DialogBody>
        <div className="flex flex-col gap-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-6">
            <FormSection step={1} title="Pay period" description="Days covered and when pay is released">
              <Field>
                <FieldLabel htmlFor="payroll-period">Period</FieldLabel>
                <DateRangeFilter
                  id="payroll-period"
                  from={periodStart}
                  to={periodEnd}
                  onChange={setPeriod}
                  className="w-full"
                  ariaLabel="Pay period"
                />
                {isPeriodTooLong ? (
                  <p className="text-xs text-destructive">A pay period can be at most {MAX_PERIOD_DAYS} days.</p>
                ) : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="payroll-release-date">Release date</FieldLabel>
                <ReleaseDatePicker
                  value={releaseDate}
                  onChange={(next) => setForm((prev) => ({ ...prev, releaseDate: next }))}
                />
                <FieldDescription>Shown on the payslip and used as the expense date.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Working days</FieldLabel>
                <Popover>
                  <PopoverTrigger
                    disabled={!isPeriodValid}
                    render={<Button type="button" variant="outline" size="sm" className="w-full justify-start font-normal" />}
                  >
                    <CalendarIcon data-icon="inline-start" />
                    {countLabel(workingDays.length, "day")}
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="multiple"
                      defaultMonth={periodEnd ? parseISO(periodEnd) : undefined}
                      selected={workingDays.map((iso) => parseISO(iso))}
                      onSelect={(dates) => setWorkingDays((dates ?? []).map((date) => format(date, ISO)))}
                      disabled={isPeriodValid ? { before: parseISO(periodStart), after: parseISO(periodEnd) } : true}
                    />
                  </PopoverContent>
                </Popover>
                <FieldDescription>Monday to Saturday unless you change it.</FieldDescription>
              </Field>
            </FormSection>

            <FormSection
              step={2}
              title="Staff"
              description={staff.length > 0 ? `${lines.length} of ${staff.length} selected` : "Who is being paid"}
              action={
                staff.length > 0 ? (
                  <Button type="button" variant="ghost" size="sm" onClick={toggleAllStaff}>
                    {allSelected ? "Clear" : "Select all"}
                  </Button>
                ) : null
              }
            >
              {isStaffLoading ? (
                <div className="flex flex-col gap-2">
                  {Array.from({ length: 3 }).map((_, index) => (
                    <Skeleton key={index} className="h-12 w-full rounded-lg" />
                  ))}
                </div>
              ) : staffError ? (
                <p className="text-sm text-destructive">Couldn't load staff: {staffError}</p>
              ) : staff.length === 0 ? (
                <Empty className="border">
                  <EmptyMedia variant="icon">
                    <UsersIcon />
                  </EmptyMedia>
                  <EmptyTitle>No daily rate configured</EmptyTitle>
                  <EmptyDescription>Set one in Edit User first.</EmptyDescription>
                </Empty>
              ) : (
                <div className="-mr-1 flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
                  {staff.map((person) => {
                    const isSelected = person.id in entries
                    return (
                      <button
                        key={person.id}
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        onClick={() => toggleStaff(person.id)}
                        className={cn(
                          "flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-4 py-2 text-left text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          isSelected ? "border-primary bg-accent/50" : "border-border hover:bg-accent/30"
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">
                            {person.firstName} {person.lastName}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {formatCurrency(person.dailyRate)}/day
                          </span>
                        </span>
                        <span
                          aria-hidden
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                            isSelected ? "border-primary bg-primary text-primary-foreground" : "border-input"
                          )}
                        >
                          {isSelected && <CheckIcon className="size-3 stroke-3" />}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
              {droppedNames.length > 0 ? (
                <p className="text-xs text-destructive">
                  {droppedNames.join(", ")} will be removed: no longer active or no daily rate.
                </p>
              ) : null}
            </FormSection>
          </div>

          <FormSection
            step={3}
            title="Review"
            description="Click a person's days, extras, adjustments or deductions to change them."
          >
            {earnings.error ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-destructive">
                <TriangleAlertIcon aria-hidden className="size-4" />
                Couldn't load commissions and bonuses: {earnings.error}
                <Button type="button" variant="outline" size="sm" onClick={earnings.retry}>
                  Retry
                </Button>
              </div>
            ) : null}

            {hasReview ? (
              <>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className={HEAD_CLASS}>Staff</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Days</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Basic pay</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Commission + bonus</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Adjustments</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Deductions</TableHead>
                        <TableHead className={cn(HEAD_CLASS, "text-right")}>Net pay</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lines.map((line) => {
                        const { person, entry, owed } = line
                        const extras = roundMoney(line.commission + line.bonus)
                        return (
                          <TableRow key={person.id} className="hover:bg-transparent">
                            <TableCell className="px-4">
                              {person.firstName} {person.lastName}
                            </TableCell>

                            <TableCell className="px-4 text-right text-muted-foreground tabular-nums">
                              <Popover>
                                <PopoverTrigger className={CELL_TRIGGER_CLASS}>
                                  {line.days}
                                  {line.absentCount > 0 ? (
                                    <Badge variant="secondary" className="px-2 text-[10px]">
                                      {line.absentCount} absent
                                    </Badge>
                                  ) : null}
                                  {line.halfCount > 0 ? (
                                    <Badge variant="secondary" className="px-2 text-[10px]">
                                      {line.halfCount} half
                                    </Badge>
                                  ) : null}
                                </PopoverTrigger>
                                <PopoverContent align="end" className="max-h-80 w-auto overflow-y-auto p-4">
                                  <p className="mb-2 text-xs font-medium text-muted-foreground">
                                    {person.firstName}'s attendance
                                  </p>
                                  <p className="mb-2 text-xs text-muted-foreground">Absent days earn no Daily Team Bonus.</p>
                                  <div className="flex flex-col gap-2">
                                    {workingDays.map((iso) => (
                                      <div key={iso} className="flex items-center justify-between gap-4 text-sm">
                                        <span className="whitespace-nowrap">{format(parseISO(iso), "EEE, MMM d")}</span>
                                        <ToggleGroup
                                          aria-label={`${person.firstName} on ${format(parseISO(iso), "MMMM d")}`}
                                          value={[entry.marks[iso] ?? "present"]}
                                          onValueChange={(next) => {
                                            if (next[0]) setMark(person.id, iso, next[0] as PayrollDayStatus)
                                          }}
                                          className={SEGMENT_TRACK_CLASS}
                                        >
                                          {DAY_STATUS_OPTIONS.map((option) => (
                                            <Toggle
                                              key={option.value}
                                              value={option.value}
                                              className={cn(SEGMENT_CLASS, "text-xs")}
                                            >
                                              {option.label}
                                            </Toggle>
                                          ))}
                                        </ToggleGroup>
                                      </div>
                                    ))}
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </TableCell>

                            <TableCell className="px-4 text-right tabular-nums">{formatCurrency(line.basic)}</TableCell>

                            <TableCell className="px-4 text-right text-muted-foreground tabular-nums">
                              {earnings.isLoading ? (
                                <Skeleton className="ml-auto h-4 w-16" />
                              ) : (
                                <Popover>
                                  <PopoverTrigger className={CELL_TRIGGER_CLASS}>{formatCurrency(extras)}</PopoverTrigger>
                                  <PopoverContent align="end" className="w-80 p-4">
                                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                                      Not yet paid to {person.firstName}
                                    </p>
                                    <div className="flex flex-col gap-4 text-sm">
                                      <ExtraRow
                                        label="Layout commissions"
                                        detail={`${countLabel(owed?.commissionOrders ?? 0, "paid order")} up to the period's end`}
                                        amount={owed?.commission ?? 0}
                                        checked={entry.includeCommission}
                                        onCheckedChange={(checked) =>
                                          updateEntry(person.id, (prev) => ({ ...prev, includeCommission: checked }))
                                        }
                                      />
                                      <ExtraRow
                                        label="Daily Team Bonus"
                                        detail={`${countLabel(line.bonusDays, "day")} in this period${
                                          line.bonusDaysLost > 0 ? `, ${countLabel(line.bonusDaysLost, "absent day")} not paid` : ""
                                        }${line.lateBonusDays.length > 0 ? `, plus late bonus for ${formatDays(line.lateBonusDays)}` : ""}`}
                                        amount={line.bonusOwed}
                                        checked={entry.includeBonus}
                                        onCheckedChange={(checked) =>
                                          updateEntry(person.id, (prev) => ({ ...prev, includeBonus: checked }))
                                        }
                                      />
                                    </div>
                                  </PopoverContent>
                                </Popover>
                              )}
                            </TableCell>

                            {(["adjustments", "deductions"] as const).map((kind) => (
                              <TableCell key={kind} className="px-4 text-right text-muted-foreground tabular-nums">
                                <PayItemsCell
                                  kind={kind}
                                  heading={
                                    kind === "adjustments"
                                      ? `Added to ${person.firstName}'s pay`
                                      : `Deductions for ${person.firstName} · gross ${formatCurrency(line.gross)}`
                                  }
                                  items={entry[kind]}
                                  error={kind === "adjustments" ? line.adjustmentError : line.deductionError}
                                  onChange={(update) =>
                                    updateEntry(person.id, (prev) => ({ ...prev, [kind]: update(prev[kind]) }))
                                  }
                                />
                              </TableCell>
                            ))}

                            <TableCell className="px-4 text-right font-medium tabular-nums">
                              {formatCurrency(line.net)}
                              {line.deductionTotal > 0 ? (
                                <span className="block text-xs font-normal text-muted-foreground">
                                  {formatCurrency(line.gross)} gross
                                </span>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
                {errors.length > 0 ? (
                  <ul className="flex flex-col gap-1 text-sm text-destructive">
                    {errors.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                ) : null}
                <RecapStrip
                  items={[
                    { label: "Period", value: formatPeriod(periodStart, periodEnd) },
                    { label: "Gross", value: formatCurrency(sum((line) => line.gross)) },
                    ...(totalDeductions > 0
                      ? [{ label: "Deductions", value: `−${formatCurrency(totalDeductions)}` }]
                      : []),
                    { label: "Total net pay", value: formatCurrency(sum((line) => line.net)), emphasis: true },
                  ]}
                />
              </>
            ) : (
              <p className="rounded-lg border border-dashed px-4 py-4 text-center text-sm text-muted-foreground">
                Pick a pay period and at least one staff member to see the payout.
              </p>
            )}
          </FormSection>
        </div>
      </DialogBody>

      <DialogFooter>
        <Button variant="ghost" disabled={isSaving} onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!canSave} onClick={handleSave}>
          {isSaving ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
          {isSaving ? "Saving…" : "Save draft"}
        </Button>
      </DialogFooter>
    </>
  )
}

const PAY_ITEM_COPY: Record<PayItemKind, { noun: string; sign: string; placeholder: string }> = {
  adjustments: { noun: "adjustment", sign: "+", placeholder: "Remarks, e.g. Short last payout" },
  deductions: { noun: "deduction", sign: "−", placeholder: "Remarks, e.g. Cash advance" },
}

/** A person's adjustments or deductions: the total in the table, the lines in a popover. */
function PayItemsCell({
  kind,
  heading,
  items,
  error,
  onChange,
}: {
  kind: PayItemKind
  heading: string
  items: PayItem[]
  error: string | null
  onChange: (update: (items: PayItem[]) => PayItem[]) => void
}) {
  const { noun, sign, placeholder } = PAY_ITEM_COPY[kind]
  const filled = filledItems(items)
  const total = itemsTotal(filled)

  function updateItem(id: string, patch: Partial<Omit<PayItem, "id">>) {
    onChange((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  return (
    <Popover
      // Opening it empty starts on a blank row; closing drops rows left untouched.
      onOpenChange={(isOpen) =>
        onChange((prev) => (isOpen ? (prev.length === 0 ? [newItem()] : prev) : filledItems(prev)))
      }
    >
      <PopoverTrigger
        aria-label={total > 0 ? undefined : `Add ${noun}`}
        className={cn(CELL_TRIGGER_CLASS, error && "text-destructive")}
      >
        {total > 0 ? `${sign}${formatCurrency(total)}` : filled.length > 0 ? "—" : "Add"}
        {filled.length > 1 ? (
          <Badge variant="secondary" className="px-2 text-[10px]">
            {filled.length}
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-4">
        <p className="mb-2 text-xs font-medium text-muted-foreground">{heading}</p>
        <div className="flex flex-col gap-2">
          {items.map((item, index) => (
            <div key={item.id} className="flex items-center gap-2">
              <CurrencyInput
                aria-label={`${noun} ${index + 1} amount`}
                placeholder="0"
                wrapperClassName="w-24 shrink-0"
                value={item.amount}
                onChange={(event) => updateItem(item.id, { amount: event.target.value })}
              />
              <Input
                aria-label={`${noun} ${index + 1} remarks`}
                placeholder={placeholder}
                maxLength={REMARKS_MAX_LENGTH}
                value={item.remarks}
                onChange={(event) => updateItem(item.id, { remarks: event.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${noun} ${index + 1}`}
                onClick={() => onChange((prev) => prev.filter((other) => other.id !== item.id))}
              >
                <XIcon />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => onChange((prev) => [...prev, newItem()])}
          >
            <PlusIcon data-icon="inline-start" />
            Add {noun}
          </Button>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function ExtraRow({
  label,
  detail,
  amount,
  checked,
  onCheckedChange,
}: {
  label: string
  detail: string
  amount: number
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <span className="block">{label}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className={cn("tabular-nums", !checked && "text-muted-foreground line-through")}>
          {formatCurrency(amount)}
        </span>
        <Switch aria-label={`Include ${label.toLowerCase()}`} checked={checked} onCheckedChange={onCheckedChange} />
      </div>
    </div>
  )
}

/** Any date, future included: payday is often after the period ends. */
function ReleaseDatePicker({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [open, setOpen] = useState(false)
  // Two months back to a year ahead keeps a mistyped year out of Finance.
  const earliest = min([addWeeks(new Date(), -9), value ? parseISO(value) : new Date()])
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id="payroll-release-date"
        render={<Button type="button" variant="outline" size="sm" className="w-full justify-start font-normal" />}
      >
        <CalendarIcon data-icon="inline-start" />
        {value ? format(parseISO(value), "EEE, MMM d, yyyy") : "Pick a date"}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          defaultMonth={value ? parseISO(value) : undefined}
          selected={value ? parseISO(value) : undefined}
          onSelect={(date) => {
            if (!date) return
            onChange(format(date, ISO))
            setOpen(false)
          }}
          disabled={{ before: earliest, after: addWeeks(new Date(), 52) }}
        />
      </PopoverContent>
    </Popover>
  )
}

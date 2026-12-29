import { useMemo, useState, type ReactNode } from "react"
import { eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, parseISO, startOfWeek } from "date-fns"
import { CalendarDaysIcon } from "lucide-react"

import { DataCardField } from "@/components/data-card-list"
import { DotBadge } from "@/components/dot-badge"
import { Money } from "@/components/money"
import { OrderFormSectionHeader } from "@/components/orders/order-form-section-header"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DAILY_BONUS_START_DATE,
  useDailyBonusCalendarMonth,
  type DailyBonusDay,
  type DailyBonusSummary,
} from "@/lib/daily-bonus"
import { useSalesVisibility } from "@/lib/sales-visibility"
import { cn, formatCurrency } from "@/lib/utils"

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const WEEK_OPTIONS = { weekStartsOn: 1 } as const
const MONTH_NAMES = Array.from({ length: 12 }, (_, index) => format(new Date(2000, index, 1), "MMMM"))
// Same range as the "Daily Team Bonus by month" year filter.
const YEAR_LOOKBACK = 4
const NO_DAYS: DailyBonusDay[] = []
/** Why a day with sales has no bonus: days before the start earn nothing, whatever they reached. */
const noBonusLabel = (date: string) => (date < DAILY_BONUS_START_DATE ? "Not started" : "No tier")

/** The month as a calendar: which days reached a daily tier, which had sales but no tier, and which
 * had no staff sales. With enough width each day holds its own figures. Narrow (phones) a day is
 * only a colored dot, and tapping it shows its figures below. Opens on the current month; the filter picks an earlier one. */
export function DailyBonusCalendar({
  currentMonth,
  current,
  isCurrentLoading,
  isCurrentError,
}: {
  /** First day of the current month ("yyyy-MM-dd"): the starting month and the latest one to pick. */
  currentMonth: string
  /** The current month's summary, already loaded by the page. */
  current: DailyBonusSummary | null
  isCurrentLoading: boolean
  isCurrentError: boolean
}) {
  const { isVisible } = useSalesVisibility()
  const [pickedMonth, setPickedMonth] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  const month = pickedMonth ?? currentMonth
  const isCurrentMonth = month === currentMonth
  const picked = useDailyBonusCalendarMonth(isCurrentMonth ? null : month)
  const data = isCurrentMonth ? current : picked.data
  const isLoading = isCurrentMonth ? isCurrentLoading : picked.isLoading
  const isError = isCurrentMonth ? isCurrentError : picked.isError

  const days = data?.days ?? NO_DAYS
  // Manila today. Later days can't be picked; every day of a past month can.
  const todayDate = isCurrentMonth ? (data?.today.date ?? "") : ""
  const isFuture = (date: string) => isCurrentMonth && date > todayDate
  // Starts on today, or on a past month's last day with sales.
  const shownDate = selectedDate ?? (isCurrentMonth ? todayDate : days.at(-1)?.date)

  function changeMonth(next: string) {
    // Going back to this year can land on a month that hasn't started.
    setPickedMonth(next > currentMonth ? currentMonth : next)
    setSelectedDate(null)
  }

  // Null = a blank cell before the 1st or after the last day.
  const cells = useMemo(() => {
    if (!month) return []
    const monthStart = parseISO(month)
    return eachDayOfInterval({
      start: startOfWeek(monthStart, WEEK_OPTIONS),
      end: endOfWeek(endOfMonth(monthStart), WEEK_OPTIONS),
    }).map((date) => (isSameMonth(date, monthStart) ? format(date, "yyyy-MM-dd") : null))
  }, [month])
  const dayByDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days])
  const renderCells = (renderDay: (date: string) => ReactNode) =>
    cells.map((date, index) => (date ? renderDay(date) : <span key={`blank-${index}`} aria-hidden />))
  const daysEarned = days.filter((day) => day.pool > 0).length

  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <OrderFormSectionHeader
            icon={CalendarDaysIcon}
            title="Bonus calendar"
            description={
              isLoading || isError
                ? "Team sales and bonus per day"
                : `${daysEarned} ${daysEarned === 1 ? "day" : "days"} reached a tier`
            }
          />
          {currentMonth ? <MonthFilter month={month} currentMonth={currentMonth} onChange={changeMonth} /> : null}
        </div>
      </CardHeader>
      <CardContent className="@container px-0">
        {isLoading ? (
          <div className="px-4 pb-4">
            <Skeleton className="h-80 w-full" />
          </div>
        ) : isError ? (
          <div className="px-4 pb-4">
            <Empty className="border">
              <EmptyMedia variant="icon">
                <CalendarDaysIcon />
              </EmptyMedia>
              <EmptyTitle>Couldn't load this month</EmptyTitle>
              <EmptyDescription>Try refreshing the page.</EmptyDescription>
            </Empty>
          </div>
        ) : (
          <>
            <div className="hidden grid-cols-7 gap-2 px-4 pb-4 @3xl:grid">
              <WeekdayHeadings />
              {renderCells((date) => (
                <DayFigures
                  key={date}
                  date={date}
                  day={dayByDate.get(date)}
                  isToday={date === todayDate}
                  isFuture={isFuture(date)}
                  showSales={isVisible}
                />
              ))}
            </div>

            <div className="flex flex-col gap-4 px-4 pb-4 @3xl:hidden">
              <div className="grid grid-cols-7 gap-1">
                <WeekdayHeadings />
                {renderCells((date) => (
                  <DayDot
                    key={date}
                    date={date}
                    day={dayByDate.get(date)}
                    isToday={date === todayDate}
                    isFuture={isFuture(date)}
                    isSelected={date === shownDate}
                    onSelect={() => setSelectedDate(date)}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <DotBadge dotClassName="bg-order-status-teal">Tier reached</DotBadge>
                <DotBadge dotClassName="bg-muted-foreground">Sales, no bonus</DotBadge>
              </div>
              {shownDate ? <DayDetails date={shownDate} day={dayByDate.get(shownDate)} showSales={isVisible} /> : null}
            </div>

            <dl className="grid grid-cols-2 gap-4 border-t bg-muted/40 p-4 text-sm">
              <DataCardField label="Month sales" className="tabular-nums">
                <Money amount={data?.totalStaffSales ?? 0} hidden={!isVisible} />
              </DataCardField>
              <DataCardField label="Month paid out" className="font-semibold tabular-nums">
                {formatCurrency(data?.pool ?? 0)}
              </DataCardField>
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function MonthFilter({
  month,
  currentMonth,
  onChange,
}: {
  month: string
  currentMonth: string
  onChange: (month: string) => void
}) {
  const year = Number(month.slice(0, 4))
  const monthNumber = month.slice(5, 7)
  const currentYear = Number(currentMonth.slice(0, 4))
  return (
    <div className="flex items-center gap-2">
      <Select value={monthNumber} onValueChange={(value) => value && onChange(`${year}-${value}-01`)}>
        <SelectTrigger size="sm" aria-label="Calendar month" className="w-32 text-xs">
          <SelectValue>{MONTH_NAMES[Number(monthNumber) - 1]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {MONTH_NAMES.map((name, index) => {
            const value = String(index + 1).padStart(2, "0")
            return (
              <SelectItem key={value} value={value} disabled={`${year}-${value}-01` > currentMonth}>
                {name}
              </SelectItem>
            )
          })}
        </SelectContent>
      </Select>
      <Select value={String(year)} onValueChange={(value) => value && onChange(`${value}-${monthNumber}-01`)}>
        <SelectTrigger size="sm" aria-label="Calendar year" className="w-24 text-xs">
          <SelectValue>{year}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: YEAR_LOOKBACK + 1 }, (_, index) => String(currentYear - index)).map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function WeekdayHeadings() {
  // Hidden from screen readers: each day already says its own weekday.
  return WEEKDAYS.map((weekday) => (
    <span key={weekday} aria-hidden className="text-center text-xs font-medium text-muted-foreground">
      {weekday}
    </span>
  ))
}

type DayProps = { date: string; day: DailyBonusDay | undefined; isToday: boolean; isFuture: boolean }

const dayClass = ({ day, isToday, isFuture }: Omit<DayProps, "date">) =>
  cn(
    "flex min-w-0 flex-col gap-1 rounded-lg border",
    isFuture && "border-dashed opacity-50",
    day && day.pool > 0
      ? "border-order-status-teal/40 bg-order-status-teal/15"
      : day
        ? "bg-muted"
        : "text-muted-foreground",
    isToday && "ring-1 ring-order-status-violet"
  )

function DayNumber({ date, isToday }: { date: string; isToday: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-6 min-w-6 items-center justify-center self-center rounded-full text-sm font-medium tabular-nums @3xl:self-start",
        isToday && "bg-order-status-violet text-white"
      )}
    >
      {format(parseISO(date), "d")}
    </span>
  )
}

/** Wide layout: a day with its figures written in it. */
function DayFigures({ showSales, ...props }: DayProps & { showSales: boolean }) {
  const { date, day, isToday } = props
  return (
    <div className={cn(dayClass(props), "min-h-24 p-2 text-xs")}>
      <span className="sr-only">
        {format(parseISO(date), "EEEE, MMMM d")}
        {isToday ? ", today" : ""}
      </span>
      <DayNumber date={date} isToday={isToday} />
      {day ? (
        <div className="flex min-w-0 flex-col tabular-nums">
          <Money amount={day.totalStaffSales} hidden={!showSales} className="text-sm font-semibold" />
          <span className={cn(day.pool === 0 && "text-muted-foreground")}>
            {day.pool > 0 ? `${formatCurrency(day.pool)} each` : noBonusLabel(date)}
          </span>
          <span className="text-muted-foreground">
            {day.sellers} {day.sellers === 1 ? "seller" : "sellers"}
          </span>
          {day.absentSellers > 0 ? <span className="text-muted-foreground">{day.absentSellers} absent</span> : null}
        </div>
      ) : null}
    </div>
  )
}

/** Narrow layout: a day as a button with a dot. Its figures are in DayDetails. */
function DayDot({ isSelected, onSelect, ...props }: DayProps & { isSelected: boolean; onSelect: () => void }) {
  const { date, day, isToday, isFuture } = props
  const reachedTier = day !== undefined && day.pool > 0
  const status = day ? (reachedTier ? ", tier reached" : `, ${noBonusLabel(date).toLowerCase()}`) : isFuture ? "" : ", no staff sales"
  return (
    <button
      type="button"
      aria-label={`${format(parseISO(date), "EEEE, MMMM d")}${isToday ? ", today" : ""}${status}`}
      aria-pressed={isSelected}
      disabled={isFuture}
      onClick={onSelect}
      className={cn(
        dayClass(props),
        "min-h-12 p-1 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        !isFuture && "cursor-pointer hover:border-primary/60",
        isSelected && "ring-2 ring-primary"
      )}
    >
      <DayNumber date={date} isToday={isToday} />
      {day ? (
        <span
          className={cn("size-2 self-center rounded-full", reachedTier ? "bg-order-status-teal" : "bg-muted-foreground")}
        />
      ) : null}
    </button>
  )
}

/** Narrow layout only: the picked day's figures. */
function DayDetails({
  date,
  day,
  showSales,
}: {
  date: string
  day: DailyBonusDay | undefined
  showSales: boolean
}) {
  return (
    <section aria-live="polite" className="flex flex-col gap-4 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">{format(parseISO(date), "EEEE, MMMM d")}</h3>
      {day ? (
        <dl className="grid grid-cols-2 gap-4">
          <DataCardField label="Team sales" className="tabular-nums">
            <Money amount={day.totalStaffSales} hidden={!showSales} />
          </DataCardField>
          <DataCardField label="Bonus each" className="tabular-nums">
            {day.pool > 0 ? formatCurrency(day.pool) : <span className="text-muted-foreground">{noBonusLabel(date)}</span>}
          </DataCardField>
          <DataCardField label="Sellers" className="tabular-nums">
            {day.sellers}
            {day.absentSellers > 0 ? (
              <span className="block text-xs text-muted-foreground">{day.absentSellers} absent, no bonus</span>
            ) : null}
          </DataCardField>
          <DataCardField label="Paid out" className="tabular-nums">
            {day.payout > 0 ? (
              <span className="font-semibold">{formatCurrency(day.payout)}</span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </DataCardField>
        </dl>
      ) : (
        <p className="text-muted-foreground">No staff sales</p>
      )}
    </section>
  )
}

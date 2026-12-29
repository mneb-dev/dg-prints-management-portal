import { useEffect, useState } from "react"
import { CheckIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useSettings, useSettingsActions } from "@/lib/settings"

const SAVED_FLASH_MS = 2000
/** Mirrors the server's MAX_DAILY_BONUS_PAYMENT_DAYS. */
const MAX_DAYS = 365

/** Returns the error to show, or null when `value` is a whole number of days from 0 to 365. */
function validate(value: string): string | null {
  const days = Number(value)
  if (value.trim() === "" || !Number.isInteger(days) || days < 0 || days > MAX_DAYS) {
    return `Enter a whole number from 0 to ${MAX_DAYS}.`
  }
  return null
}

/** How long a customer has to finish paying for an order to count toward the Daily Team Bonus. */
export function DailyBonusPaymentLimitCard() {
  const { settings, isLoading } = useSettings()
  const { updateSettings } = useSettingsActions()
  const [draft, setDraft] = useState(() => String(settings.dailyBonusPaymentDays))
  const [isSaving, setIsSaving] = useState(false)
  const [justSaved, setJustSaved] = useState(false)

  useEffect(() => {
    setDraft(String(settings.dailyBonusPaymentDays))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.updatedAt])

  useEffect(() => {
    if (!justSaved) return
    const timer = window.setTimeout(() => setJustSaved(false), SAVED_FLASH_MS)
    return () => window.clearTimeout(timer)
  }, [justSaved])

  const error = validate(draft)
  const dirty = !error && Number(draft) !== settings.dailyBonusPaymentDays

  async function handleSave() {
    if (!dirty || isSaving) return
    setIsSaving(true)
    try {
      await updateSettings({ dailyBonusPaymentDays: Number(draft) })
      setJustSaved(true)
      toast.success("Payment limit updated.")
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to update the payment limit.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4 shadow-[var(--shadow-soft)]">
      <Field data-invalid={!!error}>
        <FieldLabel htmlFor="settings-daily-bonus-payment-days">Payment limit</FieldLabel>
        <div className="relative w-full sm:w-36">
          <Input
            id="settings-daily-bonus-payment-days"
            type="number"
            min={0}
            max={MAX_DAYS}
            step={1}
            inputMode="numeric"
            className="h-8 pr-12 tabular-nums"
            value={draft}
            disabled={isLoading}
            aria-invalid={!!error}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && handleSave()}
          />
          <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-muted-foreground">
            days
          </span>
        </div>
        <FieldError>{error}</FieldError>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={handleSave} disabled={!dirty || isSaving || isLoading}>
            {isSaving && <Spinner data-icon="inline-start" />}
            Save
          </Button>
          {(dirty || error) && !isSaving ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => setDraft(String(settings.dailyBonusPaymentDays))}>
                Reset
              </Button>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <span aria-hidden className="size-2 rounded-full bg-order-status-gold" />
                Unsaved changes
              </span>
            </>
          ) : justSaved ? (
            <span
              role="status"
              className="flex animate-in items-center gap-1 text-xs font-medium text-order-status-teal duration-200 fade-in-0 motion-reduce:animate-none"
            >
              <CheckIcon aria-hidden className="size-3.5 stroke-3" />
              Saved
            </span>
          ) : null}
        </div>
        <FieldDescription>
          An order counts toward the Daily Team Bonus only if it's fully paid within this many days of being created. 0 means
          the same day. Changing it affects every day not yet paid in payroll.
        </FieldDescription>
      </Field>
    </div>
  )
}

"use client"

import { InputField } from "@chatbotx.io/ui/components/form/input-field"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Calendar } from "@chatbotx.io/ui/components/ui/calendar"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@chatbotx.io/ui/components/ui/dropdown-menu"
import { Form } from "@chatbotx.io/ui/components/ui/form"
import { zodResolver } from "@hookform/resolvers/zod"
import { startOfDay, subDays } from "date-fns"
import { Calendar1Icon, RotateCwIcon } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useEffect, useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import {
  type AnalysisFilterSchema,
  analysisFilterSchema,
  type PresetOption,
} from "../schemas"
import {
  buildPresetRange,
  calendarDay,
  type DateRangeResult,
  NAMED_PRESETS,
  wholeDays,
} from "../utils/preset-range"

export type { DateRangeResult } from "../utils/preset-range"

/**
 * Store-agnostic date-range preset filter — the refresh button, preset
 * dropdown, and custom-range calendar dialog shared by the Contacts,
 * Conversations, and Ads analytics dashboards.
 *
 * Deliberately has no knowledge of `useAnalysisStore` or any fetching layer:
 * it only tracks its own preset/dialog/range local state and reports every
 * applied range through `onChange`. Callers that need to also drive the
 * shared analytics store (Contacts/Conversations) wrap this in
 * `AnalysisFilterForm`; callers that are URL-driven (Ads) call it directly.
 */
export type DateRangePresetFilterProps = {
  initialFrom?: number
  initialTo?: number
  defaultPreset?: PresetOption
  workspaceCreatedAt?: Date
  /**
   * How far back the underlying data actually goes, in days. Presets reaching
   * past it are hidden and the custom calendar refuses those days, so a
   * dashboard whose rows are purged on a retention window cannot be asked for a
   * range it can only answer with zeroes — which reads as "nothing ever
   * happened" rather than "this data is gone".
   *
   * Omitted (the default) means unlimited: every existing caller is unchanged.
   */
  maxRangeDays?: number
  /**
   * IANA zone whose midnights bound the days. Omitted (the default) means the
   * viewer's own days. With it the filter also names the hours the range covers
   * on the viewer's clock, because its days no longer begin at their midnight.
   */
  timezone?: string
  onChange: (range: DateRangeResult) => void
}

/** Translation key per preset, so the trigger label and the dropdown items are
 * driven by one list instead of two hand-maintained ladders that can drift. */
const PRESET_LABEL_KEYS: Record<PresetOption, string> = {
  today: "fields.today.label",
  yesterday: "fields.yesterday.label",
  last7: "fields.last7days.label",
  last30: "fields.last30days.label",
  thisMonth: "fields.thisMonth.label",
  lastMonth: "fields.lastMonth.label",
  lifeTime: "fields.lifeTime.label",
  custom: "fields.customRange.label",
}

/** The oldest day a `maxRangeDays`-bounded filter may reach, or `null` when the
 * caller set no bound. Inclusive: `maxRangeDays: 30` allows today plus the 29
 * days before it, matching how `last30` is built. */
function getEarliestSelectableDay(
  maxRangeDays?: number,
  timezone?: string,
): Date | null {
  if (!maxRangeDays || maxRangeDays <= 0) {
    return null
  }
  return startOfDay(
    subDays(calendarDay(new Date(), timezone), maxRangeDays - 1),
  )
}

const toLocalDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`

/**
 * The preset a given range currently corresponds to (by local calendar day),
 * or `"custom"` when it matches none — so a URL-driven consumer (Ads) can label
 * a restored range with the right preset instead of always showing the default.
 * A fixed range that used to be e.g. "Last 7 days" resolves to `"custom"` once
 * "today" moves on, which is correct: it is now a specific window, not a preset.
 */
export function resolvePresetOption(
  range: DateRangeResult,
  workspaceCreatedAt?: Date,
): PresetOption {
  const fromKey = toLocalDateKey(range.from)
  const toKey = toLocalDateKey(range.to)
  const matched = NAMED_PRESETS.find((preset) => {
    const candidate = buildPresetRange(preset, { workspaceCreatedAt })
    return (
      toLocalDateKey(candidate.from) === fromKey &&
      toLocalDateKey(candidate.to) === toKey
    )
  })
  return matched ?? "custom"
}

export function DateRangePresetFilter({
  initialFrom,
  initialTo,
  defaultPreset = "last7",
  workspaceCreatedAt,
  maxRangeDays,
  timezone,
  onChange,
}: DateRangePresetFilterProps) {
  const t = useTranslations()
  const locale = useLocale()

  const form = useForm<AnalysisFilterSchema>({
    resolver: zodResolver(analysisFilterSchema),
    defaultValues: {
      preset: defaultPreset,
      ...buildPresetRange("last7", { timezone }),
    },
  })

  const [preset, setPreset] = useState<PresetOption>(defaultPreset)
  const [dialogOpen, setDialogOpen] = useState<boolean>(false)
  const [customRange, setCustomRange] = useState<DateRangeResult | undefined>(
    undefined,
  )

  const initialRange: DateRangeResult | null = useMemo(() => {
    if (typeof initialFrom === "number" && typeof initialTo === "number") {
      return { from: new Date(initialFrom), to: new Date(initialTo) }
    }
    if (defaultPreset === "custom") {
      return null
    }
    return buildPresetRange(defaultPreset, { timezone, workspaceCreatedAt })
  }, [initialFrom, initialTo, defaultPreset, timezone, workspaceCreatedAt])

  const [range, setRange] = useState<DateRangeResult | null>(initialRange)

  const rangeText = useMemo(() => {
    if (!range) {
      return t("analytics.selectRange")
    }
    const fromDate = calendarDay(range.from, timezone)
    const toDate = calendarDay(range.to, timezone)
    const options: Intl.DateTimeFormatOptions = {
      month: "short",
      day: "numeric",
      year: "numeric",
    }
    if (fromDate.toDateString() === toDate.toDateString()) {
      return fromDate.toLocaleDateString(locale, options)
    }
    return `${fromDate.toLocaleDateString(
      locale,
      options,
    )} - ${toDate.toLocaleDateString(locale, options)}`
  }, [locale, range, t, timezone])

  // The viewer's clock is not the server's, so this waits for the browser.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const hoursText = useMemo(() => {
    if (!(mounted && timezone && range)) {
      return null
    }
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).formatRange(range.from, range.to)
  }, [locale, mounted, range, timezone])

  const applyRange = (r: DateRangeResult) => {
    setRange(r)
    onChange(r)
    form.setValue("from", r.from, { shouldDirty: true })
    form.setValue("to", r.to, { shouldDirty: true })
  }

  const handlePresetChange = (value: PresetOption) => {
    setPreset(value)
    if (value === "custom") {
      setDialogOpen(true)
      return
    }
    applyRange(buildPresetRange(value, { timezone, workspaceCreatedAt }))
  }

  const canApplyCustom = !!(customRange?.from && customRange?.to)

  const earliestSelectableDay = useMemo(
    () => getEarliestSelectableDay(maxRangeDays, timezone),
    [maxRangeDays, timezone],
  )

  /** Presets to offer: everything, minus the ones reaching past the retention
   * bound. `custom` always stays — the calendar enforces the bound itself. */
  const availablePresets = useMemo<PresetOption[]>(() => {
    const named = earliestSelectableDay
      ? NAMED_PRESETS.filter(
          (option) =>
            calendarDay(
              buildPresetRange(option, { timezone, workspaceCreatedAt }).from,
              timezone,
            ) >= earliestSelectableDay,
        )
      : NAMED_PRESETS
    return [...named, "custom"]
  }, [earliestSelectableDay, timezone, workspaceCreatedAt])

  const clearRange = () => {
    setRange(null)
    setCustomRange(undefined)
  }

  return (
    <Form {...form}>
      <form className="flex flex-wrap items-end justify-end gap-2 sm:gap-3">
        <Button
          onClick={() => handlePresetChange("last7")}
          type="button"
          variant="outline"
        >
          <RotateCwIcon />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label={t("analytics.dateFilterPreset")}
                id="date-range-preset"
                onClick={(e) => {
                  if (preset === "custom") {
                    e.preventDefault()
                    setDialogOpen(true)
                  }
                }}
                type="button"
                variant="outline"
              >
                <Calendar1Icon />
                {preset === "custom" ? rangeText : t(PRESET_LABEL_KEYS[preset])}
              </Button>
            }
          />
          <DropdownMenuContent>
            <DropdownMenuGroup>
              {availablePresets.map((option) => (
                <DropdownMenuItem
                  key={option}
                  onClick={() => handlePresetChange(option)}
                >
                  {t(PRESET_LABEL_KEYS[option])}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {hoursText && (
          <p className="w-full text-end text-muted-foreground text-xs">
            {hoursText}
          </p>
        )}

        {/* Hidden fields bound to form for consumers; numbers as requested */}
        <InputField formItemClassName="hidden" name="from" type="hidden" />
        <InputField formItemClassName="hidden" name="to" type="hidden" />

        {/* Custom range dialog */}
        <Dialog onOpenChange={setDialogOpen} open={dialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("fields.customRange.label")}</DialogTitle>
            </DialogHeader>
            <div className="p-1">
              <Calendar
                className="w-full"
                disabled={{
                  after: calendarDay(new Date(), timezone),
                  ...(earliestSelectableDay && {
                    before: earliestSelectableDay,
                  }),
                }}
                mode="range"
                onSelect={(r) => {
                  if (!(r?.from && r?.to)) {
                    setCustomRange(undefined)
                    return
                  }
                  setCustomRange({ from: r.from, to: r.to })
                }}
                selected={customRange}
                showOutsideDays
              />
            </div>
            <DialogFooter>
              <Button onClick={clearRange} type="button" variant="ghost">
                {t("actions.clear")}
              </Button>
              <Button
                disabled={!canApplyCustom}
                onClick={() => {
                  const fromDate = customRange?.from
                  if (!fromDate) {
                    return
                  }
                  const toDate = customRange?.to
                  if (!toDate) {
                    return
                  }
                  applyRange(
                    wholeDays({ from: fromDate, to: toDate }, timezone),
                  )
                  setDialogOpen(false)
                }}
                type="button"
              >
                {t("actions.continue")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </form>
    </Form>
  )
}

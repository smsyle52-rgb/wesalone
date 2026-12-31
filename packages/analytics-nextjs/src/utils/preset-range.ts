import {
  endOfDay,
  endOfMonth,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from "date-fns"
import type { PresetOption } from "../schemas"

export type DateRangeResult = {
  from: Date
  to: Date
}

export type NamedPreset = Exclude<PresetOption, "custom">

// 2020 aligns with the earliest TimescaleDB hypertable partition; data before
// this date is not expected to exist and a wider floor wastes partition scans.
const LIFETIME_FLOOR = new Date("2020-01-01T00:00:00.000Z")

/**
 * What the clock of `timezone` shows at `instant`, as if that reading were UTC.
 * Going through UTC keeps the arithmetic free of the runtime's own summer time.
 */
function clockReading(instant: number, timezone: string): number {
  const parts: Record<string, number> = {}
  for (const { type, value } of new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant)) {
    parts[type] = Number(value)
  }
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
}

/** The instant at which the calendar day of `day` (its LOCAL fields) begins in `timezone`. */
function dayStart(day: Date, timezone: string): Date {
  const target = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())
  // The first pass is off by the offset itself, the second by a summer time
  // change between the guess and the answer.
  let instant = target
  for (let pass = 0; pass < 2; pass++) {
    instant -= clockReading(instant, timezone) - target
  }
  return new Date(instant)
}

/**
 * A LOCAL date on the calendar day that `instant` falls on in `timezone`, so
 * date-fns can count days and months on that zone's calendar. Noon, because no
 * zone changes its clock then. Without a zone the instant itself.
 */
export function calendarDay(instant: Date, timezone?: string): Date {
  if (!timezone) {
    return instant
  }
  const reading = new Date(clockReading(instant.getTime(), timezone))
  return new Date(
    reading.getUTCFullYear(),
    reading.getUTCMonth(),
    reading.getUTCDate(),
    12,
  )
}

/**
 * The whole days from `from` to `to` (their LOCAL calendar days) as instants:
 * the viewer's own days, or with `timezone` the same calendar days there.
 */
export function wholeDays(
  { from, to }: DateRangeResult,
  timezone?: string,
): DateRangeResult {
  if (!timezone) {
    return { from: startOfDay(from), to: endOfDay(to) }
  }
  const next = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1, 12)
  return {
    from: dayStart(from, timezone),
    to: new Date(dayStart(next, timezone).getTime() - 1),
  }
}

/** First and last calendar day of every named preset, counted from `today`. */
const PRESET_DAYS: Record<
  NamedPreset,
  (today: Date, createdOn?: Date) => DateRangeResult
> = {
  today: (today) => ({ from: today, to: today }),
  yesterday: (today) => ({ from: subDays(today, 1), to: subDays(today, 1) }),
  last7: (today) => ({ from: subDays(today, 6), to: today }),
  last30: (today) => ({ from: subDays(today, 29), to: today }),
  thisMonth: (today) => ({ from: startOfMonth(today), to: endOfMonth(today) }),
  lastMonth: (today) => {
    const start = startOfMonth(subMonths(today, 1))
    return { from: start, to: endOfMonth(start) }
  },
  lifeTime: (today, createdOn) => ({
    from: createdOn && createdOn > LIFETIME_FLOOR ? createdOn : LIFETIME_FLOOR,
    to: today,
  }),
}

export const NAMED_PRESETS = Object.keys(PRESET_DAYS) as NamedPreset[]

/**
 * The range a named preset stands for right now. With `timezone` the days begin
 * and end at midnight there instead of at the viewer's midnight, so a report can
 * be laid beside one that counts in another zone (an ad account's, for example).
 */
export function buildPresetRange(
  preset: NamedPreset,
  {
    timezone,
    workspaceCreatedAt,
  }: { timezone?: string; workspaceCreatedAt?: Date } = {},
): DateRangeResult {
  return wholeDays(
    PRESET_DAYS[preset](
      calendarDay(new Date(), timezone),
      workspaceCreatedAt && calendarDay(workspaceCreatedAt, timezone),
    ),
    timezone,
  )
}

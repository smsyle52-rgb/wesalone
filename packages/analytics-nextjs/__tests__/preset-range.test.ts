import { endOfDay, startOfDay, subDays } from "date-fns"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  buildPresetRange,
  calendarDay,
  NAMED_PRESETS,
  wholeDays,
} from "../src/utils/preset-range"

const LA = "America/Los_Angeles"
const iso = ({ from, to }: { from: Date; to: Date }) => [
  from.toISOString(),
  to.toISOString(),
]

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("days of another time zone", () => {
  test("today there is still yesterday's date while the viewer is past midnight", () => {
    // 1:30 in the night of 1 January in Aden, 14:30 on 31 December there.
    vi.setSystemTime(new Date("2026-12-31T22:30:00.000Z"))
    const range = (preset: Parameters<typeof buildPresetRange>[0]) =>
      iso(buildPresetRange(preset, { timezone: LA }))

    expect(range("today")).toEqual([
      "2026-12-31T08:00:00.000Z",
      "2027-01-01T07:59:59.999Z",
    ])
    expect(range("yesterday")).toEqual([
      "2026-12-30T08:00:00.000Z",
      "2026-12-31T07:59:59.999Z",
    ])
    expect(range("last7")).toEqual([
      "2026-12-25T08:00:00.000Z",
      "2027-01-01T07:59:59.999Z",
    ])
    expect(range("last30")[0]).toBe("2026-12-02T08:00:00.000Z")
    expect(range("thisMonth")).toEqual([
      "2026-12-01T08:00:00.000Z",
      "2027-01-01T07:59:59.999Z",
    ])
    expect(range("lastMonth")).toEqual([
      "2026-11-01T07:00:00.000Z",
      "2026-12-01T07:59:59.999Z",
    ])
  })

  test("the day turns at that zone's midnight, not a moment earlier", () => {
    vi.setSystemTime(new Date("2026-12-31T07:59:59.999Z"))
    expect(buildPresetRange("today", { timezone: LA }).from.toISOString()).toBe(
      "2026-12-30T08:00:00.000Z",
    )
    vi.setSystemTime(new Date("2026-12-31T08:00:00.000Z"))
    expect(buildPresetRange("today", { timezone: LA }).from.toISOString()).toBe(
      "2026-12-31T08:00:00.000Z",
    )
  })

  test("days have 23 and 25 hours when summer time changes", () => {
    const hours = (instant: string) => {
      vi.setSystemTime(new Date(instant))
      const { from, to } = buildPresetRange("today", { timezone: LA })
      return (to.getTime() + 1 - from.getTime()) / 3_600_000
    }
    expect(hours("2027-03-14T20:00:00.000Z")).toBe(23)
    expect(hours("2027-07-01T20:00:00.000Z")).toBe(24)
    expect(hours("2027-11-07T20:00:00.000Z")).toBe(25)
  })

  test("life time begins with the day the workspace was made there", () => {
    vi.setSystemTime(new Date("2026-12-31T22:30:00.000Z"))
    expect(
      buildPresetRange("lifeTime", {
        timezone: LA,
        workspaceCreatedAt: new Date("2026-12-20T03:00:00.000Z"),
      }).from.toISOString(),
    ).toBe("2026-12-19T08:00:00.000Z")
  })

  test("picked calendar days are the same days there", () => {
    expect(
      iso(
        wholeDays(
          { from: new Date(2026, 11, 30), to: new Date(2026, 11, 31) },
          LA,
        ),
      ),
    ).toEqual(["2026-12-30T08:00:00.000Z", "2027-01-01T07:59:59.999Z"])
  })

  test.each([
    "Asia/Aden",
    "Asia/Kolkata",
    "Pacific/Auckland",
    "America/St_Johns",
    "UTC",
  ])("%s: consecutive days meet without a gap all year", (timezone) => {
    let previous: number | undefined
    for (let day = 0; day < 366; day++) {
      const date = new Date(2027, 0, 1 + day)
      const { from, to } = wholeDays({ from: date, to: date }, timezone)
      const shown = calendarDay(from, timezone)
      expect([shown.getMonth(), shown.getDate()]).toEqual([
        date.getMonth(),
        date.getDate(),
      ])
      if (previous !== undefined) {
        expect(from.getTime()).toBe(previous)
      }
      previous = to.getTime() + 1
    }
  })
})

test("without a zone every preset keeps the viewer's own days", () => {
  vi.setSystemTime(new Date(2026, 10, 15, 12))
  const now = new Date()
  expect(buildPresetRange("today")).toEqual({
    from: startOfDay(now),
    to: endOfDay(now),
  })
  expect(buildPresetRange("last7")).toEqual({
    from: startOfDay(subDays(now, 6)),
    to: endOfDay(now),
  })
  for (const preset of NAMED_PRESETS) {
    const { from, to } = buildPresetRange(preset)
    expect(from).toEqual(startOfDay(from))
    expect(to).toEqual(endOfDay(to))
  }
})

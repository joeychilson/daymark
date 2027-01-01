import { describe, expect, test, afterEach, beforeEach } from "bun:test"
import { archived, daily, localDay, planAt, scheduled, setValue, shift, startMonth, startWeek, streaks, totals, validDay, week, type Change } from "../src/habits"
import { Store } from "../src/store"

export const walk = {
  type: "save" as const, name: "Long walk", icon: "sneaker-move", color: "green", kind: "minutes" as const,
  unit: "", step: 10, goal: 20, days: week, from: "",
}

let db: Store
let today: string
let yesterday: string
let id: string
const run = (change: Change, day = today) => db.change(crypto.randomUUID(), change, day)
const record = (day: string, value: number) => run({ type: "log", day, id, value })
const first = () => db.snapshot().activities[0]

beforeEach(() => {
  db = new Store(":memory:")
  today = localDay()
  yesterday = shift(today, -1)
  run({ ...walk, from: yesterday })
  id = first().id
})
afterEach(() => db.db.close())

describe("dates", () => {
  test("the day turns at local midnight across spring forward and fall back", () => {
    expect(localDay("America/Chicago", new Date("2026-03-08T05:59:00Z"))).toBe("2026-03-07")
    expect(localDay("America/Chicago", new Date("2026-03-08T06:00:00Z"))).toBe("2026-03-08")
    expect(localDay("America/Chicago", new Date("2026-11-02T05:30:00Z"))).toBe("2026-11-01")
  })
  test("devices in different places each keep their own day", () => {
    const east = localDay("Pacific/Kiritimati"), west = localDay("Pacific/Pago_Pago")
    const log = (day: string, device: string) => run({ type: "log", id, day, value: 20 }, device)
    log(east, east)
    log(west, west)
    expect(Object.keys(first().entries).sort()).toEqual([west, east])
    expect(() => log(east, west)).toThrow("Choose today or an earlier date.")
    for (const wrong of [shift(east, 1), shift(west, -2), "", null as unknown as string])
      expect(() => log(west, wrong)).toThrow("Check the date on this device.")
  })
  test("crosses leap days, years, month ends and week boundaries", () => {
    expect(shift("2024-02-28", 1)).toBe("2024-02-29")
    expect(startMonth("2026-03-31", -1)).toBe("2026-02-01")
    expect(startWeek("2026-01-01", true)).toBe("2025-12-28")
    expect(startWeek("2026-01-01", false)).toBe("2025-12-29")
    for (const bad of ["1899-01-01", "2026-02-29", "2024-13-01", "2024-2-13", "not a date"]) expect(validDay(bad)).toBeFalse()
    expect(() => record(shift(today, 1), 10)).toThrow()
    expect(() => record("2022-02-29", 10)).toThrow()
  })
})

describe("history", () => {
  test("each scheduled goal grows an equal share of the day's plant, capped at its target", () => {
    const full = first()
    const partial = { ...first(), entries: { [today]: 10 } }
    const extra = { ...first(), plans: [{ from: yesterday, days: [], goal: 1 }], entries: { [today]: 8 } }
    expect(daily([full], today)).toEqual({ done: 0, total: 1, progress: 0 })
    setValue(full, today, 300)
    expect(daily([full, partial, extra], today)).toEqual({ done: 1, total: 2, progress: .75 })
    setValue(partial, today, 20)
    expect(daily([full, partial, extra], today)).toEqual({ done: 2, total: 2, progress: 1 })
    setValue(full, today, 0)
    expect(daily([full, partial, extra], today)).toEqual({ done: 1, total: 2, progress: .5 })
    expect(daily([extra], today)).toEqual({ done: 0, total: 0, progress: 0 })
  })
  test("cached runs follow corrections, date changes and midnight", () => {
    const a = first()
    setValue(a, yesterday, 20)
    expect(streaks(a, today, today).current).toBe(1)
    expect(streaks(a, today, shift(today, 1)).current).toBe(0)
    setValue(a, today, 30)
    expect(streaks(a, today, today).current).toBe(2)
    setValue(a, yesterday, 5)
    expect(streaks(a, today, today)).toEqual({ current: 1, best: 1 })
    expect(streaks(a, yesterday, today).current).toBe(0)
  })
  test("preserves past goals, updates the current one, and counts over-goal totals", () => {
    record(yesterday, 20)
    record(today, 35)
    run({ ...walk, id, from: today, goal: 40 })
    const a = first()
    expect(planAt(a, yesterday).goal).toBe(20)
    expect(planAt(a, today).goal).toBe(40)
    expect(totals([a], [yesterday, today])).toEqual({ value: 55, done: 1, total: 2, percent: 50 })
    // Today's unmet goal isn't a miss yet. It counts once it's met, and once the day is over.
    expect(totals([a], [yesterday, today], today)).toEqual({ value: 55, done: 1, total: 1, percent: 100 })
    record(today, 55)
    expect(totals([first()], [yesterday, today], today)).toEqual({ value: 75, done: 2, total: 2, percent: 100 })
    expect(streaks(first(), today, today)).toEqual({ current: 2, best: 2 })
    record(yesterday, 0)
    expect(streaks(first(), today, today).current).toBe(1)
    expect(first().entries[yesterday]).toBeUndefined()
  })
  test("rest days and an unfinished today protect a streak, yesterday's miss ends it", () => {
    const a = first()
    a.plans = [{ from: "2026-03-02", days: [1,3,5], goal: 10 }]
    a.entries = { "2026-03-02": 10, "2026-03-04": 11, "2026-03-06": 20, "2026-03-10": 30 }
    expect(streaks(a, "2026-03-09", "2026-03-09")).toEqual({ current: 3, best: 3 })
    expect(streaks(a, "2026-03-10", "2026-03-10")).toEqual({ current: 0, best: 3 })
    expect(daily([a], "2026-03-10")).toEqual({ done: 0, total: 0, progress: 0 })
  })
  test("backfilling extends tracking, archiving and restoring keep entries", () => {
    const before = shift(today, -4)
    expect(scheduled(first(), before)).toBeFalse()
    record(before, 30)
    const active = first()
    expect(scheduled(active, before)).toBeTrue()
    run({ type: "archive", id })
    const hidden = first()
    expect(archived(hidden)).toBeTrue()
    expect(scheduled(hidden, today)).toBeFalse()
    run({ type: "archive", id })
    expect(first().plans).toEqual(hidden.plans)
    run({ type: "restore", id })
    expect(first().plans).toEqual(active.plans)
    run({ type: "restore", id })
    expect(first().plans).toEqual(active.plans)
    expect(first().entries[before]).toBe(30)
  })
  test("no silent unit changes, and the last save wins", () => {
    record(today, 10)
    const edit = { ...walk, id, from: today }
    expect(() => run({ ...edit, kind: "count" })).toThrow()
    run({ ...edit, name: "Walk" })
    run(edit)
    record(today, 11)
    expect(first().name).toBe(walk.name)
    expect(first().entries[today]).toBe(11)
  })
  test("only an activity with nothing logged can be deleted, and the next one still goes last", () => {
    run({ ...walk, name: "Mistake", from: yesterday })
    run({ ...walk, name: "Read", from: yesterday })
    record(today, 10)
    const mistake = db.snapshot().activities[1]
    expect(() => run({ type: "delete", id })).toThrow("Archive it")
    run({ type: "delete", id: mistake.id })
    run({ ...walk, name: "Stretch", from: today })
    run({ type: "sort", ids: db.snapshot().activities.map(a => a.id) })
    expect(db.snapshot().activities.map(a => a.name)).toEqual(["Long walk", "Read", "Stretch"])
    expect(() => run({ type: "log", id: mistake.id, day: today, value: 10 })).toThrow("not found")
    expect(first().entries[today]).toBe(10)
  })
  test("two additions both count, a replay counts once, and invalid changes roll back", () => {
    const op = crypto.randomUUID()
    const add: Change = { type: "log", id, day: today, by: 10 }
    db.change(op, add, today)
    run(add)
    db.change(op, add, today)
    // A tap can reach the server and wait days on the device to hear about it.
    db.db.run("UPDATE receipts SET created = created - 5 * 86400000")
    run({ ...add, by: -10 })
    run(add)
    db.change(op, add, today)
    expect(first().entries[today]).toBe(20)
    expect(db.settings().revision).toBe(5)
    expect(() => run({ ...add, by: 0.1 })).toThrow()
    expect(() => record(today, -1)).toThrow()
    expect(db.settings().revision).toBe(5)
    expect(first().entries[today]).toBe(20)
  })
  test("checkmarks are binary, metadata and amounts are validated", () => {
    run({ ...walk, from: today, id, kind: "check" })
    expect(first().plans.at(-1)!.goal).toBe(1)
    expect(() => record(today, 2)).toThrow()
    expect(() => run({ type:"log", id, day: today, by: 1 })).toThrow()
    for (const change of [{ name: " " }, { icon: "unknown" }, { color: "unknown" }, { days: [] }, { goal: -2 }, { step: 1.1 }])
      expect(() => run({ ...walk, from: today, ...change })).toThrow()
  })
})

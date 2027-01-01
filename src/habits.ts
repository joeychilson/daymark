// Reading order in the 4 by 8 charm sheet. Activities store the names.
export const icons = [
  "shower", "sneaker-move", "book-open-text", "drop", "person-simple-tai-chi", "notebook", "sun", "check-circle",
  "plant", "broom", "money", "brain", "paint-brush", "music-notes", "code", "phone",
  "flower-lotus", "barbell", "bicycle", "person-simple-run", "person-simple-swim", "basketball", "mountains", "dog",
  "coffee", "carrot", "fork-knife", "pill", "tooth", "bed", "moon-stars", "heart",
]
export const colors = ["blue", "green", "purple", "cyan", "orange", "pink", "indigo", "olive"]
export const week = [1, 2, 3, 4, 5, 6, 0]
export const kinds = ["check", "count", "minutes"] as const
export const firstDay = "1900-01-01"
export type Kind = typeof kinds[number]
export type Plan = { from: string, days: number[], goal: number }
type Details = { name: string, icon: string, color: string, kind: Kind, step: number, unit: string }
export type StoredActivity = Details & { id: string, plans: Plan[] }
export type Activity = StoredActivity & { entries: Record<string, number> }
export type Data = {
  revision: number
  today: string
  zone: string
  sunday: boolean
  activities: Activity[]
}

export function iso(d: Date) {
  return d.toISOString().slice(0, 10)
}

export function validDay(day: string) {
  if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || day < firstDay) return false
  const d = new Date(day)
  return !isNaN(+d) && iso(d) === day
}

// Calendar arithmetic stays in UTC. Only "today" depends on where you are, and each device decides that for itself.
export function localDay(zone?: string, now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short" }).format(now)
}
export function shift(day: string, n: number) {
  return iso(new Date(Date.parse(day) + n * 86400000))
}
export function span(day: string, count: number) {
  return Array.from({ length: count }, (_, i) => shift(day, i))
}
export function startWeek(day: string, sunday: boolean) {
  return shift(day, -((new Date(day).getUTCDay() + (sunday ? 0 : 6)) % 7))
}
export function startMonth(day: string, offset = 0) {
  const d = new Date(day)
  d.setUTCMonth(d.getUTCMonth() + offset, 1)
  return iso(d)
}

export function planAt(a: StoredActivity, day: string) {
  return a.plans.findLast(p => p.from <= day) ?? a.plans[0]
}
export function activePlan(a: StoredActivity) {
  return a.plans.findLast(p => p.days.length)!
}
export function archived(a: StoredActivity) {
  return !a.plans.at(-1)!.days.length
}
export function scheduled(a: StoredActivity, day: string) {
  const plan = planAt(a, day)
  return day >= plan.from && plan.days.includes(new Date(day).getUTCDay())
}
export function met(a: Activity, day: string) {
  return (a.entries[day] ?? 0) >= planAt(a, day).goal
}

export function daily(activities: Activity[], day: string) {
  let done = 0, total = 0, progress = 0
  for (const a of activities) {
    if (!scheduled(a,day)) continue
    const fraction = (a.entries[day] ?? 0) / planAt(a,day).goal
    if (fraction >= 1) done++
    total++
    progress += Math.min(1,fraction)
  }
  return { done, total, progress: total ? progress / total : 0 }
}

// Like a streak, a total leaves out today's unmet goals. They aren't missed until the day is over.
export function totals(activities: Activity[], days: string[], today?: string) {
  let value = 0, done = 0, total = 0
  for (const a of activities) {
    for (const day of days) {
      value += a.entries[day] ?? 0
      if (!scheduled(a, day)) continue
      const reached = met(a, day)
      if (reached) done++
      if (reached || day !== today) total++
    }
  }
  return { value, done, total, percent: total ? Math.round(100 * done / total) : null }
}

// A tap only changes one activity. Reuse the other streaks until the day or snapshot changes.
const runs = new WeakMap<Activity, { day: string, today: string, result: { current: number, best: number } }>()
export function streaks(a: Activity, day: string, today: string) {
  const cache = runs.get(a)
  if (cache?.day === day && cache.today === today) return cache.result
  let current = 0, best = 0
  // Rest days don't break a run. An unfinished day breaks it only when that day is over.
  for (let d = a.plans[0].from; d <= day; d = shift(d, 1)) {
    if (!scheduled(a, d)) continue
    if (met(a, d)) best = Math.max(best, ++current)
    else if (d !== today) current = 0
  }
  const result = { current, best }
  runs.set(a, { day, today, result })
  return result
}

export type Log = { type: "log", id: string, day: string } &
  ({ by: number } | { value: number })

export type Change = Log
  | ({ type: "save", id?: string } & Details & Plan)
  | { type: "archive" | "restore" | "delete", id: string }
  | { type: "sort", ids: string[] }
  | { type: "preferences", sunday: boolean }

export function nextValue(old: number, change: Log) {
  return "by" in change ? Math.max(0, old + change.by) : change.value
}

export function extendPlan(a: StoredActivity, day: string) {
  if (day >= a.plans[0].from) return false
  a.plans[0].from = day
  return true
}

export function setValue(a: Activity, day: string, amount: number) {
  runs.delete(a)
  if (amount) {
    a.entries[day] = amount
    extendPlan(a, day)
  } else delete a.entries[day]
}

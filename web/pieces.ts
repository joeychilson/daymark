import { type Activity, type Data, archived, daily, firstDay, icons, shift, span, startMonth, startWeek } from "../src/habits"

export const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector<T>(selector)!
export const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")

export function icon(name: string, size = 20) {
  return `<svg width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="/icons.svg#${name}"></use></svg>`
}

export function charm(name: string) {
  const i = icons.indexOf(name)
  return `<svg class="charm" viewBox="${i % 4} ${Math.floor(i / 4)} 1 1" aria-hidden="true"><image width="4" height="8" href="/charms.webp"/></svg>`
}
export function badge(a: Pick<Activity, "icon" | "color">) {
  return `<span class="badge ${a.color}">${charm(a.icon)}</span>`
}
// Shows how much of a goal is in. Fills a key's readout sideways and a history cell upward.
export function level(value: number, goal: number, up = false) {
  const full = Math.min(100, value / goal * 100) + "%"
  return `<svg class="level" aria-hidden="true"><rect width="${up ? "100%" : full}" height="${up ? full : "100%"}"/></svg>`
}
// No separate collection to keep in sync. A date always grows the same bloom.
export function plant(day: string, { done, total, progress }: ReturnType<typeof daily>) {
  if (!total) return ""
  const date = (Date.parse(day) - Date.parse(firstDay)) / 86400000
  const stage = done === total ? 5 + date % 11 : Math.ceil(4 * progress)
  return `<svg class="plant" data-stage="${stage}" viewBox="${stage%4} ${Math.floor(stage/4)} 1 1" aria-hidden="true"><image width="4" height="4" href="/garden.webp"/></svg>`
}
export const brand = '<img src="/mark.svg" width="42" height="42" alt=""><b>daymark</b>'

export function round(action: string, glyph: string, label: string, props = "", size = 20) {
  return `<button type="button" class="round" data-act="${action}" aria-label="${esc(label)}" title="${esc(label)}" ${props}>${icon(glyph, size)}</button>`
}

const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options })
const formats = {
  full: format({ weekday: "long", month: "long", day: "numeric", year: "numeric" }),
  short: format({ weekday: "short", month: "short", day: "numeric" }),
  normal: format({ month: "short", day: "numeric", year: "numeric" }),
  month: format({ month: "long", year: "numeric" }),
  dow: format({ weekday: "short" }),
  mini: format({ month: "short", day: "numeric" }),
}
export function when(day: string, style: keyof typeof formats = "normal") {
  return formats[style].format(new Date(day))
}
export function dateRange(first: string, last: string) {
  return formats.normal.formatRange(new Date(first), new Date(last))
}

export function unit(a: Activity) {
  return a.kind === "minutes" ? "min" : esc(a.unit)
}
export function amount(a: Activity, n: number) {
  return a.kind === "check" ? (n ? "Done" : "Not done") : (n.toLocaleString("en-US") + " " + unit(a)).trim()
}
export const dayCount = (n: number) => n + (n === 1 ? " day" : " days")

export function calendar(month: string, selected: string, { today, sunday, activities }: Data, act: string) {
  const first = startWeek(month, sunday)
  const prev = startMonth(month, -1), next = startMonth(month, 1)
  const days = span(first, 42).filter(day => day < next)
  const title = when(month, "month")
  return `<div class="calendar" data-month="${month}">
    <div class="month-title">
      ${round("month", "caret-left", "Previous month", `data-month="${prev}" ${prev < firstDay ? "disabled" : ""}`, 17)}
      <b>${title}</b>
      ${round("month", "caret-right", "Next month", `data-month="${next}" ${next > today ? "disabled" : ""}`, 17)}
    </div>
    <div class="month-days">
      ${(sunday ? "SMTWTFS" : "MTWTFSS").split("").map(l => "<span>" + l + "</span>").join("")}
      ${days.map(day => {
        if (day < month) return "<i></i>"
        const result = daily(activities, day)
        const { done, total } = result
        const label = when(day, "full") + (total ? ", " + done + " of " + total + " goals met" : "")
        return `<button type="button" data-act="${act}" data-day="${day}" ${day > today ? "disabled" : ""}
          ${selected === day ? 'aria-pressed="true"' : ""} ${day === today ? 'aria-current="date"' : ""}
          aria-label="${label}" title="${label}">${day <= today ? plant(day,result) : ""}<b>${+day.slice(-2)}</b></button>`
      }).join("")}
    </div></div>`
}

// A check-off only needs a tap. Before its first day or once archived, the panel says what a tap would do.
export const entryAct = (a: Activity, day: string) => a.kind === "check" && !archived(a) && day >= a.plans[0].from ? "log" : "entry"

export function dayNavigator(day: string, today: string) {
  return `<div class="date-nav">${round("day", "caret-left", "Previous day", `id="previous-day" data-day="${shift(day, -1)}" ${day <= firstDay ? "disabled" : ""}`, 17)}
    <button data-act="calendar" class="date-picker" title="Monthly garden" aria-description="Choose a date in the monthly garden">${icon("calendar-blank",16)}${when(day, day.slice(0,4) === today.slice(0,4) ? "short" : "normal")}</button>
    ${round("day", "caret-right", "Next day", `id="next-day" data-day="${shift(day, 1)}" ${day >= today ? "disabled" : ""}`, 17)}</div>`
}

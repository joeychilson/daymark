import {
  activePlan, archived, daily, firstDay, met, planAt, scheduled, shift, span, startMonth, startWeek, streaks, totals,
  type Activity, type Data, type Kind,
} from "../src/habits"
import { amount, badge, brand, dateRange, dayCount, dayNavigator, entryAct, esc, icon, level, plant, round, unit, when } from "./pieces"

export const pages = { today: "Today", history: "History", trends: "Trends" }
export type View = {
  tab: keyof typeof pages | "settings", day: string, end: string, range: number, filter: string
}
export const starters: { name: string, icon: string, color: string, kind: Kind, goal: number, step: number, hint: string }[] = [
  { name: "Shower", icon: "shower", color: "blue", kind: "check", goal: 1, step: 1, hint: "Once a day" },
  { name: "Walks", icon: "sneaker-move", color: "green", kind: "count", goal: 2, step: 1, hint: "Two walks" },
  { name: "Read", icon: "book-open-text", color: "purple", kind: "minutes", goal: 20, step: 10, hint: "20 minutes" },
]

export function frame() {
  return `<header class="top"><a class="brand" href="#today">${brand}</a>
    <button class="offline" data-act="retry" title="Try to reconnect" hidden>${icon("wifi-slash",18)}Offline</button>${round("settings","gear-six","Settings","",21)}</header>
    <main></main>`
}

function keyboard(tab?: View["tab"]) {
  return `<nav aria-label="Main">${Object.entries(pages).map(([id,title]) =>
    `<a href="#${id}" data-tab="${id}" ${tab === id ? 'aria-current="page"' : ""}>${title}</a>`).join("")}
    <button id="new-activity" class="new" data-act="new" aria-label="New activity" title="New activity">${icon("plus-bold",22)}</button>
  </nav>`
}

function start() {
  return `<div class="pads">
    ${starters.map((a, i) => `<button class="pad starter ${a.color}" data-act="new" data-starter="${i}">${badge(a)}
      <span class="name">${a.name}<small>${a.hint}</small></span></button>`).join("")}
    <button class="pad starter orange" data-act="new">${icon("plus-bold",26)}<span class="name">Create your own</span></button></div>`
}

function empty(title: string, message: string, manage = false) {
  return `<div class="empty"><h2>${title}</h2><p>${message}</p>
    ${manage ? '<button class="secondary" data-act="settings">See all activities</button>' :
      '<button class="primary" data-act="new">' + icon("plus-bold", 17) + ' New activity</button>'}</div>`
}

export function display(content: string, pose = "rest", pot = "") {
  return `<div class="bezel"><div class="glass">
    <div class="hud">${content}</div>
    <div class="room">
      <div class="wall">${pot ? '<button id="garden" class="pot" data-act="calendar" aria-label="Open monthly garden">' + pot + '</button>' : ""}</div>
      <button id="cat" class="cat" data-act="pet" data-pose="${pose}" aria-label="Pet the cat"></button>
    </div>
  </div></div>`
}

export function pad(a: Activity, day: string, today: string) {
  const value = a.entries[day] ?? 0, goal = planAt(a, day).goal
  const done = met(a,day), check = a.kind === "check"
  const name = esc(a.name)
  const props = `data-id="${a.id}" data-day="${day}"`
  const increment = amount(a, a.step)
  const log = check ? `aria-label="${name}" aria-pressed="${!!value}"` :
    `data-by="${a.step}" aria-label="Add ${increment} to ${name}" ${value + a.step > 999999 ? "disabled" : ""}`
  const { current } = streaks(a,day,today)
  const extra = !scheduled(a, day), streak = extra ? "Extra" : current ? current+"-day streak" : ""
  // The corner says how the day stands. Its flame is out until today's goal is met.
  const run = extra ? "<b>Extra</b>" : current ? icon("fire-fill",13) + `<b>${current}</b>` : ""
  const status = run || done ? `<span class="status">${run}${done ? icon("check-bold",12) : ""}</span>` : ""
  const count = level(value, goal) + `<span>${value.toLocaleString("en-US")} / ${goal.toLocaleString("en-US")}</span> ${unit(a)}`
  const large = a.name.length > 18 || (!check && (a.step > 99 || a.unit.length > 9 || goal > 999))
  return `<div class="pad row ${a.color}${done ? " met" : ""}${large ? " large" : ""}${check ? " toggle" : ""}" data-row="${a.id}">
    <button id="log-${a.id}" class="control ${check ? "check" : "plus"}" data-act="log" ${props} ${log} ${streak ? `title="${streak}"` : ""}>
      ${badge(a)}<span class="name">${name}</span>${status}
    </button>
    ${check ? `<span class="cue" aria-hidden="true">${level(value, goal)}<span>${done ? "Done" : "Mark done"}</span></span>` :
      `<button id="minus-${a.id}" class="minus step" data-act="log" ${props} data-by="-${a.step}" aria-label="Subtract ${increment} from ${name}" title="−${increment}" ${value ? "" : "disabled"}>${icon("minus-bold",16)}</button>
      <span class="increment step" aria-hidden="true">+${a.step}</span>`}
    <button id="value-${a.id}" class="habit ${check ? "step" : "value"}" data-act="${check && !archived(a) ? "edit" : "entry"}" ${props}
      aria-label="Edit ${name}, ${amount(a,value)}${streak ? ", " + streak : ""}" title="Edit ${name}${streak ? " · " + streak : ""}">
      ${check ? icon("pencil-simple",16) : count}</button>
  </div>`
}

export function windowScene({today,activities}: Data, day: string) {
  const result = daily(activities,day)
  const { done, total, progress } = result
  const showStart = !activities.length && day === today
  const perfect = total > 0 && done === total
  const count = total ? `<span class="goals" aria-label="${done} of ${total} goals met">${perfect ? icon("check-bold",16) : ""}${done} / ${total}</span>` :
    showStart ? "Pick an activity" : "Rest day"
  return display(dayNavigator(day, today) + count, perfect ? "happy" : !showStart && !progress ? "sleep" : "rest", plant(day,result))
}

export function dayActivities({today, activities}: Data, day: string) {
  const list: Activity[] = [], extra: Activity[] = []
  for (const a of activities) {
    if (scheduled(a, day) || (a.entries[day] && (day !== today || !archived(a)))) list.push(a)
    else if (!archived(a)) extra.push(a)
  }
  return { list, extra }
}

export function todayPage(data: Data, {day}: View) {
  const { today, activities } = data
  const { list, extra } = dayActivities(data, day)
  return `<div class="deck day-head"><h1 class="sr">${day === today ? "Today" : when(day,"full")}</h1>
    ${windowScene(data,day)}${keyboard(day === today ? "today" : undefined)}</div>
    <section class="log" aria-label="Activities for ${when(day)}">
      ${!activities.length && day === today ? start() : !list.length ? empty("Nothing scheduled", "Rest days keep your streaks.", !!activities.length) :
        `<div class="pads">${list.map(a => pad(a,day,today)).join("")}</div>`}
      ${extra.length ?
        '<button class="text-action other" data-act="extra">' + icon("plus", 17) + ' Log another activity</button>' : ""}
    </section>`
}

function inPeriod(activities: Activity[], days: string[]) {
  return activities.filter(a => !archived(a) || days.some(d => scheduled(a, d) || a.entries[d]))
}

function historyCell(a: Activity, day: string) {
  const current = a.entries[day] || 0
  const done = met(a, day), due = scheduled(a, day)
  const label = esc(a.name) + ", " + when(day), state = current ? amount(a, current) : due ? "No entry" : "Not scheduled"
  const content = current ? a.kind === "check" ? icon("check-bold", 19) : current : due ? "" : "–"
  return `<button id="cell-${a.id}-${day}" class="cell ${done ? "done" : current ? "partial" : due ? "miss" : "off"}" data-act="${entryAct(a, day)}" data-id="${a.id}" data-day="${day}"
      aria-label="${label}" aria-description="${state}" title="${label}, ${state}"><span${current > 9999 ? ' class="six-digits"' : ""}>${current && !done ? level(current, planAt(a, day).goal, true) : ""}<b>${content}</b></span></button>`
}

export function historyPage(data: Data, v: View) {
  const days = span(shift(v.end, -6), 7)
  const { today, activities } = data
  const first = days[0]
  const next = shift(v.end, 7)
  const list = inPeriod(activities, days)
  return `<div class="deck"><h1 class="sr">History</h1><div class="bezel"><div class="glass">
  <div class="hud"><div class="date-nav week-nav">
    ${round("week", "caret-left", "Previous seven days", `id="previous-week" data-day="${shift(v.end,-7)}" ${first <= firstDay ? "disabled" : ""}`, 18)}
    <button class="date-picker" data-act="calendar" aria-description="Choose a week in the monthly garden">${dateRange(first, v.end)}</button>
    ${round("week", "caret-right", "Next seven days", `id="next-week" data-day="${next < today ? next : today}" ${v.end >= today ? "disabled" : ""}`, 18)}
  </div></div>
  <div class="week-garden">${days.map(day => {
    const result = daily(activities,day)
    const { done, total } = result
    return `<button id="garden-${day}" data-act="day" data-day="${day}" aria-label="${when(day,"full")}, ${total ? done+" of "+total+" goals met" : "No goals"}" ${day === today ? 'aria-current="date"' : ""}>
      ${+day.slice(-2)}${plant(day,result)}<span>${total ? done+"/"+total : "–"}</span></button>`
  }).join("")}</div></div></div>
  ${keyboard("history")}</div><div class="desk">
  ${!list.length ? empty("No activities here yet", "Your entries will appear here as you log them.") : `
    <section class="history">
      <div class="grid-row grid-head">
        <div>Activity</div><div>Streak</div>
        ${days.map(day => `<button data-act="day" data-day="${day}" aria-description="View ${when(day,"full")}" ${day === today ? 'aria-current="date"' : ""}>
          ${when(day,"dow")}</button>`).join("")}
      </div>
      ${list.map(a => {
        const streak = streaks(a, v.end, today).current
        return `<div class="grid-row ${a.color}">
        <button class="habit" data-act="detail" data-id="${a.id}">${badge(a)}
          <span class="name">${esc(a.name)}${a.kind === "check" ? "" : '<small>Goal · ' + amount(a,planAt(a,v.end).goal) + '</small>'}</span></button>
        <div class="history-streak">${streak ? icon("fire-fill",17) + streak : "–"}</div>
        ${days.map(day => historyCell(a, day)).join("")}</div>`
      }).join("")}
    </section>
    <div class="legend"><span><i class="filled"></i>Goal met</span><span><i class="half"></i>Partial</span><span><i></i>No entry</span>
      ${v.end < today ? '<button class="text-action" data-act="week" data-day="' + today + '">Latest week</button>' : ""}</div>`}</div>`
}

// Keep the most recent week whole, and group the year by calendar month.
function barChart(activities: Activity[], days: string[], today: string, current?: Activity) {
  const numeric = current && current.kind !== "check"
  const month = days.length === 365, weekly = days.length === 90
  const groups = Object.values(Object.groupBy(days, (day,i) =>
    month ? day.slice(0,7) : weekly ? "w" + Math.floor((days.length - 1 - i) / 7) : day))
  const bars = groups.map(group => {
    // A bar for today alone shows how far along it is.
    const { value, done, total, percent } = totals(activities, group!, group!.length > 1 ? today : undefined)
    const first = group![0], day = group!.at(-1)!
    const label = (first !== day ? when(first,"mini") + " – " : "") + when(day,"mini")
    const caption = month ? when(day,"mini").split(" ")[0] : days.length === 7 ? when(day,"dow") : when(day,"mini")
    const text = numeric ? amount(current, value) : total ? done + " of " + total : "No goals"
    const goal = numeric ? group!.reduce((sum, d) => sum + (scheduled(current, d) ? planAt(current, d).goal : 0), 0) : 100
    return { height: numeric ? value : percent ?? 0, goal, caption, detail: label + " · " + text }
  })
  // Whole segments only. A bar reaches the top when it matches the goal or the best there, never by rounding.
  const lit = (n: number) => n && Math.max(1, Math.floor(n / peak * 14)) * 4
  const peak = Math.max(1, ...bars.flatMap(b => [b.height, b.goal]))
  const label = numeric ? (current.kind === "minutes" ? "Minutes" : "Count") : "Goals met"
  const latest = bars.at(-1)!.detail
  return `<figure>
    <figcaption>${label} by ${month ? "month" : weekly ? "week" : "day"}<output id="chart-value">${latest}</output></figcaption>
    <div class="bars length-${days.length}">
      ${bars.map(b => `<div class="bar" data-detail="${b.detail}" aria-hidden="true">
        <svg class="bar-track" viewBox="0 0 1 55" preserveAspectRatio="none"><path d="M.5 55V0"/><path d="M.5 55v-${lit(b.height)}"/></svg>
        <span class="bar-date">${b.caption}</span>
      </div>`).join("")}
      <input type="range" id="chart" aria-label="Inspect ${label.toLowerCase()}" min="0" max="${bars.length-1}"
        value="${bars.length-1}" aria-valuetext="${latest}">
    </div></figure>`
}

function singleTrend(a: Activity, today: string, value: number) {
  const { current, best } = streaks(a, today, today)
  const lastWeek = span(shift(today, -6),7)
  return `<section class="activity-trend ${a.color}">
    <div class="records">
      <div><small>Current streak</small>${dayCount(current)}</div>
      <div><small>Best streak</small>${dayCount(best)}</div>
      ${a.kind !== "check" ? `<div class="aggregate"><small>Period total</small>${amount(a,value)}</div>` : ""}
    </div>
    <div class="between"><h2>Last 7 days</h2><button data-act="detail" class="text-action">${icon("caret-left",14)}All activities</button></div>
    <div class="last-week">${lastWeek.map(day => `<div><small>${when(day,"dow")}</small>${historyCell(a, day)}</div>`).join("")}</div>
    </section>`
}

export function trendsPage({ today, activities }: Data, v: View) {
  const current = activities.find(a => a.id === v.filter)
  const list = current ? [current] : activities
  const days = span(shift(today, 1-v.range), v.range)
  const result = totals(list, days, today)
  const prev = totals(list, span(shift(days[0], -v.range), v.range))
  const delta = prev.percent === null || result.percent === null ? null : result.percent - prev.percent
  const ranges = `<div class="segment ranges" role="group" aria-label="Date range">
    ${[7,30,90,365].map(n => `<button aria-pressed="${n === v.range}" data-act="range" data-range="${n}">${n === 365 ? "Year" : n + " days"}</button>`).join("")}
    </div>`
  const head = `<div class="deck"><h1 class="sr">Trends</h1><div class="bezel"><div class="glass scope ${current?.color ?? ""}">
    <div class="hud"><label class="filter">${current ? badge(current) : ""}<select id="filter" aria-label="Filter by activity">
      <option value="">All activities</option>${activities.map(a => `<option value="${a.id}" ${current === a ? "selected" : ""}>${esc(a.name)}</option>`).join("")}
      </select>${icon("caret-down",16)}</label>
      <span class="period">${when(days[0],"mini")} – ${when(today, "mini")}</span></div>
    ${barChart(list, days, today, current)}
  </div></div>${keyboard("trends")}</div><div class="desk">${ranges}`
  if (!activities.length) return head + empty("Your progress over time", "Add an activity to start tracking your streaks and goals.") + "</div>"
  const overview = `<section class="overview">
    <div class="summary"><strong>${result.percent === null ? "–" : result.percent + "%"}</strong>
      <div>${result.total ? result.done + " of " + result.total + " goals met" : list.some(a => scheduled(a, today)) ? "Today counts once you meet a goal" : "No goals scheduled"}
        ${delta !== null ? `<small>${delta ? (delta > 0 ? "+" : "−") + Math.abs(delta) + (Math.abs(delta) === 1 ? " point" : " points") : "No change"} vs. previous ${v.range} days</small>` : ""}
      </div>
    </div>
  </section>`
  if (current) return head + overview + singleTrend(current, today, result.value) + "</div>"
  return head + overview + `
    <section class="trends">
      <div class="trend-row trend-head"><div>Activity</div><div>Goals met</div><div>Streak</div><div>Best</div></div>
      ${inPeriod(activities, days).map(a => {
        const { current: run, best } = streaks(a, today, today)
        const { done, total, percent } = totals([a], days, today)
        return `<button class="trend-row ${a.color}" data-act="detail" data-id="${a.id}">
          <span class="habit">${badge(a)}<span class="name">${esc(a.name)}</span></span>
          <span class="goal-stat"><span class="meter"><svg width="${percent ?? 0}%" height="100%"></svg></span>${total ? done + " / " + total : "–"}</span>
          <span>${run}</span><span>${best}</span>${icon("caret-right",16)}</button>`
      }).join("")}
    </section></div>`
}

function schedule(a: Activity) {
  const { days, goal } = activePlan(a)
  const set = [...days].sort().join("")
  const names = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]
  const often = days.length === 7 ? "Every day" : set === "12345" ? "Weekdays" : set === "06" ? "Weekends" :
    days.length < 4 ? days.map(n => names[n]).join(" ") : days.length + " days a week"
  return often + (a.kind === "check" ? "" : `<br>${amount(a, goal)}`)
}

// Things on the ledge. Each stands behind a label that says what it's set to or what it does.
const thing = (n: number, label: string, face = "") => `<svg viewBox="0 0 44 46" preserveAspectRatio="xMidYMax" aria-hidden="true">
  <svg viewBox="${48 * n + 2} 0 44 46"><image width="192" height="46" href="/things.webp"/></svg>${face}</svg><span class="tag">${label}</span>`
const month = ({ today, sunday }: Data) => span(startWeek(startMonth(today), sunday), 42).map((day,i) =>
  day.slice(0,7) === today.slice(0,7) ? `<rect x="${6 + i % 7 * 4}" y="${16 + Math.floor(i / 7) * 4}" width="3" height="3" class="${day === today ? "today" : new Date(day).getUTCDay() % 6 ? "" : "weekend"}"/>` : "").join("")

export function settingsPage(data: Data) {
  const { activities, sunday } = data
  const current = activities.filter(a => !archived(a)), hidden = activities.filter(archived)
  return `<div class="deck"><h1 class="sr">Settings</h1><div class="bezel"><div class="glass setup">
    <div class="hud">Settings${current.length ? "" : "<span>Pick an activity</span>"}</div>
    <div class="room">
      <div class="wall ledge"><div class="things">
        <button id="week-start" data-act="week-start" title="Change the first day of the week" aria-label="Weeks start on ${sunday ? "Sunday. Change to Monday" : "Monday. Change to Sunday"}">${thing(0, sunday ? "Sun first" : "Mon first", month(data))}</button>
        <button data-act="security">${thing(2, "Security")}</button>
        <button data-act="download">${thing(3, "Export")}</button>
      </div></div>
      <button id="cat" class="cat" data-act="pet" data-pose="rest" aria-label="Pet the cat"></button>
    </div>
  </div></div>${keyboard("settings")}</div>
  <section class="desk" aria-label="Your activities">
    ${!current.length ? start() : `<div class="pads arrange">${current.map(a => `<div class="pad movable ${a.color}" data-id="${a.id}">
      <button id="edit-${a.id}" class="control" data-act="edit" data-id="${a.id}" aria-label="Edit ${esc(a.name)}">${badge(a)}<span class="name">${esc(a.name)}</span></button>
      <button id="move-${a.id}" class="grip step" aria-label="Move ${esc(a.name)}" aria-description="Drag, or press the arrow keys" title="Drag to move">${icon("dots-six-vertical",20)}</button>
      <span class="plan">${schedule(a)}</span>
      <span class="step pencil" aria-hidden="true">${icon("pencil-simple",16)}</span></div>`).join("")}</div>`}
    ${hidden.length ? `<h2>Archived</h2>${hidden.map(a => `<div class="manage-row">${badge(a)}<span class="name">${esc(a.name)}</span>
      <button class="text-action" data-act="restore" data-id="${a.id}">Restore</button></div>`).join("")}` : ""}
  </section>`
}

import {
  activePlan, archived, colors, firstDay, icons, kinds, planAt, scheduled, streaks, week,
  type Activity, type Data, type Kind,
} from "../src/habits"
import { starters } from "./pages"
import { badge, charm, dayCount, entryAct, esc, icon, round, unit, when } from "./pieces"

export function panel(title: string, body: string, extra = "") {
  return `<div class="sheet-top">${extra}<h2 id="sheet-title" tabindex="-1" autofocus>${esc(title)}</h2>${round("close","x","Close")}</div>
    ${body}<div class="error" role="alert"></div>`
}

const owner = '<label>Owner key<input type="password" name="key" required autocomplete="current-password" placeholder="Confirm your owner key"></label>'
const submit = (label: string) => `<button class="primary wide" type="submit">${label}</button>`

// The browser's own date picker lies over the month's name, for days further back than a few taps.
export function garden(calendar: string, start: string, today: string) {
  return panel("Monthly garden", `<div class="garden">${calendar}
    <input id="month" type="date" aria-label="Jump to a date" value="${start}" min="${firstDay}" max="${today}"></div>`)
}

export function extra(day: string, list: Activity[]) {
  return panel("Log another activity", `<p>${when(day, "full")}</p>
    ${list.map(a => `<button class="option ${a.color}" data-act="${entryAct(a, day)}" data-day="${day}" data-id="${a.id}">${badge(a)}
    <span>${esc(a.name)}</span>${icon("plus")}</button>`).join("")}`)
}

const kindLabels = { check: "Check off", count: "Count", minutes: "Minutes" }
const suggestions: Record<string, string> = {
  shower: "shower", walk: "sneaker-move", read: "book-open-text", water: "drop", stretch: "person-simple-tai-chi",
  journal: "notebook", writ: "notebook", meditat: "flower-lotus", yoga: "flower-lotus", gym: "barbell", weight: "barbell",
  workout: "barbell", cycl: "bicycle", bike: "bicycle", run: "person-simple-run", swim: "person-simple-swim",
  dog: "dog", coffee: "coffee", teeth: "tooth", bed: "bed", sleep: "moon-stars", cook: "fork-knife",
  pill: "pill", vitamin: "pill", clean: "broom", study: "brain", paint: "paint-brush", music: "music-notes",
  brush: "tooth", floss: "tooth", piano: "music-notes", guitar: "music-notes", draw: "paint-brush", plant: "plant",
  phone: "phone", call: "phone", save: "money", budget: "money", code: "code", coding: "code", program: "code", hike: "mountains",
  basket: "basketball", veggie: "carrot", vegetable: "carrot", lunch: "fork-knife", dinner: "fork-knife",
  exercis: "barbell", "work out": "barbell", lift: "barbell", push: "barbell", pull: "barbell", squat: "barbell", plank: "barbell",
  jog: "person-simple-run", step: "sneaker-move", climb: "mountains", bath: "shower", garden: "plant", diary: "notebook",
  meds: "pill", medic: "pill", supplement: "pill", laundry: "broom", dishes: "broom", tidy: "broom", vacuum: "broom", chore: "broom",
  breakfast: "fork-knife", eat: "fork-knife", meal: "fork-knife", fruit: "carrot", salad: "carrot", learn: "brain", language: "brain",
  gratitude: "heart", pray: "heart", therapy: "heart", screen: "phone", invest: "money", danc: "music-notes",
}
export function suggestIcon(name: string) {
  if (/\bwater\b.*\bplants?\b/i.test(name)) return "plant"
  if (/\bwalk\b.*\b(dog|puppy)/i.test(name)) return "dog"
  const hit = name.toLowerCase().match(new RegExp("\\b(" + Object.keys(suggestions).join("|") + ")"))
  return hit ? suggestions[hit[1]] : "sun"
}
const dayNames = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]
// What the key being made says for each way to track. All three take the same space, so switching moves nothing.
function face(kind: Kind, chosen: boolean, goal = kind === "minutes" ? 30 : 2, step = kind === "minutes" ? 10 : 1, label = "") {
  const number = (name: string, title: string, value: number) =>
    `<label>${title}<input name="${name}" type="number" min="1" max="999999" inputmode="numeric" value="${value}" required></label>`
  return `<fieldset class="face" data-kind="${kind}" ${chosen ? "" : "disabled"}>${kind === "check" ? `<div>Once a day<span>${icon("check-bold",16)}Mark done</span></div>` : `
    ${number("goal", "Goal", goal)}
    ${kind === "minutes" ? "<i>min</i>" : `<label>Unit<input name="unit" type="text" maxlength="18" value="${esc(label)}" placeholder="e.g. cups"></label>`}
    ${number("step", "Per tap", step)}`}</fieldset>`
}

export function editor(data: Data, start: string, activity?: Activity, starter?: number) {
  const example = starter !== undefined ? starters[starter] : undefined
  const item = activity ?? example ?? {
    name: "", icon: "sun", color: colors[data.activities.length % colors.length], kind: "check" as const, step: 1, goal: 1,
  }
  const plan = activity && activePlan(activity)
  const forever = activity && !!Object.keys(activity.entries).length
  const [end, sign, label] = forever ? ["archive", "archive", "Archive"] : ["delete", "trash", "Delete"]
  const days = plan?.days ?? week
  const order = data.sunday ? [0, ...week.slice(0,6)] : week
  return panel(activity ? "Edit activity" : "New activity", `
    <form data-form="edit" data-id="${activity?.id ?? ""}" autocomplete="off">
      <div class="pad model ${item.color}">
        <button type="button" data-act="icons" aria-label="Choose icon" aria-expanded="false" aria-controls="icons">
          ${badge(item)}${icon("pencil-simple",14)}</button>
        <input type="text" id="name" name="name" aria-label="Activity name" value="${esc(item.name)}" ${!item.name ? "data-suggest" : ""} required maxlength="60" placeholder="Activity name" autocapitalize="sentences" data-1p-ignore>
        ${kinds.map(k => k === item.kind ? face(k, true, plan?.goal ?? example?.goal, item.step, activity?.unit) : forever ? "" : face(k, false)).join("")}
      </div>
      <div class="options">
        <fieldset class="colors" aria-label="Color">${colors.map(c => `<label class="${c}">
          <input type="radio" name="color" value="${c}" aria-label="${c}" ${c === item.color ? "checked" : ""}>
          <span>${icon("check-bold",15)}</span></label>`).join("")}</fieldset>
        ${forever ? `<input type="hidden" name="kind" value="${item.kind}">` : `<fieldset><legend>Track by</legend><div class="segment">
          ${kinds.map(k => `<label><input type="radio" name="kind" value="${k}" ${k === item.kind ? "checked" : ""}>${kindLabels[k]}</label>`).join("")}
        </div></fieldset>`}
        <fieldset><legend>Repeat</legend><div class="days">
          ${order.map(n => `<label><input type="checkbox" name="days" aria-label="${dayNames[n]}" value="${n}" ${days.includes(n) ? "checked" : ""}>${dayNames[n][0]}</label>`).join("")}
        </div></fieldset>
        <fieldset id="icons" hidden aria-label="Icon">${icons.map(i =>
          `<label title="${i.replaceAll("-"," ")}"><input type="radio" name="icon" value="${i}" ${i === item.icon ? "checked" : ""} aria-label="${i.replaceAll("-"," ")}">${charm(i)}</label>`).join("")}</fieldset>
      </div>
      ${!activity ? `<label>Start date<input name="from" type="date" value="${start}" min="${firstDay}" max="${data.today}" required></label>` : "<p class='hint'>Goal and schedule changes apply from today.</p>"}
      ${submit(activity ? "Save changes" : "Add activity")}
    </form>
    ${activity ? `<button class="text-action archive" data-act="${end}" data-id="${activity.id}">${icon(sign,18)} ${label} activity</button>` : ""}`)
}

export function entry(a: Activity, day: string, today: string) {
  const goal = planAt(a,day).goal, value = a.entries[day] ?? 0
  const { current, best } = streaks(a, day, today)
  return panel(a.name, `<form data-form="entry" data-id="${a.id}" data-day="${day}">
    ${day === today ? "" : `<p>${when(day, "full")}</p>`}
    ${day < a.plans[0].from ? "<p class='hint'>Adding an entry moves the start date back to this day.</p>" :
      !scheduled(a, day) ? "<p class='hint'>This is an extra entry. It won’t affect your streak.</p>" : ""}
    ${a.kind === "check" ? `<button type="button" class="primary wide" data-act="log" data-id="${a.id}" data-day="${day}">${value ? "Mark not done" : "Mark done"}</button>` : `
      <label for="entry-total">Daily total${unit(a) ? " (" + unit(a) + ")" : ""}</label>
      <div class="adjust">
        ${round("adjust","minus","Subtract " + a.step, `data-by="-${a.step}"`)}
        <input id="entry-total" name="value" type="number" inputmode="numeric" min="0" max="999999" value="${value}" required>
        ${round("adjust","plus","Add " + a.step, `data-by="${a.step}"`)}
      </div>
      <div class="between"><button class="text-action" type="button" data-act="adjust" data-value="0">Clear</button>
        <button class="text-action" type="button" data-act="adjust" data-value="${goal}">Set to goal · ${goal.toLocaleString("en-US")}</button></div>
      ${submit("Save entry")}`}
    </form>
    <div class="entry-stats"><div><small>${day === today ? "Current streak" : "Streak that day"}</small>${dayCount(current)}</div><div><small>Best so far</small>${dayCount(best)}</div></div>
    <div class="pair"><button type="button" class="secondary" data-act="detail" data-id="${a.id}">View trends</button>
    ${archived(a) ? `<button type="button" class="secondary" data-act="restore" data-id="${a.id}">Restore activity</button>` : `<button type="button" class="secondary" data-act="edit" data-id="${a.id}">Edit activity</button>`}</div>`, badge(a))
}

export type Security = { recent: boolean, passkeys: { id: string, label: string, created: number }[] }

export function security(s?: Security) {
  return panel("Security", `
    ${!s ? "<p>Reconnect to see your passkeys.</p>" : s.passkeys.map(k => `<div class="manage-row">${icon("fingerprint-simple",24)}
      <span class="name">${esc(k.label)}<small>Added ${new Date(k.created).toLocaleDateString()}</small></span>
      <button class="text-action" data-act="remove-key" data-id="${esc(k.id)}">Remove</button></div>`).join("") ||
      "<p>Add a passkey to sign in with your face, fingerprint or device lock. Your owner key always works too.</p>"}
    <button class="primary wide add-key" data-act="add-key">${icon("fingerprint-simple",21)}Add passkey</button>
    <div class="pair"><button class="secondary" data-act="logout" ${!s || s.passkeys.length ? "data-passkey" : ""}>Sign out</button><button class="secondary" data-act="others">Sign out others</button></div>`)
}

export function enroll(recent: boolean) {
  return panel("Add passkey", `<form data-form="register">
    <label>Passkey name<input type="text" name="label" required maxlength="40" placeholder="e.g. Personal phone" data-1p-ignore></label>
    ${recent ? "" : owner}${submit("Create passkey")}</form>`)
}

export function revoke(s: Security, id: string) {
  const label = s.passkeys.find(k => k.id === id)!.label
  return panel("Remove passkey?", `<form data-form="revoke" data-id="${esc(id)}">
    <p>This removes “${esc(label)}” from Daymark and signs out all other devices. You can still use your owner key.</p>
    ${s.recent ? "" : owner}${submit("Remove passkey")}</form>`)
}

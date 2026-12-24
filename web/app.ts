import { startAuthentication, startRegistration } from "@simplewebauthn/browser"
import { archived, firstDay, icons, scheduled, shift, startMonth, type Kind, type Data, type Log } from "../src/habits"
import { $, amount, badge, brand, calendar, esc, hands, icon } from "./pieces"
import { display, frame, historyPage, pad, pages, settingsPage, todayPage, trendsPage, windowScene, type View } from "./pages"
import { Failure, Journal, request } from "./sync"
import * as sheets from "./sheets"

const root = $("#app")
const sheet = $<HTMLDialogElement>("dialog")
const toast = $("#toast")
let journal: Journal | undefined
let view: View
let lastDay = ""
let back = "today"
let dragging = false
let drawn = ""
let toastTimer: ReturnType<typeof setTimeout>
const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
const activity = (id: string) => journal!.data.activities.find(a => a.id === id)!

function message(text: string) {
  toast.textContent = text
  toast.classList.add("show")
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3500)
}

// The panel on screen. A slow answer passes the one it came from, so it never closes or replaces a panel opened since.
const opened = () => sheet.open && sheet.firstElementChild

function report(error: unknown, from = opened()) {
  if (error instanceof Failure && error.status === 401) return lock(error.passkey)
  const text = error instanceof Failure ? error.message :
    error instanceof DOMException || (error instanceof Error && error.name === "WebAuthnError") ?
      "Passkey sign-in didn’t finish. Try again or use your owner key." :
      "Couldn’t reach Daymark. Check your connection and try again."
  const target = $(".error", sheet.open ? sheet : root)
  if (!target) return message(text)
  target.textContent = text
  const form = $<HTMLFormElement>('form[data-form=entry], form[data-form=edit]', sheet)
  if (error instanceof Failure && error.status === 409 && form && opened() === from) {
    const reload = document.createElement("button")
    reload.className = "text-action wide"
    reload.textContent = "Review latest version"
    reload.onclick = async () => {
      await journal?.refresh()
      if (!form.isConnected || !journal) return
      const a = activity(form.dataset.id!)
      if (form.dataset.form === "entry")
        show(sheets.entry(a, $<HTMLInputElement>("[name=day]", form).value, journal.data.today))
      else if (archived(a)) closeSheet()
      else show(sheets.editor(journal.data, journal.data.today, a))
    }
    target.append(reload)
  }
  target.scrollIntoView({ block: "nearest" })
}

function offline(waiting: boolean) {
  $(".offline")?.toggleAttribute("hidden", !waiting)
}

function lock(passkey: boolean, keyForm = false) {
  journal?.stop()
  journal = undefined
  closeSheet()
  toast.classList.remove("show")
  $("#reader").textContent = ""
  lastDay = ""
  const unlock = '<button class="primary wide" data-act="passkey">' + icon("fingerprint-simple",23) + 'Use a passkey</button>'
  root.innerHTML = `<main class="gate">
    <h1 class="brand">${brand}</h1>${display("Locked", "sleep")}
    ${passkey && !keyForm ? `${unlock}
      <button class="text-action" data-act="key">Use owner key</button>` :
      `<form data-form="owner"><label>Owner key<input type="password" name="key" autocomplete="current-password" placeholder="Enter your owner key" aria-describedby="key-hint" required></label>
        <small id="key-hint">In Railway, it’s under Variables as OWNER_KEY.</small>
        <button class="primary wide">${icon("lock-key")}Unlock Daymark</button></form>
        ${passkey ? '<button class="text-action" data-act="passkey">Use a passkey</button>' : ""}`}
    <div class="error" role="alert"></div></main>`
}

// Signing out locks the screen first and tells the server when it can, even after a reload.
let leaving: Promise<void> | undefined
async function leave(saved?: Promise<void>) {
  if (!localStorage.getItem("leaving")) return
  return leaving ??= Promise.resolve(saved).then(() => request("logout", {})).catch(e => {
    if (!(e instanceof Failure) || e.status !== 401) throw e
  }).then(() => localStorage.removeItem("leaving")).finally(() => leaving = undefined)
}

async function finishLeaving(saved?: Promise<void>) {
  const waiting = "Signing out will finish when you reconnect."
  const done = await leave(saved).then(() => true, () => false)
  const note = $(".gate .error")
  if (note && (!note.textContent || note.textContent === waiting)) note.textContent = done ? "" : waiting
}

async function start() {
  try {
    await leave()
    const data = await request<Data>("data")
    lastDay = data.today
    view = { tab: "today", day: lastDay, end: lastDay, range: 30, filter: "" }
    root.innerHTML = frame()
    drawn = ""
    journal = new Journal(data, { render, lock, offline })
    navigate()
    if (view.tab === "today" && !reducedMotion.matches) react()
  } catch (e) {
    if (e instanceof Failure && e.status === 401) lock(e.passkey)
    else root.innerHTML = `<main class="gate"><div class="brand">${brand}</div><h1>Can’t connect</h1>
      <p>Check your connection to open Daymark.</p><button class="primary" data-act="start">Try again</button></main>`
  }
}

function navigate() {
  if (!journal) return
  const requested = location.hash.slice(1)
  const tab = requested === "settings" || Object.hasOwn(pages, requested) ? requested as View["tab"] : "today"
  if (tab === "settings" && view.tab !== tab) back = view.tab
  closeSheet()
  if (tab === "today") view.day = journal.data.today
  if (tab === "history") view.end = journal.data.today
  if (tab === "trends") view.filter = ""
  view.tab = tab
  const wall = $(".wall"), from = $(".cat")?.getBoundingClientRect()
  render()
  window.scrollTo(0,0)
  if (wall && $(".wall") && wall !== $(".wall") && !reducedMotion.matches) follow(wall, from)
}

function render(log?: Log) {
  if (!journal || dragging) return
  const data = journal.data
  if (lastDay !== data.today) {
    if (view.day === lastDay || view.day > data.today) view.day = data.today
    if (view.end === lastDay || view.end > data.today) view.end = data.today
    lastDay = data.today
  }
  const main = $("main")
  const changed = log && view.tab === "today" && log.day === view.day ? activity(log.id) : undefined
  const key = () => $(`[data-row="${changed?.id}"]`)
  const previous = changed && key()
  const oldStage = changed && $(".pot .plant")?.dataset.stage
  const oldPose = $(".cat",main)?.dataset.pose
  const oldLevel = previous && $(".level rect",previous)?.getAttribute("width")
  const oldFocus = document.activeElement as HTMLElement
  const refocus = main.contains(oldFocus) && oldFocus.matches(":focus-visible") ? oldFocus.getAttribute("aria-label") : null
  // A scheduled entry can only change its key and the window above it.
  if (changed && previous && scheduled(changed,view.day)) {
    previous.outerHTML = pad(changed,view.day,data.today)
    $(".bezel",main).outerHTML = windowScene(data,view.day)
    drawn = ""
  } else {
    // Leave the page alone when nothing on it changed, so a save doesn't interrupt what's moving.
    const html = ({ today: todayPage, history: historyPage, trends: trendsPage, settings: settingsPage })[view.tab](data, view)
    if (html !== drawn) main.innerHTML = drawn = html
  }
  $(".top .round").ariaPressed = String(view.tab === "settings")
  if (refocus) main.querySelector<HTMLElement>(`[aria-label="${CSS.escape(refocus)}"]`)?.focus({ preventScroll: true })

  // The garden may be open when a log arrives from another device.
  const garden = $(".calendar",sheet)
  if (garden) {
    const buttons = () => Array.from(sheet.querySelectorAll<HTMLElement>(".calendar button"))
    const index = buttons().indexOf(oldFocus)
    garden.outerHTML = calendar(garden.dataset.month!,view.day,data)
    if (index >= 0) buttons()[index].focus({ preventScroll:true })
  }

  if (!changed || !log) return
  const row = key()
  if (!row) return
  if (!reducedMotion.matches) {
    row.animate([{ translate:"0 4px" }, { translate:"0 0",offset:.74 }, {}],{ duration:160 })
    if (oldLevel) $(".level rect",row).animate([{ width:oldLevel }, {}],{ duration:220, easing:"ease-out" })
  }
  if (("by" in log ? log.by : log.value - log.expected) <= 0) return
  const { cat, clip } = react(changed.icon)
  // The tap that finishes the day ends with a wave and a heart.
  if (cat.dataset.pose === "happy" && oldPose !== "happy") clip.onfinish = () => { if (cat.isConnected) react() }
  if (reducedMotion.matches) return
  if (!previous?.classList.contains("met") && row.classList.contains("met"))
    $(".lamp",row).animate([{ scale:.7 },{ scale:1.18 },{ scale:1 }],{ duration:230 })
  const pot = $(".pot .plant")
  if (pot && pot.dataset.stage !== oldStage)
    pot.animate([{ translate:"0 0" },{ translate:"0 -6%" },{ translate:"0 0" }],{ duration:300, easing:"steps(5)" })
}

// Settings are on the next wall to the left. The view slides over and the cat runs along.
function follow(old: Element, from: DOMRect) {
  const wall = $(".wall"), way = view.tab === "settings" ? -100 : 100, timing = { duration:480, easing:"cubic-bezier(.45,0,.2,1)" }
  wall.before(old)
  old.animate([{ translate:"0 0" },{ translate:-way + "% 0" }],timing).onfinish = () => old.remove()
  wall.animate([{ translate:way + "% 0" },{ translate:"0 0" }],timing)
  const { cat, clip } = react("sneaker-move"), to = cat.getBoundingClientRect(), size = from.width / to.width, flip = way > 0 ? -1 : 1
  clip.playbackRate = 2
  cat.animate([{ translate:from.x - to.x + (from.width - to.width) / 2 + "px 0", scale:`${flip * size} ${size}` },{ translate:"0 0", scale:`${flip} 1` }],timing).onfinish = () => clip.cancel()
}

// The first two rows are resting poses. Each activity has an eight-frame loop.
function react(name?: string) {
  const cat = $(".cat")
  const row = name ? (icons.indexOf(name) + 2) / (icons.length + 1) * 100 + "%" : getComputedStyle(cat).backgroundPositionY
  for (const old of cat.getAnimations()) old.cancel()
  const clip = cat.animate({
    backgroundPositionX:["0%",reducedMotion.matches ? "0%" : 800/7 + "%"],
    backgroundPositionY:[row,row],
  },{ duration:920, iterations:name ? 2 : 1, easing:"steps(8)" })
  return { cat, clip }
}

function closeSheet(from = opened()) {
  if (!sheet.open || opened() !== from) return
  held = undefined
  sheet.inert = true
  sheet.close()
  void Promise.allSettled(sheet.getAnimations().map(a => a.finished)).then(() => {
    if (sheet.open) return
    sheet.inert = false
    sheet.replaceChildren()
  })
}

function pull(by: number) {
  // At rest it has to be unset, or a password manager's menu gets trapped inside and adds scrollbars.
  sheet.style.translate = by ? `0 ${by}px` : ""
  sheet.style.setProperty("--pulled", String(by && by / sheet.offsetHeight))
}

function show(html: string, from = opened()) {
  if (opened() !== from) return
  sheet.inert = false
  sheet.innerHTML = html
  if (!sheet.open) {
    pull(0)
    sheet.showModal()
  }
  sheet.scrollTop = 0
  if (matchMedia("(pointer:fine)").matches) {
    const focus = $<HTMLInputElement>("#name, #entry-total, #city, input[name=label]", sheet)
    focus?.focus({ preventScroll: true })
    focus?.select()
  }
}

function download(data: Data) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
  a.download = "daymark-" + data.today + ".json"
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

// Puts the chosen icon and color on the key being made.
function paint() {
  const [item, color] = ["icon", "color"].map(name => $<HTMLInputElement>(`[name=${name}]:checked`, sheet).value)
  $(".model").className = "pad model " + color
  $(".model .badge").outerHTML = badge({ icon: item, color })
}
function showIcons(open: boolean) {
  $("#icons").hidden = !open
  $('[data-act="icons"]').ariaExpanded = String(open)
}

const security = () => request<sheets.Security>("security")

function showWeek(day: string) {
  const earliest = shift(firstDay, 6)
  view.end = day < earliest ? earliest : day
  render()
}

function showDay(day: string) {
  if (!journal || day < firstDay || day > journal.data.today) return
  closeSheet()
  view.day = day
  if (view.tab !== "today") {
    history.pushState(null, "", "#today")
    view.tab = "today"
    window.scrollTo(0,0)
  }
  render()
}

async function click(button: HTMLElement) {
  const { act, id = "", day = "", by, month = "" } = button.dataset
  if (act === "start") return start()
  if (act === "pet") return react("heart")
  if (act === "key") {
    lock(true, true)
    $("input").focus()
    return
  }
  if (act === "passkey") {
    await leave()
    const optionsJSON = await request<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("challenge", {})
    const response = await startAuthentication({ optionsJSON })
    await request("unlock", { response, challenge: optionsJSON.challenge, zone: deviceZone })
    return start()
  }
  if (!journal) return
  const { data } = journal, from = opened()
  switch (act) {
    case "retry": return journal.refresh()
    case "settings":
      location.hash = view.tab === "settings" ? back : "settings"
      return
    case "week-start": return journal.change({ type: "preferences", zone: data.zone, sunday: !data.sunday })
    case "zones": return show(sheets.zones(data.zone, deviceZone))
    case "zone": {
      const zone = button.dataset.zone!
      if (zone !== data.zone) await journal.change({ type: "preferences", zone, sunday: data.sunday })
      return closeSheet(from)
    }
    case "security": return show(sheets.security(await security().catch((e): undefined => {
      if (e instanceof Failure) throw e
    })), from)
    case "add-key": return show(sheets.enroll((await security()).recent), from)
    case "remove-key": return show(sheets.revoke(await security(), id), from)
    case "others": return show(sheets.panel("Sign out other devices?", `<form data-form="others">
      <p>Only this session will stay signed in. This won’t remove your passkeys.</p>
      <button type="submit" class="primary wide">Sign out other devices</button></form>`))
    case "download":
      download(data)
      return message("Exported your whole journal.")
    case "logout": {
      const saved = journal.finish(), passkey = "passkey" in button.dataset
      journal = undefined
      localStorage.setItem("leaving", String(passkey))
      history.replaceState(null, "", "#today")
      lock(passkey)
      return finishLeaving(saved)
    }
    case "archive": case "restore": {
      await journal.change({ type: act, id, version: activity(id).version })
      closeSheet(from)
      message(act === "archive" ? "Archived. Your history is saved." : "Activity restored.")
      return
    }
    case "new": {
      const start = view.tab === "today" ? view.day : data.today
      return show(sheets.editor(data, start, undefined, button.dataset.starter ? Number(button.dataset.starter) : undefined))
    }
    case "icons": return showIcons(!!$("#icons").hidden)
    case "edit": return show(sheets.editor(data, data.today, activity(id)))
    case "extra": return show(sheets.extra(view.day, data.activities.filter(a => !archived(a) && !scheduled(a,view.day) && !a.entries[view.day])))
    case "entry": return show(sheets.entry(activity(id), day, data.today))
    case "adjust": {
      const input = $<HTMLInputElement>("#entry-total")
      input.value = button.dataset.value ?? String(Math.min(+input.max, Math.max(0, +input.value + Number(by))))
      return
    }
    case "calendar": case "month": return show(sheets.pickDate(data, view.day, month || startMonth(view.day)))
    case "jump": return show(sheets.jumpDate(view.tab === "history" ? view.end : view.day, data.today, view.tab === "history"))
    case "today": return showDay(data.today)
    case "day": return showDay(day)
    case "week": return showWeek(day)
    case "range":
      view.range = Number(button.dataset.range)
      render()
      break
    case "detail":
      closeSheet()
      view.tab = "trends"
      view.filter = id
      if (location.hash !== "#trends") history.pushState(null, "", "#trends")
      render()
      window.scrollTo(0,0)
      break
    case "log": {
      const a = activity(id)
      const expected = a.entries[day] ?? 0
      const edit = by ? { by: Number(by) } : { expected, value: expected ? 0 : 1 }
      const saved = journal.change({ type: "log", id, day, ...edit })
      $("#reader").innerHTML = esc(a.name) + ", " + amount(a, activity(id).entries[day] ?? 0)
      return saved
    }
    case "close": return closeSheet()
  }
}

async function submit(form: HTMLFormElement) {
  const data = new FormData(form)
  const field = (s: string) => String(data.get(s) ?? "").trim()
  const mode = form.dataset.form
  if (mode === "owner") {
    await leave()
    await request("owner", { key: field("key"), zone: deviceZone })
    return start()
  }
  if (!journal) return
  const id = form.dataset.id ?? "", day = field("day"), from = opened()
  switch (mode) {
    // Return picks the first city found.
    case "zone": return $("#cities button")?.click()
    case "jump":
      if (view.tab === "history") showWeek(day)
      else showDay(day)
      break
    case "edit": {
      const days = data.getAll("days").map(Number)
      if (!days.length) throw new Failure("Choose at least one day.", 400)
      await journal.change({
        type: "save", id: id || undefined, version: Number(form.dataset.version), name: field("name"), kind: field("kind") as Kind,
        // A key that's only checked off has no numbers to fill in.
        icon: field("icon"), color: field("color"), unit: field("unit"), goal: Number(field("goal") || 1), step: Number(field("step") || 1), from: field("from") || journal.data.today, days,
      })
      if (!id) {
        if (opened() === from) showDay(view.tab === "today" ? view.day : journal.data.today)
        const row = $(`[data-row="${journal.data.activities.at(-1)!.id}"]`)
        if (row) {
          row.scrollIntoView({ block: "nearest" })
          if (!reducedMotion.matches) row.animate([{ opacity: .1, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 190 })
        } else message("Added to your scheduled days.")
      } else message("Changes saved.")
      break
    }
    case "entry": {
      const value = Number(field("value")), expected = Number(form.dataset.expected)
      if (value !== expected) {
        await journal.change({ type: "log", id, day, value, expected })
        const changed = $(`.cell[data-id="${id}"][data-day="${day}"] span`)
        if (changed && !reducedMotion.matches) changed.animate(
          [{ transform: "scale(.9)" }, { transform: "scale(1.12)" }, { transform: "none" }], { duration: 260 })
        $("#reader").textContent = value ? "Entry saved." : "Entry cleared."
      }
      break
    }
    case "register": {
      const optionsJSON = await request<Parameters<typeof startRegistration>[0]["optionsJSON"]>("enroll", { key: field("key") })
      const response = await startRegistration({ optionsJSON })
      await request("register", { challenge: optionsJSON.challenge, response, label: field("label") })
      message("Passkey added.")
      break
    }
    case "others":
      await request("others", {})
      message("Other devices signed out.")
      break
    case "revoke":
      await request("revoke", { id, key: field("key") })
      message("Passkey removed.")
      break
  }
  closeSheet(from)
}

document.addEventListener("click", e => {
  const el = e.target as Element
  if (el.matches("#icons input")) {
    $("#name").removeAttribute("data-suggest")
    if (e.detail) showIcons(false)
  }
  // Typing over a number replaces it.
  if (el.matches("dialog input[type=number]")) (el as HTMLInputElement).select()
  const link = el.closest("a")
  if (link?.hash && link.hash === location.hash) {
    e.preventDefault()
    navigate()
    return
  }
  const button = el.closest<HTMLElement>("[data-act]")
  if (button && !button.matches(":disabled")) {
    e.preventDefault()
    const from = opened()
    click(button).catch(error => report(error, from))
  }
})
document.addEventListener("submit", e => {
  e.preventDefault()
  const form = e.target as HTMLFormElement
  if (form.ariaBusy === "true") return
  form.ariaBusy = "true"
  const from = opened()
  submit(form).catch(error => report(error, from)).finally(() => { form.ariaBusy = null })
})
function inspectChart(input: HTMLInputElement) {
  const bars = document.querySelectorAll<HTMLElement>(".bar")
  const item = bars[Number(input.value)]
  const detail = item.dataset.detail!
  for (const bar of bars) bar.classList.toggle("selected", bar === item)
  $("#chart-value").textContent = detail
  input.ariaValueText = detail
}
document.addEventListener("input", e => {
  const input = e.target as HTMLInputElement
  if (input.id === "chart") inspectChart(input)
  if (input.id === "city") $("#cities").innerHTML = sheets.cities(input.value, journal!.data.zone, deviceZone)
  if (input.id === "name" && input.hasAttribute("data-suggest")) {
    const choice = sheets.suggestIcon(input.value)
    const option = $<HTMLInputElement>(`[name=icon][value="${choice}"]`, sheet)
    if (!option.checked) {
      option.checked = true
      paint()
    }
  }
})
document.addEventListener("pointermove", e => {
  const input = e.target as HTMLInputElement
  if (input.id !== "chart" || e.pointerType !== "mouse") return
  input.value = String(Math.floor(e.offsetX / input.offsetWidth * (Number(input.max) + 1)))
  inspectChart(input)
})
document.addEventListener("change", e => {
  const el = e.target as HTMLInputElement
  if (!journal) return
  const form = el.form
  if (form?.dataset.form === "edit") {
    if (el.name === "kind") for (const face of form.querySelectorAll<HTMLFieldSetElement>(".face")) face.disabled = face.dataset.kind !== el.value
    if (el.name === "icon" || el.name === "color") paint()
  }
  if (form?.dataset.form === "entry" && el.name === "day" && el.value && el.validity.valid)
    show(sheets.entry(activity(form.dataset.id!), el.value, journal.data.today))
  if (el.id === "filter") {
    view.filter = el.value
    render()
    $("#filter").focus({ preventScroll: true })
  }
})

// Makes a change, then slides each key from where it was to where it is now.
function slide(change: () => void, held?: HTMLElement) {
  const keys = () => Array.from(document.querySelectorAll<HTMLElement>(".movable")).filter(k => k !== held)
  const before = new Map(keys().map(k => [k.dataset.id, k.getBoundingClientRect()]))
  change()
  for (const key of keys()) {
    for (const a of key.getAnimations()) a.cancel()
    const from = before.get(key.dataset.id), to = key.getBoundingClientRect()
    if (from && (from.x !== to.x || from.y !== to.y) && !reducedMotion.matches)
      key.animate([{ translate:`${from.x - to.x}px ${from.y - to.y}px` }, { translate:"0 0" }],{ duration:170, easing:"cubic-bezier(.2,.8,.3,1)" })
  }
}
const order = () => Array.from(document.querySelectorAll<HTMLElement>(".movable"), k => k.dataset.id!)
function undo(error: unknown) {
  drawn = ""
  render()
  report(error)
}
function sort(ids: string[]) {
  const { activities } = journal!.data
  const all = [...ids, ...activities.filter(archived).map(a => a.id)]
  if (all.join() === activities.map(a => a.id).join()) render()
  else journal!.change({ type: "sort", ids: all }).catch(undo)
}

// A mouse can drag a key from anywhere. A finger uses the grip, so the page still scrolls.
document.addEventListener("pointerdown", e => {
  const from = e.target as Element, key = from.closest<HTMLElement>(".movable")
  if (!key || dragging || e.button || (e.pointerType !== "mouse" && !from.closest(".grip"))) return
  const keys = key.parentElement!, stop = new AbortController(), { signal } = stop
  const start = { x: e.pageX - key.offsetLeft, y: e.pageY - key.offsetTop }
  let x = e.clientX, y = e.clientY
  const follow = () => {
    if (!dragging) return
    const edge = Math.min(0, y - 70) || Math.max(0, y - innerHeight + 70)
    if (edge) window.scrollBy(0, edge / 5)
    const over = document.elementsFromPoint(x, y).map(el => el.closest(".movable")).find(k => k && k !== key && !k.getAnimations().length)
    if (over) slide(() => {
      drawn = ""
      if (key.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING) over.after(key)
      else over.before(key)
    }, key)
    // A key can't leave the sides of the case.
    const left = keys.offsetLeft - 8, right = left + keys.clientWidth - key.offsetWidth + 16
    key.style.translate = `${Math.max(left, Math.min(right, x + scrollX - start.x)) - key.offsetLeft}px ${y + scrollY - start.y - key.offsetTop}px`
    requestAnimationFrame(follow)
  }
  document.addEventListener("pointermove", move => {
    const moved = Math.hypot(move.clientX - x, move.clientY - y)
    if (!dragging && moved < 5) return
    x = move.clientX
    y = move.clientY
    if (dragging) return
    dragging = true
    key.classList.add("lifted")
    follow()
  }, { signal })
  const drop = () => {
    stop.abort()
    if (!dragging) return
    // Letting go of a key isn't a tap on it.
    addEventListener("click", e => e.stopPropagation(), { capture: true, once: true, signal: AbortSignal.timeout(50) })
    slide(() => {
      dragging = false
      drawn = ""
      sort(order())
    })
  }
  document.addEventListener("pointerup", drop, { signal })
  document.addEventListener("pointercancel", drop, { signal })
})
document.addEventListener("keydown", e => {
  const grip = (e.target as Element).closest<HTMLElement>(".grip"), by = { ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1 }[e.key]
  if (!grip || !by || dragging) return
  e.preventDefault()
  const ids = order(), index = ids.indexOf(grip.closest<HTMLElement>(".movable")!.dataset.id!), to = index + by
  if (to < 0 || to >= ids.length) return
  ;[ids[index], ids[to]] = [ids[to], ids[index]]
  slide(() => sort(ids))
})
setInterval(() => {
  if (journal) $("#hands")?.setAttribute("d", hands(journal.data.zone))
  else void finishLeaving()
}, 5000)

let outside = false
let held: { from: number, y: number, at: number, speed: number } | undefined
sheet.addEventListener("pointerdown", e => {
  const bounds = sheet.getBoundingClientRect()
  outside = e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom
  const target = e.target as Element
  if (!e.isPrimary || !matchMedia("(max-width:600px)").matches || !target.closest(".sheet-top") || target.closest("button")) return
  held = { from: e.clientY, y: e.clientY, at: e.timeStamp, speed: 0 }
  sheet.classList.add("held")
  sheet.setPointerCapture(e.pointerId)
})
sheet.addEventListener("pointermove", e => {
  if (!held) return
  held = { from: held.from, y: e.clientY, at: e.timeStamp, speed: (e.clientY - held.y) / (e.timeStamp - held.at || 1) }
  pull(Math.max(0, e.clientY - held.from))
})
sheet.addEventListener("lostpointercapture", e => {
  sheet.classList.remove("held")
  if (!held) return
  // A quick flick shuts it, and so does pulling it a third of the way.
  const { from, y, at, speed } = held
  held = undefined
  if (y - from > sheet.offsetHeight / 3 || (speed > .5 && e.timeStamp - at < 80)) closeSheet()
  else pull(0)
})
sheet.addEventListener("click", e => { if (outside && e.target === sheet) closeSheet() })
sheet.addEventListener("cancel", () => closeSheet())
// iPhone Safari only shows a button being pressed when the page listens for touches.
document.addEventListener("touchstart", () => {}, { passive: true })
window.addEventListener("hashchange", navigate)
window.addEventListener("online", () => journal?.refresh())
window.addEventListener("offline", () => offline(true))
window.addEventListener("storage", e => { if (journal && e.key === "leaving" && e.newValue) lock(e.newValue === "true") })
document.addEventListener("visibilitychange", () => {
  if (document.hidden) journal?.pause()
  else void journal?.refresh()
})
void start()

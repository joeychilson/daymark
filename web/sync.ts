import { nextValue, setValue, type Change, type Data, type Log } from "../src/habits"

export class Failure extends Error {
  constructor(message: string, readonly status: number, readonly passkey = false) { super(message) }
}

export async function request<T = unknown>(path: string, body?: object): Promise<T> {
  const result = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: body && { "Content-Type": "application/json", "X-Daymark": "1" },
    body: body && JSON.stringify(body),
    keepalive: !!body,
    signal: AbortSignal.timeout(12000),
  })
  const value = await result.json()
  if (!result.ok) throw new Failure(value.error, result.status, value.passkey)
  return value
}

// Opening the journal, or coming back to it, moves it to this device's day, so there's no time zone to set.
// Hearing from another device doesn't, or two in different places would keep moving it.
export const open = () => request<Data>("open", { zone: Intl.DateTimeFormat().resolvedOptions().timeZone })

type Update = { data: Data } | { revision: number, amount: number }
type Hooks = {
  render: (changed?: Log, before?: number) => void
  lock: (passkey: boolean) => void
  offline: (waiting: boolean) => void
}

export class Journal {
  data: Data
  private events?: EventSource
  private tail = Promise.resolve()
  private pending: Extract<Change, { type: "log" | "sort" }>[] = []
  private closed = false

  constructor(private saved: Data, private hooks: Hooks) {
    this.data = saved
    this.connect()
  }

  private connect() {
    if (this.closed || this.events || document.hidden) return
    const events = this.events = new EventSource("/api/events")
    events.onmessage = e => {
      const update = JSON.parse(e.data)
      if (update.locked) return this.hooks.lock(update.passkey)
      this.hooks.offline(false)
      void this.refresh(update)
    }
    events.onerror = () => {
      this.hooks.offline(true)
      if (events.readyState === EventSource.CLOSED) {
        this.pause()
        void this.refresh()
      }
    }
  }

  pause() {
    this.events?.close()
    this.events = undefined
  }

  stop() {
    this.closed = true
    this.pause()
  }

  // Taps made just before signing out still get saved.
  async finish() {
    await this.tail
    this.stop()
  }

  // Read snapshots and commit taps in order. A slower read can't overwrite a newer save.
  private queue(task: () => Promise<void>) {
    const result = this.tail.then(() => this.closed ? undefined : task())
    this.tail = result.catch(e => {
      if (e instanceof Failure && e.status === 401) this.hooks.lock(e.passkey)
    })
    return result
  }

  refresh(event?: Pick<Data, "revision" | "today">) {
    return this.queue(async () => {
      if (event && event.today === this.saved.today && event.revision === this.saved.revision) return
      const next = await (event ? request<Data>("data") : open())
      if (this.closed) return
      if (next.revision !== this.saved.revision || next.today !== this.saved.today) {
        this.saved = next
        this.paint()
        this.hooks.render()
      }
      this.hooks.offline(false)
      this.connect()
    }).catch(() => this.hooks.offline(true))
  }

  // Only unsaved taps and moves live in this overlay. A failed save rolls back without hiding the others.
  private paint() {
    if (!this.pending.length) {
      this.data = this.saved
      return
    }
    const activities = this.saved.activities.map(a => {
      const changes = this.pending.filter(c => c.type === "log" && c.id === a.id) as Log[]
      if (!changes.length) return a
      const copy = structuredClone(a)
      for (const c of changes) setValue(copy, c.day, nextValue(copy.entries[c.day] ?? 0, c))
      return copy
    })
    const order = this.pending.findLast(c => c.type === "sort")?.ids
    if (order) activities.sort((a,b) => order.indexOf(a.id) - order.indexOf(b.id))
    this.data = { ...this.saved, activities }
  }

  change(change: Change) {
    if (!navigator.onLine) return Promise.reject(new Failure("Reconnect to save changes.", 0))
    const instant = change.type === "log" || change.type === "sort"
    if (instant) {
      const before = change.type === "log" ? this.data.activities.find(a => a.id === change.id)!.entries[change.day] : 0
      this.pending.push(change)
      this.paint()
      this.hooks.render(change.type === "log" ? change : undefined, before)
    }
    return this.queue(async () => {
      const body = { op: crypto.randomUUID(), change, revision: this.saved.revision }
      let redraw = true
      try {
        const result = await request<Update>("change", body).catch(e => {
          if (e instanceof Failure || !navigator.onLine) throw e
          return request<Update>("change", body)
        })
        if ("data" in result) this.saved = result.data
        else if (change.type === "log") {
          const a = this.saved.activities.find(a => a.id === change.id)!
          setValue(a, change.day, result.amount)
          this.saved.revision = result.revision
          redraw = false
        }
      } catch (error) {
        void this.refresh()
        throw error
      } finally {
        if (instant) this.pending.shift()
        this.paint()
        if (redraw && !this.closed) this.hooks.render()
      }
    })
  }
}

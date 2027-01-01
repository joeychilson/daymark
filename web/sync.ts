import { localDay, nextValue, setValue, type Change, type Data, type Log } from "../src/habits"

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

type Update = { data: Data } | { revision: number, amount: number }
type Hooks = {
  render: (changed?: Log, before?: number) => void
  lock: (passkey: boolean) => void
  offline: (waiting: boolean) => void
}

export class Journal {
  private shown: Data
  private events?: EventSource
  private tail = Promise.resolve()
  private pending: Extract<Change, { type: "log" | "sort" }>[] = []
  private closed = false

  constructor(private saved: Data, private hooks: Hooks) {
    this.shown = saved
    this.connect()
  }

  // The day is always this device's own, so it turns over without waiting for the server or following another device.
  get data(): Data {
    return { ...this.shown, today: localDay() }
  }

  private connect() {
    if (this.closed || this.events || document.hidden) return
    const events = this.events = new EventSource("/api/events")
    events.onmessage = e => {
      const update = JSON.parse(e.data)
      if (update.locked) return this.hooks.lock(update.passkey)
      this.hooks.offline(false)
      void this.refresh(update.revision)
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

  refresh(revision?: number) {
    const since = this.saved.revision
    return this.queue(async () => {
      // Saves ahead of this notice may already cover it. A lower revision on arrival can be a restored backup.
      if (revision !== undefined && since <= revision && revision <= this.saved.revision) return
      const next = await request<Data>("data")
      if (this.closed) return
      if (next.revision !== this.saved.revision) {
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
      this.shown = this.saved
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
    this.shown = { ...this.saved, activities }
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
      const op = crypto.randomUUID()
      const send = () => request<Update>("change", { op, change, today: localDay(), revision: this.saved.revision })
      let redraw = true
      try {
        const result = await send().catch(e => {
          if (e instanceof Failure || !navigator.onLine) throw e
          return send()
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

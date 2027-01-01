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
  if (result.ok) return value
  // While a new version starts, the host answers in Daymark's place.
  if (!value.error) throw new Error("No answer from Daymark.")
  throw new Failure(value.error, result.status, value.passkey)
}

type Update = { data: Data } | { revision: number, amount: number }
type Tap = { op: string, change: Extract<Change, { type: "log" | "sort" }> }
type Hooks = {
  render: (changed?: Log, before?: number) => void
  lock: (passkey: boolean) => void
  offline: (waiting: boolean) => void
  unsent: () => void
  report: (error: unknown) => void
}

// Taps wait here until the server has them, so closing the app on a bad connection loses nothing.
const waiting = (): Tap[] => JSON.parse(localStorage.getItem("taps") ?? "[]")
function keep(taps: Tap[]) {
  if (taps.length) localStorage.setItem("taps", JSON.stringify(taps))
  else localStorage.removeItem("taps")
}
const forget = (op: string) => keep(waiting().filter(tap => tap.op !== op))
const refused = (e: unknown) => e instanceof Failure && e.status < 500 && e.status !== 401

function post(op: string, change: Change, revision?: number) {
  const send = () => request<Update>("change", { op, change, today: localDay(), revision })
  // A phone that just woke up finds its old connection closed, and a second try gets through.
  return send().catch(e => {
    if (!(e instanceof TypeError)) throw e
    return send()
  })
}

// Sends what an earlier visit couldn't. The server counts each tap once, however often it arrives.
export async function sendWaiting() {
  for (const { op, change } of waiting()) {
    await post(op, change).catch(e => { if (!refused(e)) throw e })
    forget(op)
  }
}

export class Journal {
  private shown: Data
  private events?: EventSource
  private tail = Promise.resolve()
  private pending: Tap[] = []
  private closed = false
  private again?: ReturnType<typeof setTimeout>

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
      void this.refresh(update.revision)
    }
    events.onerror = () => this.retry(1000)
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

  // Coming back to the app tries at once, so a hidden page can wait.
  private retry(wait: number) {
    this.pause()
    clearTimeout(this.again)
    this.again = setTimeout(() => { if (!document.hidden) void this.refresh() }, wait)
  }

  private lost() {
    if (this.closed) return
    this.hooks.offline(true)
    this.retry(5000)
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
      await this.flush()
      // Saves ahead of this notice may already cover it. A lower revision on arrival can be a restored backup.
      if (revision === undefined || since > revision || revision > this.saved.revision) {
        const next = await request<Data>("data")
        if (this.closed) return
        if (next.revision !== this.saved.revision) {
          this.saved = next
          this.paint()
          this.hooks.render()
        }
      }
      this.hooks.offline(false)
      this.connect()
    }).catch(() => this.lost())
  }

  // Only unsaved taps and moves live in this overlay. Undoing one leaves the others alone.
  private paint() {
    if (!this.pending.length) {
      this.shown = this.saved
      return
    }
    const waiting = this.pending.map(tap => tap.change)
    const activities = this.saved.activities.map(a => {
      const changes = waiting.filter(c => c.type === "log" && c.id === a.id) as Log[]
      if (!changes.length) return a
      const copy = structuredClone(a)
      for (const c of changes) setValue(copy, c.day, nextValue(copy.entries[c.day] ?? 0, c))
      return copy
    })
    const order = waiting.findLast(c => c.type === "sort")?.ids
    if (order) activities.sort((a,b) => order.indexOf(a.id) - order.indexOf(b.id))
    this.shown = { ...this.saved, activities }
  }

  // A tap the server refuses is undone. One that gets no answer stays, and is sent again.
  private async flush() {
    while (this.pending.length && !this.closed) {
      const { op, change } = this.pending[0]
      let redraw = true, refusal: unknown
      try {
        const result = await post(op, change, this.saved.revision)
        if ("data" in result) this.saved = result.data
        else if (change.type === "log") {
          const a = this.saved.activities.find(a => a.id === change.id)!
          setValue(a, change.day, result.amount)
          this.saved.revision = result.revision
          redraw = false
        }
      } catch (e) {
        if (!refused(e)) throw e
        refusal = e
      }
      this.pending.shift()
      forget(op)
      this.paint()
      if (redraw && !this.closed) this.hooks.render()
      if (refusal) {
        this.hooks.report(refusal)
        void this.refresh()
      }
    }
  }

  // Shows at once and saves when it can.
  tap(change: Tap["change"]) {
    const tap = { op: crypto.randomUUID(), change }
    const before = change.type === "log" ? this.data.activities.find(a => a.id === change.id)!.entries[change.day] : 0
    this.pending.push(tap)
    keep([...waiting(), tap])
    this.paint()
    this.hooks.render(change.type === "log" ? change : undefined, before)
    void this.queue(() => this.flush()).catch(() => {
      this.lost()
      if (!this.closed) this.hooks.unsent()
    })
  }

  // Shows once it's saved.
  async change(change: Exclude<Change, Tap["change"]>) {
    if (!navigator.onLine) throw new Failure("Reconnect to save changes.", 0)
    await this.queue(async () => {
      await this.flush()
      const result = await post(crypto.randomUUID(), change)
      if ("data" in result) this.saved = result.data
      this.paint()
      if (!this.closed) this.hooks.render()
    }).catch(e => {
      void this.refresh()
      throw e
    })
  }
}

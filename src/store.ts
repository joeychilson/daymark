import { Database } from "bun:sqlite"
import {
  activePlan, archived, colors, extendPlan, icons, iso, kinds, localDay, nextValue, validDay, week,
  type Activity, type Change, type Data, type Plan, type StoredActivity,
} from "./habits"

export class Problem extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export function requireThat(ok: unknown, message: string, status?: number): asserts ok {
  if (!ok) throw new Problem(message, status)
}

function integer(n: number, min = 1, max = 999999) {
  return Number.isSafeInteger(n) && n >= min && n <= max
}

function clean(s: string, min: number, max: number) {
  requireThat(typeof s === "string" && s.trim().length >= min && s.trim().length <= max && !/[\u0000-\u001f]/.test(s),
    `Use ${min} to ${max} characters.`)
  return s.trim()
}

export class Store {
  db: Database
  constructor(file: string) {
    this.db = new Database(file, { create: true, strict: true })
    this.db.run("PRAGMA journal_mode = WAL")
    this.db.run("PRAGMA synchronous = FULL")
    this.db.run("PRAGMA foreign_keys = ON")
    this.db.run("PRAGMA busy_timeout = 5000")
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1), zone TEXT, sunday INTEGER DEFAULT 0, revision INTEGER DEFAULT 0
      );
      INSERT OR IGNORE INTO settings (id) VALUES (1);
      CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY, position INTEGER NOT NULL, details TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS entries (
        id TEXT REFERENCES activities(id), day TEXT, amount INTEGER NOT NULL CHECK (amount > 0),
        PRIMARY KEY(id, day)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS receipts (op TEXT PRIMARY KEY, created INTEGER NOT NULL);
    `)
  }

  // Only screens left open since 0.2.0 or earlier still use this zone and day.
  settings() {
    const s = this.db.query<{ zone: string | null, sunday: number, revision: number }, []>(
      "SELECT zone, sunday, revision FROM settings"
    ).get()!
    const zone = s.zone || "UTC"
    return { revision: s.revision, zone, sunday: !!s.sunday, today: localDay(zone) }
  }

  snapshot(): Data {
    const activities = this.db.query<{ details: string }, []>(
      "SELECT details FROM activities ORDER BY position"
    ).all().map(({ details }): Activity => ({ ...JSON.parse(details), entries: {} }))
    const byID = new Map(activities.map(a => [a.id, a]))
    for (const { id, day, amount } of this.db.query<{ id: string, day: string, amount: number }, []>(
      "SELECT id, day, amount FROM entries"
    ).all()) byID.get(id)!.entries[day] = amount
    return { ...this.settings(), activities }
  }

  private activity(id: string): StoredActivity {
    requireThat(typeof id === "string", "Choose an activity.")
    const row = this.db.query<{ details: string }, [string]>("SELECT details FROM activities WHERE id = ?").get(id)
    requireThat(row, "Activity not found.", 404)
    return JSON.parse(row.details)
  }

  // One person uses this, so the last save wins. Store clicks and their receipts together, so retrying after a lost response never adds twice.
  change(op: string, c: Change, today = this.settings().today) {
    requireThat(typeof op === "string" && /^[0-9a-f-]{36}$/.test(op), "Missing change ID.")
    requireThat(c && typeof c === "object", "Invalid change.")
    return this.db.transaction(() => {
      const { revision } = this.settings()
      const now = Date.now()
      // A device's day has to be the date somewhere on Earth right now.
      const [earliest, latest] = [-12, 14].map(hours => iso(new Date(now + hours * 3600000)))
      requireThat(validDay(today) && today >= earliest && today <= latest, "Check the date on this device.")
      if (!this.db.query("INSERT OR IGNORE INTO receipts VALUES (?, ?)").run(op, now).changes)
        return { revision }
      // A tap can wait on a device for days before it's sent again.
      this.db.query("DELETE FROM receipts WHERE created < ?").run(now - 30 * 86400000)
      const amount = this.apply(c, today)
      this.db.run("UPDATE settings SET revision = revision + 1")
      return { revision: revision + 1, amount }
    }).immediate()
  }

  private apply(c: Change, today: string): number | undefined {
    if (c.type === "preferences") {
      requireThat(typeof c.sunday === "boolean", "Choose the first day of the week.")
      this.db.query("UPDATE settings SET sunday = ?").run(+c.sunday)
    } else if (c.type === "sort") {
      requireThat(Array.isArray(c.ids), "Invalid order.")
      c.ids.forEach((id, i) => this.db.query("UPDATE activities SET position = ? WHERE id = ?").run(i, id))
    } else if (c.type === "log") {
      const a = this.activity(c.id)
      requireThat(validDay(c.day) && c.day <= today, "Choose today or an earlier date.")
      const old = this.db.query<{ amount: number }, [string, string]>(
        "SELECT amount FROM entries WHERE id = ? AND day = ?"
      ).get(a.id, c.day)?.amount ?? 0
      if ("by" in c) requireThat(a.kind !== "check" && integer(c.by, -999999), "Invalid increment.")
      const amount = nextValue(old, c)
      requireThat(integer(amount, 0, a.kind === "check" ? 1 : 999999), "That amount is out of range.")
      if (amount) {
        this.db.query("INSERT OR REPLACE INTO entries VALUES (?, ?, ?)").run(a.id, c.day, amount)
        if (extendPlan(a, c.day)) this.save(a)
      } else this.db.query("DELETE FROM entries WHERE id = ? AND day = ?").run(a.id, c.day)
      return amount
    } else if (c.type === "save") {
      const old = c.id === undefined ? null : this.activity(c.id)
      requireThat(kinds.includes(c.kind) && colors.includes(c.color) && icons.includes(c.icon), "Choose a type, icon and color.")
      requireThat(!old || old.kind === c.kind || !this.db.query("SELECT 1 FROM entries WHERE id = ? LIMIT 1").get(old.id),
        "Activities with entries keep their tracking type.")
      requireThat(validDay(c.from) && c.from <= today && (!old || c.from === today), "Check the start date.")
      requireThat(Array.isArray(c.days) && c.days.length && c.days.length <= 7 && c.days.every(n => week.includes(n)),
        "Choose at least one day.")
      requireThat(integer(c.goal) && integer(c.step), "Use whole numbers from 1 to 999,999.")
      const plan = { from: c.from, goal: c.kind === "check" ? 1 : c.goal, days: week.filter(n => c.days.includes(n)) }
      this.save({
        id: old?.id ?? crypto.randomUUID(), name: clean(c.name, 1, 60), color: c.color, icon: c.icon,
        kind: c.kind, unit: c.kind === "count" ? clean(c.unit, 0, 18) : "", step: c.kind === "check" ? 1 : c.step,
        plans: updatePlan(old?.plans ?? [], plan),
      })
    } else if (c.type === "archive" || c.type === "restore") {
      const a = this.activity(c.id)
      const removing = c.type === "archive"
      if (archived(a) === removing) return
      const plan = activePlan(a)
      const next = { ...plan, from: today, days: removing ? [] : plan.days }
      const plans = removing ? [...a.plans, next] : updatePlan(a.plans, next)
      this.save({ ...a, plans })
    } else if (c.type === "delete") {
      const a = this.activity(c.id)
      requireThat(!this.db.query("SELECT 1 FROM entries WHERE id = ? LIMIT 1").get(a.id),
        "This activity has entries. Archive it to keep them.")
      this.db.query("DELETE FROM activities WHERE id = ?").run(a.id)
    } else throw new Problem("Unknown change.")
  }

  private save(record: StoredActivity) {
    this.db.query(`
      INSERT INTO activities VALUES (?, (SELECT COALESCE(MAX(position) + 1, 0) FROM activities), ?)
      ON CONFLICT(id) DO UPDATE SET details = excluded.details
    `).run(record.id, JSON.stringify(record))
  }
}

function updatePlan(plans: Plan[], next: Plan) {
  const earlier = plans.filter(p => p.from < next.from)
  const last = earlier.at(-1)
  if (last && last.goal === next.goal && last.days.join() === next.days.join()) return earlier
  return [...earlier, next]
}

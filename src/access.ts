import type { Database } from "bun:sqlite"
import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON, type WebAuthnCredential,
} from "@simplewebauthn/server"
import { requireThat, Problem } from "./store"

const hash = (s: string) => createHash("sha256").update(s).digest("hex")
const lifetime = 30 * 86400
const denied = "Couldn’t verify that passkey. Try again or use your owner key."

export type Session = { id: string, freshUntil: number }

export class Access {
  private key: Buffer
  private cookieName: string
  private origin: URL
  private pending = new Map<string, { session?: string, expires: number }>()
  private attempts = new Map<string, number[]>()

  constructor(private db: Database, ownerKey: string, origin: URL) {
    requireThat(/^[0-9a-f]{64}$/.test(ownerKey), "Set OWNER_KEY to 32 random bytes in lowercase hex.")
    this.key = Buffer.from(ownerKey)
    this.origin = origin
    this.cookieName = origin.protocol === "https:" ? "__Host-daymark" : "daymark-" + origin.port
    db.exec(`
      CREATE TABLE IF NOT EXISTS owner (tag TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, expires INTEGER, freshUntil INTEGER);
      CREATE TABLE IF NOT EXISTS passkeys (
        id TEXT PRIMARY KEY, publicKey BLOB, counter INTEGER, label TEXT, created INTEGER
      );
    `)
    // Rotating the owner secret cuts off old sessions and credentials, never the journal.
    const tag = hash(ownerKey)
    if (!db.query("SELECT 1 FROM owner WHERE tag = ?").get(tag)) db.transaction(() => {
      db.exec("DELETE FROM owner; DELETE FROM sessions; DELETE FROM passkeys;")
      db.query("INSERT INTO owner VALUES (?)").run(tag)
    }).immediate()
  }

  private throttle(name: string, max: number) {
    const now = Date.now()
    const times = (this.attempts.get(name) ?? []).filter(t => t > now - 60_000)
    requireThat(times.length < max, "Too many attempts. Try again in a minute.", 429)
    this.attempts.set(name, [...times, now])
  }

  private cookie(value: string, age: number) {
    return `${this.cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}` +
      (this.origin.protocol === "https:" ? "; Secure" : "")
  }

  session(request: Request): Session | null {
    const token = request.headers.get("cookie")?.split(/;\s*/).find(c => c.startsWith(this.cookieName + "="))?.split("=")[1]
    if (!token) return null
    return this.db.query<Session, [string, number]>(
      "SELECT id, freshUntil FROM sessions WHERE id = ? AND expires > ?"
    ).get(hash(token), Date.now())
  }

  private issue(fresh: boolean, old: Session | null) {
    const token = randomBytes(32).toString("hex")
    const now = Date.now()
    this.db.query("DELETE FROM sessions WHERE id = ? OR expires <= ?").run(old?.id ?? "", now)
    this.db.query("INSERT INTO sessions VALUES (?, ?, ?)").run(hash(token), now + lifetime * 1000, fresh ? now + 300_000 : 0)
    return this.cookie(token, lifetime)
  }

  logout(session: Session) {
    this.db.query("DELETE FROM sessions WHERE id = ?").run(session.id)
    return this.cookie("", 0)
  }

  revokeOthers(session: Session) {
    this.db.query("DELETE FROM sessions WHERE id != ?").run(session.id)
  }

  hasPasskey() {
    return !!this.db.query("SELECT 1 FROM passkeys LIMIT 1").get()
  }

  security(session: Session) {
    return {
      recent: session.freshUntil > Date.now(),
      passkeys: this.db.query("SELECT id, label, created FROM passkeys ORDER BY created").all(),
    }
  }

  // No attempt limit: a random 256-bit key can't be guessed, and a limit would let strangers lock the owner out.
  private checkKey(key: string) {
    requireThat(typeof key === "string" && /^[0-9a-f]{64}$/.test(key) && timingSafeEqual(Buffer.from(key), this.key),
      "That owner key didn’t match.", 403)
  }

  login(key: string, old: Session | null) {
    this.checkKey(key)
    return this.issue(true, old)
  }

  private confirm(session: Session, key: string) {
    if (session.freshUntil <= Date.now()) this.checkKey(key)
  }

  remove(session: Session, id: string, key: string) {
    this.confirm(session, key)
    requireThat(typeof id === "string" && this.db.query("DELETE FROM passkeys WHERE id = ?").run(id).changes, "Passkey not found.")
    this.revokeOthers(session)
  }

  private remember(challenge: string, session?: string) {
    const now = Date.now()
    for (const [id, item] of this.pending) if (item.expires <= now) this.pending.delete(id)
    this.pending.set(challenge, { session, expires: now + 120_000 })
  }

  private consume(challenge: string, session?: string) {
    const item = this.pending.get(challenge)
    this.pending.delete(challenge)
    requireThat(item && item.session === session && item.expires > Date.now(), "That request expired. Try again.", 403)
    return {
      expectedChallenge: challenge, expectedOrigin: this.origin.origin, expectedRPID: this.origin.hostname,
      requireUserVerification: true,
    }
  }

  async startRegistration(session: Session, key: string) {
    this.confirm(session, key)
    this.throttle("register", 10)
    const options = await generateRegistrationOptions({
      rpName: "Daymark", rpID: this.origin.hostname, userName: "Daymark owner",
      userID: createHash("sha256").update("Daymark user").update(this.key).digest(),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      excludeCredentials: this.db.query<{ id: string }, []>("SELECT id FROM passkeys").all(),
    })
    this.remember(options.challenge, session.id)
    return options
  }

  async register(session: Session, challenge: string, response: RegistrationResponseJSON, label: string) {
    const options = this.consume(challenge, session.id)
    requireThat(typeof label === "string" && label.trim().length > 0 && label.length <= 40, "Name this passkey.")
    const result = await verifyRegistrationResponse({ response, ...options }).catch(() => { throw new Problem(denied, 403) })
    requireThat(result.verified, denied, 403)
    const { id, publicKey, counter } = result.registrationInfo.credential
    requireThat(this.db.query("SELECT 1 FROM sessions WHERE id = ? AND expires > ?").get(session.id, Date.now()), denied, 403)
    this.db.query("INSERT INTO passkeys VALUES (?, ?, ?, ?, ?)").run(id, publicKey, counter, label.trim(), Date.now())
  }

  async startAuthentication() {
    this.throttle("authenticate", 30)
    const options = await generateAuthenticationOptions({ rpID: this.origin.hostname, userVerification: "required" })
    this.remember(options.challenge)
    return options
  }

  async authenticate(challenge: string, response: AuthenticationResponseJSON, old: Session | null) {
    const options = this.consume(challenge)
    requireThat(typeof response?.id === "string", denied, 403)
    const credential = this.db.query<WebAuthnCredential, [string]>(
      "SELECT id, publicKey, counter FROM passkeys WHERE id = ?"
    ).get(response.id)
    requireThat(credential, denied, 403)
    const result = await verifyAuthenticationResponse({ response, credential, ...options }).catch(() => { throw new Problem(denied, 403) })
    requireThat(result.verified, denied, 403)
    requireThat(this.db.query("UPDATE passkeys SET counter = ? WHERE id = ? AND counter = ?")
      .run(result.authenticationInfo.newCounter, response.id, credential.counter).changes, denied, 403)
    return this.issue(false, old)
  }
}

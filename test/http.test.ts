import { test, expect, beforeEach, afterEach } from "bun:test"
import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Store } from "../src/store"
import { Access } from "../src/access"
import { app } from "../src/http"
import { shift, week } from "../src/habits"

const origin = new URL("https://daymark.example")
const key = randomBytes(32).toString("hex")
let store: Store
let handle: ReturnType<typeof app>
let dir: string

function open(secret = key) {
  store = new Store(join(dir, "test.sqlite"))
  handle = app(store, new Access(store.db, secret, origin), origin)
}
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "daymark-"))
  open()
})
afterEach(() => {
  store.db.close()
  rmSync(dir, { recursive: true })
})

function call(path: string, cookie = "", body?: object, headers?: Record<string,string>) {
  const req = new Request(new URL(path, origin), {
    method: body ? "POST" : "GET", body: body && JSON.stringify(body),
    headers: { host: origin.host, cookie, origin: origin.origin, "content-type": "application/json", "x-daymark": "1", ...headers },
  })
  return handle(req, { timeout() {} } as unknown as Bun.Server<undefined>)
}
async function signIn() {
  const r = await call("/api/owner", "", { key })
  expect(r.status).toBe(200)
  const cookie = r.headers.get("set-cookie")!
  for (const attr of ["__Host-daymark=", "Secure", "HttpOnly", "SameSite=Strict", "Path=/"]) expect(cookie).toContain(attr)
  return cookie.split(";")[0]
}

test("closed to anonymous reads, edits, enrollment and event streams", async () => {
  for (const path of ["data","events","security"]) expect((await call("/api/" + path)).status).toBe(401)
  for (const path of ["change","enroll","register","others","revoke"]) expect((await call("/api/" + path, "", {})).status).toBe(401)
  expect((await call("/api/data", "__Host-daymark=invalid")).status).toBe(401)
  expect((await call("/api/owner", "", {key:"0".repeat(64)})).status).toBe(403)
  expect((await call("/api/owner", "", {key} as object, { host: "attacker.example" })).status).toBe(421)
  expect((await call("/src/access.ts")).status).toBe(404)
  expect((await call("/daymark.sqlite")).status).toBe(404)
  expect((await call("/healthz")).status).toBe(200)
})
test("cross-site requests and non-JSON writes are rejected even with a cookie", async () => {
  const cookie = await signIn()
  const invalid: Record<string,string>[] = [{ origin: "https://another.example" }, { "sec-fetch-site": "cross-site" }, { "x-daymark": "" }]
  for (const headers of invalid) expect((await call("/api/logout", cookie, {}, headers)).status).toBe(403)
  expect((await call("/api/logout",cookie,{},{"content-type":"text/plain"})).status).toBe(415)
  const r = await call("/api/data",cookie)
  expect(r.status).toBe(200)
  expect(r.headers.get("cache-control")).toBe("no-store")
  expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'")
  expect(r.headers.has("access-control-allow-origin")).toBeFalse()
  expect(JSON.stringify(await r.json())).not.toContain(key)
})
test("the same owner gets persistent history after a restart and a key rotation revokes sessions", async () => {
  const cookie = await signIn()
  const { today } = store.settings()
  const save = { type:"save", name:"Shower", kind:"check", icon:"shower", color:"blue", unit:"", days:week, step:1, goal:1, from:today }
  expect((await call("/api/change", cookie, {op:crypto.randomUUID(),change:save})).status).toBe(200)
  const { activities, revision } = store.snapshot()
  const day = shift(today, -1)
  const change = { type:"log", id:activities[0].id, day, value:1 }
  const reply = await call("/api/change", cookie, { op:crypto.randomUUID(), change, today, revision })
  expect(await reply.json()).toEqual({ revision: revision + 1, amount: 1 })
  store.db.close()
  open()
  const result = await (await call("/api/data",cookie)).json()
  expect(result.activities[0].plans[0].from).toBe(day)
  expect(result.activities[0].entries[day]).toBe(1)
  store.db.close()
  open(randomBytes(32).toString("hex"))
  expect((await call("/api/data",cookie)).status).toBe(401)
  expect(store.snapshot().activities[0].entries[day]).toBe(1)
})
test("sign out other devices, expire cookies and sign out this session", async () => {
  const a = await signIn(), b = await signIn()
  expect((await call("/api/others", a, {})).status).toBe(200)
  expect((await call("/api/security", b)).status).toBe(401)
  expect((await call("/api/security", a)).status).toBe(200)
  expect((await call("/api/logout",a,{})).headers.get("set-cookie")).toContain("Max-Age=0")
  expect((await call("/api/data",a)).status).toBe(401)
  const c = await signIn()
  store.db.run("UPDATE sessions SET expires = 1")
  expect((await call("/api/data",c)).status).toBe(401)
})
test("passkey ceremonies demand fresh proof, verification, correct origin and a single-use challenge", async () => {
  const c = await signIn()
  const options = await (await call("/api/enroll", c, {})).json()
  expect(options.rp.id).toBe(origin.hostname)
  expect(options.authenticatorSelection.userVerification).toBe("required")
  const bad = { response:{}, challenge:options.challenge, label:"Test" }
  expect((await call("/api/register", c, bad)).status).toBe(403)
  const replay = await call("/api/register", c, bad)
  expect(replay.status).toBe(403)
  expect((await replay.json()).error).toMatch(/expired/)
  const challenge = await (await call("/api/challenge","",{})).json()
  expect(challenge.userVerification).toBe("required")
  expect((await call("/api/unlock", "", {challenge:challenge.challenge,response:{id:"not-registered"}})).status).toBe(403)
  store.db.run("UPDATE sessions SET freshUntil = 0")
  expect((await call("/api/enroll", c, {})).status).toBe(403)
  expect((await call("/api/enroll", c, {key})).status).toBe(200)
})
test("wrong keys never stop the right one", async () => {
  for(let i=0;i<50;i++) expect((await call("/api/owner","",{key:"0".repeat(64)})).status).toBe(403)
  await signIn()
})

// Loopback-only test host. Neither this entry point nor its in-memory data ships.
import { randomBytes } from "node:crypto"
import { Access } from "../src/access"
import { app, limits } from "../src/http"
import { Store } from "../src/store"
import { sample } from "./sample"

export function preview({ port = 0, empty = false, signIn = false } = {}) {
  const owner = randomBytes(32).toString("hex")
  const store = new Store(":memory:")
  let handle: ReturnType<typeof app>
  const server = Bun.serve({
    ...limits, port, hostname: "127.0.0.1",
    async fetch(req, s) {
      const response = await handle(req, s)
      if (signIn && req.url === origin.href && response.ok) {
        if (!access.session(req)) response.headers.set("Set-Cookie", access.login(owner, null))
        if (import.meta.main) {
          const html = (await response.text()).replace("<title>Daymark", "<title>Daymark · Temporary preview")
            .replace('id="app"', 'id="app" data-notice="Sample journal · Resets on restart"')
          return new Response(html, response)
        }
      }
      return response
    },
  })
  const origin = new URL("http://localhost:" + server.port)
  const access = new Access(store.db, owner, origin)
  if (!empty) {
    store.change(crypto.randomUUID(), { type: "preferences", zone: Intl.DateTimeFormat().resolvedOptions().timeZone, sunday: false })
    sample(store)
  }
  handle = app(store, access, origin)
  return { origin, server, store, owner }
}

if (import.meta.main) {
  const { origin } = preview({ port: Number(process.env.PORT || 3210), signIn: true, empty: process.argv.includes("--empty") })
  console.log("Temporary Daymark preview at", origin.href)
}

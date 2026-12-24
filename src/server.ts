import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { Store, requireThat } from "./store"
import { Access } from "./access"
import { app, limits } from "./http"

process.umask(0o077)
const env = process.env
const port = Number(env.PORT || 3210)
const railway = Boolean(env.RAILWAY_PROJECT_ID || env.RAILWAY_ENVIRONMENT_ID)
const domain = env.RAILWAY_PUBLIC_DOMAIN
const address = env.APP_ORIGIN || (domain && "https://" + domain)
requireThat(!railway || address, "Add a public Railway domain or set APP_ORIGIN.")
const origin = new URL(address || "http://localhost:" + port)
const local = origin.origin === "http://localhost:" + port && !railway
requireThat(local || (origin.protocol === "https:" && origin.origin === address), "Use a single HTTPS origin with no trailing slash.")
requireThat(!railway || env.RAILWAY_VOLUME_MOUNT_PATH === "/data", "Mount a persistent Railway volume at /data.")
const path = railway ? "/data/daymark" : env.DATA_DIR
requireThat(path, "Set DATA_DIR to your persistent data directory.")
requireThat(env.OWNER_KEY, "Set OWNER_KEY to a random 64-character hex string.")
mkdirSync(path, { recursive: true })
const store = new Store(join(path, "daymark.sqlite"))
const access = new Access(store.db, env.OWNER_KEY, origin)
const server = Bun.serve({
  ...limits, hostname: local ? "127.0.0.1" : "0.0.0.0", port, fetch: app(store, access, origin),
})
console.log("Daymark listening on port", server.port)
function stop() {
  server.stop(true)
  store.db.close()
}
process.on("SIGTERM", stop)
process.on("SIGINT", stop)

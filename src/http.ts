import { readdirSync } from "node:fs"
import { Access } from "./access"
import { Problem, requireThat, Store } from "./store"

const json = (body: unknown, cookie?: string) => Response.json(body, {
  headers: cookie ? { "Set-Cookie": cookie } : {},
})

function headers(response: Response, secure: boolean) {
  const h = response.headers
  h.set("Content-Security-Policy", [
    "default-src 'self'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'", "object-src 'none'",
  ].join("; "))
  if (!h.has("Cache-Control")) h.set("Cache-Control", "no-store")
  h.set("X-Content-Type-Options", "nosniff")
  h.set("Referrer-Policy", "no-referrer")
  h.set("Cross-Origin-Resource-Policy", "same-origin")
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
  if (secure) h.set("Strict-Transport-Security", "max-age=31536000")
  return response
}

export function app(store: Store, access: Access, origin: URL) {
  const files = new Set(readdirSync("dist").map(f => "/" + f))
  const listeners = new Set<() => void>()
  function notify() {
    for (const update of listeners) update()
  }

  function events(req: Request) {
    let close: () => void
    const body = new ReadableStream({
      start(controller) {
        const send = () => {
          if (!access.session(req)) {
            controller.enqueue("data: " + JSON.stringify({ locked: true, passkey: access.hasPasskey() }) + "\n\n")
            close()
            controller.close()
            return
          }
          const { revision, today } = store.settings()
          controller.enqueue("data: " + JSON.stringify({ revision, today }) + "\n\n")
        }
        const timer = setInterval(send, 20000)
        close = () => {
          clearInterval(timer)
          listeners.delete(send)
        }
        listeners.add(send)
        send()
      },
      cancel() { close() },
    })
    return new Response(body, { headers: { "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" } })
  }

  async function route(req: Request, server: Bun.Server<undefined>) {
    const { pathname: path, search } = new URL(req.url)
    if (path === "/healthz" && req.method === "GET") {
      store.db.query("SELECT revision FROM settings").get()
      return new Response("OK")
    }
    requireThat(req.headers.get("host") === origin.host, "Invalid host.", 421)
    if (req.method === "GET" && (path === "/" || files.has(path))) {
      // A file asked for by version never changes.
      return new Response(Bun.file(path === "/" ? "dist/index.html" : "dist" + path),
        path !== "/" && search.startsWith("?v=") ? { headers: { "Cache-Control": "private, max-age=31536000, immutable" } } : {})
    }
    requireThat(path.startsWith("/api/"), "Not found.", 404)
    const site = req.headers.get("sec-fetch-site")
    const from = req.headers.get("origin")
    requireThat((!site || site === "same-origin" || site === "none") && (!from || from === origin.origin), "Invalid origin.", 403)

    const post = req.method === "POST"
    requireThat(post || req.method === "GET", "Method not allowed.", 405)
    let body
    if (post) {
      requireThat(from === origin.origin && req.headers.get("x-daymark") === "1", "Invalid origin.", 403)
      requireThat(req.headers.get("content-type")?.split(";")[0] === "application/json", "JSON required.", 415)
      body = await req.json().catch(() => null)
      requireThat(body && typeof body === "object" && !Array.isArray(body), "Invalid request.")
    }
    const session = access.session(req)
    if (post) {
      if (path === "/api/owner" || path === "/api/unlock") {
        const cookie = path === "/api/owner" ? access.login(body.key, session)
          : await access.authenticate(body.challenge, body.response, session)
        return json({ ok: true }, cookie)
      }
      if (path === "/api/challenge") return json(await access.startAuthentication())
    }
    if (!session) return Response.json({ error: "Sign in to Daymark.", passkey: access.hasPasskey() }, { status: 401 })
    if (!post) {
      if (path === "/api/data") return json(store.snapshot())
      if (path === "/api/security") return json(access.security(session))
      if (path === "/api/events") {
        server.timeout(req, 0)
        return events(req)
      }
    } else {
      switch (path) {
        // Screens left open since 0.2.0 still ask for this.
        case "/api/open": return json(store.snapshot())
        case "/api/change": {
          const result = store.change(body.op, body.change, body.today)
          notify()
          if (result.amount !== undefined && result.revision === body.revision + 1) return json(result)
          return json({ data: store.snapshot() })
        }
        case "/api/enroll": return json(await access.startRegistration(session, body.key))
        case "/api/register":
          await access.register(session, body.challenge, body.response, body.label)
          return json({ ok: true })
        case "/api/revoke": access.remove(session, body.id, body.key); break
        case "/api/others": access.revokeOthers(session); break
        case "/api/logout": {
          const cookie = access.logout(session)
          notify()
          return json({ ok: true }, cookie)
        }
        default: throw new Problem("Not found.", 404)
      }
      notify()
      return json({ ok: true })
    }
    throw new Problem("Not found.", 404)
  }

  return async (req: Request, server: Bun.Server<undefined>) => {
    let response
    try {
      response = await route(req, server)
    } catch (e) {
      if (!(e instanceof Problem)) console.error("A request failed.", e instanceof Error ? e.name : "Unknown error")
      const problem = e instanceof Problem ? e : new Problem("Daymark couldn’t complete that request.", 500)
      response = Response.json({ error: problem.message }, { status: problem.status })
    }
    return headers(response, origin.protocol === "https:")
  }
}

export const limits = { development: false, maxRequestBodySize: 64 * 1024, idleTimeout: 30 } as const

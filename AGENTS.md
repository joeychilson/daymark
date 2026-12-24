# Daymark

One private journal on one Railway service. `mise run dev` opens a throwaway copy with sample data.

## External contracts

- **The saved journal:** The volume mounted at `/data` holds the only copy, apart from its daily backups. Every release
  must open the journal the last one saved. Activities store the names in `icons`, `colors` and `kinds`, so never rename
  or remove one.
- **The container:** Other people run `ghcr.io/joeychilson/daymark:latest`, from the README's button or on their own
  servers, and some update automatically. Never rename it. Each release has to work with their journals and settings too.
- **The address:** Passkeys only work at the exact hostname they were made on. Changing it locks out every saved passkey
  until the owner signs in with their key and adds new ones.
- **The owner key:** Changing `OWNER_KEY` signs out every device and deletes every passkey. It never touches the journal.
- **One replica:** SQLite and sign-in attempts live in a single process. Never scale the service past one.
- **Unproxied DNS:** The address stays on Cloudflare as **DNS only** (unproxied). Its proxy would decrypt the journal on
  the way through.
- **No real journals in git:** Screenshots, tests and recordings use only the sample data in `test/sample.ts`.

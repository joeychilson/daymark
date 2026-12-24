# Daymark

A private habit tracker for one person, on your own server.

Each habit is a key. Tap it to check it off, count something or add minutes. The plant grows as you meet the day's
goals and blooms when you've met them all, and the cat acts out whatever you just did.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/screenshots/today-dark.png">
  <img src=".github/screenshots/today-light.png" alt="Daymark on a computer: a cat on a windowsill beside a plant, 3 of 6 goals met, and a key for each habit, such as Walk outside at 20 of 30 minutes">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/screenshots/phone-dark.png">
  <img src=".github/screenshots/phone-light.png" width="300" alt="Daymark on a phone, with the same screen above the same keys">
</picture>

## Install

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new/template/daymark)

This makes your own copy on [Railway](https://railway.com), with its own address, storage and owner key. It's set to back
up daily and to install new versions by itself. Railway bills you for what it uses.

1. In Railway, open the Daymark service, copy `OWNER_KEY` from **Variables** and save it in your password manager. Anyone
   who has it can open your journal.
2. Open the address, enter your owner key, then add a passkey under the gear › Security. On a phone, add the page to your
   home screen to use it like an app.

To use your own domain, add it to the service and set `APP_ORIGIN` to its full address with no slash at the end, such as
`https://habits.example.com`. Do it before adding passkeys, because they only work at the address they were made on.

### On your own server

Any computer that stays on works. Give it an HTTPS address, such as one from `tailscale serve --bg 3210`, make a key with
`openssl rand -hex 32`, then run:

```
docker run --detach --name daymark --restart unless-stopped --publish 127.0.0.1:3210:3210 --volume daymark:/data \
  --env OWNER_KEY=your-key --env APP_ORIGIN=https://your-address ghcr.io/joeychilson/daymark
```

## Privacy

There are no accounts, analytics or outside requests. Your journal is one SQLite file on your volume, and whoever can
open the Railway project can read it. Export, under the gear, saves a copy of everything as JSON.

If you lose your key or someone else gets it, set a new `OWNER_KEY`. That signs out every device and removes every
passkey, and your journal stays. Do the same after restoring a backup, because a backup also brings back the devices and
passkeys it was made with.

## Building

Needs [mise](https://mise.jdx.dev).

```
mise run dev        # try it at localhost:3210 with sample data that resets when it stops
mise run verify     # build, type check and tests
mise run browser    # use the whole app in Chrome and Safari's engine
mise run film       # record a walkthrough on sample data into video/
mise run release    # publish the version in package.json, starting with my own site
```

To keep a real journal on this computer instead, locked with your own key, open localhost:3211 after running:

```
mise run build
OWNER_KEY=your-key DATA_DIR="$HOME/.local/share/daymark" PORT=3211 bun --no-env-file src/server.ts
```

## License

[MIT](LICENSE). Third-party notices are in [THIRD_PARTY.md](THIRD_PARTY.md).

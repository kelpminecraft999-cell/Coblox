# WxYzWhosts — free 24/7 Minecraft server hosting panel

A full-stack game-server hosting app: register an account, deploy a Minecraft server in
seconds, and manage it from a rich dark-themed panel with a live console, file manager,
plugin/mod installer, player list, friend/assistant access sharing and a built-in
marketplace for selling ranks.

```bash
npm install
npm start          # http://localhost:3000
```

## Features

| Area | What you get |
| --- | --- |
| **Accounts** | Register / log in, bcrypt password hashing, JWT in an httpOnly cookie, profile editing |
| **Softwares** | Paper, Purpur, Spigot, Folia, Vanilla, Fabric, Forge, NeoForge, Quilt, Mohist, Arclight, Velocity, BungeeCord, Bedrock — each with its own version list |
| **Cracked support** | Per-server offline-mode toggle (writes `online-mode=false`, `enforce-secure-profile=false`) plus AuthMe, FastLogin and SkinsRestorer in the catalog |
| **Console** | Live websocket stream of every log line, command input with quick commands, log download, colour-coded chat/joins/warnings |
| **Files** | Browse, create, rename, delete, upload (multi-file), download and edit text files in-browser. Path traversal is blocked at the API |
| **Plugins & mods** | 38-item catalog filtered to what your software can actually load; installing writes a real jar + config folder into `/plugins` or `/mods` |
| **Players** | Live player list with ping, playtime, purchased rank and lifetime spend; OP / kick / ban buttons |
| **Marketplace** | Server owners create ranks, keys, kits and cosmetics with perks, price, stock and purchase commands. Public store page at `/store/:id` with checkout, order history and revenue tracking |
| **Sharing** | Invite anyone by username as `assistant` (co-admin), `friend` (console + files) or `viewer` (read-only). Every route is permission-checked server-side |
| **24/7** | Servers marked *always on* are booted at panel start and a supervisor re-launches them within 15s if they ever stop |
| **Network browser** | Public list of every server on the platform with live player counts and store links |

## How the runtime works

`server/engine.js` is pluggable:

* If a `java` binary **and** a `server.jar` exist for a server, the panel spawns the real
  process, pipes stdin/stdout to the console and parses join/leave lines.
* Otherwise it runs a faithful **simulation**: real boot sequence for the chosen software,
  plugin load lines, TPS/CPU/RAM metrics, player traffic, chat and a working command
  interpreter (`help`, `list`, `say`, `kick`, `ban`, `op`, `give`, `tp`, `tps`, `plugins`…).

This means the whole panel is demoable anywhere, and drops onto a real node without
changing the frontend.

## Layout

```
server/
  index.js     Express app, static hosting, /ws websocket, 24/7 supervisor
  routes.js    REST API (auth, servers, files, addons, shares, store, browse)
  engine.js    Server runtime: process spawn or simulation, console, players, metrics
  auth.js      Registration, login, JWT cookies, permission helpers
  catalog.js   Softwares, versions, plugin and mod catalog
  db.js        Atomic JSON document store (data/db.json)
public/
  index.html   SPA shell
  css/app.css  Theme
  js/app.js    Router, landing, auth, dashboard, browser, public store
  js/server.js Server view: console, files, addons, players, marketplace, access, settings
  js/ui.js     DOM/format helpers, MOTD § colour renderer, toasts, modals
  js/api.js    fetch wrapper
data/          Runtime state + per-server file trees (gitignored)
```

## Notes

* Set `WXYZ_SECRET` in production to override the default JWT signing secret.
* Store checkout is simulated — wire a payment provider into `POST /api/store/:id/buy`.

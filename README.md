# Blacksite

An original, cross-platform competitive tactical FPS: Vite + TypeScript + Three.js on the client, an
authoritative Node/WebSocket game server, optional Supabase persistence, and an Electron shell for
Windows desktop builds. All art, audio, weapons, maps, and characters are generated procedurally in
this repository — no third-party game assets are used.

## Status

Playable now:

- Bomb defusal vs. bots (offline), TDM, FFA, and a practice range.
- Real server-authoritative online bomb defusal (`server/index.ts`) with room join/create, freeze/live
  phases, economy buys, reload, hitscan damage, bomb plant/defuse/explosion, round scores, and
  match end.
- Full dark tactical UI: deploy menu, settings, armory skins, local profile and records, HUD,
  scoreboard, buy panel, pause, match-end, killfeed, objective progress.
- Two original maps (`Foundry Nine`, desert map), procedural PBR materials, PMREM lighting, bloom,
  pooled effects, synthesized positional audio.
- Optional Supabase auth/profile/stats/inventory/leaderboard module and SQL migrations.

## Quick start

```bash
npm install
cp .env.example .env        # optional: Supabase + game server URL
npm run dev                 # web client on http://localhost:5173
npm run server              # authoritative game server on ws://localhost:8080
# or both:
npm start
```

Connect online: open the Deploy tab, enter a callsign, set **Game server** to `ws://localhost:8080`
(or a supported `wss://` URL), and press **Connect online**. With two or more clients in the same
room the match starts automatically in a 12-second buy phase. Append `?code=ABCDE` to the server URL
to join a specific room; the first player creates it.

### Controls

| Input | Action |
| --- | --- |
| WASD / Shift / Space / Ctrl | Move / walk / jump / crouch |
| Mouse / LMB / RMB | Look / fire / aim |
| R | Reload |
| B | Buy menu (freeze phase) |
| E (hold) | Plant / defuse / pick up |
| 1–5, wheel | Equip primary, sidearm, knife, utilities |
| Tab | Scoreboard |
| Esc | Pause, unlock pointer |

## Desktop (Electron)

```bash
npm i -D electron electron-builder   # or: npm run desktop:setup
npm run build
npm run desktop:dev
npm run desktop:dist                # Windows NSIS installer in release/
```

The renderer runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, a locked
preload bridge, denied permission requests, and external links handed to the OS browser.

## Supabase (optional)

1. Create a project and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql)
   in the SQL editor.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`.
3. Open Profile → Cloud Account to sign in or register. Career records, cloud leaderboard, inventory,
   achievements, preferences, and friends tables are protected by row-level security.

The service-role key must never be shipped to the client; only the anon key is read by the renderer.

## Verification

```bash
npm run typecheck
npm run build
npm run server        # then GET http://localhost:8080/health
```

The server was exercised with multi-client WebSocket integration scripts: room creation, team
assignment, freeze→live transition, armor purchase, hitscan damage and kill, round-end scoring,
plant at site A, defuse, and ping/pong.

## Layout

```text
shared/          pure math, weapons, protocol, match clock/economy (client + server)
server/          authoritative ws room server, HTTP /health
src/             renderer: core, world, gameplay, entities, rendering, audio, ui, game sessions
desktop/         Electron main + preload (secure defaults)
supabase/        SQL migrations with RLS
docs/AUDIT.md    baseline audit, architecture, limitations, roadmap
```

## Known limitations

- Online currently supports bomb defusal only, with hitscan validation and movement sanity checks but
  no full client-side rewind/anti-cheat suite.
- Grenades/smoke are disabled online (offline they are fully simulated).
- Supabase features are opt-in and require a configured project; without it the game stores progress
  locally.
- Electron packaging requires `electron-builder` to be installed and was not executed in this
  environment.

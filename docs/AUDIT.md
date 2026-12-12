# Blacksite — audit, architecture, and roadmap

_Last updated: 2026-12-12_

## 1. Baseline

The workspace started empty. Every file in this repository was created for this project; no prior
WarzoneArena/Project Strike code or third-party game assets were reused. The project targets
"original content only": maps, textures, weapon models, soldier rigs, sounds, UI, and naming are
procedural or authored here.

## 2. Working features

### Client / rendering

- Vite 6 + TypeScript (strict) + Three.js WebGL2, ACES tone mapping, PMREM environment lighting,
  hemisphere + shadowed directional sun, shader sky, quality presets (low/medium/high/ultra).
- Procedural PBR texture library (albedo, normal, roughness) and a material set shared across maps.
- Two original maps: **Foundry Nine** (industrial) and **Dune Break** (desert), each with cover,
  spawns, bomb sites, nav graph, fog/sky tuning.
- EffectComposer with bloom/OutputPass, pooled tracers, impacts, decals, muzzle flashes, explosions,
  smoke volumes, screen shake.
- Procedural soldier rigs (box-built with animation for walk, crouch, fire, hit flash, death),
  name tags, viewpoint weapon models with sway/bob/reload/inspect/equip animations.
- Synthesized Web Audio: per-weapon gunshots, footsteps, hit/kill cues, bomb beeps, ambient loop,
  positional playback for remote events.

### Gameplay (offline)

- LocalPlayer kinematic capsule/AABB physics with step-up, landing, crouch height checks, footsteps.
- Six weapons + knife + frag + smoke with spread, movement inaccuracy, ADS, recoil, pellets,
  reload, ammo, buy economy.
- Bomb defusal vs. bots: 5v5 sides, halftime swap, plant/defuse hold, kit timing, round/economy rules,
  first-to-7.
- TDM (40 kills), FFA (30 kills), practice range (free buy, roaming bots).
- Nav-graph BFS + LOS bot AI, bomb carrier logic, combat reactions, difficulty scaling.
- Match director owns the shared `MatchClock` (freeze 12s, round 100s, bomb 40s, defuse 10/5s) and
  shared economy (`shared/match.ts`).

### Gameplay (online, server-authoritative)

- `server/index.ts`: Node `ws` server + HTTP `/health`, rooms keyed by 5-character codes, auto-match
  by map into waiting rooms, 2–10 players, automatic A/B balancing.
- Defusal rules enforced server-side: freeze/live, round timer, elimination, plant/defuse progress,
  bomb explosion with distance/LOS damage, round and match scoring, halftime swap.
- Hitscan validation with `rayCapsule` against player bodies/heads and `rayAabb` world geometry,
  armor mitigation, headshot multipliers, range limits, per-weapon fire-rate and reload enforcement.
- Economy: start money, win/loss rewards, kill/plant/defuse rewards, armor/kit/weapon purchases only
  during freeze while alive.
- Snapshots at 15 Hz (`welcome`, `state`, `hit`, `killed`, `roundEnd`, `matchEnd`, `event`, `error`,
  `pong`), input at ~20 Hz with movement-distance sanity checks and position clamps.
- Client `OnlineSession` interpolates remote rigs, syncs bomb visuals, applies authoritative
  HP/armor/money/loadout/ammo, sends fire/reload/buy/plant/defuse/pickup, and drives the same HUD.
- Match auto-restarts after match end; rooms reset to waiting when population drops below two; no
  bots or fake players online.

### UI / meta

- Dark professional menu: Deploy, Settings, Armory skins, Profile, Records.
- HUD: team scores, phase/round, timer, alive strip, objective + progress bar, vitals/armor/money,
  bomb/kit tags, weapon/ammo, crosshair, scope mask, hitmarker, damage vignette, killfeed,
  scoreboard, buy grid, pause, death overlay, match-end, banners.
- Settings persisted to localStorage (quality, FOV, sensitivity, volumes, crosshair, FPS overlay,
  invert Y, skin, server URL, callsign).
- Local career stats (matches, wins, kills/deaths/headshots, rounds, time, best kills).
- Optional Supabase client: email/password auth, profile + cloud stats, match submission via
  `apply_match_stats` RPC, global K/D leaderboard, inventory/achievement/preferences/friends schema
  with RLS.
- Electron shell with context isolation, sandbox, no node integration, locked preload, denied
  permissions, external-link handling, Windows NSIS packaging config.
- Content Security Policy in `index.html`.

## 3. Missing / incomplete

- **Online modes other than defusal.** TDM/FFA/practice are offline-only in this milestone.
- **Online grenades/smoke.** Utility purchases and throws are rejected online; offline they work.
- **Movement authority.** The server validates step distance and clamps positions, but does not
  simulate full collision or perform lag compensation/rewind. A cheating client can still move
  within the per-input budget; production needs server-side physics or snapshot rewind.
- **Supabase UX.** Sign-in/up/out, cloud stats and leaderboard are wired; inventory acquisition,
  achievements progress, friends UI, and settings sync are schema-ready but not surfaced in-game.
- **Ranked matchmaking / parties / voice / replays.**
- **Electron packaging** was configured but `electron-builder` was not installed/executed here; no
  Windows installer artifact exists in `release/`.
- **Automated test suite.** There is no Vitest/Playwright suite yet. Verification is TypeScript,
  production build, and manual multi-client WebSocket integration scripts (removed after use).
- **Visual browser verification of live gameplay** could not be captured in this environment because
  the in-app Browser panel was not available for pointer/screenshot operations; menu structure was
  inspected earlier, and the client compiles and builds. A manual smoke test is still required.

## 4. Known limitations / design notes

- Defusal online has no bots (intentional honesty requirement). With one player the room waits.
- Joining a live room by code spawns you at your side's spawn with full HP but you keep pistol/armor
  state from before; ranked rejoin handling is future work.
- Hit damage online is applied instantly (server-authoritative); client shows hitmarker/killfeed from
  server messages, and local tracer/impact effects are cosmetic.
- Weapon falloff is not modeled beyond per-weapon max range.
- Audio is synthesized; no voice or licensed samples.
- Maps are geometry-authored with procedural materials, not hand-painted production art.

## 5. Architecture

```text
shared/                 pure, environment-agnostic
  math.ts               Vec3, AABB raycast, ray/capsule, helpers
  weapons.ts            weapon definitions, slots, skins
  protocol.ts           team/side, snapshots, client/server message unions
  match.ts              MatchClock, MODE_CONFIGS, ECONOMY

server/index.ts         ws rooms, authoritative defusal simulation, HTTP health

src/
  main.ts               bootstraps UI, deploy/connect, lifecycle
  game/
    session.ts          GameSession contract used by the renderer
    localMatch.ts       offline match director (bots, bomb, economy, effects)
    onlineSession.ts    ws client, remote rigs, bomb sync, server event translation
    game.ts             renderer/game-loop orchestrator, input, HUD push
  core/                 settings, input, local stats
  world/                map build + raycast/LOS/nav path
  maps/                 industrial, desert, shared map types
  physics/              kinematic character collider
  gameplay/             combatant/local player, bomb, weapon system
  entities/             soldier rig, bot AI
  rendering/            materials, environment, effects, viewmodel
  audio/                synthesized Web Audio manager
  ui/                   menu/HUD/buy/scoreboard DOM manager
  backend/supabase.ts   optional auth/stats/leaderboard client

desktop/                Electron main + preload
supabase/               SQL migrations with RLS
```

The renderer depends only on `GameSession`; `LocalMatch` and `OnlineSession` are interchangeable.
The server imports the same `shared/` modules and map data, so rules and geometry stay in one place.

## 6. Dependencies

Runtime: `three`, `ws`, `@supabase/supabase-js`.
Dev/build: `vite`, `typescript`, `tsx`, `concurrently`, `@types/node`, `@types/three`, `@types/ws`.
Desktop (install on demand): `electron`, `electron-builder`.

No asset packs, UI kits, or game engines beyond Three.js.

## 7. Database changes

`supabase/migrations/0001_init.sql` creates and protects:

| Table | Purpose | RLS |
| --- | --- | --- |
| `profiles` | callsign, avatar color, timestamps | public read, self insert/update |
| `player_stats` | career aggregate counters | public read, self insert (RPC updates) |
| `matches` | per-match history | own rows only |
| `inventory_items` / `player_inventory` | cosmetic catalog / ownership | catalog public, ownership self |
| `achievements` / `player_achievements` | definitions / unlocks | definitions public, unlocks self |
| `player_preferences` | cloud settings JSON | self only |
| `friends` | pending/accepted/blocked edges | participants only |

Plus a signup trigger that creates profile + stats rows, a `security invoker` stats-folding RPC,
and a `leaderboard` view ordered by K/D. All tables enable RLS; the anon key is the only credential
in the renderer.

## 8. Multiplayer infrastructure

- Deploy the WebSocket server to a Node host (Fly.io, Railway, Render, a VPS, etc.) behind TLS;
  expose `wss://`. The web client defaults to `ws://localhost:8080` and honors
  `VITE_GAME_SERVER_URL` or the in-game server field.
- Web hosting: `npm run build` emits a static `dist/` deployable to Vercel (framework preset: Vite,
  output `dist`). The game server is a separate long-lived process; it cannot run on Vercel static
  hosting.
- Health check: `GET /health` returns room/player counts.
- Supabase hosts auth/Postgres; it is not used for realtime gameplay.

## 9. Roadmap

1. **Online parity:** add TDM/FFA/practice to the server; sync utility throws; team spectate.
2. **Competitive integrity:** server-side movement collision or full rewind, rate/abuse limits,
   reconnect-and-rejoin with round state, surrender/vote.
3. **Matchmaking:** lobbies/parties, skill buckets, region selection, room browser, private codes UI.
4. **Backend UX:** inventory unlocks, achievements progress, cloud settings sync, friends/party UI,
   match history page, secure match result attestation.
5. **Presentation:** more maps and weapon variety, improved rig animation (blend trees), occlusion-
   aware positional audio, killcam/round replay, accessibility settings.
6. **Delivery:** CI (typecheck, build, Vitest, Playwright), signed Windows installer via
   electron-builder, auto-update channel, Vercel + game-server deployment pipeline.
7. **Operations:** telemetry, structured logs, metrics/alerts, load tests, moderation and abuse
   tooling.

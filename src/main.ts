// Blacksite — single-file client build.
// Every client-side system lives below: shared math and rules, maps, PBR materials,
// rendering, audio, physics, gameplay, bots, bomb logic, local and online matches,
// UI, the Supabase client and the bootstrap. The Electron shell, the authoritative
// WebSocket server and the server-side shared modules remain separate by necessity.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';


// ======================================================================
// styles (inlined from styles.css)
// ======================================================================
const BLACKSITE_CSS = `:root {
  --bg: #07090b;
  --bg-2: #0c1013;
  --panel: rgba(15, 20, 24, 0.92);
  --panel-2: rgba(20, 26, 31, 0.85);
  --line: rgba(255, 255, 255, 0.08);
  --line-strong: rgba(255, 255, 255, 0.16);
  --text: #e8edf1;
  --muted: #8c979f;
  --mint: #7dffb2;
  --mint-dim: rgba(125, 255, 178, 0.16);
  --orange: #ff9a3c;
  --cyan: #43c7ff;
  --red: #ff5a5a;
  --font-display: 'JetBrains Mono', 'SFMono-Regular', ui-monospace, Menlo, monospace;
  --font-body: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

* { box-sizing: border-box; margin: 0; padding: 0; }

html, body { width: 100%; height: 100%; overflow: hidden; background: var(--bg); color: var(--text); font-family: var(--font-body); }

#app { position: relative; width: 100vw; height: 100vh; }

#game { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; }

#ui { position: absolute; inset: 0; pointer-events: none; }

.hidden { display: none !important; }

button { font-family: inherit; color: inherit; background: none; border: none; cursor: pointer; }

.btn {
  pointer-events: auto;
  font-family: var(--font-display);
  font-size: 12px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  padding: 11px 20px;
  border: 1px solid var(--line-strong);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text);
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}
.btn:hover { background: rgba(255, 255, 255, 0.08); border-color: rgba(255, 255, 255, 0.32); }
.btn:active { transform: translateY(1px); }
.btn.primary { background: var(--mint); border-color: var(--mint); color: #04160c; font-weight: 700; }
.btn.primary:hover { background: #a1ffc8; border-color: #a1ffc8; }
.btn.ghost { color: var(--muted); }
.btn.ghost:hover { color: var(--text); }
.btn.small { padding: 7px 12px; font-size: 10px; }
.btn.big { padding: 15px 46px; font-size: 13px; }
.btn:disabled { opacity: 0.3; cursor: not-allowed; }

/* ---------------- loading ---------------- */
.loading-screen {
  position: absolute; inset: 0; z-index: 50;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 26px;
  background: radial-gradient(circle at 50% 40%, #10161a 0%, #050708 70%);
  transition: opacity 0.5s ease;
}
.loading-screen.done { opacity: 0; pointer-events: none; }
.loading-mark { font-family: var(--font-display); font-size: 34px; letter-spacing: 0.42em; color: var(--text); padding-left: 0.42em; }
.loading-bar { width: 240px; height: 2px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
.loading-bar span { display: block; width: 40%; height: 100%; background: var(--mint); animation: load-slide 1.1s ease-in-out infinite; transition: width 0.25s ease; }
.loading-screen p { font-family: var(--font-display); font-size: 10px; letter-spacing: 0.2em; color: var(--muted); text-transform: uppercase; max-width: 460px; line-height: 1.8; text-align: center; }
.loading-screen.boot--error .loading-mark { color: var(--red); }
.loading-screen.boot--error .loading-bar span { background: var(--red); animation: none; }
.loading-screen.boot--error p { color: var(--red); }
.boot-retry { margin-top: 4px; }
@keyframes load-slide { 0% { transform: translateX(-120%); } 100% { transform: translateX(360%); } }

/* ---------------- menu ---------------- */
.screen { position: absolute; inset: 0; z-index: 20; pointer-events: auto; }

.menu {
  display: grid;
  grid-template-columns: 250px 1fr;
  background:
    radial-gradient(1200px 700px at 78% 8%, rgba(125, 255, 178, 0.045), transparent 60%),
    radial-gradient(900px 600px at 10% 100%, rgba(67, 199, 255, 0.05), transparent 60%),
    linear-gradient(160deg, #0a0d10 0%, #070a0c 100%);
}

.menu-rail {
  border-right: 1px solid var(--line);
  display: flex; flex-direction: column;
  padding: 28px 22px 22px;
  background: rgba(6, 9, 11, 0.6);
}
.brand { display: flex; align-items: center; gap: 12px; margin-bottom: 40px; }
.brand-mark {
  width: 38px; height: 38px; display: grid; place-items: center;
  background: var(--mint); color: #04160c; font-family: var(--font-display); font-weight: 800; font-size: 20px;
  clip-path: polygon(0 0, 100% 0, 100% 72%, 75% 100%, 0 100%);
}
.brand b { display: block; font-family: var(--font-display); letter-spacing: 0.24em; font-size: 14px; }
.brand small { display: block; font-size: 9px; letter-spacing: 0.18em; color: var(--muted); text-transform: uppercase; margin-top: 3px; }

.menu-tabs { display: flex; flex-direction: column; gap: 4px; }
.tab {
  text-align: left; font-family: var(--font-display); font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase;
  color: var(--muted); padding: 12px 14px; border-left: 2px solid transparent; transition: color 0.15s, background 0.15s, border-color 0.15s;
}
.tab:hover { color: var(--text); background: rgba(255, 255, 255, 0.03); }
.tab.active { color: var(--mint); border-left-color: var(--mint); background: var(--mint-dim); }

.rail-footer { margin-top: auto; display: flex; flex-direction: column; gap: 6px; font-size: 9px; letter-spacing: 0.16em; color: rgba(140, 151, 159, 0.6); text-transform: uppercase; }
.rail-footer a { color: inherit; text-decoration: none; }
.rail-footer a:hover { color: var(--muted); }

.menu-body { padding: 40px 48px; overflow-y: auto; scrollbar-width: thin; }
.panel { display: none; max-width: 1120px; }
.panel.active { display: block; animation: panel-in 0.28s ease; }
@keyframes panel-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

.panel-head { margin-bottom: 26px; }
.panel-head h1 { font-family: var(--font-display); font-size: 26px; letter-spacing: 0.18em; text-transform: uppercase; font-weight: 700; }
.panel-head p { color: var(--muted); font-size: 13px; margin-top: 8px; max-width: 680px; line-height: 1.55; }

.field-row { display: flex; gap: 14px; margin-bottom: 26px; flex-wrap: wrap; }
.field { display: flex; flex-direction: column; gap: 7px; flex: 1; min-width: 160px; }
.field > span { font-family: var(--font-display); font-size: 9px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); }
.field > span b { color: var(--mint); font-weight: 600; }
.field input[type='text'], .field input:not([type]), .field select, .field input[readonly] {
  background: rgba(255, 255, 255, 0.04); border: 1px solid var(--line); color: var(--text);
  padding: 10px 12px; font-family: var(--font-display); font-size: 12px; letter-spacing: 0.08em; outline: none;
}
.field input:focus, .field select:focus { border-color: var(--mint); }
.field.compact { min-width: 220px; }
.status-input { color: var(--muted) !important; font-size: 10px !important; letter-spacing: 0.12em !important; }
.status-input.ok { color: var(--mint) !important; }
.status-input.err { color: var(--red) !important; }
input[type='range'] { accent-color: var(--mint); }
input[type='color'] { width: 100%; height: 34px; background: none; border: 1px solid var(--line); padding: 2px; cursor: pointer; }

.section-label { font-family: var(--font-display); font-size: 10px; letter-spacing: 0.22em; color: var(--muted); text-transform: uppercase; margin: 26px 0 12px; }

.mode-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.mode-card {
  text-align: left; padding: 16px 16px 18px; border: 1px solid var(--line); background: var(--panel-2);
  display: flex; flex-direction: column; gap: 8px; min-height: 132px; position: relative; overflow: hidden; transition: border-color 0.15s, background 0.15s, transform 0.15s;
}
.mode-card:hover { border-color: rgba(255, 255, 255, 0.26); transform: translateY(-2px); }
.mode-card.active { border-color: var(--mint); background: linear-gradient(160deg, rgba(125, 255, 178, 0.12), rgba(20, 26, 31, 0.9)); }
.mode-card.active::after { content: ''; position: absolute; top: 0; left: 0; width: 100%; height: 2px; background: var(--mint); }
.mode-tag { font-family: var(--font-display); font-size: 8px; letter-spacing: 0.18em; color: var(--muted); }
.mode-card b { font-family: var(--font-display); font-size: 14px; letter-spacing: 0.06em; }
.mode-blurb { font-size: 11px; color: var(--muted); line-height: 1.5; margin-top: auto; }

.map-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.map-card {
  text-align: left; border: 1px solid var(--line); padding: 18px 18px 20px; background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.03), transparent 55%), var(--panel-2);
  display: flex; flex-direction: column; gap: 8px; position: relative; transition: border-color 0.15s, transform 0.15s;
}
.map-card:hover { border-color: rgba(255, 255, 255, 0.26); transform: translateY(-2px); }
.map-card.active { border-color: var(--cyan); box-shadow: inset 0 0 0 1px rgba(67, 199, 255, 0.3); }
.map-name { font-family: var(--font-display); font-size: 15px; letter-spacing: 0.08em; }
.map-meta { font-size: 11px; line-height: 1.55; color: var(--muted); }

.deploy-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-top: 30px; flex-wrap: wrap; }
.online-join { display: flex; align-items: flex-end; gap: 8px; }
.tip { margin-top: 16px; font-size: 10px; letter-spacing: 0.08em; color: rgba(140, 151, 159, 0.75); text-transform: uppercase; font-family: var(--font-display); line-height: 1.7; }

.settings-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 26px; max-width: 760px; }
.check { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--muted); pointer-events: auto; cursor: pointer; }
.check input { accent-color: var(--mint); width: 15px; height: 15px; }

.skin-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 10px; max-width: 900px; }
.skin-card { display: flex; flex-direction: column; gap: 9px; padding: 14px; border: 1px solid var(--line); background: var(--panel-2); text-align: left; transition: border-color 0.15s; }
.skin-card:hover { border-color: rgba(255, 255, 255, 0.28); }
.skin-card.active { border-color: var(--mint); box-shadow: inset 0 0 0 1px rgba(125, 255, 178, 0.35); }
.skin-swatch { height: 54px; background: linear-gradient(115deg, var(--sw) 0%, var(--sa) 55%, var(--sw) 100%); border: 1px solid rgba(255, 255, 255, 0.1); }
.skin-name { font-family: var(--font-display); font-size: 12px; letter-spacing: 0.05em; }
.skin-rarity { font-family: var(--font-display); font-size: 8px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }
.r-standard { color: #8c979f; } .r-field-tested { color: #6fa8ff; } .r-restricted { color: #a98bff; } .r-classified { color: #ff74d4; } .r-covert { color: #ff5a5a; }

.stat-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; max-width: 900px; margin-bottom: 20px; }
.stat { border: 1px solid var(--line); background: var(--panel-2); padding: 16px; display: flex; flex-direction: column; gap: 8px; }
.stat span { font-family: var(--font-display); font-size: 8px; letter-spacing: 0.18em; color: var(--muted); }
.stat b { font-family: var(--font-display); font-size: 24px; letter-spacing: 0.02em; }

.board-table { width: 100%; max-width: 760px; border-collapse: collapse; font-family: var(--font-display); font-size: 11px; }
.board-table th { text-align: left; font-size: 8px; letter-spacing: 0.18em; color: var(--muted); padding: 8px 10px; border-bottom: 1px solid var(--line-strong); font-weight: 500; }
.board-table td { padding: 9px 10px; border-bottom: 1px solid var(--line); letter-spacing: 0.04em; }
.board-table tr.me td { color: var(--mint); }

/* ---------------- HUD ---------------- */
.hud { position: absolute; inset: 0; z-index: 10; pointer-events: none; }

.hud-top {
  position: absolute; top: 14px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: stretch; gap: 2px;
  background: rgba(8, 11, 13, 0.72); border: 1px solid var(--line); backdrop-filter: blur(6px);
}
.team-score { display: flex; align-items: center; gap: 10px; padding: 8px 18px; font-family: var(--font-display); }
.team-score b { font-size: 22px; font-weight: 700; line-height: 1; }
.team-score.a b, .team-score.a .team-label { color: var(--orange); }
.team-score.b b, .team-score.b .team-label { color: var(--cyan); }
.team-label { font-size: 9px; letter-spacing: 0.16em; color: var(--muted); }
.clock-block { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6px 24px; border-left: 1px solid var(--line); border-right: 1px solid var(--line); min-width: 120px; }
.clock-block b { font-family: var(--font-display); font-size: 20px; letter-spacing: 0.04em; }
.clock-block b.danger { color: var(--red); }
.clock-block span { font-family: var(--font-display); font-size: 7.5px; letter-spacing: 0.2em; color: var(--muted); margin-top: 2px; }
#hud-phase { color: var(--mint); }

.alive-strip {
  position: absolute; top: 76px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 8px; font-family: var(--font-display); font-size: 11px;
  background: rgba(8, 11, 13, 0.6); padding: 3px 12px; border: 1px solid var(--line);
}
.alive-strip i { font-style: normal; font-size: 7px; letter-spacing: 0.16em; color: var(--muted); }
.alive-strip span:first-child { color: var(--orange); } .alive-strip span:last-child { color: var(--cyan); }

.objective-strip {
  position: absolute; top: 104px; left: 50%; transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 240px;
  font-family: var(--font-display); font-size: 10px; letter-spacing: 0.1em; color: rgba(232, 237, 241, 0.82);
  text-align: center; text-transform: uppercase;
}
.objective-progress { width: 180px; height: 3px; background: rgba(255, 255, 255, 0.12); }
.objective-progress i { display: block; height: 100%; width: 0; background: var(--mint); transition: width 0.15s linear, opacity 0.2s; }

.perf { position: absolute; top: 16px; right: 18px; font-family: var(--font-display); font-size: 10px; color: rgba(140, 151, 159, 0.8); letter-spacing: 0.08em; }

.killfeed { position: absolute; top: 44px; right: 18px; display: flex; flex-direction: column; gap: 4px; align-items: flex-end; max-width: 420px; }
.feed-row {
  display: flex; align-items: center; gap: 8px; padding: 5px 9px;
  background: rgba(8, 11, 13, 0.72); border: 1px solid var(--line); border-right: 2px solid transparent;
  font-family: var(--font-display); font-size: 10px; letter-spacing: 0.04em; white-space: nowrap;
  animation: feed-in 0.16s ease; transition: opacity 0.6s;
}
.feed-row.fade { opacity: 0; }
.feed-row b { font-weight: 600; }
.feed-row.team-a { border-right-color: var(--orange); }
.feed-row.team-b { border-right-color: var(--cyan); }
.feed-row.team-a b { color: var(--orange); } .feed-row.team-b b { color: var(--cyan); }
.feed-row.self b { color: var(--mint); }
.feed-row.victim-local i { color: var(--red); }
.feed-weapon { color: var(--muted); font-size: 8px; letter-spacing: 0.1em; }
.feed-row i { font-style: normal; color: rgba(232, 237, 241, 0.86); }
.feed-row.system { border-right-color: var(--mint); color: var(--muted); font-size: 9px; letter-spacing: 0.1em; text-transform: uppercase; }
@keyframes feed-in { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }

.crosshair { position: absolute; top: 50%; left: 50%; width: 0; height: 0; --ch-color: #7dffb2; --ch-size: 1; }
.crosshair .ch { position: absolute; background: var(--ch-color); box-shadow: 0 0 2px rgba(0, 0, 0, 0.9); }
.crosshair .ch.t, .crosshair .ch.b { width: 2px; height: calc(6px * var(--ch-size)); left: -1px; }
.crosshair .ch.l, .crosshair .ch.r { height: 2px; width: calc(6px * var(--ch-size)); top: -1px; }
.crosshair .ch.t { bottom: calc(4px * var(--ch-size)); }
.crosshair .ch.b { top: calc(4px * var(--ch-size)); }
.crosshair .ch.l { right: calc(4px * var(--ch-size)); }
.crosshair .ch.r { left: calc(4px * var(--ch-size)); }
.crosshair .dot { width: 2px; height: 2px; top: -1px; left: -1px; }

.hitmarker { position: absolute; top: 50%; left: 50%; width: 0; height: 0; opacity: 0; }
.hitmarker i { position: absolute; width: 9px; height: 2px; background: #fff; box-shadow: 0 0 3px rgba(0, 0, 0, 0.9); }
.hitmarker i:nth-child(1) { top: -11px; left: -12px; transform: rotate(45deg); }
.hitmarker i:nth-child(2) { top: -11px; left: 3px; transform: rotate(-45deg); }
.hitmarker i:nth-child(3) { top: 7px; left: -12px; transform: rotate(-45deg); }
.hitmarker i:nth-child(4) { top: 7px; left: 3px; transform: rotate(45deg); }
.hitmarker.show { opacity: 1; animation: hit-pop 0.16s ease; }
.hitmarker.headshot i { background: #ffcf5a; }
.hitmarker.killed i { background: #ff5a5a; }
@keyframes hit-pop { from { opacity: 1; transform: scale(1.5); } to { opacity: 1; transform: scale(1); } }

.scope-mask {
  position: absolute; inset: 0; opacity: 0; transition: opacity 0.12s ease; pointer-events: none;
  background: radial-gradient(circle at 50% 50%, transparent 0, transparent 34vh, rgba(0, 0, 0, 0.94) 34.4vh);
}
.scope-mask.visible { opacity: 1; }
.scope-h, .scope-v { position: absolute; background: rgba(0, 0, 0, 0.85); }
.scope-h { top: 50%; left: calc(50% - 34vh); width: 68vh; height: 1px; }
.scope-v { left: 50%; top: calc(50% - 34vh); height: 68vh; width: 1px; }

.damage-vignette { position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse at center, transparent 42%, rgba(180, 10, 10, 0.5) 100%); }
.damage-vignette.show { animation: dmg-flash 0.42s ease-out; }
@keyframes dmg-flash { 0% { opacity: 0.95; } 100% { opacity: 0; } }

.hud-vitals { position: absolute; left: 22px; bottom: 22px; display: flex; flex-direction: column; gap: 8px; min-width: 208px; }
.vital { display: grid; grid-template-columns: 30px 1fr 54px; align-items: center; gap: 8px; }
.vital > span { font-family: var(--font-display); font-size: 8px; letter-spacing: 0.14em; color: var(--muted); }
.vital > b { font-family: var(--font-display); font-size: 20px; grid-column: 3; text-align: right; line-height: 1; }
.vital .bar { grid-column: 2; grid-row: 1; height: 4px; background: rgba(255, 255, 255, 0.1); }
.vital .bar i { display: block; height: 100%; width: 100%; background: var(--mint); transition: width 0.18s ease; }
.vital.armor .bar i { background: var(--cyan); }
.money-row { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.money { font-family: var(--font-display); font-size: 15px; color: var(--mint); letter-spacing: 0.04em; }
.bomb-tag, .kit-tag { font-family: var(--font-display); font-size: 8px; letter-spacing: 0.14em; padding: 3px 6px; border: 1px solid; }
.bomb-tag { color: var(--red); border-color: rgba(255, 90, 90, 0.5); background: rgba(255, 90, 90, 0.1); }
.kit-tag { color: var(--cyan); border-color: rgba(67, 199, 255, 0.4); background: rgba(67, 199, 255, 0.08); }

.hud-weapon { position: absolute; right: 24px; bottom: 22px; text-align: right; }
.weapon-name { font-family: var(--font-display); font-size: 12px; letter-spacing: 0.14em; color: rgba(232, 237, 241, 0.92); }
.ammo-line { display: flex; align-items: baseline; justify-content: flex-end; gap: 5px; margin-top: 2px; }
.ammo-line b { font-family: var(--font-display); font-size: 36px; line-height: 1; font-weight: 700; }
.ammo-line span { color: var(--muted); font-size: 16px; }
.ammo-line i { font-style: normal; color: var(--muted); font-family: var(--font-display); font-size: 16px; }
.weapon-slot { font-family: var(--font-display); font-size: 8px; letter-spacing: 0.2em; color: var(--muted); margin-top: 5px; }

.death {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
  background: radial-gradient(ellipse at center, rgba(20, 4, 4, 0.15), rgba(6, 2, 2, 0.68));
}
.death b { font-family: var(--font-display); font-size: 30px; letter-spacing: 0.34em; color: var(--red); text-shadow: 0 2px 24px rgba(255, 0, 0, 0.4); padding-left: 0.34em; }
.death span { font-family: var(--font-display); font-size: 10px; letter-spacing: 0.16em; color: rgba(255, 255, 255, 0.7); text-transform: uppercase; }

.banner { position: absolute; top: 27%; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; background: rgba(6, 9, 11, 0.6); border-top: 1px solid var(--line-strong); border-bottom: 1px solid var(--line-strong); padding: 14px 52px; animation: banner-in 0.3s ease; }
.banner b { font-family: var(--font-display); font-size: 22px; letter-spacing: 0.2em; text-transform: uppercase; }
.banner span { font-family: var(--font-display); font-size: 10px; letter-spacing: 0.16em; color: var(--muted); text-transform: uppercase; }
.banner.win b { color: var(--mint); } .banner.loss b { color: var(--red); } .banner.warn b { color: var(--orange); }
@keyframes banner-in { from { opacity: 0; transform: translate(-50%, -8px); } to { opacity: 1; transform: translate(-50%, 0); } }

.scoreboard { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(4, 6, 7, 0.5); }
.sb-card { min-width: 560px; max-width: 760px; background: rgba(10, 14, 17, 0.96); border: 1px solid var(--line-strong); padding: 20px 24px; }
.sb-head { display: flex; justify-content: space-between; align-items: center; font-family: var(--font-display); font-size: 12px; margin-bottom: 14px; }
.sb-head span:first-child { color: var(--orange); } .sb-head span:last-child { color: var(--cyan); }
.sb-head b { font-size: 9px; letter-spacing: 0.18em; color: var(--muted); }
.sb-team { font-size: 9px; letter-spacing: 0.1em; }
.row-a .sb-team { color: var(--orange); } .row-b .sb-team { color: var(--cyan); }
.board-table tr.dead td { opacity: 0.42; }
.board-table em { font-style: normal; font-size: 8px; color: var(--mint); letter-spacing: 0.12em; margin-left: 4px; }

.buy {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 640px; max-width: calc(100vw - 40px);
  background: rgba(9, 13, 16, 0.97); border: 1px solid var(--line-strong); padding: 20px; pointer-events: auto; z-index: 15;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
}
.buy-head { display: flex; align-items: center; gap: 14px; margin-bottom: 16px; }
.buy-head b { font-family: var(--font-display); font-size: 13px; letter-spacing: 0.2em; }
.buy-head span { font-family: var(--font-display); color: var(--mint); font-size: 14px; margin-right: auto; }
.buy-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.buy-item { display: flex; flex-direction: column; gap: 5px; align-items: flex-start; border: 1px solid var(--line); padding: 11px 12px; background: var(--panel-2); transition: border-color 0.12s, background 0.12s; text-align: left; }
.buy-item:hover:not(.disabled) { border-color: var(--mint); background: rgba(125, 255, 178, 0.06); }
.buy-item.disabled { opacity: 0.32; cursor: not-allowed; }
.bi-note { font-family: var(--font-display); font-size: 7px; letter-spacing: 0.16em; color: var(--muted); }
.buy-item b { font-family: var(--font-display); font-size: 11px; letter-spacing: 0.04em; }
.bi-price { font-family: var(--font-display); font-size: 10px; color: var(--mint); }

.pause { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(4, 6, 7, 0.68); pointer-events: auto; z-index: 18; }
.pause-card { display: flex; flex-direction: column; gap: 12px; align-items: center; padding: 34px 54px; background: rgba(10, 14, 17, 0.97); border: 1px solid var(--line-strong); text-align: center; }
.pause-card h2 { font-family: var(--font-display); font-size: 22px; letter-spacing: 0.3em; }
.pause-card p { color: var(--muted); font-size: 12px; margin-bottom: 6px; }

.match-end { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(4, 6, 7, 0.8); pointer-events: auto; z-index: 19; }
.end-card { text-align: center; padding: 40px 70px; background: rgba(9, 13, 16, 0.96); border: 1px solid var(--line-strong); animation: panel-in 0.3s ease; }
.end-kicker { font-family: var(--font-display); font-size: 9px; letter-spacing: 0.24em; color: var(--muted); }
.end-card h2 { font-family: var(--font-display); font-size: 44px; letter-spacing: 0.3em; margin: 12px 0 6px; padding-left: 0.3em; }
.match-end.won h2 { color: var(--mint); text-shadow: 0 0 40px rgba(125, 255, 178, 0.35); }
.match-end.lost h2 { color: var(--red); text-shadow: 0 0 40px rgba(255, 90, 90, 0.3); }
.end-card p { font-family: var(--font-display); font-size: 13px; letter-spacing: 0.18em; color: var(--muted); margin-bottom: 24px; }
.end-actions { display: flex; gap: 10px; justify-content: center; }

.in-menu #game { filter: brightness(0.72) saturate(0.85); }

@media (max-width: 960px) {
  .menu { grid-template-columns: 190px 1fr; }
  .menu-body { padding: 28px 26px; }
  .mode-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .settings-grid { grid-template-columns: 1fr; }
  .buy-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 640px) {
  .menu { grid-template-columns: 1fr; }
  .menu-rail { display: none; }
  .map-grid { grid-template-columns: 1fr; }
  .deploy-row { flex-direction: column; align-items: stretch; }
  .hud-top { transform: translateX(-50%) scale(0.86); }
}

.account-card { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 1px solid var(--line); background: var(--panel-2); margin-bottom: 18px; }
.account-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.account-head b { font-family: var(--font-display); font-size: 10px; letter-spacing: 0.22em; }
.account-head span { font-family: var(--font-display); font-size: 8px; letter-spacing: 0.16em; color: var(--muted); }
.account-head span.ok { color: var(--mint); }
.auth-actions { display: flex; flex-wrap: wrap; gap: 8px; }
`;
{
  const style = document.createElement('style');
  style.id = 'blacksite-styles';
  style.textContent = BLACKSITE_CSS;
  document.head.appendChild(style);
}

// ======================================================================
// shared/math.ts
// ======================================================================
interface Vec3 {
  x: number;
  y: number;
  z: number;
}



const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });


const vadd = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });


const vsub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });


const vmul = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });


const vlen = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);


const vdist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);


const vnorm = (a: Vec3): Vec3 => {
  const l = vlen(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};


const vdot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;


const vlerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});


const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);


const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;


const deg = (d: number): number => (d * Math.PI) / 180;



interface Aabb {
  min: Vec3;
  max: Vec3;
}



function aabbFromCenter(cx: number, cy: number, cz: number, w: number, h: number, d: number): Aabb {
  return {
    min: { x: cx - w / 2, y: cy - h / 2, z: cz - d / 2 },
    max: { x: cx + w / 2, y: cy + h / 2, z: cz + d / 2 },
  };
}



interface RayHit {
  t: number;
  normal: Vec3;
}



/** Slab-method ray/AABB intersection. Returns distance along ray or null. */
function rayAabb(origin: Vec3, dir: Vec3, box: Aabb, maxT = Infinity): RayHit | null {
  let tmin = 0;
  let tmax = maxT;
  let normalAxis = -1;
  let normalSign = 1;
  for (const axis of ['x', 'y', 'z'] as const) {
    const o = origin[axis];
    const d = dir[axis];
    const mn = box.min[axis];
    const mx = box.max[axis];
    if (Math.abs(d) < 1e-8) {
      if (o < mn || o > mx) return null;
      continue;
    }
    let t1 = (mn - o) / d;
    let t2 = (mx - o) / d;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      normalAxis = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      normalSign = sign;
    }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (normalAxis < 0) return null;
  const n: Vec3 = { x: 0, y: 0, z: 0 };
  const key = normalAxis === 0 ? 'x' : normalAxis === 1 ? 'y' : 'z';
  n[key] = normalSign;
  return { t: tmin, normal: n };
}



/** Ray vs vertical capsule (cylinder + caps approximated as segment distance). */
function rayCapsule(
  origin: Vec3,
  dir: Vec3,
  base: Vec3,
  height: number,
  radius: number,
  maxT = Infinity,
): number | null {
  // Expand with a few sphere/tube samples for reliable game-feel hit registration.
  const top = { x: base.x, y: base.y + height, z: base.z };
  const pa = { x: base.x, y: base.y + radius, z: base.z };
  const pb = { x: top.x, y: top.y - radius, z: top.z };
  const seg = vsub(pb, pa);
  const segLen2 = vdot(seg, seg) || 1;
  const oc = vsub(origin, pa);
  const b = vdot(oc, dir) - vdot(seg, dir) * (vdot(seg, oc) / segLen2);
  const c =
    vdot(oc, oc) - (vdot(seg, oc) * vdot(seg, oc)) / segLen2 - radius * radius;
  const a = 1 - (vdot(seg, dir) * vdot(seg, dir)) / segLen2;
  if (a < 1e-6) return null;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0 || t > maxT) return null;
  const point = vadd(origin, vmul(dir, t));
  const y = clamp(point.y, base.y, base.y + height);
  if (vdist(point, { x: base.x, y, z: base.z }) > radius + 0.05) return null;
  return t;
}

// ======================================================================
// shared/weapons.ts
// ======================================================================
type WeaponId =
  | 'rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'lmg'
  | 'pistol'
  | 'knife'
  | 'grenade'
  | 'smoke';



type WeaponSlot = 'primary' | 'secondary' | 'melee' | 'utility';



interface WeaponDef {
  id: WeaponId;
  name: string;
  short: string;
  slot: WeaponSlot;
  price: number;
  damage: number;
  headMult: number;
  armorPen: number;
  rpm: number;
  magSize: number;
  reloadTime: number;
  spread: number;
  moveSpread: number;
  recoil: number;
  range: number;
  pellets?: number;
  automatic: boolean;
  killReward: number;
  description: string;
}



const WEAPONS: Record<WeaponId, WeaponDef> = {
  rifle: {
    id: 'rifle',
    name: 'VK-7 Reaver',
    short: 'REAVER',
    slot: 'primary',
    price: 2700,
    damage: 33,
    headMult: 3.2,
    armorPen: 0.72,
    rpm: 600,
    magSize: 30,
    reloadTime: 2.4,
    spread: 0.0038,
    moveSpread: 0.045,
    recoil: 1.0,
    range: 220,
    automatic: true,
    killReward: 300,
    description: 'Standard-issue assault rifle. Reliable three-shot burst at range.',
  },
  smg: {
    id: 'smg',
    name: 'Hornet M9',
    short: 'HORNET',
    slot: 'primary',
    price: 1500,
    damage: 25,
    headMult: 2.6,
    armorPen: 0.6,
    rpm: 820,
    magSize: 25,
    reloadTime: 2.0,
    spread: 0.007,
    moveSpread: 0.035,
    recoil: 0.7,
    range: 120,
    automatic: true,
    killReward: 600,
    description: 'High-rate close-quarters SMG. Rewards aggressive movement.',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Breach-12',
    short: 'BREACH',
    slot: 'primary',
    price: 1100,
    damage: 9,
    headMult: 1.8,
    armorPen: 0.5,
    rpm: 75,
    magSize: 6,
    reloadTime: 3.2,
    spread: 0.055,
    moveSpread: 0.02,
    recoil: 2.4,
    range: 32,
    pellets: 8,
    automatic: false,
    killReward: 900,
    description: 'Pump shotgun. Devastating inside 8 meters, weak beyond.',
  },
  sniper: {
    id: 'sniper',
    name: 'Longshot SR',
    short: 'LONGSHOT',
    slot: 'primary',
    price: 4200,
    damage: 92,
    headMult: 2.2,
    armorPen: 0.95,
    rpm: 45,
    magSize: 5,
    reloadTime: 3.0,
    spread: 0.0008,
    moveSpread: 0.12,
    recoil: 3.2,
    range: 320,
    automatic: false,
    killReward: 100,
    description: 'Bolt-action marksman rifle. One clean shot, zero forgiveness.',
  },
  lmg: {
    id: 'lmg',
    name: 'Bulwark 60',
    short: 'BULWARK',
    slot: 'primary',
    price: 4800,
    damage: 30,
    headMult: 2.4,
    armorPen: 0.85,
    rpm: 680,
    magSize: 60,
    reloadTime: 4.5,
    spread: 0.011,
    moveSpread: 0.07,
    recoil: 1.4,
    range: 180,
    automatic: true,
    killReward: 300,
    description: 'Belt-fed heavy support weapon. Suppression over precision.',
  },
  pistol: {
    id: 'pistol',
    name: 'P9 Sidearm',
    short: 'P9',
    slot: 'secondary',
    price: 0,
    damage: 26,
    headMult: 3.0,
    armorPen: 0.55,
    rpm: 380,
    magSize: 12,
    reloadTime: 1.6,
    spread: 0.009,
    moveSpread: 0.04,
    recoil: 0.9,
    range: 90,
    automatic: false,
    killReward: 300,
    description: 'Service pistol issued to every operative. Always carried.',
  },
  knife: {
    id: 'knife',
    name: 'K-Bar Utility',
    short: 'KNIFE',
    slot: 'melee',
    price: 0,
    damage: 55,
    headMult: 1.5,
    armorPen: 1,
    rpm: 120,
    magSize: 1,
    reloadTime: 0,
    spread: 0,
    moveSpread: 0,
    recoil: 0,
    range: 2.2,
    automatic: false,
    killReward: 1500,
    description: 'Silent, lethal, and free. Ideal for flanking.',
  },
  grenade: {
    id: 'grenade',
    name: 'Frag Charge',
    short: 'FRAG',
    slot: 'utility',
    price: 300,
    damage: 98,
    headMult: 1,
    armorPen: 0.6,
    rpm: 60,
    magSize: 1,
    reloadTime: 0,
    spread: 0,
    moveSpread: 0,
    recoil: 0,
    range: 40,
    automatic: false,
    killReward: 300,
    description: 'Fused fragmentation charge. Cook briefly before release.',
  },
  smoke: {
    id: 'smoke',
    name: 'VEIL Smoke',
    short: 'SMOKE',
    slot: 'utility',
    price: 300,
    damage: 0,
    headMult: 1,
    armorPen: 0,
    rpm: 60,
    magSize: 1,
    reloadTime: 0,
    spread: 0,
    moveSpread: 0,
    recoil: 0,
    range: 30,
    automatic: false,
    killReward: 0,
    description: 'Deployable smoke screen. Blocks vision for 16 seconds.',
  },
};



const LOADOUT_POOL: WeaponId[] = ['rifle', 'smg', 'shotgun', 'sniper', 'lmg'];


const UTILITY_POOL: WeaponId[] = ['grenade', 'smoke'];



interface SkinDef {
  id: string;
  name: string;
  rarity: 'standard' | 'field-tested' | 'restricted' | 'classified' | 'covert';
  color: string;
  accent: string;
}



const SKINS: SkinDef[] = [
  { id: 'standard', name: 'Standard Issue', rarity: 'standard', color: '#3b4046', accent: '#6b7280' },
  { id: 'sand', name: 'Desert Ash', rarity: 'field-tested', color: '#8a7a5c', accent: '#d8c9a3' },
  { id: 'jungle', name: 'Jungle Dagger', rarity: 'restricted', color: '#3f4f3a', accent: '#9fb37a' },
  { id: 'cobalt', name: 'Cobalt Circuit', rarity: 'classified', color: '#25406b', accent: '#5aa9ff' },
  { id: 'crimson', name: 'Crimson Protocol', rarity: 'covert', color: '#5a1f26', accent: '#ff5a5a' },
];

// ======================================================================
// shared/protocol.ts
// ======================================================================


type Team = 'A' | 'B';


type Side = 'attackers' | 'defenders';


type GameMode = 'defusal' | 'tdm' | 'ffa' | 'practice' | 'custom';


type MatchPhase = 'waiting' | 'freeze' | 'live' | 'roundEnd' | 'matchEnd';



interface PlayerSnapshot {
  id: string;
  name: string;
  team: Team;
  side: Side | 'none';
  pos: Vec3;
  yaw: number;
  pitch: number;
  crouch: boolean;
  hp: number;
  armor: number;
  alive: boolean;
  weapon: WeaponId;
  money: number;
  hasBomb: boolean;
  hasKit: boolean;
  kills: number;
  deaths: number;
  score: number;
  loadout?: WeaponId[];
  mag?: number;
  reserve?: number;
  bot?: boolean;
}



interface BombSnapshot {
  state: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
  pos: Vec3 | null;
  site: 'A' | 'B' | null;
  timer: number;
  defuseProgress: number;
  plantProgress: number;
}



interface RoomInfo {
  code: string;
  mode: GameMode;
  map: string;
  hostId: string;
}



interface MatchSnapshot {
  phase: MatchPhase;
  timer: number;
  round: number;
  scoreA: number;
  scoreB: number;
  maxRounds: number;
  bomb?: BombSnapshot;
  room: RoomInfo;
}



type ClientMessage =
  | { t: 'hello'; name: string; mode: GameMode; map: string; code?: string; create?: boolean; team?: Team }
  | {
      t: 'input';
      pos: Vec3;
      yaw: number;
      pitch: number;
      crouch: boolean;
      speed: number;
      weapon: WeaponId;
      firing: boolean;
    }
  | { t: 'fire'; origin: Vec3; dir: Vec3; weapon: WeaponId }
  | { t: 'reload' }
  | { t: 'buy'; item: WeaponId | 'armor' | 'kit' }
  | { t: 'plant'; holding: boolean }
  | { t: 'defuse'; holding: boolean }
  | { t: 'pickup' }
  | { t: 'ready' }
  | { t: 'ping'; ts: number };



type ServerMessage =
  | { t: 'welcome'; playerId: string; snapshot: MatchSnapshot; players: PlayerSnapshot[] }
  | { t: 'state'; snapshot: MatchSnapshot; players: PlayerSnapshot[] }
  | { t: 'hit'; victim: string; damage: number; headshot: boolean; hp: number }
  | { t: 'killed'; killer: string; victim: string; weapon: WeaponId; headshot: boolean }
  | { t: 'roundEnd'; winner: Team | null; reason: string; scoreA: number; scoreB: number }
  | { t: 'matchEnd'; winner: Team | null; scoreA: number; scoreB: number }
  | { t: 'event'; kind: 'planted' | 'defused' | 'exploded' | 'dropped'; site?: 'A' | 'B'; pos?: Vec3 }
  | { t: 'error'; message: string }
  | { t: 'pong'; ts: number };



const TEAM_OF_SIDE = (side: Side): Team => (side === 'attackers' ? 'A' : 'B');


const otherTeam = (t: Team): Team => (t === 'A' ? 'B' : 'A');

// ======================================================================
// shared/match.ts
// ======================================================================


interface ModeConfig {
  mode: GameMode;
  label: string;
  freezeTime: number;
  roundTime: number;
  bombTime: number;
  defuseTime: number;
  defuseKitTime: number;
  roundsToWin: number;
  scoreLimit: number;
  matchTime: number;
  respawn: boolean;
  buyEnabled: boolean;
  bots: boolean;
}



const MODE_CONFIGS: Record<string, ModeConfig> = {
  defusal: {
    mode: 'defusal',
    label: 'Bomb Defusal',
    freezeTime: 12,
    roundTime: 100,
    bombTime: 40,
    defuseTime: 10,
    defuseKitTime: 5,
    roundsToWin: 7,
    scoreLimit: 0,
    matchTime: 0,
    respawn: false,
    buyEnabled: true,
    bots: true,
  },
  tdm: {
    mode: 'tdm',
    label: 'Team Deathmatch',
    freezeTime: 3,
    roundTime: 0,
    bombTime: 0,
    defuseTime: 0,
    defuseKitTime: 0,
    roundsToWin: 0,
    scoreLimit: 40,
    matchTime: 300,
    respawn: true,
    buyEnabled: true,
    bots: true,
  },
  ffa: {
    mode: 'ffa',
    label: 'Free For All',
    freezeTime: 3,
    roundTime: 0,
    bombTime: 0,
    defuseTime: 0,
    defuseKitTime: 0,
    roundsToWin: 0,
    scoreLimit: 30,
    matchTime: 300,
    respawn: true,
    buyEnabled: true,
    bots: true,
  },
  practice: {
    mode: 'practice',
    label: 'Practice Range',
    freezeTime: 0,
    roundTime: 0,
    bombTime: 0,
    defuseTime: 10,
    defuseKitTime: 5,
    roundsToWin: 0,
    scoreLimit: 0,
    matchTime: 0,
    respawn: true,
    buyEnabled: true,
    bots: true,
  },
};



const ECONOMY = {
  startMoney: 800,
  maxMoney: 9000,
  winReward: 3250,
  plantReward: 300,
  defuseReward: 300,
  lossStreakBase: 1400,
  lossStreakStep: 500,
  lossStreakMax: 3400,
  armorPrice: 650,
  kitPrice: 400,
  grenadePrice: 300,
  smokePrice: 300,
};



function lossReward(streak: number): number {
  return Math.min(ECONOMY.lossStreakMax, ECONOMY.lossStreakBase + streak * ECONOMY.lossStreakStep);
}



function killMoney(weapon: WeaponId): number {
  return WEAPONS[weapon]?.killReward ?? 300;
}



interface RoundOutcome {
  winner: Team | null;
  reason: string;
}



interface ClockEvent {
  type: 'freezeEnd' | 'roundEnd' | 'bombExploded' | 'matchEnd';
  payload?: unknown;
}



/**
 * Deterministic phase clock shared by the local match director and the
 * authoritative server. It owns nothing but time and scores.
 */
class MatchClock {
  config: ModeConfig;
  phase: MatchPhase = 'waiting';
  timer = 0;
  round = 1;
  scoreA = 0;
  scoreB = 0;
  matchTimer = 0;
  history: { round: number; winner: Team | null; reason: string }[] = [];
  private events: ClockEvent[] = [];

  constructor(config: ModeConfig) {
    this.config = config;
  }

  startMatch() {
    this.round = 1;
    this.scoreA = 0;
    this.scoreB = 0;
    this.history = [];
    this.matchTimer = this.config.matchTime;
    if (this.config.mode === 'defusal') this.startFreeze();
    else {
      this.phase = 'live';
      this.timer = 0;
    }
  }

  startFreeze() {
    this.phase = 'freeze';
    this.timer = this.config.freezeTime;
  }

  startLive() {
    this.phase = 'live';
    this.timer = this.config.mode === 'defusal' ? this.config.roundTime : 0;
  }

  endRound(winner: Team | null, reason: string) {
    if (this.phase === 'roundEnd' || this.phase === 'matchEnd') return;
    this.phase = 'roundEnd';
    this.timer = 5;
    if (winner === 'A') this.scoreA++;
    if (winner === 'B') this.scoreB++;
    this.history.push({ round: this.round, winner, reason });
    this.events.push({ type: 'roundEnd', payload: { winner, reason } });
  }

  endMatch(winner: Team | null) {
    this.phase = 'matchEnd';
    this.timer = 0;
    this.events.push({ type: 'matchEnd', payload: { winner } });
  }

  /** Advances timers. Returns events that happened this tick. */
  tick(dt: number, bomb?: { planted: boolean; exploded: boolean; defused: boolean }): ClockEvent[] {
    this.events.length = 0;
    if (this.phase === 'freeze') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.startLive();
        this.events.push({ type: 'freezeEnd' });
      }
      return this.drain();
    }
    if (this.phase !== 'live') return this.drain();

    if (this.config.mode === 'defusal') {
      if (bomb?.defused) {
        this.endRound('B', 'Bomb defused');
      } else if (bomb?.exploded) {
        this.endRound('A', 'Target destroyed');
      } else if (!bomb?.planted) {
        this.timer -= dt;
        if (this.timer <= 0) this.endRound('B', 'Time expired');
      }
    } else if (this.config.matchTime > 0) {
      this.matchTimer -= dt;
      if (this.matchTimer <= 0) {
        this.matchTimer = 0;
        this.endMatch(null);
      }
    }
    return this.drain();
  }

  nextRound(halftimeSwap: () => void) {
    this.round++;
    if (this.config.mode === 'defusal') {
      if (this.scoreA >= this.config.roundsToWin || this.scoreB >= this.config.roundsToWin) {
        this.endMatch(this.scoreA > this.scoreB ? 'A' : 'B');
        return;
      }
      if (this.round === this.config.roundsToWin) halftimeSwap();
      this.startFreeze();
    }
  }

  private drain(): ClockEvent[] {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }
}

// ======================================================================
// src/core/settings.ts
// ======================================================================
type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';



interface GameSettings {
  playerName: string;
  quality: QualityPreset;
  fov: number;
  sensitivity: number;
  adsSensitivity: number;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  crosshairColor: string;
  crosshairSize: number;
  showFps: boolean;
  skin: string;
  serverUrl: string;
  invertY: boolean;
}



const STORAGE_KEY = 'blacksite.settings.v1';



const DEFAULT_SETTINGS: GameSettings = {
  playerName: '',
  quality: 'high',
  fov: 90,
  sensitivity: 0.0022,
  adsSensitivity: 0.0012,
  masterVolume: 0.8,
  sfxVolume: 0.9,
  musicVolume: 0.45,
  crosshairColor: '#7dffb2',
  crosshairSize: 1,
  showFps: true,
  skin: 'standard',
  serverUrl:
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_GAME_SERVER_URL ??
    'ws://localhost:8080',
  invertY: false,
};



function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<GameSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}



function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage may be unavailable in private mode */
  }
}



interface QualityProfile {
  label: string;
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  bloomStrength: number;
  anisotropy: number;
  textureSize: number;
  fogScale: number;
  particleScale: number;
  decals: number;
}



const QUALITY_PROFILES: Record<QualityPreset, QualityProfile> = {
  low: {
    label: 'Low',
    pixelRatio: 0.75,
    shadows: false,
    shadowMapSize: 512,
    bloom: false,
    bloomStrength: 0,
    anisotropy: 2,
    textureSize: 256,
    fogScale: 1.35,
    particleScale: 0.45,
    decals: 12,
  },
  medium: {
    label: 'Medium',
    pixelRatio: 1,
    shadows: true,
    shadowMapSize: 1024,
    bloom: true,
    bloomStrength: 0.25,
    anisotropy: 4,
    textureSize: 256,
    fogScale: 1.1,
    particleScale: 0.7,
    decals: 24,
  },
  high: {
    label: 'High',
    pixelRatio: 1,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.32,
    anisotropy: 8,
    textureSize: 512,
    fogScale: 1,
    particleScale: 1,
    decals: 40,
  },
  ultra: {
    label: 'Ultra',
    pixelRatio: 1.35,
    shadows: true,
    shadowMapSize: 4096,
    bloom: true,
    bloomStrength: 0.38,
    anisotropy: 16,
    textureSize: 512,
    fogScale: 0.9,
    particleScale: 1.25,
    decals: 56,
  },
};



/** Best-effort hardware hint. Users can always override in settings. */
function recommendQuality(): QualityPreset {
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  const dpr = window.devicePixelRatio || 1;
  if (cores >= 10 && mem >= 8) return 'high';
  if (cores >= 6) return 'medium';
  if (dpr > 1.5 || cores >= 4) return 'medium';
  return 'low';
}



function loadInitialSettings(): GameSettings {
  const s = loadSettings();
  try {
    if (!localStorage.getItem(STORAGE_KEY)) s.quality = recommendQuality();
  } catch {
    /* storage can be blocked (private mode); fall back to a hardware hint */
    s.quality = recommendQuality();
  }
  return s;
}

// ======================================================================
// src/core/events.ts
// ======================================================================
type Handler<T> = (payload: T) => void;



class Emitter<Events extends Record<string, unknown>> {
  private handlers: { [K in keyof Events]?: Set<Handler<Events[K]>> } = {};

  on<K extends keyof Events>(event: K, fn: Handler<Events[K]>): () => void {
    let set = this.handlers[event];
    if (!set) {
      set = new Set();
      this.handlers[event] = set;
    }
    set.add(fn);
    return () => set!.delete(fn);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    this.handlers[event]?.forEach((fn) => fn(payload));
  }

  clear(): void {
    this.handlers = {};
  }
}

// ======================================================================
// src/core/stats.ts
// ======================================================================
interface LocalStats {
  matches: number;
  wins: number;
  kills: number;
  deaths: number;
  headshots: number;
  roundsWon: number;
  playSeconds: number;
  bestKills: number;
}



const KEY = 'blacksite.stats.v1';



const EMPTY: LocalStats = {
  matches: 0,
  wins: 0,
  kills: 0,
  deaths: 0,
  headshots: 0,
  roundsWon: 0,
  playSeconds: 0,
  bestKills: 0,
};



function loadStats(): LocalStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    return { ...EMPTY, ...(JSON.parse(raw) as Partial<LocalStats>) };
  } catch {
    return { ...EMPTY };
  }
}



function saveStats(s: LocalStats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore quota/private mode */
  }
}



function recordKill(headshot: boolean): void {
  const s = loadStats();
  s.kills++;
  if (headshot) s.headshots++;
  saveStats(s);
}



function recordDeath(): void {
  const s = loadStats();
  s.deaths++;
  saveStats(s);
}



function recordRoundWin(won: boolean): void {
  if (!won) return;
  const s = loadStats();
  s.roundsWon++;
  saveStats(s);
}



function recordMatchEnd(won: boolean, kills: number, seconds: number): void {
  const s = loadStats();
  s.matches++;
  if (won) s.wins++;
  s.bestKills = Math.max(s.bestKills, kills);
  s.playSeconds += Math.max(0, Math.round(seconds));
  saveStats(s);
}



function resetStats(): void {
  saveStats({ ...EMPTY });
}

// ======================================================================
// src/core/input.ts
// ======================================================================
interface InputFrame {
  forward: number;
  strafe: number;
  wishJump: boolean;
  crouch: boolean;
  walk: boolean;
  firing: boolean;
  ads: boolean;
  reload: boolean;
  inspect: boolean;
  use: boolean;
  scoreboard: boolean;
  buy: boolean;
  pause: boolean;
  slot: number | null;
  wheel: number;
  mouseDX: number;
  mouseDY: number;
  locked: boolean;
}



class InputManager {
  private keys = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private mouseDown = false;
  private mouseRight = false;
  private pressed = new Set<string>();
  private wheelDelta = 0;
  private lastWheel = 0;
  locked = false;
  private canvas: HTMLCanvasElement;
  private enabled = true;
  private listeners: (() => void)[] = [];

  onLockChange?: (locked: boolean) => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const on = <K extends keyof DocumentEventMap>(el: Document | Window | HTMLElement, ev: K, fn: (e: DocumentEventMap[K]) => void) => {
      el.addEventListener(ev as string, fn as EventListener);
      this.listeners.push(() => el.removeEventListener(ev as string, fn as EventListener));
    };

    on(window, 'keydown', (e) => {
      if (!this.enabled) return;
      if (['Tab', 'Space', 'KeyB', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    on(window, 'keyup', (e) => {
      this.keys.delete(e.code);
    });
    on(window, 'blur', () => {
      this.keys.clear();
      this.mouseDown = false;
      this.mouseRight = false;
    });
    on(document, 'mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    on(canvas, 'mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.mouseRight = true;
    });
    on(window, 'mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.mouseRight = false;
    });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(window, 'wheel', (e) => {
      if (!this.locked) return;
      const now = performance.now();
      if (now - this.lastWheel < 40) return;
      this.lastWheel = now;
      this.wheelDelta += e.deltaY > 0 ? 1 : -1;
    });
    on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.mouseDown = false;
      this.mouseRight = false;
      this.onLockChange?.(this.locked);
    });
  }

  lock(): void {
    if (!this.locked) {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  unlock(): void {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    if (!v) {
      this.keys.clear();
      this.mouseDown = false;
      this.mouseRight = false;
      this.pressed.clear();
    }
  }

  sample(): InputFrame {
    const k = this.keys;
    const firing = this.mouseDown;
    const ads = this.mouseRight;
    const frame: InputFrame = {
      forward: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0),
      strafe: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      wishJump: this.pressed.has('Space'),
      crouch: k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyC'),
      walk: k.has('ShiftLeft') || k.has('ShiftRight'),
      firing,
      ads,
      reload: this.pressed.has('KeyR'),
      inspect: this.pressed.has('KeyF'),
      use: k.has('KeyE'),
      scoreboard: k.has('Tab'),
      buy: this.pressed.has('KeyB'),
      pause: this.pressed.has('Escape'),
      slot: k.has('Digit1') || this.pressed.has('Digit1') ? 1 : k.has('Digit2') || this.pressed.has('Digit2') ? 2 : k.has('Digit3') || this.pressed.has('Digit3') ? 3 : k.has('Digit4') || this.pressed.has('Digit4') ? 4 : k.has('Digit5') || this.pressed.has('Digit5') ? 5 : null,
      wheel: this.wheelDelta,
      mouseDX: this.mouseDX,
      mouseDY: this.mouseDY,
      locked: this.locked,
    };
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheelDelta = 0;
    this.pressed.clear();
    return frame;
  }

  dispose(): void {
    this.listeners.forEach((fn) => fn());
    this.listeners = [];
  }
}

// ======================================================================
// src/maps/types.ts
// ======================================================================
type Surface =
  | 'concrete'
  | 'metal'
  | 'brick'
  | 'sand'
  | 'wood'
  | 'glass'
  | 'crate'
  | 'container'
  | 'roof'
  | 'tarmac'
  | 'stone';



interface MapBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  mat: Surface;
  solid?: boolean;
  /** skip shadow casting for tiny props */
  light?: boolean;
}



interface NavNode {
  x: number;
  z: number;
  site?: 'A' | 'B';
  crouch?: boolean;
}



interface BombSite {
  id: 'A' | 'B';
  x: number;
  z: number;
  radius: number;
}



interface MapDef {
  id: string;
  name: string;
  blurb: string;
  size: number;
  fog: { color: number; density: number };
  sky: { top: number; bottom: number; sun: number; sunIntensity: number };
  ambient: { hemiSky: number; hemiGround: number; hemiIntensity: number };
  boxes: MapBox[];
  spawns: { attackers: { x: number; z: number }[]; defenders: { x: number; z: number }[] };
  sites: BombSite[];
  nav: NavNode[];
}



function box(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  mat: Surface = 'concrete',
  y = 0,
  extra: Partial<MapBox> = {},
): MapBox {
  return { x, y: y + h / 2, z, w, h, d, mat, solid: true, ...extra };
}



/** Wall running along Z at fixed X. */
function wallX(
  x: number,
  z1: number,
  z2: number,
  h = 4,
  mat: Surface = 'concrete',
  thickness = 0.7,
): MapBox {
  const z = (z1 + z2) / 2;
  return box(x, z, thickness, Math.abs(z2 - z1), h, mat);
}



/** Wall running along X at fixed Z. */
function wallZ(
  z: number,
  x1: number,
  x2: number,
  h = 4,
  mat: Surface = 'concrete',
  thickness = 0.7,
): MapBox {
  const x = (x1 + x2) / 2;
  return box(x, z, Math.abs(x2 - x1), thickness, h, mat);
}



function stairs(x: number, z: number, width: number, dir: 'north' | 'south', steps = 4, rise = 0.3): MapBox[] {
  const out: MapBox[] = [];
  for (let i = 0; i < steps; i++) {
    const depth = 0.5;
    const offset = (i + 0.5) * depth;
    const zz = dir === 'south' ? z + offset : z - offset;
    out.push(box(x, zz, width, depth, rise * (i + 1), 'concrete', 0, { light: true }));
  }
  return out;
}

// ======================================================================
// src/maps/industrial.ts
// ======================================================================


/**
 * "Foundry Nine" — original three-lane bomb-defusal layout.
 * Attackers push from the container depot in the south, defenders hold the
 * warehouse (A) and shipping yard (B) in the north.
 */
const industrial: MapDef = {
  id: 'industrial',
  name: 'Foundry Nine',
  blurb: 'Decommissioned steel foundry. Tight lanes, stacked containers, long sightlines.',
  size: 92,
  fog: { color: 0x9aa3ad, density: 0.0045 },
  sky: { top: 0x33465e, bottom: 0xb9c4cf, sun: 0xffe6c4, sunIntensity: 2.6 },
  ambient: { hemiSky: 0xa8c4dd, hemiGround: 0x4a423a, hemiIntensity: 0.55 },
  boxes: [
    // --- perimeter ---
    wallZ(-45.5, -46, 46, 10),
    wallZ(45.5, -46, 46, 10),
    wallX(-45.5, -46, 46, 10),
    wallX(45.5, -46, 46, 10),

    // --- warehouse over A ---
    wallX(-40, -36, -20, 7),
    wallZ(-36, -40, -16, 7),
    wallX(-16, -36, -32, 7),
    wallX(-16, -28, -20, 7),
    wallZ(-20, -40, -32, 7),
    wallZ(-20, -26, -16, 7),
    box(-35, -30, 3, 3, 2, 'crate'),
    box(-22, -32, 2.5, 2.5, 1.8, 'crate'),
    box(-33, -23, 2, 2, 1.2, 'crate'),
    box(-20, -24, 4, 2, 1.2, 'concrete'),

    // --- A site ---
    wallZ(-4, -33, -18, 1.2, 'concrete'),
    box(-30, -10, 2.5, 2, 1.6, 'crate'),
    box(-18, -12, 2, 2, 1.2, 'crate'),
    box(-26, -16, 1.6, 1.6, 2.4, 'crate'),
    box(-30, -1.5, 6, 3, 1.2, 'concrete'),
    ...stairs(-30, 0.2, 3, 'south'),
    box(-36, -13, 0.9, 0.9, 1.1, 'metal'),

    // --- A long lane (west) ---
    wallX(-34, -16, 4, 5),
    wallX(-34, 8, 30, 5),
    box(-38, 24, 2, 2, 2, 'crate'),
    box(-39, 10, 2, 2, 1.2, 'crate'),
    box(-37, -6, 1.6, 1.6, 1.4, 'metal'),
    wallZ(2, -33, -30, 3.5),
    wallZ(30, -34, -26, 3),

    // --- mid ---
    wallX(-7, -10, 6, 4.5),
    wallX(7, -10, 6, 4.5),
    wallZ(6, -7, -2, 4.5),
    wallZ(6, 2, 7, 4.5),
    wallZ(-10, -7, -2, 4.5),
    wallZ(-10, 2, 7, 4.5),
    box(-3, -2, 1, 1, 4.5, 'metal'),
    box(3, -2, 1, 1, 4.5, 'metal'),
    box(0, -2, 14, 16, 0.4, 'roof', 4.5),
    box(-9, 18, 2, 2, 1.4, 'crate'),
    box(9, 18, 2.4, 2.4, 2, 'crate'),
    box(0, 24, 3, 1.5, 1.2, 'concrete'),
    wallZ(-16, -22, -10, 3.5),
    wallZ(-16, 10, 22, 3.5),
    box(-14, -28, 2, 2, 1.2, 'crate'),
    box(14, -28, 2, 2, 1.2, 'crate'),

    // --- B site / container yard ---
    box(20, -6, 6, 2.6, 2.6, 'container'),
    box(20, -6, 6, 2.6, 2.6, 'container', 2.6),
    box(27, -16, 2.6, 6, 2.6, 'container'),
    box(15, -16, 2.6, 5, 2.6, 'container'),
    box(24, -20, 6, 2.6, 2.6, 'container'),
    box(17, -10, 2.6, 2.6, 2.6, 'container'),
    box(18, -14, 2, 2, 1.4, 'crate'),
    box(26, -8, 2.5, 2.5, 1.6, 'crate'),
    wallZ(-26, 12, 24, 4),
    wallZ(-26, 30, 36, 4),
    wallX(34, -16, 4, 5),
    wallX(34, 8, 30, 5),

    // --- office (east) ---
    wallX(36, -36, -32, 5),
    wallX(36, -28, -24, 5),
    wallZ(-36, 36, 44, 5),
    wallX(44, -36, -24, 5),
    wallZ(-24, 36, 44, 5),
    box(40, -33, 2.4, 1.2, 1, 'wood'),
    box(42, -27, 1.2, 1.2, 1.4, 'crate'),

    // --- attacker plaza ---
    box(-12, 30, 4, 1.2, 1.2, 'concrete'),
    box(12, 30, 4, 1.2, 1.2, 'concrete'),
    box(-3, 26, 2.4, 2.4, 2, 'crate'),
    box(4, 22, 2, 2, 1.4, 'crate'),
    box(-18, 36, 1.6, 1.6, 1.2, 'metal'),
    box(18, 36, 1.6, 1.6, 1.2, 'metal'),

    // --- defender spawn cover ---
    box(-6, -34, 3, 1, 1.1, 'concrete'),
    box(6, -34, 3, 1, 1.1, 'concrete'),
    box(-20, -32, 2, 2, 1.2, 'crate'),
    box(20, -33, 2, 2, 1.2, 'crate'),
  ],
  spawns: {
    attackers: [
      { x: 0, z: 41 },
      { x: -3, z: 41 },
      { x: 3, z: 41 },
      { x: -6, z: 41 },
      { x: 6, z: 41 },
    ],
    defenders: [
      { x: 0, z: -41 },
      { x: -3, z: -41 },
      { x: 3, z: -41 },
      { x: -6, z: -41 },
      { x: 6, z: -41 },
    ],
  },
  sites: [
    { id: 'A', x: -24, z: -11, radius: 5 },
    { id: 'B', x: 24, z: -12, radius: 5 },
  ],
  nav: [
    { x: 0, z: 38 },
    { x: 0, z: 30 },
    { x: -8, z: 34 },
    { x: 8, z: 34 },
    { x: -20, z: 32 },
    { x: 20, z: 32 },
    { x: -38, z: 32 },
    { x: 30, z: 30 },
    { x: -38, z: 26 },
    { x: -38, z: 16 },
    { x: -38, z: 8 },
    { x: -38, z: -2 },
    { x: -38, z: -10 },
    { x: -36, z: -16 },
    { x: -30, z: -8, site: 'A' },
    { x: -26, z: -14, site: 'A' },
    { x: -20, z: -10, site: 'A' },
    { x: -24, z: -4, site: 'A' },
    { x: -32, z: -18 },
    { x: -28, z: -26 },
    { x: -20, z: -26 },
    { x: -34, z: -28 },
    { x: -34, z: 10 },
    { x: -26, z: 4 },
    { x: -24, z: -2 },
    { x: 0, z: 22 },
    { x: 0, z: 14 },
    { x: 0, z: 8 },
    { x: 0, z: 0 },
    { x: -3, z: -4 },
    { x: -3, z: -14 },
    { x: -8, z: -18 },
    { x: 8, z: -18 },
    { x: 0, z: -24 },
    { x: -12, z: -24 },
    { x: 12, z: -24 },
    { x: -16, z: -20 },
    { x: 16, z: -20 },
    { x: 19, z: -2 },
    { x: 29, z: -6 },
    { x: 26, z: -12, site: 'B' },
    { x: 20, z: -14, site: 'B' },
    { x: 18, z: -20 },
    { x: 23, z: -23 },
    { x: 32, z: -20 },
    { x: 32, z: -28 },
    { x: 27, z: -29 },
    { x: 36, z: -30 },
    { x: 40, z: -30 },
    { x: 40, z: -26 },
    { x: 31, z: 24 },
    { x: 31, z: 14 },
    { x: 31, z: 6 },
    { x: 31, z: -2 },
    { x: 31, z: -8 },
    { x: 0, z: -36 },
    { x: -8, z: -36 },
    { x: 8, z: -36 },
    { x: 0, z: -32 },
    { x: -16, z: -28 },
    { x: 16, z: -28 },
    { x: -24, z: -24 },
    { x: 24, z: -24 },
  ],
};

// ======================================================================
// src/maps/desert.ts
// ======================================================================


/**
 * "Dune Citadel" — original desert fortress layout.
 * Wide-open sunlit courtyard with hard cover; A courtyard to the west,
 * B rampart to the east, keep at the north.
 */
const desert: MapDef = {
  id: 'desert',
  name: 'Dune Citadel',
  blurb: 'Sun-bleached sandstone fortress. Long angles, loud rotations, punishing exposure.',
  size: 88,
  fog: { color: 0xd7c3a1, density: 0.0032 },
  sky: { top: 0x3c78b4, bottom: 0xf0dcc0, sun: 0xfff0cf, sunIntensity: 3.1 },
  ambient: { hemiSky: 0xd6e5f2, hemiGround: 0x8a6f4a, hemiIntensity: 0.7 },
  boxes: [
    // perimeter
    wallZ(-43.5, -44, 44, 7, 'sand'),
    wallZ(43.5, -44, -6, 7, 'sand'),
    wallZ(43.5, 6, 44, 7, 'sand'),
    wallX(-43.5, -44, 44, 7, 'sand'),
    wallX(43.5, -44, 44, 7, 'sand'),
    box(-8, 42.5, 4, 3, 8, 'stone'),
    box(8, 42.5, 4, 3, 8, 'stone'),

    // keep (north)
    wallZ(-34, -16, 16, 6, 'sand'),
    wallX(-16, -34, -28, 6, 'sand'),
    wallX(-16, -24, -20, 6, 'sand'),
    wallX(16, -34, -28, 6, 'sand'),
    wallX(16, -24, -20, 6, 'sand'),
    wallZ(-20, -16, -3, 5, 'sand'),
    wallZ(-20, 3, 16, 5, 'sand'),
    box(0, -27, 28, 12, 0.4, 'roof', 5.2),
    box(-10, -29, 2, 2, 1.2, 'crate'),
    box(10, -29, 2, 2, 1.2, 'crate'),
    box(-9, -23, 1, 3.2, 1, 'wood'),
    box(9, -23, 1, 3.2, 1, 'wood'),

    // courtyard center
    box(0, 2, 4.5, 4.5, 1.1, 'stone'),
    box(-8, -2, 1.2, 1.2, 4, 'stone'),
    box(8, -2, 1.2, 1.2, 4, 'stone'),
    box(-8, 10, 1.2, 1.2, 4, 'stone'),
    box(8, 10, 1.2, 1.2, 4, 'stone'),
    box(-12, 6, 4, 1.5, 2.4, 'wood'),
    box(12, 6, 4, 1.5, 2.4, 'wood'),
    box(-6, 18, 2.4, 1.2, 1.2, 'sand'),
    box(6, 18, 2.4, 1.2, 1.2, 'sand'),

    // west divider / A courtyard
    wallX(-20, -18, -3, 4.5, 'sand'),
    wallX(-20, 3, 16, 4.5, 'sand'),
    wallZ(-18, -20, -12, 3, 'sand'),
    box(-31, -9, 2, 2, 1.4, 'sand'),
    box(-21, -12, 2.2, 2.2, 1.8, 'crate'),
    box(-26, -16, 4, 1.2, 1.2, 'stone'),
    box(-33, -18, 1.6, 1.6, 2.2, 'stone'),
    box(-26, 8, 3, 3, 3, 'stone'),
    box(-36, 22, 2, 2, 1.2, 'crate'),

    // east divider / B courtyard
    wallX(20, -18, -3, 4.5, 'sand'),
    wallX(20, 3, 16, 4.5, 'sand'),
    wallZ(-18, 12, 20, 3, 'sand'),
    box(26, -4, 6, 3, 1.2, 'stone'),
    ...stairs(26, -2.2, 3, 'south'),
    box(30, -12, 2, 2, 1.8, 'crate'),
    box(22, -14, 2.4, 1.2, 1.1, 'sand'),
    box(34, 6, 3, 3, 2.6, 'stone'),
    box(26, 8, 2, 2, 2, 'crate'),

    // outer lanes
    box(-38, 30, 2, 2, 1.4, 'crate'),
    box(38, 30, 2, 2, 1.4, 'crate'),
    box(-38, 4, 1.6, 1.6, 2.0, 'stone'),
    box(38, 4, 1.6, 1.6, 2.0, 'stone'),
    box(-34, 32, 3, 1.2, 1.1, 'sand'),
    box(34, 32, 3, 1.2, 1.1, 'sand'),

    // defender spawn cover
    box(-7, -38, 3, 1, 1.1, 'stone'),
    box(7, -38, 3, 1, 1.1, 'stone'),
    box(-24, -30, 2, 2, 1.2, 'crate'),
    box(24, -30, 2, 2, 1.2, 'crate'),
  ],
  spawns: {
    attackers: [
      { x: 0, z: 39 },
      { x: -3, z: 39 },
      { x: 3, z: 39 },
      { x: -6, z: 39 },
      { x: 6, z: 39 },
    ],
    defenders: [
      { x: 0, z: -39 },
      { x: -3, z: -39 },
      { x: 3, z: -39 },
      { x: -6, z: -39 },
      { x: 6, z: -39 },
    ],
  },
  sites: [
    { id: 'A', x: -26, z: -10, radius: 5 },
    { id: 'B', x: 26, z: -10, radius: 5 },
  ],
  nav: [
    { x: 0, z: 34 },
    { x: -10, z: 32 },
    { x: 10, z: 32 },
    { x: -22, z: 30 },
    { x: 22, z: 30 },
    { x: -34, z: 26 },
    { x: 34, z: 26 },
    { x: 0, z: 24 },
    { x: -8, z: 18 },
    { x: 8, z: 18 },
    { x: -8, z: 12 },
    { x: 8, z: 12 },
    { x: 0, z: 12 },
    { x: -12, z: 2 },
    { x: 12, z: 2 },
    { x: 0, z: -6 },
    { x: -7, z: -12 },
    { x: 7, z: -12 },
    { x: -24, z: 0 },
    { x: 24, z: 0 },
    { x: -24, z: 10 },
    { x: 24, z: 10 },
    { x: -26, z: -6, site: 'A' },
    { x: -30, z: -12, site: 'A' },
    { x: -22, z: -14, site: 'A' },
    { x: -26, z: -16 },
    { x: 26, z: -6, site: 'B' },
    { x: 30, z: -12, site: 'B' },
    { x: 22, z: -14, site: 'B' },
    { x: 26, z: -16 },
    { x: -36, z: 14 },
    { x: 36, z: 14 },
    { x: -36, z: -8 },
    { x: 36, z: -8 },
    { x: -10, z: -27 },
    { x: 10, z: -27 },
    { x: 0, z: -24 },
    { x: -10, z: -18 },
    { x: 10, z: -18 },
    { x: 0, z: -37 },
    { x: -8, z: -37 },
    { x: 8, z: -37 },
    { x: -14, z: -38 },
    { x: 14, z: -38 },
  ],
};

// ======================================================================
// src/maps/index.ts
// ======================================================================


const MAPS: Record<string, MapDef> = {
  industrial,
  desert,
};



const MAP_LIST = Object.values(MAPS);



function getMap(id: string): MapDef {
  return MAPS[id] ?? industrial;
}

// ======================================================================
// src/rendering/materials.ts
// ======================================================================


type Ctx = CanvasRenderingContext2D;



function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}



function makeCanvas(size: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}



function fillNoise(ctx: Ctx, size: number, rand: () => number, alpha: number, light = 255, dark = 0) {
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rand();
    const add = v > 0.5 ? light * alpha * (v - 0.5) * 0.4 : -dark * alpha * (0.5 - v) * 0.4;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + add));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + add));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + add));
  }
  ctx.putImageData(img, 0, 0);
}



function blotches(ctx: Ctx, size: number, rand: () => number, count: number, color: string, rMin: number, rMax: number) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = rMin + rand() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}



function cracks(ctx: Ctx, size: number, rand: () => number, count: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    let x = rand() * size;
    let y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 4 + Math.floor(rand() * 7);
    for (let s = 0; s < segs; s++) {
      x += (rand() - 0.5) * 42;
      y += (rand() - 0.5) * 42;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}



function drawBase(surface: Surface, ctx: Ctx, size: number, rand: () => number): { rough: number; normal: number } {
  switch (surface) {
    case 'concrete': {
      ctx.fillStyle = '#8b8e91';
      ctx.fillRect(0, 0, size, size);
      blotches(ctx, size, rand, 26, 'rgba(60,62,64,0.16)', size * 0.04, size * 0.22);
      blotches(ctx, size, rand, 16, 'rgba(210,212,214,0.1)', size * 0.03, size * 0.14);
      fillNoise(ctx, size, rand, 0.55);
      cracks(ctx, size, rand, 5, 'rgba(40,42,44,0.35)');
      ctx.strokeStyle = 'rgba(55,58,60,0.25)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (i + 0.5) * (size / 2));
        ctx.lineTo(size, (i + 0.5) * (size / 2));
        ctx.stroke();
      }
      return { rough: 0.92, normal: 0.9 };
    }
    case 'brick': {
      ctx.fillStyle = '#9d9182';
      ctx.fillRect(0, 0, size, size);
      const rows = 8;
      const cols = 4;
      const bh = size / rows;
      const bw = size / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (bw / 2);
        for (let c = -1; c < cols; c++) {
          const shade = 0.75 + rand() * 0.25;
          const rr = Math.floor(122 * shade);
          const gg = Math.floor(82 * shade);
          const bb = Math.floor(64 * shade);
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
          if (rand() > 0.85) {
            ctx.fillStyle = 'rgba(30,26,22,0.18)';
            ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
          }
        }
      }
      fillNoise(ctx, size, rand, 0.4);
      return { rough: 0.95, normal: 2.1 };
    }
    case 'metal': {
      ctx.fillStyle = '#64696f';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      for (let i = 0; i < 220; i++) {
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      blotches(ctx, size, rand, 10, 'rgba(112,68,38,0.3)', size * 0.04, size * 0.18);
      ctx.fillStyle = 'rgba(30,32,34,0.35)';
      for (let x = 16; x < size; x += 48) {
        for (let y = 16; y < size; y += 48) {
          ctx.beginPath();
          ctx.arc(x, y, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      fillNoise(ctx, size, rand, 0.35);
      return { rough: 0.48, normal: 0.7 };
    }
    case 'sand':
    case 'stone': {
      const stone = surface === 'stone';
      ctx.fillStyle = stone ? '#b9a27c' : '#c9b28c';
      ctx.fillRect(0, 0, size, size);
      if (stone) {
        ctx.strokeStyle = 'rgba(96,80,56,0.45)';
        ctx.lineWidth = 2;
        const rows = 5;
        const bh = size / rows;
        for (let r = 0; r < rows; r++) {
          ctx.beginPath();
          ctx.moveTo(0, r * bh);
          ctx.lineTo(size, r * bh);
          ctx.stroke();
          const off = (r % 2) * (size / 6);
          for (let c = 0; c < 3; c++) {
            const x = c * (size / 3) + off;
            ctx.beginPath();
            ctx.moveTo(x, r * bh);
            ctx.lineTo(x, r * bh + bh);
            ctx.stroke();
          }
        }
      }
      blotches(ctx, size, rand, 20, 'rgba(120,96,62,0.15)', size * 0.05, size * 0.25);
      blotches(ctx, size, rand, 12, 'rgba(240,226,198,0.12)', size * 0.04, size * 0.16);
      fillNoise(ctx, size, rand, 0.5);
      cracks(ctx, size, rand, stone ? 6 : 3, 'rgba(90,72,48,0.3)');
      return { rough: 0.94, normal: stone ? 1.8 : 1.1 };
    }
    case 'wood': {
      ctx.fillStyle = '#7a5a3c';
      ctx.fillRect(0, 0, size, size);
      for (let p = 0; p < 6; p++) {
        const y = (p * size) / 6;
        const shade = 0.82 + rand() * 0.25;
        ctx.fillStyle = `rgba(${Math.floor(118 * shade)},${Math.floor(88 * shade)},${Math.floor(58 * shade)},1)`;
        ctx.fillRect(0, y + 1, size, size / 6 - 2);
        ctx.strokeStyle = 'rgba(40,26,14,0.5)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(60,40,22,0.25)';
      for (let i = 0; i < 40; i++) {
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(size * 0.3, y + 4, size * 0.6, y - 4, size, y + 2);
        ctx.stroke();
      }
      fillNoise(ctx, size, rand, 0.3);
      return { rough: 0.82, normal: 0.8 };
    }
    case 'crate': {
      ctx.fillStyle = '#8a6a44';
      ctx.fillRect(0, 0, size, size);
      for (let p = 0; p < 5; p++) {
        const y = (p * size) / 5;
        const shade = 0.8 + rand() * 0.3;
        ctx.fillStyle = `rgba(${Math.floor(132 * shade)},${Math.floor(100 * shade)},${Math.floor(64 * shade)},1)`;
        ctx.fillRect(2, y + 2, size - 4, size / 5 - 4);
      }
      ctx.fillStyle = 'rgba(52,44,34,0.9)';
      ctx.fillRect(0, 0, 10, size);
      ctx.fillRect(size - 10, 0, 10, size);
      ctx.fillRect(0, 0, size, 10);
      ctx.fillRect(0, size - 10, size, 10);
      ctx.strokeStyle = 'rgba(38,30,22,0.6)';
      ctx.lineWidth = 3;
      ctx.strokeRect(size * 0.2, size * 0.2, size * 0.6, size * 0.6);
      ctx.fillStyle = 'rgba(236,232,220,0.5)';
      ctx.font = `bold ${Math.floor(size * 0.09)}px monospace`;
      ctx.fillText('BS-07', size * 0.24, size * 0.56);
      fillNoise(ctx, size, rand, 0.35);
      return { rough: 0.8, normal: 1.3 };
    }
    case 'container': {
      ctx.fillStyle = '#5c6657';
      ctx.fillRect(0, 0, size, size);
      for (let x = 0; x < size; x += size / 16) {
        ctx.fillStyle = x % (size / 8) < size / 16 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, 0, size / 32, size);
      }
      ctx.fillStyle = 'rgba(30,34,28,0.5)';
      ctx.fillRect(0, 0, size, 8);
      ctx.fillRect(0, size - 8, size, 8);
      blotches(ctx, size, rand, 22, 'rgba(122,64,32,0.35)', size * 0.03, size * 0.14);
      fillNoise(ctx, size, rand, 0.45);
      return { rough: 0.58, normal: 1.3 };
    }
    case 'roof': {
      ctx.fillStyle = '#41464a';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(15,17,18,0.6)';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo((i * size) / 4, 0);
        ctx.lineTo((i * size) / 4, size);
        ctx.stroke();
      }
      fillNoise(ctx, size, rand, 0.5);
      blotches(ctx, size, rand, 10, 'rgba(120,120,120,0.08)', size * 0.06, size * 0.2);
      return { rough: 0.9, normal: 0.5 };
    }
    case 'tarmac':
    case 'glass':
    default: {
      ctx.fillStyle = surface === 'tarmac' ? '#3d4043' : '#7f8a90';
      ctx.fillRect(0, 0, size, size);
      fillNoise(ctx, size, rand, surface === 'tarmac' ? 0.85 : 0.3);
      blotches(ctx, size, rand, 14, 'rgba(20,22,24,0.12)', size * 0.05, size * 0.3);
      return { rough: 0.96, normal: surface === 'tarmac' ? 1.4 : 0.2 };
    }
  }
}



function deriveMaps(
  base: HTMLCanvasElement,
  size: number,
  roughBase: number,
  normalStrength: number,
): { normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const src = base.getContext('2d')!.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  for (let i = 0, p = 0; i < src.length; i += 4, p++) {
    height[p] = (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255;
  }
  const [nCanvas, nCtx] = makeCanvas(size);
  const [rCanvas, rCtx] = makeCanvas(size);
  const nImg = nCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = (at(x + 1, y) - at(x - 1, y)) * normalStrength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * normalStrength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nImg.data[i] = Math.floor(((nx / l) * 0.5 + 0.5) * 255);
      nImg.data[i + 1] = Math.floor(((ny / l) * 0.5 + 0.5) * 255);
      nImg.data[i + 2] = Math.floor(((nz / l) * 0.5 + 0.5) * 255);
      nImg.data[i + 3] = 255;
      const rough = Math.max(0.18, Math.min(1, roughBase + (at(x, y) - 0.5) * 0.18));
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = Math.floor(rough * 255);
      rImg.data[i + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normal = new THREE.CanvasTexture(nCanvas);
  normal.colorSpace = THREE.NoColorSpace;
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  const rough = new THREE.CanvasTexture(rCanvas);
  rough.colorSpace = THREE.NoColorSpace;
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  return { normal, rough };
}



const metalnessBySurface: Record<Surface, number> = {
  concrete: 0.02,
  brick: 0.0,
  metal: 0.72,
  sand: 0.0,
  stone: 0.0,
  wood: 0.0,
  crate: 0.04,
  container: 0.45,
  roof: 0.25,
  tarmac: 0.05,
  glass: 0.15,
};



interface MaterialSet {
  surfaces: Record<Surface, THREE.Material>;
  gunMetal: THREE.MeshStandardMaterial;
  gunPolymer: THREE.MeshStandardMaterial;
  accent: (color: string) => THREE.MeshStandardMaterial;
  dispose: () => void;
}



function buildMaterials(profile: QualityProfile): MaterialSet {
  const size = profile.textureSize;
  const surfaces = {} as Record<Surface, THREE.Material>;
  const disposables: { dispose: () => void }[] = [];
  const list: Surface[] = [
    'concrete',
    'brick',
    'metal',
    'sand',
    'stone',
    'wood',
    'crate',
    'container',
    'roof',
    'tarmac',
    'glass',
  ];
  let seed = 1337;
  for (const surface of list) {
    if (surface === 'glass') {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xa8c3cc,
        metalness: 0.1,
        roughness: 0.12,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        envMapIntensity: 1,
      });
      surfaces[surface] = mat;
      continue;
    }
    const rand = rng(seed++);
    const [canvas, ctx] = makeCanvas(size);
    const { rough, normal } = drawBase(surface, ctx, size, rand);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = profile.anisotropy;
    const derived = deriveMaps(canvas, size, rough, normal);
    derived.normal.anisotropy = profile.anisotropy;
    derived.rough.anisotropy = profile.anisotropy;
    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap: derived.normal,
      roughnessMap: derived.rough,
      roughness: 1,
      metalness: metalnessBySurface[surface],
      envMapIntensity: 0.7,
    });
    surfaces[surface] = mat;
    disposables.push(map, derived.normal, derived.rough, mat);
  }

  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x2a2d31, metalness: 0.85, roughness: 0.38 });
  const gunPolymer = new THREE.MeshStandardMaterial({ color: 0x35383c, metalness: 0.15, roughness: 0.7 });
  const accentCache = new Map<string, THREE.MeshStandardMaterial>();
  const accent = (color: string) => {
    let m = accentCache.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.45 });
      accentCache.set(color, m);
      disposables.push(m);
    }
    return m;
  };
  disposables.push(gunMetal, gunPolymer);

  return {
    surfaces,
    gunMetal,
    gunPolymer,
    accent,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}



function makeRadialTexture(inner: string, outer: string, size = 128): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}



function makeBulletHoleTexture(size = 64): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(8,8,8,0.95)');
  g.addColorStop(0.45, 'rgba(18,18,18,0.8)');
  g.addColorStop(0.75, 'rgba(40,38,34,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ======================================================================
// src/rendering/environment.ts
// ======================================================================


interface EnvironmentRefs {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fog: THREE.FogExp2;
  applyQuality: (profile: QualityProfile) => void;
  dispose: () => void;
}



function buildEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  map: MapDef,
  profile: QualityProfile,
): EnvironmentRefs {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.03);
  scene.environment = envRT.texture;
  pmrem.dispose();

  scene.background = new THREE.Color(map.sky.bottom);
  const fog = new THREE.FogExp2(map.fog.color, map.fog.density * profile.fogScale);
  scene.fog = fog;

  const hemi = new THREE.HemisphereLight(map.ambient.hemiSky, map.ambient.hemiGround, map.ambient.hemiIntensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(map.sky.sun, map.sky.sunIntensity);
  sun.position.set(-52, 78, 34);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = profile.shadows;
  sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
  sun.shadow.camera.left = -64;
  sun.shadow.camera.right = 64;
  sun.shadow.camera.top = 64;
  sun.shadow.camera.bottom = -64;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x9fb6cc, 0.25);
  fill.position.set(40, 30, -50);
  scene.add(fill);

  const skyGeo = new THREE.SphereGeometry(260, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(map.sky.top) },
      bottomColor: { value: new THREE.Color(map.sky.bottom) },
      sunColor: { value: new THREE.Color(map.sky.sun) },
      sunDir: { value: new THREE.Vector3(-0.45, 0.72, 0.35).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 1.6 + 0.18, 0.0, 1.0);
        vec3 col = mix(bottomColor, topColor, pow(h, 0.85));
        float sun = pow(max(dot(normalize(vDir), sunDir), 0.0), 180.0);
        float halo = pow(max(dot(normalize(vDir), sunDir), 0.0), 8.0) * 0.22;
        col += sunColor * (sun * 1.6 + halo);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  const applyQuality = (p: QualityProfile) => {
    sun.castShadow = p.shadows;
    sun.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    fog.density = map.fog.density * p.fogScale;
  };

  const dispose = () => {
    envRT.dispose();
    skyGeo.dispose();
    skyMat.dispose();
  };

  return { sun, hemi, fog, applyQuality, dispose };
}

// ======================================================================
// src/rendering/effects.ts
// ======================================================================


interface Particle {
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
}



interface SmokeVolume {
  center: THREE.Vector3;
  radius: number;
  born: number;
  group: THREE.Group;
}



class FxManager {
  readonly group = new THREE.Group();
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private profile: QualityProfile;
  private sparkTexture: THREE.CanvasTexture;
  private smokeTexture: THREE.CanvasTexture;
  private holeTexture: THREE.CanvasTexture;

  private maxParticles = 900;
  private particleCount = 0;
  private particles: Particle[] = [];
  private positions!: Float32Array;
  private colors!: Float32Array;
  private points!: THREE.Points;

  private decals: THREE.Mesh[] = [];
  private decalIdx = 0;

  private tracers: { mesh: THREE.Line; ttl: number; mat: THREE.LineBasicMaterial }[] = [];
  private smokes: SmokeVolume[] = [];
  private explosions: { mesh: THREE.Mesh; light: THREE.PointLight; ttl: number; max: number }[] = [];
  private muzzleFlashes: { sprite: THREE.Sprite; ttl: number }[] = [];

  shake = 0;
  private time = 0;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, profile: QualityProfile) {
    this.scene = scene;
    this.camera = camera;
    this.profile = profile;
    this.setProfile(profile);
    this.maxParticles = Math.floor(900 * profile.particleScale);
    this.sparkTexture = makeRadialTexture('rgba(255,240,200,1)', 'rgba(255,120,20,0)');
    this.smokeTexture = makeRadialTexture('rgba(210,214,218,0.9)', 'rgba(160,166,172,0)');
    this.holeTexture = makeBulletHoleTexture();

    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);
    for (let i = 0; i < this.maxParticles; i++) {
      this.positions[i * 3 + 1] = -999;
      this.particles.push({ life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, gravity: 9 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.045,
      map: this.sparkTexture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    for (let i = 0; i < 64; i++) {
      const dg = new THREE.PlaneGeometry(0.16, 0.16);
      const dm = new THREE.MeshBasicMaterial({
        map: this.holeTexture,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      });
      const d = new THREE.Mesh(dg, dm);
      d.visible = false;
      this.decals.push(d);
      this.group.add(d);
    }

    scene.add(this.group);
  }

  setProfile(p: QualityProfile) {
    this.profile = p;
  }

  private spawnParticles(
    at: Vec3,
    count: number,
    color: THREE.Color,
    speed: number,
    spread = 1,
    gravity = 9,
    upBias = 0.5,
  ) {
    if (!this.points) return;
    const n = Math.max(1, Math.floor(count * this.profile.particleScale));
    for (let i = 0; i < n; i++) {
      const idx = this.particleCount % this.maxParticles;
      this.particleCount++;
      const p = this.particles[idx];
      p.life = 0.35 + Math.random() * 0.5;
      p.maxLife = p.life;
      p.gravity = gravity;
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      p.vx = Math.cos(ang) * r * speed;
      p.vz = Math.sin(ang) * r * speed;
      p.vy = (Math.random() * 0.8 + upBias) * speed * 0.55;
      this.positions[idx * 3] = at.x;
      this.positions[idx * 3 + 1] = at.y;
      this.positions[idx * 3 + 2] = at.z;
      const c = color.clone().multiplyScalar(0.75 + Math.random() * 0.5);
      this.colors[idx * 3] = c.r;
      this.colors[idx * 3 + 1] = c.g;
      this.colors[idx * 3 + 2] = c.b;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  impact(point: Vec3, normal: Vec3, surface: Surface, headshot = false): void {
    const sparks = surface === 'metal' || surface === 'container' ? 18 : 8;
    const col = headshot
      ? new THREE.Color(0xd83a3a)
      : surface === 'metal' || surface === 'container'
        ? new THREE.Color(0xffc46b)
        : new THREE.Color(0xd8c9a8);
    this.spawnParticles(point, sparks, col, 3.2, 1, 10, headshot ? 0.9 : 0.4);
    const decal = this.decals[this.decalIdx % this.decals.length];
    this.decalIdx++;
    if (surface !== 'glass') {
      decal.visible = true;
      decal.position.set(point.x + normal.x * 0.012, point.y + normal.y * 0.012, point.z + normal.z * 0.012);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(normal.x, normal.y, normal.z));
      const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.random() * Math.PI * 2);
      decal.quaternion.copy(q).multiply(spin);
      const s = 0.7 + Math.random() * 0.6;
      decal.scale.setScalar(s);
    }
  }

  tracer(from: Vec3, to: Vec3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(from.x, from.y, from.z),
      new THREE.Vector3(to.x, to.y, to.z),
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xffe9b0,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.group.add(line);
    this.tracers.push({ mesh: line, ttl: 0.07, mat });
  }

  muzzle(at: Vec3): void {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sparkTexture,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0.9,
      }),
    );
    sprite.position.set(at.x, at.y, at.z);
    sprite.scale.setScalar(0.55);
    this.group.add(sprite);
    this.muzzleFlashes.push({ sprite, ttl: 0.055 });
  }

  explosion(at: Vec3): void {
    const geo = new THREE.SphereGeometry(1, 20, 14);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb35e,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(at.x, at.y + 0.4, at.z);
    const light = new THREE.PointLight(0xffa040, 60, 40, 2);
    light.position.set(at.x, at.y + 1.2, at.z);
    this.group.add(mesh, light);
    this.explosions.push({ mesh, light, ttl: 0.55, max: 0.55 });
    this.spawnParticles(at, 130, new THREE.Color(0xffa24a), 7, 1.4, 14, 0.8);
    this.spawnParticles(at, 60, new THREE.Color(0x555555), 4, 1.6, 4, 0.9);
    this.shake = Math.max(this.shake, 0.55);
  }

  smoke(at: Vec3): void {
    const group = new THREE.Group();
    const n = Math.floor(14 * Math.max(0.4, this.profile.particleScale));
    for (let i = 0; i < n; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.smokeTexture,
          transparent: true,
          depthWrite: false,
          opacity: 0,
        }),
      );
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.7;
      sprite.position.set(Math.cos(ang) * r, 0.6 + Math.random() * 1.6, Math.sin(ang) * r);
      const s = 1.6 + Math.random() * 1.6;
      sprite.scale.setScalar(s);
      group.add(sprite);
    }
    group.position.set(at.x, at.y, at.z);
    this.group.add(group);
    this.smokes.push({ center: new THREE.Vector3(at.x, at.y + 1.1, at.z), radius: 3.4, born: this.time, group });
    this.shake = Math.max(this.shake, 0.03);
  }

  /** True if the segment crosses an active smoke cloud. */
  smokeBlocks(a: Vec3, b: Vec3): boolean {
    for (const s of this.smokes) {
      const age = this.time - s.born;
      if (age < 0.7) continue;
      const ab = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
      const ac = s.center.clone().sub(new THREE.Vector3(a.x, a.y, a.z));
      const t = Math.max(0, Math.min(1, ac.dot(ab) / Math.max(1e-4, ab.lengthSq())));
      const closest = new THREE.Vector3(a.x, a.y, a.z).add(ab.multiplyScalar(t));
      if (closest.distanceTo(s.center) < s.radius * Math.min(1, age / 2)) return true;
    }
    return false;
  }

  update(dt: number): void {
    this.time += dt;
    this.shake *= Math.exp(-6.5 * dt);
    const posAttr = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.points.geometry.attributes.color as THREE.BufferAttribute;
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      dirty = true;
      if (p.life <= 0) {
        this.positions[i * 3 + 1] = -999;
        continue;
      }
      p.vy -= p.gravity * dt;
      this.positions[i * 3] += p.vx * dt;
      this.positions[i * 3 + 1] += p.vy * dt;
      this.positions[i * 3 + 2] += p.vz * dt;
      if (this.positions[i * 3 + 1] < 0.02) {
        this.positions[i * 3 + 1] = 0.02;
        p.vy *= -0.24;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const fade = p.life / p.maxLife;
      colAttr.setXYZ(i, this.colors[i * 3] * fade, this.colors[i * 3 + 1] * fade, this.colors[i * 3 + 2] * fade);
    }
    if (dirty) {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.ttl -= dt;
      t.mat.opacity = Math.max(0, t.ttl / 0.07) * 0.55;
      if (t.ttl <= 0) {
        this.group.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.mat.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      const f = this.muzzleFlashes[i];
      f.ttl -= dt;
      (f.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, f.ttl / 0.055);
      if (f.ttl <= 0) {
        this.group.remove(f.sprite);
        (f.sprite.material as THREE.SpriteMaterial).dispose();
        this.muzzleFlashes.splice(i, 1);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.ttl -= dt;
      const t = 1 - e.ttl / e.max;
      e.mesh.scale.setScalar(0.5 + t * 9);
      (e.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - t));
      e.light.intensity = Math.max(0, 60 * (1 - t));
      if (e.ttl <= 0) {
        this.group.remove(e.mesh, e.light);
        e.mesh.geometry.dispose();
        (e.mesh.material as THREE.MeshBasicMaterial).dispose();
        this.explosions.splice(i, 1);
      }
    }

    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      const age = this.time - s.born;
      const grow = Math.min(1, age / 2.2);
      s.group.children.forEach((c, j) => {
        const sprite = c as THREE.Sprite;
        const mat = sprite.material as THREE.SpriteMaterial;
        mat.opacity = Math.min(0.5, age * 0.8) * Math.max(0, Math.min(1, (16 - age) / 3));
        sprite.position.y += dt * (0.15 + (j % 3) * 0.05);
        sprite.scale.setScalar((1.4 + grow * 2.2) * (0.8 + (j % 5) * 0.12));
      });
      if (age > 16) {
        this.group.remove(s.group);
        s.group.children.forEach((c) => {
          (c as THREE.Sprite).material.dispose();
        });
        this.smokes.splice(i, 1);
      }
    }
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      if (o instanceof THREE.Sprite) {
        (o.material as THREE.SpriteMaterial).dispose();
      }
    });
    this.sparkTexture.dispose();
    this.smokeTexture.dispose();
    this.holeTexture.dispose();
  }
}

// ======================================================================
// src/physics/collision.ts
// ======================================================================


interface CollisionResult {
  pos: Vec3;
  vel: Vec3;
  grounded: boolean;
  hitWall: boolean;
}



const EPS = 0.0015;



class CharacterCollider {
  constructor(
    private boxes: Aabb[],
    public radius: number,
    public height: number,
    public stepHeight = 0.42,
  ) {}

  setHeight(h: number) {
    this.height = h;
  }

  private overlaps(x: number, y: number, z: number, height = this.height): Aabb | null {
    const minX = x - this.radius;
    const maxX = x + this.radius;
    const minY = y + 0.02;
    const maxY = y + height - 0.02;
    const minZ = z - this.radius;
    const maxZ = z + this.radius;
    for (const b of this.boxes) {
      if (maxX <= b.min.x + EPS || minX >= b.max.x - EPS) continue;
      if (maxZ <= b.min.z + EPS || minZ >= b.max.z - EPS) continue;
      if (maxY <= b.min.y + EPS || minY >= b.max.y - EPS) continue;
      return b;
    }
    return null;
  }

  canStand(x: number, y: number, z: number, height: number): boolean {
    return !this.overlaps(x, y, z, height);
  }

  /** Highest walkable support directly under the capsule footprint. */
  supportAt(x: number, y: number, z: number): number | null {
    let top: number | null = y <= 0.08 ? 0 : null;
    const minX = x - this.radius * 0.85;
    const maxX = x + this.radius * 0.85;
    const minZ = z - this.radius * 0.85;
    const maxZ = z + this.radius * 0.85;
    for (const b of this.boxes) {
      if (maxX <= b.min.x || minX >= b.max.x) continue;
      if (maxZ <= b.min.z || minZ >= b.max.z) continue;
      if (b.max.y <= y + 0.09 && b.max.y >= y - 0.35) {
        if (top === null || b.max.y > top) top = b.max.y;
      }
    }
    return top;
  }

  move(pos: Vec3, vel: Vec3, dt: number): CollisionResult {
    let { x, y, z } = pos;
    let { x: vx, y: vy, z: vz } = vel;
    let grounded = false;
    let hitWall = false;

    // --- horizontal X ---
    if (vx !== 0) {
      const nx = x + vx * dt;
      let blocked = this.overlaps(nx, y, z);
      if (blocked) {
        const top = blocked.max.y;
        if (top - y <= this.stepHeight && this.canStand(nx, top + EPS, z, this.height)) {
          y = top + EPS;
          x = nx;
        } else {
          blocked = null;
          hitWall = true;
          vx = 0;
        }
      } else x = nx;
    }

    // --- horizontal Z ---
    if (vz !== 0) {
      const nz = z + vz * dt;
      let blocked = this.overlaps(x, y, nz);
      if (blocked) {
        const top = blocked.max.y;
        if (top - y <= this.stepHeight && this.canStand(x, top + EPS, nz, this.height)) {
          y = top + EPS;
          z = nz;
        } else {
          blocked = null;
          hitWall = true;
          vz = 0;
        }
      } else z = nz;
    }

    // --- vertical ---
    if (vy !== 0 || y > 0) {
      const ny = y + vy * dt;
      if (vy <= 0) {
        const landed = this.overlaps(x, ny, z);
        if (landed) {
          let top = landed.max.y;
          for (const b of this.boxes) {
            if (
              x + this.radius > b.min.x &&
              x - this.radius < b.max.x &&
              z + this.radius > b.min.z &&
              z - this.radius < b.max.z &&
              b.max.y <= y + 0.06 &&
              b.max.y > top
            ) {
              top = b.max.y;
            }
          }
          y = top + EPS;
          vy = 0;
          grounded = true;
        } else if (ny <= 0) {
          y = 0;
          vy = 0;
          grounded = true;
        } else {
          y = ny;
        }
      } else {
        if (this.overlaps(x, ny, z)) {
          vy = 0;
        } else {
          y = ny;
        }
      }
    }

    if (!grounded && vy <= 0 && y > 0) {
      const support = this.supportAt(x, y, z);
      if (support !== null && Math.abs(y - support) < 0.08) {
        y = support + EPS;
        vy = 0;
        grounded = true;
      }
    }
    if (y < 0) {
      y = 0;
      vy = 0;
      grounded = true;
    }

    return { pos: v3(x, y, z), vel: v3(vx, vy, vz), grounded, hitWall };
  }
}

// ======================================================================
// src/world/world.ts
// ======================================================================


interface WorldHit {
  t: number;
  normal: Vec3;
  point: Vec3;
  surface: Surface;
}



interface NavGraph {
  nodes: { x: number; z: number; site?: 'A' | 'B' }[];
  edges: number[][];
}



function scaleBoxUvs(geo: THREE.BoxGeometry, w: number, h: number, d: number, density = 0.26) {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const scales: [number, number][] = [
    [d * density, h * density],
    [d * density, h * density],
    [w * density, d * density],
    [w * density, d * density],
    [w * density, h * density],
    [w * density, h * density],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = scales[f];
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
}



class World {
  readonly map: MapDef;
  readonly group = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  readonly boxes: Aabb[] = [];
  readonly boxSurfaces: Surface[] = [];
  readonly nav: NavGraph;
  readonly floor: THREE.Mesh;

  constructor(map: MapDef, materials: MaterialSet, profile: QualityProfile) {
    this.map = map;
    this.group.name = `map:${map.id}`;

    const floorGeo = new THREE.PlaneGeometry(320, 320, 1, 1);
    const floorMat = (materials.surfaces.tarmac as THREE.MeshStandardMaterial).clone();
    if (floorMat.map) {
      floorMat.map = floorMat.map.clone();
      floorMat.map.repeat.set(64, 64);
      floorMat.map.needsUpdate = true;
    }
    floorMat.roughness = 0.95;
    this.floor = new THREE.Mesh(floorGeo, floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.02;
    this.floor.receiveShadow = true;
    this.floor.matrixAutoUpdate = false;
    this.floor.updateMatrix();
    this.group.add(this.floor);

    for (const b of map.boxes) {
      this.addBox(b, materials);
    }

    const detail = Math.max(0.25, 0.35 / Math.max(0.6, profile.particleScale));
    this.nav = this.buildNav(detail);
  }

  private addBox(b: MapBox, materials: MaterialSet) {
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    scaleBoxUvs(geo, b.w, b.h, b.d);
    const mat = materials.surfaces[b.mat];
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.x, b.y, b.z);
    mesh.castShadow = b.light ? false : true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    this.meshes.push(mesh);
    if (b.solid !== false) {
      this.boxes.push({
        min: v3(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2),
        max: v3(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2),
      });
      this.boxSurfaces.push(b.mat);
    }
  }

  private buildNav(minClearance: number): NavGraph {
    const nodes = this.map.nav.map((n) => ({ ...n }));
    const edges: number[][] = nodes.map(() => []);
    // Only boxes tall enough to matter for walking block navigation.
    const blockers = this.boxes.filter((_, i) => this.boxSurfaces[i] !== 'tarmac');
    const clear = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      const o = v3(a.x, 1.25, a.z);
      const t = v3(b.x, 1.25, b.z);
      const dir = vsub(t, o);
      const len = Math.hypot(dir.x, dir.z);
      if (len < 1e-3) return true;
      const d = { x: dir.x / len, y: 0, z: dir.z / len };
      for (const box of blockers) {
        if (box.max.y < minClearance) continue;
        const hit = rayAabb(o, d, box, len - 0.6);
        if (hit) return false;
      }
      return true;
    };
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        if (dist > 15) continue;
        if (!clear(a, b)) continue;
        edges[i].push(j);
        edges[j].push(i);
      }
    }
    return { nodes, edges };
  }

  /** Raycast gameplay hits against static geometry + ground plane. */
  raycast(origin: Vec3, dir: Vec3, maxDist: number): WorldHit | null {
    let best: WorldHit | null = null;
    for (let i = 0; i < this.boxes.length; i++) {
      const hit = rayAabb(origin, dir, this.boxes[i], maxDist);
      if (hit && hit.t > 0.01 && (!best || hit.t < best.t)) {
        best = {
          t: hit.t,
          normal: hit.normal,
          point: {
            x: origin.x + dir.x * hit.t,
            y: origin.y + dir.y * hit.t,
            z: origin.z + dir.z * hit.t,
          },
          surface: this.boxSurfaces[i],
        };
      }
    }
    if (dir.y < -1e-4) {
      const t = -origin.y / dir.y;
      if (t > 0 && t < maxDist && (!best || t < best.t)) {
        best = {
          t,
          normal: v3(0, 1, 0),
          point: { x: origin.x + dir.x * t, y: 0, z: origin.z + dir.z * t },
          surface: 'tarmac',
        };
      }
    }
    return best;
  }

  lineOfSight(a: Vec3, b: Vec3): boolean {
    const dir = vsub(b, a);
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 1e-3) return true;
    const d = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
    for (const box of this.boxes) {
      if (rayAabb(a, d, box, len - 0.25)) return false;
    }
    return true;
  }

  highestSupportAt(x: number, z: number, maxY = 8): number {
    let top = 0;
    for (const b of this.boxes) {
      if (x >= b.min.x - 0.25 && x <= b.max.x + 0.25 && z >= b.min.z - 0.25 && z <= b.max.z + 0.25) {
        if (b.max.y <= maxY + 0.1 && b.max.y > top) top = b.max.y;
      }
    }
    return top;
  }

  nearestSpawn(x: number, z: number, side: 'attackers' | 'defenders'): { x: number; z: number } {
    const list = this.map.spawns[side];
    let best = list[0];
    let bd = Infinity;
    for (const s of list) {
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return { ...best };
  }

  /** Shortest path over the nav graph. Returns node indices, or [] if unreachable. */
  findPath(from: Vec3, to: Vec3, avoid?: Vec3): number[] {
    const nodes = this.nav.nodes;
    const nearest = (x: number, z: number) => {
      let bi = 0;
      let bd = Infinity;
      for (let i = 0; i < nodes.length; i++) {
        const d = (nodes[i].x - x) ** 2 + (nodes[i].z - z) ** 2;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      return bi;
    };
    const start = nearest(from.x, from.z);
    const goal = nearest(to.x, to.z);
    if (start === goal) return [goal];
    const prev = new Int32Array(nodes.length).fill(-1);
    const seen = new Uint8Array(nodes.length);
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const cur = queue.shift()!;
      if (cur === goal) break;
      for (const next of this.nav.edges[cur]) {
        if (seen[next]) continue;
        if (avoid) {
          const n = nodes[next];
          if (vdist(v3(n.x, 0, n.z), avoid) < 2.5) continue;
        }
        seen[next] = 1;
        prev[next] = cur;
        queue.push(next);
      }
    }
    if (!seen[goal]) return [];
    const path: number[] = [];
    let cur = goal;
    while (cur !== -1) {
      path.push(cur);
      cur = prev[cur];
    }
    return path.reverse();
  }

  siteAt(x: number, z: number): 'A' | 'B' | null {
    for (const s of this.map.sites) {
      if ((s.x - x) ** 2 + (s.z - z) ** 2 <= s.radius * s.radius) return s.id;
    }
    return null;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
      }
    });
    this.floor.geometry.dispose();
    (this.floor.material as THREE.Material).dispose();
  }
}

// ======================================================================
// src/audio/audio.ts
// ======================================================================


type SoundKind =
  | 'rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'lmg'
  | 'pistol'
  | 'knife'
  | 'empty'
  | 'reloadStart'
  | 'reloadEnd'
  | 'footstep'
  | 'jump'
  | 'land'
  | 'hit'
  | 'headshot'
  | 'kill'
  | 'damage'
  | 'beep'
  | 'planted'
  | 'defused'
  | 'explosion'
  | 'throw'
  | 'smoke'
  | 'click'
  | 'roundStart'
  | 'roundWin'
  | 'roundLoss'
  | 'matchWin'
  | 'matchLoss'
  | 'buy';



interface SpatialOpts {
  at?: Vec3;
  listenerPos?: Vec3;
  listenerRight?: Vec3;
}



class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private ambient: { stop: () => void } | null = null;
  private settings: GameSettings | null = null;

  init(settings: GameSettings): void {
    if (this.ctx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 22;
    comp.ratio.value = 7;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    this.master = this.ctx.createGain();
    this.sfx = this.ctx.createGain();
    this.music = this.ctx.createGain();
    this.sfx.connect(this.master);
    this.music.connect(this.master);
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.applyVolumes(settings);
    this.settings = settings;
  }

  resume(): void {
    this.ctx?.resume().catch(() => {});
  }

  applyVolumes(s: GameSettings): void {
    this.settings = s;
    if (!this.ctx) return;
    this.master.gain.value = s.masterVolume;
    this.sfx.gain.value = s.sfxVolume;
    this.music.gain.value = s.musicVolume * 0.35;
  }

  get ready(): boolean {
    return !!this.ctx;
  }

  private outputChain(opts?: SpatialOpts): AudioNode {
    const ctx = this.ctx!;
    if (!opts?.at || !opts.listenerPos) return this.sfx;
    const dx = opts.at.x - opts.listenerPos.x;
    const dz = opts.at.z - opts.listenerPos.z;
    const dy = opts.at.y - opts.listenerPos.y;
    const dist = Math.hypot(dx, dy, dz);
    const gain = ctx.createGain();
    gain.gain.value = 1 / (1 + dist * 0.14);
    const pan = ctx.createStereoPanner();
    const right = opts.listenerRight ?? { x: 1, y: 0, z: 0 };
    const inv = dist > 0.001 ? 1 / dist : 0;
    pan.pan.value = Math.max(-0.85, Math.min(0.85, (dx * right.x + dz * right.z) * inv * 0.9));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(700, 16000 - dist * 210);
    gain.connect(lp);
    lp.connect(pan);
    pan.connect(this.sfx);
    return gain;
  }

  private noiseSource(dur: number, filter: BiquadFilterType, freq: number, gain: number, decay = 0.9): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur * decay + 0.01);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    src.start(now, Math.random() * 0.6, dur + 0.1);
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, glideTo?: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    const now = ctx.currentTime + when;
    osc.frequency.setValueAtTime(freq, now);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.sfx);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private gun(kind: string, opts?: SpatialOpts): void {
    if (!this.ctx) return;
    const out = this.outputChain(opts);
    const ctx = this.ctx;
    const profiles: Record<string, { dur: number; lp: number; gain: number; thump: number; crack: number }> = {
      rifle: { dur: 0.16, lp: 2400, gain: 0.5, thump: 96, crack: 0.25 },
      smg: { dur: 0.1, lp: 3200, gain: 0.36, thump: 130, crack: 0.2 },
      shotgun: { dur: 0.32, lp: 1400, gain: 0.65, thump: 62, crack: 0.3 },
      sniper: { dur: 0.42, lp: 1800, gain: 0.7, thump: 52, crack: 0.4 },
      lmg: { dur: 0.18, lp: 2000, gain: 0.52, thump: 84, crack: 0.24 },
      pistol: { dur: 0.12, lp: 2800, gain: 0.34, thump: 120, crack: 0.18 },
      knife: { dur: 0.18, lp: 5000, gain: 0.18, thump: 0, crack: 0 },
    };
    const p = profiles[kind] ?? profiles.rifle;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.85 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = p.lp;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(p.gain * (0.85 + Math.random() * 0.3), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 0.5, p.dur + 0.05);
    if (p.thump) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.thump, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, p.thump * 0.55), now + p.dur);
      const og = ctx.createGain();
      og.gain.setValueAtTime(p.gain * 0.9, now);
      og.gain.exponentialRampToValueAtTime(0.0001, now + p.dur * 0.85);
      osc.connect(og);
      og.connect(out);
      osc.start(now);
      osc.stop(now + p.dur + 0.05);
    }
    if (p.crack) this.tone(1800 + Math.random() * 600, 0.03, 'square', p.crack * 0.4);
  }

  play(kind: SoundKind, opts?: SpatialOpts): void {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    switch (kind) {
      case 'rifle':
      case 'smg':
      case 'shotgun':
      case 'sniper':
      case 'lmg':
      case 'pistol':
      case 'knife':
        this.gun(kind, opts);
        break;
      case 'footstep': {
        const out = this.outputChain(opts);
        if (!this.ctx) break;
        const ctx = this.ctx;
        const src = ctx.createBufferSource();
        src.buffer = this.noise;
        src.playbackRate.value = 0.7 + Math.random() * 0.4;
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 420 + Math.random() * 260;
        const g = ctx.createGain();
        const now = ctx.currentTime;
        g.gain.setValueAtTime(0.15 + Math.random() * 0.05, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        src.connect(f);
        f.connect(g);
        g.connect(out);
        src.start(now, Math.random() * 0.7, 0.12);
        break;
      }
      case 'jump':
        this.tone(180, 0.11, 'sine', 0.08, 0, 260);
        break;
      case 'land':
        this.noiseSource(0.12, 'lowpass', 300, 0.2);
        break;
      case 'hit':
        this.tone(1100, 0.05, 'square', 0.12);
        break;
      case 'headshot':
        this.tone(1700, 0.07, 'triangle', 0.18);
        this.tone(2500, 0.06, 'sine', 0.1, 0.02);
        break;
      case 'kill':
        this.tone(880, 0.07, 'triangle', 0.16);
        this.tone(1320, 0.09, 'triangle', 0.14, 0.06);
        break;
      case 'damage':
        this.tone(110, 0.16, 'sine', 0.22, 0, 70);
        this.noiseSource(0.15, 'lowpass', 500, 0.15);
        break;
      case 'empty':
        this.tone(420, 0.04, 'square', 0.08);
        break;
      case 'reloadStart':
        this.tone(340, 0.05, 'square', 0.1);
        this.tone(260, 0.06, 'square', 0.09, 0.22);
        break;
      case 'reloadEnd':
        this.tone(520, 0.05, 'square', 0.12);
        this.tone(700, 0.05, 'square', 0.1, 0.08);
        break;
      case 'beep':
        this.tone(1500, 0.09, 'sine', 0.16);
        break;
      case 'planted':
        this.tone(500, 0.14, 'sawtooth', 0.14);
        this.tone(700, 0.18, 'sawtooth', 0.12, 0.14);
        break;
      case 'defused':
        this.tone(880, 0.25, 'triangle', 0.14);
        break;
      case 'explosion':
        this.noiseSource(1.1, 'lowpass', 240, 0.9, 1);
        this.tone(46, 0.7, 'sine', 0.5, 0, 26);
        break;
      case 'throw':
        this.noiseSource(0.16, 'highpass', 900, 0.08);
        break;
      case 'smoke':
        this.noiseSource(1.6, 'highpass', 2600, 0.14, 1);
        break;
      case 'click':
        this.tone(620, 0.035, 'square', 0.06);
        break;
      case 'buy':
        this.tone(760, 0.05, 'square', 0.09);
        this.tone(1050, 0.06, 'square', 0.07, 0.06);
        break;
      case 'roundStart':
        this.tone(392, 0.22, 'triangle', 0.12);
        this.tone(523, 0.26, 'triangle', 0.12, 0.2);
        this.tone(659, 0.3, 'triangle', 0.1, 0.4);
        break;
      case 'roundWin':
        this.tone(523, 0.18, 'triangle', 0.14);
        this.tone(659, 0.18, 'triangle', 0.13, 0.15);
        this.tone(784, 0.3, 'triangle', 0.12, 0.3);
        break;
      case 'roundLoss':
        this.tone(392, 0.2, 'triangle', 0.12);
        this.tone(311, 0.24, 'triangle', 0.12, 0.18);
        this.tone(233, 0.35, 'triangle', 0.11, 0.4);
        break;
      case 'matchWin':
        this.tone(523, 0.2, 'triangle', 0.14);
        this.tone(659, 0.2, 'triangle', 0.13, 0.18);
        this.tone(784, 0.2, 'triangle', 0.12, 0.36);
        this.tone(1046, 0.5, 'triangle', 0.12, 0.54);
        break;
      case 'matchLoss':
        this.tone(392, 0.25, 'triangle', 0.12);
        this.tone(294, 0.25, 'triangle', 0.11, 0.22);
        this.tone(196, 0.6, 'triangle', 0.1, 0.46);
        break;
    }
  }

  startAmbient(intensity = 1): void {
    if (!this.ctx || this.ambient) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 320;
    const g = ctx.createGain();
    g.gain.value = 0.028 * intensity;
    src.connect(f);
    f.connect(g);
    g.connect(this.music);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 55;
    const og = ctx.createGain();
    og.gain.value = 0.012 * intensity;
    osc.connect(og);
    og.connect(this.music);
    src.start();
    osc.start();
    this.ambient = {
      stop: () => {
        try {
          src.stop();
          osc.stop();
        } catch {
          /* already stopped */
        }
        src.disconnect();
        osc.disconnect();
      },
    };
  }

  stopAmbient(): void {
    this.ambient?.stop();
    this.ambient = null;
  }

  dispose(): void {
    this.stopAmbient();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}

// ======================================================================
// src/gameplay/combatant.ts
// ======================================================================


interface MoveInput {
  forward: number;
  strafe: number;
  wishJump: boolean;
  crouch: boolean;
  walk: boolean;
}



interface Ammo {
  mag: number;
  reserve: number;
}



const STAND_HEIGHT = 1.72;


const CROUCH_HEIGHT = 1.16;


const EYE_STAND = 1.6;


const EYE_CROUCH = 1.05;



class Combatant {
  id: string;
  name: string;
  team: Team;
  side: Side;
  isBot = false;
  isLocal = false;

  pos: Vec3;
  vel: Vec3 = v3();
  yaw = 0;
  pitch = 0;
  height = STAND_HEIGHT;
  crouching = false;
  grounded = false;
  alive = true;
  hp = 100;
  armor = 0;
  money = 800;
  kills = 0;
  deaths = 0;
  score = 0;
  hasBomb = false;
  hasKit = false;
  protectedUntil = 0;

  weapon: WeaponId = 'pistol';
  loadout: WeaponId[] = ['pistol'];
  ammo = new Map<WeaponId, Ammo>();
  reloadEnd = 0;
  nextFireAt = 0;

  collider: CharacterCollider;
  world: World;
  private footstepTimer = 0;
  onFootstep?: (surface: string) => void;
  onLand?: (speed: number) => void;

  constructor(id: string, name: string, team: Team, side: Side, world: World, pos: Vec3) {
    this.id = id;
    this.name = name;
    this.team = team;
    this.side = side;
    this.world = world;
    this.pos = { ...pos };
    this.collider = new CharacterCollider(world.boxes, 0.38, STAND_HEIGHT);
    this.resetAmmo();
  }

  resetAmmo() {
    this.ammo.clear();
    for (const id of this.loadout) {
      const def = WEAPONS[id];
      if (!def) continue;
      if (id === 'knife') continue;
      this.ammo.set(id, { mag: def.magSize, reserve: def.magSize * (id === 'pistol' ? 4 : 3) });
    }
    const cur = this.ammo.get(this.weapon);
    if (!cur && this.weapon !== 'knife') this.weapon = this.loadout.find((w) => w !== 'knife') ?? 'knife';
  }

  giveWeapon(id: WeaponId) {
    if (id === 'knife' || id === 'grenade' || id === 'smoke') {
      if (!this.loadout.includes(id)) this.loadout.push(id);
      const def = WEAPONS[id];
      if (id !== 'knife') this.ammo.set(id, { mag: 1, reserve: 0 });
      return;
    }
    if (!this.loadout.includes(id)) this.loadout.push(id);
    const def = WEAPONS[id];
    this.ammo.set(id, { mag: def.magSize, reserve: def.magSize * 3 });
  }

  equip(id: WeaponId) {
    if (!this.loadout.includes(id)) return false;
    if (this.reloadEnd > performance.now()) return false;
    this.weapon = id;
    return true;
  }

  setSide(side: Side) {
    this.side = side;
  }

  get ammoState(): Ammo {
    return (
      this.ammo.get(this.weapon) ??
      this.ammo.get(this.loadout.find((w) => w !== 'knife' && this.ammo.has(w)) ?? 'pistol') ?? {
        mag: 0,
        reserve: 0,
      }
    );
  }

  eyeHeight(): number {
    return this.crouching ? EYE_CROUCH : EYE_STAND;
  }

  eyePos(): Vec3 {
    return v3(this.pos.x, this.pos.y + this.eyeHeight(), this.pos.z);
  }

  forwardDir(): Vec3 {
    const cp = Math.cos(this.pitch);
    return v3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  physics(dt: number, input: MoveInput): void {
    const cp = Math.cos(this.yaw);
    const sp = Math.sin(this.yaw);
    const cpS = cp;
    const spS = sp;
    // forward = (-sin yaw, -cos yaw); right = (cos yaw, -sin yaw)
    const fx = -spS;
    const fz = -cpS;
    const rx = cpS;
    const rz = -spS;
    let wish = v3(fx * input.forward + rx * input.strafe, 0, fz * input.forward + rz * input.strafe);
    const wl = Math.hypot(wish.x, wish.z);
    if (wl > 1e-4) {
      wish.x /= wl;
      wish.z /= wl;
    }

    const wantCrouch = input.crouch && this.alive;
    if (wantCrouch !== this.crouching) {
      if (!wantCrouch) {
        if (this.collider.canStand(this.pos.x, this.pos.y, this.pos.z, STAND_HEIGHT)) {
          this.crouching = false;
          this.height = STAND_HEIGHT;
          this.collider.setHeight(STAND_HEIGHT);
        }
      } else {
        this.crouching = true;
        this.height = CROUCH_HEIGHT;
        this.collider.setHeight(CROUCH_HEIGHT);
      }
    }

    const def = WEAPONS[this.weapon];
    let speed = input.walk ? 3.1 : 5.7;
    if (this.crouching) speed = 2.0;
    if (def && (def.id === 'sniper' || def.id === 'lmg')) speed *= 0.9;
    if (!this.alive) speed = 0;

    const accel = this.grounded ? (wl > 0.05 ? 13 : 11) : 2.4;
    const k = Math.min(1, accel * dt);
    this.vel.x += (wish.x * speed - this.vel.x) * k;
    this.vel.z += (wish.z * speed - this.vel.z) * k;

    if (input.wishJump && this.grounded && this.alive) {
      this.vel.y = 5.15;
      this.grounded = false;
    }
    this.vel.y -= 17.5 * dt;
    if (this.vel.y < -55) this.vel.y = -55;

    const wasAir = !this.grounded;
    const fallSpeed = this.vel.y;
    const res = this.collider.move(this.pos, this.vel, dt);
    this.pos = res.pos;
    this.vel = res.vel;
    this.grounded = res.grounded;

    if (wasAir && res.grounded && fallSpeed < -4) {
      this.onLand?.(Math.abs(fallSpeed));
    }

    const hspeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hspeed > 1.2) {
      this.footstepTimer -= dt * (hspeed / 5.7);
      if (this.footstepTimer <= 0) {
        this.footstepTimer = this.crouching || input.walk ? 0.62 : 0.42;
        const ground = this.world.raycast(v3(this.pos.x, this.pos.y + 0.6, this.pos.z), v3(0, -1, 0), 2);
        this.onFootstep?.(ground?.surface ?? 'concrete');
      }
    } else {
      this.footstepTimer = 0;
    }
  }

  takeDamage(raw: number, headshot: boolean, armorPen: number): { hpLost: number; died: boolean } {
    if (!this.alive) return { hpLost: 0, died: false };
    let dmg = raw;
    if (this.armor > 0) {
      const absorbed = dmg * 0.5 * (1 - armorPen * 0.6);
      this.armor = Math.max(0, this.armor - dmg * 0.45);
      dmg -= absorbed;
    }
    const before = this.hp;
    this.hp = clamp(this.hp - dmg, 0, 100);
    const died = this.hp <= 0;
    if (died) this.alive = false;
    return { hpLost: before - this.hp, died };
  }

  respawn(pos: Vec3, full: boolean): void {
    this.pos = { ...pos };
    this.vel = v3();
    this.alive = true;
    this.hp = 100;
    if (full) {
      this.loadout = ['pistol'];
      this.weapon = 'pistol';
      this.armor = 0;
      this.hasBomb = false;
      this.hasKit = false;
    }
    this.crouching = false;
    this.height = STAND_HEIGHT;
    this.collider.setHeight(STAND_HEIGHT);
    this.reloadEnd = 0;
    this.resetAmmo();
  }
}



interface CameraRig {
  camera: THREE.PerspectiveCamera;
  recoilPitch: number;
  recoilYaw: number;
  bobTime: number;
  landDip: number;
  ads: number;
  adsTarget: boolean;
  scopeTarget: boolean;
  scoped: boolean;
  baseFov: number;
}



class LocalPlayer extends Combatant {
  rig: CameraRig;

  constructor(id: string, name: string, side: Side, world: World, pos: Vec3, camera: THREE.PerspectiveCamera, fov: number) {
    super(id, name, side === 'attackers' ? 'A' : 'B', side, world, pos);
    this.isLocal = true;
    this.rig = {
      camera,
      recoilPitch: 0,
      recoilYaw: 0,
      bobTime: 0,
      landDip: 0,
      ads: 0,
      adsTarget: false,
      scopeTarget: false,
      scoped: false,
      baseFov: fov,
    };
    this.onLand = (speed) => {
      this.rig.landDip = Math.min(0.09, speed * 0.012);
    };
  }

  setSide(side: Side) {
    this.side = side;
  }

  look(dx: number, dy: number, sensitivity: number, invertY: boolean) {
    const scale = this.rig.ads > 0.5 ? sensitivity * 0.62 : sensitivity;
    this.yaw -= dx * scale;
    this.pitch -= dy * scale * (invertY ? -1 : 1);
    this.pitch = clamp(this.pitch, -1.52, 1.52);
  }

  addViewKick(pitchKick: number, yawKick: number) {
    this.rig.recoilPitch += pitchKick;
    this.rig.recoilYaw += yawKick;
  }

  updateCamera(dt: number, fov: number): void {
    const rig = this.rig;
    rig.recoilPitch *= Math.exp(-9 * dt);
    rig.recoilYaw *= Math.exp(-9 * dt);
    rig.landDip *= Math.exp(-7 * dt);
    rig.bobTime += dt;

    const adsSpeed = 12;
    const targetAds = rig.adsTarget ? 1 : 0;
    rig.ads += (targetAds - rig.ads) * Math.min(1, adsSpeed * dt);
    rig.scoped = rig.scopeTarget && rig.ads > 0.8;

    const hspeed = Math.hypot(this.vel.x, this.vel.z);
    const bobAmp = this.grounded ? Math.min(0.045, hspeed * 0.006) * (1 - rig.ads * 0.7) : 0;
    const bobY = Math.sin(rig.bobTime * Math.PI * 2 * 1.7) * bobAmp;
    const bobX = Math.cos(rig.bobTime * Math.PI * 2 * 0.85) * bobAmp * 0.6;

    const eye = this.eyeHeight() - (this.crouching ? 0.02 : 0) - rig.ads * 0.04;
    const cam = rig.camera;
    cam.position.set(this.pos.x + bobX, this.pos.y + eye + bobY - rig.landDip, this.pos.z);
    cam.rotation.set(this.pitch + rig.recoilPitch, this.yaw + rig.recoilYaw, 0, 'YXZ');

    const targetFov = rig.scoped ? 32 : fov * (1 - 0.2 * rig.ads);
    cam.fov += (targetFov - cam.fov) * Math.min(1, 14 * dt);
    cam.updateProjectionMatrix();
  }

  get scoped(): boolean {
    return this.rig.scoped;
  }

  canFire(now: number): boolean {
    return this.alive && now >= this.nextFireAt && now >= this.reloadEnd;
  }
}

// ======================================================================
// src/gameplay/bomb.ts
// ======================================================================


interface BombState {
  state: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
  carrierId: string | null;
  pos: Vec3 | null;
  site: 'A' | 'B' | null;
  timer: number;
  plantProgress: number;
  defuseProgress: number;
  defuserId: string | null;
  defusedByKit: boolean;
}



const caseMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1c, roughness: 0.6, metalness: 0.4 });


const tapeMat = new THREE.MeshStandardMaterial({ color: 0x8f7a2c, roughness: 0.9 });


const wireMat = new THREE.MeshStandardMaterial({ color: 0x6a2020, roughness: 0.7 });


const ledMat = new THREE.MeshStandardMaterial({
  color: 0xff2222,
  emissive: 0xff2020,
  emissiveIntensity: 2.5,
});



class Bomb {
  state: BombState = {
    state: 'carried',
    carrierId: null,
    pos: null,
    site: null,
    timer: 0,
    plantProgress: 0,
    defuseProgress: 0,
    defuserId: null,
    defusedByKit: false,
  };
  group = new THREE.Group();
  private led: THREE.Mesh;
  private light: THREE.PointLight;
  private blink = 0;

  constructor(scene: THREE.Scene) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.24), caseMat);
    box.castShadow = true;
    box.receiveShadow = true;
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.12), tapeMat);
    tape.position.y = 0.09;
    const wire1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), wireMat);
    wire1.rotation.z = Math.PI / 2;
    wire1.position.set(0, 0.1, 0.05);
    const wire2 = wire1.clone();
    wire2.position.z = -0.05;
    wire2.material = new THREE.MeshStandardMaterial({ color: 0x205a6a, roughness: 0.7 });
    this.led = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), ledMat.clone());
    this.led.position.set(0.1, 0.1, -0.06);
    this.light = new THREE.PointLight(0xff2222, 1.5, 3.5, 2);
    this.light.position.copy(this.led.position);
    this.group.add(box, tape, wire1, wire2, this.led, this.light);
    this.group.visible = false;
    scene.add(this.group);
  }

  reset(attackerId: string) {
    this.state = {
      state: 'carried',
      carrierId: attackerId,
      pos: null,
      site: null,
      timer: 0,
      plantProgress: 0,
      defuseProgress: 0,
      defuserId: null,
      defusedByKit: false,
    };
    this.group.visible = false;
  }

  drop(pos: Vec3) {
    if (this.state.state === 'planted' || this.state.state === 'defused' || this.state.state === 'exploded') return;
    this.state.state = 'dropped';
    this.state.carrierId = null;
    this.state.pos = { ...pos };
    this.state.plantProgress = 0;
    this.group.visible = true;
    this.group.position.set(pos.x, pos.y + 0.1, pos.z);
  }

  pickup(id: string) {
    this.state.state = 'carried';
    this.state.carrierId = id;
    this.state.pos = null;
    this.state.plantProgress = 0;
    this.group.visible = false;
  }

  plant(pos: Vec3, site: 'A' | 'B', fuse: number) {
    this.state.state = 'planted';
    this.state.carrierId = null;
    this.state.pos = { x: pos.x, y: pos.y, z: pos.z };
    this.state.site = site;
    this.state.timer = fuse;
    this.state.plantProgress = 1;
    this.state.defuseProgress = 0;
    this.group.visible = true;
    this.group.position.set(pos.x, pos.y + 0.1, pos.z);
  }

  markDefused(byKit: boolean) {
    this.state.state = 'defused';
    this.state.timer = 0;
    this.state.defusedByKit = byKit;
    this.group.visible = false;
  }

  explosionFx(fx: FxManager): void {
    if (this.state.pos) fx.explosion(this.state.pos);
    this.state.state = 'exploded';
    this.state.timer = 0;
    this.group.visible = false;
  }

  update(dt: number, now: number): void {
    this.blink += dt;
    const planted = this.state.state === 'planted';
    const rate = planted ? Math.max(0.12, (this.state.timer / 40) * 0.9) : 0.9;
    const on = this.blink % (rate * 2) < rate;
    (this.led.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 3 : 0.15;
    this.light.intensity = on ? (planted ? 2.2 : 0.8) : 0.1;
    if (this.state.state === 'carried') this.group.visible = false;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}

// ======================================================================
// src/gameplay/weapons/viewmodel.ts
// ======================================================================


function part(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}



function cyl(
  r: number,
  len: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z' = 'z',
  seg = 16,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.set(x, y, z);
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  return m;
}



interface WeaponModel {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  flash: THREE.Sprite;
  flashLight: THREE.PointLight;
  magazine?: THREE.Object3D;
  magRest?: THREE.Vector3;
}



const skinGloveMat = new THREE.MeshStandardMaterial({ color: 0x2b2c2a, roughness: 0.85, metalness: 0.05 });


const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3d4436, roughness: 0.95, metalness: 0 });



function addHands(group: THREE.Group, foregripZ: number, gripZ: number) {
  const right = part(0.055, 0.075, 0.2, skinGloveMat, 0.035, -0.09, gripZ + 0.03, -0.5);
  const left = part(0.055, 0.07, 0.19, skinGloveMat, -0.015, -0.055, foregripZ);
  const rArm = cyl(0.038, 0.26, sleeveMat, 0.075, -0.16, gripZ + 0.12, 'z', 10);
  const lArm = cyl(0.038, 0.26, sleeveMat, -0.06, -0.125, foregripZ + 0.14, 'z', 10);
  rArm.rotation.set(0.35, 0.25, 0);
  lArm.rotation.set(0.15, -0.45, 0);
  group.add(right, left, rArm, lArm);
}



function buildWeaponModel(
  id: WeaponId,
  materials: MaterialSet,
  skinId = 'standard',
): WeaponModel {
  const skin = SKINS.find((s) => s.id === skinId) ?? SKINS[0];
  const metal = materials.gunMetal;
  const poly = materials.gunPolymer;
  const body = materials.accent(skin.color);
  const accentMat = materials.accent(skin.accent);
  const group = new THREE.Group();
  const muzzle = new THREE.Object3D();
  const magHolder = new THREE.Group();

  const flashTex = makeRadialTexture('rgba(255,245,210,1)', 'rgba(255,140,40,0)');
  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flashTex,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0,
    }),
  );
  flash.scale.set(0.28, 0.28, 0.28);
  flash.position.set(0, 0, -0.02);
  muzzle.add(flash);
  const flashLight = new THREE.PointLight(0xffb35e, 0, 5, 2);
  muzzle.add(flashLight);
  muzzle.add(flash);

  let restMag: THREE.Vector3 | undefined;

  switch (id) {
    case 'rifle': {
      group.add(part(0.075, 0.085, 0.36, body, 0, 0, -0.12));
      group.add(part(0.072, 0.072, 0.22, poly, 0, 0.004, -0.36));
      group.add(part(0.03, 0.016, 0.3, metal, 0, 0.052, -0.2));
      group.add(cyl(0.014, 0.24, metal, 0, 0.012, -0.55));
      group.add(cyl(0.021, 0.065, metal, 0, 0.012, -0.69));
      group.add(part(0.058, 0.09, 0.16, body, 0, -0.015, 0.08, -0.06));
      group.add(part(0.05, 0.05, 0.1, poly, 0, 0.045, 0.02, 0.2));
      group.add(part(0.045, 0.12, 0.055, poly, 0, -0.1, -0.03, -0.32));
      const mag = part(0.045, 0.16, 0.09, metal, 0, -0.105, -0.17, 0.18);
      restMag = mag.position.clone();
      magHolder.position.set(0, 0, 0);
      magHolder.add(mag);
      group.add(magHolder);
      group.add(part(0.02, 0.025, 0.02, metal, 0, 0.075, -0.47));
      group.add(cyl(0.026, 0.075, metal, 0, 0.09, -0.2));
      group.add(cyl(0.021, 0.004, accentMat, 0, 0.09, -0.24));
      addHands(group, -0.36, -0.03);
      muzzle.position.set(0, 0.012, -0.73);
      break;
    }
    case 'smg': {
      group.add(part(0.072, 0.08, 0.26, body, 0, 0, -0.1));
      group.add(part(0.06, 0.06, 0.14, poly, 0, 0, -0.29));
      group.add(cyl(0.013, 0.13, metal, 0, 0.008, -0.38));
      group.add(part(0.05, 0.13, 0.06, poly, 0, -0.095, 0.0, -0.2));
      const mag = part(0.042, 0.2, 0.075, metal, 0, -0.13, -0.12, 0.06);
      restMag = mag.position.clone();
      magHolder.add(mag);
      group.add(magHolder);
      group.add(part(0.02, 0.02, 0.22, metal, 0, 0.05, -0.15));
      group.add(part(0.03, 0.05, 0.02, metal, 0, 0.07, -0.34));
      group.add(part(0.03, 0.05, 0.02, metal, 0, 0.07, 0.08));
      group.add(part(0.05, 0.06, 0.12, metal, 0, -0.03, 0.13));
      addHands(group, -0.3, -0.02);
      muzzle.position.set(0, 0.008, -0.46);
      break;
    }
    case 'shotgun': {
      group.add(part(0.07, 0.08, 0.3, body, 0, 0, -0.08));
      group.add(cyl(0.02, 0.62, metal, 0, 0.018, -0.5));
      group.add(cyl(0.015, 0.45, metal, 0, -0.012, -0.42));
      group.add(cyl(0.032, 0.16, poly, 0, -0.012, -0.38));
      group.add(part(0.06, 0.09, 0.18, poly, 0, -0.01, 0.14, 0.06));
      group.add(part(0.05, 0.11, 0.06, poly, 0, -0.095, 0.02, -0.3));
      group.add(part(0.018, 0.018, 0.01, metal, 0, 0.045, -0.78));
      addHands(group, -0.38, 0.0);
      group.children.forEach((c) => {
        if (c instanceof THREE.Mesh && c.geometry.type === 'BoxGeometry') c.scale.set(1, 1, 1);
      });
      muzzle.position.set(0, 0.018, -0.82);
      break;
    }
    case 'sniper': {
      group.add(part(0.07, 0.08, 0.4, body, 0, 0, -0.06));
      group.add(cyl(0.016, 0.66, metal, 0, 0.01, -0.55));
      group.add(cyl(0.024, 0.05, metal, 0, 0.01, -0.9));
      group.add(part(0.055, 0.1, 0.22, poly, 0, -0.02, 0.2, 0.04));
      group.add(part(0.045, 0.12, 0.06, poly, 0, -0.1, 0.04, -0.35));
      group.add(cyl(0.032, 0.2, metal, 0, 0.095, -0.12));
      group.add(cyl(0.038, 0.05, metal, 0, 0.095, -0.23));
      group.add(cyl(0.038, 0.05, metal, 0, 0.095, -0.01));
      const lens = cyl(0.031, 0.006, accentMat, 0, 0.095, -0.256);
      group.add(lens);
      const mag = part(0.045, 0.12, 0.08, metal, 0, -0.09, -0.14, 0.1);
      restMag = mag.position.clone();
      magHolder.add(mag);
      group.add(magHolder);
      addHands(group, -0.36, 0.02);
      muzzle.position.set(0, 0.01, -0.94);
      break;
    }
    case 'lmg': {
      group.add(part(0.095, 0.11, 0.42, body, 0, 0, -0.08));
      group.add(part(0.08, 0.08, 0.24, poly, 0, 0, -0.36));
      group.add(cyl(0.02, 0.33, metal, 0, 0.01, -0.58));
      group.add(cyl(0.026, 0.07, metal, 0, 0.01, -0.76));
      const drum = cyl(0.085, 0.07, metal, 0, -0.12, -0.18, 'x', 20);
      restMag = drum.position.clone();
      magHolder.add(drum);
      group.add(magHolder);
      group.add(part(0.06, 0.1, 0.16, body, 0, -0.01, 0.18));
      group.add(part(0.05, 0.12, 0.06, poly, 0, -0.1, 0.02, -0.3));
      group.add(part(0.02, 0.02, 0.3, metal, 0, 0.065, -0.2));
      addHands(group, -0.38, 0.02);
      muzzle.position.set(0, 0.01, -0.8);
      break;
    }
    case 'pistol': {
      group.add(part(0.036, 0.055, 0.24, body, 0, 0.02, -0.1));
      group.add(part(0.035, 0.03, 0.16, metal, 0, -0.005, -0.18));
      group.add(cyl(0.011, 0.03, metal, 0, 0.02, -0.23));
      group.add(part(0.04, 0.11, 0.05, poly, 0, -0.055, 0.0, -0.22));
      group.add(part(0.012, 0.012, 0.012, metal, 0, 0.052, -0.18));
      group.add(part(0.012, 0.012, 0.012, metal, 0, 0.052, -0.03));
      addHands(group, -0.2, 0.02);
      muzzle.position.set(0, 0.02, -0.25);
      break;
    }
    case 'knife': {
      group.add(part(0.012, 0.035, 0.22, metal, 0, 0.02, -0.14));
      group.add(part(0.016, 0.018, 0.1, accentMat, 0, 0.02, 0.01));
      group.add(part(0.03, 0.045, 0.11, poly, 0, 0, 0.1));
      group.add(part(0.05, 0.05, 0.12, skinGloveMat, 0, -0.01, 0.12));
      group.rotation.y = -0.2;
      muzzle.position.set(0, 0.02, -0.26);
      break;
    }
    case 'grenade': {
      group.add(cyl(0.05, 0.09, poly, 0, 0, 0, 'y', 16));
      group.add(cyl(0.052, 0.02, accentMat, 0, 0.045, 0, 'y', 16));
      group.add(part(0.02, 0.03, 0.06, metal, 0.03, 0.06, 0));
      group.add(part(0.05, 0.05, 0.12, skinGloveMat, 0, -0.02, 0.1));
      muzzle.position.set(0, 0.06, 0);
      break;
    }
    case 'smoke': {
      group.add(cyl(0.045, 0.16, body, 0, 0, 0, 'y', 16));
      group.add(cyl(0.048, 0.02, accentMat, 0, 0.085, 0, 'y', 16));
      group.add(part(0.05, 0.05, 0.12, skinGloveMat, 0, -0.02, 0.1));
      muzzle.position.set(0, 0.08, 0);
      break;
    }
  }

  group.add(muzzle);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
    }
  });
  return { group, muzzle, flash, flashLight, magazine: magHolder.children[0], magRest: restMag };
}

// ======================================================================
// src/gameplay/weapons/weaponSystem.ts
// ======================================================================


interface WeaponHooks {
  onFire(origin: Vec3, dir: Vec3, id: WeaponId, scoped: boolean): void;
  onMuzzle(worldPos: Vec3, id: WeaponId): void;
  onEmpty(id: WeaponId): void;
  onReloadStart(id: WeaponId): void;
  onReloadEnd(id: WeaponId): void;
  onSwitch(id: WeaponId): void;
  onThrow(id: 'grenade' | 'smoke', origin: Vec3, dir: Vec3): void;
  onInspect(id: WeaponId): void;
}



interface WeaponControls {
  firing: boolean;
  ads: boolean;
  reload: boolean;
  inspect: boolean;
}



const HIP = new THREE.Vector3(0.17, -0.155, -0.3);


const ADS = new THREE.Vector3(0.001, -0.082, -0.22);



class WeaponSystem {
  player: LocalPlayer;
  container = new THREE.Group();
  private model: WeaponModel | null = null;
  private materials: MaterialSet;
  private settings: GameSettings;
  private hooks: WeaponHooks;

  private kick = 0;
  private kickRot = 0;
  private fireAnim = 0;
  private flashTimer = 0;
  private reloadT = 0;
  private reloadDuration = 0;
  private inspecting = 0;
  private equipT = 1;
  private sway = new THREE.Vector2();
  private adsBlend = 0;
  private lastWeapon: WeaponId = 'pistol';
  private prevFiring = false;
  private fireHeld = false;
  private switchCooldown = 0;
  private time = 0;

  reloading = false;

  constructor(
    player: LocalPlayer,
    camera: THREE.PerspectiveCamera,
    materials: MaterialSet,
    settings: GameSettings,
    hooks: WeaponHooks,
  ) {
    this.player = player;
    this.materials = materials;
    this.settings = settings;
    this.hooks = hooks;
    camera.add(this.container);
    this.equip(player.weapon);
  }

  get currentId(): WeaponId {
    return this.player.weapon;
  }

  private disposeModel() {
    if (!this.model) return;
    this.container.remove(this.model.group);
    this.model.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
      }
      if (o instanceof THREE.Sprite) {
        (o.material as THREE.SpriteMaterial).map?.dispose();
        (o.material as THREE.SpriteMaterial).dispose();
      }
    });
    this.model = null;
  }

  equip(id: WeaponId, silent = false) {
    if (!this.player.loadout.includes(id)) return false;
    this.disposeModel();
    this.model = buildWeaponModel(id, this.materials, this.settings.skin);
    this.player.weapon = id;
    this.container.add(this.model.group);
    this.equipT = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.inspecting = 0;
    this.prevFiring = true;
    this.switchCooldown = 0.32;
    if (!silent) this.hooks.onSwitch(id);
    return true;
  }

  switchTo(id: WeaponId, now: number): boolean {
    if (id === this.player.weapon) return false;
    if (!this.player.loadout.includes(id)) return false;
    this.lastWeapon = this.player.weapon;
    this.player.nextFireAt = now + 0.32;
    return this.equip(id);
  }

  cycle(now: number, dir: number): void {
    const list = this.player.loadout;
    if (list.length < 2) return;
    const idx = Math.max(0, list.indexOf(this.player.weapon));
    const next = list[(idx + dir + list.length) % list.length];
    if (next && next !== this.player.weapon) this.switchTo(next, now);
  }

  reload(): void {
    const def = WEAPONS[this.player.weapon];
    const ammo = this.player.ammo.get(this.player.weapon);
    if (!def || !ammo || this.player.weapon === 'knife') return;
    if (this.reloading || ammo.mag >= def.magSize || ammo.reserve <= 0) return;
    this.reloading = true;
    this.reloadT = 0;
    this.reloadDuration = def.reloadTime;
    this.inspecting = 0;
    this.hooks.onReloadStart(this.player.weapon);
  }

  private finishReload() {
    this.reloading = false;
    const def = WEAPONS[this.player.weapon];
    const ammo = this.player.ammo.get(this.player.weapon);
    if (def && ammo) {
      const need = def.magSize - ammo.mag;
      const take = Math.min(need, ammo.reserve);
      ammo.mag += take;
      ammo.reserve -= take;
    }
    this.hooks.onReloadEnd(this.player.weapon);
  }

  get reloadProgress(): number {
    if (!this.reloading) return 0;
    return clamp(this.reloadT / this.reloadDuration, 0, 1);
  }

  update(dt: number, now: number, ctrl: WeaponControls): void {
    this.time += dt;
    this.equipT = Math.min(1, this.equipT + dt * 2.6);
    this.switchCooldown = Math.max(0, this.switchCooldown - dt);
    const def = WEAPONS[this.player.weapon];
    const ammo = this.player.ammo.get(this.player.weapon);

    if (this.reloading) {
      this.reloadT += dt;
      if (this.reloadT >= this.reloadDuration) this.finishReload();
    }
    if (this.inspecting > 0) {
      this.inspecting = Math.max(0, this.inspecting - dt);
    }

    const canAds = !!def && def.slot !== 'utility' && this.player.weapon !== 'knife' && this.player.alive;
    this.adsBlend += ((ctrl.ads && canAds ? 1 : 0) - this.adsBlend) * Math.min(1, 14 * dt);
    this.player.rig.adsTarget = ctrl.ads && canAds;
    this.player.rig.scopeTarget = ctrl.ads && this.player.weapon === 'sniper';

    if (ctrl.reload && !this.reloading) this.reload();
    if (ctrl.inspect && this.inspecting <= 0 && !this.reloading) {
      this.inspecting = 1.5;
      this.hooks.onInspect(this.player.weapon);
    }

    if (this.player.weapon === 'grenade' || this.player.weapon === 'smoke') {
      if (ctrl.firing && !this.prevFiring && this.switchCooldown <= 0 && this.player.alive) {
        const origin = this.player.eyePos();
        const dir = this.player.forwardDir();
        this.hooks.onThrow(this.player.weapon, origin, dir);
        this.player.loadout = this.player.loadout.filter((w) => w !== this.player.weapon);
        this.player.ammo.delete(this.player.weapon);
        const candidates: WeaponId[] = [this.lastWeapon, 'rifle', 'smg', 'shotgun', 'lmg', 'pistol', 'knife'];
        const fallback = candidates.find((w) => this.player.loadout.includes(w)) ?? this.player.loadout[0] ?? 'knife';
        this.equip(fallback, true);
      }
      this.prevFiring = ctrl.firing;
      this.animate(dt, def, 0);
      return;
    }

    const canShoot = this.player.alive && !this.reloading && this.inspecting < 1.2;
    if (ctrl.firing && canShoot) {
      const semi = def && !def.automatic;
      const trigger = semi ? !this.prevFiring : true;
      if (trigger && now >= this.player.nextFireAt) {
        if (this.player.weapon === 'knife' || (ammo && ammo.mag > 0)) {
          this.shoot(now, def, ammo?.mag ?? 0);
        } else {
          this.hooks.onEmpty(this.player.weapon);
          this.player.nextFireAt = now + 0.35;
          if (ammo && ammo.reserve > 0) this.reload();
        }
      }
    }
    this.prevFiring = ctrl.firing;

    this.animate(dt, def, Math.hypot(this.player.vel.x, this.player.vel.z));
  }

  private shoot(now: number, def: (typeof WEAPONS)[WeaponId], magLeft: number): void {
    const interval = 60 / Math.max(1, def.rpm);
    this.player.nextFireAt = now + interval;

    const ammo = this.player.ammo.get(this.player.weapon);
    if (ammo && this.player.weapon !== 'knife') ammo.mag = Math.max(0, magLeft - 1);

    const scoped = this.player.scoped;
    const hspeed = Math.hypot(this.player.vel.x, this.player.vel.z);
    const moveFactor = clamp(hspeed / 5.7, 0, 1);
    let spread = def.spread + def.moveSpread * moveFactor;
    if (!this.player.grounded) spread += 0.045;
    if (this.player.crouching) spread *= 0.72;
    if (this.player.rig.ads > 0.5) spread *= def.id === 'sniper' ? 0.02 : 0.4;
    if (def.id === 'sniper' && !this.player.rig.adsTarget) spread *= 4;

    const camera = this.player.rig.camera;
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const right = new THREE.Vector3().crossVectors(camDir, camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, camDir).normalize();
    const origin = this.player.eyePos();

    const pellets = def.pellets ?? 1;
    for (let i = 0; i < pellets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * spread;
      const dir = new THREE.Vector3()
        .copy(camDir)
        .add(right.clone().multiplyScalar(Math.cos(ang) * rad))
        .add(up.clone().multiplyScalar(Math.sin(ang) * rad))
        .normalize();
      this.hooks.onFire(origin, { x: dir.x, y: dir.y, z: dir.z }, def.id, scoped);
    }

    const kickPitch = -def.recoil * (0.012 + Math.random() * 0.005) * (this.player.rig.ads > 0.5 ? 0.7 : 1);
    const kickYaw = (Math.random() - 0.5) * def.recoil * 0.006;
    this.player.addViewKick(kickPitch, kickYaw);
    this.kick = Math.min(0.09, this.kick + 0.02 * def.recoil);
    this.kickRot = Math.min(0.15, this.kickRot + 0.03 * def.recoil);
    this.fireAnim = 1;
    this.flashTimer = 0.045;
    if (this.model) {
      const wp = new THREE.Vector3();
      this.model.muzzle.getWorldPosition(wp);
      this.hooks.onMuzzle({ x: wp.x, y: wp.y, z: wp.z }, def.id);
    }
  }

  private animate(dt: number, def: (typeof WEAPONS)[WeaponId], speed: number): void {
    if (!this.model) return;
    const g = this.model.group;
    this.kick *= Math.exp(-14 * dt);
    this.kickRot *= Math.exp(-12 * dt);
    this.fireAnim = Math.max(0, this.fireAnim - dt * 10);
    this.flashTimer = Math.max(0, this.flashTimer - dt);

    const swayTarget = new THREE.Vector2(
      Math.sin(this.time * 1.3) * 0.0035,
      Math.cos(this.time * 1.7) * 0.003,
    );
    this.sway.lerp(swayTarget, Math.min(1, 4 * dt));

    const ads = this.adsBlend;
    const hipPos = HIP.clone();
    const adsPos = def && (def.id === 'sniper' || def.id === 'lmg') ? ADS.clone().add(new THREE.Vector3(0, -0.012, 0.02)) : ADS.clone();
    const base = hipPos.lerp(adsPos, ads);

    const bobAmp = Math.min(0.014, speed * 0.0022) * (1 - ads * 0.8);
    base.x += Math.sin(this.time * 9) * bobAmp + this.sway.x;
    base.y += Math.abs(Math.cos(this.time * 9)) * bobAmp + this.sway.y;

    let reloadDrop = 0;
    let reloadRot = 0;
    let reloadRoll = 0;
    if (this.reloading) {
      const t = this.reloadProgress;
      const curve = Math.sin(t * Math.PI);
      reloadDrop = -0.16 * curve;
      reloadRot = 0.55 * curve;
      reloadRoll = 0.4 * curve;
    }
    let inspectRotY = 0;
    let inspectRotZ = 0;
    if (this.inspecting > 0) {
      const t = 1 - this.inspecting / 1.5;
      const curve = Math.sin(t * Math.PI);
      inspectRotY = 0.9 * curve;
      inspectRotZ = -0.5 * curve;
      reloadDrop = -0.06 * curve;
    }
    const equipDrop = (1 - this.easeOut(this.equipT)) * -0.28;

    g.position.set(base.x, base.y + reloadDrop + equipDrop, base.z + this.kick * 0.5);
    g.rotation.set(
      -this.kickRot - reloadRot * 0.55 + this.fireAnim * 0.02,
      -0.03 + inspectRotY + reloadRoll * 0.15,
      inspectRotZ + reloadRoll * 0.2,
    );

    if (this.model.flash) {
      const s = this.flashTimer > 0 ? 1 : 0;
      (this.model.flash.material as THREE.SpriteMaterial).opacity = s;
      this.model.flash.scale.setScalar(0.2 + Math.random() * 0.15);
      (this.model.flash.material as THREE.SpriteMaterial).rotation = Math.random() * Math.PI;
    }
    if (this.model.flashLight) this.model.flashLight.intensity = this.flashTimer > 0 ? 12 : 0;

    if (this.model.magazine && this.model.magRest) {
      const t = this.reloading ? Math.sin(this.reloadProgress * Math.PI) : 0;
      this.model.magazine.position.y = this.model.magRest.y - t * 0.16;
      this.model.magazine.position.z = (this.model.magRest.z ?? 0) - t * 0.03;
    }

    this.container.visible = !this.player.scoped && this.player.alive;
  }

  private easeOut(t: number): number {
    return 1 - Math.pow(1 - t, 3);
  }

  dispose() {
    this.disposeModel();
    this.container.removeFromParent();
  }
}

// ======================================================================
// src/entities/character.ts
// ======================================================================


const skinMat = new THREE.MeshStandardMaterial({ color: 0x8d6b52, roughness: 0.8, metalness: 0 });


const bootMat = new THREE.MeshStandardMaterial({ color: 0x1c1d1e, roughness: 0.85 });


const gloveMat = new THREE.MeshStandardMaterial({ color: 0x242526, roughness: 0.8 });


const vestMat = new THREE.MeshStandardMaterial({ color: 0x3c4034, roughness: 0.85, metalness: 0.05 });


const helmetMat = new THREE.MeshStandardMaterial({ color: 0x32362c, roughness: 0.7, metalness: 0.1 });


const gunBodyMat = new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.55, metalness: 0.6 });


const gunPolyMat = new THREE.MeshStandardMaterial({ color: 0x33373b, roughness: 0.7 });


const visorMat = new THREE.MeshStandardMaterial({ color: 0x12303a, roughness: 0.15, metalness: 0.6 });



const TEAM_COLORS: Record<Team, number> = {
  A: 0xff9a3c,
  B: 0x43c7ff,
};



interface RigState {
  speed: number;
  crouch: boolean;
  alive: boolean;
  firing: boolean;
  reloading: boolean;
}



class CharacterRig {
  group = new THREE.Group();
  nameTag: THREE.Sprite;
  team: Team;
  side: Side;
  name: string;
  private torso = new THREE.Group();
  private hips = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private head = new THREE.Group();
  private gunHolder = new THREE.Group();
  private gunGroup: THREE.Group | null = null;
  private weapon: WeaponId = 'pistol';
  private vest: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private armbandMat: THREE.MeshStandardMaterial;
  private walkPhase = 0;
  private fireKick = 0;
  private hitTimer = 0;
  private deathT = 0;
  private alive = true;
  private tagCanvas: HTMLCanvasElement;
  private tagTexture: THREE.CanvasTexture;
  private baseVestColor = new THREE.Color(0x3c4034);
  private materials: MaterialSet;

  constructor(team: Team, side: Side, name: string, materials: MaterialSet) {
    this.team = team;
    this.side = side;
    this.name = name;
    this.materials = materials;
    this.vest = vestMat.clone();
    this.accentMat = new THREE.MeshStandardMaterial({
      color: TEAM_COLORS[team],
      roughness: 0.5,
      metalness: 0.3,
      emissive: TEAM_COLORS[team],
      emissiveIntensity: 0.25,
    });
    this.armbandMat = new THREE.MeshStandardMaterial({
      color: TEAM_COLORS[team],
      roughness: 0.7,
      emissive: TEAM_COLORS[team],
      emissiveIntensity: 0.8,
    });

    const make = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    // hips & torso
    this.hips.position.y = 0.95;
    this.torso.position.y = 0.35;
    const pelvis = make(0.36, 0.22, 0.24, vestMat, 0, 0.0, 0);
    const chest = make(0.44, 0.5, 0.28, this.vest, 0, 0.38, 0);
    const plate = make(0.34, 0.3, 0.06, this.accentMat, 0, 0.4, -0.16);
    const backpack = make(0.3, 0.34, 0.16, vestMat, 0, 0.38, 0.21);
    const antenna = make(0.012, 0.5, 0.012, gunBodyMat, 0.12, 0.72, 0.22);
    this.torso.add(pelvis, chest, plate, backpack, antenna);

    // head
    this.head.position.y = 0.72;
    const neck = make(0.12, 0.1, 0.12, skinMat, 0, 0.0, 0);
    const face = make(0.19, 0.22, 0.2, skinMat, 0, 0.13, 0);
    const helmet = make(0.24, 0.14, 0.26, helmetMat, 0, 0.24, 0.01);
    const visor = make(0.16, 0.06, 0.02, visorMat, 0, 0.15, -0.105);
    const ear = make(0.05, 0.07, 0.06, helmetMat, 0.1, 0.12, 0.02);
    const ear2 = ear.clone();
    ear2.position.x = -0.1;
    this.head.add(neck, face, helmet, visor, ear, ear2);
    this.torso.add(this.head);

    // arms pivot at shoulders
    this.armL.position.set(-0.29, 0.55, 0);
    this.armR.position.set(0.29, 0.55, 0);
    const upperL = make(0.13, 0.3, 0.15, vestMat, 0, -0.15, 0);
    const lowerL = make(0.11, 0.28, 0.12, gloveMat, 0, -0.4, -0.05);
    const upperR = make(0.13, 0.3, 0.15, vestMat, 0, -0.15, 0);
    const lowerR = make(0.11, 0.28, 0.12, gloveMat, 0, -0.4, -0.08);
    const band = make(0.135, 0.05, 0.155, this.armbandMat, 0, -0.24, 0);
    this.armL.add(upperL, lowerL);
    this.armR.add(upperR, band, lowerR);
    this.torso.add(this.armL, this.armR);

    // gun
    this.gunHolder.position.set(0.16, 0.42, -0.16);
    this.torso.add(this.gunHolder);
    this.setWeapon('pistol');

    // legs pivot at hips
    this.legL.position.set(-0.13, 0, 0);
    this.legR.position.set(0.13, 0, 0);
    const thighL = make(0.17, 0.45, 0.2, vestMat, 0, -0.24, 0);
    const shinL = make(0.14, 0.45, 0.16, vestMat, 0, -0.68, 0);
    const bootL = make(0.15, 0.12, 0.24, bootMat, 0, -0.88, -0.04);
    const kneeL = make(0.15, 0.08, 0.18, this.accentMat, 0, -0.46, -0.02);
    this.legL.add(thighL, shinL, bootL, kneeL);
    const thighR = make(0.17, 0.45, 0.2, vestMat, 0, -0.24, 0);
    const shinR = make(0.14, 0.45, 0.16, vestMat, 0, -0.68, 0);
    const bootR = make(0.15, 0.12, 0.24, bootMat, 0, -0.88, -0.04);
    this.legR.add(thighR, shinR, bootR);

    this.group.add(this.hips, this.legL, this.legR, this.torso);

    // name tag
    this.tagCanvas = document.createElement('canvas');
    this.tagCanvas.width = 256;
    this.tagCanvas.height = 64;
    this.tagTexture = new THREE.CanvasTexture(this.tagCanvas);
    this.tagTexture.colorSpace = THREE.SRGBColorSpace;
    this.nameTag = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.tagTexture, transparent: true, depthWrite: false }),
    );
    this.nameTag.position.y = 2.05;
    this.nameTag.scale.set(1.4, 0.35, 1);
    this.group.add(this.nameTag);
    this.drawNameTag();
  }

  private drawNameTag() {
    const ctx = this.tagCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const color = this.team === 'A' ? '#ffb46b' : '#7ddcff';
    ctx.fillStyle = 'rgba(8,10,12,0.55)';
    const w = Math.min(240, ctx.measureText(this.name).width + 24);
    ctx.fillRect(128 - w / 2, 10, w, 44);
    ctx.fillStyle = color;
    ctx.fillText(this.name, 128, 34);
    this.tagTexture.needsUpdate = true;
  }

  setName(name: string) {
    this.name = name;
    this.drawNameTag();
  }

  setTeam(team: Team, side: Side) {
    this.team = team;
    this.side = side;
    this.accentMat.color.setHex(TEAM_COLORS[team]);
    this.accentMat.emissive.setHex(TEAM_COLORS[team]);
    this.armbandMat.color.setHex(TEAM_COLORS[team]);
    this.armbandMat.emissive.setHex(TEAM_COLORS[team]);
    this.drawNameTag();
  }

  setWeapon(id: WeaponId) {
    if (this.weapon === id && this.gunGroup) return;
    this.weapon = id;
    if (this.gunGroup) {
      this.gunHolder.remove(this.gunGroup);
      this.gunGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      this.gunGroup = null;
    }
    const g = new THREE.Group();
    const mk = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
      return m;
    };
    switch (id) {
      case 'shotgun':
        mk(0.05, 0.07, 0.5, gunPolyMat, 0, 0, -0.3);
        mk(0.03, 0.03, 0.34, gunBodyMat, 0, 0.045, -0.5);
        break;
      case 'sniper':
      case 'lmg':
        mk(0.06, 0.08, 0.75, gunPolyMat, 0, 0, -0.42);
        mk(0.03, 0.03, 0.28, gunBodyMat, 0, 0.01, -0.75);
        mm(0.035, 0.035, 0.16, 0, 0.09, -0.3);
        break;
      case 'knife':
        mk(0.03, 0.04, 0.16, gunBodyMat, 0, 0, -0.1);
        break;
      case 'grenade':
      case 'smoke':
        mk(0.07, 0.1, 0.07, id === 'grenade' ? gunPolyMat : gunBodyMat, 0, 0, -0.05);
        break;
      case 'pistol':
        mk(0.035, 0.05, 0.17, gunBodyMat, 0, 0.01, -0.12);
        mk(0.03, 0.08, 0.04, gunPolyMat, 0, -0.05, -0.02);
        break;
      default:
        mk(0.05, 0.065, 0.42, gunBodyMat, 0, 0, -0.24);
        mk(0.035, 0.16, 0.08, gunPolyMat, 0, -0.09, -0.1);
        mk(0.045, 0.055, 0.16, gunPolyMat, 0, -0.01, 0.05);
        break;
    }
    function mm(w: number, h: number, d: number, x: number, y: number, z: number) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gunBodyMat);
      m.position.set(x, y, z);
      g.add(m);
    }
    this.gunGroup = g;
    this.gunHolder.add(g);
  }

  update(dt: number, state: RigState) {
    if (state.alive !== this.alive) {
      this.alive = state.alive;
      this.deathT = 0;
      this.group.rotation.z = 0;
      this.group.position.y = 0;
      this.nameTag.visible = state.alive && this.nameTag.userData.visible !== false;
    }
    this.hitTimer = Math.max(0, this.hitTimer - dt);
    this.vest.emissive.setHex(0x000000);
    if (this.hitTimer > 0) this.vest.emissive.setHex(0x882222);

    if (!state.alive) {
      this.deathT = Math.min(1, this.deathT + dt * 3.2);
      const t = this.deathT;
      this.group.rotation.z = -t * 1.45;
      this.group.position.y = -Math.max(0, t - 0.6) * 0.25;
      this.head.rotation.x = 0;
      this.armL.rotation.set(0, 0, 0.6 * t);
      this.armR.rotation.set(0, 0, -0.6 * t);
      this.legL.rotation.set(0, 0, 0.3 * t);
      this.legR.rotation.set(0, 0, -0.2 * t);
      this.torso.rotation.x = 0;
      return;
    }

    const speed = state.speed;
    const run = Math.min(1.4, speed / 5);
    this.walkPhase += dt * (2.2 + run * 6.5) * (speed > 0.4 ? 1 : 0.18);
    const swing = Math.sin(this.walkPhase) * 0.62 * Math.max(0.08, run);
    const bob = Math.abs(Math.cos(this.walkPhase)) * 0.035 * run;

    if (state.crouch) {
      this.torso.position.y = 0.35 - 0.28;
      this.hips.position.y = 0.95 - 0.28;
      this.legL.rotation.x = -0.85;
      this.legR.rotation.x = -0.85;
      this.legL.position.z = 0.12;
      this.legR.position.z = 0.12;
      this.torso.rotation.x = 0.28;
      this.head.rotation.x = -0.22;
    } else {
      this.torso.position.y = 0.35 + bob;
      this.hips.position.y = 0.95;
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
      this.legL.position.z = 0;
      this.legR.position.z = 0;
      this.torso.rotation.x = 0;
      this.head.rotation.x = 0;
    }

    // arms: right hand on grip, left supporting forearm
    this.armR.rotation.set(0.9 + Math.sin(this.walkPhase) * 0.05 * run, 0, -0.18);
    this.armL.rotation.set(1.15 - Math.sin(this.walkPhase) * 0.06 * run, 0.35, 0.32);
    this.head.rotation.y = Math.sin(this.walkPhase * 0.5) * 0.06 * run;

    this.fireKick = Math.max(0, this.fireKick - dt * 6);
    if (state.firing) this.fireKick = Math.min(1, this.fireKick + dt * 8);
    this.torso.position.z = -this.fireKick * 0.03;

    if (this.gunGroup) this.gunGroup.position.z = -this.fireKick * 0.04;
    if (state.reloading) {
      this.armL.rotation.x = 0.7;
      this.armL.rotation.z = 0.9;
    }
  }

  hitFlash() {
    this.hitTimer = 0.15;
  }

  setTagVisible(v: boolean) {
    this.nameTag.userData.visible = v;
    this.nameTag.visible = v;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.vest.dispose();
    this.accentMat.dispose();
    this.armbandMat.dispose();
    this.tagTexture.dispose();
    (this.nameTag.material as THREE.SpriteMaterial).dispose();
  }
}

// ======================================================================
// src/entities/bots.ts
// ======================================================================


interface BotContext {
  now: number;
  phase: MatchPhase;
  world: World;
  fx: FxManager;
  audio: AudioManager;
  listenerPos: Vec3;
  listenerRight: Vec3;
  enemies: Combatant[];
  allies: Combatant[];
  bomb: BombState;
  round: number;
  onShoot(bot: Combatant, origin: Vec3, dir: Vec3, weapon: WeaponId): void;
}



const BOT_NAMES = [
  'Aegis',
  'Brim',
  'Cass',
  'Drift',
  'Echo',
  'Frost',
  'Grit',
  'Halo',
  'Ion',
  'Jax',
  'Kilo',
  'Lynx',
  'Mace',
  'Nova',
  'Onyx',
  'Pike',
  'Quill',
  'Rune',
  'Sable',
  'Talon',
];



let botCounter = 0;



class Bot {
  combatant: Combatant;
  rig: CharacterRig;
  intent: 'none' | 'plant' | 'defuse' = 'none';
  siteGoal: 'A' | 'B' = 'A';
  holdPos: Vec3 | null = null;

  private world: World;
  private path: number[] = [];
  private pathIdx = 0;
  private repathTimer = 0;
  private target: Combatant | null = null;
  private seenTimer = 0;
  private reaction = 0;
  private fireTimer = 0;
  private burst = 0;
  private burstPause = 0;
  private reloadTimer = 0;
  private strafe = 1;
  private strafeTimer = 0;
  private stuckTimer = 0;
  private lastPos = v3();
  private wanderGoal: Vec3 | null = null;
  private wishJump = false;
  private debugTimer = 0;
  difficulty: number;

  constructor(
    name: string,
    team: Team,
    side: Side,
    world: World,
    pos: Vec3,
    scene: THREE.Scene,
    materials: MaterialSet,
    difficulty = 1,
  ) {
    this.combatant = new Combatant(`bot-${++botCounter}`, name, team, side, world, pos);
    this.combatant.isBot = true;
    this.world = world;
    this.difficulty = difficulty;
    this.rig = new CharacterRig(team, side, name, materials);
    this.rig.group.position.set(pos.x, pos.y, pos.z);
    scene.add(this.rig.group);
    this.lastPos = { ...pos };
  }

  resetForRound(pos: Vec3, side: Side, buy: boolean, money: number) {
    this.combatant.setSide(side);
    this.rig.setTeam(this.combatant.team, side);
    this.combatant.respawn(pos, true);
    this.combatant.money = money;
    this.intent = 'none';
    this.path = [];
    this.pathIdx = 0;
    this.target = null;
    this.repathTimer = 0;
    if (buy) this.buyWeapons();
    this.rig.group.visible = true;
    this.rig.group.rotation.set(0, 0, 0);
    this.rig.group.position.set(pos.x, pos.y, pos.z);
  }

  buyWeapons() {
    const c = this.combatant;
    const budget = c.money;
    c.loadout = ['pistol', 'knife'];
    c.weapon = 'pistol';
    if (budget >= 2700 && Math.random() > 0.25) {
      c.money -= WEAPONS.rifle.price;
      c.giveWeapon('rifle');
      c.weapon = 'rifle';
    } else if (budget >= 1500) {
      c.money -= WEAPONS.smg.price;
      c.giveWeapon('smg');
      c.weapon = 'smg';
    } else if (budget >= 1100 && Math.random() > 0.5) {
      c.money -= WEAPONS.shotgun.price;
      c.giveWeapon('shotgun');
      c.weapon = 'shotgun';
    } else if (budget >= 4200 && Math.random() > 0.8) {
      c.money -= WEAPONS.sniper.price;
      c.giveWeapon('sniper');
      c.weapon = 'sniper';
    }
    if (c.money >= 650) {
      c.money -= 650;
      c.armor = 100;
    }
    if (c.side === 'defenders' && c.money >= 400) {
      c.money -= 400;
      c.hasKit = true;
    }
    if (c.money >= 300) {
      c.money -= 300;
      c.giveWeapon('grenade');
    }
    c.resetAmmo();
    c.weapon = c.loadout.includes('rifle') ? 'rifle' : c.loadout.includes('smg') ? 'smg' : c.loadout.includes('shotgun') ? 'shotgun' : c.loadout.includes('sniper') ? 'sniper' : 'pistol';
  }

  private hasLOS(a: Vec3, b: Vec3): boolean {
    return this.world.lineOfSight(a, b);
  }

  private eye(): Vec3 {
    return this.combatant.eyePos();
  }

  private findTarget(ctx: BotContext): Combatant | null {
    let best: Combatant | null = null;
    let bestScore = Infinity;
    const eye = this.eye();
    for (const e of ctx.enemies) {
      if (!e.alive) continue;
      const d = vdist(eye, e.eyePos());
      if (d > 90) continue;
      const dir = vnorm({ x: e.eyePos().x - eye.x, y: e.eyePos().y - eye.y, z: e.eyePos().z - eye.z });
      if (this.hasLOS(eye, { x: e.pos.x, y: e.pos.y + e.eyeHeight() * 0.72, z: e.pos.z })) {
        if (ctx.fx.smokeBlocks(eye, { x: e.pos.x, y: e.pos.y + 1.2, z: e.pos.z })) continue;
        void dir;
        const score = d + (e.isLocal ? -2 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = e;
        }
      }
    }
    return best;
  }

  private aimAt(target: Combatant, ctx: BotContext, dt: number): boolean {
    const eye = this.eye();
    const aim = { x: target.pos.x, y: target.pos.y + 1.25, z: target.pos.z };
    const d = vdist(eye, aim);
    const wantedYaw = Math.atan2(-(aim.x - eye.x), -(aim.z - eye.z));
    const flat = Math.hypot(aim.x - eye.x, aim.z - eye.z);
    const wantedPitch = Math.atan2(aim.y - eye.y, flat);
    let dy = wantedYaw - this.combatant.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const turn = (5.2 + this.difficulty * 1.4) * dt;
    this.combatant.yaw += clamp(dy, -turn, turn);
    const dp = wantedPitch - this.combatant.pitch;
    this.combatant.pitch += clamp(dp, -turn, turn);
    return Math.abs(dy) < 0.08 && Math.abs(dp) < 0.12 && d < 90;
  }

  private shoot(target: Combatant, ctx: BotContext, dt: number) {
    const def = WEAPONS[this.combatant.weapon];
    if (!def || this.reloadTimer > 0) return;
    const ammo = this.combatant.ammo.get(this.combatant.weapon);
    if (ammo && ammo.mag <= 0) {
      this.reloadTimer = def.reloadTime;
      ammo.mag = def.magSize;
      return;
    }
    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;
    if (this.burstPause > 0) {
      this.burstPause -= dt;
      return;
    }
    const eye = this.eye();
    const dist = vdist(eye, target.eyePos());
    const moving = Math.hypot(this.combatant.vel.x, this.combatant.vel.z);
    const baseError = (0.035 + moving * 0.004 + dist * 0.00045) / Math.max(0.6, this.difficulty);
    const aimY = target.pos.y + (Math.random() < 0.16 ? 1.55 : 1.15 + Math.random() * 0.35);
    const targetPos = {
      x: target.pos.x + (Math.random() - 0.5) * baseError * dist,
      y: aimY + (Math.random() - 0.5) * baseError * dist,
      z: target.pos.z + (Math.random() - 0.5) * baseError * dist,
    };
    const dir = vnorm({ x: targetPos.x - eye.x, y: targetPos.y - eye.y, z: targetPos.z - eye.z });
    ctx.onShoot(this.combatant, eye, dir, def.id);
    if (ammo && this.combatant.weapon !== 'knife') ammo.mag--;
    this.fireTimer = 60 / def.rpm;
    this.burst += 1;
    if (this.burst > 4 + Math.floor(Math.random() * 4) || def.id === 'sniper') {
      this.burst = 0;
      this.burstPause = def.id === 'sniper' ? 0.9 : 0.25 + Math.random() * 0.35;
    }
  }

  private moveToward(goal: Vec3, dt: number, run = true): void {
    const c = this.combatant;
    this.repathTimer -= dt;
    const direct = vdist(c.pos, goal);
    if (this.repathTimer <= 0) {
      this.repathTimer = 1.6 + Math.random() * 0.8;
      const path = this.world.findPath(c.pos, goal);
      this.path = path;
      this.pathIdx = 0;
    }
    let steer = goal;
    if (direct > 6 && this.path.length > 0) {
      while (this.pathIdx < this.path.length) {
        const node = this.world.nav.nodes[this.path[this.pathIdx]];
        if (Math.hypot(node.x - c.pos.x, node.z - c.pos.z) < 1.4) this.pathIdx++;
        else break;
      }
      if (this.pathIdx < this.path.length) {
        const node = this.world.nav.nodes[this.path[this.pathIdx]];
        steer = { x: node.x, y: 0, z: node.z };
      }
    }
    const dx = steer.x - c.pos.x;
    const dz = steer.z - c.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.4) {
      c.vel.x *= 0.6;
      c.vel.z *= 0.6;
      return;
    }
    if (dist > 2.5) {
      const wantYaw = Math.atan2(-dx, -dz);
      let dy = wantYaw - c.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      c.yaw += clamp(dy, -6 * dt, 6 * dt);
    }
    const fx = -Math.sin(c.yaw);
    const fz = -Math.cos(c.yaw);
    const rx = Math.cos(c.yaw);
    const rz = -Math.sin(c.yaw);
    const nx = dx / (dist || 1);
    const nz = dz / (dist || 1);
    const input: MoveInput = {
      forward: nx * fx + nz * fz,
      strafe: nx * rx + nz * rz,
      wishJump: this.wishJump,
      crouch: false,
      walk: !run,
    };
    this.wishJump = false;
    c.physics(dt, input);

    const moved = vdist(c.pos, this.lastPos);
    if (moved < 0.01 && dist > 1.2) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.55) {
        this.wishJump = true;
        this.stuckTimer = 0;
        this.repathTimer = 0;
      }
    } else this.stuckTimer = 0;
    this.lastPos = { ...c.pos };
  }

  private pickGoal(ctx: BotContext): Vec3 {
    const c = this.combatant;
    const sites = ctx.world.map.sites;
    const site = sites.find((s) => s.id === this.siteGoal) ?? sites[0];
    let goal = v3(site.x, 0, site.z);

    if (ctx.bomb.state === 'planted') {
      const bombPos = ctx.bomb.pos ?? goal;
      if (c.side === 'defenders') return { ...bombPos };
      const dir = vnorm({ x: c.pos.x - bombPos.x, y: 0, z: c.pos.z - bombPos.z });
      return { x: bombPos.x + dir.x * 7, y: 0, z: bombPos.z + dir.z * 7 };
    }
    if (c.side === 'defenders') {
      if (this.holdPos) return { ...this.holdPos };
      const node = ctx.world.nav.nodes.find((n) => n.site === this.siteGoal);
      return node ? v3(node.x, 0, node.z) : goal;
    }
    if (c.hasBomb) return goal;
    // escort carrier
    const carrier = ctx.allies.find((a) => a.alive && a.hasBomb);
    if (carrier && vdist(c.pos, carrier.pos) > 6) {
      return { ...carrier.pos };
    }
    if (ctx.bomb.state === 'dropped' && ctx.bomb.pos && c.alive) {
      return { ...ctx.bomb.pos };
    }
    return goal;
  }

  update(dt: number, ctx: BotContext): void {
    const c = this.combatant;
    this.reloadTimer = Math.max(0, this.reloadTimer - dt);
    this.rig.group.position.set(c.pos.x, c.pos.y, c.pos.z);
    this.rig.group.rotation.y = c.yaw;
    this.rig.setWeapon(c.weapon);
    if (!c.alive) {
      this.intent = 'none';
      this.rig.update(dt, { speed: 0, crouch: false, alive: false, firing: false, reloading: false });
      return;
    }
    this.rig.setTagVisible(this.sameSideAsLocal(ctx));

    if (ctx.phase === 'freeze' || ctx.phase === 'roundEnd' || ctx.phase === 'matchEnd') {
      this.combatant.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: true });
      this.rig.update(dt, {
        speed: 0,
        crouch: false,
        alive: true,
        firing: false,
        reloading: false,
      });
      return;
    }

    const enemy = this.findTarget(ctx);
    if (enemy) {
      if (this.seenTimer === 0) this.reaction = 0.22 + Math.random() * 0.28;
      this.seenTimer = 0.8;
      this.target = enemy;
    } else {
      this.seenTimer -= dt;
      if (this.seenTimer <= 0) this.target = null;
    }

    this.reaction = Math.max(0, this.reaction - dt);
    this.fireTimer = Math.max(0, this.fireTimer - dt);

    const phaseActive = ctx.phase === 'live' || ctx.phase === 'waiting';
    this.intent = 'none';

    if (this.target && this.target.alive && this.reaction <= 0 && phaseActive) {
      const t = this.target;
      const aimed = this.aimAt(t, ctx, dt);
      const dist = vdist(c.pos, t.pos);
      if (dist > 2.8 && dist < 45) {
        // strafe while fighting
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          this.strafe = Math.random() < 0.5 ? -1 : 1;
          this.strafeTimer = 0.7 + Math.random() * 0.9;
        }
        const fx = -Math.sin(c.yaw);
        const fz = -Math.cos(c.yaw);
        const rx = Math.cos(c.yaw);
        const rz = -Math.sin(c.yaw);
        c.physics(dt, {
          forward: 0,
          strafe: this.strafe * 0.72,
          wishJump: false,
          crouch: false,
          walk: false,
        });
        void fx;
        void fz;
        void rx;
        void rz;
      } else {
        c.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
      }
      this.lastPos = { ...c.pos };
      if (aimed) this.shoot(t, ctx, dt);
    } else {
      const goal = this.pickGoal(ctx);
      const site = ctx.world.siteAt(c.pos.x, c.pos.z);
      const bomb = ctx.bomb;
      if (
        c.side === 'attackers' &&
        c.hasBomb &&
        site &&
        site === this.siteGoal &&
        bomb.state === 'carried'
      ) {
        c.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
        this.intent = 'plant';
      } else if (
        c.side === 'defenders' &&
        bomb.state === 'planted' &&
        bomb.pos &&
        vdist(c.pos, bomb.pos) < 1.6
      ) {
        c.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
        this.intent = 'defuse';
      } else {
        const loot = ctx.bomb.state === 'dropped' && ctx.bomb.pos && c.side === 'attackers' ? ctx.bomb.pos : null;
        this.moveToward(loot ?? goal, dt);
      }
    }

    this.rig.update(dt, {
      speed: Math.hypot(c.vel.x, c.vel.z),
      crouch: c.crouching,
      alive: c.alive,
      firing: this.fireTimer > 60 / 600 && this.target != null,
      reloading: this.reloadTimer > 0,
    });
    if (this.debugTimer > 0) this.debugTimer -= dt;
  }

  private sameSideAsLocal(ctx: BotContext): boolean {
    const local = ctx.enemies.find((e) => e.isLocal) ?? ctx.allies.find((a) => a.isLocal);
    return local ? local.side === this.combatant.side : false;
  }

  hit(damage: number, headshot: boolean, attacker: string): boolean {
    const res = this.combatant.takeDamage(damage, headshot, 0.7);
    this.rig.hitFlash();
    return res.died;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.rig.group);
    this.rig.dispose();
  }
}



function botName(): string {
  return BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
}

// ======================================================================
// src/game/session.ts
// ======================================================================


interface SessionRow {
  name: string;
  team: Team;
  kills: number;
  deaths: number;
  alive: boolean;
  isLocal: boolean;
  money: number;
}



interface SessionBuyResult {
  ok: boolean;
  message: string;
}



/**
 * Contract shared by the offline match director and the online server client so
 * the renderer, input loop, HUD and buy panel do not care which one is running.
 */
interface GameSession {
  readonly mode: GameMode;
  readonly config: ModeConfig;
  readonly player: LocalPlayer;
  readonly phase: MatchPhase;
  readonly weaponsEnabled: boolean;
  readonly canBuyNow: boolean;
  readonly displayTimer: number;
  readonly objectivePrompt: string;
  readonly aliveCounts: { a: number; b: number };
  readonly localRespawnIn: number;
  readonly plant: number;
  readonly defuse: number;
  readonly bombPlanted: boolean;
  readonly round: number;
  readonly scoreA: number;
  readonly scoreB: number;
  readonly scoreRows: SessionRow[];

  update(dt: number, frame: InputFrame, now: number): void;
  resolveShot(shooter: Combatant, origin: Vec3, dir: Vec3, weapon: WeaponId): void;
  throwUtility(kind: 'grenade' | 'smoke', origin: Vec3, dir: Vec3): void;
  requestReload(): void;
  buy(item: WeaponId | 'armor' | 'kit'): SessionBuyResult;
  dispose(): void;
}

// ======================================================================
// src/game/localMatch.ts
// ======================================================================


interface KillFeedEntry {
  killerName: string;
  victimName: string;
  weapon: WeaponId;
  headshot: boolean;
  killerTeam: Team;
  victimTeam: Team;
  killerIsLocal: boolean;
  victimIsLocal: boolean;
}



interface MatchCallbacks {
  onKill(entry: KillFeedEntry): void;
  onHitmarker(headshot: boolean, killed: boolean): void;
  onDamaged(amount: number, from: Vec3): void;
  onRoundEnd(winner: Team | null, reason: string, scoreA: number, scoreB: number): void;
  onMatchEnd(winner: Team | null, scoreA: number, scoreB: number): void;
  onFeed(text: string): void;
  onBombEvent(kind: 'planted' | 'defused' | 'exploded' | 'dropped', site?: 'A' | 'B'): void;
  onPhaseChange(phase: MatchPhase): void;
  onLoadoutChanged(): void;
  onBeep(urgent: boolean): void;
}



interface Thrown {
  kind: 'grenade' | 'smoke';
  mesh: THREE.Mesh;
  pos: Vec3;
  vel: Vec3;
  fuse: number;
  resting: boolean;
}



interface RespawnTicket {
  combatant: Combatant;
  at: number;
  full: boolean;
}



interface BuyItemResult {
  ok: boolean;
  message: string;
}



class LocalMatch implements GameSession {
  readonly mode: GameMode;
  readonly config: ModeConfig;
  readonly clock: MatchClock;
  readonly bomb: Bomb;
  readonly player: LocalPlayer;
  readonly combatants: Combatant[] = [];
  readonly bots: Bot[] = [];

  attackTeam: Team = 'A';
  defendTeam: Team = 'B';

  private world: World;
  private scene: THREE.Scene;
  private fx: FxManager;
  private audio: AudioManager;
  private callbacks: MatchCallbacks;
  private settings: GameSettings;
  private materials: MaterialSet;

  private thrown: Thrown[] = [];
  private respawns: RespawnTicket[] = [];
  private lossStreak: Record<Team, number> = { A: 0, B: 0 };
  private notifiedRound = -1;
  private notifiedMatch = false;
  private beepTimer = 0;
  private plantProgress = 0;
  private defuseProgress = 0;
  private plantSource: string | null = null;
  private defuseSource: string | null = null;
  private lastPhase: MatchPhase = 'waiting';
  private practiceBuy = false;
  private timeSec = 0;
  private lastGunSound = 0;

  constructor(opts: {
    mode: GameMode;
    world: World;
    scene: THREE.Scene;
    materials: MaterialSet;
    fx: FxManager;
    audio: AudioManager;
    player: LocalPlayer;
    settings: GameSettings;
    callbacks: MatchCallbacks;
  }) {
    this.mode = opts.mode;
    this.config = { ...MODE_CONFIGS[opts.mode === 'custom' ? 'defusal' : opts.mode] };
    this.world = opts.world;
    this.scene = opts.scene;
    this.fx = opts.fx;
    this.audio = opts.audio;
    this.player = opts.player;
    this.settings = opts.settings;
    this.callbacks = opts.callbacks;
    this.materials = opts.materials;
    this.clock = new MatchClock(this.config);
    this.bomb = new Bomb(opts.scene);

    this.player.id = 'local';
    this.player.isLocal = true;
    this.player.team = 'A';
    this.player.setSide('attackers');
    this.combatants.push(this.player);

    this.spawnBots();
    this.clock.startMatch();
    this.beginRound(true);
    this.lastPhase = this.clock.phase;
    this.audio.startAmbient(0.9);
  }

  private spawnBots() {
    const m = this.mode;
    const counts =
      m === 'defusal' ? { allies: 4, enemies: 5 } : m === 'tdm' ? { allies: 3, enemies: 4 } : m === 'ffa' ? { allies: 0, enemies: 7 } : { allies: 0, enemies: 6 };
    const spawns = this.world.map.spawns;
    const make = (team: Team, side: Side, index: number, spawnPool: { x: number; z: number }[], practice = false) => {
      let pos = spawnPool[index % spawnPool.length] ?? spawnPool[0];
      if (practice) {
        const node = this.world.map.nav[Math.floor(Math.random() * this.world.map.nav.length)];
        pos = { x: node.x, z: node.z };
      }
      const name = botName();
      const bot = new Bot(name, team, side, this.world, v3(pos.x, 0.1, pos.z), this.scene, this.materials, m === 'practice' ? 0.85 : 1.15);
      bot.combatant.money = m === 'defusal' ? ECONOMY.startMoney : 16000;
      bot.rig.setTagVisible(false);
      this.bots.push(bot);
      this.combatants.push(bot.combatant);
      return bot;
    };
    for (let i = 0; i < counts.allies; i++) {
      make('A', 'attackers', i + 1, spawns.attackers, m === 'practice');
    }
    for (let i = 0; i < counts.enemies; i++) {
      const team: Team = m === 'ffa' ? (i % 2 === 0 ? 'B' : 'A') : 'B';
      const side: Side = m === 'ffa' ? (i % 2 === 0 ? 'defenders' : 'attackers') : m === 'practice' ? 'defenders' : 'defenders';
      make(team, side, i + 1, m === 'practice' ? spawns.attackers : spawns.defenders, m === 'practice');
    }
  }

  private teamSide(team: Team): Side {
    return team === this.attackTeam ? 'attackers' : 'defenders';
  }

  private spawnFor(team: Team, index: number): Vec3 {
    const side = this.teamSide(team);
    const pool = this.world.map.spawns[side];
    const p = pool[index % pool.length] ?? pool[0];
    return v3(p.x, 0.1, p.z);
  }

  private get isDefusal(): boolean {
    return this.mode === 'defusal' || this.mode === 'custom';
  }

  private get isRespawnMode(): boolean {
    return this.mode === 'tdm' || this.mode === 'ffa' || this.mode === 'practice';
  }

  beginRound(first = false) {
    if (this.clock.phase === 'matchEnd') return;
    this.plantProgress = 0;
    this.defuseProgress = 0;
    this.plantSource = null;
    this.defuseSource = null;
    this.practiceBuy = false;

    const survivedLocal = !first && this.isDefusal && this.player.alive;
    const localSide = this.teamSide(this.player.team);
    this.player.setSide(localSide);
    const localSpawn = this.spawnFor(this.player.team, 0);
    this.player.respawn(localSpawn, !survivedLocal);
    this.player.resetAmmo();
    if (this.isDefusal) {
      if (survivedLocal) this.player.weapon = this.player.loadout.find((w) => WEAPONS[w]?.slot === 'primary') ?? 'pistol';
      else this.player.weapon = 'pistol';
      if (this.player.money <= 0 && first) this.player.money = ECONOMY.startMoney;
    } else {
      this.player.money = 16000;
      if (!this.player.loadout.includes('rifle')) this.player.giveWeapon('rifle');
      this.player.weapon = 'rifle';
      this.player.armor = 100;
    }

    let allyIdx = 1;
    let enemyIdx = 1;
    for (const bot of this.bots) {
      const side = this.teamSide(bot.combatant.team);
      bot.combatant.setSide(side);
      bot.rig.setTeam(bot.combatant.team, side);
      const idx = side === 'attackers' ? allyIdx++ : enemyIdx++;
      const spawn = this.mode === 'practice' ? this.randomNav() : this.spawnFor(bot.combatant.team, idx);
      if (this.isDefusal) {
        bot.resetForRound(spawn, side, true, bot.combatant.money);
      } else {
        bot.combatant.respawn(spawn, true);
        bot.combatant.money = 16000;
        bot.buyWeapons();
      }
      this.assignBotGoals(bot);
      bot.rig.group.visible = true;
    }

    if (this.isDefusal) {
      this.assignBombCarrier();
    } else {
      this.bomb.state.state = 'carried';
      this.bomb.state.carrierId = null;
    }

    this.callbacks.onLoadoutChanged();
    this.callbacks.onPhaseChange(this.clock.phase);
    if (this.clock.phase === 'freeze' || this.mode !== 'defusal') {
      this.audio.play('roundStart');
    }
  }

  private randomNav(): Vec3 {
    const n = this.world.map.nav[Math.floor(Math.random() * this.world.map.nav.length)];
    return v3(n.x, 0.1, n.z);
  }

  private assignBotGoals(bot: Bot) {
    if (bot.combatant.side === 'attackers') {
      bot.siteGoal = Math.random() < 0.5 ? 'A' : 'B';
      bot.holdPos = null;
    } else {
      bot.siteGoal = Math.random() < 0.5 ? 'A' : 'B';
      const nodes = this.world.map.nav.filter((n) => n.site === bot.siteGoal);
      const node = nodes[Math.floor(Math.random() * Math.max(1, nodes.length))];
      bot.holdPos = node ? v3(node.x, 0, node.z) : null;
    }
  }

  private assignBombCarrier() {
    const attackers = this.combatants.filter((c) => c.side === 'attackers');
    for (const c of this.combatants) c.hasBomb = false;
    if (!attackers.length) return;
    const candidates = attackers.filter((c) => c.alive);
    if (!candidates.length) return;
    const carrier = candidates[Math.floor(Math.random() * candidates.length)];
    carrier.hasBomb = true;
    this.bomb.reset(carrier.id);
  }

  private swapSides() {
    const t = this.attackTeam;
    this.attackTeam = this.defendTeam;
    this.defendTeam = t;
    this.lossStreak = { A: 0, B: 0 };
    this.player.setSide(this.teamSide(this.player.team));
    for (const bot of this.bots) {
      const side = this.teamSide(bot.combatant.team);
      bot.combatant.setSide(side);
      bot.rig.setTeam(bot.combatant.team, side);
    }
    this.callbacks.onFeed('Halftime — teams have switched sides');
  }

  update(dt: number, frame: InputFrame, now: number): void {
    this.timeSec += dt;
    this.bomb.update(dt, now);
    const before = this.clock.phase;
    const events = this.clock.tick(dt, {
      planted: this.bomb.state.state === 'planted',
      exploded: false,
      defused: false,
    });
    for (const ev of events) {
      if (ev.type === 'freezeEnd') {
        this.audio.play('roundStart');
        this.callbacks.onFeed('Round live — go');
      }
      if (ev.type === 'matchEnd') {
        this.emitMatchEnd();
      }
    }
    if (before !== this.clock.phase) {
      this.lastPhase = before;
      this.callbacks.onPhaseChange(this.clock.phase);
      if (this.clock.phase === 'roundEnd' && this.notifiedRound !== this.clock.round) {
        const last = this.clock.history[this.clock.history.length - 1];
        if (last && last.round === this.clock.round) this.notifyRoundEnd(last.winner, last.reason);
      }
    }

    if (this.clock.phase === 'roundEnd') {
      this.clock.timer -= dt;
      this.updateBots(dt, now);
      this.player.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
      if (this.clock.timer <= 0) this.advanceRound();
      return;
    }
    if (this.clock.phase === 'matchEnd') {
      this.player.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
      return;
    }
    if (this.clock.phase === 'freeze') {
      this.player.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: frame.crouch, walk: true });
      this.updateBots(dt, now);
      return;
    }

    // live gameplay
    const moveInput = {
      forward: this.player.alive ? frame.forward : 0,
      strafe: this.player.alive ? frame.strafe : 0,
      wishJump: this.player.alive && frame.wishJump,
      crouch: this.player.alive && frame.crouch,
      walk: frame.walk,
    };
    this.player.physics(dt, moveInput);
    this.updateBots(dt, now);
    this.updateThrown(dt);
    this.updateObjective(dt, frame);
    this.updateRespawns(dt, now);

    if (this.isDefusal) this.checkRoundEnd();
    else this.checkDeathmatch();
  }

  private updateBots(dt: number, now: number) {
    const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.player.rig.camera.quaternion);
    for (const bot of this.bots) {
      const allies: Combatant[] = [];
      const enemies: Combatant[] = [];
      for (const c of this.combatants) {
        if (c === bot.combatant) continue;
        if (this.mode === 'ffa') enemies.push(c);
        else if (c.team === bot.combatant.team) allies.push(c);
        else enemies.push(c);
      }
      bot.update(dt, {
        now,
        phase: this.clock.phase,
        world: this.world,
        fx: this.fx,
        audio: this.audio,
        listenerPos: this.player.eyePos(),
        listenerRight: v3(cameraRight.x, cameraRight.y, cameraRight.z),
        enemies,
        allies,
        bomb: this.bomb.state,
        round: this.clock.round,
        onShoot: (shooter, origin, dir, weapon) => this.resolveShot(shooter, origin, dir, weapon),
      });
    }
  }

  private updateObjective(dt: number, frame: InputFrame) {
    if (!this.isDefusal || this.clock.phase !== 'live') return;
    // --- planting ---
    if (this.bomb.state.state === 'carried') {
      let planter: Combatant | null = null;
      if (
        this.player.alive &&
        this.player.hasBomb &&
        this.player.side === 'attackers' &&
        frame.use &&
        this.world.siteAt(this.player.pos.x, this.player.pos.z)
      ) {
        planter = this.player;
      } else {
        const bot = this.bots.find(
          (b) => b.intent === 'plant' && b.combatant.alive && b.combatant.hasBomb,
        );
        if (bot) planter = bot.combatant;
      }
      if (planter) {
        this.plantProgress = Math.min(1, this.plantProgress + dt / 3.2);
        this.plantSource = planter.id;
        if (this.plantProgress >= 1) {
          const site = this.world.siteAt(planter.pos.x, planter.pos.z) ?? 'A';
          this.plantBomb(planter, site);
        }
      } else {
        this.plantProgress = Math.max(0, this.plantProgress - dt * 2);
        this.plantSource = null;
      }
    }

    // --- picking up dropped bomb ---
    if (this.bomb.state.state === 'dropped' && this.bomb.state.pos) {
      const pos = this.bomb.state.pos;
      for (const c of this.combatants) {
        if (!c.alive || c.side !== 'attackers') continue;
        if (vdist(c.pos, pos) < 1.8) {
          c.hasBomb = true;
          this.bomb.pickup(c.id);
          this.callbacks.onFeed(`${c.name} picked up the device`);
          break;
        }
      }
    }

    // --- defusing ---
    if (this.bomb.state.state === 'planted' && this.bomb.state.pos) {
      let defuser: Combatant | null = null;
      if (
        this.player.alive &&
        this.player.side === 'defenders' &&
        frame.use &&
        vdist(this.player.pos, this.bomb.state.pos) < 2.2
      ) {
        defuser = this.player;
      } else {
        const bot = this.bots.find((b) => b.intent === 'defuse' && b.combatant.alive);
        if (bot) defuser = bot.combatant;
      }
      const rate = defuser ? 1 / (defuser.hasKit ? this.config.defuseKitTime : this.config.defuseTime) : 0;
      if (defuser) {
        if (this.defuseSource !== defuser.id) {
          this.defuseProgress = 0;
          this.defuseSource = defuser.id;
        }
        this.defuseProgress = Math.min(1, this.defuseProgress + dt * rate);
        if (this.defuseProgress >= 1) {
          this.bomb.markDefused(defuser.hasKit);
          this.audio.play('defused');
          defuser.money += ECONOMY.defuseReward;
          this.callbacks.onBombEvent('defused');
          this.callbacks.onFeed(`${defuser.name} defused the device`);
          const winner = this.defendTeam;
          this.finishRound(winner, 'Bomb defused');
        }
      } else {
        this.defuseProgress = Math.max(0, this.defuseProgress - dt * 1.6);
        this.defuseSource = null;
      }

      // bomb countdown
      this.bomb.state.timer -= dt;
      const timer = Math.max(0, this.bomb.state.timer);
      const interval = clamp((timer / this.config.bombTime) * 1.2, 0.12, 1.2);
      this.beepTimer -= dt;
      if (this.beepTimer <= 0) {
        this.beepTimer = interval;
        this.audio.play('beep');
        this.callbacks.onBeep(interval < 0.3);
      }
      if (timer <= 0) {
        this.bomb.explosionFx(this.fx);
        this.audio.play('explosion');
        this.callbacks.onBombEvent('exploded');
        this.applyExplosion(this.bomb.state.pos!, 20, 128);
        this.finishRound(this.attackTeam, 'Target destroyed');
      }
    }
  }

  private plantBomb(source: Combatant, site: 'A' | 'B') {
    const pos = { x: source.pos.x, y: source.pos.y, z: source.pos.z };
    source.hasBomb = false;
    this.bomb.plant(pos, site, this.config.bombTime);
    source.money += ECONOMY.plantReward;
    this.plantProgress = 1;
    this.audio.play('planted');
    this.callbacks.onBombEvent('planted', site);
    this.callbacks.onFeed(`${source.name} planted the device at ${site}`);
    this.beepTimer = 0;
  }

  private applyExplosion(at: Vec3, radius: number, maxDamage: number) {
    for (const c of this.combatants) {
      if (!c.alive) continue;
      const d = vdist(c.pos, at);
      if (d > radius) continue;
      const eye = c.eyePos();
      if (!this.world.lineOfSight(at, eye)) continue;
      const dmg = maxDamage * Math.pow(1 - d / radius, 1.6);
      const res = c.takeDamage(dmg, false, 0.6);
      if (c.isLocal) {
        this.callbacks.onDamaged(res.hpLost, at);
        this.audio.play('damage');
      }
      if (res.died) {
        this.registerKill(null, c, 'grenade', false);
      } else if (c.isBot) {
        this.bots.find((b) => b.combatant === c)?.rig.hitFlash();
      }
    }
    this.callbacks.onFeed('Explosion');
  }

  private updateThrown(dt: number) {
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const t = this.thrown[i];
      t.fuse -= dt;
      if (!t.resting) {
        t.vel.y -= 15 * dt;
        const next = vadd(t.pos, vmul(t.vel, dt));
        const step = vsub(next, t.pos);
        const len = Math.hypot(step.x, step.y, step.z);
        if (len > 0.001) {
          const dir = vmul(step, 1 / len);
          const hit = this.world.raycast(t.pos, dir, len + 0.15);
          if (hit) {
            t.pos = vadd(hit.point, vmul(hit.normal, 0.1));
            t.vel = vnorm({ x: hit.normal.x * 3, y: Math.abs(t.vel.y) * 0.28, z: hit.normal.z * 3 });
            if (t.kind === 'smoke') t.vel.y = Math.max(t.vel.y, 0.4);
          } else {
            t.pos = next;
          }
        }
        if (t.pos.y <= 0.12) {
          t.pos.y = 0.12;
          t.vel.y = Math.abs(t.vel.y) * 0.3;
          t.vel.x *= 0.6;
          t.vel.z *= 0.6;
          if (Math.hypot(t.vel.x, t.vel.z) < 0.4) t.resting = true;
        }
      }
      t.mesh.position.set(t.pos.x, t.pos.y, t.pos.z);
      if (t.fuse <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
        if (t.kind === 'grenade') {
          this.fx.explosion(t.pos);
          const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(this.player.rig.camera.quaternion);
          this.audio.play('explosion', {
            at: t.pos,
            listenerPos: this.player.eyePos(),
            listenerRight: v3(rightV.x, rightV.y, rightV.z),
          });
          this.applyExplosion(t.pos, 9, 98);
        } else {
          this.fx.smoke(t.pos);
          this.audio.play('smoke');
        }
        this.thrown.splice(i, 1);
      }
    }
  }

  throwUtility(kind: 'grenade' | 'smoke', origin: Vec3, dir: Vec3) {
    if (this.clock.phase !== 'live' && this.mode === 'defusal') return;
    const geo = new THREE.SphereGeometry(kind === 'grenade' ? 0.075 : 0.085, 10, 8);
    const mat = new THREE.MeshStandardMaterial({
      color: kind === 'grenade' ? 0x2c3326 : 0x39434a,
      roughness: 0.6,
      metalness: 0.4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const pos = vadd(origin, vmul(dir, 0.5));
    mesh.position.set(pos.x, pos.y, pos.z);
    this.thrown.push({
      kind,
      mesh,
      pos,
      vel: { x: dir.x * 15 + this.player.vel.x * 0.3, y: dir.y * 15 + 2.2, z: dir.z * 15 + this.player.vel.z * 0.3 },
      fuse: kind === 'grenade' ? 2.1 : 1.6,
      resting: false,
    });
    this.audio.play('throw');
  }

  private updateRespawns(dt: number, now: number) {
    if (!this.isRespawnMode) return;
    for (let i = this.respawns.length - 1; i >= 0; i--) {
      const ticket = this.respawns[i];
      if (now >= ticket.at) {
        const side = this.teamSide(ticket.combatant.team);
        const spawn = this.mode === 'practice' ? this.randomNav() : this.spawnFor(ticket.combatant.team, Math.floor(Math.random() * 5));
        ticket.combatant.respawn(spawn, ticket.full);
        if (this.mode === 'practice' || this.mode === 'tdm' || this.mode === 'ffa') {
          if (!ticket.combatant.loadout.includes('rifle')) ticket.combatant.giveWeapon('rifle');
          ticket.combatant.resetAmmo();
          ticket.combatant.armor = 100;
        }
        ticket.combatant.setSide(side);
        if (ticket.combatant.isLocal) {
          this.callbacks.onLoadoutChanged();
        } else {
          const bot = this.bots.find((b) => b.combatant === ticket.combatant);
          if (bot) {
            bot.combatant.yaw = Math.random() * Math.PI * 2;
            bot.rig.group.rotation.set(0, bot.combatant.yaw, 0);
          }
        }
        this.respawns.splice(i, 1);
      }
    }
  }

  private scheduleRespawn(c: Combatant) {
    if (!this.isRespawnMode) return;
    const delay = this.mode === 'practice' ? (c.isLocal ? 1.2 : 2.4) : 3;
    this.respawns.push({ combatant: c, at: this.timeSec + delay, full: false });
  }

  resolveShot(shooter: Combatant, origin: Vec3, dir: Vec3, weaponId: WeaponId): void {
    if (this.clock.phase !== 'live' && this.mode === 'defusal') return;
    const def = WEAPONS[weaponId];
    if (!def) return;
    const listenerPos = this.player.eyePos();
    const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(this.player.rig.camera.quaternion);
    const listenerRight = v3(rightV.x, rightV.y, rightV.z);
    const playSound = !shooter.isLocal || this.timeSec - this.lastGunSound > 0.05;
    if (playSound) {
      const sound: SoundKind = weaponId === 'knife' ? 'knife' : weaponId === 'grenade' ? 'explosion' : weaponId === 'smoke' ? 'click' : weaponId;
      this.audio.play(sound, shooter.isLocal ? undefined : { at: origin, listenerPos, listenerRight });
      if (shooter.isLocal) this.lastGunSound = this.timeSec;
    }
    if (!shooter.isLocal) this.fx.muzzle({ x: origin.x + dir.x * 0.5, y: origin.y, z: origin.z + dir.z * 0.5 });

    const maxDist = def.range;
    const worldHit = this.world.raycast(origin, dir, maxDist);
    let bestT = worldHit ? worldHit.t : Infinity;
    let victim: Combatant | null = null;
    let headshot = false;
    for (const c of this.combatants) {
      if (c === shooter || !c.alive) continue;
      if (this.mode !== 'ffa' && c.team === shooter.team) continue;
      const height = c.crouching ? 1.16 : 1.72;
      const bodyT = rayCapsule(origin, dir, c.pos, height, 0.42, bestT);
      const headY = c.pos.y + (c.crouching ? 0.98 : 1.57);
      const headT = rayCapsule(origin, dir, { x: c.pos.x, y: headY - 0.2, z: c.pos.z }, 0.4, 0.16, bestT);
      const t = Math.min(bodyT ?? Infinity, headT ?? Infinity);
      if (t < bestT) {
        bestT = t;
        victim = c;
        headshot = headT !== null && headT === t;
      }
    }

    const endPoint = { x: origin.x + dir.x * Math.min(bestT, maxDist), y: origin.y + dir.y * Math.min(bestT, maxDist), z: origin.z + dir.z * Math.min(bestT, maxDist) };
    this.fx.tracer(origin, endPoint);
    if (bestT === Infinity) return;

    if (victim) {
      const dmg = def.damage * (headshot ? def.headMult : 1);
      const eye = victim.eyePos();
      this.fx.impact(endPoint, v3(0, 1, 0), 'sand', headshot);
      if (this.mode !== 'ffa' && !this.world.lineOfSight(origin, eye)) {
        // player fired into geometry right in front of the target; still register
      }
      const res = victim.takeDamage(dmg, headshot, def.armorPen);
      if (victim.isBot) {
        const bot = this.bots.find((b) => b.combatant === victim);
        bot?.rig.hitFlash();
        this.fx.impact({ x: victim.pos.x, y: victim.pos.y + 1.2, z: victim.pos.z }, v3(0, 1, 0), 'sand', headshot);
      } else if (victim.isLocal) {
        this.callbacks.onDamaged(res.hpLost, origin);
        this.audio.play('damage');
      }
      if (shooter.isLocal) {
        this.callbacks.onHitmarker(headshot, res.died);
        this.audio.play(headshot ? 'headshot' : 'hit');
      }
      if (res.died) this.registerKill(shooter, victim, weaponId, headshot);
      else if (shooter.isLocal) void 0;
    } else if (worldHit) {
      this.fx.impact(worldHit.point, worldHit.normal, worldHit.surface);
    }
  }

  private registerKill(killer: Combatant | null, victim: Combatant, weapon: WeaponId, headshot: boolean) {
    victim.deaths++;
    if (victim.hasBomb) {
      victim.hasBomb = false;
      this.bomb.drop({ x: victim.pos.x, y: victim.pos.y, z: victim.pos.z });
      this.callbacks.onBombEvent('dropped');
      this.callbacks.onFeed('The device was dropped');
    }
    if (killer) {
      killer.kills++;
      killer.score++;
      if (this.isDefusal) killer.money = Math.min(ECONOMY.maxMoney, killer.money + killMoney(weapon));
      else killer.money = 16000;
      if (killer.isLocal) this.audio.play('kill');
    }
    if (victim.isLocal) {
      this.callbacks.onFeed(`You were eliminated by ${killer?.name ?? 'the blast'}`);
    } else if (killer?.isLocal) {
      this.callbacks.onFeed(`You eliminated ${victim.name}${headshot ? ' — headshot' : ''}`);
    }
    this.callbacks.onKill({
      killerName: killer?.name ?? 'World',
      victimName: victim.name,
      weapon,
      headshot,
      killerTeam: killer?.team ?? 'A',
      victimTeam: victim.team,
      killerIsLocal: !!killer?.isLocal,
      victimIsLocal: victim.isLocal,
    });
    if (this.mode === 'tdm') {
      if (killer?.team === 'A') this.clock.scoreA++;
      else if (killer?.team === 'B') this.clock.scoreB++;
    }
    if (victim.isLocal) this.callbacks.onLoadoutChanged();
    this.scheduleRespawn(victim);
    if (victim.isBot) {
      const bot = this.bots.find((b) => b.combatant === victim);
      if (bot && !this.isRespawnMode) bot.rig.group.visible = true;
    }
  }

  private checkRoundEnd() {
    if (this.clock.phase !== 'live' || this.mode !== 'defusal') return;
    const attackersAlive = this.combatants.filter((c) => c.side === 'attackers' && c.alive).length;
    const defendersAlive = this.combatants.filter((c) => c.side === 'defenders' && c.alive).length;
    if (this.bomb.state.state === 'planted') {
      if (defendersAlive === 0) this.finishRound(this.attackTeam, 'Defenders eliminated');
    } else {
      if (attackersAlive === 0) this.finishRound(this.defendTeam, 'Attackers eliminated');
      else if (defendersAlive === 0) this.finishRound(this.attackTeam, 'Defenders eliminated');
    }
    // clock may have ended the round on time; the update loop reports it via phase transition
  }

  private finishRound(winner: Team | null, reason: string) {
    if (this.clock.phase !== 'live') return;
    this.clock.endRound(winner, reason);
    this.notifyRoundEnd(winner, reason);
  }

  private notifyRoundEnd(winner: Team | null, reason: string) {
    if (this.notifiedRound === this.clock.round) return;
    this.notifiedRound = this.clock.round;
    const losing = winner ? otherTeam(winner) : null;
    for (const c of this.combatants) {
      if (winner && c.team === winner) {
        c.money = Math.min(ECONOMY.maxMoney, c.money + ECONOMY.winReward);
      } else if (losing && c.team === losing) {
        c.money = Math.min(ECONOMY.maxMoney, c.money + lossReward(this.lossStreak[c.team]));
      }
    }
    if (winner) this.lossStreak[otherTeam(winner)]++;
    if (losing && winner) this.lossStreak[winner] = 0;
    const localWon = winner === this.player.team;
    this.audio.play(localWon ? 'roundWin' : 'roundLoss');
    this.callbacks.onFeed(`${winner === this.attackTeam ? 'Attackers' : 'Defenders'} win — ${reason}`);
    this.callbacks.onRoundEnd(winner, reason, this.clock.scoreA, this.clock.scoreB);
    void this.clock.history;
  }

  private advanceRound() {
    this.clock.nextRound(() => this.swapSides());
    if (this.clock.phase === 'matchEnd') {
      this.emitMatchEnd();
      return;
    }
    this.bomb.state.state = 'carried';
    this.beginRound(false);
  }

  private emitMatchEnd() {
    if (this.notifiedMatch) return;
    this.notifiedMatch = true;
    let winner: Team | null;
    let scoreA = this.clock.scoreA;
    let scoreB = this.clock.scoreB;
    if (this.mode === 'ffa') {
      const leader = [...this.combatants].sort((a, b) => b.kills - a.kills)[0];
      winner = leader ? (leader.isLocal ? this.player.team : otherTeam(this.player.team)) : null;
      scoreA = leader?.kills ?? 0;
      scoreB = 0;
    } else {
      winner = scoreA === scoreB ? null : scoreA > scoreB ? 'A' : 'B';
    }
    this.audio.play(winner === this.player.team ? 'matchWin' : 'matchLoss');
    this.callbacks.onMatchEnd(winner, scoreA, scoreB);
    this.callbacks.onPhaseChange('matchEnd');
  }

  private checkDeathmatch() {
    if (this.mode === 'practice') return;
    if (this.clock.phase !== 'live') return;
    if (this.mode === 'tdm') {
      if (this.clock.scoreA >= this.config.scoreLimit || this.clock.scoreB >= this.config.scoreLimit) {
        this.clock.endMatch(this.clock.scoreA >= this.config.scoreLimit ? 'A' : 'B');
        this.emitMatchEnd();
      }
    } else if (this.mode === 'ffa') {
      const leader = [...this.combatants].sort((a, b) => b.kills - a.kills)[0];
      if (leader && leader.kills >= this.config.scoreLimit) {
        this.clock.endMatch(leader.team);
      }
    }
  }

  // ---------- public helpers for HUD / Game ----------

  get phase(): MatchPhase {
    return this.clock.phase;
  }

  get displayTimer(): number {
    if (this.isDefusal) {
      if (this.bomb.state.state === 'planted') return Math.max(0, this.bomb.state.timer);
      return Math.max(0, this.clock.timer);
    }
    return Math.max(0, this.clock.matchTimer);
  }

  get weaponsEnabled(): boolean {
    if (this.clock.phase === 'live' || this.mode === 'practice') return true;
    return false;
  }

  get movementEnabled(): boolean {
    return this.clock.phase === 'live' || this.mode === 'practice';
  }

  get plant(): number {
    return this.plantProgress;
  }

  get defuse(): number {
    return this.defuseProgress;
  }

  get bombPlanted(): boolean {
    return this.bomb.state.state === 'planted';
  }

  get round(): number {
    return this.clock.round;
  }

  get scoreA(): number {
    return this.clock.scoreA;
  }

  get scoreB(): number {
    return this.clock.scoreB;
  }

  get scoreRows(): SessionRow[] {
    return this.combatants.map((c) => ({
      name: c.name,
      team: c.team,
      kills: c.kills,
      deaths: c.deaths,
      alive: c.alive,
      isLocal: c.isLocal,
      money: c.money,
    }));
  }

  requestReload(): void {
    /* weapon system owns offline reload timing; the server owns it online */
  }

  get defuseNeedsKit(): boolean {
    return this.mode === 'defusal' && !this.player.hasKit && this.bomb.state.state === 'planted';
  }

  get localRespawnIn(): number {
    const t = this.respawns.find((r) => r.combatant === this.player);
    return t ? Math.max(0, t.at - this.timeSec) : 0;
  }

  get aliveCounts(): { a: number; b: number } {
    let a = 0;
    let b = 0;
    for (const c of this.combatants) {
      if (!c.alive) continue;
      if (c.team === 'A') a++;
      else b++;
    }
    return { a, b };
  }

  get objectivePrompt(): string {
    if (!this.isDefusal) return '';
    if (this.clock.phase === 'freeze') return 'Buy phase';
    if (this.bomb.state.state === 'planted') {
      return this.player.side === 'defenders' ? 'Defuse the device' : 'Defend the device';
    }
    if (this.player.hasBomb) return 'Carry the device to A or B';
    return this.player.side === 'attackers' ? 'Eliminate defenders / plant the device' : 'Defend A and B';
  }

  get canBuyNow(): boolean {
    if (this.mode === 'practice') return this.player.alive;
    if (!this.player.alive) return false;
    if (this.isDefusal) return this.clock.phase === 'freeze';
    return true;
  }

  buy(item: WeaponId | 'armor' | 'kit'): BuyItemResult {
    if (!this.canBuyNow) return { ok: false, message: 'Cannot buy right now' };
    const p = this.player;
    if (this.mode === 'practice') {
      if (item === 'armor') {
        p.armor = 100;
        return { ok: true, message: 'Kevlar equipped' };
      }
      if (item === 'kit') {
        p.hasKit = true;
        return { ok: true, message: 'Defuse kit equipped' };
      }
      const def = WEAPONS[item];
      if (!def || def.slot === 'melee') return { ok: false, message: 'Invalid item' };
      p.giveWeapon(item);
      p.weapon = item;
      p.resetAmmo();
      this.audio.play('buy');
      this.callbacks.onLoadoutChanged();
      return { ok: true, message: `${def.name} equipped` };
    }
    if (item === 'armor') {
      if (p.armor >= 100) return { ok: false, message: 'Kevlar already equipped' };
      if (p.money < 650) return { ok: false, message: 'Not enough funds' };
      p.money -= 650;
      p.armor = 100;
      this.audio.play('buy');
      return { ok: true, message: 'Kevlar equipped' };
    }
    if (item === 'kit') {
      if (p.side !== 'defenders') return { ok: false, message: 'Defuse kits are defender-only' };
      if (p.hasKit) return { ok: false, message: 'Kit already equipped' };
      if (p.money < 400) return { ok: false, message: 'Not enough funds' };
      p.money -= 400;
      p.hasKit = true;
      this.audio.play('buy');
      return { ok: true, message: 'Defuse kit equipped' };
    }
    const def = WEAPONS[item];
    if (!def || def.slot === 'melee') return { ok: false, message: 'Invalid item' };
    if (p.loadout.includes(item)) return { ok: false, message: 'Already owned' };
    if (p.money < def.price) return { ok: false, message: 'Not enough funds' };
    p.money -= def.price;
    p.giveWeapon(item);
    p.weapon = item;
    p.resetAmmo();
    this.audio.play('buy');
    this.callbacks.onLoadoutChanged();
    return { ok: true, message: `${def.name} acquired` };
  }

  alliesOfLocal(): Combatant[] {
    if (this.mode === 'ffa' || this.mode === 'practice') return [this.player];
    return this.combatants.filter((c) => c.team === this.player.team);
  }

  isAlly(c: Combatant): boolean {
    return this.mode !== 'ffa' && c.team === this.player.team;
  }

  scoreboard(): Combatant[] {
    return [...this.combatants].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }

  dispose() {
    this.bomb.dispose(this.scene);
    for (const bot of this.bots) bot.dispose(this.scene);
    for (const t of this.thrown) {
      this.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
      (t.mesh.material as THREE.Material).dispose();
    }
    this.thrown = [];
    this.audio.stopAmbient();
  }
}

// ======================================================================
// src/game/onlineSession.ts
// ======================================================================


interface OnlineOptions {
  url: string;
  name: string;
  mapId: string;
  code?: string;
}



interface Remote {
  rig: CharacterRig;
  pos: Vec3;
  target: Vec3;
  yaw: number;
  speed: number;
  team: Team;
}



const IDLE_MOVE = { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false };



function socketUrl(raw: string): string {
  const url = raw.trim() || 'ws://localhost:8080';
  if (url.startsWith('ws://') || url.startsWith('wss://')) return url;
  if (url.startsWith('http://')) return `ws://${url.slice(7)}`;
  if (url.startsWith('https://')) return `wss://${url.slice(8)}`;
  return `ws://${url}`;
}



class OnlineSession implements GameSession {
  readonly mode: GameMode = 'defusal';
  readonly config: ModeConfig = MODE_CONFIGS.defusal;
  readonly player: LocalPlayer;

  private world: World;
  private scene: THREE.Scene;
  private materials: MaterialSet;
  private fx: FxManager;
  private audio: AudioManager;
  private callbacks: MatchCallbacks;
  private options: OnlineOptions;
  private socket: WebSocket | null = null;
  private localId = '';
  private latest: MatchSnapshotLike | null = null;
  private roster: PlayerSnapshot[] = [];
  private remotes = new Map<string, Remote>();
  private bomb: Bomb;
  private sendAccum = 0;
  private elapsed = 0;
  private lastPhase: MatchPhase = 'waiting';
  private lastUse = false;
  private lastFireSound = 0;
  private disposed = false;
  private closed = false;

  constructor(opts: {
    online: OnlineOptions;
    world: World;
    scene: THREE.Scene;
    materials: MaterialSet;
    fx: FxManager;
    audio: AudioManager;
    player: LocalPlayer;
    settings: GameSettings;
    callbacks: MatchCallbacks;
  }) {
    this.options = opts.online;
    this.world = opts.world;
    this.scene = opts.scene;
    this.materials = opts.materials;
    this.fx = opts.fx;
    this.audio = opts.audio;
    this.player = opts.player;
    this.callbacks = opts.callbacks;
    this.bomb = new Bomb(opts.scene);
    this.player.team = 'A';
    this.player.setSide('attackers');
    this.audio.startAmbient(0.85);
    this.connect();
  }

  private connect(): void {
    let socket: WebSocket;
    try {
      socket = new WebSocket(socketUrl(this.options.url));
    } catch {
      this.callbacks.onFeed('Invalid game server URL');
      return;
    }
    this.socket = socket;
    const failTimer = window.setTimeout(() => {
      if (!this.localId && !this.disposed) {
        this.closed = true;
        this.callbacks.onFeed('Game server did not respond');
        socket.close();
      }
    }, 6000);

    socket.onopen = () => {
      window.clearTimeout(failTimer);
      const hello = {
        t: 'hello',
        name: this.options.name || 'OPERATIVE',
        mode: 'defusal',
        map: this.options.mapId,
        ...(this.options.code ? { code: this.options.code.toUpperCase(), create: true } : {}),
      };
      socket.send(JSON.stringify(hello));
      this.callbacks.onFeed('Connected · requesting deployment');
    };
    socket.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      this.handle(msg);
    };
    socket.onclose = () => {
      window.clearTimeout(failTimer);
      if (this.disposed || this.closed) return;
      this.closed = true;
      this.callbacks.onFeed('Disconnected from game server');
    };
    socket.onerror = () => {
      window.clearTimeout(failTimer);
      if (this.disposed || this.closed) return;
      this.closed = true;
      this.callbacks.onFeed('Game server unreachable');
    };
  }

  private handle(msg: ServerMessage): void {
    if (msg.t === 'welcome') {
      this.localId = msg.playerId;
      this.player.id = msg.playerId;
      this.callbacks.onFeed(`Deployed · room ${msg.snapshot.room.code}`);
      this.applySnapshot(msg.snapshot, msg.players, true);
      return;
    }
    if (msg.t === 'state') {
      this.applySnapshot(msg.snapshot, msg.players, false);
      return;
    }
    if (msg.t === 'hit') {
      if (msg.victim === this.localId) {
        this.callbacks.onDamaged(msg.damage, v3());
        this.audio.play('damage');
        return;
      }
      this.callbacks.onHitmarker(msg.headshot, msg.hp <= 0);
      this.audio.play(msg.headshot ? 'headshot' : 'hit');
      this.remotes.get(msg.victim)?.rig.hitFlash();
      return;
    }
    if (msg.t === 'killed') {
      const killer = this.roster.find((p) => p.id === msg.killer);
      const victim = this.roster.find((p) => p.id === msg.victim);
      const killerIsLocal = msg.killer === this.localId;
      const victimIsLocal = msg.victim === this.localId;
      this.callbacks.onKill({
        killerName: killer?.name ?? 'WORLD',
        victimName: victim?.name ?? 'OPERATIVE',
        weapon: msg.weapon,
        headshot: msg.headshot,
        killerTeam: killer?.team ?? this.player.team,
        victimTeam: victim?.team ?? this.player.team,
        killerIsLocal,
        victimIsLocal,
      });
      if (killerIsLocal) this.audio.play('kill');
      return;
    }
    if (msg.t === 'roundEnd') {
      this.callbacks.onRoundEnd(msg.winner, msg.reason, msg.scoreA, msg.scoreB);
      this.audio.play('roundStart');
      return;
    }
    if (msg.t === 'matchEnd') {
      this.callbacks.onMatchEnd(msg.winner, msg.scoreA, msg.scoreB);
      return;
    }
    if (msg.t === 'event') {
      if (msg.kind === 'exploded' && this.bomb.state.pos) {
        this.fx.explosion(this.bomb.state.pos);
        this.fx.shake = Math.max(this.fx.shake, 0.7);
        this.audio.play('explosion');
      } else if (msg.kind === 'planted') {
        this.audio.play('planted');
      } else if (msg.kind === 'defused') {
        this.audio.play('defused');
      }
      this.callbacks.onBombEvent(msg.kind, msg.site);
      return;
    }
    if (msg.t === 'error') {
      this.callbacks.onFeed(msg.message);
    }
  }

  private applySnapshot(snap: MatchSnapshotLike, players: PlayerSnapshot[], initial: boolean): void {
    this.latest = snap;
    this.roster = players;

    if (snap.phase !== this.lastPhase) {
      this.lastPhase = snap.phase;
      if (!initial) this.callbacks.onPhaseChange(snap.phase);
      if (snap.phase === 'freeze') this.audio.play('roundStart');
    }

    const local = players.find((p) => p.id === this.localId);
    if (local) this.syncLocal(local, snap.phase, initial);

    this.syncRemotes(players);
    this.syncBomb(snap.bomb);
  }

  private syncLocal(local: PlayerSnapshot, phase: MatchPhase, initial: boolean): void {
    const p = this.player;
    const wasAlive = p.alive;
    p.hp = local.hp;
    p.armor = local.armor;
    p.money = local.money;
    p.kills = local.kills;
    p.deaths = local.deaths;
    p.hasBomb = local.hasBomb;
    p.hasKit = local.hasKit;
    p.alive = local.alive;
    if (local.side !== 'none' && p.side !== local.side) p.setSide(local.side as Side);
    p.team = local.team;

    const loadout = local.loadout ?? p.loadout;
    const sameLoadout =
      loadout.length === p.loadout.length && loadout.every((w, i) => p.loadout[i] === w);
    if (!sameLoadout) {
      p.loadout = [...loadout];
      this.callbacks.onLoadoutChanged();
    }
    if (local.weapon && local.weapon !== p.weapon && p.loadout.includes(local.weapon)) {
      p.weapon = local.weapon;
      this.callbacks.onLoadoutChanged();
    }
    if (p.weapon !== 'knife') {
      let ammo = p.ammo.get(p.weapon);
      if (!ammo) {
        ammo = { mag: local.mag ?? 0, reserve: local.reserve ?? 0 };
        p.ammo.set(p.weapon, ammo);
      } else {
        ammo.mag = local.mag ?? ammo.mag;
        ammo.reserve = local.reserve ?? ammo.reserve;
      }
    }

    const respawned = local.alive && !wasAlive;
    const dist = Math.hypot(local.pos.x - p.pos.x, local.pos.z - p.pos.z);
    if (respawned || initial || dist > 3) {
      p.pos = { ...local.pos };
      p.vel = v3();
    }
    void phase;
  }

  private syncRemotes(players: PlayerSnapshot[]): void {
    const seen = new Set<string>();
    for (const s of players) {
      if (s.id === this.localId) continue;
      seen.add(s.id);
      let r = this.remotes.get(s.id);
      if (!r) {
        const rig = new CharacterRig(s.team, s.side === 'none' ? 'defenders' : s.side, s.name, this.materials);
        rig.group.position.set(s.pos.x, s.pos.y, s.pos.z);
        rig.group.rotation.y = s.yaw;
        rig.setWeapon(s.weapon);
        rig.setTagVisible(s.team === this.player.team);
        this.scene.add(rig.group);
        r = { rig, pos: { ...s.pos }, target: { ...s.pos }, yaw: s.yaw, speed: 0, team: s.team };
        this.remotes.set(s.id, r);
      }
      if (r.team !== s.team) {
        r.team = s.team;
        r.rig.setTeam(s.team, s.side === 'none' ? 'defenders' : s.side);
      }
      r.rig.setTagVisible(s.team === this.player.team);
      r.rig.setWeapon(s.weapon);
      if (r.rig.name !== s.name) r.rig.setName(s.name);
      r.target = { ...s.pos };
      r.yaw = s.yaw;
    }
    for (const [id, r] of this.remotes) {
      if (seen.has(id)) continue;
      this.scene.remove(r.rig.group);
      r.rig.dispose();
      this.remotes.delete(id);
    }
  }

  private syncBomb(bomb: MatchSnapshotLike['bomb']): void {
    if (!bomb) return;
    const b = this.bomb;
    b.state.state = bomb.state;
    b.state.pos = bomb.pos ? { ...bomb.pos } : null;
    b.state.site = bomb.site;
    b.state.timer = bomb.timer;
    b.state.plantProgress = bomb.plantProgress;
    b.state.defuseProgress = bomb.defuseProgress;
    if ((bomb.state === 'dropped' || bomb.state === 'planted') && bomb.pos) {
      b.group.visible = true;
      b.group.position.set(bomb.pos.x, bomb.pos.y + 0.1, bomb.pos.z);
    } else {
      b.group.visible = false;
    }
  }

  private sendInput(frame: InputFrame): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const p = this.player;
    this.socket.send(
      JSON.stringify({
        t: 'input',
        pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
        yaw: p.yaw,
        pitch: p.pitch,
        crouch: p.crouching,
        speed: Math.hypot(p.vel.x, p.vel.z),
        weapon: p.weapon,
        firing: frame.firing,
      }),
    );
  }

  private send(msg: Record<string, unknown>): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(msg));
    return true;
  }

  update(dt: number, frame: InputFrame, now: number): void {
    this.elapsed += dt;
    this.bomb.update(dt, now);
    const phase = this.phase;

    if (phase === 'live' && this.player.alive) {
      this.player.physics(dt, {
        forward: frame.forward,
        strafe: frame.strafe,
        wishJump: frame.wishJump,
        crouch: frame.crouch,
        walk: frame.walk,
      });
    } else if (phase === 'freeze') {
      this.player.physics(dt, { ...IDLE_MOVE, crouch: frame.crouch, walk: true });
    } else if (phase !== 'waiting') {
      this.player.physics(dt, IDLE_MOVE);
    }

    this.sendAccum += dt;
    if (this.sendAccum >= 0.05) {
      this.sendAccum = 0;
      this.sendInput(frame);
    }

    if (frame.use !== this.lastUse) {
      const holding = frame.use;
      this.send({ t: 'plant', holding });
      this.send({ t: 'defuse', holding });
      if (frame.use) this.send({ t: 'pickup' });
      this.lastUse = frame.use;
    }

    this.tickRemotes(dt);
  }

  private tickRemotes(dt: number): void {
    const k = Math.min(1, 14 * dt);
    for (const s of this.roster) {
      const r = this.remotes.get(s.id);
      if (!r) continue;
      const prevX = r.pos.x;
      const prevZ = r.pos.z;
      r.pos.x += (r.target.x - r.pos.x) * k;
      r.pos.y += (r.target.y - r.pos.y) * k;
      r.pos.z += (r.target.z - r.pos.z) * k;
      const moved = Math.hypot(r.pos.x - prevX, r.pos.z - prevZ) / Math.max(dt, 1e-3);
      r.speed += (Math.min(8, moved) - r.speed) * Math.min(1, 10 * dt);
      r.rig.group.position.set(r.pos.x, r.pos.y, r.pos.z);
      r.rig.group.rotation.y = r.yaw;
      r.rig.update(dt, {
        speed: r.speed,
        crouch: s.crouch,
        alive: s.alive,
        firing: false,
        reloading: false,
      });
    }
  }

  get phase(): MatchPhase {
    return this.latest?.phase ?? 'waiting';
  }

  get weaponsEnabled(): boolean {
    return this.phase === 'live' && this.player.alive;
  }

  get canBuyNow(): boolean {
    return this.phase === 'freeze' && this.player.alive;
  }

  get displayTimer(): number {
    return Math.max(0, this.latest?.timer ?? 0);
  }

  get objectivePrompt(): string {
    if (this.phase === 'freeze') return 'Buy phase';
    const b = this.latest?.bomb;
    if (b?.state === 'planted') {
      return this.player.side === 'defenders' ? 'Defuse the device' : 'Defend the device';
    }
    if (this.player.hasBomb) return 'Carry the device to A or B';
    return this.player.side === 'attackers' ? 'Eliminate defenders / plant the device' : 'Defend A and B';
  }

  get aliveCounts(): { a: number; b: number } {
    let a = 0;
    let b = 0;
    for (const p of this.roster) {
      if (!p.alive) continue;
      if (p.team === 'A') a++;
      else b++;
    }
    return { a, b };
  }

  get localRespawnIn(): number {
    return 0;
  }

  get plant(): number {
    return this.latest?.bomb?.plantProgress ?? 0;
  }

  get defuse(): number {
    return this.latest?.bomb?.defuseProgress ?? 0;
  }

  get bombPlanted(): boolean {
    return this.latest?.bomb?.state === 'planted';
  }

  get round(): number {
    return this.latest?.round ?? 0;
  }

  get scoreA(): number {
    return this.latest?.scoreA ?? 0;
  }

  get scoreB(): number {
    return this.latest?.scoreB ?? 0;
  }

  get scoreRows(): SessionRow[] {
    return this.roster.map((p) => ({
      name: p.name,
      team: p.team,
      kills: p.kills,
      deaths: p.deaths,
      alive: p.alive,
      isLocal: p.id === this.localId,
      money: p.money,
    }));
  }

  resolveShot(_shooter: Combatant, origin: Vec3, dir: Vec3, weapon: WeaponId): void {
    this.send({ t: 'fire', origin, dir, weapon });
    const def = WEAPONS[weapon];
    const hit = this.world.raycast(origin, dir, def?.range ?? 120);
    if (hit) {
      this.fx.tracer(origin, hit.point);
      this.fx.impact(hit.point, hit.normal, hit.surface);
    } else {
      const far = {
        x: origin.x + dir.x * (def?.range ?? 120),
        y: origin.y + dir.y * (def?.range ?? 120),
        z: origin.z + dir.z * (def?.range ?? 120),
      };
      this.fx.tracer(origin, far);
    }
    if (this.elapsed - this.lastFireSound > 0.045) {
      this.lastFireSound = this.elapsed;
      this.audio.play(weapon as SoundKind);
    }
  }

  throwUtility(): void {
    this.callbacks.onFeed('Utility is disabled in online rooms');
  }

  requestReload(): void {
    this.send({ t: 'reload' });
  }

  buy(item: WeaponId | 'armor' | 'kit'): SessionBuyResult {
    if (!this.canBuyNow) return { ok: false, message: 'Requisition is closed' };
    if (item === 'armor') {
      if (this.player.armor >= 100) return { ok: false, message: 'Kevlar already equipped' };
      this.send({ t: 'buy', item });
      return { ok: true, message: 'Kevlar requisitioned' };
    }
    if (item === 'kit') {
      if (this.player.side !== 'defenders') return { ok: false, message: 'Defuse kits are defender-only' };
      if (this.player.hasKit) return { ok: false, message: 'Kit already equipped' };
      this.send({ t: 'buy', item });
      return { ok: true, message: 'Defuse kit requisitioned' };
    }
    const def = WEAPONS[item];
    if (!def || def.slot === 'melee' || def.slot === 'utility') return { ok: false, message: 'Item unavailable online' };
    if (this.player.loadout.includes(item)) return { ok: false, message: 'Already owned' };
    this.send({ t: 'buy', item });
    return { ok: true, message: `${def.name} requisitioned` };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.closed = true;
    this.socket?.close();
    this.socket = null;
    for (const r of this.remotes.values()) {
      this.scene.remove(r.rig.group);
      r.rig.dispose();
    }
    this.remotes.clear();
    this.bomb.dispose(this.scene);
    this.audio.stopAmbient();
  }
}



interface MatchSnapshotLike {
  phase: MatchPhase;
  timer: number;
  round: number;
  scoreA: number;
  scoreB: number;
  bomb?: {
    state: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
    pos: Vec3 | null;
    site: 'A' | 'B' | null;
    timer: number;
    plantProgress: number;
    defuseProgress: number;
  };
}

// ======================================================================
// src/backend/supabase.ts
// ======================================================================


const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};


const supabaseUrl = (env.VITE_SUPABASE_URL ?? '').trim();


const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();



function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}



/** Accept a bare Supabase project reference as well as a full URL. */
function normalizeSupabaseUrl(raw: string): string {
  if (!raw || isHttpUrl(raw)) return raw;
  const bare = raw.replace(/\/+$/, '');
  let host = '';
  if (/^[a-z0-9]{15,30}$/i.test(bare)) host = `${bare}.supabase.co`;
  else if (/^[a-z0-9-]+\.supabase\.co$/i.test(bare)) host = bare;
  const candidate = host ? `https://${host}` : '';
  if (!candidate || !isHttpUrl(candidate)) return raw;
  console.warn(`Blacksite: VITE_SUPABASE_URL was not a full URL; using ${candidate}`);
  return candidate;
}


const resolvedSupabaseUrl = normalizeSupabaseUrl(supabaseUrl);



/** Optional backend problems must never stop the offline game from booting. */
let backendConfigError: string | null = null;


if (resolvedSupabaseUrl && supabaseAnonKey && !isHttpUrl(resolvedSupabaseUrl)) {
  backendConfigError = 'VITE_SUPABASE_URL is not a valid http(s) URL, so cloud features are disabled. Offline practice still works.';
}



/** The renderer only ever receives the anon key. Service-role keys stay on the server. */
let supabase: SupabaseClient | null = null;


if (resolvedSupabaseUrl && supabaseAnonKey && !backendConfigError) {
  try {
    supabase = createClient(resolvedSupabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  } catch (error) {
    backendConfigError = 'Supabase could not be initialised, so cloud features are disabled. Offline practice still works.';
    console.error('Blacksite: Supabase initialisation failed; continuing offline.', error);
  }
}


if (backendConfigError) console.warn(`Blacksite: ${backendConfigError}`);


const backendEnabled = supabase !== null;



interface Profile {
  id: string;
  callsign: string;
  avatarColor: string;
  createdAt: string;
}



interface CareerStats {
  matches: number;
  wins: number;
  kills: number;
  deaths: number;
  headshots: number;
  roundsWon: number;
  playSeconds: number;
  bestKills: number;
}



interface MatchSubmission {
  mode: GameMode;
  map: string;
  win: boolean;
  scoreA: number;
  scoreB: number;
  kills: number;
  deaths: number;
  headshots: number;
  durationSeconds: number;
  bestKills: number;
}



interface LeaderRow {
  callsign: string;
  matches: number;
  wins: number;
  kills: number;
  deaths: number;
  kd: number;
}



interface AuthResult {
  ok: boolean;
  message: string;
  user?: User;
  signedIn?: boolean;
  pendingConfirmation?: boolean;
}



function disabled(): AuthResult {
  return {
    ok: false,
    message:
      backendConfigError ??
      'Backend not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
  };
}



async function currentUser(): Promise<User | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}



async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  if (!supabase) return disabled();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const reason = error.message.toLowerCase();
    if (reason.includes('email not confirmed')) {
      return {
        ok: false,
        message: 'This account still needs email confirmation. Open the link Supabase sent you, then sign in again.',
      };
    }
    if (reason.includes('invalid login credentials')) {
      return { ok: false, message: 'Email or password is incorrect.' };
    }
    return { ok: false, message: error.message };
  }
  return { ok: true, message: 'Signed in', user: data.user ?? undefined, signedIn: true };
}



async function signUpWithEmail(email: string, password: string, callsign: string): Promise<AuthResult> {
  if (!supabase) return disabled();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { callsign } },
  });
  if (error) {
    const reason = error.message.toLowerCase();
    if (reason.includes('already registered') || reason.includes('already exists')) {
      return { ok: false, message: 'That email already has an account. Use Sign in instead.' };
    }
    return { ok: false, message: error.message };
  }
  if (data.session) {
    return {
      ok: true,
      message: 'Account created and signed in.',
      user: data.user ?? undefined,
      signedIn: true,
    };
  }
  if (data.user && (data.user.identities?.length ?? 0) === 0) {
    return { ok: false, message: 'That email already has an account. Use Sign in instead.' };
  }
  return {
    ok: true,
    message: 'Account created. Open the confirmation link Supabase emailed you, then sign in.',
    user: data.user ?? undefined,
    pendingConfirmation: true,
  };
}



async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}



async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, callsign, avatar_color, created_at')
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as { id: string; callsign: string; avatar_color: string | null; created_at: string };
  return { id: row.id, callsign: row.callsign, avatarColor: row.avatar_color ?? '#7dffb2', createdAt: row.created_at };
}



async function fetchStats(userId: string): Promise<CareerStats | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('player_stats')
    .select('matches, wins, kills, deaths, headshots, rounds_won, play_seconds, best_kills')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Record<string, number>;
  return {
    matches: r.matches ?? 0,
    wins: r.wins ?? 0,
    kills: r.kills ?? 0,
    deaths: r.deaths ?? 0,
    headshots: r.headshots ?? 0,
    roundsWon: r.rounds_won ?? 0,
    playSeconds: r.play_seconds ?? 0,
    bestKills: r.best_kills ?? 0,
  };
}



function sanitizeCallsign(raw: string, userId: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return cleaned.length >= 2 ? cleaned : `OPERATIVE-${userId.slice(0, 6)}`;
}


/**
 * The signup trigger normally creates the profile and stats rows. If a project
 * has the tables but not the trigger, create the missing rows from the client
 * (RLS allows self-insert) so a fresh account is still usable.
 */
async function ensureProfile(user: User): Promise<Profile | null> {
  if (!supabase) return null;
  const existing = await fetchProfile(user.id);
  if (existing) return existing;

  const meta = (user.user_metadata ?? {}) as { callsign?: string };
  const base = sanitizeCallsign(meta.callsign ?? user.email?.split('@')[0] ?? '', user.id);
  let { error } = await supabase.from('profiles').insert({ id: user.id, callsign: base });
  if (error && (error as { code?: string }).code === '23505') {
    const suffix = `${base.slice(0, 11)}-${user.id.slice(0, 4)}`;
    ({ error } = await supabase.from('profiles').insert({ id: user.id, callsign: suffix }));
  }
  if (error) {
    console.warn('Blacksite: cloud profile could not be created.', error.message);
    return null;
  }

  const { error: statsError } = await supabase.from('player_stats').insert({ user_id: user.id });
  if (statsError && (statsError as { code?: string }).code !== '23505') {
    console.warn('Blacksite: career stats row could not be created.', statsError.message);
  }
  return fetchProfile(user.id);
}


/** Records a finished match for the signed-in player and folds it into career stats. */
async function submitMatch(result: MatchSubmission): Promise<{ ok: boolean; message: string }> {
  if (!supabase) return disabled();
  const user = await currentUser();
  if (!user) return { ok: false, message: 'Sign in to record online matches' };

  const { error: insertError } = await supabase.from('matches').insert({
    user_id: user.id,
    mode: result.mode,
    map: result.map,
    win: result.win,
    score_a: result.scoreA,
    score_b: result.scoreB,
    kills: result.kills,
    deaths: result.deaths,
    headshots: result.headshots,
    duration_seconds: Math.round(result.durationSeconds),
    best_kills: result.bestKills,
  });
  if (insertError) return { ok: false, message: insertError.message };

  const { error: rpcError } = await supabase.rpc('apply_match_stats', {
    p_win: result.win,
    p_kills: result.kills,
    p_deaths: result.deaths,
    p_headshots: result.headshots,
    p_duration: Math.round(result.durationSeconds),
    p_best_kills: result.bestKills,
  });
  if (rpcError) return { ok: false, message: rpcError.message };
  return { ok: true, message: 'Match synced' };
}



async function fetchLeaderboard(limit = 25): Promise<LeaderRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('leaderboard')
    .select('callsign, matches, wins, kills, deaths, kd')
    .order('kd', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return (data as unknown as LeaderRow[]).map((r) => ({
    callsign: r.callsign,
    matches: Number(r.matches) || 0,
    wins: Number(r.wins) || 0,
    kills: Number(r.kills) || 0,
    deaths: Number(r.deaths) || 0,
    kd: Number(r.kd) || 0,
  }));
}

// ======================================================================
// src/ui/ui.ts
// ======================================================================


interface ScoreRow {
  name: string;
  team: Team;
  kills: number;
  deaths: number;
  alive: boolean;
  isLocal: boolean;
  money: number;
}



interface HudState {
  hp: number;
  armor: number;
  mag: number;
  reserve: number;
  weaponName: string;
  weaponSlot: string;
  money: number;
  timer: number;
  phase: MatchPhase;
  scoreA: number;
  scoreB: number;
  round: number;
  objective: string;
  bombPlanted: boolean;
  plantProgress: number;
  defuseProgress: number;
  alive: boolean;
  respawnIn: number;
  fps: number;
  modeLabel: string;
  scoped: boolean;
  team: Team;
  aliveA: number;
  aliveB: number;
  canBuy: boolean;
  side: 'attackers' | 'defenders';
  hasKit: boolean;
  hasBomb: boolean;
  scoreboardVisible: boolean;
  rows: ScoreRow[];
}



interface UICallbacks {
  onDeploy(mode: GameMode, mapId: string): void;
  onRestart(): void;
  onResume(): void;
  onQuit(): void;
  onSettingsChange(settings: GameSettings): void;
  onBuy(item: WeaponId | 'armor' | 'kit'): void;
  onCloseBuy(): void;
  onConnect(url: string): void;
}



const MODES: { id: GameMode; name: string; blurb: string; tag: string }[] = [
  { id: 'defusal', name: 'Bomb Defusal', blurb: '5v5 objective rounds. Plant or defuse to win.', tag: 'RANKED RULESET' },
  { id: 'tdm', name: 'Team Deathmatch', blurb: 'First team to 40 eliminations.', tag: 'CASUAL' },
  { id: 'ffa', name: 'Free For All', blurb: 'Every operative for themselves. 30 kills.', tag: 'WARMUP' },
  { id: 'practice', name: 'Practice Range', blurb: 'Unlimited buy, roaming bots, no pressure.', tag: 'TRAINING' },
];



function fmtTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}



class UIManager {
  private root: HTMLElement;
  private settings: GameSettings;
  private callbacks: UICallbacks;
  private selectedMode: GameMode = 'defusal';
  private selectedMap = MAP_LIST[0]?.id ?? 'industrial';

  private hud!: HTMLElement;
  private menu!: HTMLElement;
  private buy!: HTMLElement;
  private pause!: HTMLElement;
  private matchEnd!: HTMLElement;
  private banner!: HTMLElement;
  private death!: HTMLElement;
  private scope!: HTMLElement;
  private crosshair!: HTMLElement;
  private hitmarkerEl!: HTMLElement;
  private vignette!: HTMLElement;
  private killfeed!: HTMLElement;
  private scoreboard!: HTMLElement;

  private el: Record<string, HTMLElement> = {};
  private buyLastKey = '';
  private bannerTimer = 0;
  private hitTimer = 0;
  private lastHud = 0;
  private onlineStatus: 'idle' | 'connecting' | 'connected' | 'error' = 'idle';

  constructor(root: HTMLElement, settings: GameSettings, callbacks: UICallbacks) {
    this.root = root;
    this.settings = settings;
    this.callbacks = callbacks;
    this.build();
    this.bind();
    this.showMenu();
  }

  get currentMode(): GameMode {
    return this.selectedMode;
  }

  get currentMap(): string {
    return this.selectedMap;
  }

  get currentCallsign(): string {
    const value = (this.q<HTMLInputElement>('#pname').value || '').trim();
    return value || this.settings.playerName || `OPERATIVE-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    const el = this.root.querySelector(sel);
    if (!el) throw new Error(`UI element missing: ${sel}`);
    return el as T;
  }

  private build(): void {
    const modeCards = MODES.map(
      (m) => `<button class="mode-card" data-mode="${m.id}">
        <span class="mode-tag">${m.tag}</span>
        <b>${m.name}</b>
        <span class="mode-blurb">${m.blurb}</span>
      </button>`,
    ).join('');
    const mapCards = MAP_LIST.map(
      (m) => `<button class="map-card" data-map="${m.id}">
        <span class="map-name">${m.name}</span>
        <span class="map-meta">${m.blurb}</span>
      </button>`,
    ).join('');
    const skinCards = SKINS.map(
      (s) => `<button class="skin-card" data-skin="${s.id}">
        <span class="skin-swatch" style="--sw:${s.color};--sa:${s.accent}"></span>
        <span class="skin-name">${s.name}</span>
        <span class="skin-rarity r-${s.rarity.replace(/\s/g, '-')}">${s.rarity}</span>
      </button>`,
    ).join('');
    this.root.innerHTML = `
      <div class="menu screen" id="menu">
        <div class="menu-rail">
          <div class="brand"><span class="brand-mark">B</span><div><b>BLACKSITE</b><small>tactical operations</small></div></div>
          <nav class="menu-tabs">
            <button data-tab="play" class="tab active">Deploy</button>
            <button data-tab="settings" class="tab">Settings</button>
            <button data-tab="inventory" class="tab">Armory</button>
            <button data-tab="profile" class="tab">Profile</button>
            <button data-tab="leaderboard" class="tab">Records</button>
          </nav>
          <div class="rail-footer">
            <span>v0.1.0 · WEB / DESKTOP</span>
            <a href="https://github.com" target="_blank" rel="noreferrer">original build</a>
          </div>
        </div>
        <div class="menu-body">
          <section class="panel active" data-panel="play">
            <header class="panel-head"><h1>Deploy</h1><p>Choose a ruleset and an operational map. Local bots fill every roster.</p></header>
            <div class="field-row">
              <label class="field"><span>Callsign</span><input id="pname" maxlength="16" placeholder="OPERATIVE" /></label>
              <label class="field"><span>Status</span><input id="ostatus" class="status-input" value="OFFLINE · LOCAL SIMULATION" readonly /></label>
            </div>
            <div class="mode-grid">${modeCards}</div>
            <h3 class="section-label">Operation Map</h3>
            <div class="map-grid">${mapCards}</div>
            <div class="deploy-row">
              <button id="deploy" class="btn primary big">Deploy</button>
              <div class="online-join">
                <label class="field compact"><span>Game server</span><input id="server-url" spellcheck="false" /></label>
                <button id="connect" class="btn ghost">Connect online</button>
              </div>
            </div>
            <p class="tip">WASD move · Mouse aim · R reload · B buy · E plant/defuse · Tab scores · Esc pause</p>
          </section>

          <section class="panel" data-panel="settings">
            <header class="panel-head"><h1>Settings</h1><p>Changes apply live. Graphics texture detail refreshes on the next deployment.</p></header>
            <div class="settings-grid">
              <label class="field"><span>Graphics preset</span>
                <select id="s-quality">
                  ${Object.entries(QUALITY_PROFILES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}
                </select>
              </label>
              <label class="field"><span>FOV <b id="s-fov-val"></b></span><input id="s-fov" type="range" min="70" max="110" step="1" /></label>
              <label class="field"><span>Mouse sensitivity <b id="s-sens-val"></b></span><input id="s-sens" type="range" min="0.0006" max="0.006" step="0.0001" /></label>
              <label class="field"><span>Master volume <b id="s-master-val"></b></span><input id="s-master" type="range" min="0" max="1" step="0.01" /></label>
              <label class="field"><span>Effects volume <b id="s-sfx-val"></b></span><input id="s-sfx" type="range" min="0" max="1" step="0.01" /></label>
              <label class="field"><span>Ambience volume <b id="s-music-val"></b></span><input id="s-music" type="range" min="0" max="1" step="0.01" /></label>
              <label class="field"><span>Crosshair color</span><input id="s-chcolor" type="color" /></label>
              <label class="field"><span>Crosshair size <b id="s-chsize-val"></b></span><input id="s-chsize" type="range" min="0.5" max="2" step="0.1" /></label>
              <label class="check"><input id="s-fps" type="checkbox" /><span>Show performance overlay</span></label>
              <label class="check"><input id="s-invert" type="checkbox" /><span>Invert vertical aim</span></label>
            </div>
          </section>

          <section class="panel" data-panel="inventory">
            <header class="panel-head"><h1>Armory</h1><p>Finish variants are original procedural paint schemes. Selection applies to the first-person viewmodel.</p></header>
            <div class="skin-grid">${skinCards}</div>
            <p class="tip">Additional finishes unlock through the optional Supabase inventory once a backend is configured.</p>
          </section>

          <section class="panel" data-panel="profile">
            <header class="panel-head"><h1>Profile</h1><p>Local career record. Sign-in and cloud sync activate when Supabase is configured.</p></header>
            <div class="account-card">
              <div class="account-head"><b>CLOUD ACCOUNT</b><span id="auth-status">${backendEnabled ? 'BACKEND READY' : 'NOT CONFIGURED'}</span></div>
              <div class="settings-grid">
                <label class="field"><span>Email</span><input id="auth-email" type="email" autocomplete="email" placeholder="operative@blacksite.gg" /></label>
                <label class="field"><span>Password</span><input id="auth-password" type="password" autocomplete="current-password" placeholder="••••••••" /></label>
                <label class="field"><span>Callsign</span><input id="auth-callsign" maxlength="16" placeholder="OPERATIVE" /></label>
              </div>
              <div class="auth-actions">
                <button id="auth-signin" class="btn ghost small" ${backendEnabled ? '' : 'disabled'}>Sign in</button>
                <button id="auth-signup" class="btn ghost small" ${backendEnabled ? '' : 'disabled'}>Create account</button>
                <button id="auth-signout" class="btn ghost small" ${backendEnabled ? '' : 'disabled'}>Sign out</button>
              </div>
              <p class="tip" id="auth-note">Optional. Without Supabase environment variables, all progress stays on this device.</p>
            </div>
            <div class="stat-grid" id="stat-grid"></div>
            <button id="reset-stats" class="btn ghost small">Reset local record</button>
          </section>

          <section class="panel" data-panel="leaderboard">
            <header class="panel-head"><h1>Records</h1><p>Local leaderboard. A shared leaderboard appears when the backend is enabled.</p></header>
            <div id="leaderboard"></div>
          </section>
        </div>
      </div>

      <div class="hud hidden" id="hud">
        <div class="hud-top">
          <div class="team-score a"><span class="team-label">A</span><b id="hud-scoreA">0</b></div>
          <div class="clock-block">
            <b id="hud-timer">0:00</b>
            <span id="hud-phase">LIVE</span>
            <span id="hud-round">ROUND 1</span>
          </div>
          <div class="team-score b"><b id="hud-scoreB">0</b><span class="team-label">B</span></div>
        </div>
        <div class="alive-strip"><span id="alive-a">5</span><i>alive</i><span id="alive-b">5</span></div>
        <div class="objective-strip"><span id="hud-objective"></span>
          <div class="objective-progress"><i id="objective-bar"></i></div>
        </div>
        <div class="perf" id="hud-fps"></div>
        <div class="killfeed" id="killfeed"></div>
        <div class="crosshair" id="crosshair"><i class="ch t"></i><i class="ch b"></i><i class="ch l"></i><i class="ch r"></i><i class="ch dot"></i></div>
        <div class="hitmarker" id="hitmarker"><i></i><i></i><i></i><i></i></div>
        <div class="scope-mask" id="scope"><div class="scope-h"></div><div class="scope-v"></div></div>
        <div class="damage-vignette" id="vignette"></div>
        <div class="hud-vitals">
          <div class="vital"><span>HP</span><b id="hud-hp">100</b><div class="bar"><i id="hp-bar"></i></div></div>
          <div class="vital armor"><span>ARM</span><b id="hud-armor">0</b><div class="bar"><i id="armor-bar"></i></div></div>
          <div class="money-row"><span class="money" id="hud-money">$800</span><span class="bomb-tag hidden" id="hud-bomb">DEVICE</span><span class="kit-tag hidden" id="hud-kit">KIT</span></div>
        </div>
        <div class="hud-weapon">
          <div class="weapon-name" id="hud-weapon">VK-7 REAVER</div>
          <div class="ammo-line"><b id="hud-mag">30</b><span>/</span><i id="hud-reserve">90</i></div>
          <div class="weapon-slot" id="hud-slot">PRIMARY</div>
        </div>
        <div class="death hidden" id="death"><b>ELIMINATED</b><span id="death-sub">Awaiting next round</span></div>
        <div class="banner hidden" id="banner"><b id="banner-title"></b><span id="banner-sub"></span></div>
        <div class="scoreboard hidden" id="scoreboard"></div>
        <div class="buy hidden" id="buy">
          <div class="buy-head"><b>REQUISITION</b><span id="buy-funds">$800</span><button id="buy-close" class="btn ghost small">Close</button></div>
          <div class="buy-grid" id="buy-grid"></div>
          <p class="tip">Purchasing is available during the buy phase. Press B or Esc to close.</p>
        </div>
        <div class="pause hidden" id="pause">
          <div class="pause-card">
            <h2>PAUSED</h2>
            <p>Pointer unlocked. The simulation is suspended.</p>
            <button id="resume" class="btn primary">Resume</button>
            <button id="quit" class="btn ghost">Abandon operation</button>
          </div>
        </div>
        <div class="match-end hidden" id="match-end">
          <div class="end-card">
            <span class="end-kicker" id="end-kicker">OPERATION COMPLETE</span>
            <h2 id="end-title">VICTORY</h2>
            <p id="end-score">A 7 — 4 B</p>
            <div class="end-actions">
              <button id="rematch" class="btn primary">Redeploy</button>
              <button id="end-quit" class="btn ghost">Main menu</button>
            </div>
          </div>
        </div>
      </div>`;

    this.menu = this.q('#menu');
    this.hud = this.q('#hud');
    this.buy = this.q('#buy');
    this.pause = this.q('#pause');
    this.matchEnd = this.q('#match-end');
    this.banner = this.q('#banner');
    this.death = this.q('#death');
    this.scope = this.q('#scope');
    this.crosshair = this.q('#crosshair');
    this.hitmarkerEl = this.q('#hitmarker');
    this.vignette = this.q('#vignette');
    this.killfeed = this.q('#killfeed');
    this.scoreboard = this.q('#scoreboard');

    const ids = [
      'hud-scoreA', 'hud-scoreB', 'hud-timer', 'hud-phase', 'hud-round', 'hud-fps', 'hud-hp', 'hud-armor',
      'hud-money', 'hud-weapon', 'hud-mag', 'hud-reserve', 'hud-slot', 'hud-objective', 'objective-bar',
      'hud-bomb', 'hud-kit', 'alive-a', 'alive-b', 'hp-bar', 'armor-bar', 'death-sub', 'banner-title',
      'banner-sub', 'end-title', 'end-score', 'end-kicker', 'buy-funds', 'buy-grid',
    ];
    for (const id of ids) this.el[id] = this.q(`#${id}`);

    this.applyCrosshair();
    this.populateSettings();
    this.selectMode(this.selectedMode);
    this.selectMap(this.selectedMap);
  }

  private bind(): void {
    this.menu.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const tab = target.closest<HTMLElement>('[data-tab]');
      if (tab) {
        this.menu.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
        this.menu.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.getAttribute('data-panel') === tab.dataset.tab));
        if (tab.dataset.tab === 'profile') this.refreshProfile();
        if (tab.dataset.tab === 'leaderboard') this.refreshLeaderboard();
        return;
      }
      const mode = target.closest<HTMLElement>('[data-mode]');
      if (mode) {
        this.selectMode(mode.dataset.mode as GameMode);
        return;
      }
      const map = target.closest<HTMLElement>('[data-map]');
      if (map) {
        this.selectMap(map.dataset.map ?? this.selectedMap);
        return;
      }
      const skin = target.closest<HTMLElement>('[data-skin]');
      if (skin) {
        this.settings.skin = skin.dataset.skin ?? 'standard';
        this.callbacks.onSettingsChange(this.settings);
        this.renderInventory();
        return;
      }
      if (target.closest('#deploy')) {
        const name = (this.q<HTMLInputElement>('#pname').value || '').trim();
        this.settings.playerName = name || `OPERATIVE-${Math.floor(1000 + Math.random() * 9000)}`;
        this.q<HTMLInputElement>('#pname').value = this.settings.playerName;
        this.callbacks.onSettingsChange(this.settings);
        this.callbacks.onDeploy(this.selectedMode, this.selectedMap);
        return;
      }
      if (target.closest('#connect')) {
        const url = this.q<HTMLInputElement>('#server-url').value.trim() || this.settings.serverUrl;
        this.settings.serverUrl = url;
        this.callbacks.onSettingsChange(this.settings);
        this.callbacks.onConnect(url);
        return;
      }
      if (target.closest('#reset-stats')) {
        resetStats();
        this.refreshProfile();
        return;
      }
      if (target.closest('#auth-signin')) {
        void this.authSignIn();
        return;
      }
      if (target.closest('#auth-signup')) {
        void this.authSignUp();
        return;
      }
      if (target.closest('#auth-signout')) {
        void this.authSignOut();
        return;
      }
    });

    this.bindSettings();
    this.renderInventory();
    this.refreshProfile();
    this.refreshLeaderboard();

    this.q('#resume').addEventListener('click', () => this.callbacks.onResume());
    this.q('#quit').addEventListener('click', () => this.callbacks.onQuit());
    this.q('#end-quit').addEventListener('click', () => this.callbacks.onQuit());
    this.q('#rematch').addEventListener('click', () => this.callbacks.onRestart());
    this.q('#buy-close').addEventListener('click', () => this.callbacks.onCloseBuy());
    this.buy.addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
      if (!item) return;
      this.callbacks.onBuy(item.dataset.item as WeaponId | 'armor' | 'kit');
    });
  }

  private bindSettings(): void {
    const quality = this.q<HTMLSelectElement>('#s-quality');
    const fov = this.q<HTMLInputElement>('#s-fov');
    const sens = this.q<HTMLInputElement>('#s-sens');
    const master = this.q<HTMLInputElement>('#s-master');
    const sfx = this.q<HTMLInputElement>('#s-sfx');
    const music = this.q<HTMLInputElement>('#s-music');
    const chColor = this.q<HTMLInputElement>('#s-chcolor');
    const chSize = this.q<HTMLInputElement>('#s-chsize');
    const fps = this.q<HTMLInputElement>('#s-fps');
    const invert = this.q<HTMLInputElement>('#s-invert');

    quality.addEventListener('change', () => {
      this.settings.quality = quality.value as QualityPreset;
      this.syncSettings();
    });
    for (const input of [fov, sens, master, sfx, music, chSize]) input.addEventListener('input', () => this.syncSettings());
    for (const input of [fov, sens, master, sfx, music]) {
      input.addEventListener('change', () => this.syncSettings());
    }
    chColor.addEventListener('input', () => this.syncSettings());
    fps.addEventListener('change', () => this.syncSettings());
    invert.addEventListener('change', () => this.syncSettings());
  }

  private syncSettings(): void {
    const s = this.settings;
    s.fov = Number(this.q<HTMLInputElement>('#s-fov').value);
    s.sensitivity = Number(this.q<HTMLInputElement>('#s-sens').value);
    s.masterVolume = Number(this.q<HTMLInputElement>('#s-master').value);
    s.sfxVolume = Number(this.q<HTMLInputElement>('#s-sfx').value);
    s.musicVolume = Number(this.q<HTMLInputElement>('#s-music').value);
    s.crosshairColor = this.q<HTMLInputElement>('#s-chcolor').value;
    s.crosshairSize = Number(this.q<HTMLInputElement>('#s-chsize').value);
    s.showFps = this.q<HTMLInputElement>('#s-fps').checked;
    s.invertY = this.q<HTMLInputElement>('#s-invert').checked;
    s.serverUrl = this.q<HTMLInputElement>('#server-url').value.trim() || s.serverUrl;
    this.applyCrosshair();
    this.updateSettingLabels();
    this.callbacks.onSettingsChange(s);
  }

  private updateSettingLabels(): void {
    this.q('#s-fov-val').textContent = String(Math.round(this.settings.fov));
    this.q('#s-sens-val').textContent = (this.settings.sensitivity * 1000).toFixed(1);
    this.q('#s-master-val').textContent = `${Math.round(this.settings.masterVolume * 100)}%`;
    this.q('#s-sfx-val').textContent = `${Math.round(this.settings.sfxVolume * 100)}%`;
    this.q('#s-music-val').textContent = `${Math.round(this.settings.musicVolume * 100)}%`;
    this.q('#s-chsize-val').textContent = this.settings.crosshairSize.toFixed(1);
  }

  private populateSettings(): void {
    const s = this.settings;
    this.q<HTMLSelectElement>('#s-quality').value = s.quality;
    this.q<HTMLInputElement>('#s-fov').value = String(s.fov);
    this.q<HTMLInputElement>('#s-sens').value = String(s.sensitivity);
    this.q<HTMLInputElement>('#s-master').value = String(s.masterVolume);
    this.q<HTMLInputElement>('#s-sfx').value = String(s.sfxVolume);
    this.q<HTMLInputElement>('#s-music').value = String(s.musicVolume);
    this.q<HTMLInputElement>('#s-chcolor').value = s.crosshairColor;
    this.q<HTMLInputElement>('#s-chsize').value = String(s.crosshairSize);
    this.q<HTMLInputElement>('#s-fps').checked = s.showFps;
    this.q<HTMLInputElement>('#s-invert').checked = s.invertY;
    this.q<HTMLInputElement>('#pname').value = s.playerName;
    this.q<HTMLInputElement>('#server-url').value = s.serverUrl;
    this.updateSettingLabels();
  }

  private selectMode(id: GameMode): void {
    this.selectedMode = id;
    this.menu.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.mode === id));
  }

  private selectMap(id: string): void {
    this.selectedMap = id;
    this.menu.querySelectorAll('[data-map]').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.map === id));
  }

  applyCrosshair(): void {
    this.crosshair.style.setProperty('--ch-color', this.settings.crosshairColor);
    this.crosshair.style.setProperty('--ch-size', `${this.settings.crosshairSize}`);
  }

  renderInventory(): void {
    this.menu.querySelectorAll<HTMLElement>('[data-skin]').forEach((card) => {
      card.classList.toggle('active', card.dataset.skin === this.settings.skin);
    });
  }

  refreshProfile(): void {
    const s = loadStats();
    const kd = s.deaths > 0 ? (s.kills / s.deaths).toFixed(2) : s.kills.toFixed(2);
    const acc = s.kills > 0 ? Math.round((s.headshots / s.kills) * 100) : 0;
    const mins = Math.floor(s.playSeconds / 60);
    const rows: [string, string][] = [
      ['OPERATIONS', String(s.matches)],
      ['WINS', String(s.wins)],
      ['WIN RATE', s.matches ? `${Math.round((s.wins / s.matches) * 100)}%` : '—'],
      ['ELIMINATIONS', String(s.kills)],
      ['DEATHS', String(s.deaths)],
      ['K / D', kd],
      ['HEADSHOT RATE', `${acc}%`],
      ['BEST MATCH', String(s.bestKills)],
      ['TIME IN FIELD', `${mins}m`],
    ];
    const grid = this.q('#stat-grid');
    grid.innerHTML = rows.map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');
    void this.refreshCloud();
  }

  private setAuthStatus(text: string, ok?: boolean): void {
    const el = this.q('#auth-status');
    el.textContent = text;
    el.classList.toggle('ok', !!ok);
  }

  private authNote(text: string): void {
    this.q('#auth-note').textContent = text;
  }

  private async refreshCloud(): Promise<void> {
    if (!backendEnabled) {
      this.setAuthStatus(backendConfigError ? 'BACKEND MISCONFIGURED' : 'NOT CONFIGURED');
      this.authNote(
        backendConfigError ??
          'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then apply supabase/migrations to enable cloud accounts.',
      );
      return;
    }
    try {
      const user = await currentUser();
      if (!user) {
        this.setAuthStatus('SIGNED OUT');
        this.authNote('Sign in to sync career stats, inventory and match history across devices.');
        return;
      }
      const [initialProfile, initialStats] = await Promise.all([
        fetchProfile(user.id),
        fetchStats(user.id),
      ]);
      const profile = initialProfile ?? (await ensureProfile(user));
      const stats = initialStats ?? (profile ? await fetchStats(user.id) : null);
      this.setAuthStatus(profile?.callsign ?? 'SIGNED IN', true);
      if (!profile) {
        this.authNote(
          `Signed in as ${user.email ?? 'operative'}, but the cloud profile could not be loaded. Run the Supabase migrations (or check the table grants) to enable cloud saves.`,
        );
      } else {
        this.authNote(
          stats
            ? `Cloud record: ${stats.matches} matches · ${stats.wins} wins · ${stats.kills} eliminations · ${stats.bestKills} best.`
            : `Signed in as ${user.email ?? 'operative'}. Cloud record is initialising.`,
        );
      }
    } catch {
      this.setAuthStatus('BACKEND OFFLINE');
      this.authNote('Could not reach Supabase. Local progress is unaffected.');
    }
  }

  private async authSignIn(): Promise<void> {
    const email = this.q<HTMLInputElement>('#auth-email').value.trim();
    const password = this.q<HTMLInputElement>('#auth-password').value;
    if (!email || !password) {
      this.authNote('Enter an email and password.');
      return;
    }
    this.setAuthStatus('SIGNING IN…');
    try {
      const result = await signInWithEmail(email, password);
      this.setAuthStatus(result.ok ? 'SIGNED IN' : 'SIGN-IN FAILED', result.ok);
      this.authNote(result.message);
      if (result.ok) {
        void this.refreshCloud();
        this.refreshLeaderboard();
      }
    } catch {
      this.setAuthStatus('SIGN-IN FAILED');
      this.authNote('Network error while contacting Supabase.');
    }
  }

  private async authSignUp(): Promise<void> {
    const email = this.q<HTMLInputElement>('#auth-email').value.trim();
    const password = this.q<HTMLInputElement>('#auth-password').value;
    const callsign = this.q<HTMLInputElement>('#auth-callsign').value.trim() || this.settings.playerName || 'OPERATIVE';
    if (!email || password.length < 8) {
      this.authNote('Enter an email and a password of at least 8 characters.');
      return;
    }
    this.setAuthStatus('CREATING ACCOUNT…');
    try {
      const result = await signUpWithEmail(email, password, callsign);
      if (result.ok) {
        const pending = result.pendingConfirmation === true;
        this.setAuthStatus(pending ? 'CONFIRM YOUR EMAIL' : 'SIGNED IN', result.signedIn === true);
        this.authNote(result.message);
        if (result.signedIn) {
          void this.refreshCloud();
          this.refreshLeaderboard();
        }
      } else {
        this.setAuthStatus('SIGN-UP FAILED');
        this.authNote(result.message);
      }
    } catch {
      this.setAuthStatus('SIGN-UP FAILED');
      this.authNote('Network error while contacting Supabase.');
    }
  }

  private async authSignOut(): Promise<void> {
    try {
      await signOut();
      this.setAuthStatus('SIGNED OUT');
      this.authNote('Signed out. Local progress remains on this device.');
      this.refreshLeaderboard();
    } catch {
      this.authNote('Could not sign out cleanly.');
    }
  }

  private refreshLeaderboard(): void {
    const s = loadStats();
    const name = this.settings.playerName || 'YOU';
    const kd = s.deaths > 0 ? (s.kills / s.deaths).toFixed(2) : s.kills.toFixed(2);
    this.q('#leaderboard').innerHTML = `
      <table class="board-table">
        <thead><tr><th>#</th><th>Operative</th><th>Ops</th><th>Wins</th><th>K/D</th></tr></thead>
        <tbody><tr><td>1</td><td>${name}</td><td>${s.matches}</td><td>${s.wins}</td><td>${kd}</td></tr></tbody>
      </table>
      <p class="tip">${backendEnabled ? 'Loading the shared leaderboard…' : 'Shared rankings require the optional Supabase backend. Scores are currently stored on this device only.'}</p>`;
    if (backendEnabled) void this.renderCloudLeaderboard();
  }

  private async renderCloudLeaderboard(): Promise<void> {
    try {
      const rows = await fetchLeaderboard(25);
      if (!rows.length) {
        this.q('#leaderboard').innerHTML = `<p class="tip">No ranked matches yet. Complete a match while signed in to appear here.</p>`;
        return;
      }
      const body = rows
        .map(
          (r, i) =>
            `<tr><td>${i + 1}</td><td>${r.callsign}</td><td>${r.matches}</td><td>${r.wins}</td><td>${r.kd.toFixed(2)}</td></tr>`,
        )
        .join('');
      this.q('#leaderboard').innerHTML = `
        <table class="board-table">
          <thead><tr><th>#</th><th>Operative</th><th>Ops</th><th>Wins</th><th>K/D</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
        <p class="tip">Shared Supabase leaderboard, ordered by K/D.</p>`;
    } catch {
      const tip = this.q('#leaderboard .tip');
      if (tip) tip.textContent = 'Shared leaderboard unavailable right now. Sign-in and local progress still work.';
    }
  }

  showMenu(): void {
    this.menu.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.pause.classList.add('hidden');
    this.matchEnd.classList.add('hidden');
    this.buy.classList.add('hidden');
    this.inputsEnabled(true);
  }

  showGame(): void {
    this.menu.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.pause.classList.add('hidden');
    this.matchEnd.classList.add('hidden');
    this.death.classList.add('hidden');
    this.banner.classList.add('hidden');
    this.buy.classList.add('hidden');
    this.killfeed.innerHTML = '';
    this.inputsEnabled(false);
  }

  private inputsEnabled(menu: boolean): void {
    document.body.classList.toggle('in-menu', menu);
  }

  setPaused(paused: boolean): void {
    this.pause.classList.toggle('hidden', !paused);
  }

  setBuyOpen(open: boolean): void {
    this.buy.classList.toggle('hidden', !open);
    if (!open) this.buyLastKey = '';
  }

  get buyOpen(): boolean {
    return !this.buy.classList.contains('hidden');
  }

  setOnlineStatus(text: string, kind: 'idle' | 'connecting' | 'connected' | 'error'): void {
    this.onlineStatus = kind;
    const input = this.q<HTMLInputElement>('#ostatus');
    input.value = text;
    input.classList.toggle('ok', kind === 'connected');
    input.classList.toggle('err', kind === 'error');
  }

  addKill(entry: KillFeedEntry, localTeam: Team): void {
    const div = document.createElement('div');
    div.className = `feed-row team-${entry.killerTeam.toLowerCase()}`;
    if (entry.killerIsLocal) div.classList.add('self');
    if (entry.victimIsLocal) div.classList.add('victim-local');
    const weapon = WEAPONS[entry.weapon]?.short ?? entry.weapon.toUpperCase();
    div.innerHTML = `<b>${entry.killerName}</b><span class="feed-weapon">${weapon}${entry.headshot ? ' ⌖' : ''}</span><i>${entry.victimName}</i>`;
    this.killfeed.prepend(div);
    while (this.killfeed.children.length > 6) this.killfeed.lastElementChild?.remove();
    window.setTimeout(() => div.classList.add('fade'), 4200);
    window.setTimeout(() => div.remove(), 5000);
    void localTeam;
  }

  addFeed(text: string): void {
    const div = document.createElement('div');
    div.className = 'feed-row system';
    div.innerHTML = `<span>${text}</span>`;
    this.killfeed.prepend(div);
    while (this.killfeed.children.length > 6) this.killfeed.lastElementChild?.remove();
    window.setTimeout(() => div.classList.add('fade'), 4200);
    window.setTimeout(() => div.remove(), 5000);
  }

  hitmarker(headshot: boolean, killed: boolean): void {
    this.hitmarkerEl.classList.remove('show', 'headshot', 'killed');
    void this.hitmarkerEl.offsetWidth;
    this.hitmarkerEl.classList.add('show');
    if (headshot) this.hitmarkerEl.classList.add('headshot');
    if (killed) this.hitmarkerEl.classList.add('killed');
    window.clearTimeout(this.hitTimer);
    this.hitTimer = window.setTimeout(() => this.hitmarkerEl.classList.remove('show', 'headshot', 'killed'), 180);
  }

  damage(): void {
    this.vignette.classList.remove('show');
    void this.vignette.offsetWidth;
    this.vignette.classList.add('show');
  }

  showBanner(title: string, sub: string, tone: 'win' | 'loss' | 'neutral' | 'warn' = 'neutral', hold = 2400): void {
    this.banner.classList.remove('hidden', 'win', 'loss', 'warn', 'neutral');
    this.banner.classList.add(tone);
    this.el['banner-title'].textContent = title;
    this.el['banner-sub'].textContent = sub;
    window.clearTimeout(this.bannerTimer);
    if (hold > 0) this.bannerTimer = window.setTimeout(() => this.banner.classList.add('hidden'), hold);
  }

  showMatchEnd(title: string, sub: string, kicker: string, won: boolean): void {
    this.el['end-title'].textContent = title;
    this.el['end-score'].textContent = sub;
    this.el['end-kicker'].textContent = kicker;
    this.matchEnd.classList.remove('hidden');
    this.matchEnd.classList.toggle('won', won);
    this.matchEnd.classList.toggle('lost', !won);
    this.banner.classList.add('hidden');
  }

  private refreshBuy(side: 'attackers' | 'defenders', money: number, canBuy: boolean): void {
    const key = `${side}:${money}:${canBuy}`;
    if (key === this.buyLastKey) return;
    this.buyLastKey = key;
    this.el['buy-funds'].textContent = `$${money}`;
    const items: { id: WeaponId | 'armor' | 'kit'; name: string; price: number; note: string }[] = [];
    for (const id of ['rifle', 'smg', 'shotgun', 'sniper', 'lmg', 'grenade', 'smoke'] as WeaponId[]) {
      const w = WEAPONS[id];
      items.push({ id, name: w.name, price: w.price, note: w.short });
    }
    items.push({ id: 'armor', name: 'Kevlar Vest', price: 650, note: 'ARMOR' });
    items.push({ id: 'kit', name: 'Defuse Kit', price: 400, note: 'DEFENDERS' });
    this.el['buy-grid'].innerHTML = items
      .filter((it) => it.id !== 'kit' || side === 'defenders')
      .map((it) => {
        const affordable = money >= it.price && canBuy;
        const disabled = !affordable;
        return `<button class="buy-item${disabled ? ' disabled' : ''}" data-item="${it.id}" ${disabled ? 'disabled' : ''}>
          <span class="bi-note">${it.note}</span>
          <b>${it.name}</b>
          <span class="bi-price">$${it.price}</span>
        </button>`;
      })
      .join('');
  }

  updateHud(s: HudState): void {
    const now = performance.now();
    if (now - this.lastHud < 70) {
      this.scope.classList.toggle('visible', s.scoped);
      this.crosshair.classList.toggle('hidden', !s.alive || s.scoped);
      return;
    }
    this.lastHud = now;

    this.el['hud-hp'].textContent = String(Math.round(s.hp));
    this.el['hud-armor'].textContent = String(Math.round(s.armor));
    this.el['hp-bar'].style.width = `${Math.max(0, Math.min(100, s.hp))}%`;
    this.el['armor-bar'].style.width = `${Math.max(0, Math.min(100, s.armor))}%`;
    this.el['hud-money'].textContent = `$${s.money}`;
    this.el['hud-weapon'].textContent = s.weaponName;
    this.el['hud-mag'].textContent = String(s.mag);
    this.el['hud-reserve'].textContent = String(s.reserve);
    this.el['hud-slot'].textContent = s.weaponSlot.toUpperCase();
    const timer = s.bombPlanted ? fmtTimer(s.timer) : fmtTimer(s.timer);
    this.el['hud-timer'].textContent = timer;
    this.el['hud-timer'].classList.toggle('danger', s.bombPlanted || s.timer < 10);
    this.el['hud-phase'].textContent = s.phase === 'freeze' ? 'BUY PHASE' : s.phase === 'live' ? 'LIVE' : s.phase === 'roundEnd' ? 'ROUND OVER' : s.phase === 'matchEnd' ? 'COMPLETE' : 'STANDBY';
    this.el['hud-round'].textContent = `${s.modeLabel.toUpperCase()} · R${s.round}`;
    this.el['hud-scoreA'].textContent = String(s.scoreA);
    this.el['hud-scoreB'].textContent = String(s.scoreB);
    this.el['alive-a'].textContent = String(s.aliveA);
    this.el['alive-b'].textContent = String(s.aliveB);
    this.el['hud-objective'].textContent = s.objective;
    const progress = s.bombPlanted ? 0 : Math.max(s.plantProgress, s.defuseProgress);
    this.el['objective-bar'].style.width = `${Math.round(progress * 100)}%`;
    this.el['objective-bar'].style.opacity = progress > 0 ? '1' : '0';
    this.el['hud-bomb'].classList.toggle('hidden', !s.hasBomb);
    this.el['hud-kit'].classList.toggle('hidden', !s.hasKit);

    this.el['hud-fps'].textContent = this.settings.showFps ? `${s.fps.toFixed(0)} FPS` : '';

    this.scope.classList.toggle('visible', s.scoped);
    this.crosshair.classList.toggle('hidden', !s.alive || s.scoped);

    if (!s.alive) {
      this.death.classList.remove('hidden');
      this.el['death-sub'].textContent = s.respawnIn > 0 ? `Respawning in ${Math.ceil(s.respawnIn)}s` : s.phase === 'roundEnd' || s.phase === 'matchEnd' ? 'Round concluded' : 'Awaiting next round';
    } else {
      this.death.classList.add('hidden');
    }

    this.scoreboard.classList.toggle('hidden', !s.scoreboardVisible);
    if (s.scoreboardVisible) this.renderScoreboard(s);

    if (this.buyOpen) this.refreshBuy(s.side, s.money, s.canBuy);
    void this.onlineStatus;
  }

  private renderScoreboard(s: HudState): void {
    const rows = [...s.rows].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const rowHtml = (r: ScoreRow) => `<tr class="${r.team === 'A' ? 'row-a' : 'row-b'}${r.isLocal ? ' me' : ''}${r.alive ? '' : ' dead'}">
      <td class="sb-team">${r.team}</td><td>${r.name}${r.isLocal ? ' <em>YOU</em>' : ''}</td>
      <td>${r.kills}</td><td>${r.deaths}</td><td>${r.alive ? '●' : '✕'}</td></tr>`;
    this.scoreboard.innerHTML = `<div class="sb-card">
      <div class="sb-head"><span>A ${s.scoreA}</span><b>${s.modeLabel.toUpperCase()} · ROUND ${s.round}</b><span>${s.scoreB} B</span></div>
      <table class="board-table"><thead><tr><th>T</th><th>OPERATIVE</th><th>K</th><th>D</th><th>ALIVE</th></tr></thead>
      <tbody>${rows.map(rowHtml).join('')}</tbody></table></div>`;
  }

  setFps(value: number): void {
    if (this.settings.showFps) this.el['hud-fps'].textContent = `${value.toFixed(0)} FPS`;
  }

  refreshStatsPanels(): void {
    this.refreshProfile();
    this.refreshLeaderboard();
  }
}

// ======================================================================
// src/game/game.ts
// ======================================================================


const NO_INPUT: InputFrame = {
  forward: 0,
  strafe: 0,
  wishJump: false,
  crouch: false,
  walk: false,
  firing: false,
  ads: false,
  reload: false,
  inspect: false,
  use: false,
  scoreboard: false,
  buy: false,
  pause: false,
  slot: null,
  wheel: 0,
  mouseDX: 0,
  mouseDY: 0,
  locked: false,
};



class Game {
  readonly mode: GameMode;
  readonly mapId: string;
  readonly settings: GameSettings;

  private canvas: HTMLCanvasElement;
  private ui: UIManager;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private materials: MaterialSet;
  private env: EnvironmentRefs;
  private world: World;
  private fx: FxManager;
  private audio: AudioManager;
  private player: LocalPlayer;
  private weapons: WeaponSystem;
  private match: GameSession;
  private input: InputManager;
  private profile: QualityProfile;
  private online = false;

  private raf = 0;
  private lastTime = 0;
  private now = 0;
  private fps = 60;
  private elapsed = 0;
  private paused = false;
  private buyOpen = false;
  private matchEnded = false;
  private disposed = false;
  private settingsRecorded = false;
  private firstLook = true;
  private scoreboardHeld = false;
  private matchKills = 0;
  private matchDeaths = 0;
  private matchHeadshots = 0;

  constructor(
    canvas: HTMLCanvasElement,
    ui: UIManager,
    settings: GameSettings,
    mode: GameMode,
    mapId: string,
    online?: OnlineOptions,
  ) {
    this.canvas = canvas;
    this.ui = ui;
    this.settings = settings;
    this.mode = mode;
    this.mapId = mapId;
    this.online = !!online;
    this.profile = QUALITY_PROFILES[settings.quality] ?? QUALITY_PROFILES.high;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.profile.pixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = this.profile.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(settings.fov, window.innerWidth / window.innerHeight, 0.05, 500);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.materials = buildMaterials(this.profile);
    this.world = new World(getMap(mapId), this.materials, this.profile);
    this.scene.add(this.world.group);
    this.env = buildEnvironment(this.scene, this.renderer, this.world.map, this.profile);
    this.fx = new FxManager(this.scene, this.camera, this.profile);

    const spawn = this.world.map.spawns.attackers[0] ?? { x: 0, z: 0 };
    this.player = new LocalPlayer(
      'local',
      settings.playerName || 'OPERATIVE',
      'attackers',
      this.world,
      { x: spawn.x, y: 0.1, z: spawn.z },
      this.camera,
      settings.fov,
    );
    this.player.money = 800;

    this.audio = new AudioManager();
    this.audio.init(settings);
    this.audio.resume();

    this.weapons = new WeaponSystem(this.player, this.camera, this.materials, settings, {
      onFire: (origin, dir, id) => this.match.resolveShot(this.player, origin, dir, id),
      onMuzzle: (pos) => this.fx.muzzle(pos),
      onEmpty: () => this.audio.play('empty'),
      onReloadStart: () => {
        this.audio.play('reloadStart');
        this.match.requestReload();
      },
      onReloadEnd: () => this.audio.play('reloadEnd'),
      onSwitch: () => this.audio.play('click'),
      onInspect: () => this.audio.play('click'),
      onThrow: (kind, origin, dir) => this.match.throwUtility(kind, origin, dir),
    });

    const callbacks: MatchCallbacks = {
      onKill: (e) => {
        this.ui.addKill(e, this.player.team);
        if (e.killerIsLocal) {
          this.matchKills++;
          if (e.headshot) this.matchHeadshots++;
          recordKill(e.headshot);
        }
        if (e.victimIsLocal) {
          this.matchDeaths++;
          recordDeath();
        }
      },
      onHitmarker: (head, killed) => this.ui.hitmarker(head, killed),
      onDamaged: () => this.ui.damage(),
      onRoundEnd: (winner, reason, a, b) => this.roundEnd(winner, reason, a, b),
      onMatchEnd: (winner, a, b) => this.matchEnd(winner, a, b),
      onFeed: (text) => this.ui.addFeed(text),
      onBombEvent: (kind, site) => this.bombEvent(kind, site),
      onPhaseChange: (phase) => this.phaseChange(phase),
      onLoadoutChanged: () => this.weapons.equip(this.player.weapon, true),
      onBeep: () => {},
    };

    this.match = online
      ? new OnlineSession({
          online,
          world: this.world,
          scene: this.scene,
          materials: this.materials,
          fx: this.fx,
          audio: this.audio,
          player: this.player,
          settings,
          callbacks,
        })
      : new LocalMatch({
          mode,
          world: this.world,
          scene: this.scene,
          materials: this.materials,
          fx: this.fx,
          audio: this.audio,
          player: this.player,
          settings,
          callbacks,
        });

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, this.profile.pixelRatio));
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      this.profile.bloomStrength,
      0.55,
      0.85,
    );
    this.bloomPass.enabled = this.profile.bloom;
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.input = new InputManager(canvas);
    this.input.onLockChange = (locked) => this.onLockChange(locked);
    canvas.addEventListener('click', this.onCanvasClick);
    window.addEventListener('resize', this.onResize);

    this.ui.showGame();
    this.ui.showBanner(
      this.online ? 'ONLINE DEPLOYMENT' : 'DEPLOYMENT',
      this.online ? 'Connecting to the game server' : this.match.config.label,
      'neutral',
      1800,
    );
    this.loop(performance.now());
  }

  private onCanvasClick = (): void => {
    if (!this.buyOpen && !this.paused && !this.matchEnded) this.input.lock();
  };

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
  };

  private onLockChange(locked: boolean): void {
    if (this.disposed) return;
    if (locked) {
      this.paused = false;
      this.ui.setPaused(false);
      this.audio.resume();
      this.firstLook = true;
      return;
    }
    if (this.buyOpen || this.matchEnded) return;
    this.paused = true;
    this.ui.setPaused(true);
    this.input.setEnabled(true);
  }

  lock(): void {
    this.input.lock();
    this.audio.resume();
  }

  resume(): void {
    this.input.lock();
    this.audio.resume();
  }

  applySettings(s: GameSettings): void {
    if (s.quality !== this.settings.quality) {
      this.settings.quality = s.quality;
      this.profile = QUALITY_PROFILES[s.quality] ?? this.profile;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.profile.pixelRatio));
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio, this.profile.pixelRatio));
      this.renderer.shadowMap.enabled = this.profile.shadows;
      this.bloomPass.enabled = this.profile.bloom;
      this.bloomPass.strength = this.profile.bloomStrength;
      this.env.applyQuality(this.profile);
      this.fx.setProfile(this.profile);
    }
    this.audio.applyVolumes(s);
    this.audio.resume();
    saveSettings(s);
  }

  private roundEnd(winner: Team | null, reason: string, a: number, b: number): void {
    const won = winner === this.player.team;
    const draw = winner === null;
    this.ui.showBanner(
      draw ? 'ROUND DRAW' : won ? 'ROUND WON' : 'ROUND LOST',
      `${reason} · A ${a} — ${b} B`,
      draw ? 'neutral' : won ? 'win' : 'loss',
      3000,
    );
    recordRoundWin(won);
  }

  private bombEvent(kind: 'planted' | 'defused' | 'exploded' | 'dropped', site?: 'A' | 'B'): void {
    if (kind === 'planted') this.ui.showBanner('DEVICE PLANTED', `SITE ${site ?? 'A'} · 40 SECONDS`, 'warn', 2200);
    else if (kind === 'defused') this.ui.showBanner('DEVICE DEFUSED', 'Defenders secured the site', 'win', 2400);
    else if (kind === 'exploded') {
      this.ui.showBanner('TARGET DESTROYED', 'Attackers win the round', 'loss', 2400);
      this.fx.shake = Math.max(this.fx.shake, 0.7);
    } else if (kind === 'dropped') {
      this.ui.addFeed('The device is on the ground');
    }
  }

  private phaseChange(phase: MatchPhase): void {
    if (!this.match) return;
    if (this.online && phase !== 'waiting') this.ui.setOnlineStatus(`ONLINE · ${this.match.config.label.toUpperCase()}`, 'connected');
    if (phase === 'live') {
      if (this.buyOpen) this.closeBuy(true);
      this.ui.showBanner('ROUND LIVE', this.match.objectivePrompt, 'neutral', 1500);
      this.input.lock();
    } else if (phase === 'freeze') {
      if (this.matchEnded) {
        this.matchEnded = false;
        this.settingsRecorded = false;
        this.matchKills = 0;
        this.matchDeaths = 0;
        this.matchHeadshots = 0;
        this.ui.showGame();
        this.input.lock();
      }
      this.ui.showBanner('BUY PHASE', 'Press B to requisition equipment', 'neutral', 2200);
    }
  }

  private matchEnd(winner: Team | null, a: number, b: number): void {
    this.matchEnded = true;
    const draw = winner === null;
    const won = winner === this.player.team;
    const title = draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT';
    const score = this.mode === 'ffa' ? `${a} eliminations` : `A ${a} — ${b} B`;
    this.ui.showMatchEnd(title, score, `${this.match.config.label} · COMPLETE`, won);
    this.input.unlock();
    if (!this.settingsRecorded) {
      this.settingsRecorded = true;
      recordMatchEnd(won, this.player.kills, this.elapsed);
      if (backendEnabled) {
        void submitMatch({
          mode: this.mode,
          map: this.mapId,
          win: won,
          scoreA: a,
          scoreB: b,
          kills: this.matchKills,
          deaths: this.matchDeaths,
          headshots: this.matchHeadshots,
          durationSeconds: this.elapsed,
          bestKills: this.player.kills,
        }).then((res) => {
          if (res.ok) this.ui.addFeed('Career record synced to cloud');
        });
      }
    }
  }

  private openBuy(): void {
    if (!this.match.canBuyNow) {
      this.ui.addFeed('Requisition is closed');
      return;
    }
    this.buyOpen = true;
    this.ui.setBuyOpen(true);
    this.input.unlock();
    this.audio.play('click');
  }

  private closeBuy(relock = false): void {
    this.buyOpen = false;
    this.ui.setBuyOpen(false);
    if (relock && !this.matchEnded) this.input.lock();
  }

  closeBuyMenu(): void {
    if (this.buyOpen) this.closeBuy(true);
  }

  purchaseItem(item: WeaponId | 'armor' | 'kit'): void {
    this.purchase(item);
  }

  private purchase(item: WeaponId | 'armor' | 'kit'): void {
    const res = this.match.buy(item);
    this.ui.addFeed(res.message);
    if (res.ok) this.weapons.equip(this.player.weapon, true);
  }

  quit(): void {
    this.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('click', this.onCanvasClick);
    this.input.unlock();
    this.input.dispose();
    this.match.dispose();
    this.weapons.dispose();
    this.fx.dispose();
    this.env.dispose();
    this.audio.dispose();
    this.world.dispose();
    this.materials.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.scene.clear();
  }

  private selectSlot(n: number): void {
    const order: WeaponId[] = [];
    for (const w of this.player.loadout) {
      if (WEAPONS[w]?.slot === 'primary') order[0] = w;
      else if (WEAPONS[w]?.slot === 'secondary') order[1] = w;
      else if (w === 'knife') order[2] = w;
      else if (w === 'grenade') order[3] = w;
      else if (w === 'smoke') order[4] = w;
    }
    const target = order[n - 1];
    if (target) this.weapons.switchTo(target, this.now);
  }

  private loop = (t: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const raw = Math.min(0.05, Math.max(0.001, (t - this.lastTime) / 1000 || 0.016));
    this.lastTime = t;
    const dt = raw;
    this.now += dt;
    this.elapsed += dt;
    this.fps += (1 / Math.max(dt, 0.0001) - this.fps) * Math.min(1, dt * 6);

    this.fx.shake *= Math.exp(-6 * dt);

    const frame = this.input.sample();
    this.scoreboardHeld = frame.scoreboard;
    if (!this.paused && !this.matchEnded) {
      if (this.buyOpen) {
        if (frame.buy || frame.pause) this.closeBuy(true);
        this.match.update(dt, NO_INPUT, this.now);
        this.fx.update(dt);
        this.player.updateCamera(dt, this.settings.fov);
        this.applyShake(dt);
        this.camera.updateMatrixWorld(true);
        this.renderFrame();
        this.pushHud();
        return;
      }

      if (frame.pause && this.input.locked) {
        this.input.unlock();
        this.renderFrame();
        this.pushHud();
        return;
      }

      if (this.input.locked && (this.player.alive || this.match.phase === 'freeze')) {
        if (!this.firstLook) this.player.look(frame.mouseDX, frame.mouseDY, this.settings.sensitivity, this.settings.invertY);
        this.firstLook = false;
      } else {
        this.firstLook = true;
      }

      if (frame.buy) this.openBuy();

      if (!this.buyOpen) {
        if (frame.slot) this.selectSlot(frame.slot);
        if (frame.wheel !== 0) this.weapons.cycle(this.now, frame.wheel > 0 ? 1 : -1);

        this.match.update(dt, frame, this.now);

        const ctrl = {
          firing: frame.firing && this.match.weaponsEnabled && this.input.locked && !this.paused,
          ads: frame.ads && this.player.alive,
          reload: frame.reload,
          inspect: frame.inspect,
        };
        this.player.updateCamera(dt, this.settings.fov);
        this.applyShake(dt);
        this.camera.updateMatrixWorld(true);
        this.weapons.update(dt, this.now, ctrl);
        this.fx.update(dt);
      } else {
        this.player.updateCamera(dt, this.settings.fov);
        this.applyShake(dt);
        this.fx.update(dt);
      }
    } else {
      this.player.updateCamera(dt, this.settings.fov);
      this.applyShake(dt);
      this.fx.update(dt);
    }

    this.renderFrame();
    this.pushHud();
  };

  private applyShake(dt: number): void {
    const s = this.fx.shake;
    if (s <= 0.001) return;
    const t = this.now * 60;
    this.camera.rotation.x += Math.sin(t * 1.7) * s * 0.012;
    this.camera.rotation.y += Math.cos(t * 1.3) * s * 0.012;
    this.camera.rotation.z = Math.sin(t * 0.9) * s * 0.006;
    void dt;
  }

  private renderFrame(): void {
    if (this.bloomPass.enabled) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private pushHud(): void {
    const p = this.player;
    const ammo = p.ammoState;
    const def = WEAPONS[p.weapon];
    const counts = this.match.aliveCounts;
    const hud: HudState = {
      hp: p.hp,
      armor: p.armor,
      mag: p.weapon === 'knife' ? 0 : ammo.mag,
      reserve: p.weapon === 'knife' ? 0 : ammo.reserve,
      weaponName: def?.name.toUpperCase() ?? 'KNIFE',
      weaponSlot: def?.slot ?? 'melee',
      money: p.money,
      timer: this.match.displayTimer,
      phase: this.match.phase,
      scoreA: this.match.scoreA,
      scoreB: this.match.scoreB,
      round: this.match.round,
      objective: this.match.objectivePrompt,
      bombPlanted: this.match.bombPlanted,
      plantProgress: this.match.plant,
      defuseProgress: this.match.defuse,
      alive: p.alive,
      respawnIn: this.match.localRespawnIn,
      fps: this.fps,
      modeLabel: this.online ? `${this.match.config.label} · ONLINE` : this.match.config.label,
      scoped: p.scoped,
      team: p.team,
      aliveA: counts.a,
      aliveB: counts.b,
      canBuy: this.match.canBuyNow,
      side: p.side,
      hasKit: p.hasKit,
      hasBomb: p.hasBomb,
      scoreboardVisible: this.input.locked && this.scoreboardHeld,
      rows: this.match.scoreRows,
    };
    this.ui.updateHud(hud);
  }
}

// ======================================================================
// src/main.ts
// ======================================================================


const canvas = document.getElementById('game') as HTMLCanvasElement | null;


const uiRoot = document.getElementById('ui');


const loading = document.getElementById('loading');



if (!canvas || !uiRoot) {
  throw new Error('Blacksite: missing canvas or UI root element');
}



let settings: GameSettings = DEFAULT_SETTINGS;


let game: Game | null = null;


let onlineOptions: OnlineOptions | null = null;



function parseServer(raw: string): { url: string; code?: string } {
  let value = raw.trim() || settings.serverUrl;
  if (!/^[a-z]+:\/\//i.test(value)) value = `ws://${value}`;
  try {
    const url = new URL(value);
    const code = url.searchParams.get('code') ?? undefined;
    url.searchParams.delete('code');
    return { url: url.toString().replace(/\/$/, ''), code: code ? code.toUpperCase() : undefined };
  } catch {
    return { url: raw.trim() || settings.serverUrl };
  }
}



function deploy(mode: GameMode, mapId: string, online?: OnlineOptions): void {
  try {
    game?.dispose();
    game = new Game(canvas!, ui, settings, online ? 'defusal' : mode, mapId, online);
    onlineOptions = online ?? null;
    game.lock();
  } catch (err) {
    console.error('Failed to deploy', err);
    onlineOptions = null;
    ui.addFeed('Failed to initialise the operation. Check the console.');
    ui.showMenu();
  }
}



let ui: UIManager;


// ----------------------------------------------------------------------
// boot: staged progress, timeouts and a visible failure state
// ----------------------------------------------------------------------
const bootText = loading?.querySelector<HTMLElement>('p') ?? null;
const bootBar = loading?.querySelector<HTMLElement>('.loading-bar span') ?? null;
let booted = false;

const BOOT_TIMEOUT_MS = 15000;

function setBootProgress(percent: number, label: string): void {
  if (bootText) bootText.textContent = label;
  if (bootBar) {
    bootBar.style.animation = 'none';
    bootBar.style.transform = 'none';
    bootBar.style.width = `${Math.max(4, Math.min(100, percent))}%`;
  }
}

function markBooted(): void {
  booted = true;
  (window as Window & { __blacksiteBooted?: boolean }).__blacksiteBooted = true;
}

function bootFailed(message: string, detail?: unknown): void {
  window.clearTimeout(watchdog);
  console.error('Blacksite: boot failed —', message, detail ?? '');
  markBooted();
  if (!loading) return;
  loading.classList.add('boot--error');
  if (bootText) bootText.textContent = message;
  if (bootBar) {
    bootBar.style.animation = 'none';
    bootBar.style.transform = 'none';
    bootBar.style.width = '100%';
  }
  if (loading.querySelector('.boot-retry')) return;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'btn primary small boot-retry';
  retry.textContent = 'Retry';
  retry.addEventListener('click', () => window.location.reload());
  loading.appendChild(retry);
}

function webglAvailable(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

async function boot(): Promise<void> {
  try {
    setBootProgress(12, 'LOADING SETTINGS');
    try {
      settings = loadInitialSettings();
    } catch (error) {
      console.warn('Blacksite: saved settings are unavailable; using defaults.', error);
      settings = loadSettings();
      settings.quality = recommendQuality();
    }

    setBootProgress(30, 'CHECKING RENDERER');
    if (!webglAvailable()) {
      bootFailed('WebGL is unavailable in this browser. Enable hardware acceleration or open the game in another browser.');
      return;
    }

    setBootProgress(50, 'BUILDING OPERATIONS MENU');
    ui = new UIManager(uiRoot!, settings, {
      onDeploy: (mode: GameMode, mapId: string) => deploy(mode, mapId),
      onRestart: () => {
        if (onlineOptions) {
          deploy('defusal', game?.mapId ?? onlineOptions.mapId, onlineOptions);
          return;
        }
        deploy(game?.mode ?? 'defusal', game?.mapId ?? 'industrial');
      },
      onResume: () => game?.resume(),
      onQuit: () => {
        game?.dispose();
        game = null;
        onlineOptions = null;
        ui.showMenu();
        ui.refreshStatsPanels();
      },
      onSettingsChange: (s) => {
        saveSettings(s);
        game?.applySettings(s);
      },
      onBuy: (item: WeaponId | 'armor' | 'kit') => game?.purchaseItem(item),
      onCloseBuy: () => game?.closeBuyMenu(),
      onConnect: (rawUrl: string) => {
        const target = parseServer(rawUrl);
        const name = ui.currentCallsign;
        settings.playerName = name;
        saveSettings(settings);
        ui.setOnlineStatus('CONNECTING · AUTHORITATIVE SERVER', 'connecting');
        deploy('defusal', ui.currentMap, { url: target.url, name, mapId: ui.currentMap, code: target.code });
      },
    });

    // Cloud is optional: the menu must not wait for it. The profile panel
    // restores the session lazily and reports failures inside the panel.
    setBootProgress(75, 'FINALISING');

    markBooted();
    window.clearTimeout(watchdog);
    setBootProgress(100, backendEnabled ? 'READY' : 'READY · OFFLINE PRACTICE');
    loading?.classList.add('done');
    window.setTimeout(() => loading?.remove(), 600);
  } catch (error) {
    bootFailed(
      `Startup failed: ${error instanceof Error ? error.message : String(error)}. Check the browser console, then retry.`,
      error,
    );
  }
}

const watchdog = window.setTimeout(() => {
  if (booted) return;
  bootFailed(
    'Startup is taking too long. A required subsystem did not finish, so loading was stopped. Check the console, then retry.',
  );
}, BOOT_TIMEOUT_MS);

window.addEventListener('error', (event) => {
  if (booted) return;
  bootFailed(`Startup error: ${event.message || 'unknown error'}. Check the console, then retry.`, event.error);
});

window.addEventListener('unhandledrejection', (event) => {
  if (booted) return;
  const reason = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'unknown error');
  bootFailed(`Startup promise rejected: ${reason}. Check the console, then retry.`, event.reason);
});

void boot();



window.addEventListener('beforeunload', () => game?.dispose());

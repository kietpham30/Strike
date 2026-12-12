import type { GameMode, MatchPhase, Team } from '@/shared/protocol';
import { WEAPONS, SKINS, type WeaponId } from '@/shared/weapons';
import type { GameSettings, QualityPreset } from '@/core/settings';
import { QUALITY_PROFILES } from '@/core/settings';
import { MAP_LIST } from '@/maps';
import { loadStats, resetStats } from '@/core/stats';
import type { KillFeedEntry } from '@/game/localMatch';
import {
  backendEnabled,
  currentUser,
  fetchLeaderboard,
  fetchProfile,
  fetchStats,
  signInWithEmail,
  signOut,
  signUpWithEmail,
} from '@/backend/supabase';

export interface ScoreRow {
  name: string;
  team: Team;
  kills: number;
  deaths: number;
  alive: boolean;
  isLocal: boolean;
  money: number;
}

export interface HudState {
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

export interface UICallbacks {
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

export class UIManager {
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
      this.setAuthStatus('NOT CONFIGURED');
      this.authNote('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then apply supabase/migrations to enable cloud accounts.');
      return;
    }
    try {
      const user = await currentUser();
      if (!user) {
        this.setAuthStatus('SIGNED OUT');
        this.authNote('Sign in to sync career stats, inventory and match history across devices.');
        return;
      }
      const [profile, stats] = await Promise.all([fetchProfile(user.id), fetchStats(user.id)]);
      this.setAuthStatus(profile?.callsign ?? 'SIGNED IN', true);
      this.authNote(
        stats
          ? `Cloud record: ${stats.matches} matches · ${stats.wins} wins · ${stats.kills} eliminations · ${stats.bestKills} best.`
          : `Signed in as ${user.email ?? 'operative'}. Cloud record is initialising.`,
      );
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
      this.setAuthStatus(result.ok ? 'ACCOUNT CREATED' : 'SIGN-UP FAILED', result.ok);
      this.authNote(result.message);
      if (result.ok) this.refreshLeaderboard();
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
      /* keep the local fallback */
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

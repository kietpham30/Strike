import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GameMode, MatchPhase, Team } from '@/shared/protocol';
import type { WeaponId } from '@/shared/weapons';
import { WEAPONS } from '@/shared/weapons';
import type { Vec3 } from '@/shared/math';
import type { GameSettings, QualityProfile } from '@/core/settings';
import { QUALITY_PROFILES, saveSettings } from '@/core/settings';
import { recordDeath, recordKill, recordMatchEnd, recordRoundWin } from '@/core/stats';
import { backendEnabled, submitMatch } from '@/backend/supabase';
import { buildMaterials, type MaterialSet } from '@/rendering/materials';
import { buildEnvironment, type EnvironmentRefs } from '@/rendering/environment';
import { FxManager } from '@/rendering/effects';
import { World } from '@/world/world';
import { getMap } from '@/maps';
import { AudioManager } from '@/audio/audio';
import { LocalPlayer } from '@/gameplay/combatant';
import { WeaponSystem } from '@/gameplay/weapons/weaponSystem';
import { LocalMatch, type MatchCallbacks } from './localMatch';
import { OnlineSession, type OnlineOptions } from './onlineSession';
import type { GameSession } from './session';
import { InputManager, type InputFrame } from '@/core/input';
import type { UIManager, HudState } from '@/ui/ui';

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

export class Game {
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

import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type { GameMode, MatchPhase, PlayerSnapshot, RoomInfo, ServerMessage, Side, Team } from '../shared/protocol';
import { otherTeam } from '../shared/protocol';
import type { Vec3 } from '../shared/math';
import { rayAabb, rayCapsule, v3, vadd, vdist, vmul, vnorm } from '../shared/math';
import type { WeaponId } from '../shared/weapons';
import { WEAPONS } from '../shared/weapons';
import { ECONOMY, MODE_CONFIGS, MatchClock, killMoney } from '../shared/match';
import { getMap } from '../src/maps';
import type { Aabb } from '../shared/math';
import type { BombState } from '../src/gameplay/bomb';

const PORT = Number(process.env.PORT ?? 8080);
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 10;
const TICK_HZ = 30;

interface Ammo {
  mag: number;
  reserve: number;
}

interface SPlayer {
  id: string;
  name: string;
  team: Team;
  side: Side;
  pos: Vec3;
  yaw: number;
  pitch: number;
  crouch: boolean;
  hp: number;
  armor: number;
  money: number;
  kills: number;
  deaths: number;
  weapon: WeaponId;
  loadout: WeaponId[];
  ammo: Map<WeaponId, Ammo>;
  alive: boolean;
  hasBomb: boolean;
  hasKit: boolean;
  lastFire: number;
  lastReload: number;
  reloadEnd: number;
  lastInput: number;
  plantHeld: boolean;
  defuseHeld: boolean;
  ws: WebSocket;
}

interface Room {
  code: string;
  mapId: string;
  mode: GameMode;
  hostId: string;
  players: Map<string, SPlayer>;
  clock: MatchClock;
  attackTeam: Team;
  defendTeam: Team;
  bomb: BombState;
  plantProgress: number;
  defuseProgress: number;
  roundEndTimer: number;
  matchEndTimer: number;
  notifiedRound: number;
  snapshotAccum: number;
  tickTimer: ReturnType<typeof setInterval> | null;
}

const rooms = new Map<string, Room>();
const sockets = new WeakMap<WebSocket, { roomCode: string; playerId: string }>();

function mapData(mapId: string) {
  const map = getMap(mapId);
  const boxes: Aabb[] = [];
  for (const b of map.boxes) {
    if (b.solid === false) continue;
    boxes.push({
      min: v3(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2),
      max: v3(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2),
    });
  }
  return { map, boxes };
}

function raycast(boxes: Aabb[], origin: Vec3, dir: Vec3, maxDist: number): number {
  let best = Infinity;
  for (const box of boxes) {
    const hit = rayAabb(origin, dir, box, maxDist);
    if (hit && hit.t > 0.01 && hit.t < best) best = hit.t;
  }
  if (dir.y < -1e-4) {
    const t = -origin.y / dir.y;
    if (t > 0 && t < best) best = t;
  }
  return best;
}

function lineOfSight(boxes: Aabb[], a: Vec3, b: Vec3): boolean {
  const dir = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-3) return true;
  const d = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
  return raycast(boxes, a, d, len - 0.25) >= len - 0.25;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function code(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function resetAmmo(p: SPlayer) {
  p.ammo.clear();
  for (const id of p.loadout) {
    const def = WEAPONS[id];
    if (!def || id === 'knife') continue;
    p.ammo.set(id, { mag: def.magSize, reserve: def.magSize * (id === 'pistol' ? 4 : 3) });
  }
  if (!p.ammo.has(p.weapon)) p.weapon = p.loadout.find((w) => w !== 'knife') ?? 'knife';
}

function giveWeapon(p: SPlayer, id: WeaponId) {
  if (!p.loadout.includes(id)) p.loadout.push(id);
  const def = WEAPONS[id];
  if (!def) return;
  if (id === 'knife' || id === 'grenade' || id === 'smoke') {
    if (id !== 'knife') p.ammo.set(id, { mag: 1, reserve: 0 });
    return;
  }
  p.ammo.set(id, { mag: def.magSize, reserve: def.magSize * 3 });
}

function sideOf(room: Room, team: Team): Side {
  return team === room.attackTeam ? 'attackers' : 'defenders';
}

function phaseOf(room: Room): MatchPhase {
  return room.clock.phase;
}

function playerSnapshot(p: SPlayer): PlayerSnapshot {
  const ammo = p.ammo.get(p.weapon);
  return {
    id: p.id,
    name: p.name,
    team: p.team,
    side: p.side,
    pos: { ...p.pos },
    yaw: p.yaw,
    pitch: p.pitch,
    crouch: p.crouch,
    hp: p.hp,
    armor: p.armor,
    alive: p.alive,
    weapon: p.weapon,
    money: p.money,
    hasBomb: p.hasBomb,
    hasKit: p.hasKit,
    kills: p.kills,
    deaths: p.deaths,
    score: p.kills,
    loadout: [...p.loadout],
    mag: ammo?.mag ?? 0,
    reserve: ammo?.reserve ?? 0,
  };
}

function roomInfo(room: Room): RoomInfo {
  return { code: room.code, mode: room.mode, map: room.mapId, hostId: room.hostId };
}

function snapshot(room: Room) {
  const planted = room.bomb.state === 'planted';
  const live = room.clock.phase === 'live';
  const timer = planted ? room.bomb.timer : live ? room.clock.timer : room.clock.phase === 'waiting' ? 0 : room.clock.timer;
  return {
    snapshot: {
      phase: room.clock.phase,
      timer,
      round: room.clock.round,
      scoreA: room.clock.scoreA,
      scoreB: room.clock.scoreB,
      maxRounds: room.clock.config.roundsToWin,
      bomb: {
        state: room.bomb.state,
        pos: room.bomb.pos ? { ...room.bomb.pos } : null,
        site: room.bomb.site,
        timer: room.bomb.timer,
        plantProgress: room.plantProgress,
        defuseProgress: room.defuseProgress,
      },
      room: roomInfo(room),
    },
    players: [...room.players.values()].map(playerSnapshot),
  };
}

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(room: Room, msg: ServerMessage) {
  for (const p of room.players.values()) send(p.ws, msg);
}

function broadcastState(room: Room) {
  const { snapshot: snap, players } = snapshot(room);
  broadcast(room, { t: 'state', snapshot: snap, players });
}

function spawnPoint(room: Room, p: SPlayer, index: number): Vec3 {
  const { map } = mapData(room.mapId);
  const pool = map.spawns[p.side];
  const s = pool[index % pool.length] ?? pool[0];
  return v3(s.x, 0.1, s.z);
}

function spawnPlayers(room: Room) {
  const counter: Record<Side, number> = { attackers: 0, defenders: 0 };
  for (const p of room.players.values()) {
    p.side = sideOf(room, p.team);
    const idx = counter[p.side]++;
    if (!p.alive) {
      p.loadout = ['pistol'];
      p.weapon = 'pistol';
      p.armor = 0;
      p.hasKit = false;
    }
    p.alive = true;
    p.hp = 100;
    p.hasBomb = false;
    p.pos = spawnPoint(room, p, idx);
    p.crouch = false;
    resetAmmo(p);
    p.plantHeld = false;
    p.defuseHeld = false;
  }
  const attackers = [...room.players.values()].filter((p) => p.side === 'attackers');
  if (attackers.length) {
    const carrier = attackers[Math.floor(Math.random() * attackers.length)];
    carrier.hasBomb = true;
    room.bomb = {
      state: 'carried',
      carrierId: carrier.id,
      pos: null,
      site: null,
      timer: 0,
      plantProgress: 0,
      defuseProgress: 0,
      defuserId: null,
      defusedByKit: false,
    };
  } else {
    room.bomb = {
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
  }
  room.plantProgress = 0;
  room.defuseProgress = 0;
}

function beginMatch(room: Room) {
  room.clock.startMatch();
  room.attackTeam = 'A';
  room.defendTeam = 'B';
  room.notifiedRound = -1;
  room.roundEndTimer = 0;
  room.matchEndTimer = 0;
  for (const p of room.players.values()) {
    p.money = ECONOMY.startMoney;
    p.loadout = ['pistol'];
    p.weapon = 'pistol';
    p.armor = 0;
    p.kills = 0;
    p.deaths = 0;
  }
  spawnPlayers(room);
  broadcast(room, { t: 'state', ...snapshot(room) });
}

function beginRound(room: Room) {
  spawnPlayers(room);
  room.notifiedRound = -1;
  broadcast(room, { t: 'state', ...snapshot(room) });
}

function finishRound(room: Room, winner: Team | null, reason: string) {
  if (room.clock.phase !== 'live') return;
  room.clock.endRound(winner, reason);
  for (const p of room.players.values()) {
    if (winner && p.team === winner) p.money = Math.min(ECONOMY.maxMoney, p.money + ECONOMY.winReward);
    else if (winner && p.team === otherTeam(winner)) p.money = Math.min(ECONOMY.maxMoney, p.money + ECONOMY.lossStreakBase);
  }
  broadcast(room, {
    t: 'roundEnd',
    winner,
    reason,
    scoreA: room.clock.scoreA,
    scoreB: room.clock.scoreB,
  });
  room.roundEndTimer = 5;
}

function endMatch(room: Room, winner: Team | null) {
  room.clock.endMatch(winner);
  room.matchEndTimer = 8;
  broadcast(room, { t: 'matchEnd', winner, scoreA: room.clock.scoreA, scoreB: room.clock.scoreB });
}

function checkElimination(room: Room) {
  if (room.clock.phase !== 'live' || room.bomb.state === 'defused' || room.bomb.state === 'exploded') return;
  const attackers = [...room.players.values()].filter((p) => p.alive && p.side === 'attackers').length;
  const defenders = [...room.players.values()].filter((p) => p.alive && p.side === 'defenders').length;
  if (defenders === 0) {
    finishRound(room, room.attackTeam, 'Defenders eliminated');
    return;
  }
  if (attackers === 0 && room.bomb.state !== 'planted') {
    finishRound(room, room.defendTeam, 'Attackers eliminated');
  }
}

function killPlayer(room: Room, killer: SPlayer | null, victim: SPlayer, weapon: WeaponId, headshot: boolean) {
  victim.alive = false;
  victim.hp = 0;
  victim.deaths++;
  victim.plantHeld = false;
  victim.defuseHeld = false;
  if (victim.hasBomb) {
    victim.hasBomb = false;
    room.bomb.state = 'dropped';
    room.bomb.carrierId = null;
    room.bomb.pos = { ...victim.pos };
    broadcast(room, { t: 'event', kind: 'dropped', pos: { ...victim.pos } });
  }
  if (killer) {
    killer.kills++;
    if (room.clock.phase === 'live') killer.money = Math.min(ECONOMY.maxMoney, killer.money + killMoney(weapon));
  }
  broadcast(room, {
    t: 'killed',
    killer: killer?.id ?? 'world',
    victim: victim.id,
    weapon,
    headshot,
  });
  checkElimination(room);
}

function resolveFire(room: Room, shooter: SPlayer, origin: Vec3, dir: Vec3, weapon: WeaponId) {
  if (!shooter.alive || room.clock.phase !== 'live') return;
  const def = WEAPONS[weapon];
  if (!def) return;
  if (!shooter.loadout.includes(weapon)) return;
  const now = Date.now() / 1000;
  const interval = 60 / Math.max(1, def.rpm);
  if (now - shooter.lastFire < interval * 0.85) return;
  if (now < shooter.reloadEnd) return;
  shooter.lastFire = now;
  const ammo = shooter.ammo.get(weapon);
  if (ammo && weapon !== 'knife') {
    if (ammo.mag <= 0) return;
    ammo.mag--;
  }
  shooter.weapon = weapon;

  const { boxes } = mapData(room.mapId);
  const pellets = def.pellets ?? 1;
  for (let pellet = 0; pellet < pellets; pellet++) {
    let d = dir;
    if (pellets > 1) {
      const right = vnorm({ x: -dir.z, y: 0, z: dir.x });
      const up = { x: right.y * dir.z - right.z * dir.y, y: right.z * dir.x - right.x * dir.z, z: right.x * dir.y - right.y * dir.x };
      const spread = def.spread * 1.6;
      d = vnorm({
        x: dir.x + (Math.random() - 0.5) * spread * 2 + right.x * (Math.random() - 0.5) * spread,
        y: dir.y + (Math.random() - 0.5) * spread + up.y * (Math.random() - 0.5) * spread,
        z: dir.z + (Math.random() - 0.5) * spread * 2 + right.z * (Math.random() - 0.5) * spread,
      });
    }
    let best = raycast(boxes, origin, d, def.range);
    let victim: SPlayer | null = null;
    let headshot = false;
    for (const target of room.players.values()) {
      if (target === shooter || !target.alive || target.team === shooter.team) continue;
      const height = target.crouch ? 1.16 : 1.72;
      const bodyT = rayCapsule(origin, d, target.pos, height, 0.42, best);
      const headY = target.pos.y + (target.crouch ? 0.98 : 1.57);
      const headT = rayCapsule(origin, d, { x: target.pos.x, y: headY - 0.2, z: target.pos.z }, 0.4, 0.16, best);
      const t = Math.min(bodyT ?? Infinity, headT ?? Infinity);
      if (t < best) {
        best = t;
        victim = target;
        headshot = headT !== null && headT === t;
      }
    }
    if (!victim) continue;

    let dmg = def.damage * (headshot ? def.headMult : 1);
    if (victim.armor > 0) {
      const absorbed = dmg * 0.5 * (1 - def.armorPen * 0.6);
      victim.armor = Math.max(0, victim.armor - dmg * 0.45);
      dmg -= absorbed;
    }
    victim.hp = clamp(victim.hp - dmg, 0, 100);
    send(victim.ws, { t: 'hit', victim: victim.id, damage: dmg, headshot, hp: victim.hp });
    if (victim !== shooter) {
      send(shooter.ws, { t: 'hit', victim: victim.id, damage: dmg, headshot, hp: victim.hp });
    }
    if (victim.hp <= 0) killPlayer(room, shooter, victim, weapon, headshot);
  }
}

function updateBomb(room: Room, dt: number) {
  if (room.clock.phase !== 'live') {
    room.plantProgress = 0;
    room.defuseProgress = 0;
    return;
  }
  const { map } = mapData(room.mapId);
  const planted = room.bomb.state === 'planted';
  if (!planted) {
    const planter = [...room.players.values()].find(
      (p) =>
        p.plantHeld &&
        p.alive &&
        p.side === 'attackers' &&
        p.hasBomb &&
        map.sites.some((s) => Math.hypot(p.pos.x - s.x, p.pos.z - s.z) <= s.radius),
    );
    if (planter) {
      room.plantProgress = Math.min(1, room.plantProgress + dt / 3.2);
      if (room.plantProgress >= 1) {
        const site = map.sites.find((s) => Math.hypot(planter.pos.x - s.x, planter.pos.z - s.z) <= s.radius)?.id ?? 'A';
        planter.hasBomb = false;
        room.bomb = {
          state: 'planted',
          carrierId: null,
          pos: { ...planter.pos },
          site,
          timer: MODE_CONFIGS.defusal.bombTime,
          plantProgress: 1,
          defuseProgress: 0,
          defuserId: null,
          defusedByKit: false,
        };
        room.plantProgress = 0;
        room.defuseProgress = 0;
        planter.money = Math.min(ECONOMY.maxMoney, planter.money + ECONOMY.plantReward);
        broadcast(room, { t: 'event', kind: 'planted', site });
      }
    } else {
      room.plantProgress = Math.max(0, room.plantProgress - dt * 2);
    }
    if (room.bomb.state === 'dropped' && room.bomb.pos) {
      for (const p of room.players.values()) {
        if (!p.alive || p.side !== 'attackers') continue;
        if (vdist(p.pos, room.bomb.pos) < 1.8) {
          p.hasBomb = true;
          room.bomb.state = 'carried';
          room.bomb.carrierId = p.id;
          room.bomb.pos = null;
          break;
        }
      }
    }
    return;
  }

  const bombPos = room.bomb.pos;
  if (!bombPos) return;
  const defuser = [...room.players.values()].find(
    (p) => p.defuseHeld && p.alive && p.side === 'defenders' && vdist(p.pos, bombPos) < 2.2,
  );
  if (defuser) {
    const duration = defuser.hasKit ? MODE_CONFIGS.defusal.defuseKitTime : MODE_CONFIGS.defusal.defuseTime;
    room.defuseProgress = Math.min(1, room.defuseProgress + dt / duration);
    if (room.defuseProgress >= 1) {
      room.bomb.state = 'defused';
      room.bomb.defusedByKit = defuser.hasKit;
      defuser.money = Math.min(ECONOMY.maxMoney, defuser.money + ECONOMY.defuseReward);
      broadcast(room, { t: 'event', kind: 'defused' });
      finishRound(room, room.defendTeam, 'Bomb defused');
      return;
    }
  } else {
    room.defuseProgress = Math.max(0, room.defuseProgress - dt * 1.6);
  }

  room.bomb.timer -= dt;
  if (room.bomb.timer <= 0) {
    room.bomb.state = 'exploded';
    broadcast(room, { t: 'event', kind: 'exploded', pos: bombPos });
    const { boxes } = mapData(room.mapId);
    for (const victim of room.players.values()) {
      if (!victim.alive) continue;
      const d = vdist(victim.pos, bombPos);
      if (d > 20) continue;
      if (!lineOfSight(boxes, bombPos, { x: victim.pos.x, y: victim.pos.y + 1.2, z: victim.pos.z })) continue;
      const dmg = 128 * Math.pow(1 - d / 20, 1.6);
      victim.hp = clamp(victim.hp - dmg, 0, 100);
      if (victim.hp <= 0) {
        victim.alive = false;
        victim.deaths++;
      }
    }
    finishRound(room, room.attackTeam, 'Target destroyed');
  }
}

function tickRoom(room: Room) {
  const dt = 1 / TICK_HZ;
  const events = room.clock.tick(dt, { planted: room.bomb.state === 'planted', exploded: false, defused: false });
  for (const ev of events) {
    if (ev.type === 'roundEnd') {
      // clock ended the round on time; award rewards & notify
      const hist = room.clock.history[room.clock.history.length - 1];
      if (hist && hist.round === room.clock.round) {
        for (const p of room.players.values()) {
          if (hist.winner && p.team === hist.winner) p.money = Math.min(ECONOMY.maxMoney, p.money + ECONOMY.winReward);
          else if (hist.winner) p.money = Math.min(ECONOMY.maxMoney, p.money + ECONOMY.lossStreakBase);
        }
        room.roundEndTimer = 5;
        broadcast(room, {
          t: 'roundEnd',
          winner: hist.winner,
          reason: hist.reason,
          scoreA: room.clock.scoreA,
          scoreB: room.clock.scoreB,
        });
      }
    }
  }
  updateBomb(room, dt);

  if (room.clock.phase === 'roundEnd') {
    room.roundEndTimer -= dt;
    if (room.roundEndTimer <= 0) {
      room.clock.nextRound(() => {
        const t = room.attackTeam;
        room.attackTeam = room.defendTeam;
        room.defendTeam = t;
      });
      const nextPhase = phaseOf(room);
      if (nextPhase === 'matchEnd') {
        room.matchEndTimer = 8;
        broadcast(room, {
          t: 'matchEnd',
          winner: room.clock.scoreA > room.clock.scoreB ? 'A' : room.clock.scoreB > room.clock.scoreA ? 'B' : null,
          scoreA: room.clock.scoreA,
          scoreB: room.clock.scoreB,
        });
      } else {
        beginRound(room);
      }
    }
  }

  if (room.clock.phase === 'matchEnd') {
    room.matchEndTimer -= dt;
    if (room.matchEndTimer <= 0 && room.players.size >= MIN_PLAYERS) {
      beginMatch(room);
    }
  }

  if (room.clock.phase === 'freeze') {
    // freeze timer handled by clock; snapshot cadence below
  }
  if (room.clock.phase === 'live') {
    const now = Date.now() / 1000;
    for (const p of room.players.values()) {
      if (p.reloadEnd > 0 && now >= p.reloadEnd) {
        const ammo = p.ammo.get(p.weapon);
        const def = WEAPONS[p.weapon];
        if (ammo && def) {
          const need = def.magSize - ammo.mag;
          const take = Math.min(need, ammo.reserve);
          ammo.mag += take;
          ammo.reserve -= take;
        }
        p.reloadEnd = 0;
      }
    }
  }

  room.snapshotAccum += dt;
  if (room.snapshotAccum >= 1 / 15) {
    room.snapshotAccum = 0;
    broadcastState(room);
  }
}

function startRoomLoop(room: Room) {
  if (room.tickTimer) return;
  room.tickTimer = setInterval(() => {
    if (room.players.size === 0) {
      if (room.tickTimer) clearInterval(room.tickTimer);
      room.tickTimer = null;
      rooms.delete(room.code);
      return;
    }
    if (room.clock.phase === 'waiting') {
      if (room.players.size >= MIN_PLAYERS) beginMatch(room);
      else {
        room.snapshotAccum += 1 / TICK_HZ;
        if (room.snapshotAccum >= 1 / 5) {
          room.snapshotAccum = 0;
          broadcastState(room);
        }
      }
      return;
    }
    try {
      tickRoom(room);
    } catch (err) {
      console.error('room tick failed', room.code, err);
    }
  }, 1000 / TICK_HZ);
}

function createPlayer(id: string, name: string, team: Team, room: Room, ws: WebSocket): SPlayer {
  const p: SPlayer = {
    id,
    name: name.slice(0, 16) || 'OPERATIVE',
    team,
    side: sideOf(room, team),
    pos: v3(0, 0.1, 0),
    yaw: 0,
    pitch: 0,
    crouch: false,
    hp: 100,
    armor: 0,
    money: ECONOMY.startMoney,
    kills: 0,
    deaths: 0,
    weapon: 'pistol',
    loadout: ['pistol', 'knife'],
    ammo: new Map(),
    alive: true,
    hasBomb: false,
    hasKit: false,
    lastFire: 0,
    lastReload: 0,
    reloadEnd: 0,
    lastInput: Date.now() / 1000,
    plantHeld: false,
    defuseHeld: false,
    ws,
  };
  resetAmmo(p);
  return p;
}

function findRoomFor(mapId: string, mode: GameMode): Room | null {
  for (const room of rooms.values()) {
    if (room.players.size >= MAX_PLAYERS) continue;
    if (room.mapId !== mapId || room.mode !== mode) continue;
    if (room.clock.phase !== 'waiting') continue;
    return room;
  }
  return null;
}

function makeRoom(hostId: string, mode: GameMode, mapId: string): Room {
  let newCode = code();
  while (rooms.has(newCode)) newCode = code();
  const room: Room = {
    code: newCode,
    mapId,
    mode,
    hostId,
    players: new Map(),
    clock: new MatchClock(MODE_CONFIGS.defusal),
    attackTeam: 'A',
    defendTeam: 'B',
    bomb: {
      state: 'carried',
      carrierId: null,
      pos: null,
      site: null,
      timer: 0,
      plantProgress: 0,
      defuseProgress: 0,
      defuserId: null,
      defusedByKit: false,
    },
    plantProgress: 0,
    defuseProgress: 0,
    roundEndTimer: 0,
    matchEndTimer: 0,
    notifiedRound: -1,
    snapshotAccum: 0,
    tickTimer: null,
  };
  rooms.set(newCode, room);
  startRoomLoop(room);
  return room;
}

function pickTeam(room: Room): Team {
  let a = 0;
  let b = 0;
  for (const p of room.players.values()) {
    if (p.team === 'A') a++;
    else b++;
  }
  return a <= b ? 'A' : 'B';
}

function removeFromRoom(ws: WebSocket) {
  const link = sockets.get(ws);
  if (!link) return;
  sockets.delete(ws);
  const room = rooms.get(link.roomCode);
  if (!room) return;
  const player = room.players.get(link.playerId);
  room.players.delete(link.playerId);
  if (room.hostId === link.playerId) {
    const next = room.players.values().next().value as SPlayer | undefined;
    room.hostId = next?.id ?? '';
  }
  if (player?.hasBomb) {
    room.bomb.state = 'dropped';
    room.bomb.carrierId = null;
    room.bomb.pos = { ...player.pos };
    broadcast(room, { t: 'event', kind: 'dropped', pos: { ...player.pos } });
  }
  if (room.players.size < MIN_PLAYERS && room.clock.phase !== 'waiting') {
    room.clock = new MatchClock(MODE_CONFIGS.defusal);
    room.attackTeam = 'A';
    room.defendTeam = 'B';
    room.bomb = {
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
    for (const p of room.players.values()) {
      p.alive = true;
      p.hp = 100;
      p.money = ECONOMY.startMoney;
      p.loadout = ['pistol'];
      p.weapon = 'pistol';
      p.armor = 0;
      p.kills = 0;
      p.deaths = 0;
      resetAmmo(p);
    }
    broadcastState(room);
  }
  broadcast(room, { t: 'state', ...snapshot(room) });
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.players.size, 0) }));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('Blacksite authoritative game server. Connect over WebSocket.');
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let msg: unknown;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      send(ws, { t: 'error', message: 'Malformed payload' });
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const m = msg as Record<string, unknown>;
    if (m.t === 'ping' && typeof m.ts === 'number') {
      send(ws, { t: 'pong', ts: m.ts });
      return;
    }
    if (m.t === 'hello') {
      if (sockets.has(ws)) {
        send(ws, { t: 'error', message: 'Already joined' });
        return;
      }
      const name = typeof m.name === 'string' ? m.name : 'OPERATIVE';
      const mode: GameMode = 'defusal';
      const mapId = typeof m.map === 'string' ? m.map : 'industrial';
      const requested = typeof m.code === 'string' ? m.code.toUpperCase() : '';
      let room: Room | null = null;
      if (requested) {
        room = rooms.get(requested) ?? null;
        if (!room) {
          send(ws, { t: 'error', message: `No room ${requested}` });
          return;
        }
        if (room.players.size >= MAX_PLAYERS) {
          send(ws, { t: 'error', message: 'Room is full' });
          return;
        }
      } else {
        room = findRoomFor(mapId, mode) ?? makeRoom('', mode, mapId);
      }
      const id = randomUUID();
      if (!room.hostId) room.hostId = id;
      const player = createPlayer(id, name, pickTeam(room), room, ws);
      room.players.set(id, player);
      sockets.set(ws, { roomCode: room.code, playerId: id });
      if (room.clock.phase === 'waiting') {
        const counter: Record<Side, number> = { attackers: 0, defenders: 0 };
        for (const p of room.players.values()) {
          p.side = sideOf(room, p.team);
          p.pos = spawnPoint(room, p, counter[p.side]++);
        }
      } else {
        const counter: Record<Side, number> = { attackers: 0, defenders: 0 };
        for (const p of room.players.values()) {
          if (p.side === player.side) counter[p.side]++;
        }
        player.pos = spawnPoint(room, player, counter[player.side]);
        player.hp = 100;
        player.alive = true;
      }
      send(ws, { t: 'welcome', playerId: id, ...snapshot(room) });
      broadcast(room, { t: 'state', ...snapshot(room) });
      return;
    }

    const link = sockets.get(ws);
    if (!link) {
      send(ws, { t: 'error', message: 'Send hello first' });
      return;
    }
    const room = rooms.get(link.roomCode);
    const player = room?.players.get(link.playerId);
    if (!room || !player) return;
    player.lastInput = Date.now() / 1000;

    const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    if (m.t === 'input') {
      const pos = m.pos as Vec3 | undefined;
      if (!pos || !num(pos.x) || !num(pos.y) || !num(pos.z)) return;
      const dtMax = 0.25;
      const dist = Math.hypot(pos.x - player.pos.x, pos.y - player.pos.y, pos.z - player.pos.z);
      if (dist > 14 * dtMax && room.clock.phase !== 'freeze') return;
      if (pos.y < -1 || pos.y > 8) return;
      player.pos = { x: clamp(pos.x, -150, 150), y: clamp(pos.y, -0.5, 8), z: clamp(pos.z, -150, 150) };
      if (num(m.yaw)) player.yaw = m.yaw;
      if (num(m.pitch)) player.pitch = clamp(m.pitch, -1.52, 1.52);
      player.crouch = m.crouch === true;
      if (typeof m.weapon === 'string' && player.loadout.includes(m.weapon as WeaponId)) player.weapon = m.weapon as WeaponId;
      return;
    }
    if (m.t === 'fire') {
      const origin = m.origin as Vec3 | undefined;
      const dir = m.dir as Vec3 | undefined;
      const weapon = m.weapon as WeaponId;
      if (!origin || !dir || !num(origin.x) || !num(dir.x)) return;
      if (!WEAPONS[weapon] || typeof weapon !== 'string') return;
      resolveFire(room, player, origin, vnorm(dir), weapon);
      return;
    }
    if (m.t === 'reload') {
      if (!player.alive) return;
      const def = WEAPONS[player.weapon];
      const ammo = player.ammo.get(player.weapon);
      if (!def || !ammo || player.weapon === 'knife') return;
      if (ammo.mag >= def.magSize || ammo.reserve <= 0 || player.reloadEnd > 0) return;
      player.reloadEnd = Date.now() / 1000 + def.reloadTime;
      return;
    }
    if (m.t === 'buy') {
      if (room.clock.phase !== 'freeze' || !player.alive) return;
      const item = m.item;
      if (item === 'armor') {
        if (player.armor >= 100 || player.money < ECONOMY.armorPrice) return;
        player.money -= ECONOMY.armorPrice;
        player.armor = 100;
        return;
      }
      if (item === 'kit') {
        if (player.side !== 'defenders' || player.hasKit || player.money < ECONOMY.kitPrice) return;
        player.money -= ECONOMY.kitPrice;
        player.hasKit = true;
        return;
      }
      if (typeof item !== 'string') return;
      const def = WEAPONS[item as WeaponId];
      if (!def || def.slot === 'melee' || def.slot === 'secondary') return;
      if (player.loadout.includes(def.id) || player.money < def.price) return;
      player.money -= def.price;
      giveWeapon(player, def.id);
      player.weapon = def.id;
      return;
    }
    if (m.t === 'plant') {
      player.plantHeld = m.holding === true;
      return;
    }
    if (m.t === 'defuse') {
      player.defuseHeld = m.holding === true;
      return;
    }
    if (m.t === 'pickup') {
      if (room.bomb.state === 'dropped' && room.bomb.pos && player.side === 'attackers' && player.alive && vdist(player.pos, room.bomb.pos) < 1.8) {
        player.hasBomb = true;
        room.bomb.state = 'carried';
        room.bomb.carrierId = player.id;
        room.bomb.pos = null;
      }
      return;
    }
    if (m.t === 'ready') {
      return;
    }
  });

  ws.on('close', () => removeFromRoom(ws));
  ws.on('error', () => removeFromRoom(ws));
});

server.listen(PORT, () => {
  console.log(`Blacksite server listening on :${PORT} (ws + /health)`);
});

process.on('SIGINT', () => {
  for (const room of rooms.values()) if (room.tickTimer) clearInterval(room.tickTimer);
  wss.close();
  server.close(() => process.exit(0));
});

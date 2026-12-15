// Multiplayer relay for the island world: a Cloudflare Worker + Durable Object (PartyServer), deployed with wrangler.
// Deliberately small and defensive: it keeps who is here, relays everyone's latest pose, runs race lobbies and
// times races, and (in one extra instance, "_records") keeps the global race leaderboards.
// No accounts, no chat. Every message is size-checked, rate-limited and sanitised.
import {Server,routePartykitRequest,type Connection} from 'partyserver';
// Same callsign rules as the settings panel (a name the panel accepts is a name the relay accepts).
import {isCleanCallsign,HOUSE_CALLSIGN} from '../src/save/names.js';
// The shared world schedule (weather + rare events): the same pure rules the browser uses offline.
import {createSky,advanceSky,forceSky} from '../src/live/schedule.js';
// Races: hostless lobbies, a shared start time, server-stamped checkpoints, light validation and leaderboards.
import {createRaces,join,ready,leave,solo,checkpoint,tick as tickRaces,publicRace,boardInsert,RACE} from '../src/race/lobby.js';
import {courseById} from '../src/race/courses.js';
const RECORDS = '_records';

const MAX_PLAYERS = 25;
const MAX_MESSAGE = 512;        // bytes
const MAX_RATE = 24;            // messages per second per player (clients send ~10)
const MODES = ['plane', 'foot', 'boat'] as const;
type Mode = (typeof MODES)[number];

/** One player's public state. Positions are metres, angles radians. */
/** px/py/pz/ph: where this player's aircraft is parked while they are on foot or at sea (optional). */
export type Pose = { m: Mode; x: number; y: number; z: number; h: number; p: number; r: number; v: number; s?: number; px?: number; py?: number; pz?: number; ph?: number; k?: number; q?: number };
type Player = { callsign: string; color: string; pose: Pose | null };
type Sky = ReturnType<typeof createSky>;

// Client -> server
export type ClientMsg =
  | { t: 'hello'; callsign: string; color: string }
  | { t: 'pose'; pose: Pose }
  | { t: 'force'; weather?: string; event?: string }
  | { t: 'race'; a: 'join' | 'ready' | 'leave' | 'solo' | 'cp'; course?: string; on?: boolean; k?: number; time?: number };
// Server -> client
export type ServerMsg =
  | { t: 'welcome'; id: string; room: string; players: { id: string; callsign: string; color: string; pose: Pose | null }[]; now: number; sky: Sky; races: ReturnType<typeof publicRace>[] }
  | { t: 'world'; now: number; sky: Sky }
  | { t: 'join'; id: string; callsign: string; color: string }
  | { t: 'pose'; id: string; pose: Pose }
  | { t: 'leave'; id: string }
  | { t: 'full'; next: string }
  | { t: 'race'; a: 'state'; race: ReturnType<typeof publicRace> }
  | { t: 'race'; a: 'gone'; id: number }
  | { t: 'race'; a: 'error'; error: string; course?: string }
  | { t: 'race'; a: 'verified'; course: string; ok: boolean; time: number; rank: number; board: BoardEntry[] | null };
type BoardEntry = { callsign: string; color: string; t: number; date: string };
/** A race as src/race/lobby.js keeps it (that file is plain JS shared with the tests). */
type RaceT = { id: number; course: string; phase: 'lobby' | 'race' | 'done'; solo: boolean; created: number; deadline: number; start: number; firstFin: number; endAt: number; entrants: { id: string; callsign: string; color: string; ready: boolean; k: number; dnf: boolean; fin: null | { t: number; server: number; ok: boolean } }[] };

const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
function cleanCallsign(v: unknown) { const s = typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) : ''; return s.length >= 2 && s !== HOUSE_CALLSIGN && isCleanCallsign(s) ? s : 'GUEST'; }
function cleanColor(v: unknown) { return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : '#e0804f'; }
function cleanPose(v: unknown): Pose | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!MODES.includes(o.m as Mode)) return null;
  const x = num(o.x, -3000, 3000), y = num(o.y, -50, 2000), z = num(o.z, -3000, 3000), h = num(o.h, -1e4, 1e4), p = num(o.p, -3.2, 3.2), r = num(o.r, -3.2, 3.2), sp = num(o.v, -100, 200);
  if (x === null || y === null || z === null || h === null || p === null || r === null || sp === null) return null;
  const pose: Pose = { m: o.m as Mode, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), h: +h.toFixed(3), p: +p.toFixed(3), r: +r.toFixed(3), v: +sp.toFixed(2) };
  const s = num(o.s, 0, 15); if (s !== null) pose.s = Math.round(s); // boat index when sailing
  // Mission cargo kind (1..7) and passenger aboard (1..3), so others can see them; nothing else about the job is shared.
  const k = num(o.k, 0, 7), q = num(o.q, 0, 3); if (k) pose.k = Math.round(k); if (q) pose.q = Math.round(q);
  const px = num(o.px, -3000, 3000), py = num(o.py, -50, 2000), pz = num(o.pz, -3000, 3000), ph = num(o.ph, -1e4, 1e4);
  if (pose.m !== 'plane' && px !== null && py !== null && pz !== null && ph !== null) Object.assign(pose, { px: +px.toFixed(2), py: +py.toFixed(2), pz: +pz.toFixed(2), ph: +ph.toFixed(3) });
  return pose;
}

export class World extends Server {
  players = new Map<string, Player>();
  rate = new Map<string, { t: number; n: number }>();
  /** The room's weather and world-event schedule. Created when the first explorer arrives. */
  sky: Sky | null = null;
  /** Race lobbies and running races in this room (solo time trials too, which are never broadcast). */
  races = createRaces() as unknown as { seq: number; list: RaceT[] };
  get roomId() { return this.name; }
  /** Bring the schedule up to now; when something changed, tell everyone (clients also run the same rules). */
  tick(now = Date.now()) {
    if (!this.sky) { this.sky = createSky(now); return; }
    if (advanceSky(this.sky, now)) this.relay({ t: 'world', now, sky: this.sky });
  }

  /** Room "world" overflows into "world-2", "world-3"… so a busy moment never lags. */
  nextRoom() { const m = /^(.*?)-(\d+)$/.exec(this.roomId); return m ? `${m[1]}-${+m[2] + 1}` : `${this.roomId}-2`; }

  onConnect(conn: Connection) {
    if (this.roomId.startsWith('_')) { conn.close(4001, 'not a room'); return; }
    if (this.players.size >= MAX_PLAYERS) { this.send(conn, { t: 'full', next: this.nextRoom() }); conn.close(4000, 'room full'); return; }
    // The player is added on 'hello' (so we know their callsign); until then they only receive.
  }

  onMessage(sender: Connection, raw: string | ArrayBuffer | ArrayBufferView) {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return;
    const now = Date.now(), r = this.rate.get(sender.id) ?? { t: now, n: 0 };
    if (now - r.t > 1000) { r.t = now; r.n = 0; } r.n++; this.rate.set(sender.id, r);
    if (r.n > MAX_RATE) return;
    let msg: ClientMsg; try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    // No timers: the schedule moves forward on the traffic that is flowing anyway (poses, heartbeats).
    this.tick(now);
    if (msg.t === 'race') { this.race(sender, msg, now); return; }
    if (msg.t === 'force') {
      // Developer controls, only in rooms named dev-…: force a weather type or start an event for everyone.
      if (!this.roomId.startsWith('dev') || !this.sky || !this.players.has(sender.id)) return;
      forceSky(this.sky, now, { weather: typeof msg.weather === 'string' ? msg.weather : undefined, event: typeof msg.event === 'string' ? msg.event : undefined });
      this.relay({ t: 'world', now, sky: this.sky });
      return;
    }
    if (msg.t === 'hello') {
      const existed = this.players.has(sender.id);
      if (!existed && this.players.size >= MAX_PLAYERS) { this.send(sender, { t: 'full', next: this.nextRoom() }); sender.close(4000, 'room full'); return; }
      const p: Player = { callsign: cleanCallsign(msg.callsign), color: cleanColor(msg.color), pose: this.players.get(sender.id)?.pose ?? null };
      this.players.set(sender.id, p);
      this.send(sender, { t: 'welcome', id: sender.id, room: this.roomId, players: [...this.players].filter(([id]) => id !== sender.id).map(([id, q]) => ({ id, callsign: q.callsign, color: q.color, pose: q.pose })), now, sky: this.sky!, races: this.races.list.filter(r => !r.solo).map(publicRace) });
      this.relay({ t: 'join', id: sender.id, callsign: p.callsign, color: p.color }, [sender.id]);
    } else if (msg.t === 'pose') {
      const p = this.players.get(sender.id); if (!p) return;
      const pose = cleanPose(msg.pose); if (!pose) return;
      p.pose = pose; this.relay({ t: 'pose', id: sender.id, pose }, [sender.id]);
    }
  }

  onClose(conn: Connection) { this.drop(conn.id); }
  onError(conn: Connection) { this.drop(conn.id); }
  drop(id: string) {
    this.rate.delete(id);
    // Leaving the room mid-race is a DNF; it never holds up anyone else.
    const r = leave(this.races, id, Date.now()) as RaceT | null; if (r && !r.solo) this.relay({ t: 'race', a: 'state', race: publicRace(r) });
    if (this.players.delete(id)) this.relay({ t: 'leave', id });
    this.raceTick();
  }

  /* ------------------------------------------------------------------ races */
  race(sender: Connection, msg: Extract<ClientMsg, { t: 'race' }>, now: number) {
    const p = this.players.get(sender.id); if (!p) return;
    const me = { id: sender.id, callsign: p.callsign, color: p.color };
    let touched: RaceT | null = null;
    if (msg.a === 'join' || msg.a === 'solo') {
      if (typeof msg.course !== 'string' || !courseById(msg.course)) return;
      const res = msg.a === 'join' ? join(this.races, msg.course, me, now) : solo(this.races, msg.course, me, now);
      if (res.error) { this.send(sender, { t: 'race', a: 'error', error: res.error, course: msg.course }); return; }
      touched = (res.race as RaceT | undefined) ?? null;
    } else if (msg.a === 'ready') touched = ready(this.races, sender.id, !!msg.on) as RaceT | null;
    else if (msg.a === 'leave') touched = leave(this.races, sender.id, now) as RaceT | null;
    else if (msg.a === 'cp') {
      if (typeof msg.k !== 'number' || typeof msg.time !== 'number') return;
      const res = checkpoint(this.races, sender.id, msg.k, msg.time, now); if (!res) return;
      touched = res.race as RaceT;
      if (res.finished) void this.verify(sender, res.race.course, res.finished);
    }
    if (touched && !touched.solo) this.relay({ t: 'race', a: 'state', race: publicRace(touched) });
    this.raceTick(now);
  }
  /** A finished run: tell the racer whether it checked out, and put verified times on the global board. */
  async verify(conn: Connection, course: string, e: { callsign: string; color: string; fin: { t: number; ok: boolean } | null }) {
    if (!e.fin) return;
    let rank = 0, board: BoardEntry[] | null = null;
    if (e.fin.ok && e.callsign !== 'GUEST') {
      try { const res = await this.records().submit(course, { callsign: e.callsign, color: e.color, t: e.fin.t, date: new Date().toISOString().slice(0, 10) }); rank = res.rank; board = res.board; } catch (err) { console.log("race records unavailable:", String(err)); /* still a verified run */ }
    }
    this.send(conn, { t: 'race', a: 'verified', course, ok: e.fin.ok, time: e.fin.t, rank, board });
  }
  /** Move the races along, tell the room what changed, and wake up again when the next thing is due. */
  raceTick(now = Date.now()) {
    const { changed, dropped } = tickRaces(this.races, now) as { changed: RaceT[]; dropped: RaceT[] };
    for (const r of changed) if (!r.solo) this.relay({ t: 'race', a: 'state', race: publicRace(r) });
    for (const r of dropped) if (!r.solo) this.relay({ t: 'race', a: 'gone', id: r.id });
    const due = this.races.list.map(r => r.phase === 'lobby' ? r.deadline : r.phase === 'race' ? (r.firstFin ? r.firstFin + RACE.finishGrace : r.start + 120_000) : r.endAt + RACE.keepDone + 50);
    if (due.length) void this.ctx.storage.setAlarm(Math.max(now + 250, Math.min(...due)));
  }
  onAlarm() { this.raceTick(); }

  /* ------------------------------------------------------- leaderboards */
  // One extra instance of this class, named "_records", holds every course's board (rooms call it directly;
  // it is never a room anyone can join, and nothing outside the relay can write to it).
  records() { const ns = (this.env as Env).World; return ns.get(ns.idFromName(RECORDS)) as unknown as { submit(course: string, e: BoardEntry): Promise<{ rank: number; board: BoardEntry[] }>; board(course: string): Promise<BoardEntry[]> }; }
  async submit(course: string, entry: BoardEntry) {
    if (!courseById(course)) return { rank: 0, board: [] };
    const key = 'board:' + course, res = boardInsert((await this.ctx.storage.get<BoardEntry[]>(key)) ?? [], entry);
    await this.ctx.storage.put(key, res.board); return { rank: res.rank, board: res.board };
  }
  async board(course: string) { return courseById(course) ? (await this.ctx.storage.get<BoardEntry[]>('board:' + course)) ?? [] : []; }

  send(conn: Connection, m: ServerMsg) { conn.send(JSON.stringify(m)); }
  relay(m: ServerMsg, without: string[] = []) { this.broadcast(JSON.stringify(m), without); }

  /** GET https://…/parties/world/<room> → how many explorers are online (cheap, for a counter before joining). */
  async onRequest(req: Request) {
    if (req.method !== 'GET') return new Response('Method not allowed', { status: 405 });
    // ?board=<course>: the global leaderboard for one course (read-only, cheap, cacheable for a few seconds).
    const board = new URL(req.url).searchParams.get('board');
    if (board !== null) {
      if (!courseById(board)) return new Response('Unknown course', { status: 404, headers: { 'access-control-allow-origin': '*' } });
      let list: BoardEntry[] = []; try { list = await this.records().board(board); } catch { /* none yet */ }
      return new Response(JSON.stringify({ course: board, board: list }), { headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'max-age=5' } });
    }
    // The boarding screen peeks here too, so it can show the room's shared weather before take-off.
    const now = Date.now(); if (this.players.size) this.tick(now);
    return new Response(JSON.stringify({ room: this.roomId, players: this.players.size, max: MAX_PLAYERS, now, sky: this.players.size ? this.sky : null }), { headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
  }
}

type Env = { World: DurableObjectNamespace<World> };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, OPTIONS' };
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    return (await routePartykitRequest(request, env as unknown as Record<string, unknown>)) ?? new Response('Island world relay. Nothing to see here.', { status: 404, headers: CORS });
  },
};

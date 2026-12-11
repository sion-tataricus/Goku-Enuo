// Core simulation types, geometry, and state helpers.
// Coordinates: arena center (0,0), radius ARENA_R. North is -y (up on screen).
// Angles are radians in screen space: 0 = east, -PI/2 = north, PI/2 = south.

export const ARENA_R = 20;
export const RUN_SPEED = 6;
export const SPRINT_SPEED = 7.9;

export type Pos = "MT" | "ST" | "H1" | "H2" | "D1" | "D2" | "D3" | "D4";
export const POSITIONS: Pos[] = ["MT", "ST", "H1", "H2", "D1", "D2", "D3", "D4"];
export type Role = "tank" | "healer" | "melee" | "ranged";

export const ROLE_OF: Record<Pos, Role> = {
MT: "tank", ST: "tank", H1: "healer", H2: "healer",
D1: "melee", D2: "melee", D3: "ranged", D4: "ranged",
};
export const MT_GROUP: Pos[] = ["MT", "H1", "D1", "D3"];
export const ST_GROUP: Pos[] = ["ST", "H2", "D2", "D4"];
export const groupOf = (p: Pos): "MT" | "ST" => (MT_GROUP.includes(p)? "MT": "ST");
// 拡散波動 pairs (ぬけまる式): MT-D3 north, H1-D1 west, H2-D4 east, ST-D2 south.
export const PAIRS: { members: [Pos, Pos]; angle: number; label: string}[] = [
{ members: ["MT", "D3"], angle: -Math.PI / 2, label: "北"},
{ members: ["H2", "D4"], angle: 0, label: "東"},
{ members: ["ST", "D2"], angle: Math.PI / 2, label: "南"},
{ members: ["H1", "D1"], angle: Math.PI, label: "西"},
];
export const pairOf = (p: Pos) => PAIRS.find((pr) => pr.members.includes(p))?? PAIRS[0]!;
// 基本散開 (clock spots): 北列 D3・MT・D4 / 中央 H1(西)・H2(東) / 南列 D1・ST・D2
export const CLOCK_ANGLE: Record<Pos, number> = {
MT: -Math.PI / 2, D4: -Math.PI / 4, H2: 0, D2: Math.PI / 4,
ST: Math.PI / 2, D1: (3 * Math.PI) / 4, H1: Math.PI, D3: (-3 * Math.PI) / 4,
};
export const CLOCK_LABEL: Record<Pos, string> = {
MT: "北(A)", D4: "北東(1)", H2: "東(B)", D2: "南東(2)",
ST: "南(C)", D1: "南西(3)", H1: "西(D)", D3: "北西(4)",
};

export interface Vec { x: number; y: number}
export const vec = (x: number, y: number): Vec => ({ x, y});
export const polar = (angle: number, r: number): Vec => vec(Math.cos(angle) * r, Math.sin(angle) * r);
export const add = (a: Vec, b: Vec): Vec => vec(a.x + b.x, a.y + b.y);
export const sub = (a: Vec, b: Vec): Vec => vec(a.x - b.x, a.y - b.y);
export const scale = (a: Vec, k: number): Vec => vec(a.x * k, a.y * k);
export const len = (a: Vec): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const norm = (a: Vec): Vec => {
const l = len(a);
return l < 1e-6? vec(0, 0): scale(a, 1 / l);
};
export const angleOf = (a: Vec): number => Math.atan2(a.y, a.x);
export const angleDiff = (a: number, b: number): number => {
let d = a - b;
while (d > Math.PI) d -= Math.PI * 2;
while (d < -Math.PI) d += Math.PI * 2;
return d;
};
// Left side when standing at `dir` (outward) and facing the boss (inward).
export const leftOfOutward = (dir: Vec): Vec => vec(-dir.y, dir.x);

// Seeded RNG (mulberry32) so a seed reproduces the same pattern sequence.
export function makeRng(seed: number) {
let a = seed >>> 0;
const next = () => {
a |= 0; a = (a + 0x6d2b79f5) | 0;
let t = Math.imul(a ^ (a >>> 15), 1 | a);
t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
return {
next,
int: (n: number) => Math.floor(next() * n),
pick: <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)]?? arr[0]!,
bool: () => next() < 0.5,
};
}
export type Rng = ReturnType<typeof makeRng>;

export type Shape =
| { kind: "circle"; x: number; y: number; r: number}
| { kind: "donut"; x: number; y: number; rIn: number; rOut: number}
| { kind: "sector"; x: number; y: number; angle: number; half: number; r: number}
| { kind: "capsule"; x1: number; y1: number; x2: number; y2: number; w: number};

export function pointInShape(p: Vec, s: Shape): boolean {
switch (s.kind) {
case "circle":
return Math.hypot(p.x - s.x, p.y - s.y) <= s.r;
case "donut": {
const d = Math.hypot(p.x - s.x, p.y - s.y);
return d >= s.rIn && d <= s.rOut;
}
case "sector": {
const d = Math.hypot(p.x - s.x, p.y - s.y);
if (d > s.r) return false;
if (d < 0.001) return true;
return Math.abs(angleDiff(Math.atan2(p.y - s.y, p.x - s.x), s.angle)) <= s.half;
}
case "capsule": {
const abx = s.x2 - s.x1, aby = s.y2 - s.y1;
const t = Math.max(0, Math.min(1, ((p.x - s.x1) * abx + (p.y - s.y1) * aby) / (abx * abx + aby * aby || 1)));
return Math.hypot(p.x - (s.x1 + abx * t), p.y - (s.y1 + aby * t)) <= s.w;
}
}
}

export interface Telegraph {
shape: Shape;
from: number;
until: number;
/** flash window after resolve */
flashUntil?: number;
color?: "orange" | "red" | "purple" | "cyan";
}

export interface CastEntry { name: string; start: number; end: number}
export interface GuideEntry { time: number; title: string; text: string}
export interface SpotEntry { from: number; until: number; x: number; y: number; label: string}
export interface BotPlan { time: number; x: number; y: number}

export interface Debuff { name: string; until: number; stacks?: number; color: string}

export interface Member {
pos: Pos;
x: number; y: number;
hp: number;
alive: boolean;
facing: number;
isPlayer: boolean;
marker: string | null;
markerUntil: number;
debuffs: Debuff[];
jumpUntil: number;
frozenUntil: number;
shackleUntil: number;
shackleHit: boolean;
moving: boolean;
/** for bot plan pointer */
planIdx: number;
/** chaos debuff expiry etc. */
vulnUntil: number;
chaseStacks: number;
}

export interface Entity {
id: number;
kind: "void" | "smallVoid" | "tower" | "add" | "bigAdd" | "light" | "chaosOrb" | "chaseOrb" | "puddle";
x: number; y: number;
r: number;
from: number;
until: number;
color?: string;
label?: string;
hp?: number;
maxHp?: number;
tetherTo?: Pos | null;
angle?: number;
update?: (s: State, dt: number) => void;
dead?: boolean;
}

export interface LogEntry { time: number; text: string; kind: "hit" | "info" | "good" | "wipe"}

export interface SimEvent { time: number; run: (s: State) => void; done?: boolean }

export interface Script {
casts: CastEntry[];
telegraphs: Telegraph[];
events: SimEvent[];
guides: GuideEntry[];
spots: SpotEntry[];
botPlans: Record<Pos, BotPlan[]>;
}

export interface State {
time: number;
playing: boolean;
speed: number;
playerPos: Pos;
members: Record<Pos, Member>;
entities: Entity[];
script: Script;
eventIdx: number;
log: LogEntry[];
hits: number;
wipe: string | null;
cleared: boolean;
enraged: boolean;
phase: "front" | "adds" | "back";
fall: boolean;
bossPresent: boolean;
bossHp: number;
bossMaxHp: number;
startedAt: number;
recorded: boolean;
// options snapshot
damageOn: boolean;
autoPause: boolean;
// player ability state
cds: Record<string, number>;
sprintUntil: number;
armulUntil: number;
moveTarget: Vec | null;
/** set by script for context buttons */
interruptWindow: { until: number; resolve: (s: State, success: boolean) => void} | null;
esunaNeeded: { until: number; resolve: (s: State, success: boolean) => void} | null;
lightCheck: { until: number; entityId: number} | null;
nextEntityId: number;
playerDeadPaused: boolean;
}

export const fmtTime = (sec: number): string => {
const s = Math.max(0, Math.floor(sec));
return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function log(s: State, text: string, kind: LogEntry["kind"] = "info") {
s.log.push({ time: s.time, text, kind});
if (s.log.length > 600) s.log.splice(0, s.log.length - 600);
}

/** Apply damage. Respects damageOn toggle (logs the would-be hit instead). */
export function damage(
s: State,
m: Member,
amount: number,
source: string,
reason: string,
opts?: { countHit?: boolean; silent?: boolean; logKind?: LogEntry["kind"] },
) {
if (!m.alive) return;
const isPlayer = m.isPlayer;
if (isPlayer && opts?.countHit!== false) s.hits += 1;
if (!s.damageOn) {
if (isPlayer &&!opts?.silent) log(s, `${source}: ${reason}（本来は被弾）`, "hit");
return;
}
m.hp -= amount;
if (isPlayer &&!opts?.silent) {
log(s, `${source}: ${reason}（${Math.round(amount)}ダメージ）`, opts?.logKind ?? "hit");
}
if (m.hp <= 0) {
if (isPlayer) {
m.hp = 0;
m.alive = false;
log(s, `${source}で戦闘不能になった`, "wipe");
if (s.autoPause) {
s.playing = false;
s.playerDeadPaused = true;
}
} else {
// Bots are kept barely alive so practice can continue; wipe mechanics
// are judged separately.
m.hp = 1;
}
}
}

export function wipe(s: State, reason: string) {
if (s.wipe || s.cleared) return;
if (!s.damageOn) {
log(s, `ワイプ判定: ${reason}`, "wipe");
return;
}
s.wipe = reason;
s.playing = false;
log(s, `ワイプ: ${reason}`, "wipe");
}

export function raidwide(s: State, amount: number, source: string) {
for (const p of POSITIONS) {
const m = s.members[p];
damage(s, m, amount, source, "全体攻撃を受けた", { countHit: false, silent: !m.isPlayer, logKind: "info" });
}
log(s, `${source}（全体攻撃）`, "info");
}

/** Members inside a shape, alive only. */
export function membersIn(s: State, shape: Shape): Member[] {
return POSITIONS.map((p) => s.members[p]).filter((m) => m.alive && pointInShape(m, shape));
}

/** Judge an avoidable telegraph: everyone inside takes damage. */
export function judgeShape(s: State, shape: Shape, amount: number, source: string, reason: string) {
for (const m of membersIn(s, shape)) {
damage(s, m, amount, source, reason);
}
}

export function addEntity(s: State, e: Omit<Entity, "id">): Entity {
const ent: Entity = {...e, id: s.nextEntityId++};
s.entities.push(ent);
return ent;
}

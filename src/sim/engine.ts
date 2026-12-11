// Simulation state creation and per-frame update.
import {
ARENA_R, POSITIONS, ROLE_OF, RUN_SPEED, SPRINT_SPEED,
damage, dist, log,
type Member, type Pos, type State, type Vec,
} from "./core";
import { defaultSpot, generateScript } from "./script";

export interface RunOptions {
seed: number;
playerPos: Pos;
chaseStyle: "nukemaru" | "rei";
startAt: number;
damageOn: boolean;
autoPause: boolean;
speed: number;
}

export const BOSS_MAX_HP = 10600;
const BOT_BOSS_DPS = 17.6;

function bossPresentElapsed(t: number): number {
// Boss present 0-153 and 260-end.
if (t <= 153) return t;
if (t <= 260) return 153;
return 153 + (t - 260);
}

export function createState(opts: RunOptions): State {
const script = generateScript(opts.seed, opts.playerPos, opts.chaseStyle);
const members = {} as Record<Pos, Member>;
for (const pos of POSITIONS) {
const spot = defaultSpot(pos);
members[pos] = {
pos, x: spot.x, y: spot.y, hp: 100, alive: true,
facing: Math.atan2(-spot.y, -spot.x),
isPlayer: pos === opts.playerPos,
marker: null, markerUntil: 0, debuffs: [],
jumpUntil: 0, frozenUntil: 0, shackleUntil: 0, shackleHit: false,
moving: false, planIdx: 0, vulnUntil: 0, chaseStacks: 0,
};
}
const startAt = Math.max(0, opts.startAt);
const phase = startAt >= 260? "back": startAt >= 153? "adds": "front";
const elapsed = bossPresentElapsed(startAt);
const state: State = {
time: startAt,
playing: false,
speed: opts.speed,
playerPos: opts.playerPos,
members,
entities: [],
script,
eventIdx: 0,
log: [],
hits: 0,
wipe: null,
cleared: false,
enraged: false,
phase,
fall: phase!== "adds",
bossPresent: phase!== "adds",
bossHp: Math.max(200, BOSS_MAX_HP - BOT_BOSS_DPS * elapsed - 0.4 * elapsed),
bossMaxHp: BOSS_MAX_HP,
startedAt: startAt,
recorded: false,
damageOn: opts.damageOn,
autoPause: opts.autoPause,
cds: {},
sprintUntil: 0,
armulUntil: 0,
moveTarget: null,
interruptWindow: null,
esunaNeeded: null,
lightCheck: null,
nextEntityId: 1,
playerDeadPaused: false,
};
// Skip events before the start point, but apply phase transitions silently
// by fast-forwarding entity-free state flags.
for (const e of script.events) {
if (e.time < startAt) e.done = true;
}
if (phase === "adds" && startAt < 244) {
// Re-create the central big add when jumping into the adds phase.
state.entities.push({
id: state.nextEntityId++, kind: "bigAdd", x: 0, y: 0, r: 3.2,
from: startAt, until: 260, hp: 2000 - 26 * Math.max(0, startAt - 153), maxHp: 2000, label: "大きい敵",
update: (st, dt) => {
const big = st.entities.find((en) => en.kind === "bigAdd");
if (!big || big.dead) return;
big.hp = (big.hp?? 0) - 26 * dt;
if ((big.hp?? 0) <= 0 || st.time >= 243) {
big.dead = true;
log(st, "中央の大きい敵を倒した", "good");
}
},
});
}
log(state, startAt === 0? "戦闘開始": `${Math.floor(startAt / 60)}:${String(Math.floor(startAt % 60)).padStart(2, "0")} から開始`, "info");
return state;
}

export interface InputState {
move: Vec; // desired direction, magnitude 0..1
}

export function update(s: State, dtReal: number, input: InputState) {
if (!s.playing || s.wipe || s.cleared) return;
const dt = Math.min(dtReal, 0.05) * s.speed;
s.time += dt;

// Fire due events (script may append dynamic events at runtime).
for (const e of s.script.events) {
if (!e.done && e.time <= s.time) {
e.done = true;
e.run(s);
if (s.wipe) return;
}
}
// Entities
for (const ent of s.entities) {
if (!ent.dead && s.time >= ent.from && s.time <= ent.until && ent.update) {
ent.update(s, dt);
if (s.wipe) return;
}
}
s.entities = s.entities.filter((e) =>!e.dead && s.time <= e.until + 0.5);

// Player movement
const player = s.members[s.playerPos];
let mv = input.move;
if ((mv.x!== 0 || mv.y!== 0)) s.moveTarget = null;
if (s.moveTarget && player.alive) {
const dx = s.moveTarget.x - player.x;
const dy = s.moveTarget.y - player.y;
const d = Math.hypot(dx, dy);
if (d < 0.3) s.moveTarget = null;
else mv = { x: dx / d, y: dy / d};
}
const mag = Math.hypot(mv.x, mv.y);
const canMove = player.alive && s.time >= player.frozenUntil;
player.moving = canMove && mag > 0.1;
if (player.moving) {
const speed = s.time < s.sprintUntil? SPRINT_SPEED: RUN_SPEED;
const k = Math.min(1, mag);
player.x += (mv.x / (mag || 1)) * speed * k * dt;
player.y += (mv.y / (mag || 1)) * speed * k * dt;
player.facing = Math.atan2(mv.y, mv.x);
if (s.time < player.shackleUntil &&!player.shackleHit) {
player.shackleHit = true;
damage(s, player, 45, "焔の枷", "枷の間に動いた");
}
}
// Arena bounds / falling
const pr = Math.hypot(player.x, player.y);
if (s.fall) {
if (player.alive && pr > ARENA_R + 0.6) {
player.hp = 0;
if (s.damageOn) {
player.alive = false;
s.hits += 1;
log(s, "フィールドから落下した", "wipe");
if (s.autoPause) {
s.playing = false;
s.playerDeadPaused = true;
}
} else {
const back = (ARENA_R - 1) / pr;
player.x *= back; player.y *= back;
log(s, "落下判定（本来は落下死）", "hit");
}
}
} else if (pr > ARENA_R - 0.4) {
const back = (ARENA_R - 0.4) / pr;
player.x *= back; player.y *= back;
}

// Bots follow plans
for (const pos of POSITIONS) {
if (pos === s.playerPos) continue;
const m = s.members[pos];
if (!m.alive) continue;
const plans = s.script.botPlans[pos];
while (m.planIdx + 1 < plans.length && plans[m.planIdx + 1]!.time <= s.time) m.planIdx += 1;
const target = plans[m.planIdx];
if (!target || target.time > s.time) {
m.moving = false;
continue;
}
const dx = target.x - m.x;
const dy = target.y - m.y;
const d = Math.hypot(dx, dy);
if (d < 0.15) {
m.moving = false;
continue;
}
const speed = d > 7? 9: RUN_SPEED;
const step = Math.min(d, speed * dt);
m.x += (dx / d) * step;
m.y += (dy / d) * step;
m.facing = Math.atan2(dy, dx);
m.moving = true;
}

// Regen (healer bots top the party up between mechanics)
for (const pos of POSITIONS) {
const m = s.members[pos];
if (m.alive && m.hp > 0) m.hp = Math.min(100, m.hp + 3.6 * dt);
m.debuffs = m.debuffs.filter((d) => d.until > s.time);
if (m.marker && s.time > m.markerUntil) m.marker = null;
}

// Boss HP / clear
if (s.bossPresent &&!s.cleared) {
s.bossHp -= BOT_BOSS_DPS * dt;
if (s.bossHp <= 0) {
s.bossHp = 0;
s.cleared = true;
s.playing = false;
log(s, "エヌオーを倒した！クリア", "good");
}
}
}

// ---------- Player abilities ----------
export type AbilityId = "sprint" | "jump" | "armul" | "interrupt" | "esuna" | "attack";
export const ABILITY_CD: Record<AbilityId, number> = {
sprint: 30, jump: 0, armul: 30, interrupt: 20, esuna: 2.5, attack: 1.2,
};

export function useAbility(s: State, id: AbilityId): boolean {
const player = s.members[s.playerPos];
if (!player.alive || s.wipe || s.cleared) return false;
if ((s.cds[id]?? 0) > s.time) return false;
const role = ROLE_OF[s.playerPos];
switch (id) {
case "sprint":
s.sprintUntil = s.time + 8;
break;
case "jump":
if (s.time < player.jumpUntil) return false;
player.jumpUntil = s.time + 0.55;
return true;
case "armul":
s.armulUntil = s.time + 6;
player.debuffs.push({ name: role === "tank"? "堅実魔": "アムレン", until: s.time + 6, color: "#fbbf24"});
log(s, `${role === "tank"? "堅実魔": "アムレン"}を使った（ノックバック無効）`, "info");
break;
case "interrupt": {
if (role!== "tank") return false;
if (s.interruptWindow && s.time <= s.interruptWindow.until) {
s.interruptWindow.resolve(s, true);
s.interruptWindow = null;
} else {
log(s, "沈黙: 止める詠唱がない", "info");
return false;
}
break;
}
case "esuna": {
if (role!== "healer") return false;
if (s.esunaNeeded && s.time <= s.esunaNeeded.until) {
s.esunaNeeded.resolve(s, true);
s.esunaNeeded = null;
} else {
log(s, "エスナ: 消すデバフがない", "info");
return false;
}
break;
}
case "attack": {
// Own tethered add first, then light, then big add, then boss.
const ownAdd = s.entities.find((e) => e.kind === "add" && e.tetherTo === s.playerPos &&!e.dead);
const light = s.entities.find((e) => e.kind === "light" &&!e.dead);
const bigAdd = s.entities.find((e) => e.kind === "bigAdd" &&!e.dead);
if (ownAdd && dist(player, ownAdd) <= 9) {
ownAdd.hp = (ownAdd.hp?? 0) - 10;
if ((ownAdd.hp?? 0) <= 0 && ownAdd.update) ownAdd.update(s, 0);
} else if (light && dist(player, light) <= 9) {
light.hp = (light.hp?? 0) - 7;
if ((light.hp?? 0) <= 0 && light.update) light.update(s, 0);
} else if (bigAdd && dist(player, bigAdd) <= 9.5) {
bigAdd.hp = (bigAdd.hp?? 0) - 25;
} else if (s.bossPresent && Math.hypot(player.x, player.y) <= 10) {
s.bossHp -= 3;
if (s.bossHp <= 0 &&!s.cleared) {
s.bossHp = 0;
s.cleared = true;
s.playing = false;
log(s, "エヌオーを倒した！クリア", "good");
}
} else {
log(s, "攻撃: 届く敵がいない", "info");
return false;
}
break;
}
}
s.cds[id] = s.time + ABILITY_CD[id];
return true;
}

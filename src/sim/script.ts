// Fight script generation: timeline, telegraphs, bot plans, guides, judgments.
// Strategy basis: ぬけまる式 (Game8 guide). All text is original.
import {
ARENA_R, CLOCK_ANGLE, CLOCK_LABEL, MT_GROUP, PAIRS, POSITIONS, ROLE_OF, ST_GROUP,
add, addEntity, angleDiff, angleOf, damage, dist, fmtTime, groupOf, judgeShape,
leftOfOutward, log, makeRng, membersIn, norm, pairOf, pointInShape, polar, raidwide,
scale, sub, vec, wipe,
type BotPlan, type CastEntry, type GuideEntry, type Member, type Pos, type Rng,
type Script, type Shape, type SpotEntry, type State, type Telegraph, type Vec,
} from "./core";

export interface TimelineEntry { time: number; name: string; phase: "前半" | "雑魚" | "後半" }
export const TIMELINE: TimelineEntry[] = [
  { time: 9, name: "メテオレイン", phase: "前半" },
  { time: 21, name: "無の肥大", phase: "前半" },
  { time: 35, name: "無の活性", phase: "前半" },
  { time: 39, name: "メルトダウン", phase: "前半" },
  { time: 52, name: "拡散波動or収束波動", phase: "前半" },
  { time: 59, name: "無の肥大（2回目）", phase: "前半" },
  { time: 77, name: "混沌の激流", phase: "前半" },
  { time: 107, name: "無の渦", phase: "前半" },
  { time: 117, name: "拡散波動or収束波動（2回目）", phase: "前半" },
  { time: 127, name: "ディープフリーズ", phase: "前半" },
  { time: 135, name: "メテオレイン（2回目）", phase: "前半" },
  { time: 149, name: "無の領域（雑魚フェーズ）", phase: "雑魚" },
  { time: 173, name: "無の渦流（塔＋扇）1セット目", phase: "雑魚" },
  { time: 216, name: "無の渦流（塔＋扇）2セット目", phase: "雑魚" },
  { time: 244, name: "光の兆し（DPSチェック）", phase: "雑魚" },
  { time: 262, name: "ライトレス・ワールド", phase: "後半" },
  { time: 282, name: "アルマゲスト", phase: "後半" },
  { time: 293, name: "無の肥大（後半）", phase: "後半" },
  { time: 307, name: "無の活性（後半）", phase: "後半" },
  { time: 329, name: "シャドウホーリー", phase: "後半" },
  { time: 343, name: "無の肥大（後半2回目）", phase: "後半" },
  { time: 356, name: "ディメンションゼロ", phase: "後半" },
  { time: 372, name: "無の渦＋メルトダウン", phase: "後半" },
  { time: 393, name: "混沌の激流（後半）", phase: "後半" },
  { time: 428, name: "アルマゲスト（2回目）", phase: "後半" },
  { time: 441, name: "無の活性＋無の追跡 1セット目", phase: "後半" },
  { time: 474, name: "拡散波動or収束波動（追跡後）", phase: "後半" },
  { time: 482, name: "無の活性＋無の追跡 2セット目", phase: "後半" },
  { time: 515, name: "拡散波動or収束波動（追跡2後）", phase: "後半" },
  { time: 523, name: "ディメンションゼロ（2回目）", phase: "後半" },
  { time: 538, name: "アルマゲスト（3回目）", phase: "後半" },
  { time: 549, name: "無の肥大（後半3回目）", phase: "後半" },
  { time: 564, name: "無の活性（後半2回目）", phase: "後半" },
  { time: 584, name: "ディープフリーズ（2回目）", phase: "後半" },
  { time: 597, name: "無の肥大（後半4回目）", phase: "後半" },
  { time: 606, name: "ディメンションゼロ（3回目）", phase: "後半" },
  { time: 626, name: "メテオレイン（終盤）", phase: "後半" },
  { time: 650, name: "アルマゲスト（終盤）", phase: "後半" },
];
export const FIGHT_END = 665; // enrage ~11:05

const DIRS8 = Array.from({ length: 8 }, (_, i) => -Math.PI / 2 + (i * Math.PI) / 4);
const DIR_LABEL = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"];

export function defaultSpot(pos: Pos): Vec {
  const role = ROLE_OF[pos];
  const r = role === "tank" || role === "melee" ? 3.6 : 8;
  return polar(CLOCK_ANGLE[pos], r);
}

class Builder {
  casts: CastEntry[] = [];
  telegraphs: Telegraph[] = [];
  events: Script["events"] = [];
  guides: GuideEntry[] = [];
  spots: SpotEntry[] = [];
  botPlans: Record<Pos, BotPlan[]> = { MT: [], ST: [], H1: [], H2: [], D1: [], D2: [], D3: [], D4: [] };
  constructor(
    readonly rng: Rng,
    readonly playerPos: Pos,
    readonly chaseStyle: "nukemaru" | "rei",
  ) {}
  cast(name: string, start: number, dur: number) {
    this.casts.push({ name, start, end: start + dur });
  }
  tele(shape: Shape, from: number, until: number, color: Telegraph["color"] = "orange") {
    this.telegraphs.push({ shape, from, until, flashUntil: until + 0.35, color });
  }
  event(time: number, run: (s: State) => void) {
    this.events.push({ time, run });
  }
  guide(time: number, title: string, text: string) {
    this.guides.push({ time, title, text });
  }
  spot(from: number, until: number, p: Vec, label: string) {
    this.spots.push({ from, until, x: p.x, y: p.y, label });
  }
  plan(pos: Pos, time: number, p: Vec) {
    if (pos !== this.playerPos) this.botPlans[pos].push({ time, x: p.x, y: p.y });
  }
  planAll(time: number, fn: (pos: Pos) => Vec) {
    for (const pos of POSITIONS) this.plan(pos, time, fn(pos));
  }
  returnToDefault(time: number) {
    this.planAll(time, (pos) => defaultSpot(pos));
  }
  /** Plan bots + player spot for a set of assigned positions. */
  assign(time: number, until: number, spots: Partial<Record<Pos, Vec>>, label: string) {
    for (const pos of POSITIONS) {
      const p = spots[pos];
      if (!p) continue;
      if (pos === this.playerPos) this.spot(time, until, p, label);
      else this.botPlans[pos].push({ time, x: p.x, y: p.y });
    }
  }
}

function markerEvent(b: Builder, time: number, until: number, targets: Pos[], marker: string) {
  b.event(time, (s) => {
    for (const p of targets) {
      s.members[p].marker = marker;
      s.members[p].markerUntil = until;
    }
  });
}

/**
 * Judge a line stack. `dir` points outward (toward the small void / front).
 * orderFrontToBack is the expected lineup; front takes bonus damage.
 */
function judgeLineStack(
  s: State,
  opts: {
    anchor: Vec; dir: Vec; members: Pos[]; orderFrontToBack: Pos[];
    source: string; total: number; frontBonus: number; frontShouldBeTank: boolean;
  },
) {
  const a = add(opts.anchor, scale(opts.dir, 6.5));
  const c = add(opts.anchor, scale(opts.dir, -7.5));
  const shape: Shape = { kind: "capsule", x1: a.x, y1: a.y, x2: c.x, y2: c.y, w: 2.0 };
  const inside = opts.members.map((p) => s.members[p]).filter((m) => m.alive && pointInShape(m, shape));
  const share = opts.total / Math.max(1, inside.length);
  const proj = (m: Member) => m.x * opts.dir.x + m.y * opts.dir.y;
  const sorted = [...inside].sort((x, y) => proj(y) - proj(x));
  const front = sorted[0];
  for (const m of inside) {
    let dmg = share;
    let reason = inside.length >= opts.members.length
      ? "頭割りを正しく受けた"
      : `頭割りの人数が足りない（${inside.length}/${opts.members.length}人）`;
    if (m === front && opts.frontBonus > 0) {
      dmg += opts.frontBonus;
      if (opts.frontShouldBeTank && ROLE_OF[m.pos] !== "tank") {
        reason = "先頭の大ダメージをタンク以外が受けた（先頭はタンク）";
      } else {
        reason = "先頭で頭割りを受けた";
      }
    }
    damage(s, m, dmg, opts.source, reason, { countHit: inside.length < opts.members.length || (m === front && opts.frontShouldBeTank && ROLE_OF[m.pos] !== "tank"), logKind: inside.length >= opts.members.length ? "good" : "hit" });
  }
  const player = s.members[s.playerPos];
  if (opts.members.includes(s.playerPos) && !inside.includes(player) && player.alive) {
    s.hits += 1;
    log(s, `${opts.source}: 頭割りの列に入っていなかった`, "hit");
  }
  if (inside.includes(player)) {
    const expectedRank = opts.orderFrontToBack.filter((p) => inside.some((m) => m.pos === p)).indexOf(s.playerPos);
    const actualRank = sorted.indexOf(player);
    if (expectedRank >= 0 && Math.abs(expectedRank - actualRank) >= 2) {
      log(s, `${opts.source}: 並び順が違う（前から${expectedRank + 1}番目があなたの位置）`, "hit");
    }
  }
  if (inside.length < opts.members.length) {
    log(s, `${opts.source}: 頭割り ${inside.length}/${opts.members.length}人で受けた`, "info");
  }
}

/** Lineup positions along dir: front first. */
function linePositions(anchor: Vec, dir: Vec, order: Pos[], spacing = 1.35): Partial<Record<Pos, Vec>> {
  const out: Partial<Record<Pos, Vec>> = {};
  const start = ((order.length - 1) / 2) * spacing;
  order.forEach((pos, i) => {
    out[pos] = add(anchor, scale(dir, start - i * spacing));
  });
  return out;
}

function raidwideMechanic(b: Builder, t0: number, name: string, amount: number, hits = 1) {
  b.cast(name, t0, 3);
  b.guide(t0 - 4, name, "全体攻撃。軽減・回復で受けるだけ。位置はそのままでよい。");
  for (let i = 0; i < hits; i++) {
    b.event(t0 + 3 + i * 1.1, (s) => raidwide(s, amount, name));
  }
}

// ---------- 無の肥大 ----------
interface ExpansionPattern { shape: "circle" | "donut"; healers: 1 | 2 }

function voidExpansionFront(b: Builder, t0: number, pat: ExpansionPattern) {
  const dirIdx = b.rng.int(8);
  const orbAngle = DIRS8[dirIdx]!;
  const orbPos = polar(orbAngle, 18.5);
  const markerHealers: Pos[] = pat.healers === 2 ? ["H1", "H2"] : [b.rng.bool() ? "H1" : "H2"];
  b.cast("無の肥大", t0, 4);
  b.guide(t0 - 4, "無の肥大", "外周の渦と矢印の形（円／ドーナツ）と、ヒーラーにつく線の本数を見る。");
  b.event(t0, (s) => {
    addEntity(s, { kind: "void", x: orbPos.x, y: orbPos.y, r: 2.4, from: t0, until: t0 + 8, label: pat.shape === "circle" ? "円" : "ドーナツ" });
    log(s, `無の肥大: ${DIR_LABEL[dirIdx]}の渦から${pat.shape === "circle" ? "円範囲" : "ドーナツ範囲"}、線は${pat.healers}本`, "info");
  });
  markerEvent(b, t0 + 0.3, t0 + 6.5, markerHealers, "頭割り");
  const shape: Shape = pat.shape === "circle"
    ? { kind: "circle", x: orbPos.x, y: orbPos.y, r: 9 }
    : { kind: "donut", x: orbPos.x, y: orbPos.y, rIn: 10, rOut: 26 };
  b.tele(shape, t0 + 0.5, t0 + 5, "purple");
  // Safe anchor + outward dir for the stack line.
  const dir = pat.shape === "circle" ? polar(orbAngle + Math.PI, 1) : polar(orbAngle, 1);
  const anchor = pat.shape === "circle" ? polar(orbAngle + Math.PI, 8) : polar(orbAngle, 13.5);
  const left = leftOfOutward(dir);
  const groups: { members: Pos[]; order: Pos[]; anchor: Vec }[] = pat.healers === 2
    ? [
        { members: MT_GROUP, order: ["MT", "D1", "D3", "H1"], anchor: add(anchor, scale(left, 3.6)) },
        { members: ST_GROUP, order: ["ST", "D2", "D4", "H2"], anchor: add(anchor, scale(left, -3.6)) },
      ]
    : [{
        members: POSITIONS,
        order: ["MT", "ST", "D1", "D2", "D3", "D4", markerHealers[0] === "H1" ? "H2" : "H1", markerHealers[0]!],
        anchor,
      }];
  for (const g of groups) {
    b.assign(t0 + 0.3, t0 + 6.5, linePositions(g.anchor, dir, g.order, pat.healers === 2 ? 1.35 : 1.25), "頭割りの列");
    const voidPos = add(g.anchor, scale(dir, 6));
    const healer = g.members.find((p) => markerHealers.includes(p)) ?? "H1";
    b.event(t0 + 0.5, (s) => {
      addEntity(s, { kind: "smallVoid", x: voidPos.x, y: voidPos.y, r: 1.3, from: t0 + 0.5, until: t0 + 6.5, tetherTo: healer });
    });
  }
  const shapeText = pat.shape === "circle"
    ? `${DIR_LABEL[dirIdx]}の渦から円範囲。渦から離れた側へ`
    : `${DIR_LABEL[dirIdx]}の渦からドーナツ範囲。渦に近づく`;
  const stackText = pat.healers === 2
    ? "線2本＝4:4頭割り。ボスを見て左がMT組・右がST組（ボスの向き基準）。先頭はタンク、ヒーラーは最後尾。"
    : "線1本＝全員頭割り。先頭2人はタンク、線のヒーラーは最後尾。";
  b.guide(t0 + 0.5, "無の肥大", `${shapeText}。${stackText}あなたの組は${groupOf(b.playerPos)}組。`);
  b.event(t0 + 5, (s) => judgeShape(s, shape, 75, "無の肥大", pat.shape === "circle" ? "円範囲の中にいた" : "ドーナツ範囲の中にいた（渦に近づくのが安地）"));
  b.event(t0 + 6.5, (s) => {
    for (const g of groups) {
      judgeLineStack(s, {
        anchor: g.anchor, dir, members: g.members, orderFrontToBack: g.order,
        source: "無の肥大（頭割り）", total: pat.healers === 2 ? 150 : 210, frontBonus: 35, frontShouldBeTank: true,
      });
    }
  });
  b.returnToDefault(t0 + 8);
}

function voidExpansionBack(b: Builder, t0: number, pat: ExpansionPattern) {
  const dirIdx = b.rng.int(8);
  const theta = DIRS8[dirIdx]!;
  const orbA = polar(theta, 18.5);
  const orbB = polar(theta + Math.PI, 18.5);
  const markerHealers: Pos[] = pat.healers === 2 ? ["H1", "H2"] : [b.rng.bool() ? "H1" : "H2"];
  b.cast("無の肥大", t0, 4);
  b.guide(t0 - 4, "無の肥大（後半）", "渦が2つ。矢印の行き先で円／ドーナツが発動する。タンクは列の最後尾。");
  b.event(t0, (s) => {
    addEntity(s, { kind: "void", x: orbA.x, y: orbA.y, r: 2.4, from: t0, until: t0 + 8 });
    addEntity(s, { kind: "void", x: orbB.x, y: orbB.y, r: 2.4, from: t0, until: t0 + 8 });
    log(s, `無の肥大（後半）: ${pat.shape === "donut" ? "ボス中心ドーナツ→渦中心円" : "渦中心円→渦中心ドーナツ"}、線は${pat.healers}本`, "info");
  });
  markerEvent(b, t0 + 0.3, t0 + 7.5, markerHealers, "頭割り");
  // pat.shape 'donut' = pattern1 (donut at boss, then circle at far orb);
  // 'circle' = pattern2 (circle at orbA, then donut at orbB, gather at orbB side).
  let anchor: Vec;
  let dir: Vec;
  if (pat.shape === "donut") {
    const donut: Shape = { kind: "donut", x: 0, y: 0, rIn: 7.5, rOut: 26 };
    const circle: Shape = { kind: "circle", x: orbB.x, y: orbB.y, r: 9 };
    b.tele(donut, t0 + 0.5, t0 + 4.5, "purple");
    b.tele(circle, t0 + 0.5, t0 + 6.5, "purple");
    b.event(t0 + 4.5, (s) => judgeShape(s, donut, 75, "無の肥大", "ボス中心ドーナツの中にいた（ボスに寄るのが安地）"));
    b.event(t0 + 6.5, (s) => judgeShape(s, circle, 75, "無の肥大", "渦中心の円範囲の中にいた"));
    dir = polar(theta, 1);
    anchor = polar(theta, 3.2);
    b.guide(t0 + 0.5, "無の肥大（後半）", `ボス中心ドーナツ→反対側の渦で円。ボスに寄って${pat.healers === 2 ? "ヒーラーはハの字、4:4頭割り" : "全員頭割り"}。タンクは最後尾（ボス寄り）。`);
  } else {
    const circle: Shape = { kind: "circle", x: orbA.x, y: orbA.y, r: 9 };
    const donut: Shape = { kind: "donut", x: orbB.x, y: orbB.y, rIn: 10, rOut: 26 };
    b.tele(circle, t0 + 0.5, t0 + 4.5, "purple");
    b.tele(donut, t0 + 0.5, t0 + 6.5, "purple");
    b.event(t0 + 4.5, (s) => judgeShape(s, circle, 75, "無の肥大", "渦中心の円範囲の中にいた"));
    b.event(t0 + 6.5, (s) => judgeShape(s, donut, 75, "無の肥大", "ドーナツ範囲の中にいた（渦に近づくのが安地）"));
    dir = polar(theta + Math.PI, 1);
    anchor = polar(theta + Math.PI, 13.5);
    b.guide(t0 + 0.5, "無の肥大（後半）", `渦で円→反対側の渦でドーナツ。「2個の方に寄る」側の渦へ近づいて${pat.healers === 2 ? "4:4頭割り" : "全員頭割り"}。タンクは最後尾。`);
  }
  const left = leftOfOutward(dir);
  const groups: { members: Pos[]; order: Pos[]; anchor: Vec }[] = pat.healers === 2
    ? [
        { members: MT_GROUP, order: ["H1", "D3", "D1", "MT"], anchor: add(anchor, scale(left, 3.4)) },
        { members: ST_GROUP, order: ["H2", "D4", "D2", "ST"], anchor: add(anchor, scale(left, -3.4)) },
      ]
    : [{
        members: POSITIONS,
        order: [markerHealers[0]!, markerHealers[0] === "H1" ? "H2" : "H1", "D3", "D4", "D1", "D2", "MT", "ST"],
        anchor,
      }];
  for (const g of groups) {
    b.assign(t0 + 0.3, t0 + 7.5, linePositions(g.anchor, dir, g.order, pat.healers === 2 ? 1.2 : 1.0), "頭割りの列");
    const voidPos = add(g.anchor, scale(dir, 5.5));
    const healer = g.members.find((p) => markerHealers.includes(p)) ?? "H1";
    b.event(t0 + 0.5, (s) => {
      addEntity(s, { kind: "smallVoid", x: voidPos.x, y: voidPos.y, r: 1.3, from: t0 + 0.5, until: t0 + 7.5, tetherTo: healer });
    });
  }
  b.event(t0 + 7.5, (s) => {
    for (const g of groups) {
      judgeLineStack(s, {
        anchor: g.anchor, dir, members: g.members, orderFrontToBack: g.order,
        source: "無の肥大（頭割り）", total: pat.healers === 2 ? 150 : 210, frontBonus: 0, frontShouldBeTank: false,
      });
    }
  });
  b.returnToDefault(t0 + 9);
}

// ---------- 無の活性 ----------
function voidActivationFront(b: Builder, t0: number) {
  b.cast("無の活性", t0, 3);
  b.guide(t0 - 3, "無の活性", "渦が移動するだけ。次のメルトダウンに備えて中央（ボス下）へ寄る。");
  const startAngle = DIRS8[b.rng.int(8)]!;
  b.event(t0, (s) => {
    const e = addEntity(s, { kind: "void", x: 0, y: 0, r: 2.2, from: t0, until: t0 + 4 });
    e.update = (st) => {
      const p = polar(startAngle + (st.time - t0) * 0.5, 18.5);
      e.x = p.x; e.y = p.y;
    };
  });
  b.assign(t0, t0 + 4, Object.fromEntries(POSITIONS.map((p) => [p, polar(CLOCK_ANGLE[p], 2.6)])) as Record<Pos, Vec>, "中央へ");
}

type ActivationPattern = "center" | "diamond" | "n" | "h" | "cross";
function activationShapes(pat: ActivationPattern, rot: number): { shapes: Shape[]; safe: Vec; text: string } {
  const rotP = (p: Vec): Vec => {
    const c = Math.cos(rot), s = Math.sin(rot);
    return vec(p.x * c - p.y * s, p.x * s + p.y * c);
  };
  const cap = (a: Vec, c: Vec, w: number): Shape => {
    const ra = rotP(a), rc = rotP(c);
    return { kind: "capsule", x1: ra.x, y1: ra.y, x2: rc.x, y2: rc.y, w };
  };
  switch (pat) {
    case "center": {
      const shapes: Shape[] = [];
      for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
        shapes.push(cap(polar(a, 7), polar(a, 20), 2.4));
      }
      return { shapes, safe: vec(0, 0), text: "2つ1組×2ペア＝中央が安地。中央に集まる。" };
    }
    case "diamond": {
      const v = [vec(0, -9.5), vec(9.5, 0), vec(0, 9.5), vec(-9.5, 0)];
      const shapes = v.map((p, i) => cap(p, v[(i + 1) % 4]!, 2.4));
      return { shapes, safe: vec(0, 0), text: "ひし形の範囲。中央の安地に入る。" };
    }
    case "n": {
      const shapes = [
        cap(vec(8, -17), vec(8, 17), 2.6),
        cap(vec(8, -17), vec(-2, 17), 2.6),
        cap(vec(-2, -17), vec(-2, 17), 2.6),
      ];
      return { shapes, safe: rotP(vec(-11.5, 0)), text: "N(Z)字の範囲。2つ1組の渦がある側が安地。" };
    }
    case "h": {
      const shapes = [
        cap(vec(-7, -17), vec(-7, 17), 2.6),
        cap(vec(7, -17), vec(7, 17), 2.6),
        cap(vec(-7, 0), vec(7, 0), 2.6),
      ];
      return { shapes, safe: rotP(vec(0, -11.5)), text: "H字の範囲。2つ1組の渦がある側（上下どちらか）が安地。" };
    }
    case "cross": {
      const shapes = [
        cap(polar(Math.PI / 4, -20), polar(Math.PI / 4, 20), 2.6),
        cap(polar((3 * Math.PI) / 4, -20), polar((3 * Math.PI) / 4, 20), 2.6),
      ];
      return { shapes, safe: rotP(vec(0, -11)), text: "十字（X字）の範囲。東西南北の隙間が安地。" };
    }
  }
}

function voidActivationBack(b: Builder, t0: number, pat?: ActivationPattern, castDur = 4) {
  const pattern = pat ?? b.rng.pick(["center", "diamond", "n", "h"] as const);
  const rot = (b.rng.int(4) * Math.PI) / 2;
  const { shapes, safe, text } = activationShapes(pattern, rot);
  b.cast("無の活性", t0, castDur);
  b.guide(t0 - 4, "無の活性（後半）", "外周の渦の並びで直線範囲のパターンが決まる。2つ1組×2ペアなら中央、ペア＋大きい渦ならペア側が安地。");
  // Void orbs at the edge hinting the pattern.
  b.event(t0, (s) => {
    const orbAngles = pattern === "center" || pattern === "diamond"
      ? [0.3, 0.75, Math.PI + 0.3, Math.PI + 0.75]
      : [Math.PI - 0.35, Math.PI + 0.35, 0];
    for (const a of orbAngles) {
      const p = polar(a + rot, 18.5);
      addEntity(s, { kind: "void", x: p.x, y: p.y, r: a === 0 && orbAngles.length === 3 ? 3.2 : 2.0, from: t0, until: t0 + castDur + 1.5 });
    }
    log(s, `無の活性: ${text}`, "info");
  });
  for (const sh of shapes) b.tele(sh, t0 + 0.5, t0 + castDur + 1, "purple");
  b.guide(t0 + 0.5, "無の活性（後半）", text);
  const spots: Partial<Record<Pos, Vec>> = {};
  for (const pos of POSITIONS) {
    spots[pos] = add(safe, polar(CLOCK_ANGLE[pos], 2.4));
  }
  b.assign(t0 - 1, t0 + castDur + 1, spots, "安地");
  b.event(t0 + castDur + 1, (s) => {
    const hit = new Set<Member>();
    for (const sh of shapes) for (const m of membersIn(s, sh)) hit.add(m);
    for (const m of hit) damage(s, m, 75, "無の活性", "直線範囲の中にいた");
  });
  b.returnToDefault(t0 + castDur + 2.5);
  return t0 + castDur + 1;
}

// ---------- メルトダウン ----------
/** Shackle -> puddles at feet -> spread -> targeted circles. Starts at shackle time. */
function meltdownSequence(b: Builder, tShackle: number) {
  b.event(tShackle, (s) => {
    for (const p of POSITIONS) {
      const m = s.members[p];
      m.shackleUntil = tShackle + 2;
      m.shackleHit = false;
      m.debuffs.push({ name: "焔の枷", until: tShackle + 2, color: "#ff7a1a" });
    }
    log(s, "焔の枷: 2秒間動くとダメージ。止まって待つ", "info");
  });
  // Bots hold still during shackle, then spread to clock spots.
  const clockSpots: Partial<Record<Pos, Vec>> = {};
  for (const pos of POSITIONS) clockSpots[pos] = polar(CLOCK_ANGLE[pos], 11);
  b.assign(tShackle + 2, tShackle + 7.5, clockSpots, `基本散開 ${CLOCK_LABEL[b.playerPos]}`);
  b.guide(tShackle, "メルトダウン", `枷の間は動かない。切れた瞬間に基本散開（あなたは${CLOCK_LABEL[b.playerPos]}）へ移動して足元の範囲を捨てる。`);
  b.event(tShackle + 2, (s) => {
    const positions = POSITIONS.map((p) => ({ pos: p, x: s.members[p].x, y: s.members[p].y }));
    for (const pp of positions) {
      addEntity(s, { kind: "puddle", x: pp.x, y: pp.y, r: 3.2, from: tShackle + 2, until: tShackle + 4.4 });
    }
    s.script.events.push({
      time: tShackle + 4.4,
      run: (st) => {
        for (const pp of positions) {
          judgeShape(st, { kind: "circle", x: pp.x, y: pp.y, r: 3.2 }, 70, "メルトダウン", "足元に捨てた範囲の中に残っていた");
        }
      },
    });
  });
  // Targeted small circles after the spread.
  b.event(tShackle + 5.2, (s) => {
    const positions = POSITIONS.map((p) => ({ pos: p, x: s.members[p].x, y: s.members[p].y }));
    for (const pp of positions) {
      addEntity(s, { kind: "puddle", x: pp.x, y: pp.y, r: 3.0, from: tShackle + 5.2, until: tShackle + 6.9, color: "red" });
    }
    s.script.events.push({
      time: tShackle + 6.9,
      run: (st) => {
        for (const pp of positions) {
          const inside = membersIn(st, { kind: "circle", x: pp.x, y: pp.y, r: 3.0 });
          for (const m of inside) {
            damage(st, m, 20, "メルトダウン（対象範囲）",
              inside.length > 1 ? "散開が足りず範囲が重なった" : "対象範囲を散開で受けた",
              { countHit: inside.length > 1, logKind: inside.length > 1 ? "hit" : "info", silent: !m.isPlayer });
          }
        }
      },
    });
  });
}

function meltdown(b: Builder, t0: number) {
  b.cast("メルトダウン", t0, 4);
  b.guide(t0 - 4, "メルトダウン", "詠唱中に中央（ボス下）へ集合。焔の枷が付いたら動かず、切れたら基本散開へ。");
  b.assign(t0, t0 + 6, Object.fromEntries(POSITIONS.map((p) => [p, polar(CLOCK_ANGLE[p], 2.4)])) as Record<Pos, Vec>, "中央に集合");
  meltdownSequence(b, t0 + 4);
  b.returnToDefault(t0 + 12);
}

// ---------- 拡散波動 / 収束波動 ----------
function wave(b: Builder, t0: number, kind: "diffuse" | "converge") {
  const name = kind === "diffuse" ? "拡散波動" : "収束波動";
  b.cast(name, t0, 4.5);
  b.guide(t0 - 4, "拡散波動or収束波動", "詠唱名を見る。拡散＝ペア割り、収束＝4:4頭割り（マップ北基準）。");
  if (kind === "diffuse") {
    const thSide = b.rng.bool();
    const targets: Pos[] = thSide ? ["MT", "H1", "H2", "ST"] : ["D3", "D1", "D4", "D2"];
    markerEvent(b, t0 + 0.5, t0 + 4.5, targets, "扇頭割り");
    const myPair = pairOf(b.playerPos);
    b.guide(t0 + 0.5, "拡散波動", `ペア割り。あなたは${myPair.members.join("-")}ペアで${myPair.label}側。ペアの2人で扇を受ける。`);
    for (const pair of PAIRS) {
      const anchor = polar(pair.angle, 9.5);
      const perp = vec(-Math.sin(pair.angle), Math.cos(pair.angle));
      const spots: Partial<Record<Pos, Vec>> = {
        [pair.members[0]]: add(anchor, scale(perp, 1.1)),
        [pair.members[1]]: add(anchor, scale(perp, -1.1)),
      };
      b.assign(t0 + 0.3, t0 + 4.5, spots, `${pair.label}ペア`);
      const sector: Shape = { kind: "sector", x: 0, y: 0, angle: pair.angle, half: 0.42, r: 22 };
      b.tele(sector, t0 + 1, t0 + 4.5, "orange");
      b.event(t0 + 4.5, (s) => {
        const inside = membersIn(s, sector);
        const share = 95 / Math.max(1, inside.length);
        for (const m of inside) {
          damage(s, m, share, "拡散波動", inside.length === 2 ? "ペアで正しく受けた" : `扇の中が${inside.length}人（ペア2人が正解）`,
            { countHit: inside.length !== 2, logKind: inside.length === 2 ? "good" : "hit" });
        }
        const player = s.members[s.playerPos];
        if (pair.members.includes(s.playerPos) && !inside.includes(player) && player.alive) {
          s.hits += 1;
          log(s, "拡散波動: ペアの扇に入っていなかった", "hit");
        }
      });
    }
  } else {
    markerEvent(b, t0 + 0.5, t0 + 4.5, ["H1", "H2"], "頭割り");
    b.guide(t0 + 0.5, "収束波動", `4:4頭割り。MT組は西(D)、ST組は東(B)。あなたは${groupOf(b.playerPos)}組。`);
    const groups: { members: Pos[]; anchor: Vec; angle: number }[] = [
      { members: MT_GROUP, anchor: vec(-9.5, 0), angle: Math.PI },
      { members: ST_GROUP, anchor: vec(9.5, 0), angle: 0 },
    ];
    for (const g of groups) {
      const spots: Partial<Record<Pos, Vec>> = {};
      g.members.forEach((pos, i) => {
        spots[pos] = add(g.anchor, vec((i % 2) * 2 - 1, Math.floor(i / 2) * 2 - 1));
      });
      b.assign(t0 + 0.3, t0 + 4.5, spots, groupOf(g.members[0]!) === "MT" ? "西で4:4" : "東で4:4");
      const sector: Shape = { kind: "sector", x: 0, y: 0, angle: g.angle, half: 0.5, r: 22 };
      b.tele(sector, t0 + 1, t0 + 4.5, "orange");
      b.event(t0 + 4.5, (s) => {
        const inside = membersIn(s, sector);
        const share = 170 / Math.max(1, inside.length);
        for (const m of inside) {
          damage(s, m, share, "収束波動", inside.length >= 4 ? "4人で正しく受けた" : `頭割りが${inside.length}/4人しかいない`,
            { countHit: inside.length < 4, logKind: inside.length >= 4 ? "good" : "hit" });
        }
        const player = s.members[s.playerPos];
        if (g.members.includes(s.playerPos) && !inside.includes(player) && player.alive) {
          s.hits += 1;
          log(s, "収束波動: 自分の組の扇に入っていなかった", "hit");
        }
      });
    }
  }
  b.returnToDefault(t0 + 6);
}

// ---------- 混沌の激流 ----------
function chaosStream(b: Builder, t0: number) {
  b.cast("混沌の激流", t0, 3);
  const dir = b.rng.bool() ? 1 : -1; // +1 clockwise on screen
  const a0 = b.rng.int(10) * (Math.PI / 5);
  b.guide(t0 - 4, "混沌の激流", "ボス周囲の渦から扇範囲が順に発動する。最初の渦の後ろに立ち、回転方向へ逃げる。");
  b.event(t0, (s) => {
    for (let k = 0; k < 10; k++) {
      const p = polar(a0 + dir * k * (Math.PI / 5), 7);
      addEntity(s, {
        kind: "smallVoid", x: p.x, y: p.y, r: 1.2, from: t0, until: t0 + 13,
        label: k === 0 ? "最初" : undefined, color: k === 0 ? "cyan" : undefined,
      });
    }
    log(s, `混沌の激流: 扇は${dir > 0 ? "時計回り" : "反時計回り"}に発動`, "info");
  });
  b.guide(t0 + 0.5, "混沌の激流", `扇は${dir > 0 ? "時計回り" : "反時計回り"}。「最初」の渦の後ろ（回転と逆側）に立ち、発動したらその場所へ進んで回り続ける。最後に最初の2方向が再発動するので戻らない。`);
  const fanStart = t0 + 5.2;
  const interval = 0.8;
  // Bots + player spot follow the fired sectors.
  const followSpot = (angle: number) => polar(angle, 12);
  b.assign(t0 + 0.5, fanStart, Object.fromEntries(POSITIONS.map((p) => [p, followSpot(a0 - dir * (Math.PI / 5))])) as Record<Pos, Vec>, "最初の渦の後ろ");
  for (let i = 0; i < 12; i++) {
    const angle = a0 + dir * (i % 10) * (Math.PI / 5);
    const resolve = fanStart + i * interval;
    const sector: Shape = { kind: "sector", x: 0, y: 0, angle, half: 0.31, r: ARENA_R };
    b.tele(sector, resolve - interval, resolve, "orange");
    b.event(resolve, (s) => judgeShape(s, sector, 70, "混沌の激流", "扇範囲の中にいた（発動済みの場所へ進む）"));
    if (i < 10) {
      const next = followSpot(angle);
      b.assign(resolve + 0.05, resolve + interval + 0.05,
        Object.fromEntries(POSITIONS.map((p) => [p, add(next, polar(CLOCK_ANGLE[p], 1.2))])) as Record<Pos, Vec>, "発動済みの場所へ");
    }
  }
  // Phase B: yellow (fast) / purple (slow) orbs intercepted in pairs.
  const tSpawn = t0 + 15.5;
  const base = DIRS8[b.rng.int(8)]!;
  const pairOrder: { members: [Pos, Pos]; label: string }[] = [
    { members: ["MT", "ST"], label: "タンク" },
    { members: ["D1", "D2"], label: "近接" },
    { members: ["D3", "D4"], label: "遠隔" },
    { members: ["H1", "H2"], label: "ヒーラー" },
  ];
  const myPairIdx = pairOrder.findIndex((p) => p.members.includes(b.playerPos));
  b.guide(tSpawn - 2, "混沌の激流（玉受け）",
    `外周に黄（速い）と紫（遅い）の玉。大きいタンク玉を12時として時計回りに 近接→遠隔→ヒーラー。あなたは${pairOrder[myPairIdx]!.label}ペア。黄をペアで受け、デバフが切れてから紫を受ける。`);
  b.event(tSpawn, (s) => log(s, "混沌の激流: 黄色い玉が速く、紫の玉が遅くボスへ進む", "info"));
  pairOrder.forEach((pair, idx) => {
    const center = base + idx * (Math.PI / 2); // clockwise
    const yellowAngle = center - 0.2;
    const purpleAngle = center + 0.2;
    const isTankPair = idx === 0;
    const spawnOrb = (angle: number, speed: number, color: string, label: string) => {
      b.event(tSpawn, (s) => {
        const start = polar(angle, 19);
        const e = addEntity(s, {
          kind: "chaosOrb", x: start.x, y: start.y, r: isTankPair ? 2.2 : 1.6,
          from: tSpawn, until: tSpawn + 20, color, label,
        });
        let consumed = false;
        e.update = (st, dt) => {
          if (consumed || e.dead) return;
          const toCenter = norm(vec(-e.x, -e.y));
          e.x += toCenter.x * speed * dt;
          e.y += toCenter.y * speed * dt;
          const r = Math.hypot(e.x, e.y);
          const [m1, m2] = pair.members.map((p) => st.members[p]) as [Member, Member];
          if (m1.alive && m2.alive && dist(m1, e) <= 2.8 && dist(m2, e) <= 2.8) {
            consumed = true;
            e.dead = true;
            for (const m of [m1, m2]) {
              if (st.time < m.vulnUntil) {
                damage(st, m, 999, "混沌の激流", "被ダメ上昇デバフ中に次の玉に当たった");
              } else {
                m.vulnUntil = st.time + 6;
                m.debuffs.push({ name: "被ダメ上昇", until: st.time + 6, color: "#c084fc" });
                if (m.isPlayer) log(st, `${label}の玉をペアで受けた。デバフが切れるまで次の玉に触らない`, "good");
              }
            }
            return;
          }
          if (r < 2.6) {
            e.dead = true;
            wipe(st, `${label}の玉がボスに到達して大爆発した`);
          }
        };
      });
    };
    spawnOrb(yellowAngle, 2.15, "#facc15", "黄");
    spawnOrb(purpleAngle, 1.32, "#a855f7", "紫");
    // Bot/spot plans: yellow intercept, then purple intercept after debuff.
    const perpY = vec(-Math.sin(yellowAngle), Math.cos(yellowAngle));
    const yellowSpot = polar(yellowAngle, 12.6);
    const perpP = vec(-Math.sin(purpleAngle), Math.cos(purpleAngle));
    const purpleSpot = polar(purpleAngle, 7.2);
    const spotsY: Partial<Record<Pos, Vec>> = {
      [pair.members[0]]: add(yellowSpot, scale(perpY, 1.2)),
      [pair.members[1]]: add(yellowSpot, scale(perpY, -1.2)),
    };
    const spotsP: Partial<Record<Pos, Vec>> = {
      [pair.members[0]]: add(purpleSpot, scale(perpP, 1.2)),
      [pair.members[1]]: add(purpleSpot, scale(perpP, -1.2)),
    };
    b.assign(tSpawn - 1, tSpawn + 5, spotsY, "黄色い玉をペアで受ける");
    for (const pos of pair.members) {
      const p = spotsP[pos]!;
      if (pos === b.playerPos) b.spot(tSpawn + 3.5, tSpawn + 14, p, "デバフが切れたら紫の玉へ");
      else b.botPlans[pos].push({ time: tSpawn + 6.5, x: p.x, y: p.y });
    }
  });
  b.returnToDefault(t0 + 31);
}

// ---------- 無の渦 ----------
function voidVortex(b: Builder, t0: number, meltdownAfter: boolean) {
  b.cast("無の渦", t0, 3.5);
  const safeAngle = DIRS8[b.rng.int(8)]!;
  const safeDirIdx = DIRS8.indexOf(safeAngle);
  b.guide(t0 - 4, meltdownAfter ? "無の渦＋メルトダウン" : "無の渦",
    meltdownAfter
      ? "渦の安地へ事前に寄る。発動とほぼ同時に焔の枷が付くので、安地で止まれる位置にいること。"
      : "曲線状の直線範囲と、先端の大きい円範囲を避ける。短い曲線の側・ボス寄りが安地。");
  const shapes: Shape[] = [];
  for (const off of [Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    const a = safeAngle + off;
    const p1 = polar(a, 3), p2 = polar(a, 16);
    shapes.push({ kind: "capsule", x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, w: 2.3 });
    const end = polar(a, 15);
    shapes.push({ kind: "circle", x: end.x, y: end.y, r: 5.5 });
  }
  const shortA = safeAngle + Math.PI / 4;
  const sp1 = polar(shortA, 3), sp2 = polar(shortA, 9);
  shapes.push({ kind: "capsule", x1: sp1.x, y1: sp1.y, x2: sp2.x, y2: sp2.y, w: 2.3 });
  const shortEnd = polar(shortA, 10);
  shapes.push({ kind: "circle", x: shortEnd.x, y: shortEnd.y, r: 4 });
  for (const sh of shapes) b.tele(sh, t0 + 0.5, t0 + 3.5, "purple");
  b.guide(t0 + 0.5, meltdownAfter ? "無の渦＋メルトダウン" : "無の渦",
    `安地は${DIR_LABEL[safeDirIdx]}側のボス寄り。${meltdownAfter ? "渦発動と同時に枷が付く。安地で止まり、切れたら基本散開へ。" : ""}`);
  const spots: Partial<Record<Pos, Vec>> = {};
  for (const pos of POSITIONS) {
    spots[pos] = add(polar(safeAngle, 5.5), polar(CLOCK_ANGLE[pos], 1.2));
  }
  b.assign(t0 + 0.3, t0 + 3.5, spots, "渦の安地");
  b.event(t0 + 3.5, (s) => {
    const hit = new Set<Member>();
    for (const sh of shapes) for (const m of membersIn(s, sh)) hit.add(m);
    for (const m of hit) damage(s, m, 75, "無の渦", "直線範囲か先端の円範囲の中にいた");
  });
  if (meltdownAfter) {
    meltdownSequence(b, t0 + 3.5);
    b.returnToDefault(t0 + 14);
  } else {
    b.returnToDefault(t0 + 5.5);
  }
}

// ---------- ディープフリーズ ----------
function deepFreeze(b: Builder, t0: number) {
  b.cast("ディープフリーズ", t0, 4.5);
  b.guide(t0 - 4, "ディープフリーズ", "タンク2人に距離減衰マーカー。MTは北西、STは北東で捨て、他は南側へ。詠唱完了時に動いていないと凍る。");
  markerEvent(b, t0 + 0.5, t0 + 4.5, ["MT", "ST"], "距離減衰");
  const spots: Partial<Record<Pos, Vec>> = {
    MT: polar((-3 * Math.PI) / 4, 16),
    ST: polar(-Math.PI / 4, 16),
  };
  const south: Pos[] = ["H1", "D1", "D3", "D4", "D2", "H2"];
  south.forEach((pos, i) => {
    spots[pos] = polar(Math.PI / 2 + (i - 2.5) * 0.28, 10.5);
  });
  b.assign(t0 + 0.3, t0 + 4.5, spots, ROLE_OF[b.playerPos] === "tank" ? "距離減衰を捨てる" : "南側で待つ");
  b.guide(t0 + 0.5, "ディープフリーズ",
    ROLE_OF[b.playerPos] === "tank"
      ? `あなたは${b.playerPos === "MT" ? "北西" : "北東"}で距離減衰を捨てる。詠唱完了の瞬間まで動き続けるか、ジャンプする。`
      : "南側に散開。詠唱完了の瞬間まで動き続けるか、ジャンプする（止まると凍る）。");
  // Bots shuffle so they look like they keep moving.
  for (const pos of POSITIONS) {
    const base = spots[pos]!;
    b.plan(pos, t0 + 3.4, add(base, vec(0.9, 0)));
    b.plan(pos, t0 + 4.4, add(base, vec(-0.9, 0)));
  }
  b.event(t0 + 4.5, (s) => {
    for (const tankPos of ["MT", "ST"] as Pos[]) {
      const tank = s.members[tankPos];
      for (const p of POSITIONS) {
        const m = s.members[p];
        if (!m.alive) continue;
        if (m === tank) {
          damage(s, m, 45, "ディープフリーズ", "距離減衰を捨てた", { countHit: false, logKind: "info" });
        } else {
          const d = dist(m, tank);
          const dmg = Math.max(0, 120 - 6.5 * d);
          if (dmg > 25) {
            damage(s, m, dmg, "ディープフリーズ", `${tankPos}の距離減衰に近すぎた`);
          }
        }
      }
    }
    const player = s.members[s.playerPos];
    if (player.alive && !player.moving && s.time >= player.jumpUntil) {
      player.frozenUntil = s.time + 3;
      player.debuffs.push({ name: "凍結", until: s.time + 3, color: "#7dd3fc" });
      damage(s, player, 50, "ディープフリーズ", "詠唱完了時に止まっていたため凍った");
    } else if (player.alive) {
      log(s, "ディープフリーズ: 動き続けていたので凍らなかった", "good");
    }
  });
  b.returnToDefault(t0 + 7);
}

// ---------- シャドウホーリー / ディメンションゼロ ----------
function shadowHoly(b: Builder, t0: number) {
  b.cast("シャドウホーリー", t0, 4);
  b.guide(t0 - 4, "シャドウホーリー", "ヒーラー対象の円形4:4頭割り。MT組は西(D)、ST組は東(B)。");
  markerEvent(b, t0 + 0.5, t0 + 4, ["H1", "H2"], "頭割り");
  const groups: { members: Pos[]; anchor: Vec }[] = [
    { members: MT_GROUP, anchor: vec(-9.5, 0) },
    { members: ST_GROUP, anchor: vec(9.5, 0) },
  ];
  for (const g of groups) {
    const spots: Partial<Record<Pos, Vec>> = {};
    g.members.forEach((pos, i) => {
      spots[pos] = add(g.anchor, vec((i % 2) * 2.2 - 1.1, Math.floor(i / 2) * 2.2 - 1.1));
    });
    b.assign(t0 + 0.3, t0 + 4, spots, groupOf(g.members[0]!) === "MT" ? "西で4:4" : "東で4:4");
    const circle: Shape = { kind: "circle", x: g.anchor.x, y: g.anchor.y, r: 5.2 };
    b.tele(circle, t0 + 1, t0 + 4, "orange");
    b.event(t0 + 4, (s) => {
      const inside = membersIn(s, circle);
      const share = 170 / Math.max(1, inside.length);
      for (const m of inside) {
        damage(s, m, share, "シャドウホーリー", inside.length >= 4 ? "4人で正しく受けた" : `頭割りが${inside.length}/4人しかいない`,
          { countHit: inside.length < 4, logKind: inside.length >= 4 ? "good" : "hit" });
      }
      const player = s.members[s.playerPos];
      if (g.members.includes(s.playerPos) && !inside.includes(player) && player.alive) {
        s.hits += 1;
        log(s, "シャドウホーリー: 自分の組の円に入っていなかった", "hit");
      }
    });
  }
  b.guide(t0 + 0.5, "シャドウホーリー", `あなたは${groupOf(b.playerPos)}組で${groupOf(b.playerPos) === "MT" ? "西(D)" : "東(B)"}側の円へ。`);
  b.returnToDefault(t0 + 6);
}

function dimensionZero(b: Builder, t0: number) {
  b.cast("ディメンションゼロ", t0, 4);
  const target: Pos = b.rng.bool() ? "H1" : "H2";
  b.guide(t0 - 4, "ディメンションゼロ", "ヒーラー対象の直線頭割り3連。全員で集合して受ける。");
  markerEvent(b, t0 + 0.5, t0 + 6.6, [target], "直線頭割り");
  const line: Shape = { kind: "capsule", x1: 0, y1: -2, x2: 0, y2: 14, w: 2.0 };
  b.tele(line, t0 + 1, t0 + 6.6, "orange");
  const order: Pos[] = ["MT", "ST", "D1", "D2", "D3", "D4", target === "H1" ? "H2" : "H1", target];
  const spots: Partial<Record<Pos, Vec>> = {};
  order.forEach((pos, i) => {
    spots[pos] = vec(i % 2 === 0 ? -0.8 : 0.8, 3.5 + i * 1.1);
  });
  b.assign(t0 + 0.3, t0 + 6.6, spots, "南の直線に集合");
  b.guide(t0 + 0.5, "ディメンションゼロ", `${target}対象の直線頭割り3連。ボス南側の直線に全員入って受ける。人数が足りないと大ダメージ。`);
  for (let i = 0; i < 3; i++) {
    b.event(t0 + 4 + i * 1.3, (s) => {
      const inside = membersIn(s, line);
      const share = 180 / Math.max(1, inside.length);
      for (const m of inside) {
        damage(s, m, share, "ディメンションゼロ", inside.length >= 8 ? "全員で正しく受けた" : `頭割りが${inside.length}/8人しかいない`,
          { countHit: inside.length < 8, logKind: inside.length >= 8 ? "good" : "hit" });
      }
      const player = s.members[s.playerPos];
      if (!inside.includes(player) && player.alive) {
        s.hits += 1;
        log(s, "ディメンションゼロ: 直線頭割りに入っていなかった", "hit");
      }
    });
  }
  b.returnToDefault(t0 + 8.5);
}

// ---------- 無の活性＋無の追跡 ----------
function chaseSet(b: Builder, tActive: number, pool: Pos[], setLabel: string): Pos[] {
  // 活性 (center safe) then chase.
  const resolveAt = voidActivationBack(b, tActive, "center", 4);
  const tSpawn = resolveAt + 0.5;
  const shuffled = [...pool].sort(() => b.rng.next() - 0.5);
  const firstTargets = shuffled.slice(0, 2);
  const secondTargets = shuffled.slice(2, 4);
  const used = [...firstTargets, ...secondTargets];
  const psi = Math.PI / 4 + b.rng.int(2) * (Math.PI / 2); // diagonal spawn
  const dirFirst = 1; // clockwise
  const dirSecond = b.chaseStyle === "nukemaru" ? -1 : 1;
  const dirLabel = (d: number) => (d > 0 ? "時計回り" : "反時計回り");
  b.guide(tActive - 4, `無の活性＋無の追跡（${setLabel}）`,
    `活性は中央安地。その後、小さい無2つが対角に現れて2人を追跡する。1番目は${dirLabel(dirFirst)}、2番目は${dirLabel(dirSecond)}に外周を逃げる。`);
  const playerRole = firstTargets.includes(b.playerPos)
    ? `あなたは1番目の追跡対象。外周を${dirLabel(dirFirst)}に逃げ続け、無を中央に近づけない。`
    : secondTargets.includes(b.playerPos)
      ? `あなたは2番目の追跡対象。線が移ったら外周を${dirLabel(dirSecond)}に逃げる。1番目の人とは逆側へ準備する。`
      : "あなたは追跡対象ではない。中央付近で待機し、追跡中の無に触らない。";
  b.guide(tSpawn - 1, `無の追跡（${setLabel}）`, playerRole);
  markerEvent(b, tSpawn, tSpawn + 10, firstTargets, "追跡1番目");
  markerEvent(b, tSpawn + 8, tSpawn + 20, secondTargets, "追跡2番目");
  // Non-target bots wait near center; targets run the outer ring.
  const allTargets = new Set(used);
  for (const pos of POSITIONS) {
    if (!allTargets.has(pos)) {
      b.plan(pos, tSpawn - 1, polar(CLOCK_ANGLE[pos] + Math.PI / 8, 4.6));
    }
  }
  if (!allTargets.has(b.playerPos)) {
    b.spot(tSpawn - 1, tSpawn + 20, polar(CLOCK_ANGLE[b.playerPos] + Math.PI / 8, 4.6), "中央で待機");
  }
  const ringPlans = (pos: Pos, startAngle: number, dir: number, from: number, dur: number) => {
    const steps = Math.floor(dur / 1.6);
    for (let i = 0; i <= steps; i++) {
      const t = from + i * 1.6;
      const angle = startAngle + dir * (i * 1.6 * 5.6) / 15.5;
      b.plan(pos, t, polar(angle, 15.5));
    }
  };
  firstTargets.forEach((pos, i) => {
    const startAngle = psi + i * Math.PI + dirFirst * 0.55;
    ringPlans(pos, startAngle, dirFirst, tSpawn - 1.5, 11.5);
    if (pos === b.playerPos) b.spot(tSpawn - 1.5, tSpawn + 2, polar(startAngle, 15.5), `外周を${dirLabel(dirFirst)}へ`);
  });
  secondTargets.forEach((pos, i) => {
    const firstStart = psi + i * Math.PI + dirFirst * 0.55;
    const orbAngleAtSwitch = firstStart + dirFirst * 3.61;
    const startAngle = orbAngleAtSwitch + dirSecond * 0.9;
    // Prepare on the opposite side before the switch, then run.
    b.plan(pos, tSpawn + 6, polar(startAngle, 15.5));
    ringPlans(pos, startAngle, dirSecond, tSpawn + 10, 10);
    if (pos === b.playerPos) b.spot(tSpawn + 6, tSpawn + 12, polar(startAngle, 15.5), `2番目の準備（${dirLabel(dirSecond)}）`);
  });
  b.event(tSpawn, (s) => {
    log(s, `無の追跡（${setLabel}）: ${firstTargets.join("・")}を追跡開始`, "info");
    for (let i = 0; i < 2; i++) {
      const start = polar(psi + i * Math.PI, 13);
      const e = addEntity(s, {
        kind: "chaseOrb", x: start.x, y: start.y, r: 1.5,
        from: tSpawn, until: tSpawn + 20, tetherTo: firstTargets[i]!,
      });
      let pauseUntil = 0;
      let hitCooldownUntil = 0;
      e.update = (st, dt) => {
        const targetPos = st.time < tSpawn + 10 ? firstTargets[i]! : secondTargets[i]!;
        e.tetherTo = targetPos;
        const target = st.members[targetPos];
        if (st.time >= pauseUntil && target.alive) {
          const to = norm(sub(target, e));
          e.x += to.x * 4.85 * dt;
          e.y += to.y * 4.85 * dt;
        }
        if (st.time < hitCooldownUntil) return;
        for (const p of POSITIONS) {
          const m = st.members[p];
          if (!m.alive || dist(m, e) > (p === targetPos ? 1.7 : 1.3)) continue;
          hitCooldownUntil = st.time + 1.2;
          pauseUntil = st.time + 1.2;
          if (p === targetPos) {
            m.chaseStacks += 1;
            const dmg = m.chaseStacks === 1 ? 35 : m.chaseStacks === 2 ? 60 : 100;
            m.debuffs.push({ name: "被ダメ上昇", until: st.time + 30, stacks: m.chaseStacks, color: "#c084fc" });
            damage(st, m, dmg, "無の追跡", `追跡する無に追いつかれた（${m.chaseStacks}回目）`);
          } else {
            damage(st, m, 45, "無の追跡", "追跡中の無に触れた");
          }
          break;
        }
      };
    }
  });
  b.event(tSpawn + 10, (s) => log(s, `無の追跡: 対象が${secondTargets.join("・")}に切り替わった`, "info"));
  // 活性 (cross) after the chase.
  voidActivationBack(b, tSpawn + 20.5, "cross", 4.5);
  return used;
}

// ---------- 雑魚フェーズ ----------
const TOWER_ANGLES = [-0.66, 0.66, Math.PI - 0.66, -Math.PI + 0.66]; // NE, SE, SW, NW (clockwise from north)
const TOWER_LABELS = ["北東", "南東", "南西", "北西"];
const TOWER_PAIRS: [Pos, Pos][] = [["MT", "D1"], ["ST", "D2"], ["H1", "D3"], ["H2", "D4"]];

function towerSet(b: Builder, tCast: number, fanGroup: "TH" | "DPS", setLabel: string, addDps: number) {
  const resolve = tCast + 4;
  const fanMembers: Pos[] = fanGroup === "TH" ? ["MT", "ST", "H1", "H2"] : ["D1", "D2", "D3", "D4"];
  const takers = POSITIONS.filter((p) => !fanMembers.includes(p));
  const startIdx = b.rng.int(4);
  // Assign towers by pair priority, clockwise from A (north), rotated by rng.
  const towerOf = new Map<Pos, number>();
  TOWER_PAIRS.forEach((pair, i) => {
    const taker = pair.find((p) => takers.includes(p))!;
    towerOf.set(taker, (startIdx + i) % 4);
  });
  b.cast("無の渦流", tCast, 4);
  const playerIsFan = fanMembers.includes(b.playerPos);
  b.guide(tCast - 4, `塔＋扇（${setLabel}）`,
    playerIsFan
      ? "あなたは扇マーカー対象。塔の間（特に間隔の狭い東西の間）に扇を捨てず、外側を向いて捨てる。"
      : `あなたは塔踏み担当。優先度 MTD1＞STD2＞H1D3＞H2D4、Aから時計回り。あなたの塔は${TOWER_LABELS[towerOf.get(b.playerPos)!]}。`);
  markerEvent(b, tCast + 0.3, resolve, fanMembers, "扇");
  const towerSpots: Partial<Record<Pos, Vec>> = {};
  for (const taker of takers) {
    towerSpots[taker] = polar(TOWER_ANGLES[towerOf.get(taker)!]!, 11.5);
  }
  b.assign(tCast + 0.3, resolve + 1, towerSpots, "担当の塔を踏む");
  const fanAngles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
  const fanSpots: Partial<Record<Pos, Vec>> = {};
  fanMembers.forEach((pos, i) => {
    fanSpots[pos] = polar(fanAngles[i]!, 15.5);
  });
  b.assign(tCast + 0.3, resolve + 1, fanSpots, "扇を外側へ捨てる");
  b.event(tCast + 0.3, (s) => {
    for (let i = 0; i < 4; i++) {
      const p = polar(TOWER_ANGLES[i]!, 11.5);
      addEntity(s, { kind: "tower", x: p.x, y: p.y, r: 2.8, from: tCast + 0.3, until: resolve + 0.5, label: TOWER_LABELS[i] });
    }
    log(s, `塔＋扇（${setLabel}）: ${fanGroup === "TH" ? "TH" : "DPS"}に扇マーカー`, "info");
  });
  // Fan telegraphs at assigned spots (judged from actual positions).
  fanMembers.forEach((pos) => {
    const spot = fanSpots[pos]!;
    b.tele({ kind: "sector", x: spot.x, y: spot.y, angle: angleOf(spot), half: 0.6, r: 13 }, tCast + 1, resolve, "orange");
  });
  b.event(resolve, (s) => {
    for (let i = 0; i < 4; i++) {
      const p = polar(TOWER_ANGLES[i]!, 11.5);
      const inside = membersIn(s, { kind: "circle", x: p.x, y: p.y, r: 2.8 });
      if (inside.length === 0) {
        wipe(s, `${TOWER_LABELS[i]}の塔を誰も踏めなかった`);
      }
    }
    for (const fanPos of fanMembers) {
      const m = s.members[fanPos];
      if (!m.alive) continue;
      const sector: Shape = { kind: "sector", x: m.x, y: m.y, angle: angleOf(m), half: 0.6, r: 13 };
      for (const other of membersIn(s, sector)) {
        if (other === m) continue;
        damage(s, other, 65, "無の渦流（扇）", `${fanPos}の扇範囲に入っていた`);
      }
      if (m.isPlayer) {
        const hitOthers = membersIn(s, sector).filter((o) => o !== m);
        if (hitOthers.length > 0) {
          s.hits += 1;
          log(s, "無の渦流（扇）: 自分の扇が塔担当に当たった", "hit");
        } else {
          log(s, "無の渦流（扇）: 扇を安全に捨てた", "good");
        }
      }
    }
  });
  // Tethered adds for tower takers.
  const tSpawn = resolve + 1;
  for (const taker of takers) {
    const towerPos = polar(TOWER_ANGLES[towerOf.get(taker)!]!, 14.5);
    const role = ROLE_OF[taker];
    b.event(tSpawn, (s) => {
      const e = addEntity(s, {
        kind: "add", x: towerPos.x, y: towerPos.y, r: 1.8,
        from: tSpawn, until: tSpawn + 60, hp: 60, maxHp: 60, tetherTo: taker,
        label: `${taker}の雑魚`,
      });
      e.update = (st, dt) => {
        if (e.dead) return;
        if (taker !== st.playerPos) e.hp = (e.hp ?? 0) - addDps * dt;
        if ((e.hp ?? 0) <= 0) {
          e.dead = true;
          e.tetherTo = null;
          if (taker === st.playerPos) log(st, "自分の雑魚を倒した。中央の大きい敵へ", "good");
        }
      };
      if (taker === s.playerPos) {
        log(s, "線で繋がった雑魚が出現。自分の雑魚だけ攻撃できる（攻撃ボタン）", "info");
      }
    });
    // Role mechanics.
    if (role === "tank") {
      const tDrain = tSpawn + 22;
      b.cast("ドレインタッチ", tDrain, 4);
      let interrupted = false;
      b.event(tDrain, (s) => {
        if (taker === s.playerPos) {
          s.interruptWindow = {
            until: tDrain + 4,
            resolve: (st, success) => {
              interrupted = success;
              if (success) log(st, "ドレインタッチを沈黙で止めた", "good");
            },
          };
          log(s, "雑魚がドレインタッチ詠唱中。沈黙ボタンで止める", "info");
        } else {
          interrupted = true; // bot tank interrupts
        }
      });
      b.event(tDrain + 4, (s) => {
        if (!interrupted) {
          damage(s, s.members[taker], 70, "ドレインタッチ", "沈黙で止められなかった");
          const add = s.entities.find((e) => e.kind === "add" && e.tetherTo === taker && !e.dead);
          if (add && add.hp !== undefined) add.hp = Math.min(add.maxHp ?? 60, add.hp + 20);
        }
        if (taker === s.playerPos) s.interruptWindow = null;
      });
      const tLine = tSpawn + 30;
      b.cast("高圧波動", tLine, 3);
      const lineShape: Shape = {
        kind: "capsule",
        x1: towerPos.x, y1: towerPos.y,
        x2: towerPos.x * 0.2, y2: towerPos.y * 0.2, w: 2.2,
      };
      b.tele(lineShape, tLine, tLine + 3, "red");
      b.event(tLine + 3, (s) => judgeShape(s, lineShape, 70, "高圧波動", "雑魚の直線強攻撃の中にいた"));
      // Tank dodges sideways out of the line.
      const dodge = add(polar(TOWER_ANGLES[towerOf.get(taker)!]!, 11.5), vec(3.5, 0));
      b.plan(taker, tLine + 0.3, dodge);
      if (taker === b.playerPos) {
        b.spot(tLine - 1, tLine + 3, dodge, "高圧波動の直線を避ける");
        b.guide(tLine - 1, "高圧波動", "タンク雑魚の直線強攻撃。線の外へ横に避ける。");
      }
    } else if (role === "healer") {
      const tDebuff = tSpawn + 12;
      let cleansed = false;
      b.event(tDebuff, (s) => {
        if (taker === s.playerPos) {
          s.members[taker].debuffs.push({ name: "病の呪詛", until: tDebuff + 8, color: "#84cc16" });
          s.esunaNeeded = {
            until: tDebuff + 8,
            resolve: (st, success) => {
              cleansed = success;
              if (success) {
                st.members[taker].debuffs = st.members[taker].debuffs.filter((d) => d.name !== "病の呪詛");
                log(st, "病の呪詛をエスナで消した", "good");
              }
            },
          };
          log(s, "病の呪詛が付いた。エスナボタンで自分を治す", "info");
        } else {
          cleansed = true;
        }
      });
      b.event(tDebuff + 8, (s) => {
        if (!cleansed && taker === s.playerPos) {
          damage(s, s.members[taker], 65, "病の呪詛", "エスナで消さなかった");
          s.esunaNeeded = null;
        }
      });
    } else {
      const tGaze = tSpawn + 8;
      b.cast("悪魔の瞳", tGaze, 3.5);
      if (taker === b.playerPos) {
        b.guide(tGaze - 2, "悪魔の瞳", "視線ギミック。詠唱完了の瞬間に雑魚へ背を向ける（最後に移動した方向が向きになる）。");
      }
      b.event(tGaze + 3.5, (s) => {
        const m = s.members[taker];
        if (!m.alive) return;
        const addEnt = s.entities.find((e) => e.kind === "add" && e.tetherTo === taker && !e.dead);
        if (!addEnt) return;
        if (taker !== s.playerPos) return; // bots look away
        const toAdd = angleOf(sub(addEnt, m));
        if (Math.abs(angleDiff(m.facing, toAdd)) < Math.PI / 3) {
          m.frozenUntil = s.time + 2;
          damage(s, m, 60, "悪魔の瞳", "視線ギミックで雑魚の方を向いていた");
        } else {
          log(s, "悪魔の瞳: 背を向けて回避した", "good");
        }
      });
    }
  }
  // Fan group attacks the central big add meanwhile.
  const centerSpots: Partial<Record<Pos, Vec>> = {};
  for (const pos of fanMembers) centerSpots[pos] = polar(CLOCK_ANGLE[pos], 5.5);
  b.assign(resolve + 2, resolve + 30, centerSpots, "中央の大きい敵を攻撃");
  const takerSpots: Partial<Record<Pos, Vec>> = {};
  for (const taker of takers) {
    takerSpots[taker] = polar(TOWER_ANGLES[towerOf.get(taker)!]!, 11.8);
  }
  b.assign(tSpawn + 0.5, tSpawn + 34, takerSpots, "自分の雑魚を攻撃");
}

function addsPhase(b: Builder) {
  b.cast("無の領域", 149, 4);
  b.guide(145, "無の領域（雑魚フェーズ）", "フィールドが変わり落下がなくなる。ノックバックが来るのでアムレン／堅実魔ボタンで無効化する。");
  b.event(153, (s) => {
    s.phase = "adds";
    s.fall = false;
    s.bossPresent = false;
    const player = s.members[s.playerPos];
    if (s.time >= s.armulUntil && player.alive) {
      const dirv = norm(player);
      const p = scale(dirv.x === 0 && dirv.y === 0 ? vec(0, 1) : dirv, 18.5);
      player.x = p.x; player.y = p.y;
      damage(s, player, 15, "無の領域", "ノックバックで外周まで飛ばされた（アムレン／堅実魔で無効化できる）");
    } else if (player.alive) {
      log(s, "ノックバックをアムレン／堅実魔で無効化した", "good");
    }
    const big = addEntity(s, {
      kind: "bigAdd", x: 0, y: 0, r: 3.2, from: 153, until: 260, hp: 2000, maxHp: 2000, label: "大きい敵",
    });
    big.update = (st, dt) => {
      if (big.dead) return;
      big.hp = (big.hp ?? 0) - 26 * dt;
      if ((big.hp ?? 0) <= 0 || st.time >= 243) {
        big.dead = true;
        log(st, "中央の大きい敵を倒した", "good");
      }
    };
    log(s, "雑魚フェーズ: 中央の大きい敵と、塔＋扇の処理", "info");
  });
  b.assign(154, 172, Object.fromEntries(POSITIONS.map((p) => [p, polar(CLOCK_ANGLE[p], 6)])) as Record<Pos, Vec>, "中央の敵を攻撃");
  const fanFirst: "TH" | "DPS" = b.rng.bool() ? "TH" : "DPS";
  towerSet(b, 173, fanFirst, "1セット目", 2.6);
  towerSet(b, 216, fanFirst === "TH" ? "DPS" : "TH", "2セット目", 4.5);
  // Light of hope DPS check.
  b.guide(240, "光の兆し", "中央に光の兆しが出現。制限時間内に全員で倒す（攻撃ボタン連打）。倒せないとワイプ。");
  b.event(244, (s) => {
    const light = addEntity(s, {
      kind: "light", x: 0, y: 0, r: 2.4, from: 244, until: 262, hp: 130, maxHp: 130, label: "光の兆し",
    });
    s.lightCheck = { until: 259, entityId: light.id };
    light.update = (st, dt) => {
      if (light.dead) return;
      light.hp = (light.hp ?? 0) - 6 * dt;
      if ((light.hp ?? 0) <= 0) {
        light.dead = true;
        st.lightCheck = null;
        log(st, "光の兆しを撃破した。後半へ", "good");
      }
    };
    log(s, "光の兆し出現: 15秒以内に倒す", "info");
  });
  b.assign(244, 259, Object.fromEntries(POSITIONS.map((p) => [p, polar(CLOCK_ANGLE[p], 5)])) as Record<Pos, Vec>, "光の兆しを攻撃");
  b.cast("無の波動", 247, 3);
  b.event(250, (s) => raidwide(s, 35, "無の波動"));
  b.event(259, (s) => {
    const light = s.entities.find((e) => e.kind === "light" && !e.dead);
    if (light) wipe(s, "光の兆しを制限時間内に倒せなかった");
  });
  b.event(260, (s) => {
    s.phase = "back";
    s.fall = true;
    s.bossPresent = true;
    for (const e of s.entities) if (e.kind === "add" || e.kind === "bigAdd" || e.kind === "light") e.dead = true;
    log(s, "後半フェーズ開始", "info");
  });
  b.returnToDefault(261);
}

// ---------- Assemble the full fight ----------
export function generateScript(seed: number, playerPos: Pos, chaseStyle: "nukemaru" | "rei"): Script {
  const rng = makeRng(seed);
  const b = new Builder(rng, playerPos, chaseStyle);
  b.guide(0, "戦闘開始", `あなたは${playerPos}（${groupOf(playerPos)}組）。WASD／矢印キーで移動。まずメテオレイン（全体攻撃）が来る。`);
  b.returnToDefault(0);

  // Front phase
  raidwideMechanic(b, 9, "メテオレイン", 32);
  const exp1: ExpansionPattern = { shape: rng.bool() ? "circle" : "donut", healers: rng.bool() ? 1 : 2 };
  voidExpansionFront(b, 21, exp1);
  voidActivationFront(b, 35);
  meltdown(b, 39);
  const wave1: "diffuse" | "converge" = rng.bool() ? "diffuse" : "converge";
  wave(b, 52, wave1);
  voidExpansionFront(b, 59, { shape: exp1.shape === "circle" ? "donut" : "circle", healers: exp1.healers === 1 ? 2 : 1 });
  chaosStream(b, 77);
  voidVortex(b, 107, false);
  wave(b, 117, wave1 === "diffuse" ? "converge" : "diffuse");
  deepFreeze(b, 127);
  raidwideMechanic(b, 135, "メテオレイン", 32);

  // Adds phase
  addsPhase(b);

  // Back phase
  raidwideMechanic(b, 262, "ライトレス・ワールド", 13, 6);
  raidwideMechanic(b, 282, "アルマゲスト", 36);
  voidExpansionBack(b, 293, { shape: rng.bool() ? "circle" : "donut", healers: rng.bool() ? 1 : 2 });
  voidActivationBack(b, 307);
  shadowHoly(b, 329);
  voidExpansionBack(b, 343, { shape: rng.bool() ? "circle" : "donut", healers: rng.bool() ? 1 : 2 });
  dimensionZero(b, 356);
  voidVortex(b, 372, true);
  // メルトダウン cast overlaps the vortex resolve (6:16).
  b.cast("メルトダウン", 376, 0.1);
  chaosStream(b, 393);
  raidwideMechanic(b, 428, "アルマゲスト", 36);
  const usedChase = chaseSet(b, 441, POSITIONS, "1セット目");
  wave(b, 474, rng.bool() ? "diffuse" : "converge");
  const remaining = POSITIONS.filter((p) => !usedChase.includes(p));
  chaseSet(b, 482, remaining.length >= 4 ? remaining : POSITIONS, "2セット目");
  wave(b, 515, rng.bool() ? "diffuse" : "converge");
  dimensionZero(b, 523);
  raidwideMechanic(b, 538, "アルマゲスト", 36);
  voidExpansionBack(b, 549, { shape: rng.bool() ? "circle" : "donut", healers: rng.bool() ? 1 : 2 });
  voidActivationBack(b, 564);
  deepFreeze(b, 584);
  voidExpansionBack(b, 597, { shape: rng.bool() ? "circle" : "donut", healers: rng.bool() ? 1 : 2 });
  dimensionZero(b, 606);
  raidwideMechanic(b, 626, "メテオレイン", 32);
  raidwideMechanic(b, 650, "アルマゲスト", 36);
  // Enrage: meteor spam then wipe if the boss is still alive.
  b.cast("メテオレイン", 656, 3);
  b.event(659, (s) => raidwide(s, 45, "メテオレイン"));
  b.cast("メテオレイン", 661, 3);
  b.event(664, (s) => raidwide(s, 60, "メテオレイン"));
  b.event(FIGHT_END, (s) => {
    if (!s.cleared) {
      s.enraged = true;
      wipe(s, "時間切れ（メテオレイン連打）");
    }
  });

  b.events.sort((x, y) => x.time - y.time);
  b.casts.sort((x, y) => x.start - y.start);
  b.guides.sort((x, y) => x.time - y.time);
  b.spots.sort((x, y) => x.from - y.from);
  for (const pos of POSITIONS) b.botPlans[pos].sort((x, y) => x.time - y.time);
  return {
    casts: b.casts,
    telegraphs: b.telegraphs,
    events: b.events,
    guides: b.guides,
    spots: b.spots,
    botPlans: b.botPlans,
  };
}

export { fmtTime };

// Canvas rendering of the arena. All shapes are original geometric drawings.
import {
ARENA_R, POSITIONS, ROLE_OF,
type Pos, type Shape, type State,
} from "./core";

const ROLE_COLOR: Record<string, string> = {
  tank: "#3b82f6", healer: "#22c55e", melee: "#ef4444", ranged: "#f97316",
};
const MARKERS: { label: string; angle: number; color: string }[] = [
  { label: "A", angle: -Math.PI / 2, color: "#ef4444" },
  { label: "1", angle: -Math.PI / 4, color: "#f59e0b" },
  { label: "B", angle: 0, color: "#eab308" },
  { label: "2", angle: Math.PI / 4, color: "#84cc16" },
  { label: "C", angle: Math.PI / 2, color: "#06b6d4" },
  { label: "3", angle: (3 * Math.PI) / 4, color: "#3b82f6" },
  { label: "D", angle: Math.PI, color: "#a855f7" },
  { label: "4", angle: (-3 * Math.PI) / 4, color: "#ec4899" },
];

export interface RenderOptions {
  showTelegraph: boolean;
  guideOn: boolean;
}

export function draw(ctx: CanvasRenderingContext2D, size: number, s: State, opts: RenderOptions) {
  const scale = size / 2 / (ARENA_R + 3.2);
  const cx = size / 2;
  const cy = size / 2;
  const X = (x: number) => cx + x * scale;
  const Y = (y: number) => cy + y * scale;
  const R = (r: number) => r * scale;
  const t = s.time;

  // Background void
  ctx.fillStyle = "#070a16";
  ctx.fillRect(0, 0, size, size);
  // scattered stars / void motes (deterministic)
  ctx.fillStyle = "rgba(148,163,255,0.35)";
  for (let i = 0; i < 70; i++) {
    const a = (i * 137.5 * Math.PI) / 180;
    const r = ARENA_R + 0.6 + ((i * 53) % 26) / 10;
    ctx.beginPath();
    ctx.arc(X(Math.cos(a) * r), Y(Math.sin(a) * r), 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Arena floor
  const floorGrad = ctx.createRadialGradient(cx, cy, R(2), cx, cy, R(ARENA_R));
  if (s.phase === "adds") {
    floorGrad.addColorStop(0, "#2a2340");
    floorGrad.addColorStop(1, "#171233");
  } else {
    floorGrad.addColorStop(0, "#232c4d");
    floorGrad.addColorStop(0.75, "#18203c");
    floorGrad.addColorStop(1, "#10162c");
  }
  ctx.beginPath();
  ctx.arc(cx, cy, R(ARENA_R), 0, Math.PI * 2);
  ctx.fillStyle = floorGrad;
  ctx.fill();
  // floor rings + faint circle pattern (markers sit just outside it)
  ctx.strokeStyle = "rgba(160,175,230,0.16)";
  ctx.lineWidth = 1;
  for (const rr of [5, 10, 14]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R(rr), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(160,175,230,0.10)";
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(X(Math.cos(a) * 3.6), Y(Math.sin(a) * 3.6));
    ctx.lineTo(X(Math.cos(a) * ARENA_R), Y(Math.sin(a) * ARENA_R));
    ctx.stroke();
  }
  // Edge ring
  ctx.beginPath();
  ctx.arc(cx, cy, R(ARENA_R), 0, Math.PI * 2);
  ctx.strokeStyle = s.fall ? "rgba(255,90,90,0.75)" : "rgba(120,200,255,0.55)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Field markers just outside the faint circle pattern (r=14)
  ctx.font = `700 ${Math.max(11, R(1.15))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const mk of MARKERS) {
    const mx = X(Math.cos(mk.angle) * 15.6);
    const my = Y(Math.sin(mk.angle) * 15.6);
    ctx.beginPath();
    ctx.arc(mx, my, R(1.05), 0, Math.PI * 2);
    ctx.fillStyle = mk.color + "33";
    ctx.fill();
    ctx.strokeStyle = mk.color;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = mk.color;
    ctx.fillText(mk.label, mx, my);
  }

  // Telegraphs
  const drawShape = (shape: Shape, fill: string, stroke: string) => {
    ctx.beginPath();
    switch (shape.kind) {
      case "circle":
        ctx.arc(X(shape.x), Y(shape.y), R(shape.r), 0, Math.PI * 2);
        break;
      case "donut":
        ctx.arc(X(shape.x), Y(shape.y), R(shape.rOut), 0, Math.PI * 2);
        ctx.arc(X(shape.x), Y(shape.y), R(shape.rIn), 0, Math.PI * 2, true);
        break;
      case "sector":
        ctx.moveTo(X(shape.x), Y(shape.y));
        ctx.arc(X(shape.x), Y(shape.y), R(shape.r), shape.angle - shape.half, shape.angle + shape.half);
        ctx.closePath();
        break;
      case "capsule": {
        const dx = shape.x2 - shape.x1;
        const dy = shape.y2 - shape.y1;
        const l = Math.hypot(dx, dy) || 1;
        const px = (-dy / l) * shape.w;
        const py = (dx / l) * shape.w;
        ctx.moveTo(X(shape.x1 + px), Y(shape.y1 + py));
        ctx.lineTo(X(shape.x2 + px), Y(shape.y2 + py));
        ctx.arc(X(shape.x2), Y(shape.y2), R(shape.w), Math.atan2(py, px), Math.atan2(-py, -px), false);
        ctx.lineTo(X(shape.x1 - px), Y(shape.y1 - py));
        ctx.arc(X(shape.x1), Y(shape.y1), R(shape.w), Math.atan2(-py, -px), Math.atan2(py, px), false);
        ctx.closePath();
        break;
      }
    }
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  };
  const teleColors = {
    orange: ["rgba(255,122,26,0.30)", "rgba(255,150,60,0.9)"],
    red: ["rgba(255,59,48,0.32)", "rgba(255,90,80,0.95)"],
    purple: ["rgba(168,85,247,0.28)", "rgba(192,132,252,0.9)"],
    cyan: ["rgba(53,208,186,0.25)", "rgba(53,208,186,0.9)"],
  } as const;
  for (const tele of s.script.telegraphs) {
    const active = t >= tele.from && t < tele.until;
    const flashing = t >= tele.until && t < (tele.flashUntil ?? tele.until);
    if (!active && !flashing) continue;
    if (active && !opts.showTelegraph) continue;
    const [fill, stroke] = teleColors[tele.color ?? "orange"];
    drawShape(tele.shape, flashing ? fill.replace(/0\.\d+\)/, "0.55)") : fill, stroke);
  }
  // Puddle entities act as dynamic telegraphs
  for (const e of s.entities) {
    if (e.kind !== "puddle" || e.dead || t < e.from || t > e.until) continue;
    if (!opts.showTelegraph) continue;
    const [fill, stroke] = e.color === "red" ? teleColors.red : teleColors.orange;
    drawShape({ kind: "circle", x: e.x, y: e.y, r: e.r }, fill, stroke);
  }

  // Player spot guide ring
  if (opts.guideOn) {
    const spot = [...s.script.spots].reverse().find((sp) => t >= sp.from && t <= sp.until);
    if (spot) {
      const pulse = 1 + Math.sin(t * 5) * 0.08;
      ctx.beginPath();
      ctx.arc(X(spot.x), Y(spot.y), R(1.15 * pulse), 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(53,208,186,0.95)";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(X(spot.x), Y(spot.y), R(0.28), 0, Math.PI * 2);
      ctx.fillStyle = "rgba(53,208,186,0.9)";
      ctx.fill();
    }
  }

  // Tethers
  for (const e of s.entities) {
    if (e.dead || !e.tetherTo || t < e.from || t > e.until) continue;
    const m = s.members[e.tetherTo];
    ctx.beginPath();
    ctx.moveTo(X(e.x), Y(e.y));
    ctx.lineTo(X(m.x), Y(m.y));
    ctx.strokeStyle = e.kind === "chaseOrb" ? "rgba(255,80,80,0.85)" : "rgba(220,180,255,0.6)";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Boss
  if (s.bossPresent && !s.cleared) {
    // target ring
    ctx.beginPath();
    ctx.arc(cx, cy, R(3.6), 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,90,90,0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R(3.6), -Math.PI / 2 - 0.35, -Math.PI / 2 + 0.35);
    ctx.strokeStyle = "rgba(255,90,90,0.95)";
    ctx.lineWidth = 4;
    ctx.stroke();
    // body: layered dark violet discs + horns (original geometric figure)
    const bob = Math.sin(t * 1.6) * 0.12;
    ctx.beginPath();
    ctx.arc(cx, Y(bob), R(2.5), 0, Math.PI * 2);
    ctx.fillStyle = "#1b1035";
    ctx.fill();
    ctx.strokeStyle = "#7c3aed";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, Y(bob), R(1.55), 0, Math.PI * 2);
    ctx.fillStyle = "#2a1650";
    ctx.fill();
    ctx.strokeStyle = "#a855f7";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // horns
    ctx.fillStyle = "#4c1d95";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(X(side * 1.7), Y(bob - 1.7));
      ctx.lineTo(X(side * 3.1), Y(bob - 3.0));
      ctx.lineTo(X(side * 2.5), Y(bob - 0.9));
      ctx.closePath();
      ctx.fill();
    }
    // eyes
    ctx.fillStyle = "#f0abfc";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(X(side * 0.55), Y(bob - 0.35), R(0.22), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = `600 ${Math.max(10, R(0.95))}px sans-serif`;
    ctx.fillStyle = "rgba(232,236,248,0.85)";
    ctx.fillText("エヌオー", cx, Y(4.6));
  }

  // Entities
  for (const e of s.entities) {
    if (e.dead || t < e.from || t > e.until || e.kind === "puddle") continue;
    const ex = X(e.x);
    const ey = Y(e.y);
    if (e.kind === "void" || e.kind === "smallVoid" || e.kind === "chaseOrb" || e.kind === "chaosOrb") {
      const isChaos = e.kind === "chaosOrb";
      const base = isChaos ? (e.color ?? "#a855f7") : e.kind === "chaseOrb" ? "#dc2626" : "#3b0764";
      const grad = ctx.createRadialGradient(ex, ey, 1, ex, ey, R(e.r));
      grad.addColorStop(0, "#050208");
      grad.addColorStop(0.7, base);
      grad.addColorStop(1, "rgba(124,58,237,0.15)");
      ctx.beginPath();
      ctx.arc(ex, ey, R(e.r), 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = isChaos ? base : "#a855f7";
      ctx.lineWidth = 2;
      ctx.stroke();
      // swirl arcs
      ctx.strokeStyle = "rgba(216,180,254,0.65)";
      ctx.lineWidth = 1.4;
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.arc(ex, ey, R(e.r * (0.45 + k * 0.25)), t * 2.4 + k * 2.1, t * 2.4 + k * 2.1 + 2.2);
        ctx.stroke();
      }
      if (e.label) {
        ctx.font = `700 ${Math.max(10, R(0.95))}px sans-serif`;
        ctx.fillStyle = "#e8ecf8";
        ctx.fillText(e.label, ex, ey - R(e.r) - 8);
      }
    } else if (e.kind === "tower") {
      ctx.beginPath();
      ctx.arc(ex, ey, R(e.r), 0, Math.PI * 2);
      ctx.fillStyle = "rgba(53,208,186,0.16)";
      ctx.fill();
      ctx.strokeStyle = "#35d0ba";
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex, ey, R(0.85), 0, Math.PI * 2);
      ctx.fillStyle = "rgba(53,208,186,0.5)";
      ctx.fill();
      if (e.label) {
        ctx.font = `600 ${Math.max(10, R(0.9))}px sans-serif`;
        ctx.fillStyle = "#a7f3ea";
        ctx.fillText(`塔 ${e.label}`, ex, ey - R(e.r) - 8);
      }
    } else {
      // add / bigAdd / light
      const isLight = e.kind === "light";
      ctx.beginPath();
      ctx.arc(ex, ey, R(e.r), 0, Math.PI * 2);
      ctx.fillStyle = isLight ? "#fef9c3" : "#241245";
      ctx.fill();
      ctx.strokeStyle = isLight ? "#eab308" : "#8b5cf6";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      if (!isLight) {
        ctx.fillStyle = "#f0abfc";
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(ex + side * R(e.r * 0.32), ey - R(e.r * 0.18), R(0.16), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (e.label) {
        ctx.font = `600 ${Math.max(10, R(0.9))}px sans-serif`;
        ctx.fillStyle = "rgba(232,236,248,0.9)";
        ctx.fillText(e.label, ex, ey - R(e.r) - 14);
      }
      if (e.hp !== undefined && e.maxHp) {
        const w = R(e.r * 2);
        const pct = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(ex - w / 2, ey - R(e.r) - 10, w, 5);
        ctx.fillStyle = isLight ? "#eab308" : "#ef4444";
        ctx.fillRect(ex - w / 2, ey - R(e.r) - 10, w * pct, 5);
      }
    }
  }

  // Members
  for (const pos of POSITIONS) {
    const m = s.members[pos];
    const mx = X(m.x);
    const my = Y(m.y);
    const jumping = t < m.jumpUntil;
    const lift = jumping ? Math.sin(((m.jumpUntil - t) / 0.55) * Math.PI) * R(0.9) : 0;
    const r = R(0.85) * (jumping ? 1.12 : 1);
    // shadow
    ctx.beginPath();
    ctx.ellipse(mx, my + R(0.55), r * 0.8, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fill();
    // shackle ring
    if (t < m.shackleUntil && m.alive) {
      ctx.beginPath();
      ctx.arc(mx, my - lift, r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = "#ff7a1a";
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(mx, my - lift, r, 0, Math.PI * 2);
    ctx.fillStyle = m.alive ? (ROLE_COLOR[ROLE_OF[pos]] ?? "#888") : "#3f3f46";
    ctx.fill();
    ctx.strokeStyle = m.isPlayer ? "#ffffff" : "rgba(10,10,20,0.7)";
    ctx.lineWidth = m.isPlayer ? 3 : 1.6;
    ctx.stroke();
    if (t < m.frozenUntil && m.alive) {
      ctx.beginPath();
      ctx.arc(mx, my - lift, r + 2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(125,211,252,0.45)";
      ctx.fill();
    }
    // facing arrow
    if (m.alive) {
      const fx = mx + Math.cos(m.facing) * (r + 4);
      const fy = my - lift + Math.sin(m.facing) * (r + 4);
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(mx + Math.cos(m.facing + 2.5) * r * 0.7, my - lift + Math.sin(m.facing + 2.5) * r * 0.7);
      ctx.lineTo(mx + Math.cos(m.facing - 2.5) * r * 0.7, my - lift + Math.sin(m.facing - 2.5) * r * 0.7);
      ctx.closePath();
      ctx.fillStyle = m.isPlayer ? "#ffffff" : "rgba(255,255,255,0.75)";
      ctx.fill();
    }
    // position label
    ctx.font = `700 ${Math.max(10, R(0.92))}px sans-serif`;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = 3;
    ctx.strokeText(pos, mx, my - lift);
    ctx.fillText(pos, mx, my - lift);
    if (!m.alive) {
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(mx - r, my - lift - r);
      ctx.lineTo(mx + r, my - lift + r);
      ctx.moveTo(mx + r, my - lift - r);
      ctx.lineTo(mx - r, my - lift + r);
      ctx.stroke();
    }
    // marker badge
    if (m.marker && t <= m.markerUntil && m.alive) {
      ctx.font = `700 ${Math.max(10, R(0.95))}px sans-serif`;
      const label = m.marker;
      const w = ctx.measureText(label).width + 12;
      const bx = mx - w / 2;
      const by = my - lift - r - 24;
      ctx.fillStyle = "rgba(220,38,38,0.92)";
      ctx.beginPath();
      ctx.roundRect(bx, by, w, 17, 8);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, mx, by + 9);
    }
    // debuff dots
    m.debuffs.slice(0, 4).forEach((d, i) => {
      ctx.beginPath();
      ctx.arc(mx - 12 + i * 8, my - lift + r + 8, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = d.color;
      ctx.fill();
    });
  }
}

export function roleColor(pos: Pos): string {
  return ROLE_COLOR[ROLE_OF[pos]] ?? "#888";
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
Pause, Play, RotateCcw, Footprints, ArrowBigUp, Shield, VolumeX,
Sparkles, Sword, Info, Trophy, Skull, RefreshCw,
} from "lucide-react";
import {
POSITIONS, ROLE_OF, fmtTime, groupOf,
type LogEntry, type Pos, type State,
} from "./sim/core";
import { createState, update, useAbility, type AbilityId } from "./sim/engine";
import { FIGHT_END, TIMELINE } from "./sim/script";
import { draw, roleColor } from "./sim/render";

interface Settings {
  position: Pos;
  speed: number;
  damageOn: boolean;
  autoPause: boolean;
  showTelegraph: boolean;
  guideOn: boolean;
  fixedSeed: boolean;
  leadIn: boolean;
  seed: number;
  chaseStyle: "nukemaru" | "rei";
}

const DEFAULT_SETTINGS: Settings = {
  position: "D1", speed: 1, damageOn: true, autoPause: true,
  showTelegraph: true, guideOn: true, fixedSeed: false, leadIn: true, seed: 12345,
  chaseStyle: "nukemaru",
};

interface Records {
  attempts: number;
  clears: number;
  bestReachSec: number;
  totalHits: number;
}

const DEFAULT_RECORDS: Records = { attempts: 0, clears: 0, bestReachSec: 0, totalHits: 0 };

const SETTINGS_KEY = "ff14-enuo-simulator:settings";
const RECORDS_KEY = "ff14-enuo-simulator:records";

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      position: POSITIONS.includes(parsed.position as Pos) ? (parsed.position as Pos) : DEFAULT_SETTINGS.position,
      chaseStyle: parsed.chaseStyle === "rei" ? "rei" : "nukemaru",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadRecords(): Records {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return DEFAULT_RECORDS;
    return { ...DEFAULT_RECORDS, ...(JSON.parse(raw) as Partial<Records>) };
  } catch {
    return DEFAULT_RECORDS;
  }
}

interface Hud {
  time: number;
  playing: boolean;
  cast: { name: string; pct: number; remain: number } | null;
  guide: { title: string; text: string } | null;
  next: { time: number; name: string } | null;
  party: { pos: Pos; hp: number; alive: boolean; marker: string | null; debuffs: string[] }[];
  log: LogEntry[];
  bossPct: number;
  bossPresent: boolean;
  phase: string;
  hits: number;
  wipe: string | null;
  cleared: boolean;
  deadPaused: boolean;
  cds: Record<string, number>;
  sprintLeft: number;
  lightLeft: number | null;
  interruptActive: boolean;
  esunaActive: boolean;
  spotLabel: string | null;
}

function readHud(s: State): Hud {
  const cast = [...s.script.casts].reverse().find((c) => s.time >= c.start && s.time < c.end) ?? null;
  const guide = [...s.script.guides].reverse().find((g) => g.time <= s.time) ?? null;
  const next = TIMELINE.find((e) => e.time > s.time + 0.5) ?? null;
  const spot = [...s.script.spots].reverse().find((sp) => s.time >= sp.from && s.time <= sp.until) ?? null;
  return {
    time: s.time,
    playing: s.playing,
    cast: cast ? { name: cast.name, pct: (s.time - cast.start) / Math.max(0.1, cast.end - cast.start), remain: cast.end - s.time } : null,
    guide,
    next: next ? { time: next.time, name: next.name } : null,
    party: POSITIONS.map((pos) => {
      const m = s.members[pos];
      return {
        pos, hp: Math.max(0, Math.round(m.hp)), alive: m.alive,
        marker: m.marker && s.time <= m.markerUntil ? m.marker : null,
        debuffs: m.debuffs.map((d) => d.name),
      };
    }),
    log: s.log.slice(-40),
    bossPct: Math.max(0, (s.bossHp / s.bossMaxHp) * 100),
    bossPresent: s.bossPresent,
    phase: s.phase === "front" ? "前半" : s.phase === "adds" ? "雑魚フェーズ" : "後半",
    hits: s.hits,
    wipe: s.wipe,
    cleared: s.cleared,
    deadPaused: s.playerDeadPaused && !s.members[s.playerPos].alive,
    cds: { ...s.cds },
    sprintLeft: Math.max(0, s.sprintUntil - s.time),
    lightLeft: s.lightCheck ? Math.max(0, s.lightCheck.until - s.time) : null,
    interruptActive: !!s.interruptWindow && s.time <= s.interruptWindow.until,
    esunaActive: !!s.esunaNeeded && s.time <= s.esunaNeeded.until,
    spotLabel: spot?.label ?? null,
  };
}

export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [records, setRecords] = useState<Records>(loadRecords);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [currentSeed, setCurrentSeed] = useState(DEFAULT_SETTINGS.seed);
  const [startAt, setStartAt] = useState(0);
  const [hud, setHud] = useState<Hud | null>(null);
  const [showAbout, setShowAbout] = useState(false);

  const simRef = useRef<State | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const arenaWrapRef = useRef<HTMLDivElement | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const joyRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const logRef = useRef<HTMLDivElement | null>(null);

  const recordResult = useCallback(
    (args: { reachedSec: number; hits: number; cleared: boolean }) => {
      setRecords((prev) => {
        const next: Records = {
          attempts: prev.attempts + 1,
          clears: prev.clears + (args.cleared ? 1 : 0),
          bestReachSec: Math.max(prev.bestReachSec, args.reachedSec),
          totalHits: prev.totalHits + args.hits,
        };
        try { localStorage.setItem(RECORDS_KEY, JSON.stringify(next)); } catch { /* 保存できない環境では記録なしで続行 */ }
        return next;
      });
    },
    [],
  );
  const resetRecords = useCallback(() => {
    setRecords(DEFAULT_RECORDS);
    try { localStorage.setItem(RECORDS_KEY, JSON.stringify(DEFAULT_RECORDS)); } catch { /* noop */ }
  }, []);
  const recordMutateRef = useRef(recordResult);
  recordMutateRef.current = recordResult;

  const newRun = useCallback((start: number, seed: number, pos?: Pos) => {
    const st = settingsRef.current;
    simRef.current = createState({
      seed,
      playerPos: pos ?? st.position,
      chaseStyle: st.chaseStyle,
      startAt: start,
      damageOn: st.damageOn,
      autoPause: st.autoPause,
      speed: st.speed,
    });
    setStartAt(start);
    setCurrentSeed(seed);
    setHud(readHud(simRef.current));
  }, []);

  useEffect(() => {
    if (settingsLoaded) return;
    const s = settingsRef.current;
    setCurrentSeed(s.seed);
    setSettingsLoaded(true);
    newRun(0, s.seed, s.position);
  }, [settingsLoaded, newRun]);

  useEffect(() => {
    if (!settingsLoaded) return;
    const id = setTimeout(() => {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* noop */ }
    }, 600);
    return () => clearTimeout(id);
  }, [settings, settingsLoaded]);

  useEffect(() => {
    const s = simRef.current;
    if (!s) return;
    s.damageOn = settings.damageOn;
    s.autoPause = settings.autoPause;
    s.speed = settings.speed;
  }, [settings.damageOn, settings.autoPause, settings.speed]);

  const freshSeed = () => Math.floor(Math.random() * 900000) + 1000;

  const startFrom = useCallback((time: number, keepSeed = false) => {
    const st = settingsRef.current;
    const seed = keepSeed || st.fixedSeed ? currentSeed : freshSeed();
    const lead = st.leadIn ? 3 : 0;
    newRun(Math.max(0, time - lead), seed);
    if (simRef.current) simRef.current.playing = true;
  }, [currentSeed, newRun]);

  const togglePlay = useCallback(() => {
    const s = simRef.current;
    if (!s || s.wipe || s.cleared) return;
    s.playing = !s.playing;
    setHud(readHud(s));
  }, []);

  const revive = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    const player = s.members[s.playerPos];
    player.alive = true;
    player.hp = 60;
    player.frozenUntil = 0;
    s.playerDeadPaused = false;
    s.playing = true;
    setHud(readHud(s));
  }, []);

  const ability = useCallback((id: AbilityId) => {
    const s = simRef.current;
    if (!s) return;
    if (!s.playing && !s.wipe && !s.cleared) s.playing = true;
    useAbility(s, id);
    setHud(readHud(s));
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastHud = 0;
    const padPrev: boolean[] = [];
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      last = now;
      const s = simRef.current;
      const canvas = canvasRef.current;
      const wrap = arenaWrapRef.current;
      if (!s || !canvas || !wrap) return;
      const keys = keysRef.current;
      let mx = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
      let my = (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - (keys.has("w") || keys.has("arrowup") ? 1 : 0);
      mx += joyRef.current.x;
      my += joyRef.current.y;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) {
        if (!pad) continue;
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        if (Math.hypot(ax, ay) > 0.22) {
          mx += ax;
          my += ay;
        }
        const btn = (i: number) => pad.buttons[i]?.pressed ?? false;
        const edge = (i: number) => btn(i) && !padPrev[i];
        if (edge(0)) useAbility(s, "jump");
        if (edge(1)) useAbility(s, "attack");
        if (edge(2)) useAbility(s, "armul");
        if (edge(3)) useAbility(s, ROLE_OF[s.playerPos] === "tank" ? "interrupt" : "esuna");
        if (edge(5)) useAbility(s, "sprint");
        if (edge(9)) togglePlay();
        for (let i = 0; i < pad.buttons.length; i++) padPrev[i] = btn(i);
        break;
      }
      const mag = Math.hypot(mx, my);
      const move = mag > 1 ? { x: mx / mag, y: my / mag } : { x: mx, y: my };
      const wasPlaying = s.playing;
      update(s, dt, { move });
      if ((s.wipe || s.cleared) && !s.recorded) {
        s.recorded = true;
        recordMutateRef.current({
          reachedSec: Math.min(s.time, FIGHT_END),
          hits: s.hits,
          cleared: s.cleared && s.startedAt <= 3,
        });
      }
      const size = Math.min(wrap.clientWidth, wrap.clientHeight || wrap.clientWidth);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(size * dpr)) {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
        canvas.style.width = `${size}px`;
        canvas.style.height = `${size}px`;
      }
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        draw(ctx, size, s, {
          showTelegraph: settingsRef.current.showTelegraph,
          guideOn: settingsRef.current.guideOn,
        });
      }
      if (now - lastHud > 120 || (wasPlaying && !s.playing)) {
        lastHud = now;
        setHud(readHud(s));
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [togglePlay]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA") return;
      const key = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) e.preventDefault();
      if (e.repeat) return;
      if (key === " ") ability("jump");
      else if (key === "shift") ability("sprint");
      else if (key === "q") ability("armul");
      else if (key === "e") ability(ROLE_OF[settingsRef.current.position] === "tank" ? "interrupt" : "esuna");
      else if (key === "f" || key === "1") ability("attack");
      else if (key === "p") togglePlay();
      else keysRef.current.add(key);
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [ability, togglePlay]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = 0;
  }, [hud?.log.length]);

  const role = ROLE_OF[settings.position];
  const currentTimelineIdx = useMemo(() => {
    if (!hud) return -1;
    let idx = -1;
    TIMELINE.forEach((e, i) => {
      if (hud.time >= e.time - 3) idx = i;
    });
    return idx;
  }, [hud]);

  const changePosition = (pos: Pos) => {
    setSettings((s) => ({ ...s, position: pos }));
    settingsRef.current = { ...settingsRef.current, position: pos };
    newRun(startAt, currentSeed, pos);
  };

  const onCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = simRef.current;
    const canvas = canvasRef.current;
    if (!s || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const size = rect.width;
    const scale = size / 2 / 23.2;
    const x = (e.clientX - rect.left - size / 2) / scale;
    const y = (e.clientY - rect.top - size / 2) / scale;
    s.moveTarget = { x, y };
    if (!s.playing && !s.wipe && !s.cleared) s.playing = true;
  };

  const abilityBtn = (
    id: AbilityId,
    label: string,
    icon: React.ReactNode,
    opts?: { disabled?: boolean; highlight?: boolean; keyHint?: string; padHint?: string; unavailableReason?: string },
  ) => {
    const cdLeft = hud ? Math.max(0, (hud.cds[id] ?? 0) - hud.time) : 0;
    const disabled = opts?.disabled || cdLeft > 0;
    const unavailable = !disabled && !opts?.highlight && !!opts?.unavailableReason;
    return (
      <button
        key={id}
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => ability(id)}
        className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1.5 text-xs font-semibold transition-colors ${
          opts?.highlight
            ? "animate-pulse border-red-400 bg-red-500/30 text-white"
            : disabled
              ? "border-white/10 bg-white/5 text-white/35"
              : unavailable
                ? "border-white/10 bg-white/5 text-white/55 hover:bg-white/10 active:bg-white/15"
                : "border-white/15 bg-white/10 text-white hover:bg-white/20 active:bg-white/25"
        }`}
      >
        {icon}
        <span>{label}</span>
        {opts?.keyHint && (
          <span className="text-[10px] font-normal text-white/45">
            {opts.keyHint}
            {opts.padHint ? ` / ${opts.padHint}` : ""}
          </span>
        )}
        {unavailable && <span className="text-[10px] font-normal text-amber-300/80">{opts.unavailableReason}</span>}
        {cdLeft > 0 && (
          <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/55 font-mono text-base text-white">
            {cdLeft.toFixed(0)}
          </span>
        )}
      </button>
    );
  };

  const toggleRow = (label: string, value: boolean, onChange: (v: boolean) => void) => (
    <div className="flex min-h-9 items-center justify-between gap-2 text-sm text-white/85">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={() => onChange(!value)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${value ? "bg-teal-400" : "bg-white/20"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${value ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );

return (
<div className="min-h-dvh bg-[#0b0e1a] text-[#e8ecf8]">
<header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 pt-3">
<h1 className="text-xl font-bold">極エヌオー討滅戦 練習シミュレーター</h1>
<p className="text-sm text-white/55">非公式ファンツール（ぬけまる式）</p>
</header>
<div className="flex flex-wrap items-center gap-2 px-3 pb-2 pt-2">
<button
type="button"
onClick={togglePlay}
aria-label={hud?.playing? "一時停止": "再生"}
className="flex min-h-10 items-center gap-1.5 rounded-lg bg-teal-400 px-4 font-bold text-[#06251f] hover:bg-teal-300"
>
{hud?.playing? <Pause size={18} />: <Play size={18} />}
{hud?.playing? "一時停止": "再生"}
</button>
<button
type="button"
onClick={() => startFrom(startAt + (settings.leadIn ? 3 : 0), true)}
aria-label="同じパターンでリセット"
className="flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 text-sm font-semibold hover:bg-white/20"
>
<RotateCcw size={16} /> リセット
</button>
<label className="flex items-center gap-1.5 text-sm text-white/75">
ポジション
<select
aria-label="ポジション"
value={settings.position}
onChange={(e) => changePosition(e.target.value as Pos)}
className="min-h-10 rounded-lg border border-white/15 bg-[#141a2e] px-2 font-bold text-white"
>
{POSITIONS.map((p) => (
<option key={p} value={p}>
{p}（{groupOf(p)}組）
</option>
))}
</select>
</label>
<div className="flex items-center gap-1" role="group" aria-label="再生速度">
{[0.5, 1, 1.5].map((v) => (
<button
key={v}
type="button"
aria-label={`速度${v}倍`}
aria-pressed={settings.speed === v}
onClick={() => setSettings((s) => ({...s, speed: v}))}
className={`min-h-10 rounded-lg px-2.5 font-mono text-sm font-bold ${
settings.speed === v? "bg-teal-400 text-[#06251f]": "border border-white/15 bg-white/10 text-white/80"
}`}
>
{v}×
</button>
))}
</div>
<div className="ml-auto flex items-center gap-3 font-mono text-sm">
<span aria-label="経過時間" className="text-lg font-bold">{fmtTime(hud?.time?? 0)}</span>
<span className="hidden text-white/55 sm:inline">{hud?.phase}</span>
<span className="hidden text-white/55 md:inline">被弾 {hud?.hits?? 0}回</span>
</div>
</div>
<div className="mx-3 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
<div
className="h-full bg-teal-400 transition-[width] duration-150"
style={{ width: `${Math.min(100, ((hud?.time?? 0) / FIGHT_END) * 100)}%`}}
/>
</div>

<main>
<div className="flex flex-col gap-3 p-3 lg:grid lg:h-full lg:grid-cols-[270px_minmax(0,1fr)_300px]">
<section className="order-1 flex min-w-0 flex-col gap-2 lg:order-2">
<div className="min-h-[76px] rounded-xl border border-white/10 bg-[#141a2e] px-3 py-2">
{hud?.cast? (
<div>
<div className="flex items-baseline justify-between">
<span className="text-lg font-bold text-amber-300">{hud.cast.name}</span>
<span className="font-mono text-sm text-white/60">{hud.cast.remain.toFixed(1)}秒</span>
</div>
<div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/10">
<div className="h-full bg-amber-400" style={{ width: `${hud.cast.pct * 100}%`}} />
</div>
</div>
): (
<div className="flex items-baseline justify-between">
<span className="font-bold text-white/70">
{hud?.next? `次: ${hud.next.name}`: "終盤"}
</span>
{hud?.next && <span className="font-mono text-sm text-white/50">{fmtTime(hud.next.time)}</span>}
</div>
)}
{settings.guideOn && hud?.guide && (
<p className="mt-1.5 text-sm leading-snug text-teal-100/90">
<span className="font-bold text-teal-300">{hud.guide.title}: </span>
{hud.guide.text}
{hud.spotLabel && <span className="text-teal-300">（水色の輪があなたの立ち位置）</span>}
</p>
)}
{hud?.lightLeft!== null && hud?.lightLeft!== undefined && (
<p className="mt-1 font-bold text-yellow-300">
光の兆し撃破まで残り {hud.lightLeft.toFixed(1)}秒 — 攻撃ボタン連打！
</p>
)}
</div>
<div className="flex items-center gap-2 text-xs">
<span className="shrink-0 font-bold text-white/70">エヌオー</span>
<div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10">
<div
className={`h-full ${hud?.bossPresent? "bg-violet-500": "bg-white/25"}`}
style={{ width: `${hud?.bossPct?? 100}%`}}
/>
</div>
<span className="shrink-0 font-mono text-white/60">
{hud?.bossPresent? `${(hud?.bossPct?? 100).toFixed(1)}%`: "雑魚フェーズ"}
</span>
</div>
<div ref={arenaWrapRef} className="relative mx-auto aspect-square w-full max-w-[min(100%,calc(100dvh-340px))]">
<canvas
ref={canvasRef}
aria-label="アリーナ（クリック／タップで移動先を指定）"
className="block touch-none rounded-2xl"
onPointerDown={onCanvasPointer}
onPointerMove={(e) => {
if (e.buttons > 0) onCanvasPointer(e);
}}
/>
<Joystick joyRef={joyRef} />
{hud &&!hud.playing &&!hud.wipe &&!hud.cleared &&!hud.deadPaused && (
<button
type="button"
onClick={togglePlay}
aria-label="開始する"
className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-black/45 text-white"
>
<Play size={52} />
<span className="text-lg font-bold">タップして開始</span>
<span className="px-6 text-center text-sm text-white/75">
WASD／矢印キー移動、Shiftスプリント、Spaceジャンプ。ゲームパッドは左スティック移動、RBスプリント、Aジャンプです。スマホでも開けますがキーボード推奨です。
</span>
</button>
)}
{hud?.deadPaused && (
<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-2xl bg-black/60 px-6 text-center">
<Skull size={44} className="text-red-400" />
<p className="text-xl font-bold">戦闘不能</p>
<p className="text-sm text-white/75">{hud.log[hud.log.length - 1]?.text}</p>
<div className="flex flex-wrap justify-center gap-2">
<button type="button" onClick={revive} className="min-h-11 rounded-lg bg-teal-400 px-4 font-bold text-[#06251f]">
蘇生して続ける
</button>
<button
type="button"
onClick={() => startFrom(TIMELINE[currentTimelineIdx]?.time?? 0, true)}
className="min-h-11 rounded-lg border border-white/25 bg-white/10 px-4 font-bold"
>
このギミックから再開
</button>
</div>
</div>
)}
{hud?.wipe && (
<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-2xl bg-black/65 px-6 text-center">
<Skull size={44} className="text-red-400" />
<p className="text-xl font-bold">ワイプ</p>
<p className="text-sm text-white/80">{hud.wipe}</p>
<p className="font-mono text-sm text-white/60">
到達 {fmtTime(hud.time)} / 被弾 {hud.hits}回
</p>
<div className="flex flex-wrap justify-center gap-2">
<button
type="button"
onClick={() => startFrom(TIMELINE[currentTimelineIdx]?.time?? 0, true)}
className="min-h-11 rounded-lg bg-teal-400 px-4 font-bold text-[#06251f]"
>
このギミックから再開
</button>
<button type="button" onClick={() => startFrom(0, true)} className="min-h-11 rounded-lg border border-white/25 bg-white/10 px-4 font-bold">
同じパターンで最初から
</button>
<button type="button" onClick={() => startFrom(0, false)} className="min-h-11 rounded-lg border border-white/25 bg-white/10 px-4 font-bold">
新しいパターンで最初から
</button>
</div>
</div>
)}
{hud?.cleared && (
<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-2xl bg-black/55 px-6 text-center">
<Trophy size={48} className="text-yellow-300" />
<p className="text-2xl font-bold">クリア！</p>
<p className="font-mono text-sm text-white/75">
{fmtTime(hud.time)} / 被弾 {hud.hits}回
</p>
<div className="flex flex-wrap justify-center gap-2">
<button type="button" onClick={() => startFrom(0, false)} className="min-h-11 rounded-lg bg-teal-400 px-4 font-bold text-[#06251f]">
新しいパターンでもう一度
</button>
<button type="button" onClick={() => startFrom(0, true)} className="min-h-11 rounded-lg border border-white/25 bg-white/10 px-4 font-bold">
同じパターンでもう一度
</button>
</div>
</div>
)}
</div>
<div className="flex gap-1.5">
{abilityBtn("sprint", hud && hud.sprintLeft > 0? "スプリント中": "スプリント", <Footprints size={18} />, { keyHint: "Shift", padHint: "RB"})}
{abilityBtn("jump", "ジャンプ", <ArrowBigUp size={18} />, { keyHint: "Space", padHint: "A"})}
{abilityBtn("armul", role === "tank"? "堅実魔": "アムレン", <Shield size={18} />, { keyHint: "Q", padHint: "X"})}
{role === "tank"
? abilityBtn("interrupt", "沈黙", <VolumeX size={18} />, { keyHint: "E", padHint: "Y", highlight: hud?.interruptActive, unavailableReason: hud?.interruptActive ? undefined : "止める詠唱なし"})
: abilityBtn("esuna", "エスナ", <Sparkles size={18} />, {
keyHint: "E",
padHint: "Y",
disabled: role!== "healer",
highlight: hud?.esunaActive,
unavailableReason: role !== "healer" ? "ヒーラー専用" : hud?.esunaActive ? undefined : "消すデバフなし",
})}
{abilityBtn("attack", "攻撃", <Sword size={18} />, { keyHint: "F", padHint: "B"})}
</div>
</section>

<aside className="order-2 flex min-h-0 flex-col gap-3 lg:order-1">
<div className="rounded-xl border border-white/10 bg-[#141a2e] p-3">
<h2 className="mb-2 text-sm font-bold text-white/80">パーティ</h2>
<ul className="space-y-1.5">
{hud?.party.map((m) => (
<li key={m.pos} className="flex items-center gap-2 text-sm">
<span
className="w-9 shrink-0 rounded px-1 text-center font-mono text-xs font-bold text-white"
style={{ backgroundColor: roleColor(m.pos)}}
>
{m.pos}
</span>
<div className="h-3.5 flex-1 overflow-hidden rounded bg-white/10">
<div
className={`h-full transition-[width] duration-200 ${m.alive? "bg-emerald-400": "bg-zinc-600"}`}
style={{ width: `${m.hp}%`}}
/>
</div>
<span className="w-10 shrink-0 text-right font-mono text-xs text-white/65">
{m.alive? m.hp: "戦闘不能"}
</span>
{m.marker && (
<span className="shrink-0 rounded bg-red-500/85 px-1.5 py-0.5 text-[11px] font-bold text-white">
{m.marker}
</span>
)}
</li>
))}
</ul>
{hud && hud.party.some((m) => m.debuffs.length > 0) && (
<p className="mt-2 text-xs text-white/55">
{hud.party
.filter((m) => m.debuffs.length > 0)
.map((m) => `${m.pos}: ${[...new Set(m.debuffs)].join("・")}`)
.join(" / ")}
</p>
)}
</div>
<div className="flex min-h-0 flex-1 flex-col rounded-xl border border-white/10 bg-[#141a2e] p-3">
<h2 className="mb-2 text-sm font-bold text-white/80">被弾ログ</h2>
<div ref={logRef} className="max-h-56 flex-1 space-y-1 overflow-y-auto pr-1 lg:max-h-none">
{hud && [...hud.log].reverse().map((entry, i) => (
<p
key={hud.log.length - 1 - i}
className={`text-[13px] leading-snug ${
entry.kind === "hit"
? "text-red-300"
: entry.kind === "wipe"
? "font-bold text-red-400"
: entry.kind === "good"
? "text-teal-300"
: "text-white/60"
}`}
>
<span className="mr-1.5 font-mono text-[11px] text-white/40">{fmtTime(entry.time)}</span>
{entry.text}
</p>
))}
{(!hud || hud.log.length === 0) && <p className="text-sm text-white/45">まだ記録がありません。</p>}
</div>
</div>
</aside>

<aside className="order-3 flex min-h-0 flex-col gap-3">
<div className="rounded-xl border border-white/10 bg-[#141a2e] p-3">
<h2 className="mb-2 text-sm font-bold text-white/80">タイムライン（クリックでそのギミックから開始）</h2>
<div className="flex flex-wrap gap-1.5 pb-2">
{[
{ label: "前半開始", time: 0},
{ label: "雑魚開始", time: 152},
{ label: "後半開始", time: 265},
{ label: "追跡開始", time: 444},
].map((q) => (
<button
key={q.label}
type="button"
onClick={() => startFrom(q.time)}
className="min-h-9 rounded-lg border border-teal-400/40 bg-teal-400/10 px-2.5 text-sm font-semibold text-teal-200 hover:bg-teal-400/20"
>
{q.label}
</button>
))}
</div>
<ul className="max-h-72 space-y-0.5 overflow-y-auto pr-1 lg:max-h-[36dvh]">
{TIMELINE.map((entry, i) => (
<li key={`${entry.time}-${entry.name}`}>
<button
type="button"
onClick={() => startFrom(entry.time)}
aria-label={`${fmtTime(entry.time)} ${entry.name}から開始`}
className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm ${
i === currentTimelineIdx
? "bg-teal-400/25 font-bold text-teal-100"
: "text-white/75 hover:bg-white/10"
}`}
>
<span className="w-10 shrink-0 font-mono text-xs text-white/50">{fmtTime(entry.time)}</span>
<span className="flex-1">{entry.name}</span>
<span className="shrink-0 text-[11px] text-white/40">{entry.phase}</span>
</button>
</li>
))}
</ul>
</div>
<div className="rounded-xl border border-white/10 bg-[#141a2e] p-3">
<h2 className="mb-1 text-sm font-bold text-white/80">設定</h2>
{toggleRow("ダメージ判定", settings.damageOn, (v) => setSettings((s) => ({...s, damageOn: v})))}
{toggleRow("死亡時に自動一時停止", settings.autoPause, (v) => setSettings((s) => ({...s, autoPause: v})))}
{toggleRow("予兆表示（OFFは上級練習）", settings.showTelegraph, (v) => setSettings((s) => ({...s, showTelegraph: v})))}
{toggleRow("練習ガイド（説明＋立ち位置の輪）", settings.guideOn, (v) => setSettings((s) => ({...s, guideOn: v})))}
{toggleRow("ギミックの3秒前から開始", settings.leadIn, (v) => setSettings((s) => ({...s, leadIn: v})))}
{toggleRow("同じ乱数シードで繰り返す", settings.fixedSeed, (v) => setSettings((s) => ({...s, fixedSeed: v})))}
<div className="flex min-h-9 items-center justify-between gap-2 text-sm text-white/85">
<span>シード</span>
<span className="flex items-center gap-1.5">
<input
aria-label="シード値"
type="number"
value={currentSeed}
onChange={(e) => {
const v = Math.max(0, Math.min(999999999, Number(e.target.value) || 0));
setCurrentSeed(v);
setSettings((s) => ({...s, seed: v}));
}}
className="min-h-9 w-24 rounded-lg border border-white/15 bg-[#0b0e1a] px-2 font-mono text-white"
/>
<button
type="button"
aria-label="シードをランダムに変える"
onClick={() => {
const v = freshSeed();
setCurrentSeed(v);
setSettings((s) => ({...s, seed: v}));
newRun(startAt, v);
}}
className="flex min-h-9 items-center rounded-lg border border-white/15 bg-white/10 px-2 hover:bg-white/20"
>
<RefreshCw size={15} />
</button>
</span>
</div>
<label className="flex flex-col gap-1 py-1 text-sm text-white/85">
<span className="whitespace-nowrap">無の追跡の回り方</span>
<select
aria-label="無の追跡の回り方"
value={settings.chaseStyle}
onChange={(e) => {
const v = e.target.value as Settings["chaseStyle"];
setSettings((s) => ({...s, chaseStyle: v}));
settingsRef.current = {...settingsRef.current, chaseStyle: v};
newRun(startAt, currentSeed);
}}
className="min-h-9 w-full rounded-lg border border-white/15 bg-[#0b0e1a] px-2 text-white"
>
<option value="nukemaru">ぬけまる式（時計→反時計）</option>
<option value="rei">れい式（両方時計回り）</option>
</select>
</label>
{records && (
<div className="mt-2 border-t border-white/10 pt-2 text-sm text-white/70">
<p>
練習記録: 試行{records.attempts}回 / クリア{records.clears}回 / 最長到達{fmtTime(records.bestReachSec)} / 被弾合計{records.totalHits}回
</p>
<button
type="button"
onClick={resetRecords}
className="mt-1 min-h-9 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs text-white/60 hover:bg-white/10"
>
記録をリセット
</button>
</div>
)}
</div>
<div className="rounded-xl border border-white/10 bg-[#141a2e] p-3">
<button
type="button"
onClick={() => setShowAbout((v) =>!v)}
aria-expanded={showAbout}
className="flex min-h-9 w-full items-center gap-1.5 text-sm font-bold text-white/80"
>
<Info size={16} /> このシミュレーターについて
</button>
{showAbout && (
<div className="mt-2 space-y-2 text-[13px] leading-relaxed text-white/70">
<p>
FF14パッチ7.5極「極エヌオー討滅戦」のギミック位置取り練習用です。2D見下ろしで北が上、フィールドマーカーは床の円模様の少し外側に8方向（A=北、B=東、C=南、D=西、1=北東、2=南東、3=南西、4=北西）です。
</p>
<p>
操作: WASD／矢印キー移動、Shiftスプリント、Spaceジャンプ、Qアムレン／堅実魔、E沈黙／エスナ、F攻撃、P一時停止。クリック／タップで移動先指定にも対応しています。スマホでも開けますがキーボード推奨です。
</p>
<p>
タイムラインやフェーズ開始ボタンでギミックから始める時、設定「ギミックの3秒前から開始」がONなら詠唱開始の3秒前から、OFFなら詠唱開始ちょうどから始まります（既定はON）。「最初から」はどちらでも0:00からです。
</p>
<div>
<p className="mb-1 font-bold text-white/85">ゲームパッド（Xbox配列）</p>
<table className="w-full border-collapse text-left">
<tbody>
{[
["左スティック", "移動"],
["A", "ジャンプ"],
["B", "攻撃"],
["X", "アムレン／堅実魔"],
["Y", "沈黙（タンク）／エスナ（ヒーラー専用）※対象がある時だけ使えます"],
["RB", "スプリント"],
["スタート", "再生／一時停止"],
].map(([btn, action]) => (
<tr key={btn} className="border-t border-white/10">
<td className="py-1 pr-3 font-bold text-white/85">{btn}</td>
<td className="py-1">{action}</td>
</tr>
))}
</tbody>
</table>
</div>
<p>
実戦との違い（簡略化）: 詠唱時間・範囲の大きさ・ダメージ量・雑魚のHPは練習用に調整しています。ボットは原則ミスしません。ボスのHPは味方の火力を想定して減り、攻撃ボタンでボスを殴ると少し早くなります。約11分で時間切れになります。ジョブの回しや軽減・回復の再現はしていません。
</p>
<p>
参考にした攻略の前提:{" "}
<a href="https://game8.jp/ff14/782325" target="_blank" rel="noreferrer" className="text-teal-300 underline">
Game8「極エヌオー討滅戦の攻略・マクロ」（ぬけまる式）
</a>
{" / "}
<a href="https://www.youtube.com/watch?v=Ontm3Ky_vOg" target="_blank" rel="noreferrer" className="text-teal-300 underline">
家無しララ「世界一わかりやすい極エヌオー討滅戦攻略解説」
</a>
。処理法はこの前提に合わせています。パーティ募集のマクロが違う場合はそちらを優先してください。
</p>
</div>
)}
</div>
</aside>
</div>
</main>
</div>
);
}

function Joystick({ joyRef}: { joyRef: React.RefObject<{ x: number; y: number}>}) {
const baseRef = useRef<HTMLDivElement | null>(null);
const [knob, setKnob] = useState<{ x: number; y: number}>({ x: 0, y: 0});
const activeRef = useRef<number | null>(null);
const handle = (e: React.PointerEvent) => {
const base = baseRef.current;
if (!base) return;
const rect = base.getBoundingClientRect();
const dx = e.clientX - (rect.left + rect.width / 2);
const dy = e.clientY - (rect.top + rect.height / 2);
const max = rect.width / 2;
const mag = Math.hypot(dx, dy);
const k = mag > max? max / mag: 1;
const nx = (dx * k) / max;
const ny = (dy * k) / max;
joyRef.current = { x: nx, y: ny};
setKnob({ x: nx * 26, y: ny * 26});
};
const release = () => {
activeRef.current = null;
joyRef.current = { x: 0, y: 0};
setKnob({ x: 0, y: 0});
};
return (
<div
ref={baseRef}
aria-label="移動スティック"
className="absolute bottom-3 left-3 h-28 w-28 touch-none rounded-full border border-white/25 bg-black/30 lg:hidden"
onPointerDown={(e) => {
activeRef.current = e.pointerId;
(e.target as HTMLElement).setPointerCapture(e.pointerId);
handle(e);
}}
onPointerMove={(e) => {
if (activeRef.current === e.pointerId) handle(e);
}}
onPointerUp={release}
onPointerCancel={release}
>
<div
className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full bg-white/35"
style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`}}
/>
</div>
);
}

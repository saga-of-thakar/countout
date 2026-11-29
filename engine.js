// CountOut rep engine - pure logic, no DOM. Feed it pose landmarks + a timestamp.
// Landmarks: MediaPipe Pose 33-point layout, normalised x/y in [0,1], optional visibility.

export const IDX = { nose:0, lsh:11, rsh:12, lel:13, rel:14, lwr:15, rwr:16, lhip:23, rhip:24, lkn:25, rkn:26, lank:27, rank:28 };
const SIDE = {
  l: { sh:11, el:13, wr:15, hip:23, kn:25, ank:27 },
  r: { sh:12, el:14, wr:16, hip:24, kn:26, ank:28 },
};

export const EXERCISES = {
  squat: {
    name: "Squats", joint: "knee",
    up: 160, down: 100, shallow: 135,          // knee angle: top / good depth / counts as partial
    setup: "Face the camera or stand side-on, 2–3 m away, whole body in view.",
    readyText: "Stand tall",
    partial: { label: "Go deeper", tip: "Sit back until your hips drop to knee height – thighs parallel to the floor.", target: "below 100°" },
    faults: [
      { id: "chest", label: "Chest up", metric: "lean", bad: m => m.lean > 50, inLowerHalf: true,
        target: "under 50° lean", unit: "° lean",
        tip: "Keep your chest proud and your weight in your heels; brace your core before you go down." },
    ],
  },
  pushup: {
    name: "Push-ups", joint: "elbow",
    up: 150, down: 100, shallow: 125,          // depth-equivalent elbow angle
    setup: "Front or side view both work – keep your whole body in view, camera low if you can.",
    readyText: "Get into a high plank",
    partial: { label: "Lower your chest", tip: "Lower until your elbows reach 90° – chest a fist's height from the floor.", target: "below 100°" },
    faults: [
      { id: "sag", label: "Hips sagging", metric: "hipLine", bad: m => m.hipLine < 150 && m.hipBelow, target: "160°+ body line", unit: "° body line",
        tip: "Squeeze your glutes and brace your abs so shoulders, hips and ankles form one straight line." },
      { id: "pike", label: "Hips too high", metric: "hipLine", bad: m => m.hipLine < 150 && !m.hipBelow, target: "160°+ body line", unit: "° body line",
        tip: "Lower your hips until your body is a straight plank from head to heels." },
    ],
  },
};

const vis = p => (p && (p.visibility ?? 1)) || 0;
function ang(a, b, c, k) { // angle at b, x scaled by aspect k
  const ab = Math.atan2(a.y - b.y, (a.x - b.x) * k), cb = Math.atan2(c.y - b.y, (c.x - b.x) * k);
  let d = Math.abs((ab - cb) * 180 / Math.PI); return d > 180 ? 360 - d : d;
}

// Per-frame measurements.
// L = image landmarks (normalised 0..1, used for visibility + drawing).
// Wd = optional world landmarks (metres, 3D, hip-centred) – when present, angles are measured in 3D,
//      so the camera can be in front, to the side or anywhere between.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(a[0], a[1], a[2]) || 1e-9;
const ang3 = (a, b, c) => { const u = sub(a, b), v = sub(c, b); return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (len(u) * len(v))))) * 180 / Math.PI; };
export function measure(L, aspect = 4 / 3, Wd = null) {
  const k = aspect, P = i => L[i];
  const V = Wd ? (i => [Wd[i].x, Wd[i].y, Wd[i].z]) : (i => [L[i].x * k, L[i].y, 0]);
  const ok = ids => ids.every(i => vis(P(i)) >= 0.5);
  const sides = ["l", "r"].map(key => {
    const s = SIDE[key];
    const o = { key, s, score: vis(P(s.sh)) + vis(P(s.el)) + vis(P(s.hip)) + vis(P(s.kn)) + vis(P(s.ank)) };
    o.knee = ok([s.hip, s.kn, s.ank]) ? ang3(V(s.hip), V(s.kn), V(s.ank)) : null;
    o.elbow = ok([s.sh, s.el, s.wr]) ? ang3(V(s.sh), V(s.el), V(s.wr)) : null;
    if (ok([s.sh, s.hip, s.ank])) {
      const sh = V(s.sh), hip = V(s.hip), ank = V(s.ank);
      o.hipLine = ang3(sh, hip, ank);
      const d = sub(ank, sh), tt = dot(sub(hip, sh), d) / (dot(d, d) || 1e-9);
      o.hipBelow = hip[1] > sh[1] + tt * d[1];                       // y grows downward in both spaces
      o.tilt = Math.asin(Math.min(1, Math.abs(d[1]) / len(d))) * 180 / Math.PI;   // body vs horizontal
    }
    o.full = ok([s.sh, s.hip, s.kn, s.ank]);
    return o;
  });
  // use both sides when both are visible (front view), else the better side
  const both = Wd ? sides.filter(o => o.full) : [];   // averaging both sides only makes sense in 3D
  const best = sides[0].score >= sides[1].score ? sides[0] : sides[1];
  const avg = f => { const v = (both.length === 2 ? both : [best]).map(o => o[f]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const m = { side: best.key, s: best.s, view: both.length === 2 ? "both" : best.key, is3d: !!Wd };
  m.knee = avg("knee"); m.elbow = avg("elbow"); m.hipLine = avg("hipLine"); m.tilt = avg("tilt");
  const hb = (both.length === 2 ? both : [best]).map(o => o.hipBelow).filter(x => x != null);
  m.hipBelow = hb.length ? hb.filter(Boolean).length * 2 >= hb.length : null;
  m.kneeOk = m.knee != null; m.elbowOk = m.elbow != null; m.lineOk = m.hipLine != null;
  // torso lean from vertical, using shoulder/hip midpoints
  const mid = (a, b) => { const A = V(a), B = V(b); return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2]; };
  if (ok([11, 23]) || ok([12, 24])) {
    const sh = ok([11, 12]) ? mid(11, 12) : V(best.s.sh), hp = ok([23, 24]) ? mid(23, 24) : V(best.s.hip);
    const t = sub(sh, hp); m.lean = Math.acos(Math.max(-1, Math.min(1, -t[1] / len(t)))) * 180 / Math.PI;
  }
  const lsh = P(11), rsh = P(12), lhip = P(23), rhip = P(24);
  if (lsh && rsh && lhip && rhip) {
    const torso = Math.hypot(((lsh.x + rsh.x) - (lhip.x + rhip.x)) / 2 * k, ((lsh.y + rsh.y) - (lhip.y + rhip.y)) / 2) || 1;
    m.shoulderSpread = Math.abs(lsh.x - rsh.x) * k / torso;
  }
  m.fullBody = best.full || both.length > 0;
  // view-independent depth signals (image vertical): knee-y minus hip-y (squat), wrist-y minus shoulder-y (push-up)
  const vy = pairs => { const v = pairs.filter(([a, b]) => vis(P(a)) >= .5 && vis(P(b)) >= .5).map(([a, b]) => P(a).y - P(b).y); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  m.vsq = vy([[25, 23], [26, 24]]); m.vpu = vy([[15, 11], [16, 12]]);
  return m;
}

// Rep state machine.
export class RepEngine {
  constructor(exId, opts = {}) {
    this.ex = EXERCISES[exId]; this.exId = exId;
    this.aspect = opts.aspect || 4 / 3; this.debounceMs = opts.debounceMs ?? 200; this.tau = opts.tau ?? 50;
    this.on = opts.on || (() => {});
    this.reset();
  }
  reset() {
    Object.assign(this, { ref: null, sigS: null, hist: [], reps: 0, partials: 0, phase: "up", ema: null, lastT: null, min: 180, faultSince: {},
      repFaults: new Set(), events: [], repStart: null, bottomT: null, lastActivity: null, readySince: null, lastM: null });
  }
  // readiness for auto-start (position held)
  readyCheck(m) {
    if (this.exId === "squat") return m.fullBody && m.knee != null && m.knee > 145 && (m.is3d || (m.shoulderSpread ?? 0) < 0.6);
    return m.fullBody && m.elbow != null && m.elbow > 135 && m.tilt != null && m.tilt < 35;
  }
  // feed one frame; t = ms timestamp. Returns the measurements.
  step(L, t, Wd = null) {
    const m = measure(L, this.aspect, Wd); this.lastM = m;
    const sig = this.ex.joint === "knee" ? m.vsq : m.vpu;
    m.ready = this.readyCheck(m);
    if (sig == null || sig <= 0.005) { m.missing = true; return m; }
    const dt = this.lastT == null ? 33 : Math.max(1, t - this.lastT); this.lastT = t;
    // calibrate to the person's own top position: running max while at the top, slow decay (2%/s)
    if (this.ref == null) this.ref = sig;
    if (this.phase === "up") this.ref = Math.max(sig, this.ref * (1 - 0.02 * dt / 1000));
    // re-calibrate if a "rep" stays open while the body is still (e.g. you pressed Space at the Mac, then walked back):
    // a steady position held for 1.5 s mid-rep becomes the new top
    this.sigS = this.sigS == null ? sig : this.sigS + (1 - Math.exp(-dt / 200)) * (sig - this.sigS);   // smoothed for stillness
    this.hist = (this.hist || []).filter(h => t - h[0] < 1500); this.hist.push([t, this.sigS]);
    if (this.hist.length > 5 && t - this.hist[0][0] > 1200) {
      const vs = this.hist.map(h => h[1]), lo = Math.min(...vs), hi = Math.max(...vs), still = (hi - lo) / hi < 0.05;
      const nearTop = this.ema != null && this.ema > (this.ex.up + this.ex.down) / 2;
      if (still && this.phase === "up" && Math.abs(this.sigS / this.ref - 1) > 0.06) { this.ref = this.sigS; this.on("recalibrated", { t }); }
      else if (still && this.phase !== "up" && this.repStart != null && t - this.repStart > 4000 && nearTop) {
        this.ref = this.sigS; this.phase = "up"; this.min = 180; this.repStart = null; this.ema = null; this.repFaults = new Set(); this.faultSince = {};
        this.on("recalibrated", { t });
      }
    }
    const r = sig / this.ref;   // 1 = top; squat 0 = hips at knee height; push-up 0.5 ≈ elbows at 90°
    const raw = Math.max(30, Math.min(185, this.ex.joint === "knee" ? 90 + 90 * r : 90 + 180 * (r - 0.5)));
    m.depthRatio = r; m.jointAngle = this.ex.joint === "knee" ? m.knee : m.elbow;
    const a = 1 - Math.exp(-dt / this.tau);
    this.ema = this.ema == null ? raw : this.ema + a * (raw - this.ema);
    const E = this.ex, v = this.ema; m.angle = v;

    if (this.phase === "up" && v < E.up - 15) { this.phase = "down"; this.min = v; this.repStart = t; this.repFaults = new Set(); this.faultSince = {}; this.lastActivity = t; this.on("start", { t }); }
    if (this.phase !== "up") {
      if (v < this.min - 0.5) { this.min = v; this.bottomT = t; this.on("bottom", { t, angle: v, m, L, Wd }); }
      if (v < E.down && this.phase === "down") { this.phase = "bottom"; this.on("depth", { t }); }
      // form faults: only while a rep is in progress, time-debounced
      for (const f of E.faults) {
        const inZone = !f.inLowerHalf || v < (E.up + E.down) / 2;
        const val = m[f.metric];
        if (inZone && val != null && f.bad(m)) {
          this.faultSince[f.id] ??= t;
          if (t - this.faultSince[f.id] >= this.debounceMs && !this.repFaults.has(f.id)) {
            this.repFaults.add(f.id); this.on("fault", { t, fault: f, value: val, m, L, Wd, rep: this.reps + this.partials + 1 });
          }
        } else delete this.faultSince[f.id];
      }
      if (v > E.up) { // rep finished
        const bottom = Math.round(this.min), faults = [...this.repFaults];
        const tempo = { down: this.bottomT && this.repStart ? Math.round(this.bottomT - this.repStart) : null, up: this.bottomT ? Math.round(t - this.bottomT) : null };
        let ev = null;
        if (this.min <= E.down) { this.reps++; ev = { kind: "rep", n: this.reps, attempt: this.reps + this.partials, bottom, faults, tempo, t }; }
        else if (this.min <= E.shallow) { this.partials++; ev = { kind: "partial", attempt: this.reps + this.partials, bottom, faults, tempo, t }; }
        if (ev) { this.events.push(ev); this.on(ev.kind, ev); }
        this.phase = "up"; this.min = 180; this.repFaults = new Set(); this.faultSince = {}; this.lastActivity = t;
      }
    }
    m.phase = this.phase; return m;
  }
}

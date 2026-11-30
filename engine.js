// CountOut rep engine - pure logic, no DOM. Feed it pose landmarks + a timestamp.
// Landmarks: MediaPipe Pose 33-point layout, normalised x/y in [0,1], optional visibility.

export const IDX = { nose:0, lsh:11, rsh:12, lel:13, rel:14, lwr:15, rwr:16, lhip:23, rhip:24, lkn:25, rkn:26, lank:27, rank:28 };
const SIDE = {
  l: { sh:11, el:13, wr:15, hip:23, kn:25, ank:27 },
  r: { sh:12, el:14, wr:16, hip:24, kn:26, ank:28 },
};

export const EXERCISES = {
  squat: {
    name: "Squats", joint: "knee", inPosition: m => m.tilt == null || m.tilt > 50,   // upright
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
    name: "Push-ups", joint: "elbow", floor: true, inPosition: m => m.bodyTilt != null && m.bodyTilt < 45,   // body roughly horizontal
    up: 150, down: 100, shallow: 125,          // depth-equivalent elbow angle
    setup: "Front or side view both work – keep your whole body in view, camera low if you can.",
    readyText: "High plank, arms straight",
    partial: { label: "Lower your chest", tip: "Lower until your elbows reach 90° – chest a fist's height from the floor.", target: "below 100°" },
    faults: [
      { id: "sag", label: "Hips sagging", metric: "hipLine", bad: m => m.hipLine < 150 && m.hipBelow, target: "160°+ body line", unit: "° body line",
        tip: "Squeeze your glutes and brace your abs so shoulders, hips and ankles form one straight line." },
      { id: "pike", label: "Hips too high", metric: "hipLine", bad: m => m.hipLine < 150 && !m.hipBelow, target: "160°+ body line", unit: "° body line",
        tip: "Lower your hips until your body is a straight plank from head to heels." },
    ],
  },
  lunge: {
    name: "Lunges", joint: "knee", kind: "depth", signal: "lunge", inPosition: m => m.tilt == null || m.tilt > 50,
    up: 150, down: 100, shallow: 130,          // ≈ front-knee angle + 10
    setup: "Stand side-on to the camera, whole body in view, then step forward into each lunge.",
    readyText: "Stand tall",
    partial: { label: "Lower your back knee", tip: "Take a long step and lower until your back knee nearly touches the floor – both knees close to 90°.", target: "below 100°" },
    faults: [
      { id: "leanL", label: "Chest up", metric: "lean", bad: m => m.lean > 35, inLowerHalf: true, target: "under 35° lean", unit: "° lean",
        tip: "Keep your torso upright, stacked over your hips, as you lower." },
    ],
  },
  jumpingjack: {
    name: "Jumping jacks", kind: "cycle", beta: true, up: 160, down: 100, shallow: 175, arms: true, legs: true, openAt: -0.35, closeAt: -0.7,   // arm height in torso lengths (hanging ≈ -1)
    setup: "Face the camera, whole body in view, arms by your sides.",
    readyText: "Stand tall, arms down",
    partial: { label: "Hands up, feet wide", tip: "Reach your hands overhead and jump your feet wider than your shoulders on every rep.", target: "hands overhead + feet wide" },
    faults: [],
  },
  plank: {
    name: "Plank", kind: "hold", beta: true, floor: true,
    setup: "Side-on to the camera, laptop or phone low, whole body in view.",
    readyText: "Get into a plank",
    faults: [
      { id: "sag", label: "Hips sagging", metric: "hipLine", bad: m => m.hipLine < 155 && m.hipBelow, target: "160°+ body line", unit: "° body line",
        tip: "Squeeze your glutes and brace your abs so shoulders, hips and ankles form one straight line." },
      { id: "pike", label: "Hips too high", metric: "hipLine", bad: m => m.hipLine < 155 && !m.hipBelow, target: "160°+ body line", unit: "° body line",
        tip: "Lower your hips until your body is a straight line from head to heels." },
    ],
  },
  handraise: {   // onboarding demo – upper body only, never saved
    name: "Hand raises", kind: "cycle", up: 160, down: 100, shallow: 175, arms: true, legs: false, demo: true, openAt: 0.15, closeAt: -0.2, countAt: 0.35, rearmAt: 0.1,
    setup: "", readyText: "", partial: { label: "", tip: "", target: "" }, faults: [],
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
  const inF = p => !!p && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99;   // inside the frame, not extrapolated
  // per-joint confidence: real, visible knees score ≥ 0.89 on every good recording; legs hidden behind furniture ~0.4
  const TH = Wd ? { 25: 0.7, 26: 0.7, 27: 0.3, 28: 0.3 }    // MediaPipe; ankles near the frame edge are naturally lower-confidence
               : { 0: 0.3, 11: 0.3, 12: 0.3, 13: 0.3, 14: 0.3, 15: 0.3, 16: 0.3, 23: 0.3, 24: 0.3, 25: 0.35, 26: 0.35, 27: 0.2, 28: 0.2 };   // MoveNet scores run lower
  const okv = (i, th) => vis(P(i)) >= (th ?? TH[i] ?? 0.5) && inF(P(i));
  const ok = ids => ids.every(i => okv(i));
  const sides = ["l", "r"].map(key => {
    const s = SIDE[key];
    const o = { key, s, score: vis(P(s.sh)) + vis(P(s.el)) + vis(P(s.hip)) + vis(P(s.kn)) + vis(P(s.ank)) };
    o.knee = ok([s.hip, s.kn]) && okv(s.ank) ? ang3(V(s.hip), V(s.kn), V(s.ank)) : null;   // ankles are often near the frame edge
    o.elbow = ok([s.sh, s.el, s.wr]) ? ang3(V(s.sh), V(s.el), V(s.wr)) : null;
    if (ok([s.sh, s.hip, s.ank])) {
      const sh = V(s.sh), hip = V(s.hip), ank = V(s.ank);
      o.hipLine = ang3(sh, hip, ank);
      const d = sub(ank, sh), tt = dot(sub(hip, sh), d) / (dot(d, d) || 1e-9);
      o.hipBelow = hip[1] > sh[1] + tt * d[1];                       // y grows downward in both spaces
      o.tilt = Math.asin(Math.min(1, Math.abs(d[1]) / len(d))) * 180 / Math.PI;   // body vs horizontal
    }
    o.full = ok([s.sh, s.hip, s.kn]) && okv(s.ank);
    return o;
  });
  // use both sides when both are visible (front view), else the better side
  const both = Wd ? sides.filter(o => o.knee != null || o.full) : [];   // averaging both sides only makes sense in 3D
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
  // framing: which body parts are clearly inside the frame
  const part = (ids, th = 0.5) => ids.some(i => okv(i, th));
  const parts = { head: part([0]), shoulders: part([11, 12]), hips: part([23, 24]), knees: part([25, 26]), feet: part([27, 28]) };
  m.cut = Object.keys(parts).filter(p => !parts[p]);
  m.fullBody = parts.shoulders && parts.hips && parts.knees && parts.feet;
  // view-independent depth signals (image vertical): knee-y minus hip-y (squat), wrist-y minus shoulder-y (push-up)
  const vy = pairs => { const v = pairs.filter(([a, b]) => okv(a) && okv(b)).map(([a, b]) => P(a).y - P(b).y); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  m.vsq = vy([[25, 23], [26, 24]]); m.vpu = vy([[15, 11], [16, 12]]);
  // lunges: hip height above the lower ankle; 3D: the more-bent knee
  const ankY = [27, 28].filter(i => okv(i)).map(i => P(i).y), hipY = [23, 24].filter(i => okv(i)).map(i => P(i).y);
  m.lungeV = ankY.length && hipY.length ? Math.max(...ankY) - hipY.reduce((a, b) => a + b, 0) / hipY.length : null;
  const ks = sides.map(o => o.knee).filter(x => x != null); m.kneeMin = ks.length ? Math.min(...ks) : null;
  // arms: how far the wrists are above the shoulders, in torso lengths (works seated – hips optional)
  const shOk = [11, 12].filter(i => okv(i)), hpOk = [23, 24].filter(i => okv(i));
  let torso = null;
  if (shOk.length && hpOk.length) torso = Math.abs(shOk.reduce((a, i) => a + P(i).y, 0) / shOk.length - hpOk.reduce((a, i) => a + P(i).y, 0) / hpOk.length);
  if ((!torso || torso < 0.05) && okv(11) && okv(12)) torso = Math.abs(P(11).x - P(12).x) * k * 1.4;
  const arm = (s, w) => okv(s) && okv(w, 0.4) && torso ? (P(s).y - P(w).y) / torso : null;
  const au = [arm(11, 15), arm(12, 16)].filter(x => x != null);
  m.armUp = au.length ? Math.max(...au) : null; m.armUpBoth = au.length === 2 ? Math.min(...au) : null;
  // hand above the head (nose) – works close-up when shoulders are out of frame
  if (okv(0, 0.5)) { const face = okv(11) && okv(12) ? Math.abs(P(11).x - P(12).x) * k * 0.6 : 0.12;
    const hw = [15, 16].filter(i => okv(i, 0.3)).map(i => (P(0).y - P(i).y) / Math.max(face, 0.05));
    m.handOverHead = hw.length ? Math.max(...hw) : null; }
  // highest wrist in view (image y): tells whether a hand that then vanishes left through the top or the bottom
  const wr = [15, 16].filter(i => okv(i, 0.3)).map(i => P(i)).sort((a, b) => a.y - b.y);
  m.wristTopY = wr.length ? wr[0].y : null; m.wristTopX = wr.length ? wr[0].x : null;
  // plank: how far the shoulders sit above the lowest arm point (elbow or wrist), in torso lengths; ~0 when lying flat
  const shY = [11, 12].filter(i => okv(i)).map(i => P(i)), hpY = [23, 24].filter(i => okv(i)).map(i => P(i)), armY = [13, 14, 15, 16].filter(i => okv(i, 0.3)).map(i => P(i).y);
  if (shY.length && hpY.length && armY.length) { const c = a => ({ x: a.reduce((s, p) => s + p.x, 0) / a.length, y: a.reduce((s, p) => s + p.y, 0) / a.length }), S = c(shY), H = c(hpY);
    const tl = Math.hypot((S.x - H.x) * k, S.y - H.y); if (tl > 0.02) m.shoulderLift = (Math.max(...armY) - S.y) / tl; }
  // feet apart relative to hip width (front view)
  m.feetSpread = okv(23) && okv(24) && okv(27) && okv(28) && Math.abs(P(23).x - P(24).x) > 0.01 ? Math.abs(P(27).x - P(28).x) / Math.abs(P(23).x - P(24).x) : null;
  m.upperBody = (parts.shoulders || okv(0, 0.5)) && (okv(15, 0.3) || okv(16, 0.3));
  if (ok([11, 23]) || ok([12, 24])) {
    const sh = ok([11, 12]) ? mid(11, 12) : V(best.s.sh), hp = ok([23, 24]) ? mid(23, 24) : V(best.s.hip), d = sub(hp, sh);
    m.tiltSH = Math.asin(Math.min(1, Math.abs(d[1]) / len(d))) * 180 / Math.PI;   // torso vs horizontal
  }
  m.bodyTilt = m.tilt ?? m.tiltSH ?? null;
  m.floorBody = parts.shoulders && parts.hips && (okv(15, 0.3) || okv(16, 0.3));   // push-ups/plank: feet often hidden
  return m;
}

// Rep state machine.
export class RepEngine {
  constructor(exId, opts = {}) {
    this.ex = EXERCISES[exId]; this.exId = exId;
    this.aspect = opts.aspect || 4 / 3; this.debounceMs = opts.debounceMs ?? 200; this.tau = opts.tau ?? 50;
    this.form = opts.form ?? true;   // false = no form-fault checks (depth/partials still judged)
    this.on = opts.on || (() => {});
    this.reset();
  }
  reset() {
    Object.assign(this, { ref: null, sigS: null, hist: [], repFrames: 0, repMiss: 0, repMinKnee: 180, repKneeN: 0, reps: 0, partials: 0, phase: "up", ema: null, lastT: null, min: 180, faultSince: {},
      repFaults: new Set(), events: [], repStart: null, bottomT: null, lastActivity: null, readySince: null, lastM: null });
  }
  // readiness for auto-start (position held)
  readyCheck(m) {
    if (this.exId === "lunge") return m.fullBody && m.kneeMin != null && m.kneeMin > 135;
    if (this.exId === "squat") return m.fullBody && m.knee != null && m.knee > 140 && (m.is3d || (m.shoulderSpread ?? 0) < 0.6);
    return m.floorBody && (m.elbow == null || m.elbow > 130) && m.bodyTilt != null && m.bodyTilt < 40;
  }
  // feed one frame; t = ms timestamp. Returns the measurements.
  step(L, t, Wd = null) {
    const m = measure(L, this.aspect, Wd); this.lastM = m;
    const sig = this.ex.signal === "lunge" ? m.lungeV : this.ex.joint === "knee" ? m.vsq : m.vpu;
    m.ready = this.readyCheck(m);
    if (sig == null || (this.ref == null && sig <= 0.005)) { m.missing = true; if (this.phase !== "up") this.repMiss++; return m; }   // hips below knee height (sig <= 0) is a valid deep squat
    const dt = this.lastT == null ? 33 : Math.max(1, t - this.lastT); this.lastT = t;
    // calibrate to the person's own top position: running max while at the top, slow decay (2%/s)
    if (this.ref == null) this.ref = sig;
    if (this.phase === "up") this.ref = Math.max(sig, this.ref * (1 - 0.02 * dt / 1000));
    // re-calibrate if a "rep" stays open while the body is still (e.g. you pressed Space at the Mac, then walked back):
    // a steady position held for 1.5 s mid-rep becomes the new top
    this.sigS = this.sigS == null ? sig : this.sigS + (1 - Math.exp(-dt / 200)) * (sig - this.sigS);   // smoothed for stillness
    this.hist = (this.hist || []).filter(h => t - h[0] < 1500); this.hist.push([t, this.sigS]);
    if (this.hist.length > 5 && t - this.hist[0][0] > 1200) {
      const vs = this.hist.map(h => h[1]), lo = Math.min(...vs), hi = Math.max(...vs), still = (hi - lo) / hi < 0.05 && m.fullBody;
      const nearTop = this.ema != null && this.ema > (this.ex.up + this.ex.down) / 2;
      if (still && this.phase === "up" && Math.abs(this.sigS / this.ref - 1) > 0.06) { this.ref = this.sigS; this.on("recalibrated", { t }); }
      else if (still && this.phase !== "up" && this.repStart != null && t - this.repStart > 4000 && nearTop) {
        this.ref = this.sigS; this.phase = "up"; this.min = 180; this.repStart = null; this.ema = null; this.repFaults = new Set(); this.faultSince = {};
        this.on("recalibrated", { t });
      }
    }
    const r = sig / this.ref;   // 1 = top; squat 0 = hips at knee height; push-up 0.5 ≈ elbows at 90°
    let raw = Math.max(30, Math.min(185, this.ex.signal === "lunge" ? 90 + 90 * (r - 0.35) / 0.65 : this.ex.joint === "knee" ? 90 + 90 * r : 90 + 180 * (r - 0.5)));
    // lunges: the vertical measure drifts as you travel; with 3D, the more-bent knee is the clean signal (bottom ≈ 60–86° on real footage)
    if (this.ex.signal === "lunge" && m.is3d && m.kneeMin != null) raw = Math.max(30, m.kneeMin + 10);
    // squats seen from the front with the camera above hip height make the hips look higher than they are;
    // the 3D knee angle is reliable at the bottom (parallel ≈ 57–70° on real footage), so take whichever shows more depth
    if (this.exId === "squat" && m.is3d && m.knee != null) raw = Math.min(raw, Math.max(30, m.knee + 25));
    m.depthRatio = r; m.jointAngle = this.ex.joint === "knee" ? m.knee : m.elbow;
    const a = 1 - Math.exp(-dt / this.tau);
    this.ema = this.ema == null ? raw : this.ema + a * (raw - this.ema);
    const E = this.ex, v = this.ema; m.angle = v;

    m.inPosition = E.inPosition ? E.inPosition(m) : true;
    const coreOk = (E.joint === "knee" ? ["hips", "knees"] : ["shoulders", "hips"]).every(p => !m.cut.includes(p));
    if (this.phase === "up" && v < E.up - 15 && m.inPosition && coreOk) { this.phase = "down"; this.min = v; this.repStart = t; this.repFaults = new Set(); this.faultSince = {}; this.lastActivity = t;
      this.repFrames = 0; this.repMiss = 0; this.repMinKnee = 180; this.repKneeN = 0; this.on("start", { t }); }
    if (this.phase !== "up") {
      const core = this.ex.joint === "knee" ? ["hips", "knees"] : ["shoulders", "hips"];
      this.repFrames++; if (core.some(p => m.cut.includes(p))) this.repMiss++;
      const kk = this.exId === "lunge" ? m.kneeMin : m.knee;
      if (m.is3d && kk != null) { this.repMinKnee = Math.min(this.repMinKnee, kk); this.repKneeN++; }
      if (v < this.min - 0.5) { this.min = v; this.bottomT = t; this.on("bottom", { t, angle: v, m, L, Wd }); }
      if (v < E.down && this.phase === "down") { this.phase = "bottom"; this.on("depth", { t }); }
      // form faults: only while a rep is in progress, time-debounced
      for (const f of (this.form ? E.faults : [])) {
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
        // sanity checks: body out of view for much of the rep, implausibly long, or (squat) the knee never really bent
        const total = this.repFrames + this.repMiss, missFrac = total ? this.repMiss / total : 1, dur = t - (this.repStart ?? t);
        const why = missFrac > 0.3 ? "body out of view" : dur > 8000 ? "too slow to be one rep" : (this.ex.joint === "knee" && this.repKneeN >= 3 && this.repMinKnee > 140) ? "knees never bent" : null;   // only when there were real 3D knee readings
        // squats: when 3D knee data exists, a rep only counts as good if the knee really bent (≤ 90°)
        const knee3dSays = this.exId === "squat" && this.repKneeN >= 3 ? this.repMinKnee : null;
        const goodDepth = this.min <= E.down && (knee3dSays == null || knee3dSays <= 90);
        if (why) { if (this.min <= E.shallow) this.on("discarded", { t, why, bottom }); }   // ignore stray movements silently
        else if (goodDepth) { this.reps++; ev = { kind: "rep", n: this.reps, attempt: this.reps + this.partials, bottom, faults, tempo, t }; }
        else if (this.min <= E.shallow || (this.min <= E.down && knee3dSays != null)) { this.partials++; ev = { kind: "partial", attempt: this.reps + this.partials, bottom, faults, tempo, t }; }
        if (ev) { this.events.push(ev); this.on(ev.kind, ev); }
        this.phase = "up"; this.min = 180; this.repFaults = new Set(); this.faultSince = {}; this.lastActivity = t;
      }
    }
    m.phase = this.phase; return m;
  }
}

// Cycle engine: open/close movements (jumping jacks; the hand-raise demo). One rep = closed → open → closed.
export class CycleEngine {
  constructor(exId, opts = {}) { this.ex = EXERCISES[exId]; this.exId = exId; this.aspect = opts.aspect || 4 / 3; this.on = opts.on || (() => {}); this.reset(); }
  reset() { Object.assign(this, { reps: 0, partials: 0, events: [], phase: "up", lastT: null, ema: null, lastActivity: null, lastM: null, faultSince: {}, maxA: -9, maxL: 0, openT: null, miss: 0, frames: 0 }); }
  readyCheck(m) {
    if (!this.ex.legs) return !!m.upperBody;
    return m.fullBody && m.armUp != null && m.armUp < this.ex.closeAt && (m.feetSpread ?? 9) < 1.4;
  }
  // openness 0..1+ → depth-style angle so the UI meter and depth % work unchanged (100 % = fully open)
  step(L, t, Wd = null) {
    const m = measure(L, this.aspect, Wd); this.lastM = m; m.ready = this.readyCheck(m);
    if (this.ex.demo) return this.stepDemo(m, t);
    const E = this.ex, headOrShoulders = m.cut && (!m.cut.includes("shoulders") || !m.cut.includes("head"));
    // demo (arms only): a hand that leaves the frame while head/shoulders are visible counts as "hand down"
    const handGone = !E.legs && m.armUp == null && m.handOverHead == null && headOrShoulders;
    const topOut = E.legs && m.armUp == null && m.fullBody && this.jWristY != null && this.jWristY < 0.3;   // both hands went out of the top: open
    if (m.wristTopY != null) this.jWristY = m.wristTopY;
    const need = E.legs ? m.fullBody : (m.upperBody || handGone);
    if (((m.armUp == null && m.handOverHead == null) && !handGone && !topOut) || !need) { m.missing = true; if (this.phase !== "up") this.miss++; return m; }
    const dt = this.lastT == null ? 33 : Math.max(1, t - this.lastT); this.lastT = t;
    const a = 1 - Math.exp(-dt / 60), legs = m.feetSpread ?? 1;
    let arms = topOut ? 0.6 : E.legs ? (m.armUpBoth ?? m.armUp) : (handGone ? -1 : m.armUp);
    if (!E.legs && m.handOverHead != null) arms = Math.max(arms ?? -1, m.handOverHead > 0.5 ? 0.5 : m.handOverHead < -1.5 ? -0.5 : (arms ?? -0.5));
    this.ema = this.ema == null ? arms : this.ema + a * (arms - this.ema);
    const armsOpen = Math.max(0, Math.min(1.2, (this.ema - E.closeAt) / (0.5 - E.closeAt))), legsOpen = Math.max(0, Math.min(1.2, (legs - 1) / 0.8));
    const open = E.legs ? Math.min(armsOpen, legsOpen) : armsOpen;
    m.angle = 180 - 90 * Math.min(1.1, open); m.phase = this.phase;
    if (this.phase === "up" && (this.ema > E.openAt || (E.legs && legs > 1.7))) {
      this.phase = "down"; this.openT = t; this.maxA = this.ema; this.maxL = legs; this.miss = 0; this.frames = 0; this.lastActivity = t; this.on("start", { t });
    }
    if (this.phase !== "up") {
      this.frames++; this.maxA = Math.max(this.maxA, this.ema); this.maxL = Math.max(this.maxL, legs);
      if (this.phase === "down" && this.ema > 0.45 && (!E.legs || legs > 1.6)) { this.phase = "bottom"; this.on("depth", { t }); this.on("bottom", { t, angle: m.angle, m, L, Wd }); }
      const closed = this.ema < E.closeAt && (!E.legs || legs < 1.35);
      if (closed) {
        const armsOk = this.maxA > 0.45, legsOk = !E.legs || this.maxL > 1.6, dur = t - this.openT;
        const q = Math.min(1.1, Math.min((this.maxA - E.closeAt) / (0.5 - E.closeAt), E.legs ? (this.maxL - 1) / 0.8 : 9)), bottom = Math.round(180 - 90 * Math.max(0, q));
        let ev = null;
        if (this.miss > this.frames * 0.3 || dur > 6000) this.on("discarded", { t, why: this.miss > this.frames * 0.3 ? "body out of view" : "too slow to be one rep", bottom });
        else if (armsOk && legsOk) { this.reps++; ev = { kind: "rep", n: this.reps, attempt: this.reps + this.partials, bottom, faults: [], tempo: { down: null, up: dur }, t }; }
        else { this.partials++; ev = { kind: "partial", attempt: this.reps + this.partials, bottom, faults: [], tempo: { down: null, up: dur }, t, missing: armsOk ? "feet" : "arms" }; }
        if (ev) { this.events.push(ev); this.on(ev.kind, ev); }
        this.phase = "up"; this.lastActivity = t;
      }
    }
    return m;
  }
  // Hand-raise warm-up: a raise counts the moment the hand goes up (instant feedback), then any clear lowering re-arms it.
  // No time limit. A hand that leaves through the top edge is still up; one that leaves through the bottom is down.
  stepDemo(m, t) {
    const E = this.ex, seen = m.armUp != null || m.handOverHead != null;
    const headOrShoulders = m.cut && (!m.cut.includes("shoulders") || !m.cut.includes("head"));
    let arms;
    if (seen && m.upperBody) {
      arms = m.armUp;
      if (m.handOverHead != null) arms = Math.max(arms ?? -1, m.handOverHead > 0.5 ? 0.5 : m.handOverHead < -1.5 ? -0.5 : (arms ?? -0.5));
      arms ??= -0.5; this.lostAt = null;
      if (m.wristTopY != null) { this.lastWristY = m.wristTopY; this.lastWristX = m.wristTopX; }
    } else if (headOrShoulders) {
      // only an exit through the top edge means "still up", and only for 2 s; a side or bottom exit means down
      const y = this.lastWristY, x = this.lastWristX ?? 0.5; this.lostAt ??= t;
      const topExit = y != null && y < 0.3 && x > 0.06 && x < 0.94 && t - this.lostAt < 2000;
      arms = topExit ? Math.max(this.ema ?? 0.5, 0.5) : y != null && y <= 0.6 && t - this.lostAt < 2000 ? (this.ema ?? -1) : -1;
    } else { m.missing = true; m.phase = this.phase; return m; }
    const dt = this.lastT == null ? 33 : Math.max(1, t - this.lastT); this.lastT = t;
    this.ema = this.ema == null ? arms : this.ema + (1 - Math.exp(-dt / 60)) * (arms - this.ema);
    m.angle = 180 - 90 * Math.min(1.1, Math.max(0, Math.min(1.2, (this.ema - E.closeAt) / (0.5 - E.closeAt))));
    if (this.phase === "up" && this.ema > E.countAt) {
      this.reps++; this.phase = "down"; this.lastActivity = t;
      const ev = { kind: "rep", n: this.reps, attempt: this.reps, bottom: Math.round(m.angle), faults: [], tempo: { down: null, up: null }, t };
      this.events.push(ev); this.on("start", { t }); this.on("rep", ev);
    } else if (this.phase === "down" && this.ema < E.rearmAt) this.phase = "up";
    m.phase = this.phase; return m;
  }
}

// Hold engine: plank. Counts seconds held in position, and seconds held with good form.
export class HoldEngine {
  constructor(exId, opts = {}) { this.ex = EXERCISES[exId]; this.exId = exId; this.aspect = opts.aspect || 4 / 3; this.on = opts.on || (() => {}); this.debounceMs = opts.debounceMs ?? 400; this.reset(); }
  reset() { Object.assign(this, { reps: 0, partials: 0, events: [], phase: "up", lastT: null, holdMs: 0, goodMs: 0, inPos: false, outSince: null, lastActivity: null, lastM: null, faultSince: {}, faultCount: {}, ema: null, ended: false }); }
  readyCheck(m) { return m.floorBody && m.bodyTilt != null && m.bodyTilt < 40 && (m.shoulderLift == null || m.shoulderLift > 0.25); }   // lying flat is not a plank
  step(L, t, Wd = null) {
    const m = measure(L, this.aspect, Wd); this.lastM = m; m.ready = this.readyCheck(m);
    const dt = this.lastT == null ? 0 : Math.min(500, Math.max(0, t - this.lastT)); this.lastT = t;
    const inPos = m.ready;
    if (inPos) {
      this.outSince = null; if (!this.inPos) { this.inPos = true; this.phase = "down"; this.on("start", { t }); }
      this.holdMs += dt; let bad = null;
      for (const f of this.ex.faults) {
        if (m[f.metric] != null && f.bad(m)) { this.faultSince[f.id] ??= t; if (t - this.faultSince[f.id] >= this.debounceMs) bad = f;
          if (t - this.faultSince[f.id] >= this.debounceMs && !this.faultCount[f.id + "@" + this.faultSince[f.id]]) {
            this.faultCount[f.id + "@" + this.faultSince[f.id]] = 1; this.on("fault", { t, fault: f, value: m[f.metric], m, L, Wd, rep: Math.floor(this.holdMs / 1000) }); } }
        else delete this.faultSince[f.id];
      }
      if (!bad) this.goodMs += dt;
      const s = Math.floor(this.goodMs / 1000); if (s > this.reps) { this.reps = s; this.lastActivity = t; this.on("tick", { t, s, held: Math.floor(this.holdMs / 1000) }); }
      m.angle = bad ? 125 : 95;   // meter: in the green while form is good
    } else {
      m.missing = !m.floorBody;
      if (this.inPos) { this.outSince ??= t; if (t - this.outSince > 2000 && !this.ended && this.holdMs > 3000) { this.ended = true; this.on("end", { t, holdMs: this.holdMs, goodMs: this.goodMs }); } }
    }
    m.phase = this.phase; return m;
  }
}

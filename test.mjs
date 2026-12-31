// Headless engine tests (no browser):  node test.mjs   or, on a Mac without node:  jsc -m test.mjs   (jsc = /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc)
import { RepEngine, CycleEngine, HoldEngine, EXERCISES } from "./engine.js";
const inNode = typeof process !== "undefined" && !!process.versions?.node;
const fs = inNode ? await import("node:fs") : null;
const load = p => JSON.parse(inNode ? fs.readFileSync(new URL(p, import.meta.url), "utf8") : readFile(p));
const out = inNode ? console.log : print;
const IDS = [11,12,13,14,15,16,23,24,25,26,27,28];
const toLW = f => { if (f.L) return [f.L, f.W || null, f.t];
  const L = Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:0})), W = f.length>37 ? Array.from({length:33},()=>({x:0,y:0,z:0})) : null;
  IDS.forEach((id,k)=>{ L[id]={x:f[1+k*3],y:f[2+k*3],z:0,visibility:f[3+k*3]}; if (W) W[id]={x:f[37+k*3],y:f[38+k*3],z:f[39+k*3]}; }); return [L, W, f[0]]; };
const make = (ex, opts) => { const k = EXERCISES[ex].kind; return k === "cycle" ? new CycleEngine(ex, opts) : k === "hold" ? new HoldEngine(ex, opts) : new RepEngine(ex, opts); };
let fails = 0;
for (const n of ["squat_side","squat_front","squat_angle45","pushup_side","pushup_front","pushup_angle45","squat_walkback","squat_idle",
                 "real/pushup_real_11544","real/squat_real_52106","real/squat_real_49038","real/lunge_real_52112",
                 "jumpingjack_front","handraise_seated","plank_side","pushup_after_standing","handraise_hand_offscreen","handraise_portrait","squat_portrait",
                 "handraise_laptop_chest","handraise_laptop_shoulder","handraise_laptop_hold","handraise_laptop_offtop","handraise_laptop_idle","handraise_laptop_sideexit","handraise_laptop_offtop_hold","plank_collapse","jumpingjack_handsout"]) {
  const d = load(`fixtures/${n}.json`), faults = {}; let ended = null;
  const E = make(d.exercise, { aspect: d.aspect, on: (k, x) => { if (k === "rep" || k === "partial") x.faults.forEach(f => faults[f] = (faults[f] || 0) + 1);
    if (k === "fault" && EXERCISES[d.exercise].kind === "hold") faults[x.fault.id] = (faults[x.fault.id] || 0) + 1; if (k === "end") ended = x; } });
  for (const f of d.frames) { const [L, W, t] = toLW(f); E.step(L, t, W); }
  const x = d.expect; let ok, got;
  if (EXERCISES[d.exercise].kind === "hold") { const s = Math.floor(E.goodMs / 1000); ok = s >= x.good_s_min && s <= x.good_s_max && Object.entries(x.faults).every(([k, v]) => (faults[k] || 0) === v);
    got = `${s}s good of ${Math.floor(E.holdMs / 1000)}s held ${JSON.stringify(faults)}${ended ? " (ended)" : ""}`; }
  else { ok = E.reps === x.reps && E.partials === x.partials && Object.entries(x.faults || {}).every(([k, v]) => (faults[k] || 0) === v);
    got = `${E.reps} good, ${E.partials} partial ${JSON.stringify(faults)}`; }
  if (!ok) fails++; out(`${ok ? "PASS" : "FAIL"}  ${n.padEnd(26)} ${got}  (expected ${JSON.stringify(x)})`);
}
out(fails ? `${fails} FAILED` : "all passed");
if (fails) { if (inNode) process.exitCode = 1; else throw new Error(`${fails} FAILED`); }

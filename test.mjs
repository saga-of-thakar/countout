// Headless engine tests (no browser):  jsc -m test.mjs   (jsc = /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc)
import { RepEngine } from "./engine.js";
const IDS = [11,12,13,14,15,16,23,24,25,26,27,28];
const toLW = f => { if (f.L) return [f.L, f.W || null, f.t];
  const L = Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:0})), W = f.length>37 ? Array.from({length:33},()=>({x:0,y:0,z:0})) : null;
  IDS.forEach((id,k)=>{ L[id]={x:f[1+k*3],y:f[2+k*3],z:0,visibility:f[3+k*3]}; if (W) W[id]={x:f[37+k*3],y:f[38+k*3],z:f[39+k*3]}; }); return [L, W, f[0]]; };
let fails = 0;
for (const n of ["squat_side","squat_front","squat_angle45","pushup_side","pushup_front","pushup_angle45","squat_walkback","real/pushup_real_11544","real/squat_real_52106","real/squat_real_49038"]) {
  const d = JSON.parse(readFile(`fixtures/${n}.json`)), E = new RepEngine(d.exercise, { aspect: d.aspect }), faults = {};
  E.on = (k, x) => { if (k === "rep" || k === "partial") x.faults.forEach(f => faults[f] = (faults[f] || 0) + 1); };
  for (const f of d.frames) { const [L, W, t] = toLW(f); E.step(L, t, W); }
  const x = d.expect, ok = E.reps === x.reps && E.partials === x.partials && Object.entries(x.faults || {}).every(([k, v]) => (faults[k] || 0) === v);
  if (!ok) fails++; print(`${ok ? "PASS" : "FAIL"}  ${n.padEnd(24)} ${E.reps} good, ${E.partials} partial ${JSON.stringify(faults)}  (expected ${x.reps}/${x.partials} ${JSON.stringify(x.faults || {})})`);
}
print(fails ? `${fails} FAILED` : "all passed");

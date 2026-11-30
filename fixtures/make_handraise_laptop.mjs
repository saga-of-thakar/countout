// Hand-raise warm-up, seated close to a laptop camera (head and shoulders in view, hips below the frame).
// Covers the ways a first-time user really raises a hand. Run: node fixtures/make_handraise_laptop.mjs
import { writeFileSync } from "node:fs";
const r4 = x => +x.toFixed(4);
function pose(wy, wvis = 0.95, wx = .68) {
  const L = Array.from({ length: 33 }, () => ({ x: .5, y: 1.3, z: 0, visibility: 0.1 }));
  L[0] = { x: .5, y: .45, z: 0, visibility: .99 };
  L[11] = { x: .65, y: .75, z: 0, visibility: .99 }; L[12] = { x: .35, y: .75, z: 0, visibility: .99 };
  L[13] = { x: .7, y: r4(Math.min(wy + .2, 1.2)), z: 0, visibility: .9 }; L[14] = { x: .3, y: 1.1, z: 0, visibility: .3 };
  L[15] = { x: r4(wx), y: r4(wy), z: 0, visibility: wvis }; L[16] = { x: .32, y: 1.15, z: 0, visibility: .2 };
  return L;
}
function frames(path, fps = 15) { const out = []; let t = 0; const dt = 1000 / fps;
  for (const [dur, a, b, xa = .68, xb = xa] of path) for (let s = 0; s < dur; s += dt) { const f = s / dur; out.push({ t: Math.round(t), L: pose(a + (b - a) * f, .95, xa + (xb - xa) * f) }); t += dt; }
  return out; }
const raise = (up, down, hold = 600) => [[400, down, up], [hold, up, up], [400, up, down], [600, down, down]];
const sets = {
  handraise_laptop_chest:   { path: [[500, .85, .85], ...raise(.15, .85), ...raise(.15, .85), ...raise(.15, .85)], reps: 3 },   // hand rests at chest height, in view
  handraise_laptop_shoulder:{ path: [[500, .72, .72], ...raise(.15, .72), ...raise(.15, .72)], reps: 2 },                    // lowered only to the shoulder line
  handraise_laptop_hold:    { path: [[500, 1.15, 1.15], ...raise(.15, 1.15, 8000)], reps: 1 },                               // held up 8 s, waiting
  handraise_laptop_offtop:  { path: [[500, 1.15, 1.15], ...raise(-.08, 1.15), ...raise(-.08, 1.15), ...raise(-.08, 1.15)], reps: 3 }, // hand goes out of the top
  // hand goes up, leaves through the RIGHT side at head height, stays out 3 s, then comes back in from the side at head height:
  // the second raise must count (2), not stay stuck as "still up" (1)
  handraise_laptop_sideexit:{ path: [[500, 1.15, 1.15], [400, 1.15, .15], [500, .15, .15], [300, .15, .15, .68, 1.08], [3000, .15, .15, 1.08], [400, .15, .15, 1.08, .68], [600, .15, .15], [400, .15, 1.15], [600, 1.15, 1.15]], reps: 2 },
  // hand goes up out of the top, stays there 5 s, then comes down through the frame: one raise, counted once
  handraise_laptop_offtop_hold: { path: [[500, 1.15, 1.15], ...raise(-.08, 1.15, 5000)], reps: 1 },
  handraise_laptop_idle:    { path: [[6000, 1.15, 1.15], [6000, .85, .85]], reps: 0 },                                       // hands down: nothing counts
};
for (const [n, d] of Object.entries(sets))
  writeFileSync(new URL(`${n}.json`, import.meta.url), JSON.stringify({ exercise: "handraise", aspect: 4 / 3, frames: frames(d.path), expect: { reps: d.reps, partials: 0, faults: {} } }));

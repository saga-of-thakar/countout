// Regression fixtures from the 2026-11-30 audit, derived from existing fixtures. Run: node fixtures/make_audit_fixtures.mjs
import { readFileSync, writeFileSync } from "node:fs";
const rd = n => JSON.parse(readFileSync(new URL(`${n}.json`, import.meta.url))), wr = (n, d) => writeFileSync(new URL(`${n}.json`, import.meta.url), JSON.stringify(d));
const IDS = [11,12,13,14,15,16,23,24,25,26,27,28], ix = id => 1 + IDS.indexOf(id) * 3;   // image x,y,vis offsets in array frames
// 1. plank, then the person collapses flat onto the floor and stays in view for 6 s: good-form seconds must not grow
{ const d = rd("plank_side"), fr = d.frames, last = fr[fr.length - 1], floorY = Math.max(last[ix(27) + 1], last[ix(28) + 1]);
  const flat = last.slice(); for (const id of [11, 12, 13, 14, 15, 16, 23, 24]) flat[ix(id) + 1] = +(floorY - (id <= 12 ? 0.02 : 0.01)).toFixed(4);
  if (flat.length > 37) for (const id of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) flat[37 + IDS.indexOf(id) * 3 + 1] = 0.05;   // world y: everything on the floor
  const t0 = last[0]; for (let i = 1; i <= 180; i++) { const f = flat.slice(); f[0] = t0 + i * 33; fr.push(f); }
  wr("plank_collapse", { ...d, expect: d.expect }); }
// 2. jumping jacks framed tight: both wrists leave the top of the frame on every rep; must still count 4 good
{ const d = rd("jumpingjack_front");
  for (const f of d.frames) for (const id of [15, 16]) if (f[ix(id) + 1] < 0.12) { f[ix(id) + 1] = -0.03; }
  wr("jumpingjack_handsout", { ...d }); }

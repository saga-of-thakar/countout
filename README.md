<img src="logo.svg" width="72" alt="CountOut logo">

# CountOut

*every rep, graded.*

**A coach that grades every rep, in your browser.** Prop up your phone or point your laptop's camera at yourself and train. CountOut measures how deep every squat, push-up and lunge goes, says *go deeper* out loud when you cut one short, and gives you a photo of each rep to fix and your best rep to copy.

No app, no account, no subscription. **Your video never leaves your device** – pose tracking runs locally in the browser, and your history is stored only in that browser.

## What it does

- **Grades every rep** of **squats**, **push-ups** and **lunges**: a depth score for each rep, and for a short rep, how many points it missed by ("Rep 3 · 71% · 18 points short of 89%"), with its time down and up. **Jumping jacks** and a **plank timer** are in beta
- Counts out loud while you train, so you never look at the screen mid-set
- **Try it in 5 seconds:** every visit opens with a short journey you can skip: raise your hand three times and watch it count, then a 3-squat trial set that starts by itself once you step back into view
- Works with the camera **in front of you, to the side or anywhere in between** – on a laptop or a **phone** (front or back camera)
- **Checks your framing first** and tells you what's wrong ("step back – your feet are cut off") instead of counting garbage
- **You start it:** tap Start, get into position during a short countdown (5 s, or 8 s for floor exercises on a phone); the set finishes when you reach your target or stop moving
- Live depth meter and the cue *Go deeper*. Form tips (*Chest up*, *Hips sagging*) are in beta and off by default; turn them on in ⚙
- After each set: the grade of every rep, an annotated **photo of each rep to fix** with a tip, and your **best rep** to copy
- After two sets, your history names the one thing to **work on next**
- History of your sets, kept in this browser, with **Download my history**

## Privacy

Your camera video, photos and saved history **never leave your device**, and nothing is sent to the maker. No account, no tracking. When the page opens, the browser downloads the app (GitHub Pages) and the pose model and libraries (Google, jsDelivr); after that the tracking and grading run locally.

**One exception, the voice coach:** it uses your browser's voices. Online ones, for example the Google voices in Chrome, may send the spoken words ("three", "go deeper") to the voice provider. To avoid that, pick a voice built into your device, or turn the voice off, in ⚙.

History is stored only in that browser (IndexedDB): clearing site data or switching browser/device starts fresh, so download a copy if you want to keep it.

## Use it

Open **https://saga-of-thakar.github.io/countout/**, allow the camera, and get your whole body in the frame (2–3 m away; on a phone, prop it up in portrait).

On a laptop, **Space** starts / finishes a set.

**Camera stuck on a black screen?** Some phone browsers turn the camera on but don't start the picture; CountOut retries once and then asks you to tap the screen. If it still doesn't start, close other tabs using the camera and reload.

Run it yourself – any static web server works (the camera needs `https://` or `localhost`):

```sh
git clone https://github.com/saga-of-thakar/countout && cd countout
python3 -m http.server 8000      # then open http://localhost:8000
```

## How it works

In one line: **on-device computer vision finds your joints; simple, open rules count and check your reps.** No cloud, no chatbot.

- **Pose tracking:** [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (lite) on the GPU via WebGL, giving 2D image points and 3D world points. Without WebGL it falls back to [MoveNet](https://github.com/tensorflow/tfjs-models/tree/master/pose-detection) on WebAssembly (2D only, ~5–9 fps).
- **Framing gate:** a joint only counts when it is confidently detected *and* inside the frame (knee confidence ≥ 0.7 – legs hidden behind furniture score ~0.4). Reps where the hips/knees drop out of view for more than 30 % of the rep are discarded.
- **Squat depth:** the deeper of two measures – **vertical drop** (hips toward knee height, relative to your own standing position) and the **3D knee angle** (parallel ≈ 57–70° on real footage). The vertical measure alone under-reads squats filmed from the front with the camera above hip height (a laptop on a table); the 3D angle fixes that. A rep is only "good" if the 3D knee confirms a real bend (≤ 90°) whenever 3D is available.
- **Push-up depth:** vertical drop of the shoulders toward the hands, relative to your top position.
- **Depth %:** 100 % = hips at knee level (squat) or shoulders at half height (push-up). A good rep is 89 %+.
- Code: `engine.js` (pure rep logic, no DOM), `index.html` (coach), `report.html` (history), `store.js` (IndexedDB).
- `v18/` is an older build, kept on purpose. It was the last one seen working on the phone when a later build showed a black camera screen, so it was the baseline for finding that bug. `camtest.html` is the bare camera test from the same hunt. Compare `v18/index.html` with `index.html` to see how the camera start changed.

## Tests

The rep engine has no browser dependencies, so the tests replay recorded sets without a camera:

```sh
npm test                 # needs Node 22.7 or later, nothing to install
```

On a Mac without Node: `/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m test.mjs`

**Real clips against a hand count** (28 test sets in total, these four are real people):

| Clip | Hand count | CountOut |
|---|---|---|
| Push-ups | 7 | 7 (5 good, 2 short) |
| Squats, clip 1 | 3 | 3 |
| Squats, clip 2 | 3 | 3 |
| Walking lunges, from the side | 4 | 4 |

This is a small sample of 17 reps, and these clips were used while tuning the engine. It checks the count. The depth percentage has not been checked against an independent measurement.

`fixtures/` holds synthetic sets (squats, push-ups, jumping jacks, plank, hand raises) from a 3D skeleton viewed side-on, front-on and at 45° (`make_fixtures.py`) and pose recordings from real workout clips with hand-counted reps (`fixtures/real/`: push-ups, squats front and side, lunges). Recordings contain joint coordinates only, no video.

Replay a recording in the browser: `index.html?replay=fixtures/squat_front.json&skipsetup=1`.

## Limits

- One person in frame; keep the camera still; light the room.
- Form cues (*Chest up*, *Hips sagging / too high*) are **beta** – depth and rep counts are the tested part.
- Squat grading from a raised front camera is tested on full-depth reps; half squats from that angle are not yet validated.
- Jumping jacks and plank are **beta**: tested on synthetic movement only, not yet on real footage.
- Not medical advice. Stop if anything hurts.

## Licence

MIT – see `LICENSE`. Uses MediaPipe Tasks and TensorFlow.js (Apache 2.0), loaded from jsDelivr; models from Google.

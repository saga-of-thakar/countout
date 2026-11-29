# CountOut

**A workout coach that runs in your browser.** Point your laptop's webcam at yourself and CountOut counts your squats and push-ups out loud, tells you when to go deeper, and keeps a photo of every rep that needs fixing.

No app, no account, no subscription. **Your video never leaves your device** – pose tracking runs locally in the browser, and your history is stored only in that browser.

## What it does

- Counts **squats** and **push-ups** as you do them, out loud
- Works with the camera **in front of you, to the side or anywhere in between**
- **Hands-free**: starts when you get into position, finishes when you stop
- Live depth meter and cues: *Go deeper*, *Chest up*, *Hips sagging*
- After each set: reps, depth, form score, an annotated **photo of each mistake** with a tip, and your **best rep** to copy
- **Progress report** across sets, with export to a single file
- Runs on old hardware – built and tested on a 2015 MacBook Air

## Use it

Open **https://saga-of-thakar.github.io/countout/**, allow the camera, stand 2–3 m from your laptop with your whole body in view.

Keyboard: **Space** starts / finishes a set. Started at the laptop? Walk back and stand still for 2 seconds – it recalibrates to where you are.

Run it yourself – any static web server works (the camera needs `https://` or `localhost`):

```sh
git clone <this repo> && cd countout
python3 -m http.server 8000      # then open http://localhost:8000
```

## How it works

- **Pose tracking:** [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (lite model) on the GPU via WebGL. If the browser has no WebGL, it falls back to [MoveNet](https://github.com/tensorflow/tfjs-models/tree/master/pose-detection) on WebAssembly (CPU, ~5–9 fps).
- **Counting:** rep depth is measured as **vertical drop** – hips toward knee height for squats, shoulders toward hands for push-ups – relative to *your own* top position. That makes it independent of where the camera is. Joint angles measured in 3D were too compressed on real people to count reliably; they are still used for form cues.
- **Depth %:** 100 % = hips at knee level (squat) or shoulders at half height (push-up). A good rep is 89 %+.
- Code: `engine.js` (pure rep logic, no DOM), `index.html` (coach), `report.html` (history), `store.js` (IndexedDB).

## Tests

The rep engine has no browser dependencies. On macOS:

```sh
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m test.mjs
```

`fixtures/` holds synthetic sets from a 3D skeleton viewed side-on, front-on and at 45° (`make_fixtures.py`) and pose recordings from real workout clips with hand-counted reps (`fixtures/real/`). Recordings contain joint coordinates only, no video.

Replay a recording in the browser: `index.html?replay=fixtures/squat_front.json`.

## Limits

- One person in frame; keep the camera still.
- Form cues (*Chest up*, *Hips sagging / too high*) are **beta** – depth and rep counts are the tested part.
- Not medical advice. Stop if anything hurts.

## Licence

MIT – see `LICENSE`. Uses MediaPipe Tasks and TensorFlow.js (Apache 2.0), loaded from jsDelivr; models from Google.

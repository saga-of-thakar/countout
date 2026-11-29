"""Synthetic workout recordings from a 3D skeleton, viewed from any camera angle.
yaw 0 = side-on, 90 = facing the camera. Output: image landmarks (L) + world landmarks (W), MediaPipe layout."""
import json, math, random
K = 4/3; SCALE = 0.42   # metres -> normalised image height
def ease(a, b, u): return a + (b - a) * (1 - math.cos(math.pi * u)) / 2

def squat3d(theta, lean):
    """body frame: x forward, y down, z = body's left. Hip centre ends at origin."""
    J = {}
    for side, z in (("l", 0.11), ("r", -0.11)):
        ank = (0.0, 0.85); s = math.radians(min(32, (180 - theta) * 0.28))
        knee = (ank[0] + 0.42 * math.sin(s), ank[1] - 0.42 * math.cos(s))
        da = math.atan2(ank[1] - knee[1], ank[0] - knee[0]); dh = da + math.radians(theta)
        hip = (knee[0] + 0.43 * math.cos(dh), knee[1] + 0.43 * math.sin(dh))
        if hip[0] > knee[0]: dh = da - math.radians(theta); hip = (knee[0] + 0.43 * math.cos(dh), knee[1] + 0.43 * math.sin(dh))
        l = math.radians(lean); sh = (hip[0] + 0.50 * math.sin(l), hip[1] - 0.50 * math.cos(l))
        el = (sh[0] + 0.26, sh[1] + 0.06); wr = (el[0] + 0.25, el[1] - 0.02)
        zk = z * (1.25 if theta < 150 else 1.0)            # knees track slightly out at depth
        for name, p, zz in (("sh", sh, z * 1.6), ("el", el, z * 1.8), ("wr", wr, z * 1.6), ("hip", hip, z), ("kn", knee, zk), ("ank", ank, z), ("toe", (ank[0] + 0.18, ank[1] + 0.05), z)):
            J[side + name] = [p[0], p[1], zz]
    return J

def push3d(theta, sag):
    J = {}
    for side, z in (("l", 0.20), ("r", -0.20)):
        wr = (0.0, 0.0); el = (0.03, -0.27)                 # forearm ~vertical
        d = math.atan2(wr[1] - el[1], wr[0] - el[0]) + math.radians(theta)
        sh = (el[0] + 0.28 * math.cos(d), el[1] + 0.28 * math.sin(d))
        if sh[1] > el[1]: d = math.atan2(wr[1] - el[1], wr[0] - el[0]) - math.radians(theta); sh = (el[0] + 0.28 * math.cos(d), el[1] + 0.28 * math.sin(d))
        ank = (1.45, -0.05); mid = ((sh[0] + ank[0]) / 2, (sh[1] + ank[1]) / 2)
        hip = (mid[0], mid[1] + sag); knee = ((hip[0] + ank[0]) / 2, (hip[1] + ank[1]) / 2 + sag * .3)
        zz = {"sh": z, "el": z * 1.2, "wr": z, "hip": z * .5, "kn": z * .5, "ank": z * .4, "toe": z * .4}
        for name, p in (("sh", sh), ("el", el), ("wr", wr), ("hip", hip), ("kn", knee), ("ank", ank), ("toe", (ank[0] + .05, ank[1] + .08))):
            J[side + name] = [p[0], p[1], zz[name]]
    return J

IDX = {"lsh": 11, "rsh": 12, "lel": 13, "rel": 14, "lwr": 15, "rwr": 16, "lhip": 23, "rhip": 24, "lkn": 25, "rkn": 26, "lank": 27, "rank": 28, "ltoe": 31, "rtoe": 32}
def frame(J, yaw, center, rng):
    hc = [(J["lhip"][i] + J["rhip"][i]) / 2 for i in range(3)]
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    L = [{"x": .5, "y": .5, "z": 0, "visibility": 0.05} for _ in range(33)]
    W = [{"x": 0, "y": 0, "z": 0} for _ in range(33)]
    for k, i in IDX.items():
        x, y, z = (J[k][0] - hc[0], J[k][1] - hc[1], J[k][2] - hc[2])
        xr, zr = x * c + z * s, -x * s + z * c           # rotate about the vertical axis
        W[i] = {"x": round(xr + rng.gauss(0, .008), 4), "y": round(y + rng.gauss(0, .008), 4), "z": round(zr + rng.gauss(0, .025), 4)}
        L[i] = {"x": round(center[0] + (xr * SCALE) / K + rng.gauss(0, .0025), 4), "y": round(center[1] + y * SCALE + rng.gauss(0, .0025), 4), "z": 0, "visibility": 0.93}
    sh = L[11]; L[0] = {"x": sh["x"], "y": sh["y"] - .06, "z": 0, "visibility": .9}
    return L, W

def build(segments, posef, yaw, center, seed):
    rng = random.Random(seed); out, t = [], 0.0
    for dur, a0, a1, b0, b1 in segments:
        n = max(1, int(dur * 30))
        for k in range(n):
            u = k / n; L, W = frame(posef(ease(a0, a1, u), ease(b0, b1, u)), yaw, center, rng)
            out.append({"t": round(t * 1000), "L": L, "W": W}); t += 1 / 30
    return out

def rep(bottom, lean_bot):
    return [(1.0, 172, bottom, 8, lean_bot), (0.25, bottom, bottom, lean_bot, lean_bot), (1.0, bottom, 172, lean_bot, 8), (0.6, 172, 172, 8, 8)]
squat = [(5.0, 172, 172, 8, 8)] + rep(60, 35) + rep(62, 38) + rep(90, 25) + rep(58, 64) + rep(61, 36) + [(3, 172, 172, 8, 8)]
pr = lambda b, sag: [(0.9, 168, b, 0, sag), (0.2, b, b, sag, sag), (0.9, b, 168, sag, 0), (0.5, 168, 168, 0, 0)]
push = [(1.2, 168, 168, -0.30, -0.30), (1.0, 168, 168, -0.30, 0.0), (4.0, 168, 168, 0, 0)] + pr(80, 0) + pr(82, 0.22) + pr(103, 0) + pr(78, 0) + [(2.5, 168, 168, 0, 0)]
EXP_SQ = {"reps": 4, "partials": 1, "faults": {"chest": 1}}
EXP_PU = {"reps": 3, "partials": 1, "faults": {"sag": 1, "pike": 0}}
for name, yaw in (("side", 0), ("front", 90), ("angle45", 45)):
    json.dump({"exercise": "squat", "aspect": K, "view": name, "frames": build(squat, squat3d, yaw, (.5, .45), 1), "expect": EXP_SQ}, open(f"squat_{name}.json", "w"))
    json.dump({"exercise": "pushup", "aspect": K, "view": name, "frames": build(push, push3d, yaw, (.35 if yaw < 60 else .5, .7), 2), "expect": EXP_PU}, open(f"pushup_{name}.json", "w"))
print("ok")

# ---- jumping jacks, plank, hand-raise demo ----
def jack3d(arm, leg):
    """arm: 0 = arms down, 1 = hands overhead; leg: 0 = feet together, 1 = feet wide. Body frame faces +x."""
    J = {}
    for side, z in (("l", 1), ("r", -1)):
        hip = (0.0, 0.0, 0.11 * z); ank = (0.0, 0.85, (0.11 + 0.30 * leg) * z); knee = (0.0, 0.43, (0.11 + 0.15 * leg) * z)
        sh = (0.0, -0.50, 0.19 * z); ang = math.radians(10 + 165 * arm)          # shoulder abduction, 0 = down
        el = (0.0, sh[1] + 0.28 * math.cos(ang), sh[2] + 0.28 * math.sin(ang) * z); wr = (0.0, sh[1] + 0.55 * math.cos(ang), sh[2] + 0.55 * math.sin(ang) * z)
        for name, p in (("sh", sh), ("el", el), ("wr", wr), ("hip", hip), ("kn", knee), ("ank", ank), ("toe", (0.12, 0.88, ank[2]))):
            J[side + name] = list(p)
    return J
def frame_jack(J, rng, center=(.5, .48), seated=False):
    hc = [(J["lhip"][i] + J["rhip"][i]) / 2 for i in range(3)]
    L = [{"x": .5, "y": .5, "z": 0, "visibility": 0.05} for _ in range(33)]; W = [{"x": 0, "y": 0, "z": 0} for _ in range(33)]
    for k, i in IDX.items():
        x, y, z = (J[k][0] - hc[0], J[k][1] - hc[1], J[k][2] - hc[2])
        W[i] = {"x": round(-z + rng.gauss(0, .008), 4), "y": round(y + rng.gauss(0, .008), 4), "z": round(x + rng.gauss(0, .025), 4)}
        vis = 0.93
        if seated and i >= 23: vis = 0.1                       # hips/legs hidden behind the desk
        L[i] = {"x": round(center[0] + (-z * SCALE) / K + rng.gauss(0, .0025), 4), "y": round(center[1] + y * SCALE + rng.gauss(0, .0025), 4), "z": 0, "visibility": vis}
    L[0] = {"x": L[11]["x"] / 2 + L[12]["x"] / 2, "y": L[11]["y"] - .08, "z": 0, "visibility": .95}
    return L, W
def build_jack(segs, seed, seated=False, center=(.5, .48)):
    rng = random.Random(seed); out, t = [], 0.0
    for dur, a0, a1, l0, l1 in segs:
        n = max(1, int(dur * 30))
        for k in range(n):
            u = k / n; L, W = frame_jack(jack3d(ease(a0, a1, u), ease(l0, l1, u)), rng, center, seated)
            out.append({"t": round(t * 1000), "L": L, "W": W}); t += 1 / 30
    return out
jj = lambda a, l: [(0.35, 0, a, 0, l), (0.35, a, 0, l, 0), (0.15, 0, 0, 0, 0)]
jacks = [(3.0, 0, 0, 0, 0)] + jj(1, 1) + jj(1, 1) + jj(0.45, 0.1) + jj(1, 1) + jj(1, 1) + [(2.0, 0, 0, 0, 0)]
json.dump({"exercise": "jumpingjack", "aspect": K, "frames": build_jack(jacks, 11), "expect": {"reps": 4, "partials": 1, "faults": {}}}, open("jumpingjack_front.json", "w"))
hr = [(2.0, 0, 0, 0, 0)] + [(0.6, 0, 0.9, 0, 0), (0.6, 0.9, 0, 0, 0), (0.4, 0, 0, 0, 0)] * 3 + [(1.0, 0, 0, 0, 0)]
json.dump({"exercise": "handraise", "aspect": K, "frames": build_jack(hr, 12, seated=True, center=(.5, .62)), "expect": {"reps": 3, "partials": 0, "faults": {}}}, open("handraise_seated.json", "w"))
plank = [(4.0, 168, 168, 0, 0), (0.5, 168, 168, 0, 0.22), (3.0, 168, 168, 0.22, 0.22), (0.5, 168, 168, 0.22, 0), (4.0, 168, 168, 0, 0)]
json.dump({"exercise": "plank", "aspect": K, "frames": build(plank, push3d, 0, (.35, .7), 13), "expect": {"good_s_min": 8, "good_s_max": 10, "faults": {"sag": 1}}}, open("plank_side.json", "w"))

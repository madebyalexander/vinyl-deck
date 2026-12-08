# post.py — crop, split and encode the vinyl-deck layers rendered by render.py into WebP 1×/2× + manifest.json.
# blender -b --factory-startup -P post.py -- <rawdir> <outdir>
#   env: Q 82 / AQ 90 (WebP colour / alpha quality), QA / AQA (the same for the arm sprites), LABEL_K (label brightness hint), NAME
#   Every arm sprite render.py made is kept (its grid: yaw columns × tip heights, see render.py).
#   The render scale XS comes from meta.json (render.py XS): every artboard measure is scaled by it.
import os, sys, json, math, subprocess, tempfile
import bpy
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
RAW, OUT = map(os.path.abspath, argv[:2]); os.makedirs(os.path.join(OUT, 'arm'), exist_ok=True)
Q = int(os.environ.get('Q', '82')); AQ = int(os.environ.get('AQ', '90'))
M = json.load(open(os.path.join(RAW, 'meta.json'))); TMP = tempfile.mkdtemp()
XS = float(M.get('xs', 1)); AB = round(1080 * XS)          # meta is in 1080-artboard px; the renders are AB px
M['aff'] = [v * XS for v in M['aff']]; M['zmm'] = [v * XS for v in M['zmm']]; M['pivot'] = [v * XS for v in M['pivot']]; M['sc'] *= XS
def load(n):
    im = bpy.data.images.load(os.path.join(RAW, n + '.png')); w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1].copy()
def bbox(al, t=0.5 / 255):
    ys, xs = np.nonzero(al > t)
    return None if not len(xs) else (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
def crop(a, b): return a[b[1]:b[3], b[0]:b[2]]
def even(b, pad=2): return (((b[0] - pad) // 2) * 2, ((b[1] - pad) // 2) * 2, -((-(b[2] + pad)) // 2) * 2, -((-(b[3] + pad)) // 2) * 2)
def down2(a):
    h, w = a.shape[:2]; p = a.copy(); p[..., :3] *= p[..., 3:4]; s = p.reshape(h // 2, 2, w // 2, 2, 4).mean((1, 3))
    o = s.copy(); al = s[..., 3:4]; o[..., :3] = np.where(al > 1e-6, s[..., :3] / np.maximum(al, 1e-6), 0); return o
SIZES = {}
def enc(a, rel, q=Q, aq=AQ):
    for k, img in ((2, a), (1, down2(a))):
        h, w = img.shape[:2]; b = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
        pam = os.path.join(TMP, 'x.pam'); open(pam, 'wb').write(f'P7\nWIDTH {w}\nHEIGHT {h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n'.encode() + b.tobytes())
        fn = rel.replace('.webp', '@2x.webp') if k == 2 else rel
        subprocess.run(['cwebp', '-quiet', '-q', str(q), '-alpha_q', str(aq), '-m', '6', '-sharp_yuv', pam, '-o', os.path.join(OUT, fn)], check=True)
        SIZES[fn] = os.path.getsize(os.path.join(OUT, fn))

def boxsum(x, r):
    c = np.cumsum(np.cumsum(np.pad(x.astype(np.float64), ((r + 1, r), (r + 1, r))), 0), 1); k = 2 * r + 1
    return c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]
def keepmask(al):
    r1, r2 = round(8 * XS), round(3 * XS)
    core = boxsum(al > 12 / 255, r1) > 0.5; soft = boxsum(core, r2) / (2 * r2 + 1) ** 2
    return np.where(al < 3 / 255, 0, soft).astype(np.float32)
SR = int(os.environ.get('SR', str(round(2 * XS)))); SHC = 0.012
AQA = int(os.environ.get('AQA', str(AQ))); QA = int(os.environ.get('QA', str(Q)))
sprites = []
def armfile(s): return f"arm/{int(round(math.degrees(s['a']) * 100)):04d}-{int(round(s['z'] * 10)):03d}.webp"
for s in M['sprites']:
    a = load(f"arm-{s['i']:03d}"); a[..., 3] *= keepmask(a[..., 3])      # drop shadow-catcher speckles away from the arm and its shadow
    sm = (a[..., 3] < 0.8) & (a[..., :3].max(-1) < 0.05)                 # shadow pixels: flat black, smoothed alpha (compresses, looks the same)
    a[..., :3][sm] = SHC; a[..., 3] = np.where(sm, boxsum(a[..., 3], SR) / (2 * SR + 1) ** 2, a[..., 3])
    eb = even(bbox(a[..., 3]), 0); enc(crop(a, eb), armfile(s), QA, AQA); sprites.append((s, eb)); del a   # encode now: only the boxes stay in memory
deck = load('deck'); rec = load('record'); spn = load('spindle')
boxes = [bbox(deck[..., 3]), bbox(spn[..., 3])] + [eb for _, eb in sprites]
st = even((min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)))
X0, Y0 = st[0], st[1]; SW, SH = st[2] - st[0], st[3] - st[1]
def S1(x, y): return [round((x - X0) / 2, 3), round((y - Y0) / 2, 3)]

# ---- deck ----
enc(crop(deck, st), 'deck.webp')

# ---- record: ring profile of the iso record pass → top-down texture; the rest of that pass → static sheen (screen) ----
aff = M['aff']; A = np.array([[aff[0], aff[2]], [aff[1], aff[3]]]); Ai = np.linalg.inv(A); LR = M['labelR']
yy, xx = np.mgrid[0:AB, 0:AB].astype(np.float64)
dx, dy = xx + 0.5 - aff[4], yy + 0.5 - aff[5]
u = Ai[0, 0] * dx + Ai[0, 1] * dy; v = Ai[1, 0] * dx + Ai[1, 1] * dy; r = np.hypot(u, v)
NB = round(512 * XS); m = (rec[..., 3] > 0.995) & (r > LR + 0.006) & (r < 0.994)
ids = np.minimum((r[m] * NB).astype(int), NB - 1); cs = rec[..., :3][m]; o = np.argsort(ids, kind='stable'); ids, cs = ids[o], cs[o]
cuts = np.searchsorted(ids, np.arange(NB + 1)); bc, bv = [], []
for b in range(NB):
    if cuts[b + 1] - cuts[b] >= 6: bc.append((b + 0.5) / NB); bv.append(np.percentile(cs[cuts[b]:cuts[b + 1]], 20, axis=0))
bc = np.array(bc); bv = np.array(bv)
def prof(rr): return np.stack([np.interp(rr, bc, bv[:, c]) for c in range(3)], -1)
N = round(384 * XS); t = (np.arange(N) + 0.5) / N * 2 - 1; tu, tv = np.meshgrid(t, t); tr = np.hypot(tu, tv)
tex = np.zeros((N, N, 4)); tex[..., :3] = prof(np.clip(tr, LR, 1))
tex[..., 3] = np.clip((1 - tr) * N / 2 + 0.5, 0, 1) * np.clip((tr - LR) * N / 2 + 0.5, 0, 1)
enc(tex.astype(np.float32), 'record.webp', q=max(Q, 86))
Bw = prof(np.clip(r, LR, 1)); T = rec[..., :3]
sh = np.where((r > LR)[..., None], 1 - (1 - T) / np.maximum(1 - Bw, 1e-4), T); sh = np.clip(sh, 0, 1)
sheen = np.zeros_like(rec); sheen[..., :3] = sh; sheen[..., 3] = rec[..., 3]; sheen[rec[..., 3] <= 0] = 0
enc(crop(sheen, st).astype(np.float32), 'sheen.webp')

# ---- spindle (above the record, below the arm) ----
sb = even(bbox(spn[..., 3]), 0); sb = (sb[0], sb[1], sb[2], sb[3]); enc(crop(spn, sb), 'spindle.webp')

# ---- arm sprites ----
frames = []
for s, b in sprites:
    deg = round(math.degrees(s['a']), 2)
    frames.append(dict(angle=deg, lift=s['lift'], liftMm=s['liftMm'], file=armfile(s), x=S1(b[0], b[1])[0], y=S1(b[0], b[1])[1], w=(b[2] - b[0]) // 2, h=(b[3] - b[1]) // 2))
frames.sort(key=lambda f: (f['angle'], f['liftMm']))
LV = M['levels']
d = lambda x: round(math.degrees(x), 2)
man = {
    'name': os.environ.get('NAME', 'vinyl-deck graphite'), 'version': 1,
    'density': {'1x': '<file>', '2x': '<file without .webp>@2x.webp'},
    'stage': {'w': SW // 2, 'h': SH // 2},
    'order': ['deck', 'record', 'label', 'sheen', 'spindle', 'arm'],
    'deck': {'file': 'deck.webp', 'note': 'empty platter, no tonearm, no record; full stage; no page shadow (the Quiet frames dropped page shadows)'},
    'record': {'file': 'record.webp', 'size': N // 2, 'labelRadius': round(LR, 5), 'labelBrightness': float(os.environ.get('LABEL_K', '1')),
               'note': 'top-down disc, edge = unit circle of record space; label circle transparent (draw the cover under it, clipped to labelRadius); radially symmetric, so only the label shows the spin'},
    'platter': {'matrix': [round(aff[0] / 2, 5), round(aff[1] / 2, 5), round(aff[2] / 2, 5), round(aff[3] / 2, 5), *S1(aff[4], aff[5])],
                'recordZ': 1, 'zPerMm': [round(M['zmm'][0] / 2, 4), round(M['zmm'][1] / 2, 4)],
                'note': 'maps record space [-1,1]² (u right, v down, top-down view) to stage px. Element of s×s px, transform-origin 0 0: transform: matrix(M) rotate(θ) scale(2/s) translate(-s/2px,-s/2px). Positive θ = clockwise from above = playing direction. zPerMm: stage offset per mm of height (the record lands from 6 mm).'},
    'sheen': {'file': 'sheen.webp', 'blend': 'screen', 'note': 'full stage, static, over the record and the label; show only with the record'},
    'spindle': {'file': 'spindle.webp', 'x': S1(sb[0], sb[1])[0], 'y': S1(sb[0], sb[1])[1], 'w': (sb[2] - sb[0]) // 2, 'h': (sb[3] - sb[1]) // 2,
                'note': 'the spindle tip above the record and its label; above sheen, below the arm'},
    'arm': {'pivot': S1(*M['pivot']), 'angleUnit': 'deg', 'angleSense': 'clockwise from above; 0 = on its rest, grows toward the spindle',
            'lift': {'0': 'lowered: on the record (or on its rest at angle 0)', '1': 'lifted', 'liftMm': 'tip height above the record (mm): each yaw angle has a column of heights in 1 mm steps where the arm lifts or lowers (rest: cradle → hover 18 mm; lead-in: record → 18 mm; past it: record → pause 6 mm) and only the swing heights between the rest and the lead-in'},
            'levels': {'rest': LV['rest'], 'play': LV['play'], 'cue': LV['cue'], 'hover': LV['hover'], 'pause': LV['pause'], 'swing': LV['swing'],
                       'note': 'mm above the record: rest = on the cradle, play = on the record, cue = ready over the lead-in, hover = the lift on the hover swing, pause = the needle lifted in place, swing = the heights every column between the rest and the lead-in has'},
            'poses': {'rest': {'angle': 0, 'lift': 0, 'liftMm': LV['rest']}, 'ready': {'angle': d(M['best']), 'lift': 1, 'liftMm': LV['cue']}, 'playStart': {'angle': d(M['best']), 'lift': 0, 'liftMm': LV['play']},
                      'runout': {'angle': d(M['a_ro']), 'lift': 0, 'liftMm': LV['play']}},
            'note': 'sprites include the arm shadow (semi-transparent). Draw the two yaw columns either side of the angle and in each the two heights either side of the tip height, crossfaded bilinearly (plus-lighter); turn each by its residual yaw δ about the pivot as translate(pivot) · L·rotate(δ)·L⁻¹ · translate(-pivot), L = the 2×2 of platter.matrix (exact at pivot height).',
            'frames': frames},
    'render': {'blender': '5.3 Cycles Metal, AgX Punchy, transparent film', 'scene': 'round-4 deck (tools/assets/deck.py), camera, lights and materials of the baked Quiet frames',
               'artboardOrigin': [X0, Y0], 'artboardScale': 2, 'renderScale': XS, 'pxPerMetre2x': round(M['sc'], 4)},
}
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
tot = sum(SIZES.values()); arm1 = sum(v for k, v in SIZES.items() if k.startswith('arm') and '@2x' not in k); arm2 = sum(v for k, v in SIZES.items() if k.startswith('arm') and '@2x' in k)
print('SIZES', {k: round(v / 1024, 1) for k, v in SIZES.items() if not k.startswith('arm')}, 'arm 1x', round(arm1 / 1024, 1), 'arm 2x', round(arm2 / 1024, 1), 'frames', len(frames), 'TOTAL KB', round(tot / 1024, 1), 'stage', SW // 2, SH // 2, flush=True)

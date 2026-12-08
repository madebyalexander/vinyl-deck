# render.py — vinyl-deck «graphite» layers: the round-4 deck scene of the Quiet scene frames (same camera, lights, materials),
# rendered as separate layers with transparent film at the frames' scale (1080 artboard = the 2× asset scale).
# blender -b --factory-startup -P render.py -- <deck.py> <rawdir>
#   env: SCW 700 / MARG 110 (framing, as anim.py), SPP 256, STEP 1.5 (arm grid, degrees), ONLY=deck,record,spindle,arm,
#        XS 1 (render scale: 3 = the demo-only XL set, 3× the stage), RESUME 1 (skip arm sprites already rendered), ARMBOX x0,y0,x1,y1 (arm border, artboard px),
#        ZMAX 18 (hover lift, mm), ZPAUSE 6 (pause lift, mm), SWING 6,10,18 (tip heights the arm swings at, mm)
# Arm grid: columns of tip heights (mm above the record, 1 mm steps) per yaw angle: the rest column (cradle → 18 mm hover lift), the lead-in
# column (on the record → 18 mm: hover lower and the needle drop), the swing levels between them, and 0.2–6 mm (play → pause) past the lead-in.
# Writes <rawdir>/{deck,record,spindle}.png, arm-<i>.png and meta.json (projection, poses, sprite list). post.py crops and encodes.
import os, sys, json, math
argv = sys.argv[sys.argv.index('--') + 1:]
D, RAW = os.path.abspath(argv[0]), os.path.abspath(argv[1]); os.makedirs(RAW, exist_ok=True)
SCW = float(os.environ.get('SCW', '700')); MARG = float(os.environ.get('MARG', '110'))
XS = float(os.environ.get('XS', '1')); ZMAX = float(os.environ.get('ZMAX', '18')); ZPAUSE = float(os.environ.get('ZPAUSE', '6'))
SWING = [float(v) for v in os.environ.get('SWING', '6,10,18').split(',')]; ZPLAY = 0.2
STEP = float(os.environ.get('STEP', '1.5')); ONLY = set(os.environ.get('ONLY', 'deck,record,spindle,arm').split(','))
src = open(D).read()
def sub(a, b):
    global src
    assert src.count(a) == 1, a
    src = src.replace(a, b)
sub("sc = 600 / (mxx - mnx); M = 104", "sc = SCW / (mxx - mnx); M = MARG")
sub("bpy.data.images.load(os.path.join(ROOT, 'assets/cover.jpg'))", "bpy.data.images.new('nocover', 4, 4)")
sub("img.filepath_raw = os.path.join(ROOT, 'r4', 'reclut.exr')", "img.filepath_raw = os.path.join(RAW, 'reclut.exr')")
src = src[:src.index("S.render.image_settings.file_format")]
_D, _RAW = D, RAW
sys.argv = [sys.argv[0], '--', 'graphite', RAW]
exec(compile(src, D, 'exec'))
D, RAW = _D, _RAW
import bpy
import numpy as np
from mathutils import Matrix, Vector
bpy.context.view_layer.update()

# ---- arm geometry (same maths as anim.py) ----
def wz(ob): return max((ob.matrix_world @ Vector(c)).z for c in ob.bound_box)
crz = max(wz(ob) for ob in bpy.data.objects if ob.name.startswith('cradle') and not ob.name.startswith('cradle_post'))
dR = math.hypot(AR[0] - PV[0], AR[1] - PV[1]); TR = 0.0042
b_rest = -math.asin((crz + TR - AZ) / dR)
def tipv(a, b): return Matrix.Translation((*PV, AZ)) @ Matrix.Rotation(-a, 4, 'Z') @ Matrix.Rotation(b, 4, 'X') @ Matrix.Translation((0, -0.2, 0)) @ Matrix.Rotation(-0.38, 4, 'Z') @ TIP
def b_for(z):
    lo, hi = -0.3, 0.2
    for _ in range(60):
        m = (lo + hi) / 2
        if tipv(0, m).z > z: lo = m
        else: hi = m
    return (lo + hi) / 2
b_up, b_ready, b_play = b_for(zt + 0.018), b_for(zt + 0.010), b_for(zt + 0.0002)
b_pause = b_for(zt + 0.006)                  # pause lift = canvas board С2769 (r6/hi12.py 's1a': tip 6 mm above the record)
def tr(a, b): t = tipv(a, b); return math.hypot(t.x - PC[0], t.y - PC[1])
RO = 0.0592                                   # lock groove radius (run-out grooves 0.0588–0.0596 in the record LUT)
a_ro = next(best + i * 0.0002 for i in range(6000) if tr(best + i * 0.0002, b_play) <= RO)
rest_up = tipv(0, b_rest).z - zt
b_lift = b_ready if rest_up < 0.008 else b_up
print('ARM best', round(math.degrees(best), 3), 'runout', round(math.degrees(a_ro), 3), 'rest tip above record', round(rest_up * 1000, 2), 'mm; lift pitch',
      'ready (10 mm)' if b_lift == b_ready else 'up (18 mm)', 'sc', sc, flush=True)
REST = round(rest_up * 1000, 2)
def levels(lo, hi): return [lo] + [float(z) for z in range(math.ceil(lo + 0.5), int(hi) + 1)]   # 1 mm steps above the lowered height
def pz(a, z): return b_rest if a == 0 and abs(z - REST) < 1e-6 else b_for(zt + z / 1000)       # pitch for a tip height (the rest = the cradle)
def lin_grid(a0, a1, step):
    n = max(2, 2 * math.ceil(abs(math.degrees(a1 - a0)) / (2 * step)))
    return [a0 + (a1 - a0) * i / n for i in range(n + 1)]
g1 = lin_grid(0.0, best, STEP); g2 = lin_grid(best, a_ro, STEP)
cols = [(0.0, levels(REST, ZMAX))] + [(a, SWING) for a in g1[1:-1]] + [(best, levels(ZPLAY, ZMAX))] + [(a, levels(ZPLAY, ZPAUSE)) for a in g2[1:]]
poses = [(a, z) for a, zs in cols for z in zs]
print('ARM GRID', len(cols), 'angles', len(poses), 'sprites', flush=True)

# ---- projection (artboard px of the 1080 frames) ----
def P(p): return px(p)
O = P((PC[0], PC[1], zt)); X = P((PC[0] + RR, PC[1], zt)); Y = P((PC[0], PC[1] - RR, zt)); Z = P((PC[0], PC[1], zt + 0.001))
aff = [X[0] - O[0], X[1] - O[1], Y[0] - O[0], Y[1] - O[1], O[0], O[1]]
meta = dict(xs=XS, sc=sc, aff=aff, zmm=[Z[0] - O[0], Z[1] - O[1]], pivot=P((PV[0], PV[1], AZ)), RR=RR, labelR=0.0503 / RR,
            best=best, a_ro=a_ro, b=dict(rest=b_rest, lift=b_lift, ready=b_ready, play=b_play, pause=b_pause), step=STEP,
            levels=dict(rest=REST, play=ZPLAY, cue=10.0, hover=ZMAX, pause=ZPAUSE, swing=SWING),
            sprites=[dict(i=i, a=a, z=z, lift=0 if z in (REST, ZPLAY) and (a == 0) == (z == REST) else 1, liftMm=z) for i, (a, z) in enumerate(poses)])
json.dump(meta, open(os.path.join(RAW, 'meta.json'), 'w'), indent=1)

# ---- passes ----
geo = [o for o in S.objects if o.type in ('MESH', 'CURVE', 'FONT')]
arm = {o for o in yaw.children_recursive if o.type in ('MESH', 'CURVE', 'FONT')}
spindle = bpy.data.objects['spindle']
nt = vin.node_tree
for l in list(lab.inputs['Base Color'].links): nt.links.remove(l)
lab.inputs['Base Color'].default_value = (0, 0, 0, 1)      # label = black base: the record pass keeps only its specular (→ sheen)
record.location = (*PC, 0); record.rotation_euler = (0, 0, 0.785)
def setup(mode):
    for o in geo: o.hide_render = False; o.is_holdout = False; o.is_shadow_catcher = False
    for l in (key, fill, rim): l.light_linking.receiver_collection = noRec
    if mode not in ('arm', 'full', 'cov'):
        for o in arm: o.hide_render = True
    if mode in ('deck', 'full', 'cov'): record.hide_render = True
    if mode == 'cov':
        for o in geo:
            if o not in arm: o.is_holdout = True
    if mode in ('record', 'spindle'):
        keep = record if mode == 'record' else spindle
        for o in geo:
            if o not in arm and o is not keep: o.is_holdout = True
    if mode == 'arm':
        for o in geo:
            if o not in arm: o.is_shadow_catcher = True
        for l in (key, fill, rim): l.light_linking.receiver_collection = None   # the record catches the arm's key shadow like the bare platter
S.render.resolution_percentage = round(50 * XS)
S.cycles.samples = int(os.environ.get('SPP', '256')); S.cycles.adaptive_threshold = float(os.environ.get('THR', '0.01'))
S.render.use_persistent_data = True
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.render.image_settings.color_depth = '8'
S.render.use_crop_to_border = False
def border(box):   # box in artboard px (x0, y0, x1, y1), y down
    if box is None: S.render.use_border = False; return
    S.render.use_border = True
    S.render.border_min_x = max(0, box[0] / 1080); S.render.border_max_x = min(1, box[2] / 1080)
    S.render.border_min_y = max(0, 1 - box[3] / 1080); S.render.border_max_y = min(1, 1 - box[1] / 1080)
import time
def render(name):
    t0 = time.time(); S.render.filepath = os.path.join(RAW, name + '.png'); bpy.ops.render.render(write_still=True)
    print('R', name, round(time.time() - t0, 1), flush=True)
yaw.rotation_euler = (0, 0, 0); pitch.rotation_euler = (b_rest, 0, 0)
if 'deck' in ONLY: setup('deck'); border(None); render('deck')
im = bpy.data.images.load(os.path.join(RAW, 'deck.png')); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a)
al = a.reshape(im.size[1], im.size[0], 4)[::-1, :, 3]; ys, xs = np.nonzero(al > 0.002)
dbox = (int(xs.min()) / XS - 60, int(ys.min()) / XS - 60, int(xs.max()) / XS + 60, int(ys.max()) / XS + 60)   # rendered px → artboard px
rr = RR * sc * 1.1; rbox = (O[0] - rr, O[1] - rr * 0.8, O[0] + rr, O[1] + rr * 0.8)
if 'record' in ONLY: setup('record'); border(rbox); render('record')
if 'spindle' in ONLY: setup('spindle'); border((O[0] - 30, O[1] - 50, O[0] + 30, O[1] + 20)); render('spindle')
if 'arm' in ONLY:
    ab = os.environ.get('ARMBOX')   # x0,y0,x1,y1 artboard px: the arm sprites' union (+ margin) from a 1× run; renders only that (XL speed)
    setup('arm'); border(tuple(float(v) for v in ab.split(',')) if ab else dbox)
    for i, (a, z) in enumerate(poses):
        if os.environ.get('RESUME') == '1' and os.path.exists(os.path.join(RAW, f'arm-{i:03d}.png')): continue
        yaw.rotation_euler = (0, 0, -a); pitch.rotation_euler = (pz(a, z), 0, 0)
        render(f'arm-{i:03d}')
print('DONE', flush=True)

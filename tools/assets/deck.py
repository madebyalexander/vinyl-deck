# deck.py — vinyl round 4: photoreal corner turntable (Blender 5.3 Cycles, Metal), hover state, iso ortho camera as round 2.
# blender -b --factory-startup -P tools/assets/deck.py -- <white|graphite|alu> <outdir> [fast]
# DECK_WORK names the render project folder (default: ./work): it holds assets/cover.jpg (a test label, never committed) and r4/.
# Writes <outdir>/r4-<v>.png (transparent film + shadow catcher, 2160²) and r4-<v>.json (board px @1080: T = headshell top, topY, cur).
# Coordinates: Blender Z-up metres; round 2 Three (x, y, z) == Blender (x, -z, y), same rotation angles.
import bpy, bmesh, math, json, os, sys
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
V = argv[0] if argv else 'white'
ROOT = os.path.abspath(os.environ.get('DECK_WORK', 'work'))
OUT = os.path.abspath(argv[1] if len(argv) > 1 else os.path.join(ROOT, 'out'))
FAST = 'fast' in argv
EXP = float(os.environ.get('EXP', '-0.15'))
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; COL = S.collection

# ---------------- materials ----------------
def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)

def mat(name, col='CCCCCC', metal=0.0, rough=0.5, **k):
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if b is None:
        b = nt.nodes.new('ShaderNodeBsdfPrincipled'); o = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None) or nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0], o.inputs[0])
    b.inputs['Base Color'].default_value = lin(col) if isinstance(col, str) else col
    b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    for key, v in k.items(): b.inputs[key.replace('_', ' ')].default_value = v
    return m
def B(m): return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
def nn(m, t, **p):
    n = m.node_tree.nodes.new(t)
    for a, v in p.items(): setattr(n, a, v)
    return n
def ln(m, a, b): m.node_tree.links.new(a, b)
def objco(m): return nn(m, 'ShaderNodeTexCoord').outputs['Object']
def aniso(m, a, rot=0.0, bs=None):
    bs = bs or B(m); t = nn(m, 'ShaderNodeTangent', direction_type='RADIAL', axis='Z'); ln(m, t.outputs['Tangent'], bs.inputs['Tangent'])
    bs.inputs['Anisotropic'].default_value = a; bs.inputs['Anisotropic Rotation'].default_value = rot
def bump(m, h, strength, dist=0.00005):
    b = nn(m, 'ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = dist
    ln(m, h, b.inputs['Height']); ln(m, b.outputs['Normal'], B(m).inputs['Normal']); return b
def turned_lines(m, period=0.0004, strength=0.12):
    w = nn(m, 'ShaderNodeTexWave', wave_type='RINGS', rings_direction='Z'); w.inputs['Scale'].default_value = 2 * math.pi / (20 * period)
    w.inputs['Distortion'].default_value = 0.8; ln(m, objco(m), w.inputs['Vector']); bump(m, w.outputs['Fac'], strength, 0.00002)
def rough_noise(m, base, amp, scale=9.0):
    n = nn(m, 'ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 4
    mr = nn(m, 'ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.3; mr.inputs['From Max'].default_value = 0.7
    mr.inputs['To Min'].default_value = base - amp; mr.inputs['To Max'].default_value = base + amp
    ln(m, objco(m), n.inputs['Vector']); ln(m, n.outputs['Fac'], mr.inputs['Value']); ln(m, mr.outputs['Result'], B(m).inputs['Roughness'])
def grain(m, scale=2600.0, strength=0.25):
    n = nn(m, 'ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 1
    ln(m, objco(m), n.inputs['Vector']); bump(m, n.outputs['Fac'], strength, 0.00002)

def turned(name, col, rough=0.2, a=0.85):
    m = mat(name, col, 1.0, rough); aniso(m, a); turned_lines(m); return m
polished = mat('polished', 'EDEEF0', 1.0, 0.07)
steel = mat('steel', 'D0D1D3', 1.0, 0.12)
anod_blk = mat('anod_blk', '161618', 0.2, 0.36, Coat_Weight=0.3, Coat_Roughness=0.22)
rubber = mat('rubber', '1B1B1B', 0.0, 0.72)
blue = mat('cart', '0A62E0', 0.0, 0.34, Coat_Weight=0.35, Coat_Roughness=0.12)
stylus_h = mat('stylus_h', '2A2A2C', 0.0, 0.42)
gold = mat('gold', 'C9A15A', 1.0, 0.25)
led = mat('led', '0A84FF', 0.0, 0.3, Emission_Color=lin('3D9BFF'), Emission_Strength=14.0)

if V == 'white':
    plinth_m = mat('lacquer_w', 'E8E7E2', 0.0, 0.3, Coat_Weight=0.55, Coat_Roughness=0.2); rough_noise(plinth_m, 0.3, 0.05)
    edge_m = plinth_m; platter_m = turned('platter', 'D6D7D9'); base_m = turned('base', 'D6D7D9', 0.24); btn_m = turned('btn', 'DCDDDF', 0.2)
    txt_m = mat('txt', '8E8E8A', 0.0, 0.5); feet_m = rubber
elif V == 'graphite':
    plinth_m = mat('lacquer_g', '2B2C2E', 0.0, 0.34, Coat_Weight=0.65, Coat_Roughness=0.16); rough_noise(plinth_m, 0.34, 0.06)
    edge_m = plinth_m; platter_m = turned('platter', '45464A', 0.24); base_m = turned('base', '45464A', 0.26); btn_m = turned('btn', '505155', 0.22)
    txt_m = mat('txt', '9A9A9E', 0.0, 0.5); feet_m = rubber
elif V == 'alu':
    plinth_m = mat('alu_bb', 'C4C6C9', 1.0, 0.36); grain(plinth_m)
    edge_m = mat('alu_cut', 'F2F3F5', 1.0, 0.2); aniso(edge_m, 0.4)
    platter_m = turned('platter', 'D8D9DB'); base_m = turned('base', 'D3D4D6', 0.22); btn_m = turned('btn', 'E0E1E3', 0.18)
    txt_m = mat('txt', '5E5F62', 0.0, 0.5); feet_m = rubber
elif V == 'walnut':
    plinth_m = mat('walnut', '5A3A24', 0.0, 0.46, Coat_Weight=0.3, Coat_Roughness=0.32); m_ = plinth_m
    mp_ = nn(m_, 'ShaderNodeMapping'); mp_.inputs['Scale'].default_value = (0.15, 1.0, 1.0); ln(m_, objco(m_), mp_.inputs['Vector'])
    wv = nn(m_, 'ShaderNodeTexWave', wave_type='BANDS', bands_direction='DIAGONAL'); ln(m_, mp_.outputs[0], wv.inputs['Vector'])
    wv.inputs['Scale'].default_value = 50.0; wv.inputs['Distortion'].default_value = 7.0; wv.inputs['Detail'].default_value = 4.0; wv.inputs['Detail Scale'].default_value = 1.0
    mp2 = nn(m_, 'ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (0.04, 1.0, 1.0); ln(m_, objco(m_), mp2.inputs['Vector'])
    nz = nn(m_, 'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1200.0; nz.inputs['Detail'].default_value = 2.0; ln(m_, mp2.outputs[0], nz.inputs['Vector'])
    m1 = nn(m_, 'ShaderNodeMath', operation='MULTIPLY'); ln(m_, wv.outputs['Fac'], m1.inputs[0]); m1.inputs[1].default_value = 0.72
    m2 = nn(m_, 'ShaderNodeMath', operation='MULTIPLY_ADD'); ln(m_, nz.outputs['Fac'], m2.inputs[0]); m2.inputs[1].default_value = 0.28; ln(m_, m1.outputs[0], m2.inputs[2])
    cr = nn(m_, 'ShaderNodeValToRGB'); ln(m_, m2.outputs[0], cr.inputs['Fac']); e = cr.color_ramp.elements
    e[0].position = 0.05; e[0].color = lin('2E1C0F'); e[1].position = 0.95; e[1].color = lin('6E472D'); e.new(0.5).color = lin('4C311F')
    ln(m_, cr.outputs['Color'], B(m_).inputs['Base Color']); bump(m_, nz.outputs['Fac'], 0.06, 0.00003)
    edge_m = plinth_m; platter_m = turned('platter', 'D8D9DB'); base_m = turned('base', 'D3D4D6', 0.22); btn_m = turned('btn', 'E0E1E3', 0.18)
    txt_m = mat('txt', 'E6DED0', 0.0, 0.5); feet_m = rubber
elif V == 'acrylic':
    plinth_m = mat('acrylic', 'F7FAFA', 0.0, 0.02, Transmission_Weight=1.0, IOR=1.49); m_ = plinth_m
    lp = nn(m_, 'ShaderNodeLightPath'); tr = nn(m_, 'ShaderNodeBsdfTransparent'); mx_ = nn(m_, 'ShaderNodeMixShader')
    o_ = next(n for n in m_.node_tree.nodes if n.type == 'OUTPUT_MATERIAL')
    ln(m_, lp.outputs['Is Shadow Ray'], mx_.inputs[0]); ln(m_, B(m_).outputs[0], mx_.inputs[1]); ln(m_, tr.outputs[0], mx_.inputs[2]); ln(m_, mx_.outputs[0], o_.inputs['Surface'])
    edge_m = plinth_m; platter_m = turned('platter', 'D8D9DB'); base_m = turned('base', 'D3D4D6', 0.22); btn_m = turned('btn', 'E0E1E3', 0.18)
    txt_m = mat('txt', '3A3A3C', 0.0, 0.5); feet_m = rubber
elif V == 'minimal':
    plinth_m = mat('lacquer_m', 'EDECE8', 0.0, 0.38, Coat_Weight=0.3, Coat_Roughness=0.25); rough_noise(plinth_m, 0.38, 0.05)
    edge_m = plinth_m; platter_m = turned('platter', 'D8D9DB'); base_m = turned('base', 'D3D4D6', 0.22); btn_m = turned('btn', 'E0E1E3', 0.18)
    txt_m = mat('txt', '8E8E8A', 0.0, 0.5); feet_m = rubber; pod_m = mat('pod', 'E6E5E1', 0.0, 0.34, Coat_Weight=0.3, Coat_Roughness=0.25)
elif V == 'matte':
    plinth_m = mat('softtouch', '0A0A0B', 0.0, 0.78, Sheen_Weight=0.06, Sheen_Roughness=0.6, Specular_IOR_Level=0.14); rough_noise(plinth_m, 0.78, 0.03)
    an_m = mat('anod_matte', '2C2D30', 1.0, 0.5); grain(an_m, 2600.0, 0.15)
    edge_m = plinth_m; platter_m = base_m = btn_m = an_m; polished = mat('anod_matte2', '3A3B3F', 1.0, 0.42)
    txt_m = mat('txt', '6E6E72', 0.0, 0.6); feet_m = rubber
beltm = mat('belt', '1A1A1A', 0.0, 0.5)

# vinyl: radial LUT (R roughness, G anisotropy) + label from cover.jpg, mixed by label mask
RR = 0.1505; NL = 4096
rs = (np.arange(NL) + 0.5) / NL * RR
rng = np.random.default_rng(7)
band = np.interp(rs, np.linspace(0, RR, 220), rng.random(220))  # per-band modulation level (sheen variation)
rough = np.full(NL, 0.14); an = np.full(NL, 0.0)
g = (rs > 0.0605) & (rs < 0.1455); rough[g] = 0.22 + 0.08 * band[g]; an[g] = 1.0
for q in (0.131, 0.117, 0.1035, 0.0905, 0.078):
    k = np.abs(rs - q) < 0.0007; rough[k] = 0.05; an[k] = 0.0
k = (rs >= 0.1455) & (rs < 0.1475); rough[k] = 0.08; an[k] = 0.5   # lead-in
k = (rs > 0.0505) & (rs <= 0.0605); rough[k] = 0.06; an[k] = 0.3  # dead wax
for q in (0.0588, 0.0596): rough[np.abs(rs - q) < 0.00025] = 0.25  # run-out groove
lut = np.zeros((NL, 4), np.float32); lut[:, 0] = rough; lut[:, 1] = an; lut[:, 3] = 1
img = bpy.data.images.new('recLUT', NL, 1, float_buffer=True, alpha=True); img.pixels.foreach_set(lut.ravel())
img.filepath_raw = os.path.join(ROOT, 'r4', 'reclut.exr'); img.file_format = 'OPEN_EXR'; img.save()
img = bpy.data.images.load(img.filepath_raw, check_existing=False); img.colorspace_settings.name = 'Non-Color'
vin = mat('vinyl', (0.004, 0.004, 0.0045, 1), 0.0, 0.2, Specular_IOR_Level=0.32)
co = objco(vin); sx = nn(vin, 'ShaderNodeSeparateXYZ'); ln(vin, co, sx.inputs[0])
cz = nn(vin, 'ShaderNodeCombineXYZ'); ln(vin, sx.outputs['X'], cz.inputs['X']); ln(vin, sx.outputs['Y'], cz.inputs['Y'])
le = nn(vin, 'ShaderNodeVectorMath', operation='LENGTH'); ln(vin, cz.outputs[0], le.inputs[0])
uu = nn(vin, 'ShaderNodeMath', operation='DIVIDE'); uu.inputs[1].default_value = RR; ln(vin, le.outputs['Value'], uu.inputs[0])
uv = nn(vin, 'ShaderNodeCombineXYZ'); uv.inputs['Y'].default_value = 0.5; ln(vin, uu.outputs[0], uv.inputs['X'])
lt = nn(vin, 'ShaderNodeTexImage', image=img, interpolation='Linear', extension='EXTEND'); ln(vin, uv.outputs[0], lt.inputs['Vector'])
ls = nn(vin, 'ShaderNodeSeparateColor'); ln(vin, lt.outputs['Color'], ls.inputs[0])
bv = B(vin); ln(vin, ls.outputs[0], bv.inputs['Roughness']); ln(vin, ls.outputs[1], bv.inputs['Anisotropic']); aniso(vin, 0.9)
ln(vin, ls.outputs[1], bv.inputs['Anisotropic'])
# label: u = 0.546875 + 6.5625x, v = 0.578125 + 6.5625y (round 2 crop of the 640² cover)
lab = nn(vin, 'ShaderNodeBsdfPrincipled'); lab.inputs['Roughness'].default_value = 0.42; lab.inputs['Coat Weight'].default_value = 0.0
mp = nn(vin, 'ShaderNodeMapping'); mp.inputs['Location'].default_value = (0.546875, 0.578125, 0); mp.inputs['Scale'].default_value = (6.5625, 6.5625, 1)
ln(vin, co, mp.inputs['Vector'])
cv = nn(vin, 'ShaderNodeTexImage', image=bpy.data.images.load(os.path.join(ROOT, 'assets/cover.jpg')), interpolation='Cubic'); ln(vin, mp.outputs[0], cv.inputs['Vector'])
hsv = nn(vin, 'ShaderNodeHueSaturation'); hsv.inputs['Value'].default_value = 0.92; ln(vin, cv.outputs['Color'], hsv.inputs['Color']); ln(vin, hsv.outputs[0], lab.inputs['Base Color'])
mask = nn(vin, 'ShaderNodeMath', operation='LESS_THAN'); mask.inputs[1].default_value = 0.0503; ln(vin, le.outputs['Value'], mask.inputs[0])
out = next(n for n in vin.node_tree.nodes if n.type == 'OUTPUT_MATERIAL'); mix = nn(vin, 'ShaderNodeMixShader')
ln(vin, mask.outputs[0], mix.inputs[0]); ln(vin, bv.outputs[0], mix.inputs[1]); ln(vin, lab.outputs[0], mix.inputs[2]); ln(vin, mix.outputs[0], out.inputs['Surface'])

# ---------------- geometry ----------------
def circ(n=192): return lambda s: [(s * math.cos(2 * math.pi * i / n), s * math.sin(2 * math.pi * i / n)) for i in range(n)]
def knurl(n=160, d=0.00045): return lambda s: [((s - (d if i % 2 else 0)) * math.cos(2 * math.pi * i / n), (s - (d if i % 2 else 0)) * math.sin(2 * math.pi * i / n)) for i in range(n)]
def rrect(W, D, R, k=14):
    def f(s):
        w, d, r = W / 2 - s, D / 2 - s, max(R - s, 0.0004); p = []
        for cx, cy, a0 in ((w - r, d - r, 0), (-(w - r), d - r, 90), (-(w - r), -(d - r), 180), (w - r, -(d - r), 270)):
            for j in range(k): a = math.radians(a0 + 90 * j / (k - 1)); p.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        return p
    return f
def arc(cs, cz, r, a0, a1, n): return [(cs + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

def sweep(name, strips, mats, cap0=None, cap1=None, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    """strips: [(pts[(s,z)], loop, mat_index, smooth)]; profile runs bottom→out→up→in so faces point outward. cap0/cap1 = material index of bottom/top cap."""
    bm = bmesh.new(); first = last = None
    for pts, loop, mi, sm in strips:
        R = [[bm.verts.new((x, y, z)) for x, y in loop(s)] for s, z in pts]
        first = first or R[0]; last = R[-1]
        for a, b in zip(R, R[1:]):
            n = len(a)
            for i in range(n):
                f = bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])); f.smooth = sm; f.material_index = mi
    if cap0 is not None: f = bm.faces.new([bm.verts.new(v.co) for v in reversed(first)]); f.material_index = cap0; f.smooth = False
    if cap1 is not None: f = bm.faces.new([bm.verts.new(v.co) for v in last]); f.material_index = cap1; f.smooth = False
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    ob = bpy.data.objects.new(name, me); COL.objects.link(ob); ob.parent = parent; ob.location = loc; ob.rotation_euler = rot; return ob
def lathe(name, strips, mats, n=192, **k): return sweep(name, [(p, circ(n), mi, sm) for p, mi, sm in strips], mats, **k)
def box(name, size, loc, m, bev=0.0008, seg=3, parent=None, rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free()
    me.transform(Matrix.Diagonal((*size, 1))); me.materials.append(m)
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); COL.objects.link(ob); ob.parent = parent; ob.location = loc; ob.rotation_euler = rot
    bv = ob.modifiers.new('bev', 'BEVEL'); bv.width = bev; bv.segments = seg; bv.limit_method = 'ANGLE'; bv.harden_normals = True; return ob
def wire(name, pts, r, m, parent=None):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 4; cu.use_fill_caps = True
    sp = cu.splines.new('NURBS'); sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts): p.co = (*c, 1)
    sp.use_endpoint_u = True; sp.order_u = 3; sp.resolution_u = 16; sp.use_smooth = True
    ob = bpy.data.objects.new(name, cu); cu.materials.append(m); COL.objects.link(ob); ob.parent = parent; return ob
def empty(name, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None); COL.objects.link(e); e.parent = parent; e.location = loc; e.rotation_euler = rot; return e
def text(body, loc, size, m):
    cu = bpy.data.curves.new('t' + body, 'FONT'); cu.body = body; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.materials.append(m)
    ob = bpy.data.objects.new('t' + body, cu); COL.objects.link(ob); ob.location = loc; return ob

TOP = 0.06; W, D = 0.46, 0.36
# plinth on four feet: 2 mm round bottom edge, 4 mm round top edge (diamond-cut on alu), corner radius 22 mm
def rrect_notch(W, D, R, P, rn, k=14, kn=28):
    def f(s):
        w, d, r = W / 2 - s, D / 2 - s, max(R - s, 0.0004); q = rn + s; p = []
        for cx, cy, a0 in ((w - r, d - r, 0), (-(w - r), d - r, 90)):
            for j in range(k): a = math.radians(a0 + 90 * j / (k - 1)); p.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        yA = P[1] + math.sqrt(q * q - (-w - P[0]) ** 2); xB = P[0] + math.sqrt(q * q - (-d - P[1]) ** 2)
        tA = math.atan2(yA - P[1], -w - P[0]); tB = math.atan2(-d - P[1], xB - P[0])
        for j in range(kn): a = tA + (tB - tA) * j / (kn - 1); p.append((P[0] + q * math.cos(a), P[1] + q * math.sin(a)))
        for j in range(k): a = math.radians(270 + 90 * j / (k - 1)); p.append((w - r + r * math.cos(a), -(d - r) + r * math.sin(a)))
        return p
    return f
def hull_loop(c1, r1, c2, r2, n1=240, n2=32):
    dx, dy = c2[0] - c1[0], c2[1] - c1[1]; d = math.hypot(dx, dy); ph = math.atan2(dy, dx); al = math.acos((r1 - r2) / d)
    def f(s):
        p = [(c1[0] + (r1 + s) * math.cos(ph + al + (2 * math.pi - 2 * al) * i / (n1 - 1)), c1[1] + (r1 + s) * math.sin(ph + al + (2 * math.pi - 2 * al) * i / (n1 - 1))) for i in range(n1)]
        return p + [(c2[0] + (r2 + s) * math.cos(ph - al + 2 * al * i / (n2 - 1)), c2[1] + (r2 + s) * math.sin(ph - al + 2 * al * i / (n2 - 1))) for i in range(n2)]
    return f
def belt(name, c1, r1, c2, r2, z0, z1, t=0.0008):
    L_ = hull_loop(c1, r1, c2, r2)
    return sweep(name, [([(0, z0), (t, z0)], L_, 0, False), ([(t, z0), (t, z1)], L_, 0, True), ([(t, z1), (0, z1)], L_, 0, False)], [beltm])
PC = (-0.05, 0.0); POD = (-0.205, -0.155)
if V == 'minimal':
    loopP = rrect_notch(W, D, 0.022, POD, 0.031)
    plinth = sweep('plinth', [([(-o, z) for o, z in arc(-0.0015, 0.0455, 0.0015, -90, 0, 4)] + [(0, 0.0575)], loopP, 0, True),
                              ([(-o, z) for o, z in arc(-0.0025, 0.0575, 0.0025, 0, 90, 7)], loopP, 1, True)], [plinth_m, edge_m], cap0=0, cap1=0)
    for fp in ((0.18, 0.13), (-0.18, 0.13), (0.18, -0.13), (-0.12, -0.14)):
        lathe('foot', [([(0.011, 0.0), (0.017, 0.044)], 0, True)], [pod_m], 64, cap0=0, loc=(*fp, 0))
    lathe('pod', [([(0.026, 0.0), (0.026, 0.0645)], 0, True), (arc(0.0245, 0.0645, 0.0015, 0, 90, 5), 1, False)], [pod_m, polished], 128, cap0=0, cap1=0, loc=(*POD, 0))
    lathe('pulley', [([(0.0092, 0.066), (0.0092, 0.0735)], 0, True), ([(0.0092, 0.0735), (0.0082, 0.0745)], 0, False)], [polished], 64, cap1=0, loc=(*POD, 0))
    lathe('pod_led', [(arc(0, 0, 0.0012, 0, 85, 5), 0, True)], [led], 32, cap1=0, loc=(POD[0] + 0.006, POD[1] - 0.0165, 0.066))
    belt('belt', PC, 0.152, POD, 0.0092, 0.0685, 0.0715)
else:
    plinth = sweep('plinth', [([(-o, z) for o, z in arc(-0.002, 0.011, 0.002, -90, 0, 4)] + [(0, 0.056)], rrect(W, D, 0.022), 0, True),
                              ([(-o, z) for o, z in arc(-0.004, 0.056, 0.004, 0, 90, 7)], rrect(W, D, 0.022), 1, True)], [plinth_m, edge_m], cap0=0, cap1=0)
    for fx in (-1, 1):
        for fy in (-1, 1): lathe('foot', [([(0.017, 0.0), (0.02, 0.002)], 0, False), ([(0.02, 0.002), (0.02, 0.0095)], 0, True)], [feet_m], 64, cap0=0, loc=(fx * (W / 2 - 0.05), fy * (D / 2 - 0.05), 0))
if V == 'acrylic':
    MO = (0.17, -0.02)
    lathe('subplatter', [([(0.055, 0.028), (0.055, 0.050)], 0, True)], [base_m], 128, cap0=0, cap1=0, loc=(*PC, 0))
    lathe('bearing', [([(0.011, 0.012), (0.011, 0.028)], 0, True)], [steel], 48, cap0=0, cap1=0, loc=(*PC, 0))
    lathe('motor', [([(0.017, 0.014), (0.017, 0.040)], 0, True)], [anod_blk], 64, cap0=0, cap1=0, loc=(*MO, 0))
    lathe('pulley', [([(0.007, 0.040), (0.007, 0.049)], 0, True)], [polished], 32, cap1=0, loc=(*MO, 0))
    belt('belt', PC, 0.055, MO, 0.007, 0.0435, 0.0465)
# platter (2.5 mm floating gap over a dark hub), record, spindle
lathe('hub', [([(0.07, TOP), (0.07, 0.0626)], 0, True)], [rubber], 96, cap1=0, loc=(*PC, 0))
platter = lathe('platter', [([(0.149, 0.0625), (0.152, 0.0655)], 1, False), ([(0.152, 0.0655), (0.152, 0.0755)], 0, True), ([(0.152, 0.0755), (0.1496, 0.0779)], 1, False)],
                [platter_m, polished], 256, cap0=0, cap1=0, loc=(*PC, 0))
zb, zt = 0.0779, 0.0797
record = lathe('record', [([(0.0037, zb), (0.1494, zb)], 0, True), (arc(0.1494, (zb + zt) / 2 + 0.0001, 0.00095, -90, 90, 10), 0, True),
                          ([(0.1494, zt + 0.0002), (0.1472, zt), (0.06, zt), (0.0037, zt)], 0, True), ([(0.0037, zt), (0.0037, zb)], 0, True)],
               [vin], 360, loc=(*PC, 0), rot=(0, 0, 0.785))
lathe('spindle', [([(0.0036, 0.0784), (0.0036, 0.0912)], 0, True), (arc(0.0012, 0.0912, 0.0024, 0, 82, 6), 0, True)], [steel], 48, cap1=0, loc=(*PC, 0))

# ---------------- tonearm ----------------
PV = (0.175, 0.085); AZ = 0.0986; L = 0.23
lathe('arm_base', [([(0.029, TOP), (0.029, 0.0655)], 0, True), ([(0.029, 0.0655), (0.0272, 0.0673)], 1, False), ([(0.0272, 0.0673), (0.0105, 0.0673)], 0, True),
                   ([(0.0105, 0.0673), (0.0105, 0.0838)], 1, True), ([(0.0105, 0.0838), (0.0095, 0.0848)], 1, False)], [base_m, polished], 160, cap1=1, loc=(*PV, 0))
yaw = empty('yaw', (*PV, AZ)); pitch = empty('pitch', parent=yaw); head = empty('head', (0, -0.2, 0), (0, 0, -0.38), parent=pitch)
lathe('gimbal_cup', [([(0.0125, -0.0146), (0.0125, -0.0088)], 0, True), ([(0.0125, -0.0088), (0.0114, -0.0077)], 1, False)], [base_m, polished], 128, cap1=0, parent=yaw)
for sx in (-1, 1):
    box('fork', (0.003, 0.016, 0.019), (sx * 0.0115, 0, -0.0005), base_m, 0.0007, parent=yaw)
    lathe('bearing_cap', [([(0.0034, 0), (0.0034, 0.0016)], 0, True), ([(0.0034, 0.0016), (0.0026, 0.0024)], 0, False)], [polished], 48, cap1=0, loc=(sx * 0.013, 0, 0), rot=(0, sx * math.pi / 2, 0), parent=pitch)
lathe('bearing_housing', [([(0.0075, -0.0098), (0.0075, 0.0098)], 0, True)], [anod_blk], 64, cap0=0, cap1=0, rot=(0, math.pi / 2, 0), parent=pitch)
X90 = (math.pi / 2, 0, 0)  # lathe +Z → arm forward (-Y)
lathe('tube', [([(0.0042, -0.095), (0.0042, 0.199)], 0, True)], [polished], 64, cap0=0, cap1=0, rot=X90, parent=pitch)
cw_loop = knurl(); c = circ(160)
sweep('counterweight', [([(0.0046, -0.087), (0.014, -0.087)], c, 0, False), ([(0.014, -0.087), (0.0155, -0.0855)], c, 1, False), ([(0.0155, -0.0855), (0.0155, -0.0625)], cw_loop, 0, False),
                        ([(0.0155, -0.0625), (0.0155, -0.0585)], c, 1, True), ([(0.0155, -0.0585), (0.014, -0.057)], c, 1, False), ([(0.014, -0.057), (0.0046, -0.057)], c, 0, False)],
      [anod_blk, polished], rot=X90, parent=pitch)
# headshell
lathe('collar', [([(0.0056, -0.004), (0.0056, 0.006)], 0, True)], [polished], 48, cap0=0, cap1=0, rot=X90, parent=head)
box('shell', (0.018, 0.041, 0.003), (0, -0.0215, 0), anod_blk, 0.0009, parent=head)
for sx in (-1, 1): lathe('screw', [(arc(0, 0.0015, 0.0013, 0, 80, 4), 0, True)], [polished], 24, cap1=0, loc=(sx * 0.0045, -0.025, 0), parent=head)
wire('finger_lift', [(0.007, -0.036, 0.0008), (0.014, -0.039, 0.0012), (0.021, -0.037, 0.0028), (0.026, -0.031, 0.0058)], 0.0008, polished, parent=head)
box('cartridge', (0.0135, 0.021, 0.0095), (0, -0.0235, -0.0062), blue, 0.0012, parent=head)
box('stylus_housing', (0.0108, 0.0075, 0.0045), (0, -0.0335, -0.0128), stylus_h, 0.0009, parent=head)
wire('cantilever', [(0, -0.0335, -0.0148), (0, -0.0352, -0.0165), (0, -0.0368, -0.0182)], 0.00032, gold, parent=head)
TIP = Vector((0, -0.0368, -0.0186)); TOPH = Vector((0, -0.02, 0.006))
# arm rest with open clip, cue lever, anti-skate dial (static)
AR = (PV[0], PV[1] - 0.17)
lathe('rest', [([(0.0075, TOP), (0.0075, 0.0615)], 0, True), ([(0.0075, 0.0615), (0.0036, 0.0632)], 1, False), ([(0.0036, 0.0632), (0.0036, 0.0915)], 1, True)], [base_m, polished], 64, cap1=1, loc=(*AR, 0))
box('cradle', (0.015, 0.008, 0.004), (*AR, 0.0935), rubber, 0.0008)
for sx in (-1, 1): box('cradle_post', (0.003, 0.008, 0.005), (AR[0] + sx * 0.006, AR[1], 0.0975), rubber, 0.0008)
wire('clip', [(AR[0] + 0.0075, AR[1], 0.1), (AR[0] + 0.012, AR[1], 0.1035), (AR[0] + 0.0135, AR[1], 0.109)], 0.0007, polished)
CU = (0.207, 0.038)
lathe('cue', [([(0.0065, TOP), (0.0065, 0.0615)], 0, True), ([(0.0065, 0.0615), (0.005, 0.0625)], 0, False), ([(0.005, 0.0625), (0.005, 0.0755)], 1, True), ([(0.005, 0.0755), (0.0042, 0.0763)], 1, False)], [base_m, polished], 64, cap1=1, loc=(*CU, 0))
wire('cue_lever', [(CU[0], CU[1], 0.0735), (CU[0], CU[1] - 0.012, 0.0755), (CU[0] + 0.002, CU[1] - 0.024, 0.0795)], 0.0015, polished)
lathe('cue_knob', [(arc(0, 0, 0.0028, -85, 85, 10), 0, True)], [anod_blk], 48, cap0=0, cap1=0, loc=(CU[0] + 0.002, CU[1] - 0.025, 0.08))
AS = (0.137, 0.12)
sweep('antiskate', [([(0.0085, TOP), (0.0085, 0.0655)], knurl(96, 0.0004), 0, False), ([(0.0085, 0.0655), (0.0075, 0.0665)], circ(96), 1, False)], [base_m, polished], cap1=1, loc=(*AS, 0))
box('antiskate_dot', (0.0012, 0.0012, 0.0004), (AS[0], AS[1] - 0.0055, 0.0666), mat('dot', 'F4F4F2', 0, 0.4), 0.0002)
# controls: start + 33/45, LED, printed speeds
def button(x, y, r):
    lathe('btn', [([(r, TOP), (r, 0.0634)], 0, True), ([(r, 0.0634), (r - 0.0009, 0.0643)], 1, False)], [btn_m, polished], 96, cap1=0, loc=(x, y, 0))
    lathe('bezel', [([(r + 0.0012, TOP + 0.0001), (r + 0.0012, TOP + 0.0004)], 0, True)], [rubber], 96, cap1=0, loc=(x, y, 0))
if V != 'minimal':
    button(-0.19, -0.148, 0.012); button(-0.151, -0.152, 0.0085); button(-0.125, -0.156, 0.0085)
    lathe('led', [(arc(0, 0, 0.0017, 0, 85, 5), 0, True)], [led], 32, cap1=0, loc=(-0.1705, -0.139, TOP))
    text('33', (-0.151, -0.1675, TOP + 0.00015), 0.0058, txt_m); text('45', (-0.125, -0.1715, TOP + 0.00015), 0.0058, txt_m)

# ---------------- hover pose: stylus over r 0.147, lifted 0.016 ----------------
beta = -math.asin(0.016 / L); pitch.rotation_euler = (beta, 0, 0)
def tipw(a): return Matrix.Translation((*PV, AZ)) @ Matrix.Rotation(-a, 4, 'Z') @ Matrix.Rotation(beta, 4, 'X') @ Matrix.Translation((0, -0.2, 0)) @ Matrix.Rotation(-0.38, 4, 'Z') @ TIP
best = min((abs(math.hypot(tipw(a).x - PC[0], tipw(a).y - PC[1]) - 0.147), a) for a in [i * 0.0005 for i in range(1600)])[1]
yaw.rotation_euler = (0, 0, -best)

# ---------------- ground, lights, world ----------------
if os.environ.get('SHADOW') == '1':  # round 4 v1 had a shadow catcher; the user asked to drop page shadows (2026-12-06)
    bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0, 0)); gnd = bpy.context.active_object; gnd.is_shadow_catcher = True
    gnd.data.materials.append(mat('page', 'F2F2F0', 0, 0.9))
def area(name, loc, size, size_y, energy, target=(0, 0, 0.04)):
    l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size = size; l.size_y = size_y; l.energy = energy
    o = bpy.data.objects.new(name, l); COL.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
key = area('key', (-0.55, 0.4, 1.95), 1.1, 1.1, 300)
fill = area('fill', (1.5, -0.9, 0.8), 1.0, 1.0, 45)
STR = float(os.environ.get('STR', '160'))
area('streak_a', (-1.54, 0.56, 1.15), 0.35, 0.35, STR)
rim = area('rim', (0.9, 1.5, 0.55), 1.2, 0.25, 70)
# light linking: key/fill/rim skip the record (flagged like a studio shot), so the vinyl stays black with one streak
noRec = bpy.data.collections.new('no_record'); noRec.objects.link(record)
noRec.collection_objects[0].light_linking.link_state = 'EXCLUDE'
for l in (key, fill, rim): l.light_linking.receiver_collection = noRec
wd = bpy.data.worlds.new('w'); S.world = wd
try: wd.use_nodes = True
except Exception: pass
wn = wd.node_tree; bg = next(n for n in wn.nodes if n.type == 'BACKGROUND'); env = wn.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load('/Applications/Blender.app/Contents/Resources/5.3/datafiles/studiolights/world/studio.exr')
mpw = wn.nodes.new('ShaderNodeMapping'); mpw.inputs['Rotation'].default_value = (0, 0, math.radians(110)); tc = wn.nodes.new('ShaderNodeTexCoord')
wn.links.new(tc.outputs['Generated'], mpw.inputs['Vector']); wn.links.new(mpw.outputs[0], env.inputs['Vector']); wn.links.new(env.outputs['Color'], bg.inputs['Color'])
bg.inputs['Strength'].default_value = float(os.environ.get('WS', '0.16'))

# ---------------- camera: round 2 iso ortho + corner framing ----------------
camd = bpy.data.cameras.new('cam'); camd.type = 'ORTHO'; cam = bpy.data.objects.new('cam', camd); COL.objects.link(cam); S.camera = cam
cp = Vector((3, -3, 3 * math.tan(math.pi / 5.1) * math.sqrt(2))); cam.location = cp; cam.rotation_euler = (-cp).to_track_quat('-Z', 'Y').to_euler()
camd.clip_start = 0.01; camd.clip_end = 20
bpy.context.view_layer.update()
pts = []
for ob in [plinth, platter] + [o for o in yaw.children_recursive if o.type in ('MESH', 'CURVE')]:
    pts += [ob.matrix_world @ Vector(c) for c in ob.bound_box]
mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)]); mn.z = 0
Mi = cam.matrix_world.inverted()
cs = [Mi @ Vector((x, y, z)) for x in (mn.x, mx.x) for y in (mn.y, mx.y) for z in (mn.z, mx.z)]
mnx, mxx = min(v.x for v in cs), max(v.x for v in cs); mny, mxy = min(v.y for v in cs), max(v.y for v in cs)
sc = 600 / (mxx - mnx); M = 104
right = mxx + M / sc; left = right - 1080 / sc; bottom = mny - M / sc; top = bottom + 1080 / sc
camd.ortho_scale = 1080 / sc; camd.shift_x = (left + right) / 2 / camd.ortho_scale; camd.shift_y = (bottom + top) / 2 / camd.ortho_scale
bpy.context.view_layer.update()
def px(p): v = Mi @ Vector(p); return [(v.x - left) * sc, (top - v.y) * sc]
headtop = head.matrix_world @ TOPH
J = {'T': px(headtop), 'topY': (top - mxy) * sc, 'cur': px((0.07, -0.15, TOP)), 'tip': px(tipw(best)), 'sc': sc}
os.makedirs(OUT, exist_ok=True); json.dump(J, open(os.path.join(OUT, f'r4-{V}.json'), 'w'))
print('JSON', json.dumps(J))

# ---------------- render ----------------
S.render.engine = 'CYCLES'
cpf = bpy.context.preferences.addons['cycles'].preferences; cpf.compute_device_type = 'METAL'; cpf.get_devices()
for d in cpf.devices: d.use = d.type == 'METAL'
S.cycles.device = 'GPU'
S.cycles.samples = 96 if FAST else 640; S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = 0.006
S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'
S.cycles.max_bounces = 12; S.cycles.glossy_bounces = 8; S.cycles.blur_glossy = 0.2; S.cycles.sample_clamp_indirect = 6
S.render.film_transparent = True
if V == 'acrylic': S.cycles.film_transparent_glass = True; S.cycles.film_transparent_roughness = 0.1
S.render; S.render.resolution_x = S.render.resolution_y = 2160; S.render.resolution_percentage = 100
S.view_settings.view_transform = 'AgX'
try: S.view_settings.look = os.environ.get('LOOK', 'AgX - Punchy')
except Exception as e: print('LOOK', e)
S.view_settings.exposure = EXP
# acrylic: rays that passed through the block and reach the world see the bright paper, not the dark studio HDRI
if V == 'acrylic':
    wt = wd.node_tree; wo = next(n for n in wt.nodes if n.type == 'OUTPUT_WORLD'); src = wo.inputs['Surface'].links[0].from_socket
    lp2 = wt.nodes.new('ShaderNodeLightPath'); gt = wt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.5
    wt.links.new(lp2.outputs['Transmission Depth'], gt.inputs[0])
    bg2 = wt.nodes.new('ShaderNodeBackground'); bg2.inputs['Color'].default_value = lin('F2F2F0'); bg2.inputs['Strength'].default_value = float(os.environ.get('PAPER', '1.0'))
    mxw = wt.nodes.new('ShaderNodeMixShader'); wt.links.new(gt.outputs[0], mxw.inputs[0]); wt.links.new(src, mxw.inputs[1]); wt.links.new(bg2.outputs[0], mxw.inputs[2]); wt.links.new(mxw.outputs[0], wo.inputs['Surface'])
# border = deck + shadow margin
bb = [Vector(((Mi @ Vector((x, y, z))).x - left, (Mi @ Vector((x, y, z))).y - bottom)) * (sc / 1080) for x in (mn.x - 0.06, mx.x + 0.06) for y in (mn.y - 0.06, mx.y + 0.06) for z in (0, mx.z)]
S.render.use_border = False; S.render.use_crop_to_border = False
S.render.border_min_x = max(0, min(v.x for v in bb)); S.render.border_max_x = min(1, max(v.x for v in bb))
S.render.border_min_y = max(0, min(v.y for v in bb)); S.render.border_max_y = min(1, max(v.y for v in bb))
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.render.image_settings.color_depth = '16'
fn = os.path.join(OUT, f'r4-{V}.png'); S.render.filepath = fn
bpy.ops.render.render(write_still=True)
print('WROTE', fn)
# sample a few spots (sRGB 0-255 + alpha) for exposure checks
im = bpy.data.images.load(fn); a = np.empty(2160 * 2160 * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(2160, 2160, 4)
def samp(p):
    x, y = px(p); x, y = int(x * 2), 2159 - int(y * 2); v = a[y - 3:y + 4, x - 3:x + 4].reshape(-1, 4).mean(0)
    return [round(float(t) * 255) for t in v[:3]] + [round(float(v[3]), 2)]
for nm, p in [('plinth_top', (0.15, -0.13, TOP)), ('plinth_front', (0.0, -0.181, 0.035)), ('plinth_right', (0.231, 0.0, 0.035)), ('record', (-0.0, -0.06, zt)),
              ('record2', (-0.15, 0.05, zt)), ('label', (-0.05, 0.0, zt)), ('platter_side', (0.06, -0.11, 0.07)), ('shadow', (0.25, -0.2, 0))]:
    print('PX', nm, samp(p))

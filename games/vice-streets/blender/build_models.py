"""Vice Streets asset builder: models every character part, vehicle and prop in
Blender, then exports them as compact base64 geometry for the game, and renders
promo shots with Cycles.

Run:  python build_models.py <out_dir>      (needs the `bpy` module, Blender 4.1+)
Writes <out_dir>/models.json and <out_dir>/render_*.png
"""
import bpy, bmesh, math, json, base64, struct, sys, os, random
from mathutils import Vector, Matrix, Quaternion

OUT = sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].endswith('.py') else '.'
os.makedirs(OUT, exist_ok=True)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
COL = SC.collection
V = Vector

# ---------------------------------------------------------------- primitives
def bm_to_obj(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); COL.objects.link(o); return o

def ellipsoid(c, r, seg=28, ring=18):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=ring, radius=1)
    bmesh.ops.scale(bm, vec=V(r), verts=bm.verts); bmesh.ops.translate(bm, vec=V(c), verts=bm.verts); return bm

def capsule(a, b, ra, rb=None, seg=22, ring=16):
    rb = ra if rb is None else rb
    a, b = V(a), V(b); d = b - a; L = d.length
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=ring, radius=1)
    for v in bm.verts:
        if v.co.z > 1e-4: v.co = v.co * rb + V((0, 0, L))
        else: v.co = v.co * ra
    rot = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(a) @ rot, verts=bm.verts); return bm

def box(c, s):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=V(s), verts=bm.verts); bmesh.ops.translate(bm, vec=V(c), verts=bm.verts); return bm

def cyl(c, r, depth, axis='Y', seg=24, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    if axis == 'Y': bmesh.ops.rotate(bm, cent=V(), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'), verts=bm.verts)
    if axis == 'X': bmesh.ops.rotate(bm, cent=V(), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=V(c), verts=bm.verts); return bm

def prism(profile, wbot, wtop=None, zsplit=None):
    """Extrude a side profile [(x,z),...] (CCW) across Y. Width can narrow with height (tumblehome)."""
    bm = bmesh.new(); n = len(profile)
    zs = [p[1] for p in profile]; z0, z1 = min(zs), max(zs)
    def w(z):
        if wtop is None: return wbot
        t = (z - z0) / max(1e-6, z1 - z0); return wbot + (wtop - wbot) * t
    L = [bm.verts.new((x, w(z), z)) for x, z in profile]
    R = [bm.verts.new((x, -w(z), z)) for x, z in profile]
    bm.faces.new(L); bm.faces.new(list(reversed(R)))
    for i in range(n):
        j = (i + 1) % n; bm.faces.new((L[j], L[i], R[i], R[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

def merge(bms):
    out = bmesh.new()
    for b in bms:
        me = bpy.data.meshes.new('tmp'); b.to_mesh(me); b.free(); out.from_mesh(me); bpy.data.meshes.remove(me)
    return out

def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev); old = o.data
    o.modifiers.clear(); o.data = me; bpy.data.meshes.remove(old)

def organic(name, bms, voxel=0.16, smooth=6, ratio=0.35, tris=None):
    o = bm_to_obj(name, merge(bms))
    m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel
    s = o.modifiers.new('s', 'SMOOTH'); s.iterations = smooth; s.factor = 0.6
    apply_mods(o)
    if tris is None: tris = TRIS.get(name, 600)
    cur = sum(len(p.vertices) - 2 for p in o.data.polygons)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, tris / max(1, cur))
    apply_mods(o); o.data.shade_smooth(); return o

TRIS = {'head': 1300, 'torso': 1300, 'hips': 420, 'thigh': 300, 'shin': 280, 'shoe': 260, 'uarm': 320, 'farm': 380}

def solid(name, bms, bevel=0.0, seg=2, angle=35):
    o = bm_to_obj(name, merge(bms))
    if bevel:
        m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = seg; m.limit_method = 'ANGLE'
        apply_mods(o)
    o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(angle)); return o

def join(name, objs):
    bm = bmesh.new()
    for o in objs:
        bm.from_mesh(o.data)
    # keep per-face material indices: from_mesh preserves material_index
    for o in objs: bpy.data.objects.remove(o)
    o = bm_to_obj(name, bm); return o

def paint(o, fn):
    """fn(face_center: Vector, normal: Vector) -> slot index"""
    for p in o.data.polygons:
        p.material_index = fn(p.center, p.normal)

def set_slot(o, s):
    for p in o.data.polygons: p.material_index = s

def pivot(o, pt):
    o.data.transform(Matrix.Translation(-V(pt)))

# ---------------------------------------------------------------- export
MODELS = {}
KEEP = {}

def export(name, o, keep=True):
    me = o.data; me.calc_loop_triangles(); cn = me.corner_normals
    vmap = {}; P = []; N = []; by = {}
    for t in me.loop_triangles:
        tri = []
        for li in t.loops:
            vi = me.loops[li].vertex_index; n = cn[li].vector
            key = (vi, round(n.x * 40), round(n.y * 40), round(n.z * 40))
            k = vmap.get(key)
            if k is None:
                k = vmap[key] = len(P) // 3
                p = me.vertices[vi].co
                P += [p.x, p.z, -p.y]; N += [n.x, n.z, -n.y]
            tri.append(k)
        by.setdefault(t.material_index, []).extend(tri)
    assert len(P) // 3 < 65536, name
    sc = max(1e-6, max(abs(x) for x in P)) / 32000
    idx = []; groups = []
    for s in sorted(by):
        groups.append([s, len(idx), len(by[s])]); idx += by[s]
    b = lambda fmt, arr: base64.b64encode(struct.pack('<%d%s' % (len(arr), fmt), *arr)).decode()
    MODELS[name] = {'s': sc,
                    'p': b('h', [int(round(x / sc)) for x in P]),
                    'n': b('b', [max(-127, min(127, int(round(x * 127)))) for x in N]),
                    'i': b('H', idx), 'g': groups}
    if keep: KEEP[name] = o
    else: bpy.data.objects.remove(o)
    print('%-14s %6d verts %6d tris' % (name, len(P) // 3, len(idx) // 3))

# ================================================================ CHARACTERS
# Facing +X, Z up, Y = character's left. Height ~28 units. Joint pivots:
HIP_Z, KNEE_Z, NECK = 13.4, 7.3, V((-0.15, 0, 22.5))
SHOULDER = V((-0.25, 4.55, 21.1)); HIP_L = V((0, 1.95, 13.3))
SK, SH, PA, SHOE, HAIR, DARK, WHITE, ACC = range(8)

def head():
    o = organic('head', [
        ellipsoid((0, 0, 25.45), (2.5, 2.15, 2.75)),
        ellipsoid((0.55, 0, 24.15), (1.85, 1.65, 1.55)),
        ellipsoid((2.35, 0, 25.15), (0.55, 0.36, 0.62)),          # nose
        ellipsoid((-0.15, 2.12, 25.4), (0.5, 0.32, 0.78)),         # ears
        ellipsoid((-0.15, -2.12, 25.4), (0.5, 0.32, 0.78)),
        capsule((-0.2, 0, 22.2), (-0.05, 0, 24.3), 1.05, 1.0),     # neck
    ], voxel=0.11, ratio=0.3)
    set_slot(o, SK)
    feats = []
    for y in (0.82, -0.82):
        e = bm_to_obj('ew', ellipsoid((1.98, y, 25.85), (0.3, 0.48, 0.33), 10, 6)); set_slot(e, WHITE)
        pu = bm_to_obj('pu', ellipsoid((2.2, y, 25.85), (0.14, 0.22, 0.24), 6, 4)); set_slot(pu, DARK)
        br = solid('br', [box((2.1, y, 26.55), (0.35, 0.95, 0.2))]); set_slot(br, HAIR)
        feats += [e, pu, br]
    mo = solid('mo', [box((2.28, 0, 24.3), (0.25, 0.95, 0.16))]); set_slot(mo, DARK)
    o = join('head', [o] + feats + [mo]); pivot(o, NECK); return o

def hair(kind):
    cut = []
    if kind == 'short':
        parts = [ellipsoid((-0.25, 0, 26.0), (2.72, 2.38, 2.55))]
        cut = [box((2.6, 0, 24.6), (3.2, 6, 4.6)), box((0, 0, 22.4), (8, 8, 4.6))]
    elif kind == 'buzz':
        parts = [ellipsoid((-0.1, 0, 25.6), (2.6, 2.28, 2.88))]
        cut = [box((2.5, 0, 24.7), (2.9, 6, 4.4)), box((0, 0, 22.6), (8, 8, 5.0))]
    elif kind == 'long':
        parts = [ellipsoid((-0.25, 0, 26.0), (2.75, 2.42, 2.6)), ellipsoid((-1.45, 0, 23.6), (1.55, 2.3, 3.3))]
        cut = [box((2.6, 0, 24.6), (3.2, 6, 4.6)), box((0, 0, 19.6), (8, 8, 3.2))]
    elif kind == 'bun':
        parts = [ellipsoid((-0.25, 0, 26.0), (2.68, 2.33, 2.55)), ellipsoid((-2.3, 0, 27.6), (1.15, 1.15, 1.15))]
        cut = [box((2.6, 0, 24.6), (3.2, 6, 4.6)), box((0, 0, 22.3), (8, 8, 4.6))]
    elif kind == 'afro':
        parts = [ellipsoid((-0.5, 0, 26.7), (3.3, 3.3, 3.1))]
        cut = [box((2.9, 0, 24.9), (3.2, 7, 4.2)), box((0, 0, 22.0), (9, 9, 4.0))]
    elif kind == 'cap':
        parts = [ellipsoid((-0.15, 0, 26.15), (2.7, 2.38, 2.45)), ellipsoid((2.7, 0, 26.75), (1.9, 2.0, 0.22))]
        cut = [box((0, 0, 23.3), (9, 9, 5.6))]
    o = organic('hair_' + kind, parts, voxel=0.13, tris=900 if kind in ('long','afro') else 650)
    for i, c in enumerate(cut):
        co = bm_to_obj('cut', c)
        m = o.modifiers.new('c%d' % i, 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = co; m.solver = 'EXACT'
        apply_mods(o); bpy.data.objects.remove(co)
    o.data.shade_smooth()
    set_slot(o, ACC if kind == 'cap' else HAIR)
    pivot(o, NECK); return o

def torso(fem=False, jacket=False):
    if fem:
        parts = [ellipsoid((-0.1, 0, 19.7), (2.15, 3.75, 2.9)), ellipsoid((1.35, 1.25, 19.45), (1.2, 1.25, 1.2)),
                 ellipsoid((1.35, -1.25, 19.45), (1.2, 1.25, 1.2)), ellipsoid((0, 0, 16.4), (1.85, 3.0, 2.4)),
                 capsule((-0.25, 3.9, 21.3), (-0.25, -3.9, 21.3), 1.2), ellipsoid((-0.1, 0, 21.8), (1.4, 1.8, 0.9))]
    else:
        parts = [ellipsoid((0, 0, 19.7), (2.45, 4.35, 3.05)), ellipsoid((0.15, 0, 16.3), (2.15, 3.55, 2.6)),
                 capsule((-0.25, 4.25, 21.3), (-0.25, -4.25, 21.3), 1.45), ellipsoid((-0.1, 0, 21.9), (1.5, 2.0, 1.0))]
    o = organic('torso', parts, voxel=0.15, ratio=0.3)
    def f(c, n):
        if jacket:
            if c.x > 1.2 and abs(c.y) < (1.05 if fem else 1.25): return SH
            return ACC
        return SH
    paint(o, f)
    pivot(o, (0, 0, HIP_Z)); return o

def hips(fem=False):
    r = (2.3, 4.05, 1.95) if fem else (2.2, 3.7, 1.85)
    o = organic('hips', [ellipsoid((0, 0, 14.0), r), ellipsoid((0, 0, 15.1), (r[0] * .95, r[1] * .95, 0.9))], voxel=0.15, ratio=0.3)
    paint(o, lambda c, n: DARK if 14.95 < c.z < 15.55 else PA)
    pivot(o, (0, 0, HIP_Z)); return o

def thigh(fem=False):
    o = organic('thigh', [capsule((0, 0, HIP_Z + .1), (0.15, 0, KNEE_Z + 0.2), 1.6 if fem else 1.55, 1.12)], voxel=0.14, ratio=0.3)
    set_slot(o, PA); pivot(o, (0, 0, HIP_Z)); return o

def shin():
    a = organic('shin', [capsule((0.15, 0, KNEE_Z + .3), (-0.05, 0, 1.3), 1.13, 0.85)], voxel=0.13, ratio=0.3)
    set_slot(a, PA)
    s = organic('shoe', [ellipsoid((0.75, 0, 0.95), (2.05, 1.08, 0.82)), ellipsoid((-0.35, 0, 1.4), (1.0, 0.95, 0.9))], voxel=0.12, ratio=0.35)
    paint(s, lambda c, n: WHITE if c.z < 0.42 else SHOE)
    o = join('shin', [a, s]); pivot(o, (0, 0, KNEE_Z)); return o

def upper_arm(fem=False):
    r = 0.95 if fem else 1.08
    a = organic('uarm', [capsule((0, 0, 0), (0, 0, -5.5), r, r * .85), capsule((0, 0, 0.1), (0, 0, -2.9), r * 1.22, r * 1.12)], voxel=0.12, ratio=0.3)
    paint(a, lambda c, n: SH if c.z > -3.05 else SK); return a

def forearm(fem=False):
    r = 0.85 if fem else 0.95
    o = organic('farm', [capsule((0, 0, 0), (0.05, 0, -4.5), r, r * .75), ellipsoid((0.12, 0, -5.55), (0.72, 0.48, 1.05)),
                         capsule((0.55, 0.15, -4.9), (0.95, 0.2, -5.6), 0.27)], voxel=0.1, ratio=0.3)
    set_slot(o, SK); return o

def pistol():
    G_METAL, G_GRIP = 0, 1
    sl = solid('slide', [box((1.6, 0, 0.95), (4.6, 0.75, 1.05))], bevel=0.12); set_slot(sl, G_METAL)
    gr = bmesh.new(); gr = box((0, 0, 0), (1.05, 0.7, 2.6))
    bmesh.ops.rotate(gr, cent=V(), matrix=Matrix.Rotation(math.radians(-14), 3, 'Y'), verts=gr.verts)
    bmesh.ops.translate(gr, vec=V((0.1, 0, -0.55)), verts=gr.verts)
    g = solid('grip', [gr], bevel=0.12); set_slot(g, G_GRIP)
    br = solid('barrel', [cyl((3.95, 0, 1.0), 0.25, 0.6, axis='X', seg=10)]); set_slot(br, G_METAL)
    return join('pistol', [sl, g, br])

def smg():
    parts = []
    b = solid('body', [box((1.8, 0, 1.0), (5.6, 0.9, 1.4))], bevel=0.12); set_slot(b, 0); parts.append(b)
    m = solid('mag', [box((2.1, 0, -1.3), (0.8, 0.6, 3.2))], bevel=0.08); set_slot(m, 1); parts.append(m)
    g = solid('grip', [box((0.2, 0, -0.4), (1.0, 0.7, 2.2))], bevel=0.1); set_slot(g, 1); parts.append(g)
    br = solid('barrel', [cyl((5.0, 0, 1.15), 0.3, 1.8, axis='X', seg=10)]); set_slot(br, 0); parts.append(br)
    st = solid('stock', [box((-1.6, 0, 1.0), (2.4, 0.5, 0.6))], bevel=0.08); set_slot(st, 0); parts.append(st)
    return join('smg', parts)

print('--- characters')
export('head', head())
for k in ('short', 'buzz', 'long', 'bun', 'afro', 'cap'): export('hair_' + k, hair(k))
export('torso_m', torso()); export('torso_mj', torso(jacket=True))
export('torso_f', torso(fem=True)); export('torso_fj', torso(fem=True, jacket=True))
export('hips_m', hips()); export('hips_f', hips(True))
export('thigh', thigh()); export('shin', shin())
export('uarm_m', upper_arm()); export('farm_m', forearm())
export('uarm_f', upper_arm(True)); export('farm_f', forearm(True))
export('pistol', pistol()); export('smg', smg())

# ================================================================ VEHICLES
PAINT, TRIM, CHROME, HEAD, TAIL, GLASS, TIRE, RIM, LIVERY, LRED, LBLUE = range(11)

def vehicle(kind):
    if kind in ('sedan', 'cop', 'taxi'):
        L, Wd, belt, wr, wx = 24, 10.4, 12.4, 4.6, 15.2
        low = [(-24.2, 3.3), (24.0, 3.3), (24.7, 6.6), (24.2, 9.6), (20.5, 11.1), (8.5, belt), (-11, belt + .2), (-21.5, 12.0), (-24.4, 10.8), (-24.8, 6.8)]
        cab = [(-15.0, belt - .4), (8.8, belt - .4), (1.8, 18.7), (-9.4, 18.7)]
        cw = (9.7, 7.9)
    elif kind == 'sports':
        L, Wd, belt, wr, wx = 23.5, 10.9, 9.6, 4.8, 14.8
        low = [(-23.4, 3.0), (23.2, 3.0), (24.0, 5.2), (23.0, 7.0), (12, 9.0), (4, belt), (-12, belt + .3), (-21, 10.2), (-23.8, 9.6), (-24.1, 5.4)]
        cab = [(-15.5, belt - .4), (5.5, belt - .4), (-2.5, 15.2), (-9.5, 15.2)]
        cw = (9.9, 7.4)
    else:  # suv
        L, Wd, belt, wr, wx = 25, 11.0, 14.6, 5.4, 16
        low = [(-25, 3.8), (25, 3.8), (25.6, 7.5), (25.2, 12.6), (21.5, 14.2), (12, belt), (-24, belt + .2), (-25.6, 13.0), (-25.8, 7.6)]
        cab = [(-24.5, belt - .4), (12.5, belt - .4), (7, 23.6), (-23.6, 23.6)]
        cw = (10.5, 9.6)
    body = solid('body', [prism(low, Wd, Wd - .9)], bevel=1.1, seg=3, angle=50)
    # wheel arches
    for x in (wx, -wx):
        for side in (1, -1):
            c = bm_to_obj('arch', cyl((x, side * (Wd + .5), wr - .2), wr + 1.15, 4.4, seg=28))
            m = body.modifiers.new('a', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = c; m.solver = 'EXACT'
            apply_mods(body); bpy.data.objects.remove(c)
    body.data.shade_smooth(); body.data.set_sharp_from_angle(angle=math.radians(50))
    def bodyslot(c, n):
        for x in (wx, -wx):
            if math.hypot(c.x - x, c.z - (wr - .2)) < wr + 1.3 and abs(c.y) < Wd - 1.0: return TRIM
        if n.z < -0.7: return TRIM
        if kind == 'cop' and c.z < belt - 1.6 and abs(c.x) < 14 and abs(n.y) > .5: return LIVERY
        return PAINT
    paint(body, bodyslot)
    cabin = solid('cabin', [prism(cab, cw[0], cw[1])], bevel=0.9, seg=3, angle=40)
    topz = max(p[1] for p in cab)
    paint(cabin, lambda c, n: PAINT if (n.z > 0.85 and c.z > topz - 0.6) else (LIVERY if kind == 'cop' and n.z > 0.85 else GLASS))
    # pillars: thin paint bands where windows meet
    parts = [body, cabin]
    fx = low[3][0] if kind != 'suv' else 25.2
    def add(name, bm, slot, bev=0.15):
        o = solid(name, [bm], bevel=bev); set_slot(o, slot); parts.append(o)
    fz = (6.2, 8.6) if kind != 'suv' else (8.5, 11.5)
    if kind == 'sports': fz = (4.6, 6.2)
    add('grille', box((L + .45, 0, sum(fz) / 2 - .7), (0.6, 8, fz[1] - fz[0])), TRIM)
    hz = fz[1] + 0.6
    for s in (1, -1):
        add('hl', box((L + (0.15 if kind != 'sports' else -.6), s * (Wd - 3.0), hz), (0.9, 3.8, 1.4 if kind != 'sports' else 0.9)), HEAD, 0.25)
        add('tl', box((-L - .65, s * (Wd - 2.6), hz + .6), (0.7, 4.0, 1.5)), TAIL, 0.2)
        add('mir', box((cab[1][0] - 1.0 if kind != 'suv' else 11, s * (Wd + .9), belt + 1.1), (1.6, 1.6, 1.1)), PAINT, 0.3)
    add('bf', box((L + .55, 0, 4.2), (1.2, Wd * 2 - .6, 1.8)), TRIM, 0.4)
    add('br', box((-L - .75, 0, 4.4), (1.2, Wd * 2 - .6, 2.0)), TRIM, 0.4)
    add('plate', box((-L - 1.35, 0, 6.8), (0.2, 4.4, 2.0)), CHROME, 0.05)
    if kind == 'sports':
        add('spoiler', box((-21.5, 0, 12.6), (2.6, 18.5, 0.45)), PAINT, 0.15)
        for s in (1, -1): add('sp', box((-21.5, s * 6.5, 11.3), (1.2, 0.6, 2.4)), TRIM, 0.1)
    if kind == 'cop':
        add('bar', box((-3.8, 0, 19.3), (3.2, 15.5, 1.0)), TRIM, 0.2)
        add('lr', box((-3.8, 4.0, 20.2), (2.6, 6.2, 1.2)), LRED, 0.3)
        add('lb', box((-3.8, -4.0, 20.2), (2.6, 6.2, 1.2)), LBLUE, 0.3)
        add('push', box((L + 1.6, 0, 6.0), (1.0, 11, 4.4)), TRIM, 0.25)
    if kind == 'taxi':
        add('sign', box((-3.8, 0, 19.6), (4.0, 9.0, 1.8)), HEAD, 0.4)
    if kind == 'suv':
        add('rack1', box((-6, 7.4, 24.2), (26, 0.8, 0.8)), TRIM, 0.2)
        add('rack2', box((-6, -7.4, 24.2), (26, 0.8, 0.8)), TRIM, 0.2)
    o = join(kind, parts); return o, (wx, Wd - 1.2, wr)

def wheel(r, w=3.3):
    t = solid('tire', [cyl((0, 0, 0), r, w, seg=30)], bevel=0.7, seg=3, angle=30)
    set_slot(t, 0)
    rim = solid('rim', [cyl((0, w / 2 - .25, 0), r * .64, .6, seg=24), cyl((0, -(w / 2 - .25), 0), r * .64, .6, seg=24)], bevel=0.1)
    set_slot(rim, 1)
    sp = []
    for k in range(5):
        a = k * 2 * math.pi / 5
        bm = box((0, 0, 0), (r * 1.15, w + .3, 0.55))
        bmesh.ops.rotate(bm, cent=V(), matrix=Matrix.Rotation(a, 3, 'Y'), verts=bm.verts)
        bmesh.ops.translate(bm, vec=V((math.cos(a) * r * .3, 0, -math.sin(a) * r * .3)), verts=bm.verts)
        s = solid('sp', [bm]); set_slot(s, 1); sp.append(s)
    hub = solid('hub', [cyl((0, 0, 0), r * .2, w + .5, seg=12)]); set_slot(hub, 2)
    return join('wheel', [t, rim, hub] + sp)

print('--- vehicles')
WHEELS = {}
for k in ('sedan', 'cop', 'sports', 'suv', 'taxi'):
    o, wi = vehicle(k); WHEELS[k] = wi; export('car_' + k, o)
export('wheel', wheel(4.6)); export('wheel_big', wheel(5.4, 3.8))

# ================================================================ PROPS
def palm(h=72, lean=7):
    TR, LF, NUT = 0, 1, 2
    parts = []
    # trunk: one tapered, curved tube with ring bulges
    bm = bmesh.new(); rings = []; NR, NS = 16, 7
    for i in range(NR + 1):
        t = i / NR; c = V((lean * t * t, 0, h * t)); r = (2.7 - 1.2 * t) * (1.08 if i % 2 else 0.94)
        rings.append([bm.verts.new(c + V((math.cos(a) * r, math.sin(a) * r, 0))) for a in [k * 2 * math.pi / NS for k in range(NS)]])
    for i in range(NR):
        for k in range(NS):
            a, b = rings[i][k], rings[i][(k + 1) % NS]; c, d = rings[i + 1][(k + 1) % NS], rings[i + 1][k]
            bm.faces.new((a, b, c, d))
    tr = bm_to_obj('trunk', bm); tr.data.shade_smooth(); set_slot(tr, TR); parts.append(tr)
    top = V((lean, 0, h))
    for k in range(8):
        a = k * 2 * math.pi / 8 + random.uniform(-.2, .2)
        d = V((math.cos(a), math.sin(a), 0)); side = V((-d.y, d.x, 0))
        bm = bmesh.new(); prev = None; Lf = random.uniform(26, 33)
        for j in range(8):
            t = j / 7; wdt = math.sin(math.pi * min(1, t * 1.15)) * 3.8 + 0.15
            p = top + d * (Lf * t) + V((0, 0, 7 * t - 17 * t * t))
            v1 = bm.verts.new(p + side * wdt + V((0, 0, -wdt * .45))); v2 = bm.verts.new(p - side * wdt + V((0, 0, -wdt * .45)))
            v3 = bm.verts.new(p + V((0, 0, .35)))
            if prev:
                bm.faces.new((prev[0], v1, v3, prev[2])); bm.faces.new((prev[2], v3, v2, prev[1]))
            prev = (v1, v2, v3)
        f = bm_to_obj('frond', bm); f.data.shade_smooth(); set_slot(f, LF); parts.append(f)
    for k in range(3):
        a = k * 2 * math.pi / 3 + .4
        n = bm_to_obj('nut', ellipsoid(top + V((math.cos(a) * 1.8, math.sin(a) * 1.8, -2.2)), (1.1, 1.1, 1.2), 8, 6)); n.data.shade_smooth(); set_slot(n, NUT); parts.append(n)
    return join('palm', parts)

def lamp():
    parts = []
    p = solid('pole', [cyl((0, 0, 24), 0.9, 48, axis='Z', seg=12, r2=0.6)]); set_slot(p, 0); parts.append(p)
    b = solid('base', [cyl((0, 0, 1.5), 1.6, 3, axis='Z', seg=12)]); set_slot(b, 0); parts.append(b)
    a = solid('arm', [capsule((0, 0, 47), (11, 0, 49.5), 0.45, seg=8, ring=6)]); set_slot(a, 0); parts.append(a)
    h = solid('head', [box((12.2, 0, 49.4), (5.2, 2.6, 1.3))], bevel=0.3); set_slot(h, 0); parts.append(h)
    g = solid('bulb', [box((12.2, 0, 48.6), (4.4, 2.0, 0.5))], bevel=0.1); set_slot(g, 1); parts.append(g)
    return join('lamp', parts)

print('--- props')
export('palm', palm()); export('lamp', lamp())

with open(os.path.join(OUT, 'models.json'), 'w') as f:
    json.dump(MODELS, f, separators=(',', ':'))
print('models.json', os.path.getsize(os.path.join(OUT, 'models.json')) // 1024, 'KB')

# ================================================================ PROMO RENDERS
if '--no-render' in sys.argv: sys.exit(0)

def mat(name, col, rough=.5, metal=0., emit=0., trans=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    if trans: b.inputs['Coat Weight'].default_value = trans
    return m

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

def inst(name, mats, loc=(0, 0, 0), rot=(0, 0, 0), scale=1):
    o = bpy.data.objects.new(name, KEEP[name].data.copy() if False else KEEP[name].data)
    COL.objects.link(o)
    for m in mats: o.data.materials.append(m) if len(o.data.materials) < len(mats) else None
    o.location = loc; o.rotation_euler = rot; o.scale = (scale,) * 3; return o

# hide exported source objects
for o in list(COL.objects): o.hide_render = True

def matset(o, mats):
    # never materials.clear(): it resets every face's material index to 0
    for i, m in enumerate(mats):
        if i < len(o.data.materials): o.data.materials[i] = m
        else: o.data.materials.append(m)

def character(at, yaw, look, pose='stand'):
    skin, shirt, pants, shoes, hairc, acc, fem, hk = look
    ms = [mat('sk', srgb(skin), .55), mat('sh', srgb(shirt), .8), mat('pa', srgb(pants), .85), mat('so', srgb(shoes), .5),
          mat('ha', srgb(hairc), .6), mat('dk', (0.01, 0.01, 0.01), .4), mat('wh', (0.85, 0.85, 0.85), .4), mat('ac', srgb(acc), .6)]
    root = bpy.data.objects.new('char', None); COL.objects.link(root); root.location = at; root.rotation_euler = (0, 0, yaw)
    def place(name, loc, rot=(0, 0, 0), parent=root):
        src = KEEP[name]; o = bpy.data.objects.new(name + '_i', src.data.copy()); COL.objects.link(o); matset(o, ms)
        o.parent = parent; o.location = loc; o.rotation_euler = rot; return o
    sfx = 'f' if fem else 'm'
    hips = place('hips_' + sfx, (0, 0, HIP_Z))
    tor = place('torso_' + sfx + ('j' if acc != shirt else ''), (0, 0, HIP_Z), (0, .03, 0))
    hd = place('head', (NECK.x, 0, NECK.z - HIP_Z), parent=tor); place('hair_' + hk, (0, 0, 0), parent=hd)
    for s in (1, -1):
        sw = .35 * s if pose == 'walk' else 0
        th = place('thigh', (0, s * HIP_L.y, 0), (0, -sw, 0), parent=hips)
        place('shin', (0.15, 0, KNEE_Z - HIP_Z), (0, .25 if pose == 'walk' and s < 0 else 0.05, 0), parent=th)
        sh = SHOULDER.copy(); sh.y *= s if not fem else s * .9
        if pose == 'aim' and s < 0:
            ua = place('uarm_' + sfx, (sh.x, sh.y, sh.z - HIP_Z), (0, -1.45, .15), parent=tor)
            fa = place('farm_' + sfx, (0, 0, -5.5), (0, -.05, 0), parent=ua)
            g = bpy.data.objects.new('gun', KEEP['pistol'].data.copy()); COL.objects.link(g)
            matset(g, [mat('gm', (0.02, 0.02, 0.02), .3, 1), mat('gg', (0.03, 0.025, 0.02), .7)])
            g.parent = fa; g.location = (0.3, 0, -5.6); g.rotation_euler = (0, 1.45, 0)
        else:
            ua = place('uarm_' + sfx, (sh.x, sh.y, sh.z - HIP_Z), (s * .12, sw * -.8, 0), parent=tor)
            place('farm_' + sfx, (0, 0, -5.5), (0, -.25, 0), parent=ua)
    return root

def car(kind, at, yaw, paint_hex):
    ms = [mat('paint', srgb(paint_hex), .25, .4, trans=1), mat('trim', (0.02, 0.02, 0.022), .6), mat('chrome', (.8, .8, .8), .15, 1),
          mat('head', (1, .95, .8), .2, 0, 6), mat('tail', (.9, .02, .02), .3, 0, 4), mat('glass', (0.01, 0.015, 0.02), .05, .2),
          mat('tire', (0.012, 0.012, 0.012), .9), mat('rim', (.6, .6, .62), .25, 1), mat('liv', (.9, .9, .9), .3, .2, trans=1),
          mat('lr', (1, .02, .02), .2, 0, 12), mat('lb', (.05, .2, 1), .2, 0, 12)]
    root = bpy.data.objects.new('car', None); COL.objects.link(root); root.location = at; root.rotation_euler = (0, 0, yaw)
    b = bpy.data.objects.new(kind, KEEP['car_' + kind].data.copy()); COL.objects.link(b); matset(b, ms); b.parent = root
    wx, wy, wr = WHEELS[kind]
    for x in (wx, -wx):
        for y in (wy, -wy):
            w = bpy.data.objects.new('w', KEEP['wheel_big' if kind == 'suv' else 'wheel'].data.copy()); COL.objects.link(w)
            matset(w, [ms[6], ms[7], ms[2]]); w.parent = root; w.location = (x, y, wr)
    return root

def scene_setup(cam_loc, cam_look, lens=45, sun_el=6, sun_rot=200):
    # ground
    g = bm_to_obj('ground', box((0, 0, -0.5), (900, 900, 1))); g.hide_render = False
    g.data.materials.append(mat('asphalt', (0.035, 0.036, 0.04), .85))
    w = bpy.data.worlds.new('w'); SC.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    try:
        sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in [i.identifier for i in sky.bl_rna.properties['sky_type'].enum_items] else 'NISHITA'
        sky.sun_elevation = math.radians(sun_el); sky.sun_rotation = math.radians(sun_rot)
        for k, v in (('air_density', 1.2), ('dust_density', 3), ('aerosol_density', 3)):
            if hasattr(sky, k): setattr(sky, k, v)
        nt.links.new(sky.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 0.35
    except Exception as e:
        print('sky fallback', e); bg.inputs[0].default_value = (0.9, 0.45, 0.25, 1)
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.2; sun.color = (1, .62, .38); sun.angle = math.radians(2)
    so = bpy.data.objects.new('sun', sun); COL.objects.link(so)
    so.rotation_euler = (math.radians(90 - sun_el - 8), 0, math.radians(sun_rot + 90))
    cam = bpy.data.cameras.new('cam'); cam.lens = lens
    co = bpy.data.objects.new('cam', cam); COL.objects.link(co); SC.camera = co; co.location = cam_loc
    d = V(cam_look) - V(cam_loc); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    SC.render.engine = 'CYCLES'; SC.cycles.device = 'CPU'; SC.cycles.samples = 64; SC.cycles.use_denoising = True
    SC.render.resolution_x, SC.render.resolution_y = 1600, 900
    try: SC.view_settings.view_transform = 'AgX'; SC.view_settings.look = 'AgX - Punchy'
    except Exception:
        try: SC.view_settings.look = 'Punchy'
        except Exception: pass

def clear_scene():
    for o in list(COL.objects):
        if o.name not in [k.name for k in KEEP.values()]: bpy.data.objects.remove(o)

PLAYER = ('#b97a4e', '#f2efe6', '#2b3346', '#1b1b1b', '#1a120c', '#1f6f8b', False, 'short')
ROSA = ('#e2b48b', '#f45d8c', '#2a2a32', '#f2f2f2', '#3a1c10', '#f45d8c', True, 'long')
TITO = ('#7a4a2b', '#f5c242', '#3c4a2a', '#efefef', '#120b07', '#7b2fbe', False, 'cap')

def lamp_obj(at):
    o = bpy.data.objects.new('lamp', KEEP['lamp'].data.copy()); COL.objects.link(o)
    matset(o, [mat('lm', (0.05, 0.05, 0.05), .4, .8), mat('lbulb', (1, .8, .5), .2, 0, 30)]); o.location = at; return o

def palm_obj(at, s=1, rz=0):
    o = bpy.data.objects.new('palm', KEEP['palm'].data.copy()); COL.objects.link(o)
    matset(o, [mat('tr', (0.18, 0.11, 0.06), .9), mat('lf', (0.06, 0.25, 0.04), .7), mat('nut', (0.12, 0.08, 0.03), .6)])
    o.location = at; o.scale = (s, s, s); o.rotation_euler = (0, 0, rz); return o

print('--- render 1: crew')
scene_setup((88, -80, 30), (-8, 0, 22), lens=34, sun_el=5, sun_rot=150)
character((8, 0, 0), math.radians(-25), PLAYER, 'aim')
character((-6, -14, 0), math.radians(-60), ROSA, 'stand')
character((-14, 10, 0), math.radians(-35), TITO, 'stand')
car('sports', (-26, -38, 0), math.radians(30), '#ff3c78')
car('cop', (-40, 30, 0), math.radians(-25), '#0d0d10')
palm_obj((-60, -10, 0), 1.1); palm_obj((-75, 30, 0), .95, 1); palm_obj((20, 60, 0), 1.0, 2)
lamp_obj((-20, -70, 0))
SC.render.filepath = os.path.join(OUT, 'render_crew.png'); bpy.ops.render.render(write_still=True)

clear_scene()
print('--- render 2: garage lineup')
scene_setup((-120, -125, 42), (0, 0, 14), lens=36, sun_el=8, sun_rot=230)
for i, (k, c) in enumerate([('sports', '#ffd21f'), ('sedan', '#2e86de'), ('suv', '#e8e8e8'), ('cop', '#0d0d10'), ('taxi', '#ffc400')]):
    car(k, (i * 36 - 72, -i * 12 + 24, 0), math.radians(-60), c)
palm_obj((40, 60, 0), 1.0); palm_obj((-90, 70, 0), 1.1, 1)
SC.render.filepath = os.path.join(OUT, 'render_cars.png'); bpy.ops.render.render(write_still=True)
print('done')

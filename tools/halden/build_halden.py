"""The Halden CS, Dirt Buggy's late-80s rear-drive touring coupe (two-door, 2.3 four), -> assets/models/halden.glb

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/halden/build_halden.py [-- --quick]

How it's made: the whole body shell is one signed-distance field (the height of bonnet, screen, roof, rear glass and boot;
the width, with box flares, side skirts, the shoulder crease and the glasshouse leaning in; the nose and tail faces with
their bumpers; the wheel arches), meshed by OpenVDB, decimated, and its vertices put back on the field with the field's
own normals, so it shades smoothly everywhere. Everything else (glass, lamps, grille, trim, lettering) is a flat outline
projected onto that field along a view direction, or a small part of its own.

Axes are the game's: x = car's left, h = height, f = forward; metres, ground at h 0, f 0 midway between the axles."""
import sys, os, math, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, '..', 'delta'))
sys.dont_write_bytecode = True
from kit import *
import numpy as np
import bpy, openvdb
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
OUT = os.path.join(HERE, '..', '..', 'assets', 'models', 'halden.glb'); T0 = time.time(); QUICK = '--quick' in sys.argv

PA, DE, TR, ME, GL, HL, TL = ('Halden_Paint', 'Halden_Detail', 'Halden_Trim', 'Halden_Metal', 'Halden_Glass', 'Halden_Headlight', 'Halden_Taillight')
BLK, RUB, DRK, GREY = (.016, .016, .017), (.010, .010, .011), (.004, .004, .004), (.05, .05, .053)
AX, HUB, RA = 1.2825, .303, .318                       # axle from centre (wheelbase 2.565), wheel centre height (= tyre radius), arch radius
TX_ = .71                                              # wheel centre from the middle (track 1.42)
B = Model()

# ================================================================ the shell's field
class VP:
    """monotone cubic through (xs, ys) for numpy arrays; flat outside"""
    def __init__(s, xs, ys):
        o = np.argsort(xs); xs, ys = np.array(xs, float)[o], np.array(ys, float)[o]; h = np.diff(xs); d = np.diff(ys)/h; m = np.zeros(len(xs)); m[0], m[-1] = d[0], d[-1]
        for i in range(1, len(xs)-1):
            if d[i-1]*d[i] > 0: w1, w2 = 2*h[i]+h[i-1], h[i]+2*h[i-1]; m[i] = (w1+w2)/(w1/d[i-1]+w2/d[i])
        s.x, s.y, s.h, s.m = xs, ys, h, m
    def __call__(s, x):
        x = np.clip(np.asarray(x, float), s.x[0], s.x[-1]); i = np.clip(np.searchsorted(s.x, x)-1, 0, len(s.h)-1)
        h = s.h[i]; t = (x-s.x[i])/h; t2, t3 = t*t, t*t*t
        return (2*t3-3*t2+1)*s.y[i]+(t3-2*t2+t)*h*s.m[i]+(3*t2-2*t3)*s.y[i+1]+(t3-t2)*h*s.m[i+1]
def smax(a, b, k): h = np.maximum(k-np.abs(a-b), 0)/k; return np.maximum(a, b)+h*h*k/4
def ss(t): t = np.clip(t, 0, 1); return t*t*(3-2*t)
def spv(t, r): return r*np.logaddexp(0, t/r)

# centre-line height: bonnet, the raked screen, the flat roof, the rear glass, the high boot
C = VP([2.12, 1.94, 1.72, 1.48, 1.24, 1.00, .85, .70, .50, .32, .22, .14, .04, -.20, -.50, -.80, -1.00, -1.12, -1.22, -1.40, -1.55, -1.70, -1.80, -1.86, -1.95, -2.15, -2.30, -2.42],
       [.665, .683, .731, .771, .803, .834, .852, .945, 1.077, 1.195, 1.258, 1.293, 1.313, 1.323, 1.323, 1.316, 1.306, 1.293, 1.272, 1.16, 1.055, .955, .895, .874, .866, .858, .850, .84])
CA = VP([2.1, .9, .75, .2, -1.2, -1.4, -1.85, -2.4], [.035, .035, .05, .075, .075, .06, .035, .035])     # how far the crown falls to the edge
CW = VP([2.1, .9, .75, .2, -1.2, -1.4, -1.85, -2.4], [.80, .80, .70, .60, .60, .66, .78, .78])           # ... over this half width
BL = VP([1.95, .86], [.17, .25])                                                                          # the bonnet's raised middle, half width
def top(F, X):
    dome = .006*ss((BL(F)-np.abs(X))/.04)*ss((F-.88)/.04)*ss((1.935-F)/.03)
    return C(F)-CA(F)*np.minimum(np.abs(X)/CW(F), 1.5)**2.3+dome
# half width: plan shape with box flares, the skirts, the shoulder crease, the glasshouse leaning in
WP = VP([2.08, 2.02, 1.95, 1.85, 1.65, 1.28, .95, .80, .70, .60, -.48, -.56, -.67, -.85, -1.28, -1.75, -2.00, -2.20, -2.30, -2.38],
        [.70, .765, .79, .805, .826, .836, .834, .831, .815, .811, .811, .814, .833, .840, .842, .838, .825, .80, .78, .73])
HS = VP([2.05, 1.9, 1.5, 1.0, .6, -1.0, -1.8, -2.4], [.655, .68, .73, .768, .782, .79, .80, .80])     # the shoulder crease
HBL = .815                                                                                               # beltline (bottom of the side windows)
def cab(F): return ss((F+1.86)/.06)*ss((.86-F)/.06)
def width(F, H):
    w = WP(F)
    w = w+np.maximum(0, .828-w)*ss((.47-H)/.06)*ss((F+.95)/.10)*ss((1.05-F)/.10)    # side skirts out to the flares
    w = w-.035*ss((.20-H)/.08)                                                             # tucked under the sill
    w = w-.024*ss((H-HS(F)+.045)/.11)                                                     # the flank turns in above the shoulder crease
    u = H-HBL; w = w-.30*spv(u, .010)-.10*spv(u, .010)**2                                 # the glasshouse
    return w
# the nose: bumper out in front, the grille and lamp panel above it, the bonnet's edge; corners rounded in plan
FC = VP([.08, .13, .20, .27, .43, .45, .462, .472, .49, .66, .675, .69, .72], [1.97, 2.0, 2.03, 2.045, 2.045, 2.035, 2.0, 1.955, 1.947, 1.94, 1.925, 1.90, 1.85])
FR = VP([.13, .46, .47, .70], [.16, .14, .10, .10])
def front(X, H): return FC(H)-FR(H)*(np.abs(X)/.84)**5
RC = VP([.15, .17, .25, .30, .44, .455, .465, .48, .50, .82, .845, .86, .88], [-2.25, -2.28, -2.33, -2.345, -2.345, -2.335, -2.31, -2.298, -2.296, -2.30, -2.29, -2.27, -2.22])
RR = VP([.17, .46, .47, .88], [.14, .14, .10, .10])
def plate_well(X, H): return ss((.29-np.abs(X))/.01)*ss((H-.485)/.01)*ss((.665-H)/.01)
def rear(X, H): return RC(H)+RR(H)*(np.abs(X)/.84)**5+.012*plate_well(X, H)
BOT = VP([-2.35, -2.2, -1.95, -1.65, 1.65, 1.95, 2.05], [.17, .16, .15, .12, .12, .12, .13])
def nrm2(fn, a, b, e=1e-3):
    fa = (fn(a+e, b)-fn(a-e, b))/(2*e); fb = (fn(a, b+e)-fn(a, b-e))/(2*e); return np.sqrt(1+fa*fa+fb*fb)
def sdf(X, H, F):
    dt = (H-top(F, X))/nrm2(top, F, X); ds = (np.abs(X)-width(F, H))/nrm2(width, F, H)
    df = (F-front(X, H))/nrm2(front, X, H); dr = (rear(X, H)-F)/nrm2(rear, X, H); db = BOT(F)-H
    d = smax(dt, ds, .02+.03*cab(F)); d = smax(d, df, .02); d = smax(d, dr, .02); d = smax(d, db, .02)
    for c in (AX, -AX):
        r = np.hypot(F-c, H-HUB); d = smax(d, -np.maximum(r-RA, .58-np.abs(X)), .012)
    return d
def grad(P, e=6e-4):
    X, H, F = P.T; g = np.stack([(sdf(X+e, H, F)-sdf(X-e, H, F)), (sdf(X, H+e, F)-sdf(X, H-e, F)), (sdf(X, H, F+e)-sdf(X, H, F-e))], 1)/(2*e); return g
def unit(g): return g/np.maximum(1e-9, np.linalg.norm(g, axis=1))[:, None]

# ================================================================ 2D helpers
def pip(P2, poly):
    """points (n, 2) inside a closed outline"""
    x, y = P2[:, 0], P2[:, 1]; c = np.zeros(len(P2), bool)
    for (x1, y1), (x2, y2) in zip(poly, poly[1:]+poly[:1]):
        c ^= ((y1 > y) != (y2 > y)) & (x < (x2-x1)*(y-y1)/(y2-y1+1e-12)+x1)
    return c
def area(poly): return .5*sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(poly, poly[1:]+poly[:1]))
def outset(poly, d):
    """a closed outline grown by d (shrunk if d < 0)"""
    sg = 1 if area(poly) > 0 else -1; n = len(poly); out = []
    for i in range(n):
        p0, p1, p2 = poly[i-1], poly[i], poly[(i+1) % n]
        def en(a, b): dx, dy = b[0]-a[0], b[1]-a[1]; l = math.hypot(dx, dy) or 1; return (sg*dy/l, -sg*dx/l)
        n1, n2 = en(p0, p1), en(p1, p2); m = (n1[0]+n2[0], n1[1]+n2[1]); l = math.hypot(*m) or 1; m = (m[0]/l, m[1]/l); k = d/max(.35, m[0]*n1[0]+m[1]*n1[1])
        out.append((p1[0]+m[0]*k, p1[1]+m[1]*k))
    return out
def strip(pts, w):
    """a line of width w as a closed outline"""
    L, Rr = [], []
    for i, p in enumerate(pts):
        a, b = pts[max(0, i-1)], pts[min(len(pts)-1, i+1)]; dx, dy = b[0]-a[0], b[1]-a[1]; l = math.hypot(dx, dy) or 1; nx_, ny_ = -dy/l*w/2, dx/l*w/2
        L.append((p[0]+nx_, p[1]+ny_)); Rr.append((p[0]-nx_, p[1]-ny_))
    return L+Rr[::-1]
def full(half):
    """an outline drawn on the x >= 0 side (a = x) completed by its mirror image"""
    return half+[(-p[0], p[1]) for p in half[::-1] if abs(p[0]) > 1e-9]
def fullp(half):
    """same, for (f, x) outlines"""
    return half+[(p[0], -p[1]) for p in half[::-1] if abs(p[1]) > 1e-9]
def rrect(x0, h0, x1, h1, r, n=4):
    """a rounded rectangle"""
    out = []
    for cx, cy, a0 in ((x1-r, h0+r, -math.pi/2), (x1-r, h1-r, 0), (x0+r, h1-r, math.pi/2), (x0+r, h0+r, math.pi)):
        out += [(cx+r*math.cos(a0+math.pi/2*k/n), cy+r*math.sin(a0+math.pi/2*k/n)) for k in range(n+1)]
    return out
def circ(cx, cy, r, n=20): return [(cx+r*math.cos(2*math.pi*k/n), cy+r*math.sin(2*math.pi*k/n)) for k in range(n)]
rect = lambda x0, h0, x1, h1: [(x0, h0), (x1, h0), (x1, h1), (x0, h1)]

# ================================================================ windows (side: (f, h); screen and rear glass: (f, x) from above)
G1 = [(.44, HBL+.004), (-.505, HBL+.004), (-.505, 1.205), (.12, 1.205), (.44, .952)]                     # door glass, behind the mirror sail
G2 = [(-.585, HBL+.004), (-1.335, HBL+.004), (-1.30, .90), (-1.24, 1.03), (-1.19, 1.15), (-1.15, 1.19), (-1.10, 1.205), (-.585, 1.205)]   # quarter glass
WS = fullp([(.83, 0), (.83, .58), (.80, .655), (.23, .565), (.21, .50), (.21, 0)])
RG = fullp([(-1.23, 0), (-1.23, .47), (-1.26, .51), (-1.80, .66), (-1.83, .62), (-1.83, 0)])

# ================================================================ mesh the shell, cut the windows, decimate
D = .010 if QUICK else .0075
nx = round(.95/D); xs = np.arange(-nx, nx+1)*D; hs = np.arange(.08, 1.42, D); fs = np.arange(-2.42, 2.14, D)
grid = np.empty((len(xs), len(hs), len(fs)), np.float32)
for a in range(0, len(fs), 24):
    X, H, F = np.meshgrid(xs, hs, fs[a:a+24], indexing='ij'); grid[:, :, a:a+24] = sdf(X, H, F)
vg = openvdb.FloatGrid(1.0); vg.copyFromArray(grid); P0, T3, Q4 = vg.convertToPolygons(0.0, 0.0)
P0 = np.asarray(P0, float)*D+np.array([xs[0], hs[0], fs[0]]); T3, Q4 = np.asarray(T3, int).reshape(-1, 3), np.asarray(Q4, int).reshape(-1, 4)
print(f'field {grid.shape} -> {len(P0)} points  {time.time()-T0:.1f}s')
def window_faces(Fc, PV=None):
    """faces whose centre falls in a window"""
    c = (P0 if PV is None else PV)[Fc].mean(1); n = unit(grad(c)); ax_ = np.abs(c[:, 0])
    cut = (np.abs(n[:, 0]) > .25) & (pip(np.stack([c[:, 2], c[:, 1]], 1), G1) | pip(np.stack([c[:, 2], c[:, 1]], 1), G2))
    cut |= (n[:, 1] > .2) & (n[:, 2] > .25) & pip(np.stack([c[:, 2], ax_], 1), WS)
    cut |= (n[:, 2] < -.2) & (n[:, 1] > -.3) & pip(np.stack([c[:, 2], ax_], 1), RG)
    return cut
faces = [tuple(t) for t in T3[~window_faces(T3)]]+[tuple(q) for q in Q4[~window_faces(Q4)]]
me = bpy.data.meshes.new('shell'); me.from_pydata([tuple(p) for p in P0], [], faces); ob = bpy.data.objects.new('shell', me); bpy.context.scene.collection.objects.link(ob)
dm = ob.modifiers.new('d', 'DECIMATE'); n_tri = sum(len(f)-2 for f in faces); LMAX = .30; dm.ratio = min(1, (8500 if QUICK else 9500)/n_tri); dm.use_symmetry = True; dm.symmetry_axis = 'X'
m2 = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); m2.calc_loop_triangles()
SV = np.array([v.co[:] for v in m2.vertices], float); ST = np.array([t.vertices[:] for t in m2.loop_triangles], int)
def compact(SV, ST): used = np.unique(ST); remap = np.full(len(SV), -1); remap[used] = np.arange(len(used)); return SV[used], remap[ST]
SV, ST = compact(SV, ST)
def tidy(V, T, L, flat=6.0, Lmin=9, cos_n=.985):
    """even out the decimated shell: flip edges in flat areas to undo slivers; then halve edges longer than L, and edges
    longer than Lmin whose ends face different ways (those smear the shading), putting each new point on the surface"""
    import bmesh
    bm = bmesh.new(); vs = [bm.verts.new(tuple(v)) for v in V]
    for t in T:
        try: bm.faces.new([vs[i] for i in t])
        except ValueError: pass
    cf = math.cos(math.radians(flat))
    def beautify(passes=3):
        """flip an edge between two near-coplanar triangles when the other diagonal is shorter (bounded passes, unlike beautify_fill)"""
        for _ in range(passes):
            bm.normal_update(); n = 0
            for e in [e for e in bm.edges if len(e.link_faces) == 2]:
                if not e.is_valid or len(e.link_faces) != 2: continue
                f0, f1 = e.link_faces
                if len(f0.verts) != 3 or len(f1.verts) != 3 or f0.normal.dot(f1.normal) < cf: continue
                a = [v for v in f0.verts if v not in e.verts][0]; b = [v for v in f1.verts if v not in e.verts][0]
                if (a.co-b.co).length < .8*e.calc_length() and not bm.edges.get((a, b)):
                    r = bmesh.utils.edge_rotate(e, True)
                    if r: n += 1
            if not n: break
    beautify(); beautify()
    for _ in range(6):
        bm.verts.index_update(); P = np.array([v.co[:] for v in bm.verts], float)
        for _ in range(3): g = grad(P); P -= (sdf(*P.T)/np.maximum(1e-9, (g*g).sum(1)))[:, None]*g
        for v, p in zip(bm.verts, P): v.co = p
        N = unit(grad(P))
        es = [e for e in bm.edges if (lambda l, a, b: l > L or (l > Lmin and float(N[a] @ N[b]) < cos_n))(e.calc_length(), e.verts[0].index, e.verts[1].index)]
        if not es: break
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=False); bmesh.ops.triangulate(bm, faces=list(bm.faces)); beautify()
    bm.verts.index_update(); V = np.array([v.co[:] for v in bm.verts], float); T = np.array([[v.index for v in f.verts] for f in bm.faces], int); bm.free(); return V, T
n0 = len(ST); SV, ST = tidy(SV, ST, LMAX); print(f'tidy {n0} -> {len(ST)} tris  {time.time()-T0:.1f}s')
dm.ratio = min(1, 2000/n_tri); m3 = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); m3.calc_loop_triangles()      # a coarse copy for the cabin lining
LV, LT = compact(np.array([v.co[:] for v in m3.vertices], float), np.array([t.vertices[:] for t in m3.loop_triangles], int))
for _ in range(2): g = grad(LV); LV -= (sdf(*LV.T)/np.maximum(1e-9, (g*g).sum(1)))[:, None]*g
for _ in range(3): g = grad(SV); SV -= (sdf(*SV.T)/np.maximum(1e-9, (g*g).sum(1)))[:, None]*g      # back onto the surface
ST = ST[~window_faces(ST, SV)]; SV, ST = compact(SV, ST)                 # decimation nudges the window edges: cut again
SN = unit(grad(SV, .010))
def mesh_normals(V, T):
    fn = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, T[:, k], fn)
    return unit(N)
MN = mesh_normals(SV, ST); MN *= np.sign((MN*SN).sum(1))[:, None]+(np.abs((MN*SN).sum(1)) < 1e-9)[:, None]
agree = (MN*SN).sum(1); w = np.clip((agree-.80)/.05, 0, 1)[:, None]      # the field's normal where the mesh follows it, the mesh's own where it cuts a corner
SN = unit(SN*w+MN*(1-w)); print(f'normals: {int((w[:, 0] < 1).sum())} of {len(SV)} from the mesh'); print(f'shell {len(SV)} verts {len(ST)} tris  {time.time()-T0:.1f}s')

# ================================================================ projecting outlines onto the shell
def tri2d(poly, holes=(), step=.03, edge=None):
    """the flat outline (with holes) triangulated, with interior points every `step` (as Model.drape does)"""
    edge = edge or step; loops = [resample(poly, edge)]+[resample(h, edge) for h in holes]; vs, es = [], []
    for L in loops: b = len(vs); vs += L; es += [(b+i, b+(i+1) % len(L)) for i in range(len(L))]
    segs = [(vs[a], vs[b]) for a, b in es]
    a0, a1 = min(p[0] for p in loops[0]), max(p[0] for p in loops[0]); b0, b1 = min(p[1] for p in loops[0]), max(p[1] for p in loops[0])
    na, nb = max(1, round((a1-a0)/step)), max(1, round((b1-b0)/step)); lim = .45*min((a1-a0)/na, (b1-b0)/nb)
    for i in range(na+1):
        for j in range(nb+1):
            q = (a0+(a1-a0)*i/na, b0+(b1-b0)*j/nb)
            if inside(q, loops[0]) and not any(inside(q, h) for h in loops[1:]) and min(seg_dist(q, *sg) for sg in segs) > lim: vs.append(q)
    r = delaunay_2d_cdt([Vector(v) for v in vs], es, [], 0, 1e-6); V = [(v.x, v.y) for v in r[0]]
    T = [tuple(f) for f in r[2] if (lambda c: inside(c, loops[0]) and not any(inside(c, h) for h in loops[1:]))((sum(V[i][0] for i in f)/3, sum(V[i][1] for i in f)/3))]
    return np.array(V), T
def view(kind, k=0.0):
    """(a, b) -> rays. side/sideR: (f, h) from the left/right; top: (f, x) from above; front/rear: (x, h); turned by k radians about the vertical (then a = x cos k - f sin k)"""
    def fn(A, Bv):
        A, Bv = np.asarray(A, float), np.asarray(Bv, float); n = len(A)
        if kind == 'side': O = np.stack([np.full(n, 1.4), Bv, A], 1); d = (-1, 0, 0)
        elif kind == 'sideR': O = np.stack([np.full(n, -1.4), Bv, A], 1); d = (1, 0, 0)
        elif kind == 'top': O = np.stack([Bv, np.full(n, 2.2), A], 1); d = (0, -1, 0)
        elif kind == 'front': O = np.stack([A, Bv, np.full(n, 3.0)], 1); d = (0, 0, -1)
        else: O = np.stack([A, Bv, np.full(n, -3.0)], 1); d = (0, 0, 1)
        Dv = np.tile(np.array(d, float), (n, 1))
        if k:
            c, s = math.cos(k), math.sin(k); R = lambda V: np.stack([V[:, 0]*c+V[:, 2]*s, V[:, 1], -V[:, 0]*s+V[:, 2]*c], 1); O, Dv = R(O), R(Dv)
        return O, Dv
    return fn
def march(O, Dv, tmax=4.5):
    """first crossing of the field along each ray (nan where none)"""
    n = len(O); t = np.zeros(n); prev = np.zeros(n); hit = np.zeros(n, bool); act = np.ones(n, bool)
    for _ in range(800):
        if not act.any(): break
        i = np.where(act)[0]; P = O[i]+Dv[i]*t[i, None]; d = sdf(*P.T)
        neg = d < 0; hit[i[neg]] = True; act[i[neg]] = False
        j = i[~neg]; prev[j] = t[j]; t[j] += np.maximum(d[~neg]*.7, .0007); act[j[t[j] > tmax]] = False
    lo, hi = prev.copy(), t.copy()
    for _ in range(26):
        m = (lo+hi)/2; P = O+Dv*m[:, None]; d = sdf(*P.T); inn = d < 0; hi = np.where(inn, m, hi); lo = np.where(inn, lo, m)
    P = O+Dv*((lo+hi)/2)[:, None]; P[~hit] = np.nan; return P
def overlay(m, poly, vw, off=.002, holes=(), step=.03, edge=None, uv=None, col=(1, 1, 1), mirror=True, M=None, fmin=None, fmax=None):
    """a flat outline laid on the body along a view, lifted `off` off it (only where it lands between fmin and fmax, if given)"""
    V2, T = tri2d(poly, holes, step, edge); O, Dv = vw(V2[:, 0], V2[:, 1]); P = march(O, Dv); ok = ~np.isnan(P[:, 0])
    if fmin is not None: ok &= np.nan_to_num(P[:, 2], nan=-9) > fmin
    if fmax is not None: ok &= np.nan_to_num(P[:, 2], nan=9) < fmax
    N = np.tile(np.array([0., 1., 0.]), (len(P), 1)); N[ok] = unit(grad(P[ok])); P[ok] += N[ok]*off
    verts = [(tuple(P[i]) if ok[i] else (0, 0, 0), tuple(N[i]), uv(*V2[i]) if uv else (0, 0), col) for i in range(len(V2))]
    (M or B).emit(m, verts, [t for t in T if ok[list(t)].all()], mirror)
def on(pts2, vw, off=0.0):
    """points on the surface (lifted by off) and their normals"""
    A = np.array(pts2, float); O, Dv = vw(A[:, 0], A[:, 1]); P = march(O, Dv); N = unit(grad(P)); return P+N*off, N
def box_uv(poly, name, flipu=False, inset=2):
    a0, a1 = min(p[0] for p in poly), max(p[0] for p in poly); b0, b1 = min(p[1] for p in poly), max(p[1] for p in poly); u = uvD(name, inset)
    return lambda a, b: u((a1-a)/(a1-a0) if flipu else (a-a0)/(a1-a0), (b-b0)/(b1-b0))
from halden_tex import uvD
import halden_tex as TX

# ================================================================ the shell into the model, and the cabin lining
cen = SV[ST].mean(1); fnx = unit(np.cross(SV[ST[:, 1]]-SV[ST[:, 0]], SV[ST[:, 2]]-SV[ST[:, 0]])); fnx *= np.sign((fnx*SN[ST].mean(1)).sum(1))[:, None]
well = (np.hypot(cen[:, 2]-np.sign(cen[:, 2])*AX, cen[:, 1]-HUB) < RA+.03) & (fnx[:, 0]*np.sign(cen[:, 0]) < .55) & (np.abs(cen[:, 0]) < .84)
for mat, sel, col in ((PA, ~well, (1, 1, 1)), (TR, well, DRK)):
    B.emit(mat, [(tuple(p), tuple(n), (0, 0), col) for p, n in zip(SV, SN)], [tuple(t) for t in ST[sel]], False)
lv = LV[LT]; cabm = (lv[:, :, 2].min(1) > -1.86) & (lv[:, :, 2].max(1) < .84) & (lv[:, :, 1].min(1) > .80); LN = unit(grad(LV))
INN = (.035, .035, .038)
B.emit(TR, [(tuple(p-n*.012), tuple(-n), (0, 0), INN) for p, n in zip(LV, LN)], [tuple(t) for t in LT[cabm]], False)

# ================================================================ glass, seals, pillars
SIDE, TOP, FRONT, REAR = view('side'), view('top'), view('front'), view('rear')
SL = (.02, .02, .022)
for g in (G1, G2):
    overlay(GL, outset(g, .010), SIDE, off=-.005, step=.08, edge=.04)
    overlay(TR, outset(g, .022), SIDE, off=.003, holes=[outset(g, -.006)], step=.07, edge=.025, col=BLK)
overlay(TR, [(-.50, HBL), (-.59, HBL), (-.59, 1.215), (-.50, 1.215)], SIDE, off=.0035, step=.06, edge=.03, col=BLK)          # B-pillar
overlay(TR, [(.62, HBL-.004), (.44, HBL-.004), (.44, .955), (.47, .955)], SIDE, off=.0035, step=.05, edge=.02, col=BLK)        # the mirror sail
for g in (WS, RG):
    overlay(GL, outset(g, .012), TOP, off=-.005, step=.10, edge=.05, mirror=False)
    overlay(TR, outset(g, .022), TOP, off=.003, holes=[outset(g, -.008)], step=.07, edge=.025, col=BLK, mirror=False)
for w_ in ([(.86, .60), (.80, .02)], [(.86, .04), (.80, -.56)]):                                                               # wipers, parked
    overlay(TR, strip(w_, .016), TOP, off=.006, step=.04, edge=.02, col=BLK, mirror=False)
# ================================================================ nose: black grille panel, four round lamps, the kidneys
PNL = rrect(-.765, .475, .765, .665, .02)
overlay(DE, PNL, FRONT, off=.003, step=.04, edge=.012, uv=lambda x, h: uvD('slats', 2)(((x+.765)/1.53*3) % 1, (h-.475)/.19), mirror=False)
lu = uvD('lens', 4)
for xc in (.44, .62):
    p, n = on([(xc, .57)], FRONT); p = p[0]
    B.lathe(TR, [(.094, -.004), (.094, .010), (.086, .014), (.081, .008)], tuple(p), (0, 0, 1), 24, col=(.012, .012, .013), angle=50)
    prof = [(0, .020), (.03, .0185), (.055, .015), (.072, .011), (.081, .006)]
    B.lathe(HL, prof, tuple(p), (0, 0, 1), 24, uv=lambda i, j, s, prof=prof: lu(.5+.5*prof[i][0]/.081*math.cos(2*math.pi*j/s), .5+.5*prof[i][0]/.081*math.sin(2*math.pi*j/s)), angle=80, flip=True)
ku = uvD('kid', 2)
def kidney(sg):
    xi, xo, h0, h1 = .016, .158, .468, .666
    o = [(sg*x, h) for x, h in rrect(xi, h0, xo, h1, .035, 3)]
    fz = float(front(np.array([sg*.09]), np.array([.57]))[0])
    ring = lambda pts, f: [(x, h, f) for x, h in pts]
    inn = [(sg*x, h) for x, h in rrect(xi+.012, h0+.012, xo-.012, h1-.012, .025, 3)]
    B.loft(ME, [ring(o, fz-.01), ring(o, fz+.028), ring(inn, fz+.028), ring(inn, fz+.006)], True, False, col=(.70, .71, .72), angle=40, mirror=False)
    q = [(sg*(xi+.012), h0+.02), (sg*(xo-.012), h0+.02), (sg*(xo-.012), h1-.02), (sg*(xi+.012), h1-.02)]
    B.poly(DE, [(x, h, fz+.008) for x, h in q], [(0, 1, 2, 3)], uv=[[ku(0, 0), ku(1, 0), ku(1, 1), ku(0, 1)]], mirror=False, flip=sg < 0)
kidney(1); kidney(-1)
overlay(DE, rect(-.037, .684, .037, .758), FRONT, off=.004, step=.2, edge=.03, uv=lambda x, h: uvD('crest')((x+.037)/.074, (h-.684)/.074), mirror=False, fmin=1.6)
overlay(DE, rect(.19, .553, .30, .586), FRONT, off=.0065, step=.2, edge=.03, uv=lambda x, h: uvD('cs')((x-.19)/.11, (h-.553)/.033), mirror=False)
# bonnet shut lines: across the nose and along the tops of the wings
overlay(TR, strip([(x, .676-.012*(x/.76)**2) for x in np.linspace(-.76, .76, 17)], .005), FRONT, off=.002, step=.02, edge=.008, col=SL, mirror=False, fmin=1.85)
overlay(TR, strip([(.88, .752), (1.30, .757), (1.93, .762)], .005), TOP, off=.0012, step=.02, edge=.012, col=SL)
# ================================================================ front bumper
for x0, x1 in ((.74, .86), (.275, .47)):
    overlay(TR, rect(x0, .386, x1, .410), FRONT, off=.0035, step=.05, edge=.01, col=BLK, fmin=1.7)
overlay(TR, rect(1.70, .395, 2.02, .418), SIDE, off=.0035, step=.05, edge=.01, col=BLK, fmin=1.68)
overlay(DE, rect(.54, .332, .695, .382), FRONT, off=.004, step=.2, edge=.02, uv=box_uv(rect(.54, .332, .695, .382), 'indic'))
overlay(TR, outset(rect(.546, .20, .72, .30), .008), FRONT, off=.0025, holes=[rect(.546, .20, .72, .30)], step=.2, edge=.015, col=BLK)
overlay(DE, rect(.546, .20, .72, .30), FRONT, off=.0045, step=.2, edge=.02, uv=box_uv(rect(.546, .20, .72, .30), 'fogl'))
for h0, h1 in ((.235, .272), (.145, .19)):
    for x0, x1 in ((-.26, -.095), (-.083, .083), (.095, .26)):
        overlay(TR, rect(x0, h0, x1, h1), FRONT, off=.002, step=.2, edge=.015, col=DRK, mirror=False, fmin=1.7)
pu = uvD('plateF', 2); pf = float(front(np.array([0.]), np.array([.34]))[0])+.006
B.poly(DE, [(.255, .29, pf), (-.255, .29, pf), (-.255, .395, pf), (.255, .395, pf)], [(0, 1, 2, 3)], uv=[[pu(1, 0), pu(0, 0), pu(0, 1), pu(1, 1)]], mirror=False, flip=True)
B.box(TR, (0, .3425, pf-.004), (.53, .115, .006), .002, col=BLK, mirror=False)
# ================================================================ sides
for ln_ in ([(.66, .262), (.66, .55), (.655, HBL-.004)], [(-.488, .262), (-.51, .55), (-.527, HBL-.004)], [(.66, .262), (-.488, .262)]):
    overlay(TR, strip(ln_, .005), SIDE, off=.0012, step=.02, edge=.012, col=SL)
overlay(TR, rrect(-.47, .698, -.32, .726, .008), SIDE, off=.006, step=.05, edge=.01, col=BLK)                     # door handle
overlay(ME, circ(-.446, .645, .008, 10), SIDE, off=.004, step=.05, edge=.006, col=(.6, .6, .62))                 # lock
fl = circ(-1.62, .73, .055, 16)
overlay(TR, strip(fl+fl[:1], .004), SIDE, off=.0012, step=.02, edge=.01, col=SL, mirror=False)                  # fuel flap, left
# door mirrors: a body-colour housing on a black base at the sail
B.box(TR, (.79, .885, .50), (.08, .05, .10), .012, col=BLK)
mr = []
for x, f0, f1, h0, h1 in ((.81, .38, .47, .845, .94), (.85, .345, .475, .83, .955), (.90, .34, .47, .83, .958), (.935, .35, .46, .838, .95), (.945, .37, .44, .85, .935)):
    c = .025; mr.append([(x, h0+c, f1), (x, h1-c, f1), (x, h1, f1-.03), (x, h1, f0+.02), (x, h1-c*.6, f0), (x, h0+c*.6, f0), (x, h0, f0+.02), (x, h0, f1-.03)])
B.loft(PA, mr, True, True, angle=42)
B.poly(ME, [(.845, .845, .340), (.935, .845, .340), (.935, .945, .340), (.845, .945, .340)], [(0, 1, 2, 3)], col=(.70, .76, .82), flip=True)
# ================================================================ tail
tl = rrect(.32, .53, .795, .69, .012, 2)
overlay(TR, outset(tl, .008), REAR, off=.002, holes=[tl], step=.04, edge=.02, col=BLK)
overlay(TL, tl, REAR, off=.0035, step=.03, edge=.015, uv=lambda x, h: uvD('tail', 2)((x-.32)/.475, (h-.53)/.16))
ts = rect(-2.305, .545, -2.215, .70)                                                                              # the amber wrapping round the corner
overlay(TL, ts, SIDE, off=.0035, step=.03, edge=.012, uv=lambda f, h: uvD('tail', 2)(.93, (h-.545)/.155), fmax=-2.20)
overlay(DE, rect(.037, .72, -.037, .794), REAR, off=.004, step=.2, edge=.03, uv=lambda x, h: uvD('crest')((.037-x)/.074, (h-.72)/.074), mirror=False)
overlay(DE, rect(-.66, .685, -.51, .718), REAR, off=.004, step=.2, edge=.03, uv=lambda x, h: uvD('cs')((-.51-x)/.15, (h-.685)/.033), mirror=False)
overlay(TR, strip([(-.80, .70), (-.31, .70), (-.30, .672), (-.30, .49), (.30, .49), (.30, .672), (.31, .70), (.80, .70)], .005), REAR, off=.0012, step=.02, edge=.01, col=SL, mirror=False)   # boot lid
overlay(TR, strip([(-1.86, .745), (-1.88, .80), (-2.27, .80)], .005), SIDE, off=.0012, step=.02, edge=.01, col=SL, fmin=-2.35)
overlay(TR, rect(-.84, .360, .84, .384), REAR, off=.0035, step=.05, edge=.01, col=BLK, mirror=False, fmax=-2.15)
overlay(TR, rect(-2.33, .398, -1.62, .420), SIDE, off=.0035, step=.05, edge=.01, col=BLK, fmax=-1.6)
overlay(TR, rect(-.50, .19, -.38, .25), REAR, off=.002, step=.2, edge=.015, col=DRK, mirror=False)            # tow-hook cover
B.box(TR, (0, .645, float(rear(np.array([0.]), np.array([.645]))[0])-.003), (.05, .02, .01), .003, col=BLK, mirror=False)
pu = uvD('plateR', 2); pr = float(rear(np.array([0.]), np.array([.56]))[0])-.004
B.poly(DE, [(-.255, .50, pr), (.255, .50, pr), (.255, .61, pr), (-.255, .61, pr)], [(0, 1, 2, 3)], uv=[[pu(1, 0), pu(0, 0), pu(0, 1), pu(1, 1)]], mirror=False, flip=True)
for x in (.42, .495):                                  # twin tailpipes, left, under the bumper
    f0 = float(rear(np.array([x]), np.array([.25]))[0])+.08
    B.lathe(ME, [(.030, .10), (.033, -.02), (.036, -.026), (.033, -.032), (.028, -.028), (.028, .05)], (x, .155, f0), (0, 0, -1), 18, col=(.30, .29, .28), mirror=False, angle=50)
    B.lathe(TR, [(.028, -.012), (0, -.010)], (x, .155, f0), (0, 0, -1), 10, col=DRK, mirror=False)
# the boot wing: a blade on two fins
wing = [[(x, .925, -1.88), (x, .945, -1.93), (x, .968, -2.08), (x, 1.002, -2.29), (x, .992, -2.305), (x, .958, -2.20), (x, .935, -2.05), (x, .920, -1.90)] for x in np.linspace(-.725, .725, 9)]
B.loft(PA, wing, True, True, angle=45, mirror=False)
for sg in (1, -1):
    B.prism(PA, [(-1.89, .855), (-2.10, .852), (-2.27, .99), (-2.08, .965), (-1.92, .93)], sg*.71-.011, sg*.71+.011, .004, mirror=False)
# ================================================================ cabin: floor, bulkheads, dash, seats, driver (right-hand drive)
def sheet(q, col=INN, m=TR, mirror=True): B.poly(m, q, [(0, 1, 2, 3)], col=col, mirror=mirror, flip=False); B.poly(m, q, [(0, 1, 2, 3)], col=col, mirror=mirror, flip=True)
sheet([(.62, .30, .86), (-.62, .30, .86), (-.62, .30, -1.80), (.62, .30, -1.80)], mirror=False)
sheet([(.72, .30, .86), (-.72, .30, .86), (-.72, .84, .86), (.72, .84, .86)], mirror=False)
sheet([(.70, .885, -1.30), (-.70, .885, -1.30), (-.66, .885, -1.80), (.66, .885, -1.80)], col=(.02, .02, .022), mirror=False)    # parcel shelf
B.prism(TR, [(.84, .835), (.62, .895), (.48, .88), (.46, .80), (.58, .72), (.84, .74)], -.72, .72, .02, col=(.03, .03, .033), mirror=False)
u = uvD('gauge', 2); B.poly(DE, [(-.20, .82, .468), (-.52, .82, .468), (-.52, .878, .474), (-.20, .878, .474)], [(0, 1, 2, 3)], uv=[[u(0, 0), u(1, 0), u(1, 1), u(0, 1)]], mirror=False, flip=True)
SEAT, BOL = (.035, .036, .045), (.05, .05, .055)
def seat(x, f0=0.0, w=.22):
    B.prism(TR, [(f0+.20, .34), (f0+.20, .43), (f0-.14, .42), (f0-.20, .56), (f0-.30, .98), (f0-.34, 1.08), (f0-.40, 1.07), (f0-.37, .96), (f0-.28, .52), (f0-.22, .34)], x-w, x+w, .025, col=SEAT, mirror=False)
    for sgn in (-1, 1): B.prism(TR, [(f0-.17, .54), (f0-.26, .91), (f0-.34, .90), (f0-.27, .52)], x+sgn*(w-.02)-.025, x+sgn*(w-.02)+.025, .012, col=BOL, mirror=False)
seat(.37, -.04); seat(-.37, -.04)
B.prism(TR, [(-.85, .33), (-.85, .46), (-1.22, .46), (-1.32, .92), (-1.40, .92), (-1.34, .40)], -.68, .68, .03, col=SEAT, mirror=False)
SUIT, HEL = (.55, .04, .04), (.92, .92, .90)
DX, dz, df = -.37, -.04, -.04; W = (DX, .90, .36); wn = norm((0, .45, -1))
B.loft(TR, [[(DX+a*math.cos(t), h+dz, f+df+b*math.sin(t)) for t in np.linspace(0, 2*math.pi, 11)[:-1]] for h, f, a, b in ((.48, -.06, .165, .12), (.64, -.10, .155, .11), (.82, -.15, .185, .115), (.95, -.18, .195, .10), (1.02, -.19, .13, .085), (1.06, -.19, .060, .060))], True, True, col=SUIT, mirror=False, angle=70)
for sgn in (-1, 1):
    g = add(W, (sgn*.15, .02, 0)); B.tube(TR, [(DX+sgn*.175, .955+dz, -.17+df), (DX+sgn*.235, .80+dz, .06), g], [.056, .046, .036], 8, col=SUIT, mirror=False); B.box(TR, g, (.05, .07, .06), .018, col=BLK, mirror=False)
hc = (DX, 1.165+dz, -.17+df); B.loft(TR, [[add(hc, (.122*r*math.cos(t), y, .142*r*math.sin(t)+.006)) for t in np.linspace(0, 2*math.pi, 15)[:-1]] for y, r in ((-.125, .70), (-.10, .86), (-.04, 1.0), (.03, 1.0), (.085, .82), (.118, .50), (.132, .12))], True, True, col=HEL, mirror=False, angle=80)
B.loft(TR, [[add(hc, (.1235*r*math.cos(t), y, .1435*r*math.sin(t)+.008)) for t in np.linspace(.35, math.pi-.35, 9)] for y, r in ((-.045, 1.01), (0, 1.025), (.045, .985))], closed=False, col=(.006, .007, .010), mirror=False, angle=80, flip=True)
wu = (1, 0, 0); wv = cross(wn, wu); ringp = [add(W, add(mul(wu, .19*math.cos(t)), mul(wv, .19*math.sin(t)))) for t in np.linspace(0, 2*math.pi, 21)]; B.tube(TR, ringp, .014, 6, False, col=(.012, .012, .013), mirror=False)
B.tube(TR, [W, (DX, .80, .58)], .025, 6, col=BLK, mirror=False)

# ================================================================ wheels (front and rear alike; hub at the origin, outside = +x): 15 in cross-spoke
RT_, RIM, TW = .303, .1905, .205
def tyre(M):
    w = TW/2; prof = [(RIM-.004, w-.014), (RIM+.010, w-.004), (RIM+.035, w+.003), (RT_-.022, w), (RT_-.006, w-.014), (RT_, w-.036), (RT_, 0), (RT_, -w+.036), (RT_-.006, -w+.014), (RT_-.022, -w), (RIM-.004, -w+.014)]
    us, ut = uvD('side', 2), uvD('tread', 3); sid = {0: .0, 1: .10, 2: .42, 3: .84, 4: 1.0}; tv = [0, .12, .5, .88, 1]
    M.lathe(DE, prof[:5], (0, 0, 0), (1, 0, 0), 30, uv=lambda i, j, s: us(1-j/s, sid[i]), angle=60, mirror=False, flip=True)
    M.lathe(DE, prof[4:9], (0, 0, 0), (1, 0, 0), 30, uv=lambda i, j, s: ut(j/s, tv[i]), angle=60, mirror=False, flip=True)
    M.lathe(TR, prof[8:], (0, 0, 0), (1, 0, 0), 20, col=(.011, .011, .011), angle=60, mirror=False, flip=True)
def wheel(M):
    tyre(M)
    M.lathe(ME, [(RIM+.004, .088), (RIM+.008, .094), (RIM+.002, .099), (RIM-.008, .095), (RIM-.012, .080), (RIM-.014, .050), (RIM-.014, -.085), (RIM-.004, -.094)], (0, 0, 0), (1, 0, 0), 30, col=(.62, .62, .64), angle=50, mirror=False)
    M.lathe(ME, [(.050, -.030), (.140, -.030), (.140, -.050), (.050, -.050)], (0, 0, 0), (1, 0, 0), 30, col=(.36, .35, .34), angle=30, mirror=False, flip=True)
    M.lathe(TR, [(0, -.040), (RIM-.014, -.046)], (0, 0, 0), (1, 0, 0), 20, col=DRK, mirror=False, flip=True)
    mu = uvD('mesh'); RF = RIM-.008; prof = [(0, .080), (.040, .079), (.075, .072), (.12, .064), (RF, .058)]
    M.lathe(DE, prof, (0, 0, 0), (1, 0, 0), 30, uv=lambda i, j, s: mu(.5+.5*prof[i][0]/RF*math.cos(2*math.pi*j/s), .5+.5*prof[i][0]/RF*math.sin(2*math.pi*j/s)), angle=80, mirror=False, flip=True)
WF = Model(); wheel(WF)
def caliper(sg):
    M = Model(); ring = lambda r, x: [(x, r*math.cos(a), r*math.sin(a)) for a in np.linspace(math.pi*.62, math.pi*1.18, 9)]
    xo = -.030*sg; M.loft(TR, [ring(.100, xo-.020*sg), ring(.100, xo+.020*sg), ring(.150, xo+.020*sg), ring(.150, xo-.020*sg)], True, True, col=(.10, .10, .11), angle=40, mirror=False); return M
CL, CR = caliper(1), caliper(-1)

# ================================================================ finish: ambient occlusion, road dirt, textures, file
def place(M, x, f, yaw):
    W_ = Model()
    for k, p in M.parts.items(): q = W_.part(k); s = -1 if yaw else 1; q.v = [(v[0]*s+x, v[1]+HUB, v[2]*s+f) for v in p.v]; q.t = p.t; q.n = p.n; q.c = p.c
    return W_
for k, v in B.parts.items(): print(f'  {k:18s} {len(v.t):6d}')
body, wt = B.tris(), WF.tris()*4+CL.tris()*4; print(f'TRIANGLES body {body} + wheels {wt} = {body+wt}   {time.time()-T0:.1f}s')
assert body+wt < 30000
if not QUICK:
    bake_ao([B], [B]+[place(WF, s*TX_, f, s < 0) for f in (AX, -AX) for s in (1, -1)], rays=48, dist=.75, floor=.12, gain=1.0, skip=(GL, HL, TL)); bake_ao([WF], [WF], rays=32, dist=.12, floor=.15, ground=False)
    print(f'AO {time.time()-T0:.1f}s')
P = B.parts[PA]
for i, v in enumerate(P.v):                            # road dirt low down
    m = .35*float(ss((.45-v[1])/.30)); c = P.c[i]; P.c[i] = (c[0]*(1-m)+c[0]*.62*m, c[1]*(1-m)+c[1]*.56*m, c[2]*(1-m)+c[2]*.45*m)
dt = TX.detail_textures(); print(f'textures {time.time()-T0:.1f}s', [len(x)//1024 for x in dt], 'KB')
imgs = [(n, b, 'image/webp') for n, b in zip(('detail', 'detail_n', 'detail_orm'), dt)]; tx = lambda i: {'index': i}
pbr = lambda c=(1, 1, 1, 1), r=1.0, m=0.0, **k: {'pbrMetallicRoughness': {'baseColorFactor': list(c), 'roughnessFactor': r, 'metallicFactor': m, **k}}
mats = {PA: pbr((.74, .018, .014, 1), .20, .25), DE: {**pbr(m=1.0, baseColorTexture=tx(0), metallicRoughnessTexture=tx(2)), 'normalTexture': tx(1), 'alphaMode': 'MASK', 'alphaCutoff': .45},
        TR: pbr(r=.5), ME: pbr(r=.30, m=.85), GL: {**pbr((.025, .035, .042, .50), .04), 'alphaMode': 'BLEND'},
        HL: {**pbr(r=.08, baseColorTexture=tx(0)), 'normalTexture': tx(1), 'emissiveFactor': [.25, .25, .25], 'emissiveTexture': tx(0)},
        TL: {**pbr(r=.12, baseColorTexture=tx(0)), 'normalTexture': tx(1), 'emissiveFactor': [1, .04, .03], 'emissiveTexture': tx(0)}}
nodes = [{'name': 'Halden_Body', 'model': B}]+[{'name': f'Halden_Wheel_{n}', 't': (s*TX_, HUB, f), 'children': [{'name': f'Halden_Rim_{n}', 'model': WF, 'yaw': 0 if s > 0 else math.pi}]} for n, s, f in (('FL', 1, AX), ('FR', -1, AX), ('RL', 1, -AX), ('RR', -1, -AX))]
nodes += [{'name': f'Halden_Caliper_{n}', 't': (s*TX_, HUB, f), 'model': CL if s > 0 else CR} for n, s, f in (('FL', 1, AX), ('FR', -1, AX), ('RL', 1, -AX), ('RR', -1, -AX))]
os.makedirs(os.path.dirname(OUT), exist_ok=True); write_glb(OUT, nodes, mats, imgs); print('wrote', os.path.normpath(OUT), os.path.getsize(OUT)//1024, 'KB', f'{time.time()-T0:.1f}s')

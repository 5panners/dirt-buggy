"""The Pepper ST, Dirt Buggy's front-wheel-drive hot hatch (three-door, 1.5 turbo triple), -> assets/models/hatch.glb

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/hatch/build_hatch.py [-- --quick]

How it's made: the whole body shell is one signed-distance field (the height of bonnet, screen, roof and tailgate; the width,
with the tumblehome and a ledge under the windows; the nose and tail faces; the wheel arches), meshed by OpenVDB, decimated,
and its vertices put back on the field with the field's own normals, so it shades smoothly everywhere. Everything else (glass,
lamps, grille, trim, lettering) is a flat outline projected onto that field along a view direction.

Axes are the game's: x = car's left, h = height, f = forward; metres, ground at h 0, f 0 midway between the axles."""
import sys, os, math, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, '..', 'delta'))
sys.dont_write_bytecode = True
from kit import *
import numpy as np
import bpy, openvdb
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
OUT = os.path.join(HERE, '..', '..', 'assets', 'models', 'hatch.glb'); T0 = time.time(); QUICK = '--quick' in sys.argv

PA, DE, TR, ME, GL, HL, TL = ('Hatch_Paint', 'Hatch_Detail', 'Hatch_Trim', 'Hatch_Metal', 'Hatch_Glass', 'Hatch_Headlight', 'Hatch_Taillight')
BLK, RUB, DRK, GREY = (.016, .016, .017), (.010, .010, .011), (.004, .004, .004), (.05, .05, .053)
AX, HUB, RA = 1.2465, .311, .372                       # axle from centre, wheel centre height (= tyre radius), arch radius
TX_ = .745                                             # wheel centre from the middle (track 1.49)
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

# centre-line height: nose, bonnet, the raked screen, roof, the tailgate glass falling away
C = VP([-2.00, -1.92, -1.86, -1.80, -1.70, -1.60, -1.50, -1.40, -1.28, -1.00, -.60, -.20, .00, .12, .22, .40, .60, .80, .98, 1.08, 1.14, 1.25, 1.50, 1.70, 1.85, 1.96, 2.04, 2.10],
       [.80, .93, 1.00, 1.07, 1.17, 1.265, 1.335, 1.385, 1.42, 1.452, 1.465, 1.462, 1.450, 1.424, 1.39, 1.31, 1.222, 1.132, 1.05, 1.006, .995, .985, .935, .875, .80, .73, .67, .62])
CA = VP([-1.9, -1.4, -1.0, .1, .5, 1.0, 1.3, 2.0], [.07, .065, .062, .062, .075, .085, .07, .07])   # how far the crown falls to the edge
CW = VP([-1.9, -1.4, -.5, .1, .6, 1.0, 1.4, 2.0], [.60, .62, .64, .64, .70, .78, .82, .80])         # ... over this half width
def top(F, X): return C(F)-CA(F)*np.minimum(np.abs(X)/CW(F), 1.5)**2.3
# half width: plan shape, tumblehome low down, a ledge under the windows, the glasshouse leaning in
WP = VP([-1.99, -1.94, -1.84, -1.60, -.5, .8, 1.55, 1.82, 1.97, 2.08], [.71, .795, .84, .862, .867, .867, .86, .835, .76, .62])
GL_ = VP([.14, .20, .26, .32, .42, .55, .70, .85, .95, 1.05], [.80, .875, .935, .968, .990, 1.0, 1.0, .987, .970, .954])
HB = VP([1.15, 1.07, .80, .50, .12, -.20, -.42, -.56, -.80, -1.05, -1.20, -1.32, -1.42, -1.55, -1.70, -1.95], [.885, .90, .937, .969, .996, 1.018, 1.04, 1.048, 1.082, 1.13, 1.19, 1.25, 1.21, 1.11, 1.045, 1.035])   # beltline (bottom of the windows)
HC = VP([2.0, 1.6, 1.0, 0, -1.0, -1.5, -1.95], [.80, .85, .875, .895, .935, .97, .96])                       # the shoulder crease
HLN = VP([1.15, .80, .0, -.60, -1.0, -1.4, -1.7, -1.95], [.885, .935, .99, 1.02, 1.025, 1.04, 1.06, 1.065])     # where the glasshouse starts to lean in
def width(F, H):
    hb = HB(F); u = H-np.minimum(hb, HLN(F)); rq = ss((-F-1.30)/.40); k = .018+.035*rq      # rq: the rear quarter, where the pillar flows smoothly into the lamps
    w = WP(F)*GL_(H)-.022*(1-rq)*ss((H-hb+.004)/.022)-.60*spv(u, k)-.25*spv(u, k)**2
    w += .007*np.exp(-((H-HC(F))/.009)**2)*ss((hb-.02-H)/.03)
    for c in (AX, -AX):                                # arch flares
        r = np.hypot(F-c, H-HUB); w += .016*np.exp(-((r-RA-.032)/.034)**2)*ss((.92-H)/.12)
    return w
# the nose: centre-line profile, corners swept back in plan, the grille sunk into it
FC = VP([.14, .19, .26, .36, .50, .60, .66, .70, .74, .78], [1.96, 2.035, 2.075, 2.095, 2.10, 2.09, 2.07, 2.045, 2.0, 1.93])
FR = VP([.15, .40, .62, .80], [.48, .55, .57, .60])
GU = ([.505, .54, .58, .62, .655, .672, .685], [.38, .445, .47, .47, .42, .33, .10])      # upper grille half width by height
def grille_mask(X, H):
    up = ss((np.interp(H, *GU)-np.abs(X))/.035)*ss((.68-H)/.035)*ss((H-.513)/.035)
    lo = ss((np.interp(H, [.23, .30, .39], [.40, .47, .40])-np.abs(X))/.035)*ss((.388-H)/.035)*ss((H-.235)/.035)
    return np.maximum(up, lo)
def front(X, H): return FC(H)-FR(H)*(np.abs(X)/.87)**2.6-.008*grille_mask(X, H)
RC = VP([.18, .24, .33, .55, .66, .90, 1.0, 1.08], [-1.89, -1.95, -1.975, -1.974, -1.948, -1.92, -1.885, -1.82])
def rear(X, H): return RC(H)+.10*(np.abs(X)/.87)**2+.16*(np.abs(X)/.87)**6
BOT = VP([-2.0, -1.80, -1.60, -1.40, 1.6, 2.1], [.31, .28, .22, .19, .19, .165])
def nrm2(fn, a, b, e=1e-3):
    fa = (fn(a+e, b)-fn(a-e, b))/(2*e); fb = (fn(a, b+e)-fn(a, b-e))/(2*e); return np.sqrt(1+fa*fa+fb*fb)
def sdf(X, H, F):
    dt = (H-top(F, X))/nrm2(top, F, X); ds = (np.abs(X)-width(F, H))/nrm2(width, F, H)
    df = (F-front(X, H))/nrm2(front, X, H); dr = (rear(X, H)-F)/nrm2(rear, X, H); db = BOT(F)-H
    d = smax(dt, ds, .075); d = smax(d, df, .085); d = smax(d, dr, .04); d = smax(d, db, .035)
    for c in (AX, -AX):
        r = np.hypot(F-c, H-HUB); d = smax(d, -np.maximum(r-RA, .60-np.abs(X)), .014)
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
hb = lambda f: float(HB(f))


# ================================================================ windows (side: (f, h); screen and rear glass: (f, x) from above)
G1 = [(1.03, hb(1.03)+.006), (-.42, hb(-.42)+.006), (-.42, 1.372), (-.05, 1.365), (.15, 1.325), (.55, 1.155), (.88, 1.005)]   # door glass, with the fixed pane at the front
QD = [(-.555, 1.40), (-.80, 1.39), (-1.0, 1.372), (-1.20, 1.34), (-1.30, 1.313), (-1.345, 1.285), (-1.30, 1.245), (-1.20, 1.19), (-1.05, 1.133), (-.80, 1.085), (-.555, 1.05)]
G2 = None                                                                                              # quarter glass: inside its black surround QD, set below
WS = fullp([(1.11, 0), (1.10, .30), (1.075, .52), (1.04, .655), (.20, .575), (.195, .30), (.19, 0)])
RG = fullp([(-1.42, 0), (-1.42, .44), (-1.47, .51), (-1.72, .56), (-1.78, .50), (-1.80, 0)])

G2 = outset(QD, -.02)

# ================================================================ mesh the shell, cut the windows, decimate
D = .010 if QUICK else .0075
nx = round(.95/D); xs = np.arange(-nx, nx+1)*D; hs = np.arange(.10, 1.56, D); fs = np.arange(-2.08, 2.22, D)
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
dm = ob.modifiers.new('d', 'DECIMATE'); n_tri = sum(len(f)-2 for f in faces); dm.ratio = min(1, (8000 if QUICK else 10000)/n_tri); dm.use_symmetry = True; dm.symmetry_axis = 'X'
m2 = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); m2.calc_loop_triangles()
SV = np.array([v.co[:] for v in m2.vertices], float); ST = np.array([t.vertices[:] for t in m2.loop_triangles], int)
def compact(SV, ST): used = np.unique(ST); remap = np.full(len(SV), -1); remap[used] = np.arange(len(used)); return SV[used], remap[ST]
SV, ST = compact(SV, ST)
dm.ratio = min(1, 2000/n_tri); m3 = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); m3.calc_loop_triangles()      # a coarse copy for the cabin lining
LV, LT = compact(np.array([v.co[:] for v in m3.vertices], float), np.array([t.vertices[:] for t in m3.loop_triangles], int))
for _ in range(2): g = grad(LV); LV -= (sdf(*LV.T)/np.maximum(1e-9, (g*g).sum(1)))[:, None]*g
for _ in range(3): g = grad(SV); SV -= (sdf(*SV.T)/np.maximum(1e-9, (g*g).sum(1)))[:, None]*g      # back onto the surface
ST = ST[~window_faces(ST, SV)]; SV, ST = compact(SV, ST)                 # decimation nudges the window edges: cut again
SN = unit(grad(SV)); print(f'shell {len(SV)} verts {len(ST)} tris  {time.time()-T0:.1f}s')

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
def overlay(m, poly, vw, off=.002, holes=(), step=.03, edge=None, uv=None, col=(1, 1, 1), mirror=True, M=None, fmin=None):
    """a flat outline laid on the body along a view, lifted `off` off it (only where it lands ahead of fmin, if given)"""
    V2, T = tri2d(poly, holes, step, edge); O, Dv = vw(V2[:, 0], V2[:, 1]); P = march(O, Dv); ok = ~np.isnan(P[:, 0])
    if fmin is not None: ok &= np.nan_to_num(P[:, 2], nan=-9) > fmin
    N = np.tile(np.array([0., 1., 0.]), (len(P), 1)); N[ok] = unit(grad(P[ok])); P[ok] += N[ok]*off
    verts = [(tuple(P[i]) if ok[i] else (0, 0, 0), tuple(N[i]), uv(*V2[i]) if uv else (0, 0), col) for i in range(len(V2))]
    (M or B).emit(m, verts, [t for t in T if ok[list(t)].all()], mirror)
def on(pts2, vw, off=0.0):
    """points on the surface (lifted by off) and their normals"""
    A = np.array(pts2, float); O, Dv = vw(A[:, 0], A[:, 1]); P = march(O, Dv); N = unit(grad(P)); return P+N*off, N
def angled(pts_xh, k, kind='front'):
    """an outline drawn as seen square on (x, h), re-expressed in the view turned by k, so it wraps round a corner evenly"""
    P, _ = on(pts_xh, view(kind)); assert not np.isnan(P).any(), ('outline point off the body', [p for p, q in zip(pts_xh, P) if np.isnan(q[0])])
    c, s = math.cos(k), math.sin(k); return [(p[0]*c-p[2]*s, p[1]) for p in P]
def bbox_uv(poly, name, flipu=False):
    a0, a1 = min(p[0] for p in poly), max(p[0] for p in poly); b0, b1 = min(p[1] for p in poly), max(p[1] for p in poly); u = uvD(name, 2)
    return lambda a, b: u((a1-a)/(a1-a0) if flipu else (a-a0)/(a1-a0), (b-b0)/(b1-b0))
from hatch_tex import uvD
import hatch_tex as TX

# ================================================================ the shell into the model, and the cabin lining
cen = SV[ST].mean(1); well = (np.hypot(cen[:, 2]-np.sign(cen[:, 2])*AX, cen[:, 1]-HUB) < RA+.012) & (np.abs(cen[:, 0]) < .86)
for mat, sel, col in ((PA, ~well, (1, 1, 1)), (TR, well, DRK)):
    B.emit(mat, [(tuple(p), tuple(n), (0, 0), col) for p, n in zip(SV, SN)], [tuple(t) for t in ST[sel]], False)
lc = LV[LT].mean(1); cab = (lc[:, 2] > -1.84) & (lc[:, 2] < 1.02) & (lc[:, 1] > .62); LN = unit(grad(LV))
INN = (.035, .035, .038)
B.emit(TR, [(tuple(p-n*.012), tuple(-n), (0, 0), INN) for p, n in zip(LV, LN)], [tuple(t) for t in LT[cab]], False)

# ================================================================ glass, seals, pillars
SIDE, SIDER, TOP, FRONT, REAR = view('side'), view('sideR'), view('top'), view('front'), view('rear')
for g in (G1, G2):
    overlay(GL, outset(g, .010), SIDE, off=-.005, step=.08, edge=.04)
    overlay(TR, outset(g, .020), SIDE, off=.003, holes=[outset(g, -.008)], step=.07, edge=.025, col=BLK)
overlay(TR, [(-.415, hb(-.415)), (-.56, hb(-.56)), (-.56, 1.40), (-.415, 1.392)], SIDE, off=.0035, step=.06, edge=.03, col=BLK)      # B-pillar
overlay(TR, strip([(.62, hb(.62)), (.585, 1.14)], .022), SIDE, off=.004, step=.03, edge=.015, col=BLK)                              # the fixed pane's divider
for g in (WS, RG):
    overlay(GL, outset(g, .012), TOP, off=-.005, step=.10, edge=.05, mirror=False)
    overlay(TR, outset(g, .022), TOP, off=.003, holes=[outset(g, -.010)], step=.07, edge=.025, col=BLK, mirror=False)
for w_ in ([(1.075, -.64), (1.035, -.06)], [(1.07, .0), (1.04, .56)]):                                                              # wipers
    overlay(TR, strip(w_, .018), TOP, off=.006, step=.04, edge=.02, col=BLK, mirror=False)

def angledm(pts, k):
    """an outline given as points seen square on from the front/rear/side, ('F'|'R'|'S', a, b), re-expressed in the view turned by k"""
    vw = {'F': FRONT, 'R': REAR, 'S': SIDE}; out = []
    for kind, a, b in pts:
        P, _ = on([(a, b)], vw[kind]); assert not np.isnan(P).any(), ('outline point off the body', kind, a, b); P = P[0]
        out.append((P[0]*math.cos(k)-P[2]*math.sin(k), P[1]))
    return out
# ================================================================ nose
HLK = .70
hlamp = angledm([('F', .525, .705), ('F', .575, .76), ('F', .645, .805), ('F', .725, .838), ('F', .79, .852), ('S', 1.44, .846), ('S', 1.40, .848), ('S', 1.43, .80), ('S', 1.53, .745), ('F', .76, .682), ('F', .66, .668), ('F', .58, .673)], HLK)
HV = view('front', HLK)
overlay(TR, outset(hlamp, .017), HV, off=.0015, holes=[outset(hlamp, .007)], step=.05, edge=.02, col=BLK)
overlay(ME, outset(hlamp, .0075), HV, off=.0025, holes=[hlamp], step=.05, edge=.012, col=(.75, .76, .78))     # chrome surround
overlay(HL, hlamp, HV, off=.0035, step=.03, edge=.015, uv=bbox_uv(hlamp, 'head'))
drl = [(p[0], p[1]-.012) for p in hlamp[1:6]]
overlay(HL, strip(drl, .006), HV, off=.0045, step=.03, edge=.01, uv=lambda a, b: uvD('white', 8)(.5, .5))        # the daytime-running light
grl = full([(0, .678), (.20, .675), (.34, .666), (.42, .648), (.465, .612), (.465, .575), (.44, .550), (.37, .533), (.28, .524), (.12, .515), (0, .513)])
overlay(DE, grl, FRONT, off=.0075, step=.025, edge=.010, uv=lambda x, h: uvD('honey')((x+.52)/1.04, (h-.30)/.48), mirror=False)
overlay(TR, outset(grl, .012), FRONT, off=.006, holes=[outset(grl, -.004)], step=.05, edge=.008, col=BLK, mirror=False)
rect = lambda x0, h0, x1, h1: [(x0, h0), (x1, h0), (x1, h1), (x0, h1)]
overlay(DE, rect(.07, .692, -.07, .734), FRONT, off=.005, step=.2, edge=.03, uv=lambda x, h: uvD('crest')((x+.07)/.14, (h-.692)/.042), mirror=False)
overlay(DE, rect(.42, .545, .32, .583), FRONT, off=.0045, step=.2, edge=.03, uv=lambda x, h: uvD('st')((x-.32)/.10, (h-.545)/.038), mirror=False)
# the lower black: a wide intake, corner housings with fog lamps and slats
low = full([(0, .388), (.40, .388), (.455, .43), (.50, .475), (.66, .484), (.78, .464), (.835, .40), (.835, .30), (.79, .255), (.62, .232), (.30, .226), (0, .226)])
overlay(TR, low, FRONT, off=.003, step=.04, edge=.012, col=BLK, mirror=False, fmin=1.62)
lgr = full([(0, .374), (.385, .374), (.46, .30), (.43, .262), (0, .256)])
overlay(DE, lgr, FRONT, off=.0045, step=.03, edge=.012, uv=lambda x, h: uvD('honey')((x+.5)/1.0, (h-.24)/.38), mirror=False)
fog = [(.665+.065*math.cos(a)-.012*math.sin(a), .352+.026*math.sin(a)) for a in np.linspace(0, 2*math.pi, 15)[:-1]]
overlay(ME, fog, FRONT, off=.0035, step=.1, edge=.015, col=(.62, .57, .44))
for i in range(3):
    overlay(TR, strip([(.56+.02*i, .452-.020*i), (.77, .44-.020*i)], .008), FRONT, off=.0030, step=.05, edge=.015, col=(.06, .06, .065))
lip0, ln = on([(x, .212) for x in np.linspace(-.72, .72, 17)], FRONT); assert not np.isnan(lip0).any()          # a body-colour lip under it all
B.loft(PA, [[tuple(p+np.array([0, .006, 0])), tuple(p+np.array([0, .006, 0])+np.array([n[0], 0, n[2]])*.030), tuple(p+np.array([0, -.008, 0])+np.array([n[0], 0, n[2]])*.034), tuple(p+np.array([0, -.008, 0]))] for p, n in zip(lip0, ln)], closed=True, caps=True, mirror=False, angle=40)
SL = (.02, .02, .022)
overlay(TR, strip([(-.545, .742)]+[(x, .782-.03*(x/.45)**2) for x in np.linspace(-.45, .45, 13)]+[(.545, .742)], .005), FRONT, off=.002, step=.02, edge=.008, col=SL, mirror=False)   # bonnet
overlay(TR, strip([(1.10, .925), (1.25, .895), (1.41, .876)], .005), SIDE, off=.0008, step=.02, edge=.012, col=SL)
# ================================================================ sides
for ln_ in ([(.84, .30), (.85, .50), (.845, .72), (.80, hb(.80)-.004)], [(-.52, .30), (-.525, .60), (-.52, hb(-.52)-.003)], [(.84, .30), (-.52, .30)]):
    overlay(TR, strip(ln_, .005), SIDE, off=.0008, step=.02, edge=.012, col=SL)
hd = [(-.44+.25*(.5+.5*math.cos(a)), .90+.024*math.sin(a)) for a in np.linspace(0, 2*math.pi, 17)[:-1]]
overlay(TR, hd, SIDE, off=.001, step=.05, edge=.012, col=(.03, .03, .032))                                     # handle recess
overlay(PA, [(-.43, .893), (-.21, .896), (-.205, .912), (-.43, .912)], SIDE, off=.007, step=.05, edge=.015)       # the pull
cap = [(-1.30+.055*math.cos(a), .885+.055*math.sin(a)) for a in np.linspace(0, 2*math.pi, 25)[:-1]]
overlay(TR, strip(cap+cap[:1], .004), SIDE, off=.0008, step=.02, edge=.01, col=SL, mirror=False)                # fuel flap, left
# door mirrors: a body-colour housing on a black arm at the front corner of the door
mb, _ = on([(.70, .925)], SIDE); mb = mb[0]
B.box(TR, (mb[0]+.05, .925, .69), (.12, .04, .08), .01, col=BLK)
mr = []
for x, f0, f1, h0, h1 in ((.86, .60, .70, .925, 1.0), (.90, .55, .72, .902, 1.032), (.96, .54, .718, .898, 1.04), (1.005, .56, .70, .915, 1.025), (1.02, .60, .67, .94, 1.0)):
    c = .03; mr.append([(x, h0+c, f1), (x, h1-c, f1-.010), (x, h1, f1-.04), (x, h1, f0+.02), (x, h1-c*.6, f0), (x, h0+c*.6, f0), (x, h0, f0+.02), (x, h0, f1-.03)])
B.loft(PA, mr, True, True, angle=42)
B.poly(ME, [(.905, .915, .548), (1.005, .915, .548), (1.005, 1.025, .548), (.905, 1.025, .548)], [(0, 1, 2, 3)], col=(.70, .76, .82), flip=True)
# ================================================================ tail
TLK = -.75
tlamp = angledm([('R', .31, .965), ('R', .42, 1.01), ('R', .56, 1.04), ('S', -1.72, 1.055), ('S', -1.60, 1.035), ('S', -1.50, 1.0), ('S', -1.58, .95), ('S', -1.68, .915), ('R', .62, .905), ('R', .47, .918)], TLK)
TV = view('rear', TLK)
overlay(TR, outset(tlamp, .008), TV, off=.002, holes=[tlamp], step=.04, edge=.02, col=BLK)
overlay(TL, tlamp, TV, off=.0035, step=.03, edge=.015, uv=bbox_uv(tlamp, 'tail'))
overlay(DE, rect(-.055, 1.02, .055, 1.062), REAR, off=.005, step=.2, edge=.03, uv=lambda x, h: uvD('crest')((.055-x)/.11, (h-1.02)/.042), mirror=False)
overlay(ME, rect(-.11, .958, .11, .970), REAR, off=.004, step=.2, edge=.03, col=(.75, .76, .78), mirror=False)
overlay(DE, rect(-.53, .80, -.43, .84), REAR, off=.005, step=.2, edge=.03, uv=lambda x, h: uvD('st')((-.43-x)/.10, (h-.80)/.040), mirror=False)
# the tailgate, narrower at the bottom
overlay(TR, strip([(-.585, 1.0), (-.56, .88), (-.50, .77), (-.42, .71), (.42, .71), (.50, .77), (.56, .88), (.585, 1.0)], .005), REAR, off=.0008, step=.02, edge=.012, col=SL, mirror=False)
df_ = angledm([('R', 0, .315), ('R', .60, .315), ('R', .70, .312), ('R', .74, .34), ('R', .62, .398), ('R', 0, .408)], -.25)
overlay(TR, df_, view('rear', -.25), off=.003, step=.04, edge=.012, col=BLK)
bl_ = full([(0, .338), (.52, .338), (.56, .36), (.50, .388), (0, .388)])
overlay(PA, bl_, REAR, off=.0055, step=.05, edge=.015, mirror=False)                                          # body-colour diffuser blade
for x in (.16, -.16):
    p, n = on([(x, .345)], REAR); p = p[0]; B.box(PA, (x, .345, p[2]-.006), (.012, .055, .05), .003, mirror=False)
for x in (-.30, -.40):                                 # twin tailpipes, right
    p, n = on([(x, .356)], REAR); p = p[0]
    B.lathe(ME, [(.036, -.05), (.039, .028), (.042, .034), (.039, .040), (.034, .036), (.034, -.01)], (x, .356, p[2]), (0, 0, -1), 20, col=(.30, .29, .28), mirror=False, angle=50)
    B.lathe(TR, [(.034, .020), (0, .018)], (x, .356, p[2]), (0, 0, -1), 12, col=DRK, mirror=False)
rf = angledm([('R', .70, .505), ('R', .742, .50), ('R', .775, .608), ('R', .735, .615)], -.45)
overlay(TR, rf, view('rear', -.45), off=.002, step=.05, edge=.02, col=(.75, .04, .03))
# roof spoiler: a blade off the back of the roof, overhanging the glass
def roofh(f, x): return float(top(np.array([f]), np.array([x]))[0])
blade = []
for x in np.linspace(-.58, .58, 13):
    r_ = lambda f: roofh(f, x); dr = roofh(-1.30, 0)-roofh(-1.30, x)
    blade.append([(x, r_(-1.22)-.012, -1.22), (x, r_(-1.30)+.008, -1.30), (x, 1.398-dr, -1.50), (x, 1.372-dr, -1.66), (x, 1.355-dr, -1.65), (x, 1.333-dr, -1.57), (x, r_(-1.42)-.01, -1.42)])
B.loft(PA, blade, True, True, angle=45, mirror=False)
B.box(TL, (0, 1.349, -1.635), (.36, .012, .018), .003, mirror=False)        # third brake light
B.box(TR, (0, 1.349, -1.631), (.42, .020, .016), .003, col=BLK, mirror=False)
# aerial
ap, an = on([(-1.10, 0)], TOP); ap = ap[0]
B.lathe(TR, [(.016, -.01), (.014, .02), (0, .03)], tuple(ap), (0, 1, 0), 8, col=BLK, mirror=False)
B.tube(TR, [tuple(ap+np.array([0, .02, 0])), (0, 1.595, -1.20)], [.0045, .0022], 5, col=BLK, mirror=False)
# rear wiper
wp, wn = on([(-1.77, 0)], TOP, .012); wp = wp[0]; wt, _ = on([(-1.62, .30)], TOP, .010); wt = wt[0]
B.lathe(TR, [(.018, -.01), (.016, .012), (0, .018)], tuple(wp), tuple(wn[0]), 10, col=BLK, mirror=False); B.tube(TR, [tuple(wp), tuple((wp+wt)/2+wn[0]*.01), tuple(wt)], [.007, .005, .004], 5, col=BLK, mirror=False)
# ================================================================ cabin: floor, bulkheads, dash, seats, driver (right-hand drive)
def sheet(q, col=INN, m=TR, mirror=True): B.poly(m, q, [(0, 1, 2, 3)], col=col, mirror=mirror, flip=False); B.poly(m, q, [(0, 1, 2, 3)], col=col, mirror=mirror, flip=True)
sheet([(.60, .33, .93), (-.60, .33, .93), (-.60, .33, -1.78), (.60, .33, -1.78)], mirror=False)
sheet([(.70, .33, .93), (-.70, .33, .93), (-.70, .88, .93), (.70, .88, .93)], mirror=False)
sheet([(.68, 1.035, -1.36), (-.68, 1.035, -1.36), (-.56, 1.035, -1.78), (.56, 1.035, -1.78)], col=(.02, .02, .022), mirror=False)    # parcel shelf
B.prism(TR, [(.90, .925), (.62, .975), (.50, .95), (.48, .86), (.60, .78), (.90, .80)], -.70, .70, .02, col=(.03, .03, .033), mirror=False)
u = uvD('gauge', 2); B.poly(DE, [(-.20, .905, .498), (-.52, .905, .498), (-.52, .975, .506), (-.20, .975, .506)], [(0, 1, 2, 3)], uv=[[u(0, 0), u(1, 0), u(1, 1), u(0, 1)]], mirror=False, flip=True)
SEAT, BOL = (.035, .036, .045), (.55, .03, .03)
def seat(x, f0=0.0, w=.21):
    B.prism(TR, [(f0+.20, .36), (f0+.20, .45), (f0-.14, .44), (f0-.20, .58), (f0-.30, 1.02), (f0-.34, 1.12), (f0-.40, 1.11), (f0-.37, 1.00), (f0-.28, .54), (f0-.22, .36)], x-w, x+w, .025, col=SEAT, mirror=False)
    for sgn in (-1, 1): B.prism(TR, [(f0-.17, .56), (f0-.26, .95), (f0-.34, .94), (f0-.27, .54)], x+sgn*(w-.02)-.025, x+sgn*(w-.02)+.025, .012, col=BOL, mirror=False)
seat(.36); seat(-.36)
B.prism(TR, [(-.95, .36), (-.95, .48), (-1.30, .48), (-1.38, .95), (-1.45, .95), (-1.40, .42)], -.66, .66, .03, col=SEAT, mirror=False)
SUIT, HEL = (.55, .04, .04), (.92, .92, .90)
DX = -.36; W = (DX, .935, .43); wn = norm((0, .45, -1))
B.loft(TR, [[(DX+a*math.cos(t), h, f+b*math.sin(t)) for t in np.linspace(0, 2*math.pi, 11)[:-1]] for h, f, a, b in ((.48, -.06, .165, .12), (.64, -.10, .155, .11), (.82, -.15, .185, .115), (.95, -.18, .195, .10), (1.02, -.19, .13, .085), (1.06, -.19, .060, .060))], True, True, col=SUIT, mirror=False, angle=70)
for sgn in (-1, 1):
    g = add(W, (sgn*.15, .02, 0)); B.tube(TR, [(DX+sgn*.175, .955, -.17), (DX+sgn*.235, .80, .08), g], [.056, .046, .036], 8, col=SUIT, mirror=False); B.box(TR, g, (.05, .07, .06), .018, col=BLK, mirror=False)
hc = (DX, 1.165, -.17); B.loft(TR, [[add(hc, (.122*r*math.cos(t), y, .142*r*math.sin(t)+.006)) for t in np.linspace(0, 2*math.pi, 15)[:-1]] for y, r in ((-.125, .70), (-.10, .86), (-.04, 1.0), (.03, 1.0), (.085, .82), (.118, .50), (.132, .12))], True, True, col=HEL, mirror=False, angle=80)
B.loft(TR, [[add(hc, (.1235*r*math.cos(t), y, .1435*r*math.sin(t)+.008)) for t in np.linspace(.35, math.pi-.35, 9)] for y, r in ((-.045, 1.01), (0, 1.025), (.045, .985))], closed=False, col=(.006, .007, .010), mirror=False, angle=80, flip=True)
wu = (1, 0, 0); wv = cross(wn, wu); ringp = [add(W, add(mul(wu, .18*math.cos(t)), mul(wv, .18*math.sin(t)))) for t in np.linspace(0, 2*math.pi, 21)]; B.tube(TR, ringp, .014, 6, False, col=(.012, .012, .013), mirror=False)
B.tube(TR, [W, (DX, .86, .62)], .025, 6, col=BLK, mirror=False)

# ================================================================ wheels (front and rear alike; hub at the origin, outside = +x)
RT_, RIM, TW = .311, .232, .205
def tyre(M):
    w = TW/2; prof = [(RIM-.004, w-.014), (RIM+.010, w-.004), (RIM+.035, w+.003), (RT_-.022, w), (RT_-.006, w-.014), (RT_, w-.036), (RT_, 0), (RT_, -w+.036), (RT_-.006, -w+.014), (RT_-.022, -w), (RIM-.004, -w+.014)]
    us, ut = uvD('side', 2), uvD('tread', 3); sid = {0: .0, 1: .10, 2: .42, 3: .84, 4: 1.0}; tv = [0, .12, .5, .88, 1]
    M.lathe(DE, prof[:5], (0, 0, 0), (1, 0, 0), 30, uv=lambda i, j, s: us(1-j/s, sid[i]), angle=60, mirror=False, flip=True)
    M.lathe(DE, prof[4:9], (0, 0, 0), (1, 0, 0), 30, uv=lambda i, j, s: ut(j/s, tv[i]), angle=60, mirror=False, flip=True)
    M.lathe(TR, prof[8:], (0, 0, 0), (1, 0, 0), 20, col=(.011, .011, .011), angle=60, mirror=False, flip=True)
def wheel(M):
    tyre(M)
    M.lathe(ME, [(RIM-.004, .090), (RIM+.004, .096), (RIM-.004, .099), (RIM-.014, .092), (RIM-.018, .075), (RIM-.030, .040), (RIM-.030, -.085), (RIM-.004, -.094)], (0, 0, 0), (1, 0, 0), 30, col=(.50, .50, .52), angle=50, mirror=False)
    M.lathe(ME, [(.065, -.010), (.165, -.010), (.165, -.034), (.065, -.034)], (0, 0, 0), (1, 0, 0), 30, col=(.36, .35, .34), angle=30, mirror=False, flip=True)
    M.lathe(TR, [(0, -.050), (RIM-.032, -.056)], (0, 0, 0), (1, 0, 0), 20, col=DRK, mirror=False, flip=True)
    M.lathe(ME, [(.062, .052), (.062, .074), (.052, .080), (.028, .080), (0, .082)], (0, 0, 0), (1, 0, 0), 20, col=(.10, .10, .11), mirror=False)
    for i in range(5):                                 # five spokes, each splitting into a V towards the rim
        a0 = 2*math.pi*i/5
        def arm(da0, da1, k0, k1, w0, w1):
            rg = []
            for k in np.linspace(k0, k1, 3):
                t = (k-k0)/(k1-k0); a = a0+lerp(da0, da1, t); c, s_ = math.cos(a), math.sin(a); r = lerp(.050, RIM-.010, k); w = lerp(w0, w1, t)/2; d = lerp(.082, .062, k**1.3)
                P = lambda x, tt: (x, r*c-tt*s_, r*s_+tt*c); rg.append([P(d-.026, w), P(d, w*.85), P(d, -w*.85), P(d-.026, -w)])
            M.loft(ME, rg, True, True, col=(.62, .62, .64), angle=35, mirror=False, flip=False)
        arm(0, 0, 0, .42, .046, .040)
        for sg in (1, -1): arm(sg*.035, sg*.20, .30, 1, .026, .026)
WF = Model(); wheel(WF)
def caliper(sg):
    M = Model(); ring = lambda r, x: [(x, r*math.cos(a), r*math.sin(a)) for a in np.linspace(math.pi*.62, math.pi*1.18, 9)]
    xo = -.018*sg; M.loft(TR, [ring(.120, xo-.022*sg), ring(.120, xo+.022*sg), ring(.178, xo+.022*sg), ring(.178, xo-.022*sg)], True, True, col=(.55, .03, .03), angle=40, mirror=False); return M
CL, CR = caliper(1), caliper(-1)

# ================================================================ finish: ambient occlusion, road dirt, textures, file
def place(M, x, f, yaw):
    W_ = Model()
    for k, p in M.parts.items(): q = W_.part(k); s = -1 if yaw else 1; q.v = [(v[0]*s+x, v[1]+HUB, v[2]*s+f) for v in p.v]; q.t = p.t; q.n = p.n; q.c = p.c
    return W_
for k, v in B.parts.items(): print(f'  {k:18s} {len(v.t):6d}')
body, wt = B.tris(), WF.tris()*4; print(f'TRIANGLES body {body} + wheels {wt} = {body+wt}   {time.time()-T0:.1f}s')
assert body+wt < 30000
if not QUICK:
    bake_ao([B], [B]+[place(WF, s*TX_, f, s < 0) for f in (AX, -AX) for s in (1, -1)], rays=48, dist=.75, floor=.12, gain=1.0, skip=(GL, HL, TL)); bake_ao([WF], [WF], rays=32, dist=.12, floor=.15, ground=False)
    print(f'AO {time.time()-T0:.1f}s')
P = B.parts[PA]
for i, v in enumerate(P.v):                            # road dirt low down
    m = .40*float(ss((.52-v[1])/.32)); c = P.c[i]; P.c[i] = (c[0]*(1-m)+c[0]*.62*m, c[1]*(1-m)+c[1]*.56*m, c[2]*(1-m)+c[2]*.45*m)
dt = TX.detail_textures(); print(f'textures {time.time()-T0:.1f}s', [len(x)//1024 for x in dt], 'KB')
imgs = [(n, b, 'image/webp') for n, b in zip(('detail', 'detail_n', 'detail_orm'), dt)]; tx = lambda i: {'index': i}
pbr = lambda c=(1, 1, 1, 1), r=1.0, m=0.0, **k: {'pbrMetallicRoughness': {'baseColorFactor': list(c), 'roughnessFactor': r, 'metallicFactor': m, **k}}
mats = {PA: pbr((.80, .020, .008, 1), .22, .30), DE: {**pbr(m=1.0, baseColorTexture=tx(0), metallicRoughnessTexture=tx(2)), 'normalTexture': tx(1), 'alphaMode': 'MASK', 'alphaCutoff': .45},
        TR: pbr(r=.5), ME: pbr(r=.34, m=.85), GL: {**pbr((.025, .035, .042, .55), .04), 'alphaMode': 'BLEND'},
        HL: {**pbr(r=.08, baseColorTexture=tx(0)), 'normalTexture': tx(1), 'emissiveFactor': [.25, .25, .25], 'emissiveTexture': tx(0)},
        TL: {**pbr(r=.12, baseColorTexture=tx(0)), 'normalTexture': tx(1), 'emissiveFactor': [1, .04, .03], 'emissiveTexture': tx(0)}}
nodes = [{'name': 'Hatch_Body', 'model': B}]+[{'name': f'Hatch_Wheel_{n}', 't': (s*TX_, HUB, f), 'children': [{'name': f'Hatch_Rim_{n}', 'model': WF, 'yaw': 0 if s > 0 else math.pi}]} for n, s, f in (('FL', 1, AX), ('FR', -1, AX), ('RL', 1, -AX), ('RR', -1, -AX))]
nodes += [{'name': f'Hatch_Caliper_{n}', 't': (s*TX_, HUB, f), 'model': CL if s > 0 else CR} for n, s, f in (('FL', 1, AX), ('FR', -1, AX), ('RL', 1, -AX), ('RR', -1, -AX))]
os.makedirs(os.path.dirname(OUT), exist_ok=True); write_glb(OUT, nodes, mats, imgs); print('wrote', os.path.normpath(OUT), os.path.getsize(OUT)//1024, 'KB', f'{time.time()-T0:.1f}s')

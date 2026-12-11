"""Small modelling kit for the car builds: draped panels with exact normals, lathes, tubes, lofts, vertex AO and a GLB writer.
Runs in Blender's Python (numpy + mathutils). Axes are the game's: +X = car's left, +Y up, +Z forward, ground at y = 0."""
import math, json, struct
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from mathutils.bvhtree import BVHTree

def pchip(xs, ys):
    """monotone cubic through (xs, ys), xs ascending; flat outside"""
    xs, ys = np.array(xs, float), np.array(ys, float); h = np.diff(xs); d = np.diff(ys) / h
    m = np.zeros(len(xs)); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xs) - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    def f(x):
        x = min(max(x, xs[0]), xs[-1]); i = min(max(int(np.searchsorted(xs, x) - 1), 0), len(h) - 1)
        t = (x - xs[i]) / h[i]; t2, t3 = t * t, t * t * t
        return float((2*t3-3*t2+1)*ys[i] + (t3-2*t2+t)*h[i]*m[i] + (3*t2-2*t3)*ys[i+1] + (t3-t2)*h[i]*m[i+1])
    return f

def sp(t, r):
    """soft max(t, 0) with rounding r"""
    a = t / r
    return t if a > 30 else 0.0 if a < -30 else r * math.log1p(math.exp(a))
def smooth(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * t
def sub(a, b): return (a[0]-b[0], a[1]-b[1], a[2]-b[2])
def add(a, b): return (a[0]+b[0], a[1]+b[1], a[2]+b[2])
def mul(a, s): return (a[0]*s, a[1]*s, a[2]*s)
def dot(a, b): return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
def cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def norm(a):
    l = math.sqrt(dot(a, a)); return (a[0]/l, a[1]/l, a[2]/l) if l > 1e-12 else (0, 1, 0)

def inside(p, poly):
    x, y = p; c = False; n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]; x2, y2 = poly[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c
def seg_dist(p, a, b):
    dx, dy = b[0]-a[0], b[1]-a[1]; l = dx*dx+dy*dy
    t = 0 if l == 0 else min(1, max(0, ((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l))
    return math.hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dy)
def resample(poly, step, closed=True):
    out = []; n = len(poly)
    for i in range(n if closed else n - 1):
        a, b = poly[i], poly[(i + 1) % n]; k = max(1, int(math.ceil(math.dist(a, b) / step - 1e-6)))
        out += [tuple(lerp(a[j], b[j], t / k) for j in range(len(a))) for t in range(k)]
    if not closed: out.append(tuple(poly[-1]))
    return out
def circle(c, r, n, a0=0.0): return [(c[0] + r*math.cos(a0 + 2*math.pi*i/n), c[1] + r*math.sin(a0 + 2*math.pi*i/n)) for i in range(n)]
def rrect(x0, y0, x1, y1, r, n=3):
    out = []
    for cx, cy, a in ((x1-r, y1-r, 0), (x0+r, y1-r, 90), (x0+r, y0+r, 180), (x1-r, y0+r, 270)):
        out += [(cx + r*math.cos(math.radians(a + 90*i/n)), cy + r*math.sin(math.radians(a + 90*i/n))) for i in range(n + 1)]
    return out

class Part:
    """triangles of one material: position, normal, uv, colour per vertex"""
    def __init__(s): s.v, s.n, s.uv, s.c, s.t = [], [], [], [], []
    def vert(s, p, n, uv=(0, 0), c=(1, 1, 1)): s.v.append(tuple(p)); s.n.append(norm(n)); s.uv.append(tuple(uv)); s.c.append(tuple(c)); return len(s.v) - 1

class Model:
    def __init__(s): s.parts = {}
    def part(s, m): return s.parts.setdefault(m, Part())
    def tris(s): return sum(len(p.t) for p in s.parts.values())

    def emit(s, m, verts, tris, mirror):
        """verts: [(p, n, uv, c)]; tris wound to agree with the vertex normals. mirror True = a second copy at -x"""
        P = s.part(m)
        for sx in ((1, -1) if mirror else (1,)):
            base = len(P.v)
            for p, n, uv, c in verts: P.vert((p[0]*sx, p[1], p[2]), (n[0]*sx, n[1], n[2]), uv, c)
            for a, b, c in tris:
                A, B, C = P.v[base+a], P.v[base+b], P.v[base+c]; g = cross(sub(B, A), sub(C, A))
                if dot(g, g) < 1e-18: continue
                N = add(add(P.n[base+a], P.n[base+b]), P.n[base+c])
                P.t.append((base+a, base+b, base+c) if dot(g, N) > 0 else (base+a, base+c, base+b))

    def drape(s, m, poly, fn, out, holes=(), lines=(), step=(0.06, 0.05), edge=None, uv=None, col=(1, 1, 1), mirror=True, off=0.0):
        """a panel: the flat polygon (with holes) triangulated and laid on the surface fn(a, b) -> (x, y, z), normals from the surface itself.
        out(p) = roughly the outward direction"""
        edge = edge or max(step)
        loops = [resample(poly, edge)] + [resample(h, edge) for h in holes]
        vs, es = [], []
        for L in loops:
            b = len(vs); vs += L; es += [(b+i, b+(i+1) % len(L)) for i in range(len(L))]
        for ln in lines:
            L = resample(ln, step[0], False); b = len(vs); vs += L; es += [(b+i, b+i+1) for i in range(len(L)-1)]
        segs = [(vs[a], vs[b]) for a, b in es]
        a0, a1 = min(p[0] for p in loops[0]), max(p[0] for p in loops[0]); b0, b1 = min(p[1] for p in loops[0]), max(p[1] for p in loops[0])
        na, nb = max(1, round((a1-a0)/step[0])), max(1, round((b1-b0)/step[1])); lim = 0.45*min((a1-a0)/na, (b1-b0)/nb)
        for i in range(na + 1):
            for j in range(nb + 1):
                q = (a0 + (a1-a0)*i/na, b0 + (b1-b0)*j/nb)
                if not inside(q, loops[0]) or any(inside(q, h) for h in loops[1:]): continue
                if min(seg_dist(q, *sg) for sg in segs) > lim: vs.append(q)
        r = delaunay_2d_cdt([Vector(v) for v in vs], es, [], 0, 1e-6)
        V, F = r[0], r[2]; e = 5e-4; verts = []
        for v in V:
            a, b = v.x, v.y; p = fn(a, b)
            n = norm(cross(sub(fn(a+e, b), fn(a-e, b)), sub(fn(a, b+e), fn(a, b-e))))
            if dot(n, out(p) if callable(out) else out) < 0: n = mul(n, -1)
            verts.append((add(p, mul(n, off)) if off else p, n, uv(a, b) if uv else (0, 0), col))
        tris = []
        for f in F:
            c = (sum(V[i].x for i in f)/3, sum(V[i].y for i in f)/3)
            if inside(c, loops[0]) and not any(inside(c, h) for h in loops[1:]): tris.append(tuple(f))
        s.emit(m, verts, tris, mirror)

    def wall(s, m, loop, fn, vec, closed=True, step=0.06, inward=True, uv=None, col=(1, 1, 1), mirror=True, ctr=None):
        """the edge of a hole or panel: a band from the loop on fn, pushed by vec (a vector or f(p)). inward = it faces the middle of the loop"""
        L = resample(loop, step, closed); c = ctr or (sum(p[0] for p in L)/len(L), sum(p[1] for p in L)/len(L)); C = fn(*c)
        A = [fn(*p) for p in L]; B = [add(p, vec(p) if callable(vec) else vec) for p in A]; n = len(L)
        for i in range(n if closed else n - 1):
            j = (i+1) % n; q = [A[i], A[j], B[j], B[i]]; g = norm(cross(sub(q[1], q[0]), sub(q[3], q[0])))
            mid = mul(add(q[0], q[1]), 0.5)
            if (dot(g, sub(C, mid)) > 0) != inward: g = mul(g, -1)
            us = [uv(*L[i]), uv(*L[j]), uv(*L[j]), uv(*L[i])] if uv else [(0, 0)]*4
            s.emit(m, [(q[k], g, us[k], col) for k in range(4)], [(0, 1, 2), (0, 2, 3)], mirror)

    def blend(s, m, A, nA, B, nB, seg=5, uvA=None, uvB=None, col=(1, 1, 1), mirror=True):
        """a rounded strip joining two edges; each edge point has the normal of the panel it meets"""
        verts, tris = [], []; N = len(A)
        for i in range(N):
            a, b = A[i], B[i]; na, nb = norm(nA[i]), norm(nB[i]); d = sub(b, a); L = math.sqrt(dot(d, d))
            ta, tb = norm(sub(d, mul(na, dot(d, na)))), norm(sub(d, mul(nb, dot(d, nb))))
            k = L*1.15
            for j in range(seg + 1):
                t = j/seg; t2, t3 = t*t, t*t*t
                p = add(add(mul(a, 2*t3-3*t2+1), mul(ta, (t3-2*t2+t)*k)), add(mul(b, 3*t2-2*t3), mul(tb, (t3-t2)*k)))
                n = norm(add(mul(na, math.cos(t*math.pi/2)), mul(nb, math.sin(t*math.pi/2))))
                ua = uvA[i] if uvA else (0, 0); ub = uvB[i] if uvB else ua
                verts.append((p, n, (lerp(ua[0], ub[0], t), lerp(ua[1], ub[1], t)), col))
        w = seg + 1
        for i in range(N - 1):
            for j in range(seg): q = (i*w+j, i*w+j+1, (i+1)*w+j+1, (i+1)*w+j); tris += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
        s.emit(m, verts, tris, mirror)

    def poly(s, m, V, F, angle=35, uv=None, col=(1, 1, 1), mirror=True, flip=False):
        """plain faces with normals smoothed across edges flatter than `angle`"""
        fn = []; byv = {}
        for k, f in enumerate(F):
            n = (0, 0, 0)
            for i in range(1, len(f)-1): n = add(n, cross(sub(V[f[i]], V[f[0]]), sub(V[f[i+1]], V[f[0]])))
            if flip: n = mul(n, -1)
            fn.append(n)
            for v in f: byv.setdefault(tuple(round(x, 5) for x in V[v]), []).append(k)
        ca = math.cos(math.radians(angle)); verts, tris = [], []; seen = {}
        for k, f in enumerate(F):
            nk = norm(fn[k]); ids = []
            if dot(fn[k], fn[k]) < 1e-20: continue
            for ci, v in enumerate(f):
                n = (0, 0, 0)
                for o in byv[tuple(round(x, 5) for x in V[v])]:
                    if dot(norm(fn[o]), nk) >= ca: n = add(n, fn[o])
                n = norm(n); t = uv[k][ci] if uv else (0, 0); key = (v, tuple(round(x, 3) for x in n), t)
                if key not in seen: seen[key] = len(verts); verts.append((V[v], n, t, col))
                ids.append(seen[key])
            for i in range(1, len(ids)-1): tris.append((ids[0], ids[i], ids[i+1]))
        s.emit(m, verts, tris, mirror)

    def loft(s, m, rings, closed=True, caps=False, **kw):
        """rings of equal length joined by quads; winding fixed so the outside faces out for closed rings"""
        n = len(rings[0]); V = [p for r in rings for p in r]; F = []
        for i in range(len(rings)-1):
            for j in range(n if closed else n-1): k = (j+1) % n; F.append((i*n+j, i*n+k, (i+1)*n+k, (i+1)*n+j))
        if caps: F += [tuple(range(n))[::-1], tuple((len(rings)-1)*n+j for j in range(n))]
        if closed and 'flip' not in kw:
            vol = 0.0; c = tuple(sum(p[i] for p in V)/len(V) for i in range(3))
            for f in F:
                for i in range(1, len(f)-1): vol += dot(sub(V[f[0]], c), cross(sub(V[f[i]], c), sub(V[f[i+1]], c)))
            kw['flip'] = vol < 0
        s.poly(m, V, F, **kw)

    def box(s, m, c, size, bev=0.0, rot=None, **kw):
        """box centred at c, optionally chamfered; rot(p) turns a local point"""
        x, y, z = (k/2 for k in size); b = min(bev, x*.9, y*.9, z*.9); R = rot or (lambda p: p); rings = []
        for yy, k in (((-y, b), (-y+b, 0), (y-b, 0), (y, b)) if b else ((-y, 0), (y, 0))):
            X, Z = x-k, z-k
            pts = [(X-b, Z), (X, Z-b), (X, -Z+b), (X-b, -Z), (-X+b, -Z), (-X, -Z+b), (-X, Z-b), (-X+b, Z)] if b else [(X, Z), (X, -Z), (-X, -Z), (-X, Z)]
            rings.append([add(c, R((p[0], yy, p[1]))) for p in pts])
        kw.setdefault('angle', 50 if b else 20); s.loft(m, rings, True, True, **kw)

    def prism(s, m, pts, x0, x1, bev=0.0, **kw):
        """a (z, y) side outline given thickness from x0 to x1, with a small edge chamfer"""
        cz, cy = sum(p[0] for p in pts)/len(pts), sum(p[1] for p in pts)/len(pts)
        def ring(x, k): return [(x, p[1]+(cy-p[1])*k, p[0]+(cz-p[0])*k) for p in pts]
        r = max(math.dist(p, (cz, cy)) for p in pts); k = bev/r
        s.loft(m, [ring(x0, k), ring(x0+bev, 0), ring(x1-bev, 0), ring(x1, k)] if bev else [ring(x0, 0), ring(x1, 0)], True, True, **{'angle': 40, **kw})

    def lathe(s, m, prof, c, ax, seg=24, up=(0, 1, 0), uv=None, angle=40, **kw):
        """profile [(r, d)] turned about axis ax through c (d along ax); uv(i_profile, j, seg) optional"""
        ax = norm(ax); u = norm(sub(up, mul(ax, dot(up, ax)))) if abs(dot(up, ax)) < .99 else (1, 0, 0); w = cross(ax, u)
        V, F, U = [], [], []; n = len(prof)
        for r, d in prof:
            for j in range(seg): a = 2*math.pi*j/seg; V.append(add(add(c, mul(ax, d)), add(mul(u, r*math.cos(a)), mul(w, r*math.sin(a)))))
        for i in range(n-1):
            for j in range(seg):
                k = (j+1) % seg; f = [i*seg+j, i*seg+k, (i+1)*seg+k, (i+1)*seg+j]; t = [(i, j), (i, j+1), (i+1, j+1), (i+1, j)]
                if prof[i][0] < 1e-6: f, t = [f[0], f[2], f[3]], [t[0], t[2], t[3]]
                elif prof[i+1][0] < 1e-6: f, t = f[:3], t[:3]
                F.append(tuple(f)); U.append([uv(a, b, seg) if uv else (0, 0) for a, b in t])
        s.poly(m, V, F, angle=angle, uv=U, **{'flip': False, **kw})

    def tube(s, m, path, r, seg=8, caps=True, **kw):
        rings = []; prev = None
        for i, p in enumerate(path):
            d = norm(sub(path[min(i+1, len(path)-1)], path[max(i-1, 0)]))
            u = prev or ((0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); u = norm(sub(u, mul(d, dot(u, d)))); w = cross(d, u); prev = u
            rr = r[i] if isinstance(r, (list, tuple)) else r
            rings.append([add(p, add(mul(u, rr*math.cos(2*math.pi*j/seg)), mul(w, rr*math.sin(2*math.pi*j/seg)))) for j in range(seg)])
        s.loft(m, rings, True, caps, **{'angle': 60, **kw})

def bake_ao(models, blockers, rays=64, dist=0.9, floor=0.0, gain=1.0, ground=True, skip=()):
    """darken vertex colours by how much of the sky around each point is blocked by nearby geometry"""
    V, T = [], []
    for M in blockers:
        for name, p in M.parts.items():
            if name in skip: continue
            b = len(V); V += p.v; T += [(a+b, c+b, d+b) for a, c, d in p.t]
    if ground: b = len(V); V += [(-9, 0, -9), (9, 0, -9), (9, 0, 9), (-9, 0, 9)]; T += [(b, b+2, b+1), (b, b+3, b+2)]
    tree = BVHTree.FromPolygons(V, T, epsilon=0.0)
    ga = math.pi*(3-math.sqrt(5)); dirs = []
    for i in range(rays): z = math.sqrt(1-(i+.5)/rays); r = math.sqrt(1-z*z); dirs.append((r*math.cos(i*ga), r*math.sin(i*ga), z))
    cache = {}
    for M in models:
        for name, p in M.parts.items():
            if name in skip: continue
            for i, (v, n) in enumerate(zip(p.v, p.n)):
                key = tuple(round(x, 4) for x in v) + tuple(round(x, 2) for x in n)
                if key not in cache:
                    t = norm(cross(n, (0, 1, 0) if abs(n[1]) < .9 else (1, 0, 0))); b = cross(n, t); o = Vector(add(v, mul(n, .004))); s = 0.0
                    for d in dirs:
                        w = Vector((t[0]*d[0]+b[0]*d[1]+n[0]*d[2], t[1]*d[0]+b[1]*d[1]+n[1]*d[2], t[2]*d[0]+b[2]*d[1]+n[2]*d[2]))
                        h = tree.ray_cast(o, w, dist)
                        s += 1 if h[0] is None else (h[3]/dist)**.7*.8
                    cache[key] = max(floor, (s/rays)**gain)
                a = cache[key]; p.c[i] = tuple(x*a for x in p.c[i])

def write_glb(path, nodes, materials, images):
    """nodes: [{name, model, t, yaw, children}]; materials: {name: gltf material dict}; images: [(name, bytes, mime)]"""
    buf = bytearray(); views, accs, meshes, gn, cache = [], [], [], [], {}
    matnames = list(materials)
    def view(data, target=None):
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(data), **({'target': target} if target else {})}); buf.extend(data); return len(views)-1
    def mesh(M, name):
        if id(M) in cache: return cache[id(M)]
        prims = []
        for mn in matnames:
            p = M.parts.get(mn)
            if not p or not p.t: continue
            idx, seen, rows = [], {}, []                                   # weld identical vertices
            for t in p.t:
                for i in t:
                    row = (*(round(x, 5) for x in p.v[i]), *(round(x, 3) for x in p.n[i]), *(round(x, 5) for x in p.uv[i]), *(int(round(min(1, max(0, x))*255)) for x in p.c[i]))
                    if row not in seen: seen[row] = len(rows); rows.append(row)
                    idx.append(seen[row])
            a = np.array(rows, dtype=np.float32); n = len(a); at = {}
            accs.append({'bufferView': view(a[:, 0:3].tobytes(), 34962), 'componentType': 5126, 'count': n, 'type': 'VEC3', 'min': a[:, 0:3].min(0).tolist(), 'max': a[:, 0:3].max(0).tolist()}); at['POSITION'] = len(accs)-1
            nn = a[:, 3:6]/np.maximum(1e-6, np.linalg.norm(a[:, 3:6], axis=1))[:, None]
            accs.append({'bufferView': view(nn.astype(np.float32).tobytes(), 34962), 'componentType': 5126, 'count': n, 'type': 'VEC3'}); at['NORMAL'] = len(accs)-1
            accs.append({'bufferView': view(a[:, 6:8].copy().tobytes(), 34962), 'componentType': 5126, 'count': n, 'type': 'VEC2'}); at['TEXCOORD_0'] = len(accs)-1
            c = np.full((n, 4), 255, np.uint8); c[:, :3] = a[:, 8:11]
            accs.append({'bufferView': view(c.tobytes(), 34962), 'componentType': 5121, 'normalized': True, 'count': n, 'type': 'VEC4'}); at['COLOR_0'] = len(accs)-1
            ix = np.array(idx, dtype=np.uint16 if n < 65535 else np.uint32)
            accs.append({'bufferView': view(ix.tobytes(), 34963), 'componentType': 5123 if n < 65535 else 5125, 'count': len(idx), 'type': 'SCALAR'})
            prims.append({'attributes': at, 'indices': len(accs)-1, 'material': matnames.index(mn)})
        meshes.append({'name': name, 'primitives': prims}); cache[id(M)] = len(meshes)-1; return cache[id(M)]
    def node(d):
        n = {'name': d['name']}
        if 'model' in d: n['mesh'] = mesh(d['model'], d['name'])
        if 't' in d: n['translation'] = list(d['t'])
        if d.get('yaw'): n['rotation'] = [0, math.sin(d['yaw']/2), 0, math.cos(d['yaw']/2)]
        if 'children' in d: n['children'] = [node(c) for c in d['children']]
        gn.append(n); return len(gn)-1
    roots = [node(d) for d in nodes]
    ims = [{'name': n, 'bufferView': view(b), 'mimeType': m} for n, b, m in images]
    texs = [{'sampler': 0, 'source': i, **({'extensions': {'EXT_texture_webp': {'source': i}}} if images[i][2] == 'image/webp' else {})} for i in range(len(ims))]
    webp = any(m == 'image/webp' for _, _, m in images)
    if webp:
        for t in texs: t.pop('source', None) if 'extensions' in t else None
    g = {'asset': {'version': '2.0', 'generator': 'Dirt Buggy tools/delta'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': gn, 'meshes': meshes, 'materials': [{'name': k, **v} for k, v in materials.items()],
         'accessors': accs, 'bufferViews': views, 'images': ims, 'textures': texs, 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]}
    if webp: g['extensionsUsed'] = ['EXT_texture_webp']; g['extensionsRequired'] = ['EXT_texture_webp']
    if not ims: del g['images'], g['textures'], g['samplers']                     # an untextured model
    while len(buf) % 4: buf.append(0)
    g['buffers'] = [{'byteLength': len(buf)}]
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' '*(-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12+8+len(js)+8+len(buf))); f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js); f.write(struct.pack('<II', len(buf), 0x004E4942)); f.write(buf)

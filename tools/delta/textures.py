"""The Delta's two texture atlases, drawn from the same dimensions as the mesh: bodywork (panel gaps, grime, splatter) and details
(tyres, lamp glass, mesh, plate, badges). Colour, normal and roughness for each."""
import math, os, tempfile
import numpy as np
import bpy

class Canvas:
    def __init__(s, w, h, base=(1, 1, 1), rough=.3):
        s.w, s.h = w, h; s.rgb = np.empty((h, w, 3), np.float32); s.rgb[:] = base
        s.a = np.ones((h, w), np.float32); s.hgt = np.zeros((h, w), np.float32); s.rough = np.full((h, w), rough, np.float32); s.metal = np.zeros((h, w), np.float32)
    def win(s, x0, y0, x1, y1):
        x0, y0, x1, y1 = max(0, int(x0)), max(0, int(y0)), min(s.w, int(x1)+1), min(s.h, int(y1)+1)
        return (slice(y0, y1), slice(x0, x1)), np.arange(x0, x1, dtype=np.float32)[None, :]+.5, np.arange(y0, y1, dtype=np.float32)[:, None]+.5
    def put(s, sl, m, rgb=None, hgt=None, rough=None, a=None, metal=None, addh=None):
        if rgb is not None: s.rgb[sl] += (np.array(rgb, np.float32)-s.rgb[sl])*m[..., None]
        for arr, v in ((s.hgt, hgt), (s.rough, rough), (s.a, a), (s.metal, metal)):
            if v is not None: arr[sl] += (v-arr[sl])*m
        if addh is not None: s.hgt[sl] += addh*m
    def line(s, pts, w, soft=1.0, **kw):
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]; pad = w+soft+2
        sl, X, Y = s.win(min(xs)-pad, min(ys)-pad, max(xs)+pad, max(ys)+pad)
        if X.size == 0 or Y.size == 0: return
        d = np.full((Y.shape[0], X.shape[1]), 1e9, np.float32)
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            dx, dy = x1-x0, y1-y0; l = dx*dx+dy*dy or 1; t = np.clip(((X-x0)*dx+(Y-y0)*dy)/l, 0, 1); d = np.minimum(d, np.hypot(X-x0-t*dx, Y-y0-t*dy))
        s.put(sl, np.clip((w/2-d)/soft+.5, 0, 1), **kw)
    def rect(s, x0, y0, x1, y1, r=0, soft=1.0, **kw):
        sl, X, Y = s.win(x0-2, y0-2, x1+2, y1+2); cx, cy = (x0+x1)/2, (y0+y1)/2
        qx, qy = np.abs(X-cx)-(x1-x0)/2+r, np.abs(Y-cy)-(y1-y0)/2+r
        d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))+np.minimum(np.maximum(qx, qy), 0)-r
        s.put(sl, np.clip(.5-d/soft, 0, 1), **kw)
    def disc(s, cx, cy, r, soft=1.0, r0=0, **kw):
        sl, X, Y = s.win(cx-r-2, cy-r-2, cx+r+2, cy+r+2); d = np.hypot(X-cx, Y-cy); m = np.clip((r-d)/soft+.5, 0, 1)
        if r0: m = m*np.clip((d-r0)/soft+.5, 0, 1)
        s.put(sl, m, **kw)
    def tris(s, T, warp=None, ss=3, **kw):
        """fill triangles [(p,p,p)] with supersampling (text)"""
        if warp: T = [[warp(p) for p in t] for t in T]
        A = np.array(T, np.float32)
        x0, y0 = np.floor(A[..., 0].min()-1), np.floor(A[..., 1].min()-1); x1, y1 = np.ceil(A[..., 0].max()+1), np.ceil(A[..., 1].max()+1)
        W, H = int(x1-x0), int(y1-y0); M = np.zeros((H*ss, W*ss), bool)
        for t in A:
            p = (t-np.array([x0, y0]))*ss; a, b = np.floor(p.min(0)).astype(int), np.ceil(p.max(0)).astype(int)+1; a = np.maximum(a, 0)
            X, Y = np.arange(a[0], min(b[0], W*ss))[None, :]+.5, np.arange(a[1], min(b[1], H*ss))[:, None]+.5
            e = [(p[(i+1) % 3, 0]-p[i, 0])*(Y-p[i, 1])-(p[(i+1) % 3, 1]-p[i, 1])*(X-p[i, 0]) for i in range(3)]
            m = ((e[0] >= 0) & (e[1] >= 0) & (e[2] >= 0)) | ((e[0] <= 0) & (e[1] <= 0) & (e[2] <= 0)); M[a[1]:a[1]+m.shape[0], a[0]:a[0]+m.shape[1]] |= m
        m = M.reshape(H, ss, W, ss).mean((1, 3)).astype(np.float32)
        ix0, iy0 = int(x0), int(y0); cx0, cy0 = max(0, ix0), max(0, iy0); cx1, cy1 = min(s.w, ix0+W), min(s.h, iy0+H)
        if cx1 > cx0 and cy1 > cy0: s.put((slice(cy0, cy1), slice(cx0, cx1)), m[cy0-iy0:cy1-iy0, cx0-ix0:cx1-ix0], **kw)

_fonts = {}
def text_tris(txt, font):
    """triangles of a line of text, scaled to height 1 (cap height), origin bottom left, y down; also its width"""
    if font not in _fonts: _fonts[font] = bpy.data.fonts.load(font)
    c = bpy.data.curves.new('t', 'FONT'); c.body = txt; c.font = _fonts[font]; c.resolution_u = 6
    o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o)
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles()
    V = [(v.co.x, v.co.y) for v in me.vertices]; T = [[V[i] for i in t.vertices] for t in me.loop_triangles]
    bpy.data.objects.remove(o); x0, x1 = min(p[0] for p in V), max(p[0] for p in V); y0, y1 = min(p[1] for p in V), max(p[1] for p in V); k = 1/(y1-y0)
    return [[((p[0]-x0)*k, -(p[1]-y0)*k) for p in t] for t in T], (x1-x0)*k
F = '/System/Library/Fonts/Supplemental/'
def text(cv, txt, font, x0, y0, x1, y1, stretch=True, **kw):
    T, w = text_tris(txt, F+font); H = y1-y0; W = (x1-x0) if stretch else min(x1-x0, w*H); ox = x0+(x1-x0-W)/2
    cv.tris([[(ox+p[0]/w*W, y1+p[1]*H) for p in t] for t in T], **kw)
def arc_text(cv, txt, font, cx, cy, r, size, a_mid, width=None, flip=False, **kw):
    """text round a circle, reading clockwise along the top"""
    T, w = text_tris(txt, F+font); W = width or w*size
    def wp(p): rr = r+(-p[1])*size if not flip else r+size-(-p[1])*size; a = a_mid+(p[0]/w-.5)*W/r*(1 if not flip else -1); return (cx+rr*math.sin(a), cy-rr*math.cos(a))
    cv.tris([[wp(p) for p in t] for t in T], **kw)

def noise(w, h, cell, rng, wrap=False):
    gw, gh = w//cell+3, h//cell+3; g = rng.random((gh, gw)).astype(np.float32)
    x, y = np.arange(w)/cell, np.arange(h)/cell; xi, yi = x.astype(int), y.astype(int); fx, fy = x-xi, y-yi; fx, fy = (fx*fx*(3-2*fx)).astype(np.float32), (fy*fy*(3-2*fy)).astype(np.float32)[:, None]
    a, b = g[yi][:, xi], g[yi][:, xi+1]; c, d = g[yi+1][:, xi], g[yi+1][:, xi+1]
    return (a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy
def fbm(w, h, cell, rng, oct=4): 
    s, t, k = 0, 0, 1.0
    for _ in range(oct): s = s+k*noise(w, h, max(2, cell), rng); t += k; k *= .55; cell //= 2
    return s/t
def sm(x): x = np.clip(x, 0, 1); return x*x*(3-2*x)
def normal_map(hgt, strength=1.0):
    gy, gx = np.gradient(hgt); n = np.dstack([-gx*strength, gy*strength, np.ones_like(hgt)]); n /= np.linalg.norm(n, axis=2)[..., None]; return n*.5+.5
def half(a): return (a[0::2, 0::2]+a[1::2, 0::2]+a[0::2, 1::2]+a[1::2, 1::2])/4
def encode(arr, q, alpha=None, keep=None):
    """float image (display values) -> webp bytes"""
    h, w = arr.shape[:2]; im = bpy.data.images.new('x', w, h, alpha=alpha is not None); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'
    px = np.ones((h, w, 4), np.float32); px[..., :3] = np.clip(arr, 0, 1)
    if alpha is not None: px[..., 3] = alpha
    im.pixels.foreach_set(px[::-1].ravel()); sc = bpy.context.scene; st = sc.render.image_settings
    im.file_format = 'WEBP'; p = keep or os.path.join(tempfile.gettempdir(), 'delta_tex.webp'); im.filepath_raw = p; im.save(quality=q); b = open(p, 'rb').read(); bpy.data.images.remove(im); return b

# ------------------------------------------------------------------ bodywork atlas (4096 x 2048)
BW, BH = 4096, 2048
px_side = lambda f, h: (10+(f+1.90)*1000, 5+(1.32-h)*1000)
px_hood = lambda f, x: (10+(f-.76)*1000, 1190+x*1000)
px_roof = lambda f, x: (1190+(f+1.05)*900, 1190+x*1000)
px_hatch = lambda f, x: (2480+(f+1.84)*1050, 1190+x*1000)
px_tail = lambda s, h: (3400+s*700, 1190+(.90-h)*700)
px_fb = lambda s, h: (1190+s*950, 1805+(.60-h)*540)
px_rb = lambda s, h: (3400+s*500, 1450+(.59-h)*700)
uvB = lambda px: (lambda *a: (px(*a)[0]/BW, px(*a)[1]/BH))
PLAIN = (3720/BW, 1890/BH)

def body_textures(lines):
    """lines: {'side': [[(f, h)...]], ...} panel gaps in metres"""
    rng = np.random.default_rng(7); c = Canvas(BW, BH, (.85, .857, .865), .26)
    maps = {'side': px_side, 'hood': px_hood, 'roof': px_roof, 'hatch': px_hatch, 'tail': px_tail, 'fb': px_fb, 'rb': px_rb}
    for k, L in lines.items():
        for pts in L:
            if not pts: continue
            q = [maps[k](*p) for p in pts]; s = 1 if k in ('side', 'hood', 'hatch', 'roof') else .7
            c.line(q, 12*s, 8*s, rgb=(.74, .74, .74)); c.line(q, 9*s, 5*s, addh=-1.6); c.line(q, 4.6*s, 1.4, rgb=(.035, .035, .035), addh=-3.2, rough=.8)
    c.hgt -= 0
    # very faint orange peel and wear
    n1, n2, n3 = fbm(BW, BH, 256, rng, 5), fbm(BW, BH, 48, rng, 4), noise(BW, BH, 3, rng)
    c.rgb *= (1-.05*n1)[..., None]; c.rough += .10*(n2-.5)+.05*(n1-.5)
    # road dirt: thickest low down and behind the wheels, broken up by noise, with fine mud specks
    dirt = np.zeros((BH, BW), np.float32); speck = np.zeros_like(dirt)
    yy, xx = np.mgrid[0:1180, 0:BW].astype(np.float32); f, h = (xx-10)/1000-1.90, 1.32-(yy-5)/1000
    low = sm((.60-h)/.42)
    for wf in (1.24, -1.24):                                              # spray thrown back from each wheel
        low = np.maximum(low, .8*np.exp(-((f-(wf-.46))/.22)**2)*sm((.78-h)/.5)); low = np.maximum(low, .55*np.exp(-(np.hypot(f-wf, h-.31)-.37)**2/.0022))
    dirt[:1180] = low
    for px, r, dep in ((px_fb, (1190, 1800, 2470, 2048), lambda s, h: .35+.65*sm((.45-h)/.25)), (px_rb, (3395, 1445, 4096, 1700), lambda s, h: .25+.75*sm((.42-h)/.1)), (px_tail, (3395, 1185, 4096, 1440), lambda s, h: .12+.2*sm((.72-h)/.15)), (px_hood, (0, 1185, 1180, 2048), lambda f, x: .10+.22*sm((f-1.35)/.5))):
        Y, X = np.mgrid[r[1]:r[3], r[0]:r[2]].astype(np.float32); o = px(0, 0); e = px(1, 1); dirt[r[1]:r[3], r[0]:r[2]] = dep((X-o[0])/(e[0]-o[0]), (Y-o[1])/(e[1]-o[1]))
    d = np.clip(dirt*(.30+.95*n1*n2*1.6), 0, 1); d = np.clip(d*.62, 0, .6)
    speck = np.clip((n3*.62+n2*.38-(.80-.13*np.clip(dirt, 0, 1)))/.06, 0, 1)*np.clip(dirt*1.6, 0, 1)*.6
    m = np.clip(d+speck, 0, .85)
    c.rgb += (np.array((.40, .355, .29), np.float32)-c.rgb)*m[..., None]*np.where(c.rgb[..., :1] < .2, .5, 1); c.rough += (.85-c.rough)*np.clip(m*1.5, 0, 1); c.hgt += speck*.5
    c.rgb[1720:2048, 3395:] = (.85, .857, .865); c.rough[1720:2048, 3395:] = .28; c.hgt[1720:2048, 3395:] = 0
    nm = normal_map(c.hgt, .45); orm = np.dstack([np.ones_like(c.rough), np.clip(c.rough, .05, 1), np.zeros_like(c.rough)])
    return encode(c.rgb, 90), encode(nm, 92), encode(half(orm), 85)

# ------------------------------------------------------------------ detail atlas (2048 x 2048)
DW = 2048
R = {'side': (0, 0, 2048, 256), 'tread': (0, 256, 2048, 512), 'lens': (0, 512, 512, 1024), 'mesh': (512, 512, 1024, 1024), 'plate': (1032, 516, 2040, 736), 'tail': (1032, 752, 1288, 1264),
     'delta': (1300, 752, 1556, 848), 'integrale': (1570, 752, 1986, 848), 'shield': (1300, 860, 1428, 1004), 'sprinter': (1440, 860, 2000, 1000), 'sticker': (1300, 1016, 1556, 1096), 'sticker2': (1570, 1016, 1826, 1096),
     'martini': (8, 1290, 1800, 1480), 'fan': (0, 1500, 512, 2012), 'gauge': (524, 1500, 1036, 1700), 'fog': (1050, 1500, 1306, 1756), 'glassband': (1320, 1500, 1800, 1560), 'white': (1900, 1900, 2040, 2040), 'heat': (1320, 1570, 1832, 1900)}
def uvD(name, inset=0.0):
    """unit square (u right, v up) of an atlas rectangle -> uv"""
    x0, y0, x1, y1 = R[name]; return lambda u, v: ((x0+inset+(x1-x0-2*inset)*u)/DW, (y1-inset-(y1-y0-2*inset)*v)/DW)

def detail_textures():
    rng = np.random.default_rng(3); c = Canvas(DW, DW, (.5, .5, .5), .5); c.a[:] = 1
    # --- tyre sidewall: lettering, ribs, the white stripe and colour blocks; v 0 (bottom of the rect) = bead, 1 = shoulder
    c.rect(0, 0, 2048, 512, rgb=(.085, .085, .088), rough=.88)
    for y in (14, 24, 34, 222, 230, 238): c.line([(0, y), (2048, y)], 3, 2, addh=2)
    for x in range(0, 2048, 8): c.line([(x, 0), (x, 10)], 3, 2, addh=-1.5)
    W = (.93, .93, .92)
    for k in (0, 1):
        o = k*1024
        text(c, 'TOYO', 'Arial Black.ttf', o+110, 70, o+440, 192, rgb=W, rough=.7, addh=1.2); text(c, 'PROXES', 'Arial Black.ttf', o+640, 70, o+900, 192, rgb=W, rough=.7, addh=1.2) if False else None
        text(c, 'PROXES', 'Arial Black.ttf', o+600, 84, o+900, 184, rgb=W, rough=.7, addh=1.2)
        c.rect(o+26, 74, o+86, 190, 6, rgb=(.80, .06, .05), rough=.7); c.line([(o+452, 64), (o+584, 64)], 12, 2, rgb=W, rough=.7)
        text(c, 'R', 'Arial Black.ttf', o+930, 84, o+974, 150, rgb=(.85, .09, .06), rough=.7); text(c, 'R', 'Arial Black.ttf', o+962, 112, o+1006, 180, rgb=(.95, .78, .05), rough=.7)
    # --- tread: directional gravel blocks, grooves cut deep, dust in them
    for i in range(64):
        x = i*32
        for sgn, y0, y1 in ((1, 262, 320), (1, 330, 378), (-1, 390, 438), (-1, 448, 506)): c.line([(x, y0), (x+18*sgn+(0), y1)], 7, 2, rgb=(.028, .027, .026), hgt=-9)
        for sgn, y0, y1 in ((1, 262, 320), (-1, 448, 506)): c.line([(x+16, y0+8), (x+16+14*sgn, y1-8)], 2.5, 1.5, rgb=(.04, .04, .04), addh=-3)
    for y in (325, 384, 443): c.line([(0, y), (2048, y)], 10, 2, rgb=(.028, .027, .026), hgt=-9)
    n = fbm(2048, 512, 64, rng, 5); du = np.clip((n-.35)*.9, 0, .45); du[:256] *= .45
    c.rgb[:512] += (np.array((.36, .31, .24), np.float32)-c.rgb[:512])*du[..., None]*np.where(c.hgt[:512, :, None] < -4, .9, .55)
    # --- lamp: bright reflector, fluted glass with a clear centre, bulb shield
    x0, y0 = R['lens'][:2]; Y, X = np.mgrid[0:512, 0:512].astype(np.float32); X = (X-255.5)/250; Y = (Y-255.5)/250; r = np.hypot(X, Y); th = np.arctan2(Y, X)
    v = .52+.30*np.cos(th*2+.2)*sm(r*1.4)+.18*np.cos(3*th+2.2*Y)*(1-r)+.24*sm((.35-r)/.3)-.22*sm((r-.82)/.16)
    fl = .5+.5*np.cos(X*math.pi*2*13); v += (fl-.5)*.26*(np.abs(Y) < .9)*sm((r-.12)/.1)
    band = (np.abs(Y-.42) < .16) & (np.abs(X) < .75); v = np.where(band, v*.75+.22*(.5+.5*np.cos(Y*90)), v); v = np.where(np.hypot(X, Y) < .15, .30+.5*np.hypot(X, Y), v); v = np.where(np.hypot(X, Y) < .055, 1.0, v)
    c.rgb[y0:y0+512, x0:x0+512] = np.clip(np.dstack([v*.97, v*.985, v]), .05, 1); c.hgt[y0:y0+512, x0:x0+512] = (fl*2.2)*(r < .95); c.rough[y0:y0+512, x0:x0+512] = .10
    # --- wire mesh
    x0, y0, x1, y1 = R['mesh']; c.rect(x0, y0, x1, y1, rgb=(.02, .02, .021), hgt=-6, rough=.9)
    for i in range(0, 513, 16): c.line([(x0+i, y0), (x0+i, y1)], 5, 2, rgb=(.15, .15, .155), hgt=0, rough=.5); c.line([(x0, y0+i), (x1, y0+i)], 5, 2, rgb=(.15, .15, .155), hgt=1, rough=.5)
    # --- number plate
    x0, y0, x1, y1 = R['plate']; c.rect(x0, y0, x1, y1, 0, rgb=(.90, .90, .88), rough=.35); c.line([(x0+8, y0+8), (x1-8, y0+8), (x1-8, y1-8), (x0+8, y1-8), (x0+8, y0+8)], 4, 2, rgb=(.6, .6, .6))
    text(c, 'H68 EAF', 'DIN Alternate Bold.ttf', x0+120, y0+34, x1-120, y0+164, rgb=(.02, .02, .02)); text(c, 'I love speed', 'Arial.ttf', x0+400, y0+178, x1-400, y0+204, rgb=(.05, .05, .05))
    for x in (x0+60, x1-60): c.disc(x, y0+110, 9, rgb=(.05, .05, .05), addh=3)
    # --- rear lamp lens: red over amber over red, with the moulded grid
    x0, y0, x1, y1 = R['tail']; H = y1-y0
    c.rect(x0, y0, x1, y1, rgb=(.50, .012, .016), rough=.10); c.rect(x0, y0+H*.265, x1, y0+H*.60, rgb=(.93, .27, .02), rough=.10)
    for i in range(0, 257, 8): c.line([(x0+i, y0), (x0+i, y1)], 1.6, 1.4, rgb=(.22, .02, .02), addh=-1.4)
    for i in range(0, 513, 8): c.line([(x0, y0+i), (x1, y0+i)], 1.6, 1.4, rgb=(.22, .02, .02), addh=-1.4)
    for k in (.265, .60): c.line([(x0, y0+H*k), (x1, y0+H*k)], 5, 2, rgb=(.07, .01, .01), hgt=-4)
    # --- badges, stickers, lettering (alpha outside)
    for k in ('martini', 'sprinter', 'shield', 'sticker2'): c.rect(*R[k], a=0)
    for k, t in (('delta', 'delta'), ('integrale', 'integrale')):
        x0, y0, x1, y1 = R[k]; c.rect(x0, y0, x1, y1, rgb=(.05, .04, .48), rough=.3); text(c, t, 'Arial Bold Italic.ttf', x0+22, y0+16, x1-22, y1-(14 if k == 'delta' else 10), rgb=(.83, .64, .12), addh=3)
    x0, y0, x1, y1 = R['shield']; cx = (x0+x1)/2
    c.tris([[(x0+6, y0+6), (x1-6, y0+6), (x1-10, y0+86)], [(x0+6, y0+6), (x1-10, y0+86), (x0+10, y0+86)], [(x0+10, y0+86), (x1-10, y0+86), (cx, y1-4)]], rgb=(.75, .78, .84), a=1)
    c.tris([[(x0+16, y0+14), (x1-16, y0+14), (x1-20, y0+82)], [(x0+16, y0+14), (x1-20, y0+82), (x0+20, y0+82)], [(x0+20, y0+82), (x1-20, y0+82), (cx, y1-18)]], rgb=(.03, .13, .45), a=1)
    c.disc(cx, y0+56, 36, r0=27, rgb=(.82, .85, .9), a=1); c.rect(x0+14, y0+44, x1-14, y0+68, 3, rgb=(.82, .85, .9), a=1); text(c, 'LANCIA', 'Arial Bold.ttf', x0+20, y0+48, x1-20, y0+64, rgb=(.03, .1, .4))
    x0, y0, x1, y1 = R['martini']; c.rgb[y0:y1, x0:x1] = (.03, .03, .035); text(c, 'MARTINI RACING', 'Arial Black.ttf', x0+20, y0+24, x1-20, y1-24, rgb=(.03, .03, .035), a=1)
    x0, y0, x1, y1 = R['sprinter']; c.rgb[y0:y1, x0:x1] = (.30, .30, .31); text(c, 'SPRINTER', 'Arial Narrow Bold.ttf', x0+44, y0+34, x1-44, y1-34, rgb=(.34, .34, .35), a=1); c.line([(x0+12, y0+12), (x1-12, y0+12), (x1-12, y1-12), (x0+12, y1-12), (x0+12, y0+12)], 8, 2, rgb=(.30, .30, .31), a=1)
    x0, y0, x1, y1 = R['sticker']; c.rect(x0, y0, x1, y1, rgb=(.88, .88, .86)); c.rect(x0+6, y0+6, x1-6, y1-6, rgb=(.18, .18, .2)); text(c, 'INTEGRALE', 'Arial Bold Italic.ttf', x0+16, y0+24, x0+160, y0+54, rgb=(.9, .9, .9)); text(c, '75', 'Arial Black.ttf', x0+172, y0+16, x1-16, y1-16, rgb=(.9, .9, .9))
    x0, y0, x1, y1 = R['sticker2']; c.disc(x0+42, y0+40, 30, rgb=(.8, .07, .07), a=1); c.line([(x0+84, y0+28), (x1-16, y0+28)], 14, 2, rgb=(.75, .12, .12), a=1); c.line([(x0+84, y0+54), (x1-50, y0+54)], 12, 2, rgb=(.75, .12, .12), a=1)
    # --- turbofan disc: spun face, rivets and air holes, SPEEDLINE round it
    x0, y0, x1, y1 = R['fan']; cx, cy = (x0+x1)/2, (y0+y1)/2; c.rect(x0, y0, x1, y1, rgb=(.17, .172, .18), rough=.42, metal=.35)
    sl, X, Y = c.win(x0, y0, x1-1, y1-1); rr = np.hypot(X-cx, Y-cy); c.rgb[sl] *= (1+.10*np.cos(rr*.9)+.06*np.cos(3*np.arctan2(Y-cy, X-cx)))[..., None]
    for rad, nn, s in ((232, 24, 3.4), (196, 24, 4.2), (160, 24, 3.4)):
        for i in range(nn): a = (i+(.5 if rad == 196 else 0))*2*math.pi/nn; p = (cx+rad*math.cos(a), cy+rad*math.sin(a)); c.disc(*p, s+1.5, addh=2); c.disc(*p, s, rgb=(.62, .62, .63) if rad != 196 else (.02, .02, .02), addh=-4)
    c.disc(cx, cy, 118, 2, r0=113, rgb=(.07, .07, .07), addh=-3)
    for a in (0, math.pi): arc_text(c, 'SPEEDLINE', 'Arial Bold.ttf', cx, cy, 128, 20, a, rgb=(.66, .66, .67))
    # --- dials
    x0, y0, x1, y1 = R['gauge']; c.rect(x0, y0, x1, y1, rgb=(.03, .03, .032), rough=.4)
    for gx, gy, gr in ((110, 100, 78), (300, 100, 78), (420, 56, 38), (420, 146, 38)):
        c.disc(x0+gx, y0+gy, gr, rgb=(.62, .62, .6)); c.disc(x0+gx, y0+gy, gr-5, rgb=(.02, .02, .022))
        for i in range(19): a = math.radians(225-i*15); c.line([(x0+gx+(gr-10)*math.cos(a), y0+gy-(gr-10)*math.sin(a)), (x0+gx+(gr-(22 if i % 3 == 0 else 16))*math.cos(a), y0+gy-(gr-(22 if i % 3 == 0 else 16))*math.sin(a))], 3, 1.2, rgb=(.95, .82, .2))
        a = math.radians(150); c.line([(x0+gx, y0+gy), (x0+gx+(gr-16)*math.cos(a), y0+gy-(gr-16)*math.sin(a))], 4, 1.2, rgb=(.9, .2, .05))
    # --- square fog lamp
    x0, y0, x1, y1 = R['fog']; Y, X = np.mgrid[0:256, 0:256].astype(np.float32); v = .42+.22*np.cos(X/256*2*math.pi*9)*.5+.35*np.exp(-((X-128)**2+(Y-120)**2)/1500)-.25*((Y > 190) | (Y < 30))+.15*np.cos(Y/40); c.rgb[y0:y1, x0:x1] = np.clip(np.dstack([v, v*1.01, v*1.03]), .05, 1); c.rough[y0:y1, x0:x1] = .1
    # --- heated rear screen lines (alpha)
    x0, y0, x1, y1 = R['heat']; c.rect(x0, y0, x1, y1, a=0, rgb=(.42, .17, .10))
    c.rect(*R['white'], rgb=(1, 1, 1), rough=.4)
    nm = normal_map(c.hgt, .35); orm = np.dstack([np.ones_like(c.rough), np.clip(c.rough, .05, 1), c.metal])
    return encode(c.rgb, 92, c.a), encode(half(nm), 90), encode(half(orm), 85)

"""Lancia Delta HF Integrale Evoluzione rally car for Dirt Buggy -> assets/models/delta.glb

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/delta/build_delta.py

Dimensions were read off reference views (side, front, rear, plan). x = car's left, h = height, f = forward; metres, ground at h 0,
f 0 midway between the axles. Every body panel is a surface x/h/f = function, so shading is exact however the panel is cut."""
import sys, os, math, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from kit import *
import textures as TX
from textures import uvB, uvD, px_side, px_hood, px_roof, px_hatch, px_tail, px_fb, px_rb, PLAIN
OUT = os.path.join(HERE, '..', '..', 'assets', 'models', 'delta.glb'); T0 = time.time()

PA, DE, TR, ME, GL, HL, TL = ('Delta_Paint', 'Delta_Detail', 'Delta_Trim', 'Delta_Metal', 'Delta_Glass', 'Delta_Headlight', 'Delta_Taillight')
BLK, RUB, DRK, GREY, AMB = (.016, .016, .017), (.010, .010, .011), (.004, .004, .004), (.05, .05, .053), (.80, .16, .008)
ALU, CHR, STEEL = (.60, .60, .61), (.80, .80, .81), (.30, .30, .31)
AX, RA, HUB = 1.24, .350, .305                         # axle from centre, arch radius, wheel centre height
B = Model(); out_x = lambda p: (1, 0.0, 0); UP, FWD, BACK = (0, 1, 0), (0, 0, 1), (0, 0, -1)
plain = lambda *a: PLAIN

# ================================================================ surfaces
P_ = pchip([-1.95, -1.80, -1.2, -.25, .8, 1.4, 1.88, 1.95], [.782, .790, .804, .812, .806, .795, .780, .778])
AF = pchip([.70, .78, .84, .96, 1.10, 1.24, 1.42, 1.62, 1.80, 1.95], [0, .02, .16, .55, .90, 1, .93, .72, .50, .42])
AR = pchip([-1.95, -1.74, -1.60, -1.42, -1.24, -1.06, -.86, -.62, -.40, -.22], [.10, .22, .55, .93, 1, .88, .60, .28, .08, 0])
ZF = pchip([.70, .85, 1.0, 1.15, 1.30, 1.5, 1.7, 1.9], [.54, .655, .735, .775, .785, .770, .745, .720])
ZR = pchip([-1.9, -1.62, -1.45, -1.25, -1.0, -.7, -.3], [.64, .70, .745, .765, .745, .695, .61])
def swell(t): t = sp(t, .035); return 1-(1-min(1, t))**2.1          # a blistered arch: crisp along its top edge, full lower down
def flare(f, h): return .082*AF(f)*swell((ZF(f)-h)/.165) + .078*AR(f)*swell((ZR(f)-h)/.165)
def sx(f, h):
    fl = flare(f, h); k = 1-min(1, fl/.03)
    return P_(f)-lerp(.34, .13, smooth((f-1.15)/.65))*sp(h-.655, .009)-.06*sp(.50-h, .02)+k*(-.0055/(1+math.exp(min(60, (h-.5605)/.0028))))+fl
He = pchip([.74, .92, 1.26, 1.60, 1.80, 1.90], [.890, .888, .862, .818, .782, .762])       # bonnet height at the wing edge
XE = pchip([.80, 1.2, 1.88], [.722, .730, .752])                                           # bonnet half width
def bulge(f, x): w = lerp(.60, .40, smooth((f-.9)/.9)); return .017*smooth((w-abs(x))/.07)*smooth((1.80-f)/.35)
def hood(f, x): return (x, He(f)+.030*(1-min(1, abs(x)/.76)**2.2)+bulge(f, x), f)
def top(f): return lerp(.8735, He(max(f, .74))-.034, smooth((f-.72)/.14)) if f > .70 else lerp(.8735, .880, smooth((-f-1.0)/.5))
side = lambda f, h: (sx(f, h), h, f)
RoofC = pchip([-1.06, -.7, -.3, 0, .20, .36], [1.300, 1.314, 1.315, 1.307, 1.294, 1.272])
def roof(f, x): return (x, RoofC(f)-.030*(abs(x)/.55)**2.4, f)
HL_H = lambda f: lerp(1.300, .886, (-1.03-f)/.77)                                          # tailgate line
def gside(f, h):
    """the cabin side: leans in from the waist to the gutter; behind the louvres it flows out of the rear wing"""
    t = (h-.8735)/(1.275-.8735); led = lerp(.016, 0, smooth((-f-.95)/.35)); b = sx(f, .8735)-led
    return (lerp(b, .553-.02*smooth((f-.1)/.3), t)+.014*4*max(0, t)*max(0, 1-t), h, f)
HX = lambda f: gside(f, HL_H(f)-.020)[0]-.016                                              # tailgate half width
def hatch(f, x): return (x, HL_H(f)-.018*(abs(x)/max(.3, HX(f)))**2.6, f)
def ws(u, v):
    """windscreen: u across (-1..1), v up"""
    return (u*lerp(.672, .512, v), lerp(.912-.014*u*u, 1.285-.022*u*u, v)+.012*4*v*(1-v), lerp(.955-.135*u*u, .335-.045*u*u, v)+.018*4*v*(1-v))

def plan(pts):
    """a bumper's outline seen from above, by distance from the middle"""
    P = []
    for i in range(len(pts)-1):                                                            # Catmull-Rom through the points
        a, b, c, d = pts[max(i-1, 0)], pts[i], pts[i+1], pts[min(i+2, len(pts)-1)]
        if i == 0: a = (-c[0], c[1])
        for k in range(12): t = k/12; P.append(tuple(.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t**3) for j in (0, 1)))
    P.append(pts[-1]); s = [0]
    for p, q in zip(P, P[1:]): s.append(s[-1]+math.dist(p, q))
    s = np.array(s); X, Fz = np.array([p[0] for p in P]), np.array([p[1] for p in P]); L = float(s[-1])
    def at(t):
        e = .012; t = abs(t); a, b = max(0, t-e), min(L, t+e)
        x, f = float(np.interp(t, s, X)), float(np.interp(t, s, Fz)); dx, df = float(np.interp(b, s, X)-np.interp(a, s, X)), float(np.interp(b, s, Fz)-np.interp(a, s, Fz)); l = math.hypot(dx, df) or 1
        if t < 1e-6: dx, df, l = 1, 0, 1
        return x, f, dx/l, df/l
    def s_at_f(f): i = np.argsort(Fz); return float(np.interp(f, Fz[i], s[i]))
    def s_at_x(x): return float(np.interp(x, X, s))
    return at, L, s_at_f, s_at_x
fb_at, FL, fb_f, fb_x = plan([(0, 1.928), (.30, 1.926), (.58, 1.916), (.72, 1.902), (.80, 1.872), (.850, 1.810), (.872, 1.72), (.880, 1.60), (.882, 1.46)])
rb_at, RL, rb_f, rb_x = plan([(0, -1.848), (.45, -1.846), (.70, -1.840), (.80, -1.822), (.850, -1.780), (.872, -1.70), (.880, -1.58), (.882, -1.46)])
tl_at, TLN, tl_f, tl_x = plan([(0, -1.810), (.35, -1.810), (.62, -1.809), (.74, -1.805), (.785, -1.792), (.800, -1.765), (.8055, -1.735)])
FBO = pchip([.17, .19, .30, .395, .412, .424, .428, .44, .57, .58], [.075, .058, .030, .013, .0115, .009, .001, 0, 0, .002])
RBO = pchip([.255, .27, .30, .375, .392, .402, .41, .57, .58], [.085, .066, .050, .020, .013, .003, 0, 0, .002])
def bump(at, off, sg):
    def f(s, h): x, fz, dx, df = at(s); o = off(h); n = (-df*sg, dx*sg) if sg > 0 else (-df, dx); nx, nf = (-df, dx); nx, nf = (nx, nf) if nf*sg > 0 or nx > 0 and abs(nx) > abs(nf) else (-nx, -nf); sgn = 1 if s >= 0 else -1; return (sgn*(x-nx*o), h, fz-nf*o)
    return f
fbump, rbump = bump(fb_at, FBO, 1), bump(rb_at, RBO, -1)
def tail(s, h):
    x, f, dx, df = tl_at(s); w = smooth((x-.60)/.19); return ((1 if s >= 0 else -1)*(x-w*(sx(-1.735, .60)-sx(-1.735, h))), h, f+.012*(h-.58)*(1-w))
out_b = lambda c: (lambda p: (p[0], 0, p[2]-c))                                            # outward from a point on the centre line

def arch(c, h0, h1, n=30):
    """the wheel opening from its rear foot (h0) over the top to its front foot (h1)"""
    a0 = math.pi-math.asin((h0-HUB)/RA); a1 = math.asin((h1-HUB)/RA); return [(c+RA*math.cos(lerp(a0, a1, i/n)), HUB+RA*math.sin(lerp(a0, a1, i/n))) for i in range(n+1)]

# ================================================================ panels
uS, uH, uRf, uHt, uT, uF, uRr = (uvB(p) for p in (px_side, px_hood, px_roof, px_hatch, px_tail, px_fb, px_rb))
SB, BT = .287, .571                                    # door bottom, top of the bumpers
NOSE, TAILF = 1.862, -1.735
fa, ra = arch(AX, SB, BT), arch(-AX, BT, SB)
fs, fw = list(np.linspace(.80, NOSE, 19)), list(np.linspace(.80, TAILF, 38)); tops = [(f, top(f)) for f in fs[::-1]+fw[1:]]
hs = list(np.linspace(BT, top(NOSE), 10)); sidepoly = tops+[(TAILF, BT)]+ra+fa+[(NOSE, h) for h in hs[:-1]]
B.drape(PA, sidepoly, side, out_x, lines=[[(-.72, .566), (.76, .566)], [(-.72, .5545), (.76, .5545)], [(-.72, .669), (.80, .669)], [(-.60, .642), (.78, .642)]]+[[(f, Z(f)+d) for f in np.linspace(a, b, 16)] for Z, a, b in ((ZF, .90, 1.84), (ZR, -1.71, -.78)) for d in (.009, -.012)], step=(.070, .050), edge=.072, uv=uS)
for A in (fa, ra):                                     # rolled arch lips, then the wheel tubs
    B.wall(PA, A, side, (-.030, 0, 0), closed=False, step=.05, inward=True, ctr=(A[15][0], HUB), uv=uS)
    c = AX if A is fa else -AX; R2 = RA+.012; rings = []
    for k in (0, 1): rings.append([((.40 if k else (lambda f, h: (sx(f, h) if (h > BT or abs(f) < AX) else .868)-.014)(c+R2*math.cos(t), HUB+R2*math.sin(t))), HUB+R2*math.sin(t), c+R2*math.cos(t)) for t in np.linspace(-.38, math.pi+.38, 19)])
    B.loft(TR, rings, closed=False, col=DRK, flip=True)
    B.poly(TR, rings[1]+[(.40, HUB, c)], [(19, i, i+1) for i in range(18)], col=DRK, flip=True)

# shoulder between wing and bonnet, waist ledge under the windows
def dn(fn, a, b, out): e = 1e-3; n = norm(cross(sub(fn(a+e, b), fn(a-e, b)), sub(fn(a, b+e), fn(a, b-e)))); return n if dot(n, out) > 0 else mul(n, -1)
B.blend(PA, [side(f, top(f)) for f in fs], [dn(side, f, top(f), (1, 0, 0)) for f in fs], [hood(f, XE(f)) for f in fs], [dn(hood, f, XE(f), UP) for f in fs], 5, [uS(f, top(f)) for f in fs], [uS(f, top(f)+.045) for f in fs])
B.blend(PA, [side(f, top(f)) for f in fw], [dn(side, f, top(f), (1, 0, 0)) for f in fw], [gside(f, top(f)+.002) for f in fw], [norm((.35+.65*smooth((-f-.95)/.35), 1-.8*smooth((-f-.95)/.35), 0)) for f in fw], 3, [uS(f, top(f)) for f in fw], [uS(f, top(f)+.014) for f in fw])

# bonnet with four vents
FE = lambda x: 1.872-.010*(x/.752)**2                   # leading edge
CE = lambda x: .985-.150*(x/.70)**2                    # trailing edge
xs = [XE(1.86)*i/14 for i in range(15)]
v1 = [(1.052-.02*(x/.41)**2, x) for x in (0, .14, .28, .41)]+[(1.186-.02*(x/.41)**2, x) for x in (.41, .28, .14, 0)]
v2 = [(1.592, 0), (1.580, .36), (1.690, .36), (1.700, 0)]; v3 = [(1.575, .500), (1.565, .590), (1.672, .566), (1.678, .478)]
# the two middle vents are open at x = 0, so cut them as bites out of the half panel's centre edge
hp = [(CE(x), x) for x in (.08*i for i in range(9))]+[(CE(.722), .722)]+[(f, XE(f)) for f in fs if CE(.722)+.02 < f < FE(XE(1.86))-.01]+[(FE(x), x) for x in reversed(xs)]+[(1.70, 0), v2[2], v2[1], (1.592, 0), (1.186, 0)]+v1[::-1][1:4]+v1[::-1][4:7]+[(1.052, 0)]
hl = []
for a in (.50, .58): pass
B.drape(PA, hp, hood, UP, holes=[v3], step=(.062, .062), edge=.063, uv=uH)
def vent(loop, f0, f1, half, n, mid=None):
    """a sunk black vent with angled slats; half vents run across the centre line"""
    open_ = mid is None
    B.wall(PA, loop, hood, (0, -.016, 0), closed=not open_, uv=uH, ctr=mid or ((f0+f1)/2, 0)); B.drape(TR, loop, hood, UP, step=(.2, .2), edge=.12, col=DRK, off=-.016)
for loop, f0, f1, half, n in ((v1, 1.052, 1.186, .41, 5), (v2, 1.592, 1.70, .36, 5)):
    vent(loop, f0, f1, half, n)
    for i in range(n):
        t = (i+.5)/n; xx = [0, half*.5, half*.985]; bow = .02 if half > .4 else .012; A, C = [], []
        for x in xx:
            f = lerp(f0, f1, t)-bow*(x/half)**2; p = hood(f, x); A.append((x, p[1]+.001, f+.009)); C.append((x, p[1]-.009, f-.0075))
        B.loft(TR, [A, C], closed=False, col=(.028, .028, .030), angle=60, flip=True); B.loft(TR, [C, [add(p, (0, -.006, .004)) for p in C]], closed=False, col=BLK, flip=True)
vent(v3, 1.57, 1.675, .05, 4, mid=(1.622, .533))
for i in range(4):
    t = (i+.5)/4; a = [lerp(v3[0][k], v3[3][k], t) for k in (0, 1)]; b = [lerp(v3[1][k], v3[2][k], t) for k in (0, 1)]
    pa, pb = hood(*a), hood(*b); B.loft(TR, [[add(pa, (0, .001, .008)), add(pb, (0, .001, .008))], [add(pa, (0, -.009, -.007)), add(pb, (0, -.009, -.007))]], closed=False, col=(.028, .028, .030), flip=True)
# bonnet lip rolling down to the grille
xl = xs
lip0, lipn = [hood(FE(x), x) for x in xl], [dn(hood, FE(x), x, UP) for x in xl]; lip1 = [(x, hood(FE(x), x)[1]-.019, FE(x)+.013) for x in xl]
B.blend(PA, lip0, lipn, lip1, [FWD]*15, 4, [uH(FE(x), x) for x in xl], [uH(FE(x)+.02, x) for x in xl])
B.loft(PA, [lip1, [add(p, (0, -.002, -.022)) for p in lip1]], closed=False, uv=[[PLAIN]*4]*14, flip=False); B.loft(PA, [lip1, [add(p, (0, -.002, -.022)) for p in lip1]], closed=False, uv=[[PLAIN]*4]*14, flip=True)
# wing corner closing onto the headlamp panel
B.blend(PA, [side(NOSE, h) for h in hs], [dn(side, NOSE, h, (1, 0, 0)) for h in hs], [(sx(NOSE, h)-.014, h, NOSE+.013) for h in hs], [FWD]*10, 3, [uS(NOSE, h) for h in hs], [uS(NOSE+.015, h) for h in hs])
def herm(a, na, b, nb, seg):                           # the same curve B.blend draws, with its normals
    d = sub(b, a); L = math.sqrt(dot(d, d)); ta, tb = norm(sub(d, mul(na, dot(d, na)))), norm(sub(d, mul(nb, dot(d, nb)))); k = L*1.15; P, N = [], []
    for t in (i/seg for i in range(seg+1)): t2, t3 = t*t, t*t*t; P.append(add(add(mul(a, 2*t3-3*t2+1), mul(ta, (t3-2*t2+t)*k)), add(mul(b, 3*t2-2*t3), mul(tb, (t3-t2)*k)))); N.append(norm(add(mul(na, math.cos(t*math.pi/2)), mul(nb, math.sin(t*math.pi/2)))))
    return P, N
co, cn = herm(side(NOSE, hs[-1]), dn(side, NOSE, hs[-1], (1, 0, 0)), hood(NOSE, XE(NOSE)), dn(hood, NOSE, XE(NOSE), UP), 5)      # the wing's top front corner, rolled in like the edges either side
ci, _ = herm((sx(NOSE, hs[-1])-.014, hs[-1], NOSE+.013), (1, 0, 0), lip1[-1], UP, 5); B.blend(PA, co, cn, ci, [FWD]*6, 3, [PLAIN]*6, [PLAIN]*6)
B.loft(PA, [ci, [add(p, (-.002, -.002, -.043)) for p in ci]], closed=False, uv=[[PLAIN]*4]*5, flip=False)
B.loft(PA, [[(sx(NOSE, h)-.014, h, NOSE+.013) for h in hs], [(sx(NOSE, h)-.016, h, NOSE-.030) for h in hs]], closed=False, uv=[[PLAIN]*4]*9, flip=False)

# roof, tailgate, rear quarters
rp = [(-1.030, 0), (.338, 0)]+[(.338-.045*(x/.512)**2, x) for x in (.13, .26, .39, .50)]+[(.28, .532)]+[(f, .538) for f in np.linspace(.15, -1.030, 9)]
B.drape(PA, rp, roof, UP, step=(.11, .075), edge=.09, uv=uRf)
def ring(fn, a, b, seg): return [fn(lerp(a[0], b[0], i/seg), lerp(a[1], b[1], i/seg)) for i in range(seg+1)]
gl = [(-1.105, 0), (-1.632, 0), (-1.632, .50), (-1.622, .592), (-1.595, .618), (-1.15, .497), (-1.118, .480), (-1.105, .44)]   # rear screen
hfs = list(np.linspace(-1.030, -1.790, 12))
LI = lambda h: lerp(.648, .702, (h-.574)/.298)
TT = .872
sv = [.058*i for i in range(11)]+[.625, .67, .715, .755, .79, .825, TLN]
rid0 = []
for s in sv: p = tail(s, TT); k = min(1, p[0]/tail(tl_x(.79), TT)[0]); rid0.append(p)
def ridgeTop(p): x = min(p[0], HX(-1.790)); return hatch(-1.790, x)
B.blend(PA, rid0, [dn(tail, s, TT, (tail(s, TT)[0]**9*.5, 0, -1)) for s in sv], [ridgeTop(p) for p in rid0], [norm((0, 1, -.35))]*len(sv), 3, [uT(s, TT) for s in sv], [uT(s, TT+.02) for s in sv])
gate = [(-1.030, 0)]+[gl[0]]+gl[::-1][0:6]+[gl[1]]+[(-1.790, p[0]) for p in rid0 if p[0] < HX(-1.790)-.004]+[(f, HX(f)) for f in hfs[::-1]]
B.drape(PA, gate, hatch, UP, step=(.085, .085), edge=.08, uv=uHt)
quarter = [(-.985, 1.272), (-1.030, HL_H(-1.030)-.026)]+[(f, HL_H(f)-.026) for f in hfs[1:]]+[(-1.790, top(-1.79)+.0005), (-1.352, top(-1.352)+.002)]
B.drape(PA, quarter, gside, out_x, step=(.075, .06), edge=.06, uv=uS)
B.blend(PA, [gside(f, HL_H(f)-.026) for f in hfs], [dn(gside, f, HL_H(f)-.026, (1, 0, 0)) for f in hfs], [hatch(f, HX(f)) for f in hfs], [dn(hatch, f, HX(f)-.01, UP) for f in hfs], 3, [uS(f, HL_H(f)-.026) for f in hfs], [uS(f, HL_H(f)-.005) for f in hfs])
# tail ridge, rear panel with lamp and plate openings
lamp = [(LI(.574), .574), (TLN-.004, .574), (TLN-.004, .868), (LI(.868), .868)]
plate = [(0, .672), (.372, .672), (.372, .858), (0, .858)]
tp = [(0, BT), (TLN, BT)]+[(s, TT) for s in sv[::-1]]+[(0, .858), (.372, .858), (.372, .672), (0, .672)]
B.drape(PA, tp, tail, lambda p: (p[0]**9, 0, -1), holes=[lamp], step=(.08, .06), edge=.06, uv=uT)
B.wall(PA, [(0, .672), (.372, .672), (.372, .858), (0, .858)], tail, (0, 0, .026), closed=False, ctr=(0, .765), uv=plain); B.drape(PA, plate, lambda s, h: add(tail(s, h), (0, 0, .026)), BACK, step=(.4, .2), edge=.4, uv=plain)

# lamps: raised lens in three bands, dark surround
def lens(s, h): p = tail(s, h); return p
ro = lambda p: (p[0]**9, 0, -1)
B.wall(TR, lamp, tail, lambda p: (.0, 0, .02), col=BLK, step=.05)
B.drape(TR, lamp, tail, ro, step=(.06, .15), edge=.05, col=BLK, off=-.0015)
for h0, h1, m in ((.576, .691, TL), (.692, .789, DE), (.790, .866, TL)):
    q = [(LI(h0)+.004, h0), (TLN-.007, h0), (TLN-.007, h1), (LI(h1)+.004, h1)]; u = uvD('tail', 3); U = lambda s, h: u((s-.645)/(TLN-.645), (h-.574)/.296)
    B.drape(m, q, lens, ro, step=(.035, .06), edge=.035, uv=U, off=.006); B.wall(m, q, lambda s, h: add(lens(s, h), mul(dn(lens, s, h, ro(lens(s, h))), .006)), lambda p: (0, 0, .008), inward=False, uv=U, step=.05)
for s, h in ((.735, .858), (.685, .715), (.80, .715), (.735, .585)): B.lathe(TR, [(.0045, 0), (.0045, .0025), (0, .003)], add(tail(s, h), mul(dn(tail, s, h, ro(tail(s, h))), .006)), dn(tail, s, h, ro(tail(s, h))), 6, col=BLK)

# number plate, its lamps, boot handle, badges
u = uvD('plate', 2); pf = -1.792; B.poly(DE, [(.262, .700, pf), (-.262, .700, pf), (-.262, .814, pf), (.262, .814, pf)], [(0, 1, 2, 3)], uv=[[u(0, 0), u(1, 0), u(1, 1), u(0, 1)]], mirror=False, flip=False)
B.box(PA, (0, .757, pf+.006), (.55, .135, .010), .004, uv=None, mirror=False); B.parts[PA].uv[-200:] = [PLAIN if uv == (0, 0) else uv for uv in B.parts[PA].uv[-200:]]
u = uvD('fog', 4); B.poly(HL, [(.352, .685, pf-.012), (.304, .685, pf-.012), (.304, .848, pf-.012), (.352, .848, pf-.012)], [(0, 1, 2, 3)], uv=[[u(0, 0), u(1, 0), u(1, 1), u(0, 1)]]); B.box(TR, (.328, .7665, pf-.003), (.054, .170, .016), .003, col=GREY)
B.box(TR, (.11, .846, pf+.004), (.13, .012, .02), .002, col=BLK)
B.box(TR, (0, .608, -1.812), (.158, .062, .014), .005, col=BLK, mirror=False); B.box(TR, (0, .603, -1.8195), (.118, .030, .006), .003, col=GREY, mirror=False); B.lathe(ME, [(.007, 0), (.007, .004), (0, .005)], (-.048, .608, -1.822), BACK, 8, col=CHR, mirror=False)
def decal(name, pts, off=.0015, m=DE): u = uvD(name, 1); B.poly(m, pts, [(0, 1, 2, 3)], uv=[[u(0, 0), u(1, 0), u(1, 1), u(0, 1)]], mirror=False); return pts
for nme, x0, x1 in (('delta', .622, .492), ('integrale', -.418, -.612)): z = -1.8125; decal(nme, [(x0, .586, z), (x1, .586, z), (x1, .634, z), (x0, .634, z)]); B.box(TR, ((x0+x1)/2, .610, z+.0025), (abs(x0-x1)+.002, .050, .004), col=(.01, .008, .12), mirror=False)
a = hatch(-1.722, 0); d = norm(sub(hatch(-1.70, 0), hatch(-1.74, 0))); n = dn(hatch, -1.72, .01, UP); o = add(a, mul((0, n[1], n[2]), .002))
decal('shield', [add(o, add((.023, 0, 0), mul(d, -.027))), add(o, add((-.023, 0, 0), mul(d, -.027))), add(o, add((-.023, 0, 0), mul(d, .027))), add(o, add((.023, 0, 0), mul(d, .027)))])

# ================================================================ glass and its frames
WG = (1, 1, 1)
B.drape(GL, [(0, .035), (.955, .035), (.955, .965), (0, .965)], lambda u, v: ws(u, v), (0, 1, 1), step=(.16, .17), edge=.16)
def band(fn, outer, inner, n_out, lift, m=TR, col=RUB, uv=None):
    """a rubber seal: from outside edge, over a small ridge, to the glass"""
    mid = [tuple(lerp(a, b, .5) for a, b in zip(p, q)) for p, q in zip(outer, inner)]
    A = [fn(*p) for p in outer]; C = [fn(*p) for p in inner]; M = [add(fn(*p), mul(n_out, lift)) for p in mid]
    for fl in (False,): pass
    V = A+M+C; n = len(A); F = []
    for r in (0, 1): F += [(r*n+i, r*n+i+1, (r+1)*n+i+1, (r+1)*n+i) for i in range(n-1)]
    g = cross(sub(V[1], V[0]), sub(V[n], V[0])); B.poly(m, V, F, angle=75, col=col, flip=dot(g, n_out) < 0)
wo = [(0, 0), (.33, 0), (.66, 0), (.96, .0), (1, .035), (1, .33), (1, .66), (1, .965), (.96, 1), (.66, 1), (.33, 1), (0, 1)]; wi = [(0, .045), (.33, .045), (.66, .045), (.93, .045), (.955, .07), (.955, .33), (.955, .66), (.955, .93), (.93, .955), (.66, .955), (.33, .955), (0, .955)]
band(ws, wo, wi, norm((0, .75, .65)), .008)
# black side frame (doors, pillars, louvre panel) with the three windows cut out
gA = [(.800, .8755), (.720, .940), (.600, 1.036), (.480, 1.131), (.360, 1.225), (.308, 1.262), (.270, 1.272)]
frame = gA+[(-.985, 1.272), (-1.352, .8785)]
g1 = [(.596, .889), (.596, .975), (.262, 1.240), (.235, 1.250), (-.236, 1.253), (-.196, .889)]; g2 = [(-.298, .890), (-.310, 1.253), (-.845, 1.253), (-.862, .890)]; g3 = [(-.886, .892), (-.880, 1.238), (-1.172, .892)]
B.drape(TR, frame, gside, out_x, holes=[g1, g2, g3], step=(.2, .2), edge=.12, col=BLK)
for g in (g1, g2, g3):
    B.drape(GL, g, gside, out_x, step=(.3, .13), edge=.2, off=-.010); B.wall(TR, g, gside, (-.012, 0, 0), col=RUB, step=.2)
for k in range(4):                                     # louvre ribs on the rear pillar
    a, b = (lerp(-.905, -.980, k/3), 1.262), (lerp(-1.222, -1.336, k/3), .888); n = norm((1, .42, 0)); w = .0055
    pa, pb = gside(*a), gside(*b); B.loft(TR, [[add(pa, (0, 0, w)), add(pa, mul(n, .011)), add(pa, (0, 0, -w))], [add(pb, (0, 0, w)), add(pb, mul(n, .011)), add(pb, (0, 0, -w))]], closed=False, col=(.022, .022, .024), angle=20, flip=True)
for a, b in (((-.222, .88), (-.268, 1.262)), ((-.248, .88), (-.290, 1.262))): pa, pb = gside(*a), gside(*b); B.tube(TR, [add(pa, (.002, 0, 0)), add(pb, (.002, 0, 0))], .005, 5, False, col=GREY)
# painted windscreen pillar, and the drip rail that runs up it and along the roof
vv = [0, .17, .34, .5, .67, .84, 1]; pil = pchip([0, 1], [0, 1]); gp = pchip([p[1] for p in gA[:6]], [p[0] for p in gA[:6]])
Aw = [ws(1, v) for v in vv]; As = [gside(gp(lerp(.8755, 1.262, v)), lerp(.8755, 1.262, v)) for v in vv]
B.blend(PA, Aw, [norm((.35, .6, .7))]*7, As, [norm((.85, .25, .3))]*7, 3, [PLAIN]*7, [PLAIN]*7)
rail = [add(p, (.004, .003, .002)) for p in As[:-1]]+[(.549, 1.277, .245), (.552, 1.281, .0), (.553, 1.284, -.35), (.553, 1.284, -.70), (.551, 1.277, -1.00), (.556, 1.262, -1.045)]
B.tube(TR, rail, .0125, 6, col=BLK)
fr = [.28, .15, 0, -.2, -.45, -.7, -.9, -1.03]; B.loft(TR, [[roof(f, .536) for f in fr], [gside(f, 1.271) for f in fr]], closed=False, col=BLK, flip=True); B.loft(TR, [[roof(f, .536) for f in fr], [gside(f, 1.271) for f in fr]], closed=False, col=BLK, flip=False)
# rear screen and seal
B.drape(GL, gl, hatch, UP, step=(.16, .16), edge=.2, off=-.003)
go = gl[:1]+gl[::-1][:6]+[gl[1]]; gi = []; cg = (-1.37, .0)
for f, x in go: gi.append((cg[0]+(f-cg[0])*.935, x*.955))
band(hatch, go, gi, norm((0, .85, -.5)), .008)
for i in range(9):                                     # heater lines
    f = lerp(-1.17, -1.585, i/8); w = HX(f)*.80; P = [add(hatch(f, x), (0, -.0035, 0)) for x in (0, w*.5, w)]; B.loft(TR, [[add(p, (0, .0008, .0011)) for p in P], [add(p, (0, -.0008, -.0011)) for p in P]], closed=False, col=(.16, .05, .03), flip=True)
o = add(hatch(-1.585, -.42), (0, .003, 0)); d = norm(sub(hatch(-1.5, .42), hatch(-1.6, .42))); decal('sticker', [add(o, (0.05, 0, 0)), add(o, (-.07, 0, 0)), add(add(o, (-.07, 0, 0)), mul(d, .045)), add(add(o, (.05, 0, 0)), mul(d, .045))])
# cowl: the black scuttle between bonnet and screen
cx = [0, .2, .4, .56, .672]; cow = [[hood(CE(x)+.004, x) for x in cx], [add(hood(CE(x)-.004, x), (0, -.014, 0)) for x in cx], [add(ws(x/.672, 0), (0, -.006, .004)) for x in cx]]
B.loft(TR, cow, closed=False, col=BLK, flip=True); B.poly(TR, [hood(CE(.722), .722), side(.80, top(.80)), gside(.80, .8755), ws(1, 0), hood(CE(.672), .672)], [(0, 1, 2), (0, 2, 3), (0, 3, 4)], col=BLK, flip=False); B.poly(TR, [hood(CE(.722), .722), side(.80, top(.80)), gside(.80, .8755), ws(1, 0), hood(CE(.672), .672)], [(0, 1, 2), (0, 2, 3), (0, 3, 4)], col=BLK, flip=True)

# ================================================================ nose: lamp panels, grille, lamp pod
NF = 1.864
hpn = [(.440, BT-.004)]+[(sx(NOSE, h)-.012, h) for h in (BT-.004, .63, .69, .735)]+[(.748, .7665), (.440, .774)]
fz = lambda x, h: (x, h, NF-.020*(x/.75)**2); L1, L2 = (.698, .681), (.549, .688)
B.drape(TR, hpn, fz, FWD, holes=[circle(L1, .0695, 20), circle(L2, .0695, 20)], step=(.3, .3), edge=.2, col=BLK)
for c in (L1, L2):
    o = fz(*c); u = uvD('lens', 6)
    B.lathe(TR, [(.0695, 0), (.0725, .006), (.0695, .011), (.0635, .009)], o, FWD, 24, col=GREY); B.wall(TR, circle(c, .073, 20), fz, (0, 0, -.02), col=BLK) if False else None
    B.lathe(HL, [(.0640, .004), (.0475, .012), (.0247, .0165), (0, .018)], o, FWD, 24, uv=lambda i, j, s, u=u: (lambda r, a: u(.5-.5*r*math.sin(a)*1, .5+.5*r*math.cos(a)))((1, .74, .385, 0)[i], 2*math.pi*j/s))
B.poly(TR, [fz(*p) for p in ((.622, .760), (.652, .760), (.637, .735))], [(0, 2, 1)], col=DRK); 
for (a0, b0, a1, b1) in ((.475, .584, .770, .600),): u = uvD('mesh'); q = [(a0, b0), (a1, b0), (a1-.015, b1), (a0+.015, b1)]; B.poly(DE, [add(fz(*p), (0, 0, .0015)) for p in q], [(0, 1, 2, 3)], uv=[[u(0, 0), u(.9, 0), u(.9, .05), u(0, .05)]], flip=False)
B.poly(TR, [(.44, BT, NF-.07), (0, BT, NF-.07), (0, .77, NF-.07), (.44, .77, NF-.07)], [(0, 1, 2, 3)], col=DRK, flip=True); B.poly(TR, [(.44, BT, NF-.07), (.44, BT, NF), (.44, .768, NF), (.44, .768, NF-.07)], [(0, 1, 2, 3)], col=DRK, flip=True)
for i in range(7): B.box(TR, (.0, lerp(.590, .765, i/6), NF-.030), (.87, .010, .030), .002, col=(.02, .02, .021), mirror=False)
# the pod: plate with four lamps and six lightening holes, rolled hood, two stays
PZ, PH, PR = 1.972, .7335, .098
def stad(r, n=12): return [(.345+r*math.cos(a), PH+r*math.sin(a)) for a in np.linspace(-math.pi/2, math.pi/2, n+1)]
PLx = (.118, .346); pod = [(0, PH-PR)]+stad(PR)+[(0, PH+PR)]
half_hole = lambda h: [(.036*math.sin(a), h+.036*math.cos(a)) for a in np.linspace(0, math.pi, 9)]
podp = [(0, PH-PR)]+stad(PR)+[(0, PH+PR)]+half_hole(PH+.063)+half_hole(PH-.063)
pz = lambda x, h: (x, h, PZ)
B.drape(PA, podp, pz, FWD, holes=[circle((.232, PH+.063), .036, 14), circle((.232, PH-.063), .036, 14)], step=(.2, .2), edge=.06, uv=plain); B.drape(TR, pod, lambda x, h: (x, h, PZ-.006), BACK, step=(.5, .5), edge=.08, col=GREY)
for c in ((.232, PH+.063), (.232, PH-.063)): B.drape(TR, circle(c, .036, 14), lambda x, h: (x, h, PZ-.004), FWD, step=(.5, .5), edge=.1, col=DRK)
for s in (1, -1): hh = half_hole(PH+.063*s); B.poly(TR, [(p[0], p[1], PZ-.004) for p in hh], [tuple(range(9))], col=DRK, flip=True); B.poly(TR, [(p[0], p[1], PZ-.004) for p in hh], [tuple(range(9))], col=DRK, flip=False)
ho = [(0, PH+PR+.004)]+[(.345+(PR+.004)*math.cos(a), PH+(PR+.004)*math.sin(a)) for a in np.linspace(math.pi/2, -.25, 12)]
for k, (r0, fl) in enumerate(((0, True), (.004, False))):
    H = [[(min(p[0], .345)+(p[0]-min(p[0], .345))*(1-r0/(PR+.004)), PH+(p[1]-PH)*(1-r0/(PR+.004)), z) for i, p in enumerate(ho)] for z in (PZ-.085, PZ-.02, PZ+.040, PZ+.062)]
    for r, dr in ((0, -.018), (3, -.004)): H[r] = [(p[0], p[1]+(dr if i < 8 else dr*.2), p[2]) for i, p in enumerate(H[r])]
    B.loft(PA, H, closed=False, angle=60, uv=[[PLAIN]*4]*(3*(len(ho)-1)), flip=fl)
B.prism(PA, [(PZ-.012, .70), (PZ+.030, .69), (PZ-.008, .585), (1.905, .577), (1.895, .592), (PZ-.04, .625), (PZ-.05, .70)], .446, .452, 0, uv=None)
P = B.parts[PA]; P.uv = [PLAIN if t == (0, 0) else t for t in P.uv]
for x in PLx:
    o = (x, PH, PZ+.012); u = uvD('lens', 6)
    B.lathe(TR, [(.0, -.075), (.045, -.070), (.076, -.030), (.086, .002)], o, FWD, 20, col=BLK); B.lathe(ME, [(.086, .0), (.0895, .006), (.0865, .013), (.079, .012)], o, FWD, 28, col=CHR)
    B.lathe(HL, [(.0795, .0105), (.060, .019), (.032, .0245), (0, .0265)], o, FWD, 28, uv=lambda i, j, s, u=u: (lambda r, a: u(.5-.5*r*math.sin(a), .5+.5*r*math.cos(a)))((1, .755, .40, 0)[i], 2*math.pi*j/s)); B.box(TR, (x, PH-.0945, PZ+.016), (.016, .012, .018), .002, col=BLK)

# ================================================================ bumpers
farch = [(fb_f(AX+math.sqrt(max(0, RA*RA-(h-HUB)**2))+.004), h) for h in np.linspace(.575, .235, 9)]
FT = [(s, .578) for s in np.linspace(0, farch[0][0], 28)]
ind = [(fb_x(.752), .414), (fb_x(.848), .414), (fb_x(.848), .500), (fb_x(.752), .500)]; blank = [(.470, .414), (fb_x(.742), .414), (fb_x(.742), .500), (.492, .500)]
cm = [(0, .352), (.398, .352), (.418, .497), (0, .497)]; fog = rrect(.552, .222, .700, .338, .008, 1); lg = [(0, .222), (.536, .222), (.540, .338), (0, .338)]
fbp = FT+farch[1:]+[(fb_x(.80), .200), (fb_x(.70), .182), (.35, .178), (0, .178), (0, .222)]+lg[1:3]+[(0, .338), (0, .352)]+cm[1:3]+[(0, .497)]
ob = out_b(1.3)
B.drape(PA, fbp, fbump, ob, holes=[ind, blank, fog], step=(.07, .05), edge=.05, uv=uF)
tps = [s for s, _ in FT]; B.loft(PA, [[fbump(s, .578) for s in tps], [add(fbump(s, .583), mul(norm((-fbump(s, .58)[0], 0, 1.2-fbump(s, .58)[2])), .010)) for s in tps], [add(fbump(s, .580), mul(norm((-fbump(s, .58)[0], 0, 1.2-fbump(s, .58)[2])), .085)) for s in tps]], closed=False, angle=60, uv=[[PLAIN]*4]*(2*(len(tps)-1)), flip=False)
inn = lambda d: (lambda p: mul(norm((-p[0], 0, 1.2-p[2])), d))
for lp, cl in ((ind, True), (blank, True), (fog, True), (cm, False), (lg, False)): B.wall(PA, lp, fbump, inn(.028), closed=cl, uv=uF, ctr=None if cl else (0, (lp[0][1]+lp[2][1])/2))
sink = lambda d: (lambda s, h: add(fbump(s, h), inn(d)(fbump(s, h))))
B.drape(TR, ind, sink(.006), ob, step=(.04, .1), edge=.04, col=AMB); B.wall(TR, [(fb_x(.754), .416), (fb_x(.846), .416), (fb_x(.846), .498), (fb_x(.754), .498)], sink(.006), inn(.02), inward=False, col=AMB)
u = uvD('mesh'); um = lambda s, h: u((s*3.2) % 1 if False else min(1, s*2.35), min(1, max(0, (h-.35)*2.35)))
B.drape(TR, blank, sink(.010), ob, step=(.1, .1), edge=.1, col=(.02, .02, .021)); B.drape(DE, [(.492, .418), (.585, .418), (.585, .496), (.500, .496)], sink(.0085), ob, step=(.2, .2), edge=.2, uv=um)
B.lathe(TR, [(.023, 0), (.023, .005), (.018, .006), (.016, .002), (0, .002)], sink(.010)(.655, .466), norm((.12, 0, 1)), 14, col=GREY)
B.drape(DE, cm, sink(.030), ob, step=(.2, .2), edge=.15, uv=um)
for x in (0, .222): B.box(TR, add(sink(.018)(x, .4245), (0, 0, 0)), (.016, .146, .016), .003, col=(.03, .03, .032), mirror=x > 0); [B.lathe(ME, [(.005, 0), (0, .003)], add(sink(.009)(x, h), (0, 0, 0)), FWD, 6, col=STEEL, mirror=x > 0) for h in (.362, .486)]
B.drape(TR, [(0, .215), (.545, .215), (.545, .343), (0, .343)], sink(.085), ob, step=(.3, .2), edge=.3, col=DRK)
for h in (.255, .297): B.loft(PA, [[add(sink(.006)(s, h), (0, dy, dz)) for dy, dz in ((.0045, 0), (-.0045, 0), (-.0045, -.018), (.0045, -.018))] for s in (0, .18, .36, .54)], True, False, angle=30, uv=[[PLAIN]*4]*12)
for s in (0, .104, .208, .312, .416, .50): 
    a, b = sink(.004)(s, .222), sink(.004)(s, .338); B.loft(PA, [[add(p, (dx, 0, dz)) for dx, dz in ((.004, 0), (-.004, 0), (-.004, -.020), (.004, -.020))] for p in (a, b)], True, False, angle=30, uv=[[PLAIN]*4]*4, mirror=s > 0)
ff = rrect(.556, .226, .696, .334, .008, 1); B.drape(TR, ff, sink(.006), ob, step=(.2, .2), edge=.2, col=BLK); gg = rrect(.570, .239, .682, .321, .018, 2); u = uvD('fog', 6); B.drape(HL, gg, sink(-.002), ob, step=(.06, .06), edge=.06, uv=lambda s, h: u(1-(s-.57)/.112, (h-.239)/.082)); B.wall(TR, gg, sink(-.002), inn(.01), inward=False, col=GREY)
# skid bar and sump guard
B.tube(ME, [(0, .168, 1.858), (.40, .168, 1.850), (.545, .170, 1.832)], .019, 8, col=(.34, .34, .33)); B.loft(ME, [[(x, .165, 1.84), (x, .150, 1.55), (x, .160, 1.0)] for x in (.46, -.46)], closed=False, col=(.28, .28, .27), mirror=False, flip=False); B.loft(ME, [[(x, .165, 1.84), (x, .150, 1.55), (x, .160, 1.0)] for x in (.46, -.46)], closed=False, col=(.28, .28, .27), mirror=False, flip=True)
B.poly(TR, [add(fbump(.44+.0, .182), (0, .0, -.0)), add(fbump(.475, .182), (0, 0, 0)), add(fbump(.458, .205), (0, 0, 0))], [(0, 1, 2)], col=BLK)

rarch = [(rb_f(-AX-math.sqrt(max(0, RA*RA-(h-HUB)**2))-.004), h) for h in np.linspace(.575, .300, 8)]
RT = [(s, .578) for s in np.linspace(0, rarch[0][0], 26)]
EX = .604; notch = [(EX+.078*math.cos(a), .262+.085*math.sin(a)) for a in np.linspace(0, math.pi, 9)]; tow = rrect(0, .334, .068, .384, .004, 1)
towh = [(0, .334), (.068, .334), (.068, .384), (0, .384)]
rbody = lambda nt: RT+rarch[1:]+[(rb_x(.80), .278), (rb_x(.72), .262)]+(notch if nt else [])+[(.35, .260), (0, .260), (0, .334), (.068, .334), (.068, .384), (0, .384)]
orb = out_b(-1.2); rr = lambda s, h: rbump(s, h)
flipx = lambda fn: (lambda s, h: (lambda p: (-p[0], p[1], p[2]))(fn(s, h)))
B.drape(PA, rbody(True), rr, orb, step=(.08, .055), edge=.055, uv=uRr, mirror=False); B.drape(PA, rbody(False), flipx(rr), orb, step=(.08, .055), edge=.055, uv=uRr, mirror=False)
ts = [s for s, _ in RT]; rin = lambda d: (lambda p: mul(norm((-p[0], 0, -1.1-p[2])), d))
B.loft(PA, [[rbump(s, .578) for s in ts], [add(rbump(s, .583), rin(.010)(rbump(s, .58))) for s in ts], [add(rbump(s, .580), rin(.07)(rbump(s, .58))) for s in ts]], closed=False, angle=60, uv=[[PLAIN]*4]*(2*(len(ts)-1)), flip=True)
B.wall(PA, towh, rbump, (0, 0, .03), closed=False, ctr=(0, .36), uv=uRr); B.poly(TR, [(.07, .33, -1.80), (-.07, .33, -1.80), (-.07, .39, -1.80), (.07, .39, -1.80)], [(0, 1, 2, 3)], col=(.05, .02, .015), mirror=False)
B.tube(ME, [(-.052, .372, -1.80), (-.052, .358, -1.845), (-.03, .350, -1.862), (.03, .350, -1.862), (.052, .358, -1.845), (.052, .372, -1.80)], .008, 6, col=(.03, .03, .03), mirror=False)
B.wall(PA, notch, rbump, (0, 0, .05), closed=False, ctr=(EX, .25), uv=uRr, mirror=False)
B.poly(TR, [(.70, .285, -1.60), (-.70, .285, -1.60), (-.70, .285, -1.77), (.70, .285, -1.77)], [(0, 1, 2, 3)], col=DRK, mirror=False, flip=False); B.poly(TR, [(.70, .285, -1.60), (-.70, .285, -1.60), (-.70, .285, -1.77), (.70, .285, -1.77)], [(0, 1, 2, 3)], col=DRK, mirror=False, flip=True)
B.lathe(ME, [(.040, -.36), (.052, -.10), (.0565, -.085), (.0565, .0), (.0535, .003), (.0505, .0), (.0505, -.12), (0, -.12)], (EX, .282, -1.885), norm((0, -.03, -1)), 22, col=(.46, .30, .24), mirror=False)

# ================================================================ sills, doors, body furniture
sl = np.linspace(-AX+RA+.006, AX-RA-.006, 14); sec = [(.004, .292), (.016, .284), (.020, .262), (.017, .215), (.004, .198), (-.05, .195)]
B.loft(PA, [[(min(sx(f, .30), P_(f)+.012)+o, h, f) for o, h in sec] for f in sl], closed=False, angle=50, uv=[[uS(sl[i], sec[j][1]), uS(sl[i], sec[j+1][1]), uS(sl[i+1], sec[j+1][1]), uS(sl[i+1], sec[j][1])] for i in range(13) for j in range(5)], flip=True)
for f in (sl[0], sl[-1]): q = [(min(sx(f, .30), P_(f)+.012)+o, h, f) for o, h in sec]+[(.72, .292, f)]; B.poly(TR, q, [tuple(range(7))], col=BLK, flip=False); B.poly(TR, q, [tuple(range(7))], col=BLK, flip=True)
MAIN = B; B = Model()                               # small fittings: kept apart so their shadows don't blotch the panels under them
def on_side(m, poly, off, depth, col, step=.05):
    """a raised moulding on the body side"""
    B.drape(m, poly, side, out_x, step=(.1, .1), edge=step, col=col, off=off); B.wall(m, poly, lambda f, h: add(side(f, h), (off, 0, 0)), (-depth, 0, 0), inward=False, col=col, step=step)
for f0, f1, h0, h1, lk in ((-.212, -.036, .760, .829, True), (-1.152, -.976, .786, .855, False)):
    on_side(TR, rrect(f0, h0, f1, h1, .006, 1), .008, .010, (.022, .022, .024)); on_side(TR, rrect(f0+.006, h0+.010, lerp(f0, f1, .60), h1-.008, .004, 1), .0095, .003, (.008, .008, .009)); on_side(TR, rrect(f0+.010, h1-.030, lerp(f0, f1, .58), h1-.011, .003, 1), .018, .010, (.035, .035, .037))
    if lk: B.lathe(ME, [(.010, 0), (.010, .004), (.0, .005)], add(side(lerp(f0, f1, .82), (h0+h1)/2), (.008, 0, 0)), (1, .1, 0), 10, col=CHR)
on_side(TR, [(.818, .562), (.836, .562), (.842, .590), (.842, .664), (.824, .668)], .005, .008, DRK)
n = dn(side, .916, .752, (1, 0, 0)); B.lathe(TR, [(.019, -.002), (.019, .006), (.0, .006)], side(.916, .752), n, 12, col=BLK); B.lathe(TR, [(.016, .006), (.0135, .018), (0, .021)], side(.916, .752), n, 12, col=AMB)
n = dn(side, -1.552, .796, (1, 0, 0)); B.lathe(TR, [(.043, -.004), (.043, .005), (.038, .008), (.030, .0075), (.027, .011), (0, .012)], side(-1.552, .796), n, 22, col=(.03, .03, .032), mirror=False)
for i in range(8): a = i*math.pi/4; B.lathe(ME, [(.0032, .007), (0, .0105)], add(side(-1.552, .796), (0, .0345*math.cos(a), .0345*math.sin(a))), n, 5, col=STEEL, mirror=False)
for f in (-.262,):                                     # pillar shields
    for sg in (1, -1): p = gside(f, .902); u = uvD('shield'); q = [(sg*(p[0]+.0065), .884, f-.017*sg), (sg*(p[0]+.0065), .884, f+.017*sg), (sg*(p[0]-.010), .924, f+.017*sg), (sg*(p[0]-.010), .924, f-.017*sg)]; B.poly(DE, q, [(0, 1, 2, 3)], uv=[[u(1, 0), u(0, 0), u(0, 1), u(1, 1)]], mirror=False, flip=dot(cross(sub(q[1], q[0]), sub(q[3], q[0])), (sg, 0, 0)) < 0)
# door mirrors
mr = []
for x, f0, f1, h0, h1 in ((.735, .600, .742, .870, .925), (.775, .600, .735, .862, .948), (.860, .590, .690, .858, .960), (.888, .588, .655, .864, .954), (.896, .590, .628, .880, .938)): c = .018; mr.append([(x, h0+c, f1), (x, h1-c*1.6, f1-.012), (x, h1, f1-.045 if f1-f0 > .06 else f1-.018), (x, h1, f0+.008), (x, h1-c*.5, f0), (x, h0+c*.5, f0), (x, h0, f0+.008), (x, h0, f1-.03 if f1-f0 > .06 else f1-.014)])
B.loft(PA, mr, True, True, angle=42, uv=None); P = B.parts[PA]; P.uv = [PLAIN if t == (0, 0) else t for t in P.uv]
B.poly(TR, [(.750, .868, .586), (.886, .868, .583), (.886, .950, .583), (.770, .950, .586)], [(0, 1, 2, 3)], col=BLK, flip=False); B.poly(TR, [(.750, .868, .586), (.886, .868, .583), (.886, .950, .583), (.770, .950, .586)], [(0, 1, 2, 3)], col=BLK, flip=True); B.poly(ME, [(.760, .876, .5815), (.878, .876, .5795), (.878, .942, .5795), (.777, .942, .5815)], [(0, 1, 2, 3)], col=(.75, .80, .86), flip=True)
# mud flaps
for f, x0, x1, h0, h1, lean, rear in ((AX-.435, .60, .885, .085, .40, -.030, False), (-AX-.420, .585, .905, .085, .42, -.045, True)):
    c = .03; q = [(x0, h0+c), (x0+c, h0), (x1-c, h0), (x1, h0+c), (x1, lerp(h0, h1, .50)), (x1-.07, h1), (x0, h1)]; fz_ = lambda h: f+lean*(1-(h-h0)/(h1-h0)); fr_ = [(x, h, fz_(h)+.004) for x, h in q]; bk = [(x, h, fz_(h)-.004) for x, h in q]
    B.loft(TR, [fr_, bk], True, True, col=(.020, .020, .021), angle=30)
    if rear or True:
        u = uvD('sprinter', 2)
        for sg in (1, -1): a, b = (x0+.03, x1-.03); a, b = (b, a) if sg > 0 else (-a, -b); w = lambda h: fz_(h)-.0052; hh = h0+.025; ht = abs(b-a)*.25; B.poly(DE, [(a, hh, w(hh)), (b, hh, w(hh)), (b, hh+ht, w(hh+ht)), (a, hh+ht, w(hh+ht))], [(0, 1, 2, 3)], uv=[[u(0, 0), u(1, 0), u(1, 1), u(0, 1)]], mirror=False, flip=False)
# roof spoiler: cambered blade, end plates, stays, lettering on both faces
blade = [(-1.010, 1.314), (-1.055, 1.332), (-1.130, 1.357), (-1.215, 1.384), (-1.296, 1.412), (-1.301, 1.405), (-1.282, 1.372), (-1.248, 1.322), (-1.160, 1.309), (-1.050, 1.304)]
br = [[(x, h-.016*(abs(x)/.56)**2.5, f) for f, h in blade] for x in (0, .19, .37, .50, .560)]
B.loft(PA, br, True, False, angle=50, uv=None); B.prism(PA, [(-1.000, 1.286), (-1.060, 1.318), (-1.130, 1.350), (-1.215, 1.376), (-1.304, 1.408), (-1.306, 1.358), (-1.262, 1.290), (-1.215, 1.252), (-1.165, 1.262), (-1.085, 1.270)], .556, .580, .006)
B.prism(PA, [(-1.160, 1.212), (-1.300, 1.208), (-1.318, 1.150), (-1.295, 1.122)], .555, .572, .003); B.tube(TR, [(.562, 1.20, -1.225), (.566, 1.28, -1.228)], .012, 6, col=BLK)
P = B.parts[PA]; P.uv = [PLAIN if t == (0, 0) else t for t in P.uv]
u = uvD('martini', 2)
for pts, rev in (((((-1.085, 1.3421)), ((-1.270, 1.4030))), True), (((-1.2985, 1.4005), (-1.252, 1.3280)), False)):
    xs_ = np.linspace(.47, -.47, 9); V, F, U = [], [], []; off = (0, .0025, 0) if rev else (0, -.0015, -.0035)
    for x in xs_:
        for f, h in (pts[::-1]): V.append(add((x, h-.016*(abs(x)/.56)**2.5, f), off))
    for i in range(8): F.append((2*i, 2*i+2, 2*i+3, 2*i+1)); a, b = i/8, (i+1)/8; U.append([u(a, 0), u(b, 0), u(b, 1), u(a, 1)] if not rev else [u(1-a, 1), u(1-b, 1), u(1-b, 0), u(1-a, 0)])
    g = cross(sub(V[2], V[0]), sub(V[1], V[0])); B.poly(DE, V, F, uv=U, mirror=False, angle=60, flip=(g[1] < 0) if rev else (g[2] > 0))
# wipers, washer jets, aerial
def wiper(pv, tip, ba, bb, lift):
    n = norm((0, .75, .65)) if pv[2] > 0 else norm((0, .85, -.5)); B.lathe(TR, [(.016, -.01), (.016, .012), (0, .016)], pv, n, 8, col=BLK, mirror=False); m = tuple(lerp(a, b, .5) for a, b in zip(pv, tip)); B.tube(TR, [add(pv, mul(n, .012)), add(m, mul(n, .022)), add(tip, mul(n, .014))], [.008, .006, .004], 5, col=BLK, mirror=False); B.tube(TR, [add(ba, mul(n, lift)), add(tip, mul(n, lift+.004)), add(bb, mul(n, lift))], .0045, 4, col=RUB, mirror=False)
wiper(add(ws(.02, 0), (0, 0, .012)), ws(.48, .115), ws(.10, .060), ws(.86, .135), .010); wiper(add(ws(-.72, 0), (0, 0, .012)), ws(-.28, .105), ws(-.66, .075), ws(.06, .118), .010)
wiper(add(hatch(-1.672, -.17), (0, .004, 0)), hatch(-1.568, .12), hatch(-1.60, -.08), hatch(-1.585, .36), .012)
for x in (.18, -.18): B.box(TR, add(hood(CE(x)+.035, x), (0, .006, 0)), (.012, .012, .016), .003, col=BLK, mirror=False)
B.lathe(TR, [(.017, 0), (.013, .012), (.006, .030), (0, .032)], roof(-.26, 0), norm((0, 1, -.35)), 10, col=BLK, mirror=False); B.tube(TR, [add(roof(-.26, 0), (0, .02, -.005)), add(roof(-.26, 0), (0, .34, -.185))], [.0028, .0014], 4, col=BLK, mirror=False)

# ================================================================ underneath and inside
FIT = B; B = MAIN
B.poly(TR, [(.70, .200, .90), (.70, .200, -.90), (-.70, .200, -.90), (-.70, .200, .90)], [(0, 1, 2, 3)], col=DRK, mirror=False, flip=dot((0, 1, 0), (0, 1, 0)) < 0)
B.box(TR, (0, .28, -1.40), (.80, .12, .62), .02, col=DRK, mirror=False); B.box(TR, (0, .40, 1.40), (.76, .36, .60), .02, col=DRK, mirror=False)
for c in (AX, -AX): B.tube(ME, [(.0, HUB-.01, c), (.70, HUB, c)], .020, 6, col=(.06, .06, .06)); B.tube(ME, [(.30, .20, c-.16), (.68, .215, c)], .016, 5, col=(.10, .10, .10)); B.tube(ME, [(.30, .20, c+.16), (.68, .215, c)], .016, 5, col=(.10, .10, .10)); B.tube(ME, [(.62, .24, c-.03), (.55, .60, c-.03)], .030, 7, col=(.55, .42, .03))
INN = (.022, .022, .024)
def sheet(q, col=INN, m=TR, mirror=True): B.poly(m, q, [(0, 1, 2, 3)], col=col, mirror=mirror, flip=False); B.poly(m, q, [(0, 1, 2, 3)], col=col, mirror=mirror, flip=True)
sheet([(.70, .22, .80), (.70, .22, -1.0), (.700, .872, -1.0), (.700, .872, .80)]); sheet([(.70, .872, -1.0), (.70, .872, .80), (.73, .874, .80), (.73, .874, -1.0)])
sheet([(.70, .25, .82), (-.70, .25, .82), (-.68, .90, .84), (.68, .90, .84)], mirror=False); sheet([(.70, .25, -1.0), (-.70, .25, -1.0), (-.68, .72, -1.05), (.68, .72, -1.05)], mirror=False); sheet([(.68, .72, -1.05), (-.68, .72, -1.05), (-.68, .74, -1.78), (.68, .74, -1.78)], mirror=False)
sheet([(.70, .23, .82), (-.70, .23, .82), (-.70, .23, -1.0), (.70, .23, -1.0)], mirror=False)
fi = [.28, 0, -.4, -.8, -1.02]; B.loft(TR, [[add(roof(f, x), (0, -.018, 0)) for f in fi] for x in (0, .27, .53)], closed=False, col=(.10, .10, .10), flip=False); 
B.loft(TR, [[(x, h, f) for f, h in ((.86, .915), (.72, .935), (.56, .930), (.50, .895), (.50, .76), (.58, .66))] for x in (.69, .35, 0, -.35, -.69)], closed=False, col=(.018, .018, .019), mirror=False, angle=40, flip=False); B.loft(TR, [[(x, h, f) for f, h in ((.86, .915), (.72, .935), (.56, .930), (.50, .895), (.50, .76), (.58, .66))] for x in (.69, -.69)], closed=False, col=(.018, .018, .019), mirror=False, angle=40, flip=True)
u = uvD('gauge', 2); B.poly(DE, [(.56, .795, .496), (.20, .795, .496), (.20, .890, .497), (.56, .890, .497)], [(0, 1, 2, 3)], uv=[[u(0, 0), u(1, 0), u(1, 1), u(0, 1)]], mirror=False, flip=False)
SEAT = (.030, .032, .040)
def seat(x):
    for prof, w in (([(.20, .345), (.20, .42), (-.14, .395), (-.20, .55), (-.30, .98), (-.335, 1.06), (-.385, 1.05), (-.36, .95), (-.28, .50), (-.22, .33)], .20),): B.prism(TR, prof, x-w, x+w, .02, col=SEAT, mirror=False)
    for s in (-1, 1): B.prism(TR, [(.18, .40), (.14, .48), (-.10, .50), (-.16, .70), (-.25, .86), (-.34, .84), (-.26, .50), (-.20, .38)], x+s*.215-.022, x+s*.215+.022, .012, col=(.02, .02, .024), mirror=False); B.prism(TR, [(-.20, .98), (-.22, 1.10), (-.36, 1.10), (-.34, .96)], x+s*.165-.022, x+s*.165+.022, .012, col=(.02, .02, .024), mirror=False)
    for s in (-1, 1): B.loft(TR, [[(x+s*.07-.022, h, f), (x+s*.07+.022, h, f)] for f, h in ((-.185, .62), (-.262, .90), (-.30, 1.0))], closed=False, col=(.42, .02, .02), mirror=False, flip=False); B.loft(TR, [[(x+s*.07-.022, h, f), (x+s*.07+.022, h, f)] for f, h in ((-.185, .62), (-.262, .90), (-.30, 1.0))], closed=False, col=(.42, .02, .02), mirror=False, flip=True)
seat(.36); seat(-.36)
TUBE = (.55, .55, .56)                                 # roll cage
for a in ([(.64, .24, -.45), (.655, .86, -.45), (.545, 1.225, -.45), (.49, 1.262, -.45), (0, 1.272, -.45)], [(.655, .30, .70), (.65, .86, .70), (.505, 1.225, .28), (.50, 1.255, .20), (.50, 1.262, -.45)], [(.50, 1.245, -.46), (.60, .80, -1.45)]): B.tube(TR, a, .019, 7, col=TUBE)
for a, b in (((.52, 1.22, -.46), (-.60, .80, -1.40)), ((-.52, 1.22, -.46), (.60, .80, -1.40)), ((.63, .34, -.45), (-.56, 1.19, -.45))): B.tube(TR, [a, b], .017, 6, col=TUBE, mirror=False)
B.tube(TR, [(.49, 1.262, .22), (0, 1.268, .23)], .017, 6, col=TUBE); B.tube(TR, [(.66, .42, .66), (.655, .62, -.45)], .017, 6, col=TUBE)
# driver (left-hand drive): suit, arms on the wheel, open helmet with visor; a rally mate would hide the view through
SUIT, HEL, SKIN = (.030, .055, .20), (.78, .78, .77), (.02, .02, .022)
DX = .36; W = (DX, .80, .345); wn = norm((0, .42, -1))
B.loft(TR, [[(DX+a*math.cos(t), h, f+b*math.sin(t)) for t in np.linspace(0, 2*math.pi, 11)[:-1]] for h, f, a, b in ((.44, -.06, .165, .12), (.60, -.10, .155, .11), (.78, -.15, .185, .115), (.90, -.175, .195, .10), (.965, -.185, .13, .085), (1.0, -.185, .060, .060))], True, True, col=SUIT, mirror=False, angle=70)
for s in (-1, 1):
    g = add(W, (s*.150, .02, 0)); B.tube(TR, [(DX+s*.175, .905, -.165), (DX+s*.235, .74, .03), g], [.058, .047, .036], 8, col=SUIT, mirror=False); B.box(TR, g, (.05, .07, .06), .018, col=(.03, .03, .032), mirror=False); B.tube(TR, [(DX+s*.09, .47, -.02), (DX+s*.12, .56, .28), (DX+s*.10, .36, .62)], [.085, .065, .050], 8, col=SUIT, mirror=False)
hc = (DX, 1.105, -.165); B.loft(TR, [[add(hc, (.122*r*math.cos(t), y, .142*r*math.sin(t)+.006)) for t in np.linspace(0, 2*math.pi, 15)[:-1]] for y, r in ((-.125, .70), (-.10, .86), (-.04, 1.0), (.03, 1.0), (.085, .82), (.118, .50), (.132, .12))], True, True, col=HEL, mirror=False, angle=80)
B.loft(TR, [[add(hc, (.1235*r*math.cos(t), y, .1435*r*math.sin(t)+.008)) for t in np.linspace(.35, math.pi-.35, 9)] for y, r in ((-.045, 1.01), (0, 1.025), (.045, .985))], closed=False, col=(.006, .007, .010), mirror=False, angle=80, flip=True); B.loft(TR, [[add(hc, (.1235*r*math.cos(t), y, .1435*r*math.sin(t)+.006)) for t in np.linspace(0, 2*math.pi, 15)] for y, r in ((.062, .955), (.078, .875))], closed=False, col=(.60, .02, .02), mirror=False, flip=True)
wu = (1, 0, 0); wv = cross(wn, wu); ringp = [add(W, add(mul(wu, .165*math.cos(t)), mul(wv, .165*math.sin(t)))) for t in np.linspace(0, 2*math.pi, 21)]; B.tube(TR, ringp, .014, 6, False, col=(.012, .012, .013), mirror=False)
for t in (math.pi/2, math.pi*7/6, math.pi*11/6): e = add(W, add(mul(wu, .155*math.cos(t)), mul(wv, .155*math.sin(t)))); B.tube(ME, [add(W, (0, -.012, .025)), e], .010, 4, col=STEEL, mirror=False)
B.lathe(TR, [(.035, -.03), (.035, -.018), (0, -.016)], W, wn, 10, col=BLK, mirror=False); B.tube(TR, [W, (DX, .74, .60)], .022, 6, col=BLK, mirror=False)
B.box(TR, (0, 1.215, .285), (.19, .055, .02), .006, col=BLK, mirror=False)                # mirror, with a pair of dice on it
for x, y in ((.022, 1.10), (-.018, 1.125)): B.box(TR, (x, y, .275), (.034, .034, .034), .004, col=(.70, .66, .52), mirror=False, rot=lambda p, k=x*20: (p[0]*math.cos(k)-p[2]*math.sin(k), p[1], p[0]*math.sin(k)+p[2]*math.cos(k))); B.tube(TR, [(x, y+.015, .275), (0, 1.195, .280)], .0016, 3, col=(.30, .02, .02), mirror=False)

# ================================================================ wheels (one front, one rear design; hub at the origin, outside = +x)
RT_, RIM, TW = .305, .212, .205
def tyre(M):
    w = TW/2; prof = [(RIM-.004, w-.016), (RIM+.012, w-.004), (RIM+.045, w+.004), (RT_-.026, w), (RT_-.007, w-.016), (RT_, w-.040), (RT_+.0, 0), (RT_, -w+.040), (RT_-.007, -w+.016), (RT_-.026, -w), (RIM-.004, -w+.016)]
    us, ut = uvD('side', 2), uvD('tread', 3); seg = 36
    def U(band): return lambda i, j, s: band(i, j/s)
    sid = {0: .0, 1: .10, 2: .42, 3: .84, 4: 1.0}; M.lathe(DE, prof[:5], (0, 0, 0), (1, 0, 0), seg, uv=lambda i, j, s: us(1-j/s, sid[i]), angle=60, mirror=False, flip=True)
    tv = [0, .12, .5, .88, 1]; M.lathe(DE, prof[4:9], (0, 0, 0), (1, 0, 0), seg, uv=lambda i, j, s: ut(j/s, tv[i]), angle=60, mirror=False, flip=True); M.lathe(TR, prof[8:], (0, 0, 0), (1, 0, 0), seg//2, col=(.011, .011, .011), angle=60, mirror=False, flip=True)
RIMC, LIPC = (.060, .061, .065), (.085, .086, .09)
def barrel(M, depth): M.lathe(ME, [(RIM-.004, .088), (RIM+.003, .094), (RIM-.004, .097), (RIM-.014, .090), (RIM-.018, .070), (RIM-.030, depth), (RIM-.030, -.085), (RIM-.004, -.092)], (0, 0, 0), (1, 0, 0), 36, col=LIPC, angle=50, mirror=False)
def brakes(M): M.lathe(ME, [(.060, -.010), (.142, -.010), (.142, -.034), (.060, -.034)], (0, 0, 0), (1, 0, 0), 28, col=(.36, .35, .34), angle=30, mirror=False, flip=True); M.lathe(TR, [(0, -.050), (RIM-.032, -.056)], (0, 0, 0), (1, 0, 0), 20, col=DRK, mirror=False); M.lathe(TR, [(0, -.0495), (RIM-.032, -.0555)], (0, 0, 0), (1, 0, 0), 20, col=DRK, mirror=False, flip=True)
def hub(M, d, r=.060):
    M.lathe(ME, [(r, d-.022), (r, d), (r-.008, d+.005), (.030, d+.004), (.026, d+.012), (.018, d+.014), (0, d+.0145)], (0, 0, 0), (1, 0, 0), 20, col=(.11, .11, .115), mirror=False)
    for i in range(5): a = 2*math.pi*i/5; M.lathe(ME, [(.0085, d), (.0085, d+.011), (0, d+.012)], (0, .043*math.cos(a), .043*math.sin(a)), (1, 0, 0), 6, col=CHR, angle=20, mirror=False)
def spokes(M, n, r0, r1, w0, w1, d0, d1, th, col):
    for i in range(n):
        a = 2*math.pi*i/n; c, s = math.cos(a), math.sin(a); R = lambda x, r, t: (x, r*c-t*s, r*s+t*c); rg = []
        for k in (0, .55, 1): r, w, d = lerp(r0, r1, k), lerp(w0, w1, k**1.5)/2, lerp(d0, d1, k**.8); rg.append([R(d-th, r, w), R(d-.004, r, w), R(d, r, w*.5), R(d, r, -w*.5), R(d-.004, r, -w), R(d-th, r, -w)])
        M.loft(ME, rg, False, False, col=col, angle=30, mirror=False, flip=False)
WF, WR = Model(), Model()
for M in (WF, WR): tyre(M); barrel(M, .030 if M is WR else .045); brakes(M)
hub(WR, .052); spokes(WR, 20, .052, RIM-.016, .012, .017, .052, .078, .020, RIMC)
WR.lathe(ME, [(.074, .030), (.074, .054), (.056, .056)], (0, 0, 0), (1, 0, 0), 24, col=RIMC, mirror=False)
uf = uvD('fan', 4); fp = [(.168, .083), (.172, .088), (.166, .0925), (.110, .0885), (.078, .078), (.062, .066)]
WF.lathe(DE, fp, (0, 0, 0), (1, 0, 0), 36, uv=lambda i, j, s: (lambda r, a: uf(.5-.5*r*math.sin(a), .5+.5*r*math.cos(a)))(fp[i][0]/.176, 2*math.pi*j/s), angle=50, mirror=False); hub(WF, .064, .062)
spokes(WF, 20, .158, RIM-.014, .018, .020, .080, .080, .024, (.045, .046, .049))
WF.lathe(TR, [(.158, .058), (RIM-.026, .056)], (0, 0, 0), (1, 0, 0), 24, col=DRK, mirror=False, flip=True)

# ================================================================ finish: ambient occlusion, textures, file
def place(M, x, f, yaw):
    W = Model()
    for k, p in M.parts.items(): q = W.part(k); s = -1 if yaw else 1; q.v = [(v[0]*s+x, v[1]+HUB, v[2]*s+f) for v in p.v]; q.t = p.t; q.n = p.n; q.c = p.c
    return W
TX_ = .756
wheels = [place(M, s*TX_, f, s < 0) for M, f in ((WF, AX), (WR, -AX)) for s in (1, -1)]
for k, v in B.parts.items(): print(f'  {k:18s} {len(v.t):6d}')
body, wt = B.tris()+FIT.tris(), WF.tris()*2+WR.tris()*2; print(f'TRIANGLES body {body} + wheels {wt} ({WF.tris()}, {WR.tris()}) = {body+wt}   {time.time()-T0:.1f}s')
assert body+wt < 30000
if '--quick' not in sys.argv:
    bake_ao([B], [B]+wheels, rays=56, dist=.75, floor=.10, gain=1.05, skip=(GL, HL, TL)); bake_ao([FIT], [B, FIT], rays=48, dist=.35, floor=.15, gain=.9, skip=(GL, HL, TL))
    for M in (WF, WR): bake_ao([M], [M], rays=40, dist=.12, floor=.15, ground=False)
    print(f'AO {time.time()-T0:.1f}s')
for k, p in FIT.parts.items():
    q = B.part(k); b = len(q.v); q.v += p.v; q.n += p.n; q.uv += p.uv; q.c += p.c; q.t += [(a+b, c+b, d+b) for a, c, d in p.t]
gap = {'side': [[(.788, .880), (.800, .80), (.806, .60), (.797, .45), (.766, SB)], [(-.250, .880), (-.247, SB)], [(-1.226, .885), (-1.232, .66)], [(-1.06, .90), (-1.76, .90)] if False else [], [(-1.232, .884), (-1.352, .884)]],
       'hood': [[(CE(x)+.006, x) for x in (0, .2, .4, .6, .700)]+[(f, .704) for f in (1.1, 1.4, 1.7, 1.86)]],
       'hatch': [[(f, HX(f)-.022) for f in (-1.05, -1.2, -1.4, -1.6, -1.80)], [(-1.045, 0), (-1.045, .53)]],
       'tail': [[(0, .864), (LI(.868)-.012, .864), (LI(.574)-.012, .578), (0, .578)]], 'fb': [[(0, .4175), (1.3, .4175)]], 'rb': [[(0, .398), (1.3, .398)]], 'roof': []}
bt, dt = TX.body_textures(gap), TX.detail_textures(); print(f'textures {time.time()-T0:.1f}s', [len(x)//1024 for x in bt+dt], 'KB')
imgs = [(n, b, 'image/webp') for n, b in zip(('body', 'body_n', 'body_orm', 'detail', 'detail_n', 'detail_orm'), bt+dt)]; tx = lambda i: {'index': i}
pbr = lambda c=(1, 1, 1, 1), r=1.0, m=0.0, **k: {'pbrMetallicRoughness': {'baseColorFactor': list(c), 'roughnessFactor': r, 'metallicFactor': m, **k}}
mats = {PA: {**pbr(baseColorTexture=tx(0), metallicRoughnessTexture=tx(2)), 'normalTexture': tx(1)}, DE: {**pbr(m=1.0, baseColorTexture=tx(3), metallicRoughnessTexture=tx(5)), 'normalTexture': tx(4), 'alphaMode': 'MASK', 'alphaCutoff': .45},
        TR: pbr(r=.55), ME: pbr(r=.34, m=.85), GL: {**pbr((.030, .042, .048, .50), .04), 'alphaMode': 'BLEND'},
        HL: {**pbr(r=.08, m=.0, baseColorTexture=tx(3)), 'normalTexture': tx(4), 'emissiveFactor': [.25, .25, .25], 'emissiveTexture': tx(3)}, TL: {**pbr(r=.12, baseColorTexture=tx(3)), 'normalTexture': tx(4), 'emissiveFactor': [1, .03, .02], 'emissiveTexture': tx(3)}}
nodes = [{'name': 'Delta_Body', 'model': B}]+[{'name': f'Delta_Wheel_{n}', 't': (s*TX_, HUB, f), 'children': [{'name': f'Delta_Rim_{n}', 'model': M, 'yaw': 0 if s > 0 else math.pi}]} for n, M, s, f in (('FL', WF, 1, AX), ('FR', WF, -1, AX), ('RL', WR, 1, -AX), ('RR', WR, -1, -AX))]
os.makedirs(os.path.dirname(OUT), exist_ok=True); write_glb(OUT, nodes, mats, imgs); print('wrote', os.path.normpath(OUT), os.path.getsize(OUT)//1024, 'KB', f'{time.time()-T0:.1f}s')

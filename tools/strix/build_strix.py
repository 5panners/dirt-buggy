"""The Strix X4, Dirt Buggy's turbocharged four-wheel-drive side-by-side, -> assets/models/strix.glb

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/strix/build_strix.py [-- --quick]

Uses the Corvo's kit (tools/delta/kit.py). x = car's left, h = height, z = forward; metres, ground at h 0, z 0 midway between
the axles. The bodywork is crisp-edged plastic panels laid on surface functions; no textures: colour is per vertex and the
side lettering is geometry, in the paint material so a team colour recolours it with the body."""
import sys, os, math, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'delta')); sys.dont_write_bytecode = True
from kit import *
from textures import text_tris, F as FONTS
OUT = os.path.join(HERE, '..', '..', 'assets', 'models', 'strix.glb'); T0 = time.time()

PA, TR, ME, HL, TL = 'Strix_Paint', 'Strix_Trim', 'Strix_Metal', 'Strix_Headlight', 'Strix_Taillight'
BLK, CARB, DRK, RUB, GREY = (.020, .020, .022), (.040, .041, .045), (.006, .006, .007), (.013, .013, .013), (.10, .10, .105)
ORA, AMB, CHR, ALU = (.85, .16, .006), (.80, .20, .01), (.75, .75, .76), (.45, .45, .46)
AX, RT, TW, RIM, TRK = 1.22, .44, .30, .205, .81            # axle from centre, tyre radius and width, rim radius, wheel centre from the middle
HUB, RA = RT, .54                                            # hub height (= tyre radius), wheel opening radius
UP, FWD, BACK = (0, 1, 0), (0, 0, 1), (0, 0, -1)
out_x = lambda p: (1, 0, 0)
B = Model()

def dn(fn, a, b, out):
    e = 1e-3; n = norm(cross(sub(fn(a+e, b), fn(a-e, b)), sub(fn(a, b+e), fn(a, b-e)))); return n if dot(n, out) > 0 else mul(n, -1)
def sheet(m, q, col, mirror=True):
    B.poly(m, q, [tuple(range(len(q)))], col=col, mirror=mirror, flip=False); B.poly(m, q, [tuple(range(len(q)))], col=col, mirror=mirror, flip=True)
def arch(c, h0, h1, n=26):
    """the wheel opening from its rear foot (h0) over the top to its front foot (h1), as (z, h)"""
    a0 = math.pi-math.asin((h0-HUB)/RA); a1 = math.asin((h1-HUB)/RA); return [(c+RA*math.cos(lerp(a0, a1, i/n)), HUB+RA*math.sin(lerp(a0, a1, i/n))) for i in range(n+1)]
lin = lambda a, b, n: list(np.linspace(a, b, n))

# ================================================================ surfaces
def SX(z, h):
    """the body side: door slab, wider over both axles, a little tumblehome at the top"""
    w = min(1, smooth((z-.60)/.18)+smooth((-.54-z)/.10)); return lerp(.715, .775, w)-.035*smooth((h-.80)/.26)
side = lambda z, h: (SX(z, h), h, z)
FH = pchip([.58, .70, 1.0, 1.35, 1.74], [1.10, 1.095, 1.065, 1.015, .95])           # bonnet line
RTOP = pchip([-1.90, -1.70, -1.30, -.90, -.60], [1.17, 1.215, 1.255, 1.275, 1.28])
DT = lambda z: lerp(1.16, 1.12, (z+.52)/1.02)                                       # door top
OB = lambda z: lerp(.70, .645, (z+.75)/1.47)                                         # bottom of the orange, top of the black rocker  # rear deck line
DH = lambda z, x: FH(z)-.015*(x/.78)**2
RD = lambda z, x: RTOP(z)-.015*(x/.78)**2
deck = lambda z, x: (x, DH(z, x), z)
rdeck = lambda z, x: (x, RD(z, x), z)
zN = lambda x, h: 1.74-.05*(x/.78)**2-.07*smooth((x-.50)/.28)-.06*smooth((.80-h)/.30)                       # nose face
zT = lambda x, h: -1.90+.04*(x/.78)**2+.06*smooth((x-.50)/.28)+.05*smooth((.72-h)/.25)                      # tail face
zF = lambda h: -.52-.08*smooth((h-.42)/.86)                                          # bulkhead behind the seats
nose = lambda x, h: (x, h, zN(x, h))
tail = lambda x, h: (x, h, zT(x, h))
bulk = lambda x, h: (x, h, zF(h))
xn = lambda h: SX(1.70, h); xt = lambda h: SX(-1.86, h)
ZNT = zN(xn(.99), .99); ZTT = zT(xt(1.16), 1.16)

# ================================================================ body side
fa, ra = arch(AX, .90, .80, 22), arch(-AX, .70, .70)
top_f = [(z, DH(z, SX(z, FH(z)))) for z in lin(ZNT, .58, 18)]
top_r = [(z, RD(z, SX(z, RTOP(z)))) for z in lin(-.60, ZTT, 18)]
nose_e = [(zN(xn(h), h), h) for h in lin(.80, top_f[0][1], 6)]
tail_e = [(zT(xt(h), h), h) for h in lin(top_r[-1][1], .62, 8)]
VENT = [(-.665, 1.20), (-1.05, 1.235), (-.72, .80)]
sidepoly = top_f+[(.50, DT(.50)), (-.52, DT(-.52))]+[(zF(h), h) for h in lin(1.19, 1.25, 3)]+top_r+tail_e[1:]+ra+[(z, OB(z)) for z in lin(-.70, .60, 8)]+[(.62, .90)]+fa+nose_e[:-1]
B.drape(PA, sidepoly, side, out_x, holes=[VENT], step=(.07, .05), edge=.06)
# the vent behind the door: sunk, with slats
B.wall(TR, VENT, side, (-.035, 0, 0), col=BLK, step=.04); B.drape(TR, VENT, side, out_x, step=(.2, .2), edge=.1, col=DRK, off=-.035)
for i in range(5):
    t = (i+.6)/5.4; a = (lerp(-.665, -.72, t), lerp(1.20, .80, t)); b = (lerp(-1.05, -.72, t), lerp(1.235, .80, t)); pa, pb = side(*a), side(*b)
    B.loft(TR, [[add(pa, (-.032, -.010, 0)), add(pb, (-.032, -.010, 0))], [add(pa, (-.004, .006, 0)), add(pb, (-.004, .006, 0))]], closed=False, col=BLK, flip=True)
# arch liners: the fender is a thin shell over the tyre
for A in (fa, ra):
    rings = [[side(z, h) for z, h in A], [(.42, h, z) for z, h in A]]
    B.loft(TR, rings, closed=False, col=DRK, flip=True); B.loft(TR, rings, closed=False, col=DRK, flip=False)
# door cap and inner door wall
cz = lin(-.52, .50, 10)
B.loft(PA, [[(SX(z, DT(z)), DT(z), z) for z in cz], [(.665, DT(z), z) for z in cz]], closed=False, flip=False)
B.loft(PA, [[(SX(z, 1.02), 1.02, z) for z in cz], [(SX(z, 1.02)-.004, .995, z) for z in cz]], closed=False, flip=True) if False else None
sheet(TR, [(.665, DT(.50), .50), (.665, DT(-.52), -.52), (.665, .42, -.52), (.665, .42, .58), (.665, FH(.58), .58)], BLK)
# lower rocker, inset and carbon black, with the ledge above it
ROCK = [(.60, OB(.60)), (.57, .30), (-.62, .30), (-.76, OB(-.76))]
rock = lambda z, h: (.69, h, z)
B.drape(TR, ROCK, rock, out_x, step=(.2, .2), edge=.1, col=CARB)
lz = lin(.60, -.74, 14)
sheet(TR, [(.69, OB(.60), .60), (.69, .30, .57), (.50, .30, .57), (.50, OB(.60), .60)], BLK)
sheet(TR, [(.50, .30, .56), (.50, .95, .56), (.50, .95, 1.0), (.50, .30, 1.0)], DRK)                  # back wall of the front wheel well
B.loft(TR, [[(SX(z, OB(z)), OB(z), z) for z in lz], [(.69, OB(z), z) for z in lz]], closed=False, col=BLK, flip=True)
B.loft(TR, [[(.69, .30, z) for z in (.62, -.62)], [(.50, .28, z) for z in (.62, -.62)]], closed=False, col=BLK, flip=True)
# lettering on the rocker, reading front to back on both sides
def letter(txt, font, z0, z1, h0, h1, x, slant=.22, m=PA, col=(1, 1, 1)):
    T, w = text_tris(txt, FONTS+font); X = x if callable(x) else (lambda z, h: x)
    for sg in (1, -1):
        V, Fc = [], []
        for t in T:
            b = len(V)
            for u, v in t:
                hh = lerp(h0, h1, -v); zz = lerp(z0, z1, u/w)-slant*(hh-h0) if sg > 0 else lerp(z1, z0, u/w)+slant*(hh-h0); V.append(((sg*X(zz, hh), hh, zz), (sg, 0, 0), (0, 0), col))
            Fc.append((b, b+1, b+2))
        B.emit(m, V, Fc, False)
letter('STRIX', 'DIN Alternate Bold.ttf', .48, -.68, .36, .575, .6935)
letter('X4', 'DIN Alternate Bold.ttf', -1.20, -1.40, 1.09, 1.19, lambda z, h: SX(z, h)+.003, m=TR, col=BLK)
for z0, z1 in ((-.50, -.505),):                                   # door shut line
    B.drape(TR, [(z0, OB(z0)+.002), (z1, OB(z1)+.002), (z1, DT(z1)-.002), (z0, DT(z0)-.002)], side, out_x, step=(.2, .2), edge=.08, col=BLK, off=.0015)

# ================================================================ bonnet, nose
xe = lambda z: SX(z, FH(z))
HS = .035; deckC = lambda z, x: (x, DH(z, x)-HS, z)
B.drape(TR, [(.58, 0), (.58, .40)]+[(zN(.40, .99), .40), (zN(0, .99), 0)], deckC, UP, step=(.08, .08), edge=.08, col=CARB)
B.drape(PA, [(.58, .40), (.58, xe(.58))]+[(z, xe(z)) for z in lin(.62, ZNT, 14)]+[(zN(x, .99), x) for x in lin(xe(ZNT)-.002, .40, 6)], deck, UP, step=(.07, .07), edge=.06)
# scoop on the bonnet
sc = []
for z, t in ((1.20, .075), (1.02, .080), (.86, .060), (.74, .015)):
    h0 = DH(z, .2)-HS; sc.append([(-.23, h0-.01, z), (-.20, h0+t, z), (.20, h0+t, z), (.23, h0-.01, z)])
B.loft(TR, sc, closed=False, col=CARB, mirror=False, flip=False, angle=30)
q = sc[0]; B.poly(TR, [q[0], q[3], q[2], q[1]], [(0, 1, 2, 3)], col=BLK, mirror=False); B.poly(TR, [add(p, (0, 0, -.03)) for p in (q[0], q[3], q[2], q[1])], [(0, 1, 2, 3)], col=DRK, mirror=False)
B.loft(TR, [[(-.23, DH(1.20, .2)-HS-.01, 1.20), (.23, DH(1.20, .2)-HS-.01, 1.20)], [(-.23, DH(1.34, .2)-HS-.005, 1.34), (.23, DH(1.34, .2)-HS-.005, 1.34)]], closed=False, col=CARB, mirror=False, flip=False)
# nose: orange fender fronts, black fascia with the grille, lamps and a skid plate
top_n = lambda x: DH(zN(x, .99), x)
hz_ = lin(.58, zN(.40, .99), 10); B.loft(PA, [[deck(z, .40) for z in hz_], [deckC(z, .40) for z in hz_]], closed=False, flip=True)
sheet(TR, [deckC(.58, .40), deck(.58, .40), deck(.58, -.40), deckC(.58, -.40)], BLK, mirror=False)
B.drape(PA, [(.40, .80)]+[(xn(h), h) for h in lin(.80, top_n(xn(.99)), 6)]+[(x, top_n(x)) for x in lin(xn(.99), .40, 6)], nose, FWD, step=(.07, .07), edge=.06)
FAS = [(0, .40), (.52, .40), (.60, .80), (.40, .80)]+[(.40, top_n(.40)-HS), (.2, top_n(.2)-HS), (0, top_n(0)-HS)]
B.drape(TR, FAS, nose, FWD, step=(.1, .1), edge=.08, col=BLK)
B.drape(TR, [(0, .47), (.30, .47), (.33, .78), (0, .78)], nose, FWD, step=(.2, .2), edge=.1, col=DRK, off=.004)
for k in range(6): h = lerp(.50, .75, k/5); B.box(TR, (0, h, zN(.1, h)+.012), (.62+.04*k/5, .012, .016), .003, col=GREY if k % 5 == 0 else BLK, mirror=False)
for k in range(5): x = lerp(.06, .30, k/4); B.box(TR, (x, .625, zN(x, .625)+.010), (.010, .29, .014), col=BLK)
# headlamps: a slim strip under the bonnet edge, amber marker lights low down
LAMP = [(.47, .865), (.70, .872), (.71, .895), (.47, .905)]
B.drape(TR, [(.45, .853), (.72, .860), (.735, .907), (.45, .918)], nose, FWD, step=(.2, .2), edge=.1, col=CARB, off=.008)
B.drape(HL, LAMP, nose, FWD, step=(.2, .2), edge=.06, off=.014)
for x0, x1 in ((.40, .54),): B.drape(TR, [(x0, .740), (x1, .740), (x1+.01, .765), (x0, .765)], nose, FWD, step=(.2, .2), edge=.1, col=AMB, off=.006)
B.drape(PA, [(.44, .70), (.60, .70), (.61, .73), (.44, .73)], nose, FWD, step=(.2, .2), edge=.1, off=.001) if False else None
# skid plate and bumper tube
sheet(ME, [(.50, .30, 1.50), (.55, .43, 1.80), (-.55, .43, 1.80), (-.50, .30, 1.50)], ALU, mirror=False)
B.tube(ME, [(.56, .43, 1.62), (.58, .45, 1.80), (.45, .46, 1.86), (0, .46, 1.87)], .022, 7, col=ALU)
for x in (.20,): B.tube(ME, [(x, .46, 1.86), (x, .36, 1.64)], .016, 6, col=ALU)

# ================================================================ rear deck, tail, bulkhead
B.drape(TR, [(-.60, 0), (-.60, .40), (zT(.40, 1.16), .40), (zT(0, 1.16), 0)], rdeck, UP, step=(.08, .08), edge=.08, col=CARB)
xr = lambda z: SX(z, RTOP(z))
B.drape(PA, [(-.60, .40), (-.60, xr(-.60))]+[(z, xr(z)) for z in lin(-.64, ZTT, 14)]+[(zT(x, 1.16), x) for x in lin(xr(ZTT)-.002, .40, 6)], rdeck, UP, step=(.07, .07), edge=.06)
for k in range(6): z = lerp(-.80, -1.55, k/5); B.box(TR, (0, RD(z, .2)+.004, z), (.72, .008, .045), .003, col=BLK, mirror=False)
top_t = lambda x: RD(zT(x, 1.16), x)
B.drape(TR, [(0, .50), (.58, .50), (.62, .70)]+[(xt(h), h) for h in lin(.70, top_t(xt(1.16)), 6)]+[(x, top_t(x)) for x in lin(xt(1.16), 0, 6)], tail, BACK, step=(.1, .1), edge=.08, col=BLK)
for q in ([(.58, .78), (.64, .78), (.64, 1.09), (.58, 1.09)], [(.30, 1.065), (.58, 1.065), (.58, 1.09), (.30, 1.09)]):
    B.drape(TL, q, tail, BACK, step=(.2, .2), edge=.05, off=.008); B.wall(TR, q, lambda x, h: add(tail(x, h), (0, 0, -.008)), (0, 0, .008), inward=False, col=BLK, step=.1)
B.box(TR, (0, .58, -1.88), (.36, .10, .04), .01, col=DRK, mirror=False)
BUL = [(0, .42), (.665, .42), (.665, DT(-.52)), (SX(-.52, DT(-.52)), DT(-.52))]+[(SX(zF(h), h), h) for h in lin(1.19, 1.25, 3)]+[(x, RD(-.60, x)) for x in lin(xr(-.60), 0, 6)]
B.drape(TR, BUL, bulk, FWD, step=(.12, .12), edge=.1, col=BLK)

# ================================================================ cockpit
dp = [(.58, FH(.58)-.002), (.50, 1.075), (.40, 1.035), (.37, .95), (.40, .80), (.50, .60), (.58, .44)]
B.loft(TR, [[(x, h, z) for z, h in dp] for x in lin(.665, -.665, 7)], closed=False, col=BLK, mirror=False, angle=40, flip=True)
B.loft(TR, [[(x, h+.002, z+.002) for z, h in dp[1:4]] for x in (.30, .10)], closed=False, col=(.02, .03, .05), mirror=False, flip=True) if False else None
B.box(TR, (.0, 1.02, .43), (.30, .13, .03), .01, col=DRK, mirror=False)                           # screen
sheet(TR, [(.665, .42, .58), (.665, .42, -.52), (-.665, .42, -.52), (-.665, .42, .58)], DRK, mirror=False)
B.box(TR, (0, .54, -.04), (.20, .24, .86), .02, col=BLK, mirror=False)                             # tunnel
B.tube(TR, [(0, .66, .05), (.01, .86, .10)], .012, 6, col=BLK, mirror=False); B.lathe(TR, [(.025, 0), (.025, .04), (0, .05)], (.01, .86, .10), (0, 1, .2), 8, col=BLK, mirror=False)
B.box(TR, (0, .665, .15), (.04, .02, .03), .005, col=(.6, .03, .02), mirror=False)
SEAT, SEAT2 = (.028, .029, .034), (.016, .016, .018)
def seat(x):
    prof = [(z-.10, h+.18) for z, h in [(.20, .345), (.20, .42), (-.14, .395), (-.20, .55), (-.30, .98), (-.335, 1.06), (-.385, 1.05), (-.36, .95), (-.28, .50), (-.22, .33)]]
    B.prism(TR, prof, x-.20, x+.20, .02, col=SEAT, mirror=False)
    for s in (-1, 1):
        B.prism(TR, [(z-.10, h+.18) for z, h in [(.18, .40), (.14, .48), (-.10, .50), (-.16, .70), (-.25, .86), (-.34, .84), (-.26, .50), (-.20, .38)]], x+s*.215-.022, x+s*.215+.022, .012, col=SEAT2, mirror=False)
        B.prism(TR, [(z-.10, h+.18) for z, h in [(-.20, .98), (-.22, 1.10), (-.36, 1.10), (-.34, .96)]], x+s*.165-.022, x+s*.165+.022, .012, col=SEAT2, mirror=False)
    for s in (-1, 1):                                                                              # orange piping and harness
        sheet(TR, [(x+s*.14, .595, .08), (x+s*.14, .585, -.22), (x+s*.155, .585, -.22), (x+s*.155, .595, .08)], ORA, mirror=False)
    for s in (-1, 1): B.loft(TR, [[(x+s*.07-.022, h, z-.10), (x+s*.07+.022, h, z-.10)] for z, h in ((-.185, .80), (-.262, 1.08), (-.30, 1.18))], closed=False, col=(.75, .62, .05), mirror=False, flip=False); B.loft(TR, [[(x+s*.07-.022, h, z-.10), (x+s*.07+.022, h, z-.10)] for z, h in ((-.185, .80), (-.262, 1.08), (-.30, 1.18))], closed=False, col=(.75, .62, .05), mirror=False, flip=True)
seat(.34); seat(-.34)
# driver (left-hand drive): suit, arms on the wheel, helmet in the paint colour with a dark visor
SUIT, SUIT2 = (.03, .03, .034), ORA
DX = .34; D = lambda p: (p[0], p[1]+.18, p[2]-.10); W = D((DX, .80, .345)); wn = norm((0, .42, -1))
B.loft(TR, [[D((DX+a*math.cos(t), h, f+b*math.sin(t))) for t in np.linspace(0, 2*math.pi, 11)[:-1]] for h, f, a, b in ((.44, -.06, .165, .12), (.60, -.10, .155, .11), (.78, -.15, .185, .115), (.90, -.175, .195, .10), (.965, -.185, .13, .085), (1.0, -.185, .060, .060))], True, True, col=SUIT, mirror=False, angle=70)
for s in (-1, 1):
    g = add(W, (s*.150, .02, 0)); B.tube(TR, [D((DX+s*.175, .905, -.165)), D((DX+s*.235, .74, .03)), g], [.058, .047, .036], 8, col=SUIT, mirror=False); B.box(TR, g, (.05, .07, .06), .018, col=SUIT2, mirror=False)
    B.tube(TR, [D((DX+s*.09, .47, -.02)), D((DX+s*.12, .56, .28)), D((DX+s*.10, .40, .56))], [.085, .065, .050], 8, col=SUIT, mirror=False)
hc = D((DX, 1.105, -.165))
B.loft(PA, [[add(hc, (.122*r*math.cos(t), y, .142*r*math.sin(t)+.006)) for t in np.linspace(0, 2*math.pi, 15)[:-1]] for y, r in ((-.125, .70), (-.10, .86), (-.04, 1.0), (.03, 1.0), (.085, .82), (.118, .50), (.132, .12))], True, True, mirror=False, angle=80)
B.loft(TR, [[add(hc, (.1235*r*math.cos(t), y, .1435*r*math.sin(t)+.008)) for t in np.linspace(.35, math.pi-.35, 9)] for y, r in ((-.045, 1.01), (0, 1.025), (.045, .985))], closed=False, col=(.006, .007, .010), mirror=False, angle=80, flip=True)
wu = (1, 0, 0); wv = cross(wn, wu)
ringp = [add(W, add(mul(wu, .15*math.cos(t)), mul(wv, .13*math.sin(t)))) for t in np.linspace(0, 2*math.pi, 21)]; B.tube(TR, ringp, .015, 6, False, col=(.012, .012, .013), mirror=False)
B.tube(TR, [add(W, mul(wu, -.14)), add(W, mul(wu, .14))], .012, 5, col=BLK, mirror=False)
B.lathe(TR, [(.045, -.03), (.045, -.012), (0, -.010)], W, wn, 10, col=BLK, mirror=False); B.tube(TR, [W, (DX, .98, .45)], .022, 6, col=BLK, mirror=False)
B.box(TR, add(W, mul(wv, .125)), (.04, .012, .02), .003, col=ORA, mirror=False)

# ================================================================ roll cage, roof, mirrors
CAGE = BLK; CR = .024
B.tube(TR, [(.66, 1.10, .57), (.648, 1.30, .44), (.625, 1.50, .28), (.60, 1.595, .18)], CR, 8, col=CAGE)
B.tube(TR, [(.60, 1.595, .18), (.605, 1.605, -.40), (.605, 1.605, -.96)], CR, 8, col=CAGE)
B.tube(TR, [(.665, 1.16, -.48), (.64, 1.36, -.48), (.605, 1.60, -.48)], CR, 8, col=CAGE)
B.tube(TR, [(.605, 1.605, -.96), (.63, 1.35, -1.22), (.66, RTOP(-1.42)-.01, -1.42)], CR, 8, col=CAGE)
for z, h in ((.18, 1.595), (-.48, 1.60), (-.96, 1.605)): B.tube(TR, [(.60, h, z), (-.60, h, z)], CR, 8, col=CAGE, mirror=False)
B.tube(TR, [(.63, 1.36, -.48), (-.63, 1.36, -.48)], CR*.8, 7, col=CAGE, mirror=False)
B.tube(TR, [(.60, 1.32, -.48), (.0, 1.02, -.50), (-.60, 1.32, -.48)], CR*.8, 7, col=CAGE, mirror=False) if False else None
RX = lambda z: .66
roof = lambda z, x: (x, 1.640+.022*(1-(x/.66)**2)-.025*smooth((z-.10)/.16)+.03*smooth((-1.00-z)/.12), z)
rp = [(.26, 0), (.26, .60), (.22, .66), (-1.00, .66), (-1.12, .64), (-1.12, 0)]
B.drape(TR, rp, roof, UP, step=(.12, .1), edge=.08, col=CARB)
B.drape(TR, rp, lambda z, x: add(roof(z, x), (0, -.022, 0)), (0, -1, 0), step=(.2, .2), edge=.12, col=BLK)
B.wall(TR, rp, roof, (0, -.022, 0), closed=False, col=BLK, inward=False, step=.06, ctr=(-.4, 0))
for x in (.08, .20): B.box(HL, (x, roof(.24, x)[1]-.03, .245), (.08, .03, .02), .004)
for x in (.08, .20): B.box(TR, (x, roof(.24, x)[1]-.03, .236), (.09, .04, .02), .004, col=BLK)
# mirrors on the windscreen pillars
for s in (1,):
    p = (.74, 1.30, .40); B.box(TR, p, (.16, .07, .035), .01, col=CARB); B.poly(ME, [(.67, 1.27, .382), (.81, 1.27, .382), (.81, 1.33, .382), (.67, 1.33, .382)], [(0, 1, 2, 3)], col=(.75, .8, .86), flip=True)
    B.tube(TR, [(.648, 1.31, .43), (.68, 1.30, .41)], .012, 5, col=BLK)
    B.box(TR, (.74, 1.30, .415), (.17, .015, .006), .002, col=ORA)

# ================================================================ slimming: the body, cage and cabin drawn above are narrowed; wheels, track and suspension are not
KX, KY, Y0 = .86, .94, .30                                          # narrower, and a little lower above the floor
for p in B.parts.values(): p.v = [(v[0]*KX, Y0+(v[1]-Y0)*KY if v[1] > Y0 else v[1], v[2]) for v in p.v]; p.n = [norm((n[0]/KX, n[1]/KY, n[2])) for n in p.n]

# ================================================================ chassis and suspension
B.box(TR, (0, .36, 0), (1.10, .10, 3.10), .03, col=DRK, mirror=False)
B.box(TR, (0, .62, -1.20), (.70, .40, .55), .03, col=(.06, .06, .065), mirror=False)          # engine, seen through the gaps
B.box(TR, (0, .44, 1.22), (.30, .20, .30), .03, col=(.05, .05, .055), mirror=False)
SPR, SHK = (.90, .28, .02), (.03, .03, .033)
def coil(a, b):
    """coil-over: black body, chrome rod, orange spring round both"""
    d = sub(b, a); L = math.sqrt(dot(d, d)); ax = norm(d); u = norm(cross(ax, (1, 0, 0) if abs(ax[0]) < .9 else (0, 0, 1))); v = cross(ax, u)
    B.tube(TR, [a, add(a, mul(ax, L*.55))], .024, 8, col=SHK); B.tube(ME, [add(a, mul(ax, L*.5)), b], .011, 6, col=CHR); B.tube(TR, [add(a, mul(ax, L*.93)), b], .030, 8, col=SHK)
    n, turns = 48, 6; pts = []
    for i in range(n+1):
        t = i/n; ang = 2*math.pi*turns*t; c = add(a, mul(ax, L*lerp(.18, .90, t))); pts.append(add(c, add(mul(u, .056*math.cos(ang)), mul(v, .056*math.sin(ang)))))
    B.tube(TR, pts, .0095, 5, col=SPR, angle=70)
    for k in (.16, .92): B.lathe(TR, [(.065, 0), (.065, .012), (0, .012)], add(a, mul(ax, L*k)), ax, 12, col=SHK)
for zc, s in ((AX, 1), (-AX, -1)):
    hz = TRK-.15
    for z0 in (zc+.20, zc-.20):
        B.tube(TR, [(.24, .30, z0), (hz, .28, zc)], .022, 6, col=BLK); B.tube(TR, [(.30, .62, z0*1+(-.02 if z0 > zc else .02)), (hz-.02, .60, zc)], .018, 6, col=BLK)
    B.tube(TR, [(hz, .26, zc), (hz-.02, .62, zc)], .035, 7, col=GREY)
    B.tube(ME, [(.18, .44, zc), (hz, .44, zc)], .022, 6, col=GREY)
    for k in range(3): B.lathe(ME, [(.035, -.03), (.035, .03)], (lerp(.22, hz-.05, (k+.5)/3), .44, zc), (1, 0, 0), 8, col=BLK) if k == 1 else None
    coil((hz-.08, .31, zc-.20), (.56, .96, zc-.47)) if s > 0 else coil((hz-.08, .32, zc-.16), (.52, 1.0, zc-.40))
B.tube(TR, [(.55, .36, -.40), (TRK-.15, .40, -AX+.04)], .035, 8, col=BLK)                       # rear trailing arms

# ================================================================ wheels: one design, hub at the origin, outside = +x
def wheel():
    M = Model(); w = TW/2; RC = RT-.024
    prof = [(RIM+.006, w-.030), (RIM+.03, w-.012), (RIM+.09, w+.006), (RT-.09, w+.010), (RT-.055, w+.002), (RC, w-.028), (RC, w-.10), (RC, 0),
            (RC, -w+.10), (RC, -w+.028), (RT-.055, -w-.002), (RT-.09, -w-.010), (RIM+.09, -w-.006), (RIM+.03, -w+.012), (RIM+.006, -w+.030)]
    M.lathe(TR, prof, (0, 0, 0), (1, 0, 0), 36, col=RUB, angle=50, mirror=False, flip=True)
    def block(a, xs, tw, col=RUB):
        """a tread lug at angle a: stations (x, r_bottom, r_top), tw = half width along the tread"""
        ca, sa = math.cos(a), math.sin(a); P = lambda x, r, t: (x, r*ca-t*sa, r*sa+t*ca)
        rings = [[P(x, rb, -tw), P(x, rt, -tw*.9), P(x, rt, tw*.9), P(x, rb, tw)] for x, rb, rt in xs]
        M.loft(TR, rings, True, True, col=col, angle=25, mirror=False)
    N = 16
    for i in range(N):
        a = 2*math.pi*i/N; b = a+math.pi/N
        for sg, aa in ((1, a), (-1, b)):
            block(aa, [(sg*.008, RC-.004, RT-.002), (sg*.075, RC-.004, RT-.002)], .040)
            block(aa+math.pi/N*.5, [(sg*.090, RC-.004, RT), (sg*(w-.03), RC-.004, RT), (sg*(w+.004), RT-.055, RT-.028), (sg*(w+.010), RT-.095, RT-.080)][::sg], .046)
    # rim: black, beadlock ring with bolts, six split spokes, centre cap
    BK, BK2 = (.030, .030, .032), (.050, .050, .053)
    M.lathe(ME, [(RIM+.006, w-.03), (RIM, w-.05), (RIM, -w+.04), (RIM+.006, -w+.03)], (0, 0, 0), (1, 0, 0), 32, col=BK, mirror=False, flip=False)
    M.lathe(ME, [(RIM+.006, w-.03), (RIM, w-.05), (RIM, -w+.04), (RIM+.006, -w+.03)], (0, 0, 0), (1, 0, 0), 32, col=BK, mirror=False, flip=True)
    d = w-.022
    M.lathe(ME, [(RIM-.030, d-.020), (RIM-.030, d), (RIM-.024, d+.008), (RIM+.024, d+.008), (RIM+.032, d), (RIM+.032, d-.016)], (0, 0, 0), (1, 0, 0), 32, col=BK2, angle=40, mirror=False)
    for i in range(16):
        a = 2*math.pi*(i+.5)/16; M.lathe(ME, [(.0065, 0), (.0065, .006), (0, .007)], (d+.008, RIM*math.cos(a), RIM*math.sin(a)), (1, 0, 0), 6, col=GREY, angle=20, mirror=False)
    M.lathe(ME, [(RIM-.030, d-.020), (RIM-.045, d-.070), (.095, d-.080)], (0, 0, 0), (1, 0, 0), 32, col=BK, mirror=False)
    for i in range(6):
        a = 2*math.pi*i/6; c, s_ = math.cos(a), math.sin(a)
        for off in (-.11, .11):
            R = lambda x, r, t: (x, r*c-t*s_, r*s_+t*c); rg = []
            for k, (r, wd, x) in enumerate(((.085, .020, d-.050), (.15, .017, d-.030), (RIM-.032, .016, d-.012))):
                t0 = off*r*.55; rg.append([R(x-.030, r, t0-wd), R(x, r, t0-wd), R(x, r, t0+wd), R(x-.030, r, t0+wd)])
            M.loft(ME, rg, False, False, col=BK, angle=30, mirror=False, flip=off < 0)
            M.loft(ME, rg, False, False, col=BK, angle=30, mirror=False, flip=off > 0)
    M.lathe(ME, [(.095, d-.080), (.095, d-.045), (.080, d-.030), (.045, d-.026), (0, d-.022)], (0, 0, 0), (1, 0, 0), 24, col=BK, mirror=False)
    M.lathe(ME, [(.040, d-.024), (.040, d-.010), (0, d-.008)], (0, 0, 0), (1, 0, 0), 16, col=ORA, mirror=False)
    for i in range(6): a = 2*math.pi*i/6+.5; M.lathe(ME, [(.009, d-.032), (.009, d-.018), (0, d-.016)], (0, .066*math.cos(a), .066*math.sin(a)), (1, 0, 0), 6, col=GREY, angle=20, mirror=False)
    M.lathe(ME, [(.06, -.03), (.16, -.03), (.16, -.05), (.06, -.05)], (0, 0, 0), (1, 0, 0), 28, col=(.30, .30, .30), angle=30, mirror=False, flip=True)
    return M
WH = wheel()

# ================================================================ finish
def place(M, x, f, yaw):
    W_ = Model()
    for k, p in M.parts.items(): q = W_.part(k); s = -1 if yaw else 1; q.v = [(v[0]*s+x, v[1]+HUB, v[2]*s+f) for v in p.v]; q.t = p.t; q.n = p.n; q.c = p.c
    return W_
wheels = [place(WH, s*TRK, f, s < 0) for f in (AX, -AX) for s in (1, -1)]
for k, v in B.parts.items(): print(f'  {k:18s} {len(v.t):6d}')
body, wt = B.tris(), WH.tris()*4; print(f'TRIANGLES body {body} + wheels {wt} ({WH.tris()}) = {body+wt}   {time.time()-T0:.1f}s')
assert body+wt < 30000
if '--quick' not in sys.argv:
    bake_ao([B], [B]+wheels, rays=48, dist=.8, floor=.12, gain=1.0, skip=(HL, TL)); bake_ao([WH], [WH], rays=32, dist=.12, floor=.2, ground=False); print(f'AO {time.time()-T0:.1f}s')
pbr = lambda c=(1, 1, 1, 1), r=1.0, m=0.0, **k: {'pbrMetallicRoughness': {'baseColorFactor': list(c), 'roughnessFactor': r, 'metallicFactor': m, **k}}
mats = {PA: pbr((1.0, .155, .004, 1), .38), TR: pbr(r=.6), ME: pbr(r=.38, m=.8),
        HL: {**pbr((.9, .92, .95, 1), .1), 'emissiveFactor': [.35, .35, .35]}, TL: {**pbr((.5, .02, .01, 1), .2), 'emissiveFactor': [1, .03, .02]}}
nodes = [{'name': 'Strix_Body', 'model': B}]+[{'name': f'Strix_Wheel_{n}', 't': (s*TRK, HUB, f), 'children': [{'name': f'Strix_Rim_{n}', 'model': WH, 'yaw': 0 if s > 0 else math.pi}]} for n, s, f in (('FL', 1, AX), ('FR', -1, AX), ('RL', 1, -AX), ('RR', -1, -AX))]
os.makedirs(os.path.dirname(OUT), exist_ok=True); write_glb(OUT, nodes, mats, []); print('wrote', os.path.normpath(OUT), os.path.getsize(OUT)//1024, 'KB', f'{time.time()-T0:.1f}s')

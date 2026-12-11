"""The Halden CS's detail atlas (2048 x 2048): tyres, round lamps, the cross-spoke wheel face, grille slats and kidneys,
tail lamps, indicators, lettering and plates. Colour (with alpha), normal and roughness. Drawing helpers come from the
Corvo's textures."""
import math
import numpy as np
from textures import Canvas, text, fbm, sm, normal_map, half, encode

DW = 2048
R = {'side': (0, 0, 2048, 256), 'tread': (0, 256, 2048, 512), 'lens': (0, 520, 512, 1032), 'mesh': (520, 520, 1032, 1032),
     'slats': (1040, 520, 2048, 776), 'kid': (1040, 790, 1300, 1046), 'tail': (1310, 790, 2048, 1046),
     'indic': (0, 1050, 256, 1150), 'fogl': (270, 1050, 526, 1150), 'crest': (540, 1046, 680, 1186), 'cs': (700, 1060, 900, 1140),
     'plateF': (0, 1200, 520, 1310), 'plateR': (540, 1200, 1060, 1310), 'gauge': (1080, 1060, 1592, 1260), 'white': (1900, 1900, 2040, 2040)}
def uvD(name, inset=0.0):
    """unit square (u right, v up) of an atlas rectangle -> uv"""
    x0, y0, x1, y1 = R[name]; return lambda u, v: ((x0+inset+(x1-x0-2*inset)*u)/DW, (y1-inset-(y1-y0-2*inset)*v)/DW)

def detail_textures():
    rng = np.random.default_rng(7); c = Canvas(DW, DW, (.5, .5, .5), .5); c.a[:] = 1
    # --- tyre sidewall and tread: a road tyre, subtle lettering
    c.rect(0, 0, 2048, 512, rgb=(.07, .07, .072), rough=.85)
    for y in (14, 24, 222, 232): c.line([(0, y), (2048, y)], 3, 2, addh=2)
    W = (.20, .20, .205)
    for k in (0, 1):
        o = k*1024; text(c, 'DIRT BUGGY', 'Arial Black.ttf', o+160, 84, o+760, 176, rgb=W, rough=.7, addh=1.2); text(c, '205/55 R15', 'Arial Bold.ttf', o+800, 110, o+990, 160, rgb=(.30, .30, .30), addh=.8)
    for i in range(48):
        x = i*42.67
        for y0, y1, sg in ((262, 330, 1), (440, 506, -1)): c.line([(x, y0), (x+22*sg, y1)], 8, 2, rgb=(.025, .025, .024), hgt=-8)
    for y in (345, 384, 423): c.line([(0, y), (2048, y)], 9, 2, rgb=(.025, .025, .024), hgt=-8)
    n = fbm(2048, 512, 64, rng, 5); du = np.clip((n-.40)*.8, 0, .35); du[:256] *= .4
    c.rgb[:512] += (np.array((.36, .31, .24), np.float32)-c.rgb[:512])*du[..., None]
    # --- round headlamp: bright reflector behind fluted glass, a bulb shield in the middle
    x0, y0 = R['lens'][:2]; Y, X = np.mgrid[0:512, 0:512].astype(np.float32); X = (X-255.5)/250; Y = (Y-255.5)/250; r = np.hypot(X, Y); th = np.arctan2(Y, X)
    v = .50+.26*np.cos(th*2+.2)*sm(r*1.4)+.16*np.cos(3*th+2.2*Y)*(1-r)+.22*sm((.35-r)/.3)-.30*sm((r-.80)/.16)
    fl = .5+.5*np.cos(X*math.pi*2*15); v += (fl-.5)*.20*sm((r-.25)/.1)
    v = np.where(r < .16, .26+.5*r, v); v = np.where(r < .06, .95, v)
    c.rgb[y0:y0+512, x0:x0+512] = np.clip(np.dstack([v*.96, v*.975, v]), .04, 1); c.hgt[y0:y0+512, x0:x0+512] = (fl*1.6)*(r < .9); c.rough[y0:y0+512, x0:x0+512] = .08
    # --- wheel face: a cross-spoke (mesh) disc; alpha 0 in the gaps. Centre (256, 256), radius 250 = the rim's inner lip
    x0, y0, x1, y1 = R['mesh']; c.rect(x0, y0, x1, y1, a=0, rgb=(.6, .6, .62), metal=1, rough=.3)
    cx, cy, RR = x0+256, y0+256, 250; SIL = dict(rgb=(.66, .66, .68), a=1, metal=1, rough=.28)
    c.disc(cx, cy, RR, r0=RR-22, **SIL, addh=2)                                          # the outer ring the spokes meet
    N = 20
    for i in range(N):
        a = 2*math.pi*i/N
        for sg in (1, -1):
            pts = [(cx+rr*math.cos(a+sg*.55*(rr-70)/(RR-90)), cy+rr*math.sin(a+sg*.55*(rr-70)/(RR-90))) for rr in np.linspace(70, RR-12, 12)]
            c.line(pts, 11, 1.6, **SIL, addh=2.5)
    c.disc(cx, cy, 92, **SIL, addh=3)                                                   # the hub
    for k in range(5):
        a = 2*math.pi*k/5+.3; c.disc(cx+58*math.cos(a), cy+58*math.sin(a), 9, rgb=(.25, .25, .26), a=1, metal=1, rough=.4, addh=-2)
    c.disc(cx, cy, 40, rgb=(.80, .80, .82), a=1, metal=1, rough=.18, addh=3); c.disc(cx, cy, 34, r0=30, rgb=(.06, .06, .07), a=1, metal=0, rough=.4)
    text(c, 'H', 'Arial Black.ttf', cx-14, cy-17, cx+14, cy+17, stretch=False, rgb=(.08, .08, .09), a=1, metal=0, addh=1)
    # --- grille: horizontal black slats over a dark gap
    x0, y0, x1, y1 = R['slats']; c.rect(x0, y0, x1, y1, rgb=(.006, .006, .007), hgt=-4, rough=.8)
    for y in range(y0+10, y1, 26): c.line([(x0, y), (x1, y)], 13, 2, rgb=(.035, .035, .038), hgt=0, rough=.5)
    # --- kidney: vertical slats
    x0, y0, x1, y1 = R['kid']; c.rect(x0, y0, x1, y1, rgb=(.006, .006, .007), hgt=-4, rough=.8)
    for x in range(x0+8, x1, 22): c.line([(x, y0), (x, y1)], 11, 2, rgb=(.04, .04, .043), hgt=0, rough=.5)
    # --- tail lamp (u: inner end at the plate -> outer corner, v up): white reversing lamp, red, amber; a moulded grid all over
    x0, y0, x1, y1 = R['tail']; w, h = x1-x0, y1-y0
    c.rect(x0, y0, x1, y1, rgb=(.42, .012, .016), rough=.10)
    c.rect(x0, y0, x0+.155*w, y1, rgb=(.80, .80, .78), rough=.08)
    c.rect(x0+.86*w, y0, x1, y1, rgb=(.95, .40, .03), rough=.10)
    c.rect(x0+.16*w, y0+.30*h, x0+.85*w, y0+.62*h, rgb=(.30, .010, .012), rough=.10)
    for i in range(0, w, 9): c.line([(x0+i, y0), (x0+i, y1)], 1.6, 1.4, rgb=(.10, .01, .01), addh=-1.2)
    for i in range(0, h, 9): c.line([(x0, y0+i), (x1, y0+i)], 1.6, 1.4, rgb=(.10, .01, .01), addh=-1.2)
    for uc in (.155, .86): c.line([(x0+uc*w, y0), (x0+uc*w, y1)], 5, 1.5, rgb=(.05, .05, .05))
    # --- indicator (amber, ribbed) and fog lamp (clear, fluted)
    x0, y0, x1, y1 = R['indic']; c.rect(x0, y0, x1, y1, rgb=(.90, .42, .04), rough=.1)
    for x in range(x0, x1, 10): c.line([(x, y0), (x, y1)], 2, 1.5, rgb=(.6, .25, .02), addh=-1)
    x0, y0, x1, y1 = R['fogl']; c.rect(x0, y0, x1, y1, rgb=(.72, .73, .74), rough=.06)
    for x in range(x0, x1, 7): c.line([(x, y0), (x, y1)], 2, 1.5, rgb=(.50, .51, .52), addh=-1.5)
    for y in range(y0, y1, 20): c.line([(x0, y), (x1, y)], 1.5, 1.5, rgb=(.55, .56, .57))
    # --- lettering (alpha outside): a made-up crest (red ring, white field, black H) and chrome CS script
    for k in ('crest', 'cs'): c.rect(*R[k], a=0)
    x0, y0, x1, y1 = R['crest']; cx, cy = (x0+x1)/2, (y0+y1)/2
    c.disc(cx, cy, 68, rgb=(.70, .71, .72), a=1, metal=1, rough=.2, addh=2); c.disc(cx, cy, 62, rgb=(.55, .03, .03), a=1, metal=0, rough=.25); c.disc(cx, cy, 44, rgb=(.92, .92, .90), rough=.25)
    text(c, 'H', 'Arial Black.ttf', cx-22, cy-30, cx+22, cy+30, stretch=False, rgb=(.03, .03, .03), addh=1)
    x0, y0, x1, y1 = R['cs']; text(c, 'CS', 'Arial Bold Italic.ttf', x0+20, y0+8, x1-20, y1-8, rgb=(.80, .81, .82), a=1, addh=3, rough=.15, metal=1)
    # --- number plates: front white, rear yellow
    for k, bg in (('plateF', (.92, .92, .90)), ('plateR', (.95, .76, .06))):
        x0, y0, x1, y1 = R[k]; c.rect(x0, y0, x1, y1, 8, rgb=bg, rough=.25); text(c, 'H87 CSR', 'DIN Alternate Bold.ttf', x0+40, y0+22, x1-40, y1-22, rgb=(.02, .02, .02))
    # --- dials
    x0, y0, x1, y1 = R['gauge']; c.rect(x0, y0, x1, y1, rgb=(.03, .03, .032), rough=.4)
    for gx in (140, 372):
        c.disc(x0+gx, y0+100, 84, rgb=(.55, .55, .55)); c.disc(x0+gx, y0+100, 79, rgb=(.02, .02, .022))
        for i in range(13): a = math.radians(225-i*22.5); c.line([(x0+gx+70*math.cos(a), y0+100-70*math.sin(a)), (x0+gx+60*math.cos(a), y0+100-60*math.sin(a))], 3, 1.2, rgb=(.9, .9, .9))
        a = math.radians(160); c.line([(x0+gx, y0+100), (x0+gx+64*math.cos(a), y0+100-64*math.sin(a))], 4, 1.2, rgb=(.95, .25, .05))
    c.rect(*R['white'], rgb=(1, 1, 1), rough=.4)
    nm = normal_map(c.hgt, .35); orm = np.dstack([np.ones_like(c.rough), np.clip(c.rough, .05, 1), c.metal])
    return encode(c.rgb, 92, c.a), encode(half(nm), 90), encode(half(orm), 85)

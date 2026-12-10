"""The Pepper ST's detail atlas (2048 x 2048): tyres, lamps, the honeycomb grille, lettering and plates. Colour (with alpha),
normal and roughness. Drawing helpers come from the Corvo's textures."""
import math
import numpy as np
from textures import Canvas, text, arc_text, fbm, noise, sm, normal_map, half, encode

DW = 2048
R = {'side': (0, 0, 2048, 256), 'tread': (0, 256, 2048, 512), 'head': (0, 520, 1024, 776), 'tail': (0, 790, 1024, 1046),
     'honey': (1040, 520, 2048, 1010), 'badge': (0, 1060, 640, 1150), 'st': (660, 1060, 820, 1150), 'crest': (840, 1050, 1000, 1160),
     'plateF': (0, 1180, 520, 1290), 'plateR': (540, 1180, 1060, 1290), 'gauge': (1080, 1060, 1592, 1260), 'white': (1900, 1900, 2040, 2040)}
def uvD(name, inset=0.0):
    """unit square (u right, v up) of an atlas rectangle -> uv"""
    x0, y0, x1, y1 = R[name]; return lambda u, v: ((x0+inset+(x1-x0-2*inset)*u)/DW, (y1-inset-(y1-y0-2*inset)*v)/DW)

def detail_textures():
    rng = np.random.default_rng(5); c = Canvas(DW, DW, (.5, .5, .5), .5); c.a[:] = 1
    # --- tyre sidewall and tread (as the Corvo's, a road-ish pattern)
    c.rect(0, 0, 2048, 512, rgb=(.07, .07, .072), rough=.85)
    for y in (14, 24, 222, 232): c.line([(0, y), (2048, y)], 3, 2, addh=2)
    W = (.20, .20, .205)
    for k in (0, 1):
        o = k*1024; text(c, 'DIRT BUGGY', 'Arial Black.ttf', o+160, 84, o+760, 176, rgb=W, rough=.7, addh=1.2); text(c, '205/40 R18', 'Arial Bold.ttf', o+800, 110, o+990, 160, rgb=(.30, .30, .30), addh=.8)
    for i in range(48):
        x = i*42.67
        for y0, y1, sg in ((262, 330, 1), (440, 506, -1)): c.line([(x, y0), (x+22*sg, y1)], 8, 2, rgb=(.025, .025, .024), hgt=-8)
    for y in (345, 384, 423): c.line([(0, y), (2048, y)], 9, 2, rgb=(.025, .025, .024), hgt=-8)
    n = fbm(2048, 512, 64, rng, 5); du = np.clip((n-.40)*.8, 0, .35); du[:256] *= .4
    c.rgb[:512] += (np.array((.36, .31, .24), np.float32)-c.rgb[:512])*du[..., None]
    # --- headlamp (u: inner end -> outer tip, v up): smoked black bowl, four LED cubes in a rising row, a chrome cup round each
    x0, y0, x1, y1 = R['head']; w, h = x1-x0, y1-y0
    Y, X = np.mgrid[0:h, 0:w].astype(np.float32); u, v = X/w, 1-Y/h
    base = .035+.03*sm((v-.3)/.6)+.02*np.cos(u*math.pi*14)**2
    c.rgb[y0:y1, x0:x1] = np.dstack([base, base, base*1.08]); c.rough[y0:y1, x0:x1] = .08
    for k in range(4):
        uc = .30+.155*k; vc = .30+.30*(uc-.30)/.47; px, py = x0+uc*w, y1-vc*h
        c.rect(px-.058*w, py-.20*h, px+.058*w, py+.20*h, 6, rgb=(.30, .31, .33), addh=1.5, metal=1, rough=.15)
        c.rect(px-.042*w, py-.15*h, px+.042*w, py+.15*h, 4, rgb=(.40, .42, .46), rough=.05)
        c.line([(px-.042*w, py), (px+.042*w, py)], 3, 1, rgb=(.45, .46, .50))
    # --- tail lamp (u: inner tip -> the front tip on the side, v up): dark red, a smoked band with the reversing lamps, a bright light bar and LED dashes
    x0, y0, x1, y1 = R['tail']; w, h = x1-x0, y1-y0
    c.rect(x0, y0, x1, y1, rgb=(.20, .006, .010), rough=.08)
    for i in range(0, w, 9): c.line([(x0+i, y0), (x0+i, y1)], 2, 1.5, rgb=(.15, .004, .008), addh=-1)
    c.rect(x0+.10*w, y1-.92*h, x0+.62*w, y1-.52*h, 30, rgb=(.05, .04, .04), rough=.06)
    for uc in (.24, .44): c.disc(x0+uc*w, y1-.72*h, .13*h, rgb=(.42, .42, .44), addh=1); c.disc(x0+uc*w, y1-.72*h, .07*h, rgb=(.70, .70, .72))
    c.line([(x0+.04*w, y1-.42*h), (x0+.70*w, y1-.36*h)], .09*h, 4, rgb=(1.0, .10, .08), addh=2)
    for i in range(14): uc = .58+.027*i; c.line([(x0+uc*w, y1-.16*h), (x0+uc*w, y1-.46*h)], .012*w, 2, rgb=(.95, .08, .06))
    # --- honeycomb: gloss black cells, deep holes
    x0, y0, x1, y1 = R['honey']; c.rect(x0, y0, x1, y1, rgb=(.010, .010, .011), hgt=-3, rough=.7)
    s = 30.0
    for j in range(int((y1-y0)/(s*.866))+2):
        for i in range(int((x1-x0)/s)+2):
            cx, cy = x0+i*s+(s/2 if j % 2 else 0), y0+j*s*.866
            hexa = [(cx+.5*s*math.cos(a), cy+.5*s*math.sin(a)) for a in np.linspace(math.pi/6, math.pi/6+2*math.pi, 7)]
            c.line(hexa, 5, 1.5, rgb=(.04, .04, .044), hgt=0, rough=.55)
    # --- lettering (alpha outside)
    for k in ('badge', 'crest'): c.rect(*R[k], a=0)
    x0, y0, x1, y1 = R['badge']; text(c, 'PEPPER', 'Arial Black.ttf', x0+20, y0+16, x1-20, y1-16, rgb=(.78, .79, .80), a=1, addh=3, rough=.15, metal=1)
    x0, y0, x1, y1 = R['st']; c.rect(x0, y0, x1, y1, 10, rgb=(.66, .67, .68), metal=1, rough=.2); c.rect(x0+7, y0+7, x1-7, y1-7, 6, rgb=(.62, .02, .03), rough=.3); text(c, 'ST', 'Arial Black.ttf', x0+28, y0+20, x1-28, y1-20, rgb=(.90, .90, .90), addh=2, rough=.2)
    x0, y0, x1, y1 = R['crest']; cx, cy = (x0+x1)/2, (y0+y1)/2
    sl, X, Y = c.win(x0, y0, x1-1, y1-1); e = ((X-cx)/76)**2+((Y-cy)/50)**2; c.put(sl, np.clip((1-e)*40, 0, 1), rgb=(.70, .71, .72), a=1, metal=1, rough=.2); c.put(sl, np.clip((.80-e)*40, 0, 1), rgb=(.03, .10, .35), metal=0, rough=.25)
    text(c, 'P', 'Arial Bold Italic.ttf', cx-20, cy-28, cx+20, cy+28, stretch=False, rgb=(.85, .86, .88), metal=1, addh=2)
    # --- number plates: front white, rear yellow
    for k, bg in (('plateF', (.92, .92, .90)), ('plateR', (.95, .76, .06))):
        x0, y0, x1, y1 = R[k]; c.rect(x0, y0, x1, y1, 8, rgb=bg, rough=.25); text(c, 'DB19 PEP', 'DIN Alternate Bold.ttf', x0+40, y0+22, x1-40, y1-22, rgb=(.02, .02, .02))
    # --- dials
    x0, y0, x1, y1 = R['gauge']; c.rect(x0, y0, x1, y1, rgb=(.03, .03, .032), rough=.4)
    for gx in (140, 372):
        c.disc(x0+gx, y0+100, 84, rgb=(.55, .55, .55)); c.disc(x0+gx, y0+100, 79, rgb=(.02, .02, .022))
        for i in range(13): a = math.radians(225-i*22.5); c.line([(x0+gx+70*math.cos(a), y0+100-70*math.sin(a)), (x0+gx+60*math.cos(a), y0+100-60*math.sin(a))], 3, 1.2, rgb=(.9, .9, .9))
        a = math.radians(160); c.line([(x0+gx, y0+100), (x0+gx+64*math.cos(a), y0+100-64*math.sin(a))], 4, 1.2, rgb=(.95, .25, .05))
    c.rect(*R['white'], rgb=(1, 1, 1), rough=.4)
    nm = normal_map(c.hgt, .35); orm = np.dstack([np.ones_like(c.rough), np.clip(c.rough, .05, 1), c.metal])
    return encode(c.rgb, 92, c.a), encode(half(nm), 90), encode(half(orm), 85)

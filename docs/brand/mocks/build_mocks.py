#!/usr/bin/env python3
"""Berberine mocks only: logos, palette, storybook, settings pane. No repo writes."""
import json, os, math
from pathlib import Path
from PIL import Image, ImageDraw
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = Path("/workspace/berberine-brand")
OUT = ROOT / "out"
OUT.mkdir(exist_ok=True)
PLANTS = ROOT / "plants"

# Palette — darker, bitter, sampled where noted
INK = "#0A0A0B"
CHAR = "#121214"
GRAPH = "#1A1A1D"
PLATE = "#242428"
FLOWER = "#FFC41F"   # Hive: lead yellow, close to Bumble #FFC629 but not a copy
ROOTY = "#C99A0E"    # Root: deep honey, Hive darkened, pressed / deeper fill
BARK = "#8A6608"     # Bark: darker Hive wood, focus ring on flashbang
# Lit #E1D861 dropped: green-gold, clashes with Hive. Cup / old olive Root and Bark retired.
PETAL = FLOWER
FLASH = "#F3F0E6"
BONE = "#E8E2D2"
HAIR = "#D4CFC0"
BERRY = "#8E1D1D"    # dark berry, text on light
BERRYF = "#A33A32"   # berry fill, light text on it
OK_D = "#7A8A32"
OK_L = "#5C6B24"
MUTE_D = "#8A8578"
MUTE_L = "#5A574E"
LINE_D = "#3A3934"
LINE_L = "#B8B3A3"

def lum(h):
    h=h.lstrip('#'); r,g,b=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    f=lambda c: c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4
    return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)
def cr(a,b):
    la,lb=lum(a),lum(b)
    if la<lb: la,lb=lb,la
    return round((la+0.05)/(lb+0.05),2)

pairs = {
 "Hive on Ink": cr(FLOWER, INK),
 "Ink on Hive": cr(INK, FLOWER),
 "Root on Ink": cr(ROOTY, INK),
 "Ink on Root": cr(INK, ROOTY),
 "Bark on Ink": cr(BARK, INK),
 "Bark on Flash": cr(BARK, FLASH),
 "Hive on Flash": cr(FLOWER, FLASH),
 "Flower on Flash": cr(FLOWER, FLASH),
 "Ink on Flash": cr(INK, FLASH),
 "Flash on Ink": cr(FLASH, INK),
 "Bone on Ink": cr(BONE, INK),
 "Mute dark on Ink": cr(MUTE_D, INK),
 "Mute light on Flash": cr(MUTE_L, FLASH),
 "Berry text on Flash": cr(BERRY, FLASH),
 "Flash on Berry fill": cr(FLASH, BERRYF),
 "Berry fill on Ink": cr(BERRYF, INK),
 "OK dark on Ink": cr(OK_D, INK),
 "OK light on Flash": cr(OK_L, FLASH),
 "Line dark on Char": cr(LINE_D, CHAR),
 "Line light on Flash": cr(LINE_L, FLASH),
}
print("CONTRAST", json.dumps(pairs, indent=2))
json.dump(pairs, open(OUT/"contrast.json","w"), indent=2)

# --- plant crops ---
crops = [
 ("Berberis_vulgaris_02.jpg", (420,180,1500,1260), "flower-cups.jpg"),
 ("Berberis_vulgaris_barberry_hanging_racemes_of_small_yellow_flowers_among_oval_gr.jpg", (700,200,1600,1100), "raceme.jpg"),
 ("Berberis_vulgaris_fruits_-_4.jpg", (200,200,1700,1100), "berries.jpg"),
 ("Hydrastidis_rhizoma_239128.jpg", (80,80,1520,1120), "rhizome.jpg"),
]
for src, box, dest in crops:
    im=Image.open(PLANTS/src).convert("RGB").crop(box)
    # max width 1200
    if im.width>1200:
        im=im.resize((1200, int(im.height*1200/im.width)), Image.Resampling.LANCZOS)
    im.save(OUT/dest, quality=90)
    print("crop", dest, im.size)

# --- logos ---
font_path = next(ROOT.joinpath("fonts").glob("SpaceGrotesk*"))
base = TTFont(str(font_path))
font = instancer.instantiateVariableFont(base, {"wght": 600})
gs = font.getGlyphSet(); cmap = font.getBestCmap(); upm = font["head"].unitsPerEm
word = "berberine"

def text_path(s, size, x, y, tracking=0):
    sc=size/upm; out=[]
    for ch in s:
        g=cmap[ord(ch)]
        p=SVGPathPen(gs); tp=TransformPen(p,(sc,0,0,-sc,x,y)); gs[g].draw(tp); out.append(p.getCommands())
        x += gs[g].width*sc + tracking
    return " ".join(out), x

def rr(x,y,w,h,r,fill, extra=""):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" {extra}/>'

def tile(bg, inner, r=36):
    return f'<rect width="256" height="256" rx="{r}" fill="{bg}"/>{inner}'

# Dose A: scored tablet (functional small dose)
def dose_scored(fill, groove):
    # hard-ish rounded rect, vertical score
    return (rr(56, 72, 144, 112, 22, fill)
            + f'<rect x="126" y="88" width="4" height="80" rx="1" fill="{groove}"/>')

# Dose B: hard capsule with equator (no dots)
def dose_capsule(fill, groove):
    return (rr(40, 88, 176, 80, 40, fill)
            + f'<rect x="126" y="96" width="4" height="64" rx="1" fill="{groove}"/>')

# Dose C: hexagonal tablet (6 sides from 6 petals), with a score
def dose_hex(fill, groove):
    cx,cy,R=128,128,86
    pts=[]
    for i in range(6):
        a=math.radians(-90+i*60)
        pts.append(f"{cx+R*math.cos(a):.1f},{cy+R*math.sin(a):.1f}")
    return (f'<polygon points="{" ".join(pts)}" fill="{fill}"/>'
            + f'<rect x="126" y="{cy-48}" width="4" height="96" rx="1" fill="{groove}"/>')

# Tiles A: tight 2x2, one yellow, sharp-ish 10px
def tiles_tight(a,b,acc):
    g,s,r=10,68,10
    x0,y0=51,51
    cells=[(0,0,a),(1,0,acc),(0,1,b),(1,1,b)]
    return "".join(rr(x0+c*(s+g), y0+row*(s+g), s, s, r, col) for c,row,col in cells)

# Tiles B: raceme — hanging column, one yellow, staggered slightly
def tiles_raceme(a,b,acc):
    # 4 pills hanging, widths vary, one is accent
    out=[]
    specs=[(78,40,90,36,a),(92,88,68,32,acc),(80,132,86,32,b),(98,176,58,28,b)]
    for x,y,w,h,c in specs:
        out.append(rr(x,y,w,h,10,c))
    return "".join(out)

# Tiles C: tight 2x2, yellow tile smaller (small dose)
def tiles_dose(a,b,acc):
    return (rr(48,48,86,86,10,a)+rr(146,56,62,62,10,acc)
            +rr(48,146,86,62,10,b)+rr(146,132,62,76,10,b))

def svg(w,h,body,bg=None):
    b=f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{b}{body}</svg>'

def logo_card(mark_on_ink, mark_on_flower, mark_plain_ink, mark_plain_flower):
    W,H=1200,560
    body=f'<rect width="600" height="{H}" fill="{INK}"/><rect x="600" width="600" height="{H}" fill="{FLASH}"/>'
    # large app icons
    body += f'<g transform="translate(48 40)">{tile(GRAPH, mark_on_ink)}</g>'
    body += f'<g transform="translate(648 40)">{tile(FLOWER, mark_on_flower)}</g>'
    # also charcoal-on-flash and flower-on-ink as plain marks (no tile) at right of each
    # small sizes 96, 48, 22, 18
    for i,(sz,label) in enumerate([(96,"96"),(48,"48"),(22,"22"),(18,"18")]):
        sc=sz/256
        y=40 + (0 if i<2 else 120)
        xoff = 330 if i%2==0 else 330+110
        xoff2 = 930 if i%2==0 else 930+110
        if i>=2:
            y=40+130
            xoff = 330 + (0 if i==2 else 50)
            xoff2 = 930 + (0 if i==2 else 50)
        body += f'<g transform="translate({xoff} {y}) scale({sc})">{tile(GRAPH, mark_on_ink)}</g>'
        body += f'<g transform="translate({xoff2} {y}) scale({sc})">{tile(FLOWER, mark_on_flower)}</g>'
    # menu-bar 18px on a fake bar
    body += f'<rect x="48" y="320" width="504" height="28" fill="#1C1C1E"/>'
    body += f'<g transform="translate(58 325) scale({18/256})">{tile(GRAPH, mark_on_ink, r=40)}</g>'
    body += f'<rect x="648" y="320" width="504" height="28" fill="#E8E8EA"/>'
    body += f'<g transform="translate(658 325) scale({18/256})">{tile(FLOWER, mark_on_flower, r=40)}</g>'
    # wordmarks
    d1,end1=text_path(word, 72, 48, 470, tracking=-0.5)
    d2,end2=text_path(word, 72, 648, 470, tracking=-0.5)
    body += f'<path d="{d1}" fill="{FLASH}"/>'
    body += f'<path d="{d2}" fill="{INK}"/>'
    # size labels
    body += f'<text x="48" y="318" font-family="ui-monospace,monospace" font-size="11" fill="{MUTE_D}">app icon 256 · 96 · 48 · menu bar 22 / 18</text>'
    body += f'<text x="648" y="318" font-family="ui-monospace,monospace" font-size="11" fill="{MUTE_L}">app icon 256 · 96 · 48 · menu bar 22 / 18</text>'
    return svg(W,H,body)

variants = {
 "dose-scored": (dose_scored(FLOWER, INK), dose_scored(INK, FLOWER)),
 "dose-capsule": (dose_capsule(FLOWER, INK), dose_capsule(INK, FLOWER)),
 "dose-hex": (dose_hex(FLOWER, INK), dose_hex(INK, FLOWER)),
 "tiles-tight": (tiles_tight(BONE, MUTE_D, FLOWER), tiles_tight(INK, "#3A3934", INK)),
 "tiles-raceme": (tiles_raceme(BONE, MUTE_D, FLOWER), tiles_raceme(INK, "#3A3934", INK)),
 "tiles-dose": (tiles_dose(BONE, MUTE_D, FLOWER), tiles_dose(INK, "#3A3934", INK)),
}
svgs={}
for name,(m_dark,m_light) in variants.items():
    # m_dark is yellow mark for graphite tile; m_light is ink mark for flower tile
    s=logo_card(m_dark, m_light, m_dark, m_light)
    p=OUT/f"logo-{name}.svg"
    p.write_text(s)
    svgs[name]=p
    print("svg", p)

# palette svg
def sw(x,y,w,h,col,name,fg):
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{col}"/>'
            f'<text x="{x+14}" y="{y+h-32}" font-family="ui-sans-serif,sans-serif" font-size="16" font-weight="600" fill="{fg}">{name}</text>'
            f'<text x="{x+14}" y="{y+h-12}" font-family="ui-monospace,monospace" font-size="13" fill="{fg}">{col}</text>')
pb=f'<rect width="1200" height="620" fill="{INK}"/>'
ys=[(FLOWER,"Hive (lead)",INK),(ROOTY,"Root",INK),(BARK,"Bark",FLASH)]
for i,(c,n,fg) in enumerate(ys):
    pb+=sw(24+i*(376+12),24,376,150,c,n,fg)
neus=[(INK,"Ink",FLASH),(CHAR,"Charcoal",FLASH),(GRAPH,"Graphite",FLASH),(PLATE,"Plate",FLASH),
      (FLASH,"Flashbang",INK),(BONE,"Bone",INK),(HAIR,"Hairline",INK)]
w=(1200-48-6*10)/7
for i,(c,n,fg) in enumerate(neus):
    pb+=sw(24+i*(w+10),198,w,140,c,n,fg)
fn=[(BERRY,"Berry (text)",FLASH),(BERRYF,"Berry fill",FLASH),(OK_D,"Success dark",INK),(OK_L,"Success light",FLASH),
    (MUTE_D,"Muted dark",INK),(MUTE_L,"Muted light",FLASH)]
w=(1200-48-5*10)/6
for i,(c,n,fg) in enumerate(fn):
    pb+=sw(24+i*(w+10),362,w,140,c,n,fg)
pb+=f'<text x="24" y="540" font-family="ui-sans-serif,sans-serif" font-size="15" fill="{BONE}">Charcoal-led. Hive is the lead yellow, close to Bumble #FFC629, not a copy. Root and Bark are Hive darkened. Lit was dropped. Flat fills only.</text>'
pb+=f'<text x="24" y="564" font-family="ui-sans-serif,sans-serif" font-size="15" fill="{MUTE_D}">Hive on Ink {pairs["Hive on Ink"]}:1 · Ink on Hive {pairs["Ink on Hive"]}:1 · Root on Ink {pairs["Root on Ink"]}:1 · Bark on Flash {pairs["Bark on Flash"]}:1 · Hive on Flash {pairs["Hive on Flash"]}:1 (fails — never text on light)</text>'
(OUT/"palette-dark.svg").write_text(svg(1200,620,pb))
print("palette svg written")

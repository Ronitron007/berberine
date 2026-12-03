from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import glob
f=TTFont(glob.glob("fonts/Bricolage*")[0])
f=instancer.instantiateVariableFont(f,{"wght":800,"opsz":72,"wdth":100})
gs=f.getGlyphSet(); cmap=f.getBestCmap(); upm=f["head"].unitsPerEm
def text_path(s,size,x,y,skip=None,tracking=0):
    # returns (path d, width, positions) ; skip: set of char indices to omit
    sc=size/upm; x0=x; out=[]; pos=[]
    for i,ch in enumerate(s):
        g=cmap[ord(ch)]; pos.append(x)
        if not(skip and i in skip):
            p=SVGPathPen(gs); tp=TransformPen(p,(sc,0,0,-sc,x,y)); gs[g].draw(tp); out.append(p.getCommands())
        x+=gs[g].width*sc+tracking
    return " ".join(out),x-x0,pos
Y="#F6C90E"; C="#1C1C1E"; P="#FAF8F2"
def rr(x,y,w,h,r,fill,extra=""): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" {extra}/>'
# --- marks, drawn in 256 box, mark colour m on background tile bg
def mark1(m,bg=None):  # b from tiles: stem + outlined bowl
    s=rr(70,40,50,176,18,m)
    s+=f'<rect x="141" y="119" width="56" height="75" rx="18" fill="none" stroke="{m}" stroke-width="46" transform="translate(-9 12)"/>'
    return s
def mark1b(m,hole):
    # solid tiles: stem + bowl tile with hole
    return rr(66,36,54,184,18,m)+rr(130,108,66,112,18,m)+rr(150,128,26,72,8,hole)
def mark2(m,acc,bg): # dose pill that is a window
    s=rr(36,88,184,80,40,m)
    s+=''.join(f'<circle cx="{86+i*0}" cy="0" r="0"/>' for i in range(0))
    s+=f'<circle cx="84" cy="128" r="11" fill="{bg}"/><circle cx="116" cy="128" r="11" fill="{bg}"/><circle cx="148" cy="128" r="11" fill="{bg}"/>'
    return s
def mark3(c1,c2,c3): # 2x2 tiles, one yellow (evolution of current icon)
    return rr(52,52,86,100,22,c2)+rr(150,52,54,56,18,c1)+rr(150,120,54,84,18,c3)+rr(52,164,86,40,16,c3)
def mark4(m): # squircle drop: 3 round corners, 1 sharp (top-right)
    x,y,s,r=48,48,160,56
    return f'<path d="M{x+r} {y} H{x+s} V{y+s-r} A{r} {r} 0 0 1 {x+s-r} {y+s} H{x+r} A{r} {r} 0 0 1 {x} {y+s-r} V{y+r} A{r} {r} 0 0 1 {x+r} {y} Z" fill="{m}"/>'
def tile(inner,bg,size=256,r=58): return f'<rect width="256" height="256" rx="{r}" fill="{bg}"/>{inner}'
def svg(w,h,body,bg=None):
    b=f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{b}{body}</svg>'
# wordmark with tittle square: "berberine", i-dot (index 7? b e r b e r i n e -> i at 6)
word="berberine"
xh=f["OS/2"].sxHeight
def wordmark(x,y,size,ink,acc,dot="square"):
    d,w,pos=text_path(word,size,x,y,tracking=-size*0.01)
    # find i glyph: draw without? simpler: overlay accent dot on the tittle location
    return d,w,pos

def text_path2(size,x,y,tracking=0):
    sc=size/upm; out=[]; pos=[]
    for i,ch in enumerate(word):
        c2='\u0131' if i==6 else ch
        g=cmap[ord(c2)]; pos.append((x,gs[g].width*sc))
        p=SVGPathPen(gs); tp=TransformPen(p,(sc,0,0,-sc,x,y)); gs[g].draw(tp); out.append(p.getCommands())
        x+=gs[g].width*sc+tracking
    return " ".join(out),pos
def build(markY_tile, markC_tile):
    W,H=1200,520; size=104
    body=f'<rect width="600" height="{H}" fill="{P}"/><rect x="600" width="600" height="{H}" fill="{C}"/>'
    body+=f'<g transform="translate(48 40)">{markY_tile}</g><g transform="translate(648 40)">{markC_tile}</g>'
    for i,sx in enumerate([0.375,0.19]):
        body+=f'<g transform="translate(330 {44+(0 if i==0 else 110)}) scale({sx})">{markY_tile}</g>'
        body+=f'<g transform="translate(930 {44+(0 if i==0 else 110)}) scale({sx})">{markC_tile}</g>'
    for ox,ink in ((48,C),(648,P)):
        d,pos=text_path2(size,ox,440,-1)
        body+=f'<path d="{d}" fill="{ink}"/>'
        px,gw=pos[6]; sc=size/upm
        ts=0.2*size
        body+=f'<rect x="{px+gw/2-ts/2}" y="{440-xh*sc-ts-size*0.07}" width="{ts}" height="{ts}" rx="{ts*0.3}" fill="{Y}"/>'
    return svg(W,H,body)
G="#2C2C2F"
def t(bg,inner): return f'<rect width="256" height="256" rx="58" fill="{bg}"/>{inner}'
def m1(ink,hole): return rr(62,34,52,188,18,ink)+rr(96,100,104,122,42,ink)+rr(136,140,24,42,12,hole)
def m2(ink,dot): return rr(34,88,188,80,40,ink)+''.join(f'<circle cx="{86+42*i}" cy="128" r="12" fill="{dot}"/>' for i in range(3))
def m3(acc,a,b): return rr(52,52,86,100,22,a)+rr(150,52,54,56,18,acc)+rr(150,120,54,84,18,b)+rr(52,164,86,40,16,b)
def m4(ink,line):
    x,y,sz,r=48,48,160,60
    d=f'M{x+r} {y} H{x+sz} V{y+sz-r} A{r} {r} 0 0 1 {x+sz-r} {y+sz} H{x+r} A{r} {r} 0 0 1 {x} {y+sz-r} V{y+r} A{r} {r} 0 0 1 {x+r} {y} Z'
    return f'<path d="{d}" fill="{ink}"/>'+rr(92,100,72,14,7,line)+rr(92,128,72,14,7,line)+rr(92,156,44,14,7,line)
out={
 "c1":build(t(Y,m1(C,Y)),t(G,m1(Y,G))),
 "c2":build(t(Y,m2(C,Y)),t(G,m2(Y,G))),
 "c3":build(t("#EFEAD8",m3(Y,C,"#6B6B70")),t(G,m3(Y,P,"#6B6B70"))),
 "c4":build(t(C,m4(Y,C)),t(Y,m4(C,Y))),
}
for k,v in out.items(): open(f"logo-{k}.svg","w").write(v)

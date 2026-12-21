import sys, math
sys.path.insert(0,'/home/claude/seed')
from catalog import *
from PIL import Image, ImageDraw, ImageFont, ImageFilter
OUT='/home/claude/gm-remote/public/demo/'
B='/usr/share/fonts/opentype/inter/Inter-Bold.otf'; R='/usr/share/fonts/opentype/inter/Inter-Medium.otf'
import os
if not os.path.exists(B):
    B='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; R='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
def hexc(h): h=h.lstrip('#'); return tuple(int(h[i:i+2],16) for i in (0,2,4))
def grad(w,h,c1,c2):
    im=Image.new('RGB',(w,h),c1); d=ImageDraw.Draw(im)
    for y in range(h):
        t=y/h; d.line([(0,y),(w,y)],fill=tuple(int(c1[i]*(1-t)+c2[i]*t) for i in range(3)))
    return im
def wrap(d,text,font,maxw):
    words=text.split(); lines=[]; cur=''
    for w in words:
        tst=(cur+' '+w).strip()
        if d.textlength(tst,font=font)<=maxw: cur=tst
        else: lines.append(cur); cur=w
    if cur: lines.append(cur)
    return lines
cat={c[0]:c for c in CATS}
for slug,c,name,price,unit,stock,step in P:
    _,cname,_,col,bg=cat[c]
    W=800; im=grad(W,W,hexc(bg),tuple(min(255,int(v*0.93)) for v in hexc(bg))); d=ImageDraw.Draw(im)
    # dekorativ doiralar
    acc=hexc(col)
    d.ellipse([W*0.18,W*0.12,W*0.82,W*0.76],fill=tuple(int(a*0.18+255*0.82) for a in acc))
    d.ellipse([W*0.28,W*0.22,W*0.72,W*0.66],fill=tuple(int(a*0.35+255*0.65) for a in acc))
    f=ImageFont.truetype(B,64); lines=wrap(d,name,f,W*0.8)[:3]
    y=W*0.44-len(lines)*38
    for ln in lines:
        d.text((W/2,y),ln,font=f,fill=acc,anchor='mm'); y+=76
    f2=ImageFont.truetype(R,30)
    d.rounded_rectangle([W/2-150,W*0.84,W/2+150,W*0.84+52],radius=26,fill=(255,255,255))
    d.text((W/2,W*0.84+27),cname,font=f2,fill=(90,90,90),anchor='mm')
    im.save(OUT+slug+'.jpg',quality=86,optimize=False)
for slug,title,text,col,_ in STORIES:
    W,H=1080,1920; c=hexc(col); im=grad(W,H,c,tuple(int(v*0.55) for v in c)); d=ImageDraw.Draw(im)
    for i,(x,y,r) in enumerate([(880,300,260),(150,1500,320),(900,1600,180)]):
        d.ellipse([x-r,y-r,x+r,y+r],fill=tuple(min(255,int(v*1.15)+12) for v in c))
    f=ImageFont.truetype(B,120); y=760
    for ln in text.split('\n'):
        d.text((W/2,y),ln,font=f,fill=(255,255,255),anchor='mm'); y+=150
    f2=ImageFont.truetype(R,52); d.text((W/2,y+60),'GREEN MARKET',font=f2,fill=(255,255,255,),anchor='mm')
    im.save(OUT+slug+'.jpg',quality=90)
for slug,text,sub,c1,c2 in BANNERS:
    W,H=1440,600; im=grad(W,H,hexc(c1),hexc(c2)); d=ImageDraw.Draw(im)
    d.ellipse([1000,-200,1700,500],fill=tuple(min(255,v+25) for v in hexc(c1)))
    d.ellipse([1150,250,1600,700],fill=tuple(min(255,v+45) for v in hexc(c1)))
    f=ImageFont.truetype(B,92); y=200
    for ln in text.split('\n'):
        d.text((90,y),ln,font=f,fill=(255,255,255),anchor='lm'); y+=110
    f2=ImageFont.truetype(R,42); d.text((90,y+30),sub,font=f2,fill=(220,245,230),anchor='lm')
    im.save(OUT+slug+'.jpg',quality=88)
print('ok', len(os.listdir(OUT)))

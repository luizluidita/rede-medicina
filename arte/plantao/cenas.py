# Cenários: camadas com volume, do fundo para a frente. viewBox 270x585, saída 1080x2336 (o volume é calculado na metade e ampliado; as bordas, não)
import json,subprocess,random,numpy as np
from multiprocessing import Pool
from PIL import Image
from scipy import ndimage as nd
from render import inflate,rgb,ss,L,H,L2
from spec import P,C,R,G
W,HH=1080,2336
random.seed(7)
def hill(y,pts): return P(f'M-20 600V{y}'+''.join(f'Q{a} {b} {c} {d}' for a,b,c,d in pts)+'V600z')
def disc(x,y,r,a=0,e=1): return f'<ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r*e}" transform="rotate({a} {x} {y})" fill="#fff"/>'
def ring(x,y,r,a=0,e=1): return f'<ellipse cx="{x}" cy="{y}" rx="{r*.42}" ry="{r*e*.42}" transform="rotate({a} {x} {y})" fill="#fff"/>'
def villi(base,n,h,w,s=1,off=0): return ''.join(P(f'M{off+i*270/n+6} {base+s*40}V{base-s*(h*(.72+.28*((i*7)%5)/4))}',w) for i in range(-1,n+2))
def cells(l): return (''.join(disc(*q) for q in l),''.join(ring(*q) for q in l))
def scene(k):
    if k==0:
        return dict(sky=['#ff9ec4','#ffc9a8','#ffe3b0'],sun=(135,150),ray=.16,l=[
          (hill(330,[(30,250,95,330),(160,400,290,300)]),'#ff9db0',.7,3.0,''),
          (P('M-10 90Q50 130 20 220T70 400',20)+P('M20 210Q60 215 80 190',11),'#f2385a',1,1.6,''),
          (P('M285 60Q215 120 252 210T215 420',20)+P('M250 200Q210 215 195 190',11),'#4a7dff',1,1.6,''),
          (hill(440,[(40,350,120,440),(190,500,290,400)]),'#ff6f91',.9,1.2,''),
          (hill(520,[(30,440,100,515),(180,560,290,470)]),'#e83d68',1,.3,P('M20 520q30 -20 60 6M190 560q30 -40 70 -50',4)),
          (P('M35 600V505M35 545q-18-4-20-26M35 530q16-4 18-24',9)+P('M238 600V492M238 540q18-6 20-28M238 522q-16-6-18-24',9),'#ffb3c6',1,0,'')])
    if k==1:
        return dict(sky=['#8c1f4f','#d9533a','#ffb23e'],sun=(135,300),ray=.0,l=[
          (P('M-20 40Q30 160 -10 300T0 560',74),'#d6455c',.8,3,P('M20 60q-20 60 0 120t-6 140',4)),
          (P('M290 20Q240 170 285 300T270 580',74),'#d6455c',.8,3,P('M250 60q20 60 0 120t6 140',4)),
          (villi(-30,8,-95,26,-1),'#ff7d6b',.9,1.4,''),
          (villi(-46,7,-85,30,-1,12),'#ff9f86',1,.3,''),
          (villi(505,8,60,25),'#f0566a',.9,1.6,''),
          (hill(500,[(40,470,100,500),(180,530,290,490)]),'#a6d52a',.5,.4,''),
          (C(60,520,13)+C(100,548,8)+C(200,522,16)+C(232,556,9)+C(150,560,11)+C(38,470,6)+C(222,455,7),'#d9f566',1,0,''),
          (villi(572,7,42,30,1,10),'#ff8d7a',1,0,'')])
    if k==2:
        ribs=lambda s,w:''.join(P(f'M{135+s*150} {y}Q{135+s*150-s*70} {y-46} {135+s*78} {y+62}',w) for y in (70,165,260,355))
        spine=lambda x:''.join(R(x-24,y,48,30,11)+P(f'M{x-30} {y+15}h60',11) for y in range(-10,600,44))
        return dict(sky=['#1f1a5c','#2f5fb0','#62d0d6'],sun=(135,210),ray=.12,l=[
          (hill(400,[(50,320,120,390),(200,450,290,350)]),'#3d74c4',.6,3,''),
          (spine(-2)+spine(272),'#8fb4e8',.9,2.2,''),
          (ribs(-1,17)+ribs(1,17),'#ffe6b5',1,.7,''),
          (hill(490,[(40,420,110,485),(190,540,290,450)]),'#54a7c9',.8,.8,''),
          (G('translate(18 520) rotate(-24) scale(1.500)',R(0,-6,44,12,4)+C(0,-6,8)+C(0,7,8)+C(44,-6,8)+C(44,7,8))+G('translate(196 548) rotate(16) scale(1.300)',R(0,-6,44,12,4)+C(0,-6,8)+C(0,7,8)+C(44,-6,8)+C(44,7,8)),'#fff0cf',1,0,'')])
    far=cells([(60,120,15,20,.7),(205,95,13,-30,.6),(110,500,15,10,.6),(180,60,10,0,.8),(28,300,13,40,.6),(245,330,14,-20,.7)]); mid=cells([(28,185,25,-24,.72),(246,200,27,30,.66),(150,515,22,12,.55),(215,440,18,-35,.7)]); near=cells([(38,540,44,-18,.66),(240,548,38,24,.7),(262,60,34,40,.7),(8,60,30,-30,.7)])
    rings=''.join(P(f'M135 {292-r*1.5}A{r} {r*1.5} 0 1 0 135.1 {292-r*1.5}',26) for r in (150,205,262))
    return dict(sky=['#5e0c26','#c01f3a','#6d0d2a'],sun=(135,290),ray=.0,glow='#ff8a70',l=[(rings,'#c9243f',.8,2.4,''),
          (far[0],'#d92a45',1,3,far[1]),(mid[0],'#ee3450',1,1.2,mid[1]),(near[0],'#ff4560',1,.0,near[1])])
def shade(m,g,c,puff,big=0):
    h=inflate(np.pad(m[::2,::2],40,mode='edge'))[40:-40,40:-40]; h*=min(1,42/max(h.max(),1))*puff*1.2
    h=nd.zoom(nd.gaussian_filter(h,1.5),2,order=1)*2
    if g is not None: h=h-nd.gaussian_filter(g,9)*36
    h=nd.gaussian_filter(h,2); gy,gx=np.gradient(h); nz=1/np.sqrt(gx*gx+gy*gy+1); n=np.dstack([-gx*nz,-gy*nz,nz]); b=rgb(c)
    t=np.clip(n@L*.62+.38,0,1)[...,None]; dark=np.clip(b**1.6*.5+np.array([.04,0,.08]),0,1); lite=b+(1-b)*.4
    p=np.where(t<.62,dark+(b-dark)*ss(.12,.62,t),b+(lite-b)*ss(.62,1,t)); p+=(b*.5+.1)*(np.clip(n@L2,0,1)**2.4*.6)[...,None]+(np.clip(n@H,0,1)**60*.4)[...,None]; return np.clip(p,0,1)
def make(k):
    s=scene(k); yy,xx=np.mgrid[0:HH,0:W]; t=(yy/HH)[...,None]; a,b,c=map(rgb,s['sky']); im=np.where(t<.5,a+(b-a)*t*2,b+(c-b)*(t*2-1))
    sx,sy=s['sun'][0]*4,s['sun'][1]*4; d=np.hypot(xx-sx,yy-sy); gl=rgb(s.get('glow','#fff6e0')); im=im+(gl-im)*(np.exp(-(d/520)**2)*.55)[...,None]
    if s['ray']: an=np.arctan2(yy-sy,xx-sx); im=im+(1-im)*(ss(-.2,.6,np.sin(an*14))*s['ray']*ss(60,480,d))[...,None]
    for i,(_,c,puff,blur,g) in enumerate(s['l']):
        A=lambda q:np.asarray(Image.open(f'out/{q}.png').convert('RGBA'),float)[...,3]/255
        m=A(f'c{k}_{i}'); p=shade(m,A(f'c{k}_g{i}') if g else None,c,puff)
        im*=(1-nd.shift(nd.gaussian_filter(m,20),(22,8),order=1)*.28*(1-m))[...,None]
        if blur: q=blur*.9; mm=nd.gaussian_filter(m,q)[...,None]; p=nd.gaussian_filter(p*m[...,None],(q,q,0))/np.maximum(mm,1e-3); m=mm[...,0]
        im=im*(1-m[...,None])+p*m[...,None]
    return k,(np.clip(im,0,1)*255+.5).astype(np.uint8)
if __name__=='__main__':
    j={}
    for k in range(4):
        for i,(m,_,_,_,g) in enumerate(scene(k)['l']):
            j[f'c{k}_{i}']=m
            if g: j[f'c{k}_g{i}']=g
    json.dump(j,open('m.json','w')); js=open('mask.js').read().replace('viewBox="-2 -2 68 68" width="384" height="384"','viewBox="0 0 270 584" width="1080" height="2336"').replace('c.width=c.height=384','c.width=1080;c.height=2336'); open('mask2.js','w').write(js); subprocess.run(['node','mask2.js'],check=True)
    v=Image.new('RGB',(4*280,600))
    with Pool(4) as p:
        for k,a in p.imap_unordered(make,range(4)): i=Image.fromarray(a); i.save(f'cena{k}.webp',quality=78,method=6); v.paste(i.resize((270,584)),(k*280,0))
    v.save('vercenas.png')

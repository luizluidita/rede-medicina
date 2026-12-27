# Órgãos e ossos do Plantão de Três: relevo montado com tubos e formas infladas, luz fosca e textura de tecido
import numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as nd, sparse as sp
from scipy.sparse.linalg import splu
from celulas import N,X,Y,rgb,ss,mix,noise,norm,L,B,H
BG=-9.
def curve(p,closed=False,n=14): # Catmull-Rom pelos pontos; cada ponto pode ter mais colunas (raio, altura)
    p=np.array(p,float); k=len(p); o=[]
    for i in range(k if closed else k-1):
        a,b,c,d=[p[(i+j)%k] if closed else p[np.clip(i+j,0,k-1)] for j in (-1,0,1,2)]
        for t in np.linspace(0,1,n,endpoint=False): o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    if not closed: o.append(p[-1])
    return np.array(o)
def box(x,y,r): return np.s_[int(np.clip((y-r+1)*N/2-1,0,N)):int(np.clip((y+r+1)*N/2+2,0,N)),int(np.clip((x-r+1)*N/2-1,0,N)):int(np.clip((x+r+1)*N/2+2,0,N))]
def tube(p,z=0.,flat=1.,n=30): # altura de um tubo; BG fora
    h=np.full((N,N),BG)
    for q in curve(p,False,n):
        x,y,r=q[:3]; zz=z+(q[3] if len(q)>3 else 0); s=box(x,y,r); d=(X[s]-x)**2+(Y[s]-y)**2; e=np.where(d<r*r,zz+np.sqrt(np.maximum(r*r-d,0))*flat,BG); h[s]=np.maximum(h[s],e)
    return h
def ball(x,y,r,ry=None,z=0.,a=0.,flat=1.):
    c,s=np.cos(a),np.sin(a); u,v=(X-x)*c+(Y-y)*s,-(X-x)*s+(Y-y)*c; q=(u/r)**2+(v/(ry or r))**2; return np.where(q<1,z+np.sqrt(np.maximum(1-q,0))*min(r,ry or r)*flat,BG)
def mask(p,closed=True):
    f=2; im=Image.new('L',(N*f,N*f)); ImageDraw.Draw(im).polygon([tuple((v[:2]+1)*N*f/2) for v in (curve(p,True) if closed else np.array(p))],fill=255); return np.asarray(im.resize((N,N),Image.BOX),float)/255
def poly(p,puff=1.,z=0.,holes=()): # forma cheia: sobe redonda das bordas (Poisson)
    m=mask(p) if isinstance(p,list) else p
    for q in holes: m=np.minimum(m,1-(mask(q) if isinstance(q,list) else q))
    f=4; s=m[f//2::f,f//2::f]>.5; idx=-np.ones(s.shape,int); n=s.sum(); idx[s]=np.arange(n); ys,xs=np.nonzero(s); r=[];c=[]
    for dy,dx in ((0,1),(1,0),(0,-1),(-1,0)):
        q=idx[np.clip(ys+dy,0,s.shape[0]-1),np.clip(xs+dx,0,s.shape[1]-1)]; k=q>=0; r.append(np.arange(n)[k]); c.append(q[k])
    r=np.concatenate(r); c=np.concatenate(c); u=np.zeros(s.shape); u[s]=splu(sp.csc_matrix((-np.ones(len(r)),(r,c)),(n,n))+4*sp.eye(n,format='csc')).solve(np.ones(n))
    h=nd.gaussian_filter(nd.zoom(np.sqrt(np.maximum(u,0)*2),f,order=1),2.2)*f/(N/2)*puff; return np.where(m>.5,z+h,BG)
def smax(k,*hs): # união macia de alturas, para partes do mesmo tecido
    a=hs[0]
    for b in hs[1:]: t=np.clip(.5+.5*(a-b)/k,0,1); w=(a>BG/2)&(b>BG/2); a=np.where(w,b+(a-b)*t+k*t*(1-t),np.maximum(a,b))
    return a
def dist(p,n=7): # distância até uma linha
    d=np.full((N,N),9.); c=curve(p,False,n)
    for a,b in zip(c[:-1],c[1:]): vx,vy=b[0]-a[0],b[1]-a[1]; t=np.clip(((X-a[0])*vx+(Y-a[1])*vy)/max(vx*vx+vy*vy,1e-9),0,1); d=np.minimum(d,(X-a[0]-t*vx)**2+(Y-a[1]-t*vy)**2)
    return np.sqrt(d)
def groove(h,p,w=.03,d=.05): return np.where(h>BG/2,h-d*np.exp(-(dist(p)/w)**2),BG)
def soft(h,s): m=(h>BG/2).astype(float); g=nd.gaussian_filter(np.where(h>BG/2,h,0),s)/np.maximum(nd.gaussian_filter(m,s),1e-3); return np.where(h>BG/2,g,BG)
def cells_(seed,n,wob=.0): # malha de lóbulos: distância até a divisa entre vizinhos
    from scipy.spatial import cKDTree
    g=np.random.default_rng(seed); P=g.uniform(-1.1,1.1,(n,2)); d,_=cKDTree(P).query(np.dstack([X+wob*noise(seed+1,18),Y+wob*noise(seed+2,18)]),k=2); return d[...,1]-d[...,0],d[...,0]
class Obj: # monta por partes: cada parte tem altura, cor e brilho; vence a mais alta
    def __init__(s): s.h=np.full((N,N),BG); s.c=np.zeros((N,N,3)); s.g=np.zeros((N,N)); s.r=np.zeros((N,N,3))
    def add(s,h,c,c2=None,seed=1,rough=.006,fz=5,gloss=.18,mott=.35,rim=None):
        c=rgb(c) if isinstance(c,str) else c; c2=rgb(c2) if isinstance(c2,str) else (c if c2 is None else c2); w=(h>s.h)&(h>BG/2); t=ss(-.7,.8,noise(seed,16)*.7+noise(seed+1,6)*.5)*mott+(1-mott)*.5
        col=mix(np.broadcast_to(c2,(N,N,3)),np.broadcast_to(c,(N,N,3)),t); hh=h+rough*(noise(seed+2,fz)+.6*noise(seed+3,fz*2.6)); s.h=np.where(w,hh,s.h); s.c[w]=col[w]; s.g[w]=gloss; s.r[w]=np.broadcast_to(rgb(rim) if rim else np.clip(c*1.15+.08,0,1),(N,N,3))[w]; return s
    def paint(s,m,c,k=1.): s.c=mix(s.c,np.broadcast_to(rgb(c),(N,N,3)),np.clip(m,0,1)*k*(s.h>BG/2)); return s
    def vein(s,p,w,c,z=.6,k=1.): # vaso correndo sobre a superfície
        for q in ([p] if not isinstance(p[0][0],tuple) else p):
            d=dist(q)/w; m=(1-ss(.75,1.05,d))*(s.h>BG/2); s.h=np.where(m>0,s.h+w*z*np.sqrt(np.clip(1-d**2,0,1)),s.h); s.paint(m,c,k)
        return s
    def out(s):
        al=(s.h>BG/2).astype(float); al=np.clip(nd.gaussian_filter(al,1.1),0,1); h=s.h.copy(); inside=h>BG/2; i=nd.distance_transform_edt(~inside,return_distances=False,return_indices=True); lo=h[inside].min()
        h=np.where(inside,h,lo-.05); h=nd.gaussian_filter(h,.9); gy,gx=np.gradient(h*N/2); z=1/np.sqrt(gx*gx+gy*gy+1); n=np.dstack([-gx*z,-gy*z,z])
        c=s.c[i[0],i[1]]; gl=s.g[i[0],i[1]]; rim=s.r[i[0],i[1]]; d=np.clip(n@L*.72+.28,0,1); f=1-np.clip(z,0,1)
        ao=1-np.clip((nd.gaussian_filter(h,9)-h)*5.5,0,.5)-np.clip((nd.gaussian_filter(h,26)-h)*1.6,0,.28)
        sh=np.zeros((N,N)) # sombra das partes altas sobre as baixas
        for k in (6,12,20,30): sh=np.maximum(sh,np.clip((nd.shift(h,(k*.8,k*.55),order=1,mode='nearest')-h-k/N*1.1)*7,0,1))
        sh=nd.gaussian_filter(sh,3)*.42; dark=np.clip(c**1.35*.62+np.array([.03,0,.05]),0,1); t=ss(.05,.85,d)[...,None]
        p=dark*.55*(1-t)+c*1.13*t; p=p*(ao*(1-sh))[...,None]+rim*(f**2.4*.30*(.4+.6*d)+np.clip(n@B,0,1)**2*.26)[...,None]
        p+=((np.clip(n@H,0,1)**30*gl+np.clip(n@H,0,1)**140*gl*1.1)*(1-sh))[...,None]; return np.clip(p,0,1),al
def bone(o,h,c,c2,seed=1,**k): return o.add(h,c,c2,seed,rough=k.pop('rough',.007),fz=4,gloss=.07,mott=.8,**k)
# ---------- Corpo ----------
def coracao():
    o=Obj(); o.add(tube([(-.44,-.05,.13),(-.45,-.45,.115),(-.43,-.84,.11)],-.10),'#5b7fc4','#46639f',3)
    o.add(tube([(.30,-.30,.12),(.52,-.50,.105),(.80,-.52,.09)],-.08),'#5b7fc4','#46639f',5)
    ao=smax(.05,tube([(-.12,-.15,.17),(-.20,-.50,.17),(-.02,-.76,.155),(.24,-.72,.13),(.36,-.45,.11)],-.02),tube([(-.13,-.70,.06),(-.18,-.89,.055)],-.02),tube([(.03,-.76,.055),(.04,-.91,.05)],-.02),tube([(.19,-.74,.05),(.26,-.89,.045)],-.02)); o.add(ao,'#e0503f','#b8302c',7)
    o.add(tube([(.10,-.10,.17),(.10,-.36,.16),(.20,-.52,.13)],.06),'#6d92d6','#4d70b4',9)
    v=poly([(-.30,-.28),(-.55,-.02),(-.52,.28),(-.28,.58),(.10,.84),(.40,.93),(.60,.72),(.70,.32),(.62,-.05),(.36,-.26),(.02,-.30)],1.05); v=smax(.05,v,ball(-.50,-.06,.24,.29,.02,.2),ball(.50,-.15,.20,.13,.05,.5)); o.add(v,'#d23a37','#8f1a20',11,rough=.010,gloss=.26,mott=.6)
    lad=[(.20,-.25),(.24,.05),(.34,.40),(.44,.80)]; rca=[(-.22,-.24),(-.36,.02),(-.36,.28),(-.18,.50),(.06,.66)]
    for q in (lad,rca): o.h=groove(o.h,q,.05,.03); o.paint(np.exp(-(dist(q)/.062)**2)*(.75+.5*noise(5,7)),'#f0b964',.75)
    o.vein([lad,rca],.026,'#ef4a3d'); o.vein([[(.24,.06),(.44,.16),(.56,.34)],[(.30,.28),(.14,.44)],[(.34,.40),(.50,.52),(.56,.66)],[(-.36,.12),(-.18,.18),(-.06,.32)]],.016,'#e8483c'); o.vein([[(.29,-.18),(.32,.10),(.43,.42)]],.017,'#4a63ad'); return o
def cerebro():
    o=Obj(); o.add(tube([(.22,.35,.13),(.26,.62,.115),(.30,.90,.09)],-.12),'#e0b49c','#b98570',2)
    cb=ball(.48,.46,.37,.25,-.03,-.25); st=np.sin((Y+.35*(X-.48)**2-.25*X)*72); o.add(np.where(cb>BG/2,cb+.012*st,BG),'#cf8f8f','#a5626c',3); o.paint((st<-.4)*.6,'#7a3f50',.5)
    b=poly([(-.90,.02),(-.84,-.36),(-.52,-.66),(-.05,-.79),(.45,-.70),(.80,-.42),(.92,-.02),(.80,.26),(.45,.30),(.15,.34),(-.10,.50),(-.45,.52),(-.62,.34),(-.82,.26)],1.05)
    w=noise(23,30)*.10; f=nd.gaussian_filter(np.random.default_rng(8).standard_normal((N,N)),15)-nd.gaussian_filter(np.random.default_rng(8).standard_normal((N,N)),25); f/=f.std(); s=np.exp(-(f/.30)**2); e=ss(0,.12,b)
    lat=np.exp(-(dist([(-.62,.30),(-.30,.10),(.10,.0),(.42,-.12)])/.035)**2); b2=np.where(b>BG/2,b+.035*(1-s)*e-.05*s*e-.09*lat,BG); o.add(b2,'#f0b3ae','#dc8f92',21,rough=.004,gloss=.2); o.paint(np.maximum(s*.75,lat)*e,'#9c4458',.8)
    o.vein([[(-.1,-.72),(-.02,-.45),(-.12,-.2)],[(.5,-.6),(.42,-.35),(.55,-.1)]],.011,'#b23a48',.5,.7); return o
def pulmao():
    o=Obj(); tr=tube([(0,-.83,.115),(0,-.55,.115),(0,-.28,.115)],.02); o.add(np.where(tr>BG/2,tr+.022*np.sin(Y*62),BG),'#f0dcc6','#cfa98d',2); o.paint((np.sin(Y*62)<-.35)*(np.abs(X)<.14)*(Y<-.2),'#b98672',.55)
    for sx in (-1,1): o.add(tube([(0,-.32,.095),(sx*.16,-.14,.08),(sx*.34,.02,.06)],-.02),'#ecd2ba','#c79f86',4)
    A=[(-.30,-.66),(-.50,-.62),(-.72,-.28),(-.88,.18),(-.92,.62),(-.78,.80),(-.48,.66),(-.20,.62),(-.13,.30),(-.16,-.05),(-.17,-.42)]; Bq=[(.30,-.66),(.50,-.62),(.72,-.28),(.88,.18),(.92,.62),(.78,.80),(.50,.68),(.26,.62),(.30,.40),(.15,.24),(.16,-.05),(.17,-.42)]
    e,d=cells_(7,420,.05)
    for q,s in ((A,31),(Bq,37)):
        h=poly(q,1.0,.02); h=np.where(h>BG/2,h-.012*np.exp(-(e/.016)**2),BG); o.add(h,'#8fb0e6','#5f7fc4',s,rough=.006,gloss=.16,mott=.7)
    m=(np.abs(X)>.12)&(Y>-.7); o.paint(np.exp(-(e/.014)**2)*m*(o.h>.03),'#3d5aa0',.45); o.paint(ss(.1,.7,noise(44,22))*m*(np.abs(X)>.17),'#d59bb4',.45)
    for q in ([(-.92,.30),(-.55,.18),(-.13,.02)],[(-.60,.17),(-.45,.42),(-.36,.70)],[(.90,.34),(.55,.10),(.17,-.18)]): o.h=groove(o.h,q,.022,.075); o.paint(np.exp(-(dist(q)/.018)**2),'#2d437f',.8)
    return o
def rot(p,a,cx=0,cy=0):
    c,s=np.cos(a),np.sin(a); return [(cx+x*c-y*s,cy+x*s+y*c,*r) for x,y,*r in p]
def osso():
    o=Obj(); a=.80; T=lambda p:rot(p,a); h=soft(smax(.14,tube(T([(0,-.76,.24),(0,-.62,.21),(0,-.40,.145),(0,0,.125),(0,.40,.15),(0,.62,.22),(0,.76,.25)])),*[ball(*T([q])[0]) for q in ((-.16,-.74,.22),(.17,-.72,.20),(-.18,.72,.22),(.18,.75,.23))]),4)
    bone(o,h,'#f6e7c4','#d9bb86',5); c=np.cos(a); s=np.sin(a); v=-X*s+Y*c; u=X*c+Y*s; o.paint(ss(.50,.62,np.abs(v)+.05*noise(6,14)),'#cfe0ea',.55); o.paint(ss(.2,.6,noise(9,3))*ss(.25,.45,np.abs(v))*(np.abs(v)<.62),'#a87f4c',.35)
    o.h=groove(o.h,T([(.02,-.35),(.03,0),(.01,.3)]),.014,.010); return o
def estomago():
    o=Obj(); o.add(tube([(-.20,-.85,.105),(-.17,-.70,.105),(-.06,-.45,.13)],-.03),'#e39a86','#bb6a5c',2); 
    b=smax(.09,tube([(.16,-.52,.27),(.40,-.30,.34),(.42,.05,.36),(.22,.40,.32),(-.12,.56,.24),(-.44,.52,.16),(-.62,.42,.125)],0,.85),tube([(-.10,-.46,.12),(.10,-.40,.16)],.05)); u=dist([(-.05,-.35),(.10,-.05),(-.05,.22),(-.42,.34)])
    f=np.sin(u*46+noise(4,30)*5); o.add(np.where(b>BG/2,b+.010*f*ss(.0,.12,b),BG),'#f0905c','#cf6238',6,gloss=.24,mott=.6); o.paint((f<-.45)*.6,'#a8431f',.4)
    d=tube([(-.62,.40,.125),(-.80,.30,.12),(-.84,.55,.115),(-.80,.84,.11)],-.03); o.add(np.where(d>BG/2,d+.008*np.sin(Y*80),BG),'#e8a48a','#c07560',8); o.h=groove(o.h,[(-.60,.27),(-.57,.42),(-.60,.57)],.03,.05)
    o.vein([[(.70,-.35),(.74,.05),(.56,.45),(.20,.70),(-.20,.76)],[(.72,-.05),(.55,-.02),(.44,.08)],[(.60,.38),(.46,.30),(.36,.34)],[(.24,.68),(.18,.52),(.08,.46)],[(-.05,-.32),(.10,-.12),(.02,.14),(-.20,.30)],[(.09,-.12),(.26,-.10)]],.016,'#b8262c'); return o
def olho():
    o=Obj(); o.add(tube([(.55,.52,.16),(.68,.66,.13),(.80,.80,.12)],-.4),'#f2cf9c','#c99763',2); R=.82; x0,y0=-.06,-.06; o.add(ball(x0,y0,R),'#fbf4ec','#ecd9cf',4,rough=.002,gloss=.22,mott=.6)
    r=np.hypot(X-x0,Y-y0); o.paint(ss(.60,.86,r),'#d99a90',.45); g=np.random.default_rng(3)
    for i in range(17):
        a=i/17*6.283+g.uniform(-.1,.1); k=g.uniform(.44,.60); w=[(x0+q*np.cos(a+g.uniform(-.09,.09)),y0+q*np.sin(a+g.uniform(-.09,.09))) for q in (.81,.70,k)]; o.vein(w,g.uniform(.007,.012),'#c8393c',.3,.75)
        if i%2: b=a+g.uniform(-.2,.2); o.vein([w[1],(x0+.56*np.cos(b),y0+.56*np.sin(b))],.006,'#cf4a4a',.3,.7)
    xi,yi=x0-.06,y0-.05; q=np.hypot(X-xi,Y-yi); t=np.arctan2(Y-yi,X-xi); ir=1-ss(.375,.392,q); fb=noise(8,2); a=nd.map_coordinates(np.random.default_rng(5).random((60,720)),[np.clip(q/.4*20,0,59),((t/6.2832)%1)*719],order=1); a=nd.gaussian_filter(a,1.2)
    c=mix(rgb('#0d5c58'),rgb('#39c3a4'),np.clip(a*1.5-.3,0,1)); c=mix(c,rgb('#d8b45a'),(1-ss(.17,.27,q))*.6); c=mix(c,rgb('#06302f'),ss(.31,.385,q)*.85); o.c=mix(o.c,c,ir); pu=1-ss(.150,.165,q); o.paint(pu,'#0a0a12'); o.h=np.where(ir>0,o.h+.03*np.sqrt(np.clip(1-(q/.392)**2,0,1)),o.h); o.g=np.where(ir>.5,.30,o.g); 
    w=np.exp(-(((X-xi+.13)/.075)**2+((Y-yi+.15)/.055)**2)**2); o.paint(w,'#ffffff',.9); return o
# ---------- Digestório ----------
def figado():
    o=Obj(); o.add(tube([(-.18,.30,.10),(-.22,.55,.16),(-.26,.70,.15)],-.02),'#6fae4c','#3f7c33',3,gloss=.3)
    b=poly([(-.90,-.12),(-.80,-.46),(-.45,-.62),(0,-.56),(.45,-.52),(.86,-.50),(.93,-.34),(.70,-.08),(.40,.10),(.14,.24),(-.10,.42),(-.42,.62),(-.72,.64),(-.88,.34)],1.0); e,_=cells_(3,900,.03); b=np.where(b>BG/2,b-.005*np.exp(-(e/.010)**2),BG)
    o.add(b,'#a8402f','#6c1f1c',5,rough=.007,gloss=.30,mott=.7); q=[(.10,-.60),(.12,-.30),(.05,.05),(.02,.36)]; o.h=groove(o.h,q,.045,.10); o.paint(np.exp(-(dist(q)/.028)**2),'#e9c3a0',.85); o.paint(np.exp(-(e/.009)**2),'#4d1214',.35); return o
def delgado():
    o=Obj(); o.add(tube([(-.62,-.62,.12),(-.74,-.10,.12),(-.70,.45,.12),(-.40,.78,.12),(.20,.80,.12),(.66,.62,.12),(.78,.10,.12),(.70,-.40,.12)],-.10),'#e58f94','#c0656f',2)
    P=[(-.60,-.74,.15,0),(-.20,-.66,.155,.05),(.25,-.76,.15,.0),(.68,-.62,.15,-.02),(.70,-.36,.15,.0),(.30,-.36,.155,.06),(-.12,-.30,.155,.02),(-.52,-.40,.15,.05),(-.76,-.14,.145,.0),(-.42,-.02,.155,.05),(0,-.02,.155,.09),(.42,-.06,.155,.03),(.76,.10,.145,.0),(.52,.32,.15,.05),(.10,.28,.155,.03),(-.32,.32,.155,.08),(-.72,.28,.145,.02),(-.62,.62,.145,.04),(-.22,.62,.15,.0),(.20,.60,.15,.06),(.58,.70,.14,.0)]
    h=tube(P); c=curve(P,False,30); s=np.zeros((N,N)); best=np.full((N,N),9.); acc=0.; pr=c[0]
    for q in c:
        acc+=np.hypot(q[0]-pr[0],q[1]-pr[1]); pr=q; w=box(q[0],q[1],.16); d=(X[w]-q[0])**2+(Y[w]-q[1])**2-(q[3])*.12; t=d<best[w]; s[w]=np.where(t,acc,s[w]); best[w]=np.where(t,d,best[w])
    o.add(np.where(h>BG/2,h+.010*np.sin(s*70+noise(6,14)*2),BG),'#f2a3a0','#d9777f',4,rough=.005,gloss=.30,mott=.6); return o
def grosso():
    o=Obj(); P=[(-.66,.66),(-.68,.25),(-.68,-.20),(-.64,-.56),(-.35,-.64),(0,-.54),(.35,-.64),(.66,-.58),(.70,-.20),(.70,.22),(.62,.52),(.30,.52),(.06,.66),(.04,.80)]; c=curve([(x,y,.19 if i<11 else .14) for i,(x,y) in enumerate(P)],False,40); a=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(c[:,:2],axis=0).T))]); h=np.full((N,N),BG)
    o.add(tube([(-.62,.80,.055),(-.44,.86,.045),(-.36,.74,.04)],-.05),'#c98d92','#a3646e',2)
    for q,t in zip(c,a):
        k=.80+.24*np.abs(np.sin(t*np.pi/.235)); x,y,r=q[0],q[1],q[2]*k; w=box(x,y,r); d=(X[w]-x)**2+(Y[w]-y)**2; h[w]=np.maximum(h[w],np.where(d<r*r,np.sqrt(np.maximum(r*r-d,0)),BG))
    o.add(h,'#b3a4cf','#836fa6',4,rough=.006,gloss=.24,mott=.6); l=[(x,y) for x,y in P]; o.vein([l],.026,'#e6dcee',.25,.8); e=np.exp(-((o.h-.10)/.03)**2); 
    for t in range(3,34,4): q=c[min(int(t/34*len(c)),len(c)-1)]; o.vein([[(q[0]-.10,q[1]-.10),(q[0]-.02,q[1]-.02)]],.008,'#a34b6a',.4,.7)
    return o
def dente():
    o=Obj(); rz=[tube([(-.34,.05,.25),(-.40,.45,.17),(-.36,.86,.06)],-.06),tube([(.34,.05,.25),(.42,.45,.17),(.40,.84,.06)],-.06),tube([(0,.05,.25),(.02,.40,.17),(-.02,.74,.07)],-.16)]; o.add(soft(smax(.08,*rz),3),'#ecd29a','#c79f5d',3,rough=.006,gloss=.1,mott=.7)
    b=smax(.14,poly([(-.66,-.30),(-.62,-.62),(-.40,-.80),(-.18,-.72),(0,-.66),(.20,-.74),(.42,-.80),(.64,-.60),(.67,-.28),(.56,.08),(.28,.20),(0,.12),(-.28,.20),(-.56,.08)],1.0,.02),ball(-.36,-.50,.27,.27,.12),ball(.36,-.50,.27,.27,.12),ball(0,-.46,.22,.22,.10)); o.add(soft(b,5),'#fdfaf0','#ece6d6',6,rough=.0025,gloss=.42,mott=.5)
    for q in ([(-.16,-.70),(-.12,-.45),(-.16,-.22)],[(.16,-.70),(.12,-.45),(.17,-.22)]): o.h=groove(o.h,q,.035,.05); o.paint(np.exp(-(dist(q)/.03)**2),'#b99c74',.45)
    return o
def pancreas():
    o=Obj(); d=tube([(-.42,-.60,.15),(-.74,-.44,.155),(-.80,0,.155),(-.70,.42,.155),(-.36,.60,.15)],-.06); o.add(np.where(d>BG/2,d+.012*np.sin(np.arctan2(Y,X+.42)*30),BG),'#eaa396','#c37268',2,gloss=.24)
    h=tube([(-.44,.10,.32),(-.12,.02,.23),(.22,-.10,.20),(.55,-.26,.17),(.84,-.44,.10)],0,.85); e,d=cells_(12,330,.04); h=np.where(h>BG/2,h+.055*np.sqrt(np.clip(e/.09,0,1))-.03,BG); o.add(h,'#f2c25a','#d1922f',5,rough=.004,gloss=.22,mott=.6); o.paint(np.exp(-(e/.014)**2)*(o.h>0),'#9a5f1c',.45)
    l=[(-.56,.12),(-.12,.02),(.22,-.10),(.55,-.26),(.76,-.40)]; o.vein([l,[(-.40,.08),(-.34,.24)],[(-.05,.01),(.02,.14)],[(.20,-.09),(.16,-.22)],[(.42,-.20),(.48,-.10)]],.020,'#7fae49',.6,.9); return o
def vesicula():
    o=Obj(); o.add(tube([(.52,-.86,.075),(.48,-.40,.075),(.52,.10,.075),(.50,.62,.075),(.40,.84,.07)],-.08),'#7da84f','#557f35',3,gloss=.26); o.add(tube([(.28,-.88,.06),(.44,-.62,.065)],-.09),'#7da84f','#557f35',4,gloss=.26)
    c=tube([(-.02,-.40,.13),(.06,-.58,.085),(.22,-.56,.07),(.32,-.36,.065),(.48,-.24,.065)],-.03); o.add(np.where(c>BG/2,c+.012*np.sin((X+Y*.6)*85),BG),'#86b552','#5c8b38',5,gloss=.26)
    b=smax(.08,tube([(-.02,-.44,.13),(-.10,-.22,.20),(-.18,.08,.31),(-.22,.40,.385),(-.22,.50,.38)],0,.95)); o.add(b,'#5fb054','#2f7a3c',7,rough=.006,gloss=.36,mott=.7); e,_=cells_(17,150,.10); o.paint(np.exp(-(e/.012)**2)*(b>.02),'#2a6532',.18)
    o.vein([[(-.06,-.36),(-.24,-.02),(-.44,.22),(-.50,.46)],[(-.27,.02),(-.20,.28),(-.28,.55)],[(-.20,.24),(-.02,.42),(.04,.62)]],.014,'#b7403c',.6,.85); return o
# ---------- Esqueleto ---------- (tons diferentes para dar para jogar; a forma é a do osso)
def cranio():
    o=Obj(); A=('#f7ebcd','#d8bf8f'); m=poly([(-.44,.28),(-.46,.55),(-.34,.80),(-.12,.92),(.12,.92),(.34,.80),(.46,.55),(.44,.28),(.2,.40),(-.2,.40)],.9,-.05); bone(o,m,*A,3)
    b=poly([(-.70,-.25),(-.62,-.66),(-.30,-.90),(0,-.95),(.30,-.90),(.62,-.66),(.70,-.25),(.66,.02),(.62,.26),(.40,.38),(.30,.58),(0,.62),(-.30,.58),(-.40,.38),(-.62,.26),(-.66,.02)],1.0); b=smax(.10,b,ball(-.52,.18,.17,.12,.16,.3),ball(.52,.18,.17,.12,.16,-.3),tube([(-.56,-.17,.08),(-.32,-.27,.10),(-.08,-.16,.08)],.40),tube([(.56,-.17,.08),(.32,-.27,.10),(.08,-.16,.08)],.40)); bone(o,b,*A,5)
    def hole(p,c='#2a1a1c',dp=.35):
        q=mask(p); w=nd.gaussian_filter(q,5); o.h=np.where(o.h>BG/2,o.h-dp*w,BG); o.paint(ss(.25,.8,w),c,.93)
    for s in (-1,1): hole([(s*.12,-.02),(s*.18,-.17),(s*.36,-.20),(s*.52,-.08),(s*.50,.10),(s*.34,.18),(s*.17,.12)][::s])
    hole([(0,.08),(.10,.26),(.09,.35),(0,.31),(-.09,.35),(-.10,.26)])
    for s in (-1,1): hole([(s*.47,.40),(s*.43,.62),(s*.36,.60),(s*.38,.42)],'#4a3030',.12)
    for r_,y0,c in ((.052,.56,.03),(.048,.685,-.03)):
        for k in range(-3,4): x=k*.088; y=y0-c*(k/3)**2*1.4; t=ball(x,y,.043,.068,.42); o.add(t,'#fffaf0','#efe3c8',9,rough=.002,gloss=.3)
    q=[(-.36,.622),(0,.640),(.36,.622)]; o.paint(np.exp(-(dist(q)/.013)**2),'#3c2422',.85); q=[(-.05,-.93),(.03,-.75),(-.02,-.60)]; o.h=groove(o.h,q,.012,.02); o.paint(np.exp(-(dist(q)/.009)**2),'#a07e4e',.5); return o
def femur():
    o=Obj(); a=.22; T=lambda p:rot([(x*.96,y*.94+.035,*[k*.96 for k in r]) for x,y,*r in p],a); h=smax(.10,tube(T([(.02,-.45,.17),(.02,-.15,.118),(-.02,.20,.112),(0,.45,.14),(0,.66,.22)])),tube(T([(.02,-.48,.15),(-.16,-.66,.115),(-.24,-.72,.12)])),ball(*T([(.13,-.62,.17)])[0]),ball(*T([(-.16,.74,.19)])[0]),ball(*T([(.17,.74,.19)])[0]),ball(*T([(-.10,-.32,.09)])[0])); bone(o,soft(h,3),'#f5c56b','#cf8f38',5)
    hd=T([(-.33,-.76,.20)])[0]; o.add(ball(*hd,z=0),'#f8d28a','#e0ab55',7,rough=.004,gloss=.16); v=-X*np.sin(a)+Y*np.cos(a); o.paint(ss(.70,.80,v),'#fbe3b2',.7); o.h=groove(o.h,T([(0,.62),(0,.78),(0,.95)]),.05,.08); o.h=groove(o.h,T([(.03,-.2),(-.01,.1),(.0,.36)]),.014,.010); return o
def costelas():
    o=Obj(); A=('#b9d2f0','#7f9fca'); sp_=tube([(0,-.86,.085),(0,0,.095),(0,.86,.085)],-.35); bone(o,np.where(sp_>BG/2,sp_+.03*np.cos(Y*42),BG),'#8fa9cf','#5f7ba8',2)
    for i in range(8):
        y=-.72+i*.175; w=(.40,.56,.66,.73,.77,.78,.74,.62)[i]; e=y+(.10,.15,.19,.22,.22,.16,.10,.10)[i]; f=(-.60,-.44,-.28,-.12,.04,.12,.18,None)[i]
        for s in (-1,1):
            bone(o,tube([(s*.06,y-.04,.040,-.30),(s*w*.55,y-.06,.042,-.28),(s*w*.93,y+.06,.044,-.18),(s*w,y+.17,.046,-.05),(s*w*.86,y+.30,.050,.06),(s*w*.62,e+.17,.050,.13)],n=16),*A,3+i)
            if f is not None: o.add(tube([(s*w*.62,e+.17,.046,.13),(s*w*.36,(e+.15+f)/2+.05,.044,.17),(s*.08,f,.042,.18)],n=16),'#e6eefb','#c2d2ea',20+i,rough=.003,gloss=.16)
    bone(o,smax(.05,tube([(0,-.74,.13),(0,-.62,.10),(0,-.30,.085),(0,.06,.095)],.14,.7),tube([(0,.10,.055),(0,.26,.035)],.12)),'#dbe8fa','#a3bcde',40); return o
def vertebra():
    o=Obj(); A=('#cdb8f0','#9379cc')
    for s in (-1,1): bone(o,tube([(s*.26,-.02,.13),(s*.56,.02,.115),(s*.84,.14,.12)],-.08),*A,3+s); bone(o,tube([(s*.30,.0,.12),(s*.24,.30,.115),(0,.46,.12)],-.02),*A,6+s); bone(o,ball(s*.34,.20,.15,.11,.05,s*.5),'#e6dafa','#bfa9e6',9+s)
    bone(o,smax(.05,tube([(0,.42,.12),(0,.66,.10),(0,.82,.12)],.02)),*A,12); b=ball(0,-.42,.56,.41,-.06,0,.75); r=np.sqrt((X/.56)**2+((Y+.42)/.41)**2); b=np.where(b>BG/2,np.minimum(b,.19)-.035*(1-ss(.35,.80,r)),BG); bone(o,b,'#d8c6f5','#a78fd8',14)
    rg=np.exp(-((r-.83)/.05)**2); o.paint(rg*(Y<.05)*(o.h>.1),'#efe6ff',.6); sg=(noise(5,3.5)>.12)*(1-ss(.62,.76,r)); o.paint(nd.gaussian_filter(sg.astype(float),1.2),'#6a4fa8',.45); o.h-=.012*nd.gaussian_filter(sg.astype(float),1.5)
    hl=1-ss(.86,1.0,np.sqrt((X/.20)**2+((Y-.13)/.155)**2)); o.h=np.where(hl>.02,o.h-.3*hl,o.h); o.paint(hl,'#1d1236',.95); return o
def mao():
    o=Obj(); A=('#bfe6d2','#79b79c'); C=('#d9f2e4','#9ccdb5')
    F=[((-.20,.22),(-.36,-.18),(-.46,-.46),(-.52,-.63),(-.56,-.76)),((-.04,.18),(-.09,-.26),(-.12,-.58),(-.14,-.77),(-.15,-.91)),((.12,.20),(.16,-.20),(.20,-.50),(.23,-.68),(.25,-.81)),((.26,.27),(.38,-.06),(.47,-.30),(.53,-.44),(.57,-.55))]
    def seg(a,b,r,k):
        a,b=np.array(a),np.array(b); d=(b-a)/np.hypot(*(b-a)); p=a+d*r*.9; q=b-d*r*.9; m=(p+q)/2; bone(o,tube([(*p,r*1.06),(*(p*.82+q*.18),r*.88),(*(p*.6+q*.4),r*.70),(*(p*.3+q*.7),r*.68),(*(p*.12+q*.88),r*.84),(*q,r*.92)],n=20),*A,k)
    k=3
    for f in F:
        for j in range(4): seg(f[j],f[j+1],(.088,.074,.064,.054)[j],k); k+=1
    for a,b,r in (((-.32,.36),(-.60,.12),.085),((-.60,.12),(-.76,-.10),.072),((-.76,-.10),(-.86,-.27),.060)): seg(a,b,r,k); k+=1
    for x,y,r in ((-.28,.42,.115),(-.10,.36,.10),(.06,.34,.115),(.24,.40,.11),(-.18,.58,.12),(.02,.55,.12),(.20,.58,.105),(.32,.52,.07)): bone(o,ball(x,y,r,r*.88,.02,x),*C,k); k+=1
    bone(o,smax(.05,tube([(-.12,.80,.125),(-.13,.76,.145)],-.02),ball(-.14,.72,.19,.10)),*A,k); bone(o,tube([(.24,.84,.085),(.23,.74,.10)],-.03),*A,k+1); return o
def quadril():
    o=Obj(); A=('#f4b9bd','#cf7c86')
    for s in (-1,1):
        w=poly([(s*.16,-.36),(s*.30,-.60),(s*.58,-.74),(s*.86,-.60),(s*.94,-.30),(s*.80,-.04),(s*.62,.12),(s*.50,.26),(s*.32,.14),(s*.18,-.04)][::s],.75,-.05); w=np.where(w>BG/2,w-.13*np.exp(-(((X-s*.56)/.24)**2+((Y+.36)/.22)**2)),BG); cr=tube([(s*.22,-.55,.05),(s*.56,-.74,.06),(s*.86,-.60,.06),(s*.93,-.30,.055)],.02)
        lo=smax(.06,tube([(s*.50,.16,.15),(s*.32,.23,.095),(s*.14,.32,.11)]),ball(s*.115,.40,.10,.14),tube([(s*.54,.20,.15),(s*.52,.50,.115),(s*.40,.74,.12)]),tube([(s*.40,.74,.11),(s*.27,.65,.08),(s*.13,.47,.085)])); bone(o,smax(.08,w,cr,lo),*A,4+s)
        c=ball(s*.62,.17,.175,.20,.02); r=np.sqrt(((X-s*.62)/.16)**2+((Y-.17)/.18)**2); bone(o,c,'#fbd9da','#e6a3aa',8+s); o.h=np.where((r<1)&(o.h>BG/2),o.h-.17*np.sqrt(np.clip(1-r**2,0,1)),o.h); o.paint(1-ss(.7,1.0,r),'#a85763',.45)
    sc=poly([(-.27,-.56),(0,-.62),(.27,-.56),(.20,-.20),(.08,.10),(0,.20),(-.08,.10),(-.20,-.20)],.9,.05); bone(o,sc,'#fbd0cf','#dc949b',12)
    for j,y in enumerate((-.42,-.27,-.13)):
        for s in (-1,1): r=np.hypot(X-s*(.125-.022*j),Y-y)/.034; o.paint(1-ss(.7,1.1,r),'#5e2430',.9)
        o.h=groove(o.h,[(-.10,y+.07),(.10,y+.07)],.012,.02)
    o.add(tube([(0,.34,.04),(0,.45,.04)],.06),'#fdeeea','#e8c9c6',15); return o
# ---------- Obstáculos e peças que ajudam ----------
def gordura(rach=False):
    o=Obj(); q=np.maximum(np.abs(X),np.abs(Y)); m=((np.abs(X)/.90)**7+(np.abs(Y)/.90)**7+.05*noise(3,40))<1; from scipy.spatial import cKDTree
    P=np.random.default_rng(26).uniform(-1.05,1.05,(34,2)); G_=np.random.default_rng(2).uniform(-1.05,1.05,(6000,2))
    for _ in range(9): w=cKDTree(P).query(G_)[1]; P=np.array([G_[w==j].mean(0) if (w==j).any() else P[j] for j in range(len(P))]) # espalha por igual
    d,_=cKDTree(P).query(np.dstack([X+.05*noise(27,22),Y+.05*noise(28,22)]),k=2); e=d[...,1]-d[...,0]; h=np.where(m,.02+.9*np.sqrt(np.clip(.235**2-d[...,0]**2,0,1))+.06*(1-ss(.6,.9,q)),BG); h=soft(h,2.5); o.add(h,'#fbe08a','#ecb94e',5,rough=.002,fz=9,gloss=.30,mott=.6,rim='#fff0b0'); o.paint(np.exp(-(e/.025)**2),'#b9772a',.55)
    o.vein([[(-.86,.30),(-.40,.18),(-.10,.36),(.30,.24)],[(.2,-.88),(.12,-.50),(.36,-.22)]],.014,'#c0452f',.5,.8)
    if rach:
        for p in ([(-.10,-.92),(-.24,-.44),(.06,-.12),(-.14,.24),(.10,.55),(.02,.92)],[(.06,-.12),(.48,-.30),(.92,-.16)],[(-.14,.24),(-.52,.26),(-.92,.52)]): o.h=groove(o.h,p,.055,.30); o.paint(np.exp(-(dist(p)/.045)**4),'#4a2410',.92)
    return o
def rachada(): return gordura(True)
def gesso():
    o=Obj()
    for k,(a,b) in enumerate((((-.84,-.36),(.84,-.72)),((-.84,.72),(.84,.36)))):
        t=np.array(b)-np.array(a); l=np.hypot(*t); t/=l; u=(X-a[0])*t[0]+(Y-a[1])*t[1]; v=-(X-a[0])*t[1]+(Y-a[1])*t[0]; w=.19+.010*noise(4+k,9); q=(np.abs(v)<w)&(u>-.06+.03*noise(6,5))&(u<l+.06+.03*noise(7,5))
        h=np.where(q,.13*np.sqrt(np.clip(1-(v/.24)**2,0,1))+.010*np.maximum(np.sin(u*115),np.sin(v*115)),BG); o.add(h,'#fbf6ea','#dcd2bd',8+k,rough=.004,fz=3,gloss=.03,mott=.7); o.paint((np.sin(u*115)*np.sin(v*115)<-.35)*.5,'#a99c84',.45)
        for z in (.33,.95,1.45): p=[(a[0]+t[0]*z-t[1]*c,a[1]+t[1]*z+t[0]*c) for c in (-.2,.2)]; o.h=groove(o.h,p,.012,.03); o.paint(np.exp(-(dist(p)/.012)**2),'#8d8068',.5)
    return o
def muco():
    o=Obj(); h=smax(.12,tube([(-.70,-.62,.24),(-.35,-.74,.22),(0,-.72,.24),(.36,-.74,.22),(.70,-.62,.24)]),*[tube([(x,-.60,.15),(x+.02,y-.12,.09),(x,y,r_)]) for x,y,r_ in ((-.78,-.20,.10),(-.42,-.06,.12),(-.04,-.28,.09),(.34,-.02,.11),(.74,-.22,.10))]); g=smax(.12,tube([(-.74,.66,.17),(-.40,.80,.14),(0,.68,.18),(.38,.80,.14),(.74,.62,.17)])); 
    for q in (h,g): o.add(soft(q,3),'#b7dc4a','#6f9f22',4,rough=.004,fz=9,gloss=.55,mott=.6,rim='#e6ff9a')
    k=np.random.default_rng(6)
    for _ in range(34):
        x,y,r_=k.uniform(-.85,.85),k.choice([k.uniform(-.85,-.3),k.uniform(.6,.85)]),k.uniform(.018,.045); q=np.hypot(X-x,Y-y)/r_; o.paint(np.exp(-((q-1)/.2)**2),'#eaffb0',.7); o.paint(np.exp(-(((X-x+.3*r_)**2+(Y-y+.3*r_)**2)/(.3*r_)**2)),'#ffffff',.8)
    return o
def duro(k,cs,flat,gl=.12,rg=.0008): # objetos: formas de spec.py com luz fosca e topo mais plano
    o=Obj()
    for i,(c,c2) in enumerate(cs):
        m=np.asarray(Image.open(f'{SPEC}/{k}_{i}.png').convert('RGBA').getchannel('A').resize((N,N),Image.LANCZOS),float)/255; h=poly(m,.8); f=flat[i] if isinstance(flat,(list,tuple)) else flat; h=np.where(h>BG/2,f*(1-np.exp(-np.maximum(h,0)/f*1.6))+.05*i,BG); z=nd.maximum_filter(np.where(h>BG/2,o.h,BG),5); h=np.where(h>BG/2,np.maximum(h,np.where(o.h>BG/2,o.h+.02+h*.35-.05*i*.35,h)),BG); o.add(h,c,c2,3+i,rough=rg,fz=4,gloss=gl,mott=.5)
    return o
SPEC='out'
def ambulancia():
    o=duro('42',[('#ff3b48','#c81526'),('#fbfcff','#d3d9e6'),('#e8323f','#b81a2a'),('#e8323f','#b81a2a'),('#33333d','#15151c'),('#c9cfda','#8d94a3')],(.10,.16,.10,.06,.13,.08),.26)
    w=mask([(.30,-.38),(.56,-.36),(.76,-.02),(.74,.06),(.30,.06),(.27,.0)]); o.paint(w,'#22405e',.95); o.g=np.where(w>.5,.5,o.g); o.paint(np.exp(-(dist([(.36,-.30),(.50,.02)])/.03)**2)*w,'#9cc4e6',.6); q=mask([(.86,.10),(.95,.12),(.95,.22),(.86,.22)]); o.paint(q,'#ffe08a',.95); return o
def sirene(): o=duro('45',[('#ff3040','#b80f22'),('#c9cfdc','#8a91a2')],(.26,.14),.45); o.paint(np.exp(-(((X)/.16)**2+((Y+.02)/.26)**2)),'#ffd0a0',.7); return o
def paciente():
    o=Obj(); b=poly([(-.62,.92),(-.60,.62),(-.36,.40),(0,.34),(.36,.40),(.60,.62),(.62,.92),(0,.95)],.8,-.08); o.add(b,'#8fc0e8','#5e94c4',2,rough=.005,gloss=.05,mott=.7); e=((X*9)%1-.5)**2+((Y*9)%1-.5)**2; o.paint((e<.022)*(Y>.45),'#e6f3ff',.8)
    o.h=groove(o.h,[(-.26,.42),(0,.66),(.26,.42)],.03,.05); o.add(tube([(0,.20,.17),(0,.46,.17)],-.05),'#e3ab84','#c98a62',3)
    for s in (-1,1): o.add(ball(s*.50,-.12,.09,.13,-.05),'#eab48d','#cf9069',4)
    f=ball(0,-.12,.50,.56,0,0,.75); o.add(f,'#f2c19c','#dda078',5,rough=.003,gloss=.10,mott=.6); c=np.where((Y<-.32-.10*(X/.5)**2+.12)&(f>BG/2),f+.05,BG); c=np.where(Y<-.30+.16*(1-(X/.5)**2)*-.4,c,BG); o.add(c,'#cfe6ea','#9fc2c9',6,rough=.006,gloss=.04); 
    m=mask([(-.40,.04),(0,-.06),(.40,.04),(.34,.28),(0,.42),(-.34,.28)]); o.add(np.where((m>.5)&(f>BG/2),f+.045,BG),'#bfe0ee','#8dbcd0',7,rough=.004,gloss=.05)
    for y in (.10,.18,.26): o.h=groove(o.h,[(-.32,y-.02),(0,y),(.32,y-.02)],.012,.02); o.paint(np.exp(-(dist([(-.32,y-.02),(0,y),(.32,y-.02)])/.012)**2),'#6d9db3',.5)
    for s in (-1,1): q=np.hypot((X-s*.19)/.085,(Y+.13)/.058); o.paint(1-ss(.85,1.1,q),'#fffaf5'); o.paint(1-ss(.8,1.1,np.hypot(X-s*.19,Y+.13)/.052),'#3a2418'); o.paint(1-ss(.6,1.2,np.hypot(X-s*.19+.018,Y+.148)/.014),'#ffffff'); o.paint(np.exp(-(dist([(s*.10,-.17),(s*.19,-.20),(s*.28,-.16)])/.014)**2),'#5a3522',.9); o.paint(np.exp(-(dist([(s*.09,-.26),(s*.20,-.29),(s*.30,-.25)])/.018)**2),'#5a3522',.85)
    return o
def caixa(): return duro('51',[('#7a4fc4','#53309a'),('#8f63d8','#6640b0'),('#f0c23c','#c08f1c'),('#f4cc4c','#c4931e')],(.20,.24,.10,.14),.10,.005)
def cronometro():
    o=duro('53',[('#c9ced8','#8b92a0'),('#c9ced8','#7d8492'),('#fbfaf5','#dfdcd0')],(.12,.20,.05),.30); 
    for i in range(12): a=i*np.pi/6; p=[(.03*0+np.sin(a)*q,.115-np.cos(a)*q) for q in (.40,.50 if i%3 else .52)]; o.paint(np.exp(-(dist(p)/(.012 if i%3 else .022))**4),'#23222c')
    o.paint(np.exp(-(dist([(0,.115),(.0,-.26)])/.022)**4),'#23222c'); o.paint(np.exp(-(dist([(-.05,.17),(.26,-.10)])/.015)**4),'#d42a34'); o.paint(1-ss(.8,1.1,np.hypot(X,Y-.115)/.05),'#d42a34'); return o
def bolsa():
    o=duro('54',[('#d9a0a4','#b87a80'),('#c3c9d6','#8f96a6'),('#eef2f8','#c5ccda'),('#c01a2c','#7f0c1a')],(.08,.06,.20,.14),.36); q=mask([(-.26,.12),(.26,.12),(.26,.46),(-.26,.46)]); o.paint(q,'#fbfbf6',.95); o.paint(np.exp(-(dist([(-.18,.36),(.18,.36)])/.014)**4),'#7a7a86',.9)
    for p in ([(-.09,.24),(.05,.24)],[(-.02,.17),(-.02,.31)]): o.paint(np.exp(-(dist(p)/.028)**6),'#c01a2c')
    return o
def espirro():
    o=duro('55',[('#cfe6ee','#8fb4c4')],.10,.3); k=np.random.default_rng(4)
    for i in range(26): x,y,r_=k.uniform(-.1,.95),k.uniform(-.85,.92),k.uniform(.03,.07); o.add(ball(x,y,r_,z=.02),'#b9e0b0','#7fb27c',9+i,rough=.001,gloss=.5)
    return o
CORPO=[coracao,cerebro,pulmao,osso,estomago,olho]; DIGE=[figado,delgado,grosso,dente,pancreas,vesicula]; ESQ=[cranio,femur,costelas,vertebra,mao,quadril]; OBS=[gordura,rachada,ambulancia,gesso,muco,sirene]; AJU=[paciente,caixa,None,cronometro,bolsa,espirro]
def fagocito(): # o glóbulo que corre: neutrófilo esticando os pseudópodes
    from celulas import blob,nucleus,grains,scatter,Z,over,light,dome
    sd=blob([(-.14,-.04,.52),(.22,.06,.44),(.50,-.32,.17),(.64,-.46,.10),(.58,.10,.17),(.74,.12,.09),(.46,.50,.17),(.58,.66,.10),(-.60,.42,.12),(-.72,-.34,.11)],.07); m=1-ss(-.012,.012,sd); d=np.clip(-sd,0,.40)/.40; h=.42*np.sqrt(np.clip(1-(1-d)**2,0,1)); c=mix(rgb('#f3e4fb'),rgb('#c9a9e0'),ss(.1,.9,d)); p=light(h,c,rgb('#ffffff'),.14,.42,.010*noise(3,6)*d); col,al=over(*Z(),p,m)
    n=blob([(-.42,-.16,.19),(-.16,-.36,.18),(.12,-.22,.19),(.10,.12,.17),(-.29,-.28,.07),(0,-.32,.07),(.13,-.04,.07)],.03); col=grains(col,m,scatter(5,150,.66,(.018,.030),1.2,np.minimum(n,-sd-.06)),'#b05aa8',4); col=nucleus(col,p,n,'#3d1670','#7a3fc0',31)
    for x,y,a in ((.80,-.66,.4),(.88,-.14,1.1),(.84,.44,.2)): u,v=(X-x)*np.cos(a)+(Y-y)*np.sin(a),-(X-x)*np.sin(a)+(Y-y)*np.cos(a); q=np.hypot(np.maximum(np.abs(u)-.05,0),v)/.040; w=1-ss(.85,1.1,q); col,al=over(col,al,light(dome(np.minimum(q,1))*.04,np.broadcast_to(rgb('#7fc060'),(N,N,3)),rgb('#d8ffb0'),.2),w)
    return np.clip(col,0,1)**.88,al
AJU[2]=fagocito
def draw(f):
    r=f(); col,al=r.out() if isinstance(r,Obj) else r; m=al>.9; oc=np.median(col[m],axis=0)*.22; e=np.clip(nd.gaussian_filter(nd.grey_dilation(al,size=(9,9)),1.6)*1.1,0,1); a=np.maximum(al,e); o=np.dstack([col*al[...,None]+oc*(a-al)[...,None],a])
    im=np.dstack([np.asarray(Image.fromarray(o[...,i].astype('float32')).resize((288,288),Image.LANCZOS)) for i in range(4)]); im=np.clip(im+(im-nd.gaussian_filter(im,(1.1,1.1,0)))*.5*np.array([1,1,1,0]),0,1); im[...,:3]/=np.maximum(im[...,3:],1e-4); return Image.fromarray((np.clip(im,0,1)*255+.5).astype(np.uint8))

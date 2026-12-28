# Chão do mapa de fases: um pedaço de corpo por tema, com relevo, luz e a trilha no meio. Medidas em "passos" (1 passo = 1 px da tela de 390); u cresce para longe
import sys,numpy as np
from multiprocessing import Pool
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from celulas import rgb,ss,mix,norm,L,B,H
K=1.9; LEN=1560; OV=160; WID=780; HH=int((LEN+OV)*K); WW=int(WID*K)
yy,xx=np.mgrid[0:HH,0:WW]; X=(xx+.5)/K-WID/2; U=LEN-(yy+.5)/K # topo da imagem = longe
def trilha(u): return 78*np.sin(2*np.pi*u/780)+24*np.sin(2*np.pi*u/520+1)
D=(X-trilha(U)); sl=np.gradient(trilha(np.arange(-OV,LEN+1.)));  s_=np.interp(U[:,0],np.arange(-OV,LEN+1.),sl); D=D/np.sqrt(1+s_**2)[:,None]; A=np.abs(D)
def noise(seed,s): # s em passos; feito em baixa resolução quando é largo
    q=max(1,int(s*K/3)); r=np.random.default_rng(seed); sh=(HH//q+3,WW//q+3); f=nd.gaussian_filter(r.standard_normal(sh),s*K/q)
    if q>1: f=nd.map_coordinates(f,[yy/q,xx/q],order=1)
    f=f[:HH,:WW]; return f/f.std()
def voron(seed,cell,wob=0,asp=1.):
    r=np.random.default_rng(seed); n=int(WID*1.1*(LEN+OV)*1.05/cell**2/asp); P=np.c_[r.uniform(-WID*.55,WID*.55,n),r.uniform(-OV-20,LEN+20,n)/asp]; Q=np.dstack([X+(wob*noise(seed+1,cell*.8) if wob else 0),(U+(wob*noise(seed+2,cell*.8) if wob else 0))/asp]); 
    G=np.c_[r.uniform(-WID*.55,WID*.55,n*30),r.uniform(-OV-20,LEN+20,n*30)/asp]
    for _ in range(4): w=cKDTree(P).query(G)[1]; c=np.bincount(w,minlength=n); P=np.where(c[:,None]>0,np.c_[np.bincount(w,G[:,0],n),np.bincount(w,G[:,1],n)]/np.maximum(c,1)[:,None],P)
    d,i=cKDTree(P).query(Q,k=2,workers=1); return d[...,1]-d[...,0],d[...,0],i[...,0],P*np.array([1,asp])
def light(h,c,gl=.2,rim=.25,sh=1.): # h em passos
    h=nd.gaussian_filter(h,.8); gy,gx=np.gradient(h*K); z=1/np.sqrt(gx*gx+gy*gy+1); n=np.dstack([-gx*z,-gy*z,z]); d=np.clip(n@L*.72+.28,0,1); f=1-z
    ao=1-np.clip((nd.gaussian_filter(h,9)-h)*.045,0,.45)-np.clip((nd.gaussian_filter(h[::4,::4],9)-h[::4,::4]).repeat(4,0).repeat(4,1)[:HH,:WW]*.02,0,.35); s=np.zeros_like(h)
    for k in (6,14,26,44): s=np.maximum(s,np.clip((nd.shift(h,(k*.8,k*.55),order=1,mode='nearest')-h-k/K*.62)*.09,0,1))
    s=nd.gaussian_filter(s,4)*.5*sh; dark=np.clip(c**1.3*.58+np.array([.03,0,.06]),0,1); t=ss(.05,.85,d)[...,None]; p=dark*.6*(1-t)+c*1.12*t; p=p*(ao*(1-s))[...,None]+c*(f**2*.35+np.clip(n@B,0,1)**2*rim)[...,None]
    g=np.clip(n@H,0,1); return np.clip(p+((g**26*gl+g**130*gl*1.2)*(1-s))[...,None],0,1)
C=lambda a,b,t: mix(np.broadcast_to(rgb(a),(HH,WW,3)),np.broadcast_to(rgb(b),(HH,WW,3)),np.clip(t,0,1))
def lay(h,c,h2,c2): m=h2>h; return np.where(m,h2,h),np.where(m[...,None],c2,c)
def tubo(d,r,z=0,fl=1.): return np.where(np.abs(d)<r,z+fl*np.sqrt(np.maximum(r*r-d*d,0)),-99.)
def corpo():
    w=X+34*noise(1,90)+.10*U; q=w/46; b=np.abs(np.sin(np.pi*q)); fb=np.sin(w*1.55+1.2*noise(2,22)); h=26*b**.55+1.3*fb+1.1*noise(3,2.2); c=C('#8e2530','#c9484a',.5+.28*noise(4,26)+.18*fb); fa=np.exp(-(b/.16)**2); c=mix(c,C('#f0cfc0','#d9a49a',.5+.4*noise(5,6)),fa*.75); st=np.sin(U*1.1+3*noise(6,30)); h+=.5*st
    for sd,r,a,z,cc in ((11,7,150,20,('#4c69b0','#33497f')),(12,5,-165,20,('#d5463f','#9c2323')),(13,4,235,20,('#4c69b0','#33497f'))): d=X-(a+36*np.sin(U/95+sd)+14*noise(sd,60)); h,c=lay(h,c,tubo(d,r,h*.5+z*.55),C(cc[1],cc[0],.6+.2*noise(sd+3,9)))
    v=D-62-6*np.sin(U/60); h,c=lay(h,c,tubo(v,15,22),C('#34508f','#5f84cc',.55+.25*noise(20,14))); nv=D+60+5*np.sin(U/47); h,c=lay(h,c,tubo(nv,8,22)+.8*np.sin((U+nv*2)*.7),C('#c99a35','#f0d27a',.55+.25*noise(21,6)))
    ar=tubo(D,48,14,.62); ar=np.where(ar>-50,np.minimum(ar,14+26+.0*A)+.5*np.sin(U*.62)+.35*noise(22,2),ar); return lay(h,c,ar,C('#b52f2f','#ec6a5b',.6+.16*noise(23,20)-.2*ss(20,46,A))),.24
def digest():
    f=noise(31,15)-1.0*noise(31,15)*0; g=nd.gaussian_filter(np.random.default_rng(8).standard_normal((HH//3,WW//3)),6)-nd.gaussian_filter(np.random.default_rng(8).standard_normal((HH//3,WW//3)),10); g/=g.std(); g=nd.map_coordinates(g,[np.minimum(yy/3,HH//3-1),np.minimum(xx/3,WW//3-1)],order=1); s=np.exp(-(g/.42)**2)
    h=30*(1-s)**.8+8*noise(33,60)+.9*noise(34,2.4); c=C('#c4545c','#f2a39a',.55+.2*noise(35,24)+.35*(1-s)-.35*s); 
    e,d,_,P=voron(36,15); tg=ss(420,250,U+40*noise(37,30)) # língua: papilas no começo
    h2=10*np.sqrt(np.clip(1-(d/7.6)**2,0,1))+14+5*noise(38,40); h=h*(1-tg)+h2*tg; c=mix(c,C('#d9636c','#f7aaa8',.4+.7*np.clip(1-d/8,0,1)),tg)
    pl=ss(1.55,1.95,noise(39,30))*(1-tg)*(A>58); c=mix(c,C('#a8942a','#e6d566',.5+.3*noise(40,20)),pl*.92); h=h*(1-pl)+(12+.4*noise(41,12))*pl
    r=np.sin(U/8.2+.5*noise(42,20)+D*D/900); lane=ss(56,46,A); hl=10+20*np.sqrt(np.clip(1-(A/56)**2,0,1))*.55+3.2*r+.5*noise(43,2); cl=C('#d9707a','#ffc3b6',.62+.28*r+.1*noise(44,12)); m=lane>0; h=h*(1-lane)+(hl+16)*lane; c=mix(c,cl,lane); ed=np.exp(-((A-55)/5)**2); h+=9*ed; c=mix(c,C('#b34653','#d9707a',.5),ed*.5); return (h,c),.42
def ossos():
    a=noise(51,11); b=noise(52,19); n=np.abs(a*.8+b*.5); t=np.exp(-(n/.40)**2); hole=1-t; h=26*t**.7+.8*noise(53,2.2)-10*ss(.6,1.,hole); c=C('#1f2350','#e9dcc0',ss(.10,.72,t)); c=mix(c,C('#8fa3d6','#f3e9d2',.5+.3*noise(54,30)),ss(.25,.7,t)*.45); c=mix(c,C('#7a2440','#3a2560',.5+.4*noise(55,20)),ss(.62,.95,hole)*.75)
    P=52.; k=np.floor(U/P); f=(U/P-k)-.5; vb=(np.abs(f)<.39)&(A<44+4*np.cos(f*6)); 
    sp_=ss(150,60,A); h=h*(1-.55*sp_)
    wt=.21-.11*ss(44,70,A)+.07*ss(70,82,A); wt=wt*np.sqrt(np.clip((94-A)/12,0,1)); fc=f+.0016*np.maximum(A-44,0); tr=np.where((np.abs(fc)<wt)&(A<94),22+11*np.sqrt(np.clip(1-(fc/np.maximum(wt,1e-3))**2,0,1))*np.clip(wt/.17,.4,1)-.08*np.maximum(A-44,0),-99.); cc=C('#b89a68','#fbf0d4',.62+.18*noise(56,8)); h,c=lay(h,c,tr+.5*noise(57,2),cc)
    ds=np.where((np.abs(f)>.36)&(A<41),24+5*np.sqrt(np.clip(1-((.5-np.abs(f))/.15)**2,0,1)),-99.); h,c=lay(h,c,ds,C('#5f8fc4','#b9dcf2',.6+.15*noise(58,9)))
    e=np.minimum((.39-np.abs(f))*P,44+4*np.cos(f*6)-A); vv=np.where(vb,26+13*np.sqrt(np.clip(1-(1-np.clip(e/9,0,1))**2,0,1))+.6*noise(59,2)-2.2*np.exp(-(f/.13)**2)*ss(16,40,A),-99.); return lay(h,c,vv,C('#c9ab76','#fff6dd',.66+.16*noise(60,7)+.05*np.sin(U*2)-.25*ss(30,46,A))),.12
def sangue():
    ax=U; e,d,i,P=voron(71,34,2.,1.9); h=9*np.sqrt(np.clip(e/16,0,1))+7*np.sqrt(np.clip(1-(d/8.5)**2,0,1))+8*noise(72,70)+.5*noise(73,2.2); r=np.random.default_rng(3).uniform(-.25,.25,len(P)); c=C('#a3263a','#ee7f80',.5+r[i]+.10*noise(74,18)); c=mix(c,C('#7a1c3a','#a93253',.5),ss(9.5,6.5,d)*.65); c=mix(c,C('#6b1026','#6b1026',0),np.exp(-(e/1.8)**2)*.7)
    bank=np.exp(-((A-66)/13)**2); h+=17*bank; lane=ss(66,50,A); h=h*(1-lane)+(3+.6*noise(75,14)+1.2*np.sin(D/9+U/40+noise(76,40)))*lane; c=mix(c,C('#b5202f','#f0675a',.5+.22*np.sin(D/9+U/34+1.4*noise(77,40))),lane)
    r=np.random.default_rng(9); o=[]
    for _ in range(9000):
        u=r.uniform(-OV,LEN); a=r.choice([-1,1])*r.uniform(24,60) if r.random()<.72 else r.uniform(-310,310); q=r.uniform(9,13.5) if abs(a)<64 else r.uniform(10,17)
        if abs(a)>=64 and r.random()<.86: continue
        if all((a-x)**2+(u-y)**2>((q+w)*.93)**2 for x,y,w,*_ in o[-900:]): o.append((a,u,q,r.uniform(0,3.1),r.uniform(.72,1),r.random()))
        if len(o)>620: break
    T=lambda u:trilha(np.array(u))
    for a,u,q,an,sq,k in o:
        x0=T(u)+a if abs(a)<64 else a
        if abs(a)>=64 and abs(x0-T(u))<82: continue
        cx,cy=(x0+WID/2)*K,(LEN-u)*K; R=int(q*K)+3; s=np.s_[max(0,int(cy)-R):max(0,min(HH,int(cy)+R)),max(0,int(cx)-R):max(0,min(WW,int(cx)+R))]
        if h[s].size==0: continue
        dx,dy=(xx[s]-cx)/K,(yy[s]-cy)/K; uu,vv=dx*np.cos(an)+dy*np.sin(an),(-dx*np.sin(an)+dy*np.cos(an))/sq; g=np.hypot(uu,vv)/q; m=g<1; base=np.median(h[s])
        if k<.045: hh=base+q*.75*np.sqrt(np.clip(1-g**2,0,1))+.8*noise(80,1.8)[s]; cc=rgb('#efe0f7')*(1-.25*g[...,None]); cc=np.where((np.hypot(uu+q*.15,vv)<q*.5)[...,None],rgb('#8a5cc8'),cc)
        else: hh=base+q*.52*np.where(g>.62,np.sqrt(np.clip(1-((g-.62)/.38)**2,0,1)),1-.62*np.cos(np.clip(g/.62,0,1)*np.pi/2)**2); cc=mix(np.broadcast_to(rgb('#a50f22'),(*g.shape,3)),np.broadcast_to(rgb('#f03a45'),(*g.shape,3)),ss(.1,.8,g))
        h[s]=np.where(m,hh,h[s]); c[s]=np.where(m[...,None],cc,c[s])
    return (h,c),.34
F=[corpo,digest,ossos,sangue]
def make(k):
    (h,c),gl=F[k](); p=light(h,c,gl); al=ss(0,OV*K,yy.astype(float)+18*noise(99,26)*K*ss(0,60,yy)*ss(OV*K,OV*K-60,yy)); a=np.dstack([p,np.clip(al,0,1)]); Image.fromarray((a*255+.5).astype(np.uint8)).save(f'chao{k}.png'); Image.fromarray((a*255+.5).astype(np.uint8)).save(f'chao{k}.webp',quality=40,method=5); return k
if __name__=='__main__':
    ks=[int(i) for i in sys.argv[1:]] or [0,1,2,3]
    with Pool(4) as p: list(p.imap_unordered(make,ks))

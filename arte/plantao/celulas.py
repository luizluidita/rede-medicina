# Células do sangue do Plantão de Três: em vez de volume liso e brilhante, membrana irregular, citoplasma translúcido e núcleo com cromatina
import numpy as np
from PIL import Image
from scipy import ndimage as nd
N=640; Y,X=np.mgrid[0:N,0:N]; X=(X-N/2+.5)/(N/2); Y=(Y-N/2+.5)/(N/2)
def rgb(h): return np.array([int(h[i:i+2],16) for i in (1,3,5)])/255
def norm(v): return v/np.linalg.norm(v)
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def mix(a,b,t): t=np.asarray(t); t=t[...,None] if t.ndim==2 else t; return a*(1-t)+b*t
def noise(seed,s):
    f=nd.gaussian_filter(np.random.default_rng(seed).standard_normal((N,N)),s,mode='wrap'); return f/np.abs(f).max()
L=norm(np.array([-.5,-.7,.62])); B=norm(np.array([.75,.6,.12])); H=norm(L+np.array([0,0,1]))
def normals(h,k=N/2):
    gy,gx=np.gradient(h*k); z=1/np.sqrt(gx*gx+gy*gy+1); return np.dstack([-gx*z,-gy*z,z])
def outline(seed,R,amp,waves=(2,3,5,7)):
    r=np.random.default_rng(seed); t=np.arctan2(Y,X); o=np.full((N,N),float(R))
    for w in waves: o+=amp*r.uniform(.5,1)*np.cos(w*t+r.uniform(0,6.3))/np.sqrt(w)
    return np.hypot(X,Y)/o
def light(h,base,rim,gloss=.16,amb=.34,bump=0):
    n=normals(h+bump); d=np.clip(n@L*.7+.3,0,1); f=(1-np.clip(n[...,2],0,1))
    p=base*(amb+(1.12-amb)*d)[...,None]; p=p+rim*(f**2.2*.62*(.45+.55*d)+np.clip(n@B,0,1)**2*.38)[...,None]
    return p+(np.clip(n@H,0,1)**26*gloss)[...,None]
def over(col,al,p,m): return mix(col,p,m),np.maximum(al,m)
def dome(q,flat=1.0): return np.sqrt(np.clip(1-q**2,0,1))*flat
def edge(q,w=.018): return 1-ss(1-w,1+w,q)
def blob(cs,k=.05): # união macia de bolas (x,y,r)
    f=np.zeros((N,N))
    for x,y,r in cs: f+=np.exp(-(np.hypot(X-x,Y-y)-r)/k)
    return -k*np.log(np.maximum(f,1e-9)) # <0 dentro
def nucleus(col,cyt,sd,c,c2,seed,film=.14):
    m=1-ss(-.012,.012,sd); sh=np.exp(-np.maximum(sd,0)/.05)*(1-m); col=col*(1-.42*sh)[...,None]
    dep=np.clip(-sd,0,.16)/.16; h=.17*np.sqrt(np.clip(1-(1-dep)**2,0,1)); ch=noise(seed,6)+.6*noise(seed+1,13); bump=.010*noise(seed+2,4)*dep
    base=mix(rgb(c),rgb(c2),ss(-.15,.6,ch)); p=light(h,base,rgb(c2)*1.1,.12,.36,bump); return mix(col,mix(p,cyt,film),m)
def grains(col,mask,pts,c,seed,lum=(.8,1.2)):
    r_=np.random.default_rng(seed)
    for x,y,r in pts:
        i0,i1=[int(np.clip((v+1)*N/2,0,N)) for v in (y-r*1.7,y+r*1.7)]; j0,j1=[int(np.clip((v+1)*N/2,0,N)) for v in (x-r*1.7,x+r*1.7)]
        if i1-i0<3 or j1-j0<3: continue
        s=np.s_[i0:i1,j0:j1]; dx,dy=(X[s]-x)/r,(Y[s]-y)/r; q=np.hypot(dx,dy); z=np.sqrt(np.clip(1-q*q,0,1)); n=np.dstack([dx,dy,z]); d=np.clip(n@L*.65+.35,0,1)
        p=np.clip(rgb(c)*r_.uniform(*lum),0,1)*(.34+.82*d)[...,None]+(np.clip(n@H,0,1)**18*.22)[...,None]
        col[s]*=(1-.35*np.exp(-np.maximum(np.hypot(dx-.15,dy-.2)-1,0)*4)*mask[s])[...,None]; col[s]=mix(col[s],p,(1-ss(.86,1.06,q))*mask[s])
    return col
def scatter(seed,n,rmax,r,gap,avoid=None):
    g=np.random.default_rng(seed); o=[]
    for _ in range(n*60):
        if len(o)>=n: break
        t=g.uniform(0,6.283); a=rmax*np.sqrt(g.uniform(0,1)); x,y=a*np.cos(t),a*np.sin(t); q=g.uniform(*r)
        if avoid is not None and avoid[int((y+1)*N/2),int((x+1)*N/2)]<q*.55: continue
        if all(np.hypot(x-u,y-v)>(q+w)*gap for u,v,w in o): o.append((x,y,q))
    return o
def villi(col,al,seed,R,n,ln,w,c,rim): # projeções finas da membrana, em volta
    g=np.random.default_rng(seed)
    for i in range(n):
        t=i/n*6.283+g.uniform(-.06,.06); l=ln*g.uniform(.55,1.15); b=t+g.uniform(-.35,.35); x0,y0=R*np.cos(t),R*np.sin(t); dx,dy=np.cos(b),np.sin(b)
        u=np.clip((X-x0)*dx+(Y-y0)*dy,-.05,l); d=np.hypot(X-x0-u*dx,Y-y0-u*dy)/(w*(1-.35*np.clip(u/l,0,1))); m=1-ss(.8,1.1,d)
        if m.max()==0: continue
        p=light(dome(np.minimum(d,1))*w,np.broadcast_to(rgb(c),(N,N,3)),rgb(rim),.08); col,al=over(col,al,p,m)
    return col,al
def cell(seed,R,amp,c,c2,rough=.011,fuzz=5):
    q=outline(seed,R,amp); m=edge(q); h=dome(q,.62); bump=rough*(noise(seed+5,fuzz)+.7*noise(seed+6,fuzz*2.3))*ss(0,.35,1-q)
    depth=ss(.35,1,q); base=mix(rgb(c2),rgb(c),depth)*(1+.10*noise(seed+7,20))[...,None]; return q,m,light(h,base,rgb(c)*1.15,.13,.40,bump)
Z=lambda:(np.zeros((N,N,3)),np.zeros((N,N)))
def hemacia():
    a=np.radians(-24); u=X*np.cos(a)+Y*np.sin(a); v=(-X*np.sin(a)+Y*np.cos(a)); q0=np.hypot(u/.90,v/.80)
    q=q0+.012*noise(3,45); m=edge(q); r=np.clip(q,0,1)
    h=.40*np.sqrt(np.clip(1-((r-.66)/.345)**2,0,1))*(r>.66)+(r<=.66)*(.40-.31*np.cos(r/.66*np.pi/2)**2)
    base=mix(rgb('#7c0716'),rgb('#d3202f'),ss(.10,.80,r))*(1+.07*noise(9,16))[...,None]
    p=light(h,base,rgb('#ff6a5c'),.17,.34,.0045*noise(10,4)); return over(*Z(),p,m)
def neutrofilo():
    col,al=Z(); q,m,p=cell(21,.86,.030,'#e9c3e6','#c99bd0'); col,al=over(col,al,p,m)
    sd=blob([(-.36,-.10,.215),(-.10,-.40,.19),(.30,-.26,.215),(.34,.20,.20),(-.24,-.27,.07),(.10,-.36,.07),(.35,-.03,.07)],.028)
    col=grains(col,m,scatter(5,230,.76,(.016,.030),1.1,sd),'#b05aa8',4); return nucleus(col,p,sd,'#3d1670','#7a3fc0',31),al
def linfocito():
    col,al=Z(); col,al=villi(col,al,8,.80,46,.13,.026,'#86b9ee','#d6ecff'); q,m,p=cell(41,.83,.018,'#9fcdfa','#5b93dd',.014,4); col,al=over(col,al,p,m)
    sd=blob([(.05,-.03,.585),(-.12,.08,.46)],.05); return nucleus(col,p,sd,'#152a78','#3f66cf',51,.10),al
def eosinofilo():
    col,al=Z(); q,m,p=cell(61,.86,.026,'#ffc79a','#e08a55'); col,al=over(col,al,p,m); sd=blob([(-.33,-.20,.265),(.33,-.20,.265),(0,-.16,.075),(.12,-.17,.06),(-.12,-.17,.06)],.03)
    col=grains(col,m,scatter(7,150,.79,(.052,.074),.93,sd),'#f0601c',6,(.82,1.15)); return nucleus(col,p,sd,'#40135e','#8a3fae',71),al
def monocito():
    col,al=Z(); q=outline(83,.86,.075,(2,3,4,6)); m=edge(q); h=dome(q,.6); bump=.013*(noise(85,6)+.7*noise(86,15))*ss(0,.35,1-q)
    base=mix(rgb('#4d9c98'),rgb('#9fd8cc'),ss(.3,1,q))*(1+.12*noise(87,18))[...,None]; p=light(h,base,rgb('#c4fff0'),.12,.40,bump); col,al=over(col,al,p,m)
    sd=np.maximum(blob([(-.36,.16,.25),(-.30,-.20,.28),(.02,-.36,.28),(.34,-.18,.27),(.38,.12,.19)],.06),-(np.hypot(X-.05,Y-.20)-.20))
    for x,y,r in ((.16,.46,.085),(-.12,.50,.06),(.42,.44,.05),(-.46,.50,.045),(.04,.62,.045)): # vacúolos
        g=np.hypot(X-x,Y-y)/r; w=1-ss(.85,1.05,g); col=mix(col,np.clip(col*1.25+.16,0,1),w*.75); col*=(1-.28*np.exp(-((g-1)/.16)**2)*m)[...,None]
    return nucleus(col,p,sd,'#123a5c','#2f7fa0',91,.12),al
def plaqueta(): return plaqueta_()
def plaqueta_(n=26,free=None,cs=('#f7d98a','#d79a35','#fff0b8')):
    col,al=Z(); t0=np.array([.05,.85,1.6,2.35,3.05,3.85,4.6,5.4]); sd=np.hypot(X/1.12+.03,Y/.92)-.50+.10*noise(13,45)
    f=np.exp(-sd/.045)
    for i,t in enumerate(t0): # pseudópodes: a plaqueta ativada
        l=(.42,.24,.40,.22,.42,.30,.38,.40)[i]; bend=(.35,.2,.4,-.2,.3,.35,.2,.4)[i]
        for s in np.linspace(0,1,48): a=t+bend*s*.6; rr=.42+l*s+.06; f+=np.exp(-(np.hypot(X-rr*np.cos(a),Y-rr*np.sin(a))-(.075*(1-s)**1.6+.026+.016*(s>.9)))/.03)*.13
    sd=-.04*np.log(np.maximum(f,1e-9)); m=1-ss(-.010,.010,sd); d=np.clip(-sd,0,.42)/.42; h=.40*np.sqrt(np.clip(1-(1-d)**2,0,1))
    base=mix(rgb(cs[0]),rgb(cs[1]),ss(.1,.95,d))*(1+.10*noise(14,16))[...,None]; p=light(h,base,rgb(cs[2]),.12,.38,(.006 if free else .012)*(noise(15,5)+noise(16,12))*d**.5); col,al=over(col,al,p,m)
    return grains(col,m*ss(.1,.4,d),scatter(17,n,.44 if free else .36,(.035,.062),1.25,free(np.full((N,N),1.),.05) if free else None),'#8d4a86',18),al
# Meio-termo: mesma célula, com núcleo mais no alto para dar lugar ao rosto, cores vivas e um brilho leve
def face_free(sd,y,rx=.44,ry=.23): return np.minimum(sd,(np.hypot(X/rx,(Y-y)/ry)-1)*.25)
def vivo(col,al,m,gl=.30):
    g=np.exp(-(((X+.34)*.8+(Y+.60)*.6)**2/.055+((Y+.60)*.8-(X+.34)*.6)**2/.008)); return np.clip(col,0,1)+(g*gl*m)[...,None],al
def hemacia2():
    q=outline(3,.87,.012); m=edge(q); r=np.clip(q,0,1); h=.40*np.sqrt(np.clip(1-((r-.68)/.325)**2,0,1))*(r>.68)+(r<=.68)*(.40-.24*np.cos(r/.68*np.pi/2)**2)
    base=mix(rgb('#c40a2c'),rgb('#ff2f4c'),ss(.15,.75,r)); p=light(h,base,rgb('#ff9a90'),.2,.42,.003*noise(10,6)); return vivo(*over(*Z(),p,m),m)
def neutrofilo2():
    q,m,p=cell(21,.87,.024,'#dcc2ff','#c4a2fa',.006); col,al=over(*Z(),p,m); sd=blob([(-.47,-.14,.20),(-.20,-.45,.20),(.20,-.47,.20),(.48,-.16,.20),(-.35,-.31,.07),(0,-.49,.07),(.36,-.33,.07)],.03)
    col=grains(col,m,scatter(5,70,.76,(.022,.036),1.6,face_free(sd,.34)),'#a45be0',4); return vivo(nucleus(col,p,sd,'#5620c8','#8a4dff',31,.08),al,m)
def plaqueta2():
    col,al=plaqueta_(26,face_free,('#ffe27a','#ffc23a','#fff6c0')); return vivo(col,al,al,.12)
def linfocito2():
    col,al=villi(*Z(),8,.80,30,.13,.036,'#8fc4ff','#dcefff'); q,m,p=cell(41,.83,.014,'#9fd0ff','#69a8f5',.007); col,al=over(col,al,p,m); sd=blob([(.03,-.02,.585),(-.10,.06,.47)],.05); return vivo(nucleus(col,p,sd,'#1a45cf','#3f7dff',51,.06),al,m)
def eosinofilo2():
    q,m,p=cell(61,.87,.020,'#ffc07a','#ff9a45',.006); col,al=over(*Z(),p,m); sd=blob([(-.32,-.32,.255),(.32,-.32,.255),(0,-.29,.07),(.12,-.30,.06),(-.12,-.30,.06)],.03)
    col=grains(col,m,scatter(7,64,.78,(.062,.088),1.0,face_free(sd,.30)),'#ff5a14',6,(.95,1.15)); return vivo(nucleus(col,p,sd,'#7a1fb0','#b04be0',71,.08),al,m)
def monocito2():
    q=outline(83,.87,.055,(2,3,4,6)); m=edge(q); base=mix(rgb('#35cfae'),rgb('#6af0d0'),ss(.3,1,q)); p=light(dome(q,.6),base,rgb('#d6fff4'),.13,.44,.006*noise(85,8)*ss(0,.35,1-q)); col,al=over(*Z(),p,m)
    sd=np.maximum(blob([(-.44,.0,.20),(-.36,-.30,.25),(0,-.46,.25),(.36,-.30,.25),(.45,.0,.19)],.06),-(np.hypot(X/1.35,Y-.18)-.30)); return vivo(nucleus(col,p,sd,'#0a5a80','#1a9ac0',91,.08),al,m)
ALL=[hemacia,neutrofilo,plaqueta,linfocito,eosinofilo,monocito]; MEIO=[hemacia2,neutrofilo2,plaqueta2,linfocito2,eosinofilo2,monocito2]
def sat(c): g=c.mean(2,keepdims=True); return np.clip(g+(c-g)*1.18,0,1)
def draw(f):
    col,al=f(); col=np.clip(col,0,1)**.82 if f in ALL else sat(np.clip(col,0,1)**.94); oc=np.median(col[al>.9],axis=0)*.30; e=np.clip(nd.gaussian_filter(nd.grey_dilation(al,size=(9,9)),1.6)*1.1,0,1); a=np.maximum(al,e)
    o=np.dstack([np.clip(col,0,1)*al[...,None]+oc*(a-al)[...,None],a]); im=np.dstack([np.asarray(Image.fromarray(o[...,i].astype('float32')).resize((288,288),Image.LANCZOS)) for i in range(4)])
    im=np.clip(im+(im-nd.gaussian_filter(im,(1.1,1.1,0)))*.5*np.array([1,1,1,0]),0,1); im[...,:3]/=np.maximum(im[...,3:],1e-4); return Image.fromarray((np.clip(im,0,1)*255+.5).astype(np.uint8))

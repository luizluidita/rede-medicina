# Causadores das doenças da 2ª volta do Plantão de Três, em 3D de verdade (raio por raio numa forma matemática). Uso: python3 germes.py saida.webp
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
N=300
def rgb(h): return np.array([int(h[i:i+2],16) for i in (1,3,5)])/255
def nz(v): return v/np.linalg.norm(v,axis=-1,keepdims=True)
def rot(ax,ay,az):
    c,s=np.cos,np.sin
    X=np.array([[1,0,0],[0,c(ax),-s(ax)],[0,s(ax),c(ax)]]); Y=np.array([[c(ay),0,s(ay)],[0,1,0],[-s(ay),0,c(ay)]]); Z=np.array([[c(az),-s(az),0],[s(az),c(az),0],[0,0,1]]); return X@Y@Z
def sph(p,c,r): return np.linalg.norm(p-np.array(c),axis=-1)-r
def cap(p,a,b,r):
    a,b=np.array(a,float),np.array(b,float); d=b-a; t=np.clip(((p-a)@d)/(d@d),0,1); return np.linalg.norm(p-a-t[...,None]*d,axis=-1)-r
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def fib(n):
    i=np.arange(n)+.5; ph=np.arccos(1-2*i/n); th=np.pi*(1+5**.5)*i; return np.stack([np.cos(th)*np.sin(ph),np.sin(th)*np.sin(ph),np.cos(ph)],-1)
def bumps(p,f,s): # textura irregular
    q=p*f+s; return (np.sin(q[...,0]+1.7*np.sin(q[...,1]))*np.sin(q[...,1]*1.1+1.3*np.sin(q[...,2]))*np.sin(q[...,2]*.9+q[...,0]*.5))
L=nz(np.array([-.5,.75,.65])); K=nz(np.array([.8,-.5,.1])); HV=nz(L+np.array([0,0,1.]))
def render(sdf,R,zoom=1.0,steps=80): # sdf(p) -> [(distância, cor)]
    g=(np.arange(N)+.5)/N*2-1; X,Y=np.meshgrid(g,-g); o=np.stack([X/zoom,Y/zoom,np.full_like(X,2.2)],-1).reshape(-1,3); d=np.array([0,0,-1.]); t=np.zeros(len(o)); live=np.ones(len(o),bool); near=np.full(len(o),9.)
    f=lambda p:np.min(np.stack([a for a,_ in sdf(p@R)]),0)
    for _ in range(steps):
        i=np.where(live)[0]
        if not len(i): break
        q=f(o[i]+t[i,None]*d); near[i]=np.minimum(near[i],q); t[i]+=q*.8; live[i]=(q>.0015)&(t[i]<4.4)
    p=o+t[:,None]*d; hit=(near<.006)&(t<4.4); a=np.clip(1-(near-.002)/(1.5/N),0,1); a[hit]=1
    q=p[hit]; e=.004; n=nz(np.stack([f(q+np.eye(3)[k]*e)-f(q-np.eye(3)[k]*e) for k in range(3)],-1)); l=sdf(q@R); D=np.stack([x for x,_ in l]); C=np.stack([np.broadcast_to(rgb(c) if isinstance(c,str) else c,(len(q),3)) for _,c in l]); base=C[np.argmin(D,0),np.arange(len(q))]
    ao=np.clip(.35+.65*np.mean([f(q+n*h)/h for h in (.05,.12,.22)],0),.25,1); df=np.clip(n@L*.72+.28,0,1); fr=(1-np.clip(n[:,2],0,1))**2.4
    c=base*(.30+.92*df)[:,None]*ao[:,None]+(base*.55+.35)*(fr*.55*(.4+.6*df))[:,None]+np.array([.55,.65,1])*(np.clip(n@K,0,1)**2*.20)[:,None]+(np.clip(n@HV,0,1)**38*.34*ao)[:,None]
    im=np.zeros((N*N,4)); im[hit,:3]=np.clip(c,0,1); im[:,3]=np.where(hit,1,0); im=im.reshape(N,N,4)
    # borda: a cor de dentro vaza meio pixel, para não ficar serrilhada
    m=im[...,3]; bl=np.dstack([nd.gaussian_filter(im[...,k]*m,.8) for k in range(3)]); w=nd.gaussian_filter(m,.8); im[...,:3]=np.where(m[...,None]>0,im[...,:3],bl/np.maximum(w,1e-3)[...,None]); im[...,3]=np.clip(w*1.15,0,1); return im
def meningo(p): # Neisseria meningitidis: dois cocos em forma de grão de café, um de frente para o outro
    b=.010*bumps(p,17,.3); f=lambda s:np.maximum(np.linalg.norm((p-np.array([s*.33,0,0]))/np.array([.88,1.12,.98]),axis=-1)*.88-.40+b,-(s*p[:,0]-.035)); d=np.minimum(f(1),f(-1))
    pil=np.min([cap(p,v*.36*np.array([1.4,1.15,1])+np.array([np.sign(v[0])*.05,0,0]),v*.72*np.array([1.25,1.05,1]),.011) for v in fib(34) if abs(v[0])>.2],0); return [(d,'#e8568a'),(pil,'#ffb3cf')]
def adeno(p): # adenovírus: capa de 20 faces, com uma fibra em cada ponta
    g=(1+5**.5)/2; V=nz(np.array([[0,a,b*g] for a in(1,-1) for b in(1,-1)]+[[a,b*g,0] for a in(1,-1) for b in(1,-1)]+[[b*g,0,a] for a in(1,-1) for b in(1,-1)],float))
    F=[]
    for i in range(12):
        for j in range(i):
            for k in range(j):
                if V[i]@V[j]>.4 and V[j]@V[k]>.4 and V[i]@V[k]>.4: F.append(nz(V[i]+V[j]+V[k]))
    F=np.array(F); u=p@F.T; d=np.max(u,1)-.50; k=np.argmax(u,1); fn=F[k]; r=p-(u[np.arange(len(p)),k])[:,None]*fn; tx=nz(np.cross(fn,np.array([.3,.8,.5]))); ty=np.cross(fn,tx); a=np.sum(r*tx,1)*22; b=np.sum(r*ty,1)*22; cap_=np.cos(a)+np.cos(a*.5+b*.866)+np.cos(a*.5-b*.866); d=d-.009*np.clip(cap_/3+.3,0,1)
    fib_=np.min([cap(p,v*.55,v*.86,.017) for v in V],0); kn=np.min([sph(p,v*.88,.055) for v in V],0); pe=np.min([sph(p,v*.60,.075) for v in V],0); return [(d,'#7a5cff'),(pe,'#b39bff'),(fib_,'#ffd35c'),(kn,'#ffae2e')]
def corona(p): # SARS-CoV-2: envelope com espículas
    b=.012*bumps(p,15,1.1); d=np.linalg.norm(p,axis=-1)-.50+b; S=fib(46); st=np.min([cap(p,v*.48,v*.66,.020) for v in S],0); hd=np.full(len(p),9.)
    for v in S:
        t1=nz(np.cross(v,np.array([.2,.9,.4]))); t2=np.cross(v,t1)
        for q in range(3): hd=np.minimum(hd,sph(p,v*.70+(t1*np.cos(q*2.094)+t2*np.sin(q*2.094))*.036,.043))
    m=np.min([sph(p,v*.497,.022) for v in fib(120)],0); return [(d,'#6f8f8a'),(m,'#e7b45a'),(st,'#c22f3a'),(hd,'#ee4b4b')]
def cruzi(p): # Trypanosoma cruzi: corpo em C, membrana ondulante, flagelo livre e cinetoplasto grande
    n=26; p=p+np.array([.12,-.05,0]); d=np.full(len(p),9.); fl=np.full(len(p),9.); mem=np.full(len(p),9.); T=np.linspace(-2.45,.95,n); c=lambda t:np.array([.52*np.cos(t)-.02,.52*np.sin(t)+.12,.10*np.sin(t*1.7)]); pts=[c(t) for t in T]; w=[.012+.112*np.sin(np.pi*min(1,i/(n-1)*1.02))**.75 for i in range(n)]
    out=[pts[i]*np.array([1.0,1.0,1])+nz(pts[i]-np.array([-.02,.12,0]))*(w[i]+.045+.030*np.sin(i*1.35)) for i in range(n)]
    for i in range(n-1): d=smin(d,cap(p,pts[i],pts[i+1],(w[i]+w[i+1])/2),.03)
    for i in range(1,n-1): fl=np.minimum(fl,cap(p,out[i],out[i+1],.014)); mem=np.minimum(mem,np.min([cap(p,pts[i]+(out[i]-pts[i])*k,pts[i+1]+(out[i+1]-pts[i+1])*k,.010) for k in (.6,.8)],0))
    e=out[-1]; prev=e
    for i in range(1,12): q=e+np.array([-.058*i+.02*np.sin(i),.040*i*(1-i*.035)+.045*np.sin(i*1.1),0]); fl=np.minimum(fl,cap(p,prev,q,.013)); prev=q
    nu=sph(p,pts[13]+np.array([0,0,.075]),.082); ki=sph(p,pts[4]+np.array([0,0,.05]),.058); return [(d+.004*bumps(p,24,.7),'#8f6be0'),(mem,'#c9b2ff'),(fl,'#efe4ff'),(nu,'#4a1f96'),(ki,'#3b1478')]
def coli(p): # Escherichia coli: bastonete com fímbrias e flagelos
    d=cap(p,(-.34,0,0),(.34,0,0),.235)+.008*bumps(p,19,.2); g=np.random.default_rng(4); h=np.full(len(p),9.)
    for _ in range(80):
        x=g.uniform(-.5,.5); a=g.uniform(0,6.283); v=np.array([np.clip(x-.34,0,1)*3+np.clip(x+.34,-1,0)*3,np.cos(a),np.sin(a)]); v=v/np.linalg.norm(v); s=np.array([np.clip(x,-.34,.34),0,0]); h=np.minimum(h,cap(p,s+v*.22,s+v*.33,.0085))
    f=np.full(len(p),9.)
    for x0,y0,a,ph in [(-.50,.10,2.75,0),(-.55,-.05,3.25,1.5),(-.42,-.20,3.8,3),(-.30,.22,2.2,2)]:
        u=np.array([np.cos(a),np.sin(a)]); w=np.array([-u[1],u[0]]); pv=None
        for i in range(17): s=i*.034; q2=np.array([x0,y0])+u*s+w*.042*np.sin(s*17+ph)*min(1,i/4); q=np.array([q2[0],q2[1],.03*np.cos(s*17+ph)]); f=f if pv is None else np.minimum(f,cap(p,pv,q,.0125)); pv=q
    return [(d,'#4fae5a'),(h,'#a8e39b'),(f,'#e6f5b0')]
def staph(p): # Staphylococcus aureus: cocos dourados em cacho de uva
    g=np.random.default_rng(11); C=[np.zeros(3)]
    for _ in range(4000):
        if len(C)>=19: break
        q=C[g.integers(len(C))]+nz(g.standard_normal(3))*.335; q2=q*np.array([1,1,1.3])
        if np.linalg.norm(q2)<.66 and all(np.linalg.norm(q-c)>.325 for c in C): C.append(q)
    D=np.stack([sph(p,c,.182) for c in C]); return [(D.min(0)+.004*bumps(p,26,.4),np.stack([rgb('#f2b632'),rgb('#e39a1c'),rgb('#ffca52')])[np.argmin(D,0)%3])]
# ---------- Os outros 18 lugares ----------
def ico(): # as 12 pontas do icosaedro e os 60 giros que o deixam igual
    g=(1+5**.5)/2; V=nz(np.array([[0,a,b*g] for a in(1,-1) for b in(1,-1)]+[[a,b*g,0] for a in(1,-1) for b in(1,-1)]+[[b*g,0,a] for a in(1,-1) for b in(1,-1)],float))
    fr=lambda a,b:np.stack([a,nz(b-(a@b)*a),np.cross(a,nz(b-(a@b)*a))],1); P=[(i,j) for i in range(12) for j in range(12) if .4<V[i]@V[j]<.5]; A=fr(V[P[0][0]],V[P[0][1]]); return V,[fr(V[i],V[j])@A.T for i,j in P],P[0]
V12,ROT,(I0,J0)=ico(); K0=next(k for k in range(12) if .4<V12[k]@V12[I0]<.5 and .4<V12[k]@V12[J0]<.5)
def orb(a,b,c): # todos os pontos iguais a um ponto dado pela mistura das 3 pontas de uma face
    v=nz(a*V12[I0]+b*V12[J0]+c*V12[K0]); o=[]
    for r in ROT:
        q=r@v
        if all(np.linalg.norm(q-w)>.02 for w in o): o.append(q)
    return np.array(o)
def near_(p,S,r,k): return np.min([sph(p,v*k,r) for v in S],0)
def tube(p,P,W,k=.02):
    d=np.full(len(p),9.)
    for i in range(len(P)-1): d=smin(d,cap(p,P[i],P[i+1],(W[i]+W[i+1])/2),k)
    return d
def whip(p,a,u,n,st,amp,fr,ph,r): # flagelo ondulado que nasce em a, na direção u
    u=nz(np.array(u,float)); w=nz(np.cross(u,[0,0,1.])); P=[np.array(a)+u*i*st+w*amp*np.sin(i*fr+ph)*min(1,i/4)+np.array([0,0,.4*amp*np.cos(i*fr+ph)*min(1,i/4)]) for i in range(n)]; return np.min([cap(p,P[i],P[i+1],r) for i in range(n-1)],0)
def mutans(p): # Streptococcus mutans: cocos em corrente
    T=np.linspace(-1.05,1.05,8); C=[(t*.68,.24*np.sin(t*2.7),.10*np.cos(t*2)) for t in T]; D=np.stack([sph(p,c,.128+.012*(i%2)) for i,c in enumerate(C)]); d=D[0]
    for q in D[1:]: d=smin(d,q,.035)
    return [(d+.004*bumps(p,28,.4),np.stack([rgb('#f07a2c'),rgb('#ff9a48')])[np.argmin(D,0)%2])]
def pylori(p): # Helicobacter pylori: bastão em espiral com um tufo de flagelos numa ponta
    T=np.linspace(-1,1,20); P=[np.array([t*.46-.24,.13*np.sin(t*4.2),.12*np.cos(t*4.2)]) for t in T]; d=tube(p,P,[.135]*20)+.005*bumps(p,22,.5); f=np.min([whip(p,P[-1]+np.array([.07,y,0]),(1,a,0),12,.052,.045,.95,h,.0145) for y,a,h in [(.05,.75,0),(.03,.30,1.5),(-.02,-.05,3),(-.05,-.5,4.4)]],0); kn=np.min([sph(p,P[-1]+np.array([.07,y,0]),.026) for y in (.05,.0,-.05)],0); return [(d,'#2fa79b'),(f,'#c9f5e6'),(kn,'#c9f5e6')]
def hcv(p): # vírus da hepatite C: envelope com proteínas baixas, aos pares
    b=np.linalg.norm(p,axis=-1)-.54+.012*bumps(p,13,.6); S=fib(70); T=nz(np.cross(S,np.array([.3,.8,.52]))); return [(b,'#3f7bd9'),(near_(p,S+T*.075,.062,.585),'#ffd257'),(near_(p,S-T*.075,.055,.575),'#ff8f5a')]
def stones(p): # cálculos da vesícula: pedras facetadas
    o=[]
    for (c,r,sd,col) in [((-.27,-.12,.05),.40,3,'#c98a34'),((.34,-.24,.10),.34,8,'#a8652a'),((.10,.38,-.05),.30,5,'#e0b04e')]:
        n=nz(np.random.default_rng(sd).standard_normal((40,3)))*.3+fib(40)[np.random.default_rng(sd).permutation(40)]; n=nz(n)[:16]; q=p-np.array(c); d=np.maximum(np.max(q@n.T,1)-r*.86,np.linalg.norm(q,axis=-1)-r); o.append((d+.006*bumps(p,21,sd)+.001*bumps(p,47,sd),col))
    return o
def giardia(p): # Giardia: pera com dois núcleos, corpo mediano e 4 pares de flagelos
    q=p-np.array([0,.10,0]); t=np.clip((q[:,1]+.62)/1.08,0,1); w=.055+.35*np.sin(np.pi*np.clip(t,0,1)**.72*.62)**1.2; d=(np.linalg.norm(np.stack([q[:,0]/1.0,np.maximum(np.abs(q[:,1]+.08)-.36,0)*1.0,q[:,2]/.55],-1),axis=-1)-w)*.55
    ey=np.min([np.linalg.norm((p-np.array([s*.155,.22,.17]))/np.array([.8,1.15,.6]),axis=-1)*.6-.062 for s in(1,-1)],0); nu=np.min([sph(p,(s*.155,.22,.228),.036) for s in(1,-1)],0); mb=cap(p,(-.09,-.06,.17),(.09,-.02,.17),.030); ax=np.min([cap(p,(s*.028,.14,.175),(s*.020,-.42,.07),.012) for s in(1,-1)],0)
    f=np.min([whip(p,(s*x,y,.02),(s*a,b,0),n,.05,.035,.9,h,.0135) for s in(1,-1) for x,y,a,b,n,h in [(.27,.36,1,.75,9,0),(.30,.05,1,-.55,10,1.2),(.17,-.24,.75,-1,10,2.1),(.02,-.46,.16,-1,8,3)]],0); return [(d,'#58b77a'),(ey,'#d8f7c8'),(nu,'#1d5a3c'),(mb,'#2f7f55'),(ax,'#c4efc0'),(f,'#d6f5c6')]
def ameba(p): # Entamoeba histolytica: pseudópodes, núcleo com ponto no centro e hemácias engolidas
    d=np.linalg.norm(p*np.array([1,1.1,1.5]),axis=-1)*.75-.33
    for a,r,l in [(.35,.17,.60),(1.5,.13,.52),(2.5,.19,.58),(3.7,.12,.60),(4.6,.17,.52),(5.6,.12,.58)]: d=smin(d,cap(p,(0,0,0),(l*np.cos(a),l*np.sin(a),0),r),.16)
    d+=.010*bumps(p,11,.9); z=.26; nu=np.linalg.norm((p-np.array([-.14,.12,z-.01]))*np.array([1,1,1.7]),axis=-1)*.6-.105; do=sph(p,(-.14,.12,z+.16),.034); rc=[np.linalg.norm((p-np.array(c))*np.array([1,1,1.7]),axis=-1)*.6-.062 for c in [(.20,.20,z),(.26,-.08,z),(.02,-.22,z)]]; return [(d,'#8aa2c8'),(nu,'#5a4a9a'),(do,'#efe6ff'),(np.min(rc,0),'#e2414a')]
def rhino(p): # rinovírus: capa pequena, sem envelope, com platôs em estrela
    a,b,c=orb(1,.42,.16),orb(.75,.55,.12),orb(.52,.40,.40); return [(np.linalg.norm(p,axis=-1)-.50,'#8a3f86'),(near_(p,a,.135,.545),'#f2a33c'),(near_(p,b,.105,.52),'#e86aa8'),(near_(p,c,.125,.50),'#6f7fe0'),(near_(p,V12,.06,.63),'#ffe07a')]
def bk(p): # Mycobacterium tuberculosis: bastões finos e um pouco curvos, corados de vermelho
    o=[]
    for (x,y,z,a,l,c),col in zip([(-.12,.14,.10,.55,.52,.10),(.16,-.06,-.05,-.75,.56,-.12),(-.06,-.34,.06,.05,.46,.08),(.30,.42,-.08,.25,.34,.05)],['#e23a63','#c42a58','#ef5b7c','#d2335f']):
        u=np.array([np.cos(a),np.sin(a),0]); w=np.array([-u[1],u[0],0]); T=np.linspace(-1,1,9); P=[np.array([x,y,z])+u*t*l+w*c*(1-t*t) for t in T]; o.append((tube(p,P,[.080+.008*(i%2) for i in range(9)],.03)+.004*bumps(p,30,a),col))
    return o
def zoster(p): # vírus varicela-zóster: envelope irregular cheio de espículas curtas
    b=np.linalg.norm(p,axis=-1)-.55+.022*bumps(p,8,.8); S=fib(90); return [(b,'#c65a2a'),(np.min([cap(p,v*.53,v*.68,.016) for v in S],0),'#ffc46a'),(near_(p,S,.034,.685),'#ffe19a')]
def chik(p): # vírus chikungunya: 80 espículas de 3 pontas, em ordem de icosaedro
    o=np.full(len(p),9.)
    for v in np.concatenate([orb(1,1,1),orb(1,.36,.36)]):
        t1=nz(np.cross(v,np.array([.31,.77,.55]))); t2=np.cross(v,t1)
        for q in range(3): o=np.minimum(o,sph(p,v*.60+(t1*np.cos(q*2.094)+t2*np.sin(q*2.094))*.062,.058))
    return [(np.linalg.norm(p,axis=-1)-.545,'#256a8f'),(o,'#4fd0d8')]
def brucela(p): # Brucella: cocobacilos bem pequenos
    g=np.random.default_rng(5); C=[]
    for _ in range(6000):
        if len(C)>=13: break
        q=g.uniform(-.62,.62,3)*np.array([1,1,.45])
        if np.linalg.norm(q)<.66 and all(np.linalg.norm(q-c[0])>.285 for c in C): C.append((q,nz(g.standard_normal(3)*np.array([1,1,.4]))))
    D=np.stack([cap(p,c-u*.068,c+u*.068,.108) for c,u in C]); return [(D.min(0)+.004*bumps(p,26,.2),np.stack([rgb('#d94f8c'),rgb('#f07fae'),rgb('#b93a78')])[np.argmin(D,0)%3])]
def treponema(p): # Treponema pallidum: espiral fina e regular
    T=np.linspace(-1,1,110); P=np.array([[t*.80,.105*np.sin(t*26)+.10*np.sin(t*2.4),.105*np.cos(t*26)] for t in T]); W=.052*np.clip((1-np.abs(T))*9,.4,1); d=np.min([cap(p,P[i],P[i+1],(W[i]+W[i+1])/2) for i in range(109)],0); return [(d,'#9a6cf0')]
def malaria(p): # hemácia com o Plasmodium dentro (forma de anel) e os botões que ele faz na membrana
    r=np.linalg.norm(p[:,:2],axis=-1); h=.125+.115*np.exp(-((r-.42)/.20)**2); d=np.maximum(np.abs(p[:,2])-h,0); d=np.sqrt(np.maximum(r-.46,0)**2+d**2)-.12; d=d*.8; S=[]
    for i in range(30): a=i*2.4; q=.70*np.sqrt((i+.5)/30); S.append((q*np.cos(a),q*np.sin(a),.02+.125+.12+.115*np.exp(-((q-.42)/.20)**2)-(.17 if q>.60 else 0)))
    kn=np.min([sph(p,s,.026) for s in S],0); c=np.array([.10,.06]); u=p-np.array([.06,.05,.30]); ring=np.sqrt((np.linalg.norm(u[:,:2],axis=-1)-.20)**2+(u[:,2]*.9)**2)-.040; dot=sph(p,(.06+.15,.05+.15,.33),.078); return [(d,'#d8403f'),(kn,'#f4807a'),(ring,'#5b3fd0'),(dot,'#3a1f9e')]
def asperg(p): # Aspergillus fumigatus: haste, vesícula, fiálides e correntes de esporos
    v=np.array([0,-.02,0]); st=smin(cap(p,(0,-.90,0),(0,-.25,0),.060),sph(p,v,.215),.14); S=[q for q in fib(64) if q[1]>-.12]; ph=np.full(len(p),9.); co=np.full(len(p),9.); ce=np.full(len(p),9.)
    for q in S:
        ph=np.minimum(ph,cap(p,v+q*.21,v+q*.33,.030)); u=nz(q+np.array([0,.35,0]))
        for i in range(5):
            s=sph(p,v+q*.37+u*i*.092,.050)
            if i%2: co=np.minimum(co,s)
            else: ce=np.minimum(ce,s)
    return [(st,'#cfe3c4'),(ph,'#8fc0a0'),(co,'#2f8f86'),(ce,'#45aca0')]
def dengue(p): # vírus da dengue: casca lisa de 90 pares de proteína E deitados
    o=[]; A=nz(V12[I0]+V12[J0]); B=nz(V12[I0]*.80+V12[J0]*.40+V12[K0]*.30); ta=nz(V12[J0]-V12[I0]); tb=nz(np.cross(B,nz(V12[I0]+V12[J0]+V12[K0]*1.3)))
    for (v,t),col in zip([(A,np.cross(A,ta)),(B,tb)],['#e8b53a','#3f9c6a']):
        L=[(r@v,r@t) for r in ROT]; o.append((np.min([np.minimum(cap(p,a*.60-b*.15,a*.60+b*.15,.066),sph(p,a*.645,.045)) for a,b in L],0),col))
    return [(np.linalg.norm(p,axis=-1)-.565,'#2a5a78')]+o
def ebv(p): # vírus Epstein-Barr, cortado: envelope com espículas, tegumento e capsídeo de 20 faces
    r=np.linalg.norm(p,axis=-1); n=nz(np.array([.25,.30,1.])); cut=p@n-.10; b=.012*bumps(p,10,.4); sh=np.maximum(np.maximum(r-.62+b,.55-r-b),cut); S=[v for v in fib(80) if v@n<.10]; sp=np.min([cap(p,v*.61,v*.74,.016) for v in S],0); kn=near_(p,S,.032,.745); te=np.maximum(np.maximum(r-.56,.40-r),cut+.05)
    F=nz(np.array([V12[i]+V12[j]+V12[k] for i in range(12) for j in range(i) for k in range(j) if V12[i]@V12[j]>.4 and V12[j]@V12[k]>.4 and V12[i]@V12[k]>.4])); ca=np.max(p@F.T,1)-.315; nb=near_(p,np.concatenate([V12,orb(1,1,0),orb(1,.45,0),orb(1,.5,.5)]),.050,.345); return [(sh,'#e0588f'),(te,'#f7b7c9'),(sp,'#ffd38a'),(kn,'#ffe9b0'),(ca,'#3f56c8'),(nb,'#7f95ff')]
def lombriga(p): # Ascaris lumbricoides: verme comprido e enrolado, afinado nas pontas
    T=np.linspace(0,1,46); P=[]
    for t in T: a=t*10.2+.5; r=.60-.40*t+.05*np.sin(t*9); P.append(np.array([r*np.cos(a),r*np.sin(a)*.95,.20*np.sin(t*7.5)+.10*t]))
    W=.105*np.clip(np.minimum(T*7+.22,(1-T)*7+.22),0,1); D=np.stack([cap(p,P[i],P[i+1],(W[i]+W[i+1])/2) for i in range(45)]); k=np.argmin(D,0); return [(D.min(0),np.where((k%2)[:,None]==0,rgb('#f2b8a0'),rgb('#e9a48c')))]
def leish(p): # Leishmania dentro da célula (amastigotas): ovais com núcleo e cinetoplasto em bastão
    b=np.full(len(p),9.); nu=b.copy(); ki=b.copy()
    for x,y,z,a in [(-.36,.26,0,.5),(.24,.38,-.05,-.7),(.02,-.06,.14,1.3),(-.40,-.34,0,-.3),(.40,-.22,0,.9)]:
        u=np.array([np.cos(a),np.sin(a),0]); w=np.array([-u[1],u[0],0]); q=p-np.array([x,y,z]); X=q@u; Y=q@w; b=np.minimum(b,np.linalg.norm(np.stack([X,Y*1.38,q[:,2]*1.5],-1),axis=-1)*.72-.21); nu=np.minimum(nu,np.linalg.norm(np.stack([X+.09,Y,(q[:,2]-.185)*1.3],-1),axis=-1)*.8-.070); c=np.array([x,y,z+.195]); ki=np.minimum(ki,cap(p,c+u*.13-w*.055,c+u*.13+w*.055,.027))
    return [(b+.004*bumps(p,20,.5),'#e4a0c8'),(nu,'#7a2f9e'),(ki,'#4a1478')]
ALL=[(meningo,rot(.35,-.35,.5),.98),(adeno,rot(.35,.3,.12),1.0),(corona,rot(.2,.3,0),1.18),(cruzi,rot(.15,-.15,0),1.1),(coli,rot(.1,-.35,.35),1.0),(staph,rot(.3,.2,0),1.12),
  (mutans,rot(.2,.2,.35),1.12),(pylori,rot(.1,.1,.45),.96),(hcv,rot(.2,.3,0),1.22),(stones,rot(.15,.1,0),1.12),(giardia,rot(.1,-.2,.12),1.12),(ameba,rot(.1,.1,0),1.1),
  (rhino,rot(.4,.3,.2),1.22),(bk,rot(.1,.2,0),1.12),(zoster,rot(.2,.2,0),1.18),(chik,rot(.3,.25,.1),1.28),(brucela,rot(.1,.1,0),1.15),(treponema,rot(.1,.25,.55),1.08),
  (malaria,rot(.5,-.3,0),1.28),(asperg,rot(.05,.1,-.12),1.02),(dengue,rot(.3,.2,.1),1.22),(ebv,rot(.1,-.1,0),1.12),(lombriga,rot(.35,.1,0),1.18),(leish,rot(.1,.05,0),1.1)]
def one(i): f,r,z=ALL[i]; return (render(f,r,z)*255).astype('uint8')
if __name__=='__main__':
    from multiprocessing import Pool
    with Pool(4) as pool: L=pool.starmap(one,[(i,) for i in range(len(ALL))],1)
    o=Image.new('RGBA',(N*len(ALL),N))
    for i,q in enumerate(L): o.paste(Image.fromarray(q,'RGBA'),(i*N,0))
    o.save(sys.argv[1],quality=88,method=6) if sys.argv[1].endswith('webp') else o.save(sys.argv[1])

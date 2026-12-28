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
ALL=[(meningo,rot(.35,-.35,.5),.98),(adeno,rot(.35,.3,.12),1.0),(corona,rot(.2,.3,0),1.18),(cruzi,rot(.15,-.15,0),1.1),(coli,rot(.1,-.35,.35),1.0),(staph,rot(.3,.2,0),1.12)]
if __name__=='__main__':
    o=Image.new('RGBA',(N*6,N))
    for i,(f,r,z) in enumerate(ALL): o.paste(Image.fromarray((render(f,r,z)*255).astype('uint8'),'RGBA'),(i*N,0))
    o.save(sys.argv[1],quality=88,method=6) if sys.argv[1].endswith('webp') else o.save(sys.argv[1])

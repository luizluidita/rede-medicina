# Gera trinca-pecas.webp: cada camada de spec.py vira um volume iluminado. Uso, nesta pasta: mkdir -p out && python3 render.py (precisa de numpy, scipy, pillow e playwright)
import json,subprocess,sys,numpy as np
from multiprocessing import Pool
from PIL import Image
from scipy import ndimage as nd, sparse as sp
from scipy.sparse.linalg import spsolve
from spec import S
import celulas,orgaos
N=384
def load(k,ch=3): return np.asarray(Image.open(f'out/{k}.png').convert('RGBA'),float)/255
def face(d):
    o=''; w=d.get('white')
    def eye(x,y): return f'<circle cx="{x}" cy="{y}" r="{2.6 if w else 3.5}" fill="{"#fff" if w else "#1a0f30"}"/>'+('' if w else f'<circle cx="{x+1.1}" cy="{y-1.3}" r="1.35" fill="#fff"/><circle cx="{x-1.2}" cy="{y+1.4}" r=".7" fill="#fff" opacity=".7"/>')
    if d.get('eyes'):
        for x,y in d['eyes']: o+=eye(x-1 if w else x,y-1.5 if w else y)
        if d.get('mouth'): x,y=d['mouth']; o+=f'<path d="M{x-3.4} {y}q3.4 3.8 6.8 0" fill="none" stroke="#dcebff" stroke-width="2" stroke-linecap="round"/>'
    elif d['face'] is False: o=''
    elif d['face']:
        x,y,_=d['face']; o=eye(x-6.6,y)+eye(x+6.6,y)+f'<path d="M{x-3.2} {y+3.6}q3.2 5.6 6.4 0z" fill="#5c0f2c" stroke="#1a0f30" stroke-width="1.3" stroke-linejoin="round"/>'+f'<ellipse cx="{x-11.5}" cy="{y+4}" rx="2.6" ry="1.7" fill="#ff5a8a" opacity=".5"/><ellipse cx="{x+11.500}" cy="{y+4}" rx="2.6" ry="1.7" fill="#ff5a8a" opacity=".5"/>'
    else: o='<circle cx="37" cy="26" r="3.6" fill="#fff"/><circle cx="28" cy="37" r="1.8" fill="#fff" opacity=".7"/>'
    return o
def inflate(m):
    # altura = raiz da solução de Poisson dentro da forma: sobe redonda das bordas para o meio
    f=2; s=m[::f,::f]>.5; idx=-np.ones(s.shape,int); n=s.sum(); idx[s]=np.arange(n); ys,xs=np.nonzero(s); r=[];c=[]
    for dy,dx in ((0,1),(1,0),(0,-1),(-1,0)):
        q=idx[np.clip(ys+dy,0,s.shape[0]-1),np.clip(xs+dx,0,s.shape[1]-1)]; k=q>=0; r.append(np.arange(n)[k]); c.append(q[k])
    r=np.concatenate(r); c=np.concatenate(c); A=sp.csc_matrix((-np.ones(len(r)),(r,c)),(n,n))+4*sp.eye(n,format='csc')
    u=np.zeros(s.shape); u[s]=spsolve(A,np.ones(n)); h=np.sqrt(np.maximum(u,0)*2)
    return nd.gaussian_filter(nd.zoom(h,f,order=1),1.6)*f
def rgb(h): return np.array([int(h[i:i+2],16) for i in (1,3,5)])/255
def norm(v): return v/np.linalg.norm(v)
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
L=norm(np.array([-.5,-.75,.75])); H=norm(L+np.array([0,0,1])); L2=norm(np.array([.7,.55,.35]))
def piece(k):
    d=S[k]; col=np.zeros((N,N,3)); al=np.zeros((N,N))
    for i,(_,c,puff,g,o) in enumerate(d['l']):
        m=load(f'{k}_{i}')[...,3]; h=inflate(m); R=h.max(); h=h*(46/max(R,46))*puff*1.25
        if o.get('dish'): yy,xx=np.mgrid[0:N,0:N]; rr=np.hypot(xx-192,yy-192)/158; h=60*np.sqrt(np.clip(1-((rr-.72)/.29)**2,0,1))*(rr>.72)+(rr<=.72)*(60-34*np.cos(np.clip(rr/.72,0,1)*np.pi/2)**2*1.0)
        if g:
            gm=load(f'{k}_g{i}')[...,3]; h=h-nd.gaussian_filter(gm,2.6)*13*o.get('gd',1)
        h=nd.gaussian_filter(h,1.2); gy,gx=np.gradient(h); nz=1/np.sqrt(gx*gx+gy*gy+1); n=np.dstack([-gx*nz,-gy*nz,nz])
        base=rgb(c); dif=np.clip(n@L*.62+.38,0,1); lum=base.mean()
        dark=np.clip(base**1.7*.52+np.array([.05,0,.10])*.7,0,1); lite=base+(1-base)*.42
        t=dif[...,None]; p=np.where(t<.62,dark+(base-dark)*ss(.12,.62,t),base+(lite-base)*ss(.62,1,t))
        if g: p*=1-.42*np.clip(nd.gaussian_filter(gm,2.2),0,1)[...,None]
        gl=o.get('gl',1)
        # luz que atravessa embaixo, contorno claro e brilho de estúdio
        p+=(base*.55+.12)*(np.clip(n@L2,0,1)**2.4*.75)[...,None]
        fres=(1-nz)**3; p=p*(1-.25*fres[...,None])
        sp1=np.clip(n@H,0,1)**70; wx=n[...,0]; wy=n[...,1]
        win=ss(-.80,-.62,wy)*(1-ss(-.40,-.26,wy))*ss(-.62,-.44,wx)*(1-ss(.02,.20,wx))
        p+=((sp1*.85+win*.50)*gl)[...,None]
        p=np.clip(p,0,1)
        # sombra desta camada sobre as de trás
        if i: s=nd.shift(nd.gaussian_filter(m,7),(6,3))*o.get('sh',.75)*.62; col*=(1-s*(1-m))[...,None]
        col=col*(1-m[...,None])+p*m[...,None]; al=np.maximum(al,m)
    f=load(k+'_f'); col=col*(1-f[...,3:])+f[...,:3]*f[...,3:]
    # contorno fino e escuro, da cor da peça, para separar do tabuleiro
    e=np.clip(nd.gaussian_filter(nd.grey_dilation(al,size=(7,7)),1.2)*1.15,0,1); oc=rgb(d['l'][-1][1] if k not in('20','23','25','05','31','33','34','35','40','41','42','45','50','51','52','53','54') else d['l'][0][1])**1.6*.30
    a=np.maximum(al,e); out=np.dstack([(col*al[...,None]+oc*(a-al)[...,None])/np.maximum(a,1e-4)[...,None],a])
    out[...,:3]*=out[...,3:]; im=np.dstack([np.asarray(Image.fromarray(out[...,q].astype('float32')).resize((288,288),Image.LANCZOS)) for q in range(4)]); im=np.clip(im+(im-nd.gaussian_filter(im,(1.1,1.1,0)))*.55*np.array([1,1,1,0]),0,1); im[...,:3]/=np.maximum(im[...,3:],1e-4)
    return k,(np.clip(im,0,1)*255+.5).astype(np.uint8)
if __name__=='__main__':
    j={}
    for k,d in S.items():
        j[k+'_f']=face(d)
        for i,(m,_,_,g,_) in enumerate(d['l']):
            j[f'{k}_{i}']=m
            if g: j[f'{k}_g{i}']=g
    json.dump(j,open('m.json','w')); subprocess.run(['node','mask.js'],check=True)
    sh=Image.new('RGBA',(288*6,288*6)); serio='--antigo' not in sys.argv # o jogo usa o estilo sério; --antigo refaz o desenho brilhante, com rostinho
    with Pool(4) as p:
        if serio:
            for k,i in enumerate(p.map(orgaos.draw,orgaos.CORPO+orgaos.DIGE+orgaos.ESQ,1)+p.map(celulas.draw,celulas.ALL,1)+p.map(orgaos.draw,orgaos.OBS+orgaos.AJU,1)): sh.paste(i,(k%6*288,k//6*288))
        else:
            for k,a in p.imap_unordered(piece,S): sh.paste(Image.fromarray(a),(int(k[1])*288,int(k[0])*288))
    sh.save('pecas.png'); sh.save('pecas.webp',quality=84,method=6)
    bg=Image.new('RGBA',sh.size,'#2c2350'); bg.alpha_composite(sh); bg.convert('RGB').save('ver.png')

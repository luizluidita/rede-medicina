# Marcos do mapa: 24 partes do corpo, uma por fase, em tamanho grande (mesmo desenho das peças; o rim só existe aqui)
import sys,numpy as np
from multiprocessing import Pool
from PIL import Image
from scipy import ndimage as nd
import orgaos as O
from orgaos import *
def rim():
    o=Obj(); o.add(tube([(-.30,.05,.085),(-.52,.12,.08),(-.60,.42,.07),(-.56,.92,.06)],-.10),'#e8c98a','#c79a55',11,gloss=.2)
    o.add(tube([(-.22,-.10,.075),(-.55,-.16,.075),(-.95,-.14,.08)],-.04),'#e0454a','#a51f2c',12,gloss=.25); o.add(tube([(-.22,.03,.085),(-.55,.02,.085),(-.95,.05,.09)],-.08),'#5b80cf','#31508f',13,gloss=.25)
    p=[(.05,-.82),(.42,-.74),(.66,-.38),(.70,.05),(.60,.48),(.32,.80),(-.02,.80),(-.22,.58),(-.18,.30),(-.04,.10),(-.05,-.10),(-.20,-.28),(-.27,-.55),(-.14,-.76)]
    h=poly(p,.95); o.add(h,'#b8503f','#7d2a26',14,rough=.007,gloss=.24,mott=.8); o.vein([[(.02,-.05),(.22,-.22),(.34,-.44)],[(.02,.05),(.24,.12),(.44,.10)],[(.0,.14),(.18,.34),(.28,.56)]],.022,'#8d2a2c',.35,.7); return o
import celulas as Cc
R=[[cerebro,olho,pulmao,coracao,rim,osso],[dente,estomago,figado,pancreas,delgado,grosso],[cranio,vertebra,costelas,mao,quadril,femur],Cc.ALL]
Z=400 # px de cada marco; na tela ele aparece com uns 150
def small(a,z=Z): # a: 640 px com cor e alfa -> tamanho final, com um pouco de nitidez
    o=np.dstack([a[0]*a[1][...,None],a[1]]); im=np.dstack([np.asarray(Image.fromarray(o[...,i].astype('float32')).resize((z,z),Image.LANCZOS)) for i in range(4)]); al=np.clip(im[...,3:],0,1); c=np.clip(im[...,:3]/np.maximum(al,1e-3),0,1); c=np.clip(c+(c-nd.gaussian_filter(c,(1.2,1.2,0)))*.5,0,1); return (np.dstack([c,al])*255+.5).astype(np.uint8)
def go(a):
    w,k=a; r=R[w][k](); r=r.out() if isinstance(r,Obj) else r; return a,small((np.clip(r[0],0,1),np.clip(r[1],0,1)))
if __name__=='__main__':
    sh=[Image.new('RGBA',(3*Z,2*Z)) for _ in range(4)]
    with Pool(4) as p:
        for (w,k),im in p.imap_unordered(go,[(w,k) for w in range(4) for k in range(6)]): sh[w].paste(Image.fromarray(im),(k%3*Z,k//3*Z))
    v=Image.new('RGB',(4*620,420),'#5a2040')
    for w,s in enumerate(sh): s.save(f'marcos{w}.webp',quality=84,method=5); t=s.resize((600,400)); v.paste(t,(w*620+10,10),t)
    v.save('vm.jpg')

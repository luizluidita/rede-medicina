# Música de fundo do Plantão de Três: 4 trechos que se repetem sem emenda (8 compassos), música tocada por código + gravações reais.
# Uso: python3 musica.py PASTA_DAS_GRAVACOES. Fontes e licenças: FONTES.md
import sys,subprocess,numpy as np,soundfile as sf
from scipy.signal import butter,sosfiltfilt,resample_poly,fftconvolve
P=sys.argv[1]+'/'; R=32000; rg=np.random.default_rng(5)
def bp(x,a,b,r=R): return sosfiltfilt(butter(2,[a,b],'band',fs=r,output='sos'),x)
def lp(x,f): return sosfiltfilt(butter(2,f,fs=R,output='sos'),x)
def load(f,a=0,b=None,lo=60,hi=9000):
    x,r=sf.read(P+f); x=x if x.ndim==1 else x.mean(1); x=x[int(a*r):int(b*r) if b else None]; g=np.gcd(R,r); x=resample_poly(x,R//g,r//g); x=bp(x,lo,hi); n=min(len(x)//6,1200); w=np.ones(len(x)); w[:n]=np.linspace(0,1,n); w[-n:]=np.linspace(1,0,n); x=x*w; return x/np.abs(x).max()
hz=lambda m: 440*2**((m-69)/12)
class Mix:
    def __init__(s,bpm,bars=8): s.b=60/bpm; s.n=int(round(bars*4*s.b*R)); s.d=np.zeros((s.n,2)); s.w=np.zeros((s.n,2))
    def put(s,x,t,v=1.,pan=0.,wet=.25): # t em tempos; o que passa do fim volta ao começo, por isso não há emenda
        i=(int(t*s.b*R)+np.arange(len(x)))%s.n; st=np.c_[x*np.sqrt((1-pan)/2),x*np.sqrt((1+pan)/2)]*v; np.add.at(s.d,i,st); np.add.at(s.w,i,st*wet)
    def out(s,f,room=1.6):
        k=int(room*R); ir=rg.standard_normal((k,2))*np.exp(-np.arange(k)/R*4.2)[:,None]; ir=np.c_[lp(ir[:,0],4200),lp(ir[:,1],4200)]; ir/=np.sqrt((ir**2).sum(0)); F=np.fft
        w=np.c_[tuple(F.irfft(F.rfft(s.w[:,c])*F.rfft(ir[:,c],s.n),s.n) for c in (0,1))]; y=s.d+w; y=y/np.sqrt((y**2).mean())*.13; y=np.tanh(y*1.25)/1.25; y*=.80/max(.8,np.abs(y).max())
        pre=int(.25*R); z=np.r_[y[-pre:],y,y[:pre]]; sf.write('/tmp/m.wav',z,R); subprocess.run(['ffmpeg','-y','-loglevel','error','-i','/tmp/m.wav','-c:a','libmp3lame','-b:a','72k',f],check=True); print(f,round(s.n/R,3),'s')
def note(m,d,kind='pad'): # d em segundos
    n=int(d*R); t=np.arange(n)/R; f=hz(m)
    if kind=='pad': e=np.minimum(1,t/.7)*np.minimum(1,(d-t)/1.1).clip(0); x=sum(np.sin(2*np.pi*f*k*(1+q)*t+k)*a for k,a in ((1,1),(2,.35),(3,.14),(4,.05)) for q in (-.0016,.0016)); return x*e*.3
    if kind=='ep': return (np.sin(2*np.pi*f*t+1.1*np.exp(-t*5)*np.sin(2*np.pi*f*t))+.25*np.sin(2*np.pi*f*4*t)*np.exp(-t*14))*np.exp(-t*2.6)*np.minimum(1,t/.004)
    if kind=='mar': return (np.sin(2*np.pi*f*t)*np.exp(-t*6)+.4*np.sin(2*np.pi*f*3.93*t)*np.exp(-t*22)+.12*np.sin(2*np.pi*f*9.2*t)*np.exp(-t*50))*np.minimum(1,t/.0015)
    if kind=='xil': return (np.sin(2*np.pi*f*t)*np.exp(-t*11)+.6*np.sin(2*np.pi*f*3*t)*np.exp(-t*26)+.2*rg.standard_normal(n)*np.exp(-t*260))*np.minimum(1,t/.001)
    if kind=='bass': return np.tanh(1.6*(np.sin(2*np.pi*f*t)+.5*np.sin(4*np.pi*f*t)+.2*np.sin(6*np.pi*f*t)))*np.exp(-t*2.2)*np.minimum(1,t/.01)*np.minimum(1,(d-t)/.05).clip(0)
    if kind=='pluck': return sum(np.sin(2*np.pi*f*k*t)*np.exp(-t*(3+k*2.2))/k for k in range(1,7))*np.minimum(1,t/.002)
def beat(f,i=0): # um batimento real (do S1 até pouco depois do S2), com harmônicos para aparecer no alto-falante do celular
    l=[(float(a),float(b),c) for a,b,c in (q.split() for q in open(P+f+'.tsv'))]; s=[k for k,q in enumerate(l) if q[2]=='1' and k+3<len(l)]; k=s[i%len(s)]; a=max(0,l[k][0]-.03); return a,l[k+2][1]+.06
def heart(f,i,hi=700): a,b=beat(f,i); x=load(f+'.wav',a,b,35,hi); y=bp(np.tanh(4*x),140,1100); return x*.8+y/np.abs(y).max()*.55
def chords(m,C,kind='pad',v=.16,oct=0):
    for i,c in enumerate(C):
        for j,q in enumerate(c): m.put(note(q+oct,4*m.b+1.,kind),i*4,v,(j-1.5)*.28,.5)
def corpo(): # 75 bpm: coração de verdade marca o tempo, respiração de verdade a cada 2 compassos
    m=Mix(75); C=[(57,60,64,71),(53,57,60,67),(48,55,60,64),(55,59,62,66)]*2; chords(m,C)
    for t in range(32): m.put(heart('c_49568_MV',3+t%7),t,.95 if t%4==0 else .72,0,.08)
    for i,c in enumerate(C):
        m.put(note(c[0]-12,1.5),i*4,.0); m.put(note(c[0]-12,1.1,'bass'),i*4,.22); m.put(note(c[0]-12,.7,'bass'),i*4+2.5,.15)
        for j,q in enumerate((0,2,1,3,2,1)): m.put(note(c[q]+12,1.4,'ep'),i*4+j*.5+.5,.17,-.3+.12*j,.6)
    for t,q in ((2,76),(3,74),(4,72),(10,71),(11,72),(12,74),(18,79),(19,76),(20,72),(26,74),(27,71)): m.put(note(q,2,'ep'),t+.0,.22,.15,.7)
    br=load('4-207116-A-23.wav',.45,4.9,150,6500)
    for t in (4,12,20,28): m.put(br,t,.30,.3 if t%8 else -.3,.3)
    return m
def digest(): # 96 bpm: pizzicato brincalhão, com goles e borbulhos de verdade
    m=Mix(96); C=[(60,64,67,69),(57,60,64,67),(62,65,69,72),(55,59,62,65)]*2; chords(m,C,'pad',.08)
    for i,c in enumerate(C):
        for t,q in ((0,c[0]-24),(1.5,c[0]-17),(2,c[0]-24),(3.5,c[0]-15)): m.put(note(q+12,.5,'pluck'),i*4+t,.32,0,.15)
        for t,q in ((1,1),(1.5,2),(2.5,3),(3,1)): m.put(note(c[q]+12,.5,'pluck'),i*4+t,.17,.35,.4)
    for t,q in ((0,76),(.5,79),(1.5,76),(2,74),(3,72),(8,74),(8.5,77),(9.5,74),(10,72),(11,69),(16,76),(16.5,79),(17.5,84),(18,81),(19,79),(24,77),(24.5,74),(25.5,71),(26,74),(27,72)): m.put(note(q,1,'mar'),t,.27,-.2,.45)
    A=[load('2-122763-A-29.wav',.6,2.0,90,3500),load('2-122763-A-29.wav',3.1,4.4,90,3500),load('2-122763-B-29.wav',.7,1.7,90,3500),load('2-122763-B-29.wav',2.0,3.1,90,3500)]; G=[load('5-243635-A-29.wav',.8,1.4,80,3500),load('3-145387-A-29.wav',1.6,2.3,80,3500),load('1-87565-A-29.wav',.9,1.5,80,3500)]
    for k,t in enumerate((3,7.5,13,15.5,19.5,23,29,31)): m.put(A[k%4],t,.55,(-1)**k*.4,.3)
    for k,t in enumerate((5.5,14,21.5,30)): m.put(G[k%3],t,.42,(-1)**k*-.2,.25)
    w=load('4-188293-A-15.wav',.2,.7,200,5000)
    for t in (1,9,12,17,25,28): m.put(w,t,.16,.5,.5)
    return m
def ossos(): # 88 bpm: xilofone, com passos em madeira e estalos de verdade
    m=Mix(88); C=[(50,57,62,65),(46,53,58,65),(55,58,62,67),(57,61,64,67)]*2; chords(m,C,'pad',.10)
    for i,c in enumerate(C):
        m.put(note(c[0]-12,.9,'bass'),i*4,.22); m.put(note(c[0]-12,.5,'bass'),i*4+2,.16)
        for j,q in enumerate((0,1,2,3,2,1,2,3)): m.put(note(c[q]+12,.5,'xil'),i*4+j*.5,.20 if j%2 else .27,.4 if j%2 else -.4,.35)
    for t,q in ((0,81),(.75,77),(1.5,74),(3,76),(4,77),(5.5,74),(8,79),(8.75,82),(9.5,79),(11,77),(12,76),(13.5,73),(16,81),(16.75,86),(17.5,81),(19,79),(20,77),(21.5,74),(24,79),(25,77),(26,76),(28,73),(29,74)): m.put(note(q,.8,'xil'),t,.27,.1,.55)
    f=load('1-223162-A-25.wav',0,.45,70,6000); g=load('4-198962-A-25.wav',2.45,3.0,70,6000); k=[load('2-123712-A-33.wav',a,a+.35,300,8000) for a in (.1,.32,3.5)]
    for t in range(32): m.put(f if t%2==0 else g,t,.42 if t%2==0 else .30,-.25 if t%2 else .25,.2)
    for j,t in enumerate((3.5,7.25,11.5,15.5,19.5,23.25,27.5,31.5)): m.put(k[j%3],t,.13,(-1)**j*.5,.4)
    return m
def sangue(): # 80 bpm: o sopro do sangue passando pela valva, gravado de verdade, e água correndo ao fundo
    m=Mix(80); C=[(52,59,64,67),(48,55,60,67),(55,59,62,69),(50,57,62,66)]*2; chords(m,C,'pad',.17)
    for t in range(32): m.put(heart('c_50229_PV',4+t%9,1200),t,.8 if t%2==0 else .6,-.1 if t%2 else .1,.18)
    for i,c in enumerate(C):
        m.put(note(c[0]-12,2.,'bass'),i*4,.20)
        for j,q in enumerate((0,1,2,3,2,3,1,2)): m.put(note(c[q]+12,.9,'mar'),i*4+j*.5,.13,np.sin(j*.8)*.6,.6)
    for t,q in ((0,79),(2,78),(3,74),(4,76),(8,74),(10,71),(11,74),(12,69),(16,79),(18,83),(19,81),(20,79),(24,78),(26,74),(27,76)): m.put(note(q,2.4,'ep'),t,.20,.1,.7)
    w=lp(load('4-182839-A-17.wav',1.2,4.9,120,2500),1500); 
    for t in range(0,32,4): m.put(w*np.sin(np.linspace(0,np.pi,len(w))),t,.34,(-1)**(t//4)*.4,.3)
    return m
for i,f in enumerate((corpo,digest,ossos,sangue)):
  if len(sys.argv)<3 or str(i) in sys.argv[2:]: f().out(f'trinca-som{i}.mp3')

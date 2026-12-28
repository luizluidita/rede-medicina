# Música de fundo do Plantão de Três: 4 temas que se repetem sem emenda (16 compassos, A A' B A''), no espírito dos jogos de plataforma antigos.
# Melodias próprias, tocadas por código, e gravações reais do corpo marcando o ritmo.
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
    def __init__(s,bpm,bars=16): s.b=60/bpm; s.n=int(round(bars*4*s.b*R)); s.d=np.zeros((s.n,2)); s.w=np.zeros((s.n,2))
    def put(s,x,t,v=1.,pan=0.,wet=.25): # t em tempos; o que passa do fim volta ao começo, por isso não há emenda
        i=(int(t*s.b*R)+np.arange(len(x)))%s.n; st=np.c_[x*np.sqrt((1-pan)/2),x*np.sqrt((1+pan)/2)]*v; np.add.at(s.d,i,st); np.add.at(s.w,i,st*wet)
    def out(s,f,room=1.6):
        k=int(room*R); ir=rg.standard_normal((k,2))*np.exp(-np.arange(k)/R*4.2)[:,None]; ir=np.c_[lp(ir[:,0],4200),lp(ir[:,1],4200)]; ir/=np.sqrt((ir**2).sum(0)); F=np.fft
        w=np.c_[tuple(F.irfft(F.rfft(s.w[:,c])*F.rfft(ir[:,c],s.n),s.n) for c in (0,1))]; y=s.d+w; y=y/np.sqrt((y**2).mean())*.13; y=np.tanh(y*1.25)/1.25; y*=.80/max(.8,np.abs(y).max())
        pre=int(.25*R); z=np.r_[y[-pre:],y,y[:pre]]; w_=f+'.wav'; sf.write(w_,z,R); subprocess.run(['ffmpeg','-y','-loglevel','error','-i',w_,'-c:a','libmp3lame','-b:a','80k',f],check=True); print(f,round(s.n/R,3),'s')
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
# ---------- Banda ----------
N={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def tone(q): k=N[q[0]]+q.count('#')-q[1:].count('b'); return 12*(int(q[-1])+1)+k
def tune(txt): # "E5:.5 r:1 | ..." -> [(tempo, nota, duração)]; cada compasso tem de somar 4
    o=[]
    for i,b in enumerate(txt.split('|')):
        t=0
        for q in b.split(): n,d=q.split(':'); n!='r' and o.append((i*4+t,tone(n),float(d))); t+=float(d)
        assert abs(t-4)<1e-6,(i+1,t,b)
    assert i==15,i; return o
Q={'':(0,4,7,12),'m':(0,3,7,12),'7':(0,4,7,10)}
def harm(txt): # "C | F G" -> [(tempo, duração, baixo, notas)]
    o=[]
    for i,b in enumerate(txt.split('|')):
        c=b.split(); w=4/len(c)
        for j,q in enumerate(c):
            k=q[0]+(q[1] if q[1:2] in ('#','b') else ''); r=(N[k[0]]+k.count('#')-k[1:].count('b'))%12; o.append((i*4+j*w,w,r,[48+r+z if r<8 else 36+r+z for z in Q[q[len(k):]]]))
    return o
def env(t,d,a=.006,dec=.12,sus=.6,rel=.07): return np.minimum(1,t/a)*(sus+(1-sus)*np.exp(-t/dec))*np.clip((d+rel-t)/rel,0,1)
def wave(m,d,amps,vib=0,rel=.07,**k): # soma de harmônicos, sem passar de 11 kHz; vib = vibrato que entra depois do ataque
    n=int((d+rel)*R); t=np.arange(n)/R; f=hz(m); ph=2*np.pi*f*t+vib*np.clip((t-.16)/.2,0,1)*np.sin(2*np.pi*5.6*t)*f/300
    return sum(a*np.sin(k_*ph) for k_,a in enumerate(amps,1) if a and k_*f<11000)*env(t,d,rel=rel,**k)
def pulse(w,n=24): return [2/(k*np.pi)*np.sin(np.pi*k*w)*np.exp(-k*.05) for k in range(1,n+1)]
SQ,P25,P12=pulse(.5),pulse(.25),pulse(.125); SAW=[.55/k*np.exp(-k*.07) for k in range(1,25)]; REED=[1,.05,.55,.08,.3,.05,.14,0,.06]; FLU=[1,.28,.1,.03]
def lead(m,d,k):
    if k=='quad': return wave(m,d,P25,.9,dec=.2,sus=.6)*.75+wave(m+.06,d,SQ,.9,dec=.2,sus=.5)*.3
    if k=='sopro': return wave(m,d,REED,.8,a=.02,dec=.3,sus=.75)*.5
    if k=='flauta': return wave(m,d,FLU,1.1,a=.03,dec=.3,sus=.85)*.75
    if k=='metal': n=wave(m,d,SAW,.7,a=.025,dec=.25,sus=.7)+wave(m-.07,d,SAW,.7,a=.025,dec=.25,sus=.7); return lp(n,min(5200,hz(m)*6))*.62
    if k=='sino': t=np.arange(int(1.1*R))/R; f=hz(m); return (np.sin(2*np.pi*f*t+1.6*np.exp(-t*7)*np.sin(2*np.pi*f*3.5*t))*np.exp(-t*4.5))*np.minimum(1,t/.002)*.7
    return note(m,max(.5,d),k)
def kick(): t=np.arange(int(.22*R))/R; return np.sin(2*np.pi*(52*t+9*(1-np.exp(-t*34))/1.6))*np.exp(-t*17)+.25*np.exp(-t*300)*rg.standard_normal(len(t))
def snare(): t=np.arange(int(.2*R))/R; return bp(rg.standard_normal(len(t)),900,8500)*np.exp(-t*22)*.9+np.sin(2*np.pi*190*t)*np.exp(-t*30)*.5
def hat(o=0): t=np.arange(int((.22 if o else .05)*R))/R; x=rg.standard_normal(len(t)); x=x-lp(x,6500); return x*np.exp(-t*(16 if o else 85))*.6
def crash(): t=np.arange(int(1.4*R))/R; x=rg.standard_normal(len(t)); return (x-lp(x,3500))*np.exp(-t*3.2)*.5
def tom(f): t=np.arange(int(.26*R))/R; return np.sin(2*np.pi*(f*t+f*.07*(1-np.exp(-t*20))))*np.exp(-t*12)
def drums(m,K,S,v=1.,sw=lambda t:t,hats=True): # K e S: 16 passos, em semicolcheias
    k,s_,h,o,c=kick(),snare(),hat(),hat(1),crash()
    for b in range(16):
        fill=b in (7,15)
        for i in range(16):
            t=sw(b*4+i/4)
            if K[i]=='x' and not(fill and i>11): m.put(k,t,.62*v,0,.04)
            if S[i]!='.' and not(fill and i>7): m.put(s_,t,(.42 if S[i]=='x' else .14)*v,.05,.22)
            if hats and i%2==0: m.put(o if i==14 and b%2 else h,t,(.20 if i%4 else .13)*v,.3,.08)
            elif hats and b>=8: m.put(h,t,.06*v,-.3,.08)
        if fill:
            for i,f in ((8,0),(10,0),(11,0),(12,210),(13,165),(14,130),(15,105)): m.put(tom(f) if f else s_,sw(b*4+i/4),(.45 if f else .30)*v,.35-(i-8)*.1,.25)
        if b in (0,8): m.put(c,b*4,.26*v,-.2,.3)
def play(m,mel,ks,v=.30,sw=lambda t:t,pan=.06): # ks = instrumento de cada seção de 4 compassos; eco atrasado do outro lado
    for t,q,d in mel:
        k=ks[int(t//16)]; T,E=sw(t),sw(t+d)
        for kk in k.split('+'): x=lead(q+(12 if kk[0]=='^' else -12 if kk[0]=='_' else 0),max(.07,(E-T)*m.b*.88),kk.strip('^_')); g=v*(.45 if kk[0] in '^_' else 1.); m.put(x,T,g,pan,.28); m.put(x,T+.75,g*.20,-.55,.3)
def third(H,t,q): # segunda voz: a nota do acorde logo abaixo da melodia
    c=[h for h in H if h[0]<=t+1e-6][-1]; return max(z+12*o for z in c[3] for o in range(-1,5) if z+12*o<=q-3)
def second(m,mel,H,secs,k,v,sw=lambda t:t):
    for t,q,d in mel:
        if int(t//16) in secs: m.put(lead(third(H,t,q),max(.07,(sw(t+d)-sw(t))*m.b*.85),k),sw(t),v*1.6,-.32,.3)
def strings(m,H,v,oct=12):
    for t,w,r,c in H:
        for j,q in enumerate(c[1:]): x=wave(q+oct,w*m.b*.98,SAW,.4,a=.12,dec=.5,sus=.85,rel=.25); m.put(lp(x,2600),t,v*1.4,(j-1)*.5,.5)
def comp(m,H,at,k,v,d=.2,oct=12,sw=lambda t:t,pan=-.35): # acordes curtos no contratempo
    for t,w,r,c in H:
        for a in at:
            if a<w:
                for q in c[:3]: m.put(lead(q+oct,d,k),sw(t+a),v*1.4,pan,.3)
def arp(m,H,k,v,order=(0,1,2,3,2,1),step=.25,oct=24,secs=(0,1,2,3)):
    for t,w,r,c in H:
        if int(t//16) in secs:
            for i in range(int(w/step)): m.put(lead(c[order[i%len(order)]]+oct,step*m.b*.8,k),t+i*step,v*(1 if i%4==0 else .72),.6*np.sin(i*.9),.3)
def bass(m,H,pat,v,k='baixo',sw=lambda t:t): # pat: (tempo, intervalo, duração) por compasso
    for t,w,r,c in H:
        b=36+r if r>3 else 48+r; five=c[2]-c[0]; thr=c[1]-c[0]
        for a,i,d in pat:
            if a<w: q=b+{'1':0,'5':five-12 if b+five>52 else five,'8':12,'3':thr}[i]; D=d*m.b; x=wave(q,D,[1,.75,.5,.36,.24,.16,.1,.06],dec=.18,sus=.55)*.6; m.put(np.tanh(1.5*x),sw(t+a),v*.85,0,.05)
# ---------- Os quatro temas ----------
def corpo(): # 120: alegre, dó maior; o coração de verdade é o bumbo
    m=Mix(120); H=harm('C|Am|F|G|C|Am|F G|C|F|Em|Am|D7 G|C|E7|F Fm|G7')
    M=tune('E5:.5 G5:.5 r:.5 E5:.5 C5:.5 D5:.5 E5:1|C5:1 E5:.5 D5:1 C5:.5 A4:1|A4:.5 C5:.5 F5:1 E5:.5 D5:.5 C5:1|D5:1.5 B4:.5 G4:1 r:1|E5:.5 G5:.5 r:.5 C6:.5 B5:.5 G5:.5 E5:1|A5:1 E5:.5 C5:1 D5:.5 E5:1|F5:.5 A5:.5 F5:.5 C5:.5 B4:.5 D5:.5 G5:1|E5:.5 D5:.5 C5:2 r:1|A5:1.5 G5:.5 F5:1 C5:1|G5:1.5 F5:.5 E5:1 B4:1|C5:.5 E5:.5 A5:1 G5:.5 E5:.5 C5:1|F#5:1 A5:1 G5:1 B5:1|E5:.5 G5:.5 r:.5 E5:.5 C5:.5 D5:.5 E5:1|G#5:1 B5:.5 G#5:1 E5:.5 D5:1|C5:.5 F5:.5 A5:1 G#5:.5 F5:.5 C5:1|D5:.5 F5:.5 B4:.5 D5:.5 G5:1 r:1')
    play(m,M,('quad','quad+^sino','flauta+_metal','quad+metal'),.27); second(m,M,H,(1,3),'quad',.10); strings(m,H,.055); comp(m,H,(.5,1.5,2.5,3.5),'pluck',.085); arp(m,H,'mar',.085,secs=(1,2,3))
    bass(m,H,((0,'1',.9),(1.5,'5',.4),(2,'8',.4),(2.5,'5',.4),(3,'1',.4),(3.5,'3',.4)),.34); drums(m,'x.......x.......','....x.......x..o',.72)
    for t in range(0,64,2): m.put(heart('c_49568_MV',3+t//2%7),t,.80 if t%4==0 else .62,0,.06)
    br=load('4-207116-A-23.wav',.45,4.9,150,6500)
    for t in (12,28,44,60): m.put(br,t,.26,.3 if t%8 else -.3,.3)
    return m
def digest(): # 108 com balanço: fá maior, clarinete, tuba e pizzicato, com goles e borbulhos de verdade
    sw=lambda t: np.floor(t)+((t%1)/.5*.64 if t%1<=.5 else .64+(t%1-.5)/.5*.36); m=Mix(108); H=harm('F|D7|Gm|C7|F|D7|Gm C7|F|Bb|F|G7|C7|F|D7|Bb Bbm|F C7')
    M=tune('C5:.5 r:.5 A4:.5 C5:.5 F5:1 r:.5 E5:.5|D5:.5 r:.5 F#5:.5 A5:.5 D5:1.5 r:.5|Bb4:.5 D5:.5 G5:1 F5:.5 D5:.5 Bb4:1|C5:.5 C#5:.5 D5:.5 E5:.5 G5:1 r:1|C5:.5 r:.5 A4:.5 C5:.5 F5:1 r:.5 E5:.5|F#5:.5 r:.5 A5:.5 F#5:.5 C5:1 D5:1|Bb4:.5 D5:.5 G5:.5 D5:.5 E5:.5 G5:.5 C5:1|F5:.5 C5:.5 A4:.5 C5:.5 F5:1 r:1|D5:1 F5:.5 D5:.5 Bb5:1.5 A5:.5|A5:1 F5:.5 C5:.5 A4:1.5 r:.5|B4:.5 D5:.5 F5:1 G5:.5 F5:.5 D5:1|E5:.5 F5:.5 F#5:.5 G5:.5 Bb5:1 r:1|C5:.5 r:.5 A4:.5 C5:.5 F5:1 r:.5 E5:.5|F#5:.5 A5:.5 C6:1 A5:.5 F#5:.5 D5:1|D5:.5 F5:.5 Bb5:1 C#5:.5 F5:.5 Bb5:1|A5:.5 F5:.5 C5:1 E5:.5 G5:.5 C5:.5 r:.5')
    play(m,M,('sopro','sopro+^mar','flauta+mar','sopro+quad'),.30,sw); second(m,M,H,(1,3),'sopro',.13,sw); comp(m,H,(1,3),'pluck',.15,.2,12,sw); comp(m,H,(1.5,3.5),'mar',.075,.2,24,sw,.45); strings(m,H,.035)
    bass(m,H,((0,'1',.45),(1,'5',.3),(2,'8',.45),(3,'5',.3),(3.5,'3',.25)),.40,sw=sw); drums(m,'x.......x.....x.','....x..o....x...',.55,sw)
    A=[load('2-122763-A-29.wav',.6,2.0,90,3500),load('2-122763-A-29.wav',3.1,4.4,90,3500),load('2-122763-B-29.wav',.7,1.7,90,3500),load('2-122763-B-29.wav',2.0,3.1,90,3500)]; G=[load('5-243635-A-29.wav',.8,1.4,80,3500),load('3-145387-A-29.wav',1.6,2.3,80,3500),load('1-87565-A-29.wav',.9,1.5,80,3500)]
    for k,t in enumerate((7,15,23,31,38.5,47,55,62.5)): m.put(A[k%4],t,.55,(-1)**k*.4,.25)
    for k,t in enumerate((3,14,19,30.5,35,46,51,59)): m.put(G[k%3],t,.50,(-1)**k*-.2,.2)
    w=load('4-188293-A-15.wav',.2,.7,200,5000)
    for t in range(2,64,8): m.put(w,t,.18,.5,.4)
    return m
def ossos(): # 132: ré menor, xilofone correndo, com passos em madeira e estalos de verdade
    m=Mix(132); H=harm('Dm|Dm|Bb|A7|Dm|Gm|Bb A7|Dm|F|C|Gm|A7|Dm|Bb|Gm A7|Dm A7')
    M=tune('D5:.5 F5:.5 A5:.5 F5:.5 D5:.5 A4:.5 D5:1|E5:.5 F5:.5 E5:.5 D5:.5 A4:1 r:1|D5:.5 F5:.5 Bb5:1 A5:.5 F5:.5 D5:1|C#5:.5 E5:.5 G5:1 E5:.5 C#5:.5 A4:1|D5:.5 F5:.5 A5:.5 F5:.5 D5:.5 A4:.5 D5:1|G5:.5 Bb5:.5 D6:1 Bb5:.5 G5:.5 D5:1|F5:.5 D5:.5 Bb4:1 C#5:.5 E5:.5 A5:1|D5:.5 r:.5 A4:.5 r:.5 D5:1 r:1|C6:1 A5:.5 F5:.5 C5:.5 F5:.5 A5:1|G5:1 E5:.5 C5:.5 G4:.5 C5:.5 E5:1|Bb5:1 G5:.5 D5:.5 Bb4:.5 D5:.5 G5:1|A5:.5 G5:.5 E5:.5 C#5:.5 E5:1 r:1|D5:.5 F5:.5 A5:.5 F5:.5 D5:.5 A4:.5 D5:1|F5:.5 D5:.5 Bb5:1 F5:1 D5:1|G5:.5 Bb5:.5 G5:1 E5:.5 G5:.5 C#5:1|D5:.5 F5:.5 A5:.5 D6:.5 C#6:.5 A5:.5 E5:1')
    play(m,M,('xil+quad','xil+^xil+quad','metal+xil','xil+quad+metal'),.25); second(m,M,H,(1,2,3),'xil',.16); strings(m,H,.05); comp(m,H,(.5,1.5,2.5,3.5),'sopro',.05,.12); arp(m,H,'xil',.07,(0,2,1,3),.25,24,(2,3))
    bass(m,H,((0,'1',.45),(.5,'8',.3),(1,'1',.45),(1.5,'8',.3),(2,'5',.45),(2.5,'8',.3),(3,'3',.45),(3.5,'5',.3)),.32); drums(m,'x...x...x...x...','....x.......x.o.',.60)
    f=load('1-223162-A-25.wav',0,.45,70,6000); g=load('4-198962-A-25.wav',2.45,3.0,70,6000); k=[load('2-123712-A-33.wav',a,a+.35,300,8000) for a in (.1,.32,3.5)]
    for t in range(64): m.put(f if t%2==0 else g,t,.44 if t%2==0 else .34,-.25 if t%2 else .25,.15)
    for j,t in enumerate(range(7,64,8)): m.put(k[j%3],t+.5,.17,(-1)**j*.5,.35)
    return m
def sangue(): # 128: mi menor, correndo como o sangue; o sopro da valva, gravado de verdade, e água ao fundo
    m=Mix(128); H=harm('Em|C|G|D|Em|C|D|B7|Am|D|G|C|Am|B7|Em D|C B7')
    M=tune('B4:.5 E5:.5 G5:1.5 F#5:.5 E5:1|G5:1 E5:.5 C5:1 E5:.5 G5:1|D5:.5 G5:.5 B5:1.5 A5:.5 G5:1|A5:1.5 F#5:.5 D5:1 r:1|B4:.5 E5:.5 G5:1.5 A5:.5 B5:1|C6:1 B5:.5 G5:1 E5:.5 C5:1|D5:.5 F#5:.5 A5:1 D6:.5 A5:.5 F#5:1|D#5:.5 F#5:.5 B5:2 r:1|C6:1.5 B5:.5 A5:1 E5:1|D5:.5 F#5:.5 A5:1.5 G5:.5 F#5:1|B5:1.5 A5:.5 G5:1 D5:1|E5:.5 G5:.5 C6:1.5 B5:.5 G5:1|A5:.5 C6:.5 E6:1 C6:.5 A5:.5 E5:1|D#5:.5 F#5:.5 A5:1 B5:.5 A5:.5 F#5:1|G5:.5 E5:.5 B4:1 D5:.5 F#5:.5 A5:1|G5:1 E5:1 F#5:.5 D#5:.5 B4:1')
    play(m,M,('metal','metal+^sino','flauta+quad','metal+quad'),.27); second(m,M,H,(1,3),'metal',.12); strings(m,H,.06); arp(m,H,'ep',.10,(0,1,2,3),.25,12); comp(m,H,(0,.75,1.5,2.75),'quad',.045,.12)
    bass(m,H,((0,'1',.6),(.75,'1',.2),(1,'8',.3),(1.5,'5',.4),(2,'1',.4),(2.75,'1',.2),(3,'8',.3),(3.5,'5',.4)),.34); drums(m,'x.....x.x.......','....x.......x..o',.66)
    for t in range(0,64,2): m.put(heart('c_50229_PV',4+t//2%9,1200),t,.70 if t%4==0 else .55,-.1 if t%4 else .1,.12)
    w=lp(load('4-182839-A-17.wav',1.2,4.9,120,2500),1500)
    for t in range(0,64,4): m.put(w*np.sin(np.linspace(0,np.pi,len(w))),t,.26,(-1)**(t//4)*.5,.2)
    return m
if __name__=='__main__':
  for i,f in enumerate((corpo,digest,ossos,sangue)):
    if len(sys.argv)<3 or str(i) in sys.argv[2:]: f().out(f'trinca-som{i}.mp3')

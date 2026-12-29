# Música e sons da Ronda Vital. Precisa de: apt install fluidsynth fluid-soundfont-gm ffmpeg; pip install mido scipy soundfile
# Uso: python3 musica.py PASTA_DE_SAIDA
import sys,subprocess,json,numpy as np,soundfile as sf,mido
from scipy.signal import butter,sosfilt
OUT=sys.argv[1]+'/'; T='/tmp/som/'; R=44100; SF='/usr/share/sounds/sf2/FluidR3_GM.sf2'; rg=np.random.default_rng(3)
N={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def tom(q): return 12*(int(q[-1])+1)+N[q[0]]+q.count('#')-q[1:].count('b')
class Faixa: # guarda as notas de cada instrumento e desenha com o FluidSynth
    def __init__(s,bpm,comp): s.bpm=bpm; s.n=comp*4; s.t={}
    def nota(s,prog,m,t,d,v,bat=False): s.t.setdefault(('b' if bat else prog),[]).append((t,m,d,int(max(1,min(127,v+rg.integers(-5,6))))))
    def desenha(s,rever=.5,voltas=2,cauda=0):
        som={}
        for k,l in s.t.items():
            mid=mido.MidiFile(ticks_per_beat=480); tr=mido.MidiTrack(); mid.tracks.append(tr); tr.append(mido.MetaMessage('set_tempo',tempo=mido.bpm2tempo(s.bpm))); c=9 if k=='b' else 0
            if k!='b': tr.append(mido.Message('program_change',program=k,channel=c))
            ev=[]
            for z in range(voltas):
                for t,m,d,v in l: ev+=[((t+z*s.n),1,m,v),((t+z*s.n+d*.96),0,m,0)]
            ev.sort(key=lambda e:(e[0],e[1])); a=0
            for t,on,m,v in ev: x=round(t*480); tr.append(mido.Message('note_on' if on else 'note_off',note=m,velocity=v,time=max(0,x-a),channel=c)); a=max(a,x)
            f=f'{T}{k}'; mid.save(f+'.mid'); subprocess.run(['fluidsynth','-ni','-q','-g','.6','-R','0','-C','0','-r',str(R),'-F',f+'.wav',SF,f+'.mid'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); som[k]=sf.read(f+'.wav')[0]
        return som
def passa(x,f,tipo,o=2): return sosfilt(butter(o,f,tipo,fs=R,output='sos'),x,axis=0)
def sala(x,seg=1.3,q=.22):
    n=int(seg*R); ir=rg.standard_normal((n,2))*np.exp(-np.arange(n)/R*5.5)[:,None]; ir=passa(passa(ir,5200,'low'),260,'high'); ir/=np.sqrt((ir**2).sum(0)); L=len(x)+n; F=np.fft; k=1<<(L-1).bit_length()
    return x+q*np.c_[tuple(F.irfft(F.rfft(x[:,c],k)*F.rfft(ir[:,c],k),k)[:len(x)] for c in (0,1))]
def mestre(x,alvo=-15):
    x=passa(x,38,'high'); e=np.abs(x).max(1); a=np.exp(-1/(R*.09)); from scipy.signal import lfilter; e=lfilter([1-a],[1,-a],e); g=(np.maximum(e,.09)/.09)**-.38; x=x*g[:,None]; x=x/np.sqrt((x**2).mean())*10**(alvo/20); return np.tanh(x*1.15)/1.15
def volta(f,arq,vol,rever,kbps='96k'): # corta a segunda passada: a sobra das notas do fim já entra no começo
    s=f.desenha(); n=int(round(f.n*60/f.bpm*R)); L=max(len(x) for x in s.values()); m=np.zeros((L+R,2)); w=np.zeros_like(m)
    for k,x in s.items(): v,p,r=vol[k]; y=x*v*np.array([min(1,1-p),min(1,1+p)]); m[:len(x)]+=y; w[:len(x)]+=y*r
    m=m+(sala(w,1.4,rever)-w); 
    if 'b' in s: # o bumbo abre espaço para o resto
        pass
    y=mestre(m[:2*n+R]); pre=int(.25*R); z=y[n-pre:2*n+pre]; sf.write(T+'v.wav',z,R); subprocess.run(['ffmpeg','-y','-loglevel','error','-i',T+'v.wav','-c:a','libmp3lame','-b:a',kbps,OUT+arq],check=True); print(arq,round(n/R,4),'s'); return n/R
def mel(f,prog,txt,v=92,t0=0,oit=0):
    for i,b in enumerate(txt.split('|')):
        t=0
        for q in b.split():
            n,d=q.split(':'); d=float(d)
            if n!='r': f.nota(prog,tom(n)+oit,t0+i*4+t,d,v+(8 if t%1==0 else 0))
            t+=d
        assert abs(t-4)<1e-6,(i,b,t)
AC={'m7':(0,3,7,10),'7':(0,4,7,10),'9':(0,4,10,14),'M7':(0,4,7,11),'':(0,4,7,12),'m':(0,3,7,12)}
def ac(q): r=q[0]+(q[1] if q[1:2] in ('#','b') else ''); return N[r[0]]+r.count('#')-r[1:].count('b'),AC[q[len(r):]]
def bate(f,b0,comp,K,S,H,O='',extra=(),vira=True):
    for b in range(comp):
        ult=vira and b%8==7
        for i in range(16):
            t=(b0+b)*4+i/4+(.03 if i%2 else 0)
            if K[i]=='x' and not(ult and i>11): f.nota('b',36,t,.2,112,True)
            if S[i]=='x' and not(ult and i>9): f.nota('b',40,t,.2,104,True); f.nota('b',39,t,.2,70,True)
            if S[i]=='o': f.nota('b',38,t,.2,38,True)
            if H[i]=='x': f.nota('b',42,t,.1,78 if i%4==0 else 52,True)
            if O and O[i]=='x': f.nota('b',46,t,.2,72,True)
            for m,p,v in extra:
                if p[i]=='x': f.nota('b',m,t,.2,v,True)
        if ult:
            for i,m in ((10,38),(11,38),(12,50),(13,48),(14,45),(15,41)): f.nota('b',m,(b0+b)*4+i/4,.25,84+i*2,True)
        if b%8==0: f.nota('b',49,(b0+b)*4,1,88,True)

# ---------- 1. Funk da ronda: baixo de tapa, metais e órgão ----------
def funk():
    f=Faixa(118,24); A='Am7|D9|Am7|D9|FM7|G|Am7|E7'.split('|'); B='CM7|G|Am7|Em7|FM7|Em7|Dm7|E7'.split('|')
    for b,q in enumerate(A+B+A):
        r,n=ac(q); t=b*4; base=36+r if r<8 else 24+r
        for x,d,o,v in ((0,.5,0,112),(.75,.2,12,96),(1.5,.4,0,98),(2.25,.2,12,92),(2.5,.3,7,90),(3,.25,10 if n[1]==3 or 10 in n else 7,92),(3.5,.4,12,100)): f.nota(36,base+o,t+x,d,v)
        for x in (.5,1.25,1.75,2.75,3.25): # guitarra seca
            for k in n[1:]: f.nota(28,60+(r+k)%12,t+x,.14,74 if x!=1.25 else 58)
        for k in n: f.nota(16 if 8<=b<16 else 4,(48 if r+k>8 else 60)+(r+k)%12,t,3.7 if 8<=b<16 else 1.4,64)
        if b%4 in (1,3) and not 8<=b<16:
            for x,d in ((2,.2),(2.75,.2),(3.5,.35)):
                for k in n[1:]: f.nota(61,60+(r+k)%12,t+x,d,92)
        if 8<=b<16:
            for k in n[:3]: f.nota(48,60+(r+k)%12,t,3.9,60)
    ma='A4:.5 C5:.5 E5:.75 D5:.25 C5:.5 A4:.5 G4:.5 A4:.5|r:.5 A4:.5 C5:.5 D5:.5 F#5:.75 E5:.25 D5:1|A4:.5 C5:.5 E5:.75 G5:.25 E5:.5 D5:.5 C5:.5 D5:.5|E5:1 D5:.5 C5:.5 A4:1.5 r:.5|A5:.75 G5:.25 F5:.5 E5:.5 C5:1 r:.5 C5:.5|D5:.5 E5:.5 G5:.75 E5:.25 D5:1 B4:.5 D5:.5|C5:.5 B4:.5 A4:.5 E4:.5 A4:1 r:.5 G4:.5|G#4:.5 B4:.5 D5:.5 E5:.5 G#5:1 r:1'
    mb='E5:1.5 D5:.5 C5:1 G4:1|D5:1.5 C5:.5 B4:1 G4:1|C5:1 E5:1 A5:1.5 G5:.5|G5:1 E5:1 B4:2|A4:.5 C5:.5 F5:1 E5:.5 C5:.5 A4:1|G4:.5 B4:.5 E5:1 D5:.5 B4:.5 G4:1|F5:.75 E5:.25 D5:.5 A4:.5 D5:1 F5:1|E5:.5 D5:.5 B4:.5 G#4:.5 E4:1 r:1'
    mel(f,65,ma,96); mel(f,81,mb,84,32); mel(f,11,mb,70,32,12); mel(f,65,ma,98,64); mel(f,81,ma,66,64,12)
    bate(f,0,24,'x..x..x...x..x..','....x..o.o..x..o','x.xxx.x.x.xxx.x.','..............x.',((54,'....x.......x...',58),(62,'...x..x...x..x..',46)))
    return volta(f,'ronda-musica0.mp3',{36:(1.25,0,.03),28:(.75,.35,.2),4:(.8,-.3,.3),16:(.45,-.25,.3),61:(.75,-.2,.4),48:(.5,.2,.5),65:(1.0,.05,.4),81:(.5,.1,.4),11:(.8,-.15,.5),'b':(1.15,0,.1)},.35)

# ---------- 2. Tropical: marimba, flauta e batida latina ----------
def tropical():
    f=Faixa(104,24); A='Dm7|BbM7|F|C|Dm7|BbM7|C|A7'.split('|'); B='BbM7|C|Am7|Dm7|BbM7|C|F|A7'.split('|')
    for b,q in enumerate(A+B+A):
        r,n=ac(q); t=b*4; base=36+r if r<8 else 24+r
        for x,d,o in ((0,.7,0),(1.5,.4,0),(2,.4,7),(3,.4,12),(3.5,.4,7)): f.nota(33,base+o,t+x,d,104)
        for i,x in enumerate((0,.5,.75,1.5,2,2.5,2.75,3.5)): f.nota(12,60+(r+n[i%4])%12+(12 if i%3==2 else 0),t+x,.3,78)
        for x in (.5,1.5,2.5,3.5):
            for k in n[:3]: f.nota(24,55+(r+k-7)%12,t+x,.2,58)
        for k in n[:3]: f.nota(89 if b<8 else 48,60+(r+k)%12,t,3.9,50)
    ma='r:.5 D5:.5 F5:.5 A5:.5 G5:.75 F5:.25 E5:.5 F5:.5|D5:1.5 C5:.5 D5:1 r:1|r:.5 C5:.5 F5:.5 A5:.5 C6:.75 A5:.25 G5:.5 F5:.5|G5:1.5 E5:.5 C5:1 r:1|r:.5 D5:.5 F5:.5 A5:.5 D6:.75 C6:.25 A5:.5 F5:.5|G5:.5 F5:.5 D5:1 r:.5 D5:.5 F5:.5 G5:.5|E5:1 G5:1 C6:1 Bb5:.5 G5:.5|A5:1 G5:.5 E5:.5 C#5:1 r:1'
    mb='F5:1 D5:.5 F5:.5 Bb5:1.5 A5:.5|G5:1 E5:.5 G5:.5 C6:2|E5:.75 G5:.25 A5:.5 G5:.5 E5:1 C5:1|D5:.5 E5:.5 F5:.5 A5:.5 D5:2|Bb5:.75 A5:.25 G5:.5 F5:.5 D5:1 F5:1|G5:.75 F5:.25 E5:.5 G5:.5 C5:1 E5:1|F5:1 A5:1 C6:1.5 A5:.5|G5:.5 E5:.5 C#5:.5 E5:.5 A4:1 r:1'
    mel(f,73,ma,92); mel(f,114,mb,88,32); mel(f,73,mb,66,32); mel(f,73,ma,92,64); mel(f,11,ma,74,64,12)
    bate(f,0,24,'x...x...x...x...','...x..x....x..x.','..x...x...x...x.','',((70,'x.xxx.xxx.xxx.xx',44),(64,'..x..x....x..x..',62),(63,'......xx......xx',58),(75,'x..x..x...x.x...',46)))
    return volta(f,'ronda-musica1.mp3',{33:(1.2,0,.03),12:(1.0,-.3,.3),24:(.7,.35,.25),89:(.35,.1,.5),48:(.42,.1,.5),73:(.95,.05,.45),114:(.7,-.1,.4),11:(.7,.2,.5),'b':(1.05,0,.12)},.4)

# ---------- 3. Catarina brava: correria com guitarra, tuba e xilofone ----------
def brava():
    f=Faixa(160,8)
    for b,q in enumerate('Em|Em|C|D|Em|Em|C|B7'.split('|')):
        r,n=ac(q); t=b*4; base=36+r if r<8 else 24+r
        for i in range(8): f.nota(38,base+(12 if i%4==3 else 0),t+i*.5,.4,108); f.nota(30,base+12,t+i*.5,.3,84 if i%2==0 else 66); f.nota(30,base+19,t+i*.5,.3,80 if i%2==0 else 60)
        f.nota(58,base,t,.5,100); f.nota(58,base+7,t+2,.5,96)
        for x in (1.5,3.5):
            for k in n[:3]: f.nota(61,64+(r+k-4)%12,t+x,.3,100)
    mel(f,13,'E5:.5 G5:.5 B5:.5 E5:.5 A#5:.5 A5:.5 G5:.5 F#5:.5|E5:.5 G5:.5 B5:.5 D6:.5 B5:1 r:1|C6:.5 B5:.5 G5:.5 E5:.5 C5:.5 E5:.5 G5:.5 C6:.5|D6:.5 C6:.5 A5:.5 F#5:.5 D5:1 F#5:1|E5:.5 G5:.5 B5:.5 E5:.5 A#5:.5 A5:.5 G5:.5 F#5:.5|E5:.5 G5:.5 B5:.5 E6:.5 D6:.5 B5:.5 G5:1|C6:.5 G5:.5 E5:.5 G5:.5 C6:.5 D6:.5 E6:1|D#6:.5 B5:.5 A5:.5 F#5:.5 B4:1 r:1',104)
    bate(f,0,8,'x...x...x...x...','..x...x...x...xx','x.x.x.x.x.x.x.x.','',((54,'..x...x...x...x.',70),))
    return volta(f,'ronda-brava.mp3',{38:(.8,0,.03),30:(.55,-.3,.12),58:(.8,.2,.2),61:(.7,.3,.3),13:(1.15,.1,.3),'b':(1.1,0,.1)},.3)

# ---------- Efeitos: todos num arquivo só ----------
def toca(prog,ns,bpm=120,comp=1,cauda=.6,rev=.25): # ns: (tempo, nota, duração, força)
    f=Faixa(bpm,comp)
    for t,n,d,v in ns: f.nota(prog,tom(n) if isinstance(n,str) else n,t,d,v)
    x=f.desenha(voltas=1)[prog]; return sala(np.r_[x,np.zeros((R//2,2))],1.1,rev)
def st(x): return np.c_[x,x]
def soma(*l): n=max(len(x) for x in l); o=np.zeros((n,2)); [o.__iadd__(np.r_[x,np.zeros((n-len(x),2))]) for x in l]; return o
def atraso(x,s): return np.r_[np.zeros((int(s*R),2)),x]
def nor(x,p=.7): return x/np.abs(x).max()*p
def latido(f0,d=.13): # chihuahua: sopro curto com a voz subindo e caindo, e a boca abrindo
    t=np.arange(int(d*R))/R; p=t/d; f=f0*(.72+.55*np.sin(np.pi*np.clip(p*1.05,0,1))**.8); ph=2*np.pi*np.cumsum(f)/R; v=sum(np.sin(k*ph)/k**.75 for k in range(1,16)); v+=.35*rg.standard_normal(len(t))
    a=passa(v,[900,1900],'band'); b=passa(v,[2300,3600],'band'); return st((passa(v,900,'low')*.35+a*1.2+b*.55)*np.minimum(1,t/.008)*np.exp(-p*2.4)*np.clip((1-p)/.2,0,1))
def rosna(d=.55):
    t=np.arange(int(d*R))/R; p=t/d; f=165+45*p; ph=2*np.pi*np.cumsum(f*(1+.03*np.sin(2*np.pi*7*t)))/R; v=sum(np.sin(k*ph)/k for k in range(1,26)); tr=.45+.55*np.abs(np.sin(np.pi*31*t)); v=passa(v+.25*rg.standard_normal(len(t)),[350,1700],'band'); return st(v*tr*np.minimum(1,t/.05)*np.clip((1-p)/.15,0,1))
def pop(f0,f1,d=.09): t=np.arange(int(d*R))/R; f=f0+(f1-f0)*(t/d); return st(np.sin(2*np.pi*np.cumsum(f)/R)*np.minimum(1,t/.002)*np.exp(-t/d*3.4))
def desce(d=.95): t=np.arange(int(d*R))/R; f=880*np.exp(-t*1.9)*(1+.035*np.sin(2*np.pi*7.5*t)); ph=2*np.pi*np.cumsum(f)/R; return st((np.sin(ph)+.3*np.sin(2*ph)+.12*np.sin(3*ph))*np.minimum(1,t/.02)*np.clip((d-t)/.18,0,1))
E={
 'come0':(nor(soma(pop(420,760,.07)*.6,toca(108,[(0,'E5',.1,90)],rev=.05)[:int(.16*R)]*3),.42)),
 'come1':(nor(soma(pop(520,900,.07)*.6,toca(108,[(0,'G5',.1,90)],rev=.05)[:int(.16*R)]*3),.42)),
 'seringa':nor(soma(nor(rosna(),.6),atraso(nor(latido(620),.75),.5),atraso(nor(latido(700),.8),.7),nor(toca(61,[(0,'E4',.4,80),(0,'B4',.4,80),(1,'E5',.6,110),(1,'G#4',.6,110),(1,'B4',.6,110)],150),.42)),.85),
 'virus':nor(soma(nor(pop(240,1250,.16),.7),atraso(nor(toca(13,[(0,'C5',.12,110),(.25,'E5',.12,110),(.5,'G5',.12,110),(.75,'C6',.3,120)],210),.6),.04)),.8),
 'morre':nor(soma(nor(desce(),.45),atraso(nor(toca(58,[(0,'D3',.5,96),(.66,'C#3',.5,96),(1.33,'C3',1.4,104)],130),.6),.55)),.8),
 'vence':nor(soma(toca(61,[(0,'C5',.3,110),(0,'E4',.3,100),(.5,'C5',.2,100),(.75,'E5',.2,105),(1,'G5',.4,112),(1,'C5',.4,100),(1.5,'E5',.3,104),(2,'C6',1.6,118),(2,'G5',1.6,108),(2,'E5',1.6,104)],150,1),toca(9,[(2,'C6',.3,90),(2.25,'E6',.3,90),(2.5,'G6',.3,90),(2.75,'C7',.8,96)],150,1)*.9),.85),
 'certo':nor(toca(9,[(0,'C6',.2,100),(.25,'E6',.2,100),(.5,'G6',.2,104),(.75,'C7',.8,110)],190),.7),
 'erro':nor(toca(70,[(0,'E3',.35,100),(.5,'Eb3',.35,100),(1,'D3',.9,104)],170),.6),
 'toque':nor(toca(115,[(0,'C6',.1,100)],rev=.05)[:int(.18*R)],.45),
 'pronto':nor(toca(45,[(0,'G4',.2,100),(.5,'G4',.2,100),(1,'C5',.5,116),(1,'E5',.5,110)],170),.7)}
def sons():
    o=[np.zeros((R//5,2))]; m={}; t=.2
    for k,x in E.items():
        a=np.abs(x).max(1); fim=np.nonzero(a>.004)[0][-1]+1; x=x[:min(fim,int(2.6*R))].copy(); z=min(len(x),R//50); x[-z:]*=np.linspace(1,0,z)[:,None]; m[k]=[round(t,3),round(len(x)/R,3)]; g=int(.12*R); o+=[x,np.zeros((g,2))]; t+=len(x)/R+g/R
    sf.write(T+'s.wav',np.concatenate(o),R); subprocess.run(['ffmpeg','-y','-loglevel','error','-i',T+'s.wav','-ac','1','-c:a','libmp3lame','-b:a','80k',OUT+'ronda-sons.mp3'],check=True); return m
if __name__=='__main__': print(json.dumps({'musica':[funk(),tropical()],'brava':brava(),'sons':sons()}))

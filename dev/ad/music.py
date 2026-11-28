import numpy as np, wave
SR=44100; cuts=[0,3.6]+[3.6+4.2*i for i in range(1,7)]+[33.4]; T=33.4
t=np.arange(int(SR*T))/SR; out=np.zeros_like(t)
hz=lambda m:440*2**((m-69)/12)
# chords (midi) per scene: D maj9 feel, uplifting
CH=[[50,57,62,66,69],[47,54,59,62,66],[43,50,55,59,62],[45,52,57,61,64],[50,57,62,66,69],[47,54,59,62,66],[43,50,55,59,62],[45,52,57,61,64],[50,57,62,66,69,74]]
def env(n,a,r):
    e=np.ones(n); a=int(a*SR); r=int(r*SR); e[:a]=np.linspace(0,1,a); e[-r:]*=np.linspace(1,0,r); return e
for i in range(len(cuts)-1):
    s,e=int(cuts[i]*SR),int(cuts[i+1]*SR)+int(.6*SR); e=min(e,len(t)); tt=t[s:e]-cuts[i]; seg=np.zeros(e-s)
    for m in CH[i]:
        f=hz(m); seg+=(np.sin(2*np.pi*f*tt)+.3*np.sin(2*np.pi*2*f*tt+.5)+.12*np.sin(2*np.pi*3*f*tt))*(0.9+.1*np.sin(2*np.pi*.3*tt))
    out[s:e]+=seg*env(e-s,.5 if i else 1.2,.7)*.05
    # pluck arpeggio, 8ths at 0.3s
    arp=[m+12 for m in CH[i][1:]]; step=.3
    for j in range(int((cuts[i+1]-cuts[i])/step)):
        m=arp[[0,1,2,3,2,1][j%6]%len(arp)]; ps=s+int(j*step*SR); n=int(.6*SR); pe=min(ps+n,len(t)); x=np.arange(pe-ps)/SR
        out[ps:pe]+=np.sin(2*np.pi*hz(m)*x)*np.exp(-x*7)*.06*(1 if i else min(1,j/6))
    # soft low thump on each cut (not the first)
    if i: n=int(.5*SR); x=np.arange(n)/SR; f=60*np.exp(-x*6)+40; out[s:s+n]+=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-x*9)*.35
# end: fade out
n=int(1.8*SR); out[-n:]*=np.linspace(1,0,n)**1.5
out/=np.abs(out).max()*1.12
st=np.stack([out,np.roll(out,int(.012*SR))*.96],1)
w=wave.open('music.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st*32767).astype('<i2').tobytes()); w.close()

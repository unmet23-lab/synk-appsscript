# 첫 대화가 만든 HTML의 알림음(880Hz → 1320Hz 사인 두 음, 0.18초 간격)을 같은 값으로 wav로 만든다
import numpy as np,wave,sys
sr=48000;n=int(sr*1.3);y=np.zeros(n);t=np.arange(n)/sr
for i,f in enumerate((880,1320)):
    s=t-i*0.18;m=s>=0;y+=np.where(m,np.sin(2*np.pi*f*s)*np.minimum(s/0.01,1)*np.exp(-np.maximum(s-0.02,0)*14.3)*(s<0.65),0)
y*=0.5/abs(y).max();a=(y*32767).astype('<i2')
w=wave.open(sys.argv[1],'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes(a.tobytes());w.close()

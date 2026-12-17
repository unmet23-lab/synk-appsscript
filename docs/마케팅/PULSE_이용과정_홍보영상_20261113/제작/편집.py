import json, math, subprocess, shutil, wave, sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT=Path(__file__).resolve().parents[4]
WORK=ROOT.parent/'SYNK-보관함/홍보/PULSE_앱데모_20261113/소스'
OUT=ROOT.parent/'SYNK-보관함/홍보/PULSE_앱데모_20261113'
OUT.mkdir(parents=True,exist_ok=True)
FF=shutil.which('ffmpeg');FPS=30;W=1920;H=1080
META={x['name']:x for x in json.loads((WORK/'recording/meta.json').read_text())}
ASSET=ROOT/'docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets'
FONT=ROOT/'docs/브랜드_폰트/SUIT/SUIT-Medium.otf'
BOLD=ROOT/'docs/브랜드_폰트/SUIT/SUIT-ExtraBold.otf'
def font(size,bold=False):return ImageFont.truetype(str(BOLD if bold else FONT),size)
def ease(t):t=max(0,min(1,t));return t*t*(3-2*t)
def mix(a,b,q):return a+(b-a)*q

class Clip:
 def __init__(self,name):
  self.meta=META[name];self.c=cv2.VideoCapture(self.meta['video']);self.fps=self.c.get(cv2.CAP_PROP_FPS);self.count=int(self.c.get(cv2.CAP_PROP_FRAME_COUNT));self.start=None
  for i in range(self.count):
   ok,f=self.c.read()
   if not ok:break
   b,g,r=f[8,20].astype(int)
   if g>180 and r<90 and b<90:self.start=i;break
  if self.start is None:raise ValueError('Capture start marker missing: '+name)
  self.index=self.start;self.frame=f
  self.duration=min(self.meta['duration'],(self.count-self.start-1)/self.fps)
  print('CALIBRATE',name,self.start/self.fps,self.duration,flush=True)
 def at(self,t):
  idx=min(self.count-1,self.start+int(max(0,t)*self.fps))
  if idx<self.index:self.c.set(cv2.CAP_PROP_POS_FRAMES,idx);self.index=idx-1
  while self.index<idx:
   ok,f=self.c.read()
   if not ok:break
   self.index+=1;self.frame=f
  return self.frame[36:936,:]

clips={n:Clip(n) for n in META}
logo=Image.open(ROOT/'docs/홍보물/마케팅실행_20260909/브랜드킷/배치용/SYNK-PULSE-Paper.png').convert('RGBA')
bb=logo.getbbox();logo=logo.crop(bb)
def logo_at(img,xy,width,alpha=1):
 lg=logo.resize((int(width),int(width*logo.height/logo.width)),Image.Resampling.LANCZOS)
 if alpha<1:lg.putalpha(lg.getchannel('A').point(lambda a:int(a*alpha)))
 img.alpha_composite(lg,xy)

scenes=[
 ('intro',0,4,'','',[(0,4.4,800,430),(.30,4.2,800,430),(.86,1,800,450),(1,1,800,450)]),
 ('prepare',4,11,'01','준비는 간단하게.',[(0,1.14,680,450),(.35,1.12,650,450),(.6,1,800,450),(1,1.04,850,450)]),
 ('direction',11,14.5,'02','제안받은 방향을 고르세요.',[(0,1,800,450),(1,1,800,450)]),
 ('cuts',14.5,18,'02','보고, 고르면 됩니다.',[(0,1,800,450),(.6,1.08,920,490),(1,1.10,940,490)]),
 ('revision',18,23,'03','바꾸고 싶은 곳에, 바로 의견을.',[(0,1,800,450),(.28,1.23,1050,455),(1,1.23,1050,455)]),
 ('time-note',23,27,'03','장면의 정확한 순간에 의견을.',[(0,1.06,850,440),(.3,1.24,1030,460),(1,1.24,1030,460)]),
 ('progress',27,34,'04','작업 소식도 같은 화면에서.',[(0,1,800,450),(.4,1,800,450),(.85,1.18,670,510),(1,1.18,670,510)]),
 ('compare',34,41,'05','수정 후, 두 시안을 나란히.',[(0,1,800,450),(1,1,800,450)])
]
# Keep every app panel intact. The frame itself moves, rather than cropping its text.
scenes=[s if s[0]=='intro' else (*s[:5],[(0,1,800,450),(1,1,800,450)]) for s in scenes]
def camera(keys,q):
 for a,b in zip(keys,keys[1:]):
  if q<=b[0]:
   e=ease((q-a[0])/(b[0]-a[0]));return tuple(mix(x,y,e) for x,y in zip(a[1:],b[1:]))
 return keys[-1][1:]
def crop(frame,z,cx,cy):
 h,w=frame.shape[:2];cw=w/z;ch=h/z;x=max(0,min(w-cw,cx-cw/2));y=max(0,min(h-ch,cy-ch/2))
 return cv2.getRectSubPix(frame,(max(2,round(cw)),max(2,round(ch))),(x+cw/2,y+ch/2))

def top_layer(num,title,progress=False):
 img=Image.new('RGBA',(W,H));d=ImageDraw.Draw(img)
 d.text((160,49),num,font=font(40,True),fill='#d43f76')
 d.text((230,46),title,font=font(42,True),fill='#f2f0ed')
 logo_at(img,(1540,49),220)
 d.line((160,119,1760,119),fill='#303034',width=1)
 badge='작업 소식 · 테스트 데이터 시연' if progress else '실제 앱 시연 · 가상 브랜드 프로젝트'
 d.text((160,1054),badge,font=font(17),fill='#909097')
 return img
layers={s[0]:top_layer(s[3],s[4],s[0]=='progress') for s in scenes[1:]}

hero_path=ASSET/'films/yurigyeol-holiday-v1.mp4';hero=cv2.VideoCapture(str(hero_path));hero_fps=hero.get(5)
def end_frame(t):
 img=Image.new('RGBA',(W,H),(0,0,0,255));q=ease(t/.7)
 # Existing finished advertisement, held on its final product composition.
 ht=min(14.93,11.2+t);hero.set(cv2.CAP_PROP_POS_FRAMES,int(ht*hero_fps));ok,f=hero.read()
 if ok:
  im=Image.fromarray(cv2.cvtColor(f,cv2.COLOR_BGR2RGB)).resize((608,1080),Image.Resampling.LANCZOS)
  img.paste(im,(1180,0))
 logo_at(img,(180,330),650,alpha=q)
 d=ImageDraw.Draw(img);alpha=int(255*q)
 d.text((190,515),'준비는 간단하게.',font=font(45),fill=(243,240,238,alpha))
 d.text((190,580),'완성까지 눈앞에서.',font=font(45),fill=(243,240,238,alpha))
 d.line((190,691,800,691),fill=(170,42,91,alpha),width=2)
 d.text((190,728),'싱크펄스에 문의하세요',font=font(28),fill=(180,177,180,alpha))
 d.text((190,1000),'SYNK PULSE  /  APP DEMO',font=font(18),fill='#69696f')
 return np.asarray(img.convert('RGB'))[:,:,::-1].copy()

def app_frame(t):
 s=next(s for s in scenes if s[1]<=t<s[2]);name,start,end,num,title,keys=s;q=(t-start)/(end-start);c=clips[name]
 # Slowing screen actions is intentional; this does not accelerate video generation.
 source_t=min(c.duration-.06,max(0,q*(c.duration-.06)))
 f=c.at(source_t)
 if name=='intro':
  z,cx,cy=camera(keys,q);f=crop(f,z,cx,cy)
  pull=ease((t-1.2)/2.1);x=round(160*pull);y=round(140*pull);sw=round(mix(W,1600,pull));sh=round(mix(H,900,pull))
 else:
  scale=1+.02*ease(q)
  sw=round(1600*scale);sh=round(900*scale);x=(W-sw)//2;y=round(590-sh/2)
 out=np.full((H,W,3),9,np.uint8);f=cv2.resize(f,(sw,sh),interpolation=cv2.INTER_LANCZOS4);out[y:y+sh,x:x+sw]=f
 img=Image.fromarray(cv2.cvtColor(out,cv2.COLOR_BGR2RGB)).convert('RGBA')
 if name!='intro':img.alpha_composite(layers[name])
 elif t>2.5:
  layer=top_layer('','이 광고가 만들어지는 곳.');a=ease((t-2.5)/.4);layer.putalpha(layer.getchannel('A').point(lambda v:int(v*a)));img.alpha_composite(layer)
 return np.asarray(img.convert('RGB'))[:,:,::-1].copy()

silent=OUT/'PULSE_app_demo_45s_v1_picture.mp4'
cmd=[FF,'-y','-v','error','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FPS),'-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709','-c:v','libx264','-preset','fast','-crf','19','-pix_fmt','yuv420p','-threads','6','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-t','45',str(silent)]
if '--post' not in sys.argv:
 proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
 for i in range(45*FPS):
  t=i/FPS;f=end_frame(t-41) if t>=41 else app_frame(t)
  proc.stdin.write(f.tobytes())
  if i%150==0:print('RENDER',i,'/',1350,flush=True)
 proc.stdin.close();code=proc.wait()
 if code:raise RuntimeError('Video render failed: '+str(code))

SR=48000
def audio(p):
 b=subprocess.check_output([FF,'-v','error','-i',str(p),'-f','f32le','-ac','2','-ar',str(SR),'pipe:1']);return np.frombuffer(b,np.float32).reshape(-1,2).copy()
music=audio(ROOT/'docs/홍보물/BGM/퀴즈120_테크팝_f4f3682d.wav')
a=music[round(10.812*SR):round(34.812*SR)];b=music[round(38.812*SR):round(59.812*SR)]
mix_audio=np.concatenate([a,b])[:45*SR]
rms=np.sqrt(np.mean(mix_audio**2));mix_audio*=.11/max(rms,1e-6)
events=[]
click_path=ROOT/'docs/마케팅/LAB_ㄹ_R또는L_20261012/kit-v1/assets/media/tick2.wav'
tick=audio(click_path);tick*=.16/max(np.max(np.abs(tick)),1e-6)
def add_sfx(sound,t,gain=1):
 start=max(0,round(t*SR));n=min(len(sound),len(mix_audio)-start)
 if n>0:mix_audio[start:start+n]+=sound[:n]*gain
for name,start,end,*_ in scenes:
 c=clips[name]
 for e in c.meta['events']:
  t=start+e['time']/max(.1,c.duration-.06)*(end-start);events.append(t);add_sfx(tick,t)
notify=audio(ROOT/'docs/브랜드_사운드킷/synk-sound-notify.wav');notify*=.15/max(np.max(np.abs(notify)),1e-6);add_sfx(notify,28.25)
finish=audio(ROOT/'docs/브랜드_사운드킷/synk-sound-achieve.wav');finish*=.22/max(np.max(np.abs(finish)),1e-6);add_sfx(finish,42)
mix_audio[:int(.06*SR)]*=np.linspace(0,1,int(.06*SR))[:,None]
mix_audio[-int(1.1*SR):]*=np.linspace(1,0,int(1.1*SR))[:,None]
peak=np.max(np.abs(mix_audio));mix_audio*=min(1,.89/max(peak,1e-6))
audio_out=OUT/'soundtrack.wav'
with wave.open(str(audio_out),'wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((np.clip(mix_audio,-1,1)*32767).astype('<i2').tobytes())
final=OUT/'PULSE_app_demo_45s_v1.mp4'
subprocess.run([FF,'-y','-v','error','-i',str(silent),'-i',str(audio_out),'-c:v','copy','-c:a','aac','-b:a','192k','-af','loudnorm=I=-16:TP=-1.5:LRA=9','-ar','48000','-t','45','-movflags','+faststart',str(final)],check=True)
data={'video':str(final),'seconds':45,'size':[W,H],'fps':FPS,'app':'https://workspace.synk.im/pulse-app/?demo=film','capture':'headless Playwright, no computer-use','progress':'real app view with isolated test data; not production SSE timing evidence','music':'SYNK LAB Quiz 120 Tech-pop; existing licensed asset; 10.812–34.812 + 38.812–59.812','markers':{n:c.start/c.fps for n,c in clips.items()},'clicks':events,'segments':scenes,'paidGeneration':False}
(OUT/'render-manifest.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
# Review sheet uses actual final frames, no new artwork.
final_capture=cv2.VideoCapture(str(final))
for n in [0,75,180,360,480,600,750,900,1110,1290]:
 final_capture.set(cv2.CAP_PROP_POS_FRAMES,n);ok,f=final_capture.read()
 if not ok:raise ValueError('Missing final frame '+str(n))
 ok,buf=cv2.imencode('.jpg',f,[cv2.IMWRITE_JPEG_QUALITY,92]);(OUT/f'frame-{n:04}.jpg').write_bytes(buf.tobytes())
sheet=Image.new('RGB',(1600,5*475),(16,16,18));d=ImageDraw.Draw(sheet)
for i,n in enumerate([0,75,180,360,480,600,750,900,1110,1290]):
 im=Image.open(OUT/f'frame-{n:04}.jpg');im.thumbnail((780,439));x=(i%2)*800;y=(i//2)*475;sheet.paste(im,(x,y));d.text((x+10,y+444),f'{n/30:.1f}s',font=font(22),fill='white')
sheet.save(OUT/'review-sheet.jpg',quality=93)
shutil.copy2(OUT/'frame-0480.jpg',OUT/'poster.jpg')
reference_dir=Path(__file__).resolve().parent.parent/'검토'
reference_dir.mkdir(exist_ok=True)
for i,t in enumerate([0,4,11,14.5,18,23,27,34,42],1):
 final_capture.set(cv2.CAP_PROP_POS_FRAMES,round(t*FPS));ok,f=final_capture.read()
 if not ok:raise ValueError('Missing cut reference '+str(i))
 f=cv2.resize(f,(960,540),interpolation=cv2.INTER_AREA)
 ok,buf=cv2.imencode('.jpg',f,[cv2.IMWRITE_JPEG_QUALITY,87]);(reference_dir/f'S{i:02}.jpg').write_bytes(buf.tobytes())
print('FINAL',final,final.stat().st_size,flush=True)

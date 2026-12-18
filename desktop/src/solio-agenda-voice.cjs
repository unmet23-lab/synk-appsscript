'use strict';
// OS 마이크에서 한 번만 읽는다. 음성은 디스크, 렌더러, 서버로 보내지 않는다.
const {spawn}=require('node:child_process');
const {existsSync}=require('node:fs');
const path=require('node:path');
const {homedir}=require('node:os');
const failed=code=>Object.assign(new Error(code),{code});

// Windows waveIn을 쓰므로 Electron의 웹 권한을 넓히지 않아도 된다.
// stdin은 음성 경로와 분리된 내부 발화 검증용이다. IPC에서는 인자를 받지 않는다.
const SCRIPT=String.raw`
import sys,os,time
os.environ.update(HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',OMP_NUM_THREADS='2')
def record():
    import ctypes as c
    from ctypes import wintypes as w
    class Format(c.Structure):
        _pack_=1
        _fields_=[('tag',w.WORD),('channels',w.WORD),('rate',w.DWORD),('bytes',w.DWORD),('align',w.WORD),('bits',w.WORD),('extra',w.WORD)]
    class Header(c.Structure):
        _fields_=[('data',c.c_void_p),('size',w.DWORD),('recorded',w.DWORD),('user',c.c_size_t),('flags',w.DWORD),('loops',w.DWORD),('next',c.c_void_p),('reserved',c.c_size_t)]
    win=c.WinDLL('winmm.dll')
    fmt=Format(1,1,16000,32000,2,16,0)
    handle=c.c_void_p()
    buf=c.create_string_buffer(8*32000)
    hdr=Header(c.addressof(buf),len(buf))
    args=(handle,c.byref(hdr),c.sizeof(hdr))
    if win.waveInOpen(c.byref(handle),-1,c.byref(fmt),0,0,0):sys.exit(21)
    prepared=False
    try:
        if win.waveInPrepareHeader(*args):sys.exit(21)
        prepared=True
        if win.waveInAddBuffer(*args) or win.waveInStart(handle):sys.exit(21)
        until=time.monotonic()+8.5
        while not hdr.flags&1 and time.monotonic()<until:time.sleep(.04)
        win.waveInStop(handle)
        win.waveInReset(handle)
        if hdr.recorded<8000:sys.exit(21)
        return buf.raw[:hdr.recorded]
    finally:
        if prepared:
            win.waveInReset(handle)
            win.waveInUnprepareHeader(*args)
        win.waveInClose(handle)
pcm=record() if sys.argv[1]=='mic' else sys.stdin.buffer.read(320000)
import numpy as np
samples=np.frombuffer(pcm,dtype='<i2').astype(np.float32)/32768
if not len(samples) or np.max(np.abs(samples))<.004:sys.exit(22)
from faster_whisper import WhisperModel
for size in ('small','medium','base','large-v3'):
    try:
        model=WhisperModel(size,device='cpu',compute_type='int8',local_files_only=True,cpu_threads=3)
        break
    except Exception:pass
else:sys.exit(23)
segments,_=model.transcribe(samples,language='ko',beam_size=3,vad_filter=True,condition_on_previous_text=False)
text=' '.join(s.text.strip() for s in segments if s.no_speech_prob<.65).strip()
if not text:sys.exit(22)
sys.stdout.buffer.write(text.encode('utf-8'))
`;

function pythonPath(){
  const roots=[path.join(homedir(),'AppData','Local','Programs','Python'),process.env.ProgramFiles].filter(Boolean);
  for(const root of roots)for(const v of ['314','313','312','311','310']){
    const home=path.join(root,'Python'+v),bin=path.join(home,'python.exe');
    if(existsSync(bin)&&existsSync(path.join(home,'Lib','site-packages','faster_whisper','__init__.py')))return bin;
  }
  return null;
}
function createVoice({python=pythonPath,launch=spawn,timeoutMs=75000}={}){
  let active=null;
  function listen(pcm){
    if(active)return Promise.reject(failed('VOICE_BUSY'));
    const bin=python();
    if(!bin)return Promise.reject(failed('VOICE_SETUP'));
    return new Promise((resolve,reject)=>{
      const proc=launch(bin,['-I','-X','utf8','-c',SCRIPT,pcm?'sample':'mic'],{
        shell:false,windowsHide:true,cwd:path.dirname(bin),stdio:['pipe','pipe','ignore'],
        env:Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(USERPROFILE|LOCALAPPDATA|APPDATA|SYSTEMROOT|WINDIR|TEMP|TMP|PROGRAMDATA|HOMEDRIVE|HOMEPATH|HF_HOME|HUGGINGFACE_HUB_CACHE)$/i.test(k)))
      });
      let content='',settled=false;
      const finish=(code,text)=>{
        if(settled)return;
        settled=true;clearTimeout(timer);active=null;
        if(code){try{proc.kill();}catch{}reject(failed(code));}else resolve(text);
      };
      active=()=>finish('VOICE_CANCELLED');
      const timer=setTimeout(()=>finish('VOICE_TIMEOUT'),timeoutMs);
      proc.once('error',()=>finish('VOICE_SETUP'));
      proc.stdin.on('error',()=>{});
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data',s=>{content+=s;if(content.length>512)finish('VOICE_EMPTY');});
      proc.once('close',n=>{
        const text=content.trim().replace(/\s+/g,' ');
        finish(n===0&&text?null:n===21?'VOICE_MIC':n===22?'VOICE_EMPTY':'VOICE_SETUP',text);
      });
      proc.stdin.end(pcm);
    });
  }
  return {listen,stop:()=>active?.()};
}
module.exports={createVoice,pythonPath};

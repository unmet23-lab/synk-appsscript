import React from 'react';
import {AbsoluteFill,Audio,Img,OffthreadVideo,Sequence,staticFile,interpolate} from 'remotion';
import {말풍선 as Bubble, type 말풍선말} from './말풍선';
import {SfxTrack} from '../lib/SfxTrack';
import timing from './timing.json';

const d: Record<string,말풍선말>={
  s2:{at:1.6,to:3.34,ko:['이거 쓰세요.'],mean:'Үүнийг бариарай.',x:495,y:608,꼬리x:617,크기:76,뜻크기:59},
  s4:{key:'왜요',at:4.4,to:6.93,ko:['왜요?'],read:'Вэё?',mean:'Яагаад вэ?',x:637,y:603,꼬리x:620,크기:91,뜻크기:63,읽크기:61,최대폭:720},
  s7:{at:9.5,to:11.78,ko:['우산에 구멍이 났어요.'],mean:'Шүхэр цоорчихсон байна.',x:490,y:850,꼬리x:741,크기:68,뜻크기:53},
  s11:{at:17.2,to:19.1,ko:['이거 쓰세요.'],mean:'Үүнийг бариарай.',x:388,y:888,꼬리x:195,크기:73,뜻크기:55,최대폭:610}
};
const boundaries=[0,48,102,132,208,240,285,354,408,465,516,600];
const cues:[string,number,number,number][]=[
  ['rustle',10,16,.17],['tok',95,2,.5],['rustle',104,16,.22],
  ['tap',198,3,.47],['drip',212,4,.23],['drip',255,4,.98],['squish',259,12,.68],
  ['pop',354,2,.34],['wobble',358,25,.25],['rustle',415,15,.36],['splash',473,20,.54],['tok',483,2,.45],['drip',562,4,.92],['tap',567,3,.57]
];
const clamp={extrapolateLeft:'clamp',extrapolateRight:'clamp'} as const;
export const Rain:React.FC<{scene:boolean;proof:boolean}>=({scene,proof})=>{
  const begin=scene?132:0,end=scene?285:600;
  const sounds=cues.map(([name,at,len,v]):[string,number,number,number]=>[name,scene?at:at===255?250:at===259?253:at,len,v]).filter(([,at])=>at>=begin&&at<end).map(([name,at,len,volume])=>({
    id:name+at,src:'sfx/'+name+'.wav',fromFrame:at-begin,atSec:(at-begin)/30,durationFrames:len,
    durSec:len/30,volume,fadeInFrames:0,fadeOutFrames:Math.min(2,len-1),layer:'사건' as const
  }));
  return <AbsoluteFill style={{backgroundColor:'#3c5260'}}>
    {timing.map(({id,trim,speed},i)=>{
      const from=!scene&&id==='s7'?258:boundaries[i],to=!scene&&id==='s6'?258:boundaries[i+1];
      if(from<begin||from>=end)return null;
      const w=d[id];
      return <Sequence key={id} from={from-begin} durationInFrames={to-from}>
        {proof ? <Img src={staticFile('proof/'+id+'.jpg')} style={{width:'100%',height:'100%'}}/> :
          id==='s6' ? <>
            <Sequence durationInFrames={scene?19:13}><OffthreadVideo playbackRate={scene ? .46 : .69} src={staticFile('vid/s6.mp4')} muted style={{width:'100%',height:'100%'}}/></Sequence>
            <Sequence from={scene?19:13}><OffthreadVideo src={staticFile('vid/s6.mp4')} muted trimBefore={24} style={{width:'100%',height:'100%'}}/></Sequence>
          </> : <OffthreadVideo src={staticFile('vid/'+id+'.mp4')} muted trimBefore={trim} playbackRate={speed} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}
        {w&&<Bubble w={{...w,at:w.at-from/30,to:w.to-from/30,표정먼저:.3}}/>}
        {w&&!proof&&<Sequence from={Math.round(w.at*30)-from+11}><Audio src={staticFile('vo/'+id+'.wav')}/></Sequence>}
      </Sequence>
    })}
    {!proof&&<>
      <SfxTrack cues={sounds} sourceFps={30}/>
      <Audio src={staticFile('bgm.wav')} trimBefore={begin} volume={i=>interpolate(i+begin,[0,6,48,58,95,115,133,142,178,191,235,253,275,292,350,365,458,472,504,520,559,574,599],[0,.14,.14,.058,.058,.13,.13,.048,.048,.14,.13,.025,.11,.052,.052,.14,.14,.05,.12,.077,.077,.105,0],clamp)}/>
    </>}
  </AbsoluteFill>
};

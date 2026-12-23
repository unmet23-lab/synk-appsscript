import React from 'react';
import {AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {shots, lesson, frame, timing, useFraming} from './data';
import {DoorThought} from './DoorThought';
import {말풍선 as Bubble} from './말풍선';
import {SfxTrack, type SfxCueItem} from '../lib/SfxTrack';
import track from '../sfx_트랙.json';
import {KO} from '../lib/fonts';

const clamp = {extrapolateLeft:'clamp',extrapolateRight:'clamp'} as const;
const total = frame(shots[shots.length-1].to);
const effects: [string,number,number,number][] = [
  ['dingdong',0.2,1.25,0.32],['tap',0.9,0.12,0.6],['wobble',1.66,0.88,0.26],
  ['rustle',3.11,0.48,0.18],['pop',4.96,0.08,0.4],['slide',7.05,0.43,0.34],['tok',7.44,0.07,0.5],
  ['ov_aeffcc6c_door-open',10.53,1.12,0.095],['tap',12.4,0.12,0.42],
  ['tok',13.52,0.07,0.56],['tok',15.48,0.07,0.35],['steps',16.76,0.84,0.3],['ding',18.4,0.5,0.31],['tap',20.76,0.12,0.36]
];
const events = track.events as SfxCueItem[];
const fullTrack:SfxCueItem[] = [
  ...events.filter(e=>e.id!=='room').map(e=>({...e,fromFrame:e.id==='no'?307:e.fromFrame+225,atSec:e.id==='no'?307/30:e.fromFrame/30+7.5})),
  {...events[1],id:'closer',shotId:'s9',fromFrame:468,atSec:15.6,durationFrames:34,durSec:34/30,volume:0.085},
  ...effects.map(([name,at,duration,volume],i)=>({
    id:name+i, atSec:at,fromFrame:frame(at),durationFrames:frame(duration),durSec:duration,
    src:'sfx/'+name+'.wav',volume,fadeInFrames:0,fadeOutFrames:Math.min(3,frame(duration)-1),layer:'사건' as const
  }))
];
const plaque:Record<string,[number,number,number]> = {
  s8:[739,813,250], s9:[937,770,131], s10:[988,731,128], s11:[710,807,78]
};
const Sign:React.FC<{id:string}>=({id})=>{
  const f=useCurrentFrame();
  if (!plaque[id] || (id==='s8' && f<31)) return null;
  const [x,y,w]=plaque[id];
  return <div style={{position:'absolute',left:x-w/2,top:y-w*0.31,width:w,height:w*0.62,
    color:'#44220f',fontFamily:KO,fontWeight:900,fontSize:w*0.255,lineHeight:1.02,textAlign:'center',
    whiteSpace:'pre',display:'grid',placeItems:'center',borderRadius:'50%',background:'radial-gradient(ellipse, rgba(255,211,133,.91) 40%,rgba(253,198,109,.76) 61%,transparent 72%)'}}>{'영업\n종료'}</div>;
};
const Thought:React.FC<{id:string}>=({id})=>{
  if(id==='s3')return <Sequence from={56} durationInFrames={18}><AbsoluteFill style={{transform:'translate(407px, 257px)'}}><DoorThought crossed={false}/></AbsoluteFill></Sequence>;
  if(id==='s7') return <><Sequence from={3} durationInFrames={11}><DoorThought crossed={false}/></Sequence>
    <Sequence from={14} durationInFrames={26}><DoorThought crossed/></Sequence></>;
  if(id==='s9')return <Sequence from={17} durationInFrames={24}>
    <AbsoluteFill style={{transform:'translate(42px, 236px) scale(.83)'}}><DoorThought crossed={id==='s9'}/></AbsoluteFill>
  </Sequence>;
  return null;
};
export const Film:React.FC<{proof?:boolean}>=({proof=false})=>(
  <AbsoluteFill style={{backgroundColor:'#211712'}}>
    {shots.map(({id,at,to})=><Sequence key={id} from={frame(at)} durationInFrames={frame(to)-frame(at)}>
      {proof ? <Img src={staticFile('proof/'+id+'.jpg')} style={{width:'100%',height:'100%'}}/> : <VideoView id={id} {...timing[id]} src={staticFile('vid/'+id+'.mp4')} muted={id!=='s3'} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}
      {id==='s10' && <AbsoluteFill style={{background:'linear-gradient(to bottom,rgba(23,27,44,.08) 0%,rgba(23,27,44,.09) 58%,transparent 70%,rgba(22,32,56,.06) 76%,rgba(24,31,50,.55) 83%,rgba(25,33,49,.54) 100%)'}}/>}
      {id==='s11' && <AbsoluteFill style={{background:'linear-gradient(to bottom,transparent 72%,rgba(24,31,50,.31) 82%,rgba(25,33,49,.38) 100%)'}}/>}
      <Sign id={id}/><Thought id={id}/>
    </Sequence>)}
    <Bubble w={{at:3.5,to:4.94,ko:[lesson.ko],mean:'',x:655,y:625,꼬리위:true,꼬리x:567,크기:78,최대폭:529}}/>
    <Bubble w={{at:5.56,to:7.49,ko:[],mean:'Хаалгыг нь хаагаад\nөгөх үү?',x:488,y:344,꼬리x:502,뜻크기:63,한문장:true,최대폭:812}}/>
    <Bubble w={{key:lesson.key,at:lesson.at,to:lesson.to,표정먼저:0,ko:[lesson.ko],read:lesson.read,mean:lesson.meaning,x:488,y:548,꼬리x:610,크기:87,읽크기:66,뜻크기:62,최대폭:812}}/>
    <Bubble w={{at:19.1,to:21.3,ko:[lesson.ko],mean:lesson.meaning,x:466,y:703,꼬리x:546,크기:83,뜻크기:59,최대폭:765}}/>
    <Sequence from={frame(19.42)}><Audio src={staticFile('vo/s11.wav')}/></Sequence>
    <Audio src={staticFile('bgm.wav')} volume={i=>interpolate(i,[0,5,93,104,157,170,272,282,306,325,556,574,618,total],[0,.14,.14,.058,.058,.15,.15,.021,.021,.115,.115,.046,.046,0],clamp)}/>
    {Array.from({length:5},(_,n)=><Sequence key={n} from={150*n} durationInFrames={Math.min(150,total-n*150)}>
      <SfxTrack cues={[events[0]]} sourceFps={30}/>
    </Sequence>)}
    <SfxTrack cues={fullTrack} sourceFps={30} duckRanges={[{fromFrame:104,toFrame:157},{fromFrame:582,toFrame:619}]}/>
  </AbsoluteFill>
);




const VideoView = ({id,style,...props}: React.ComponentProps<typeof OffthreadVideo> & {id: string}) =>
  <OffthreadVideo delayRenderTimeoutInMilliseconds={120000} delayRenderRetries={2} {...props} style={{...style,...useFraming(id)}}/>;

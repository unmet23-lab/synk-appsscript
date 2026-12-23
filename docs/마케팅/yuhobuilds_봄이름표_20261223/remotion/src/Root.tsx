import {Sound} from './Sound';

import {AbsoluteFill, Composition, Sequence, useCurrentFrame} from 'remotion';
import {Ending} from './lib/Ending';
import {KO, MONO} from './lib/fonts';
import './lib/fonts';
const ink='#151515', paper='#fffdf6', butter='#ffe37a';
const clip=(n:number)=>Math.max(0,Math.min(1,n));
const ease=(n:number)=>1-(1-clip(n))**3;
const strokes=['M-105 -179 V-70','M105 -179 V-70','M-105 -124 H105','M-105 -70 H105','M0 -12 V23','M-154 23 H154','M-101 87 V179','M-101 87 H101 V179','M-101 179 H101'];
const start=[[-64,-45, -16],[85,-3,17],[-43,65,-8]];
const times=[24,48,6], labels=['조립','한 획씩','끝 획만'];
const Glyph=({mode,f}:{mode:number;f:number})=><g fill="none" stroke={ink} strokeWidth={38} strokeLinecap="round" strokeLinejoin="round">
 {strokes.map((d,i)=>{
 const group=i<4?0:i<6?1:2;
 const k=mode===0?clip((24-f)/(24-group*5)):0;
 const [x,y,r]=start[group];
 const prog=mode===1?clip(f*9/48-i):mode===2&&i===8?clip(f/6):1;
 return prog>0?<path key={d} d={d} transform={k?'translate('+x*k+' '+y*k+') rotate('+r*k+')':undefined} pathLength={1} strokeDasharray={prog>=1?undefined:prog+' 2'}/>:null;
 })}
</g>;
const Clock=({f}:{f:number})=><g>
 {Array.from({length:31},(_,i)=><path key={i} d={'M'+(115+27*i)+' 0 v'+(i%10?10:28)} stroke={paper} strokeWidth={i%10?2:5} opacity={i%10?.45:1}/>)}
 <path d={'M115 -10 h'+f*9} stroke={butter} strokeWidth={6}/>
 <circle cx={115+f*9} cy={-10} r={13} fill={butter}/>
 {[0,1,2,3].map(i=><text key={i} x={115+270*i} y={75} fontSize={44} fill={paper} fontFamily={MONO}>{i}</text>)}
</g>;
const Tag=({mode,f,scale=1}:{mode:number;f:number;scale?:number})=><g transform={'scale('+scale+')'}>
 <rect x={-328} y={-351} width={656} height={724} rx={72} fill="#ab9854"/>
 <rect x={-328} y={-362} width={656} height={724} rx={72} fill={butter}/>
 <rect x={-305} y={-339} width={610} height={678} rx={54} fill="none" stroke="#9d8445" strokeWidth={3} strokeDasharray="12 9"/>
 <rect x={-78} y={-309} width={156} height={36} rx={18} fill={ink}/>
 <path d="M-44 -288 L-44 -405 Q0 -450 44 -405 L44 -288" stroke="#dad9d0" strokeWidth={18} fill="none"/>
 <g transform="translate(0 24)"><Glyph mode={mode} f={f}/></g>
</g>;
const Film=()=>{const frame=useCurrentFrame();
 const mode=frame<90?0:frame<180?1:2;
 const f=frame<90?frame:frame<180?frame-90:frame-180;
 const together=frame>=270;
 const spread=mode===0?ease((f-36)/17):0;
 const focus=mode===0?1+.05*ease(f/24)-.616*spread:mode===1?.91+.12*f/90:1;
 const at=frame<360?frame-270:frame<387?6:frame<444?24:frame<510?48:frame<600?(frame-510)%90:48;
 const t=Math.max(0,Math.min(89,together?at:f));
 const head=mode===0?'짧은 컷엔?':!together?(mode+1)+' / 3\u2003'+labels[mode]:frame<360?'같은 3초':frame<510?'멈춰 보기' :'첫 3초 비교표';
 if(frame>=180 && frame<270){
 const v=frame-180;
 const shift=68*Math.sin(v/22);
 return <AbsoluteFill style={{background:butter,fontFamily:KO}}>
 <svg viewBox="0 0 1080 1920" textAnchor="middle" fontWeight={850}>
 <text x={510} y={520} fontSize={78} fill={ink}>3 / 3　끝 획만</text>
 <g transform={'translate('+(510+shift)+' 842) scale('+(1.32+.16*v/90)+')'}>
 <Glyph mode={2} f={v}/>
 <path d={'M-102 222 h'+204*ease((v-8)/47)} stroke={ink} strokeWidth={6}/>
 <circle cx={-102+204*ease((v-8)/47)} cy={222} r={9} fill={ink}/></g>
 <rect x={160} y={1230} rx={48} width={700} height={152} fill={ink}/>
 <text x={510} y={1332} fontSize={69} fill={paper}>{v<6?'끝 획만':'완성 0.2초'}</text>
 </svg></AbsoluteFill>;
 }
 if(frame>=360 && frame<510){
 const idx=frame<387?2:frame<444?0:1;
 const k=idx===2?(frame-360)/27:idx===0?(frame-387)/57:(frame-444)/66;
 const point=times[idx];
 return <AbsoluteFill style={{background:idx===0?ink:paper,fontFamily:KO}}>
 <svg viewBox="0 0 1080 1920" textAnchor="middle" fontWeight={850}>
 <text x={510} y={516} fill={idx===0?paper:ink} fontSize={68}>멈춰 보기　{labels[idx]}</text>
 <g transform={'translate('+(424+k*172)+' 822) rotate('+(-5+k*9)+') scale('+(1+.10*k)+')'}>
 <rect x={-238} y={-218} width={476} height={436} rx={64} fill={butter}/>
 <g transform="scale(.88)"><Glyph mode={idx} f={point}/></g></g>
 <g transform="translate(198 1125)">
 {Array.from({length:49},(_,j)=><path key={j} d={'M'+j*13+' -8 v'+(j%6===0?23:12)} stroke={idx===0?paper:ink} strokeWidth={j<=point?4:2} opacity={j<=point?1:.25}/>)}
 <path d={'M0 -20 h'+point*13} stroke={idx===0?butter:ink} strokeWidth={5}/>
 <circle cx={point*13} cy={-20} r={11} fill={idx===0?butter:ink}/></g>
 <text x={510} y={1250} fontSize={129} fill={idx===0?butter:ink}>{(point/30).toFixed(1)}초</text>
 <text x={510} y={1380} fontSize={55} fill={idx===0?paper:ink}>{point} 프레임</text>
 </svg></AbsoluteFill>;
 }
 if(frame>=510){
 const short=frame<600, place=short?2:1, u=frame-(short?510:600);
 return <AbsoluteFill style={{background:short?ink:paper,fontFamily:KO}}>
 <svg viewBox="0 0 1080 1920" width="1080" height="1920" textAnchor="middle" fontWeight={850}>
 <text x={510} y={516} fill={short?paper:ink} fontSize={73}>{short?'짧은 컷엔':'긴 컷엔'}</text>
 <g transform={'translate('+(430+160*clip(u/(short?89:59)))+' 861) rotate('+(-4+u/9)+')'}><Tag mode={place} f={u} scale={.61+.10*clip(u/(short?88:59))}/></g>
 <text x={510} y={1245} fill={short?butter:ink} fontSize={91}>{short?'끝 획만':'한 획씩'}</text>
 <text x={510} y={1365} fill={short?paper:ink} fontSize={68}>{short?'0.2초':'1.6초'}</text>
 <path d={'M270 1410 h'+480*clip(u/(short?89:59))} stroke={short?butter:ink} strokeWidth={6} />
 </svg></AbsoluteFill>;
 }
 return <AbsoluteFill style={{background:ink,fontFamily:KO}}>
 <svg viewBox="0 0 1080 1920" width="1080" height="1920" textAnchor="middle" fontWeight={850}>
 <defs><radialGradient id="shade"><stop stopColor="#41403c"/><stop offset="1" stopColor="#101010"/></radialGradient></defs>
 <rect width={1080} height={1920} fill="url(#shade)"/>
 <text x={together?390:510} y={515} fill={paper} fontSize={head.length>8?57:72} letterSpacing={-4}>{head}</text>
 {!together?<g transform={'translate('+(510-274*spread)+' 887) scale('+focus+') rotate('+(mode===0?(-5*(1-ease(f/24))):mode===1?(-6+f/9):0)+')'}>
 <Tag mode={mode} f={t} scale={.77}/>
 </g>:labels.map((s,i)=><g key={s} transform={'translate(0 '+(655+220*i)+')'}>
 <text x={230} y={21} fill={paper} fontSize={56}>{s}</text>
 <g transform="translate(510 0)"><rect x={-94} y={-94} width={188} height={188} rx={38} fill={butter}/><g transform="scale(.33)"><Glyph mode={i} f={t}/></g></g>
 <text x={810} y={23} fill={t>=times[i]?butter:'#aaa'} fontSize={61}>{t>=times[i]?(times[i]/30).toFixed(1)+'초':'…'}</text>
 </g>)}
 <g transform="translate(40 1250) scale(.9)"><Clock f={t}/></g>
 <text x="510" y="1400" fill={butter} fontSize={55}>{together?'영상 시간  ':''}{(t/30).toFixed(2)}초</text>
    {mode===0 && f>=36?<g>
 {[1,2].map(i=>{
 const p=ease((f-36-7*i)/8);
 const n=i===1?Math.max(0,f-40):Math.max(0,f-63);
 return p>0?<g key={i} transform={'translate('+(236+274*i+130*(1-p))+' '+(887-42*(1-p))+')'} opacity={1}>
 <Tag mode={i} f={n} scale={.334*(.88+.12*p)}/></g>:null;})}
 <text x={236} y={1160} fontSize={46} opacity={ease((f-45)/5)} fill={butter}>0.8초</text>
 {labels.map((s,i)=><text key={s} x={236+i*274} y={1095} fill={i===0?butter:paper} fontSize={50} opacity={ease((f-45-7*i)/6)}>{s}</text>)}
 </g>:null}
 {together?<text x={793} y={526} fontSize={48} fill={paper}>모양 완성</text>:null}
 {!together && f>=times[mode] && (mode!==0||f<36)?<g transform={'translate(510 1120) scale('+(.55+.45*ease((f-times[mode])/7))+')'}><text fill={ink} fontSize={48}>{'완성  '+(times[mode]/30).toFixed(1)+'초'}</text></g>:null}
 {frame>=270?times.map((v,i)=><circle key={i} cx={40+.9*(115+v*9)} cy={1241} r={12} fill={butter} stroke={ink} strokeWidth={4}/>):null}
 </svg></AbsoluteFill>};
const Program=()=> <><Sequence durationInFrames={666}><Film/></Sequence><Sound/><Sequence from={660}><Ending channel="yuhobuilds"/></Sequence></>;
export const RemotionRoot=()=> <><Composition id="SpringTag" component={Program} width={1080} height={1920} fps={30} durationInFrames={726}/><Composition id="FirstLook" component={Program} width={1080} height={1920} fps={30} durationInFrames={90}/></>;

// 납품 보너스 꾸러미 · 손님 전체 받기 서버 시험이 함께 쓰는 준비(12-18): 빈 임시 폴더의 회사 서버, 합성 관리자 세션,
// 손님 의뢰 하나(쿠키 · CSRF · 직원 동작 · 꾸러미 전용 올리기 · 납품 넣기)와 STORE ZIP 읽기. 시험 파일이 아니라 node --test가 따로 돌리지 않는다.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createCompanyApp} from './server.mjs';

export const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
export const mp4=(size=32)=>Buffer.concat([Buffer.from([0,0,0,0x18]),Buffer.from('ftypmp42'),Buffer.alloc(Math.max(12,size-12))]);
export const ANSWERS={name:'오미톡 오미자 스파클링',kind:'food',channels:['shorts'],package:'s15',audience:'운동 끝나고 목마른 20대',oneThing:'한 캔에 맛이 다섯 번 바뀐다',action:'buy',screenText:'다섯 가지 맛, 톡.',avoid:[],win:'story',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{}};

export async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-bonus-'));let offset=0,frozen=null;
  // freeze(): 시험 시계를 지금에 세운다 — 그 뒤로는 advance만 시간을 옮겨, 실행 시간이 경계 시험에 섞이지 않는다(3회차 아스트라).
  const clock=()=>new Date((frozen??Date.now())+offset).toISOString();
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,clock});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  const admin=app.store.createUser({name:'관리자 비공개이름',email:'founder@pulse-synthetic.test',role:'admin'});
  const token=app.store.mint('session',admin.id,{csrfToken:'staff-csrf'},120);
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const parse=async response=>{const raw=Buffer.from(await response.arrayBuffer());let data=null;try{data=JSON.parse(raw.toString('utf8'));}catch{}return {status:response.status,data,raw,text:raw.toString('utf8'),headers:response.headers};};
  const staff=async(path,{body,raw,headers={}}={})=>parse(await fetch(base+path,{method:body===undefined&&raw===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,'X-CSRF-Token':'staff-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))}));
  async function order(extra={}){
    const jar=new Map();
    const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
    const cookie=()=>[...jar].map(([k,v])=>`${k}=${v}`).join('; ');
    const call=async(path,{body,csrf='',form,headers={}}={})=>{const response=await fetch(base+path,{method:body===undefined&&form===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:cookie()}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(form!==undefined?{'Content-Type':'application/x-www-form-urlencoded'}:{}),...headers},body:form!==undefined?new URLSearchParams(form).toString():body===undefined?undefined:JSON.stringify(body)});remember(response);return parse(response);};
    const draft=(await call('/pulse/api/request/start',{body:{}})).data.draft;
    const sent=await call('/pulse/api/request/submit',{body:{answers:{...ANSWERS,...extra}},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
    const id=sent.data.projectId;let row=(await staff('/api/client-projects/'+id+'/studio')).data.project;
    const refresh=async()=>{row=(await staff('/api/client-projects/'+id+'/studio')).data.project;return row;};
    const act=async(body,expected=200)=>{await refresh();const result=await staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,expected,JSON.stringify(result.data));if(expected===200)row=result.data.project;return result;};
    const room=async()=>(await call('/pulse/api/project')).data;
    const upload=async(name,{bytes=png,type='image/png',purpose='bonus'}={})=>{await refresh();return staff(`/api/client-projects/${id}/studio/media`,{raw:bytes,headers:{'Content-Type':type,'X-File-Name':encodeURIComponent(name),'X-Project-Revision':String(row.revision),...(purpose?{'X-Studio-Purpose':purpose}:{})}});};
    const file=async(name,options={})=>{const result=await upload(name,options);assert.equal(result.status,201,JSON.stringify(result.data));row=result.data.project;return result.data.asset;};
    await act({action:'request_confirm'});
    // 납품: 승인한 시안 + 최종본 한 편(파일)과 외부 링크 하나(파일이 있는 판의 주소는 손님 묶음에 싣지 않는다 — 이 판은 주소만).
    async function deliver({bytes=mp4(),label='15초 본편',confirmed=true,link=true}={}){
      const media=await file('직원 원본 내부이름 final.mp4',{bytes,type:'video/mp4',purpose:''}),current=app.store.get('clientProjects',id),previewId=randomUUID(),at=clock();
      const {id:mediaId,diskName,fileName,mimeType,byteSize}=current.studio.assets.find(asset=>asset.id===media.id);
      const request={...current.studio.request,...(confirmed?{payment:{status:'confirmed',channel:'kmong',amount:290000,confirmedAt:at}}:{})};
      const versions=[...current.versions,{id:previewId,kind:'preview',label:'시안 1',url:'https://example.test/preview',createdAt:at,approvedAt:at},{id:randomUUID(),kind:'final',label,media:{id:mediaId,diskName,fileName,mimeType,byteSize},guide:'릴스에 그대로 올려 주세요',createdAt:at,approvedPreviewId:previewId},...(link?[{id:randomUUID(),kind:'final',label:'자막 파일',url:'https://example.test/final.srt',guide:'',createdAt:at,approvedPreviewId:previewId}]:[])];
      app.store.put('clientProjects',id,{...current,stage:'delivered',revision:current.revision+1,updatedAt:at,versions,studio:{...current.studio,request}});
      await refresh();
    }
    return {id,act,refresh,room,call,upload,file,deliver,row:()=>app.store.get('clientProjects',id),token:()=>jar.get('synk_pulse_session')};
  }
  return {app,base,staff,order,advance:ms=>{offset+=ms;},freeze:()=>{frozen=Date.now();}};
}
// ZIP 끝 목록에서 항목 이름과 내용을 읽는다(압축 없는 STORE).
export function zipEntries(buffer){
  const end=buffer.length-22;assert.equal(buffer.readUInt32LE(end),0x06054b50);
  const count=buffer.readUInt16LE(end+10);let at=buffer.readUInt32LE(end+16);const out=new Map();
  for(let i=0;i<count;i+=1){const size=buffer.readUInt32LE(at+20),nameLength=buffer.readUInt16LE(at+28),local=buffer.readUInt32LE(at+42),name=buffer.subarray(at+46,at+46+nameLength).toString('utf8');const dataAt=local+30+buffer.readUInt16LE(local+26);out.set(name,buffer.subarray(dataAt,dataAt+size));at+=46+nameLength;}
  return out;
}
export async function filled(o,{reel=true}={}){
  const thumbs=[];for(const n of [1,2,3])thumbs.push((await o.file(`직원 썸네일 원본 ${n}.png`)).id);
  const reelId=reel?(await o.file('직원 릴스 원본.mp4',{bytes:mp4(),type:'video/mp4'})).id:'';
  return {reel:reelId,thumbnails:thumbs,captions:['첫 번째 캡션','두 번째 캡션','세 번째 캡션'],hashtags:'#오미톡 #스파클링'};
}

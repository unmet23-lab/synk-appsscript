// 컷별 진행 · 입금 알림 서버 시험이 함께 쓰는 준비(12-24): 실제 회사 서버에서 의뢰 하나를 방향 → 글 콘티 → 결제 → 장면 이미지 승인까지 손님과 직원의 진짜 길로 보낸다.
// 시험 파일이 아니라 node --test가 따로 돌리지 않는다. 계좌는 모두 합성이다.
import assert from 'node:assert/strict';
import {fixture as base,mp4} from './pulse-bonus-fixture.mjs';

export const GUIDE='합성 시험 안내\n받는 계좌: 합성은행(시험용) 000-0000-0000-00\n예금주: 합성 이름';
// 지문이 서로 다른 작은 MP4.
export const clipBytes=n=>{const bytes=Buffer.from(mp4(64));bytes.writeUInt32BE(n,40);return bytes;};
export const pngBytes=n=>Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'),Buffer.from([n])]);

export async function fixture(t){
  const f=await base(t);
  async function room(extra={}){
    const o=await f.order(extra),photo=extra.package==='photo';
    const studio=()=>o.row().studio;
    const customer=async(body,expected=200)=>{const state=await o.room(),result=await o.call('/pulse/api/studio',{body:{revision:state.project.revision,...body},csrf:state.csrf});assert.equal(result.status,expected,JSON.stringify(result.data));return result;};
    const seen=async()=>(await o.room()).project.studio;
    const open=async assetId=>(await o.call('/pulse/api/studio/media/'+assetId)).status;
    const live=async()=>(await o.call('/pulse/api/live')).data.notifications;
    const cut=async(n,name=`내부 작업 이름 ${n}.mp4`)=>(await o.file(name,{bytes:clipBytes(n),type:'video/mp4',purpose:'cut'})).id;
    const day=ahead=>new Date(Date.parse(f.app.clock?.()||new Date().toISOString())+9*3600000+ahead*86400000).toISOString().slice(0,10);
    const direct=async()=>{
      const a=(await o.file('방향 가.png',{bytes:pngBytes(1),purpose:''})).id,b=(await o.file('방향 나.png',{bytes:pngBytes(2),purpose:''})).id;
      const option=(assetId,name)=>({name,sentence:'맛을 설명하려다 말을 다섯 번 바꿔요.',flow:[{at:'0:00',text:'경기가 끝나고'}],why:'대사로 풀려요.',assetId,recommended:false});
      await o.act({action:'propose_direction',lead:'두 방향으로 나눴어요.',options:[option(a,'아니, 잠깐'),option(b,'톡')],modelId:'M11',price:photo?99000:290000,dueDate:day(12),revisions:2});
      await customer({action:'answer_direction',optionId:(await seen()).request.directionProposal.options[0].id});
    };
    const scene=async(n,{id,visibility='customer'}={})=>{
      const image=(await o.file(`장면 ${n}.png`,{bytes:pngBytes(10+n),purpose:''})).id;
      await o.act({action:'save_scene',...(id?{id}:{}),title:'컷 '+n,description:'벤치 위 캔',narration:'',screenText:'',duration:3,visibility,assetId:image});
      return id||studio().scenes.at(-1).id;
    };
    const round=()=>studio().request.rounds.at(-1).round;
    const send=async(kind)=>{await o.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:'',...(kind?{kind}:{})});return round();};
    const approve=async()=>customer({action:'approve_draft',round:round(),terms:true});
    const ask=(guide=GUIDE,amount=photo?99000:290000)=>o.act({action:'payment_request',guide,amount});
    // 결제 차례까지: 영상은 글 콘티 승인, 사진은 결제 전 첫 장 승인.
    async function toPay({scenes=3}={}){
      // 사진 상품은 방향 대신 모델만 확인받는다.
      if(photo){await o.act({action:'propose_model',modelId:'M11',note:''});await customer({action:'answer_model',accept:true});}else await direct();
      const ids=[];for(let n=1;n<=(photo?1:scenes);n+=1)ids.push(await scene(n));
      await send(photo?'':'script');await approve();return ids;
    }
    async function toMake(options){const ids=await toPay(options);await ask();await o.act({action:'payment_confirm'});if(!photo){await send();await approve();}return ids;}
    const forNow=()=>studio().request.approvedAt;
    const cuts=(list,expected=200)=>o.act({action:'make_cuts',for:forNow(),cuts:list},expected);
    const show=(list,expected=200)=>o.act({action:'make_cuts_show',for:forNow(),cuts:list},expected);
    return {...o,studio,customer,seen,open,live,cut,direct,scene,send,approve,ask,toPay,toMake,forNow,cuts,show,round};
  }
  return {...f,room};
}

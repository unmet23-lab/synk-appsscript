// 브라우저 시험의 가짜 계정 서버가 기록 길(synk-learning?view=trail…)에 리허설 서버와 같은 검사 · 같은 접기로 답하게 한다.
import {fileURLToPath} from 'node:url';
import {localAtlas} from '../local-atlas.mjs';
import {openRehearsalTrail} from '../rehearsal-trail.mjs';

export async function openTrailFixture(accountId){
 const host=await openRehearsalTrail({root:fileURLToPath(new URL('../',import.meta.url)),devOut:await localAtlas(),keys:{}}),account={id:accountId};
 return {
  // 계정의 학습 동의를 바꾸고 { enabled, revision }을 준다 — 동의가 바뀌면 판이 오른다.
  async consent(enabled){return (await host.handle({account,path:'trail-control',method:'POST',body:Buffer.from(JSON.stringify({action:'consent',enabled}))})).body.learning;},
  // Playwright 요청 하나에 답한다.
  reply(request){
   const query=new URL(request.url()).searchParams,path=query.get('view');query.delete('view');
   return host.handle({account,path,method:request.method(),query,body:request.postDataBuffer()??undefined,headers:new Headers(request.headers())});
  },
 };
}

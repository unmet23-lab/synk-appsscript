import test from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from '../../../../../tests/lib/큰견줌.cjs';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createCompanyApp} from './server.mjs';
import {emptyCastingSelection} from './pulse-strategy.mjs';

const companyDir=dirname(fileURLToPath(import.meta.url));
const projectDraft={title:'합성 모델 선택 시험',customerName:'합성 고객',contact:'SYNTHETIC-PRIVATE-CONTACT',summary:'캐스팅 API 시험',terms:'합성 합의',internalNotes:'SYNTHETIC-PRIVATE-STAFF',nextStep:'모델 선택',dueDate:'2026-12-01',nextContactDate:''};
const strategyDraft={objective:'brand',product:'합성 제품',audience:'합성 고객',channels:['instagram'],primaryPromise:'오래 쓰는 제품',value1:'편안함',evidence1:'합성 내구성 시험 장면',value2:'튼튼함',memoryHook:'제품 이름',desiredAction:'자세히 보기'};
// voice는 11-03에 뺀 목소리 칸이다(유호님 「둘 다 전부 빼기」): 키는 남고 값은 늘 비어 있다.
const selection={modelId:'F12',hair:'wave',makeup:'natural',jacket:'blazer',top:'shirt',bottom:'trousers',voice:'',earrings:'stud',ring:'simple',outfit:'',notes:'밝은 분위기'};

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-casting-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null};
  let app,base;
  async function start(){app=createCompanyApp(options);const address=await app.start();base='http://127.0.0.1:'+address.port;}
  t.after(async()=>{if(app)await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.match(directory,/synk-pulse-casting-/);await rm(directory,{recursive:true,force:true});});
  await start();
  const owner=app.store.createUser({name:'합성 담당자',email:'owner@pulse-casting-synthetic.test',role:'member',teamId:'a'});
  const token=app.store.mint('session',owner.id,{csrfToken:'casting-staff-csrf'},10);
  async function request(path,{body,customer=null,anonymous=false}={}){
    const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(customer?{Cookie:customer.cookie}:anonymous?{}:{Cookie:'synk_company_session='+token}),...(body===undefined?{}:{Origin:app.origin,'Content-Type':'application/json',...(customer?{'X-Pulse-CSRF':customer.csrf}:{'X-CSRF-Token':'casting-staff-csrf'})})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const bytes=Buffer.from(await response.arrayBuffer()),text=bytes.toString('utf8');return {status:response.status,headers:response.headers,bytes,text,data:response.headers.get('content-type')?.startsWith('application/json')&&text?JSON.parse(text):null};
  }
  async function create(){const result=await request('/api/client-projects',{body:projectDraft});assert.equal(result.status,201,result.text);return result.data.project;}
  async function invite(row){
    const issued=await request('/api/client-projects/'+row.id+'/invite',{body:{revision:row.revision}});assert.equal(issued.status,200,issued.text);
    const opened=await request('/pulse/api/open',{anonymous:true,body:{invite:issued.data.invite}});assert.equal(opened.status,200,opened.text);
    return {cookie:opened.headers.get('set-cookie').split(';')[0],csrf:opened.data.csrf,project:opened.data.project};
  }
  const studio=(row,body)=>request('/api/client-projects/'+row.id+'/studio',{body:{revision:row.revision,...body}});
  const customerStudio=(customer,row,body)=>request('/pulse/api/studio',{customer,body:{revision:row.revision,...body}});
  return {get app(){return app;},request,create,invite,studio,customerStudio,async restart(){await app.stop();await start();}};
}

test('customer casting saves reach staff, persist after restart, keep the confirmed plan and preserve reviewed history',async t=>{
  const f=await fixture(t);const created=await f.create(),customer=await f.invite(created);let row=customer.project;
  assert.deepEqual(row.studio.strategy.data.castingSelection,emptyCastingSelection());
  // 캐시에 남은 옛 고객 화면은 목소리 B를 함께 보낸다 — 받되 비워서 저장한다.
  let result=await f.customerStudio(customer,row,{action:'save_strategy',strategy:{...strategyDraft,castingSelection:{...selection,voice:'B'}}});
  assert.equal(result.status,200,result.text);row=result.data.project;
  assert.equal(row.studio.strategy.revision,1);assert.equal(row.studio.strategy.author,'customer');assert.deepEqual(row.studio.strategy.data.castingSelection,selection);
  let staff=await f.request('/api/client-projects/'+row.id+'/studio');assert.equal(staff.status,200,staff.text);assert.deepEqual(staff.data.project.studio.strategy,row.studio.strategy);
  result=await f.studio(row,{action:'request_strategy_review'});assert.equal(result.status,200,result.text);row=result.data.project;
  result=await f.customerStudio(customer,row,{action:'confirm_strategy',strategyRevision:1});assert.equal(result.status,200,result.text);row=result.data.project;
  assert.equal(row.studio.strategy.confirmation.strategyRevision,1);
  await f.restart();
  result=await f.request('/pulse/api/project',{customer});assert.equal(result.status,200,result.text);assert.deepEqual(result.data.project.studio.strategy,row.studio.strategy);row=result.data.project;
  const changed={...selection,modelId:'M12',hair:'short',earrings:'none',notes:'두 번째 선택'};
  result=await f.customerStudio(customer,row,{action:'save_strategy',strategy:{...strategyDraft,castingSelection:changed}});assert.equal(result.status,200,result.text);row=result.data.project;
  const strategy=row.studio.strategy;
  // A customer's own model or style change carries the confirmed plan to the new version.
  assert.equal(strategy.revision,2);assert.equal(strategy.request.strategyRevision,2);assert.equal(strategy.confirmation.strategyRevision,2);assert.equal(strategy.confirmation.carriedFrom,1);assert.deepEqual(strategy.data.castingSelection,changed);
  assert.deepEqual(strategy.history[0].data.castingSelection,selection);assert.equal(strategy.history[0].confirmation.strategyRevision,1);
  staff=await f.request('/api/client-projects/'+row.id+'/studio');assert.equal(staff.status,200,staff.text);assert.deepEqual(staff.data.project.studio.strategy,strategy);
  assert.equal((await f.studio(row,{action:'request_strategy_review'})).status,409);
  assert.equal((await f.customerStudio(customer,row,{action:'confirm_strategy',strategyRevision:1})).status,409);
  assert.equal((await f.customerStudio(customer,row,{action:'confirm_strategy',strategyRevision:2})).status,409);
  result=await f.customerStudio(customer,row,{action:'save_strategy',strategy:{...strategyDraft,castingSelection:changed}});assert.equal(result.status,200,result.text);
  assert.equal(result.data.project.revision,row.revision,'an unchanged save writes nothing');assert.deepEqual(result.data.project.studio.strategy,strategy);row=result.data.project;
  const beforeInvalid=structuredClone(row);
  // 11-03 전에는 「모델 없이 목소리」라 거절하던 {...changed,modelId:''}는 목소리가 없어진 지금 「모델은 나중에」라는 바른 선택이라 목록에서 뺐다.
  for(const castingSelection of [{...changed,modelId:'UNKNOWN'},{...changed,voice:'D'},{...changed,voice:7},{...changed,privateUrl:'https://example.test/private'},{...changed,notes:{private:'hidden'}}]){
    result=await f.customerStudio(customer,row,{action:'save_strategy',strategy:{...strategyDraft,castingSelection}});assert.equal(result.status,400,result.text);
  }
  result=await f.request('/pulse/api/project',{customer});assert.equal(result.status,200,result.text);assert.deepEqual(result.data.project,beforeInvalid,'invalid nested payloads never partially write');
  result=await f.studio(row,{action:'save_strategy',strategy:{...strategyDraft,product:'이전 클라이언트 저장'}});assert.equal(result.status,200,result.text);row=result.data.project;
  assert.deepEqual(row.studio.strategy.data.castingSelection,changed,'old forms preserve casting');assert.equal(row.studio.strategy.confirmation,null);
  assert.equal(row.studio.strategy.history.at(-1).confirmation.strategyRevision,2);
  result=await f.customerStudio(customer,row,{action:'save_strategy',strategy:{...strategyDraft,castingSelection:emptyCastingSelection()}});assert.equal(result.status,200,result.text);row=result.data.project;
  assert.deepEqual(row.studio.strategy.data.castingSelection,emptyCastingSelection());assert.deepEqual(row.studio.strategy.history.at(-1).data.castingSelection,changed);
  assert.doesNotMatch(JSON.stringify(row),/SYNTHETIC-PRIVATE|authorId|inviteHash|privateUrl|diskName/);
});

test('server serves casting modules, stylesheet and all six prepared portraits without authentication',async t=>{
  const f=await fixture(t);
  const files=[['casting-view.mjs','text/javascript'],['casting-catalog.mjs','text/javascript'],['casting.css','text/css'],...['m11','f12','f13','f14','m12','m03'].map(id=>['assets/casting/'+id+'.webp','image/webp'])];
  for(const [file,type]of files){
    const result=await f.request('/pulse-app/'+file,{anonymous:true});
    assert.equal(result.status,200,file+': '+result.status);assert.ok(result.headers.get('content-type')?.startsWith(type),file+' content type');
    const source=await readFile(join(companyDir,'public','pulse-app',file));큰견줌(result.bytes,source,file+' exact served contents');assert.ok(result.bytes.length>0,file+' is not empty');
    if(type==='image/webp'){assert.equal(result.bytes.subarray(0,4).toString(),'RIFF');assert.equal(result.bytes.subarray(8,12).toString(),'WEBP');}
  }
  // 2026-12-09 지운 옛 스톡모델 12명의 대표 사진 주소는 더 이상 열리지 않는다.
  for(const id of ['m01','m02','m04','m05','m06','f01','f02','f03','f04','f05','f06','f07']){
    const result=await f.request('/pulse-app/assets/casting/'+id+'.webp',{anonymous:true});assert.equal(result.status,404,id+': '+result.status);assert.doesNotMatch(result.headers.get('content-type')||'',/image/,id);
  }
  // 11-03 목소리를 뺐다: 예전 목소리 샘플 주소는 공개 목록에 없다(원본은 공개 폴더 밖 archive/casting-voice-20261103/).
  for(const path of ['assets/casting/voice/F01-1.mp3','assets/casting/voice/M03-2.mp3','assets/casting/voice/M06-3.mp3']){
    const result=await f.request('/pulse-app/'+path,{anonymous:true});assert.equal(result.status,404,path+': '+result.status);assert.doesNotMatch(result.headers.get('content-type')||'',/audio/,path);
  }
});

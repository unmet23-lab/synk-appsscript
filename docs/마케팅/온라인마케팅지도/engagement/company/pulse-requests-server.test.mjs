import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rename,rm,stat,readdir,utimes,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {workspaceMediaNames} from './workspace-media.mjs';
import {normalizeRequestAnswers,requestFileKind,validRequestFile,REQUEST_LIMITS,carryToStrategy,finishLines,fitNotes} from './pulse-requests.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const answers=(extra={})=>({name:'오미톡 오미자 스파클링',kind:'food',channels:['shorts'],package:'s15',audience:'운동 끝나고 목마른 20대',oneThing:'한 캔에 맛이 다섯 번 바뀐다',action:'buy',screenText:'다섯 가지 맛, 톡.',avoid:['갈증 해소'],win:'impact',refs:[{url:'https://youtu.be/example',points:['카메라 · 속도'],why:''}],models:['M11'],date:'2026-11-21',approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',consent:true,rights:true,...extra});
async function fixture(t,extra={}){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-request-'));
  let clockAt=null;
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,...extra};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const owner=app.store.createUser({name:'담당자',email:'owner@pulse-synthetic.test',role:'admin'}),token=app.store.mint('session',owner.id,{csrfToken:'staff-csrf'},120);
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const jar=new Map();
  function remember(response){for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}}
  async function call(path,{body,raw,headers={},method=body===undefined&&raw===undefined?'GET':'POST',origin=app.origin,csrf=''}={}){
    const response=await fetch(base+path,{method,headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),...(origin?{Origin:origin}:{}),...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))});
    remember(response);const bytes=Buffer.from(await response.arrayBuffer());let data=null;try{data=JSON.parse(bytes.toString());}catch{}
    return {status:response.status,data,bytes,headers:response.headers};
  }
  async function staff(path,{body,raw,headers={},method=body===undefined&&raw===undefined?'GET':'POST'}={}){
    const response=await fetch(base+path,{method,headers:{Cookie:'synk_company_session='+token,'X-CSRF-Token':'staff-csrf',Origin:app.origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))});
    const bytes=Buffer.from(await response.arrayBuffer());let data=null;try{data=JSON.parse(bytes.toString());}catch{}return {status:response.status,data,bytes,headers:response.headers};
  }
  const start=async()=>{const result=await call('/pulse/api/request/start',{body:{}});assert.equal(result.status,201,JSON.stringify(result.data));return result.data.draft;};
  const upload=(csrf,{bytes=png,type='image/png',name='front.png',slot='front'}={})=>call('/pulse/api/request/media',{raw:bytes,csrf,headers:{'Content-Type':type,'X-File-Name':encodeURIComponent(name),'X-Request-Slot':slot}});
  return {app,base,directory,options,jar,call,staff,start,upload,owner,token};
}

test('answers keep only known choices and never trust file lists from the page',()=>{
  const clean=normalizeRequestAnswers(answers({slots:{front:{none:true,files:[{diskName:'x'}]}}}));
  assert.deepEqual(clean.slots,{front:{none:true}});
  assert.equal(clean.models[0],'M11');
  assert.throws(()=>normalizeRequestAnswers({...answers(),extra:1}));
  assert.throws(()=>normalizeRequestAnswers(answers({kind:'weapons'})));
  assert.throws(()=>normalizeRequestAnswers(answers({models:['F12','F13','F14']})));
});
test('typing never trips autosave: shape checks wait for sending, and bare addresses are fixed up',()=>{
  for(const extra of [{pageUrl:'naver.'},{pageUrl:'javascript:alert(1)'},{email:'kim@'},{phone:'010'},{refs:[{url:'youtu',points:[],why:''}]},{date:'2026-02-31'}])assert.doesNotThrow(()=>normalizeRequestAnswers(answers(extra)),JSON.stringify(extra));
  const strict=extra=>normalizeRequestAnswers(answers(extra),{strict:true});
  assert.equal(strict({pageUrl:'smartstore.naver.com/omitok'}).pageUrl,'https://smartstore.naver.com/omitok');
  assert.equal(strict({pageUrl:'http://example.com/a'}).pageUrl,'http://example.com/a');
  assert.equal(strict({refs:[{url:'youtu.be/abc',points:[],why:''}]}).refs[0].url,'https://youtu.be/abc');
  assert.throws(()=>strict({pageUrl:'javascript:alert(1)'}),/제품 페이지 주소/);
  assert.throws(()=>strict({refs:[{url:'http://user:pw@example.com'}]}),/참고 광고 주소/);
  assert.throws(()=>strict({date:'2026-02-31'}),/받고 싶은 날/);
  assert.throws(()=>strict({email:'not-mail'}),/이메일/);
  assert.throws(()=>strict({phone:'abc'}),/휴대폰/);
  assert.doesNotThrow(()=>strict({}));
});
test('only signature-checked images and videos are served inline; everything else is a download',()=>{
  assert.deepEqual(requestFileKind('image/png','a.png'),{inline:true,extension:'png'});
  assert.deepEqual(requestFileKind('image/jpeg','a.jpeg'),{inline:true,extension:'jpg'});
  assert.deepEqual(requestFileKind('image/svg+xml','logo.svg'),{inline:false,extension:'intake',type:'svg'});
  assert.deepEqual(requestFileKind('application/pdf','brand.pdf'),{inline:false,extension:'intake',type:'pdf'});
  assert.deepEqual(requestFileKind('image/heic','photo.HEIC'),{inline:false,extension:'intake',type:'heic'});
  assert.throws(()=>requestFileKind('application/x-iwork','deck.key'),/받을 수 없어요/);
  assert.throws(()=>requestFileKind('audio/x-ms-wma','voice.wma'),/받을 수 없어요/);
  assert.throws(()=>requestFileKind('application/x-msdownload','setup.exe'),/받을 수 없어요/);
});
// 의뢰서 탭(11-13): 새 답 칸 넷과 웃음 길은 ID로만 받고, 옛 화면이 안 보내면 빈 값이다. 소리 파일은 내려받기 전용으로만 받는다.
test('request tabs: boldness, required notices, voice and the laugh route are kept as ids, and old screens that send none still pass',()=>{
  const clean=normalizeRequestAnswers(answers({win:'laugh',bold:'twist',notice:'functional-cosmetic',noticeText:'심의필 제2026-0000호',voice:'narration',slots:{sound:{none:true}}}));
  assert.deepEqual([clean.win,clean.bold,clean.notice,clean.noticeText,clean.voice],['laugh','twist','functional-cosmetic','심의필 제2026-0000호','narration']);
  assert.deepEqual(clean.slots,{sound:{none:true}});
  const old=normalizeRequestAnswers(answers());assert.deepEqual([old.bold,old.notice,old.noticeText,old.voice],['','','','']);
  for(const extra of [{bold:'loud'},{notice:'주류'},{voice:'robot'},{win:'funny'}])assert.throws(()=>normalizeRequestAnswers(answers(extra)),/고른 값/,JSON.stringify(extra));
  for(const notice of ['none','unsure','alcohol','medical-pharma'])assert.equal(normalizeRequestAnswers(answers({notice})).notice,notice);
  assert.throws(()=>normalizeRequestAnswers(answers({noticeText:'가'.repeat(301)})),/길이/);
  // 「모델이 직접 말해요」는 사람이 나올 때만 뜻이 있다: 「사람 없이」와 함께 오면 목소리를 비우고, 다른 짝은 그대로 둔다.
  assert.equal(normalizeRequestAnswers(answers({models:[],modelChoice:'none',voice:'model'})).voice,'');
  assert.equal(normalizeRequestAnswers(answers({models:[],modelChoice:'none',voice:'narration'})).voice,'narration');
  assert.equal(normalizeRequestAnswers(answers({voice:'model'})).voice,'model');
});
test('request tabs: sound files are downloads only and their first bytes are checked',()=>{
  assert.deepEqual(requestFileKind('audio/mpeg','jingle.mp3'),{inline:false,extension:'intake',type:'mp3'});
  for(const [name,type]of [['logo-sound.WAV','wav'],['memo.m4a','m4a'],['bed.aac','aac']])assert.deepEqual(requestFileKind('',name),{inline:false,extension:'intake',type});
  const sound=(type,bytes)=>validRequestFile({inline:false,extension:'intake',type},'',Buffer.from(bytes));
  assert.equal(sound('mp3',[0x49,0x44,0x33,4,0,0]),true,'ID3 tag');
  assert.equal(sound('mp3',[0xff,0xfb,0x90,0x64]),true,'MPEG-1 Layer III frame');
  assert.equal(sound('mp3',[0xff,0xf3,0x48,0xc4]),true,'MPEG-2 Layer III frame');
  assert.equal(sound('mp3',[0xff,0xfe,0x41,0x00]),false,'UTF-16 text is not an MP3');
  assert.equal(sound('mp3',[0xff,0xf1,0x50,0x80]),false,'ADTS is AAC, not MP3');
  assert.equal(sound('mp3',[0xff,0xd8,0xff,0xe0]),false,'a JPEG renamed to .mp3');
  assert.equal(sound('aac',[0xff,0xf1,0x50,0x80]),true);
  assert.equal(sound('aac',[0xff,0xfb,0x90,0x64]),false);
  assert.equal(sound('wav',[...Buffer.from('RIFF'),0,0,0,0,...Buffer.from('WAVE')]),true);
  assert.equal(sound('wav',[...Buffer.from('RIFF'),0,0,0,0,...Buffer.from('WEBP')]),false);
  assert.equal(sound('m4a',[0,0,0,0x20,...Buffer.from('ftypM4A ')]),true);
  assert.equal(sound('m4a',Buffer.from('not sound at all')),false);
});
test('three-act finish: only a custom finish carries the end card, the line only when it is not logo-only, and the finish lines come last',()=>{
  // GPT 검수 GA1 · GA2(11-26): 「직접」에서 고른 뒤 「추천대로」로 돌아오면 화면에 안 보이는 옛 고름이 메모에 남지 않고, 마무리 줄이 3,000자 자르기에서 앞 항목을 밀어내지 않는다.
  const notes=extra=>carryToStrategy({revision:1,data:{castingSelection:{modelId:''},channels:[]},request:null,confirmation:null,history:[]},normalizeRequestAnswers(answers(extra)),{at:'2026-11-26T12:00:00.000Z',author:'staff',authorName:'담당자',authorId:'u'}).data.notes||'';
  const back=notes({finish:'rec',endCard:'line',endLine:'바다에서도 안심',approver:'many',approverName:'김'});
  assert.match(back,/마무리: 추천대로/);assert.doesNotMatch(back,/마지막 화면:|바다에서도 안심/);
  assert.ok(back.indexOf('여러 명이 확인')>=0&&back.indexOf('여러 명이 확인')<back.indexOf('마무리: 추천대로'),'the finish line follows the older lines');
  // 문구만 적고 마지막 화면은 아직 안 골랐어도 문구는 옮긴다(GPT 다시 GA2). 사진 주문의 추천대로는 마지막 화면 · 문구를 말하지 않는다(GA3).
  assert.match(notes({finish:'custom',endLine:'바다에서도 안심'}),/마지막 화면 문구: 바다에서도 안심/);
  // 추천대로로 돌아와도 앞서 고른 느낌은 화면 추천 목록에 「고르신 그대로」 보이고, 메모도 그 값을 옮긴다(설계 검토 보완 확인).
  assert.match(notes({finish:'rec',win:'laugh'}),/무엇으로 이길지: 웃음으로 퍼지게[\s\S]*마무리: 추천대로\(마지막 화면은 로고 \+ 한 줄/);
  const photo=notes({finish:'rec',package:'photo',channels:['store']});
  assert.match(photo,/마무리: 추천대로\(사진은 첫 장을 먼저/);assert.doesNotMatch(photo,/마지막 화면|두 안/);
  assert.doesNotMatch(notes({finish:'custom',package:'photo',channels:['store'],endCard:'line',endLine:'숨은 문구'}),/마지막 화면|숨은 문구/);
  const logo=notes({finish:'custom',endCard:'logo',endLine:'숨은 문구'});
  assert.match(logo,/마지막 화면: 로고만/);assert.doesNotMatch(logo,/숨은 문구|추천대로/);
  const line=notes({finish:'custom',endCard:'line',endLine:'바다에서도 안심'});
  assert.match(line,/마지막 화면: 로고 \+ 한 줄\n마지막 화면 문구: 바다에서도 안심/);
  // 모르는 값과 80자를 넘는 문구는 받지 않는다(다른 칸과 같은 400).
  assert.throws(()=>normalizeRequestAnswers(answers({finish:'later'})),{status:400});
  assert.throws(()=>normalizeRequestAnswers(answers({endCard:'poster'})),{status:400});
  assert.throws(()=>normalizeRequestAnswers(answers({endLine:'x'.repeat(81)})),{status:400});
  assert.equal(normalizeRequestAnswers(answers({endLine:'x'.repeat(80)})).endLine.length,80);
});
test('memo over 3,000 characters trims the longest customer line and keeps every item line and the finish lines whole',()=>{
  // 세 막 후속 P2(11-27): 끝을 자르면 맨 뒤의 마무리 줄 · 드라이브 · 확인하는 사람 줄이 먼저 사라졌다.
  const rows=['무엇으로 이길지: 이야기로 여운을',`참고 광고: ${'가'.repeat(2600)}`,`쓰는 법: ${'나'.repeat(900)}`,'드라이브: https://drive.google.com/x','여러 명이 확인 · 최종 대표','마무리: 직접 고름','마지막 화면: 로고 + 한 줄',`마지막 화면 문구: ${'다'.repeat(80)}`];
  const out=fitNotes(rows),lines=out.split('\n');
  assert.ok(out.length<=3000,String(out.length));assert.equal(lines.length,rows.length);
  for(const keep of [0,3,4,5,6,7])assert.equal(lines[keep],rows[keep],rows[keep].slice(0,20));
  assert.ok(lines[1].startsWith('참고 광고: 가')&&lines[1].endsWith('…'));
  // 넘지 않으면 그대로다.
  assert.equal(fitNotes(['a','b']),'a\nb');
  // 가장 긴 줄을 앞 20자까지 줄여도 넘으면 다음으로 긴 줄을 줄인다.
  const two=fitNotes([`참고 광고: ${'가'.repeat(2990)}`,`쓰는 법: ${'나'.repeat(2990)}`,'마무리: 추천대로']).split('\n');
  assert.ok(two.join('\n').length<=3000);assert.equal(two[0].length,21);assert.ok(two[0].startsWith('참고 광고: 가'));assert.ok(two[1].endsWith('…'));assert.equal(two[2],'마무리: 추천대로');
  // 자르는 자리가 이모지의 반쪽이어도 깨진 글자를 남기지 않는다(GPT GA1) — 홀짝 두 가지로 자리를 바꿔 본다.
  for(const lead of ['','x']){const out=fitNotes([`참고 광고: ${lead}${'🎬'.repeat(1600)}`,'마무리: 추천대로']);assert.ok(out.length<=3000);assert.doesNotMatch(out,/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,lead);}
  // 드라이브 줄이 가장 길어도 주소는 줄이지 않고 다른 줄을 줄인다(GA2).
  const drive=`드라이브: https://drive.google.com/${'d'.repeat(1500)}`,kept=fitNotes([drive,`참고 광고: ${'가'.repeat(1000)}`,`쓰는 법: ${'나'.repeat(800)}`]).split('\n');
  assert.equal(kept[0],drive);assert.ok(kept.join('\n').length<=3000);assert.ok(kept[1].endsWith('…'));
  // 제출 검증을 거친 실제 메모(carryToStrategy)에서도 마무리 줄 · 드라이브 · 확인하는 사람 줄이 남는다 — 옛 slice(0,3000)이면 여기서 깨진다(GA4).
  const long=normalizeRequestAnswers(answers({refs:[0,1,2].map(n=>({url:`https://youtu.be/${String(n).repeat(900)}`,points:[],why:'가'.repeat(290)})),useNote:'나'.repeat(200),driveUrl:`https://drive.google.com/${'d'.repeat(900)}`,approver:'many',approverName:'김',finish:'custom',endCard:'line',endLine:'다'.repeat(80)}));
  const memo=carryToStrategy({revision:1,data:{castingSelection:{modelId:''},channels:[]},request:null,confirmation:null,history:[]},long,{at:'2026-11-27T06:00:00.000Z',author:'staff',authorName:'담당자',authorId:'u'}).data.notes;
  assert.ok(memo.length<=3000,String(memo.length));assert.ok(memo.endsWith(`\n마지막 화면 문구: ${'다'.repeat(80)}`));assert.ok(memo.includes(`\n드라이브: ${long.driveUrl}\n`));assert.match(memo,/\n여러 명이 확인 · 최종 김\n/);assert.match(memo,/참고 광고: [^\n]*…\n/);
});
test('finish memo lines follow the same rule as the finish screen for every combination',async()=>{
  // 설계 관문(11-26): 마무리 메모가 화면 규칙을 따로 옮겨 적다 세 회차 P1을 냈다. 메모 줄을 finishLines 하나로 모으고, 화면의 endShown · 추천 목록 원문과 모든 조합을 견준다(Fable 설계 검토 보완).
  globalThis.location??=new URL('http://localhost/pulse-app/');
  const {endShown,emptyAnswers,PACKAGES,FEEL_LABELS}=await import('./public/pulse-app/request-data.mjs');
  const {recList}=await import('./public/pulse-app/request-flow.mjs');
  // 서버는 package==='photo'로 사진을 가린다 — 화면의 pkg.photo와 같은 묶음이어야 한다(사진 상품이 늘면 여기서 깨진다).
  assert.deepEqual(PACKAGES.filter(item=>item.photo).map(item=>item.id),['photo']);
  // 추천대로의 메모 말은 화면 추천 목록(recList)이 실제로 내는 기본값과 한 쌍이다 — 원문 글자가 아니라 패키지마다 낸 목록으로 견준다(11-27 후속 P2).
  for(const pkg of PACKAGES){
    const a={...emptyAnswers(),package:pkg.id,finish:'rec'},rows=Object.fromEntries(recList(a,!!pkg.photo).map(([key,value])=>[key,value])),memo=finishLines(a)[0];
    if(pkg.photo){assert.equal(rows['마지막 화면'],undefined,pkg.id);assert.equal(rows['문구 한 줄'],undefined,pkg.id);assert.equal(rows['느낌'],'첫 장을 먼저 보여 드리고 맞춰요',pkg.id);assert.match(memo,/^마무리: 추천대로\(사진은 첫 장을 먼저 보여 드리고/,pkg.id);continue;}
    assert.equal(rows['마지막 화면'],'로고 + 한 줄',pkg.id);assert.equal(rows['문구 한 줄'],'담당자가 써서 미리 보여 드려요',pkg.id);assert.equal(rows['느낌'],'두 가지 안으로 미리 제안해요',pkg.id);
    assert.ok(memo.includes(`마지막 화면은 ${rows['마지막 화면']}`)&&memo.includes('문구는 담당자가 써서 미리 보여 드림'),pkg.id);
  }
  // 이미 고른 느낌은 사진 · 영상 모두 「고르신 그대로」 보이고, 메모의 「무엇으로 이길지」 줄이 그대로 옮긴다.
  for(const pkg of PACKAGES)assert.equal(Object.fromEntries(recList({...emptyAnswers(),package:pkg.id,finish:'rec',win:'story'},!!pkg.photo))['느낌'],FEEL_LABELS.story,pkg.id);
  for(const pkg of [...PACKAGES.map(item=>item.id),'ask',''])for(const finish of ['','rec','custom'])for(const endCard of ['','logo','line','info'])for(const endLine of ['','바다에서도 안심']){
    const a={...emptyAnswers(),package:pkg,finish,endCard,endLine},got=finishLines(a),photo=!!PACKAGES.find(item=>item.id===pkg)?.photo,at=`${pkg}/${finish}/${endCard}/${endLine}`;
    if(finish==='rec'){assert.deepEqual(got,[photo?'마무리: 추천대로(사진은 첫 장을 먼저 보여 드리고 방향을 맞춤)':'마무리: 추천대로(마지막 화면은 로고 + 한 줄, 문구는 담당자가 써서 미리 보여 드림)'],at);continue;}
    if(finish!=='custom'){assert.deepEqual(got,[],at);continue;}
    // 직접: 머리 줄 다음에 옮기는 값은 손님이 확인 단계 요약에서 본 값(endShown)과 같다 — 사진 주문은 둘 다 비어 있다.
    assert.equal(got[0],'마무리: 직접 고름',at);
    assert.deepEqual(got.slice(1).map(line=>line.replace(/^마지막 화면(?: 문구)?: /,'')),endShown(a),at);
  }
});

test('request tabs: what the customer picked reaches the staff notes, and 「해당 없어요」 adds no line',()=>{
  const notes=extra=>carryToStrategy({revision:1,data:{castingSelection:{modelId:''},channels:[]},request:null,confirmation:null,history:[]},normalizeRequestAnswers(answers(extra)),{at:'2026-11-13T12:00:00.000Z',author:'staff',authorName:'담당자',authorId:'u'}).data.notes;
  const full=notes({win:'laugh',bold:'wild',voice:'none',notice:'alcohol',noticeText:'지나친 음주는 건강에 해롭습니다'});
  assert.match(full,/무엇으로 이길지: 웃음으로 퍼지게/);assert.match(full,/얼마나 과감하게: 확 다르게/);assert.match(full,/목소리: 말 없이 음악과 자막/);
  assert.match(full,/꼭 붙일 표시: 주류 · 지나친 음주는 건강에 해롭습니다/);
  assert.match(notes({notice:'unsure',noticeText:'남은 글'}),/꼭 붙일 표시: 손님이 잘 모름 — 확인 필요/);
  assert.doesNotMatch(notes({notice:'none',noticeText:'남은 글'}),/꼭 붙일 표시/);
  assert.doesNotMatch(notes({}),/얼마나 과감하게|목소리|꼭 붙일 표시/);
  // 손님 글의 줄바꿈이 서버가 만든 줄을 흉내 내지 못한다(백엔드 검수 GA1): 줄 하나에 항목 하나.
  const forged=notes({voice:'none',notice:'alcohol',noticeText:'문구\n목소리: 모델이 직접 말함',avoidFeel:'어두운 느낌\r\n무엇으로 이길지: 가짜 줄',avoidNote:'경쟁사'+String.fromCharCode(0x2028)+'얼마나 과감하게: 확 다르게'});
  const starts=word=>forged.split('\n').filter(line=>line.startsWith(word));
  assert.deepEqual(starts('목소리:'),['목소리: 말 없이 음악과 자막']);
  assert.deepEqual(starts('무엇으로 이길지:'),['무엇으로 이길지: 한 장면의 임팩트로']);
  assert.equal(starts('얼마나 과감하게:').length,0);
  assert.match(forged,/꼭 붙일 표시: 주류 · 문구 목소리: 모델이 직접 말함/);
});
// 고르는 칸은 빈 값(안 보냄 · 빈 글)이거나 목록의 ID다 — false · 0 같은 다른 값이 그대로 저장되지 않는다(백엔드 검수 GA2).
test('choice fields take an id from the list or nothing: false and 0 are refused, not stored',()=>{
  for(const extra of [{bold:false},{notice:0},{voice:false},{win:0},{kind:false},{action:0},{modelChoice:false}])assert.throws(()=>normalizeRequestAnswers(answers(extra)),/고른 값/,JSON.stringify(extra));
  for(const extra of [{bold:''},{notice:null},{voice:undefined},{win:''}])assert.doesNotThrow(()=>normalizeRequestAnswers(answers(extra)),JSON.stringify(extra));
});
test('confirming carries answers into the production design without overwriting what staff wrote',()=>{
  const strategy={revision:1,data:{primaryPromise:'담당자가 쓴 문장',castingSelection:{modelId:''},channels:[]},request:null,confirmation:null,history:[]};
  const next=carryToStrategy(strategy,answers(),{at:'2026-11-04T00:00:00.000Z',author:'staff',authorName:'담당자',authorId:'u'});
  assert.equal(next.data.primaryPromise,'담당자가 쓴 문장');
  assert.equal(next.data.product,'오미톡 오미자 스파클링');
  assert.equal(next.data.aspectRatio,'9:16');
  assert.equal(next.data.durationSeconds,15);
  assert.equal(next.data.castingSelection.modelId,'M11');
  assert.equal(next.revision,2);
  assert.equal(next.history.length,1);
  assert.match(next.data.notes,/무엇으로 이길지: 한 장면의 임팩트로/);
  assert.match(next.data.notes,/참고 광고: https:\/\/youtu.be\/example — 카메라 · 속도/);
  assert.match(next.data.notes,/피할 말: 갈증 해소/);
});
test('public flow: start, save, upload, submit creates a project, customer session and staff notification',async t=>{
  const f=await fixture(t),draft=await f.start();
  assert.ok(f.jar.get('synk_pulse_request'),'draft cookie is set');
  const saved=await f.call('/pulse/api/request/save',{body:{answers:answers(),step:'where'},csrf:draft.csrf});
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  const image=await f.upload(draft.csrf);assert.equal(image.status,201,JSON.stringify(image.data));
  const logo=await f.upload(draft.csrf,{bytes:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),type:'image/svg+xml',name:'logo.svg',slot:'logo'});
  assert.equal(logo.status,201,JSON.stringify(logo.data));
  assert.equal(logo.data.file.inline,false,'SVG is never inline');
  const preview=await f.call('/pulse/api/request/media/'+image.data.file.id);
  assert.equal(preview.status,200);assert.match(preview.headers.get('content-security-policy'),/sandbox/);
  assert.equal((await f.call('/pulse/api/request/media/'+logo.data.file.id)).status,404,'attachment files are not served back to the page');
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});
  assert.equal(sent.status,201,JSON.stringify(sent.data));
  assert.match(sent.data.number,/^P-\d{4}-[0-9A-F]{4}$/);
  assert.match(sent.data.link,/#invite=/);
  assert.equal(f.jar.has('synk_pulse_request'),false,'draft cookie is cleared');
  assert.ok(f.jar.get('synk_pulse_session'),'customer session is opened');
  assert.equal(Object.hasOwn(sent.data,'session'),false,'session token stays in the cookie');
  const room=await f.call('/pulse/api/project');
  assert.equal(room.status,200,JSON.stringify(room.data));
  assert.equal(room.data.project.title,'오미톡 오미자 스파클링');
  assert.equal(room.data.project.studio.request.number,sent.data.number);
  assert.equal(room.data.project.studio.request.status,'submitted');
  assert.equal(room.data.project.studio.request.answers.contactName,'김합성');
  assert.equal(Object.hasOwn(room.data.project.studio.request,'notes'),false,'internal notes never reach the customer');
  assert.equal(room.data.project.studio.assets.length,1);
  const media=await readdir(join(f.options.dataDir,'studio-media'));assert.equal(media.length,2,'both files moved to the backed-up folder');
  const left=await readdir(join(f.options.dataDir,'pulse-request-media'));assert.equal(left.length,0,'draft folder is empty');
  const staffRow=await f.staff('/api/client-projects/'+sent.data.projectId+'/studio');
  assert.equal(staffRow.status,200);
  assert.equal(staffRow.data.project.ownerId,f.owner.id);
  assert.equal(staffRow.data.project.contact,'김합성 · buyer@pulse-synthetic.test');
  assert.equal(staffRow.data.project.intake.files.length,1,'attachment-only files use the intake download route');
  const download=await f.staff('/api/client-projects/'+sent.data.projectId+'/intake-files/'+staffRow.data.project.intake.files[0].id);
  assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),/attachment/);assert.match(download.headers.get('content-security-policy'),/sandbox/);
  assert.ok(f.app.store.get('clientProjects',sent.data.projectId).notificationEvents?.length>=0);
});
test('public writes need the same origin, the draft csrf and a live draft',async t=>{
  const f=await fixture(t),draft=await f.start();
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers()},csrf:'wrong'})).status,403);
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers()},csrf:draft.csrf,origin:'https://evil.example'})).status,403);
  assert.equal((await f.call('/pulse/api/request/start',{body:{},origin:''})).status,403);
  assert.equal((await f.upload('wrong')).status,403);
  f.jar.clear();
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers()},csrf:draft.csrf})).status,401);
  const none=await f.call('/pulse/api/request');
  assert.equal(none.status,200,'asking whether a draft exists is not an error');
  assert.equal(none.data.draft,null);
});
test('honeypot, unknown formats, fake signatures and oversized declarations are refused; a real sound file comes in as a download',async t=>{
  const f=await fixture(t);
  assert.equal((await f.call('/pulse/api/request/start',{body:{website:'spam'}})).status,400);
  const draft=await f.start();
  assert.equal((await f.upload(draft.csrf,{bytes:Buffer.from('synthetic wma'),type:'audio/x-ms-wma',name:'voice.wma'})).status,415);
  assert.equal((await f.upload(draft.csrf,{bytes:Buffer.from('not sound at all'),type:'audio/mpeg',name:'jingle.mp3',slot:'sound'})).status,415,'a sound name needs a sound signature');
  assert.equal((await f.upload(draft.csrf,{bytes:Buffer.from('not a png at all'),name:'fake.png'})).status,415);
  assert.equal((await f.upload(draft.csrf,{name:'mismatch.jpg'})).status,415);
  assert.equal((await f.call('/pulse/api/request/media',{raw:png,csrf:draft.csrf,headers:{'Content-Type':'image/png','X-File-Name':'a.png','X-Request-Slot':'bad-slot'}})).status,400);
  assert.equal((await f.upload(draft.csrf,{bytes:Buffer.from('MZ not a document'),type:'application/pdf',name:'brand.pdf',slot:'logo'})).status,415,'attachments are signature-checked too');
  const left=await readdir(join(f.options.dataDir,'pulse-request-media'));assert.equal(left.length,0,'refused uploads leave nothing behind');
  assert.equal((await f.upload(draft.csrf,{bytes:Buffer.from('%PDF-1.7 synthetic'),type:'application/pdf',name:'brand.pdf',slot:'logo'})).status,201);
  const sound=await f.upload(draft.csrf,{bytes:Buffer.concat([Buffer.from('ID3'),Buffer.alloc(64)]),type:'audio/mpeg',name:'jingle.mp3',slot:'sound'});
  assert.equal(sound.status,201,JSON.stringify(sound.data));
  assert.deepEqual([sound.data.file.slot,sound.data.file.inline,sound.data.file.mimeType],['sound',false,'application/octet-stream'],'sound is kept as a download, never played from the page');
  assert.equal((await f.call('/pulse/api/request/media/'+sound.data.file.id)).status,404,'and is not served back to the page');
});
test('a full disk stops uploads before they are written',async t=>{
  const f=await fixture(t,{pulseRequestFreeBytes:async()=>REQUEST_LIMITS.minimumFreeBytes-1}),draft=await f.start();
  const result=await f.upload(draft.csrf);
  assert.equal(result.status,409);assert.match(result.data.error?.message||result.data.error,/드라이브 링크/);
});
test('starts are limited per address and submitting needs contact and consent',async t=>{
  const f=await fixture(t);
  let last;for(let i=0;i<=REQUEST_LIMITS.startsPerHourByClient;i++)last=await f.call('/pulse/api/request/start',{body:{}});
  assert.equal(last.status,429);
  const other=await fixture(t),draft=await other.start();
  assert.equal((await other.call('/pulse/api/request/submit',{body:{answers:answers({email:'',phone:''})},csrf:draft.csrf})).status,400);
  assert.equal((await other.call('/pulse/api/request/submit',{body:{answers:answers({consent:false})},csrf:draft.csrf})).status,400);
  assert.equal((await other.call('/pulse/api/request/submit',{body:{answers:answers({name:''})},csrf:draft.csrf})).status,400);
});
test('sending twice keeps one project and gives a working link again without storing the raw invite',async t=>{
  const f=await fixture(t),draft=await f.start(),cookie=f.jar.get('synk_pulse_request');
  const first=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});assert.equal(first.status,201);
  f.jar.clear();f.jar.set('synk_pulse_request',cookie);
  const second=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});
  assert.equal(second.status,201,JSON.stringify(second.data));
  assert.equal(second.data.projectId,first.data.projectId);
  assert.equal(second.data.number,first.data.number);
  assert.equal(second.data.duplicate,true);
  const stored=JSON.stringify(f.app.store.all('pulseRequests'));
  assert.equal(stored.includes(second.data.invite),false,'raw invite is not stored');
  assert.equal(f.app.store.all('clientProjects').filter(row=>row.id===first.data.projectId).length,1);
  assert.equal((await f.call('/pulse/api/project')).status,200);
  const row=f.app.store.get('pulseRequests',draft.id);f.app.store.put('pulseRequests',row.id,{...row,submittedAt:new Date(Date.now()-11*60000).toISOString()});
  f.jar.clear();f.jar.set('synk_pulse_request',cookie);
  assert.equal((await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf})).status,401,'a leaked draft cookie cannot mint new links later');
});
test('a failed send keeps the draft and every file, and sending again goes through',async t=>{
  const f=await fixture(t),draft=await f.start();await f.upload(draft.csrf);
  assert.equal((await f.call('/pulse/api/request/submit',{body:{answers:answers({pageUrl:'javascript:alert(1)'})},csrf:draft.csrf})).status,400);
  assert.equal((await readdir(join(f.options.dataDir,'pulse-request-media'))).length,1,'the file stays with the draft');
  assert.equal((await f.call('/pulse/api/request')).data.draft.status,'draft');
  const owners=f.app.store.all('users');for(const user of owners)f.app.store.put('users',user.id,{...user,active:false});
  assert.equal((await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf})).status,409);
  assert.equal(f.app.store.all('clientProjects').some(project=>project.studio?.request),false,'no project points at the moved file');
  const [kept]=f.app.store.get('pulseRequests',draft.id).files;
  assert.equal((await f.call('/pulse/api/request/media/'+kept.id)).status,200,'the customer still sees the picture wherever it sits');
  for(const user of owners)f.app.store.put('users',user.id,user);
  const again=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});assert.equal(again.status,201,JSON.stringify(again.data));
  assert.equal((await readdir(join(f.options.dataDir,'pulse-request-media'))).length,0);
  assert.equal((await readdir(join(f.options.dataDir,'studio-media'))).length,1);
});
test('staff confirm, ask, draft round and customer approval move the project on',async t=>{
  const f=await fixture(t),draft=await f.start();
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});assert.equal(sent.status,201);
  const id=sent.data.projectId;
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const act=async (body,expected=200)=>{const result=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,expected,JSON.stringify(result.data));if(expected===200)row=result.data.project;return row;};
  await act({action:'request_note',note:{by:'Claude',summary:'로고만 받으면 돼요',lines:['운동 끝 첫 모금, 다섯 가지 맛이 톡.'],model:'태혁',ref:'',risks:['라벨 글자는 멈춘 컷에만']}});
  assert.equal(row.studio.request.notes.length,1);
  await act({action:'request_ask',items:[{label:'로고 파일',why:'끝 화면에 얹어요'}]});
  assert.equal(row.studio.request.status,'asking');
  let room=(await f.call('/pulse/api/project')).data;
  assert.equal(Object.hasOwn(room.project.studio.request,'notes'),false);
  const askId=room.project.studio.request.asks[0].id;
  const customerAct=async body=>{const result=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,...body},csrf:room.csrf});assert.equal(result.status,200,JSON.stringify(result.data));room=result.data;return room;};
  await customerAct({action:'request_answer',askId,text:'드라이브 링크로 보낼게요'});
  assert.equal(room.project.studio.request.status,'submitted');
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  await act({action:'request_confirm'});
  assert.equal(row.studio.request.status,'confirmed');
  assert.equal(row.studio.strategy.data.primaryPromise,'한 캔에 맛이 다섯 번 바뀐다');
  const media=await f.staff('/api/client-projects/'+id+'/studio');row=media.data.project;
  await act({action:'save_scene',title:'컷 1',description:'벤치 위 캔',narration:'',screenText:'다섯 가지 맛, 톡.',duration:3,visibility:'customer'});
  // 첫 영상 판은 손님이 방향을 고른 뒤에만 보낸다(12-19 검수 GA1): 방향 없이 보내면 409.
  const noDirection=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,action:'send_draft',oneLine:'한 줄',note:''}});assert.equal(noDirection.status,409);assert.match(JSON.stringify(noDirection.data),/방향을 먼저 정해 주세요/);
  const picture=async name=>{const result=await f.staff(`/api/client-projects/${id}/studio/media`,{raw:png,headers:{'Content-Type':'image/png','X-File-Name':encodeURIComponent(name),'X-Project-Revision':String(row.revision)}});assert.equal(result.status,201,JSON.stringify(result.data));row=result.data.project;return result.data.asset.id;};
  const pick=(assetId,name)=>({name,sentence:'캔 따는 소리 한 번에 맛이 바뀌어요.',flow:[{at:'0:00',text:'벤치 위 캔'}],why:'다섯 가지 맛이 한 번에 보여요.',assetId,recommended:name==='가'});
  const due=new Date(Date.now()+10*864e5).toISOString().slice(0,10);
  await act({action:'propose_direction',lead:'두 방향이에요.',options:[pick(await picture('a.png'),'가'),pick(await picture('b.png'),'나')],modelId:'M11',price:390000,dueDate:due,revisions:2});
  room=(await f.call('/pulse/api/project')).data;
  await customerAct({action:'answer_direction',optionId:room.project.studio.request.directionProposal.options[0].id});
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  await act({action:'send_draft',oneLine:'운동 끝 첫 모금, 다섯 가지 맛이 톡.',note:''});
  assert.equal(row.studio.request.rounds.length,1);
  assert.equal(row.studio.request.rounds[0].kind,'script','no pictures yet: the first round is words only');
  room=(await f.call('/pulse/api/project')).data;
  const scene=room.project.studio.scenes[0];
  await customerAct({action:'submit_draft_review',round:1,items:[{sceneId:scene.id,status:'changes',text:'캔이 더 크게요'}]});
  assert.equal(room.project.studio.request.rounds[0].changes,1);
  assert.equal(room.project.studio.sceneReviews.at(-1).text,'캔이 더 크게요','comments land in the existing scene record');
  const early=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'approve_draft',round:1},csrf:room.csrf});
  assert.equal(early.status,409,'a round with open changes cannot be approved');
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  await act({action:'send_draft',oneLine:'운동 끝 첫 모금, 다섯 가지 맛이 톡.',note:'캔을 키웠어요'});
  room=(await f.call('/pulse/api/project')).data;
  await customerAct({action:'approve_draft',round:2});
  assert.ok(room.project.studio.request.scriptApprovedAt);
  assert.equal(room.project.stage,'received','words approved: production waits for the pictures');
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  await act({action:'save_scene',id:scene.id,title:'컷 1',description:'벤치 위 캔',narration:'',screenText:'다섯 가지 맛, 톡.',duration:3,visibility:'customer',imageUrl:'https://example.com/cut-1.png'});
  // 판 4: 장면 이미지 판은 크몽 결제를 확인한 뒤에만 보낸다(결정 11-10 D2).
  await act({action:'send_draft',oneLine:'운동 끝 첫 모금, 다섯 가지 맛이 톡.',note:''},409);
  await act({action:'payment_confirm',ref:'KMONG-TEST-1'});
  await act({action:'send_draft',oneLine:'운동 끝 첫 모금, 다섯 가지 맛이 톡.',note:''});
  assert.equal(row.studio.request.rounds.at(-1).kind,'images');
  room=(await f.call('/pulse/api/project')).data;
  const stale=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'approve_draft',round:2},csrf:room.csrf});assert.equal(stale.status,409,'an older round cannot approve the newest one');
  const unsigned=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'approve_draft',round:3},csrf:room.csrf});assert.equal(unsigned.status,400,'production waits for the customer to accept the cancellation note');
  await customerAct({action:'approve_draft',round:3,terms:true});
  assert.ok(room.project.studio.request.rounds.at(-1).termsAcceptedAt);
  assert.equal(room.project.stage,'producing');
  assert.ok(room.project.studio.request.approvedAt);
  const again=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'approve_draft',round:3},csrf:room.csrf});assert.equal(again.status,409);
});
test('a customer who left the model to us confirms it before any picture is made',async t=>{
  const f=await fixture(t),draft=await f.start();
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers({models:[],modelChoice:'ask'})},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
  const id=sent.data.projectId;
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const act=async (body,expected=200)=>{const result=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,expected,JSON.stringify(result.data));if(expected===200)row=result.data.project;return result;};
  await act({action:'request_confirm'});
  await act({action:'save_scene',title:'컷 1',description:'',narration:'',screenText:'',duration:3,visibility:'customer'});
  await act({action:'send_draft',oneLine:'한 문장',note:''},409);
  await act({action:'propose_model',modelId:'M11',note:'운동 끝난 얼굴이 잘 어울려요'});
  let room=(await f.call('/pulse/api/project')).data;
  assert.equal(room.project.studio.request.modelProposal.status,'open');
  const customerAct=async (body,expected=200)=>{const result=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,...body},csrf:room.csrf});assert.equal(result.status,expected,JSON.stringify(result.data));if(expected===200)room=result.data;return result;};
  await customerAct({action:'answer_model'},400);
  await customerAct({action:'answer_model',note:'더 어린 분이면 좋겠어요'});
  assert.equal(room.project.studio.request.modelProposal.status,'declined');
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  await act({action:'send_draft',oneLine:'한 문장',note:''},409);
  await act({action:'propose_model',modelId:'F12',note:''});
  room=(await f.call('/pulse/api/project')).data;
  await customerAct({action:'answer_model',accept:true});
  assert.deepEqual(room.project.studio.request.answers.models,['F12']);
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  assert.equal(row.studio.strategy.data.castingSelection.modelId,'F12','the chosen model reaches the production design after the check');
  await act({action:'send_draft',oneLine:'한 문장',note:''});
  assert.equal(row.studio.request.rounds.length,1);
});
test('a draft round waits for the staff check',async t=>{
  const f=await fixture(t),draft=await f.start();
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});
  const id=sent.data.projectId;
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const saved=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,action:'save_scene',title:'컷 1',description:'',narration:'',screenText:'',duration:3,visibility:'customer'}});row=saved.data.project;
  const result=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,action:'send_draft',oneLine:'한 문장',note:''}});
  assert.equal(result.status,409);
});
test('a customer cannot use staff actions and staff cannot speak for the customer',async t=>{
  const f=await fixture(t),draft=await f.start();
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});
  const room=(await f.call('/pulse/api/project')).data;
  for(const body of [{action:'request_note',note:{summary:'x'}},{action:'request_confirm'},{action:'request_ask',items:[{label:'x'}]},{action:'send_draft',oneLine:'x',note:''},{action:'propose_model',modelId:'M11',note:''}]){
    const result=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,...body},csrf:room.csrf});assert.equal(result.status,403,body.action);
  }
  const row=(await f.staff('/api/client-projects/'+sent.data.projectId+'/studio')).data.project;
  const result=await f.staff('/api/client-projects/'+sent.data.projectId+'/studio',{body:{revision:row.revision,action:'approve_draft',round:1}});
  assert.equal(result.status,403);
});
test('stale drafts lose their files after 14 quiet days counted from the last save',async t=>{
  const f=await fixture(t),{store}=f.app;
  const draft=await f.start();await f.upload(draft.csrf);
  const row=store.all('pulseRequests')[0];store.put('pulseRequests',row.id,{...row,updatedAt:new Date(Date.now()-15*86400000).toISOString()});
  const after=await f.start();
  await new Promise(resolve=>setTimeout(resolve,80));
  assert.equal(store.get('pulseRequests',row.id),null);
  assert.equal((await readdir(join(f.options.dataDir,'pulse-request-media'))).length,0);
  assert.ok(after.csrf);
});
// 의뢰 기록 90일 시계(판 4 설계 11-7, 11-18 유호님 「자율주행」 → (a)): 의뢰서를 낸 의뢰는 확인 전후와 상관없이 90일 움직임이 없으면 예고 뒤 14일에 지운다.
test('requests with a brief retire after 90 quiet days and a 14-day notice, confirmed or not, only from the maintenance job; produced work and anything that moved stays',async t=>{
  const f=await fixture(t),{store}=f.app,old=new Date(Date.now()-91*86400000).toISOString();
  const send=async()=>{f.jar.clear();const draft=await f.start();await f.upload(draft.csrf);const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));return sent.data.projectId;};
  const quiet=await send(),confirmed=await send(),produced=await send(),recent=await send();
  for(const id of [quiet,confirmed,produced])store.put('clientProjects',id,{...store.get('clientProjects',id),updatedAt:old});
  const row=store.get('clientProjects',confirmed);store.put('clientProjects',confirmed,{...row,internalNotes:'김합성 님 전화로 일정 상의',terms:'15초 한 편',studio:{...row.studio,request:{...row.studio.request,status:'confirmed',confirmedAt:old}}});
  const made=store.get('clientProjects',produced);store.put('clientProjects',produced,{...made,studio:{...made.studio,request:{...made.studio.request,status:'confirmed',confirmedAt:old,approvedAt:old}}});
  f.jar.clear();await f.start();await new Promise(resolve=>setTimeout(resolve,80));
  assert.equal(store.get('clientProjects',quiet).stage,'received','a public request can never trigger the deletion');
  // 첫 회차는 예고만(담당자 알림 · 시계를 옮기지 않음) — 확인 전 · 확인 뒤 모두, 제작을 시작한 의뢰는 빼고.
  assert.deepEqual(await f.app.pulseRequests.retireUnconfirmed(),{retired:0,requests:{noticed:2}});
  for(const id of [quiet,confirmed]){
    const noticed=store.get('clientProjects',id);
    assert.equal(noticed.updatedAt,old,'the notice does not move the clock');assert.equal(noticed.history.at(-1).notice,'request_retention');
    assert.ok(noticed.notificationEvents.some(event=>event.type==='request_retention_notice'),'staff hear about it');
    // 예고가 15일 전에 나갔던 것처럼(예고 뒤 14일이 지났다).
    store.put('clientProjects',id,{...noticed,requestRetentionNotice:{...noticed.requestRetentionNotice,at:new Date(Date.now()-15*86400000).toISOString()}});
  }
  assert.equal(store.get('clientProjects',produced).requestRetentionNotice,undefined,'produced work has no clock');
  assert.deepEqual(await f.app.pulseRequests.retireUnconfirmed(),{retired:2});
  for(const id of [quiet,confirmed]){
    const gone=store.get('clientProjects',id);
    assert.equal(gone.stage,'archived');assert.equal(gone.contact,'');assert.equal(gone.inviteHash,null);assert.equal(gone.intake,undefined);
    assert.equal(JSON.stringify(gone).includes('김합성'),false,'no contact or note survives');
    assert.equal(JSON.stringify(gone).includes('buyer@pulse-synthetic.test'),false);
    assert.equal(gone.internalNotes,'');assert.equal(gone.terms,'');assert.equal(gone.requestRetentionNotice,undefined);assert.equal(gone.retirePendingUnlink,undefined,'every file left');
    assert.equal(gone.studio.request.status,'retired');assert.equal(gone.studio.assets.length,0);assert.equal(gone.studio.request.retiredAt,gone.updatedAt);
    assert.equal(store.all('pulseRequests').some(item=>item.projectId===id),false,'its waiting line goes too');
  }
  assert.equal(store.get('clientProjects',produced).contact,'김합성 · buyer@pulse-synthetic.test','work that went into production is not touched');
  assert.equal(store.get('clientProjects',recent).contact,'김합성 · buyer@pulse-synthetic.test');
  assert.equal((await readdir(join(f.options.dataDir,'studio-media'))).length,2,'only the retired requests lose their files');
  assert.deepEqual(await f.app.pulseRequests.retireUnconfirmed(),{retired:0},'nothing left to do');
});
const openRoom=async(f,extra={})=>{const draft=await f.start();const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers(extra)},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));return {sent,room:(await f.call('/pulse/api/project')).data,id:sent.data.projectId};};
// writes: 늦춘 지우기(studio-media-trash.mjs)를 켠 다음 판(이 판은 꺼짐 — 손님이 지운 파일은 바탕처럼 바로 지운다).
for(const writes of [false,true])test(`after sending, a customer can still send files of every accepted kind, read them back and take them away${writes?' — with the delayed delete switched on (next release)':''}`,async t=>{
  const f=await fixture(t,writes?{mediaTrashWrites:true}:{}),{room,id}=await openRoom(f);
  assert.equal(room.project.requestFlow,true);
  const send=(opts)=>f.call('/pulse/api/studio/request-file',{raw:opts.bytes??png,csrf:room.csrf,headers:{'Content-Type':opts.type||'image/png','X-File-Name':encodeURIComponent(opts.name||'more.png'),'X-Request-Slot':opts.slot||'etc'}});
  assert.equal((await send({bytes:Buffer.from('not a png')})).status,415,'signatures are checked here too');
  assert.equal((await f.call('/pulse/api/studio/request-file',{raw:png,csrf:'wrong',headers:{'Content-Type':'image/png','X-File-Name':'a.png'}})).status,403);
  assert.equal((await f.call('/pulse/api/studio/request-file',{raw:png,csrf:room.csrf,origin:'https://evil.example',headers:{'Content-Type':'image/png','X-File-Name':'a.png'}})).status,403);
  const image=await send({slot:'logo'});assert.equal(image.status,201,JSON.stringify(image.data));
  assert.equal(image.data.file.inline,true);assert.equal(image.data.file.slot,'logo');
  const logo=await send({bytes:Buffer.from('%PDF-1.7 synthetic'),type:'application/pdf',name:'logo.pdf',slot:'logo'});assert.equal(logo.status,201,JSON.stringify(logo.data));
  assert.equal(logo.data.file.inline,false,'attachments are never inline');
  const files=logo.data.project.studio.request.files;assert.equal(files.length,2);
  assert.equal(JSON.stringify(logo.data.project).includes('diskName'),false,'disk names stay on the server');
  const served=await f.call('/pulse/api/studio/media/'+image.data.file.id);assert.equal(served.status,200);assert.match(served.headers.get('content-type'),/image\/png/);
  const staffRow=await f.staff('/api/client-projects/'+id+'/studio');
  assert.equal(staffRow.data.project.intake.files.length,1);
  const download=await f.staff('/api/client-projects/'+id+'/intake-files/'+logo.data.file.id);assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),/attachment/);
  const removed=await f.call('/pulse/api/studio/request-file/'+logo.data.file.id,{method:'DELETE',csrf:room.csrf});assert.equal(removed.status,200,JSON.stringify(removed.data));
  assert.equal(removed.data.project.studio.request.files.length,1);
  assert.equal(Object.hasOwn(removed.data,'removed'),false,'the disk name is not sent back');
  if(writes){
    // 켠 판: 파일은 그 전에 잡힌 백업이 읽도록 하루 동안 남고, 같은 커밋에서 이 의뢰 몫으로 지울 목록에 적힌다.
    const logoDisk=(await readdir(join(f.options.dataDir,'studio-media'))).find(name=>name.endsWith('.intake'));
    assert.equal((await readdir(join(f.options.dataDir,'studio-media'))).length,2,'the file stays on disk for a day');
    assert.deepEqual(f.app.store.get('studioMediaTrash',logoDisk)?.owners,['project:'+id],'and is listed for the delayed delete in the same commit');
    assert.equal(workspaceMediaNames(f.app.store.db).includes(logoDisk),false,'it leaves the backup list at once');
    for(const item of f.app.store.all('studioMediaTrash'))f.app.store.put('studioMediaTrash',item.id,{...item,counting:true,agedMs:86400000});
    assert.equal((await f.app.mediaTrash.sweep()).removed,1);
  }
  assert.equal((await readdir(join(f.options.dataDir,'studio-media'))).length,1,'the file is gone from disk');
  assert.equal((await f.staff('/api/client-projects/'+id+'/studio')).data.project.intake.files.length,0);
  assert.equal((await f.call('/pulse/api/studio/request-file/'+image.data.file.id,{method:'DELETE',csrf:'wrong'})).status,403);
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const confirmed=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,action:'request_confirm'}});assert.equal(confirmed.status,200);
  assert.equal((await f.call('/pulse/api/studio/request-file/'+image.data.file.id,{method:'DELETE',csrf:room.csrf})).status,409,'files in use after the check stay');
});
test('answers to our questions can carry a file, and only one the customer really sent',async t=>{
  const f=await fixture(t),{id}=await openRoom(f);
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const asked=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,action:'request_ask',items:[{label:'로고 파일',why:'끝 화면에 얹어요'}]}});assert.equal(asked.status,200);
  let room=(await f.call('/pulse/api/project')).data;
  const askId=room.project.studio.request.asks[0].id;
  const missing=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'request_answer',askId,text:'',fileId:'00000000-0000-4000-8000-000000000000'},csrf:room.csrf});assert.equal(missing.status,404);
  const empty=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'request_answer',askId,text:'',fileId:''},csrf:room.csrf});assert.equal(empty.status,400);
  const file=await f.call('/pulse/api/studio/request-file',{raw:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),csrf:room.csrf,headers:{'Content-Type':'image/svg+xml','X-File-Name':'logo.svg','X-Request-Slot':'logo'}});assert.equal(file.status,201,JSON.stringify(file.data));
  const answered=await f.call('/pulse/api/studio',{body:{revision:file.data.project.revision,action:'request_answer',askId,text:'',fileId:file.data.file.id},csrf:room.csrf});assert.equal(answered.status,200,JSON.stringify(answered.data));
  const ask=answered.data.project.studio.request.asks[0];assert.equal(ask.status,'answered');assert.equal(ask.fileName,'logo.svg');
  assert.equal((await f.call('/pulse/api/studio/request-file/'+file.data.file.id,{method:'DELETE',csrf:room.csrf})).status,409,'a file given as an answer stays');
});
test('a project staff made and left empty opens as a request; one with work in it keeps the old tabs',async t=>{
  const f=await fixture(t);
  const made=await f.staff('/api/client-projects',{body:{title:'담당자가 만든 프로젝트',customerName:'합성 고객',summary:'',ownerId:f.owner.id}});assert.equal(made.status<300,true,JSON.stringify(made.data));
  const id=made.data.project?.id||made.data.id;
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  assert.equal(row.requestFlow,true);
  const invited=await f.staff('/api/client-projects/'+id+'/invite',{body:{revision:row.revision}});assert.equal(invited.status,200,JSON.stringify(invited.data));
  const opened=await f.call('/pulse/api/open',{body:{invite:invited.data.invite}});assert.equal(opened.status,200,JSON.stringify(opened.data));
  assert.equal(opened.data.project.requestFlow,true);assert.equal(opened.data.project.studio.request,null);
  const csrf=opened.data.csrf;let revision=opened.data.project.revision;
  const saved=await f.call('/pulse/api/studio',{body:{revision,action:'request_save',answers:answers({email:'kim@'})},csrf});assert.equal(saved.status,200,'half-typed addresses save');revision=saved.data.project.revision;
  assert.equal(saved.data.project.studio.request.status,'writing');
  assert.equal((await f.call('/pulse/api/studio',{body:{revision,action:'request_submit',answers:answers({email:'kim@'})},csrf})).status,400,'sending checks them');
  const sent=await f.call('/pulse/api/studio',{body:{revision,action:'request_submit',answers:answers()},csrf});assert.equal(sent.status,200,JSON.stringify(sent.data));
  assert.match(sent.data.project.studio.request.number,/^P-\d{4}-[0-9A-F]{4}$/);assert.equal(sent.data.project.studio.request.status,'submitted');
  assert.equal(Object.hasOwn(sent.data.project.studio.request.answers,'consent'),false);
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const kinds=f.app.store.get('clientProjects',id).notificationEvents.map(event=>event.type);assert.ok(kinds.includes('request_received'),kinds.join());
  const old=await f.staff('/api/client-projects',{body:{title:'옛 프로젝트',customerName:'합성 고객',summary:'',ownerId:f.owner.id}});
  const oldId=old.data.project?.id||old.data.id;let oldRow=(await f.staff('/api/client-projects/'+oldId+'/studio')).data.project;
  const scene=await f.staff('/api/client-projects/'+oldId+'/studio',{body:{revision:oldRow.revision,action:'save_scene',title:'컷 1',description:'',narration:'',screenText:'',duration:3,visibility:'internal'}});assert.equal(scene.status,200);
  assert.equal(scene.data.project.requestFlow,false,'work already in the old tabs stays there');
});
test('each step tells the right person, and saving scenes stays quiet until a round is sent',async t=>{
  const f=await fixture(t),{id}=await openRoom(f,{models:[],modelChoice:'ask'});
  const events=()=>f.app.store.get('clientProjects',id).notificationEvents.map(event=>[event.type,event.audiences.join(),event.tab||'']);
  assert.deepEqual(events().find(event=>event[0]==='request_received'),['request_received','owner','desk']);
  assert.equal(events().some(event=>event[0]==='assigned'),false,'a new request is one alert, not two');
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const act=async body=>{const result=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,200,JSON.stringify(result.data));row=result.data.project;};
  await act({action:'request_ask',items:[{label:'로고 파일'}]});
  await act({action:'propose_model',modelId:'M11',note:''});
  await act({action:'request_confirm'});
  await act({action:'save_scene',title:'컷 1',description:'',narration:'',screenText:'',duration:3,visibility:'customer'});
  assert.equal(events().some(event=>event[0]==='scene_ready'),false);
  let room=(await f.call('/pulse/api/project')).data;
  const answered=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'answer_model',accept:true},csrf:room.csrf});assert.equal(answered.status,200,JSON.stringify(answered.data));
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  await act({action:'send_draft',oneLine:'한 문장',note:''});
  const types=events().map(event=>event[0]);
  for(const type of ['request_asked','model_proposed','customer_model_answer','draft_ready'])assert.ok(types.includes(type),type);
  assert.deepEqual(events().find(event=>event[0]==='draft_ready'),['draft_ready','customer','draft']);
  const live=await f.call('/pulse/api/live');
  assert.equal(live.status,200);
  const titles=live.data.notifications.map(item=>item.title);
  assert.ok(titles.includes('확인하실 것이 도착했어요'),titles.join());assert.ok(titles.includes('모델을 확인해 주세요'),titles.join());
});
test('asking more after the check keeps the check: nothing the customer sent can be taken back',async t=>{
  const f=await fixture(t),{room,id}=await openRoom(f);
  const file=await f.call('/pulse/api/studio/request-file',{raw:png,csrf:room.csrf,headers:{'Content-Type':'image/png','X-File-Name':'a.png','X-Request-Slot':'front'}});assert.equal(file.status,201);
  let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const act=async body=>{const result=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,200,JSON.stringify(result.data));row=result.data.project;};
  await act({action:'request_confirm'});await act({action:'request_ask',items:[{label:'하나 더'}]});
  assert.equal(row.studio.request.status,'confirmed');
  const now=(await f.call('/pulse/api/project')).data;
  assert.equal((await f.call('/pulse/api/studio/request-file/'+file.data.file.id,{method:'DELETE',csrf:now.csrf})).status,409);
  assert.equal((await f.call('/pulse/api/studio',{body:{revision:now.project.revision,action:'request_save',answers:answers()},csrf:now.csrf})).status,409);
  const answered=await f.call('/pulse/api/studio',{body:{revision:now.project.revision,action:'request_answer',askId:now.project.studio.request.asks[0].id,text:'네',fileId:''},csrf:now.csrf});assert.equal(answered.status,200);
  assert.equal(answered.data.project.studio.request.status,'confirmed');
});
test('while sending, the draft takes no new files or saves; a failed send puts everything back; a stuck send frees itself',async t=>{
  const f=await fixture(t),draft=await f.start(),{store}=f.app;
  await f.upload(draft.csrf);await f.upload(draft.csrf,{name:'b.png',slot:'side'});
  const row=()=>store.get('pulseRequests',draft.id),dir=join(f.options.dataDir,'pulse-request-media');
  store.put('pulseRequests',draft.id,{...row(),status:'sending',sendingAt:new Date().toISOString()});
  assert.equal((await f.upload(draft.csrf,{name:'c.png'})).status,409,'no files while sending');
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers()},csrf:draft.csrf})).status,409,'no saves while sending');
  assert.equal((await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf})).status,409,'no second send');
  store.put('pulseRequests',draft.id,{...row(),sendingAt:new Date(Date.now()-3*60000).toISOString()});
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers()},csrf:draft.csrf})).status,200,'a stuck send frees itself');
  const {sendingAt,...clean}=row();store.put('pulseRequests',draft.id,{...clean,status:'draft'});
  const [first,second]=row().files;
  await rm(join(dir,second.diskName));
  const failed=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});assert.ok(failed.status>=400);
  assert.equal(row().status,'draft','the draft stays usable');
  assert.equal(f.app.store.all('clientProjects').some(project=>project.studio?.request),false,'no half-made project');
  assert.match(failed.data.error?.message||failed.data.error,/「b\.png」 파일을 찾지 못했어요/,'says which file, in words the server does not hide');assert.equal(failed.status,409);
  assert.equal((await f.call('/pulse/api/request/media/'+second.id)).status,404);
  // 빠진 파일을 지우고 다시 보내면 잇는다. 앞서 옮겨 간 파일은 그대로 쓴다.
  assert.equal((await f.call('/pulse/api/request/media/'+second.id,{method:'DELETE',csrf:draft.csrf})).status,200);
  const again=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});assert.equal(again.status,201,JSON.stringify(again.data));
  assert.deepEqual(await readdir(dir),[]);
  assert.deepEqual(await readdir(join(f.options.dataDir,'studio-media')),[first.diskName]);
  assert.equal((await stat(join(f.options.dataDir,'studio-media',first.diskName))).nlink,1,'one name only: the backup reader refuses extra links');
});
// 파일을 옮기는 사이(두 번째 트랜잭션 직전)를 재현한다.
const duringMove=(store,step)=>{const original=store.transaction.bind(store);let calls=0;store.transaction=fn=>{calls+=1;if(calls===2)step();return original(fn);};return ()=>{store.transaction=original;};};
test('a send slower than the lock: changes made meanwhile stop it and nothing is lost, an untouched slow send still goes through',async t=>{
  const f=await fixture(t),draft=await f.start(),{store}=f.app,dir=join(f.options.dataDir,'pulse-request-media'),media=join(f.options.dataDir,'studio-media');
  await f.upload(draft.csrf);
  const row=()=>store.get('pulseRequests',draft.id),[first]=row().files,send=()=>f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});
  // 2분이 지나 풀린 잠금 위로 손님이 저장했다.
  let restore=duringMove(store,()=>store.put('pulseRequests',draft.id,{...row(),status:'draft',updatedAt:new Date().toISOString()}));
  const changed=await send();restore();
  assert.equal(changed.status,409,JSON.stringify(changed.data));assert.match(changed.data.error?.message||changed.data.error,/다시 보내 주세요/);
  assert.equal(row().status,'draft');assert.ok((await readdir(media)).includes(first.diskName),'the file waits on the project side');
  assert.equal(store.all('clientProjects').some(project=>project.studio?.request),false,'no project from the stale list');
  // 다른 보내기가 잠금을 가져갔다: 그쪽이 쓰는 파일과 잠금 표시를 건드리지 않는다.
  restore=duringMove(store,()=>store.put('pulseRequests',draft.id,{...row(),sendingId:'someone-else'}));
  assert.equal((await send()).status,409);restore();
  assert.equal(row().sendingId,'someone-else');assert.equal(row().status,'sending');
  assert.ok((await readdir(media)).includes(first.diskName),'the other send finds the file where this one left it');
  const {sendingId,sendingAt,...free}=row();store.put('pulseRequests',draft.id,{...free,status:'draft'});
  // 잠금은 지났지만 아무도 건드리지 않았으면 그대로 접수된다.
  restore=duringMove(store,()=>store.put('pulseRequests',draft.id,{...row(),sendingAt:new Date(Date.now()-3*60000).toISOString()}));
  const slow=await send();restore();
  assert.equal(slow.status,201,JSON.stringify(slow.data));assert.equal(row().status,'submitted');
  assert.equal(store.get('clientProjects',slow.data.projectId).studio.assets[0].diskName,first.diskName,'the file that was already moved is on the project');
  assert.deepEqual(await readdir(dir),[]);
});
test('a send that finishes after another one was received does not make a new link and cut the customer off',async t=>{
  const f=await fixture(t),draft=await f.start(),{store}=f.app;await f.upload(draft.csrf);
  const made=await f.staff('/api/client-projects',{body:{title:'먼저 접수된 프로젝트',customerName:'합성 고객',summary:'',ownerId:f.owner.id}}),id=made.data.project?.id||made.data.id,before=store.get('clientProjects',id).inviteRevision;
  const restore=duringMove(store,()=>store.put('pulseRequests',draft.id,{...store.get('pulseRequests',draft.id),status:'submitted',submittedAt:new Date().toISOString(),projectId:id,number:'P-1'}));
  const late=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});restore();
  assert.equal(late.status,409,JSON.stringify(late.data));assert.match(late.data.error?.message||late.data.error,/이미 보낸/);
  assert.equal(store.get('clientProjects',id).inviteRevision,before);
  assert.equal(store.get('pulseRequests',draft.id).status,'submitted','the received send stays');
});
test('files no draft points at are swept after a day, whatever crashed; files in use and fresh ones stay',async t=>{
  const f=await fixture(t),draft=await f.start(),{store}=f.app,dir=join(f.options.dataDir,'pulse-request-media');await f.upload(draft.csrf);
  const [used]=store.get('pulseRequests',draft.id).files,old=new Date(Date.now()-2*86400000);
  const orphan='00000000-0000-4000-8000-000000000001.png',part='00000000-0000-4000-8000-000000000002.part',fresh='00000000-0000-4000-8000-000000000003.png',foreign='keep-me.txt';
  for(const name of [orphan,part,fresh,foreign])await writeFile(join(dir,name),png);
  for(const name of [orphan,part,foreign,used.diskName])await utimes(join(dir,name),old,old);
  await f.app.pulseRequests.pruneDrafts();
  assert.deepEqual((await readdir(dir)).sort(),[used.diskName,fresh,foreign].sort());
});
test('a send that stopped halfway and was never tried again leaves nothing behind after 14 days, and removing a file takes the moved copy too',async t=>{
  const f=await fixture(t),draft=await f.start(),{store}=f.app,dir=join(f.options.dataDir,'pulse-request-media'),media=join(f.options.dataDir,'studio-media'),old=new Date(Date.now()-15*86400000).toISOString();
  await f.upload(draft.csrf);
  const row=store.get('pulseRequests',draft.id),[file]=row.files;
  await mkdir(media,{recursive:true});await rename(join(dir,file.diskName),join(media,file.diskName));
  const second=(await f.upload(draft.csrf,{name:'b.png',slot:'side'})).data.file;
  const secondDisk=store.get('pulseRequests',draft.id).files.find(item=>item.id===second.id).diskName;await rename(join(dir,secondDisk),join(media,secondDisk));
  assert.equal((await f.call('/pulse/api/request/media/'+second.id,{method:'DELETE',csrf:draft.csrf})).status,200);
  assert.equal((await readdir(media)).includes(secondDisk),false,'taken away means gone from both folders');
  store.put('pulseRequests',draft.id,{...store.get('pulseRequests',draft.id),status:'sending',sendingAt:old,sendingId:'stopped',updatedAt:old});
  await f.app.pulseRequests.pruneDrafts();
  assert.equal(store.get('pulseRequests',draft.id),null);
  assert.equal((await readdir(media)).includes(file.diskName),false);
  assert.equal((await readdir(dir)).includes(file.diskName),false);
});
test('removing a stale draft is marked first: a stop halfway finishes on the next sweep, and its link no longer opens anything',async t=>{
  const f=await fixture(t),draft=await f.start(),{store}=f.app,dir=join(f.options.dataDir,'pulse-request-media');await f.upload(draft.csrf);
  const row=store.get('pulseRequests',draft.id);
  store.put('pulseRequests',draft.id,{...row,status:'removing'});
  assert.equal((await f.call('/pulse/api/request')).data.draft,null);
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers()},csrf:draft.csrf})).status,401);
  await f.app.pulseRequests.pruneDrafts();
  assert.equal(store.get('pulseRequests',draft.id),null);assert.deepEqual(await readdir(dir),[]);
});
test('sending counts as touching the draft, and a stuck lock frees without leaving its marks',async t=>{
  const f=await fixture(t),draft=await f.start(),{store}=f.app;await f.upload(draft.csrf);
  const old=new Date(Date.now()-15*86400000).toISOString(),row=()=>store.get('pulseRequests',draft.id);
  store.put('pulseRequests',draft.id,{...row(),updatedAt:old});
  const restore=duringMove(store,()=>{assert.notEqual(row().updatedAt,old);});
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});restore();assert.equal(sent.status,201);
  const other=await f.start();await f.upload(other.csrf,{name:'c.png'});
  store.put('pulseRequests',other.id,{...store.get('pulseRequests',other.id),status:'sending',sendingAt:new Date(Date.now()-3*60000).toISOString(),sendingId:'stopped'});
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers()},csrf:other.csrf})).status,200);
  const saved=store.get('pulseRequests',other.id);assert.equal(saved.status,'draft');assert.equal(saved.sendingId,undefined);assert.equal(saved.sendingAt,undefined);
});
test('a stale draft saved at the last moment stays',async t=>{
  const f=await fixture(t),draft=await f.start(),{store}=f.app;await f.upload(draft.csrf);
  const old=new Date(Date.now()-15*86400000).toISOString();
  store.put('pulseRequests',draft.id,{...store.get('pulseRequests',draft.id),updatedAt:old});
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers()},csrf:draft.csrf})).status,200);
  await f.app.pulseRequests.pruneDrafts();
  assert.ok(store.get('pulseRequests',draft.id),'saved again, so it stays');
  assert.equal((await readdir(join(f.options.dataDir,'pulse-request-media'))).length,1);
});
test('a staff project with files or messages already in it keeps the old tabs',async t=>{
  const f=await fixture(t);
  const made=await f.staff('/api/client-projects',{body:{title:'자료 있는 프로젝트',customerName:'합성 고객',summary:'',ownerId:f.owner.id}});
  const id=made.data.project?.id||made.data.id;let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  assert.equal(row.requestFlow,true);
  const response=await fetch(f.base+'/api/client-projects/'+id+'/studio/media',{method:'POST',headers:{Cookie:'synk_company_session='+f.token,'X-CSRF-Token':'staff-csrf',Origin:f.app.origin,'Content-Type':'image/png','X-File-Name':'a.png','X-Project-Revision':String(row.revision)},body:png});
  assert.equal(response.status,201);
  assert.equal((await f.staff('/api/client-projects/'+id+'/studio')).data.project.requestFlow,false);
});
test('the request number carries the Korean date, not the server UTC date (03:34 KST on the 10th is P-1110, not P-1109)',async t=>{
  const at=new Date();at.setUTCHours(18,34,0,0);const iso=at.toISOString(),kst=new Date(at.getTime()+9*3600000);
  const day=String(kst.getUTCMonth()+1).padStart(2,'0')+String(kst.getUTCDate()).padStart(2,'0');
  assert.notEqual(day,iso.slice(5,7)+iso.slice(8,10),'this clock crosses the Korean date line');
  const f=await fixture(t,{clock:()=>iso}),draft=await f.start();
  assert.equal((await f.call('/pulse/api/request/save',{body:{answers:answers(),step:'where'},csrf:draft.csrf})).status,200);
  assert.equal((await f.upload(draft.csrf)).status,201);
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers()},csrf:draft.csrf});
  assert.equal(sent.status,201,JSON.stringify(sent.data));
  assert.match(sent.data.number,new RegExp('^P-'+day+'-[0-9A-F]{4}$'));
});

// 12-10 4차 보완(GA3): 배포 전에 지운 모델(F01)을 저장해 둔 공개 초안을 열린 구 탭이 계속 편집해도 1차 · 2차 자동 저장과 보내기가 막히지 않는다.
// 그 초안이 들고 있던 ID만 빼 주고, 처음 보는 카탈로그 밖 ID(M05)는 여전히 400이다. 초안 응답에는 뺀 ID 배열 대신 modelStepOpen만 내린다.
test('a public draft that already held a deleted model keeps saving and submits from an old tab, while a new unknown id is refused',async t=>{
  const f=await fixture(t),draft=await f.start();
  const row=f.app.store.get('pulseRequests',draft.id);
  f.app.store.put('pulseRequests',row.id,{...row,answers:{...row.answers,...normalizeRequestAnswers(answers({models:[]})),models:['F01'],hair:'look-2',outfit:'look-1'}});
  const oldTab=answers({models:['F01'],modelChoice:''});
  const first=await f.call('/pulse/api/request/save',{body:{answers:oldTab,step:'cast'},csrf:draft.csrf});
  assert.equal(first.status,200,JSON.stringify(first.data));
  assert.deepEqual(first.data.draft.answers.models,[]);assert.equal(first.data.draft.answers.hair,'');assert.equal(first.data.draft.answers.outfit,'');
  assert.equal(Object.hasOwn(first.data.draft,'droppedModels'),false);assert.equal(first.data.draft.modelStepOpen,true);
  assert.deepEqual(f.app.store.get('pulseRequests',draft.id).droppedModels,['F01']);
  const second=await f.call('/pulse/api/request/save',{body:{answers:{...oldTab,name:'두 번째 저장'},step:'cast'},csrf:draft.csrf});
  assert.equal(second.status,200,JSON.stringify(second.data));assert.equal(second.data.draft.answers.name,'두 번째 저장');
  const unknown=await f.call('/pulse/api/request/save',{body:{answers:{...oldTab,models:['M05']},step:'cast'},csrf:draft.csrf});
  assert.equal(unknown.status,400,'an id the draft never held is refused');
  const picked=await f.call('/pulse/api/request/save',{body:{answers:{...oldTab,models:['F01','F12']},step:'cast'},csrf:draft.csrf});
  assert.equal(picked.status,200,JSON.stringify(picked.data));assert.deepEqual(picked.data.draft.answers.models,['F12']);
  assert.equal(Object.hasOwn(picked.data.draft,'modelStepOpen'),false,'a current model closes the flag');
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:oldTab},csrf:draft.csrf});
  assert.equal(sent.status,201,JSON.stringify(sent.data));
  const room=await f.call('/pulse/api/project');
  assert.equal(room.status,200);assert.ok(!room.data.project.studio.request.answers.models.includes('F01'));
  assert.equal(Object.hasOwn(room.data.project.studio.request,'droppedModels'),false);
});

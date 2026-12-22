// 다국어 판 2(2026-11-09, 기획 12-2 「사전 검사」) — 영어 사전 대조. pulse-i18n-screen.test.mjs에서 떼어 왔다(11-09 회사 사슬 58).
// 구문 트리 도우미 pulse-i18n-scan.mjs가 저장소 devDependency acorn을 쓴다. 회사 판 시험은 예비 노드 Linux 격리 컨테이너(node_modules 없음)에서도 돌아야 하므로
// 이 시험 · 도우미 · pulse-i18n-server-errors.test.mjs는 회사 판에 싣지 않고 저장소에서만 돈다(사슬 58 make-carry NOT_IN_RELEASE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {scanModule} from './pulse-i18n-scan.mjs';
import en from './public/pulse-app/i18n/en.mjs';

// 영어 사전 대조(기획 12-2 「사전 검사」 · 판 2): 손님 화면 모듈의 t('…') · k('…') 키는 모두 사전에 있고(빠진 키 0),
// 사전의 모든 키는 화면 · 서버 코드의 문자열로 실제로 쓰인다(죽은 키 0 — 서버 오류 문장은 서버가 만든다). 손님 길 모듈은 번역 틀 밖 한글도 0이다
// (직원 전용 · 옛 탭 · 저장값은 줄 끝 // i18n-skip 또는 // i18n-skip-start … -end 표시 — pulse-i18n-scan.mjs). 원문을 고치면 옛 키를 지워야 지나간다.
const APP=new URL('./public/pulse-app/',import.meta.url),ROOT=new URL('./',import.meta.url);
const SCREEN=readdirSync(APP).filter(name=>name.endsWith('.mjs')&&readFileSync(new URL(name,APP),'utf8').includes("from './i18n.mjs'"));
// 고객 방(usesRoom) 손님 길에서 그려지는 모듈 — 판 2에서 통째로 번역 틀을 지난다. 손님 길에 새 모듈이 생기면 여기에 더한다.
const CUSTOMER=['request-flow.mjs','request-draft.mjs','request-data.mjs','request-backend.mjs','casting-catalog.mjs','film-home.mjs','hall.mjs','film-views.mjs','film-review.mjs','room-view.mjs','films-view.mjs','views.mjs','production-context.mjs','feedback-rounds-view.mjs','deliverables-view.mjs','kickoff-view.mjs','changes-view.mjs','app.mjs','install.mjs','push.mjs','api.mjs','locale-menu.mjs','persona-view.mjs','my-models.mjs','marketing-view.mjs','share-view.mjs'];
test('영어 사전: 손님 화면의 t() · k() 문장은 빠짐없이 있고, 손님 길에 틀 밖 한글이 없고, 쓰이지 않는 키는 없다',()=>{
  assert.ok(SCREEN.length>=5,SCREEN.join(','));
  const calls=new Map(),scans=new Map();
  for(const name of new Set([...SCREEN,...CUSTOMER])){const result=scanModule(readFileSync(new URL(name,APP),'utf8'));scans.set(name,result);for(const [key,vars]of result.keys)calls.set(key,[...(calls.get(key)||[]),...vars]);}
  for(const title of ['RIVET EP.03','NOCTIN EP.03']){
    assert.ok(scans.get('films-view.mjs').keys.has(title),title);
    assert.equal(en[title],title);
  }
  const missing=[...calls.keys()].filter(key=>!Object.hasOwn(en,key));
  assert.deepEqual(missing,[],'사전에 없는 t() · k() 문장');
  for(const name of CUSTOMER){
    const {loose,dynamic}=scans.get(name);
    assert.deepEqual(loose.map(item=>`${item.line}: ${item.text}`),[],name+' — 번역 틀 밖 한글(직원 전용 · 저장값이면 i18n-skip 표시)');
    assert.deepEqual(dynamic.map(item=>`${item.line}: ${item.text}`),[],name+' — 정적 문장이 아닌 t() 키');
  }
  const read=url=>{try{return readFileSync(url,'utf8');}catch{return '';}};
  const sources=[...readdirSync(APP).filter(name=>/\.(mjs|js)$/.test(name)).map(name=>read(new URL(name,APP))),...readdirSync(ROOT).filter(name=>name.endsWith('.mjs')&&!name.endsWith('.test.mjs')).map(name=>read(new URL(name,ROOT))),read(new URL('../../../../../tools/company-messenger/web-push-service.mjs',import.meta.url))];
  const quoted=text=>sources.some(src=>["'",'"','`'].some(q=>src.includes(q+text+q)));
  const dead=Object.keys(en).filter(key=>!calls.has(key)&&!quoted(key.includes('\u0004')?key.split('\u0004')[1]:key));
  // PI8 화면 개편에서 중복 머리말을 없앴다. 같은 배포를 쓰는 기존 고객 화면을 위해 승인된 사전 바이트는 유지한다.
  // 고객 방에서 내려간 일반 예시 세 문장도 이미 열린 이전 화면을 위해 사전에 보존한다.
  // 아래 네 키 외의 미사용 키와 현재 화면에서 빠진 번역은 계속 실패한다.
  assert.deepEqual(dead,[
    '저희가 만든 광고의 한 장면이에요. 「霜の肌理」 홀리데이 기프트 · 가상 브랜드로 만든 자체 작품',
    '완성 영상의 예시예요. 「霜の肌理」 홀리데이 기프트 · 가상 브랜드로 만든 자체 작품',
    '다음에 받으실 장면 이미지의 예시예요. 장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있어요.',
    '글 콘티 · {round}판 · {count}컷 · {sec}초 · 영상 전 확인 {step}'
  ],'보존 대상으로 명시하지 않은 미사용 번역 키');
  for(const [key,value]of Object.entries(en)){
    const forms=typeof value==='string'?[value]:Object.values(value);
    assert.ok(forms.length&&forms.every(form=>typeof form==='string'&&form.trim()),key);
    const names=text=>[...String(text).matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map(m=>m[1]).sort().join(',');
    const source=key.includes('\u0004')?key.split('\u0004')[1]:key;
    // 영어에만 있는 자리표(예: 달 이름 {mon})는 그 문장을 부르는 모든 자리가 값을 넘겨야 한다.
    const passes=name=>(calls.get(key)||[]).length>0&&calls.get(key).every(vars=>new RegExp(`(^|[{,\\s])${name}\\s*[:,}]`).test(vars.trim()));
    for(const form of forms)for(const name of names(form).split(',').filter(Boolean))assert.ok(names(source).split(',').includes(name)||passes(name),`${key}: 영어에만 있는 자리표 {${name}}를 넘기지 않는 자리가 있다`);
  }
});

// 2026-11-26 정지 그림 말(결정 11-18 · 11-26): 영어는 샷마다 먼저 보이는 정지 그림을 still image로 쓴다. 서버 메일 · 알림 사전(pulse-locale.mjs)이
// 「…」로 앱 단추 이름을 가리키면 그 영어 안내도 앱 사전의 단추 이름을 “…”로 그대로 쓴다(따옴표 없이 풀어 쓴 문장은 그대로 둔다). 한쪽만 바꾸면 메일과 앱 단추가 어긋난다.
test('영어 사전: scene image를 쓰지 않고, 메일 · 알림이 따옴표로 부르는 단추 이름은 앱 단추와 같다',async()=>{
  const {SERVER_DICTIONARIES}=await import('./pulse-locale.mjs');
  const server=SERVER_DICTIONARIES.en,forms=value=>typeof value==='string'?[value]:Object.values(value);
  for(const dict of [en,server])for(const [key,value]of Object.entries(dict))for(const form of forms(value))assert.doesNotMatch(form,/scene image/i,key);
  let checked=0;
  for(const [key,value]of Object.entries(server))for(const form of forms(value)){
    if(!form.includes('“'))continue;
    for(const [,name]of key.matchAll(/「([^」]+)」/g))if(typeof en[name]==='string'){checked++;assert.ok(form.includes('“'+en[name]+'”'),`${key}: 앱 단추 “${en[name]}”와 다르다 — ${form}`);}
  }
  assert.ok(checked>=10,'대조한 단추 이름 수 '+checked);
});

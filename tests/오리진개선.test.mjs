import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 반복확인 } from '../tools/lib/성과후속.mjs';
import { 사전점검, 작업제안, 협업추천, 검수분석, 재발확인 } from '../tools/lib/개선기획.mjs';
import { 업무효과, 대조 } from '../tools/lib/업무효과.mjs';
import { 문의대조, 상세글, 개선점검 } from '../tools/lib/개선점검.mjs';
import { 운영보고, 담당표 } from '../tools/오리진성과보고.mjs';
import 판 from '../tools/오리진판.js';
import 성과 from '../tools/lib/오리진성과.cjs';

const 지금 = Date.parse('2026-12-16T03:00Z');
function 임시(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-impact-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('다른 검수자와 재검수는 한 작업에 한 번, 사전 점검에는 관련 지적만 보인다', t => {
  const root = 임시(t), 이력 = new Map();
  for (const [id, 일, 처리] of [['ab-2', 13, '반영'], ['ab-2-r2', 14, '반영'], ['ab', 11, '반영'], ['cd', 15, '보류']]) {
    const 이름 = 'origin-' + id, dir = path.join(root, 이름);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, '묶음.json'), JSON.stringify({ 이름, 만든때: '2026-12-' + 일 + 'T00:00Z', 도구: 'tools/검수묶음.mjs' }));
    const 지적 = Array(2).fill({ 문제: '원문비공개 UTC 날짜', 처리, 등급: 'P1' });
    fs.writeFileSync(path.join(dir, '지적표.json'), JSON.stringify({ 이름, 지적 }));
  }
  const r = 반복확인(root, ['ab', 'ab-2', 'cd'], '2026-12-03', 지금, 이력);
  assert.equal(r.첫시험.length, 1);
  assert.equal(r.첫시험[0].작업수, 2);
  assert.equal(이력.get('ab-2').최초, Date.parse('2026-12-13T00:00Z'));
  const 초안 = 사전점검('달력 날짜를 파일에 저장', '작음', r.첫시험);
  assert.equal(초안.확인[0].과거작업, 2);
  assert.equal(초안.확인[0].유형, '날짜와 시각');
  assert.doesNotMatch(JSON.stringify(초안), /원문비공개/);
  assert.equal(사전점검('문구만 수정', '작음', r.첫시험).확인.length, 0);
});

test('두 번째 검출 이후 관련 작업 다섯 건만 시간순으로 대조한다', () => {
  const 유형 = '파일 경로';
  const 이력 = new Map([9,8,7,6,5,4,3,2,1].map(i => [i, { 최초: i, 유형: new Map([1,2,4,9].includes(i) ? [[유형,i]] : []) }]));
  const 착수 = new Map([1,2,4,5,6,7,8,9].map(i=>[i,i]));
  착수.set(3,1); // 지적 전 이미 시작해 놓고 검수만 늦어진 일
  const 결과 = 재발확인(유형, 이력, 착수);
  assert.deepEqual(결과.다음작업, [4,5,6,7,8]);
  assert.deepEqual(결과.재확인, [4]);
});
const 작업 = (id, 제목, 상태 = '기획됨') => ({
  id, 제목, 머리: { 부서: 'ALL', 상태, 크기: '작음' }, 기록: [], 절: new Map(), 줄들: [],
});
test('복구 위험은 작은 일에도 표시하고, 판이나 검수 결과를 고치지 않는다', () => {
  const b = 작업('one', '기존 자료를 덮어쓰는 동기화');
  const before = structuredClone(b);
  assert.ok(작업제안(b).보강);
  assert.equal(작업제안(b).협업, null);
  assert.deepEqual(b, before);
  b.제목 = '띄어쓰기';
  b.기록.push({ 글: '삭제 또는 중복 발송' });
  assert.equal(작업제안(b).보강, false);
  for (const 설명 of ['공지 일괄 전송', '플랫폼별 출력 정리']) {
    const 결과 = 사전점검(설명, '작음');
    assert.ok(결과.보강 && 결과.확인.length);
  }
});
test('설계와 기획만 추천한다. 반려 이력은 작업 수와 분리하고 앞 기간과 겹치지 않는다', () => {
  const b = 작업('x','신청', '반영됨');
  for (const [날, 상태, 검수] of [['02','반영됨','첫 검수 통과'],['03','설계중','통과 못 함'],['06','반영됨','고쳐서 통과(3회)']]) {
    const d = '2026-12-' + 날;
    b.기록.push({ 이전:'검수중', 날:d, ms:Date.parse(d), 상태, 덧말:{검수} });
  }
  const r = 검수분석([b,작업('y','집계'),작업('z','덮어쓰기','만드는중')], 지금, { 첫시험:[] }, new Map());
  assert.equal(r.이전.전체.검수, 1);
  assert.equal(r.이번.전체.검수, 2);
  assert.equal(r.작업수, 1);
  assert.equal(r.집중수정, 3);
  assert.deepEqual(r.예정.map(x=>x.id), ['y']);
});
test('고객이 원하는 결과부터 자산과 첫 확인을 찾고, 관련 없는 사업은 억지로 연결하지 않는다', () => {
  const 유학 = 협업추천('한국 유학을 준비하는 학생의 첫 캠퍼스 생활');
  assert.deepEqual(유학.후보.map(x=>x.담당), ['LIFE','STUDIOS','EXPERIENCE','PRODUCTS','PULSE']);
  assert.match(유학.첫확인, /과제/);
  assert.equal(협업추천('사장님 광고').후보[0].담당, 'PULSE');
  assert.equal(협업추천('한국어 대사').후보[0].담당, 'STUDIOS');
  assert.equal(협업추천('AI 숙제').후보[0].담당, 'ACADEMY');
  assert.equal(협업추천('테스트 로그 정리'), null);
});

const 장부 = () => '## 유호님께\n\n- 24시간 넘게 답하지 못한 고객 문의가 셋 그대로 있습니다.\n## 지난 일\n';
test('오래된 3건을 현재 0건으로 해제한다. 확인할 수 없는 경우 해제하지 않는다', async () => {
  const r = await 문의대조(async()=>({ count:0,items:[] }), 장부);
  assert.equal(r.이전,3);
  assert.equal(r.조치,'현재 경고 해제');
  for(const read of [()=>null,()=>({failed:true,count:0,items:[]}),()=>({count:0,items:[],unreadableCount:1}),
    ()=>({count:1,items:[]}),()=>{throw Error('연결 끊김');}]) {
    const v = await 문의대조(read, 장부);
    assert.equal(v.건수,null);
    assert.equal(v.조치,undefined);
  }
});
test('미응답 건수만 남기고 문의 원문과 지난 기록을 가져오지 않는다', async () => {
  const r=await 문의대조(()=>({count:1,items:[{id:'비공개'}]}),()=>'## 유호님께\n\n## 지난 일\n24시간 미응답 고객 문의 2건');
  assert.equal(r.건수,1);
  assert.equal(r.이전,null);
  assert.doesNotMatch(JSON.stringify(r), /비공개/);
});

const 값 = (초, 수정, 원) => ({실사용:1,고객초:초,직원초:10,수정초:수정,복구초:5,총비용원:원,필수통과:true});
const 모의 = () => ({ 판:1,근거:'모의',비교:[{
  업무:'reply',마감:'2026-12-15',최고본:'a'.repeat(64),후보:'b'.repeat(64),평가기준:'c'.repeat(64),
  표본:['A','B'].map((후보위치,i)=>({입력:String(i).repeat(64),기존:값(60,20,100),새방식:값(30,10,80),후보위치,가림선택:후보위치})),
}]});
test('같은 과제의 가림 평가에서 두 위치를 복원하고 건당 절감과 품질을 함께 확인한다', () => {
  const [r] = 대조(모의(),지금);
  assert.equal(r.부담.기존.사람초,95);
  assert.equal(r.부담.절감초,40);
  assert.equal(r.부담.절감원,20);
  assert.equal(r.품질.승,2);
  assert.equal(r.품질.다음,'추가 검증 후보');
  assert.match(상세글({효과:{비교:[r]}}).join(''),/2승/);
});
test('실패한 시도의 복구 비용과 시간을 포함하고 필수 조건 퇴행부터 보고한다', () => {
  const x=모의(), [a,b]=x.비교[0].표본;
  Object.assign(a.새방식,{실사용:0,복구초:55,필수통과:false});
  const [r]=대조(x,지금);
  assert.equal(r.부담.새방식.사람초,160);
  assert.equal(r.부담.절감원,-60);
  assert.equal(r.품질.회귀,1);
  assert.equal(r.품질.다음,'필수 조건 수정');
  b.새방식.실사용=0;
  assert.equal(대조(x,지금)[0].부담.절감초,null);
});
test('동률을 승리로 부풀리지 않고 같은 쪽에 몰린 결과를 걸러낸다', () => {
  const x=모의(), [a,b]=x.비교[0].표본;
  a.가림선택='동률'; b.가림선택='A';
  assert.equal(대조(x,지금)[0].품질.다음,'기존 최고본 유지');
  b.후보위치='A';
  assert.match(대조(x,지금)[0].품질.다음,/재비교/);
});
test('중복 과제와 업무, 원문 필드, 잘못된 시각과 수치를 거절한다', () => {
  for(const change of [
    v=>v.표본.push(v.표본[0]), v=>v.후보=v.최고본, v=>v.마감='2026-12-16', v=>v.마감='2026-02-29',
    v=>v.표본[0].기존.총비용원=-1,v=>v.표본[0].가림선택='기존',v=>v.표본[0].자료='임의 글',
    v=>v.표본[0].기존.직원초=Number.MAX_SAFE_INTEGER,v=>delete v.표본[0].새방식,
  ]) {const x=모의(); change(x.비교[0]); assert.throws(()=>대조(x,지금));}
  const x=모의(); x.비교.push(x.비교[0]); assert.throws(()=>대조(x,지금));
});
test('모의 자료는 운영 집계에서 제외하고 기존 관측은 독립적으로 유지한다', t => {
  const root=임시(t), d=path.join(root,'.tmp','오리진','승인성과'), f=path.join(d,'업무비교.json');
  fs.mkdirSync(d,{recursive:true});
  const x=모의();
  const 조회=()=>업무효과(root,[{비교불가:true}],지금);
  assert.equal(조회().상태,'승인 비교 없음');
  fs.writeFileSync(f,JSON.stringify(x));
  assert.equal(조회().상태,'비교 자료 점검');
  assert.equal(조회().실측.length,1);
  x.근거='승인집계';fs.writeFileSync(f,JSON.stringify(x));
  assert.equal(조회().비교.length,1);
});

test('분류 이름 불일치를 재발 0건으로 표시하지 않는다', () => {
  assert.throws(()=>검수분석([],지금,{첫시험:[{유형:'다른 이름'}]},new Map()));
});
test('운영 요점에 집계만 합치고 판이 달라지면 분석을 보류한다', async t => {
  const root=임시(t), cards=판.판읽기(), ids=cards.map(b=>b.id);
  const 입력=()=>({요점:['기존 보고'],실적:[],반복:{첫시험:[]},검수:성과.검수집계(cards,지금)});
  const 결과=await 개선점검(입력(),root,지금,ids,new Map(),async()=>({count:1,items:[{id:'고객번호'}]}));
  assert.ok(결과.개선.분석);
  assert.equal(결과.요점[0],'기존 보고');
  assert.doesNotMatch(JSON.stringify(결과),/고객번호/);
  assert.equal((await 개선점검(입력(),root,지금,['누락'],new Map(),()=>null)).개선.분석,null);
});
test('조회 때 이미 대조한 판은 다시 읽지 않고 장이 빠지거나 검수 내역이 어긋나면 분석을 보류한다',async t=>{
  const root=임시(t), cards=판.판읽기(), now=Date.now();
  const r={날:new Date(now+32400000).toISOString().slice(0,10),검수:성과.검수집계(cards,now),
    결과:[],깨진줄:0,급증:false,진단자료:{장목록:cards.map(b=>b.id)}};
  const 다시읽기=t.mock.method(판,'판읽기');
  const 조회=(자료,대조판)=>운영보고(자료,now,담당표(),root,async()=>null,false,now,대조판);
  assert.deepEqual((await 조회(r,cards)).개선.분석.이번,r.검수);
  assert.equal((await 조회(r,cards.slice(1))).개선.분석,null);
  assert.equal((await 조회({...r,검수:{...r.검수,확인필요:true}},cards)).개선.분석,null);
  assert.equal(다시읽기.mock.callCount(),0);
  await 조회(r);
  assert.equal(다시읽기.mock.callCount(),1);
});

test('최신 판을 넘길 때만 개선 분석과 문의 대조를 함께 실행한다',async t=>{
  const root=임시(t), cards=판.판읽기(), now=Date.now();
  const r={날:new Date(now+32400000).toISOString().slice(0,10),검수:성과.검수집계(cards,now),
    결과:[],깨진줄:0,급증:false,진단자료:{장목록:cards.map(b=>b.id)}};
  let calls=0;
  const 조회=async()=>{ calls++; return { count:0, items:[] }; };
  assert.equal((await 운영보고(r,now,담당표(),null,조회)).개선,undefined);
  assert.equal((await 운영보고(r,now-600001,담당표(),root,조회)).개선,undefined);
  assert.equal(calls,0);
  const v=await 운영보고(r,now,담당표(),root,조회);
  assert.equal(calls,1);
  assert.equal(v.개선.문의.건수,0);
  assert.deepEqual(v.개선.분석.이번,r.검수);
});

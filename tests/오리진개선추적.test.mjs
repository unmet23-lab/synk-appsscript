import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 검수분석, 작업제안 } from '../tools/lib/개선기획.mjs';
import { 미통과대조, 증감, 유형대조 } from '../tools/lib/개선추적.mjs';
import { 사례모음, 사례추천, 사례현황 } from '../tools/lib/부서사례.mjs';
import { 반복확인 } from '../tools/lib/성과후속.mjs';
import 판 from '../tools/오리진판.js';
import 성과 from '../tools/lib/오리진성과.cjs';

const now = Date.parse('2026-12-16T12:00:00+09:00');
const 시작 = '2026-12-03';
const 날짜 = 날 => Date.parse(날 + 'T11:00:00+09:00');
const 실패 = (날 = 시작) => ({ 날, ms: 날짜(날), 이전:'검수중', 상태:'설계중', 덧말:{검수:'통과 못 함'} });
const 통과 = (날 = '2026-12-07', 검수 = '첫 검수 통과') => ({ ...실패(날), 상태:'반영됨', 덧말:{검수} });
const 카드 = (id, 상태, 기록 = [], 부서 = 'MARKETING') => ({ id, 머리:{상태,부서}, 제목:'유학 준비표', 기록, 절:new Map(), 줄들:[] });
const 반복 = { 상태:'정상', 첫시험:[] };
test('첫 통과율의 분모에는 미통과가 들어가고 통과당 수정은 통과만 센다', () => {
  const a = { 검수:31, 첫통과:3, 수정통과:23, 미통과:5, 수정횟수:79, 제외:3 };
  const b = { 검수:6, 첫통과:3, 수정통과:2, 미통과:1, 수정횟수:4, 제외:0 };
  const r = 증감(a,b);
  assert.equal(r.전.첫통과율, 3/31);
  assert.equal(r.전.통과당수정, 79/26);
  assert.equal(r.통과당수정차, 4/5-79/26);
  assert.equal(r.첫통과율차, 0.5-3/31);
  assert.equal(증감(a,{...b,첫통과:0,수정통과:0}).통과당수정차, null);
});
test('두 기간은 한국 자정에서 나누고 직전 기간 마지막 날 저녁도 센다', () => {
  const t = 통과('2026-12-02'); t.ms = 날짜(시작) - 11*3600000 - 1;
  const c = 카드('a','반영됨',[t,실패(),통과()]);
  const {이전, 이번, 변화} = 검수분석([c],now,반복,new Map());
  assert.deepEqual([이전.전체.검수,이번.전체.검수,변화.첫통과율차],[1,2,-0.5]);
  assert.equal(검수분석([],now,반복,new Map()).변화.첫통과율차,null);
});
test('마지막 미통과 뒤 실제 통과와 현재 반영이 모두 필요하다', () => {
  const r=미통과대조([
    카드('a','반영됨',[실패(),통과()]),카드('b','보류',[실패(),통과()]),
    카드('c','유호님께',[실패(),실패('2026-12-06')]),
    카드('d','반영됨',[실패(),통과('2026-12-10','생략')]),
    카드('e','설계중',[실패(),통과(),실패('2026-12-14')]),
    카드('f','반영됨',[실패('2026-12-02'),통과()]),
  ],now);
  assert.deepEqual([r.횟수,r.작업수,r.반영],[7,5,1]);
  assert.deepEqual(r.목록.map(x=>x.구분),['통과 후 반영','보류','판단 대기','확인 필요','재진행']);
  assert.equal(r.목록.at(-1).이후통과,null);
  // 검수에서 막힌 뒤 판 밖 세션이 끝내고 닫은 장은 「확인 필요」로 남지 않는다
  const 맡음={날:'2026-12-08',ms:날짜('2026-12-08'),이전:'설계중',상태:'보류',글:'판 밖에서 만든다: 시험',덧말:{}};
  const 닫음={날:'2026-12-14',ms:날짜('2026-12-14'),이전:'보류',상태:'반영됨',글:'',덧말:{검수:'첫 검수 통과',올린날:'2026-12-12'}};
  assert.equal(미통과대조([카드('g','반영됨',[실패(),맡음,닫음])],now).목록[0].구분,'판 밖 반영');
  // 닫은 뒤 지적을 고치러 다시 연 회차의 판정은 구현 회차의 통과로 세지 않고, 되돌려 새로 집은 회차부터 센다
  const 줄=(날,이전,상태,검수)=>({날,ms:날짜(날),이전,상태,글:'',덧말:검수?{검수}:{}});
  const 고침=[줄('2026-12-14','반영됨','만드는중'),줄('2026-12-15','만드는중','검수중'),줄('2026-12-15','검수중','반영됨','고쳐서 통과(1회)')];
  const 새로=[줄('2026-12-14','반영됨','기획됨'),줄('2026-12-14','기획됨','만드는중'),줄('2026-12-15','만드는중','검수중'),줄('2026-12-15','검수중','반영됨','첫 검수 통과')];
  const 두길=[고침,새로].map(뒤=>카드('g','반영됨',[실패(),맡음,닫음,...뒤]));
  assert.deepEqual(두길.map(c=>미통과대조([c],now)).map(x=>[x.목록[0].구분,x.목록[0].이후통과,x.반영]),[['판 밖 반영',null,0],['통과 후 반영','2026-12-15',1]]);
  assert.deepEqual(두길.map(c=>성과.검수집계([c],now).전체).map(x=>[x.검수,x.미통과,x.첫통과,x.수정통과]),[[1,1,0,0],[2,1,1,0]]);
});
const 유형 = '파일 경로';
const 검토 = (ms, same = true) => ({최초:ms, 유형:new Map(same ? [[유형,ms]] : [])});
test('직전 기간에 반복된 유형은 이번에 다시 두 번 생기지 않아도 관찰하고 관측 없음과 0건을 다르게 표시한다', () => {
  const 전 = new Map([['a',검토(1)],['b',검토(2)],['c',검토(5)]]);
  const 후 = new Map([['d',검토(11,false)],['e',검토(15,false)],['f',검토(21)]]);
  const 착수 = new Map([['a',0],['b',1],['c',4],['d',8],['e',10],['f',22]]);
  const r=유형대조(유형,착수,전,후,10);
  assert.deepEqual(r.이전.대상,['c']);
  assert.deepEqual(r.현재.대상,['e']);
  assert.equal(r.현재.비율,0);
  assert.equal(r.비율차,-1);
  assert.equal(유형대조(유형,착수,전,new Map(),10).비율차,null);
});
test('직전 기간의 검수가 그 뒤에 보관돼도 읽되 나중 검수를 섞지 않는다', t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'origin-delta-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for (const id of ['a','b']) {
    const 이름='origin-'+id, p=path.join(dir,'20261215','검수',이름);
    fs.mkdirSync(p,{recursive:true});
    fs.writeFileSync(path.join(p,'묶음.json'),JSON.stringify({ 이름,도구:'tools/검수묶음.mjs',만든때:id==='a'?'2026-12-01':'2026-12-10' }));
    fs.writeFileSync(path.join(p,'지적표.json'),JSON.stringify({이름,지적:[]}));
  }
  const map=new Map();
  const r=반복확인(path.join(dir,'없음'),['a','b'],'2026-11-19',Date.parse('2026-12-02T23:59:59+09:00'),map,[dir],now);
  assert.equal(r.보관묶음,1);
  assert.deepEqual([...map.keys()],['a']);
});
const id = '261204-LIFE-study-cost-check', 쪽 = '/study-abroad/check/';
function 원본() { const a=카드(id,'반영됨',[통과()],'LIFE'); a.머리.결과=쪽; return a; }
test('검수와 반영 근거가 없는 사례, 같은 부서와 무관한 제안은 제외한다', () => {
  const a=원본(), b=카드('b','기획됨');
  const 모음=사례모음([a],now);
  assert.equal(작업제안(b,[],모음).사례.length,1);
  assert.equal(사례추천(모음,'대학',a).length,0);
  assert.equal(사례추천(모음,'대학',카드('c','설계중',[],'LIFE')).length,0);
  assert.equal(사례추천(모음,'스포츠 경기').length,0);
  a.머리.상태='보류'; assert.equal(사례모음([a],now).length,0);
  a.머리.상태='반영됨'; a.기록=[실패()]; assert.equal(사례모음([a],now).length,0);
  a.기록=[통과()]; a.머리.결과=''; assert.equal(사례모음([a],now).length,0);
});
test('고객 행동을 다른 작업에 돌리지 않고 중복 화면과 검수만 통과한 사례는 구분한다', () => {
  const x={쪽,작업수:1,상태:'확장',측정일:11,방문:24,행동:6};
  const y={쪽,상태:'반영됨',판정:'확장',id};
  const 실행=(p={},q={})=>사례모음([원본()],now,[{...x,...p}],[{...y,...q}])[0].사례.이용;
  assert.equal(실행().행동,6);
  for (const v of [{작업수:2},{상태:'관찰 중'},{측정일:1},{방문:18},{행동:2}]) assert.equal(실행(v),null);
  assert.equal(실행({},{id:'다른일'}),null);
  const 입구 = 카드('261210-ACADEMY-topik-mock-doors','반영됨',[통과()],'ACADEMY');
  입구.머리.결과='/korean/';
  const 소개=사례모음([입구],now,[{...x,쪽:'/korean/'}],[{...y,쪽:'/korean/',id:입구.id}]);
  assert.equal(소개[0].사례.이용,null);
});
test('원본의 나중 재검수로 적용 기록이 사라지지 않고 당시 미통과인 경우는 제외한다', () => {
  const a=원본(), b=카드('b','만드는중');
  b.전체기록=[{종류:'적음',글:'사례적용 '+id+' 123abcd',날:'2026-12-10',ms:날짜('2026-12-10')}];
  a.기록.push(통과('2026-12-12'));
  const 읽기=()=>사례현황(사례모음([a],now),[],[b],시작,now).적용기록.length;
  assert.equal(읽기(),1);
  a.기록.splice(1,0,실패('2026-12-09'));
  assert.equal(읽기(),0);
});
test('추천만으로 적용을 세지 않고 실제 적기 줄의 근거와 순서, 철회를 확인한다', () => {
  const 모음=사례모음([원본()],now), 장=카드('b','반영됨');
  const 글='사례적용 '+id+' 123abcd';
  const 적기=(글,종류='적음')=>({종류,글,날:'2026-12-10',ms:날짜('2026-12-10')});
  const r=(...xs)=>사례현황(모음,[{사례:[{}]}],[{...장,전체기록:xs}],시작,now).적용기록;
  assert.equal(r(적기(글,'지적'),적기('사례적용 '+id)).length,0);
  const a=r(적기(글),적기(글),통과('2026-12-10'));
  assert.equal(a.length,1);assert.equal(a[0].통과후반영,true);
  assert.equal(r(통과('2026-12-10'),적기(글))[0].통과후반영,false);
  assert.equal(r(적기(글),적기('사례철회 '+id)).length,0);
  const 실제형식 = 판.장풀기(['# 예시','- 상태: 만드는중','- 부서: MARKETING','## 기록',
    '- 2026-12-10 10:00 기획: 적음 — ' + 글].join('\n'), '261210-MARKETING-test-only.md');
  assert.equal(실제형식.기록.length,0);
  assert.equal(사례현황(모음,[],[실제형식],시작,now).적용기록[0].근거커밋,'123abcd');
});

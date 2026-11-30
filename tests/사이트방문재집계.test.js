'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 범위검사, 범위읽기, 마감범위 } = require('../tools/사이트방문/측정범위.js');
const { 재계산 } = require('../tools/사이트방문/재집계.js');
const { 마감판독 } = require('../tools/사이트방문/방문셈.js');
const { 요약만들기 } = require('../tools/사이트방문/요약.js');
const 설정 = require('../tools/사이트방문/설정.json');
const 시각 = s => '2026-11-' + s + '+09:00';
const 범위 = 범위검사({ version: 1, measured: ['/', '/studio/'], excluded: ['/privacy/'] });

test('공개 정본만 새 쪽을 허용하며 읽기에 실패하면 마지막으로 검증한 목록을 보존한다', async () => {
  const 지금 = new Date();
  const fetch기 = async () => ({ ok: true, json: async () => ({ ...범위, measured: ['/', '/new/'] }) });
  const 새범위 = await 범위읽기({ 설정, 지금, fetch기 });
  assert.deepEqual(새범위.measured, ['/', '/new/']);
  const 실패 = await 범위읽기({ 설정, 지금, 앞요약: { 범위: 새범위 }, fetch기: async () => { throw Error('offline'); } });
  assert.equal(실패.상태, '마지막 확인본 사용');
  assert.deepEqual(실패.measured, 새범위.measured);
  const 옛범위 = await 범위읽기({ 설정, 지금, 앞요약: { 만든때: new Date(+지금 + 86400000).toISOString(), 범위: { ...새범위, retiredMeasured: ['/old/'] } },
    fetch기: async () => { throw Error('offline'); } });
  assert.deepEqual(옛범위.measured, 새범위.measured);
  assert.equal(옛범위.retiredMeasured[0].until, new Date(+지금 + 1).toISOString());
  for (const p of ['/../private/', '//elsewhere/', '/상담자?name=a', '/privacy/', '/']) {
    assert.throws(() => 범위검사({ ...범위, measured: ['/', p] }));
  }
});

function 기록(때, 쪽) {
  return [시각(때), JSON.stringify({ 판: 'visit-v1', 기록: '들어옴', 쪽, '쪽 언어': '한국어 쪽', '들어온 곳': '직접', 기기: '휴대폰' })];
}
test('독립 HTML은 등록한 경로만 세고 퇴역 시각부터 제외한다', () => {
  const 끝 = new Date(시각('30T11:00:00')).toISOString();
  const scope = 범위검사({
    version: 1, measured: ['/', '/promo.html', '/one-two/3_page/event.htm', '/index.htm', '/_guide/start.html', '/-open.htm'],
    excluded: ['/_private.htm'], retiredMeasured: [{path:'/old/news.html', until:끝}]
  });
  const 값 = [['타임스탬프','기록'],
    ...['/', '/promo.html', '/one-two/3_page/event.htm', '/index.htm', '/_guide/start.html', '/-open.htm', '/_private.htm', '/missing.htm', '/promo.html?utm_source=x'].map(p => 기록('30T10:59:59',p)),
    기록('30T10:59:59','/old/news.html'), 기록('30T11:00:00','/old/news.html')];
  const 결과 = 마감판독(값, 설정.방문기록, scope.measured, Date.parse(시각('30T12:00:00')), scope.retiredMeasured);
  assert.deepEqual(결과.줄들.map(x => x.쪽), ['/', '/promo.html', '/one-two/3_page/event.htm', '/index.htm', '/_guide/start.html', '/-open.htm', '/old/news.html']);
  assert.deepEqual(결과.버림까닭, {쪽:3, '퇴역한 쪽':1});
  for (const p of ['/index.html', '/one/index.html', '/a.html#x', '/a.html?q=1', '/복원.html',
    '/../tool.htm', '/a%2fb.htm', '//evil.htm', '/x.HTML', '/tool.php', '/.x.htm',
    '/a//b.htm', '/' + 'a'.repeat(75) + '.html']) {
    assert.throws(() => 범위검사({...scope, excluded:[p]}), /경로 형식/);
  }
  assert.doesNotThrow(() => 범위검사({...scope, excluded:['/' + 'a'.repeat(74) + '.html']}));
});
test('홈페이지 퇴역을 반영한 현재 18쪽과 오전 당시 복원한 29쪽을 구분한다', async () => {
  const fetch기=async()=>{throw Error('offline');};
  const 지금=new Date('2026-11-30T08:01:00Z');
  const 현재=await 범위읽기({설정,fetch기,지금});
  assert.deepEqual([현재.measured.length,현재.excluded.length,현재.retiredMeasured.length],[18,8,11]);
  const 옛날=마감범위(설정,현재,'2026-11-30T02:15:20.555Z');
  assert.deepEqual([옛날.measured.length,옛날.excluded.length,옛날.현재목록과대조],[29,7,true]);
  const 확인본={...현재, measured:[...현재.measured,'/saved/'],상태:'공개본 확인',확인때:지금.toISOString()};
  const 보존=await 범위읽기({설정,fetch기,지금,앞요약:{범위:옛날,현재범위:확인본}});
  assert.deepEqual(보존.measured,확인본.measured);
  assert.equal(보존.상태,'마지막 확인본 사용');
  assert.equal(마감범위(설정,현재,설정.측정범위변경.적용때),현재);
  const 마감='2026-11-29T02:15:00.000Z';
  const 다른날=마감범위(설정,현재,마감,{만든때:마감,범위:{version:1,measured:['/','/event/'],excluded:[]}});
  assert.deepEqual(다른날.measured,['/','/event/']);
  assert.throws(()=>마감범위(설정,현재,마감),/해당 마감/);
});
test('기존 시각을 그대로 쓰고, 날짜만 남은 모호한 회차와 원본 없는 날을 꾸며내지 않는다', () => {
  const 마감 = 시각('30T11:15:20');
  const 값 = [['타임스탬프','기록'], 기록('26T05:00:00','/'), 기록('26T06:00:00','/studio/'),
    기록('30T11:10:00','/studio/'), 기록('30T11:15:20','/studio/'), 기록('30T11:20:00','/unknown/')];
  const 앞 = 요약만들기({ 지금: new Date(마감), 세는쪽: ['/'], 단계: { 방문: { 칸: {
    방문: { 상태: '됨', 사람: 1 }, 쪽: { 상태: '됨', 쪽들: [] }, 행동: { 상태: '됨', 문의: { 합: 0 }, 앱받기: { 합: 0 }, 판매: { 미확인: true } }
  } } } });
  const 옛날 = { 날: '2026-11-26', 사람: 1, 문의: 0, 앱받기: 0, 구글클릭: 5 };
  const 장부 = [{ ...옛날, 사람: null }, 옛날, { ...옛날, 날: '2026-11-30' }];
  assert.throws(() => 재계산({ 값, 설정, 범위, 앞, 장부 }), /마지막 장부/);
  const 첫판 = 재계산({ 값, 설정, 범위, 앞, 장부, 완료때: 앞.만든때 });
  assert.equal(첫판.요약.방문.사람, 3);
  assert.equal(첫판.기록.복구된줄, 2);
  assert.deepEqual(첫판.기록.날짜별.map(r => [r.날,r.사람]), [['2026-11-26',2],['2026-11-30',1]]);
  assert.deepEqual(첫판.장부[1].방문교정.범위.사람,[1,2]);
  assert.deepEqual(첫판.장부[0], 장부[0]);
  assert.deepEqual(첫판.요약.행동.판매, 앞.행동.판매);
  assert.equal(첫판.장부[2].집계때, 앞.만든때);
  assert.deepEqual(재계산({ 값, 설정, 범위, 앞: 첫판.요약, 장부: 첫판.장부 }), 첫판);
  assert.throws(() => 재계산({ 값, 설정, 범위, 앞: 첫판.요약, 장부: 첫판.장부, 완료때: 시각('29T10:00:00') }), /마지막 장부/);
  assert.throws(() => 재계산({ 값: 값.filter((_,i)=>i!==2), 설정, 범위, 앞: 첫판.요약, 장부: 첫판.장부 }), /원자료/);
  assert.equal(첫판.기록.추가쪽.find(r=>r.쪽==='/studio/').유효줄, 2);
  assert.throws(() => 재계산({ 값: [['타임스탬프','기록']], 설정, 범위, 앞, 장부 }), /원자료/);
  assert.throws(() => 마감판독([['다른 폼']], 설정.방문기록, ['/'], +new Date()), /응답 열/);
  const 새범위 = 범위검사({ version: 1, measured: ['/', '/studio/', '/other/'], excluded: [] });
  const 확장값 = [...값, 기록('26T07:00:00','/other/')];
  const 정확행 = { ...첫판.장부[1], 집계때: 시각('26T08:00:00') };
  const 확장 = 재계산({ 값: 확장값, 설정, 범위: 새범위, 앞: 첫판.요약, 장부: [정확행, 첫판.장부[2]] });
  assert.equal(확장.요약.방문.사람,4);
  assert.equal(확장.장부[0].사람,3);
  const 분실 = 재계산({ 값: 확장값, 설정, 범위: 새범위, 앞: 첫판.요약, 장부: [{ ...정확행, 사람: 50 }, 첫판.장부[2]] });
  assert.equal(분실.장부[0].사람,50);
  assert.equal(분실.장부[0].방문교정.상태,'원래 값 대조 불가');
  // 저장된 2건과 고정 15쪽 합이 우연히 같아도, 당시 허용한 /, /lost/에서는 1건뿐이다.
  const 별도쪽 = 기록('26T07:15:00','/lab/');
  const 다른합 = 재계산({ 값: [...확장값, 별도쪽], 설정, 범위: 새범위, 앞: 첫판.요약,
    장부: [{ ...정확행, 사람: 2, 방문범위: { measured: ['/', '/lost/'], retiredMeasured: [] } }, 첫판.장부[2]] });
  assert.equal(다른합.장부[0].사람, 2);
  assert.equal(다른합.장부[0].방문교정.상태, '원래 값 대조 불가');
  const 퇴역 = [{ path: '/other/', until: new Date(시각('26T07:00:00')).toISOString() }];
  assert.deepEqual(마감판독(확장값, 설정.방문기록, 범위.measured, +new Date(마감), 퇴역).버림까닭, { '퇴역한 쪽': 1 });
  const 옛범위 = { version: 1, measured: ['/'], excluded: [], retiredMeasured: ['/other/'] };
  const 퇴역만 = 재계산({ 값: [값[0], 기록('26T07:00:00','/other/')], 설정,
    범위: 범위검사({ version: 1, measured: ['/'], excluded: ['/other/'], retiredMeasured: 퇴역 }),
    앞: { ...앞, 범위: 옛범위 }, 장부: [{...옛날, 날: '2026-11-30', 집계때: 앞.만든때}] });
  assert.equal(퇴역만.요약.방문.사람,0);
  const 두번 = 재계산({ 값: [값[0], 기록('26T07:00:00','/other/')], 설정, 범위: 퇴역만.요약.범위,
    앞: 퇴역만.요약, 장부: 퇴역만.장부 });
  assert.deepEqual(두번.장부, 퇴역만.장부);
  assert.throws(() => 재계산({ 값: [값[0], 기록('26T07:00:00','/lab/')], 설정, 범위: 새범위,
    앞: { ...앞, 범위: 새범위 }, 장부: [{...옛날, 날: '2026-11-30', 집계때: 앞.만든때}] }), /원자료/);
  const 다음범위 = 범위검사({ version: 1, measured: [...새범위.measured,'/third/'], excluded: [] });
  const 다시넓힘 = 재계산({ 값: [...확장값, 기록('26T07:30:00','/third/')], 설정, 범위: 다음범위, 앞: 확장.요약, 장부: 확장.장부 });
  assert.equal(다시넓힘.장부[0].사람,4);
  assert.deepEqual(다시넓힘.장부[0].방문범위.measured, 다음범위.measured);
  // 같은 최신 요약은 살아 있고, 더 오래된 창의 원자료가 일시적으로 사라졌다가 돌아온 경우.
  const 옛시각 = 시각('18T09:00:00'), 옛두줄 = [기록('18T08:00:00','/'), 기록('18T08:01:00','/studio/')];
  const 옛행 = { 날: '2026-11-18', 집계때: 옛시각, 사람: 1, 문의: 0, 앱받기: 0, 방문범위: { measured: ['/'], retiredMeasured: [] } };
  const 후일 = '2026-12-10T02:00:00.000Z', 최신 = { ...앞, 만든때: 후일, 방문: { ...앞.방문, 받은때:후일 } };
  const 최신행 = { ...장부[2], 날:'2026-12-10', 집계때:후일 };
  const 최신값 = [값[0], ['2026-12-09T08:00:00.000Z',기록('18T08:00:00','/')[1]]];
  const 복구1 = 재계산({ 값: [...최신값,...옛두줄], 설정, 범위, 앞:최신, 장부: [옛행,최신행], 완료때:후일 });
  const 누락 = 재계산({ 값: [...최신값,옛두줄[0]], 설정, 범위, 앞: 복구1.요약, 장부: 복구1.장부 });
  assert.equal(누락.장부[0].방문교정.상태, '원래 값 대조 불가');
  assert.deepEqual(누락.장부[0].방문교정.이전범위.measured,['/']);
  const 복구2 = 재계산({ 값: [...최신값,...옛두줄], 설정, 범위, 앞: 누락.요약, 장부: 누락.장부 });
  assert.deepEqual(복구2.장부[0],복구1.장부[0]);
});

test('장부 묶음의 두 번째 교체 실패와 프로세스 중단을 복구한다', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const 파일 = require('../tools/사이트방문/재집계.js').파일;
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-visit-rollback-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 자리 = 파일.위치(d, path.join(d, 'summary.json'));
  fs.writeFileSync(자리.하루, 'old');
  const 변경 = [{ 이름: '하루', 전: 'old', 후: 'new' }, { 이름: '요약', 전: null, 후: 'summary' }];
  assert.throws(() => 파일.함께교체(d, 자리, 변경, (p, data) => {
    if (p === 자리.요약) throw Error('접근 오류');
    파일.교체(p, data);
  }), /접근 오류/);
  assert.equal(파일.읽기(자리.하루), 'old');
  fs.writeFileSync(자리.하루, 'new');
  fs.writeFileSync(path.join(d, '재집계교체중.json'), JSON.stringify(변경));
  파일.중단복원(d, 자리);
  assert.equal(파일.읽기(자리.하루), 'old');
  assert.equal(파일.읽기(자리.요약), null);
});

test('정상 수집과 재집계는 실행 중인 구판과 SQLite 주인에게 양보한다', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const { DatabaseSync } = require('node:sqlite');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-visit-lock-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 표시 = path.join(d, '돌는중.json');
  const 구판 = JSON.stringify({ pid: process.pid, 시작: new Date().toISOString() });
  const 실행 = (...args) => spawnSync(process.execPath, [require.resolve('../tools/사이트방문/모으기.js'), ...args], {
    encoding: 'utf8', env: { ...process.env, SYNK_SITE_VISITS_LEDGER: d, SYNK_SITE_VISITS_SUMMARY: path.join(d, 'summary.json') }
  });
  fs.writeFileSync(표시, 구판);
  assert.equal(실행('재집계', '--실행').status, 1);
  assert.equal(실행('돌리기').status, 0);
  assert.equal(fs.readFileSync(표시, 'utf8'), 구판);
  fs.unlinkSync(표시);
  const 잠금 = new DatabaseSync(path.join(d, '실행잠금.sqlite'));
  try {
    잠금.exec('BEGIN IMMEDIATE');
    const 결과 = 실행('재집계', '--실행');
    assert.equal(결과.status, 1);
    assert.match(결과.stdout, /다른 모으기 또는 재집계가 진행/);
    assert.equal(fs.existsSync(표시), false);
  } finally { 잠금.close(); }
  assert.equal(실행('급증','--풀기').status, 0);
  assert.equal(fs.existsSync(표시), false);
});

test('Windows에서 오래된 표시를 인수한 뒤 구판의 덮어쓰기와 삭제를 막는다', { skip: process.platform !== 'win32' }, async t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { 표시차지 } = require('../tools/사이트방문/모으기.js');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-visit-stale-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 자리=path.join(d,'돌는중.json');
  fs.writeFileSync(자리,JSON.stringify({ 잠금판: 2, 시작:'2000-01-01T00:00:00.000Z' }));
  const 표={ 잠금판:2, 고유번호:'lock-test', 시작:new Date().toISOString() };
  const 가드=await 표시차지(자리,표);
  assert.ok(가드?.보호됨);
  try {
    assert.deepEqual(JSON.parse(fs.readFileSync(자리)),표);
    assert.throws(()=>fs.writeFileSync(자리,'other'));
    assert.throws(()=>fs.unlinkSync(자리));
  } finally { await 가드.풀기(); }
  assert.equal(JSON.parse(fs.readFileSync(자리)).시작,'1970-01-01T00:00:00.000Z');
});

test('구판이 하드링크 경쟁 직후 끝나 표시가 사라지면 빈 자리를 다시 선점한다', { skip: process.platform !== 'win32' }, async t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { 표시차지 } = require('../tools/사이트방문/모으기.js');
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'synk-visit-exit-'));
  t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
  const 자리=path.join(d,'돌는중.json');
  fs.writeFileSync(자리,'{}');
  const link=fs.linkSync;
  let 경쟁=true;
  t.mock.method(fs,'linkSync',(from,to)=>{
    if(!경쟁) return link(from,to);
    경쟁=false;
    try { link(from,to); } finally { fs.unlinkSync(자리); }
  });
  const guard=await 표시차지(자리,{잠금판:2,고유번호:'인수시험',시작:new Date().toISOString()});
  assert.ok(guard);
  assert.equal(JSON.parse(fs.readFileSync(자리)).고유번호,'인수시험');
  await guard.풀기();
  assert.equal(fs.existsSync(자리),false);
});

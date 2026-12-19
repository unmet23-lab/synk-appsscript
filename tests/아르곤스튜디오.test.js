'use strict';
// tools/아르곤스튜디오.js — AI 스튜디오 놀이터 카본 길(12-17 유호님 「전부 1,2,3 제대로 업그레이드 부탁해」).
// 판단 함수(스튜디오글 · 스튜디오오류꼴)와 페이지글 스튜디오 분기는 tools/아르곤웹.js에 있고, 줄 고르기 · 쉼 · 다시 보내기는 tools/아르곤스튜디오.js다.
// 줄 돌리기는 가짜 차례.py(공용 차례 gemini 줄 다섯)와 가짜 ego(페이지 스크립트 대신 JOB을 남기고 답이나 실패를 낸다)로 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 웹 = require('../tools/아르곤웹.js');
const 스 = require('../tools/아르곤스튜디오.js');

const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), 'synk-argonstudio-test-'));
const 쓰기 = (dir, 이름, 글 = '글') => { const p = path.join(dir, 이름); fs.writeFileSync(p, 글); return p; };

test('스튜디오글: 지시 뒤에 글 파일을 이름 머리 사이에 붙이고 줄끝을 \\n으로 맞춘다 · 파일이 없으면 지시만', () => {
  assert.equal(웹.스튜디오글('  지시만  \r\n'), '지시만');
  const 글 = 웹.스튜디오글('의뢰서를 보라', [{ 이름: '검수의뢰', 글: '첫 줄\r\n둘째 줄\r\n\r\n' }, { 이름: '답꼴', 글: '{"type":"object"}' }]);
  assert.ok(글.startsWith('의뢰서를 보라\n\n아래는 첨부한 글 파일 2개다.'), 글.slice(0, 80));
  assert.match(글, /\[첨부 글 파일 「검수의뢰」 — 여기서부터\]\n첫 줄\n둘째 줄\n\[첨부 글 파일 「검수의뢰」 — 여기까지\]/);
  assert.match(글, /\[첨부 글 파일 「답꼴」 — 여기서부터\]\n\{"type":"object"\}\n\[첨부 글 파일 「답꼴」 — 여기까지\]$/);
  assert.doesNotMatch(글, /\r/, '입력칸이 \\r\\n을 \\n으로 바꿔 글자 수 대조가 어긋나지 않게');
});

test('스튜디오오류꼴: 몫 · 분당 요청 한도 문구는 「한도」, 그 밖은 「오류」', () => {
  for (const s of ['You exceeded your current quota', 'Rate limit reached', 'RESOURCE_EXHAUSTED', 'Error 429', 'Too many requests', '할당량을 넘었습니다']) assert.equal(웹.스튜디오오류꼴(s), '한도', s);
  for (const s of ['An internal error has occurred', 'Failed to generate content', '', null]) assert.equal(웹.스튜디오오류꼴(s), '오류', String(s));
});

test('스튜디오약관창: 「AI Studio에 오신 것을 환영합니다 … 약관 … 동의」 창은 참, Drive 저장 창 · 쿠키 띠 · 빈 글은 거짓(12-18 g 줄)', () => {
  assert.equal(웹.스튜디오약관창("Google AI Studio AI Studio에 오신 것을 환영합니다 Google AI 요금제에는 AI Studio의 최신 모델 및 기능에 대한 액세스가 포함되어 있으며 … '계속'을 클릭하면 Gemini API 추가 서비스 약관 및 Google 개인정보처리방침에 동의하는 것으로 간주됩니다. 계속"), true);
  assert.equal(웹.스튜디오약관창("Welcome to AI Studio … By clicking 'Continue', you agree to the Gemini API Additional Terms of Service and the Google Privacy Policy. Continue"), true);
  for (const s of ['Save your conversations in Google Drive Turn on Google Drive Cancel and use Temporary chat', 'Google은 쿠키를 사용합니다 자세히 알아보기 나중에', 'Run settings gemini-4-carbon Thinking level Medium', '', null]) {
    assert.equal(웹.스튜디오약관창(s), false, String(s));
  }
});

test('페이지글: 곳이 「스튜디오」면 스튜디오 페이지 스크립트와 판단 함수를 붙이고, 작업 표식 · 보냄 표시 · 올리기 잠금 없이 지시를 그대로 싣는다', () => {
  const dir = 임시();
  const job = { ...스.작업만들기({ prompt: '의뢰서를 보라', out: '답.md', files: ['검수의뢰.txt'] }, dir, 't'), 줄: 'gemini-c', space: 'synk-argon-studio-c', 보냄표시: path.join(dir, '답.md.스튜디오보냄.json') };
  const 글 = 웹.페이지글(job, 3, '보내기', '77unmet');
  const J = JSON.parse(글.split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.equal(J.곳, '스튜디오');
  assert.equal(J.prompt, '의뢰서를 보라', '작업 번호 표식을 붙이지 않는다(임시 채팅이라 다시 찾아 읽지 않는다)');
  assert.deepEqual(J.스튜디오, { 모델: 'gemini-4-carbon', 사고: 'High', 출력: 131072, 검색: false });
  assert.equal(J.u, 3);
  assert.equal(J.account, '77unmet');
  assert.equal(J.space, 'synk-argon-studio-c');
  assert.equal(J.줄, 'gemini-c');
  assert.equal(J.answerMin, 20);
  assert.ok(J.보냄표시.endsWith('답.md.스튜디오보냄.json'));
  for (const k of ['표식', 'mark', 'unsentMark', 'upload', 'claimed', 'twins']) assert.equal(k in J, false, k);
  assert.ok(글.includes('const 스튜디오글 = function 스튜디오글'), '판단 함수 스튜디오글');
  assert.ok(글.includes('const 스튜디오오류꼴 = function 스튜디오오류꼴'), '판단 함수 스튜디오오류꼴');
  assert.ok(글.includes('const 스튜디오약관창 = function 스튜디오약관창'), '판단 함수 스튜디오약관창(12-18)');
  assert.equal('약관허락' in J, false, '허락 원문이 없는 작업은 JOB에 싣지 않는다 — 페이지가 약관 창을 누르지 않는다');
  assert.ok(글.includes('await 약관살피기("처음")') && 글.includes('await 약관살피기("사고 수준 앞")') && 글.includes('await 약관살피기("보내기 앞")'), '약관 창은 처음, 설정 단계마다, 보내기 앞에서 본다(12-18)');
  assert.ok(글.includes('if (!J.약관허락 || 약관누름 >= 2) return false;'), '허락 원문이 있을 때만, 한 실행에 두 번까지 누른다');
  assert.ok(글.includes('/^(계속|Continue)$/i.test(납작(b.innerText))') && 글.includes('if (단추.length !== 1) return { 수: 단추.length };'), '그 창 안에서 글이 꼭 「계속」인 단추가 하나일 때만');
  assert.ok(글.includes('return fail(약관멈춤(글), "화면다름");'), '넘기지 못하면 화면다름(2시간 쉼)으로 끝낸다');
  assert.ok(!글.includes('kind_ = "온보딩"'), '약관 창을 12시간 쉼(온보딩)으로 바꾸지 않는다');
  assert.ok(글.includes('카본 스튜디오 — Google AI Studio'), '스튜디오 페이지 스크립트');
  assert.ok(!글.includes('작업 번호'), 'Gemini 앱 페이지가 아니다');
  // Gemini 앱 길은 그대로 — 표식이 붙고 앱 페이지
  const 앱 = 웹.페이지글(웹.작업만들기({ prompt: '질문', out: '답.md' }, dir, 't'), 3, '보내기', '77unmet');
  assert.match(앱.split('\n')[0], /작업 번호 [0-9a-f]{8}번/);
  assert.ok(!앱.includes('카본 스튜디오 — Google AI Studio'));
});

// 실행 설정 판 닫기(12-19) — 페이지 스크립트의 두 함수를 그대로 꺼내 가짜 화면에서 돌린다. 판이 실행 단추 자리를 덮었는지는 elementFromPoint로 정해진다
test('설정판닫기(12-19): 판이 실행 단추를 가렸을 때만 닫기 단추를 누르고, 닫아도 가려 있으면 참을 돌려 Ctrl+Enter로 넘긴다', async () => {
  const 원문 = fs.readFileSync(웹.스튜디오페이지, 'utf8').replace(/\r\n/g, '\n');
  const 앞 = 원문.indexOf('const 실행가림 ='), 뒤 = 원문.indexOf('// 사고 수준 —', 앞);
  assert.ok(앞 > 0 && 뒤 > 앞, '페이지 스크립트에 실행가림과 설정판닫기가 있다');
  const 보낼때 = 원문.indexOf('const 가림 = await 설정판닫기();'), 누를때 = 원문.indexOf('if (가림 || !(await 누르기("^(Run|실행)');
  assert.ok(보낼때 > 원문.indexOf('await 약관살피기("보내기 앞")') && 누를때 > 보낼때, '실행을 누르기 직전에 판을 닫는다');
  const 돌리기 = async ({ 판열림, 닫히나 = true, 실행있음 = true }) => {
    const 화면 = { 판: 판열림 }, 누른 = [], 단계 = [];
    const 안쪽 = {};
    const 단추 = { innerText: 'Run\nCtrl\nkeyboard_return', getAttribute: () => null, getClientRects: () => [1], getBoundingClientRect: () => ({ left: 763, top: 865, width: 101, height: 32 }), contains: (e) => e === 안쪽 };
    const 설정단추 = { innerText: 'tune', getAttribute: () => 'Toggle run settings panel', getClientRects: () => [1] };
    const 판칸 = { contains: () => false };
    const 문서 = { querySelectorAll: () => (실행있음 ? [설정단추, 단추] : [설정단추]), elementFromPoint: () => (화면.판 ? 판칸 : 안쪽) };
    const page = { evaluate: async (f) => new Function('document', `return (${f.toString()})();`)(문서) };
    const 누르기 = async (무늬, 표) => { 누른.push(표); if (!new RegExp(무늬).test('close Close run settings panel')) return false; if (닫히나) 화면.판 = false; return true; };
    const { 설정판닫기 } = new Function('page', '누르기', 'log', `${원문.slice(앞, 뒤)}\nreturn { 설정판닫기 };`)(page, 누르기, (o) => 단계.push(o));
    return { 가림: await 설정판닫기(), 누른, 단계 };
  };
  assert.deepEqual(await 돌리기({ 판열림: true }), { 가림: false, 누른: ['closesettings'], 단계: [{ step: 'close-settings', 눌림: true, 남음: false }] });
  assert.deepEqual(await 돌리기({ 판열림: false }), { 가림: false, 누른: [], 단계: [] }, '넓은 창처럼 가리지 않으면 판을 그대로 둔다');
  assert.equal((await 돌리기({ 판열림: true, 닫히나: false })).가림, true, '닫히지 않으면 Ctrl+Enter로 보낸다');
  assert.deepEqual(await 돌리기({ 판열림: true, 실행있음: false }), { 가림: false, 누른: [], 단계: [] }, '실행 단추가 없으면 원래 길(Ctrl+Enter)로 둔다');
});

test('약관허락(12-18): Ultra 여덟 계정이면 유호님 허락 원문, 그 밖 계정 · 빈 값은 빈 글 · 페이지글은 있을 때만 JOB에 싣는다', () => {
  assert.equal(스.약관허락계정.length, 8);
  for (const a of ['77yuhbs', 'unmet25', '77unmet', 'synk.yuh', 'unmet22', 'yuhobuilds', 'unmet23', 'unmet29']) assert.equal(스.약관허락(a), 스.기본약관허락, a);
  for (const a of ['', null, undefined, 'someone', 'unmet2', 'UNMET23']) assert.equal(스.약관허락(a), '', String(a));
  assert.match(스.기본약관허락, /2026-12-18.*여덟 계정 모두 자동으로/);
  const dir = 임시();
  const job = { ...스.작업만들기({ prompt: 'p', out: '답.md' }, dir, 't'), 약관허락: 스.약관허락('unmet23') };
  const J = JSON.parse(웹.페이지글(job, 0, '보내기', 'unmet23').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.equal(J.약관허락, 스.기본약관허락);
});

test('결과가르기(12-18): 약관 창의 「계속」을 누른 횟수를 「약관」으로 붙인다 · 누르지 못한 terms는 세지 않는다', () => {
  assert.deepEqual(스.결과가르기('{"step":"terms","눌림":true}\n{"step":"done","url":"u","chars":10}'), { 결과: '받음', 글자: 10, url: 'u', 약관: 1 });
  assert.deepEqual(스.결과가르기('{"step":"terms","눌림":false,"단추":0}\n{"step":"fail","kind":"화면다름","why":"w"}'), { 결과: '실패', 꼴: '화면다름', 까닭: 'w' });
  assert.equal(스.결과가르기('{"step":"terms","눌림":true}\n{"step":"terms","눌림":true}\n{"step":"fail","kind":"화면다름","why":"w"}').약관, 2);
});

test('작업만들기 · 작업문제: 스튜디오 칸 기본값(gemini-4-carbon · High · 131,072 · 검색 끔)과 --모델 · --검색, 글 파일만 · 겹친 이름 · 모델 꼴 · 사고 수준 · 크기', () => {
  const dir = 임시();
  const 기본 = 스.작업만들기({ prompt: 'p', out: '답.md', files: [쓰기(dir, 'a.txt')] }, dir, 'a');
  assert.deepEqual(기본.스튜디오, { 모델: 'gemini-4-carbon', 사고: 'High', 출력: 131072, 검색: false });
  assert.equal(기본.space, 'synk-argon-studio');
  assert.deepEqual(스.작업문제(기본), []);
  const 바꿈 = 스.작업만들기({ prompt: 'p', out: '답.md', 스튜디오: { 모델: 'gemini-decision-2', 검색: false, 사고: 'Low', 출력: 65536 } }, dir, 'b', { 검색: true });
  assert.deepEqual(바꿈.스튜디오, { 모델: 'gemini-decision-2', 사고: 'Low', 출력: 65536, 검색: true }, '--검색이 작업 파일보다 앞선다');
  assert.equal(스.작업만들기({ prompt: 'p', out: '답.md', 스튜디오: { 모델: 'x-1' } }, dir, 'c', { 모델: 'gemini-4-carbon' }).스튜디오.모델, 'gemini-4-carbon');
  const 문제 = (j) => 스.작업문제(스.작업만들기(j, dir, 'x')).join(' | ');
  assert.match(문제({ prompt: 'p', out: '답.md', files: [쓰기(dir, '컷.png', 'x')] }), /글 파일만 붙인다 — 컷\.png/);
  assert.match(문제({ prompt: 'p', out: '답.md', files: [쓰기(dir, '영상.mp4', 'x')] }), /글 파일만/);
  fs.mkdirSync(path.join(dir, 'b'));
  assert.match(문제({ prompt: 'p', out: '답.md', files: [쓰기(dir, '같음.txt'), 쓰기(path.join(dir, 'b'), '같음.md')] }), /이름이 겹친다.*같음/);
  assert.match(문제({ prompt: 'p', out: '없는폴더/답.md' }), /답 폴더가 없다/);
  assert.match(문제({ prompt: '', out: '답.md' }), /지시문이 비었다/);
  assert.match(문제({ prompt: 'p', out: '답.md', files: ['없는.txt'] }), /파일이 없다/);
  assert.match(문제({ prompt: 'p', out: '답.md', 스튜디오: { 모델: 'Gemini 4 Carbon' } }), /모델 이름이 이상하다/);
  assert.match(문제({ prompt: 'p', out: '답.md', 스튜디오: { 사고: 'Max' } }), /사고 수준은 Minimal · Low · Medium · High/);
  assert.match(문제({ prompt: 'p', out: '답.md', 스튜디오: { 출력: 2_000_000 } }), /출력 길이는/);
  const 큰 = path.join(dir, '큰.txt');
  fs.writeFileSync(큰, '');
  fs.truncateSync(큰, 스.글상한 + 1);
  assert.match(문제({ prompt: 'p', out: '답.md', files: [큰] }), /KB 안으로 나눠 보낸다/);
});

test('결과가르기: done은 받음, fail은 꼴과 까닭, 권한 창 문구는 권한창, 새 답 파일은 출력이 없어도 받음', () => {
  assert.deepEqual(스.결과가르기('{"step":"sent"}\n{"step":"done","url":"https://aistudio.google.com/u/0/prompts/new_chat","chars":4618,"초":540}'),
    { 결과: '받음', 글자: 4618, url: 'https://aistudio.google.com/u/0/prompts/new_chat', 초: 540 });
  assert.deepEqual(스.결과가르기('  {"step":"fail","kind":"한도","why":"AI 스튜디오 오류: quota"}'), { 결과: '실패', 꼴: '한도', 까닭: 'AI 스튜디오 오류: quota' });
  const 권한 = 스.결과가르기('Error: task.listTabs: A browser permission prompt for notifications has appeared.');
  assert.equal(권한.꼴, '권한창');
  assert.equal(권한.권한창, 'notifications');
  assert.deepEqual(스.결과가르기('', { 글자: 12 }), { 결과: '받음', 글자: 12, url: '' });
  assert.equal(스.결과가르기('').까닭, '출력 없이 끝남');
  assert.equal(스.결과가르기('그냥 오류 줄\n마지막 줄').까닭, '그냥 오류 줄 / 마지막 줄');
});

test('쉼: 꼴마다 쉬는 시간(한도 3시간 · 계정 일 12시간 · 화면 2시간 · 그 밖 30분 · 모름 15분)을 공용차례 폴더 <줄>.스튜디오쉼에 적고, 더 긴 쉼은 줄이지 않는다', () => {
  const dir = 임시();
  const 앞 = process.env.SYNK_CHARYE_PY;
  process.env.SYNK_CHARYE_PY = path.join(dir, '차례.py');
  try {
    const t = Date.parse('2026-12-17T09:00:00Z');
    assert.equal(스.스튜디오쉼('gemini-c', t), null);
    const j = 스.스튜디오쉬게('gemini-c', '한도', 'quota', 'studio-x', t);
    assert.equal(j.까지, t + 180 * 60_000);
    assert.equal(fs.existsSync(path.join(dir, 'gemini-c.스튜디오쉼')), true);
    assert.equal(fs.existsSync(path.join(dir, 'gemini-c.쉼')), false, 'Gemini 앱 줄 쉼(<줄>.쉼)과 따로');
    assert.equal(스.스튜디오쉼('gemini-c', t + 60_000).꼴, '한도');
    assert.equal(스.스튜디오쉬게('gemini-c', '오류', '', '', t).꼴, '한도', '30분 쉼이 3시간 쉼을 줄이지 않는다');
    assert.equal(스.스튜디오쉬게('gemini-c', '온보딩', '', '', t).까지, t + 720 * 60_000, '더 긴 쉼은 늘린다');
    assert.equal(스.스튜디오쉼('gemini-c', t + 721 * 60_000), null, '지나면 풀린다');
    assert.equal(스.쉼꼴('모르는꼴'), '실패');
    assert.equal(스.쉼분[스.쉼꼴('모르는꼴')], 15);
    for (const [꼴, 분] of [['계정다름', 720], ['모델없음', 720], ['로그인', 720], ['화면다름', 120], ['빈답', 30], ['늦음', 30], ['안보내짐', 30], ['권한창', 30]]) assert.equal(스.쉼분[꼴], 분, 꼴);
  } finally {
    if (앞 === undefined) delete process.env.SYNK_CHARYE_PY; else process.env.SYNK_CHARYE_PY = 앞;
  }
});

test('설줄: 역할 차례로, 꺼진 줄 · 이름 붙은 ego 줄 · 스튜디오가 쉬는 줄 · 이 작업이 서 본 줄 · 고르지 않은 줄을 뺀다', () => {
  const dir = 임시();
  const 앞 = process.env.SYNK_CHARYE_PY;
  process.env.SYNK_CHARYE_PY = path.join(dir, '차례.py');
  try {
    const 줄들 = [
      { 줄: 'gemini-a', 키: 'a', 계정: '77yuhbs' }, { 줄: 'gemini-b', 키: 'b', 계정: 'unmet25' }, { 줄: 'gemini-c', 키: 'c', 계정: '77unmet' },
      { 줄: 'gemini-d', 키: 'd', 계정: 'synk.yuh', 꺼짐: true }, { 줄: 'gemini-e', 키: 'e', 계정: 'unmet22', ego: 'gemini-e' },
      { 줄: 'gemini-f', 키: 'f', 계정: 'yuhobuilds' }, { 줄: 'gemini-h', 키: 'h', 계정: 'unmet29' },
    ];
    const 키들 = (o) => 스.설줄(줄들, '카본검수', o).map((l) => l.키).join(',');
    assert.equal(키들(), 'b,h,f,c,a', '카본검수 역할 차례(unmet25 · unmet29 · yuhobuilds · 77unmet · 77yuhbs) — 꺼진 d · 이름 붙은 ego e는 빠진다');
    fs.writeFileSync(path.join(dir, 'gemini-c.off'), '끔\n');
    스.스튜디오쉬게('gemini-h', '한도');
    assert.equal(키들(), 'b,f,a', '끔 파일 · 스튜디오 쉼');
    assert.equal(키들({ 해본: ['gemini-b'] }), 'f,a');
    assert.equal(키들({ 고른: ['a', 'f'] }), 'f,a');
    assert.equal(스.설줄(줄들, '기본').map((l) => l.키).join(','), 'f,b,a', '기본 역할은 yuhobuilds부터');
  } finally {
    if (앞 === undefined) delete process.env.SYNK_CHARYE_PY; else process.env.SYNK_CHARYE_PY = 앞;
  }
});

// 가짜 차례.py — 줄 다섯(a 77yuhbs /u/2 · b unmet25 /u/8 · c 77unmet /u/3 · d synk.yuh /u/4 · e unmet22 /u/9). 기다리기는 --줄의 맨 앞 키를 준다
// (FAKE_LANE이 그 안에 있으면 그 줄). 부른 깃발과 줄을 차례부름.log에 남긴다
const 가짜차례py = [
  'import json, os, sys',
  'D = os.path.dirname(os.path.abspath(__file__))',
  'a = sys.argv[1:]',
  'cmd = a[1]',
  "f = os.path.join(D, '잡음.txt')",
  "줄 = {'a': ['77yuhbs', 2], 'b': ['unmet25', 8], 'c': ['77unmet', 3], 'd': ['synk.yuh', 4], 'e': ['unmet22', 9]}",
  'def 남김(x):',
  "    with open(os.path.join(D, '차례부름.log'), 'a', encoding='utf-8') as fh: fh.write(json.dumps(x, ensure_ascii=False) + '\\n')",
  "if cmd == '기다리기':",
  '    깃발 = a[4:]',
  "    keys = 깃발[깃발.index('--줄') + 1].split(',') if '--줄' in 깃발 else ['a']",
  "    want = os.environ.get('FAKE_LANE', '')",
  '    k = want if want in keys else keys[0]',
  "    남김({'cmd': cmd, '이름': a[2], '할일': a[3], '깃발': 깃발, '줄': k})",
  '    open(f, "w").write(k)',
  "    print(f'gemini-{k} 잠금 잡음')",
  "elif cmd == '계정':",
  '    k = open(f).read().strip()',
  "    print(f'gemini-{k} {줄[k][0]} https://gemini.google.com/u/{줄[k][1]}/')",
  "elif cmd == '내려놓기':",
  '    try: os.remove(f)',
  '    except OSError: pass',
  "    print('gemini 내려놓음')",
  "elif cmd == '줄들':",
  "    print(json.dumps([{'줄': f'gemini-{k}', '키': k, '계정': v[0], 'u': v[1], 'ego': '', '꺼짐': os.path.exists(os.path.join(D, f'gemini-{k}.off')), '쥔이': None} for k, v in 줄.items()], ensure_ascii=False))",
].join('\n');
// 가짜 ego — 페이지 스크립트 대신 JOB(곳 · 계정 · 공간 · 줄 · 스튜디오 칸 · 표식 · 올리기 잠금 · 보냄 표시)을 ego부름.log에 남기고,
// FAKE_STUDIO={계정: 꼴}에 그 계정이 있으면 그 꼴로 실패한다(「권한창」은 ego의 권한 창 오류 문구로). 없으면 보냄 표시를 쓰고 답 파일을 쓴 뒤 done
const 가짜에고 = `const fs = require('fs'); const path = require('path');
let s = '';
process.stdin.on('data', (d) => { s += d; });
process.stdin.on('end', () => {
  const J = JSON.parse(s.split('\\n')[0].replace(/^globalThis\\.JOB = /, '').replace(/;$/, ''));
  const 판단 = s.includes('const 스튜디오글 = function 스튜디오글') && s.includes('카본 스튜디오 — Google AI Studio');
  fs.appendFileSync(path.join(process.env.FAKE_DIR, 'ego부름.log'), JSON.stringify({ 곳: J.곳 || null, mode: J.mode, u: J.u, account: J.account, space: J.space, profile: J.profile,
    줄: J.줄 || null, 스튜디오: J.스튜디오 || null, 표식: J.표식 || null, upload: Boolean(J.upload), mark: J.mark || null, 보냄표시: J.보냄표시 || null, prompt: J.prompt, 판단, out: path.basename(J.out),
    약관허락: J.약관허락 || null }) + '\\n');
  if ((process.env.FAKE_TERMS || '').split(',').includes(J.account) && J.약관허락) console.error(JSON.stringify({ step: 'terms', 언제: '처음', 눌림: true, 닫힘: true }));
  const 꼴 = JSON.parse(process.env.FAKE_STUDIO || '{}')[J.account];
  if (꼴 === '권한창') { console.error('Error: task.listTabs: A browser permission prompt for notifications has appeared.'); process.exit(1); }
  if (꼴) { console.error(JSON.stringify({ step: 'fail', kind: 꼴, why: '가짜 — ' + 꼴 })); return; }
  if (J.보냄표시) fs.writeFileSync(J.보냄표시, '{}');
  console.error(JSON.stringify({ step: 'sent' }));
  fs.writeFileSync(J.out, '# 카본 스튜디오 답 — 2026-12-17 18:00:00\\n\\n대화: https://aistudio.google.com/u/' + J.u + '/prompts/new_chat (AI 스튜디오 임시 채팅)\\n\\n\`\`\`text\\n{"findings":[],"endMarker":"E-' + J.account + '"}\\n\`\`\`\\n');
  console.error(JSON.stringify({ step: 'done', url: 'https://aistudio.google.com/u/' + J.u + '/prompts/new_chat', chars: 40, 초: 300 }));
});
`;
const 가짜환경 = ['FAKE_DIR', 'FAKE_LANE', 'FAKE_STUDIO', 'FAKE_TERMS'];
const 줄시험 = async (fn, { 환경 = {} } = {}) => {
  const dir = 임시();
  const 앞설정 = { ...웹.설정 };
  const 앞환경 = Object.fromEntries(['SYNK_CHARYE_PY', ...가짜환경].map((k) => [k, process.env[k]]));
  const 원래로그 = console.log;
  const 찍힘 = [];
  fs.writeFileSync(path.join(dir, '차례.py'), 가짜차례py);
  const ego = 쓰기(dir, 'fake-ego.cjs', 가짜에고);
  for (const k of 가짜환경) delete process.env[k];
  Object.assign(process.env, { SYNK_CHARYE_PY: path.join(dir, '차례.py'), FAKE_DIR: dir, ...환경 });
  const 정리부름 = [];
  Object.assign(웹.설정, {
    폴더: path.join(dir, 'upload.lock'), 기록폴더: path.join(dir, 'logs'), 쉼: 25, 살핌: 25, 보통쉼: 25, 다시보냄쉼: 25,
    에고: `"${process.execPath}" "${ego}" 메인`, 이름에고: (서버) => `"${process.execPath}" "${ego}" ${서버}`,
    서버준비: async () => ({ 됨: false, 까닭: '가짜 — 스튜디오는 이름 붙은 ego를 쓰지 않는다' }),
    공간정리: async (space, 서버) => { 정리부름.push([space, 서버, fs.existsSync(path.join(dir, '잡음.txt'))]); return null; },
  });
  const 줄들 = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  console.log = (...a) => { 찍힘.push(a.join(' ')); };
  try {
    return await fn(dir, 찍힘, { ego: () => 줄들('ego부름.log'), 차례: () => 줄들('차례부름.log'), 쓰임: () => 줄들('gemini.아르곤웹.jsonl'), 정리: () => 정리부름 });
  } finally {
    console.log = 원래로그;
    Object.assign(웹.설정, 앞설정);
    for (const [k, v] of Object.entries(앞환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
};
const 작업 = (dir, n, j = {}) => 스.작업만들기({ files: [쓰기(dir, `검수의뢰${n}.txt`, '의뢰서 '.repeat(50))], prompt: `의뢰서를 보라 ${n}`, out: `답${n}.md`, head: '카본 스튜디오 답', ...j }, dir, `작업${n}`);

test('돌리기: 카본검수 역할 차례의 첫 줄(b unmet25)로 스튜디오 공간(-b)에서 보내 받고, 올리기 잠금 · 작업 표식 없이 · 쓰임 기록에 곳 「스튜디오」 · 차례를 놓기 전에 그 공간을 치운다', async () => {
  await 줄시험(async (dir, 찍힘, 본) => {
    const job = 작업(dir, 1);
    assert.equal(await 스.돌리기([job], { _: [], 역할: '카본검수', 이름: 'studio-t1' }), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().filter((x) => x.cmd === '기다리기').map((x) => [x.이름, x.깃발, x.줄]), [['studio-t1', ['--줄', 'b,c,a,d,e'], 'b']]);
    const e = 본.ego();
    assert.equal(e.length, 1);
    assert.deepEqual([e[0].곳, e[0].mode, e[0].u, e[0].account, e[0].space, e[0].profile, e[0].줄], ['스튜디오', '보내기', 8, 'unmet25', 'synk-argon-studio-b', 웹.기본프로필, 'gemini-b']);
    assert.deepEqual(e[0].스튜디오, { 모델: 'gemini-4-carbon', 사고: 'High', 출력: 131072, 검색: false });
    assert.equal(e[0].prompt, '의뢰서를 보라 1');
    assert.equal(e[0].판단, true, '판단 함수와 스튜디오 페이지가 붙었다');
    assert.deepEqual([e[0].표식, e[0].upload, e[0].mark], [null, false, null], '표식 · 올리기 잠금 · 앱 보냄 표시가 없다');
    assert.ok(e[0].보냄표시.endsWith('답1.md.스튜디오보냄.json'));
    assert.equal(fs.existsSync(path.join(dir, 'upload.lock')), false, '올리기 잠금 폴더를 만들지 않는다');
    assert.equal(fs.existsSync(`${job.out}.스튜디오보냄.json`), false, '보냄 표시는 끝나면 지운다');
    assert.match(fs.readFileSync(job.out, 'utf8'), /"endMarker":"E-unmet25"/);
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.계정, x.역할, x.곳, x.결과]), [['gemini-b', 'unmet25', '카본검수', '스튜디오', '받음']]);
    assert.deepEqual(본.정리(), [['synk-argon-studio-b', '', true]], '차례를 쥔 채 그 줄의 스튜디오 공간을 치운다');
    assert.equal(fs.existsSync(path.join(dir, '잡음.txt')), false, '차례를 내려놓는다');
    assert.ok(찍힘.some((l) => /받음 — .*답1\.md/.test(l)), 찍힘.join('\n'));
  });
});

test('돌리기(12-18): 허락받은 계정 줄이면 JOB에 약관 허락 원문을 싣고, 페이지가 약관 창의 「계속」을 누르면 쓰임 기록에 「약관」 횟수가 남는다', async () => {
  await 줄시험(async (dir, 찍힘, 본) => {
    const job = 작업(dir, 1);
    assert.equal(await 스.돌리기([job], { _: [], 역할: '카본검수', 이름: 'studio-terms' }), 0, 찍힘.join('\n'));
    const e = 본.ego();
    assert.deepEqual(e.map((x) => [x.account, x.약관허락]), [['unmet25', 스.기본약관허락]]);
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.곳, x.결과, x.약관 || null]), [['gemini-b', '스튜디오', '받음', 1]]);
    assert.equal(fs.existsSync(path.join(dir, 'gemini-b.스튜디오쉼')), false, '약관 창을 넘기고 받은 줄은 쉬지 않는다');
  }, { 환경: { FAKE_TERMS: 'unmet25' } });
});

test('대기 중 스튜디오가 쉬기 시작하면 브라우저를 열지 않고 반환한다. 실제 전송 세 번은 유지한다', async () => {
  await 줄시험(async (dir, 찍힘, 본) => {
    const 기다림 = 웹.차례기다리기;
    let 반환확인 = false;
    웹.차례기다리기 = async (...args) => {
      if (본.차례().length === 1) 반환확인 = !fs.existsSync(path.join(dir, '잡음.txt'));
      await 기다림(...args);
      if (본.차례().length === 1) 스.스튜디오쉬게('gemini-b', '안보내짐');
    };
    try {
      const job = 작업(dir, 1);
      assert.equal(await 스.돌리기([job], { _: [], 역할: '카본검수', 이름: 'studio-wait' }), 0, 찍힘.join('\n'));
      assert.equal(반환확인, true);
      assert.deepEqual(본.차례().map(x => x.줄), ['b', 'c', 'a', 'd']);
      assert.deepEqual(본.ego().map(x => x.줄), ['gemini-c', 'gemini-a', 'gemini-d']);
      assert.deepEqual(본.쓰임().map(x => x.결과), ['실패', '실패', '받음']);
      assert.equal(스.스튜디오쉼('gemini-b').꼴, '안보내짐');
    } finally { 웹.차례기다리기 = 기다림; }
  }, { 환경: { FAKE_STUDIO: JSON.stringify({ '77unmet': '오류', '77yuhbs': '오류' }) } });
});

test('지정한 마지막 계정까지 대기 중 쉬면 전송이나 재접수 없이 잠금을 반환한다', async () => {
  await 줄시험(async (dir, 찍힘, 본) => {
    const 기다림 = 웹.차례기다리기;
    웹.차례기다리기 = async (...args) => {
      await 기다림(...args);
      스.스튜디오쉬게('gemini-a', '한도');
    };
    try {
      assert.equal(await 스.돌리기([작업(dir, 1)], { _: [], 줄: 'a', 이름: 'studio-rest' }), 1, 찍힘.join('\n'));
      assert.equal(본.차례().length, 1);
      assert.deepEqual(본.ego(), []);
      assert.deepEqual(본.쓰임(), []);
      assert.equal(fs.existsSync(path.join(dir, '잡음.txt')), false);
    } finally { 웹.차례기다리기 = 기다림; }
  });
});

test('돌리기: 한도로 실패한 줄은 스튜디오를 3시간 쉬게 하고 다음 줄(c)로 다시 보내 받는다 · 쓰임 기록에 실패 꼴', async () => {
  await 줄시험(async (dir, 찍힘, 본) => {
    const job = 작업(dir, 1);
    const 시작 = Date.now();
    assert.equal(await 스.돌리기([job], { _: [], 역할: '카본검수', 이름: 'studio-t2' }), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.줄, x.account, x.space]), [['gemini-b', 'unmet25', 'synk-argon-studio-b'], ['gemini-c', '77unmet', 'synk-argon-studio-c']]);
    assert.deepEqual(본.차례().filter((x) => x.cmd === '기다리기').map((x) => x.깃발[1]), ['b,c,a,d,e', 'c,a,d,e'], '실패한 줄은 이 작업의 다음 차례에서 뺀다');
    const 쉼 = JSON.parse(fs.readFileSync(path.join(dir, 'gemini-b.스튜디오쉼'), 'utf8'));
    assert.equal(쉼.꼴, '한도');
    assert.ok(쉼.까지 >= 시작 + 179 * 60_000 && 쉼.까지 <= Date.now() + 181 * 60_000, String(쉼.까지 - 시작));
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.곳, x.결과, x.꼴 || null]), [['gemini-b', '스튜디오', '실패', '한도'], ['gemini-c', '스튜디오', '받음', null]]);
    assert.deepEqual(본.정리().map((x) => x[0]), ['synk-argon-studio-b', 'synk-argon-studio-c']);
    assert.match(fs.readFileSync(job.out, 'utf8'), /E-77unmet/);
    // 다음 부름은 쉬는 b를 건너뛴다
    const job2 = 작업(dir, 2);
    assert.equal(await 스.돌리기([job2], { _: [], 역할: '카본검수', 이름: 'studio-t2b' }), 0, 찍힘.join('\n'));
    assert.equal(본.차례().filter((x) => x.cmd === '기다리기').pop().깃발[1], 'c,a,d,e');
  }, { 환경: { FAKE_STUDIO: JSON.stringify({ unmet25: '한도' }) } });
});

test('돌리기: 처음 쓰는 화면(온보딩)이면 그 줄을 12시간 쉬게 하고, 세 줄까지만 서고 실패로 끝난다(부르는 쪽이 agy로)', async () => {
  const 모두 = Object.fromEntries(['77yuhbs', 'unmet25', '77unmet', 'synk.yuh', 'unmet22'].map((a) => [a, '온보딩']));
  await 줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 스.돌리기([작업(dir, 1)], { _: [], 역할: '카본검수', 이름: 'studio-t3' }), 1, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => x.줄), ['gemini-b', 'gemini-c', 'gemini-a'], '한 작업은 세 줄까지');
    for (const k of ['b', 'c', 'a']) assert.equal(JSON.parse(fs.readFileSync(path.join(dir, `gemini-${k}.스튜디오쉼`), 'utf8')).꼴, '온보딩', k);
    assert.equal(fs.existsSync(path.join(dir, 'gemini-d.스튜디오쉼')), false);
    assert.ok(찍힘.some((l) => /실패  작업1 — 온보딩/.test(l)), 찍힘.join('\n'));
  }, { 환경: { FAKE_STUDIO: JSON.stringify(모두) } });
});

test('돌리기: 로봇 확인(멈춤)이면 그 줄을 쉬게 하지 않고 멈춰 남은 작업은 보내지 않는다 · 권한 창은 그 줄만 30분 쉬고 다음 줄로', async () => {
  await 줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 스.돌리기([작업(dir, 1), 작업(dir, 2)], { _: [], 역할: '카본검수', 이름: 'studio-t4' }), 1, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => x.줄), ['gemini-b']);
    assert.equal(fs.existsSync(path.join(dir, 'gemini-b.스튜디오쉼')), false);
    assert.ok(찍힘.some((l) => /안 함  작업2/.test(l)) && 찍힘.some((l) => /멈춤: 가짜 — 멈춤/.test(l)), 찍힘.join('\n'));
  }, { 환경: { FAKE_STUDIO: JSON.stringify({ unmet25: '멈춤' }) } });
  await 줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 스.돌리기([작업(dir, 1)], { _: [], 역할: '카본검수', 이름: 'studio-t4b' }), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => x.줄), ['gemini-b', 'gemini-c']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'gemini-b.스튜디오쉼'), 'utf8')).꼴, '권한창');
  }, { 환경: { FAKE_STUDIO: JSON.stringify({ unmet25: '권한창' }) } });
});

test('돌리기: 모든 줄이 쉬거나 꺼졌으면 차례에 서지 않고 「안 함」 · 답이 이미 있으면 건너뜀 · --줄 d면 d만 · 작업 문제는 보내기 전에 2', async () => {
  await 줄시험(async (dir, 찍힘, 본) => {
    for (const k of ['a', 'b', 'c']) 스.스튜디오쉬게(`gemini-${k}`, '한도');
    for (const k of ['d', 'e']) fs.writeFileSync(path.join(dir, `gemini-${k}.off`), '시험으로 끔\n');
    assert.equal(await 스.돌리기([작업(dir, 1)], { _: [], 역할: '카본검수', 이름: 'studio-t5' }), 1, 찍힘.join('\n'));
    assert.deepEqual([본.ego().length, 본.차례().length], [0, 0]);
    assert.ok(찍힘.some((l) => /안 함  작업1 — 설 줄이 없다/.test(l)), 찍힘.join('\n'));
  });
  await 줄시험(async (dir, 찍힘, 본) => {
    const job = 작업(dir, 1);
    fs.writeFileSync(job.out, '# 카본 스튜디오 답 — 앞\n\n대화: x\n\n{"findings":[]}\n'.repeat(80));
    assert.equal(await 스.돌리기([job], { _: [], 이름: 'studio-t6' }), 0);
    assert.deepEqual([본.ego().length, 본.차례().length], [0, 0]);
    assert.ok(찍힘.some((l) => /건너뜀  작업1/.test(l)), 찍힘.join('\n'));
  });
  await 줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 스.돌리기([작업(dir, 1)], { _: [], 역할: '카본검수', 줄: 'd', 이름: 'studio-t7' }), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.줄, x.account, x.space]), [['gemini-d', 'synk.yuh', 'synk-argon-studio-d']]);
  });
  await 줄시험(async (dir, 찍힘, 본) => {
    const 원래 = console.error;
    const 오류 = [];
    console.error = (...a) => { 오류.push(a.join(' ')); };
    try {
      assert.equal(await 스.돌리기([스.작업만들기({ files: [쓰기(dir, '컷.png', 'x')], prompt: 'p', out: '답.md' }, dir, '그림')], { _: [] }), 2);
      assert.equal(await 스.돌리기([작업(dir, 1)], { _: [], 역할: '없는역할' }), 2);
      assert.equal(await 스.돌리기([작업(dir, 1)], { _: [], 이름: 'studio_x' }), 2);
    } finally { console.error = 원래; }
    assert.deepEqual([본.ego().length, 본.차례().length], [0, 0]);
    assert.ok(오류.some((l) => /글 파일만 붙인다/.test(l)) && 오류.some((l) => /모르는 Gemini 역할/.test(l)), 오류.join('\n'));
  });
});

test('main: 보내기 <작업.json>은 작업 파일의 스튜디오 칸과 --모델 · --검색을 읽고, 인자가 없으면 사용법으로 2', async () => {
  await 줄시험(async (dir, 찍힘, 본) => {
    const 파일 = path.join(dir, '작업.json');
    fs.writeFileSync(파일, JSON.stringify({ files: [쓰기(dir, '자료.txt', '공개 자료')], prompt: '조사하라', out: '답.md', 스튜디오: { 모델: 'gemini-4-carbon' } }));
    assert.equal(await 스.main(['보내기', 파일, '--검색', '--모델', 'gemini-decision-2', '--이름', 'studio-main']), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego()[0].스튜디오, { 모델: 'gemini-decision-2', 사고: 'High', 출력: 131072, 검색: true });
    assert.equal(본.ego()[0].account, '77unmet', '역할을 안 주면 기본 역할 차례(yuhobuilds 다음 77unmet — 가짜 차례에는 yuhobuilds 줄이 없다)');
    const 원래 = console.error;
    console.error = () => {};
    try { assert.equal(await 스.main([]), 2); } finally { console.error = 원래; }
  });
});

test('설줄(12-19): 해지한 구독이 끝난 계정의 줄은 끝나는 날 0시(서울)부터 뺀다 — 고른 줄이어도(날은 SYNK_GEMINI_SUB_NOW)', () => {
  const dir = 임시();
  const 앞 = process.env.SYNK_CHARYE_PY;
  const 앞때 = process.env.SYNK_GEMINI_SUB_NOW;
  process.env.SYNK_CHARYE_PY = path.join(dir, '차례.py');
  try {
    const 줄들 = [['a', '77yuhbs'], ['b', 'unmet25'], ['c', '77unmet'], ['d', 'synk.yuh'], ['e', 'unmet22'], ['f', 'yuhobuilds'], ['g', 'unmet23'], ['h', 'unmet29']]
      .map(([키, 계정]) => ({ 줄: `gemini-${키}`, 키, 계정 }));
    const 키들 = (때, o = {}) => { process.env.SYNK_GEMINI_SUB_NOW = `${때}+09:00`; return 스.설줄(줄들, '카본검수', o).map((l) => l.키).join(','); };
    assert.equal(키들('2027-01-03T23:59:00'), 'b,h,f,c,a,g,d,e', '끝나기 전에는 해지한 계정도 남은 기간을 쓴다');
    assert.equal(키들('2027-01-04T00:00:00'), 'b,h,c,a,g,d,e', '1월 4일 0시부터 yuhobuilds(f)');
    assert.equal(키들('2027-01-05T00:00:00'), 'h,c,a,g,d,e', '1월 5일 unmet25(b)');
    assert.equal(키들('2027-01-09T00:00:00'), 'h,a,g,d,e', '1월 9일 77unmet(c) — 남는 셋과 가족 둘');
    assert.equal(키들('2027-01-09T00:00:00', { 고른: ['c', 'f'] }), '', '고른 줄이 다 끝났으면 설 줄이 없다');
  } finally {
    if (앞 === undefined) delete process.env.SYNK_CHARYE_PY; else process.env.SYNK_CHARYE_PY = 앞;
    if (앞때 === undefined) delete process.env.SYNK_GEMINI_SUB_NOW; else process.env.SYNK_GEMINI_SUB_NOW = 앞때;
  }
});

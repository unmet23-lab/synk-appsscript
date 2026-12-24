'use strict';
// 아르곤웹(tools/아르곤웹.js · tools/아르곤웹.mjs) — 브라우저 · 차례 · 네트워크 없이 인자 · 작업 · 결과 가르기 · 지시문 점검과
// 페이지 스크립트의 지킬 것(읽기는 주소를 옮기지 않는다 · 보내기 직전 표시 · 글 파일은 이름으로)을 본다.
// 올리기 잠금(11-08)은 임시 폴더 · 가짜 ego(node 스크립트) · 살아 있는 남의 프로세스로 실제로 잡고 · 넘겨받고 · 푸는 것까지 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('./lib/큰견줌.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const 웹 = require('../tools/아르곤웹.js');
const 오마주 = require('../tools/오마주.js');
const { 새화면, h: 칸, 그림 } = require('./lib/제미나이새화면.js');

const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), 'argonweb-'));
const 쓰기 = (dir, name, body = 'x') => { const f = path.join(dir, name); fs.writeFileSync(f, body); return f; };

// 필수 문장을 다 갖춘 사람 사진 지시문(10-31 리더 세트 꼴을 줄인 것)
const 좋은 = [
  'The exact same young Korean woman as in the attached reference photo (Image 1): identical face and hairstyle.',
  'She is 24 years old - a mature adult woman, not a teenager.',
  'No brown dots, no freckles and no moles anywhere on her face or neck - only three faint pinkish micro-blemishes exactly as in Image 1 (one beside her nose on her right cheek, two under the left side of her jaw).',
  'Upper body from the waist up, facing the camera, the key light at the upper left.',
  'Skin: real, unretouched skin with clearly visible pores.',
  'No text, letters, logos or watermark anywhere. She is the only person in the photo.',
].join(' ');
const 걸린항목 = (prompt, extra = {}) => 웹.점검한편({ id: 't', prompt, ratio: '', ...extra }).걸림.map((x) => `${x.등급}:${x.항목}`);

test('인자 — --파일은 여러 개, 참거짓 깃발, 값이 없는 깃발은 오류', () => {
  const o = 웹.parseArgs(['보내기', '--파일', 'a.jpg', 'b.txt', '--지시문', 'q.md', '--답', 'o.md', '--두줄', '--이름', 'idol-gg']);
  assert.deepEqual(o._, ['보내기']);
  assert.deepEqual(o.파일, ['a.jpg', 'b.txt']);
  assert.equal(o.지시문, 'q.md');
  assert.equal(o.두줄, true);
  assert.equal(o.이름, 'idol-gg');
  assert.throws(() => 웹.parseArgs(['보내기', '--답']), /값이 없다/);
  assert.throws(() => 웹.parseArgs(['보내기', '--파일', '--답', 'o.md']), /파일이 없다/);
});

test('작업 파일 — 경로는 작업 폴더 기준, promptFile, 기본값(shots · 공간 · 머리)', () => {
  const dir = 임시();
  쓰기(dir, '사진.jpg');
  쓰기(dir, '질문.md', '역할: 지시문 검수자.\n');
  const f = 쓰기(dir, '작업_하나.json', JSON.stringify({ files: ['사진.jpg'], promptFile: '질문.md', out: '답.md' }));
  const j = 웹.작업읽기(f);
  assert.equal(j.이름, '작업_하나');
  assert.deepEqual(j.files, [path.join(dir, '사진.jpg')]);
  assert.equal(j.prompt, '역할: 지시문 검수자.');
  assert.equal(j.out, path.join(dir, '답.md'));
  assert.equal(j.shots, dir);
  assert.equal(j.space, 웹.기본공간);
  assert.equal(j.head, '카본 답');
  assert.deepEqual(웹.작업문제(j), []);
  // --공간은 작업 파일보다 앞선다
  assert.equal(웹.작업읽기(f, { 공간: 'pulse-idol-argon-check' }).space, 'pulse-idol-argon-check');
  // 못 읽는 작업 파일은 던지지 않고 문제로
  assert.match(웹.작업문제(웹.작업읽기(path.join(dir, '없음.json'))).join(' '), /작업 파일을 못 읽음/);
});

test('작업 문제 — 없는 파일 · 첨부 10개 넘음 · 4,300자 넘음 · 답 폴더 없음 · 글 파일 이름 겹침 · 빈 지시문', () => {
  const dir = 임시();
  const 사진 = Array.from({ length: 11 }, (_, i) => 쓰기(dir, `컷${i}.jpg`));
  const 문제 = (j) => 웹.작업문제(웹.작업만들기(j, dir, 't')).join(' | ');
  assert.match(문제({ files: ['없는.jpg'], prompt: 'p', out: '답.md' }), /파일이 없다/);
  assert.match(문제({ files: 사진, prompt: 'p', out: '답.md' }), /첨부 11개 — 한 번에 10개까지/);
  assert.match(문제({ files: [], prompt: 'x'.repeat(4301), out: '답.md' }), /지시문 4301자.*4300자를 넘으면/);
  assert.match(문제({ files: [], prompt: 'x'.repeat(4300), out: '답.md' }), /4300자를 넘으면/, '작업 표식까지 더해 잰다 — 보내는 글이 한도를 넘지 않게');
  assert.doesNotMatch(문제({ files: [], prompt: 'x'.repeat(4300 - 웹.표식길이), out: '답.md' }), /넘으면/);
  assert.match(문제({ files: [], prompt: 'p', out: '없는폴더/답.md' }), /답 폴더가 없다/);
  fs.mkdirSync(path.join(dir, '둘'));
  쓰기(dir, '측정.txt');
  쓰기(path.join(dir, '둘'), '측정.md');
  assert.match(문제({ files: ['측정.txt', '둘/측정.md'], prompt: 'p', out: '답.md' }), /글 파일 이름이 겹친다.*측정/);
  assert.match(문제({ files: [], prompt: '  ', out: '답.md' }), /지시문이 비었다/);
  assert.match(문제({ files: [], prompt: 'p' }), /답 파일\)이 없다/);
});

test('할 일 — 답이 있으면 건너뜀, 보냄 표시가 있으면 다시 보내지 않고 읽기(10-29 두 번 보냄)', () => {
  const dir = 임시();
  const j = 웹.작업만들기({ files: [], prompt: 'p', out: '답.md' }, dir, 't');
  assert.equal(웹.할일정하기(j, '보내기'), '보내기');
  assert.equal(웹.할일정하기(j, '읽기'), '읽기');
  fs.writeFileSync(웹.표시경로(j.out), '{}');
  assert.equal(웹.할일정하기(j, '보내기'), '읽기', '표시가 남은 작업은 보내기를 불러도 읽기');
  fs.writeFileSync(j.out, '# 답');
  assert.equal(웹.할일정하기(j, '보내기'), '건너뜀');
  assert.equal(웹.할일정하기(j, '보내기', { 덮어쓰기: true }), '읽기', '덮어쓰기여도 보냄 표시가 있으면 다시 보내지 않는다');
  fs.unlinkSync(웹.표시경로(j.out));
  assert.equal(웹.할일정하기(j, '보내기', { 덮어쓰기: true }), '보내기');
});

test('줄 이름 — 같은 작업이면 같은 이름(내 차례 사이 5분), 밑줄 · 띄어쓰기 없음', () => {
  const a = [{ out: 'C:/x/답_얼굴.md' }, { out: 'C:/x/답_장면.md' }];
  assert.equal(웹.줄이름(a), 웹.줄이름(a));
  assert.match(웹.줄이름(a), /^argonweb-[0-9a-f]{6}$/);
  assert.notEqual(웹.줄이름(a), 웹.줄이름([{ out: 'C:/x/답_다른.md' }]));
  assert.equal(웹.줄이름(a, { 이름: 'idol-gg-argon' }), 'idol-gg-argon');
});

test('페이지 글 — JOB 머리(슬래시 경로 · 계정 번호 · 표시 경로) + 페이지 스크립트, 오마주 영상 작업도 같은 스크립트', () => {
  const j = 웹.작업만들기({ files: ['C:\\a\\대표.jpg', 'C:\\a\\지시문.txt'], prompt: '질문', out: 'C:\\a\\답.md' }, 'C:\\a', 't');
  const s = 웹.페이지글(j, '1', '보내기', '77yuhbs');
  const JOB = JSON.parse(s.split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.equal(JOB.mode, '보내기');
  assert.equal(JOB.u, 1);
  assert.equal(JOB.account, '77yuhbs', '차례가 준 계정 이름을 페이지 스크립트가 화면 계정과 대조한다(11-07)');
  assert.ok(JOB.files.every((f) => !f.includes('\\')), JOB.files.join(','));
  assert.equal(JOB.mark, `${JOB.out}.보냄.json`);
  assert.equal(JOB.space, 웹.기본공간);
  assert.equal(JOB.profile, 'Profile 7', '11-11 다시 로그인 뒤 구글 로그인은 ego 「Profile 7」(유호, 기본)에만 있다');
  assert.notEqual(웹.기본공간, 'synk-argon-web-p2', '11-07~10 공간은 사라진 Profile 2 것이다');
  assert.notEqual(웹.기본공간, 'synk-argon-web', '옛 이름 공간은 「유호」(Profile 1) 그대로 열려 로그아웃 화면이다');
  assert.ok(s.includes('await taskSpace(실공간, { profileId: profile })'));
  assert.ok(/task = oldSpace \? await taskSpace\(실공간\) :/.test(s), '이미 있는 공간에 profileId를 넘기면 ego가 막는다 — 있으면 이름만으로 연다(11-07 두 번째 실행 실패)');
  assert.ok(s.indexOf('공간고르기(await listTaskSpaces(), space)') > 0 && s.indexOf('공간고르기(await listTaskSpaces(), space)') < s.indexOf('await taskSpace('), '공간이 있는지 · 사람 몫인지 먼저 본다(12-09 권한 창)');
  // 12-09 권한 창 — Gemini로 가기 전 · 누르기 직전에 알림을 「거부」로 덮는다. 「허용」으로 바꾸는 줄은 어디에도 없다
  const 몸 = fs.readFileSync(웹.페이지, 'utf8');
  assert.ok(몸.includes('setting: "denied"') && 몸.includes('permission: { name: "notifications" }') && 몸.includes('origin: "https://gemini.google.com"'));
  assert.doesNotMatch(몸, /setting:\s*["']granted["']|grantPermissions/, '권한 창의 「허용」 쪽으로는 가지 않는다');
  const 첫화면몸 = 몸.slice(몸.indexOf('const 첫화면 = async'), 몸.indexOf('const 사이드바펴기 = async'));
  assert.ok(첫화면몸.indexOf('await 알림막기();') > 0 && 첫화면몸.indexOf('await 알림막기();') < 첫화면몸.indexOf('page.goto('), 'Gemini 주소로 가기 전에 건다');
  assert.ok(몸.indexOf('await 알림막기(); // 누르기 바로 앞') < 몸.indexOf('label: "send prompt"'), '보내기 누르기 직전에 다시 건다');
  assert.equal(JSON.parse(웹.페이지글(j, 5, '확인').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, '')).account, '', '계정을 안 주면 대조하지 않는다');
  const oj = 오마주.argonJob(path.join('C:', 'x', 'yt_abc'), path.join('C:', 'x', 'yt_abc', '원본.mp4'), '첫 분석');
  const OJ = JSON.parse(웹.페이지글(oj, 1, '보내기').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.equal(OJ.space, 'synk-homage-argon-p7', '오마주도 11-11 Profile 7 새 공간(옛 -p2는 사라진 Profile 2)');
  assert.equal(OJ.profile, 'Profile 7');
  assert.equal(OJ.files.length, 1);
  assert.match(OJ.out, /아르곤_답\.md$/);
  assert.match(OJ.failShot, /아르곤_실패\.png$/);
  assert.equal(OJ.answerMin, 15);
});

test('결과 가르기 — 받음 · 멈춤 · 보냄(표시가 남음) · 보내기 전 실패 · 탭 없음', () => {
  const 줄 = (...xs) => xs.map((x) => JSON.stringify(x)).join('\n');
  assert.deepEqual(웹.결과가르기(줄({ step: 'sent', url: 'u1' }, { step: 'done', url: 'u1', chars: 3465, out: 'o' }), false), { 결과: '받음', url: 'u1', 글자: 3465 });
  // ego는 console 출력을 표준 오류로 내고 줄 앞뒤에 빈 줄 · 다른 글이 섞인다 — 합친 출력에서 찾는다(10-31 「받음」을 못 보고 다시 보내려 함)
  assert.equal(웹.결과가르기(`\n  ${JSON.stringify({ step: 'done', url: 'u2', chars: 15000 })}  \n[error] 경고 한 줄\n`, false).결과, '받음');
  // 출력이 비어도 이번 실행에 답 파일이 새로 써졌으면 받음
  assert.deepEqual(웹.결과가르기('', false, { 글자: 15352 }), { 결과: '받음', url: '', 글자: 15352 });
  assert.equal(웹.결과가르기(줄({ step: 'fail', kind: '멈춤', why: '로봇 확인 화면(sorry)' }), false).결과, '멈춤');
  const 늦음 = 웹.결과가르기(줄({ step: 'clicking' }, { step: 'sent', url: 'https://g/app/ab12' }, { step: 'fail', kind: '늦음', why: '답이 12분 안에 안 끝남' }), true);
  assert.equal(늦음.결과, '보냄');
  assert.equal(늦음.늦음, true);
  assert.equal(늦음.url, 'https://g/app/ab12');
  // 출력이 없어도(ego가 끊김 · 탭이 닫힘) 표시가 남았으면 보냈을 수 있다 — 다시 보내지 않는다
  const 끊김 = 웹.결과가르기("Unhandled page p4 from p3: about:blank\nego's nodejs process exited with code 1.", true);
  assert.equal(끊김.결과, '보냄');
  assert.match(끊김.까닭, /exited with code 1/);
  assert.equal(웹.결과가르기(줄({ step: 'fail', kind: '실패', why: '모드 단추가 없음(도구 판을 열어도)' }), false).결과, '실패');
  assert.equal(웹.결과가르기(줄({ step: 'fail', kind: '없음', why: '이 지시문을 보낸 대화가 없다' }), false).결과, '없음');
});

test('결과 가르기(11-08) — 사이드바에서 찾아 받음 · 안 보내짐(표시를 옮겼을 때만) · 헷갈림 · 사라짐', () => {
  const 줄 = (...xs) => xs.map((x) => JSON.stringify(x)).join('\n');
  const 찾음 = 웹.결과가르기(줄({ step: 'sidebar', i: 1, 판정: '맞음' }, { step: 'found', via: '사이드바', url: 'https://gemini.google.com/u/1/app/ab12cd34ef56' }, { step: 'done', url: 'https://gemini.google.com/u/1/app/ab12cd34ef56', chars: 2100 }), true);
  assert.deepEqual(찾음, { 결과: '받음', url: 'https://gemini.google.com/u/1/app/ab12cd34ef56', 글자: 2100, 찾음: '사이드바' });
  const 풀림 = 웹.결과가르기(줄({ step: 'unsent', record: 'C:/x/답.md.안보내짐.json' }, { step: 'fail', kind: '안보내짐', why: '사이드바 최근 대화 15개에 없다', record: 'C:/x/답.md.안보내짐.json' }), false);
  assert.deepEqual(풀림, { 결과: '안 보내짐', 까닭: '사이드바 최근 대화 15개에 없다', 기록: 'C:/x/답.md.안보내짐.json' });
  assert.equal(웹.결과가르기(줄({ step: 'fail', kind: '안보내짐', why: 'x' }), true).결과, '보냄', '표시가 그대로 남았으면(옮기기 실패) 보냄 — 다시 보내지 않는다');
  const 헷갈림 = 웹.결과가르기(줄({ step: 'fail', kind: '헷갈림', why: '같은 대화가 2개', urls: ['u1', 'u2'] }), true);
  assert.equal(헷갈림.결과, '헷갈림');
  assert.deepEqual(헷갈림.후보, ['u1', 'u2']);
  assert.equal(헷갈림.보냄, true);
  const 사라짐 = 웹.결과가르기(줄({ step: 'sent', url: 'https://gemini.google.com/u/1/app' }, { step: 'fail', kind: '사라짐', why: '보낸 글이 화면에서 사라지고' }), true);
  assert.equal(사라짐.결과, '보냄');
  assert.equal(사라짐.사라짐, true, '1분 뒤 다시 읽어도 없다 — 바로 다시 읽지 않는다');
  assert.equal(웹.결과가르기(줄({ step: 'fail', kind: '없음', why: '보낸 지 3분 — 20분이 지나야 푼다' }), true).결과, '보냄', '사이드바에 없어도 20분 안이면 표시는 그대로');
  // 11-13 — 보내기가 사라짐을 본 판(vanished)은 그 자리 확인이 표시를 못 풀어도 사라짐(1분 뒤 다시 읽지 않음), 풀었으면 안 보내짐 + 사라짐
  const 못풂 = 웹.결과가르기(줄({ step: 'sent', url: 'https://gemini.google.com/u/2/app' }, { step: 'vanished', 망: [] }, { step: 'fail', kind: '없음', why: '화면 계정을 대조하지 못했다' }), true);
  assert.deepEqual([못풂.결과, 못풂.사라짐], ['보냄', true]);
});

test('새 답 · 다시 할 일 — 이번 실행에 써진 답만 받음, 실패한 건은 답이 생겼으면 그만 · 표시가 있으면 읽기', () => {
  const dir = 임시();
  const j = { ...웹.작업만들기({ files: [], prompt: 'p', out: '답.md' }, dir, 't'), 할일: '보내기' };
  assert.equal(웹.새답(j.out, Date.now()), null, '답 파일이 없음');
  assert.equal(웹.다시할일(j), '보내기', '보내기 전 실패만 다시 보낸다');
  fs.writeFileSync(웹.표시경로(j.out), '{}');
  assert.equal(웹.다시할일(j), '읽기');
  fs.writeFileSync(j.out, '# 답\n본문');
  assert.equal(웹.다시할일(j), '그만', '답이 생긴 건은 다시 보내지 않는다(10-31 두 번째 시도)');
  assert.deepEqual(웹.새답(j.out, Date.now() - 1000), { 글자: 6 });
  assert.equal(웹.새답(j.out, Date.now() + 60_000), null, '실행 시작 전에 있던 답은 이번 답이 아니다');
});

test('계정 번호 · 파일 종류 — 잡은 줄의 주소에서 /u/번호, 글 파일 칩 이름은 확장자를 뺀다', () => {
  assert.equal(웹.계정번호('gemini-a 77yuhbs https://gemini.google.com/u/1/'), 1);
  assert.equal(웹.계정번호('gemini-b unmet25 https://gemini.google.com/u/5/'), 5);
  assert.equal(웹.계정번호('쥔 줄 없음'), null);
  // 계정 이름은 번호에서 바꾸지 않고 차례 출력의 둘째 칸으로 — 로그인이 바뀌면 순번이 바뀐다(11-07 a /u/4 → /u/1)
  assert.equal(웹.계정이름('gemini-a 77yuhbs https://gemini.google.com/u/1/'), '77yuhbs');
  assert.equal(웹.계정이름('잡음\ngemini-b unmet25 https://gemini.google.com/u/5/\n'), 'unmet25');
  assert.equal(웹.계정이름('쥔 줄 없음'), '');
  assert.equal(웹.종류('A_h1.jpg'), '사진');
  assert.equal(웹.종류('원본.MP4'), '영상');
  assert.equal(웹.종류('지시문_리더세트15_굽기전.txt'), '글');
  assert.equal(웹.칩이름('C:/x/현장노트_gemini사진_굽기전판.txt'), '현장노트_gemini사진_굽기전판');
});

// 페이지 스크립트 조각 — 맨 앞 칸에서 시작하는 정의(const · let)나 갈래(if (mode …) 하나를 다음 맨 앞 칸 정의 앞까지
const 페이지 = () => fs.readFileSync(웹.페이지, 'utf8');
const 덩이 = (s, 머리) => {
  const i = s.indexOf(머리);
  assert.ok(i >= 0, `페이지 스크립트에서 「${머리}」를 찾음`);
  const 뒤 = s.slice(i + 머리.length);
  const m = /\n(?:const |let |if \(mode)/.exec(뒤);
  return s.slice(i, i + 머리.length + (m ? m.index : 뒤.length));
};
test('글 태스크만 화면 신호를 기다리고, 입력창과 단추가 함께 준비돼야 일찍 진행한다', () => {
  const src = 페이지();
  const body = src.slice(src.indexOf('const 태스크준비 ='), src.indexOf('const 화면대기 ='));
  const make = new Function('document', 'location', body + '\nreturn 태스크준비;');
  const box = { getBoundingClientRect: () => ({ width: 100 }) };
  const send = { ...box, disabled: false, getAttribute: () => null };
  const ed = { ...box, innerText: '', contains: el => el === ed };
  const tabs = [{ ...box, innerText: '태스크', matches: () => true }];
  const doc = { activeElement: null, querySelectorAll: () => tabs,
    querySelector: s => s.includes('prompt-input') ? ed : s.includes('메시지 보내기') ? send : null };
  const loc = { pathname: '/u/0/app' };
  const ready = make(doc, loc);
  const step = 단계 => ready({ 단계, 길이: 2 });
  assert.equal(step('첫화면'), true);
  assert.equal(step('선택'), true);
  tabs.push(tabs[0]);
  assert.equal(step('선택'), false);
  assert.equal(step('초점'), false);
  doc.activeElement = ed;
  assert.equal(step('지움'), true);
  ed.innerText = '일';
  assert.equal(step('지움'), false);
  assert.equal(step('입력'), false);
  ed.innerText = '일 이';
  assert.equal(step('입력'), true);
  send.disabled = true;
  assert.equal(step('입력'), false);
  assert.equal(step('접수'), false);
  loc.pathname += '/abc';
  assert.equal(step('접수'), true);
  assert.match(src, /const 글태스크 = J.태스크 && mode === "보내기" && !files.length/);
});
test('태스크 화면 대기는 초점을 잃거나 로봇 확인으로 넘어가면 멈춘다', async () => {
  const src = 페이지();
  const body = src.slice(src.indexOf('const 화면대기 ='), src.indexOf('const 글태스크 ='));
  const make = new Function('page','태스크준비','promptLen','사람넘김','fail', body + '\nreturn 화면대기;');
  const page = { waitForFunction: async () => { throw Error('timeout'); }, url: async () => '/app' };
  const wait = make(page, () => {}, 2, () => false, msg => { throw Error(msg); });
  await assert.rejects(wait('초점', 5), /입력창/);
  await assert.rejects(wait('지움', 5), /입력창/);
  await wait('접수', 5);
  page.url = async () => '/sorry';
  await assert.rejects(wait('첫화면', 5), /로봇 확인/);
});
test('태스크 입력과 보낸 질문에 적은 한도 예문은 제외하고 별도 경고는 남긴다', () => {
  const 읽기 = new Function('page', 'document', 'location', 덩이(페이지(), 'const state = () =>') + '\nreturn state();');
  function 확인(초안, 질문, 경고, 옛화면 = false) {
    const doc = {
      body: { innerText: [질문, 초안, 경고].filter(Boolean).join('\n') },
      querySelector: s => 초안 && s.includes(옛화면 ? '프롬프트 입력' : 'prompt-input') ? { innerText: 초안 } : null,
      querySelectorAll: s => 질문 && s === (옛화면 ? 'user-query' : '[data-test-id="user-query"]') ? [{ innerText: 질문 }] : [],
    };
    return 읽기({ evaluate: fn => fn() }, doc, { pathname: '/app' }).limit;
  }
  const 예문 = '가의 한도는 중간에 정기 초기화됐다. 계산해 줘.';
  for (const 옛화면 of [true, false]) {
    assert.equal(확인(예문, '', '', 옛화면), false);
    assert.equal(확인('', 예문, '', 옛화면), false);
    assert.equal(확인('사용량 한도', 예문, '', 옛화면), false);
    assert.equal(확인(예문, '', '사용량 한도에 도달했습니다', 옛화면), true);
    assert.equal(확인('사용량 한도', '', '사용량 한도', 옛화면), true);
    assert.equal(확인('', 예문, '한도는 오후 6시에 초기화됩니다', 옛화면), true);
  }
});

test('일반 웹은 같은 대화의 완료 본문을 연속 세 번 확인한 뒤에만 일찍 돌려준다', async () => {
  const 모의 = new Function('J', 'page', 'answerNow', '답기다림알림', 'answerMs', '알림막기', '빈답몸', 'log', '사람넘김',
    덩이(페이지(), 'const waitAnswer = async') + '\nreturn waitAnswer;');
  const 경로 = '/u/2/app/fedcba98';
  const 횟수 = async (기본, 사이 = {}) => {
    let n = 0;
    const 읽기 = async () => {
      if (사이[n] === '오류') throw Error('화면 없음');
      return { text: '짧은 답', busy: false, 완료표시: true, uqN: 1, path: 경로, ...기본, ...사이[n] };
    };
    const page = { waitForTimeout: async () => assert.ok(++n <= 14) };
    const 기다림 = 모의({}, page, 읽기, async () => {}, 5000, async () => {}, 웹.빈답몸, () => {}, () => false);
    await 기다림('https://gemini.google.com' + 경로);
    return n;
  };
  for (const text of ['답', '글'.repeat(201)]) {
    assert.equal(await 횟수({ text }), 3);
    assert.equal(await 횟수({ text, 완료표시: false }), text.length > 200 ? 7 : 13);
  }
  for (const 변경 of ['오류', { busy: true }, { text: '변경' }, { path: '/u/1/app/fedcba98' }, { uqN: 0 }, { 완료표시: false }]) {
    assert.equal(await 횟수({}, { 2: 변경 }), 5);
  }
  assert.equal(await 횟수({ text: 'Gemini의 응답' }), 13);
});

test('세 계정의 장기 서버 오류와 실제 대기 표를 가려낸다', (t) => {
  const dir = 임시(), out = path.join(dir, '답.md');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 시작 = Date.parse('2026-12-19T01:00:00+09:00');
  const 기록 = ['a', 'b', 'c'].map((k, i) => ({
    줄: 'gemini-' + k, 시각: '2026-12-19 01:' + (i + 1) + '0:00', 풀린때: '2026-12-19 01:' + (i + 2) + '0:00',
    까닭: 'Gemini 오류 문구 「오류가 발생했습니다.」 — 대화는 끝났고 답이 없다',
  }));
  function 확인(행들, 기준 = 시작) {
    fs.writeFileSync(웹.풀린표시경로(out), JSON.stringify(행들));
    return 웹.장기검수오류셋(out, 'gemini-c', 기준, 시작 + 41 * 60_000);
  }
  assert.ok(확인(기록));
  assert.ok(!확인(기록.slice(1)));
  assert.ok(!확인(기록, 시작 + 11 * 60_000));
  for (const 변화 of [{ 줄: 'gemini-a' }, { 까닭: '빈 답' }, { 풀린때: '2026-12-19 01:24:59' }, { 풀린때: '2026-12-19 01:30:01' }]) {
    assert.ok(!확인([기록[0], { ...기록[1], ...변화 }, 기록[2]]));
  }
  const 구간 = (초들) => 초들.map((초, i) => ({
    ...기록[i], 풀린때: new Date(시작 + ((i + 1) * 600 + 초) * 1000).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }),
  }));
  assert.ok(확인(구간([300, 600, 600])));
  assert.ok(!확인(구간([300, 599, 600]))); // 줄을 기다린 시간은 합산하지 않는다
  assert.ok(!확인(구간([299, 600, 650])));
  assert.ok(!확인(구간([300, 600, 661]))); // 현재 시각을 넘긴 기록
  assert.ok(!확인(구간([300, 600, 600]).map((x, i) => i ? x : { ...x, 까닭: 'Gemini 오류 문구 「저는 그런 것을 하도록 프로그램되지 않았습니다」 — 대화는 끝났고 답이 없다' })));
  fs.writeFileSync(웹.표시경로(out), '{}');
  assert.ok(!확인(기록));
  쓰기(dir, '1_나', 'wait=' + process.pid + '\n');
  쓰기(dir, '2_수동', '');
  assert.ok(!웹.다른자동대기('나', dir));
  쓰기(dir, '3_다른일', 'wait=' + process.pid + '\n');
  assert.ok(웹.다른자동대기('나', dir, Date.now() + 1000));
  assert.ok(!웹.다른자동대기('나', dir, Date.now() + 100000));
});

test('원래 탭이 전송 중이어도 등록한 계정의 같은 저장 대화가 완료된 경우만 회수한다', async () => {
  const s = 페이지(), 번호 = 'ab'.repeat(12), url = 'https://gemini.google.com/u/2/app/abc123';
  const J = { 태스크: true, 태스크번호: 번호, 표식: '123abcde', 줄: 'gemini-b', 등록: [{ key: 'b' }] };
  const 모의 = new Function('J', '표시읽기', '표시계정', '태스크등록확인', 'fs', 'u', 'account', 'task', 'page', 'answerNow', '태스크본문', 'log', '사람넘김',
    덩이(s, 'const 저장답확인 = async') + '\nreturn 저장답확인;');
  for (const 경우 of ['정상', '계정 변경', '등록 변경', '새 주소', '생성 중', '잘림', '수정 중', '탭 한도']) {
    let 열기 = 0, 닫기 = 0, 읽기 = 0;
    const page = { url: async () => url };
    const tab = {
      goto: async dst => assert.equal(dst, url), url: async () => 경우 === '새 주소' ? url + 'f' : url,
      evaluate: async () => 경우 !== '계정 변경', waitForFunction: async () => true, close: async () => { 닫기++; },
    };
    const task = { newPage: async () => { if (경우 === '탭 한도') throw Error('한도'); 열기++; return tab; } };
    const text = 'START-' + 번호 + '\n최종\nEND-' + 번호;
    const 읽음 = async () => ({ text: 경우 === '잘림' ? text.slice(0, -2) : 경우 === '수정 중' && 읽기++ ? text + '!' : text,
      태스크완료: true, 끝남: true, busy: 경우 === '생성 중' });
    const 실행 = 모의(J, async () => ({ 대화: url, 표식: J.표식 }), () => ({ 같음: true }),
      async () => 경우 !== '등록 변경', {}, 2, 'test', task, page, 읽음, 웹.태스크본문, () => {}, () => false);
    assert.deepEqual(await 실행(url), 경우 === '정상' ? { text, url } : null);
    assert.equal(열기, 경우 === '등록 변경' || 경우 === '탭 한도' ? 0 : 1);
    assert.equal(열기, 닫기);
  }
});

test('복사 단추 없는 구형 태스크는 완료 계획과 같은 대화의 정확한 마지막 번호 쌍을 연속 세 번 확인한다', async () => {
  const s = 페이지(), 번호 = 'ab'.repeat(12), path = '/u/2/app/fedcba98';
  const 모의 = new Function('J', 'page', 'answerNow', '답기다림알림', 'answerMs', '빈답몸', '태스크본문', 'log',
    덩이(s, 'const 알림막기 = async') + '\n' + 덩이(s, 'const waitAnswer = async') + '\nreturn waitAnswer;');
  const text = 'START-' + 번호 + '\n검산 결과\nEND-' + 번호;
  for (const 끼어듦 of [{ busy: true }, { 옛계획완료: false }, { path: '/u/3/app/fedcba98' },
    { path: '/u/2/app/abcd' }, { text: text.slice(0, -1) }, { text: text + '\n뒤 글' },
    { text: text.replaceAll(번호, 'cd'.repeat(12)) }, { text: text.replace('검산 결과', '오류가 발생했습니다.') }]) {
    let n = 0;
    const page = { waitForTimeout: async () => assert.ok(++n <= 5) };
    const 확인 = async () => ({ text, busy: false, uqN: 1, 옛계획완료: true, path, ...(n === 2 ? 끼어듦 : {}) });
    const 단계 = [];
    const 실행 = 모의({ 태스크: true, 태스크번호: 번호, u: 2 }, page, 확인, async () => {}, 5000, 웹.빈답몸, 웹.태스크본문, r => 단계.push(r.step));
    const url = 'https://gemini.google.com' + path;
    assert.deepEqual(await 실행(url), { text, url });
    assert.equal(n, 5);
    assert.deepEqual(단계, ['task-markers-settled']);
  }
});

test('오리진 태스크는 알림 권한을 바꾸지 않고 긴 계획과 멈춘 중간 답을 건너뛰어 완료 후 안정된 답만 받는다', async () => {
  const s = 페이지();
  const 모의대기 = new Function('J', 'page', 'answerNow', '답기다림알림', 'answerMs',
    덩이(s, 'const 알림막기 = async') + '\n' + 덩이(s, 'const waitAnswer = async') + '\nreturn waitAnswer;');
  let 차례 = 0;
  const page = { cdp: () => assert.fail('권한 변경 금지'), waitForTimeout: async () => assert.ok(++차례 <= 64) };
  const 답읽기 = async () => ({
    text: 차례 < 61 ? '수행 계획'.repeat(60) : '최종 답',
    busy: 차례 < 40, 완료표시: true, path: '/u/2/app/fedcba98', 태스크완료: 차례 >= 61, uqN: 1,
  });
  const 대기 = 모의대기({ 태스크: true }, page, 답읽기, async () => {}, 5000);
  const url = 'https://gemini.google.com/u/2/app/fedcba98';
  assert.deepEqual(await 대기(url), { text: '최종 답', url });
  assert.equal(차례, 62);
});

const 갈래 = (s) => {
  const 읽기시작 = s.indexOf('if (mode === "읽기") {');
  const 나머지 = s.indexOf('\n} else {', 읽기시작); // 맨 앞 칸의 else — 읽기 갈래 안의 else(들여 씀)는 건너뛴다
  assert.ok(읽기시작 > 0 && 나머지 > 읽기시작, '읽기 · 보내기 갈래를 찾음');
  return { 읽기: s.slice(읽기시작, 나머지), 보내기: s.slice(나머지) };
};

test('업로드 메뉴 — 숨은 첫 메뉴와 Drive 대신 보이는 로컬 파일 항목 하나만 고른다', () => {
  const 함수 = 덩이(페이지(), 'const 업로드항목표시 = () => {');
  const 표시 = new Function('document','getComputedStyle', 함수+'\nreturn 업로드항목표시();');
  function 항목(이름, 글, 보임 = true, 부모 = null) {
    return { innerText: 글, childElementCount: 글 ? 0 : 1, 표식: false,
      getAttribute: k => k === 'aria-label' ? 이름 : null,
      getClientRects: () => 보임 ? [{}] : [],
      closest(s) { return s.includes('menuitem') ? (부모 || (이름 ? this : null)) : null; },
      removeAttribute() { this.표식 = false; }, setAttribute() { this.표식 = true; },
    };
  }
  const 숨음 = 항목('파일 업로드. 문서, 데이터, 코드 파일','',false);
  const 파일 = 항목('파일 업로드. 문서, 데이터, 코드 파일','');
  const 드라이브 = 항목('Drive에서 파일 추가. Sheets, Docs, Slides','');
  const 글 = 항목('', '파일 업로드', true, 파일);
  const 실행 = (목록) => 표시({
    querySelectorAll: s => s === '[role=menu] *' ? 목록 : 목록.filter(e => e.표식),
  }, () => ({ visibility: 'visible' }));
  assert.equal(실행([숨음,파일,글,드라이브]),true);
  assert.deepEqual([숨음,파일,글,드라이브].map(e => e.표식),[false,true,false,false]);
  assert.equal(실행([숨음,드라이브]),false);
  const 옛글 = 항목('','파일 업로드');
  assert.equal(실행([옛글]),true);
  assert.equal(실행([파일,글,옛글]),false);
  assert.equal(파일.표식 || 옛글.표식,false);
  // 12-24 오후부터 계정마다 「파일. …」로 바뀐 이름도 같은 항목이다. 이름이 「파일」로 시작할 뿐인 다른 항목은 고르지 않는다
  const 새파일 = 항목('파일. 문서, 데이터, 코드 파일','');
  const 새글 = 항목('', '파일', true, 새파일);
  assert.equal(실행([새파일,새글,드라이브]),true);
  assert.deepEqual([새파일,새글,드라이브].map(e => e.표식),[true,false,false]);
  assert.equal(실행([항목('파일 추가. Drive',''),항목('파일',''),항목('','파일'),드라이브]),false);
});

// 11-08 사이드바 찾기가 들어오며 「읽기는 주소를 옮기지 않는다」는 「이미 열린 탭은 옮기지 않는다 — 사이드바 찾기는 제 빈 탭만 옮긴다」로 좁혔다.
// 10-27 대화가 사라진 것은 답이 생기는 중인 탭을 옮겨서였다 — 그 탭은 여전히 화면만 읽는다.
test('페이지 스크립트 — 읽기는 열린 탭을 옮기거나 누르지 않는다(사이드바 찾기는 빈 탭 하나로만), 보내기는 빈 탭 · 누르기 직전 표시', () => {
  const s = 페이지();
  const AsyncFunction = (async () => {}).constructor;
  assert.doesNotThrow(() => new AsyncFunction(s), '페이지 스크립트 문법');
  const { 읽기, 보내기 } = 갈래(s);
  const 탭찾기 = 읽기.slice(0, 읽기.indexOf('await 사이드바에서읽기('));
  assert.ok(탭찾기.length > 200 && 탭찾기.includes('await task.pages()'), '읽기 ① 탭 찾기 갈래를 찾음');
  assert.doesNotMatch(탭찾기, /\.goto\(|\.click\(|\.reload\(|newPage\(|빈탭\(|첫화면\(|대화열기\(/, '① 열린 탭은 옮기거나 새로 고치지 않고 화면만 읽는다(10-27 대화가 사라짐)');
  for (const 이름 of ['const waitAnswer = async', 'const finish = async', 'const 보낸글읽기 = ', 'const answerNow = ']) {
    assert.doesNotMatch(덩이(s, 이름), /\.goto\(|\.click\(|\.reload\(/, `${이름} — 열린 탭에서 부르는 것은 주소를 옮기지 않는다`);
  }
  // 저장된 태스크 답은 전용 새 탭에서만 확인한다. 원래 답을 기다리던 탭은 이동하지 않는다.
  const 옮김 = [...s.matchAll(/\.goto\(/g)].map((m) => m.index);
  const 첫화면 = 덩이(s, 'const 첫화면 = async () => {');
  const 대화열기 = 덩이(s, 'const 대화열기 = async (c) => {');
  const 저장확인 = 덩이(s, 'const 저장답확인 = async');
  assert.match(저장확인, /tab = await task\.newPage\(\);\s*await tab\.goto\(url,/);
  assert.equal([...저장확인.matchAll(/\.goto\(/g)].length, 1);
  assert.doesNotMatch(저장확인, /page\.(goto|close|reload)\(|\.click\(|writeMark\(|insertText\(/);
  assert.match(저장확인, /finally\s*\{\s*if \(tab\) await tab\.close\(/);
  for (const i of 옮김) assert.ok([첫화면, 대화열기, 저장확인].some((d) => i >= s.indexOf(d) && i < s.indexOf(d) + d.length), '기존 탭의 주소를 옮기지 않는다');
  assert.deepEqual([...s.matchAll(/^\s*page = (.+);/gm)].map((m) => m[1]).sort(), ['await 빈탭()', 'await 빈탭()', '고른탭.p'].sort(), 'page는 빈탭()이나 ① 탭 찾기가 고른 탭으로만');
  const 사이드바 = 덩이(s, 'const 사이드바에서읽기 = async (markId, claimed) => {');
  const 빈탭자리 = 사이드바.indexOf('page = await 빈탭()');
  assert.ok(빈탭자리 > 0 && 빈탭자리 < 사이드바.indexOf('await 첫화면()') && 빈탭자리 < 사이드바.indexOf('대화열기('), '사이드바 찾기는 빈 탭을 받은 뒤에만 연다');
  assert.ok(사이드바.indexOf('if (!표시) await fail(') < 빈탭자리, '사이드바는 보냄 표시가 있을 때만 본다');
  assert.ok(사이드바.indexOf('표시.공간 !== space') < 빈탭자리 && 사이드바.indexOf('표시계정(표시, u, account)') < 빈탭자리, '보낸 공간 · 계정이 다르면 열지 않는다');
  // 일마다 새 탭(12-07 「항상 새로운 세션에서 시작」) — 새 탭을 먼저 열고, 남은 빈 탭만 닫는다(보내기 · 확인 · 사이드바 찾기)
  const 빈탭 = 덩이(s, 'const 빈탭 = async () => {');
  const 빈줄 = 덩이(s, 'const 빈탭인지 = async (p) => {').split('\n').find((l) => l.includes('about:blank')) || '';
  assert.match(빈줄, /about:blank/, '닫는 탭은 빈 탭뿐');
  assert.match(빈줄, /new-\?tab/, 'ego의 빈 탭은 chrome://new-tab-page/로 보인다(10-31)');
  assert.doesNotMatch(빈줄, /gemini|\/app/, '일반 빈 탭은 바로 빈 탭, Gemini 첫 화면은 별도로 검사');
  assert.match(빈탭, /try \{ 새탭 = await task\.newPage\(\); \}/, '새 탭을 먼저 연다 — 빈 탭을 다시 쓰지 않는다');
  assert.ok(빈탭.indexOf('task.newPage()') < 빈탭.indexOf('빈탭닫기(새탭.label)'), '새 탭을 연 뒤에 남은 빈 탭을 닫는다(공간에 탭이 없는 순간을 만들지 않는다)');
  assert.match(빈탭, /return 새탭;/);
  // 보내기 — 빈 탭에서 첫 화면(계정 대조) → 누르기 직전 표시 → 보내기
  assert.match(보내기, /^\n\} else \{\r?\n\s*page = await 빈탭\(\);/, '보내기 · 확인은 빈 탭 — 답이 생기는 중인 탭을 옮기지 않는다');
  assert.ok(보내기.indexOf('await 첫화면()') < 보내기.indexOf('await writeMark(null)'), '계정 대조(첫화면)는 올리기 · 보내기 전에');
  assert.ok(보내기.indexOf('await writeMark(null)') < 보내기.indexOf('page.click(\'loc=css:[aria-label="메시지 보내기"]\''), '보내기를 누르기 전에 표시를 쓴다');
  assert.match(s, /const chipN = files\.filter\(\(f\) => kind\(f\) !== "글"\)\.length/, '첨부 칩은 사진 · 영상 수와 맞춘다 — 글 파일은 이름으로 본다(10-31 글 칩)');
  assert.match(s, /insertText\("\."\)/, '빈 입력창 모드 단추(10-31) — 「.」을 먼저 넣는다');
  assert.doesNotMatch(s, /\/u\/4\//, '계정 번호는 JOB.u로만');
  // 11-07 계정 대조 · 확인 모드 — 계정이 다르면 올리기 전에 멈추고, 확인은 화면만 열고 닫는다
  const 확인 = s.slice(s.indexOf('if (mode === "확인") {'), s.indexOf('} else {', s.indexOf('if (mode === "확인") {')));
  assert.ok(확인.length > 20, '확인 갈래를 찾음');
  assert.match(첫화면, /for \(let i = 0; i < 45; i\+\+\) \{ await page\.waitForTimeout\(2000\); if \(\/sorry\/\.test\(await page\.url\(\)/, '첫 화면 기다림은 바퀴마다 sorry 주소부터 본다(11-07 26분 쥠)');
  assert.doesNotMatch(확인, /메시지 보내기|파일 업로드|writeMark|insertText/, '확인은 올리거나 보내지 않는다');
  assert.ok(s.indexOf('계정이 ${account}가 아님') > 0 && s.indexOf('계정이 ${account}가 아님') < s.indexOf('await writeMark(null)'), '계정 대조는 올리기 · 보내기 전에');
});

test('페이지 스크립트 — 사이드바 찾기: 대화 링크는 정확한 호스트 · 경로만, 헷갈리면 멈추고, 표시는 판단 · 기록 뒤에만 옮긴다', () => {
  const s = 페이지();
  const 링크 = 덩이(s, 'const 사이드바링크 = async (깊이) => {');
  assert.match(링크, /t\.host === "gemini\.google\.com"/, '다른 호스트 링크(계정 메뉴의 로그아웃 옵션)는 안 고른다(10-25)');
  assert.ok(링크.includes('new RegExp(`^/u/${n}/app/([0-9a-f]+)$`)'), '경로가 정확히 /u/<같은 계정>/app/<번호>인 것만');
  const 열기 = 덩이(s, 'const 대화열기 = async (c) => {');
  assert.match(열기, /t\.host === "gemini\.google\.com" && t\.pathname === p/, '누르는 링크도 같은 호스트 · 같은 경로만');
  assert.match(열기, /page\.goto\(`https:\/\/gemini\.google\.com\$\{c\.path\}`/, '주소로 열 때도 Gemini 대화 주소만');
  assert.match(열기, /지금표 === 앞글/, '앞 대화 글이 남은 화면을 새 대화로 읽지 않는다');
  assert.ok(열기.indexOf('if (/sorry/.test(pu)) return { sorry: true') < 열기.indexOf('await page.goto('), '누른 뒤 로봇 확인이면 주소로 다시 열지 않는다(가짜 Gemini 실측)');
  const 사이드바 = 덩이(s, 'const 사이드바에서읽기 = async (markId, claimed) => {');
  assert.match(사이드바, /Date\.now\(\) - 보낸때\(표시\) >= releaseAfter \? 15 : 8/, '최근 대화는 20분 안 8개 · 지나면 15개까지');
  assert.match(사이드바, /!claimed\.has\(l\.id\)/, '이 묶음의 다른 작업이 쓴 대화는 후보에서 뺀다');
  assert.match(사이드바, /i > 찾음\.i \+ 2/, '찾은 뒤 둘 더 보고 같은 대화가 또 있으면 멈춘다');
  const 적기 = 사이드바.indexOf('await writeMark(찾음.url');
  for (const 막음 of ['if (같음.length) await fail(', 'if (J.twins && !찾음.표시) await fail(', '대화견주기(다시.qs, 기대) !== "맞음"']) {
    assert.ok(사이드바.indexOf(막음) > 0 && 사이드바.indexOf(막음) < 적기, `헷갈림은 표시에 주소를 적기 전에: ${막음}`);
  }
  assert.ok(적기 < 사이드바.indexOf('log({ step: "found"') && 사이드바.indexOf('log({ step: "found"') < 사이드바.indexOf('await waitAnswer(찾음.url'), '찾은 주소를 표시 · 단계에 남긴 뒤 답을 읽는다');
  const 판단 = 사이드바.indexOf('표시풀까(표시, Date.now(), 본, releaseAfter)');
  const 기록 = 사이드바.indexOf('await fs.writeFile(unsentMark');
  const 지움 = 사이드바.indexOf('await fs.unlink(mark)');
  assert.ok(사이드바.indexOf('if (비슷함.length) await fail(') < 판단 && 판단 < 기록 && 기록 < 지움, '헷갈림 → 풀기 판단 → 「안 보내짐」 기록 → 표시 지움 차례');
  assert.ok(사이드바.indexOf('"안보내짐"', 지움) > 지움, '옮긴 뒤 「안보내짐」으로 끝낸다');
  assert.match(사이드바, /if \(e\.kind !== "멈춤" && e\.kind !== "Gemini오류"\) await page\.close\(\)/, '찾기 탭은 닫고, 로봇 확인 화면만 남긴다 · Gemini 오류 탭은 finish가 닫았다(page를 비우지 않아 원래 예외가 그대로 나간다, GPT 검수 GA3)');
  assert.equal((s.match(/fs\.unlink\(mark\)/g) || []).length, 4, '표시를 지우는 곳은 받았을 때 · 보내기가 안 먹었을 때 · 사이드바까지 보고 옮길 때 · 답 대신 Gemini 오류 문구를 기록에 옮길 때(11-13)뿐');
  const 마무리 = 덩이(s, 'const finish = async (text, url) => {');
  const 오류기록 = 마무리.indexOf('await fs.writeFile(unsentMark');
  assert.ok(오류기록 > 0 && 오류기록 < 마무리.indexOf('await fs.unlink(mark)') && 마무리.indexOf('await fs.unlink(mark)') < 마무리.indexOf('await 답쓰기(fs, out'), 'Gemini 오류도 기록을 먼저 쓰고 표시를 지운다 — 답 파일을 쓰기 전에');
  const 기다림 = 덩이(s, 'const waitAnswer = async');
  assert.match(기다림, /if \(사라짐 >= 3\) await fail\(.*, "사라짐"\);/, '보낸 글이 사라지고 새 채팅으로 돌아가면 12분을 기다리지 않는다(11-07 그림 8장)');
  assert.match(기다림, /사라짐 = r\.uqN === 0 && !busy && !text && /, '사라짐은 보낸 글 0 · 멈춤 단추 없음 · 답 글 없음이 함께일 때만');
  assert.match(기다림, /고정 = text && text === last \? 고정 \+ 1 : 0;\s*last = text;/, '글이 그대로인 횟수는 멈춤 단추와 상관없이 세고, last를 바꾸기 전에 센다');
  assert.match(기다림, /if \(!J\.태스크 && busy && 고정 >= 36 && text\.length > 200\) \{ log\(\{ step: "answer-still"/, '일반 채팅에서만 200자 넘는 글이 3분간 그대로면 끝으로 본다');
  assert.match(s, /const norm = 글정규화;/, '보낸 글 견주기는 아르곤웹.js와 같은 함수');
  assert.match(s, /const promptHead = norm\(prompt\)\.slice\(0, 40\);/, '표시의 지시문앞은 그대로 정규화 앞 40자');
});

test('페이지 스크립트 — 사이드바 찾기(12-05): 첫 화면 사이드바가 접혀 대화 링크가 없으면 「사이드바 열기」를 한 번 눌러 펴고 읽는다 · 링크가 있거나 이미 펴져 있으면 누르지 않는다', async () => {
  const s = 페이지();
  const AsyncFunction = (async () => {}).constructor;
  // 접힌 판: 「사이드바 열기」 aria-expanded=false, 링크 없음 → 누르면 aria-expanded가 없어지고 /u/2/app/<번호> 링크가 뜬다(12-05 실측 꼴)
  const 화면 = ({ 접힘 = true, 링크처음 = false, 단추펼침 = 'false' } = {}) => {
    const 화 = { 접힘, 누름: [], 표시: null };
    const 대화 = ['abc1', 'abc2', 'abc3'].map((id) => ({ getAttribute: (k) => (k === 'href' ? `/u/2/app/${id}` : null), innerText: `대화 ${id}` }));
    const 다른 = [{ getAttribute: (k) => (k === 'href' ? 'https://accounts.google.com/SignOutOptions?continue=https://gemini.google.com/u/2/app/abc9' : null), innerText: '로그아웃 옵션' }];
    const doc = {
      querySelectorAll: (q) => {
        if (q === 'a[href]') return [...다른, ...(링크처음 || !화.접힘 ? 대화 : [])];
        if (q === 'button, [role=button]') return [{ getAttribute: (k) => ({ 'aria-label': '사이드바 열기', 'aria-expanded': 화.접힘 ? 단추펼침 : null })[k] ?? null, setAttribute: (k, v) => { 화.표시 = v; } }];
        return [];
      },
    };
    const page = {
      evaluate: async (fn, arg) => new Function('document', 'location', 'arg', `return (${fn.toString()})(arg);`)(doc, { href: 'https://gemini.google.com/u/2/app', pathname: '/u/2/app' }, arg),
      waitForTimeout: async () => {},
      click: async (sel) => { 화.누름.push(sel); if (sel.includes('data-synk="sidenav"') && 화.표시 === 'sidenav') 화.접힘 = false; },
    };
    return { 화, page };
  };
  const 읽기 = async (판) => {
    const 단계 = [];
    const 함수 = new AsyncFunction('page', 'u', 'log', `${덩이(s, 'const 사이드바펴기 = async () => {')}\n${덩이(s, 'const 사이드바링크 = async (깊이) => {')}\nreturn await 사이드바링크(15);`);
    const links = await 함수(판.page, 2, (x) => 단계.push(x.step));
    return { links, 단계 };
  };
  const 접힌 = 화면();
  const 가 = await 읽기(접힌);
  assert.deepEqual(가.links.map((l) => l.path), ['/u/2/app/abc1', '/u/2/app/abc2', '/u/2/app/abc3'], '펴고 나서 같은 계정 대화만 읽는다(로그아웃 옵션 링크는 빼고)');
  assert.deepEqual([접힌.화.누름.length, 가.단계], [1, ['sidebar-open']], '한 번만 누르고 단계에 남긴다');
  const 열린 = 화면({ 링크처음: true });
  assert.equal((await 읽기(열린)).links.length, 3);
  assert.equal(열린.화.누름.length, 0, '링크가 이미 있으면 누르지 않는다');
  const 빈 = 화면({ 단추펼침: null });
  assert.deepEqual((await 읽기(빈)).links, []);
  assert.equal(빈.화.누름.length, 0, '이미 펴진 사이드바(aria-expanded 없음)에 대화가 없으면 누르지 않는다');
});

// ── 보낸 대화 알아보기 · 표시 풀기 판단(페이지 스크립트에 그대로 들어가는 함수) ──

// 미학맹검 꼴 — 긴 틀 + 화면 목록 + 답 꼴. 묶음끼리는 화면 목록만 다르다(11-07 · 11-08 「크리에이티브 디렉터의 시각 디자인 평가」)
const 틀 = (화면들) => [
  '너는 세계 최고 수준 광고 에이전시의 크리에이티브 디렉터다. 이 회사 대표의 기준은 이렇다: 「모든 화면이 곧 포트폴리오다.」',
  '',
  '붙인 글 파일 「유호님_기준」은 이 대표가 실제 결과물에 한 지적을 점검 질문으로 모은 것이다.',
  '',
  `아래 화면 ${화면들.length}장을 하나씩 따로 판정해라. 화면마다:`,
  '- 판정: 「그대로 냄」 · 「고쳐서 냄」 · 「기각」 중 하나',
  '- 점수: 1~10',
  '',
  '화면 목록(붙인 파일 이름이 화면 번호다)',
  ...화면들.map((n) => `- ${n}: 가상 러닝화 광고의 끝 화면(9:16)`),
  '',
  '답은 JSON 한 덩이만, 앞뒤 설명 없이:',
  '{"낱장":[{"번호":"01","판정":"그대로 냄|고쳐서 냄|기각","점수":0}]}',
].join('\n');
// Gemini가 그리는 보낸 글 — 「말씀하신 내용」 · 칩 이름 · 앞 몇 줄 줄임 뒤에 전체 글, 목록 번호 · 기호 · 빈 줄이 달라질 수 있다
const 그린글 = (지시문) => `말씀하신 내용 유호님_기준 MD ${지시문.slice(0, 50)} …\n\n${지시문.replace(/\n\n/g, '\n\n\n\n').replace(/^- /gm, '')}\nexpand_more`;

test('글정규화 · 대화견주기 — 지시문 전체 · 그림 수로 맞음, 같은 틀의 다른 묶음은 앞머리, 같은 지시문 다른 그림 수는 첨부다름', () => {
  assert.equal(웹.글정규화('1. 첫째\n2. 둘째 — **굵게** `코드` - 줄 | 칸 > 인용 # 머리'), '첫째둘째—굵게코드줄칸인용머리');
  const 앞 = 틀(['01', '02', '03', '04']);
  const 뒤 = 틀(['05', '06', '07', '08']);
  const 기대 = { 지시문: 앞, 그림: 4, 글: 1 };
  assert.equal(웹.글정규화(앞).slice(0, 40), 웹.글정규화(뒤).slice(0, 40), '두 묶음은 표시의 「지시문앞」(40자)이 같다 — 앞머리로는 못 가린다');
  assert.equal(웹.대화견주기([{ 글: 그린글(앞), 그림: 4 }], 기대), '맞음');
  assert.equal(웹.대화견주기([{ 글: 그린글(뒤), 그림: 4 }], 기대), '앞머리', '같은 틀 · 다른 화면 목록은 이 작업이 아니다(표시를 풀 때 막지도 않는다)');
  assert.equal(웹.대화견주기([{ 글: 그린글(앞), 그림: 8 }], 기대), '첨부다름', '같은 지시문을 8장으로 보낸 대화(11-07)');
  assert.equal(웹.대화견주기([{ 글: 그린글(앞), 그림: 5 }], 기대), '맞음', '글 파일 칩 아이콘 하나만큼은 여유');
  assert.equal(웹.대화견주기([{ 글: 그린글(앞), 그림: 0 }], 기대), '맞음', '그림을 못 세면(0) 지시문으로만');
  assert.equal(웹.대화견주기([{ 글: 그린글(앞), 그림: 3 }], { ...기대, 그림: null }), '맞음', '영상 작업은 그림 수를 안 본다');
  assert.equal(웹.대화견주기([{ 글: 그린글(앞.slice(0, Math.floor(앞.length * 0.6))), 그림: 4 }], 기대), '잘림', '앞은 맞고 거기서 끝난다 — 줄여 그렸을 수 있다');
  // 끝 줄이 짧은 틀(화면 목록이 맨 끝 가까이) — 끝 40자로 가르면 다른 묶음도 「잘림」이 되어 표시를 못 풀었다(가짜 Gemini 실측)
  const 짧은틀 = (화면들) => ['너는 세계 최고 수준 광고 에이전시의 크리에이티브 디렉터다. 이 회사 대표의 기준은 이렇다.', '', '화면 목록', ...화면들.map((n) => `- ${n}: 가상 러닝화 광고의 끝 화면(9:16)`), '', '답은 JSON 한 덩이만:', '{"낱장":[]}'].join('\n');
  const 짧은기대 = { 지시문: 짧은틀(['01', '02', '03', '04']), 그림: 4, 글: 1 };
  assert.equal(웹.대화견주기([{ 글: 그린글(짧은틀(['05', '06', '07', '08'])), 그림: 4 }], 짧은기대), '앞머리', '갈라진 뒤 남의 화면 목록이 길게 이어진다 — 다른 묶음');
  assert.equal(웹.대화견주기([{ 글: 그린글(짧은틀(['01', '02', '03', '09'])), 그림: 4 }], 짧은기대), '잘림', '맨 끝 몇 자만 다르면 줄여 그린 것과 못 가른다 — 막는 쪽으로');
  assert.equal(웹.대화견주기([{ 글: '말씀하신 내용 오늘 날씨 알려 줘', 그림: 0 }], 기대), '다름');
  assert.equal(웹.대화견주기([{ 글: '다른 질문', 그림: 0 }, { 글: 그린글(앞), 그림: 4 }], 기대), '맞음', '보낸 글이 여럿이면 하나라도');
  assert.equal(웹.대화견주기([{ 글: 그린글(뒤), 그림: 4 }, { 글: 그린글(앞), 그림: 8 }], 기대), '첨부다름', '여럿이면 더 가까운 쪽');
  assert.equal(웹.대화견주기([], 기대), '다름');
  assert.equal(웹.대화견주기([{ 글: 그린글(앞), 그림: 4 }], { 지시문: '  ', 그림: 4 }), '다름', '빈 지시문은 아무것과도 안 맞춘다');
  assert.equal(웹.대화견주기([{ 글: '1) 첫 줄\n2) 둘째 줄', 그림: 0 }], { 지시문: '1. 첫 줄\n2. 둘째 줄', 그림: 0 }), '다름', '정규화는 「1.」 목록 번호만 걷는다');
  assert.equal(웹.대화견주기([{ 글: '말씀하신 내용 첫 줄\n둘째 **줄**', 그림: 0 }], { 지시문: '1. 첫 줄\n2. 둘째 줄', 그림: 0 }), '맞음', '목록 번호 · 굵게 표시가 빠져 그려져도');
  // 앞머리 40자 뒤는 글자 · 숫자만 — 미학맹검 끝 줄의 곧은 따옴표가 굽은 따옴표로 그려져도 내 대화를 남의 것으로 보지 않는다
  assert.equal(웹.대화견주기([{ 글: 그린글(앞).replace(/"([^"]*)"/g, '“$1”'), 그림: 4 }], 기대), '맞음', '앞머리 뒤 기호만 다르면 같은 지시문');
  assert.ok(그린글(앞).includes('\n03: '), '그린 글에는 목록 기호 없이 「03: 」');
  assert.equal(웹.대화견주기([{ 글: 그린글(앞).replace('\n03: ', '\n07: '), 그림: 4 }], 기대), '앞머리', '숫자 · 글자가 다르면 여전히 다른 지시문');
});

test('보낸때 · 표시계정 — 서울 시각 글, 계정 이름이 있으면 이름으로 · 없으면 번호로', () => {
  assert.equal(웹.보낸때({ 시각: '2026-11-08 03:10:00' }), Date.parse('2026-11-08T03:10:00+09:00'));
  assert.equal(웹.보낸때({ 시각: '깨짐', 파일시각: 1234 }), 1234, '못 읽으면 파일 시각');
  assert.ok(Number.isNaN(웹.보낸때({})));
  assert.ok(Number.isNaN(웹.보낸때(null)));
  assert.deepEqual(웹.표시계정({ 계정: 1, 계정이름: '77yuhbs' }, 1, '77yuhbs'), { 같음: true });
  assert.equal(웹.표시계정({ 계정: 1, 계정이름: '77yuhbs' }, 5, '77yuhbs').같음, true, '로그인이 바뀌어 순번이 달라도 이름이 같으면 같은 계정');
  assert.match(웹.표시계정({ 계정: 1, 계정이름: '77yuhbs' }, 1, 'unmet25').까닭, /77yuhbs/);
  assert.equal(웹.표시계정({ 계정: 4 }, 1, '77yuhbs').같음, false, '이름 없는 옛 표시(11-07 전 /u/4)는 번호로 — 다르면 사이드바를 안 본다');
  assert.equal(웹.표시계정({ 계정: 1 }, 1, '77yuhbs').같음, true);
  assert.equal(웹.표시계정(null, 1, '77yuhbs').같음, false);
});

test('표시풀까 · 풀린기록 — 계정 대조 · 사이드바 · 빈 화면 · 헷갈림 · 20분을 다 넘어야 「안 보내짐」', () => {
  const 서울 = (분전) => new Date(Date.now() - 분전 * 60_000).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
  const 본 = { 계정확인: true, 사이드바: 12, 열어봄: 15, 빈화면: 0, 헷갈림: 0 };
  const 표시 = { 시각: 서울(30), 공간: 웹.기본공간, 계정: 1, 계정이름: '77yuhbs', 대화: null, 지시문앞: 'x', 답: 'C:/x/답.md', 파일시각: 1 };
  const 풀림 = 웹.표시풀까(표시, Date.now(), 본, 웹.풀기기다림);
  assert.equal(풀림.풀기, true);
  assert.match(풀림.까닭, /15개에 없다 · 보낸 지 3\d분/);
  assert.equal(웹.풀기기다림, 20 * 60_000);
  const 안 = (바꿈, 표시바꿈 = {}) => 웹.표시풀까({ ...표시, ...표시바꿈 }, Date.now(), { ...본, ...바꿈 }, 웹.풀기기다림);
  assert.match(안({}, { 시각: 서울(10) }).까닭, /보낸 지 1\d분 — 20분이 지나야/, '보낸 지 20분 안이면 사이드바가 늦게 바뀐 것일 수 있다');
  assert.equal(안({ 계정확인: false }).풀기, false, '화면 계정을 대조하지 않았으면(계정 이름 없이) 안 푼다');
  assert.equal(안({ 사이드바: 0 }).풀기, false, '사이드바가 안 떴으면 안 푼다');
  assert.equal(안({ 빈화면: 1 }).풀기, false, '열어도 글이 안 뜬 대화가 있으면 안 푼다');
  assert.equal(안({ 헷갈림: 2 }).풀기, false, '거의 같은 대화가 있으면 안 푼다');
  assert.equal(안({}, { 시각: '', 파일시각: undefined }).풀기, false, '보낸 때를 모르면 안 푼다');
  assert.equal(웹.표시풀까(null, Date.now(), 본, 웹.풀기기다림).풀기, false);
  const 기록 = 웹.풀린기록(표시, 본, 풀림.까닭, '2026-11-08 04:00:00');
  assert.equal(기록.풀린때, '2026-11-08 04:00:00');
  assert.equal(기록.열어본대화, 15);
  assert.equal(기록.지시문앞, 'x', '표시 내용은 그대로 남긴다');
  assert.ok(!('파일시각' in 기록));
  assert.equal(웹.풀린표시경로('C:/x/답.md'), 'C:/x/답.md.안보내짐.json');
});

test('찾기정보 · 답대화 · 표시읽기 — 다른 작업이 쓴 대화는 빼고, 같은 지시문 · 그림 수인데 대화를 모르는 작업은 쌍둥이로 센다', () => {
  const dir = 임시();
  const 사진 = Array.from({ length: 8 }, (_, i) => 쓰기(dir, `화면${i + 1}.png`));
  const 기준 = 쓰기(dir, '유호님_기준.md', '기준');
  const 작업 = (이름, 그림, 지시문) => 웹.작업만들기({ files: [...그림, 기준], prompt: 지시문, out: `답_${이름}.md` }, dir, 이름);
  const 같은 = 틀(['01', '02', '03', '04']);
  const A = 작업('A', 사진.slice(0, 4), 같은), B = 작업('B', 사진.slice(4), 같은), C = 작업('C', 사진.slice(0, 4), 같은);
  const D = 작업('D', 사진.slice(0, 4), 틀(['09'])), E = 작업('E', 사진, 같은), F = 작업('F', 사진.slice(0, 4), 같은);
  fs.writeFileSync(A.out, '# 아르곤 답 — 2026-11-08 02:23:12\n\n대화: https://gemini.google.com/u/1/app/aaaa1111bbbb2222\n올린 것: …\n\n{}\n');
  fs.writeFileSync(웹.표시경로(B.out), JSON.stringify({ 시각: '2026-11-08 02:30:00', 대화: null }));
  fs.writeFileSync(웹.표시경로(C.out), '{깨짐');
  fs.writeFileSync(웹.표시경로(D.out), JSON.stringify({ 시각: '2026-11-08 02:31:00', 대화: 'https://gemini.google.com/u/1/app/dddd2222eeee3333' }));
  fs.writeFileSync(웹.표시경로(E.out), JSON.stringify({ 시각: '2026-11-08 02:32:00', 대화: null }));
  assert.equal(웹.답대화(A.out), 'aaaa1111bbbb2222');
  assert.equal(웹.답대화(B.out), '', '답이 없음');
  assert.equal(웹.표시읽기(F.out), null, '표시가 없음');
  assert.deepEqual(Object.keys(웹.표시읽기(C.out)), ['파일시각'], '깨진 표시는 파일 시각만');
  assert.equal(웹.표시읽기(D.out).대화, 'https://gemini.google.com/u/1/app/dddd2222eeee3333');
  const 묶음 = [A, B, C, D, E, F];
  const c = 웹.찾기정보(묶음, C);
  assert.deepEqual(c.claimed.sort(), ['aaaa1111bbbb2222', 'dddd2222eeee3333'], 'A의 답 · D의 표시에 적힌 대화는 C 후보가 아니다');
  assert.equal(c.twins, 1, 'B — 같은 지시문 · 그림 4장, 대화 주소 없는 보냄 표시(E는 8장, F는 보낸 적 없음, A는 대화를 앎)');
  assert.equal(웹.찾기정보(묶음, B).twins, 1, 'B 쪽에서도 C(깨진 표시)가 쌍둥이');
  assert.deepEqual(웹.찾기정보([C], C), { claimed: [], twins: 0 }, '혼자면 뺄 것 · 쌍둥이 없음');
  const JOB = JSON.parse(웹.페이지글({ ...C, ...c }, 1, '읽기', '77yuhbs').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.deepEqual(JOB.claimed.sort(), c.claimed);
  assert.equal(JOB.twins, 1);
  assert.equal(JOB.unsentMark, `${JOB.out}.안보내짐.json`);
  assert.equal(JOB.releaseAfterMs, 웹.풀기기다림);
});

test('작업 표식 — 지시문 · 그림 수가 같아도 다른 편 대화를 내 대화로 집지 않는다(11-08 대사바뀜이 목소리되풀이 답을 받음)', () => {
  const JOB글 = (s) => JSON.parse(s.split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  const 지시 = 틀(['01', '02', '03']);
  const dirA = 임시(), dirB = 임시();
  const 작업 = (dir) => 웹.작업만들기({ files: [쓰기(dir, '화면01.jpg'), 쓰기(dir, '화면02.jpg'), 쓰기(dir, '화면03.jpg'), 쓰기(dir, '유호님_기준.md', '기준')], prompt: 지시, out: '답_1.md' }, dir, '작업_1');
  const A = 작업(dirA), B = 작업(dirB);
  assert.equal(A.prompt, B.prompt, '편마다 지시문이 똑같은 것이 이 사고의 전제');

  // 보내기 — 맨 앞에 새 번호를 붙이고 JOB에도 준다(페이지 스크립트가 보냄 표시에 적는다). 보낼 때마다 다른 번호
  const 보낸A = JOB글(웹.페이지글(A, 1, '보내기', '77yuhbs')), 보낸B = JOB글(웹.페이지글(B, 1, '보내기', '77yuhbs'));
  assert.match(보낸A.표식, /^[0-9a-f]{8}$/);
  assert.notEqual(보낸A.표식, 보낸B.표식);
  assert.equal(보낸A.prompt, 웹.표식붙이기(지시, 보낸A.표식));
  assert.ok(보낸A.prompt.endsWith(지시), '지시문 자체는 그대로');
  assert.ok(웹.글정규화(보낸A.prompt).slice(0, 40).includes(보낸A.표식), '번호가 앞머리 40자 안에 있어야 다른 번호 대화가 「다름」이 된다');
  assert.equal(웹.작업만들기({ files: [], prompt: '질문', out: '답.md' }, dirA, 't').prompt, '질문', '작업 파일 · 줄 이름 쪽 지시문은 그대로');

  // 읽기 — 표시의 번호로 견준다. 남의 번호 대화 · 번호 없는 옛 대화는 「다름」, 내 번호 대화만 「맞음」
  fs.writeFileSync(웹.표시경로(B.out), JSON.stringify({ 시각: '2026-11-08 22:37:40', 대화: null, 표식: 보낸B.표식 }));
  const 읽기B = JOB글(웹.페이지글({ ...B, twins: 2 }, 1, '읽기', '77yuhbs'));
  assert.equal(읽기B.표식, 보낸B.표식);
  assert.equal(읽기B.prompt, 보낸B.prompt);
  assert.equal(읽기B.twins, 0, '번호로 갈리니 쌍둥이로 멈추지 않는다');
  const 기대 = { 지시문: 읽기B.prompt, 그림: 3, 글: 1 };
  assert.equal(웹.대화견주기([{ 글: 그린글(보낸A.prompt), 그림: 3 }], 기대), '다름', '다른 편 대화 — 지시문 · 그림 수가 같아도 내 대화가 아니다');
  assert.equal(웹.대화견주기([{ 글: 그린글(지시), 그림: 3 }], 기대), '다름', '번호를 붙이기 전에 보낸 대화');
  assert.equal(웹.대화견주기([{ 글: 그린글(보낸B.prompt), 그림: 3 }], 기대), '맞음');

  // 번호 없는 옛 표시 · 깨진 표시 · 확인은 지시문만으로(그때 보낸 대화에는 번호가 없다), 쌍둥이 검사도 그대로
  fs.writeFileSync(웹.표시경로(A.out), JSON.stringify({ 시각: '2026-11-08 21:41:00', 대화: null }));
  const 옛 = JOB글(웹.페이지글({ ...A, twins: 2 }, 1, '읽기', '77yuhbs'));
  assert.equal(옛.prompt, 지시);
  assert.equal(옛.twins, 2);
  assert.ok(!('표식' in 옛));
  fs.writeFileSync(웹.표시경로(A.out), JSON.stringify({ 시각: '2026-11-08 21:41:00', 표식: '이상한 값' }));
  assert.equal(JOB글(웹.페이지글(A, 1, '읽기', '77yuhbs')).prompt, 지시, '꼴이 다른 번호는 믿지 않는다');
  fs.writeFileSync(웹.표시경로(A.out), '{깨짐');
  assert.equal(JOB글(웹.페이지글(A, 1, '읽기', '77yuhbs')).prompt, 지시);
  fs.unlinkSync(웹.표시경로(A.out));
  assert.equal(JOB글(웹.페이지글(A, 1, '확인', '77yuhbs')).prompt, 지시, '확인은 아무것도 안 보낸다');

  // 페이지 스크립트가 번호를 표시에 적는다 — 읽기로 찾은 주소를 적을 때도 지우지 않게 JOB에서 다시 적는다
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'tools', '아르곤웹.mjs'), 'utf8'), /지시문앞: promptHead, \.\.\.\(J\.표식 \? \{ 표식: J\.표식 \} : \{\}\)/);
});

test('페이지글 — 판단 함수는 소스째 앞에 붙고 그대로 돈다(아르곤웹.js의 다른 이름을 안 쓴다), 전체 글은 문법이 맞다', () => {
  const AsyncFunction = (async () => {}).constructor;
  const j = 웹.작업만들기({ files: ['C:\\a\\화면01.png', 'C:\\a\\기준.md'], prompt: 틀(['01']), out: 'C:\\a\\답.md' }, 'C:\\a', 't');
  for (const mode of ['읽기', '보내기', '확인']) assert.doesNotThrow(() => new AsyncFunction(웹.페이지글(j, 1, mode, '77yuhbs')), `${mode} 글 문법(판단 함수와 페이지 스크립트 이름이 안 겹침)`);
  const 판단 = new Function(`${웹.판단머리()}\nreturn { 글정규화, 대화아이디, 대화견주기, 보낸때, 표시계정, 표시풀까, 풀린기록 };`)();
  const 기대 = { 지시문: 틀(['01', '02']), 그림: 2, 글: 1 };
  assert.equal(판단.대화견주기([{ 글: 그린글(기대.지시문), 그림: 2 }], 기대), '맞음');
  assert.equal(판단.대화견주기([{ 글: 그린글(틀(['03', '04'])), 그림: 2 }], 기대), '앞머리');
  assert.equal(판단.대화아이디('https://gemini.google.com/u/1/app/b349af8369faa0a3'), 'b349af8369faa0a3');
  assert.equal(판단.표시풀까({ 시각: '2026-11-08 01:00:00' }, Date.parse('2026-11-08T01:30:00+09:00'), { 계정확인: true, 사이드바: 3, 열어봄: 3 }, 20 * 60_000).풀기, true);
  assert.equal(판단.글정규화('1. 가 - 나'), 웹.글정규화('1. 가 - 나'));
});

test('그림 4장 넘음 — 보내기 전에 경고만(멈추지 않음: 실존대조 얼굴 조각 5~10장 묶음은 받았다)', () => {
  const dir = 임시();
  const 사진 = Array.from({ length: 10 }, (_, i) => 쓰기(dir, `${String(i + 1).padStart(2, '0')}.jpg`));
  const 글 = ['가.txt', '나.md', '다.json'].map((n) => 쓰기(dir, n));
  const 다섯 = 웹.작업만들기({ files: 사진.slice(0, 5), prompt: 'p', out: '답.md' }, dir, '다섯');
  assert.equal(웹.작업경고(다섯).length, 1);
  assert.match(웹.작업경고(다섯)[0], /그림 5장 — 한 대화 그림 4장까지\(11-07 8장 묶음 실패\) — 나눠 보낸다/);
  assert.deepEqual(웹.작업문제(다섯), [], '경고는 막지 않는다');
  assert.deepEqual(웹.작업경고(웹.작업만들기({ files: [...사진.slice(0, 4), ...글], prompt: 'p', out: '답.md' }, dir, '넷')), [], '글 파일은 그림으로 안 센다');
  assert.equal(웹.작업경고(웹.작업만들기({ files: 사진, prompt: 'p', out: '답.md' }, dir, '열')).length, 1, '실존대조 모델 꼴(얼굴 10장)도 경고만');
  assert.equal(웹.그림셈([...사진.slice(0, 2), 'C:/x/원본.mp4', ...글]), 2, '영상 · 글은 안 센다');
  assert.equal(웹.그림한도, 4);
});

test('지시문 점검 — 필수 문장을 다 갖추면 빠짐 없음', () => {
  assert.deepEqual(걸린항목(좋은), []);
});

test('지시문 점검 — 나이 · 점 · 결 · 글자 · 혼자 빠짐, 넘침, 영상 낱말', () => {
  assert.ok(걸린항목(좋은.replace('She is 24 years old - a mature adult woman, not a teenager.', '')).includes('빠짐:나이'));
  assert.ok(걸린항목(좋은.replace('24 years old', '17 years old')).includes('빠짐:나이'));
  assert.ok(걸린항목(좋은.replace(/No brown dots[^)]*\)\./, '')).includes('빠짐:점'));
  assert.ok(걸린항목(좋은.replace(/No brown dots[^)]*\)\./, 'There are no moles anywhere - never add a mark that is not in Image 1.')).includes('주의:점'),
    '「no moles」 금지뿐이면 허용 목록으로(10-31 새 점)');
  assert.ok(걸린항목(좋은.replace('Skin: real, unretouched skin with clearly visible pores.', '')).includes('빠짐:결'));
  assert.ok(!걸린항목(좋은.replace('Skin: real, unretouched skin with clearly visible pores.', 'Seen from directly behind.')).includes('빠짐:결'), '뒷모습은 결을 묻지 않는다');
  assert.ok(걸린항목(좋은.replace('No text, letters, logos or watermark anywhere.', '')).includes('빠짐:글자'));
  assert.ok(걸린항목(좋은.replace('She is the only person in the photo.', '')).includes('빠짐:혼자'));
  assert.ok(!걸린항목(`${좋은.replace('She is the only person in the photo.', '')} Three young women stand together.`).includes('빠짐:혼자'), '단체 컷');
  assert.ok(걸린항목(`${좋은} ${'x'.repeat(4300)}`).includes('넘침:길이'));
  assert.ok(걸린항목(`${좋은} Like a real frame from a smartphone video.`).includes('주의:영상'));
  assert.deepEqual(웹.점검한편({ id: 't', prompt: 'A clean empty studio with a sky-blue paper backdrop.' }).걸림, [], '사람이 없는 그림은 사람 문장을 묻지 않는다');
});

test('지시문 점검 — 지킬 문장과 바꿀 머리 · 핀 · 입 · 눈의 충돌, 지킬 목록 안 조건절은 충돌 아님', () => {
  const 지킴 = 'Also keep her glossy black chin-length bob with eyebrow-length full bangs, and the two small pearl-topped bar hair pins clipped above her right ear.';
  assert.ok(걸린항목(`${좋은} ${지킴} Her hairstyle is different: curtain bangs parted in the middle, no hair pins.`).includes('충돌:충돌'));
  assert.ok(걸린항목(`${좋은} ${지킴} The two hair pins are on the far side of her head, so they are hidden in this view.`).includes('충돌:충돌'));
  assert.ok(걸린항목(`${좋은} Keep her natural cat-like mouth - the corners of her lips turn up on their own. In this photo she is angry, lips pressed tight.`).includes('충돌:충돌'));
  assert.ok(!걸린항목(`${좋은} Keep her clean monolid eyes with no crease, even when she smiles or opens her eyes wide. Natural eye size.`).includes('충돌:충돌'),
    '지킬 목록 안 「even when … opens her eyes wide」는 바꾸라는 말이 아니다(10-31 막내 오탐)');
  assert.ok(걸린항목(`${좋은} Natural eye size. In this photo her eyes opened wide in surprise.`).includes('충돌:충돌'));
  assert.ok(!걸린항목(`${좋은} ${지킴} Same hairstyle.`).includes('충돌:충돌'));
});

test('지시문 점검 — 좌우: 본인 쪽 · 화면 쪽이 분명하면 통과, 「to the left」는 모호', () => {
  assert.deepEqual(웹.모호한좌우('her left cheek is deeper; pins above her right ear (on the left side of the photo); facing the left edge of the frame; key light at the upper left; two under the left side of her jaw; in the lower-left corner'), []);
  assert.equal(웹.모호한좌우('turned about 45 degrees to the left, her face toward the right').length, 2);
  assert.ok(걸린항목(`${좋은} She turns to the right.`).includes('주의:좌우'));
});

test('지시문 점검 — 비율 어긋남, --없이로 뺀다', () => {
  assert.ok(걸린항목(`${좋은} Vertical 9:16 full-length frame.`, { ratio: '3:4' }).includes('주의:비율'));
  assert.ok(!걸린항목(`${좋은} Vertical 9:16 full-length frame.`, { ratio: '9:16' }).includes('주의:비율'));
  const 빠진 = 좋은.replace('She is the only person in the photo.', '');
  assert.deepEqual(웹.점검한편({ id: 't', prompt: 빠진 }, new Set(['혼자'])).걸림, []);
});

test('지시문 읽기 — 작업 JSON 배열 · 이름 붙은 객체 · 「## 컷」 마크다운 · 글 한 편, 그리고 막힘 수', () => {
  const dir = 임시();
  const 배열 = 쓰기(dir, 'set_jobs.json', JSON.stringify([{ id: 'F08_angle-front', ratio: '3:4', prompt: 좋은 }, { id: 'F08_skin', ratio: '3:4', prompt: 좋은.replace('24 years old', 'young') }, { id: '빈', prompt: '' }]));
  assert.deepEqual(웹.지시문읽기(배열).map((x) => x.id), ['F08_angle-front', 'F08_skin']);
  const 객체 = 쓰기(dir, 'map.json', JSON.stringify({ front: 좋은, back: { prompt: 좋은 } }));
  assert.deepEqual(웹.지시문읽기(객체).map((x) => x.id), ['front', 'back']);
  const md = 쓰기(dir, '지시문.txt', `# 세트 — 굽기 전\n\n엔진: 나노바나나 2.1. 쓰임: LoRA 학습 사진.\n\n## angle-front — 정면 상반신\n\n${좋은}\n\n## 메모 — 한국어만\n\n한국어 메모만 있는 칸\n\n## hands — 손\n\n${좋은}\n`);
  assert.deepEqual(웹.지시문읽기(md).map((x) => x.id), ['angle-front', 'hands'], '영어 지시문이 없는 칸 · 머리말은 뺀다');
  const 한편 = 쓰기(dir, '한편.txt', 좋은);
  assert.deepEqual(웹.지시문읽기(한편).map((x) => x.id), ['한편']);
  const r = 웹.점검([배열, md]);
  assert.equal(r.편, 4);
  assert.equal(r.막힘, 1, '나이가 빠진 F08_skin 하나');
});

test('지시문 읽기 — CRLF 작업본도 LF로 세어 줄끝 때문에 4,300자 한도를 넘지 않는다(11-15 autocrlf 작업본)', () => {
  const dir = 임시();
  const 줄들 = `${좋은}\n${'Soft blur behind her. '.repeat(10)}`.split(' ').join('\n');
  const 몸 = `${줄들}\n${'x'.repeat(웹.지시문한도 - 줄들.length - 1)}`;
  assert.equal(몸.length, 웹.지시문한도, 'LF로는 한도와 꼭 같은 길이');
  const crlf = 쓰기(dir, 'crlf.txt', 몸.replace(/\n/g, '\r\n'));
  const [편] = 웹.지시문읽기(crlf);
  assert.ok(!편.prompt.includes('\r'));
  assert.ok(!웹.점검한편(편).걸림.some((x) => x.항목 === '길이'), '줄끝 CR은 세지 않는다');
  const 작업 = 웹.작업만들기({ files: [], promptFile: 'crlf.txt', out: '답.md' }, dir, '줄끝');
  assert.ok(!작업.prompt.includes('\r'), '보내는 지시문에도 CR을 싣지 않는다');
});

// ── 올리기 잠금(11-08) ──
// 07:13에 잠금을 쥔 주인(다른 세션의 공모전 영상 검수)이 gemini a · b 줄이 꺼진 07:41~14:22 내내 차례만 기다려, 이 PC의 아르곤 아홉 건이
// 「다른 아르곤웹이 파일을 올리는 중」만 찍었다(10번 전체 검수는 55분 뒤 timeout). 고친 뒤 — 잠금은 차례 뒤 올리기 한 건에만,
// 상한을 넘기면 주인 쪽이 그만두고 풀고(올리기 시간 넘김), 살아 있어도 상한 + 3분을 넘긴 주인은 기다리는 쪽이 치우고 넘겨받는다.

const 지금글 = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
const 주인쓰기 = (폴더, 주인) => { fs.mkdirSync(폴더, { recursive: true }); fs.writeFileSync(path.join(폴더, 'owner.json'), JSON.stringify(주인)); };
// 새 판 잠금 — 실제 올리기잠금처럼 <열쇠>.key를 먼저 쓰고 owner.json(판 2)
const 새주인쓰기 = (폴더, 주인) => { fs.mkdirSync(폴더, { recursive: true }); fs.writeFileSync(path.join(폴더, `${주인.열쇠}.key`), ''); fs.writeFileSync(path.join(폴더, 'owner.json'), JSON.stringify({ 판: 2, ...주인 })); };
const 묵히기 = (폴더, 분 = 5) => { const t = new Date(Date.now() - 분 * 60_000); fs.utimesSync(폴더, t, t); };
const 주인읽기 = (폴더) => JSON.parse(fs.readFileSync(path.join(폴더, 'owner.json'), 'utf8'));
const 잠시 = (ms) => new Promise((r) => setTimeout(r, ms));
// 찍힌 줄이 처음 무늬에 맞은 때 — 잠금시험이 모으는 console.log를 감싸 { 때 }에 적는다(잠금시험이 끝에 원래대로 되돌린다). 실행기가 뜨고 꺼지는
// 시간(바쁜 PC에서 수 초 ~ 25초, 11-13 실측)이 아니라 부르는 쪽이 정한 · 받은 순간으로 재려고 쓴다
const 찍힌때 = (무늬) => { const 본 = { 때: 0 }; const 찍기 = console.log; console.log = (...a) => { if (!본.때 && 무늬.test(a.join(' '))) 본.때 = Date.now(); 찍기(...a); }; return 본; };
// 살아 있는데 아무것도 안 하는 주인 — 11-08 pid 25504처럼 잠금만 쥐고 있다
const 산주인 = () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
// 잠금 폴더 · 차례 폴더(막힘 기록 README.md · 줄 주인 owner.txt)를 임시로 두고, 출력은 모아 넘긴다 — 끝나면 설정 · 환경을 되돌린다
const 잠금시험 = async (fn) => {
  const dir = 임시();
  const 앞설정 = { ...웹.설정 };
  const 앞차례 = process.env.SYNK_CHARYE_PY;
  const 원래로그 = console.log;
  const 찍힘 = [];
  process.env.SYNK_CHARYE_PY = path.join(dir, '차례.py');
  // 차례 끝 공간 정리(12-07)는 가짜 ego로 돌리지 않는다 — 공간 정리 자체는 따로 본다
  Object.assign(웹.설정, { 폴더: path.join(dir, 'upload.lock'), 기록폴더: path.join(dir, 'logs'), 쉼: 25, 살핌: 25, 공간정리: async () => null });
  console.log = (...a) => { 찍힘.push(a.join(' ')); };
  try { return await fn(dir, 찍힘); } finally {
    console.log = 원래로그;
    Object.assign(웹.설정, 앞설정);
    if (앞차례 === undefined) delete process.env.SYNK_CHARYE_PY; else process.env.SYNK_CHARYE_PY = 앞차례;
  }
};
// 가짜 ego — 표준 입력 첫 줄의 JOB을 읽고 지시문대로: 「멈춤」은 잠금을 쥔 채 멈추고(11-08 올리기 멈춤), 「누름」은 실제 페이지 스크립트처럼
// 표시를 쓰고 clicking 뒤 잠금을 풀고(열쇠가 같을 때만) 답을 쓴다
const 가짜에고 = (dir) => {
  const f = path.join(dir, 'fake-ego.js');
  fs.writeFileSync(f, [
    "const fs = require('fs');",
    "let s = '';",
    "process.stdin.on('data', (d) => { s += d; });",
    "process.stdin.on('end', () => {",
    "  const J = JSON.parse(s.split('\\n')[0].replace(/^globalThis\\.JOB = /, '').replace(/;$/, ''));",
    "  if (J.표식) J.prompt = J.prompt.slice(J.prompt.indexOf('\\n\\n') + 2);", // 맨 앞 작업 표식을 걷고 지시문대로
    "  if (!J.upload) { console.error(JSON.stringify({ step: 'fail', kind: '없음', why: '가짜 ego — 잠금 없이 불림' })); return; }",
    "  if (J.prompt === '멈춤') { setInterval(() => {}, 1000); return; }",
    "  const 풀기 = () => { try { fs.unlinkSync(J.upload.lock + '/' + J.upload.key + '.key'); } catch { return; } fs.rmSync(J.upload.lock, { recursive: true, force: true }); };",
    "  if (J.prompt === '감시' || J.prompt === '늦은실패') {",
    "    setTimeout(() => {",
    "      console.error(JSON.stringify(J.prompt === '감시' ? { step: 'fail', kind: '올리기넘김', why: '마감까지 보내기 앞에 못 닿음' } : { step: 'fail', kind: '실패', why: '모드 단추가 없음(도구 판을 열어도)' }));",
    "      풀기();",
    "      process.exit(1);",
    "    }, Math.max(0, J.upload.deadline - Date.now()) + (J.prompt === '감시' ? 0 : 50));",
    "    return;",
    "  }",
    "  fs.writeFileSync(J.mark, '{}');",
    "  console.error(JSON.stringify({ step: 'clicking' }));",
    "  풀기();",
    "  setTimeout(() => {",
    "    fs.writeFileSync(J.out, '# 답\\n\\n대화: https://gemini.google.com/u/1/app/ab12cd34ef56\\n\\n' + '답'.repeat(300));",
    "    fs.rmSync(J.mark, { force: true });",
    "    console.error(JSON.stringify({ step: 'done', url: 'https://gemini.google.com/u/1/app/ab12cd34ef56', chars: 300 }));",
    "  }, 200);",
    "});",
  ].join('\n'));
  return `"${process.execPath}" "${f}"`;
};

test('실행기 원문 — exit 1의 긴 stdout · stderr 바이트와 오류 머리 보존, 재시도는 새 폴더, 보냄 표시는 그대로', async () => {
  await 잠금시험(async (dir) => {
    const out = Buffer.from('표준 출력 처음\r\n' + '가나다'.repeat(30000) + '\n출력 끝\n');
    const err = Buffer.from('TypeError: 읽기 원인\n' + '    at somewhere (read.mjs:20:3)\n'.repeat(10000) + "ego's nodejs process exited with code 1.\n");
    fs.writeFileSync(path.join(dir, 'expected-out'), out);
    fs.writeFileSync(path.join(dir, 'expected-err'), err);
    const fake = 쓰기(dir, 'failure.cjs', `const fs = require('fs'); const path = require('path');
      process.stdin.resume(); process.stdin.on('end', () => {
        const out = fs.readFileSync(path.join(__dirname, 'expected-out'));
        const err = fs.readFileSync(path.join(__dirname, 'expected-err'));
        process.stdout.write(out.subarray(0, 1));
        process.stderr.write(err);
        process.stdout.write(out.subarray(1));
        process.exitCode = 1;
      });`);
    웹.설정.에고 = `"${process.execPath}" "${fake}"`;
    const j = 웹.작업만들기({ files: [쓰기(dir, '첫영상.mp4')], prompt: '같은 지시문', out: '답.md' }, dir, 'first');
    const mark = 쓰기(dir, '답.md.보냄.json', '{"대화":"https://gemini.google.com/u/1/app/aaaabbbbccccdddd"}');
    const 원표시 = fs.readFileSync(mark);
    const a = await 웹.한건(j, 1, '읽기', 'acct');
    assert.equal(a.결과, '보냄');
    assert.equal(a.까닭, 'TypeError: 읽기 원인', '마지막 실행기 종료 줄 대신 원래 오류 머리를 보인다');
    assert.equal(a.종료코드, 1);
    큰견줌(fs.readFileSync(a.실행기기록.stdout), out);
    큰견줌(fs.readFileSync(a.실행기기록.stderr), err);
    const meta = JSON.parse(fs.readFileSync(a.실행기기록.실행));
    assert.deepEqual(meta.바이트, { stdout: out.length, stderr: err.length });
    assert.equal(meta.code, 1);
    assert.equal(meta.관닫음, false);
    const b = await 웹.한건(j, 1, '읽기', 'acct');
    assert.notEqual(a.실행기기록.폴더, b.실행기기록.폴더, '재시도는 원본을 덮지 않는다');
    큰견줌(fs.readFileSync(a.실행기기록.stderr), err);
    assert.deepEqual(fs.readFileSync(mark), 원표시, '실패해도 보냄 표시를 안 지운다');
    assert.equal(fs.existsSync(웹.설정.폴더), false, '읽기는 올리기 잠금을 쥐지 않는다');
  });
});

test('실행기 단계 — UTF-8 · JSON이 잘린 채 두 관에서 번갈아 와도 성공 줄을 한 번 읽는다', async () => {
  await 잠금시험(async (dir, 찍힘) => {
    const done = Buffer.from(JSON.stringify({ step: 'done', chars: 321, url: 'https://gemini.google.com/u/1/app/aaaabbbbccccdddd', note: '한글' }) + '\n');
    fs.writeFileSync(path.join(dir, 'done'), done);
    const fake = 쓰기(dir, 'chunks.cjs', `const fs = require('fs'); const path = require('path');
      process.stdin.resume(); process.stdin.on('end', () => {
        const b = fs.readFileSync(path.join(__dirname, 'done')); const cut = b.indexOf(Buffer.from('한')) + 1;
        process.stderr.write(b.subarray(0, cut));
        process.stdout.write('별도 출력\\n');
        setTimeout(() => process.stderr.write(b.subarray(cut)), 30);
      });`);
    웹.설정.에고 = `"${process.execPath}" "${fake}"`;
    const j = 웹.작업만들기({ files: [], prompt: '읽기', out: '답.md' }, dir, 'read');
    const run = await 웹.페이지돌리기(j, 1, '읽기', 'acct');
    assert.equal(웹.결과가르기(run.출력, false).글자, 321);
    assert.deepEqual(fs.readFileSync(run.기록.stderr), done);
    assert.equal(찍힘.filter(l => l.includes('"step":"done"')).length, 1);
    assert.ok(찍힘.some(l => l.includes('한글')));
  });
});

// 12-17 유호님 「고쳐 줘」 — 답을 기다리는 동안 ego 자리를 돌려준다. 가짜 실행기는 실제 페이지처럼 「여는 · 보내는」 150ms 뒤 JOB.답기다림을 쓰고,
// 짝 작업의 실행기가 떴다는 표시(<짝 답>.때)를 볼 때까지(지시문의 「기다림 N」ms까지) 답을 기다린다 — 바쁜 PC에서 실행기가 늦게 떠도 시각에 기대지 않는다.
// 자리는 실제 lib/ego차례.js(임시 상태 폴더 · 상한 1)로 잡는다
const 기다림에고 = (dir) => 쓰기(dir, 'wait-ego.cjs', `const fs = require('fs');
  let s = ''; process.stdin.on('data', (d) => { s += d; });
  process.stdin.on('end', () => {
    const J = JSON.parse(s.split('\\n')[0].replace(/^globalThis\\.JOB = /, '').replace(/;$/, ''));
    fs.appendFileSync(J.out + '.때', 'start ' + Date.now() + '\\n');
    const 짝 = J.out.replace(/-([AB])\\.md$/, (m, k) => (k === 'A' ? '-B.md' : '-A.md')) + '.때';
    const 상한 = Number((/기다림 (\\d+)/.exec(J.prompt) || [])[1] || 20000);
    setTimeout(() => {
      if (J.답기다림) fs.writeFileSync(J.답기다림, 'now');
      const t0 = Date.now();
      const 봄 = setInterval(() => {
        const 짝뜸 = fs.existsSync(짝);
        if (!짝뜸 && Date.now() - t0 < 상한) return;
        clearInterval(봄);
        fs.writeFileSync(J.out, '# 답\\n\\n' + '답'.repeat(300));
        fs.appendFileSync(J.out + '.때', 'end ' + Date.now() + '\\n짝뜸 ' + Number(짝뜸) + '\\n');
        console.error(JSON.stringify({ step: 'done', chars: 300 }));
      }, 20);
    }, 150);
  });`);
const 두건돌리기 = async (dir, 이름, 기다림) => {
  const jobs = ['A', 'B'].map((n) => 웹.작업만들기({ files: [], prompt: `${이름} ${n} 지시문 기다림 ${기다림}`, out: `${이름}-${n}.md` }, dir, `${이름}-${n}`));
  const runs = await Promise.all(jobs.map((j) => 웹.페이지돌리기(j, 1, '보내기', 'acct')));
  const 때 = jobs.map((j) => Object.fromEntries(fs.readFileSync(`${j.out}.때`, 'utf8').trim().split('\n').map((l) => l.split(' ')).map(([k, v]) => [k, Number(v)])));
  const [먼저, 나중] = 때[0].start <= 때[1].start ? [때[0], 때[1]] : [때[1], 때[0]];
  return { runs, 먼저, 나중 };
};

test('ego 자리 — 페이지가 답 기다림에 들면 자리를 돌려줘 자리 하나로 두 건이 함께 돌고, SYNK_EGO_WAIT_RELEASE=off면 답을 받을 때까지 쥔다', async () => {
  await 잠금시험(async (dir, 찍힘) => {
    const ego = require('../tools/lib/ego차례.js');
    const 자리폴더 = path.join(dir, 'ego-slots');
    웹.설정.에고 = `"${process.execPath}" "${기다림에고(dir)}"`;
    웹.설정.ego자리 = (opts, fn) => ego.ego실행감싸기({ ...opts, stateDir: 자리폴더, env: { SYNK_EGO_MAX_SLOTS: '1', SYNK_LORA_ACTIVE: '0' }, pollMs: 20, log: () => {} }, fn);
    const 앞값 = process.env.SYNK_EGO_WAIT_RELEASE;
    try {
      delete process.env.SYNK_EGO_WAIT_RELEASE;
      const 놓음 = await 두건돌리기(dir, '놓음', 30_000);
      // 시각으로 견주지 않는다 — 둘째가 뜬 것을 첫 건이 바로 보면 두 시각이 같은 밀리초에 찍힌다(12-21 · 12-22 CI)
      assert.equal(놓음.먼저.짝뜸, 1, `자리 하나인데 둘째 건이 첫 건의 답 기다림 중에 떴다(첫 끝 ${놓음.먼저.end} · 둘째 시작 ${놓음.나중.start})`);
      assert.ok(놓음.runs.every((r) => typeof r.자리놓음 === 'string'), '두 건 모두 답 기다림에서 자리를 돌려줬다');
      assert.equal(찍힘.filter((l) => l.includes('답 기다림 — ego 자리를 돌려준다')).length, 2);
      for (const r of 놓음.runs) assert.ok(JSON.parse(fs.readFileSync(r.기록.실행, 'utf8')).자리놓음, '실행 기록에 자리를 돌려준 때가 남는다');
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(자리폴더, 'state.json'), 'utf8')).active, [], '끝나면 자리가 모두 비었다');

      process.env.SYNK_EGO_WAIT_RELEASE = 'off';
      const 쥠 = await 두건돌리기(dir, '쥠', 300);
      assert.equal(쥠.먼저.짝뜸, 0, '옛길에서는 첫 건이 기다리는 동안 둘째 건이 뜨지 않는다');
      assert.ok(쥠.나중.start >= 쥠.먼저.end, `옛길은 첫 건이 답을 받은 뒤에 둘째 건이 뜬다(첫 끝 ${쥠.먼저.end} · 둘째 시작 ${쥠.나중.start})`);
      assert.ok(쥠.runs.every((r) => r.자리놓음 === null));
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(자리폴더, 'state.json'), 'utf8')).active, []);
    } finally {
      if (앞값 === undefined) delete process.env.SYNK_EGO_WAIT_RELEASE; else process.env.SYNK_EGO_WAIT_RELEASE = 앞값;
    }
  });
});

test('ego 자리 — 답 기다림에 들지 않고 끝난 실행(확인 · 보내기 전 실패)은 끝날 때 돌려주고, 자리를 못 돌려줄 때는 알림 파일을 주지 않는다', async () => {
  await 잠금시험(async (dir) => {
    const fake = 쓰기(dir, 'no-wait-ego.cjs', `const fs = require('fs');
      let s = ''; process.stdin.on('data', (d) => { s += d; });
      process.stdin.on('end', () => {
        const J = JSON.parse(s.split('\\n')[0].replace(/^globalThis\\.JOB = /, '').replace(/;$/, ''));
        fs.writeFileSync(J.out + '.job', JSON.stringify({ 답기다림: J.답기다림 || null }));
        setTimeout(() => console.error(JSON.stringify({ step: 'fail', kind: '실패', why: '모드 단추가 없음(도구 판을 열어도)' })), 100);
      });`);
    웹.설정.에고 = `"${process.execPath}" "${fake}"`;
    let 놓은수 = 0;
    웹.설정.ego자리 = async (opts, fn) => { const 손잡이 = { release() { 놓은수 += 1; } }; try { return await fn(손잡이); } finally { 손잡이.release(); } };
    const j = 웹.작업만들기({ files: [], prompt: '확인 지시문', out: '확인.md' }, dir, 'check');
    const r = await 웹.페이지돌리기(j, 1, '확인', 'acct');
    assert.equal(r.자리놓음, null, '답 기다림 알림이 없으면 끝날 때까지 쥔다');
    assert.equal(놓은수, 1, '끝날 때 한 번 돌려준다');
    assert.match(JSON.parse(fs.readFileSync(`${j.out}.job`, 'utf8')).답기다림, /답기다림$/, '자리를 돌려줄 수 있으면 페이지에 알림 파일 경로를 준다');
    웹.설정.ego자리 = null; // 시험 맥락 — 자리 없이 바로 돈다
    const r2 = await 웹.페이지돌리기(j, 1, '확인', 'acct');
    assert.equal(r2.자리놓음, null);
    assert.equal(JSON.parse(fs.readFileSync(`${j.out}.job`, 'utf8')).답기다림, null, '자리가 없으면 알림 파일을 주지 않는다');
    assert.equal(웹.기다림에도쥠({ SYNK_EGO_WAIT_RELEASE: 'off' }), true);
    assert.equal(웹.기다림에도쥠({}), false);
  });
});

test('답 기다림 알림 — 페이지가 답을 처음 읽기 전에 JOB.답기다림 파일을 한 번 쓴다(읽기 · 보낸 뒤 모두 waitAnswer 첫머리)', async () => {
  const dir = 임시();
  const prompt = '답 기다림 알림을 보는 지시문.';
  const j = 웹.작업만들기({ files: [쓰기(dir, 'A.mp4')], prompt, out: 'A.md' }, dir, 'A');
  const url = 'https://gemini.google.com/u/1/app/aaaabbbbccccdddd';
  쓰기(dir, 'A.md.보냄.json', JSON.stringify({ 시각: '2026-12-17 03:00:00', 공간: j.space, 계정: 1, 대화: url }));
  const 알림 = path.join(dir, '기록', '답기다림');
  fs.mkdirSync(path.dirname(알림), { recursive: true });
  let 첫읽기때있음 = null, 읽은수 = 0;
  const old = { taskSpace: globalThis.taskSpace, listTaskSpaces: globalThis.listTaskSpaces, JOB: globalThis.JOB, log: console.log };
  const page = {
    url: async () => url, info: async () => ({}), waitForTimeout: async () => {}, close: async () => {},
    goto: async () => assert.fail('열린 대화는 이동하면 안 된다'),
    click: async () => assert.fail('읽기는 누르면 안 된다'),
    evaluate: async (fn) => {
      if (!fn.toString().includes('model-response')) return [{ 글: prompt, 그림: 1 }];
      읽은수 += 1;
      if (첫읽기때있음 === null) 첫읽기때있음 = fs.existsSync(알림);
      return { text: '답 글입니다. '.repeat(40), busy: false, uqN: 1, path: new URL(url).pathname };
    },
  };
  globalThis.listTaskSpaces = async () => [{ name: j.space, profileId: 웹.기본프로필 }];
  globalThis.taskSpace = async () => ({ pages: async () => [page], newPage: async () => assert.fail('열린 답이 있는데 새 탭을 열면 안 된다') });
  console.log = () => {};
  try {
    const run = (async () => {}).constructor;
    await new run(웹.페이지글({ ...j, 답기다림: 알림 }, 1, '읽기', 'acct'))();
    assert.equal(첫읽기때있음, true, '답을 처음 읽기 전에 알림 파일이 있다');
    assert.ok(읽은수 >= 6, '알림 뒤에도 답이 굳을 때까지 읽는다');
    assert.match(fs.readFileSync(알림, 'utf8'), /^\d{4}-\d{2}-\d{2} /);
    assert.match(fs.readFileSync(j.out, 'utf8'), /답 글입니다/);
  } finally {
    globalThis.taskSpace = old.taskSpace; globalThis.listTaskSpaces = old.listTaskSpaces; globalThis.JOB = old.JOB; console.log = old.log;
  }
});

test('같은 지시문 두 영상 읽기 — A 표시 주소로 고르고 B는 A 대화를 제외, 열린 탭 이동 · 업로드 없이 각 답을 받는다', async () => {
  const dir = 임시();
  const prompt = '두 영상에 똑같이 쓴 지시문. 실제로 들은 소리와 빠르기를 적어 달라.';
  const jobs = ['A', 'B'].map(n => 웹.작업만들기({ files: [쓰기(dir, `${n}.mp4`)], prompt, out: `${n}.md` }, dir, n));
  const urls = ['https://gemini.google.com/u/1/app/aaaabbbbccccdddd', 'https://gemini.google.com/u/1/app/eeeeffff00001111'];
  jobs.forEach((j, i) => 쓰기(dir, `${j.이름}.md.보냄.json`, JSON.stringify({ 시각: '2026-11-08 15:31:37', 공간: j.space, 계정: 1, 대화: i ? null : urls[0] })));
  const old = { taskSpace: globalThis.taskSpace, listTaskSpaces: globalThis.listTaskSpaces, JOB: globalThis.JOB, log: console.log };
  const closed = [];
  const pages = jobs.map((j, i) => ({
    url: async () => urls[i], info: async () => ({}), waitForTimeout: async () => {},
    close: async () => { closed.push(i); },
    goto: async () => assert.fail('열린 대화는 이동하면 안 된다'),
    click: async () => assert.fail('읽기는 누르면 안 된다'),
    evaluate: async fn => fn.toString().includes('model-response')
      ? { text: `${j.이름} 영상의 소리. `.repeat(30), busy: false, uqN: 1, path: new URL(urls[i]).pathname }
      : [{ 글: prompt, 그림: 1 }],
  }));
  globalThis.listTaskSpaces = async () => [{ name: jobs[0].space, profileId: 웹.기본프로필 }];
  // A의 같은 대화가 두 탭에 열린 경우: 하나를 닫아도 다른 A 탭이 남는다. B에서 claimed를 빼면 A · B 둘이 맞아 실패한다.
  const aCopy = { ...pages[0], close: async () => { closed.push('A-copy'); } };
  globalThis.taskSpace = async () => ({ pages: async () => [...pages.filter((p, i) => !closed.includes(i)), ...(!closed.includes('A-copy') ? [aCopy] : [])], newPage: async () => assert.fail('열린 답이 있는데 새 탭을 열면 안 된다') });
  console.log = () => {};
  try {
    const run = (async () => {}).constructor;
    assert.equal(웹.찾기정보(jobs, jobs[0]).twins, 1, '주소 없는 B를 같은 지시문 작업으로 센다');
    for (const j of jobs) await new run(웹.페이지글({ ...j, ...웹.찾기정보(jobs, j) }, 1, '읽기', 'acct'))();
    assert.match(fs.readFileSync(jobs[0].out, 'utf8'), /A 영상의 소리/);
    assert.doesNotMatch(fs.readFileSync(jobs[0].out, 'utf8'), /B 영상의 소리/);
    assert.match(fs.readFileSync(jobs[1].out, 'utf8'), /B 영상의 소리/);
    assert.doesNotMatch(fs.readFileSync(jobs[1].out, 'utf8'), /A 영상의 소리/);
    assert.deepEqual(closed, ['A-copy', 1]);
    for (const j of jobs) assert.equal(fs.existsSync(웹.표시경로(j.out)), false);
  } finally {
    globalThis.taskSpace = old.taskSpace; globalThis.listTaskSpaces = old.listTaskSpaces; globalThis.JOB = old.JOB; console.log = old.log;
  }
});

test('같은 지시문 두 영상의 사이드바 읽기 — 8개 탭 한도에서 빈 Gemini를 닫고 새 탭에서 A 답을 받고, 사라진 B에 A 답을 복사하지 않는다', async () => {
  const dir = 임시();
  const prompt = '첨부한 영상을 실제로 듣고 소리의 장르와 특징을 적어 달라. 두 작업의 지시문은 같다.';
  const jobs = ['A', 'B'].map(n => 웹.작업만들기({ files: [쓰기(dir, `${n}.mp4`)], prompt, out: `${n}.md` }, dir, n));
  const url = 'https://gemini.google.com/u/1/app/aaaabbbbccccdddd';
  const sent = new Date(Date.now() - 60 * 60_000).toISOString();
  // 보낸때는 서울 글 또는 파일 시각을 쓴다. 여기서는 파일 시각을 한 시간 전으로 두어 표시 풀기 조건을 실제로 지난다.
  for (const [i, j] of jobs.entries()) {
    const mark = 쓰기(dir, `${j.이름}.md.보냄.json`, JSON.stringify({ 공간: j.space, 계정: 1, 계정이름: 'acct', 대화: i ? null : url }));
    fs.utimesSync(mark, new Date(sent), new Date(sent));
  }
  let current = 'https://gemini.google.com/u/1/app';
  const visited = [], closed = [], steps = [];
  const old = { taskSpace: globalThis.taskSpace, listTaskSpaces: globalThis.listTaskSpaces, JOB: globalThis.JOB, log: console.log };
  const link = { innerText: 'A 영상 대화', getAttribute: n => n === 'href' ? url : null, getBoundingClientRect: () => ({ width: 100, height: 20 }), setAttribute: () => {}, parentElement: null };
  const q = { innerText: prompt, querySelectorAll: () => [] };
  const doc = {
    body: { innerText: '' },
    querySelector: s => s.includes('Gemini 프롬프트 입력') ? { innerText: '' } : null,
    querySelectorAll(s) {
      if (s === 'button') return [{ getAttribute: () => '모드 선택 도구 열기, 현재 Argon 높음 모드 사용 중' }];
      if (s === '[aria-label]') return [{ getAttribute: () => 'Google 계정: acct@example.test' }];
      if (s === 'user-query') return current === url ? [q] : [];
      if (s === 'model-response') return current === url ? [{ innerText: 'A 영상 답. '.repeat(40) }] : [];
      if (s === 'a[href]' || s === 'a[href*="/app/"]') return [link];
      return [];
    },
  };
  const page = {
    url: async () => current, info: async () => ({}), cdp: async () => ({ windowId: 1, bounds: { windowState: 'normal' } }),
    goto: async target => { current = target; visited.push(target); },
    click: async () => { current = url; visited.push(url); },
    waitForTimeout: async () => {}, close: async () => closed.push(current), screenshot: async () => {},
    evaluate: async (fn, arg) => new Function('document', 'location', 'arg', `return (${fn.toString()})(arg);`)(doc, { href: current, pathname: new URL(current).pathname }, arg),
  };
  globalThis.listTaskSpaces = async () => [{ name: jobs[0].space, profileId: 웹.기본프로필 }];
  let 남의닫음 = 0; // 닫기는 .catch로 삼켜지니 셈으로 본다
  const 남의탭 = Array.from({ length: 7 }, () => ({ url: async () => 'https://gemini.google.com/u/1/app', evaluate: async () => [], close: async () => { 남의닫음 += 1; }, goto: async () => assert.fail('다른 작업 탭을 옮김') }));
  // 일곱 탭은 초안이 있어 빈 탭이 아니다. 여덟째만 빈 시작 화면이며, 한도라 새 탭이 안 열리면 그것을 닫아 새 탭 한 자리를 낸다(12-07 일마다 새 탭).
  for (const p of 남의탭) p.evaluate = async fn => fn.toString().includes('const ed =') ? false : [];
  globalThis.taskSpace = async () => ({
    pages: async () => closed.length ? 남의탭 : [...남의탭, page],
    newPage: async () => { if (!closed.length) throw new Error('PageBudgetError: Page budget reached (8/8)'); current = 'about:blank'; return page; },
  });
  console.log = s => steps.push(JSON.parse(s));
  try {
    const AsyncFunction = (async () => {}).constructor;
    await new AsyncFunction(웹.페이지글({ ...jobs[0], ...웹.찾기정보(jobs, jobs[0]) }, 1, '읽기', 'acct'))();
    assert.match(fs.readFileSync(jobs[0].out, 'utf8'), /A 영상 답/);
    assert.ok(steps.some(s => s.step === 'found' && s.via === '표시 주소'));
    assert.ok(steps.findIndex(s => s.step === 'close-empty') >= 0 && steps.findIndex(s => s.step === 'close-empty') < steps.findIndex(s => s.step === 'new-tab'), '한도 8/8이면 빈 시작 화면을 닫고 새 탭을 연 뒤 A를 읽었다');
    assert.equal(남의닫음, 0, '초안이 있는 남의 탭은 닫지 않는다');
    const visitsBeforeB = visited.filter(v => v === url).length;
    await assert.rejects(new AsyncFunction(웹.페이지글({ ...jobs[1], ...웹.찾기정보(jobs, jobs[1]) }, 1, '읽기', 'acct'))(), e => e.kind === '안보내짐');
    assert.equal(visited.filter(v => v === url).length, visitsBeforeB, 'B 읽기는 A의 사이드바 대화를 열지 않는다');
    assert.equal(fs.existsSync(jobs[1].out), false, 'B 답이 없으면 A 답으로 채우지 않는다');
    assert.equal(fs.existsSync(웹.풀린표시경로(jobs[1].out)), true, 'B 표시를 풀더라도 원래 기록은 남는다');
    assert.equal(closed.length, 3, '닫힌 것은 빈 시작 화면 · A 탭 · B 탭');
  } finally {
    globalThis.taskSpace = old.taskSpace; globalThis.listTaskSpaces = old.listTaskSpaces; globalThis.JOB = old.JOB; console.log = old.log;
  }
});

test('일마다 새 탭(12-07) — 새 탭을 먼저 열고 남은 빈 탭만 닫는다: 초안 · 첨부 · 대화 · 진행 중 · 다른 계정 · 화면 읽기 실패는 그대로, 한도에서 안전한 빈 탭이 없으면 한도를 보존한다', async () => {
  const AsyncFunction = (async () => {}).constructor;
  const 몸 = ['const 빈탭인지 = async (p) => {', 'const 빈탭닫기 = async (남길 = "") => {', 'const 빈탭 = async () => {'].map((h) => 덩이(페이지(), h)).join('\n');
  const run = new AsyncFunction('task', 'u', 'log', `${몸}\nreturn await 빈탭();`);
  // 닫기는 페이지 스크립트가 .catch로 삼키니 실패를 던지는 대신 닫힘을 적어 두고 끝에 본다
  const make = (state = {}) => {
    const p = {
      label: state.label, 닫힘: false,
      url: async () => state.url ?? 'https://gemini.google.com/u/1/app',
      evaluate: async fn => {
        if (state.error) throw new Error('화면 읽기 실패');
        const doc = {
          querySelector: () => state.noEditor ? null : { innerText: state.draft || '' },
          querySelectorAll: s => s === 'user-query, model-response' ? (state.conversation ? [{}] : [])
            : s === 'uploader-file-preview' ? (state.chips ? [{}] : [])
            : s.includes('contenteditable') ? [{ innerText: state.draft || '' }]
            : s === 'button' ? (state.buttons || []).map(label => ({ getAttribute: () => label }))
            : s.includes('progressbar') ? [{ getBoundingClientRect: () => ({ width: state.busy ? 20 : 0, height: state.busy ? 20 : 0 }) }] : [],
        };
        return new Function('document', `return (${fn.toString()})();`)(doc);
      },
      close: async () => { p.닫힘 = true; }, goto: async () => assert.fail('기존 탭을 옮김'),
    };
    return p;
  };
  const blocked = [{ draft: '.' }, { chips: 1 }, { buttons: ['메시지 보내기'] },
    { buttons: ['대답 생성 중지'] }, { conversation: true }, { busy: true }, { noEditor: true }, { error: true },
    { url: 'https://gemini.google.com/u/5/app' }, { url: 'https://gemini.google.com/u/1/app/abcdef' }, { url: '' }].map((s, i) => make({ ...s, label: `b${i}` }));
  const 안닫힘 = () => blocked.every((p) => !p.닫힘);
  const budget = new Error('PageBudgetError: Page budget reached (8/8)');
  await assert.rejects(run({ pages: async () => blocked, newPage: async () => { throw budget; } }, 1, () => {}), e => e === budget, '한도에서 빈 탭이 없으면 그대로 실패한다');
  assert.ok(안닫힘(), '빈 탭이 없을 때 남의 탭을 닫지 않는다');
  // 새 탭이 열리면 그 탭을 쓰고, 남은 빈 탭(숨은 spinner만 있는 빈 Gemini · DOM 검사 없는 about:blank · 사이드바 제목의 Stop)만 닫는다
  const 새 = make({ label: 'p9', url: 'about:blank' });
  const 빈것 = [make({ label: 'p2' }), make({ label: 'p3', url: 'about:blank', error: true }), make({ label: 'p4', buttons: ['Stop-Motion End Card Creation 옵션 더보기', 'How to send message 옵션 더보기'] })];
  assert.equal(await run({ pages: async () => [...blocked, ...빈것, 새], newPage: async () => 새 }, 1, () => {}), 새, '방금 연 새 탭을 쓴다');
  assert.deepEqual(빈것.map((p) => p.닫힘), [true, true, true], '빈 Gemini · 일반 빈 탭 · 사이드바 대화 제목의 Stop만 있는 탭(11-19)은 닫는다');
  assert.equal(새.닫힘, false, '방금 연 새 탭은 닫지 않는다');
  assert.ok(안닫힘(), '초안 · 첨부 · 대화 · 진행 중 · 다른 계정 · 화면 읽기 실패 탭은 그대로');
  // 한도(8/8)면 빈 탭부터 닫고 한 번 더 연다
  let 열기 = 0;
  const 빈하나 = make({ label: 'p5' });
  const 새2 = make({ label: 'p10', url: 'about:blank' });
  const 한도 = { pages: async () => [...blocked, ...(빈하나.닫힘 ? [] : [빈하나]), ...(열기 > 1 ? [새2] : [])], newPage: async () => { 열기 += 1; if (!빈하나.닫힘) throw budget; return 새2; } };
  assert.equal(await run(한도, 1, () => {}), 새2, '빈 탭을 닫아 낸 자리에 새 탭');
  assert.deepEqual([열기, 빈하나.닫힘, 새2.닫힘], [2, true, false]);
  assert.ok(안닫힘());
  // 새 탭 이름(label)을 모르면 아무것도 닫지 않는다 — 방금 연 탭을 빈 탭으로 알고 닫지 않게
  const 이름없음 = make({ url: 'about:blank' });
  const 남음 = make({ label: 'p6', url: 'about:blank' });
  assert.equal(await run({ pages: async () => [남음, 이름없음], newPage: async () => 이름없음 }, 1, () => {}), 이름없음);
  assert.deepEqual([남음.닫힘, 이름없음.닫힘], [false, false]);
});

test('태스크 끝에 실제 출처 단추가 붙은 때만 분리한다. 같은 글자가 본문이면 남긴다', async () => {
  const 번호 = 'c'.repeat(24), 답 = 'START-' + 번호 + '\n답변\nEND-' + 번호;
  const 읽기 = new Function('J','page', 덩이(페이지(), 'const answerNow = (p) => p.evaluate(') + '\nreturn answerNow(page)');
  async function 확인(꼬리, { 추가 = '', 버튼 = true, 태스크 = true, id = 번호, 새 = false, 중간 = false } = {}) {
    const 칩 = { innerText: 꼬리, style: { display: 'inline' }, querySelector: q => 버튼 && q === 'source-inline-chip button' };
    칩.ariaLabel = 버튼 ? '인용에 대한 소스 세부정보를 봅니다.' : '평가하기';
    const 응답 = {
      getAttribute: () => 'settled',
      get innerText() {
        const 표시 = 칩.style.display !== 'none';
        if (중간) return 답.replace('답변',표시 ? 꼬리 : '') + '\n' + 꼬리;
        return 답 + 추가 + (표시 ? '\n' + 꼬리 : '');
      },
      querySelectorAll: q => q === (새 ? 'button[aria-label][aria-expanded]' : 'sources-carousel-inline') ? [칩] : [],
    };
    const doc = { querySelector: () => null, querySelectorAll: q => q === (새 ? '[data-test-id="model-response"]' : 'model-response') ? [응답] : [] };
    const page = { evaluate: (fn, arg) => new Function('document','location','arg','return ('+fn+')(arg)')(doc,{pathname:'/app'},arg) };
    const r = await 읽기({ 태스크, 태스크번호: id }, page);
    assert.equal(칩.style.display,'inline');
    return r.text;
  }
  for (const 꼬리 of ['예시 신문','site.example\n+ 4']) {
    assert.equal(await 확인(꼬리), 답);
    assert.equal(await 확인(꼬리,{새:true}), 답);
    for (const 새 of [true,false]) assert.equal(await 확인(꼬리,{새,중간:true}),답.replace('답변',꼬리)+'\n'+꼬리);
    assert.equal(웹.태스크본문(await 확인(꼬리,{새:true,버튼:false}),번호),'');
    for (const 옵션 of [{버튼:false},{추가:'\n평가하기'},{태스크:false},{id:'d'.repeat(24)}]) {
      assert.equal(웹.태스크본문(await 확인(꼬리,옵션),번호),'');
    }
  }
});

test('멈춤 단추(11-19) — 사이드바 「<제목> 옵션 더보기」의 Stop은 답하는 중으로 안 보고, 진짜 「대답 생성 중지」만 본다 · 보냄 근거를 남긴다', async () => {
  // 11-16 22시부터 77yuhbs 등의 사이드바에 「Stop-Motion End Card Creation」 대화가 생겨 모든 화면이 늘 「답하는 중」이었다 —
  // 사라짐을 12분 「늦음 0자」로, 200자 아래 답을 끝내지 못함, 누른 뒤 2초 만에 「보냄」(현장노트 gemini_사진 11-19 절)
  const s = 페이지();
  const 문서 = (labels, extra = {}) => ({
    body: { innerText: '' },
    querySelector: () => ({ innerText: '' }),
    querySelectorAll: (q) => q === 'button' ? labels.map((l) => ({ getAttribute: () => l }))
      : q === 'model-response' ? (extra.mr || []).map((t) => ({ innerText: t }))
      : q === 'user-query' ? (extra.uq || []).map((t) => ({ innerText: t })) : [],
  });
  const 돌려 = (블록, 이름, doc) => {
    const AsyncFunction = (async () => {}).constructor;
    const page = { evaluate: async (fn) => new Function('document', 'location', `return (${fn.toString()})();`)(doc, { pathname: '/u/2/app' }) };
    return new AsyncFunction('page', 'J', `${블록}\nreturn await ${이름};`)(page, {});
  };
  const 사이드바 = ['Stop-Motion End Card Creation 옵션 더보기', 'Felt and Clay Stop-Motion End Card 옵션 더보기', '영상 생성 중지 요청 정리 옵션 더보기', '업로드 및 도구'];
  const st = 덩이(s, 'const state = () => page.evaluate(');
  const 빈 = await 돌려(st, 'state()', 문서(사이드바));
  assert.equal(빈.busy, false, '빈 새 채팅 — 제목에 Stop · 생성 중지가 든 대화가 목록에 있어도 답하는 중이 아니다');
  assert.equal(빈.busyLabel, '');
  const 도는중 = await 돌려(st, 'state()', 문서([...사이드바, '대답 생성 중지']));
  assert.equal(도는중.busy, true, '입력창의 「대답 생성 중지」는 그대로 잡는다');
  assert.equal(도는중.busyLabel, '대답 생성 중지', '잡은 단추 이름을 돌려준다');
  const an = 덩이(s, 'const answerNow = (p) => p.evaluate(').replace('const answerNow = (p) => p.evaluate(', 'const answerNow = () => page.evaluate(');
  const 답 = await 돌려(an, 'answerNow()', 문서(사이드바, { mr: ['2'], uq: ['물음'] }));
  assert.deepEqual([답.busy, 답.text, 답.uqN], [false, '2', 1], '답 읽기도 사이드바 제목을 멈춤 단추로 안 본다 — 짧은 답이 끝난다');
  assert.equal((await 돌려(an, 'answerNow()', 문서([...사이드바, 'Stop response']))).busy, true, '영어 판 멈춤 단추도 그대로');
  const 기다림 = 덩이(s, 'const waitAnswer = async');
  assert.match(기다림, /step: "answer-read-error"/, '화면 읽기 실패를 단계 기록에 남긴다(0자 늦음을 가른다)');
  assert.match(기다림, /step: "busy-label"/, '멈춤으로 잡힌 단추 이름을 남긴다');
  assert.match(s, /log\(\{ step: "sent", url, 근거 \}\)/, '보냄으로 본 근거(주소 · 멈춤 단추 · 보낸 글)를 남긴다');
});

test('첨부 칩 세기(12-04) — 사진 · 영상은 칩의 미리보기 그림으로 센다 · 닫기 단추의 이름이 바뀌거나 단추가 없어도 같다 · 글 파일 칩은 세지 않는다', async () => {
  // 12-02 낮부터 그림 보내기가 모두 「첨부 칸의 사진 · 영상이 0/N개」로 멈췄다 — 세던 단추의 이름이 「첨부파일 닫기」에서 「첨부파일 삭제」로 바뀌었다
  const s = 페이지();
  const AsyncFunction = (async () => {}).constructor;
  // 12-04에 읽은 칩의 꼴 — 안의 요소([태그, src])와 닫기 단추 이름
  const 사진 = { 요소: [['gem-media-attachment'], ['img', 'blob:https://gemini.google.com/0a1b']], 단추: '첨부파일 삭제' };
  const 영상 = { 요소: [['gem-media-attachment'], ['img', 'data:image/png;base64,AA']], 단추: '첨부파일 삭제' };
  const 글 = { 요소: [['gem-attachment'], ['img', 'https://example.com/text-icon.png'], ['span']], 단추: 'close 유호님_기준' };
  const 맞음 = (요소, q) => q.split(',').some((x) => {
    const m = /^([a-z-]+)(?:\[src\^="([^"]+)"\])?$/.exec(x.trim());
    assert.ok(m, `이 시험이 모르는 고르개: ${x}`); // 모르는 꼴을 「없음」으로 넘기면 세기가 틀려도 통과한다
    return 요소.some(([태그, src = '']) => 태그 === m[1] && src.startsWith(m[2] || ''));
  });
  const 세기 = async (...칩들) => {
    const doc = {
      body: { innerText: '' }, querySelector: () => ({ innerText: '' }),
      querySelectorAll: (q) => q === 'uploader-file-preview' ? 칩들.map((c) => ({ querySelector: (x) => 맞음(c.요소, x) ? {} : null }))
        : q === 'button' ? 칩들.filter((c) => c.단추).map((c) => ({ getAttribute: () => c.단추 })) : [],
    };
    const page = { evaluate: async (fn) => new Function('document', 'location', `return (${fn.toString()})();`)(doc, { pathname: '/u/2/app' }) };
    return (await new AsyncFunction('page', `${덩이(s, 'const state = () => page.evaluate(')}\nreturn await state();`)(page)).chips;
  };
  assert.equal(await 세기(사진, 사진, 사진, 사진, 글), 4, '그림 넷 + 글 하나(카본 맹검 꼴)는 4');
  assert.equal(await 세기(영상, 글), 1, '영상 칩도 센다');
  assert.equal(await 세기(글), 0, '글 파일 칩은 종류 아이콘뿐이라 세지 않는다 — 이름으로 따로 본다');
  assert.equal(await 세기(), 0);
  assert.equal(await 세기({ ...사진, 단추: '' }, { ...사진, 단추: '첨부파일 닫기' }, { ...사진, 단추: 'Remove' }), 3, '닫기 단추가 없거나 이름이 달라도 센다');
  assert.equal(await 세기({ 요소: [사진.요소[1]] }, { 요소: [사진.요소[0]] }), 2, '칩 틀 이름이 바뀌거나 미리보기 그림이 늦어도 한쪽으로 센다');
  // 올린 수를 대 보는 줄이 다른 이름을 보면 undefined < N이 거짓이라 그림 없이 보낸다
  assert.match(갈래(s).보내기, /if \(s\.chips < chipN\) await fail\(`첨부 칸의 사진 · 영상이 \$\{s\.chips\}\/\$\{chipN\}개`\);/);
});

test('올리기 잠금 — 멈춘 주인 판단: 죽은 pid · 살아 있어도 상한 + 3분 넘김 · 줄 없이 쥔 옛 판은 치우고, 상한 안 · 줄을 쥔 옛 판 · 못 읽음은 기다린다', () => {
  const 지금 = Date.parse('2026-11-08T14:30:00+09:00');
  const 분 = 60_000;
  const 새 = (상한분) => ({ pid: 1, 이름: 'argonweb-aaa', 시각: new Date(지금 - 20 * 분).toISOString(), 상한: new Date(지금 + 상한분 * 분).toISOString(), 열쇠: 'k', 판: 2 });
  assert.deepEqual(웹.멈춘주인(새(5), 지금, { 살아있음: false }), { 치움: true, 멈춤: false, 까닭: '주인 pid 1가 없다' }, '주인 pid가 없으면 상한 안이어도 바로');
  assert.equal(웹.멈춘주인(새(5), 지금, { 살아있음: true }).치움, false, '상한 안 — 올리는 중');
  assert.equal(웹.멈춘주인(새(-2), 지금, { 살아있음: true }).치움, false, '상한을 넘긴 지 2분 — 주인이 스스로 그만두고 푸는 틈(끄기여유 1분 + 남는 틈)');
  const 멈춤 = 웹.멈춘주인(새(-4), 지금, { 살아있음: true });
  assert.deepEqual([멈춤.치움, 멈춤.멈춤], [true, true], '살아 있는데 상한 + 3분을 넘김 — 멈춘 주인');
  assert.match(멈춤.까닭, /살아 있지만 올리기 상한\(14:26\)을 4분 넘김/);
  // 11-08 앞 판(상한 · 열쇠 없음 — 차례를 기다리는 동안에도 쥔다): 올리기는 gemini 줄을 쥐었을 때만 하니 번호표로 기다리는 중이면 올리는 중일 수 없다
  const 옛 = { pid: 25504, 이름: 'argonweb-779816', 시각: '2026-11-07T22:13:56.003Z' };
  const 줄섬 = 웹.멈춘주인(옛, 지금, { 살아있음: true, 줄: '줄섬' });
  assert.deepEqual([줄섬.치움, 줄섬.멈춤], [true, true]);
  assert.match(줄섬.까닭, /번호표로 차례를 기다리는 중/);
  assert.equal(웹.멈춘주인(옛, 지금, { 살아있음: true, 줄: { 줄: 'gemini-a', 시각: 지금 - 5 * 분 } }).치움, false, '줄을 쥔 옛 판 — 올리는 중일 수 있다');
  assert.equal(웹.멈춘주인(옛, 지금, { 살아있음: true, 줄: { 줄: 'gemini-a', 시각: 지금 - 80 * 분 } }).치움, true, '줄을 75분 넘게 쥔 옛 판은 멈춘 것');
  assert.equal(웹.멈춘주인(옛, 지금, { 살아있음: true, 줄: '모름' }).치움, false, '줄 주인 · 번호표를 못 읽으면 치우지 않는다');
  // 줄도 번호표도 없는 옛 판 — --차례없이(부르는 쪽이 다른 이름으로 차례를 쥠)로 올리는 중일 수 있어 잠금을 잡은 지 60분이 넘어야(11-08 GPT 검수 GA4)
  const 갓잡은 = { ...옛, 시각: new Date(지금 - 20 * 분).toISOString() };
  assert.equal(웹.멈춘주인(갓잡은, 지금, { 살아있음: true, 줄: null }).치움, false, '줄 · 번호표 없이 20분 — --차례없이로 올리는 중일 수 있다');
  const 오래 = 웹.멈춘주인({ ...옛, 시각: new Date(지금 - 61 * 분).toISOString() }, 지금, { 살아있음: true, 줄: null });
  assert.deepEqual([오래.치움, 오래.멈춤], [true, true]);
  assert.match(오래.까닭, /줄 · 번호표 없이 잠금을 61분째/);
  // 새 판인데 열쇠 파일이 없다 — 열쇠를 먼저 쓰니 푸는 중이거나 열쇠만 지우고 끊긴 잠금(2분 묵으면 치움)
  assert.equal(웹.멈춘주인(새(5), 지금, { 살아있음: true, 열쇠없음: true, 폴더나이: 30_000 }).치움, false, '막 푸는 중');
  assert.deepEqual(웹.멈춘주인(새(5), 지금, { 살아있음: true, 열쇠없음: true, 폴더나이: 3 * 분 }), { 치움: true, 멈춤: false, 까닭: '열쇠 없이 3분 남은 잠금(풀다 끊김)' });
  const { 판, ...판없음 } = 새(7);
  assert.equal(판, 2);
  assert.equal(웹.멈춘주인(판없음, 지금, { 살아있음: true, 열쇠없음: true, 폴더나이: 3 * 분 }).치움, false, '열쇠 파일을 안 쓰는 판(판 표시 없음)은 열쇠 파일이 없어도 멀쩡히 쥔 것 — 상한으로만 본다(GPT 다시 검수 GA1)');
  assert.equal(웹.멈춘주인({ 모름: true }, 지금, { 폴더나이: 60 * 분 }).치움, false, 'owner.json을 읽다 막히면 치우지 않는다');
  assert.equal(웹.멈춘주인(null, 지금, { 폴더나이: 30_000 }).치움, false, '주인 표시를 쓰는 중');
  assert.equal(웹.멈춘주인(null, 지금, { 폴더나이: 3 * 분 }).치움, true, '주인 표시 없이 묵은 폴더(쓰다 끊김)');
});

test('올리기 상한 — 10분 + 25MB마다 1분(올림), 15분까지 · 첨부 크기를 더한다', () => {
  const MB = 1024 * 1024;
  assert.equal(웹.올리기상한(0), 10 * 60_000);
  assert.equal(웹.올리기상한(1000), 11 * 60_000);
  assert.equal(웹.올리기상한(43_119_519), 12 * 60_000, '11-08 다녀왔어.mp4(43MB)');
  assert.equal(웹.올리기상한(101 * MB), 15 * 60_000);
  assert.equal(웹.올리기상한(2000 * MB), 15 * 60_000, '15분까지');
  const dir = 임시();
  const 둘 = [쓰기(dir, 'a.jpg', Buffer.alloc(3000)), 쓰기(dir, 'b.txt', 'xyz')];
  assert.equal(웹.올리기상한계산([...둘, path.join(dir, '없음.png')]), 11 * 60_000, '있는 파일 크기만 더한다');
  assert.equal(웹.올리기상한계산([]), 10 * 60_000);
});

test('올리기 잠금 — 살아 있는데 멈춘 주인(상한 + 3분 넘김)은 치우고 넘겨받는다 · 막힘 기록에 남기고 · 그 프로세스는 끄지 않는다', async () => {
  await 잠금시험(async (dir, 찍힘) => {
    const 주인 = 산주인();
    try {
      const 폴더 = 웹.설정.폴더;
      새주인쓰기(폴더, { pid: 주인.pid, 이름: 'argonweb-779816', 시각: new Date(Date.now() - 30 * 60_000).toISOString(), 상한: new Date(Date.now() - 10 * 60_000).toISOString(), 열쇠: 'old' });
      fs.writeFileSync(path.join(dir, 'README.md'), '## 막힘 기록\n- 11-08 14:25 argonweb-779816(gemini 차례): 줄 밖 ego 실행기가 3분 넘게 안 비어 그대로 잡음'); // 끝 줄바꿈 없는 README
      const 잠금 = await 웹.올리기잠금('argonweb-next', 60_000, { 할일: '보내기 시험' });
      const 지금주인 = 주인읽기(폴더);
      assert.deepEqual([지금주인.이름, 지금주인.pid, 지금주인.열쇠, 지금주인.할일], ['argonweb-next', process.pid, 잠금.열쇠, '보내기 시험']);
      assert.deepEqual(fs.readdirSync(폴더).sort(), [`${잠금.열쇠}.key`, 'owner.json'].sort(), '옛 주인의 열쇠 파일은 지워지고 내 열쇠 파일만 있다');
      assert.equal(Date.parse(지금주인.상한) - Date.parse(지금주인.시각), 60_000, '상한을 owner.json에 적는다 — 기다리는 쪽이 이것으로 멈춘 주인을 가린다');
      const 기록 = fs.readFileSync(path.join(dir, 'README.md'), 'utf8').split('\n');
      assert.equal(기록.length, 4, '앞 줄에 붙지 않고 새 줄로');
      assert.match(기록[2], /^- \d\d-\d\d \d\d:\d\d argonweb-next\(아르곤웹 올리기 잠금\): argonweb-779816\(pid \d+, .*\) 잠금을 치우고 넘겨받음 — 살아 있지만 올리기 상한\(\d\d:\d\d\)을 10분 넘김\. 그 프로세스는 끄지 않았다$/);
      assert.ok(찍힘.some((l) => /올리기 잠금 치움 — argonweb-779816/.test(l)), 찍힘.join('\n'));
      assert.equal(웹.살아있나(주인.pid), true, '남의 프로세스는 끄지 않는다');
      assert.equal(잠금.풀기(), true);
      assert.equal(fs.existsSync(폴더), false);
      assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('upload.lock')), [], '옮겨 치운 잠금도 남기지 않는다');
    } finally { 주인.kill(); }
  });
});

test('올리기 잠금 — 상한 안의 산 주인 · gemini 줄을 쥔 옛 판 · 줄도 번호표도 없는 옛 판은 기다리고(차례를 잃으면 그만), 번호표로 기다리는 옛 판 주인은 넘겨받는다', async () => {
  await 잠금시험(async (dir, 찍힘) => {
    const 주인 = 산주인();
    try {
      const 폴더 = 웹.설정.폴더;
      const 기다려 = (n) => { let k = 0; return 웹.올리기잠금('argonweb-next', 60_000, { 그만: () => (k += 1) > n }); };
      새주인쓰기(폴더, { pid: 주인.pid, 이름: 'argonweb-up', 시각: new Date().toISOString(), 상한: new Date(Date.now() + 10 * 60_000).toISOString(), 열쇠: 'up' });
      assert.equal(await 기다려(4), null, '상한 안 — 올리는 중이라 기다리다 차례를 잃으면 그만');
      assert.equal(주인읽기(폴더).열쇠, 'up', '남의 잠금은 그대로');
      assert.ok(찍힘.some((l) => /올리기 잠금 기다림 — argonweb-up\(pid \d+, .* · 상한 .*\) · 올리는 중/.test(l)), 찍힘.join('\n'));
      // 옛 판(상한 · 열쇠 없음) — 차례 a 줄을 쥐고 있으면 올리는 중일 수 있다
      fs.rmSync(폴더, { recursive: true });
      주인쓰기(폴더, { pid: 주인.pid, 이름: 'argonweb-old', 시각: new Date(Date.now() - 20 * 60_000).toISOString() });
      const 줄 = path.join(dir, 'gemini.lock');
      fs.mkdirSync(줄);
      fs.writeFileSync(path.join(줄, 'owner.txt'), `argonweb-old ${지금글()} 아르곤웹 1건 — 아르곤답 [77yuhbs]\n`);
      assert.equal(웹.줄주인('argonweb-old').줄, 'gemini-a');
      assert.equal(await 기다려(4), null, '줄을 쥔 옛 판 — 기다린다');
      // 줄도 번호표도 없다 — --차례없이로 올리는 중일 수 있다(20분째라 기다린다, GA4)
      fs.rmSync(줄, { recursive: true });
      assert.equal(웹.줄주인('argonweb-old'), null);
      assert.equal(await 기다려(4), null, '줄 · 번호표 없이 20분 — 기다린다');
      // 줄을 내려놓고 번호표로 다시 줄을 섰다 — 올리는 중일 수 없다(11-08 07:13~14:25의 꼴)
      const 대기열 = path.join(dir, 'gemini.queue');
      fs.mkdirSync(대기열);
      fs.writeFileSync(path.join(대기열, '1794116815_argonweb-other'), '');
      assert.equal(웹.줄주인('argonweb-old'), null, '남의 번호표는 안 센다');
      fs.writeFileSync(path.join(대기열, '1794116816_argonweb-old'), '');
      assert.equal(웹.줄주인('argonweb-old'), '줄섬');
      const 잠금 = await 기다려(200);
      assert.ok(잠금, '번호표로 기다리는 옛 판 주인은 넘겨받는다');
      assert.match(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), /argonweb-next\(아르곤웹 올리기 잠금\): argonweb-old\(pid \d+, .* · 옛 판\) 잠금을 치우고 넘겨받음 — 옛 판 주인이 gemini 줄 없이 번호표로 차례를 기다리는 중/);
      assert.equal(웹.살아있나(주인.pid), true);
      잠금.풀기();
      // 줄도 번호표도 없이 60분 넘게 쥔 옛 판은 넘겨받는다
      fs.rmSync(대기열, { recursive: true });
      주인쓰기(폴더, { pid: 주인.pid, 이름: 'argonweb-old', 시각: new Date(Date.now() - 61 * 60_000).toISOString() });
      const 잠금2 = await 기다려(200);
      assert.ok(잠금2, '줄 · 번호표 없이 61분');
      잠금2.풀기();
    } finally { 주인.kill(); }
  });
});

test('올리기 잠금 — 죽은 주인 · 주인 표시 없이 묵은 폴더는 치우고, 판단 뒤 새 주인이 잡은 잠금은 되돌려 둔다 · 푸는 것은 열쇠가 같을 때만', async () => {
  await 잠금시험(async (dir) => {
    const 폴더 = 웹.설정.폴더;
    const 죽은 = Number(spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout);
    새주인쓰기(폴더, { pid: 죽은, 이름: 'argonweb-dead', 시각: new Date().toISOString(), 상한: new Date(Date.now() + 600_000).toISOString(), 열쇠: 'd' });
    let k = 0;
    const a = await 웹.올리기잠금('me', 60_000, { 그만: () => (k += 1) > 200 });
    assert.ok(a && 웹.잠금주인읽기(폴더).열쇠 === a.열쇠, '주인 pid가 없으면 상한 안이어도 바로 넘겨받는다');
    assert.equal(fs.existsSync(path.join(dir, 'README.md')), false, '죽은 주인 치우기는 막힘 기록에 안 남긴다(멈춘 주인만)');
    assert.equal(웹.잠금풀기(폴더, 'other'), false, '열쇠가 다르면 손대지 않는다');
    assert.equal(fs.existsSync(폴더), true);
    assert.equal(a.풀기(), true);
    assert.equal(a.풀기(), false, '두 번 풀어도 된다');
    // 주인 표시(owner.json) 없는 폴더 — 쓰다 끊긴 것: 2분 넘게 묵으면 치운다
    fs.mkdirSync(폴더);
    const 옛때 = new Date(Date.now() - 5 * 60_000);
    fs.utimesSync(폴더, 옛때, 옛때);
    const b = await 웹.올리기잠금('me', 60_000, { 그만: () => (k += 1) > 400 });
    assert.ok(b, '주인 표시 없이 묵은 폴더');
    b.풀기();
    // 판단한 주인(stale)과 지금 주인(fresh)이 다르면 — 그새 풀리고 새 주인이 잡음 — stale의 열쇠 파일이 없어 옮기지도 지우지도 않는다(GA3)
    새주인쓰기(폴더, { pid: process.pid, 이름: 'fresh', 시각: new Date().toISOString(), 상한: new Date(Date.now() + 600_000).toISOString(), 열쇠: 'fresh' });
    const 옮김자국 = () => fs.readdirSync(dir).filter((n) => n.startsWith('upload.lock.'));
    assert.equal(웹.잠금치우기(폴더, { pid: 1, 이름: 'stale', 시각: 'x', 열쇠: 'stale' }, { 치움: true, 멈춤: true, 까닭: '시험' }, 'me'), true);
    assert.equal(웹.잠금주인읽기(폴더).열쇠, 'fresh', '새 주인의 잠금은 제자리에 그대로');
    assert.ok(fs.existsSync(path.join(폴더, 'fresh.key')));
    assert.deepEqual(옮김자국(), [], '옮기지도 않았다');
    // 옛 판으로 판단했는데 그새 새 주인(열쇠 파일)이 잡았다 — 옮겨 보고 열쇠 파일이 있으면 제자리로
    assert.equal(웹.잠금치우기(폴더, { pid: 1, 이름: 'old', 시각: 'x' }, { 치움: true, 멈춤: true, 까닭: '시험' }, 'me'), true);
    assert.equal(웹.잠금주인읽기(폴더).열쇠, 'fresh');
    assert.deepEqual(옮김자국(), []);
    // 주인 표시 없는 폴더로 판단했는데 그새 새 주인이 열쇠만 써 둔 참이다 — 열쇠 파일이 있으면 되돌린다
    fs.rmSync(path.join(폴더, 'owner.json'));
    assert.equal(웹.잠금치우기(폴더, null, { 치움: true, 멈춤: false, 까닭: '시험' }, 'me'), true);
    assert.ok(fs.existsSync(path.join(폴더, 'fresh.key')), '열쇠만 써 둔 새 주인의 폴더는 그대로');
    assert.equal(fs.existsSync(path.join(dir, 'README.md')), false, '되돌린 것은 기록하지 않는다');
    fs.rmSync(폴더, { recursive: true });
    // 열쇠만 지우고 폴더를 못 지운 채 끝난 잠금(같은 주인 표시 · 열쇠 파일 없음) — 막 지운 것은 남이 푸는 중이라 기다리고, 2분 묵었으면 옮겨 치운다
    const 반쯤 = { pid: 1, 이름: 'half', 시각: 'x', 상한: new Date().toISOString(), 열쇠: 'half', 판: 2 };
    주인쓰기(폴더, 반쯤);
    assert.equal(웹.잠금치우기(폴더, 반쯤, { 치움: true, 멈춤: false, 까닭: '시험' }, 'me'), false, '열쇠가 막 지워졌다 — 한 바퀴 기다린다');
    assert.equal(fs.existsSync(폴더), true);
    묵히기(폴더);
    assert.equal(웹.잠금치우기(폴더, 반쯤, { 치움: true, 멈춤: false, 까닭: '시험' }, 'me'), true);
    assert.equal(fs.existsSync(폴더), false);
    assert.deepEqual(옮김자국(), []);
  });
});

test('올리기 잠금 — 같은 죽은 주인을 둘이 넘겨받아도 막 열쇠를 지운 쪽의 폴더를 다른 쪽이 치우지 않는다 · 쓰다 끊겨 열쇠만 남은 폴더도 치운다(GPT 다시 검수 GA2 · GA3)', async () => {
  await 잠금시험(async (dir) => {
    const 폴더 = 웹.설정.폴더;
    const 죽은 = Number(spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout);
    const X = { pid: 죽은, 이름: 'argonweb-dead', 시각: new Date().toISOString(), 상한: new Date(Date.now() + 600_000).toISOString(), 열쇠: 'x', 판: 2 };
    새주인쓰기(폴더, X);
    const 판단 = 웹.멈춘주인(웹.잠금주인읽기(폴더), Date.now(), { 살아있음: false });
    assert.equal(판단.치움, true);
    // A가 X의 열쇠를 막 지웠고(폴더는 아직 그 자리) — B가 같은 판단으로 들어온다
    fs.unlinkSync(path.join(폴더, 'x.key'));
    assert.equal(웹.잠금치우기(폴더, X, 판단, 'B', ['x.key']), false, 'B는 이번 바퀴를 쉰다(남이 푸는 중)');
    assert.equal(웹.잠금주인읽기(폴더).열쇠, 'x', 'A가 치울 폴더를 B가 건드리지 않았다');
    // A가 마저 치우고 B가 다음 바퀴에 잡는다
    fs.rmSync(폴더, { recursive: true });
    let k = 0;
    const b = await 웹.올리기잠금('B', 60_000, { 그만: () => (k += 1) > 100 });
    assert.ok(b);
    assert.equal(웹.잠금주인읽기(폴더).판, 2, '새 판은 owner.json에 판 2를 적는다');
    b.풀기();
    // 열쇠만 쓰고 owner.json 전에 끊긴 폴더 — 2분 안은 쓰는 중으로 기다리고, 묵었으면 치운다(영원히 되돌리며 돌지 않는다)
    fs.mkdirSync(폴더);
    fs.writeFileSync(path.join(폴더, 'lost.key'), '');
    assert.equal(await 웹.올리기잠금('C', 60_000, { 그만: () => (k += 1) > 104 }), null, '막 쓰는 중 — 기다린다');
    assert.ok(fs.existsSync(path.join(폴더, 'lost.key')));
    묵히기(폴더);
    const c = await 웹.올리기잠금('C', 60_000, { 그만: () => (k += 1) > 300 });
    assert.ok(c, '열쇠만 남고 2분 묵은 폴더는 치우고 잡는다');
    assert.deepEqual(fs.readdirSync(폴더).sort(), [`${c.열쇠}.key`, 'owner.json'].sort());
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('upload.lock.')), [], '옮긴 자국을 남기지 않는다');
    c.풀기();
  });
});

test('올리기 잠금 — 판단한 폴더와 옮긴 폴더의 정체가 다르면 안 지운다 · 쓰다 폴더를 잃은 쪽은 제 열쇠만 풀고 다시 잡는다(세 번째 검수)', async () => {
  await 잠금시험(async (dir) => {
    const 폴더 = 웹.설정.폴더;
    // A가 묵은 빈 폴더를 보고 「주인 표시 없음」으로 판단한 뒤 — B가 그것을 치우고 같은 경로에 새로 잡아 열쇠까지만 썼다
    fs.mkdirSync(폴더);
    묵히기(폴더);
    const 본표 = 웹.폴더표(폴더);
    assert.ok(본표);
    fs.rmSync(폴더, { recursive: true });
    fs.mkdirSync(폴더);
    fs.writeFileSync(path.join(폴더, 'b.key'), '');
    // 윈도(NTFS)는 파일 번호, 리눅스 ext4는 만든 때로 가린다 — 둘 다 못 가리는 파일 시스템(만든 때 없음 · 번호 바로 다시 씀)이면 이 갈래만 건너뛴다
    if (웹.폴더표(폴더) !== 본표) {
      assert.equal(웹.잠금치우기(폴더, null, { 치움: true, 멈춤: false, 까닭: '시험' }, 'A', ['b.key'], 본표), true);
      assert.ok(fs.existsSync(path.join(폴더, 'b.key')), '주인 표시 · 열쇠 목록이 맞아 떨어져도 정체가 다르면 B의 잠금은 그대로');
      assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('upload.lock.')), []);
    } else assert.notEqual(process.platform, 'win32', '윈도에서는 같은 경로 새 폴더를 가려야 한다');
    fs.rmSync(폴더, { recursive: true });
    // 주인 표시를 쓰는 사이 폴더를 잃었다(ENOENT) — 경로째 지우지 않고 제 열쇠만 풀고 처음부터 다시 잡는다
    const 원래쓰기 = fs.writeFileSync;
    let 한번 = true;
    fs.writeFileSync = function (f, ...rest) {
      if (한번 && String(f).endsWith('owner.json') && String(f).startsWith(폴더)) { 한번 = false; const e = new Error('ENOENT: 시험'); e.code = 'ENOENT'; throw e; }
      return 원래쓰기.call(this, f, ...rest);
    };
    let a;
    try { a = await 웹.올리기잠금('a', 60_000); } finally { fs.writeFileSync = 원래쓰기; }
    assert.equal(한번, false);
    assert.deepEqual(fs.readdirSync(폴더).sort(), [`${a.열쇠}.key`, 'owner.json'].sort(), '두 번째로 잡았다 — 첫 열쇠는 남지 않는다');
    a.풀기();
    // 쓰는 사이 남이 내 폴더를 옮겼다가 되돌렸다 — 내 열쇠가 든 폴더는 내 것이니 주인 표시를 마저 쓰고 잡는다(제 잠금을 2분 기다리지 않는다)
    const 원래만들기 = fs.mkdirSync;
    const 옮김 = `${폴더}.남이옮김`;
    let 단계 = 0;
    fs.writeFileSync = function (f, ...rest) {
      if (단계 === 0 && String(f).endsWith('owner.json') && String(f).startsWith(폴더)) { 단계 = 1; fs.renameSync(폴더, 옮김); }
      return 원래쓰기.call(this, f, ...rest);
    };
    fs.mkdirSync = function (p, ...rest) {
      if (단계 === 1 && String(p) === 폴더) { 단계 = 2; fs.renameSync(옮김, 폴더); }
      return 원래만들기.call(this, p, ...rest);
    };
    let b;
    try { b = await 웹.올리기잠금('b', 60_000); } finally { fs.writeFileSync = 원래쓰기; fs.mkdirSync = 원래만들기; }
    assert.equal(단계, 2);
    assert.equal(웹.잠금주인읽기(폴더).열쇠, b.열쇠, '되돌아온 제 폴더에 주인 표시를 마저 썼다');
    assert.deepEqual(fs.readdirSync(폴더).sort(), [`${b.열쇠}.key`, 'owner.json'].sort());
    b.풀기();
    assert.equal(fs.existsSync(폴더), false);
  });
});

test('올리기 잠금 — 같은 잠금을 두 쪽이 풀어도(감시 · finally · 부르는 쪽) 그새 잡은 새 주인 것은 안 지운다 · 남의 프로세스가 쥔 판에도 내 열쇠로만 푼다(GA2)', async () => {
  await 잠금시험(async () => {
    const 폴더 = 웹.설정.폴더;
    const a = await 웹.올리기잠금('a', 60_000);
    assert.equal(웹.잠금풀기(폴더, a.열쇠), true, '첫 풀기');
    const b = await 웹.올리기잠금('b', 60_000);
    assert.equal(a.풀기(), false, 'a를 두 번째로 푸는 쪽 — 지금은 b의 잠금이라 내 열쇠 파일이 없다');
    assert.equal(웹.잠금주인읽기(폴더).열쇠, b.열쇠, 'b의 잠금은 그대로');
    assert.ok(fs.existsSync(path.join(폴더, `${b.열쇠}.key`)));
    assert.equal(b.풀기(), true);
    assert.equal(fs.existsSync(폴더), false);
  });
});

test('올리기 상한(주인 쪽) — 보내기 앞에 못 닿으면 실행기를 나무째 끄고 잠금을 풀어 「올리기 시간 넘김」(표시 없음 · 다시 보내도 된다), 누르기 직전에 풀면 그대로 답을 받는다', async () => {
  await 잠금시험(async (dir, 찍힘) => {
    Object.assign(웹.설정, { 에고: 가짜에고(dir), 상한: 600, 끄기여유: 300 });
    const 사진 = 쓰기(dir, '컷.jpg');
    const 작업 = (prompt, 이름) => 웹.작업만들기({ files: [사진], prompt, out: `${이름}.md` }, dir, 이름);
    const 멈춤 = 작업('멈춤', '멈춤답');
    const 끈 = 찍힌때(/실행기를 끄고 올리기 잠금을 푼다/);
    const t0 = Date.now();
    const r = await 웹.한건(멈춤, 1, '보내기', 'acct', [멈춤], { 이름: 'argonweb-t' });
    assert.equal(r.결과, '올리기 시간 넘김', JSON.stringify(r));
    assert.match(r.까닭, /상한 \d+분 안에 보내기 앞까지 못 갔다 — 실행기를 끄고 잠금을 풀었다\(보내지 않음/);
    // 끄는 때는 부르는 쪽 시계라 바빠도 0.9~1초(11-13 실측). 끈 뒤 끝나기까지(taskkill · 관 닫힘)는 바쁜 PC에서 1.8~25초라(한 번에 재면 20초를
    // 넘겨 깨졌다) 따로 넉넉히 — 나무끄기 30초 한도 + 관이 안 닫힐 때 15초를 넘지 않는다
    assert.ok(끈.때 && 끈.때 - t0 < 10_000, `상한 + 여유(0.9초) 뒤 곧 끈다(${끈.때 - t0}ms)`);
    assert.ok(Date.now() - 끈.때 < 60_000, `끈 뒤 곧 끝난다(${Date.now() - 끈.때}ms)`);
    assert.equal(fs.existsSync(웹.설정.폴더), false, '잠금을 풀었다');
    assert.equal(fs.existsSync(웹.표시경로(멈춤.out)), false, '보냄 표시가 없다 — 다시 보내도 된다');
    assert.ok(찍힘.some((l) => /올리기 시간 넘김 — 상한 \d\d:\d\d까지 보내기 앞에 못 가 실행기를 끄고/.test(l)), 찍힘.join('\n'));
    // 누르기 직전에 푸는 건 — 끄는 때(상한 + 끄기여유)를 가짜 ego가 뜨는 시간보다 한참 뒤로(실제 값 60초). 바쁜 PC에서는 cmd.exe → node가 뜨는 데만
    // 0.5~5초라(11-13 실측 · 한가할 때 0.06~0.26초) 상한 + 0.3초 안에 표시를 못 써 「올리기 시간 넘김」이 됐다(관련 시험 전체 실행에서만 깨짐).
    // 상한(0.6초)은 그대로라 풀 때 늘 「상한 - 1초」 뒤 — 표시를 보고 넘김으로 안 치는 갈래를 그대로 본다
    웹.설정.끄기여유 = 60_000;
    const 누름 = 작업('누름', '누름답');
    const r2 = await 웹.한건(누름, 1, '보내기', 'acct', [누름], { 이름: 'argonweb-t' });
    assert.equal(r2.결과, '받음', JSON.stringify(r2));
    assert.equal(fs.existsSync(웹.설정.폴더), false, '스크립트가 누르기 직전에 풀었다');
    assert.equal(fs.existsSync(웹.표시경로(누름.out)), false);
    // 읽기 · 파일 없는 보내기는 잠금을 쥐지 않는다(올리기가 없다)
    새주인쓰기(웹.설정.폴더, { pid: process.pid, 이름: 'other', 시각: new Date().toISOString(), 상한: new Date(Date.now() + 600_000).toISOString(), 열쇠: 'other' });
    const 글만 = 웹.작업만들기({ files: [], prompt: '누름', out: '글만.md' }, dir, '글만');
    fs.writeFileSync(웹.표시경로(글만.out), '{}');
    const r3 = await 웹.한건(글만, 1, '읽기', 'acct', [글만], { 이름: 'argonweb-t' });
    assert.equal(r3.결과, '보냄', `잠금 없이 바로 불렸다(가짜 ego가 「잠금 없이 불림」) — 표시가 있어 다시 보내지 않는다: ${JSON.stringify(r3)}`);
    assert.equal(주인읽기(웹.설정.폴더).열쇠, 'other', '남이 쥔 올리기 잠금을 기다리지 않고 그대로 둔다');
    const r4 = await 웹.한건({ ...글만, out: path.join(dir, '글만2.md') }, 1, '보내기', 'acct', [글만], { 이름: 'argonweb-t' });
    assert.equal(r4.결과, '없음', `파일 없는 보내기도 잠금 없이: ${JSON.stringify(r4)}`);
  });
});

test('올리기 상한(주인 쪽) — 스크립트가 마감에 스스로 그만두면 끄지 않고 「올리기 시간 넘김」, 마감 즈음 제 까닭으로 실패한 건은 「실패」 그대로(한 번 다시 한다)', async () => {
  await 잠금시험(async (dir, 찍힘) => {
    // 끄기여유는 실제 값(60초) — 가짜 ego가 늦게 떠도(바쁜 PC에서 0.5~5초, 11-13 실측) 스스로 풀기 전에 끄지 않게. 2초였을 때는 마감 + 2초 안에 못 떠
    // 꺼지거나(까닭이 바뀜 · 늦은실패가 「올리기 시간 넘김」) 1.8초 단언이 뜨는 시간을 쟀다. 끄기여유를 안 기다렸는지는 스크립트가 실패 줄을 찍고 푼 뒤
    // 그 절반 안에 끝났는지로 본다(그 사이는 바빠도 0.7~3.4초)
    Object.assign(웹.설정, { 에고: 가짜에고(dir), 상한: 500, 끄기여유: 60_000 });
    const 사진 = 쓰기(dir, '컷.jpg');
    const 작업 = (prompt) => 웹.작업만들기({ files: [사진], prompt, out: `${prompt}답.md` }, dir, prompt);
    const 받음 = 찍힌때(/"kind":"올리기넘김"/);
    const 감시 = await 웹.한건(작업('감시'), 1, '보내기', 'acct', [], { 이름: 'argonweb-t' });
    const 끝 = Date.now();
    assert.equal(감시.결과, '올리기 시간 넘김', JSON.stringify(감시));
    assert.match(감시.까닭, /마감까지 보내기 앞에 못 닿음/, '스크립트가 찍은 까닭 그대로');
    assert.ok(받음.때 && 끝 - 받음.때 < 웹.설정.끄기여유 / 2, `끄기여유(60초)를 기다리지 않았다 — 스크립트가 풀자 바로(실패 줄을 받고 ${끝 - 받음.때}ms)`);
    assert.ok(!찍힘.some((l) => /실행기를 끄고 올리기 잠금을 푼다/.test(l)), '실행기를 끄지 않았다');
    const 늦은실패 = await 웹.한건(작업('늦은실패'), 1, '보내기', 'acct', [], { 이름: 'argonweb-t' });
    assert.equal(늦은실패.결과, '실패', `마감 뒤에 풀렸어도 제 까닭(모드 단추)이 있으면 실패 — ${JSON.stringify(늦은실패)}`);
    assert.equal(fs.existsSync(웹.설정.폴더), false);
  });
});

test('올리기 시간 넘김 — 묶음을 멈추고(남은 건은 「안 함」) 보고에 남긴다, 종료 1', async () => {
  await 잠금시험(async (dir, 찍힘) => {
    Object.assign(웹.설정, { 에고: 가짜에고(dir), 상한: 400, 끄기여유: 200 });
    const 사진 = 쓰기(dir, '컷.jpg');
    const jobs = ['멈춤', '누름'].map((p, i) => 웹.작업만들기({ files: [사진], prompt: p, out: `답${i}.md` }, dir, `작업${i}`));
    const code = await 웹.돌리기(jobs, { _: [], 파일: [], 차례없이: true, u: '1', 계정: 'acct' }, '보내기');
    assert.equal(code, 1);
    const 글 = 찍힘.join('\n');
    assert.match(글, /아르곤웹 · 2건 — 받음 0 · 보냄\(답 기다림\) 0 · 올리기 시간 넘김 1 · 실패 0 · 건너뜀 0 · 안 함 1/);
    assert.match(글, /올리기 시간 넘김 {2}작업0 — 올리기가 상한/);
    assert.match(글, /안 함 {2}작업1 — 올리기가 상한/);
    assert.match(글, /멈춤: 올리기가 상한/);
    assert.equal(fs.existsSync(jobs[1].out), false, '뒤 작업은 보내지 않았다');
    assert.equal(fs.existsSync(웹.설정.폴더), false);
  });
});

// 페이지 스크립트를 가짜 ego 전역(listTaskSpaces · taskSpace)으로 돌린다 — 늦음 = { 공간 ms, 탭 ms }만큼 그 호출이 늦게 돌아오고, 첫 화면 이동은 영영 안 끝난다.
// 잠금 폴더는 잠금열쇠로 쥐어 두고 스크립트에는 열쇠를 준다. 돌아온 뒤 { 실패 줄, 닫은 탭 수, 탭 목록 · 이동 · 파일 넣기 부른 수, 보냄 표시 }
// 마감(JOB.upload.deadline)은 페이지 글을 만들고 몸을 컴파일한 뒤 돌리기 직전에 정해 globalThis.JOB으로 넣는다(스크립트는 첫 줄의 JOB을 돌 때 읽는다) — 준비 때
// 0.25초로 정하면 바쁜 PC에서 파일 읽기 · 컴파일만으로 마감을 넘겨 탭을 받기 전에 끝났다(닫을 탭 없음 · 11-13, 굶을 땐 한 번에 3.5초). 그래도 굶는 틈이 있어
// 1.5초. 기다림은 탭을 닫거나 스크립트가 끝나면 바로 그치니 넉넉히 — 1.5초였을 때 바쁜 PC에서 늦게 받은 탭을 닫기 전에 그쳤다
const 페이지돌려 = async ({ 열쇠, 잠금열쇠, 마감뒤 = 1500, 늦음 = {}, 기다림 = 마감뒤 + 10_000 }) => {
  const AsyncFunction = (async () => {}).constructor;
  const 앞 = { listTaskSpaces: globalThis.listTaskSpaces, taskSpace: globalThis.taskSpace, log: console.log };
  const dir = 임시();
  const lock = path.join(dir, 'upload.lock');
  const 마감 = Date.now() + 마감뒤;
  새주인쓰기(lock, { pid: process.pid, 이름: 't', 시각: new Date().toISOString(), 상한: new Date(마감).toISOString(), 열쇠: 잠금열쇠 });
  const job = { ...웹.작업만들기({ files: [쓰기(dir, '컷.jpg')], prompt: '질문', out: '답.md' }, dir, 't'), upload: { lock: lock.replace(/\\/g, '/'), key: 열쇠, deadline: 마감 } };
  const 찍힘 = [];
  const 셈 = { 닫음: 0, 탭목록: 0, 이동: 0, 파일넣기: 0 };
  // 이름(p1)이 있어야 새 탭을 연 뒤 남은 빈 탭을 보려고 탭 목록을 부른다(12-07 일마다 새 탭) — 그 목록이 마감 뒤에 늦게 오는 판을 본다
  const 쪽 = {
    label: 'p1', url: async () => 'about:blank', info: async () => ({}), cdp: async () => ({ windowId: 1, bounds: { windowState: 'normal' } }),
    goto: () => { 셈.이동 += 1; return new Promise(() => {}); }, close: async () => { 셈.닫음 += 1; }, screenshot: async () => {},
    waitForFileChooser: async () => ({ setFiles: async () => { 셈.파일넣기 += 1; } }),
  };
  globalThis.listTaskSpaces = async () => [{ name: 웹.기본공간, profileId: 웹.기본프로필 }];
  globalThis.taskSpace = async () => { await 잠시(늦음.공간 || 0); return { pages: async () => { 셈.탭목록 += 1; await 잠시(늦음.탭 || 0); return [쪽]; }, newPage: async () => 쪽 }; };
  console.log = (x) => { 찍힘.push(String(x)); };
  let 끝 = false;
  try {
    const 글 = 웹.페이지글(job, 1, '보내기', 'acct');
    const 첫줄 = 글.indexOf('\n');
    const 몸 = new AsyncFunction(글.slice(첫줄 + 1));
    const JOB = JSON.parse(글.slice(0, 첫줄).replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
    JOB.upload.deadline = Date.now() + 마감뒤;
    globalThis.JOB = JOB;
    몸().catch(() => {}).finally(() => { 끝 = true; });
    for (let t = 0; t < 기다림 && !끝 && !(셈.닫음 && 찍힘.length); t += 20) await 잠시(20);
    await 잠시(60);
  } finally { globalThis.listTaskSpaces = 앞.listTaskSpaces; globalThis.taskSpace = 앞.taskSpace; console.log = 앞.log; delete globalThis.JOB; }
  const 실패 = 찍힘.map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((x) => x && x.step === 'fail');
  return { lock, 실패, ...셈, 표시: fs.existsSync(웹.표시경로(job.out)) };
};

test('페이지 스크립트(올리기 마감) — 보내기 앞에 못 닿은 채 마감이 오면 「올리기넘김」을 찍고 잠금을 풀고 제 탭을 닫는다 · 남이 넘겨받은 잠금은 그대로', async () => {
  const 내것 = await 페이지돌려({ 열쇠: 'k1', 잠금열쇠: 'k1' });
  assert.ok(내것.닫음 >= 1, '마감에 제 탭을 닫아 하던 조작을 끊는다');
  assert.equal(내것.실패 && 내것.실패.kind, '올리기넘김');
  assert.equal(fs.existsSync(내것.lock), false, '내 열쇠 파일을 지우고 잠금을 푼다');
  assert.equal(내것.표시, false, '보냄 표시를 안 썼다');
  const 남의것 = await 페이지돌려({ 열쇠: 'k2', 잠금열쇠: 'taken' });
  assert.ok(남의것.닫음 >= 1);
  assert.ok(fs.existsSync(path.join(남의것.lock, 'taken.key')), '남이 넘겨받은 잠금(내 열쇠 파일이 없음)은 손대지 않는다');
});

test('페이지 스크립트(올리기 마감) — 공간 열기 · 탭 목록이 마감 뒤에 늦게 돌아와도 그 뒤로는 탭을 옮기거나 파일을 넣지 않는다(GA1)', async () => {
  const 공간늦음 = await 페이지돌려({ 열쇠: 'k1', 잠금열쇠: 'k1', 마감뒤: 150, 늦음: { 공간: 450 } });
  assert.equal(공간늦음.실패 && 공간늦음.실패.kind, '올리기넘김');
  assert.deepEqual([공간늦음.탭목록, 공간늦음.이동, 공간늦음.파일넣기], [0, 0, 0], '공간이 늦게 열려도 빈 탭을 고르지 않는다');
  assert.equal(fs.existsSync(공간늦음.lock), false);
  // 탭 목록은 마감 전에 부르고 마감 뒤에 받는다 — 0.15초 마감은 바쁜 PC에서 탭 목록을 부르기도 전에 울려 받은 탭이 없었다(11-13). 공간 늦음은 마감이 언제 와도 같다
  const 탭늦음 = await 페이지돌려({ 열쇠: 'k1', 잠금열쇠: 'k1', 마감뒤: 1500, 늦음: { 탭: 2500 } });
  assert.equal(탭늦음.실패 && 탭늦음.실패.kind, '올리기넘김');
  assert.deepEqual([탭늦음.이동, 탭늦음.파일넣기], [0, 0], '빈 탭이 늦게 와도 첫 화면으로 옮기지 않는다');
  assert.ok(탭늦음.닫음 >= 1, '늦게 받은 탭은 맨 끝 finally가 닫는다');
  assert.equal(탭늦음.표시, false);
});

test('올리기 기다림(11-08 사라짐 넷) — 고정 기다림은 큰 묶음만큼 더, 누르기 직전 끝 기다림 상한은 크기에 비례(150초까지)', () => {
  const MB = 1024 * 1024;
  assert.equal(웹.올리기뒤기다림(0, 1, false), 13_500, '작은 한 장은 그대로(12초 + 1.5초)');
  assert.equal(웹.올리기뒤기다림(2 * MB, 2, false), 15_000, '2MB까지는 더하지 않는다');
  assert.equal(웹.올리기뒤기다림(10.6 * MB, 5, false), 12_000 + 7_500 + 17_200, '구로 그림 넷 + 글 하나(10.6MB) — 17초 더');
  assert.equal(웹.올리기뒤기다림(10.1 * MB, 1, true), 12_000 + 1_500 + 15_000 + 16_200, '10번 영상 하나(10.1MB)');
  assert.equal(웹.올리기뒤기다림(500 * MB, 1, true) - (12_000 + 1_500 + 15_000), 60_000, '더하는 것은 1분까지');
  assert.equal(웹.올리기끝상한초(0), 30);
  assert.equal(웹.올리기끝상한초(10 * MB), 60);
  assert.equal(웹.올리기끝상한초(100 * MB), 150, '150초까지 — 그 뒤엔 그대로 보낸다');
  const 판단 = new Function(`${웹.판단머리()}\nreturn { 올리기뒤기다림, 올리기끝상한초 };`)();
  assert.equal(판단.올리기끝상한초(10 * MB), 60, '페이지 스크립트 앞에 붙는 판단 함수로 그대로 돈다');
  assert.equal(판단.올리기뒤기다림(10.1 * MB, 1, true), 웹.올리기뒤기다림(10.1 * MB, 1, true));
});

test('페이지 스크립트(올리기 끝 기다림) — 누르기 직전, 빙글 표시 · 꺼진 보내기 단추가 없어질 때까지 보고, 상한을 넘겨도 막지 않고 보낸다 · 기다린 초를 남긴다', async () => {
  const s = 페이지();
  const { 보내기 } = 갈래(s);
  const 자리 = (t) => { const i = 보내기.indexOf(t); assert.ok(i > 0, `보내기 갈래에서 「${t}」를 찾음`); return i; };
  const 지시문넣기 = 자리('await page.keyboard.insertText(prompt);');
  const 기다림 = 자리('const 상한초 = 올리기끝상한초(올릴바이트);');
  const 마감검사 = 자리('"올리기넘김");');
  assert.ok(지시문넣기 < 기다림 && 기다림 < 마감검사, '지시문을 넣은 뒤 · 마감 검사(누름 · 보냄 표시) 앞에서 기다린다');
  assert.match(보내기, /await page\.waitForTimeout\(올리기뒤기다림\(올릴바이트, files\.length, /, '썸네일 뒤 고정 기다림도 크기에 맞춘다');
  assert.match(s, /올릴바이트 \+= \(await fs\.stat\(f\)\)\.size/, '올릴 크기는 첨부 파일 크기 합');
  // 그 덩이를 그대로 떼어 가짜 화면으로 돌린다 — 빙글 표시 · 단추 상태를 차례로 돌려준다
  const 처음 = s.search(/if \(files\.length\) \{\r?\n\s*const 상한초 = 올리기끝상한초\(올릴바이트\);/);
  const 끝 = s.indexOf('\n', s.indexOf('step: "upload-wait"', 처음));
  assert.ok(처음 > 0 && 끝 > 처음);
  const 덩어리 = `${s.slice(처음, 끝)}\n}`;
  assert.doesNotMatch(덩어리, /fail\(/, '기다림은 실패로 끝내지 않는다(선택자가 다른 것을 잡아도 늦어질 뿐)');
  const AsyncFunction = (async () => {}).constructor;
  const { 올리기끝상한초 } = new Function(`${웹.판단머리()}\nreturn { 올리기끝상한초 };`)();
  const 돌려 = async (보임들, { MB = 1, 넘김 = false } = {}) => {
    const 기록 = [];
    let 물음 = 0, 쉼 = 0;
    const page = {
      evaluate: async () => 보임들[Math.min(물음++, 보임들.length - 1)],
      waitForTimeout: async () => { 쉼 += 1; },
    };
    await new AsyncFunction('page', 'files', '올릴바이트', '넘김', 'log', '올리기끝상한초', 덩어리)(page, ['a.jpg'], MB * 1024 * 1024, 넘김, (o) => 기록.push(o), 올리기끝상한초);
    return { 줄: 기록.find((x) => x.step === 'upload-wait'), 물음, 쉼 };
  };
  const 빙글 = (n, 꺼짐 = false) => ({ 빙글: n, 꺼짐 });
  const 사라짐 = await 돌려([빙글(2), 빙글(1), 빙글(0)]);
  assert.deepEqual([사라짐.줄.초, 사라짐.줄.빙글, 사라짐.쉼], [2, 0, 2], '빙글 표시가 없어지면 바로 누르러 간다');
  const 단추 = await 돌려([빙글(0, true), 빙글(0, true), 빙글(0, false)]);
  assert.deepEqual([단추.줄.초, 단추.줄.꺼짐], [2, false], '보내기 단추가 꺼져 있으면 켜질 때까지');
  const 바로 = await 돌려([빙글(0)]);
  assert.deepEqual([바로.줄.초, 바로.쉼], [0, 0], '올리기가 끝나 있으면 기다리지 않는다(초 0도 남긴다)');
  const 안사라짐 = await 돌려([빙글(1)], { MB: 10 });
  assert.equal(안사라짐.줄.상한초, 60);
  assert.equal(안사라짐.줄.초, 61, '상한(60초)을 다 본 뒤');
  assert.equal(안사라짐.줄.빙글, 1, '남은 빙글 표시를 기록에 남기고 그대로 보내러 간다(실패하지 않음)');
  assert.equal(안사라짐.줄.MB, 10);
  const 마감 = await 돌려([빙글(3)], { 넘김: true });
  assert.equal(마감.물음, 0, '마감 감시가 울렸으면 기다리지 않고 바로 마감 검사로 간다');
  // 11-13 — 빙글 표시가 없어도 진단 고리가 센 올리기 요청이 끝나지 않았으면 기다린다(고리가 없으면 -1 — 옛날처럼)
  const 올림 = (n) => ({ 빙글: 0, 꺼짐: false, 올리는중: n });
  const 요청 = await 돌려([올림(2), 올림(1), 올림(0)]);
  assert.deepEqual([요청.줄.초, 요청.줄.올리는중, 요청.쉼], [2, 0, 2], '올리기 요청이 다 끝나면 누르러 간다');
  const 고리없음 = await 돌려([올림(-1)]);
  assert.deepEqual([고리없음.줄.초, 고리없음.쉼], [0, 0], '고리가 없으면(-1) 기다리지 않는다');
  assert.match(보내기, /await 진단걸기\(true\);[^\n]*\r?\n\s*\/\/ 파일 올리기/, '진단 고리는 올리기 앞에서 건다(올리기 요청을 센다 · 새 보내기로 앞 상태를 비운다)');
  assert.ok(자리('await 진단걸기(true); // 올리기 요청도') < 자리('const chooserP = page.waitForFileChooser'));
});

test('페이지 스크립트(올리기 잠금) — 마감 검사 → 누름 → 보냄 표시 → clicking → 잠금 풀기 → 보내기 누르기, 맨 끝 finally가 감시를 끄고 푼다', () => {
  const s = 페이지();
  const { 보내기 } = 갈래(s);
  const 자리 = (t) => { const i = 보내기.indexOf(t); assert.ok(i > 0, `보내기 갈래에서 「${t}」를 찾음`); return i; };
  const 검사 = 자리('"올리기넘김");');
  const 누름 = 자리('누름 = true;');
  const 표시 = 자리('await writeMark(null)');
  const 찍음 = 자리('log({ step: "clicking"');
  const 풀기 = 자리('await 올리기풀기();');
  const 보냄 = 자리('page.click(\'loc=css:[aria-label="메시지 보내기"]\'');
  assert.ok(검사 < 누름 && 누름 < 표시 && 표시 < 찍음 && 찍음 < 풀기 && 풀기 < 보냄, '마감을 넘겼으면 표시를 쓰지 않고, 누르기 직전에 잠금을 넘긴다');
  assert.doesNotMatch(보내기.slice(검사, 누름), /await /, '마감 검사와 「누름」 사이에 await가 없다 — 감시가 끼어들지 못한다');
  const 푸는곳 = 덩이(s, 'const 올리기풀기 = async () => {');
  assert.match(푸는곳, /await fs\.unlink\(`\$\{up\.lock\}\/\$\{up\.key\}\.key`\); break;/, '내 열쇠 파일 지우기가 확인이다(한 사람만 지운다)');
  assert.ok(푸는곳.indexOf('fs.unlink(') < 푸는곳.indexOf('await fs.rename(up.lock, 무덤)') && 푸는곳.indexOf('await fs.rename(up.lock, 무덤)') < 푸는곳.indexOf('await fs.rm(무덤'), '열쇠 파일을 지운 뒤에만 폴더를 옮겨 지운다(경로째 지우지 않는다)');
  assert.match(푸는곳, /e\.code === "ENOENT"[^\n]*\) return;/, '내 열쇠 파일이 없으면(남이 넘겨받음) 손대지 않는다');
  assert.match(덩이(s, '감시 = setTimeout(() => {'), /^감시 = setTimeout\(\(\) => \{\r?\n\s*if \(누름\) return;/, '감시는 누른 뒤에는 아무것도 안 한다');
  assert.match(s, /\n\} finally \{\r?\n {2}if \(감시\) clearTimeout\(감시\);\r?\n {2}await 올리기풀기\(\);\r?\n {2}if \(넘김 && page\) await page\.close\(\)[^\n]*\r?\n(?: {2}\/\/[^\n]*\r?\n)* {2}else if \(page && !누름 && \(mode === "보내기" \|\| mode === "확인"\)\) \{[\s\S]*?\r?\n {2}\}\r?\n\}\s*$/, '맨 끝 finally — 어느 길로 끝나든 감시를 끄고 잠금을 풀고, 마감으로 그만뒀으면 제 탭을 닫고, 누르기 전에 끝난 보내기 · 확인은 입력창을 비운다');
  // 마감확인 — 공간 열기 뒤 · 빈 탭 뒤 · 첫 화면 뒤 · 올리기 앞 · 파일 넣기 앞(GA1)
  const 확인자리 = [...s.matchAll(/await 마감확인\(\);/g)].map((m) => m.index);
  const 앞에 = (t) => { const i = s.indexOf(t); assert.ok(i > 0, t); return 확인자리.some((k) => k < i && s.slice(k, i).split('\n').length <= 3); };
  for (const t of ['let s = await 첫화면();', 'let 업로드찾음 = await', 'await chooser.setFiles(files);']) assert.ok(앞에(t), `「${t}」 바로 앞에 마감확인`);
  assert.ok(확인자리.some((k) => k > s.indexOf('await taskSpace(space)') && k < s.indexOf('const 빈탭 = async')), '공간 열기 바로 뒤에 마감확인');
  assert.match(s, /\ntry \{\r?\n\/\/ profileId는/, '본문 첫 줄(공간 열기)부터 try 안');
  const j = 웹.작업만들기({ files: ['C:\\a\\컷.jpg'], prompt: 'p', out: 'C:\\a\\답.md' }, 'C:\\a', 't');
  const JOB = (x) => JSON.parse(웹.페이지글(x, 1, '보내기', 'acct').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.deepEqual(JOB({ ...j, upload: { lock: 'C:/t/upload.lock', key: 'k', deadline: 1 } }).upload, { lock: 'C:/t/upload.lock', key: 'k', deadline: 1 });
  assert.equal(JOB(j).upload, undefined, '잠금을 쥐지 않은 부름(읽기 · 오마주)에는 없다');
});

test('페이지 스크립트(사라짐 진단 · 11-13) — 보내기의 사라짐은 진단(vanished)을 남기고 옛 길대로 표시를 둔 채 끝난다(20분 뒤 읽기) · 받은 보내기는 요청 상태(net)를 남긴다', () => {
  const s = 페이지();
  const { 보내기 } = 갈래(s);
  assert.match(보내기, /if \(!J\.태스크\) \{ await 진단걸기\(\); await 누름표시\(\); \}\r?\n\s*await page\.click\('loc=css:\[aria-label="메시지 보내기"\]'/, '일반 채팅은 보내기 직전에 진단을 켜고, 태스크는 켜지 않는다');
  assert.match(덩이(s, 'const 진단읽기 = () => page.evaluate(() => {'), /올리는중누를때: /, '사라짐 진단에 누를 때 올리는 중이던 요청 수');
  assert.match(덩이(s, 'const 진단걸기 = (새보내기 = false) => page.evaluate((새) => {'), /const 올리기 = \(u\) => \/content-push\|\\\/upload\\\/\/\.test/, '올리기 요청(content-push · /upload/)도 센다');
  assert.match(보내기, /const r = await waitAnswer\(url, 0, true\);\r?\n\s*if \(!J\.태스크\) log\(\{ step: "net", \.\.\.받은진단\(await 진단읽기\(\)\) \}\);[^\n]*\r?\n\s*await finish\(r\.text, r\.url\);/, '일반 채팅에서만 요청 상태를 남긴다');
  const 기다림 = 덩이(s, 'const waitAnswer = async (url, 빈답마감 = 0, 사라짐진단 = false) => {');
  assert.match(기다림, /if \(사라짐 >= 3 && 사라짐진단 && !J\.태스크\) log\(\{ step: "vanished", \.\.\.\(await 진단읽기\(\)\) \}\);\r?\n\s*if \(사라짐 >= 3\) await fail\("보낸 글이 화면에서 사라지고[^"]*20분 뒤 「읽기」[^"]*", "사라짐"\);/, '사라진 태스크는 요청 진단 없이 보냄 표시를 유지한다');
  assert.doesNotMatch(s, /사라짐뒤확인|바로 = false|바로 \? 0 : releaseAfter/, '사라짐 바로 뒤 표시를 푸는 길은 없다 — 튕겨도 대화가 생긴 일(10-19) · GPT 검수 11-13');
  assert.match(덩이(s, 'const 사이드바에서읽기 = async (markId, claimed) => {'), /표시풀까\(표시, Date\.now\(\), 본, releaseAfter\)/, '표시 풀기는 늘 보낸 지 20분 뒤');
  assert.match(s, /const 받은진단 = \(d\) => \(\{ 망: \(d\.망 \|\| \[\]\)\.map\(\(\{ head, tail, \.\.\.x \}\) => x\), 올리는중누를때: /, '받은 보내기 net — 본문 빼고 · 누를 때 올리는 중이던 수');
  assert.ok(s.indexOf('const 진단읽기 = ') < s.indexOf('\ntry {'), '진단 함수는 맨 위 범위(답 기다리기가 본다)');
});

test('페이지 스크립트(진단 고리 · 11-13) — 같은 XHR 객체를 다시 써도 올리기 시작 · 끝 수가 맞고(듣기가 쌓이지 않음), 진행 중에 open을 다시 하면 앞 요청을 끝으로 센다 · 볼 요청만 적는다', () => {
  const s = 페이지();
  const 몸 = s.match(/const 진단걸기 = \(새보내기 = false\) => page\.evaluate\((\(새\) => \{[\s\S]*?\r?\n\}), 새보내기\)\.catch\(\(\) => \{\}\);/);
  assert.ok(몸, '진단걸기의 page.evaluate 함수');
  // 가짜 브라우저 — 고리가 원형을 바꿔 끼우는 XHR(듣기 · 이벤트 쏘기) · fetch · document · MutationObserver
  class 가짜XHR {
    constructor() { this.듣기 = {}; this.status = 0; this.responseText = ''; }
    addEventListener(k, f) { (this.듣기[k] ||= []).push(f); }
    쏘기(k) { for (const f of this.듣기[k] || []) f(); }
    open() {}
    send() {}
  }
  const window = { fetch: async () => ({ status: 200 }) };
  const 환경 = { window, XMLHttpRequest: 가짜XHR, document: { body: {}, querySelectorAll: () => [] }, MutationObserver: class { observe() {} } };
  const 걸기 = new Function(...Object.keys(환경), `return (${몸[1]});`)(...Object.values(환경));
  걸기(false);
  const 올리는중 = () => window.__synkUp.시작 - window.__synkUp.끝;
  const 올림 = 'https://content-push.googleapis.com/upload/';
  const x = new 가짜XHR();
  x.open('POST', 올림); x.send();
  assert.equal(올리는중(), 1);
  x.status = 200; x.쏘기('loadend');
  assert.equal(올리는중(), 0);
  x.open('POST', `${올림}?n=2`); x.send();
  assert.equal(올리는중(), 1, '같은 객체로 둘째 올리기 — 진행 중');
  x.쏘기('loadend');
  assert.equal(올리는중(), 0, '듣기가 쌓이지 않아 끝은 한 번만 는다');
  x.open('POST', `${올림}?n=3`); x.send();
  x.open('POST', `${올림}?n=4`);
  assert.equal(올리는중(), 0, '진행 중에 open을 다시 하면 앞 요청은 끝으로 센다(이벤트 없이 끊긴다)');
  x.send(); x.쏘기('loadend');
  assert.deepEqual(window.__synkUp, { 시작: 4, 끝: 4 });
  assert.deepEqual(window.__synkNet.filter((r) => r.u === 'upload').map((r) => r.err || ''), ['', '', 'reopen', '']);
  const y = new 가짜XHR();
  y.open('POST', 'https://gemini.google.com/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate?bl=x'); y.send();
  y.status = 429; y.responseText = ')]}\'\n[["er",null,null,null,null,429]]'; y.쏘기('loadend');
  const 보냄 = window.__synkNet.find((r) => r.u === 'StreamGenerate');
  assert.deepEqual([보냄.status, 보냄.len > 0, /429/.test(보냄.tail)], [429, true, true], '보내기 요청은 상태 · 응답 앞뒤를 적는다');
  // 11-13 03:33 사라짐에서 찾은 실제 보내기 · 답 길 — geminiweb-pa …/processSession(XHR) 응답 앞뒤도 적는다
  const p = new 가짜XHR();
  p.open('POST', 'https://geminiweb-pa.clients6.google.com/$rpc/google.internal.x.v1.Service/processSession'); p.send();
  p.status = 200; p.responseText = '[["e",4,null,null,"RESOURCE_EXHAUSTED"]]'; p.쏘기('loadend');
  const 세션 = window.__synkNet.find((r) => r.u === 'processSession');
  assert.deepEqual([세션.status, /RESOURCE_EXHAUSTED/.test(세션.tail)], [200, true], 'processSession은 상태 · 응답 앞뒤를 적는다');
  const z = new 가짜XHR(); z.open('GET', 'https://gemini.google.com/app/other'); z.send(); z.쏘기('loadend');
  assert.equal(window.__synkNet.length, 6, '볼 요청(보내기 · 답 · 올리기)만 적는다');
  window.__synkClick = Date.now() - 61_000;
  const 늦은 = new 가짜XHR(); 늦은.open('POST', 'https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=x'); 늦은.send(); 늦은.쏘기('loadend');
  const 늦은올림 = new 가짜XHR(); 늦은올림.open('POST', 올림); 늦은올림.send(); 늦은올림.쏘기('loadend');
  assert.equal(window.__synkNet.length, 6, '누른 뒤 60초가 지난 요청은 적지 않는다(누르기 언저리 기록을 지킨다)');
  assert.deepEqual(window.__synkUp, { 시작: 4, 끝: 4 }, '적지 않은 올리기는 셈에도 안 든다');
  // 같은 문서를 다음 보내기가 다시 쓴다(빈탭이 사라진 탭을 다시 씀) — 앞 보내기의 누른 때 · 셈 · 기록을 비우고 세대를 올린다
  window.__synkClick = 0;
  const 앞올림 = new 가짜XHR(); 앞올림.open('POST', 올림); 앞올림.send();
  assert.equal(올리는중(), 1, '앞 보내기의 올리기가 아직 진행 중');
  window.__synkClick = Date.now() - 61_000;
  걸기(true);
  assert.deepEqual([window.__synkUp, window.__synkClick, window.__synkNet.length, window.__synkGen], [{ 시작: 0, 끝: 0 }, 0, 0, 2]);
  앞올림.쏘기('loadend');
  assert.equal(올리는중(), 0, '앞 세대 요청이 늦게 끝나도 새 셈에 안 든다(음수가 안 된다)');
  const 새올림 = new 가짜XHR(); 새올림.open('POST', 올림); 새올림.send();
  assert.equal(올리는중(), 1, '앞 보내기의 누른 때가 지워져 새 올리기를 센다');
  새올림.쏘기('loadend');
  assert.deepEqual([window.__synkUp, window.__synkNet.length], [{ 시작: 1, 끝: 1 }, 1]);
  걸기(false);
  assert.equal(window.__synkNet.length, 1, '누르기 바로 앞에서 다시 불러도(새보내기 아님) 비우지 않는다');
});

test('페이지 스크립트(진단 읽기 · 11-13) — 고리에 안 잡히는 보내기 요청도 브라우저 자원 타이밍에서 읽는다(주소 · 누른 뒤 시작 · 걸린 시간 · 응답 상태), 볼 요청만', () => {
  const s = 페이지();
  const 몸 = s.match(/const 진단읽기 = \(\) => page\.evaluate\((\(\) => \{[\s\S]*?\r?\n\})\)\.catch\(\(e\) => \(\{ 진단못함/);
  assert.ok(몸, '진단읽기의 page.evaluate 함수');
  const window = { __synkClick: 10_000, __synkNet: [], __synkToast: ['문제가 발생했습니다'], __synkUpAtClick: 0, __synkUp: { 시작: 1, 끝: 1 } };
  const 항목 = [
    { name: 'https://content-push.googleapis.com/upload/?upload_id=x', startTime: 8_000, duration: 600, responseStatus: 200, transferSize: 120, initiatorType: 'xmlhttprequest' },
    { name: 'https://www.gstatic.com/x.js', startTime: 9_000, duration: 10, responseStatus: 200, transferSize: 1, initiatorType: 'script' },
    { name: 'https://gemini.google.com/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate?bl=x&rt=c', startTime: 10_500, duration: 800, responseStatus: 429, transferSize: 300, initiatorType: 'fetch' },
  ];
  항목.push(
    { name: 'https://gemini.google.com/_/BardChatUi/data/NewSendName?x=1', startTime: 10_200, duration: 900, responseStatus: 0, transferSize: 0, initiatorType: 'fetch' },
    { name: 'https://play.google.com/log?format=json', startTime: 12_000, duration: 50, responseStatus: 200, transferSize: 20, initiatorType: 'beacon' },
    { name: 'https://gemini.google.com/_/BardChatUi/data/Late?x=1', startTime: 80_000, duration: 50, responseStatus: 200, transferSize: 20, initiatorType: 'fetch' },
  );
  const performance = { timeOrigin: 0, getEntriesByType: (k) => (k === 'resource' ? 항목 : []) };
  const location = { host: 'gemini.google.com' };
  const 읽기 = (perf) => new Function('window', 'performance', 'location', `return (${몸[1]})();`)(window, perf, location);
  const d = 읽기(performance);
  assert.deepEqual(d.자원, [
    { u: 'upload', 누른뒤시작: -2000, ms: 600, status: 200, 받은: 120, 종류: 'xmlhttprequest' },
    { u: 'NewSendName', 누른뒤시작: 200, ms: 900, status: 0, 받은: 0, 종류: 'fetch' },
    { u: 'StreamGenerate', 누른뒤시작: 500, ms: 800, status: 429, 받은: 300, 종류: 'fetch' },
    { u: 'play.google.com/log', 누른뒤시작: 2000, ms: 50, status: 200, 받은: 20, 종류: 'beacon' },
  ], '누르기 언저리 창 안의 이름이 맞는 것 · 요청 꼴(이름이 바뀐 보내기 요청 · 구글 밖은 호스트)을 시간 순으로 — 스크립트 · 창 밖은 뺀다');
  // 11-13 실물 꼴 — 페이지 열기(누르기 42초 전) 잡음 마흔 개 · 답을 기다리는 동안(누른 뒤 30초) batchexecute 서른다섯 개가 있어도 누르기 언저리를 남긴다
  const 붐빔 = [
    ...Array.from({ length: 40 }, (_, i) => ({ name: 'https://gemini.google.com/_/BardChatUi/cspreport/fine-allowlist', startTime: -32_000 + i, duration: 100, responseStatus: 204, transferSize: 300, initiatorType: 'other' })),
    ...항목,
    ...Array.from({ length: 35 }, (_, i) => ({ name: 'https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=y', startTime: 40_000 + i, duration: 200, responseStatus: 200, transferSize: 440, initiatorType: 'fetch' })),
  ].sort((a, b) => a.startTime - b.startTime);
  const 붐빈 = 읽기({ timeOrigin: 0, getEntriesByType: () => 붐빔 });
  assert.equal(붐빈.자원.length, 30);
  assert.deepEqual(붐빈.자원.slice(0, 4).map((x) => x.u), ['upload', 'NewSendName', 'StreamGenerate', 'play.google.com/log'], '누른 때에 가까운 것부터 — 페이지 열기 잡음은 창 밖');
  assert.ok(!붐빈.자원.some((x) => x.u === 'fine-allowlist'));
  const 누름모름 = new Function('window', 'performance', 'location', `return (${몸[1]})();`)({ ...window, __synkClick: 0 }, performance, location);
  assert.deepEqual(누름모름.자원.map((x) => x.u), ['upload', 'StreamGenerate'], '누른 때를 모르면 이름이 맞는 것만');
  assert.deepEqual([d.올리는중누를때, d.알림, d.새로뜸], [0, ['문제가 발생했습니다'], false]);
  const 고장 = 읽기({ timeOrigin: 0, getEntriesByType: () => { throw new Error('없음'); } });
  assert.equal(고장.자원[0].못읽음, '없음', '자원 타이밍을 못 읽어도 나머지 진단은 남긴다');
});

// ── 11-11 카본 고르기(유호님 「제미나이 관련한 검수나 이미지 생성 · 딥리서치 전부 카본(max)」) ──
test('카본 판단 — 사고 수준 단계 순위(max > 높음 · 최고가 > 보통 > 낮음), 가장 높은 단계, 모드 칸 대조', () => {
  assert.equal(웹.수준순위('Max\n가장 깊게 생각'), 3);
  assert.equal(웹.수준순위('최대'), 3);
  assert.equal(웹.수준순위('최고'), 3);
  assert.equal(웹.수준순위('최고가'), 2, '10-19 판의 「최고가」는 「높음」 자리');
  assert.equal(웹.수준순위('높음(매우 철저함)'), 2);
  assert.equal(웹.수준순위('보통'), 1);
  assert.equal(웹.수준순위('낮음\n빠른 응답'), 0);
  assert.equal(웹.수준순위('사고 수준\n높음'), -1, '하위 메뉴를 여는 항목은 단계가 아니다');
  assert.equal(웹.수준순위('4 Carbon'), -1);
  assert.deepEqual(웹.가장높은수준(['4 Carbon', '사고 수준\n높음', '낮음', '보통', '높음\n매우 철저함', 'Max\n가장 깊게']), { 글: 'Max', 순위: 3, 차례: 5 });
  assert.deepEqual(웹.가장높은수준(['최저가', '보통', '최고가']), { 글: '최고가', 순위: 2, 차례: 2 }, 'max가 없는 판은 그 판의 가장 높은 단계');
  assert.equal(웹.가장높은수준(['4 Carbon', '4 Argon', '사고 수준']), null);
  assert.equal(웹.카본인가('모드 선택 도구 열기, 현재 카본 높음 모드 사용 중'), true);
  assert.equal(웹.카본인가('모드 선택 도구 열기, 현재 Carbon Max 모드 사용 중'), true);
  assert.equal(웹.카본인가('모드 선택 도구 열기, 현재 Argon 높음 모드 사용 중'), false);
  assert.equal(웹.카본모드맞나('모드 선택 도구 열기, 현재 카본 Max 모드 사용 중', 'Max'), true);
  assert.equal(웹.카본모드맞나('모드 선택 도구 열기, 현재 카본 높음 모드 사용 중', 'Max'), false, 'max가 있는데 높음이면 아니다');
  assert.equal(웹.카본모드맞나('모드 선택 도구 열기, 현재 Argon Max 모드 사용 중', 'Max'), false);
  assert.equal(웹.카본모드맞나('모드 선택 도구 열기, 현재 카본 높음 모드 사용 중', null), false, '단계를 못 읽었으면 맞다고 하지 않는다');
  const 판단 = new Function(`${웹.판단머리()}\nreturn { 수준순위, 가장높은수준, 카본모드맞나, 카본인가 };`)();
  assert.deepEqual(판단.가장높은수준(['낮음', 'Max']), 웹.가장높은수준(['낮음', 'Max']), '페이지 스크립트에 소스째 붙는다');
});

// 가짜 Gemini 화면 — 모드 칸은 지금 모델 · 단계로 그리고, 모드 메뉴 · 사고 수준 하위 메뉴 · 항목 누르기를 흉내 낸다.
// 메뉴 글은 11-11 실물 꼴(설명 다음 모델 이름 · 「단계 + 설명」)을 따른다. 실물 아르곤의 단계는 「낮음 · 보통 · 높음」이고, Max는 있다고 치고 본 갈래다.
// 11-12 새 계정 꼴: 위치창 = 「정확한 위치를 사용하시겠습니까?」 창이 떠 있어 모드 단추를 가린다, 모드단추늦음 = 모드 단추 첫 n번 누르기가 시간 초과.
// 입력창 글(화.글)은 insertText로 늘고 ControlOrMeta+a → Backspace로 빈다.
const 카본화면 = ({ 모델 = 'Argon', 단계 = '높음', 단계들 = ['낮음\nFast and efficient', '보통\n균형 잡힌 깊이', '높음\n매우 철저함', 'Max\n가장 깊게'], 칸 = null, 위치창 = false, 모드단추늦음 = 0 } = {}) => {
  const 화 = { 모델, 단계, 메뉴: false, 하위: false, 표시: {}, 누름: [], 위치창, 늦음: 모드단추늦음, 글: '', 전체: false };
  const 항목 = (t) => ({ innerText: t, getBoundingClientRect: () => ({ width: 100, height: 20 }), setAttribute: (k, v) => { 화.표시[v] = t; }, removeAttribute: () => {} });
  const 모드칸 = () => (칸 ? 칸(화) : `모드 선택 도구 열기, 현재 ${화.모델} ${화.단계} 모드 사용 중`);
  const 단추 = (t) => ({ innerText: t, getAttribute: () => null, setAttribute: (k, v) => { 화.표시[v] = t; } });
  const 편집 = { get innerText() { return 화.글; } };
  const doc = {
    body: { innerText: '' },
    querySelector: (s) => (s.includes('Gemini 프롬프트 입력') ? 편집 : null),
    querySelectorAll(s) {
      if (s === 'button') return [{ getAttribute: () => 모드칸() }, { getAttribute: () => '업로드 및 도구' }];
      if (s === '[aria-label]') return [{ getAttribute: () => 'Google 계정: acct@example.test' }];
      if (s.startsWith('[data-synk=')) return [];
      if (s.includes('[role=dialog]')) {
        return 화.위치창 ? [{ innerText: '정확한 위치를 사용하시겠습니까?\n닫기\n정확한 위치 사용', getBoundingClientRect: () => ({ width: 300, height: 200 }), querySelectorAll: (q) => (q === 'button' ? [단추('닫기'), 단추('정확한 위치 사용')] : []) }] : [];
      }
      if (s.includes('gem-menu-item')) return [...(화.메뉴 ? ['Quick answers\n3.5 Flash-Lite', '무엇이든 도움을 받으세요\n3.8 Flash', 'Code & analysis\n4 Argon', 'Most complex work\n4 카본', '사고 수준'] : []), ...(화.하위 ? 단계들 : [])].map(항목);
      return [];
    },
  };
  const 닫기 = () => { 화.메뉴 = false; 화.하위 = false; };
  const page = {
    url: async () => 'https://gemini.google.com/u/1/app', info: async () => ({}), cdp: async () => ({ windowId: 1, bounds: { windowState: 'normal' } }),
    goto: async () => {}, waitForTimeout: async () => {}, screenshot: async () => {}, close: async () => { 화.닫힘 = true; },
    click: async (sel) => {
      화.누름.push(sel);
      if (sel.includes('loc-close')) { if (화.표시['loc-close'] === '닫기') 화.위치창 = false; return; }
      if (sel.includes('모드 선택 도구 열기') && 화.위치창) throw new Error('<div> intercepts pointer events');
      if (sel.includes('모드 선택 도구 열기') && 화.늦음 > 0) { 화.늦음 -= 1; throw new Error('Timeout 15000ms exceeded'); }
      if (sel.includes('모드 선택 도구 열기')) 화.메뉴 = true;
      else if (sel.includes('data-synk="carbon"')) { 화.모델 = '카본'; 닫기(); }
      else if (sel.includes('data-synk="think"')) 화.하위 = true;
      else if (sel.includes('data-synk="lvl"')) { 화.단계 = 화.표시.lvl.split('\n')[0]; 닫기(); }
    },
    keyboard: {
      insertText: async (x) => { 화.글 += x; },
      press: async (k) => { if (k === 'Escape') 닫기(); if (k === 'ControlOrMeta+a') 화.전체 = true; if (k === 'Backspace' && 화.전체) { 화.글 = ''; 화.전체 = false; } },
    },
    evaluate: async (fn, arg) => new Function('document', 'location', 'arg', `return (${fn.toString()})(arg);`)(doc, { href: 'https://gemini.google.com/u/1/app', pathname: '/u/1/app' }, arg),
  };
  return { 화, page };
};
// 덧은 JOB에 더할 칸(12-05 수준 — 확인 부름에는 페이지글이 수준을 안 붙이니 첫 줄의 JOB에 직접 더한다)
const 확인돌리기 = async (화면, 덧 = null) => {
  const dir = 임시();
  const job = { 이름: '계정 확인', files: [], prompt: '', out: path.join(dir, '확인.md'), shots: dir, space: 웹.기본공간, head: '계정 확인', answerMin: 1 };
  const steps = [];
  const old = { taskSpace: globalThis.taskSpace, listTaskSpaces: globalThis.listTaskSpaces, JOB: globalThis.JOB, log: console.log };
  globalThis.listTaskSpaces = async () => [{ name: 웹.기본공간, profileId: 웹.기본프로필 }];
  globalThis.taskSpace = async () => ({ pages: async () => [], newPage: async () => 화면.page });
  console.log = (s) => steps.push(JSON.parse(s));
  try {
    const AsyncFunction = (async () => {}).constructor;
    let 오류 = null;
    let 글 = 웹.페이지글(job, 1, '확인', 'acct');
    if (덧) 글 = 글.replace(/^globalThis\.JOB = (.*);$/m, (m, j) => `globalThis.JOB = ${JSON.stringify({ ...JSON.parse(j), ...덧 })};`);
    try { await new AsyncFunction(글)(); } catch (e) { 오류 = e; }
    return { steps, 오류 };
  } finally {
    globalThis.taskSpace = old.taskSpace; globalThis.listTaskSpaces = old.listTaskSpaces; globalThis.JOB = old.JOB; console.log = old.log;
  }
};

test('페이지 스크립트(카본 고르기) — 확인은 보내기 없이 아르곤 → 카본, 사고 수준 하위 메뉴의 가장 높은 단계(Max)까지 고르고 닫는다', async () => {
  const 화면 = 카본화면();
  const { steps, 오류 } = await 확인돌리기(화면);
  assert.equal(오류, null, 오류 && 오류.message);
  const 모드 = steps.find((x) => x.step === 'mode');
  assert.deepEqual([모드.level, 모드.rank], ['Max', 3]);
  assert.match(모드.mode, /현재 카본 Max 모드/);
  assert.deepEqual(steps.find((x) => x.step === 'levels').단계, ['낮음', '보통', '높음', 'Max']);
  assert.ok(steps.some((x) => x.step === 'done'));
  assert.equal(화면.화.닫힘, true);
  assert.ok(화면.화.누름.some((s) => s.includes('data-synk="carbon"')), '모델을 카본으로 바꿨다');
  assert.ok(!화면.화.누름.some((s) => /메시지 보내기|파일 업로드/.test(s)), '확인은 올리거나 보내지 않는다');
});

test('페이지 스크립트(카본 고르기) — max가 없는 판은 그 판의 가장 높은 단계, 이미 카본이면 모델은 그대로', async () => {
  const 화면 = 카본화면({ 모델: '카본', 단계: '보통', 단계들: ['낮음', '보통', '높음\n매우 철저함'] });
  const { steps, 오류 } = await 확인돌리기(화면);
  assert.equal(오류, null, 오류 && 오류.message);
  assert.deepEqual([steps.find((x) => x.step === 'mode').level, steps.find((x) => x.step === 'mode').rank], ['높음', 2]);
  assert.ok(!화면.화.누름.some((s) => s.includes('data-synk="carbon"')), '이미 카본이면 모델 항목을 누르지 않는다');
});

test('페이지 스크립트(카본 고르기 12-05) — JOB.수준이 「보통」이면 가장 높은 단계 대신 보통을 고르고, 하위 메뉴에 보통이 없으면 높은 단계로 물러서지 않고 멈춘다', async () => {
  const 화면 = 카본화면();
  const { steps, 오류 } = await 확인돌리기(화면, { 수준: '보통' });
  assert.equal(오류, null, 오류 && 오류.message);
  const 모드 = steps.find((x) => x.step === 'mode');
  assert.deepEqual([모드.level, 모드.rank], ['보통', 1]);
  assert.match(모드.mode, /현재 카본 보통 모드/);
  assert.deepEqual([steps.find((x) => x.step === 'levels').고름, steps.find((x) => x.step === 'levels').바람], ['보통', '보통']);
  const 없음 = 카본화면({ 단계들: ['낮음', '높음\n매우 철저함', 'Max\n가장 깊게'] });
  const 막힘 = await 확인돌리기(없음, { 수준: '보통' });
  assert.ok(막힘.오류, '멈춘다');
  assert.match(막힘.오류.message, /모드가 카본 · 사고 수준 「보통」\(하위 메뉴에서 단계를 못 읽음\)가 아님/);
  assert.notEqual(없음.화.단계, 'Max', '가장 높은 단계를 누르지 않는다');
  const 그냥 = await 확인돌리기(카본화면());
  assert.equal(그냥.steps.find((x) => x.step === 'levels').바람, undefined, '수준이 없으면 예전 그대로(가장 높은 단계)');
});

test('페이지 스크립트(카본 고르기) — 모드 칸에 고른 단계가 안 보이면 맞다고 하지 않고 멈춘다(보내지 않음)', async () => {
  const 화면 = 카본화면({ 칸: (화) => `모드 선택 도구 열기, 현재 ${화.모델} 모드 사용 중` });
  const { steps, 오류 } = await 확인돌리기(화면);
  assert.ok(오류, '멈춘다');
  assert.match(오류.message, /모드가 카본 · 사고 수준 가장 높은 단계\(Max\)가 아님/);
  assert.ok(!steps.some((x) => x.step === 'done'));
});

test('답 기다림(12-16) — 보내기는 20분, 읽기 · 확인은 12분, 작업이 answerMin을 주면 그 값', () => {
  // 12-11~12-16 기록: 보낸 1,162건 가운데 132건이 12분에 「늦음」으로 끝났고 83건은 끝내 답을 받지 못했다(몇 분 뒤 답이 와 있어도 부르는 쪽은 이미 다른 길로 갔다)
  const dir = 임시();
  const j = 웹.작업만들기({ prompt: '질문', out: '답.md' }, dir, 't');
  const JOB = (job, mode) => JSON.parse(웹.페이지글(job, 1, mode, 'acct').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.deepEqual(['보내기', '읽기', '확인'].map((m) => JOB(j, m).answerMin), [20, 12, 12]);
  assert.deepEqual(['보내기', '읽기'].map((m) => JOB({ ...j, answerMin: 7 }, m).answerMin), [7, 7]);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'tools', '아르곤웹.js'), 'utf8'), /const 상한 = \(mode === '확인' \? 5 : 답기다림분\(job, mode\) \+ 18\) \* 60_000;/, '실행기를 끄는 상한도 답 기다림을 따라 늘어난다');
});

// ── 새 화면(12-16 밤 a · e 줄) — 실물에서 뜬 구조를 옮긴 가짜 화면(tests/lib/제미나이새화면.js)에서 페이지 스크립트를 처음부터 끝까지 돌린다
const 새화면돌리기 = async (화면, job, mode) => {
  const steps = [];
  const old = { taskSpace: globalThis.taskSpace, listTaskSpaces: globalThis.listTaskSpaces, JOB: globalThis.JOB, log: console.log };
  globalThis.listTaskSpaces = async () => [{ name: 웹.기본공간, profileId: 웹.기본프로필 }];
  globalThis.taskSpace = async () => ({ pages: async () => [], newPage: async () => 화면.page });
  console.log = (s) => steps.push(JSON.parse(s));
  try {
    let 오류 = null;
    try { await new ((async () => {}).constructor)(웹.페이지글(job, 9, mode, 'acct'))(); } catch (e) { 오류 = e; }
    return { steps, 오류 };
  } finally { globalThis.taskSpace = old.taskSpace; globalThis.listTaskSpaces = old.listTaskSpaces; globalThis.JOB = old.JOB; console.log = old.log; }
};
const 새화면답 = () => [칸('p', {}, '첫 문장입니다.'), 칸('div', {}, 칸('div', {}, 칸('span', {}, 'JSON'), 칸('button', { 'aria-label': '코드 다운로드' }, 그림('arrow_circle_down')), 칸('button', { 'aria-label': '코드 복사' }, 그림('content_copy'))), 칸('pre', {}, '{"판정":"통과"}'))];

test('새 화면(12-16) 보내기 — 「+」 메뉴로 사진 · 글 · 영상을 올리고 지시문을 보내, 단추 그림 글자가 섞이지 않은 답을 받는다', async () => {
  const dir = 임시();
  const 화면 = 새화면({ 답: 새화면답() });
  const job = 웹.작업만들기({ files: [쓰기(dir, '컷.jpg'), 쓰기(dir, '자료.txt'), 쓰기(dir, '영상.mp4')], prompt: '# 물음\n\n첨부를 보고 답한다.', out: '답.md' }, dir, '새화면');
  const { steps, 오류 } = await 새화면돌리기(화면, job, '보내기');
  assert.equal(오류, null, 오류 && 오류.message);
  assert.deepEqual([화면.화.모델, 화면.화.수준], ['카본', '높음'], '모델 · 사고 수준도 새 메뉴에서 고른다');
  const 올림 = steps.find((x) => x.step === 'uploaded');
  assert.deepEqual([올림.사진영상, 올림.글], [2, 1], '사진은 미리보기로, 미리보기가 없는 영상은 칸의 단추 이름으로, 글 파일은 이름으로');
  assert.equal(steps.find((x) => x.step === 'upload-wait').빙글, 0, '「… 업로드 중」 표시가 없어진 뒤에 누른다');
  assert.match(화면.화.보낸글, /첨부를 보고 답한다\.$/);
  const 글 = fs.readFileSync(job.out, 'utf8');
  assert.match(글, /첫 문장입니다\.\n+JSON\n+\{"판정":"통과"\}/);
  assert.doesNotMatch(글, /thumb_up|thumb_down|content_copy|refresh|more_horiz|arrow_circle_down/, '단추 그림 글자는 답이 아니다');
  assert.equal(화면.doc.querySelectorAll('[data-test-id="model-response"] [aria-hidden="true"]').every((e) => e.style.display === ''), true, '감춘 그림 글자를 되돌렸다');
  assert.ok(steps.some((x) => x.step === 'done'));
  assert.equal(fs.existsSync(웹.표시경로(job.out)), false, '받으면 보냄 표시를 지운다');
  assert.equal(화면.화.닫힘, true);
});

test('새 화면(12-24) 올리기 — 메뉴 이름이 「파일」로 바뀐 계정에서도 글 파일을 올리고 답을 받는다', async () => {
  const dir = 임시();
  const 화면 = 새화면({ 답: 새화면답(), 이름바꿈: { 올리기: ['파일', '파일. 문서, 데이터, 코드 파일'] } });
  const job = 웹.작업만들기({ files: [쓰기(dir, '자료.txt')], prompt: '첨부를 보고 답한다.', out: '답.md' }, dir, '새이름');
  const { steps, 오류 } = await 새화면돌리기(화면, job, '보내기');
  assert.equal(오류, null, 오류 && 오류.message);
  assert.equal(steps.find((x) => x.step === 'uploaded').글, 1);
  assert.match(fs.readFileSync(job.out, 'utf8'), /첫 문장입니다/);
});

test('새 화면(12-17) 답 상태 — 생각하는 동안의 「생각하는 중…」은 멈춤 단추가 안 보여도 답이 아니고, 끝났는데 글이 없으면 2분 만에 빈 답으로 끝낸다', async () => {
  const dir = 임시();
  const job = (n) => 웹.작업만들기({ files: [쓰기(dir, `컷${n}.jpg`)], prompt: '첨부를 보고 답한다.', out: `답${n}.md` }, dir, `상태${n}`);
  // 멈춤 단추가 없는 채 60초 넘게 「생각하는 중…」이다가 답이 온다(기다림 40번째) — 그 글을 답으로 저장하지 않는다
  const 생각 = 새화면({ 답: 새화면답(), 답늦음: 40, 중지숨김: true });
  const 받음 = await 새화면돌리기(생각, job(1), '보내기');
  assert.equal(받음.오류, null, 받음.오류 && 받음.오류.message);
  assert.match(fs.readFileSync(path.join(dir, '답1.md'), 'utf8'), /첫 문장입니다/);
  assert.ok(받음.steps.some((x) => x.step === 'busy-label' && x.label === '답 상태 pending'), '무엇을 보고 기다렸는지 남긴다');
  const 빈 = 새화면({ 답: [] });
  const 비었다 = await 새화면돌리기(빈, job(2), '보내기');
  assert.match(비었다.오류.message, /^답 몸이 비었다/);
  assert.equal(비었다.steps.find((x) => x.step === 'fail').kind, '빈답');
  assert.equal(fs.existsSync(path.join(dir, '답2.md')), false);
  assert.equal(fs.existsSync(웹.표시경로(path.join(dir, '답2.md'))), true, '보냄 표시는 두어 20분 뒤 읽기가 본다');
});

test('새 화면(12-16) 읽기 — 보냄 표시의 대화를 사이드바에서 열어 답을 받고, 지시문이 다른 대화는 집지 않는다', async () => {
  const dir = 임시();
  const job = 웹.작업만들기({ files: [쓰기(dir, '컷.jpg')], prompt: '첨부를 보고 어느 쪽이 나은지 답한다.', out: '답.md' }, dir, '새화면읽기');
  const 대화들 = [{ id: 'aa11', 제목: '남의 대화', 물음: '첨부를 보고 다른 것을 답한다.', 파일: ['컷.jpg'], 답: [칸('p', {}, '남의 답')] }, { id: 'bb22', 제목: '이 작업', 물음: job.prompt, 파일: ['컷.jpg'], 답: 새화면답() }];
  쓰기(dir, '답.md.보냄.json', JSON.stringify({ 시각: '2026-12-16 23:00:00', 공간: job.space, 계정: 9, 계정이름: 'acct', 대화: null }));
  const 화면 = 새화면({ 대화들 });
  const { steps, 오류 } = await 새화면돌리기(화면, job, '읽기');
  assert.equal(오류, null, 오류 && 오류.message);
  assert.deepEqual(steps.filter((x) => x.step === 'sidebar').map((x) => x.판정), ['다름', '맞음']);
  assert.match(fs.readFileSync(job.out, 'utf8'), /첫 문장입니다/);
  assert.equal(화면.화.보낸글, '', '읽기는 보내지 않는다');
});

test('새 화면(12-16) 다음 개편 — 입력창이나 「+」 이름이 또 바뀌면 보내지 않고 끝내며, 다음에 고칠 수 있게 보이는 단추 이름을 남긴다', async () => {
  const dir = 임시();
  const job = (n) => 웹.작업만들기({ files: [쓰기(dir, `컷${n}.jpg`)], prompt: '첨부를 보고 답한다.', out: `답${n}.md` }, dir, `개편${n}`);
  const 입력 = 새화면({ 이름바꿈: { 입력창: '무엇이든 말하기' } });
  const 입력됨 = await 새화면돌리기(입력, job(1), '보내기');
  assert.match(입력됨.오류.message, /^입력창을 못 찾음/);
  const 더하기 = 새화면({ 이름바꿈: { 더하기: '추가' } });
  const 더하기됨 = await 새화면돌리기(더하기, job(2), '보내기');
  assert.match(더하기됨.오류.message, /^누를 수 있는 「파일 업로드」 메뉴 항목을 하나로 찾지 못함/);
  for (const [{ steps }, 화면, n] of [[입력됨, 입력, 1], [더하기됨, 더하기, 2]]) {
    const 줄 = steps.find((x) => x.step === 'fail');
    assert.ok(줄.단추들.some((x) => /^선택한 모델/.test(x)), JSON.stringify(줄));
    assert.ok(줄.단추들.every((x) => !/옵션 더보기$/.test(x)), '사이드바 대화 제목은 남기지 않는다');
    assert.equal(웹.쉼까닭(웹.결과가르기(steps.map((x) => JSON.stringify(x)).join('\n'), false)), '화면다름', '그 줄은 쉬고 다른 줄로');
    assert.equal(화면.화.보낸글, '');
    assert.equal(fs.existsSync(웹.표시경로(path.join(dir, `답${n}.md`))), false);
  }
  assert.ok(더하기됨.steps.find((x) => x.step === 'fail').단추들.some((x) => /^추가/.test(x)), '바뀐 이름이 기록에 남는다');
});

test('페이지 스크립트(새 모델 단추 12-16) — 「선택한 모델: …」 단추도 모드 단추로 보고 카본 · 가장 높은 단계까지 고르며, 그 화면에서 처음 연 메뉴 항목을 남긴다', async () => {
  // 12-16 e 줄(unmet22)은 모드 단추 이름이 「선택한 모델: Neon」으로 바뀌어 「모드 단추가 없음」으로 멈췄다
  const 화면 = 카본화면({ 칸: (화) => `선택한 모델: ${화.모델} ${화.단계}` });
  const { steps, 오류 } = await 확인돌리기(화면);
  assert.equal(오류, null, 오류 && 오류.message);
  assert.deepEqual([화면.화.모델, 화면.화.단계], ['카본', 'Max']);
  const 메뉴 = steps.find((x) => x.step === 'menu');
  assert.ok(메뉴 && 메뉴.항목.some((g) => /카본/.test(g)), JSON.stringify(메뉴));
  const 옛화면 = await 확인돌리기(카본화면());
  assert.equal(옛화면.오류, null);
  assert.equal(옛화면.steps.some((x) => x.step === 'menu'), false, '옛 화면은 메뉴 항목을 남기지 않는다');
});

test('페이지 스크립트(새 계정 11-12) — 「정확한 위치」 창은 위치를 주지 않는 「닫기」로만 닫고, 늦게 그려지는 모드 단추는 다시 누른다', async () => {
  const 화면 = 카본화면({ 위치창: true, 모드단추늦음: 1 });
  const { steps, 오류 } = await 확인돌리기(화면);
  assert.equal(오류, null, 오류 && 오류.message);
  assert.ok(steps.some((x) => x.step === 'dismiss'), '위치 창을 닫았다');
  assert.equal(화면.화.위치창, false);
  assert.equal(화면.화.표시['loc-close'], '닫기', '닫기 단추만 고른다(정확한 위치 사용은 안 누름)');
  assert.deepEqual(steps.filter((x) => x.step === 'retry').map((x) => x.what), ['모드 단추'], '시간 초과 한 번 뒤 다시 눌러 넘어간다(11-12 synk.yuh)');
  assert.ok(steps.some((x) => x.step === 'done'));
  const 없음 = 카본화면();
  await 확인돌리기(없음);
  assert.ok(!없음.화.누름.some((s) => s.includes('loc-close')), '위치 창이 없으면 아무것도 누르지 않는다');
});

test('페이지 스크립트(새 계정 11-12) — 모드 단추가 세 번 다 안 먹으면 멈추고, 실패해도 입력창에 넣은 「.」을 지운다', async () => {
  const 화면 = 카본화면({ 모드단추늦음: 9, 칸: (화) => (화.글 ? `모드 선택 도구 열기, 현재 ${화.모델} ${화.단계} 모드 사용 중` : '') });
  const { steps, 오류 } = await 확인돌리기(화면);
  assert.ok(오류, '멈춘다');
  assert.match(오류.message, /Timeout 15000ms exceeded/);
  assert.equal(steps.filter((x) => x.step === 'retry').length, 2, '두 번까지 다시');
  assert.equal(화면.화.글, '', '「.」을 지웠다(11-12 synk.yuh 확인이 남김)');
  assert.ok(steps.some((x) => x.step === 'cleared' && x.글자 === 1));
});

// 권한 창(12-09) — 공간 목록(ownership)을 주고 연 공간 · cdp 부름 순서를 적는 확인 돌리기. 가는길오류면 Gemini로 갈 때 그 오류로 막힌다(ego가 공간을 넘긴 판)
const 권한돌리기 = async ({ spaces = [], 가는길오류 = '', 거부오류 = '' } = {}) => {
  const 화면 = 카본화면();
  const 부름 = { taskSpace: [], cdp: [], 순서: [] };
  const 원래cdp = 화면.page.cdp;
  const 원래goto = 화면.page.goto;
  화면.page.targetId = 'T1';
  화면.page.cdp = async (m, p) => {
    부름.cdp.push([m, p]); 부름.순서.push(m);
    if (m === 'Browser.setPermission' && 거부오류) throw new Error(거부오류);
    return 원래cdp(m, p);
  };
  화면.page.goto = async (u) => { 부름.순서.push('goto'); if (가는길오류) throw new Error(가는길오류); return 원래goto(u); };
  const dir = 임시();
  const job = { 이름: '계정 확인', files: [], prompt: '', out: path.join(dir, '확인.md'), shots: dir, space: 웹.기본공간, head: '계정 확인', answerMin: 1 };
  const steps = [];
  const old = { taskSpace: globalThis.taskSpace, listTaskSpaces: globalThis.listTaskSpaces, JOB: globalThis.JOB, log: console.log };
  globalThis.listTaskSpaces = async () => spaces;
  globalThis.taskSpace = async (...a) => {
    부름.taskSpace.push(a);
    return { pages: async () => [], newPage: async () => 화면.page, cdp: async (m, p) => (m === 'Target.getTargetInfo' ? { targetInfo: { targetId: p.targetId, browserContextId: 'CTX7' } } : {}) };
  };
  console.log = (s) => steps.push(JSON.parse(s));
  try {
    const AsyncFunction = (async () => {}).constructor;
    let 오류 = null;
    try { await new AsyncFunction(웹.페이지글(job, 1, '확인', 'acct'))(); } catch (e) { 오류 = e; }
    return { steps, 오류, 부름 };
  } finally {
    globalThis.taskSpace = old.taskSpace; globalThis.listTaskSpaces = old.listTaskSpaces; globalThis.JOB = old.JOB; console.log = old.log;
  }
};

test('페이지 스크립트(권한 창 12-09) — Gemini로 가기 전에 그 탭 프로필의 gemini.google.com 알림을 「거부」로 덮는다(허용은 없음) · 못 덮어도 멈추지 않는다', async () => {
  const { steps, 오류, 부름 } = await 권한돌리기({ spaces: [{ id: 3, name: 웹.기본공간, profileId: 웹.기본프로필, ownership: 'agent' }] });
  assert.equal(오류, null, 오류 && 오류.message);
  assert.deepEqual(부름.taskSpace, [[웹.기본공간]], '내 공간이면 옛길 그대로 이름으로 연다');
  const 거부 = 부름.cdp.filter(([m]) => m === 'Browser.setPermission');
  assert.ok(거부.length >= 1);
  assert.deepEqual(거부[0][1], { origin: 'https://gemini.google.com', permission: { name: 'notifications' }, setting: 'denied', browserContextId: 'CTX7' }, '기본 문맥이 아니라 그 탭의 프로필(Profile 7)에');
  assert.ok(거부.every(([, p]) => p.setting === 'denied'));
  assert.ok(부름.순서.indexOf('Browser.setPermission') < 부름.순서.indexOf('goto'), 'Gemini 주소로 가기 전에');
  assert.equal(steps.find((x) => x.step === 'notify-denied').문맥, '그 탭의 프로필');
  assert.ok(steps.some((x) => x.step === 'done'));
  const 못함 = await 권한돌리기({ 거부오류: "'Browser.setPermission' wasn't found" });
  assert.equal(못함.오류, null, 못함.오류 && 못함.오류.message);
  assert.match(못함.steps.find((x) => x.step === 'notify-deny-fail').why, /wasn't found/);
  assert.ok(못함.steps.some((x) => x.step === 'done'), '거부를 못 걸어도 하던 일은 한다(창이 뜨면 「권한창」으로 끝난다)');
});

test('페이지 스크립트(권한 창 12-09) — 줄 공간이 사람 몫이면 그 공간은 두고 이름만 바꾼 새 공간(~2 …)에 선다 · 모두 사람 몫이면 공간을 열지 않고 「권한창」', async () => {
  const 넘긴 = { id: 1, name: 웹.기본공간, profileId: 웹.기본프로필, ownership: 'agentDelegatedToUser' };
  const 새 = await 권한돌리기({ spaces: [넘긴] });
  assert.equal(새.오류, null, 새.오류 && 새.오류.message);
  assert.deepEqual(새.부름.taskSpace, [[`${웹.기본공간}~2`, { profileId: 웹.기본프로필 }]], '없던 이름이니 프로필을 주어 새로 만든다');
  assert.deepEqual(새.steps.find((x) => x.step === 'space-replaced'), { ...새.steps.find((x) => x.step === 'space-replaced'), from: 웹.기본공간, to: `${웹.기본공간}~2`, 넘긴: [`${웹.기본공간}(agentDelegatedToUser)`] });
  assert.ok(새.steps.some((x) => x.step === 'done'));
  const 있던 = await 권한돌리기({ spaces: [{ ...넘긴, ownership: 'user' }, { id: 9, name: `${웹.기본공간}~2`, profileId: 웹.기본프로필, ownership: 'agent' }] });
  assert.deepEqual(있던.부름.taskSpace, [[`${웹.기본공간}~2`]], '이미 있는 바꾼 공간은 이름으로 다시 연다');
  const 모두 = await 권한돌리기({ spaces: [넘긴, ...[2, 3, 4, 5, 6].map((n) => ({ id: 10 + n, name: `${웹.기본공간}~${n}`, profileId: 웹.기본프로필, ownership: 'user' }))] });
  assert.equal(모두.오류 && 모두.오류.kind, '권한창');
  assert.deepEqual(모두.부름.taskSpace, [], '사람 몫 공간을 열지 않는다(창은 누르지 않는다)');
  const f = 모두.steps.find((x) => x.step === 'fail');
  assert.deepEqual([f.kind, f.권한, f.넘긴.length], ['권한창', '?', 6]);
});

test('페이지 스크립트(권한 창 12-09) — 일하는 중에 ego가 공간을 넘긴 오류(permission prompt … has appeared)는 「권한창」 실패 한 줄을 남기고 끝난다', async () => {
  const 날 = 'task.listTabs: A browser permission prompt for notifications has appeared.';
  const { steps, 오류 } = await 권한돌리기({ 가는길오류: 날 });
  assert.equal(오류 && 오류.kind, '권한창');
  const f = steps.filter((x) => x.step === 'fail');
  assert.equal(f.length, 1);
  assert.deepEqual([f[0].kind, f[0].권한, f[0].공간, f[0].누름], ['권한창', 'notifications', 웹.기본공간, false]);
  assert.match(f[0].why, /창은 누르지 않는다\(보내기 전\)/);
  const r = 웹.결과가르기(steps.map((x) => JSON.stringify(x)).join('\n') + `\nError: ${날}`, false);
  assert.deepEqual([r.결과, r.권한창], ['권한창', 'notifications'], '부르는 쪽은 보내기 전 권한창으로 읽는다');
});

// ── 여러 줄(11-12) — 줄은 공용 차례의 `줄들`(a 77yuhbs · b unmet25 · c 77unmet · d synk.yuh · e unmet22, 모두 메인 ego Profile 7) ──
// 11-12 b 줄(unmet25)이 4일 넘게 놀았다 — 미학맹검 · 아르곤웹이 a 줄만 섰다. 같은 날 가족 계정 셋이 더 들어와 줄을 차례 `줄들`에서 읽게 고쳤다.
// 고친 뒤: 줄을 안 고르면 --여러줄로 먼저 비는 줄, 꺼진 줄은 빼고, 보낸 대화는 보낸 줄 · 보낸 공간으로만 읽는다. 차례가 ego=<서버>를 주는 줄은 그 ego로.

test('여러 줄 — 줄 이름 · ego 서버 · 줄 자리 · 고른 줄 · 보낸 줄 · 설 수 있는 줄', () => {
  assert.equal(웹.줄표('gemini-c 77unmet https://gemini.google.com/u/3/'), 'gemini-c');
  assert.equal(웹.줄표('gemini-a 77yuhbs https://gemini.google.com/u/2/'), 'gemini-a');
  assert.equal(웹.줄표('쥔 줄 없음'), '');
  assert.equal(웹.줄서버('gemini-c 77unmet https://gemini.google.com/u/3/'), '', '메인 ego');
  assert.equal(웹.줄서버('gemini-f unmet25 https://gemini.google.com/u/0/ ego=gemini-x'), 'gemini-x');
  assert.equal(웹.계정번호('gemini-f unmet25 https://gemini.google.com/u/0/ ego=gemini-x'), 0);
  assert.equal(웹.계정이름('gemini-f unmet25 https://gemini.google.com/u/0/ ego=gemini-x'), 'unmet25');
  assert.equal(웹.줄키('gemini-d'), 'd');
  assert.deepEqual(웹.줄자리('gemini-a', {}), { 줄: 'gemini-a', 서버: '', space: 웹.기본공간, profile: 웹.기본프로필 });
  assert.deepEqual(웹.줄자리('gemini-c', { space: 웹.기본공간 }), { 줄: 'gemini-c', 서버: '', space: `${웹.기본공간}-c`, profile: 웹.기본프로필 }, '메인 ego 다른 줄은 공간 끝에 줄 키');
  assert.equal(웹.줄자리('gemini-c', { space: '내공간' }).space, '내공간-c', '작업이 정한 공간에도 줄 키');
  assert.equal(웹.줄자리('gemini-a', { space: '내공간' }).space, '내공간', 'a는 작업이 정한 공간 그대로');
  assert.deepEqual(웹.줄자리('gemini-f', {}, 'gemini-x'), { 줄: 'gemini-f', 서버: 'gemini-x', space: 'synk-argon-web-f', profile: 'Default' }, '이름 붙은 ego 줄은 그 ego의 Default 프로필');
  const dir = 임시();
  const 답 = (n, 표시) => { const out = path.join(dir, `${n}.md`); if (표시) fs.writeFileSync(`${out}.보냄.json`, JSON.stringify(표시)); return out; };
  assert.equal(웹.줄자리('gemini-c', { 할일: '읽기', out: 답('공간', { 공간: 'synk-argon-web-p7-c', 계정: 3, 계정이름: '77unmet' }) }).space, 'synk-argon-web-p7-c', '읽기는 보낸 공간');
  assert.equal(웹.줄자리('gemini-a', { 할일: '읽기', space: 'synk-argon-web-p7-a2', out: 답('a공간', { 공간: 'synk-argon-web-p7', 계정: 2 }) }).space, 'synk-argon-web-p7', '11-12 다른 공간으로 부른 읽기가 「보낸 공간은 …」으로 끝났다');
  assert.deepEqual(웹.고른줄키({ 줄: 'c,d' }), ['c', 'd']);
  assert.deepEqual(웹.고른줄키({ b줄만: true }), ['b'], '옛 깃발');
  assert.equal(웹.고른줄키({}), null, '고르지 않으면 모든 줄');
  assert.equal(웹.고른줄키({ 두줄: true }), null, '옛 --두줄도 모든 줄');
  const 줄계정 = { '77yuhbs': 'gemini-a', unmet25: 'gemini-b', '77unmet': 'gemini-c' };
  assert.equal(웹.표시줄(답('줄', { 계정: 3, 계정이름: '77unmet', 줄: 'gemini-c' }), 줄계정), 'gemini-c', '표시의 「줄」');
  assert.equal(웹.표시줄(답('계정만', { 계정: 3, 계정이름: '77unmet' }), 줄계정), 'gemini-c', '줄이 없으면 계정 이름을 차례 줄과 맞춘다(11-12 나눔 분배기 표시)');
  assert.equal(웹.표시줄(답('옛', { 계정: 1 }), 줄계정), 'gemini-a', '옛 표시(계정 이름 없음)는 a — 11-12 전에는 a로만 보냈다');
  assert.equal(웹.표시줄(답('없음'), 줄계정), '', '표시가 없으면 빈 글');
  const 다섯 = ['gemini-a', 'gemini-b', 'gemini-c', 'gemini-d', 'gemini-e'];
  assert.deepEqual(웹.쓸줄({ 할일: '보내기', out: 답('보낼') }, 다섯), 다섯);
  assert.deepEqual(웹.쓸줄({ 할일: '읽기', out: 답('c읽기', { 줄: 'gemini-c' }) }, 다섯, 줄계정), ['gemini-c'], '읽기는 보낸 줄만');
  assert.deepEqual(웹.쓸줄({ 할일: '읽기', out: 답('표시없는읽기') }, 다섯, 줄계정), ['gemini-a']);
  const JOB = JSON.parse(웹.페이지글({ ...웹.작업만들기({ prompt: '질문', out: '답.md' }, dir, 't'), 줄: 'gemini-c' }, 3, '보내기', '77unmet').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.equal(JOB.줄, 'gemini-c', '페이지 스크립트가 보냄 표시에 줄을 적는다');
  assert.match(fs.readFileSync(웹.페이지, 'utf8'), /계정이름: account \|\| null, \.\.\.\(J\.줄 \? \{ 줄: J\.줄 \} : \{\}\)/, '보냄 표시에 「줄」');
});

// 가짜 차례.py — 줄 다섯(FAKE_EGO_LANE='b=gemini-x'면 그 줄은 이름 붙은 ego · /u/0). 기다리기는 깃발대로 줄을 정해(--줄이면 FAKE_LANE이 들어 있을 때
// 그 줄 · 아니면 맨 앞 키, --여러줄이면 FAKE_LANE(기본 a), 없으면 a) 부른 깃발을 남기고, 계정 · 줄들 · 끄기 · 보기는 실제 꼴로 찍는다.
// FAKE_WAIT_WRITE={경로: 글}이면 첫 기다리기 동안 그 파일을 쓴다(줄에서 기다리는 사이 다른 실행기가 답을 받거나 보낸 판)
// FAKE_REST_TAKES=N이면 처음 N번의 기다리기가 내줄 줄에 30분 쉼(<줄>.쉼, 서버오류)을 적는다(12-17 — 줄에서 기다리는 사이 다른 세션이 그 줄에서 서버 오류를 받은 판)
// FAKE_REST_CLEAR가 있으면 그 쉼을 적기 전에 앞서 적힌 쉼을 모두 지운다(앞서 쉬던 줄이 풀리자마자 다른 줄이 또 쉬게 되는 판 — 쉼 헛잡음 상한)
// FAKE_HELD=<키>면 깃발과 상관없이 그 줄을 준다(진짜 차례.py가 같은 이름이 이미 쥔 줄을 「이미 … 쥐고 있다」로 바로 돌려주는 판)
const 가짜차례py = [
  'import json, os, sys, time',
  'D = os.path.dirname(os.path.abspath(__file__))',
  'HERE = D',
  'a = sys.argv[1:]',
  'cmd = a[1]',
  'def 남김(x):',
  "    with open(os.path.join(D, '차례부름.log'), 'a', encoding='utf-8') as fh: fh.write(json.dumps(x, ensure_ascii=False) + '\\n')",
  "f = os.path.join(D, '잡음.txt')",
  "줄 = {'a': ['77yuhbs', 2, ''], 'b': ['unmet25', 8, ''], 'c': ['77unmet', 3, ''], 'd': ['synk.yuh', 4, ''], 'e': ['unmet22', 9, '']}",
  "x = os.environ.get('FAKE_EGO_LANE', '')",
  "if x:",
  "    k, s = x.split('=')",
  "    줄[k] = [줄[k][0], 0, s]",
  "def 계정글(k):",
  "    acc, u, ego = 줄[k]",
  "    return f'gemini-{k} {acc} https://gemini.google.com/u/{u}/' + (f' ego={ego}' if ego else '')",
  "if cmd == '기다리기':",
  "    w = os.environ.get('FAKE_WAIT_WRITE', '')",
  "    if w and not os.path.exists(os.path.join(D, '기다림씀.txt')):",
  "        for p, s in json.loads(w).items(): open(p, 'w', encoding='utf-8', newline='').write(s)",
  "        open(os.path.join(D, '기다림씀.txt'), 'w').write('1')",
  "    깃발 = a[4:]",
  "    want = os.environ.get('FAKE_LANE', 'a')",
  "    if '--줄' in 깃발:",
  "        keys = 깃발[깃발.index('--줄') + 1].split(',')",
  "        k = want if want in keys else keys[0]",
  "    elif '--여러줄' in 깃발:",
  "        k = want",
  "    else:",
  "        k = 'a'",
  "    if os.environ.get('FAKE_HELD', ''):",
  "        k = os.environ['FAKE_HELD']",
  "        print(f'이미 gemini-{k} 줄을 쥐고 있다')",
  "    if os.environ.get('FAKE_REST_CLEAR', ''):",
  "        for p in os.listdir(D):",
  "            if p.endswith('.쉼'): os.remove(os.path.join(D, p))",
  "    n = int(os.environ.get('FAKE_REST_TAKES', '0') or 0)",
  "    c = os.path.join(D, '쉼셈.txt')",
  "    m = int(open(c).read()) if os.path.exists(c) else 0",
  "    if m < n:",
  "        open(c, 'w').write(str(m + 1))",
  "        with open(os.path.join(D, f'gemini-{k}.쉼'), 'w', encoding='utf-8') as fh: fh.write(json.dumps({'까지': int(time.time() * 1000) + 30 * 60000, '꼴': '서버오류', '까닭': '가짜 — 줄에서 기다리는 사이 다른 세션이 이 줄에서 서버 오류를 받음', '누가': 'other'}, ensure_ascii=False))",
  "    남김({'cmd': cmd, '이름': a[2], '깃발': 깃발, '줄': k})",
  "    open(f, 'w').write(k)",
  "    print(f'gemini-{k} 잠금 잡음')",
  "elif cmd == '계정':",
  "    print(계정글(open(f).read().strip()))",
  "elif cmd == '내려놓기':",
  '    try: os.remove(f)',
  '    except OSError: pass',
  "    print('gemini 내려놓음')",
  "elif cmd == '줄들':",
  "    n = int(open(os.path.join(D, '줄들셈.txt')).read()) + 1 if os.path.exists(os.path.join(D, '줄들셈.txt')) else 1",
  "    open(os.path.join(D, '줄들셈.txt'), 'w').write(str(n))",
  "    보통 = n <= int(os.environ.get('FAKE_PLAIN_UNTIL', '0'))",
  "    print(json.dumps([{'줄': f'gemini-{k}', '키': k, '계정': v[0], 'u': v[1], 'ego': v[2], '꺼짐': os.path.exists(os.path.join(D, f'gemini-{k}.off')), '쥔이': 'bake' if 보통 and k == 'a' else None, '쥔이종류': '보통' if 보통 and k == 'a' else None} for k, v in 줄.items()], ensure_ascii=False))",
  "elif cmd == '끄기':",
  "    for k in (list(줄) if a[2] == '모두' else a[2].split(',')):",
  "        with open(os.path.join(D, f'gemini-{k}.off'), 'a', encoding='utf-8') as fh: fh.write(' '.join(a[3:]) + '\\n')",
  "    남김({'cmd': cmd, '키': a[2], '까닭': ' '.join(a[3:])})",
  "elif cmd == '보기':",
  "    for k, v in 줄.items(): print(f'[gemini-{k} {v[0]}] 잠금: 비어 있음')",
  "MULTI = '여러줄'",
  "class Res:",
  "    def __init__(self, name): self.keys = list(줄)",
  "def wait(res, name, what, pick):",
  "    import subprocess",
  "    if os.environ.get('FAKE_CANDIDATES'): 남김({'후보': pick[2]})",
  "    keys = ','.join(k for k in pick[2] if k in pick[1])",
  "    return subprocess.call([sys.executable, '-X', 'utf8', __file__, 'gemini', '기다리기', name, what, '--줄', keys])",
].join('\n');
// 가짜 ego — 어느 ego(메인 · 서버 이름)로 불렸는지와 JOB(u · 계정 · 공간 · 프로필 · 줄)을 남기고, 보내기는 표시(줄 · 계정 이름)를 쓴 뒤 답을 쓴다.
// FAKE_WRONG_ACCOUNT=<계정 이름>이면 그 계정 확인에서 멈추고, FAKE_SORRY=<계정 이름>이면 로봇 확인으로 멈추고, FAKE_NO_CONNECT=<ego>면 「Failed to connect」로
// 끝나고, FAKE_LATE=<계정 이름>이면 보낸 뒤 「늦음」
const 가짜에고2 = `const fs = require('fs'); const path = require('path');
const 어느 = process.argv[2];
let s = '';
process.stdin.on('data', (d) => { s += d; });
process.stdin.on('end', () => {
  const J = JSON.parse(s.split('\\n')[0].replace(/^globalThis\\.JOB = /, '').replace(/;$/, ''));
  fs.appendFileSync(path.join(process.env.FAKE_DIR, 'ego부름.log'), JSON.stringify({ 어느, mode: J.mode, u: J.u, account: J.account, space: J.space, profile: J.profile, 줄: J.줄 || null, out: path.basename(J.out), 수준: J.수준 || null }) + '\\n');
  if (process.env.FAKE_NO_CONNECT === 어느) { console.error('Error: Failed to connect to ego_cli bootstrap'); process.exit(1); }
  // 읽기가 보낸 지 20분 지난 표시를 사이드바까지 보고 옮김(안 보내짐) — 한 번만
  if (process.env.FAKE_UNSENT_ONCE === J.account && J.mode === '읽기' && !fs.existsSync(path.join(process.env.FAKE_DIR, 'unsent-once'))) {
    fs.writeFileSync(path.join(process.env.FAKE_DIR, 'unsent-once'), '1');
    fs.writeFileSync(J.unsentMark, JSON.stringify([{ 시각: '2026-11-12 21:01:46', 풀린때: '2026-11-12 21:25:00', 까닭: '사이드바 최근 대화 15개에 없다 · 보낸 지 23분' }]));
    fs.rmSync(J.mark, { force: true });
    console.error(JSON.stringify({ step: 'fail', kind: '안보내짐', why: '사이드바 최근 대화 15개에 없다 · 보낸 지 23분 — 안 보내진 것으로 본다', record: J.unsentMark }));
    process.exit(1);
  }
  // 보낸 글 사라짐(11-13 판) — 표시를 남긴 채 진단(vanished) 뒤 「사라짐」으로 끝난다(답 파일 이름이 목록에 든 보내기마다)
  if (J.mode === '보내기' && String(process.env.FAKE_VANISH_OUTS || '').split(',').includes(path.basename(J.out))) {
    fs.writeFileSync(J.mark, JSON.stringify({ 시각: '2026-11-13 01:00:00', 공간: J.space, 계정: J.u, 계정이름: J.account, 줄: J.줄 || null }));
    console.error(JSON.stringify({ step: 'sent', url: 'https://gemini.google.com/u/' + J.u + '/app' }));
    console.error(JSON.stringify({ step: 'vanished', 망: [], 알림: [], 새로뜸: false, 올리는중누를때: 0 }));
    console.error(JSON.stringify({ step: 'fail', kind: '사라짐', why: '보낸 글이 화면에서 사라지고 새 채팅으로 돌아갔다 — 보낸 지 20분 뒤 「읽기」' }));
    process.exit(1);
  }
  // 답 대신 Gemini 오류 문구(11-13 판) — 표시를 기록 파일로 옮기고 「Gemini오류」로 끝난다. FAKE_GEMINI_ERROR_OUTS의 답 파일 이름마다 처음 한 번만,
  // 이름 뒤에 *가 붙으면 늘
  const 오류목록 = String(process.env.FAKE_GEMINI_ERROR_OUTS || '').split(',').filter(Boolean);
  const 오류이름 = path.basename(J.out);
  const 오류표 = path.join(process.env.FAKE_DIR, 'gemini-error-' + 오류이름);
  if (J.mode === '보내기' && (오류목록.includes(오류이름 + '*') || (오류목록.includes(오류이름) && !fs.existsSync(오류표)))) {
    fs.writeFileSync(오류표, '1');
    if (J.upload) { try { fs.unlinkSync(J.upload.lock + '/' + J.upload.key + '.key'); fs.rmSync(J.upload.lock, { recursive: true, force: true }); } catch {} }
    const url = 'https://gemini.google.com/u/' + J.u + '/app/e0e0e0e0e0';
    console.error(JSON.stringify({ step: 'sent', url }));
    const 기록 = path.join(process.env.FAKE_DIR, '장기오류.json');
    fs.writeFileSync(J.unsentMark, fs.existsSync(기록) ? fs.readFileSync(기록) : JSON.stringify([{ 대화: url, 까닭: 'Gemini 오류 문구 「오류가 발생했습니다.」 — 대화는 끝났고 답이 없다' }]));
    console.error(JSON.stringify({ step: 'gemini-error', url, 글: '오류가 발생했습니다.', record: J.unsentMark }));
    console.error(JSON.stringify({ step: 'fail', kind: 'Gemini오류', why: 'Gemini가 답 대신 오류 · 거절 문구를 냈다(「오류가 발생했습니다.」)', url, record: J.unsentMark }));
    process.exit(1);
  }
  // 사용량 한도(12-07) — 첫 화면에서 한도 문구를 보고 보내지 않은 채 멈춘다(표시를 쓰지 않는다)
  if (process.env.FAKE_LIMIT === '탭없음:' + J.account || ['모두탭없음','클릭뒤탭없음'].includes(process.env.FAKE_LIMIT)) {
    if (process.env.FAKE_LIMIT === '클릭뒤탭없음') console.error(JSON.stringify({ step: 'clicking' }));
    console.error(JSON.stringify({ step: 'fail', kind: '멈춤', why: '태스크 탭을 확인하지 못해 보내지 않음' }));
    process.exit(1);
  }
  if (process.env.FAKE_LIMIT === J.account && J.mode === '보내기') { console.error(JSON.stringify({ step: 'fail', kind: '멈춤', why: '사용량 한도 문구가 보임(가짜 — 첫 화면, 보내지 않음)' })); process.exit(1); }
  // 모드 단추 없음(12-16) — FAKE_NOMODE=<계정 이름>이면 보내기 전에 모드 단추를 못 찾아 「실패」로 끝난다(표시를 쓰지 않는다)
  if (process.env.FAKE_NOMODE === J.account && J.mode === '보내기') { console.error(JSON.stringify({ step: 'fail', kind: '실패', why: '모드 단추가 없음(도구 판을 열어도)', 단추들: ['Neon'] })); process.exit(1); }
  // 새 화면(12-16 밤) — FAKE_NOUPLOAD=<계정 이름>이면 모드는 골랐는데 파일 올리기 자리를 못 찾아 「실패」로 끝난다(표시를 쓰지 않는다)
  if (process.env.FAKE_NOUPLOAD === J.account && J.mode === '보내기') { console.error(JSON.stringify({ step: 'fail', kind: '실패', why: '누를 수 있는 「파일 업로드」 메뉴 항목을 하나로 찾지 못함', 단추들: ['입력 메뉴'] })); process.exit(1); }
  // 브라우저 권한 창(12-09) — FAKE_PERMISSION=<계정 이름>(*이면 모든 계정)이면 보내기 전에 ego가 공간을 사람에게 넘겨 「권한창」으로 끝난다(표시를 쓰지 않는다)
  if ((process.env.FAKE_PERMISSION === J.account || process.env.FAKE_PERMISSION === '*') && J.mode === '보내기') {
    console.error(JSON.stringify({ step: 'fail', kind: '권한창', 권한: 'notifications', 공간: J.space, 누름: false, why: '브라우저 권한 창(notifications)이 떠 ego가 공간 「' + J.space + '」을 사람에게 넘겼다 — 창은 누르지 않는다(보내기 전)' }));
    console.error('Error: task.listTabs: A browser permission prompt for notifications has appeared.');
    process.exit(1);
  }
  if (process.env.FAKE_SORRY === J.account) { console.error(JSON.stringify({ step: 'fail', kind: '멈춤', why: '로봇 확인 화면(sorry) — 멈춤, 유호님 손' })); process.exit(1); }
  if (process.env.FAKE_WRONG_ACCOUNT === J.account && J.mode !== '읽기') { console.error(JSON.stringify({ step: 'fail', kind: '멈춤', why: '계정이 ' + J.account + '가 아님(/u/' + J.u + ' · 공간 ' + J.space + '): 계정 표시 없음 — 로그아웃 화면일 수 있다' })); process.exit(1); }
  if (J.mode === '확인') { console.error(JSON.stringify({ step: 'account', u: J.u, account: J.account, who: 'Google 계정: x (' + J.account + '@gmail.com)' })); console.error(JSON.stringify({ step: 'done', url: '', chars: 0, out: null })); return; }
  if (J.mode === '보내기') {
    fs.writeFileSync(J.mark, JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: J.space, 계정: J.u, 계정이름: J.account, ...(J.줄 ? { 줄: J.줄 } : {}), 대화: null }));
    console.error(JSON.stringify({ step: 'clicking' }));
    if (J.upload) { try { fs.unlinkSync(J.upload.lock + '/' + J.upload.key + '.key'); fs.rmSync(J.upload.lock, { recursive: true, force: true }); } catch {} }
    if (process.env.FAKE_LATE === J.account) { console.error(JSON.stringify({ step: 'fail', kind: '늦음', why: '답이 12분 안에 안 끝남(가짜)' })); process.exit(1); }
  }
  const url = 'https://gemini.google.com/u/' + J.u + '/app/ab12cd34ef' + (어느 === '메인' ? 'a0' : 'b0');
  fs.writeFileSync(J.out, '# 답\\n\\n대화: ' + url + '\\n\\n' + '답'.repeat(300));
  fs.rmSync(J.mark, { force: true });
  console.error(JSON.stringify({ step: 'done', url, chars: 300 }));
});
`;
const 가짜환경 = ['FAKE_CANDIDATES', 'FAKE_DIR', 'FAKE_LANE', 'FAKE_EGO_LANE', 'FAKE_WRONG_ACCOUNT', 'FAKE_SORRY', 'FAKE_NO_CONNECT', 'FAKE_LATE', 'FAKE_PLAIN_UNTIL', 'FAKE_WAIT_WRITE', 'FAKE_UNSENT_ONCE', 'FAKE_VANISH_OUTS', 'FAKE_GEMINI_ERROR_OUTS', 'FAKE_LIMIT', 'FAKE_PERMISSION', 'FAKE_NOMODE', 'FAKE_NOUPLOAD', 'FAKE_REST_TAKES', 'FAKE_REST_CLEAR', 'FAKE_HELD'];
// 시험 제한 시간이 지나도 이미 띄운 자식은 끝까지 돌아올 수 있다.
// 앞 판이 process.env와 웹.설정을 복원한 뒤에만 다음 가짜 차례를 설치한다.
let 앞선가짜차례 = Promise.resolve();
const 여러줄시험 = (fn, 옵션) => {
  const 이번 = 앞선가짜차례.then(() => 가짜차례한판(fn, 옵션));
  앞선가짜차례 = 이번.then(() => {}, () => {});
  return 이번;
};
const 가짜차례한판 = async (fn, { 서버됨 = true, 환경 = {} } = {}) => {
  const dir = 임시();
  const 앞설정 = { ...웹.설정 };
  const 앞환경 = Object.fromEntries(['SYNK_CHARYE_PY', 'SYNK_WEB_REVIEW_RETRY_SINCE', ...가짜환경].map((k) => [k, process.env[k]]));
  const 원래로그 = console.log;
  const 찍힘 = [];
  fs.writeFileSync(path.join(dir, '차례.py'), 가짜차례py);
  const ego = 쓰기(dir, 'fake-ego2.cjs', 가짜에고2);
  for (const k of 가짜환경) delete process.env[k];
  Object.assign(process.env, { SYNK_CHARYE_PY: path.join(dir, '차례.py'), FAKE_DIR: dir, ...환경 });
  const 준비부름 = [];
  const 정리부름 = []; // 차례 끝 공간 정리(12-07) — [공간, ego 서버, 그때 줄을 쥐고 있었나]
  Object.assign(웹.설정, {
    폴더: path.join(dir, 'upload.lock'), 기록폴더: path.join(dir, 'logs'), 쉼: 25, 살핌: 25, 보통쉼: 25, 다시보냄쉼: 25,
    에고: `"${process.execPath}" "${ego}" 메인`, 이름에고: (서버) => `"${process.execPath}" "${ego}" ${서버}`,
    서버준비: async (서버) => { 준비부름.push(서버); return 서버됨 ? { 됨: true, 까닭: `가짜 ego 서버 ${서버}에 붙음` } : { 됨: false, 까닭: `가짜 — ego 서버 ${서버} 없음` }; },
    공간정리: async (space, 서버) => { 정리부름.push([space, 서버, fs.existsSync(path.join(dir, '잡음.txt'))]); return null; },
  });
  const 줄들 = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  console.log = (...a) => { 찍힘.push(a.join(' ')); };
  try {
    return await fn(dir, 찍힘, { ego: () => 줄들('ego부름.log'), 차례: () => 줄들('차례부름.log').filter((x) => x.cmd === '기다리기'), 끄기: () => 줄들('차례부름.log').filter((x) => x.cmd === '끄기'), 쓰임: () => 줄들('gemini.아르곤웹.jsonl'), 준비부름: () => 준비부름, 정리: () => 정리부름 });
  } finally {
    console.log = 원래로그;
    Object.assign(웹.설정, 앞설정);
    for (const [k, v] of Object.entries(앞환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
};
const 줄작업 = (dir, n, prompt = '질문') => 웹.작업만들기({ files: [쓰기(dir, `컷${n}.jpg`)], prompt: `${prompt} ${n}`, out: `답${n}.md` }, dir, `작업${n}`);
const 끔 = (dir, k, 글 = '시험으로 끔') => fs.writeFileSync(path.join(dir, `gemini-${k}.off`), `${글}\n`);

test('여러 줄 보내기 — 줄을 안 고르면 모든 켜진 줄에 역할 차례(--줄 c,b,a,d,e — 기본 역할은 yuhobuilds · 77unmet · unmet25 · 77yuhbs 순, 12-09 역할표)로 서서 잡은 줄(c)의 계정 · 주소 · 공간(-c)으로 · 쓰임 기록에 줄마다, --줄 d면 d만', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const jobs = [줄작업(dir, 1), 줄작업(dir, 2)];
    assert.equal(await 웹.돌리기(jobs, { _: [], 파일: [], 이름: 'multi-c' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e']], '가짜 차례에는 f 줄이 없다 — 77unmet(c) · unmet25(b) · 77yuhbs(a) 다음은 원래 차례');
    assert.deepEqual(본.ego().map((x) => [x.어느, x.mode, x.u, x.account, x.space, x.profile, x.줄]), [
      ['메인', '보내기', 3, '77unmet', `${웹.기본공간}-c`, 웹.기본프로필, 'gemini-c'],
      ['메인', '보내기', 3, '77unmet', `${웹.기본공간}-c`, 웹.기본프로필, 'gemini-c'],
    ]);
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.계정, x.결과]), [['gemini-c', '77unmet', '받음'], ['gemini-c', '77unmet', '받음']]);
    assert.ok(jobs.every((j) => fs.existsSync(j.out)));
    assert.deepEqual(본.준비부름(), [], '메인 ego 줄만이면 ego 서버를 준비하지 않는다');
  }, { 환경: { FAKE_LANE: 'c' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 두줄: true, 이름: 'old-two' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e']], '옛 --두줄도 모든 줄(역할 차례)');
    assert.deepEqual(본.ego().map((x) => [x.u, x.account, x.space]), [[2, '77yuhbs', 웹.기본공간]], 'a를 잡으면 기본 공간');
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 줄: 'd', 이름: 'only-d' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'd']]);
    assert.deepEqual(본.ego().map((x) => [x.u, x.account, x.space]), [[4, 'synk.yuh', `${웹.기본공간}-d`]]);
  });
  await 여러줄시험(async (dir, 찍힘) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 줄: 'c', 여러줄: true, 이름: 'both' }, '보내기'), 2, '--줄 · --여러줄 함께는 거절');
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 줄: 'C!', 이름: 'bad' }, '보내기'), 2, '줄 키 꼴이 틀리면 거절');
  });
});

test('여러 줄 보내기 — 꺼진 줄은 빼고 서고(--줄 b,a,d,e), 고른 줄이 다 꺼졌으면 서지 않고 멈춘다(몇 시간 기다리지 않게)', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    끔(dir, 'c');
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'c-off' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'b,a,d,e']]);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    끔(dir, 'c');
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 줄: 'c', 이름: 'only-c-off' }, '보내기'), 1);
    assert.deepEqual(본.차례(), []);
    assert.match(찍힘.join('\n'), /안 함 {2}작업1 — 고른 줄\(c\)을 지금 못 쓴다/);
    assert.match(찍힘.join('\n'), /멈춤: 보낼 줄이 없다 — 고른 줄\(c\)이 꺼져 있다/);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    for (const k of 'abcde') 끔(dir, k);
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'all-off' }, '보내기'), 1);
    assert.deepEqual(본.차례(), []);
    assert.match(찍힘.join('\n'), /멈춤: 보낼 줄이 없다 — 모든 줄이 꺼져 있다/);
  });
});

test('여러 줄 읽기 — 보낸 대화는 보낸 줄 · 보낸 공간에서만: 섞인 묶음은 잡은 줄의 일만 하고 다른 줄로 다시 선다, 보낸 줄이 꺼졌으면 「안 함」', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const c1 = 줄작업(dir, 1), c2 = 줄작업(dir, 2), a = 줄작업(dir, 3);
    fs.writeFileSync(웹.표시경로(c1.out), JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: 'synk-argon-web-p7-c', 계정: 3, 계정이름: '77unmet', 줄: 'gemini-c' }));
    fs.writeFileSync(웹.표시경로(c2.out), JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: 'synk-argon-web-p7-c', 계정: 3, 계정이름: '77unmet' }));
    fs.writeFileSync(웹.표시경로(a.out), JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: 웹.기본공간, 계정: 2 }));
    assert.equal(await 웹.돌리기([c1, c2, a], { _: [], 파일: [], 이름: 'read-mix' }, '읽기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,a'], ['--줄', 'a']], '두 줄에 일이 있으면 그 두 줄(가짜는 c를 줌) → c 일을 한 뒤 남은 a 일은 a 줄만');
    assert.deepEqual(본.ego().map((x) => [x.어느, x.mode, x.out, x.account, x.space]), [
      ['메인', '읽기', '답1.md', '77unmet', 'synk-argon-web-p7-c'], ['메인', '읽기', '답2.md', '77unmet', 'synk-argon-web-p7-c'], ['메인', '읽기', '답3.md', '77yuhbs', 웹.기본공간],
    ]);
  }, { 환경: { FAKE_LANE: 'c' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    끔(dir, 'c', '2026-11-12 20:00:00 c 계정 로그아웃');
    const c = 줄작업(dir, 1), j = 줄작업(dir, 2);
    fs.writeFileSync(웹.표시경로(c.out), JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: 'synk-argon-web-p7-c', 계정: 3, 계정이름: '77unmet', 줄: 'gemini-c' }));
    assert.equal(await 웹.돌리기([c, j], { _: [], 파일: [], 이름: 'c-off-read' }, '보내기'), 1);
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'b,a,d,e']], '보낼 일만 켜진 줄로');
    assert.deepEqual(본.ego().map((x) => x.out), ['답2.md']);
    assert.ok(fs.existsSync(웹.표시경로(c.out)), '보냄 표시는 그대로 — 다시 보내지 않는다');
    assert.match(찍힘.join('\n'), /안 함 {2}작업1 — 보낸 줄\(gemini-c\)이 꺼져 있다 — 다시 보내지 말고 그 줄이 켜진 뒤 읽기/);
  });
});

test('차례 뒤 할 일 다시 보기(11-12 19:51 덮어씀) — 기다리는 사이 다른 줄이 답을 받았으면 건너뜀(덮지 않음), 보냈으면 다시 보내지 않고 보낸 줄에서 읽기', async (t) => {
  {
    const dir = 임시();
    const j = 줄작업(dir, 1);
    assert.equal(웹.차례뒤할일({ ...j, 할일: '보내기' }), '보내기');
    fs.writeFileSync(웹.표시경로(j.out), '{}');
    assert.equal(웹.차례뒤할일({ ...j, 할일: '보내기' }), '읽기', '보내기였는데 표시가 생겼다');
    assert.equal(웹.차례뒤할일({ ...j, 할일: '읽기' }), '읽기');
    fs.writeFileSync(j.out, '# 남의 답');
    const 옛 = (Date.now() - 600_000) / 1000;
    fs.utimesSync(j.out, 옛, 옛);
    assert.equal(웹.차례뒤할일({ ...j, 할일: '읽기' }), '건너뜀', '답이 생겼다 — 앞서 있던 답은 시작할 때 옮겨 두니 파일 때를 보지 않는다(12-25)');
  }
  // 기다리는 사이 다른 줄이 작업1의 답을 받았다 — 작업1은 보내지 않고(남의 답 그대로) 작업2만 보낸다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j1 = 줄작업(dir, 1), j2 = 줄작업(dir, 2);
    const 남의답 = '# 답\n\n대화: https://gemini.google.com/u/3/app/other00\n\n남의 답';
    process.env.FAKE_WAIT_WRITE = JSON.stringify({ [j1.out]: 남의답 });
    assert.equal(await 웹.돌리기([j1, j2], { _: [], 파일: [], 이름: 'wait-answered' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.mode, x.out]), [['보내기', '답2.md']], '작업1은 보내지 않는다');
    assert.equal(fs.readFileSync(j1.out, 'utf8'), 남의답, '남이 받은 답을 덮지 않는다');
    assert.match(찍힘.join('\n'), /건너뜀 {2}작업1 — 줄에서 기다리는 사이 답이 생겼다/);
  });
  // --덮어쓰기(12-25) — 앞서 있던 답은 줄에 서기 전에 옮겨 두고 새로 받는다. 기다리는 사이 남이 받은 답(작업1)도, 앞 작업의 옛 답을 옮기는 사이 온 답(작업3)도
  // 옮기거나 덮거나 다시 보내지 않는다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j1 = 줄작업(dir, 1), j2 = 줄작업(dir, 2), j3 = 줄작업(dir, 3);
    for (const j of [j1, j2, j3]) fs.writeFileSync(j.out, '# 답\n\n대화: https://gemini.google.com/u/3/app/old00\n\n옛 답');
    const 남의답 = '# 답\n\n대화: https://gemini.google.com/u/3/app/other00\n\n남의 답';
    process.env.FAKE_WAIT_WRITE = JSON.stringify({ [j1.out]: 남의답 });
    const 옮기기 = fs.renameSync;
    let 막힘 = 1;
    const 흉내 = t.mock.method(fs, 'renameSync', (a, b) => {
      if (a !== j1.out || !막힘) return 옮기기(a, b);
      막힘 = 0; 옮기기(j3.out, `${j3.out}.남이옮김`); fs.writeFileSync(j3.out, 남의답);
      throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
    });
    try { assert.equal(await 웹.돌리기([j1, j2, j3], { _: [], 파일: [], 덮어쓰기: true, 이름: 'overwrite' }, '보내기'), 0, 찍힘.join('\n')); } finally { 흉내.mock.restore(); }
    assert.deepEqual(본.ego().map((x) => [x.mode, x.out]), [['보내기', '답2.md']]);
    assert.deepEqual([j1, j3].map((j) => fs.readFileSync(j.out, 'utf8')), [남의답, 남의답]);
    assert.doesNotMatch(fs.readFileSync(j2.out, 'utf8'), /옛 답/, '새로 받은 답이 자리에 있다');
    const 옮긴 = fs.readdirSync(dir).filter((f) => /^답\d\.md\.옛-.+\.md$/.test(f));
    assert.deepEqual(옮긴.map((f) => /옛 답/.test(fs.readFileSync(path.join(dir, f), 'utf8'))), [true, true], '옛 답은 지우지 않는다');
  });
  // 기다리는 사이 다른 실행이 작업1을 agy에 묻기 시작했다(12-25) — 차례를 잡아도 작업1은 보내지 않고 작업2만 보낸다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j1 = 줄작업(dir, 1), j2 = 줄작업(dir, 2);
    const 물음 = t.mock.method(require('../tools/lib/카본agy보내기.js'), '웹보내기막을까', (out) => out === j1.out && 본.차례().length > 0);
    try { assert.equal(await 웹.돌리기([j1, j2], { _: [], 파일: [], 이름: 'wait-agy' }, '보내기'), 1, 찍힘.join('\n')); } finally { 물음.mock.restore(); }
    assert.deepEqual(본.ego().map((x) => [x.mode, x.out]), [['보내기', '답2.md']]);
    assert.match(찍힘.join('\n'), /안 함 {2}작업1 — 다른 실행이 지금 agy 터미널로 묻고 있다/);
  });
  // 기다리는 사이 다른 실행기가 c 줄로 보냈다(보냄 표시) — a를 잡아도 다시 보내지 않고, c 줄로 다시 서서 보낸 공간에서 읽는다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    process.env.FAKE_WAIT_WRITE = JSON.stringify({ [웹.표시경로(j.out)]: JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: 'synk-argon-web-p7-c', 계정: 3, 계정이름: '77unmet', 줄: 'gemini-c', 표식: 'abcdef12' }) });
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'wait-sent' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => [x.깃발, x.줄]), [[['--줄', 'c,b,a,d,e'], 'a'], [['--줄', 'c'], 'c']], 'a를 잡은 뒤 표시를 보고 c로 다시 선다');
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account, x.space]), [['읽기', '77unmet', 'synk-argon-web-p7-c']], 'a에서 다시 보내지 않는다');
    assert.match(찍힘.join('\n'), /작업1: 기다리는 사이 보냄 표시가 생겼다\(gemini-c\) — 다시 보내지 않고 그 줄에서 읽기/);
    assert.ok(fs.existsSync(j.out));
  });
});

// ── 12-17 줄에서 기다리는 사이 잡을 줄이 「쉼」이 되면(docs/현장노트/gemini_사진.md#argonweb-rest-while-waiting-20261217) ──
// 03:50~04:31 가격표 문구 의뢰가 e · f · c 줄을 차례로 잡았는데, 잡을 때마다 그 줄은 기다리는 사이 다른 세션이 서버 오류를 받아 쉬고 있었다.
// 그때는 「잡은 줄로 할 작업이 세 번 이어 없었다」로 멈췄다(보낸 것 0). 가짜 차례가 내줄 줄에 쉼을 적어(FAKE_REST_TAKES) 그 밤을 되풀이한다
const 쉼적기 = (dir, k, 분 = 30) => fs.writeFileSync(path.join(dir, `gemini-${k}.쉼`), JSON.stringify({ 까지: Date.now() + 분 * 60_000, 꼴: '서버오류', 까닭: '시험 — 다른 세션의 서버 오류', 누가: 'other' }));
const 헛잡음 = (글) => (글.match(/줄에서 기다리는 사이 쉬게 되었다/g) || []).length;

test('줄에서 기다리는 사이 잡은 줄이 쉬게 되면(12-17) — 빈 차례로 세지 않고 쉬지 않는 다른 줄로 다시 서서 보낸다 · 세 번 이어도 멈추지 않는다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'rest-while-waiting' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => [x.깃발, x.줄]), [
      [['--줄', 'c,b,a,d,e'], 'a'], [['--줄', 'c,b,d,e'], 'c'], [['--줄', 'b,d,e'], 'b'], [['--줄', 'd,e'], 'd'],
    ], '헛잡은 줄은 쉬는 동안 다음 바퀴에서 뺀다');
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account, x.줄]), [['보내기', 'synk.yuh', 'gemini-d']], '쉬는 줄에는 보내지 않는다');
    const 글 = 찍힘.join('\n');
    assert.equal(헛잡음(글), 3);
    assert.match(글, /잡은 줄\(gemini-a 77yuhbs\)이 줄에서 기다리는 사이 쉬게 되었다\(\d\d:\d\d까지 · 서버오류\) — 빈 차례로 세지 않고 쉬지 않는 다른 줄\(gemini-b · gemini-c · gemini-d · gemini-e\)로 다시 선다/);
    assert.match(글, /잡은 줄\(gemini-b unmet25\)이 줄에서 기다리는 사이 쉬게 되었다\(\d\d:\d\d까지 · 서버오류\) — 빈 차례로 세지 않고 쉬지 않는 다른 줄\(gemini-d · gemini-e\)로 다시 선다/);
    assert.doesNotMatch(글, /세 번 이어 없었다|멈춤: /);
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-d', '받음']], '헛잡은 차례는 쓰임 기록에 남기지 않는다');
    assert.deepEqual(본.정리().map(([space]) => space), [`${웹.기본공간}-d`], '헛잡은 차례는 공간을 열지 않았으니 치울 것도 없다');
    assert.ok(fs.existsSync(j.out));
  }, { 환경: { FAKE_REST_TAKES: '3' } });
});

test('모든 줄이 쉬게 되면(12-17) — 쉬는 줄도 쓴다(옛 규칙 그대로) · 기다리거나 멈추지 않고 웹에 먼저 보내고, 막히면 부른 쪽이 agy로 넘긴다(카본 통로)', async () => {
  // 잡을 때마다 그 줄이 쉬게 되어 다섯 줄을 차례로 헛잡으면, 마지막 줄을 잡을 때는 모든 줄이 쉰다 — 그 줄로 보낸다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'rest-all' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => [x.깃발[1], x.줄]), [['c,b,a,d,e', 'a'], ['c,b,d,e', 'c'], ['b,d,e', 'b'], ['d,e', 'd'], ['e', 'e']]);
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account]), [['보내기', 'unmet22']], '마지막 줄마저 쉬게 되면 쉬는 그 줄로 보낸다');
    assert.equal(헛잡음(찍힘.join('\n')), 4, '헛잡음은 쉬지 않는 줄이 남아 있을 때만');
    assert.ok(fs.existsSync(j.out));
  }, { 환경: { FAKE_REST_TAKES: '99' } });
  // 처음부터 모든 줄이 쉬면 모든 줄에 서서 잡은 줄로 그대로 보낸다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    for (const k of 'abcde') 쉼적기(dir, k);
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'rest-all-start' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => [x.깃발, x.줄]), [[['--줄', 'c,b,a,d,e'], 'a']]);
    assert.deepEqual(본.ego().map((x) => x.account), ['77yuhbs']);
    assert.equal(헛잡음(찍힘.join('\n')), 0);
  });
  // 쉬지 않던 한 줄에 섰는데 기다리는 사이 그 줄도 쉬게 되어 모든 줄이 쉬면 — 헛잡지 않고 그 줄로 보낸다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    for (const k of 'abcd') 쉼적기(dir, k);
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'rest-last' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => [x.깃발, x.줄]), [[['--줄', 'e'], 'e']]);
    assert.deepEqual(본.ego().map((x) => x.account), ['unmet22']);
    assert.equal(헛잡음(찍힘.join('\n')), 0);
  }, { 환경: { FAKE_REST_TAKES: '1' } });
});

test('빈 차례(옛길) — 차례가 서려던 줄 밖의 줄을 주거나(같은 이름이 이미 다른 줄을 쥠) 설 때 이미 쉬던 줄이면 쉬고 있어도 빈 차례로 세어 세 번이면 멈춘다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 줄: 'd', 이름: 'held-a' }, '보내기'), 1);
    assert.deepEqual(본.차례().map((x) => [x.깃발, x.줄]), [[['--줄', 'd'], 'a'], [['--줄', 'd'], 'a'], [['--줄', 'd'], 'a']]);
    assert.deepEqual(본.ego(), []);
    assert.match(찍힘.join('\n'), /멈춤: 잡은 줄\(gemini-a\)로 할 작업이 세 번 이어 없었다/);
  }, { 환경: { FAKE_HELD: 'a' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    쉼적기(dir, 'a');
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'held-a-rest' }, '보내기'), 1);
    assert.deepEqual(본.차례().map((x) => [x.깃발, x.줄]), [[['--줄', 'c,b,d,e'], 'a'], [['--줄', 'c,b,d,e'], 'a'], [['--줄', 'c,b,d,e'], 'a']], '쉬는 a는 빼고 섰는데 이미 쥔 a를 받았다');
    assert.deepEqual(본.ego(), []);
    assert.equal(헛잡음(찍힘.join('\n')), 0, '서려던 줄 밖이면 쉬어도 헛잡음으로 보지 않는다');
    assert.match(찍힘.join('\n'), /멈춤: 잡은 줄\(gemini-a\)로 할 작업이 세 번 이어 없었다/);
  }, { 환경: { FAKE_HELD: 'a' } });
  // 쉬는 c 줄에 보낸 작업1(읽기) 때문에 c에도 섰는데 기다리는 사이 남이 작업1의 답을 받았다 — c는 설 때 이미 쉬었으니 헛잡음이 아니라 빈 차례 한 번이고,
  // 작업2(보내기)는 다음 바퀴에 쉬지 않는 줄로 간다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    쉼적기(dir, 'c');
    const j1 = 줄작업(dir, 1), j2 = 줄작업(dir, 2);
    fs.writeFileSync(웹.표시경로(j1.out), JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: 'synk-argon-web-p7-c', 계정: 3, 계정이름: '77unmet', 줄: 'gemini-c' }));
    process.env.FAKE_WAIT_WRITE = JSON.stringify({ [j1.out]: '# 답\n\n대화: https://gemini.google.com/u/3/app/other00\n\n남의 답' });
    assert.equal(await 웹.돌리기([j1, j2], { _: [], 파일: [], 이름: 'rested-before' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => [x.깃발, x.줄]), [[['--줄', 'c,b,a,d,e'], 'c'], [['--줄', 'b,a,d,e'], 'b']]);
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account, x.out]), [['보내기', 'unmet25', '답2.md']]);
    assert.equal(헛잡음(찍힘.join('\n')), 0, '설 때 이미 쉬던 줄은 기다리는 사이 쉬게 된 것이 아니다');
    assert.match(찍힘.join('\n'), /건너뜀 {2}작업1 — 줄에서 기다리는 사이 답이 생겼다/);
  }, { 환경: { FAKE_LANE: 'c' } });
});

test('쉼 헛잡음 상한(12-17) — 잡을 때마다 그 줄이 쉬게 되는 일이 상한(기본은 켜진 웹 줄 수)만큼 이어지면 보내지 않고 멈추며 agy로 돌리라고 알린다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    웹.설정.쉼헛잡음한도 = 2;
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'rest-cap' }, '보내기'), 1);
    assert.deepEqual(본.차례().map((x) => x.줄), ['a', 'c']);
    assert.deepEqual(본.ego(), []);
    const 글 = 찍힘.join('\n');
    assert.match(글, /멈춤: 잡은 줄이 줄에서 기다리는 사이 쉬게 된 일이 2번 이어졌다\(마지막 gemini-c · 서버오류\) — .*agy/);
    assert.match(글, /안 함 {2}작업1 — 잡은 줄이 줄에서 기다리는 사이 쉬게 된 일이 2번/);
    assert.ok(!fs.existsSync(웹.표시경로(j.out)), '보내지 않았다');
  }, { 환경: { FAKE_REST_TAKES: '99' } });
  // 기본(0)은 그 실행의 켜진 웹 줄 수다(12-17 저녁 — 여섯 줄이 여덟 줄이 되자 고정 6은 쉬지 않는 줄을 둘 남기고 멈출 수 있었다). 쉼이 풀리지 않으면
  // 헛잡음은 줄 수보다 하나 적게만 난다(위 「모든 줄이 쉬게 되면」은 다섯 줄에 넷). 앞서 쉬던 줄이 풀리자마자 또 쉬게 되는 판(FAKE_REST_CLEAR)이면
  // 다섯 줄에서는 다섯 번째, 고른 줄이 셋이면 세 번째 헛잡음에 멈춘다
  for (const [줄, 이름, 차례줄] of [[undefined, 'rest-cap-lanes', ['a', 'c', 'a', 'c', 'a']], ['c,d,e', 'rest-cap-picked', ['c', 'd', 'c']]]) {
    await 여러줄시험(async (dir, 찍힘, 본) => {
      const j = 줄작업(dir, 1);
      assert.equal(await 웹.돌리기([j], { _: [], 파일: [], ...(줄 ? { 줄 } : {}), 이름 }, '보내기'), 1, 찍힘.join('\n'));
      assert.deepEqual(본.차례().map((x) => x.줄), 차례줄);
      assert.deepEqual(본.ego(), []);
      assert.match(찍힘.join('\n'), new RegExp(`멈춤: 잡은 줄이 줄에서 기다리는 사이 쉬게 된 일이 ${차례줄.length}번 이어졌다\\(마지막 gemini-${차례줄.at(-1)} · 서버오류\\) — .*agy`));
    }, { 환경: { FAKE_REST_TAKES: '99', FAKE_REST_CLEAR: '1' } });
  }
  assert.equal(웹.설정.쉼헛잡음한도, 0, '시험 밖 기본은 0(켜진 웹 줄 수)');
});

test('여러 줄 — a 말고 다른 줄에서 화면 계정이 다르면 그 줄만 끄고(차례 끄기 c) 그 건을 다른 줄로 다시 보낸다 · a에서 다르면 옛날처럼 멈춘다 · sorry면 모든 줄을 끈다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'wrong-c' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.끄기().map((x) => x.키), ['c']);
    assert.match(fs.readFileSync(path.join(dir, 'gemini-c.off'), 'utf8'), /gemini-c 계정 확인 실패 · wrong-c — 계정이 77unmet가 아님/);
    assert.ok(!fs.existsSync(path.join(dir, 'gemini-a.off')), '다른 줄은 그대로');
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e'], ['--줄', 'b,a,d,e']], 'c를 끈 뒤에는 남은 줄로');
    assert.deepEqual(본.ego().map((x) => x.account), ['77unmet', 'unmet25'], '남은 줄 가운데 역할 차례 맨 앞(b)');
    assert.ok(fs.existsSync(j.out));
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-c', '멈춤'], ['gemini-b', '받음']]);
  }, { 환경: { FAKE_LANE: 'c', FAKE_WRONG_ACCOUNT: '77unmet' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'wrong-a' }, '보내기'), 1);
    assert.deepEqual(본.끄기(), [], 'a는 끄지 않는다');
    assert.match(찍힘.join('\n'), /멈춤: 계정이 77yuhbs가 아님/);
  }, { 환경: { FAKE_WRONG_ACCOUNT: '77yuhbs' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'sorry-d' }, '보내기'), 1);
    assert.deepEqual(본.끄기().map((x) => x.키), ['모두']);
    assert.ok('abcde'.split('').every((k) => fs.existsSync(path.join(dir, `gemini-${k}.off`))), '같은 회선이라 모든 줄');
    assert.match(fs.readFileSync(path.join(dir, 'gemini-e.off'), 'utf8'), /로봇 확인\(sorry\) · sorry-d/);
  }, { 환경: { FAKE_LANE: 'd', FAKE_SORRY: 'synk.yuh' } });
});

test('여러 줄 — 이름 붙은 ego 줄(차례 ego=)은 그 서버 · Default 프로필 · synk-argon-web-<키>로, 그 ego를 못 쓰면 그 줄은 빼고 서고, 못 붙으면 다른 줄로 다시', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'ego-b' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.준비부름(), ['gemini-x']);
    assert.deepEqual(본.ego().map((x) => [x.어느, x.u, x.account, x.space, x.profile, x.줄]), [['gemini-x', 0, 'unmet25', 'synk-argon-web-b', 'Default', 'gemini-b']]);
  }, { 환경: { FAKE_LANE: 'b', FAKE_EGO_LANE: 'b=gemini-x' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'ego-b-no' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,a,d,e']]);
    assert.equal(본.ego()[0].어느, '메인');
    assert.match(찍힘.join('\n'), /ego 서버 gemini-x를 못 쓴다 — 가짜 — ego 서버 gemini-x 없음 · 그 줄은 쓰지 않는다/);
  }, { 서버됨: false, 환경: { FAKE_LANE: 'b', FAKE_EGO_LANE: 'b=gemini-x' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'ego-b-noconn' }, '보내기'), 0, 찍힘.join('\n'));
    assert.ok(!fs.existsSync(path.join(dir, 'gemini-b.off')), '못 붙은 것은 계정 문제가 아니라 줄을 끄지 않는다');
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e'], ['--줄', 'c,a,d,e']]);
    assert.deepEqual(본.ego().map((x) => x.어느), ['gemini-x', '메인']);
    assert.match(찍힘.join('\n'), /ego 서버 gemini-x에 못 붙었다 · 그 건은 다른 줄로 다시 선다/);
  }, { 환경: { FAKE_LANE: 'b', FAKE_EGO_LANE: 'b=gemini-x', FAKE_NO_CONNECT: 'gemini-x' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    끔(dir, 'b');
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'ego-b-off' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.준비부름(), [], '꺼진 ego 줄 때문에 창을 띄우지 않는다');
  }, { 환경: { FAKE_EGO_LANE: 'b=gemini-x' } });
});

test('여러 줄 — 메인 ego를 보통 세션(굽기)이 쥐고 있으면 올리기 잠금을 내려놓고 그 세션이 놓을 때까지 기다린 뒤 올린다 · 이름 붙은 ego 줄은 안 기다린다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'wait-plain' }, '보내기'), 0, 찍힘.join('\n'));
    assert.equal(찍힘.filter((l) => /메인 ego를 보통 세션\(gemini-a bake\)이 쥐고 있다 — 같은 브라우저라 그 세션이 놓을 때까지 올리지 않고 기다린다/.test(l)).length, 1, '알림은 한 번');
    assert.ok(Number(fs.readFileSync(path.join(dir, '줄들셈.txt'), 'utf8')) >= 5, '놓을 때까지 다시 봤다');
    assert.ok(fs.existsSync(j.out));
    assert.ok(!fs.existsSync(path.join(dir, 'upload.lock')), '잠금은 풀렸다');
  }, { 환경: { FAKE_LANE: 'c', FAKE_PLAIN_UNTIL: '4' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'ego-no-wait' }, '보내기'), 0, 찍힘.join('\n'));
    assert.ok(!찍힘.some((l) => /보통 세션/.test(l)), '다른 브라우저(이름 붙은 ego) 줄은 메인 ego 보통 세션을 안 기다린다');
    assert.equal(본.ego()[0].어느, 'gemini-x');
  }, { 환경: { FAKE_LANE: 'b', FAKE_EGO_LANE: 'b=gemini-x', FAKE_PLAIN_UNTIL: '99' } });
});

test('여러 줄 — 늦은 답은 보낸 줄 표시를 남기고, 다음 부름은 다시 보내지 않고 그 줄 · 그 공간으로 읽는다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    process.env.FAKE_LATE = 'synk.yuh';
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'late-d' }, '보내기'), 1);
    const 표시 = JSON.parse(fs.readFileSync(웹.표시경로(j.out), 'utf8'));
    assert.deepEqual([표시.줄, 표시.계정이름, 표시.계정, 표시.공간], ['gemini-d', 'synk.yuh', 4, `${웹.기본공간}-d`]);
    delete process.env.FAKE_LATE;
    process.env.FAKE_LANE = 'a';
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'late-d' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e'], ['--줄', 'd']], '다시 부르면 보내기가 아니라 d 줄 읽기');
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account, x.space]), [['보내기', 'synk.yuh', `${웹.기본공간}-d`], ['읽기', 'synk.yuh', `${웹.기본공간}-d`]]);
  }, { 환경: { FAKE_LANE: 'd' } });
});

test('여러 줄 확인 — 줄을 안 고르면 a, --줄 c면 c 계정, --여러줄이면 먼저 비는 줄 · 꺼진 줄은 서지 않고 · a 말고 다른 줄의 계정이 다르면 그 줄을 끈다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.확인({ _: [], 파일: [], 이름: 'chk' }), 0, 찍힘.join('\n'));
    assert.equal(await 웹.확인({ _: [], 파일: [], 줄: 'c', 이름: 'chk-c' }), 0, 찍힘.join('\n'));
    assert.equal(await 웹.확인({ _: [], 파일: [], 여러줄: true, 이름: 'chk-any' }), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'a'], ['--줄', 'c'], ['--여러줄']]);
    assert.deepEqual(본.ego().map((x) => [x.mode, x.u, x.account, x.space]), [['확인', 2, '77yuhbs', 웹.기본공간], ['확인', 3, '77unmet', `${웹.기본공간}-c`], ['확인', 2, '77yuhbs', 웹.기본공간]]);
    assert.match(찍힘.join('\n'), /통과 · gemini-c \/u\/3 77unmet/);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    끔(dir, 'c', '2026-11-12 19:51:38 새 줄 — 한 줄씩 켠다');
    assert.equal(await 웹.확인({ _: [], 파일: [], 줄: 'c', 이름: 'chk-c-off' }), 1);
    assert.deepEqual(본.차례(), [], '꺼진 줄을 끝없이 기다리지 않게 서지 않는다');
    assert.match(찍힘.join('\n'), /고른 줄\(c\)을 지금 못 쓴다 — 꺼짐: gemini-c\(/);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.확인({ _: [], 파일: [], 줄: 'e', 이름: 'chk-e-wrong' }), 1);
    assert.match(fs.readFileSync(path.join(dir, 'gemini-e.off'), 'utf8'), /gemini-e 계정 확인 실패 · chk-e-wrong/, '확인에서도 다른 줄 계정이 다르면 그 줄을 끈다');
  }, { 환경: { FAKE_WRONG_ACCOUNT: 'unmet22' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.확인({ _: [], 파일: [], 줄: 'b', 이름: 'chk-ego-b' }), 0, 찍힘.join('\n'));
    assert.deepEqual(본.준비부름(), ['gemini-x']);
    assert.deepEqual(본.ego().map((x) => [x.어느, x.mode, x.u, x.account, x.profile]), [['gemini-x', '확인', 0, 'unmet25', 'Default']]);
  }, { 환경: { FAKE_EGO_LANE: 'b=gemini-x' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.확인({ _: [], 파일: [], 줄: 'b', 이름: 'chk-ego-b-no' }), 1);
    assert.deepEqual(본.차례(), [], 'ego를 못 쓰면 서지 않는다');
  }, { 서버됨: false, 환경: { FAKE_EGO_LANE: 'b=gemini-x' } });
});

test('안 보내짐 뒤 다시 보내기(11-13) — 보내기 부름에서 옛 표시를 읽어 「안 보내짐」(20분 지난 표시를 옛 검사로 옮김)이면 쉬고 한 번 다시 보내 받고, 읽기만 시킨 부름은 다시 안 보낸다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    fs.writeFileSync(웹.표시경로(j.out), JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: 웹.기본공간, 계정: 2, 계정이름: '77yuhbs', 줄: 'gemini-a' }));
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'unsent-once' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => x.mode), ['읽기', '보내기'], '표시가 있으면 먼저 읽고, 안 보내짐이면 한 번 다시 보낸다');
    assert.ok(fs.existsSync(j.out));
    assert.match(찍힘.join('\n'), /작업1: 안 보내짐 — \d+초 쉬고 한 번 다시 보낸다/);
    assert.deepEqual(본.쓰임().map((x) => x.결과), ['안 보내짐', '받음']);
  }, { 환경: { FAKE_UNSENT_ONCE: '77yuhbs' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    fs.writeFileSync(웹.표시경로(j.out), JSON.stringify({ 시각: '2026-11-12 19:00:00', 공간: 웹.기본공간, 계정: 2, 계정이름: '77yuhbs', 줄: 'gemini-a' }));
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'read-only-unsent' }, '읽기'), 1);
    assert.deepEqual(본.ego().map((x) => x.mode), ['읽기'], '읽기만 시킨 부름은 다시 보내지 않는다');
    assert.ok(!fs.existsSync(j.out));
  }, { 환경: { FAKE_UNSENT_ONCE: '77yuhbs' } });
});

test('사라지면 보통(12-05 유호님 「그렇게 해」) — 작업 「사라지면: 보통」은 안 보내짐 뒤 한 번 다시 보낼 때만 사고 수준 「보통」, 처음 보내기 · Gemini 오류 뒤 · 표시 없는 작업은 그대로', async () => {
  // 판단 함수 — 「보통」은 순위 1인 첫 항목, 없으면 null(높은 단계로 물러서지 않는다), 바람이 없으면 가장 높은 단계
  assert.deepEqual(웹.고를수준(['낮음\nFast', '보통\n균형 잡힌 깊이', '높음\n매우 철저함'], '보통'), { 글: '보통', 순위: 1, 차례: 1 });
  assert.deepEqual(웹.고를수준(['낮음', '보통', '높음']), { 글: '높음', 순위: 2, 차례: 2 });
  assert.equal(웹.고를수준(['낮음', '높음', 'Max'], '보통'), null);
  const 판단 = new Function(`${웹.판단머리()}\nreturn { 고를수준 };`)();
  assert.deepEqual(판단.고를수준(['낮음', '보통'], '보통'), { 글: '보통', 순위: 1, 차례: 1 }, '페이지 스크립트에 소스째 붙는다');
  // 작업 파일 — 「보통」만 받는다
  const d = 임시();
  const 맹 = 웹.작업만들기({ files: [], prompt: '질문', out: '답.md', 사라지면: '보통' }, d, '맹');
  assert.equal(맹.사라지면, '보통');
  assert.deepEqual(웹.작업문제(맹), []);
  assert.equal(웹.작업만들기({ files: [], prompt: '질문', out: '답.md' }, d, '그냥').사라지면, undefined);
  assert.match(웹.작업문제(웹.작업만들기({ files: [], prompt: '질문', out: '답.md', 사라지면: '낮음' }, d, '틀림')).join('\n'), /「사라지면」은 「보통」만 쓴다/);
  // JOB — 보내기에만, 「보통」일 때만 붙는다
  const JOB = (job, mode) => JSON.parse(웹.페이지글(job, 1, mode, 'acct').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.equal(JOB({ ...맹, 수준: '보통' }, '보내기').수준, '보통');
  assert.equal(JOB({ ...맹, 수준: '보통' }, '읽기').수준, undefined);
  assert.equal(JOB(맹, '보내기').수준, undefined, '작업 파일의 「사라지면」만으로는 처음 보내기가 보통이 되지 않는다');
  // 돌리기 — 표시가 남은 맹검 작업이 안 보내짐이면 보통으로 한 번 다시 보낸다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = { ...줄작업(dir, 1), 사라지면: '보통' };
    fs.writeFileSync(웹.표시경로(j.out), JSON.stringify({ 시각: '2026-12-05 01:00:00', 공간: 웹.기본공간, 계정: 2, 계정이름: '77yuhbs', 줄: 'gemini-a' }));
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'unsent-normal' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.mode, x.수준]), [['읽기', null], ['보내기', '보통']]);
    assert.match(찍힘.join('\n'), /작업1: 안 보내짐 — \d+초 쉬고 한 번 다시 보낸다\(사고 수준 「보통」\)/);
    assert.ok(fs.existsSync(j.out));
  }, { 환경: { FAKE_UNSENT_ONCE: '77yuhbs' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    fs.writeFileSync(웹.표시경로(j.out), JSON.stringify({ 시각: '2026-12-05 01:00:00', 공간: 웹.기본공간, 계정: 2, 계정이름: '77yuhbs', 줄: 'gemini-a' }));
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'unsent-plain' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.mode, x.수준]), [['읽기', null], ['보내기', null]], '「사라지면」이 없는 작업은 예전 그대로 가장 높은 단계');
  }, { 환경: { FAKE_UNSENT_ONCE: '77yuhbs' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = { ...줄작업(dir, 1), 사라지면: '보통' };
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'error-normal' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.mode, x.수준]), [['보내기', null], ['보내기', null]], 'Gemini 오류(대화는 생겼다) 뒤 다시 보내기는 그대로');
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md' } });
});

test('사라짐이 두 번 이어지면 묶음을 멈춘다(11-13) — 사라진 건은 표시를 둔 「보냄」(1분 뒤 다시 읽기 안 함), 남은 건은 「안 함」, 줄은 끄지 않는다 · 사이에 받으면 다시 센다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const jobs = [줄작업(dir, 1), 줄작업(dir, 2), 줄작업(dir, 3)];
    assert.equal(await 웹.돌리기(jobs, { _: [], 파일: [], 이름: 'vanish-twice' }, '보내기'), 1, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.mode, x.out]), [['보내기', '답1.md'], ['보내기', '답2.md']], '사라짐 둘 뒤로는 보내지 않고 · 1분 뒤 다시 읽지도 않는다');
    assert.deepEqual(본.쓰임().map((x) => x.결과), ['보냄', '보냄']);
    assert.deepEqual(본.끄기(), [], '로봇 확인이 아니니 줄은 끄지 않는다');
    assert.match(찍힘.join('\n'), /두 번 이어 사라졌다/);
    assert.ok(fs.existsSync(웹.표시경로(jobs[0].out)) && fs.existsSync(웹.표시경로(jobs[1].out)), '사라진 건의 표시는 그대로(20분 뒤 읽기)');
    assert.ok(jobs.every((j) => !fs.existsSync(j.out)));
  }, { 환경: { FAKE_VANISH_OUTS: '답1.md,답2.md' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const jobs = [줄작업(dir, 1), 줄작업(dir, 2), 줄작업(dir, 3)];
    // 작업1 사라짐 → 작업2 받음(센 것 비움) → 작업3 사라짐 — 이어진 사라짐이 아니니 멈추지 않는다(비우는 줄이 빠지면 여기서 멈춘다)
    assert.equal(await 웹.돌리기(jobs, { _: [], 파일: [], 이름: 'vanish-reset' }, '보내기'), 1, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => x.out), ['답1.md', '답2.md', '답3.md']);
    assert.deepEqual(본.쓰임().map((x) => x.결과), ['보냄', '받음', '보냄']);
    assert.ok(fs.existsSync(jobs[1].out));
    assert.doesNotMatch(찍힘.join('\n'), /두 번 이어 사라졌다/);
  }, { 환경: { FAKE_VANISH_OUTS: '답1.md,답3.md' } });
});

// ── Gemini 오류 · 거절 문구(11-13) — 「오류가 발생했습니다. / 다시 시도」 · 「저는 그런 것을 하도록 프로그램되지 않았습니다.」를 답으로 써 「받음」으로 셌다 ──

test('Gemini 오류 문구 — 답 대신 뜬 오류 · 거절만 잡고, 오류를 짚는 진짜 답은 놓아 둔다 · 페이지 스크립트 앞 판단 함수로도 같다', () => {
  const 판단 = new Function(`${웹.판단머리()}\nreturn { Gemini오류답 };`)();
  for (const 잡기 of [웹.Gemini오류답, 판단.Gemini오류답]) {
    assert.equal(잡기('Gemini의 응답\n오류가 발생했습니다.\n다시 시도'), '오류가 발생했습니다.', '11-13 01:49 unmet25 답 그대로');
    assert.equal(잡기('Gemini의 응답\n\n저는 그런 것을 하도록 프로그램되지 않았습니다.'), '저는 그런 것을 하도록 프로그램되지 않았습니다.', '11-13 05:31 거절');
    assert.equal(잡기('오류가 발생했습니다'), '오류가 발생했습니다');
    assert.equal(잡기('Gemini의 응답\r\n죄송합니다. 문제가 발생했습니다.\r\n다시 시도해 주세요.'), '죄송합니다. 문제가 발생했습니다. 다시 시도해 주세요.');
    assert.equal(잡기('Something went wrong (13)\nTry again'), 'Something went wrong (13)');
    assert.equal(잡기('Gemini의 응답\n\n요청하신 작업을 처리하는 중에 오류가 발생했습니다. 다시 시도해 주시겠어요?'),
      '요청하신 작업을 처리하는 중에 오류가 발생했습니다. 다시 시도해 주시겠어요?', '12-07 12:29 yuhobuilds 맹검 답 그대로');
    for (const 오류문장 of [ // 12-07 공용 .tmp/미학맹검 답 그대로 — 옛 판이 모두 「받음」으로 셌다
      '죄송합니다. 문제가 발생했습니다. 요청을 다시 시도해 주세요.', // reserve-solio 답_1_306523(unmet25)
      '오류가 발생한 것 같습니다. 다른 작업을 도와드릴까요?', // reserve-solio 답_3_060996(unmet25) · 맹검-202612071018 답_2_b6abd8(synk.yuh)
      '요청을 처리하는 데 어려움이 있습니다. 대신 다른 것을 도와드릴까요?', // 맹검-202612071018 답_1_8b32b2(synk.yuh)
    ]) {
      assert.equal(잡기(`Gemini의 응답\n\n${오류문장}`), 오류문장);
      assert.equal(잡기(`Gemini의 응답\n\n${오류문장}`, true), '오류', '꼴만 — 오류 문장은 오류');
    }
    assert.equal(잡기('Gemini의 응답\n\n저는 그런 것을 하도록 프로그램되지 않았습니다.', true), '거절', '꼴만 — 거절은 거절');
    assert.equal(잡기('Gemini의 응답\n\n{"낱장":[]}', true), '', '꼴만 — 진짜 답은 빈 글');
    assert.equal(잡기('I’m not programmed to do that.'), 'I’m not programmed to do that.');
    for (const 거절 of [
      '저는 언어 모델일 뿐이라 그것을 이해하고 대응할 능력이 없기 때문에 도와드릴 수가 없습니다.', // 11-13 첫날끝 10q 답 3
      '그것을 도와드릴 수는 없습니다. 저는 언어 모델일 뿐이에요.', // 11-13 첫날끝 10r 답 1
      'I’m a language model and don’t have the capacity to help with that.',
      "I'm a text-based AI, and that is outside of my capabilities.",
      "I'm just a language model, so I can't help you with that.",
      "I'm not able to help with that, as I'm only a language model.",
    ]) assert.equal(잡기(`Gemini의 응답\n\n${거절}`), 거절);
    for (const 진짜 of [
      '', '다시 시도', 'Gemini의 응답', '사과',
      '첨부된 화면 이미지 4장(화면05.jpg, 화면06.jpg)이 모두 파일 열기 오류로 확인되지 않아 판정을 진행할 수 없습니다.',
      '이 화면은 언어 모델 설명이 너무 길다 — 줄인다.',
      '저는 언어 모델일 뿐이지만, 번역은 도와드릴 수 있습니다.', // GPT 검수 GA2 — 거절이 아닌 답
      "I'm a language model, and I can help with that.",
      'As a language model, I cannot run code. Use print(1 + 1) to output 2.', // GPT 다시 검수 GA2 — 제약을 말한 뒤 답이 이어진다
      '저는 언어 모델일 뿐이라 실행은 도와드릴 수 없지만, print(1+1)은 2를 냅니다.',
      '저는 언어 모델일 뿐이라 그것을 이해하지 못해서 도와드릴 수가 없습니다. 대신 화면 3을 보면 글이 잘립니다.',
      '저는 언어 모델일 뿐이라 직접 실행은 못하지만 print(1+1)은 2를 출력하고 실행 자체는 도와드릴 수가 없습니다.', // GPT 다시 검수 1113d GA1 — 사이에 답이 낀 글
      "I'm a language model, print(1 + 1) outputs 2, but I can't help you with that.",
      '화면 3의 「오류가 발생했습니다」 안내가 너무 작다 — 키운다.',
      '요청하신 작업을 처리하는 중에 오류가 발생했습니다. 다시 시도해 주시겠어요? 라는 안내가 화면 2에서 잘린다.',
      '요청하신 작업을 처리하는 중에 화면 3을 먼저 봤고 오류가 발생했습니다.',
      '오류가 발생한 것 같습니다. 화면 2의 저장 단추를 누르면 빈 창이 뜹니다.',
      '요청을 처리하는 데 어려움이 있습니다. 대신 다른 것을 도와드릴까요? 화면 1은 통과입니다.',
      '죄송합니다. 문제가 발생했습니다. 요청을 다시 시도해 주세요 라는 안내가 잘린다.',
      'Gemini의 응답\n오류가 발생했습니다.\n2번 화면의 안내 글이 잘린다.\n3번 화면은 그대로 둔다.',
      'Gemini의 응답\n{"낱장":[{"번호":"01","판정":"기각","점수":3,"약점":["오류가 발생했습니다 안내가 겹친다"]}]}',
      `오류가 발생했습니다. ${'가'.repeat(80)}`,
    ]) assert.equal(잡기(진짜), '', JSON.stringify(진짜));
  }
});

test('Gemini 오류 — 결과는 「Gemini 오류」(대화 주소 · 옮긴 기록), 표시를 못 옮겨 남았으면 「보냄」(다시 보내지 않는다)', () => {
  const 대화 = 'https://gemini.google.com/u/8/app/772ae5c0aeca19a0';
  const 실패줄 = JSON.stringify({ step: 'fail', kind: 'Gemini오류', why: 'Gemini가 답 대신 오류 · 거절 문구를 냈다(「오류가 발생했습니다.」)', url: 대화, record: 'x/답.md.안보내짐.json' });
  const r = 웹.결과가르기(`${JSON.stringify({ step: 'sent', url: 'https://gemini.google.com/u/8/app' })}\n${JSON.stringify({ step: 'gemini-error', url: 대화 })}\n${실패줄}\n`, false);
  assert.deepEqual([r.결과, r.url, r.기록], ['Gemini 오류', 대화, 'x/답.md.안보내짐.json']);
  assert.match(r.까닭, /오류가 발생했습니다/);
  assert.equal(웹.결과가르기(실패줄, true).결과, '보냄');
});

test('Gemini 오류 — 앞 판이 오류 문구로 써 둔 답 파일은 답이 없는 것으로 보고 다시 한다(옮기거나 지우지 않는다) · 진짜 답은 그대로', () => {
  const d = 임시();
  const out = path.join(d, '답_2_97c1cb.md');
  fs.writeFileSync(out, '# 아르곤 답 — 2026-11-13 01:49:48\r\n\r\n대화: https://gemini.google.com/u/8/app/772ae5c0aeca19a0\r\n올린 것: 화면05.png · 화면06.png · 유호님_기준.md\r\n\r\nGemini의 응답\r\n오류가 발생했습니다.\r\n다시 시도\r\n');
  const 진짜 = path.join(d, '답_1_aaaaaa.md');
  fs.writeFileSync(진짜, '# 아르곤 답 — 2026-11-13 01:37:53\n\n대화: https://gemini.google.com/u/8/app/847a69a8b7813119\n올린 것: 화면01.png\n\nGemini의 응답\n\n{"낱장":[{"번호":"01","판정":"통과"}]}\n');
  const 짧은진짜 = path.join(d, '답_V.md');
  fs.writeFileSync(짧은진짜, '# 사라짐 고침 시험 — 2026-11-13 02:10:00\n\n대화: https://gemini.google.com/u/3/app/1\n올린 것: 사과.png\n\nGemini의 응답\n사과\n');
  const 없음 = path.join(d, '없음.md');
  const 새꼴 = path.join(d, '답_1_6e2bfe.md'); // 12-07 12:29 yuhobuilds 맹검 답 파일 그대로 — 「받음」으로 셌다
  fs.writeFileSync(새꼴, '# 아르곤 답 — 2026-12-07 12:29:10\n\n대화: https://gemini.google.com/u/1/app/66b098cc656e5215\n올린 것: 화면01.png · 유호님_기준.md\n\nGemini의 응답\n\n요청하신 작업을 처리하는 중에 오류가 발생했습니다. 다시 시도해 주시겠어요?\n');
  assert.equal(웹.오류답파일(새꼴), '요청하신 작업을 처리하는 중에 오류가 발생했습니다. 다시 시도해 주시겠어요?');
  assert.equal(웹.답있음(새꼴), false, '새 꼴 오류 답도 답이 아니다 — 다시 보낸다');
  fs.unlinkSync(새꼴);
  assert.equal(웹.오류답파일(out), '오류가 발생했습니다.');
  assert.deepEqual([웹.오류답파일(진짜), 웹.오류답파일(짧은진짜), 웹.오류답파일(없음)], ['', '', ''], '짧아도 진짜 답이면 그대로');
  assert.deepEqual([웹.답있음(out), 웹.답있음(진짜), 웹.답있음(짧은진짜), 웹.답있음(없음)], [false, true, true, false]);
  assert.equal(웹.할일정하기({ out }, '보내기'), '보내기', '오류 답은 답이 아니다 — 다시 보낸다');
  assert.equal(웹.할일정하기({ out: 진짜 }, '보내기'), '건너뜀');
  assert.equal(웹.차례뒤할일({ out, 할일: '보내기' }), '보내기', '줄에서 기다린 뒤에도 오류 답은 건너뛰지 않는다');
  assert.equal(웹.차례뒤할일({ out: 진짜, 할일: '보내기' }), '건너뜀', '그새 남이 받은 진짜 답은 덮지 않는다');
  assert.equal(웹.다시할일({ out, 할일: '보내기' }), '보내기');
  assert.equal(웹.다시할일({ out: 진짜, 할일: '보내기' }), '그만');
  assert.equal(웹.새답(out, Date.now() - 1000), null, '그새 옛 판 실행기가 쓴 오류 답은 받은 것이 아니다');
  assert.ok(웹.새답(진짜, Date.now() - 60_000));
  assert.deepEqual(fs.readdirSync(d).sort(), ['답_1_aaaaaa.md', '답_2_97c1cb.md', '답_V.md'], '어느 파일도 옮기거나 지우지 않는다(남이 쓰는 중일 수 있다 — GPT 검수 GA1 · GA3)');
});

test('답 자리(12-25 Fable 설계 검토) — 여러 실행이 같은 때에 옮기고 써도 하나만 자리를 갖고, 늦은 답은 저마다 곁에, 옛 답은 옮긴 이름으로 남는다', async () => {
  const { Worker } = require('node:worker_threads');
  const dir = 임시(), 판수 = 30, 일꾼수 = 4;
  const 자리 = (i) => path.join(dir, `답_${i}.md`);
  for (let i = 0; i < 판수; i += 1) fs.writeFileSync(자리(i), `옛 ${i}`);
  const 코드 = `const { workerData: w, parentPort } = require('node:worker_threads');
    const 웹 = require(w.도구), fs = require('node:fs/promises'), 문 = new Int32Array(w.문);
    let 걸음 = 0;
    const 모이기 = () => { 걸음 += 1; Atomics.add(문, 0, 1); Atomics.notify(문, 0); for (let n; (n = Atomics.load(문, 0)) < w.일꾼수 * 걸음;) Atomics.wait(문, 0, n, 1000); };
    (async () => {
      const 한일 = [];
      for (const out of w.자리들) { 모이기(); const 표 = 웹.옛답표(out, true); 모이기(); const 옛 = await 웹.옛답치우기(out, 표); 모이기(); 한일.push([await 웹.답쓰기(fs, out, '새 ' + w.번호, 'agy'), 옛]); }
      parentPort.postMessage(한일);
    })();`;
  const 문 = new SharedArrayBuffer(4), 자리들 = Array.from({ length: 판수 }, (_, i) => 자리(i));
  const 모두 = await Promise.all(Array.from({ length: 일꾼수 }, (_, 번호) => new Promise((됨, 안됨) => {
    new Worker(코드, { eval: true, workerData: { 도구: require.resolve('../tools/아르곤웹.js'), 자리들, 번호, 일꾼수, 문 } }).once('message', 됨).once('error', 안됨);
  })));
  for (let i = 0; i < 판수; i += 1) {
    const 쓴곳 = 모두.map((x) => x[i][0]), 옮긴곳 = 모두.map((x) => x[i][1]).filter(Boolean);
    assert.equal(쓴곳.filter((f) => f === 자리(i)).length, 1, `답_${i}: 자리를 가진 실행은 하나`);
    assert.equal(new Set(쓴곳).size, 일꾼수, '곁 이름은 겹치지 않는다');
    assert.deepEqual(쓴곳.map((f) => fs.readFileSync(f, 'utf8')), 모두.map((_, 번호) => `새 ${번호}`), '돌려받은 경로마다 제 답이 있다');
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith(`답_${i}.md.옛-`)).map((f) => path.join(dir, f)), 옮긴곳, '옮긴 실행은 하나');
    assert.deepEqual(옮긴곳.map((f) => fs.readFileSync(f, 'utf8')), [`옛 ${i}`]);
  }
  assert.equal(fs.readdirSync(dir).length, 판수 * (일꾼수 + 1), '자리에 올린 답의 곁 이름은 남지 않는다');
});

test('답 자리 — 잠깐 막힌 것은 다시 해서 되고, 끝내 못 올리면 답을 곁에 남긴 채 알리며, 옛 답을 못 옮기면 그만둔다', async (t) => {
  t.mock.method(globalThis, 'setTimeout', (f) => setImmediate(f)); // 쉬는 때를 기다리지 않는다
  const dir = 임시(), 자리 = (n) => path.join(dir, n);
  const 막힘 = (바탕, 이름, code, 번) => ({ ...바탕, [이름]: (...a) => { if ((번 -= 1) >= 0) throw Object.assign(new Error(code), { code }); return 바탕[이름](...a); } });
  assert.equal(await 웹.답쓰기(막힘(fs.promises, 'link', 'EPERM', 3), 자리('가.md'), '새 답', '웹'), 자리('가.md'));
  assert.equal(fs.readFileSync(자리('가.md'), 'utf8'), '새 답');
  await assert.rejects(웹.답쓰기(막힘(fs.promises, 'link', 'EPERM', 99), 자리('나.md'), '받은 답', '웹'), (e) => {
    assert.match(e.message, /올리지 못했다\(EPERM\)/);
    assert.equal(fs.readFileSync(/받은 답은 (.+)에 있다/.exec(e.message)[1], 'utf8'), '받은 답');
    return !fs.existsSync(자리('나.md'));
  });
  fs.writeFileSync(자리('다.md'), '옛 답');
  const 다 = 웹.옛답표(자리('다.md'), true);
  await assert.rejects(웹.옛답치우기(자리('다.md'), 다, 막힘(fs, 'renameSync', 'EBUSY', 99)), /옮기지 못했다\(EBUSY · /);
  assert.equal(fs.readFileSync(자리('다.md'), 'utf8'), '옛 답', '못 옮기면 그대로 둔다');
  assert.equal(fs.readFileSync(await 웹.옛답치우기(자리('다.md'), 다, 막힘(fs, 'renameSync', 'EBUSY', 3)), 'utf8'), '옛 답');
  assert.equal(fs.existsSync(자리('다.md')), false);
});

test('답 자리 — 시작할 때 본 그 파일만, 잠금을 쥐고 옮긴다: 그 뒤에 온 답은 두고, 제대로 된 답은 --덮어쓰기일 때만 옮긴다(12-25 검수 d · e GA1 · GA2 · GA3)', async (t) => {
  const dir = 임시(), 자리 = (n) => path.join(dir, n), 읽기 = (f) => fs.readFileSync(f, 'utf8');
  const 옛것 = (n) => fs.readdirSync(dir).filter((f) => f.startsWith(`${n}.옛-`)).map((f) => 읽기(자리(f)));
  const 새로옴 = (out, 글) => { fs.renameSync(out, `${out}.남이옮김`); fs.writeFileSync(out, 글); }; // 다른 실행이 옛 답을 옮기고 새 답을 받아 둔 것
  const 답글 = (몸) => 웹.답파일글('아르곤 답', '2026-12-25 04:00', 'https://gemini.google.com/app/a', '화면01.png', 몸);
  const 표들 = (n) => [false, true].map((덮어쓰기) => Boolean(웹.옛답표(자리(n), 덮어쓰기)));
  assert.deepEqual(표들('가.md'), [false, false]);
  fs.writeFileSync(자리('가.md'), 답글('제대로 된 답'));
  assert.deepEqual(표들('가.md'), [false, true], '제대로 된 답은 덮어쓰라고 했을 때만 치운다');
  fs.writeFileSync(자리('오류.md'), 답글('오류가 발생했습니다.\n다시 시도'));
  assert.deepEqual(표들('오류.md'), [true, true]);

  assert.equal(await 웹.옛답치우기(자리('가.md'), ''), '', '시작할 때 없었으면 지금 있는 것은 새 답이다');
  const 가 = 웹.옛답표(자리('가.md'), true);
  새로옴(자리('가.md'), '새 답');
  assert.equal(await 웹.옛답치우기(자리('가.md'), 가), '');
  assert.deepEqual([읽기(자리('가.md')), 옛것('가.md')], ['새 답', []]);

  // 다른 실행이 옮기는 중이면 기다리고, 견주는 것은 잠금을 쥔 뒤다 — 기다리는 사이 온 새 답은 그대로 둔다
  fs.writeFileSync(자리('나.md'), '옛 답');
  const 나 = 웹.옛답표(자리('나.md'), true), 남 = require('../tools/lib/OS잠금.js').OS잠금(웹.치우기잠금, { 기다림ms: 5000 });
  assert.ok(!남.busy);
  t.mock.method(globalThis, 'setTimeout', (f) => { if (남.확인()) { 새로옴(자리('나.md'), '새 답'); 남.풀기(); } return setImmediate(f); });
  assert.equal(await 웹.옛답치우기(자리('나.md'), 나), '');
  assert.equal(남.확인(), false, '첫 번에는 잠금에 막혔다');
  assert.deepEqual([읽기(자리('나.md')), 옛것('나.md')], ['새 답', []]);
});

test('페이지 스크립트(Gemini 오류) — 답 파일을 쓰기 전에 보고, 오류 · 거절이면 답을 안 쓰고 표시를 기록에 덧붙여 옮긴 뒤 「Gemini오류」 · 탭을 닫는다, 진짜 답은 옛길대로', async (t) => {
  const s = 페이지();
  const 처음 = s.indexOf('const finish = async (text, url) => {');
  const 끝 = s.indexOf('\n};', 처음);
  assert.ok(처음 > 0 && 끝 > 처음);
  const 몸 = s.slice(처음, 끝 + 3);
  assert.ok(몸.indexOf('Gemini오류답(text)') > 0 && 몸.indexOf('Gemini오류답(text)') < 몸.indexOf('답쓰기(fs, out'), '오류 문구는 답 파일을 쓰기 전에 본다');
  assert.match(몸, /await fs\.unlink\(mark\)\.catch\(\(e\) => \{ if \(e\.code !== "ENOENT"\) throw e; \}\)/, '표시를 못 지우면 삼키지 않고 「없음」으로(Fable 설계 검토 ⑤)');
  const 판단 = new Function(`${웹.판단머리()}\nreturn { Gemini오류답, 빈답몸, 풀린기록, 답파일글, 답쓰기 };`)();
  const AsyncFunction = (async () => {}).constructor;
  const 대화 = 'https://gemini.google.com/u/8/app/772ae5c0aeca19a0';
  const 돌려 = async (글, { 표시 = true, 앞기록 = null, 지우기실패 = false, 올리기실패 = false, 있던답 = null, J = {} } = {}) => {
    const dir = 임시();
    const out = path.join(dir, '답.md');
    const mark = `${out}.보냄.json`;
    const unsentMark = `${out}.안보내짐.json`;
    if (표시) fs.writeFileSync(mark, JSON.stringify({ 시각: '2026-11-13 01:37:00', 공간: 'synk-argon-web-p7', 계정: 8, 계정이름: 'unmet25', 줄: 'gemini-b', 대화: null }));
    if (앞기록) fs.writeFileSync(unsentMark, JSON.stringify(앞기록));
    if (있던답) fs.writeFileSync(out, 있던답);
    const 기록 = [];
    const 셈 = { 닫음: 0, 찍음: 0, 차례: [] };
    const page = { close: async () => { 셈.닫음 += 1; 셈.차례.push('닫음'); }, screenshot: async () => { 셈.찍음 += 1; 셈.차례.push('찍음'); } };
    // 실제 fail처럼 page가 있으면 그림을 찍고 던진다(위 tools/아르곤웹.mjs fail)
    const fail = async (why, kind_ = '실패', more = {}) => { if (page) await page.screenshot(); 기록.push({ step: 'fail', kind: kind_, why, ...more }); const e = new Error(why); e.kind = kind_; throw e; };
    const 표시읽기 = async () => { try { return { ...JSON.parse(fs.readFileSync(mark, 'utf8')), 파일시각: fs.statSync(mark).mtimeMs }; } catch { return null; } };
    let 오류 = null, 끝페이지 = 'x';
    // 표시 지우기 실패(EPERM)를 흉내 — 없는 표시(ENOENT)는 그대로 지나간다
    const 파일 = 지우기실패 ? { ...fs.promises, unlink: async (p) => { if (p === mark) { const e = new Error('EPERM: operation not permitted'); e.code = 'EPERM'; throw e; } return fs.promises.unlink(p); } }
      : 올리기실패 ? { ...fs.promises, link: async () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); } } : fs.promises;
    try {
      await new AsyncFunction('Gemini오류답', '빈답몸', '풀린기록', '답파일글', '답쓰기', '표시읽기', 'fs', 'unsentMark', 'mark', 'out', 'files', 'base', 'head', 'now', 'log', 'fail', 'shot', 'page', 'J', '글', '주소', '끝', `${몸}\ntry { await finish(글, 주소); } finally { 끝(page); }`)(
        판단.Gemini오류답, 판단.빈답몸, 판단.풀린기록, 판단.답파일글, 판단.답쓰기, 표시읽기, 파일, unsentMark, mark, out, ['C:/x/화면05.png'], (f) => f.split(/[\\/]/).pop(), '아르곤 답', () => '2026-11-13 01:49:48', (o) => 기록.push(o), fail, path.join(dir, 'shot.png'), page, J, 글, 대화, (p) => { 끝페이지 = p; });
    } catch (e) { 오류 = e; }
    const 옮김 = fs.existsSync(unsentMark) ? JSON.parse(fs.readFileSync(unsentMark, 'utf8')) : null;
    const 읽어 = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
    return { 오류, 기록, 셈, 답: 읽어(out), 곁답: fs.readdirSync(dir).filter((f) => f.startsWith('답.md.웹-')).map((f) => 읽어(path.join(dir, f))).join('|') || null, 표시: fs.existsSync(mark), 옮김, 끝페이지, page };
  };
  const 오류판 = await 돌려('Gemini의 응답\n오류가 발생했습니다.\n다시 시도');
  assert.equal(오류판.오류 && 오류판.오류.kind, 'Gemini오류');
  assert.deepEqual([오류판.답, 오류판.표시], [null, false], '답 파일을 안 쓰고 표시를 지웠다');
  assert.equal(오류판.옮김.length, 1);
  assert.deepEqual([오류판.옮김[0].대화, 오류판.옮김[0].계정이름, 오류판.옮김[0].줄, '파일시각' in 오류판.옮김[0]], [대화, 'unmet25', 'gemini-b', false]);
  assert.match(오류판.옮김[0].까닭, /오류가 발생했습니다/);
  assert.deepEqual(오류판.기록.map((x) => x.step), ['gemini-error', 'fail']);
  assert.deepEqual([오류판.기록[1].url, 오류판.셈.차례], [대화, ['찍음', '닫음']], '그림을 찍은 뒤 제 탭을 닫는다');
  assert.equal(오류판.끝페이지, 오류판.page, 'page는 비우지 않는다 — 사이드바 catch가 원래 예외를 덮지 않게(GPT 검수 GA3)');
  const 거절판 = await 돌려('Gemini의 응답\n\n저는 그런 것을 하도록 프로그램되지 않았습니다.', { 앞기록: [{ 까닭: '사이드바 최근 대화 15개에 없다 · 보낸 지 23분' }] });
  assert.equal(거절판.오류 && 거절판.오류.kind, 'Gemini오류');
  assert.equal(거절판.옮김.length, 2, '앞 기록에 덧붙인다');
  // 몸이 빈 답(11-15 카본눈 작업3 — 생각 제목과 머리 51자를 「받음」으로 썼다) — 답을 안 쓰고 표시를 두며 「빈답」
  const 빈답판 = await 돌려("Analyzing a golden light-bus's direction\nGemini의 응답");
  assert.equal(빈답판.오류 && 빈답판.오류.kind, '빈답');
  assert.deepEqual([빈답판.답, 빈답판.표시, 빈답판.옮김], [null, true, null], '답 파일을 안 쓰고 표시는 그대로 — 20분 뒤 읽기가 대화를 다시 본다');
  assert.match(빈답판.오류.message, /다시 보내지 말고 보낸 지 20분 뒤 「읽기」/);
  const 진짜판 = await 돌려('Gemini의 응답\n\n{"낱장":[{"번호":"01","판정":"통과"}]}');
  assert.equal(진짜판.오류, null);
  assert.match(진짜판.답, /^# 아르곤 답 — 2026-11-13 01:49:48\n\n대화: https:\/\/gemini\.google\.com\/u\/8\/app\/772ae5c0aeca19a0\n올린 것: 화면05\.png\n\nGemini의 응답/);
  assert.deepEqual([진짜판.표시, 진짜판.옮김, 진짜판.기록.map((x) => x.step), 진짜판.셈.닫음], [false, null, ['done'], 1]);
  assert.equal(진짜판.곁답, null, '자리에 올린 뒤 곁 이름은 남지 않는다');
  // 다른 실행(agy 터미널)이 먼저 쓴 답은 덮지 않고 웹 답을 곁에 둔다(12-25)
  const 먼저온판 = await 돌려('Gemini의 응답\n\n{"웹":1}', { 있던답: '먼저 온 답' });
  assert.deepEqual([먼저온판.오류, 먼저온판.답, 먼저온판.표시], [null, '먼저 온 답', false]);
  assert.match(먼저온판.곁답, /\{"웹":1\}/);
  const 받은줄 = 웹.결과가르기(먼저온판.기록.map((x) => JSON.stringify(x)).join('\n'), false);
  assert.ok(받은줄.결과 === '받음' && /답\.md\.웹-[^\\/]+\.md$/.test(받은줄.곁), '보고가 곁 파일을 알려 준다');
  // 자리에 못 올리면 답은 곁에 남고, 보냄 표시를 둔 채 「보냄」으로 끝나 다음 「읽기」가 같은 대화를 다시 쓴다(다시 보내지 않는다)
  const 쉼 = t.mock.method(globalThis, 'setTimeout', (f) => setImmediate(f));
  const 못올림 = await 돌려('Gemini의 응답\n\n{"웹":1}', { 올리기실패: true });
  쉼.mock.restore();
  assert.deepEqual([못올림.오류 && 못올림.오류.kind, 못올림.답, 못올림.표시], ['실패', null, true]);
  assert.match(못올림.곁답, /\{"웹":1\}/);
  const 못올린줄 = 웹.결과가르기(못올림.기록.map((x) => JSON.stringify(x)).join('\n'), true);
  assert.ok(못올린줄.결과 === '보냄' && /올리지 못했다\(EPERM\).+답\.md\.웹-/.test(못올린줄.까닭), JSON.stringify(못올린줄));
  const 표시없음 = await 돌려('Gemini의 응답\n오류가 발생했습니다.\n다시 시도', { 표시: false });
  assert.equal(표시없음.오류 && 표시없음.오류.kind, 'Gemini오류', '표시가 없던 읽기(ENOENT)는 그대로 「Gemini오류」');
  const 못지움 = await 돌려('Gemini의 응답\n오류가 발생했습니다.\n다시 시도', { 지우기실패: true });
  assert.deepEqual([못지움.오류 && 못지움.오류.kind, 못지움.표시, 못지움.답], ['없음', true, null], '표시를 못 지우면 「없음」 — 표시가 남아 다시 보내지 않는다');
  assert.match(못지움.오류.message, /표시를 못 옮김\(EPERM/);
});

test('페이지 스크립트(읽기 ① 탭) — 보냄 표시가 없으면 맞는 탭이 하나뿐이어도 고르지 않고 「헷갈림」으로 손에 넘긴다(남의 대화일 수 있다 — Fable 설계 검토 ②)', async () => {
  const s = 페이지();
  assert.match(s, /const 고른탭 = 맞는탭\.find\(\(t\) => markId && t\.id === markId\) \|\| \(표시 && 맞는탭\.length === 1 && !J\.twins \? 맞는탭\[0\] : null\);/);
  const AsyncFunction = (async () => {}).constructor;
  const 앞 = { listTaskSpaces: globalThis.listTaskSpaces, taskSpace: globalThis.taskSpace, log: console.log };
  const dir = 임시();
  const 지시 = '편마다 같은 지시문 — 화면 넷을 보고 판정한다';
  const job = 웹.작업만들기({ files: [쓰기(dir, '컷.jpg')], prompt: 지시, out: '답.md' }, dir, 't');
  const 찍힘 = [];
  let 정보 = 0;
  const 쪽 = {
    url: async () => 'https://gemini.google.com/u/2/app/abcd1234ef', // 같은 지시문 · 같은 그림 수의 남의 대화
    evaluate: async () => [{ 글: 지시, 그림: 1 }],
    info: async () => { 정보 += 1; return {}; }, screenshot: async () => {}, close: async () => {},
  };
  globalThis.listTaskSpaces = async () => [{ name: 웹.기본공간, profileId: 웹.기본프로필 }];
  globalThis.taskSpace = async () => ({ pages: async () => [쪽], newPage: async () => 쪽 });
  console.log = (x) => { 찍힘.push(String(x)); };
  let 끝 = false;
  try {
    new AsyncFunction(웹.페이지글(job, 2, '읽기', '77yuhbs'))().catch(() => {}).finally(() => { 끝 = true; });
    for (let t = 0; t < 3000 && !끝; t += 20) await 잠시(20);
  } finally { globalThis.listTaskSpaces = 앞.listTaskSpaces; globalThis.taskSpace = 앞.taskSpace; console.log = 앞.log; delete globalThis.JOB; }
  const 실패 = 찍힘.map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((x) => x && x.step === 'fail');
  assert.equal(실패 && 실패.kind, '헷갈림', 찍힘.join('\n'));
  assert.match(실패.why, /이 작업의 보냄 표시가 없다/);
  assert.equal(정보, 0, '탭을 고르지 않았다');
  assert.ok(!fs.existsSync(job.out), '남의 답을 이 작업 답으로 쓰지 않는다');
});

test('빈답몸 — 생각 제목과 「Gemini의 응답」 머리뿐인 답만 빈 답으로 본다, 진짜 답 · 머리 없는 짧은 답은 그대로(11-15 카본눈 작업3)', () => {
  const 판단 = new Function(`${웹.판단머리()}\nreturn { 빈답몸 };`)();
  for (const 잡기 of [웹.빈답몸, 판단.빈답몸]) {
    assert.equal(잡기("Analyzing a golden light-bus's direction\nGemini의 응답"), true, '11-15 작업3 그대로');
    assert.equal(잡기('Gemini의 응답'), true);
    assert.equal(잡기('생각 제목\r\nGemini의 응답\r\n\r\n  '), true, '줄끝 · 빈칸만 남아도 빈 답');
    assert.equal(잡기('Gemini의 응답\n\n1. 판정\n\n결과: 통과'), false, '진짜 답');
    assert.equal(잡기('통과입니다.'), false, '머리 없는 짧은 답은 가리지 못하니 그대로');
    assert.equal(잡기(''), false);
    assert.equal(잡기(`${'가'.repeat(300)}\nGemini의 응답`), false, '머리 앞이 200자를 넘으면 생각 제목이 아니다');
  }
  const out = path.join(임시(), '답.md');
  fs.writeFileSync(out, 웹.답파일글('아르곤 답', '2026-11-15 21:29:06', 'https://gemini.google.com/u/2/app/355847002f947b13', '보기용_자막_1400.mp4 · 의뢰인말씀.txt', "Analyzing a golden light-bus's direction\nGemini의 응답"));
  assert.equal(웹.오류답파일(out), '답 몸이 비었다', '이미 쓴 빈 답 파일은 답이 없는 것으로 — 다음 보내기가 다시 보낸다');
  assert.equal(웹.답있음(out), false);
});

test('답 파일 머리 — 쓰기(답파일글)와 떼기(답파일몸)는 한 쌍, 파일 판정은 화면 판정과 같다 · 몸 안의 「대화: 」 · 「올린 것: 」 · 「# 」 줄은 몸이다(Fable 설계 검토 ①)', () => {
  const 판단 = new Function(`${웹.판단머리()}\nreturn { 답파일글, 답파일몸, Gemini오류답 };`)();
  const 몸들 = [
    'Gemini의 응답\n오류가 발생했습니다.\n다시 시도',
    'Gemini의 응답\n\n저는 그런 것을 하도록 프로그램되지 않았습니다.',
    'Gemini의 응답\n문제가 발생했습니다.\n대화: 3번 컷의 대사가 어색합니다 — 고칩니다.', // Fable 재현 ①-1
    '오류가 발생했습니다.\n올린 것: 화면05.png는 글자가 잘립니다. 화면06.png는 통과입니다.', // ①-2
    '저는 그런 것을 하도록 프로그램되지 않았습니다.\n대화: A — 안녕?\n대화: B — 그래.\n대화: A — 이 줄이 어색하다.', // ①-3
    '# 머리처럼 보이는 줄\n\n대화: 몸 안의 줄\n\n오류가 발생했습니다.',
    'Gemini의 응답\n\n{"낱장":[{"번호":"01","판정":"통과"}]}',
    '사과',
  ];
  for (const 이름들 of ['화면05.png · 유호님_기준.md', '']) {
    for (const 몸 of 몸들) {
      const 글 = 웹.답파일글('아르곤 답', '2026-11-13 01:49:48', 'https://gemini.google.com/u/8/app/1', 이름들, 몸);
      assert.equal(판단.답파일글('아르곤 답', '2026-11-13 01:49:48', 'https://gemini.google.com/u/8/app/1', 이름들, 몸), 글, '페이지 스크립트 앞 판단 함수도 같은 글');
      assert.equal(웹.답파일몸(글), `${몸}\n`, JSON.stringify(몸));
      assert.equal(웹.답파일몸(글.replace(/\n/g, '\r\n')), `${몸}\n`, 'CRLF로 바뀐 파일도 같다');
      assert.equal(웹.오류답글(글), 웹.Gemini오류답(몸), `파일 판정 = 화면 판정: ${JSON.stringify(몸)}`);
    }
  }
  assert.equal(웹.오류답글(웹.답파일글('h', 't', 'u', '', 몸들[2])), '', 'Fable 재현 ①-1 — 진짜 답은 답 없음으로 보지 않는다');
  for (const 다른꼴 of ['오류가 발생했습니다.', '# 머리\n오류가 발생했습니다.', '# 머리\n\n오류가 발생했습니다.', '# 머리\n\n대화: u\n올린 것: a\n오류가 발생했습니다.']) {
    assert.equal(웹.답파일몸(다른꼴), null, `머리 꼴이 아니면 판정하지 않는다: ${JSON.stringify(다른꼴)}`);
    assert.equal(웹.오류답글(다른꼴), '');
  }
});

test('거절 목록은 글자 그대로 — 목록 문장 뒤에 답이 한 마디라도 붙으면 잡지 않는다(꼴로 넓히지 않게)', () => {
  const 목록 = [
    '저는 그런 것을 하도록 프로그램되지 않았습니다.',
    '저는 언어 모델일 뿐이라 그것을 이해하지 못해서 도와드릴 수가 없습니다.',
    '저는 언어 모델일 뿐이라 그것에 필요한 정보나 능력이 없어서 도와드릴 수가 없습니다.',
    '저는 언어 모델일 뿐이라 그것을 이해하고 대응할 능력이 없기 때문에 도와드릴 수가 없습니다.',
    '그것을 도와드릴 수는 없습니다. 저는 언어 모델일 뿐이에요.',
    "I'm not programmed to do that.",
    "I'm a language model and don't have the capacity to help with that.",
    "I'm just a language model, so I can't help you with that.",
    "I'm not able to help with that, as I'm only a language model.",
    "I'm a text-based AI, and that is outside of my capabilities.",
  ];
  for (const 문장 of 목록) {
    assert.equal(웹.Gemini오류답(문장), 문장);
    assert.equal(웹.Gemini오류답(`${문장} 화면 3은 통과입니다.`), '', 문장);
    assert.equal(웹.Gemini오류답(`${문장}\n화면 3은 통과입니다.`), '', 문장);
    assert.equal(웹.Gemini오류답(`앞말 ${문장}`), '', 문장);
  }
});

test('Gemini 오류 뒤 다시 보내기(11-13 · 12-07) — 서버 오류 문구면 그 줄을 쉬게 하고 기다리지 않고 다른 계정 줄로 한 번 다시 보내 받고, 두 번 이어지면 묶음을 멈추고 남은 건은 「안 함」 · 앞 판의 오류 답 파일은 옮기고 보낸다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'gemini-error-once' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account]), [['보내기', '77yuhbs'], ['보내기', '77unmet']], '한 번 다시 보낸다 — 막힌 계정 말고 다른 계정으로(12-07)');
    assert.ok(fs.existsSync(j.out));
    assert.match(찍힘.join('\n'), /작업1: Gemini 오류 — 쉬는 줄\(gemini-a\) 대신 다른 줄\(gemini-b · gemini-c · gemini-d · gemini-e\)로 한 번 다시 보낸다/);
    assert.match(찍힘.join('\n'), /줄 쉼 — gemini-a\(77yuhbs\) \d\d:\d\d까지\(서버오류\)/);
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e'], ['--줄', 'c,b,d,e']], '쉬는 a는 빼고 다시 선다');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'gemini-a.쉼'), 'utf8')).꼴, '서버오류');
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과, x.역할]), [['gemini-a', 'Gemini 오류', '기본'], ['gemini-c', '받음', '기본']]);
    assert.deepEqual(본.정리().map(([space, , 쥠]) => [space, 쥠]), [[웹.기본공간, true], [`${웹.기본공간}-c`, true]], '차례마다 쓴 공간을 줄을 쥔 채로 치운다');
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    // 한 작업이 내용 때문에 늘 거절(처음 + 다시 보내기) — 하나로 세어 남은 건은 그대로 보낸다(Fable 설계 검토 ④)
    const jobs = [줄작업(dir, 1), 줄작업(dir, 2)];
    assert.equal(await 웹.돌리기(jobs, { _: [], 파일: [], 이름: 'gemini-error-one-job' }, '보내기'), 1, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => [x.mode, x.out]), [['보내기', '답1.md'], ['보내기', '답1.md'], ['보내기', '답2.md']], '같은 작업의 두 번은 멈춤으로 세지 않는다');
    assert.match(찍힘.join('\n'), /Gemini 오류 1 · /);
    assert.match(찍힘.join('\n'), /Gemini 오류 {2}작업1 — .*오류가 발생했습니다.*\n.*답 파일은 쓰지 않았다/);
    assert.doesNotMatch(찍힘.join('\n'), /멈춤: /);
    assert.ok(!fs.existsSync(jobs[0].out) && !fs.existsSync(웹.표시경로(jobs[0].out)));
    assert.ok(fs.existsSync(jobs[1].out), '남은 건은 받았다');
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md*' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    // 서로 다른 두 작업이 받음 없이 이어 오류 — 묶음을 멈추고 남은 건은 「안 함」
    const jobs = [줄작업(dir, 1), 줄작업(dir, 2), 줄작업(dir, 3)];
    assert.equal(await 웹.돌리기(jobs, { _: [], 파일: [], 이름: 'gemini-error-two-jobs' }, '보내기'), 1, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => x.out), ['답1.md', '답1.md', '답2.md'], '둘째 작업의 오류에서 멈추고 다시 보내지 않는다');
    assert.match(찍힘.join('\n'), /Gemini 오류 2 · /);
    assert.match(찍힘.join('\n'), /멈춤: 서로 다른 두 작업이 이어 답 대신 Gemini 오류 · 거절 문구를 받았다/);
    assert.match(찍힘.join('\n'), /안 함 {2}작업3/);
    assert.ok(jobs.every((x) => !fs.existsSync(x.out) && !fs.existsSync(웹.표시경로(x.out))));
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md*,답2.md*' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    fs.writeFileSync(j.out, '# 아르곤 답 — 2026-11-13 01:49:48\n\n대화: https://gemini.google.com/u/8/app/772ae5c0aeca19a0\n올린 것: 컷1.jpg\n\nGemini의 응답\n오류가 발생했습니다.\n다시 시도\n');
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'gemini-error-old' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => x.mode), ['보내기'], '건너뛰지 않고 보낸다');
    assert.match(fs.readFileSync(j.out, 'utf8'), /답답답/, '새로 받은 답을 그 자리에 쓴다');
    assert.equal(fs.readdirSync(dir).filter((f) => f.startsWith('답1.md.옛-')).length, 1, '옛 오류 답은 지우지 않고 옮겨 둔다(12-25)');
    assert.match(찍힘.join('\n'), /작업1: 답 파일에 답이 없다\(「오류가 발생했습니다\.」\) — 답이 없는 것으로 보고 다시 한다/);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    // 다시 보낸 것도 오류면 답 자리는 비고(페이지 스크립트가 답을 안 쓴다), 옛 오류 답은 옮긴 이름으로 남는다(12-25)
    const j = 줄작업(dir, 1);
    const 옛글 = '# 아르곤 답 — 2026-11-13 01:49:48\n\n대화: https://gemini.google.com/u/8/app/772ae5c0aeca19a0\n\nGemini의 응답\n오류가 발생했습니다.\n다시 시도\n';
    fs.writeFileSync(j.out, 옛글);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'gemini-error-old-again' }, '보내기'), 1, 찍힘.join('\n'));
    assert.deepEqual(본.ego().map((x) => x.mode), ['보내기', '보내기']);
    const 옮긴 = fs.readdirSync(dir).filter((f) => f.startsWith('답1.md.옛-'));
    assert.deepEqual([fs.existsSync(j.out), 옮긴.map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))], [false, [옛글]]);
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md*' } });
});

test('큰 검수의 장기 서버 오류 세 번 뒤에 다른 표가 있을 때만 네 번째 전송을 양보하며 검수 성공으로 세지 않는다', async () => {
  for (const 경쟁 of [true, false]) await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 웹.작업만들기({ files: [쓰기(dir, '검수의뢰.txt', 'ㄱ'.repeat(40_000))], prompt: '질문 1', out: '답1.md' }, dir, '작업1');
    const 시작 = Date.now() - 40 * 60_000;
    const 때 = 분 => new Date(시작 + 분 * 60_000).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
    process.env.SYNK_WEB_REVIEW_RETRY_SINCE = String(시작);
    쓰기(dir, '장기오류.json', JSON.stringify(['b', 'c', 'a'].map((k, i) => ({
      줄: 'gemini-' + k, 시각: 때(i * 12), 풀린때: 때(i * 12 + [348, 559, 815][i] / 60),
      까닭: 'Gemini 오류 문구 「' + (i < 2 ? '요청을 처리하는 데 어려움이 있습니다. 대신 다른 것을 도와드릴까요?' : '오류가 발생했습니다.') + '」 — 대화는 끝났고 답이 없다',
    }))));
    if (경쟁) {
      const q = path.join(dir, 'gemini.queue');
      fs.mkdirSync(q);
      쓰기(q, '1_argonweb-123456', 'wait=' + process.pid + '\n');
    }
    const code = await 웹.돌리기([j], { _: [], 파일: [], 이름: 'retry-test', 역할: '카본검수' }, '보내기');
    assert.equal(code === 0, !경쟁, 찍힘.join('\n'));
    assert.equal(본.ego().length, 경쟁 ? 1 : 2);
    assert.equal(fs.existsSync(j.out), !경쟁);
    assert.equal(찍힘.join('\n').includes('전송 차례를 양보'), 경쟁);
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md', FAKE_LANE: 'a' } });
});

test('큰 일(12-17) — 글 100KB 넘는 일의 Gemini 오류 · 빈 답 · 사라짐은 일 탓이라 줄을 쉬게 하지 않고, 한도 · 화면 바뀜 · 작은 일은 그대로 쉰다', async () => {
  const dir = 임시();
  const 큰글 = 쓰기(dir, '검수의뢰.txt', 'ㄱ'.repeat(40_000)); // 120,000바이트(한글 한 자 3바이트)
  const 큰그림 = 쓰기(dir, '후.png', Buffer.alloc(300 * 1024));
  const 큰일 = 웹.작업만들기({ files: [큰글, 큰그림], prompt: '질문', out: '답.md' }, dir, '큰일');
  const 작은일 = 웹.작업만들기({ files: [쓰기(dir, '작은.txt', 'ㄴ'.repeat(1000)), 큰그림], prompt: '질문', out: '답2.md' }, dir, '작은일');
  const 그림만 = 웹.작업만들기({ files: [쓰기(dir, '큰영상.mp4', Buffer.alloc(2 * 1024 * 1024))], prompt: '질문', out: '답3.md' }, dir, '그림만');
  assert.equal(웹.일글크기(큰일), 120_000 + Buffer.byteLength('질문'), '그림 · 영상은 세지 않는다');
  assert.equal(웹.일글크기(그림만), Buffer.byteLength('질문'));
  for (const 꼴 of ['서버오류', '빈답', '사라짐']) {
    assert.equal(웹.큰일쉼면제(꼴, 큰일), 웹.일글크기(큰일), 꼴);
    assert.equal(웹.큰일쉼면제(꼴, 작은일), 0, `작은 일의 ${꼴}은 그대로 쉰다`);
    assert.equal(웹.큰일쉼면제(꼴, 그림만), 0, '큰 그림 · 영상만 붙은 일은 큰 일이 아니다');
  }
  for (const 꼴 of ['한도', '권한창', '모드없음', '화면다름', '']) assert.equal(웹.큰일쉼면제(꼴, 큰일), 0, `계정 일(${꼴 || '쉼 없음'})은 큰 일이어도 그대로`);
  assert.equal(웹.큰일쉼면제('서버오류', { files: [path.join(dir, '없음.txt')], prompt: 'ㄷ'.repeat(40_000) }), 120_000, '지시문도 센다 · 없는 파일은 0');
  assert.equal(웹.큰일바이트, 100 * 1024);

  await 여러줄시험(async (dir2, 찍힘, 본) => {
    const j = 웹.작업만들기({ files: [쓰기(dir2, '검수의뢰.txt', 'ㄱ'.repeat(40_000))], prompt: '질문 1', out: '답1.md' }, dir2, '작업1');
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'big-job-error' }, '보내기'), 0, 찍힘.join('\n'));
    assert.ok(!fs.existsSync(path.join(dir2, 'gemini-a.쉼')), '큰 일의 오류로는 줄 쉼 파일을 쓰지 않는다');
    assert.match(찍힘.join('\n'), /큰 일\(117KB\)의 Gemini 오류 — 일 크기 탓으로 보고 gemini-a\(77yuhbs\) 줄을 쉬게 하지 않는다/);
    assert.doesNotMatch(찍힘.join('\n'), /줄 쉼 — gemini-a/);
    // 12-17 피할줄(유호님 「아이디를 다른걸로 해도 되는거고」) — 같은 줄을 1분 뒤 다시 두드리지 않고 오류 난 줄을 비켜 다른 계정 줄의 새 창으로 곧장
    assert.match(찍힘.join('\n'), /작업1: Gemini 오류 — 오류 난 줄\(gemini-a\) 대신 다른 계정 줄\(gemini-b · gemini-c · gemini-d · gemini-e\)의 새 창으로 한 번 다시 보낸다/);
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e'], ['--줄', 'c,b,d,e']], '다시 설 때는 오류 난 a 줄을 뺀다');
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account, x.space]), [['보내기', '77yuhbs', 웹.기본공간], ['보내기', '77unmet', `${웹.기본공간}-c`]]);
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-a', 'Gemini 오류'], ['gemini-c', '받음']]);
    assert.deepEqual(JSON.parse(fs.readFileSync(웹.피할줄경로(j.out), 'utf8')).줄들, ['gemini-a'], '다음 부름도 비켜 가게 답 파일 옆에 적는다');
    assert.ok(fs.existsSync(j.out));
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md' } });
  await 여러줄시험(async (dir2, 찍힘, 본) => {
    // 비켜 갈 다른 줄이 없으면(모두 꺼짐) 옛길대로 잠깐 쉬고 같은 줄로 — 그것 때문에 멈추지 않는다
    for (const k of ['b', 'c', 'd', 'e']) 끔(dir2, k);
    const j = 웹.작업만들기({ files: [쓰기(dir2, '검수의뢰.txt', 'ㄱ'.repeat(40_000))], prompt: '질문 1', out: '답1.md' }, dir2, '작업1');
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'big-job-alone' }, '보내기'), 0, 찍힘.join('\n'));
    assert.match(찍힘.join('\n'), /작업1: Gemini 오류 — \d+초 쉬고 한 번 다시 보낸다/);
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-a', 'Gemini 오류'], ['gemini-a', '받음']]);
    assert.ok(!fs.existsSync(path.join(dir2, 'gemini-a.쉼')));
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md' } });
  await 여러줄시험(async (dir2, 찍힘, 본) => {
    // 12-17 12:58 — 옮겨 간 둘째 줄도 오류가 나면 그 줄까지 적는다(전에는 첫 줄만 적혀 다음 실행이 방금 실패한 줄을 다시 골랐다)
    const j = 웹.작업만들기({ files: [쓰기(dir2, '검수의뢰.txt', 'ㄱ'.repeat(40_000))], prompt: '질문 1', out: '답1.md' }, dir2, '작업1');
    assert.notEqual(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'big-job-twice' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-a', 'Gemini 오류'], ['gemini-c', 'Gemini 오류']]);
    assert.deepEqual(JSON.parse(fs.readFileSync(웹.피할줄경로(j.out), 'utf8')).줄들, ['gemini-a', 'gemini-c'], '둘째로 오류 난 줄도 적는다');
    assert.notEqual(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'big-job-again' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.쓰임().map((x) => x.줄), ['gemini-a', 'gemini-c', 'gemini-b', 'gemini-d'], '다음 실행은 아직 오류가 안 난 줄로만 간다');
    assert.match(찍힘.join('\n'), /앞서 큰 일 오류가 난 줄\(gemini-a · gemini-c\)은 비켜/);
    assert.ok(!['a', 'b', 'c', 'd'].some((k) => fs.existsSync(path.join(dir2, `gemini-${k}.쉼`))), '네 번 오류가 나도 줄은 쉬게 하지 않는다');
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md*' } });
  for (const [앞시간, 깃발, 계정] of [[10 * 60_000, 'b,a,d,e', 'unmet25'], [4 * 60 * 60_000, 'c,b,a,d,e', '77unmet']]) {
    await 여러줄시험(async (dir2, 찍힘, 본) => {
      // 앞 실행(카본웹묻기가 다시 부르기 전)이 적은 피할줄 — 세 시간 안이면 첫 보내기부터 그 줄을 비켜 가고, 지난 것은 읽지 않는다
      const j = 웹.작업만들기({ files: [쓰기(dir2, '검수의뢰.txt', 'ㄱ'.repeat(40_000))], prompt: '질문 1', out: '답1.md' }, dir2, '작업1');
      fs.writeFileSync(웹.피할줄경로(j.out), JSON.stringify({ 줄들: ['gemini-c'], 때: new Date(Date.now() - 앞시간).toISOString() }));
      assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'big-job-avoid' }, '보내기'), 0, 찍힘.join('\n'));
      assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 깃발]]);
      assert.deepEqual(본.ego().map((x) => x.account), [계정]);
      assert.equal(/앞서 큰 일 오류가 난 줄\(gemini-c\)은 비켜/.test(찍힘.join('\n')), 앞시간 < 웹.피할줄시간);
    }, { 환경: { FAKE_LANE: 'c' } });
  }
  // 피할줄 파일 — 줄 이름 꼴만 · 앞날 시각(1분 넘게)은 버린다 · 더하면 겹치지 않게 합친다
  const 피할일 = { out: path.join(dir, '피할.md') };
  fs.writeFileSync(웹.피할줄경로(피할일.out), JSON.stringify({ 줄들: ['gemini-b', '../x', 'gemini-b'], 때: new Date().toISOString() }));
  assert.deepEqual(웹.피할줄읽기(피할일), ['gemini-b']);
  assert.deepEqual(웹.피할줄더하기({ ...피할일, 피할줄: ['gemini-d'] }, 'gemini-a'), ['gemini-b', 'gemini-d', 'gemini-a']);
  fs.writeFileSync(웹.피할줄경로(피할일.out), JSON.stringify({ 줄들: ['gemini-b'], 때: new Date(Date.now() + 10 * 60_000).toISOString() }));
  assert.deepEqual(웹.피할줄읽기(피할일), [], '앞날 시각은 믿지 않는다');
  assert.deepEqual(웹.피할줄읽기({ out: path.join(dir, '없음.md') }), []);
  await 여러줄시험(async (dir2, 찍힘) => {
    // 같은 오류라도 작은 일은 옛길 그대로 — 줄을 쉬게 하고 다른 줄로
    const j = 줄작업(dir2, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'small-job-error' }, '보내기'), 0, 찍힘.join('\n'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir2, 'gemini-a.쉼'), 'utf8')).꼴, '서버오류');
    assert.doesNotMatch(찍힘.join('\n'), /큰 일\(/);
  }, { 환경: { FAKE_GEMINI_ERROR_OUTS: '답1.md' } });
});

test('영상 권리 동의 창 — 작업의 허락 원문(동의허락)을 JOB에 실어 페이지가 「동의」를 누른다(11-15) · 12-16부터 영상 작업은 적지 않아도 기본 허락', () => {
  const 허락 = '응, 눌러';
  const a = 웹.작업만들기({ files: ['C:\a\편.mp4'], prompt: '질문', out: 'C:\a\답.md', 동의허락: 허락 }, 'C:\a', 't');
  const b = 웹.작업만들기({ files: ['C:\a\편.mp4'], prompt: '질문', out: 'C:\a\답.md', 동의허락: '   ' }, 'C:\a', 't');
  const c = 웹.작업만들기({ files: ['C:\a\컷.png'], prompt: '질문', out: 'C:\a\답.md', 동의허락: '   ' }, 'C:\a', 't');
  const JOB글 = (j) => JSON.parse(웹.페이지글(j, 2, '보내기', '77yuhbs').split('\n')[0].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
  assert.equal(JOB글(a).동의허락, 허락);
  assert.equal(JOB글(b).동의허락, 웹.기본영상동의허락, '영상 작업의 빈 허락은 기본 허락으로 채운다(12-16 「래퍼런스 분석만하는거니까 이것도 카본으로 보내」)');
  assert.equal(JOB글(c).동의허락, undefined, '영상이 없는 작업에는 허락을 싣지 않는다');
  // 12-16: 누른 횟수를 결과(와 쓰임 기록)에 「동의」로 남긴다 — 허락이 언제 쓰였는지 본다
  const 누른출력 = ['{"step":"sent","url":"https://gemini.google.com/u/4/app/1"}', '{"step":"consent","허락":"x","t":"07:40:00.000"}', '{"step":"done","chars":12,"url":"https://gemini.google.com/u/4/app/1"}'].join('\n');
  assert.equal(웹.결과가르기(누른출력, true).동의, 1);
  assert.equal('동의' in 웹.결과가르기('{"step":"done","chars":3}', true), false, '안 눌렀으면 칸이 없다');
  const 글 = 웹.페이지글(a, 2, '보내기', '77yuhbs');
  assert.ok(/if \(!동의허락 \|\| 동의누름 >= 2\) return false/.test(글), '허락이 없으면 누르지 않는다');
  assert.ok(/st\.consent && await 동의누르기\(\)\) continue/.test(글), '보낸 뒤 동의 창에서도 허락이 있을 때만 누르고 잇는다');
  assert.ok(/영상 권리 동의 창이 떴다 — 누르지 않고 멈춤/.test(글), '허락이 없으면 전처럼 멈추는 줄이 남아 있다');
});

// ── 12-07 역할 계정 · 줄 쉼 · 공간 정리(유호님 「계정마다 역할별로 세션 나눠서 집행하면 서버에 문제가 없을것같은데」 · 「항상 새로운 세션에서 시작」) ──

test('역할 계정 차례(12-07) — 맹검은 77yuhbs, 카본검수 · 현지어대조는 unmet25(unmet23은 웹 줄이 없다), 기본은 yuhobuilds부터 · 표에 없는 계정은 원래 차례로 뒤에', () => {
  const 줄들 = [['a', '77yuhbs'], ['b', 'unmet25'], ['c', '77unmet'], ['d', 'synk.yuh'], ['e', 'unmet22'], ['f', 'yuhobuilds']].map(([키, 계정]) => ({ 줄: `gemini-${키}`, 키, 계정 }));
  const 차례 = (역할) => 웹.역할줄차례(줄들, 역할).map((l) => l.키).join(',');
  // 12-09 역할표(77unmet 합류, tools/lib/제미나이역할.js) — 표의 계정 차례 다음에 표에 없는 계정(d · e)
  assert.equal(차례('맹검'), 'a,f,b,c,d,e');
  assert.equal(차례('기본'), 'f,c,b,a,d,e');
  assert.equal(차례('카본검수'), 'b,f,c,a,d,e');
  assert.equal(차례('현지어대조'), 'b,c,f,a,d,e');
  assert.equal(차례(undefined), 'f,c,b,a,d,e', '역할이 없으면 기본');
  assert.throws(() => 웹.역할줄차례(줄들, '이미지'), /모르는 Gemini 역할/);
  assert.deepEqual(줄들.map((l) => l.키), ['a', 'b', 'c', 'd', 'e', 'f'], '받은 목록은 바꾸지 않는다');
});

test('줄 쉼(12-07) — 한도 · 서버 오류 · 사라짐 · 빈 답만 쉬게 하고(내용 거절 · 늦음 · 로봇 확인 · 계정 다름은 아님), 쉼 파일은 공용 차례 폴더에 · 더 긴 쉼을 줄이지 않는다', () => {
  const dir = 임시();
  const 앞 = process.env.SYNK_CHARYE_PY;
  process.env.SYNK_CHARYE_PY = path.join(dir, '차례.py');
  try {
    assert.equal(웹.쉼까닭({ 결과: '멈춤', 까닭: '사용량 한도 문구가 보임' }), '한도');
    assert.equal(웹.쉼까닭({ 결과: 'Gemini 오류', 까닭: 'Gemini가 답 대신 오류 · 거절 문구를 냈다(「오류가 발생했습니다.」)' }), '서버오류');
    assert.equal(웹.쉼까닭({ 결과: 'Gemini 오류', 까닭: 'Gemini가 답 대신 오류 · 거절 문구를 냈다(「Something went wrong.」)' }), '서버오류');
    assert.equal(웹.쉼까닭({ 결과: 'Gemini 오류', 까닭: 'Gemini가 답 대신 오류 · 거절 문구를 냈다(「오류가 발생한 것 같습니다. 다른 작업을 도와드릴까요?」)' }), '서버오류', '12-07 새 오류 문장');
    assert.equal(웹.쉼까닭({ 결과: 'Gemini 오류', 까닭: 'Gemini가 답 대신 오류 · 거절 문구를 냈다(「요청하신 작업을 처리하는 중에 오류가 발생했습니다. 다시 시도해 주시겠어요?」)' }), '서버오류');
    assert.equal(웹.쉼까닭({ 결과: 'Gemini 오류', 까닭: 'Gemini가 답 대신 오류 · 거절 문구를 냈다(「저는 그런 것을 하도록 프로그램되지 않았습니다.」)' }), '', '한국어 거절도 쉬지 않는다');
    assert.equal(웹.쉼까닭({ 결과: 'Gemini 오류', 까닭: "Gemini가 답 대신 오류 · 거절 문구를 냈다(「I'm just a language model, so I can't help you with that.」)" }), '', '내용 거절은 계정 탓이 아니다');
    assert.equal(웹.쉼까닭({ 결과: '보냄', 사라짐: true, 까닭: '보낸 글이 화면에서 사라지고 새 채팅으로 돌아갔다' }), '사라짐');
    assert.equal(웹.쉼까닭({ 결과: '보냄', 까닭: '답 몸이 비었다 — 생각 펼침만 있다' }), '빈답');
    assert.equal(웹.쉼까닭({ 결과: '실패', 까닭: '모드 단추가 없음(도구 판을 열어도)' }), '모드없음', '12-16 e 줄 — 모드 단추를 못 찾은 줄은 쉬고 다른 줄로');
    assert.equal(웹.쉼까닭({ 결과: '실패', 까닭: '입력창을 못 찾음 — 화면 이름이 바뀐 듯하다' }), '화면다름', '12-16 밤 a · e 줄 — 새 화면이 된 줄도 쉬고 다른 줄로');
    assert.equal(웹.쉼까닭({ 결과: '실패', 까닭: '누를 수 있는 「파일 업로드」 메뉴 항목을 하나로 찾지 못함' }), '화면다름');
    for (const 까닭 of ['첨부 칸의 사진 · 영상이 0/2개', '글 파일 칩이 안 보임: 자료', '지시문 길이가 다름 10/200', '업로드 실패 표시 — 멈춤(보안 확인 신호일 수 있음)'])
      assert.equal(웹.쉼까닭({ 결과: '실패', 까닭 }), '', `올린 파일 탓일 수 있는 실패는 줄을 쉬게 하지 않는다 — ${까닭}`);
    for (const r of [{ 결과: '받음' }, { 결과: '보냄', 늦음: true, 까닭: '답이 12분 안에 안 끝남' }, { 결과: '멈춤', 까닭: '로봇 확인 화면(sorry) — 멈춤, 유호님 손' },
      { 결과: '멈춤', 까닭: '계정이 77yuhbs가 아님' }, { 결과: '안 보내짐', 까닭: '사이드바 최근 대화 15개에 없다' }, null]) assert.equal(웹.쉼까닭(r), '', JSON.stringify(r));
    const 지금 = Date.now();
    assert.equal(웹.줄쉼('gemini-b', 지금), null);
    assert.equal(웹.줄쉬게('gemini-b', '한도', '사용량 한도 문구가 보임', 't', 지금).까지, 지금 + 180 * 60_000);
    assert.equal(path.dirname(웹.쉼파일('gemini-b')), dir, '쉼 파일은 공용 차례 폴더(차례.py 옆) — 다른 실행기도 본다');
    assert.equal(웹.줄쉼('gemini-b', 지금 + 60_000).꼴, '한도');
    assert.equal(웹.줄쉬게('gemini-b', '서버오류', '오류', 't', 지금 + 60_000).꼴, '한도', '이미 더 긴 쉼이면 줄이지 않는다');
    assert.equal(웹.줄쉼('gemini-b', 지금 + 181 * 60_000), null, '쉼이 끝나면 다시 쓴다');
    assert.equal(웹.줄쉬게('gemini-c', '서버오류', '오류', 't', 지금).까지, 지금 + 30 * 60_000);
    assert.equal(웹.줄쉬게('gemini-c', '한도', '한도', 't', 지금).까지, 지금 + 180 * 60_000, '더 긴 쉼으로는 늘린다');
    fs.writeFileSync(웹.쉼파일('gemini-d'), '{깨짐');
    assert.equal(웹.줄쉼('gemini-d', 지금), null, '깨진 쉼 파일은 쉼이 아니다');
  } finally { if (앞 === undefined) delete process.env.SYNK_CHARYE_PY; else process.env.SYNK_CHARYE_PY = 앞; }
});

test('영상 동의 표시(12-16) — 표시가 있는 줄은 영상 보내기만 비켜 가고, 글 · 그림 · 읽기는 그 줄을 그대로 쓴다', () => {
  const dir = 임시();
  const 앞 = process.env.SYNK_CHARYE_PY;
  process.env.SYNK_CHARYE_PY = path.join(dir, '차례.py');
  try {
    const 줄셋 = ['gemini-a', 'gemini-b', 'gemini-c'];
    const 영상 = { 할일: '보내기', files: [path.join(dir, '컷.mp4')], out: path.join(dir, '영상답.md') };
    const 그림 = { 할일: '보내기', files: [path.join(dir, '컷.png'), path.join(dir, '의뢰.txt')], out: path.join(dir, '그림답.md') };
    assert.equal(웹.영상작업인가(영상), true);
    assert.equal(웹.영상작업인가({ files: [path.join(dir, 'A.MOV')] }), true, '대문자 확장자도 영상');
    assert.equal(웹.영상작업인가(그림), false);
    assert.equal(웹.영상작업인가({}), false);
    assert.equal(웹.영상동의막힘('gemini-c'), null);
    assert.deepEqual(웹.쓸줄(영상, 줄셋), 줄셋, '표시가 없으면 모든 줄');
    const 표 = 웹.영상동의막기('gemini-c', '77unmet: 보낸 뒤 영상 권리 동의 창', 't', Date.UTC(2026, 11, 16, 4, 47));
    assert.equal(path.dirname(웹.영상동의파일('gemini-c')), dir, '표시는 공용 차례 폴더(차례.py 옆) — 다른 실행기도 본다');
    assert.equal(웹.영상동의막힘('gemini-c').까닭, 표.까닭);
    assert.equal(웹.영상동의막기('gemini-c', '다른 까닭', 'u').누가, 't', '이미 있으면 덮지 않는다');
    assert.deepEqual(웹.쓸줄(영상, 줄셋), ['gemini-a', 'gemini-b'], '영상 보내기는 표시 줄을 뺀다');
    assert.deepEqual(웹.쓸줄({ ...영상, 동의허락: '유호님 12-16 허락' }, 줄셋), 줄셋, '허락 원문을 실은 영상 작업은 동의를 누르니 표시 줄도 쓴다');
    assert.deepEqual(웹.쓸줄({ ...영상, 동의허락: '  ' }, 줄셋), ['gemini-a', 'gemini-b'], '빈 허락은 허락이 아니다');
    // 12-16 「래퍼런스 분석만하는거니까 이것도 카본으로 보내」 — 영상 작업은 허락을 적지 않아도 기본 허락이 붙는다
    const 기본 = 웹.작업만들기({ files: ['컷.mp4'], prompt: 'p', out: '답.md' }, dir, '기본');
    assert.equal(기본.동의허락, 웹.기본영상동의허락);
    assert.match(웹.기본영상동의허락, /권리 동의 창 뜨면 동의하도록 해서 웹으로 해/);
    assert.match(웹.기본영상동의허락, /래퍼런스 분석만하는거니까 이것도 카본으로 보내/);
    assert.deepEqual(웹.쓸줄(기본, 줄셋), 줄셋, '기본 허락이 붙은 영상 작업은 표시 줄도 쓴다');
    assert.equal('동의허락' in 웹.작업만들기({ files: ['컷.png'], prompt: 'p', out: '답.md' }, dir, '그림'), false, '글 · 그림 작업에는 붙이지 않는다');
    assert.equal(웹.작업만들기({ files: ['컷.mp4'], prompt: 'p', out: '답.md', 동의허락: ' 따로 받은 허락 ' }, dir, '따로').동의허락, '따로 받은 허락');
    assert.equal(웹.작업만들기({ files: ['컷.mp4'], prompt: 'p', out: '답.md', 동의허락: '  ' }, dir, '빈').동의허락, 웹.기본영상동의허락, '빈 허락은 기본 허락으로 채운다');
    assert.deepEqual(웹.쓸줄(그림, 줄셋), 줄셋, '글 · 그림은 그 줄을 그대로 쓴다');
    fs.writeFileSync(`${영상.out}.보냄.json`, JSON.stringify({ 줄: 'gemini-c' }));
    assert.deepEqual(웹.쓸줄({ ...영상, 할일: '읽기' }, 줄셋), ['gemini-c'], '보낸 영상의 읽기는 보낸 줄에서 한다');
    웹.영상동의막기('gemini-a', 'x', 't');
    웹.영상동의막기('gemini-b', 'x', 't');
    assert.deepEqual(웹.쓸줄(영상, 줄셋), 줄셋, '모든 줄에 표시가 있으면 옛길(창에서 멈춰 사람이 본다)');
    fs.writeFileSync(웹.영상동의파일('gemini-b'), '{깨짐');
    assert.ok(웹.영상동의막힘('gemini-b'), '깨진 표시도 표시로 본다(지우기 전까지 비켜 간다)');
    assert.equal(웹.영상동의창인가({ 결과: '멈춤', 까닭: '보낸 뒤 영상 권리 동의 창 — 누르지 않고 멈춤(유호님 손)' }), true);
    assert.equal(웹.영상동의창인가({ 결과: '멈춤', 까닭: '영상 권리 동의 창이 떴다 — 누르지 않고 멈춤(유호님 손)' }), true);
    for (const r of [{ 결과: '멈춤', 까닭: '사용량 한도 문구가 보임' }, { 결과: '받음' }, { 결과: '실패', 까닭: '영상 권리 동의 창' }, null]) assert.equal(웹.영상동의창인가(r), false, JSON.stringify(r));
    assert.equal(웹.쉼까닭({ 결과: '멈춤', 까닭: '보낸 뒤 영상 권리 동의 창 — 누르지 않고 멈춤(유호님 손)' }), '', '동의 창은 줄 쉼이 아니다(글 · 그림은 그 줄을 쓴다)');
  } finally { if (앞 === undefined) delete process.env.SYNK_CHARYE_PY; else process.env.SYNK_CHARYE_PY = 앞; }
});

test('권한 창 판단(12-09) — ego 오류 글에서 권한 이름을 읽고, 사람 몫 공간은 건너 이름만 바꾼 공간(~2 … ~6)을 고른다', () => {
  const 날 = 'Error: task.listTabs: A browser permission prompt for notifications has appeared.';
  assert.equal(웹.권한창꼴(날), 'notifications');
  assert.equal(웹.권한창꼴('A browser permission prompt for geolocation has appeared.'), 'geolocation', '위치 같은 다른 권한도 같은 길(그 공간은 두고 다른 줄로)');
  assert.equal(웹.권한창꼴('EGO_TASK_SPACE_USER_IN_CONTROL'), '?');
  assert.equal(웹.권한창꼴('The user now controls this task space.'), '?');
  for (const x of ['', null, undefined, 'Timeout 15000ms exceeded', 'Error: Failed to connect to ego_cli bootstrap', '로봇 확인 화면(sorry) — 멈춤, 유호님 손']) assert.equal(웹.권한창꼴(x), '', String(x));
  const 바탕 = 'synk-argon-web-p7';
  assert.deepEqual(웹.공간고르기([], 바탕), { 이름: 바탕, 있던: null, 넘긴: [] });
  const 내것 = { id: 1, name: 바탕, ownership: 'agent' };
  assert.deepEqual(웹.공간고르기([내것], 바탕), { 이름: 바탕, 있던: 내것, 넘긴: [] });
  const 옛판 = { id: 1, name: 바탕 };
  assert.equal(웹.공간고르기([옛판], 바탕).이름, 바탕, 'ownership이 없는 옛 ego 판은 내 공간으로 본다');
  assert.deepEqual(웹.공간고르기([{ ...내것, ownership: 'agentDelegatedToUser' }], 바탕), { 이름: `${바탕}~2`, 있던: null, 넘긴: [`${바탕}(agentDelegatedToUser)`] });
  const 셋째 = { id: 7, name: `${바탕}~3`, ownership: 'agent' };
  assert.deepEqual(웹.공간고르기([{ ...내것, ownership: 'user' }, { id: 5, name: `${바탕}~2`, ownership: 'agentDelegatedToUser' }, 셋째, { id: 2, name: `${바탕}-b`, ownership: 'user' }], 바탕),
    { 이름: `${바탕}~3`, 있던: 셋째, 넘긴: [`${바탕}(user)`, `${바탕}~2(agentDelegatedToUser)`] }, '다른 줄 공간(-b)은 상관없다');
  const 모두 = [바탕, ...[2, 3, 4, 5, 6].map((n) => `${바탕}~${n}`)].map((name, i) => ({ id: i + 1, name, ownership: 'user' }));
  assert.deepEqual([웹.공간고르기(모두, 바탕).이름, 웹.공간고르기(모두, 바탕).넘긴.length], [null, 6]);
});

test('권한 창 결과(12-09) — 보내기 전이면 「권한창」(그 줄 30분 쉼), 보낸 뒤면 「보냄」(같은 줄에서 읽기) · 감싼 실패의 까닭에 있어도 권한창 · 다른 멈춤은 그대로', () => {
  const 날 = 'Error: task.listTabs: A browser permission prompt for notifications has appeared.';
  const 앞 = 웹.결과가르기(`${날}\n    at reconcilePages (file:///x/ego.mjs:1:1)`, false);
  assert.deepEqual([앞.결과, 앞.권한창], ['권한창', 'notifications']);
  assert.match(앞.까닭, /권한 창\(notifications\)이 떠 ego가 작업 공간을 사람에게 넘겼다\(창은 누르지 않음\)/);
  const 뒤 = 웹.결과가르기(`${JSON.stringify({ step: 'sent', url: 'https://gemini.google.com/u/2/app/abc123' })}\n${날}`, true);
  assert.deepEqual([뒤.결과, 뒤.권한창, 뒤.늦음, 뒤.사라짐, 뒤.url], ['보냄', 'notifications', false, false, 'https://gemini.google.com/u/2/app/abc123'], '보냈으면 다시 보내지 않는다');
  const 적음 = 웹.결과가르기(JSON.stringify({ step: 'fail', kind: '권한창', 권한: 'notifications', why: '브라우저 권한 창(notifications)이 떠 ego가 공간 「x」을 사람에게 넘겼다' }), false);
  assert.deepEqual([적음.결과, 적음.권한창], ['권한창', 'notifications']);
  const 모두넘김 = 웹.결과가르기(JSON.stringify({ step: 'fail', kind: '권한창', 권한: '?', why: '공간 「x」와 이름만 바꾼 공간이 모두 사람 몫이다' }), false);
  assert.deepEqual([모두넘김.결과, 모두넘김.권한창], ['권한창', '?']);
  const 감쌈 = 웹.결과가르기(JSON.stringify({ step: 'fail', kind: '멈춤', why: `파일 선택 창이 안 뜸(동의 창일 수 있다 — 누르지 않는다): ${날}` }), false);
  assert.deepEqual([감쌈.결과, 감쌈.권한창], ['권한창', 'notifications'], '파일 고르기가 감싼 권한 창도 묶음을 멈추지 않고 다른 줄로');
  assert.equal(웹.결과가르기(JSON.stringify({ step: 'fail', kind: '멈춤', why: '로봇 확인 화면(sorry) — 멈춤, 유호님 손' }), false).결과, '멈춤');
  assert.equal(웹.결과가르기('Error: Failed to connect to ego_cli bootstrap', false).결과, '실패');
  assert.equal(웹.쉼까닭(앞), '권한창');
  assert.equal(웹.쉼까닭(뒤), '권한창');
  assert.equal(웹.쉼분.권한창, 30);
});

test('가짜 차례를 함께 불러도 다른 시험의 계정과 대기 기록을 쓰지 않는다', async () => {
  const 전 = [process.env.FAKE_DIR, process.env.SYNK_CHARYE_PY, 웹.설정.폴더];
  const 순서 = [];
  const 한판 = (줄) => 여러줄시험(async (dir) => {
    순서.push(줄 + ' 시작');
    await new Promise((끝) => setImmediate(끝));
    assert.equal(process.env.FAKE_DIR, dir);
    assert.equal(process.env.FAKE_LANE, 줄);
    assert.equal(웹.차례경로(), path.join(dir, '차례.py'));
    assert.equal(웹.설정.폴더, path.join(dir, 'upload.lock'));
    순서.push(줄 + ' 끝');
    if (줄 === 'a') throw new Error('첫 판 실패');
  }, { 환경: { FAKE_LANE: 줄 } });
  const [첫, 둘] = await Promise.allSettled([한판('a'), 한판('e')]);
  assert.equal(첫.reason?.message, '첫 판 실패');
  assert.equal(둘.status, 'fulfilled');
  assert.deepEqual(순서, ['a 시작', 'a 끝', 'e 시작', 'e 끝']);
  assert.deepEqual([process.env.FAKE_DIR, process.env.SYNK_CHARYE_PY, 웹.설정.폴더], 전);
});

test('오리진 병렬 업무는 쉬는 줄을 제외한 등록 순으로 빈 줄을 찾고 보낸 계정에서만 답을 읽는다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const 목록 = 웹.줄들읽기();
    const 줄 = ['d', 'a', 'e'].map(k => 목록.find(l => l.키 === k));
    웹.줄쉬게('gemini-a', '서버오류');
    const 옵션 = { 태스크병렬: '2/2', 줄: 'd,a,e', 태스크대조: 줄.map(l => 웹.태스크계정값(l.계정)).join(',') };
    const j = 웹.작업만들기({ 태스크: true, files: [], prompt: '공개 계산', out: 'batch.md' }, dir, '계산');
    assert.equal(await 웹.돌리기([j], 옵션, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map(x => x.깃발), [['--줄', 'e']]);
    assert.deepEqual(본.쓰임().map(x => x.줄), ['gemini-e']);
    const j2 = { ...j, out: path.join(dir, 'pending.md') };
    fs.writeFileSync(웹.표시경로(j2.out), JSON.stringify({ 줄: 줄[0].줄, 계정이름: 줄[0].계정, 대화: 'https://gemini.google.com/u/4/app/fedcba98' }));
    await 웹.돌리기([j2], 옵션, '읽기');
    assert.deepEqual(본.차례().at(-1).깃발, ['--줄', 'd']);
    assert.equal(본.ego().at(-1).mode, '읽기');
  }, { 환경: { FAKE_LANE: 'e' } });
});

test('업로드 메뉴 오류는 글 태스크에서만 제외하고 짧은 공통 쉼도 보존한다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const 이유 = '누를 수 있는 「파일 업로드」 메뉴 항목을 하나로 찾지 못함', t = Date.now();
    const 첨부 = k => 웹.줄쉬게(k, '화면다름', 이유, '시험', t);
    첨부('gemini-a');
    assert.equal(웹.태스크쉼('gemini-a', t), null);
    const 계정 = 웹.줄들읽기().filter(l => ['a','d'].includes(l.키));
    const 옵션 = { 줄: 'a,d', 태스크대조: 계정.map(l => 웹.태스크계정값(l.계정)).join(',') };
    const 작업 = 웹.작업만들기({ 태스크:true, files:[], prompt:'검산', out:'sample.md' }, dir, '검산');
    assert.equal(await 웹.돌리기([작업], 옵션, '보내기'), 0, 찍힘.join('\n'));
    assert.equal(본.쓰임()[0].줄, 'gemini-a');
    assert.equal(웹.줄쉼('gemini-a').까닭, 이유);
    웹.줄쉬게('gemini-a', '서버오류', '오류', '', t+1000);
    웹.줄쉬게('gemini-d', '권한창', '권한', '', t);
    첨부('gemini-d');
    for (const [k, why] of [['gemini-a','서버오류'],['gemini-d','권한창']]) {
      assert.equal(웹.태스크쉼(k,t+2000).꼴, why);
      assert.equal(웹.태스크쉼(k,t+3600000), null);
      assert.equal(웹.줄쉼(k,t+3600000).까닭, 이유);
      assert.equal(웹.줄쉼(k,t+7200001), null);
    }
    웹.줄쉬게('gemini-e','화면다름','입력창을 못 찾음');
    assert.equal(웹.태스크쉼('gemini-e').꼴,'화면다름');
    웹.줄쉬게('gemini-a','한도','한도');
    assert.equal(웹.태스크쉼('gemini-a').꼴,'한도');
  });
});

test('오리진 다섯 건은 일시 오류 계정을 복귀 후보에만 두고 한도 계정은 제외한다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const 줄 = ['a', 'd', 'e'].map(k => 웹.줄들읽기().find(l => l.키 === k));
    웹.줄쉬게('gemini-a', '서버오류');
    웹.줄쉬게('gemini-e', '한도');
    const 옵션 = { 태스크병렬: '2/5', 줄: 'a,d,e', 태스크대조: 줄.map(l => 웹.태스크계정값(l.계정)).join(',') };
    const j = 웹.작업만들기({ 태스크: true, files: [], prompt: '공개 계산', out: 'five.md' }, dir, '계산');
    assert.equal(await 웹.돌리기([j], 옵션, '보내기'), 0, 찍힘.join('\n'));
    const 기록 = fs.readFileSync(path.join(dir, '차례부름.log'), 'utf8').trim().split('\n').map(s => JSON.parse(s));
    assert.deepEqual(기록.find(x => x.후보)?.후보, ['d', 'a']);
    assert.deepEqual(본.차례().at(-1).깃발, ['--줄', 'd']);
  }, { 환경: { FAKE_CANDIDATES: '1' } });
});

test('실행기 정지 또는 재확인 대기를 반영한 글 태스크는 실제 실행 자리가 없으면 공간을 열거나 닫지 않는다', async (t) => {
  const 이전 = 웹.설정.ego자리;
  t.after(() => { 웹.설정.ego자리 = 이전; });
  let 사용 = 0;
  for (const 실패 of [{ timedOut: true }, { failOpen: true }, { bypassed: true }]) {
    웹.설정.ego자리 = async (_opts, run) => run({ acquired: false, ...실패 });
    for (const 브라우저확인 of [{ quiet: 3 }, { quiet: 0, retry: 1 }]) {
      const job = { 태스크: true, 시간기록: { 브라우저확인 } };
      await assert.rejects(웹.페이지돌리기(job, 1, '보내기', '', { 공간사용: () => { 사용++; } }), /브라우저 자리가 확인되지/);
    }
  }
  assert.equal(사용, 0);
});

test('태스크 생존표는 처음 받은 잠금의 시각만 바꾸고 다른 주인이나 같은 이름의 새 잠금은 거절한다', (t) => {
  const dir = 임시();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const name = 'argonweb-ab12cd', body = name + ' 2026-12-23 23:41:24 계산\nkind=여러줄\n';
  assert.equal(웹.태스크생존표('gemini-a', name, dir), null);
  for (const key of ['a', 'h']) {
    const lane = 'gemini-' + key, lock = path.join(dir, (key === 'a' ? 'gemini' : lane) + '.lock');
    fs.mkdirSync(lock);
    const file = 쓰기(lock, 'owner.txt', body);
    fs.utimesSync(file, 10, 10);
    const check = 웹.태스크생존표(lane, name, dir);
    assert.equal(check(), true);
    assert.ok(fs.statSync(file).mtimeMs > 10000);
    assert.equal(fs.readFileSync(file, 'utf8'), body);
    fs.writeFileSync(file, body.replace('ab12cd', 'ab12ce'));
    fs.utimesSync(file, 10, 10);
    assert.equal(check(), false);
    assert.equal(fs.statSync(file).mtimeMs, 10000);
    fs.renameSync(file, path.join(lock, 'previous.txt'));
    fs.writeFileSync(file, body);
    fs.utimesSync(file, 10, 10);
    assert.equal(check(), false);
    assert.equal(fs.statSync(file).mtimeMs, 10000);
    fs.unlinkSync(file);
    assert.equal(check(), false);
  }
});

test('오리진 입력 전 태스크 탭 미확인은 등록 계정에서 한 번만 다시 확인한다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const 계정 = 웹.줄들읽기().filter(l => ['a','d','e'].includes(l.키));
    const 옵션 = { 줄: 'a,d,e', 태스크우선: 'dae', 태스크대조: 계정.map(l => 웹.태스크계정값(l.계정)).join(',') };
    const 작업 = n => 웹.작업만들기({ 태스크: true, files: [], prompt: '공개 계산', out: n+'.md' }, dir, '계산');
    process.env.FAKE_LIMIT = '탭없음:' + 계정[1].계정;
    assert.equal(await 웹.돌리기([작업(1)], 옵션, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.쓰임().map(x => [x.줄, x.결과]), [['gemini-d','멈춤'],['gemini-a','받음']]);
    process.env.FAKE_LIMIT = '모두탭없음';
    assert.equal(await 웹.돌리기([작업(2)], 옵션, '보내기'), 1);
    assert.equal(본.차례().length, 4);
    assert.equal(웹.줄쉼('gemini-d') == null, true);
    process.env.FAKE_LIMIT = '클릭뒤탭없음';
    assert.equal(await 웹.돌리기([작업(3)], 옵션, '보내기'), 1);
    assert.equal(본.차례().length, 5);
  });
});

test('오리진 가족 태스크는 첫 계정부터 기다리고 전송 전 한도에서 다음 계정에 한 번 맡긴다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const 계정 = 웹.줄들읽기().filter(l => ['a', 'd', 'e'].includes(l.키));
    process.env.FAKE_LIMIT = 계정[0].계정;
    const 옵션 = { 줄: 계정.map(l => l.키).join(','), 태스크대조: 계정.map(l => 웹.태스크계정값(l.계정)).join(',') };
    const 작업 = n => 웹.작업만들기({ 태스크: true, files: [], prompt: '공개 계산', out: n + '.md' }, dir, '계산');
    assert.equal(await 웹.돌리기([작업(1)], 옵션, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map(x => x.깃발), [['--줄', 'a'], ['--줄', 'd']]);
    assert.deepEqual(본.쓰임().map(x => [x.줄, x.결과]), [['gemini-a', '멈춤'], ['gemini-d', '받음']]);
    process.env.FAKE_LIMIT = 계정[1].계정;
    assert.equal(await 웹.돌리기([작업(2)], 옵션, '보내기'), 0);
    assert.deepEqual(본.차례().slice(2).map(x => x.깃발), [['--줄', 'd'], ['--줄', 'e']]);
    웹.줄쉬게('gemini-e', '한도');
    assert.equal(await 웹.돌리기([작업(3)], 옵션, '보내기'), 1);
    assert.equal(본.차례().length, 4, '세 계정 모두 한도면 다른 계정이나 쉬는 줄로 보내지 않는다');
    const j = 작업(4);
    fs.writeFileSync(웹.표시경로(j.out), JSON.stringify({ 줄: 계정[1].줄, 계정이름: 계정[1].계정, 대화: 'https://gemini.google.com/u/4/app/fedcba98' }));
    await 웹.돌리기([j], 옵션, '읽기');
    assert.deepEqual(본.차례().at(-1).깃발, ['--줄', 'd']);
    assert.equal(본.ego().at(-1).mode, '읽기');
  });
});

test('사용량 한도(12-07) — 첫 화면에서 한도로 보내지 않았으면 그 줄을 쉬게 하고 묶음을 멈추지 않고 다른 계정 줄로 다시 서서 보낸다 · 고른 줄뿐이면 옛날처럼 멈춘다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'limit-a' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e'], ['--줄', 'c,b,d,e']], '쉬는 a는 빼고 다시 선다');
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account]), [['보내기', '77yuhbs'], ['보내기', '77unmet']]);
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-a', '멈춤'], ['gemini-c', '받음']]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'gemini-a.쉼'), 'utf8')).꼴, '한도');
    assert.match(찍힘.join('\n'), /작업1: gemini-a\(77yuhbs\) 사용량 한도 — 보내지 않았다\. 다른 줄\(gemini-b · gemini-c · gemini-d · gemini-e\)로 다시 선다/);
    assert.doesNotMatch(찍힘.join('\n'), /멈춤: /);
    assert.ok(fs.existsSync(j.out));
  }, { 환경: { FAKE_LIMIT: '77yuhbs' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 줄: 'a', 이름: 'limit-only-a' }, '보내기'), 1);
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'a']], '고른 줄뿐이면 다시 서지 않는다');
    assert.match(찍힘.join('\n'), /멈춤: 사용량 한도 문구가 보임/);
  }, { 환경: { FAKE_LIMIT: '77yuhbs' } });
});

test('모드 단추 없음(12-16) — 보내기 전 그 줄의 모드 단추를 못 찾으면 그 줄을 두 시간 쉬게 하고 묶음을 멈추지 않고 다른 줄로 다시 서서 보낸다', async () => {
  // 12-16 e 줄(unmet22)은 입력창 모드 단추가 「Neon ⌄」 꼴로 바뀌어 보내기 전에 두 번 실패하고 묶음째 멈췄다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'nomode-a' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,b,a,d,e'], ['--줄', 'c,b,d,e']], '쉬는 a는 빼고 다시 선다');
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-a', '실패'], ['gemini-c', '받음']]);
    const 쉼 = JSON.parse(fs.readFileSync(path.join(dir, 'gemini-a.쉼'), 'utf8'));
    assert.equal(쉼.꼴, '모드없음');
    assert.ok(Math.abs(Number(쉼.까지) - Date.now() - 120 * 60_000) < 60_000, '두 시간');
    assert.match(찍힘.join('\n'), /작업1: gemini-a\(77yuhbs\) 모드 단추가 없다 — 보내지 않았다\. 다른 줄\(gemini-b · gemini-c · gemini-d · gemini-e\)로 다시 선다/);
    assert.doesNotMatch(찍힘.join('\n'), /멈춤: /);
    assert.ok(fs.existsSync(j.out));
  }, { 환경: { FAKE_NOMODE: '77yuhbs' } });
  // 같은 날 밤 a · e 줄은 화면이 통째로 바뀌어 모드는 고르고 파일 올리기에서 멈췄다 — 같은 길로 다른 줄에 선다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'noupload-a' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-a', '실패'], ['gemini-c', '받음']]);
    const 쉼 = JSON.parse(fs.readFileSync(path.join(dir, 'gemini-a.쉼'), 'utf8'));
    assert.equal(쉼.꼴, '화면다름');
    assert.ok(Math.abs(Number(쉼.까지) - Date.now() - 120 * 60_000) < 60_000, '두 시간');
    assert.match(찍힘.join('\n'), /작업1: gemini-a\(77yuhbs\) 화면이 바뀌어 누를 자리를 못 찾았다 — 보내지 않았다\. 다른 줄\(gemini-b · gemini-c · gemini-d · gemini-e\)로 다시 선다/);
    assert.ok(fs.existsSync(j.out));
  }, { 환경: { FAKE_NOUPLOAD: '77yuhbs' } });
});

test('권한 창(12-09) — 보내기 전 권한 창이면 그 줄을 30분 쉬게 하고(끄지 않음) 묶음을 멈추지 않고 다른 줄로 다시 서서 보낸다 · 다른 줄에서도 이어 뜨면 멈춘다', async () => {
  // 12-09 낮 맹검(77yuhbs부터)에서 났다 — 맹검 역할 차례(a · b · c …)로 본다
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 역할: '맹검', 이름: 'perm-a' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'a,b,c,d,e'], ['--줄', 'b,c,d,e']], '쉬는 a는 빼고 다시 선다');
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account]), [['보내기', '77yuhbs'], ['보내기', 'unmet25']]);
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.결과]), [['gemini-a', '권한창'], ['gemini-b', '받음']]);
    const 쉼 = JSON.parse(fs.readFileSync(path.join(dir, 'gemini-a.쉼'), 'utf8'));
    assert.equal(쉼.꼴, '권한창');
    assert.ok(Math.abs(Number(쉼.까지) - Date.now() - 30 * 60_000) < 60_000, '30분');
    assert.match(찍힘.join('\n'), /작업1: gemini-a\(77yuhbs\) 브라우저 권한 창\(notifications\) — 보내지 않았다\. 그 공간은 두고 다른 줄\(gemini-b · gemini-c · gemini-d · gemini-e\)로 다시 선다/);
    assert.doesNotMatch(찍힘.join('\n'), /멈춤: /);
    assert.deepEqual(본.끄기(), [], '줄을 끄지 않는다 — 로그인 문제가 아니다');
    assert.ok(fs.existsSync(j.out));
  }, { 환경: { FAKE_PERMISSION: '77yuhbs' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1), 줄작업(dir, 2)], { _: [], 파일: [], 역할: '맹검', 이름: 'perm-all' }, '보내기'), 1);
    assert.deepEqual(본.ego().map((x) => x.account), ['77yuhbs', 'unmet25'], '두 번째 줄에서도 뜨면 더 두드리지 않는다');
    assert.match(찍힘.join('\n'), /멈춤: .*권한 창이 이어 두 번 떴다/);
    assert.match(찍힘.join('\n'), /권한 창 {2}작업1 — /);
    assert.match(찍힘.join('\n'), /권한 창 1/, '맺음 줄에 권한 창 수');
  }, { 환경: { FAKE_PERMISSION: '*' } });
});

test('--역할(12-07) — 맹검은 77yuhbs 줄부터, 카본검수는 unmet25 줄부터 서고 쓰임 기록에 역할을 남긴다 · 모르는 역할은 서지도 보내지도 않고 2', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 여러줄: true, 역할: '맹검', 이름: 'role-blind' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'a,b,c,d,e']], '77yuhbs(a) · yuhobuilds(가짜 차례에 없음) · unmet25(b) 다음은 원래 차례');
    assert.deepEqual(본.쓰임().map((x) => [x.줄, x.역할]), [['gemini-a', '맹검']]);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 역할: '카본검수', 이름: 'role-carbon' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'b,c,a,d,e']]);
    assert.deepEqual(본.쓰임().map((x) => x.역할), ['카본검수']);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const 오류 = []; const 앞 = console.error; console.error = (...a) => { 오류.push(a.join(' ')); };
    try { assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 역할: '이미지', 이름: 'role-bad' }, '보내기'), 2); } finally { console.error = 앞; }
    assert.deepEqual([본.차례(), 본.ego()], [[], []], '모르는 역할이면 서지도 보내지도 않는다');
    assert.match(오류.join('\n'), /모르는 Gemini 역할 「이미지」/);
  });
  assert.equal(웹.parseArgs(['보내기', 'a.json', '--역할', '맹검']).역할, '맹검');
});

test('차례 끝 공간 정리(12-07) — 내려놓기 전에 그 차례가 쓴 공간마다 한 번(줄을 쥔 채, 이름 붙은 ego 줄은 그 ego), --차례없이는 부른 쪽이 공간을 쓰니 부르지 않는다', async () => {
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1), 줄작업(dir, 2)], { _: [], 파일: [], 이름: 'clean-c' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.정리(), [[`${웹.기본공간}-c`, '', true]], '두 건이 같은 공간이면 한 번');
  }, { 환경: { FAKE_LANE: 'c' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'clean-ego' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.정리(), [['synk-argon-web-b', 'gemini-x', true]]);
  }, { 환경: { FAKE_LANE: 'b', FAKE_EGO_LANE: 'b=gemini-x' } });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 차례없이: true, u: '2', 계정: '77yuhbs', 이름: 'clean-none' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.정리(), []);
  });
});

test('공간 정리 부름(12-07) — 정리 스크립트를 JOB(공간 · 탭 기록 · 탭수명)과 함께 그 줄의 ego로 돌리고 마지막 space- 단계를 읽는다 · 결과가 없어도 null로 넘어간다', async () => {
  const dir = 임시();
  const 앞 = { ...웹.설정 };
  const 찍힘 = []; const 원래로그 = console.log;
  const 받은 = path.join(dir, 'got.txt');
  const fake = 쓰기(dir, 'clean-ego.cjs', `const fs = require('fs'); let s = ''; process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => {
    fs.writeFileSync(${JSON.stringify(받은)}, process.argv[2] + '\\n' + s);
    if (process.argv[2] === '깨짐') { console.log('Node.js v26'); return; }
    if (process.argv[2] === '식구') {
      console.log(JSON.stringify({ step: 'space-skip', space: 'synk-argon-web-p7', ownership: 'agentDelegatedToUser' }));
      console.log(JSON.stringify({ step: 'space-finished', space: 'synk-argon-web-p7~2', 닫음: 1 }));
      return;
    }
    console.log(JSON.stringify({ step: 'close-empty' }));
    console.log(JSON.stringify({ step: 'space-finished', space: 'x', 닫음: 2 }));
  });`);
  Object.assign(웹.설정, { 공간정리: null, 에고: `"${process.execPath}" "${fake}" 메인`, 이름에고: (서버) => `"${process.execPath}" "${fake}" ${서버}` });
  console.log = (...a) => { 찍힘.push(a.join(' ')); };
  try {
    const r = await 웹.공간정리('synk-argon-web-p7-b');
    assert.deepEqual([r.step, r.닫음], ['space-finished', 2]);
    const got = fs.readFileSync(받은, 'utf8');
    assert.match(got, /^메인\n/);
    const JOB = JSON.parse(got.split('\n')[1].replace(/^globalThis\.JOB = /, '').replace(/;$/, ''));
    assert.deepEqual([JOB.space, JOB.탭수명분], ['synk-argon-web-p7-b', 120]);
    assert.match(JOB.탭기록, /synk-argonweb-tabs-synk-argon-web-p7-b\.json$/);
    assert.ok(!JOB.탭기록.includes('\\'), 'ego 스크립트 안 경로는 슬래시(BRW-EGO-01)');
    assert.ok(got.includes(fs.readFileSync(웹.정리페이지, 'utf8')), '정리 스크립트 본문을 그대로 넘긴다');
    assert.match(찍힘.join('\n'), /공간 정리 synk-argon-web-p7-b — 탭 2개를 닫고 공간째 닫음/);
    await 웹.공간정리('synk-argon-web-b', 'gemini-x');
    assert.match(fs.readFileSync(받은, 'utf8'), /^gemini-x\n/, '이름 붙은 ego 줄은 그 ego로');
    웹.설정.에고 = `"${process.execPath}" "${fake}" 식구`;
    const 식구 = await 웹.공간정리('synk-argon-web-p7');
    assert.deepEqual([식구.step, 식구.space], ['space-finished', 'synk-argon-web-p7~2']);
    assert.match(찍힘.join('\n'), /공간 정리 synk-argon-web-p7 — 사람에게 넘긴 공간이라 두었다 · synk-argon-web-p7~2: 탭 1개를 닫고 공간째 닫음/, '이름을 바꾼 공간(12-09)도 한 줄에');
    웹.설정.에고 = `"${process.execPath}" "${fake}" 깨짐`;
    assert.equal(await 웹.공간정리('synk-argon-web-p7'), null);
    assert.match(찍힘.join('\n'), /공간 정리 synk-argon-web-p7 — 결과 없음\(Node\.js v26\)/);
  } finally { console.log = 원래로그; Object.assign(웹.설정, 앞); }
});

// 정리 스크립트(tools/아르곤웹정리.mjs)를 가짜 ego API로 돌린다 — 쪽은 { label, url, 화면: { 대화, 단추, 초안, 첨부 } }
const 정리쪽 = (label, url, 화면 = {}) => {
  const p = {
    label, 닫힘: false, url: async () => url, close: async () => { p.닫힘 = true; },
    evaluate: async (fn) => new Function('document', `return (${fn.toString()})();`)({
      querySelector: () => ({ innerText: 화면.초안 || '' }),
      querySelectorAll: (s) => (['user-query, model-response', 'user-query', 'model-response'].includes(s) ? (화면.대화 ? [{}] : [])
        : s === 'button' ? (화면.단추 || []).map((l) => ({ getAttribute: () => l }))
          : s === '[contenteditable="true"], textarea' ? (화면.초안 ? [{ innerText: 화면.초안 }] : [])
            : s === 'uploader-file-preview' ? Array.from({ length: 화면.첨부 || 0 }, () => ({})) : []),
    }),
  };
  return p;
};
// 쪽표 { 공간 번호: 쪽들 }를 주면 공간마다 다른 탭(12-09 이름 식구), 아니면 모든 공간이 pages
const 정리돌려 = async ({ spaces, pages = [], tabs = [], 탭기록 = null, 쪽표 = null, space = 'synk-argon-web-p7-b' }) => {
  const AsyncFunction = (async () => {}).constructor;
  const 앞 = { listTaskSpaces: globalThis.listTaskSpaces, taskSpace: globalThis.taskSpace, JOB: globalThis.JOB, log: console.log };
  const 찍힘 = []; const 부름 = { taskSpace: [], finish: [], 닫은공간: [] };
  globalThis.listTaskSpaces = async () => spaces;
  globalThis.taskSpace = async (x) => {
    부름.taskSpace.push(x);
    const 쪽 = 쪽표 ? 쪽표[x] || [] : pages;
    return { spaceId: x, pages: async () => 쪽.filter((p) => !p.닫힘), tabs: async () => tabs, finish: async (o) => { 부름.finish.push(o); 부름.닫은공간.push(x); } };
  };
  globalThis.JOB = { space, 탭기록, 탭수명분: 120 };
  console.log = (s) => { 찍힘.push(JSON.parse(s)); };
  try { await new AsyncFunction(fs.readFileSync(웹.정리페이지, 'utf8'))(); } finally {
    globalThis.listTaskSpaces = 앞.listTaskSpaces; globalThis.taskSpace = 앞.taskSpace; console.log = 앞.log;
    if (앞.JOB === undefined) delete globalThis.JOB; else globalThis.JOB = 앞.JOB;
  }
  return { 단계: 찍힘[찍힘.length - 1], 부름, 찍힘 };
};

test('공간 정리 스크립트(12-07) — 빈 탭 · 끝난 대화 · 탭수명 지난 탭은 닫고 생기는 중인 탭 · 로봇 확인은 둔다, 남은 것이 없으면 공간째 닫고, 없는 공간 · 사람에게 넘긴 공간은 손대지 않는다', async () => {
  const 없음 = await 정리돌려({ spaces: [{ id: 3, name: 'synk-argon-web-p7', ownership: 'agent' }] });
  assert.equal(없음.단계.step, 'space-none');
  assert.deepEqual(없음.부름.taskSpace, [], '없는 이름으로 taskSpace를 부르면 새 공간이 생긴다 — 부르지 않는다');
  const 사람 = await 정리돌려({ spaces: [{ id: 175, name: 'synk-argon-web-p7-b', ownership: 'user' }] });
  assert.deepEqual([사람.단계.step, 사람.단계.ownership, 사람.부름.taskSpace.length], ['space-skip', 'user', 0]);

  const dir = 임시();
  const 기록 = path.join(dir, '탭기록.json');
  const 지금 = Date.now();
  fs.writeFileSync(기록, JSON.stringify({ 공간: 175, 탭: { p6: 지금 - 3 * 3600_000, p4: 지금 - 60_000, 사라진탭: 지금 - 5000 } }));
  const 쪽들 = [
    정리쪽('p1', 'about:blank'),
    정리쪽('p2', 'https://gemini.google.com/u/8/app'),
    정리쪽('p3', 'https://gemini.google.com/u/8/app/abc123', { 대화: true }),
    정리쪽('p4', 'https://gemini.google.com/u/8/app/def456', { 대화: true, 단추: ['대답 생성 중지'] }),
    정리쪽('p5', 'https://www.google.com/sorry/index?continue=x'),
    정리쪽('p6', 'https://gemini.google.com/u/8/app/0a0a0a', { 대화: true, 단추: ['대답 생성 중지'] }),
  ];
  const 공간 = [{ id: 175, name: 'synk-argon-web-p7-b', ownership: 'agent' }];
  const 남김 = await 정리돌려({ spaces: 공간, pages: 쪽들, 탭기록: 기록.replace(/\\/g, '/'), tabs: [{ openedBy: 'unknown', url: 'https://example.com/' }, { openedBy: 'unknown', url: 'about:blank' }] });
  assert.deepEqual(남김.부름.taskSpace, [175], '이미 있는 공간을 번호로 다시 연다');
  assert.deepEqual(쪽들.map((p) => [p.label, p.닫힘]), [['p1', true], ['p2', true], ['p3', true], ['p4', false], ['p5', false], ['p6', true]]);
  assert.deepEqual([남김.단계.step, 남김.단계.닫음, 남김.단계.둠, 남김.단계.사람탭], ['space-kept', 4, 2, 1], '사람이 연 탭이 있으면 창은 둔다(SDK 빈 탭은 세지 않는다)');
  assert.equal(남김.단계.탭.find((x) => x.label === 'p5').url, 'https://www.google.com/sorry/index', '주소의 물음표 뒤는 남기지 않는다');
  assert.deepEqual(남김.부름.finish, []);
  const 남은기록 = JSON.parse(fs.readFileSync(기록, 'utf8'));
  assert.deepEqual([남은기록.공간, Object.keys(남은기록.탭).sort()], [175, ['p4', 'p5']], '남은 탭만 처음 본 때를 적어 둔다');
  assert.equal(남은기록.탭.p4, 지금 - 60_000, '처음 본 때는 다음 정리까지 그대로');

  const 끝쪽 = [정리쪽('p1', 'about:blank'), 정리쪽('p3', 'https://gemini.google.com/u/8/app/abc123', { 대화: true })];
  const 끝 = await 정리돌려({ spaces: 공간, pages: 끝쪽, 탭기록: 기록.replace(/\\/g, '/'), tabs: [{ openedBy: 'unknown', url: 'about:blank' }] });
  assert.deepEqual([끝.단계.step, 끝.단계.닫음], ['space-finished', 2]);
  assert.deepEqual(끝.부름.finish, [{ keep: [] }], '남은 것이 없으면 공간째(창째) 닫는다');
  assert.equal(fs.existsSync(기록), false, '공간을 닫으면 탭 기록도 지운다');

  fs.writeFileSync(기록, JSON.stringify({ 공간: 999, 탭: { p6: 지금 - 3 * 3600_000 } }));
  const 다른공간쪽 = [정리쪽('p6', 'https://gemini.google.com/u/8/app/0a0a0a', { 대화: true, 단추: ['대답 생성 중지'] })];
  const 다른 = await 정리돌려({ spaces: 공간, pages: 다른공간쪽, 탭기록: 기록.replace(/\\/g, '/') });
  assert.deepEqual([다른.단계.step, 다른공간쪽[0].닫힘], ['space-kept', false], '다른 공간(번호가 바뀐 새 창)의 기록은 쓰지 않는다 — 처음 본 탭으로');
});

test('공간 정리 스크립트 — 보내다 멈춘 새 채팅(초안 · 첨부만 남음)은 바로 닫고, 답하는 중인 새 채팅은 둔다(12-07 a 줄에 두 탭이 2시간 남을 뻔했다)', async () => {
  const 공간 = [{ id: 175, name: 'synk-argon-web-p7-b', ownership: 'agent' }];
  const 쪽들 = [
    정리쪽('p2', 'https://gemini.google.com/u/2/app', { 초안: '아래 화면을 미학 기준으로 본다', 첨부: 2, 단추: ['메시지 보내기'] }), // 보내기가 안 먹음
    정리쪽('p3', 'https://gemini.google.com/u/2/app/', { 초안: '아래 화면을 미학 기준으로 본다' }), // 보낸 글이 사라지고 새 채팅으로
    정리쪽('p4', 'https://gemini.google.com/u/2/app', { 초안: '보내는 중', 단추: ['대답 생성 중지'] }), // 막 눌러 주소가 아직 안 바뀐 탭
    정리쪽('p5', 'https://gemini.google.com/u/2/app/abc123', { 대화: true, 단추: ['대답 생성 중지'] }),
  ];
  const r = await 정리돌려({ spaces: 공간, pages: 쪽들 });
  assert.deepEqual(쪽들.map((p) => [p.label, p.닫힘]), [['p2', true], ['p3', true], ['p4', false], ['p5', false]]);
  assert.deepEqual([r.단계.step, r.단계.닫음, r.단계.둠], ['space-kept', 2, 2]);
  const 남은쪽 = [정리쪽('p2', 'https://gemini.google.com/u/2/app', { 초안: '아래 화면을 미학 기준으로 본다', 첨부: 2, 단추: ['메시지 보내기'] })];
  const 끝 = await 정리돌려({ spaces: 공간, pages: 남은쪽 });
  assert.deepEqual([끝.단계.step, 끝.부름.finish], ['space-finished', [{ keep: [] }]], '멈춘 초안 탭뿐이면 공간째 닫는다');
});

test('공간 정리 스크립트(새 화면 12-16) — 빈 새 채팅 · 끝난 대화 · 멈춘 초안은 닫고, 답하는 중인 대화는 멈춤 단추가 안 보여도 둔다', async () => {
  const 쪽 = async (label, 한일 = async () => {}, 더 = {}) => { const 화면 = 새화면({ 답: 새화면답(), 대화들: [{ id: 'cc33', 제목: 'Stop 대화', 물음: '물음', 답: 새화면답() }], ...더 }); 화면.page.label = label; await 화면.page.goto('https://gemini.google.com/u/9/app'); await 한일(화면); return 화면; };
  const 초안 = async (화면) => { await 화면.page.click('loc=css:[data-test-id="prompt-input"]'); await 화면.page.keyboard.insertText('쓰다 만 글'); };
  const 보냄 = async (화면) => { await 초안(화면); await 화면.page.click('loc=css:[aria-label="메시지 보내기"]'); };
  const 화면들 = [await 쪽('빈'), await 쪽('끝', (화면) => 화면.page.goto('https://gemini.google.com/u/9/app/cc33')), await 쪽('초안', 초안),
    await 쪽('중', 보냄), await 쪽('숨은중', 보냄, { 중지숨김: true })];
  const r = await 정리돌려({ spaces: [{ id: 175, name: 'synk-argon-web-p7-b', ownership: 'agent' }], pages: 화면들.map((x) => { Object.defineProperty(x.page, '닫힘', { get: () => x.화.닫힘 }); return x.page; }) });
  assert.deepEqual(화면들.map((x) => x.화.닫힘), [true, true, true, false, false], JSON.stringify(r.단계));
  assert.deepEqual(r.단계.탭.map((x) => x.label), ['중', '숨은중']);
});

test('공간 정리 스크립트(권한 창 12-09) — 같은 줄의 이름 식구(<공간>, <공간>~N)를 모두 본다: 사람 몫인 공간은 두고, 이름을 바꾼 공간은 같은 잣대로 치우고 탭 기록은 따로', async () => {
  const 바탕 = 'synk-argon-web-p7';
  const dir = 임시();
  const 기록 = path.join(dir, 'synk-argonweb-tabs-synk-argon-web-p7.json').replace(/\\/g, '/');
  const 지금 = Date.now();
  fs.writeFileSync(기록.replace(/\.json$/, '~3.json'), JSON.stringify({ 공간: 31, 탭: { q1: 지금 - 3 * 3600_000 } }));
  const 쪽표 = {
    21: [정리쪽('p1', 'about:blank'), 정리쪽('p2', 'https://gemini.google.com/u/2/app/abc123', { 대화: true })],
    31: [정리쪽('q1', 'https://gemini.google.com/u/2/app/0a0a0a', { 대화: true, 단추: ['대답 생성 중지'] }), 정리쪽('q2', 'https://gemini.google.com/u/2/app/0b0b0b', { 대화: true, 단추: ['대답 생성 중지'] })],
  };
  const spaces = [
    { id: 31, name: `${바탕}~3`, ownership: 'agent' },
    { id: 1, name: 바탕, ownership: 'agentDelegatedToUser' },
    { id: 21, name: `${바탕}~2`, ownership: 'agent' },
    { id: 5, name: `${바탕}-b`, ownership: 'agent' },
    { id: 6, name: `${바탕}~2x`, ownership: 'agent' },
  ];
  const r = await 정리돌려({ spaces, 쪽표, 탭기록: 기록, space: 바탕 });
  assert.deepEqual(r.찍힘.map((x) => [x.step, x.space]), [['space-skip', 바탕], ['space-finished', `${바탕}~2`], ['space-kept', `${바탕}~3`]], '번호 차례로, 다른 줄(-b) · 꼴이 다른 이름은 건드리지 않는다');
  assert.equal(r.찍힘[0].ownership, 'agentDelegatedToUser');
  assert.deepEqual(r.부름.taskSpace, [21, 31], '사람 몫 공간은 열지 않는다(창은 누르지 않는다)');
  assert.deepEqual(r.부름.닫은공간, [21], '끝난 바꾼 공간은 창째 닫는다');
  assert.deepEqual(쪽표[31].map((p) => [p.label, p.닫힘]), [['q1', true], ['q2', false]], '바꾼 공간도 탭수명은 그 공간의 기록으로 잰다');
  assert.equal(fs.existsSync(기록.replace(/\.json$/, '~2.json')), false, '닫은 공간의 기록은 남기지 않는다');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(기록.replace(/\.json$/, '~3.json'), 'utf8')).탭), ['q2']);
  assert.equal(fs.existsSync(기록), false, '사람 몫인 원래 공간의 기록은 건드리지 않는다');
  const 홀로 = await 정리돌려({ spaces: [{ id: 1, name: 바탕, ownership: 'user' }], space: 바탕 });
  assert.deepEqual(홀로.찍힘.map((x) => x.step), ['space-skip'], '바꾼 공간이 없으면 옛 꼴 그대로 한 줄');
  const 바꾼것만 = await 정리돌려({ spaces: [{ id: 21, name: `${바탕}~2`, ownership: 'agent' }], 쪽표: { 21: [] }, space: 바탕 });
  assert.deepEqual(바꾼것만.찍힘.map((x) => [x.step, x.space]), [['space-finished', `${바탕}~2`]], '원래 공간이 없어졌으면 「공간이 없다」를 따로 찍지 않는다');
});

// 12-19 유호님 「정리해 줘」 — 해지한 Ultra 구독(yuhobuilds 1월 4일 · unmet25 1월 5일 · 77unmet 1월 9일)이 끝나는 날 0시(서울)부터
// 그 계정의 줄로 새로 보내지 않는다(tools/lib/제미나이역할.js 구독끝). 날은 SYNK_GEMINI_SUB_NOW로 정한다(구독시계).
// 가짜 차례의 줄은 a 77yuhbs · b unmet25 · c 77unmet · d synk.yuh · e unmet22
test('구독이 끝난 계정의 줄(12-19) — 끝나는 날 0시(서울)부터 새 보내기에 서지 않고(고른 줄도), 끝나기 전에 그 줄로 보낸 대화는 끝난 뒤에도 그 줄에서 읽는다', async (t) => {
  const 앞때 = process.env.SYNK_GEMINI_SUB_NOW;
  t.after(() => { if (앞때 === undefined) delete process.env.SYNK_GEMINI_SUB_NOW; else process.env.SYNK_GEMINI_SUB_NOW = 앞때; });
  const 끝난뒤 = '2027-01-10T09:00:00+09:00';
  await 여러줄시험(async (dir, 찍힘, 본) => {
    process.env.SYNK_GEMINI_SUB_NOW = 끝난뒤;
    assert.equal(await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'ended-skip' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'a,d,e']], '기본 역할 차례(c · b가 먼저)에서 끝난 c · b를 뺀다');
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account, x.줄]), [['보내기', '77yuhbs', 'gemini-a']]);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    process.env.SYNK_GEMINI_SUB_NOW = 끝난뒤;
    const 코드 = await 웹.돌리기([줄작업(dir, 1)], { _: [], 파일: [], 이름: 'ended-only', 줄: 'c,b' }, '보내기');
    assert.notEqual(코드, 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례(), [], '끝난 줄만 골랐으면 줄에 서지 않는다');
    assert.deepEqual(본.ego(), [], '보내지 않는다');
    assert.match(찍힘.join('\n'), /안 함 {2}작업1 — 고른 줄\(c,b\)을 지금 못 쓴다\(꺼짐 · 못 붙음 · b,c 구독 끝남\)/);
    assert.match(찍힘.join('\n'), /멈춤: 보낼 줄이 없다 — 고른 줄\(c,b\)이 꺼졌거나 계정 구독이 끝났다\(b,c 줄 구독 끝남 — /);
  });
  await 여러줄시험(async (dir, 찍힘, 본) => {
    const j = 줄작업(dir, 1);
    process.env.SYNK_GEMINI_SUB_NOW = '2027-01-08T09:00:00+09:00';
    process.env.FAKE_LATE = '77unmet';
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'ended-read' }, '보내기'), 1, 찍힘.join('\n'));
    delete process.env.FAKE_LATE;
    process.env.SYNK_GEMINI_SUB_NOW = 끝난뒤;
    process.env.FAKE_LANE = 'a';
    assert.equal(await 웹.돌리기([j], { _: [], 파일: [], 이름: 'ended-read' }, '보내기'), 0, 찍힘.join('\n'));
    assert.deepEqual(본.차례().map((x) => x.깃발), [['--줄', 'c,a,d,e'], ['--줄', 'c']], '1월 8일에는 unmet25(b)만 끝났고, 끝난 뒤에도 보낸 c에서 읽는다');
    assert.deepEqual(본.ego().map((x) => [x.mode, x.account]), [['보내기', '77unmet'], ['읽기', '77unmet']]);
  }, { 환경: { FAKE_LANE: 'c' } });
  assert.equal(웹.구독끝난줄({ 계정: 'yuhobuilds' }, Date.parse('2027-01-04T00:00:00+09:00')), true);
  assert.equal(웹.구독끝난줄({ 계정: 'yuhobuilds' }, Date.parse('2027-01-03T23:59:59+09:00')), false);
  assert.equal(웹.구독끝난줄({ 계정: 'unmet29' }, Date.parse('2030-01-01T00:00:00+09:00')), false, '유지 계정은 표에 없다');
  assert.equal(웹.구독끝난줄(null), false);
});

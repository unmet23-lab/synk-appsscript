'use strict';
/* agy 계정 고르기(12-01 unmet23 더함). 실제 agy는 부르지 않는다 — 읽기 함수와 계정 폴더를 시험이 준다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const 계정 = require('../tools/lib/agy계정.js');

const 몫답 = (주간, 다섯시간 = 1) => JSON.stringify({ status: 'SUCCESS', command: { data: { groups: [
  { name: 'Claude and GPT Models', buckets: [{ id: 'other-weekly', remaining_fraction: 0.01 }] },
  { name: 'Gemini Models', buckets: [{ id: 'gemini-weekly', remaining_fraction: 주간 }, { id: 'gemini-5h', remaining_fraction: 다섯시간 }] },
] } } });

function 무대(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-accounts-test-'));
  const 옛 = { ...process.env };
  const 이름들 = ['SYNK_AGY_ACCOUNTS_CACHE', 'SYNK_AGY_ACCOUNT', 'SYNK_AGY_ROLE', 'SYNK_AGY_INFLIGHT_DIR', 'SYNK_AGY_ACCOUNT_CAP', 'SYNK_AGY_SINGLE_ACCOUNT'];
  process.env.SYNK_AGY_ACCOUNTS_CACHE = path.join(뿌리, 'cache.json');
  // 동시 호출 표시는 시험 폴더에만 둔다 — 이 PC의 실제 표시(os.tmpdir()/synk-agy-inflight)를 세거나 지우지 않게
  process.env.SYNK_AGY_INFLIGHT_DIR = path.join(뿌리, 'inflight');
  for (const k of ['SYNK_AGY_ACCOUNT', 'SYNK_AGY_ROLE', 'SYNK_AGY_ACCOUNT_CAP', 'SYNK_AGY_SINGLE_ACCOUNT']) delete process.env[k];
  t.after(() => { for (const k of 이름들) { if (옛[k] === undefined) delete process.env[k]; else process.env[k] = 옛[k]; } fs.rmSync(뿌리, { recursive: true, force: true }); });
  return 뿌리;
}
const 안붐빔 = () => 0;

test('몫풀기는 Gemini 묶음의 주간·5시간만 읽고 다른 꼴은 null', () => {
  assert.deepEqual(계정.몫풀기('잡음\n' + 몫답(0.4, 0.7)), { 주간: 0.4, 다섯시간: 0.7 });
  assert.equal(계정.몫풀기('Error: not signed in'), null);
  assert.equal(계정.몫풀기(JSON.stringify({ command: { data: { groups: [] } } })), null);
});

test('계정 폴더는 로그인 파일이 있을 때만 계정이 되고, 이름은 이름표 메일의 앞부분', (t) => {
  const 뿌리 = 무대(t);
  const 들 = path.join(뿌리, 'accounts');
  const 됨 = path.join(들, 'gemini-ab12cd34'), 안됨 = path.join(들, 'gemini-zz99yy88');
  fs.mkdirSync(path.join(됨, '.gemini', 'antigravity-cli'), { recursive: true });
  fs.writeFileSync(path.join(됨, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
  fs.writeFileSync(path.join(됨, 'synk-account.json'), JSON.stringify({ email: 'unmet23@example.com' }));
  fs.mkdirSync(안됨, { recursive: true });
  fs.mkdirSync(path.join(들, 'claude-ab12cd34'), { recursive: true });
  const 목록 = 계정.계정들({ 폴더: 들 });
  assert.deepEqual(목록.map((a) => a.이름), ['기본', 'unmet23']);
  assert.deepEqual(계정.환경(목록[0]), {});
  assert.deepEqual(계정.환경(목록[1]), { AGY_CLI_FORCE_FILE_TOKEN_STORAGE: '1', USERPROFILE: 됨, HOME: 됨 });
  assert.equal(계정.설정파일(목록[1]), path.join(됨, '.gemini', 'antigravity-cli', 'settings.json'));
});

test('고르기는 역할 차례의 첫 계정을 쓰다가 그 몫이 바닥나면 다음 계정으로 넘어가고(기본 로그인은 맨 뒤), 바닥으로 읽은 계정은 10분 동안 다시 읽지 않는다(12-07)', (t) => {
  무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'unmet25', 집: 'C:/x/gemini-um25aaaa' }, { 이름: 'unmet23', 집: 'C:/x/gemini-um23aaaa' }];
  const 몫 = new Map([['기본', { 주간: 0.9, 다섯시간: 0.9 }], ['unmet23', { 주간: 0.1, 다섯시간: 0.9 }], ['unmet25', { 주간: 0.95, 다섯시간: 1 }]]);
  const 읽은것 = [];
  const 읽기 = (a) => { 읽은것.push(a.이름); return 몫.get(a.이름); };
  // 계정 폴더는 고를 때마다 로그인을 다시 확인한다(Fable 4)
  const 확인하기 = (a) => { 읽은것.push(`확인:${a.이름}`); return { 확인: true, 몫: 몫.get(a.이름) }; };
  const 지금 = 1_800_000_000_000;
  const 고름 = (더 = {}) => 계정.고르기({ 지금, 목록, 읽기, 확인하기, 기본있음: () => true, 부르는중: 안붐빔, 역할: '현지어대조', ...더 });
  // 남은 몫이 더 많은 계정이 있어도 역할 차례의 첫 계정(현지어대조 = unmet23)이 쓸 만하면 그 계정이다. 뒤 계정은 읽지도 않는다
  const 첫 = 고름();
  assert.equal(첫.이름, 'unmet23'); assert.equal(첫.까닭, '역할 현지어대조 차례');
  assert.deepEqual(읽은것, ['확인:unmet23']);
  // 쓸 만한 몫은 기억해도 고를 때마다 다시 읽는다 — 기억한 몫으로 골랐다가 부르는 중에 바닥나는 일을 줄인다(GPT agy-unmet23-k GA1)
  assert.equal(고름({ 지금: 지금 + 60_000 }).이름, 'unmet23');
  assert.deepEqual(읽은것, ['확인:unmet23', '확인:unmet23']);
  // 다시 읽었더니 unmet23의 5시간 몫이 바닥났다 → 다음 계정(로그인 확인을 거쳐서)
  몫.set('unmet23', { 주간: 0.1, 다섯시간: 0 });
  const 둘 = 고름({ 지금: 지금 + 120_000 });
  assert.equal(둘.이름, 'unmet25'); assert.match(둘.까닭, /앞 계정 몫 바닥 — 다음 계정/);
  assert.deepEqual(읽은것.slice(2), ['확인:unmet23', '확인:unmet25']);
  // 바닥으로 읽은 unmet23은 10분 동안 확인하지 않고 건너뛴다
  assert.equal(고름({ 지금: 지금 + 120_005 }).이름, 'unmet25');
  assert.deepEqual(읽은것.slice(4), ['확인:unmet25']);
  // 10분이 지나면 다시 읽는다 — 돌아왔으면 차례의 첫 계정으로
  몫.set('unmet23', { 주간: 0.9, 다섯시간: 1 });
  assert.equal(고름({ 지금: 지금 + 120_000 + 11 * 60_000 }).이름, 'unmet23');
  // 실패한 호출이 기억을 지우면 다음 고르기가 바로 다시 읽는다
  몫.set('unmet23', { 주간: 0.1, 다섯시간: 0 });
  assert.equal(고름({ 지금: 지금 + 120_000 + 11 * 60_000 + 10 }).이름, 'unmet25');
  몫.set('unmet23', { 주간: 0.9, 다섯시간: 1 });
  계정.기억지우기(목록[2]);
  assert.equal(고름({ 지금: 지금 + 120_000 + 11 * 60_000 + 20 }).이름, 'unmet23');
  // 계정 폴더가 모두 바닥이면 기본 로그인(맨 뒤)
  몫.set('unmet23', { 주간: 0, 다섯시간: 0 }); 몫.set('unmet25', { 주간: 0, 다섯시간: 0 });
  계정.기억지우기(목록[1]); 계정.기억지우기(목록[2]);
  const 기본 = 고름({ 지금: 지금 + 120_000 + 11 * 60_000 + 30 });
  assert.equal(기본.이름, '기본'); assert.equal(기본.집, null);
  // 폴더 계정의 로그인 확인이 실패하면 그 실패를 기억해 같은 10분 안에 다시 띄우지 않는다(Fable 8)
  계정.기억지우기(목록[1]); 계정.기억지우기(목록[2]);
  let 확인수 = 0;
  const 실패확인 = () => { 확인수 += 1; return { 확인: false, 몫: null }; };
  assert.equal(고름({ 지금: 지금 + 11 * 60_000 + 40 + 120_000, 확인하기: 실패확인 }).이름, '기본');
  assert.equal(고름({ 지금: 지금 + 11 * 60_000 + 50 + 120_000, 확인하기: 실패확인 }).이름, '기본');
  assert.equal(확인수, 2, '두 폴더를 한 번씩만 확인했다');
  // 기본 로그인이 없으면 기본 계정을 돌려주지 않고 멈춘다(Fable 3)
  assert.throws(() => 고름({ 지금: 지금 + 11 * 60_000 + 60 + 120_000, 확인하기: 실패확인, 기본있음: () => false }), /기본 로그인이 없다/);
  assert.throws(() => 계정.고르기({ 목록: [목록[0]], 기본있음: () => false }), /기본 로그인이 없다/);
});

test('역할마다 처음 쓰는 계정 폴더가 다르고 기본 로그인은 맨 뒤다 — 역할은 인자 · SYNK_AGY_ROLE · 기본 순, 모르는 역할은 멈춘다(12-07)', (t) => {
  무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, ...['77yuhbs', 'unmet23', 'unmet25', 'yuhobuilds', 'family1'].map((n, i) => ({ 이름: n, 집: `C:/x/gemini-r${i}aaaaaa` }))];
  const 쓸만 = { 주간: 0.9, 다섯시간: 0.9 };
  const 고름 = (더 = {}) => 계정.고르기({ 목록, 읽기: () => 쓸만, 확인하기: () => ({ 확인: true, 몫: 쓸만 }), 기본있음: () => true, 부르는중: 안붐빔, ...더 });
  assert.equal(고름({ 역할: '맹검' }).이름, '77yuhbs');
  assert.equal(고름({ 역할: '카본검수' }).이름, 'unmet25');
  assert.equal(고름({ 역할: '현지어대조' }).이름, 'unmet23');
  assert.equal(고름({ 역할: '기본' }).이름, 'yuhobuilds');
  assert.equal(고름().이름, 'yuhobuilds', '역할이 없으면 기본 차례');
  process.env.SYNK_AGY_ROLE = '현지어대조';
  assert.equal(고름().이름, 'unmet23', '부르는 쪽이 물려준 역할');
  assert.equal(고름({ 역할: '카본검수' }).이름, 'unmet25', '인자가 환경보다 앞선다');
  assert.throws(() => 고름({ 역할: '카본' }), /모르는 Gemini 역할 「카본」/);
  // 이 요청에서 막힌 계정(제외)은 빼고 본다 — 표의 계정이 모두 빠지면 표에 없는 폴더, 그다음 기본 로그인
  const 표계정 = ['77yuhbs', 'unmet23', 'unmet25', 'yuhobuilds'].map((n) => 목록.find((a) => a.이름 === n));
  assert.equal(고름({ 역할: '맹검', 제외: [표계정[0]] }).이름, 'yuhobuilds');
  assert.equal(고름({ 역할: '맹검', 제외: 표계정 }).이름, 'family1');
  assert.equal(고름({ 역할: '맹검', 제외: [...표계정.map((a) => a.집), 목록[5].집] }).이름, '기본', '칸 이름(경로)으로 줘도 뺀다');
});

test('쉬게 한 계정은 쉼이 끝날 때까지 뒤로 밀리고, 모두 쉬면 차례가 앞선 계정을 그대로 쓴다 — 더 짧은 쉼으로 줄이지 않는다(12-07)', (t) => {
  무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'unmet25', 집: 'C:/x/gemini-um25aaaa' }, { 이름: 'yuhobuilds', 집: 'C:/x/gemini-yhbaaaaa' }];
  const 쓸만 = { 주간: 0.9, 다섯시간: 0.9 };
  const 확인한 = [];
  const 확인하기 = (a) => { 확인한.push(a.이름); return { 확인: true, 몫: 쓸만 }; };
  const 지금 = 1_800_000_000_000;
  const 고름 = (때) => 계정.고르기({ 지금: 때, 목록, 읽기: () => 쓸만, 확인하기, 기본있음: () => true, 부르는중: 안붐빔, 역할: '카본검수' });
  assert.equal(고름(지금).이름, 'unmet25');
  const 쉼 = 계정.쉬게(목록[1], '서버오류', 'agy 상태 ERROR: 503 UNAVAILABLE (who@example.com)', 지금);
  assert.equal(쉼.까지, 지금 + 30 * 60_000); assert.equal(쉼.꼴, '서버오류');
  assert.doesNotMatch(쉼.까닭, /@/, '까닭 글의 메일 주소는 가린다');
  assert.equal(계정.쉬게(목록[1], '한도', '', 지금).까지, 지금 + 180 * 60_000);
  assert.equal(계정.쉬게(목록[1], '서버오류', '', 지금).까지, 지금 + 180 * 60_000, '더 긴 쉼을 줄이지 않는다');
  assert.ok(계정.쉬는중(목록[1], 지금 + 60_000));
  확인한.length = 0;
  const 둘 = 고름(지금 + 60_000);
  assert.equal(둘.이름, 'yuhobuilds'); assert.match(둘.까닭, /앞 계정 쉼 · 붐빔 — 다음 계정/);
  assert.deepEqual(확인한, ['yuhobuilds'], '쉬는 계정은 확인하지도 않는다');
  // 모두 쉬는 중 → 차례가 앞선 unmet25를 그대로 쓰고 「쉬던」을 표시한다(성공하면 부르는 쪽이 쉼을 푼다)
  계정.쉬게(목록[2], '서버오류', '', 지금); 계정.쉬게(목록[0], '서버오류', '', 지금);
  const 셋 = 고름(지금 + 120_000);
  assert.equal(셋.이름, 'unmet25'); assert.equal(셋.쉬던, true); assert.match(셋.까닭, /쉬거나 붐비는 계정밖에 없어 그대로\(한도로 쉬는 중\)/);
  // 쉼이 끝나면 다시 차례대로
  const 넷 = 고름(지금 + 181 * 60_000);
  assert.equal(넷.이름, 'unmet25'); assert.equal(넷.까닭, '역할 카본검수 차례'); assert.equal(넷.쉬던, undefined);
  assert.equal(계정.쉼풀기(목록[2]), true); assert.equal(계정.쉼풀기(목록[2]), false);
  assert.throws(() => 계정.쉬게(목록[1], '빈답'), /모르는 쉼 꼴 「빈답」/);
});

test('이 PC에서 한 계정을 동시 상한만큼 부르고 있으면 다음 계정을 먼저 쓰고, 끝난 표시 · 죽은 프로세스의 표시 · 2시간 넘은 표시는 세지 않는다(12-07)', (t) => {
  무대(t);
  const a = { 이름: 'unmet25', 집: 'C:/x/gemini-um25aaaa' };
  const 기본 = { 이름: '기본', 집: null };
  assert.equal(계정.부르는중수(a), 0);
  const 놓기들 = [계정.부르기시작(a), 계정.부르기시작(a), 계정.부르기시작(기본)];
  assert.equal(계정.부르는중수(a), 2);
  assert.equal(계정.부르는중수(기본), 1);
  놓기들[0](); 놓기들[0]();
  assert.equal(계정.부르는중수(a), 1, '한 번만 지운다');
  // 죽은 프로세스가 남긴 표시는 세지 않고 지운다
  계정.부르기시작(a, { pid: 2_000_000_000 });
  assert.equal(계정.부르는중수(a), 1);
  assert.equal(fs.readdirSync(process.env.SYNK_AGY_INFLIGHT_DIR).length, 2);
  // 2시간 넘은 표시도 세지 않는다(강제 종료 뒤 같은 번호를 받은 다른 프로세스)
  const 옛때 = new Date(Date.now() - 3 * 60 * 60_000);
  for (const n of fs.readdirSync(process.env.SYNK_AGY_INFLIGHT_DIR)) fs.utimesSync(path.join(process.env.SYNK_AGY_INFLIGHT_DIR, n), 옛때, 옛때);
  assert.equal(계정.부르는중수(a), 0);
  assert.equal(계정.부르는중수(기본), 0);
  놓기들[1](); 놓기들[2]();
  // 고르기: 상한에 찬 계정은 뒤로 밀고, 모두 차면 차례가 앞선 계정을 그대로
  process.env.SYNK_AGY_ACCOUNT_CAP = '2';
  const 목록 = [기본, a, { 이름: 'yuhobuilds', 집: 'C:/x/gemini-yhbaaaaa' }];
  const 쓸만 = { 주간: 0.9, 다섯시간: 0.9 };
  const 수 = new Map([['unmet25', 2]]);
  const 고름 = () => 계정.고르기({ 목록, 읽기: () => 쓸만, 확인하기: () => ({ 확인: true, 몫: 쓸만 }), 기본있음: () => true, 부르는중: (x) => 수.get(x.이름) || 0, 역할: '카본검수' });
  assert.equal(고름().이름, 'yuhobuilds');
  수.set('yuhobuilds', 2); 수.set('기본', 5);
  const 다참 = 고름();
  assert.equal(다참.이름, 'unmet25'); assert.match(다참.까닭, /이 PC에서 2개 부르는 중/); assert.equal(다참.쉬던, undefined);
  process.env.SYNK_AGY_ACCOUNT_CAP = 'x';
  assert.equal(계정.동시상한(), 3, '잘못된 값이면 기본 3');
});

test('고르기는 그 사이 다른 프로세스가 적은 쉼을 덮지 않고, 쉬게도 다른 계정의 몫 기억을 덮지 않는다(12-07)', (t) => {
  무대(t);
  const 지금 = 1_800_000_000_000;
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'unmet25', 집: 'C:/x/gemini-um25aaaa' }, { 이름: 'yuhobuilds', 집: 'C:/x/gemini-yhbaaaaa' }];
  const 확인하기 = (a) => { if (a.이름 === 'unmet25') 계정.쉬게(목록[2], '한도', '다른 프로세스', 지금); return { 확인: true, 몫: { 주간: 0.5, 다섯시간: 0.5 } }; };
  assert.equal(계정.고르기({ 지금, 목록, 읽기: () => null, 확인하기, 기본있음: () => true, 부르는중: 안붐빔, 역할: '카본검수' }).이름, 'unmet25');
  const 기억 = JSON.parse(fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8'));
  assert.equal(기억.쉼['C:/x/gemini-yhbaaaaa'].꼴, '한도');
  assert.deepEqual(기억.몫['C:/x/gemini-um25aaaa'].값, { 주간: 0.5, 다섯시간: 0.5 });
  // 옛 꼴의 기억 파일(몫만)도 읽는다
  fs.writeFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, JSON.stringify({ 몫: { 기본: { 때: 지금, 값: { 주간: 0, 다섯시간: 0 } } } }));
  계정.쉬게(목록[1], '설정', '', 지금);
  const 다시 = JSON.parse(fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8'));
  assert.deepEqual(다시.몫.기본.값, { 주간: 0, 다섯시간: 0 });
  assert.equal(다시.쉼['C:/x/gemini-um25aaaa'].꼴, '설정');
});

test('SYNK_AGY_ACCOUNT로 계정을 지정하고, 없는 계정이면 멈춘다', (t) => {
  무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'unmet23', 메일: 'unmet23@example.com', 집: 'C:/x/gemini-ab12cd34' }];
  const 읽은것 = [];
  const 읽기 = () => { throw new Error('지정은 몫 고르기를 하지 않는다'); };
  const 확인하기 = (a) => { 읽은것.push(a.이름); return { 확인: true, 몫: { 주간: 0.9, 다섯시간: 0.9 } }; };
  // 계정 폴더를 지정하면 요청 전에 그 폴더의 로그인을 한 번 확인한다(GPT 다시 GA5)
  process.env.SYNK_AGY_ACCOUNT = 'unmet23@example.com';
  assert.equal(계정.고르기({ 목록, 읽기, 확인하기, 기본있음: () => true }).이름, 'unmet23');
  assert.deepEqual(읽은것, ['unmet23']);
  // 로그인이 맞지 않으면 멈춘다 — 다른 계정으로 요청이 가지 않게
  assert.throws(() => 계정.고르기({ 목록, 읽기, 확인하기: () => ({ 확인: false, 몫: null }) }), /확인하지 못했다/);
  // 로그인은 맞는데 몫 꼴을 못 읽었으면 그대로 쓴다(GPT 3차 GA3)
  const 고름 = 계정.고르기({ 목록, 읽기, 확인하기: () => ({ 확인: true, 몫: null }) });
  assert.equal(고름.이름, 'unmet23'); assert.equal(고름.몫, null);
  // 기본 계정 지정은 확인하지 않는다
  process.env.SYNK_AGY_ACCOUNT = '기본';
  assert.equal(계정.고르기({ 목록, 읽기, 확인하기, 기본있음: () => true }).집, null);
  assert.deepEqual(읽은것, ['unmet23']);
  process.env.SYNK_AGY_ACCOUNT = 'nobody';
  assert.throws(() => 계정.고르기({ 목록, 읽기, 확인하기, 기본있음: () => true }), /없다/);
});

test('이름표 없는 계정 폴더는 폴더 이름으로 지정하고, 처음 읽힌 로그인 메일을 이름표로 적는다(GPT 3차 GA2)', (t) => {
  const 뿌리 = 무대(t);
  const 들 = path.join(뿌리, 'accounts'), 집 = path.join(들, 'gemini-ab12cd34');
  fs.mkdirSync(path.join(집, '.gemini', 'antigravity-cli'), { recursive: true });
  fs.writeFileSync(path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
  const 목록 = 계정.계정들({ 폴더: 들 });
  assert.deepEqual(목록.map((a) => a.이름), ['기본', 'gemini-ab12cd34']);
  const 답 = JSON.stringify({ command: { data: { groups: [{ name: 'Gemini Models', buckets: [{ id: 'gemini-weekly', remaining_fraction: 0.4 }] }] } } });
  const 실행 = (_f, a) => { const i = a.indexOf('--log-file'); if (i >= 0) fs.writeFileSync(a[i + 1], 'OAuth: authenticated successfully as New@Example.com\n'); return { status: 0, stdout: 답, stderr: '' }; };
  const r = 계정.읽어보기(목록[1], { 실행 });
  assert.equal(r.확인, true); assert.deepEqual(r.몫, { 주간: 0.4, 다섯시간: null });
  assert.equal(JSON.parse(fs.readFileSync(path.join(집, 'synk-account.json'), 'utf8')).email, 'new@example.com');
  // 그다음부터는 그 메일과 대조한다
  const 다시 = 계정.계정들({ 폴더: 들 });
  assert.equal(다시[1].메일, 'new@example.com');
  const 다른 = (_f, a) => { const i = a.indexOf('--log-file'); if (i >= 0) fs.writeFileSync(a[i + 1], 'OAuth: authenticated successfully as other@example.com\n'); return { status: 0, stdout: 답, stderr: '' }; };
  assert.equal(계정.읽어보기(다시[1], { 실행: 다른 }).확인, false);
});

test('옛 agy(--log-file 모름)로는 계정 폴더의 로그인을 확인하지 않는다 — 폴더 공용 기록은 다른 프로세스 것일 수 있다(GPT agy-unmet23-f GA7)', (t) => {
  const 뿌리 = 무대(t);
  const 집 = path.join(뿌리, 'gemini-ab12cd34'), 기록폴더 = path.join(집, '.gemini', 'antigravity-cli', 'log');
  fs.mkdirSync(기록폴더, { recursive: true });
  fs.writeFileSync(path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
  const 답 = JSON.stringify({ command: { data: { groups: [{ name: 'Gemini Models', buckets: [{ id: 'gemini-weekly', remaining_fraction: 0.6 }] }] } } });
  const 폴더계정 = { 이름: 'unmet23', 메일: 'unmet23@example.com', 집 };
  const 부름 = [];
  const 옛 = (_f, a) => {
    부름.push(a.includes('--log-file'));
    if (a.includes('--log-file')) return { status: 1, stdout: '', stderr: 'Error: unknown flag: --log-file' };
    fs.writeFileSync(path.join(기록폴더, `cli-${Date.now()}.log`), 'OAuth: authenticated successfully as unmet23@example.com\n');
    return { status: 0, stdout: 답, stderr: '' };
  };
  assert.equal(계정.읽어보기(폴더계정, { 실행: 옛 }).확인, false);
  assert.deepEqual(부름, [true]);
});

test('설정 검사는 실제로 도는 홈의 settings.json이다 — 계정 폴더면 SYNK_AGY_SETTINGS를 보지 않는다(GPT GA2)', (t) => {
  무대(t);
  const 옛 = process.env.SYNK_AGY_SETTINGS;
  process.env.SYNK_AGY_SETTINGS = 'C:/x/default-settings.json';
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_AGY_SETTINGS; else process.env.SYNK_AGY_SETTINGS = 옛; });
  assert.equal(계정.설정파일({ 이름: '기본', 집: null }), 'C:/x/default-settings.json');
  assert.equal(계정.설정파일({ 이름: 'unmet23', 집: 'C:/x/gemini-ab12cd34' }), path.join('C:/x/gemini-ab12cd34', '.gemini', 'antigravity-cli', 'settings.json'));
});

test('앞부분만 같은 계정이 둘이면 앞부분 지정은 멈추고, 전체 메일 지정은 그 계정이다(GPT GA6)', (t) => {
  무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'sam', 메일: 'sam@example.com', 집: 'C:/x/gemini-aa11bb22' }, { 이름: 'sam', 메일: 'sam@company.com', 집: 'C:/x/gemini-cc33dd44' }];
  const 확인하기 = () => ({ 확인: true, 몫: { 주간: 0.5, 다섯시간: 0.5 } });
  process.env.SYNK_AGY_ACCOUNT = 'sam';
  assert.throws(() => 계정.고르기({ 목록, 확인하기 }), /2개/);
  process.env.SYNK_AGY_ACCOUNT = 'sam@company.com';
  assert.equal(계정.고르기({ 목록, 확인하기 }).집, 'C:/x/gemini-cc33dd44');
});

test('실제 로그인 메일이 이름표와 다르면 그 계정을 쓰지 않는다(GPT GA5)', (t) => {
  const 뿌리 = 무대(t);
  const 기록 = path.join(뿌리, 'agy.log');
  fs.writeFileSync(기록, 'I1201 server_oauth.go:229] OAuth: authenticated successfully as Other@Example.com\n');
  assert.equal(계정.로그계정(기록), 'other@example.com');
  assert.equal(계정.로그계정(path.join(뿌리, '없음.log')), null);
  const 폴더계정 = { 이름: 'unmet23', 메일: 'unmet23@example.com', 집: 'C:/x/gemini-ab12cd34' };
  assert.equal(계정.계정맞음(폴더계정, 'other@example.com'), false);
  assert.equal(계정.계정맞음(폴더계정, 'unmet23@example.com'), true);
  // 로그인 메일을 못 읽었거나 이름표가 없는 폴더는 쓰지 않는다(GPT 다시 GA5)
  assert.equal(계정.계정맞음(폴더계정, null), false);
  assert.equal(계정.계정맞음({ 이름: 'x', 메일: null, 집: 'C:/x/gemini-ab12cd34' }, 'unmet23@example.com'), false);
  assert.equal(계정.계정맞음({ 이름: '기본', 집: null }, 'other@example.com'), true);
});

test('몫읽기는 계정 폴더의 실제 로그인이 이름표와 다르면 null이고, 옛 agy면 기본 계정만 다시 읽는다(GPT 다시 GA1 · GA5)', (t) => {
  const 뿌리 = 무대(t);
  const 답 = JSON.stringify({ command: { data: { groups: [{ name: 'Gemini Models', buckets: [{ id: 'gemini-weekly', remaining_fraction: 0.7 }, { id: 'gemini-5h', remaining_fraction: 0.6 }] }] } } });
  const 집 = path.join(뿌리, 'gemini-ab12cd34');
  fs.mkdirSync(path.join(집, '.gemini', 'antigravity-cli'), { recursive: true });
  fs.writeFileSync(path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
  const 폴더계정 = { 이름: 'unmet23', 메일: 'unmet23@example.com', 집 };
  // 로그인 파일이 없는 폴더는 agy를 띄우지 않는다
  let 띄움 = false;
  assert.equal(계정.몫읽기({ 이름: 'x', 메일: 'x@example.com', 집: path.join(뿌리, 'gemini-zz99yy88') }, { 실행: () => { 띄움 = true; return { status: 0, stdout: 답 }; } }), null);
  assert.equal(띄움, false);
  const 로그쓰는 = (메일) => (_f, a) => { const i = a.indexOf('--log-file'); if (i >= 0 && 메일) fs.writeFileSync(a[i + 1], `OAuth: authenticated successfully as ${메일}\n`); return { status: 0, stdout: 답, stderr: '' }; };
  assert.deepEqual(계정.몫읽기(폴더계정, { 실행: 로그쓰는('unmet23@example.com') }), { 주간: 0.7, 다섯시간: 0.6 });
  assert.equal(계정.몫읽기(폴더계정, { 실행: 로그쓰는('someone@example.com') }), null);
  assert.equal(계정.몫읽기(폴더계정, { 실행: 로그쓰는(null) }), null);
  // 옛 agy: --log-file을 거절하면 기본 계정은 그 인자 없이 다시 읽고, 계정 폴더는 쓰지 않는다
  const 부름 = [];
  const 옛 = (_f, a) => { 부름.push(a.includes('--log-file')); return a.includes('--log-file') ? { status: 1, stdout: '', stderr: 'Error: unknown flag: --log-file' } : { status: 0, stdout: 답, stderr: '' }; };
  assert.deepEqual(계정.몫읽기({ 이름: '기본', 집: null }, { 실행: 옛, 키링: () => true }), { 주간: 0.7, 다섯시간: 0.6 });
  assert.deepEqual(부름, [true, false]);
  assert.equal(계정.몫읽기(폴더계정, { 실행: 옛 }), null);
});

test('기본 계정 몫을 잠깐 못 읽으면 바닥이 아니라 기본 그대로 쓰고, 기억하지 않아 다음에 다시 읽는다(GPT GA11 · Fable 7)', (t) => {
  무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'unmet23', 집: 'C:/x/gemini-ab12cd34' }];
  let 읽은수 = 0;
  const 읽기 = () => { 읽은수 += 1; return 읽은수 === 1 ? null : { 주간: 0.8, 다섯시간: 0.8 }; };
  // 계정 폴더는 바닥이라(10분 기억) 기본 로그인까지 내려온다(12-07부터 기본 로그인이 맨 뒤) — 둘째 고르기는 폴더를 다시 확인하지 않는다
  let 확인수 = 0;
  const 확인하기 = () => { 확인수 += 1; return { 확인: true, 몫: { 주간: 0, 다섯시간: 0 } }; };
  const 지금 = 1_800_000_000_000;
  const 첫 = 계정.고르기({ 지금, 목록, 읽기, 확인하기, 기본있음: () => true, 부르는중: 안붐빔 });
  assert.equal(첫.이름, '기본'); assert.match(첫.까닭, /못 읽음/);
  assert.equal(계정.고르기({ 지금: 지금 + 1000, 목록, 읽기, 확인하기, 기본있음: () => true, 부르는중: 안붐빔 }).이름, '기본');
  assert.equal(읽은수, 2);
  assert.equal(확인수, 1);
});

test('몫 조회는 비밀 환경을 agy에 넘기지 않는다(GPT GA1)', () => {
  const 걸러짐 = 계정.안전환경({ GEMINI_API_KEY: 'x', OPENAI_API_KEY: 'y', PATH: 'p' });
  assert.deepEqual(걸러짐, { PATH: 'p' });
  // 부모 환경에 가짜 비밀값을 넣고 몫읽기가 실제로 걸러 넘기는지 본다(GPT 다시 GA4)
  const 이름들 = ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GOOGLE_API_KEY'];
  const 옛 = Object.fromEntries(이름들.map((k) => [k, process.env[k]]));
  for (const k of 이름들) process.env[k] = 'fake-secret';
  try {
    let 받은환경 = null;
    계정.몫읽기({ 이름: '기본', 집: null }, { bin: 'agy', 키링: () => true, 실행: (_f, _a, o) => { 받은환경 = o.env; return { status: 1, stdout: '', stderr: '' }; } });
    for (const k of 이름들) assert.equal(k in 받은환경, false);
    assert.ok('PATH' in 받은환경 || 'Path' in 받은환경);
  } finally { for (const k of 이름들) { if (옛[k] === undefined) delete process.env[k]; else process.env[k] = 옛[k]; } }
});

test('기본 계정의 Windows 자격 증명 항목이 없으면 agy를 띄우지 않는다(GPT GA9)', () => {
  const 없음 = (cmd) => ({ status: 1, stdout: '* NONE *' });
  assert.equal(계정.키링로그인있음({ 실행: 없음, 플랫폼: 'win32' }), false);
  // 12-01 이 PC의 실제 출력 꼴: 머리줄에도 이름이 나오지만 「대상:」 줄이 있을 때만 있다고 본다
  assert.equal(계정.키링로그인있음({ 실행: () => ({ status: 0, stdout: '\r\ngemini:antigravity에 대해 현재 저장된 자격 증명:\r\n\r\n    대상: gemini:antigravity\n    유형: 일반 \r\n' }), 플랫폼: 'win32' }), true);
  assert.equal(계정.키링로그인있음({ 실행: () => ({ status: 0, stdout: '\r\ngemini:antigravity에 대해 현재 저장된 자격 증명:\r\n\r\n* NONE *\r\n' }), 플랫폼: 'win32' }), false);
  assert.equal(계정.키링로그인있음({ 실행: () => ({ status: 0, stdout: '  Target: LegacyGeneric:target=gemini:antigravity\n' }), 플랫폼: 'win32' }), true);
  assert.equal(계정.키링로그인있음({ 실행: 없음, 플랫폼: 'linux' }), true);
  const 옛 = process.env.SYNK_AGY_BIN; delete process.env.SYNK_AGY_BIN;
  try {
    let 띄움 = false;
    assert.equal(계정.몫읽기({ 이름: '기본', 집: null }, { 실행: () => { 띄움 = true; return { status: 0, stdout: '' }; }, 키링: () => false }), null);
    assert.equal(띄움, false);
    // 실제 실행 파일을 SYNK_AGY_BIN으로 줘도 확인을 건너뛰지 않는다 — 건너뛰는 것은 가짜 agy(.js)뿐이다(GPT 다시 GA7)
    process.env.SYNK_AGY_BIN = 'C:/tools/agy.exe';
    assert.equal(계정.몫읽기({ 이름: '기본', 집: null }, { 실행: () => { 띄움 = true; return { status: 0, stdout: '' }; }, 키링: () => false }), null);
    assert.equal(띄움, false);
  } finally { if (옛 !== undefined) process.env.SYNK_AGY_BIN = 옛; else delete process.env.SYNK_AGY_BIN; }
  // Linux는 홈의 파일 로그인을 본다
  assert.equal(계정.기본로그인있음({ 플랫폼: 'linux', 집: 'C:/없는/홈' }), false);
  // macOS는 키체인 항목을 값 없이 찾는다(GPT 3차 GA5)
  let 물음 = null;
  assert.equal(계정.기본로그인있음({ 플랫폼: 'darwin', 실행: (f, a) => { 물음 = [f, ...a]; return { status: 44 }; } }), false);
  assert.deepEqual(물음, ['security', 'find-generic-password', '-s', 'gemini', '-a', 'antigravity']);
  assert.equal(계정.기본로그인있음({ 플랫폼: 'darwin', 실행: () => ({ status: 0 }) }), true);
  assert.equal(계정.기본로그인있음({ 플랫폼: 'freebsd', 실행: () => ({ status: 0 }) }), false);
});

test('깨진 이름표가 있는 폴더는 쓰지 않고 덮어 쓰지도 않는다(Fable 6)', (t) => {
  const 뿌리 = 무대(t);
  const 들 = path.join(뿌리, 'accounts'), 집 = path.join(들, 'gemini-ab12cd34');
  fs.mkdirSync(path.join(집, '.gemini', 'antigravity-cli'), { recursive: true });
  fs.writeFileSync(path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
  fs.writeFileSync(path.join(집, 'synk-account.json'), '{not json');
  assert.deepEqual(계정.계정들({ 폴더: 들 }).map((a) => a.이름), ['기본']);
  fs.writeFileSync(path.join(집, 'synk-account.json'), JSON.stringify({ email: 'not-a-mail' }));
  assert.deepEqual(계정.계정들({ 폴더: 들 }).map((a) => a.이름), ['기본']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(집, 'synk-account.json'), 'utf8')).email, 'not-a-mail');
});

test('Windows 환경 이름은 대소문자를 가리지 않아 섞인 대소문자의 비밀값도 걷는다(GPT agy-unmet23-e GA2)', () => {
  assert.deepEqual(계정.안전환경({ Gemini_Api_Key: 'x', openai_api_key: 'y', Path: 'p' }), { Path: 'p' });
});

test('이름표를 쓰는 사이 다른 실행이 다른 메일을 먼저 적었으면 그 계정으로 쓰지 않는다(GPT agy-unmet23-e GA5 · f GA3)', (t) => {
  const 뿌리 = 무대(t);
  const 집 = path.join(뿌리, 'accounts', 'gemini-ra11ce22');
  fs.mkdirSync(path.join(집, '.gemini', 'antigravity-cli'), { recursive: true });
  fs.writeFileSync(path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
  const 실행 = (_f, a) => { fs.writeFileSync(a[a.indexOf('--log-file') + 1], 'authenticated successfully as a@example.com\n'); return { status: 0, stdout: 몫답(0.5), stderr: '' }; };
  // 이름표가 없음을 본 뒤 쓰기 직전에 다른 실행이 b를 먼저 적는다 — 이 실행의 쓰기는 실패한다
  const 폴더규칙 = require('../desktop/src/agy-file-login.cjs'), 진짜 = 폴더규칙.writeTagOnce;
  let 쓰려함 = 0;
  폴더규칙.writeTagOnce = (dir, email) => { 쓰려함 += 1; fs.writeFileSync(path.join(dir, 'synk-account.json'), JSON.stringify({ email: 'b@example.com' })); return 진짜(dir, email); };
  t.after(() => { 폴더규칙.writeTagOnce = 진짜; });
  const a = { 이름: 'gemini-ra11ce22', 폴더이름: 'gemini-ra11ce22', 메일: null, 집 };
  assert.equal(계정.읽어보기(a, { bin: 'agy', 실행 }).확인, false);
  assert.equal(쓰려함, 1);
  assert.equal(a.메일, 'b@example.com');
});

test('고르기는 다른 프로세스가 그 사이 적은 바닥 기록을 덮지 않는다(GPT agy-unmet23-e GA11)', (t) => {
  무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'unmet23', 집: 'C:/x/gemini-ab12cd34' }];
  const 지금 = 1_800_000_000_000;
  // 다른 고르기가 그 사이 unmet23을 바닥으로 읽어 적었다
  const 읽기 = () => { fs.writeFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, JSON.stringify({ 몫: { 'C:/x/gemini-ab12cd34': { 때: 지금 + 5_000, 값: { 주간: 0, 다섯시간: 0 } } } })); return { 주간: 0.5, 다섯시간: 0.5 }; };
  assert.equal(계정.고르기({ 지금, 목록, 읽기, 확인하기: () => ({ 확인: true, 몫: null }), 기본있음: () => true }).이름, '기본');
  const 기억 = JSON.parse(fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8'));
  assert.deepEqual(기억.몫['C:/x/gemini-ab12cd34'].값, { 주간: 0, 다섯시간: 0 });
  assert.ok(기억.몫['기본']);
});

test('계정 폴더를 고르면 그때의 로그인 파일 모습을 적고, 다시 로그인하면 모습이 달라진다(GPT agy-unmet23-e GA3)', (t) => {
  const 뿌리 = 무대(t);
  const 집 = path.join(뿌리, 'accounts', 'gemini-to11ke22'), 토큰 = path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token');
  fs.mkdirSync(path.dirname(토큰), { recursive: true });
  fs.writeFileSync(토큰, 'x');
  const a = { 이름: 'unmet23', 폴더이름: 'gemini-to11ke22', 메일: 'unmet23@example.com', 집 };
  process.env.SYNK_AGY_ACCOUNT = 'unmet23@example.com';
  const 고름 = 계정.고르기({ 목록: [{ 이름: '기본', 집: null }, a], 읽기: () => null, 확인하기: () => ({ 확인: true, 몫: null }) });
  assert.equal(고름.확인토큰, 계정.토큰표(a));
  fs.writeFileSync(토큰, 'longer-token');
  assert.notEqual(계정.토큰표(a), 고름.확인토큰);
});

// 12-07에 「같은 호출을 다른 계정으로 다시 보내지 않는다」를 유호님 말씀으로 바꿨다 — 넘김은 넘길까닭이 가른 계정 탓 막힘에만 하고(제미나이구독호출.test.js),
// 실패를 몫 바닥으로 적거나 오류에 표시를 덧붙이는 옛 길(GPT agy-unmet23-e GA8 ~ k GA3)은 여전히 없다.
test('막힘은 몫 바닥으로 적지 않고 오류에 표시를 덧붙이지 않는다 — 넘김은 쉼(쉬게)으로만 한다(GPT agy-unmet23-e GA8 ~ k GA3 · 12-07)', () => {
  const 호출 = require('../tools/lib/제미나이구독호출.js');
  const 계정모듈 = require('../tools/lib/agy계정.js');
  for (const 이름 of ['몫바닥', '부르고적기']) assert.equal(호출[이름], undefined);
  assert.equal(계정모듈.바닥적기, undefined);
  // 실패 상태는 그대로 오류다 — 따로 붙는 표시가 없다
  let 잡음 = null;
  try { 호출.기록만들기({ init: { model: 'gemini-4-carbon-high' }, result: { status: 'ERROR', error: 'quota' } }, { model: 'gemini-4-carbon', thinking: 'high', selectedModel: 'gemini-4-carbon-high' }); } catch (e) { 잡음 = e; }
  assert.match(잡음.message, /^agy 상태 ERROR: quota$/);
  assert.deepEqual(Object.keys(잡음), []);
});

test('실제 agy 경로를 SYNK_AGY_BIN에 줘도 시험 길(기본 고정)로 빠지지 않는다(GPT agy-unmet23-e GA1 · f GA4)', (t) => {
  무대(t);
  const 호출 = require('../tools/lib/제미나이구독호출.js');
  const 옛 = { bin: process.env.SYNK_AGY_BIN, dir: process.env.SYNK_AGY_ACCOUNTS_DIR };
  t.after(() => { for (const [k, v] of [['SYNK_AGY_BIN', 옛.bin], ['SYNK_AGY_ACCOUNTS_DIR', 옛.dir]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  delete process.env.SYNK_AGY_ACCOUNTS_DIR; delete process.env.SYNK_AGY_ACCOUNT;
  // 계정을 지정하지 않고 실제 실행 파일 경로만 줘도 고르기를 거친다
  process.env.SYNK_AGY_BIN = 'C:/tools/agy.exe';
  assert.equal(호출.계정고르기(() => ({ 이름: '고름', 집: null, 까닭: '고르기' })).까닭, '고르기');
  process.env.SYNK_AGY_BIN = 'C:/x/fake-agy.js';
  assert.equal(호출.계정고르기(() => ({ 이름: '고름', 집: null, 까닭: '고르기' })).까닭, '시험');
});

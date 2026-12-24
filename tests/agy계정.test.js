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
  // 기본 로그인이 없으면 기본 계정을 돌려주지 않고 멈춘다(Fable 3). 계정 폴더를 모두 못 쓴 끝이면 그 사정도 함께 말한다(12-16)
  assert.throws(() => 고름({ 지금: 지금 + 11 * 60_000 + 60 + 120_000, 확인하기: 실패확인, 기본있음: () => false }),
    /: agy 계정 폴더 2개를 지금 쓸 수 없고\(로그인 확인 실패 2\) 이 PC의 agy 기본 로그인도 없다/);
  assert.throws(() => 계정.고르기({ 목록: [목록[0]], 기본있음: () => false }), /: 이 PC의 agy 기본 로그인이 없다/);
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

test('기본 로그인 판정은 agy 1.5.30의 새 자격 증명 이름(gemini:antigravity-unified)과 옛 이름(gemini:antigravity)을 모두 받는다(12-16)', () => {
  // 대상 이름마다 cmdkey를 따로 부르는 가짜 — 있는 이름이면 「대상:」 줄을, 없으면 「* NONE *」를 돌려준다(12-16 이 PC의 실제 꼴)
  const 가짜 = (있는) => {
    const 물음 = [];
    const 실행 = (명령, 인자) => {
      물음.push(`${명령} ${인자.join(' ')}`);
      const 대상 = String(인자[0]).replace(/^\/list:/, '');
      const 머리 = `\r\n${대상}에 대해 현재 저장된 자격 증명:\r\n\r\n`;
      return { status: 0, stdout: 있는.includes(대상) ? `${머리}    대상: ${대상}\n    유형: 일반 \r\n    사용자: ${대상.split(':')[1]}\r\n    로컬 컴퓨터 지속\r\n` : `${머리}* NONE *\r\n` };
    };
    return { 실행, 물음 };
  };
  // 새 이름만 있다(12-16 이 PC) — 옛 판정은 여기서 「없다」였다. 새 이름을 먼저 물어 한 번에 끝난다
  let 판 = 가짜(['gemini:antigravity-unified']);
  assert.equal(계정.키링로그인있음({ 실행: 판.실행, 플랫폼: 'win32' }), true);
  assert.deepEqual(판.물음, ['cmdkey /list:gemini:antigravity-unified']);
  // 옛 이름만 있다(12-01 판) — 새 이름 다음에 옛 이름을 묻는다
  판 = 가짜(['gemini:antigravity']);
  assert.equal(계정.기본로그인있음({ 실행: 판.실행, 플랫폼: 'win32' }), true);
  assert.deepEqual(판.물음, ['cmdkey /list:gemini:antigravity-unified', 'cmdkey /list:gemini:antigravity']);
  // 둘 다 없다 — 두 이름을 다 묻고 없다고 본다
  판 = 가짜([]);
  assert.equal(계정.키링로그인있음({ 실행: 판.실행, 플랫폼: 'win32' }), false);
  assert.equal(판.물음.length, 2);
  // 전체 목록 꼴(LegacyGeneric:target=)과 영어 출력의 새 이름도 받는다
  assert.equal(계정.키링로그인있음({ 실행: () => ({ status: 0, stdout: '    Target: LegacyGeneric:target=gemini:antigravity-unified\r\n    Type: Generic \r\n' }), 플랫폼: 'win32' }), true);
  // 두 이름 뒤에 글이 더 붙은 다른 항목은 받지 않고, cmdkey가 실패하면 없다고 본다
  assert.equal(계정.키링로그인있음({ 실행: () => ({ status: 0, stdout: '    대상: gemini:antigravity-unified2\n    대상: gemini:antigravity-x\n' }), 플랫폼: 'win32' }), false);
  assert.equal(계정.키링로그인있음({ 실행: () => ({ status: 1, stdout: '    대상: gemini:antigravity-unified\n' }), 플랫폼: 'win32' }), false);
  // macOS 키체인도 새 계정 이름부터 찾는다
  const 맥물음 = [];
  assert.equal(계정.기본로그인있음({ 플랫폼: 'darwin', 실행: (f, a) => { 맥물음.push([f, ...a].join(' ')); return { status: a.includes('antigravity') ? 0 : 44 }; } }), true);
  assert.deepEqual(맥물음, ['security find-generic-password -s gemini -a antigravity-unified', 'security find-generic-password -s gemini -a antigravity']);
});

test('자격 증명을 묻는 명령이 시간 초과나 실행 실패로 끝나면 다음 이름을 묻지 않는다(12-16)', () => {
  // 찾는 이름이 둘이라 멈춘 명령을 두 번 기다리면 최악 대기가 10초에서 20초로 는다. PC 앱은 그동안 창이 멈춘다.
  // 실제 spawnSync는 시간 초과에 ETIMEDOUT, 없는 명령에 ENOENT를 error로 주고, 항목이 없을 때는 error 없이 끝난다(12-16 실측)
  for (const 플랫폼 of ['win32', 'darwin']) {
    for (const 코드 of ['ETIMEDOUT', 'ENOENT']) {
      let 물음 = 0;
      const 실행 = () => { 물음 += 1; return { status: null, stdout: '', error: Object.assign(new Error(코드), { code: 코드 }) }; };
      assert.equal(계정.기본로그인있음({ 실행, 플랫폼 }), false, `${플랫폼} ${코드}`);
      assert.equal(물음, 1, `${플랫폼} ${코드}`);
    }
  }
  // 명령은 돌았고 종료 코드만 실패면 멈춘 것이 아니니 다음 이름까지 묻는다
  const 대상들 = [];
  const 실행 = (_명령, 인자) => {
    대상들.push(인자[0]);
    return 인자[0] === '/list:gemini:antigravity' ? { status: 0, stdout: '    대상: gemini:antigravity\r\n' } : { status: 1, stdout: '' };
  };
  assert.equal(계정.키링로그인있음({ 실행, 플랫폼: 'win32' }), true);
  assert.deepEqual(대상들, ['/list:gemini:antigravity-unified', '/list:gemini:antigravity']);
});

test('기본 로그인도 없어 멈출 때는 계정 폴더마다 못 쓴 까닭과 찾아본 자격 증명 이름을 함께 말한다(12-16)', (t) => {
  무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'unmet25', 집: 'C:/x/gemini-um25aaaa' }, { 이름: 'unmet23', 집: 'C:/x/gemini-um23aaaa' },
    { 이름: 'unmet29', 집: 'C:/x/gemini-um29aaaa' }, { 이름: 'yuhobuilds', 집: 'C:/x/gemini-yhbaaaaa' }];
  // 12-16 낮과 같은 꼴 — 주간 몫이 바닥이거나(2% 이하 포함) 로그인 확인이 실패하거나 몫을 못 읽었다
  const 몫 = new Map([['unmet25', { 주간: 0.01, 다섯시간: 0.98 }], ['unmet29', { 주간: 0, 다섯시간: 1 }], ['yuhobuilds', null]]);
  const 확인하기 = (a) => (a.이름 === 'unmet23' ? { 확인: false, 몫: null } : { 확인: true, 몫: 몫.get(a.이름) });
  const 지금 = 1_800_000_000_000;
  const 고름 = (더 = {}) => 계정.고르기({ 지금, 목록, 확인하기, 기본있음: () => false, 부르는중: 안붐빔, 역할: '카본검수', ...더 });
  const 문구 = (f) => { try { f(); } catch (e) { return e.message; } assert.fail('멈추지 않았다'); };
  const 첫 = 문구(() => 고름());
  assert.match(첫, /^agy 계정 폴더 4개를 지금 쓸 수 없고\(몫 바닥 2 · 로그인 확인 실패 1 · 몫 못 읽음 1\) 이 PC의 agy 기본 로그인도 없다/);
  assert.match(첫, /계정 폴더의 몫이 풀리거나 로그인이 돌아온 뒤 다시 부른다\. 기본 로그인이 정말 없으면 터미널에서 인자 없는 agy로 로그인한 뒤 다시 부른다/);
  // 이 요청에서 이미 막혀 뺀 폴더(넘김의 제외)도 사정에 넣는다. 나머지는 10분 기억으로 같은 까닭이 나온다
  const 둘 = 문구(() => 고름({ 지금: 지금 + 60_000, 제외: [목록[1]] }));
  assert.match(둘, /^agy 계정 폴더 4개를 지금 쓸 수 없고\(이번 요청에서 막힘 1 · 로그인 확인 실패 1 · 몫 바닥 1 · 몫 못 읽음 1\)/);
  // Windows에서는 찾아본 자격 증명 이름을 적는다 — agy가 이름을 또 바꾸면 오류 글만 보고도 알아본다
  assert.match(계정.기본없음말({ 플랫폼: 'win32' }), /^이 PC의 agy 기본 로그인이 없다\(Windows 자격 증명 gemini:antigravity-unified · gemini:antigravity를 찾지 못했다\) — 터미널에서/);
  assert.match(계정.기본없음말({ 플랫폼: 'win32', 사정: ['몫 바닥'] }), /기본 로그인도 없다\(Windows 자격 증명 gemini:antigravity-unified · gemini:antigravity를 찾지 못했다\)/);
  assert.doesNotMatch(계정.기본없음말({ 플랫폼: 'linux' }), /자격 증명/);
  // 기본 로그인이 있으면 같은 꼴에서도 멈추지 않고 기본 계정을 쓴다 — 고르기 결과는 그대로다
  const 기본 = 고름({ 지금: 지금 + 120_000, 기본있음: () => true, 읽기: () => ({ 주간: 0.22, 다섯시간: 0.3 }) });
  assert.equal(기본.이름, '기본'); assert.equal(기본.집, null);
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

/* 실제 로그인 파일이 있는 계정 폴더 하나 — 확인한 로그인의 도장을 보는 시험에 쓴다 */
function 로그인폴더(뿌리) {
  const 집 = path.join(뿌리, 'accounts', 'gemini-um23aaaa'), 토큰 = path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token');
  fs.mkdirSync(path.dirname(토큰), { recursive: true });
  fs.writeFileSync(토큰, 'x');
  let 길이 = 1;
  const a = { 이름: 'unmet23', 메일: '', 집 }, 수정 = new Date(1_700_000_000_000);
  const 이름표쓰기 = (메일) => fs.writeFileSync(path.join(집, 'synk-account.json'), JSON.stringify({ email: 메일 }));
  const 이름표 = (메일) => { 이름표쓰기(메일); a.메일 = 메일; };
  // 크기와 수정 시각을 똑같이 맞춰 다른 로그인 파일로 바꿔 넣는다. 변경 시각이 갈리게 잠깐 쉰다
  const 바꿔넣기 = () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30); fs.writeFileSync(토큰, 'y'.repeat(fs.statSync(토큰).size)); fs.utimesSync(토큰, 수정, 수정); };
  이름표('unmet23@example.com');
  return { a, 토큰, 이름표, 이름표쓰기, 바꿔넣기, 다시로그인: () => fs.writeFileSync(토큰, 'x'.repeat(길이 += 1)) };
}

test('10분 안에 확인한 계정 폴더는 로그인 파일과 이름표가 그대로이고 몫이 넉넉하면 /usage를 다시 띄우지 않는다(12-25)', (t) => {
  const { a, 토큰, 이름표, 이름표쓰기, 바꿔넣기, 다시로그인 } = 로그인폴더(무대(t));
  const 목록 = [{ 이름: '기본', 집: null }, a], 지금 = 1_800_000_000_000;
  let 띄움 = 0, 몫 = { 주간: 0.5, 다섯시간: 0.8 }, 확인중 = () => {};
  const 확인하기 = () => { 띄움 += 1; 확인중(); return { 확인: true, 몫 }; };
  const 고름 = (분) => 계정.고르기({ 지금: 지금 + 분 * 60_000, 목록, 읽기: () => null, 확인하기, 기본있음: () => true, 부르는중: 안붐빔 });
  고름(0);
  const 둘 = 고름(9);
  assert.equal(띄움, 1, '9분 뒤에는 앞 확인을 그대로 쓴다');
  assert.equal(둘.이름, 'unmet23'); assert.deepEqual(둘.몫, 몫); assert.equal(둘.확인토큰, 계정.토큰표(a));
  const 적힌글 = fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8');
  assert.match(적힌글, /"도장":"[0-9a-f]{32}"/); assert.doesNotMatch(적힌글, /@/, '기억 파일에 메일을 적지 않는다');
  고름(11);
  assert.equal(띄움, 2, '10분이 지나면 다시 확인한다');
  다시로그인(); 고름(12);
  assert.equal(띄움, 3, '로그인 파일이 바뀌면 10분 안이어도 다시 확인한다');
  계정.기억지우기(a); 고름(13);
  assert.equal(띄움, 4, '막힌 부름이 기억을 지우면 다시 확인한다');
  // 확인하는 사이 로그인 파일이 바뀌었으면 어느 로그인을 본 것인지 몰라 다음에 다시 확인한다
  확인중 = 다시로그인; 계정.기억지우기(a); 고름(14); 확인중 = () => {}; 고름(15);
  assert.equal(띄움, 6);
  // 로그인 파일은 그대로인데 이름표 메일만 바뀌었으면 앞 확인은 다른 메일을 대조한 것이다
  이름표('other@example.com'); 고름(15); assert.equal(띄움, 7);
  이름표('unmet23@example.com'); 고름(15); assert.equal(띄움, 8);
  // 확인하기 전에 이름표가 이미 바뀌어 있었으면, 앞 메일로 한 확인을 새 이름표의 것으로 남기지 않는다
  계정.기억지우기(a); 이름표쓰기('other@example.com'); 고름(15); a.메일 = 'other@example.com'; 고름(15); assert.equal(띄움, 10);
  이름표('unmet23@example.com');
  // 크기와 수정 시각을 똑같이 맞춰 바꿔 넣은 로그인 파일도 가른다
  바꿔넣기(); 고름(15);
  const 크기와수정 = () => { const s = fs.statSync(토큰); return `${s.size}:${s.mtimeMs}`; }, 전 = 크기와수정(); 띄움 = 0; 고름(16); assert.equal(띄움, 0);
  바꿔넣기(); assert.equal(크기와수정(), 전); 고름(16); assert.equal(띄움, 1);
  // 확인하는 사이 그렇게 바꿔 넣으면, 확인한 로그인의 토큰표를 들고 나가 보내기 직전 대조에 걸린다
  확인중 = 바꿔넣기; 계정.기억지우기(a); assert.notEqual(고름(16).확인토큰, 계정.토큰표(a)); 확인중 = () => {};
  // 빠듯한 몫(5시간 30% 이하 · 주간 5% 이하 · 못 읽은 칸)은 고를 때마다 다시 읽는다(GPT agy-unmet23-k GA1)
  for (const 빠듯한 of [{ 주간: 0.5, 다섯시간: 0.3 }, { 주간: 0.05, 다섯시간: 0.9 }, { 주간: 0.5, 다섯시간: null }]) {
    몫 = 빠듯한; 계정.기억지우기(a); 띄움 = 0;
    assert.equal(고름(16).이름, 'unmet23'); assert.equal(고름(17).이름, 'unmet23');
    assert.equal(띄움, 2, JSON.stringify(빠듯한));
  }
});

test('/usage가 제때 끝나지 않아도 로그인 파일이 마지막으로 확인한 그대로면 그 계정을 쓰고, 바뀌었거나 확인한 적이 없으면 쓰지 않는다(12-25)', (t) => {
  const { a, 이름표, 이름표쓰기, 다시로그인 } = 로그인폴더(무대(t));
  const 목록 = [{ 이름: '기본', 집: null }, a], 지금 = 1_800_000_000_000, 몫 = { 주간: 0.5, 다섯시간: 0.8 };
  let 띄움 = 0;
  const 됨 = (값 = 몫) => () => { 띄움 += 1; return { 확인: true, 몫: 값 }; };
  const 늦음 = () => { 띄움 += 1; return { 확인: false, 몫: null, 늦음: true }; };
  const 고름 = (분, 확인하기, 더 = {}) => 계정.고르기({ 지금: 지금 + 분 * 60_000, 목록, 읽기: () => null, 확인하기, 기본있음: () => true, 부르는중: 안붐빔, ...더 });
  // 확인한 적이 없는 계정으로는 보내지 않는다. 까닭은 로그인이 틀린 것과 갈라 말한다(기억에서 나온 까닭도 같다)
  for (const 분 of [0, 1]) assert.throws(() => 고름(분, 늦음, { 기본있음: () => false }), /지금 쓸 수 없고\(로그인 확인 늦음\(PC 붐빔\) 1\)/);
  assert.equal(띄움, 1);
  // 한 번 확인한 뒤에는 시간에 걸려도 그 확인과 몫으로 부른다. 새로 잰 몫이 아니라 다음에는 다시 읽어 본다
  고름(20, 됨()); 띄움 = 0;
  const r = 고름(50, 늦음);
  assert.equal(r.이름, 'unmet23'); assert.deepEqual(r.몫, 몫); assert.equal(r.확인토큰, 계정.토큰표(a));
  assert.equal(고름(51, 늦음).이름, 'unmet23'); assert.equal(띄움, 2);
  // 그 사이 다시 로그인했거나 이름표 메일이 바뀌었으면 쓰지 않는다. 로그인이 틀린 것으로 확인되면 파일이 그대로여도 쓰지 않는다
  다시로그인(); 띄움 = 0;
  for (const 분 of [61, 62]) assert.equal(고름(분, 늦음).이름, '기본');
  assert.equal(띄움, 1, '늦은 계정도 10분 동안 다시 띄우지 않는다');
  고름(80, 됨());
  이름표('other@example.com'); assert.equal(고름(91, 늦음).이름, '기본'); 이름표('unmet23@example.com');
  // 기다리는 사이 이름표만 바뀐 것도 같다
  계정.기억지우기(a); 고름(92, 됨());
  assert.equal(고름(103, () => { 이름표쓰기('other@example.com'); return 늦음(); }).이름, '기본'); 이름표('unmet23@example.com');
  계정.기억지우기(a); 고름(104, 됨());
  assert.equal(고름(115, () => ({ 확인: false, 몫: null })).이름, '기본');
  // 마지막으로 본 몫이 바닥이면 풀릴 때까지 쓰지 않고, 풀린 뒤에는 쓴다
  const 바닥 = { 주간: 0.5, 다섯시간: 0, 다섯풀림: 지금 + 150 * 60_000 };
  고름(126, 됨(바닥)); 띄움 = 0;
  assert.equal(고름(140, 늦음).이름, '기본');
  assert.throws(() => 고름(141, 늦음, { 기본있음: () => false }), /지금 쓸 수 없고\(몫 바닥 1\)/);
  assert.equal(띄움, 1, '바닥인 것을 알면 10분 동안 다시 띄우지 않는다');
  assert.equal(고름(152, 늦음).이름, 'unmet23', '중간에 확인하지 못했어도 풀림 시각을 잊지 않는다');
  // 5시간 창이 풀렸어도 주간 창이 아직 바닥이면 쓰지 않는다
  고름(170, 됨({ ...바닥, 주간: 0.01, 주간풀림: 지금 + 900 * 60_000 }));
  assert.equal(고름(181, 늦음).이름, '기본');
  // 지정한 계정도 까닭을 갈라 말한다 — 멀쩡한 폴더에 다시 로그인하게 하지 않는다
  process.env.SYNK_AGY_ACCOUNT = 'unmet23@example.com';
  assert.throws(() => 고름(200, 늦음), /PC가 붐벼 제때 끝나지 않았다\. 잠시 뒤 다시 부른다/);
  assert.throws(() => 고름(200, () => ({ 확인: false, 몫: null })), /실제 로그인이 이름표와 다르거나/);
});

test('/usage를 기다리는 사이 다른 프로세스가 적거나 지운 기억을 지킨다 — 한도로 지운 몫을 되살리지 않고, 남이 확인한 계정을 실패로 덮지 않는다(12-25)', (t) => {
  const { a, 다시로그인 } = 로그인폴더(무대(t));
  const 지금 = 1_800_000_000_000, 몫 = { 주간: 0.5, 다섯시간: 0.8 }, 기본 = { 이름: '기본', 집: null };
  const 됨 = () => ({ 확인: true, 몫 }), 늦음 = () => ({ 확인: false, 몫: null, 늦음: true });
  const 고름 = (분, 확인하기, 목록 = [기본, a]) => 계정.고르기({ 지금: 지금 + 분 * 60_000, 목록, 읽기: () => null, 확인하기, 기본있음: () => true, 부르는중: 안붐빔 });
  const 기억 = () => JSON.parse(fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8')).몫[a.집];
  // 기다리는 사이 다른 부름이 한도에 막혀 몫을 지웠다
  고름(0, 됨);
  assert.equal(고름(20, () => { 계정.기억지우기(a); return 늦음(); }).이름, '기본');
  assert.deepEqual(기억(), { 때: 지금 + 20 * 60_000, 값: null, 실패: true, 늦음: true });
  // 먼저 고르기 시작한 다른 프로세스가 기다리는 사이 확인을 마쳤다 — 그 확인으로 부른다
  assert.equal(고름(40, () => { 고름(39, 됨); return 늦음(); }).이름, 'unmet23');
  assert.equal(기억().때, 지금 + 39 * 60_000);
  // 그 확인 도중 토큰이 새로 바뀌어 도장이 없으면 이번에는 쓰지 않지만, 남이 확인한 몫을 실패로 덮지도 않는다
  assert.equal(고름(60, () => { 고름(59, () => { 다시로그인(); return 됨(); }); return 늦음(); }).이름, '기본');
  assert.deepEqual(기억(), { 때: 지금 + 59 * 60_000, 값: 몫 });
  assert.deepEqual(fs.readdirSync(path.dirname(process.env.SYNK_AGY_ACCOUNTS_CACHE)).filter((n) => /cache/.test(n) && n !== path.basename(process.env.SYNK_AGY_ACCOUNTS_CACHE)), [], '옆에 쓴 파일을 남기지 않는다');
  // 앞 계정을 확인하는 사이 막힌 계정은 시작할 때 읽은 기억으로 고르지 않는다 — 몫이 지워졌으면 다시 확인하고, 쉬게 됐으면 건너뛴다
  const 앞 = { 이름: '77yuhbs', 메일: '77yuhbs@example.com', 집: `${a.집}x` }, 본것 = [];
  const 둘째로 = (분, 그사이) => 계정.고르기({ 지금: 지금 + 분 * 60_000, 역할: '카본검수', 목록: [기본, 앞, a], 읽기: () => null, 기본있음: () => true, 부르는중: 안붐빔,
    확인하기: (x) => { 본것.push(x.이름); if (x === a) return 됨(); 그사이(); return { 확인: true, 몫: { 주간: 0, 다섯시간: 1 } }; } });
  고름(80, 됨);
  assert.equal(둘째로(81, () => {}).이름, 'unmet23'); assert.deepEqual(본것, ['77yuhbs']);
  고름(91, 됨);
  assert.equal(둘째로(92, () => { 계정.기억지우기(a); }).이름, 'unmet23'); assert.deepEqual(본것, ['77yuhbs', '77yuhbs', 'unmet23']);
  고름(100, 됨);
  assert.equal(둘째로(103, () => { 계정.쉬게(a, '한도', '', 지금 + 103 * 60_000); }).이름, '기본'); assert.equal(본것.length, 4);
  // 늦어서 이어 적은 바닥 기록도 다음 계정을 확인하는 사이 지워졌으면 되살리지 않는다
  계정.쉼풀기(a);
  고름(200, () => ({ 확인: true, 몫: { 주간: 0.5, 다섯시간: 0, 다섯풀림: 지금 + 300 * 60_000 } }));
  계정.고르기({ 지금: 지금 + 211 * 60_000, 역할: '현지어대조', 목록: [기본, a, 앞], 읽기: () => null, 기본있음: () => true, 부르는중: 안붐빔,
    확인하기: (x) => { if (x === a) return 늦음(); assert.equal(기억().때, 지금 + 211 * 60_000); 계정.기억지우기(a); return 됨(); } });
  assert.equal(기억(), undefined);
  // 먼저 고르기 시작했어도 나중에 확인을 마친 쪽이 남는다 — 남의 늦음 실패가 뒤에 확인한 정상 계정을 가리지 않는다
  let 초 = 0;
  const 흐름 = (더) => 계정.고르기({ 시계: () => 지금 + 400 * 60_000 + 초 * 1000, 역할: '카본검수', 목록: [기본, 앞, a], 읽기: () => null, 기본있음: () => true, 부르는중: 안붐빔, ...더 });
  계정.기억지우기(앞);
  const 먼저 = 흐름({ 확인하기: (x) => {
    if (x === 앞) { 초 = 60; return { 확인: true, 몫: { 주간: 0, 다섯시간: 1 } }; }
    초 = 125; 흐름({ 목록: [기본, a], 확인하기: 늦음 }); assert.equal(기억().늦음, true);
    초 = 140; return 됨();
  } });
  assert.equal(먼저.이름, 'unmet23'); assert.deepEqual([기억().때 - 지금 - 400 * 60_000, 기억().값], [140_000, 몫]);
});

test('읽어보기: 답을 다 내고 시간에 걸린 /usage는 로그인을 대조해 그대로 쓰고, 답이 덜 왔으면 늦음으로 가른다(12-25)', (t) => {
  const { a } = 로그인폴더(무대(t));
  const 걸림 = Object.assign(new Error('spawnSync agy ETIMEDOUT'), { code: 'ETIMEDOUT' });
  const 한도들 = [];
  const 부르면 = (stdout, 메일, 더 = { status: null, error: 걸림 }) => 계정.읽어보기(a, { bin: 'agy', 실행: (_f, 인자, 옵션) => {
    한도들.push(옵션.timeout);
    if (메일) fs.writeFileSync(인자[인자.indexOf('--log-file') + 1], `OAuth: authenticated successfully as ${메일}\n`);
    return { stdout, stderr: '', ...더 };
  } });
  const 답 = 몫답(0.5, 0.8), 없음 = { 확인: false, 몫: null };
  assert.deepEqual(부르면(답, a.메일), { 확인: true, 몫: { 주간: 0.5, 다섯시간: 0.8 } });
  assert.deepEqual(부르면(답.slice(0, 80), a.메일), { ...없음, 늦음: true }, '답이 덜 왔다');
  assert.deepEqual(부르면(답, null), { ...없음, 늦음: true }, '로그인 줄을 아직 못 썼다');
  for (const 온만큼 of [답, 답.slice(0, 80), '']) assert.deepEqual(부르면(온만큼, 'other@example.com'), 없음, '다른 로그인이면 답이 덜 왔어도 늦음이 아니라 틀린 것이다');
  assert.deepEqual(부르면(답, a.메일, { status: 1 }), 없음, '시간이 아니라 실패로 끝난 것은 답이 있어도 쓰지 않는다');
  assert.ok(한도들.every((ms) => ms === 120_000));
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

/* ── 서버 홈(SYNK_AGY_HOMES, 12-11) ─────────────────────────────────────────
 * synk-argon-ultra 작업이 77yuhbs 한 계정의 한도로 연쇄로 멈췄다. 로그인된 /var/lib/synk-argon-* 홈을 역할 차례로 돌린다. */
function 서버무대(t, 홈들 = {}) {
  const 뿌리 = 무대(t);
  const 옛 = { SYNK_AGY_HOMES: process.env.SYNK_AGY_HOMES, SYNK_AGY_BIN: process.env.SYNK_AGY_BIN };
  t.after(() => { for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  delete process.env.SYNK_AGY_BIN; // 실제 agy 경로처럼 — 로그인 확인을 건너뛰지 않는다
  const 홈 = (이름) => path.join(뿌리, `synk-argon-${이름}`);
  for (const [이름, 로그인] of Object.entries(홈들)) {
    fs.mkdirSync(path.join(홈(이름), '.gemini', 'antigravity-cli'), { recursive: true });
    if (로그인) fs.writeFileSync(path.join(홈(이름), '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
  }
  return { 뿌리, 홈 };
}

test('서버홈목록: 이름=경로 · 경로 꼴을 받고, 이름 꼴 · 절대 경로 · .. · 실제 디렉터리를 보며 같은 경로는 처음 것만 둔다', (t) => {
  const { 뿌리, 홈 } = 서버무대(t, { '77yuhbs': true, unmet25: true });
  fs.writeFileSync(path.join(뿌리, 'synk-argon-file'), 'x');
  const spec = [`77yuhbs=${홈('77yuhbs')}`, 홈('unmet25'), `dup=${홈('77yuhbs')}`, `bad_name!=${홈('unmet25')}`, 'rel=synk-argon-unmet25',
    `dots=${뿌리}/../${path.basename(뿌리)}/synk-argon-unmet25`, `none=${홈('unmet29')}`, `file=${path.join(뿌리, 'synk-argon-file')}`, ' ', ''].join(',');
  assert.deepEqual(계정.서버홈목록(spec), [
    { 이름: '77yuhbs', 집: null, 서버홈: 홈('77yuhbs'), 메일: null },
    { 이름: 'unmet25', 집: null, 서버홈: 홈('unmet25'), 메일: null },
  ]);
  assert.deepEqual(계정.서버홈목록(''), []);
  assert.deepEqual(계정.서버홈목록(undefined), []);
  const a = 계정.서버홈목록(홈('unmet25'))[0];
  assert.equal(계정.칸이름(a), 홈('unmet25'));
  assert.deepEqual(계정.환경(a), { HOME: 홈('unmet25') }, '서버 홈은 HOME만 바꾼다(Windows 파일 로그인 변수 없음)');
  assert.equal(계정.설정파일(a), path.join(홈('unmet25'), '.gemini', 'antigravity-cli', 'settings.json'));
  assert.equal(계정.계정맞음(a, null), true, '서버 홈은 이름표를 대조하지 않는다');
});

test('고르기(서버 홈): SYNK_AGY_SINGLE_ACCOUNT=1이어도 로그인된 서버 홈을 역할 차례로 돌고, 몫 바닥이면 다음 홈, 모두 바닥이면 키링이 아니라 첫 서버 홈을 돌려준다', (t) => {
  const { 홈 } = 서버무대(t, { '77yuhbs': true, unmet25: true, yuhobuilds: true, unmet29: false });
  process.env.SYNK_AGY_SINGLE_ACCOUNT = '1';
  process.env.SYNK_AGY_HOMES = ['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet29'].map((n) => `${n}=${홈(n)}`).join(',');
  assert.equal(계정.서버홈있나(), true);
  const 몫 = new Map([['77yuhbs', { 주간: 0.9, 다섯시간: 0.9 }], ['unmet25', { 주간: 0.9, 다섯시간: 0.9 }], ['yuhobuilds', { 주간: 0.9, 다섯시간: 0.9 }]]);
  const 확인한 = [];
  const 확인하기 = (a) => { 확인한.push(a.이름); assert.ok(a.서버홈 && !a.집); return { 확인: true, 몫: 몫.get(a.이름) }; };
  const 지금 = 1_800_000_000_000;
  const 고름 = (더 = {}) => 계정.고르기({ 지금, 확인하기, 기본있음: () => { throw new Error('키링 기본 로그인을 보면 안 된다'); }, 부르는중: 안붐빔, ...더 });
  // 기본 역할 차례: yuhobuilds → unmet25 → 77yuhbs(로그인 없는 unmet29는 목록에 없다)
  const 첫 = 고름();
  assert.deepEqual([첫.이름, 첫.서버홈, 첫.집, 첫.까닭], ['yuhobuilds', 홈('yuhobuilds'), null, '역할 기본 차례']);
  // 몫 바닥 → 다음 홈
  몫.set('yuhobuilds', { 주간: 0.01, 다섯시간: 0.9 });
  const 둘 = 고름({ 지금: 지금 + 11 * 60_000 });
  assert.equal(둘.이름, 'unmet25'); assert.match(둘.까닭, /앞 계정 몫 바닥/);
  // 카본검수 역할은 unmet25부터
  assert.equal(고름({ 지금: 지금 + 11 * 60_000, 역할: '카본검수' }).이름, 'unmet25');
  // 모두 바닥으로 확인됨 → 첫 서버 홈(목록 첫 줄)에 모두바닥을 붙인다(GPT GA1 — 부르는 쪽이 모델을 부르지 않는다)
  for (const n of ['77yuhbs', 'unmet25', 'yuhobuilds']) 몫.set(n, { 주간: 0.01, 다섯시간: 0 });
  const 끝 = 고름({ 지금: 지금 + 30 * 60_000 });
  assert.deepEqual([끝.이름, 끝.몫, 끝.까닭, 끝.모두바닥], ['77yuhbs', null, '모든 서버 계정의 몫이 바닥으로 확인됨', true]);
  // 한 홈이라도 몫을 못 읽었으면(일시 실패) 바닥을 확인하지 못했으니 지금처럼 첫 서버 홈으로 시도한다
  몫.set('unmet25', null);
  const 모름 = 고름({ 지금: 지금 + 45 * 60_000 });
  // 폴백은 목록 첫 줄이 아니라 차례에서 바닥이 확인되지 않은 홈(unmet25)이다(GPT r2 GA3)
  assert.deepEqual([모름.이름, 모름.까닭, 모름.모두바닥], ['unmet25', '모든 계정의 몫이 바닥이거나 확인되지 않음 — 바닥이 확인되지 않은 서버 계정', undefined]);
  // 남은 비율이 0보다 크면(문턱 아래일 뿐) 바닥 확인이 아니다
  for (const n of ['77yuhbs', 'unmet25', 'yuhobuilds']) 몫.set(n, { 주간: 0.01, 다섯시간: 0.01 });
  assert.equal(고름({ 지금: 지금 + 60 * 60_000 }).모두바닥, undefined);
  assert.ok(!확인한.includes('unmet29'), '로그인 없는 홈은 확인하지 않는다');
  // 이 요청에서 막힌 홈은 뺀다(넘김)
  for (const n of ['77yuhbs', 'unmet25', 'yuhobuilds']) 몫.set(n, { 주간: 0.9, 다섯시간: 0.9 });
  assert.equal(고름({ 지금: 지금 + 75 * 60_000, 제외: [홈('yuhobuilds')] }).이름, 'unmet25');
  // 홈 하나뿐이면 그 홈을 그대로(넘기지 않는 까닭)
  process.env.SYNK_AGY_HOMES = `unmet25=${홈('unmet25')}`;
  assert.deepEqual([고름().이름, 고름().까닭], ['unmet25', '계정 하나']);
});

test('고르기(서버 홈): SYNK_AGY_HOMES가 비었거나 · 쓸 홈이 없거나 · 로그인된 홈이 없으면 SYNK_AGY_SINGLE_ACCOUNT=1은 지금처럼 단일계정이다', (t) => {
  const { 홈 } = 서버무대(t, { unmet29: false });
  process.env.SYNK_AGY_SINGLE_ACCOUNT = '1';
  const 단일 = { 이름: '기본', 집: null, 몫: null, 까닭: '단일계정' };
  const 막기 = { 확인하기: () => { throw new Error('확인하면 안 된다'); }, 기본있음: () => false };
  for (const spec of [undefined, '', 'bad!=/x', `rel=synk-argon-unmet29`, `unmet29=${홈('unmet29')}`, `none=${홈('nothere')}`]) {
    if (spec === undefined) delete process.env.SYNK_AGY_HOMES; else process.env.SYNK_AGY_HOMES = spec;
    assert.equal(계정.서버홈있나(), false, String(spec));
    assert.deepEqual(계정.고르기(막기), 단일, String(spec));
  }
  // 받은 목록(시험 · 부르는 쪽 목록)이 있으면 서버 홈을 보지 않는다
  delete process.env.SYNK_AGY_SINGLE_ACCOUNT;
  process.env.SYNK_AGY_HOMES = `unmet29=${홈('unmet29')}`;
  assert.equal(계정.고르기({ 목록: [{ 이름: '기본', 집: null }], 기본있음: () => true }).까닭, '계정 하나');
});

test('읽어보기(서버 홈): HOME을 그 홈으로 주고 /usage를 읽으며 이름표는 쓰지 않고, 로그인 없는 홈은 띄우지 않으며, --log-file을 모르는 옛 agy는 인자 없이 다시 읽는다', (t) => {
  const { 홈 } = 서버무대(t, { unmet25: true, unmet29: false });
  const 부른 = [];
  const 실행 = (bin, args, opts) => {
    부른.push({ args, HOME: opts.env.HOME, 비밀: Object.keys(opts.env).filter((k) => /API_KEY|CREDENTIALS/.test(k)) });
    if (args.includes('--log-file') && 부른.length === 1) return { status: 1, stdout: '', stderr: 'Error: unknown flag: --log-file' };
    return { status: 0, stdout: 몫답(0.6, 0.8), stderr: '' };
  };
  const 옛키 = process.env.GEMINI_API_KEY; process.env.GEMINI_API_KEY = 'AIza-가짜';
  t.after(() => { if (옛키 === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = 옛키; });
  const a = { 이름: 'unmet25', 집: null, 서버홈: 홈('unmet25'), 메일: null };
  assert.deepEqual(계정.읽어보기(a, { bin: '/opt/agy', 실행 }), { 확인: true, 몫: { 주간: 0.6, 다섯시간: 0.8 } });
  assert.deepEqual(부른.map((x) => [x.args.includes('--log-file'), x.HOME, x.비밀.length]), [[true, 홈('unmet25'), 0], [false, 홈('unmet25'), 0]]);
  assert.equal(fs.existsSync(path.join(홈('unmet25'), 'synk-account.json')), false, '이름표를 쓰지 않는다');
  const 앞 = 부른.length;
  assert.deepEqual(계정.읽어보기({ 이름: 'unmet29', 집: null, 서버홈: 홈('unmet29'), 메일: null }, { bin: '/opt/agy', 실행 }), { 확인: false, 몫: null });
  assert.equal(부른.length, 앞, '로그인 없는 홈으로는 agy를 띄우지 않는다');
});

test('고르기(서버 홈, GPT GA4): settings.json이 useG1Credits: true · modelProvider · 깨짐이면 /usage도 띄우지 않고 건너뛰며, 모두 불안전하면 확인 없이 바로 설정 오류다(ENOENT만 안전)', (t) => {
  const { 홈 } = 서버무대(t, { '77yuhbs': true, unmet25: true, yuhobuilds: true });
  process.env.SYNK_AGY_SINGLE_ACCOUNT = '1';
  process.env.SYNK_AGY_HOMES = ['77yuhbs', 'unmet25', 'yuhobuilds'].map((n) => `${n}=${홈(n)}`).join(',');
  const 설정 = (n, 글) => fs.writeFileSync(path.join(홈(n), '.gemini', 'antigravity-cli', 'settings.json'), 글);
  const 확인한 = [];
  const 확인하기 = (a) => { 확인한.push(a.이름); return { 확인: true, 몫: { 주간: 0.9, 다섯시간: 0.9 } }; };
  const 고름 = (지금) => 계정.고르기({ 지금, 확인하기, 기본있음: () => false, 부르는중: 안붐빔 });
  설정('yuhobuilds', JSON.stringify({ useG1Credits: true }));
  const r = 고름(1_900_000_000_000);
  assert.equal(r.이름, 'unmet25');
  assert.match(r.까닭, /설정 불안전 홈 건너뜀/);
  assert.deepEqual(확인한, ['unmet25'], '불안전한 홈은 /usage로도 띄우지 않는다');
  // 읽어보기도 띄우기 전에 막는다
  let 띄움 = 0;
  assert.deepEqual(계정.읽어보기({ 이름: 'yuhobuilds', 집: null, 서버홈: 홈('yuhobuilds'), 메일: null }, { bin: '/opt/agy', 실행: () => { 띄움 += 1; return { status: 0, stdout: '', stderr: '' }; } }),
    { 확인: false, 몫: null, 설정불안전: true });
  assert.equal(띄움, 0);
  for (const [n, 글] of [['unmet25', JSON.stringify({ modelProvider: 'gemini-api-key' })], ['77yuhbs', '{ 깨짐']]) 설정(n, 글);
  확인한.length = 0;
  assert.throws(() => 고름(1_900_001_000_000), /Use G1 Credits가 켜져|modelProvider=|설정 JSON을 못 읽었다/);
  assert.deepEqual(확인한, [], '모두 불안전하면 /usage를 한 번도 띄우지 않는다');
  assert.deepEqual(계정.서버홈설정안전({ 이름: 'x', 서버홈: path.join(홈('77yuhbs'), '없음') }), { 안전: true, 까닭: null }, '파일이 없으면 안전');
});

test('고르기(서버 홈, GPT r2 GA2): 소진으로 기억한 몫은 풀림 시각이 지나면 10분 안이어도 /usage를 새로 읽어 풀린 홈을 쓴다', (t) => {
  const { 홈 } = 서버무대(t, { '77yuhbs': true, unmet25: true });
  process.env.SYNK_AGY_HOMES = ['77yuhbs', 'unmet25'].map((n) => `${n}=${홈(n)}`).join(',');
  const 열시 = Date.parse('2026-12-11T10:00:00+09:00');
  const 답 = (다섯, 풀림) => 계정.몫풀기(JSON.stringify({ command: { data: { groups: [{ name: 'Gemini Models', buckets: [
    { id: 'gemini-weekly', remaining_fraction: 0.9, reset_time: '2026-12-15T00:00:00+09:00' },
    { id: 'gemini-5h', remaining_fraction: 다섯, ...(풀림 ? { reset_time: 풀림 } : {}) }] }] } } }));
  let 풀렸나 = false;
  const 확인한 = [];
  const 확인하기 = (a) => { 확인한.push(a.이름); return { 확인: true, 몫: 풀렸나 ? 답(1, '2026-12-11T15:00:00+09:00') : 답(0, '2026-12-11T10:00:00+09:00') }; };
  const 고름 = (지금) => 계정.고르기({ 지금, 확인하기, 기본있음: () => false, 부르는중: 안붐빔 });
  const 앞 = 고름(열시 - 60_000); // 09:59 — 모두 0, 10:00 풀림
  assert.equal(앞.모두바닥, true);
  assert.equal(확인한.length, 2);
  풀렸나 = true;
  const 뒤 = 고름(열시 + 60_000); // 10:01 — 기억은 2분 전이지만 풀림 시각이 지났다
  assert.equal(뒤.모두바닥, undefined);
  assert.ok(뒤.몫 && 뒤.몫.다섯시간 === 1, '새로 읽은 몫으로 고른다');
  assert.equal(확인한.length, 3, '첫 홈을 새로 읽고 바로 고른다');
  assert.equal(뒤.몫.다섯풀림, Date.parse('2026-12-11T15:00:00+09:00'));
});

test('고르기(서버 홈, GPT r2 GA2): 풀림 시각을 모르는 소진 기억만으로는 모두바닥을 확정하지 않고 그 홈을 한 번 새로 읽는다', (t) => {
  const { 홈 } = 서버무대(t, { '77yuhbs': true, unmet25: true });
  process.env.SYNK_AGY_HOMES = ['77yuhbs', 'unmet25'].map((n) => `${n}=${홈(n)}`).join(',');
  const 지금 = 1_800_000_000_000;
  const 몫 = new Map([['77yuhbs', { 주간: 0.9, 다섯시간: 0 }], ['unmet25', { 주간: 0.9, 다섯시간: 0 }]]); // 풀림 시각 없음
  const 확인한 = [];
  const 확인하기 = (a) => { 확인한.push(a.이름); return { 확인: true, 몫: 몫.get(a.이름) }; };
  const 고름 = (때) => 계정.고르기({ 지금: 때, 확인하기, 기본있음: () => false, 부르는중: 안붐빔 });
  assert.equal(고름(지금).모두바닥, true, '새로 읽은 바닥은 그대로 모두바닥');
  assert.equal(확인한.length, 2);
  // 2분 뒤: 기억(풀림 모름)만으로는 모두바닥을 확정하지 않는다 — 새로 읽어 보니 unmet25가 풀렸다
  몫.set('unmet25', { 주간: 0.9, 다섯시간: 0.8 });
  const 둘 = 고름(지금 + 2 * 60_000);
  assert.equal(둘.모두바닥, undefined);
  assert.equal(둘.이름, 'unmet25');
  assert.equal(확인한.length, 3, '풀림 모르는 홈을 차례대로 새로 읽다가 풀린 첫 홈(unmet25)에서 멈춘다');
  // 그래도 모두 바닥이면 새로 읽은 뒤 모두바닥이다
  몫.set('unmet25', { 주간: 0.9, 다섯시간: 0 });
  const 셋 = 고름(지금 + 30 * 60_000); // 기억 만료 → 새로 읽음
  assert.equal(셋.모두바닥, true);
  const 넷 = 고름(지금 + 31 * 60_000); // 기억(풀림 모름) → 다시 새로 읽고서 모두바닥
  assert.equal(넷.모두바닥, true);
  assert.equal(확인한.length, 7, '셋에서 둘 · 넷에서 다시 둘');
});

test('고르기(서버 홈, GPT r2 GA3): 첫 홈 몫 바닥이 확인되고 둘째 홈 /usage가 실패하면, 제외 · 폴백 모두 둘째 홈을 돌려준다', (t) => {
  const { 홈 } = 서버무대(t, { '77yuhbs': true, unmet25: true });
  process.env.SYNK_AGY_HOMES = ['77yuhbs', 'unmet25'].map((n) => `${n}=${홈(n)}`).join(',');
  const 지금 = 1_800_000_000_000;
  const 확인하기 = (a) => (a.이름 === '77yuhbs' ? { 확인: true, 몫: { 주간: 0, 다섯시간: 1 } } : { 확인: true, 몫: null });
  const 고름 = (더 = {}) => 계정.고르기({ 지금, 확인하기, 기본있음: () => false, 부르는중: 안붐빔, 역할: '카본검수', ...더 });
  const 폴백 = 고름({ 역할: undefined });
  assert.equal(폴백.이름, 'unmet25');
  assert.equal(폴백.모두바닥, undefined);
  const 넘김 = 고름({ 제외: [홈('77yuhbs')] });
  assert.equal(넘김.이름, 'unmet25');
  assert.notEqual(넘김.서버홈, 홈('77yuhbs'));
});

test('자동선택.off가 있는 PC 계정은 자동으로 확인하지 않고 직접 지정할 때만 쓴다', (t) => {
  const root = 무대(t);
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'unmet25', 집: root }, { 이름: 'unmet29', 집: path.join(root, 'new') }];
  const 몫 = { 주간: 0.95, 다섯시간: 0.95 };
  const 확인한 = [];
  const 고름 = () => 계정.고르기({ 목록, 역할: '카본검수', 읽기: () => 몫, 기본있음: () => true,
    확인하기: (a) => { 확인한.push(a.이름); return { 확인: true, 몫 }; }, 부르는중: 안붐빔 });
  fs.writeFileSync(path.join(root, '자동선택.off'), '');
  assert.equal(고름().이름, 'unmet29');
  assert.ok(!확인한.includes('unmet25'));
  process.env.SYNK_AGY_ACCOUNT = 'unmet25';
  assert.equal(고름().이름, 'unmet25');
});

test('해지한 Ultra 구독이 끝난 계정(12-19)은 끝나는 날 0시(서울)부터 자동으로 확인하지 않고, 직접 지정하면 쓴다(날은 SYNK_GEMINI_SUB_NOW)', (t) => {
  const root = 무대(t);
  const 앞때 = process.env.SYNK_GEMINI_SUB_NOW;
  t.after(() => { if (앞때 === undefined) delete process.env.SYNK_GEMINI_SUB_NOW; else process.env.SYNK_GEMINI_SUB_NOW = 앞때; });
  const 목록 = [{ 이름: '기본', 집: null }, { 이름: 'yuhobuilds', 집: path.join(root, 'yb') }, { 이름: 'unmet29', 집: path.join(root, 'u29') }];
  const 몫 = { 주간: 0.95, 다섯시간: 0.95 };
  const 확인한 = [];
  const 고름 = (때) => {
    process.env.SYNK_GEMINI_SUB_NOW = `${때}+09:00`;
    return 계정.고르기({ 지금: Date.parse(`${때}+09:00`), 목록, 역할: '기본', 읽기: () => 몫, 기본있음: () => true,
      확인하기: (a) => { 확인한.push(a.이름); return { 확인: true, 몫 }; }, 부르는중: 안붐빔 });
  };
  assert.equal(고름('2027-01-03T23:59:00').이름, 'yuhobuilds', '끝나기 전에는 해지한 계정도 남은 기간을 쓴다');
  확인한.length = 0;
  assert.equal(고름('2027-01-04T00:00:00').이름, 'unmet29');
  assert.ok(!확인한.includes('yuhobuilds'), `끝난 계정은 몫도 읽지 않는다: ${확인한.join(',')}`);
  process.env.SYNK_AGY_ACCOUNT = 'yuhobuilds';
  assert.equal(고름('2027-01-04T00:00:00').이름, 'yuhobuilds', '직접 지정은 그대로');
});

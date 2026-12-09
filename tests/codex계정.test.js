/* codex계정 — 한도에 막힌 굽기 계정은 건너뛰고 다음 계정으로 다시 부른다. 본 계정으로는 넘어가지 않는다.
 * 가짜 codex(CODEX_BIN)와 임시 폴더(CODEX_BAKE_DIR)만 쓴다. 실제 ~/.codex·계정은 읽지 않는다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const 도구 = path.join(REPO, 'tools', 'codex계정.js');
const { 풀리는시각, 코덱스오류, 한도문구 } = require(도구);

/* 한도 오류 문장은 codex-cli 0.163 꼴(굽은 따옴표)이다. 이 파일은 한도 문구를 일부러 담는다 —
 * 굽기가 이 파일을 읽어도 계정을 「막힘」으로 적지 않는다는 것이 ⑥·⑦이 지키는 일이다.
 * 풀리는 시각은 먼 앞날(2099)로 둔다 — 실제 시계와 견주는 ①이 그 시각이 지나면 막힌 계정을 「풀렸다」고 다시 불러 깨진다
 * (10-21 2026판이 15:40 UTC부터 master CI를 빨갛게 했다). */
const 한도 = "You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings to buy credits or try again at Oct 21st, 2099 3:40 PM.";

/* 폴더 이름이 bake1이면 한도, bake3이면 로그인 풀림, quote는 한도 문구를 인용한 성공,
 * quotefail은 한도 문구를 인용한 뒤 다른 오류로 실패, json은 --json 사건으로 한도, 그 밖은 성공 */
const 가짜 = `
const home = require('path').basename(process.env.CODEX_HOME || '');
const 한도 = ${JSON.stringify(한도)};
const 머리 = () => console.error('OpenAI Codex v0.163.0\\n--------\\nmodel: gpt-6.1-sol\\n--------\\nuser\\n' + input);
let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  if (home === 'bake1') {
    머리();
    console.error('2026-10-17T06:50:38.341157Z ERROR codex_api::endpoint::responses: usage_limit_reached');
    console.error('ERROR: ' + 한도 + '\\nERROR: ' + 한도);
    process.exit(1);
  }
  if (home === 'bake3') {
    /* 0.163 실측 꼴: 다시 잇기 줄 뒤 마지막 오류가 401 */
    머리();
    console.error('2026-10-17T06:50:38.341157Z ERROR codex_api::endpoint::responses_websocket: failed to connect to websocket: HTTP error: 401 Unauthorized');
    console.error('ERROR: Reconnecting... 5/5');
    const 끝 = 'ERROR: unexpected status 401 Unauthorized: Missing bearer or basic authentication in header, url: https://api.openai.com/v1/responses';
    console.error(끝 + '\\n' + 끝);
    process.exit(1);
  }
  if (home === 'quote' || home === 'quotefail') {
    머리();
    console.error('exec\\nGet-Content docs/현장노트/그림_굽기_오리기.md\\n succeeded in 12ms:\\n- 증상: ' + 한도 + '\\nERROR: ' + 한도 + '\\nusage_limit_reached\\ncodex\\n노트에 따르면 ' + 한도);
    if (home === 'quotefail') { console.error('ERROR: stream disconnected before completion: error sending request'); process.exit(1); }
    console.log('노트 답: ' + 한도 + ' (usage_limit_reached)');
    return;
  }
  if (home === 'json') {
    console.log(JSON.stringify({ type: 'thread.started', thread_id: 't' }));
    console.log(JSON.stringify({ type: 'item.completed', item: { type: 'command_execution', aggregated_output: 'ERROR: ' + 한도.replace('Oct 21st', 'Oct 30th') } }));
    console.log(JSON.stringify({ type: 'error', message: 한도 }));
    console.log(JSON.stringify({ type: 'turn.failed', error: { message: 한도 } }));
    process.exit(1);
  }
  console.log('done[' + home + '] ' + input.length + ' ' + process.argv.slice(2).join(' '));
});
`;

function 판(계정들) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'codex계정-'));
  const bin = path.join(뿌리, 'fake-codex.js');
  fs.writeFileSync(bin, 가짜);
  if (계정들) fs.writeFileSync(path.join(뿌리, '계정.json'), JSON.stringify({ 계정: 계정들 }));
  const 부르기 = () => {
    const env = { ...process.env, CODEX_BAKE_DIR: 뿌리, CODEX_BIN: bin };
    delete env.CODEX_HOME;
    return spawnSync(process.execPath, [도구, 'exec', '--skip-git-repo-check', '-'], { input: 'hello', env, encoding: 'utf8' });
  };
  const 장부 = () => JSON.parse(fs.readFileSync(path.join(뿌리, '계정.json'), 'utf8')).계정;
  return { 부르기, 장부 };
}

test('① 한도에 막힌 계정은 풀리는 시각을 적고 다음 계정으로 다시 부른다', () => {
  const { 부르기, 장부 } = 판([{ 이름: 'bake1' }, { 이름: 'bake2' }]);
  const r = 부르기();
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\[bake2\] 5 exec --skip-git-repo-check -/);
  assert.match(r.stderr, /bake1 한도 — 10-21 15:40에 풀림/);
  assert.strictEqual(장부()[0].막힘까지, new Date(2099, 9, 21, 15, 40).getTime());
  assert.ok(장부()[1].마지막사용 > 0);

  /* 두 번째에는 막힌 계정을 부르지 않고 바로 다음 계정으로 간다 */
  const r2 = 부르기();
  assert.strictEqual(r2.status, 0);
  assert.doesNotMatch(r2.stderr, /한도/);
});

test('② 모두 막히면 본 계정으로 넘어가지 않고 3으로 끝난다', () => {
  const { 부르기 } = 판([{ 이름: 'bake1' }]);
  const r = 부르기();
  assert.strictEqual(r.status, 3);
  assert.doesNotMatch(r.stdout, /done/);
  assert.match(r.stderr, /본 계정 폴더\(~\/\.codex\)로는 넘어가지 않는다/);
});

test('②-1 예비는 장부 앞에 있어도 다른 계정이 모두 막혔을 때만 쓴다', () => {
  const 넉넉 = 판([{ 이름: 'spare', 예비: true }, { 이름: 'bake1' }, { 이름: 'bake2' }]);
  const r = 넉넉.부르기();
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /done\[bake2\]/);
  assert.doesNotMatch(r.stderr, /예비/);

  const 빠듯 = 판([{ 이름: 'spare', 예비: true }, { 이름: 'bake1' }]);
  const r2 = 빠듯.부르기();
  assert.strictEqual(r2.status, 0);
  assert.match(r2.stdout, /done\[spare\]/);
  assert.match(r2.stderr, /보조 계정이 모두 막혀 예비 spare/);
});

test('③ 로그인이 풀린 계정은 표시하고 건너뛴다', () => {
  const { 부르기, 장부 } = 판([{ 이름: 'bake3' }, { 이름: 'bake2' }]);
  const r = 부르기();
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /done\[bake2\]/);
  assert.strictEqual(장부()[0].로그인필요, true);
});

test('④ 굽기 계정이 하나도 없으면 예전처럼 본 계정으로 부른다', () => {
  const { 부르기 } = 판(null);
  const r = 부르기();
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /done\[\] 5/);
  assert.match(r.stderr, /굽기 계정이 아직 없다/);
});

test('④-1 굽기 뿌리가 정션이면 codex에는 정션을 푼 실제 자리를 CODEX_HOME으로 넘긴다(11-14 PC 멈춤)', (t) => {
  const 실제 = fs.mkdtempSync(path.join(os.tmpdir(), 'codex계정-실제-'));
  const 연결 = path.join(os.tmpdir(), `codex계정-연결-${process.pid}-${Date.now()}`);
  fs.symlinkSync(실제, 연결, 'junction');
  t.after(() => {
    try { fs.unlinkSync(연결); } catch { fs.rmdirSync(연결); }   // 연결만 지운다 — 실제 폴더는 아래에서 따로
    fs.rmSync(실제, { recursive: true, force: true });
  });
  const bin = path.join(실제, 'fake-codex.js');
  fs.writeFileSync(bin, "process.stdin.resume(); process.stdin.on('end', () => console.log('home=' + process.env.CODEX_HOME));");
  fs.writeFileSync(path.join(실제, '계정.json'), JSON.stringify({ 계정: [{ 이름: 'bake2' }] }));
  const env = { ...process.env, CODEX_BAKE_DIR: 연결, CODEX_BIN: bin };
  delete env.CODEX_HOME;
  const r = spawnSync(process.execPath, [도구, 'exec', '--skip-git-repo-check', '-'], { input: 'hi', env, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  const home = (r.stdout.match(/home=(.*)/) || [])[1]?.trim();
  assert.strictEqual(home, path.join(fs.realpathSync.native(실제), 'bake2'));
  assert.ok(!home.startsWith(연결), home);
});

test('⑤ 풀리는 시각 — 날짜 있는 꼴·시각만·남은 시간', () => {
  const 지금 = new Date(2026, 9, 17, 16, 0);
  assert.strictEqual(풀리는시각('try again at Oct 21st, 2026 3:40 PM.', 지금), new Date(2026, 9, 21, 15, 40).getTime());
  assert.strictEqual(풀리는시각('or try again at 5:05 PM.', 지금), new Date(2026, 9, 17, 17, 5).getTime());
  assert.strictEqual(풀리는시각('or try again at 9:00 AM.', 지금), new Date(2026, 9, 18, 9, 0).getTime());
  assert.strictEqual(풀리는시각('try again in 2 hours 5 minutes.', 지금), 지금.getTime() + 2 * 36e5 + 5 * 6e4);
  assert.strictEqual(풀리는시각('something else', 지금), null);
  assert.ok(한도문구.test("You've hit your usage limit."));
  assert.ok(한도문구.test(한도));
});

test('⑥ 성공한 실행은 출력에 한도 문구가 있어도 막힘으로 적지 않고 다시 부르지 않는다', () => {
  const { 부르기, 장부 } = 판([{ 이름: 'quote' }, { 이름: 'bake2' }]);
  const r = 부르기();
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /노트 답: /);
  assert.doesNotMatch(r.stdout, /done\[bake2\]/);
  assert.doesNotMatch(r.stderr, /\[codex계정\] quote 한도/);
  assert.ok(!(장부()[0].막힘까지 > 0));
  assert.ok(장부()[0].마지막사용 > 0);
  assert.strictEqual(장부().find((a) => a.이름 === 'bake2').마지막사용, undefined);
});

test('⑦ 실패한 실행도 모델 출력 속 한도 문구로는 막지 않는다 — Codex의 마지막 오류가 실패한 까닭이다', () => {
  const { 부르기, 장부 } = 판([{ 이름: 'quotefail' }, { 이름: 'bake2' }]);
  const r = 부르기();
  assert.strictEqual(r.status, 1);
  assert.doesNotMatch(r.stdout, /done\[bake2\]/);
  assert.doesNotMatch(r.stderr, /\[codex계정\] quotefail (한도|로그인)/);
  assert.ok(!(장부()[0].막힘까지 > 0));
  assert.ok(!장부()[0].로그인필요);
});

test('⑧ --json 실행의 한도 사건(error·turn.failed)은 막힘으로 적고 다음 계정으로 간다', () => {
  const { 부르기, 장부 } = 판([{ 이름: 'json' }, { 이름: 'bake2' }]);
  const r = 부르기();
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\[bake2\]/);
  /* 명령 출력(item.completed) 속 다른 날짜가 아니라 한도 사건의 날짜를 읽는다 */
  assert.strictEqual(장부()[0].막힘까지, new Date(2099, 9, 21, 15, 40).getTime());
});

test('⑨ Codex 오류 문장 — ERROR:/Error: 줄과 --json 사건만, 차례대로', () => {
  assert.deepStrictEqual(코덱스오류({
    출력: `노트 답: ${한도}\n{"type":"item.completed","item":{"text":"x"}}\n{"type":"error","message":"a"}\n{"type":"turn.failed","error":{"message":"b"}}\n{깨진 줄`,
    오류: `user\n- 증상: ${한도}\n  ERROR: 들여쓴 줄\n2026-10-17T06:50:38Z ERROR codex_api: 추적 줄\nERROR: Reconnecting... 1/5\nERROR: ${한도}\nError: Not logged in`,
  }), ['Reconnecting... 1/5', 한도, 'Not logged in', 'a', 'b']);
  assert.deepStrictEqual(코덱스오류({}), []);
  /* 색을 강제한 출력 */
  assert.deepStrictEqual(코덱스오류({ 오류: `\x1b[31mERROR:\x1b[0m ${한도}` }), [한도]);
});

test('⑩ exec가 화면에 내는 안내 줄의 계정 메일은 앞 두 글자만 보인다 — 굽기 로그가 공개 저장소에 올라가도 메일이 통째로 남지 않게', () => {
  const { 메일가림 } = require('../tools/codex계정.js');
  assert.strictEqual(메일가림('bakeaccount@example.com'), 'ba***@example.com');
  assert.strictEqual(메일가림('a@example.com'), 'a***@example.com');
  assert.strictEqual(메일가림(''), '');
  assert.strictEqual(메일가림(undefined), '');
  /* 안내 줄 둘(쓸 계정 없음 · 예비로 굽는다)이 가린 값을 쓴다 */
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'codex계정.js'), 'utf8');
  const 안내줄 = 글.split('\n').filter((l) => l.includes('process.stderr.write') || l.includes('const 줄들 = 순서.map'));
  assert.ok(안내줄.length >= 3, `안내 줄을 못 찾았다: ${안내줄.length}`);
  for (const l of 안내줄) assert.ok(!l.includes('{a.메일') && !l.includes('{후보.메일'), `메일을 그대로 찍는 줄: ${l.trim().slice(0, 80)}`);
});

/* ── 묵은 막힘(12-03) — 장부의 「막힘까지」가 미래여도 실시간 한도가 열려 있으면 지우고 다시 쓴다 ─────────────── */

const { 한도판정 } = require(도구);
const 창 = (세션, 주간) => ({ primary: { usedPercent: 세션, windowDurationMins: 300, resetsAt: null }, secondary: { usedPercent: 주간, windowDurationMins: 10080, resetsAt: null } });

test('⑪ 한도판정 — 오류 · 일반 사용 막힘 · 한도 도달 표시 · 지출 상한 · 창 없음 · 100%면 열리지 않았다고 본다', () => {
  assert.strictEqual(한도판정({ rateLimits: 창(30, 99.9) }), true);
  assert.strictEqual(한도판정({ rateLimitsByLimitId: { codex: 창(0, 10) } }), true, 'rateLimitsByLimitId의 첫 꼴도 읽는다');
  assert.strictEqual(한도판정({ rateLimits: { secondary: { usedPercent: 20, windowDurationMins: 10080 } } }), true, '창이 하나뿐이어도 그 창이 열려 있으면 연다');
  assert.strictEqual(한도판정({ rateLimits: 창(30, 100) }), false, '주간 100%');
  assert.strictEqual(한도판정({ rateLimits: 창(100, 20) }), false, '5시간 100%');
  assert.strictEqual(한도판정({ rateLimits: 창(10, 10), ordinaryUsageAllowed: false }), false);
  assert.strictEqual(한도판정({ rateLimits: { ...창(10, 10), rateLimitReachedType: 'weekly' } }), false);
  assert.strictEqual(한도판정({ rateLimits: { ...창(10, 10), spendControlReached: true } }), false);
  assert.strictEqual(한도판정({ rateLimits: {} }), false, '창 없음');
  assert.strictEqual(한도판정({ rateLimits: { primary: { windowDurationMins: 300 } } }), false, '사용률이 수가 아님');
  assert.strictEqual(한도판정({}), false);
  assert.strictEqual(한도판정({ error: { message: 'not logged in' } }), false, '오류 응답');
  assert.strictEqual(한도판정({ error: { message: 'x' }, rateLimits: 창(1, 1) }), false);
  assert.strictEqual(한도판정(undefined), false, '시간 안에 못 받음');
  assert.strictEqual(한도판정(null), false);
});

/* exec와 app-server를 모두 흉내 내는 가짜 codex. 폴더 이름이 open이면 실시간 한도가 열려 있고, full이면 주간 100%,
 * noorg이면 일반 사용이 막혀 있다(ordinaryUsageAllowed: false). bake1은 실행하면 한도로 실패한다. 부른 차례를 FAKE_LOG에 적는다.
 * 기다리는 사이 장부가 바뀌는 경우(12-03 GA4 · GA5): race는 한도를 답하기 전에 자기 장부 칸에 새 막힘(막힘까지 · 막힌때)을 적고 「열림」을 답한다,
 * race2는 막힌때만 새로 적고 「열림」을 답한다, slow는 late 계정의 막힘을 곧 지나는 시각으로 적은 뒤 그 시각이 지나고서야 「막힘」을 답한다.
 * wait로 시작하는 폴더는 FAKE_EXPIRE(쉼표 목록)의 계정 막힘을 곧 지나는 시각으로 적은 뒤 그 시각이 지나고서야 답한다 — waitopen은 「열림」, 그 밖은 「막힘」(2차 GA5).
 * 마친 뒤 쓰기(12-09): stray는 한도 답 바로 뒤에 같은 쓰기로 id 0 줄을 하나 더 보낸다, gone은 initialize와 첫 account/read에만 답하고
 * 나머지는 읽지 않은 채 끝난다, early는 exec에서 표준입력을 읽지 않고 곧바로 로그인 오류로 끝난다. */
const 가짜실시간 = `
const fs = require('fs');
const home = require('path').basename(process.env.CODEX_HOME || '');
const 한도 = ${JSON.stringify(한도)};
const args = process.argv.slice(2);
const 적기 = (s) => fs.appendFileSync(process.env.FAKE_LOG, s + '\\n');
const 창 = ${창.toString()};
const 장부파일 = require('path').join(process.env.CODEX_BAKE_DIR, '계정.json');
const 장부고침 = (이름, 고침) => {
  const j = JSON.parse(fs.readFileSync(장부파일, 'utf8'));
  Object.assign(j.계정.find((a) => a.이름 === 이름), 고침);
  fs.writeFileSync(장부파일, JSON.stringify(j));
};
if (args[0] === 'app-server') {
  적기('app-server ' + home);
  const 한도답 = { open: { rateLimits: 창(12, 40) }, full: { rateLimits: 창(20, 100) }, noorg: { rateLimits: 창(5, 5), ordinaryUsageAllowed: false } }[home] || { rateLimits: 창(100, 100) };
  let 버퍼 = '';
  process.stdin.on('data', (d) => {
    버퍼 += d;
    let i;
    while ((i = 버퍼.indexOf('\\n')) >= 0) {
      const 줄 = 버퍼.slice(0, i); 버퍼 = 버퍼.slice(i + 1);
      let m; try { m = JSON.parse(줄); } catch { continue; }
      const 답 = (result) => console.log(JSON.stringify({ id: m.id, result }));
      if (m.id === 0) console.log(JSON.stringify({ id: 0, result: {} }));
      else if (m.method === 'account/rateLimits/read' && home === 'stray') process.stdout.write(JSON.stringify({ id: m.id, result: { rateLimits: 창(12, 40) } }) + '\\n' + JSON.stringify({ id: 0, result: {} }) + '\\n');
      else if (m.method === 'account/read' && home === 'gone') { process.stdin.pause(); process.stdout.write(JSON.stringify({ id: m.id, result: { account: { email: home + 'acct@example.com', planType: 'pro' } } }) + '\\n', () => process.exit(0)); return; }
      else if (m.method === 'account/read') console.log(JSON.stringify({ id: m.id, result: { account: { email: home + 'acct@example.com', planType: 'pro' } } }));
      else if (m.method === 'account/rateLimits/read' && home === 'race') { 장부고침('race', { 막힘까지: new Date(2099, 0, 1, 0, 1).getTime(), 막힌때: 2 }); 답({ rateLimits: 창(12, 40) }); }
      else if (m.method === 'account/rateLimits/read' && home === 'race2') { 장부고침('race2', { 막힌때: 2 }); 답({ rateLimits: 창(12, 40) }); }
      else if (m.method === 'account/rateLimits/read' && home === 'slow') { 장부고침('late', { 막힘까지: Date.now() + 300 }); setTimeout(() => 답({ rateLimits: 창(20, 100) }), 900); }
      else if (m.method === 'account/rateLimits/read' && home.startsWith('wait')) {
        for (const 이름 of (process.env.FAKE_EXPIRE || '').split(',').filter(Boolean)) 장부고침(이름, { 막힘까지: Date.now() + 300 });
        setTimeout(() => 답({ rateLimits: home === 'waitopen' ? 창(12, 40) : 창(20, 100) }), 900);
      }
      else if (m.method === 'account/rateLimits/read') console.log(JSON.stringify({ id: m.id, result: 한도답 }));
    }
  });
} else {
  if (home === 'early') { 적기('exec early'); console.error('ERROR: Not logged in. Please log in'); process.exit(1); }
  let input = '';
  process.stdin.on('data', (d) => { input += d; });
  process.stdin.on('end', () => {
    적기('exec ' + home);
    if (home === 'bake1') { console.error('ERROR: ' + 한도); process.exit(1); }
    console.log('done[' + home + '] ' + input.length);
  });
}
`;
const 먼날 = new Date(2099, 0, 1).getTime();

function 실시간판(t, 계정들, 덧env = {}) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'codex계정-실시간-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const bin = path.join(뿌리, 'fake-codex.js');
  const 기록 = path.join(뿌리, 'log.txt');
  fs.writeFileSync(bin, 가짜실시간);
  fs.writeFileSync(path.join(뿌리, '계정.json'), JSON.stringify({ 계정: 계정들 }));
  const env = { ...process.env, CODEX_BAKE_DIR: 뿌리, CODEX_BIN: bin, FAKE_LOG: 기록, CODEX_CHECK_TIMEOUT_MS: '20000', ...덧env };
  delete env.CODEX_HOME;
  const 부르기 = (인자 = ['exec', '--skip-git-repo-check', '-']) => spawnSync(process.execPath, [도구, ...인자], { input: 'hello', env, encoding: 'utf8', timeout: 120000 });
  const 장부 = () => JSON.parse(fs.readFileSync(path.join(뿌리, '계정.json'), 'utf8')).계정;
  const 차례 = () => (fs.existsSync(기록) ? fs.readFileSync(기록, 'utf8').split('\n').filter(Boolean) : []);
  /* 장부 잠금(계정.json.lock)과 장부 임시 파일(.tmp)이 남지 않았는가 */
  const 찌꺼기 = () => fs.readdirSync(뿌리).filter((f) => f.endsWith('.lock') || f.endsWith('.tmp'));
  return { 부르기, 장부, 차례, 찌꺼기, 뿌리, env };
}

test('⑫ exec — 막히지 않은 보조 계정이 있으면 app-server를 부르지 않고, 없으면 묵은 막힘을 실시간으로 다시 봐서 예비보다 먼저 쓴다(메일은 가린다)', (t) => {
  const 넉넉 = 실시간판(t, [{ 이름: 'open', 메일: 'openacct@example.com', 막힘까지: 먼날 }, { 이름: 'bake2' }]);
  const r0 = 넉넉.부르기();
  assert.strictEqual(r0.status, 0, r0.stderr);
  assert.match(r0.stdout, /done\[bake2\]/);
  assert.deepStrictEqual(넉넉.차례(), ['exec bake2'], '막히지 않은 계정이 있으면 다시 보지 않는다');
  assert.strictEqual(넉넉.장부()[0].막힘까지, 먼날);

  const { 부르기, 장부, 차례 } = 실시간판(t, [
    { 이름: 'spare', 메일: 'spareacct@example.com', 예비: true },
    { 이름: 'open', 메일: 'openacct@example.com', 막힘까지: 먼날, 막힌때: 1 },
  ]);
  const r = 부르기();
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\[open\] 5/);
  assert.deepStrictEqual(차례(), ['app-server open', 'exec open']);
  assert.match(r.stderr, /\[codex계정\] open\(op\*\*\*@example\.com\) 묵은 막힘 해제 — 실시간 한도가 열려 다시 쓴다/);
  assert.doesNotMatch(r.stderr, /openacct@example\.com/, '메일을 통째로 찍지 않는다');
  assert.doesNotMatch(r.stderr, /예비/, '보조 계정이 열렸으니 예비로 넘어가지 않는다');
  const 열린 = 장부().find((a) => a.이름 === 'open');
  assert.strictEqual(열린.막힘까지, null);
  assert.ok(열린.마지막사용 > 0);
});

test('⑬ exec — 실시간으로도 100%이거나 일반 사용이 막혔으면 막힘을 그대로 두고 예비로, 예비도 없으면 3으로 끝난다', (t) => {
  const { 부르기, 장부, 차례 } = 실시간판(t, [
    { 이름: 'full', 막힘까지: 먼날 }, { 이름: 'noorg', 막힘까지: 먼날 }, { 이름: 'spare', 메일: 'spareacct@example.com', 예비: true },
  ]);
  const r = 부르기();
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\[spare\]/);
  assert.match(r.stderr, /보조 계정이 모두 막혀 예비 spare\(sp\*\*\*@example\.com\)/);
  assert.deepStrictEqual(차례(), ['app-server full', 'app-server noorg', 'exec spare']);
  assert.doesNotMatch(r.stderr, /묵은 막힘 해제/);
  for (const 이름 of ['full', 'noorg']) assert.strictEqual(장부().find((a) => a.이름 === 이름).막힘까지, 먼날);

  const 없음 = 실시간판(t, [{ 이름: 'full', 막힘까지: 먼날 }]);
  const r2 = 없음.부르기();
  assert.strictEqual(r2.status, 3);
  assert.doesNotMatch(r2.stdout, /done/);
  assert.deepStrictEqual(없음.차례(), ['app-server full'], '한 번만 다시 본다');
  assert.strictEqual(없음.장부()[0].막힘까지, 먼날);

  /* 보조 계정을 다 다시 봐도 막혀 있으면, 막혀 있던 예비도 다시 본다 — 층 차례는 보조 → 예비 */
  const 예비만열림 = 실시간판(t, [{ 이름: 'open', 예비: true, 막힘까지: 먼날 }, { 이름: 'full', 막힘까지: 먼날 }]);
  const r3 = 예비만열림.부르기();
  assert.strictEqual(r3.status, 0, r3.stderr);
  assert.deepStrictEqual(예비만열림.차례(), ['app-server full', 'app-server open', 'exec open']);

  /* 이번 굽기에서 실행해 본 계정(한도로 실패)은 다시 보지 않는다 */
  const 이번실패 = 실시간판(t, [{ 이름: 'bake1' }]);
  const r4 = 이번실패.부르기();
  assert.strictEqual(r4.status, 3);
  assert.deepStrictEqual(이번실패.차례(), ['exec bake1']);
});

test('⑭ 계정 표(인자 없음) — 묵은 막힘은 실시간 한도가 열려 있으면 지우고 「묵은 막힘 해제」로 보인다, 100%면 그대로', (t) => {
  const { 부르기, 장부 } = 실시간판(t, [{ 이름: 'open', 막힘까지: 먼날 }, { 이름: 'full', 막힘까지: 먼날 }]);
  const r = 부르기([]);
  assert.strictEqual(r.status, 0, r.stderr);
  const 줄 = (이름) => r.stdout.split('\n').find((l) => l.startsWith(이름));
  assert.match(줄('open'), /openacct@example\.com .*주간 40%.* · 묵은 막힘 해제$/);
  assert.doesNotMatch(줄('open'), /막힘 \d/);
  assert.match(줄('full'), /주간 100% · 막힘 01-01 00:00까지$/);
  assert.strictEqual(장부().find((a) => a.이름 === 'open').막힘까지, null);
  assert.strictEqual(장부().find((a) => a.이름 === 'full').막힘까지, 먼날);
});

test('⑮ 종료 3 안내는 모든 계정이 한도인지, 로그인 필요 · 실패가 섞였는지 밝힌다 — 부르는 쪽이 「모두 한도」일 때만 API 크레딧으로 잇는다(12-03 GA1)', () => {
  const 한도만 = 판([{ 이름: 'bake1', 메일: 'bakeone@example.com' }]);
  const r = 한도만.부르기();
  assert.strictEqual(r.status, 3);
  assert.match(r.stderr, /\[codex계정\] 쓸 수 있는 굽기 계정이 없다\(모두 한도\)\. 본 계정 폴더\(~\/\.codex\)로는 넘어가지 않는다/);
  assert.match(r.stderr, /bake1 ba\*\*\*@example\.com — 10-21 15:40에 풀림/);

  const 섞임 = 판([{ 이름: 'bake1' }, { 이름: 'bake3', 메일: 'bakethree@example.com' }]);
  const r2 = 섞임.부르기();
  assert.strictEqual(r2.status, 3);
  assert.match(r2.stderr, /쓸 수 있는 굽기 계정이 없다\(로그인 필요·실패 포함\)/);
  assert.doesNotMatch(r2.stderr, /\(모두 한도\)/);
  assert.match(r2.stderr, /bake3 ba\*\*\*@example\.com — 로그인 필요/);
  assert.doesNotMatch(r2.stderr, /bakethree@example\.com/, '메일은 가린다');
});

test('⑯ 묵은 막힘 지우기는 묻기 전에 읽은 막힘이 장부에 그대로일 때만 — 기다리는 사이 다른 굽기가 적은 새 막힘은 덮지 않는다(exec · 계정 표, 12-03 GA4)', (t) => {
  const 새막힘 = new Date(2099, 0, 1, 0, 1).getTime();
  /* exec: race는 「열림」을 답하지만 그사이 장부에 새 막힘이 적혔다 — 지우지 않고, 다른 계정이 없으니 3 */
  const 굽기 = 실시간판(t, [{ 이름: 'race', 메일: 'raceacct@example.com', 막힘까지: 먼날, 막힌때: 1 }]);
  const r = 굽기.부르기();
  assert.strictEqual(r.status, 3, r.stderr);
  assert.deepStrictEqual(굽기.차례(), ['app-server race'], '다시 보기는 한 번이고 실행하지 않는다');
  assert.doesNotMatch(r.stderr, /묵은 막힘 해제/);
  assert.deepStrictEqual([굽기.장부()[0].막힘까지, 굽기.장부()[0].막힌때], [새막힘, 2]);

  /* 막힌때만 새로 적혀도(같은 풀리는 시각의 새 한도) 지우지 않는다 */
  const 때만 = 실시간판(t, [{ 이름: 'race2', 막힘까지: 먼날, 막힌때: 1 }]);
  const r2 = 때만.부르기();
  assert.strictEqual(r2.status, 3, r2.stderr);
  assert.deepStrictEqual([때만.장부()[0].막힘까지, 때만.장부()[0].막힌때], [먼날, 2]);

  /* 계정 표: 지우지 않고 장부의 지금 막힘을 보인다 */
  const 표 = 실시간판(t, [{ 이름: 'race', 막힘까지: 먼날, 막힌때: 1 }]);
  const r3 = 표.부르기([]);
  assert.strictEqual(r3.status, 0, r3.stderr);
  const 줄 = r3.stdout.split('\n').find((l) => l.startsWith('race'));
  assert.match(줄, / · 막힘 01-01 00:01까지$/);
  assert.doesNotMatch(줄, /묵은 막힘 해제/);
  assert.deepStrictEqual([표.장부()[0].막힘까지, 표.장부()[0].막힌때], [새막힘, 2]);

  /* 견주고 쓰는 일은 장부 잠금 안에서 했고, 끝나면 잠금 · 임시 파일이 남지 않는다(2차 GA4) */
  for (const 판 of [굽기, 때만, 표]) assert.deepStrictEqual(판.찌꺼기(), []);
});

test('⑰ 다른 계정을 다시 보는 사이 앞서 본 계정의 막힘이 지나면 3으로 끝내지 않고 그 계정을 골라 굽는다(12-03 GA5)', (t) => {
  /* late는 실시간으로도 막혀 있다(100%). slow를 다시 보는 동안 late의 「막힘까지」가 지난다 */
  const { 부르기, 장부, 차례 } = 실시간판(t, [{ 이름: 'late', 막힘까지: 먼날 }, { 이름: 'slow', 막힘까지: 먼날 }]);
  const r = 부르기();
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\[late\] 5/);
  assert.deepStrictEqual(차례(), ['app-server late', 'app-server slow', 'exec late'], '다시 본 계정은 또 묻지 않는다');
  assert.ok(장부().find((a) => a.이름 === 'late').마지막사용 > 0);
  assert.strictEqual(장부().find((a) => a.이름 === 'slow').막힘까지, 먼날);
});

test('⑱ 장부 잠금 — 남의 잠금은 풀릴 때까지 기다렸다 쓰고, 끝내 못 잡거나 깨진 잠금(null)이면 5초 뒤 멈추며 남의 잠금은 지우지 않는다(3차 GA1 · GA3 · GA5)', async (t) => {
  const { spawn } = require('node:child_process');
  const 잠금 = (판) => path.join(판.뿌리, '계정.json.lock');

  /* 살아 있는 주인(이 시험)이 쥐고 있으면 exec를 마치고도 장부를 쓰지 않고 기다리다, 풀리면 쓴다 */
  const 판 = 실시간판(t, [{ 이름: 'bake2' }]);
  fs.writeFileSync(잠금(판), `${process.pid}-fixture-lock`);
  const 끝 = new Promise((resolve) => {
    const c = spawn(process.execPath, [도구, 'exec', '--skip-git-repo-check', '-'], { env: 판.env, stdio: ['pipe', 'pipe', 'pipe'] });
    let 오류 = '';
    c.stderr.on('data', (d) => { 오류 += d; });
    c.on('close', (code) => resolve({ code, 오류 }));
    c.stdin.end('hello');
  });
  const 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 200 && !판.차례().includes('exec bake2'); i++) await 쉬기(25);
  assert.deepStrictEqual(판.차례(), ['exec bake2']);
  await 쉬기(400);
  assert.strictEqual(판.장부()[0].마지막사용, undefined, '잠금이 쥐여 있는 동안에는 장부를 쓰지 않는다');
  fs.rmSync(잠금(판));
  const r = await 끝;
  assert.strictEqual(r.code, 0, r.오류);
  assert.ok(판.장부()[0].마지막사용 > 0, '잠금이 풀리면 쓴다');
  assert.deepStrictEqual(판.찌꺼기(), []);

  /* 끝내 풀리지 않거나 내용이 null로 깨져 있어도 무한 반복하지 않고 5초 뒤 멈추며 남의 잠금은 건드리지 않는다 */
  for (const 남잠금 of [`${process.pid}-held`, 'null']) {
    const 막힘판 = 실시간판(t, [{ 이름: 'bake2' }]);
    fs.writeFileSync(잠금(막힘판), 남잠금);
    const r2 = 막힘판.부르기();
    assert.strictEqual(r2.status, 1, r2.stderr);
    assert.match(r2.stderr, /장부 잠금\(계정\.json\.lock\)을 5초 안에 잡지 못했다/);
    assert.strictEqual(막힘판.장부()[0].마지막사용, undefined);
    assert.strictEqual(fs.readFileSync(잠금(막힘판), 'utf8'), 남잠금, '남의 잠금을 지우지 않는다');
  }
});

test('⑲ 예비의 실시간 한도를 기다리는 사이 보조 계정의 막힘이 지나면, 예비가 열려 있어도 그 보조 계정을 먼저 고른다(2차 GA5)', (t) => {
  /* 예비 waitopen의 묵은 막힘을 풀어 돌려주기 직전 — late의 막힘이 그사이 지났다 */
  const 풀린예비 = 실시간판(t, [
    { 이름: 'late', 메일: 'lateacct@example.com', 막힘까지: 먼날 },
    { 이름: 'waitopen', 메일: 'waitacct@example.com', 예비: true, 막힘까지: 먼날, 막힌때: 1 },
  ], { FAKE_EXPIRE: 'late' });
  const r = 풀린예비.부르기();
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /done\[late\] 5/);
  assert.deepStrictEqual(풀린예비.차례(), ['app-server late', 'app-server waitopen', 'exec late']);
  assert.match(r.stderr, /그사이 보조 late\(la\*\*\*@example\.com\)의 막힘이 풀려 예비보다 먼저 쓴다/);
  assert.doesNotMatch(r.stderr, /보조 계정이 모두 막혀 예비/);
  assert.strictEqual(풀린예비.장부().find((a) => a.이름 === 'waitopen').막힘까지, null, '이미 푼 예비의 막힘은 그대로 둔다');
  assert.ok(풀린예비.장부().find((a) => a.이름 === 'late').마지막사용 > 0);
  assert.strictEqual(풀린예비.장부().find((a) => a.이름 === 'waitopen').마지막사용, undefined);

  /* 다른 예비를 다시 보는 사이 예비 spare2와 보조 late가 함께 풀렸다 — 열린 예비보다 보조가 먼저다 */
  const 열린예비 = 실시간판(t, [
    { 이름: 'late', 막힘까지: 먼날 },
    { 이름: 'waitshut', 예비: true, 막힘까지: 먼날 },
    { 이름: 'spare2', 예비: true, 막힘까지: 먼날 },
  ], { FAKE_EXPIRE: 'late,spare2' });
  const r2 = 열린예비.부르기();
  assert.strictEqual(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /done\[late\] 5/);
  assert.deepStrictEqual(열린예비.차례(), ['app-server late', 'app-server waitshut', 'exec late']);
  assert.doesNotMatch(r2.stderr, /예비 spare2/);
  assert.deepStrictEqual(열린예비.찌꺼기(), []);
});

test('⑳ 검수전용 성역 격리: 검수전용 계정은 보조·예비 어느 층에서도 굽기(exec)에 쓰지 않고 --검수전용으로 켜고 끈다(2026-12-09)', (t) => {
  const 판 = 실시간판(t, [
    { 이름: 'bake2', 메일: 'sub2@example.com', 막힘까지: 먼날 },
    { 이름: 'bake1', 메일: 'pro1@example.com', 예비: true, 검수전용: true },
  ], { FAKE_LIVE: 'bake2:100,bake1:5' });
  const r = 판.부르기();
  assert.strictEqual(r.status, 3, '보조가 막혀도 검수전용 예비 bake1으로 넘어가지 않고 3으로 종료');
  assert.deepStrictEqual(판.차례(), ['app-server bake2'], '검수전용 계정은 실시간 확인도 실행도 하지 않는다');
  assert.match(r.stderr, /bake1.*검수전용/);
  assert.match(r.stderr, /모두 한도/, '굽기 대상(bake2)만 모두 한도이므로 모두 한도로 판정');

  // --검수전용 해제 → 다시 예비로 굽기 가능, --검수전용 켜기 → 다시 격리
  const off = spawnSync(process.execPath, [도구, '--검수전용', 'bake1', '해제'], { env: 판.env, encoding: 'utf8', windowsHide: true });
  assert.strictEqual(off.status, 0, off.stderr);
  assert.strictEqual(판.장부().find((a) => a.이름 === 'bake1').검수전용, false);

  const on = spawnSync(process.execPath, [도구, '--검수전용', 'bake1'], { env: 판.env, encoding: 'utf8', windowsHide: true });
  assert.strictEqual(on.status, 0, on.stderr);
  assert.strictEqual(판.장부().find((a) => a.이름 === 'bake1').검수전용, true);
  assert.doesNotMatch(on.stdout, /pro1@example\.com/, '검수전용 설정 출력도 메일을 가린다');

  // 20-b) 성역 계정과 동일 메일의 별칭 계정 제외 + 손상된 계정.json에서는 본 계정으로 폴백하지 않고 종료 3
  const 판별칭 = 실시간판(t, [
    { 이름: 'bake1', 메일: 'pro1@example.com', 예비: true, 검수전용: true },
    { 이름: 'alias1', 메일: 'PRO1@example.com' },
  ], { FAKE_LIVE: 'alias1:5,bake1:5' });
  const rAlias = 판별칭.부르기();
  assert.strictEqual(rAlias.status, 3, '성역과 같은 메일의 별칭 계정은 굽기에서 제외');
  assert.deepStrictEqual(판별칭.차례(), [], '성역 동일 메일 별칭은 실행하지 않는다');

  fs.writeFileSync(path.join(판별칭.뿌리, '계정.json'), '{corrupt json');
  const rCorrupt = 판별칭.부르기();
  assert.strictEqual(rCorrupt.status, 3, '손상된 장부는 본 계정으로 넘어가지 않고 종료 3');
  assert.match(rCorrupt.stderr, /손상/);
});

/* 마친 뒤 쓰기(12-09) — 아래 셋은 고치기 전 판에서 이 도구가 통째로 죽었다. end 뒤의 write와 끊긴 파이프에 쓰는 write는 예외를 바로 던지지 않고
 * 표준입력의 비동기 'error'(ERR_STREAM_WRITE_AFTER_END · EPIPE · Windows는 EOF)로 오므로 try/catch가 못 잡고, 처리기가 없으면 잡히지 않은 예외가 된다. */

/** 묻기를 따로 띄운 node에서 불러 { 결과, 끝뒤쓰기 }를 돌려준다 — 고치기 전 판처럼 잡히지 않은 예외로 죽어도 시험은 남는다.
 *  spawn을 감싸 자식 표준입력을 end한 뒤 write를 부른 횟수를 센다 — 오류 처리기가 그 쓰기의 오류를 삼켜도 쓰기 시도는 잡힌다(아스트라 GA1).
 *  단계식은 JS 식 글이다(4MB 값을 명령줄에 싣지 않고 그 안에서 만든다). */
function 묻기따로(판, 이름, 단계식) {
  const 부름 = [
    "const cp = require('child_process');",
    'const 원래 = cp.spawn;',
    'let 끝뒤쓰기 = 0;',
    'cp.spawn = (...인자) => {',
    '  const c = 원래(...인자);',
    '  if (c.stdin) {',
    '    const 쓰기 = c.stdin.write.bind(c.stdin), 끝내기 = c.stdin.end.bind(c.stdin);',
    '    let 닫음 = false;',
    '    c.stdin.end = (...x) => { 닫음 = true; return 끝내기(...x); };',
    '    c.stdin.write = (...x) => { if (닫음) 끝뒤쓰기++; return 쓰기(...x); };',
    '  }',
    '  return c;',
    '};',
    'const { 묻기 } = require(process.argv[1]);',
    `묻기(${JSON.stringify(이름)}, ${단계식}, 20000).then((결과) => console.log(JSON.stringify({ 결과, 끝뒤쓰기 })));`,
  ].join('\n');
  const r = spawnSync(process.execPath, ['-e', 부름, 도구], { env: 판.env, encoding: 'utf8', timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').pop());
}
const 계정답 = (이름) => ({ account: { email: `${이름}acct@example.com`, planType: 'pro' } });

test('㉑ 묻기 — 마지막 답과 같은 덩어리로 줄이 더 와도 마친 뒤에는 닫은 표준입력에 쓰지 않는다(12-09 솔리오 설계 r1 아스트라 검토가 멈춘 결함)', (t) => {
  /* 고치기 전에는 마친 뒤에도 줄 고리가 남은 id 0 줄을 처리해 initialized를 다시 쓰다 ERR_STREAM_WRITE_AFTER_END로 죽었다 */
  const 판 = 실시간판(t, [{ 이름: 'stray' }]);
  const r = 판.부르기([]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /ERR_STREAM_WRITE_AFTER_END/);
  assert.match(r.stdout, /^stray {2}strayacct@example\.com {2}pro {2}주간 40%$/m);
  assert.deepStrictEqual(판.차례(), ['app-server stray']);
  /* 마친 뒤의 쓰기 시도 자체가 없어야 한다 — 마친 뒤 검사를 빼고 오류 처리기만 남긴 판은 여기서 끝뒤쓰기 1로 걸린다 */
  const 답 = 묻기따로(판, 'stray', "[{ method: 'account/read', params: {} }, { method: 'account/rateLimits/read', params: {} }]");
  assert.deepStrictEqual(답, { 결과: [계정답('stray'), { rateLimits: 창(12, 40) }], 끝뒤쓰기: 0 });
});

test('㉒ 묻기 — app-server가 나머지를 읽지 않고 끝나 쓰기가 끊겨도(EPIPE · Windows는 EOF) 죽지 않고 이미 받은 답까지 돌려준다', (t) => {
  /* gone은 첫 단계(account/read)에 답한 뒤 더 읽지 않고 끝난다. 둘째 단계에 파이프 버퍼보다 큰 값을 실어 그 쓰기가 끊긴 파이프에서 실패하게 한다.
   * 고치기 전에는 그 오류로 죽었다. 오류로 마칠 때도 이미 받은 첫 답은 버리지 않는다(아스트라 GA2) */
  const 판 = 실시간판(t, [{ 이름: 'gone' }]);
  const 답 = 묻기따로(판, 'gone', "[{ method: 'account/read', params: {} }, { method: 'account/rateLimits/read', params: { 덧: 'a'.repeat(4 * 1024 * 1024) } }]");
  assert.deepStrictEqual(답, { 결과: [계정답('gone')], 끝뒤쓰기: 0 });
  assert.deepStrictEqual(판.차례(), ['app-server gone']);
});

test('㉓ exec — codex가 지시문을 다 읽기 전에 끝나도(시작하자마자 로그인 오류 등) 죽지 않고 그 계정을 적은 뒤 다음 계정으로 다시 부른다', (t) => {
  /* 고치기 전에는 지시문이 파이프 버퍼보다 크면 남은 쓰기의 오류로 죽어, early에 로그인 필요를 적지 못하고 bake2로도 넘어가지 못했다 */
  const 판 = 실시간판(t, [{ 이름: 'early' }, { 이름: 'bake2' }]);
  const 큰지시문 = 'a'.repeat(4 * 1024 * 1024);
  const r = spawnSync(process.execPath, [도구, 'exec', '--skip-git-repo-check', '-'], { input: 큰지시문, env: 판.env, encoding: 'utf8', timeout: 120000 });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`done\\[bake2\\] ${큰지시문.length}`));
  assert.match(r.stderr, /early 로그인이 풀렸다/);
  assert.deepStrictEqual(판.차례(), ['exec early', 'exec bake2']);
  assert.strictEqual(판.장부().find((a) => a.이름 === 'early').로그인필요, true);
  assert.deepStrictEqual(판.찌꺼기(), []);
});

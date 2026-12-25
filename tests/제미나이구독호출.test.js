'use strict';

/* agy가 답(result 사건)을 내고도 끝나지 않던 일(10-19 긴 검수)을 가짜 agy로 재현한다. 가짜는 SYNK_AGY_BIN
 * (.js → node로 띄움)으로 바꿔 끼우고, 설정은 SYNK_AGY_SETTINGS의 빈 임시 파일만 읽는다.
 * 실제 agy·Google 로그인·API 키는 쓰지 않는다. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const 도구 = path.join(__dirname, '..', 'tools', 'lib', '제미나이구독호출.js');
const 구독 = require(도구);

/* FAKE_AGY_MODE: linger(결과 뒤 손주와 함께 버팀) · exit(결과 뒤 스스로 끝남) · status(SUCCESS 아님, 버팀)
 * · noresult(결과 없이 종료 3) · silent(아무것도 안 내고 버팀) · badline(JSON 아닌 줄, 버팀).
 * 방에 놓인 그림은 모두 연 것으로 사건을 남기고, 진짜 agy처럼 모델 부름(agent_response)을 열기 전과 다 연 뒤에 한 번씩 남긴다. FAKE_AGY_SKIP에 적은 그림은 열지 않고 답한다.
 * FAKE_AGY_LOG에 pid·작업 폴더·인자·받은 글 길이, 손주 pid를 한 줄씩 남긴다. */
const 가짜 = `
const fs = require('fs');
const { spawn } = require('child_process');
const 판 = process.env.FAKE_AGY_MODE;
const 남기 = (값) => fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify(값) + '\\n');
const 사건 = (e) => process.stdout.write(JSON.stringify(e) + '\\n');
const 버티기 = () => setInterval(() => {}, 1000);
const 모델 = process.argv[process.argv.indexOf('--model') + 1];
let 입력 = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { 입력 += d; });
process.stdin.on('end', () => {
  const 글 = JSON.parse(입력).message.content;
  남기({ pid: process.pid, cwd: process.cwd(), argv: process.argv.slice(2), 유료허용: process.env.SYNK_ALLOW_PAID_API ?? null, 글자: 글.length,
    ...(fs.readdirSync('.').some((f) => /^그림/.test(f)) ? { 그림: fs.readdirSync('.').filter((f) => /^그림/.test(f)).sort(), 머리: 글.slice(0, 200) } : {}) });
  if (판 === 'silent') return 버티기();
  if (판 === 'badline') { console.log('새 판이 있습니다'); return 버티기(); }
  사건({ event: 'init', init: { model: 모델 } });
  const 부름 = () => { for (const state of ['ACTIVE', 'DONE']) 사건({ event: 'step_update', step_update: { step_type: 'agent_response', state } }); };
  부름();
  for (const f of fs.readdirSync('.').filter((n) => /^그림/.test(n) && n !== process.env.FAKE_AGY_SKIP)) {
    const 도구 = { step_type: 'tool', tool_name: 'read_file', tool_info: { name: 'read_file', parameters: { ImageOptions: { MediaResolution: 'high' }, Path: require('path').resolve(f) } } };
    for (const state of ['ACTIVE', 'DONE']) 사건({ event: 'step_update', step_update: { ...도구, state } });
  }
  if (판 === 'noresult') { console.error('가짜 오류: 몫을 못 읽었다'); process.exit(3); }
  부름();
  사건({ event: 'result', result: 판 === 'status'
    ? { status: 'ERROR', error: '가짜 몫 초과' }
    : { status: 'SUCCESS', response: '가짜 답 ' + 글.length, usage: { total_tokens: 7 } } });
  if (판 === 'exit') return;
  const 손주 = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
  남기({ 손주: 손주.pid });
  버티기();
});
`;

/* 그림 머리만 있는 시험 그림 — 그림확인이 앞 열두 바이트를 본다 */
const 그림몸 = { png: Buffer.from('89504e470d0a1a0a00000000', 'hex'), jpg: Buffer.from('ffd8ffe000104a4649460001', 'hex'), webp: Buffer.from('RIFF\0\0\0\0WEBP', 'latin1') };

function 무대만들기(모드) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-fake-'));
  const bin = path.join(뿌리, 'fake-agy.js');
  const 설정 = path.join(뿌리, 'settings.json');
  const 로그 = path.join(뿌리, 'fake.log');
  fs.writeFileSync(bin, 가짜);
  fs.writeFileSync(설정, '{}');
  const 남긴것 = () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').split('\n').filter(Boolean).map((s) => JSON.parse(s)) : []);
  return {
    뿌리, bin, 남긴것,
    출력: path.join(뿌리, 'out', 'answer.json'),
    env: { ...process.env, SYNK_AGY_BIN: bin, SYNK_AGY_SETTINGS: 설정, FAKE_AGY_MODE: 모드, FAKE_AGY_LOG: 로그 },
    치우기() {
      for (const 줄 of 남긴것()) {
        for (const pid of [줄.pid, 줄.손주]) if (pid) { try { process.kill(pid, 'SIGKILL'); } catch { /* 이미 끝남 */ } }
      }
      fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    },
  };
}

function 살았나(pid) {
  try { process.kill(pid, 0); } catch { return false; }
  /* 리눅스에서 거둬 가지 않은 좀비는 죽은 것으로 본다 */
  try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return true; }
}
async function 남은프로세스(pids, ms = 5_000) {
  const 끝 = Date.now() + ms;
  while (pids.some(살았나) && Date.now() < 끝) await new Promise((r) => setTimeout(r, 100));
  return pids.filter(살았나);
}

/* 손잡이(CLI)를 부르기와 같은 꼴(stdin 글 → -o 기록)로 띄운다. 비밀 걷기를 보려고 유료 허용 변수를 하나 얹는다. */
function CLI(무대, 인자, 글 = '짧은 질문') {
  return new Promise((resolve, reject) => {
    const 시작 = Date.now();
    const p = spawn(process.execPath, [도구, ...인자], {
      env: { ...무대.env, SYNK_ALLOW_PAID_API: '1' }, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'],
    });
    let stderr = '';
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', (d) => { stderr += d; });
    const 멈춤 = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`손잡이가 45초 안에 끝나지 않았다: ${stderr}`)); }, 45_000);
    p.on('error', reject);
    p.on('close', (code) => { clearTimeout(멈춤); resolve({ code, stderr, 걸린ms: Date.now() - 시작 }); });
    p.stdin.end(글, 'utf8');
  });
}
/* 아르곤 요청은 카본 high로 올라간다(11-11 「전부 카본」) — 첫 시험이 끝까지 보고, 나머지는 카본으로 바로 부른다. */
const 아르곤 = (무대, ...더) => ['--model', 'gemini-4-argon', '--thinking', 'low', '-o', 무대.출력, ...더];
const 카본 = (무대, ...더) => ['--model', 'gemini-4-carbon', '--thinking', 'high', '-o', 무대.출력, ...더];
const 사용자줄 = (글) => JSON.stringify({ event: 'user', message: { content: 글 } }) + '\n';

test('결과를 낸 뒤 끝나지 않는 agy(손주까지 버팀)에서도 답을 받고, 묶음째 닫아 제한보다 훨씬 빨리 끝난다', { timeout: 60_000 }, async () => {
  const 무대 = 무대만들기('linger');
  try {
    const r = await CLI(무대, 아르곤(무대, '--timeout', '60000'));
    assert.equal(r.code, 0, r.stderr);
    assert.ok(r.걸린ms < 30_000, `걸린 시간 ${r.걸린ms}ms — 제한은 60초 + 30초`);
    assert.match(r.stderr, /결과를 낸 뒤 5초 안에 끝나지 않아 프로세스 묶음을 닫았다/);
    assert.match(r.stderr, /gemini-4-argon\/low 요청을 gemini-4-carbon-high로 올렸다/);
    const [첫, 손주] = 무대.남긴것();
    assert.deepEqual(JSON.parse(fs.readFileSync(무대.출력, 'utf8')), {
      text: `가짜 답 ${첫.글자}`,
      modelVersion: 'gemini-4-carbon-high',
      finishReason: 'SUCCESS',
      usage: { total_tokens: 7 },
      route: 'google-ai-subscription',
      requestedModel: 'gemini-4-argon',
      requestedThinking: 'low',
      selectedModel: 'gemini-4-carbon-high',
    });
    assert.deepEqual(첫.argv, ['--input-format', 'stream-json', '--output-format', 'stream-json',
      '--model', 'gemini-4-carbon-high', '--print-timeout', '60s', '--sandbox', '--disable-slash-commands']);
    assert.equal(첫.유료허용, null, 'agy에는 유료 API 허용 변수를 넘기지 않는다');
    assert.ok(첫.글자 > '짧은 질문'.length, '도구 없이 답하라는 머리말을 붙인다');
    assert.match(path.basename(첫.cwd), /^synk-agy-review-/);
    assert.equal(fs.existsSync(첫.cwd), false, '임시방을 지운다');
    assert.deepEqual(await 남은프로세스([첫.pid, 손주.손주]), [], 'agy와 손주가 모두 닫혔다');
  } finally {
    무대.치우기();
  }
});

test('스스로 끝나는 agy는 닫지 않고 받으며, 부르기도 손잡이와 같은 기록을 돌려준다', { timeout: 60_000 }, async () => {
  const 무대 = 무대만들기('exit');
  const 옛 = {};
  try {
    const r = await CLI(무대, 카본(무대));
    assert.equal(r.code, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /묶음을 닫았다/);
    const 손잡이 = JSON.parse(fs.readFileSync(무대.출력, 'utf8'));

    for (const k of ['SYNK_AGY_BIN', 'SYNK_AGY_SETTINGS', 'FAKE_AGY_MODE', 'FAKE_AGY_LOG']) { 옛[k] = process.env[k]; process.env[k] = 무대.env[k]; }
    const 부른 = await 구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt: '짧은 질문' });
    assert.deepEqual(부른, 손잡이);
    // 12-03 agy에서 빠진 gemini-3.8-flash는 같은 수준의 gemini-4-hydrogen으로 부른다
    const 구조 = await 구독.부르기({ model: 'gemini-3.8-flash', thinking: 'medium', prompt: '짧은 질문', schema: { type: 'object' } });
    assert.equal(구조.selectedModel, 'gemini-4-hydrogen-medium');
    assert.equal(구조.requestedModel, 'gemini-3.8-flash', '기록에는 원래 요청을 남긴다');
    assert.ok(무대.남긴것().at(-1).argv.includes('--json-schema'));
    const 네온 = await 구독.부르기({ model: 'gemini-4-neon', thinking: 'xhigh', prompt: '짧은 질문' });
    assert.equal(네온.selectedModel, 'gemini-4-neon-xhigh');
    assert.equal(무대.남긴것().at(-1).argv.includes('--effort'), false, '수준이 붙은 xhigh slug에는 --effort를 중복으로 넘기지 않는다');
  } finally {
    for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    무대.치우기();
  }
});

test('agy에서 빠진 gemini-3.8-flash 요청은 같은 수준의 hydrogen slug로 부르고 참고를 남기며, 없던 수준은 agy를 부르지 않고 멈춘다', { timeout: 60_000 }, async () => {
  const 무대 = 무대만들기('exit');
  try {
    const r = await CLI(무대, ['--model', 'gemini-3.8-flash', '--thinking', 'medium', '-o', 무대.출력]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stderr, /참고: agy에서 은퇴한 gemini-3\.8-flash\/medium 요청을 gemini-4-hydrogen-medium로 올렸다 — 구독 역번역은 gemini-4-hydrogen을 쓴다\./);
    assert.doesNotMatch(r.stderr, /전부 카본/, '카본 올림 안내와 섞지 않는다');
    const [첫] = 무대.남긴것();
    assert.deepEqual(첫.argv.slice(첫.argv.indexOf('--model'), 첫.argv.indexOf('--model') + 2), ['--model', 'gemini-4-hydrogen-medium']);
    assert.equal(첫.argv.includes('--effort'), false, '수준이 붙은 slug에는 --effort를 넘기지 않는다');
    const 기록 = JSON.parse(fs.readFileSync(무대.출력, 'utf8'));
    assert.equal(기록.selectedModel, 'gemini-4-hydrogen-medium');
    assert.equal(기록.requestedModel, 'gemini-3.8-flash');
    assert.equal(기록.requestedThinking, 'medium');

    // 처음부터 hydrogen이면 올림 참고를 내지 않는다
    const h = await CLI(무대, ['--model', 'gemini-4-hydrogen', '--thinking', 'high', '-o', 무대.출력]);
    assert.equal(h.code, 0, h.stderr);
    assert.doesNotMatch(h.stderr, /은퇴한/);
    assert.equal(JSON.parse(fs.readFileSync(무대.출력, 'utf8')).selectedModel, 'gemini-4-hydrogen-high');

    // 3.8-flash에 없던 수준(xhigh)은 hydrogen-xhigh로 바꾸지 않고 agy를 부르기 전에 멈춘다
    const 부른수 = 무대.남긴것().length;
    const x = await CLI(무대, ['--model', 'gemini-3.8-flash', '--thinking', 'xhigh', '-o', path.join(무대.뿌리, 'x.json')]);
    assert.equal(x.code, 2);
    assert.match(x.stderr, /지원하지 않는 픽 gemini-3\.8-flash\/xhigh/);
    assert.equal(무대.남긴것().length, 부른수, 'agy를 부르지 않았다');
  } finally {
    무대.치우기();
  }
});

test('result 전에 끝나면 지금처럼 오류(종료 2)로 내고 agy 진단을 함께 보여 준다', { timeout: 60_000 }, async () => {
  const 무대 = 무대만들기('noresult');
  try {
    const r = await CLI(무대, 카본(무대));
    assert.equal(r.code, 2);
    assert.match(r.stderr, /확인 불가: 제미나이 구독 호출 실패 — agy가 결과 없이 끝났다\(종료 3\): 가짜 오류: 몫을 못 읽었다/);
    assert.equal(fs.existsSync(무대.출력), false);
  } finally {
    무대.치우기();
  }
});

test('상태가 SUCCESS가 아니면 지금처럼 오류로 내고, 남아 있는 agy 묶음도 닫는다', { timeout: 60_000 }, async () => {
  const 무대 = 무대만들기('status');
  try {
    const r = await CLI(무대, 카본(무대));
    assert.equal(r.code, 2);
    assert.match(r.stderr, /agy 상태 ERROR: 가짜 몫 초과/);
    assert.match(r.stderr, /프로세스 묶음을 닫았다/);
    assert.equal(fs.existsSync(무대.출력), false);
    const [첫, 손주] = 무대.남긴것();
    assert.deepEqual(await 남은프로세스([첫.pid, 손주.손주]), []);
    // 실패한 호출을 다시 보내지 않는다(GPT agy-unmet23-k)
    assert.equal(무대.남긴것().filter((줄) => 줄.pid).length, 1);
  } finally {
    무대.치우기();
  }
});

test('agy받기는 모델 부름마다 그 앞에서 새로 연 파일 수(차례)를 함께 돌려준다', { timeout: 60_000 }, async () => {
  const 무대 = 무대만들기('exit');
  try {
    for (const [이름, 몸] of [['그림1.png', 그림몸.png], ['그림2.jpg', 그림몸.jpg]]) fs.writeFileSync(path.join(무대.뿌리, 이름), 몸);
    const 받음 = await 구독.agy받기({ bin: 무대.bin, args: ['--model', 'm'], cwd: 무대.뿌리, input: 사용자줄('글'), env: 무대.env, 제한Ms: 30_000 });
    assert.deepEqual([받음.차례, 받음.연것.length], [[0, 2], 2]);
    await 받음.닫기();
  } finally {
    무대.치우기();
  }
});

/* agy 기록 한 벌: 빠짐들[i] = i번째 모델 부름 앞에서 빼고 이름만 보낸 수. 줄 꼴은 12-25 실제 기록 그대로다 */
const agy기록 = (빠짐들, 크기 = 10424403) => 빠짐들.map((n) => `W1225 09:51:22.745967     738 resolve.go:379] mediaresolve: degrading over-budget media (origin=MEDIA_REF_ORIGIN_UNSPECIFIED, mime="video/mp4", size=${크기}) to descriptor\n`.repeat(n)
  + 'I1225 09:51:36.634547     738 http_helpers.go:850] URL: https://daily-cloudcode-pa.googleapis.com/v1internal:streamGenerateContent?alt=sse Trace: 0x1\n').join('');

test('닿은것확인(12-25): 새로 연 것이 실리지 않은 답만 버리고, 오래된 것만 빠진 답은 받는다', (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-log-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 기록 = path.join(방, 'agy-call.log');
  const 본다 = (빠짐들, 차례) => { fs.writeFileSync(기록, agy기록(빠짐들)); return () => 구독.닿은것확인(기록, 차례); };
  // 같은 편을 4 · 8 · 13MB로 눌러 실제로 부른 기록 셋. 새로 연 구간은 늘 실렸고, 모델이 화면을 보고 결함 셋에서 넷을 짚었다
  for (const [빠짐들, 차례] of [[[0, 0, 0, 3, 6], [0, 3, 3, 3, 3]], [[0, 0, 1, 3, 5, 7, 9, 10], [0, 3, 1, 2, 2, 2, 2, 1]], [[0, 0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 1, 1, 1, 1, 1, 1, 1]], [[0, 0], []]]) assert.doesNotThrow(본다(빠짐들, 차례), 빠짐들.join());
  for (const [이름, 빠짐들, 차례] of [['처음 연 큰 영상이 빠짐', [0, 1], [0, 1]], ['한꺼번에 연 둘 가운데 하나가 빠짐', [0, 1], [0, 2]], ['뒤에 새로 연 것까지 빠짐', [0, 0, 2], [0, 1, 1]]]) {
    assert.throws(본다(빠짐들, 차례), /이름만 보냈다\(video\/mp4 10\.4MB\) — 모델이 보지 못한 답/, 이름);
  }
  assert.throws(본다([0, 0, 1, 1], [0, 1, 1]), /부름 3번과 기록 4번이 달라 맞춰 보지 못함/, '다시 보낸 부름이 섞여 맞춰 볼 수 없으면 받지 않는다');
  assert.throws(본다([0, 1], undefined), /맞춰 보지 못함/, '차례를 모르면 받지 않는다');
  fs.appendFileSync(기록, agy기록([1]).split('\n')[0]);
  assert.throws(() => 구독.닿은것확인(기록, []), /이름만 보냈다/);
  for (const f of [path.join(방, '없는기록.log'), null]) assert.doesNotThrow(() => 구독.닿은것확인(f, [0, 1]));
});

test('제한 시간 안에 result가 없으면 묶음을 닫고 시간 제한 오류로 끝난다', { timeout: 60_000 }, async () => {
  const 무대 = 무대만들기('silent');
  try {
    const 시작 = Date.now();
    await assert.rejects(
      구독.agy받기({ bin: 무대.bin, args: ['--model', 'm'], cwd: 무대.뿌리, input: 사용자줄('글'), env: 무대.env, 제한Ms: 3_000 }),
      /3초 안에 결과를 내지 않았다\(시간 제한\)/,
    );
    assert.ok(Date.now() - 시작 < 15_000);
    const [첫] = 무대.남긴것();
    assert.deepEqual(await 남은프로세스([첫.pid]), []);
  } finally {
    무대.치우기();
  }
});

test('JSON이 아닌 줄이 오면 멈추고 agy를 닫는다', { timeout: 60_000 }, async () => {
  const 무대 = 무대만들기('badline');
  try {
    await assert.rejects(
      구독.agy받기({ bin: 무대.bin, args: ['--model', 'm'], cwd: 무대.뿌리, input: 사용자줄('글'), env: 무대.env, 제한Ms: 30_000 }),
      /agy 출력 1번째 줄이 JSON이 아니다: 새 판이 있습니다/,
    );
    const [첫] = 무대.남긴것();
    assert.deepEqual(await 남은프로세스([첫.pid]), []);
  } finally {
    무대.치우기();
  }
});

test('기록은 지금까지와 같은 모양으로 만들고, 구조 응답·모델 대조·빈 답·실패 상태를 그대로 가린다', () => {
  const 고름 = { model: 'gemini-3.8-flash', thinking: 'high', selectedModel: 'gemini-3.8-flash-high' };
  const 구조 = 구독.기록만들기({ init: { model: 'gemini-3.8-flash-high' }, result: { status: 'SUCCESS', response: '무시', structured_output: { 지적: [] } } }, 고름);
  assert.equal(구조.text, '{"지적":[]}');
  assert.equal(구조.usage, null);
  assert.throws(() => 구독.기록만들기({ init: { model: 'gemini-3.8-flash-low' }, result: { status: 'SUCCESS', response: '답' } }, 고름), /고른 모델이 요청과 다르다/);
  assert.throws(() => 구독.기록만들기({ init: null, result: { status: 'SUCCESS', response: '  ' } }, 고름), /빈 답/);
  assert.throws(() => 구독.기록만들기({ init: null, result: { status: 'CANCELLED' } }, 고름), /agy 상태 CANCELLED: \(원인 없음\)/);
  assert.equal(구독.구독모델('gemini-4-neon', 'xhigh'), 'gemini-4-neon-xhigh');
  assert.throws(() => 구독.구독모델('gemini-3.1-pro-preview', 'high'), /지원하지 않는 픽/);
  assert.equal(구독.구독모델('gemini-4-hydrogen', 'xhigh'), 'gemini-4-hydrogen-xhigh');
  assert.equal(구독.구독모델('gemini-3.8-flash', 'high'), 'gemini-4-hydrogen-high');
  assert.equal(구독.구독모델('gemini-3.8-flash', 'low'), 'gemini-4-hydrogen-low');
  assert.throws(() => 구독.구독모델('gemini-3.8-flash', 'xhigh'), /지원하지 않는 픽/);
  assert.throws(() => 구독.구독모델('gemini-3.8-flash', 'bogus'), /지원하지 않는 픽/);
});

/* ── 12-07 역할 차례와 막힘 넘김 ─────────────────────────────────────────────
 * 유호님 「계정마다 역할별로 세션 나눠서 집행하면 서버에 문제가 없을것같은데」. 계정 폴더 가짜(SYNK_AGY_ACCOUNTS_DIR)와
 * 계정 가짜 agy로 본다 — 가짜는 HOME(계정 폴더)의 이름표 메일을 --log-file에 적고, FAKE_AGY_FAIL에 적힌 폴더의 호출은 그 오류로 끝낸다. */
const 계정가짜 = `
const fs = require('fs');
const path = require('path');
const 집 = process.env.HOME || '';
const 이름 = path.basename(집);
let 메일 = 'default@example.com';
try { 메일 = JSON.parse(fs.readFileSync(path.join(집, 'synk-account.json'), 'utf8')).email; } catch {}
const 인자 = process.argv.slice(2);
const 기록 = 인자.indexOf('--log-file');
if (기록 >= 0) fs.writeFileSync(인자[기록 + 1], 'OAuth: authenticated successfully as ' + 메일 + '\\n');
const 남기 = (값) => fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify(값) + '\\n');
if (인자[0] === '-p') {
  남기({ 몫읽기: 이름 });
  const 몫 = JSON.parse(process.env.FAKE_AGY_USAGE || '{}')[이름] || { weekly: 0.9, h5: 0.9 };
  process.stdout.write(JSON.stringify({ command: { data: { groups: [{ name: 'Gemini Models', buckets: [{ id: 'gemini-weekly', remaining_fraction: 몫.weekly }, { id: 'gemini-5h', remaining_fraction: 몫.h5 }] }] } } }));
  process.exit(0);
}
let 입력 = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { 입력 += d; });
process.stdin.on('end', () => {
  const 모델 = 인자[인자.indexOf('--model') + 1];
  const 실패 = JSON.parse(process.env.FAKE_AGY_FAIL || '{}')[이름];
  남기({ 부름: 이름, 글자: JSON.parse(입력).message.content.length });
  const 사건 = (e) => process.stdout.write(JSON.stringify(e) + '\\n');
  사건({ event: 'init', init: { model: 모델 } });
  사건({ event: 'result', result: 실패 ? { status: 'ERROR', error: 실패 } : { status: 'SUCCESS', response: '답 ' + 이름 } });
});
`;

function 계정무대() {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-roles-'));
  const 들 = path.join(뿌리, 'accounts');
  const 폴더 = (이름, 메일) => {
    const 집 = path.join(들, 이름);
    fs.mkdirSync(path.join(집, '.gemini', 'antigravity-cli'), { recursive: true });
    fs.writeFileSync(path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
    fs.writeFileSync(path.join(집, 'synk-account.json'), JSON.stringify({ email: 메일 }));
    return 집;
  };
  const 집들 = {
    unmet23: 폴더('gemini-um23test', 'unmet23@example.com'),
    unmet25: 폴더('gemini-um25test', 'unmet25@example.com'),
    yuhobuilds: 폴더('gemini-yhbtest0', 'yuhobuilds@example.com'),
  };
  const bin = path.join(뿌리, 'fake-agy.js');
  fs.writeFileSync(bin, 계정가짜);
  fs.writeFileSync(path.join(뿌리, 'settings.json'), '{}');
  const 로그 = path.join(뿌리, 'fake.log');
  const env = {
    ...process.env, SYNK_AGY_BIN: bin, SYNK_AGY_SETTINGS: path.join(뿌리, 'settings.json'), SYNK_AGY_ACCOUNTS_DIR: 들,
    SYNK_AGY_ACCOUNTS_CACHE: path.join(뿌리, 'cache.json'), SYNK_AGY_INFLIGHT_DIR: path.join(뿌리, 'inflight'), FAKE_AGY_LOG: 로그,
    HOME: 뿌리, USERPROFILE: 뿌리,
  };
  for (const k of ['SYNK_AGY_ACCOUNT', 'SYNK_AGY_SINGLE_ACCOUNT', 'SYNK_AGY_ROLE', 'FAKE_AGY_FAIL', 'SYNK_AGY_ACCOUNT_CAP']) delete env[k];
  return {
    뿌리, 집들, env, 출력: path.join(뿌리, 'out.json'),
    남긴것: () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').split('\n').filter(Boolean).map((s) => JSON.parse(s)) : []),
    기억: () => JSON.parse(fs.readFileSync(path.join(뿌리, 'cache.json'), 'utf8')),
    치우기() { fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); },
  };
}

/* process.env를 잠깐 바꾸고 되돌린다(같은 프로세스에서 부르는 시험용) */
function 환경바꾸기(t, 값들) {
  const 옛 = {};
  for (const [k, v] of Object.entries(값들)) { 옛[k] = process.env[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  t.after(() => { for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
}

test('넘길까닭은 계정 탓인 막힘(한도 · 서버 오류 · 로그인 · 설정)만 가르고, 시간 넘김 · 빈 답 · 출력 꼴 · 모델 바뀜은 넘기지 않는다(12-07)', () => {
  const 꼴 = (m) => 구독.넘길까닭(new Error(m));
  assert.equal(꼴('agy 상태 ERROR: RESOURCE_EXHAUSTED: quota exceeded'), '한도');
  assert.equal(꼴('agy가 결과 없이 끝났다(종료 1): Error 429 Too Many Requests'), '한도');
  assert.equal(꼴('agy 상태 ERROR: You have reached your hourly usage limit'), '한도');
  assert.equal(꼴('agy 상태 ERROR: The stream was interrupted. Please continue the task you were working on.'), '서버오류');
  assert.equal(꼴('agy 상태 ERROR: API error (attempt 2): request failed: stream idle timeout (5m0s): context deadline exceeded'), '서버오류');
  assert.equal(꼴('agy가 결과 없이 끝났다(종료 1): 503 Service Unavailable'), '서버오류');
  assert.equal(꼴('agy 상태 ERROR: model is overloaded, try again later'), '서버오류');
  assert.equal(꼴('agy 계정 폴더 unmet23의 실제 로그인(other@example.com)이 이름표(unmet23@example.com)와 다르다 — 그 폴더에 다시 로그인하거나 이름표를 고친다'), '로그인');
  assert.equal(꼴('agy 계정 폴더 unmet23의 로그인이 확인한 뒤 바뀌었고 다시 확인하지 못했다 — 보내지 않았다'), '로그인');
  assert.equal(꼴('agy가 결과 없이 끝났다(종료 1): authentication failed or timed out'), '로그인');
  assert.equal(꼴('Antigravity의 Use G1 Credits가 켜져 있다. 구독 기본 몫 소진 뒤 크레딧을 쓰지 않도록 먼저 꺼야 한다.'), '설정');
  for (const m of [
    'agy가 330초 안에 결과를 내지 않았다(시간 제한)', 'agy가 빈 답을 냈다', 'agy 출력 1번째 줄이 JSON이 아니다: 503 새 판',
    'agy가 고른 모델이 요청과 다르다: 요청 a · 실행 b', 'Google AI 구독 통로가 지원하지 않는 픽 x/high — 가능: …', 'agy 실행 실패: spawn ENOENT',
    'agy 상태 ERROR: 가짜 몫 초과', 'agy 상태 CANCELLED: (원인 없음)',
  ]) assert.equal(꼴(m), null, m);
});

test('넘기며부르기는 계정 탓 막힘이면 그 계정을 쉬게 하고 같은 요청을 다음 계정으로 보낸다 — 계정 셋까지, 넘기지 않는 꼴 · 지정 계정 · 긴 호출 끝의 끊김은 넘기지 않는다(12-07)', async (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-pass-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 표시 = path.join(뿌리, 'inflight');
  환경바꾸기(t, { SYNK_AGY_ACCOUNTS_CACHE: path.join(뿌리, 'cache.json'), SYNK_AGY_INFLIGHT_DIR: 표시, SYNK_AGY_BIN: undefined, SYNK_AGY_SINGLE_ACCOUNT: undefined, SYNK_AGY_ACCOUNT: undefined });
  const agy계정 = require('../tools/lib/agy계정.js');
  const 차례 = ['unmet25', 'yuhobuilds', '77yuhbs', 'unmet23'].map((이름) => ({ 이름, 집: `C:/x/gemini-${이름.slice(0, 4)}aaaa`, 까닭: '역할 카본검수 차례' }));
  const 고른제외 = [];
  const 고르기 = (제외) => { 고른제외.push([...제외]); return { ...(차례.find((a) => !제외.includes(a.집)) || 차례[0]) }; };
  const 실패 = new Map([['unmet25', 'agy 상태 ERROR: RESOURCE_EXHAUSTED']]);
  const 부른 = [];
  const 부름 = async ({ 계정, prompt }) => {
    부른.push({ 이름: 계정.이름, prompt, 부르는중: agy계정.부르는중수(계정) });
    if (실패.has(계정.이름)) throw new Error(실패.get(계정.이름));
    return { text: 'ok', account: 계정.이름 };
  };
  const 알림들 = [];
  const 알림 = (s) => 알림들.push(s);
  const 기록 = await 구독.넘기며부르기({ 역할: '카본검수', 고르기, 부름, 알림, prompt: '같은 요청' });
  assert.equal(기록.account, 'yuhobuilds');
  assert.deepEqual(부른.map((x) => x.이름), ['unmet25', 'yuhobuilds']);
  assert.ok(부른.every((x) => x.prompt === '같은 요청' && x.부르는중 === 1), '같은 요청을 보내고, 부르는 동안 표시를 둔다');
  assert.deepEqual(고른제외, [[], [차례[0].집]]);
  assert.match(알림들[0], /^참고: agy 계정 unmet25 막힘\(한도\) — 같은 요청을 다음 계정 yuhobuilds로 보낸다$/);
  assert.equal(JSON.parse(fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8')).쉼[차례[0].집].꼴, '한도');
  assert.deepEqual(fs.readdirSync(표시), [], '표시를 모두 지웠다');

  // 셋 다 막히면 셋째 계정의 오류로 멈춘다 — 넷째로 보내지 않는다
  실패.set('yuhobuilds', 'agy 상태 ERROR: 503 UNAVAILABLE'); 실패.set('77yuhbs', 'agy 상태 ERROR: The stream was interrupted');
  부른.length = 0;
  await assert.rejects(구독.넘기며부르기({ 고르기, 부름, 알림, prompt: 'x' }), /stream was interrupted/);
  assert.deepEqual(부른.map((x) => x.이름), ['unmet25', 'yuhobuilds', '77yuhbs']);
  assert.equal(구독.넘김최대, 3);

  // 넘기지 않는 꼴(빈 답 · 시간 넘김)은 바로 멈추고 쉬게 하지도 않는다
  fs.rmSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, { force: true });
  실패.set('unmet25', 'agy가 빈 답을 냈다');
  부른.length = 0;
  await assert.rejects(구독.넘기며부르기({ 고르기, 부름, 알림, prompt: 'x' }), /빈 답/);
  assert.deepEqual(부른.map((x) => x.이름), ['unmet25']);
  assert.equal(fs.existsSync(process.env.SYNK_AGY_ACCOUNTS_CACHE), false, '쉼을 적지 않았다');

  // 사람이 지정한 계정은 넘기지 않지만 쉼은 적는다(다른 부름이 그 계정을 피하게)
  실패.set('unmet25', 'agy 상태 ERROR: 429 Too Many Requests');
  부른.length = 0;
  await assert.rejects(구독.넘기며부르기({ 고르기: () => ({ ...차례[0], 까닭: '지정' }), 부름, 알림, prompt: 'x' }), /429/);
  assert.deepEqual(부른.map((x) => x.이름), ['unmet25']);
  assert.equal(JSON.parse(fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8')).쉼[차례[0].집].꼴, '한도');

  // 10분 넘게 돈 끝에 끊긴 호출은 큰 묶음 탓일 수 있어 넘기지 않고 쉬게 하지도 않는다
  fs.rmSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, { force: true });
  실패.set('unmet25', 'agy 상태 ERROR: The stream was interrupted');
  let 시각 = 0;
  const 지금 = () => { 시각 += 11 * 60_000; return 시각; };
  부른.length = 0; 알림들.length = 0;
  await assert.rejects(구독.넘기며부르기({ 고르기, 부름, 알림, 지금, prompt: 'x' }), /stream was interrupted/);
  assert.deepEqual(부른.map((x) => x.이름), ['unmet25']);
  assert.match(알림들[0], /긴 호출\(11분\)이 끊겼다 — 큰 묶음 탓일 수 있어 다른 계정으로 다시 보내지 않는다/);
  assert.equal(fs.existsSync(process.env.SYNK_AGY_ACCOUNTS_CACHE), false);

  // 보내기 전 로그인 확인이 늦은 계정은 로그인이 틀린 것이 아니라 10분만 쉬게 하고 같은 요청을 다음 계정으로 보낸다(12-25)
  실패.clear(); 실패.set('unmet25', 'agy 계정 폴더 unmet25의 로그인 파일이 바뀌어 다시 확인했으나 PC가 붐벼 제때 끝나지 않았다 — 보내지 않았다');
  부른.length = 0;
  const 전 = Date.now();
  assert.equal((await 구독.넘기며부르기({ 고르기, 부름, 알림, prompt: 'x' })).account, 'yuhobuilds');
  assert.deepEqual(부른.map((x) => x.이름), ['unmet25', 'yuhobuilds']);
  const 쉼 = JSON.parse(fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8')).쉼[차례[0].집], 쉰분 = (쉼.까지 - 전) / 60_000;
  assert.equal(쉼.꼴, '붐빔'); assert.ok(쉰분 >= 10 && 쉰분 < 11, `${쉰분}분`);

  // 고르기가 이미 해 본 계정을 돌려주면(다른 계정이 없음) 처음 오류로 멈춘다
  실패.set('unmet25', 'agy 상태 ERROR: RESOURCE_EXHAUSTED');
  부른.length = 0;
  await assert.rejects(구독.넘기며부르기({ 고르기: () => ({ ...차례[0] }), 부름, 알림, prompt: 'x' }), /RESOURCE_EXHAUSTED/);
  assert.deepEqual(부른.map((x) => x.이름), ['unmet25']);

  // 쉬던 계정으로 부른 호출이 성공하면 쉼을 푼다
  실패.clear();
  agy계정.쉬게(차례[0], '서버오류', '');
  const 쉬던 = await 구독.넘기며부르기({ 고르기: () => ({ ...차례[0], 쉬던: true }), 부름, 알림, prompt: 'x' });
  assert.equal(쉬던.account, 'unmet25');
  assert.equal(JSON.parse(fs.readFileSync(process.env.SYNK_AGY_ACCOUNTS_CACHE, 'utf8')).쉼[차례[0].집], undefined);
});

test('고른 뒤 계정 폴더의 로그인 파일이 바뀌면 보내기 전에 다시 확인하고, 같은 계정이면 그대로 보낸다 — 아니면 보내지 않는다(12-07)', { timeout: 60_000 }, async (t) => {
  const 무대 = 계정무대();
  t.after(() => 무대.치우기());
  환경바꾸기(t, { SYNK_AGY_BIN: 무대.env.SYNK_AGY_BIN, SYNK_AGY_ACCOUNTS_CACHE: 무대.env.SYNK_AGY_ACCOUNTS_CACHE, FAKE_AGY_LOG: 무대.env.FAKE_AGY_LOG, FAKE_AGY_FAIL: undefined });
  const agy계정 = require('../tools/lib/agy계정.js');
  const 집 = 무대.집들.unmet23;
  const 토큰 = path.join(집, '.gemini', 'antigravity-cli', 'antigravity-oauth-token');
  const 계정 = { 이름: 'unmet23', 폴더이름: 'gemini-um23test', 메일: 'unmet23@example.com', 집, 까닭: '역할 현지어대조 차례' };
  계정.확인토큰 = agy계정.토큰표(계정);
  fs.writeFileSync(토큰, 'refreshed-token'); // agy가 토큰을 새로 받아 적었다
  let 다시 = 0;
  const 요청 = { model: 'gemini-4-carbon', thinking: 'high', schema: null, timeoutMs: 30_000, prompt: '질문', out: 무대.출력 };
  const 기록 = await 구독.한번부르기({ 계정, ...요청, 다시확인: () => { 다시 += 1; return { 확인: true }; } });
  assert.equal(기록.account, 'unmet23'); assert.equal(기록.text, '답 gemini-um23test');
  assert.equal(다시, 1);
  assert.equal(계정.확인토큰, agy계정.토큰표(계정), '새 모습을 확인 토큰으로 적었다');
  // 다시 확인이 실패하면(다른 계정으로 다시 로그인) 보내지 않는다
  fs.writeFileSync(토큰, 'another-login-token-longer');
  const 부른수 = 무대.남긴것().filter((줄) => 줄.부름).length;
  await assert.rejects(구독.한번부르기({ 계정, ...요청, 다시확인: () => ({ 확인: false }) }), /바뀌었고 다시 확인하지 못했다/);
  assert.equal(무대.남긴것().filter((줄) => 줄.부름).length, 부른수, 'agy를 부르지 않았다');
  assert.equal(구독.넘길까닭(new Error('agy 계정 폴더 unmet23의 로그인이 확인한 뒤 바뀌었고 다시 확인하지 못했다')), '로그인');
  // PC가 붐벼 다시 확인이 늦은 것은 로그인이 틀린 것이 아니다 — 보내지 않고 다음 계정으로 넘기되 한 시간이 아니라 10분만 쉰다(12-25)
  const 늦은 = await 구독.한번부르기({ 계정, ...요청, 다시확인: () => ({ 확인: false, 늦음: true }) }).then(() => null, (e) => e);
  assert.match(늦은.message, /PC가 붐벼 제때 끝나지 않았다 — 보내지 않았다/);
  assert.equal(무대.남긴것().filter((줄) => 줄.부름).length, 부른수, 'agy를 부르지 않았다');
});

test('손잡이: 역할 차례의 첫 계정(현지어대조 = unmet23)이 한도로 막히면 쉬게 하고 같은 요청을 다음 계정으로 보내며, 다음 실행은 쉬는 계정을 건너뛴다(12-07)', { timeout: 120_000 }, async (t) => {
  const 무대 = 계정무대();
  t.after(() => 무대.치우기());
  const 막힘 = { ...무대.env, FAKE_AGY_FAIL: JSON.stringify({ 'gemini-um23test': 'RESOURCE_EXHAUSTED: Gemini 5-hour quota exceeded' }) };
  const r = await CLI({ env: 막힘 }, ['--model', 'gemini-4-carbon', '--thinking', 'high', '--역할', '현지어대조', '-o', 무대.출력], '현지어 대조 요청');
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /참고: agy 계정 unmet23\(역할 현지어대조 차례 · 주간 90\.0% 남음\)/);
  assert.match(r.stderr, /참고: agy 계정 unmet23 막힘\(한도\) — 같은 요청을 다음 계정 unmet25로 보낸다/);
  const 기록 = JSON.parse(fs.readFileSync(무대.출력, 'utf8'));
  assert.equal(기록.account, 'unmet25'); assert.equal(기록.text, '답 gemini-um25test');
  const 부름 = 무대.남긴것().filter((줄) => 줄.부름);
  assert.deepEqual(부름.map((줄) => 줄.부름), ['gemini-um23test', 'gemini-um25test']);
  assert.equal(부름[0].글자, 부름[1].글자, '같은 요청을 보냈다');
  assert.equal(무대.기억().쉼[무대.집들.unmet23].꼴, '한도');
  assert.deepEqual(fs.readdirSync(무대.env.SYNK_AGY_INFLIGHT_DIR), [], '동시 호출 표시를 모두 지웠다');

  // 다음 실행(막힘 없음): unmet23이 쉬는 동안은 확인도 하지 않고 unmet25부터
  const 둘 = await CLI({ env: 무대.env }, ['--model', 'gemini-4-carbon', '--thinking', 'high', '--역할', '현지어대조', '-o', 무대.출력]);
  assert.equal(둘.code, 0, 둘.stderr);
  assert.match(둘.stderr, /참고: agy 계정 unmet25\(역할 현지어대조 — 앞 계정 쉼 · 붐빔 — 다음 계정/);
  assert.equal(JSON.parse(fs.readFileSync(무대.출력, 'utf8')).account, 'unmet25');
  const 뒤 = 무대.남긴것().slice(부름.length + 2); // 첫 실행의 몫읽기 둘 · 부름 둘 다음
  assert.equal(뒤.some((줄) => 줄.몫읽기 === 'gemini-um23test'), false, '쉬는 계정은 몫도 읽지 않는다');

  // 역할은 부르는 쪽 환경(SYNK_AGY_ROLE)으로도 받는다 — 카본검수 = unmet25
  const 셋 = await CLI({ env: { ...무대.env, SYNK_AGY_ROLE: '카본검수' } }, ['--model', 'gemini-4-carbon', '--thinking', 'high', '-o', 무대.출력]);
  assert.equal(셋.code, 0, 셋.stderr);
  assert.match(셋.stderr, /참고: agy 계정 unmet25\(역할 카본검수 차례/);

  // 모르는 역할은 agy를 부르기 전에 멈춘다
  const 앞수 = 무대.남긴것().length;
  const 넷 = await CLI({ env: 무대.env }, ['--model', 'gemini-4-carbon', '--thinking', 'high', '--역할', '카본', '-o', 무대.출력]);
  assert.equal(넷.code, 2);
  assert.match(넷.stderr, /모르는 Gemini 역할 「카본」/);
  assert.equal(무대.남긴것().length, 앞수, 'agy를 띄우지 않았다');
});

test('부르기는 역할을 자식에 --역할로 넘기고, 모르는 역할이면 자식을 띄우기 전에 거절한다(12-07)', { timeout: 60_000 }, async (t) => {
  const 무대 = 계정무대();
  t.after(() => 무대.치우기());
  환경바꾸기(t, Object.fromEntries(['SYNK_AGY_BIN', 'SYNK_AGY_SETTINGS', 'SYNK_AGY_ACCOUNTS_DIR', 'SYNK_AGY_ACCOUNTS_CACHE', 'SYNK_AGY_INFLIGHT_DIR', 'FAKE_AGY_LOG', 'HOME', 'USERPROFILE']
    .map((k) => [k, 무대.env[k]]).concat([['SYNK_AGY_ROLE', undefined], ['FAKE_AGY_FAIL', undefined], ['SYNK_AGY_ACCOUNT', undefined], ['SYNK_AGY_SINGLE_ACCOUNT', undefined]])));
  const 기록 = await 구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt: '질문', 역할: '현지어대조' });
  assert.equal(기록.account, 'unmet23');
  await assert.rejects(구독.부르기({ model: 'gemini-4-carbon', prompt: '질문', 역할: '없는역할' }), /모르는 Gemini 역할/);
});

/* ── 서버 홈 순환(SYNK_AGY_HOMES, 12-11) ─────────────────────────────────────
 * synk-argon-ultra 작업(contest-elig 등)이 77yuhbs 한 계정 한도로 연쇄로 멈췄다. 서버 홈을 돌며, 홈마다 settings.json의 유료 크레딧을 막는다. */
function 서버홈무대(이름들 = ['77yuhbs', 'unmet25', 'yuhobuilds']) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-homes-'));
  const 홈 = (이름) => path.join(뿌리, `synk-argon-${이름}`);
  for (const n of 이름들) {
    fs.mkdirSync(path.join(홈(n), '.gemini', 'antigravity-cli'), { recursive: true });
    fs.writeFileSync(path.join(홈(n), '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), 'x');
  }
  const bin = path.join(뿌리, 'fake-agy.js');
  fs.writeFileSync(bin, 계정가짜);
  const 로그 = path.join(뿌리, 'fake.log');
  const env = {
    ...process.env, SYNK_AGY_BIN: bin, SYNK_AGY_SINGLE_ACCOUNT: '1', SYNK_AGY_HOMES: 이름들.map((n) => `${n}=${홈(n)}`).join(','),
    SYNK_AGY_ACCOUNTS_CACHE: path.join(뿌리, 'cache.json'), SYNK_AGY_INFLIGHT_DIR: path.join(뿌리, 'inflight'), FAKE_AGY_LOG: 로그,
    HOME: 뿌리, USERPROFILE: 뿌리, SYNK_AGY_SETTINGS: path.join(뿌리, 'no-settings.json'),
  };
  for (const k of ['SYNK_AGY_ACCOUNT', 'SYNK_AGY_ACCOUNTS_DIR', 'SYNK_AGY_ROLE', 'FAKE_AGY_FAIL', 'SYNK_AGY_ACCOUNT_CAP']) delete env[k];
  return {
    뿌리, 홈, env, 출력: path.join(뿌리, 'out.json'),
    부름: () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').split('\n').filter(Boolean).map((s) => JSON.parse(s)) : []).filter((x) => x.부름).map((x) => x.부름),
    몫읽음: () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').split('\n').filter(Boolean).map((s) => JSON.parse(s)) : []).filter((x) => x.몫읽기).map((x) => x.몫읽기),
    기억: () => JSON.parse(fs.readFileSync(path.join(뿌리, 'cache.json'), 'utf8')),
    치우기() { fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); },
  };
}

test('손잡이(서버 홈): SYNK_AGY_SINGLE_ACCOUNT=1 + SYNK_AGY_HOMES면 역할 차례의 첫 홈이 한도로 막힐 때 같은 요청을 다음 서버 홈으로 보내고, 기록에 계정 이름만 남긴다(12-11)', { timeout: 120_000 }, async (t) => {
  const 무대 = 서버홈무대();
  t.after(() => 무대.치우기());
  const env = { ...무대.env, FAKE_AGY_FAIL: JSON.stringify({ 'synk-argon-yuhobuilds': 'RESOURCE_EXHAUSTED: Gemini 5-hour quota exceeded' }) };
  const r = await CLI({ env }, 카본(무대), '공모 자격 확인');
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /참고: agy 계정 yuhobuilds\(역할 기본 차례 · 주간 90\.0% 남음\)/);
  assert.match(r.stderr, /참고: agy 계정 yuhobuilds 막힘\(한도\) — 같은 요청을 다음 계정 unmet25로 보낸다/);
  assert.doesNotMatch(r.stderr, /@example\.com/, '메일을 찍지 않는다');
  assert.deepEqual(무대.부름(), ['synk-argon-yuhobuilds', 'synk-argon-unmet25']);
  const 기록 = JSON.parse(fs.readFileSync(무대.출력, 'utf8'));
  assert.deepEqual([기록.account, 기록.text], ['unmet25', '답 synk-argon-unmet25']);
  assert.equal(무대.기억().쉼[무대.홈('yuhobuilds')].꼴, '한도');
  // SYNK_AGY_HOMES가 없으면 지금처럼 단일 계정(넘기지 않는다)
  const 단일 = { ...무대.env }; delete 단일.SYNK_AGY_HOMES;
  const r2 = await CLI({ env: 단일 }, 카본(무대));
  assert.equal(r2.code, 0, r2.stderr);
  assert.equal(JSON.parse(fs.readFileSync(무대.출력, 'utf8')).account, undefined, '단일 계정 기록 모양은 그대로');
});

test('손잡이(서버 홈, D07 · GPT GA4): settings.json에 useG1Credits: true · modelProvider가 있는 홈은 /usage도 띄우지 않고 건너뛰며 — 모든 홈이 불안전하면 /usage · 모델 호출 0회로 유료로 가지 않고 실패한다(12-11)', { timeout: 120_000 }, async (t) => {
  const 무대 = 서버홈무대();
  t.after(() => 무대.치우기());
  const 설정 = (n, j) => fs.writeFileSync(path.join(무대.홈(n), '.gemini', 'antigravity-cli', 'settings.json'), JSON.stringify(j));
  설정('yuhobuilds', { useG1Credits: true });
  const r = await CLI({ env: 무대.env }, 카본(무대));
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /참고: agy 계정 unmet25\([^)]*설정 불안전 홈 건너뜀/);
  assert.deepEqual(무대.부름(), ['synk-argon-unmet25'], '유료 크레딧이 켜진 홈으로는 agy를 띄우지 않았다');
  assert.ok(!무대.몫읽음().includes('synk-argon-yuhobuilds'), '유료 크레딧이 켜진 홈은 /usage로도 띄우지 않았다');
  // 모든 홈이 막히면 실패(종료 2)로 끝난다
  fs.rmSync(path.join(무대.뿌리, 'cache.json'), { force: true });
  설정('unmet25', { modelProvider: 'gemini-api-key' });
  설정('77yuhbs', { useG1Credits: true });
  const 앞 = 무대.부름().length, 앞몫 = 무대.몫읽음().length;
  const r2 = await CLI({ env: 무대.env }, 카본(무대));
  assert.equal(r2.code, 2);
  assert.match(r2.stderr, /Use G1 Credits가 켜져|modelProvider=/);
  assert.equal(무대.부름().length, 앞, '모델 호출 0회');
  assert.equal(무대.몫읽음().length, 앞몫, '/usage 호출 0회');
});

test('넘기며부르기(서버 홈): 홈이 셋보다 많으면 그 수만큼(최대 6) 돌고, 고정 넘김 상한 3은 Windows 계정에 그대로다(12-11)', async (t) => {
  const 이름들 = ['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet', 'extra1'];
  const 무대 = 서버홈무대(이름들);
  t.after(() => 무대.치우기());
  const agy계정 = require('../tools/lib/agy계정.js');
  const 옛 = {};
  for (const k of ['SYNK_AGY_BIN', 'SYNK_AGY_SINGLE_ACCOUNT', 'SYNK_AGY_HOMES', 'SYNK_AGY_ACCOUNTS_CACHE', 'SYNK_AGY_INFLIGHT_DIR', 'SYNK_AGY_ACCOUNTS_DIR', 'SYNK_AGY_ACCOUNT', 'SYNK_AGY_ROLE']) { 옛[k] = process.env[k]; if (무대.env[k] === undefined) delete process.env[k]; else process.env[k] = 무대.env[k]; }
  t.after(() => { for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const 부른 = [];
  await assert.rejects(구독.넘기며부르기({
    고르기: (제외) => agy계정.고르기({ 제외, 확인하기: () => ({ 확인: true, 몫: { 주간: 0.9, 다섯시간: 0.9 } }), 부르는중: () => 0 }),
    부름: async ({ 계정 }) => { 부른.push(계정.이름); throw new Error('RESOURCE_EXHAUSTED: quota'); },
    알림: () => {},
  }), /RESOURCE_EXHAUSTED/);
  assert.equal(부른.length, 6, `홈 일곱 가운데 여섯까지: ${부른.join(',')}`);
  assert.equal(new Set(부른).size, 6, '같은 홈을 두 번 부르지 않는다');
  assert.equal(구독.넘김최대, 3);
});

test('손잡이(서버 홈, GPT GA1): 모든 서버 홈의 몫이 바닥으로 확인되면 모델을 한 번도 부르지 않고 RESOURCE_EXHAUSTED로 끝나며, 바닥을 확인하지 못한 홈이 있으면 지금처럼 시도한다(12-11)', { timeout: 120_000 }, async (t) => {
  const 무대 = 서버홈무대();
  t.after(() => 무대.치우기());
  const 바닥 = { weekly: 0.5, h5: 0 };
  const env = { ...무대.env, FAKE_AGY_USAGE: JSON.stringify({ 'synk-argon-77yuhbs': 바닥, 'synk-argon-unmet25': { weekly: 0, h5: 0.5 }, 'synk-argon-yuhobuilds': 바닥 }) };
  const r = await CLI({ env }, 카본(무대));
  assert.equal(r.code, 2, r.stderr);
  assert.match(r.stderr, /RESOURCE_EXHAUSTED: 모든 서버 agy 계정의 몫이 바닥이다/);
  assert.deepEqual(무대.부름(), [], '모델 호출 0회');
  assert.equal(무대.몫읽음().length, 3, '/usage로 세 홈의 바닥을 확인했다');
  // 한 홈의 몫을 못 읽으면(꼴이 다름 → null) 바닥을 확인하지 못했으니 첫 서버 홈으로 시도한다
  fs.rmSync(path.join(무대.뿌리, 'cache.json'), { force: true });
  const env2 = { ...무대.env, FAKE_AGY_USAGE: JSON.stringify({ 'synk-argon-77yuhbs': 바닥, 'synk-argon-unmet25': { weekly: '?', h5: '?' }, 'synk-argon-yuhobuilds': 바닥 }) };
  const r2 = await CLI({ env: env2 }, 카본(무대));
  assert.equal(r2.code, 0, r2.stderr);
  assert.equal(무대.부름().length, 1, '모를 때는 지금처럼 부른다');
  // 넘기며부르기: 고른 계정에 모두바닥이 붙어 있으면 부름을 0회로 막는다
  let 부른 = 0;
  await assert.rejects(구독.넘기며부르기({ 고르기: () => ({ 이름: '77yuhbs', 집: null, 서버홈: 무대.홈('77yuhbs'), 몫: null, 까닭: '모든 서버 계정의 몫이 바닥으로 확인됨', 모두바닥: true }),
    부름: async () => { 부른 += 1; return {}; }, 알림: () => {} }), /RESOURCE_EXHAUSTED/);
  assert.equal(부른, 0);
});

/* ── 웹 먼저(12-16 유호님 「이것도 전부 옮겨」) ─────────────────────────────────
 * 웹먼저(부르기) · --웹(손잡이)을 준 카본 부름만 웹 카본(바꿔 끼운 웹묻기)이 먼저 받고, 던지면 같은 요청을 agy로 한 번 넘긴다.
 * 진짜 웹과 agy는 부르지 않는다(agy는 가짜 agy 무대, 손잡이는 넘기며를 바꿔 끼운다). */
function 웹받이(답 = { text: '{"subject":"제목","body":"본문"}', 초: 3, selectedModel: 'gemini-4-carbon-web' }) {
  const 받은 = [];
  const 묻기 = async (요청) => { 받은.push(요청); if (답 instanceof Error) throw 답; return 답; };
  return { 받은, 묻기 };
}
function 오류줄받기(t) {
  const 줄 = [];
  const 옛 = console.error;
  console.error = (...a) => { 줄.push(a.join(' ')); };
  t.after(() => { console.error = 옛; });
  return 줄;
}
const 가짜agy환경 = (무대) => ({ SYNK_AGY_BIN: 무대.env.SYNK_AGY_BIN, SYNK_AGY_SETTINGS: 무대.env.SYNK_AGY_SETTINGS, FAKE_AGY_MODE: 'exit',
  FAKE_AGY_LOG: 무대.env.FAKE_AGY_LOG, SYNK_CARBON_ROUTE: undefined, SYNK_AGY_ROLE: undefined });

test('부르기(웹먼저): 카본은 웹이 먼저 받아 agy 기록과 같은 꼴로 돌려주고, 스키마 · 역할 · 답분 20 · 제한 35분 바닥을 웹에 넘긴다(12-16)', async (t) => {
  환경바꾸기(t, { SYNK_CARBON_ROUTE: undefined });
  const 웹 = 웹받이();
  const 틀 = { type: 'object', properties: { subject: { type: 'string' }, body: { type: 'string' } }, required: ['subject', 'body'] };
  const 기록 = await 구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', 역할: '기본', timeoutMs: 6 * 60_000, schema: 틀, prompt: '고쳐 쓸 글',
    웹먼저: true, 웹묻기: 웹.묻기, 플랫폼: 'win32' });
  assert.deepEqual(기록, {
    text: '{"subject":"제목","body":"본문"}', modelVersion: 'gemini-4-carbon-web', finishReason: 'SUCCESS', usage: null, route: 'gemini-web',
    requestedModel: 'gemini-4-carbon', requestedThinking: 'high', selectedModel: 'gemini-4-carbon-web', 통로: '웹',
  });
  assert.equal(웹.받은.length, 1, '웹은 한 번만');
  const [r] = 웹.받은;
  assert.deepEqual(r.글자료, [{ 이름: '의뢰', 글: '고쳐 쓸 글' }], '의뢰 전문은 글 파일로 붙인다');
  assert.deepEqual(r.스키마, 틀);
  assert.equal('받을꼴' in r, false, '스키마가 있으면 받을꼴을 따로 주지 않는다');
  assert.deepEqual([r.역할, r.답분, r.제한ms], ['기본', 20, 35 * 60_000], 'agy 6분이 아니라 웹 바닥 35분');
  assert.ok(r.지시.length < 4000);
  assert.match(r.지시, /첨부한 글 파일 「의뢰」/);
  assert.match(r.지시, /검색하거나 다른 자료를 찾지 말고/, 'agy의 「도구 없이」와 같은 뜻');
});

test('부르기(웹먼저): 스키마가 없으면 받을꼴 「글」(웹받을꼴 json이면 json), 100KB 넘는 의뢰는 답분 30, 35분보다 긴 제한은 그대로 넘긴다(12-16)', async (t) => {
  환경바꾸기(t, { SYNK_CARBON_ROUTE: undefined });
  const 웹 = 웹받이({ text: 'id | 판정 | 까닭 | 고친 문장', 초: 1 });
  const 글기록 = await 구독.부르기({ model: 'gemini-4-carbon', prompt: '짧은 의뢰', 웹먼저: true, 웹묻기: 웹.묻기, 플랫폼: 'win32' });
  assert.deepEqual([글기록.text, 글기록.selectedModel, 글기록.route], ['id | 판정 | 까닭 | 고친 문장', 'gemini-4-carbon-web', 'gemini-web']);
  await 구독.부르기({ model: 'gemini-4-carbon', prompt: '짧은 의뢰', 웹먼저: true, 웹받을꼴: 'json', 웹묻기: 웹.묻기, 플랫폼: 'win32' });
  const 아르곤 = await 구독.부르기({ model: 'gemini-4-argon', thinking: 'low', prompt: '가'.repeat(40_000), timeoutMs: 50 * 60_000, 웹먼저: true, 웹묻기: 웹.묻기, 플랫폼: 'win32' });
  assert.deepEqual(웹.받은.map((r) => [r.받을꼴, r.답분, r.제한ms, r.스키마 ?? null]),
    [['글', 20, 35 * 60_000, null], ['json', 20, 35 * 60_000, null], ['글', 30, 50 * 60_000, null]]);
  assert.deepEqual([아르곤.requestedModel, 아르곤.requestedThinking], ['gemini-4-argon', 'low'], '아르곤 요청도 카본으로 올려 웹이 받는다');
});

test('부르기(웹먼저): 웹이 던지거나 빈 답이면 까닭 한 줄을 남기고 같은 요청을 agy로 한 번 넘긴다(12-16)', { timeout: 60_000 }, async (t) => {
  const 무대 = 무대만들기('exit');
  t.after(() => 무대.치우기());
  환경바꾸기(t, 가짜agy환경(무대));
  const 줄 = 오류줄받기(t);
  const 막힘 = 웹받이(new Error('카본 웹으로 보내지 못했다(줄이 모두 막혔거나 꺼짐)'));
  const 기록 = await 구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt: '짧은 질문', 웹먼저: true, 웹묻기: 막힘.묻기, 플랫폼: 'win32' });
  assert.equal(막힘.받은.length, 1);
  assert.equal(기록.route, 'google-ai-subscription');
  assert.equal(기록.selectedModel, 'gemini-4-carbon-high');
  assert.match(기록.text, /^가짜 답 \d+$/);
  assert.equal(무대.남긴것().length, 1, 'agy는 한 번만 띄운다');
  assert.ok(줄.some((s) => s.includes('참고: 카본 웹 막힘 — 같은 요청을 agy로 한 번 넘긴다(카본 웹으로 보내지 못했다(줄이 모두 막혔거나 꺼짐))')), 줄.join('\n'));
  const 빈 = 웹받이({ text: '   ' });
  const 둘째 = await 구독.부르기({ model: 'gemini-4-carbon', prompt: '짧은 질문', 웹먼저: true, 웹묻기: 빈.묻기, 플랫폼: 'win32' });
  assert.equal(둘째.route, 'google-ai-subscription');
  assert.equal(무대.남긴것().length, 2);
  assert.ok(줄.some((s) => /카본 웹이 빈 답을 냈다/.test(s)));
});

test('부르기: 웹먼저가 없거나, 카본이 아니거나, Windows가 아니거나, 손 스위치가 agy거나, 가짜 agy 시험이면 웹을 부르지 않고 예전처럼 agy다(12-16)', { timeout: 60_000 }, async (t) => {
  const 무대 = 무대만들기('exit');
  t.after(() => 무대.치우기());
  환경바꾸기(t, 가짜agy환경(무대));
  const 웹 = 웹받이();
  // 바꿔 끼우지 않은 진짜 웹 함수는 가로채 부른 횟수만 센다(가드가 망가져도 시험이 진짜 웹에 가지 않게)
  const 진짜웹 = t.mock.method(require('../tools/lib/카본웹부르기.js'), '카본웹묻기', async () => { throw new Error('진짜 웹을 불렀다'); });
  const 부름 = (더) => 구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt: '짧은 질문', 웹묻기: 웹.묻기, 플랫폼: 'win32', ...더 });
  assert.equal((await 부름({})).route, 'google-ai-subscription', '웹먼저를 주지 않은 부름(몽골어 · 현지어 대조, 문의 답장 등)은 agy 그대로');
  assert.equal((await 부름({ 웹먼저: true, model: 'gemini-4-neon', thinking: 'xhigh' })).route, 'google-ai-subscription');
  assert.equal((await 부름({ 웹먼저: true, 플랫폼: 'linux' })).route, 'google-ai-subscription');
  assert.equal((await 구독.부르기({ model: 'gemini-4-carbon', prompt: '짧은 질문', 웹먼저: true, 플랫폼: 'win32' })).route, 'google-ai-subscription',
    '웹묻기를 바꿔 끼우지 않은 가짜 agy 시험은 진짜 웹에 가지 않는다');
  process.env.SYNK_CARBON_ROUTE = 'agy';
  assert.equal((await 부름({ 웹먼저: true })).route, 'google-ai-subscription');
  assert.equal(웹.받은.length, 0);
  assert.equal(진짜웹.mock.callCount(), 0);
  assert.equal(무대.남긴것().length, 5);
});

test('부르기: 검수 역할 · 검수를 준 부름은 2027-01-03까지 웹먼저 · 스튜디오먼저를 줘도 바로 agy이고, 1월 4일부터는 다시 웹이 먼저다(12-24)', { timeout: 60_000 }, async (t) => {
  const 무대 = 무대만들기('exit');
  t.after(() => 무대.치우기());
  환경바꾸기(t, 가짜agy환경(무대));
  const 웹 = 웹받이();
  const 안에 = Date.parse('2026-12-25T09:00:00+09:00'), 뒤 = Date.parse('2027-01-04T00:00:00+09:00');
  const 부름 = async (더) => (await 구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt: '짧은 질문', 웹먼저: true, 웹묻기: 웹.묻기, 플랫폼: 'win32', 지금: 안에, ...더 })).route;
  assert.equal(await 부름({ 역할: '현지어대조', 웹먼저: false, 스튜디오먼저: true }), 'google-ai-subscription', '현지어 대조');
  assert.equal(await 부름({ 검수: true }), 'google-ai-subscription', '역할 없이 검수를 준 부름(문항 검수)');
  assert.equal(웹.받은.length, 0);
  assert.equal(await 부름({ 역할: '기본' }), 'gemini-web', '검수가 아닌 글은 웹 그대로');
  assert.equal(await 부름({ 역할: '카본검수', 지금: 뒤 }), 'gemini-web', '1월 4일부터 웹');
  assert.equal(무대.남긴것().length, 2);
});

test('그림(12-24): 부르기의 그림들은 agy 방에 그림1 · 그림2로 놓이고 열어 보라는 말이 앞에 붙으며, 웹먼저를 줘도 웹으로 가지 않는다', { timeout: 60_000 }, async (t) => {
  const 무대 = 무대만들기('exit');
  t.after(() => 무대.치우기());
  환경바꾸기(t, 가짜agy환경(무대));
  const 웹 = 웹받이();
  const 그림들 = ['넓은화면.png', '좁은화면.JPG'].map((n) => { const f = path.join(무대.뿌리, n); fs.writeFileSync(f, 그림몸[path.extname(n).slice(1).toLowerCase()]); return f; });
  const 기록 = await 구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt: '짧은 질문', 그림들, 웹먼저: true, 웹묻기: 웹.묻기, 플랫폼: 'win32' });
  assert.equal(기록.route, 'google-ai-subscription');
  assert.equal(웹.받은.length, 0, '웹 길은 글만 싣는다');
  const [부른] = 무대.남긴것();
  assert.deepEqual(부른.그림, 구독.그림이름들(그림들));
  assert.deepEqual(부른.그림, ['그림1.png', '그림2.jpg']);
  assert.match(부른.머리, /^\[이 요청은 그림 2장을 눈으로 보고 답한다\].*그림1\.png, 그림2\.jpg.*read_file/);

  // 한 장이라도 열지 않고 낸 답은 받지 않는다(12-25 검수 A1 · GA1) — SUCCESS와 그럴듯한 답이 와도 실패다
  process.env.FAKE_AGY_SKIP = '그림2.jpg';
  t.after(() => { delete process.env.FAKE_AGY_SKIP; });
  await assert.rejects(구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt: '짧은 질문', 그림들 }), /열지 않고 답했다\(그림2\.jpg\)/);
});

test('연파일(12-25): agy가 남긴 실제 사건 — 그림 · 영상을 연 것만 세고, 글로 열린 가짜 그림 · 없는 파일 · 여는 중은 세지 않는다', () => {
  const 방 = 'C:\\Users\\q1212\\AppData\\Local\\Temp\\synk-agy-review-ev\\';
  const 사건 = (state, 이름, 정보 = {}, 옵션 = {}, tool_name = 'read_file') => ({ event: 'step_update', step_update: { conversation_id: 'a', step_index: 2, state, step_type: 'tool', tool_name,
    duration_seconds: 1.2, tool_info: { name: tool_name, parameters: { ...옵션, Path: 방 + 이름 }, ...정보 } } });
  assert.equal(구독.연파일(사건('DONE', '그림1.png')), `${방}그림1.png`);
  assert.equal(구독.연파일(사건('DONE', '그림1.png', {}, { ImageOptions: { MediaResolution: 'high' } })), `${방}그림1.png`);
  assert.equal(구독.연파일(사건('DONE', 'target.mp4', {}, { VideoOptions: { ContentLayers: ['frames', 'audio'] } })), `${방}target.mp4`);
  assert.equal(구독.연파일(사건('ACTIVE', '그림1.png')), '', '여는 중');
  assert.equal(구독.연파일(사건('DONE', '그림1.png', { output: '1 lines, 1 bytes' })), '', '글로 열린 깨진 그림');
  assert.equal(구독.연파일(사건('ERROR', '그림9.png', { error: { type: 'TOOL_ERROR', message: 'file does not exist' } })), '');
  assert.equal(구독.연파일(사건('DONE', '그림1.png', {}, {}, 'list_dir')), '', '목록만 본 것');
  assert.equal(구독.연파일({ event: 'step_update', step_update: { state: 'DONE', step_type: 'agent_response' } }), '');
});

test('연것확인(12-25): 이번 방에 둔 그 파일을 모두 열었을 때만 지나간다 — 이름만 같은 다른 방의 파일은 세지 않는다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-room-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const [방, 딴방] = ['방', '딴방'].map((n) => { const d = path.join(뿌리, n); fs.mkdirSync(d); return d; });
  const 이름들 = ['그림1.png', '그림2.jpg'];
  assert.doesNotThrow(() => 구독.연것확인({ 연것: 이름들.map((n) => path.join(방, n)) }, 방, 이름들));
  assert.doesNotThrow(() => 구독.연것확인({ 연것: ['./그림1.png', '그림2.jpg'.normalize('NFD')] }, 방, 이름들), '방 안의 상대 경로 · 풀어 쓴 한글');
  assert.doesNotThrow(() => 구독.연것확인({ 연것: 이름들.map((n) => path.join(fs.realpathSync.native(방), n)) }, 방, 이름들), '줄인 이름이나 링크를 푼 경로');
  assert.throws(() => 구독.연것확인({ 연것: [path.join(방, '그림1.png')] }, 방, 이름들), /열지 않고 답했다\(그림2\.jpg\)/);
  assert.throws(() => 구독.연것확인({ 연것: 이름들.map((n) => path.join(딴방, n)) }, 방, 이름들), /그림1\.png, 그림2\.jpg/);
  assert.throws(() => 구독.연것확인({}, 방, ['그림1.png']), /열지 않고/);
  if (process.platform === 'win32') assert.doesNotThrow(() => 구독.연것확인({ 연것: [path.join(방, '그림1.PNG').toUpperCase().replaceAll('\\', '/')] }, 방, ['그림1.png']));
});

test('그림확인(12-24): 없는 파일 · 빈 파일 · 그림이 아닌 파일 · 한도를 넘는 수는 agy를 부르기 전에 멈춘다', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-pic-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 쓰기 = (n, 몸) => { const f = path.join(d, n); fs.writeFileSync(f, 몸); return f; };
  const 좋은 = 쓰기('가.webp', 그림몸.webp);
  for (const [n, 몸] of [['나.png', 그림몸.png], ['다.jpg', 그림몸.jpg], ['이름만다른.png', 그림몸.jpg]]) assert.equal(구독.그림확인([쓰기(n, 몸)]).length, 1, n);
  for (const 몸 of ['x', '<html>', Buffer.alloc(40)]) assert.throws(() => 구독.그림확인([쓰기('깨진.png', 몸)]), /깨진 파일/, 'agy가 글로 연다');
  assert.deepEqual(구독.그림확인(좋은), [좋은]);
  assert.deepEqual(구독.그림확인(null), []);
  assert.throws(() => 구독.그림확인([path.join(d, '없다.png')]), /그림 파일이 없다/);
  assert.throws(() => 구독.그림확인([쓰기('빈.png', '')]), /비었다/);
  assert.throws(() => 구독.그림확인([쓰기('글.txt', 'x')]), /그림 파일\(png/);
  assert.throws(() => 구독.그림확인(Array(구독.그림한도 + 1).fill(좋은)), /10장까지/);
  await assert.rejects(구독.부르기({ model: 'gemini-4-carbon', prompt: '질문', 그림들: [path.join(d, '없다.png')] }), /그림 파일이 없다/);
  await assert.rejects(구독.main(['--model', 'gemini-4-carbon', '-o', path.join(d, 'a.json'), '--그림'], { 읽기: () => '질문', 넘기며: async () => { throw new Error('불리면 안 된다'); } }), /--그림 뒤에/);
});

test('손잡이 --검수 · --그림(12-24): --검수는 기간 안에 --웹을 건너뛰고, --그림은 넘기며에 그대로 싣는다', async (t) => {
  환경바꾸기(t, { SYNK_CARBON_NOW: '2026-12-25T09:00:00+09:00', SYNK_AGY_ROLE: undefined });
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-pic-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 그림 = path.join(d, '가.png');
  fs.writeFileSync(그림, 그림몸.png);
  const 웹 = 웹받이(), 넘긴 = [];
  const 넘기며 = async (a) => { 넘긴.push(a); return 0; };
  const 부름 = (...더) => 구독.main(['--model', 'gemini-4-carbon', '--thinking', 'high', '-o', path.join(d, 'a.json'), '--웹', ...더], { 읽기: () => '질문', 웹묻기: 웹.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  await 부름('--검수');
  await 부름('--그림', 그림);
  assert.equal(웹.받은.length, 0);
  assert.deepEqual(넘긴.map((a) => a.그림들 ?? null), [null, [그림]]);
  await 부름();
  assert.equal(웹.받은.length, 1, '검수가 아닌 글은 웹 그대로');
});

test('손잡이 --웹: 웹 카본이 받으면 -o에 웹 기록을 쓰고, 던지면 같은 글과 출력으로 agy(넘기며)에 한 번 넘기며, --웹이 없으면 웹을 부르지 않는다(12-16)', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-web-cli-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 출력 = path.join(방, 'out', 'answer.json');
  const 넘김 = [];
  const 넘기며 = async (요청) => { 넘김.push(요청); return { text: 'agy 답', route: 'google-ai-subscription' }; };
  const 줄 = 오류줄받기(t);
  const 인자 = ['--model', 'gemini-4-carbon', '--thinking', 'high', '--timeout', '1500000', '-o', 출력];
  const 웹 = 웹받이({ text: 'id | 판정 | 까닭 | 고친 문장\n1 | 통과 | - | -', 초: 9 });
  const 기록 = await 구독.main([...인자, '--웹'], { 읽기: () => '14편 검사 의뢰', 웹묻기: 웹.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  assert.equal(기록.route, 'gemini-web');
  assert.deepEqual(JSON.parse(fs.readFileSync(출력, 'utf8')), 기록);
  assert.deepEqual([웹.받은[0].받을꼴, 웹.받은[0].제한ms, 웹.받은[0].답분, 웹.받은[0].역할], ['글', 35 * 60_000, 20, '기본'], '--timeout 25분보다 웹 바닥 35분이 길다');
  assert.deepEqual(웹.받은[0].글자료, [{ 이름: '의뢰', 글: '14편 검사 의뢰' }]);
  assert.equal(넘김.length, 0);
  fs.rmSync(출력);
  const 막힘 = 웹받이(new Error('카본 웹 답이 보낸 뒤 38분 안에 오지 않았다'));
  const 둘째 = await 구독.main([...인자, '--웹'], { 읽기: () => '14편 검사 의뢰', 웹묻기: 막힘.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  assert.equal(둘째.text, 'agy 답');
  assert.equal(넘김.length, 1);
  assert.deepEqual([넘김[0].prompt, 넘김[0].out, 넘김[0].timeoutMs, 넘김[0].model, 넘김[0].역할], ['14편 검사 의뢰', 출력, 1_500_000, 'gemini-4-carbon', '기본']);
  assert.equal(fs.existsSync(출력), false, '웹이 던지면 -o는 agy 쪽이 쓴다');
  assert.ok(줄.some((s) => /카본 웹 막힘 — 같은 요청을 agy로 한 번 넘긴다\(카본 웹 답이 보낸 뒤 38분 안에 오지 않았다\)/.test(s)), 줄.join('\n'));
  const 안씀 = 웹받이();
  await 구독.main(인자, { 읽기: () => '의뢰', 웹묻기: 안씀.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  await 구독.main([...인자, '--웹'], { 읽기: () => '의뢰', 웹묻기: 안씀.묻기, 넘기며, 플랫폼: 'win32', env: { SYNK_CARBON_ROUTE: 'agy' } });
  await 구독.main([...인자, '--웹'], { 읽기: () => '의뢰', 웹묻기: 안씀.묻기, 넘기며, 플랫폼: 'linux', env: {} });
  await 구독.main(['--model', 'gemini-4-neon', '--thinking', 'xhigh', '-o', 출력, '--웹'], { 읽기: () => '의뢰', 웹묻기: 안씀.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  assert.equal(안씀.받은.length, 0);
  assert.equal(넘김.length, 5);
});

/* ── AI 스튜디오 먼저(12-18 유호님 「옮겨 줘」) ─────────────────────────────
 * 스튜디오먼저(부르기)를 준 카본 · 하이드로젠 high 부름만 AI 스튜디오(바꿔 끼운 웹묻기)가 먼저 받고, 던지면 같은 요청을 agy로 한 번 넘긴다.
 * 진짜 스튜디오와 agy는 부르지 않는다(agy는 가짜 agy 무대). */
test('스튜디오모델고르기: agy가 부를 이름(아르곤 → 카본, 3.8-flash → 하이드로젠)이 카본 · 하이드로젠 high일 때만 고른다(12-18)', () => {
  assert.deepEqual([...구독.스튜디오모델들], ['gemini-4-carbon', 'gemini-4-hydrogen']);
  assert.equal(구독.스튜디오모델고르기('gemini-4-carbon'), 'gemini-4-carbon');
  assert.equal(구독.스튜디오모델고르기('gemini-4-hydrogen', 'high'), 'gemini-4-hydrogen');
  assert.equal(구독.스튜디오모델고르기('gemini-4-argon', 'low'), 'gemini-4-carbon', '아르곤은 수준과 상관없이 카본 high');
  assert.equal(구독.스튜디오모델고르기('gemini-3.8-flash'), 'gemini-4-hydrogen');
  assert.equal(구독.스튜디오모델고르기('gemini-3.8-flash-low'), null, '수준 붙은 low는 보내지 않는다');
  assert.equal(구독.스튜디오모델고르기('gemini-4-carbon', 'medium'), null);
  assert.equal(구독.스튜디오모델고르기('gemini-4-neon', 'high'), null, '놀이터 목록에서 확인하지 않은 모델');
});

test('부르기(스튜디오먼저): 카본 · 하이드로젠 high는 AI 스튜디오가 먼저 받아 agy 기록과 같은 꼴로 돌려주고, 의뢰 그대로 · 고른 모델 · 역할 · 제한 20분 바닥을 넘긴다(12-18)', async (t) => {
  환경바꾸기(t, { SYNK_CARBON_ROUTE: undefined });
  const 스튜디오 = 웹받이({ text: '{"줄":[]}', 초: 2, selectedModel: 'gemini-4-carbon-studio' });
  const 틀 = { type: 'object', properties: { 줄: { type: 'array' } }, required: ['줄'] };
  const 기록 = await 구독.부르기({ model: 'gemini-4-carbon', thinking: 'high', 역할: '현지어대조', timeoutMs: 6 * 60_000, schema: 틀, prompt: '문법을 채점해라 [p1] 글',
    스튜디오먼저: true, 웹묻기: 스튜디오.묻기, 플랫폼: 'win32' });
  assert.deepEqual(기록, {
    text: '{"줄":[]}', modelVersion: 'gemini-4-carbon-studio', finishReason: 'SUCCESS', usage: null, route: 'ai-studio',
    requestedModel: 'gemini-4-carbon', requestedThinking: 'high', selectedModel: 'gemini-4-carbon-studio', 통로: '스튜디오',
  });
  assert.equal(스튜디오.받은.length, 1, '스튜디오는 한 번만');
  const [r] = 스튜디오.받은;
  assert.equal(r.지시, '문법을 채점해라 [p1] 글', '지시 한도가 없어 의뢰를 글 파일 없이 그대로 싣는다');
  assert.equal('글자료' in r, false);
  assert.deepEqual([r.곳, r.스튜디오, r.역할, r.제한ms, r.스키마], ['스튜디오', { 모델: 'gemini-4-carbon' }, '현지어대조', 20 * 60_000, 틀]);
  assert.equal('받을꼴' in r, false, '스키마가 있으면 받을꼴을 따로 주지 않는다');

  const 둘 = 웹받이({ text: '직역', 초: 1 });
  const 하 = await 구독.부르기({ model: 'gemini-4-hydrogen', prompt: '직역해라', 스튜디오먼저: true, 웹묻기: 둘.묻기, 플랫폼: 'win32' });
  await 구독.부르기({ model: 'gemini-3.8-flash', prompt: '직역해라', 스튜디오먼저: true, 웹받을꼴: 'json', 웹묻기: 둘.묻기, 플랫폼: 'win32' });
  await 구독.부르기({ model: 'gemini-4-argon', thinking: 'low', prompt: '채점해라', timeoutMs: 30 * 60_000, 스튜디오먼저: true, 웹묻기: 둘.묻기, 플랫폼: 'win32' });
  assert.deepEqual([하.selectedModel, 하.route, 하.통로], ['gemini-4-hydrogen-studio', 'ai-studio', '스튜디오'], '답에 모델 이름이 없으면 고른 모델에 -studio');
  assert.deepEqual(둘.받은.map((x) => [x.스튜디오.모델, x.받을꼴, x.제한ms]),
    [['gemini-4-hydrogen', '글', 20 * 60_000], ['gemini-4-hydrogen', 'json', 20 * 60_000], ['gemini-4-carbon', '글', 30 * 60_000]]);

  const 함께 = 웹받이();
  assert.equal((await 구독.부르기({ model: 'gemini-4-carbon', prompt: '고쳐 쓸 글', 웹먼저: true, 스튜디오먼저: true, 웹묻기: 함께.묻기, 플랫폼: 'win32' })).route, 'gemini-web',
    '웹먼저와 함께 주면 카본은 웹이 먼저');
  assert.equal((await 구독.부르기({ model: 'gemini-4-hydrogen', prompt: '직역해라', 웹먼저: true, 스튜디오먼저: true, 웹묻기: 함께.묻기, 플랫폼: 'win32' })).route, 'ai-studio',
    '웹은 카본만 받으니 하이드로젠은 스튜디오로');
  assert.deepEqual(함께.받은.map((x) => x.곳 ?? '웹'), ['웹', '스튜디오']);
});

test('부르기(스튜디오먼저): 스튜디오가 던지거나 빈 답이면 까닭 한 줄을 남기고 같은 요청을 agy로 한 번 넘긴다(12-18)', { timeout: 60_000 }, async (t) => {
  const 무대 = 무대만들기('exit');
  t.after(() => 무대.치우기());
  환경바꾸기(t, 가짜agy환경(무대));
  const 줄 = 오류줄받기(t);
  const 막힘 = 웹받이(new Error('카본 AI 스튜디오로 받지 못했다(실행기가 줄을 바꿔 보내고도 답이 없다)'));
  const 기록 = await 구독.부르기({ model: 'gemini-4-hydrogen', thinking: 'high', prompt: '직역해라', 스튜디오먼저: true, 웹묻기: 막힘.묻기, 플랫폼: 'win32' });
  assert.equal(막힘.받은.length, 1);
  assert.equal(기록.route, 'google-ai-subscription');
  assert.match(기록.selectedModel, /^gemini-4-hydrogen/);
  assert.equal(무대.남긴것().length, 1, 'agy는 한 번만 띄운다');
  assert.ok(줄.some((s) => s.includes('참고: AI 스튜디오 막힘 — 같은 요청을 agy로 한 번 넘긴다(카본 AI 스튜디오로 받지 못했다')), 줄.join('\n'));
  const 빈 = 웹받이({ text: '   ' });
  const 둘째 = await 구독.부르기({ model: 'gemini-4-carbon', prompt: '채점해라', 스튜디오먼저: true, 웹묻기: 빈.묻기, 플랫폼: 'win32' });
  assert.equal(둘째.route, 'google-ai-subscription');
  assert.equal(무대.남긴것().length, 2);
  assert.ok(줄.some((s) => /AI 스튜디오가 빈 답을 냈다/.test(s)));
});

test('부르기: 스튜디오먼저가 없거나, 카본 · 하이드로젠 high가 아니거나, Windows가 아니거나, 손 스위치가 agy거나, 가짜 agy 시험이면 스튜디오를 부르지 않고 agy다(12-18)', { timeout: 60_000 }, async (t) => {
  const 무대 = 무대만들기('exit');
  t.after(() => 무대.치우기());
  환경바꾸기(t, 가짜agy환경(무대));
  const 스튜디오 = 웹받이();
  // 바꿔 끼우지 않은 진짜 함수는 가로채 부른 횟수만 센다(가드가 망가져도 시험이 진짜 스튜디오에 가지 않게)
  const 진짜 = t.mock.method(require('../tools/lib/카본웹부르기.js'), '카본웹묻기', async () => { throw new Error('진짜 스튜디오를 불렀다'); });
  const 부름 = (더) => 구독.부르기({ model: 'gemini-4-hydrogen', thinking: 'high', prompt: '직역해라', 웹묻기: 스튜디오.묻기, 플랫폼: 'win32', ...더 });
  assert.equal((await 부름({})).route, 'google-ai-subscription', '스튜디오먼저를 주지 않은 부름(문의 답장 등 남의 글이 든 부름)은 agy 그대로');
  assert.equal((await 부름({ 스튜디오먼저: true, model: 'gemini-4-neon', thinking: 'xhigh' })).route, 'google-ai-subscription', '놀이터에서 확인하지 않은 모델');
  assert.equal((await 부름({ 스튜디오먼저: true, thinking: 'low' })).route, 'google-ai-subscription', 'high가 아니면 보내지 않는다');
  assert.equal((await 부름({ 스튜디오먼저: true, 플랫폼: 'linux' })).route, 'google-ai-subscription');
  assert.equal((await 구독.부르기({ model: 'gemini-4-hydrogen', prompt: '직역해라', 스튜디오먼저: true, 플랫폼: 'win32' })).route, 'google-ai-subscription',
    '웹묻기를 바꿔 끼우지 않은 가짜 agy 시험은 진짜 스튜디오에 가지 않는다');
  process.env.SYNK_CARBON_ROUTE = 'agy';
  assert.equal((await 부름({ 스튜디오먼저: true })).route, 'google-ai-subscription');
  assert.equal(스튜디오.받은.length, 0);
  assert.equal(진짜.mock.callCount(), 0);
  assert.equal(무대.남긴것().length, 6);
});

test('손잡이 --스튜디오: AI 스튜디오가 받으면 -o에 스튜디오 기록을 쓰고, 던지면 같은 글과 출력으로 agy(넘기며)에 한 번 넘기며, --스튜디오가 없거나 --웹이 맡으면 스튜디오를 부르지 않는다(12-18)', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-studio-cli-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 출력 = path.join(방, 'out', 'answer.json');
  const 넘김 = [];
  const 넘기며 = async (요청) => { 넘김.push(요청); return { text: 'agy 답', route: 'google-ai-subscription' }; };
  const 줄 = 오류줄받기(t);
  const 인자 = ['--model', 'gemini-4-carbon', '--thinking', 'high', '-o', 출력];
  const 스튜디오 = 웹받이({ text: '# 제목\n\n본문', 초: 40 });
  const 기록 = await 구독.main([...인자, '--스튜디오'], { 읽기: () => '질문형 글 지시', 웹묻기: 스튜디오.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  assert.deepEqual([기록.route, 기록.통로, 기록.selectedModel, 기록.text], ['ai-studio', '스튜디오', 'gemini-4-carbon-studio', '# 제목\n\n본문']);
  assert.deepEqual(JSON.parse(fs.readFileSync(출력, 'utf8')), 기록);
  const [r] = 스튜디오.받은;
  assert.deepEqual([r.지시, r.받을꼴, r.곳, r.스튜디오, r.제한ms], ['질문형 글 지시', '글', '스튜디오', { 모델: 'gemini-4-carbon' }, 20 * 60_000]);
  assert.equal(넘김.length, 0);
  fs.rmSync(출력, { force: true });
  const 막힘 = 웹받이(new Error('카본 AI 스튜디오로 받지 못했다(실행기가 줄을 바꿔 보내고도 답이 없다)'));
  const 둘째 = await 구독.main([...인자, '--스튜디오'], { 읽기: () => '질문형 글 지시', 웹묻기: 막힘.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  assert.equal(둘째.route, 'google-ai-subscription');
  assert.equal(넘김.length, 1);
  assert.deepEqual([넘김[0].prompt, 넘김[0].out, 넘김[0].model], ['질문형 글 지시', 출력, 'gemini-4-carbon']);
  assert.ok(줄.some((s) => /AI 스튜디오 막힘 — 같은 요청을 agy로 한 번 넘긴다\(카본 AI 스튜디오로 받지 못했다/.test(s)), 줄.join('\n'));
  const 안씀 = 웹받이();
  await 구독.main(인자, { 읽기: () => '의뢰', 웹묻기: 안씀.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  await 구독.main([...인자, '--스튜디오'], { 읽기: () => '의뢰', 웹묻기: 안씀.묻기, 넘기며, 플랫폼: 'win32', env: { SYNK_CARBON_ROUTE: 'agy' } });
  await 구독.main([...인자, '--스튜디오'], { 읽기: () => '의뢰', 웹묻기: 안씀.묻기, 넘기며, 플랫폼: 'linux', env: {} });
  await 구독.main(['--model', 'gemini-4-neon', '--thinking', 'xhigh', '-o', 출력, '--스튜디오'], { 읽기: () => '의뢰', 웹묻기: 안씀.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  assert.equal(안씀.받은.length, 0);
  assert.equal(넘김.length, 5);
  const 웹 = 웹받이({ text: '웹 답', 초: 1 });
  const 셋째 = await 구독.main([...인자, '--웹', '--스튜디오'], { 읽기: () => '의뢰', 웹묻기: 웹.묻기, 넘기며, 플랫폼: 'win32', env: {} });
  assert.equal(셋째.route, 'gemini-web', '--웹과 함께 주면 카본은 웹이 맡는다');
  assert.deepEqual(웹.받은.map((x) => x.곳 ?? '웹'), ['웹']);
});

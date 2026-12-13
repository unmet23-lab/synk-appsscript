/* GPT시험관 — 낯선 사람 이해 시험의 셋째 시험관(다른 회사 눈, 2026-10-29). 낯선이시험.js가 만든 폴더의 질문 · 말 · 장면을
 * 그 순서 그대로 OpenAI Responses API에 보내 답_GPT.md로 받는다. 쓸 크레딧이 없으면 구독 경로(가짜 codex계정)로 묻고, 그것도 없으면 종료 3 — 돈 드는 길로 돌리지 않는다. 키는 찍지 않는다.
 * 가짜 서버(SYNK_OPENAI_BASE)와 임시 키 파일(OPENAI_KEY_FILE)만 쓴다 — 실제 API · ~/SYNK_보안은 건드리지 않는다. */
'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const 도구 = path.join(REPO, 'tools', 'GPT시험관.mjs');
const 가짜키 = 'sk-test-fake-tester-key-0123456789';

// 로컬 포트가 막힌 워커에서도 같은 요청과 응답을 fetch 경계에서 대조한다.
const 모의통신 = new Map();
function 서버(답) {
  return new Promise((resolve, reject) => {
    const 받은 = [];
    const s = http.createServer((req, res) => {
      const 조각 = [];
      req.on('data', (d) => 조각.push(d));
      req.on('end', () => {
        받은.push({ url: req.url, 머리: req.headers, 몸: Buffer.concat(조각).toString('utf8') });
        const { 상태 = 200, json } = 답(req);
        res.writeHead(상태, { 'Content-Type': 'application/json', 'x-request-id': 'req_fake' });
        res.end(JSON.stringify(json));
      });
    });
    s.once('error', e => {
      if (e.code !== 'EPERM') return reject(e);
      const 바탕 = 'http://127.0.0.1:1/v1';
      const { 상태 = 200, json } = 답();
      const 기록 = path.join(임시, 'requests.jsonl');
      const 대역 = path.join(임시, 'fetch.cjs');
      fs.writeFileSync(기록, '');
      fs.writeFileSync(대역, `
        global.fetch = async (url, { headers, body }) => {
          require('fs').appendFileSync(${JSON.stringify(기록)}, JSON.stringify({ url: new URL(url).pathname, 머리: headers, 몸: body }) + '\\n');
          return Response.json(${JSON.stringify(json)}, { status: ${상태}, headers: { 'x-request-id': 'req_fake' } });
        };
      `);
      모의통신.set(바탕, { 대역, 기록, 받은 });
      resolve({ 바탕, 받은, s: { close: () => 모의통신.delete(바탕) } });
    });
    s.listen(0, '127.0.0.1', () => resolve({ s, 받은, 바탕: `http://127.0.0.1:${s.address().port}/v1` }));
  });
}

/* 가짜 codex계정(구독 경로): FAKE_CODEX=ok면 -o 파일에 글 답을 쓴다. 그 밖이면 계정이 없을 때처럼 종료 3. 받은 인자 · 표준입력은 FAKE_CODEX_LOG에. 진짜 Codex는 부르지 않는다. */
const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'gpt-tester-'));
after(() => fs.rmSync(임시, { recursive: true, force: true }));
const 가짜구독 = path.join(임시, 'codex계정.js');
fs.writeFileSync(가짜구독, `
const fs = require('fs');
const a = process.argv.slice(2); const 값 = (f) => a[a.indexOf(f) + 1];
let 입력 = ''; process.stdin.on('data', (d) => { 입력 += d; });
process.stdin.on('end', () => {
  if (process.env.FAKE_CODEX_LOG) fs.writeFileSync(process.env.FAKE_CODEX_LOG, JSON.stringify({ 인자: a, 입력 }));
  if (process.env.FAKE_CODEX !== 'ok') { process.stderr.write('[codex계정] 쓸 수 있는 계정이 없다\\n'); process.exit(3); }
  fs.writeFileSync(값('-o'), '1. 구독으로 받은 답.\\n');
});
`);

function 돌리기(인자, env) {
  return new Promise((resolve) => {
    const 통신 = 모의통신.get(env.SYNK_OPENAI_BASE);
    const c = spawn(process.execPath, [...(통신 ? ['--require', 통신.대역] : []), 도구, ...인자], { cwd: REPO, env: { ...process.env, SYNK_CODEX_ROTATE: 가짜구독, ...env } });
    let 출력 = '';
    let 오류 = '';
    c.stdout.on('data', (d) => { 출력 += d; });
    c.stderr.on('data', (d) => { 오류 += d; });
    c.on('close', (code) => {
      if (통신) {
        const 줄들 = fs.readFileSync(통신.기록, 'utf8').split('\n').filter(Boolean);
        통신.받은.push(...줄들.slice(통신.받은.length).map(줄 => JSON.parse(줄)));
      }
      resolve({ code, 출력, 오류 });
    });
  });
}

/* 낯선이시험.js가 만드는 폴더 꼴 — 장면 둘(이름 순서를 일부러 거꾸로 만든다)과 지난 편 하나 */
function 시험폴더() {
  const d = fs.mkdtempSync(path.join(임시, '시험-'));
  fs.writeFileSync(path.join(d, '질문.md'), '너는 처음 본 사람이다.\n1. 이 영상이 말하려는 것 — 한 문장.');
  fs.writeFileSync(path.join(d, '말.txt'), '0.0s  안녕하세요\n2.1s  아니?!\n');
  fs.writeFileSync(path.join(d, '정지컷_02.jpg'), Buffer.from('jpeg-second'));
  fs.writeFileSync(path.join(d, '정지컷_01.jpg'), Buffer.from('jpeg-first'));
  fs.writeFileSync(path.join(d, '지난1_E8.jpg'), Buffer.from('jpeg-previous'));
  const 키 = path.join(d, 'openai.txt');
  fs.writeFileSync(키, `${가짜키}\n`);
  return { d, 키 };
}

const 성공 = () => ({
  json: { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: '1. 아니의 두 억양을 알려 준다.' }] }], usage: { input_tokens: 1000, output_tokens: 200 } },
});

test('질문 · 말 · 장면(이름 순) · 지난 편 순서로 Responses API에 보내고 답을 답_GPT.md에 받는다, 키는 찍지 않는다', async () => {
  const { s, 받은, 바탕 } = await 서버(성공);
  try {
    const t = 시험폴더();
    const r = await 돌리기([t.d], { SYNK_OPENAI_BASE: 바탕, OPENAI_KEY_FILE: t.키 });
    assert.strictEqual(r.code, 0, r.오류);
    assert.strictEqual(받은.length, 1);
    assert.strictEqual(받은[0].url, '/v1/responses');
    const 몸 = JSON.parse(받은[0].몸);
    assert.strictEqual(몸.model, 'gpt-6.1-sol');
    assert.strictEqual(몸.store, false);
    const 내용 = 몸.input[0].content;
    assert.match(내용[0].text, /너는 처음 본 사람이다/);
    assert.match(내용[1].text, /2\.1s {2}아니\?!/);
    const 이름표 = 내용.filter((c) => c.type === 'input_text' && /^\[.+\.jpg\]$/.test(c.text)).map((c) => c.text);
    assert.deepStrictEqual(이름표, ['[정지컷_01.jpg]', '[정지컷_02.jpg]', '[지난1_E8.jpg]']);
    const 그림 = 내용.filter((c) => c.type === 'input_image').map((c) => Buffer.from(c.image_url.split(',')[1], 'base64').toString());
    assert.deepStrictEqual(그림, ['jpeg-first', 'jpeg-second', 'jpeg-previous']);
    assert.match(fs.readFileSync(path.join(t.d, '답_GPT.md'), 'utf8'), /아니의 두 억양/);
    const 기록 = JSON.parse(fs.readFileSync(path.join(t.d, '답_GPT_기록.json'), 'utf8'));
    assert.strictEqual(기록.어림값USD, Number((1000 * 2e-6 + 200 * 10e-6).toFixed(4)));
    assert.ok(!`${r.출력}${r.오류}${JSON.stringify(기록)}`.includes(가짜키), '키가 출력 · 기록에 들어갔다');
  } finally {
    s.close();
  }
});

test('크레딧이 바닥나면 구독 경로로 같은 질문 · 말 · 장면(붙인 순서)을 묻고, 구독 계정도 없으면 종료 3 · 답 파일 없음', async () => {
  const { s, 받은, 바탕 } = await 서버(() => ({ 상태: 429, json: { error: { code: 'credit_balance_exhausted', message: 'exhausted' } } }));
  try {
    const 없음 = 시험폴더();
    const r0 = await 돌리기([없음.d], { SYNK_OPENAI_BASE: 바탕, OPENAI_KEY_FILE: 없음.키 });
    assert.strictEqual(r0.code, 3, r0.오류);
    assert.match(r0.오류, /구독 계정도 없다/);
    assert.ok(!fs.existsSync(path.join(없음.d, '답_GPT.md')));
    const t = 시험폴더();
    const 로그 = path.join(t.d, '구독받음.json');
    const r = await 돌리기([t.d], { SYNK_OPENAI_BASE: 바탕, OPENAI_KEY_FILE: t.키, FAKE_CODEX: 'ok', FAKE_CODEX_LOG: 로그 });
    assert.strictEqual(r.code, 0, r.오류);
    assert.strictEqual(받은.length, 2, 'API는 폴더마다 한 번만');
    assert.match(fs.readFileSync(path.join(t.d, '답_GPT.md'), 'utf8'), /구독\(Codex\)[\s\S]*구독으로 받은 답/);
    const 기록 = JSON.parse(fs.readFileSync(path.join(t.d, '답_GPT_기록.json'), 'utf8'));
    assert.deepStrictEqual([기록.키, 기록.어림값USD], ['구독', 0]);
    const 넘김 = JSON.parse(fs.readFileSync(로그, 'utf8'));
    assert.strictEqual(넘김.인자[넘김.인자.indexOf('-s') + 1], 'read-only');
    assert.deepStrictEqual(넘김.인자.filter((_, i, a) => a[i - 1] === '-i').map((p) => path.basename(p)), ['정지컷_01.jpg', '정지컷_02.jpg', '지난1_E8.jpg']);
    assert.ok(넘김.입력.includes('1. 이 영상이 말하려는 것') && 넘김.입력.includes('아니?!'));
    assert.ok(!`${r.출력}${r.오류}${JSON.stringify(기록)}${넘김.입력}`.includes(가짜키), '키가 출력 · 기록 · 구독 글에 들어갔다');
  } finally {
    s.close();
  }
});

test('질문.md나 장면 묶음이 없으면 부르기 전에 종료 2', async () => {
  const { s, 받은, 바탕 } = await 서버(성공);
  try {
    const t = 시험폴더();
    fs.rmSync(path.join(t.d, '질문.md'));
    const 없음 = await 돌리기([t.d], { SYNK_OPENAI_BASE: 바탕, OPENAI_KEY_FILE: t.키 });
    assert.strictEqual(없음.code, 2);
    const u = 시험폴더();
    for (const f of ['정지컷_01.jpg', '정지컷_02.jpg']) fs.rmSync(path.join(u.d, f));
    const 장면없음 = await 돌리기([u.d], { SYNK_OPENAI_BASE: 바탕, OPENAI_KEY_FILE: u.키 });
    assert.strictEqual(장면없음.code, 2);
    assert.strictEqual(받은.length, 0);
  } finally {
    s.close();
  }
});

const { watch } = require('./fixtures/astra-codex.cjs');
const { GPT검수 } = require('../tools/lib/GPT검수모델.js');
const sha256 = f => require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// 공용 실행기의 시청 이벤트를 쓰되, 무음과 본 시험의 작업 폴더와 질문을 호출마다 남긴다.
const 시청기록기 = path.join(임시, '시청기록.cjs');
fs.writeFileSync(시청기록기, `
  const fs = require('node:fs'), path = require('node:path');
  const { watch } = require(${JSON.stringify(require.resolve('./fixtures/astra-codex.cjs'))});
  const args = process.argv.slice(2);
  const files = fs.readdirSync('.');
  const videos = files.filter(f => f.endsWith('.mp4'));
  const images = args.flatMap((a, i) => a === '-i' ? [path.basename(args[i + 1])] : []);
  const input = fs.readFileSync(0, 'utf8');
  fs.appendFileSync(process.env.ASTRA_TEST_LOG_JSONL, JSON.stringify({ cwd: process.cwd(), files, videos, images, input }) + '\\n');
  for (const name of videos) for (const event of watch(name)) console.log(JSON.stringify(event));
  fs.writeFileSync(args[args.indexOf('-o') + 1], '시청 완료');
`);

function 영상폴더(t, 무음 = false, 이름 = '대본정답_브랜드.mp4') {
  const { d, 키 } = 시험폴더();
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 파일 = f => path.join(d, f);
  const 읽기 = f => JSON.parse(fs.readFileSync(파일(f), 'utf8'));
  const videoPath = 파일(이름);
  fs.writeFileSync(videoPath, '원본 영상 바이트');
  fs.appendFileSync(파일('질문.md'), `\n- 들리는 말: ${파일('말.txt')} — 숨겨야 할 설명\n- 장면: ${파일('정지컷_01.jpg')}`);
  const v = { schema: 'synk-stranger-video/v1', videoPath, videoSha256: sha256(videoPath), hasAudio: true, silentBlind: null };
  if (무음) {
    const dir = 파일('무음블라인드');
    fs.mkdirSync(dir);
    for (const name of ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg']) fs.writeFileSync(path.join(dir, name), name);
    fs.writeFileSync(path.join(dir, '첫3초_무음_질문.md'), '무음 전용 질문. 첫3초_무음_시트.jpg를 보라.');
    v.silentBlind = { dir: '무음블라인드', video: '첫3초_무음.mp4', videoSha256: sha256(path.join(dir, '첫3초_무음.mp4')),
      sheet: '첫3초_시트.jpg', smallSheet: '첫3초_작은시트.jpg', prompt: '첫3초_무음_질문.md' };
  }
  const 저장 = () => fs.writeFileSync(파일('영상정보.json'), JSON.stringify(v));
  저장();
  const 로그 = 파일('시청.jsonl');
  const 실행 = (args = [], env = {}, 밖 = d) => 돌리기([밖, ...args], {
    SYNK_OPENAI_BASE: '', OPENAI_KEY_FILE: 키, SYNK_OPENAI_KEYLIST: '',
    SYNK_ASTRA_VIDEO_FAKE: 시청기록기, ASTRA_TEST_LOG_JSONL: 로그,
    FAKE_CODEX_LOG: 파일('정지구독.json'), ...env,
  });
  const 호출 = () => fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').trim().split(/\r?\n/).map(s => JSON.parse(s)) : [];
  return { d, 파일, 읽기, v, 저장, 실행, 호출 };
}

test('원본을 익명 시청하고 기본 대본을 숨긴다. --말포함과 --수준만 명시적으로 적용한다', async t => {
  const { d, 파일, 읽기, v, 실행, 호출 } = 영상폴더(t);
  const r = await 실행();
  assert.equal(r.code, 0, r.오류);
  const [본] = 호출();
  assert.deepStrictEqual(본.videos, ['대상영상.mp4']);
  assert.deepStrictEqual(본.images, ['정지컷_01.jpg', '정지컷_02.jpg', '지난1_E8.jpg']);
  assert.match(본.input, /처음부터 끝까지 화면과 오디오를 모두 켜고/);
  assert.match(본.input, /들리는 말과 소리:.*실제로 듣고/);
  assert.doesNotMatch(본.input, /안녕하세요|말\.txt|숨겨야 할 설명|대본정답/);
  assert.ok(!본.input.includes(d));
  assert.ok(!fs.existsSync(파일('정지구독.json')));
  assert.match(fs.readFileSync(파일('답_GPT.md'), 'utf8'), /시청 완료/);
  const 기록 = 읽기('답_GPT_기록.json');
  assert.deepStrictEqual(기록, { 모델: GPT검수.모델, 추론: 'high', 키: '구독-astra-video', 계정: 'test', 초: 기록.초,
    어림값USD: 0, 영상시청: true, 오디오시청: true, 말포함: false, videoSha256: v.videoSha256, 무음시청: false,
    장면: 본.images.slice(0, 2), 지난: 본.images.slice(2) });
  const 포함 = await 실행(['--말포함', '--수준', 'xhigh']);
  assert.equal(포함.code, 0, 포함.오류);
  assert.match(호출()[1].input, /\[말\.txt\]\n0\.0s  안녕하세요/);
  assert.equal(읽기('답_GPT_기록.json').말포함, true);
  assert.equal(읽기('답_GPT_기록.json').추론, 'xhigh');
});

test('무음 첫 3초만 독립된 방에서 먼저 보고 두 답은 밖에 쓴다. --무음안함은 본 시험만 실행한다', async t => {
  const { 파일, 읽기, v, 실행, 호출 } = 영상폴더(t, true);
  const 전 = fs.readdirSync(파일('무음블라인드'));
  const r = await 실행(['--말포함']);
  assert.equal(r.code, 0, r.오류);
  const [무음, 본] = 호출();
  assert.equal(호출().length, 2);
  assert.notEqual(무음.cwd, 본.cwd);
  assert.deepStrictEqual(무음.files.sort(), ['첫3초_무음.mp4', '첫3초_시트.jpg', '첫3초_작은시트.jpg'].sort());
  assert.deepStrictEqual(무음.images, ['첫3초_시트.jpg', '첫3초_작은시트.jpg']);
  assert.match(무음.input, /무음 전용 질문\. 첫3초_시트/);
  assert.doesNotMatch(무음.input, /처음 본 사람|말\.txt|안녕하세요|정지컷_|지난1|대상영상|대본정답/);
  assert.doesNotMatch(본.input, /무음 전용 질문|첫3초_무음/);
  assert.deepStrictEqual(fs.readdirSync(파일('무음블라인드')), 전);
  assert.ok(fs.existsSync(파일('답_GPT_무음.md')));
  assert.equal(읽기('답_GPT_무음_기록.json').videoSha256, v.silentBlind.videoSha256);
  assert.equal(읽기('답_GPT_기록.json').무음시청, true);
  assert.equal((await 실행(['--무음안함'])).code, 0);
  assert.deepStrictEqual(호출().map(c => c.videos[0]), ['첫3초_무음.mp4', '대상영상.mp4', '대상영상.mp4']);
  assert.equal(읽기('답_GPT_기록.json').무음시청, false);
});

test('오디오 증거 누락과 원본 변경, 잘못된 영상정보는 정지 경로로 넘어가지 않는다', async t => {
  const { 파일, v, 실행, 호출 } = 영상폴더(t);
  const fake = 파일('frames.json');
  fs.writeFileSync(fake, JSON.stringify({ 답: '화면만 봄', events: watch('대상영상.mp4', ['frames']) }));
  assert.equal((await 실행([], { SYNK_ASTRA_VIDEO_FAKE: fake })).code, 1);
  fs.appendFileSync(v.videoPath, '바뀜');
  assert.equal((await 실행()).code, 2);
  fs.rmSync(v.videoPath);
  assert.equal((await 실행()).code, 2);
  fs.writeFileSync(파일('영상정보.json'), '{');
  assert.equal((await 실행()).code, 2);
  assert.equal(호출().length, 0);
  for (const f of ['답_GPT.md', '답_GPT_기록.json', '정지구독.json']) assert.ok(!fs.existsSync(파일(f)));
  const 정지 = await 실행(['--정지만'], { FAKE_CODEX: 'ok' });
  assert.equal(정지.code, 0, 정지.오류);
  assert.ok(fs.existsSync(파일('정지구독.json')));
});

test('무음 시험도 미시청, 계정 소진, 해시 불일치마다 즉시 중단한다', async t => {
  const { 파일, 실행, 호출 } = 영상폴더(t, true);
  const fake = 파일('fail.json');
  for (const [응답, code] of [[{ 답: '보지 않음', events: [] }, 1], [{ code: 1, stderr: 'usage limit' }, 3]]) {
    fs.writeFileSync(fake, JSON.stringify(응답));
    assert.equal((await 실행([], { SYNK_ASTRA_VIDEO_FAKE: fake })).code, code);
  }
  fs.appendFileSync(파일('무음블라인드/첫3초_무음.mp4'), '바뀜');
  assert.equal((await 실행()).code, 2);
  assert.equal(호출().length, 0);
  for (const f of ['답_GPT.md', '답_GPT_무음.md', '정지구독.json']) assert.ok(!fs.existsSync(파일(f)));
});

test('프록시가 있는 운영 환경에서도 옮겨 온 실제 질문의 그림만 익명으로 직시청한다', async t => {
  const { buildPrompt } = require('../tools/낯선이시험.js');
  const { 무음질문만들기 } = require('../tools/lib/첫3초무음관문.js');
  const { d, 파일, 실행, 호출, v, 저장 } = 영상폴더(t, true);
  const 옛 = 'c:\\이전 위치\\대본정답_브랜드-20261213';
  const 다른 = 옛.replace(/^c/, 'C').replaceAll('\\', '/');
  fs.writeFileSync(파일('질문.md'), buildPrompt({ brand: 'synkbrief', speech: 옛 + '\\말.txt',
    sheets: [옛 + '\\정지컷_01.jpg', 다른 + '/정지컷_02.jpg'], previous: [{ file: 옛 + '\\지난1_E8.jpg' }] }));
  fs.writeFileSync(파일('무음블라인드/첫3초_무음_질문.md'), 무음질문만들기({ brand: 'synkbrief',
    sheet: 옛 + '\\무음블라인드\\첫3초_무음_시트.jpg', smallSheet: 다른 + '/무음블라인드/첫3초_작은화면.jpg' }));
  v.videoSha256 = v.videoSha256.toUpperCase();
  저장();
  const 링크 = path.join(임시, '다른 자리');
  fs.symlinkSync(d, 링크, 'junction');
  const { s, 받은, 바탕 } = await 서버(성공);
  t.after(() => s.close());
  const r = await 실행([], { SYNK_OPENAI_BASE: 바탕, NODE_TEST_CONTEXT: '', SYNK_ASTRA_VIDEO_FAKE_ALLOW: '1' }, 링크);
  assert.equal(r.code, 0, r.오류);
  assert.equal(받은.length, 0);
  const [무음, 본] = 호출();
  assert.deepEqual(호출().map(x => x.videos[0]), ['첫3초_무음.mp4', '대상영상.mp4']);
  for (const { input } of [무음, 본]) {
    assert.doesNotMatch(input, /[a-z]:[\\/]|대본정답|이전|말\.txt|안녕하세요|다른 자리/i);
    assert.ok(!input.includes(d));
  }
  assert.match(본.input, /정지컷_01\.jpg · 정지컷_02\.jpg/);
  assert.match(본.input, /장면 묶음 — 지난1_E8\.jpg/);
  assert.match(무음.input, /휴대폰 크기 장면 묶음: 첫3초_시트\.jpg/);
});

test('모든 브랜드에서 일반 파일명, 슬래시 병기, 날짜와 분수가 무음과 본 질문에 그대로 전달된다', async t => {
  const { buildPrompt, 시청자 } = require('../tools/낯선이시험.js');
  const { 무음질문만들기 } = require('../tools/lib/첫3초무음관문.js');
  const 이름들 = ['영상.mp4', '최종.mp4', 'video.mp4', '1.mp4', '화면.mp4', '소리.mp4', 'final.mp4', '01.mp4'];
  const 병기 = '2026/12/13 화면/소리/자막 가/나/다 1/1.5초';
  for (const [i, brand] of Object.keys(시청자).entries()) {
    const 이름 = 이름들[i % 이름들.length];
    const { 파일, 실행, 호출 } = 영상폴더(t, true, 이름);
    const 질문 = buildPrompt({ brand, speech: 파일('말.txt'), sheet: 파일('정지컷_01.jpg'),
      previous: [{ file: 파일('지난1_E8.jpg') }], 틀: '퀴즈', 중간: true });
    fs.writeFileSync(파일('질문.md'), 질문 + '\n' + 병기);
    fs.writeFileSync(파일('무음블라인드/첫3초_무음_질문.md'), 무음질문만들기({ brand }) + '\n' + 병기);
    const r = await 실행();
    assert.equal(r.code, 0, `${brand} ${이름} ${r.오류}`);
    const [무음, 본] = 호출();
    for (const { input } of [무음, 본]) {
      assert.ok(input.includes(병기));
      assert.doesNotMatch(input, /말\.txt/);
    }
    assert.match(본.input, /지난 퀴즈 편/);
    assert.match(본.input, /편집 중인 앞부분/);
  }
});

test('고정 머리와 안내만 일치하거나 짧은 줄기, 숫자, 일반 산출물 이름만 겹치면 통과한다', async t => {
  for (const 이름 of ['video_understanding.mp4', '배경음악.mp4', '작은시트.mp4', '최종본.mp4', 'video.mp4',
    '대상영상.mp4', '첫3초_무음.mp4', '1234.mp4', 'AB.mp4', 'render.mp4']) {
    const { 파일, 실행 } = 영상폴더(t, true, 이름);
    fs.appendFileSync(파일('질문.md'), '\n1234 AB render 최종본.mp4 VIDEO.mp4 대상영상.mp4 첫3초_무음.mp4');
    const r = await 실행();
    assert.equal(r.code, 0, `${이름} ${r.오류}`);
  }
});

test('대본 줄이 없거나 어느 질문에든 제목, 경로, 말 파일이 남으면 원인을 알리고 둘 다 보내지 않는다', async t => {
  for (const [무음, 잔재, 원인, args, 이름 = '비밀주제_스포일러.mp4'] of [
    [false, null, /들리는 말 줄을 찾지 못했다/],
    [false, '추가 말.TXT', /말\.txt 참조 잔존/], [true, '내용 말.txt', /말\.txt 참조 잔존/, ['--말포함']],
    [false, 'c:\\tmp\\비밀.txt', /로컬 경로 잔존/, ['--말포함']], [true, '/tmp/별도/힌트.txt', /로컬 경로 잔존/],
    [false, '참조=../자료/힌트.txt', /로컬 경로 잔존/], [true, 'docs/자료', /로컬 경로 잔존/],
    [false, '자료\\비밀.txt', /로컬 경로 잔존/], [true, '자료/첫3초_힌트.jpg', /로컬 경로 잔존/],
    [false, '원본 비밀주제_스포일러', /원본 파일명 노출/], [true, '비밀주제_스포일러.mp4', /원본 파일명 노출/],
    [false, '눈사람이 보이나요?', /원본 파일명 노출/, [], '눈사람.mp4'],
    [false, 'SECRET_topic', /원본 파일명 노출/, [], 'secret_TOPIC.mp4'],
    [true, 'AB.MP4', /원본 파일명 노출/, [], 'ab.mp4'],
  ]) {
    const { 파일, 실행, 호출 } = 영상폴더(t, true, 이름);
    if (잔재 === null) fs.writeFileSync(파일('질문.md'), '소리가 들립니까?');
    else fs.appendFileSync(파일(무음 ? '무음블라인드/첫3초_무음_질문.md' : '질문.md'), '\n' + 잔재);
    const r = await 실행(args);
    assert.equal(r.code, 2, 잔재);
    assert.match(r.오류, 원인);
    assert.deepEqual(호출(), []);
  }
});

test('무음 시트 두 장의 선언과 실제 파일을 모두 확인한 다음에만 시청한다', async t => {
  for (const [키, 이름] of [['sheet', '첫3초_무음_시트.jpg'], ['smallSheet', '첫3초_작은화면.jpg']]) {
    const { 파일, v, 저장, 실행, 호출 } = 영상폴더(t, true);
    const 시트 = 파일('무음블라인드/' + 이름);
    v.silentBlind[키] = '다른이름.jpg';
    저장();
    assert.equal((await 실행()).code, 2);
    v.silentBlind[키] = 이름;
    저장();
    for (const 변경 of [() => fs.truncateSync(시트), () => fs.rmSync(시트), () => fs.mkdirSync(시트)]) {
      변경();
      const r = await 실행();
      assert.equal(r.code, 2);
      assert.match(r.오류, /첫 3초 무음 시트 재료가 없다/);
    }
    assert.deepEqual(호출(), []);
  }
});

const 답파일들 = ['답_GPT.md', '답_GPT_기록.json', '답_GPT_무음.md', '답_GPT_무음_기록.json'];
test('무음 시청 전 원본과 무음 클립의 해시와 크기를 확인하고 이전 답을 지운다', async t => {
  for (const 무음 of [false, true]) {
    const { 파일, v, 저장, 실행, 호출 } = 영상폴더(t, true);
    const 영상 = 무음 ? 파일('무음블라인드/첫3초_무음.mp4') : v.videoPath;
    for (const f of 답파일들) fs.writeFileSync(파일(f), '이전 답');
    fs.appendFileSync(영상, '새 렌더');
    assert.equal((await 실행()).code, 2);
    for (const f of 답파일들) assert.ok(!fs.existsSync(파일(f)), f);
    fs.truncateSync(영상);
    (무음 ? v.silentBlind : v).videoSha256 = sha256(영상);
    저장();
    assert.equal((await 실행()).code, 2);
    assert.deepEqual(호출(), []);
  }
});

test('무음만 성공한 뒤 본 시험이 미시청 또는 계정 소진이면 두 시험의 답과 기록이 남지 않는다', async t => {
  const { 파일, 실행 } = 영상폴더(t, true);
  const fake = 파일('부분성공.cjs');
  fs.writeFileSync(fake, `
    const fs = require('node:fs');
    const { watch } = require(${JSON.stringify(require.resolve('./fixtures/astra-codex.cjs'))});
    fs.readFileSync(0);
    if (fs.existsSync('첫3초_무음.mp4')) {
      for (const event of watch('첫3초_무음.mp4')) console.log(JSON.stringify(event));
    } else if (process.env.한도) {
      console.error('usage limit');
      process.exitCode = 1;
    }
    fs.writeFileSync(process.argv[process.argv.indexOf('-o') + 1], '답');
  `);
  for (const code of [1, 3]) {
    for (const f of 답파일들) fs.writeFileSync(파일(f), '이전 답');
    const r = await 실행([], { SYNK_ASTRA_VIDEO_FAKE: fake, 한도: code === 3 ? '소진' : '' });
    assert.equal(r.code, code, r.오류);
    assert.match(r.오류, /답_GPT /);
    for (const f of 답파일들) assert.ok(!fs.existsSync(파일(f)), f);
  }
});

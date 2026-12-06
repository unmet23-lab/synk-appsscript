'use strict';
// 보내는 파일 크기 검사 · 자동 압축 · 분할(tools/lib/전송파일준비.js) 과 텔레그램 시안 자동준비 연동(2026-12-06).
//   실제 텔레그램에는 보내지 않는다(가짜 fetchImpl). 만든 파일은 모두 os.tmpdir() 아래 임시 폴더에서 지운다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 준비도구 = require('../tools/lib/전송파일준비.js');
const tg = require('../tools/lib/텔레그램시안.js');

const { 전송파일준비, 전송파일검사, 준비정리, 텍스트나누기 } = 준비도구;
const CLI = path.join(__dirname, '..', 'tools', '전송파일준비.js');
const MB = 1024 * 1024;
const 나 = 9990001;
const 토큰 = `123456789:${'A'.repeat(32)}`;
const ffmpeg있음 = !spawnSync('ffmpeg', ['-version'], { windowsHide: true }).error && !spawnSync('ffprobe', ['-version'], { windowsHide: true }).error;
const ff = (...args) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };

function 폴더(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-send-test-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }));
  return d;
}
const 임시들 = () => new Set(fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('synk-send-') && !f.startsWith('synk-send-test-')));
const 해시 = (p) => require('node:crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex');

test('한도 이하 파일은 원본 그대로 돌려주고 아무것도 만들지 않는다', (t) => {
  const d = 폴더(t);
  const p = path.join(d, 'a.png');
  fs.writeFileSync(p, Buffer.alloc(1000, 1));
  const 전 = 임시들();
  const r = 전송파일준비(p);
  assert.deepEqual(r, { ok: true, 상태: '그대로', 원본크기: 1000, 한도: 10 * MB, 파일들: [{ 경로: p, 크기: 1000, 부분: 1, 전체: 1 }] });
  assert.deepEqual(임시들(), 전);
  assert.equal(전송파일검사(p).초과, false);
  assert.equal(준비도구.한도구하기('x.mp4'), 50 * MB);
  assert.equal(준비도구.한도구하기('x.pdf'), 50 * MB);
  assert.equal(준비도구.한도구하기('x.wav', { 매체: 'chat' }), 20 * MB);
  assert.equal(준비도구.한도구하기('x.png', { 매체: 'chat', 최대바이트: 123 }), 123);
});

test('텍스트 · 마크다운: 한글 UTF-8을 줄 경계(긴 줄은 문자 경계)로 나누고 모든 조각이 한도 이하, 이으면 원본과 같다', (t) => {
  const d = 폴더(t);
  const 줄들 = [];
  for (let i = 0; i < 400; i++) 줄들.push(`${i}번째 줄: 유호님께 보내는 듣기 판 설명입니다 — 한글과 emoji 🎧 섞임`);
  줄들.splice(100, 0, '아주긴줄'.repeat(2000));   // 한 줄이 한도(4000바이트)보다 길다
  const 원문 = `${줄들.join('\n')}\n`;
  const p = path.join(d, '설명.md');
  fs.writeFileSync(p, 원문);
  const 원해시 = 해시(p);
  const 한도 = 4000;
  const r = 전송파일준비(p, { 최대바이트: 한도 });
  t.after(() => 준비정리(r));
  assert.equal(r.ok, true, r.이유);
  assert.equal(r.상태, '분할');
  assert.ok(r.파일들.length > 10);
  let 이음 = Buffer.alloc(0);
  for (const [i, f] of r.파일들.entries()) {
    assert.ok(fs.statSync(f.경로).size <= 한도, `${f.경로} 크기`);
    assert.equal(f.부분, i + 1); assert.equal(f.전체, r.파일들.length);
    assert.match(path.basename(f.경로), new RegExp(`^설명_part${String(i + 1).padStart(2, '0')}\\.md$`));
    const b = fs.readFileSync(f.경로);
    assert.equal(Buffer.from(b.toString('utf8'), 'utf8').equals(b), true, '조각마다 올바른 UTF-8이다(문자를 가르지 않음)');
    if (i < r.파일들.length - 1 && !b.toString('utf8').includes('아주긴줄')) assert.equal(b.at(-1), 0x0a, '줄 경계에서 끊는다');
    이음 = Buffer.concat([이음, b]);
  }
  assert.equal(이음.toString('utf8'), 원문, '조각을 이으면 원본 그대로');
  assert.equal(해시(p), 원해시, '원본은 바뀌지 않는다');
  준비정리(r);
  assert.equal(fs.existsSync(r.임시폴더), false, '임시 폴더를 지운다');

  // 문자 경계 극단: 3바이트 한글만 있는 긴 줄, 한도 10 → 각 조각 9바이트
  const 조각 = 텍스트나누기(Buffer.from('가'.repeat(10)), 10);
  assert.deepEqual(조각.map((b) => b.length), [9, 9, 9, 3]);
});

test('출력폴더를 주면 그 폴더에 쓰고 임시폴더는 남기지 않는다', (t) => {
  const d = 폴더(t);
  const p = path.join(d, 'log.txt');
  fs.writeFileSync(p, 'abc\n'.repeat(1000));
  const 출력 = path.join(d, 'out');
  const 전 = 임시들();
  const r = 전송파일준비(p, { 최대바이트: 1000, 출력폴더: 출력 });
  assert.equal(r.ok, true); assert.equal(r.임시폴더, undefined);
  assert.equal(r.파일들.length, 4);
  assert.ok(r.파일들.every((f) => path.dirname(f.경로) === 출력 && f.크기 <= 1000));
  assert.deepEqual(임시들(), 전);
});

test('줄일 수 없는 바이너리 · ffmpeg 없음 · 분할 꺼짐은 거짓 통과 없이 초과로 돌려준다', (t) => {
  const d = 폴더(t);
  const 전 = 임시들();
  const pdf = path.join(d, 'a.pdf');
  fs.writeFileSync(pdf, Buffer.alloc(5000, 7));
  let r = 전송파일준비(pdf, { 최대바이트: 1000 });
  assert.equal(r.ok, false); assert.equal(r.상태, '초과'); assert.equal(r.원본크기, 5000); assert.equal(r.한도, 1000); assert.match(r.이유, /\.pdf/);
  assert.equal(r.파일들, undefined);

  for (const 이름 of ['a.wav', 'a.png', 'a.mp4']) {
    const p = path.join(d, 이름);
    fs.writeFileSync(p, Buffer.alloc(5000, 1));
    r = 전송파일준비(p, { 최대바이트: 1000, ffmpeg: path.join(d, '없는-ffmpeg-xyz'), ffprobe: path.join(d, '없는-ffprobe-xyz') });
    assert.equal(r.ok, false, 이름); assert.equal(r.상태, '초과'); assert.match(r.이유, /ffmpeg/);
  }
  if (ffmpeg있음) {
    // ffmpeg는 있지만 망가진 입력 — 변환 실패도 초과
    r = 전송파일준비(path.join(d, 'a.png'), { 최대바이트: 1000 });
    assert.equal(r.ok, false); assert.equal(r.상태, '초과');
  }
  const txt = path.join(d, 'b.txt');
  fs.writeFileSync(txt, 'x\n'.repeat(2000));
  r = 전송파일준비(txt, { 최대바이트: 1000, 분할허용: false });
  assert.equal(r.ok, false); assert.equal(r.상태, '초과');
  assert.deepEqual(임시들(), 전, '실패하면 임시 폴더도 남기지 않는다');
});

test('ffmpeg: 합성 WAV → MP3 압축, 더 작은 한도에서는 여러 조각 분할, 합성 PNG 압축(임시 파일 정리)', { skip: !ffmpeg있음 && 'ffmpeg 없음' }, (t) => {
  const d = 폴더(t);
  const 전 = 임시들();
  const wav = path.join(d, '듣기판.wav');
  ff('-f', 'lavfi', '-i', 'sine=frequency=440:duration=6:sample_rate=44100', '-ac', '1', wav);   // 약 529KB
  const 원해시 = 해시(wav);

  let r = 전송파일준비(wav, { 최대바이트: 200 * 1024 });
  assert.equal(r.ok, true, r.이유); assert.equal(r.상태, '압축');
  assert.equal(r.파일들.length, 1); assert.equal(path.extname(r.파일들[0].경로), '.mp3');
  assert.ok(fs.statSync(r.파일들[0].경로).size <= 200 * 1024);
  준비정리(r); assert.equal(fs.existsSync(r.임시폴더), false);

  r = 전송파일준비(wav, { 최대바이트: 30 * 1024 });
  assert.equal(r.ok, true, r.이유); assert.equal(r.상태, '분할');
  assert.ok(r.파일들.length >= 2, `조각 ${r.파일들.length}개`);
  for (const [i, f] of r.파일들.entries()) {
    assert.equal(path.basename(f.경로), `듣기판_part${String(i + 1).padStart(2, '0')}.mp3`);
    assert.ok(fs.statSync(f.경로).size <= 30 * 1024, `${f.경로} ${f.크기}`);
  }
  assert.deepEqual(fs.readdirSync(r.임시폴더).sort(), r.파일들.map((f) => path.basename(f.경로)).sort(), '중간 파일은 지운다');
  준비정리(r); assert.equal(fs.existsSync(r.임시폴더), false);

  const png = path.join(d, '시안.png');
  ff('-f', 'lavfi', '-i', 'color=s=1600x1200,noise=alls=100:allf=u,format=rgb24', '-frames:v', '1', png);   // 약 5MB
  const 한도 = 1 * MB;
  assert.ok(fs.statSync(png).size > 한도);
  r = 전송파일준비(png, { 최대바이트: 한도 });
  assert.equal(r.ok, true, r.이유); assert.equal(r.상태, '압축');
  assert.equal(path.extname(r.파일들[0].경로), '.jpg'); assert.ok(fs.statSync(r.파일들[0].경로).size <= 한도);
  준비정리(r);

  const mp4 = path.join(d, '판.mp4');
  ff('-f', 'lavfi', '-i', 'testsrc=s=640x360:d=6,noise=alls=40:allf=t+u', '-f', 'lavfi', '-i', 'sine=d=6', '-c:v', 'libx264', '-crf', '18', '-g', '25', '-c:a', 'aac', '-shortest', mp4);
  r = 전송파일준비(mp4, { 최대바이트: 1 * MB, 압축허용: false });
  assert.equal(r.ok, true, r.이유); assert.equal(r.상태, '분할'); assert.ok(r.파일들.length >= 2);
  assert.ok(r.파일들.every((f) => /_part\d\d\.mp4$/.test(f.경로) && fs.statSync(f.경로).size <= 1 * MB));
  준비정리(r);

  assert.equal(해시(wav), 원해시, '원본은 바뀌지 않는다');
  assert.deepEqual(임시들(), 전, '임시 폴더가 남지 않는다');
});

test('CLI: --검사만은 초과 2 · 통과 0, 변환은 --출력에 쓰고 --json으로 알린다', (t) => {
  const d = 폴더(t);
  const p = path.join(d, '긴글.txt');
  fs.writeFileSync(p, '가나다\n'.repeat(100000));   // 약 1MB
  const 돌려 = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' });
  let r = 돌려(p, '--검사만', '--매체', 'chat', '--json');
  assert.equal(r.status, 0, r.stderr); assert.equal(JSON.parse(r.stdout).초과, false);
  r = 돌려(p, '--검사만', '--최대MB', '0.5');
  assert.equal(r.status, 2); assert.match(r.stdout, /넘음.*권장: 줄 경계 분할/);
  r = 돌려(p, '--최대MB', '0.5', '--출력', path.join(d, 'out'), '--json');
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.상태, '분할'); assert.equal(j.파일들.length, 2);
  assert.ok(j.파일들.every((f) => f.크기 <= 0.5 * MB));
  assert.equal(돌려(p, '--매체', 'slack').status, 2);
  assert.equal(돌려().status, 2);
});

// ── 텔레그램 시안 자동준비 ──
const 응답 = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
function 가짜(바꿈 = {}) {
  const 호출 = [];
  let id = 500;
  const fetchImpl = async (url, init) => {
    const method = String(url).split('/').pop();
    let body;
    if (init.body instanceof FormData) body = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : { 파일: v.name, 크기: v.size }]));
    else body = JSON.parse(init.body);
    호출.push({ method, body });
    if (바꿈[method]) { const r = await 바꿈[method](body, 호출); if (r) return r; }
    return 응답(200, { ok: true, result: { message_id: id++ } });
  };
  return { fetchImpl, 호출, 이름들: () => 호출.map((c) => c.method) };
}
const env = { SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_ENV: path.join(os.tmpdir(), 'synk-send-test-no-env') };
const 버튼들 = { inline_keyboard: [[{ text: '좋아', callback_data: 'ap:0123456789:ok' }]] };
const 보내 = (p, f, 더 = {}) => tg.시안보내기(`telegram:${나}`, { text: '시안 봐 주세요', filePath: p, relPath: `out/${path.basename(p)}`, replyMarkup: 버튼들, fetchImpl: f.fetchImpl, env, ...더 });

/** 가짜 준비 — 임시 폴더에 조각을 실제로 만들고 돌려준다(정리 확인용) */
function 가짜준비(조각수, ext, 기록) {
  return (filePath, opts) => {
    기록.push({ filePath, opts });
    const 임시폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-send-'));
    기록.임시폴더 = 임시폴더;
    const 파일들 = Array.from({ length: 조각수 }, (_, i) => {
      const p = path.join(임시폴더, 조각수 === 1 ? `a_small${ext}` : `a_part${String(i + 1).padStart(2, '0')}${ext}`);
      fs.writeFileSync(p, Buffer.alloc(100 + i, 1));
      return { 경로: p, 크기: 100 + i, 부분: i + 1, 전체: 조각수 };
    });
    return { ok: true, 상태: 조각수 === 1 ? '압축' : '분할', 원본크기: 1, 한도: opts.최대바이트, 파일들, 임시폴더 };
  };
}

test('텔레그램 자동준비: 기본(false)은 기존 글 폴백, true면 압축 한 통 · 여러 조각 차례 전송 · 임시 폴더 정리 · 실패는 글 폴백', async (t) => {
  const d = 폴더(t);
  const 큰wav = path.join(d, 'big.wav');
  fs.writeFileSync(큰wav, Buffer.alloc(50 * MB + 1, 1));

  // 기본: 준비를 부르지 않고 글로
  const 기록0 = [];
  let f = 가짜();
  let r = await 보내(큰wav, f, { 준비함수: 가짜준비(1, '.mp3', 기록0) });
  assert.deepEqual(f.이름들(), ['sendMessage']); assert.match(f.호출[0].body.text, /out\/big\.wav — 파일이 너무 커요/);
  assert.equal(기록0.length, 0, '자동준비가 꺼져 있으면 준비를 부르지 않는다');
  assert.match(r.fallback, /너무 커요/);

  // 압축 한 통
  const 기록1 = [];
  f = 가짜();
  r = await 보내(큰wav, f, { 자동준비: true, 준비함수: 가짜준비(1, '.mp3', 기록1) });
  assert.equal(r.ok, true); assert.equal(r.method, 'sendAudio'); assert.equal(r.준비, '압축');
  assert.deepEqual(기록1[0].opts, { 매체: 'telegram', 최대바이트: 50 * MB });
  assert.deepEqual(f.이름들(), ['sendAudio']); assert.equal(f.호출[0].body.audio.파일, 'a_small.mp3');
  assert.deepEqual(JSON.parse(f.호출[0].body.reply_markup), 버튼들); assert.equal(f.호출[0].body.caption, '시안 봐 주세요');
  assert.equal(fs.existsSync(기록1.임시폴더), false, '임시 폴더를 지운다');

  // 세 조각: 앞 둘은 버튼 없이, 마지막에 버튼과 설명
  const 기록3 = [];
  f = 가짜();
  r = await 보내(큰wav, f, { 자동준비: true, 준비함수: 가짜준비(3, '.mp3', 기록3) });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.parts, 3); assert.equal(r.준비, '분할');
  assert.deepEqual(f.이름들(), ['sendAudio', 'sendAudio', 'sendAudio']);
  assert.deepEqual(f.호출.map((c) => c.body.audio.파일), ['a_part01.mp3', 'a_part02.mp3', 'a_part03.mp3']);
  assert.equal(f.호출[0].body.reply_markup, undefined); assert.equal(f.호출[1].body.reply_markup, undefined);
  assert.deepEqual(JSON.parse(f.호출[2].body.reply_markup), 버튼들);
  assert.match(f.호출[0].body.caption, /^\(1\/3\) out\/big\.wav$/);
  assert.match(f.호출[2].body.caption, /시안 봐 주세요[\s\S]*3\/3/);
  assert.equal(r.message_id, r.partMessageIds[1] + 1, 'message_id는 버튼이 붙은 마지막 조각');
  assert.equal(r.partMessageIds.length, 2);
  assert.equal(fs.existsSync(기록3.임시폴더), false);

  // 중간 조각 업로드가 끊기면 다시 보내지 않고 uncertain(중복 발송 방지), 임시 폴더는 지운다
  const 기록u = [];
  let n = 0;
  f = 가짜({ sendAudio: async () => { n++; if (n === 2) throw new TypeError('fetch failed'); return null; } });
  r = await 보내(큰wav, f, { 자동준비: true, 준비함수: 가짜준비(3, '.mp3', 기록u) });
  assert.equal(r.ok, false); assert.equal(r.delivery, 'uncertain'); assert.equal(r.partsSent, 1);
  assert.deepEqual(f.이름들(), ['sendAudio', 'sendAudio']);
  assert.equal(fs.existsSync(기록u.임시폴더), false);

  // 준비 실패 · 준비가 던짐 → 기존처럼 글 폴백
  f = 가짜();
  r = await 보내(큰wav, f, { 자동준비: true, 준비함수: () => ({ ok: false, 상태: '초과', 이유: 'ffmpeg가 설치되어 있지 않다' }) });
  assert.equal(r.ok, true); assert.deepEqual(f.이름들(), ['sendMessage']);
  assert.match(f.호출[0].body.text, /너무 커요.*줄이지 못했어요\(ffmpeg가 설치되어 있지 않다\)/);
  assert.deepEqual(f.호출[0].body.reply_markup, 버튼들);
  f = 가짜();
  r = await 보내(큰wav, f, { 자동준비: true, 준비함수: () => { throw new Error('터짐'); } });
  assert.equal(r.ok, true); assert.deepEqual(f.이름들(), ['sendMessage']); assert.match(f.호출[0].body.text, /터짐/);

  // 한도 이하 파일은 자동준비여도 준비를 부르지 않는다
  const 작은 = path.join(d, 's.png'); fs.writeFileSync(작은, Buffer.alloc(10, 1));
  const 기록s = [];
  f = 가짜();
  r = await 보내(작은, f, { 자동준비: true, 준비함수: 가짜준비(1, '.jpg', 기록s) });
  assert.equal(r.method, 'sendPhoto'); assert.equal(기록s.length, 0);
});

test('텔레그램 자동준비(실제 ffmpeg): 10MB 넘는 PNG를 jpg로 줄여 sendPhoto 한 통으로 보내고 임시 폴더를 지운다', { skip: !ffmpeg있음 && 'ffmpeg 없음' }, async (t) => {
  const d = 폴더(t);
  const png = path.join(d, '큰시안.png');
  ff('-f', 'lavfi', '-i', 'color=s=2200x2200,noise=alls=100:allf=u,format=rgb24', '-frames:v', '1', '-compression_level', '0', png);
  assert.ok(fs.statSync(png).size > 10 * MB, `합성 PNG ${fs.statSync(png).size}`);
  const 전 = 임시들();
  const f = 가짜();
  const r = await 보내(png, f, { 자동준비: true });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.method, 'sendPhoto'); assert.equal(r.준비, '압축');
  assert.equal(f.호출[0].body.photo.파일, '큰시안_small.jpg');
  assert.ok(f.호출[0].body.photo.크기 <= 10 * MB);
  assert.deepEqual(임시들(), 전, '임시 폴더가 남지 않는다');
});

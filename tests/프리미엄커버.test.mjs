// 프리미엄 커버(2026-12-07) — cover916 안전선 · XML 이스케이프 · 래스터 주입 · 어도비 JSX · 개인 경로 가림
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  커버SVG만들기, 안전선검사, 어도비조립스크립트만들기, 커버만들기, 어도비감지, layoutCover, wrapText, xmlEscape, parseArgs, main,
  PRESETS, DEFAULT_PRESET, SAFE, W, H, CoverError, JSX_TEMPLATE, stripJpegMetadata, 래스터서명검사, charEm, measure,
  stripPngMetadata, stripWebpMetadata, exifOrientation, backgroundHref, defaultRender, presetOf, 경로열쇠, JSX_BOM,
} from '../tools/프리미엄커버.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), '프리미엄커버-'));
// 12-07 GC3: 실제 구조를 갖춘 가짜 그림 — PNG는 서명 + IHDR + IDAT + IEND, JPEG는 SOI + APP0 + SOF0(폭 · 높이) + SOS + EOI, WebP는 RIFF + VP8X(폭 · 높이)
const png청크 = (type, data = Buffer.alloc(0)) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, data, Buffer.alloc(4)]); };
function 가짜PNGof(w = 1080, h = 1920, { 앞 = [], 뒤 = [] } = {}) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), png청크('IHDR', ihdr), ...앞, png청크('IDAT', Buffer.alloc(16, 1)), ...뒤, png청크('IEND')]);
}
const jseg = (m, body) => { const b = Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'); const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
const sof0 = (w, h) => { const b = Buffer.alloc(15); b[0] = 8; b.writeUInt16BE(h, 1); b.writeUInt16BE(w, 3); b[5] = 3; return jseg(0xc0, b); };
function 가짜JPGof(w = 1080, h = 1920) {
  return Buffer.concat([Buffer.from([0xff, 0xd8]), jseg(0xe0, 'JFIF\0xxxxxxxxx'), sof0(w, h), jseg(0xda, 'SOSHEAD'), Buffer.from('SCAN', 'latin1'), Buffer.from([0xff, 0xd9])]);
}
const riff청크 = (fourcc, data) => { const h = Buffer.alloc(8); h.write(fourcc, 0, 'latin1'); h.writeUInt32LE(data.length, 4); return Buffer.concat([h, data, data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]); };
const riff = (chunks) => { const body = Buffer.concat(chunks); const h = Buffer.alloc(12); h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(4 + body.length, 4); h.write('WEBP', 8, 'latin1'); return Buffer.concat([h, body]); };
const vp8x = (w, h, flags = 0) => { const d = Buffer.alloc(10); d[0] = flags; d.writeUIntLE(w - 1, 4, 3); d.writeUIntLE(h - 1, 7, 3); return riff청크('VP8X', d); };
function 가짜WEBPof(w = 1080, h = 1920) { return riff([vp8x(w, h), riff청크('VP8 ', Buffer.from([0, 0, 0, 0x9d, 0x01, 0x2a, w & 0xff, w >> 8, h & 0xff, h >> 8]))]); }
const 가짜PNG = 가짜PNGof();
const 가짜JPG = 가짜JPGof();
const 가짜WEBP = 가짜WEBPof();
const 가짜그림 = { png: 가짜PNG, jpg: 가짜JPG, jpeg: 가짜JPG, webp: 가짜WEBP };
const 가짜렌더 = (calls) => async ({ svg, outPath, width, height, format }) => { calls.push({ svg, width, height, format }); fs.writeFileSync(outPath, 가짜그림[format]); return { renderer: '시험' }; };
const 감지없음 = () => ({ photoshop: { 설치: false, 판: null }, illustrator: { 설치: false, 판: null }, 띄움: false });

test('모든 프리셋이 1080×1920 SVG를 만들고 안전선(cover916)과 WCAG 대비를 지킨다', async () => {
  const parseHex = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lumRgb = (rgb) => {
    const [r, g, b] = rgb.map((ch) => {
      const v = ch / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastRgb = (a, b) => {
    const [l1, l2] = [lumRgb(a), lumRgb(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  const blend = (fg, bg, alpha) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
  const scrimAlphaAt = (y) => {
    const t = Math.max(0, Math.min(1, (y - 900) / 1020));
    const stops = [[0, 0], [0.2, 0.65], [0.55, 0.8], [1, 0.9]];
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const [t0, a0] = stops[i - 1], [t1, a1] = stops[i];
        return a0 + ((t - t0) / (t1 - t0)) * (a1 - a0);
      }
    }
    return 0.9;
  };
  for (const preset of Object.keys(PRESETS)) {
    const P = PRESETS[preset];
    const r = 커버SVG만들기({ preset, 제목: '한국어 진짜 억양, 15초면 들린다', 부제: 'Сайн байна уу · 안녕하세요', 배지: 'TOP 5' });
    assert.ok(r.안전선.ok, `${preset}: ${JSON.stringify(r.안전선.위반)}`);
    assert.match(r.svg, /<svg [^>]*width="1080" height="1920" viewBox="0 0 1080 1920"/);
    for (const k of ['scrimTop', 'scrimBottom', 'vignette']) assert.ok(r.svg.includes(`id="${k}"`), `${preset} ${k}`);
    assert.match(r.svg, /SUIT/); assert.match(r.svg, /Inter Tight/); assert.match(r.svg, /DM Mono/);
    for (const b of r.layout.boxes) {
      assert.ok(b.x >= SAFE.side && b.x + b.w <= W - SAFE.side, `${preset} ${b.role} x`);
      assert.ok(b.y >= SAFE.top && b.y + b.h <= H - SAFE.bottom, `${preset} ${b.role} y`);
    }
    // 1) 무배경 팔레트 대비 검증
    assert.ok(contrastRgb(parseHex(P.text), parseHex(P.bgBottom)) >= 4.5, `${preset} 무배경 text/bgBottom 대비`);
    assert.ok(contrastRgb(parseHex(P.sub), parseHex(P.bgBottom)) >= 4.5, `${preset} 무배경 sub/bgBottom 대비`);
    const minBadge = preset === 'pulse-ad' ? 3.0 : 4.5;
    assert.ok(contrastRgb(parseHex(P.badgeText), parseHex(P.accent)) >= minBadge, `${preset} badgeText/accent 대비`);
    // 2) GA1: 최악 실사 배경(어두운 프리셋=#ffffff, 밝은 프리셋=#000000) + scrimBottom 합성 기준선 대비 >= 4.5
    const worstBg = lumRgb(parseHex(P.scrim)) < 0.5 ? [255, 255, 255] : [0, 0, 0];
    const titleBox = r.layout.boxes.find((b) => b.role === 'title');
    const subBox = r.layout.boxes.find((b) => b.role === 'subtitle');
    const titleBaseY = titleBox.y + titleBox.fontSize * 0.86;
    const subBaseY = subBox.y + subBox.fontSize * 0.86;
    assert.ok(contrastRgb(parseHex(P.text), blend(parseHex(P.scrim), worstBg, scrimAlphaAt(titleBaseY))) >= 4.5, `${preset} 최악 배경+스크림 title 대비`);
    assert.ok(contrastRgb(parseHex(P.sub), blend(parseHex(P.scrim), worstBg, scrimAlphaAt(subBaseY))) >= 4.5, `${preset} 최악 배경+스크림 sub 대비`);
  }
  // 현역 기본 프리셋(pulse) · 팀별 프리셋(rivet · noctin) · label 구분 · opalin 폐기 안내 확인
  assert.equal(DEFAULT_PRESET, 'pulse');
  assert.equal(PRESETS['pulse-ad'].label, 'PULSE AD');
  assert.equal(PRESETS.opalin.deprecated, true);
  const def = 커버SVG만들기({ 제목: '기본 PULSE 커버', 배지: 'LIVE' });
  assert.equal(def.layout.preset, 'pulse');
  assert.ok(def.svg.includes('SYNK LAB × PULSE'));
  assert.ok(커버SVG만들기({ preset: 'rivet', 제목: 'RIVET 커버' }).svg.includes('SYNK LAB × RIVET'));
  assert.ok(커버SVG만들기({ preset: 'noctin', 제목: 'NOCTIN 커버' }).svg.includes('SYNK LAB × NOCTIN'));
  assert.equal(presetOf('rivet'), PRESETS.rivet);
  assert.equal(presetOf('noctin'), PRESETS.noctin);
  assert.equal(presetOf('pulse'), PRESETS.pulse);
  assert.equal(presetOf('opalin'), PRESETS.opalin);
  const dir = tmp();
  try {
    const cliLogs = [];
    assert.equal(await main(['--제목', 'CLI 기본값', '--출력', path.join(dir, 'def.svg'), '--json'], { log: (x) => cliLogs.push(String(x)), err: () => {} }), 0);
    const cliOut = JSON.parse(cliLogs.at(-1));
    assert.equal(cliOut.preset, 'pulse');
    assert.equal(cliOut.프리셋안내, undefined);
    const legOut = await 커버만들기({ preset: 'opalin', 제목: '옛 호환', 출력: path.join(dir, 'leg.svg') });
    assert.match(legOut.프리셋안내, /은퇴/);
    assert.equal(legOut.exifOrientationRotated, undefined);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('XML 특수 문자와 제어 문자는 완전히 이스케이프된다 — 제목이 SVG를 깨거나 태그를 끼워 넣지 못한다', () => {
  assert.equal(xmlEscape(`<a href="x">&'\u0001`), '&lt;a href=&quot;x&quot;&gt;&amp;&apos;');
  const r = 커버SVG만들기({ preset: 'opalin', 제목: '<script>alert("x")</script> & 오팔린', 배지: `"뱃지"'` });
  assert.ok(!r.svg.includes('<script>'));
  assert.ok(r.svg.includes('&lt;SCRIPT&gt;') || r.svg.includes('&lt;script&gt;'));
  assert.ok(r.svg.includes('&amp;') && r.svg.includes('오팔린') && r.svg.includes('&quot;뱃지&quot;&apos;'));
  // 여는 태그 수와 닫는 태그 수가 맞다(간이 짜임 검사)
  assert.equal((r.svg.match(/<text\b/g) || []).length, (r.svg.match(/<\/text>/g) || []).length);
});

test('긴 제목은 글자를 줄여 4줄 안에 맞추고, 그래도 넘치면 안전선 위반으로 멈춘다(경계)', async () => {
  const 중간 = layoutCover({ preset: 'pulse-ad', 제목: '고단가 수주를 위한 프리미엄 마감 레일, 한 번에 끝내는 납품 자동화 이야기' });
  const 제목 = 중간.boxes.find((b) => b.role === 'title');
  assert.ok(제목.lines.length <= 4 && 제목.fontSize < 104 && 제목.fontSize >= 64);
  assert.ok(안전선검사(중간).ok);
  const 넘침 = layoutCover({ preset: 'opalin', 제목: '가'.repeat(200) });
  const v = 안전선검사(넘침);
  assert.equal(v.ok, false);
  assert.ok(v.위반.some((x) => x.role === 'title'));
  const dir = tmp();
  try {
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: '가'.repeat(200), 출력: path.join(dir, 'cover.svg') }), (e) => e instanceof CoverError && /안전선/.test(e.message));
    assert.equal(fs.existsSync(path.join(dir, 'cover.svg')), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('안전선검사 — 각 방향 넘침과 상자 겹침을 모두 잡는다', () => {
  const r = 안전선검사([
    { role: 'a', x: 10, y: 200, w: 100, h: 40, lines: ['x'] },
    { role: 'b', x: 900, y: 1700, w: 200, h: 40, lines: ['x'] },
    { role: 'c', x: 200, y: 100, w: 100, h: 40, lines: ['x'] },
    { role: 'd', x: 400, y: 600, w: 200, h: 200, lines: ['x'] },
    { role: 'e', x: 500, y: 700, w: 200, h: 200, lines: ['x'] },
  ]);
  const 역 = Object.fromEntries(r.위반.map((x) => [x.role, x.넘침.join(',')]));
  assert.match(역.a, /왼쪽/); assert.match(역.b, /오른쪽/); assert.match(역.b, /아래/); assert.match(역.c, /위/); assert.match(역['d+e'], /겹침/);
});

test('wrapText — 빈칸 우선으로 자르고, 긴 낱말은 글자 단위로 자르며, 사용자 줄바꿈을 지킨다', () => {
  assert.deepEqual(wrapText('하나 둘', 100, 2000), ['하나 둘']);
  assert.deepEqual(wrapText('하나\n둘', 100, 2000), ['하나', '둘']);
  const 긴 = wrapText('가나다라마바사아자차카타파하', 100, 300);
  assert.ok(긴.length > 1 && 긴.every((l) => l.length <= 3));
});

test('래스터 출력은 주입한 renderImpl로 굽고 임시 파일 → rename으로 바꿔 끼운다(.png · .jpg)', async () => {
  const dir = tmp();
  try {
    const calls = [];
    for (const name of ['cover.png', 'cover.jpg']) {
      const r = await 커버만들기({ preset: 'handwriting', 제목: 'Анужин → 아누진', 배지: '09:00', 출력: path.join(dir, name), renderImpl: 가짜렌더(calls) });
      assert.equal(r.ok, true); assert.equal(r.렌더, '시험'); assert.equal(r.출력, name);
      assert.ok(fs.existsSync(path.join(dir, name)));
    }
    assert.equal(calls.length, 2);
    assert.deepEqual(calls.map((c) => [c.width, c.height, c.format]), [[1080, 1920, 'png'], [1080, 1920, 'jpg']]);
    assert.deepEqual(fs.readdirSync(dir).filter((f) => /tmp/.test(f)), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('렌더러가 실패하면 출력도 임시 파일도 남기지 않고 CoverError로 멈춘다(오류)', async () => {
  const dir = tmp();
  try {
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: '실패', 출력: path.join(dir, 'c.png'), renderImpl: async () => { throw new Error(`렌더 실패 ${os.homedir()}/x`); } }),
      (e) => e instanceof CoverError && /래스터화 실패/.test(e.message) && !e.message.includes(os.homedir()));
    assert.deepEqual(fs.readdirSync(dir), []);
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: '빈 그림', 출력: path.join(dir, 'c.png'), renderImpl: async () => ({}) }), /비어 있습니다/);
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('배경 그림은 data-URI로 들어가고, 출력 · JSON 어디에도 개인 절대 경로가 남지 않는다', async () => {
  const dir = tmp();
  try {
    const bg = path.join(dir, 'bg.png');
    fs.writeFileSync(bg, 가짜PNG);
    const out = path.join(dir, 'cover.svg');
    const r = await 커버만들기({ preset: 'opalin', 제목: '첫 인사', 배경: bg, 출력: out, 어도비JSX: path.join(dir, 'cover.jsx'), adobeDetectImpl: 감지없음 });
    const svg = fs.readFileSync(out, 'utf8');
    assert.match(svg, /href="data:image\/png;base64,/);
    for (const 글 of [svg, JSON.stringify(r), fs.readFileSync(path.join(dir, 'cover.jsx'), 'utf8')]) {
      assert.ok(!글.includes(dir), '임시 폴더 절대 경로가 남았다');
      // 12-07 CC4: JSON 안 Windows 경로는 역슬래시가 두 번(C:\\\\Users\\\\…) — 한 번 · 두 번 · 빗금 모두 잡는다
      assert.ok(!글.includes(JSON.stringify(dir).slice(1, -1)), 'JSON 이스케이프된 임시 폴더 경로가 남았다');
      assert.ok(!/[A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/)|\/home\/[^/]+\/|\/Users\/[^/]+\//.test(글));
    }
    assert.equal(r.출력, 'cover.svg'); assert.equal(r.어도비JSX, 'cover.jsx');
    // 링크 임베딩: 출력 폴더 기준 상대 경로
    const 링크 = 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 배경임베드: false, outDir: dir });
    assert.match(링크.svg, /href="bg\.png"/);
    assert.throws(() => 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: path.join(dir, '없음.png') }), /배경 그림이 없습니다: 없음\.png/);
    assert.throws(() => 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: path.join(dir, 'a.txt') }), /형식이 아닙니다/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('어도비 JSX — 템플릿 자리에 커버 자료를 넣고, 감지는 파일 존재만 본다(GUI를 띄우지 않는다)', () => {
  const tpl = fs.readFileSync(JSX_TEMPLATE, 'utf8');
  // 12-07 GC28: #target 지시문이 살아 있으면 Illustrator에서도 Photoshop으로 넘어간다 — 주석 안내로만 남는다
  assert.ok(!/^\s*#target\b/m.test(tpl), '#target 지시문이 살아 있다');
  assert.match(tpl, /^\/\/.*#target photoshop/m);
  assert.match(tpl, /\/\*__SYNK_COVER_DATA__\*\/null/);
  const layout = layoutCover({ preset: 'pulse-ad', 제목: 'PULSE 마감', 배지: 'AD' });
  const adobe = 어도비감지({ env: { SYNK_PHOTOSHOP_EXE: 'X:/ps.exe' }, platform: 'win32', existsImpl: (p) => p === 'X:/ps.exe' });
  assert.deepEqual(adobe, { photoshop: { 설치: true, 판: 'Photoshop 2027' }, illustrator: { 설치: false, 판: null }, 띄움: false });
  const jsx = 어도비조립스크립트만들기({ layout, preset: 'pulse-ad', 배경파일: '/어딘가/깊은/bg.png', adobe });
  assert.ok(!jsx.includes('__SYNK_COVER_DATA__'));
  const m = jsx.match(/var SYNK_COVER = (\{[\s\S]*?\n\});/);
  assert.ok(m, 'SYNK_COVER 자료가 들어가야 한다');
  const data = JSON.parse(m[1]);
  assert.equal(data.width, 1080); assert.equal(data.height, 1920); assert.equal(data.background, 'bg.png');
  assert.deepEqual(data.safe, { top: 150, bottom: 320, side: 70 });
  assert.deepEqual(data.adobe, { photoshop: true, illustrator: false });
  assert.ok(data.texts.some((t) => t.role === 'title' && t.psFont === 'SUIT-ExtraBold'));
  assert.throws(() => 어도비조립스크립트만들기({ layout, template: 'no mark' }), /SYNK_COVER 자리/);
  // 감지 기본값은 경로를 돌려주지 않는다
  assert.ok(!JSON.stringify(어도비감지({ env: {}, platform: 'linux' })).includes('/'));
});

test('CLI — 인자 읽기 · 도움말 · 모르는 인자(2) · 모르는 프리셋(2) · --json 성공', async () => {
  assert.deepEqual(parseArgs(['--프리셋', 'opalin', '--제목', 'a', '--출력', 'o.svg', '--json']), { json: true, preset: 'opalin', 제목: 'a', 출력: 'o.svg' });
  assert.throws(() => parseArgs(['--제목']), /값이 필요/);
  const logs = [];
  const log = (x) => logs.push(String(x));
  assert.equal(await main([], { log, err: log }), 0);
  assert.equal(await main(['--엉뚱'], { log, err: log }), 2);
  assert.equal(await main(['--프리셋', 'nope', '--제목', 'a', '--출력', path.join(os.tmpdir(), 'x.svg'), '--json'], { log, err: log }), 2);
  assert.match(logs.at(-1), /모르는 프리셋/);
  const dir = tmp();
  try {
    logs.length = 0;
    assert.equal(await main(['--프리셋', 'opalin', '--제목', '오팔린 첫 인사', '--출력', path.join(dir, 'c.png'), '--json'], { log, err: log, renderImpl: 가짜렌더([]) }), 0);
    const j = JSON.parse(logs.at(-1));
    assert.equal(j.ok, true); assert.equal(j.출력, 'c.png'); assert.ok(!logs.join('\n').includes(dir));
    assert.equal(await main(['--프리셋', 'opalin', '--제목', '빈', '--출력', path.join(dir, 'c.gif')], { log, err: log }), 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── 12-07 1차 교차 검수 보완 ──
test('GC16 — --어도비JSX가 출력 · 배경 · 정본 템플릿과 같으면 CoverError(2)로 멈추고 아무것도 쓰지 않는다(Windows 대소문자 무시)', async () => {
  const dir = tmp();
  try {
    const bg = path.join(dir, 'bg.png'); fs.writeFileSync(bg, 가짜PNG);
    const out = path.join(dir, 'cover.svg');
    // 12-07 GC1: 실제 정본 템플릿 대신 시험 전용 사본을 주입한다(시험이 실패해도 정본을 건드릴 수 없다)
    const tplCopy = path.join(dir, '템플릿.jsx'); fs.copyFileSync(JSX_TEMPLATE, tplCopy);
    const tplText = fs.readFileSync(tplCopy);
    for (const jsx of [out, bg, tplCopy]) {
      await assert.rejects(커버만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 출력: out, 어도비JSX: jsx, adobeDetectImpl: 감지없음, templatePath: tplCopy }), (e) => e instanceof CoverError && e.exitCode === 2 && /--어도비JSX/.test(e.message));
    }
    assert.equal(fs.existsSync(out), false);
    assert.deepEqual(fs.readFileSync(bg), 가짜PNG);
    assert.deepEqual(fs.readFileSync(tplCopy), tplText);
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: 'x', 출력: out, 어도비JSX: out.toUpperCase().replace('.SVG', '.svg').replace(dir.toUpperCase(), dir), platform: 'win32', adobeDetectImpl: 감지없음 }), (e) => e.exitCode === 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GC17 — JPEG 배경은 EXIF(GPS) · APPn · COM 조각을 걷어 data-URI에 넣는다(APP0 · 화면 자료는 그대로)', () => {
  const seg = (m, body) => { const b = Buffer.from(body, 'latin1'); const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, 'JFIF\0xxxxxxxxx'), seg(0xe1, 'Exif\0\0GPSLatitude=37.5'), seg(0xed, 'Photoshop IPTC'), seg(0xfe, 'secret comment'),
    seg(0xdb, 'QTABLE'), seg(0xda, 'SOSHEAD'), Buffer.from('SCANDATA', 'latin1'), Buffer.from([0xff, 0xd9])]);
  const 걷음 = stripJpegMetadata(jpg).toString('latin1');
  assert.ok(!걷음.includes('GPSLatitude') && !걷음.includes('IPTC') && !걷음.includes('secret'));
  assert.ok(걷음.includes('JFIF') && 걷음.includes('QTABLE') && 걷음.includes('SCANDATA'));
  // 12-07 GD28: JPEG가 아니면 원본을 돌려주지 않고 멈춘다(fail-closed)
  assert.throws(() => stripJpegMetadata(Buffer.from('not jpeg')), (e) => e instanceof CoverError && /JPEG 구조/.test(e.message));
  const dir = tmp();
  try {
    const bg = path.join(dir, 'bg.jpg'); fs.writeFileSync(bg, jpg);
    const r = 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: bg });
    const m = r.svg.match(/href="data:image\/jpeg;base64,([^"]+)"/);
    assert.ok(m);
    assert.ok(!Buffer.from(m[1], 'base64').toString('latin1').includes('GPSLatitude'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GC18 · CC14 · GC27 — 글자 폭은 보수적으로 · 렌더 출력 머리 서명(PNG IHDR 1080×1920 · JPEG SOI · WEBP)이 틀리면 멈춘다', async () => {
  assert.equal(charEm('가'), 1.02); assert.equal(charEm('W'), 0.88); assert.equal(charEm('Ж'), 0.88); assert.equal(charEm('A'), 0.74); assert.equal(charEm('a'), 0.62);
  assert.ok(measure('WWWW', 100) > measure('AAAA', 100));
  const dir = tmp();
  try {
    const f = path.join(dir, 'x.png');
    fs.writeFileSync(f, 가짜PNG); assert.deepEqual(래스터서명검사(f, 'png'), { 형식: 'png', 폭: 1080, 높이: 1920 });
    fs.writeFileSync(f, 가짜PNGof(1080, 1080)); assert.throws(() => 래스터서명검사(f, 'png'), /1080×1080/);
    fs.writeFileSync(f, 가짜JPG); assert.throws(() => 래스터서명검사(f, 'png'), /PNG가 아닙니다/);
    assert.deepEqual(래스터서명검사(f, 'jpg'), { 형식: 'jpg', 폭: 1080, 높이: 1920 });
    fs.writeFileSync(f, 가짜WEBP); assert.deepEqual(래스터서명검사(f, 'webp'), { 형식: 'webp', 폭: 1080, 높이: 1920 });
    // 렌더러가 엉뚱한 머리를 쓰면 출력도 임시 파일도 남지 않는다
    const 엉뚱 = async ({ outPath }) => { fs.writeFileSync(outPath, Buffer.alloc(64, 7)); return { renderer: '시험' }; };
    for (const name of ['c.png', 'c.jpg', 'c.webp']) {
      await assert.rejects(커버만들기({ preset: 'opalin', 제목: '서명', 출력: path.join(dir, 'o', name), renderImpl: 엉뚱 }), (e) => e instanceof CoverError && /아닙니다/.test(e.message));
    }
    assert.deepEqual(fs.readdirSync(path.join(dir, 'o')), []);
    // 크기가 틀린 PNG도 멈춘다
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: '크기', 출력: path.join(dir, 'o', 'd.png'), renderImpl: async ({ outPath }) => { fs.writeFileSync(outPath, 가짜PNGof(540, 960)); } }), /540×960/);
    // webp 정상
    const r = await 커버만들기({ preset: 'opalin', 제목: '웹피', 출력: path.join(dir, 'o', 'e.webp'), renderImpl: 가짜렌더([]) });
    assert.equal(r.형식, 'webp');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GC24 · CC11 — 부제는 조용히 3줄로 자르지 않는다: 4줄 이상이면 안전선 위반으로 멈춘다', async () => {
  const 긴부제 = '몽골 친구에게 보내는 한국어 손글씨 이름 카드 '.repeat(4);
  const layout = layoutCover({ preset: 'handwriting', 제목: '짧은 제목', 부제: 긴부제 });
  const sub = layout.boxes.find((b) => b.role === 'subtitle');
  assert.ok(sub.lines.length >= 4, `부제 ${sub.lines.length}줄`);
  assert.equal(sub.maxLines, 3);
  const v = 안전선검사(layout);
  assert.ok(v.위반.some((x) => x.role === 'subtitle' && x.넘침.some((n) => /3줄까지/.test(n))), JSON.stringify(v.위반));
  const dir = tmp();
  try {
    await assert.rejects(커버만들기({ preset: 'handwriting', 제목: '짧은 제목', 부제: 긴부제, 출력: path.join(dir, 'c.svg') }), (e) => e instanceof CoverError && /subtitle/.test(e.message) && /부제/.test(e.message));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  // 3줄 이하는 그대로 통과
  assert.ok(안전선검사(layoutCover({ preset: 'handwriting', 제목: '짧은 제목', 부제: '두 줄 정도의 부제' })).ok);
});

test('GC25 · CC10 — 래스터화 SVG는 비임베드 배경도 file:// 절대 URI로 넣고, 최종 .svg가 두 단계 넘게 벗어난 배경을 가리키면 멈춘다', async () => {
  const dir = tmp();
  try {
    const bg = path.join(dir, 'bg.png'); fs.writeFileSync(bg, 가짜PNG);
    const 링크 = 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 배경임베드: false, 배경링크: 'file' });
    assert.match(링크.svg, /href="file:\/\//);
    const 깊은 = path.join(dir, 'a', 'b', 'c');
    fs.mkdirSync(깊은, { recursive: true });
    assert.throws(() => 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 배경임베드: false, outDir: 깊은 }), (e) => e instanceof CoverError && /너무 멀어/.test(e.message));
    // 한 단계 위는 상대 경로 링크
    assert.match(커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 배경임베드: false, outDir: path.join(dir, 'a') }).svg, /href="\.\.\/bg\.png"/);
    // 래스터 출력은 배경을 임베드해 렌더러에 넘긴다(배경 누락 없음)
    const calls = [];
    await 커버만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 배경임베드: false, 출력: path.join(깊은, 'c.png'), renderImpl: 가짜렌더(calls) });
    assert.match(calls[0].svg, /href="data:image\/png;base64,/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GB16 — SVG 실제 <text>/<tspan> 좌표가 배치 상자와 맞는다(배지는 알약 중앙 기준선)', () => {
  const r = 커버SVG만들기({ preset: 'opalin', 제목: '한국어 진짜 억양, 15초면 들린다', 부제: '두 줄 부제', 배지: 'TOP 5' });
  for (const b of r.layout.boxes) {
    const m = r.svg.match(new RegExp(`<text [^>]*data-role="${b.role}" x="(\\d+)"[^>]*>\\n((?:<tspan[^>]*>[^<]*</tspan>\\n?)+)</text>`));
    assert.ok(m, b.role);
    const tx = Math.round(b.anchor === 'end' ? b.x + b.w : b.x + (b.pad || 0));
    assert.equal(Number(m[1]), tx, `${b.role} x`);
    const ys = [...m[2].matchAll(/<tspan x="(\d+)" y="(\d+)">/g)].map((x) => [Number(x[1]), Number(x[2])]);
    assert.equal(ys.length, b.lines.length);
    ys.forEach(([x, y], i) => {
      assert.equal(x, tx);
      const 기대 = Math.round(b.y + (b.pill ? (b.h + b.fontSize * 0.72) / 2 : b.fontSize * 0.86 + i * b.lineHeight));
      assert.equal(y, 기대, `${b.role} ${i} y`);
      assert.ok(y > SAFE.top && y <= H - SAFE.bottom, `${b.role} 기준선 안전선 안`);
    });
  }
  // 배지 알약 도형 · 글자는 상자 안 세로 가운데
  const 배지 = r.layout.boxes.find((b) => b.pill);
  assert.match(r.svg, new RegExp(`<rect x="${Math.round(배지.x)}" y="${Math.round(배지.y)}" width="${Math.round(배지.w)}" height="${Math.round(배지.h)}" rx="`));
});

test('CB9 · GC26 · GC30 — JSX 특수 문자($$ $& $\' $` " \\ 줄바꿈 U+2028)가 치환 패턴으로 깨지지 않고, 배지는 pill · h · pad를 넘긴다', () => {
  const 제목 = 'A$$B $& C $\' D $` E "따옴" \\역\\ F';
  const layout = layoutCover({ preset: 'opalin', 제목, 부제: '첫 줄\n둘째 줄', 배지: 'NEW' });
  const jsx = 어도비조립스크립트만들기({ layout, preset: 'opalin' });
  const tpl = fs.readFileSync(JSX_TEMPLATE, 'utf8');
  // 템플릿 앞뒤가 그대로 남는다($& · $` · $' 치환이 일어나면 템플릿 조각이 끼어든다)
  const [앞, 뒤] = tpl.split('/*__SYNK_COVER_DATA__*/null');
  assert.ok(jsx.startsWith(JSX_BOM + 앞) && jsx.endsWith(뒤));
  assert.ok(!jsx.includes('\u2028') && !jsx.includes('\u2029'));
  const data = JSON.parse(jsx.slice(JSX_BOM.length + 앞.length, jsx.length - 뒤.length));
  const t = data.texts.find((x) => x.role === 'title');
  assert.equal(t.lines.join(' '), 제목);
  const 배지 = data.texts.find((x) => x.role === 'badge');
  assert.equal(배지.pill, true); assert.ok(배지.h > 0 && 배지.pad > 0);
  const box = layout.boxes.find((b) => b.role === 'badge');
  assert.equal(배지.baseline, Math.round(box.y + (box.h + box.fontSize * 0.72) / 2));
  assert.equal(배지.boxX, Math.round(box.x)); assert.equal(배지.x, Math.round(box.x + box.pad));
  assert.equal(data.texts.find((x) => x.role === 'title').pill, false);
  // 템플릿이 pill 바탕 도형을 Photoshop · Illustrator 둘 다 그린다 · Illustrator도 배경을 배치한다
  assert.match(tpl, /if \(t\.pill\) \{\s*var pl = doc\.artLayers\.add\(\)/);
  assert.match(tpl, /roundedRectangle\(/);
  assert.match(tpl, /placedItems\.add\(\)/);
  assert.match(tpl, /C\.palette\.accent/);
});

test('GC29 — 배경과 --어도비JSX 폴더가 다르면 결과에 안내를 남긴다(같으면 없음)', async () => {
  const dir = tmp();
  try {
    const bg = path.join(dir, 'bg.png'); fs.writeFileSync(bg, 가짜PNG);
    fs.mkdirSync(path.join(dir, 'jsx'));
    const r = await 커버만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 출력: path.join(dir, 'c.svg'), 어도비JSX: path.join(dir, 'jsx', 'c.jsx'), adobeDetectImpl: 감지없음 });
    assert.match(r.어도비안내, /다른 폴더/);
    assert.ok(!r.어도비안내.includes(dir));
    const r2 = await 커버만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 출력: path.join(dir, 'c.svg'), 어도비JSX: path.join(dir, 'c.jsx'), adobeDetectImpl: 감지없음 });
    assert.equal(r2.어도비안내, undefined);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── 12-07 2차 검수 보완(GD25~GD37 · CD5~CD10 · GC1 · GC3 · CC4 · CC9) ──
const exifBody = (orientation, le = true) => {
  const t = Buffer.alloc(8 + 2 + 12 + 4);
  t.write(le ? 'II' : 'MM', 0, 'latin1');
  const w16 = (v, o) => (le ? t.writeUInt16LE(v, o) : t.writeUInt16BE(v, o));
  const w32 = (v, o) => (le ? t.writeUInt32LE(v, o) : t.writeUInt32BE(v, o));
  w16(42, 2); w32(8, 4); w16(1, 8);
  w16(0x0112, 10); w16(3, 12); w32(1, 14); w16(orientation, 18);
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t, Buffer.from('GPSLatitude=37.5', 'latin1')]);
};

test('GD26 · GD27 · GD28 · CD5 — JPEG: EOI 뒤 꼬리를 버리고, APP2(ICC) · APP14(Adobe)는 남기고 APP1 · APP13 · COM만 뺀다 · 깨진 구조는 멈춘다', () => {
  const 꼬리 = Buffer.from('MOTIONPHOTO-mp4-trailer', 'latin1');
  const 진행형 = Buffer.concat([Buffer.from([0xff, 0xd8]), jseg(0xe0, 'JFIF\0xxxxxxxxx'), jseg(0xe1, exifBody(1)), jseg(0xe2, 'ICC_PROFILE\0keep'), jseg(0xee, 'Adobe\0keep'),
    jseg(0xed, 'Photoshop IPTC'), jseg(0xfe, 'secret'), jseg(0xdb, 'QTABLE'), sof0(1080, 1920), jseg(0xc4, 'HUFF1'),
    jseg(0xda, 'SOS1'), Buffer.from([0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33]), jseg(0xc4, 'HUFF2'), jseg(0xda, 'SOS2'), Buffer.from('SCAN2', 'latin1'), Buffer.from([0xff, 0xd9]), 꼬리]);
  const info = {};
  const 걷음 = stripJpegMetadata(진행형, info);
  const t = 걷음.toString('latin1');
  for (const 남김 of ['JFIF', 'ICC_PROFILE', 'Adobe', 'QTABLE', 'HUFF1', 'HUFF2', 'SOS1', 'SOS2', 'SCAN2']) assert.ok(t.includes(남김), 남김);
  for (const 뺌 of ['GPSLatitude', 'IPTC', 'secret', 'MOTIONPHOTO']) assert.ok(!t.includes(뺌), 뺌);
  // 바이트 채움(FF 00) · RST(FF D0)는 그대로 · 끝은 정확히 EOI
  assert.ok(걷음.includes(Buffer.from([0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33])));
  assert.deepEqual([...걷음.subarray(-2)], [0xff, 0xd9]);
  assert.equal(info.trailingBytes, 꼬리.length);
  assert.equal(info.exifOrientation, 1); assert.equal(info.exifOrientationRotated, undefined);
  // 깨진 구조(EOI 없음 · 길이 넘침 · 자리 어긋남)는 원본을 돌려주지 않는다
  assert.throws(() => stripJpegMetadata(진행형.subarray(0, 진행형.length - 꼬리.length - 2)), /EOI 없음/);
  assert.throws(() => stripJpegMetadata(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x40, 0x00]), Buffer.alloc(4)])), /길이 넘침/);
  assert.throws(() => stripJpegMetadata(Buffer.from([0xff, 0xd8, 0x00, 0x00, 0xff, 0xd9])), /자리 어긋남/);
});

test('GD28 — EXIF Orientation 2~8이면 exifOrientationRotated 경고를 남기고, 1 · 없음은 조용히 걷는다(II · MM)', async () => {
  assert.equal(exifOrientation(exifBody(6)), 6);
  assert.equal(exifOrientation(exifBody(8, false)), 8);
  assert.equal(exifOrientation(Buffer.from('not exif')), null);
  const jpgOf = (o) => Buffer.concat([Buffer.from([0xff, 0xd8]), jseg(0xe1, exifBody(o)), sof0(1080, 1920), jseg(0xda, 'S'), Buffer.from([0xff, 0xd9])]);
  const info = {}; stripJpegMetadata(jpgOf(6), info);
  assert.equal(info.exifOrientationRotated, true); assert.equal(info.exifOrientation, 6);
  const dir = tmp();
  try {
    const bg6 = path.join(dir, 'rot.jpg'); fs.writeFileSync(bg6, jpgOf(6));
    const bg1 = path.join(dir, 'up.jpg'); fs.writeFileSync(bg1, jpgOf(1));
    const r6 = 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: bg6 });
    assert.equal(r6.exifOrientationRotated, true); assert.match(r6.경고[0], /Orientation 6/);
    const r1 = 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: bg1 });
    assert.equal(r1.exifOrientationRotated, undefined); assert.deepEqual(r1.경고, []);
    const out = await 커버만들기({ preset: 'opalin', 제목: 'x', 배경: bg6, 출력: path.join(dir, 'c.svg') });
    assert.equal(out.exifOrientationRotated, true); assert.ok(!JSON.stringify(out).includes(dir));
    const svg = fs.readFileSync(path.join(dir, 'c.svg'), 'utf8');
    assert.ok(!Buffer.from(svg.match(/base64,([^"]+)"/)[1], 'base64').toString('latin1').includes('GPSLatitude'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GD27 — PNG: tEXt · zTXt · iTXt · eXIf만 빼고 IHDR · PLTE · iCCP · IDAT · IEND는 남기며 IEND 뒤 꼬리를 버린다 · 깨지면 멈춘다', () => {
  const 원본 = Buffer.concat([가짜PNGof(1080, 1920, { 앞: [png청크('iCCP', Buffer.from('icc', 'latin1')), png청크('PLTE', Buffer.alloc(3)), png청크('tEXt', Buffer.from('Author\0secret', 'latin1')), png청크('eXIf', Buffer.from('GPSLatitude', 'latin1'))],
    뒤: [png청크('zTXt', Buffer.from('zsecret', 'latin1')), png청크('iTXt', Buffer.from('XML:com.adobe.xmp', 'latin1'))] }), Buffer.from('TRAILER', 'latin1')]);
  const 걷음 = stripPngMetadata(원본);
  const t = 걷음.toString('latin1');
  for (const 남김 of ['IHDR', 'iCCP', 'PLTE', 'IDAT', 'IEND']) assert.ok(t.includes(남김), 남김);
  for (const 뺌 of ['tEXt', 'secret', 'eXIf', 'GPSLatitude', 'zTXt', 'iTXt', 'xmp', 'TRAILER']) assert.ok(!t.includes(뺌), 뺌);
  assert.equal(걷음.toString('latin1', 걷음.length - 8, 걷음.length - 4), 'IEND');
  assert.throws(() => stripPngMetadata(Buffer.from('nope')), (e) => e instanceof CoverError && /PNG 구조/.test(e.message));
  assert.throws(() => stripPngMetadata(원본.subarray(0, 40)), /PNG 구조/);
  // 배경으로 넣으면 data-URI에 메타데이터가 없다
  const dir = tmp();
  try {
    const bg = path.join(dir, 'bg.png'); fs.writeFileSync(bg, 원본);
    const href = backgroundHref(bg);
    assert.ok(!Buffer.from(href.split(',')[1], 'base64').toString('latin1').includes('secret'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GD27 — WebP: EXIF · XMP 청크를 빼고 RIFF 크기와 VP8X 깃발을 고친다 · 깨지면 멈춘다', () => {
  const 원본 = riff([vp8x(1080, 1920, 0x20 | 0x08 | 0x04), riff청크('ICCP', Buffer.from('icc', 'latin1')), riff청크('VP8 ', Buffer.from([0, 0, 0, 0x9d, 0x01, 0x2a, 0x38, 0x04, 0x80, 0x07])),
    riff청크('EXIF', Buffer.from('GPSLatitude', 'latin1')), riff청크('XMP ', Buffer.from('<x:xmpmeta/>', 'latin1'))]);
  const 걷음 = stripWebpMetadata(원본);
  const t = 걷음.toString('latin1');
  assert.ok(!t.includes('GPSLatitude') && !t.includes('xmpmeta') && !t.includes('EXIF'));
  assert.ok(t.includes('ICCP') && t.includes('VP8 '));
  assert.equal(걷음.readUInt32LE(4), 걷음.length - 8);
  assert.equal(걷음[20] & 0x0c, 0); assert.equal(걷음[20] & 0x20, 0x20);
  assert.throws(() => stripWebpMetadata(Buffer.from('RIFF\x10\0\0\0WEBPVP8 \xff\0\0\0', 'latin1')), (e) => e instanceof CoverError && /WebP 구조/.test(e.message));
  // 걷은 WebP도 치수 검사를 통과한다
  const dir = tmp();
  try { const f = path.join(dir, 'w.webp'); fs.writeFileSync(f, 걷음); assert.deepEqual(래스터서명검사(f, 'webp'), { 형식: 'webp', 폭: 1080, 높이: 1920 }); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GD29 · CD8 — 래스터 검사: PNG는 IDAT · IEND까지, JPEG는 SOF 치수, WebP는 VP8 · VP8L · VP8X 치수를 본다', () => {
  const dir = tmp();
  try {
    const f = path.join(dir, 'x');
    const 검사 = (buf, ext) => { fs.writeFileSync(f, buf); return 래스터서명검사(f, ext); };
    // PNG — 머리만 있고 IDAT · IEND가 없으면 반쪽 그림
    const 머리만 = 가짜PNG.subarray(0, 8 + 25);
    assert.throws(() => 검사(머리만, 'png'), /IDAT · IEND/);
    // JPEG — SOF0 · SOF1 · SOF2 치수
    assert.throws(() => 검사(가짜JPGof(1080, 1080), 'jpg'), /1080×1080/);
    for (const m of [0xc1, 0xc2]) {
      const j = Buffer.from(가짜JPG); const at = j.indexOf(Buffer.from([0xff, 0xc0])); j[at + 1] = m;
      assert.deepEqual(검사(j, 'jpeg'), { 형식: 'jpg', 폭: 1080, 높이: 1920 });
    }
    assert.throws(() => 검사(Buffer.concat([Buffer.from([0xff, 0xd8]), jseg(0xe0, 'JFIF'), Buffer.from([0xff, 0xd9])]), 'jpg'), /치수를 찾지 못했습니다/);
    // WebP — VP8X · VP8 · VP8L
    assert.throws(() => 검사(가짜WEBPof(1920, 1080), 'webp'), /1920×1080/);
    const vp8 = riff([riff청크('VP8 ', Buffer.from([0, 0, 0, 0x9d, 0x01, 0x2a, 0x38, 0x04, 0x80, 0x07]))]);
    assert.deepEqual(검사(vp8, 'webp'), { 형식: 'webp', 폭: 1080, 높이: 1920 });
    const l = Buffer.alloc(5); l[0] = 0x2f; l.writeUInt32LE(((1920 - 1) << 14) | (1080 - 1), 1);
    assert.deepEqual(검사(riff([riff청크('VP8L', l)]), 'webp'), { 형식: 'webp', 폭: 1080, 높이: 1920 });
    assert.throws(() => 검사(riff([riff청크('ALPH', Buffer.alloc(4))]), 'webp'), /치수를 찾지 못했습니다/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GD29 · CD7 — defaultRender: jpg · webp 변환도 scale=1080:1920을 못박고, 임시 폴더를 못 지워도(Crashpad 잠금) 성공한다', () => {
  const dir = tmp();
  const 원래 = fs.rmSync;
  try {
    const calls = [];
    const spawnImpl = (cmd, args) => {
      calls.push(args);
      const shot = args.find((a) => String(a).startsWith('--screenshot='));
      const target = shot ? shot.slice('--screenshot='.length) : args.at(-1);
      fs.writeFileSync(target, 가짜PNG);
      return { status: 0 };
    };
    fs.rmSync = (p, o) => { if (String(p).includes('synk-cover-')) { const e = new Error('EBUSY: Crashpad'); e.code = 'EBUSY'; throw e; } return 원래(p, o); };
    for (const ext of ['jpg', 'webp']) {
      const out = path.join(dir, `c.${ext}`);
      const r = defaultRender({ svg: '<svg/>', outPath: out, spawnImpl });
      assert.ok(r.renderer);
      const 변환 = calls.at(-1);
      assert.equal(변환[변환.indexOf('-vf') + 1], 'scale=1080:1920');
      assert.equal(변환.at(-1), out);
    }
  } finally {
    fs.rmSync = 원래;
    for (const d of fs.readdirSync(os.tmpdir()).filter((x) => x.startsWith('synk-cover-'))) { try { fs.rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true }); } catch { /* 다른 실행 */ } }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GD37 — 프로토타입 키(constructor · __proto__ · toString · hasOwnProperty)는 프리셋이 아니다', async () => {
  for (const p of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(presetOf(p), null);
    assert.throws(() => layoutCover({ preset: p, 제목: 'x' }), (e) => e instanceof CoverError && e.exitCode === 2 && /모르는 프리셋/.test(e.message));
  }
  assert.equal(presetOf('opalin'), PRESETS.opalin);
  const logs = [];
  assert.equal(await main(['--프리셋', 'constructor', '--제목', 'a', '--출력', path.join(os.tmpdir(), 'x.svg'), '--json'], { log: (x) => logs.push(x), err: (x) => logs.push(x) }), 2);
});

test('GD36 — 고정폭(DM Mono) 배지 · 워드마크는 빈칸 · 기호도 0.62em으로 잰다', () => {
  assert.equal(measure(' ', 100, 0, { mono: true }), 62);
  assert.equal(measure('.', 100, 0, { mono: true }), 62);
  assert.equal(measure('A', 100, 0, { mono: true }), 74);
  assert.ok(measure('A B.', 100, 0, { mono: true }) > measure('A B.', 100));
  const b = layoutCover({ preset: 'opalin', 제목: 'x', 배지: 'A . B' }).boxes.find((x) => x.role === 'badge');
  assert.equal(Math.round(b.w), Math.round(measure('A . B', 30, 0.08, { mono: true }) + 44));
});

test('GD32 — 링크 SVG 배경 경로는 URI로 인코딩한다(빈칸 · 한글 · # · ?)', () => {
  const dir = tmp();
  try {
    // Windows NTFS는 파일 이름에 '?'를 허용하지 않는다 — Windows는 '#' · 빈칸 · 한글로, POSIX는 '?'까지 함께 검증한다
    const fn = process.platform === 'win32' ? '배경 #1.png' : '배경 #1?.png';
    const expected = process.platform === 'win32' ? encodeURI('배경 ').concat('%231.png') : encodeURI('배경 ').concat('%231%3F.png');
    const bg = path.join(dir, fn); fs.writeFileSync(bg, 가짜PNG);
    const r = 커버SVG만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 배경임베드: false, outDir: dir });
    const href = r.svg.match(/ href="([^"]+)"/)[1];
    assert.equal(href, expected);
    assert.equal(decodeURIComponent(href), fn);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GD25 · CD6 — --배경과 --출력이 같으면(심볼릭 링크 · 정션 경유 포함) 배경 원본을 덮지 않고 멈춘다', async () => {
  const dir = tmp();
  try {
    const bg = path.join(dir, 'cover.png'); fs.writeFileSync(bg, 가짜PNG);
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 출력: bg, renderImpl: 가짜렌더([]) }), (e) => e instanceof CoverError && e.exitCode === 2 && /--배경과 --출력/.test(e.message));
    const 링크폴더 = path.join(dir, '링크');
    let 링크됨 = true;
    try { fs.symlinkSync(dir, 링크폴더, process.platform === 'win32' ? 'junction' : 'dir'); } catch { 링크됨 = false; }
    if (링크됨) {
      assert.equal(경로열쇠(path.join(링크폴더, 'cover.png')), 경로열쇠(bg));
      assert.equal(경로열쇠(path.join(링크폴더, '아직없음', 'a.png')), path.join(경로열쇠(dir), '아직없음', 'a.png'));
      await assert.rejects(커버만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 출력: path.join(링크폴더, 'cover.png'), renderImpl: 가짜렌더([]) }), /--배경과 --출력/);
      await assert.rejects(커버만들기({ preset: 'opalin', 제목: 'x', 배경: bg, 출력: path.join(dir, 'c.svg'), 어도비JSX: path.join(링크폴더, 'c.svg'), adobeDetectImpl: 감지없음 }), /--어도비JSX 경로가 --출력/);
    }
    assert.deepEqual(fs.readFileSync(bg), 가짜PNG);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GD30 · GD31 — JSX · 출력 자리 검사를 커버 교체 전에 끝낸다: 폴더 자리면 기존 커버를 건드리지 않고, 임시 파일도 남기지 않는다', async () => {
  const dir = tmp();
  try {
    const out = path.join(dir, 'c.svg');
    fs.writeFileSync(out, '옛 커버');
    fs.mkdirSync(path.join(dir, 'c.jsx'));
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: '새 커버', 출력: out, 어도비JSX: path.join(dir, 'c.jsx'), adobeDetectImpl: 감지없음 }), (e) => e instanceof CoverError && e.exitCode === 2 && /--어도비JSX/.test(e.message));
    assert.equal(fs.readFileSync(out, 'utf8'), '옛 커버');
    // 출력 자리가 폴더여도 멈춘다
    fs.mkdirSync(path.join(dir, 'd.png'));
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: 'x', 출력: path.join(dir, 'd.png'), renderImpl: 가짜렌더([]) }), /--출력/);
    // 상위가 파일이면 멈춘다
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: 'x', 출력: path.join(out, 'e.svg') }), (e) => e instanceof CoverError && e.exitCode === 2);
    // 렌더 실패면 JSX도 커버도 바뀌지 않는다(함께 교체)
    fs.writeFileSync(path.join(dir, 'f.jsx'), '옛 JSX');
    await assert.rejects(커버만들기({ preset: 'opalin', 제목: 'x', 출력: path.join(dir, 'f.png'), 어도비JSX: path.join(dir, 'f.jsx'), adobeDetectImpl: 감지없음, renderImpl: async () => { throw new Error('렌더 실패'); } }), /래스터화 실패/);
    assert.equal(fs.readFileSync(path.join(dir, 'f.jsx'), 'utf8'), '옛 JSX');
    assert.equal(fs.existsSync(path.join(dir, 'f.png')), false);
    // 정상이면 둘 다 바뀌고 임시 · 백업 파일이 남지 않는다(임시 이름에 무작위 꼬리)
    const seen = [];
    const 렌더 = async (o) => { seen.push(path.basename(o.outPath)); return 가짜렌더([])(o); };
    await 커버만들기({ preset: 'opalin', 제목: 'x', 출력: path.join(dir, 'f.png'), 어도비JSX: path.join(dir, 'f.jsx'), adobeDetectImpl: 감지없음, renderImpl: 렌더 });
    await 커버만들기({ preset: 'opalin', 제목: 'x', 출력: path.join(dir, 'f.png'), renderImpl: 렌더 });
    assert.match(seen[0], /-[0-9a-f]{12}\.png$/); assert.notEqual(seen[0], seen[1]);
    assert.ok(fs.readFileSync(path.join(dir, 'f.jsx'), 'utf8').includes('SYNK_COVER'));
    assert.deepEqual(fs.readdirSync(dir).filter((x) => x.startsWith('.')), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CD10 — 생성 JSX는 UTF-8 BOM으로 시작한다(한국어 Windows ExtendScript의 CP949 오독 방지) · BOM 있는 템플릿도 두 번 붙지 않는다', async () => {
  const layout = layoutCover({ preset: 'opalin', 제목: '아누진 Анужин' });
  const jsx = 어도비조립스크립트만들기({ layout });
  assert.ok(jsx.startsWith('﻿') && !jsx.startsWith('﻿﻿'));
  const tpl = fs.readFileSync(JSX_TEMPLATE, 'utf8');
  assert.ok(!어도비조립스크립트만들기({ layout, template: '﻿' + tpl }).startsWith('﻿﻿'));
  const dir = tmp();
  try {
    await 커버만들기({ preset: 'opalin', 제목: '아누진 Анужин', 출력: path.join(dir, 'c.svg'), 어도비JSX: path.join(dir, 'c.jsx'), adobeDetectImpl: 감지없음 });
    const raw = fs.readFileSync(path.join(dir, 'c.jsx'));
    assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.ok(raw.toString('utf8').includes('Анужин'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CC9 — 글 속 실제 U+2028 · U+2029 문자는 JSX에 날것으로 남지 않고 \\u2028 · \\u2029 이스케이프로 들어가 그대로 되살아난다', () => {
  const 배지 = `A${String.fromCharCode(0x2028)}B${String.fromCharCode(0x2029)}C`;
  const layout = layoutCover({ preset: 'opalin', 제목: 'x', 배지 });
  const jsx = 어도비조립스크립트만들기({ layout });
  assert.ok(!jsx.includes(String.fromCharCode(0x2028)) && !jsx.includes(String.fromCharCode(0x2029)), '날것 줄 구분 문자가 남았다');
  assert.ok(jsx.includes('\\u2028') && jsx.includes('\\u2029'));
  const m = jsx.match(/var SYNK_COVER = (\{[\s\S]*?\n\});/);
  assert.equal(JSON.parse(m[1]).texts.find((t) => t.role === 'badge').lines[0], 배지);
});

test('GD33 · GD34 · GD35 · CD9 — JSX 템플릿: 눈금자 단위 try/finally 복원 · 배경 aspect-fill · Illustrator 스크림과 안전선 안내선', () => {
  const tpl = fs.readFileSync(JSX_TEMPLATE, 'utf8');
  assert.match(tpl, /try \{ photoshopBody\(\); \} finally \{ app\.preferences\.rulerUnits = prevUnits; \}/);
  assert.match(tpl, /Math\.max\(C\.width \/ pw0, C\.height \/ ph0\)/);
  assert.match(tpl, /resizeImage\(/); assert.match(tpl, /resizeCanvas\(.*AnchorPosition\.MIDDLECENTER\)/);
  const ill = tpl.slice(tpl.indexOf('function illustrator()'));
  assert.match(ill, /band\('Scrim top'/); assert.match(ill, /band\('Scrim bottom'/);
  assert.match(ill, /\.guides = true/);
  for (const k of ['C.safe.top', 'C.safe.bottom', 'C.safe.side']) assert.ok(ill.includes(k), k);
  assert.ok(!/\r/.test(tpl), 'LF 줄끝');
});

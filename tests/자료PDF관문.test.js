'use strict';
// ㉙ 자료 PDF 검수 관문(2026-12-07)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const 관문 = require('../tools/lib/자료PDF관문.js');

const 견본폴더 = path.resolve(__dirname, '..', 'docs', '마케팅', '제작양식', '자료PDF');
const codes = (list) => list.map((f) => `${f.level}:${f.code}`);

// 쪽 N개짜리 최소 PDF(1KB 넘게 채운다) — /Catalog · /Pages · /Kids · /Type /Page · xref · startxref · %%EOF를 갖춘 짜임
function 작은PDF({ 쪽 = 1, 꼬리 = true, 아이들 = true } = {}) {
  const 몸조각 = ['%PDF-1.4\n'];
  const 자리 = [];
  const 객체 = (번호, 글) => { 자리[번호] = Buffer.byteLength(몸조각.join(''), 'latin1'); 몸조각.push(`${번호} 0 obj\n${글}\nendobj\n`); };
  const 아이 = Array.from({ length: 쪽 }, (_, i) => `${3 + i} 0 R`).join(' ');
  객체(1, '<< /Type /Catalog /Pages 2 0 R >>');
  객체(2, `<< /Type /Pages ${아이들 ? `/Kids [${아이}] ` : ''}/Count ${쪽} >>`);
  for (let i = 0; i < 쪽; i++) 객체(3 + i, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 540 960] >>');
  몸조각.push(`% ${'fill'.repeat(400)}\n`);
  const xref = Buffer.byteLength(몸조각.join(''), 'latin1');
  const 수 = 3 + 쪽;
  const 표 = ['xref', `0 ${수}`, '0000000000 65535 f ', ...Array.from({ length: 수 - 1 }, (_, i) => `${String(자리[i + 1]).padStart(10, '0')} 00000 n `)].join('\n');
  const 끝 = `${표}\ntrailer\n<< /Size ${수} /Root 1 0 R >>\nstartxref\n${xref}\n`;
  return Buffer.from(몸조각.join('') + 끝 + (꼬리 ? '%%EOF\n' : ''), 'latin1');
}
// 견본 자료.json의 편이름은 「교재퀴즈」 — tools/자료PDF.js 기본출력이 기대하는 PDF 이름
const 기대이름 = '자료_교재퀴즈.pdf';
function 편만들기({ 자료 = undefined, pdf = undefined, prep = {}, pdf이름 = 기대이름 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synkbrief_자료관문_'));
  const 게시 = path.join(dir, '게시');
  fs.mkdirSync(게시, { recursive: true });
  if (자료 !== undefined) {
    fs.cpSync(path.join(견본폴더, '견본_그림'), path.join(게시, '견본_그림'), { recursive: true });
    fs.writeFileSync(path.join(게시, '자료.json'), typeof 자료 === 'string' ? 자료 : JSON.stringify(자료, null, 1));
  }
  if (pdf !== undefined) fs.writeFileSync(path.join(게시, pdf이름), pdf);
  const 옛 = Date.now() / 1000 - 3600;
  if (자료 !== undefined) fs.utimesSync(path.join(게시, '자료.json'), 옛, 옛);
  return { dir, 게시, bundle: { dir, name: path.basename(dir), prep } };
}
const 견본 = () => JSON.parse(fs.readFileSync(path.join(견본폴더, '견본_자료.json'), 'utf8'));
const 치우기 = (x) => fs.rmSync(x.dir, { recursive: true, force: true });

test('㉙ 자료.json도 자료_*.pdf도 없으면 아무것도 내지 않는다(LAB 일반 편 무영향)', () => {
  const x = 편만들기();
  try { assert.deepEqual(관문.resourcePdfFindings(x.bundle), []); } finally { 치우기(x); }
  assert.deepEqual(관문.resourcePdfFindings({ dir: path.join(os.tmpdir(), '없는-편-폴더-xyz') }), []);
  assert.deepEqual(관문.resourcePdfFindings(null), []);
});

test('㉙ 정상: 견본 자료.json + 멀쩡한 PDF(쪽 1개 이상, %%EOF)면 고칠 것이 없다', () => {
  const x = 편만들기({ 자료: 견본(), pdf: 작은PDF({ 쪽: 2 }) });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.deepEqual(r.filter((f) => f.level === '고칠 것'), [], JSON.stringify(r));
  } finally { 치우기(x); }
  // 다쪽 PDF도 쪽수를 정확히 센다(syntax-check CI 희소 체크아웃은 저장소 .pdf를 받지 않으므로 합성 PDF로 검증한다)
  assert.equal(관문.쪽수(작은PDF({ 쪽: 2 })), 2);
});

test('㉙ ① 검사하기 오류는 고칠 것 resource-pdf-schema, 주의는 확인할 것 resource-pdf-warn, 깨진 JSON도 고칠 것', () => {
  const 자료 = 견본(); 자료.채널 = '엉뚱'; 자료.준비물 = ['아주 긴 준비물 이름 하나', '또 아주 긴 준비물 이름 둘', '셋째 준비물'];
  const x = 편만들기({ 자료, pdf: 작은PDF() });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-schema' && /채널/.test(f.message)));
    assert.ok(r.some((f) => f.level === '확인할 것' && f.code === 'resource-pdf-warn' && /준비물/.test(f.message)));
  } finally { 치우기(x); }
  const y = 편만들기({ 자료: '{ 깨짐', pdf: 작은PDF() });
  try { assert.deepEqual(codes(관문.resourcePdfFindings(y.bundle)), ['고칠 것:resource-pdf-schema']); } finally { 치우기(y); }
  // 주입한 검사하기를 그대로 쓴다(재사용 확인)
  const z = 편만들기({ 자료: 견본(), pdf: 작은PDF() });
  try {
    const 받음 = [];
    const r = 관문.resourcePdfFindings(z.bundle, { 검사하기: (자료, 폴더) => { 받음.push([자료.채널, path.basename(폴더)]); return { 오류: ['가짜 오류'], 주의: [] }; } });
    assert.deepEqual(받음, [['synkbrief', '게시']]);
    assert.deepEqual(codes(r), ['고칠 것:resource-pdf-schema']);
  } finally { 치우기(z); }
});

test('㉙ ① 개인 절대 경로 · 비밀 토큰은 고칠 것 resource-pdf-privacy — 「자료PDF판단」으로도 내려가지 않는다', () => {
  for (const 샘 of ['C:\\\\Users\\\\someone\\\\Desktop\\\\a.png', '/home/someone/a.png', '/Users/someone/a.png', 'sk-proj-' + 'A'.repeat(40), 'ghp_' + 'b'.repeat(36)]) {
    const 자료 = 견본(); 자료.도구이름 = 'x'; 자료.메모 = 샘;
    const x = 편만들기({ 자료, pdf: 작은PDF(), prep: { 자료PDF판단: { 전체: '일부러 둔 자리다' } } });
    try {
      const r = 관문.resourcePdfFindings(x.bundle);
      assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-privacy'), `${샘}: ${JSON.stringify(codes(r))}`);
      assert.ok(r.every((f) => !f.message.includes(샘)), '걸린 값 자체를 메시지에 다시 적지 않는다');
    } finally { 치우기(x); }
  }
  assert.deepEqual(관문.개인정보찾기('docs/마케팅/a.png https://example.com'), []);
});

test('㉙ ② PDF 실물 — 없음 · 0바이트 · 1KB 미만 · 머리 불일치 · %%EOF 없음 · 빈 쪽은 고칠 것 resource-pdf-invalid', () => {
  const 경우 = [
    ['없음', 편만들기({ 자료: 견본() })],
    ['0바이트', 편만들기({ 자료: 견본(), pdf: Buffer.alloc(0) })],
    ['1KB 미만', 편만들기({ 자료: 견본(), pdf: Buffer.from('%PDF-1.4\n%%EOF\n') })],
    ['머리', 편만들기({ 자료: 견본(), pdf: Buffer.concat([Buffer.from('<html>'), Buffer.alloc(2048, 32)]) })],
    ['손상', 편만들기({ 자료: 견본(), pdf: 작은PDF({ 꼬리: false }) })],
    ['빈 쪽', 편만들기({ 자료: 견본(), pdf: 작은PDF({ 쪽: 0 }) })],
    ['자료.json 없이 PDF만', 편만들기({ pdf: Buffer.alloc(10) })],
  ];
  try {
    for (const [이름, x] of 경우) {
      const r = 관문.resourcePdfFindings(x.bundle);
      assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-invalid'), `${이름}: ${JSON.stringify(codes(r))}`);
    }
  } finally { for (const [, x] of 경우) 치우기(x); }
});

test('㉙ ② 압축 객체 묶음(ObjStm) 안의 /Type /Page도 센다 · 25MB 넘으면 확인할 것 resource-pdf-size', () => {
  const 안 = zlib.deflateSync(Buffer.from('3 0 << /Type /Page /Parent 2 0 R >>'));
  const pdf = Buffer.concat([Buffer.from('%PDF-1.5\n4 0 obj << /Type /ObjStm /Filter /FlateDecode >>\nstream\n', 'latin1'), 안, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
  assert.equal(관문.쪽수(pdf), 1);
  assert.equal(관문.쪽수(Buffer.from('%PDF-1.4 /Type /Pages /Count 0')), 0);
  const x = 편만들기({ 자료: 견본() });
  try {
    const big = path.join(x.게시, '자료_큼.pdf');
    const 앞 = 작은PDF();
    fs.writeFileSync(big, 앞);
    fs.truncateSync(big, 관문.최대바이트 + 10);
    fs.appendFileSync(big, '\n%%EOF\n');
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.ok(r.some((f) => f.level === '확인할 것' && f.code === 'resource-pdf-size'), JSON.stringify(codes(r)));
  } finally { 치우기(x); }
});

test('㉙ ③ 자료.json이 PDF보다 새로우면 확인할 것 resource-pdf-stale(다시 굽지 않음)', () => {
  const x = 편만들기({ 자료: 견본(), pdf: 작은PDF() });
  try {
    const pdf = path.join(x.게시, 기대이름);
    const 옛 = Date.now() / 1000 - 7200;
    fs.utimesSync(pdf, 옛, 옛);
    const 지금 = Date.now() / 1000;
    fs.utimesSync(path.join(x.게시, '자료.json'), 지금, 지금);
    assert.ok(codes(관문.resourcePdfFindings(x.bundle)).includes('확인할 것:resource-pdf-stale'));
    fs.utimesSync(pdf, 지금 + 10, 지금 + 10);
    assert.ok(!codes(관문.resourcePdfFindings(x.bundle)).includes('확인할 것:resource-pdf-stale'));
  } finally { 치우기(x); }
});

test('㉙ 멀쩡한 PDF가 이미 구워졌으면 Git 밖 재료 그림이 빠진 것은 기록으로만 남긴다', () => {
  const 자료 = 견본(); 자료.전후.전.그림 = '견본_그림/없는그림.png';
  const x = 편만들기({ 자료, pdf: 작은PDF() });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.ok(r.some((f) => f.level === '기록' && /그림이 없다/.test(f.message)));
    assert.ok(!r.some((f) => f.level === '고칠 것'));
  } finally { 치우기(x); }
  const y = 편만들기({ 자료, pdf: Buffer.alloc(0) });
  try { assert.ok(관문.resourcePdfFindings(y.bundle).some((f) => f.level === '고칠 것' && /그림이 없다/.test(f.message))); } finally { 치우기(y); }
});

test('㉙ 「자료PDF판단」 — 까닭 5자 이상이면 고칠 것 → 확인할 것, 확인할 것 → 기록. 짧은 까닭은 무시', () => {
  const x = 편만들기({ 자료: 견본(), pdf: 작은PDF({ 꼬리: false }), prep: { 자료PDF판단: { 'resource-pdf-invalid': '시험용 임시 PDF다' } } });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    const f = r.find((y) => y.code === 'resource-pdf-invalid');
    assert.equal(f.level, '확인할 것');
    assert.match(f.message, /「자료PDF판단」: 시험용 임시 PDF다/);
    x.bundle.prep = { 자료PDF판단: { 'resource-pdf-invalid': '짧음' } };
    assert.equal(관문.resourcePdfFindings(x.bundle).find((y) => y.code === 'resource-pdf-invalid').level, '고칠 것');
  } finally { 치우기(x); }
});

test('㉙ 끄기 — opts.skipResourcePdf · SYNK_자료PDF=끔', () => {
  const x = 편만들기({ 자료: '{ 깨짐' });
  const 옛 = process.env.SYNK_자료PDF;
  try {
    assert.ok(관문.resourcePdfFindings(x.bundle).length > 0);
    assert.deepEqual(관문.resourcePdfFindings(x.bundle, { skipResourcePdf: true }), []);
    process.env.SYNK_자료PDF = '끔';
    assert.deepEqual(관문.resourcePdfFindings(x.bundle), []);
  } finally {
    if (옛 === undefined) delete process.env.SYNK_자료PDF; else process.env.SYNK_자료PDF = 옛;
    치우기(x);
  }
});

// ── 12-07 1차 교차 검수 보완 ──
test('㉙ GC9 · GB14 · CB7 — 단일 백슬래시 Windows 경로 · JSON 이스케이프(\\u005c · \\/)로 숨긴 개인 경로도 고칠 것 privacy', () => {
  const 견 = 견본();
  const 경우 = [
    ['단일 백슬래시', JSON.stringify({ ...견, 메모: 'C:\\Users\\someone\\Desktop\\a.png' }, null, 1)],
    ['\\u005c 이스케이프', JSON.stringify({ ...견, 메모: 'XX' }, null, 1).replace('"XX"', '"C:\\u005cUsers\\u005csomeone\\u005ca.png"')],
    ['\\/ 이스케이프', JSON.stringify({ ...견, 메모: 'XX' }, null, 1).replace('"XX"', '"\\/home\\/someone\\/a.png"')],
    ['열쇠에 숨김', JSON.stringify({ ...견, x: { KEY: 1 } }, null, 1).replace('"KEY"', '"\\u002fUsers\\u002fsomeone\\u002fa"')],
  ];
  for (const [이름, 글] of 경우) {
    const x = 편만들기({ 자료: 글, pdf: 작은PDF() });
    try {
      const r = 관문.resourcePdfFindings(x.bundle);
      assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-privacy'), `${이름}: ${JSON.stringify(codes(r))}`);
    } finally { 치우기(x); }
  }
  assert.deepEqual(관문.개인정보찾기깊이('{}', { a: ['docs/x.png', { b: 'https://example.com' }] }), []);
});

test('㉙ GC10 — 자료.json이 객체가 아니면(null · 배열 · 수) 고칠 것 resource-pdf-schema', () => {
  for (const 글 of ['null', '[1,2]', '42', '"글"']) {
    const x = 편만들기({ 자료: 글, pdf: 작은PDF() });
    try {
      const r = 관문.resourcePdfFindings(x.bundle);
      assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-schema' && /객체가 아니다/.test(f.message)), `${글}: ${JSON.stringify(codes(r))}`);
    } finally { 치우기(x); }
  }
});

test('㉙ GC11 — 96MB 넘는 PDF도 끝 %%EOF를 보고, 쪽 구조를 못 봤으니 확인할 것 resource-pdf-unscanned(멀쩡 판정 아님)', () => {
  const x = 편만들기({ 자료: 견본() });
  try {
    const big = path.join(x.게시, 기대이름);
    fs.writeFileSync(big, 작은PDF());
    fs.truncateSync(big, 96 * 1024 * 1024 + 4096);
    let r = 관문.PDF검사(big);
    assert.ok(r.some((f) => f.level === '고칠 것' && /%%EOF/.test(f.message)), JSON.stringify(r));
    fs.appendFileSync(big, '\n%%EOF\n');
    r = 관문.PDF검사(big);
    assert.ok(r.some((f) => f.level === '확인할 것' && f.code === 'resource-pdf-unscanned'), JSON.stringify(r));
    assert.ok(!r.some((f) => f.level === '고칠 것'));
    // 멀쩡 판정이 아니므로 그림 누락은 기록으로 내려가지 않는다
    const 자료 = 견본(); 자료.전후.전.그림 = '견본_그림/없는그림.png';
    fs.writeFileSync(path.join(x.게시, '자료.json'), JSON.stringify(자료));
    const 옛 = Date.now() / 1000 - 3600; fs.utimesSync(path.join(x.게시, '자료.json'), 옛, 옛);
    assert.ok(관문.resourcePdfFindings(x.bundle).some((f) => f.level === '고칠 것' && /그림이 없다/.test(f.message)));
  } finally { 치우기(x); }
});

test('㉙ GC12 · CC1 — endstream 바로 뒤를 다시 흐름으로 잡지 않고 여러 ObjStm을 모두 센다', () => {
  const 흐름 = (글) => Buffer.concat([Buffer.from('<< /Type /ObjStm /Filter /FlateDecode >>\nstream\n', 'latin1'), zlib.deflateSync(Buffer.from(글)), Buffer.from('\nendstream\nendobj\n', 'latin1')]);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.5\n', 'latin1'), 흐름('3 0 << /Type /Page >>'), 흐름('4 0 << /Type /Page >>'), 흐름('1 0 << /Type /Catalog >> 2 0 << /Type /Pages /Kids [3 0 R 4 0 R] >>')]);
  assert.equal(관문.쪽수(pdf), 2);
  assert.deepEqual(관문.쪽구조(pdf), { catalog: true, pages: true, kids: true, page: true });
});

test('㉙ GC13 · GB8 — /Type /Page 글자만 있고 /Catalog · /Pages · /Kids 나무가 없으면 고칠 것', () => {
  const x = 편만들기({ 자료: 견본(), pdf: 작은PDF({ 아이들: false }) });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-invalid' && /Kids/.test(f.message)), JSON.stringify(r));
  } finally { 치우기(x); }
  const 가짜 = Buffer.from(`%PDF-1.4\n/Type /Page ${'x'.repeat(1200)}\n%%EOF\n`, 'latin1');
  const y = 편만들기({ 자료: 견본(), pdf: 가짜 });
  try { assert.ok(관문.resourcePdfFindings(y.bundle).some((f) => f.level === '고칠 것' && /Catalog/.test(f.message))); } finally { 치우기(y); }
  assert.deepEqual(관문.쪽구조(작은PDF({ 쪽: 2 })), { catalog: true, pages: true, kids: true, page: true });
});

test('㉙ GC14 — 자료.json의 기대 PDF(자료_<편이름>.pdf) 대신 엉뚱한 옛 PDF만 있으면 고칠 것 · 최신성도 기대 PDF와 비교', () => {
  const x = 편만들기({ 자료: 견본(), pdf: 작은PDF(), pdf이름: '자료_다른편.pdf' });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-invalid' && f.where === `게시/${기대이름}`), JSON.stringify(r));
    // 기대 PDF를 옛 시각으로 두고 엉뚱한 PDF만 새로우면 stale이 잡힌다
    const 기대 = path.join(x.게시, 기대이름);
    fs.writeFileSync(기대, 작은PDF());
    const 옛 = Date.now() / 1000 - 7200; fs.utimesSync(기대, 옛, 옛);
    const 지금 = Date.now() / 1000; fs.utimesSync(path.join(x.게시, '자료.json'), 지금 - 60, 지금 - 60);
    fs.utimesSync(path.join(x.게시, '자료_다른편.pdf'), 지금, 지금);
    const r2 = codes(관문.resourcePdfFindings(x.bundle));
    assert.ok(r2.includes('확인할 것:resource-pdf-stale'), r2.join('\n'));
    assert.ok(!r2.includes('고칠 것:resource-pdf-invalid'), r2.join('\n'));
  } finally { 치우기(x); }
});

test('㉙ Fable #1 — 준비.json 「자료」가 PDF를 적었는데 자료.json도 PDF도 없으면 고칠 것 · .md 본문만 적은 옛 편은 무영향', () => {
  const x = 편만들기({ prep: { 자료: { 본문: 'docs/마케팅/x/게시/자료.json', PDF: 'docs/마케팅/x/게시/자료_x.pdf' } } });
  try {
    assert.deepEqual(codes(관문.resourcePdfFindings(x.bundle)), ['고칠 것:resource-pdf-invalid']);
    x.bundle.prep = { 자료: { 본문: 'docs/마케팅/x/게시/자료_x.md' } };
    assert.deepEqual(관문.resourcePdfFindings(x.bundle), []);
    x.bundle.prep = { 자료: { 본문: 'docs/마케팅/x/게시/자료.json', PDF: 'x.pdf' } };
    assert.deepEqual(관문.resourcePdfFindings(x.bundle, { skipResourcePdf: true }), []);
  } finally { 치우기(x); }
});

test('㉙ Fable #2 · CC15 — 멀쩡한 PDF가 있으면 글자 수 초과만 확인할 것으로 내리고, 필수 칸 · 그림 아닌 오류는 고칠 것 그대로', () => {
  const 자료 = 견본(); 자료.시도 = { ...(자료.시도 || {}), 메모: '가'.repeat(90) };
  const x = 편만들기({ 자료, pdf: 작은PDF() });
  try {
    const r = 관문.resourcePdfFindings(x.bundle, { 검사하기: () => ({ 오류: ['시도.메모: 80자까지', '제목: 31자(30자까지, 표지에 두 줄)', '제목: 비었다', '전후.전.그림: 그림이 없다(a.png)', '단계 2.그림: 그림이 없다(b.png)', '그림이 없다(엉뚱한 위치)'], 주의: [] }) });
    const 등급 = Object.fromEntries(r.filter((f) => f.where === '게시/자료.json').map((f) => [f.message.split(' — ')[0], f.level]));
    assert.equal(등급['시도.메모: 80자까지'], '확인할 것');
    assert.equal(등급['제목: 31자(30자까지, 표지에 두 줄)'], '확인할 것');
    assert.equal(등급['제목: 비었다'], '고칠 것');
    assert.equal(등급['전후.전.그림: 그림이 없다(a.png)'], '기록');
    assert.equal(등급['단계 2.그림: 그림이 없다(b.png)'], '기록');
    assert.equal(등급['그림이 없다(엉뚱한 위치)'], '고칠 것');
  } finally { 치우기(x); }
  // PDF가 깨졌으면 글자 수 초과도 고칠 것
  const y = 편만들기({ 자료: 견본(), pdf: 작은PDF({ 꼬리: false }) });
  try {
    const r = 관문.resourcePdfFindings(y.bundle, { 검사하기: () => ({ 오류: ['시도.메모: 80자까지'], 주의: [] }) });
    assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-schema' && /시도\.메모/.test(f.message)));
  } finally { 치우기(y); }
});

test('㉙ GC15 · CC2 · CB8 — 검사하기가 던져도 이미 모은 privacy 지적은 남고 확인할 것 resource-pdf-schema-error가 붙는다', () => {
  const 자료 = 견본(); 자료.메모 = '/home/someone/a.png';
  const x = 편만들기({ 자료, pdf: 작은PDF() });
  try {
    const r = 관문.resourcePdfFindings(x.bundle, { 검사하기: () => { throw new Error('터짐'); } });
    assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-privacy'), JSON.stringify(codes(r)));
    assert.ok(r.some((f) => f.level === '확인할 것' && f.code === 'resource-pdf-schema-error'), JSON.stringify(codes(r)));
  } finally { 치우기(x); }
});

test('㉙ 실제 예약 편 yuhobuilds_사진움직여_20261206 — 시도.메모 글자 수가 게시를 막지 않는다(고칠 것 0)', () => {
  const src = path.resolve(__dirname, '..', 'docs', '마케팅', 'yuhobuilds_사진움직여_20261206');
  // 12-07 GC17 · CC8: 예약 편이 정리돼 없어진 작업본에서는 건너뛰지 않고 조용히 끝낸다.
  // syntax-check CI 희소 체크아웃은 .pdf를 받지 않으므로 JSON 원고만 임시 편으로 복사하고 정상 PDF 실물을 곁들여 검증한다.
  if (!fs.existsSync(path.join(src, '게시', '준비.json')) || !fs.existsSync(path.join(src, '게시', '자료.json'))) return;
  const prep = JSON.parse(fs.readFileSync(path.join(src, '게시', '준비.json'), 'utf8').replace(/^\uFEFF/, ''));
  if (prep.자료 && typeof prep.자료 === 'object') prep.자료 = { ...prep.자료, 본문: '게시/자료.json', PDF: '게시/자료_사진움직여.pdf' };
  const 자료 = fs.readFileSync(path.join(src, '게시', '자료.json'), 'utf8');
  const x = 편만들기({ prep, 자료, pdf: 작은PDF(), pdf이름: '자료_사진움직여.pdf' });
  try {
    const 지금 = Date.now() / 1000;
    fs.utimesSync(path.join(x.게시, '자료.json'), 지금 - 60, 지금 - 60);
    fs.utimesSync(path.join(x.게시, '자료_사진움직여.pdf'), 지금, 지금);
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.deepEqual(r.filter((f) => f.level === '고칠 것'), []);
    assert.ok(r.some((f) => f.level === '확인할 것' && f.code === 'resource-pdf-warn' && /시도\.메모/.test(f.message)), JSON.stringify(codes(r)));
  } finally { 치우기(x); }
});

// ObjStm 흐름 하나를 담은 PDF(사전 글 · 흐름 바이트를 받는다)
function 흐름PDF(사전들) {
  const 몸 = ['%PDF-1.5\n', '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'];
  const 조각 = [Buffer.from(몸.join(''), 'latin1')];
  사전들.forEach(([사전, 바이트], i) => {
    조각.push(Buffer.from(`${4 + i} 0 obj\n<< ${사전} /Length ${바이트.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), 바이트, Buffer.from('\nendstream\nendobj\n', 'latin1'));
  });
  조각.push(Buffer.from(`% ${'fill'.repeat(400)}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1'));
  return Buffer.concat(조각);
}

test('㉙ CD1 · GD11 — /Type /ObjStm 사전이 붙은 흐름만 풀고, 전체 해제 합은 64MiB에서 멈춘다(던지지 않는다)', () => {
  // ObjStm이 아닌 압축 흐름 안의 /Type /Page는 세지 않는다
  const 아님 = 흐름PDF([['/Type /XObject', zlib.deflateSync(Buffer.from('<< /Type /Page >>', 'latin1'))], ['/Type /ObjStm /N 0 /First 0', zlib.deflateSync(Buffer.from('빈', 'utf8'))]]);
  assert.equal(관문.쪽수(아님), 0);
  const 맞음 = 흐름PDF([['/Type /ObjStm /N 1 /First 4', zlib.deflateSync(Buffer.from('3 0 << /Type /Page >>', 'latin1'))]]);
  assert.equal(관문.쪽수(맞음), 1);
  // 40MiB 둘(합 80MiB) — 첫째만 풀리고 둘째는 한도로 멈춘다
  const 큰 = zlib.deflateSync(Buffer.alloc(40 * 1024 * 1024, 0x20));
  const 폭탄 = 흐름PDF([['/Type /ObjStm /N 1 /First 0', 큰], ['/Type /ObjStm /N 1 /First 0', 큰]]);
  const 풀림 = 관문.풀린흐름(폭탄);
  assert.ok(풀림.length <= 64 * 1024 * 1024, String(풀림.length));
  assert.doesNotThrow(() => 관문.쪽구조(폭탄));
});

test('㉙ CD1 — PDF 실물이 깨져 있어도 자료.json 개인정보 지적이 먼저 · 함께 남는다', () => {
  const 자료 = 견본(); 자료.메모 = 'C:\\Users\\someone\\a.png';
  const x = 편만들기({ 자료, pdf: Buffer.from('not a pdf'.repeat(200)) });
  try {
    const r = codes(관문.resourcePdfFindings(x.bundle));
    assert.ok(r.indexOf('고칠 것:resource-pdf-privacy') >= 0 && r.indexOf('고칠 것:resource-pdf-privacy') < r.indexOf('고칠 것:resource-pdf-invalid'), r.join('\n'));
  } finally { 치우기(x); }
});

test('㉙ CD2 — 자료.json이 PDF보다 새로우면(낡은 PDF) 글자 수 초과 · 그림 누락을 내리지 않는다', () => {
  const x = 편만들기({ 자료: 견본(), pdf: 작은PDF() });
  try {
    const 검사하기 = () => ({ 오류: ['시도.메모: 80자까지', '단계 2.그림: 그림이 없다(b.png)'], 주의: [] });
    const 옛 = Date.now() / 1000 - 7200; fs.utimesSync(path.join(x.게시, 기대이름), 옛, 옛);
    const 지금 = Date.now() / 1000; fs.utimesSync(path.join(x.게시, '자료.json'), 지금, 지금);
    const r = 관문.resourcePdfFindings(x.bundle, { 검사하기 });
    assert.ok(r.some((f) => f.code === 'resource-pdf-stale'));
    assert.equal(r.filter((f) => f.level === '고칠 것' && f.code === 'resource-pdf-schema').length, 2, JSON.stringify(codes(r)));
    // PDF가 더 새로우면 내린다
    fs.utimesSync(path.join(x.게시, '자료.json'), 옛 - 3600, 옛 - 3600);
    const r2 = 관문.resourcePdfFindings(x.bundle, { 검사하기 });
    assert.deepEqual(r2.filter((f) => f.level === '고칠 것'), [], JSON.stringify(codes(r2)));
  } finally { 치우기(x); }
});

test('㉙ GD9 — 준비.json 「자료」.PDF가 가리키는 파일이 없으면 다른 옛 자료_*.pdf가 있어도 고칠 것', () => {
  const x = 편만들기({ pdf: 작은PDF(), pdf이름: '자료_옛편.pdf', prep: { 자료: { PDF: '게시/자료_새편.pdf' } } });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-invalid' && /자료_새편\.pdf/.test(f.message)), JSON.stringify(r));
    fs.writeFileSync(path.join(x.게시, '자료_새편.pdf'), 작은PDF());
    assert.deepEqual(관문.resourcePdfFindings(x.bundle).filter((f) => f.level === '고칠 것'), []);
  } finally { 치우기(x); }
});

test('㉙ GD10 — 빈 /Kids []는 쪽 나무가 아니고, 간접 참조 /Kids N 0 R은 허용한다', () => {
  const 빈 = Buffer.from(작은PDF().toString('latin1').replace(/\/Kids \[[^\]]*\]/, '/Kids []'), 'latin1');
  assert.equal(관문.쪽구조(빈).kids, false);
  const 간접 = Buffer.from(작은PDF().toString('latin1').replace(/\/Kids \[[^\]]*\]/, '/Kids 9 0 R'), 'latin1');
  assert.equal(관문.쪽구조(간접).kids, true);
  assert.equal(관문.쪽구조(작은PDF()).kids, true);
});

test('㉙ GD12 · GE13 — 중첩 깊이 64를 넘는 자료.json은 조용히 넘기지 않고 고칠 것 resource-pdf-privacy(예외 하향 불가)', () => {
  const 자료 = 견본();
  let 깊음 = { 끝: 'x' }; for (let i = 0; i < 80; i++) 깊음 = { 안: 깊음 };
  자료.메모깊이 = 깊음;
  const x = 편만들기({ 자료, pdf: 작은PDF() });
  try {
    const r = 관문.resourcePdfFindings(x.bundle, { 검사하기: () => ({ 오류: [], 주의: [] }) });
    assert.ok(r.some((f) => f.level === '고칠 것' && f.code === 'resource-pdf-privacy' && /중첩/.test(f.message)), JSON.stringify(codes(r)));
  } finally { 치우기(x); }
});

test('㉙ GD13 — JSON.parse 오류 글의 개인 경로 · 비밀 토큰은 가려서 싣는다', () => {
  assert.equal(관문.가리기('at C:\\Users\\someone\\x and sk-ant-' + 'a'.repeat(30)), 'at <가림>\\x and <가림>');
  const x = 편만들기({ 자료: '"/home/someone/비밀 ' + 'ghp_' + 'b'.repeat(36) + ' 깨짐' });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    const 꼴 = r.filter((f) => f.code === 'resource-pdf-schema');
    assert.ok(꼴.length >= 1);
    for (const f of 꼴) { assert.doesNotMatch(f.message, /\/home\/someone/); assert.doesNotMatch(f.message, /ghp_b{30}/); }
  } finally { 치우기(x); }
});

test('㉙ GD14 — 자료.json · PDF 모두 없는 누락 지적에도 「자료PDF판단」이 적용된다', () => {
  const x = 편만들기({ prep: { 자료: { PDF: '게시/자료_x.pdf' }, 자료PDF판단: { 'resource-pdf-invalid': '이번 편은 자료를 내일 굽는다' } } });
  try {
    const r = 관문.resourcePdfFindings(x.bundle);
    assert.deepEqual(codes(r), ['확인할 것:resource-pdf-invalid']);
    assert.match(r[0].message, /자료PDF판단/);
  } finally { 치우기(x); }
});

test('㉙ GD15 — Windows에서는 기대 PDF 이름을 대소문자 없이 견준다', () => {
  const x = 편만들기({ 자료: 견본(), pdf: 작은PDF(), pdf이름: '자료_교재퀴즈.PDF' });
  const 원래 = Object.getOwnPropertyDescriptor(process, 'platform');
  try {
    const 없음 = (r) => !r.some((f) => f.level === '고칠 것' && /가리키는/.test(f.message));
    Object.defineProperty(process, 'platform', { ...원래, value: 'linux' });
    assert.equal(없음(관문.resourcePdfFindings(x.bundle, { 검사하기: () => ({ 오류: [], 주의: [] }) })), false);
    Object.defineProperty(process, 'platform', { ...원래, value: 'win32' });
    assert.equal(없음(관문.resourcePdfFindings(x.bundle, { 검사하기: () => ({ 오류: [], 주의: [] }) })), true);
  } finally { Object.defineProperty(process, 'platform', 원래); 치우기(x); }
});

test('㉙ GC16 — 준비.json 「자료」.PDF 단독 · .json 본문 단독은 각각 따로 누락을 낸다', () => {
  const x = 편만들기({ prep: { 자료: { PDF: 'docs/마케팅/x/게시/자료_x.pdf' } } });
  try { assert.deepEqual(codes(관문.resourcePdfFindings(x.bundle)), ['고칠 것:resource-pdf-invalid']); } finally { 치우기(x); }
  const y = 편만들기({ prep: { 자료: { 본문: 'docs/마케팅/x/게시/자료.json' } } });
  try { assert.deepEqual(codes(관문.resourcePdfFindings(y.bundle)), ['고칠 것:resource-pdf-invalid']); } finally { 치우기(y); }
  const z = 편만들기({ prep: { 자료: { PDF: '   ', 본문: 'x.md' } } });
  try { assert.deepEqual(관문.resourcePdfFindings(z.bundle), []); } finally { 치우기(z); }
});

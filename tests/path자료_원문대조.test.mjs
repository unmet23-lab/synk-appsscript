// PATH 자료 원문 대조 도구 시험(2026-11-27). 망을 쓰지 않는다 — fetch와 브라우저는 시험이 넣는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 임시뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'path자료-'));
process.env.SYNK_PATH_REFRESH_ROOT = path.join(임시뿌리, 'refresh');
const 도구 = await import('../tools/path자료/원문대조.mjs');
const { 본문뽑기, 화면글뽑기, 스크립트첨부, 장부읽기, 껍데기인가, 줄차이, 항목판정, checkedAt자리, 확인일고친글, 확정, 장부글, 빈장부, 출처대조, 항목목록 } = 도구;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

test('본문 뽑기 — 스크립트 · 스타일 · 주석을 버리고 블록마다 줄을 나누며 첨부 링크를 절대 주소로 모은다', () => {
  const html = `<html><head><title>모집 &amp; 요강</title><style>.a{}</style><script>var x = '숨은 글';</script></head><body>
<!-- 주석 --><div>등록금 <b>2,016,000원</b></div><p>접수 2026-12-01 ~ 2026-12-05</p><br>조회 1,234
<a href="/bbs/x/download.do?id=1">요강.pdf</a> <a href="https://www.youtube.com/watch?v=1">영상</a> <a href="guide.hwp;jsessionid=AB12">한글</a> <a href="#top">위로</a></body></html>`;
  const r = 본문뽑기(html, 'https://univ.ac.kr/bbs/view.do');
  assert.equal(r.제목, '모집 & 요강');
  assert.ok(r.줄들.includes('등록금 2,016,000원'));
  assert.ok(r.줄들.includes('접수 2026-12-01 ~ 2026-12-05'));
  assert.ok(!r.줄들.some((l) => /숨은 글|주석|\.a\{\}/.test(l)), '스크립트 · 스타일 · 주석은 본문이 아니다');
  assert.ok(!r.줄들.includes('조회 1,234'), '조회수 줄은 값과 무관하게 바뀌어 뺀다');
  assert.deepEqual(r.첨부, ['https://univ.ac.kr/bbs/x/download.do?id=1', 'https://univ.ac.kr/bbs/guide.hwp']);
});

test('본문 뽑기 — 재외공관 누리집의 javascript:f_down 첨부는 안의 주소로 받고, 다른 스크립트 링크는 첨부가 아니다', () => {
  const 쪽 = 'https://overseas.mofa.go.kr/mn-ko/brd/m_373/view.do?seq=1339567';
  const html = `<html><body><p>주몽골대한민국대사관은 첨부와 같이 사증 대리신청 업체를 모집합니다.</p>
<a href="javascript:f_down('./down.do?brd_id=1631&amp;seq=1339567&amp;data_tp=A&amp;file_seq=1');"><span>사증 대리 신청업체 모집 공고문_20261123.hwp</span></a>
<a href="javascript:f_down('./down.do?brd_id=1631&amp;seq=1339567&amp;data_tp=A&amp;file_seq=2');">doc</a>
<a href="javascript:goList('./download.do?x=1');">목록</a> <a href="javascript:void(0)">닫기</a></body></html>`;
  const 첫 = 'https://overseas.mofa.go.kr/mn-ko/brd/m_373/down.do?brd_id=1631&seq=1339567&data_tp=A&file_seq=1';
  const 둘 = 'https://overseas.mofa.go.kr/mn-ko/brd/m_373/down.do?brd_id=1631&seq=1339567&data_tp=A&file_seq=2';
  assert.deepEqual(본문뽑기(html, 쪽).첨부, [첫, 둘]);
  assert.equal(스크립트첨부("javascript:f_down('./a.pdf')"), './a.pdf');
  assert.equal(스크립트첨부("javascript:goList('./a.pdf')"), null, 'f_down 말고는 풀지 않는다');
  assert.equal(스크립트첨부('https://x.kr/a.pdf'), null);
  // 브라우저 화면 글(a.href)도 같게 풀고, 풀지 못한 스크립트 링크를 첨부로 두지 않는다
  const 화면 = 화면글뽑기({ 제목: '공고', 글: '본문', 최종주소: 쪽, 링크들: [`javascript:f_down('./down.do?brd_id=1631&seq=1339567&data_tp=A&file_seq=1');`, "javascript:fnDown('/x/download.do?id=3')"] });
  assert.deepEqual(화면.첨부, [첫]);
});

test('원문장부 — 대사관 대리신청 공고(2026-11-23)는 첨부 두 개의 지문과 본문 닻을 갖고, 비자 서류 두 묶음이 같은 공고를 출처로 둔다', () => {
  const 장 = 장부읽기(path.join(저장소, 'tools/path자료/원문장부.json'));
  const 공고 = 'https://overseas.mofa.go.kr/mn-ko/brd/m_373/view.do?seq=1339567';
  const 기준 = 장.출처[공고];
  assert.ok(기준 && /^[0-9a-f]{64}$/.test(기준.본문해시), '본문 지문');
  const 첨부 = Object.entries(기준.첨부);
  assert.equal(첨부.length, 2, '한국어 hwp와 몽골어 doc');
  for (const [u, h] of 첨부) {
    assert.match(u, /^https:\/\/overseas\.mofa\.go\.kr\/mn-ko\/brd\/m_373\/down\.do\?brd_id=1631&seq=1339567&data_tp=A&file_seq=[12]$/);
    assert.match(h, /^[0-9a-f]{64}$/);
  }
  const 닻 = 장.항목['visa-kvac-only-2027'];
  assert.deepEqual(닻.출처, [공고]);
  for (const x of ['사증 대리신청 업체 등록 공고', '사증 대리 신청업체 모집 공고문_20261123.hwp', '주몽골대한민국대사관은 첨부와 같이 사증 대리신청 업체를 모집합니다.']) assert.ok(닻.닻.includes(x), x);
  for (const id of ['docs-visa-d2', 'docs-visa-d4-1']) {
    assert.ok(장.항목[id].출처.includes(공고), `${id}의 출처에 공고`);
    assert.ok(장.항목[id].닻.includes('사증 대리신청 업체 등록 공고'), `${id}의 공고 닻`);
  }
  // 재외공관 공지는 첨부를 f_down으로 건다: 첨부 기준이 빈 공지가 다시 생기지 않게, 공지마다 받은 첨부가 기준에 있다.
  // 첨부가 {}이면 안쪽 반복이 돌지 않고 지나가므로, 첨부가 있는 공지는 비어 있지 않은 첨부 키가 1개 이상인지 따로 단언한다.
  // 첨부가 원래 없는 공지(1339489 사증 사기 주의 안내)만 이름을 적어 빼 두고, 새 공지는 기본으로 첨부가 있어야 한다.
  const 공지 = (seq) => `https://overseas.mofa.go.kr/mn-ko/brd/m_373/view.do?seq=${seq}`;
  const 첨부있음 = ['1339487', '1339551', '1339567'].map(공지), 첨부없음 = new Set(['1339489'].map(공지));
  for (const u of 첨부있음) assert.ok(장.출처[u], `장부에 ${u}`);
  const 재외공관 = Object.entries(장.출처).filter(([u]) => /overseas\.mofa\.go\.kr\/.+view\.do/.test(u));
  assert.ok(재외공관.length >= 첨부있음.length);
  for (const [u, s] of 재외공관) {
    const 키 = Object.keys(s.첨부 || {});
    if (첨부없음.has(u)) { assert.deepEqual(키, [], `${u}는 첨부가 없는 공지`); continue; }
    assert.ok(키.length >= 1, `${u}의 첨부 기준이 비어 있다`);
    for (const a of 키) {
      assert.ok(a.trim() && a.startsWith('https://overseas.mofa.go.kr/'), a);
      assert.match(s.첨부[a], /^[0-9a-f]{64}$/, `${a}의 지문`);
    }
  }
});

test('껍데기 — 글이 거의 없는 쪽, 로봇 확인, 첫 화면으로 넘어간 쪽은 같음으로 치지 않는다', () => {
  const 긴글 = { 줄들: ['가'.repeat(400)] };
  assert.equal(껍데기인가(긴글, 'https://a.kr/view.do?id=1', 'https://a.kr/view.do?id=1'), '');
  assert.match(껍데기인가({ 줄들: ['TOPIK 한국어능력시험'] }, 'https://a.kr/view.do'), /거의 없다/);
  assert.match(껍데기인가({ 줄들: ['로봇이 아닙니다 확인', '가'.repeat(400)] }, 'https://a.kr/view.do'), /로봇/);
  assert.match(껍데기인가(긴글, 'https://a.kr/TWINFO/view.do', 'https://a.kr/index.html'), /첫 화면/);
  // 점검 안내만 있는 짧은 쪽은 껍데기, 긴 공지 본문 속 「시스템 점검시간」 안내는 진짜 글이다(12-01 TOPIK 제110회 접수 안내).
  assert.match(껍데기인가({ 줄들: ['시스템 점검 중입니다', '가'.repeat(400)] }, 'https://a.kr/view.do'), /점검/);
  assert.equal(껍데기인가({ 줄들: ['매일 9:00 ~ 10:00는 홈페이지 시스템 점검시간으로 해당 시간을 피해서 환불 신청 요망', '가'.repeat(3000)] }, 'https://a.kr/view.do'), '');
});

test('줄 차이 — 여러 번 나온 줄은 수로 센다', () => {
  const d = 줄차이(['가', '나', '나', '다'], ['가', '나', '라', '라']);
  assert.deepEqual(d.빠짐.sort(), ['나', '다']);
  assert.deepEqual(d.더함, ['라', '라']);
  assert.equal(d.빠진수, 2);
});

const 항목 = (x) => ({ id: 'p1', 종류: '과정', 파일: 'study-data.mjs', 주소: 'https://u.kr/g', checkedAt: '2026-11-21', ...x });
const 출처결과 = (x = {}) => new Map([['https://u.kr/g', { 받음: 'fetch', 껍데기: '', 제목: '요강', 줄들: ['등록금 2,016,000원', '2027학년도 전기 모집요강'], 첨부: { 'https://u.kr/f.pdf': 'aa' }, 첨부바뀜: [], ...x }]]);
const 장부 = (x = {}) => ({ ...빈장부(), 출처: { 'https://u.kr/g': { 꼴: '글', 본문해시: 'h', 첨부: { 'https://u.kr/f.pdf': 'aa' } } }, 항목: { p1: { 출처: ['https://u.kr/g'], 닻: ['2,016,000원', '2027학년도 전기'] } }, ...x });

test('항목 판정 — 닻이 다 있고 첨부가 같고 감시 쪽이 그대로일 때만 같음', () => {
  assert.deepEqual(항목판정(항목(), 장부(), 출처결과()), { 같음: true });
  assert.match(항목판정(항목(), 장부(), 출처결과({ 줄들: ['등록금 2,100,000원', '2027학년도 전기 모집요강'] })).까닭.join(' '), /닻 없음: 「2,016,000원」/);
  assert.match(항목판정(항목(), 장부(), 출처결과({ 첨부바뀜: ['첨부 바뀜 https://u.kr/f.pdf'] })).까닭.join(' '), /첨부 바뀜/);
  assert.match(항목판정(항목(), 장부(), 출처결과({ 껍데기: '본문이 거의 없다' })).까닭.join(' '), /껍데기/);
  assert.match(항목판정(항목(), 장부(), new Map()).까닭.join(' '), /못 받음/);
  assert.match(항목판정(항목(), 빈장부(), 출처결과()).까닭.join(' '), /장부에 없음/);
  assert.match(항목판정(항목({ 때글: true }), 장부(), 출처결과()).까닭.join(' '), /때에 매인/);
  const 감시 = 장부({ 감시: { 'https://u.kr/list': { 막는항목: ['p1'], 본문해시: 'old' } } });
  assert.match(항목판정(항목(), 감시, 출처결과(), new Map([['https://u.kr/list', { 받음: 'fetch', 본문해시: 'new' }]])).까닭.join(' '), /감시 쪽 바뀜/);
  assert.deepEqual(항목판정(항목(), 감시, 출처결과(), new Map([['https://u.kr/list', { 받음: 'fetch', 본문해시: 'old' }]])), { 같음: true });
  // 보조 출처가 하나라도 못 받으면 같음이 아니다(D10)
  const 둘 = 장부({ 항목: { p1: { 출처: ['https://u.kr/g', 'https://moj.kr/x'], 닻: ['2,016,000원'] } } });
  assert.match(항목판정(항목(), 둘, 출처결과()).까닭.join(' '), /못 받음 https:\/\/moj\.kr\/x/);
});

test('첫 화면 안내 — 응답과 제목만 본다', () => {
  const x = 항목({ id: 'work24', 종류: '안내', 파일: 'content.mjs', 주소: 'https://w.kr/', 첫화면: true });
  const 결과 = (제목) => new Map([['https://w.kr/', { 받음: 'fetch', 껍데기: '', 제목, 줄들: ['아무 글'], 첨부: {}, 첨부바뀜: [] }]]);
  const 장 = { ...빈장부(), 출처: { 'https://w.kr/': { 꼴: '첫화면', 제목: '고용24' } } };
  assert.deepEqual(항목판정(x, 장, 결과('고용24 - 일자리')), { 같음: true });
  assert.match(항목판정(x, 장, 결과('점검 중')).까닭.join(' '), /제목이 다름/);
  assert.match(항목판정(x, 빈장부(), 결과('고용24')).까닭.join(' '), /기준 없음/);
});

test('출처 대조 — 껍데기면 브라우저로 다시 받고, 첨부 바이트가 바뀌면 알린다', async () => {
  const 쪽 = '<title>요강</title><div>' + '본문 '.repeat(100) + '</div><a href="/f.pdf">요강</a>';
  const 가짜fetch = (몸들) => async (u) => {
    const 몸 = 몸들[u];
    if (몸 === undefined) throw new Error('없는 주소 ' + u);
    return new Response(몸, { status: 200, headers: { 'content-type': u.endsWith('.pdf') ? 'application/pdf' : 'text/html; charset=utf-8' } });
  };
  const 기준 = { 첨부: { 'https://u.kr/f.pdf': sha('옛 파일') } };
  const r = await 출처대조('https://u.kr/g', 기준, { fetch: 가짜fetch({ 'https://u.kr/g': 쪽, 'https://u.kr/f.pdf': '새 파일' }) });
  assert.equal(r.받음, 'fetch');
  assert.deepEqual(r.첨부바뀜, ['첨부 바뀜 https://u.kr/f.pdf']);
  const 껍 = await 출처대조('https://u.kr/g', null, { fetch: 가짜fetch({ 'https://u.kr/g': '<title>T</title>' }), 브라우저: async () => ({ 제목: '요강', 글: '본문 '.repeat(200), 최종주소: 'https://u.kr/g', 링크들: [] }) });
  assert.equal(껍.받음, '브라우저');
  assert.equal(껍.껍데기, '');
  // 쿠키를 심고 같은 주소로 307을 주는 쪽(법무부 첨부)을 따라간다
  let 본쿠키 = '';
  const 쿠키fetch = async (u, init) => {
    if (u.endsWith('.pdf')) {
      if (!init.headers.cookie) return new Response('', { status: 307, headers: { location: u, 'set-cookie': 'TMOSH=abc; path=/' } });
      본쿠키 = init.headers.cookie;
      return new Response('파일', { status: 200, headers: { 'content-type': 'application/pdf' } });
    }
    return new Response(쪽, { status: 200, headers: { 'content-type': 'text/html' } });
  };
  const 쿠 = await 출처대조('https://u.kr/g', null, { fetch: 쿠키fetch });
  assert.equal(쿠.첨부['https://u.kr/f.pdf'], sha('파일'));
  assert.equal(본쿠키, 'TMOSH=abc');
});

test('출처 대조 — 장부 출처에 그림첨부가 있으면 이름이 맞는 <img>도 첨부로 받아 바이트를 견준다(그림 요강)', async () => {
  const 쪽 = '<title>모집 요강</title><div>' + '본문 '.repeat(100) + '</div><img src="/up/%ED%95%9C%EA%B8%80-2027-guide.jpg" alt=""><img src="/up/%ED%95%9C%EA%B8%80-2027-guide_1.jpg"><img src="/up/logo.svg">';
  const 몸 = { 'https://k.kr/g': 쪽, 'https://k.kr/up/%ED%95%9C%EA%B8%80-2027-guide.jpg': '그림1', 'https://k.kr/up/%ED%95%9C%EA%B8%80-2027-guide_1.jpg': '그림2' };
  const f = async (u) => {
    if (!(u in 몸)) throw new Error('없는 주소 ' + u);
    return new Response(몸[u], { status: 200, headers: { 'content-type': u.endsWith('.jpg') ? 'image/jpeg' : 'text/html; charset=utf-8' } });
  };
  const 첫 = 'https://k.kr/up/%ED%95%9C%EA%B8%80-2027-guide.jpg', 둘 = 'https://k.kr/up/%ED%95%9C%EA%B8%80-2027-guide_1.jpg';
  const r = await 출처대조('https://k.kr/g', { 그림첨부: '한글-2027-guide', 첨부: { [첫]: sha('그림1'), [둘]: sha('옛 그림2') } }, { fetch: f });
  assert.deepEqual(Object.keys(r.첨부).sort(), [첫, 둘].sort(), '이름을 풀어 낱말로 고르고 로고는 뺀다');
  assert.deepEqual(r.첨부바뀜, [`첨부 바뀜 ${둘}`]);
  const 그냥 = await 출처대조('https://k.kr/g', { 첨부: {} }, { fetch: f });
  assert.deepEqual(그냥.첨부, {}, '그림첨부를 적지 않은 출처는 <img>를 보지 않는다');
});

test('확인일 자리 — 항목 몸 안의 첫 checkedAt만, id가 없거나 둘이면 null', () => {
  const 글 = `const A = [\n  { id: 'a', checkedAt: '2026-11-21', postedAt: '2026-11-21' },\n  { id: 'b', note: 'x', checkedAt: "2026-11-20" },\n];\nconst C = { id: 'c', checkedAt: '2026-11-22' };`;
  const 모든 = ['a', 'b', 'c'];
  assert.equal(checkedAt자리(글, 'b', 모든).날, '2026-11-20');
  assert.equal(checkedAt자리(글, 'z', 모든), null);
  assert.equal(checkedAt자리(`${글}\n{ id: 'a' }`, 'a', 모든), null);
  const r = 확인일고친글(글, ['a', 'b'], '2026-11-27', 모든);
  assert.match(r.글, /id: 'a', checkedAt: '2026-11-27', postedAt: '2026-11-21'/, 'postedAt은 그대로');
  assert.match(r.글, /checkedAt: "2026-11-27"/);
  assert.match(r.글, /id: 'c', checkedAt: '2026-11-22'/, '고르지 않은 항목은 그대로');
  assert.deepEqual(확인일고친글(r.글, ['a'], '2026-11-27', 모든).바뀐, [], '같은 날 두 번 고쳐도 그대로');
  assert.deepEqual(확인일고친글(글, ['c'], '2026-11-21', 모든).바뀐, [], '앞 날짜로 되돌리지 않는다');
  assert.throws(() => 확인일고친글(글, ['z'], '2026-11-27', 모든), /자리를 못 찾았다/);
});

test('지금 자료 — 모든 항목의 checkedAt 자리를 찾을 수 있다(자료 글 꼴이 바뀌면 여기서 깨진다)', async () => {
  const 항목들 = await 도구.저장소항목();
  assert.ok(항목들.length >= 30, `항목 ${항목들.length}개`);
  const 모든 = 항목들.map((x) => x.id);
  for (const x of 항목들) {
    const 글 = fs.readFileSync(path.join(저장소, 'experiences/path-app', x.파일), 'utf8');
    const z = checkedAt자리(글, x.id, 모든);
    assert.ok(z, `${x.파일} ${x.id}`);
    assert.equal(z.날, x.checkedAt, `${x.id}: 글로 찾은 날이 모듈 값과 같다`);
  }
  assert.ok(항목들.some((x) => x.첫화면 && x.id === 'work24'), '공식 안내 세 줄(content.mjs)도 든다');
  assert.ok(!항목들.some((x) => x.id.startsWith('univ-')), '대학 소식 글은 과정에서 만들어 따로 세지 않는다');
});

test('항목 목록 — 예시 과정과 그 서류는 빼고, 때에 매인 글을 표시한다', () => {
  const xs = 항목목록({
    PROGRAMS: [{ id: 'ex', example: true, source: null, checkedAt: null }, { id: 'real', example: false, source: { url: 'https://u.kr' }, checkedAt: '2026-11-21' }],
    PROGRAM_DOCS: { ex: { id: 'docs-ex', source: { url: 'https://u.kr' }, checkedAt: '2026-11-22' }, real: { id: 'docs-real', source: { url: 'https://u.kr' }, checkedAt: '2026-11-22' } },
    POSTS: [{ id: 'p', source: { url: 'https://t.kr' }, checkedAt: '2026-11-21', title: { ko: '몽골 회차는 아직 공지되지 않았어요', en: '' }, points: [] }],
  });
  assert.deepEqual(xs.map((x) => x.id), ['real', 'p', 'docs-real']);
  assert.equal(xs.find((x) => x.id === 'p').때글, true);
});

// ── 확정: 임시 작업본에 자료 넷을 복사해 진짜로 고쳐 본다 ──

// 확인일을 주면 복사한 자료의 checkedAt 글자를 모두 그날로 내린다. 실제 자료의 확인일은 회차마다 오르므로,
// 시험 속 「지금」보다 늦어지면 확정이 그대로 두어 시험이 깨진다(2026-12-06 17 자료 회차).
function 임시작업본({ 확인일 } = {}) {
  const 뿌리 = fs.mkdtempSync(path.join(임시뿌리, 'repo-'));
  const 앱 = path.join(뿌리, 'experiences', 'path-app');
  fs.mkdirSync(앱, { recursive: true });
  for (const f of fs.readdirSync(path.join(저장소, 'experiences/path-app'))) if (/^[a-z][\w-]*\.mjs$/.test(f) && !f.endsWith('.test.mjs')) fs.copyFileSync(path.join(저장소, 'experiences/path-app', f), path.join(앱, f));
  if (확인일) {
    for (const f of fs.readdirSync(앱)) {
      const p = path.join(앱, f);
      const 글 = fs.readFileSync(p, 'utf8');
      const 새 = 글.replace(/(\bcheckedAt:\s*["'])\d{4}-\d{2}-\d{2}(["'])/g, `$1${확인일}$2`);
      if (새 !== 글) fs.writeFileSync(p, 새);
    }
  }
  return 뿌리;
}

test('확정 — 같음과 판단 항목만 그날로 고치고, 출처 기준은 쓰는 항목이 다 확정될 때만 올린다', async () => {
  const 뿌리 = 임시작업본({ 확인일: '2026-11-01' });
  const 항목들 = await 도구.저장소항목(뿌리);
  const moj = 'https://www.moj.go.kr/bbs/moj/182/611170/artclView.do';
  const mojItems = 항목들.filter((x) => x.주소 === moj).map((x) => x.id);
  assert.ok(mojItems.length >= 3, '법무부 보도자료는 여러 항목이 함께 쓴다');
  const 원문 = path.join(process.env.SYNK_PATH_REFRESH_ROOT, '원문');
  fs.mkdirSync(원문, { recursive: true });
  const 열쇠 = (u) => sha(u).slice(0, 16);
  fs.writeFileSync(path.join(원문, `${열쇠(moj)}.txt`), `${moj}\n유학생 재정능력 기준\n1,600만원\n`);
  const 고용 = 'https://www.work24.go.kr/';
  const 장 = 빈장부();
  const 받은 = {
    때: new Date('2026-12-05T05:20:00+09:00').toISOString(), 장부해시: sha(장부글(장)),
    판정: 항목들.map((x) => ({ id: x.id, 같음: false, 까닭: ['처음'] })),
    출처: { [moj]: { 열쇠: 열쇠(moj), 받음: 'fetch', 껍데기: '', 제목: '법무부', 본문해시: 'h1', 첨부: { 'https://www.moj.go.kr/a.pdf': 'aa' } }, [고용]: { 열쇠: 열쇠(고용), 받음: 'fetch', 껍데기: '', 제목: '고용24', 본문해시: 'h2', 첨부: {} } },
  };
  const 판단파일 = path.join(뿌리, '판단.json');
  const 장부파일 = path.join(뿌리, '원문장부.json');
  const 지금 = Date.parse('2026-12-05T05:40:00+09:00');
  // 법무부를 쓰는 항목 가운데 하나만 판단 → 그 항목 확인일은 오르고, 출처 기준은 미룬다
  fs.writeFileSync(판단파일, JSON.stringify({ 항목: { [mojItems[0]]: { 닻: ['1,600만원'] }, work24: { 제목: '고용24' } } }));
  // 복사해 온 실제 자료의 확인일이 시험 날짜(12-05)와 같을 수 있으니, 날짜 글자 대신 파일이 그대로인지 본다(2026-12-05 자료 회차)
  const 앞글 = fs.readFileSync(path.join(뿌리, 'experiences/path-app/content.mjs'), 'utf8');
  const 앞 = await 확정({ 판단: 판단파일, 장부파일 }, { 장부: 장, 받은, 뿌리폴더: 뿌리, 지금, 쓰기: false });
  assert.equal(앞.미리보기, true);
  assert.equal(fs.readFileSync(path.join(뿌리, 'experiences/path-app/content.mjs'), 'utf8'), 앞글, '미리 보기는 쓰지 않는다');
  const r = await 확정({ 판단: 판단파일, 장부파일 }, { 장부: 장, 받은, 뿌리폴더: 뿌리, 지금, 쓰기: true });
  assert.deepEqual(r.확정, [mojItems[0], 'work24'].sort());
  assert.ok(r.미룬출처.includes(moj), '쓰는 항목이 다 확정되지 않은 출처는 기준을 올리지 않는다');
  // 모듈은 이 프로세스에 이미 읽혀 있어 글로 읽는다(도구는 새 프로세스로 다시 읽어 대조했다)
  const 모든 = 항목들.map((x) => x.id);
  const 날 = (파일, id) => checkedAt자리(fs.readFileSync(path.join(뿌리, 'experiences/path-app', 파일), 'utf8'), id, 모든).날;
  assert.equal(날(항목들.find((x) => x.id === mojItems[0]).파일, mojItems[0]), '2026-12-05');
  const 둘째 = 항목들.find((x) => x.id === mojItems[1]);
  assert.equal(날(둘째.파일, 둘째.id), 둘째.checkedAt, '판단하지 않은 같은 출처 항목은 그대로');
  assert.equal(날('content.mjs', 'work24'), '2026-12-05');
  assert.equal(날('content.mjs', 'hikorea'), 항목들.find((x) => x.id === 'hikorea').checkedAt, '확정하지 않은 안내는 그대로');
  const 새장부 = JSON.parse(fs.readFileSync(장부파일, 'utf8'));
  assert.deepEqual(새장부.항목[mojItems[0]].닻, ['1,600만원']);
  assert.equal(새장부.출처[moj], undefined);
  assert.equal(새장부.출처[고용].제목, '고용24');
  // 대학 소식 글의 새 글 기준(postedAt)은 확인일을 따라가지 않는다(D3)
  const 채널 = fs.readFileSync(path.join(뿌리, 'experiences/path-app/channel-data.mjs'), 'utf8');
  assert.match(채널, /postedAt: p\.postedAt/);
});

test('확정 — 받은 본문에 없는 닻 · 이번에 못 받은 출처 · 받기 뒤 바뀐 장부는 멈춘다', async () => {
  const 뿌리 = 임시작업본();
  const moj = 'https://www.moj.go.kr/bbs/moj/182/611170/artclView.do';
  const 항목들 = await 도구.저장소항목(뿌리);
  const id = 항목들.find((x) => x.주소 === moj).id;
  const 장 = 빈장부();
  const 받은 = { 때: new Date(Date.parse('2026-11-27T05:20:00+09:00')).toISOString(), 장부해시: sha(장부글(장)), 판정: [], 출처: { [moj]: { 열쇠: sha(moj).slice(0, 16), 받음: 'fetch', 껍데기: '', 제목: '법무부', 본문해시: 'h', 첨부: {} } } };
  const 지금 = Date.parse('2026-11-27T05:40:00+09:00');
  const 판단 = (o) => { const f = path.join(뿌리, `판단-${Math.random()}.json`); fs.writeFileSync(f, JSON.stringify(o)); return f; };
  await assert.rejects(확정({ 판단: 판단({ 항목: { [id]: { 닻: ['없는 글자'] } } }) }, { 장부: 장, 받은, 뿌리폴더: 뿌리, 지금 }), /없는 닻/);
  await assert.rejects(확정({ 판단: 판단({ 항목: { [id]: { 닻: ['x'], 출처: [moj, 'https://other.kr/'] } } }) }, { 장부: 장, 받은, 뿌리폴더: 뿌리, 지금 }), /받지 못했다/);
  await assert.rejects(확정({ 같음: true }, { 장부: { ...장, 판: 2 }, 받은, 뿌리폴더: 뿌리, 지금 }), /장부가 바뀌었다/);
  await assert.rejects(확정({ 같음: true }, { 장부: 장, 받은, 뿌리폴더: 뿌리, 지금: 지금 + 9 * 3600_000 }), /다시 받기/);
  await assert.rejects(확정({ 같음: true }, { 장부: 장, 받은: null, 뿌리폴더: 뿌리, 지금 }), /받기 결과가 없다/);
});

test('확정 — 출처 기준을 새로 쓸 때 장부의 그림첨부를 지킨다', async () => {
  const 뿌리 = 임시작업본();
  const 항목들 = await 도구.저장소항목(뿌리);
  const k = 항목들.find((x) => x.id === 'wku-lang').주소;
  const 쓰는 = 항목들.filter((x) => x.주소 === k).map((x) => x.id);
  assert.ok(쓰는.length >= 2, '원광대 한국문화교육센터 과정과 그 서류가 같은 요강 쪽을 쓴다');
  const 그림 = `${new URL(k).origin}/wp-content/uploads/guide.jpg`;
  const 장 = { ...빈장부(), 출처: { [k]: { 꼴: '글', 받기: 'fetch', 본문해시: 'old', 첨부: { [그림]: 'aa' }, 그림첨부: '2027학년도' } } };
  const 받은 = {
    때: new Date('2026-12-05T05:20:00+09:00').toISOString(), 장부해시: sha(장부글(장)),
    판정: 항목들.map((x) => ({ id: x.id, 같음: 쓰는.includes(x.id), 까닭: [] })),
    출처: { [k]: { 열쇠: sha(k).slice(0, 16), 받음: 'fetch', 껍데기: '', 제목: '모집 요강', 본문해시: 'new', 첨부: { [그림]: 'bb' } } },
  };
  const 장부파일 = path.join(뿌리, '원문장부.json');
  const r = await 확정({ 같음: true, 장부파일 }, { 장부: 장, 받은, 뿌리폴더: 뿌리, 지금: Date.parse('2026-12-05T05:40:00+09:00'), 쓰기: true });
  assert.deepEqual(r.확정, [...쓰는].sort());
  const 새 = JSON.parse(fs.readFileSync(장부파일, 'utf8')).출처[k];
  assert.equal(새.그림첨부, '2027학년도');
  assert.deepEqual(새.첨부, { [그림]: 'bb' });
  assert.equal(새.본문해시, 'new');
});

// ── 투그릭 환율(12-05): 받기가 몽골은행 표에서 받고, 확정이 study-data.mjs의 MNT_RATE 한 줄만 고친다 ──

test('환율 받기 — 몽골은행 표를 POST로 받아 오늘(한국 날짜)까지의 가장 새 날 원화 값을 고르고, 탈은 던지지 않고 오류로 돌려준다', async () => {
  const { 환율받기, 환율쪽 } = 도구;
  const 지금 = Date.parse('2026-12-05T03:30:00+09:00');
  let 부름 = null;
  const 표 = (data, ok = true, status = 200) => async (u, init) => { 부름 = { u, init }; return { ok, status, json: async () => data }; };
  const 줄 = (d, krw) => ({ RATE_DATE: d, USD: '3,613.08', KRW: krw });
  const r = await 환율받기({ fetch: 표({ success: true, data: [줄('2026-12-03', '2.73'), 줄('2026-12-06', '2.80'), 줄('2026-12-04', '2.74'), 줄('2026-12-05', '2.75')] }), 지금 });
  assert.deepEqual(r, { perWon: 2.75, rateDate: '2026-12-05' }, '오늘 뒤의 줄은 쓰지 않는다');
  assert.equal(부름.init.method, 'POST');
  assert.equal(부름.u, `${환율쪽}/data?startDate=2026-11-25&endDate=2026-12-05`);
  assert.match((await 환율받기({ fetch: 표({ success: true, data: [줄('2026-12-05', '27.3')] }), 지금 })).오류, /범위 밖/);
  assert.match((await 환율받기({ fetch: 표({ success: false, data: [] }), 지금 })).오류, /환율 줄이 없다/);
  assert.match((await 환율받기({ fetch: 표(null, false, 503), 지금 })).오류, /HTTP 503/);
  assert.match((await 환율받기({ fetch: async () => { throw new Error('망 끊김'); }, 지금 })).오류, /망 끊김/);
});

test('환율 고친 글 — MNT_RATE 한 줄의 두 값만 바꾸고, 같은 날 · 이른 날 · 못 받음은 그대로, 15% 넘는 변동과 꼴 이상은 막는다', async () => {
  const { 환율고친글, 환율범위 } = 도구;
  const 유학 = await import('../experiences/path-app/study-data.mjs');
  assert.deepEqual([...환율범위], [...유학.MNT_PER_WON_RANGE], '앱과 도구가 같은 범위를 쓴다');
  const 글 = `const a = 1;\nexport const MNT_RATE = Object.freeze({ perWon: 2.73, rateDate: '2026-12-05', source: Object.freeze({ title: L('몽골은행 공식 환율', 'x'), url: 'https://www.mongolbank.mn/en/currency-rates' }) });\nconst b = 2;\n`;
  const r = 환율고친글(글, { perWon: 2.7, rateDate: '2026-12-06' });
  assert.deepEqual(r.옛, { perWon: 2.73, rateDate: '2026-12-05' });
  assert.deepEqual(r.새, { perWon: 2.7, rateDate: '2026-12-06' });
  assert.equal(r.글, 글.replace("perWon: 2.73, rateDate: '2026-12-05'", "perWon: 2.7, rateDate: '2026-12-06'"));
  assert.match(환율고친글(글, { perWon: 2.74, rateDate: '2026-12-05' }).그대로, /같은 날/);
  assert.match(환율고친글(글, { perWon: 2.74, rateDate: '2026-12-04' }).그대로, /이르다/);
  assert.match(환율고친글(글, { 오류: 'HTTP 503' }).그대로, /받지 못했다/);
  assert.match(환율고친글(글, undefined).그대로, /환율이 없다/);
  assert.match(환율고친글(글, { perWon: 3.2, rateDate: '2026-12-06' }).막힘, /17% 바뀌었다/);
  assert.match(환율고친글(글, { perWon: 9, rateDate: '2026-12-06' }).막힘, /꼴이 이상하다/);
  assert.match(환율고친글(글, { perWon: '2.7', rateDate: '2026-12-06' }).막힘, /꼴이 이상하다/);
  assert.match(환율고친글('const a = 1;', { perWon: 2.7, rateDate: '2026-12-06' }).막힘, /못 찾았다/);
  for (const x of [환율고친글(글, { perWon: 3.2, rateDate: '2026-12-06' }), 환율고친글(글, { perWon: 2.74, rateDate: '2026-12-05' })]) assert.equal(x.글, undefined, '막힘 · 그대로는 새 글을 주지 않는다');
});

test('확정 — 받기가 받은 새 날 환율을 MNT_RATE에 쓰고 새 프로세스로 다시 읽어 맞는지 보며, 막히면 쓰지 않고 확정은 이어 간다', async () => {
  const 뿌리 = 임시작업본();
  const 경로 = path.join(뿌리, 'experiences/path-app/study-data.mjs');
  const 앞글 = fs.readFileSync(경로, 'utf8');
  const 옛 = 도구.환율고친글(앞글, null).옛;
  assert.ok(옛 && 옛.perWon > 0, '복사한 자료에 MNT_RATE 줄이 있다');
  const 다음날 = (d) => new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  const 새 = { perWon: Number((옛.perWon * 1.01).toFixed(2)), rateDate: 다음날(옛.rateDate) };
  const 장 = 빈장부();
  const 지금 = Date.parse('2026-12-05T05:40:00+09:00');
  const 받은 = { 때: new Date(지금 - 20 * 60_000).toISOString(), 장부해시: sha(장부글(장)), 판정: [], 출처: {}, 환율: 새 };
  const 장부파일 = path.join(뿌리, '원문장부.json');
  const 미리 = await 확정({ 장부파일 }, { 장부: 장, 받은, 뿌리폴더: 뿌리, 지금, 쓰기: false });
  assert.deepEqual(미리.환율.새, 새);
  assert.equal(fs.readFileSync(경로, 'utf8'), 앞글, '미리 보기는 쓰지 않는다');
  const r = await 확정({ 장부파일 }, { 장부: 장, 받은, 뿌리폴더: 뿌리, 지금, 쓰기: true });
  assert.deepEqual(r.환율, { 옛, 새 });
  const 뒤글 = fs.readFileSync(경로, 'utf8');
  assert.ok(뒤글.includes(`perWon: ${새.perWon}, rateDate: '${새.rateDate}'`));
  const 가림 = (s) => s.replace(/perWon: [\d.]+, rateDate: '[\d-]+'/, '…');
  assert.equal(가림(뒤글), 가림(앞글), '환율 두 값 말고는 그대로다');
  // 한 번에 크게 바뀌면 쓰지 않는다(확정 자체는 끝난다)
  const 큰 = { perWon: Number((새.perWon * 1.3).toFixed(2)), rateDate: 다음날(새.rateDate) };
  const r2 = await 확정({ 장부파일 }, { 장부: 장, 받은: { ...받은, 환율: 큰 }, 뿌리폴더: 뿌리, 지금, 쓰기: true });
  assert.match(r2.환율.막힘, /바뀌었다/);
  assert.equal(fs.readFileSync(경로, 'utf8'), 뒤글);
  // 받기가 환율을 못 받았으면 그대로 두고 까닭을 남긴다
  const r3 = await 확정({ 장부파일 }, { 장부: 장, 받은: { ...받은, 환율: { 오류: 'HTTP 503' } }, 뿌리폴더: 뿌리, 지금, 쓰기: true });
  assert.match(r3.환율.그대로, /HTTP 503/);
  assert.equal(fs.readFileSync(경로, 'utf8'), 뒤글);
});

test('잠금 보기 — 지금 잡힌 잠금의 이름과 남은 시간을 주고, 없거나 네 시간이 지났으면 null이다(2026-12-15)', async () => {
  const { main, 잠금보기, 뿌리 } = await import('../tools/path자료/원문대조.mjs');
  const 원래 = console.log; console.log = () => {};
  try {
    assert.equal(잠금보기(), null);
    assert.equal(await main(['잠금', '잡기', '--이름', '겉 공개']), 0);
    const 잡힘 = 잠금보기();
    assert.equal(잡힘.이름, '겉 공개');
    assert.ok(잡힘.남음 > 3.9 * 3600_000 && 잡힘.남음 <= 4 * 3600_000, String(잡힘.남음));
    assert.equal(await main(['잠금', '잡기', '--이름', '1215-17']), 3, '자료 회차는 겉 공개가 쥔 동안 멈춘다');
    assert.equal(잠금보기(Date.now() + 4 * 3600_000 + 1000), null);
    assert.equal(await main(['잠금', '풀기', '--이름', '겉 공개']), 0);
    assert.equal(잠금보기(), null);
  } finally { console.log = 원래; fs.rmSync(path.join(뿌리(), '회차.lock'), { force: true }); }
});

test('잠금 풀기 — 늦게 깨어난 자료 회차가 이름 없이 풀어도 겉 공개가 쥔 잠금은 그대로다(2026-12-15)', async () => {
  const { main, 잠금보기, 뿌리 } = await import('../tools/path자료/원문대조.mjs');
  const 원래 = console.log; const 글 = []; console.log = (m) => { 글.push(String(m)); };
  const 이름 = () => 잠금보기()?.이름 ?? null;
  try {
    assert.equal(await main(['잠금', '잡기', '--이름', '겉 공개']), 0);
    assert.equal(await main(['잠금', '풀기']), 0, '회차의 마지막 단계라 오류로 끝내지 않는다');
    assert.equal(이름(), '겉 공개');
    assert.match(글.at(-1), /그대로 둠 · 겉 공개/);
    assert.equal(await main(['잠금', '풀기', '--이름', '1215-17']), 3);
    assert.equal(이름(), '겉 공개');
    assert.equal(await main(['잠금', '풀기', '--이름', '겉 공개']), 0);
    assert.equal(이름(), null);
    // 자료 회차의 잠금은 지금 지시문 그대로 이름 없이 풀린다
    for (const 회차 of ['1215-05', '1215-17']) {
      assert.equal(await main(['잠금', '잡기', '--이름', 회차]), 0);
      assert.equal(await main(['잠금', '풀기']), 0);
      assert.equal(이름(), null);
    }
    assert.equal(await main(['잠금', '풀기']), 0, '없는 잠금을 풀어도 된다');
    assert.match(글.at(-1), /잡힌 잠금이 없다/);
    // 이름 없이 잡은 것도 이름 없이 푼다
    assert.equal(await main(['잠금', '잡기']), 0);
    assert.match(이름(), /^pid-\d+$/);
    assert.equal(await main(['잠금', '풀기']), 0);
    assert.equal(이름(), null);
  } finally { console.log = 원래; fs.rmSync(path.join(뿌리(), '회차.lock'), { force: true }); }
});

test('잠금 풀기 — 멈췄던 앞 회차가 깨어나도 다른 작업본에서 도는 다음 회차의 잠금은 지우지 않고, 못 지웠으면 풀었다고 하지 않는다(2026-12-15)', async () => {
  const { main, 잠금보기, 뿌리 } = await import('../tools/path자료/원문대조.mjs');
  const 파일 = path.join(뿌리(), '회차.lock'), 때 = (전 = 0) => new Date(Date.now() - 전).toISOString(), 적기 = (잠금) => { fs.mkdirSync(뿌리(), { recursive: true }); fs.writeFileSync(파일, JSON.stringify(잠금)); };
  const 원래 = { 글: console.log, 오류: console.error, 지우기: fs.rmSync, 읽기: fs.readFileSync }; const 글 = [];
  console.log = (m) => { 글.push(String(m)); }; console.error = console.log;
  try {
    for (const 이름 of ['1215-17', 'pid-4321']) {
      적기({ 이름, 때: 때(), 자리: 'd:/다른/작업본' });
      assert.equal(await main(['잠금', '풀기']), 0);
      assert.equal(잠금보기()?.이름, 이름, '내가 잡은 자리가 아니다');
      assert.match(글.at(-1), new RegExp(`그대로 둠 · ${이름}`));
      assert.equal(await main(['잠금', '풀기', '--이름', 이름]), 0, '이름을 대면 어디서든 푼다');
      assert.equal(잠금보기(), null);
    }
    // 잡기는 이 작업본의 자리를 적는다. 그 자리만 다른 작업본으로 바꾸면 이름 없이 풀리지 않는다(4차 교차 검수 GA5)
    assert.equal(await main(['잠금', '잡기', '--이름', '1215-17']), 0);
    const 적힌 = JSON.parse(fs.readFileSync(파일, 'utf8'));
    assert.equal(적힌.자리, 저장소.replaceAll('\\', '/').toLowerCase());
    fs.writeFileSync(파일, JSON.stringify({ ...적힌, 자리: 'd:/다른/작업본' }));
    assert.equal(await main(['잠금', '풀기']), 0);
    assert.equal(잠금보기()?.이름, '1215-17', '다른 작업본이 잡은 잠금이다');
    assert.equal(await main(['잠금', '풀기', '--이름', '1215-17']), 0);
    assert.equal(잠금보기(), null);
    // 자리를 적지 않던 도구가 잡은 회차 잠금은 이름만 본다
    적기({ 이름: '1215-17', 때: 때() });
    assert.equal(await main(['잠금', '풀기']), 0);
    assert.equal(fs.existsSync(파일), false);
    // 수명이 지난 잠금은 없는 것으로 읽는다. 그 순간 남이 새로 잡을 수 있으므로 풀기는 파일을 건드리지 않는다
    적기({ 이름: '1215-05', 때: 때(4 * 3600_000 + 1000) });
    for (const 덧 of [[], ['--이름', '1215-05']]) assert.equal(await main(['잠금', '풀기', ...덧]), 0);
    assert.equal(fs.existsSync(파일), true);
    // 다른 프로그램이 파일을 물고 있어 지우지 못한 때
    적기({ 이름: '겉 공개', 때: 때() });
    fs.rmSync = () => { throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' }); };
    assert.equal(await main(['잠금', '풀기', '--이름', '겉 공개']), 1);
    assert.match(글.at(-1), /지우지 못했다\(EBUSY/);
    fs.rmSync = () => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); };
    assert.equal(await main(['잠금', '풀기', '--이름', '겉 공개']), 0, '그사이 이미 지워졌으면 풀린 것이다');
    // 잠금 파일이 있는데 다른 프로그램이 물고 있어 읽지 못한 때: 없는 것으로 보고 풀렸다거나 잡았다고 하지 않는다(4차 교차 검수 GB11 · 카본 B4)
    fs.rmSync = 원래.지우기;
    적기({ 이름: '겉 공개', 때: 때() });
    fs.readFileSync = (p, ...r) => { if (String(p) === 파일) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' }); return 원래.읽기(p, ...r); };
    assert.throws(() => 잠금보기(), /잠금 파일을 읽지 못했다\(EPERM\)/);
    for (const 덧 of [['풀기'], ['풀기', '--이름', '겉 공개'], ['잡기', '--이름', '1215-17']]) {
      assert.equal(await main(['잠금', ...덧]), 1, 덧.join(' '));
      assert.match(글.at(-1), /잠금 파일을 읽지 못했다\(EPERM\)/);
    }
    fs.readFileSync = 원래.읽기;
    assert.equal(잠금보기()?.이름, '겉 공개', '잠금은 그대로 남는다');
  } finally { console.log = 원래.글; console.error = 원래.오류; fs.rmSync = 원래.지우기; fs.readFileSync = 원래.읽기; fs.rmSync(파일, { force: true }); }
});

test('잠금 잡기 — 이미 있으면 못 잡고, 수명이 지났거나 깨진 잠금은 치우고 잡으며, 둘이 한꺼번에 불러도 하나만 잡는다(2026-12-15)', async () => {
  const { execFile } = await import('node:child_process');
  const { main, 잠금보기, 낡은잠금치우기, 뿌리 } = await import('../tools/path자료/원문대조.mjs');
  const 파일 = path.join(뿌리(), '회차.lock'), 원래 = console.log; console.log = () => {};
  const 남은것 = () => fs.readdirSync(뿌리()).filter((x) => x.startsWith('회차.lock'));
  try {
    for (const 옛것 of ['', '{"이름":', JSON.stringify({ 이름: '1214-17', 때: new Date(Date.now() - 4 * 3600_000 - 1000).toISOString() })]) {
      fs.writeFileSync(파일, 옛것);
      assert.equal(잠금보기(), null);
      assert.equal(await main(['잠금', '잡기', '--이름', '1215-05']), 0, 옛것);
      assert.equal(잠금보기().이름, '1215-05');
      assert.deepEqual(남은것(), ['회차.lock'], '쓰던 파일을 남기지 않는다');
      assert.equal(await main(['잠금', '잡기', '--이름', '겉 공개']), 3);
      낡은잠금치우기(파일); // 낡은 줄 알고 치우러 들어왔는데 그사이 남이 새로 잡은 때
      assert.deepEqual([잠금보기().이름, 남은것()], ['1215-05', ['회차.lock']]);
      assert.equal(await main(['잠금', '풀기', '--이름', '1215-05']), 0);
    }
    // 프로세스 여섯이 한꺼번에 잡는다. 낡은 잠금을 함께 본 때도 하나만 잡고, 먼저 잡은 것을 늦은 쪽이 치우지 않는다
    const 도구 = path.resolve(import.meta.dirname, '../tools/path자료/원문대조.mjs'), 지난것 = JSON.stringify({ 이름: '1214-17', 때: new Date(Date.now() - 5 * 3600_000).toISOString() });
    for (const 앞것 of [null, 지난것]) {
      if (앞것) fs.writeFileSync(파일, 앞것);
      const 코드들 = await Promise.all(Array.from({ length: 6 }, (_, i) => new Promise((끝) => {
        execFile(process.execPath, [도구, '잠금', '잡기', '--이름', `겉 ${i}`], { env: process.env, windowsHide: true }, (e) => 끝(e ? e.code : 0));
      })));
      assert.deepEqual([...코드들].sort(), [0, 3, 3, 3, 3, 3]);
      assert.equal(잠금보기().이름, `겉 ${코드들.indexOf(0)}`);
      assert.deepEqual(남은것(), ['회차.lock']);
      fs.rmSync(파일);
    }
    // 다른 쪽이 낡은 잠금을 치우는 중이면 기다렸다가 물러난다. 치우다 꺼진 프로세스가 남긴 문이면(1분) 열고 잡는다
    const 문 = `${파일}.치우는중`;
    fs.writeFileSync(파일, 지난것); fs.mkdirSync(문);
    assert.equal(await main(['잠금', '잡기', '--이름', '겉 공개']), 3);
    assert.deepEqual(남은것(), ['회차.lock', '회차.lock.치우는중'], '남이 치우는 중인 것은 건드리지 않는다');
    const 전 = new Date(Date.now() - 61_000); fs.utimesSync(문, 전, 전);
    assert.equal(await main(['잠금', '잡기', '--이름', '겉 공개']), 0);
    assert.deepEqual([잠금보기().이름, 남은것()], ['겉 공개', ['회차.lock']]);
  } finally { console.log = 원래; fs.rmSync(파일, { force: true }); fs.rmSync(`${파일}.치우는중`, { recursive: true, force: true }); }
});

'use strict';
// 오리진 수집 연계(tools/오리진수집연계.js) 시험 — 임시 폴더에서만 쓰고 바깥 웹을 열지 않는다. 주소와 사례는 지어낸 값이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 연계 = require('../tools/오리진수집연계.js');
const 원천수집 = require('../tools/수집/오리진원천수집.js');
const { 스냅샷꼴, v2스냅샷꼴, 내용해시, 오리진스냅샷검사, 안전URL } = require('../tools/lib/오리진스냅샷.cjs');

const 도구 = path.resolve(__dirname, '../tools/오리진수집연계.js');
const 지금 = Date.UTC(2026, 11, 4, 3, 0);
const 칸16 = ['날짜', '부서', '수집', '제목', '출처', '대상', '칭찬', '불만', '지표', '시험', '수집카드', '유호님결정', '근거상태', '사전점수', '분해표', '수집순번'];

function 판(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-link-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 원천 = path.join(dir, '원천'), 문서뿌리 = path.join(dir, 'repo'), 수집함 = path.join(문서뿌리, 'docs', '오리진', '수집함'), 판폴더 = path.join(문서뿌리, 'docs', '오리진', '판');
  for (const d of [원천, 수집함, 판폴더]) fs.mkdirSync(d, { recursive: true });
  const 스냅샷 = (seq, items, suppressed = [], 날 = '2026-12-04', failed = [], schema = v2스냅샷꼴) => {
    const contentHash = 내용해시({ items, suppressed, failed, schema });
    const v = { schema, seq, exportedAt: new Date(지금 + seq).toISOString(), contentHash, items, suppressed, failed,
      counts: { totalCards: 9, items: items.length, adopted: 0, passed: 0, suppressed: suppressed.length, failedAdopted: 0, unclassified: 0, frozenDropped: 0 } };
    assert.equal(오리진스냅샷검사(v).까닭, null);
    fs.mkdirSync(path.join(원천, 날), { recursive: true });
    const f = path.join(원천, 날, `오리진-${String(seq).padStart(6, '0')}-${contentHash.slice(0, 12)}.json`);
    fs.writeFileSync(f, JSON.stringify(v));
    return f;
  };
  return {
    dir, 원천, 문서뿌리, 수집함, 판폴더, 스냅샷,
    새스냅샷: (seq, items, suppressed, 날, failed) => 스냅샷(seq, items, suppressed, 날, failed, 스냅샷꼴),
    돌림: (옵션 = {}) => 연계.동기화({ 원천, 수집함, 지금, 실행: true, ...옵션 }),
    글: (부서) => { try { return fs.readFileSync(path.join(수집함, `${부서}.jsonl`), 'utf8'); } catch { return ''; } },
    줄: (부서) => 판.줄(path.join(수집함, `${부서}.jsonl`)),
    쓰기: (이름, 글) => fs.writeFileSync(path.join(수집함, 이름), 글),
    장부: () => JSON.parse(fs.readFileSync(path.join(원천, '결정장부.json'), 'utf8')),
  };
}
판.줄 = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : []);

const 항목 = (n, 덧 = {}) => ({
  id: `benchmark:${n}`, title: `제품 ${n}`, url: `https://www.product${n}.kr/app?utm_source=x&v=1&si=abc#top`, officialUrl: null, organizer: null, summary: '요약', whyUs: '작게 시험한다',
  dept: 'ACADEMY', depts: ['ACADEMY'], screenStatus: 'pass', 유호님결정: null, decidedAt: null, 근거상태: '확인됨', 수치확인됨: true, preScore: 70,
  점수항목: { 근거: 25, 수치: 20, 분해표: 15, 결정: 0, 우선: 10 }, firstSeenDate: '2026-12-01', lastSeenDate: '2026-12-03',
  teardown: { 대상부서: ['ACADEMY'], 핵심흐름: [{ 값: '열기 → 풀기', 확인: null }], 첫가치체감: [{ 값: '1분 안 첫 정답', 확인: null }], 전환장치: [], 검증수치: [{ 값: '유지율 40%', 확인: '확인됨' }, { 값: '평점 4.8', 확인: '열리지 않음' }], 한계주의: [{ 값: '강제 로그인', 확인: null }], 형식: [], 잘된까닭: [] },
  ...덧,
});
const 출처값 = (값, 출처, 확인 = '확인됨') => ({ 값, 확인, 출처: 안전URL(출처) });
const 출처항목 = (n, 분해표 = {}, 덧 = {}) => {
  const x = 항목(n, 덧);
  const 출처 = x.officialUrl || x.url;
  return { ...x, teardown: {
    ...x.teardown, 핵심흐름: [출처값('열기 → 풀기', 출처, null)], 첫가치체감: [출처값('1분 안 첫 정답', 출처)],
    검증수치: [출처값('유지율 40%', 출처)], 한계주의: [출처값('강제 로그인', 출처, null)], ...분해표,
  } };
};
const 기각 = (n, 때 = '2026-12-03T00:00:00.000Z', 덧 = {}) => ({ id: `benchmark:${n}`, url: `https://product${n}.kr/app?v=1`, officialUrl: null, decidedAt: 때, ...덧 });
const 채택 = (n, 때 = '2026-12-02T00:00:00.000Z', 덧 = {}) => 항목(n, { 유호님결정: '써 볼 것', decidedAt: 때, ...덧 });

test('결정 장부: 채택 → 기각 뒤 새 기각 600건에 밀려나도 「안 씀」이 풀리지 않고, 새로 고르신 결정만 앞 결정을 바꾼다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [채택(1)]);
  await p.돌림();
  assert.equal(p.줄('ACADEMY')[0].유호님결정, '써 볼 것');
  const 둘째 = p.스냅샷(2, [항목(9)], [기각(1)]);
  const r = await p.돌림();
  assert.deepEqual(r.갱신.map((x) => [x.앞, x.결정]), [['써 볼 것', '안 씀']]);
  const 앞칸 = p.줄('ACADEMY')[0];
  assert.equal(앞칸.유호님결정, '안 씀');
  assert.deepEqual(Object.keys(앞칸), 칸16, '다른 칸은 그대로다');
  // 1번은 기각 목록에서 밀려났고, 판정만 통과한 같은 카드와 같은 주소의 다른 카드가 다시 들어온다
  p.스냅샷(3, [항목(1), 항목(700, { url: 'https://m.product1.kr/app/?v=1&fbclid=z' })], Array.from({ length: 600 }, (_, i) => 기각(i + 1000)));
  for (let i = 0; i < 2; i += 1) {
    const 다시 = await p.돌림();
    assert.deepEqual([다시.유입.length, 다시.제외['안 씀']], [0, 2]);
  }
  assert.equal(p.줄('ACADEMY')[0].유호님결정, '안 씀');
  assert.equal(p.장부().ids['benchmark:1'].status, '안 씀');
  // 옛 스냅샷 파일을 잃어도 장부가 지킨다
  for (const f of [둘째]) fs.rmSync(f);
  assert.equal((await p.돌림()).유입.length, 0);
  // 유호님이 다시 고르시면 풀린다
  p.스냅샷(4, [채택(1, '2026-12-04T00:00:00.000Z')]);
  await p.돌림();
  assert.deepEqual([p.줄('ACADEMY')[0].유호님결정, p.장부().ids['benchmark:1'].status], ['써 볼 것', '써 볼 것']);
  fs.writeFileSync(path.join(p.원천, '결정장부.json'), '{"version":1,"ids":{}');
  await assert.rejects(p.돌림(), /결정 장부가 깨져/);
});

test('장부와 줄: 사람이 넣은 줄도 주소가 「안 씀」이면 그 칸과 순번만 더하고, 깨진 줄과 CRLF는 그대로 둔다', async (t) => {
  const p = 판(t);
  const 옛 = JSON.stringify({ 날짜: '2026-12-01', 부서: 'ACADEMY', 수집: 'gpt', 제목: '옛', 출처: 'https://product5.kr/app?v=1', 대상: '', 칭찬: '', 불만: '', 지표: '', 시험: '' });
  const 남 = JSON.stringify({ 제목: '남', 출처: 'https://other.kr/1' });
  p.쓰기('ACADEMY.jsonl', [옛, '{깨진 줄', 남].join('\r\n') + '\r\n');
  p.스냅샷(1, [], [기각(5)]);
  await p.돌림();
  const 줄들 = p.글('ACADEMY').split('\r\n');
  assert.deepEqual([줄들[0], 줄들[1], 줄들[2], 줄들[3]], [JSON.stringify({ ...JSON.parse(옛), 유호님결정: '안 씀', 수집순번: 1 }), '{깨진 줄', 남, '']);
});

test('미리 보기는 아무것도 쓰지 않고, --실행은 16칸 줄을 쓰며, 다시 돌려도 늘지 않는다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [항목(1), 항목(2, { preScore: 54 }), 항목(3, { 근거상태: '미확인' }), 항목(4, { dept: null, depts: [] }), 채택(5, undefined, { 근거상태: '미확인', preScore: 35, dept: 'LIFE', depts: ['LIFE', 'ACADEMY'] }), 항목(6, { url: null })]);
  const 앞 = fs.readdirSync(p.dir, { recursive: true }).sort();
  const 본 = await p.돌림({ 실행: false });
  assert.deepEqual(fs.readdirSync(p.dir, { recursive: true }).sort(), 앞, '잠금도 만들지 않는다');
  const r = await p.돌림();
  assert.deepEqual(r.유입, 본.유입);
  assert.deepEqual(r.제외, { '점수 모자람': 1, '근거 미확인': 1, '부서 모름': 1, '공개할 주소 없음': 1 });
  const [줄] = p.줄('ACADEMY');
  assert.deepEqual(Object.keys(줄), 칸16);
  assert.equal(줄.출처, 'https://www.product1.kr/app?v=1', '추적 매개변수와 # 뒤를 뗀다');
  assert.deepEqual([줄.날짜, 줄.수집카드, 줄.유호님결정, 줄.근거상태, 줄.사전점수], ['2026-12-03', 'benchmark:1', null, '확인됨', 70]);
  assert.equal(줄.지표, '유지율 40% (인용 확인) / 평점 4.8 (열리지 않음)');
  assert.deepEqual([p.줄('LIFE').length, p.줄('LIFE')[0].유호님결정], [1, '써 볼 것']);
  const 글 = p.글('ACADEMY');
  assert.equal((await p.돌림()).유입.length, 0);
  assert.equal(p.글('ACADEMY'), 글);
  assert.deepEqual(fs.readdirSync(p.수집함).sort(), ['ACADEMY.jsonl', 'LIFE.jsonl', '기각색인.json'], '잠금과 임시 파일이 남지 않는다');
});

test('잠금: 다른 쪽이 부서 하나라도 잡고 있으면 아무것도 쓰지 않고, 동시에 둘이 돌아도 줄이 겹치지 않는다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [항목(1)]);
  const 잠금 = path.join(p.수집함, 'SHIFT.jsonl.lock');
  fs.writeFileSync(잠금, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  await assert.rejects(p.돌림({ 기다림ms: 0 }), (e) => e.코드 === 1 && /SHIFT/.test(e.message));
  assert.deepEqual(fs.readdirSync(p.수집함), ['SHIFT.jsonl.lock']);
  assert.deepEqual(fs.readdirSync(p.원천), ['2026-12-04']);
  fs.rmSync(잠금);
  const { spawn } = require('node:child_process');
  const 하나 = () => new Promise((끝) => { const c = spawn(process.execPath, [도구, '동기화', '--실행', '--원천', p.원천, '--수집함', p.수집함, '--json'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; c.stderr.on('data', (d) => { err += d; }); c.stdout.resume(); c.on('close', (code) => 끝([code, err])); });
  const 끝들 = await Promise.all([하나(), 하나(), 하나()]);
  for (const [code, err] of 끝들) assert.equal(code, 0, err);
  assert.equal(p.줄('ACADEMY').length, 1);
});

test('공개 저장소: 메일 · 전화 · 로컬 경로 · 열쇠 꼴을 가리고, quote · note 칸이 없고, 개인정보나 열쇠가 든 주소는 들이지 않는다', async (t) => {
  const p = 판(t);
  const 더러움 = '문의 hong@example.com 010-1234-5678 +82 10-9876-5432 파일 C:/Users/someone/a.txt D:\\비밀\\b /home/me/x ghp_abcdefghijklmnopqrstuvwxyz0123 참고 https://blog.kr/a?utm_source=q&id=3';
  const t1 = 항목(1).teardown;
  p.스냅샷(1, [
    항목(1, { title: `좋은 앱 ${더러움}`.slice(0, 200), whyUs: 더러움.slice(0, 200), summary: 더러움, teardown: { ...t1, 검증수치: [{ 값: 더러움, 확인: '확인됨' }], 한계주의: [{ 값: 더러움, 확인: null }] } }),
    ...['https://x.kr/?email=a@b.kr', 'https://x.kr/u/hong%40example.com', 'https://x.kr/?access_token=abc', 'http://localhost/a', 'http://10.0.0.1/a', 'https://x.kr/call/010-1234-5678'].map((url, i) => 항목(20 + i, { url })),
  ]);
  const r = await p.돌림();
  assert.deepEqual([r.유입.length, r.제외['공개할 주소 없음']], [1, 6]);
  const 글 = p.글('ACADEMY');
  for (const 식 of [/hong@/, /1234-5678/, /9876/, /Users/, /someone/, /비밀/, /\/home\/me/, /ghp_/, /utm_/, /quote/, /note/]) assert.doesNotMatch(글, 식);
  assert.match(글, /https:\/\/blog\.kr\/a\?id=3/);
});

test('원천 수집과 맞물림: 브리지가 쓴 줄을 「이미 모은 출처」로 알아보고, 브리지가 닫은 요청은 초점에서 빠진다', async (t) => {
  const p = 판(t);
  p.쓰기('ACADEMY.jsonl', JSON.stringify({ 날짜: '2026-12-02', 부서: 'ACADEMY', 제목: '옛', 출처: 'https://old.kr/1' }) + '\n');
  p.쓰기('요청.md', '# 수집 요청\r\n\r\n## ACADEMY\r\n\r\n- [ ] 짧은 퀴즈의 유지율과 첫 정답 장치 <!-- 카드:261204-ACADEMY-a -->\r\n- [ ] 발음 녹음 앱의 별점 <!-- 카드:261204-ACADEMY-b -->\r\n\r\n## SHIFT\r\n\r\n- [ ] 유지율과 정답 <!-- 카드:261204-SHIFT-c -->\r\n');
  const 요청 = (cardId, 부서, 질문, 덧 = {}) => ({ cardId, reasonKey: 'evidence-shortage', 부서, 질문, status: 'open', ...덧 });
  p.쓰기('맞춤요청.json', JSON.stringify({ version: 1, requests: [
    요청('261204-ACADEMY-a', 'ACADEMY', '짧은 퀴즈의 유지율과 첫 정답 장치', { 핵심어: ['유지율', '정답'] }),
    요청('261204-ACADEMY-b', 'ACADEMY', '발음 녹음 앱의 별점'), 요청('261204-SHIFT-c', 'SHIFT', '유지율과 정답', { 핵심어: ['유지율', '정답'] }),
  ] }));
  p.스냅샷(1, [항목(1), 항목(2)]);
  const 보기 = await p.돌림({ 실행: false });
  assert.equal(보기.마감.length, 1);
  assert.match(fs.readFileSync(path.join(p.수집함, '맞춤요청.json'), 'utf8'), /"open".*"open".*"open"/s, '미리 보기는 큐를 바꾸지 않는다');
  await p.돌림();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p.수집함, '맞춤요청.json'), 'utf8')).requests.map((q) => [q.status, q.answeredBy ?? null]), [['answered', 'benchmark:2'], ['open', null], ['open', null]]);
  const md = fs.readFileSync(path.join(p.수집함, '요청.md'), 'utf8');
  assert.match(md, /- \[x\] 짧은 퀴즈의 유지율과 첫 정답 장치 <!-- 카드:261204-ACADEMY-a -->\r\n- \[ \] 발음/);
  assert.equal(원천수집.요청초점(md, 'ACADEMY').length, 1);
  assert.match(원천수집.요청초점(md, 'ACADEMY')[0], /발음 녹음/);
  assert.equal(원천수집.요청초점(md, 'SHIFT').length, 1, '다른 부서 요청은 닫지 않는다');

  const 모은 = 원천수집.모은출처({ 문서뿌리: p.문서뿌리, 저장뿌리: path.join(p.dir, '없음'), 부서: 'ACADEMY', 날짜: '2026-12-04' });
  assert.equal(모은.열쇠들.size, 3);
  assert.ok(모은.최근.includes('https://www.product1.kr/app?v=1'));
  const { 남은, 뺌 } = 원천수집.거르기([{ 출처: 'https://product1.kr/app/?v=1&utm_medium=z' }, { 출처: 'https://new.kr/a' }], 모은.열쇠들);
  assert.deepEqual([남은.length, 뺌.이미모음], [1, 1]);
  assert.deepEqual(원천수집.요청초점('## ACADEMY\n- [ ] 물음 <!-- 카드:a --> <!-- 둘 -->\n- [ ] <!-- 카드:b -->\n- [ ] 가운데 <!-- x --> 글\n', 'ACADEMY'), ['물음', '가운데 <!-- x --> 글'], '줄 끝 주석은 프롬프트에 들지 않는다');
});

test('맞춤 요청: 흔한 말로는 닫지 않고 수집 카드 표시로는 닫으며, 근거가 확인되지 않은 카드로는 닫지 않는다', () => {
  const q = (질문, 덧 = {}) => ({ 부서: 'ACADEMY', 질문, status: 'open', ...덧 });
  assert.equal(연계.요청맞나(q('사용자 숫자가 있는 제품 사례'), 항목(1)), false);
  assert.equal(연계.요청맞나(q('유지율이 공개된 것'), 항목(1)), false, '하나만 맞으면 모자란다');
  assert.equal(연계.요청맞나(q('유지율이 공개된 정답 퀴즈'), 항목(1)), true);
  assert.equal(연계.요청맞나(q('무엇이든 수집카드:benchmark:1'), 항목(1)), true);
  assert.equal(연계.요청맞나(q('무엇이든', { 부서: 'LIFE', 수집카드: 'benchmark:1' }), 항목(1)), false);
});

test('불량 스냅샷은 쓰지 않고 알리며, 남은 것 가운데 가장 큰 순번을 쓴다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [항목(1)], [], '2026-12-03');
  const f = p.스냅샷(2, [항목(2)]);
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('제품 2', '바꾼 글'));
  fs.writeFileSync(path.join(p.원천, '2026-12-04', '오리진-x.json'), '{}');
  fs.writeFileSync(path.join(p.원천, '2026-12-04', '오리진-000009-aaaaaaaaaaaa.md'), '요약');
  const r = await p.돌림();
  assert.equal(r.스냅샷.최신순번, 1);
  assert.deepEqual(r.스냅샷.불량.map((x) => x.까닭).sort(), ['HASH_MISMATCH', 'NAME']);
  assert.deepEqual(p.줄('ACADEMY').map((x) => x.수집카드), ['benchmark:1']);
  const 빈 = 판(t);
  assert.equal((await 빈.돌림()).유입.length, 0);
  assert.equal(fs.existsSync(path.join(빈.원천, '결정장부.json')), false);
});

test('요약: 구현가능과 조사필요를 나누고, 판에 인용한 출처와 「안 씀」은 빼며, 상위 수와 부서를 지킨다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [항목(1), 채택(2, undefined, { 근거상태: '미확인', preScore: 40 }), 항목(3, { 근거상태: '미확인' }), 항목(4), 항목(5), 항목(8, { dept: 'LIFE', depts: ['LIFE'] })], [기각(6)]);
  fs.writeFileSync(path.join(p.판폴더, '261204-ACADEMY-a.md'), '- 근거: [보기](https://www.product4.kr/app?v=1&utm_source=z), 수집카드:benchmark:5\n');
  const 옛 = (n, 덧 = {}) => JSON.stringify({ 날짜: '2026-12-01', 부서: 'ACADEMY', 제목: `옛 ${n}`, 출처: `https://product${n}.kr/app?v=1`, 지표: '', ...덧 });
  p.쓰기('ACADEMY.jsonl', [옛(6), 옛(7), 옛(9, { 지표: '평점 4.8 (2026-12-03 주소에서 확인)' }), 옛(1), 옛(10, { 유호님결정: '안 씀' }), 옛(11, { 근거상태: '실패' })].join('\n') + '\n');
  const 옵션 = { 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 };
  const r = await 연계.요약({ ...옵션, 부서: 'ACADEMY' });
  assert.deepEqual(r.구현가능.map((x) => x.제목), ['제품 2', '제품 1', '옛 9']);
  assert.deepEqual(r.조사필요.map((x) => x.제목), ['제품 3', '옛 7']);
  assert.deepEqual(r.제외, { '안 씀': 2, '판에 인용됨': 2, '근거 실패': 1 });
  const 하나 = await 연계.요약({ ...옵션, 상위: 1 });
  assert.deepEqual([하나.구현가능.length, 하나.전체.구현가능], [1, 4]);
  assert.deepEqual(fs.readdirSync(p.원천), ['2026-12-04'], '요약은 쓰지 않는다');
});

test('명령줄: 모르는 인자 · 빠진 값 · 틀린 점수 · 모르는 부서는 종료 2, 기본은 미리 보기', (t) => {
  for (const 인자 of [[], ['모름'], ['동기화', '--모름'], ['동기화', '--원천'], ['동기화', '--최소점수', '101'], ['요약', '--부서', 'ALL'], ['요약', '--실행'], ['동기화', '--실행', '--실행']]) assert.throws(() => 연계.인자읽기(인자), (e) => e.코드 === 2, 인자.join(' '));
  assert.deepEqual(연계.인자읽기(['동기화', '--최소점수', '60', '--json']), { 명령: '동기화', 옵션: { 최소점수: 60, json: true } });
  const p = 판(t);
  p.스냅샷(1, [항목(1)]);
  const 부름 = (...a) => spawnSync(process.execPath, [도구, ...a, '--원천', p.원천, '--수집함', p.수집함], { encoding: 'utf8', windowsHide: true });
  assert.match(부름('동기화').stdout, /미리 보기.*들임 1/);
  assert.equal(p.글('ACADEMY'), '');
  assert.equal(JSON.parse(부름('동기화', '--실행', '--json').stdout).유입.length, 1);
  assert.equal(JSON.parse(부름('요약', '--판', p.판폴더, '--json').stdout).구현가능.length, 1);
  assert.equal(부름('동기화', '--모름').status, 2);
});

const 요청꼴 = (덧 = {}) => ({ cardId: '261204-ACADEMY-a', reasonKey: 'evidence-shortage', 부서: 'ACADEMY', 질문: '짧은 퀴즈', 핵심어: ['유지율', '정답'], status: 'open', ...덧 });
const 큐놓기 = (p, ...requests) => { p.쓰기('맞춤요청.json', JSON.stringify({ version: 1, requests })); p.쓰기('요청.md', `# 수집 요청\n\n## ACADEMY\n\n${requests.map((q) => `- [ ] ${q.질문} <!-- 카드:${q.cardId} -->`).join('\n')}\n`); };
const 큐상태 = (p) => JSON.parse(fs.readFileSync(path.join(p.수집함, '맞춤요청.json'), 'utf8')).requests.map((q) => q.status);

test('실패 상태: failed를 장부와 수집함 줄에 적고, 다시 들이지 않으며, 확인됨으로 돌아오면 되살린다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [항목(1), 항목(2)]);
  await p.돌림();
  p.스냅샷(2, [항목(2)], [], '2026-12-04', [{ id: 'benchmark:1', url: null, officialUrl: null, checkedAt: '2026-12-04T00:00:00.000Z' }]);
  const r = await p.돌림();
  assert.deepEqual(r.근거갱신, [{ 부서: 'ACADEMY', 수집카드: 'benchmark:1', 앞: '확인됨', 근거상태: '실패' }]);
  assert.deepEqual(p.줄('ACADEMY').map((x) => x.근거상태), ['실패', '확인됨']);
  assert.equal(p.장부().evidence['benchmark:1'].근거상태, '실패');
  const 요약 = await 연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 });
  assert.deepEqual([요약.구현가능.map((x) => x.수집카드), 요약.제외['근거 실패']], [['benchmark:2'], 1]);
  p.스냅샷(3, [항목(1, { 근거상태: '미확인' }), 항목(2)]);
  await p.돌림();
  assert.equal(p.줄('ACADEMY')[0].근거상태, '실패', '미확인으로는 되살아나지 않는다');
  p.스냅샷(4, [항목(1), 항목(2)]);
  assert.equal((await p.돌림()).근거갱신[0].근거상태, '확인됨');
  assert.deepEqual([p.줄('ACADEMY')[0].근거상태, p.장부().evidence['benchmark:1'].근거상태], ['확인됨', '확인됨']);
  assert.equal((await p.돌림()).근거갱신.length, 0);
});

test('기각 정밀화: 카드 id와 게시물 url에만 번지고, 홈페이지로는 번지지 않으며, 명시한 「써 볼 것」이 주소의 「안 씀」보다 앞선다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [
    항목(2, { url: 'https://corp.kr/feature-b', officialUrl: 'https://corp.kr/' }), // 같은 회사의 다른 기능
    항목(3, { url: 'https://shop.kr/' }), // 첫 쪽만 같은 카드
    항목(4, { url: 'https://post.kr/a/1' }), // 버린 게시물과 같은 주소
    채택(5, '2026-12-01T00:00:00.000Z', { url: 'https://post.kr/a/1?utm_source=z', dept: 'LIFE', depts: ['LIFE'] }),
  ], [기각(91, undefined, { url: 'https://corp.kr/feature-a', officialUrl: 'https://corp.kr/' }), 기각(92, undefined, { url: 'https://shop.kr/' }), 기각(93, undefined, { url: 'https://post.kr/a/1' })]);
  const r = await p.돌림();
  assert.deepEqual(r.유입.map((x) => x.수집카드), ['benchmark:2', 'benchmark:3', 'benchmark:5']);
  assert.equal(r.제외['안 씀'], 1);
  assert.deepEqual(Object.keys(p.장부().urls), ['corp.kr/feature-a', 'post.kr/a/1']);
});

test('기각색인: 카드 id와 주소의 sha256만 담고, 있던 것을 지우지 않으며, 다시 고르신 것만 빼고, 깨졌으면 멈춘다', async (t) => {
  const p = 판(t);
  const 색인파일 = path.join(p.수집함, '기각색인.json'), 읽기 = () => JSON.parse(fs.readFileSync(색인파일, 'utf8'));
  const 옛해시 = 'a'.repeat(64);
  p.쓰기('기각색인.json', JSON.stringify({ version: 1, ids: ['benchmark:old'], urlSha256: [옛해시] }));
  p.스냅샷(1, [], [기각(1)]);
  await p.돌림({ 실행: false });
  assert.deepEqual(읽기().ids, ['benchmark:old'], '미리 보기는 쓰지 않는다');
  await p.돌림();
  const 해시 = require('node:crypto').createHash('sha256').update(원천수집.주소열쇠('https://product1.kr/app?v=1')).digest('hex');
  assert.deepEqual(읽기(), { version: 1, seq: 1, ids: ['benchmark:1', 'benchmark:old'], urlSha256: [옛해시, 해시].sort(), idSeq: { 'benchmark:1': 1 }, urlSeq: { [해시]: 1 } });
  assert.doesNotMatch(fs.readFileSync(색인파일, 'utf8'), /http|product1|decidedAt/);
  p.스냅샷(2, [채택(1, '2026-12-04T00:00:00.000Z')]);
  await p.돌림();
  assert.deepEqual(읽기(), { version: 1, seq: 2, ids: ['benchmark:old'], urlSha256: [옛해시], idSeq: { 'benchmark:1': 2 }, urlSeq: { [해시]: 2 } }, '푼 자리는 순번을 남긴다');
  fs.writeFileSync(색인파일, '{깨짐');
  await assert.rejects(p.돌림(), /기각색인이 깨져/);
});

test('같은 순번: 내용이 같으면 하나로 보고, 다르면 SEQ_CONFLICT로 멈춰 아무것도 쓰지 않는다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [항목(1)], [], '2026-12-03');
  p.스냅샷(1, [항목(1)], [], '2026-12-04');
  assert.equal(연계.스냅샷읽기(p.원천).정상.length, 1);
  p.스냅샷(1, [항목(2)]);
  await assert.rejects(p.돌림(), (e) => e.코드 === 2 && /SEQ_CONFLICT/.test(e.message));
  assert.deepEqual([fs.existsSync(path.join(p.원천, '결정장부.json')), fs.readdirSync(p.수집함).length], [false, 0]);
  await assert.rejects(연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 }), /SEQ_CONFLICT/);
});

test('순번역전: 최근 날짜의 순번이 전보다 작으면 알리고, 장부의 lastSeq는 내려가지 않는다', async (t) => {
  const p = 판(t);
  const 앞 = p.스냅샷(9, [항목(1)], [], '2026-12-03');
  assert.deepEqual((await p.돌림()).알림, []);
  fs.rmSync(앞);
  p.스냅샷(2, [항목(2)]);
  assert.match((await p.돌림()).알림[0], /^순번역전: .*순번 2이 전에 본 순번 9/);
  assert.equal(p.장부().lastSeq, 9);
  const 명령 = spawnSync(process.execPath, [도구, '동기화', '--원천', p.원천, '--수집함', p.수집함], { encoding: 'utf8', windowsHide: true });
  assert.match(명령.stdout, /순번역전/);
});

test('공개 주소: 여러 겹으로 감춘 메일 · 전화 · 비밀값 · 로컬 경로도 막고, 동기화 · 요약이 같은 함수를 쓴다', async (t) => {
  const { 안전한공개주소 } = require('../tools/lib/오리진스냅샷.cjs');
  for (const u of ['https://x.kr/u/hong%40example.com', 'https://x.kr/u/hong%2540example.com', 'https://x.kr/%68ong%2540example.com', 'https://x.kr/?q=010%2D1234%2D5678', 'https://x.kr/?q=%2Faccess%3Faccess_token%3Dabc',
    'https://x.kr/?r=https%253A%252F%252Fy.kr%252F%253Ftoken%253Dabc', 'https://x.kr/?f=C%3A%2FUsers%2Fme', 'https://x.kr/ghp_abcdefghijklmnopqrstuvwxyz0123', 'https://x.kr/%E0%A4%A/hong%40example.com', 'https://a:b@x.kr/', 'http://10.0.0.1/', 'javascript:1', null]) assert.equal(안전한공개주소(u), '', String(u));
  assert.equal(안전한공개주소('https://x.kr/한국어?utm_source=a&id=3#z'), 'https://x.kr/%ED%95%9C%EA%B5%AD%EC%96%B4?id=3');
  const p = 판(t);
  const 숨김 = 'https://x.kr/u/hong%2540example.com';
  p.스냅샷(1, [항목(1, { url: 숨김 })]);
  assert.equal((await p.돌림()).제외['공개할 주소 없음'], 1);
  p.쓰기('ACADEMY.jsonl', JSON.stringify({ 제목: '옛', 출처: 숨김, 지표: '평점 (2026-12-03 확인)' }) + '\n');
  assert.doesNotMatch(JSON.stringify(await 연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 })), /hong/);
});

test('원문 인용: 인용이 붙은 카드가 바로 와도 줄의 제목 · 칭찬 · 시험 · 분해표에 옮기지 않는다', async () => {
  const 인용 = 'the exact customer quote that must stay on the server';
  const 가리개들 = await 연계.가리개();
  const t = 항목(1).teardown;
  const 줄 = 연계.줄만들기(항목(1, { title: `앱 ${인용}`, whyUs: `해 보기 "${인용}"`, summary: 인용, facts: [{ name: '효과', value: '1', quote: 인용 }],
    teardown: { ...t, 첫가치체감: [{ 값: 인용, 확인: null }], 잘된까닭: [{ 값: `까닭 ${인용}`, 확인: null }], 검증수치: [{ 값: `40% ${인용}`, 확인: '확인됨' }], 한계주의: [{ 값: 인용, 확인: null }] } }), null, 가리개들, '2026-12-04');
  assert.doesNotMatch(JSON.stringify(줄), /exact customer/);
  assert.deepEqual([줄.제목, 줄.시험, 줄.칭찬, 줄.지표], ['앱', '해 보기', '까닭', '40% (인용 확인)']);
  assert.equal(가리개들.글('우리말 요약 “따옴표로 묶어 길게 옮긴 남의 말” 끝'), '우리말 요약 끝');
});

test('요청 마감 복구: 수집함만 쓰고 멈췄어도 다음 실행에서 닫고, 하나로는 닫지 않으며, 명시한 수집 카드는 하나로 닫는다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [항목(1), 항목(2)]);
  await p.돌림(); // 요청보다 먼저 수집함에 들어갔다(저장 뒤 멈춘 회차와 같은 모습)
  큐놓기(p, 요청꼴());
  const r = await p.돌림();
  assert.deepEqual([r.유입.length, r.마감.length, 큐상태(p)], [0, 1, ['answered']]);
  assert.match(fs.readFileSync(path.join(p.수집함, '요청.md'), 'utf8'), /- \[x\] 짧은 퀴즈 <!-- 카드:261204-ACADEMY-a -->/);
  const 하나 = 판(t);
  하나.스냅샷(1, [항목(1), 항목(2, { 근거상태: '미확인' })]);
  큐놓기(하나, 요청꼴(), 요청꼴({ 질문: '콕 집은 것', cardId: '261204-ACADEMY-b', 수집카드: 'benchmark:1' }), 요청꼴({ 질문: '확인 안 된 것', cardId: '261204-ACADEMY-c', 수집카드: 'benchmark:2' }));
  await 하나.돌림();
  assert.deepEqual(큐상태(하나), ['open', 'answered', 'open']);
});

test('요청 마감: 장이 판에 있으면 낱말이 맞아도 관문의 그 사유가 풀렸을 때만 닫는다', async (t) => {
  const p = 판(t);
  p.스냅샷(1, [항목(1), 항목(2)]);
  큐놓기(p, 요청꼴());
  const 장 = (근거) => fs.writeFileSync(path.join(p.판폴더, '261204-ACADEMY-a.md'), `# 장\n\n- 상태: 설계중\n- 부서: ACADEMY\n- 만든날: 2026-12-04\n\n## 근거\n\n${근거}\n\n## 기록\n\n- 2026-12-04 09:00 기획: 설계중 — 새로\n`);
  장('- 없음');
  assert.equal((await p.돌림()).마감.length, 0);
  장('- https://www.product1.kr/app?v=1\n- https://www.product2.kr/app?v=1');
  const r = await p.돌림();
  assert.deepEqual([r.마감.length, 큐상태(p)], [1, ['answered']]);
});

test('요청 경로와 잠금: 한쪽만 바꾸거나 같은 파일이면 거절하고, 요청.md 잠금도 잡으며, 사람이 닫은 줄을 큐에 옮긴다', async (t) => {
  const p = 판(t);
  const 큐 = path.join(p.수집함, '맞춤요청.json'), 요청 = path.join(p.수집함, '요청.md');
  for (const 옵 of [{ 큐 }, { 요청 }, { 큐, 요청: 큐 }]) await assert.rejects(p.돌림(옵), (e) => e.코드 === 2);
  assert.equal(spawnSync(process.execPath, [도구, '동기화', '--원천', p.원천, '--수집함', p.수집함, '--큐', 큐], { encoding: 'utf8', windowsHide: true }).status, 2);
  큐놓기(p, 요청꼴());
  fs.writeFileSync(요청, fs.readFileSync(요청, 'utf8').replace('[ ]', '[x]'));
  fs.writeFileSync(`${요청}.lock`, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  await assert.rejects(p.돌림({ 기다림ms: 0 }), (e) => e.코드 === 1 && /요청\.md/.test(e.message));
  fs.rmSync(`${요청}.lock`);
  await p.돌림();
  const [q] = JSON.parse(fs.readFileSync(큐, 'utf8')).requests;
  assert.deepEqual([q.status, q.answeredBy], ['answered', 'manual']);
});

test('뒤처진 PC: 옛 스냅샷의 「써 볼 것」은 색인의 새 기각을 풀지 못하고, 새 순번의 결정만 풀며, 푼 것을 옛 「안 씀」이 되막지 못한다', async (t) => {
  const p = 판(t), 다른 = 판(t);
  const 색인파일 = path.join(p.수집함, '기각색인.json'), 읽기 = () => JSON.parse(fs.readFileSync(색인파일, 'utf8'));
  // 앞선 PC가 순번 5에서 기각을 올렸다
  다른.스냅샷(5, [], [기각(1)]);
  await 다른.돌림();
  const 앞선 = fs.readFileSync(path.join(다른.수집함, '기각색인.json'), 'utf8');
  p.쓰기('기각색인.json', 앞선);
  p.쓰기('ACADEMY.jsonl', JSON.stringify({ 부서: 'ACADEMY', 출처: 'https://www.product1.kr/app?v=1', 수집카드: 'benchmark:1', 유호님결정: '안 씀', 근거상태: '확인됨', 지표: '앞선 값' }) + '\n');
  p.스냅샷(3, [채택(1, '2026-12-05T00:00:00.000Z'), 채택(2)]);
  const r = await p.돌림();
  assert.deepEqual([r.유입.length, r.갱신.length, r.줄갱신.length], [0, 0, 0], '뒤처진 PC는 새 줄도 들이지 않는다');
  assert.deepEqual(읽기(), JSON.parse(앞선), '뒤처진 PC는 색인을 바꾸지 않는다');
  assert.deepEqual([p.줄('ACADEMY')[0].유호님결정, p.줄('ACADEMY')[0].지표], ['안 씀', '앞선 값']);
  const 옵션 = { 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 };
  const 보임 = (x) => [...x.구현가능, ...x.조사필요].map((y) => y.수집카드);
  assert.ok(!보임(await 연계.요약(옵션)).includes('benchmark:1'));
  assert.ok(!보임(require('../tools/lib/오리진RSI.js').후보사전채점({ ...옵션, 자산: p.dir })).includes('benchmark:1'));
  // 같은 순번이면 「안 씀」이다
  p.스냅샷(5, [], [기각(1)]);
  p.스냅샷(6, [채택(1, '2026-12-06T00:00:00.000Z')]);
  await p.돌림();
  assert.deepEqual([읽기().ids, 읽기().idSeq['benchmark:1'], 읽기().seq, p.줄('ACADEMY')[0].유호님결정], [[], 6, 6, '써 볼 것']);
  // 순번 5까지만 본 PC가 푼 자리를 다시 막지 못한다
  for (const n of ['기각색인.json', 'ACADEMY.jsonl']) fs.copyFileSync(path.join(p.수집함, n), path.join(다른.수집함, n));
  await 다른.돌림();
  assert.deepEqual([JSON.parse(fs.readFileSync(path.join(다른.수집함, '기각색인.json'), 'utf8')).ids, 다른.줄('ACADEMY')[0].유호님결정], [[], '써 볼 것']);
});

test('색인합치기: 높은 순번이 먼저고 같으면 「안 씀」이며, 순번 칸이 없는 옛 색인은 새 결정으로 풀린다', () => {
  const 장부 = (seq, status = '써 볼 것') => ({ version: 1, lastSeq: seq, ids: { a: { status, decidedAt: null, seq } }, urls: {}, evidence: {} });
  const 색인 = (덧) => ({ version: 1, seq: 4, ids: ['a'], urlSha256: [], idSeq: { a: 4 }, urlSeq: {}, ...덧 });
  const 답 = (l, i) => 연계.결정찾기(연계.색인합치기(l, i), 'a', []);
  assert.deepEqual([3, 4, 5].map((n) => 답(장부(n), 색인())), ['안 씀', '안 씀', '써 볼 것']);
  assert.equal(답(장부(3), 색인({ idSeq: { a: 2 } })), '안 씀', '색인 전체 순번보다 옛 결정은 풀지 못한다');
  assert.equal(답(장부(1), 색인({ seq: 0, idSeq: {} })), '써 볼 것');
  assert.equal(답(장부(2, '안 씀'), 색인({ ids: [] })), null);
  assert.equal(답(장부(4, '안 씀'), 색인({ ids: [] })), '안 씀');
  const u = 'https://x.kr/a/1', h = require('node:crypto').createHash('sha256').update(원천수집.주소열쇠(u)).digest('hex');
  assert.equal(연계.결정찾기(연계.색인합치기(장부(1, '보류'), 색인({ ids: [], idSeq: {}, urlSha256: [h] })), 'b', [u]), '안 씀', '이 PC가 못 본 주소 기각도 본다');
  const { 기각색인풀기 } = require('../tools/lib/오리진RSI.js');
  for (const 나쁨 of [{ seq: -1 }, { seq: '4' }, { idSeq: { a: 1.5 } }, { idSeq: [1] }, { urlSeq: { x: 1 } }]) assert.equal(기각색인풀기(JSON.stringify(색인(나쁨))), null, JSON.stringify(나쁨));
});

test('있는 줄 갱신: 같은 수집카드가 다시 오면 관리 칸만 새 값으로 바꾸고 사람이 쓴 칸은 두며, 실패 이력이 없어도 확인됨으로 오른다', async (t) => {
  const p = 판(t);
  const t1 = 항목(1).teardown, 수치 = (값, 확인 = '확인됨') => ({ ...t1, 검증수치: [{ 값, 확인 }] });
  p.스냅샷(1, [채택(1, undefined, { 근거상태: '미확인', preScore: 40, teardown: 수치('유지율 90%', null) })]);
  await p.돌림();
  const 사람 = { ...p.줄('ACADEMY')[0], 대상: '사람이 쓴 대상', 시험: '사람이 쓴 시험', 날짜: '2026-12-01' };
  p.쓰기('ACADEMY.jsonl', JSON.stringify(사람) + '\n');
  p.스냅샷(2, [채택(1, undefined, { preScore: 85, teardown: 수치('유지율 9%') })]);
  const 본 = await p.돌림({ 실행: false });
  assert.deepEqual(본.줄갱신, [{ 부서: 'ACADEMY', 수집카드: 'benchmark:1', 칸: ['지표', '사전점수', '분해표'] }]);
  assert.equal(p.줄('ACADEMY')[0].사전점수, 40, '미리 보기는 쓰지 않는다');
  const r = await p.돌림();
  assert.deepEqual([r.유입.length, r.제외['이미 있음'], r.근거갱신[0].근거상태], [0, 1, '확인됨']);
  const [줄] = p.줄('ACADEMY');
  assert.deepEqual([줄.지표, 줄.분해표.검증수치, 줄.근거상태, 줄.사전점수, 줄.유호님결정], ['유지율 9% (인용 확인)', '유지율 9% (인용 확인)', '확인됨', 85, '써 볼 것']);
  assert.deepEqual([줄.대상, 줄.시험, 줄.날짜, Object.keys(줄)], ['사람이 쓴 대상', '사람이 쓴 시험', '2026-12-01', 칸16]);
  const 글 = p.글('ACADEMY');
  assert.equal((await p.돌림()).줄갱신.length, 0);
  assert.equal(p.글('ACADEMY'), 글, '다시 돌려도 같다');
});

test('SEQ_CONFLICT: 앞 순번의 파일이 지워졌어도 처리한 해시와 다르면 멈추고 아무것도 쓰지 않는다', async (t) => {
  const p = 판(t);
  const f = p.스냅샷(1, [항목(1)]);
  await p.돌림();
  const 해시 = JSON.parse(fs.readFileSync(f, 'utf8')).contentHash;
  assert.deepEqual(p.장부().seenSeq, { 1: 해시 });
  fs.rmSync(f);
  const 앞 = [JSON.stringify(p.장부()), p.글('ACADEMY')];
  const 나쁜 = p.스냅샷(1, [항목(2)]);
  await assert.rejects(p.돌림(), (e) => e.코드 === 2 && /SEQ_CONFLICT/.test(e.message));
  await assert.rejects(연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 }), /SEQ_CONFLICT/);
  assert.deepEqual([JSON.stringify(p.장부()), p.글('ACADEMY')], 앞);
  fs.rmSync(나쁜);
  p.스냅샷(2, [항목(1), 항목(2)]);
  await p.돌림();
  assert.deepEqual(Object.keys(p.장부().seenSeq), ['1', '2'], '지워진 순번도 남는다');
  fs.writeFileSync(path.join(p.원천, '결정장부.json'), JSON.stringify({ ...p.장부(), seenSeq: { 1: 'x' } }));
  await assert.rejects(p.돌림(), /결정 장부가 깨져/);
});

test('요청 마감: 이미 집혔거나 끝난 장의 열린 요청은 card-closed로 닫고, 같은 질문의 다른 장은 건드리지 않는다', async (t) => {
  for (const 상태 of ['버림', '닫음', '만드는중', '검수중', '반영됨', '설계중', '보류']) {
    const p = 판(t);
    const 장 = (id, s) => fs.writeFileSync(path.join(p.판폴더, `${id}.md`), `# 장\n\n- 상태: ${s}\n- 부서: ACADEMY\n- 만든날: 2026-12-04\n\n## 근거\n\n- 상태: 닫음\n\n## 기록\n\n- 2026-12-04 09:00 기획: ${s}\n`);
    장('261204-ACADEMY-a', 상태);
    장('261204-ACADEMY-b', '설계중');
    큐놓기(p, 요청꼴(), 요청꼴({ cardId: '261204-ACADEMY-b' }));
    await p.돌림();
    const 닫힘 = !['설계중', '보류'].includes(상태);
    assert.deepEqual(큐상태(p), [닫힘 ? 'answered' : 'open', 'open'], 상태);
    const md = fs.readFileSync(path.join(p.수집함, '요청.md'), 'utf8');
    assert.match(md, 닫힘 ? /- \[x\] 짧은 퀴즈 <!-- 카드:261204-ACADEMY-a -->/ : /- \[ \] 짧은 퀴즈 <!-- 카드:261204-ACADEMY-a -->/);
    assert.match(md, /- \[ \] 짧은 퀴즈 <!-- 카드:261204-ACADEMY-b -->/);
    if (닫힘) assert.equal(JSON.parse(fs.readFileSync(path.join(p.수집함, '맞춤요청.json'), 'utf8')).requests[0].answeredBy, 'card-closed');
  }
});

test('요청줄닫기: 「카드:<id>」가 같은 줄만 닫고, 한 장의 다른 요청과 표식 없는 남의 줄은 두며, 다시 열린 같은 요청은 닫지 않는다', () => {
  const { 닫힌줄맞춤 } = require('../tools/lib/오리진RSI.js');
  const 글 = '## ACADEMY\n\n- [ ] 물음 <!-- 카드:B -->\n- [ ] 물음 <!-- 카드:A -->\n- [ ] 다른 물음 <!-- 카드:A -->\n- [ ] 물음\n';
  const q = (cardId, 질문, status = 'answered') => ({ cardId, 부서: 'ACADEMY', 질문, status });
  assert.equal(연계.요청줄닫기(글, q('A', '물음')).글, 글.replace('[ ] 물음 <!-- 카드:A', '[x] 물음 <!-- 카드:A'));
  assert.equal(연계.요청줄닫기(글, q('C', '물음'), { 표식없는줄: false }).닫음, false);
  assert.equal(닫힌줄맞춤(글, { requests: [q('A', '물음'), q('A', '다른 물음', 'open'), q('B', '물음', 'open')] }), 글.replace('[ ] 물음 <!-- 카드:A', '[x] 물음 <!-- 카드:A'));
  assert.equal(닫힌줄맞춤(글, { requests: [q('A', '물음'), q('A', '물음', 'open')] }), 글);
  const 고침 = q('B', '원래 물음');
  assert.match(닫힌줄맞춤(글, { requests: [고침] }, [고침]), /\[x\] 물음 <!-- 카드:B/, '사람이 글을 고친 줄도 카드로 찾는다');
});

test('기각색인 순번: 1 기각 → 2 채택 → 3 재기각 → 4 재채택 뒤 idSeq · urlSeq가 4라, 순번 3까지만 본 PC가 되막지 못한다', async (t) => {
  const 때 = (n) => `2026-12-0${n}T00:00:00.000Z`;
  const 순번들 = { 1: [[], [기각(1, 때(1))]], 2: [[채택(1, 때(2))]], 3: [[], [기각(1, 때(3))]], 4: [[채택(1, 때(4))]] };
  const 본PC = (...번들) => { const p = 판(t); for (const n of 번들) p.스냅샷(n, ...순번들[n]); return p; };
  const 색인파일 = (p) => path.join(p.수집함, '기각색인.json'), 읽기 = (p) => JSON.parse(fs.readFileSync(색인파일(p), 'utf8'));
  // 2까지 본 뒤 3과 4를 한꺼번에 받은 PC, 처음부터 넷을 한꺼번에 받은 PC
  const 나눠 = 본PC(1), 한번 = 본PC(1, 2, 3, 4);
  await 나눠.돌림();
  나눠.스냅샷(2, ...순번들[2]); await 나눠.돌림();
  assert.equal(읽기(나눠).idSeq['benchmark:1'], 2);
  for (const n of [3, 4]) 나눠.스냅샷(n, ...순번들[n]);
  await 나눠.돌림(); await 한번.돌림();
  for (const 앞선 of [나눠, 한번]) {
    const v = 읽기(앞선);
    assert.deepEqual([v.seq, v.ids, v.urlSha256, v.idSeq['benchmark:1'], Object.values(v.urlSeq)], [4, [], [], 4, [4]]);
    const 뒤처진 = 본PC(1, 2, 3);
    for (const n of ['기각색인.json', 'ACADEMY.jsonl']) fs.copyFileSync(path.join(앞선.수집함, n), path.join(뒤처진.수집함, n));
    await 뒤처진.돌림();
    assert.deepEqual([읽기(뒤처진), 뒤처진.줄('ACADEMY')[0].유호님결정], [v, '써 볼 것']);
  }
});

test('수집순번: 기각이 없어도 색인에 순번을 남기고, 뒤처진 PC는 최신 줄의 값 · 결정 · 실패를 되돌리지 못한다', async (t) => {
  const 앞선 = 판(t);
  앞선.스냅샷(5, [항목(1, { preScore: 90 })]);
  await 앞선.돌림();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(앞선.수집함, '기각색인.json'), 'utf8')), { version: 1, seq: 5, ids: [], urlSha256: [], idSeq: {}, urlSeq: {} });
  assert.equal(앞선.줄('ACADEMY')[0].수집순번, 5);
  const 실패 = [{ id: 'benchmark:1', url: null, officialUrl: null, checkedAt: '2026-12-04T00:00:00.000Z' }];
  const 옛것들 = { 값: [[항목(1, { preScore: 60 })]], 채택: [[채택(1)]], 기각: [[], [기각(1)]], 실패: [[], [], '2026-12-04', 실패] };
  for (const [이름, 옛] of Object.entries(옛것들)) {
    for (const 파일들 of [['ACADEMY.jsonl'], ['ACADEMY.jsonl', '기각색인.json']]) {
      const p = 판(t);
      for (const n of 파일들) fs.copyFileSync(path.join(앞선.수집함, n), path.join(p.수집함, n));
      p.스냅샷(3, ...옛);
      const r = await p.돌림();
      assert.deepEqual([p.글('ACADEMY'), r.갱신.length, r.근거갱신.length, r.줄갱신.length], [앞선.글('ACADEMY'), 0, 0, 0], `${이름} ${파일들}`);
    }
    // 색인만 앞서고 줄에 순번이 없는 옛 줄도 같다
    const p = 판(t), 줄 = { ...앞선.줄('ACADEMY')[0] };
    delete 줄.수집순번;
    p.쓰기('ACADEMY.jsonl', `${JSON.stringify(줄)}\n`);
    fs.copyFileSync(path.join(앞선.수집함, '기각색인.json'), path.join(p.수집함, '기각색인.json'));
    p.스냅샷(3, ...옛);
    await p.돌림();
    assert.deepEqual(p.줄('ACADEMY'), [줄], 이름);
  }
  // 더 새 순번은 고치고 순번도 올린다
  앞선.스냅샷(6, [], [], '2026-12-04', 실패);
  await 앞선.돌림();
  assert.deepEqual([앞선.줄('ACADEMY')[0].근거상태, 앞선.줄('ACADEMY')[0].수집순번], ['실패', 6]);
});

test('요약: 버린 카드와 실패한 카드가 같은 회사의 성한 카드를 숨기지 않는다', async (t) => {
  for (const 나쁨 of [{ 유호님결정: '안 씀' }, { 근거상태: '실패' }]) {
    const p = 판(t);
    const 줄 = (n, 덧) => JSON.stringify({ 날짜: '2026-12-01', 부서: 'ACADEMY', 제목: `카드 ${n}`, 출처: 'https://corp.kr/', 지표: '', 수집카드: `benchmark:${n}`, 근거상태: '확인됨', ...덧 });
    p.쓰기('ACADEMY.jsonl', [줄('a', 나쁨), 줄('b'), 줄('a')].join('\n') + '\n');
    const r = await 연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 });
    assert.deepEqual(r.구현가능.map((x) => x.수집카드), ['benchmark:b'], '같은 버린 카드의 다른 줄은 되살아나지 않는다');
  }
  // 스냅샷에서도 같다(장부가 실패로 아는 카드가 점수가 높아 앞에 있다)
  const p = 판(t);
  const 회사 = { officialUrl: 'https://corp.kr/' };
  p.스냅샷(1, [], [], '2026-12-04', [{ id: 'benchmark:1', url: null, officialUrl: null, checkedAt: null }]);
  p.스냅샷(2, [항목(1, { ...회사, 근거상태: '미확인', preScore: 99 }), 항목(2, 회사)]);
  const r = await 연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 });
  assert.deepEqual([r.구현가능.map((x) => x.수집카드), r.제외['근거 실패']], [['benchmark:2'], 1]);
});

test('요청줄: 카드가 없는 옛 요청은 남의 카드 줄을 닫지 않고, 큐만 닫고 멈춘 카드의 고쳐 쓴 줄은 다음 실행에서 닫는다', async (t) => {
  const { 닫힌줄맞춤 } = require('../tools/lib/오리진RSI.js');
  const 옛 = { 부서: 'ACADEMY', 질문: '물음', status: 'answered' };
  const 남 = '## ACADEMY\n\n- [ ] 물음 <!-- 카드:B -->\n';
  assert.deepEqual([연계.요청줄닫기(남, 옛), 닫힌줄맞춤(남, { requests: [옛] })], [{ 글: 남, 닫음: false }, 남]);
  assert.equal(닫힌줄맞춤(`${남}- [ ] 물음\n`, { requests: [옛] }), `${남}- [ ] 물음\n`, '표식 없는 줄은 사람이 새로 적은 것일 수 있어 닫지 않는다');
  const p = 판(t);
  const 요청 = path.join(p.수집함, '요청.md');
  큐놓기(p, 요청꼴({ status: 'answered' }), 요청꼴({ cardId: '261204-ACADEMY-b', status: 'answered' }), 요청꼴({ cardId: '261204-ACADEMY-b', reasonKey: 'gap-missing', 질문: '다른 물음', status: 'queued' }));
  fs.writeFileSync(요청, '## ACADEMY\r\n\r\n- [ ] 사람이 고친 글 <!-- 카드:261204-ACADEMY-a -->\r\n- [ ] 사람이 고친 둘째 글 <!-- 카드:261204-ACADEMY-a -->\r\n- [ ] 고친 글 <!-- 카드:261204-ACADEMY-b -->\r\n- [ ] 남 <!-- 카드:261204-ACADEMY-c -->\r\n');
  await p.돌림();
  const 뒤 = fs.readFileSync(요청, 'utf8');
  assert.equal(뒤, '## ACADEMY\r\n\r\n- [x] 사람이 고친 글 <!-- 카드:261204-ACADEMY-a -->\r\n- [x] 사람이 고친 둘째 글 <!-- 카드:261204-ACADEMY-a -->\r\n- [ ] 고친 글 <!-- 카드:261204-ACADEMY-b -->\r\n- [ ] 남 <!-- 카드:261204-ACADEMY-c -->\r\n');
  await p.돌림();
  assert.equal(fs.readFileSync(요청, 'utf8'), 뒤);
});

const 실패들 = (...번호) => 번호.map((n) => ({ id: `benchmark:${n}`, url: null, officialUrl: null, checkedAt: '2026-12-04T00:00:00.000Z' }));
const 카드줄 = (n, 덧 = {}) => ({ 날짜: '2026-12-03', 부서: 'ACADEMY', 제목: `줄 ${n}`, 출처: `https://www.product${n}.kr/app?v=1`, 지표: '유지율 40%', 칭찬: '첫 정답', 수집카드: `benchmark:${n}`, 유호님결정: null, 근거상태: '확인됨', 사전점수: 70, 수집순번: 1, ...덧 });
const 줄쓰기 = (p, ...줄들) => p.쓰기('ACADEMY.jsonl', 줄들.map((o) => JSON.stringify(o)).join('\n') + '\n');
const 요약본 = async (p) => { const r = await 연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 }); return { ...r, 보임: [...r.구현가능, ...r.조사필요].map((x) => x.수집카드).sort() }; };

test('PC는 대표 쪽에서 확인한 수치와 칭찬을 대조해 유입, 기존 줄과 요약에 반영한다', async (t) => {
  const p = 판(t);
  p.새스냅샷(1, [출처항목(1)]);
  assert.equal((await p.돌림()).유입.length, 1);
  const 장터 = 'https://apps.apple.com/kr/app/example/id1234';
  const 어긋남 = [
    출처항목(1, { 검증수치: [출처값('유지율 40%', 'https://product1.kr/app?v=2')] }),
    출처항목(2, { 검증수치: [출처값('평점 4.8', 장터)] }),
    출처항목(3, { 첫가치체감: [], 잘된까닭: [출처값('파일을 바로 복사', 'https://product3.kr/customers/case')] }),
    출처항목(4, { 첫가치체감: [], 검증수치: [], 핵심흐름: [출처값('열기 → 풀기', 장터)] }),
    출처항목(5, {}, { url: 'http://10.0.0.1/app' }),
  ];
  p.새스냅샷(2, 어긋남);
  const 요약 = await 요약본(p);
  assert.deepEqual(요약.전체, { 구현가능: 0, 조사필요: 어긋남.length });
  assert.ok(요약.조사필요.every((x) => x.근거상태 === '미확인'));
  const r = await p.돌림();
  assert.deepEqual([r.유입.length, r.제외['근거 미확인']], [0, 어긋남.length]);
  assert.deepEqual(r.근거갱신, [{ 부서: 'ACADEMY', 수집카드: 'benchmark:1', 앞: '확인됨', 근거상태: '미확인' }]);
  assert.equal(p.줄('ACADEMY')[0].근거상태, '미확인');
  assert.equal((await 요약본(p)).전체.조사필요, 어긋남.length);
});

test('v3의 빈 분해표는 확인됨을 낮추고 v2의 판정은 그대로 읽는다', async (t) => {
  const p = 판(t);
  const c = 출처항목(1, { 핵심흐름: [], 첫가치체감: [], 검증수치: [], 한계주의: [] });
  p.새스냅샷(1, [c]);
  const 새판 = await p.돌림();
  assert.deepEqual([새판.유입.length, 새판.제외['근거 미확인']], [0, 1]);
  assert.deepEqual((await 요약본(p)).조사필요.map((x) => x.근거상태), ['미확인']);
  p.스냅샷(2, [c]);
  assert.deepEqual((await p.돌림()).유입.map((x) => x.근거상태), ['확인됨']);
});

test('수집함은 대표 출처의 칭찬을 보여 주고 다른 근거에는 공개 가능한 주소를 붙인다', async (t) => {
  const p = 판(t);
  const 공식 = 'https://www.product1.kr/features/?v=1';
  const 같은쪽 = 'https://mobile.product1.kr/features?v=1&utm_source=x#top';
  const 사례 = 'https://product1.kr/customers/example';
  const 긴주소 = `https://proof.synk-qa.kr/case/${'a'.repeat(310)}`;
  const 내부주소 = 'http://localhost/secret';
  const 사설 = 'https://192.168.1.4/app';
  const 로컬 = 'https://proof.synk-qa.kr/file/C%3A%2FUsers%2Fprivate%2Fx';
  const 보통 = 출처항목(1, {
    핵심흐름: [출처값('가'.repeat(180), 같은쪽), 출처값('나'.repeat(180), 같은쪽)],
    첫가치체감: [출처값('첫 결과를 바로 보여 줌', 같은쪽), 출처값('사례의 자동 회신', 사례)],
    전환장치: [출처값('확인 못 한 전환', 같은쪽, '확인 못 함'), 출처값('접근 제한 서비스', 사설)],
    잘된까닭: [출처값('첫 설정을 줄임', 같은쪽)],
    검증수치: [출처값('유지율 40%', 같은쪽), 출처값('전환율 12%', 긴주소), 출처값('평점 4.8', 내부주소)],
    한계주의: [출처값('유료 연결', 사례, '열리지 않음'), 출처값('비공개 메모', 로컬)],
  }, { officialUrl: 공식 });
  const 채택됨 = 출처항목(2, {
    첫가치체감: [출처값('외부에서 본 자동 회신', 사례)],
    전환장치: [출처값('다시 알림', 'https://product2.kr/app?v=1', null)],
  }, { 유호님결정: '써 볼 것' });
  p.새스냅샷(1, [보통, 채택됨]);
  assert.equal((await p.돌림()).유입.length, 2);
  const [줄, 다른줄] = p.줄('ACADEMY');
  assert.deepEqual(Object.keys(줄), 칸16);
  assert.deepEqual(Object.keys(줄.분해표), ['핵심흐름', '첫가치체감', '전환장치', '검증수치', '한계주의']);
  assert.equal(줄.칭찬, '첫 결과를 바로 보여 줌 / 첫 설정을 줄임');
  assert.equal(줄.근거상태, '확인됨');
  assert.equal(줄.분해표.핵심흐름.length, 300);
  assert.equal(줄.분해표.첫가치체감, `첫 결과를 바로 보여 줌 / 사례의 자동 회신 (다른 출처 확인: ${사례})`);
  assert.equal(줄.분해표.한계주의, `유료 연결 (열리지 않음: ${사례}) / 비공개 메모 (다른 출처 확인)`);
  assert.equal(줄.지표, `유지율 40% (인용 확인) / 전환율 12% (다른 출처 확인: ${긴주소}) / 평점 4.8 (다른 출처 확인)`);
  assert.equal(줄.분해표.검증수치, 줄.지표);
  assert.equal(다른줄.칭찬, `외부에서 본 자동 회신 (다른 출처 확인: ${사례}) / 다시 알림 (아직 확인 전)`);
  assert.equal(다른줄.근거상태, '미확인');
  const 요약 = await 요약본(p);
  assert.equal(요약.구현가능.find((x) => x.수집카드 === 줄.수집카드).지표, 줄.지표);
  assert.doesNotMatch(p.글('ACADEMY') + JSON.stringify(요약), /localhost|192\.168|%2FUsers|private|utm_source/);
});

test('줄 생성의 공개 주소 검사도 스냅샷 밖에서 온 개인정보와 비밀 주소를 차단한다', async () => {
  const 가리개들 = await 연계.가리개();
  const c = 출처항목(1, { 검증수치: [
    출처값('대표 수치 40%', 항목(1).url),
    { 값: '평점 4.8', 확인: '확인됨', 출처: 'https://proof.synk-qa.kr/u/alice%40example.com' },
    { 값: '이용률 80%', 확인: '확인됨', 출처: 'https://proof.synk-qa.kr/app?token=fixture' },
  ] });
  const 줄 = 연계.줄만들기(c, null, 가리개들, '2026-12-04', 1, 스냅샷꼴);
  assert.equal(줄.근거상태, '확인됨');
  assert.equal(줄.지표, '대표 수치 40% (인용 확인) / 평점 4.8 (다른 출처 확인) / 이용률 80% (다른 출처 확인)');
  assert.doesNotMatch(JSON.stringify(줄), /alice|token=|fixture/);
});

test('대표 출처에서 확인 못 한 칭찬은 분해표에 상태를 남겨 재확인 때 갱신한다', async (t) => {
  const p = 판(t);
  const 대표 = 항목(1).url;
  const 첫가치체감 = '첫 결과를 바로 받음';
  const c = 출처항목(1, {
    첫가치체감: [출처값(첫가치체감, 대표, '확인 못 함')],
    전환장치: [출처값('다음 날 알림', 대표, null)],
    한계주의: [출처값('추가 기능은 유료', 대표, '열리지 않음')],
  }, { 유호님결정: '써 볼 것' });
  p.새스냅샷(1, [c]);
  await p.돌림();
  const [앞] = p.줄('ACADEMY');
  assert.equal(앞.근거상태, '미확인');
  assert.equal(앞.분해표.첫가치체감, `${첫가치체감} (확인 못 함)`);
  assert.equal(앞.분해표.전환장치, '다음 날 알림 (아직 확인 전)');
  assert.equal(앞.분해표.한계주의, '추가 기능은 유료 (열리지 않음)');

  p.새스냅샷(2, [{ ...c, teardown: { ...c.teardown, 첫가치체감: [출처값(첫가치체감, 대표)] } }]);
  const 결과 = await p.돌림();
  assert.ok(결과.줄갱신[0].칸.includes('분해표'));
  assert.equal(결과.근거갱신[0].근거상태, '확인됨');
  assert.equal(p.줄('ACADEMY')[0].분해표.첫가치체감, 첫가치체감);
});

test('v3 기존 줄은 이전 자동 칭찬만 갱신하고 나중에 외부 근거와 같은 수동 구절도 보존한다', async (t) => {
  const p = 판(t);
  const 외부 = 'https://case.synk-qa.kr/customer';
  const 다른칭찬 = '사례의 빠른 회신';
  const 표시된칭찬 = `팀이 직접 본 화면 / ${다른칭찬} (다른 출처 확인: ${외부})`;
  const 긴첫가치 = '가'.repeat(180), 긴전환 = '나'.repeat(160);
  const 사례들 = [
    ['A', 'B', 'A / B', 'A'],
    ['A', 'B', '', 'A'],
    [긴첫가치, 긴전환, `${`${긴첫가치} / ${긴전환}`.slice(0, 299)}…`, 'A'],
    ['A', 'B', `A / ${다른칭찬}`, `A / ${다른칭찬}`],
    ['A', 'B', 표시된칭찬, 표시된칭찬],
    ['A', 'B', '팀이 확인하고 다시 쓴 설명', '팀이 확인하고 다시 쓴 설명'],
  ];
  const 이전 = 사례들.map(([첫가치, 전환], i) => {
    const x = 항목(i + 1);
    return { ...x, teardown: { ...x.teardown, 첫가치체감: [{ 값: 첫가치, 확인: null }], 전환장치: [{ 값: 전환, 확인: null }] } };
  });
  p.스냅샷(1, 이전);
  await p.돌림();
  const 기존줄들 = p.줄('ACADEMY').map((x, i) => ({ ...x, 칭찬: 사례들[i][2] }));
  줄쓰기(p, ...기존줄들);
  p.스냅샷(2, 이전.map((x) => ({ ...x, summary: '서버의 새로운 요약' })));
  await p.돌림();
  assert.deepEqual(p.줄('ACADEMY').map((x) => x.칭찬), 사례들.map((x) => x[2]), 'v2는 이전 칭찬을 유지한다');

  const 최신 = 이전.map((x, i) => 출처항목(i + 1, {
    첫가치체감: [출처값('A', x.url)],
    전환장치: [출처값('B', 외부)],
    잘된까닭: [출처값(다른칭찬, 외부)],
  }));
  p.새스냅샷(3, 최신);
  const 결과 = await p.돌림();
  assert.deepEqual(p.줄('ACADEMY').map((x) => x.칭찬), 사례들.map((x) => x[3]));
  assert.deepEqual(결과.줄갱신.filter((x) => x.칸.includes('칭찬')).map((x) => x.수집카드), 최신.slice(0, 3).map((x) => x.id));
  assert.ok(p.줄('ACADEMY').every((x) => JSON.stringify(Object.keys(x)) === JSON.stringify(칸16)));
  assert.deepEqual((await p.돌림()).줄갱신, []);
});

test('이전 칭찬에 쓰지 않은 요약과 같은 수동 구절을 보존한다', async (t) => {
  const p = 판(t);
  const 요약 = '모바일 화면을 직접 확인';
  const 옛항목 = (n, 첫가치체감) => {
    const x = 항목(n, { summary: 요약 });
    return { ...x, teardown: { ...x.teardown, 첫가치체감 } };
  };
  p.스냅샷(1, [옛항목(1, [{ 값: '가입 없이 체험', 확인: null }]), 옛항목(2, [])]);
  await p.돌림();
  const [앞, 뒤] = p.줄('ACADEMY');
  assert.deepEqual([앞.칭찬, 뒤.칭찬], ['가입 없이 체험', 요약]);
  줄쓰기(p, { ...앞, 칭찬: `${앞.칭찬} / ${요약}` }, 뒤);

  p.새스냅샷(2, [1, 2].map((n) => 출처항목(n, {
    첫가치체감: [출처값('결과 바로 보기', 항목(n).url)],
  })));
  await p.돌림();
  assert.deepEqual(p.줄('ACADEMY').map((x) => x.칭찬), [`결과 바로 보기 / ${요약}`, '결과 바로 보기']);
  assert.deepEqual((await p.돌림()).줄갱신, []);
});

test('칭찬에 사람이 붙인 구절을 남기고 그보다 오래된 스냅샷의 자동 구절도 갱신한다', async (t) => {
  const p = 판(t);
  const 옛항목 = (n, 잘된까닭 = []) => {
    const x = 항목(n, { 유호님결정: '써 볼 것', 근거상태: '미확인' });
    return { ...x, teardown: { ...x.teardown, 첫가치체감: [{ 값: '가입 없이 체험', 확인: '확인됨' }], 전환장치: [], 잘된까닭 } };
  };
  p.스냅샷(1, [옛항목(1), 옛항목(2, [{ 값: '결제 후 즉시 발급', 확인: '확인됨' }])]);
  await p.돌림();
  const [앞, 뒤] = p.줄('ACADEMY');
  assert.equal(뒤.칭찬, '가입 없이 체험 / 결제 후 즉시 발급');
  줄쓰기(p, { ...앞, 칭찬: '가입 없이 체험 / 모바일은 직접 확인' }, 뒤);

  p.스냅샷(2, [
    { ...옛항목(1), preScore: 72 },
    { ...옛항목(2, [{ 값: '결제 뒤 발급 안내', 확인: '확인됨' }]), preScore: 72 },
  ]);
  await p.돌림();
  assert.deepEqual(p.줄('ACADEMY').map((x) => [x.수집순번, x.칭찬]), [
    [2, '가입 없이 체험 / 모바일은 직접 확인'], [2, 뒤.칭찬],
  ]);

  p.스냅샷(3, [옛항목(1, [{ 값: '모바일은 직접 확인', 확인: null }])]);
  const 외부 = 'https://case.synk-qa.kr/customer';
  p.새스냅샷(4, [
    출처항목(1, { 첫가치체감: [출처값('가입 없이 체험', 외부)] }, { 근거상태: '미확인' }),
    출처항목(2, {
      첫가치체감: [출처값('가입 없이 체험', 항목(2).url)],
      잘된까닭: [출처값('구매 즉시 발급', 외부)],
    }),
  ]);
  const 결과 = await p.돌림();
  assert.deepEqual(결과.근거갱신.map((x) => [x.수집카드, x.근거상태]), [[뒤.수집카드, '확인됨']]);
  assert.deepEqual(p.줄('ACADEMY').map((x) => x.칭찬), [
    `가입 없이 체험 (다른 출처 확인: ${외부}) / 모바일은 직접 확인`, '가입 없이 체험',
  ]);
  assert.deepEqual((await p.돌림()).줄갱신, []);
});

test('v3의 새 대표 출처는 미확인 줄과 같은 회차의 중복 검사에도 반영한다', async (t) => {
  const p = 판(t);
  const 처음 = [출처항목(1), 출처항목(2), 출처항목(3)];
  p.새스냅샷(1, 처음);
  await p.돌림();
  const [앞, 미확인, 실패] = p.줄('ACADEMY');
  줄쓰기(p, 앞, 미확인, { ...실패, 근거상태: '실패', 수동실패: true });
  const 대표 = 'https://product.synk-qa.kr/new-features';
  const 미확인대표 = 'https://product.synk-qa.kr/unverified';
  const 실패대표 = 'https://product.synk-qa.kr/manual-failure';
  const 수치출처 = 'https://case.synk-qa.kr/other';
  p.새스냅샷(2, [
    출처항목(1, {}, { officialUrl: 대표 }),
    출처항목(2, { 검증수치: [출처값('평점 4.8', 수치출처)] }, { officialUrl: 미확인대표 }),
    출처항목(3, {}, { officialUrl: 실패대표 }),
    출처항목(4, {}, { officialUrl: 대표 }),
  ]);
  const 결과 = await p.돌림();
  const 줄들 = p.줄('ACADEMY');
  assert.deepEqual(줄들.map((x) => x.출처), [대표, 미확인대표, 실패.출처]);
  assert.deepEqual(줄들.map((x) => x.근거상태), ['확인됨', '미확인', '실패']);
  assert.deepEqual(줄들.map((x) => x.지표), [
    '유지율 40% (인용 확인)', `평점 4.8 (다른 출처 확인: ${수치출처})`, `유지율 40% (다른 출처 확인: ${실패대표})`,
  ]);
  assert.deepEqual(줄들.map((x) => x.칭찬), [
    '1분 안 첫 정답', '1분 안 첫 정답', `1분 안 첫 정답 (다른 출처 확인: ${실패대표})`,
  ]);
  assert.deepEqual(결과.줄갱신.filter((x) => x.칸.includes('출처')).map((x) => x.수집카드), [앞.수집카드, 미확인.수집카드]);
  assert.equal(결과.유입.length, 0);
  assert.equal(결과.제외['이미 있음'], 3, '갱신한 주소의 다른 카드도 같은 회차에 거른다');
  assert.deepEqual(Object.keys(줄들[0]), 칸16);
});

test('마크다운 출처 메모를 그대로 두고 그 링크에 맞춰 근거를 표시한다', async (t) => {
  const p = 판(t);
  p.새스냅샷(1, [출처항목(1)]);
  await p.돌림();
  const [앞] = p.줄('ACADEMY');
  const 메모 = `공식 자료 [직접 확인](${앞.출처}) · 12월 7일 PC에서 확인`;
  줄쓰기(p, { ...앞, 출처: 메모 });
  const 대표 = 'https://product.synk-qa.kr/new';
  p.새스냅샷(2, [출처항목(1, {
    첫가치체감: [출처값('새 화면 안내', 대표), 출처값('기존 화면에서 바로 체험', 앞.출처)],
    검증수치: [출처값('전환율 15%', 대표), 출처값('유지율 40%', 앞.출처)],
  }, { officialUrl: 대표 })]);

  const 결과 = await p.돌림();
  const [줄] = p.줄('ACADEMY');
  assert.equal(줄.출처, 메모);
  assert.equal(줄.근거상태, '확인됨');
  assert.equal(줄.지표, `전환율 15% (다른 출처 확인: ${대표}) / 유지율 40% (인용 확인)`);
  assert.equal(줄.분해표.검증수치, 줄.지표);
  assert.equal(줄.분해표.첫가치체감, `새 화면 안내 (다른 출처 확인: ${대표}) / 기존 화면에서 바로 체험`);
  assert.equal(줄.칭찬, '기존 화면에서 바로 체험');
  assert.equal(결과.줄갱신[0].칸.includes('출처'), false);
  assert.deepEqual((await p.돌림()).줄갱신, []);
});

test('출처 갱신은 기존 다른 줄과 같은 회차에 주소를 바꾼 줄의 출처를 피한다', async (t) => {
  const p = 판(t);
  const 처음 = [1, 2, 3, 4].map((n) => 출처항목(n));
  p.새스냅샷(1, 처음);
  await p.돌림();
  const 앞줄들 = p.줄('ACADEMY');
  const 이미있는쪽 = 'https://product2.kr/app/?v=1';
  const 새쪽 = 'https://product.synk-qa.kr/new';
  const 같은새쪽 = 'https://www.product.synk-qa.kr/new/';
  p.새스냅샷(2, [
    출처항목(1, {}, { officialUrl: 이미있는쪽 }),
    처음[1],
    출처항목(3, {}, { officialUrl: 새쪽 }),
    출처항목(4, {}, { officialUrl: 같은새쪽 }),
  ]);

  const 결과 = await p.돌림();
  const 줄들 = p.줄('ACADEMY');
  assert.deepEqual(줄들.map((x) => x.출처), [앞줄들[0].출처, 앞줄들[1].출처, 새쪽, 앞줄들[3].출처]);
  assert.deepEqual(줄들.map((x) => x.지표), [
    `유지율 40% (다른 출처 확인: ${이미있는쪽})`,
    '유지율 40% (인용 확인)', '유지율 40% (인용 확인)',
    `유지율 40% (다른 출처 확인: ${같은새쪽})`,
  ]);
  assert.deepEqual(결과.줄갱신.filter((x) => x.칸.includes('출처')).map((x) => x.수집카드), [처음[2].id]);
  assert.deepEqual((await p.돌림()).줄갱신, []);
});

test('안 씀 카드의 새 홈페이지는 같은 회사의 다른 카드 유입을 막지 않는다', async (t) => {
  const p = 판(t);
  p.새스냅샷(1, [출처항목(1)]);
  await p.돌림();
  const [앞] = p.줄('ACADEMY');
  p.새스냅샷(2, [], [기각(1)]);
  await p.돌림();
  const 홈페이지 = 'https://product.synk-qa.kr/';
  p.새스냅샷(3, [1, 2].map((n) => 출처항목(n, {}, { officialUrl: 홈페이지 })));

  const 결과 = await p.돌림();
  const [기각줄, 새줄] = p.줄('ACADEMY');
  assert.equal(기각줄.출처, 앞.출처);
  assert.equal(기각줄.유호님결정, '안 씀');
  assert.equal(기각줄.지표, `유지율 40% (다른 출처 확인: ${홈페이지})`);
  assert.equal(기각줄.분해표.첫가치체감, `1분 안 첫 정답 (다른 출처 확인: ${홈페이지})`);
  assert.equal(새줄.출처, 홈페이지);
  assert.equal(새줄.지표, '유지율 40% (인용 확인)');
  assert.deepEqual(결과.유입.map((x) => x.수집카드), [새줄.수집카드]);
  assert.deepEqual(결과.제외, { '안 씀': 1 });
});

test('긴 URL의 분해표와 수집함 글은 항목 경계에서 마감한다', async (t) => {
  const p = 판(t);
  const 긴주소들 = [350, 620].map((길이) => `https://case.synk-qa.kr/${'a'.repeat(길이)}/(report)`);
  const 둘째 = `https://case.synk-qa.kr/${'b'.repeat(350)}`;
  p.새스냅샷(1, 긴주소들.map((u, i) => 출처항목(i + 1, {
    첫가치체감: [출처값('첫 화면 확인', u), 출처값('두 번째 화면 확인', 둘째)],
    검증수치: [출처값('유지율 40%', u), 출처값('평점 4.8', 둘째)],
    한계주의: [출처값('유료 연결', u, '열리지 않음'), 출처값('추가 제한', 둘째, '확인 못 함')],
  }, { 유호님결정: '써 볼 것' })));
  assert.equal((await p.돌림()).유입.length, 2);
  const 줄들 = p.줄('ACADEMY');
  for (const [i, u] of 긴주소들.entries()) {
    const 줄 = 줄들[i];
    assert.equal(줄.지표, `유지율 40% (다른 출처 확인: ${u}) (외 1건)`);
    assert.equal(줄.분해표.검증수치, 줄.지표);
    assert.equal(줄.칭찬, `첫 화면 확인 (다른 출처 확인: ${u}) (외 1건)`);
    assert.equal(줄.분해표.첫가치체감, 줄.칭찬);
    assert.equal(줄.불만, `유료 연결 (열리지 않음: ${u}) (외 1건)`);
    assert.equal(줄.분해표.한계주의, 줄.불만);
  }
  assert.ok(줄들[0].지표.length <= 600);
  assert.ok(줄들[1].지표.length > 600, '첫 항목의 주소는 길어도 온전히 남는다');
});

test('첫 수치와 URL을 온전히 남기고 이후 항목에만 생략 표시까지 길이를 잰다', async (t) => {
  const p = 판(t);
  const 값 = '전환율 12%';
  const 주소앞 = 'https://case.synk-qa.kr/';
  const 본문 = (u) => `${값} (다른 출처 확인: ${u})`;
  const 길이맞춤 = (n) => 주소앞 + 'a'.repeat(n - 본문(주소앞).length);
  const 긴주소 = 길이맞춤(595);
  const 중간주소 = 길이맞춤(599 - ' / 평점 4.8 (인용 확인)'.length);
  assert.equal(본문(긴주소).length, 595);
  const 둘째 = (n) => 출처값('평점 4.8', 항목(n).url);
  p.새스냅샷(1, [
    출처항목(1, { 검증수치: [출처값(값, 긴주소), 둘째(1)] }),
    출처항목(2, { 검증수치: [출처값(값, 중간주소), 둘째(2), 출처값('이용률 80%', 항목(2).url)] }),
  ]);
  await p.돌림();
  const [긴줄, 중간줄] = p.줄('ACADEMY');
  assert.equal(긴줄.지표, `${본문(긴주소)} (외 1건)`);
  assert.ok(긴줄.지표.length > 600);
  assert.equal(중간줄.지표, `${본문(중간주소)} (외 2건)`);
  assert.ok(중간줄.지표.length <= 600);
  assert.deepEqual([긴줄, 중간줄].map((x) => x.분해표.검증수치), [긴줄.지표, 중간줄.지표]);
});

test('출처 URL의 경로는 동결과 요청의 본문 낱말로 세지 않는다', async (t) => {
  const p = 판(t);
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  const u = 'https://proof.synk-qa.kr/spec/(aibutlerdevice)/a,b(retention-checkout)';
  assert.equal(부서정의.동결판정(u).동결, true);
  for (const 주소 of ['https://case.synk-qa.kr/spec/(aibutlerdevice)', 'https://case.synk-qa.kr/spec/a,b(retention-checkout)', u]) {
    assert.equal(부서정의.주소떼기(주소), '');
  }
  assert.equal(부서정의.주소떼기('웹(https://example.com/pay)·모바일 결제'), '웹( )·모바일 결제');
  assert.equal(부서정의.주소떼기('<https://product.synk-qa.kr/spec>AI집사기기'), '< >AI집사기기');
  assert.equal(부서정의.주소떼기('읽기 [https://case.synk-qa.kr/a,b[x(y)]]'), '읽기 [ ]');
  assert.equal(부서정의.주소떼기('주소 https://case.synk-qa.kr/a,b!?;:., 본문'), '주소  !?;:., 본문');
  assert.deepEqual(부서정의.동결글모으기({ 출처: u }), []);
  assert.deepEqual(부서정의.동결글모으기({ 출처: 'AI 집사 기기' }), ['AI 집사 기기']);
  const 인접 = 부서정의.동결글모으기({ 출처: '<https://product.synk-qa.kr/spec>AI집사기기' });
  assert.equal(부서정의.동결판정(인접).동결, true);
  const items = [1, 2].map((n) => 출처항목(n, { 검증수치: [
    출처값('유지율 40%', 항목(n).url), 출처값('별점 4.8', u),
  ] }));
  assert.ok(items.every((x) => !연계.항목동결(x)));
  p.새스냅샷(1, items);
  const q = 요청꼴({ 질문: 'retention checkout', 핵심어: ['retention', 'checkout'] });
  큐놓기(p, q);
  const 결과 = await p.돌림();
  assert.deepEqual([결과.유입.length, 결과.frozenDropped, 결과.마감.length], [2, 0, 0]);
  assert.deepEqual(큐상태(p), ['open']);
  for (const 줄 of p.줄('ACADEMY')) {
    assert.ok(줄.분해표.검증수치.includes(u));
    assert.equal(연계.줄동결(줄), false);
    assert.equal(연계.요청줄맞나(q, 줄), false);
    assert.equal(연계.요청줄맞나(q, { ...줄, 시험: 'retention checkout 실험' }), true);
  }
});

test('요청 낱말 검사에서 URL 바로 뒤의 본문은 살리고 자동 상태는 제외한다', () => {
  const 결제요청 = 요청꼴({ 핵심어: ['모바일', '결제'] });
  assert.equal(연계.요청줄맞나(결제요청, { 칭찬: '웹(https://example.com/pay)·모바일 결제' }), true);
  const 상태요청 = 요청꼴({ 핵심어: ['인용', '열리지'] });
  const 줄 = { 분해표: { 검증수치: '전환율 12% (인용 확인) / 보너스 수치 (열리지 않음: https://example.com/r) (외 1건)' } };
  assert.equal(연계.요청줄맞나(상태요청, 줄), false);
  assert.equal(연계.요청줄맞나(상태요청, { ...줄, 시험: '인용 자료가 열리지 않는 사례를 본다' }), true);
  const 재현요청 = 요청꼴({ 핵심어: ['결제', '열리지'] });
  const 재현글 = '모바일 결제 (열리지 않음) 재현';
  assert.equal(연계.요청줄맞나(재현요청, { 시험: 재현글 }), true);
  assert.equal(연계.요청줄맞나(재현요청, { 제목: 재현글 }), true);
  assert.equal(연계.요청줄맞나(재현요청, { 불만: 재현글 }), false);
});

test('지표의 수동 확인 메모는 같은 순번, 새 순번과 새 수치에서도 한 번만 남는다', async (t) => {
  const p = 판(t);
  const creatify = 출처항목(1, {}, { title: 'Creatify' });
  const 수치바꿈 = (값) => ({ ...creatify, teardown: { ...creatify.teardown, 검증수치: [출처값(값, creatify.url)] } });
  p.새스냅샷(1, [creatify]);
  await p.돌림();
  const [처음] = p.줄('ACADEMY');
  const 메모 = '(2026-12-06 주소에서 확인: 리뷰 수를 다시 셈)';
  const 사람 = { ...처음, 지표: `${처음.지표} ${메모}` };
  줄쓰기(p, 사람);
  const 글 = p.글('ACADEMY');
  assert.deepEqual((await p.돌림()).줄갱신, []);
  assert.equal(p.글('ACADEMY'), 글);

  p.새스냅샷(2, [creatify]);
  assert.deepEqual((await p.돌림()).줄갱신, []);
  assert.deepEqual(p.줄('ACADEMY'), [{ ...사람, 수집순번: 2 }]);
  p.새스냅샷(3, [수치바꿈('유지율 45%')]);
  await p.돌림();
  const [새줄] = p.줄('ACADEMY');
  assert.equal(새줄.분해표.검증수치, '유지율 45% (인용 확인)');
  assert.equal(새줄.지표, `${새줄.분해표.검증수치} ${메모}`);
  assert.deepEqual((await p.돌림()).줄갱신, []);
  assert.deepEqual(p.줄('ACADEMY'), [새줄]);

  const 둘째메모 = '(2026.12.7 추가 확인: 리뷰 수 기입)';
  const 직접쓴지표 = `사람이 확인한 수치 45% ${메모} ${둘째메모}`;
  줄쓰기(p, { ...새줄, 지표: 직접쓴지표 });
  p.새스냅샷(4, [수치바꿈('유지율 45%')]);
  assert.deepEqual((await p.돌림()).줄갱신, []);
  assert.equal(p.줄('ACADEMY')[0].지표, 직접쓴지표);
  p.새스냅샷(5, [수치바꿈('유지율 46%')]);
  await p.돌림();
  const [마지막] = p.줄('ACADEMY');
  assert.equal(마지막.분해표.검증수치, '유지율 46% (인용 확인)');
  assert.equal(마지막.지표, `${마지막.분해표.검증수치} ${메모} ${둘째메모}`);
  assert.deepEqual((await p.돌림()).줄갱신, []);
  assert.deepEqual(p.줄('ACADEMY'), [마지막]);
});

test('지표 앞 수치의 소수점 자릿수를 고친 부분은 새 수치에 메모로 붙이지 않는다', async (t) => {
  const 메모 = '(2026-12-06 주소에서 확인)';
  const 경우들 = [
    ['평점 4.85', ''],
    [`평점 4.85 ${메모}`, 메모],
    ['평점 4.8(직접 확인)', '(직접 확인)'],
    ['평점 4.85 (직접 확인)', '(직접 확인)'],
    ['평점 4.85 (직접 확인) (다른 출처 확인: https://example.com/a) (아직 확인 전) (2026.12.7 기록) (직접 확인)', '(직접 확인) (2026.12.7 기록)'],
  ];
  for (const [지표, 꼬리] of 경우들) {
    const p = 판(t);
    const c = 출처항목(1, { 검증수치: [출처값('평점 4.9', 항목(1).url)] });
    줄쓰기(p, 카드줄(1, { 지표, 분해표: { 검증수치: '평점 4.8' } }));
    p.새스냅샷(2, [c]);
    await p.돌림();
    const [줄] = p.줄('ACADEMY');
    assert.equal(줄.분해표.검증수치, '평점 4.9 (인용 확인)');
    assert.equal(줄.지표, ['평점 4.9 (인용 확인)', 꼬리].filter(Boolean).join(' '), 지표);
  }
});

test('지표의 구두점 메모와 닫는 괄호에 바로 붙인 메모는 새 수치로 옮긴다', async (t) => {
  const p = 판(t);
  const 사이 = [', ', '; ', ': ', ''];
  const 메모 = '결제 화면에서 직접 확인';
  const 카드들 = (값) => 사이.map((_, i) => 출처항목(i + 1, { 검증수치: [출처값(값, 항목(i + 1).url)] }));
  p.새스냅샷(1, 카드들('전환율 12%'));
  await p.돌림();
  줄쓰기(p, ...p.줄('ACADEMY').map((x, i) => ({ ...x, 지표: `${x.지표}${사이[i]}${메모}` })));
  p.새스냅샷(2, 카드들('전환율 13%'));
  await p.돌림();
  const 기대 = [', ', '; ', ': ', ' '].map((구분자) => `전환율 13% (인용 확인)${구분자}${메모}`);
  assert.deepEqual(p.줄('ACADEMY').map((줄) => 줄.지표), 기대);
  assert.deepEqual((await p.돌림()).줄갱신, []);
});

test('같은 순번의 수동 실패는 동기화와 요약 모두 보존하고 새 순번의 확인은 복구한다', async (t) => {
  const p = 판(t);
  const c = 출처항목(1);
  p.새스냅샷(1, [c]);
  await p.돌림();
  const 수동 = { ...p.줄('ACADEMY')[0], 근거상태: '실패' };
  줄쓰기(p, 수동);
  assert.equal((await 요약본(p)).제외['근거 실패'], 1);
  const r = await p.돌림();
  assert.deepEqual([r.근거갱신, r.순번갱신], [[], []]);
  assert.deepEqual(p.줄('ACADEMY'), [수동]);
  assert.deepEqual((await 요약본(p)).보임, []);

  p.새스냅샷(2, [c]);
  assert.deepEqual((await 요약본(p)).구현가능.map((x) => x.수집카드), [c.id]);
  assert.deepEqual((await p.돌림()).근거갱신.map((x) => x.근거상태), ['확인됨']);
  assert.deepEqual([p.줄('ACADEMY')[0].근거상태, p.줄('ACADEMY')[0].수집순번], ['확인됨', 2]);
});

test('앞 PC의 8번 실패를 못 받은 PC도 10번 스냅샷에서 같은 값의 확인을 복구한다', async (t) => {
  const 앞 = 판(t), 뒤 = 판(t);
  const c = 출처항목(1);
  앞.새스냅샷(7, [c]);
  await 앞.돌림();
  const [처음] = 앞.줄('ACADEMY');
  앞.새스냅샷(8, [], [], '2026-12-04', 실패들(1));
  await 앞.돌림();
  assert.deepEqual(앞.줄('ACADEMY'), [{ ...처음, 근거상태: '실패', 수집순번: 8 }]);
  뒤.쓰기('ACADEMY.jsonl', 앞.글('ACADEMY'));
  뒤.새스냅샷(10, [c]);
  assert.deepEqual((await 요약본(뒤)).구현가능.map((x) => x.수집카드), [c.id]);
  assert.deepEqual((await 뒤.돌림()).근거갱신.map((x) => x.근거상태), ['확인됨']);
  assert.deepEqual(뒤.줄('ACADEMY'), [{ ...처음, 수집순번: 10 }]);
  assert.equal(뒤.장부().evidence[c.id], undefined);
});

test('장부에 복구 이력이 있어도 같은 8번 스냅샷은 사람이 바꾼 실패를 보존한다', async (t) => {
  const p = 판(t);
  const c = 출처항목(1);
  p.새스냅샷(6, [c]);
  await p.돌림();
  p.새스냅샷(7, [], [], '2026-12-04', 실패들(1));
  await p.돌림();
  p.새스냅샷(8, [c]);
  assert.deepEqual((await p.돌림()).근거갱신.map((x) => x.근거상태), ['확인됨']);
  assert.deepEqual(p.장부().evidence[c.id], { 근거상태: '확인됨', seq: 8 });
  const 수동 = { ...p.줄('ACADEMY')[0], 근거상태: '실패' };
  줄쓰기(p, 수동);
  assert.deepEqual((await 요약본(p)).보임, []);
  assert.deepEqual((await p.돌림()).근거갱신, []);
  assert.deepEqual(p.줄('ACADEMY'), [수동]);
});

test('명시한 수동 실패 줄도 관리 값을 갱신한 순번을 남겨 뒤처진 PC에서 보호한다', async (t) => {
  const 앞 = 판(t), 뒤 = 판(t);
  const c = 출처항목(1);
  앞.새스냅샷(7, [c]);
  await 앞.돌림();
  const 수동 = { ...앞.줄('ACADEMY')[0], 근거상태: '실패', 수동실패: true };
  줄쓰기(앞, 수동);
  const 다음 = 출처항목(1, { 검증수치: [출처값('유지율 55%', c.url)] }, { preScore: 85, 유호님결정: '써 볼 것' });
  앞.새스냅샷(10, [다음]);
  const 결과 = await 앞.돌림();
  assert.deepEqual([결과.근거갱신, 결과.순번갱신], [[], []]);
  const [새줄] = 앞.줄('ACADEMY');
  assert.deepEqual([새줄.근거상태, 새줄.수집순번, 새줄.사전점수, 새줄.지표, 새줄.유호님결정], ['실패', 10, 85, '유지율 55% (인용 확인)', '써 볼 것']);
  뒤.쓰기('ACADEMY.jsonl', 앞.글('ACADEMY'));
  뒤.새스냅샷(8, [c]);
  const 뒤결과 = await 뒤.돌림();
  assert.deepEqual(뒤결과.줄갱신, []);
  assert.deepEqual(뒤.줄('ACADEMY'), [새줄]);
});

test('장부는 확인된 새 근거로만 복구하고, 명시한 수동 실패는 공식 복구 뒤에도 보존한다', async (t) => {
  const p = 판(t);
  const 일반 = 출처항목(1), 고정 = 출처항목(2);
  p.새스냅샷(1, [일반, 고정]);
  await p.돌림();
  const [앞, 뒤] = p.줄('ACADEMY');
  줄쓰기(p, 앞, { ...뒤, 근거상태: '실패', 수동실패: true });
  p.새스냅샷(2, [], [], '2026-12-04', 실패들(1, 2));
  await p.돌림();

  p.새스냅샷(3, [출처항목(1, { 검증수치: [출처값('평점 4.8', 'https://apps.apple.com/kr/app/example')] })]);
  await p.돌림();
  assert.equal(p.장부().evidence[일반.id].근거상태, '실패');
  assert.deepEqual((await 요약본(p)).보임, []);

  p.새스냅샷(4, [일반, 출처항목(2, { 검증수치: [출처값('유지율 65%', 고정.url)] })]);
  assert.deepEqual((await 요약본(p)).보임, [일반.id]);
  const r = await p.돌림();
  assert.deepEqual(r.근거갱신.map((x) => [x.수집카드, x.근거상태]), [[일반.id, '확인됨']]);
  assert.deepEqual(p.줄('ACADEMY').map((x) => [x.근거상태, x.수집순번]), [['확인됨', 4], ['실패', 4]]);
  assert.equal(p.장부().evidence[고정.id].근거상태, '확인됨');
  p.새스냅샷(5, [일반]);
  await p.돌림();
  const 요약 = await 요약본(p);
  assert.deepEqual([요약.보임, 요약.제외['근거 실패']], [[일반.id], 1]);
  assert.equal(p.줄('ACADEMY')[1].근거상태, '실패');
});

test('카드별 실패 순번: 8번 실패 → 10번 복구를 놓친 PC가 11번을 받아도 10번 줄을 실패로 덮지 않는다', async (t) => {
  for (const [줄순번, 근거, 순번] of [[10, '확인됨', 10], [8, '실패', 8], [5, '실패', 8]]) {
    const p = 판(t);
    p.스냅샷(8, [], [], '2026-12-04', 실패들(1));
    p.스냅샷(11, [항목(2)]);
    줄쓰기(p, 카드줄(1, { 수집순번: 줄순번 }));
    if (줄순번 === 10) assert.deepEqual((await 요약본(p)).보임, ['benchmark:1', 'benchmark:2'], '요약도 옛 실패로 새 확인을 가리지 않는다');
    await p.돌림();
    assert.equal(p.장부().evidence['benchmark:1'].seq, 8);
    assert.deepEqual([p.줄('ACADEMY')[0].근거상태, p.줄('ACADEMY')[0].수집순번], [근거, 순번], `줄 ${줄순번}`);
  }
});

test('뒤처진 PC: 색인보다 옛 스냅샷으로는 새 줄을 들이지 않고, 같은 순번이면 들인다', async (t) => {
  for (const [색인순번, 수] of [[20, 0], [19, 1]]) {
    const p = 판(t);
    p.쓰기('기각색인.json', JSON.stringify({ version: 1, seq: 색인순번, ids: [], urlSha256: [], idSeq: {}, urlSeq: {} }));
    p.스냅샷(19, [채택(1)]);
    const r = await p.돌림();
    assert.deepEqual([r.유입.length, p.줄('ACADEMY').length, r.제외['뒤처진 스냅샷'] ?? 0], [수, 수, 1 - 수]);
  }
});

test('복구 마감: 닫힌 이력은 카드 표식이 있는 줄만 닫고, 사람이 같은 글로 새로 적은 줄은 둔다', async (t) => {
  const p = 판(t), 요청 = path.join(p.수집함, '요청.md');
  큐놓기(p, 요청꼴({ status: 'answered' }));
  fs.writeFileSync(요청, '## ACADEMY\n\n- [ ] 짧은 퀴즈\n');
  await p.돌림();
  assert.equal(fs.readFileSync(요청, 'utf8'), '## ACADEMY\n\n- [ ] 짧은 퀴즈\n');
  fs.writeFileSync(요청, '## ACADEMY\n\n- [ ] 짧은 퀴즈\n- [ ] 짧은 퀴즈 <!-- 카드:261204-ACADEMY-a -->\n');
  await p.돌림();
  assert.equal(fs.readFileSync(요청, 'utf8'), '## ACADEMY\n\n- [ ] 짧은 퀴즈\n- [x] 짧은 퀴즈 <!-- 카드:261204-ACADEMY-a -->\n');
});

test('맞춤 요청: 기각색인의 카드나 게시물 주소, 실패한 카드로는 닫지 않는다', async (t) => {
  const 해시 = require('node:crypto').createHash('sha256').update(원천수집.주소열쇠('https://www.product1.kr/app?v=1')).digest('hex');
  const 색인 = (ids, urlSha256) => (p) => p.쓰기('기각색인.json', JSON.stringify({ version: 1, seq: 5, ids, urlSha256, idSeq: {}, urlSeq: {} }));
  const 경우 = {
    성함: [() => {}, {}, 'answered'],
    '색인 id': [색인(['benchmark:1'], []), {}, 'open'],
    '색인 주소': [색인([], [해시]), {}, 'open'],
    '주소는 막혔지만 고르신 카드': [색인([], [해시]), { 유호님결정: '써 볼 것' }, 'answered'],
    '장부 실패': [(p) => p.스냅샷(5, [], [], '2026-12-04', 실패들(1)), {}, 'open'],
    '같은 게시물의 다른 카드가 실패': [(p) => p.쓰기('LIFE.jsonl', JSON.stringify(카드줄(9, { 부서: 'LIFE', 근거상태: '실패', 출처: 'https://product1.kr/app?v=1' })) + '\n'), {}, 'open'],
  };
  for (const [이름, [놓기, 덧, 상태]] of Object.entries(경우)) {
    const p = 판(t);
    줄쓰기(p, 카드줄(1, 덧));
    놓기(p);
    if (이름 === '장부 실패') p.쓰기('기각색인.json', JSON.stringify({ version: 1, seq: 9, ids: [], urlSha256: [], idSeq: {}, urlSeq: {} })); // 줄은 고치지 않아도 닫지 않는다
    큐놓기(p, 요청꼴({ 수집카드: 'benchmark:1' }));
    await p.돌림();
    assert.deepEqual(큐상태(p), [상태], 이름);
  }
});

test('요약: 같은 카드는 더 큰 순번을 쓴다(로컬 9번 확인됨과 수집함 10번 실패)', async (t) => {
  for (const [순번, 근거, 보임, 어디] of [[10, '실패', [], null], [8, '실패', ['benchmark:1'], '스냅샷'], [10, '확인됨', ['benchmark:1'], '수집함']]) {
    const p = 판(t);
    p.스냅샷(8, [], [], '2026-12-04', 실패들(1));
    p.스냅샷(9, [항목(1)]);
    줄쓰기(p, 카드줄(1, { 근거상태: 근거, 수집순번: 순번 }));
    const r = await 요약본(p);
    assert.deepEqual([r.보임, r.구현가능[0]?.어디 ?? null], [보임, 어디], `${순번} ${근거}`);
  }
});

test('요약: 판에 카드로만 인용된 A가 같은 공식 주소를 쓰는 B를 숨기지 않는다', async (t) => {
  const p = 판(t), 회사 = { officialUrl: 'https://corp.kr/' };
  fs.writeFileSync(path.join(p.판폴더, '261204-ACADEMY-a.md'), '- 수집카드:benchmark:1\n');
  p.스냅샷(1, [항목(1, 회사), 항목(2, 회사)]);
  const r = await 요약본(p);
  assert.deepEqual([r.보임, r.제외['판에 인용됨']], [['benchmark:2'], 1]);
});

test('카드별 복구 순번: 8번 복구 기록은 10번 실패 줄을 덮지 않고, 더 옛 실패 줄은 실제 복구 순번(8)으로 되살린다', async (t) => {
  for (const [줄순번, 근거, 순번] of [[10, '실패', 10], [8, '확인됨', 8], [7, '확인됨', 8]]) {
    const p = 판(t);
    p.스냅샷(7, [], [], '2026-12-04', 실패들(1));
    p.스냅샷(8, [항목(1)]);
    p.스냅샷(11, [항목(2)]);
    줄쓰기(p, 카드줄(1, { 근거상태: '실패', 수집순번: 줄순번 }));
    await p.돌림();
    assert.deepEqual([p.장부().evidence['benchmark:1'].근거상태, p.장부().evidence['benchmark:1'].seq], ['확인됨', 8]);
    assert.deepEqual([p.줄('ACADEMY')[0].근거상태, p.줄('ACADEMY')[0].수집순번], [근거, 순번], `줄 ${줄순번}`);
  }
});

test('같은 값 재확인: 7번 확인 줄이 10번 재확인으로 10이 되어, 8번 실패만 본 PC가 덮지 못한다', async (t) => {
  const 앞선 = 판(t);
  앞선.스냅샷(7, [항목(1)]);
  await 앞선.돌림();
  const 앞 = 앞선.줄('ACADEMY')[0];
  앞선.스냅샷(10, [항목(1)]);
  const r = await 앞선.돌림();
  assert.deepEqual([r.줄갱신.length, r.근거갱신.length], [0, 0]);
  assert.deepEqual(앞선.줄('ACADEMY'), [{ ...앞, 수집순번: 10 }], '순번만 나아간다');
  const 글 = 앞선.글('ACADEMY');
  await 앞선.돌림();
  assert.equal(앞선.글('ACADEMY'), 글);
  const 뒤 = 판(t);
  뒤.스냅샷(8, [], [], '2026-12-04', 실패들(1));
  뒤.스냅샷(11, [항목(2)]);
  뒤.쓰기('ACADEMY.jsonl', 글);
  await 뒤.돌림();
  assert.deepEqual([뒤.줄('ACADEMY')[0].근거상태, 뒤.줄('ACADEMY')[0].수집순번], ['확인됨', 10]);
});

test('요약: 11번 스냅샷의 미확인을 장부의 옛 9번 복구가 확인됨으로 바꾸지 않고, 남은 실패는 미확인으로 풀리지 않는다', async (t) => {
  const p = 판(t);
  p.스냅샷(8, [], [], '2026-12-04', 실패들(1, 2));
  p.스냅샷(9, [항목(1)]);
  p.스냅샷(11, [항목(1, { 근거상태: '미확인' }), 항목(2, { 근거상태: '미확인' })]);
  const r = await 요약본(p);
  assert.deepEqual([r.구현가능.length, r.조사필요.map((x) => [x.수집카드, x.근거상태]), r.제외['근거 실패']], [0, [['benchmark:1', '미확인']], 1]);
  // 실패를 놓치고 복구를 본 다른 PC의 10번 줄이 있으면 8번 실패는 풀린 것이다
  줄쓰기(p, 카드줄(2, { 수집순번: 10 }));
  assert.deepEqual((await 요약본(p)).조사필요.map((x) => [x.수집카드, x.근거상태]).sort(), [['benchmark:1', '미확인'], ['benchmark:2', '미확인']]);
});

test('요청 마감: 출처가 둘로 늘어도 버린 근거가 남아 있으면 evidence-shortage 요청을 닫지 않는다', async (t) => {
  const p = 판(t);
  줄쓰기(p, 카드줄(1), 카드줄(2), 카드줄(3, { 유호님결정: '안 씀' }));
  큐놓기(p, 요청꼴());
  const 장 = (...번호) => fs.writeFileSync(path.join(p.판폴더, '261204-ACADEMY-a.md'), `# 장\n\n- 상태: 설계중\n- 부서: ACADEMY\n- 만든날: 2026-12-04\n\n## 근거\n\n${번호.map((n) => `- https://www.product${n}.kr/app?v=1`).join('\n')}\n\n## 기록\n\n- 2026-12-04 09:00 기획: 설계중 — 새로\n`);
  장(1, 2, 3);
  assert.deepEqual([(await p.돌림()).마감.length, 큐상태(p)], [0, ['open']]);
  장(1, 2);
  assert.deepEqual([(await p.돌림()).마감.length, 큐상태(p)], [1, ['answered']]);
});

test('같은 실패 재확인: 7번 실패 줄이 10번 재실패로 10이 되어, 8번 복구만 본 PC가 덮지 못한다', async (t) => {
  const 앞선 = 판(t);
  앞선.스냅샷(7, [], [], '2026-12-04', 실패들(1));
  줄쓰기(앞선, 카드줄(1, { 근거상태: '실패', 수집순번: 7 }));
  앞선.스냅샷(10, [], [], '2026-12-04', 실패들(1));
  const r = await 앞선.돌림();
  assert.equal(r.근거갱신.length, 0);
  assert.deepEqual(r.순번갱신, [{ 부서: 'ACADEMY', 수집카드: 'benchmark:1', 수집순번: 10 }]);
  assert.deepEqual(앞선.줄('ACADEMY'), [카드줄(1, { 근거상태: '실패', 수집순번: 10 })], '순번만 나아간다');
  const 글 = 앞선.글('ACADEMY');
  await 앞선.돌림();
  assert.equal(앞선.글('ACADEMY'), 글);
  const 뒤 = 판(t);
  뒤.스냅샷(7, [], [], '2026-12-04', 실패들(1));
  뒤.스냅샷(8, [항목(1)]);
  뒤.스냅샷(11, [항목(2)]);
  뒤.쓰기('ACADEMY.jsonl', 글);
  await 뒤.돌림();
  const 줄 = 뒤.줄('ACADEMY').find((o) => o.수집카드 === 'benchmark:1');
  assert.deepEqual([줄.근거상태, 줄.수집순번], ['실패', 10]);
});

test('요약: 수집함의 실패 줄은 더 새 스냅샷의 미확인으로 되살아나지 않고, 확인됨으로만 되살아난다(동기화와 같다)', async (t) => {
  for (const [근거, 보임, 실패수, 뒤줄] of [['미확인', [], 1, '실패'], ['확인됨', ['benchmark:1'], 0, '확인됨']]) {
    const p = 판(t);
    p.스냅샷(11, [항목(1, { 근거상태: 근거 })]);
    줄쓰기(p, 카드줄(1, { 근거상태: '실패', 수집순번: 10 }));
    const r = await 요약본(p);
    assert.deepEqual([r.보임, r.제외['근거 실패']], [보임, 실패수], 근거);
    await p.돌림();
    assert.equal(p.줄('ACADEMY')[0].근거상태, 뒤줄);
    assert.deepEqual((await 요약본(p)).보임, 보임, '동기화 뒤에도 같다');
  }
});

test('요청 마감: 수집 카드를 명시했어도 장에 버린 근거가 남아 있으면 evidence- 요청을 닫지 않는다', async (t) => {
  const p = 판(t);
  줄쓰기(p, 카드줄(1), 카드줄(2), 카드줄(3, { 유호님결정: '안 씀' }));
  큐놓기(p, 요청꼴({ 수집카드: 'benchmark:1' }));
  const 장 = (...번호) => fs.writeFileSync(path.join(p.판폴더, '261204-ACADEMY-a.md'), `# 장\n\n- 상태: 설계중\n- 부서: ACADEMY\n- 만든날: 2026-12-04\n\n## 근거\n\n${번호.map((n) => `- https://www.product${n}.kr/app?v=1`).join('\n')}\n\n## 기록\n\n- 2026-12-04 09:00 기획: 설계중 — 새로\n`);
  장(1, 2, 3);
  assert.deepEqual([(await p.돌림()).마감.length, 큐상태(p)], [0, ['open']]);
  장(1, 2);
  assert.deepEqual([(await p.돌림()).마감.map((x) => x.수집카드), 큐상태(p)], [['benchmark:1'], ['answered']]);
  // reasonKey가 evidence-가 아닌 요청(gap-missing 등)도 명시 카드가 맞더라도 장에 해당 결함이나 버린 근거가 남아 있으면 닫지 않는다
  큐놓기(p, 요청꼴({ reasonKey: 'gap-missing', 수집카드: 'benchmark:1' }));
  장(1, 2, 3);
  assert.deepEqual([(await p.돌림()).마감.length, 큐상태(p)], [0, ['open']]);
});

test('v1은 부서를 6키로 옮기고 v2와 v3는 각자 분해표 형식으로 수집함에 잇는다', async (t) => {
  const p = 판(t);
  const { 구스냅샷꼴, 허용스냅샷꼴 } = require('../tools/lib/오리진스냅샷.cjs');
  assert.deepEqual([...허용스냅샷꼴], ['synk-origin-benchmark/v1', 'synk-origin-benchmark/v2', 'synk-origin-benchmark/v3']);
  const 옛 = (n, dept, 덧 = {}) => 항목(n, { dept, depts: [dept], teardown: { ...항목(n).teardown, 대상부서: [dept] }, ...덧 });
  const items = [옛(1, 'LAB'), 옛(2, 'PATH'), 옛(3, 'PULSE', { title: '버추얼 아이돌 팬덤 앱' }), 옛(4, 'PULSE', { title: '무언가 제품' }), 옛(5, 'SHIFT')];
  // v1은 옛 4키 · 옛 셈 칸(frozenDropped 없음) · v1 꼴로 낸 해시다
  const contentHash = 내용해시({ items, suppressed: [], failed: [], schema: 구스냅샷꼴 });
  const v1 = { schema: 구스냅샷꼴, seq: 1, exportedAt: new Date(지금).toISOString(), contentHash, items, suppressed: [], failed: [],
    counts: { totalCards: 5, items: 5, adopted: 0, passed: 5, suppressed: 0, failedAdopted: 0, unclassified: 0 } };
  assert.equal(오리진스냅샷검사(v1).까닭, null, 'v1을 받는다');
  assert.equal(오리진스냅샷검사({ ...v1, contentHash: 내용해시({ items, suppressed: [], failed: [] }) }).까닭, 'HASH_MISMATCH', '해시는 스냅샷 자신의 꼴로 대조한다');
  for (const schema of [v2스냅샷꼴, 스냅샷꼴]) assert.equal(오리진스냅샷검사({ ...v1, schema }).까닭, 'ITEM_DEPT', schema);
  assert.equal(오리진스냅샷검사({ ...v1, items: [항목(9)], counts: { ...v1.counts, items: 1 } }).까닭, 'ITEM_DEPT', 'v1 꼴이면 새 키를 받지 않는다');
  fs.mkdirSync(path.join(p.원천, '2026-12-04'), { recursive: true });
  fs.writeFileSync(path.join(p.원천, '2026-12-04', `오리진-000001-${contentHash.slice(0, 12)}.json`), JSON.stringify(v1));
  const r = await p.돌림();
  assert.deepEqual(r.유입.map((x) => [x.수집카드, x.부서]), [['benchmark:1', 'ACADEMY'], ['benchmark:2', 'LIFE'], ['benchmark:3', 'ARTIST'], ['benchmark:5', 'SHIFT']]);
  assert.equal(r.제외['부서 모름'], 1, '좁혀지지 않는 PULSE는 들이지 않는다');
  for (const k of ['LAB', 'PATH', 'PULSE']) assert.equal(p.글(k), '', `옛 ${k}.jsonl을 만들지 않는다`);
  // 이어서 온 v2(6키, frozenDropped 필수)는 그대로 들인다
  p.스냅샷(2, [항목(6, { dept: 'MARKETING', depts: ['MARKETING'] })]);
  const r2 = await p.돌림();
  assert.deepEqual(r2.유입.map((x) => [x.수집카드, x.부서]), [['benchmark:6', 'MARKETING']]);
  assert.equal(p.줄('MARKETING').length, 1);
  const v2 = JSON.parse(fs.readFileSync(fs.readdirSync(path.join(p.원천, '2026-12-04')).map((n) => path.join(p.원천, '2026-12-04', n)).find((f) => f.includes('000002')), 'utf8'));
  const { frozenDropped, ...셈 } = v2.counts;
  assert.equal(frozenDropped, 0);
  assert.equal(오리진스냅샷검사({ ...v2, counts: 셈 }).까닭, 'COUNTS', 'v2는 frozenDropped가 꼭 있어야 한다');

  const 새 = 출처항목(7, { 대상부서: ['CONTENTS'] }, { dept: 'CONTENTS', depts: ['CONTENTS'] });
  const 파일 = p.새스냅샷(3, [새]);
  const v3 = JSON.parse(fs.readFileSync(파일, 'utf8'));
  assert.equal(v3.schema, 스냅샷꼴);
  assert.equal(오리진스냅샷검사({ ...v3, counts: 셈 }).까닭, 'COUNTS', 'v3에도 frozenDropped가 필요하다');
  assert.deepEqual((await p.돌림()).유입.map((x) => [x.수집카드, x.부서, x.근거상태]), [[새.id, 'CONTENTS', '확인됨']]);
});

test('[검수 P1-8] PC 수신 동결: v1(구판 서버는 동결을 거르지 않았다)과 v2 모두 장기 하드웨어 항목을 수집함에 넣지 않고 frozenDropped로 센다. 음성 대화 앱은 들인다', async (t) => {
  const p = 판(t);
  const { 구스냅샷꼴 } = require('../tools/lib/오리진스냅샷.cjs');
  const 옛 = (n, 덧 = {}) => 항목(n, { dept: 'SHIFT', depts: ['SHIFT'], teardown: { ...항목(n).teardown, 대상부서: ['SHIFT'] }, ...덧 });
  const items = [옛(1, { title: 'AI 집사 기기 시제품' }), 옛(2, { title: '탁상 스피커처럼 쓰는 PC 음성 대화 앱' }), 옛(3, { title: '보통 제품', summary: '스마트 책상 하드웨어 제작' })];
  const contentHash = 내용해시({ items, suppressed: [], failed: [], schema: 구스냅샷꼴 });
  const v1 = { schema: 구스냅샷꼴, seq: 1, exportedAt: new Date(지금).toISOString(), contentHash, items, suppressed: [], failed: [],
    counts: { totalCards: 3, items: 3, adopted: 0, passed: 3, suppressed: 0, failedAdopted: 0, unclassified: 0 } };
  fs.mkdirSync(path.join(p.원천, '2026-12-04'), { recursive: true });
  fs.writeFileSync(path.join(p.원천, '2026-12-04', `오리진-000001-${contentHash.slice(0, 12)}.json`), JSON.stringify(v1));
  const r = await p.돌림();
  assert.deepEqual(r.유입.map((x) => x.수집카드), ['benchmark:2']);
  assert.equal(r.frozenDropped, 2);
  assert.equal(r.제외['동결 차단'], 2);
  assert.ok(!/집사|책상/.test(p.글('SHIFT')), '동결 항목은 수집함에 없다');
  // v2도 같다(서버가 놓친 동결 항목이 와도 PC가 막는다)
  p.스냅샷(2, [항목(7, { title: 'AI 작업 책상과 의자' }), 항목(8)]);
  const r2 = await p.돌림();
  assert.deepEqual([r2.유입.map((x) => x.수집카드), r2.frozenDropped], [['benchmark:8'], 1]);
  const 요 = await 연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 });
  assert.ok(![...요.구현가능, ...요.조사필요].some((x) => /책상/.test(x.제목)), '요약 후보에도 동결 항목이 없다');
});

test('[GPT r2 P1-6] 기존 수집함의 장기 하드웨어 줄(동결 전에 들어온 옛 줄)은 요약 후보에도, 요청 마감 근거(명시 카드 · 출처 둘)에도 쓰지 않는다', async (t) => {
  const p = 판(t);
  const 줄 = (n, 제목, 덧 = {}) => JSON.stringify({ 날짜: '2026-12-01', 부서: 'ACADEMY', 수집: 'gpt', 제목, 출처: `https://hw${n}.kr/p/${n}`, 대상: '', 칭찬: '1분 안 첫 정답', 불만: '', 지표: '유지율 40%', 시험: '짧은 퀴즈',
    수집카드: `benchmark:${n}`, 근거상태: '확인됨', 수집순번: 1, ...덧 });
  p.쓰기('ACADEMY.jsonl', [줄(91, 'AI 집사 기기 제작 사례'), 줄(92, 'AI 작업 책상과 의자'), 줄(93, '짧은 퀴즈 앱 유지율')].join('\n') + '\n');
  assert.equal(연계.줄동결(JSON.parse(줄(91, 'AI 집사 기기 제작 사례'))), true);
  assert.equal(연계.줄동결(JSON.parse(줄(93, '짧은 퀴즈 앱 유지율'))), false);
  const 요 = await 연계.요약({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더 });
  const 후보 = [...요.구현가능, ...요.조사필요].map((x) => x.수집카드);
  assert.deepEqual(후보, ['benchmark:93']);
  assert.equal(요.제외['동결 차단'], 2);
  // 요청 마감: 동결 줄을 명시한 요청은 열린 채로 두고, 동결 줄 둘로는 「출처 둘」 마감도 하지 않는다.
  큐놓기(p, 요청꼴({ 질문: '동결 카드 명시', 수집카드: 'benchmark:91' }), 요청꼴({ cardId: '261204-ACADEMY-b', 질문: '짧은 퀴즈 하드웨어', 핵심어: ['집사', '책상'] }));
  p.스냅샷(1, []);
  const r = await p.돌림();
  assert.deepEqual([r.마감.length, 큐상태(p)], [0, ['open', 'open']]);
  // 대조: 성한 줄을 명시한 요청은 닫힌다.
  const q = 판(t);
  q.쓰기('ACADEMY.jsonl', 줄(93, '짧은 퀴즈 앱 유지율') + '\n');
  큐놓기(q, 요청꼴({ 질문: '성한 카드 명시', 수집카드: 'benchmark:93' }));
  q.스냅샷(1, []);
  await q.돌림();
  assert.deepEqual(큐상태(q), ['answered']);
});

/* ── GPT 6.2 r3(2026-12-07) ── */

test('[r3 P1-2] 정상 해시의 구 v1 스냅샷 출처에 SAMLResponse가 붙어 있어도 수집함 줄의 출처는 안전URL로 정제해 저장한다(v1 · v2 모두)', async (t) => {
  const p = 판(t);
  const { 구스냅샷꼴 } = require('../tools/lib/오리진스냅샷.cjs');
  const 옛 = (n, 덧 = {}) => 항목(n, { dept: 'LAB', depts: ['LAB'], teardown: { ...항목(n).teardown, 대상부서: ['LAB'] }, ...덧 });
  const items = [옛(1, { url: 'https://www.sso1.kr/app?v=1&SAMLResponse=PHNhbWxQ&RelayState=rs1' }), 옛(2, { url: null, officialUrl: 'https://sso2.kr/home?SAMLResponse=PHNhbWxR&id=7' })];
  const contentHash = 내용해시({ items, suppressed: [], failed: [], schema: 구스냅샷꼴 });
  const v1 = { schema: 구스냅샷꼴, seq: 1, exportedAt: new Date(지금).toISOString(), contentHash, items, suppressed: [], failed: [],
    counts: { totalCards: 2, items: 2, adopted: 0, passed: 2, suppressed: 0, failedAdopted: 0, unclassified: 0 } };
  assert.equal(오리진스냅샷검사(v1).까닭, null, '정상 해시의 v1이다');
  fs.mkdirSync(path.join(p.원천, '2026-12-04'), { recursive: true });
  fs.writeFileSync(path.join(p.원천, '2026-12-04', `오리진-000001-${contentHash.slice(0, 12)}.json`), JSON.stringify(v1));
  const r = await p.돌림();
  assert.deepEqual(r.유입.map((x) => x.출처), ['https://www.sso1.kr/app?v=1', 'https://sso2.kr/home?id=7']);
  // v2도 같은 길이다.
  p.스냅샷(2, [항목(3, { url: 'https://www.sso3.kr/app?v=1&SAMLResponse=PHNhbWxS' })]);
  await p.돌림();
  const 글 = p.글('ACADEMY');
  assert.ok(!/SAMLResponse|RelayState|PHNhbWx/i.test(글), 글);
  assert.deepEqual(p.줄('ACADEMY').map((o) => o.출처), ['https://www.sso1.kr/app?v=1', 'https://sso2.kr/home?id=7', 'https://www.sso3.kr/app?v=1']);
});

test('[r3 P1-6] 분해표.핵심흐름에만 하드웨어 제작이 든 옛 줄은 수집연계 요약과 RSI 사전채점 모두 동결이고, 요청 마감 관문에는 동결 줄을 뺀 수집함만 넘긴다', async (t) => {
  const p = 판(t);
  const 동결줄 = 카드줄(2, { 분해표: { 핵심흐름: 'AI 집사 기기 제작 → 판매', 첫가치체감: '', 전환장치: '', 검증수치: '', 한계주의: '' } });
  assert.equal(연계.줄동결(동결줄), true, '분해표 중첩 글을 보지 않았다');
  const 부서정의 = require('../tools/lib/부서정의.cjs');
  assert.equal(부서정의.줄동결({ 제목: '보통', 분해표: { 한계: ['괜찮음', { 값: '전용 기기 출시 예정' }] } }), true, '배열 · {값} 중첩도 본다');
  줄쓰기(p, 카드줄(1), 동결줄);
  // RSI 사전채점(오리진RSI.js)도 같은 줄을 동결로 뺀다.
  const RSI = require('../tools/lib/오리진RSI.js');
  const 채점 = RSI.후보사전채점({ 원천: p.원천, 수집함: p.수집함, 판: p.판폴더, 자산: path.join(p.dir, '자산') });
  const 채점후보 = [...채점.구현가능, ...채점.조사필요].map((x) => x.수집카드);
  assert.ok(!채점후보.includes('benchmark:2'), `RSI 사전채점이 분해표 동결 줄을 ${JSON.stringify(채점후보)}로 올렸다`);
  assert.ok(채점후보.includes('benchmark:1'));
  assert.equal(채점.제외['동결'], 1);
  const 요 = await 요약본(p);
  assert.deepEqual(요.보임, ['benchmark:1']);
  // 요청 마감: 장이 줄 1 · 2를 근거로 인용해도, 2가 동결이면 관문은 근거 하나로 보아 evidence-shortage 요청을 닫지 않는다.
  큐놓기(p, 요청꼴());
  const 장 = (...번호) => fs.writeFileSync(path.join(p.판폴더, '261204-ACADEMY-a.md'), `# 장\n\n- 상태: 설계중\n- 부서: ACADEMY\n- 만든날: 2026-12-04\n\n## 근거\n\n${번호.map((n) => `- https://www.product${n}.kr/app?v=1`).join('\n')}\n\n## 기록\n\n- 2026-12-04 09:00 기획: 설계중 — 새로\n`);
  장(1, 2);
  assert.deepEqual([(await p.돌림()).마감.length, 큐상태(p)], [0, ['open']], '동결 줄을 인용한 카드가 요청을 gate로 닫았다');
  // 대조: 성한 줄 둘이면 닫힌다.
  줄쓰기(p, 카드줄(1), 동결줄, 카드줄(3));
  장(1, 3);
  assert.deepEqual([(await p.돌림()).마감.length, 큐상태(p)], [1, ['answered']]);
});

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
const { 스냅샷꼴, 내용해시, 오리진스냅샷검사 } = require('../tools/lib/오리진스냅샷.cjs');

const 도구 = path.resolve(__dirname, '../tools/오리진수집연계.js');
const 지금 = Date.UTC(2026, 11, 4, 3, 0);
const 칸16 = ['날짜', '부서', '수집', '제목', '출처', '대상', '칭찬', '불만', '지표', '시험', '수집카드', '유호님결정', '근거상태', '사전점수', '분해표', '수집순번'];

function 판(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-link-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 원천 = path.join(dir, '원천'), 문서뿌리 = path.join(dir, 'repo'), 수집함 = path.join(문서뿌리, 'docs', '오리진', '수집함'), 판폴더 = path.join(문서뿌리, 'docs', '오리진', '판');
  for (const d of [원천, 수집함, 판폴더]) fs.mkdirSync(d, { recursive: true });
  const 스냅샷 = (seq, items, suppressed = [], 날 = '2026-12-04', failed = []) => {
    const contentHash = 내용해시({ items, suppressed, failed });
    const v = { schema: 스냅샷꼴, seq, exportedAt: new Date(지금 + seq).toISOString(), contentHash, items, suppressed, failed,
      counts: { totalCards: 9, items: items.length, adopted: 0, passed: 0, suppressed: suppressed.length, failedAdopted: 0, unclassified: 0, frozenDropped: 0 } };
    assert.equal(오리진스냅샷검사(v).까닭, null);
    fs.mkdirSync(path.join(원천, 날), { recursive: true });
    const f = path.join(원천, 날, `오리진-${String(seq).padStart(6, '0')}-${contentHash.slice(0, 12)}.json`);
    fs.writeFileSync(f, JSON.stringify(v));
    return f;
  };
  return {
    dir, 원천, 문서뿌리, 수집함, 판폴더, 스냅샷,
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

test('v1 · v2 듀얼 리드: v1 스냅샷(옛 4키)은 LAB → ACADEMY, PATH → LIFE로, PULSE는 핵심말로 좁혀질 때만 옮겨 들이고, v2는 6키 그대로 들인다', async (t) => {
  const p = 판(t);
  const { 구스냅샷꼴, 허용스냅샷꼴 } = require('../tools/lib/오리진스냅샷.cjs');
  assert.deepEqual([...허용스냅샷꼴], ['synk-origin-benchmark/v1', 'synk-origin-benchmark/v2']);
  const 옛 = (n, dept, 덧 = {}) => 항목(n, { dept, depts: [dept], teardown: { ...항목(n).teardown, 대상부서: [dept] }, ...덧 });
  const items = [옛(1, 'LAB'), 옛(2, 'PATH'), 옛(3, 'PULSE', { title: '버추얼 아이돌 팬덤 앱' }), 옛(4, 'PULSE', { title: '무언가 제품' }), 옛(5, 'SHIFT')];
  // v1은 옛 4키 · 옛 셈 칸(frozenDropped 없음) · v1 꼴로 낸 해시다
  const contentHash = 내용해시({ items, suppressed: [], failed: [], schema: 구스냅샷꼴 });
  const v1 = { schema: 구스냅샷꼴, seq: 1, exportedAt: new Date(지금).toISOString(), contentHash, items, suppressed: [], failed: [],
    counts: { totalCards: 5, items: 5, adopted: 0, passed: 5, suppressed: 0, failedAdopted: 0, unclassified: 0 } };
  assert.equal(오리진스냅샷검사(v1).까닭, null, 'v1을 받는다');
  assert.equal(오리진스냅샷검사({ ...v1, contentHash: 내용해시({ items, suppressed: [], failed: [] }) }).까닭, 'HASH_MISMATCH', '해시는 스냅샷 자신의 꼴로 대조한다');
  assert.equal(오리진스냅샷검사({ ...v1, schema: 스냅샷꼴 }).까닭, 'ITEM_DEPT', 'v2 꼴이면 옛 키를 받지 않는다');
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

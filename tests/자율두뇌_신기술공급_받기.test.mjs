// CORTEX 실전 폐루프 트랙 2(2026-12-12): synk-auto-1 자율 두뇌(origin-autonomy) · 신기술 레이더(frontier-radar)의 자동 공급기 2종과
// 작업.mjs 배선, PC 받기(autonomy/ · frontier/ 수신)를 실제 엔진 · 관문까지 엔드투엔드로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 자율공급 = path.join(REPO, 'tools', '오리진자율공급.mjs');
const 후보공급 = path.join(REPO, 'tools', '신기술후보공급.mjs');
const 엔진 = path.join(REPO, 'tools', '오리진자율엔진.mjs');
const 관문 = path.join(REPO, 'tools', '기술흡수관문.mjs');
const imp = (f) => import(pathToFileURL(f).href);
const tmp = (t, name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `loop2-${name}-`)); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const 노드 = (args, o = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', windowsHide: true, ...o });
const 쓰기 = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const 폴더링크 = (target, link) => fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
/** 파일 심볼릭 링크(Windows 권한이 없으면 null). */
const 파일링크 = (target, link) => { try { fs.symlinkSync(target, link, 'file'); return true; } catch (e) { if (['EPERM', 'EACCES'].includes(e.code)) return null; throw e; } };

const 지금 = Date.parse('2026-12-12T00:30:00Z'); // 서울 2026-12-12 09:30
const 날 = (n) => new Date(지금 + 9 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);

// 원천에 섞어 두고 출력에 한 바이트도 나오면 안 되는 개인정보 · 원문
const 비밀 = { email: 'leak.person@example.com', phone: '010-1234-5678', url: 'https://secret.example.org/private/abc', 원문: '고객원문_절대복사금지_XYZ' };

/** 공개 원천을 담은 가짜 저장소(docs만). */
function 원천저장소(t) {
  const repo = tmp(t, 'repo');
  const 판 = path.join(repo, 'docs', '오리진', '판');
  쓰기(path.join(판, '261205-SHIFT-deployed-one.md'), [
    '# 반영된 장 하나', '', '- 상태: 반영됨', '- 부서: SHIFT', '- 크기: 작음', '- 차례: 2', '- 만든날: 2026-12-05',
    '- 결과: https://synk.im/x/ · experiences/demo-one/ (커밋 abc1234)', '- 검수: 통과', '- 유호님: ', '',
    '## 한 문장', '', `본문에는 ${비밀.원문}과 ${비밀.email}이 있지만 옮기면 안 된다.`, '',
    '## 만들 것', '', '- `tools/demo/one.js`와 `experiences/demo-one/index.html`을 고친다. 주소 `https://example.com/a/b`는 경로가 아니다.', '',
    '## 기록', '',
    '- 2026-12-05 09:00 기획: 기획됨 — 글: 처음',
    '- 2026-12-06 10:00 구현: 만드는중 — 글: 집음',
    '- 2026-12-06 11:30 구현 · 네온: 반영됨 — 검수 「통과」 결과 「experiences/demo-one/」',
  ].join('\n'));
  쓰기(path.join(판, '261210-ACADEMY-planned-a.md'), ['# 기획된 장 A', '', '- 상태: 기획됨', '- 부서: ACADEMY', '- 크기: 중간', '- 차례: 1', '- 만든날: 2026-12-10', '', '## 한 문장', '', `기획 본문 ${비밀.원문}`].join('\n'));
  쓰기(path.join(판, '261211-LIFE-planned-b.md'), ['# 기획된 장 B', '', '- 상태: 기획됨', '- 부서: LIFE', '- 크기: 작음', '- 차례: 3', ''].join('\n'));
  쓰기(path.join(판, '261201-ALL-dropped.md'), ['# 버린 장', '', '- 상태: 버림', '- 부서: ALL', ''].join('\n'));
  쓰기(path.join(판, 'README.md'), '# 판\n- 상태: 반영됨\n');
  const 줄 = (o) => JSON.stringify(o);
  const 수집함 = path.join(repo, 'docs', '오리진', '수집함');
  쓰기(path.join(수집함, 'SHIFT.jsonl'), [
    줄({ 날짜: 날(1), 부서: 'SHIFT', 제목: 'AgentKit — 코드 리뷰 AI 에이전트 도구', 출처: 'https://agentkit.dev/launch', 칭찬: `설치 즉시 PR을 고친다. 문의 ${비밀.email} ${비밀.phone} ${비밀.url}`, 수집카드: 'benchmark:agentkit', 근거상태: '확인됨', 사전점수: 80 }),
    줄({ 날짜: 날(2), 부서: 'SHIFT', 제목: 'VisionGlass — AI 스마트 글래스 하드웨어', 출처: 'https://www.visionglass.io/', 칭찬: '안경형 기기로 실시간 번역', 수집카드: 'benchmark:visionglass', 근거상태: '확인됨', 사전점수: 90 }),
    줄({ 날짜: 날(1), 부서: 'SHIFT', 제목: 'LowScore AI 영상 도구', 출처: 'https://low.example/', 칭찬: '점수 미달', 수집카드: 'benchmark:low', 근거상태: '확인됨', 사전점수: 60 }),
    줄({ 날짜: 날(1), 부서: 'SHIFT', 제목: 'Unverified AI 도구', 출처: 'https://unv.example/', 칭찬: '미확인', 수집카드: 'benchmark:unv', 근거상태: '미확인', 사전점수: 95 }),
    줄({ 날짜: 날(40), 부서: 'SHIFT', 제목: 'OldModel — 오래된 AI 모델', 출처: 'https://old.example/', 칭찬: '오래됨', 수집카드: 'benchmark:old', 근거상태: '확인됨', 사전점수: 99 }),
    '{깨진 줄',
  ].join('\n'));
  쓰기(path.join(수집함, 'ACADEMY.jsonl'), [
    줄({ 날짜: 날(3), 부서: 'ACADEMY', 제목: '단어장 앱의 연속 기록', 출처: 'https://www.reddit.com/r/x/', 칭찬: '매일 접속', 근거상태: '확인됨', 사전점수: 75 }),
    줄({ 날짜: 날(20), 부서: 'ACADEMY', 제목: '14일 밖 카드', 출처: 'https://www.reddit.com/r/y/', 근거상태: '확인됨', 사전점수: 40 }),
  ].join('\n'));
  const 카드 = path.join(repo, 'docs', '참고카드', '카드');
  쓰기(path.join(카드, `${날(5)}_SoundPick_효과음.md`), ['---', '제목: SoundPick — AI가 효과음을 골라 주는 도구', '공유일: x', '종류: 도구·서비스', '한줄: 장면 설명을 넣으면 효과음 후보를 고른다', '링크: https://soundpick.ai/', '---', '', '## 무엇인가', '본문'].join('\n'));
  쓰기(path.join(카드, `${날(6)}_색감참고.md`), ['---', '제목: 두 색 포인트 — 색보다 자리', '종류: 디자인 참고', '한줄: 디자인 참고', '---'].join('\n'));
  쓰기(path.join(카드, `${날(45)}_옛도구.md`), ['---', '제목: 옛 AI 도구', '종류: 도구·서비스', '한줄: 오래됨', '---'].join('\n'));
  return repo;
}

/** RSI 스냅샷 폴더: 옛 날짜 하나와 최신 날짜 하나. */
function rsi폴더(t) {
  const d = tmp(t, 'rsi');
  쓰기(path.join(d, '2026-12-11.json'), JSON.stringify({ 기준날: '2026-12-11', 일수: 14, 수집: { 항목: [{ id: '옛것', 상태: '정상', 경과일: 1 }] } }));
  쓰기(path.join(d, '2026-12-12.json'), JSON.stringify({
    기준날: '2026-12-12', 일수: 14,
    수집: { 항목: [{ id: '수요', 이름: `수요 스캔 ${비밀.email}`, 상태: '정상', 경과일: 0.3 }, { id: '메일', 상태: '문제', 경과일: 2 }, { id: '오리진원천', 상태: '문제', 경과일: 5 }, { id: 'tools/x.js', 상태: '문제' }] },
    속도: { 크레딧작업: { 상태: '측정됨', 실패목록: [{ 작업: '주간레이더', 상태: '실패', 이유: `키 ${비밀.phone}` }, { 작업: '주간레이더', 상태: '키없음' }, { 작업: 'GPT워커', 상태: '실패' }] } },
  }));
  쓰기(path.join(d, 'workspace-decisions.json'), '{}');
  return d;
}

const 해시12 = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 12);
const 비밀없음 = (글, 더 = []) => { for (const s of [...Object.values(비밀), ...더]) assert.ok(!글.includes(s), `출력에 원문 · 개인정보가 섞였다: ${s}`); };

// ---------- 1. 오리진자율공급 ----------

test('오리진자율공급: 판 · 수집함 · RSI 스냅샷으로 만든 입력이 실제 오리진자율엔진 돌리기를 dropped 0으로 통과하고 원문 · 개인정보는 0바이트다', async (t) => {
  const repo = 원천저장소(t), rsi = rsi폴더(t), out = path.join(tmp(t, 'out'), 'feed.json');
  const r = 노드([자율공급, '--저장소', repo, '--rsi', rsi, '--출력', out, '--현재', String(지금), '--json']);
  assert.equal(r.status, 0, r.stderr);
  const 요약 = JSON.parse(r.stdout);
  assert.equal(요약.ok, true);
  const 글 = fs.readFileSync(out, 'utf8');
  const feed = JSON.parse(글);
  비밀없음(글, ['AgentKit', 'agentkit.dev', '반영된 장 하나', '기획된 장 A', '매일 접속', 'reddit']);
  assert.equal(feed.schema, 'synk-origin-autonomy-feed/v1');
  assert.deepEqual(Object.keys(feed).filter((k) => ['schema', 'generatedAt', 'metrics', 'reactions', 'cards', 'originalCards', 'comprehension', 'departments', 'summary'].includes(k)).length, 9);
  assert.deepEqual([feed.reactions, feed.cards, feed.comprehension, feed.metrics.member_k_anon_metrics], [[], [], {}, []]);
  assert.deepEqual(feed.summary, { boardCards: 4, deployedSnapshots: 1, plannedCards: 2, inboxConfirmed14d: 4, rsiMetricsCount: 3 });
  // ① 반영됨 장 → 엔진이 원본 스냅샷으로 보는 모양
  const { isDeployedOriginalCard } = await imp(엔진);
  assert.equal(feed.originalCards.length, 1);
  const o = feed.originalCards[0];
  assert.ok(isDeployedOriginalCard(o));
  assert.deepEqual(o, { cardId: `card-${해시12('261205-SHIFT-deployed-one')}`, cardRole: 'original', status: 'DEPLOYED', isDeployedSnapshot: true, dept: 'SHIFT', size: '작음', deployedAt: '2026-12-06T02:30:00.000Z', targetFiles: ['experiences/demo-one', 'experiences/demo-one/index.html', 'tools/demo/one.js'] });
  assert.deepEqual(feed.plannedCards.map((x) => [x.cardId, x.dept, x.size, x.order]), [[`card-${해시12('261210-ACADEMY-planned-a')}`, 'ACADEMY', '중간', 1], [`card-${해시12('261211-LIFE-planned-b')}`, 'LIFE', '작음', 3]]);
  // ② RSI: 최신 스냅샷만, 성역 · 경로 이름은 빼고 숫자만
  assert.deepEqual(feed.metrics.internal_ops_metrics.map((x) => [x.task_signature, x.error_count, x.sample_count]), [[`rsi_collect_h_${해시12('수요')}`, 0, 1], [`rsi_collect_h_${해시12('메일')}`, 1, 1], [`rsi_credit_h_${해시12('주간레이더')}`, 2, 2]]);
  assert.ok(feed.metrics.internal_ops_metrics.every((x) => x.metric_date === '2026-12-12' && x.window_hours === 336));
  // ③ 수집함: 14일 안 확인됨 건수 · 평균만
  assert.deepEqual(feed.departmentsSummary.SHIFT, { confirmed14d: 3, avgPriorScore: 76.7 }, '미확인 · 14일 밖은 빼고 점수와 상관없이 센다');
  assert.deepEqual(feed.departmentsSummary.ACADEMY, { confirmed14d: 1, avgPriorScore: 75 });
  assert.deepEqual(feed.departmentsSummary.LIFE, { confirmed14d: 0, avgPriorScore: null });
  // 실제 엔진(드라이런: 원장 · 로그를 쓰지 않는다)
  const ledger = path.join(tmp(t, 'ledger'), 'l.json');
  const e = 노드([엔진, '돌리기', '--입력', out, '--드라이런', '--json'], { env: { ...process.env, SYNK_ORIGIN_AUTONOMY_LEDGER: ledger, SYNK_AGENT_LOOP_V1: '', SYNK_ORIGIN_AUTONOMY_V3: '' } });
  assert.equal(e.status, 0, e.stderr);
  const j = JSON.parse(e.stdout.trim().split('\n').at(-1));
  assert.equal(j.mode, 'autonomous');
  assert.ok(Array.isArray(j.decisions));
  assert.deepEqual(j.dropped, [], '집계 행이 엔진의 허용 칸 · 개인정보 검사를 모두 통과한다');
});

test('오리진자율공급: RSI 폴더가 없으면 조용히 빈 지표, 출력 자리나 그 폴더가 링크면 끝 코드 2로 거부한다', (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'out');
  const r = 노드([자율공급, '--저장소', repo, '--rsi', path.join(d, '없는폴더'), '--현재', String(지금), '--json']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).summary.rsiMetricsCount, 0);
  const 밖 = tmp(t, 'outside');
  폴더링크(밖, path.join(d, '링크방'));
  assert.equal(노드([자율공급, '--저장소', repo, '--출력', path.join(d, '링크방', 'feed.json')]).status, 2);
  assert.deepEqual(fs.readdirSync(밖), [], '링크 너머에 쓰지 않는다');
  if (파일링크(path.join(밖, 'target.json'), path.join(d, 'feed.json')) === null) return;
  assert.equal(노드([자율공급, '--저장소', repo, '--출력', path.join(d, 'feed.json')]).status, 2);
  assert.equal(fs.existsSync(path.join(밖, 'target.json')), false);
  assert.equal(노드([자율공급, '--저장소']).status, 2, '쓰는 법');
});

// ---------- 2. 신기술후보공급 ----------

test('신기술후보공급: 수집함 · 참고카드 → Fail-Closed 후보 JSON → 실제 기술흡수관문이 REJECTED_WITH_REOPEN · FROZEN_DROP으로 판정하고, 다시 돌려도 중복 공급 0건', async (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'frontier');
  const 후보방 = path.join(d, 'candidates'), 이력 = path.join(d, 'feeder-seen.json');
  const 돌림 = () => 노드([후보공급, '--저장소', repo, '--후보방', 후보방, '--이력', 이력, '--최대', '10', '--현재', String(지금), '--json']);
  const r = 돌림();
  assert.equal(r.status, 0, r.stderr);
  const 결과 = JSON.parse(r.stdout);
  assert.equal(결과.written, 3, '조건(30일 · 확인됨 · 70점 · AI)에 맞는 수집함 둘 + 참고카드 하나');
  assert.deepEqual(결과.scanned, { inbox: 2, refcards: 1 });
  const { PROVEN_METHOD_ANCHORS, RISK_FLAGS } = await imp(관문);
  const 후보들 = fs.readdirSync(후보방).sort().map((n) => ({ n, 글: fs.readFileSync(path.join(후보방, n), 'utf8') }));
  assert.equal(후보들.length, 3);
  const 판정 = {};
  for (const { n, 글 } of 후보들) {
    비밀없음(글);
    const c = JSON.parse(글);
    assert.match(c.assimilation_id, /^radar-20261212-[0-9a-f]{12}$/);
    assert.equal(n, `${c.assimilation_id}.json`);
    assert.equal(c.assimilation_id, c.assimilation_id.trim());
    assert.ok(['video', 'learning', 'design', 'coding'].includes(c.tech_domain));
    assert.equal(c.proven_method_anchor, PROVEN_METHOD_ANCHORS[c.tech_domain][0]);
    assert.equal(c.license_and_tos_verified, false);
    assert.equal(c.distillation_allowed, false);
    for (const k of RISK_FLAGS) assert.equal(c[k], false, k);
    assert.ok(c.summary.length <= 160 && c.candidate_name && c.candidate_version === 'unverified');
    const g = 노드([관문, path.join(후보방, n), '--카나리원장', path.join(d, '활성카나리.json'), '--json']);
    assert.equal(g.status, 3, g.stdout + g.stderr);
    판정[c.candidate_name] = { status: JSON.parse(g.stdout.trim().split('\n').at(-1)).status, c };
  }
  assert.equal(판정.AgentKit.status, 'REJECTED_WITH_REOPEN');
  assert.deepEqual([판정.AgentKit.c.tech_domain, 판정.AgentKit.c.category, 판정.AgentKit.c.candidate_provider_id], ['coding', 'software_model_or_tool', 'agentkit.dev']);
  assert.equal(판정.VisionGlass.status, 'FROZEN_DROP');
  assert.equal(판정.VisionGlass.c.category, 'long_term_hardware');
  assert.equal(판정.SoundPick.status, 'REJECTED_WITH_REOPEN');
  assert.deepEqual([판정.SoundPick.c.tech_domain, 판정.SoundPick.c.radar_source], ['video', 'refcard']);
  // 같은 항목은 다시 공급하지 않는다(관문이 후보를 옮긴 뒤에도)
  for (const { n } of 후보들) fs.rmSync(path.join(후보방, n));
  const r2 = JSON.parse(돌림().stdout);
  assert.deepEqual([r2.written, r2.skippedSeen], [0, 3]);
  assert.deepEqual(fs.readdirSync(후보방), []);
  const seen = JSON.parse(fs.readFileSync(이력, 'utf8'));
  const 키 = crypto.createHash('sha256').update('inbox|benchmark:agentkit', 'utf8').digest('hex').slice(0, 24);
  assert.equal(seen.seen[키].assimilation_id, `radar-20261212-${키.slice(0, 12)}`);
  // 깨진 이력은 옆에 비켜 두고 새로 시작한다(후보방에 같은 이름이 있으면 덮지 않는다)
  fs.writeFileSync(path.join(후보방, `radar-20261212-${키.slice(0, 12)}.json`), '{"keep":true}');
  fs.writeFileSync(이력, '{깨짐');
  const r3 = JSON.parse(돌림().stdout);
  assert.deepEqual([r3.written, r3.skippedExisting, r3.warnings], [2, 1, ['SEEN_FILE_RESET']]);
  assert.equal(fs.readFileSync(path.join(후보방, `radar-20261212-${키.slice(0, 12)}.json`), 'utf8'), '{"keep":true}');
  assert.ok(fs.readdirSync(d).some((n) => n.startsWith('feeder-seen.json.broken-')));
  assert.equal(JSON.parse(돌림().stdout).written, 0);
});

test('신기술후보공급: --최대 상한을 지키고, 후보방 · 그 부모 · 이력이 링크면 끝 코드 2로 거부한다', (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'frontier'), 밖 = tmp(t, 'outside');
  const r = 노드([후보공급, '--저장소', repo, '--후보방', path.join(d, 'c1'), '--최대', '1', '--현재', String(지금), '--json']);
  assert.equal(JSON.parse(r.stdout).written, 1);
  폴더링크(밖, path.join(d, 'linked'));
  assert.equal(노드([후보공급, '--저장소', repo, '--후보방', path.join(d, 'linked'), '--현재', String(지금)]).status, 2);
  assert.equal(노드([후보공급, '--저장소', repo, '--후보방', path.join(d, 'linked', 'candidates'), '--현재', String(지금)]).status, 2, '부모 링크');
  assert.deepEqual(fs.readdirSync(밖), [], '링크 너머에 쓰지 않는다');
  assert.equal(노드([후보공급, '--저장소', repo, '--후보방', path.join(d, 'c2'), '--최대', '0']).status, 2);
  if (파일링크(path.join(밖, 'seen.json'), path.join(d, 'seen.json')) === null) return;
  assert.equal(노드([후보공급, '--저장소', repo, '--후보방', path.join(d, 'c3'), '--이력', path.join(d, 'seen.json'), '--현재', String(지금)]).status, 2);
  assert.equal(fs.existsSync(path.join(밖, 'seen.json')), false);
});

// ---------- 3. 작업.mjs 통합 ----------

/** 서버 맥락: 가짜 리포(docs 원천 + 도구 자리)에 실제 공급기 · 엔진 · 관문을 실행하는 run을 끼운다. */
async function 서버(t, { 공급기 = true, 공급실패 = null, 원천 = true, 머리 = { v: 'abc1234' } } = {}) {
  const { 맥락, 작업표 } = await imp(path.join(REPO, 'tools', '자동화서버', 'lib', '작업.mjs'));
  const d = tmp(t, 'srv');
  const repo = 원천 ? 원천저장소(t) : path.join(d, 'repo');
  const p = { root: d, etc: path.join(d, 'etc'), state: path.join(d, 'state'), runs: path.join(d, 'state', 'runs'), history: path.join(d, 'state', 'history.jsonl'), repo, data: path.join(d, 'data'), exports: path.join(d, 'exports'), cred: null };
  for (const x of [p.etc, p.state, p.repo, p.data, p.exports, path.join(repo, 'tools')]) fs.mkdirSync(x, { recursive: true });
  const 진짜 = { '오리진자율엔진.mjs': 엔진, '기술흡수관문.mjs': 관문, ...(공급기 ? { '오리진자율공급.mjs': 자율공급, '신기술후보공급.mjs': 후보공급 } : {}) };
  for (const n of Object.keys(진짜)) fs.writeFileSync(path.join(repo, 'tools', n), '// 시험 자리\n');
  const 부른 = [];
  let 맞춤 = 0;
  const c = 맥락({
    p, env: {}, log: () => {}, now: () => 지금,
    sync: () => { 맞춤 += 1; return { ok: true, head: 머리.v }; },
    run: async (cmd, args, o) => {
      const 이름 = path.basename(args[0]);
      부른.push({ 이름, args: args.slice(1), env: o.env });
      if (공급실패 && 이름 === 공급실패.이름) {
        if (공급실패.만들기) 공급실패.만들기(args.slice(1)); // 실패 전에 반쯤 만든 결과를 흉내 낸다
        return { code: 공급실패.timedOut ? null : 공급실패.code ?? 1, out: '', err: 'boom', timedOut: !!공급실패.timedOut, ms: 1 };
      }
      // 엔진은 드라이런으로(원장 · 로그를 리포에 남기지 않는다)
      const 더 = 이름 === '오리진자율엔진.mjs' && args[1] === '돌리기' ? ['--드라이런'] : [];
      const r = 노드([진짜[이름], ...args.slice(1), ...더], { env: { ...process.env, ...o.env, SYNK_AGENT_LOOP_V1: '', SYNK_ORIGIN_AUTONOMY_V3: '' } });
      return { code: r.status, out: r.stdout, err: r.stderr, timedOut: false, ms: 1 };
    },
  });
  return { c, p, 작업표, 부른, 맞춤: () => 맞춤, 머리 };
}

test('작업.mjs originAutonomy: 공급기가 있고 수동 입력이 없으면 자동 공급 입력으로 실제 엔진 run을 돌리고 processed/로 옮긴다', async (t) => {
  const w = await 서버(t);
  const r = await w.작업표['origin-autonomy'](w.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  assert.deepEqual(w.부른.map((x) => x.이름), ['오리진자율공급.mjs', '오리진자율엔진.mjs']);
  const 공급인자 = w.부른[0].args;
  assert.deepEqual([공급인자[0], 공급인자[1], 공급인자[2], 공급인자[4], 공급인자[5], 공급인자[6]], ['--저장소', w.p.repo, '--출력', '--현재', String(지금), '--json']);
  assert.equal(path.dirname(공급인자[3]), path.join(w.p.data, 'autonomy', 'processing'));
  assert.match(path.basename(공급인자[3]), /^auto-feed-\d{8}T\d{6}Z-[0-9a-f]{8}\.json$/);
  assert.deepEqual(w.부른[1].args.slice(0, 2), ['돌리기', '--입력']);
  assert.equal(w.부른[1].args[2], 공급인자[3], '공급 파일을 그대로 선점 입력으로 넘긴다');
  assert.equal(r.detail.autoFed, true);
  assert.equal(r.detail.mode, 'run');
  assert.equal(r.detail.engineMode, 'autonomous');
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'autonomy', 'latest.json'), 'utf8'));
  assert.equal(latest.mode, 'run');
  assert.ok(fs.existsSync(path.join(w.p.data, 'autonomy', 'processed', r.detail.archived)));
  assert.deepEqual(fs.readdirSync(path.join(w.p.data, 'autonomy', 'processing')), []);
});

test('작업.mjs originAutonomy: 수동 input.json이 있으면 공급기를 부르지 않고, 공급기가 실패하면 깨진 임시 파일 없이 상태 조회로 물러난다', async (t) => {
  const w = await 서버(t);
  fs.mkdirSync(path.join(w.p.data, 'autonomy'), { recursive: true });
  fs.writeFileSync(path.join(w.p.data, 'autonomy', 'input.json'), JSON.stringify({ metrics: {} }));
  const r = await w.작업표['origin-autonomy'](w.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  assert.deepEqual(w.부른.map((x) => x.이름), ['오리진자율엔진.mjs']);
  assert.equal(r.detail.autoFed, undefined);
  assert.match(r.detail.archived, /^input-/);

  const f = await 서버(t, { 공급실패: { 이름: '오리진자율공급.mjs', code: 1 } });
  const r2 = await f.작업표['origin-autonomy'](f.c);
  assert.equal(r2.status, 'ok', JSON.stringify(r2));
  assert.deepEqual(f.부른.map((x) => [x.이름, x.args[0]]), [['오리진자율공급.mjs', '--저장소'], ['오리진자율엔진.mjs', '상태']]);
  assert.deepEqual([r2.detail.mode, r2.detail.autoFeedError], ['status', 'EXIT_1']);
  assert.deepEqual(fs.readdirSync(path.join(f.p.data, 'autonomy', 'processing')), [], '깨진 공급 파일을 남기지 않는다');

  const n = await 서버(t, { 공급기: false });
  const r3 = await n.작업표['origin-autonomy'](n.c);
  assert.deepEqual(n.부른.map((x) => [x.이름, x.args[0]]), [['오리진자율엔진.mjs', '상태']], '공급기가 없는 리포는 기존과 같다');
  assert.equal(r3.detail.autoFeedError, undefined);
});

test('작업.mjs frontierRadar: 공급기가 있으면 후보가 없어도 새 후보를 공급해 실제 관문으로 판정하고, 다음 회차는 중복 없이 NO_CANDIDATES', async (t) => {
  const w = await 서버(t);
  const r = await w.작업표['frontier-radar'](w.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  assert.equal(w.맞춤(), 1);
  const 공급 = w.부른[0];
  assert.equal(공급.이름, '신기술후보공급.mjs');
  const 후보방 = path.join(w.p.data, 'frontier', 'candidates');
  assert.deepEqual(공급.args, ['--저장소', w.p.repo, '--후보방', 후보방, '--이력', path.join(w.p.data, 'frontier', 'feeder-seen.json'), '--최대', '10', '--현재', String(지금), '--json']);
  assert.deepEqual(w.부른.slice(1).map((x) => x.이름), ['기술흡수관문.mjs', '기술흡수관문.mjs', '기술흡수관문.mjs']);
  assert.deepEqual([r.detail.autoFedCount, r.detail.count, r.detail.errors, r.detail.totalFound], [3, 3, 0, 3]);
  const latest = JSON.parse(fs.readFileSync(path.join(w.p.exports, 'frontier', 'latest.json'), 'utf8'));
  assert.deepEqual(latest.verdicts.map((v) => v.status).sort(), ['FROZEN_DROP', 'REJECTED_WITH_REOPEN', 'REJECTED_WITH_REOPEN']);
  assert.equal(latest.autoFedCount, 3);
  assert.deepEqual(fs.readdirSync(후보방), []);
  const r2 = await w.작업표['frontier-radar'](w.c);
  assert.equal(r2.code, 'NO_CANDIDATES');
  assert.equal(r2.detail.autoFedCount, 0);
  assert.equal(w.부른.filter((x) => x.이름 === '기술흡수관문.mjs').length, 3, '같은 항목을 다시 심사하지 않는다');
});

test('작업.mjs frontierRadar: 공급기가 없으면 GA11 그대로(리포 맞춤 없이 NO_CANDIDATES), 공급기 오류는 로그만 남기고 있는 후보를 심사한다', async (t) => {
  const n = await 서버(t, { 공급기: false });
  assert.deepEqual(await n.작업표['frontier-radar'](n.c), { status: 'ok', code: 'NO_CANDIDATES', detail: { count: 0 } });
  assert.deepEqual([n.부른.length, n.맞춤()], [0, 0]);

  const f = await 서버(t, { 공급실패: { 이름: '신기술후보공급.mjs', code: 1 } });
  const 후보방 = path.join(f.p.data, 'frontier', 'candidates');
  fs.mkdirSync(후보방, { recursive: true });
  fs.writeFileSync(path.join(후보방, 'manual.json'), JSON.stringify({ assimilation_id: 'manual-1', tech_domain: 'coding', proven_method_anchor: '워커기억주입', candidate_name: 'M', category: 'software_model_or_tool', license_and_tos_verified: false, distillation_allowed: false, requires_paid_benchmark: false, requires_paid_contract: false, touches_sanctuary: false, sends_user_data_external: false }));
  const r = await f.작업표['frontier-radar'](f.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  assert.deepEqual([r.detail.count, r.detail.autoFedCount, r.detail.autoFeedError], [1, 0, 'EXIT_1']);
  assert.deepEqual(f.부른.map((x) => x.이름), ['신기술후보공급.mjs', '기술흡수관문.mjs']);
});

// ---------- 4. 받기.cjs ----------

const require = createRequire(import.meta.url);
const 받기모듈 = () => require(path.join(REPO, 'tools', '자동화서버', '받기.cjs'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** exports 폴더를 흉내 내는 서버 읽기. 여분 목록(부정 경로)도 함께 낸다. */
function 가짜서버(뿌리, 여분 = []) {
  const 목록 = () => {
    const out = [...여분];
    for (const 칸 of fs.existsSync(뿌리) ? fs.readdirSync(뿌리) : []) for (const n of fs.readdirSync(path.join(뿌리, 칸))) {
      const s = fs.statSync(path.join(뿌리, 칸, n));
      out.push({ rel: `${칸}/${n}`, size: s.size, mtime: Math.floor(s.mtimeMs) });
    }
    return out;
  };
  const 읽은 = [];
  const 읽기 = (짐) => {
    if (짐.mode === 'list') return { present: true, entries: 목록() };
    읽은.push(...짐.rels);
    return { files: 짐.rels.map((rel) => { const f = path.join(뿌리, ...rel.split('/')); const b = fs.readFileSync(f); return { rel, size: b.length, mtime: Math.floor(fs.statSync(f).mtimeMs), sha256: sha(b), body: b.toString('base64') }; }) };
  };
  return { 읽기, 읽은 };
}

test('받기.cjs: autonomy/ · frontier/의 latest · 날짜 파일을 PC 자리에 받고, 서버가 새로우면 원자적으로 바꾸며, 부정 경로는 막는다', async (t) => {
  const m = 받기모듈();
  for (const rel of ['autonomy/latest.json', 'autonomy/2026-12-12.json', 'frontier/latest.json', 'frontier/2026-12-12.json']) assert.equal(m.받을칸인가(rel), true, rel);
  for (const rel of ['autonomy/../x', 'autonomy/../../x.json', 'autonomy/input.json', 'frontier/candidates/a.json', 'frontier/2026-12-12.json.broken-1', 'autonomy/sub/latest.json', 'frontierx/latest.json']) assert.equal(m.받을칸인가(rel), false, rel);
  const d = tmp(t, 'pc');
  const 서버 = path.join(d, 'exports'), 로컬 = path.join(d, 'local'), 작업본 = path.join(d, 'work');
  fs.mkdirSync(작업본, { recursive: true });
  const 판 = (칸, n, v) => 쓰기(path.join(서버, 칸, n), JSON.stringify(v));
  판('autonomy', 'latest.json', { schema: 'synk-auto-origin-autonomy/v2', mode: 'run', v: 1 });
  판('autonomy', '2026-12-12.json', { runs: [1] });
  판('frontier', 'latest.json', { schema: 'synk-auto-frontier-radar/v2', v: 1 });
  판('frontier', '2026-12-12.json', { runs: [1] });
  판('qa', 'latest.json', { qa: 1 });
  const s = 가짜서버(서버, [{ rel: 'autonomy/../x', size: 1, mtime: 1 }, { rel: 'frontier/../../etc/passwd', size: 1, mtime: 1 }]);
  const 옵션 = { 작업본, 집: path.join(d, 'home'), 로컬, 읽기: s.읽기, 알림: () => ({ ok: true }), 올리기: () => { throw new Error('올리기 금지'); }, 판단합치기: () => {}, 대기패치안함: true };
  const c = m.설정(옵션);
  assert.equal(c.자리.자율, path.join(로컬, 'synk', 'origin-autonomy'));
  assert.equal(c.자리.신기술, path.join(로컬, 'synk', 'frontier-radar'));
  assert.equal(m.PC자리('autonomy/latest.json', c), path.join(로컬, 'synk', 'origin-autonomy', 'latest.json'));
  assert.equal(m.PC자리('frontier/2026-12-12.json', c), path.join(로컬, 'synk', 'frontier-radar', '2026-12-12.json'));
  // 받을 차례: qa/ 다음, design/ 앞
  const 차례 = m.받을목록([{ rel: 'design/2026-12-12/모음.json', size: 1, mtime: 1 }, { rel: 'frontier/latest.json', size: 1, mtime: 1 }, { rel: 'autonomy/latest.json', size: 1, mtime: 1 }, { rel: 'qa/latest.json', size: 1, mtime: 1 }, { rel: 'name-queue/requests.json', size: 1, mtime: 1 }], c).받을.map((e) => e.rel);
  assert.deepEqual(차례, ['qa/latest.json', 'autonomy/latest.json', 'frontier/latest.json', 'name-queue/requests.json', 'design/2026-12-12/모음.json']);

  const r1 = await m.받기(옵션);
  assert.equal(r1.코드, 0, JSON.stringify(r1));
  assert.ok(!s.읽은.some((rel) => rel.includes('..')), '부정 경로는 읽지도 않는다');
  assert.deepEqual(r1.요약.판정받음, { 자율: 2, 신기술: 2 });
  const 자율자리 = path.join(로컬, 'synk', 'origin-autonomy'), 신기술자리 = path.join(로컬, 'synk', 'frontier-radar');
  assert.deepEqual(fs.readdirSync(자율자리).sort(), ['2026-12-12.json', 'latest.json']);
  assert.deepEqual(fs.readdirSync(신기술자리).sort(), ['2026-12-12.json', 'latest.json']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(자율자리, 'latest.json'), 'utf8')).v, 1);
  assert.equal(fs.existsSync(path.join(로컬, 'synk', 'x')), false);
  assert.equal(fs.existsSync(path.join(d, 'x')), false);
  const 서버때 = Math.floor(fs.statSync(path.join(서버, 'autonomy', 'latest.json')).mtimeMs);
  assert.ok(Math.abs(fs.statSync(path.join(자율자리, 'latest.json')).mtimeMs - 서버때) < 1000, 'mtime을 서버 시각에 맞춘다');

  // 그대로면 다시 받지 않는다
  const r2 = await m.받기(옵션);
  assert.equal(r2.요약.판정받음, undefined);
  assert.equal(r2.요약.이미받음 >= 4, true);

  // 서버가 새로우면 원자적으로 바꾼다(임시 파일을 남기지 않는다)
  판('autonomy', 'latest.json', { schema: 'synk-auto-origin-autonomy/v2', mode: 'run', v: 2, 더: 'x'.repeat(10) });
  판('frontier', 'latest.json', { schema: 'synk-auto-frontier-radar/v2', v: 2, 더: 'y'.repeat(10) });
  const 미래 = new Date(Date.now() + 60_000);
  for (const 칸 of ['autonomy', 'frontier']) fs.utimesSync(path.join(서버, 칸, 'latest.json'), 미래, 미래);
  const r3 = await m.받기(옵션);
  assert.equal(r3.코드, 0, JSON.stringify(r3));
  assert.deepEqual(r3.요약.판정받음, { 자율: 1, 신기술: 1 });
  assert.deepEqual(r3.요약.바꿈.map((x) => [x.rel, x.할일]).sort(), [['autonomy/latest.json', '바꿈'], ['frontier/latest.json', '바꿈']]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(자율자리, 'latest.json'), 'utf8')).v, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(신기술자리, 'latest.json'), 'utf8')).v, 2);
  for (const dir of [자율자리, 신기술자리]) assert.ok(!fs.readdirSync(dir).some((n) => n.endsWith('.tmp')), '임시 파일을 남기지 않는다');

  // PC 쪽이 더 새로우면 서버의 옛 판으로 덮지 않는다
  const 옛 = new Date(Date.now() - 3_600_000);
  판('autonomy', 'latest.json', { v: 0 });
  fs.utimesSync(path.join(서버, 'autonomy', 'latest.json'), 옛, 옛);
  await m.받기(옵션);
  assert.equal(JSON.parse(fs.readFileSync(path.join(자율자리, 'latest.json'), 'utf8')).v, 2);
});

// ---------- 5. 줄끝 ----------

test('tools/자동화서버 아래 이번에 고친 파일과 새 공급기는 LF 줄끝이다(설치.mjs가 CRLF를 막는다)', () => {
  for (const f of [path.join(REPO, 'tools', '자동화서버', 'lib', '작업.mjs'), path.join(REPO, 'tools', '자동화서버', '받기.cjs'), 자율공급, 후보공급]) {
    assert.equal(fs.readFileSync(f, 'utf8').includes('\r'), false, f);
  }
});

// ---------- 6. r2 교차 검수 지적(카본 A1~A4 · 아스트라 GA1~GA10) ----------

/** fs 함수 하나를 잠깐 바꿔 끼운다(같은 프로세스에서 공급기 모듈을 부를 때). */
function 바꿔끼우기(t, 이름, 새것) {
  const 원래 = fs[이름];
  fs[이름] = (...a) => 새것(원래, ...a);
  const 되돌리기 = () => { fs[이름] = 원래; };
  t.after(되돌리기);
  return 되돌리기;
}

test('GA1: 수집함 칭찬 · 참고카드 한줄의 원문과 개인정보는 후보 JSON에 0바이트이고 summary는 정형 메타데이터로만 합성한다', (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'frontier');
  const 위험 = `${비밀.원문} 홍길동 010-9999-8888`;
  fs.appendFileSync(path.join(repo, 'docs', '오리진', '수집함', 'SHIFT.jsonl'), `\n${JSON.stringify({ 날짜: 날(1), 부서: 'SHIFT', 제목: 'PromptLab — AI 프롬프트 도구', 출처: 'https://promptlab.dev/', 칭찬: 위험, 분해표: { 첫가치체감: 위험 }, 수집카드: 'benchmark:promptlab', 근거상태: '확인됨', 사전점수: 88 })}\n`);
  쓰기(path.join(repo, 'docs', '참고카드', '카드', `${날(2)}_CodeBuddy.md`), ['---', '제목: CodeBuddy — AI 코드 도우미', '종류: AI 작업 팁', `한줄: ${위험}`, '링크: https://codebuddy.ai/', '---'].join('\n'));
  const 후보방 = path.join(d, 'candidates');
  const r = 노드([후보공급, '--저장소', repo, '--후보방', 후보방, '--현재', String(지금), '--json']);
  assert.equal(r.status, 0, r.stderr);
  const 글들 = fs.readdirSync(후보방).map((n) => fs.readFileSync(path.join(후보방, n), 'utf8'));
  assert.equal(글들.length, 5);
  for (const 글 of 글들) {
    for (const s of [비밀.원문, '홍길동', '010-9999-8888', '설치 즉시', '장면 설명', '안경형']) assert.ok(!글.includes(s), `후보에 원문 · 개인정보가 섞였다: ${s}`);
    const c = JSON.parse(글);
    assert.match(c.summary, /^(inbox|refcard) · (video|design|learning|coding) · score=(\d+|na) · .{1,60}$/u);
    assert.ok([...c.candidate_name].length <= 60);
    assert.ok(c.summary.endsWith(c.candidate_name));
  }
  const 모두 = 글들.map((x) => JSON.parse(x));
  assert.equal(모두.find((c) => c.candidate_name === 'PromptLab').summary, 'inbox · coding · score=88 · PromptLab');
  assert.equal(모두.find((c) => c.candidate_name === 'CodeBuddy').summary, 'refcard · coding · score=na · CodeBuddy');
});

test('GA8: 갈래에만 「장기 하드웨어」가 적힌 AI 카드(수집함 · 참고카드)도 long_term_hardware로 분류돼 실제 관문이 FROZEN_DROP으로 동결한다', (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'frontier');
  fs.appendFileSync(path.join(repo, 'docs', '오리진', '수집함', 'SHIFT.jsonl'), `\n${JSON.stringify({ 날짜: 날(1), 부서: 'SHIFT', 제목: 'MemoPal — AI 메모 비서', 갈래: '장기 하드웨어', 출처: 'https://memopal.example/', 칭찬: '편하다', 수집카드: 'benchmark:memopal', 근거상태: '확인됨', 사전점수: 85 })}\n`);
  쓰기(path.join(repo, 'docs', '참고카드', '카드', `${날(2)}_PocketAI.md`), ['---', '제목: PocketAI — AI 비서', '종류: 도구·서비스', '갈래: 장기 하드웨어', '한줄: 늘 곁에 두는 비서', '---'].join('\n'));
  const 후보방 = path.join(d, 'candidates');
  assert.equal(노드([후보공급, '--저장소', repo, '--후보방', 후보방, '--현재', String(지금), '--json']).status, 0);
  const 후보 = Object.fromEntries(fs.readdirSync(후보방).map((n) => { const c = JSON.parse(fs.readFileSync(path.join(후보방, n), 'utf8')); return [c.candidate_name, { n, c }]; }));
  for (const 이름 of ['MemoPal', 'PocketAI']) {
    assert.equal(후보[이름].c.category, 'long_term_hardware', 이름);
    const g = 노드([관문, path.join(후보방, 후보[이름].n), '--카나리원장', path.join(d, '활성카나리.json'), '--json']);
    assert.equal(JSON.parse(g.stdout.trim().split('\n').at(-1)).status, 'FROZEN_DROP', 이름);
  }
  assert.equal(후보.AgentKit.c.category, 'software_model_or_tool');
});

test('GA3: 이력이 폴더거나 읽기 오류 · 깨진 이력을 비켜 두지 못하면 덮지 않고 끝 코드 1로 멈춘다(ENOENT만 빈 이력)', async (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'frontier');
  // ① 이력 자리가 폴더(읽기 불가)
  const 폴더이력 = path.join(d, 'dir-seen.json');
  fs.mkdirSync(폴더이력);
  fs.writeFileSync(path.join(폴더이력, 'keep.txt'), 'k');
  const r = 노드([후보공급, '--저장소', repo, '--후보방', path.join(d, 'c1'), '--이력', 폴더이력, '--현재', String(지금), '--json']);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(path.join(폴더이력, 'keep.txt'), 'utf8'), 'k');
  assert.deepEqual(fs.readdirSync(path.join(d, 'c1')), [], '이력을 못 읽으면 후보도 만들지 않는다');

  const { main } = await imp(후보공급);
  const 조용히 = { log: () => {}, err: () => {} };
  const 이력 = path.join(d, 'seen.json');
  // ② 읽기 오류(EACCES)
  fs.writeFileSync(이력, '{"schema":"x","seen":{"abc":{"at":"2026-01-01"}}}');
  const 원본 = fs.readFileSync(이력, 'utf8');
  let 되돌 = 바꿔끼우기(t, 'readFileSync', (원래, f, ...a) => { if (path.resolve(String(f)) === 이력) throw Object.assign(new Error('denied'), { code: 'EACCES' }); return 원래(f, ...a); });
  assert.equal(await main(['--저장소', repo, '--후보방', path.join(d, 'c2'), '--이력', 이력, '--현재', String(지금)], 조용히), 1);
  되돌();
  assert.equal(fs.readFileSync(이력, 'utf8'), 원본, '읽기 오류면 기존 이력을 덮지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(d, 'c2')), []);
  // ③ 문법이 깨졌는데 비켜 두지(rename) 못함
  fs.writeFileSync(이력, '{깨짐');
  되돌 = 바꿔끼우기(t, 'renameSync', (원래, a, ...b) => { if (path.resolve(String(a)) === 이력) throw Object.assign(new Error('busy'), { code: 'EPERM' }); return 원래(a, ...b); });
  assert.equal(await main(['--저장소', repo, '--후보방', path.join(d, 'c3'), '--이력', 이력, '--현재', String(지금)], 조용히), 1);
  되돌();
  assert.equal(fs.readFileSync(이력, 'utf8'), '{깨짐', '격리하지 못한 깨진 이력은 덮지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(d, 'c3')), []);
  // ④ 파일이 없으면(ENOENT) 빈 이력으로 정상 시작
  assert.equal(await main(['--저장소', repo, '--후보방', path.join(d, 'c4'), '--이력', path.join(d, 'new-seen.json'), '--현재', String(지금)], 조용히), 0);
  assert.equal(fs.readdirSync(path.join(d, 'c4')).length, 3);
});

test('GA5: 후보를 만들 때마다 이력을 바로 갱신해, 도중에 끊긴 회차가 만든 후보를 다음 회차가 다시 만들지 않는다', async (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'frontier');
  const 후보방 = path.join(d, 'candidates'), 이력 = path.join(d, 'feeder-seen.json');
  const { feed } = await imp(후보공급);
  let 건 = 0;
  const 되돌 = 바꿔끼우기(t, 'linkSync', (원래, a, b) => { 건 += 1; if (건 === 2) throw Object.assign(new Error('killed mid-loop'), { code: 'EIO' }); return 원래(a, b); });
  await assert.rejects(feed({ repo, candidatesDir: 후보방, seenFile: 이력, max: 10, now: 지금 }), /killed/);
  되돌();
  const 처음 = fs.readdirSync(후보방);
  assert.equal(처음.length, 1);
  const seen = JSON.parse(fs.readFileSync(이력, 'utf8')).seen;
  assert.deepEqual(Object.values(seen).map((v) => `${v.assimilation_id}.json`), 처음, '만든 후보는 이미 이력에 있다');
  fs.rmSync(path.join(후보방, 처음[0])); // 관문이 가져갔다고 치자
  const r = await feed({ repo, candidatesDir: 후보방, seenFile: 이력, max: 10, now: 지금 });
  assert.deepEqual([r.written, r.skippedSeen], [2, 1]);
  assert.ok(!fs.readdirSync(후보방).includes(처음[0]), '끊긴 회차가 만든 후보를 다시 만들지 않는다');
});

test('GA9: 하드 링크를 못 거는 자리에서 쓰다 실패하면 반쪽 파일을 치우고 오류를 낸다', async (t) => {
  const d = tmp(t, 'frontier');
  const { createExclusive } = await imp(후보공급);
  const dest = path.join(d, 'radar-x.json');
  바꿔끼우기(t, 'linkSync', () => { throw Object.assign(new Error('no hardlink'), { code: 'EPERM' }); });
  const 되돌 = 바꿔끼우기(t, 'writeFileSync', (원래, f, body, o) => {
    if (typeof f === 'number') { 원래(f, String(body).slice(0, 5), o); throw Object.assign(new Error('disk'), { code: 'EIO' }); }
    return 원래(f, body, o);
  });
  assert.throws(() => createExclusive(dest, { a: 'x'.repeat(100) }), /disk/);
  되돌();
  assert.equal(fs.existsSync(dest), false, '반쪽 남은 후보를 치운다');
  assert.deepEqual(fs.readdirSync(d), [], '임시 파일도 남기지 않는다');
  fs.writeFileSync(dest, 'keep');
  assert.equal(createExclusive(dest, { a: 1 }), 'exists');
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep', 'EEXIST면 남의 파일을 지우지 않는다');
});

test('GA2 · A3: 부서는 정본 7종만(이름이 붙으면 ALL), RSI 이름의 전화 · 이메일 · 긴 숫자 식별자와 NFD 성역 낱말은 지표에서 통째로 뺀다', (t) => {
  const repo = 원천저장소(t), out = path.join(tmp(t, 'out'), 'feed.json');
  쓰기(path.join(repo, 'docs', '오리진', '판', '261207-SHIFT-named.md'), ['# 이름 붙은 장', '', '- 상태: 반영됨', '- 부서: SHIFT (담당 김가람)', '- 크기: 작음', '', '## 기록', '', '- 2026-12-07 10:00 구현: 반영됨 — 끝'].join('\n'));
  쓰기(path.join(repo, 'docs', '오리진', '판', '261208-x-lower.md'), ['# 소문자', '', '- 상태: 기획됨', '- 부서: academy', '- 차례: 5'].join('\n'));
  const rsi = tmp(t, 'rsi');
  쓰기(path.join(rsi, '2026-12-12.json'), JSON.stringify({
    기준날: '2026-12-12', 일수: 1,
    수집: { 항목: [
      { id: '문의_010-1234-5678', 상태: '문제' }, { id: 'mail_a@b.co', 상태: '문제' }, { id: '주문_9512241234567', 상태: '문제' }, { id: '건_123456', 상태: '문제' },
      { id: '오리진원천'.normalize('NFD'), 상태: '문제' }, { id: '수요', 상태: '정상' },
    ] },
    속도: { 크레딧작업: { 실패목록: [{ 작업: '배포작업'.normalize('NFD') }, { 작업: '연락_01099998888' }, { 작업: '주간레이더' }] } },
  }));
  const r = 노드([자율공급, '--저장소', repo, '--rsi', rsi, '--출력', out, '--현재', String(지금), '--json']);
  assert.equal(r.status, 0, r.stderr);
  const 글 = fs.readFileSync(out, 'utf8'), feed = JSON.parse(글);
  for (const s of ['김가람', '담당', '010-1234-5678', '01012345678', 'a@b', '9512241234567', '123456', '01099998888']) assert.ok(!글.includes(s), s);
  assert.equal(feed.originalCards.find((x) => x.cardId === `card-${해시12('261207-SHIFT-named')}`).dept, 'ALL');
  assert.equal(feed.originalCards.find((x) => x.cardId === `card-${해시12('261205-SHIFT-deployed-one')}`).dept, 'SHIFT');
  assert.equal(feed.plannedCards.find((x) => x.cardId === `card-${해시12('261208-x-lower')}`).dept, 'ACADEMY', 'GA3: 장 ID는 언제나 해시로 바꾼다');
  assert.deepEqual(feed.metrics.internal_ops_metrics.map((x) => x.task_signature), [`rsi_collect_h_${해시12('수요')}`, `rsi_credit_h_${해시12('주간레이더')}`]);
  assert.ok(!글.normalize('NFC').includes('오리진원천') && !글.normalize('NFC').includes('배포'), 'NFD로 쪼갠 성역 낱말도 막는다');
});

test('CB2 출력 경로의 상위 파일은 종료 2로 거부하고 원본을 보존한다', (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'blocked');
  const file = path.join(d, 'file.txt');
  fs.writeFileSync(file, 'original');
  const r = 노드([자율공급, '--저장소', repo, '--출력', path.join(file, 'out.json')]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(file, 'utf8'), 'original');
  assert.deepEqual(fs.readdirSync(d), ['file.txt']);
});

test('A2: 정션 폴더 아래 아직 없는 하위 폴더에 --출력을 넘기면 링크 너머에 폴더 · 파일을 만들지 않고 끝 코드 2로 거부한다', (t) => {
  const repo = 원천저장소(t), d = tmp(t, 'out'), 밖 = tmp(t, 'outside');
  폴더링크(밖, path.join(d, '링크방'));
  const r = 노드([자율공급, '--저장소', repo, '--출력', path.join(d, '링크방', 'sub', 'deeper', 'feed.json')]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.deepEqual(fs.readdirSync(밖), [], '링크 너머에 sub 폴더도 만들지 않는다');
  // 링크 없는 새 하위 폴더는 정상으로 만든다
  const ok = path.join(d, 'plain', 'sub', 'feed.json');
  assert.equal(노드([자율공급, '--저장소', repo, '--출력', ok, '--현재', String(지금)]).status, 0);
  assert.ok(fs.existsSync(ok));
});

test('GA6: 판 · 수집함이 둘 다 없거나 원천 폴더가 링크면 출력을 쓰지 않고 끝 코드 1, 작업.mjs는 상태 조회로 물러난다', async (t) => {
  const 빈 = tmp(t, 'empty'), out = path.join(tmp(t, 'out'), 'feed.json');
  const r = 노드([자율공급, '--저장소', 빈, '--출력', out, '--현재', String(지금)]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.equal(fs.existsSync(out), false, '정상 0건으로 쓰지 않는다');
  // 판이 정션(링크)이면 읽기 오류로 멈춘다
  const repo = 원천저장소(t), 밖 = tmp(t, 'outside-board');
  const 판 = path.join(repo, 'docs', '오리진', '판');
  fs.rmSync(판, { recursive: true });
  폴더링크(밖, 판);
  assert.equal(노드([자율공급, '--저장소', repo, '--출력', out]).status, 1);
  assert.equal(fs.existsSync(out), false);
  // 하나만 있으면 정상
  fs.rmSync(판);
  assert.equal(노드([자율공급, '--저장소', repo, '--출력', out, '--현재', String(지금)]).status, 0);
  // 작업.mjs: 원천 없는 리포 → 공급기 비0 → 상태 조회 폴백
  const w = await 서버(t, { 원천: false });
  const a = await w.작업표['origin-autonomy'](w.c);
  assert.equal(a.status, 'ok', JSON.stringify(a));
  assert.deepEqual(w.부른.map((x) => [x.이름, x.args[0]]), [['오리진자율공급.mjs', '--저장소'], ['오리진자율엔진.mjs', '상태']]);
  assert.deepEqual([a.detail.mode, a.detail.autoFeedError, a.detail.autoFed], ['status', 'EXIT_1', undefined]);
  assert.deepEqual(fs.readdirSync(path.join(w.p.data, 'autonomy', 'processing')), []);
});

test('A1 · GA7: data/rsi/snapshots가 읽을 수 있는 보통 폴더면 작업.mjs가 --rsi를 넘겨 운영 지표가 실제 엔진 입력에 들어가고, 없거나 링크면 넘기지 않는다', async (t) => {
  const w = await 서버(t);
  const 스냅샷 = path.join(w.p.data, 'rsi', 'snapshots');
  for (const n of fs.readdirSync(rsi폴더(t))) if (/^\d{4}/.test(n)) fs.cpSync(path.join(rsi폴더(t), n), path.join(스냅샷, n));
  const r = await w.작업표['origin-autonomy'](w.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  const 공급인자 = w.부른[0].args;
  assert.equal(공급인자[공급인자.indexOf('--rsi') + 1], 스냅샷);
  assert.deepEqual([r.detail.autoFed, r.detail.mode, r.detail.engineMode], [true, 'run', 'autonomous']);
  const 입력 = JSON.parse(fs.readFileSync(path.join(w.p.data, 'autonomy', 'processed', r.detail.archived), 'utf8'));
  assert.deepEqual(입력.metrics.internal_ops_metrics.map((x) => x.task_signature), [`rsi_collect_h_${해시12('수요')}`, `rsi_collect_h_${해시12('메일')}`, `rsi_credit_h_${해시12('주간레이더')}`]);
  assert.equal(입력.sources.rsiSnapshot, '2026-12-12.json');
  // 스냅샷 폴더가 없으면 --rsi를 넘기지 않는다
  const n = await 서버(t);
  await n.작업표['origin-autonomy'](n.c);
  assert.equal(n.부른[0].args.includes('--rsi'), false);
  // 링크(정션)면 넘기지 않는다
  const l = await 서버(t);
  fs.mkdirSync(path.join(l.p.data, 'rsi'), { recursive: true });
  폴더링크(tmp(t, 'rsi-outside'), path.join(l.p.data, 'rsi', 'snapshots'));
  await l.작업표['origin-autonomy'](l.c);
  assert.equal(l.부른[0].args.includes('--rsi'), false);
});

test('RSI 경로: exports/rsi가 먼저고, 비었거나 링크면 data/rsi/snapshots로 넘어가며, 링크 너머는 읽지 않는다', async (t) => {
  const 담기 = (dir, 날짜들 = ['2026-12-11.json', '2026-12-12.json']) => { const 원본 = rsi폴더(t); for (const n of 날짜들) fs.cpSync(path.join(원본, n), path.join(dir, n)); };
  const 내보냄 = (w) => path.join(w.p.exports, 'rsi');
  const 원본방 = (w) => path.join(w.p.data, 'rsi', 'snapshots');
  const 돌리기 = async (w) => {
    const r = await w.작업표['origin-autonomy'](w.c);
    assert.equal(r.status, 'ok', JSON.stringify(r));
    assert.equal(r.detail.autoFed, true);
    const a = w.부른[0].args, i = a.indexOf('--rsi');
    const 입력 = JSON.parse(fs.readFileSync(path.join(w.p.data, 'autonomy', 'processed', r.detail.archived), 'utf8'));
    return { rsi: i < 0 ? null : a[i + 1], 지표수: 입력.summary.rsiMetricsCount, 스냅샷: 입력.sources.rsiSnapshot };
  };

  // 둘 다 있으면 exports/rsi가 먼저다(원본은 옛 날짜만 둬서 어느 쪽을 읽었는지 가른다)
  const w = await 서버(t);
  담기(내보냄(w)); 담기(원본방(w), ['2026-12-11.json']);
  assert.deepEqual(await 돌리기(w), { rsi: 내보냄(w), 지표수: 3, 스냅샷: '2026-12-12.json' });

  // exports/rsi에 날짜 스냅샷이 하나도 없으면(빈 폴더 · 다른 파일 · 날짜 이름의 폴더) 원본으로 넘어간다
  for (const 채우기 of [() => {}, (d) => { 쓰기(path.join(d, 'workspace-decisions.json'), '{}'); fs.mkdirSync(path.join(d, '2026-12-12.json')); }]) {
    const e = await 서버(t);
    fs.mkdirSync(내보냄(e), { recursive: true }); 채우기(내보냄(e));
    담기(원본방(e));
    assert.deepEqual(await 돌리기(e), { rsi: 원본방(e), 지표수: 3, 스냅샷: '2026-12-12.json' });
  }

  // 둘 다 비었으면 넘기지 않는다
  const n = await 서버(t);
  for (const d of [내보냄(n), 원본방(n)]) fs.mkdirSync(d, { recursive: true });
  assert.equal((await 돌리기(n)).rsi, null);

  // exports/rsi가 링크(정션)면 그 너머에 스냅샷이 있어도 따라가지 않는다: 원본이 있으면 원본, 없으면 넘기지 않는다
  for (const 원본있음 of [true, false]) {
    const l = await 서버(t);
    폴더링크(rsi폴더(t), 내보냄(l));
    if (원본있음) 담기(원본방(l), ['2026-12-11.json']);
    const r = await 돌리기(l);
    assert.equal(r.rsi, 원본있음 ? 원본방(l) : null);
    assert.equal(r.스냅샷 ?? null, 원본있음 ? '2026-12-11.json' : null);
    if (!원본있음) assert.equal(r.지표수, 0);
  }
});

test('RSI 경로 rsi-snapshots: 순수 POSIX 공유 칸 data/rsi-snapshots가 최우선이고, 비었거나 링크면 exports/rsi로 넘어간다', async (t) => {
  const 담기 = (dir, 날짜들) => { const 원본 = rsi폴더(t); for (const n of 날짜들) fs.cpSync(path.join(원본, n), path.join(dir, n)); };
  const 공유방 = (w) => path.join(w.p.data, 'rsi-snapshots');
  const 내보냄 = (w) => path.join(w.p.exports, 'rsi');
  const 원본방 = (w) => path.join(w.p.data, 'rsi', 'snapshots');
  const 돌리기 = async (w) => {
    const r = await w.작업표['origin-autonomy'](w.c);
    assert.equal(r.status, 'ok', JSON.stringify(r));
    const a = w.부른[0].args, i = a.indexOf('--rsi');
    const 입력 = JSON.parse(fs.readFileSync(path.join(w.p.data, 'autonomy', 'processed', r.detail.archived), 'utf8'));
    return { rsi: i < 0 ? null : a[i + 1], 스냅샷: 입력.sources.rsiSnapshot ?? null, 후보오류: r.detail.rsiCandidateErrors };
  };
  // 셋 다 있으면 공유 칸이 먼저다(나머지 둘은 옛 날짜만 둬서 어느 쪽을 읽었는지 가른다)
  const w = await 서버(t);
  담기(공유방(w), ['2026-12-11.json', '2026-12-12.json']); 담기(내보냄(w), ['2026-12-11.json']); 담기(원본방(w), ['2026-12-11.json']);
  assert.deepEqual(await 돌리기(w), { rsi: 공유방(w), 스냅샷: '2026-12-12.json', 후보오류: undefined }, '1순위가 통과하면 후보 오류가 쌓이지 않는다');
  // 공유 칸에 날짜 스냅샷이 없으면(빈 폴더 · 다른 파일만) exports/rsi로 넘어간다
  const e = await 서버(t);
  fs.mkdirSync(공유방(e), { recursive: true }); 쓰기(path.join(공유방(e), 'workspace-decisions.json'), '{}');
  담기(내보냄(e), ['2026-12-11.json', '2026-12-12.json']);
  assert.deepEqual(await 돌리기(e), { rsi: 내보냄(e), 스냅샷: '2026-12-12.json', 후보오류: undefined });
  // 공유 칸이 링크(정션)면 그 너머를 읽지 않고 다음 후보로 넘어간다
  const l = await 서버(t);
  폴더링크(rsi폴더(t), 공유방(l));
  담기(원본방(l), ['2026-12-11.json']);
  const rl = await 돌리기(l);
  assert.deepEqual([rl.rsi, rl.스냅샷], [원본방(l), '2026-12-11.json']);
  assert.deepEqual(rl.후보오류, ['rsi-snapshots:SYMLINK_REJECTED']);
  // GA3: 1순위 공유 칸이 링크로 거부되고 2순위 exports/rsi로 넘어가면, 무음으로 넘어가지 않고 rsiCandidateErrors와 로그에 남긴다
  const g = await 서버(t);
  폴더링크(rsi폴더(t), 공유방(g));
  담기(내보냄(g), ['2026-12-11.json', '2026-12-12.json']);
  const 로그 = [];
  const 원래log = g.c.log;
  g.c.log = (...x) => { 로그.push(x.join(' ')); return 원래log?.(...x); };
  assert.deepEqual(await 돌리기(g), { rsi: 내보냄(g), 스냅샷: '2026-12-12.json', 후보오류: ['rsi-snapshots:SYMLINK_REJECTED'] });
  assert.ok(로그.some((x) => x.includes('[origin-autonomy] RSI 후보 건너뜀(rsi-snapshots:SYMLINK_REJECTED)')), 로그.join('\n'));
});

test('originAutonomy: rsi-snapshots 읽기가 EACCES로 거부되면 오류를 기록하고 exports/rsi를 쓴다', async (t) => {
  const w = await 서버(t);
  const 공유방 = path.join(w.p.data, 'rsi-snapshots');
  const 내보냄 = path.join(w.p.exports, 'rsi');
  const 원본 = rsi폴더(t);
  fs.cpSync(path.join(원본, '2026-12-12.json'), path.join(공유방, '2026-12-12.json'));
  fs.cpSync(path.join(원본, '2026-12-11.json'), path.join(내보냄, '2026-12-11.json'));
  const 원래접근 = fs.accessSync;
  let r;
  try {
    fs.accessSync = (dir, mode) => {
      if (dir === 공유방 && mode === fs.constants.R_OK) throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
      return 원래접근(dir, mode);
    };
    r = await w.작업표['origin-autonomy'](w.c);
  } finally {
    fs.accessSync = 원래접근;
  }
  assert.equal(r.status, 'ok', JSON.stringify(r));
  assert.deepEqual(r.detail.rsiCandidateErrors, ['rsi-snapshots:EACCES']);
  const args = w.부른[0].args;
  assert.equal(args[args.indexOf('--rsi') + 1], 내보냄);
  const 입력 = JSON.parse(fs.readFileSync(path.join(w.p.data, 'autonomy', 'processed', r.detail.archived), 'utf8'));
  assert.equal(입력.sources.rsiSnapshot, '2026-12-11.json');
});

/** rsiHealth만 돌리는 맥락: 시스템건강.js 흉내는 --저장 자리에 오늘 스냅샷을, 자기개선동기.js 흉내는 workspace-decisions.json을 쓴다. */
async function 건강서버(t, { 공유칸 = true } = {}) {
  const { 맥락, 작업표 } = await imp(path.join(REPO, 'tools', '자동화서버', 'lib', '작업.mjs'));
  const d = tmp(t, 'rsi-health');
  const p = { root: d, etc: path.join(d, 'etc'), state: path.join(d, 'state'), runs: path.join(d, 'state', 'runs'), history: path.join(d, 'state', 'history.jsonl'), pending: path.join(d, 'state', 'pending.json'), repo: path.join(d, 'repo'), data: path.join(d, 'data'), exports: path.join(d, 'exports'), cred: path.join(d, 'cred') };
  for (const x of [p.etc, p.state, p.repo, p.data, path.join(p.exports, 'rsi'), path.join(p.data, 'rsi', 'snapshots'), ...(공유칸 ? [path.join(p.data, 'rsi-snapshots')] : [])]) fs.mkdirSync(x, { recursive: true });
  쓰기(path.join(p.cred, 'rsi-upload-token.json'), '{"token":"t"}');
  const 일 = path.join(d, 'work');
  fs.mkdirSync(일, { recursive: true });
  const c = 맥락({
    p, env: {}, log: () => {}, now: () => 지금,
    만들기: () => ({ dir: 일, baseSha: 'abc1234' }), 지우기: () => {},
    run: async (cmd, args) => {
      const i = args.indexOf('--저장');
      if (i > 0) 쓰기(args[i + 1], JSON.stringify({ 기준날: '2026-12-12', 후보: {} }));
      const j = args.indexOf('--rsi방');
      if (j > 0) 쓰기(path.join(args[j + 1], 'workspace-decisions.json'), JSON.stringify({ version: 1, 판단: [] }));
      return { code: 0, out: '', err: '', timedOut: false, ms: 1 };
    },
  });
  return { c, p, 작업표 };
}

test('rsiHealth rsi-snapshots: 최근 14일 날짜 스냅샷만 data/rsi-snapshots에 복사하고 workspace-decisions.json은 복사하지 않으며, 14일 밖 옛 스냅샷은 지운다', async (t) => {
  const w = await 건강서버(t);
  const 원본 = path.join(w.p.data, 'rsi', 'snapshots'), 공유 = path.join(w.p.data, 'rsi-snapshots');
  // 오늘(12-12) 앞으로 15일치(11-27~12-11)를 원본에 둔다 → 오늘을 더해 최근 14일은 11-29~12-12
  const 날들 = Array.from({ length: 15 }, (_, k) => 날(15 - k));
  for (const n of 날들) 쓰기(path.join(원본, `${n}.json`), JSON.stringify({ 기준날: n }));
  쓰기(path.join(원본, 'note.txt'), 'x');
  // 공유 칸에 이미 있던 옛 스냅샷(14일 밖)은 지워지고, 날짜 이름이 아닌 파일은 건드리지 않는다(GA5: 공유 칸의 note.txt가 그대로 남는다)
  쓰기(path.join(공유, '2026-11-01.json'), '{}');
  쓰기(path.join(공유, 'note.txt'), 'keep');
  const r = await w.작업표['rsi-health'](w.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  const 기대 = [...날들, '2026-12-12'].slice(-14).map((n) => `${n}.json`);
  assert.deepEqual(fs.readdirSync(공유).filter((x) => x !== 'note.txt').sort(), 기대, '날짜 스냅샷 14개만 남는다');
  assert.equal(fs.readFileSync(path.join(공유, 'note.txt'), 'utf8'), 'keep', '날짜 이름이 아닌 공유 칸 파일은 지우지 않는다');
  assert.equal(fs.existsSync(path.join(공유, 'workspace-decisions.json')), false, 'workspace-decisions.json은 공유 칸에 복사하지 않는다');
  assert.ok(fs.existsSync(path.join(w.p.exports, 'rsi', 'workspace-decisions.json')), 'exports/rsi에는 그대로 내보낸다');
  assert.deepEqual(fs.readFileSync(path.join(공유, '2026-12-12.json'), 'utf8'), fs.readFileSync(path.join(원본, '2026-12-12.json'), 'utf8'));
  if (process.platform !== 'win32') for (const n of 기대) assert.equal(fs.statSync(path.join(공유, n)).mode & 0o777, 0o640);
  assert.deepEqual([r.detail.shared, r.detail.sharedError], [14, undefined]);

  // 공유 칸이 링크(정션)면 그 너머에 쓰지 않고 sharedError로 남긴다(작업 자체는 계속)
  const l = await 건강서버(t, { 공유칸: false });
  const 밖 = tmp(t, 'rsi-share-outside');
  폴더링크(밖, path.join(l.p.data, 'rsi-snapshots'));
  const r2 = await l.작업표['rsi-health'](l.c);
  assert.equal(r2.status, 'ok', JSON.stringify(r2));
  assert.deepEqual([r2.detail.shared, r2.detail.sharedError], [0, 'SYMLINK_REJECTED']);
  assert.deepEqual(fs.readdirSync(밖), [], '링크 너머에 쓰지 않는다');
  assert.ok(fs.existsSync(path.join(l.p.exports, 'rsi', 'workspace-decisions.json')), '링크여도 workspace-decisions.json 내보내기는 계속된다');
});

test('rsiHealth GA1: 공유 칸은 파일 수가 아니라 오늘 포함 달력 14일 창(11-29~12-12)만 남긴다 — 11-29가 빠져도 11-28은 들이지 않고 지운다', async (t) => {
  const w = await 건강서버(t);
  const 원본 = path.join(w.p.data, 'rsi', 'snapshots'), 공유 = path.join(w.p.data, 'rsi-snapshots');
  // 원본: 11-28 + 11-30~12-11(12개), 오늘 12-12는 시스템건강 흉내가 쓴다 → 날짜 파일 14개(11-29 누락)
  const 앞날들 = ['2026-11-28', ...Array.from({ length: 12 }, (_, k) => 날(12 - k))];
  assert.equal(앞날들[1], '2026-11-30');
  for (const n of 앞날들) 쓰기(path.join(원본, `${n}.json`), JSON.stringify({ 기준날: n }));
  쓰기(path.join(공유, '2026-11-28.json'), '{"옛":1}');
  const r = await w.작업표['rsi-health'](w.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  assert.equal(fs.readdirSync(원본).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).length, 14, '원본 날짜 파일은 14개다');
  const 기대 = [...앞날들.slice(1), '2026-12-12'].map((n) => `${n}.json`);
  assert.equal(기대.length, 13);
  assert.deepEqual(fs.readdirSync(공유).sort(), 기대, '11-30~12-12 13개만 남는다');
  assert.equal(fs.existsSync(path.join(공유, '2026-11-28.json')), false, '창 밖 11-28은 복사하지 않고 있던 것도 지운다');
  assert.deepEqual([r.detail.shared, r.detail.sharedError], [13, undefined]);
  // exports/rsi는 기존대로 파일 수 기준 최근 14개(11-28 포함)를 내보낸다
  assert.ok(fs.existsSync(path.join(w.p.exports, 'rsi', '2026-11-28.json')));
});

test('rsiHealth GA1/GA2: 원본에 미래 날짜(12-13)가 섞여 15개여도 공유 칸은 11-29~12-12 14개를 모두 복사·보존하고 12-13만 뺀다', async (t) => {
  const w = await 건강서버(t);
  const 원본 = path.join(w.p.data, 'rsi', 'snapshots'), 공유 = path.join(w.p.data, 'rsi-snapshots');
  // 원본: 11-29~12-11(13개) + 미래 12-13, 오늘 12-12는 시스템건강 흉내가 쓴다 → 날짜 파일 15개
  const 앞날들 = Array.from({ length: 13 }, (_, k) => 날(13 - k));
  assert.deepEqual([앞날들[0], 앞날들[12]], ['2026-11-29', '2026-12-11']);
  for (const n of [...앞날들, '2026-12-13']) 쓰기(path.join(원본, `${n}.json`), JSON.stringify({ 기준날: n }));
  쓰기(path.join(공유, '2026-11-29.json'), '{"옛":1}');
  const r = await w.작업표['rsi-health'](w.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  assert.equal(fs.readdirSync(원본).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).length, 15, '원본 날짜 파일은 15개다');
  const 기대 = [...앞날들, '2026-12-12'].map((n) => `${n}.json`);
  assert.equal(기대.length, 14);
  assert.deepEqual(fs.readdirSync(공유).sort(), 기대, '11-29~12-12 14개가 모두 남는다');
  assert.equal(fs.readFileSync(path.join(공유, '2026-11-29.json'), 'utf8'), fs.readFileSync(path.join(원본, '2026-11-29.json'), 'utf8'), '11-29는 원본으로 다시 복사된다');
  assert.equal(fs.existsSync(path.join(공유, '2026-12-13.json')), false, '미래 날짜 12-13은 공유 칸에 들이지 않는다');
  assert.deepEqual([r.detail.shared, r.detail.sharedError], [14, undefined]);
});

test('rsiHealth GA2: 공유 칸 쓰기가 I/O 오류로 실패해도 다시 던지지 않고 sharedError로 남기며 workspace-decisions.json 내보내기는 계속된다', async (t) => {
  const w = await 건강서버(t);
  const 공유 = path.join(w.p.data, 'rsi-snapshots');
  // 오늘 스냅샷 자리에 비어 있지 않은 폴더를 둬 원자복사의 rename을 실패시킨다(EISDIR · EPERM · ENOTEMPTY 등)
  쓰기(path.join(공유, '2026-12-12.json', 'x'), 'x');
  const r = await w.작업표['rsi-health'](w.c);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  assert.equal(typeof r.detail.sharedError, 'string');
  assert.ok(r.detail.sharedError.length > 0 && r.detail.sharedError !== 'SYMLINK_REJECTED', r.detail.sharedError);
  assert.ok(fs.existsSync(path.join(w.p.exports, 'rsi', 'workspace-decisions.json')), 'workspace-decisions.json은 그대로 내보낸다');
  assert.ok(fs.existsSync(path.join(w.p.exports, 'rsi', '2026-12-12.json')), 'exports/rsi 날짜 내보내기도 그대로다');
});

const 수동후보 = { assimilation_id: 'manual-1', tech_domain: 'coding', proven_method_anchor: '워커기억주입', candidate_name: 'M', category: 'software_model_or_tool', license_and_tos_verified: false, distillation_allowed: false, requires_paid_benchmark: false, requires_paid_contract: false, touches_sanctuary: false, sends_user_data_external: false };

test('GA4: 공급기가 비0 · 시한으로 실패하면 그새 생긴 후보는 심사하지 않고 공급 전부터 있던 후보만 심사한다(feederError 기록)', async (t) => {
  for (const 실패 of [{ code: 1, 표: 'EXIT_1' }, { timedOut: true, 표: 'TIMEOUT' }]) {
    const 반쪽 = { ...수동후보, assimilation_id: 'radar-half' };
    const f = await 서버(t, { 공급실패: { 이름: '신기술후보공급.mjs', ...실패, 만들기: (a) => fs.writeFileSync(path.join(a[a.indexOf('--후보방') + 1], 'radar-half.json'), JSON.stringify(반쪽)) } });
    const 후보방 = path.join(f.p.data, 'frontier', 'candidates');
    fs.mkdirSync(후보방, { recursive: true });
    fs.writeFileSync(path.join(후보방, 'manual.json'), JSON.stringify(수동후보));
    const r = await f.작업표['frontier-radar'](f.c);
    assert.equal(r.status, 'ok', JSON.stringify(r));
    assert.deepEqual([r.detail.count, r.detail.totalFound, r.detail.autoFedCount, r.detail.autoFeedError, r.detail.feederError], [1, 1, 0, 실패.표, 실패.표]);
    const 심사 = f.부른.filter((x) => x.이름 === '기술흡수관문.mjs').map((x) => path.basename(x.args[0]));
    assert.equal(심사.length, 1);
    assert.match(심사[0], /manual/);
    assert.deepEqual(fs.readdirSync(후보방), ['radar-half.json'], '실패한 공급 회차의 새 후보는 다음 회차로 남긴다');
  }
  // 후보가 하나도 없던 자리에 실패한 공급기가 파일만 남겼으면 심사 없이 NO_CANDIDATES
  const e = await 서버(t, { 공급실패: { 이름: '신기술후보공급.mjs', code: 1, 만들기: (a) => { const 방 = a[a.indexOf('--후보방') + 1]; fs.writeFileSync(path.join(방, 'radar-half.json'), '{"assimil'); } } });
  const r2 = await e.작업표['frontier-radar'](e.c);
  assert.deepEqual([r2.code, r2.detail.feederError], ['NO_CANDIDATES', 'EXIT_1']);
  assert.equal(e.부른.filter((x) => x.이름 === '기술흡수관문.mjs').length, 0);
});

test('GA5: 리포 머리와 날이 앞 공급 회차와 같고 후보가 없으면 다시 훑지 않고, 머리가 바뀌거나 모르면 다시 훑는다', async (t) => {
  const w = await 서버(t);
  const 공급수 = () => w.부른.filter((x) => x.이름 === '신기술후보공급.mjs').length;
  const r1 = await w.작업표['frontier-radar'](w.c);
  assert.equal(r1.detail.autoFedCount, 3);
  const seen = JSON.parse(fs.readFileSync(path.join(w.p.data, 'frontier', 'feeder-seen.json'), 'utf8'));
  assert.deepEqual([seen.lastSyncedRepoHead, seen.lastFedDay, Object.keys(seen.seen).length], ['abc1234', '2026-12-12', 3]);
  const r2 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r2.code, r2.detail.feederSkipped, 공급수()], ['NO_CANDIDATES', 'SAME_REPO_HEAD', 1]);
  // 리포에 새 카드가 생기고 머리가 바뀌면 다시 훑어 새 후보만 공급한다
  쓰기(path.join(w.p.repo, 'docs', '참고카드', '카드', `${날(1)}_NewTool.md`), ['---', '제목: NewTool — AI 영상 도구', '종류: 도구·서비스', '한줄: 새것', '---'].join('\n'));
  w.머리.v = 'def5678';
  const r3 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r3.status, r3.detail.autoFedCount, r3.detail.count, 공급수()], ['ok', 1, 1, 2]);
  // 머리를 모르면(null) 늘 훑는다
  w.머리.v = null;
  const r4 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r4.code, r4.detail.feederSkipped, 공급수()], ['NO_CANDIDATES', undefined, 3]);
});

test('A4 · GA10: 받기.cjs는 수신 폴더(조상 포함)나 대상 파일이 정션이면 링크 너머에 쓰지 않고 실패로 적으며, 서버 응답의 부정 경로도 쓰지 않는다', async (t) => {
  const m = 받기모듈();
  const d = tmp(t, 'pc');
  const 서버 = path.join(d, 'exports'), 작업본 = path.join(d, 'work');
  fs.mkdirSync(작업본, { recursive: true });
  const 판 = (칸, n, v) => 쓰기(path.join(서버, 칸, n), JSON.stringify(v));
  판('autonomy', 'latest.json', { v: 1 });
  판('autonomy', '2026-12-12.json', { runs: [1] });
  판('frontier', 'latest.json', { v: 1 });
  판('frontier', '2026-12-12.json', { runs: [1] });
  const 기본서버 = 가짜서버(서버);
  // 서버 응답에 고르지 않은 부정 경로 파일을 끼워 넣는다
  const 읽기 = (짐) => {
    const v = 기본서버.읽기(짐);
    if (짐.mode !== 'read') return v;
    const b = Buffer.from('{"evil":1}');
    for (const rel of ['autonomy/../../evil.json', 'frontier/sub/latest.json']) v.files.push({ rel, size: b.length, mtime: Date.now(), sha256: sha(b), body: b.toString('base64') });
    return v;
  };
  const 옵션 = (로컬) => ({ 작업본, 집: path.join(d, 'home'), 로컬, 읽기, 알림: () => ({ ok: true }), 올리기: () => { throw new Error('올리기 금지'); }, 판단합치기: () => {}, 대기패치안함: true });

  // ① 수신 폴더 자체가 정션 · 대상 파일 자리가 정션
  const 로컬 = path.join(d, 'local'), 밖1 = tmp(t, 'out-autonomy'), 밖2 = tmp(t, 'out-target');
  fs.mkdirSync(path.join(로컬, 'synk', 'frontier-radar'), { recursive: true });
  폴더링크(밖1, path.join(로컬, 'synk', 'origin-autonomy'));
  폴더링크(밖2, path.join(로컬, 'synk', 'frontier-radar', 'latest.json'));
  const r = await m.받기(옵션(로컬));
  assert.equal(r.코드, 1, JSON.stringify(r));
  assert.deepEqual(r.요약.실패.sort(), ['autonomy/2026-12-12.json(SYMLINK_REJECTED)', 'autonomy/latest.json(SYMLINK_REJECTED)', 'frontier/latest.json(SYMLINK_REJECTED)']);
  assert.deepEqual(fs.readdirSync(밖1), [], '링크 너머 수신 폴더에 쓰지 않는다');
  assert.deepEqual(fs.readdirSync(밖2), [], '링크 대상 파일 너머에 쓰지 않는다');
  assert.deepEqual(r.요약.판정받음, { 자율: 0, 신기술: 1 }, '링크가 아닌 frontier 날짜 파일은 정상으로 받는다');
  assert.ok(fs.existsSync(path.join(로컬, 'synk', 'frontier-radar', '2026-12-12.json')));
  for (const f of [path.join(d, 'evil.json'), path.join(로컬, 'evil.json'), path.join(로컬, 'synk', 'evil.json'), path.join(로컬, 'synk', 'frontier-radar', 'sub')]) assert.equal(fs.existsSync(f), false, f);

  // ② 조상(로컬/synk)이 정션
  const 로컬2 = path.join(d, 'local2'), 밖3 = tmp(t, 'out-synk');
  fs.mkdirSync(로컬2, { recursive: true });
  폴더링크(밖3, path.join(로컬2, 'synk'));
  const r2 = await m.받기(옵션(로컬2));
  assert.equal(r2.코드, 1);
  assert.equal(r2.요약.실패.length, 4);
  assert.ok(r2.요약.실패.every((x) => x.endsWith('(SYMLINK_REJECTED)')));
  assert.deepEqual(fs.readdirSync(밖3), [], '조상 링크 너머에 폴더 · 파일을 만들지 않는다');
});

// ---------- 7. r3 재검수 지적(카본 A1 · A2 · 아스트라 GA1~GA5) ----------

test('GA1: 하드 링크 폴백에서 기존 dest가 있는데 openSync(wx)가 EMFILE로 실패해도 기존 파일을 지우지 않고 오류만 낸다', async (t) => {
  const d = tmp(t, 'frontier');
  const { createExclusive } = await imp(후보공급);
  const dest = path.join(d, 'radar-keep.json');
  fs.writeFileSync(dest, '{"keep":"남의 파일"}');
  바꿔끼우기(t, 'linkSync', () => { throw Object.assign(new Error('no hardlink'), { code: 'EPERM' }); });
  const 되돌 = 바꿔끼우기(t, 'openSync', (원래, f, ...a) => {
    if (path.resolve(String(f)) === dest) throw Object.assign(new Error('too many files'), { code: 'EMFILE' });
    return 원래(f, ...a);
  });
  assert.throws(() => createExclusive(dest, { a: 1 }), (e) => e.code === 'EMFILE');
  되돌();
  assert.equal(fs.readFileSync(dest, 'utf8'), '{"keep":"남의 파일"}', '열기에 실패했으면 우리가 만든 파일이 아니니 지우지 않는다');
  assert.deepEqual(fs.readdirSync(d), ['radar-keep.json'], '임시 파일도 남기지 않는다');
});

test('A1 · GA2: 유효 후보 11건이면 첫 회차는 10건(truncated · remaining 1)만 공급하고 머리를 적지 않아, 같은 날 · 같은 커밋 둘째 회차가 11번째를 공급 · 심사한다', async (t) => {
  const w = await 서버(t);
  const 카드 = path.join(w.p.repo, 'docs', '참고카드', '카드');
  for (let i = 1; i <= 8; i += 1) 쓰기(path.join(카드, `${날(i)}_Extra${i}.md`), ['---', `제목: Extra${i} — AI 코드 도구 ${i}`, '종류: 도구·서비스', `한줄: 추가 ${i}`, '---'].join('\n'));
  // 공급기 출력 자체: 10건 · 남은 1건
  const 직접 = 노드([후보공급, '--저장소', w.p.repo, '--후보방', path.join(tmp(t, 'probe'), 'c'), '--최대', '10', '--현재', String(지금), '--json']);
  const 출력 = JSON.parse(직접.stdout);
  assert.deepEqual([출력.written, 출력.remaining, 출력.truncated], [10, 1, true]);
  const 공급수 = () => w.부른.filter((x) => x.이름 === '신기술후보공급.mjs').length;
  const 심사수 = () => w.부른.filter((x) => x.이름 === '기술흡수관문.mjs').length;
  const 이력 = path.join(w.p.data, 'frontier', 'feeder-seen.json');
  const r1 = await w.작업표['frontier-radar'](w.c);
  assert.equal(r1.status, 'ok', JSON.stringify(r1));
  assert.deepEqual([r1.detail.autoFedCount, 심사수()], [10, 10]);
  const s1 = JSON.parse(fs.readFileSync(이력, 'utf8'));
  assert.equal(Object.keys(s1.seen).length, 10);
  assert.equal(s1.lastSyncedRepoHead, undefined, '상한에 걸린 회차는 머리를 적지 않는다');
  assert.equal(s1.lastFedDay, undefined);
  const r2 = await w.작업표['frontier-radar'](w.c);
  assert.equal(r2.status, 'ok', JSON.stringify(r2));
  assert.deepEqual([r2.detail.feederSkipped, r2.detail.autoFedCount, 공급수(), 심사수()], [undefined, 1, 2, 11], '11번째 후보를 누락 없이 공급 · 심사한다');
  const s2 = JSON.parse(fs.readFileSync(이력, 'utf8'));
  assert.deepEqual([Object.keys(s2.seen).length, s2.lastSyncedRepoHead, s2.lastFedDay], [11, 'abc1234', '2026-12-12'], '원천을 다 비운 회차만 머리를 적는다');
  const r3 = await w.작업표['frontier-radar'](w.c);
  assert.deepEqual([r3.code, r3.detail.feederSkipped, 공급수()], ['NO_CANDIDATES', 'SAME_REPO_HEAD', 2]);
});

test('A2 · GA5 · GA3 · GA4: RSI 이름 · 판 파일명 · 수집 부서의 사람 이름 · 전화번호 원문은 출력에 0바이트이고, ASCII 도구 슬러그도 해시로만 남는다', async (t) => {
  const repo = 원천저장소(t), out = path.join(tmp(t, 'out'), 'feed.json');
  // GA3: 정본 꼴이 아닌 판 파일명(한글 · 전화번호)
  쓰기(path.join(repo, 'docs', '오리진', '판', '261207-SHIFT-문의_010-1234-5678.md'), ['# 전화 장', '', '- 상태: 반영됨', '- 부서: SHIFT', '- 크기: 작음', '', '## 기록', '', '- 2026-12-07 10:00 구현: 반영됨 — 끝'].join('\n'));
  쓰기(path.join(repo, 'docs', '오리진', '판', '261209-LIFE-문의.md'), ['# 한글 장', '', '- 상태: 기획됨', '- 부서: LIFE', '- 차례: 4'].join('\n'));
  const rsi = tmp(t, 'rsi');
  쓰기(path.join(rsi, '2026-12-12.json'), JSON.stringify({
    기준날: '2026-12-12', 일수: 1,
    수집: { 항목: [{ id: '상담_김가람', 상태: '문제' }, { id: '문의_010.1234.5678', 상태: '문제' }, { id: 'contest_gemini', 상태: '정상' }, { id: 'tool_1234567', 상태: '정상' }] },
    속도: { 크레딧작업: { 실패목록: [{ 작업: '상담_김가람' }, { 작업: '문의_010.1234.5678' }, { 작업: 'contest_gemini' }] } },
  }));
  const r = 노드([자율공급, '--저장소', repo, '--rsi', rsi, '--출력', out, '--현재', String(지금), '--json']);
  assert.equal(r.status, 0, r.stderr);
  const 글 = fs.readFileSync(out, 'utf8'), feed = JSON.parse(글);
  for (const s of ['김가람', '상담_', '010', '1234', '5678', '문의']) assert.ok(!글.includes(s), `원문이 섞였다: ${s}`);
  assert.deepEqual(feed.metrics.internal_ops_metrics.map((x) => x.task_signature), [
    `rsi_collect_h_${해시12('상담_김가람')}`, `rsi_collect_h_${해시12('contest_gemini')}`, `rsi_credit_h_${해시12('contest_gemini')}`, `rsi_credit_h_${해시12('상담_김가람')}`,
  ], '전화번호 · 긴 숫자 이름은 빼고, 한글 이름 · ASCII 슬러그 모두 해시로만');
  assert.ok(!글.includes('contest_gemini'), 'ASCII 슬러그도 원문을 남기지 않는다');
  const 전화장 = feed.originalCards.find((x) => x.cardId === `card-${해시12('261207-SHIFT-문의_010-1234-5678')}`);
  assert.ok(전화장, 'GA3: 비정형 판 ID는 비개인 해시로 바꾼다');
  assert.ok(feed.plannedCards.some((x) => x.cardId === `card-${해시12('261209-LIFE-문의')}`));
  assert.ok(feed.originalCards.some((x) => x.cardId === `card-${해시12('261205-SHIFT-deployed-one')}`), '정본 꼴 ID도 해시로 바꾼다');
  assert.ok(!글.includes('deployed-one'), '정본 꼴 ID 원문도 남기지 않는다');
  // GA4: 수집 카드 부서가 정본 7종이 아니면 business_unit을 옮기지 않는다
  쓰기(path.join(repo, 'docs', '오리진', '수집함', 'MISC.jsonl'), JSON.stringify({ 날짜: 날(1), 부서: 'KimGaram', 제목: 'NameLeak — AI 코드 도구', 출처: 'https://nameleak.dev/', 칭찬: 'x', 수집카드: 'benchmark:nameleak', 근거상태: '확인됨', 사전점수: 85 }));
  const 후보방 = path.join(tmp(t, 'frontier'), 'candidates');
  const f = 노드([후보공급, '--저장소', repo, '--후보방', 후보방, '--최대', '20', '--현재', String(지금), '--json']);
  assert.equal(f.status, 0, f.stderr);
  const 후보들 = fs.readdirSync(후보방).map((n) => JSON.parse(fs.readFileSync(path.join(후보방, n), 'utf8')));
  const 이름샘 = 후보들.find((c) => c.candidate_name === 'NameLeak');
  assert.ok(이름샘);
  assert.equal(Object.hasOwn(이름샘, 'business_unit'), false);
  for (const c of 후보들) assert.ok(!JSON.stringify(c).includes('KIMGARAM') && !JSON.stringify(c).includes('KimGaram'));
  assert.equal(후보들.find((c) => c.candidate_name === 'AgentKit').business_unit, 'SHIFT', '정본 부서는 그대로 옮긴다');
});

test('A1 · A2 · A3 · GA1~GA5: 영문 · 대문자 · 숫자 이름이 섞인 RSI 이름과 판 파일명도 원문 0바이트, 결정론 해시만 남는다', (t) => {
  const repo = 원천저장소(t), out = path.join(tmp(t, 'out'), 'feed.json');
  쓰기(path.join(repo, 'docs', '오리진', '판', '261207-SHIFT-kim-garam.md'), ['# 영문 이름 장', '', '- 상태: 반영됨', '- 부서: SHIFT', '- 크기: 작음', '', '## 기록', '', '- 2026-12-07 10:00 구현: 반영됨 — 끝'].join('\n'));
  쓰기(path.join(repo, 'docs', '오리진', '판', '261207-KIMGARAM-demo.md'), ['# 대문자 이름 장', '', '- 상태: 기획됨', '- 부서: SHIFT', '- 차례: 2'].join('\n'));
  const rsi = tmp(t, 'rsi');
  const 이름들 = ['consult_kim_garam', 'inquiry_kimgaram', 'dm_kim_garam', 'tel_010--1234--5678', 'kim_95_12_24'];
  쓰기(path.join(rsi, '2026-12-12.json'), JSON.stringify({
    기준날: '2026-12-12', 일수: 1,
    수집: { 항목: 이름들.map((id) => ({ id, 상태: '문제' })) },
    속도: { 크레딧작업: { 실패목록: 이름들.map((작업) => ({ 작업 })) } },
  }));
  const r = 노드([자율공급, '--저장소', repo, '--rsi', rsi, '--출력', out, '--현재', String(지금), '--json']);
  assert.equal(r.status, 0, r.stderr);
  const 글 = fs.readFileSync(out, 'utf8'), feed = JSON.parse(글);
  for (const s of ['kim', 'garam', 'KIMGARAM', '010', '1234', '5678', 'consult', 'inquiry', 'tel_', '95_12_24']) assert.ok(!글.includes(s), `원문이 섞였다: ${s}`);
  assert.ok(!r.stdout.includes('kim') && !r.stdout.includes('KIMGARAM'), '표준 출력에도 원문이 없다');
  const 서명 = feed.metrics.internal_ops_metrics.map((x) => x.task_signature);
  assert.deepEqual(서명.filter((x) => x.startsWith('rsi_collect_')), 이름들.map((n) => `rsi_collect_h_${해시12(n)}`));
  assert.deepEqual(서명.filter((x) => x.startsWith('rsi_credit_')), 이름들.map((n) => `rsi_credit_h_${해시12(n)}`).sort());
  assert.ok(서명.every((x) => /^rsi_(collect|credit)_h_[0-9a-f]{12}$/.test(x)), '서명은 결정론 해시 꼴뿐');
  assert.ok(feed.originalCards.some((x) => x.cardId === `card-${해시12('261207-SHIFT-kim-garam')}`));
  assert.ok(feed.plannedCards.some((x) => x.cardId === `card-${해시12('261207-KIMGARAM-demo')}`));
  assert.ok([...feed.originalCards, ...feed.plannedCards].every((x) => /^card-[0-9a-f]{12}$/.test(x.cardId)), '장 ID는 결정론 해시 꼴뿐');
  // 같은 입력이면 같은 해시(결정론)
  const out2 = path.join(tmp(t, 'out2'), 'feed.json');
  assert.equal(노드([자율공급, '--저장소', repo, '--rsi', rsi, '--출력', out2, '--현재', String(지금), '--json']).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(out2, 'utf8')).metrics, feed.metrics);
});

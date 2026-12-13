'use strict';
// SYNK 브리핑 롱폼 AI 토론 라디오 PC 제작기(tools/라디오제작) — 설계 정본 docs/마케팅/synkbrief_AI토론라디오_설계.md v4.
// 실제 ffmpeg와 합성 WAV로 합본 · 화자 정렬을 재고, 네트워크(일레븐랩스 · 자료 받기 · ego)는 모두 가짜로 주입한다.

const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const childProcess = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const TMP = path.join(REPO, 'tmp');
let ROOT;
let C, B, N, H, S, A, K, F, I, T, R, X, P;
const hasFfmpeg = childProcess.spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status === 0;

before(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  ROOT = fs.mkdtempSync(path.join(TMP, 'radio-test-'));
  process.env.SYNK_RADIO_BUDGET_FILE = path.join(ROOT, '기본장부.json'); // CB9: 빠뜨려도 실제 운영 장부를 건드리지 않는다
  const load = (f) => import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', f)).href);
  [C, B, N, H, S, A, K, F, I, T, R] = await Promise.all(['lib/공용.mjs', 'lib/브리프.mjs', 'lib/노트북.mjs', 'lib/합본.mjs', 'lib/자막.mjs', 'lib/자료큐시트.mjs', 'lib/발행패키지.mjs', 'lib/사실.mjs', 'index.mjs', 'lib/번역.mjs', 'lib/렌더.mjs'].map(load));
  X = await import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '수집서버', 'lib', '내보내기.mjs')).href);
  P = require('../tools/lib/sns-publisher.js');
});
after(() => {
  assert.equal(path.resolve(ROOT).startsWith(TMP + path.sep), true);
  fs.rmSync(ROOT, { recursive: true, force: true });
});
const dir = (name) => { const d = path.join(ROOT, name); fs.mkdirSync(d, { recursive: true }); return d; };

// ── 카드 꼴 ──────────────────────────────────────────────────────────
const strongCard = (over = {}) => ({
  section: 'info', title: '한국 AI 기본법 시행령과 오픈웨이트 모델', url: 'https://news.example.com/a', officialUrl: 'https://www.msit.go.kr/bbs/view.do?n=1', organizer: '과학기술정보통신부',
  round: '2026', summary: 'AI 기본법 시행령 공개', facts: [{ name: '시행', value: '2026-01-22', sourceUrl: 'https://www.msit.go.kr/bbs/view.do?n=1', quote: '시행' }],
  deadline: null, eligibility: null, aiClause: null, whyUs: '토론 소재',
  debate: {
    motion: '한국은 AI 기본법 규제를 늦추고 오픈웨이트 도입을 앞당겨야 하는가',
    keyFacts: [
      { text: '과학기술정보통신부가 AI 기본법 시행령을 공개했다. 투자 규모 1조 원, 점유율 35%', url: 'https://www.msit.go.kr/bbs/view.do?n=1', date: '2026-01-22' },
      { text: '오픈웨이트 모델 공개', url: 'https://huggingface.co/blog/x', date: null },
    ],
    policy: [
      { where: 'kr', text: 'AI 기본법 시행령 고영향 AI 기준', url: 'https://www.msit.go.kr/bbs/view.do?n=1' },
      { where: 'eu', text: 'EU AI Act 단계 시행', url: 'https://digital-strategy.ec.europa.eu/x' },
      { where: 'us', text: '미국 행정명령 철회', url: null },
    ],
    sideA: [{ text: '규제 유예로 속도전', url: 'https://a.example.com/1' }],
    sideB: [{ text: '빅테크 종속 경계', url: 'https://b.example.com/1' }],
    fit: 'strong', fitWhy: '찬반 뚜렷',
  },
  mediaRefs: [{ url: 'https://www.msit.go.kr/chart.png', type: 'image', label: 'AI 기본법 시행 일정 표', sourceName: '과학기술정보통신부' }],
  ...over,
});
const v1Card = () => { const { mediaRefs, ...rest } = strongCard({ title: '구버전 카드' }); return rest; };

// ── 1. 카드 정규화 · 게이트 · policy 경계 · 500자 ────────────────────────
test('v2 카드는 그대로, 구버전 v1(mediaRefs 없음)은 PC 입력 계층에서 [] 정규화 뒤 같은 스키마를 통과한다', () => {
  const v2 = B.normalizeAndValidateCard(strongCard());
  assert.equal(v2.version, 'v2');
  assert.deepEqual(v2.errors, []);
  const v1 = B.normalizeAndValidateCard(v1Card());
  assert.equal(v1.version, 'v1');
  assert.deepEqual(v1.card.mediaRefs, []);
  assert.deepEqual(v1.errors, []);
  assert.ok(B.normalizeAndValidateCard({ ...strongCard(), tier: 1 }).errors.some((e) => e.includes('스키마에 없는 칸')), '저작권 확장 칸은 카드에 못 들어온다');
  assert.ok(B.normalizeAndValidateCard(strongCard({ mediaRefs: [{ url: 'https://x', type: 'audio', label: 'l', sourceName: 's' }] })).errors.length > 0);
});

// 수집 서버 라디오 v2 내보내기(라디오json · 토론md)가 아직 없는 판에서만 쓰는 같은 꼴의 로컬 계약 포매터.
const localReportMd = (raw) => {
  const nation = { kr: '한국', us: '미국', cn: '중국', eu: 'EU', jp: '일본', other: '그 밖' };
  const fitName = { strong: '높음', some: '보통', weak: '낮음' };
  const link = (url) => (url ? ` — ${url}` : '');
  const out = [`# 서버 수집 ${raw.job}`, '', `- 결과: ${raw.status}`, '', '## 보고', '', raw.text, '', '## 카드'];
  raw.cards.forEach((c, i) => {
    const d = c.debate;
    out.push('', `### ${i + 1}. ${c.title}`, `- 공식 원문: ${c.officialUrl}`, `- 찾은 곳: ${c.url}`, `- 주최 · 기관 · 브랜드: ${c.organizer}`, `- 회차: ${c.round}`, `- 요약: ${c.summary}`);
    for (const f of c.facts) out.push(`- ${f.name}: ${f.value ?? '확인 못 함'}${link(f.sourceUrl)}${f.quote ? ` 「${f.quote}」` : ''}`);
    out.push(`- 우리에게: ${c.whyUs}`, `- 토론 안건: ${d.motion}`);
    out.push('- ① 핵심 사실과 수치:', ...d.keyFacts.map((k) => `  - ${k.text} (${k.date ? `${k.date} 발표` : '발표일 확인 필요'})${link(k.url)}`));
    out.push('- ② 한국 정책과 해외 비교:', ...d.policy.map((p) => `  - ${nation[p.where]}: ${p.text}${link(p.url)}`));
    out.push('- ③ 입장 A 논리:', ...d.sideA.map((s) => `  - ${s.text}${link(s.url)}`));
    out.push('- ④ 입장 B 논리:', ...d.sideB.map((s) => `  - ${s.text}${link(s.url)}`));
    out.push(`- ⑤ 토론 적합: ${fitName[d.fit]} (${d.fit}). ${d.fitWhy}`);
    out.push('- 화면 자료:', ...c.mediaRefs.map((m) => `  - [${m.type}] ${m.label} (출처: ${m.sourceName || '확인 필요'})${link(m.url)}`));
  });
  return out.join('\n') + '\n';
};
const localRadioJson = ({ job, who, slot, text = '', cards }) => ({ schema: 'synk-collect-radio/v1', job, who, slot, answer: { report: text, unavailable: [], cards } });

test('수집 서버 보고서md · 라디오 json 내보내기를 다시 읽어 같은 카드로 돌린다', () => {
  const serverV2 = typeof X.라디오json === 'function' && typeof X.토론md === 'function';
  const reportMd = serverV2 ? X.보고서md : localReportMd;
  const radioJson = serverV2 ? X.라디오json : localRadioJson;
  const md = reportMd({ job: 'radio', who: 'gpt', slot: '2026-12-04T00:00:00Z', status: 'ok', text: '보고', cards: [strongCard()] });
  const back = B.parseReportMarkdown(md).cards[0];
  assert.deepEqual(B.normalizeAndValidateCard(back).errors, []);
  assert.equal(back.debate.motion, strongCard().debate.motion);
  assert.deepEqual(back.debate.keyFacts.map((k) => k.date), ['2026-01-22', null]);
  assert.deepEqual(back.debate.policy.map((p) => p.where), ['kr', 'eu', 'us']);
  assert.equal(back.debate.fit, 'strong');
  assert.deepEqual(back.mediaRefs, strongCard().mediaRefs);
  const f = path.join(dir('collect'), 'radio.json');
  fs.writeFileSync(f, JSON.stringify(radioJson({ job: 'radio', who: 'gpt', slot: '2026-12-04T00:00:00Z', cards: [strongCard(), v1Card()] })));
  const r = B.readCollection(f);
  assert.equal(r.cards.length, 2);
  assert.deepEqual(r.cards[0].mediaRefs, strongCard().mediaRefs, 'GB11');
  assert.deepEqual(r.rejected, []);
});

test('형식 기준 게이트: 토론 코너는 strong · 공식 url+date keyFacts · sideA/B(URL) 필수, 3부는 공식 정책 팩트 필수', () => {
  assert.deepEqual(B.evaluateCornerGate(strongCard(), { format: '토론', role: 'policy' }), { status: 'ok', reasons: [] });
  const d = strongCard().debate;
  const g = (debate, opt = { format: '토론' }) => B.evaluateCornerGate(strongCard({ debate: { ...d, ...debate } }), opt);
  assert.deepEqual(g({ motion: null }), { status: 'excluded', reasons: ['no_motion'] });
  assert.deepEqual(g({ motion: '  ' }).status, 'excluded');
  assert.deepEqual(g({ fit: 'some' }).reasons, ['fit_not_strong']);
  assert.deepEqual(g({ fit: 'great' }).reasons, ['invalid_fit:great', 'fit_not_strong']);
  assert.deepEqual(g({ keyFacts: [{ text: 'x', url: 'https://a', date: null }, { text: 'y', url: null, date: '2026-01-01' }, { text: 'z', url: 'https://a', date: '2026-02-30' }] }).reasons, ['no_official_keyfact']);
  assert.deepEqual(g({ sideB: [{ text: 'x', url: null }] }).reasons, ['no_sideB']);
  assert.deepEqual(g({ sideA: [] }).reasons, ['no_sideA']);
  assert.deepEqual(g({ policy: [{ where: 'eu', text: 'x', url: 'https://other' }] }, { format: '토론', role: 'policy' }).reasons, ['no_official_policy_fact']);
  // 심층 분석 · 비평 코너는 토론 조건을 보지 않는다
  assert.equal(g({ fit: 'weak', sideA: [] }, { format: '심층 분석' }).status, 'ok');
});

test('예비 5부도 토론 형식이면 같은 게이트를 지난 fit=strong 차순위만 고른다', () => {
  const used = strongCard({ title: '쓴 카드' });
  const weak = strongCard({ title: '약한 후보', debate: { ...strongCard().debate, fit: 'some' } });
  const noDate = strongCard({ title: '날짜 없는 후보', debate: { ...strongCard().debate, keyFacts: [{ text: 'x', url: 'https://a', date: null }] } });
  const good = strongCard({ title: '좋은 후보' });
  const r = B.selectReserveCorner([used, weak, noDate, good], { usedTitles: ['쓴 카드'] });
  assert.equal(r.card.title, '좋은 후보');
  assert.equal(r.index, 5);
  assert.equal(r.format, '토론');
  assert.equal(B.selectReserveCorner([used, weak, noDate], { usedTitles: ['쓴 카드'] }), null);
});

test('policy[] 발표일 경계: url 없는 항목 제외, 발표일 확인 keyFacts와 짝인 것만 공식 정책 팩트, 나머지는 참고 배경', () => {
  const { official, background, dropped } = B.splitPolicy(strongCard(), { collectedAt: '2026-12-04' });
  assert.deepEqual(official.map((p) => [p.where, p.date]), [['kr', '2026-01-22']]);
  assert.deepEqual(background.map((p) => [p.where, p.collectedAt]), [['eu', '2026-12-04']]);
  assert.deepEqual(dropped.map((p) => p.where), ['us']);
  const files = B.buildSources(strongCard(), { collectedAt: '2026-12-04', communityOpinions: ['u/kimdev 이거 좋다 @someone 작성자: 홍길동'], listenerOpinions: ['박지민님 의견입니다'] });
  assert.deepEqual(Object.keys(files), B.SOURCE_FILES);
  const policy = files['02_korea_policy_global_comparison.txt'];
  assert.match(policy, /## 공식 정책 팩트\(발표일 확인\)\n- 한국: AI 기본법 시행령 고영향 AI 기준 \(발표일 2026-01-22\)/);
  assert.match(policy, /## 참고 배경\(발표일 미확인 · 수집 기준일 2026-12-04\)\n- EU: EU AI Act/);
  assert.doesNotMatch(policy, /행정명령 철회/);
  const a = files['03_side_a_speed_deregulation.txt'];
  assert.match(a, /\[커뮤니티 의견\] 이거 좋다/);
  assert.match(a, /\[청취자 의견\] 의견입니다/);
  assert.doesNotMatch(a, /kimdev|someone|홍길동|박지민/);
});

test('맞춤 지시문: 토론은 side_a/side_b 대립, 나머지는 중립 · UTF-16 500자 초과는 하드 오류', () => {
  const debate = B.buildFocusPrompt({ format: '토론', motion: strongCard().debate.motion });
  assert.ok(debate.length <= 500);
  assert.match(debate, /03_side_a/);
  assert.match(debate, /04_side_b/);
  assert.match(B.buildFocusPrompt({ format: '비평', title: 'AI와 교육' }), /중립 진행/);
  assert.throws(() => B.buildFocusPrompt({ format: '토론', motion: '가'.repeat(300) }), (e) => e.code === 'FOCUS_PROMPT_TOO_LONG');
  // 이모지(서로게이트 쌍)는 2단위로 센다
  const base = B.buildFocusPrompt({ format: '토론', motion: '' }).length;
  const fit = 500 - base;
  assert.doesNotThrow(() => B.buildFocusPrompt({ format: '토론', motion: 'a'.repeat(fit) }));
  assert.throws(() => B.buildFocusPrompt({ format: '토론', motion: `${'a'.repeat(fit - 1)}😀` }), /500자/);
});

test('glossary.json: 발음 변형 사전과 사실 기준표를 분리하고, 사전에 숫자가 들면 거부한다', () => {
  const g = B.buildGlossary([strongCard()]);
  assert.equal(g.pronunciationMap['오퍼스'], '오푸스');
  const nums = g.factAnchors.numbers.map((n) => n.norm);
  for (const n of ['1조원', '35%', '2026-1-22', '2026-1', '1-22', '2026년', '1월']) assert.ok(nums.includes(n), n);
  assert.equal(nums.includes('22일'), false);
  assert.ok(g.factAnchors.laws.some((l) => l.norm === 'ai기본법'));
  assert.ok(g.factAnchors.orgs.some((o) => o.norm === '과학기술정보통신부'));
  assert.throws(() => B.buildGlossary([strongCard()], { pronunciationMap: { '삼점오': '3.5' } }), /숫자/);
});

test('브리프 회차 쓰기: 4부 배정 · 코너별 4종 소스 · focus_prompt · 보류 사유', () => {
  const out = dir('brief-episode');
  const cards = [strongCard({ title: '정책 카드' }), strongCard({ title: '산업 카드', debate: { ...strongCard().debate, policy: [] } }), strongCard({ title: '브리핑 카드', debate: { ...strongCard().debate, fit: 'some' } })];
  const brief = B.writeEpisodeBrief(out, cards, { collectedAt: '2026-12-04' });
  assert.deepEqual(brief.corners.map((c) => [c.index, c.format, c.cardTitle]), [[1, '심층 분석', '브리핑 카드'], [2, '토론', '산업 카드'], [3, '토론', '정책 카드'], [4, '심층 분석', null]]);
  assert.deepEqual(brief.held, [{ index: 4, reasons: ['no_candidate'] }]);
  for (const f of [...B.SOURCE_FILES, 'focus_prompt.txt', 'corner.json']) assert.ok(fs.existsSync(path.join(out, 'brief', 'corner_03', f)), f);
  assert.ok(fs.existsSync(path.join(out, 'glossary.json')));
});

// ── 2. episode_state.json 상태 머신 · 재개 ───────────────────────────────
function tone(file, { sec, freq, rate = C.SAMPLE_RATE, channels = 2, amp = 0.3, segments }) {
  const n = Math.round(sec * rate);
  const pcm = new Int16Array(n * channels);
  for (let i = 0; i < n; i += 1) {
    const t = i / rate;
    const f = segments ? segments.find((s) => t >= s.from && t < s.to)?.freq ?? 0 : freq;
    const v = f ? Math.round(Math.sin(2 * Math.PI * f * t) * amp * 32767) : 0;
    for (let c = 0; c < channels; c += 1) pcm[i * channels + c] = v;
  }
  C.writeWav(file, pcm, { sampleRate: rate, channels });
  return file;
}

test('가변 N코너: 기본 4개, 예비 5번째만 추가, 상태 전환 규칙과 원자 저장', () => {
  const d = dir('state');
  const file = path.join(d, 'episode_state.json');
  const st = N.createEpisodeState({ episodeId: 'ep1' });
  assert.equal(st.corners.length, 4);
  assert.ok(st.corners.every((c) => c.state === 'pending'));
  N.addReserveCorner(st);
  assert.equal(st.corners.length, 5);
  assert.equal(st.corners[4].reserve, true);
  assert.throws(() => N.addReserveCorner(st), /5코너/);
  assert.throws(() => N.updateCorner(st, 1, 'normalized', {}), /허용되지 않습니다/);
  assert.throws(() => N.updateCorner(st, 1, 'submitted', { notebookUrl: 'u' }), /createdAt/);
  N.updateCorner(st, 1, 'submitted', { notebookUrl: 'https://notebooklm.google.com/notebook/1', createdAt: 'x' });
  N.saveEpisodeState(file, st);
  assert.equal(N.loadEpisodeState(file).corners[0].state, 'submitted');
  assert.deepEqual(fs.readdirSync(d).filter((f) => f.endsWith('.tmp')), []);
});

test('재개 규칙: normalized(검증 통과)만 스킵, downloaded는 곧장 정규화, submitted는 확인부터, 재시도 상한 넘으면 포기', () => {
  const d = dir('decide');
  const wav = tone(path.join(d, 'corners', 'corner_01.wav'), { sec: 0.5, freq: 200 });
  const raw = tone(path.join(d, 'raw', 'corner_02_raw'), { sec: 0.5, freq: 200 });
  const good = { state: 'normalized', wavPath: 'corners/corner_01.wav', wavSha256: C.sha256File(wav), samples: 24000 };
  assert.equal(N.decideCornerAction(good, { baseDir: d }), 'skip');
  assert.equal(N.decideCornerAction({ ...good, samples: 24001 }, { baseDir: d }), 'generate');
  assert.equal(N.decideCornerAction({ ...good, wavSha256: 'x', rawPath: 'raw/corner_02_raw', sha256: C.sha256File(raw) }, { baseDir: d }), 'normalize');
  assert.equal(N.decideCornerAction({ state: 'downloaded', rawPath: 'raw/corner_02_raw', sha256: C.sha256File(raw) }, { baseDir: d }), 'normalize');
  assert.equal(N.decideCornerAction({ state: 'submitted', notebookUrl: 'u' }, { baseDir: d }), 'check_submitted');
  assert.equal(N.decideCornerAction({ state: 'failed', retries: 3, reason: 'x' }, { baseDir: d }), 'give_up');
  assert.equal(N.decideCornerAction({ state: 'pending' }, { baseDir: d }), 'generate');
});

const putBrief = (d, n = 1) => {
  const b = path.join(d, 'brief', `corner_${String(n).padStart(2, '0')}`);
  fs.mkdirSync(b, { recursive: true });
  for (const name of B.SOURCE_FILES) fs.writeFileSync(path.join(b, name), '소스');
  fs.writeFileSync(path.join(b, 'focus_prompt.txt'), '지시');
  return b;
};

test('runEpisodeCorners: 코너마다 상태대로 이어 가고, 받기 순간에만 공유 잠금을 쥐며, 실패는 2회까지 다시 한다', async () => {
  const d = dir('run');
  const lockPath = path.join(d, 'locks', 'ego_받기.lock');
  const st = N.createEpisodeState({ episodeId: 'run' });
  const wav1 = tone(path.join(d, 'corners', 'corner_01.wav'), { sec: 0.4, freq: 150 });
  Object.assign(st.corners[0], { state: 'normalized', wavPath: 'corners/corner_01.wav', wavSha256: C.sha256File(wav1), samples: 19200 });
  const raw2 = tone(path.join(d, 'raw', 'corner_02_raw'), { sec: 0.4, freq: 150 });
  Object.assign(st.corners[1], { state: 'downloaded', notebookUrl: 'nb2', createdAt: 'x', rawPath: 'raw/corner_02_raw', sha256: C.sha256File(raw2) });
  Object.assign(st.corners[2], { state: 'submitted', notebookUrl: 'nb3', createdAt: 'x' });
  N.saveEpisodeState(path.join(d, 'episode_state.json'), st);
  putBrief(d, 4);
  const calls = [];
  let waitFailures = 1;
  const runner = {
    async submit({ corner }) { calls.push(`submit ${corner.index}`); return { notebookUrl: `nb${corner.index}` }; },
    async waitReady({ corner, timeoutMs }) {
      calls.push(`wait ${corner.index}`);
      assert.equal(timeoutMs, 25 * 60 * 1000);
      if (corner.index === 4 && waitFailures-- > 0) throw new Error('일시 오류');
      assert.equal(fs.existsSync(lockPath), false, '생성 대기 중에는 잠금을 쥐지 않는다');
      return { ready: true };
    },
    async download({ corner, saveAs }) {
      calls.push(`download ${corner.index}`);
      assert.equal(fs.existsSync(lockPath), true, '받기 중에는 잠금을 쥔다');
      tone(saveAs, { sec: 0.4, freq: 150 });
      return { rawPath: saveAs };
    },
  };
  const normalize = async (src, dst) => { calls.push(`normalize ${path.basename(dst)}`); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); return { wavSha256: C.sha256File(dst), samples: C.readWavInfo(dst).totalSamples }; };
  const r = await N.runEpisodeCorners({ episodeDir: d, runner, normalize, lockPath, minCornerSec: 0 });
  assert.equal(r.status, 'ok');
  assert.deepEqual(calls, [
    'normalize corner_02.wav',
    'wait 3', 'download 3', 'normalize corner_03.wav',
    'submit 4', 'wait 4', 'wait 4', 'download 4', 'normalize corner_04.wav',
  ]);
  const saved = N.loadEpisodeState(path.join(d, 'episode_state.json'));
  assert.ok(saved.corners.every((c) => c.state === 'normalized'));
  assert.equal(saved.corners[3].retries, 0, '막힌 단계를 지나면 실패 횟수를 지운다');
  assert.equal(fs.existsSync(lockPath), false);

  // 계속 실패하면 첫 시도 + 재시도 2회 뒤 멈추고 알린다
  const d2 = dir('run-fail');
  putBrief(d2);
  N.saveEpisodeState(path.join(d2, 'episode_state.json'), N.createEpisodeState({ episodeId: 'f', corners: [B.DEFAULT_CORNERS[0]] }));
  const notes = [];
  let submits = 0;
  const bad = { async submit() { submits += 1; return { notebookUrl: 'nb' }; }, async waitReady() { throw new Error('한도 초과'); }, async download() { throw new Error('안 옴'); } };
  const f = await N.runEpisodeCorners({ episodeDir: d2, runner: bad, normalize, lockPath, notify: (x) => notes.push(x) });
  assert.equal(f.status, 'failed');
  assert.equal(N.loadEpisodeState(path.join(d2, 'episode_state.json')).corners[0].retries, 3);
  assert.equal(notes.length, 1);
  assert.equal(submits, 2, 'CC2: 한 번은 같은 Notebook을 다시 확인하고, 또 실패하면 새로 만든다');
});

test('ego 실행기: Profile 7 스크립트를 만들고 결과 줄을 읽는다(주입 실행기)', async () => {
  const scripts = [];
  const runner = N.createEgoRunner({ executor: async (script) => { scripts.push(script); return { code: 0, out: `noise\n{"result":{"notebookUrl":"https://notebooklm.google.com/notebook/abc"}}\n` }; } });
  const r = await runner.submit({ corner: { format: '토론', length: '기본값' }, sources: ['a.txt'], prompt: 'p' });
  assert.equal(r.notebookUrl, 'https://notebooklm.google.com/notebook/abc');
  assert.match(scripts[0], /"profile":"Profile 7"/);
  assert.throws(() => N.parseEgoResult('{"result":{"error":"sorry"}}'), /sorry/);
});

// ── 3. 분량 판정 · 실제 ffmpeg 합본 ────────────────────────────────────
test('35~60분 단일 기준: 미달은 5코너 전까지 needs_reserve, 그 뒤와 60분 초과는 held_duration', () => {
  const m = (min) => Math.round(min * 60 * 48000);
  assert.equal(H.judgeDuration(m(34.9), 4).status, 'needs_reserve');
  assert.equal(H.judgeDuration(m(34.9), 5).status, 'held_duration');
  assert.equal(H.judgeDuration(m(35), 4).status, 'ok');
  assert.equal(H.judgeDuration(m(60), 5).status, 'ok');
  assert.equal(H.judgeDuration(m(60.01), 4).status, 'held_duration');
});

test('징글은 외부 파일 없이 정확히 86,400샘플(1.800초) 48kHz 스테레오 PCM', () => {
  const j = H.synthesizeJingle(path.join(dir('jingle'), 'jingle.wav'));
  const info = C.readWavInfo(j.path);
  assert.deepEqual([info.sampleRate, info.channels, info.bitsPerSample, info.totalSamples, info.durationSec], [48000, 2, 16, 86400, 1.8]);
});

test('실제 ffmpeg: 2코너 정규화(48kHz·loudnorm) + 1.800초 징글 무손실 합본, chapters.json PCM 오프셋 0ms 오차', { skip: !hasFfmpeg && 'ffmpeg 없음' }, () => {
  const d = dir('assemble');
  const src1 = tone(path.join(d, 'src1.wav'), { sec: 3.3, freq: 180, rate: 44100, channels: 1 });
  const src2 = tone(path.join(d, 'src2.wav'), { sec: 2.7, freq: 240, rate: 44100, channels: 1 });
  const c1 = H.normalizeCorner(src1, path.join(d, 'corners', 'corner_01.wav'));
  const c2 = H.normalizeCorner(src2, path.join(d, 'corners', 'corner_02.wav'));
  for (const c of [c1, c2]) {
    const info = C.readWavInfo(c.wavPath);
    assert.deepEqual([info.audioFormat, info.sampleRate, info.channels, info.bitsPerSample], [1, 48000, 2, 16]);
    assert.equal(info.totalSamples, c.samples);
    assert.equal(C.sha256File(c.wavPath), c.wavSha256);
  }
  // GB19: 조용한 원본이 실제로 커져야 loudnorm이 돈 것이다(형식 변환만으로는 커지지 않는다)
  const rms = (f) => { const x = C.readWavMono(f); let sum = 0; for (const v of x) sum += v * v; return Math.sqrt(sum / x.length); };
  const quietSrc = tone(path.join(d, 'quiet.wav'), { sec: 4, freq: 440, rate: 44100, channels: 1, amp: 0.01 });
  const gainDb = 20 * Math.log10(rms(H.normalizeCorner(quietSrc, path.join(d, 'corners', 'quiet.wav')).wavPath) / rms(quietSrc));
  assert.ok(gainDb > 12, `loudnorm 증가 ${gainDb.toFixed(1)}dB`);
  assert.equal(H.assembleEpisode({ corners: [{ index: 1, ...c1 }, { index: 2, ...c2 }], outDir: d }).status, 'needs_reserve', '기본 한도에서는 짧아서 보류');
  assert.equal(fs.existsSync(path.join(d, 'episode_full.wav')), false, '판정에 걸리면 아무 파일도 쓰지 않는다');
  const r = H.assembleEpisode({ corners: [{ index: 1, title: '1부', ...c1 }, { index: 2, title: '2부', ...c2 }], outDir: d, limits: { minSec: 0, maxSec: 3600 } });
  assert.equal(r.status, 'ok');
  const full = C.readWavInfo(r.wavPath);
  assert.equal(full.totalSamples, c1.samples + 86400 + c2.samples);
  const ch = C.readJson(path.join(d, 'chapters.json'));
  assert.deepEqual(ch.corners.map((c) => [c.jingleStartSample, c.audioStartSample]), [[null, 0], [c1.samples, c1.samples + 86400]]);
  assert.equal(ch.corners[1].audioStartSec, (c1.samples + 86400) / 48000);
  assert.equal(ch.corners[0].jingleStartSec, null);
  // 0ms 오차: 합본의 해당 샘플 위치 바이트가 코너 · 징글 원본과 같다
  const bytes = fs.readFileSync(r.wavPath).subarray(full.dataOffset);
  const pcm = (f) => { const i = C.readWavInfo(f); return fs.readFileSync(f).subarray(i.dataOffset, i.dataOffset + i.dataBytes); };
  assert.equal(Buffer.compare(bytes.subarray(0, c1.samples * 4), pcm(c1.wavPath)), 0);
  assert.equal(Buffer.compare(bytes.subarray(c1.samples * 4, (c1.samples + 86400) * 4), pcm(path.join(d, 'jingle.wav'))), 0);
  assert.equal(Buffer.compare(bytes.subarray(ch.corners[1].audioStartSample * 4), pcm(c2.wavPath)), 0);
  assert.ok(fs.statSync(r.m4aPath).size > 1000);
  const probe = childProcess.spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', r.m4aPath], { encoding: 'utf8' });
  assert.ok(Math.abs(Number(probe.stdout) - r.totalSec) < 0.1);
});

test('FFmpeg 입력 격리: 모든 -i 앞에 -protocol_whitelist file,pipe, 원격 입력은 거부', () => {
  assert.doesNotThrow(() => C.assertWhitelisted(A.brollNormalizeArgs('C:\\a\\x.png', 'y.mp4', 'png')));
  assert.doesNotThrow(() => C.assertWhitelisted(A.brollNormalizeArgs('x.gif', 'y.mp4', 'gif')));
  assert.throws(() => C.assertWhitelisted(['-i', 'a.wav', 'b.wav']), /protocol_whitelist/);
  assert.throws(() => C.assertWhitelisted(['-protocol_whitelist', 'file,pipe', '-i', 'a.wav', '-i', 'b.wav']), /protocol_whitelist/);
  assert.throws(() => C.assertWhitelisted(C.inputArgs('https://evil/x.m3u8')), /원격/);
});

// ── 4. Scribe v2 · 캐시 · 예산 ────────────────────────────────────────
function elevenFake({ limit = 100000, count = 0 } = {}) {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body, headers: opts.headers });
    assert.ok(!String(url).includes('openai'), 'OpenAI 주소를 부르면 안 된다');
    if (url === S.SUBSCRIPTION_URL) return new Response(JSON.stringify({ character_limit: limit, character_count: count }), { status: 200 });
    if (url === S.SCRIBE_URL) return new Response(JSON.stringify({ language_code: 'kor', text: '안녕', words: [{ text: '안녕', start: 0.1, end: 0.4, type: 'word', speaker_id: 'speaker_0' }] }), { status: 200 });
    throw new Error(`예상 밖 ${url}`);
  };
  return { calls, fetchImpl };
}

test('Scribe 사전 예산 게이트: 미캐시 분량 × creditsPerMin × 1.2가 잔여를 넘으면 전송 전에 멈춘다', async () => {
  const d = dir('scribe-budget');
  const wav = tone(path.join(d, 'corner_01.wav'), { sec: 120, freq: 0 });
  const corner = { index: 1, wavPath: wav, wavSha256: C.sha256File(wav), samples: 120 * 48000 };
  const yt = elevenFake({ limit: 10000, count: 9000 }); // 남음 1000 < 2분 × 500 × 1.2 = 1200
  await assert.rejects(S.transcribeEpisode({ budgetFile: path.join(d, 'budget.json'), corners: [corner], cacheDir: d, key: 'k', fetchImpl: yt.fetchImpl }), (e) => e.code === 'SCRIBE_BUDGET');
  assert.deepEqual(yt.calls.map((c) => c.url), [S.SUBSCRIPTION_URL]);
  const ok = elevenFake({ limit: 10000, count: 8700 }); // 남음 1300
  const r = await S.transcribeEpisode({ budgetFile: path.join(d, 'budget.json'), corners: [corner], cacheDir: d, key: 'k', fetchImpl: ok.fetchImpl });
  assert.equal(r.gate.needed, 1200);
});

test('설정 포함 캐시: 같은 WAV · 설정이면 재사용(과금 0), 설정이 바뀌면 키가 바뀌어 다시 보낸다', async () => {
  const d = dir('scribe-cache');
  const wav = tone(path.join(d, 'corner_01.wav'), { sec: 1, freq: 200 });
  const corner = { index: 1, wavPath: wav, wavSha256: C.sha256File(wav), samples: 48000 };
  const key = S.scribeCacheKey(corner.wavSha256);
  assert.equal(key, C.sha256(`${corner.wavSha256}scribe_v2kortrue2word`));
  const first = elevenFake();
  await S.transcribeEpisode({ budgetFile: path.join(d, 'budget.json'), corners: [corner], cacheDir: d, key: 'secret-key', fetchImpl: first.fetchImpl });
  const post = first.calls.find((c) => c.method === 'POST');
  assert.equal(post.headers['xi-api-key'], 'secret-key');
  assert.deepEqual(['model_id', 'language_code', 'diarize', 'num_speakers', 'timestamps_granularity'].map((k) => post.body.get(k)), ['scribe_v2', 'kor', 'true', '2', 'word']);
  assert.ok(post.body.get('file') instanceof Blob);
  assert.ok(fs.existsSync(path.join(d, `transcript_01_${key}.json`)));
  const second = elevenFake();
  const again = await S.transcribeEpisode({ budgetFile: path.join(d, 'budget.json'), corners: [corner], cacheDir: d, key: 'k', fetchImpl: second.fetchImpl });
  assert.equal(second.calls.length, 0, '캐시면 구독 조회도 전송도 없다');
  assert.equal(again.results[0].cached, true);
  const third = elevenFake();
  await S.transcribeEpisode({ budgetFile: path.join(d, 'budget.json'), corners: [corner], cacheDir: d, key: 'k', fetchImpl: third.fetchImpl, settings: { ...S.SCRIBE_SETTINGS, num_speakers: 3 } });
  assert.equal(third.calls.filter((c) => c.method === 'POST').length, 1);
  assert.notEqual(S.scribeCacheKey(corner.wavSha256, { ...S.SCRIBE_SETTINGS, num_speakers: 3 }), key);
});

test('첫 코너 실측: character_count에 반영되면 분당 단가, 아니면 로컬 월간 분량 장부 · 키는 일레븐랩스 파일만', async () => {
  const d = dir('scribe-cal');
  const f = path.join(d, 'radio_scribe_budget.json');
  // CB1: 기본값(500)과 다른 실측 단가를 저장하고 예산 게이트가 그 단가를 쓴다
  S.recordCalibration(f, { before: { character_count: 1000 }, after: { character_count: 1900 }, minutes: 1.5 });
  assert.equal(C.readJson(f).creditsPerMin, 600);
  assert.equal((await S.checkScribeBudget({ minutes: 2, budget: S.loadBudget(f), key: 'k', fetchImpl: elevenFake().fetchImpl })).needed, 1440);
  const ledger = S.recordCalibration(path.join(d, 'b2.json'), { before: { character_count: 5 }, after: { character_count: 5 }, minutes: 2 });
  assert.equal(ledger.mode, 'local_ledger');
  assert.equal(ledger.reflected, false);
  const keyFile = path.join(d, 'elevenlabs.txt');
  fs.writeFileSync(keyFile, ' xi-key \n');
  assert.equal(S.readElevenKey({ env: { ELEVENLABS_KEY_FILE: keyFile } }), 'xi-key');
  assert.match(S.elevenKeyPath({ env: {}, home: 'H' }), /SYNK_보안[\\/]elevenlabs\.txt$/);
  const src = fs.readFileSync(path.join(REPO, 'tools', '라디오제작', 'lib', '자막.mjs'), 'utf8');
  assert.doesNotMatch(src, /OPENAI|openai/);
});

// ── 5. F0 화자 정렬 ───────────────────────────────────────────────────
const wordsFor = (spans) => spans.flatMap(({ speaker, from, to }) => {
  const out = [];
  for (let t = from; t < to - 0.25; t += 0.5) out.push({ text: '말', startMs: Math.round(t * 1000), endMs: Math.round((t + 0.45) * 1000), speaker });
  return out;
});

test('F0 화자 정렬: 저음 110Hz → host_left, 고음 220Hz → host_right로 코너가 달라도 같게, 근접 피치 · 1인은 host_shared', () => {
  const d = dir('f0');
  const a = tone(path.join(d, 'a.wav'), { sec: 6, segments: [{ from: 0, to: 3, freq: 110 }, { from: 3, to: 6, freq: 220 }] });
  const b = tone(path.join(d, 'b.wav'), { sec: 6, segments: [{ from: 0, to: 3, freq: 220 }, { from: 3, to: 6, freq: 110 }] });
  const spans = [{ speaker: 'speaker_0', from: 0, to: 3 }, { speaker: 'speaker_1', from: 3, to: 6 }];
  const ra = S.alignCornerSpeakers({ wavPath: a, words: wordsFor(spans) });
  const rb = S.alignCornerSpeakers({ wavPath: b, words: wordsFor(spans) });
  assert.equal(ra.mode, 'split');
  assert.deepEqual(ra.mapping, { speaker_0: 'host_left', speaker_1: 'host_right' });
  assert.deepEqual(rb.mapping, { speaker_0: 'host_right', speaker_1: 'host_left' });
  assert.ok(Math.abs(ra.f0.speaker_0 - 110) < 3 && Math.abs(ra.f0.speaker_1 - 220) < 5, JSON.stringify(ra.f0));
  const close = tone(path.join(d, 'c.wav'), { sec: 6, segments: [{ from: 0, to: 3, freq: 200 }, { from: 3, to: 6, freq: 210 }] });
  const rc = S.alignCornerSpeakers({ wavPath: close, words: wordsFor(spans) });
  assert.deepEqual([rc.mode, rc.reason, rc.mapping.speaker_0, rc.mapping.speaker_1], ['shared', 'close_pitch', 'host_shared', 'host_shared']);
  const solo = S.alignCornerSpeakers({ wavPath: a, words: wordsFor([{ speaker: 'speaker_0', from: 0, to: 6 }]) });
  assert.deepEqual([solo.mode, solo.reason], ['shared', 'single_speaker']);
});

// ── 6. 발음 교정 vs fact_mismatch ─────────────────────────────────────
test('발음 교정: 사전의 동음 · 외래어만 치환하고 병합 시 [첫 startMs, 마지막 endMs]를 보존, 숫자는 손대지 않는다', () => {
  const w = (text, s, e) => ({ text, startMs: s, endMs: e, speaker: 'speaker_0' });
  const words = [w('허깅', 100, 300), w('페이스는', 320, 700), w('오퍼스', 800, 1100), w('4.5를', 1150, 1500), w('기트허브에', 1600, 2000), w('삼점오', 2100, 2400)];
  const { words: out, changes } = S.correctPronunciation(words, { ...B.DEFAULT_PRONUNCIATION, '4.5를': '5.0을', '삼점오': '3.5' });
  assert.deepEqual(out.map((x) => [x.text, x.startMs, x.endMs]), [['허깅페이스는', 100, 700], ['오푸스', 800, 1100], ['4.5를', 1150, 1500], ['GitHub에', 1600, 2000], ['삼점오', 2100, 2400]]);
  assert.equal(changes.length, 3);
});

test('fact_mismatch: 원문과 다른 퍼센트 · 금액 · 법안명 · 기관명은 고치지 않고 경고, 같은 사실은 통과', () => {
  const anchors = B.buildGlossary([strongCard()]).factAnchors;
  const seg = (text, i) => ({ text, startMs: i * 1000, endMs: i * 1000 + 900, speaker: 'host_left' });
  const clean = S.detectFactMismatches([seg('점유율 35%에 투자 규모 1조 원입니다', 0), seg('2026년 1월 22일 AI 기본법 시행, 과기정통부 발표', 1), seg('인공지능 기본법은 중요합니다', 2)], anchors);
  assert.deepEqual(clean.mismatches, []);
  assert.equal(clean.hasFactMismatch, false);
  const bad = S.detectFactMismatches([seg('점유율 45%에 2조 원', 0), seg('AI 진흥법과 NIA 발표', 1)], anchors);
  assert.equal(bad.hasFactMismatch, true);
  assert.deepEqual(bad.mismatches.map((m) => [m.type, m.heard]), [['percent', '45%'], ['money', '2조 원'], ['law', 'AI 진흥법'], ['org', 'NIA']]);
});

// ── 7. 타임라인 병합 · SRT · 챕터 · 하이라이트 ────────────────────────────
test('audioStartSec만 더해 병합하고 1~2줄 srt · 다국어 srt · 유튜브 챕터 · 하이라이트를 만든다', async () => {
  const plan = H.planChapters([{ index: 1, title: '브리핑', samples: 48000 * 400 }, { index: 2, title: '산업 토론', samples: 48000 * 700 }, { index: 3, title: '정책 토론', samples: 48000 * 700 }]);
  const chapters = { sampleRate: 48000, corners: plan.corners };
  const words = S.mergeTimeline([
    { index: 1, words: [{ text: '첫', startMs: 0, endMs: 300, speaker: 'speaker_0' }], mapping: { speaker_0: 'host_left' } },
    { index: 2, words: [{ text: '둘째', startMs: 1000, endMs: 1400, speaker: 'speaker_1' }], mapping: { speaker_1: 'host_right' } },
  ], chapters);
  assert.equal(words[1].startMs, plan.corners[1].audioStartSample / 48 + 1000);
  assert.equal(words[1].speaker, 'host_right');
  const cues = S.buildCues([{ text: '가나다라마바사아자차카타파하', startMs: 0, endMs: 900, speaker: 'host_left' }, { text: '가나다라마바사아자차카타파하', startMs: 950, endMs: 1800, speaker: 'host_left' }]);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].lines.length, 2);
  assert.match(S.toSrt(cues), /^1\n00:00:00,000 --> 00:00:01,800\n/);
  const en = await S.translateCues(cues, async (t) => t.map(() => 'Hello there, this is the English line'));
  assert.equal(en[0].startMs, 0);
  assert.equal(S.buildYoutubeChapters(chapters), `00:00 브리핑\n06:41 산업 토론\n18:23 정책 토론`);
  assert.throws(() => S.buildYoutubeChapters({ sampleRate: 48000, corners: H.planChapters([{ samples: 48000 * 5, title: 'a' }, { samples: 48000 * 100, title: 'b' }, { samples: 48000 * 100, title: 'c' }]).corners }), /10초 미만/);

  const sentences = [];
  for (let i = 0; i < 30; i += 1) sentences.push({ speaker: i % 2 ? 'host_right' : 'host_left', startMs: i * 5000, endMs: i * 5000 + 4800, text: i >= 10 && i < 20 ? '규제 완화 오픈웨이트 쟁점' : '평범한 이야기' });
  const hl = S.selectHighlights(sentences, { keywords: ['규제', '오픈웨이트'] });
  assert.ok(hl.length >= 2 && hl.length <= 3);
  for (const h of hl) {
    assert.ok(h.durationSec >= 35 && h.durationSec <= 55, String(h.durationSec));
    assert.ok(sentences.some((s) => s.startMs === h.startMs) && sentences.some((s) => s.endMs === h.endMs), '문장 경계에 붙는다');
  }
  for (let i = 1; i < hl.length; i += 1) assert.ok(hl[i].startMs >= hl[i - 1].endMs, '겹치지 않는다');
  assert.ok(hl[0].keywordHits > 0 || hl[1].keywordHits > 0);
});

// ── 8. SSRF · 저작권 기본값 · 큐시트 ───────────────────────────────────
test('전역 유니캐스트 화이트리스트: 비전역 IPv4/IPv6 · 비표준 표기 · http · 막힌 출처를 모두 거부', () => {
  for (const ip of ['100.64.0.1', '127.0.0.1', '10.1.2.3', '169.254.1.1', '172.16.0.1', '172.31.255.255', '100.127.255.255', '198.19.255.255', '192.0.0.1', '192.0.2.1', '198.51.100.1', '240.0.0.1', '3fff::1', '3fff:fff::1', '192.168.1.1', '198.18.0.1', '203.0.113.5', '224.0.0.1', '255.255.255.255', '0.0.0.0',
    '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::1', '64:ff9b::8.8.8.8', '2002::1', '2001:db8::1', '100::1', '0177.0.0.1', '2130706433']) {
    assert.equal(A.isGlobalUnicastIp(ip), false, ip);
  }
  for (const ip of ['172.32.0.1', '172.15.255.255', '100.128.0.1', '100.63.255.255', '198.20.0.1', '192.0.1.1', '3ffe::1', '8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '2a00:1450:4001::200e']) assert.equal(A.isGlobalUnicastIp(ip), true, ip);
  const reason = (u) => A.checkUrl(u).reason;
  assert.equal(reason('http://example.com/a.mp4'), 'https_only');
  assert.equal(reason('ftp://example.com/a'), 'https_only');
  assert.equal(reason('https://0177.0.0.1/a'), 'nonstandard_ip');
  assert.equal(reason('https://2130706433/a'), 'nonstandard_ip');
  assert.equal(reason('https://0x7f.0.0.1/a'), 'nonstandard_ip');
  assert.equal(reason('https://127.1/a'), 'nonstandard_ip');
  assert.equal(reason('https://127.0.0.1/a'), 'non_global_ip');
  assert.equal(reason('https://[::1]/a'), 'non_global_ip');
  assert.equal(reason('https://[::ffff:127.0.0.1]/a'), 'non_global_ip');
  assert.equal(reason('https://user:pw@example.com/a'), 'credentials_in_url');
  assert.equal(reason('https://example.com:8443/a'), 'nonstandard_port');
  for (const u of ['https://www.youtube.com/watch?v=1', 'https://youtu.be/1', 'https://www.tiktok.com/@a/video/1', 'https://www.instagram.com/reel/1']) assert.equal(reason(u), 'blocked_source', u);
  assert.equal(A.checkUrl('https://github.com/a.gif').ok, true);
});

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(40)]);
function net(routes, dnsMap) {
  const requests = [];
  const resolver = async (host) => { if (!(host in dnsMap)) throw new Error(`dns ${host}`); return dnsMap[host]; };
  const request = async (opts) => {
    requests.push(opts);
    const r = routes[`${opts.host}${opts.path}`];
    if (!r) return { statusCode: 404, headers: {}, body: Buffer.alloc(0) };
    return { statusCode: r.status || 200, headers: r.headers || {}, body: r.body || Buffer.alloc(0) };
  };
  return { requests, resolver, request };
}

test('SSRF: 매 홉 DNS 재해석 · 검증한 IP로 직접 연결(Host/SNI는 원래 이름) · 리다이렉트로 사설망 가면 거기서 멈춘다', async () => {
  const n = net({
    'cdn.example.com/a.mp4': { status: 302, headers: { location: 'https://internal.example.com/secret' } },
    'ok.example.com/b.mp4': { headers: { 'content-type': 'application/octet-stream' }, body: MP4 },
  }, { 'cdn.example.com': ['93.184.216.34'], 'internal.example.com': ['10.0.0.5'], 'rebind.example.com': ['93.184.216.34', '127.0.0.1'], 'ok.example.com': ['93.184.216.34'] });
  const r1 = await A.validateAndFetchMedia({ url: 'https://cdn.example.com/a.mp4', type: 'video' }, { resolver: n.resolver, request: n.request });
  assert.deepEqual([r1.status, r1.reason], ['blocked', 'non_global_ip']);
  assert.equal(n.requests.length, 1, '사설 IP 홉에는 연결하지 않는다');
  const r2 = await A.validateAndFetchMedia({ url: 'https://rebind.example.com/x', type: 'video' }, { resolver: n.resolver, request: n.request });
  assert.equal(r2.reason, 'non_global_ip', 'DNS 결과 가운데 하나라도 비전역이면 거부');
  const out = dir('fetch');
  const r3 = await A.validateAndFetchMedia({ url: 'https://ok.example.com/b.mp4', type: 'video' }, { probeVideo: () => true, resolver: n.resolver, request: n.request, outDir: out, assetId: 'a1' });
  assert.deepEqual([r3.status, r3.kind, r3.fromHtml], ['ok', 'mp4', false], 'application/octet-stream도 매직바이트로 판정');
  assert.ok(fs.existsSync(r3.localPath) && path.basename(r3.localPath).startsWith('a1_'));
  const last = n.requests[n.requests.length - 1];
  assert.deepEqual([last.ip, last.host, last.path], ['93.184.216.34', 'ok.example.com', '/b.mp4']);
  const r4 = await A.validateAndFetchMedia({ url: 'https://ok.example.com/b.mp4', type: 'image' }, { resolver: n.resolver, request: n.request });
  assert.equal(r4.status, 'skipped_type_mismatch_or_no_media', '선언 type과 다르면 탈락');
  const hops = [];
  const loop = net(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [`loop.example.com/${i}`, { status: 302, headers: { location: `/${i + 1}` } }])), { 'loop.example.com': ['93.184.216.34'] });
  await assert.rejects(A.safeFetch('https://loop.example.com/0', { resolver: loop.resolver, request: loop.request, hops }), /too_many_redirects/);
  assert.equal(hops.length, 6, '최대 5홉 리다이렉트');
});

test('HTML 글 URL: 선언 type에 맞는 후보만, og:image뿐인 video는 탈락, 추출 자산은 tier 2 · rightsVerified false', async () => {
  const html = (body) => ({ headers: { 'content-type': 'text/html; charset=utf-8' }, body: Buffer.from(body) });
  const n = net({
    'blog.example.com/post': html('<html><head><meta property="og:image" content="https://img.example.com/logo.png"></head><body>글</body></html>'),
    'blog.example.com/video': html('<meta property="og:image" content="/thumb.png"><meta property="og:video" content="https://media.example.com/demo.mp4">'),
    'blog.example.com/fake': html('<meta name="twitter:player:stream" content="https://media.example.com/embed">'),
    'blog.example.com/chart': html('<head><meta property="og:image" content="/og.png"></head><body><img src="/chart.png"></body>'),
    'img.example.com/logo.png': { headers: { 'content-type': 'image/png' }, body: PNG },
    'media.example.com/demo.mp4': { headers: { 'content-type': 'video/mp4' }, body: MP4 },
    'media.example.com/embed': html('<iframe></iframe>'),
    'blog.example.com/chart.png': { headers: { 'content-type': 'image/png' }, body: PNG },
    'blog.example.com/thumb.png': { headers: { 'content-type': 'image/png' }, body: PNG },
  }, { 'blog.example.com': ['93.184.216.34'], 'img.example.com': ['93.184.216.35'], 'media.example.com': ['93.184.216.36'] });
  const opts = { resolver: n.resolver, request: n.request, probeVideo: () => true };
  assert.equal((await A.validateAndFetchMedia({ url: 'https://blog.example.com/post', type: 'video' }, opts)).status, 'skipped_type_mismatch_or_no_media');
  const v = await A.validateAndFetchMedia({ url: 'https://blog.example.com/video', type: 'video' }, opts);
  assert.deepEqual([v.status, v.kind, v.fromHtml, v.tier, v.rightsVerified, v.resolvedMediaUrl], ['ok', 'mp4', true, 2, false, 'https://media.example.com/demo.mp4']);
  const fake = await A.validateAndFetchMedia({ url: 'https://blog.example.com/fake', type: 'video' }, opts);
  assert.equal(fake.status, 'skipped_type_mismatch_or_no_media');
  assert.equal(fake.tried[0].reason, 'html_embed');
  const img = await A.validateAndFetchMedia({ url: 'https://blog.example.com/chart', type: 'image' }, opts);
  assert.equal(img.resolvedMediaUrl, 'https://blog.example.com/chart.png', '본문 <img>가 og:image보다 먼저');
  // 사람이 1순위로 승인해 둔 자산이라도 HTML에서 뽑혔으면 2순위로 강등
  const manifest = A.initAssetsManifest([{ title: 'c', mediaRefs: [{ url: 'https://blog.example.com/video', type: 'video', label: 'demo', sourceName: '공식 블로그' }] }],
    { approvals: { 'https://blog.example.com/video': { licenseType: 'open_license', licenseEvidenceUrl: 'https://blog.example.com/license', rightsVerified: true } } });
  assert.equal(manifest.assets[0].tier, 1);
  await A.fetchAssets(manifest, opts);
  assert.deepEqual([manifest.assets[0].tier, manifest.assets[0].rightsVerified, manifest.assets[0].licenseType], [2, false, 'unknown']);
});

test('assets_manifest 보수 기본값: 공공기관 도메인 · 이름이어도 unknown · tier 2 · false, 승인 근거가 있을 때만 1순위', () => {
  const m = A.initAssetsManifest([strongCard()], {
    approvals: { 'https://x.example.com/kogl2.png': { licenseType: 'kogl_2', licenseEvidenceUrl: 'https://x', rightsVerified: true } },
    ownRecordings: [{ path: 'own.mp4', label: 'SYNK 실측', keywords: ['실측'] }],
  });
  assert.deepEqual(['licenseType', 'tier', 'rightsVerified'].map((k) => m.assets[0][k]), ['unknown', 2, false]);
  assert.deepEqual(['licenseType', 'tier', 'rightsVerified'].map((k) => m.assets[1][k]), ['own_recording', 1, true]);
  const base = m.assets[0];
  assert.equal(A.applyApproval(base, { licenseType: 'kogl_1', licenseEvidenceUrl: 'https://www.kogl.or.kr/x', rightsVerified: true }).tier, 1);
  assert.equal(A.applyApproval(base, { licenseType: 'kogl_1', rightsVerified: true }).tier, 2, '근거 URL이 없으면 1순위 아님');
  const t2 = A.applyApproval(base, { licenseType: 'kogl_2', licenseEvidenceUrl: 'https://x', rightsVerified: true });
  assert.deepEqual([t2.tier, t2.rightsVerified], [2, true]);
});

function cueFixture() {
  const d = dir('cue-assets');
  const file = (n) => { const f = path.join(d, n); fs.writeFileSync(f, 'x'); return f; };
  return [
    { assetId: 't1', status: 'ok', localPath: file('t1.mp4'), kind: 'mp4', type: 'video', tier: 1, licenseType: 'kogl_1', rightsVerified: true, sourceName: '과학기술정보통신부', label: 'AI 기본법 일정', keywords: ['기본법'] },
    { assetId: 't2', status: 'ok', localPath: file('t2.gif'), kind: 'gif', type: 'gif', tier: 2, licenseType: 'unknown', rightsVerified: false, sourceName: 'X 시연', label: '라마 데모', keywords: ['라마'] },
    { assetId: 'own', status: 'ok', localPath: file('own.mp4'), kind: 'mp4', type: 'video', tier: 1, licenseType: 'own_recording', rightsVerified: true, sourceName: 'SYNK', label: '실측', keywords: ['실측'] },
  ];
}
const sent = (sec, text, dur = 14) => ({ startMs: sec * 1000, endMs: (sec + dur) * 1000, speaker: 'host_left', text });

test('큐시트: 출처 배지 필수 · 2순위 단일/누적 10초 · split_vs 상한과 shortClipPolicy · 미승인 2순위면 공개 차단', () => {
  const assets = cueFixture();
  const sentences = [sent(0, '기본법 시행 일정'), sent(30, '라마 데모의 한계'), sent(100, '라마 데모 성능 평가'), sent(200, '라마 품질 논란'), sent(300, '실측 결과는 라마 대비 빠르다'), sent(400, '실측 한 번 더')];
  const sheet = A.buildCueSheet({ sentences, assets });
  const by = Object.fromEntries(sheet.cues.map((c) => [c.startSec, c]));
  assert.equal(by[0].durationSec, 14);
  assert.equal(by[0].sourceBadge, '출처: 과학기술정보통신부 · 공공누리 제1유형');
  assert.equal(by[30].durationSec, 10, '2순위 단일 큐 10초');
  assert.equal(by[30].shortClipPolicy, 'loop');
  assert.equal(by[100], undefined, '같은 2순위 자산은 누적 10초를 다 써서 더 나오지 않는다');
  const total = sheet.cues.filter((c) => c.assetIds.includes('t2')).reduce((s, c) => s + c.durationSec, 0);
  assert.ok(total <= 10 + 1e-9);
  assert.ok(sheet.cues.every((c) => c.sourceBadge.trim()));
  assert.equal(sheet.publishBlockedReason, 'unverified_tier2_assets');
  const vs = A.buildCueSheet({ sentences: [sent(0, '실측 결과는 라마 대비 빠르다', 20)], assets });
  assert.deepEqual([vs.cues[0].layout, vs.cues[0].tier, vs.cues[0].durationSec, vs.cues[0].shortClipPolicy], ['split_vs', 2, 10, 'loop']);
  assert.deepEqual(vs.cues[0].sourceBadge.split(' / ').sort(), ['SYNK 실측 화면', '출처: X 시연'].sort(), '좌우 두 자산 배지 모두');
  const verified = A.buildCueSheet({ sentences, assets: assets.map((a) => ({ ...a, rightsVerified: true })) });
  assert.equal(verified.publishBlockedReason, null);
  // 쇼츠는 구간 안에서 누적 10초를 따로 센다
  const shorts = A.buildCueSheet({ sentences, assets, windowStartSec: 95, windowEndSec: 140 });
  assert.deepEqual(shorts.cues.map((c) => [c.startSec, c.durationSec]), [[100, 10]]);
});

// ── 9. 렌더 매니페스트 · 발행 묶음 통합 ─────────────────────────────────
test('render_manifest: 16x9는 hardsubs [] · 9x16은 한국어 hardsubs와 0초 기준 큐, manifest.rs 칸 이름 그대로', () => {
  const ep = dir('manifest');
  tone(path.join(ep, 'episode_full.wav'), { sec: 120, freq: 200 });
  const chapters = { sampleRate: 48000, corners: H.planChapters([{ index: 1, title: '브리핑', samples: 48000 * 40 }, { index: 2, title: '토론', samples: 48000 * 78.2 }]).corners };
  const assets = cueFixture();
  const sentences = [sent(2, '기본법 일정'), sent(50, '라마 데모 성능 분석'), sent(66, '라마 데모 한계 평가')];
  const sheet = A.buildCueSheet({ sentences, assets });
  const segs = [{ startSec: 0, endSec: 30, speaker: 'host_left' }, { startSec: 30, endSec: 90, speaker: 'speaker_9' }];
  const main = K.buildRenderManifest16x9({ episodeDir: ep, chapters, speakerSegments: segs, cueSheet: sheet });
  assert.deepEqual(main.hardsubs, []);
  assert.equal(main.mode, '16x9');
  assert.equal(main.audioWavPath, 'episode_full.wav');
  assert.deepEqual(Object.keys(main.chapters[1]), ['cornerIndex', 'title', 'audioStartSec', 'jingleStartSec']);
  assert.equal(main.chapters[0].jingleStartSec, null);
  assert.equal(main.speakerSegments[1].speaker, 'host_shared', '모르는 화자는 host_shared로');
  assert.deepEqual(Object.keys(main.cueSheet[0]).sort(), ['assets', 'caption', 'durationSec', 'id', 'layout', 'rightsVerified', 'sourceBadge', 'startSec', 'tier']);
  assert.deepEqual(Object.keys(main.cueSheet[0].assets[0]).sort(), ['kind', 'label', 'path', 'rightsVerified', 'shortClipPolicy', 'tier']);
  for (const c of main.cueSheet) for (const a of c.assets) assert.ok(fs.existsSync(path.resolve(ep, a.path)), a.path);
  // 미승인 2순위(t2)가 든 큐는 렌더러와 같은 까닭으로 막히고, 승인하면 통과한다.
  const blocked = K.validateRenderManifest(main);
  assert.ok(blocked.length && blocked.every((e) => /2순위 자산 권리 미확인 .*t2\.gif/.test(e)), blocked.join(' | '));
  const verifiedMain = K.buildRenderManifest16x9({ episodeDir: ep, chapters, speakerSegments: segs, cueSheet: A.buildCueSheet({ sentences, assets: assets.map((a) => ({ ...a, rightsVerified: true })) }) });
  assert.deepEqual(K.validateRenderManifest(verifiedMain), []);
  assert.ok(K.validateRenderManifest({ ...main, hardsubs: [{ startSec: 0, endSec: 1, text: 'x' }] }).includes('16x9 본편 hardsubs는 비어 있어야 함'));

  const cuesKo = [{ startMs: 46000, endMs: 49000, text: '쇼츠 자막 한 줄', lines: ['쇼츠 자막 한 줄'], speaker: 'host_left' }, { startMs: 200000, endMs: 201000, text: '밖', speaker: 'host_left' }];
  const highlight = { id: 'hl_1', startSec: 45, endSec: 90 };
  const s = K.buildShortsManifest({ episodeDir: ep, highlight, sentences, cuesKo, speakerSegments: segs, assets, chapters });
  assert.equal(s.manifest.mode, '9x16');
  assert.deepEqual(s.manifest.hardsubs, [{ startSec: 1, endSec: 4, text: '쇼츠 자막 한 줄', speaker: 'host_left' }]);
  assert.equal(C.readWavInfo(s.audioPath).totalSamples, 45 * 48000);
  assert.deepEqual(s.manifest.cueSheet.map((c) => [c.startSec, c.durationSec, c.tier]), [[5, 10, 2]], '2순위 누적 10초 — 66초 큐는 빠짐');
  assert.equal(s.manifest.chapters[0].cornerIndex, 2);
  const cornerMeta = { 1: { sideALabel: '다른 코너' }, 2: { subtitle: '안건', sideALabel: '빠른 도입', sideBLabel: '신중론' } };
  const labeled = K.buildShortsManifest({ episodeDir: ep, highlight, sentences, cuesKo, speakerSegments: segs, assets, chapters, cornerMeta, outDir: path.join(ep, 'shorts-label') }).manifest.chapters[0];
  assert.deepEqual([labeled.subtitle, labeled.sideALabel, labeled.sideBLabel], ['안건', '빠른 도입', '신중론'], '쇼츠에도 입장 글이 실린다');
  for (const c of s.manifest.cueSheet) for (const a of c.assets) assert.ok(fs.existsSync(path.resolve(ep, 'shorts', a.path)));
  const shortsBlocked = K.validateRenderManifest(s.manifest);
  assert.ok(shortsBlocked.length > 0 && shortsBlocked.every((e) => /2순위 자산 권리 미확인/.test(e)));
  const vs = K.buildShortsManifest({ episodeDir: ep, highlight, sentences, cuesKo, speakerSegments: segs, assets: assets.map((a) => ({ ...a, rightsVerified: true })), chapters, outDir: path.join(ep, 'shorts-verified') });
  assert.deepEqual(K.validateRenderManifest(vs.manifest), []);
  assert.throws(() => K.buildShortsManifest({ episodeDir: ep, highlight: { id: 'x', startSec: 0, endSec: 20 }, sentences, cuesKo, assets, chapters }), /35~55초/);
});

test('발행 묶음: sns-publisher buildPlan/validateItem 오류 0건, 사실 불일치 · 미승인 2순위는 --초안에서만', () => {
  const root = dir('publish');
  const ch = '00:00 1부 브리핑\n07:12 2부 산업 토론\n21:40 3부 정책 토론\n36:05 4부 내일의 액션';
  const chEn = '00:00 Part 1 Briefing\n07:12 Part 2 Industry\n21:40 Part 3 Policy\n36:05 Part 4 Actions';
  const video = path.join(root, 'v.mp4');
  fs.writeFileSync(video, MP4);
  const args = { outRoot: root, title: 'AI 토론 라디오 1회', description: K.composeDescription('이번 주 AI 토론', ch), en: { title: 'AI Debate Radio #1', description: K.composeDescription('This week', chEn) },
    srtKo: '1\n00:00:00,000 --> 00:00:01,000\n안녕\n', srtEn: '1\n00:00:00,000 --> 00:00:01,000\nHello\n', videoPath: video, durationSec: 2400 };
  const r = K.buildPublishBundle(args);
  const m = C.readJson(path.join(r.dir, '원고.json'));
  assert.deepEqual([m.brand, m.platform, m.format, m.language, m.audioLanguage], ['synkbrief', 'YouTube', 'radio-longform', 'ko', 'ko']);
  assert.deepEqual([m.containsSyntheticMedia, m.durationSec], [true, 2400]);
  assert.deepEqual(m.autoDubPolicy, { targetLanguages: ['en'], manualReviewFirstEpisodes: 5 });
  const plan = P.buildPlan({ root, accountsFile: P.DEFAULT_ACCOUNTS });
  const item = plan.items.find((i) => i.id === '01-synkbrief-youtube');
  assert.equal(item.accountKey, 'synkbrief-youtube');
  assert.deepEqual(item.errors, []);
  assert.deepEqual(P.validateItem(item), []);
  assert.deepEqual(item.localizations.en.title, 'AI Debate Radio #1');
  assert.deepEqual(item.subtitles.map((f) => path.basename(f)).sort(), ['subtitles-en.srt', 'subtitles-ko.srt']);

  assert.throws(() => K.buildPublishBundle({ ...args, outRoot: dir('blocked1'), hasFactMismatch: true }), (e) => e.code === 'PUBLISH_BLOCKED' && e.reasons.includes('fact_mismatch'));
  assert.throws(() => K.buildPublishBundle({ ...args, outRoot: dir('blocked2'), publishBlockedReason: 'unverified_tier2_assets' }), (e) => e.code === 'PUBLISH_BLOCKED');
  const draft = K.buildPublishBundle({ ...args, outRoot: dir('draft'), hasFactMismatch: true, publishBlockedReason: 'unverified_tier2_assets', draft: true });
  assert.deepEqual(C.readJson(path.join(draft.dir, '원고.json')).draftReasons, ['fact_mismatch', 'unverified_tier2_assets']);
  assert.equal(P.buildPlan({ root: path.dirname(draft.dir), accountsFile: P.DEFAULT_ACCOUNTS }).items[0].publish.visibility, 'private', '초안은 비공개');
  // CB10: 초안은 공개·예약을 발행 검사에서 막는다
  const draftItem = P.buildPlan({ root: path.dirname(draft.dir), accountsFile: P.DEFAULT_ACCOUNTS }).items[0];
  assert.equal(draftItem.draft, true);
  assert.deepEqual(draftItem.errors, []);
  assert.ok(P.validateItem({ ...draftItem, publish: { visibility: 'public' } }).some((e) => e.includes('초안 묶음')));
  assert.ok(P.validateItem({ ...draftItem, publish: { visibility: 'private', publishAt: '2099-01-01T00:00:00Z' } }).some((e) => e.includes('초안 묶음')), 'GB4');
  // GD3 · CD4: 다시 만들면 옛 썸네일은 사라지고, 새 준비가 실패하면 옛 묶음이 그대로다
  const thumb = path.join(root, 't.png');
  fs.writeFileSync(thumb, PNG);
  K.buildPublishBundle({ ...args, thumbnailPath: thumb });
  fs.writeFileSync(path.join(r.dir, '메모.md'), '메모');
  const locked = mock.method(fs, 'copyFileSync', () => { throw new Error('복사 중단'); });
  try { assert.throws(() => K.buildPublishBundle({ ...args, title: '새 제목', thumbnailPath: thumb }), /복사 중단/); } finally { locked.mock.restore(); }
  assert.equal(C.readJson(path.join(r.dir, '원고.json')).title, args.title);
  K.buildPublishBundle({ ...args, title: '새 제목', videoPath: path.join(r.dir, 'video.mp4') });
  assert.deepEqual([fs.existsSync(path.join(r.dir, 'thumbnail.png')), C.readJson(path.join(r.dir, '원고.json')).title, fs.existsSync(path.join(r.dir, '메모.md')), fs.existsSync(path.join(r.dir, 'video.mp4'))], [false, '새 제목', true, true]);
  assert.deepEqual(fs.readdirSync(root).filter((x) => x.startsWith('.')), []);
  K.buildPublishBundle(args);
  assert.deepEqual(P.validateItem({ ...item, publish: { visibility: 'public' } }), []);
  // GA1 · GB8
  assert.throws(() => K.buildPublishBundle({ ...args, outRoot: dir('lastch'), durationSec: 36 * 60 + 10 }), /마지막 챕터 구간이 10초 미만/);
  assert.throws(() => K.buildPublishBundle({ ...args, outRoot: dir('nochapter'), en: { title: 't', description: 'none' } }), /챕터가 3개 미만\(0개\)/);
  // CB1 · GB14: 없는 자막 경로나 시각 줄 없는 자막은 쓰지 않는다(묶음도 만들지 않는다)
  const missingSrt = path.join(root, 'subtitles-en.srt');
  for (const over of [{ srtEn: undefined, srtEnPath: missingSrt }, { srtEn: missingSrt }]) {
    const out = path.join(ROOT, 'nosrt');
    assert.throws(() => K.buildPublishBundle({ ...args, ...over, outRoot: out }), /영어 자막 파일 없음: .*subtitles-en\.srt/);
    assert.equal(fs.existsSync(out), false);
  }
  const plainSrt = path.join(root, 'plain.srt');
  fs.writeFileSync(plainSrt, '자막 아님');
  assert.throws(() => K.buildPublishBundle({ ...args, srtEn: undefined, srtEnPath: plainSrt, outRoot: dir('plain') }), /시각 줄/);
  // GB15: 영상 없이 다시 만들면 지난 영상이 발행 자리에 남지 않는다
  const noVideo = K.buildPublishBundle({ ...args, videoPath: null });
  assert.equal(fs.existsSync(path.join(noVideo.dir, 'video.mp4')), false);
  assert.ok(P.buildPlan({ root, accountsFile: P.DEFAULT_ACCOUNTS }).items[0].errors.includes('video.mp4 없음'));
  assert.throws(() => K.buildPublishBundle({ ...args, outRoot: dir('badch'), description: '00:00 a\n00:05 b' }), (e) => e.code === 'BUNDLE_INVALID');
});

// ── 10. 1차 교차 검수(2026-12-04) 지적 회귀 ──────────────────────────────
test('GC1: 호스트 없는 주소는 출처가 아니다', () => {
  for (const u of ['https://?', 'https://', 'https://#x', 'https://localhost', 'https://a b.com', 'ftp://a.example.com', 'javascript:alert(1)', null]) assert.equal(B.isSourceUrl(u), false, String(u));
  for (const u of ['https://www.msit.go.kr/a?b=1', 'http://1.2.3.4/x', ' https://한국.kr/a ']) assert.equal(B.isSourceUrl(u), true, u);
  const d = strongCard().debate;
  const fake = strongCard({ debate: { ...d, keyFacts: [{ text: 'x', url: 'https://?', date: '2026-01-22' }], sideA: [{ text: 'a', url: 'https://?' }], sideB: [{ text: 'b', url: 'https://?' }] } });
  assert.deepEqual(B.evaluateCornerGate(fake, { format: '토론' }).reasons, ['no_official_keyfact', 'no_sideA', 'no_sideB']);
});

test('GC2 · CC4: 한글 계정명과 이름은 지우고 일반 낱말은 그대로 둔다', () => {
  const t = (x) => B.anonymizeOpinion(x, 'x').replace('[x] ', '');
  assert.equal(t('@홍길동 의견에 동의합니다'), '의견에 동의합니다');
  for (const keep of ['video demo 좋다', '좋은 아이디어 입니다', 'nearby 서버', '선생님 말씀', '부모님께 감사', '아저씨가 맑은날씨 좋다', '날씨, 솜씨, 글씨']) assert.equal(t(keep), keep);
  for (const keep of ['built by Meta, not by OpenAI', 'beaten by Qwen on coding', '클러스터(커뮤니티 배포판)']) assert.equal(t(keep), keep);
  assert.equal(t('a.b+x@mail.c-d.co.kr 메일'), '메일');
  for (const [raw, gone] of [['박지민님이 말했다', /박지민/], ['홍길동 씨 의견', /홍길동/], ['작성자: 홍길동 글', /홍길동/], ['닉네임 kim99 글', /kim99/], ['ID: abc123', /abc123/], ['Posted by: kimdev 글', /kimdev/], ['Author: kimdev', /kimdev/], ['김민수(레딧 댓글) 편해졌어요', /김민수|레딧/], ['홍길동 (커뮤니티 작성) 글', /홍길동/], ['「@누구야」', /누구야/]]) assert.doesNotMatch(t(raw), gone);
});

test('GC3: URL이 없어 소스에서 빠진 주장의 수치는 기준표에 넣지 않는다', () => {
  const d = strongCard().debate;
  const g = B.buildGlossary([strongCard({ summary: '요약에만 있는 77%', debate: { ...d, sideA: [...d.sideA, { text: '900억 원 효과', url: null }] } })]);
  const nums = g.factAnchors.numbers.map((n) => n.norm);
  assert.equal(nums.includes('900억원'), false);
  assert.equal(nums.includes('77%'), false);
  assert.ok(nums.includes('35%'));
});

test('GC4: 지시문이 500자를 넘으면 지난 회차 파일을 하나도 바꾸지 않는다 · 보류된 코너의 옛 소스는 치운다', () => {
  const out = dir('brief-atomic');
  const snapshot = () => Object.fromEntries(fs.readdirSync(out, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(out, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
  B.writeEpisodeBrief(out, [strongCard()], { collectedAt: '2026-12-04' });
  const before = snapshot();
  assert.ok(fs.existsSync(path.join(out, 'brief', 'corner_03', 'corner.json')), 'CB5: 처음엔 있었다');
  assert.throws(() => B.writeEpisodeBrief(out, [strongCard({ debate: { ...strongCard().debate, motion: '가'.repeat(400) } })], { collectedAt: '2026-12-05' }), (e) => e.code === 'FOCUS_PROMPT_TOO_LONG');
  assert.deepEqual(snapshot(), before);
  B.writeEpisodeBrief(out, [], {});
  assert.equal(fs.existsSync(path.join(out, 'brief', 'corner_03', 'corner.json')), false);
});

test('GC5 · GC6 · GC7: 부호 · 완전한 날짜 · 달러 금액을 정확히 비교한다', () => {
  const norms = (t) => F.extractNumbers(t).map((n) => n.norm);
  assert.deepEqual(['성장률 5%', '성장률 -5%', '성장률 −5%', '성장률 마이너스 5%', '10-20%', '- 35% 점유'].map((t) => norms(t).join()), ['5%', '-5%', '-5%', '-5%', '10%,20%', '35%']);
  assert.deepEqual(['2026-01-22', '2026년 1월 22일', '2026.1.22', '2026년 1월', '1월 22일', '2026년'].map((t) => norms(t).join()), ['2026-1-22', '2026-1-22', '2026-1-22', '2026-1', '1-22', '2026년']);
  for (const t of ['$1 billion', '1bn dollars', '1B달러', '10억 달러', '$1B']) assert.deepEqual(norms(t), ['10억달러'], t);
  for (const t of ['$1 million', '100만 달러', '1백만달러']) assert.deepEqual(norms(t), ['100만달러'], t);
  for (const t of ['$1.2 trillion', '1조 2000억 달러', '1조 2천억 달러']) assert.deepEqual(norms(t), ['12000억달러'], t);
  // CD1 · GD7
  for (const [t, n] of [['1조 2천억 원', '1조2000억원'], ['1조 9천억 원', '1조9000억원'], ['1.2조 원', '1조2000억원'], ['3천억 원', '3000억원'], ['3,000억원', '3000억원'], ['5천만 원', '5000만원'], ['2천 명', '2000명'], ['5백만 명', '500만명'], ['1천5백억 원', '1500억원'],
    ['10-30%', '10%,30%'], ['20~30%', '20%,30%'], ['10-20억 원', '10억원,20억원'], ['-5~10%', '-5%,10%']]) assert.equal(norms(t).join(), n, t);
  const range = F.buildFactAnchors(['도입률 10-30%']);
  assert.deepEqual(S.detectFactMismatches([{ text: '도입률 20-30%' }], range).mismatches.map((m) => m.norm), ['20%']);
  const anchors = F.buildFactAnchors(['2026-01-22 발표', '2026-02-15 발표', '성장률 5%', '투자 $1 billion']);
  const bad = (text) => S.detectFactMismatches([{ text, startMs: 0, endMs: 1 }], anchors).mismatches.map((m) => m.norm);
  assert.deepEqual(bad('2026년 1월 22일에 10억 달러, 성장률 5%. 1월 22일, 2026년 2월'), []);
  assert.deepEqual(bad('2026년 2월 22일'), ['2026-2-22']);
  assert.deepEqual(bad('2월 22일'), ['2-22']);
  assert.deepEqual(bad('성장률 -5%'), ['-5%']);
});

test('CC3 · GC17: 기관명과 법안명은 다른 말이나 다른 이름을 같은 것으로 보지 않는다', () => {
  for (const t of ['AI 교육부터 바꿔야 합니다', '교육부문', '산업부문에서', '산업부터', '금융위기', 'CALIFORNIA']) assert.deepEqual(F.extractOrgs(t), [], t);
  for (const t of ['교육부는', '교육부에서는', '교육부 발표', '금융위가', '산업부 관계자', '교육부장관은', 'NIA가']) assert.equal(F.extractOrgs(t).length, 1, t);
  const anchors = F.buildFactAnchors(['AI 기본법']);
  const bad = (text) => S.detectFactMismatches([{ text, startMs: 0, endMs: 1 }], anchors).mismatches.map((m) => m.norm);
  assert.deepEqual(bad('어제 AI기본법, 인공지능 기본법은, 한국 AI 기본법 이번 법안'), []);
  assert.deepEqual(bad('생성AI기본법'), ['생성ai기본법']);
  assert.deepEqual(bad('생성 AI 기본법'), ['생성ai기본법']);
});

test('GC21: mediaRefs가 배열이 아니면 버리지 않고 스키마 오류로 남긴다', () => {
  for (const bad of [null, {}, 'x', 3]) assert.ok(B.normalizeAndValidateCard(strongCard({ mediaRefs: bad })).errors.some((e) => e.includes('mediaRefs')), JSON.stringify(bad));
});

test('GC8 · CC7: 끝점이 붙은 막힌 도메인도 거부하고 리다이렉트에서도 막는다', async () => {
  for (const u of ['https://www.youtube.com./watch?v=1', 'https://youtu.be./x']) assert.equal(A.checkUrl(u).reason, 'blocked_source', u);
  const n = net({ 'ok.example.com/a': { status: 302, headers: { location: 'https://youtu.be./x' } } }, { 'ok.example.com': ['93.184.216.34'] });
  await assert.rejects(A.safeFetch('https://ok.example.com/a', n), (e) => e.code === 'blocked_source');
});

test('GC9: 소리만 든 M4A는 영상으로 받지 않고 다음 후보로 넘어간다', { skip: !hasFfmpeg && 'ffmpeg 없음' }, async () => {
  const d = dir('probe');
  const run = (args) => assert.equal(childProcess.spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { windowsHide: true }).status, 0);
  run(['-f', 'lavfi', '-i', 'sine=d=0.3', '-c:a', 'aac', path.join(d, 'a.m4a')]);
  run(['-f', 'lavfi', '-i', 'color=s=64x64:d=0.3', '-pix_fmt', 'yuv420p', path.join(d, 'v.mp4')]);
  const [audio, video] = ['a.m4a', 'v.mp4'].map((f) => fs.readFileSync(path.join(d, f)));
  const n = net({
    'e.example.com/p': { headers: { 'content-type': 'text/html' }, body: Buffer.from('<video><source src="/a.m4a"><source src="/v.mp4"></video>') },
    'e.example.com/a.m4a': { headers: { 'content-type': 'video/mp4' }, body: audio }, 'e.example.com/v.mp4': { headers: { 'content-type': 'video/mp4' }, body: video },
  }, { 'e.example.com': ['93.184.216.34'] });
  const r = await A.validateAndFetchMedia({ url: 'https://e.example.com/p', type: 'video' }, n);
  assert.deepEqual([r.status, r.resolvedMediaUrl, r.tried[0].reason], ['ok', 'https://e.example.com/v.mp4', 'no_video_stream']);
  assert.equal((await A.validateAndFetchMedia({ url: 'https://e.example.com/a.m4a', type: 'video' }, n)).reason, 'no_video_stream');
});

test('GC10: 다시 받은 파일이 바뀌면 권리 승인을 지우고, 새 승인 기록이 있어야 다시 켠다', async () => {
  const url = 'https://e.example.com/p.png';
  const card = { title: 'c', mediaRefs: [{ url, type: 'image', label: '표', sourceName: 's' }] };
  const approval = (verifiedDate) => ({ licenseType: 'kogl_1', licenseEvidenceUrl: 'https://e.example.com/l', rightsVerified: true, verifiedDate });
  const get = async (tail, date, previous) => A.fetchAssets(A.initAssetsManifest([card], { approvals: { [url]: approval(date) } }), {
    ...net({ 'e.example.com/p.png': { body: Buffer.concat([PNG, Buffer.from(tail)]) } }, { 'e.example.com': ['93.184.216.34'] }), previous });
  const rights = (m) => [m.assets[0].tier, m.assets[0].rightsVerified, m.assets[0].licenseType];
  const first = await get('a', 'd1', null);
  assert.deepEqual(rights(first), [1, true, 'kogl_1']);
  assert.deepEqual(rights(await get('a', 'd1', first)), [1, true, 'kogl_1'], '그대로면 승인 유지');
  const changed = await get('b', 'd1', first);
  assert.deepEqual(rights(changed), [2, false, 'unknown']);
  const again = await get('b', 'd1', changed);
  assert.deepEqual(rights(again), [2, false, 'unknown'], '같은 승인으로는 다시 켜지지 않는다');
  assert.deepEqual(rights(await get('b', 'd2', again)), [1, true, 'kogl_1']);
  const moved = await A.fetchAssets(A.initAssetsManifest([card], { approvals: { [url]: approval('d1') } }), {
    ...net({ 'e.example.com/p.png': { status: 302, headers: { location: '/q.png' } }, 'e.example.com/q.png': { body: Buffer.concat([PNG, Buffer.from('a')]) } }, { 'e.example.com': ['93.184.216.34'] }), previous: first });
  assert.deepEqual(rights(moved), [1, true, 'kogl_1'], 'CD2: 파일이 같으면 서명 주소가 바뀌어도 유지');
  // GD2: 바뀐 파일을 받아도 승인받은 옛 파일은 그대로 남는다
  const outDir = dir('rights-out');
  const fetchTo = async (tail) => (await A.fetchAssets(A.initAssetsManifest([card]), { ...net({ 'e.example.com/p.png': { body: Buffer.concat([PNG, Buffer.from(tail)]) } }, { 'e.example.com': ['93.184.216.34'] }), outDir })).assets[0];
  const oldFile = await fetchTo('a'), newFile = await fetchTo('b');
  assert.notEqual(oldFile.localPath, newFile.localPath);
  assert.equal(C.sha256File(oldFile.localPath), oldFile.sha256);
  assert.deepEqual(fs.readdirSync(outDir).filter((x) => x.includes('.tmp.')), []);
});

test('GC11 · CC5: 같은 파일은 주소가 달라도 누적 10초, 최소 길이보다 짧은 큐는 만들지 않는다', () => {
  const asset = (over) => ({ status: 'ok', localPath: 'x.mp4', kind: 'mp4', type: 'video', tier: 2, rightsVerified: true, sourceName: 'src', keywords: ['라마'], ...over });
  const total = (assets) => A.buildCueSheet({ sentences: [sent(0, '라마 성능 하나'), sent(70, '라마 성능 둘'), sent(140, '라마 성능 셋')], assets }).cues.reduce((n, c) => n + c.durationSec, 0);
  assert.equal(A.assetIdFor('https://e.com/v#t=10'), A.assetIdFor('https://e.com/v#t=20'));
  assert.equal(total([asset({ assetId: 'a', url: 'https://e.com/v#t=10' }), asset({ assetId: 'b', url: 'https://e.com/v#t=20' })]), 10);
  assert.equal(total([asset({ assetId: 'a', url: 'https://e.com/1', sha256: 'same' }), asset({ assetId: 'b', url: 'https://e.com/2', sha256: 'same' })]), 10);
  assert.equal(total([asset({ assetId: 'a', sha256: '1' }), asset({ assetId: 'b', sha256: '2' })]), 20);
  // GD13: 해상도만 다른 같은 원본은 합쳐 10초
  const pair = (x, y) => total([asset({ assetId: 'a', sha256: '1', cardTitle: 'c', label: x }), asset({ assetId: 'b', sha256: '2', cardTitle: 'c', label: y })]);
  assert.deepEqual([pair('데모 HD', '데모 720p'), pair('데모 하나', '데모 둘')], [10, 20]);
  const flicker = A.buildCueSheet({ sentences: [sent(0, '라마 성능 하나', 9.9), sent(70, '라마 성능 둘', 9)], assets: [asset({ assetId: 'a' })] });
  assert.deepEqual(flicker.cues.map((c) => c.durationSec), [9.9]);
  assert.deepEqual(A.buildCueSheet({ sentences: [sent(0, '라마')], assets: [asset({ assetId: 'a' })], windowEndSec: 3 }).cues, []);
});

test('CC6 · GC23: 흔한 낱말과 낱말 일부로는 맞지 않고, 비교 화면 두 번째 자산도 놓이는 시각으로 60초를 잰다', () => {
  assert.deepEqual(A.assetKeywords({ label: 'AI 모델 데모', cardTitle: 'GPT-5 정책' }), ['gpt-5']);
  assert.equal(A.keywordMatches('ai', 'openai said'), false);
  assert.equal(A.keywordMatches('gpt-5', 'GPT-5는 빠르다'), true);
  const assets = [['one', '하나'], ['two', '둘째']].map(([assetId, k]) => ({ assetId, status: 'ok', localPath: 'x', kind: 'mp4', type: 'video', tier: 1, rightsVerified: true, sourceName: 'src', label: 'l', keywords: [k] }));
  const sheet = A.buildCueSheet({ sentences: [sent(0, '둘째', 10), sent(55, '하나 비교', 10), sent(62, '둘째 다시', 5)], assets });
  assert.deepEqual(sheet.cues.find((c) => c.startSec === 55).assetIds, ['one']);
});

test('GC22: 조금씩 흘려 보내는 응답도 전체 시간으로 끊는다', async () => {
  const { EventEmitter } = require('node:events');
  let drip;
  const guard = setTimeout(() => clearInterval(drip), 3000); // GB5: 끊기지 않아도 시험이 멈추지 않게
  guard.unref();
  const requestImpl = (opts, onResponse) => {
    const req = new EventEmitter();
    req.destroy = (e) => { clearInterval(drip); req.emit('error', e); };
    req.end = () => { const res = new EventEmitter(); res.statusCode = 200; res.headers = {}; onResponse(res); drip = setInterval(() => res.emit('data', Buffer.from('x')), 2); drip.unref(); };
    return req;
  };
  await assert.rejects(A.defaultRequest({ ip: '93.184.216.34', host: 'e.com', path: '/', timeoutMs: 1000, totalTimeoutMs: 40, requestImpl }), /download_total_timeout/);
  clearTimeout(guard); clearInterval(drip);
  // CB3 · GB2: 검증한 IP로 붙고 SNI · Host는 원래 이름. GD17: HTML은 2MB를 넘는 순간 끊는다
  let opts, sentBytes = 0;
  const stream = (type, total) => (o, onResponse) => {
    opts = o;
    const req = new EventEmitter();
    let dead = false;
    req.destroy = (e) => { dead = true; req.emit('error', e); };
    req.end = () => { const res = new EventEmitter(); res.statusCode = 200; res.headers = { 'content-type': type }; onResponse(res); sentBytes = 0; while (!dead && sentBytes < total) { sentBytes += 65536; res.emit('data', Buffer.alloc(65536)); } if (!dead) res.emit('end'); };
    return req;
  };
  const go = (type, total, extra) => A.defaultRequest({ ip: '93.184.216.34', host: 'e.com', path: '/p', requestImpl: stream(type, total), ...extra });
  assert.equal((await go('video/mp4', 5 * 1024 * 1024)).statusCode, 200);
  assert.deepEqual([opts.host, opts.servername, opts.headers.Host, opts.path, opts.port], ['93.184.216.34', 'e.com', 'e.com', '/p', 443]);
  await assert.rejects(go('text/html; charset=utf-8', 5 * 1024 * 1024), /too_large/);
  assert.ok(sentBytes <= A.MAX_HTML_BYTES + 65536);
  await assert.rejects(go('video/mp4', 200000, { maxBytes: 100000 }), /too_large/);
});

test('GC12: 셀 수 없는 예산 값이면 유료 요청을 보내지 않는다', async () => {
  const month = new Date().toISOString().slice(0, 7);
  const base = { ...S.DEFAULT_BUDGET, mode: 'local_ledger', monthlyMinutesLimit: 300 };
  const check = (over) => S.checkScribeBudget({ minutes: 1, key: 'k', month, budget: { ...base, ...over }, fetchImpl: async () => { throw new Error('부르면 안 됨'); } });
  for (const over of [{ monthlyMinutesLimit: '300분' }, { monthlyMinutesLimit: null }, { monthlyMinutesLimit: 0 }, { monthlyMinutesLimit: Infinity }, { ledger: { month, usedMinutes: 'x' } }, { ledger: { month, usedMinutes: -5 } }, { safetyFactor: 'x' }, { mode: 'subscription', creditsPerMin: 'x' }]) {
    await assert.rejects(check(over), (e) => e.code === 'SCRIBE_BUDGET', JSON.stringify(over));
  }
  assert.equal((await check({ ledger: { month, usedMinutes: 10 } })).remaining, 290);
});

const scribeCorner = (d, index = 1) => { const wavPath = tone(path.join(d, `c${index}.wav`), { sec: 1, freq: 150 + index }); return { index, wavPath, wavSha256: C.sha256File(wavPath), samples: 48000 * 60 }; };
const SCRIBE_OK = JSON.stringify({ words: [{ text: '안녕', start: 0.1, end: 0.4, type: 'word', speaker_id: 'speaker_0' }] });

test('GC13: 같은 코너를 동시에 받아쓰면 한 번만 보낸다', async () => {
  const d = dir('scribe-race');
  const corner = scribeCorner(d);
  let posts = 0;
  const fetchImpl = async () => { posts += 1; await new Promise((r) => setTimeout(r, 60)); return new Response(SCRIBE_OK); };
  const rs = await Promise.all([1, 2, 3].map(() => S.transcribeCorner({ corner, cacheDir: d, key: 'k', fetchImpl, lockOptions: { retryMs: 5 } })));
  assert.equal(posts, 1);
  assert.deepEqual(rs.map((r) => r.cached).sort(), [false, true, true]);
  assert.deepEqual(fs.readdirSync(d).filter((f) => f.endsWith('.lock')), []);
});

test('GC14 · CC2: 잘린 응답이나 낱말 없는 응답은 캐시하지 않고, 남아 있던 깨진 캐시도 믿지 않는다', async () => {
  const d = dir('scribe-broken');
  const corner = scribeCorner(d);
  const file = S.transcriptPath(d, 1, S.scribeCacheKey(corner.wavSha256));
  for (const body of ['{"words":[{"te', '', '{}', '{"words":[]}', '{"words":{}}', '{"words":[{"type":"audio_event","text":"(웃음)"}]}', '{"words":[{"type":"word","text":" "}]}',
    '{"words":[{"type":"word","text":"말"}]}', '{"words":[{"type":"word","text":"말","start":0,"end":null}]}', '{"words":[{"type":"word","text":"말","start":2,"end":1}]}', '{"words":[{"type":"word","text":"말","start":0,"end":1},{"type":"word","text":"말","start":"x","end":2}]}']) {
    await assert.rejects(S.transcribeCorner({ corner, cacheDir: d, key: 'k', fetchImpl: async () => new Response(body) }), /깨졌거나 낱말이 없습니다/);
    assert.equal(fs.existsSync(file), false);
  }
  fs.writeFileSync(file, '{}');
  assert.equal((await S.transcribeCorner({ corner, cacheDir: d, key: 'k', fetchImpl: async () => new Response(SCRIBE_OK) })).cached, false);
});

test('GC15 · CC1: 2부가 실패해도 이미 보낸 1부 분량은 장부에 남는다', async () => {
  const d = dir('scribe-ledger');
  const budgetFile = path.join(d, 'budget.json');
  C.writeJsonAtomic(budgetFile, { mode: 'local_ledger', monthlyMinutesLimit: 300 });
  const corners = [scribeCorner(d, 1), scribeCorner(d, 2)];
  let n = 0;
  await assert.rejects(S.transcribeEpisode({ corners, cacheDir: d, key: 'k', budgetFile, fetchImpl: async () => { n += 1; return n === 1 ? new Response(SCRIBE_OK) : new Response('{"detail":"x"}', { status: 429 }); } }), /429/);
  assert.equal(C.readJson(budgetFile).ledger.usedMinutes, 1);
  await S.transcribeEpisode({ corners, cacheDir: d, key: 'k', budgetFile, fetchImpl: async () => new Response(SCRIBE_OK) });
  assert.equal(C.readJson(budgetFile).ledger.usedMinutes, 2);
});

test('GC16 · CC8 · CC10 · GC18 · CB4: 화자·코너 경계, 정수 ms, 마지막 챕터, 빈 번역', async () => {
  const w = (text, startMs, speaker) => ({ text, startMs, endMs: startMs + 200, speaker });
  const split = [w('오픈', 0, 'a'), w('소스를', 300, 'b')];
  assert.deepEqual(S.correctPronunciation(split, { '오픈 소스': '오픈소스' }).words, split);
  assert.equal(S.correctPronunciation([w('오픈', 0, 'a'), w('소스를', 300, 'a')], { '오픈 소스': '오픈소스' }).words.length, 1);

  const merged = S.mergeTimeline([{ index: 1, words: [w('말', 0, 'a')] }], { sampleRate: 48000, corners: [{ index: 1, audioStartSample: 1000001 }] });
  assert.ok(Number.isInteger(merged[0].startMs) && Number.isInteger(merged[0].endMs));
  const sentences = S.buildSentences([{ ...w('앞', 0, 'a'), corner: 1 }, { ...w('뒤', 300, 'a'), corner: 2 }]);
  assert.deepEqual(sentences.map((s) => s.corner), [1, 2]);
  // 두 코너가 각각 20초라 경계를 넘지 않으면 35초 창이 없다
  const across = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ speaker: i % 2 ? 'a' : 'b', startMs: i * 5000, endMs: i * 5000 + 4900, text: '말', corner: i < 4 ? 1 : 2 }));
  assert.deepEqual(S.selectHighlights(across), []);
  assert.equal(S.selectHighlights(across.map((s) => ({ ...s, corner: 1 }))).length, 1);

  const corners = [0, 1200, 2395].map((audioStartSec, i) => ({ index: i + 1, title: 'x', audioStartSec }));
  assert.throws(() => S.buildYoutubeChapters({ sampleRate: 48000, totalSamples: 2400 * 48000, corners }), /마지막 챕터 구간이 10초 미만/);
  assert.match(S.buildYoutubeChapters({ sampleRate: 48000, totalSamples: 2410 * 48000, corners }), /39:55/);
  for (const bad of ['', '  ', null, 3]) await assert.rejects(S.translateCues([{ text: 'ㄱ' }], async () => [bad]), /빈 줄/);
});

test('GC19 · GC20 · CC9: 합본은 디스크의 WAV 해시를 적고, AAC가 실패하면 지난 세트를 그대로 둔다', { skip: !hasFfmpeg && 'ffmpeg 없음' }, () => {
  const d = dir('assemble-atomic');
  const limits = { minSec: 0, maxSec: 3600 };
  const c = (freq) => { const wavPath = tone(path.join(d, 'c.wav'), { sec: 1, freq }); return [{ index: 1, wavPath, wavSha256: '옛 해시' }]; };
  const r = H.assembleEpisode({ corners: c(200), outDir: d, limits });
  assert.equal(r.chapters.corners[0].wavSha256, C.sha256File(path.join(d, 'c.wav')));
  const set = ['episode_full.wav', 'episode_full.m4a', 'chapters.json'];
  const hashes = () => set.map((f) => C.sha256File(path.join(d, f)));
  const before = hashes();
  assert.throws(() => H.assembleEpisode({ corners: c(300), outDir: d, limits, ffmpeg: '없는-ffmpeg' }));
  assert.deepEqual(hashes(), before);
  assert.deepEqual(fs.readdirSync(d).filter((f) => /tmp|bak/.test(f)), []);
  // 바꾸는 도중에 실패해도 먼저 바꾼 것까지 되돌린다
  for (const f of set) fs.writeFileSync(path.join(d, `${f}.new`), 'new');
  let n = 0;
  assert.throws(() => H.commitTogether(set.map((f) => [path.join(d, `${f}.new`), path.join(d, f)]), { rename: (a, b) => { n += 1; if (n === 4) throw new Error('잠김'); fs.renameSync(a, b); } }), /잠김/);
  assert.deepEqual(hashes(), before);
});

test('GC19 · CB13: 자막 단계는 실제 WAV 해시로 캐시를 찾고, 합본 뒤 바뀐 WAV면 멈추며, 상대 경로는 회차 폴더 기준이다', async () => {
  const d = dir('subs-hash');
  const wav = tone(path.join(d, 'corners', 'corner_01.wav'), { sec: 1, freq: 200 });
  const corners = [{ index: 1, wavPath: 'corners/corner_01.wav', wavSha256: '옛 해시', samples: 1 }];
  const chapters = { sampleRate: 48000, totalSamples: 48000 * 100, corners: [0, 30, 60].map((audioStartSec, i) => ({ index: i + 1, title: 'x', audioStartSec, audioStartSample: audioStartSec * 48000, ...(i ? {} : { wavSha256: C.sha256File(wav) }) })) };
  await S.runSubtitles({ budgetFile: path.join(d, 'budget.json'), episodeDir: d, corners, chapters, key: 'k', fetchImpl: elevenFake().fetchImpl });
  assert.ok(fs.existsSync(S.transcriptPath(path.join(d, 'transcripts'), 1, S.scribeCacheKey(C.sha256File(wav)))));
  tone(wav, { sec: 1, freq: 300 });
  await assert.rejects(S.runSubtitles({ budgetFile: path.join(d, 'budget.json'), episodeDir: d, corners, chapters, key: 'k', fetchImpl: elevenFake().fetchImpl }), /합본을 다시/);
});

test('GB18: 파일 끝에서 잘린 쇼츠는 실제 길이로 자막과 큐를 맞춘다', () => {
  const ep = dir('short-cut');
  tone(path.join(ep, 'episode_full.wav'), { sec: 120, freq: 200 });
  // GB3 · GD18: 실제로 35초가 안 되면 매니페스트도 소리도 남기지 않는다
  const call = (startSec, endSec) => K.buildShortsManifest({ episodeDir: ep, highlight: { id: 'hl', startSec, endSec }, sentences: [sent(90, '기본법'), sent(125, '실측')],
    cuesKo: [{ startMs: 118000, endMs: 130000, text: '끝에 걸림' }, { startMs: 125000, endMs: 130000, text: '밖' }], speakerSegments: [{ startSec: 0, endSec: 200, speaker: 'host_left' }], assets: [{ ...cueFixture()[0], localPath: 'assets/demo.mp4' }] });
  assert.throws(() => call(86, 121.5), (e) => e.code === 'SHORT_DURATION');
  assert.deepEqual(fs.readdirSync(path.join(ep, 'shorts')), []);
  const s = call(82, 127);
  assert.deepEqual(s.manifest.hardsubs.map((h) => [h.startSec, h.endSec]), [[36, 38]]);
  assert.equal(s.manifest.speakerSegments[0].endSec, 38);
  assert.ok(s.manifest.cueSheet.every((c) => c.startSec + c.durationSec <= 38 + 1e-9));
  assert.equal(s.manifest.cueSheet.length, 1);
  assert.equal(s.manifest.cueSheet[0].assets[0].path, '../assets/demo.mp4', 'GD16');
  const cut = C.cutWav(path.join(ep, 'episode_full.wav'), path.join(ep, 'x.wav'), 0, 48000);
  assert.deepEqual([cut.outPath, cut.samples, cut.durationSec], [path.join(ep, 'x.wav'), 48000, 1]);
});

// ── 노트북 ──
const okRunner = (over = {}) => ({ async submit() { return { notebookUrl: 'nb' }; }, async waitReady() { return { ready: true }; }, async download({ saveAs }) { tone(saveAs, { sec: 0.4, freq: 150 }); return { rawPath: saveAs }; }, ...over });
const copyNormalize = async (src, dst) => { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); return { wavSha256: C.sha256File(dst), samples: C.readWavInfo(dst).totalSamples }; };
const oneCorner = (name, patch = {}) => {
  const d = dir(name);
  putBrief(d);
  const st = N.createEpisodeState({ episodeId: name, corners: [B.DEFAULT_CORNERS[0]] });
  Object.assign(st.corners[0], patch);
  N.saveEpisodeState(path.join(d, 'episode_state.json'), st);
  return { d, lockPath: path.join(d, 'l', 'x.lock'), state: () => N.loadEpisodeState(path.join(d, 'episode_state.json')).corners[0] };
};

test('GB12: 같은 회차는 한 번에 한 실행만 돌고, 주인이 죽은 잠금은 치운다', async () => {
  const e = oneCorner('ep-lock');
  let release;
  const gate = new Promise((r) => { release = r; });
  const first = N.runEpisodeCorners({ episodeDir: e.d, minCornerSec: 0, lockPath: e.lockPath, normalize: copyNormalize, runner: okRunner({ async waitReady() { await gate; return { ready: true }; } }) });
  await new Promise((r) => setTimeout(r, 20));
  await assert.rejects(N.runEpisodeNotebooks({ episodeDir: e.d, minCornerSec: 0, lockPath: e.lockPath, normalize: copyNormalize, runner: okRunner() }), (x) => x.code === 'LOCK_BUSY');
  release();
  assert.equal((await first).status, 'ok');
  assert.equal(fs.existsSync(path.join(e.d, 'episode.lock')), false);
  fs.writeFileSync(path.join(e.d, 'episode.lock'), 'radio-x 2026 pid=999999999 dead');
  assert.equal((await N.runEpisodeCorners({ episodeDir: e.d, minCornerSec: 0, lockPath: e.lockPath, normalize: copyNormalize, runner: okRunner() })).status, 'ok');
});

test('GB16 · CB7: 쥔 쪽이 살아 있으면 뺏지 못하고, 낡은 잠금을 여럿이 치워도 한 번에 하나만 쥔다', async () => {
  const lock = path.join(dir('lock'), 'ego.lock');
  let holding = 0, max = 0;
  const hold = (ms) => async () => { holding += 1; max = Math.max(max, holding); await new Promise((r) => setTimeout(r, ms)); holding -= 1; };
  const opts = { retryMs: 5, staleMs: 400, heartbeatMs: 40, maxWaitMs: 10000 };
  await Promise.all([N.withDownloadLock(lock, 'a x', hold(1000), opts), N.withDownloadLock(lock, 'b x', hold(10), opts)]);
  assert.equal(max, 1, 'staleMs보다 오래 쥐어도 갱신하므로 뺏기지 않는다');
  for (let round = 0; round < 5; round += 1) {
    fs.writeFileSync(lock, 'dead 2026');
    fs.utimesSync(lock, new Date(0), new Date(0));
    await Promise.all(Array.from({ length: 6 }, (_, i) => N.withDownloadLock(lock, `w${i} x`, hold(8), opts)));
  }
  // GB9: 서로 다른 프로세스 둘이 낡은 잠금을 두고 다퉈도 겹쳐 쥐지 않는다
  const logFile = path.join(dir('lock-proc'), 'log.txt');
  const libUrl = require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', 'lib', '공용.mjs')).href;
  const code = `import fs from 'node:fs';import {withFileLock} from ${JSON.stringify(libUrl)};for(let i=0;i<5;i++)await withFileLock(${JSON.stringify(lock)},'p',async()=>{fs.appendFileSync(${JSON.stringify(logFile)},'+');await new Promise(r=>setTimeout(r,15));fs.appendFileSync(${JSON.stringify(logFile)},'-');},{retryMs:3,staleMs:20000,maxWaitMs:20000});`;
  fs.writeFileSync(lock, 'dead 2026');
  fs.utimesSync(lock, new Date(0), new Date(0));
  const codes = await Promise.all([1, 2].map(() => new Promise((r) => childProcess.spawn(process.execPath, ['--input-type=module', '-e', code], { windowsHide: true, stdio: 'inherit' }).on('close', r))));
  assert.deepEqual(codes, [0, 0]);
  assert.equal(fs.readFileSync(logFile, 'utf8'), '+-'.repeat(10));
  assert.equal(max, 1);
  assert.deepEqual(fs.readdirSync(path.dirname(lock)), []);
});

test('CB14: 공유 받기 잠금 경로에 특정 PC 사용자가 박혀 있지 않다', () => {
  const src = fs.readFileSync(path.join(REPO, 'tools', '라디오제작', 'lib', '노트북.mjs'), 'utf8');
  assert.doesNotMatch(src, /Users[\\/][a-z0-9]+[\\/]/i);
  assert.equal(N.resolveDownloadLock({ env: { SYNK_EGO_DOWNLOAD_LOCK: 'X' } }), 'X');
  assert.match(N.resolveDownloadLock({ env: { LOCALAPPDATA: path.join('L', 'A') }, exists: () => true }), /^L[\\/]A[\\/]Claude-Data[\\/].*ego_받기\.lock$/);
  assert.equal(N.resolveDownloadLock({ env: {}, home: 'H', tmp: 'T', exists: () => false }), path.join('T', 'synk-ego', 'ego_받기.lock'));
});

test('GB13: 작업 공간은 Profile 7에서만 열고, 이미 있으면 프로필이나 계정을 확인한 뒤에만 쓴다', async () => {
  const AsyncFunction = (async () => {}).constructor;
  const run = async ({ open, spaces = [], label = null, expectedEmail, failText }) => {
    const out = [], opened = [];
    // CA5: 실패 문구는 스튜디오 칸에서만 찾는다 — 가짜 문서는 다른 선택자로 찾으면 던진다
    const button = { offsetParent: {} };
    const studio = { innerText: failText ? '오디오를 생성하지 못했습니다' : '', querySelectorAll: () => (failText ? [] : [button]) };
    const document = {
      querySelector: (sel) => { assert.equal(sel, '[aria-label*="@"]'); return label === null ? null : { getAttribute: () => label }; },
      querySelectorAll: (sel) => { assert.equal(sel, 'studio-panel, section.studio-panel'); return [studio]; },
    };
    const page = { goto: async () => {}, evaluate: async (fn, arg) => new Function('document', `return (${fn})`)(document)(arg) };
    const taskSpace = async (name, o) => { opened.push(o ? o.profileId : null); if (o && open) throw new Error(open); return { newPage: async () => page }; };
    await new AsyncFunction('taskSpace', 'listTaskSpaces', 'console', N.buildEgoScript('check', { space: 's', profile: 'Profile 7', notebookUrl: 'u', timeoutMs: 1000, expectedEmail }))(taskSpace, async () => spaces, { log: (x) => out.push(x) });
    try { return { r: N.parseEgoResult(out.join('\n')), opened }; } catch (e) { return { error: e.message, opened }; }
  };
  assert.deepEqual(await run({}), { r: { ready: true, failed: false }, opened: ['Profile 7'] });
  assert.deepEqual((await run({ failText: true })).r, { ready: false, failed: true }, 'CC2: 생성 실패 문구');
  const denied = await run({ open: 'profile not found' });
  assert.match(denied.error, /profile not found/);
  assert.deepEqual(denied.opened, ['Profile 7'], '프로필 없이 다시 열지 않는다');
  const exists = '"s" already exists';
  assert.match((await run({ open: exists })).error, /확인할 수 없어/);
  assert.match((await run({ open: exists, spaces: [{ name: 's', profileId: 'Profile 2' }] })).error, /다른 프로필/);
  assert.deepEqual((await run({ open: exists, spaces: [{ name: 's', profileId: 'Profile 7' }] })).r.ready, true);
  assert.deepEqual((await run({ open: exists, expectedEmail: 'radio@example.com', label: 'Google 계정: Radio@example.com' })).r.ready, true);
  assert.match((await run({ open: exists, expectedEmail: 'editor@example.com', label: 'lead-editor@example.com' })).error, /기대한 계정/, 'GC3');
  assert.match((await run({ open: exists, expectedEmail: 'editor@example.com', label: "lead'editor@example.com" })).error, /기대한 계정/, 'GA11');
  assert.equal((await run({ open: exists, expectedEmail: 'editor@example.com', label: 'Google 계정: 편집 (editor@example.com)' })).r.ready, true);
  assert.match((await run({ open: exists, expectedEmail: 'radio@example.com', label: 'other@example.com' })).error, /기대한 계정/);
  let script;
  await N.createEgoRunner({ executor: async (s) => { script = s; return { out: '{"result":{"notebookUrl":"u"}}' }; } }).submit({ corner: {}, sources: [], prompt: '' });
  assert.match(script, /"space":"profile7-/);
});

test('CB8: 시간이 다 되면 실행 중인 자식 프로세스를 끝낸다', async () => {
  const { EventEmitter } = require('node:events');
  let signal;
  await assert.rejects(N.withTimeout((s) => { signal = s; return new Promise(() => {}); }, 20, 'x'), /시간 초과/);
  assert.equal(signal.aborted, true);
  const killed = [];
  const controller = new AbortController();
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: Object.assign(new EventEmitter(), { end() {} }), exitCode: null, kill(s) { killed.push(s); this.exitCode = 1; setImmediate(() => this.emit('close', 1)); } });
  const p = N.spawnEgo('', { signal: controller.signal, spawnImpl: () => child });
  controller.abort();
  await p;
  assert.deepEqual(killed, ['SIGTERM']);
  assert.ok(N.WAIT_BUFFER_MS >= 90000);
});

test('CB6: 포기한 코너도 재시도 초기화로 다시 이어 간다', async () => {
  const e = oneCorner('reset', { state: 'failed', retries: 3, reason: '한도', failedAt: 'wait', notebookUrl: 'nb' });
  const run = (resetFailed) => N.runEpisodeCorners({ episodeDir: e.d, minCornerSec: 0, lockPath: e.lockPath, normalize: copyNormalize, runner: okRunner(), resetFailed });
  assert.equal((await run(false)).status, 'failed');
  assert.equal((await run(true)).status, 'ok');
  assert.deepEqual([e.state().state, e.state().retries], ['normalized', 0]);
});

test('GB17: 정규화가 실패하면 깨진 원본을 다시 쓰지 않고 새로 받으며, 계속 실패해도 끝없이 돌지 않는다', async () => {
  const e = oneCorner('redownload');
  let downloads = 0, tries = 0;
  const runner = okRunner({ async download({ saveAs }) { downloads += 1; assert.equal(fs.existsSync(saveAs), false, '옛 파일을 먼저 치운다'); tone(saveAs, { sec: 0.4, freq: 150 }); return { rawPath: saveAs }; } });
  const normalize = async (src, dst) => { tries += 1; if (tries === 1) throw new Error('본문 깨짐'); return copyNormalize(src, dst); };
  assert.equal((await N.runEpisodeCorners({ episodeDir: e.d, minCornerSec: 0, lockPath: e.lockPath, runner, normalize })).status, 'ok');
  assert.deepEqual([downloads, tries, e.state().retries], [2, 2, 0]);
  const bad = oneCorner('redownload-fail');
  downloads = 0;
  const r = await N.runEpisodeCorners({ episodeDir: bad.d, minCornerSec: 0, lockPath: bad.lockPath, runner, normalize: async () => { throw new Error('늘 깨짐'); } });
  assert.deepEqual([r.status, downloads, bad.state().retries], ['failed', 3, 3]);
  const raw = tone(path.join(e.d, 'raw', 'x'), { sec: 0.4, freq: 150 });
  const failed = { state: 'failed', retries: 1, failedAt: 'normalize', rawPath: 'raw/x', sha256: C.sha256File(raw) };
  assert.equal(N.decideCornerAction({ ...failed, notebookUrl: 'nb' }, { baseDir: e.d }), 'check_submitted');
  assert.equal(N.decideCornerAction(failed, { baseDir: e.d }), 'generate');
});

// ── CLI ──
const cli = (argv, deps = {}) => I.main(argv, { log: () => {}, ...deps });

test('GB10: 브리프가 바뀐 코너만 처음으로 되돌린다', async () => {
  const d = dir('cli-brief');
  const write = async (cards) => { fs.writeFileSync(path.join(d, 'in.json'), JSON.stringify(cards)); return cli(['브리프', path.join(d, 'in.json'), '--회차', d, '--수집일', '2026-12-04']); };
  const policy = strongCard({ title: '정책' });
  const industry = (text) => strongCard({ title: '산업', debate: { ...strongCard().debate, policy: [], sideA: [{ text, url: 'https://a.example.com/1' }] } });
  await write([policy, industry('처음')]);
  const file = path.join(d, 'episode_state.json');
  const st = N.loadEpisodeState(file);
  for (const c of st.corners) Object.assign(c, { state: 'normalized', rawPath: 'r', rawKind: 'mp3', sha256: 's', wavPath: 'w', wavSha256: 'h', samples: 1, notebookUrl: 'nb', retries: 2 });
  N.saveEpisodeState(file, st);
  await write([policy, industry('처음')]);
  assert.ok(N.loadEpisodeState(file).corners.every((c) => c.state === 'normalized'), '같은 브리프면 그대로');
  await write([policy, industry('바뀐 주장')]);
  const after = N.loadEpisodeState(file).corners;
  assert.deepEqual(after.map((c) => c.state), ['normalized', 'pending', 'normalized', 'normalized']);
  assert.deepEqual(['rawPath', 'wavPath', 'wavSha256', 'samples', 'notebookUrl'].filter((k) => k in after[1]), []);
  assert.equal(after[1].retries, 0);
  assert.equal(after[1].briefHash, C.readJson(path.join(d, 'brief.json')).corners[1].briefHash);
});

test('GB11 · CB3 · CB4 · CB13: 자막을 다시 돌려도 채운 번역을 지키고, 빈 번역은 거부하며, 상대 경로로도 돈다', async () => {
  const d = dir('cli-subs');
  const wav = tone(path.join(d, 'corners', 'corner_01.wav'), { sec: 1, freq: 200 });
  const st = N.createEpisodeState({ episodeId: 'x', corners: [B.DEFAULT_CORNERS[0]] });
  Object.assign(st.corners[0], { state: 'normalized', wavPath: 'corners/corner_01.wav', wavSha256: C.sha256File(wav), samples: 48000 });
  N.saveEpisodeState(path.join(d, 'episode_state.json'), st);
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { sampleRate: 48000, totalSamples: 48000 * 100, corners: [0, 30, 60].map((s, i) => ({ index: i + 1, title: 'x', audioStartSec: s, audioStartSample: s * 48000 })) });
  const deps = { budgetFile: path.join(d, 'budget.json'), key: 'k', fetchImpl: elevenFake().fetchImpl };
  const todo = path.join(d, '번역할줄.json');
  await cli(['자막', d], deps);
  assert.deepEqual(C.readJson(todo), { '안녕': '' });
  await assert.rejects(cli(['자막', d, '--번역파일', todo], deps), /빈 줄: 안녕/);
  C.writeJsonAtomic(todo, { '안녕': 'Hello', '옛 줄': 'Old' });
  await cli(['자막', d], deps);
  assert.deepEqual(C.readJson(todo), { '안녕': 'Hello', '옛 줄': 'Old' });
  await cli(['자막', d, '--번역파일', todo], deps);
  assert.match(fs.readFileSync(path.join(d, 'subtitles-en.srt'), 'utf8'), /Hello/);
});

test('GB9 · CB5 · CB1 · GB15: 패키지는 근거 파일이 하나라도 없으면 멈추고, --영상이 없으면 기본 렌더를 쓴다', async () => {
  const d = dir('cli-package');
  const put = (name, v) => { fs.mkdirSync(path.dirname(path.join(d, name)), { recursive: true }); fs.writeFileSync(path.join(d, name), typeof v === 'string' ? v : JSON.stringify(v)); };
  const ch = '00:00 A\n10:00 B\n20:00 C';
  const files = {
    '발행정보.json': { title: 'ko', intro: 'i', en: { title: 'en', intro: 'i', chapters: ch } }, 'youtube_chapters.txt': ch, 'chapters.json': { sampleRate: 48000, totalSamples: 2400 * 48000, corners: [] },
    'fact_mismatch.json': { hasFactMismatch: false }, 'cue_sheet.json': { cues: [], publishBlockedReason: null }, 'highlights.json': [{ id: 'hl_1' }], 'shorts/shorts.json': [],
    'subtitles-ko.srt': '1\n00:00:00,000 --> 00:00:01,000\nㄱ\n', 'subtitles-en.srt': '1\n00:00:00,000 --> 00:00:01,000\na\n', 'render/episode_16x9.mp4': '새 영상', 'episode_full.wav': '소리', 'brief.json': { corners: [] },
  };
  const wavSha = C.sha256('소리');
  files['chapters.json'] = { ...files['chapters.json'], verdict: { status: 'ok' }, episodeWavSha256: wavSha, briefSha256: C.sha256(JSON.stringify(files['brief.json'])) };
  for (const name of ['fact_mismatch.json', 'cue_sheet.json']) files[name].episodeWavSha256 = wavSha;
  files['render_manifest.json'] = { mode: '16x9' };
  files['render_manifest.meta.json'] = { audioWavSha256: wavSha, renderManifestSha256: C.sha256(JSON.stringify(files['render_manifest.json'])), cueSheetSha256: C.sha256(JSON.stringify(files['cue_sheet.json'])) };
  files['subtitles-ko.meta.json'] = { episodeWavSha256: wavSha, koSrtSha256: C.sha256(files['subtitles-ko.srt']) };
  files['assembly_verdict.json'] = { status: 'ok', episodeWavSha256: wavSha };
  files['episode_state.json'] = { corners: [] };
  files['subtitles-en.meta.json'] = { episodeWavSha256: wavSha, enSrtSha256: C.sha256(files['subtitles-en.srt']) };
  files['render/episode_16x9.meta.json'] = { episodeWavSha256: wavSha, manifestSha256: files['render_manifest.meta.json'].renderManifestSha256, mp4Sha256: C.sha256('새 영상') };
  for (const [k, v] of Object.entries(files)) put(k, v);
  assert.equal(await cli(['패키지', d]), 0);
  const video = path.join(d, '발행', '01-synkbrief-youtube', 'video.mp4');
  assert.equal(fs.readFileSync(video, 'utf8'), '새 영상');
  assert.equal(C.readJson(path.join(path.dirname(video), '원고.json')).durationSec, 2400);
  for (const name of ['fact_mismatch.json', 'cue_sheet.json', 'chapters.json', 'shorts/shorts.json', 'subtitles-en.srt']) {
    fs.rmSync(path.join(d, name));
    await assert.rejects(cli(['패키지', d, '--초안']), /없습니다|없음/, name);
    put(name, files[name]);
  }
  // GC1 · CC5 · GD4 · GE7: 하나라도 다른 소리 · 브리프에서 나왔거나 분량 판정이 없으면 멈춘다
  const ch0 = files['chapters.json'];
  for (const [name, bad] of [['episode_full.wav', '다른 소리'], ['brief.json', { corners: [1] }], ['fact_mismatch.json', { hasFactMismatch: false, episodeWavSha256: 'x' }], ['cue_sheet.json', { ...files['cue_sheet.json'], episodeWavSha256: null }],
    ['render_manifest.json', { mode: '9x16' }], ['render_manifest.meta.json', { audioWavSha256: 'x' }], ['subtitles-ko.srt', `${files['subtitles-ko.srt']} `], ['subtitles-ko.meta.json', { ...files['subtitles-ko.meta.json'], episodeWavSha256: 'x' }],
    ['assembly_verdict.json', { status: 'needs_reserve' }], ['assembly_verdict.json', { status: 'ok', episodeWavSha256: 'x' }], ['episode_state.json', { corners: [{ index: 1, state: 'normalized', wavSha256: 'x' }] }],
    ['subtitles-en.meta.json', { ...files['subtitles-en.meta.json'], episodeWavSha256: 'x' }], ['subtitles-en.srt', `${files['subtitles-en.srt']} `],
    ['chapters.json', { ...ch0, verdict: { status: 'needs_reserve' } }], ['chapters.json', { ...ch0, verdict: undefined }], ['chapters.json', { ...ch0, totalSamples: 2000 * 48000 }], ['chapters.json', { ...ch0, totalSamples: 3700 * 48000 }]]) {
    put(name, bad);
    await assert.rejects(cli(['패키지', d]), /다시 하세요/, name);
    put(name, files[name]);
  }
  // GA10: --영상은 회차 길이와 2초 안에서 맞아야 한다(ffprobe가 없으면 재지 않는다)
  const outside = path.join(d, '다른.mp4');
  fs.writeFileSync(outside, '바깥 영상');
  for (const sec of [2403, 1200, NaN]) await assert.rejects(cli(['패키지', d, '--영상', outside], { probeDuration: () => sec }), /다른 회차 영상/);
  for (const sec of [2401.5, null]) {
    const logs = [];
    assert.equal(await cli(['패키지', d, '--영상', outside], { probeDuration: () => sec, log: (x) => logs.push(x) }), 0);
    assert.ok(logs.some((x) => /렌더 지문은 확인하지 않았습니다/.test(x)), 'CA4');
  }
  // GA31: 합본이 도는 동안에는 읽지 않는다
  put('assemble.lock', `assemble pid=${process.pid} x`);
  for (const step of ['패키지', '매니페스트']) await assert.rejects(cli([step, d]), (e) => e.code === 'LOCK_BUSY');
  fs.rmSync(path.join(d, 'assemble.lock'));
  // CB4 · GB1: 차단 값이 CLI를 거쳐 묶음까지 간다
  for (const [name, over] of [['fact_mismatch.json', { hasFactMismatch: true }], ['cue_sheet.json', { publishBlockedReason: 'unverified_tier2_assets' }], ['shorts/shorts.json', [{ id: 'hl_1', publishBlockedReason: 'unverified_tier2_assets' }]]]) {
    put(name, Array.isArray(over) ? over : { ...files[name], ...over });
    if (name === 'cue_sheet.json') await assert.rejects(cli(['패키지', d, '--초안']), /지금 cue_sheet\.json으로 만든 것이 아닙니다/, 'GB2: 매니페스트보다 새로운 큐시트');
    put('render_manifest.meta.json', { ...files['render_manifest.meta.json'], cueSheetSha256: C.sha256File(path.join(d, 'cue_sheet.json')) });
    await assert.rejects(cli(['패키지', d]), (e) => e.code === 'PUBLISH_BLOCKED', name);
    assert.equal(await cli(['패키지', d, '--초안']), 0);
    assert.equal(C.readJson(path.join(path.dirname(video), '원고.json')).draft, true);
    put(name, files[name]);
    put('render_manifest.meta.json', files['render_manifest.meta.json']);
  }
  for (const [name, bad] of [['fact_mismatch.json', {}], ['cue_sheet.json', { cues: [] }]]) {
    put(name, bad);
    await assert.rejects(cli(['패키지', d]), /판정이 없습니다/);
    put(name, files[name]);
  }
  fs.rmSync(path.join(d, 'render', 'episode_16x9.mp4'));
  await cli(['패키지', d]);
  assert.equal(fs.existsSync(video), false, '렌더가 없으면 지난 영상을 발행 자리에 두지 않는다');
  assert.equal(I.parseArgs(['x', '--재시도초기화'])['--재시도초기화'], true);
});

test('Windows가 파일을 잠깐 붙잡아 rename이 거절돼도 짧게 다시 해서 저장하고, 다른 오류는 바로 낸다', () => {
  let n = 0;
  const busy = (code, until) => () => { n += 1; if (n < until) throw Object.assign(new Error(code), { code }); };
  C.renameWithRetry('a', 'b', { rename: busy('EPERM', 3) });
  assert.equal(n, 3);
  n = 0;
  assert.throws(() => C.renameWithRetry('a', 'b', { rename: busy('ENOENT', 3) }), /ENOENT/);
  assert.equal(n, 1);
  n = 0;
  assert.throws(() => C.renameWithRetry('a', 'b', { attempts: 2, rename: busy('EBUSY', 9) }), /EBUSY/);
  assert.equal(n, 2);
});

// ── 11. 2차 교차 검수 지적 회귀 ──────────────────────────────────────────
test('GD1: 남은 한도 10분에 8분짜리 둘이 동시에 오면 하나만 보내고, 거절된 전송만 되돌린다', async () => {
  const d = dir('budget-race'), budgetFile = path.join(d, 'budget.json');
  const corners = [1, 2].map((i) => ({ ...scribeCorner(d, i), samples: 48000 * 60 * 8 }));
  const run = async (budget, subscription) => {
    C.writeJsonAtomic(budgetFile, budget);
    let posts = 0;
    const fetchImpl = async (url) => { if (url === S.SUBSCRIPTION_URL) return new Response(JSON.stringify(subscription)); posts += 1; await new Promise((r) => setTimeout(r, 80)); return new Response(SCRIBE_OK); };
    const rs = await Promise.allSettled(corners.map((c, i) => S.transcribeEpisode({ corners: [c], cacheDir: fs.mkdtempSync(path.join(d, `c${i}-`)), key: 'k', budgetFile, fetchImpl })));
    assert.deepEqual([posts, rs.map((r) => r.status).sort(), rs.find((r) => r.status === 'rejected').reason.code], [1, ['fulfilled', 'rejected'], 'SCRIBE_BUDGET']);
  };
  await run({ mode: 'local_ledger', monthlyMinutesLimit: 10 });
  assert.equal(C.readJson(budgetFile).ledger.usedMinutes, 8);
  await run({}, { character_limit: 5000, character_count: 0 }); // 8분 × 500 × 1.2 = 4800
  assert.deepEqual(C.readJson(budgetFile).reservations, []);
  C.writeJsonAtomic(budgetFile, { mode: 'local_ledger', monthlyMinutesLimit: 100 });
  const send = (fetchImpl) => assert.rejects(S.transcribeEpisode({ corners: [corners[0]], cacheDir: fs.mkdtempSync(path.join(d, 'x-')), key: 'k', budgetFile, fetchImpl }));
  await send(async () => { throw new Error('끊김'); });
  assert.equal(C.readJson(budgetFile).ledger.usedMinutes, 0);
  await send(async () => new Response('{}', { status: 500 }));
  assert.equal(C.readJson(budgetFile).ledger.usedMinutes, 8, '과금됐는지 모르는 5xx는 되돌리지 않는다');
  assert.equal(S.defaultBudgetFile({ env: {}, home: 'H' }), path.join('H', 'SYNK_보안', 'radio_scribe_budget.json'));
});

test('GD5 · GD6 · GD19: 값이 서로 바뀐 것, 발음 사전으로 가린 기관명, 낱말 일부 치환을 막는다', async () => {
  const anchors = F.buildFactAnchors(['예산 30억 원, 집행액 20억 원. 과기부 발표']);
  const bad = (text) => S.detectFactMismatches([{ text }], anchors).mismatches.map((m) => [m.type, m.noun, m.norm]);
  assert.deepEqual(bad('예산은 20억 원, 집행액은 약 30억 원'), [['number_context_mismatch', '예산', '20억원'], ['number_context_mismatch', '집행액', '30억원']]);
  assert.deepEqual(bad('예산은 30억 원이고 집행액이 20억 원'), []);
  const w = (text) => ({ text, startMs: 0, endMs: 1, speaker: 'a' });
  const fix = (text, map) => S.correctPronunciation([w(text)], map).words[0].text;
  assert.equal(fix('노동부가', { 노동부: '과기부' }), '노동부가');
  assert.equal(fix('진흥법은', { 진흥법: 'AI 기본법' }), '진흥법은');
  assert.deepEqual(['라마단은', '라마는', '라마에서', '라마'].map((t) => fix(t, B.DEFAULT_PRONUNCIATION)), ['라마단은', 'Llama는', 'Llama에서', 'Llama']);
  // 두 낱말을 잇는 사전이 기관명을 지워도 교정 전 발화에서 잡는다
  const d = dir('raw-facts');
  const wavPath = tone(path.join(d, 'c.wav'), { sec: 1, freq: 200 });
  const words = ['고용', '노동부'].map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.2, type: 'word', speaker_id: 's' }));
  const r = await S.runSubtitles({ episodeDir: d, corners: [{ index: 1, wavPath }], budgetFile: path.join(d, 'b.json'), key: 'k', glossary: { pronunciationMap: { 고용: '과기부', 노동부: '회의' }, factAnchors: anchors },
    chapters: { sampleRate: 48000, totalSamples: 4800000, episodeWavSha256: 'E', corners: [0, 30, 60].map((s, i) => ({ index: i + 1, title: 'x', audioStartSec: s, audioStartSample: s * 48000 })) },
    fetchImpl: async (url) => new Response(url === S.SUBSCRIPTION_URL ? '{"character_limit":100000,"character_count":0}' : JSON.stringify({ words })) });
  assert.equal(r.facts.hasFactMismatch, true);
  assert.equal(C.readJson(path.join(d, 'fact_mismatch.json')).episodeWavSha256, 'E');
});

test('GD4 · CD5 · GC7: 새 한국어 자막 옆에 옛 영어 자막을 남기지 않고, 기다리는 동안 채운 번역은 지킨다', async () => {
  const d = dir('subs-stale');
  const wav = tone(path.join(d, 'corners', 'corner_01.wav'), { sec: 1, freq: 200 });
  const st = N.createEpisodeState({ episodeId: 'x', corners: [B.DEFAULT_CORNERS[0]] });
  Object.assign(st.corners[0], { state: 'normalized', wavPath: 'corners/corner_01.wav', wavSha256: C.sha256File(wav), samples: 48000 });
  N.saveEpisodeState(path.join(d, 'episode_state.json'), st);
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { sampleRate: 48000, totalSamples: 4800000, episodeWavSha256: 'E', corners: [0, 30, 60].map((s, i) => ({ index: i + 1, title: 'x', audioStartSec: s, audioStartSample: s * 48000 })) });
  const en = path.join(d, 'subtitles-en.srt'), todo = path.join(d, '번역할줄.json');
  for (const f of [en, path.join(d, 'subtitles-en.meta.json')]) fs.writeFileSync(f, '{"옛":1}');
  const fake = elevenFake();
  const deps = { budgetFile: path.join(d, 'b.json'), key: 'k', fetchImpl: async (u, o) => { if (u === S.SCRIBE_URL) C.writeJsonAtomic(todo, { 안녕: 'Hello' }); return fake.fetchImpl(u, o); } };
  await cli(['자막', d], deps);
  assert.deepEqual([fs.existsSync(en), fs.existsSync(path.join(d, 'subtitles-en.meta.json')), fs.existsSync(path.join(d, '이전_subtitles-en.srt'))], [false, false, true]);
  assert.deepEqual(C.readJson(todo), { 안녕: 'Hello' });
  await cli(['자막', d, '--번역파일', todo], deps);
  assert.deepEqual(C.readJson(path.join(d, 'subtitles-en.meta.json')), { episodeWavSha256: 'E', enSrtSha256: C.sha256File(en), koSrtSha256: C.sha256File(path.join(d, 'subtitles-ko.srt')), transcriptionSource: 'scribe_v2', translationSource: 'manual' });
  C.writeJsonAtomic(todo, { 안녕: '' });
  await assert.rejects(cli(['자막', d, '--번역파일', todo], deps), /빈 줄/);
  assert.equal(fs.existsSync(en), false);
});

test('GD9: 커뮤니티 글은 날짜가 맞아도 공식 근거가 아니다', () => {
  for (const u of ['https://www.reddit.com/r/x', 'https://old.reddit.com./r/x', 'https://x.com/a', 'https://news.ycombinator.com/item?id=1']) assert.equal(B.isOfficialUrl(u), false, u);
  for (const u of ['https://www.msit.go.kr/a', 'https://xx.com/a', 'https://ycombinator.com/a']) assert.equal(B.isOfficialUrl(u), true, u);
  const url = 'https://www.reddit.com/r/x/1', d = strongCard().debate;
  const card = strongCard({ debate: { ...d, keyFacts: [{ text: 'x', url, date: '2026-01-22' }], policy: [{ where: 'kr', text: 'x', url }] } });
  assert.deepEqual(B.evaluateCornerGate(card, { format: '토론', role: 'policy' }).reasons, ['no_official_keyfact', 'no_official_policy_fact']);
});

test('혼합 split_vs: 자산별 tier · rightsVerified가 큐시트 → render_manifest까지 실리고, 2순위만 누적 10초에 세며 미확인 2순위는 막는다', () => {
  const ep = dir('mixed-split-vs');
  const assets = cueFixture();
  const verified = assets.map((a) => ({ ...a, rightsVerified: true }));
  // 0초: 1순위 own + 2순위 t2 혼합 비교 화면(10초) → 70초: 1순위 own은 2순위 누적에 묶이지 않아 다시 놓이고, t2는 누적 소진으로 빠진다.
  const sentences = [sent(0, '실측 결과는 라마 대비 빠르다', 20), sent(70, '실측 화면과 라마 성능 분석 비교', 20)];
  const sheet = A.buildCueSheet({ sentences, assets: verified });
  const [mix, later] = sheet.cues;
  assert.deepEqual([mix.layout, mix.tier, mix.durationSec], ['split_vs', 2, 10]);
  assert.deepEqual(mix.assets.map((a) => [a.assetId, a.tier, a.rightsVerified]).sort(), [['own', 1, true], ['t2', 2, true]]);
  assert.deepEqual(sheet.tier2ExposureSec, { t2: 10 }, '1순위 own은 2순위 누적에 들어가지 않는다');
  assert.ok(later && later.assetIds.includes('own') && !later.assetIds.includes('t2'), JSON.stringify(sheet.cues.map((c) => c.assetIds)));
  const m = K.buildRenderManifest16x9({ episodeDir: ep, chapters: { corners: [{ index: 1, title: 'x', audioStartSec: 0 }] }, cueSheet: sheet });
  const rm = m.cueSheet[0];
  assert.deepEqual(rm.assets.map((a) => [path.basename(a.path), a.tier, a.rightsVerified]).sort(), [['own.mp4', 1, true], ['t2.gif', 2, true]]);
  assert.deepEqual(K.validateRenderManifest(m), []);
  // 2순위 자산만 미확인이면(1순위가 함께 있어도) 막고, 1순위 자산의 rightsVerified는 따지지 않는다.
  const withAsset = (i, over) => ({ ...m, cueSheet: [{ ...rm, assets: rm.assets.map((a, j) => (j === i ? { ...a, ...over } : a)) }] });
  const t2i = rm.assets.findIndex((a) => a.tier === 2), t1i = 1 - t2i;
  assert.deepEqual(K.validateRenderManifest(withAsset(t2i, { rightsVerified: false })), [`큐 ${rm.id}: 2순위 자산 권리 미확인 ${rm.assets[t2i].path}`]);
  const { rightsVerified: _drop, ...noRv } = rm.assets[t2i];
  const noFlags = { ...m, cueSheet: [{ ...rm, rightsVerified: undefined, assets: rm.assets.map((a, j) => (j === t2i ? noRv : a)) }] };
  delete noFlags.cueSheet[0].rightsVerified;
  assert.equal(K.validateRenderManifest(noFlags).length, 1, '자산 · 큐 모두 권리 표시가 없으면 미확인');
  assert.equal(K.validateRenderManifest({ ...noFlags, cueSheet: [{ ...noFlags.cueSheet[0], rightsVerified: true }] }).length, 1, '자산별 tier가 적힌 혼합 큐에서는 2순위 자산 rightsVerified 누락을 큐 값으로 우회할 수 없다');
  const uniformNoTier = { ...noFlags, cueSheet: [{ ...noFlags.cueSheet[0], rightsVerified: true, assets: noFlags.cueSheet[0].assets.map(({ tier: _t, ...rest }) => rest) }] };
  assert.deepEqual(K.validateRenderManifest(uniformNoTier), [], '자산별 tier가 없는 예전 꼴 큐는 큐 rightsVerified 값을 쓴다');
  // buildRenderManifest16x9 조립 경로도 혼합 큐의 큐 수준 rightsVerified: true를 2순위 자산에 복사하지 않는다(GA1).
  const partialCue = { ...mix, rightsVerified: true, assets: mix.assets.map((a) => (a.tier === 2 ? (({ rightsVerified: _r, ...rest }) => rest)(a) : a)) };
  const builtPartial = K.buildRenderManifest16x9({ episodeDir: ep, chapters: { corners: [{ index: 1, title: 'x', audioStartSec: 0 }] }, cueSheet: { cues: [partialCue] } });
  assert.equal(builtPartial.cueSheet[0].assets.find((a) => a.tier === 2).rightsVerified, undefined);
  assert.equal(K.validateRenderManifest(builtPartial).length, 1);
  // 자산 tier가 null이면 누락으로 본다(Rust Option<u8>과 일치, GA3).
  const nullTier = { ...uniformNoTier, cueSheet: [{ ...uniformNoTier.cueSheet[0], assets: uniformNoTier.cueSheet[0].assets.map((a) => ({ ...a, tier: null })) }] };
  assert.deepEqual(K.validateRenderManifest(nullTier), []);
  assert.deepEqual(K.validateRenderManifest(withAsset(t1i, { rightsVerified: false })), []);
  assert.deepEqual(K.validateRenderManifest(withAsset(t2i, { tier: 3 })), [`큐 ${rm.id}: 자산 tier 3`]);
  assert.deepEqual(K.validateRenderManifest(withAsset(t2i, { rightsVerified: 'yes' })).sort(), [`큐 ${rm.id}: 2순위 자산 권리 미확인 ${rm.assets[t2i].path}`, `큐 ${rm.id}: 자산 rightsVerified 꼴`].sort());
  // 큐 tier가 2여도 자산이 모두 1순위면 1순위 상한(15초), 큐 tier가 1이어도 2순위 자산이 섞이면 10초 상한.
  const allT1 = { ...m, cueSheet: [{ ...rm, durationSec: 14, assets: rm.assets.map((a) => ({ ...a, tier: 1 })) }] };
  assert.deepEqual(K.validateRenderManifest(allT1), []);
  assert.deepEqual(K.validateRenderManifest({ ...m, cueSheet: [{ ...rm, tier: 1, durationSec: 12 }] }), [`큐 ${rm.id}: 2순위 10초 초과`]);
  // 예전 큐시트(자산 칸 없음)는 큐 tier · rightsVerified를 물려받는다.
  const old = { ...sheet, cues: [{ ...mix, assets: mix.assets.map(({ tier, rightsVerified, ...a }) => a) }] };
  const om = K.buildRenderManifest16x9({ episodeDir: ep, chapters: { corners: [{ index: 1, title: 'x', audioStartSec: 0 }] }, cueSheet: old }).cueSheet[0];
  assert.deepEqual(om.assets.map((a) => [a.tier, a.rightsVerified]), [[2, true], [2, true]]);
  // 미승인 2순위가 섞인 큐시트는 render_manifest 검사에서 막힌다(렌더러와 같은 까닭).
  const unverified = K.buildRenderManifest16x9({ episodeDir: ep, chapters: { corners: [{ index: 1, title: 'x', audioStartSec: 0 }] }, cueSheet: A.buildCueSheet({ sentences, assets }) });
  assert.ok(K.validateRenderManifest(unverified).some((e) => /2순위 자산 권리 미확인 .*t2\.gif/.test(e)));
});

test('GD11 · CD3 · GD12 · CB7: 출처를 못 적는 자료와 해설 없는 2순위는 놓지 않고, 1순위는 15초에서 자른다', () => {
  const asset = (over) => ({ assetId: 'a', status: 'ok', localPath: 'x.mp4', kind: 'mp4', type: 'video', tier: 2, rightsVerified: true, sourceName: '공식 블로그', label: 'l', keywords: ['라마'], ...over });
  const cues = (sentences, over) => A.buildCueSheet({ sentences, assets: [asset(over)] }).cues;
  for (const sourceName of ['', undefined, '확인 필요', '김민수(레딧 댓글)', '김민수', '@kim', 'u/kim', 's']) {
    assert.equal(cues([sent(0, '라마 성능 분석')], { sourceName }).length, 0, String(sourceName));
    assert.equal(A.sourceBadge(asset({ sourceName })), '출처: 확인 필요');
  }
  for (const sourceName of ['과기부', '교육부', 'Meta', '한국은행', '과학기술정보통신부']) assert.equal(cues([sent(0, '라마 성능 분석')], { sourceName }).length, 1, sourceName);
  const m = (sourceBadge) => K.validateRenderManifest({ mode: '16x9', audioWavPath: 'a', hardsubs: [], cueSheet: [{ id: 'c', tier: 2, layout: 'single_card', durationSec: 8, sourceBadge, assets: [{ path: 'a', kind: 'video', rightsVerified: true }] }] });
  for (const b of ['출처:', '출처: undefined', '출처: 확인 필요', 'SYNK 실측 화면 / 출처: ']) assert.deepEqual(m(b), ['큐 c: 출처 배지 없음'], b);
  assert.deepEqual(m('출처: Meta · 자유 라이선스 / SYNK 실측 화면'), []);
  assert.deepEqual(cues([sent(0, '라마 데모가 공개됐습니다', 2)]), []);
  assert.deepEqual(cues([sent(0, '라마 데모가 공개됐습니다', 14)]), []);
  assert.deepEqual(cues([sent(0, '라마 성능 분석', 2)]), [], '짧은 해설을 6초로 늘리지 않는다');
  assert.equal(cues([sent(0, '라마 데모가 공개됐습니다', 2), sent(2, '하지만 한계가 있습니다', 6)])[0].durationSec, 8);
  assert.equal(cues([sent(0, '라마 데모가 공개됐습니다', 14)], { commentaryContextVerified: true })[0].durationSec, 10);
  assert.equal(cues([sent(0, '라마 소개', 20)], { tier: 1, licenseType: 'kogl_1' })[0].durationSec, 15);
});

test('GD14 · CD8 · CD7: HTML 자산도 그 파일 지문을 승인하면 유지되고, 후보는 12개까지만 받는다', async () => {
  const url = 'https://e.example.com/p', dns = { 'e.example.com': ['93.184.216.34'] };
  const page = (n) => ({ headers: { 'content-type': 'text/html' }, body: Buffer.from(Array.from({ length: n }, (_, i) => `<img src="/${i}.png">`).join('')) });
  const card = { title: 'c', mediaRefs: [{ url, type: 'image', label: '표', sourceName: '공식' }] };
  const get = async (approval, previous, body = PNG) => (await A.fetchAssets(A.initAssetsManifest([card], { approvals: approval ? { [url]: { licenseType: 'kogl_1', licenseEvidenceUrl: 'https://e.example.com/l', rightsVerified: true, ...approval } } : {} }),
    { ...net({ 'e.example.com/p': page(1), 'e.example.com/0.png': { body } }, dns), previous }));
  const rights = (m) => [m.assets[0].tier, m.assets[0].rightsVerified];
  const first = await get({}, null);
  assert.deepEqual(rights(first), [2, false], '지문 없는 승인은 처음 받은 HTML 자산에 쓰지 않는다');
  const ok = await get({ sha256: first.assets[0].sha256 }, first);
  assert.deepEqual(rights(ok), [2, true]);
  assert.deepEqual(rights(await get({ sha256: first.assets[0].sha256 }, ok)), [2, true]);
  assert.deepEqual(rights(await get({ sha256: first.assets[0].sha256 }, ok, Buffer.concat([PNG, Buffer.from('b')]))), [2, false]);
  const many = net({ 'e.example.com/p': page(40) }, dns);
  await A.validateAndFetchMedia({ url, type: 'image' }, many);
  assert.equal(many.requests.length, 1 + A.MAX_HTML_CANDIDATES);
});

test('GC11 · GE7 · GE8 · CE4: 나눠 쓰기도 끝까지 쓰고, 보류된 합본은 옛 챕터를 치우며, 동시 합본은 막는다', { skip: !hasFfmpeg && 'ffmpeg 없음' }, () => {
  const d = dir('asm2');
  const wavPath = tone(path.join(d, 'c.wav'), { sec: 1, freq: 200 });
  const out = path.join(d, '새폴더');
  const run = (limits, extra) => H.assembleEpisode({ corners: [{ index: 1, wavPath }], outDir: out, limits, encodeAac: false, ...extra });
  const real = fs.writeSync;
  const partial = mock.method(fs, 'writeSync', (fd, buf, off, len, ...rest) => real(fd, buf, off, Buffer.isBuffer(buf) && len > 12 ? len - 4 : len, ...rest));
  let r;
  try { r = run({ minSec: 0, maxSec: 3600 }); C.cutWav(wavPath, path.join(d, 'cut.wav'), 0, 48000); } finally { partial.mock.restore(); }
  assert.equal(C.readWavInfo(r.wavPath).totalSamples, 48000);
  assert.equal(fs.statSync(path.join(d, 'cut.wav')).size, 44 + 48000 * 4);
  assert.equal(r.chapters.episodeWavSha256, C.sha256File(r.wavPath));
  assert.deepEqual([r.chapters.verdict.status, C.readJson(path.join(out, 'assembly_verdict.json')).episodeWavSha256], ['ok', r.chapters.episodeWavSha256]);
  fs.writeFileSync(path.join(out, 'assemble.lock'), `assemble pid=${process.pid} x`);
  assert.throws(() => run({ minSec: 0, maxSec: 3600 }), (e) => e.code === 'LOCK_BUSY');
  fs.writeFileSync(path.join(out, 'assemble.lock'), 'assemble pid=999999999 x');
  assert.equal(run().status, 'needs_reserve', '주인이 죽은 잠금은 치운다');
  assert.deepEqual(['chapters.json', '이전_chapters.json', 'assemble.lock'].map((f) => fs.existsSync(path.join(out, f))), [false, true, false]);
  assert.equal(C.readJson(path.join(out, 'assembly_verdict.json')).status, 'needs_reserve');
});

test('GC10 · CC3: 소스가 없거나 지시문이 비었거나 500자를 넘거나 보류된 코너는 제출하지 않는다', async () => {
  let submits = 0;
  const go = async (name, spoil, patch) => {
    const e = oneCorner(name, patch);
    spoil(path.join(e.d, 'brief', 'corner_01'));
    const r = await N.runEpisodeCorners({ episodeDir: e.d, lockPath: e.lockPath, normalize: copyNormalize, minCornerSec: 0, runner: okRunner({ async submit() { submits += 1; return { notebookUrl: 'nb' }; } }) });
    return [r.status, e.state().retries];
  };
  const prompt = (text) => (b) => fs.writeFileSync(path.join(b, 'focus_prompt.txt'), text);
  assert.deepEqual(await go('g1', (b) => fs.rmSync(path.join(b, B.SOURCE_FILES[3]))), ['failed', 0]);
  assert.deepEqual(await go('g2', prompt(' \n')), ['failed', 0]);
  assert.deepEqual(await go('g3', prompt('가'.repeat(499) + '😀')), ['failed', 0]);
  assert.deepEqual(await go('g4', () => {}, { held: true }), ['failed', 0]);
  assert.equal(submits, 0);
  assert.deepEqual(await go('g5', prompt('가'.repeat(500))), ['ok', 0]);
  const held = { index: 1, title: 't', format: 'f', length: 'l', briefHash: null, gate: { status: 'held' } };
  const st = N.createEpisodeState({ episodeId: 'h', corners: [held] });
  assert.equal(st.corners[0].held, true);
  N.applyBriefToState(st, [{ ...held, gate: { status: 'ok' } }]);
  assert.equal('held' in st.corners[0], false);
});

test('CC2 · GB10: 생성이 실패한 Notebook은 버리고 새로 만들며, 3분보다 짧은 코너는 한 번만 다시 만든다', async () => {
  const run = async (name, runner, opt, patch) => {
    const e = oneCorner(name, patch);
    let submits = 0;
    const r = await N.runEpisodeCorners({ episodeDir: e.d, lockPath: e.lockPath, normalize: copyNormalize, ...opt, runner: okRunner({ async submit() { submits += 1; return { notebookUrl: `nb${submits}` }; }, ...runner }) });
    return [r.status, submits, e.state().notebookUrl];
  };
  assert.deepEqual(await run('dead', { async waitReady({ corner }) { return corner.notebookUrl === 'nb1' ? { ready: false, failed: true } : { ready: true }; } }, { minCornerSec: 0 }), ['ok', 2, 'nb2']);
  assert.deepEqual(await run('reset-url', {}, { minCornerSec: 0, resetFailed: true }, { state: 'failed', retries: 3, failedAt: 'wait', reason: 'x', notebookUrl: '막힘' }), ['ok', 1, 'nb1']);
  assert.deepEqual((await run('short', {}, {})).slice(0, 2), ['ok', 2]);
});

// ── 12. 3차 교차 검수 지적 회귀 ──────────────────────────────────────────
test('GA3 · CA1 · CA6 · GA23: 쌍점이 없어도 작성자 표기를 지우고, 수동태와 일반 낱말은 그대로 둔다', () => {
  const t = (x) => B.anonymizeOpinion(x, 'x').replace('[x] ', '');
  for (const [raw, gone, kept] of [
    ['by kimdev 서비스가 편해졌어요', /kimdev/, /편해졌어요/], ['Posted by kimdev 서비스가 좋다', /kimdev/, /좋다/], ['123 points by kimdev 2 hours ago', /kimdev/, /2 hours ago/],
    ['Written by kimdev 좋다', /kimdev/, /좋다/], ['좋은 글 - by kimdev', /kimdev/, /좋은 글/], ['좋다. by kimdev', /kimdev/, /좋다/], ['ID abc123 편해졌어요', /abc123/, /편해졌어요/], ['ID: abc123 편해졌어요', /abc123/, /편해졌어요/], ['아이디 abc123 편해졌어요', /abc123/, /편해졌어요/],
    ['김민수: 편해졌어요', /김민수/, /편해졌어요/], ['좋다. 이지은 : 저도요', /이지은/, /저도요/], ['김훈: 좋아요', /김훈/, /좋아요/], ['이재용: 좋아요', /이재용/, /좋아요/], ['남궁민수: 좋아요', /남궁/, /좋아요/],
    ['김민수(직장인) 서비스가 편해졌어요', /김민수|직장인/, /편해졌어요/], ['김민수(레딧 댓글) 편해졌어요', /김민수/, /편해졌어요/], ['이지은 (30대) 좋다', /이지은/, /좋다/], ['김훈(개발자) 좋다', /김훈/, /좋다/],
  ]) { assert.doesNotMatch(t(raw), gone, raw); assert.match(t(raw), kept, raw); }
  for (const keep of ['built by Meta, not by OpenAI', 'beaten by Qwen on coding', 'made by OpenAI', 'By contrast, it works', 'video demo', '좋은 아이디어 입니다', '전문가(AI) 의견', '사용자(구독자) 반응',
    '인공지능(AI) 기본법', '전문가: 조심해야', '이유: 빠르다', '문제점: 느리다', '금감원(금융당국) 발표', 'ID verification 필요', '클러스터(커뮤니티 배포판)',
    '연구팀(서울대) 발표', '정확도: 높다', '신뢰도(낮음)', '서울대(연구팀) 발표', '공정성: 중요', '주식은: 하락']) assert.equal(t(keep), keep);
});

test('GA6 · GA32: 옛 용어집 값은 다시 펴서 비교하고, 앞 숫자를 줄인 말과 「에서」 범위를 읽는다', () => {
  const norms = (t) => F.extractNumbers(t).map((n) => n.norm).join();
  const old = { numbers: [{ norm: '10000명', raw: '10000명', kind: 'count' }, { norm: '2026-1-22', raw: 'x', kind: 'date' }], numberBindings: { 가입자: ['10000명'] } };
  assert.deepEqual(S.detectFactMismatches([{ text: '가입자 10,000명, 가입자 1만 명, 2026년 1월 22일' }], old).mismatches, []);
  // 같은 값은 한 글자로 편다: 1조 천억 = 1조 1천억 = 11000억
  for (const t of ['1조 천억 원', '1조천억 원', '1조 1천억 원', '11000억 원']) assert.equal(norms(t), '1조1000억원', t);
  for (const [t, n] of [['천억 원', '1000억원'], ['백억 원', '100억원'], ['백만 명', '100만명'], ['천백억 원', '1100억원'], ['1천백억 원', '1100억원'], ['10에서 30%', '10%,30%'], ['20에서 30억 원', '20억원,30억원'], ['천만에요', ''], ['백만장자', '']]) assert.equal(norms(t), n, t);
  const bad = (src, text) => S.detectFactMismatches([{ text }], F.buildFactAnchors([src])).mismatches.map((m) => m.norm);
  assert.deepEqual(bad('투자 1조 천억 원', '투자 1조 원'), ['1조원']);
  assert.deepEqual(bad('도입률 10에서 30%', '도입률 20에서 30%'), ['20%']);
});

test('GA20: 두 끝값이 원문에 따로 있어도 그 범위를 말한 적이 없으면 불일치다', () => {
  const bad = (src, text) => S.detectFactMismatches([{ text }], F.buildFactAnchors([src])).mismatches.map((m) => [m.type, m.norm]);
  const src = '도입률 10~20%, 도입률 30~40%';
  for (const t of ['도입률 10~40%', '도입률 10-40%', '도입률 10에서 40%', '도입률 10%~40%']) assert.deepEqual(bad(src, t), [['range_mismatch', '10%~40%']], t);
  for (const t of ['도입률 10~20%', '도입률 30에서 40%', '도입률 10%에서 20%', '도입률 10%']) assert.deepEqual(bad(src, t), [], t);
  assert.deepEqual(bad('예산 20~30억 원', '예산 20억 원에서 30억 원'), []);
  assert.deepEqual(bad('도입률 10%에서 20%로', '도입률 10~20%'), []);
  const { ranges, ...older } = F.buildFactAnchors([src]);
  assert.deepEqual(S.detectFactMismatches([{ text: '도입률 10~40%' }], older).mismatches, [], '범위를 적지 않던 옛 용어집');
});

test('GA5 · CA2: 명사는 단위와 짝지어 묶고, 맞는 발화는 불일치로 잡지 않는다', () => {
  const bad = (src, text) => S.detectFactMismatches([{ text }], F.buildFactAnchors([src])).mismatches.map((m) => [m.noun, m.norm]);
  const budget = '예산 30억 원, 집행액 20억 원';
  assert.deepEqual(bad('매출 30억 원, 전년 대비 20% 증가', '매출은 20% 늘었습니다'), []);
  assert.deepEqual(bad(budget, '30억 원인 예산으로 20억 원을 집행했습니다'), []);
  assert.deepEqual(bad(budget, '30억 원 예산으로 20억 원을 집행했습니다'), []);
  assert.deepEqual(bad('A사 점유율 30%, B사는 20%', 'B사 점유율은 20%'), []);
  assert.deepEqual(bad('애플 점유율 30%, 구글은 20%', '구글 점유율은 20%'), []);
  for (const t of ['예산 20억 원, 집행액 30억 원', '예산 20억 원 집행액 30억 원', '예산은 20억 원이고 집행액은 30억 원']) assert.deepEqual(bad(budget, t), [['예산', '20억원'], ['집행액', '30억원']], t);
});

test('GA16: 2xx 뒤에도 사용량 조회에 보일 때까지 보낸 몫을 빼 두고, 보이거나 시간이 지나면 놓는다', async () => {
  const d = dir('recent-debit'), budgetFile = path.join(d, 'b.json');
  let count = 0;
  const fetchImpl = async () => new Response(JSON.stringify({ character_limit: 5000, character_count: count }));
  const reserve = () => S.reserveScribe({ budgetFile, minutes: 4, key: 'k', fetchImpl }); // 4분 × 500 × 1.2 = 2400(실제 2000)
  const overBudget = (e) => e.code === 'SCRIBE_BUDGET';
  await (await reserve()).settle(200);
  await (await reserve()).settle(200);
  await assert.rejects(reserve(), overBudget, '조회가 아직 0이어도 두 건을 센다');
  count = 2000;
  await assert.rejects(reserve(), overBudget, '한 건만 보였다');
  const saved = C.readJson(budgetFile);
  assert.equal(S.unreflectedCredits(saved, 0), 4800);
  assert.equal(S.unreflectedCredits(saved, 2000), 2400);
  assert.equal(S.unreflectedCredits(saved, 4000), 0);
  saved.recentDebits.forEach((x) => { x.at = new Date(Date.now() - S.RECENT_DEBIT_MS - 1000).toISOString(); });
  assert.equal(S.unreflectedCredits(saved, 0), 0);
  count = 0;
  C.writeJsonAtomic(budgetFile, {});
  await (await reserve()).settle(400);
  assert.deepEqual(C.readJson(budgetFile).recentDebits, [], '거절된 전송은 남기지 않는다');
});

test('CA3 · GA25 · GA26: 기관 출처는 통과하고, 먼 비평은 맥락이 아니며, 같은 원본은 10초를 나눠 쓴다', () => {
  const asset = (over) => ({ assetId: 'a', status: 'ok', localPath: 'x.mp4', kind: 'mp4', type: 'video', tier: 2, rightsVerified: true, sourceName: '공식 블로그', label: 'l', keywords: ['라마'], ...over });
  for (const sourceName of ['현대차', '신세계', '하이브', '서울시', '민주당', '금감원', '한겨레', '조선일보', 'OpenAI', '전자신문']) assert.equal(A.hasUsableSource(asset({ sourceName })), true, sourceName);
  for (const sourceName of ['', '확인 필요', 'unknown', '@kim', 'a@b.com', '김민수(댓글)', '김민수(직장인)', '김민수(유저)', '김민수 기자']) assert.equal(A.hasUsableSource(asset({ sourceName })), false, sourceName);
  const cues = (sentences, assets = [asset({})]) => A.buildCueSheet({ sentences, assets }).cues;
  assert.equal(cues([sent(0, '정책 비판', 2), sent(100, '라마 공개', 8)]).length, 0);
  assert.equal(cues([sent(0, '라마 공개', 8), sent(100, '정책 비판', 2)]).length, 0);
  assert.equal(cues([sent(0, '정책 비판', 2), sent(12, '라마 공개', 8)]).length, 1);
  assert.equal(cues([sent(0, '정책 비판', 2), sent(12.1, '라마 공개', 8)]).length, 0);
  assert.equal(cues([{ ...sent(0, '정책 비판', 2), corner: 1 }, { ...sent(3, '라마 공개', 8), corner: 2 }]).length, 0);
  const total = (x, y) => cues([sent(0, '라마 성능 하나', 8), sent(70, '라마 성능 둘', 8)], [asset({ assetId: 'a', sha256: '1', label: '가', ...x }), asset({ assetId: 'b', sha256: '2', label: '나', ...y })]).reduce((n, c) => n + c.durationSec, 0);
  assert.deepEqual([total({}, {}), total({ originAssetId: 'o' }, { originAssetId: 'o' })], [16, 8]);
  const url = 'https://e.example.com/v';
  const made = A.initAssetsManifest([{ title: 'c', mediaRefs: [{ url, type: 'video', label: 'l', sourceName: 's' }] }], { approvals: { [url]: { rightsVerified: true, originAssetId: 'o' } } }).assets[0];
  assert.equal(made.originAssetId, 'o');
  assert.equal(made.approvalKey, A.applyApproval({}, { rightsVerified: true }).approvalKey, '이름표만 더해서는 새 승인이 되지 않는다');
});

test('GA1 · GA4 · GA17: 묶음을 다시 만들어도 남의 파일은 그대로이고, 중간에 실패하면 옛 묶음으로 되돌린다', () => {
  const root = dir('bundle-keep');
  const ch = '00:00 A\n10:00 B\n20:00 C', srt = (x) => `1\n00:00:00,000 --> 00:00:01,000\n${x}\n`;
  const args = { outRoot: root, title: '첫 제목', description: K.composeDescription('소개', ch), en: { title: 'en', description: K.composeDescription('i', ch) }, srtKo: srt('ㄱ'), srtEn: srt('a'), durationSec: 2400 };
  const { dir: d } = K.buildPublishBundle(args);
  assert.deepEqual(fs.readdirSync(d).sort(), ['subtitles-en.srt', 'subtitles-ko.srt', '원고.json'].sort());
  const mine = { '본문.md': '본문', '링크.txt': 'https://e.com', 'subtitles-ja.srt': srt('ja'), '메모.md': '메모' };
  for (const [k, v] of Object.entries(mine)) fs.writeFileSync(path.join(d, k), v);
  fs.writeFileSync(path.join(d, '제목.txt'), '옛 제목');
  K.buildPublishBundle({ ...args, title: '둘째 제목', srtKo: srt('ㄴ') });
  for (const [k, v] of Object.entries(mine)) assert.equal(fs.readFileSync(path.join(d, k), 'utf8'), v, k);
  assert.deepEqual([fs.existsSync(path.join(d, '제목.txt')), fs.readFileSync(path.join(d, '이전_제목.txt'), 'utf8')], [false, '옛 제목']);
  // 원고.json만 고쳐도 발행 계획에 그대로 간다
  fs.rmSync(path.join(d, '본문.md'));
  const m = C.readJson(path.join(d, '원고.json'));
  C.writeJsonAtomic(path.join(d, '원고.json'), { ...m, title: '고친 제목', caption: `고침\n${m.caption}` });
  const item = P.buildPlan({ root, accountsFile: P.DEFAULT_ACCOUNTS }).items[0];
  assert.deepEqual([item.title, item.text.startsWith('고침')], ['고친 제목', true]);
  const before = fs.readdirSync(d).sort();
  const real = fs.renameSync;
  const broken = mock.method(fs, 'renameSync', (a, b) => { if (path.basename(b) === '원고.json' && path.dirname(b) === d) throw Object.assign(new Error('마지막 교체 실패'), { code: 'ENOSPC' }); return real(a, b); });
  try { assert.throws(() => K.buildPublishBundle({ ...args, srtKo: srt('ㄷ') }), /마지막 교체 실패/); } finally { broken.mock.restore(); }
  assert.deepEqual(fs.readdirSync(d).sort(), before);
  assert.match(fs.readFileSync(path.join(d, 'subtitles-ko.srt'), 'utf8'), /ㄴ/);
  assert.equal(C.readJson(path.join(d, '원고.json')).title, '고친 제목');
  fs.writeFileSync(path.join(root, '01-synkbrief-youtube.bundle.lock'), `bundle pid=${process.pid} x`);
  assert.throws(() => K.buildPublishBundle(args), (e) => e.code === 'LOCK_BUSY');
});

test('CA4 · GA31: 렌더 매니페스트에는 계약 칸만 두고 지문은 옆 파일에 적으며, 소리가 바뀌었으면 만들지 않는다', async () => {
  const d = dir('cli-manifest');
  const wav = tone(path.join(d, 'episode_full.wav'), { sec: 1, freq: 200 });
  const chapters = { sampleRate: 48000, episodeWavSha256: C.sha256File(wav), corners: [{ index: 1, title: 'x', audioStartSec: 0, jingleStartSec: null }] };
  C.writeJsonAtomic(path.join(d, 'chapters.json'), chapters);
  assert.equal(await cli(['매니페스트', d]), 0);
  const file = path.join(d, 'render_manifest.json');
  assert.equal('audioWavSha256' in C.readJson(file), false);
  assert.deepEqual(C.readJson(path.join(d, 'render_manifest.meta.json')), { audioWavSha256: chapters.episodeWavSha256, renderManifestSha256: C.sha256File(file), cueSheetSha256: null });
  // GB2: 어느 큐시트로 만들었는지 적는다 · 입장 글은 본편 챕터에 실린다
  C.writeJsonAtomic(path.join(d, 'cue_sheet.json'), { cues: [] });
  C.writeJsonAtomic(path.join(d, 'brief', 'corner_01', 'corner.json'), { motion: '안건', card: { debate: { sideA: [{ text: '주소 없음' }, { text: '빠른  도입', url: 'https://a' }], sideB: [{ text: '신중론', url: 'https://b' }] } } });
  assert.equal(await cli(['매니페스트', d]), 0);
  assert.equal(C.readJson(path.join(d, 'render_manifest.meta.json')).cueSheetSha256, C.sha256File(path.join(d, 'cue_sheet.json')));
  assert.deepEqual(C.readJson(file).chapters[0], { cornerIndex: 1, title: 'x', subtitle: '안건', sideALabel: '빠른 도입', sideBLabel: '신중론', audioStartSec: 0, jingleStartSec: null });
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { ...chapters, episodeWavSha256: 'x' });
  await assert.rejects(cli(['매니페스트', d]), /다른 소리/);
});

test('GA30: 보류 판정을 쓰다 멈춰도 옛 챕터는 이미 치워져 있다', () => {
  const d = dir('verdict-order');
  const wavPath = tone(path.join(d, 'c.wav'), { sec: 1, freq: 200 });
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { verdict: { status: 'ok' } });
  const real = fs.renameSync;
  const broken = mock.method(fs, 'renameSync', (a, b) => { if (path.basename(b) === 'assembly_verdict.json') throw Object.assign(new Error('중단'), { code: 'ENOSPC' }); return real(a, b); });
  try { assert.throws(() => H.assembleEpisode({ corners: [{ index: 1, wavPath }], outDir: d }), /중단/); } finally { broken.mock.restore(); }
  assert.deepEqual([fs.existsSync(path.join(d, 'chapters.json')), fs.existsSync(path.join(d, '이전_chapters.json'))], [false, true]);
});

test('GA14: 번역할줄 저장은 잠금을 기다렸다가 그사이 적힌 번역을 합친다', async () => {
  const d = dir('todo-lock');
  const wav = tone(path.join(d, 'corners', 'corner_01.wav'), { sec: 1, freq: 200 });
  const st = N.createEpisodeState({ episodeId: 'x', corners: [B.DEFAULT_CORNERS[0]] });
  Object.assign(st.corners[0], { state: 'normalized', wavPath: 'corners/corner_01.wav', wavSha256: C.sha256File(wav), samples: 48000 });
  N.saveEpisodeState(path.join(d, 'episode_state.json'), st);
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { sampleRate: 48000, totalSamples: 4800000, corners: [0, 30, 60].map((s, i) => ({ index: i + 1, title: 'x', audioStartSec: s, audioStartSample: s * 48000 })) });
  const todo = path.join(d, '번역할줄.json');
  let running;
  await C.withFileLock(`${todo}.lock`, 'other', async () => {
    running = cli(['자막', d], { budgetFile: path.join(d, 'b.json'), key: 'k', fetchImpl: elevenFake().fetchImpl });
    for (let i = 0; i < 500 && !fs.existsSync(path.join(d, 'highlights.json')); i += 1) await new Promise((r) => setTimeout(r, 10));
    assert.equal(fs.existsSync(path.join(d, 'highlights.json')), true);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(fs.existsSync(todo), false, '잠긴 동안에는 쓰지 않는다');
    C.writeJsonAtomic(todo, { 안녕: 'Hello', 다른: 'Other' });
  });
  await running;
  assert.deepEqual(C.readJson(todo), { 안녕: 'Hello', 다른: 'Other' });
  assert.equal(C.readJson(path.join(d, 'subtitles-ko.meta.json')).koSrtSha256, C.sha256File(path.join(d, 'subtitles-ko.srt')));
});

// ── 허깅페이스 안전망 · 영어 자막 자동화 ──────────────────────────────
const loadHf = () => import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', 'lib', '허깅페이스연동.mjs')).href);
const hfData = (text = '안전망') => ({ words: [{ text, start: 0.1, end: 0.5, speaker_id: 'host_left', type: 'word' }], source: 'hf_fallback', engine: '허깅페이스 q121235/synk-audio-diarize' });
const hfFake = () => { const calls = []; return { calls, fn: async ({ corner, reason }) => { calls.push({ index: corner.index, reason }); return hfData(`안전망${corner.index}`); } }; };
/** 자막 CLI를 돌릴 수 있는 한 코너 회차. words마다 자막 한 줄이 된다(틈 0.8초 넘김). */
function subsEpisode(name, texts = ['안녕']) {
  const d = dir(name);
  const wav = tone(path.join(d, 'corners', 'corner_01.wav'), { sec: texts.length * 2, freq: 200 }); // 낱말 시각이 모두 소리 안에 있다
  const st = N.createEpisodeState({ episodeId: 'x', corners: [B.DEFAULT_CORNERS[0]] });
  Object.assign(st.corners[0], { state: 'normalized', wavPath: 'corners/corner_01.wav', wavSha256: C.sha256File(wav), samples: texts.length * 96000 });
  N.saveEpisodeState(path.join(d, 'episode_state.json'), st);
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { sampleRate: 48000, totalSamples: 180 * 48000, episodeWavSha256: 'E', corners: [0, 60, 120].map((s, i) => ({ index: i + 1, title: 'x', audioStartSec: s, audioStartSample: s * 48000 })) });
  const words = texts.map((text, i) => ({ text, start: i * 2, end: i * 2 + 0.4, type: 'word', speaker_id: 'speaker_0' }));
  const fetchImpl = async (url) => (url === S.SUBSCRIPTION_URL ? new Response(JSON.stringify({ character_limit: 100000, character_count: 0 })) : new Response(JSON.stringify({ words })));
  const logs = [];
  return { d, logs, todo: path.join(d, '번역할줄.json'), at: (f) => path.join(d, f), json: (f) => C.readJson(path.join(d, f)), deps: { budgetFile: path.join(d, 'b.json'), key: 'k', fetchImpl, log: (x) => logs.push(x) } };
}

test('HF1: diarize.json을 Scribe 꼴로 바꾸고, 낱말이 없으면 고르게 나누며, 거꾸로 된 시각을 바로잡는다', async () => {
  const L = await loadHf();
  const r = L.diarizeJsonToScribeData({ 엔진: 'E', speaker_mode: 'split', segments: [
    { start: 0, end: 2, speaker: 'host_left', text: '안녕 하세요', words: [{ word: ' 안녕 ', start: 0.1, end: 0.5 }, { word: '', start: 0.5, end: 0.6 }, { word: '하세요', start: 0.9, end: 0.7 }] },
    { start: 2, end: 5, speaker: 'host_right', text: ' 하나 둘  셋 ', words: [] },
    { start: 5, end: 6, speaker: 'host_right', text: '깨진 낱말', words: [{ word: '깨진', start: null, end: 5.2 }, { word: '낱말', start: 5.5, end: 6 }] },
    { start: -1, end: null, text: '말' }, { start: 7, end: 8, text: '  ' },
  ] }, { fallbackReason: '까닭' });
  assert.deepEqual(r.words.map((w) => [w.text, w.start, w.end, w.speaker_id]), [
    ['안녕', 0.1, 0.5, 'host_left'], ['하세요', 0.9, 0.9, 'host_left'],
    ['하나', 2, 3, 'host_right'], ['둘', 3, 4, 'host_right'], ['셋', 4, 5, 'host_right'],
    ['깨진', 5, 5.2, 'host_right'], ['낱말', 5.5, 6, 'host_right'], ['말', 0, 0, 'speaker_0']]);
  assert.deepEqual([r.source, r.engine, r.speakerMode, r.fallbackReason, r.words.every((w) => w.type === 'word')], ['hf_fallback', 'E', 'split', '까닭', true]);
  // GC8: 확인된 시각은 그대로 두고 빈 낱말만 앞뒤 사이에 넣는다
  const times = (words) => L.diarizeJsonToScribeData({ segments: [{ start: 10, end: 16, text: 'x', words: words.map(([start, end], i) => ({ word: `w${i}`, start, end })) }] }).words.map((w) => [w.start, w.end]);
  assert.deepEqual(times([[10, 11], [null, null], [15.5, 16]]), [[10, 11], [11, 15.5], [15.5, 16]]);
  assert.deepEqual(times([[null, null], [12, 13], [null, null], [null, null]]), [[10, 12], [12, 13], [13, 14.5], [14.5, 16]]);
  assert.deepEqual(times([[10, null], [12, 13], [null, 16]]), [[10, 12], [12, 13], [13, 16]]);
  assert.deepEqual(L.diarizeJsonToScribeData(null).words, []);
  assert.deepEqual(['1', 'TRUE', 'yes', ' on ', '0', '', undefined].map((v) => L.isHfDisabled({ SYNK_HF_DISABLE: v })), [true, true, true, true, false, false, false]);
});

test('HF2: Space 안전망은 정해진 인자로 파이썬을 부르고, 성공 · 실패 모두 임시 폴더를 치우며 토큰을 가린다', async () => {
  const L = await loadHf();
  const seen = [];
  const ok = L.createHfSpaceFallback({ repoRoot: REPO, pythonBin: 'py', env: {}, execFileImpl: (bin, args, opts, cb) => {
    const out = args[args.indexOf('--출력폴더') + 1];
    seen.push({ bin, args, opts, out });
    const json = path.join(out, 'c.diarize.json');
    fs.writeFileSync(json, JSON.stringify({ 엔진: 'E', segments: [{ start: 0, end: 1, speaker: 'a', text: '말' }] }));
    cb(null, `알림\n${JSON.stringify({ json, 조각수: 1 })}\n`, '');
  } });
  const r = await ok({ corner: { index: 1, wavPath: 'C:/x/c.wav' }, reason: '부족' });
  assert.deepEqual([r.words[0].text, r.fallbackReason], ['말', '부족']);
  assert.deepEqual(seen[0].args, ['-X', 'utf8', path.join(REPO, 'tools', '허깅페이스.py'), '화자분리', 'C:/x/c.wav', '--출력폴더', seen[0].out, '--언어', 'ko', '--화자수', '2', '--덮어쓰기', '--json']);
  assert.deepEqual([seen[0].opts.windowsHide, seen[0].opts.maxBuffer, seen[0].opts.timeout], [true, 10 * 1024 * 1024, 600000]);
  assert.equal(fs.existsSync(seen[0].out), false);
  let out;
  const bad = L.createHfSpaceFallback({ repoRoot: REPO, env: { HF_TOKEN: 'secret-token-value' }, execFileImpl: (bin, args, opts, cb) => { out = args[args.indexOf('--출력폴더') + 1]; cb(Object.assign(new Error('x'), { code: 1 }), '', '로그인 실패 secret-token-value hf_ABCDEFGH12345'); } });
  await assert.rejects(bad({ corner: { index: 3, wavPath: 'a' } }), (e) => /코너 3/.test(e.message) && /로그인 실패/.test(e.message) && !/secret-token|ABCDEFGH/.test(e.message));
  assert.equal(fs.existsSync(out), false);
  const empty = L.createHfSpaceFallback({ repoRoot: REPO, env: {}, execFileImpl: (bin, args, opts, cb) => cb(null, '결과 없음', '') });
  await assert.rejects(empty({ corner: { index: 1, wavPath: 'a' } }), /결과 JSON 줄/);
});

test('HF3: 크레딧이 있으면 Scribe만, 모자라면 안전망으로 바꾸고 다른 캐시 키로 저장해 다시 쓴다', async () => {
  const L = await loadHf();
  const d = dir('hf-switch');
  const corner = scribeCorner(d);
  const base = { corners: [corner], cacheDir: d, key: 'k', budgetFile: path.join(d, 'b.json') };
  const rich = hfFake();
  const a = await S.transcribeEpisode({ ...base, cacheDir: dir('hf-switch-rich'), fetchImpl: elevenFake().fetchImpl, fallbackTranscriber: rich.fn });
  assert.deepEqual([rich.calls.length, a.transcriptionSource, a.fallbackReason], [0, 'scribe_v2', null]);
  C.writeJsonAtomic(base.budgetFile, {});
  const poor = elevenFake({ limit: 10, count: 10 });
  const hf = hfFake(), notes = [];
  const b = await S.transcribeEpisode({ ...base, fetchImpl: poor.fetchImpl, fallbackTranscriber: hf.fn, onFallback: (x) => notes.push(x) });
  assert.deepEqual([b.transcriptionSource, hf.calls.length, notes.length, notes[0].corner], ['hf_fallback', 1, 1, 1]);
  assert.match(b.fallbackReason, /크레딧 부족/);
  assert.equal(poor.calls.some((c) => c.method === 'POST'), false);
  const hfKey = S.scribeCacheKey(corner.wavSha256, L.HF_FALLBACK_SETTINGS);
  assert.notEqual(hfKey, S.scribeCacheKey(corner.wavSha256));
  assert.ok(fs.existsSync(S.transcriptPath(d, 1, hfKey)));
  assert.equal(fs.existsSync(S.transcriptPath(d, 1, S.scribeCacheKey(corner.wavSha256))), false);
  const c = await S.transcribeEpisode({ ...base, fetchImpl: poor.fetchImpl, fallbackTranscriber: hf.fn });
  assert.deepEqual([hf.calls.length, c.results[0].cached, c.transcriptionSource], [1, true, 'hf_fallback']);
  // 크레딧이 돌아오면 안전망 캐시 대신 Scribe로 받는다
  assert.equal((await S.transcribeEpisode({ ...base, fetchImpl: elevenFake().fetchImpl, fallbackTranscriber: hf.fn })).transcriptionSource, 'scribe_v2');
  // 낱말이 없는 안전망 답은 캐시하지 않는다
  const d2 = dir('hf-empty');
  await assert.rejects(S.transcribeEpisode({ ...base, cacheDir: d2, budgetFile: path.join(d2, 'b.json'), fetchImpl: poor.fetchImpl, fallbackTranscriber: async () => ({ words: [] }) }), /안전망도 실패.*크레딧 부족/);
  assert.deepEqual(fs.readdirSync(d2).filter((f) => /transcript|lock/.test(f)), []);
});

test('HF4: 예산 값이 깨졌거나 사용량을 못 읽었거나 400 · 손상된 응답이면 안전망으로 넘기지 않는다', async () => {
  const d = dir('hf-unreadable');
  const corners = [scribeCorner(d)];
  const budgetFile = path.join(d, 'b.json');
  const hf = hfFake();
  const run = (fetchImpl) => S.transcribeEpisode({ corners, cacheDir: d, key: 'k', budgetFile, fetchImpl, fallbackTranscriber: hf.fn });
  C.writeJsonAtomic(budgetFile, { safetyFactor: 'x' });
  await assert.rejects(run(elevenFake().fetchImpl), (e) => e.code === 'SCRIBE_BUDGET' && e.reason === 'unreadable');
  fs.writeFileSync(budgetFile, '{깨짐');
  await assert.rejects(run(elevenFake().fetchImpl));
  C.writeJsonAtomic(budgetFile, {});
  await assert.rejects(run(async () => new Response('{}')), (e) => e.reason === 'unreadable');
  const post = (body, status) => async (u, o) => (u === S.SCRIBE_URL ? new Response(body, { status }) : elevenFake().fetchImpl(u, o));
  await assert.rejects(run(post('{"detail":"bad wav"}', 400)), /400/);
  await assert.rejects(run(post('{"detail":{"status":"invalid_api_key"}}', 401)), /401/);
  await assert.rejects(run(post('{"words":[]}', 200)), /깨졌거나/);
  assert.equal(hf.calls.length, 0);
  assert.deepEqual([{ code: 'ELEVEN_KEY_MISSING' }, { status: 402 }, { status: 429 }, { status: 401, message: 'quota_exceeded' }, { status: 500 }, { status: 400, message: 'quota' }, null].map((e) => S.isFallbackEligibleError(e)), [true, true, true, true, false, false, false]);
  // 월간 분량 장부가 모자란 것은 실제 부족이다
  C.writeJsonAtomic(budgetFile, { mode: 'local_ledger', monthlyMinutesLimit: 0.5 });
  assert.equal((await run(elevenFake().fetchImpl)).transcriptionSource, 'hf_fallback');
});

test('HF5: 1부는 Scribe로 받고 2부에서 402가 나면 2부부터 안전망으로 잇는다', async () => {
  for (const status of [402, 429]) {
    const d = dir(`hf-mixed-${status}`);
    const corners = [1, 2, 3].map((i) => scribeCorner(d, i));
    const hf = hfFake();
    let posts = 0;
    const fetchImpl = async (u, o) => { if (u !== S.SCRIBE_URL) return elevenFake().fetchImpl(u, o); posts += 1; return posts === 1 ? new Response(SCRIBE_OK) : new Response('{"detail":"quota"}', { status }); };
    const r = await S.transcribeEpisode({ corners, cacheDir: d, key: 'k', budgetFile: path.join(d, 'b.json'), fetchImpl, fallbackTranscriber: hf.fn });
    assert.deepEqual([r.transcriptionSource, posts, hf.calls.map((c) => c.index).join()], ['mixed', 2, '2,3']);
    assert.deepEqual(r.results.map((x) => x.data.words[0].text), ['안녕', '안전망2', '안전망3']);
    assert.match(r.fallbackReason, new RegExp(String(status)));
  }
});

test('HF6: 키가 없으면 안전망이 이어받고, --허깅페이스안씀이면 오류를 낸다', async () => {
  const ep = subsEpisode('hf-nokey');
  const old = process.env.ELEVENLABS_KEY_FILE;
  process.env.ELEVENLABS_KEY_FILE = ep.at('없는키.txt');
  try {
    assert.throws(() => S.readElevenKey(), (e) => e.code === 'ELEVEN_KEY_MISSING' && /키 파일이 없습니다/.test(e.message));
    const { key, ...deps } = ep.deps;
    await assert.rejects(cli(['자막', ep.d, '--허깅페이스안씀'], deps), /키 파일이 없습니다/);
    const hf = hfFake();
    assert.equal(await cli(['자막', ep.d], { ...deps, hfFallback: hf.fn, fetchImpl: async () => { throw new Error('부르면 안 됨'); } }), 0);
    assert.equal(hf.calls.length, 1);
    assert.equal(ep.json('speakers.json').transcriptionSource, 'hf_fallback');
    assert.match(ep.json('speakers.json').fallbackReason, /키/);
    assert.ok(ep.logs.some((l) => /안전망으로 이어/.test(l)));
    fs.writeFileSync(ep.at('빈키.txt'), ' \n');
    assert.throws(() => S.readElevenKey({ env: { ELEVENLABS_KEY_FILE: ep.at('빈키.txt') } }), (e) => e.code === 'ELEVEN_KEY_MISSING');
  } finally { if (old === undefined) delete process.env.ELEVENLABS_KEY_FILE; else process.env.ELEVENLABS_KEY_FILE = old; }
});

test('HF7: 번역은 25줄씩 묶고, 줄 수가 다르면 한 번 다시 한 뒤 반으로 나누며, 한도 초과면 바로 멈춘다', async () => {
  const L = await loadHf();
  const lines = Array.from({ length: 30 }, (_, i) => `줄${i}`);
  const en = (xs) => xs.map((x) => x.replace('줄', 'line '));
  const opts = [], sizes = [];
  const good = async (q, o) => { const xs = JSON.parse(q).lines; opts.push(o); sizes.push(xs.length); return { 답: `\`\`\`json\n${JSON.stringify({ lines: en(xs) })}\n\`\`\``, 비용usd: 0.001, 모델: 'm' }; };
  const r = await L.translateBatchWithHf(lines, { askFn: good });
  assert.deepEqual([r.lines, sizes, r.calls, r.model], [en(lines), [25, 5], 2, 'm']);
  assert.ok(Math.abs(r.totalCostUsd - 0.002) < 1e-9);
  assert.deepEqual(opts.map((o) => [o.모델, o.json모드, o.온도, o.최대토큰]), [['빠름', true, 0.2, 2250], ['빠름', true, 0.2, 800]]);
  // 큰 묶음은 늘 한 줄 모자라게 준다 → 1회 재시도 뒤 반분할
  sizes.length = 0;
  const short = async (q) => { const xs = JSON.parse(q).lines; sizes.push(xs.length); return { 답: JSON.stringify(xs.length > 2 ? en(xs).slice(1) : en(xs)) }; };
  assert.deepEqual((await L.translateBatchWithHf(lines.slice(0, 4), { askFn: short })).lines, en(lines.slice(0, 4)));
  assert.deepEqual(sizes, [4, 4, 2, 2]);
  // 재시도 한 번으로 회복 · 줄 안의 줄바꿈은 편다
  let n = 0;
  assert.deepEqual((await L.translateBatchWithHf(['가'], { askFn: async () => { n += 1; return { 답: n === 1 ? '{"lines":[""]}' : '{"lines":["a\\n\\nb"]}' }; } })).lines, ['a b']);
  // 한 줄도 안 되면 던지고 앞부분을 남긴다
  await assert.rejects(L.translateBatchWithHf(['줄0', '줄1'], { batchSize: 1, askFn: async (q, o) => (q.includes('줄0') ? good(q, o) : { 답: '엉망' }) }), (e) => e.partialLines.join() === 'line 0');
  // 한도 · 멈춤 · 토큰 없음 · 망 오류는 다시 부르지 않는다
  for (const [name, message] of [['추론한도초과', '상한'], ['추론멈춤', '402 Payment Required'], ['추론오류', '허깅페이스 토큰이 없다'], ['추론오류', '추론 망 오류']]) {
    let calls = 0;
    await assert.rejects(L.translateBatchWithHf(lines, { askFn: async () => { calls += 1; throw Object.assign(new Error(message), { name }); } }), (e) => e.name === name);
    assert.equal(calls, 1, message);
  }
});

test('HF8: 영어 자막 점검은 정상을 통과시키고 한글 · 빈 줄 · 연도 누락 · 반복을 잡는다', async () => {
  const L = await loadHf();
  const types = (ko, en) => L.evaluateEnglishSubtitles(ko, en).issues.map((x) => x.type);
  const good = L.evaluateEnglishSubtitles(['2026년에 300억 원을 썼어요', '25%가 늘었죠', '네', '10월 15일에 시작', '50퍼센트', '2000만 원', '1,500명', '그래서요', '5% 정도'],
    ['They spent 30 billion won in 2026', 'It rose 25%', 'Yes', 'It starts October 15th', 'Fifty percent of it', '20 million won', '1,500 people', 'So?', 'About five percent']);
  assert.deepEqual([good.verdict, good.issueCount, good.schema, good.totalLines], ['ok', 0, 'synkbrief-radio-en-qa/v1', 9]);
  assert.deepEqual(types(['가'], ['Hello 안녕']), ['hangul_leftover']);
  assert.deepEqual(types(['가'], [' ']), ['empty']);
  assert.deepEqual(types(['2026년 계획'], ['The plan']), ['number_missing']);
  assert.deepEqual(types(['2026년 계획'], ['The 2025 plan']), ['number_missing']);
  assert.deepEqual(types(['37% 상승'], ['Up 31%']), ['number_missing']);
  assert.deepEqual(types(['300억 원'], ['A lot of money']), ['number_missing']);
  assert.deepEqual(types(['가'], ['x'.repeat(141)]), ['too_long']);
  assert.deepEqual(types(['가', '나', '다'], ['Same.', 'Same.', 'same.']), ['identical_repeat']);
  assert.deepEqual(types(['네', '네.', '네!'], ['Yes', 'Yes', 'Yes']), [], '같은 말을 되풀이한 것은 정상');
  for (const [ko, en] of [[['가'], ['한글']], [['가'], ['']], [['가', '나', '다'], ['S', 'S', 'S']], [['2026년'], ['This year']]]) assert.equal(L.evaluateEnglishSubtitles(ko, en).verdict, 'review_needed');
  // 가벼운 흠은 5%부터 점검 대상이다
  const mild = (n) => L.evaluateEnglishSubtitles(Array(n).fill('가'), ['x'.repeat(141), ...Array(n - 1).fill('A')]).verdict;
  assert.deepEqual([mild(20), mild(21)], ['review_needed', 'ok']);
  // 다 빈 입력
  assert.equal(L.evaluateEnglishSubtitles([], []).verdict, 'ok');
});

test('HF9: 자막 CLI는 사람이 채운 줄을 지키고 빈 줄만 옮겨 영어 자막과 점검표를 만든다', async () => {
  const ep = subsEpisode('hf-en', ['안녕', '반가워요', '시작합니다']);
  C.writeJsonAtomic(ep.todo, { 안녕: 'Human hello' });
  const asked = [];
  const hfTranslator = async (xs) => {
    asked.push(xs);
    C.writeJsonAtomic(ep.todo, { ...C.readJson(ep.todo), 반가워요: 'Human nice' }); // 번역하는 사이 사람이 채운다
    return { lines: ['Auto nice', '시작 start'], totalCostUsd: 0.001, calls: 1, model: 'm' };
  };
  assert.equal(await cli(['자막', ep.d], { ...ep.deps, hfTranslator }), 0);
  assert.deepEqual(asked, [['반가워요', '시작합니다']]);
  assert.deepEqual(C.readJson(ep.todo), { 안녕: 'Human hello', 반가워요: 'Human nice', 시작합니다: '시작 start' });
  const srt = fs.readFileSync(ep.at('subtitles-en.srt'), 'utf8');
  assert.match(srt, /Human hello[\s\S]*Human nice[\s\S]*시작 start/);
  assert.deepEqual(ep.json('subtitles-en.meta.json'), { episodeWavSha256: 'E', enSrtSha256: C.sha256File(ep.at('subtitles-en.srt')), koSrtSha256: C.sha256File(ep.at('subtitles-ko.srt')), transcriptionSource: 'scribe_v2', translationSource: 'hf_auto', qaVerdict: 'review_needed', qaIssueCount: 1 });
  assert.equal(ep.json('subtitles-en.qa.json').verdict, 'review_needed');
  assert.ok(ep.logs.includes('⚠ 영어 자막 퀄리티 점검 필요(1건) — subtitles-en.qa.json 확인 후 유호님께 보고'), ep.logs.join('\n'));
  // 다 채워졌으면 번역기를 부르지 않고 다시 만든다
  C.writeJsonAtomic(ep.todo, { ...C.readJson(ep.todo), 시작합니다: 'Start' });
  await cli(['자막', ep.d], { ...ep.deps, hfTranslator });
  assert.deepEqual([asked.length, ep.json('subtitles-en.qa.json').verdict], [1, 'ok']);
});

test('HF10: 자동 번역이 한도 초과로 실패해도 한국어 자막과 번역할줄을 지키고 0으로 끝난다', async () => {
  const ep = subsEpisode('hf-en-limit', ['안녕', '반가워요', '시작합니다']);
  C.writeJsonAtomic(ep.todo, { 안녕: 'Human hello' });
  const hfTranslator = async () => { throw Object.assign(new Error('상한을 넘는다 hf_ABCDEFGH12345'), { name: '추론한도초과', partialLines: ['Nice'] }); };
  assert.equal(await cli(['자막', ep.d], { ...ep.deps, hfTranslator }), 0);
  assert.deepEqual(C.readJson(ep.todo), { 안녕: 'Human hello', 반가워요: 'Nice', 시작합니다: '' });
  assert.deepEqual(['subtitles-ko.srt', 'subtitles-en.srt', 'subtitles-en.qa.json', 'subtitles-en.meta.json'].map((f) => fs.existsSync(ep.at(f))), [true, false, false, false]);
  assert.ok(ep.logs.some((l) => /상한을 넘는다/.test(l) && /--번역파일/.test(l) && !/ABCDEFGH/.test(l)));
  // 줄 수가 틀린 답도 실패로 본다
  assert.equal(await cli(['자막', ep.d], { ...ep.deps, hfTranslator: async () => [] }), 0);
  assert.equal(fs.existsSync(ep.at('subtitles-en.srt')), false);
});

test('HF11: --번역파일이 있으면 자동 번역기를 부르지 않고, 옛 점검표는 치운다', async () => {
  const ep = subsEpisode('hf-en-file');
  fs.writeFileSync(ep.at('subtitles-en.qa.json'), '{"옛":1}');
  C.writeJsonAtomic(ep.todo, { 안녕: 'Hello' });
  await cli(['자막', ep.d, '--번역파일', ep.todo], { ...ep.deps, hfTranslator: async () => { throw new Error('부르면 안 됨'); } });
  assert.match(fs.readFileSync(ep.at('subtitles-en.srt'), 'utf8'), /Hello/);
  assert.equal(fs.existsSync(ep.at('subtitles-en.qa.json')), false);
});

test('HF12: 시험에서는 주입 없이 자동 번역이 돌지 않고, 어긋난 깃발은 거부하며, 사이에 바뀐 한국어 자막에는 영어를 붙이지 않는다', async () => {
  const ep = subsEpisode('hf-en-flags');
  await cli(['자막', ep.d], ep.deps);
  assert.deepEqual([C.readJson(ep.todo), fs.existsSync(ep.at('subtitles-en.srt'))], [{ 안녕: '' }, false]);
  for (const off of ['--영어자동끄기', '--허깅페이스안씀']) await assert.rejects(cli(['자막', ep.d, '--영어자동', off], ep.deps), /함께 쓸 수 없습니다/);
  // 한국어 자막이 바뀐 경우와, 글은 같고 소리만 바뀐 경우(GC3)
  for (const over of [{ koSrtSha256: '다른 실행' }, { episodeWavSha256: '새 소리' }]) {
    let calls = 0;
    const hfTranslator = async () => { calls += 1; C.writeJsonAtomic(ep.at('subtitles-ko.meta.json'), { ...ep.json('subtitles-ko.meta.json'), ...over }); return ['Hello']; };
    C.writeJsonAtomic(ep.todo, {});
    assert.equal(await cli(['자막', ep.d], { ...ep.deps, hfTranslator }), 0);
    assert.deepEqual([calls, fs.existsSync(ep.at('subtitles-en.srt'))], [1, false]);
    for (const [k, v] of Object.entries(over)) assert.equal(ep.json('subtitles-ko.meta.json')[k], v, '번역하는 사이에 실제로 바뀌었다');
    assert.ok(ep.logs.some((l) => /한국어 자막이나 소리가 바뀌어/.test(l)));
  }
});

// ── 허깅페이스 연동 교차 검수 회귀 ────────────────────────────────────
test('HF 검수 GA1: 개인 자료 경로 회차는 영어 자동 번역을 한 번도 부르지 않는다', async () => {
  const L = await loadHf();
  assert.deepEqual(['C:/a/학생_녹음'.normalize('NFD'), 'C:/Student/x', 'D:/YUHO.wav', 'C:/radio/ep1'].map((p) => L.isPrivatePath(p)), [true, true, true, false]);
  const ep = subsEpisode('학생_녹음');
  let calls = 0;
  const hfTranslator = async () => { calls += 1; return ['Hello']; };
  const askImpl = async () => { calls += 1; return { 답: '{"translations":["Hello"]}' }; };
  for (const flags of [[], ['--영어자동'], ['--자동번역']]) assert.equal(await cli(['자막', ep.d, ...flags], { ...ep.deps, hfTranslator, askImpl }), 0);
  assert.deepEqual([calls, fs.existsSync(ep.at('subtitles-ko.srt')), fs.existsSync(ep.at('subtitles-en.srt')), C.readJson(ep.todo)], [0, true, false, { 안녕: '' }]);
  assert.equal(ep.logs.filter((l) => l === '⚠ 개인 자료 경로로 보이는 회차는 영어 자동 번역을 보내지 않습니다(번역할줄.json만 저장)').length, 3);
  // GB1: 발행 문구도 보내지 않는다
  C.writeJsonAtomic(ep.at('brief.json'), { corners: [{ index: 1, motion: '안건' }] });
  assert.equal(await cli(['발행정보', ep.d, '--자동번역'], { askImpl }), 0);
  assert.deepEqual([calls, 'en' in ep.json('발행정보.json')], [0, false]);
  // 회차 폴더는 평범해도 코너 WAV 경로가 개인 자료면 막는다
  const mixed = subsEpisode('hf-private-wav');
  fs.mkdirSync(mixed.at('고객'));
  fs.copyFileSync(mixed.at('corners/corner_01.wav'), mixed.at('고객/c.wav'));
  const st = N.loadEpisodeState(mixed.at('episode_state.json'));
  st.corners[0].wavPath = '고객/c.wav';
  N.saveEpisodeState(mixed.at('episode_state.json'), st);
  await cli(['자막', mixed.d], { ...mixed.deps, hfTranslator });
  C.writeJsonAtomic(mixed.at('brief.json'), { corners: [{ index: 1, motion: '안건' }] });
  await cli(['발행정보', mixed.d, '--자동번역'], { askImpl });
  assert.equal(calls, 0);
  // 수동 번역 파일은 로컬이라 된다
  C.writeJsonAtomic(ep.todo, { 안녕: 'Hi' });
  await cli(['자막', ep.d, '--번역파일', ep.todo], ep.deps);
  assert.match(fs.readFileSync(ep.at('subtitles-en.srt'), 'utf8'), /Hi/);
});

test('HF 검수 GA2: 늦게 끝난 자동 번역과 다시 돌린 자동 번역은 수동 영어 자막을 덮지 않는다', async () => {
  for (const mode of ['기본', '영어자동', '자동번역']) {
    const ep = subsEpisode(`hf-manual-${mode}`);
    const manual = ep.at('manual.json');
    C.writeJsonAtomic(manual, { 안녕: 'Manual hello' });
    const runManual = () => cli(['자막', ep.d, '--번역파일', manual], ep.deps);
    let calls = 0;
    const deps = { ...ep.deps,
      hfTranslator: async () => { calls += 1; await runManual(); return ['Auto hello']; },
      askImpl: async () => { calls += 1; await runManual(); return { 답: '{"translations":["Auto hello"]}' }; } };
    const flags = mode === '기본' ? [] : [`--${mode}`];
    const isManual = () => {
      assert.match(fs.readFileSync(ep.at('subtitles-en.srt'), 'utf8'), /Manual hello/);
      const meta = ep.json('subtitles-en.meta.json');
      assert.deepEqual([meta.translationSource, meta.enSrtSha256, fs.existsSync(ep.at('subtitles-en.qa.json'))], ['manual', C.sha256File(ep.at('subtitles-en.srt')), false]);
    };
    assert.equal(await cli(['자막', ep.d, ...flags], deps), 0);
    assert.equal(calls, 1);
    isManual();
    assert.match(ep.logs.at(-1), /수동 번역본을 그대로 둠/);
    assert.equal(await cli(['자막', ep.d, ...flags], deps), 0);
    assert.equal(calls, 1, '수동 자막이 있으면 추론도 부르지 않는다');
    isManual();
    assert.equal(fs.existsSync(ep.at('subtitles.lock')), false);
    // 소리가 바뀌면 옛 수동 자막은 치운다
    C.writeJsonAtomic(ep.at('chapters.json'), { ...ep.json('chapters.json'), episodeWavSha256: 'E2' });
    await cli(['자막', ep.d], ep.deps);
    assert.equal(fs.existsSync(ep.at('subtitles-en.srt')), false);
  }
  // 자동 번역의 점검표에는 어느 자막을 본 것인지 남는다
  const auto = subsEpisode('hf-auto-meta');
  await cli(['자막', auto.d], { ...auto.deps, hfTranslator: async () => ['Hello'] });
  const qa = auto.json('subtitles-en.qa.json');
  assert.deepEqual([qa.koSrtSha256, qa.enSrtSha256, qa.transcriptionSource], [C.sha256File(auto.at('subtitles-ko.srt')), C.sha256File(auto.at('subtitles-en.srt')), 'scribe_v2']);
  // 잠금을 쥔 쪽이 있으면 기다린다
  const held = subsEpisode('hf-sub-lock');
  let running;
  await C.withFileLock(held.at('subtitles.lock'), 'other', async () => {
    running = cli(['자막', held.d], held.deps);
    // GC2: 받아쓰기를 마치고 잠금을 기다리는 동안에는 판정도 자막도 쓰지 않는다
    const got = () => fs.existsSync(held.at('transcripts')) && fs.readdirSync(held.at('transcripts')).some((f) => /^transcript_01_.*\.json$/.test(f));
    for (let i = 0; i < 500 && !got(); i += 1) await new Promise((r) => setTimeout(r, 10));
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(got(), true);
    assert.deepEqual(['fact_mismatch.json', 'speakers.json', 'sentences.json', 'speaker_segments.json', 'cues_ko.json', 'highlights.json', 'subtitles-ko.srt', 'subtitles-ko.meta.json'].filter((f) => fs.existsSync(held.at(f))), []);
  });
  await running;
  assert.deepEqual(['fact_mismatch.json', 'subtitles-ko.srt'].map((f) => fs.existsSync(held.at(f))), [true, true]);
  // GC1: 옛 판의 수동 자막(meta에 소리 · 영어 파일 지문만 있음)도 자동 번역이 덮지 않는다
  const legacy = subsEpisode('hf-legacy-manual');
  await cli(['자막', legacy.d], legacy.deps);
  const manualSrt = '1\n00:00:00,000 --> 00:00:00,400\nChecked by hand\n';
  const putLegacy = (over = {}) => { fs.writeFileSync(legacy.at('subtitles-en.srt'), manualSrt); C.writeJsonAtomic(legacy.at('subtitles-en.meta.json'), { episodeWavSha256: 'E', enSrtSha256: C.sha256(manualSrt), ...over }); };
  const boom = async () => { throw new Error('부르면 안 됨'); };
  putLegacy();
  for (const flags of [[], ['--자동번역']]) {
    assert.equal(await cli(['자막', legacy.d, ...flags], { ...legacy.deps, hfTranslator: boom, askImpl: boom }), 0);
    assert.equal(fs.readFileSync(legacy.at('subtitles-en.srt'), 'utf8'), manualSrt);
    assert.match(legacy.logs.at(-1), /수동 번역본을 그대로 둠/);
  }
  for (const over of [{ enSrtSha256: 'x' }, { episodeWavSha256: 'x' }]) {
    putLegacy(over);
    await cli(['자막', legacy.d], legacy.deps);
    assert.equal(fs.existsSync(legacy.at('subtitles-en.srt')), false, '지문이 다르면 치운다');
  }
});

test('HF 검수 GA3: 구독 조회의 402 · 429 · 401 quota_exceeded는 안전망으로 넘기고, 잘못된 키 401은 그대로 실패한다', async () => {
  const d = dir('hf-sub-status');
  const corners = [scribeCorner(d)];
  const run = (name, status, detail, hf) => S.transcribeEpisode({ corners, cacheDir: path.join(d, name), key: 'k', budgetFile: path.join(d, `${name}.json`), fetchImpl: async () => new Response(JSON.stringify({ detail }), { status }), fallbackTranscriber: hf.fn });
  for (const [status, detail] of [[402, 'pay'], [429, { message: 'slow' }], [401, { status: 'quota_exceeded', message: 'Over quota' }], [401, 'quota_exceeded']]) {
    const hf = hfFake();
    const name = `s${status}${typeof detail}`;
    assert.equal((await run(name, status, detail, hf)).transcriptionSource, 'hf_fallback', name);
    assert.equal(hf.calls.length, 1);
  }
  const hf = hfFake();
  await assert.rejects(run('bad', 401, { status: 'invalid_api_key', message: 'Invalid' }, hf), (e) => e.status === 401 && e.detail.status === 'invalid_api_key');
  await assert.rejects(run('down', 500, null, hf), (e) => e.status === 500 && e.detail === null);
  assert.equal(hf.calls.length, 0);
});

test('HF 검수 GA4: 퍼센트는 단위까지, 연도는 그 해까지 맞아야 하고 한 건만 틀려도 점검 대상이다', async () => {
  const L = await loadHf();
  const check = (ko, en) => { const r = L.evaluateEnglishSubtitles([ko, ...Array(99).fill('가')], [en, ...Array(99).fill('A')]); return [r.verdict, r.issues.map((x) => x.type).join()]; };
  const bad = [['보급률은 25%입니다.', 'This applies to 25 companies.'], ['2026년', 'twenty twenty-seven'], ['2026년', 'twenty people'], ['2020년', 'in twenty twenty-six'], ['2000년', 'two thousand twenty-six'], ['2006년', 'two thousand six hundred'],
    ['5%', 'twenty-five percent'], ['5%', 'one hundred and five percent'], ['25%', 'twenty-five companies'], ['5%', '2.5%'], ['25%', '125 percent'], ['25%', 'this quarter']];
  for (const [ko, en] of bad) assert.deepEqual(check(ko, en), ['review_needed', 'number_missing'], `${ko} → ${en}`);
  const good = [['25%', '25 percent'], ['25%', '25%'], ['25%', '25 per cent'], ['25%', 'Twenty-five percent'], ['25%', 'a 25-percent rise'], ['2.5%', 'two point five percent'], ['100%', 'one hundred percent'], ['1,200%', '1,200%'], ['25%에서 30%', 'from 25 to 30 percent'], ['5%p', '5 percentage points'],
    ['2026년', '2026'], ['2026년', 'twenty twenty-six'], ['2026년', 'two thousand twenty-six'], ['2026년', 'two thousand and twenty-six'], ['2006년', 'twenty oh six'], ['2000년', 'the year two thousand'], ['1999년', 'nineteen ninety-nine'], ['2020년', 'in twenty twenty, yes']];
  for (const [ko, en] of good) assert.deepEqual(check(ko, en), ['ok', ''], `${ko} → ${en}`);
});

test('HF 검수 GA5: 빈 응답의 비용도 더하고, 실패가 이어져도 총 호출 상한에서 멈춘다', async () => {
  const L = await loadHf();
  const fails = [new Error('모델이 빈 답을 줬다(m) — 최대토큰이 모자랐을 수 있다(비용 $0.001000는 장부에 적었다)'), Object.assign(new Error('모델이 빈 답을 줬다'), { 비용usd: 0.001 })];
  for (const fail of fails) {
    let n = 0;
    const r = await L.translateBatchWithHf(['가'], { askFn: async () => { n += 1; if (n === 1) throw fail; return { 답: '{"lines":["A"]}', 비용usd: 0.002 }; } });
    assert.ok(Math.abs(r.totalCostUsd - 0.003) < 1e-9);
    assert.equal(r.calls, 2);
  }
  // 첫 묶음은 성공하고 둘째 묶음부터는 쪼개도 늘 실패한다
  const lines = Array.from({ length: 50 }, (_, i) => `줄${i}`);
  let calls = 0;
  const askFn = async (q) => { calls += 1; return { 답: calls === 1 ? JSON.stringify({ lines: JSON.parse(q).lines.map((_, i) => `L${i}`) }) : '엉망', 비용usd: 0.001 }; };
  await assert.rejects(L.translateBatchWithHf(lines, { askFn }), (e) => e.partialLines.length === 25 && e.calls === 8 && Math.abs(e.totalCostUsd - 0.008) < 1e-9 && /상한\(8번\)/.test(e.message));
  assert.equal(calls, 8);
});

test('HF 검수 CA1: 점검이 필요하면 요약에 「완료」라 적지 않고, 어긋난 --영어자동은 거절한다', async () => {
  const ep = subsEpisode('hf-summary');
  await cli(['자막', ep.d], { ...ep.deps, hfTranslator: async () => ['Hello 안녕'] });
  assert.match(ep.logs.at(-1), /영어 자막 자동 번역\(⚠ 퀄리티 점검 필요 1건 — 유호님 보고 필요\)/);
  assert.doesNotMatch(ep.logs.at(-1), /완료/);
  C.writeJsonAtomic(ep.todo, { 안녕: 'Hello' });
  await cli(['자막', ep.d], { ...ep.deps, hfTranslator: async () => { throw new Error('부르면 안 됨'); } });
  assert.match(ep.logs.at(-1), /영어 자막 자동 번역 완료/);
  await assert.rejects(cli(['자막', ep.d, '--영어자동', '--번역파일', ep.todo], ep.deps), /--영어자동은 --번역파일과 함께 쓸 수 없습니다/);
  const old = process.env.SYNK_HF_DISABLE;
  process.env.SYNK_HF_DISABLE = '1';
  try { for (const argv of [['자막', ep.d, '--영어자동'], ['자막', ep.d, '--자동번역'], ['발행정보', ep.d, '--자동번역'], ['전체실행', ep.d, '--자동번역']]) await assert.rejects(cli(argv, { ...ep.deps, askImpl: async () => { throw new Error('부르면 안 됨'); } }), /SYNK_HF_DISABLE/, argv.join(' ')); } finally { if (old === undefined) delete process.env.SYNK_HF_DISABLE; else process.env.SYNK_HF_DISABLE = old; }
});

test('HF 검수 Fable 3: 화자를 못 나눈 로컬 안전망 결과는 캐시하지 않고, 다음 실행에서 Space에 다시 묻는다', async () => {
  const L = await loadHf();
  const d = dir('hf-local');
  const corner = scribeCorner(d);
  const cacheDir = path.join(d, '없던폴더');
  const run = (fn) => S.transcribeEpisode({ corners: [corner], cacheDir, key: null, budgetFile: path.join(d, 'b.json'), fetchImpl: async () => { throw new Error('부르면 안 됨'); }, fallbackTranscriber: fn });
  const file = S.transcriptPath(cacheDir, 1, S.scribeCacheKey(corner.wavSha256, L.HF_FALLBACK_SETTINGS));
  for (const over of [{ engine: '로컬 faster-whisper' }, { engine: 'x', speakerMode: 'local_single' }]) {
    const r = await run(async () => ({ ...hfData('로컬말'), ...over }));
    assert.deepEqual([r.results[0].data.words[0].text, r.transcriptionSource, fs.existsSync(file)], ['로컬말', 'hf_fallback', false]);
  }
  // 예전에 남은 로컬 캐시도 믿지 않는다
  C.writeJsonAtomic(file, { ...hfData('옛로컬'), engine: '로컬 faster-whisper' });
  const space = hfFake();
  assert.equal((await run(space.fn)).results[0].data.words[0].text, '안전망1');
  assert.deepEqual([(await run(space.fn)).results[0].cached, space.calls.length], [true, 1]);
});

/** 패키지까지 갈 수 있는 회차: 자막은 CLI가 만든 실제 결과이고 나머지 근거만 채운다. */
async function packageEpisode(name, texts, deps = {}) {
  const ep = subsEpisode(name, texts);
  const wavSha = C.sha256('소리');
  fs.writeFileSync(ep.at('episode_full.wav'), '소리');
  const corner = C.readJson(ep.at('episode_state.json')).corners[0];
  C.writeJsonAtomic(ep.at('chapters.json'), { sampleRate: 48000, totalSamples: 2400 * 48000, episodeWavSha256: wavSha, verdict: { status: 'ok' }, corners: [0, 600, 1200].map((s, i) => ({ index: i + 1, title: 'x', audioStartSec: s, audioStartSample: s * 48000 })) });
  ep.cli = (argv, over = {}) => cli(argv, { ...ep.deps, ...deps, ...over });
  await ep.cli(['자막', ep.d]);
  // 자막은 한 코너만 돌리고, 패키지의 코너 지문 대조에는 같은 한 코너를 맞춘다
  C.writeJsonAtomic(ep.at('chapters.json'), { ...ep.json('chapters.json'), corners: [{ index: 1, title: 'x', wavSha256: corner.wavSha256, audioStartSec: 0, audioStartSample: 0 }] });
  const ch = '00:00 A\n10:00 B\n20:00 C';
  ep.repackage = () => { fs.writeFileSync(ep.at('youtube_chapters.txt'), ch); C.writeJsonAtomic(ep.at('highlights.json'), []); C.writeJsonAtomic(ep.at('fact_mismatch.json'), { ...ep.json('fact_mismatch.json'), hasFactMismatch: false, count: 0 }); };
  ep.repackage();
  C.writeJsonAtomic(ep.at('cue_sheet.json'), { cues: [], publishBlockedReason: null, episodeWavSha256: wavSha });
  C.writeJsonAtomic(ep.at('발행정보.json'), { title: 'ko', intro: 'i', en: { title: 'en', intro: 'i', chapters: ch } });
  ep.manual = async (table) => {
    const file = ep.at('manual.json');
    C.writeJsonAtomic(file, table);
    const packaged = ep.json('chapters.json');
    C.writeJsonAtomic(ep.at('chapters.json'), { ...packaged, corners: [0, 600, 1200].map((s, i) => ({ index: i + 1, title: 'x', audioStartSec: s, audioStartSample: s * 48000 })) });
    await ep.cli(['자막', ep.d, '--번역파일', file]);
    C.writeJsonAtomic(ep.at('chapters.json'), packaged);
    ep.repackage();
  };
  return ep;
}

test('HF 검수 GA2 패키지: 영어 자막이 다른 판본의 한국어 자막에서 나왔으면 거부한다', async () => {
  const ep = await packageEpisode('hf-pkg-ko', ['안녕'], { hfTranslator: async () => ['Hello'] });
  const meta = ep.json('subtitles-en.meta.json');
  assert.equal(meta.qaVerdict, 'ok');
  assert.equal(await ep.cli(['패키지', ep.d]), 0);
  C.writeJsonAtomic(ep.at('subtitles-en.meta.json'), { ...meta, koSrtSha256: '다른 판본' });
  for (const flags of [[], ['--초안']]) await assert.rejects(ep.cli(['패키지', ep.d, ...flags]), /subtitles-en\.srt가 지금 한국어 자막과 다른 판본에서 나왔습니다 — 자막 단계를 다시 하세요/);
  // 지문을 적지 않던 옛 메타는 그대로 통과한다
  const { koSrtSha256, ...old } = meta;
  C.writeJsonAtomic(ep.at('subtitles-en.meta.json'), old);
  assert.equal(await ep.cli(['패키지', ep.d]), 0);
});

test('HF 검수 CA1/GA4 패키지: 점검이 필요한 영어 자막은 초안만 허용하고, 수동 번역으로 바꾸면 발행한다', async () => {
  const ep = await packageEpisode('hf-pkg-qa', ['보급률은 25%'], { hfTranslator: async () => ['25 companies adopted it'] });
  const meta = ep.json('subtitles-en.meta.json');
  assert.deepEqual([meta.translationSource, meta.qaVerdict, meta.qaIssueCount], ['hf_auto', 'review_needed', 1]);
  const blocked = (reason = 'en_subtitle_qa_review_needed') => assert.rejects(ep.cli(['패키지', ep.d]), (e) => e.code === 'PUBLISH_BLOCKED' && e.reasons.join(', ') === reason);
  const draftOf = async () => {
    assert.equal(await ep.cli(['패키지', ep.d, '--초안']), 0);
    const m = ep.json('발행/01-synkbrief-youtube/원고.json');
    return [m.draft, m.draftReasons];
  };
  await blocked();
  assert.deepEqual(await draftOf(), [true, ['en_subtitle_qa_review_needed']]);
  // 메타에 판정이 없던 판은 점검표로 막는다
  const { qaVerdict, qaIssueCount, ...noVerdict } = meta;
  C.writeJsonAtomic(ep.at('subtitles-en.meta.json'), noVerdict);
  await blocked();
  // 기존 보류 사유와 함께 남는다
  const sheet = ep.json('cue_sheet.json');
  C.writeJsonAtomic(ep.at('cue_sheet.json'), { ...sheet, publishBlockedReason: 'unverified_tier2_assets' });
  await blocked('unverified_tier2_assets, en_subtitle_qa_review_needed');
  C.writeJsonAtomic(ep.at('cue_sheet.json'), sheet);
  await ep.manual({ '보급률은 25%': 'Adoption reached 25 percent' });
  const manual = ep.json('subtitles-en.meta.json');
  assert.deepEqual([manual.translationSource, 'qaVerdict' in manual, fs.existsSync(ep.at('subtitles-en.qa.json'))], ['manual', false, false]);
  assert.equal(await ep.cli(['패키지', ep.d]), 0);
  assert.equal(ep.json('발행/01-synkbrief-youtube/원고.json').draft, undefined);
});

test('HF 검수 GA1 링크: 개인 자료 폴더를 가리키는 링크 · 정션과 그 아래 경로도 잡는다', async (t) => {
  const L = await loadHf();
  const d = dir('hf-link');
  const real = path.join(d, '학생_원본');
  fs.mkdirSync(real);
  assert.deepEqual([real, path.join(real, '없는', 'a.wav')].map((p) => L.isPrivatePath(p)), [true, true]);
  assert.equal(L.isPrivatePath(path.join(d, '평범', '없는', 'a.wav')), false);
  const link = path.join(d, 'plain');
  try { fs.symlinkSync(real, link, 'junction'); } catch (e) {
    if (!['EPERM', 'EACCES'].includes(e.code)) throw e;
    t.diagnostic('링크를 만들 권한이 없어 직접 경로만 확인했다');
    return;
  }
  for (const p of [link, path.join(link, 'a.wav'), path.join(link, '없는', '폴더', 'a.wav')]) assert.equal(L.isPrivatePath(p), true, p);
  fs.rmdirSync(real);
  for (const p of [link, path.join(link, 'a.wav')]) assert.equal(L.isPrivatePath(p), true, `끊긴 링크 ${p}`);
  fs.unlinkSync(link);
});

/** 한 줄 점검 결과: [판정, 빠진 숫자들]. */
const qaOf = (L, ko, en) => { const r = L.evaluateEnglishSubtitles([ko], [en]); return [r.verdict, r.issues.map((x) => x.missing).join()]; };

test('HF 재검수 GA10: 50%는 first half 같은 half로 통과하지 않는다', async () => {
  const L = await loadHf();
  assert.deepEqual(qaOf(L, '보급률은 50%입니다.', 'The adoption rate is 40 percent in the first half of the year.'), ['review_needed', '50%']);
  assert.deepEqual(qaOf(L, '50%', 'Half of it'), ['review_needed', '50%']);
  for (const en of ['50%', '50 percent', 'Fifty percent']) assert.deepEqual(qaOf(L, '50%', en), ['ok', ''], en);
});

test('HF 재검수 GA4: 두 연도를 잇는 and는 경계로 보고, 한 숫자 안의 and는 끊지 않는다', async () => {
  const L = await loadHf();
  assert.deepEqual(qaOf(L, '2026년과 2027년 계획', 'Plans for twenty twenty-six and twenty twenty-seven'), ['ok', '']);
  assert.deepEqual(qaOf(L, '2026년과 2027년', 'two thousand and twenty-six and two thousand and twenty-seven'), ['ok', '']);
  for (const [ko, en, missing] of [['2020년', 'twenty twenty-six', '2020'], ['2020년', 'two thousand and twenty-six', '2020'], ['2000년', 'two thousand and twenty-six', '2000'], ['1900년', 'nineteen hundred and five', '1900'], ['5%', 'twenty-five percent', '5%'], ['5%', 'one hundred and five percent', '5%']]) {
    assert.deepEqual(qaOf(L, ko, en), ['review_needed', missing], `${ko} → ${en}`);
  }
});

test('HF 재검수 GA5: 퍼센트 범위는 and로 이어도 두 값을 모두 인정한다', async () => {
  const L = await loadHf();
  for (const en of ['The adoption rate is between 25 and 30 percent.', 'between twenty-five and thirty percent']) assert.deepEqual(qaOf(L, '보급률은 25%에서 30% 사이입니다.', en), ['ok', ''], en);
  assert.deepEqual(qaOf(L, '100%', 'one hundred and five percent'), ['review_needed', '100%']);
  assert.deepEqual(qaOf(L, '25%', '25 companies and 30 percent'), ['review_needed', '25%']);
});

test('HF 재검수 GA9 패키지: 자막 잠금 안에서 한 · 영 자막을 함께 읽고, 검사한 본문을 그대로 묶는다', async () => {
  const ep = await packageEpisode('hf-pkg-lock', ['안녕'], { hfTranslator: async () => ['Hello'] });
  const bundle = (name) => ep.at(`발행/01-synkbrief-youtube/${name}`);
  await C.withFileLock(ep.at('subtitles.lock'), 'other', async () => {
    await assert.rejects(ep.cli(['패키지', ep.d]), (e) => e.code === 'LOCK_BUSY');
    assert.equal(fs.existsSync(bundle('원고.json')), false);
  });
  const names = ['subtitles-ko.srt', 'subtitles-en.srt'];
  const want = names.map((n) => fs.readFileSync(ep.at(n), 'utf8'));
  // 검사할 때는 잠금을 쥐고 있고, 검사 직후(영상 길이를 재는 때) 파일이 바뀌어도 묶음은 검사한 본문이다
  const read = fs.readFileSync;
  const held = [];
  const spy = mock.method(fs, 'readFileSync', (file, ...rest) => {
    if (names.some((n) => file === ep.at(n))) held.push(fs.existsSync(ep.at('subtitles.lock')));
    return read(file, ...rest);
  });
  fs.writeFileSync(ep.at('v.mp4'), '영상');
  let probed = 0;
  const probeDuration = () => { probed += 1; for (const n of names) fs.writeFileSync(ep.at(n), '1\n00:00:00,000 --> 00:00:01,000\n바뀐 본문\n'); return null; };
  try { assert.equal(await ep.cli(['패키지', ep.d, '--영상', ep.at('v.mp4')], { probeDuration }), 0); } finally { spy.mock.restore(); }
  assert.deepEqual([held, probed], [[true, true], 1]);
  assert.deepEqual(names.map((n) => fs.readFileSync(bundle(n), 'utf8')), want);
  assert.deepEqual([fs.existsSync(bundle('원고.json')), fs.existsSync(ep.at('subtitles.lock'))], [true, false]);
  await assert.rejects(ep.cli(['패키지', ep.d]), /subtitles-ko\.srt가 만든 뒤 바뀌었습니다/);
});

// ── GPT 최종 검수 회귀(GA1~GA9) ──────────────────────────────────────
test('HF 최종 검수 GA1 패키지: 사실 판정이 다른 판본의 한국어 자막에서 나왔으면 거부하고, 자막 잠금 안에서 쓴다', async () => {
  const ep = await packageEpisode('hf-final-facts', ['안녕'], { hfTranslator: async () => ['Hello'] });
  const facts = ep.json('fact_mismatch.json');
  assert.equal(facts.koSrtSha256, ep.json('subtitles-ko.meta.json').koSrtSha256);
  assert.equal(await ep.cli(['패키지', ep.d]), 0);
  C.writeJsonAtomic(ep.at('fact_mismatch.json'), { ...facts, koSrtSha256: '다른 판본' });
  for (const flags of [[], ['--초안']]) await assert.rejects(ep.cli(['패키지', ep.d, ...flags]), /fact_mismatch\.json이 지금 한국어 자막과 다른 판본에서 나왔습니다/);
  // 읽기: 잠금을 쥔 채 읽는다
  C.writeJsonAtomic(ep.at('fact_mismatch.json'), facts);
  const read = fs.readFileSync, held = [];
  const spy = mock.method(fs, 'readFileSync', (file, ...rest) => { if (file === ep.at('fact_mismatch.json')) held.push(fs.existsSync(ep.at('subtitles.lock'))); return read(file, ...rest); });
  try { await ep.cli(['패키지', ep.d]); } finally { spy.mock.restore(); }
  assert.ok(held.length > 0 && held.every(Boolean));
  // 쓰기: 다른 쪽이 잠금을 쥔 동안에는 쓰지 않는다
  const fresh = subsEpisode('hf-final-facts-write');
  let running;
  await C.withFileLock(fresh.at('subtitles.lock'), 'other', async () => {
    running = cli(['자막', fresh.d], fresh.deps);
    const got = () => fs.existsSync(fresh.at('transcripts')) && fs.readdirSync(fresh.at('transcripts')).some((f) => /^transcript_01_.*\.json$/.test(f));
    for (let i = 0; i < 500 && !got(); i += 1) await new Promise((r) => setTimeout(r, 10));
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual([got(), fs.existsSync(fresh.at('fact_mismatch.json'))], [true, false]);
  });
  await running;
  assert.equal(fs.existsSync(fresh.at('fact_mismatch.json')), true);
});

test('HF 최종 검수 GA2: 출처와 한국어 지문을 적지 않던 옛 수동 영어 자막도 지킨다', async () => {
  const ep = subsEpisode('hf-final-legacy');
  await cli(['자막', ep.d], ep.deps);
  const legacy = '1\n00:00:00,000 --> 00:00:01,000\nLegacy manual\n';
  fs.writeFileSync(ep.at('subtitles-en.srt'), legacy);
  const meta = { episodeWavSha256: 'E', enSrtSha256: C.sha256(legacy) };
  C.writeJsonAtomic(ep.at('subtitles-en.meta.json'), meta);
  let calls = 0;
  for (const deps of [{}, { hfTranslator: async () => { calls += 1; return ['Auto']; } }]) {
    await cli(['자막', ep.d], { ...ep.deps, ...deps });
    assert.deepEqual([calls, fs.readFileSync(ep.at('subtitles-en.srt'), 'utf8'), ep.json('subtitles-en.meta.json')], [0, legacy, meta]);
  }
  const S2 = await import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', 'lib', '자막.mjs')).href);
  assert.deepEqual([S2.hasManualEnglish(ep.d, 'k', Infinity, 'E'), S2.hasManualEnglish(ep.d, 'k', Infinity, '다른 소리'), S2.hasManualEnglish(ep.d, 'k')], [true, false, false]);
  // 번역하는 사이 들어온 옛 꼴의 수동 자막도 덮지 않는다
  const late = subsEpisode('hf-final-legacy-late');
  await cli(['자막', late.d], { ...late.deps, hfTranslator: async () => { fs.writeFileSync(late.at('subtitles-en.srt'), legacy); C.writeJsonAtomic(late.at('subtitles-en.meta.json'), meta); return ['Auto']; } });
  assert.equal(fs.readFileSync(late.at('subtitles-en.srt'), 'utf8'), legacy);
  // 소리가 다르면 치운다
  C.writeJsonAtomic(ep.at('chapters.json'), { ...ep.json('chapters.json'), episodeWavSha256: 'E2' });
  await cli(['자막', ep.d], ep.deps);
  assert.equal(fs.existsSync(ep.at('subtitles-en.srt')), false);
});

test('HF 최종 검수 GA3 패키지: 점검에 걸린 자동 번역을 그대로 번역 파일로 넘기면 보류가 남고, 고치면 풀린다', async () => {
  const ep = await packageEpisode('hf-final-resubmit', ['보급률은 25%'], { hfTranslator: async () => ['25 companies adopted it'] });
  const table = C.readJson(ep.todo);
  for (let i = 0; i < 2; i += 1) { // 두 번 넘겨도 풀리지 않는다
    await ep.manual(table);
    const meta = ep.json('subtitles-en.meta.json');
    assert.deepEqual([meta.translationSource, meta.qaVerdict, meta.qaIssueCount], ['manual', 'review_needed', 1]);
    assert.deepEqual([ep.json('subtitles-en.qa.json').verdict, ep.json('subtitles-en.qa.json').enSrtSha256], ['review_needed', meta.enSrtSha256]);
    await assert.rejects(ep.cli(['패키지', ep.d]), (e) => e.code === 'PUBLISH_BLOCKED' && e.reasons.join() === 'en_subtitle_qa_review_needed');
  }
  await ep.manual({ '보급률은 25%': 'Adoption reached 25 percent' });
  assert.deepEqual(['qaVerdict' in ep.json('subtitles-en.meta.json'), fs.existsSync(ep.at('subtitles-en.qa.json'))], [false, false]);
  assert.equal(await ep.cli(['패키지', ep.d]), 0);
});

test('HF 최종 검수 GA4: 회차 폴더나 코너가 개인 자료면 받아쓰기 안전망에도 --로컬만을 붙인다', async () => {
  const L = await loadHf();
  const seen = [];
  const fake = (bin, args, opts, cb) => {
    seen.push(args);
    const json = path.join(args[args.indexOf('--출력폴더') + 1], 'c.diarize.json');
    fs.writeFileSync(json, JSON.stringify({ 엔진: 'E', segments: [{ start: 0, end: 1, speaker: 'a', text: '말' }] }));
    cb(null, JSON.stringify({ json }), '');
  };
  for (const [forceLocal, wavPath] of [[false, 'C:/x/c.wav'], [true, 'C:/x/c.wav'], [false, 'C:/학생/c.wav']]) await L.createHfSpaceFallback({ env: {}, execFileImpl: fake, forceLocal })({ corner: { index: 1, wavPath } });
  assert.deepEqual(seen.map((a) => a.includes('--로컬만')), [false, true, true]);
  // CLI: 코너 WAV는 평범한 곳에 있고 회차 폴더만 개인 자료인 경우까지 이어진다
  const cp = require('node:child_process'), { syncBuiltinESMExports } = require('node:module');
  const env = Object.fromEntries(['NODE_TEST_CONTEXT', 'SYNK_HF_DISABLE'].map((k) => [k, process.env[k]]));
  for (const [name, want] of [['학생_받아쓰기', true], ['hf-final-plain', false]]) {
    const ep = subsEpisode(name);
    const wavPath = tone(path.join(dir('hf-final-wav'), `${want}.wav`), { sec: 1, freq: 200 });
    const st = N.loadEpisodeState(ep.at('episode_state.json'));
    st.corners[0].wavPath = wavPath;
    N.saveEpisodeState(ep.at('episode_state.json'), st);
    seen.length = 0;
    const fetchImpl = async () => new Response(JSON.stringify({ character_limit: 1, character_count: 1 }));
    const spy = mock.method(cp, 'execFile', fake);
    syncBuiltinESMExports();
    for (const k of Object.keys(env)) delete process.env[k];
    try { await cli(['자막', ep.d, '--영어자동끄기'], { ...ep.deps, fetchImpl }); } finally {
      for (const [k, v] of Object.entries(env)) if (v !== undefined) process.env[k] = v;
      spy.mock.restore();
      syncBuiltinESMExports();
    }
    assert.deepEqual(seen.map((a) => a.includes('--로컬만')), [want], name);
  }
});

test('HF 최종 검수 GA5: 퍼센트의 부호 · 범위 시작값 · 프로 표기를 본다', async () => {
  const L = await loadHf();
  for (const [ko, en] of [['-5%', '+5%'], ['-5%', '5%'], ['−5%', 'up 5%'], ['마이너스 5퍼센트', 'plus five percent'], ['-5%', '3-5%'], ['+5%', '-5%'], ['+5%', 'minus five percent'],
    ['25~30%', '30%'], ['25-30%', '30%'], ['25–30%', '30 percent'], ['25에서 30%', '30%'], ['25~30프로', '25%'], ['25%-30%', '30%'], ['25프로', '30 percent'], ['25프로', '25 companies']]) {
    assert.equal(qaOf(L, ko, en)[0], 'review_needed', `${ko} → ${en}`);
  }
  for (const [ko, en] of [['-5%', 'down 5%'], ['-5%', '-5%'], ['-5%', '−5%'], ['마이너스 5%', 'minus five percent'], ['-5%', 'It fell 5 percent'], ['-5%에서 +5%', 'from -5% to +5%'], ['-10~-5%', '-10 to -5%'], ['+5%', '+5%'], ['+5%', 'up 5%'],
    ['25~30%', '25 to 30%'], ['25-30%', '25-30%'], ['25–30%', 'between 25 and 30 percent'], ['25에서 30%', 'from 25 to 30 percent'], ['25%-30%', '25% to 30%'], ['25~30프로', '25–30%'], ['25프로', '25%'], ['25프로젝트', '25 projects']]) {
    assert.deepEqual(qaOf(L, ko, en), ['ok', ''], `${ko} → ${en}`);
  }
});

test('HF 최종 검수 GA6: 점으로 나눈 날짜의 연도를 보고, 쉼표 숫자를 연도로 세지 않는다', async () => {
  const L = await loadHf();
  assert.deepEqual(qaOf(L, '2026.12.04', 'December 4, 2025'), ['review_needed', '2026']);
  assert.deepEqual(qaOf(L, '2026년에는 2,026명이 참가했습니다', 'There were 2,026 participants'), ['review_needed', '2026']);
  assert.deepEqual(qaOf(L, '2026.12.04', 'December 4, 2026'), ['ok', '']);
  assert.deepEqual(qaOf(L, '2026년에는 2,026명이 참가했습니다', 'In 2026, there were 2,026 participants'), ['ok', '']);
});

test('HF 최종 검수 GA7: 자모만 남은 한글도 잡는다', async () => {
  const L = await loadHf();
  for (const en of ['That is hilarious ㅋㅋ.', 'Haha ㅎㅎ']) {
    const r = L.evaluateEnglishSubtitles(['정말 웃기네요'], [en]);
    assert.deepEqual([r.verdict, r.issues.map((x) => x.type)], ['review_needed', ['hangul_leftover']]);
  }
});

test('HF 최종 검수 GA8: SYNK_HF_DISABLE을 파이썬 도구와 같게 읽는다', async () => {
  const L = await loadHf();
  for (const v of ['2', '1', 'on', 'disabled']) assert.equal(L.isHfDisabled({ SYNK_HF_DISABLE: v }), true, v);
  for (const v of ['0', 'false', 'no', 'off', ' OFF ', '', undefined]) assert.equal(L.isHfDisabled({ SYNK_HF_DISABLE: v }), false, v);
});

test('HF 최종 검수 GA9: 같은 회차에서 자동 번역 둘이 함께 돌아도 추론은 한 번만 부른다', async () => {
  const ep = subsEpisode('hf-final-twice');
  let calls = 0;
  const hfTranslator = async () => { calls += 1; await new Promise((r) => setTimeout(r, 500)); return ['Hello']; };
  const run = () => cli(['자막', ep.d, '--영어자동'], { ...ep.deps, hfTranslator });
  assert.deepEqual(await Promise.all([run(), run()]), [0, 0]);
  assert.equal(calls, 1);
  assert.match(fs.readFileSync(ep.at('subtitles-en.srt'), 'utf8'), /Hello/);
  assert.equal(fs.existsSync(ep.at('en-translate.lock')), false);
});

// ── 자동 번역(번역.mjs) ───────────────────────────────────────────────
/** 묻는 줄마다 fn(줄)로 답하는 가짜 묻기. */
const askLines = (fn, over = {}) => {
  const calls = [];
  const ask = async (prompt, options) => { const { items } = JSON.parse(prompt); const lines = Object.values(items); assert.deepEqual(Object.keys(items), lines.map((_, i) => String(i))); calls.push({ lines, options }); const r = fn(lines, calls.length); return { 답: typeof r === 'string' ? r : JSON.stringify({ translations: r }), 모델: 'm', 비용usd: 0.001, ...over }; };
  return { ask, calls };
};

test('TR1: 채워진 번역은 다시 쓰고, 남은 줄만 중복 없이 15줄씩 묶어 옮긴다', async () => {
  const texts = Array.from({ length: 30 }, (_, i) => `문장${'가'.repeat(i + 1)}`);
  const cues = [...texts, texts[3], '이미 있음'].map((text) => ({ text }));
  const { ask, calls } = askLines((lines) => `\`\`\`json\n${JSON.stringify({ translations: lines.map((l) => ` E ${l.length} `) })}\n\`\`\``);
  const r = await T.translateCuesWithHf(cues, { existing: { '이미 있음': 'Already', [texts[0]]: '  ' }, glossary: { pronunciationMap: { 깃허브: 'GitHub', 오퍼스: '오푸스' } }, askImpl: ask });
  assert.deepEqual(calls.map((c) => c.lines.length), [15, 15]);
  assert.deepEqual([r.translatedCount, r.reusedCount, r.model, r.table['이미 있음'], r.table[texts[0]]], [30, 1, 'm', 'Already', 'E 3']);
  assert.ok(Math.abs(r.totalCostUsd - 0.002) < 1e-9);
  const o = calls[0].options;
  assert.deepEqual([o.모델, o.json모드, o.온도, o.최대토큰], ['빠름', true, 0.1, 4096]);
  assert.match(o.시스템, /깃허브 = GitHub/);
  assert.doesNotMatch(o.시스템, /오푸스/);
  const again = await T.translateCuesWithHf(cues, { existing: r.table, askImpl: async () => { throw new Error('부르면 안 됨'); } });
  assert.deepEqual([again.translatedCount, again.reusedCount, again.totalCostUsd], [0, 31, 0]);
  await assert.rejects(T.translateCuesWithHf(cues, { model: '대형', askImpl: ask }), /번역 모델/);
  await assert.rejects(async () => T.createHfAsk()('x', {}), /주입/, '시험에서는 실제 허깅페이스를 부르지 않는다');
});

test('TR2: 줄 수 · 빈 줄 · 꼴 · 숫자가 틀리면 한 번 다시 묻고, 또 틀리면 쪼개고, 한 줄도 틀리면 멈춘다', async () => {
  const cues = [{ text: '예산은 300억 원입니다' }, { text: '2026년에 35% 늘었습니다' }];
  const good = ['The budget is 30 billion won.', 'It grew 35% in 2026.'];
  for (const bad of [[good[0]], [...good, 'extra'], [good[0], ' '], [good[0], 5], 'JSON 아님', '{"lines":["a","b"]}', JSON.stringify({ translations: { 0: good[0] } }), JSON.stringify({ translations: { 1: good[0], 2: good[1] } }), [good[0], '2026년 35%'], ['The budget is 3 billion won.', good[1]], [good[0], 'It grew 53% in 2026.'], [good[0], 'It grew a lot.']]) {
    const once = askLines((_, n) => (n === 1 ? bad : good));
    assert.deepEqual(Object.values((await T.translateCuesWithHf(cues, { askImpl: once.ask })).table), good, JSON.stringify(bad));
    assert.equal(once.calls.length, 2);
    const always = askLines(() => bad);
    await assert.rejects(T.translateCuesWithHf(cues, { askImpl: always.ask }), (e) => /실패\(2번 시도\)/.test(e.message));
    assert.ok(always.calls.length <= 5, '묶음 2번 + 첫 줄 1~2번 + 둘째 줄 2번까지');
  }
  await assert.rejects(T.translateCuesWithHf(cues, { askImpl: askLines(() => good, { 잘림: true }).ask }), /잘렸습니다/);
  for (const en of ['The budget is 30,000,000,000 won.', 'The budget is ₩30B.', 'The budget is thirty billion won.']) await T.translateCuesWithHf([cues[0]], { askImpl: askLines(() => [en]).ask });
});

test('TR3: 한도 초과 · 멈춤 · 망 오류는 다시 부르지 않고, 빈 답만 다시 묻는다', async () => {
  for (const [name, message, times] of [['추론한도초과', '상한', 1], ['추론멈춤', '빈 답 402', 1], ['추론오류', '추론 망 오류', 1], ['추론오류', '모델이 빈 답을 줬다', 2]]) {
    let calls = 0;
    const askImpl = async () => { calls += 1; throw Object.assign(new Error(message), { name }); };
    await assert.rejects(T.translateCuesWithHf([{ text: '가' }], { askImpl }));
    assert.equal(calls, times, name + message);
  }
  // GC9: 과금된 빈 답의 비용도 합계에 든다. 문구는 실제 추론 모듈이 쓰는 글에서 가져온다(CA6)
  const real = /`(모델이 빈 답을 줬다[^`]*)`/.exec(fs.readFileSync(path.join(REPO, 'tools', 'lib', '허깅페이스추론.js'), 'utf8'))[1].replace('${비용.toFixed(6)}', '0.001234').replace('${모델id}', 'm');
  for (const fail of [Object.assign(new Error(real), { name: '추론오류' }), Object.assign(new Error('모델이 빈 답을 줬다'), { 비용usd: 0.001234 })]) {
    let k = 0;
    const paid = await T.translateCuesWithHf([{ text: '가' }], { askImpl: async () => { k += 1; if (k === 1) throw fail; return { 답: '{"translations":["ok"]}', 비용usd: 0.0001 }; } });
    assert.ok(Math.abs(paid.totalCostUsd - 0.001334) < 1e-9, String(paid.totalCostUsd));
  }
  // 고품질이 빈 답을 주면 그 묶음부터 같은 무료 몫의 빠름으로 잇는다
  const models = [];
  const r = await T.translateCuesWithHf([{ text: '가' }, { text: '나' }], { model: '고품질', batchSize: 1, askImpl: async (p, o) => { models.push(o.모델); if (o.모델 === '고품질') throw new Error('모델이 빈 답을 줬다'); return { 답: '{"translations":["ok"]}' }; } });
  assert.deepEqual([models, r.table], [['고품질', '빠름', '빠름'], { 가: 'ok', 나: 'ok' }]);
  let n = 0;
  const saved = [];
  const askImpl = async (p) => { n += 1; if (n === 2) throw Object.assign(new Error('상한'), { name: '추론한도초과' }); return { 답: JSON.stringify({ translations: Object.values(JSON.parse(p).items).map(() => 'ok') }) }; };
  await assert.rejects(T.translateCuesWithHf([{ text: '가' }, { text: '나' }], { batchSize: 1, askImpl, onBatch: (t) => saved.push(t) }), (e) => e.name === '추론한도초과' && e.partialTable.가 === 'ok');
  assert.deepEqual(saved, [{ 가: 'ok' }]);
});

test('TR4: 발행 문구는 챕터 시각이 순서 · 개수 · 값까지 같아야 하고, 제목은 100자에서 낱말 단위로 자른다', async () => {
  const chaptersText = '00:00 브리핑\n14:58 산업 토론\n1:02:03 정책 토론\n';
  const en = { title: 'AI debate', intro: 'Hello', chapters: '00:00 Briefing\n14:58 Industry\n1:02:03 Policy' };
  const run = (answer, over = {}) => { let n = 0; return T.translatePublishInfoWithHf({ title: 'AI 토론', intro: '안녕', chaptersText, askImpl: async () => { n += 1; const a = typeof answer === 'function' ? answer(n) : answer; return { 답: JSON.stringify(a), 비용usd: 0.001 }; }, ...over }); };
  assert.deepEqual(await run(en), { title: 'AI 토론', intro: '안녕', chapters: chaptersText.trim(), en, costUsd: 0.001 });
  for (const chapters of ['00:00 A\n1:02:03 C\n14:58 B', '00:00 A\n14:58 B', '00:00 A\n14:59 B\n1:02:03 C', '0:00 A\n14:58 B\n1:02:03 C', '00:00 A\n14:58\n1:02:03 C', [1]]) await assert.rejects(run({ ...en, chapters }), /발행 문구 번역 실패/, String(chapters));
  for (const bad of [{ ...en, title: ' ' }, { ...en, intro: '' }]) await assert.rejects(run(bad), /비었습니다/);
  assert.equal((await run((n) => (n === 1 ? { ...en, chapters: 'x' } : en))).costUsd, 0.002);
  const long = (await run({ ...en, title: 'abcdefg '.repeat(20) })).en.title;
  assert.equal(long, 'abcdefg '.repeat(12).trim(), '앞 100자만 자르면 abcd에서 끊긴다');
  // GC6: 100자로 자르면서 숫자가 떨어진 제목 · GC7: 원문에 없는 소개
  await assert.rejects(run({ ...en, title: `${'Long words about the market '.repeat(4)}rose 25 percent` }, { title: 'AI 시장 25% 성장' }), /숫자/);
  await assert.rejects(run(en, { intro: '  ' }), /원문에 없는 영어 소개/);
  assert.equal((await run({ ...en, intro: '' }, { intro: '' })).en.intro, '');
  let calls = 0;
  await assert.rejects(run(en, { askImpl: async () => { calls += 1; throw Object.assign(new Error('상한'), { name: '추론한도초과' }); } }), /상한/);
  assert.equal(calls, 1);
});

test('TR5: 자막 --자동번역은 채운 줄을 지켜 영어 자막과 번역할줄을 함께 남긴다', async () => {
  const ep = subsEpisode('tr-cli', ['안녕', '반가워요', '시작합니다']);
  C.writeJsonAtomic(ep.todo, { 안녕: 'Human hello', 옛줄: 'Old' });
  const { ask, calls } = askLines((lines) => { C.writeJsonAtomic(ep.todo, { ...C.readJson(ep.todo), 반가워요: 'Human nice' }); return lines.map((l) => ({ 반가워요: 'Auto nice', 시작합니다: 'Start' })[l]); });
  assert.equal(await cli(['자막', ep.d, '--자동번역', '--번역모델', '빠름'], { ...ep.deps, askImpl: ask, hfTranslator: async () => { throw new Error('다른 번역기는 부르지 않는다'); } }), 0);
  assert.deepEqual([calls.length, calls[0].lines, calls[0].options.모델], [1, ['반가워요', '시작합니다'], '빠름']);
  assert.deepEqual(C.readJson(ep.todo), { 안녕: 'Human hello', 옛줄: 'Old', 반가워요: 'Human nice', 시작합니다: 'Start' });
  assert.match(fs.readFileSync(ep.at('subtitles-en.srt'), 'utf8'), /Human hello[\s\S]*Human nice[\s\S]*Start/);
  assert.deepEqual(ep.json('subtitles-en.meta.json'), { episodeWavSha256: 'E', enSrtSha256: C.sha256File(ep.at('subtitles-en.srt')), koSrtSha256: C.sha256File(ep.at('subtitles-ko.srt')), transcriptionSource: 'scribe_v2', translationSource: 'hf_auto', qaVerdict: 'ok', qaIssueCount: 0 });
  assert.equal(ep.json('subtitles-en.qa.json').verdict, 'ok');
  // --번역파일이 있으면 그것이 먼저다
  await cli(['자막', ep.d, '--자동번역', '--번역파일', ep.todo], { ...ep.deps, askImpl: async () => { throw new Error('부르면 안 됨'); } });
  for (const off of ['--영어자동끄기', '--허깅페이스안씀']) await assert.rejects(cli(['자막', ep.d, '--자동번역', off], ep.deps), /함께 쓸 수 없습니다/);
  await assert.rejects(cli(['자막', ep.d, '--자동번역', '--번역모델', '대형'], ep.deps), /번역모델/);
});

test('TR6: 자막 --자동번역이 도중에 멈추면 옮긴 묶음은 남고 옛 영어 자막은 치워지며, 다시 돌리면 남은 줄부터 잇는다', async () => {
  const texts = Array.from({ length: 26 }, (_, i) => '가'.repeat(i + 1));
  const ep = subsEpisode('tr-cli-stop', texts);
  fs.writeFileSync(ep.at('subtitles-en.srt'), '옛것');
  let n = 0;
  const askImpl = async (p) => { n += 1; if (n === 2) throw Object.assign(new Error('상한 hf_ABCDEFGH12345'), { name: '추론한도초과' }); return { 답: JSON.stringify({ translations: Object.values(JSON.parse(p).items).map(() => 'ok') }) }; };
  await assert.rejects(cli(['자막', ep.d, '--자동번역'], { ...ep.deps, askImpl }), (e) => e.name === '추론한도초과' && /번역할줄/.test(e.message) && !/ABCDEFGH/.test(e.message));
  assert.deepEqual([fs.existsSync(ep.at('subtitles-en.srt')), fs.existsSync(ep.at('subtitles-en.meta.json')), fs.existsSync(ep.at('subtitles-ko.srt'))], [false, false, true]);
  assert.deepEqual([Object.values(C.readJson(ep.todo)).filter(Boolean).length, C.readJson(ep.todo)[texts[25]]], [15, '']);
  const { ask, calls } = askLines((lines) => lines.map(() => 'rest'));
  assert.equal(await cli(['자막', ep.d, '--자동번역'], { ...ep.deps, askImpl: ask }), 0);
  assert.deepEqual(calls.map((c) => c.lines), [texts.slice(15)]);
});

test('TR7: 발행정보는 없을 때만 만들고, --자동번역이면 영어까지 채우며, 실패하면 파일을 만들지 않는다', async () => {
  const d = dir('tr-info'), file = path.join(d, '발행정보.json');
  await assert.rejects(cli(['발행정보', d]), /자막 단계/);
  fs.writeFileSync(path.join(d, 'youtube_chapters.txt'), '00:00 브리핑\r\n10:00 토론\r\n');
  await assert.rejects(cli(['발행정보', d]), /제목/);
  C.writeJsonAtomic(path.join(d, 'brief.json'), { corners: [{ index: 1, title: '금주의 브리핑', motion: '공개 모델을 써야 하나', cardTitle: 'x' }, { index: 2, title: 'b', cardTitle: '카드 둘' }] });
  await assert.rejects(cli(['발행정보', d, '--자동번역'], { askImpl: async () => { throw new Error('상한'); } }), /상한/);
  assert.equal(fs.existsSync(file), false);
  assert.equal(await cli(['발행정보', d]), 0);
  const ko = C.readJson(file);
  assert.equal(ko.title, '공개 모델을 써야 하나 | SYNK 브리핑 AI 토론 라디오');
  assert.match(ko.intro, /- 카드 둘/);
  assert.deepEqual([ko.chapters, 'en' in ko], ['00:00 브리핑\n10:00 토론', false]);
  const askImpl = async () => ({ 답: JSON.stringify({ title: 'T', intro: 'I', chapters: '00:00 Briefing\n10:00 Debate' }), 비용usd: 0 });
  // GB5: 한국어만 있으면 그대로 두고 빠진 영어만 채운다
  const enInfo = { title: 'T', intro: 'I', chapters: '00:00 Briefing\n10:00 Debate' };
  const mine = { ...ko, title: '사람이 고친 제목', note: '메모', en: { title: 'My title', chapters: '' } };
  C.writeJsonAtomic(file, mine);
  await assert.rejects(cli(['발행정보', d, '--자동번역'], { askImpl: async () => { throw new Error('상한'); } }), /상한/);
  assert.deepEqual(C.readJson(file), mine, '실패하면 그대로다');
  await assert.rejects(cli(['발행정보', d, '--자동번역', '--허깅페이스안씀'], { askImpl }), /함께 쓸 수 없습니다/);
  let asked;
  await cli(['발행정보', d, '--자동번역'], { askImpl: async (q) => { asked = JSON.parse(q); return askImpl(); } });
  assert.deepEqual([asked.title, C.readJson(file)], ['사람이 고친 제목', { ...mine, en: { ...enInfo, title: 'My title' } }]);
  const full = C.readJson(file);
  await cli(['발행정보', d, '--자동번역'], { askImpl: async () => { throw new Error('다 있으면 부르지 않는다'); } });
  assert.deepEqual(C.readJson(file), full);
  // 번역하는 사이 사람이 고쳤으면 덮지 않는다
  C.writeJsonAtomic(file, ko);
  await cli(['발행정보', d, '--자동번역'], { askImpl: async () => { C.writeJsonAtomic(file, mine); return askImpl(); } });
  assert.deepEqual(C.readJson(file), mine);
  await cli(['발행정보', d, '--자동번역', '--덮어쓰기', '--제목', '직접', '--소개', '소개'], { askImpl });
  assert.deepEqual(C.readJson(file), { title: '직접', intro: '소개', chapters: ko.chapters, en: { title: 'T', intro: 'I', chapters: '00:00 Briefing\n10:00 Debate' } });
});

// ── 렌더러 호출(렌더.mjs) ─────────────────────────────────────────────
const fakeRender = (over = {}) => {
  const calls = [];
  const spawnImpl = (exe, args, options) => {
    calls.push({ exe, args, options });
    const out = args[args.indexOf('--out') + 1], manifest = args[args.indexOf('--manifest') + 1];
    // 실제 렌더러처럼 명세가 가리키는 소리 파일을 찾는다
    const audio = C.readJson(manifest).audioWavPath;
    if (!audio || !fs.existsSync(path.resolve(path.dirname(manifest), audio))) return { status: 1, stdout: '', stderr: 'audioWavPath 없음' };
    if (!over.noFile) fs.writeFileSync(out, over.empty ? '' : `mp4 ${path.basename(out)}`);
    return { status: 0, stderr: '', stdout: `${JSON.stringify({ ok: true, encoder: 'h264_nvenc', frames: 10, fps: 300, driftMs: 0, peakRssMb: 12.5, probe: { width: 1 } }, null, 2)}\n`, ...over.result };
  };
  return { calls, spawnImpl };
};
const tmpOut = (f) => f.replace(/\.mp4$/, `.tmp.${process.pid}.mp4`);
const fakeBin = () => { const f = path.join(dir('bin'), 'synk-radio-render.exe'); fs.writeFileSync(f, 'x'); return f; };
const renderEp = (name, shorts = []) => {
  const d = dir(name);
  const wav = tone(path.join(d, 'episode_full.wav'), { sec: 1, freq: 200 });
  const sha = C.sha256File(wav);
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { episodeWavSha256: sha });
  C.writeJsonAtomic(path.join(d, 'render_manifest.json'), { mode: '16x9', audioWavPath: 'episode_full.wav' });
  C.writeJsonAtomic(path.join(d, 'render_manifest.meta.json'), { audioWavSha256: sha, renderManifestSha256: C.sha256File(path.join(d, 'render_manifest.json')), cueSheetSha256: 'cue' });
  for (const id of shorts) C.writeJsonAtomic(path.join(d, 'shorts', `${id}_render_manifest.json`), { mode: '9x16', audioWavPath: '../episode_full.wav' });
  C.writeJsonAtomic(path.join(d, 'shorts', 'shorts.json'), shorts.map((id) => ({ id, manifestPath: `shorts/${id}_render_manifest.json`, episodeWavSha256: sha, manifestSha256: C.sha256File(path.join(d, 'shorts', `${id}_render_manifest.json`)) })));
  return { d, sha, at: (...p) => path.join(d, ...p) };
};

test('RN1: 렌더러는 인자 → 환경 변수 → 저장소 빌드 순서로 찾고, 없으면 빌드 명령을 알린다', () => {
  const bin = fakeBin(), repo = dir('bin-repo');
  const saved = process.env.SYNK_RADIO_RENDER_BIN;
  try {
    delete process.env.SYNK_RADIO_RENDER_BIN;
    assert.throws(() => R.findRenderBinary({ repoRoot: repo }), /cargo build --release --locked --manifest-path tools\/Cargo\.toml -p synk-radio-render/);
    const built = path.join(repo, 'tools', 'synkbrief-radio-render', 'target', 'release', process.platform === 'win32' ? 'synk-radio-render.exe' : 'synk-radio-render');
    fs.mkdirSync(path.dirname(built), { recursive: true });
    fs.writeFileSync(built, 'x');
    assert.equal(R.findRenderBinary({ repoRoot: repo }), built);
    process.env.SYNK_RADIO_RENDER_BIN = bin;
    assert.equal(R.findRenderBinary({ repoRoot: repo }), bin);
    assert.equal(R.findRenderBinary({ bin: built, repoRoot: repo }), built);
    assert.throws(() => R.findRenderBinary({ bin: `${bin}없음`, repoRoot: repo }), /없습니다/);
  } finally { if (saved === undefined) delete process.env.SYNK_RADIO_RENDER_BIN; else process.env.SYNK_RADIO_RENDER_BIN = saved; }
});

test('RN2: renderManifest는 계약대로 인자를 넘기고, 펼친 JSON을 읽으며, 실패를 모두 오류로 낸다', () => {
  const d = dir('render-one'), bin = fakeBin();
  const manifestPath = path.join(d, 'm.json'), outputPath = path.join(d, '새폴더', 'o.mp4'), previewDir = path.join(d, 'frames');
  fs.writeFileSync(path.join(d, 'a.wav'), '소리');
  fs.writeFileSync(manifestPath, '{}');
  assert.throws(() => R.renderManifest({ manifestPath, outputPath, bin, spawnImpl: fakeRender().spawnImpl }), /audioWavPath 없음/);
  fs.writeFileSync(manifestPath, '{"audioWavPath":"a.wav"}');
  const ok = fakeRender();
  const r = R.renderManifest({ manifestPath, outputPath, encoder: 'nvenc', pipeFormat: 'rgb24', previewDir, skipFfprobe: true, bin, spawnImpl: ok.spawnImpl });
  assert.deepEqual(ok.calls[0].args, ['--manifest', manifestPath, '--out', tmpOut(outputPath), '--encoder', 'nvenc', '--pipe-format', 'rgb24', '--preview-frames', previewDir, '--skip-ffprobe']);
  assert.deepEqual([ok.calls[0].exe, ok.calls[0].options.shell, ok.calls[0].options.windowsHide, ok.calls[0].options.timeout, ok.calls[0].options.maxBuffer], [bin, false, true, 3600000, 32 * 1024 * 1024]);
  assert.deepEqual([r.mp4Sha256, r.bytes, r.result.frames, r.result.maxRssMb, fs.existsSync(previewDir)], [C.sha256File(outputPath), fs.statSync(outputPath).size, 10, 12.5, true]);
  let n = 0;
  const call = (over, args = {}) => R.renderManifest({ manifestPath, outputPath: path.join(d, `x${n += 1}.mp4`), bin, spawnImpl: fakeRender(over).spawnImpl, ...args });
  assert.throws(() => call({ result: { status: 2, stdout: '{"ok":false}', stderr: 'FFmpeg 꼬리' } }), /종료 2[\s\S]*FFmpeg 꼬리/);
  assert.throws(() => call({ result: { stdout: '{"ok":false,"error":"드리프트"}' } }), /드리프트/);
  assert.throws(() => call({ result: { stdout: 'JSON 없음' } }), /JSON/);
  assert.throws(() => call({ result: { error: new Error('ETIMEDOUT') } }), /ETIMEDOUT/);
  assert.throws(() => call({ noFile: true }), /없거나 비었습니다/);
  assert.throws(() => call({ empty: true }), /없거나 비었습니다/);
  assert.throws(() => call({}, { encoder: 'av1' }), /인코더/);
  assert.throws(() => call({}, { pipeFormat: 'nv12' }), /프레임 형식/);
  assert.throws(() => call({}, { manifestPath: path.join(d, '없음.json') }), /매니페스트/);
  assert.deepEqual(fs.readdirSync(d).filter((x) => x.includes('.mp4')), [], '실패한 렌더는 임시 파일을 남기지 않는다');
  assert.equal(R.parseRenderJson('{"ok":true,"a":1}\n[경고]\n{"ok":true,"a":2}\n끝').a, 2);
});

test('RN3: renderEpisode는 본편과 쇼츠를 렌더해 지문을 남기고, 소리나 명세가 어긋나면 렌더 전에 멈춘다', async () => {
  const e = renderEp('render-ep', ['hl_1']), bin = fakeBin(), f = fakeRender();
  const r = R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: f.spawnImpl });
  assert.deepEqual(f.calls.map((c) => c.args[c.args.indexOf('--out') + 1]), [e.at('render', 'episode_16x9.mp4'), e.at('shorts', 'hl_1.mp4')].map(tmpOut));
  assert.deepEqual(f.calls.map((c) => c.args[c.args.indexOf('--preview-frames') + 1]), [e.at('render', 'frames'), e.at('shorts', 'frames', 'hl_1')]);
  const meta = C.readJson(e.at('render', 'episode_16x9.meta.json'));
  assert.deepEqual([meta.schema, meta.episodeWavSha256, meta.manifestSha256, meta.mp4Sha256, meta.encoder, meta.cueSheetSha256], ['synkbrief-radio-render-meta/v1', e.sha, C.sha256File(e.at('render_manifest.json')), C.sha256File(e.at('render', 'episode_16x9.mp4')), 'h264_nvenc', 'cue']);
  assert.equal(C.readJson(e.at('shorts', 'render_results.json'))[0].mp4Sha256, C.sha256File(e.at('shorts', 'hl_1.mp4')));
  assert.equal(r.shorts.length, 1);
  assert.equal(fs.existsSync(e.at('assemble.lock')), false);
  const g = fakeRender();
  assert.equal(await cli(['렌더', e.d, '--인코더', 'x264', '--미리보기없음', '--쇼츠제외', '--덮어쓰기', '--바이너리', bin, '--시간제한분', '150'], { renderSpawnImpl: g.spawnImpl }), 0);
  assert.equal(g.calls[0].options.timeout, 150 * 60000, 'CB5');
  for (const min of ['0', 'x', '1441']) await assert.rejects(cli(['렌더', e.d, '--시간제한분', min]), /시간제한분/);
  assert.deepEqual([g.calls.length, g.calls[0].args.includes('--preview-frames'), g.calls[0].args.includes('x264')], [1, false, true]);
  await assert.rejects(cli(['렌더', e.d, '--인코더', 'av1']), /인코더/);
  const none = fakeRender();
  const bad = (file, v, re) => { const keep = fs.readFileSync(e.at(file)); fs.writeFileSync(e.at(file), typeof v === 'string' ? v : JSON.stringify(v)); assert.throws(() => R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: none.spawnImpl }), re, file); fs.writeFileSync(e.at(file), keep); };
  bad('episode_full.wav', '다른 소리', /합본/);
  bad('render_manifest.meta.json', { audioWavSha256: 'x' }, /매니페스트/);
  bad('render_manifest.json', { mode: '9x16' }, /매니페스트/);
  bad(path.join('shorts', 'shorts.json'), [{ id: '../x' }], /이름/);
  bad(path.join('shorts', 'shorts.json'), [{ id: 'hl_1', manifestPath: '../밖.json' }], /밖/);
  bad(path.join('shorts', 'shorts.json'), [{ id: 'hl_1', episodeWavSha256: 'x' }], /맞지 않습니다/);
  // GB3: 지문이 없는 옛 목록 · 하나만 있는 목록도 막는다
  const { episodeWavSha256, manifestSha256, ...legacy } = C.readJson(e.at('shorts', 'shorts.json'))[0];
  for (const s of [legacy, { ...legacy, episodeWavSha256 }, { ...legacy, manifestSha256 }]) bad(path.join('shorts', 'shorts.json'), [s], /맞지 않습니다/);
  fs.writeFileSync(e.at('assemble.lock'), `assemble pid=${process.pid} x`);
  assert.throws(() => R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: none.spawnImpl }), (x) => x.code === 'LOCK_BUSY');
  assert.equal(none.calls.length, 0);
});

test('RN4: 패키지는 렌더한 뒤 바뀐 영상, 옛 소리나 옛 명세로 만든 영상, 시각이 다른 영어 챕터를 막는다', async () => {
  const d = dir('render-package');
  const put = (name, v) => { fs.mkdirSync(path.dirname(path.join(d, name)), { recursive: true }); fs.writeFileSync(path.join(d, name), typeof v === 'string' ? v : JSON.stringify(v)); };
  const ch = '00:00 A\n10:00 B\n20:00 C', srt = '1\n00:00:00,000 --> 00:00:01,000\na\n', sha = C.sha256('소리');
  const meta = { episodeWavSha256: sha, mp4Sha256: C.sha256('영상'), manifestSha256: C.sha256('{}') };
  const info = { title: 'ko', intro: 'i', en: { title: 'en', intro: 'i', chapters: ch } };
  const files = {
    'chapters.json': { sampleRate: 48000, totalSamples: 2400 * 48000, corners: [], verdict: { status: 'ok' }, episodeWavSha256: sha }, 'youtube_chapters.txt': ch, '발행정보.json': info,
    'fact_mismatch.json': { hasFactMismatch: false, episodeWavSha256: sha }, 'cue_sheet.json': { cues: [], publishBlockedReason: null, episodeWavSha256: sha }, 'episode_full.wav': '소리',
    'subtitles-ko.srt': srt, 'subtitles-en.srt': srt, 'subtitles-ko.meta.json': { episodeWavSha256: sha, koSrtSha256: C.sha256(srt) }, 'subtitles-en.meta.json': { episodeWavSha256: sha, enSrtSha256: C.sha256(srt) },
    'render_manifest.json': '{}', 'render/episode_16x9.mp4': '영상', 'render/episode_16x9.meta.json': meta,
  };
  files['render_manifest.meta.json'] = { audioWavSha256: sha, cueSheetSha256: C.sha256(JSON.stringify(files['cue_sheet.json'])) };
  for (const [k, v] of Object.entries(files)) put(k, v);
  assert.equal(await cli(['패키지', d]), 0);
  for (const over of [{ mp4Sha256: 'x' }, { episodeWavSha256: 'x' }, { manifestSha256: 'x' }]) {
    put('render/episode_16x9.meta.json', { ...meta, ...over });
    await assert.rejects(cli(['패키지', d]), /렌더 단계를 다시/);
  }
  put('render/episode_16x9.meta.json', meta);
  put('render/episode_16x9.mp4', '바뀐 영상');
  await assert.rejects(cli(['패키지', d]), /렌더한 뒤 바뀌었습니다/);
  put('render/episode_16x9.mp4', '영상');
  put('발행정보.json', { ...info, en: { ...info.en, chapters: '00:00 A\n10:01 B\n20:00 C' } });
  await assert.rejects(cli(['패키지', d]), /챕터 시각/);
  put('발행정보.json', { title: 'ko', intro: 'i' });
  await assert.rejects(cli(['패키지', d]), /영어\(en\)/);
});

test('RN5: 전체실행은 정해진 순서로 돌고, 보류(2)나 실패(1)면 바로 멈춰 그 코드를 낸다', async () => {
  const d = dir('run-all');
  const order = ['브리프', '노트북', '합본', '자막', '발행정보', '자료받기', '큐시트', '매니페스트', '렌더', '패키지'];
  const seen = [];
  let codes = {};
  const mocks = order.map((name) => mock.method(I.commands, name, async (o) => { seen.push({ name, o }); return codes[name] || 0; }));
  const names = () => seen.splice(0).map((s) => s.name);
  const run = (extra = [], logs = []) => I.main(['전체실행', d, ...extra], { log: (x) => logs.push(x), preflight: () => {} });
  try {
    await assert.rejects(run(), /--카드/);
    assert.equal(await run(['--카드', 'a.json', 'b.md', '--수집일', '2026-12-04', '--자동번역', '--인코더', 'x264', '--초안']), 0);
    assert.deepEqual(seen[0].o._, ['a.json', 'b.md']);
    assert.deepEqual([seen[0].o['--회차'], seen[0].o['--수집일']], [d, '2026-12-04']);
    assert.ok(seen.slice(1).every((s) => s.o._[0] === d && s.o['--자동번역'] && s.o['--인코더'] === 'x264'));
    assert.deepEqual(names(), order);
    C.writeJsonAtomic(path.join(d, 'brief.json'), { corners: [], held: [] });
    await assert.rejects(run(['--카드', 'a.json', '--렌더생략']), /--초안/);
    await assert.rejects(run(['--자동번역', '--영어자동']), /함께 쓸 수 없습니다/);
    assert.deepEqual(names(), [], '아무 단계도 돌리기 전에 멈춘다');
    assert.equal(await run(['--카드', 'a.json', '--렌더생략', '--초안']), 0);
    assert.deepEqual(names(), order.filter((n) => !['브리프', '렌더'].includes(n)), '브리프가 있으면 다시 쓰지 않는다');
    assert.equal(await run(['--카드', 'a.json', '--덮어쓰기']), 0);
    assert.equal(seen.find((s) => s.name === '발행정보').o['--덮어쓰기'], false);
    assert.deepEqual(names(), order);
    for (const [step, code] of [['합본', 2], ['노트북', 1], ['렌더', 2]]) {
      codes = { [step]: code };
      const logs = [];
      assert.equal(await run([], logs), code);
      assert.equal(names().at(-1), step);
      assert.match(logs.at(-1), new RegExp(`「${step}」에서 멈췄습니다\\(종료 코드 ${code}\\).*다시 돌리세요`));
    }
    codes = {};
    // 보류된 브리프는 카드를 다시 주기 전까지 넘어가지 않는다
    C.writeJsonAtomic(path.join(d, 'brief.json'), { corners: [], held: [{ index: 3 }] });
    assert.equal(await run(), 2);
    assert.deepEqual(names(), []);
    codes = { 브리프: 2 };
    assert.equal(await run(['--카드', 'a.json']), 2);
    assert.deepEqual(names(), ['브리프']);
    codes = {};
    // 예비 5부가 더해졌으면 브리프를 예비까지 다시 쓴다
    C.writeJsonAtomic(path.join(d, 'brief.json'), { corners: [], held: [] });
    C.writeJsonAtomic(path.join(d, 'episode_state.json'), { corners: [1, 2, 3, 4, 5].map((index) => ({ index })) });
    assert.equal(await run(), 2);
    assert.equal(await run(['--카드', 'a.json', '--예비추가']), 0);
    assert.equal(seen[0].o['--예비'], true);
    await assert.rejects(run(['--인코더', 'av1']), /인코더/);
    assert.throws(() => I.parseArgs(['--카드', '--초안']), /값이 필요/);
  } finally { mocks.forEach((m) => m.mock.restore()); }
});

// ── Notebook 화면 · 받기 · FFmpeg 격리 ────────────────────────────────
test('NB1: ego 스크립트는 없는 도우미를 쓰지 않고, 문법이 맞으며, 실물에서 확인한 요소와 클릭 방법을 쓴다', () => {
  const AsyncFunction = (async () => {}).constructor;
  const job = { space: 's', profile: 'Profile 7', sources: ['C:/a/01_x.txt'], prompt: 'p', format: '토론', length: '더 길게', notebookUrl: 'u', timeoutMs: 1000, downloadDir: 'd', saveAs: 'f' };
  const s = Object.fromEntries(['submit', 'check', 'download'].map((a) => [a, N.buildEgoScript(a, job)]));
  for (const script of Object.values(s)) {
    assert.doesNotMatch(script, /page\.locator|getByRole|getByText|waitForEvent|setInputFiles/);
    assert.doesNotThrow(() => new AsyncFunction(script));
    assert.match(script, /mouseMoved[\s\S]*mousePressed[\s\S]*mouseReleased/);
  }
  assert.match(s.submit, /https:\/\/notebook\.google\.com\//);
  for (const part of ['button[aria-label="새 노트북"], button[aria-label="노트북 만들기"]', 'button[aria-label="출처 추가"], button[aria-label="Add sources"]', 'waitForFileChooser', 'setFiles(J.sources)', 'section.source-panel', '[data-artifact-type="1"]', "HTMLTextAreaElement.prototype, 'value'", '^(?:지금 생성|Generate)$', "not: '나중에|later'", '이모티콘']) assert.ok(s.submit.includes(part), part);
  for (const part of ['studio-panel, section.studio-panel', 'button[aria-label="재생"], button[aria-label="Play"]', 'button[aria-label="더보기"], button[aria-label="More"]', '오류가 발생', 'offsetParent !== null']) assert.ok(s.check.includes(part), part);
  for (const part of ["'Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: J.downloadDir, eventsEnabled: true }", "pick: 'last'", '.mat-mdc-menu-item, [role="menuitem"]', '다운로드|download']) assert.ok(s.download.includes(part), part);
});

test('CB8: 받은 오디오는 격리 폴더의 새 파일 하나만 인정한다', () => {
  const d = dir('pick');
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(20000)]);
  const put = (n, body = mp3, at = Date.now()) => { const f = path.join(d, n); fs.writeFileSync(f, body); fs.utimesSync(f, at / 1000, at / 1000); return f; };
  const since = Date.now() - 1000;
  const pick = (o = {}) => N.pickDownloadedAudio(d, { sinceMs: since, ...o });
  assert.deepEqual(N.pickDownloadedAudio(path.join(d, '없는폴더')), { status: 'pending' });
  put('old.mp3', mp3, since - 60000);
  put('small.mp3', mp3.subarray(0, 500));
  assert.deepEqual(pick(), { status: 'pending' }, '옛 파일과 너무 작은 파일은 보지 않는다');
  const a = put('a.mp3');
  for (const name of ['b.crdownload', 'c.tmp']) { const part = put(name); assert.deepEqual(pick(), { status: 'pending' }); fs.rmSync(part); }
  assert.deepEqual(pick(), { status: 'ok', file: a, format: 'mp3', size: mp3.length });
  const b = put('b.mp3');
  assert.deepEqual(pick(), { status: 'ambiguous', files: [a, b] });
  assert.equal(pick({ exclude: new Set(['b.mp3']) }).file, a);
  fs.rmSync(a); fs.rmSync(b);
  const html = put('login.mp3', '<html>'.padEnd(20000, 'x'));
  const bad = pick();
  assert.equal(bad.status, 'invalid_header');
  assert.match(path.basename(bad.file), /^_섞임_/);
  assert.deepEqual([fs.existsSync(html), fs.existsSync(bad.file), pick().status], [false, true, 'pending']);
});

test('CB8: 받기는 코너 전용 폴더에서 확인한 뒤 옮기고, 섞인 파일은 남긴 채 실패한다', async () => {
  const d = dir('runner-dl');
  const runner = (files) => N.createEgoRunner({ baseDir: d, executor: async (script) => {
    const job = JSON.parse(/globalThis\.JOB = (.*);/.exec(script)[1]);
    const startedAt = Date.now();
    for (const [n, body] of files) { fs.writeFileSync(path.join(job.downloadDir, n), body); fs.utimesSync(path.join(job.downloadDir, n), 1e9, 1e9); } // CB4: 크롬은 서버의 옛 시각을 파일에 적기도 한다
    return { out: JSON.stringify({ result: { startedAt } }) };
  } });
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(20000)]);
  const r = await runner([['x.mp3', mp3]]).download({ corner: { notebookUrl: 'u' }, saveAs: 'raw/c1' });
  assert.deepEqual([r.rawPath, r.format, fs.statSync(r.rawPath).size], [path.join(d, 'raw', 'c1'), 'mp3', mp3.length]);
  assert.deepEqual(fs.readdirSync(path.join(d, 'raw')), ['c1'], '빈 받기 폴더는 치운다');
  await assert.rejects(runner([['a.mp3', mp3], ['b.mp3', mp3]]).download({ corner: {}, saveAs: 'raw/c2' }), /2개/);
  const left = fs.readdirSync(path.join(d, 'raw')).filter((x) => x.startsWith('받기_c2_'));
  assert.equal(left.length, 1);
  assert.deepEqual(fs.readdirSync(path.join(d, 'raw', left[0])).sort(), ['a.mp3', 'b.mp3'], 'GA6: 섞인 파일을 남긴다');
  await assert.rejects(runner([['a.mp3', 'x'.repeat(20000)]]).download({ corner: {}, saveAs: 'raw/c3' }), /오디오가 아닙니다/);
  assert.equal(fs.existsSync(path.join(d, 'raw', 'c3')), false);
});

test('CB10: runFfmpeg · runFfprobe는 -protocol_whitelist file,pipe가 없는 입력이면 실행하지 않는다', () => {
  let runs = 0;
  const spawnImpl = () => { runs += 1; return { status: 0, stdout: '' }; };
  for (const args of [['-i', 'a.wav', 'b.wav'], ['-protocol_whitelist', 'file,pipe,https', '-i', 'a.wav', 'b.wav'], C.inputArgs('https://evil/x.m3u8')]) assert.throws(() => C.runFfmpeg(args, { spawnImpl }));
  for (const args of [['-v', 'error', 'a.mp4'], ['-show_format', 'a.mp4'], ['a.mp4', '-protocol_whitelist', 'file,pipe'], ['-protocol_whitelist', 'file,pipe,http', 'a.mp4'], ['-protocol_whitelist', 'file,pipe', '-v', 'error', 'https://evil/x.m3u8'], ['-i', 'a.mp4'], ['-v', 'error'], ['-모르는깃발', 'a.mp4']]) assert.throws(() => C.runFfprobe(args, { spawnImpl }), undefined, args.join(' '));
  assert.equal(runs, 0);
  C.runFfmpeg([...C.inputArgs('a.wav'), 'b.wav'], { spawnImpl });
  C.runFfprobe(['-protocol_whitelist', 'file,pipe', '-v', 'error', '-of', 'csv=p=0', 'C:\\a\\x.mp4'], { spawnImpl });
  C.runFfprobe(C.inputArgs('a.wav'), { spawnImpl });
  assert.equal(runs, 3);
  for (const f of ['합본.mjs', '자료큐시트.mjs']) assert.doesNotMatch(fs.readFileSync(path.join(REPO, 'tools', '라디오제작', 'lib', f), 'utf8'), /child_process|spawnSync/, f);
});

// ── 2026-12-04 설계 검토 · 파일럿 회귀 ────────────────────────────────
test('TR8: 두 줄을 합쳐 돌려줘도 묶음을 반으로 쪼개 끝까지 옮기고, 끝내 안 되는 한 줄에서만 멈춘다', async () => {
  const texts = Array.from({ length: 15 }, (_, i) => '가'.repeat(i + 1));
  const cues = texts.map((text) => ({ text }));
  const sizes = [];
  // 한 줄(texts[10])이 낀 묶음은 늘 한 줄을 빠뜨린다 — 혼자 물으면 된다
  const merge = (allow1) => async (p, o) => {
    const lines = Object.values(JSON.parse(p).items);
    sizes.push(lines.length);
    assert.match(o.시스템, /"translations": \{"0"/);
    const out = lines.map((l) => `E${l.length}`);
    if (lines.includes(texts[10]) && (lines.length > 1 || !allow1)) out.pop();
    return { 답: JSON.stringify({ translations: Object.fromEntries(out.map((x, i) => [i, x])) }), 비용usd: 0.001 };
  };
  const r = await T.translateCuesWithHf(cues, { askImpl: merge(true) });
  assert.deepEqual(texts.map((t) => r.table[t]), texts.map((t) => `E${t.length}`));
  assert.deepEqual(sizes, [15, 15, 8, 7, 7, 4, 4, 2, 2, 2, 1, 1, 3]);
  assert.ok(sizes.length < 15 && Math.abs(r.totalCostUsd - sizes.length * 0.001) < 1e-9);
  const saved = {};
  await assert.rejects(T.translateCuesWithHf(cues, { askImpl: merge(false), onBatch: (t) => Object.assign(saved, t) }), (e) => /11~11번째 줄 실패/.test(e.message) && Object.keys(e.partialTable).length === 10);
  assert.equal(Object.keys(saved).length, 10);
  // 쪼개던 중 한도 · 망 오류는 더 부르지 않고 바로 멈춘다
  for (const name of ['추론한도초과', '추론멈춤', '추론오류']) {
    let n = 0;
    const askImpl = async () => { n += 1; if (n === 3) throw Object.assign(new Error('망 오류'), { name }); return { 답: '{"translations":{}}' }; };
    await assert.rejects(T.translateCuesWithHf(cues, { askImpl }), (e) => e.name === name);
    assert.equal(n, 3);
  }
});

test('TR9: 한글이 남은 번역은 받지 않고, 재사용할 줄에 한글이 남았으면 다시 옮긴다', async () => {
  const cues = ['안녕', '반가워요', '시작합니다'].map((text) => ({ text }));
  const { ask, calls } = askLines((lines) => lines.map((l) => ({ 반가워요: 'Nice', 시작합니다: 'Start' })[l]));
  const r = await T.translateCuesWithHf(cues, { existing: { 안녕: 'Hello', 반가워요: 'Nice 반가', 시작합니다: ' ' }, askImpl: ask });
  assert.deepEqual([calls[0].lines, r.table, r.reusedCount], [['반가워요', '시작합니다'], { 안녕: 'Hello', 반가워요: 'Nice', 시작합니다: 'Start' }, 1]);
  await assert.rejects(T.translateCuesWithHf([{ text: '안녕' }], { askImpl: askLines(() => ['Hello 안녕']).ask }), /한글이 남아/);
  const pub = { title: 'T', intro: 'I', chapters: '00:00 브리핑' };
  await assert.rejects(T.translatePublishInfoWithHf({ title: '제목', intro: '소개', chaptersText: '00:00 브리핑', askImpl: async () => ({ 답: JSON.stringify(pub) }) }), /한글이 남아/);
  // CLI: 번역할줄.json에 남은 깨진 줄도 새 번역으로 바뀐다
  const ep = subsEpisode('tr-hangul', ['안녕', '반가워요']);
  C.writeJsonAtomic(ep.todo, { 안녕: 'Hello', 반가워요: 'Nice 반가' });
  assert.equal(await cli(['자막', ep.d, '--자동번역'], { ...ep.deps, askImpl: askLines((lines) => lines.map(() => 'Nice')).ask }), 0);
  assert.deepEqual(C.readJson(ep.todo), { 안녕: 'Hello', 반가워요: 'Nice' });
  assert.doesNotMatch(fs.readFileSync(ep.at('subtitles-en.srt'), 'utf8'), /[가-힣]/);
  await assert.rejects(cli(['자막', ep.d, '--자동번역', '--영어자동'], ep.deps), /--자동번역과 --영어자동은 함께 쓸 수 없습니다/);
});

test('TR10: 천 · 백이 섞인 큰 수를 끝까지 더해 견준다', async () => {
  for (const [norm, want] of [['2만5000명', 25000], ['2만 5천', 25000], ['3천5백만', 35000000], ['1조2000억원', 1.2e12], ['1억2천만', 1.2e8], ['1만2천5백', 12500], ['5000명', null]]) assert.equal(T.koLargeValue(norm), want, norm);
  const run = (ko, en) => T.translateCuesWithHf([{ text: ko }], { askImpl: askLines(() => [en]).ask });
  for (const ko of ['참가자는 2만 5천 명입니다', '참가자가 2만5천여 명', '규모는 2만 5천 정도']) {
    await run(ko, 'There are 25,000 participants.');
    await assert.rejects(run(ko, 'There are 20,000 participants.'), /숫자/, ko);
  }
});

test('RN6: 렌더가 실패하면 옛 영상은 그대로 두고 임시 파일만 지우며, 성공해야 바꿔 넣는다', () => {
  const d = dir('render-atomic'), bin = fakeBin(), manifestPath = path.join(d, 'm.json'), outputPath = path.join(d, 'o.mp4');
  fs.writeFileSync(path.join(d, 'a.wav'), '소리');
  fs.writeFileSync(manifestPath, '{"audioWavPath":"a.wav"}');
  fs.writeFileSync(outputPath, '옛 영상');
  for (const over of [{ result: { status: 2 } }, { result: { error: new Error('ETIMEDOUT') } }, { result: { stdout: '{"ok":false}' } }, { empty: true }]) {
    assert.throws(() => R.renderManifest({ manifestPath, outputPath, bin, spawnImpl: fakeRender(over).spawnImpl }));
    assert.deepEqual([fs.readFileSync(outputPath, 'utf8'), fs.existsSync(tmpOut(outputPath))], ['옛 영상', false]);
  }
  const r = R.renderManifest({ manifestPath, outputPath, bin, spawnImpl: fakeRender().spawnImpl });
  assert.deepEqual([r.outputPath, r.mp4Sha256 === C.sha256File(outputPath), fs.existsSync(tmpOut(outputPath))], [outputPath, true, false]);
});

test('RN7: 지문이 모두 같은 본편은 건너뛰고, 하나라도 다르거나 --덮어쓰기면 다시 렌더하며, 실패하면 옛 영상과 meta가 남는다', () => {
  const e = renderEp('render-skip', ['hl_1']), bin = fakeBin();
  const metaFile = e.at('render', 'episode_16x9.meta.json'), mp4 = e.at('render', 'episode_16x9.mp4');
  const run = (over = {}, fake = fakeRender()) => { const r = R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: fake.spawnImpl, ...over }); return { r, n: fake.calls.length }; };
  assert.deepEqual([run().n, fs.existsSync(metaFile)], [2, true]);
  const meta = C.readJson(metaFile);
  const again = run();
  assert.deepEqual([again.n, again.r.main.skipped, again.r.main.bytes, again.r.main.result.frames], [0, true, fs.statSync(mp4).size, 10], '같은 지문이면 쇼츠도 건너뛴다');
  assert.equal(again.r.shorts[0].skipped, true);
  assert.deepEqual(C.readJson(metaFile), meta);
  assert.deepEqual([run({ overwrite: true }).n, run({ includeShorts: false }).n], [2, 0]);
  for (const key of ['episodeWavSha256', 'manifestSha256', 'mp4Sha256']) {
    C.writeJsonAtomic(metaFile, { ...meta, [key]: 'x' });
    assert.equal(run({ includeShorts: false }).n, 1, key);
  }
  fs.writeFileSync(metaFile, '{깨짐');
  assert.equal(run({ includeShorts: false }).n, 1);
  fs.writeFileSync(mp4, '바뀜');
  assert.equal(run({ includeShorts: false }).n, 1);
  // 실행 파일이 없거나 렌더하다 실패하면 옛 영상과 meta가 그대로라 다시 쓸 수 있다
  const kept = () => [fs.readFileSync(metaFile, 'utf8'), fs.readFileSync(mp4, 'utf8')];
  const before = kept();
  assert.throws(() => run({ overwrite: true, bin: `${bin}없음` }), /없습니다/);
  assert.throws(() => run({ overwrite: true, includeShorts: false }, { calls: [], spawnImpl: (_, args) => { assert.deepEqual(kept(), before); fs.writeFileSync(args[args.indexOf('--out') + 1], '반쯤 쓴 영상'); return { status: 3, stdout: '', stderr: '' }; } }), /종료 3/);
  assert.deepEqual([kept(), run({ includeShorts: false }).r.main.skipped], [before, true]);
});

const packageEp = (name) => {
  const d = dir(name);
  const put = (f, v) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), typeof v === 'string' ? v : JSON.stringify(v)); };
  const ch = '00:00 A\n10:00 B\n20:00 C', srt = '1\n00:00:00,000 --> 00:00:01,000\na\n', sha = C.sha256('소리');
  const files = {
    'chapters.json': { sampleRate: 48000, totalSamples: 2400 * 48000, corners: [], verdict: { status: 'ok' }, episodeWavSha256: sha }, 'youtube_chapters.txt': ch, '발행정보.json': { title: 'ko', intro: 'i', en: { title: 'en', intro: 'i', chapters: ch } },
    'fact_mismatch.json': { hasFactMismatch: false, episodeWavSha256: sha }, 'cue_sheet.json': { cues: [], publishBlockedReason: null, episodeWavSha256: sha }, 'episode_full.wav': '소리',
    'subtitles-ko.srt': srt, 'subtitles-en.srt': srt, 'subtitles-ko.meta.json': { episodeWavSha256: sha, koSrtSha256: C.sha256(srt) }, 'subtitles-en.meta.json': { episodeWavSha256: sha, enSrtSha256: C.sha256(srt) },
    'render_manifest.json': '{}', 'render/episode_16x9.mp4': '영상',
    'render/episode_16x9.meta.json': { episodeWavSha256: sha, mp4Sha256: C.sha256('영상'), manifestSha256: C.sha256('{}') },
  };
  files['render_manifest.meta.json'] = { audioWavSha256: sha, cueSheetSha256: C.sha256(JSON.stringify(files['cue_sheet.json'])) };
  for (const [k, v] of Object.entries(files)) put(k, v);
  return { d, put, files, rm: (f) => fs.rmSync(path.join(d, f)) };
};

test('RN8: 기본 렌더는 meta가 있고 세 지문이 다 있어야 묶고, 다른 파일을 --영상으로 주면 meta를 보지 않는다', async () => {
  const p = packageEp('package-meta'), metaName = 'render/episode_16x9.meta.json', meta = p.files[metaName];
  assert.equal(await cli(['패키지', p.d]), 0);
  for (const key of Object.keys(meta)) {
    const { [key]: _, ...rest } = meta;
    p.put(metaName, rest);
    await assert.rejects(cli(['패키지', p.d]), /렌더 단계를 다시/, key);
  }
  p.put(metaName, meta);
  // CA2: 점검에 걸린 자동 번역은 초안으로만 묶는다
  const enMeta = p.files['subtitles-en.meta.json'], draftReasons = () => C.readJson(path.join(p.d, '발행', '01-synkbrief-youtube', '원고.json')).draftReasons;
  for (const qa of [{ verdict: 'review_needed', enSrtSha256: enMeta.enSrtSha256 }, { verdict: 'ok', enSrtSha256: '옛 자막' }, null]) {
    p.put('subtitles-en.meta.json', { ...enMeta, translationSource: 'hf_auto' });
    if (qa) p.put('subtitles-en.qa.json', qa); else p.rm('subtitles-en.qa.json');
    await assert.rejects(cli(['패키지', p.d]), (e) => e.code === 'PUBLISH_BLOCKED' && /en_subtitle_qa_review_needed.*--번역파일/.test(e.message));
    assert.equal(await cli(['패키지', p.d, '--초안']), 0);
    assert.deepEqual(draftReasons(), ['en_subtitle_qa_review_needed']);
  }
  p.put('subtitles-en.qa.json', { verdict: 'ok', enSrtSha256: enMeta.enSrtSha256 });
  assert.equal(await cli(['패키지', p.d]), 0, '점검을 통과한 자동 번역');
  p.put('subtitles-en.qa.json', { verdict: 'review_needed' });
  p.put('subtitles-en.meta.json', { ...enMeta, translationSource: 'manual' });
  assert.equal(await cli(['패키지', p.d]), 0, '사람이 확인한 번역');
  p.rm('subtitles-en.qa.json');
  p.put('subtitles-en.meta.json', enMeta);
  p.rm('render_manifest.json');
  await assert.rejects(cli(['패키지', p.d]), /렌더 단계를 다시/, '명세가 사라져도 통과시키지 않는다');
  p.put('render_manifest.json', '{}');
  p.rm(metaName);
  const probe = { probeDuration: () => 2400 };
  for (const extra of [[], ['--초안'], ['--영상', path.join(p.d, 'render', 'episode_16x9.mp4')]]) await assert.rejects(cli(['패키지', p.d, ...extra], probe), /episode_16x9\.meta\.json이 없어/);
  p.put('직접.mp4', '직접 만든 영상');
  assert.equal(await cli(['패키지', p.d, '--영상', path.join(p.d, '직접.mp4')], probe), 0);
});

test('RN9: 전체실행은 렌더 전에 영어 자막 · 발행 문구 · 발행 차단을 먼저 보고 멈춘다', async () => {
  const p = packageEp('preflight');
  const seen = [];
  const mocks = ['노트북', '합본', '자막', '발행정보', '자료받기', '큐시트', '매니페스트', '렌더', '패키지'].map((name) => mock.method(I.commands, name, async () => { seen.push(name); return 0; }));
  p.put('brief.json', { corners: [], held: [] });
  p.put('chapters.json', { ...p.files['chapters.json'], briefSha256: C.sha256File(path.join(p.d, 'brief.json')) });
  const run = (...extra) => { seen.length = 0; return cli(['전체실행', p.d, ...extra]); };
  try {
    p.rm('render/episode_16x9.mp4');
    assert.equal(await run(), 0, '영상은 아직 없어도 된다');
    assert.deepEqual(seen.slice(-2), ['렌더', '패키지']);
    for (const [name, bad, re] of [['subtitles-en.srt', null, /영어 자막/], ['subtitles-en.meta.json', null, /subtitles-en/], ['subtitles-en.srt', '바뀜', /바뀌었습니다/], ['발행정보.json', { title: 'ko', intro: 'i' }, /영어\(en\)/]]) {
      if (bad === null) p.rm(name); else p.put(name, bad);
      for (const extra of [[], ['--초안']]) {
        await assert.rejects(run(...extra), re, name);
        assert.equal(seen.at(-1), '매니페스트', '렌더를 시작하지 않는다');
      }
      p.put(name, p.files[name]);
    }
    p.put('subtitles-en.qa.json', { verdict: 'review_needed' });
    await assert.rejects(run(), (e) => e.code === 'PUBLISH_BLOCKED' && /en_subtitle_qa_review_needed/.test(e.message));
    assert.equal(seen.includes('렌더'), false);
    p.rm('subtitles-en.qa.json');
    p.put('fact_mismatch.json', { ...p.files['fact_mismatch.json'], hasFactMismatch: true });
    await assert.rejects(run(), (e) => e.code === 'PUBLISH_BLOCKED' && /--초안/.test(e.message));
    assert.equal(seen.includes('렌더'), false);
    assert.equal(await run('--초안'), 0);
    assert.equal(fs.existsSync(path.join(p.d, 'assemble.lock')), false);
    // --렌더생략은 초안이거나 이미 만든 영상이 있어야 한다
    await assert.rejects(run('--렌더생략'), /--초안/);
    assert.deepEqual(seen, []);
    assert.equal(await run('--렌더생략', '--초안'), 0);
    assert.equal(await run('--렌더생략', '--영상', 'x.mp4'), 0);
    p.put('render/episode_16x9.mp4', '영상');
    assert.equal(await run('--렌더생략'), 0);
    // CA3: 렌더를 생략해도 실제 패키지가 발행 차단과 없는 영상을 막는다
    mocks.at(-1).mock.restore();
    await assert.rejects(run('--렌더생략'), (e) => e.code === 'PUBLISH_BLOCKED');
    p.put('fact_mismatch.json', p.files['fact_mismatch.json']);
    await assert.rejects(run('--렌더생략', '--영상', path.join(p.d, '없는.mp4')), /영상 파일 없음/);
    assert.equal(await run('--렌더생략'), 0);
    // GB5 · GA1: 한국어만 든 발행정보로 막힌 회차도 전체실행 --자동번역으로 다시 이어 간다
    mocks[3].mock.restore();
    const { en, ...koInfo } = p.files['발행정보.json'];
    p.put('발행정보.json', koInfo);
    await assert.rejects(run(), /영어\(en\)/);
    assert.equal(await cli(['전체실행', p.d, '--자동번역', '--덮어쓰기'], { askImpl: async () => ({ 답: JSON.stringify(en) }) }), 0);
    assert.deepEqual(C.readJson(path.join(p.d, '발행정보.json')), { ...koInfo, en });
  } finally { mocks.forEach((m) => m.mock.restore()); }
});

/** ego 스크립트를 가짜 page로 실제로 돌린다. */
const runEgo = async (action, page, job = {}) => {
  const AsyncFunction = (async () => {}).constructor;
  const out = [];
  await new AsyncFunction('taskSpace', 'listTaskSpaces', 'console', 'setTimeout', N.buildEgoScript(action, { space: 's', profile: 'Profile 7', notebookUrl: 'u', sources: [], timeoutMs: 1000, ...job }))(async () => ({ newPage: async () => page }), async () => [], { log: (x) => out.push(x) }, (fn) => setImmediate(fn));
  return out.join('\n');
};
test('NB2: 어떤 실패로 끝나도 탭을 닫고, 받기 폴더 설정을 되돌린 뒤 닫는다', async () => {
  for (const action of ['submit', 'check', 'download']) {
    for (const closeFails of [false, true]) {
      const did = [];
      const page = { goto: async () => { throw new Error('접속 실패'); }, close: async () => { did.push('close'); if (closeFails) throw new Error('닫기 실패'); }, cdp: async () => { did.push('cdp'); } };
      const out = await runEgo(action, page);
      assert.throws(() => N.parseEgoResult(out), /접속 실패/, action);
      assert.deepEqual(did, ['close'], '받기 설정을 바꾸기 전이면 되돌릴 것도 없다');
    }
  }
  // 받기: 성공 · 누르다 실패 · 되돌리기 실패
  const d = dir('nb2-dl');
  for (const mode of ['ok', 'clickFail', 'resetFail']) {
    const did = [];
    const page = {
      goto: async () => {}, evaluate: async () => ({ x: 1, y: 1, name: 'x' }), close: async () => { did.push('close'); },
      cdp: async (m, a) => {
        if (m === 'Browser.setDownloadBehavior') { did.push(a); if (a.behavior === 'default' && mode === 'resetFail') throw new Error('되돌리기 실패'); return; }
        if (mode === 'clickFail') throw new Error('누르기 실패');
        fs.writeFileSync(path.join(d, 'a.mp3'), 'ID3');
      },
    };
    const out = await runEgo('download', page, { downloadDir: d, timeoutMs: 60000 });
    if (mode === 'clickFail') assert.throws(() => N.parseEgoResult(out), /누르기 실패/); else {
      const r = N.parseEgoResult(out);
      assert.ok(r.startedAt);
      assert.match(r.cleanupWarning ?? '없음', mode === 'resetFail' ? /되돌리기 실패/ : /^없음$/);
    }
    assert.deepEqual(did, [{ behavior: 'allow', downloadPath: d, eventsEnabled: true }, { behavior: 'default' }, 'close'], mode);
  }
  // GA3: 되돌리지 못한 것은 받기 결과까지 이어진다 · GB7: 안쪽 대기 합은 바깥 제한보다 1분 넘게 짧다
  let limit;
  const runner = N.createEgoRunner({ baseDir: d, executor: async (script, o) => {
    limit = o.timeoutMs;
    fs.writeFileSync(path.join(JSON.parse(/globalThis\.JOB = (.*);/.exec(script)[1]).downloadDir, 'x.mp3'), Buffer.concat([Buffer.from('ID3'), Buffer.alloc(20000)]));
    return { out: '{"result":{"startedAt":1}}\n{"progress":{"cleanupWarning":"되돌리기 실패"}}' };
  } });
  assert.equal((await runner.download({ corner: {}, saveAs: 'raw/w' })).cleanupWarning, '되돌리기 실패');
  assert.ok(limit >= 300000 && limit - Object.values(N.DOWNLOAD_WAIT_MS).reduce((a, b) => a + b) >= 60000);
  const script = N.buildEgoScript('download', {});
  for (const key of ['play', 'more', 'menu']) assert.ok(script.includes(`', ${N.DOWNLOAD_WAIT_MS[key]});`), key);
});

test('NB3: 제출이 중간에 실패해도 노트북 주소를 남기고, 「지금 생성」을 눌렀으면 새로 만들지 않고 그 노트북을 확인한다', async () => {
  assert.deepEqual(N.parseEgoProgress('잡음 {"progress":{"notebookUrl":"u1"}}\n{"progress":{깨짐\n{"progress":{"notebookUrl":"u1","generateClicked":true}}'), { notebookUrl: 'u1', generateClicked: true });
  assert.deepEqual(N.parseEgoProgress(''), {});
  const script = N.buildEgoScript('submit', { sources: [] });
  const order = ['const NOTEBOOK', 'log({ progress: { notebookUrl: await page.url() } })', '2) 소스 올리기', 'generateClicked: true', 'cdpClick(go)'].map((x) => script.indexOf(x));
  assert.ok(order.every((x, i) => x > (order[i - 1] ?? 0)), order.join());
  const url = 'https://notebook.google.com/notebook/0123456789abcdef01234567';
  const out = (clicked) => `{"progress":{"notebookUrl":"${url}"${clicked ? ',"generateClicked":true' : ''}}}\n`;
  const make = (clicked, result) => N.createEgoRunner({ executor: async () => ({ out: out(clicked) + result }) });
  for (const result of ['{"result":{"error":"창이 닫히지 않음"}}', '']) {
    await assert.rejects(make(true, result).submit({ corner: {}, sources: [], prompt: '' }), (e) => e.notebookUrl === url && e.generateClicked === true);
  }
  await assert.rejects(N.createEgoRunner({ executor: async () => ({ out: '' }) }).submit({ corner: {}, sources: [], prompt: '' }), (e) => !('notebookUrl' in e));
  const start = async (name, clicked, over = {}) => {
    const e = oneCorner(name), logs = [];
    let submits = 0;
    const waits = [];
    const runner = okRunner({ async submit(a) { submits += 1; return submits === 1 ? make(clicked, '{"result":{"error":"실패"}}').submit(a) : { notebookUrl: 'new' }; }, async waitReady({ corner }) { waits.push(corner.notebookUrl); return { ready: true }; }, ...over(waits) });
    const r = await N.runEpisodeCorners({ episodeDir: e.d, minCornerSec: 0, lockPath: e.lockPath, normalize: copyNormalize, runner, log: (x) => logs.push(x) });
    return { r, e, waits, logs, submits };
  };
  const none = () => ({});
  const clicked = await start('nb3-clicked', true, none);
  assert.deepEqual([clicked.r.status, clicked.submits, clicked.waits], ['ok', 1, [url]]);
  assert.deepEqual([clicked.e.state().notebookUrl, 'generateClicked' in clicked.e.state()], [url, false]);
  assert.ok(clicked.logs.some((x) => x.failed === 'submit' && x.notebookUrl === url));
  const draft = await start('nb3-draft', false, none);
  assert.deepEqual([draft.r.status, draft.submits, draft.waits], ['ok', 2, ['new']], '생성 전에 멈춘 노트북은 기다리지 않는다');
  assert.ok(draft.logs.some((x) => x.notebookUrl === url));
  // 눌렀지만 생성되지 않았으면 한 번 기다린 뒤 버리고 새로 만든다
  const dead = await start('nb3-dead', true, (waits) => ({ async waitReady({ corner }) { waits.push(corner.notebookUrl); return { ready: corner.notebookUrl === 'new' }; } }));
  assert.deepEqual([dead.r.status, dead.submits, dead.waits], ['ok', 2, [url, 'new']]);
  // 멈춘 채 저장된 상태에는 주소가 남는다
  const kept = oneCorner('nb3-kept');
  const failing = okRunner({ async submit() { throw Object.assign(new Error('x'), { notebookUrl: url, generateClicked: false }); } });
  assert.equal((await N.runEpisodeCorners({ episodeDir: kept.d, lockPath: kept.lockPath, normalize: copyNormalize, runner: failing })).status, 'failed');
  assert.deepEqual([kept.state().draftNotebookUrl, kept.state().notebookUrl], [url, undefined]);
  assert.equal(N.decideCornerAction({ state: 'failed', retries: 1, failedAt: 'submit', notebookUrl: '옛 주소' }), 'generate');
});

test('NB4: 계정 확인은 운영 실행의 Profile 7에서 기본으로 켜지고, 환경 변수가 먼저다', async () => {
  const saved = [process.env.SYNK_RADIO_NOTEBOOK_EMAIL, process.env.NODE_TEST_CONTEXT];
  const email = async (over) => { let job; await N.createEgoRunner({ executor: async (s) => { job = JSON.parse(/globalThis\.JOB = (.*);/.exec(s)[1]); return { out: '{"result":{}}' }; }, ...over }).submit({ corner: {}, sources: [], prompt: '' }); return job.expectedEmail ?? null; };
  try {
    delete process.env.SYNK_RADIO_NOTEBOOK_EMAIL;
    process.env.NODE_TEST_CONTEXT = 'child';
    assert.equal(await email(), null);
    delete process.env.NODE_TEST_CONTEXT;
    assert.deepEqual([await email(), await email({ profile: 'Profile 2' }), await email({ expectedEmail: null })], [N.notebookEmail('Profile 7'), null, null]);
    const accountsFile = path.join(dir('nb4'), 'a.json'), from = (loginAlias) => { C.writeJsonAtomic(accountsFile, { accounts: { 'synkbrief-youtube': { loginAlias } } }); return N.notebookEmail('Profile 7', { env: {}, accountsFile }); };
    assert.deepEqual([from('radio'), from('a@b.example')], ['radio' + '@' + 'gmail.com', 'a@b.example']);
    for (const alias of ['', undefined]) assert.throws(() => from(alias), /SYNK_RADIO_NOTEBOOK_EMAIL/, '확인할 계정이 없으면 멈춘다');
    assert.doesNotMatch(fs.readFileSync(path.join(REPO, 'tools', '라디오제작', 'lib', '노트북.mjs'), 'utf8'), /[\w.]+@gmail\.com'/);
    process.env.SYNK_RADIO_NOTEBOOK_EMAIL = 'radio@example.com';
    assert.equal(await email(), 'radio@example.com');
  } finally { ['SYNK_RADIO_NOTEBOOK_EMAIL', 'NODE_TEST_CONTEXT'].forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; }); }
});

test('GC4 · GC5 · CC1 · CC2 · CC4: 수량 · 날짜 · 금액 · 통화의 값을 견주고, 영어 낱말로 쓴 수도 값으로 읽는다', async () => {
  const L = await loadHf();
  const found = (ko, en) => L.evaluateEnglishSubtitles([ko], [en]).issues.map((x) => x.type).join();
  for (const [ko, en] of [['25개 기업이 신청했습니다', '75 companies applied'], ['25개 기업', 'a lot of companies'], ['25개', '25K'], ['25명', 'one hundred twenty-five people'], ['3개 기업', '5 companies'],
    ['2026년 12월 4일', 'February 1, 2026'], ['12월 4일', 'December 5'], ['12월 4일', 'December 14, 4 people'],
    ['한 회사에 300억원을 지원합니다', 'One company will receive 3 billion won'], ['한 곳에만 300억 원을 투자했습니다', 'They invested 3 billion won in just one place.'], ['3억 5천만', '300 million'],
    ['300억 원', '30 billion dollars'], ['300억 원', '$30 billion'], ['30억 달러', '3 billion won']]) assert.equal(found(ko, en), 'number_missing', `${ko} → ${en}`);
  for (const [ko, en] of [['25개 기업', 'twenty-five companies'], ['105명', 'one hundred and five people'], ['1500명', 'fifteen hundred people'], ['12개', 'a dozen'], ['30년', 'three decades'], ['3.5배', 'three and a half times'], ['2배', 'doubled'],
    ['2026년 12월 4일', 'December 4, 2026'], ['12월 4일', 'the 4th of December'], ['12월 21일', 'Dec. twenty-first'], ['2026.12.4', '12/4/2026'], ['14시 30분', '2:30 p.m.'],
    ['2026년에 100만 명이 썼습니다', 'In 2026, a million people used it.'], ['3억 5천만 원', '350 million won'], ['5억 원', 'half a billion won'], ['20만', 'two hundred thousand'], ['1조 2000억 원', '1 trillion 200 billion won'],
    ['10억에서 20억 원', 'one to two billion won'], ['300억 달러', '$30 billion'], ['상금 100만 달러', 'They won $1 million'], ['제24조', 'Article 24'], ['70B 모델 8개', 'eight 70B models']]) assert.equal(found(ko, en), '', `${ko} → ${en}`);
  assert.equal(L.koLargeValue('3억 5천만'), 3.5e8);
  const run = (en) => T.translateCuesWithHf([{ text: '한 회사에 300억원을 지원합니다' }], { askImpl: askLines(() => [en]).ask });
  for (const bad of ['One company will receive 3 billion won', 'One company will receive 30 billion dollars']) await assert.rejects(run(bad), /숫자/, bad);
  await run('One company will receive thirty billion won');
});

test('GB6: 「지금 생성」을 누른 사실과 주소는 작업이 끝나기 전에 저장돼, 그때 죽어도 다시 만들지 않는다', async () => {
  const url = 'https://notebook.google.com/notebook/0123456789abcdef01234567';
  const { EventEmitter } = require('node:events');
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: Object.assign(new EventEmitter(), { end() {} }), exitCode: null, kill() {} });
  const e = oneCorner('gb6-progress');
  const snaps = [];
  const executor = (script, o) => {
    const p = N.spawnEgo(script, { ...o, spawnImpl: () => child });
    const say = (text) => { child.stdout.emit('data', Buffer.from(text)); snaps.push(e.state()); };
    say(`{"progress":{"notebookUrl":"${url}"}}\n`);
    say('{"progress":{"notebookUrl":"');
    say(`${url}","generateClicked":true}}\n`);
    child.emit('close', 1); // 결과 줄 없이 죽는다
    return p;
  };
  const ego = N.createEgoRunner({ executor, expectedEmail: null });
  const waits = [];
  let submits = 0;
  const runner = okRunner({ async submit(a) { submits += 1; return ego.submit(a); }, async waitReady({ corner }) { waits.push(corner.notebookUrl); return { ready: true }; } });
  const r = await N.runEpisodeCorners({ episodeDir: e.d, minCornerSec: 0, lockPath: e.lockPath, normalize: copyNormalize, runner });
  assert.deepEqual(snaps.map((s) => [s.state, s.draftNotebookUrl, s.notebookUrl, s.generateClicked]), [['pending', url, undefined, undefined], ['pending', url, undefined, undefined], ['submitted', url, url, true]]);
  assert.equal(N.decideCornerAction(snaps[2]), 'check_submitted', '이 상태로 다시 시작하면 그 노트북을 확인한다');
  assert.deepEqual([r.status, submits, waits], ['ok', 1, [url]]);
});

test('CB3: 고른 값이 화면에서 확인되지 않으면 생성 전에 멈추고, 상태가 적히지 않은 단추는 눌러서 고른다', async () => {
  const submit = async (verify) => {
    const clicked = [];
    let last = null;
    const page = {
      goto: async () => {}, close: async () => {}, url: async () => 'https://notebook.google.com/notebook/0123456789abcdef01234567', waitForFileChooser: async () => ({ setFiles: async () => {} }),
      cdp: async (m, a) => { if (a.type === 'mousePressed') clicked.push(last); },
      evaluate: async (fn, q) => {
        if (Array.isArray(q)) return true; // 소스가 다 올라옴
        if (typeof q === 'string') return undefined; // 지시문 쓰기
        const at = { x: 1, y: 1, state: null, dropdown: false, value: 'p', disabled: false };
        if (q.checked) return verify(q) ? at : null;
        if (String(q.sel).startsWith('mat-option')) return null;
        if (q.text === '^(?:지금 생성|Generate)$') { if (clicked.includes('지금 생성')) return null; last = '지금 생성'; } // 펼친 목록은 없다
        else if (/^mat-select, \[role="combobox"\], button\[aria-haspopup\]$/.test(q.sel)) return null; // 펼치는 칸도 없다
        else last = /한국어/.test(q.text || '') ? '한국어' : /짧게/.test(q.text || '') ? '짧게' : q.line || q.text || q.sel;
        return { ...at, name: last };
      },
    };
    return { out: await runEgo('submit', page, { sources: ['C:/a.txt'], prompt: 'p', format: '토론', length: '짧게' }), clicked };
  };
  const ok = await submit(() => true);
  assert.match(N.parseEgoResult(ok.out).notebookUrl, /\/notebook\//);
  for (const x of ['토론', '한국어', '짧게', '지금 생성']) assert.ok(ok.clicked.includes(x), `${x} · ${ok.clicked}`);
  for (const [verify, re] of [[() => false, /형식 토론.*확인할 수 없습니다/], [(q) => !!q.line, /언어 값.*확인할 수 없습니다/], [(q) => !!q.line || /한국어/.test(q.text), /길이 값.*확인할 수 없습니다/]]) {
    const bad = await submit(verify);
    assert.throws(() => N.parseEgoResult(bad.out), re);
    assert.equal(bad.clicked.includes('지금 생성'), false);
  }
});

// ── 실사 스튜디오 · 회차 인트로 · 장작불 · 인트로 오프셋(3단계) ─────────────────
const loadStudio = () => import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', '스튜디오', '경로.mjs')).href);
const studioCfg = (over = {}) => ({ theme: 'studio3d', plateLeft: 'D:/s/plate_left.jpg', plateRight: 'D:/s/plate_right.jpg', plateShared: 'D:/s/plate_shared.jpg', oledRect: [477, 178, 966, 544],
  ledLeft: 'D:/s/led_left.png', ledLeftRect: [135, 784, 327, 261], dollyVideo: 'D:/s/dolly.mp4', dollyRects: 'D:/s/rects.json', hardsubs16x9: true, ...over });
/** 저장소 plates 폴더만 보는 스튜디오 자산(시험이 D: 영구 폴더에 기대지 않게). */
const repoStudioAssets = async () => {
  const St = await loadStudio();
  return () => St.resolveStudioAssets({ env: {}, existsSync: (p) => path.resolve(p).toLowerCase().startsWith(St.REPO_PLATES_DIR.toLowerCase()) && fs.existsSync(p) });
};

test('ST1: studio3d 명세는 요점 · 출처 · studio · 16:9 자막을 싣고, 검사는 원격 경로와 밝히지 않은 16:9 자막을 막는다', () => {
  const ep = dir('studio-manifest');
  const chapters = { corners: [{ index: 1, title: '브리핑', audioStartSec: 0, jingleStartSec: null }, { index: 2, title: '토론', audioStartSec: 40, jingleStartSec: 38.2 }] };
  const cornerMeta = { 1: { keyPoints: ['하나', ' 둘 ', '', '셋', '넷'], sourceNote: '출처: 과학기술정보통신부' }, 2: { subtitle: '안건' } };
  const subs = [{ startSec: 1, endSec: 3, text: '첫 줄\n둘째 줄', speaker: 'host_left' }, { startSec: 4, endSec: 4, text: '길이 0' }, { startSec: 5, endSec: 6, text: '모르는 화자', speaker: 'x' }];
  const m = K.buildRenderManifest16x9({ episodeDir: ep, chapters, cornerMeta, studio: studioCfg(), hardsubs: subs });
  assert.deepEqual(m.chapters[0].keyPoints, ['하나', '둘', '셋'], '빈 줄은 빼고 최대 3개');
  assert.equal(m.chapters[0].sourceNote, '출처: 과학기술정보통신부');
  assert.deepEqual(Object.keys(m.chapters[1]), ['cornerIndex', 'title', 'subtitle', 'audioStartSec', 'jingleStartSec'], '요점이 없으면 칸도 없다');
  assert.deepEqual(m.studio, studioCfg());
  assert.deepEqual(m.hardsubs, [{ startSec: 1, endSec: 3, text: '첫 줄\n둘째 줄', speaker: 'host_left' }, { startSec: 5, endSec: 6, text: '모르는 화자', speaker: 'host_shared' }]);
  assert.deepEqual(K.validateRenderManifest(m), []);
  // studio가 없거나 hardsubs16x9가 false면 예전처럼 빈 자막
  assert.deepEqual(K.buildRenderManifest16x9({ episodeDir: ep, chapters, hardsubs: subs }).hardsubs, []);
  assert.equal('studio' in K.buildRenderManifest16x9({ episodeDir: ep, chapters, hardsubs: subs }), false);
  assert.deepEqual(K.buildRenderManifest16x9({ episodeDir: ep, chapters, studio: studioCfg({ hardsubs16x9: false }), hardsubs: subs }).hardsubs, []);
  assert.ok(K.validateRenderManifest({ ...m, studio: studioCfg({ hardsubs16x9: false }) }).includes('16x9 본편 hardsubs는 비어 있어야 함'));
  assert.ok(K.validateRenderManifest({ ...m, studio: undefined }).includes('16x9 본편 hardsubs는 비어 있어야 함'));
  const errs = (over) => K.validateRenderManifest({ ...m, studio: studioCfg(over) });
  for (const [k, bad] of [['plateLeft', 'https://x/p.jpg'], ['ledLeft', 'file:led.png'], ['dollyVideo', '//host/share/d.mp4'], ['dollyRects', String.raw`\\host\r.json`], ['plateShared', 'data:image/png;base64,xx']]) {
    assert.ok(errs({ [k]: bad }).some((e) => e.startsWith(`studio.${k}: 원격 경로`)), k);
  }
  assert.deepEqual(errs({ plateLeft: String.raw`C:\s\p.jpg`, plateRight: String.raw`\\?\C:\s\p.jpg`, plateShared: 'plates/p.jpg' }), [], '드라이브 · 로컬 확장 · 상대 경로는 받는다');
  assert.ok(errs({ theme: 'classic' }).some((e) => /theme/.test(e)));
  for (const r of [[1, 2, 3], [1, 2, 3, 4.5], null]) assert.ok(errs({ oledRect: r }).some((e) => /oledRect/.test(e)), JSON.stringify(r));
  assert.ok(errs({ ledLeftRect: undefined }).some((e) => /ledLeft와 ledLeftRect/.test(e)));
  assert.ok(errs({ dollyRects: undefined }).some((e) => /dollyVideo와 dollyRects/.test(e)));
  assert.ok(errs({ plateRight: '' }).some((e) => /plateRight/.test(e)));
  // 9:16 쇼츠도 실사 스튜디오를 받는다. 그 밖의 화면비는 막는다.
  assert.deepEqual(K.validateRenderManifest({ ...m, mode: '9x16' }), []);
  assert.ok(K.validateRenderManifest({ ...m, mode: '4x3' }).some((e) => /16x9.*9x16/.test(e)));
});

test('ST2: shiftSrt는 분 · 시를 올려 정확히 밀고, shiftChapterDescription은 00:00 인트로를 두어 발행 챕터 검사를 지난다', () => {
  const srt = '1\r\n00:00:00,000 --> 00:00:02,500\r\n안녕\r\n\r\n2\n00:59:56,500 --> 00:59:59,999\n끝 무렵\n\n3\n00:09:59,999 --> 00:10:00,000\n숫자 00:00:01,000 --> 글자\n';
  const out = K.shiftSrt(srt, 6750);
  assert.match(out, /^1\r\n00:00:06,750 --> 00:00:09,250\r\n안녕\r\n/);
  assert.match(out, /\n01:00:03,250 --> 01:00:06,749\n끝 무렵\n/);
  assert.match(out, /\n00:10:06,749 --> 00:10:06,750\n숫자 00:00:01,000 --> 글자\n/, '본문 줄은 손대지 않는다');
  assert.equal(K.shiftSrt(srt, 0), srt);
  assert.equal(K.shiftSrt(K.shiftSrt(srt, 6750), -6750), srt);
  const desc = K.composeDescription('이번 회차 소개\n- 10:00에 만나요 같은 글은 챕터가 아니다', '00:00 1부 브리핑\n07:12 2부 산업 토론\n21:40 3부 정책 토론\n59:56 4부 내일의 액션');
  const shifted = K.shiftChapterDescription(desc, 6.75);
  assert.equal(shifted, K.composeDescription('이번 회차 소개\n- 10:00에 만나요 같은 글은 챕터가 아니다', '00:00 SYNK 브리핑 인트로 / 1부 브리핑\n07:19 2부 산업 토론\n21:47 3부 정책 토론\n1:00:03 4부 내일의 액션'));
  assert.equal(K.shiftChapterDescription(shifted, 6.75), shifted, '두 번 불러도 같다');
  assert.equal(K.shiftChapterDescription(desc, 0), desc);
  assert.equal(K.shiftChapterDescription(desc, -1), desc);
  assert.deepEqual(P.chapterErrors(shifted, 'ko', { required: true, totalDurationSec: 3620 + 6.75 }), []);
  // 첫 챕터가 10초 넘게 밀리면 인트로를 따로 둔다
  const long = K.shiftChapterDescription('00:00 A\n10:00 B\n20:00 C', 12, { introLabel: 'SYNK Briefing Intro' });
  assert.equal(long, '00:00 SYNK Briefing Intro\n00:12 A\n10:12 B\n20:12 C');
  assert.deepEqual(P.chapterErrors(long, 'en', { required: true, totalDurationSec: 2412 }), []);
  assert.equal(K.shiftChapterDescription(long, 12, { introLabel: 'SYNK Briefing Intro' }), long);
  assert.equal(K.shiftChapterDescription('01:02:10 A', 6.75), '00:00 SYNK 브리핑 인트로\n1:02:17 A', '시 표기도 민다');
  assert.equal(K.shiftChapterDescription('챕터 없음', 6.75), '챕터 없음');
});

test('ST3: studio3d 명세의 renderEpisode는 몸통 → 인트로 → 장작불 → 스플라이스 순서로 돌고, 선택이 바뀌면 다시 · 같으면 건너뛴다', () => {
  const e = renderEp('studio-render'), bin = fakeBin();
  C.writeJsonAtomic(e.at('render_manifest.json'), { mode: '16x9', audioWavPath: 'episode_full.wav', chapters: [{ cornerIndex: 1, title: '1부', subtitle: '공개 모델을 써야 하나', audioStartSec: 0 }], studio: studioCfg() });
  C.writeJsonAtomic(e.at('render_manifest.meta.json'), { audioWavSha256: e.sha, renderManifestSha256: C.sha256File(e.at('render_manifest.json')), cueSheetSha256: 'cue' });
  C.writeJsonAtomic(e.at('발행정보.json'), { title: '오픈웨이트를 써야 하나 | SYNK 브리핑 AI 토론 라디오' });
  const calls = [];
  const write = (f, v) => fs.writeFileSync(f, v);
  const hooks = {
    renderIntroImpl: (o) => { calls.push(['intro', o]); write(o.outMp4, 'intro'); write(o.audioOutWav, 'ident'); },
    mixHearthImpl: (o) => { calls.push(['hearth', o]); write(o.outWav, 'master'); },
    spliceImpl: (o) => { calls.push(['splice', o]); for (const f of [o.bodyMp4, o.audioWav, o.introMp4].filter(Boolean)) assert.ok(fs.existsSync(f), f); write(o.outMp4, `final ${o.introMp4 ? 'intro' : 'nointro'} ${o.audioWav ? 'hearth' : ''}`); return { videoEncoder: o.videoEncoder, durationSec: 7 }; },
    studioAssetsImpl: () => ({ files: { fireplace: 'D:/s/fireplace_pd.flac' } }),
  };
  const run = (over = {}) => { calls.length = 0; const f = fakeRender(); const r = R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: f.spawnImpl, preview: false, ...hooks, ...over }); return { r, spawns: f.calls, steps: calls.map((c) => c[0]) }; };
  const first = run();
  assert.deepEqual([first.spawns.length, first.steps], [1, ['intro', 'hearth', 'splice']]);
  assert.equal(first.spawns[0].args[first.spawns[0].args.indexOf('--out') + 1], tmpOut(e.at('render', 'episode_body_16x9.tmp.mp4')), '몸통은 따로 렌더한다');
  const [intro, hearth, splice] = calls.map((c) => c[1]);
  assert.deepEqual([intro.title, intro.subtitle, intro.chapterLabel, intro.outMp4, intro.audioOutWav], ['오픈웨이트를 써야 하나', '공개 모델을 써야 하나', '오늘의 브리핑', e.at('render', 'intro_16x9.tmp.mp4'), e.at('render', 'intro_ident.tmp.wav')]);
  assert.deepEqual([hearth.voiceWav, hearth.introIdentWav, hearth.introOffsetSec, hearth.outWav, hearth.fireplacePath], [e.at('episode_full.wav'), e.at('render', 'intro_ident.tmp.wav'), 6.75, e.at('render', 'episode_master_hearth.tmp.wav'), 'D:/s/fireplace_pd.flac']);
  assert.deepEqual([splice.introMp4, splice.bodyMp4, splice.audioWav, splice.outMp4, splice.introOffsetSec, splice.xfadeSec, splice.videoEncoder],
    [e.at('render', 'intro_16x9.tmp.mp4'), e.at('render', 'episode_body_16x9.tmp.mp4'), e.at('render', 'episode_master_hearth.tmp.wav'), e.at('render', 'episode_16x9.tmp.mp4'), 6.75, 0.45, 'h264_nvenc']);
  const meta = C.readJson(e.at('render', 'episode_16x9.meta.json'));
  assert.deepEqual([meta.studioTheme, meta.introOffsetSec, meta.hearthMixed, meta.schema, meta.mp4Sha256, meta.manifestSha256, meta.cueSheetSha256], ['studio3d', 6.75, true, 'synkbrief-radio-render-meta/v1', C.sha256File(e.at('render', 'episode_16x9.mp4')), C.sha256File(e.at('render_manifest.json')), 'cue']);
  assert.match(meta.renderOptionsKey, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(e.at('render', 'episode_16x9.mp4'), 'utf8'), 'final intro hearth');
  assert.deepEqual(fs.readdirSync(e.at('render')).filter((f) => f.includes('.tmp')), [], '임시 파일은 모두 치운다');
  // 같은 선택이면 건너뛰고, 선택이 바뀌면 다시 만든다
  const same = run();
  assert.deepEqual([same.spawns.length, same.steps, same.r.main.skipped], [0, [], true]);
  const noHearth = run({ withHearth: false });
  assert.deepEqual([noHearth.spawns.length, noHearth.steps], [1, ['intro', 'splice']]);
  assert.equal(calls[1][1].audioWav, null);
  assert.deepEqual([C.readJson(e.at('render', 'episode_16x9.meta.json')).hearthMixed, C.readJson(e.at('render', 'episode_16x9.meta.json')).introOffsetSec], [false, 6.75]);
  const hearthOnly = run({ withIntro: false, encoder: 'x264' });
  assert.deepEqual(hearthOnly.steps, ['hearth', 'splice']);
  assert.deepEqual([calls[0][1].introIdentWav, calls[0][1].introOffsetSec, calls[1][1].introMp4, calls[1][1].introOffsetSec, calls[1][1].videoEncoder], [null, 0, null, 0, 'libx264']);
  assert.deepEqual([C.readJson(e.at('render', 'episode_16x9.meta.json')).introOffsetSec, C.readJson(e.at('render', 'episode_16x9.meta.json')).hearthMixed], [0, true]);
  assert.equal(run({ withIntro: false, encoder: 'x264' }).r.main.skipped, true);
  assert.deepEqual(run({ introMeta: { title: '다른 제목' } }).steps, ['intro', 'hearth', 'splice'], '인트로 글이 바뀌면 다시 굽는다');
  assert.equal(run({ introMeta: { title: '다른 제목' } }).r.main.skipped, true);
  // 가짜 spawnImpl만 있고 훅이 없으면 예전 평면 렌더 그대로(인트로 · 장작불 없이 한 번)
  const plain = fakeRender();
  R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: plain.spawnImpl, overwrite: true, preview: false });
  assert.equal(plain.calls[0].args[plain.calls[0].args.indexOf('--out') + 1], tmpOut(e.at('render', 'episode_16x9.mp4')));
  assert.deepEqual([C.readJson(e.at('render', 'episode_16x9.meta.json')).introOffsetSec, C.readJson(e.at('render', 'episode_16x9.meta.json')).hearthMixed], [0, false]);
  // 스플라이스가 실패하면 옛 영상과 meta가 남고 임시 파일은 치운다
  const kept = [fs.readFileSync(e.at('render', 'episode_16x9.mp4'), 'utf8'), fs.readFileSync(e.at('render', 'episode_16x9.meta.json'), 'utf8')];
  assert.throws(() => run({ overwrite: true, spliceImpl: (o) => { fs.writeFileSync(o.outMp4, '반쯤'); throw new Error('xfade 실패'); } }), /xfade 실패/);
  assert.deepEqual([fs.readFileSync(e.at('render', 'episode_16x9.mp4'), 'utf8'), fs.readFileSync(e.at('render', 'episode_16x9.meta.json'), 'utf8')], kept);
  assert.deepEqual(fs.readdirSync(e.at('render')).filter((f) => f.includes('.tmp')), []);
  assert.throws(() => run({ withIntro: 'yes' }), /withIntro/);
  // 평면 명세는 'auto'여도 인트로 · 장작불을 붙이지 않는다
  const c = renderEp('classic-render'), cf = fakeRender(), seen = [];
  R.renderEpisode({ episodeDir: c.d, bin, spawnImpl: cf.spawnImpl, renderIntroImpl: () => seen.push('intro'), mixHearthImpl: () => seen.push('hearth') });
  assert.deepEqual([seen, C.readJson(c.at('render', 'episode_16x9.meta.json')).studioTheme], [[], 'classic']);
});

test('ST4: 패키지는 introOffsetSec 6.75를 읽어 발행 묶음의 한 · 영 자막 · 챕터 · 길이만 밀고 원본 자막은 그대로 둔다', async () => {
  const p = packageEp('package-intro'), metaName = 'render/episode_16x9.meta.json';
  const srt = '1\n00:00:00,000 --> 00:00:01,000\na\n';
  p.put(metaName, { ...p.files[metaName], introOffsetSec: 6.75, studioTheme: 'studio3d', hearthMixed: true });
  assert.equal(await cli(['패키지', p.d, '--영상', path.join(p.d, 'render', 'episode_16x9.mp4')], { probeDuration: () => 2406.75 }), 0);
  const logs = [];
  assert.equal(await cli(['패키지', p.d], { log: (x) => logs.push(x) }), 0);
  const out = path.join(p.d, '발행', '01-synkbrief-youtube');
  for (const name of ['subtitles-ko.srt', 'subtitles-en.srt']) {
    assert.equal(fs.readFileSync(path.join(out, name), 'utf8'), '1\n00:00:06,750 --> 00:00:07,750\na\n', name);
    assert.equal(fs.readFileSync(path.join(p.d, name), 'utf8'), srt, `원본 ${name}은 그대로`);
  }
  const m = C.readJson(path.join(out, '원고.json'));
  assert.equal(m.durationSec, 2406.75);
  assert.match(m.caption, /\n00:00 SYNK 브리핑 인트로 \/ A\n10:07 B\n20:07 C\n$/);
  assert.match(m.localizations.en.description, /\n00:00 SYNK Briefing Intro \/ A\n10:07 B\n20:07 C\n$/);
  assert.ok(logs.some((x) => /인트로 6\.75초/.test(x)));
  const item = P.buildPlan({ root: path.join(p.d, '발행'), accountsFile: P.DEFAULT_ACCOUNTS }).items[0];
  assert.deepEqual([item.errors, P.validateItem(item)], [[], []]);
  // 다시 묶어도 두 번 밀리지 않는다
  assert.equal(await cli(['패키지', p.d]), 0);
  assert.equal(fs.readFileSync(path.join(out, 'subtitles-ko.srt'), 'utf8'), '1\n00:00:06,750 --> 00:00:07,750\na\n');
  assert.equal(C.readJson(path.join(out, '원고.json')).durationSec, 2406.75);
  // 인트로 없는 렌더(0 · 칸 없음)는 예전 그대로
  for (const meta of [{ ...p.files[metaName], introOffsetSec: 0 }, p.files[metaName]]) {
    p.put(metaName, meta);
    assert.equal(await cli(['패키지', p.d]), 0);
    assert.deepEqual([fs.readFileSync(path.join(out, 'subtitles-ko.srt'), 'utf8'), C.readJson(path.join(out, '원고.json')).durationSec], [srt, 2400]);
  }
  // 다른 파일을 --영상으로 주면 meta를 보지 않으므로 밀지 않는다
  p.put(metaName, { ...p.files[metaName], introOffsetSec: 6.75 });
  p.put('직접.mp4', '직접');
  assert.equal(await cli(['패키지', p.d, '--영상', path.join(p.d, '직접.mp4')], { probeDuration: () => 2400 }), 0);
  assert.equal(C.readJson(path.join(out, '원고.json')).durationSec, 2400);
});

test('ST5: resolveStudioAssets는 저장소 plates와 D: 영구 폴더를 파일마다 찾아 studio 명세로 만든다', async () => {
  const St = await loadStudio();
  assert.deepEqual(St.studioSearchDirs({ env: {} }).map((d) => d.toLowerCase()), [path.resolve(St.DEFAULT_STUDIO_DIR), St.REPO_PLATES_DIR].map((d) => d.toLowerCase()));
  const own = dir('studio-env');
  assert.equal(St.studioSearchDirs({ env: { SYNK_RADIO_STUDIO_DIR: own } })[0], path.resolve(own), '환경 변수가 먼저다');
  const repoOnly = (await repoStudioAssets())();
  for (const k of ['plateLeft', 'plateRight', 'plateShared', 'studioWideDark', 'ledLeft', 'ledRight', 'layout', 'dollyRects']) assert.equal(path.dirname(repoOnly.files[k]).toLowerCase(), St.REPO_PLATES_DIR.toLowerCase(), k);
  assert.deepEqual([repoOnly.ok, repoOnly.missing, repoOnly.layout.oledRect], [false, ['fireplace_pd.flac'], [477, 178, 966, 544]], '큰 파일은 저장소에 없다');
  assert.notEqual(repoOnly.writableDir.toLowerCase(), St.REPO_PLATES_DIR.toLowerCase(), '파생 파일은 저장소에 쓰지 않는다');
  const cfg = I.buildStudioConfig(repoOnly);
  assert.deepEqual([cfg.theme, cfg.oledRect, cfg.hardsubs16x9, 'dollyVideo' in cfg, cfg.ledLeftRect, cfg.ledRightRect], ['studio3d', [477, 178, 966, 544], true, false, [135, 784, 327, 261], [1385, 844, 363, 236]], '돌리 영상이 없으면 돌리 칸을 비운다');
  assert.ok(cfg.plateLeft.endsWith('/plates/plate_left.jpg') && !cfg.plateLeft.includes('\\'));
  assert.deepEqual(K.validateRenderManifest({ mode: '16x9', audioWavPath: 'a.wav', hardsubs: [], studio: cfg }), []);
  assert.equal(I.buildStudioConfig({ files: { ...repoOnly.files, plateShared: null }, layout: repoOnly.layout }), null, '플레이트가 빠지면 평면 화면');
  assert.equal(I.buildStudioConfig({ files: repoOnly.files, layout: {} }), null, 'OLED 자리가 없으면 평면 화면');
  const real = St.resolveStudioAssets({ env: {} });
  if (fs.existsSync(path.join(St.DEFAULT_STUDIO_DIR, 'fireplace_pd.flac'))) {
    assert.equal(real.ok, true, real.missing.join(', '));
    for (const k of ['dolly', 'fireplace']) assert.equal(path.resolve(path.dirname(real.files[k])).toLowerCase(), path.resolve(St.DEFAULT_STUDIO_DIR).toLowerCase(), k);
    const full = I.buildStudioConfig(real);
    assert.ok(full.dollyVideo.endsWith('/dolly_wide_to_lock.mp4') && full.dollyRects.endsWith('/dolly_oled_rects.json'));
  }
});

test('ST6: 매니페스트는 기본 studio3d(요점 · 출처 · 자막)이고 --클래식이면 예전 명세, 렌더 --인트로없음 · --장작소리없음은 그 단계를 끈다', async () => {
  const d = dir('cli-studio');
  const wav = tone(path.join(d, 'episode_full.wav'), { sec: 1, freq: 200 });
  C.writeJsonAtomic(path.join(d, 'chapters.json'), { sampleRate: 48000, episodeWavSha256: C.sha256File(wav), corners: [{ index: 1, title: 'x', audioStartSec: 0, jingleStartSec: null }] });
  C.writeJsonAtomic(path.join(d, 'brief', 'corner_01', 'corner.json'), { motion: '안건', card: strongCard() });
  C.writeJsonAtomic(path.join(d, 'cues_ko.json'), [{ startMs: 100, endMs: 900, text: '한 줄', lines: ['한', '줄'], speaker: 'host_right' }, { startMs: 5, endMs: 5, text: '빈' }]);
  const studioAssetsImpl = await repoStudioAssets();
  assert.equal(await cli(['매니페스트', d], { studioAssetsImpl }), 0);
  const m = C.readJson(path.join(d, 'render_manifest.json'));
  assert.equal(m.studio.theme, 'studio3d');
  assert.deepEqual(m.hardsubs, [{ startSec: 0.1, endSec: 0.9, text: '한\n줄', speaker: 'host_right' }]);
  assert.deepEqual(m.chapters[0].keyPoints, ['과학기술정보통신부가 AI 기본법 시행령을 공개했다'], '공식 url+date keyFacts만, 첫 문장으로 정돈');
  assert.equal(m.chapters[0].sourceNote, '출처: 과학기술정보통신부');
  assert.equal(I.tidyKeyPoint('아주 긴 요점 문장이 끝없이 이어지고 또 이어져서 화면 한 줄에 다 들어가지 않는 경우를 시험한다').length <= 37, true);
  assert.equal(await cli(['매니페스트', d, '--클래식'], { studioAssetsImpl }), 0);
  const classic = C.readJson(path.join(d, 'render_manifest.json'));
  assert.deepEqual(['studio' in classic, classic.hardsubs], [false, []]);
  const saved = process.env.SYNK_RADIO_CLASSIC;
  try { process.env.SYNK_RADIO_CLASSIC = '1'; assert.equal(await cli(['매니페스트', d], { studioAssetsImpl }), 0); } finally { if (saved === undefined) delete process.env.SYNK_RADIO_CLASSIC; else process.env.SYNK_RADIO_CLASSIC = saved; }
  assert.equal('studio' in C.readJson(path.join(d, 'render_manifest.json')), false);
  const logs = [];
  assert.equal(await cli(['매니페스트', d], { studioAssetsImpl: () => ({ files: {}, layout: null }), log: (x) => logs.push(x) }), 0);
  assert.ok(logs.some((x) => /평면 화면\(classic\)/.test(x)) && !('studio' in C.readJson(path.join(d, 'render_manifest.json'))), '플레이트가 없으면 알리고 평면으로');
  // 렌더 깃발
  assert.equal(await cli(['매니페스트', d], { studioAssetsImpl }), 0);
  const bin = fakeBin(), seen = [];
  const hooks = { renderIntroImpl: (o) => { seen.push('intro'); fs.writeFileSync(o.outMp4, 'i'); fs.writeFileSync(o.audioOutWav, 'w'); }, mixHearthImpl: (o) => { seen.push('hearth'); fs.writeFileSync(o.outWav, 'm'); },
    spliceImpl: (o) => { seen.push('splice'); fs.writeFileSync(o.outMp4, 'f'); }, studioAssetsImpl: () => ({ files: {} }) };
  for (const [flags, want, off] of [[[], ['intro', 'hearth', 'splice'], 6.75], [['--인트로없음'], ['hearth', 'splice'], 0], [['--장작소리없음'], ['intro', 'splice'], 6.75], [['--인트로없음', '--장작소리없음'], [], 0]]) {
    seen.length = 0;
    assert.equal(await cli(['렌더', d, '--미리보기없음', '--쇼츠제외', '--바이너리', bin, ...flags], { renderSpawnImpl: fakeRender().spawnImpl, ...hooks }), 0);
    assert.deepEqual(seen, want, flags.join(' '));
    assert.equal(C.readJson(path.join(d, 'render', 'episode_16x9.meta.json')).introOffsetSec, off);
  }
});

// ── 인트로 키워드 · 심야 앵커 맞춤 나레이션(일레븐랩스 v4) ─────────────────
const loadNarration = () => import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', '스튜디오', 'intro_narration.mjs')).href);

test('ST7: 인트로 나레이션 기본값은 브랜드 한 줄(NARRATION_LEAD)뿐이고, 명시 문구만 SYNK를 싱크로 읽어 그대로 쓴다 · 주제 줄이기 유틸은 그대로다', async () => {
  const V = await loadNarration();
  const lead = 'AI 시대 트렌드 분석, 싱크 브리핑.';
  assert.equal(V.NARRATION_LEAD, lead);
  // FR3: 회차 주제를 덧붙이지 않는다(3막 슬레이트보다 먼저 들려 장면과 어긋났다, 2026-12-06)
  for (const arg of [{ title: '오픈웨이트를 써야 하나 | SYNK 브리핑 AI 토론 라디오' }, { title: '🔥 [속보] "AI 교과서, 정말 필요한가?"' }, {}, { title: '', subtitle: 'AI 저작권 소송' }, undefined]) {
    assert.equal(V.buildIntroNarrationText(arg), lead, JSON.stringify(arg));
  }
  assert.equal(V.FALLBACK_NARRATION, lead);
  assert.equal(V.buildIntroNarrationText({ title: '무시', narrationText: '  SYNK 브리핑   특별편,  synk 와 함께 ' }), '싱크 브리핑 특별편, 싱크 와 함께', '명시 문구는 공백만 정리하고 SYNK만 바꾼다');
  assert.equal(V.compactTopicForNarration('SYNK & 교육'), '싱크 그리고 교육');
  const cases = {
    '한국은 AI 기본법 규제를 늦추고 오픈웨이트 도입을 앞당겨야 하는가': '한국은 AI 기본법 규제',
    'AI 데이터센터 전력 수요가 지역 전력망을 흔드는 이유': 'AI 데이터센터 전력 수요',
    'AI 에이전트가 바꾸는 일의 방식과 교육의 미래': 'AI 에이전트가 바꾸는 일의 방식',
    'AI 저작권 소송이 창작자에게 미치는 영향과 대응 전략': 'AI 저작권 소송이 창작자에게 미치는 영향',
    '오픈AI vs 앤트로픽: 에이전트 전쟁의 승자는?': '오픈AI vs 앤트로픽',
    'AI 에이전트 속도전인가 빅테크 종속인가': 'AI 에이전트 속도전인가?',
    '글로벌 AI 반도체 빅테크 재평가': '글로벌 AI 반도체 빅테크 재평가',
  };
  const awkward = /(?:하는|되는|바꾸는|만드는|있는|없는|위한|대한|통한|따른|에서의|에서|으로|로|의|을|를|이|가|은|는|와|과)$/;
  for (const [raw, want] of Object.entries(cases)) {
    const got = V.compactTopicForNarration(raw);
    assert.equal(got, want, raw);
    assert.ok([...got].length <= 24, `${got}: 24자 이내`);
    const lastWord = got.replace(/[?？]+$/, '').split(' ').pop();
    if (lastWord.length >= 3 && !/(?:인가|평가)$/.test(lastWord)) assert.doesNotMatch(lastWord, awkward, got);
  }
  assert.equal(V.compactTopicForNarration('「AI 교과서 도입」.'), 'AI 교과서 도입', '따옴표 · 끝 마침표를 뗀다');
  assert.equal(V.compactTopicForNarration('(단독) AI 반도체 수출 규제'), 'AI 반도체 수출 규제', '괄호를 뗀다');
  // 키: 인자 → 환경 변수 → 파일 첫 줄, 없으면 null(값을 찍지 않는다)
  const keyFile = path.join(dir('vo-key'), 'k.txt');
  fs.writeFileSync(keyFile, '\n  file-key  \nnext\n');
  const saved = process.env.ELEVENLABS_API_KEY;
  try {
    delete process.env.ELEVENLABS_API_KEY;
    assert.equal(V.readElevenLabsKey({ keyFile }), 'file-key');
    assert.equal(V.readElevenLabsKey({ keyFile: path.join(ROOT, '없음.txt') }), null);
    process.env.ELEVENLABS_API_KEY = 'env-key';
    assert.equal(V.readElevenLabsKey({ keyFile }), 'env-key');
    assert.equal(V.readElevenLabsKey({ apiKey: ' arg-key ', keyFile }), 'arg-key');
  } finally { if (saved === undefined) delete process.env.ELEVENLABS_API_KEY; else process.env.ELEVENLABS_API_KEY = saved; }
  assert.deepEqual([V.DEFAULT_VOICE_ID, V.DEFAULT_MODEL_ID, V.INTRO_SAMPLES, V.INTRO_SR, V.MAX_SPEECH_SEC], ['YBRudLRm83BV5Mazcr42', 'eleven_v4', 345600, 48000, 6.1]);
});

test('ST8: 나레이션은 6.10초 안으로만 빨라지고(감속 없음), 아이덴트와 합친 인트로 소리는 정확히 345,600샘플 48kHz 스테레오다 · 받은 음성은 캐시한다', { skip: !hasFfmpeg }, async () => {
  const V = await loadNarration();
  const d = dir('intro-vo');
  const ident = tone(path.join(d, 'ident.wav'), { sec: 7.2, freq: 110, amp: 0.4 });
  const speech = tone(path.join(d, 'speech.wav'), { sec: 5.8, rate: 44100, channels: 1, segments: [{ from: 0, to: 0.3, freq: 0 }, { from: 0.3, to: 5.5, freq: 330 }, { from: 5.5, to: 5.8, freq: 0 }] });
  const fit = V.fitNarrationWav({ rawWav: speech, outWav: path.join(d, 'vo.wav') });
  assert.ok(Math.abs(fit.durationSec - 5.2) < 0.08, `앞뒤 무음을 뗀다: ${fit.durationSec}`);
  assert.deepEqual([fit.startSec, fit.tempoApplied], [0.4, 1], '3.8초를 넘는 긴 명시 문구는 0.40초에 시작하고 빠르게 하지 않는다');
  // FR3: 짧은 브랜드 한 줄(3.8초 이하)은 0.75초에 시작해 1막 키커 위에 「AI 시대 트렌드 분석」, 2.05초 로고에 「싱크 브리핑」이 닿는다
  const sig = V.fitNarrationWav({ rawWav: tone(path.join(d, 'sig.wav'), { sec: 2.6, freq: 280 }), outWav: path.join(d, 'vo_sig.wav') });
  assert.ok(sig.durationSec <= V.BRAND_SIGNATURE_MAX_SEC, String(sig.durationSec));
  assert.deepEqual([sig.startSec, sig.tempoApplied, V.BRAND_SIGNATURE_START_SEC, V.BRAND_SIGNATURE_MAX_SEC], [0.75, 1, 0.75, 3.8]);
  assert.ok(sig.startSec > 0.3 && sig.startSec < 2.05 && sig.startSec + sig.durationSec > 2.05, '키커 안에서 시작해 로고 리빌을 지나 끝난다');
  const info = C.readWavInfo(fit.outWav);
  assert.deepEqual([info.sampleRate, info.channels, info.bitsPerSample], [48000, 2, 16]);
  const long = V.fitNarrationWav({ rawWav: tone(path.join(d, 'long.wav'), { sec: 7, freq: 300 }), outWav: path.join(d, 'vo_long.wav') });
  assert.ok(long.durationSec <= V.MAX_SPEECH_SEC + 0.02 && long.durationSec > 5.8, `6.10초 안으로: ${long.durationSec}`);
  assert.ok(long.tempoApplied > 1.10 && long.tempoApplied <= 1.16, `단일 패스 최대 1.16배: ${long.tempoApplied}`);
  assert.equal(long.startSec, Math.max(0.2, Number((V.MAX_END_SEC - long.durationSec).toFixed(3))));
  const mixed = V.mixIntroAudio({ identWav: ident, narrationWav: fit.outWav, outWav: path.join(d, 'intro.wav'), startSec: fit.startSec });
  assert.deepEqual([mixed.samples, mixed.durationSec, mixed.startSec], [345600, 7.2, 0.4]);
  const m = C.readWavInfo(path.join(d, 'intro.wav'));
  assert.deepEqual([m.totalSamples, m.sampleRate, m.channels, m.bitsPerSample, m.audioFormat], [345600, 48000, 2, 16, 1]);
  // 나레이션 구간(1~5초)은 아이덴트만 있을 때와 소리가 다르고, 나레이션이 끝난 뒤(6.8초~)에는 아이덴트가 다시 들린다
  const rms = (file, a, b) => { const x = C.readWavMono(file, Math.round(a * 48000), Math.round(b * 48000)); let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
  assert.ok(rms(path.join(d, 'intro.wav'), 6.8, 7.1) > 0.01, '끝까지 아이덴트가 남는다');
  assert.notEqual(C.sha256File(path.join(d, 'intro.wav')), C.sha256File(ident));
  assert.throws(() => V.mixIntroAudio({ identWav: path.join(d, '없음.wav'), narrationWav: fit.outWav, outWav: path.join(d, 'x.wav') }), /아이덴트 WAV가 없습니다/);
  // 일레븐랩스 호출(가짜): v4 · Jason · pcm_48000 · ko로 부르고, 같은 요청은 캐시에서 꺼낸다
  const pcm = Buffer.alloc(48000 * 2 * 3);
  for (let i = 0; i < 48000 * 3; i += 1) pcm.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 220 * i / 48000) * 9000), i * 2);
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, headers: new Headers({ 'character-cost': '41' }), arrayBuffer: async () => pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length) }; };
  const cacheDir = path.join(d, 'cache');
  const text = V.buildIntroNarrationText({ title: 'AI 교과서' });
  assert.equal(text, V.NARRATION_LEAD);
  const first = await V.synthesizeIntroNarration({ text, outWav: path.join(d, 'tts.wav'), cacheDir, apiKey: 'test-key', fetchImpl });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/api\.elevenlabs\.io\/v1\/text-to-speech\/YBRudLRm83BV5Mazcr42\?output_format=pcm_48000$/);
  assert.equal(calls[0].init.headers['xi-api-key'], 'test-key');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual([body.text, body.model_id, body.language_code, body.voice_settings.speed, body.voice_settings.stability], [text, 'eleven_v4', 'ko', 1.08, 0.65]);
  assert.deepEqual([first.cached, first.characterCost, first.voiceId, first.modelId, first.startSec], [false, 41, 'YBRudLRm83BV5Mazcr42', 'eleven_v4', 0.75]);
  assert.ok(Math.abs(first.durationSec - 3) < 0.08, String(first.durationSec));
  assert.equal(fs.readdirSync(cacheDir).filter((f) => /^raw_[0-9a-f]{64}\.wav$/.test(f)).length, 1, '원본은 지문 이름으로 캐시하고 임시 파일은 치운다');
  assert.equal(fs.readdirSync(cacheDir).length, 1);
  const again = await V.synthesizeIntroNarration({ text, outWav: path.join(d, 'tts2.wav'), cacheDir, apiKey: 'test-key', fetchImpl });
  assert.deepEqual([calls.length, again.cached, again.characterCost], [1, true, 0]);
  await assert.rejects(V.synthesizeIntroNarration({ text: '다른 글', outWav: path.join(d, 'tts3.wav'), cacheDir, apiKey: 'test-key', fetchImpl: async () => ({ ok: false, status: 401, text: async () => 'invalid api key' }) }), /HTTP 401/);
  assert.ok(!fs.readdirSync(cacheDir).some((f) => /test-key/.test(fs.readFileSync(path.join(cacheDir, f), 'latin1'))), '키를 파일에 남기지 않는다');
});

test('ST9: 인트로 나레이션 선택과 문구가 렌더 지문에 들어가 바뀌면 다시 굽고, CLI --인트로나레이션없음 · --인트로나레이션과 한국어 시작 지시를 싣는다', async () => {
  const old = (o) => C.sha256(JSON.stringify(o));
  assert.equal(R.renderOptionsKey(), old({ studioTheme: 'classic', introOffsetSec: 0, hearthMixed: false, intro: null }), '평면 기본 지문은 예전 그대로');
  const intro = { title: 'T', subtitle: 'S', chapterLabel: 'C', narrationText: '' };
  assert.equal(R.renderOptionsKey({ studioTheme: 'studio3d', introOffsetSec: 6.75, hearthMixed: true, intro }), old({ studioTheme: 'studio3d', introOffsetSec: 6.75, hearthMixed: true, intro: { title: 'T', subtitle: 'S', chapterLabel: 'C' } }), '나레이션을 주지 않으면 예전 지문');
  const k = (introNarration, narrationText = '') => R.renderOptionsKey({ studioTheme: 'studio3d', introOffsetSec: 6.75, hearthMixed: true, intro: { ...intro, narrationText }, introNarration });
  assert.equal(new Set([k(undefined), k(true), k(false), k(true, '직접')]).size, 4);
  assert.equal(k(false, '직접'), k(false), '꺼져 있으면 문구는 지문에 넣지 않는다');

  const e = renderEp('studio-narration'), bin = fakeBin();
  C.writeJsonAtomic(e.at('render_manifest.json'), { mode: '16x9', audioWavPath: 'episode_full.wav', chapters: [{ cornerIndex: 1, title: '1부', subtitle: '공개 모델을 써야 하나', audioStartSec: 0 }], studio: studioCfg() });
  C.writeJsonAtomic(e.at('render_manifest.meta.json'), { audioWavSha256: e.sha, renderManifestSha256: C.sha256File(e.at('render_manifest.json')), cueSheetSha256: 'cue' });
  C.writeJsonAtomic(e.at('발행정보.json'), { title: '오픈웨이트를 써야 하나 | SYNK 브리핑 AI 토론 라디오' });
  let seen = [], reply = undefined;
  const hooks = {
    renderIntroImpl: (o) => { seen.push(o); fs.writeFileSync(o.outMp4, 'i'); fs.writeFileSync(o.audioOutWav, 'w'); return reply; },
    mixHearthImpl: (o) => fs.writeFileSync(o.outWav, 'm'),
    spliceImpl: (o) => { fs.writeFileSync(o.outMp4, 'f'); return { videoEncoder: o.videoEncoder, durationSec: 7 }; },
    studioAssetsImpl: () => ({ files: {} }),
  };
  const run = (over = {}) => { seen = []; const r = R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: fakeRender().spawnImpl, preview: false, ...hooks, ...over }); return { r, intro: seen[0] || null }; };
  const first = run();
  assert.deepEqual([first.intro.narration, first.intro.narrationText, first.intro.title], ['auto', '', '오픈웨이트를 써야 하나'], '기본은 auto, 문구는 제목으로 자동');
  assert.deepEqual(first.r.meta.introNarration, { enabled: true });
  assert.equal(run().intro, null, '같으면 건너뛴다');
  const off = run({ withIntroNarration: false });
  assert.equal(off.intro.narration, false, '끄면 다시 굽는다');
  assert.equal(run({ withIntroNarration: false }).intro, null);
  assert.equal(run({ withIntroNarration: false, introMeta: { narrationText: '바뀐 문구' } }).intro, null, '꺼져 있으면 문구가 바뀌어도 그대로');
  const custom = run({ introMeta: { narrationText: '  직접 쓴   문구 ' } });
  assert.deepEqual([custom.intro.narration, custom.intro.narrationText, custom.r.meta.intro.narrationText], ['auto', '직접 쓴 문구', '직접 쓴 문구']);
  assert.equal(run({ introMeta: { narrationText: '직접 쓴 문구' } }).intro, null);
  C.writeJsonAtomic(e.at('발행정보.json'), { title: '오픈웨이트를 써야 하나 | SYNK 브리핑 AI 토론 라디오', introNarration: '발행정보에 적은 문구' });
  assert.equal(run().intro.narrationText, '발행정보에 적은 문구', '발행정보.json의 introNarration을 읽는다');
  // auto인데 실제로 얹지 못했으면(생성 실패) 그렇게 기록하고, 다음 렌더가 다시 얹어 본다
  reply = { narration: { enabled: false, reason: 'synth_failed' } };
  const failed = run({ overwrite: true });
  assert.deepEqual(failed.r.meta.introNarration, { enabled: false, reason: 'synth_failed' });
  reply = { narration: { enabled: true, source: 'elevenlabs' } };
  assert.notEqual(run().intro, null, '나레이션 없이 구운 인트로는 다시 굽는다');
  assert.equal(run().intro, null);
  const noKey = run({ renderIntroImpl: null, withIntro: false });
  assert.equal(noKey.r.meta.introNarration, undefined, '인트로가 없으면 나레이션 칸도 없다');
  assert.throws(() => run({ withIntroNarration: 'yes' }), /withIntroNarration/);
  // render_intro 자식 프로세스 인자
  const spawned = [];
  const spawn = (exe, args) => { spawned.push(args); for (const f of [args[args.indexOf('--out') + 1], args[args.indexOf('--audio-out') + 1]]) fs.writeFileSync(f, 'x'); return { status: 0, stdout: JSON.stringify({ narration: { enabled: true } }, null, 1), stderr: '' }; };
  const so = { title: 'T', outMp4: path.join(e.d, 'i.mp4'), audioOutWav: path.join(e.d, 'i.wav'), spawn };
  assert.deepEqual(R.renderBrandIntroSync({ ...so, narrationText: '문구' }).narration, { enabled: true });
  R.renderBrandIntroSync({ ...so, narration: false, narrationText: '문구' });
  R.renderBrandIntroSync({ ...so, narration: true });
  R.renderBrandIntroSync(so);
  assert.deepEqual(spawned.map((a) => a.slice(a.indexOf(path.join(e.d, 'i.wav')) + 1)), [['--narration', '문구'], ['--no-narration'], ['--narration-required'], []]);
  // CLI 깃발
  assert.deepEqual(I.introNarrationOf(I.parseArgs(['렌더', 'd'])), { withIntroNarration: 'auto', introMeta: null });
  assert.deepEqual(I.introNarrationOf(I.parseArgs(['렌더', 'd', '--인트로나레이션없음'])), { withIntroNarration: false, introMeta: null });
  assert.deepEqual(I.introNarrationOf(I.parseArgs(['전체실행', 'd', '--인트로나레이션', ' 오늘은  특집 '])), { withIntroNarration: 'auto', introMeta: { narrationText: '오늘은 특집' } });
  assert.throws(() => I.introNarrationOf(I.parseArgs(['렌더', 'd', '--인트로나레이션없음', '--인트로나레이션', '문구'])), /함께 쓸 수 없습니다/);
  assert.throws(() => I.parseArgs(['렌더', 'd', '--인트로나레이션']), /값이 필요합니다/);
  for (const [flags, want] of [[['--인트로나레이션없음'], [false, '발행정보에 적은 문구']], [['--인트로나레이션', 'CLI 문구'], ['auto', 'CLI 문구']]]) {
    seen = [];
    assert.equal(await cli(['렌더', e.d, '--미리보기없음', '--쇼츠제외', '--덮어쓰기', '--바이너리', bin, ...flags], { renderSpawnImpl: fakeRender().spawnImpl, ...hooks }), 0);
    assert.deepEqual([seen[0].narration, seen[0].narrationText], want, flags.join(' '));
  }
  // 노트북LM 맞춤 지시문: 영어 인사 없이 한국어로 시작
  for (const p of [B.buildFocusPrompt({ format: '토론', motion: strongCard().debate.motion }), B.buildFocusPrompt({ format: '비평', title: 'AI와 교육' })]) {
    assert.match(p, /영어 인사 없이 첫 마디부터 한국어로 시작하세요\./);
    assert.ok(p.length <= 500);
  }
});

// ── 무인 자동 제작(자동실행.mjs) · 썸네일(render_thumb.mjs) ──────────────────────
const loadAuto = () => import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', '자동실행.mjs')).href);
const loadThumb = () => import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', '스튜디오', 'render_thumb.mjs')).href);
const touch = (file, body = '{}') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); return file; };
/** 가짜 index.mjs · sns-발행.js. 부른 순서를 calls에 적고, 회차 폴더에 다음 단계가 읽을 파일만 쓴다. */
function fakeRadioRunner({ needsReserve = false, blockPublish = false, videoId = 'abcDEF12345' } = {}) {
  const calls = [];
  let assembled = 0;
  const runNode = (script, args) => {
    calls.push([script, ...args]);
    const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
    if (script.endsWith('sns-발행.js')) {
      if (args[0] === '--발행') {
        const plan = args[1];
        touch(plan.replace(/\.json$/, '.결과.json'), JSON.stringify({ schema: 'synk-sns-publish-result/v1', items: { '01-synkbrief-youtube': { state: 'private', id: videoId, url: `https://www.youtube.com/watch?v=${videoId}`, finishedAt: '2026-12-05T09:00:00Z' } } }));
      }
      return ok();
    }
    const [cmd] = args;
    const ep = cmd === '브리프' ? args[args.indexOf('--회차') + 1] : args[1];
    const stateFile = path.join(ep, 'episode_state.json');
    if (cmd === '브리프') {
      const reserve = args.includes('--예비');
      const corners = [1, 2, 3, 4, ...(reserve ? [5] : [])].map((index) => ({ index, motion: `안건 ${index}`, cardTitle: index === 1 ? '첫 소식 제목' : `소식 ${index}`, reserve: index === 5 }));
      touch(path.join(ep, 'brief.json'), JSON.stringify({ corners, held: [] }));
      if (!fs.existsSync(stateFile)) touch(stateFile, JSON.stringify({ corners: corners.filter((c) => !c.reserve).map((c) => ({ index: c.index, state: 'normalized' })) }));
      return ok('카드 4장 · 보류 코너 없음');
    }
    if (cmd === '합본') {
      const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (args.includes('--예비추가')) {
        state.corners.push({ index: 5, state: 'pending', reserve: true });
        touch(stateFile, JSON.stringify(state));
        return { status: 2, stdout: '31.0분 — 35분 미만이라 예비 5부를 더했습니다.', stderr: '' };
      }
      assembled += 1;
      if (needsReserve && state.corners.length < 5) {
        touch(path.join(ep, 'assembly_verdict.json'), JSON.stringify({ status: 'needs_reserve', totalSec: 1860 }));
        return { status: 2, stdout: '31.0분 — 35분 미만(needs_reserve).', stderr: '' };
      }
      touch(path.join(ep, 'assembly_verdict.json'), JSON.stringify({ status: 'ok', totalSec: 2520 }));
      touch(path.join(ep, 'chapters.json'), JSON.stringify({ totalSec: 2520, corners: [] }));
      return ok('합본 42.00분');
    }
    if (cmd === '발행정보') touch(path.join(ep, '발행정보.json'), JSON.stringify({ title: '안건 1 | SYNK 브리핑 AI 토론 라디오', intro: '', chapters: '', en: { title: 'x', chapters: 'y' } }));
    if (cmd === '렌더') touch(path.join(ep, 'render', 'episode_16x9.meta.json'), JSON.stringify({ introOffsetSec: 6.75 }));
    if (cmd === '패키지' && blockPublish && !args.includes('--초안')) {
      return { status: 1, stdout: '', stderr: '\n❌ 자동 공개 묶음을 만들지 않습니다(unverified_tier2_assets). 사람 확인 뒤 다시 하거나 --초안으로 비공개 초안만 만드세요.\n' };
    }
    return ok(`${cmd} 끝`);
  };
  return { calls, runNode, assembledCount: () => assembled };
}
const radioCards = (root, date) => { touch(path.join(root, date, '서버_content-radio-muse-1600.json')); touch(path.join(root, date, '서버_content-radio-muse-1600.md'), '# x'); return root; };

test('AUTO1: discoverLatestCards는 오늘 이전의 카드 있는 최신 폴더부터 lookback개를 읽고, 폴더마다 .json을 먼저 쓰고 없으면 .md를 쓴다', async () => {
  const { discoverLatestCards } = await loadAuto();
  const root = dir('auto1-cards');
  touch(path.join(root, '2026-12-06', 'a.json'));                     // 내일: 쓰지 않는다
  touch(path.join(root, '2026-12-05', 'b-grok.json'));
  touch(path.join(root, '2026-12-05', 'a-muse.json'));
  touch(path.join(root, '2026-12-05', 'a-muse.md'), '# x');
  fs.mkdirSync(path.join(root, '2026-12-04'), { recursive: true });     // 빈 폴더: 세지 않는다
  touch(path.join(root, '2026-12-03', 'c.md'), '# x');                  // .json이 없으면 .md
  touch(path.join(root, '2026-12-03', 'memo.txt'), 'x');
  touch(path.join(root, '2026-12-01', 'd.json'));
  touch(path.join(root, '2026-12-01', 'd.md'), '# x');
  touch(path.join(root, '2026-11-01', 'old.json'));                     // 14일보다 오래됨
  fs.mkdirSync(path.join(root, 'notes'), { recursive: true });
  const r = discoverLatestCards({ cardsRoot: root, today: '2026-12-05', lookbackDays: 3 });
  assert.equal(r.latestDate, '2026-12-05');
  assert.deepEqual(r.datesUsed, ['2026-12-05', '2026-12-03', '2026-12-01']);
  assert.deepEqual(r.cards.map((f) => path.relative(root, f).split(path.sep).join('/')), ['2026-12-05/a-muse.json', '2026-12-05/b-grok.json', '2026-12-03/c.md', '2026-12-01/d.json']);
  assert.deepEqual(discoverLatestCards({ cardsRoot: root, today: '2026-12-05', lookbackDays: 1 }).datesUsed, ['2026-12-05']);
  assert.deepEqual(discoverLatestCards({ cardsRoot: root, today: '2026-12-05', lookbackDays: 9 }).datesUsed, ['2026-12-05', '2026-12-03', '2026-12-01']);
  assert.deepEqual(discoverLatestCards({ cardsRoot: root, today: '2026-12-02', lookbackDays: 3 }).datesUsed, ['2026-12-01']);
  assert.deepEqual(discoverLatestCards({ cardsRoot: dir('auto1-empty'), today: '2026-12-05' }), { cards: [], latestDate: null, datesUsed: [] });
  assert.deepEqual(discoverLatestCards({ cardsRoot: path.join(root, '없는곳'), today: '2026-12-05' }), { cards: [], latestDate: null, datesUsed: [] });
});

test('AUTO2: runAutoEpisode는 끝까지 돌며 35분 미만이면 예비 5부를 한 번 보강하고, 공개 묶음이 막히면 --초안으로 묶어 비공개로만 올린 뒤 무음 보고한다', async () => {
  const { runAutoEpisode, resolveRadioAutoPaths } = await loadAuto();
  const base = dir('auto2');
  const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
  const episodeDir = path.join(base, 'episodes', '2026-12-05');
  const stateDir = path.join(base, 'state');
  const fake = fakeRadioRunner({ needsReserve: true, blockPublish: true });
  const sent = [], thumbs = [];
  const { code, report } = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodesRoot: path.join(base, 'episodes'), stateDir, log: () => {}, runNode: fake.runNode,
    renderThumbImpl: async (o) => { thumbs.push(o); touch(o.outPath, 'jpg'); return { bytes: 3 }; }, sendTelegramImpl: async (t) => { sent.push(t); } });
  assert.equal(code, 0);
  assert.equal(report.status, 'uploaded_draft');
  assert.equal(report.isDraft, true);
  assert.equal(report.draftReason, 'unverified_tier2_assets');
  assert.equal(report.video.videoId, 'abcDEF12345');
  assert.equal(report.reserveAdded, true);
  const seq = fake.calls.map((c) => (c[0].endsWith('index.mjs') ? [c[1], ...c.slice(2).filter((a) => a.startsWith('--'))].join(' ') : `발행 ${c[1]}`));
  assert.deepEqual(seq, [
    '브리프 --회차 --수집일', '노트북', '합본', '브리프 --회차 --수집일 --예비', '합본 --예비추가', '노트북', '합본',
    '자막 --자동번역', '발행정보 --자동번역', '자료받기', '큐시트 --승인자료만', '매니페스트 --승인자료만', '렌더', '패키지 --썸네일', '패키지 --썸네일 --초안',
    '발행 --준비', '발행 --승인', '발행 --발행',
  ]);
  assert.equal(fake.calls.some((c) => c.includes('--공개')), false, '--공개는 절대 부르지 않는다');
  const brief = fake.calls[0];
  assert.equal(brief[brief.indexOf('--수집일') + 1], '2026-12-05');
  assert.equal(brief.filter((a) => a.endsWith('.json')).length, 1, '.json이 있으면 .md는 쓰지 않는다');
  const approve = fake.calls.find((c) => c[1] === '--승인');
  assert.equal(approve[approve.indexOf('--근거') + 1], 'SYNK 브리핑 라디오 자동 비공개 검수 업로드');
  const prep = fake.calls.find((c) => c[1] === '--준비');
  assert.equal(prep[prep.indexOf('--묶음') + 1], path.join(episodeDir, '발행'));
  assert.equal(prep[prep.indexOf('--출력') + 1], path.join(episodeDir, '발행', 'publish-plan.json'));
  const pkg = fake.calls.find((c) => c[1] === '패키지');
  assert.equal(pkg[pkg.indexOf('--썸네일') + 1], path.join(episodeDir, 'thumb.jpg'));
  assert.equal(thumbs.length, 1);
  assert.equal(thumbs[0].title, '안건 1 | SYNK 브리핑 AI 토론 라디오');
  assert.equal(thumbs[0].subtitle, '첫 소식 제목');
  assert.equal(thumbs[0].episodeId, '2026-12-05');
  // 보고: 회차 폴더와 상태 폴더에 같은 결과, 텔레그램은 한 번(무음 경로는 sendTelegramImpl로 대신).
  assert.equal(JSON.parse(fs.readFileSync(path.join(episodeDir, 'auto_result.json'), 'utf8')).status, 'uploaded_draft');
  assert.equal(JSON.parse(fs.readFileSync(path.join(stateDir, 'radio-auto-last.json'), 'utf8')).video.videoId, 'abcDEF12345');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(episodeDir, 'auto_cards.json'), 'utf8')).cards, brief.filter((a) => a.endsWith('.json')));
  assert.equal(sent.length, 1);
  const lines = sent[0].split('\n');
  assert.ok(lines.length >= 3 && lines.length <= 6, sent[0]);
  assert.match(sent[0], /12월 5일 회차/);
  assert.match(sent[0], /비공개 초안/);
  assert.match(sent[0], /https:\/\/studio\.youtube\.com\/video\/abcDEF12345\/edit/);
  assert.match(sent[0], /분량은 42분 07초/);
  assert.match(sent[0], /자동 더빙/);
  assert.doesNotMatch(sent[0], /[·—]/);
  // 기본 경로: 소재는 공용 작업본, 회차는 D: 도구 폴더(없으면 공용 .tmp), 상태는 LOCALAPPDATA.
  const p = resolveRadioAutoPaths({ env: { SYNK_COMMON_REPO: 'C:/common', LOCALAPPDATA: 'C:/la' }, existsSync: () => false });
  assert.equal(p.cardsRoot, path.resolve('C:/common/.tmp/라디오소재'));
  assert.equal(p.episodesRoot, path.resolve('C:/common/.tmp/라디오회차'));
  assert.equal(p.stateDir, path.resolve('C:/la/synk/ops/logs'));
  assert.equal(resolveRadioAutoPaths({ env: { SYNK_COMMON_REPO: 'C:/common' }, existsSync: (f) => f === 'D:/SYNK_tools' }).episodesRoot, path.resolve('D:/SYNK_tools/synkbrief-radio-episodes'));
  assert.equal(resolveRadioAutoPaths({ env: { SYNK_RADIO_ROOT: 'C:/r', SYNK_RADIO_EPISODES_DIR: 'C:/e', SYNK_RADIO_AUTO_STATE_DIR: 'C:/s' } }).episodesRoot, path.resolve('C:/e'));
});

test('AUTO3: 이미 올린 회차는 건너뛰고 --다시면 처음부터 돌며, --미리보기는 아무것도 바꾸지 않고 카드가 없으면 0으로 알린다', async () => {
  const { runAutoEpisode, findUploadedVideo, parseAutoArgs } = await loadAuto();
  const base = dir('auto3');
  const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
  const episodeDir = path.join(base, 'ep');
  const stateDir = path.join(base, 'state');
  const common = { date: '2026-12-05', cardsRoot, episodeDir, stateDir, log: () => {}, renderThumbImpl: async (o) => { touch(o.outPath, 'jpg'); } };
  // 미리 보기: 회차 · 상태 폴더를 만들지 않고 아무것도 부르지 않는다.
  const quiet = fakeRadioRunner(); const sent = [];
  const pv = await runAutoEpisode({ ...common, preview: true, runNode: quiet.runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.equal(pv.code, 0);
  assert.equal(pv.report.status, 'preview');
  assert.equal(pv.report.cards.length, 1);
  assert.equal(quiet.calls.length, 0);
  assert.equal(sent.length, 0);
  assert.equal(fs.existsSync(episodeDir), false);
  assert.equal(fs.existsSync(stateDir), false);
  // 이미 올림: 결과 파일에 영상 ID가 있으면 단계를 하나도 돌리지 않는다.
  touch(path.join(episodeDir, '발행', 'publish-plan.결과.json'), JSON.stringify({ items: { '01-synkbrief-youtube': { state: 'private', id: 'VID00000001', url: 'https://www.youtube.com/watch?v=VID00000001' } } }));
  assert.deepEqual(findUploadedVideo(episodeDir), { videoId: 'VID00000001', url: 'https://www.youtube.com/watch?v=VID00000001', studioUrl: 'https://studio.youtube.com/video/VID00000001/edit', status: 'private', publishedAt: null });
  assert.equal(findUploadedVideo(path.join(base, '없는회차')), null);
  const skip = fakeRadioRunner();
  const done = await runAutoEpisode({ ...common, runNode: skip.runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.equal(done.code, 0);
  assert.equal(done.report.status, 'already_uploaded');
  assert.equal(skip.calls.length, 0);
  assert.match(sent.at(-1), /이미 올라가/);
  // --다시: 브리프를 --덮어쓰기로 다시 쓰고 끝까지 돈다(새 결과로 올린다).
  const again = fakeRadioRunner({ videoId: 'VID00000002' });
  fs.rmSync(path.join(episodeDir, '발행'), { recursive: true });
  touch(path.join(episodeDir, 'brief.json'), JSON.stringify({ corners: [], held: [] }));
  const forced = await runAutoEpisode({ ...common, force: true, runNode: again.runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.equal(forced.code, 0);
  assert.equal(forced.report.status, 'uploaded');
  assert.ok(again.calls[0].includes('--덮어쓰기'));
  assert.equal(forced.report.video.videoId, 'VID00000002');
  // 다시 돌리면(--다시 없이) 이미 올림으로 멈춘다.
  const rerun = fakeRadioRunner();
  assert.equal((await runAutoEpisode({ ...common, runNode: rerun.runNode, skipTelegram: true })).report.status, 'already_uploaded');
  // 브리프가 이미 있고 보류가 없으면 브리프를 다시 쓰지 않는다(재개).
  const resumeDir = path.join(base, 'resume');
  touch(path.join(resumeDir, 'brief.json'), JSON.stringify({ corners: [{ index: 1, motion: '안건 1' }], held: [] }));
  touch(path.join(resumeDir, 'episode_state.json'), JSON.stringify({ corners: [1, 2, 3, 4].map((index) => ({ index, state: 'normalized' })) }));
  const resume = fakeRadioRunner();
  const rr = await runAutoEpisode({ ...common, episodeDir: resumeDir, skipUpload: true, skipTelegram: true, runNode: resume.runNode });
  assert.equal(rr.report.status, 'packaged');
  assert.equal(resume.calls[0][1], '노트북');
  assert.equal(resume.calls.some((c) => c[0].endsWith('sns-발행.js')), false, '--업로드생략이면 발행기를 부르지 않는다');
  // 카드 없음: 0으로 끝내고 알린다(예약 실패 폭주 방지).
  const none = await runAutoEpisode({ ...common, cardsRoot: dir('auto3-none'), episodeDir: path.join(base, 'none'), runNode: fakeRadioRunner().runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.equal(none.code, 0);
  assert.equal(none.report.status, 'no_cards');
  assert.match(sent.at(-1), /카드가 없어/);
  assert.deepEqual(parseAutoArgs(['--날짜', '2026-12-07', '--다시', '--미리보기', '--쇼츠제외']), { date: '2026-12-07', force: true, preview: true, skipShorts: true });
  assert.throws(() => parseAutoArgs(['--공개']), /모르는 인자/);
});

const hasChrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', process.env.CHROME_PATH].filter(Boolean).some((p) => fs.existsSync(p));
const hasPlaywright = (() => { try { require.resolve('playwright'); return true; } catch { return false; } })();
test('AUTO4: renderEpisodeThumb는 1280×720 JPEG(2MB 이하)를 실제로 굽고, 제목의 「| SYNK 브리핑」 꼬리를 뗀다', { skip: !hasChrome || !hasPlaywright }, async () => {
  const { renderEpisodeThumb, imageSize, thumbHeadline, thumbSubtitle, thumbEpisodeLabel, THUMB_MAX_BYTES } = await loadThumb();
  assert.equal(thumbHeadline('AI 기본법, 늦춰야 하나 | SYNK 브리핑 AI 토론 라디오'), 'AI 기본법, 늦춰야 하나');
  assert.equal([...thumbSubtitle('가'.repeat(50))].length, 32);
  assert.equal(thumbEpisodeLabel('2026-12-05'), '2026.12.05');
  const out = path.join(dir('auto4'), 'thumb.jpg');
  const r = await renderEpisodeThumb({ title: '오픈웨이트 모델을 국가 AI 전략의 기반으로 삼아야 하는가 | SYNK 브리핑 AI 토론 라디오', subtitle: '알리바바 Qwen4 공개와 국산 칩 논쟁', episodeId: '2026-12-05', outPath: out });
  const buf = fs.readFileSync(out);
  assert.deepEqual(imageSize(buf), { type: 'jpeg', width: 1280, height: 720 });
  assert.ok(buf.length > 20000 && buf.length <= THUMB_MAX_BYTES, `크기 ${buf.length}`);
  assert.equal(r.bytes, buf.length);
  assert.ok(r.titleLines >= 1 && r.titleLines <= 2);
  assert.ok(r.titleFontPx >= 52 && r.titleFontPx <= 72);
});

// ── 9:16 쇼츠: 하이라이트 훅 · 쇼츠 묶음 · 실사 스튜디오 · 자동 업로드 ──────────────────
test('SH1: selectHighlights는 약한 이어받기 시작을 깎고 완결된 질문 시작을 고르며, 서로 다른 코너에서 먼저 뽑고 corner를 싣는다', () => {
  assert.equal(S.hookStartScore('네, 맞아요.'), -4);
  assert.equal(S.hookStartScore('그러니까 그 부분이 문제라는 거죠, 결국은 말이에요.'), -4);
  assert.equal(S.hookStartScore('결국 비용 문제인 셈이잖아요.'), -4, '짧은 파편 어미');
  assert.equal(S.hookStartScore('짧은 문장.'), -4);
  assert.equal(S.hookStartScore('정부는 AI 기본법 시행을 정말 늦춰야 할까요?'), 2);
  assert.equal(S.hookStartScore('오픈웨이트 모델은 국가 전략의 기반이 되어야 합니다.'), 2);
  assert.equal(S.hookStartScore('오픈웨이트 모델은 국가 전략의 기반이 되어야 하고'), 0);
  // 같은 코너: 맞장구로 시작하는 50초 창보다, 다음 문장의 완결된 질문으로 시작하는 45초 창을 고른다
  const line = (i, text) => ({ speaker: i % 2 ? 'host_right' : 'host_left', startMs: i * 5000, endMs: i * 5000 + 4800, text, corner: 2 });
  const talk = [line(0, '네, 맞아요.'), line(1, '정부는 AI 기본법 시행을 정말 늦춰야 할까요?'), ...[2, 3, 4, 5, 6, 7, 8, 9].map((i) => line(i, '산업 쪽 부담이 크다는 지적이 계속 나오고 있습니다.'))];
  const [best] = S.selectHighlights(talk, { count: 1 });
  assert.deepEqual([best.startMs, best.corner, best.id], [5000, 2, 'hl_1']);
  assert.match(best.text, /^정부는 AI 기본법/);
  // 코너 다양성: 1부가 점수가 가장 높아도 2부 · 3부에 쓸 만한 창이 있으면 하나씩 고른다
  const corner = (index, from, n, alternate) => Array.from({ length: n }, (_, k) => ({ speaker: alternate && k % 2 ? 'host_right' : 'host_left', startMs: (from + k) * 5000, endMs: (from + k) * 5000 + 4800,
    text: `${index}부에서 오가는 이야기 가운데 꽤 중요한 대목 ${k}번입니다.`, corner: index }));
  const ep = [...corner(1, 0, 30, true), ...corner(2, 30, 10, false), ...corner(3, 40, 10, false)];
  assert.deepEqual(S.selectHighlights(ep).map((h) => h.corner), [1, 2, 3]);
  assert.deepEqual(S.selectHighlights(ep.filter((s) => s.corner === 1)).map((h) => h.corner), [1, 1, 1], '한 코너뿐이면 같은 코너에서 차순위');
  // 코너 칸이 없는 옛 문장은 corner: null
  assert.equal(S.selectHighlights(ep.filter((s) => s.corner === 1).map(({ corner: _, ...s }) => s))[0].corner, null);
});

test('SH2: sliceSrt · 쇼츠 문구(로컬 · 허깅페이스) · 쇼츠 발행 묶음 · 발행정보 쇼츠 칸 · 패키지의 본편 시각 링크', async () => {
  const srt = '1\n00:00:00,000 --> 00:00:02,000\n앞\n\n2\n00:00:10,000 --> 00:00:12,500\n가운데\n둘째 줄\n\n3\r\n00:00:20,000 --> 00:00:22,000\r\n뒤\r\n';
  assert.equal(K.sliceSrt(srt, 9, 21), '1\n00:00:01,000 --> 00:00:03,500\n가운데\n둘째 줄\n\n2\n00:00:11,000 --> 00:00:12,000\n뒤\n');
  assert.equal(K.sliceSrt(srt, 30, 40), null);
  assert.equal(K.sliceSrt(srt, 5, 5), null);
  // 로컬 문구: #Shorts 하나, 68자 안, 가운뎃점 · 줄표 없음, 영어 요약에 한글 없음
  const hl = { id: 'hl_1', corner: 2, startSec: 100, endSec: 145, text: '네, 그렇죠. 정부가 AI 기본법 시행을 2년 늦춰야 할까요? 저는 반대합니다.' };
  const cm = { 2: { title: '정책 토론', subtitle: 'AI 기본법 시행 유예 · 찬반 — 산업계와 시민사회의 엇갈린 시선을 놓고 두 진행자가 아주 길게 맞붙는 안건입니다 정말로요' } };
  const fb = T.fallbackShortMeta({ highlight: hl, cornerMeta: cm });
  assert.equal(fb.title, '정부가 AI 기본법 시행을 2년 늦춰야 할까요? #Shorts', '첫 질문을 제목으로');
  const long = T.fallbackShortMeta({ highlight: { ...hl, text: '평범한 이야기입니다.' }, cornerMeta: cm });
  assert.ok(long.title.endsWith(' #Shorts') && long.title.replace(' #Shorts', '').length <= 68, long.title);
  for (const m of [fb, long]) {
    assert.doesNotMatch(`${m.title}${m.summaryKo}${m.summaryEn}`, /[·—–]/);
    assert.doesNotMatch(m.summaryEn, /[가-힣]/);
    assert.ok(m.summaryKo.length <= 120 && m.summaryEn.length <= 160);
    assert.equal((m.title.match(/#Shorts/g) || []).length, 1);
  }
  assert.equal(T.ensureShortsTitle('질문 #shorts #Shorts'), '질문 #Shorts');
  // 허깅페이스 문구: 검사를 지나면 그대로, 원문에 없는 숫자를 지어내면 던진다(부르는 쪽이 로컬 문구로 잇는다)
  const answer = (items) => async () => ({ 답: JSON.stringify({ items }), 비용usd: 0, 모델: '빠름' });
  const good = await T.generateShortsMetaWithHf({ highlights: [hl], cornerMeta: cm, askImpl: answer([{ id: 'hl_1', title: 'AI 기본법 2년 유예, 정말 필요할까', summaryKo: 'AI 기본법 시행을 2년 미룰지 두 진행자가 맞붙습니다.', summaryEn: 'Two hosts debate delaying the AI Basic Act by 2 years.' }]) });
  assert.deepEqual(good.items.map((x) => [x.id, x.title, x.source, x.corner]), [['hl_1', 'AI 기본법 2년 유예, 정말 필요할까 #Shorts', 'hf', 2]]);
  await assert.rejects(T.generateShortsMetaWithHf({ highlights: [hl], askImpl: answer([{ id: 'hl_1', title: 'AI 기본법 5년 유예?', summaryKo: '요약입니다.', summaryEn: 'A summary.' }]) }), /원문에 없는 숫자/);
  await assert.rejects(T.generateShortsMetaWithHf({ highlights: [hl], askImpl: answer([{ id: 'hl_1', title: 'AI 기본법 · 유예', summaryKo: '요약입니다.', summaryEn: 'A summary.' }]) }), /가운뎃점/);
  // 쇼츠 발행 묶음: 원고.json · video.mp4 · subtitles-en.srt, 발행기가 synkbrief-youtube 계정으로 읽는다
  const out = dir('sh2-bundle'), video = path.join(out, 'hl_1.mp4');
  fs.writeFileSync(video, '쇼츠 영상');
  const b = K.buildShortPublishBundle({ outRoot: path.join(out, '발행'), packageId: '02-synkbrief-youtube-hl1', title: fb.title, description: '설명', srtEn: K.sliceSrt(srt, 9, 21), durationSec: 45, videoPath: video, tags: ['Shorts', 'AI'] });
  assert.deepEqual(fs.readdirSync(b.dir).sort(), ['subtitles-en.srt', 'video.mp4', '원고.json']);
  assert.deepEqual(C.readJson(path.join(b.dir, '원고.json')), { id: '02-synkbrief-youtube-hl1', accountKey: 'synkbrief-youtube', brand: 'synkbrief', platform: 'YouTube', format: 'radio-short', title: fb.title, caption: '설명',
    language: 'ko', audioLanguage: 'ko', tags: ['Shorts', 'AI'], alt: [], containsSyntheticMedia: true, durationSec: 45 });
  const accountsFile = path.join(out, 'accounts.json');
  fs.writeFileSync(accountsFile, JSON.stringify({ accounts: { 'synkbrief-youtube': { brand: 'synkbrief', platform: 'youtube', handle: '@synkbrief', publisher: 'direct' } }, policy: {} }));
  const [item] = P.buildPlan({ root: path.join(out, '발행'), accountsFile }).items;
  assert.deepEqual([item.accountKey, item.format, item.errors, item.subtitles.length, item.thumbnail, item.containsSyntheticMedia], ['synkbrief-youtube', 'radio-short', [], 1, null, true]);
  K.buildShortPublishBundle({ outRoot: path.join(out, '발행'), packageId: '02-synkbrief-youtube-hl1', title: fb.title, description: '설명', durationSec: 45, videoPath: video, draft: true, draftReasons: ['main_draft'] });
  assert.deepEqual([fs.existsSync(path.join(b.dir, 'subtitles-en.srt')), fs.existsSync(path.join(b.dir, '이전_subtitles-en.srt')), C.readJson(path.join(b.dir, '원고.json')).draftReasons], [false, true, ['main_draft']], '옛 영어 자막은 비켜 둔다');
  for (const bad of [{ durationSec: 61 }, { title: '' }, { title: 'x'.repeat(101) }, { packageId: '02-other' }, { videoPath: path.join(out, '없음.mp4') }]) {
    assert.throws(() => K.buildShortPublishBundle({ outRoot: path.join(out, '발행'), packageId: '02-synkbrief-youtube-hl1', title: 't', description: 'd', durationSec: 45, videoPath: video, ...bad }), (e) => e.code === 'BUNDLE_INVALID', JSON.stringify(bad));
  }
  // 발행정보: 본편 문구와 영어는 그대로 두고 비어 있는 쇼츠 칸만 채운다
  const ep = dir('sh2-info');
  const put = (f, v) => { fs.mkdirSync(path.dirname(path.join(ep, f)), { recursive: true }); fs.writeFileSync(path.join(ep, f), typeof v === 'string' ? v : JSON.stringify(v)); };
  const info = { title: '기존 제목', intro: '기존 소개', chapters: '00:00 A', en: { title: 'Old', intro: '', chapters: '00:00 A' } };
  put('발행정보.json', info);
  put('youtube_chapters.txt', '00:00 A\n10:00 B\n20:00 C');
  put('brief.json', { corners: [{ index: 1, motion: '오픈웨이트를 국가 전략으로 삼아야 하나' }, { index: 2, motion: 'AI 기본법 시행을 늦춰야 하나' }] });
  put('chapters.json', { corners: [{ index: 1, title: '산업 토론', audioStartSec: 0 }, { index: 2, title: '정책 토론', audioStartSec: 600 }] });
  put('highlights.json', [{ id: 'hl_1', startSec: 10, endSec: 55, text: '오픈웨이트 모델을 국가 전략으로 삼는 게 맞을까요? 저는 찬성합니다.', corner: 1 }, { id: 'hl_2', startSec: 700, endSec: 745, text: '평범한 이야기입니다.' }]);
  assert.equal(await cli(['발행정보', ep]), 0);
  const filled = C.readJson(path.join(ep, '발행정보.json'));
  assert.deepEqual({ ...filled, shorts: undefined }, { ...info, shorts: undefined }, '본편 문구는 그대로');
  assert.deepEqual(filled.shorts.map((s) => [s.id, s.corner, s.startSec, s.endSec]), [['hl_1', 1, 10, 55], ['hl_2', 2, 700, 745]], '코너 번호가 없으면 시각으로 찾는다');
  assert.equal(filled.shorts[0].title, '오픈웨이트 모델을 국가 전략으로 삼는 게 맞을까요? #Shorts');
  assert.equal(filled.shorts[1].title, 'AI 기본법 시행을 늦춰야 하나 #Shorts');
  const before = fs.readFileSync(path.join(ep, '발행정보.json'), 'utf8');
  assert.equal(await cli(['발행정보', ep]), 0);
  assert.equal(fs.readFileSync(path.join(ep, '발행정보.json'), 'utf8'), before, '채운 쇼츠 칸은 다시 쓰지 않는다');

  // 패키지: 렌더된 쇼츠마다 02~ 묶음을 만들고, 본편 영상 ID가 있으면 인트로만큼 민 시각 링크를 넣는다
  const p = packageEp('sh2-package');
  p.put('render/episode_16x9.meta.json', { ...p.files['render/episode_16x9.meta.json'], introOffsetSec: 6.75 });
  p.put('highlights.json', [{ id: 'hl_1', startSec: 0.5, endSec: 40.5, text: '오픈웨이트를 써야 할까요?', corner: 1 }]);
  p.put('shorts/hl_1.mp4', '쇼츠 hl_1');
  p.put('shorts/hl_1_render_manifest.json', '{"mode":"9x16"}');
  const m1 = C.sha256('{"mode":"9x16"}');
  p.put('shorts/shorts.json', [{ id: 'hl_1', manifestPath: 'shorts/hl_1_render_manifest.json', manifestSha256: m1, publishBlockedReason: null, startSec: 0.5, endSec: 40.5, durationSec: 40, corner: 1 }]);
  p.put('shorts/hl_1.meta.json', { manifestSha256: m1, mp4Sha256: C.sha256('쇼츠 hl_1'), durationSec: 40.02 });
  assert.equal(await cli(['패키지', p.d, '--쇼츠제외']), 0);
  assert.equal(fs.existsSync(path.join(p.d, '발행', '02-synkbrief-youtube-hl1')), false, '--쇼츠제외');
  assert.equal(await cli(['패키지', p.d]), 0);
  const short = () => C.readJson(path.join(p.d, '발행', '02-synkbrief-youtube-hl1', '원고.json'));
  assert.match(short().caption, /풀버전 토론은 @synkbrief 채널 본편에서 보실 수 있습니다\./);
  assert.deepEqual([short().durationSec, short().title, short().format, short().draft], [40.02, '오픈웨이트를 써야 할까요? #Shorts', 'radio-short', undefined]);
  assert.match(short().caption, /#Shorts #SYNK브리핑 #AI #AI트렌드$/);
  assert.equal(fs.readFileSync(path.join(p.d, '발행', '02-synkbrief-youtube-hl1', 'subtitles-en.srt'), 'utf8'), '1\n00:00:00,000 --> 00:00:00,500\na\n');
  assert.ok(fs.existsSync(path.join(p.d, 'shorts', 'hl_1_ko.srt')), '한국어 조각은 보관용');
  p.put('발행/publish-plan.결과.json', { items: { '01-synkbrief-youtube': { state: 'private', id: 'MAINvid0001' } } });
  assert.equal(await cli(['패키지', p.d]), 0);
  assert.match(short().caption, /풀버전 본편 보기: https:\/\/www\.youtube\.com\/watch\?v=MAINvid0001&t=7s/);
  assert.equal(await cli(['패키지', p.d, '--본편영상ID', 'OTHERvid002']), 0);
  assert.match(short().caption, /watch\?v=OTHERvid002&t=7s/);
  await assert.rejects(cli(['패키지', p.d, '--본편영상ID', 'bad id!']), /본편영상ID/);
  assert.doesNotMatch(short().caption, /[·—]/);
  // 렌더 기록과 영상이 어긋나면 묶지 않는다
  p.put('shorts/hl_1.mp4', '바뀐 영상');
  fs.rmSync(path.join(p.d, '발행', '02-synkbrief-youtube-hl1'), { recursive: true });
  assert.equal(await cli(['패키지', p.d]), 0);
  assert.equal(fs.existsSync(path.join(p.d, '발행', '02-synkbrief-youtube-hl1')), false);
  // 사실 불일치가 쇼츠 구간에 걸리면 쇼츠도 초안
  p.put('shorts/hl_1.mp4', '쇼츠 hl_1');
  p.put('fact_mismatch.json', { hasFactMismatch: true, episodeWavSha256: p.files['chapters.json'].episodeWavSha256, mismatches: [{ type: 'number', startMs: 1000, endMs: 2000 }] });
  assert.equal(await cli(['패키지', p.d, '--초안']), 0);
  assert.deepEqual(short().draftReasons, ['main_draft', 'fact_mismatch']);
});

test('SH3: buildStudioConfig9x16 · 9:16 studio3d 쇼츠 명세 · 쇼츠 장작불과 페이드 렌더 · 같은 조건은 건너뛴다', async () => {
  const posix = (p) => path.resolve(p).split(path.sep).join('/');
  const assets = { files: { plate9x16Left: 'D:/s/plate_9x16_left.jpg', plate9x16Right: 'D:/s/plate_9x16_right.jpg', plate9x16Shared: 'D:/s/plate_9x16_shared.jpg', led9x16Left: 'D:/s/led_9x16_left.png', led9x16Right: null },
    layout9x16: { oledRect: [61.86, 231.04, 956.28, 537.91], ledLeftRect: [18, 1300, 400, 300], ledRightRect: [600, 1300, 400, 300] } };
  assert.deepEqual(I.buildStudioConfig9x16(assets), { theme: 'studio3d', plateLeft: posix('D:/s/plate_9x16_left.jpg'), plateRight: posix('D:/s/plate_9x16_right.jpg'),
    plateShared: posix('D:/s/plate_9x16_shared.jpg'), oledRect: [62, 231, 956, 538], ledLeft: posix('D:/s/led_9x16_left.png'), ledLeftRect: [18, 1300, 400, 300] });
  assert.equal(I.buildStudioConfig9x16({ ...assets, layout9x16: null }), null);
  assert.equal(I.buildStudioConfig9x16({ ...assets, files: { ...assets.files, plate9x16Shared: null } }), null);
  // 경로 해석기: 9:16 파일은 선택이라 없어도 ok를 깨지 않고, 배치 JSON은 읽어서 싣는다
  const { resolveStudioAssets, STUDIO_FILES } = await import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', '스튜디오', '경로.mjs')).href);
  for (const k of ['plate9x16Left', 'plate9x16Right', 'plate9x16Shared', 'led9x16Left', 'led9x16Right', 'layout9x16']) assert.equal(STUDIO_FILES[k].required, false, k);
  const studioDir = dir('sh3-studio');
  for (const { file } of Object.values(STUDIO_FILES)) if (!/9x16|dolly_wide|fireplace_loop/.test(file)) fs.writeFileSync(path.join(studioDir, file), file.endsWith('.json') ? '{"oledRect":[1,2,3,4]}' : 'x');
  const only = (p) => p.startsWith(studioDir) && fs.existsSync(p);
  const noVertical = resolveStudioAssets({ dir: studioDir, env: {}, existsSync: only });
  assert.deepEqual([noVertical.ok, noVertical.layout9x16], [true, null]);
  fs.writeFileSync(path.join(studioDir, 'studio_layout_9x16.json'), '{"oledRect":[62,231,956,538]}');
  assert.deepEqual(resolveStudioAssets({ dir: studioDir, env: {}, existsSync: only }).layout9x16, { oledRect: [62, 231, 956, 538] });

  // 9:16 쇼츠 명세: studio를 주면 요점 · 출처 · studio를 싣고 검사를 지난다. 없으면 예전 평면 9:16 그대로
  const ep = dir('sh3-manifest');
  tone(path.join(ep, 'episode_full.wav'), { sec: 40, freq: 220 });
  const args = { episodeDir: ep, highlight: { id: 'hl_1', startSec: 1, endSec: 39 }, sentences: [], cuesKo: [{ startMs: 2000, endMs: 3000, text: '자막', speaker: 'host_left' }],
    chapters: { corners: [{ index: 1, title: '브리핑', audioStartSec: 0 }] }, cornerMeta: { 1: { subtitle: '안건', keyPoints: ['요점 하나'], sourceNote: '출처: 과기정통부' } } };
  const studio9 = I.buildStudioConfig9x16(assets);
  const withStudio = K.buildShortsManifest({ ...args, studio: studio9 }).manifest;
  assert.deepEqual([withStudio.studio, withStudio.chapters[0].keyPoints, withStudio.chapters[0].sourceNote, withStudio.hardsubs.length], [studio9, ['요점 하나'], '출처: 과기정통부', 1]);
  assert.deepEqual(K.validateRenderManifest(withStudio), []);
  const classic = K.buildShortsManifest(args).manifest;
  assert.deepEqual([('studio' in classic), ('keyPoints' in classic.chapters[0])], [false, false]);

  // 쇼츠 렌더: studio3d 쇼츠는 순수 목소리로 몸통 → 장작불(페이드) → 영상 복사 합본, 임시 파일은 치우고 지문을 남긴다
  const e = renderEp('sh3-render', ['hl_1']), bin = fakeBin();
  tone(e.at('shorts', 'hl_1.wav'), { sec: 1, freq: 300 });
  C.writeJsonAtomic(e.at('shorts', 'hl_1_render_manifest.json'), { mode: '9x16', audioWavPath: 'hl_1.wav', studio: studioCfg() });
  C.writeJsonAtomic(e.at('shorts', 'shorts.json'), [{ id: 'hl_1', manifestPath: 'shorts/hl_1_render_manifest.json', episodeWavSha256: e.sha, manifestSha256: C.sha256File(e.at('shorts', 'hl_1_render_manifest.json')) }]);
  const calls = [];
  const hooks = {
    mixHearthImpl: (o) => { calls.push(['hearth', o]); fs.writeFileSync(o.outWav, 'master'); },
    spliceImpl: (o) => { calls.push(['splice', o]); for (const f of [o.bodyMp4, o.audioWav]) assert.ok(fs.existsSync(f), f); fs.writeFileSync(o.outMp4, 'short final'); return { videoEncoder: 'copy', durationSec: 45 }; },
    studioAssetsImpl: () => ({ files: { fireplace: 'D:/s/fireplace_pd.flac' } }),
  };
  const run = (over = {}) => { calls.length = 0; const f = fakeRender(); const r = R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: f.spawnImpl, preview: false, ...hooks, ...over }); return { r, outs: f.calls.map((c) => c.args[c.args.indexOf('--out') + 1]), steps: calls.map((c) => c[0]) }; };
  const first = run();
  assert.deepEqual(first.outs, [e.at('render', 'episode_16x9.mp4'), e.at('shorts', 'hl_1.body.tmp.mp4')].map(tmpOut));
  assert.deepEqual(first.steps, ['hearth', 'splice']);
  const [hearth, splice] = calls.map((c) => c[1]);
  assert.deepEqual([hearth.voiceWav, hearth.introIdentWav, hearth.introOffsetSec, hearth.fadeInSec, hearth.fadeOutSec, hearth.outWav, hearth.fireplacePath],
    [e.at('shorts', 'hl_1.wav'), null, 0, 0.08, 0.25, e.at('shorts', 'hl_1.master.tmp.wav'), 'D:/s/fireplace_pd.flac']);
  assert.deepEqual([splice.introMp4, splice.bodyMp4, splice.audioWav, splice.outMp4], [null, e.at('shorts', 'hl_1.body.tmp.mp4'), e.at('shorts', 'hl_1.master.tmp.wav'), e.at('shorts', 'hl_1.final.tmp.mp4')]);
  assert.equal(fs.readFileSync(e.at('shorts', 'hl_1.mp4'), 'utf8'), 'short final');
  const meta = C.readJson(e.at('shorts', 'hl_1.meta.json'));
  assert.deepEqual([meta.episodeWavSha256, meta.manifestSha256, meta.mp4Sha256, meta.hearthMixed, meta.durationSec, meta.studioTheme], [e.sha, C.sha256File(e.at('shorts', 'hl_1_render_manifest.json')), C.sha256File(e.at('shorts', 'hl_1.mp4')), true, 45, 'studio3d']);
  assert.match(meta.renderOptionsKey, /^[0-9a-f]{64}$/);
  assert.deepEqual(fs.readdirSync(e.at('shorts')).filter((f) => f.includes('.tmp')), [], '임시 파일은 모두 치운다');
  assert.equal(C.readJson(e.at('shorts', 'render_results.json'))[0].hearthMixed, true);
  // 같은 조건이면 건너뛰고, --덮어쓰기 · 장작불 끔 · 영상 바뀜이면 다시 굽는다
  const same = run();
  assert.deepEqual([same.outs.length, same.steps, same.r.shorts[0].skipped], [0, [], true]);
  assert.deepEqual(run({ overwrite: true }).steps, ['hearth', 'splice']);
  const off = run({ withHearth: false });
  assert.deepEqual([off.steps, off.outs], [[], [e.at('shorts', 'hl_1.mp4')].map(tmpOut)]);
  assert.equal(C.readJson(e.at('shorts', 'hl_1.meta.json')).hearthMixed, false);
  fs.writeFileSync(e.at('shorts', 'hl_1.mp4'), '바뀜');
  assert.equal(run({ withHearth: false }).outs.length, 1);
  // 가짜 렌더에서 장작불 훅이 없으면 장작불을 켜지 않는다(실제 소리 파일을 찾지 않는다)
  const { mixHearthImpl: _m, ...noHook } = hooks;
  assert.equal(R.renderEpisode({ episodeDir: e.d, bin, spawnImpl: fakeRender().spawnImpl, preview: false, overwrite: true, ...noHook }).shorts[0].hearthMixed, false);
  // 실패하면 옛 쇼츠와 meta는 그대로
  const kept = [fs.readFileSync(e.at('shorts', 'hl_1.mp4'), 'utf8'), fs.readFileSync(e.at('shorts', 'hl_1.meta.json'), 'utf8')];
  assert.throws(() => run({ overwrite: true, spliceImpl: () => { throw new Error('합본 실패'); } }), /합본 실패/);
  assert.deepEqual([fs.readFileSync(e.at('shorts', 'hl_1.mp4'), 'utf8'), fs.readFileSync(e.at('shorts', 'hl_1.meta.json'), 'utf8')], kept);
  assert.deepEqual(fs.readdirSync(e.at('shorts')).filter((f) => f.includes('.tmp')), []);
});

test('SH3b: mixHearthMaster의 쇼츠 페이드는 길이를 바꾸지 않고 앞머리와 끝을 0 가까이에서 맺는다', { skip: !hasFfmpeg }, async () => {
  const { mixHearthMaster } = await import(require('node:url').pathToFileURL(path.join(REPO, 'tools', '라디오제작', '스튜디오', 'hearth_audio.mjs')).href);
  const d = dir('sh3b');
  const voice = tone(path.join(d, 'voice.wav'), { sec: 3, freq: 440, amp: 0.5 });
  const fire = tone(path.join(d, 'fire.wav'), { sec: 10, freq: 90, amp: 0.2 });
  const outWav = path.join(d, 'master.wav');
  const r = mixHearthMaster({ voiceWav: voice, fireplacePath: fire, introIdentWav: null, outWav, seamlessLoop: false, fadeInSec: 0.08, fadeOutSec: 0.25 });
  assert.equal(r.samples, 3 * 48000);
  assert.equal(C.readWavInfo(outWav).totalSamples, 3 * 48000);
  const buf = fs.readFileSync(outWav), dataAt = buf.indexOf('data') + 8;
  const rms = (from, n) => { let sum = 0; for (let i = from; i < from + n; i += 1) sum += buf.readInt16LE(dataAt + i * 4) ** 2; return Math.sqrt(sum / n); };
  const middle = rms(72000, 4800);
  assert.ok(middle > 1000, `가운데 ${middle}`);
  assert.ok(rms(0, 480) < middle * 0.2, `앞 10ms ${rms(0, 480)} / 가운데 ${middle}`);
  assert.ok(rms(3 * 48000 - 480, 480) < middle * 0.1, `끝 10ms ${rms(3 * 48000 - 480, 480)} / 가운데 ${middle}`);
  // 페이드를 주지 않으면 끝이 그대로 살아 있다(기본값 0은 예전 마스터와 같다)
  const plainWav = path.join(d, 'plain.wav');
  mixHearthMaster({ voiceWav: voice, fireplacePath: fire, introIdentWav: null, outWav: plainWav, seamlessLoop: false });
  const pb = fs.readFileSync(plainWav), pAt = pb.indexOf('data') + 8;
  let sum = 0; for (let i = 3 * 48000 - 480; i < 3 * 48000; i += 1) sum += pb.readInt16LE(pAt + i * 4) ** 2;
  assert.ok(Math.sqrt(sum / 480) > middle * 0.5, '페이드 없으면 끝이 줄지 않는다');
});

/** 쇼츠까지 흉내 내는 가짜 index.mjs · sns-발행.js: 렌더가 쇼츠 세 편을 남기고, 패키지가 묶음을 만들며, quota에 든 항목은 할당량 초과로 실패한다. */
function fakeShortsRunner({ videoId = 'MAINvid0001', quota = new Set(), skipShorts = new Set() } = {}) {
  const base = fakeRadioRunner({ videoId });
  const calls = [];
  const runNode = (script, args) => {
    if (script.endsWith('sns-발행.js')) {
      calls.push([script, ...args]);
      const [op, plan] = args;
      const only = args.includes('--항목') ? args[args.indexOf('--항목') + 1].split(',') : null;
      if (op === '--준비') {
        const root = args[args.indexOf('--묶음') + 1], out = args[args.indexOf('--출력') + 1];
        const items = fs.readdirSync(root).filter((n) => /^\d{2}-synkbrief-youtube/.test(n)).sort()
          .map((id) => ({ id, errors: fs.existsSync(path.join(root, id, 'video.mp4')) ? [] : ['video.mp4 없음'] }));
        touch(out, JSON.stringify({ items }));
        return { status: items.some((x) => x.errors.length) ? 2 : 0, stdout: '', stderr: '' };
      }
      if (op === '--발행') {
        const file = plan.replace(/\.json$/, '.결과.json');
        const result = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { schema: 'synk-sns-publish-result/v1', items: {} };
        for (const id of only || ['01-synkbrief-youtube']) {
          if (quota.has(id)) return { status: 1, stdout: '', stderr: '\n❌ YouTube 업로드 시작 실패 403: The request cannot be completed because you have exceeded your quota.\n' };
          const vid = id === '01-synkbrief-youtube' ? videoId : `SHORT${id.slice(-3)}vid`;
          result.items[id] = { state: 'private', id: vid, url: `https://www.youtube.com/watch?v=${vid}` };
          touch(file, JSON.stringify(result));
        }
      }
      return { status: 0, stdout: '', stderr: '' };
    }
    const r = base.runNode(script, args);
    calls.push([script, ...args]);
    const [cmd] = args, ep = args[1];
    if (cmd === '렌더' && !args.includes('--쇼츠제외')) {
      touch(path.join(ep, 'shorts', 'shorts.json'), JSON.stringify([1, 2, 3].map((n) => ({ id: `hl_${n}` }))));
      for (const n of [1, 2, 3]) touch(path.join(ep, 'shorts', `hl_${n}.mp4`), 'mp4');
    }
    if (cmd === '패키지') {
      touch(path.join(ep, '발행', '01-synkbrief-youtube', '원고.json'), JSON.stringify({ id: '01-synkbrief-youtube', ...(args.includes('--초안') ? { draft: true, draftReasons: ['fact_mismatch'] } : {}) }));
      touch(path.join(ep, '발행', '01-synkbrief-youtube', 'video.mp4'), 'main');
      if (!args.includes('--쇼츠제외')) {
        const vid = args.includes('--본편영상ID') ? args[args.indexOf('--본편영상ID') + 1] : null;
        const packaged = [];
        for (const n of [1, 2, 3]) {
          const id = `0${n + 1}-synkbrief-youtube-hl${n}`;
          if (skipShorts.has(id)) continue;
          touch(path.join(ep, '발행', id, '원고.json'), JSON.stringify({ id, caption: vid ? `https://www.youtube.com/watch?v=${vid}&t=${n * 100}s` : '채널 본편' }));
          touch(path.join(ep, '발행', id, 'video.mp4'), 'short');
          packaged.push(id);
        }
        // index.mjs처럼 이번에 실제로 묶은 쇼츠와 건너뛴 쇼츠를 남긴다.
        touch(path.join(ep, '발행', 'shorts_packaged.json'), JSON.stringify({ schema: 'synkbrief-shorts-packaged/v1', mainVideoId: vid, packaged,
          skipped: [...skipShorts].map((id) => ({ id: `hl_${id.slice(-1)}`, packageId: id, reason: 'manifest_mismatch' })) }));
      }
    }
    return r;
  };
  return { calls, runNode };
}
const autoSeq = (calls) => calls.map((c) => (c[0].endsWith('index.mjs') ? [c[1], ...c.slice(2).filter((a) => a.startsWith('--'))].join(' ') : `발행 ${c[1]}${c.includes('--항목') ? ` ${c[c.indexOf('--항목') + 1]}` : ''}`));

test('SH4: 자동실행은 본편을 먼저 올려 받은 ID로 쇼츠 링크를 심고, 쇼츠를 하나씩 비공개로 올리며, 할당량 초과는 남겨 다음 실행에 잇는다', async () => {
  const { runAutoEpisode, findUploadedItems, formatTelegramSummary, pendingShortPackages } = await loadAuto();
  const base = dir('sh4');
  const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
  const episodeDir = path.join(base, 'ep'), stateDir = path.join(base, 'state');
  const common = { date: '2026-12-05', cardsRoot, episodeDir, stateDir, log: () => {}, renderThumbImpl: async (o) => { touch(o.outPath, 'jpg'); } };
  const sent = [];
  // 1회차: 셋째 쇼츠에서 할당량 초과 → 본편 · 쇼츠 둘은 남기고 0으로 끝낸다
  const quota = new Set(['04-synkbrief-youtube-hl3']);
  const one = fakeShortsRunner({ quota });
  const r1 = await runAutoEpisode({ ...common, runNode: one.runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.equal(r1.code, 0);
  assert.equal(r1.report.status, 'uploaded_partial_shorts');
  assert.deepEqual([r1.report.shortsQuotaDeferred, r1.report.pendingShorts, r1.report.shorts.map((x) => x.id), r1.report.video.videoId],
    [true, ['04-synkbrief-youtube-hl3'], ['02-synkbrief-youtube-hl1', '03-synkbrief-youtube-hl2'], 'MAINvid0001']);
  assert.deepEqual(autoSeq(one.calls).slice(-11), [
    '렌더', '패키지 --썸네일', '발행 --준비', '발행 --승인 01-synkbrief-youtube', '발행 --발행 01-synkbrief-youtube',
    '패키지 --본편영상ID --썸네일', '발행 --준비', '발행 --승인 02-synkbrief-youtube-hl1,03-synkbrief-youtube-hl2,04-synkbrief-youtube-hl3',
    '발행 --발행 02-synkbrief-youtube-hl1', '발행 --발행 03-synkbrief-youtube-hl2', '발행 --발행 04-synkbrief-youtube-hl3',
  ]);
  const pkg2 = one.calls.find((c) => c.includes('--본편영상ID'));
  assert.equal(pkg2[pkg2.indexOf('--본편영상ID') + 1], 'MAINvid0001', '본편 영상 ID를 쇼츠 묶음에 넘긴다');
  assert.match(C.readJson(path.join(episodeDir, '발행', '02-synkbrief-youtube-hl1', '원고.json')).caption, /watch\?v=MAINvid0001&t=100s/);
  assert.equal(one.calls.some((c) => c.includes('--공개')), false, '--공개는 절대 부르지 않는다');
  assert.equal(sent.length, 1);
  assert.match(sent[0], /쇼츠 2편도 비공개로/);
  assert.match(sent[0], /https:\/\/studio\.youtube\.com\/video\/SHORThl1vid\/edit/);
  assert.match(sent[0], /남은 쇼츠 1편은 다음 실행 때 이어서/);
  assert.match(sent[0], /https:\/\/studio\.youtube\.com\/video\/MAINvid0001\/edit/);
  assert.doesNotMatch(sent[0], /[·—]/);
  assert.deepEqual(pendingShortPackages(episodeDir), ['04-synkbrief-youtube-hl3']);
  // 2회차: 본편은 이미 올라가 있으니 제작 단계 없이 남은 쇼츠만 잇는다
  quota.clear();
  const two = fakeShortsRunner({ quota });
  const r2 = await runAutoEpisode({ ...common, runNode: two.runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.deepEqual([r2.code, r2.report.status], [0, 'shorts_resumed']);
  assert.deepEqual(autoSeq(two.calls), ['발행정보 --자동번역', '패키지 --본편영상ID --썸네일', '발행 --준비', '발행 --승인 04-synkbrief-youtube-hl3', '발행 --발행 04-synkbrief-youtube-hl3']);
  assert.equal(findUploadedItems(episodeDir).shorts.length, 3);
  assert.match(sent.at(-1), /남아 있던 쇼츠만/);
  assert.doesNotMatch(sent.at(-1), /[·—]/);
  // 3회차: 본편과 쇼츠가 모두 올라가 있으면 아무것도 부르지 않는다
  const three = fakeShortsRunner();
  const r3 = await runAutoEpisode({ ...common, runNode: three.runNode, skipTelegram: true });
  assert.deepEqual([r3.report.status, three.calls.length, r3.report.shorts.length], ['already_uploaded', 0, 3]);
  // --쇼츠제외면 렌더된 쇼츠가 있어도 본편만 본다(예전 흐름)
  const off = fakeShortsRunner();
  const ro = await runAutoEpisode({ ...common, episodeDir: path.join(base, 'ep-off'), skipShorts: true, runNode: off.runNode, skipTelegram: true });
  assert.equal(ro.report.status, 'uploaded');
  // 패키지가 남긴 쇼츠 묶음이 발행/에 있으니 본편 항목만 승인 · 발행한다(쇼츠가 본편 차례에 섞여 올라가지 않는다).
  assert.deepEqual(autoSeq(off.calls).slice(-4), ['패키지 --썸네일', '발행 --준비', '발행 --승인 01-synkbrief-youtube', '발행 --발행 01-synkbrief-youtube']);
  assert.deepEqual(Object.keys(C.readJson(path.join(base, 'ep-off', '발행', 'publish-plan.결과.json')).items), ['01-synkbrief-youtube']);
  // 미리 보기는 쇼츠 현황도 보이고 아무것도 부르지 않는다
  const logs = [], quiet = fakeShortsRunner();
  const pv = await runAutoEpisode({ ...common, preview: true, log: (x) => logs.push(x), runNode: quiet.runNode });
  assert.deepEqual([pv.report.status, quiet.calls.length], ['preview', 0]);
  assert.ok(logs.some((l) => /쇼츠 3\/3편 올림/.test(l)), logs.join('\n'));
  // 보고문: 쇼츠가 없으면 예전 꼴(6줄 이하), 쇼츠가 있으면 본편 아래에 쇼츠 링크를 붙인다
  const plain = formatTelegramSummary({ status: 'uploaded', date: '2026-12-05', title: 't', durationSec: 2527, video: { videoId: 'V1' } });
  assert.ok(plain.split('\n').length <= 6 && !/쇼츠/.test(plain));
  const withShorts = formatTelegramSummary({ status: 'uploaded', date: '2026-12-05', title: 't', durationSec: 2527, video: { videoId: 'V1' }, shorts: [{ videoId: 'S1' }, { videoId: 'S2' }, { videoId: 'S3' }] });
  assert.match(withShorts, /본편은 스튜디오에서 검토해 주세요: https:\/\/studio\.youtube\.com\/video\/V1\/edit\n쇼츠 3편도 비공개로 올려 두었어요/);
  assert.match(withShorts, /쇼츠 3편: https:\/\/studio\.youtube\.com\/video\/S3\/edit/);
  assert.match(withShorts, /자동 더빙/);
  assert.doesNotMatch(withShorts, /[·—]/);
});

test('SH4b: 저장소 밖 회차는 묶음과 지난 결과를 스테이징해 올린 항목을 건너뛰고, 올린 영상은 스테이징에서 지운다', async () => {
  const { runAutoEpisode, stageRootOf } = await loadAuto();
  const outside = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sh4b-'));
  const realEp = path.join(outside, `ep-${process.pid}`);
  const publishRoot = stageRootOf('2026-12-05', realEp);
  try {
    const base = dir('sh4b');
    const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
    const fake = fakeShortsRunner();
    const r = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir: realEp, stateDir: path.join(base, 'state'), log: () => {}, renderThumbImpl: async (o) => { touch(o.outPath, 'jpg'); }, runNode: fake.runNode, skipTelegram: true });
    assert.deepEqual([r.code, r.report.status, r.report.shorts.length], [0, 'uploaded', 3]);
    const prep = fake.calls.filter((c) => c[1] === '--준비');
    assert.deepEqual(prep.map((c) => c[c.indexOf('--묶음') + 1]), [publishRoot, publishRoot]);
    // 결과는 회차 폴더로 되돌려 적고, 쇼츠 차례에는 이미 올린 본편 영상을 다시 옮기지 않는다
    const result = C.readJson(path.join(realEp, '발행', 'publish-plan.결과.json'));
    assert.deepEqual(Object.keys(result.items).sort(), ['01-synkbrief-youtube', '02-synkbrief-youtube-hl1', '03-synkbrief-youtube-hl2', '04-synkbrief-youtube-hl3']);
    assert.equal(fs.existsSync(path.join(publishRoot, '01-synkbrief-youtube', 'video.mp4')), false);
    for (const n of [1, 2, 3]) assert.equal(fs.existsSync(path.join(publishRoot, `0${n + 1}-synkbrief-youtube-hl${n}`, 'video.mp4')), false, `hl${n}`);
    assert.ok(fs.existsSync(path.join(realEp, '발행', '02-synkbrief-youtube-hl1', 'video.mp4')), '회차 폴더의 원본은 그대로');
  } finally {
    fs.rmSync(publishRoot, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('QA1205-1: 테라 · 기가 · 메가 · 킬로를 trillion · billion · million · thousand로 옮겨도 숫자가 빠졌다고 하지 않는다', async () => {
  const L = await loadHf();
  const types = (ko, en) => L.evaluateEnglishSubtitles([ko], [en]).issues.map((x) => x.type);
  for (const en of ['A 2.74 trillion parameter model', 'A 2.74T parameter model', 'A 2.74 parameter model']) assert.deepEqual(types('2.74 테라 파라미터 모델이에요', en), [], en);
  assert.deepEqual(types('30기가 메모리', 'It uses 30 billion bytes of memory'), []);
  assert.deepEqual(types('5메가 파일', 'A 5 million byte file'), []);
  assert.deepEqual(types('2.74 테라 파라미터 모델이에요', 'A 3.1 trillion parameter model'), ['number_missing'], '다른 수는 여전히 잡는다');
});

test('QA1205-2: 길어도 「…거요.」로 시작하면 깎고, 「…건요.」로 끝나는 창은 끝 가점 대신 감점한다', () => {
  assert.equal(S.hookStartScore('폰이나 태블릿에서 완전 오프라인으로 작동한다는 거요.'), -4, '29자 거요 조각');
  assert.equal(S.hookStartScore('그게 결국 이 모델을 쓰는 가장 큰 이유가 되는 셈이잖아요.'), -4);
  assert.equal(S.hookStartScore('오픈웨이트 모델은 국가 전략의 기반이 되어야 합니다.'), 2, '완결 선언은 그대로');
  const lead = { startMs: 0, endMs: 20000, speaker: 'host_left', text: '구글이 새 오픈 모델을 내놓았습니다. 정말 놀라운 일이에요.', corner: 1 };
  const mid = { startMs: 20000, endMs: 40000, speaker: 'host_right', text: '그 모델은 폰에서도 아주 잘 돌아갑니다.', corner: 1 };
  const teaser = { startMs: 40000, endMs: 45000, speaker: 'host_left', text: '그런데 더 놀라운 건요.', corner: 1 };
  const closed = { startMs: 45000, endMs: 52000, speaker: 'host_left', text: '메모리도 아주 적게 씁니다.', corner: 1 };
  const [best] = S.selectHighlights([lead, mid, teaser, closed], { count: 1, minSec: 35, maxSec: 55, targetSec: 45 });
  assert.equal(best.endMs, 52000, '건요로 끊긴 45초보다 완결된 52초에서 끊는다');
});

test('QA1205-3: 쇼츠 경계를 걸친 첫 · 끝 자막은 앞 문장 끝과 다음 문장 시작을 덜어 낸다', () => {
  const ep = dir('short-trim');
  tone(path.join(ep, 'episode_full.wav'), { sec: 120, freq: 200 });
  const highlight = { id: 'hl_1', startSec: 45, endSec: 90, text: '만약 누군가 이 모델을 묻는다면 저는 바로 추천해요. 그만큼 확실히 끝났어요.' };
  const cuesKo = [
    { startMs: 44000, endMs: 48000, text: '환영합니다. 만약 누군가 이 모델을', lines: ['환영합니다. 만약 누군가', '이 모델을'], speaker: 'host_left' },
    { startMs: 60000, endMs: 64000, text: '가운데 자막', speaker: 'host_left' },
    { startMs: 87000, endMs: 92000, text: '확실히 끝났어요. 그럼 다음 소식', speaker: 'host_right' },
  ];
  const s = K.buildShortsManifest({ episodeDir: ep, highlight, sentences: [sent(45, '만약 누군가'), sent(70, '끝났어요')], cuesKo, speakerSegments: [{ startSec: 0, endSec: 200, speaker: 'host_left' }], assets: [] });
  assert.deepEqual(s.manifest.hardsubs.map((h) => h.text), ['만약 누군가\n이 모델을', '가운데 자막', '확실히 끝났어요.']);
  assert.equal(K.trimCueHead('전혀 다른 말. 엉뚱한 자막', ['만약', '누군가']), '전혀 다른 말. 엉뚱한 자막', '맞는 어절이 없으면 원문 유지');
  assert.equal(K.trimCueHead('만약 누군가 묻는다면', ['만약', '누군가']), '만약 누군가 묻는다면');
  assert.equal(K.trimCueTail('끝났어요.', ['끝났어요.']), '끝났어요.', '빈 문자열이 되지 않는다');
  assert.equal(K.trimCueTail('다른 말 그럼 다음', ['끝났어요.']), '다른 말 그럼 다음');
});

test('QA1205-4: readCornerMeta는 쇼츠용 옵션에서 요점을 72자까지 살리고 SYNK Brief 대신 원문 출처를 띄운다', () => {
  const d = dir('corner-meta-shorts');
  const long = 'Gemma 3n 모델이 폰이나 태블릿에서 인터넷 연결 없이 완전 오프라인으로 작동하며 메모리는 2기가바이트만 쓴다';
  const card = strongCard({ organizer: 'SYNK Brief', mediaRefs: [], debate: { ...strongCard().debate, keyFacts: [{ text: long, url: 'https://research.google/blog/gemma', date: '2026-12-01' }] } });
  C.writeJsonAtomic(path.join(d, 'brief', 'corner_01', 'corner.json'), { motion: '안건', card });
  C.writeJsonAtomic(path.join(d, 'brief', 'corner_02', 'corner.json'), { motion: '안건2', card: strongCard({ organizer: 'synkbrief', mediaRefs: [{ url: 'https://minimax.io/x.png', type: 'image', label: '표', sourceName: 'minimax.io' }] }) });
  const corners = [{ index: 1, title: '하나' }, { index: 2, title: '둘' }];
  const base = I.readCornerMeta(d, corners);
  assert.ok(base[1].keyPoints[0].endsWith('…') && base[1].keyPoints[0].length <= 37, '기본은 36자');
  assert.equal(base[1].sourceNote, '출처: SYNK Brief', '기본은 예전 그대로');
  const shorts = I.readCornerMeta(d, corners, { keyPointMax: 72, skipSelfOrganizer: true });
  assert.equal(shorts[1].keyPoints[0], long);
  assert.equal(shorts[1].sourceNote, '출처: research.google');
  assert.equal(shorts[2].sourceNote, '출처: minimax.io');
  assert.deepEqual(I.readCornerMeta(d, corners, {}), base, '빈 옵션은 기본과 같다');
});

// ── 교차 검수(GPT 6.2 Sol P1 넷 · Claude Fable 5.2 P2) 회귀 시험 ──────────────────────
/** 렌더된 쇼츠 셋(shorts.json + mp4)과 본편 결과를 미리 깔아 둔 회차. results는 publish-plan.결과.json의 items. */
const seedShortsEpisode = (episodeDir, results = {}) => {
  touch(path.join(episodeDir, 'shorts', 'shorts.json'), JSON.stringify([1, 2, 3].map((n) => ({ id: `hl_${n}` }))));
  for (const n of [1, 2, 3]) touch(path.join(episodeDir, 'shorts', `hl_${n}.mp4`), 'mp4');
  touch(path.join(episodeDir, '발행', '01-synkbrief-youtube', '원고.json'), JSON.stringify({ id: '01-synkbrief-youtube' }));
  touch(path.join(episodeDir, '발행', 'publish-plan.결과.json'), JSON.stringify({ items: { '01-synkbrief-youtube': { state: 'private', id: 'MAINvid0001' }, ...results } }));
};

test('XR1(GPT P1-1): --쇼츠제외면 남은 쇼츠 묶음을 스테이징하지 않고, 본편 승인 · 발행에 --항목 01을 붙여 쇼츠가 섞여 올라가지 않는다', async () => {
  const { runAutoEpisode, stageRootOf } = await loadAuto();
  const outside = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'xr1-'));
  const realEp = path.join(outside, `ep-${process.pid}`);
  const publishRoot = stageRootOf('2026-12-05', realEp);
  try {
    // 지난 실행이 남긴 쇼츠 묶음(영상까지 있는)
    touch(path.join(realEp, '발행', '02-synkbrief-youtube-hl1', '원고.json'), JSON.stringify({ id: '02-synkbrief-youtube-hl1' }));
    touch(path.join(realEp, '발행', '02-synkbrief-youtube-hl1', 'video.mp4'), 'old short');
    const base = dir('xr1');
    const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
    const seen = [];
    const fake = fakeRadioRunner({ videoId: 'MAINvid0001' });
    const runNode = (script, args) => {
      if (script.endsWith('sns-발행.js') && args[0] === '--준비') seen.push(fs.readdirSync(args[args.indexOf('--묶음') + 1]).sort());
      const r = fake.runNode(script, args);
      if (args[0] === '패키지') touch(path.join(realEp, '발행', '01-synkbrief-youtube', '원고.json'), JSON.stringify({ id: '01-synkbrief-youtube' }));
      return r;
    };
    const r = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir: realEp, stateDir: path.join(base, 'state'), skipShorts: true, log: () => {}, renderThumbImpl: async (o) => { touch(o.outPath, 'jpg'); }, runNode, skipTelegram: true });
    assert.deepEqual([r.code, r.report.status], [0, 'uploaded']);
    assert.deepEqual(seen, [['01-synkbrief-youtube']], '스테이징에는 본편 묶음만');
    const pub = fake.calls.filter((c) => c[0].endsWith('sns-발행.js'));
    for (const c of pub.filter((x) => x[1] !== '--준비')) assert.equal(c[c.indexOf('--항목') + 1], '01-synkbrief-youtube', c.join(' '));
    assert.ok(fs.existsSync(path.join(realEp, '발행', '02-synkbrief-youtube-hl1', 'video.mp4')), '회차의 쇼츠 묶음은 건드리지 않는다');
  } finally {
    fs.rmSync(publishRoot, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('XR2(GPT P1-2 · Claude P2-5): 자막이 덜 붙은 partial 쇼츠는 다시 올리지 않되, 「이미 올림」으로 숨기지 않고 이어 채울 쇼츠로 알린다', async () => {
  const { runAutoEpisode, findUploadedItems, pendingShortPackages, formatTelegramSummary } = await loadAuto();
  const base = dir('xr2');
  const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
  const episodeDir = path.join(base, 'ep');
  seedShortsEpisode(episodeDir, {
    '02-synkbrief-youtube-hl1': { state: 'private', id: 'SHORThl1vid' },
    '03-synkbrief-youtube-hl2': { state: 'partial', id: 'SHORThl2vid', missing: ['subtitles'] },
    '04-synkbrief-youtube-hl3': { state: 'private', id: 'SHORThl3vid' },
  });
  const up = findUploadedItems(episodeDir);
  assert.deepEqual([up.shorts.map((x) => x.id), up.completedShorts.map((x) => x.id), up.partialShorts.map((x) => x.id)],
    [['02-synkbrief-youtube-hl1', '03-synkbrief-youtube-hl2', '04-synkbrief-youtube-hl3'], ['02-synkbrief-youtube-hl1', '04-synkbrief-youtube-hl3'], ['03-synkbrief-youtube-hl2']]);
  assert.equal(up.shorts[1].state, 'partial', 'state를 보존한다');
  assert.deepEqual(pendingShortPackages(episodeDir), [], 'partial 쇼츠는 영상을 다시 올리지 않는다');
  const sent = [], fake = fakeShortsRunner();
  const r = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir, stateDir: path.join(base, 'state'), log: () => {}, runNode: fake.runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.deepEqual([r.code, r.report.status, fake.calls.length], [0, 'uploaded_partial_shorts', 0]);
  assert.deepEqual(r.report.partialShorts.map((x) => x.id), ['03-synkbrief-youtube-hl2']);
  assert.equal(C.readJson(path.join(episodeDir, 'auto_result.json')).partialShorts[0].videoId, 'SHORThl2vid');
  assert.match(sent[0], /쇼츠 1편은 영상은 올라갔지만 자막 같은 마무리가 아직 남아 있어요/);
  assert.match(sent[0], /유튜브이어올리기\.cjs/);
  assert.doesNotMatch(sent[0], /이미 올라가/);
  assert.doesNotMatch(sent[0], /[·—]/);
  // partial이 없으면 예전처럼 이미 올림
  assert.doesNotMatch(formatTelegramSummary({ status: 'already_uploaded', date: '2026-12-05' }), /이어올리기/);
});

test('XR3(GPT P1-3): 스테이징에 남은 업로드 결과를 회차 결과로 되살려, 강제 종료 뒤 다시 돌려도 같은 영상을 두 번 올리지 않는다', async () => {
  const { runAutoEpisode, recoverStagedPlanResult, stageRootOf, REPO_ROOT: AUTO_REPO } = await loadAuto();
  // 단위: 없는 항목과 더 진행된 항목만 가져오고, 회차의 영상 ID는 지우지 않는다
  const u = dir('xr3-unit'), ep = path.join(u, 'ep'), stage = path.join(u, 'stage');
  touch(path.join(ep, '발행', 'publish-plan.결과.json'), JSON.stringify({ schema: 'r/v1', items: {
    '01-synkbrief-youtube': { state: 'private', id: 'MAINvid0001' }, '02-synkbrief-youtube-hl1': { state: 'partial', id: 'SHORThl1vid' } } }));
  touch(path.join(stage, 'publish-plan.결과.json'), JSON.stringify({ schema: 'r/v1', items: {
    '01-synkbrief-youtube': { state: 'failed', error: '중간에 끊김' },
    '02-synkbrief-youtube-hl1': { state: 'private', id: 'SHORThl1vid', finalized: true },
    '03-synkbrief-youtube-hl2': { state: 'partial', id: 'SHORThl2vid' } } }));
  assert.deepEqual(recoverStagedPlanResult(stage, ep).sort(), ['02-synkbrief-youtube-hl1', '03-synkbrief-youtube-hl2']);
  const merged = C.readJson(path.join(ep, '발행', 'publish-plan.결과.json')).items;
  assert.deepEqual([merged['01-synkbrief-youtube'].id, merged['01-synkbrief-youtube'].state, merged['02-synkbrief-youtube-hl1'].state, merged['03-synkbrief-youtube-hl2'].id],
    ['MAINvid0001', 'private', 'private', 'SHORThl2vid']);
  assert.deepEqual(recoverStagedPlanResult(stage, ep), [], '두 번째는 바뀔 것이 없다');
  assert.deepEqual(recoverStagedPlanResult(path.join(ep, '발행'), ep), [], '스테이징이 회차 폴더 자체면 아무것도 하지 않는다');
  // 통합: 본편을 올린 직후 되돌려 적기 전에 죽은 저장소 밖 회차
  const outside = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'xr3-'));
  const realEp = path.join(outside, `ep-${process.pid}`);
  const publishRoot = stageRootOf('2026-12-05', realEp);
  // 이름이 같은 다른 상위 폴더의 회차는 다른 스테이징을 받고, 스테이징은 저장소 .tmp/라디오발행 아래에 있다
  const sameA = stageRootOf('2026-12-06', path.join(outside, 'A', '2026-12-06')), sameB = stageRootOf('2026-12-06', path.join(outside, 'B', '2026-12-06'));
  assert.notEqual(sameA, sameB);
  assert.match(path.basename(sameA), /^2026-12-06-2026-12-06-[0-9a-f]{8}$/);
  assert.equal(path.dirname(sameA), path.join(AUTO_REPO, '.tmp', '라디오발행'));
  assert.equal(stageRootOf('2026-12-06', path.join(outside, 'A', '2026-12-06')), sameA, '같은 회차는 늘 같은 스테이징');
  try {
    touch(path.join(realEp, 'brief.json'), JSON.stringify({ corners: [{ index: 1, motion: '안건 1' }], held: [] }));
    touch(path.join(publishRoot, 'publish-plan.결과.json'), JSON.stringify({ items: { '01-synkbrief-youtube': { state: 'private', id: 'CRASHvid001' } } }));
    const base = dir('xr3');
    const fake = fakeRadioRunner();
    const r = await runAutoEpisode({ date: '2026-12-05', cardsRoot: radioCards(path.join(base, 'cards'), '2026-12-05'), episodeDir: realEp, stateDir: path.join(base, 'state'), log: () => {}, runNode: fake.runNode, skipTelegram: true });
    assert.deepEqual([r.code, r.report.status, r.report.video.videoId, fake.calls.length], [0, 'already_uploaded', 'CRASHvid001', 0]);
  } finally {
    fs.rmSync(publishRoot, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('XR4(GPT P1-4 · Claude P2-3/4): 매니페스트가 바뀐 쇼츠는 묶지 않고 낡은 묶음을 치우며, 묶인 쇼츠가 없으면 「이어서 올렸어요」 대신 실패로 알린다', async () => {
  // index.mjs: 실제 매니페스트 지문을 확인하고 shorts_packaged.json을 남긴다
  const p = packageEp('xr4-package');
  p.put('highlights.json', [{ id: 'hl_1', startSec: 0.5, endSec: 40.5, text: '첫 질문일까요?', corner: 1 }, { id: 'hl_2', startSec: 50, endSec: 90, text: '둘째 질문일까요?', corner: 1 }, { id: 'hl_3', startSec: 100, endSec: 140, text: '셋째 질문일까요?', corner: 1 }]);
  const list = [];
  for (const n of [1, 2, 3]) {
    const body = `{"mode":"9x16","n":${n}}`;
    p.put(`shorts/hl_${n}.mp4`, `쇼츠 ${n}`);
    p.put(`shorts/hl_${n}_render_manifest.json`, body);
    p.put(`shorts/hl_${n}.meta.json`, { manifestSha256: C.sha256(body), mp4Sha256: C.sha256(`쇼츠 ${n}`), durationSec: 40 });
    const h = [0.5, 50, 100][n - 1];
    list.push({ id: `hl_${n}`, manifestPath: `shorts/hl_${n}_render_manifest.json`, manifestSha256: C.sha256(body), startSec: h, endSec: h + 40, durationSec: 40, corner: 1 });
  }
  p.put('shorts/shorts.json', list);
  assert.equal(await cli(['패키지', p.d]), 0);
  const packagedOf = () => C.readJson(path.join(p.d, '발행', 'shorts_packaged.json'));
  assert.deepEqual(packagedOf(), { schema: 'synkbrief-shorts-packaged/v1', mainVideoId: null, packaged: ['02-synkbrief-youtube-hl1', '03-synkbrief-youtube-hl2', '04-synkbrief-youtube-hl3'], skipped: [] });
  // hl_2는 렌더 뒤 매니페스트가 바뀌었고, hl_3은 이미 올라가 있는데 매니페스트가 바뀌었다
  p.put('shorts/hl_2_render_manifest.json', '{"mode":"9x16","n":2,"바뀜":true}');
  p.put('shorts/hl_3_render_manifest.json', '{"mode":"9x16","n":3,"바뀜":true}');
  p.put('발행/publish-plan.결과.json', { items: { '01-synkbrief-youtube': { state: 'private', id: 'MAINvid0001' }, '04-synkbrief-youtube-hl3': { state: 'private', id: 'SHORThl3vid' } } });
  p.put('발행/05-synkbrief-youtube-hl4/원고.json', { id: '05-synkbrief-youtube-hl4' }); // 사라진 하이라이트의 잔재
  assert.equal(await cli(['패키지', p.d]), 0);
  assert.deepEqual(packagedOf().packaged, ['02-synkbrief-youtube-hl1']);
  assert.deepEqual(packagedOf().mainVideoId, 'MAINvid0001');
  assert.deepEqual(packagedOf().skipped.map((x) => [x.id, x.packageId, x.reason]), [['hl_2', '03-synkbrief-youtube-hl2', 'manifest_mismatch'], ['hl_3', '04-synkbrief-youtube-hl3', 'manifest_mismatch']]);
  assert.equal(fs.existsSync(path.join(p.d, '발행', '03-synkbrief-youtube-hl2')), false, '올리지 않은 낡은 묶음은 치운다');
  assert.equal(fs.existsSync(path.join(p.d, '발행', '05-synkbrief-youtube-hl4')), false, '사라진 하이라이트의 묶음도 치운다');
  assert.ok(fs.existsSync(path.join(p.d, '발행', '04-synkbrief-youtube-hl3', '원고.json')), '올라간 쇼츠의 폴더는 남긴다');
  // meta 지문만 어긋나도 묶지 않는다
  p.put('shorts/hl_1.meta.json', { manifestSha256: '옛 지문', mp4Sha256: C.sha256('쇼츠 1'), durationSec: 40 });
  assert.equal(await cli(['패키지', p.d]), 0);
  assert.deepEqual(packagedOf().packaged, []);

  // 자동실행: 본편만 올라가 있고 쇼츠 셋이 모두 묶이지 못하면 upload_failed(1)
  const { runAutoEpisode } = await loadAuto();
  const base = dir('xr4-auto');
  const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
  const all = new Set(['02-synkbrief-youtube-hl1', '03-synkbrief-youtube-hl2', '04-synkbrief-youtube-hl3']);
  const epA = path.join(base, 'all-skipped');
  seedShortsEpisode(epA);
  const sent = [], fa = fakeShortsRunner({ skipShorts: all });
  const ra = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir: epA, stateDir: path.join(base, 'state'), log: () => {}, runNode: fa.runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.deepEqual([ra.code, ra.report.status, ra.report.step], [1, 'upload_failed', '패키지(쇼츠)']);
  assert.match(ra.report.reason, /manifest_mismatch/);
  assert.equal(fa.calls.some((c) => c[1] === '--발행'), false, '아무것도 올리지 않는다');
  assert.doesNotMatch(sent[0], /이어서 비공개로 올렸어요/);
  assert.doesNotMatch(sent[0], /[·—]/);
  // 패키지 단계가 실패해도 헛보고하지 않는다
  const epB = path.join(base, 'pkg-error');
  seedShortsEpisode(epB);
  const fb = fakeShortsRunner();
  const failPkg = (script, args) => (args[0] === '패키지' ? { status: 1, stdout: '', stderr: '❌ 쇼츠 묶음 실패' } : fb.runNode(script, args));
  const rb = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir: epB, stateDir: path.join(base, 'state'), log: () => {}, runNode: failPkg, skipTelegram: true });
  assert.deepEqual([rb.code, rb.report.status], [1, 'upload_failed']);
  assert.match(rb.report.reason, /쇼츠 묶음 실패/);
  // 옛 shorts_packaged.json은 믿지 않는다(패키지가 새로 남기지 않으면 실패)
  const epC = path.join(base, 'stale-list');
  seedShortsEpisode(epC);
  touch(path.join(epC, '발행', 'shorts_packaged.json'), JSON.stringify({ schema: 'synkbrief-shorts-packaged/v1', mainVideoId: 'MAINvid0001', packaged: [...all], skipped: [] }));
  const fc = fakeShortsRunner();
  const silentPkg = (script, args) => (args[0] === '패키지' ? { status: 0, stdout: '패키지 끝', stderr: '' } : fc.runNode(script, args));
  const rc = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir: epC, stateDir: path.join(base, 'state'), log: () => {}, runNode: silentPkg, skipTelegram: true });
  assert.deepEqual([rc.code, rc.report.status], [1, 'upload_failed']);
  // 일부만 묶이면 묶인 것만 올리되, 빠진 쇼츠가 있으니 성공으로 덮지 않고 종료 1로 원인을 알린다(XR11)
  const epD = path.join(base, 'one-skipped');
  seedShortsEpisode(epD);
  const fd = fakeShortsRunner({ skipShorts: new Set(['04-synkbrief-youtube-hl3']) });
  const rd = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir: epD, stateDir: path.join(base, 'state'), log: () => {}, runNode: fd.runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.deepEqual([rd.code, rd.report.status, rd.report.step, rd.report.skippedShorts.map((x) => x.packageId)], [1, 'upload_failed', '패키지(쇼츠)', ['04-synkbrief-youtube-hl3']]);
  assert.deepEqual(rd.report.shorts.map((x) => x.id), ['02-synkbrief-youtube-hl1', '03-synkbrief-youtube-hl2'], '이미 올린 쇼츠는 보고에 남긴다');
  assert.match(rd.report.reason, /04-synkbrief-youtube-hl3\(manifest_mismatch\)/);
  assert.deepEqual(autoSeq(fd.calls).filter((x) => x.startsWith('발행 --승인')), ['발행 --승인 02-synkbrief-youtube-hl1,03-synkbrief-youtube-hl2']);
  assert.match(sent.at(-1), /쇼츠 2편도 비공개로 올려 두었어요/);
  assert.match(sent.at(-1), /manifest_mismatch/);
  assert.doesNotMatch(sent.at(-1), /[·—]/);
});

// ── 교차 검수 2차(GPT 6.2 Sol P1 넷) 회귀 시험 ──────────────────────
test('XR10(GPT 2차 P1-1): highlights.json이 렌더 기록보다 새로 바뀐 쇼츠는 옛 구간으로 묶지 않고 highlight_changed로 건너뛴다', async () => {
  const p = packageEp('xr6-package');
  const starts = [0.5, 50, 100];
  const list = [];
  for (const n of [1, 2, 3]) {
    const body = `{"mode":"9x16","n":${n}}`;
    p.put(`shorts/hl_${n}.mp4`, `쇼츠 ${n}`);
    p.put(`shorts/hl_${n}_render_manifest.json`, body);
    p.put(`shorts/hl_${n}.meta.json`, { manifestSha256: C.sha256(body), mp4Sha256: C.sha256(`쇼츠 ${n}`), durationSec: 40 });
    list.push({ id: `hl_${n}`, manifestPath: `shorts/hl_${n}_render_manifest.json`, manifestSha256: C.sha256(body), startSec: starts[n - 1], endSec: starts[n - 1] + 40, durationSec: 40, corner: 1 });
  }
  p.put('shorts/shorts.json', list);
  // hl_1은 0.1초만 어긋나(허용), hl_2는 시작이, hl_3은 끝이 크게 바뀌었다
  p.put('highlights.json', [
    { id: 'hl_1', startSec: 0.6, endSec: 40.4, text: '첫 질문일까요?', corner: 1 },
    { id: 'hl_2', startSec: 55, endSec: 90, text: '둘째 질문일까요?', corner: 1 },
    { id: 'hl_3', startSec: 100, endSec: 150, text: '셋째 질문일까요?', corner: 1 },
  ]);
  assert.equal(await cli(['패키지', p.d]), 0);
  const info = C.readJson(path.join(p.d, '발행', 'shorts_packaged.json'));
  assert.deepEqual(info.packaged, ['02-synkbrief-youtube-hl1']);
  assert.deepEqual(info.skipped.map((x) => [x.id, x.packageId, x.reason]), [['hl_2', '03-synkbrief-youtube-hl2', 'highlight_changed'], ['hl_3', '04-synkbrief-youtube-hl3', 'highlight_changed']]);
  assert.equal(fs.existsSync(path.join(p.d, '발행', '03-synkbrief-youtube-hl2')), false);
});

test('XR11(GPT 2차 P1-2): 쇼츠를 올린 뒤에도 검수판에서 빠진 쇼츠가 남으면 종료 1로 알리고 올린 쇼츠 목록은 지킨다', async () => {
  const { runAutoEpisode } = await loadAuto();
  const base = dir('xr7');
  const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
  const ep = path.join(base, 'ep');
  seedShortsEpisode(ep);
  const fake = fakeShortsRunner();
  // 패키지는 셋을 다 묶었지만 hl2의 영상이 사라져 검수판이 hl2만 막는다
  const runNode = (script, args) => {
    if (script.endsWith('sns-발행.js') && args[0] === '--준비') fs.rmSync(path.join(ep, '발행', '03-synkbrief-youtube-hl2', 'video.mp4'), { force: true });
    return fake.runNode(script, args);
  };
  const r = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir: ep, stateDir: path.join(base, 'state'), log: () => {}, runNode, skipTelegram: true });
  assert.deepEqual([r.code, r.report.status, r.report.step], [1, 'upload_failed', '패키지(쇼츠)']);
  assert.deepEqual(r.report.shorts.map((x) => x.id), ['02-synkbrief-youtube-hl1', '04-synkbrief-youtube-hl3']);
  assert.deepEqual(r.report.pendingShorts, ['03-synkbrief-youtube-hl2']);
  assert.match(r.report.reason, /아직 올리지 못한 쇼츠: 03-synkbrief-youtube-hl2/);
  assert.equal(C.readJson(path.join(ep, 'auto_result.json')).ok, false);
});

test('XR12(GPT 2차 P1-4): hl1이 partial로 올라간 뒤 hl2가 실패해도 partialShorts와 이어올리기 안내를 보고에 남긴다', async () => {
  const { runAutoEpisode } = await loadAuto();
  const base = dir('xr8');
  const cardsRoot = radioCards(path.join(base, 'cards'), '2026-12-05');
  const ep = path.join(base, 'ep');
  seedShortsEpisode(ep);
  const fake = fakeShortsRunner();
  const runNode = (script, args) => {
    const item = args.includes('--항목') ? args[args.indexOf('--항목') + 1] : null;
    if (script.endsWith('sns-발행.js') && args[0] === '--발행' && item === '03-synkbrief-youtube-hl2') return { status: 1, stdout: '', stderr: '❌ 네트워크가 끊겼습니다' };
    const r = fake.runNode(script, args);
    if (script.endsWith('sns-발행.js') && args[0] === '--발행' && item === '02-synkbrief-youtube-hl1') {
      const file = args[1].replace(/\.json$/, '.결과.json');
      const result = JSON.parse(fs.readFileSync(file, 'utf8'));
      result.items[item] = { ...result.items[item], state: 'partial', missing: ['subtitles'] };
      touch(file, JSON.stringify(result));
    }
    return r;
  };
  const sent = [];
  const r = await runAutoEpisode({ date: '2026-12-05', cardsRoot, episodeDir: ep, stateDir: path.join(base, 'state'), log: () => {}, runNode, sendTelegramImpl: async (t) => sent.push(t) });
  assert.deepEqual([r.code, r.report.status, r.report.step], [1, 'upload_failed', '쇼츠 비공개 업로드 03-synkbrief-youtube-hl2'], '실패 상태는 그대로');
  assert.equal(r.report.completedStatus, undefined);
  assert.deepEqual(r.report.partialShorts.map((x) => x.id), ['02-synkbrief-youtube-hl1']);
  assert.deepEqual(C.readJson(path.join(ep, 'auto_result.json')).partialShorts.map((x) => x.videoId), ['SHORThl1vid']);
  assert.match(sent[0], /유튜브 업로드에서 멈췄어요/);
  assert.match(sent[0], /쇼츠 1편은 영상은 올라갔지만 자막 같은 마무리가 아직 남아 있어요/);
  assert.match(sent[0], /유튜브이어올리기\.cjs/);
  assert.match(sent[0], /네트워크가 끊겼습니다/);
  assert.doesNotMatch(sent[0], /[·—]/);
});

test('XR13(GPT 2차 P1-4 덧): --쇼츠제외에서 본편 말고 이름이 다른 잔재 폴더가 있어도 본편 승인 · 발행은 --항목 01로 고정한다', async () => {
  const { runAutoEpisode, stageRootOf } = await loadAuto();
  const outside = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'xr9-'));
  const realEp = path.join(outside, `ep-${process.pid}`);
  const publishRoot = stageRootOf('2026-12-05', realEp);
  try {
    touch(path.join(realEp, '발행', 'leftover-misc', '원고.json'), JSON.stringify({ id: 'leftover-misc' }));
    const base = dir('xr9');
    const fake = fakeRadioRunner({ videoId: 'MAINvid0001' });
    const runNode = (script, args) => {
      const r = fake.runNode(script, args);
      if (args[0] === '패키지') touch(path.join(realEp, '발행', '01-synkbrief-youtube', '원고.json'), JSON.stringify({ id: '01-synkbrief-youtube' }));
      return r;
    };
    const r = await runAutoEpisode({ date: '2026-12-05', cardsRoot: radioCards(path.join(base, 'cards'), '2026-12-05'), episodeDir: realEp, stateDir: path.join(base, 'state'), skipShorts: true, log: () => {}, renderThumbImpl: async (o) => { touch(o.outPath, 'jpg'); }, runNode, skipTelegram: true });
    assert.deepEqual([r.code, r.report.status], [0, 'uploaded']);
    const pub = fake.calls.filter((c) => c[0].endsWith('sns-발행.js') && c[1] !== '--준비');
    assert.ok(pub.length >= 2);
    for (const c of pub) assert.equal(c[c.indexOf('--항목') + 1], '01-synkbrief-youtube', c.join(' '));
  } finally {
    fs.rmSync(publishRoot, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('XR5(Claude P2-2): QUOTA_RE는 실제 유튜브 할당량 오류만 잡고 「quota」 낱말이 든 다른 오류는 잡지 않는다', async () => {
  const { QUOTA_RE } = await loadAuto();
  for (const t of ['403: The request cannot be completed because you have exceeded your quota.', 'reason: quotaExceeded', 'dailyLimitExceeded', 'uploadLimitExceeded', '유튜브 할당량을 초과했습니다', '하루 업로드 한도에 닿았습니다']) assert.ok(QUOTA_RE.test(t), t);
  for (const t of ['quota project is not set for this credential', 'Quota usage logged: 1600 units', '할당량 확인 중', 'invalid_grant: token expired']) assert.equal(QUOTA_RE.test(t), false, t);
});

test('XR6(Claude P2-6 · 9:16 OLED): 발행정보 쇼츠 문구는 구간이 0.2초 안으로 맞을 때만 쓰고, 9:16 OLED에는 summaryKo 한 문장만 싣는다', async () => {
  const h = { id: 'hl_1', startSec: 10, endSec: 55 };
  assert.equal(I.matchShortInfo([{ id: 'hl_1', title: '옛 문구', startSec: 300, endSec: 345 }], h), null, '구간이 바뀐 낡은 문구');
  assert.equal(I.matchShortInfo([{ id: 'hl_1', title: '가까움', startSec: 10.15, endSec: 54.9 }], h).title, '가까움');
  assert.equal(I.matchShortInfo([{ id: 'hl_1', title: '구간 없음' }], h).title, '구간 없음', '구간을 적지 않은 옛 문구는 id로만 맞춘다');
  assert.equal(I.matchShortInfo([{ id: 'hl_1', title: '' , startSec: 10, endSec: 55 }], h), null);
  // 발행정보: 구간이 바뀐 하이라이트만 새 문구를 짓고, 그대로인 하이라이트의 문구(사람이 고친 것)는 지킨다
  const ep = dir('xr6-info');
  const put = (f, v) => { fs.mkdirSync(path.dirname(path.join(ep, f)), { recursive: true }); fs.writeFileSync(path.join(ep, f), typeof v === 'string' ? v : JSON.stringify(v)); };
  put('youtube_chapters.txt', '00:00 A\n10:00 B');
  put('brief.json', { corners: [{ index: 1, motion: '오픈웨이트를 국가 전략으로 삼아야 하나' }, { index: 2, motion: 'AI 기본법 시행을 늦춰야 하나' }] });
  put('chapters.json', { corners: [{ index: 1, title: '산업 토론', audioStartSec: 0 }, { index: 2, title: '정책 토론', audioStartSec: 600 }] });
  put('발행정보.json', { title: 't', intro: 'i', chapters: '00:00 A', en: { title: 'T', chapters: '00:00 A' },
    shorts: [{ id: 'hl_1', title: '사람이 고친 제목 #Shorts', summaryKo: '고친 요약', startSec: 10, endSec: 55 }, { id: 'hl_2', title: '옛 구간 제목 #Shorts', summaryKo: '옛 요약', startSec: 700, endSec: 745 }] });
  put('highlights.json', [{ id: 'hl_1', startSec: 10, endSec: 55, text: '오픈웨이트를 써야 할까요?', corner: 1 }, { id: 'hl_2', startSec: 800, endSec: 845, text: 'AI 기본법 시행을 늦추는 게 맞을까요?' }]);
  assert.equal(await cli(['발행정보', ep]), 0);
  const shorts = C.readJson(path.join(ep, '발행정보.json')).shorts;
  assert.deepEqual(shorts.map((s) => [s.id, s.title, s.startSec]), [['hl_1', '사람이 고친 제목 #Shorts', 10], ['hl_2', 'AI 기본법 시행을 늦추는 게 맞을까요? #Shorts', 800]]);
  // 9:16 OLED: summaryKo가 있으면 그 한 문장, 없으면 말줄임 없는 56자 이내 한국어 요점, 그것도 없으면 첫 요점
  const meta = { 1: { title: '코너', subtitle: '안건', keyPoints: ['Gemma 3n runs fully offline on phones and tablets with 2GB…', '2기가 메모리로 폰에서 오프라인으로 돈다', '셋째'], sourceNote: '출처: research.google' } };
  assert.deepEqual(I.shortsOledMeta(meta, { summaryKo: '  구글 새 모델이 폰에서\n오프라인으로 돈다는 소식입니다. ' })[1], { title: '코너', subtitle: '안건', keyPoints: ['구글 새 모델이 폰에서 오프라인으로 돈다는 소식입니다.'], sourceNote: '출처: research.google' });
  assert.deepEqual(I.shortsOledMeta(meta, null)[1].keyPoints, ['2기가 메모리로 폰에서 오프라인으로 돈다']);
  assert.deepEqual(I.shortsOledMeta({ 1: { keyPoints: ['아주 길게 이어지다가 잘린 요점…'] } }, { summaryKo: '' })[1].keyPoints, ['아주 길게 이어지다가 잘린 요점…']);
  assert.deepEqual(I.shortsOledMeta({ 1: { sideALabel: 'A', sideBLabel: 'B' } }, null)[1], { sideALabel: 'A', sideBLabel: 'B' }, '요점도 요약도 없으면 비교판 그대로');
  assert.deepEqual(meta[1].keyPoints.length, 3, '원본 코너 정보는 바꾸지 않는다(16:9 본편은 그대로)');
  // 쇼츠 명세에 그대로 실린다
  const sep = dir('xr6-manifest');
  tone(path.join(sep, 'episode_full.wav'), { sec: 40, freq: 220 });
  const studio9 = I.buildStudioConfig9x16({ files: { plate9x16Left: 'D:/s/l.jpg', plate9x16Right: 'D:/s/r.jpg', plate9x16Shared: 'D:/s/s.jpg' }, layout9x16: { oledRect: [62, 231, 956, 538] } });
  const m = K.buildShortsManifest({ episodeDir: sep, highlight: { id: 'hl_1', startSec: 1, endSec: 39 }, sentences: [], cuesKo: [], chapters: { corners: [{ index: 1, title: '코너', audioStartSec: 0 }] },
    cornerMeta: I.shortsOledMeta(meta, { summaryKo: '한 문장 요약입니다.' }), studio: studio9 }).manifest;
  assert.deepEqual(m.chapters[0].keyPoints, ['한 문장 요약입니다.']);
});

test('XR7(GPT P2-2 · Claude P2-9): trimCueTail은 어절 경계에서만 자르고, WEAK_HOOK_START는 「네 가지」 · 「그럼에도」를 감점하지 않는다', () => {
  assert.equal(K.trimCueTail('결정이 연기된다. 그럼 다음 소식', ['된다.']), '결정이 연기된다. 그럼 다음 소식', '「연기된다.」 안의 「된다.」에서 자르지 않는다');
  assert.equal(K.trimCueTail('이제 된다. 그럼 다음 소식', ['된다.']), '이제 된다.');
  assert.equal(K.trimCueTail('"된다." 그럼 다음', ['된다."']), '"된다."', '문장부호 뒤는 경계');
  assert.equal(K.trimCueTail('확실히 끝났어요. 그럼 다음 소식', ['확실히', '끝났어요.']), '확실히 끝났어요.');
  for (const t of ['네 가지 이유가 있습니다. 첫째는 비용이에요.', '예 산 편성이 바뀌었습니다.', '그럼에도 이 모델은 폰에서 오프라인으로 돌아갑니다.']) assert.equal(S.WEAK_HOOK_START.test(t), false, t);
  for (const t of ['네, 그렇죠. 정부가 늦춰야 할까요?', '예. 맞습니다 그건', '그럼 다음 소식으로 넘어가 볼게요.', '그럼요 당연하죠']) assert.equal(S.WEAK_HOOK_START.test(t), true, t);
  assert.ok(S.hookStartScore('네 가지 이유로 오픈웨이트 모델이 국가 전략의 기반이 되어야 합니다.') > -4);
});

// ── 2026-12-06 대중 공감 개편: 주제 선별 · 친절한 진행 안내 · 브랜드 인트로 · 쉬운 화면 글 ─────────
const massCard = (title, motion, over = {}) => strongCard({ title, summary: '', whyUs: '', debate: { ...strongCard().debate, motion }, ...over });
const nichePolicyless = (c) => ({ ...c, debate: { ...c.debate, policy: [] } });

test('FR1: massAppealScore와 assignCorners는 병원 · 어셈블리 · 하드웨어 니치보다 통역 · 초지능 · AI 표시 · 일자리 대중 주제를 1~4부로 뽑고, 1부가 대중 공감 최고 주제를 가져간다', () => {
  const hospital = massCard('MedGemma 2, 병원 서버 오프라인 의료 AI와 진단 금지 조항', '병원은 규제 승인 전에 오픈 의료 모델을 온프레미스로 도입해야 한다');
  const asm = massCard('100% 어셈블리 LLM 구현 llm.asm 급부상', '초경량 베어메탈 오픈소스 LLM 구현을 실습 표준으로 장려해야 한다.');
  const minimax = massCard('MiniMax M4 2.74T, 국산 칩과 가중치 후속 공개', '국가는 초대형 오픈웨이트를 API로 먼저 쓰고 가중치 공개를 기다려야 한다');
  const gemini = massCard('구글 Gemini 4 Live와 70개 언어 통역', '실시간 AI 통번역을 공공 교육 통역 인프라로 도입하고 지원해야 한다.');
  const superAi = massCard('OpenAI 초지능 상한 제안: 인간 통제 유지 에세이', '초지능의 인간 대비 지능 상한과 단계별 안전 입증을 업계 공통 규범으로 도입해야 한다.');
  const euMark = massCard('EU AI법 12월 2일 적용: 생성물 표시와 신규 금지 확대', '생성형 AI 출력물에 기계판독 표시를 의무화하고 위반 생성 도구를 금지해야 한다.');
  const jobs = massCard('왜 AI는 아직 일자리를 무너뜨리지 않았나', 'AI 시대 일자리 정책은 직업 전환보다 직무 내 과업 재설계에 돈을 써야 한다.');
  for (const c of [hospital, asm]) assert.ok(B.massAppealScore(c) < 0, `${c.title}: ${B.massAppealScore(c)}`);
  for (const c of [gemini, superAi, euMark, jobs]) assert.ok(B.massAppealScore(c) >= 8, `${c.title}: ${B.massAppealScore(c)}`);
  assert.ok(B.massAppealScore(massCard('병원 임상 환자 진단 온프레미스 폐쇄망 어셈블리', '병원')) >= -32, '감점은 최대 -32');
  assert.ok(B.massAppealScore(massCard('일자리 직장 공부 교육 학생 청년 통역 번역', '구글 클로드 OpenAI')) <= 24, '가점은 최대 +24');
  assert.ok(B.cardScore(gemini) > B.cardScore(hospital), '근거가 같으면 대중 주제가 앞선다');
  // 게이트는 그대로: 대중 점수가 높아도 fit=some 카드는 토론 코너에 못 들어간다
  assert.equal(B.evaluateCornerGate({ ...jobs, debate: { ...jobs.debate, fit: 'some' } }, { format: '토론' }).status, 'held');
  const corners = B.assignCorners([hospital, asm, minimax, nichePolicyless(gemini), superAi, euMark, nichePolicyless(jobs)]);
  const picked = corners.map((c) => c.card?.title);
  for (const niche of [hospital, asm, minimax]) assert.ok(!picked.includes(niche.title), `${niche.title}는 뽑히지 않는다: ${picked.join(' / ')}`);
  assert.ok(corners.every((c) => c.gate.status === 'ok'), JSON.stringify(corners.map((c) => c.gate)));
  const lead = corners.find((c) => c.role === 'briefing').card;
  const top = Math.max(...[gemini, superAi, euMark, jobs].map((c) => B.massAppealScore(c)));
  assert.equal(B.massAppealScore(lead), top, `1부는 대중 공감 최고 점수: ${lead.title}`);
  assert.ok(splitOk(corners.find((c) => c.role === 'policy').card), '3부는 공식 정책 팩트가 있는 카드');
  // 1부가 대중 최고 카드를 가져가면 3부가 비는 경우에는 3부를 지킨다
  const onlyPolicy = massCard('클로드 일자리 공부 통역 구글', '일자리와 공부에 AI를 써야 한다');
  const plain = nichePolicyless(massCard('평범한 카드', '안건'));
  const guarded = B.assignCorners([onlyPolicy, plain, nichePolicyless(massCard('둘째 카드', '안건 둘'))]);
  assert.equal(guarded.find((c) => c.role === 'policy').card.title, onlyPolicy.title, '대중 최고 카드라도 3부의 유일한 후보면 3부로 간다');
  assert.notEqual(guarded.find((c) => c.role === 'briefing').card.title, onlyPolicy.title);
});
const splitOk = (card) => !!card && B.splitPolicy(card).official.length > 0;

const realCollections = ['2026-12-05/서버_content-radio-grok-1130.json', '2026-12-05/서버_content-radio-muse-1600.json', '2026-12-04/서버_content-radio-muse-1600.json'].map((f) => path.join(REPO, '.tmp', '라디오소재', f));
test('FR1-실데이터: 12-04 · 12-05 수집 카드에서 니치(MedGemma · llm.asm · MiniMax) 대신 대중 주제가 1~4부로 뽑힌다', { skip: !realCollections.every((f) => fs.existsSync(f)) }, () => {
  const seen = new Set();
  const cards = realCollections.flatMap((f) => B.readCollection(f).cards).filter((c) => !seen.has(c.title) && seen.add(c.title));
  const titles = B.assignCorners(cards).map((c) => c.card?.title || '');
  for (const niche of [/MedGemma/, /llm\.asm|어셈블리/, /MiniMax M4 2\.74T/]) assert.ok(!titles.some((t) => niche.test(t)), `${niche}: ${titles.join(' / ')}`);
  const mass = [/Gemini 4 Live/, /초지능/, /EU AI법/, /일자리/, /클로드 이용자/];
  assert.ok(titles.every((t) => mass.some((re) => re.test(t))), titles.join(' / '));
});

const FOCUS_MUST = '00_listener_friendly_guide의 기승전결(공감→배경·용어풀이→공방→정리)대로 사람처럼 티키타카·가벼운 말장난을 섞어 진행하세요. AI 전문용어는 쓰기 전이나 직후 쉬운 비유로 풀고, "더 디베이트" 등 남의 방송명 대신 SYNK 브리핑으로 진행하세요. 원문 수치·날짜·법안명만 쓰고 특정 정당·정치인 비난 금지. 영어 인사 없이 첫 마디부터 한국어로 시작하세요.';
test('FR2: 00_listener_friendly_guide에 카드 속 용어 풀이와 기승전결 · 사람 티키타카 · 「더 디베이트」 금지를 싣고, factAnchors에는 안내가 섞이지 않으며, 지시문은 500자 안에서 용어 풀이 · 말장난 · SYNK 브리핑을 지시한다', () => {
  assert.ok(B.AI_JARGON_GLOSSARY.length >= 45, String(B.AI_JARGON_GLOSSARY.length));
  for (const g of B.AI_JARGON_GLOSSARY) {
    assert.ok(g.pattern instanceof RegExp && g.term && g.plain, g.term);
    assert.doesNotMatch(g.plain, /\d/, `${g.term}: 풀이에 숫자 없음`);
  }
  assert.deepEqual(B.SOURCE_FILES, ['00_listener_friendly_guide.txt', '01_global_tech_facts.txt', '02_korea_policy_global_comparison.txt', '03_side_a_speed_deregulation.txt', '04_side_b_safety_sovereignty.txt']);
  assert.equal(B.GUIDE_SOURCE_FILE, B.SOURCE_FILES[0]);
  const card = strongCard({ title: 'Qwen 26B MoE 오픈웨이트 Apache 공개와 온프레미스 에이전트', debate: { ...strongCard().debate, motion: '기업은 온프레미스 에이전트로 API 대신 오픈웨이트를 써야 하는가', sideA: [{ text: '파라미터가 작아 GPU 한 장으로 돈다', url: 'https://a.example.com/1' }] } });
  const terms = B.detectJargon(card).map((t) => t.term);
  for (const t of ['오픈웨이트', 'MoE', '온프레미스', '에이전트', 'API', '파라미터', 'GPU']) assert.ok(terms.includes(t), `${t}: ${terms.join(', ')}`);
  assert.ok(terms.length <= 10);
  assert.ok(!terms.includes('양자내성 암호') && !terms.includes('딥페이크'), '카드에 없는 용어는 넣지 않는다');
  const files = B.buildSources(card, { collectedAt: '2026-12-06', format: '토론', title: '산업 충격 빅매치 토론' });
  assert.deepEqual(Object.keys(files), B.SOURCE_FILES);
  const guide = files[B.GUIDE_SOURCE_FILE];
  assert.match(guide, /일반 직장인, 학생, 창작자/);
  assert.match(guide, /- 온프레미스: 외부 클라우드에 올리지 않고/);
  assert.match(guide, /- MoE: 질문마다 두뇌 전체가 아니라/);
  assert.match(guide, /잠깐, 그게 쉽게 말하면 이런 거잖아요\?/);
  for (const step of ['[기: 일상 공감과 가벼운 티키타카]', '[승: 무슨 일이 있었는지 쉽게 풀기]', '[전: 살아 있는 찬반 공방]', '[결: 기억에 남는 한 줄 정리와 오늘의 액션]']) assert.ok(guide.includes(step), step);
  assert.match(guide, /"더 디베이트에 오신 것을 환영합니다" 같은 기계적 오프닝이나 다른 프로그램 이름은 절대 쓰지 않습니다/);
  assert.match(guide, /말장난/);
  assert.match(guide, /특정 정당이나 정치인을 비난하지 않습니다/);
  assert.match(B.buildListenerGuide(card, { format: '비평' }), /\[전: 살아 있는 시선 주고받기\] 중립 진행이라도/);
  // 사실 기준표는 01~04에서만: 안내의 낱말 · 숫자(00~04)가 섞이지 않는다
  const g = B.buildGlossary([card], { collectedAt: '2026-12-06' });
  const anchorsText = JSON.stringify(g.factAnchors);
  assert.doesNotMatch(anchorsText, /listener|더 디베이트|티키타카/);
  assert.deepEqual(g.factAnchors, F.buildFactAnchors(B.sourceTexts(B.factSources(files))));
  // 맞춤 지시문
  for (const [format, re] of [['토론', /03_side_a[\s\S]*04_side_b/], ['비평', /중립 진행/], ['심층 분석', /중립 진행/]]) {
    const p = B.buildFocusPrompt({ format, motion: '생성형 AI 출력물에 기계판독 표시를 의무화하고 위반 생성 도구를 금지해야 한다.' });
    assert.ok(p.length <= 500, `${format}: ${p.length}`);
    assert.match(p, re);
    assert.ok(p.includes(FOCUS_MUST), `${format}: 핵심 지침`);
    assert.ok(!p.includes('..'), `${format}: 이중 마침표 없음`);
  }
  for (const format of ['토론', '비평']) {
    const base = B.buildFocusPrompt({ format, motion: '' }).length;
    assert.ok(base >= 275 && base <= 288, `${format} 기본 틀 ${base}자`);
  }
  // 회차 쓰기: 코너 폴더에 00 안내까지 다섯 파일, 옛 브리프(안내 없음)는 사실 소스 넷만 올린다
  const out = dir('fr2-brief');
  B.writeEpisodeBrief(out, [strongCard({ title: '정책 카드' }), strongCard({ title: '산업 카드', debate: { ...strongCard().debate, policy: [] } })], { collectedAt: '2026-12-06' });
  const c3 = path.join(out, 'brief', 'corner_03');
  assert.match(fs.readFileSync(path.join(c3, B.GUIDE_SOURCE_FILE), 'utf8'), /코너: 한국 AI 정책 & 글로벌 비교 토론/);
  assert.equal(N.readSubmission({ index: 3 }, c3).sources.length, 5);
  fs.rmSync(path.join(c3, B.GUIDE_SOURCE_FILE));
  assert.throws(() => N.readSubmission({ index: 3 }, c3), /00_listener_friendly_guide\.txt/, '지시문이 안내를 가리키면 안내가 빠진 채 내지 않는다');
  fs.writeFileSync(path.join(c3, 'focus_prompt.txt'), '두 진행자는 찬반으로 갈라 03_side_a와 04_side_b 근거로 반박하세요.');
  assert.deepEqual(N.readSubmission({ index: 3 }, c3).sources.map((f) => path.basename(f)), B.FACT_SOURCE_FILES, '안내를 모르는 옛 브리프는 사실 소스 넷');
  fs.rmSync(path.join(c3, B.FACT_SOURCE_FILES[1]));
  assert.throws(() => N.readSubmission({ index: 3 }, c3), /02_korea_policy/);
});

test('FR3: 인트로 기본 나레이션은 NARRATION_LEAD 하나이고, 짧은 시그니처는 0.75초에 시작한다(ST7 · ST8과 같은 계약)', async () => {
  const V = await loadNarration();
  assert.equal(V.buildIntroNarrationText({ title: '병원은 오픈 의료 모델을 온프레미스로 도입해야 한다 | SYNK 브리핑 AI 라디오', subtitle: '부제' }), 'AI 시대 트렌드 분석, 싱크 브리핑.');
  assert.equal(V.buildIntroNarrationText({ narrationText: ' SYNK 특별편 ' }), '싱크 특별편');
  assert.equal(V.compactTopicForNarration('AI 데이터센터 전력 수요가 지역 전력망을 흔드는 이유'), 'AI 데이터센터 전력 수요', '주제 줄이기 유틸은 남는다');
});

const friendlyCorners = () => [
  { index: 1, title: '금주의 AI·오픈소스 브리핑', cardTitle: 'Anthropic, 클로드 이용자 2천 명 웰빙 연구와 청년 숙련 하락', motion: '교육 과정은 생성형 AI를 의도적 과제 도구로만 쓰도록 가르쳐야 한다', summary: '', keyFacts: [{ text: '클로드 이용자 2천 명을 조사했다.', url: 'https://www.anthropic.com/x', date: '2026-12-04' }], sideA: [], sideB: [] },
  { index: 2, title: '산업 충격 빅매치 토론', cardTitle: 'Qwen4-35B-A3B Apache 2.0 공개, 단일 GPU 로컬 코딩 에이전트 논쟁', motion: '국가는 중국 Apache 오픈웨이트를 산업 기본 인프라로 채택해야 한다', summary: '', keyFacts: [], sideA: [], sideB: [] },
];
const friendlyAnswer = (over = {}) => ({
  episodeTitle: 'AI 숙제 도우미, 우리 아이 실력을 키울까 줄일까?', thumbSubtitle: '클로드 이용자 2천 명이 알려 준 것', intro: 'SYNK 브리핑입니다.\n- AI로 공부하면 실력이 늘까?\n- 중국 무료 AI를 회사에서 써도 될까?',
  corners: [
    { index: 1, headline: 'AI로 공부하면 실력이 줄어들까?', summary: '클로드 이용자 2천 명 조사로 AI 공부 습관을 쉽게 짚어 봅니다.', keyPoints: ['이용자 2천 명을 조사했어요', '청년 실력이 줄 수 있다는 걱정', '과제 도구로만 쓰자는 제안'] },
    { index: 2, headline: '중국 무료 AI를 회사 기본으로 써도 될까?', summary: '누구나 내려받는 중국 AI를 회사 기본 도구로 삼아도 될지 따져 봅니다.', keyPoints: ['누구나 무료로 내려받는 AI', '내 컴퓨터 한 대로 돌아가요', '중국 의존이 괜찮을지 걱정'] },
  ],
  ...over,
});

test('FR4: generateFriendlyDisplayWithHf · fallbackFriendlyDisplay · readCornerMeta · thumbTextOf · 발행정보가 쉬운 제목 · 부제 · OLED 요점을 먼저 쓰고, friendlyCorners 없는 옛 회차는 그대로다', async () => {
  // 허깅페이스: 검사를 지난 답은 그대로, 지어낸 숫자 · 가운뎃점 · 스펙 약어는 다시 묻고 끝내 던진다
  let asked = null;
  const ok = await T.generateFriendlyDisplayWithHf({ corners: friendlyCorners(), askImpl: async (q, opt) => { asked = { q: JSON.parse(q), opt }; return { 답: JSON.stringify(friendlyAnswer()), 비용usd: 0.001 }; } });
  assert.deepEqual([ok.source, ok.episodeTitle, ok.thumbSubtitle, ok.corners[1].headline, ok.corners[0].keyPoints.length], ['hf', friendlyAnswer().episodeTitle, friendlyAnswer().thumbSubtitle, '중국 무료 AI를 회사 기본으로 써도 될까?', 3]);
  assert.deepEqual(asked.q.corners.map((c) => [c.index, c.motion]), friendlyCorners().map((c) => [c.index, c.motion]));
  assert.match(asked.opt.시스템, /not developers/);
  const bad = async (over) => {
    let n = 0;
    await assert.rejects(T.generateFriendlyDisplayWithHf({ corners: friendlyCorners(), askImpl: async () => { n += 1; return { 답: JSON.stringify(friendlyAnswer(over)) }; } }), (e) => e.badAnswer === true);
    return n;
  };
  assert.equal(await bad({ episodeTitle: 'AI 숙제 도우미 7천 명이 써 봤다' }), 2, '원문에 없는 숫자는 다시 묻고 던진다');
  await bad({ thumbSubtitle: '공부 · 일 · 창작' });
  await bad({ episodeTitle: 'Qwen4-35B 공개, 회사에서 써도 될까?' });
  await bad({ corners: [friendlyAnswer().corners[0]] });
  await bad({ corners: [{ ...friendlyAnswer().corners[0], keyPoints: ['하나', '둘'] }, friendlyAnswer().corners[1]] });
  await bad({ corners: [{ ...friendlyAnswer().corners[0], summary: '가'.repeat(76) }, friendlyAnswer().corners[1]] });
  // 제목 끝에 브랜드를 붙여 오면 떼고 받는다
  const tail = await T.generateFriendlyDisplayWithHf({ corners: friendlyCorners(), askImpl: async () => ({ 답: JSON.stringify(friendlyAnswer({ episodeTitle: 'AI로 공부해도 될까? | SYNK 브리핑 AI 라디오' })) }) });
  assert.equal(tail.episodeTitle, 'AI로 공부해도 될까?');
  // 로컬 폴백: 결정적이고, 가운뎃점 · 줄표 없이 질문형으로. 스펙이 든 카드 제목 대신 안건으로 요약한다
  const fb = T.fallbackFriendlyDisplay({ corners: friendlyCorners() });
  assert.deepEqual(fb, T.fallbackFriendlyDisplay({ corners: friendlyCorners() }));
  assert.equal(fb.source, 'fallback');
  assert.equal(fb.corners[0].headline, '교육 과정은 생성형 AI를 의도적 과제 도구로만 쓰도록 가르쳐야 할까?');
  assert.doesNotMatch(fb.corners[1].summary, /Qwen4|35B|A3B/);
  const all = [fb.episodeTitle, fb.thumbSubtitle, fb.intro, ...fb.corners.flatMap((c) => [c.headline, c.summary, ...c.keyPoints])];
  for (const s of all) assert.doesNotMatch(s, /[·—–]/, s);
  assert.ok(fb.episodeTitle.length <= T.FRIENDLY_TITLE_MAX && fb.thumbSubtitle.length <= T.FRIENDLY_THUMB_MAX);
  for (const c of fb.corners) {
    assert.ok(c.headline.length <= T.FRIENDLY_HEADLINE_MAX && c.summary.length <= T.FRIENDLY_SUMMARY_MAX, JSON.stringify(c));
    assert.deepEqual(c.keyPoints, [], '원문 요점이 둘 미만이면 상투문으로 채우지 않고 비운다');
  }
  assert.equal(T.plainFriendly('MiniMax M4 2.74T, 국산 칩·가중치 후속 공개(학술용)'), 'MiniMax M4 2.74T, 국산 칩, 가중치 후속 공개(학술용)', '스펙 낱말과 괄호는 지우지 않는다');
  assert.equal(T.plainFriendly('EU AI법 12월 2일 적용: 생성물 표시'), 'EU AI법 12월 2일 적용, 생성물 표시', '한국어 단위 숫자는 남긴다');

  // readCornerMeta: friendlyCorners가 있으면 헤드라인 · 요점이 먼저, 없으면 옛 동작 그대로
  const d = dir('fr4-meta');
  C.writeJsonAtomic(path.join(d, 'brief', 'corner_01', 'corner.json'), { motion: '어려운 안건', card: strongCard() });
  const corners = [{ index: 1, title: '하나' }];
  const before = I.readCornerMeta(d, corners);
  assert.equal(before[1].subtitle, '어려운 안건');
  C.writeJsonAtomic(path.join(d, '발행정보.json'), { title: 't', thumbSubtitle: '쉬운 부제' });
  assert.deepEqual(I.readCornerMeta(d, corners), before, 'friendlyCorners 없는 발행정보는 그대로');
  C.writeJsonAtomic(path.join(d, '발행정보.json'), { title: 't', friendlyCorners: friendlyAnswer().corners });
  const after = I.readCornerMeta(d, corners);
  assert.deepEqual([after[1].subtitle, after[1].keyPoints], ['AI로 공부하면 실력이 줄어들까?', friendlyAnswer().corners[0].keyPoints]);
  assert.deepEqual([after[1].sideALabel, after[1].sourceNote], [before[1].sideALabel, before[1].sourceNote], '두 입장 · 출처는 그대로');
  // 9:16 OLED: 쇼츠 summaryKo → friendly 요약 → 깔끔한 첫 요점
  assert.deepEqual(I.shortsOledMeta(after, { summaryKo: '쇼츠 요약' }, friendlyAnswer().corners)[1].keyPoints, ['쇼츠 요약']);
  assert.deepEqual(I.shortsOledMeta(after, null, friendlyAnswer().corners)[1].keyPoints, [friendlyAnswer().corners[0].summary]);
  assert.deepEqual(I.shortsOledMeta(after, null)[1].keyPoints, [friendlyAnswer().corners[0].keyPoints[0]]);

  // thumbTextOf: thumbSubtitle이 먼저, 없으면 첫 코너 카드 제목(옛 회차)
  const Auto = await loadAuto();
  const e = dir('fr4-thumb');
  C.writeJsonAtomic(path.join(e, 'brief.json'), { corners: [{ index: 1, motion: '안건 1', cardTitle: '첫 소식 제목' }] });
  C.writeJsonAtomic(path.join(e, '발행정보.json'), { title: '안건 1 | SYNK 브리핑 AI 토론 라디오' });
  assert.deepEqual(Auto.thumbTextOf(e), { title: '안건 1 | SYNK 브리핑 AI 토론 라디오', subtitle: '첫 소식 제목' });
  C.writeJsonAtomic(path.join(e, '발행정보.json'), { title: '쉬운 제목 | SYNK 브리핑 AI 라디오', thumbSubtitle: ' 클로드 이용자 2천 명이 알려 준 것 ' });
  assert.deepEqual(Auto.thumbTextOf(e), { title: '쉬운 제목 | SYNK 브리핑 AI 라디오', subtitle: '클로드 이용자 2천 명이 알려 준 것' });

  // 발행정보 --자동번역: 쉬운 제목 · 소개 · 부제 · 코너 화면 글을 짓고 그 제목 · 소개를 영어로 옮긴다
  const ep = dir('fr4-info');
  fs.writeFileSync(path.join(ep, 'youtube_chapters.txt'), '00:00 브리핑\n10:00 토론\n');
  C.writeJsonAtomic(path.join(ep, 'brief.json'), { corners: friendlyCorners().map(({ index, title, cardTitle, motion }) => ({ index, title, cardTitle, motion })) });
  const memos = [];
  const translated = [];
  const askImpl = async (q, opt) => {
    memos.push(opt.메모);
    if (opt.메모 === '라디오쉬운화면글') return { 답: JSON.stringify(friendlyAnswer()), 비용usd: 0 };
    translated.push(JSON.parse(q));
    return { 답: JSON.stringify({ title: 'Will AI homework help shrink skills?', intro: 'SYNK Brief.', chapters: '00:00 Briefing\n10:00 Debate' }), 비용usd: 0 };
  };
  assert.equal(await cli(['발행정보', ep, '--자동번역'], { askImpl }), 0);
  const info = C.readJson(path.join(ep, '발행정보.json'));
  assert.deepEqual(memos, ['라디오쉬운화면글', '라디오발행문구']);
  assert.equal(info.title, `${friendlyAnswer().episodeTitle} | SYNK 브리핑 AI 라디오`);
  assert.deepEqual([info.intro, info.thumbSubtitle, info.friendlySource, info.friendlyCorners], [friendlyAnswer().intro, friendlyAnswer().thumbSubtitle, 'hf', friendlyAnswer().corners]);
  assert.deepEqual([translated[0].title, translated[0].intro], [info.title, info.intro], '쉬운 제목 · 소개를 영어로 옮긴다');
  assert.equal(info.en.title, 'Will AI homework help shrink skills?');
  // 허깅페이스가 화면 글을 못 지으면 로컬 폴백으로 채우고 번역은 이어 간다
  const ep2 = dir('fr4-info-fallback');
  fs.writeFileSync(path.join(ep2, 'youtube_chapters.txt'), '00:00 브리핑\n10:00 토론\n');
  C.writeJsonAtomic(path.join(ep2, 'brief.json'), C.readJson(path.join(ep, 'brief.json')));
  assert.equal(await cli(['발행정보', ep2, '--자동번역'], { askImpl: async (q, opt) => (opt.메모 === '라디오쉬운화면글' ? { 답: '{}' } : askImpl(q, opt)) }), 0);
  const info2 = C.readJson(path.join(ep2, '발행정보.json'));
  assert.equal(info2.friendlySource, 'fallback');
  assert.equal(info2.title, `${T.fallbackFriendlyDisplay({ corners: C.readJson(path.join(ep, 'brief.json')).corners }).episodeTitle} | SYNK 브리핑 AI 라디오`);
  assert.equal(info2.friendlyCorners.length, 2);
});

// ── 2026-12-06 개편 교차 검수(GPT 6.2 Sol P1 7건 · Claude Fable 5.2 P1 · P2) 회귀 ─────────
test('XR1: 맞춤 지시문은 200자 안건도 500자 안에 들고, 안건 끝 마침표가 겹치지 않으며, 핵심 지침을 그대로 싣는다', () => {
  const motion = `${'가'.repeat(199)}.`;
  for (const format of ['토론', '비평']) {
    const p = B.buildFocusPrompt({ format, motion });
    assert.ok(p.length <= B.FOCUS_PROMPT_MAX, `${format}: ${p.length}`);
    assert.ok(p.includes(`${'가'.repeat(199)}. `) && !p.includes('..'), `${format}: 마침표 하나`);
    assert.ok(p.includes(FOCUS_MUST));
  }
  assert.ok(B.buildFocusPrompt({ format: '토론', motion: `${'가'.repeat(200)}` }).length <= 500, '200자 안건');
  assert.throws(() => B.buildFocusPrompt({ format: '토론', motion: '가'.repeat(230) }), (e) => e.code === 'FOCUS_PROMPT_TOO_LONG');
});

const neutralCard = (title, motion) => strongCard({ title, summary: '', whyUs: '', debate: { ...strongCard().debate, motion, fit: 'some', sideA: [], sideB: [] } });
test('XR2: 토론 통과 3장 + 중립 2장이면 1 · 4부가 중립 카드를 가져가 2 · 3부와 예비 5부 몫 토론 카드 셋을 남긴다', () => {
  const debates = ['구글 클로드 일자리 공부 통역', '오픈AI 학생 무료 구독 요금', '챗GPT 저작권 영상 콘텐츠'].map((t, i) => massCard(t, `토론 안건 ${i + 1}`));
  const neutrals = [neutralCard('중립 소식 하나', '중립 안건 하나'), neutralCard('중립 소식 둘', '중립 안건 둘')];
  const cards = [...debates, ...neutrals];
  assert.ok(B.massAppealScore(debates[0]) > B.massAppealScore(neutrals[0]), '보호가 없으면 1부가 토론 카드를 가져갈 조건');
  const corners = B.assignCorners(cards);
  const by = Object.fromEntries(corners.map((c) => [c.role, c.card?.title]));
  assert.ok(neutrals.some((n) => n.title === by.briefing), `1부는 중립: ${by.briefing}`);
  assert.ok(neutrals.some((n) => n.title === by.reflection), `4부는 중립: ${by.reflection}`);
  const reserve = B.selectReserveCorner(cards, { usedTitles: corners.map((c) => c.card?.title).filter(Boolean) });
  assert.ok(reserve && debates.some((d) => d.title === reserve.card.title), '예비 5부 토론 카드가 남는다');
  // 중립 카드가 없으면 예전처럼 대중 공감 최고 카드가 1부
  assert.equal(B.assignCorners(debates).find((c) => c.role === 'briefing').card.title, debates[0].title);
});

test('XR3: 브리프 --예비는 이미 통과한 1~4부의 파일과 briefHash를 그대로 두고 5부만 더해, 정규화된 1~4부가 pending으로 돌아가지 않는다(--덮어쓰기면 새로 짠다)', () => {
  const out = dir('xr3-reserve');
  const base = [strongCard({ title: '첫 카드' }), strongCard({ title: '둘째 카드' }), strongCard({ title: '셋째 카드' }), strongCard({ title: '넷째 카드' })];
  const first = B.writeEpisodeBrief(out, base, { collectedAt: '2026-12-05' });
  assert.equal(first.held.length, 0);
  const files = () => Object.fromEntries([1, 2, 3, 4].flatMap((i) => B.SOURCE_FILES.concat('focus_prompt.txt', 'corner.json').map((n) => {
    const f = path.join(out, 'brief', `corner_0${i}`, n);
    return [f, fs.readFileSync(f, 'utf8')];
  })));
  const before = files();
  const state = N.createEpisodeState({ episodeId: 'xr3', corners: first.corners });
  for (const c of state.corners) Object.assign(c, { state: 'normalized', briefHash: first.corners.find((b) => b.index === c.index).briefHash });
  // 다음 수집에는 더 점수 높은 새 카드가 섞여 있어도(그대로 다시 배정하면 1~4부가 바뀐다) 1~4부는 지킨다
  const newer = [strongCard({ title: '새로 들어온 구글 클로드 일자리 카드' }), strongCard({ title: '예비 후보 카드' }), ...base];
  const again = B.writeEpisodeBrief(out, newer, { collectedAt: '2026-12-06', reserve: true });
  assert.deepEqual(again.corners.filter((c) => !c.reserve).map((c) => c.briefHash), first.corners.map((c) => c.briefHash));
  assert.deepEqual(again.corners.filter((c) => !c.reserve).map((c) => c.cardTitle), first.corners.map((c) => c.cardTitle));
  assert.deepEqual(files(), before, '1~4부 파일은 한 글자도 바뀌지 않는다');
  const r = again.corners.find((c) => c.index === 5);
  assert.equal(r.gate.status, 'ok');
  assert.ok(!base.some((b) => b.title === r.cardTitle), `5부는 1~4부에 없던 카드: ${r.cardTitle}`);
  assert.ok(fs.existsSync(path.join(out, 'brief', 'corner_05', 'focus_prompt.txt')));
  assert.deepEqual(C.readJson(path.join(out, 'brief.json')).corners.map((c) => c.index), [1, 2, 3, 4, 5]);
  N.addReserveCorner(state, B.RESERVE_CORNER);
  assert.deepEqual(N.applyBriefToState(state, again.corners, first), [], '정규화된 코너를 되돌리지 않는다');
  assert.ok(state.corners.filter((c) => c.index <= 4).every((c) => c.state === 'normalized'));
  // --덮어쓰기면 새 카드로 처음부터 다시 배정한다
  const redo = B.writeEpisodeBrief(out, newer, { collectedAt: '2026-12-06', reserve: true, overwrite: true });
  assert.ok(redo.corners.some((c) => c.cardTitle === '새로 들어온 구글 클로드 일자리 카드' && !c.reserve));
});

test('XR4: 쉬운 화면 글 폴백은 GPT-5 · 괄호 속 적용 조건을 지우지 않고, 스펙 조각 요점은 빼며, 모자라면 상투문 대신 비운다', () => {
  assert.equal(T.plainFriendly('GPT-5 학생 무료 (학생만, 6월까지)'), 'GPT-5 학생 무료 (학생만, 6월까지)');
  for (const w of ['20B 모델', '2nm 공정', '5G 망', '3D 프린팅']) assert.equal(T.plainFriendly(w), w);
  const fb = T.fallbackFriendlyDisplay({ corners: [
    { index: 1, title: '브리핑', cardTitle: 'GPT-5 학생 무료 공개', motion: 'GPT-5를 학생에게 무료로 열어야 한다(학생만, 6월까지)',
      keyFacts: [{ text: 'MedAgentBench 점수가 올랐다.' }, { text: 'A3B 구조로 TPS가 늘었다.' }, { text: 'KV 캐시를 줄였다.' }, { text: 'n-gram 겹침과 F1을 쟀다.' }, { text: '학생은 6월까지 무료로 쓴다.' }] },
    { index: 2, title: '토론', cardTitle: '교육 정책', motion: '학교는 AI 숙제 규칙을 정해야 한다',
      keyFacts: [{ text: '교육부가 지침을 냈다.' }, { text: '학생 절반이 AI로 숙제한다.' }] },
  ] });
  assert.match(fb.corners[0].headline, /GPT-5/);
  assert.match(fb.corners[0].headline, /\(학생만, 6월까지\)/);
  assert.deepEqual(fb.corners[0].keyPoints, [], '스펙 없는 원문 요점이 하나뿐이면 비운다');
  assert.deepEqual(fb.corners[1].keyPoints, ['교육부가 지침을 냈다', '학생 절반이 AI로 숙제한다']);
  const all = JSON.stringify(fb);
  for (const generic of ['찬성 쪽은 어떤 기회를 보나', '반대 쪽은 무엇을 걱정하나', '이번 주 어떤 발표가 있었는지 쉽게 정리']) assert.ok(!all.includes(generic), generic);
  for (const c of fb.corners) assert.ok(c.summary.length <= 70, c.summary);
});

test('XR5: 허깅페이스 화면 글은 숫자를 코너마다 그 코너 원문으로, 제목 · 부제는 1부 원문으로 재고, 스펙 약어 · 70자 넘는 요약을 받지 않는다', async () => {
  const corners = [
    { index: 1, title: '브리핑', cardTitle: '클로드 이용자 2천 명 웰빙 연구', motion: 'AI 공부 습관을 가르쳐야 한다', keyFacts: [{ text: '이용자 2천 명을 조사했다.' }], sideA: [], sideB: [] },
    { index: 2, title: '토론', cardTitle: '구글 70개 언어 통역', motion: '실시간 통역을 공공 교육에 써야 한다', keyFacts: [{ text: '70개 언어를 지원한다.' }], sideA: [], sideB: [] },
  ];
  const answer = (over = {}) => ({
    episodeTitle: 'AI로 공부하면 실력이 늘까?', thumbSubtitle: '이용자 2천 명이 알려 준 것', intro: 'SYNK 브리핑입니다.\n- AI로 공부해도 될까?\n- 70개 언어 통역을 학교에 쓸까?',
    corners: [
      { index: 1, headline: 'AI로 공부하면 실력이 줄까?', summary: '이용자 2천 명 조사로 공부 습관을 짚어 봅니다.', keyPoints: ['이용자 2천 명 조사', '실력이 줄 수 있다는 걱정', '과제 도구로만 쓰자는 제안'] },
      { index: 2, headline: '70개 언어 통역, 학교에 쓸까?', summary: '말하는 즉시 통역해 주는 AI를 교실에 들일지 따져 봅니다.', keyPoints: ['70개 언어를 바로 통역', '수업 장벽이 낮아져요', '틀린 통역이 걱정돼요'] },
    ],
    ...over,
  });
  let asked = null;
  const ok = await T.generateFriendlyDisplayWithHf({ corners, askImpl: async (q, opt) => { asked = opt; return { 답: JSON.stringify(answer()) }; } });
  assert.equal(ok.source, 'hf');
  assert.doesNotMatch(asked.시스템, /four key questions/);
  assert.match(asked.시스템, /each corner's core question without adding new numbers/);
  const rejects = (over, why) => assert.rejects(T.generateFriendlyDisplayWithHf({ corners, maxRetries: 0, askImpl: async () => ({ 답: JSON.stringify(answer(over)) }) }), (e) => e.badAnswer === true, why);
  const c = answer().corners;
  await rejects({ corners: [c[0], { ...c[1], summary: '이용자 2천 명이 쓰는 통역 AI를 교실에 들일지 따져 봅니다.' }] }, '2부에 1부 숫자');
  await rejects({ corners: [{ ...c[0], keyPoints: ['70개 언어로 공부', c[0].keyPoints[1], c[0].keyPoints[2]] }, c[1]] }, '1부 요점에 2부 숫자');
  await rejects({ episodeTitle: '70개 언어 통역, 학교에 쓸까?' }, '제목은 1부 원문 숫자만');
  await rejects({ thumbSubtitle: '70개 언어 통역 이야기' }, '부제는 1부 원문 숫자만');
  await rejects({ thumbSubtitle: 'M4 칩 이야기' }, '부제 스펙');
  await rejects({ corners: [{ ...c[0], headline: 'A3B 구조, 쉽게 말하면?' }, c[1]] }, '헤드라인 스펙');
  await rejects({ corners: [{ ...c[0], summary: '35B 모델로 공부 습관을 짚어 봅니다.' }, c[1]] }, '요약 스펙');
  await rejects({ corners: [{ ...c[0], summary: '가'.repeat(71) }, c[1]] }, '요약 70자');
});

test('XR6: 쉬운 화면 글 입력은 합본에 든 코너만 쓰고, 합본 전에는 예비 5부를 뺀다', async () => {
  const ep = dir('xr6-friendly');
  fs.writeFileSync(path.join(ep, 'youtube_chapters.txt'), '00:00 브리핑\n10:00 토론\n');
  C.writeJsonAtomic(path.join(ep, 'brief.json'), { corners: [
    ...friendlyCorners().map(({ index, title, cardTitle, motion }) => ({ index, title, cardTitle, motion })),
    { index: 5, title: '보강 토론·브리핑', cardTitle: '쓰지 않은 예비 카드', motion: '예비 안건', reserve: true },
  ] });
  const seen = [];
  const askImpl = async (q, opt) => {
    if (opt.메모 === '라디오쉬운화면글') { seen.push(JSON.parse(q).corners.map((x) => x.index)); return { 답: JSON.stringify(friendlyAnswer()) }; }
    return { 답: JSON.stringify({ title: 'T', intro: 'I', chapters: '00:00 Briefing\n10:00 Debate' }) };
  };
  assert.equal(await cli(['발행정보', ep, '--자동번역'], { askImpl }), 0);
  assert.deepEqual(seen[0], [1, 2]);
  assert.ok(!C.readJson(path.join(ep, '발행정보.json')).intro.includes('예비'));
  // 합본에 5부가 실제로 들어갔으면 넣는다
  C.writeJsonAtomic(path.join(ep, 'chapters.json'), { corners: [{ index: 1 }, { index: 2 }, { index: 5 }] });
  fs.rmSync(path.join(ep, '발행정보.json'));
  await cli(['발행정보', ep, '--자동번역'], { askImpl });
  assert.deepEqual(seen[1], [1, 2, 5]);
});

test('XR7: 용어 사전은 MIT 교수 · 칩거 · 정렬된 목록 · lean 운영을 잡지 않고, API를 과금 방식으로 단정하지 않는다', () => {
  const terms = (text) => B.detectJargon(strongCard({ title: text, summary: '', whyUs: '', facts: [], debate: { ...strongCard().debate, motion: text, keyFacts: [], policy: [], sideA: [], sideB: [] } })).map((t) => t.term);
  assert.ok(!terms('MIT 교수 연구팀이 발표했다').includes('MIT 라이선스'));
  assert.ok(terms('MIT 라이선스로 공개했다').includes('MIT 라이선스'));
  assert.ok(terms('라이선스는 MIT다').includes('MIT 라이선스'));
  assert.ok(!terms('아파치 헬기 이야기').includes('Apache 라이선스'));
  assert.ok(terms('Apache 2.0으로 풀었다').includes('Apache 라이선스'));
  assert.ok(!terms('칩거하던 연구자').includes('AI 반도체'));
  assert.ok(terms('국산 칩, 가중치 공개').includes('AI 반도체'));
  assert.ok(!terms('정렬된 목록을 보여 준다').includes('정렬(얼라인먼트)'));
  assert.ok(terms('AI 정렬 연구').includes('정렬(얼라인먼트)'));
  assert.ok(!terms('lean 운영 방식').includes('Lean 증명'));
  assert.ok(terms('Lean 4로 증명했다').includes('Lean 증명'));
  const api = B.AI_JARGON_GLOSSARY.find((g) => g.term === 'API');
  assert.equal(api.plain, '프로그램끼리 기능을 주고받는 연결 통로(직접 무겁게 설치하지 않고 필요한 기능만 연결해 쓰는 방식)');
  assert.doesNotMatch(api.plain, /돈|요금|과금/);
});

test('XR8: 16:9 OLED mainOledMeta는 쉬운 제목 · 요약을 올리고 요점이 있으면 원문 입장 표를 비우며, 쇼츠 폴백은 짧은 감탄 질문을 제목으로 삼지 않는다', () => {
  const base = {
    1: { title: '금주의 AI·오픈소스 브리핑', subtitle: '원문 안건', keyPoints: ['쉬운 요점 1', '쉬운 요점 2'], sideALabel: '원문 A', sideBLabel: '원문 B' },
    2: { title: '산업 충격 빅매치 토론', subtitle: '원문 안건 2', keyPoints: [], sideALabel: '원문 A2', sideBLabel: '원문 B2' },
  };
  assert.equal(I.mainOledMeta(base, []), base, 'friendlyCorners가 없는 옛 회차는 그대로');
  const out = I.mainOledMeta(base, [
    { index: 1, headline: 'AI를 쓰면 내 능력이 떨어질까?', summary: '클로드 이용자 2천 명을 추적한 연구입니다.' },
    { index: 2, headline: '유럽에서 시작된 AI 새로운 규칙', summary: '생성물 표시 규칙을 따져 봅니다.' },
  ]);
  assert.equal(out[1].title, 'AI를 쓰면 내 능력이 떨어질까?');
  assert.equal(out[1].subtitle, '클로드 이용자 2천 명을 추적한 연구입니다.');
  assert.equal('sideALabel' in out[1], false);
  assert.equal('sideBLabel' in out[1], false);
  assert.deepEqual(out[1].keyPoints, ['쉬운 요점 1', '쉬운 요점 2']);
  assert.equal(out[2].sideALabel, '원문 A2', '쉬운 요점이 비어 있으면 입장 표를 보존한다');
  assert.equal(out[2].sideBLabel, '원문 B2');
  const shortFb = T.fallbackShortMeta({
    highlight: { id: 'hl_1', text: '오, 웰빙 연구요? AI를 쓰면 진짜 우리 능력이 떨어질까요?', corner: 1 },
    cornerMeta: { 1: { title: '브리핑', subtitle: '교육 과정은 AI를 과제 도구로만 가르쳐야 한다' } },
  });
  assert.ok(!shortFb.title.startsWith('오, 웰빙 연구요?'), `짧은 추임새 금지: ${shortFb.title}`);
  assert.match(shortFb.title, /AI를 쓰면 진짜 우리 능력이 떨어질까요\? #Shorts/);
  assert.ok(T.SHORT_SUMMARY_EN_MAX >= 220);
});

test('긴 영상 줄바꿈은 폭 안에서 외톨이 낱말을 옮기고, 피할 수 없으면 경고할 수 있다', () => {
  assert.deepEqual(S.wrapLines('가 나 다라마바', 6), ['가', '나 다라마바']);
  assert.deepEqual(S.wrapLines('단독 낱말', 8), ['단독 낱말']);
  assert.equal(S.isOrphanLine(['한 줄']), false);
  assert.equal(S.isOrphanLine(['첫 줄', '둘째 줄']), false);
  const lines = S.wrapLines('긴첫낱말 긴끝낱말', 5);
  assert.equal(S.isOrphanLine(lines), true);
  assert.equal(lines.join(' '), '긴첫낱말 긴끝낱말');
});

test('긴 영상 도입부는 목소리와 전환이 같은 밀리초면 통과하고 1ms라도 겹치거나 시각이 없으면 막는다', async () => {
  const { checkIntroTiming } = await loadNarration();
  const voice = { enabled: true, startSec: 0.72, durationSec: 6 };
  checkIntroTiming(voice, 6.72);
  checkIntroTiming({ enabled: false }, 0);
  assert.throws(() => checkIntroTiming(voice, 6.719), /목소리 종료.*전환/);
  assert.throws(() => checkIntroTiming({ enabled: true, startSec: 0 }, 6.72), /시각이 없어/);
  assert.throws(() => checkIntroTiming(voice, NaN), /시각이 없어/);
});

test('긴 영상 도구 판은 실제 git의 같은 판, 앞선 판, 갈라진 판과 오프라인 기록을 구분한다', async () => {
  const { checkToolVersion } = await import('../tools/라디오제작/lib/도구판.mjs');
  const upstream = dir('version-upstream'), local = dir('version-local'), logs = [];
  const git = (cwd, args) => childProcess.execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=NUL', ...args], { cwd, stdio: 'pipe', windowsHide: true });
  git(upstream, ['init', '-b', 'master']);
  git(upstream, ['commit', '--allow-empty', '-m', 'base']);
  git(local, ['clone', upstream, '.']);
  const check = () => checkToolVersion({ cwd: local, log: m => logs.push(m) });
  assert.deepEqual(check(), { fresh: true, behind: 0 });
  assert.deepEqual(logs, []);
  git(upstream, ['commit', '--allow-empty', '-m', 'remote']);
  assert.deepEqual(check(), { fresh: true, behind: 1 });
  git(local, ['merge', '--ff-only', 'origin/master']);
  git(local, ['commit', '--allow-empty', '-m', 'local']);
  assert.deepEqual(check(), { fresh: true, behind: 0 });
  git(upstream, ['commit', '--allow-empty', '-m', 'next']);
  assert.deepEqual(check(), { fresh: true, behind: 1 });
  assert.match(logs.at(-1), /커밋 1개/);
  git(local, ['remote', 'set-url', 'origin', path.join(upstream, 'absent')]);
  assert.deepEqual(check(), { fresh: false, behind: 1 });
  assert.ok(logs.some(m => m.includes('저장된 origin/master')));
  git(local, ['update-ref', '-d', 'refs/remotes/origin/master']);
  assert.deepEqual(check(), { fresh: false, behind: null });
  assert.match(logs.at(-1), /계속/);
});

test('긴 영상 계정 확인은 늦게 뜨는 계정도 기다리고 주입한 제한에서 끝난다', async () => {
  const AsyncFunction = (async () => {}).constructor;
  const run = async (limit, labels) => {
    let now = 0, reads = 0;
    const messages = [];
    const page = { goto() {}, close() {}, evaluate(fn) {
      if (fn.toString().includes('aria-label*="@')) return labels[reads++] || '';
      return { ready: true };
    } };
    const script = N.buildEgoScript('check', { space: 's', notebookUrl: 'u', accountWaitMs: limit,
      expectedEmail: 'radio@example.com', timeoutMs: 100 });
    await new AsyncFunction('taskSpace', 'console', 'Date', 'setTimeout', script)(
      async () => ({ newPage: async () => page }), { log: line => messages.push(JSON.parse(line)) },
      { now: () => now }, (fn, ms) => { now += ms; fn(); });
    return { result: messages.at(-1).result, now };
  };
  assert.equal(N.accountWaitMs('bad'), 120000);
  assert.equal(N.accountWaitMs('25'), 25);
  const delayed = await run(120000, [...Array(22).fill(''), 'radio@example.com']);
  assert.ok(delayed.result.ready && delayed.now > 10000);
  const expired = await run(20, []);
  assert.equal(expired.now, 20);
  assert.match(expired.result.error, /제한 시간/);
  assert.equal((await run(120000, ['other@example.com'])).now, 0);
});

// 같은 글꼴 모양의 획을 가진 5초짜리 표본. 자막 카드 안쪽과 OLED 바깥에도 밝은 장식을 놓는다.
function writeLongformSample(file, { jump = false, omitCaptionsAfter = Infinity } = {}) {
  const width = 480, height = 270, frames = 150;
  const pixels = Buffer.alloc(width * height * frames, 16);
  for (let f = 0; f < frames; f++) {
    const fill = (x, y, w, h) => {
      for (let row = y; row < y + h; row++) {
        const i = (f * height + row) * width + x;
        pixels.fill(235, i, i + w);
      }
    };
    const block = (cx, y, scale) => {
      for (let k = -3; k <= 3; k++) {
        const x = Math.round(cx + k * 8 * scale);
        fill(x, y, 2, Math.round(9 * scale));
        fill(x, y, Math.round(5 * scale), 2);
      }
    };
    fill(65, 55, 30, 4);
    fill(225, 241, 30, 1);
    const scale = 1 + f / 500 + (jump && f === 74 ? 0.45 : 0);
    block(230, 120, scale);
    if (f / 30 < omitCaptionsAfter) block(240, 245, 1);
  }
  const r = childProcess.spawnSync(C.ffmpegBin(), ['-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray',
    '-s', '480x270', '-r', '30', '-i', 'pipe:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', file],
  { input: pixels, windowsHide: true });
  assert.equal(r.status, 0, String(r.stderr));
}

test('긴 영상의 실제 MP4 검수와 패키지에서 자막 누락과 한 프레임의 돌리 계단을 차단한다', { skip: !hasFfmpeg && 'ffmpeg 없음' }, async () => {
  const { inspectLongform } = await import('../tools/라디오제작/lib/영상검수.mjs');
  const p = packageEp('longform-qa');
  const videoPath = path.join(p.d, 'render', 'episode_16x9.mp4');
  const rects = Array.from({ length: 150 }, () => [600, 240, 680, 360]);
  p.put('dolly.json', { rects });
  const koText = '1\n00:00:00,000 --> 00:00:02,000\n함께 보는\n오늘\n\n2\n00:00:03,000 --> 00:00:05,000\n다음 소식\n';
  const manifest = { mode: '16x9', studio: { theme: 'studio3d', dollyVideo: 'dolly.mp4', dollyRects: 'dolly.json', hardsubs16x9: true },
    hardsubs: [...K.srtCues(koText)].map(c => ({ startSec: c.startMs / 1000, endSec: c.endMs / 1000, text: c.text })) };
  p.put('render_manifest.json', manifest);
  p.put('subtitles-ko.srt', koText);
  p.put('subtitles-ko.meta.json', { ...p.files['subtitles-ko.meta.json'], koSrtSha256: C.sha256(koText) });
  const inspect = () => inspectLongform({ episodeDir: p.d, videoPath, manifest, koText, enText: p.files['subtitles-en.srt'], log() {} });
  const setMeta = (more = {}) => p.put('render/episode_16x9.meta.json', { ...p.files['render/episode_16x9.meta.json'],
    manifestSha256: C.sha256File(path.join(p.d, 'render_manifest.json')), mp4Sha256: C.sha256File(videoPath), ...more });
  writeLongformSample(videoPath);
  setMeta();
  const ok = inspect();
  assert.equal(ok.captions, 2);
  assert.equal(ok.pairs, 149);
  assert.deepEqual(ok.orphanCues, [], 'SRT의 둘째 줄이 한 낱말이어도 영상에 한 줄만 보이면 통과한다');
  assert.equal(await cli(['영상검수', p.d]), 0);
  assert.equal(await cli(['패키지', p.d]), 0);
  const published = path.join(p.d, '발행', '01-synkbrief-youtube', 'video.mp4');
  const oldSha = C.sha256File(published);

  writeLongformSample(videoPath, { omitCaptionsAfter: 2 });
  setMeta();
  await assert.rejects(cli(['패키지', p.d, '--초안']), /4.000초 영상에서 한국어 자막/);
  writeLongformSample(videoPath, { jump: true });
  setMeta();
  await assert.rejects(cli(['패키지', p.d]), /돌리에서 이웃 프레임/);
  assert.equal(C.sha256File(published), oldSha);
  manifest.studio.hardsubs16x9 = false;
  assert.throws(inspect, /그릴 한국어 자막이 없습니다/);
  manifest.studio.hardsubs16x9 = true;
  manifest.hardsubs = [];
  assert.throws(inspect, /그릴 한국어 자막이 없습니다/);
  setMeta({ introOffsetSec: 6.75, introNarration: { enabled: true, startSec: 1, durationSec: 5.73 } });
  await assert.rejects(cli(['패키지', p.d]), /종료 6.73초보다 장면 전환 6.72초/);
});

test('긴 영상의 308번 한 줄과 두 줄 교정본은 통과하고, 실제 둘째 줄이 한 낱말이면 SRT에 줄바꿈이 없어도 경고한다', { skip: !hasFfmpeg && 'ffmpeg 없음' }, async () => {
  const { inspectLongform } = await import('../tools/라디오제작/lib/영상검수.mjs');
  const episodeDir = dir('screen-orphan'), videoPath = path.join(episodeDir, 'captions.mp4');
  const first = '계속해서 혁신이 위축된다고', last = '걱정하시지만요';
  const flat = first + ' ' + last;
  fs.copyFileSync(path.join(REPO, 'docs/브랜드_폰트/SUIT/SUIT-SemiBold.otf'), path.join(episodeDir, 'semi.otf'));
  const draw = (text, y, range) => "drawtext=fontfile=semi.otf:fontsize=42:fontcolor=white:" +
    "text='" + text + "':x=(w-tw)/2:y=" + y + ":enable='between(n," + range + ")'";
  const filters = [
    "drawbox=x=938:y=951:w=44:h=3:c=white:t=fill:enable='lte(n,2)'",
    draw(flat, 976, '0,2'),
    draw('계속해서 혁신이', 920, '3,5'), draw('위축된다고 ' + last, 976, '3,5'),
    draw(first, 920, '6,8'), draw(last, 976, '6,8'),
    draw('다음 소식', 976, '9,26'), draw('오늘 마실', 920, '27,29'), draw('물', 976, '27,29'),
    draw('다음 소식', 976, '30,35'),
  ];
  const result = childProcess.spawnSync(C.ffmpegBin(), ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
    'color=c=0x181818:s=1920x1080:r=30:d=1.2', '-vf', filters.join(','), '-c:v', 'libx264', '-preset', 'ultrafast', '-y', videoPath],
  { cwd: episodeDir, windowsHide: true });
  assert.equal(result.status, 0, String(result.stderr));

  const texts = [first + '\n' + last + '.', first + '\n' + last + '.', flat, ...Array(6).fill('다음 소식'), '오늘 마실 물', '다음 소식', '다음 소식'];
  const koText = texts.map((s, i) => `${i + 1}\n${C.srtTime(i * 100)} --> ${C.srtTime((i + 1) * 100)}\n${s}\n`).join('\n');
  const enText = '1\n00:00:00,000 --> 00:00:01,200\nRadio briefing\n';
  const manifest = { studio: { hardsubs16x9: true },
    hardsubs: texts.map((text, i) => ({ startSec: i / 10, endSec: (i + 1) / 10, text })) };
  const logs = [];
  const args = { episodeDir, videoPath, manifest, koText, enText, log: m => logs.push(m) };
  const report = inspectLongform(args);
  assert.deepEqual(report.orphanCues, ['화면 3번 (0.233초)', '화면 10번 (0.933초)']);
  assert.equal(report.captions, 12);
  assert.equal(report.twoLineCaptions, 3);
  assert.equal(logs.filter(m => m.includes('둘째 줄')).length, 1);

  // 별도 SRT만 제공하는 클래식 본편은 파일에 적힌 줄바꿈을 계속 점검한다.
  assert.deepEqual(inspectLongform({ ...args, manifest: {} }).orphanCues, ['ko 0초', 'ko 0.1초']);
});

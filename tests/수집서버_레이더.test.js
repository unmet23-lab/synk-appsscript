'use strict';
// 수집 서버 레이더(12-07) — PULSE 해외 수주 브리프(pulse-briefs-grok)와 AI 영상 엔진 속보(engine-news-grok)가
// 서버 내보내기(radar-json) → PC 받기(.tmp/레이더/) → 레이더 후속 처리(영문 제안 초안 · 공식 속보 큐) → 아침 점검 알림까지 끊기지 않고 가는지 본다.
// 서버 대신 임시 폴더를, ssh 대신 가짜 실행 파일(이 PC의 파이썬으로 같은 원격 원문을 돌림)을 끼운다. 바깥 인터넷을 열지 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const REPO = path.resolve(__dirname, '..');
const 코드 = path.join(REPO, 'tools', '수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);
const { 받기, 자리정하기 } = require(path.join(코드, '받기.cjs'));
const 펄스 = require(path.join(REPO, 'tools', 'lib', '펄스제안서틀.js'));
const 레이더 = require(path.join(REPO, 'tools', '레이더후속처리.js'));
const 아침점검 = require(path.join(REPO, 'tools', '아침점검.js'));
const python = process.platform === 'win32' ? 'python' : 'python3';

const 임시 = (이름) => fs.mkdtempSync(path.join(os.tmpdir(), `synk-radar-${이름}-`));
const 나무 = (dir, 앞 = '') => (fs.existsSync(dir)
  ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? 나무(path.join(dir, e.name), 앞 + e.name + '/') : [앞 + e.name])).sort()
  : []);
const 글 = (f) => fs.readFileSync(f, 'utf8');
const 사실 = (name, value, sourceUrl = 'https://example.org/src', quote = '원문') => ({ name, value, sourceUrl, quote });

/* ── 카드 만들기 ───────────────────────────────────────── */

const 브리프 = (더 = {}, 사실들 = {}) => {
  const f = { 갈래: '용역', 형식: '숏폼', 예산: '$300/video', 마감: '2026-12-20', 조건: '9:16, 3편', ...사실들 };
  return {
    section: 'contest', title: 'AI product ad for skincare launch', url: 'https://twine.net/projects/abc123', officialUrl: null,
    organizer: 'Glow Labs', round: null, summary: 'Three 15s vertical AI ads for a skincare launch.',
    facts: Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => 사실(k, v)),
    deadline: '2026-12-20', eligibility: null, aiClause: 'allowed', whyUs: '숏폼 광고 맞춤', debate: null, mediaRefs: [], ...더,
  };
};
const 엔진카드 = (더 = {}, 상태 = '공식 확인') => ({
  section: 'benchmark', title: 'Kling 3.1 adds native 4K output', url: 'https://x.com/kling_ai/status/1', officialUrl: 'https://kling.ai/blog/kling-3-1',
  organizer: 'Kuaishou', round: null, summary: '4K 출력과 립싱크 개선.',
  facts: [
    ...(상태 === null ? [] : [사실('엔진 상태', 상태, 'https://kling.ai/blog/kling-3-1')]),
    사실('대상 부서', 'CONTENTS, MARKETING'), 사실('변경 내용', '4K 출력'), 사실('단가·약관', '크레딧 20% 인상'), 사실('한계·주의', '10초 상한'),
  ],
  deadline: null, eligibility: null, aiClause: null, whyUs: '이번 주 4K 시험', debate: null, mediaRefs: [], ...더,
});
const 레이더본 = (job, cards, slotKst = '2026-12-07 07:45') => JSON.stringify({
  schema: 'synk-collect-radar/v1', job, section: job.startsWith('pulse') ? 'contest' : 'benchmark', finder: 'grok', model: 'grok-4',
  slot: '2026-12-06T22:45:00.000Z', slotKst, finishedAt: null, answer: { report: '보고', unavailable: [], cards },
}, null, 2) + '\n';

/* ── A. 서버 내보내기 ─────────────────────────────────── */

test('내보내기(radar-json): exports/radar/<날짜>/서버_<일>-<HHmm>.md · .json 짝으로 쓰고, synk-collect-radar/v1이며 토론 칸 · 화면 자료를 비우고, 다시 내보내도 -2가 생기지 않는다', async () => {
  const { 내보내기, 레이더json, 레이더꼴 } = await 부르기('lib/내보내기.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 목록 = 목록읽기();
  const 펄스일 = 목록.find((j) => j.id === 'pulse-briefs-grok'), 엔진일 = 목록.find((j) => j.id === 'engine-news-grok');
  const 뿌리 = 임시('export');
  try {
    const 카드 = { ...브리프(), debate: { motion: '남은 토론', keyFacts: [] }, mediaRefs: [{ url: 'https://example.org/a.png', type: 'image', label: 'x', sourceName: 'y' }] };
    const raw = { job: 펄스일.id, section: 'contest', who: 'grok', model: 'grok-4', slot: '2026-12-06T22:45:00.000Z', finishedAt: '2026-12-06T22:58:00.000Z', status: 'ok', code: null, redacted: 0, text: '보고 글', cards: [카드] };
    const f = 내보내기(뿌리, raw, 펄스일);
    assert.equal(f, path.join(뿌리, 'exports', 'radar', '2026-12-07', '서버_pulse-briefs-grok-0745.md'));
    assert.deepEqual(나무(path.join(뿌리, 'exports')), ['radar/2026-12-07/서버_pulse-briefs-grok-0745.json', 'radar/2026-12-07/서버_pulse-briefs-grok-0745.md']);
    const j = JSON.parse(글(f.replace(/\.md$/, '.json')));
    assert.equal(레이더꼴, 'synk-collect-radar/v1');
    assert.deepEqual([j.schema, j.job, j.section, j.finder, j.model, j.slotKst, j.answer.report], ['synk-collect-radar/v1', 'pulse-briefs-grok', 'contest', 'grok', 'grok-4', '2026-12-07 07:45', '보고 글']);
    assert.equal(j.answer.cards.length, 1);
    assert.equal(j.answer.cards[0].debate, null, '토론 칸은 비운다');
    assert.deepEqual(j.answer.cards[0].mediaRefs, [], '화면 자료는 비운다');
    assert.deepEqual(j.answer.cards[0].facts.find((x) => x.name === '예산'), 사실('예산', '$300/video'));
    assert.deepEqual(레이더json(raw), j);
    assert.doesNotMatch(글(f), /토론 안건|화면 자료/, 'md에도 토론 · 화면 자료 줄이 없다');
    assert.match(글(f), /AI product ad for skincare launch/);

    assert.equal(내보내기(뿌리, raw, 펄스일), f, '같은 원문은 같은 자리');
    assert.equal(나무(path.join(뿌리, 'exports')).length, 2, '-2가 생기지 않는다');

    const 엔진raw = { ...raw, job: 엔진일.id, section: 'benchmark', slot: '2026-12-06T23:15:00.000Z', cards: [엔진카드()] };
    assert.equal(내보내기(뿌리, 엔진raw, 엔진일), path.join(뿌리, 'exports', 'radar', '2026-12-07', '서버_engine-news-grok-0815.md'));
    assert.equal(내보내기(뿌리, { ...raw, status: 'failed' }, 펄스일), null, '실패한 원문은 내보내지 않는다');
  } finally { fs.rmSync(뿌리, { recursive: true, force: true }); }
});

test('설치: collectFiles()가 두 레이더 요청문을 목록.json에서 읽어 자동으로 싣는다', async () => {
  const { collectFiles } = await import(pathToFileURL(path.join(코드, '설치.mjs')).href);
  const files = collectFiles().map((f) => path.relative(코드, f).split(path.sep).join('/'));
  assert.ok(files.includes('요청문/pulse-briefs-grok.md'));
  assert.ok(files.includes('요청문/engine-news-grok.md'));
});

test('요청문 · 조건표: 레이더 요청문은 공식 확인과 소문을 나누고, 수주 브리프는 갈래 용역과 예산 기준 · 개인정보 금지를 적는다', () => {
  const 펄스글 = 글(path.join(코드, '요청문', 'pulse-briefs-grok.md'));
  for (const 말 of ['{{오늘}}', '{{기간시작}} ~ {{기간끝}}', 'twine.net', 'r/forhire', 'Contra', '200달러', '800달러', 'Negotiable', '수익분배', '100달러 미만', '`용역`', '`prohibited`'])
    assert.ok(펄스글.includes(말), 말);
  const 엔진글 = 글(path.join(코드, '요청문', 'engine-news-grok.md'));
  for (const 말 of ['{{오늘}}', '48시간', 'Wan 4.0', 'Seedance', 'Veo', 'Kling', '`엔진 상태`', '`공식 확인`', '`소문·추정`', '`대상 부서`', '`CONTENTS, MARKETING`', '`변경 내용`', '`단가·약관`', '`한계·주의`'])
    assert.ok(엔진글.includes(말), 말);
  assert.match(글(path.join(코드, '조건표', 'contest.md')), /갈래 `용역`/);
  assert.match(글(path.join(코드, '조건표', 'benchmark.md')), /`엔진 상태`/);
  assert.match(글(path.join(코드, '요청문', 'benchmark-grok.md')), /첫 3초 훅/);
  assert.match(글(path.join(코드, '요청문', 'benchmark-product-grok.md')), /워크플로우 끊김/);
});

/* ── B. PC 받기 ───────────────────────────────────────── */

const 가짜원문 = `'use strict';
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const [log, how, ...ssh] = process.argv.slice(2);
const input = fs.readFileSync(0, 'utf8');
fs.appendFileSync(log, '.');
if (ssh[ssh.length - 1] !== 'python3 -I -') process.exit(254);
const r = spawnSync(${JSON.stringify(python)}, ['-I', '-'], { input, encoding: 'utf8' });
process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || ''); process.exit(r.status === null ? 1 : r.status);
`;

function 받기판() {
  const dir = 임시('receive');
  const 원격뿌리 = path.join(dir, 'server', 'exports');
  const pc = path.join(dir, 'pc');
  const 열쇠 = path.join(dir, 'key'), 알려진 = path.join(dir, 'known'), 가짜 = path.join(dir, 'fake-ssh.js'), 기록 = path.join(dir, 'ssh.log');
  fs.writeFileSync(열쇠, 'not a key');
  fs.writeFileSync(알려진, 'synk-auto ssh-ed25519 AAAA');
  fs.writeFileSync(가짜, 가짜원문);
  const put = (rel, body) => {
    const f = path.join(원격뿌리, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  };
  const 옵션 = () => ({
    상태파일: path.join(pc, 'state', '받기상태.json'), 잠금파일: path.join(pc, 'state', '받기.lock'),
    공모폴더: path.join(pc, 'grants'), path뿌리: path.join(pc, 'path자료'), 수요뿌리: path.join(pc, '수요스캔'), 라디오뿌리: path.join(pc, '라디오소재'),
    레이더뿌리: path.join(pc, '레이더'), 오리진뿌리: path.join(pc, '오리진'),
    원격뿌리, 주소: async () => '203.0.113.5', ssh: { 명령: process.execPath, 앞인자: [가짜, 기록, 'ok'] }, 열쇠, 알려진, 시한ms: 60000,
  });
  return { pc, put, 옵션, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('Muse 조사 세 가지를 실제 목록으로 내보내고 PC에서 기존 이름과 수집 출처를 함께 읽는다', async () => {
  const { 내보내기 } = await 부르기('lib/내보내기.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 일들 = 목록읽기().filter((j) => j.export === 'radar-json' && j.lane === 'muse');
  assert.equal(일들.length, 3);
  const t = 받기판();
  try {
    const opt = t.옵션();
    for (const j of 일들) {
      const slot = new Date('2026-12-16T' + j.schedule.times[0] + ':00+09:00').toISOString();
      내보내기(path.dirname(opt.원격뿌리), { job: j.id, section: j.section, who: j.who, slot, status: 'ok', text: '수집', cards: [브리프()] }, j);
    }
    assert.equal((await 받기(opt)).코드, 0);
    for (const j of 일들) {
      const 이름 = '서버_' + j.id + '-' + j.schedule.times[0].replace(':', '') + '.json';
      const v = JSON.parse(글(path.join(opt.레이더뿌리, '2026-12-16', 이름)));
      assert.deepEqual([v.job, v.finder, v.answer.cards.length], [j.id, 'muse', 1]);
    }
  } finally { t.done(); }
});

test('받기: exports/radar/는 .tmp/레이더 자리로 서버_를 붙여 받고, 꼴이 틀린 레이더 JSON은 BAD_JSON으로 두지 않으며, 다시 돌려도 더 받지 않는다', async () => {
  const t = 받기판();
  try {
    const 좋은본 = 레이더본('pulse-briefs-grok', [브리프()]);
    t.put('radar/2026-12-07/서버_pulse-briefs-grok-0745.md', '# 브리프\n');
    t.put('radar/2026-12-07/서버_pulse-briefs-grok-0745.json', 좋은본);
    t.put('radar/2026-12-07/engine-news-grok-0815.json', 레이더본('engine-news-grok', [엔진카드()]));
    t.put('radar/2026-12-07/서버_engine-news-grok-0900.json', '{"schema": "synk-collect-radio/v1", "answer": {"cards": []}}\n');
    t.put('radar/2026-12-07/서버_engine-news-grok-0930.json', '{깨진\n');
    t.put('radar/2026-12-07/서버_pulse-briefs-grok-1000.json', '{"schema": "synk-collect-radar/v1", "answer": {"cards": "[]"}}\n');
    const r = await 받기(t.옵션());
    assert.equal(r.코드, 3, '꼴틀림을 새로 알린다');
    assert.deepEqual(r.요약.꼴틀림.map((x) => [x.rel, x.까닭]).sort(), [
      ['radar/2026-12-07/서버_engine-news-grok-0900.json', 'BAD_JSON'],
      ['radar/2026-12-07/서버_engine-news-grok-0930.json', 'BAD_JSON'],
      ['radar/2026-12-07/서버_pulse-briefs-grok-1000.json', 'BAD_JSON'],
    ]);
    assert.deepEqual(나무(t.pc).filter((f) => !f.startsWith('state/')), [
      '레이더/2026-12-07/서버_engine-news-grok-0815.json', '레이더/2026-12-07/서버_pulse-briefs-grok-0745.json', '레이더/2026-12-07/서버_pulse-briefs-grok-0745.md',
    ]);
    assert.equal(글(path.join(t.pc, '레이더', '2026-12-07', '서버_pulse-briefs-grok-0745.json')), 좋은본);

    const r2 = await 받기(t.옵션());
    assert.equal(r2.코드, 0, '서 있는 꼴틀림은 다시 알리지 않는다');
    assert.deepEqual(r2.요약.받음, [], '두 번째는 받을 것이 없다');
    assert.equal(r2.요약.끝, 3);

    assert.deepEqual(자리정하기('radar/2026-12-07/a.json', { 레이더뿌리: 'L' }).자리, path.join('L', '2026-12-07', '서버_a.json'));
    assert.deepEqual(자리정하기('radar/2026-12-07/a.md', { 레이더뿌리: 'L' }).자리, path.join('L', '2026-12-07', '서버_a.md'));
    assert.deepEqual(자리정하기('radar/2026-12-07/x/a.json', { 레이더뿌리: 'L' }), { 틀림: 'PLACE' });
    assert.deepEqual(자리정하기('radar/2026-13-07/a.json', { 레이더뿌리: 'L' }), { 틀림: 'DATE_FOLDER' });
    assert.deepEqual(자리정하기('radar/2026-12-07/a.txt', { 레이더뿌리: 'L' }), { 틀림: 'NAME' });
  } finally { t.done(); }
});

/* ── C. 확정 영문 제안서 틀 ───────────────────────────── */

const 확정 = {
  shortform: `Subject: AI Commercial Video Proposal — {briefTitle}

Hi {clientLabel},

We saw your brief for "{briefTitle}" and would love to produce this for you.

At SYNK PULSE, we produce AI-native short-form commercials and social ad creatives designed around fast first-3-second visual hooks, consistent character/product continuity, and clean 4K/9:16 delivery.

What you get with our workflow:
- Storyboard & visual lock before full generation (zero wasted revisions)
- Live client progress & frame-level feedback room so your team can review each cut in real time
- Commercial-ready final masters with clean audio, captions, and aspect ratios ready to run

Portfolio & Live Client Room Demo:
- Studio overview: https://synk.im/en/studio/
- Interactive client feedback room demo: https://synk.im/en/studio/?demo=film

If you share your product reference or script direction, we can send a 1-page treatment and sample look frames within 24 hours.

Best regards,
SYNK PULSE Studio
https://synk.im/en/studio/`,
  longform: `Subject: AI Brand Film & Narrative Production — {briefTitle}

Hi {clientLabel},

We reviewed your brief for "{briefTitle}" and can handle end-to-end production from concept lock to final master.

SYNK PULSE specializes in narrative AI films, brand stories, and episodic commercials where visual continuity, pacing, and sound design matter as much as single-frame quality.

How we run long-form projects:
- Beat sheet, character/world reference lock, and animatic check before final render
- Scene-by-scene tracking and direct timecode feedback inside our dedicated client room
- Full finishing (color consistency, voice/SFX mix, music, and final delivery specs)

Portfolio & Live Client Room Demo:
- Studio overview: https://synk.im/en/studio/
- Interactive client feedback room demo: https://synk.im/en/studio/?demo=film

Happy to align on scope, timeline, and budget ({budgetText}) on a quick thread or send over a concise scene breakdown first.

Best regards,
SYNK PULSE Studio
https://synk.im/en/studio/`,
  enterprise: `Subject: Production Proposal & Scope Options — {briefTitle}

Hi {clientLabel},

We came across your call for "{briefTitle}" and would be glad to share a tailored production scope.

SYNK PULSE is an AI-native creative studio delivering commercial campaigns, product films, and multi-asset video packages for brands with transparent milestones and enterprise-ready commercial workflows.

Why teams work with us:
- Clear 3-tier scope options (pilot cut, campaign hero film, or multi-variation ad pack) aligned to your target timeline
- Dedicated client portal for real-time progress tracking and structured stakeholder sign-off
- Commercial licensing clarity and rapid turnaround from locked storyboard to final master

Portfolio & Live Client Room Demo:
- Studio overview: https://synk.im/en/studio/
- Interactive client feedback room demo: https://synk.im/en/studio/?demo=film

If you let us know your target deliverables and launch window, we can send a clear scope and budget breakdown within 24 hours.

Best regards,
SYNK PULSE Studio
https://synk.im/en/studio/`,
};
// 자리마다 한 번만 바꾼다(넣은 값 안의 {clientLabel} 같은 글은 그대로 둔다).
const 채움 = (틀, 값) => 틀.split(/(\{(?:briefTitle|clientLabel|budgetText)\})/).map((조각) => (/^\{(\w+)\}$/.test(조각) && 조각.slice(1, -1) in 값 ? 값[조각.slice(1, -1)] : 조각)).join('');

test('펄스제안서틀: 세 틀은 확정 문구와 글자까지 같고, 분류 · 인사말 · 예산 · 제목 자리만 안전하게 채운다', () => {
  assert.deepEqual({ ...펄스.틀 }, 확정, '확정 대외 문구가 한 글자도 바뀌지 않았다');
  assert.ok(Object.isFrozen(펄스.틀));

  assert.equal(펄스.브리프분류(브리프()), 'shortform');
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '광고' })), 'shortform');
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '롱폼', 예산: '$1,200' })), 'longform');
  assert.equal(펄스.브리프분류(브리프({ title: 'Narrative music video for indie band' }, { 형식: '숏폼', 예산: '$900' })), 'shortform', '명시된 형식이 제목 낱말보다 먼저다');
  assert.equal(펄스.브리프분류(브리프({ title: 'Narrative music video for indie band' }, { 형식: '', 예산: '$900' })), 'longform', '형식이 비었을 때만 낱말 규칙');
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '기업' })), 'enterprise');
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '', 예산: 'Negotiable' })), 'enterprise');
  assert.equal(펄스.브리프분류(브리프({}, { 예산: 'Negotiable' })), 'shortform', '명시된 숏폼에 기업 낱말이 없으면 협의여도 숏폼');
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '롱폼', 예산: 'Open budget' })), 'longform', '명시된 롱폼이 예산 낱말보다 먼저다');
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '', 예산: 'Open budget' })), 'enterprise', '형식이 비면 예산 협의는 기업');
  assert.equal(펄스.브리프분류(브리프({ summary: 'Agency RFP for 6 spots' }, { 형식: '' })), 'enterprise');
  assert.equal(펄스.브리프분류(브리프({ summary: 'Agency RFP for 6 spots' })), 'shortform', '명시된 숏폼 + 금액이면 숏폼');

  const 짧은 = 펄스.제안서생성(브리프());
  assert.equal(짧은, 채움(확정.shortform, { briefTitle: 'AI product ad for skincare launch', clientLabel: 'Glow Labs team', budgetText: '$300/video' }));
  const 긴 = 펄스.제안서생성(브리프({ organizer: null }, { 형식: '롱폼', 예산: undefined }));
  assert.equal(긴, 채움(확정.longform, { briefTitle: 'AI product ad for skincare launch', clientLabel: 'there', budgetText: 'TBD' }));
  const 기업 = 펄스.제안서생성(브리프({ organizer: 'hire@studio.example', title: '  Brand\ncampaign\t{clientLabel}  ' }, { 형식: '기업', 예산: 'Negotiable\n(USD)' }));
  assert.equal(기업, 채움(확정.enterprise, { briefTitle: 'Brand campaign {clientLabel}', clientLabel: 'there', budgetText: 'Negotiable (USD)' }), '넣은 값은 다시 훑지 않는다');
  assert.match(기업, /call for "Brand campaign \{clientLabel\}"/);

  assert.equal(펄스.고객이름({ organizer: '+1 (415) 555-0199' }), 'there', '전화번호 꼴은 인사말에 쓰지 않는다');
  assert.equal(펄스.고객이름({ organizer: '  Acme\nStudios ' }), 'Acme Studios team');
  assert.equal(펄스.제목글({ title: 'x'.repeat(300) }).length, 160);
});

/* ── D. 레이더 후속 처리 ──────────────────────────────── */

test('레이더 후속 처리 방어 필터: 무급 · 수익분배 · 100달러 미만 · AI 금지 · 주소 없음 · 제목 없음은 막고, 200달러 숏폼 · 800달러 롱폼 · 기업 예산 협의는 통과시킨다', () => {
  const 막음 = {
    무급: 브리프({ summary: 'This is an unpaid portfolio piece' }),
    수익분배: 브리프({}, { 예산: 'Rev-share 20%' }),
    revenue: 브리프({}, { 조건: 'Revenue share only' }),
    한국어무급: 브리프({ summary: '재능 기부로 진행' }),
    오십달러: 브리프({}, { 예산: '$50' }),
    USD80: 브리프({}, { 예산: 'USD 80' }),
    dollars: 브리프({}, { 예산: '50 dollars' }),
    상한낮음: 브리프({}, { 예산: '$30-$60' }),
    AI금지: 브리프({ aiClause: 'prohibited' }),
    주소없음: 브리프({ url: null, officialUrl: null }),
    주소틀림: 브리프({ url: 'javascript:alert(1)', officialUrl: 'ftp://example.org/x' }),
    제목없음: 브리프({ title: '   ' }),
  };
  for (const [이름, card] of Object.entries(막음)) assert.equal(레이더.브리프유효(card, { 오늘: '2026-12-07' }), false, 이름);
  const 통과 = {
    숏폼200: 브리프({}, { 예산: '$200/video' }),
    롱폼800: 브리프({}, { 형식: '롱폼', 예산: '$800' }),
    범위: 브리프({}, { 예산: '$50-$300' }),
    범위USD: 브리프({}, { 예산: 'USD 1,000-1,500' }),
    천단위: 브리프({}, { 예산: '$1.5k' }),
    협의: 브리프({}, { 형식: '기업', 예산: 'Negotiable' }),
    TBD: 브리프({}, { 예산: 'TBD' }),
    예산없음: 브리프({}, { 예산: undefined }),
    공식주소만: 브리프({ url: null, officialUrl: 'https://brand.example/rfp' }),
  };
  for (const [이름, card] of Object.entries(통과)) assert.equal(레이더.브리프유효(card, { 오늘: '2026-12-07' }), true, 이름);
  assert.equal(레이더.최대달러('$50-$300'), 300);
  assert.equal(레이더.최대달러('Negotiable'), null);
});

function 레이더판() {
  const 뿌리 = 임시('followup');
  const put = (rel, body) => { const f = path.join(뿌리, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  return { 뿌리, put, done: () => fs.rmSync(뿌리, { recursive: true, force: true }) };
}
const 지금 = new Date('2026-12-07T00:00:00.000Z'); // 한국 2026-12-07 09:00

test('레이더 후속 처리: 새 브리프마다 영문 초안을 쓰고, 엔진 속보는 공식 확인만 큐에 쌓으며, 마른실행은 아무것도 쓰지 않고, 두 번째 실행은 중복을 만들지 않는다', () => {
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [
      브리프({ organizer: 'Glow Labs', summary: 'Contact hire@glow.example or +1 415 555 0199 for details.' }),
      브리프({ title: 'Brand film for coffee roaster', url: 'https://www.reddit.com/r/forhire/comments/xyz/?utm_source=x#c', organizer: null }, { 형식: '롱폼', 예산: '$1,200' }),
      브리프({ title: 'Unpaid collab', url: 'https://x.com/a/status/2' }, { 예산: 'Unpaid' }),
      브리프({ title: 'Cheap meme', url: 'https://x.com/a/status/3' }, { 예산: '$40' }),
      브리프({ title: 'Same brief again', url: 'https://twine.net/projects/abc123/' }),
    ]));
    t.put('2026-12-07/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [
      엔진카드(),
      엔진카드({ title: 'Wan 4.0 leak', officialUrl: null }, '소문·추정'),
      엔진카드({ title: 'Seedance price rumor' }, null),
      엔진카드({ title: 'Veo 4 official but no url', officialUrl: null, facts: [사실('엔진 상태', '공식 확인', 'not-a-url')] }),
      엔진카드({ title: 'Runway Gen-5 terms update', officialUrl: 'https://runwayml.com/terms', url: 'https://x.com/runway/status/9', facts: [사실('엔진 상태', '공식 확인', 'https://runwayml.com/terms')] }),
      엔진카드({ title: 'Pika terms via sourceUrl only', officialUrl: null, url: 'https://x.com/pika/status/9', facts: [사실('엔진 상태', '공식 확인', 'https://pika.art/terms')] }),
    ]));
    t.put('2026-12-07/서버_engine-news-grok-0900.json', '{깨진\n');
    t.put('2026-11-20/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [브리프({ title: 'Old brief', url: 'https://twine.net/projects/old' })]));
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.md', '# md는 읽지 않는다\n');

    const 전 = 나무(t.뿌리);
    const 마른 = 레이더.실행({ 뿌리: t.뿌리, dryRun: true, 지금 });
    assert.deepEqual(나무(t.뿌리), 전, '마른실행은 잠금 · 상태 · 초안 · 큐 아무것도 쓰지 않는다');
    assert.equal(마른.dryRun, true);
    assert.equal(마른.newBriefs.length, 2);
    assert.equal(마른.newEngineNews.length, 2);

    const r = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    // 12-09: 해외 리드 칸(newLeads · pendingLeads · filteredLeads)이 더해졌다. 리드 파일이 없으면 빈 값이다.
    assert.deepEqual(Object.keys(r).sort(), ['badFiles', 'dryRun', 'filteredBriefs', 'filteredLeads', 'ignoredRumors', 'newBriefs', 'newEngineNews', 'newLeads', 'pendingBriefs', 'pendingEngineNews', 'pendingLeads', 'processedFiles', 'root', 'skippedDuplicates'].sort());
    assert.deepEqual([r.newLeads, r.pendingLeads, r.filteredLeads], [[], [], 0]);
    assert.deepEqual(r.pendingBriefs.map((b) => b.key), r.newBriefs.map((b) => b.key), '새 브리프는 알림 대기에 들어간다');
    assert.deepEqual(r.pendingEngineNews.map((n) => n.key), r.newEngineNews.map((n) => n.key));
    assert.equal(r.root, path.resolve(t.뿌리));
    assert.deepEqual(r.processedFiles, ['2026-12-07/서버_engine-news-grok-0815.json', '2026-12-07/서버_pulse-briefs-grok-0745.json'], '최근 7일 밖의 날과 md는 읽지 않는다');
    assert.deepEqual(r.badFiles, [{ file: '2026-12-07/서버_engine-news-grok-0900.json', reason: 'BAD_JSON' }]);
    assert.deepEqual(r.newBriefs.map((b) => [b.title, b.kind, b.budget]), [
      ['AI product ad for skincare launch', 'shortform', '$300/video'], ['Brand film for coffee roaster', 'longform', '$1,200'],
    ]);
    assert.equal(r.filteredBriefs, 2);
    assert.equal(r.skippedDuplicates, 1, '끝 빗금만 다른 같은 공고는 한 번만');
    assert.deepEqual(r.newEngineNews.map((n) => [n.title, n.officialUrl]), [
      ['Kling 3.1 adds native 4K output', 'https://kling.ai/blog/kling-3-1'], ['Runway Gen-5 terms update', 'https://runwayml.com/terms'],
    ]);
    assert.equal(r.ignoredRumors, 4, '소문 · 상태 없음 · 공식 주소 없음 · sourceUrl만 있는 공식 확인(GA5)');

    const 초안들 = 나무(path.join(t.뿌리, '제안초안'));
    assert.equal(초안들.length, 2);
    assert.ok(초안들.every((f) => /^2026-12-07\/[\p{L}\p{N}-]+-[0-9a-f]{6}\.md$/u.test(f)), 초안들.join(','));
    const 초안 = 글(r.newBriefs[0].draft);
    assert.match(초안, /^# PULSE 제안서 초안: AI product ad for skincare launch\n/);
    assert.match(초안, /- 발주처: Glow Labs\n- 분류: shortform/);
    assert.match(초안, /- 원문 링크: https:\/\/twine\.net\/projects\/abc123\n/);
    assert.doesNotMatch(초안, /hire@glow\.example|555 0199/, '이메일 · 전화번호는 가린다');
    assert.match(초안, /Contact \[가림\] or \[가림\] for details/);
    assert.ok(초안.includes(`## 복사용 영문 제안서\n\n${펄스.제안서생성(브리프({ organizer: 'Glow Labs' }))}\n`), '확정 영문 문구를 그대로 싣는다');
    assert.ok(글(r.newBriefs[1].draft).includes('Hi there,'));

    const 큐 = JSON.parse(글(path.join(t.뿌리, '엔진속보_큐.json')));
    assert.equal(큐.version, 1);
    assert.deepEqual(큐.items.map((x) => x.title), ['Runway Gen-5 terms update', 'Kling 3.1 adds native 4K output'], '최신이 앞');
    const 상태 = JSON.parse(글(path.join(t.뿌리, '처리상태.json')));
    assert.equal(상태.seenBriefKeys.length, 2);
    assert.equal(상태.seenEngineKeys.length, 2);
    assert.equal(상태.processedFiles.length, 2);
    assert.equal(상태.pendingBriefs.length, 2);
    assert.equal(상태.pendingEngineNews.length, 2);
    assert.deepEqual([상태.notifiedBriefKeys, 상태.notifiedEngineKeys], [[], []], '알림 완료는 아침 점검이 보낸 뒤에만 찍힌다');
    assert.ok(!fs.existsSync(path.join(t.뿌리, '처리상태.lock')), '잠금을 푼다');

    const r2 = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.deepEqual([r2.newBriefs, r2.newEngineNews, r2.processedFiles], [[], [], []], '두 번째 실행은 같은 파일을 다시 처리하지 않는다');

    // 다음 날 같은 공고 · 같은 속보가 다시 오면 중복으로 센다.
    t.put('2026-12-08/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [브리프({ url: 'https://twine.net/projects/abc123?utm_campaign=z' }), 브리프({ title: 'New 800 longform', url: 'https://twine.net/projects/new' }, { 형식: '롱폼', 예산: '$800' })]));
    t.put('2026-12-08/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [엔진카드({ title: 'Kling 3.1 4K (again)' })]));
    const r3 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-08T00:00:00.000Z') });
    assert.deepEqual(r3.newBriefs.map((b) => b.title), ['New 800 longform']);
    assert.deepEqual(r3.newEngineNews, []);
    assert.equal(r3.skippedDuplicates, 2);
    assert.equal(JSON.parse(글(path.join(t.뿌리, '엔진속보_큐.json'))).items.length, 2);
  } finally { t.done(); }
});

test('레이더 후속 처리 CLI(GA14): 오늘(한국 날짜) 폴더를 만들어 --마른실행 --json이 새 브리프 1건을 내고 아무것도 쓰지 않는다', () => {
  const t = 레이더판();
  try {
    const 오늘 = 레이더.서울날(new Date());
    t.put(`${오늘}/서버_pulse-briefs-grok-0745.json`, 레이더본('pulse-briefs-grok', [브리프({ deadline: 오늘 }, { 마감: 오늘 })]));
    const 전 = 나무(t.뿌리);
    const { 인자읽기 } = 레이더;
    assert.deepEqual(인자읽기(['--뿌리', t.뿌리, '--마른실행', '--json']), { dryRun: true, json: true, 뿌리: t.뿌리 });
    assert.throws(() => 인자읽기(['--뿌리']), /--뿌리/);
    assert.throws(() => 인자읽기(['--모름']), /모르는 인자/);
    const { spawnSync } = require('node:child_process');
    const p = spawnSync(process.execPath, [path.join(REPO, 'tools', '레이더후속처리.js'), '--뿌리', t.뿌리, '--마른실행', '--json'], { encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr);
    const v = JSON.parse(p.stdout);
    assert.equal(v.dryRun, true);
    assert.equal(v.newBriefs.length, 1, '당일 마감 공고는 아직 진행 중이라 실린다');
    assert.equal(v.newBriefs[0].title, 'AI product ad for skincare launch');
    assert.equal(v.pendingBriefs.length, 1);
    assert.deepEqual(나무(t.뿌리), 전);
  } finally { t.done(); }
});

/* ── E. 아침 점검 연동 ────────────────────────────────── */

function 아침판() {
  const dir = 임시('morning');
  const now = new Date('2026-12-07T00:00:00.000Z');
  const recent = new Date(now.getTime() - 5 * 60_000).toISOString();
  const backupFile = path.join(dir, 'backup-health.json'), opsFile = path.join(dir, 'ops-status.json');
  fs.writeFileSync(backupFile, JSON.stringify({ schemaVersion: 1, checkedAt: recent, components: [{ id: 'server', label: '매일 백업', status: 'healthy', lastSuccessAt: recent, codes: [] }] }));
  fs.writeFileSync(opsFile, JSON.stringify({ schemaVersion: 1, checkedAt: recent, state: 'ok', behind: 0, unpushed: [], head: 'abc1234' }));
  const sent = [];
  const 옵션 = (더 = {}) => ({
    now, 점검방: path.join(dir, 'morning-state'), backupHealthFile: backupFile, opsStatusFile: opsFile, gitLockLogFile: path.join(dir, 'git잠금치움.jsonl'),
    readSnsRemote: async () => ({ appRunning: true, connections: [{ platform: 'youtube', state: 'connected', checkedAt: recent }], inbox: [], jobs: { total: 2, overdue: 0, recentFailed: 0 } }),
    uptimeSeconds: 7200, skipFieldNoteArchive: true, staleWorktreesCheck: () => [], skipTempSweep: true,
    fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }), docHealthCheck: () => [], skipWorkflowBoardSync: true,
    실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    sender: async (target, text, opts) => { sent.push({ target, text, opts }); return { ok: true, message_id: '7' }; },
    ...더,
  });
  return { dir, now, sent, 옵션, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('아침 점검: 새 브리프 · 공식 속보가 있으면 한 줄씩 알리고, 소문만 있거나 0건이면 알리지 않는다', async () => {
  const t = 아침판();
  const 레이더뿌리 = path.join(t.dir, '레이더');
  try {
    // 0건: 레이더 폴더에 소문뿐 → 알림 0건
    fs.mkdirSync(path.join(레이더뿌리, '2026-12-07'), { recursive: true });
    fs.writeFileSync(path.join(레이더뿌리, '2026-12-07', '서버_engine-news-grok-0815.json'), 레이더본('engine-news-grok', [엔진카드({ officialUrl: null }, '소문·추정')]));
    const r0 = await 아침점검.실행(t.옵션({ radarDir: 레이더뿌리 }));
    assert.equal(r0.status, 'ok');
    assert.equal(r0.sent, false);
    assert.equal(t.sent.length, 0);
    assert.deepEqual(r0.radar, { newBriefs: 0, newEngineNews: 0, ignoredRumors: 1 });

    // 주입한 함수가 0건을 돌려줘도 알리지 않는다.
    const 빈 = await 아침점검.실행(t.옵션({ radarCheck: async () => ({ newBriefs: [], newEngineNews: [], ignoredRumors: 0 }) }));
    assert.equal(빈.status, 'ok');
    assert.equal(빈.sent, false);

    // 새 브리프 · 공식 속보
    fs.writeFileSync(path.join(레이더뿌리, '2026-12-07', '서버_pulse-briefs-grok-0745.json'), 레이더본('pulse-briefs-grok', [브리프(), 브리프({ title: 'Unpaid collab', url: 'https://x.com/a/status/2' }, { 예산: 'unpaid' })]));
    fs.writeFileSync(path.join(레이더뿌리, '2026-12-07', '서버_engine-news-grok-0830.json'), 레이더본('engine-news-grok', [엔진카드()]));
    const 마른 = await 아침점검.실행(t.옵션({ radarDir: 레이더뿌리, dryRun: true }));
    assert.equal(마른.status, 'dryrun');
    assert.ok(!fs.existsSync(path.join(레이더뿌리, '제안초안')), '마른실행이면 초안을 쓰지 않는다');

    const r = await 아침점검.실행(t.옵션({ radarDir: 레이더뿌리 }));
    assert.equal(r.status, 'sent');
    assert.equal(t.sent.length, 1);
    assert.deepEqual(r.radar, { newBriefs: 1, newEngineNews: 1, ignoredRumors: 0 });
    assert.deepEqual(r.attentionIds, ['pulse-brief-radar', 'engine-news-radar']);
    const text = t.sent[0].text;
    assert.match(text, /PULSE 해외 수주 브리프 1건 \(영문 초안 준비\)/);
    assert.match(text, /AI product ad for skincare launch \(\$300\/video\) https:\/\/twine\.net\/projects\/abc123/);
    assert.match(text, /초안: 레이더\/제안초안\/2026-12-07/);
    assert.match(text, /AI 영상 엔진 공식 속보 1건/);
    assert.match(text, /Kling 3\.1 adds native 4K output https:\/\/kling\.ai\/blog\/kling-3-1/);
    assert.doesNotMatch(text, /Unpaid collab/);
    for (const 줄 of text.split('\n').filter((l) => l.startsWith('  '))) assert.ok(줄.trim().length <= 240, 줄);
  } finally { t.done(); }
});

test('아침 점검: 레이더 처리가 던져도 아침 점검은 이어 가고, 시험에서 폴더 · 함수를 넘기지 않으면 레이더를 돌리지 않는다', async () => {
  const t = 아침판();
  try {
    const r = await 아침점검.실행(t.옵션({ radarCheck: async () => { throw new Error('깨짐'); } }));
    assert.equal(r.status, 'ok');
    assert.equal(r.radar, null);
    let 불림 = false;
    const r2 = await 아침점검.실행(t.옵션({ skipRadarCheck: true, radarCheck: async () => { 불림 = true; return { newBriefs: [{ title: 'x' }], newEngineNews: [] }; } }));
    assert.equal(불림, false);
    assert.equal(r2.radar, null);
    const r3 = await 아침점검.실행(t.옵션());
    assert.equal(r3.radar, null, 'NODE_TEST_CONTEXT에서는 넘긴 것이 없으면 돌리지 않는다');
  } finally { t.done(); }
});

/* ── F. 12-07 교차 검수 17건 회귀 ─────────────────────── */

test('A2: 전화번호 토큰은 날짜와 묶이지 않고 번호만 가리며, 날짜 · 금액 범위 · 시각은 그대로 둔다', () => {
  assert.equal(펄스.가린줄('Apply by 2026-12-10. Call 415-555-0199 or +82-10-1234-5678'), 'Apply by 2026-12-10. Call [가림] or [가림]');
  for (const 번호 of ['+1 415-555-0199', '(415) 555-0199', '415-555-0199', '010-1234-5678', '02.1234.5678', '+82-10-1234-5678', '+1 415 555 0199', '+1 (415) 555-0199', '4155550199', '+821012345678']) {
    assert.equal(펄스.가린줄(`Call ${번호} now`), 'Call [가림] now', 번호);
    assert.equal(펄스.전화번호인가(번호), true, 번호);
  }
  for (const 남길 of ['2026-12-10', '2026-12-07T23:59+09:00', 'USD 1,000-1,500', '1000-1500', '$1.5k', 'Deadline 2026-12-10. 3 videos', '2026-12-10 to 2026-12-20']) {
    assert.equal(펄스.가린줄(남길), 남길, 남길);
    assert.equal(펄스.전화번호인가(남길), false, 남길);
  }
  assert.equal(펄스.가린줄('mail hire@glow.example'), 'mail [가림]');
  assert.equal(레이더.가린줄, 펄스.가린줄, '레이더 후속 처리도 같은 가린줄을 쓴다');
});

test('A1 · GA4: 영문 제안서 제목 · 예산 자리, 초안 파일명, 알림 결과, 엔진 큐에 이메일 · 전화번호가 남지 않는다', () => {
  const card = 브리프({ title: 'Promo video - call 415-555-0199 or hire@glow.example', organizer: '415-555-0199' }, { 예산: '$500 (text 010-1234-5678)' });
  const 제안 = 펄스.제안서생성(card);
  assert.doesNotMatch(제안, /555-0199|hire@glow|1234-5678/);
  assert.match(제안, /"Promo video - call \[가림\] or \[가림\]"/);
  assert.match(제안, /Hi there,/);
  assert.equal(펄스.예산글(card), '$500 (text [가림])');
  assert.equal(펄스.제목글(card), 'Promo video - call [가림] or [가림]');
  // 확정 문구는 그대로: 치환 자리만 바뀐다.
  assert.equal(제안, 채움(확정.shortform, { briefTitle: 'Promo video - call [가림] or [가림]', clientLabel: 'there', budgetText: '$500 (text [가림])' }));

  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [card]));
    t.put('2026-12-07/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [엔진카드({ title: 'Kling support 415-555-0199 / pr@kling.example' })]));
    const r = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.equal(r.newBriefs.length, 1);
    assert.equal(r.newBriefs[0].title, 'Promo video - call [가림] or [가림]');
    assert.equal(path.basename(r.newBriefs[0].draft).replace(/-[0-9a-f]{6}\.md$/, ''), 'promo-video-call-or');
    assert.equal(r.newEngineNews[0].title, 'Kling support [가림] / [가림]');
    const 큐글 = 글(path.join(t.뿌리, '엔진속보_큐.json'));
    const 상태글 = 글(path.join(t.뿌리, '처리상태.json'));
    for (const 본 of [JSON.stringify(r), 큐글, 상태글, 글(r.newBriefs[0].draft), 나무(t.뿌리).join('\n')]) assert.doesNotMatch(본, /555-0199|hire@glow|pr@kling|1234-5678/);
  } finally { t.done(); }
});

test('A4: 범위 금액의 k는 그 수에만 곱한다', () => {
  assert.equal(레이더.최대달러('$500 - $1.5k'), 1500);
  assert.equal(레이더.최대달러('$50 - $0.08k'), 80);
  assert.equal(레이더.최대달러('$1-2k'), 2000);
  assert.equal(레이더.최대달러('$1k-$2k'), 2000);
  assert.equal(레이더.최대달러('$1.5k'), 1500);
  assert.equal(레이더.최대달러('$50/hr'), null, '시급은 세지 않는다');
  assert.equal(레이더.브리프유효(브리프({}, { 예산: '$50 - $0.08k' }), { 오늘: '2026-12-07' }), false, '80달러는 숏폼 최소 미만');
});

test('GA8: 마감이 오늘보다 앞이면 EXPIRED로 막고, 당일 마감과 날짜 없는 마감은 통과시킨다', () => {
  const 판 = (마감, 오늘 = '2026-12-07') => 레이더.브리프판정(브리프({ deadline: null }, { 마감 }), { 오늘 });
  assert.deepEqual(판('2026-12-06'), { 유효: false, 까닭: 'EXPIRED' });
  assert.deepEqual(판('2026-12-06T23:59+09:00'), { 유효: false, 까닭: 'EXPIRED' });
  assert.deepEqual(판('2026-12-07'), { 유효: true });
  assert.deepEqual(판('2026-12-07T23:59+09:00'), { 유효: true });
  assert.deepEqual(판('확인 못 함'), { 유효: true });
  assert.deepEqual(판('2026-13-40'), { 유효: true }, '없는 날짜는 마감으로 보지 않는다');
  assert.deepEqual(레이더.브리프판정(브리프({ deadline: '2026-12-01' }, { 마감: undefined }), { 오늘: '2026-12-07' }), { 유효: false, 까닭: 'EXPIRED' }, '마감 사실이 없으면 deadline을 본다');
  assert.deepEqual(레이더.브리프판정(브리프({}, { 마감: '2026-12-06' }), { 지금: new Date('2026-12-06T14:59:00.000Z') }), { 유효: true }, '지금(한국 23:59)으로도 오늘을 정한다');
  // 실행도 지금 기준으로 거른다.
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [브리프({ url: 'https://twine.net/projects/old1' }, { 마감: '2026-12-05' }), 브리프()]));
    const r = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.equal(r.newBriefs.length, 1);
    assert.equal(r.filteredBriefs, 1);
  } finally { t.done(); }
});

test('GA9: 형식별 최소 예산(숏폼 200 · 롱폼 800 · 기업 100)을 코드에서 강제하고, 금액이 없으면 통과시킨다', () => {
  const 판 = (형식, 예산, 더 = {}) => 레이더.브리프판정(브리프(더, { 형식, 예산 }), { 오늘: '2026-12-07' });
  assert.deepEqual(판('롱폼', '$500'), { 유효: false, 까닭: 'LOW_BUDGET' });
  assert.deepEqual(판('롱폼', '$799'), { 유효: false, 까닭: 'LOW_BUDGET' });
  assert.deepEqual(판('롱폼', '$800'), { 유효: true });
  assert.deepEqual(판('숏폼', '$150'), { 유효: false, 까닭: 'LOW_BUDGET' });
  assert.deepEqual(판('숏폼', '$199'), { 유효: false, 까닭: 'LOW_BUDGET' });
  assert.deepEqual(판('숏폼', '$200'), { 유효: true });
  assert.deepEqual(판('기업', '$150'), { 유효: true });
  assert.deepEqual(판('기업', '$90'), { 유효: false, 까닭: 'LOW_BUDGET' });
  assert.deepEqual(판('기업', 'Negotiable'), { 유효: true });
  assert.deepEqual(판('롱폼', 'TBD'), { 유효: true });
  assert.deepEqual(판('', 'Short film $600', { title: 'Narrative short film' }), { 유효: false, 까닭: 'LOW_BUDGET' }, '형식이 비어 제목으로 롱폼이 되면 800 기준');
  assert.deepEqual(판('숏폼', 'Short film $600', { title: 'Narrative short film' }), { 유효: true }, '명시된 숏폼이면 200 기준');
});

test('GA10: volunteer는 예산 · 조건 칸이나 무급 역할 표현일 때만 막고, 유료 공고의 주제어로 나오면 통과시킨다', () => {
  const 판 = (더, 사실들) => 레이더.브리프판정(브리프(더, 사실들), { 오늘: '2026-12-07' });
  assert.deepEqual(판({ title: 'Volunteer recruitment commercial ($300)' }, { 예산: '$300' }), { 유효: true });
  assert.deepEqual(판({ summary: 'Ad for a volunteer firefighters charity drive.' }, { 예산: '$400' }), { 유효: true });
  assert.deepEqual(판({}, { 예산: 'volunteer' }), { 유효: false, 까닭: 'UNPAID' });
  assert.deepEqual(판({}, { 조건: 'Volunteer only, credit given' }), { 유효: false, 까닭: 'UNPAID' });
  assert.deepEqual(판({ title: 'Volunteer editor needed (no pay)' }, { 예산: 'TBD' }), { 유효: false, 까닭: 'UNPAID' });
  assert.deepEqual(판({ summary: 'This is on a volunteer basis.' }, { 예산: undefined }), { 유효: false, 까닭: 'UNPAID' });
  assert.deepEqual(판({ title: 'Volunteer editor for nonprofit, paid $500' }, { 예산: '$500' }), { 유효: true }, '200달러 이상 유료면 역할 표현이어도 통과');
  assert.deepEqual(판({ summary: 'unpaid volunteer' }, { 예산: '$500' }), { 유효: false, 까닭: 'UNPAID' }, 'unpaid는 언제나 막는다');
});

test('GA11: 첫날 url만 있던 공고에 다음 날 officialUrl이 붙어도 같은 공고로 잡고, 보조 키도 남긴다', () => {
  const 첫 = 브리프({ url: 'https://x.com/brand/status/55', officialUrl: null });
  const 둘 = 브리프({ url: 'https://x.com/brand/status/55?s=20', officialUrl: 'https://brand.example/jobs/ai-ad' });
  const 셋 = 브리프({ url: 'https://reddit.com/r/forhire/comments/q1', officialUrl: 'https://brand.example/jobs/ai-ad/' });
  assert.equal(레이더.브리프키목록(둘).length, 2);
  assert.equal(레이더.브리프키목록(둘)[1], 레이더.브리프키목록(첫)[0], 'url 키가 겹친다');
  assert.equal(레이더.브리프키(둘), 레이더.브리프키목록(둘)[0], '대표 키는 officialUrl 쪽');
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [첫]));
    const r1 = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.equal(r1.newBriefs.length, 1);
    t.put('2026-12-08/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [둘]));
    const r2 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-08T00:00:00.000Z') });
    assert.deepEqual([r2.newBriefs.length, r2.skippedDuplicates], [0, 1]);
    const 상태 = JSON.parse(글(path.join(t.뿌리, '처리상태.json')));
    assert.ok(레이더.브리프키목록(둘).every((k) => 상태.seenBriefKeys.includes(k)), '새로 알게 된 officialUrl 키도 남긴다');
    t.put('2026-12-09/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [셋]));
    const r3 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-09T00:00:00.000Z') });
    assert.deepEqual([r3.newBriefs.length, r3.skippedDuplicates], [0, 1], '셋째 날 다른 url이어도 officialUrl로 같은 공고');
    assert.equal(나무(path.join(t.뿌리, '제안초안')).length, 1, '초안은 하나뿐');
  } finally { t.done(); }
});

test('GA5: 공식 확인이어도 officialUrl이 없거나 틀리면 sourceUrl로 대신하지 않고 소문으로 센다, 요청문에도 적는다', () => {
  assert.equal(레이더.엔진공식확인(엔진카드({ officialUrl: null })), null);
  assert.equal(레이더.엔진공식확인(엔진카드({ officialUrl: 'ftp://kling.ai/x' })), null);
  assert.equal(레이더.엔진공식확인(엔진카드()), 'https://kling.ai/blog/kling-3-1');
  assert.equal(레이더.엔진공식확인(엔진카드({}, '소문·추정')), null);
  assert.ok(글(path.join(코드, '요청문', 'engine-news-grok.md')).includes('`officialUrl`이 없으면 공식 속보로 인정되지 않는다'));
});

test('GA6: 같은 공식 /terms 주소라도 변경 내용이 다르면 따로 싣고, 같은 변경이 제목만 바뀌어 다시 오면 막는다', () => {
  const 약관 = (변경, title = 'Runway terms update') => ({
    ...엔진카드({ title, officialUrl: 'https://runwayml.com/terms' }),
    facts: [사실('엔진 상태', '공식 확인'), 사실('변경 내용', 변경)],
  });
  assert.notEqual(레이더.엔진키(약관('상업 라이선스 확대'), 'https://runwayml.com/terms'), 레이더.엔진키(약관('학습 옵트아웃 도입'), 'https://runwayml.com/terms'));
  assert.equal(레이더.엔진키(엔진카드(), 'https://kling.ai/blog/kling-3-1'), 레이더.엔진키(엔진카드({ title: 'Kling 3.1 now with 4K!' }), 'https://kling.ai/blog/kling-3-1/?utm_source=x'));
  const 제목만 = (title) => ({ ...엔진카드({ title }), facts: [사실('엔진 상태', '공식 확인')] });
  assert.notEqual(레이더.엔진키(제목만('A'), 'https://kling.ai/'), 레이더.엔진키(제목만('B'), 'https://kling.ai/'), '변경 내용이 없으면 제목으로 나눈다');
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [약관('상업 라이선스 확대')]));
    const r1 = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    t.put('2026-12-08/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [약관('학습 옵트아웃 도입'), 약관('상업 라이선스 확대', 'Runway expands commercial license')]));
    const r2 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-08T00:00:00.000Z') });
    assert.equal(r1.newEngineNews.length, 1);
    assert.deepEqual(r2.newEngineNews.map((n) => n.change), ['학습 옵트아웃 도입']);
    assert.equal(r2.skippedDuplicates, 1);
    assert.equal(JSON.parse(글(path.join(t.뿌리, '엔진속보_큐.json'))).items.length, 2);
  } finally { t.done(); }
});

test('GA2: 상태 · 큐를 읽다 입출력 오류가 나면 던지고 아무것도 덮지 않으며, 깨진 JSON만 옮겨 두고 새로 시작한다', () => {
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [브리프()]));
    t.put('2026-12-07/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [엔진카드()]));
    // 상태 파일 자리에 폴더(EISDIR: EBUSY · EACCES와 같은 「없음이 아닌」 읽기 오류)
    fs.mkdirSync(path.join(t.뿌리, '처리상태.json'));
    const 큐본 = JSON.stringify({ version: 1, items: [{ key: 'old', title: '기존 속보' }] });
    t.put('엔진속보_큐.json', 큐본);
    assert.throws(() => 레이더.실행({ 뿌리: t.뿌리, 지금 }), (e) => e.code === 'EISDIR');
    assert.equal(글(path.join(t.뿌리, '엔진속보_큐.json')), 큐본, '큐를 덮지 않는다');
    assert.ok(!fs.existsSync(path.join(t.뿌리, '제안초안')), '초안도 쓰지 않는다');
    assert.ok(!fs.existsSync(path.join(t.뿌리, '처리상태.lock')), '잠금은 푼다');
    fs.rmdirSync(path.join(t.뿌리, '처리상태.json'));

    // 큐 파일 자리에 폴더 → 상태를 쓰지 않는다
    const 상태본 = JSON.stringify({ schema: 'synk-radar-followup/v1', seenBriefKeys: ['k1'], seenEngineKeys: [], processedFiles: [] });
    t.put('처리상태.json', 상태본);
    fs.rmSync(path.join(t.뿌리, '엔진속보_큐.json'));
    fs.mkdirSync(path.join(t.뿌리, '엔진속보_큐.json'));
    assert.throws(() => 레이더.실행({ 뿌리: t.뿌리, 지금 }), (e) => e.code === 'EISDIR');
    assert.equal(글(path.join(t.뿌리, '처리상태.json')), 상태본, '상태를 덮지 않는다');
    fs.rmdirSync(path.join(t.뿌리, '엔진속보_큐.json'));

    // 읽기 오류를 흉내 낸 EBUSY도 그대로 던진다
    const 원래 = fs.readFileSync;
    fs.readFileSync = (f, ...a) => { if (String(f).endsWith('처리상태.json')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return 원래(f, ...a); };
    try { assert.throws(() => 레이더.상태읽기(path.join(t.뿌리, '처리상태.json')), (e) => e.code === 'EBUSY'); } finally { fs.readFileSync = 원래; }
    assert.deepEqual(레이더.상태읽기(path.join(t.뿌리, '없음.json')).seenBriefKeys, [], '없으면 빈 값');

    // 깨진 JSON: 마른실행은 옮기지 않고, 실제 실행은 .깨짐-<시각>으로 옮긴 뒤 새로 시작
    t.put('처리상태.json', '{깨진');
    const 마른 = 레이더.실행({ 뿌리: t.뿌리, 지금, dryRun: true });
    assert.equal(마른.newBriefs.length, 1);
    assert.equal(글(path.join(t.뿌리, '처리상태.json')), '{깨진');
    const r = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.equal(r.newBriefs.length, 1);
    assert.ok(fs.readdirSync(t.뿌리).some((f) => /^처리상태\.json\.깨짐-\d{8}T\d{6}Z$/.test(f)), fs.readdirSync(t.뿌리).join(','));
    assert.equal(JSON.parse(글(path.join(t.뿌리, '처리상태.json'))).seenBriefKeys.length, 1);
  } finally { t.done(); }
});

test('GA3: 초안은 배타 생성이라 같은 자리에 이미 있는 초안을 덮지 않는다', () => {
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [브리프()]));
    const 자리 = 레이더.실행({ 뿌리: t.뿌리, 지금, dryRun: true }).newBriefs[0].draft;
    fs.mkdirSync(path.dirname(자리), { recursive: true });
    fs.writeFileSync(자리, '유호님이 고친 초안\n');
    const r = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.equal(r.newBriefs[0].draft, 자리);
    assert.equal(글(자리), '유호님이 고친 초안\n', '기존 초안 보존');
    assert.deepEqual(fs.readdirSync(path.dirname(자리)), [path.basename(자리)], '임시 파일이 남지 않는다');

    const 새 = path.join(t.뿌리, 'x', 'a.md');
    assert.equal(레이더.배타글쓰기(새, '하나'), true);
    assert.equal(레이더.배타글쓰기(새, '둘'), false);
    assert.equal(글(새), '하나');
    // 링크 도중 다른 쪽이 먼저 만들면(EEXIST) 기존을 두고, 하드링크를 못 쓰면 wx로 대신 만든다.
    const 경합 = path.join(t.뿌리, 'x', 'b.md');
    assert.equal(레이더.배타글쓰기(경합, '내 것', { link: () => { fs.writeFileSync(경합, '남의 것'); throw Object.assign(new Error('exists'), { code: 'EEXIST' }); } }), false);
    assert.equal(글(경합), '남의 것');
    const 대신 = path.join(t.뿌리, 'x', 'c.md');
    assert.equal(레이더.배타글쓰기(대신, '대신 씀', { link: () => { throw Object.assign(new Error('no link'), { code: 'EPERM' }); } }), true);
    assert.equal(글(대신), '대신 씀');
    assert.deepEqual(fs.readdirSync(path.join(t.뿌리, 'x')).sort(), ['a.md', 'b.md', 'c.md']);
  } finally { t.done(); }
});

test('GA1 · GA15: 알림 대기는 알림완료표시 전까지 남고, 마감이 지나면 정리되며, 200건을 넘지 않는다', () => {
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [
      브리프(), 브리프({ title: 'Ends tomorrow', url: 'https://twine.net/projects/t1' }, { 마감: '2026-12-08' }),
    ]));
    t.put('2026-12-07/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [엔진카드()]));
    const r1 = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.equal(r1.pendingBriefs.length, 2);
    const r2 = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.deepEqual([r2.newBriefs.length, r2.pendingBriefs.length, r2.pendingEngineNews.length], [0, 2, 1], '보내기 전에는 다음 실행에도 대기로 돌려준다');
    const 뒤 = (날) => 레이더.실행({ 뿌리: t.뿌리, 지금: new Date(new Date(지금).getTime() + 날 * 86400e3), dryRun: true }).pendingEngineNews.length;
    assert.deepEqual([뒤(3), 뒤(3.1)], [1, 0], '사흘 동안 못 실린 속보는 새 소식이 아니다');

    const m = 레이더.알림완료표시({ 뿌리: t.뿌리, briefKeys: [r1.newBriefs[0].key], engineKeys: [r1.newEngineNews[0].key], 지금 });
    assert.deepEqual(m, { briefKeys: 1, engineKeys: 1 });
    const 상태 = JSON.parse(글(path.join(t.뿌리, '처리상태.json')));
    assert.deepEqual(상태.notifiedBriefKeys, [r1.newBriefs[0].key]);
    assert.deepEqual(상태.notifiedEngineKeys, [r1.newEngineNews[0].key]);
    assert.deepEqual(상태.pendingBriefs.map((b) => b.title), ['Ends tomorrow']);
    assert.deepEqual(상태.pendingEngineNews, []);
    assert.ok(!fs.existsSync(path.join(t.뿌리, '처리상태.lock')));

    const r3 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-09T00:00:00.000Z') });
    assert.deepEqual(r3.pendingBriefs, [], '마감이 지난 대기 브리프는 정리한다');
    assert.deepEqual(JSON.parse(글(path.join(t.뿌리, '처리상태.json'))).pendingBriefs, []);

    const 많이 = Array.from({ length: 205 }, (_, i) => 브리프({ title: `Brief ${i}`, url: `https://twine.net/projects/m${i}` }));
    t.put('2026-12-09/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', 많이));
    const r4 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-09T00:00:00.000Z') });
    assert.equal(r4.newBriefs.length, 205);
    assert.equal(r4.pendingBriefs.length, 200);
    assert.equal(r4.pendingBriefs[199].title, 'Brief 204', '최근 200건을 남긴다');
    assert.equal(JSON.parse(글(path.join(t.뿌리, '처리상태.json'))).pendingBriefs.length, 200, '상태에도 200건(GA15)');
  } finally { t.done(); }
});

test('GA1: 아침 점검은 영업 기회를 별도 표시하고 성공한 본문의 항목만 알림 완료로 표시한다(실패 · 잘림 · 이미 보냄이면 다음에 다시 싣는다)', async () => {
  const t = 아침판();
  const 레이더뿌리 = path.join(t.dir, '레이더');
  try {
    fs.mkdirSync(path.join(레이더뿌리, '2026-12-07'), { recursive: true });
    fs.writeFileSync(path.join(레이더뿌리, '2026-12-07', '서버_pulse-briefs-grok-0745.json'), 레이더본('pulse-briefs-grok', [브리프()]));
    fs.writeFileSync(path.join(레이더뿌리, '2026-12-07', '서버_engine-news-grok-0815.json'), 레이더본('engine-news-grok', [엔진카드()]));
    const 상태 = () => JSON.parse(글(path.join(레이더뿌리, '처리상태.json')));

    // 1) 발송 실패 → 표시 없음
    const 실패 = await 아침점검.실행(t.옵션({ radarDir: 레이더뿌리, sender: async () => ({ ok: false, error: 'net' }) }));
    assert.equal(실패.status, 'failed');
    assert.equal(실패.radarNotified, null);
    assert.deepEqual([상태().pendingBriefs.length, 상태().pendingEngineNews.length, 상태().notifiedBriefKeys.length], [1, 1, 0]);
    assert.ok(fs.existsSync(path.join(레이더뿌리, '제안초안', '2026-12-07')), '초안은 이미 한 번 만들었다');

    // 2) 이미 보낸 날(already_claimed) → 표시 없음
    const 이미 = await 아침점검.실행(t.옵션({ radarDir: 레이더뿌리 }));
    assert.equal(이미.status, 'already_claimed');
    assert.equal(상태().pendingBriefs.length, 1);

    // 3) 다음 날: 일반 알림 8건이 있어도 영업 기회는 표시되고 엔진 소식만 잘린다
    const 다음날 = new Date('2026-12-08T00:00:00.000Z');
    const 문제 = async () => ['문제 있음'];
    const 여덟 = {
      hfHealthCheck: 문제, originSyncCheck: 문제, claudeSchedCheck: 문제, tistoryKeepaliveCheck: 문제, nightlyQaCheck: 문제, gcsBackupCheck: 문제,
      expiryCheck: () => [{ 글: 'acct1 무료 크레딧 D-7(2026-12-15)', 짧은글: 'acct1 D-7(12-15)', 별칭: 'acct1', 만료일: '2026-12-15', 표시: 'D-7' }],
      appAccountCheck: async () => ({ 문제: { 제목: 'Claude 85%', 세부: 'x' } }),
    };
    const 잘림 = await 아침점검.실행(t.옵션({ now: 다음날, radarDir: 레이더뿌리, ...여덟 }));
    assert.equal(잘림.status, 'sent');
    assert.ok(잘림.attentionIds.indexOf('pulse-brief-radar') >= 8, 잘림.attentionIds.join(','));
    assert.match(t.sent.at(-1).text, /PULSE 해외 수주 브리프/);
    assert.ok(잘림.shownIds.includes('pulse-brief-radar'));
    assert.ok(!잘림.shownIds.includes('engine-news-radar'));
    assert.equal(잘림.radarNotified.briefKeys.length, 1);
    assert.deepEqual([상태().pendingBriefs.length, 상태().pendingEngineNews.length], [0, 1], '잘린 항목만 대기에 남는다');

    // 4) 그다음 날: 본문에 실려 보내짐 → 표시, 그 뒤로는 다시 싣지 않는다
    const 셋째날 = new Date('2026-12-09T00:00:00.000Z');
    const 보냄 = await 아침점검.실행(t.옵션({ now: 셋째날, radarDir: 레이더뿌리 }));
    assert.equal(보냄.status, 'sent');
    assert.doesNotMatch(t.sent.at(-1).text, /PULSE 해외 수주 브리프/);
    assert.match(t.sent.at(-1).text, /AI 영상 엔진 공식 속보 1건/);
    assert.equal(보냄.radarNotified.briefKeys.length, 0);
    assert.equal(보냄.radarNotified.engineKeys.length, 1);
    assert.deepEqual([상태().pendingBriefs, 상태().pendingEngineNews, 상태().notifiedBriefKeys.length, 상태().notifiedEngineKeys.length], [[], [], 1, 1]);
    assert.equal(나무(path.join(레이더뿌리, '제안초안')).length, 1, '초안을 두 번 만들지 않는다');
    const 끝 = await 아침점검.실행(t.옵션({ now: new Date('2026-12-10T00:00:00.000Z'), radarDir: 레이더뿌리 }));
    assert.deepEqual(끝.attentionIds.filter((id) => /radar/.test(id)), [], '알린 항목은 다시 싣지 않는다(다른 알림은 시험판 시각이 지나 생긴 것)');

    // 5) 주입 함수: pending*이 있으면 그것을, 없으면 new*를 싣고 radarMarkNotified에 실린 키만 넘긴다.
    const 표시들 = [];
    const 주입 = await 아침점검.실행(t.옵션({
      now: new Date('2026-12-11T00:00:00.000Z'),
      radarCheck: async () => ({ newBriefs: [], pendingBriefs: [{ key: 'b1', title: 'Old pending', budget: '$300', url: 'https://twine.net/p/1' }], newEngineNews: [{ key: 'e1', title: 'Veo news', officialUrl: 'https://blog.google/veo' }] }),
      radarMarkNotified: async (a) => { 표시들.push(a); return { briefKeys: a.briefKeys.length, engineKeys: a.engineKeys.length }; },
    }));
    assert.equal(주입.status, 'sent');
    assert.match(t.sent.at(-1).text, /Old pending \(\$300\) https:\/\/twine\.net\/p\/1/);
    assert.deepEqual(표시들.map((a) => [a.briefKeys, a.engineKeys]), [[['b1'], ['e1']]]);
    assert.deepEqual(주입.radarNotified, { briefKeys: ['b1'], engineKeys: ['e1'] });
    // radarMarkNotified 없이 주입 함수만 주면(기존 시험 호환) 실제 상태를 건드리지 않는다.
    const 호환 = await 아침점검.실행(t.옵션({ now: new Date('2026-12-12T00:00:00.000Z'), radarCheck: async () => ({ newBriefs: [{ key: 'b2', title: 'x', url: 'https://a.example/1' }], newEngineNews: [] }) }));
    assert.equal(호환.status, 'sent');
    assert.equal(호환.radarNotified, null);
  } finally { t.done(); }
});

test('GA13: 레이더 요약은 240자 안에서 주소를 가운데서 자르지 않고, 넘치면 제목을 줄이거나 주소를 뺀다', () => {
  const 긴주소 = `https://twine.net/projects/${'a'.repeat(120)}`;
  const 항목들 = [
    { title: 'T'.repeat(80), extra: '$300/video', url: 긴주소 },
    { title: 'Second brief title', extra: 'TBD', url: `https://reddit.com/r/forhire/comments/${'b'.repeat(80)}` },
    { title: 'Third', extra: '$900', url: 'https://contra.com/p/xyz' },
  ];
  const 꼬리 = '초안: 레이더/제안초안/2026-12-07';
  for (const 상한 of [240, 160, 120, 60]) {
    const 글 = 아침점검.레이더요약(항목들, 꼬리, 상한);
    assert.ok(글.length <= 상한, `${상한}: ${글.length}`);
    for (const u of 글.match(/https?:\/\/\S+/g) || []) assert.ok(항목들.some((x) => x.url === u), `잘린 주소: ${u}`);
  }
  const 기본 = 아침점검.레이더묶음(항목들, 꼬리);
  assert.ok(기본.글.includes(긴주소), '첫 주소는 온전히 싣는다');
  assert.ok(기본.글.endsWith(` · ${꼬리}`), '꼬리를 지킨다');
  assert.ok(기본.실린수 >= 1);
  const 좁음 = 아침점검.레이더묶음([{ title: 'Only title fits', extra: 'TBD', url: 긴주소 }], '', 60);
  assert.deepEqual(좁음, { 글: 'Only title fits (TBD)', 실린수: 1 }, '주소가 안 들어가면 주소 없이 제목만');
});

/* ── 2차 재검수(GPT · 카본) 잔여 지적 ─────────────────────── */

test('2차 재검수: 영국 · 유럽 2블록 번호를 가리고, 줄바꿈 뒤 날짜는 앞 줄 번호와 묶지 않는다', () => {
  for (const 번호 of ['07700 900123', '0176 0000 0123', '+44 7700 900123', '020 7946 0958', '0176-0000-0123']) {
    assert.equal(펄스.가린줄(`Call ${번호} now`), 'Call [가림] now', 번호);
    assert.equal(펄스.전화번호인가(번호), true, 번호);
  }
  assert.equal(펄스.가린줄('Call 0176 0000 0123\n2026-12-20'), 'Call [가림] 2026-12-20');
  assert.equal(펄스.가린줄('Call 07700 900123\r\n2026-12-20 deadline'), 'Call [가림] 2026-12-20 deadline');
  assert.equal(펄스.가린줄('Phone:\n415-555-0199'), 'Phone: [가림]');
  for (const 남길 of ['2026-12-20', '$500 - $1500', '08:30', '$15000-20000', '$500 (Negotiable)', 'Due 2026-12-20 08:30']) {
    assert.equal(펄스.가린줄(남길), 남길, 남길);
    assert.equal(펄스.전화번호인가(남길), false, 남길);
  }
  const 초안 = 레이더.초안md(브리프({}, { 마감: '2026-12-20', 조건: 'Call 07700 900123\n2026-12-20' }), { 분류: 'shortform', 주소: 'https://twine.net/projects/abc123', 출처: 'x' });
  assert.doesNotMatch(초안, /07700|900123/);
  assert.match(초안, /- 조건: Call \[가림\] 2026-12-20/);
});

test('2차 재검수: 명시된 형식이 먼저다 — 롱폼은 Negotiable이 붙어도 롱폼, 숏폼은 documentary series여도 숏폼, 협의뿐인 숏폼 + 기업 낱말만 기업', () => {
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '롱폼', 예산: '$500 (Negotiable)' })), 'longform');
  assert.equal(펄스.브리프분류(브리프({ title: 'AI documentary series trailer cutdowns' }, { 형식: '숏폼', 예산: '$400' })), 'shortform');
  assert.equal(펄스.브리프분류(브리프({ title: 'Agency RFP for social ads' }, { 형식: '숏폼', 예산: 'Negotiable' })), 'enterprise', '금액 없이 협의 + 기업 낱말');
  assert.equal(펄스.브리프분류(브리프({ title: 'Agency RFP for social ads' }, { 형식: '광고', 예산: '$400 (Negotiable)' })), 'shortform', '금액이 있으면 명시 형식');
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '숏폼', 예산: 'TBD' })), 'shortform', '기업 낱말이 없으면 숏폼');
  assert.equal(펄스.브리프분류(브리프({}, { 형식: '기업', 예산: '$5,000' })), 'enterprise');
  assert.equal(펄스.브리프분류(브리프({ title: 'Brand film' }, { 형식: undefined, 예산: '$900' })), 'longform', '형식 사실이 없으면 낱말 규칙');
  // 롱폼 $500 (Negotiable)는 롱폼 800 기준으로 판정한다.
  assert.deepEqual(레이더.브리프판정(브리프({}, { 형식: '롱폼', 예산: '$500 (Negotiable)' }), { 오늘: '2026-12-07' }), { 유효: false, 까닭: 'LOW_BUDGET' });
});

test('2차 재검수(GA7 · GA22): Volunteer + 수식어 역할은 막고, no revenue share는 통과시킨다', () => {
  const 판 = (더, 사실들) => 레이더.브리프판정(브리프(더, 사실들), { 오늘: '2026-12-07' });
  assert.deepEqual(판({ title: 'Volunteer video editor needed' }, { 예산: 'TBD' }), { 유효: false, 까닭: 'UNPAID' });
  assert.deepEqual(판({ summary: 'Looking for a volunteer 3D motion animator.' }, { 예산: undefined }), { 유효: false, 까닭: 'UNPAID' });
  assert.deepEqual(판({ title: 'Volunteer recruitment commercial ($300)' }, { 예산: '$300' }), { 유효: true });
  assert.deepEqual(판({}, { 예산: '$300, no revenue share' }), { 유효: true });
  assert.deepEqual(판({ summary: 'Flat fee, not rev-share.' }, { 예산: '$300' }), { 유효: true });
  assert.deepEqual(판({}, { 예산: '$300 + revenue share' }), { 유효: false, 까닭: 'UNPAID' });
  assert.deepEqual(판({ summary: 'Paid via rev-share' }, { 예산: '$300' }), { 유효: false, 까닭: 'UNPAID' });
});

test('2차 재검수(GA20 · A2): 마감 사실이 「확인 못 함」이어도 card.deadline의 날짜로 판정 · 저장한다', () => {
  const 지난 = 브리프({ deadline: '2026-12-01' }, { 마감: '확인 못 함' });
  assert.deepEqual(레이더.브리프판정(지난, { 오늘: '2026-12-07' }), { 유효: false, 까닭: 'EXPIRED' });
  const 남은 = 브리프({ deadline: '2026-12-20T23:59+09:00' }, { 마감: 'Rolling (see post)' });
  assert.deepEqual(레이더.브리프판정(남은, { 오늘: '2026-12-07' }), { 유효: true });
  assert.equal(레이더.카드마감날(남은), '2026-12-20');
  assert.equal(레이더.카드마감날(브리프({ deadline: '2026-12-25' }, { 마감: '2026-12-18' })), '2026-12-18', '사실의 날짜가 먼저');
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [남은]));
    const r = 레이더.실행({ 뿌리: t.뿌리, 지금, dryRun: true });
    assert.equal(r.newBriefs[0].deadline, '2026-12-20');
  } finally { t.done(); }
});

test('2차 재검수(GA4 · GA11): 같은 Reddit 모음 글의 서로 다른 공식 공고는 둘 다 만들고, url만 있던 공고에 officialUrl이 붙으면 막는다', () => {
  const 레딧 = 'https://www.reddit.com/r/forhire/comments/roundup1';
  const 가 = 브리프({ title: 'Brand A AI ad', url: 레딧, officialUrl: 'https://brand-a.example/jobs/1' });
  const 나 = 브리프({ title: 'Brand B AI ad', url: 레딧, officialUrl: 'https://brand-b.example/careers/2' });
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [가, 나]));
    const r1 = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.deepEqual(r1.newBriefs.map((b) => b.title), ['Brand A AI ad', 'Brand B AI ad'], '같은 Reddit 글이어도 다른 공식 공고');
    assert.equal(r1.skippedDuplicates, 0);
    assert.deepEqual(JSON.parse(글(path.join(t.뿌리, '처리상태.json'))).seenUrlOnlyBriefKeys, []);

    // url만 있던 공고 → 다음 날 officialUrl이 붙어 다시 와도 중복
    const 첫 = 브리프({ title: 'Brand C promo', url: 'https://www.reddit.com/r/forhire/comments/c3', officialUrl: null });
    t.put('2026-12-08/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [첫]));
    const r2 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-08T00:00:00.000Z') });
    assert.equal(r2.newBriefs.length, 1);
    const 상태2 = JSON.parse(글(path.join(t.뿌리, '처리상태.json')));
    assert.deepEqual(상태2.seenUrlOnlyBriefKeys, [레이더.브리프주소키(첫.url)]);
    assert.ok(상태2.seenBriefKeys.includes(레이더.브리프주소키(첫.url)));
    const 둘 = { ...첫, officialUrl: 'https://brand-c.example/jobs/promo' };
    t.put('2026-12-09/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [둘]));
    const r3 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-09T00:00:00.000Z') });
    assert.deepEqual([r3.newBriefs.length, r3.skippedDuplicates], [0, 1]);
    const 상태3 = JSON.parse(글(path.join(t.뿌리, '처리상태.json')));
    assert.ok(상태3.seenBriefKeys.includes(레이더.브리프주소키(둘.officialUrl)), 'officialKey를 본 키에 남긴다');
    assert.deepEqual(상태3.seenUrlOnlyBriefKeys, [], 'url 전용 목록에서는 뺀다');
    // 이제 officialUrl로도 중복
    t.put('2026-12-10/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [{ ...둘, url: 'https://x.com/brandc/status/9' }]));
    const r4 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-10T00:00:00.000Z') });
    assert.deepEqual([r4.newBriefs.length, r4.skippedDuplicates], [0, 1]);
    // url만 있는 공고가 같은 url로 다시 와도 중복
    t.put('2026-12-10/서버_pulse-briefs-grok-0900.json', 레이더본('pulse-briefs-grok', [{ ...가, officialUrl: null, title: 'Roundup' }]));
    const r5 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-10T00:00:00.000Z') });
    assert.equal(r5.newBriefs.length, 1, '이전에는 공식 공고만 봤으므로 Reddit url 자체는 새 공고');
    t.put('2026-12-10/서버_pulse-briefs-grok-0930.json', 레이더본('pulse-briefs-grok', [{ ...가, officialUrl: null, title: 'Roundup again' }]));
    const r6 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-10T00:00:00.000Z') });
    assert.deepEqual([r6.newBriefs.length, r6.skippedDuplicates], [0, 1]);
  } finally { t.done(); }
});

test('2차 재검수(GA5): 엔진 속보 officialUrl이 커뮤니티 · 포럼 호스트면 공식으로 보지 않는다', () => {
  for (const 주소 of ['https://www.reddit.com/r/aivideo/comments/1', 'https://old.reddit.com/r/x/1', 'https://gall.dcinside.com/board/1', 'https://news.ycombinator.com/item?id=1', 'https://medium.com/@kling/post', 'https://kling.medium.com/post', 'https://www.quora.com/q', 'https://boards.4chan.org/g/1']) {
    assert.equal(레이더.엔진공식확인(엔진카드({ officialUrl: 주소 })), null, 주소);
  }
  assert.equal(레이더.엔진공식확인(엔진카드({ officialUrl: 'https://notreddit.com/news' })), 'https://notreddit.com/news', '이름만 닮은 호스트는 막지 않는다');
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [엔진카드({ officialUrl: 'https://www.reddit.com/r/aivideo/comments/1' })]));
    const r = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    assert.deepEqual([r.newEngineNews.length, r.ignoredRumors], [0, 1]);
  } finally { t.done(); }
});

test('2차 재검수(GA17 · GA18): 고정 안내 페이지는 내용으로, 개별 발표 글은 주소만으로 키를 만든다', () => {
  for (const 주소 of ['https://kling.ai', 'https://kling.ai/', 'https://runwayml.com/terms', 'https://runwayml.com/pricing/', 'https://x.ai/legal/privacy', 'https://a.example/policy', 'https://a.example/plans', 'https://a.example/faq']) {
    assert.equal(레이더.고정페이지인가(주소), true, 주소);
  }
  for (const 주소 of ['https://kling.ai/blog/kling-3-1', 'https://openai.com/news/sora-2', 'https://github.com/x/y/releases/v2', 'https://x.com/kling_ai/status/1', 'https://a.example/terms-update-2026']) {
    assert.equal(레이더.고정페이지인가(주소), false, 주소);
  }
  const 발표 = (변경, title) => ({ ...엔진카드({ title }), facts: [사실('엔진 상태', '공식 확인'), 사실('변경 내용', 변경)] });
  assert.equal(레이더.엔진키(발표('4K 출력', 'Kling 3.1'), 'https://kling.ai/blog/kling-3-1'), 레이더.엔진키(발표('4K 출력 및 립싱크 개선', 'Kling 3.1 is here'), 'https://kling.ai/blog/kling-3-1'), '발표 글은 요약 문구가 바뀌어도 같은 소식');
  const 가격 = (단가) => ({ ...엔진카드({ officialUrl: 'https://kling.ai/pricing' }), facts: [사실('엔진 상태', '공식 확인'), 사실('단가·약관', 단가)] });
  assert.notEqual(레이더.엔진키(가격('크레딧 20% 인상'), 'https://kling.ai/pricing'), 레이더.엔진키(가격('무료 크레딧 폐지'), 'https://kling.ai/pricing'), '고정 페이지는 변경 내용이 없으면 단가·약관으로 나눈다');
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [발표('4K 출력', 'Kling 3.1')]));
    const r1 = 레이더.실행({ 뿌리: t.뿌리, 지금 });
    t.put('2026-12-08/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [발표('4K 출력, 립싱크', 'Kling 3.1 rolls out')]));
    const r2 = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-08T00:00:00.000Z') });
    assert.deepEqual([r1.newEngineNews.length, r2.newEngineNews.length, r2.skippedDuplicates], [1, 0, 1]);
  } finally { t.done(); }
});

test('2차 재검수(GA2): 깨진 JSON을 옮기지 못하면(EBUSY) 던지고 원본 상태 · 큐를 덮지 않는다', () => {
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [브리프()]));
    t.put('2026-12-07/서버_engine-news-grok-0815.json', 레이더본('engine-news-grok', [엔진카드()]));
    t.put('처리상태.json', '{깨진 상태');
    t.put('엔진속보_큐.json', '{깨진 큐');
    const 원래 = fs.renameSync;
    fs.renameSync = () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); };
    try {
      assert.throws(() => 레이더.실행({ 뿌리: t.뿌리, 지금 }), (e) => e.code === 'EBUSY');
    } finally { fs.renameSync = 원래; }
    assert.equal(글(path.join(t.뿌리, '처리상태.json')), '{깨진 상태', '상태 원본 보존');
    assert.equal(글(path.join(t.뿌리, '엔진속보_큐.json')), '{깨진 큐', '큐 원본 보존');
    assert.ok(!fs.existsSync(path.join(t.뿌리, '제안초안')), '초안도 쓰지 않는다');
    assert.ok(!fs.existsSync(path.join(t.뿌리, '처리상태.lock')), '잠금은 푼다');
    // 큐만 깨졌고 옮기지 못해도 덮지 않는다
    fs.rmSync(path.join(t.뿌리, '처리상태.json'));
    fs.renameSync = (f, ...a) => { if (String(f).endsWith('엔진속보_큐.json')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return 원래(f, ...a); };
    try {
      assert.throws(() => 레이더.실행({ 뿌리: t.뿌리, 지금 }), (e) => e.code === 'EBUSY');
    } finally { fs.renameSync = 원래; }
    assert.equal(글(path.join(t.뿌리, '엔진속보_큐.json')), '{깨진 큐');
    assert.ok(!fs.existsSync(path.join(t.뿌리, '처리상태.json')), '상태도 쓰지 않는다');
  } finally { t.done(); }
});

test('2차 재검수(GA3 · GA8): 초안은 수집 파일 날짜 폴더에 두고, wx 대신 쓰기가 중간에 실패하면 반쪽 파일을 지운다', () => {
  const t = 레이더판();
  try {
    t.put('2026-12-07/서버_pulse-briefs-grok-0745.json', 레이더본('pulse-briefs-grok', [브리프()]));
    const r = 레이더.실행({ 뿌리: t.뿌리, 지금: new Date('2026-12-08T00:00:00.000Z') });
    assert.equal(path.basename(path.dirname(r.newBriefs[0].draft)), '2026-12-07', '다음 날 처리해도 수집 날짜 폴더');

    const 반쪽 = path.join(t.뿌리, 'x', 'half.md');
    const 링크없음 = () => { throw Object.assign(new Error('no link'), { code: 'EPERM' }); };
    const 꽉참 = (f, body, o) => { fs.writeFileSync(f, String(body).slice(0, 3), o); throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
    assert.throws(() => 레이더.배타글쓰기(반쪽, '온전한 초안 본문', { link: 링크없음, write: 꽉참 }), (e) => e.code === 'ENOSPC');
    assert.ok(!fs.existsSync(반쪽), '반쪽 초안이 남지 않는다');
    assert.deepEqual(fs.readdirSync(path.join(t.뿌리, 'x')), [], '임시 파일도 남지 않는다');
    assert.equal(레이더.배타글쓰기(반쪽, '온전한 초안 본문', { link: 링크없음 }), true, '다음 회차에 다시 만든다');
    assert.equal(글(반쪽), '온전한 초안 본문');
  } finally { t.done(); }
});

test('2차 재검수(A1 · GA9 · GA10): 요약이 실려 발송되면 대기 전체를 완료 표시하고, 초안 폴더는 첫 브리프 기준이며, 잠금이면 radarNotified를 남기지 않는다', async () => {
  const t = 아침판();
  try {
    const 브리프들 = Array.from({ length: 5 }, (_, i) => ({ key: `b${i}`, title: `Brief ${i}`, budget: '$300', url: `https://twine.net/p/${i}`, draft: `/r/제안초안/2026-12-0${i + 1}/brief-${i}.md` }));
    const 속보들 = Array.from({ length: 4 }, (_, i) => ({ key: `e${i}`, title: `Engine ${i}`, officialUrl: `https://kling.ai/blog/${i}` }));
    const radarCheck = async () => ({ newBriefs: [], newEngineNews: [], pendingBriefs: 브리프들, pendingEngineNews: 속보들 });
    const 표시들 = [];
    const 보냄 = await 아침점검.실행(t.옵션({ radarCheck, radarMarkNotified: async (a) => { 표시들.push(a); return { briefKeys: a.briefKeys.length, engineKeys: a.engineKeys.length }; } }));
    assert.equal(보냄.status, 'sent');
    assert.deepEqual(표시들.map((a) => [a.briefKeys, a.engineKeys]), [[['b0', 'b1', 'b2', 'b3', 'b4'], ['e0', 'e1', 'e2', 'e3']]], '본문에 3건만 보여도 대기 전체를 완료 표시');
    assert.deepEqual(보냄.radarNotified, { briefKeys: ['b0', 'b1', 'b2', 'b3', 'b4'], engineKeys: ['e0', 'e1', 'e2', 'e3'] });
    assert.match(t.sent.at(-1).text, /초안: 레이더\/제안초안\/2026-12-01/, '첫 브리프의 초안 폴더');
    assert.doesNotMatch(t.sent.at(-1).text, /제안초안\/2026-12-05/);

    // 잠금에 막힘 → radarNotified 없음
    const 잠김 = await 아침점검.실행(t.옵션({ now: new Date('2026-12-08T00:00:00.000Z'), radarCheck, radarMarkNotified: async () => ({ locked: true, briefKeys: 0, engineKeys: 0 }) }));
    assert.equal(잠김.status, 'sent');
    assert.equal(잠김.radarNotified, null);
    // 0건 표시 → radarNotified 없음
    const 영 = await 아침점검.실행(t.옵션({ now: new Date('2026-12-09T00:00:00.000Z'), radarCheck, radarMarkNotified: async () => ({ briefKeys: 0, engineKeys: 0 }) }));
    assert.equal(영.radarNotified, null);
    // 발송 실패 → 표시 호출 없음
    const 실패표시 = [];
    const 실패 = await 아침점검.실행(t.옵션({ now: new Date('2026-12-10T00:00:00.000Z'), radarCheck, radarMarkNotified: async (a) => { 실패표시.push(a); return { briefKeys: 1, engineKeys: 0 }; }, sender: async () => ({ ok: false, error: 'net' }) }));
    assert.equal(실패.radarNotified, null);
    assert.deepEqual(실패표시, []);
  } finally { t.done(); }
});

test('2차 재검수(A1): 실제 레이더 폴더에서도 요약 발송 성공 시 본문에 3건만 보여도 대기 전체가 완료된다', async () => {
  const t = 아침판();
  const 레이더뿌리 = path.join(t.dir, '레이더');
  try {
    const 다섯 = Array.from({ length: 5 }, (_, i) => 브리프({ title: `Brief ${i}`, url: `https://twine.net/projects/z${i}` }));
    fs.mkdirSync(path.join(레이더뿌리, '2026-12-07'), { recursive: true });
    fs.writeFileSync(path.join(레이더뿌리, '2026-12-07', '서버_pulse-briefs-grok-0745.json'), 레이더본('pulse-briefs-grok', 다섯));
    const r = await 아침점검.실행(t.옵션({ radarDir: 레이더뿌리 }));
    assert.equal(r.status, 'sent');
    assert.equal(r.radarNotified.briefKeys.length, 5);
    const 상태 = JSON.parse(글(path.join(레이더뿌리, '처리상태.json')));
    assert.deepEqual([상태.pendingBriefs.length, 상태.notifiedBriefKeys.length], [0, 5]);
  } finally { t.done(); }
});

/* ── C. SYNK SHIFT 해외 B2B 리드 레이더(2026-12-09) ─────────────────────── */

test('해외 B2B 리드(shift-b2b-leads-grok): 서버 내보내기 · 공모전 제외 · PC 받기 · Fiverr/Upwork 차단 · 10건 상한 · 링크 0건 3~4줄 초안 · 아침 점검 연동', async () => {
  const { 내보내기, 공모전인가 } = await 부르기('lib/내보내기.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { collectFiles } = await import(pathToFileURL(path.join(코드, '설치.mjs')).href);

  const 목록 = 목록읽기();
  const 리드일 = 목록.find((j) => j.id === 'shift-b2b-leads-grok');
  assert.ok(리드일, '목록.json에 shift-b2b-leads-grok이 있어야 한다');
  assert.equal(리드일.export, 'radar-json');
  assert.ok(collectFiles().some((f) => f.replace(/\\/g, '/').endsWith('요청문/shift-b2b-leads-grok.md')));

  const 리드카드 = (더 = {}, 사실더 = {}) => {
    const f = { 갈래: '해외리드', 출처: 'ProductHunt', 니즈: '런칭데모', 공식문의처: 'https://acme.ai/contact', 신호: 'Just launched Acme AI workflow studio for indie founders', ...사실더 };
    return {
      section: 'contest',
      title: 'Acme AI — Launch on Product Hunt',
      url: 'https://www.producthunt.com/posts/acme-ai',
      officialUrl: 'https://acme.ai',
      organizer: 'Acme AI',
      round: null,
      summary: 'New indie launch needing short launch clips.',
      facts: Object.entries(f).map(([k, v]) => 사실(k, v)),
      deadline: null,
      eligibility: null,
      aiClause: null,
      whyUs: 'SYNK SHIFT 숏폼·데모 워크플로우 적합',
      debate: null,
      mediaRefs: [],
      ...더,
    };
  };

  assert.equal(공모전인가(리드카드()), false, '갈래 해외리드는 PC 공모 지도에서 제외된다');

  const 서버뿌리 = 임시('shift-lead-export');
  const t = 아침판();
  const 레이더뿌리 = path.join(t.dir, '레이더');
  try {
    const fiverr카드 = 리드카드({ title: 'Buyer on Fiverr', url: 'https://www.fiverr.com/buyers/99', officialUrl: null, organizer: 'BuyerCo' });
    const upwork카드 = 리드카드({ title: 'Hiring on Upwork', url: 'https://www.upwork.com/jobs/123', officialUrl: null, organizer: 'UpCo' });
    const 정상12개 = Array.from({ length: 12 }, (_, i) => 리드카드({
      title: `Startup ${i + 1} automating weekly clips`,
      url: `https://www.producthunt.com/posts/startup-${i + 1}`,
      officialUrl: `https://startup${i + 1}.example.org`,
      organizer: `Startup ${i + 1}`,
    }));
    const raw = {
      job: 리드일.id, section: 'contest', who: 'grok', model: 'grok-4',
      slot: '2026-12-08T23:15:00.000Z', finishedAt: '2026-12-08T23:25:00.000Z',
      status: 'ok', code: null, redacted: 0, text: '해외 리드 보고',
      cards: [fiverr카드, upwork카드, ...정상12개],
    };
    const mdPath = 내보내기(서버뿌리, raw, 리드일);
    assert.ok(mdPath.endsWith(path.join('radar', '2026-12-09', '서버_shift-b2b-leads-grok-0815.md')));
    const jsonSrc = mdPath.replace(/\.md$/, '.json');

    fs.mkdirSync(path.join(레이더뿌리, '2026-12-09'), { recursive: true });
    fs.copyFileSync(jsonSrc, path.join(레이더뿌리, '2026-12-09', '서버_shift-b2b-leads-grok-0815.json'));

    const res = 레이더.실행({ 뿌리: 레이더뿌리, 지금: '2026-12-09T00:00:00.000Z' });
    assert.equal(res.newLeads.length, 10, '회차당 최대 10건 상한이 적용된다');
    assert.equal(res.filteredLeads, 4, 'Fiverr 1 + Upwork 1 + 상한 초과 2 = 4건 필터링');
    const 첫초안 = 글(res.newLeads[0].draft);
    assert.match(첫초안, /Subject: Congrats on launching Startup 1/);
    const 본문구간 = 첫초안.split('## 복사용 영문 콜드메일(링크 없음)\n\n')[1] || '';
    assert.ok(본문구간.includes('Hi Startup 1 team,'));
    assert.doesNotMatch(본문구간, /https?:\/\/|www\.|mailto:/i, '첫 메일 복사 영역에는 링크가 0건이어야 한다');

    const 큐 = JSON.parse(글(path.join(레이더뿌리, '해외리드_큐.json')));
    assert.equal(큐.items.length, 10);

    // 두 번째 실행(GA11): 다른 파일에 같은 회사 · 같은 게시물(다른 서브도메인 문의처)이 다시 와도 회사 키/게시물 키로 중복 차단된다
    const dupRaw = {
      ...raw,
      slot: '2026-12-09T23:15:00.000Z',
      cards: [
        // 첫날과 같은 공식 사이트 호스트
        리드카드({
          title: 'Startup 1 follow-up thread',
          url: 'https://www.reddit.com/r/SaaS/comments/startup1_again/',
          officialUrl: 'https://startup1.example.org',
          organizer: 'Startup 1',
        }),
        // GA6: 첫날과 같은 게시물 URL이지만 다음 날 support 서브도메인 문의처만 붙어 온 경우
        리드카드({
          title: 'Startup 2 automating weekly clips',
          url: 'https://www.producthunt.com/posts/startup-2',
          officialUrl: null,
          organizer: 'Startup 2',
        }, { 공식문의처: 'https://support.startup2.example.org/contact' }),
      ],
    };
    fs.mkdirSync(path.join(레이더뿌리, '2026-12-10'), { recursive: true });
    fs.writeFileSync(path.join(레이더뿌리, '2026-12-10', '서버_shift-b2b-leads-grok-0815.json'), JSON.stringify({
      schema: 'synk-collect-radar/v1', job: 리드일.id, section: 'contest', who: 'grok',
      slot: dupRaw.slot, slotKst: '2026-12-10 08:15 KST', answer: { cards: dupRaw.cards },
    }));
    const res2 = 레이더.실행({ 뿌리: 레이더뿌리, 지금: '2026-12-10T00:10:00.000Z' });
    assert.equal(res2.newLeads.length, 0);
    assert.equal(res2.skippedDuplicates, 2, '회사 키 1건 + 게시물 URL 키(다른 서브도메인 문의처) 1건 모두 중복 차단');
    assert.equal(res2.pendingLeads.length, 10);

    // 아침 점검 알림 연동 및 완료 표시
    const r = await 아침점검.실행(t.옵션({ now: new Date('2026-12-10T00:00:00.000Z'), radarDir: 레이더뿌리 }));
    assert.equal(r.status, 'sent');
    assert.match(t.sent.at(-1).text, /해외리드초안\/2026-12-09/);
    assert.equal(r.radarNotified.leadKeys.length, 10);
    const 상태 = JSON.parse(글(path.join(레이더뿌리, '처리상태.json')));
    assert.equal(상태.pendingLeads.length, 0);
    assert.equal(상태.notifiedLeadKeys.length, 10);
  } finally {
    fs.rmSync(서버뿌리, { recursive: true, force: true });
    t.done();
  }
});

test('교차 검수 회귀 GA1 · GA2 · GA4 · GA5 · GA7 · GA8 · GA9: 큐 저장 후 상태 누락 복구, 인코딩 연락처·메신저 차단, 원문/공식 분리, 공용 폼 충돌 방지, 다일 폴더 알림, 오탐 완화', async () => {
  const 리드카드 = (더 = {}, 사실더 = {}) => {
    const f = { 갈래: '해외리드', 출처: 'Reddit', 니즈: 'AI자동화', 공식문의처: 'https://acme.example/contact', 신호: 'automating repetitive onboarding', ...사실더 };
    return {
      title: 'Team automating onboarding',
      url: 'https://www.reddit.com/r/SaaS/comments/abc123/',
      officialUrl: 'https://acme.example',
      organizer: 'Acme',
      summary: 'Need workflow automation for repetitive tasks.',
      facts: Object.entries(f).map(([k, v]) => 사실(k, v)),
      aiClause: null,
      ...더,
    };
  };

  // GA2 · r2 GA2/GA5: 인코딩 이메일 · wa.me · 경로 전화번호 · 폼 인코딩 '+' 전화번호는 차단하고, Zendesk ticket_form_id 숫자 ID는 유지한다
  assert.equal(레이더.리드문의처(리드카드({}, { 공식문의처: 'https://acme.example/contact?email=sample%40example.org' })), '');
  assert.equal(레이더.리드문의처(리드카드({}, { 공식문의처: 'https://wa.me/14155550199' })), '');
  assert.equal(레이더.리드문의처(리드카드({}, { 공식문의처: 'https://acme.example/contact/+14155550199' })), '');
  assert.equal(레이더.리드문의처(리드카드({}, { 공식문의처: 'https://acme.example/contact?phone=%2B1+415+555+0199' })), '');
  assert.equal(레이더.리드문의처(리드카드({}, { 공식문의처: 'https://acme.example/contact?phoneNumber=14155550199' })), '');
  assert.equal(
    레이더.리드문의처(리드카드({}, { 공식문의처: 'https://support.acme.example/hc/en-us/requests/new?ticket_form_id=1500001787962' })),
    'https://support.acme.example/hc/en-us/requests/new?ticket_form_id=1500001787962',
  );
  assert.equal(레이더.리드문의처(리드카드({}, { 공식문의처: 'https://acme.example/contact' })), 'https://acme.example/contact');

  // GA5 · r2 GA3/GA7: 공용 폼(forms.gle · forms.office.com 등)은 전체 URL로 분리하고, Google Forms ?usp=sf_link 공유 쿼리는 같은 키로 합친다
  const kFormA = 레이더.리드회사키(리드카드({ officialUrl: null }, { 공식문의처: 'https://forms.gle/formA' }));
  const kFormB = 레이더.리드회사키(리드카드({ officialUrl: null }, { 공식문의처: 'https://forms.gle/formB' }));
  assert.notEqual(kFormA, kFormB, '공용 폼 주소는 호스트가 아니라 전체 URL로 구분된다');
  const kMsA = 레이더.리드회사키(리드카드({ officialUrl: null }, { 공식문의처: 'https://forms.office.com/r/formA' }));
  const kMsB = 레이더.리드회사키(리드카드({ officialUrl: null }, { 공식문의처: 'https://forms.office.com/r/formB' }));
  assert.notEqual(kMsA, kMsB, '목록 밖 공용 폼(forms.office.com)도 문의처 전용이면 전체 URL로 구분된다');
  const kG1 = 레이더.리드회사키(리드카드({ officialUrl: null }, { 공식문의처: 'https://docs.google.com/forms/d/e/1FAIp/viewform' }));
  const kG2 = 레이더.리드회사키(리드카드({ officialUrl: null }, { 공식문의처: 'https://docs.google.com/forms/d/e/1FAIp/viewform?usp=sf_link' }));
  assert.equal(kG1, kG2, 'Google Forms ?usp=sf_link 공유 쿼리는 같은 회사 키로 정규화된다');

  // GA8 · r2 GA9: 본문에 Upwork 언급 및 타사 URL 경로(/integrations/upwork.com)는 통과하고, 실제 Fiverr/Upwork 호스트·출처는 차단한다
  assert.equal(레이더.리드판정(리드카드({
    title: 'How can our team automate client onboarding for Upwork projects?',
    url: 'https://www.reddit.com/r/SaaS/comments/upwork_q/',
    officialUrl: 'https://onboardfast.example',
  })).유효, true);
  assert.equal(레이더.리드판정(리드카드({
    title: 'Automating https://acme.example/integrations/upwork.com sync',
    url: 'https://www.reddit.com/r/SaaS/comments/acme_sync/',
    officialUrl: 'https://acme.example',
  })).유효, true);
  assert.equal(레이더.리드판정(리드카드({
    title: 'Looking for freelancer',
    url: 'https://www.upwork.com/jobs/999',
    officialUrl: null,
  })).까닭, 'BLOCKED_MARKETPLACE');
  assert.equal(레이더.리드판정(리드카드({
    title: 'We need to automate our intake from https://upwork.com, can anyone help?',
    url: 'https://www.reddit.com/r/SaaS/comments/u1/',
    officialUrl: 'https://intake.example',
  })).까닭, 'BLOCKED_MARKETPLACE');
  assert.equal(레이더.리드판정(리드카드({
    title: 'Need quick workflow',
    url: 'https://www.reddit.com/r/SaaS/comments/x/',
  }, { 출처: 'Fiverr' })).까닭, 'BLOCKED_MARKETPLACE');

  // GA9 · r2 GA4/GA10: unpaid invoices · exposure correction · revenue share reports는 통과하고, The project is unpaid · rev-share는 차단한다
  assert.equal(레이더.리드판정(리드카드({
    title: 'We spend 10 hours chasing unpaid invoices. How can we automate reminders?',
    url: 'https://www.reddit.com/r/smallbusiness/comments/inv1/',
    officialUrl: 'https://invoicepilot.example',
  })).유효, true);
  assert.equal(레이더.리드판정(리드카드({
    title: 'We need automation for exposure correction in our short videos.',
    url: 'https://www.reddit.com/r/marketing/comments/exp1/',
    officialUrl: 'https://clipgrade.example',
  })).유효, true);
  assert.equal(레이더.리드판정(리드카드({
    title: 'We need to automate monthly revenue share reports for our partners.',
    url: 'https://www.reddit.com/r/SaaS/comments/revrep1/',
    officialUrl: 'https://partnerops.example',
  })).유효, true);
  assert.equal(레이더.리드판정(리드카드({
    title: 'Looking for help automating onboarding. The project is unpaid.',
    url: 'https://www.reddit.com/r/startups/comments/unpaid1/',
    officialUrl: 'https://free1.example',
  })).까닭, 'UNPAID');
  assert.equal(레이더.리드판정(리드카드({
    title: 'Looking for an unpaid trial creator for rev-share project',
    url: 'https://www.reddit.com/r/startups/comments/free1/',
    officialUrl: 'https://freebie.example',
  })).까닭, 'UNPAID');

  // GA4 + GA1 + GA7: 초안 원문 링크/공식 웹사이트 분리, 큐 저장 뒤 상태 유실 복구, 이틀치 폴더 안내
  const t = 아침판();
  const 레이더뿌리 = path.join(t.dir, '레이더');
  try {
    const 쓰기파일 = (날짜, cards) => {
      fs.mkdirSync(path.join(레이더뿌리, 날짜), { recursive: true });
      fs.writeFileSync(path.join(레이더뿌리, 날짜, '서버_shift-b2b-leads-grok-0815.json'), JSON.stringify({
        schema: 'synk-collect-radar/v1', job: 'shift-b2b-leads-grok', section: 'contest', who: 'grok',
        slot: `${날짜}T00:00:00.000Z`, slotKst: `${날짜} 08:15 KST`, answer: { cards },
      }));
    };

    // GA4: 원문 링크(Product Hunt)와 공식 웹사이트(acme.example)가 초안에 다르게 적힌다
    const day1Cards = Array.from({ length: 10 }, (_, i) => 리드카드({
      title: `Day1 Co ${i + 1} Launch`,
      url: `https://www.producthunt.com/posts/day1-co-${i + 1}`,
      officialUrl: `https://day1co${i + 1}.example`,
      organizer: `Day1Co${i + 1}`,
    }));
    쓰기파일('2026-12-08', day1Cards);
    const r1 = 레이더.실행({ 뿌리: 레이더뿌리, 지금: '2026-12-08T01:00:00.000Z' });
    assert.equal(r1.newLeads.length, 10);
    const md1 = 글(r1.newLeads[0].draft);
    assert.match(md1, /- 원문 링크: https:\/\/www\.producthunt\.com\/posts\/day1-co-1/);
    assert.match(md1, /- 공식 웹사이트: https:\/\/day1co1\.example\//);

    // GA1: 큐는 남았는데 처리상태 쓰기가 실패(처리상태.json 삭제 시뮬레이션)한 직후 재실행하면 중복 키 10+와 pendingLeads 10건이 복구된다
    fs.rmSync(path.join(레이더뿌리, '처리상태.json'));
    const r1Recover = 레이더.실행({ 뿌리: 레이더뿌리, 지금: '2026-12-08T01:05:00.000Z' });
    assert.equal(r1Recover.newLeads.length, 0);
    assert.equal(r1Recover.pendingLeads.length, 10, '큐에 저장된 10건이 알림 대기로 복구된다');
    const 복구상태 = JSON.parse(글(path.join(레이더뿌리, '처리상태.json')));
    assert.ok(복구상태.seenLeadKeys.length >= 10, '중복 방지 키가 복구 저장된다');
    assert.equal(복구상태.pendingLeads.length, 10);

    // GA7: 다음 날 2건이 추가되어 이틀치(12-08 10건 + 12-09 2건) 대기 시 아침 점검 알림에 두 날짜 폴더가 모두 안내된다
    const day2Cards = [
      리드카드({ title: 'Day2 Alpha', url: 'https://www.producthunt.com/posts/d2-a', officialUrl: null, organizer: 'Alpha' }, { 공식문의처: 'https://forms.gle/formA' }),
      리드카드({ title: 'Day2 Beta', url: 'https://www.producthunt.com/posts/d2-b', officialUrl: null, organizer: 'Beta' }, { 공식문의처: 'https://forms.gle/formB' }),
    ];
    쓰기파일('2026-12-09', day2Cards);
    const r2 = 레이더.실행({ 뿌리: 레이더뿌리, 지금: '2026-12-09T01:00:00.000Z' });
    assert.equal(r2.newLeads.length, 2, 'GA5: forms.gle/formA와 formB 두 회사 모두 생성');
    assert.equal(r2.pendingLeads.length, 12);

    const morning = await 아침점검.실행(t.옵션({ now: new Date('2026-12-09T01:05:00.000Z'), radarDir: 레이더뿌리 }));
    assert.equal(morning.status, 'sent');
    const msg = t.sent.at(-1).text;
    assert.match(msg, /해외리드초안\/2026-12-08, 2026-12-09/, '이틀치 초안 폴더가 모두 안내된다');
    assert.equal(morning.radarNotified.leadKeys.length, 12);

    // r2 GA8: 18개 날짜에 걸친 대기가 쌓여도 폴더 안내가 시작~끝 범위로 축약돼 240자 안에서 빠지지 않는다
    const tMany = 아침판();
    try {
      const manyLeads = Array.from({ length: 18 }, (_, i) => {
        const day = new Date(Date.UTC(2026, 10, 22 + i)).toISOString().slice(0, 10);
        return { key: `lead-${i}`, organizer: `Co${i}`, need: 'AI자동화', url: `https://co${i}.example`, date: day, draft: `/tmp/해외리드초안/${day}/a.md` };
      });
      const rMany = await 아침점검.실행(tMany.옵션({
        now: new Date('2026-12-09T01:05:00.000Z'),
        radarDir: 레이더뿌리,
        radarCheck: () => ({ newBriefs: [], newEngineNews: [], newLeads: [], pendingBriefs: [], pendingEngineNews: [], pendingLeads: manyLeads }),
      }));
      assert.equal(rMany.status, 'sent');
      assert.match(tMany.sent.at(-1).text, /해외리드초안\/2026-11-22~2026-12-09 \(18일\)/);
    } finally {
      tMany.done();
    }
  } finally {
    t.done();
  }
});
